import { Injectable, OnModuleDestroy } from '@nestjs/common';

import { DECIDE_TIMEOUT_MS } from '../../common/constants/protocol';
import type {
  SequencerProcessFn,
  SequencerServiceContract,
} from '../../common/contracts';
import type { Event } from '../../common/types/event.types';
import type { ErrorCode, HttpResult } from '../../common/types/response.types';
import { payloadHash } from '../../common/utils/hash';
import { SessionsService } from '../sessions/sessions.service';

/** Upper bound on skipped seqs recorded in `abandoned_seqs` per gap. */
const MAX_ABANDONED_PER_GAP = 10_000;

interface Entry {
  event: Event;
  hash: string;
  deadline: number;
  process: SequencerProcessFn;
  promise: Promise<HttpResult>;
  resolve: (result: HttpResult) => void;
  reject: (reason: unknown) => void;
}

function errorResult(status: number, error: ErrorCode): HttpResult {
  return { status, body: { error } };
}

/**
 * One coordinator per session: owns arrival buffering, gap timing, duplicate
 * detection and the serialized "process one eligible event at a time" loop.
 *
 * - All state mutation of a session happens inside `drain()`, one event at a
 *   time, in strict seq order (a session-wide queue, not per-account locks).
 * - Waiting for a missing seq never happens inside the loop: the loop just
 *   exits and a timer (`gap_timeout_ms` from the session config) re-enters it.
 * - Different sessions have different coordinators and never block each other.
 */
class SessionCoordinator {
  private nextSeq: number;
  private readonly entries = new Map<number, Entry>();
  private draining = false;
  private gapTimer: NodeJS.Timeout | null = null;

  constructor(
    private readonly sessionId: string,
    private readonly sessions: SessionsService,
  ) {
    this.nextSeq = sessions.get(sessionId)?.next_expected_seq ?? 1;
  }

  submit(event: Event, process: SequencerProcessFn): Promise<HttpResult> {
    const hash = payloadHash(event);
    const state = this.sessions.get(this.sessionId);

    // 1. Exact duplicate of a finished delivery (including a cached 422).
    const cached = state?.responses.get(event.seq);
    if (cached) {
      return Promise.resolve(
        cached.payload_hash === hash
          ? {
              status: cached.status,
              body: structuredClone(cached.body),
            }
          : errorResult(409, 'PAYLOAD_MISMATCH'),
      );
    }

    // 2. Same seq already buffered or being processed.
    const inFlight = this.entries.get(event.seq);
    if (inFlight) {
      return inFlight.hash === hash
        ? inFlight.promise
        : Promise.resolve(errorResult(409, 'PAYLOAD_MISMATCH'));
    }

    // 3. Session preconditions (nothing is stored or consumed on failure).
    if (!state) {
      if (event.type !== 'SESSION_START') {
        return Promise.resolve(errorResult(400, 'UNKNOWN_SESSION'));
      }
      if (event.seq !== 1) {
        return Promise.resolve(errorResult(400, 'INVALID_FIELD'));
      }
    }

    // 4. A seq below the cursor with no cached answer was given up on.
    if (event.seq < this.nextSeq) {
      return Promise.resolve(errorResult(409, 'STALE_SEQ'));
    }

    // 5. Buffer and (maybe) start draining.
    let resolve!: (result: HttpResult) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<HttpResult>((res, rej) => {
      resolve = res;
      reject = rej;
    });

    const entry: Entry = {
      event,
      hash,
      deadline: Date.now() + DECIDE_TIMEOUT_MS,
      process,
      promise,
      resolve,
      reject,
    };

    this.entries.set(event.seq, entry);
    if (state && event.seq > this.nextSeq) {
      state.pending.set(event.seq, {
        event,
        payload_hash: hash,
        arrived_at_ms: Date.now(),
      });
    }

    this.pump();
    return promise;
  }

  stats(): { pending: number; timerActive: boolean; nextSeq: number } {
    return {
      pending: this.entries.size,
      timerActive: this.gapTimer !== null,
      nextSeq: this.nextSeq,
    };
  }

  dispose(): void {
    this.clearGapTimer();
  }

  private pump(): void {
    if (this.draining) {
      return;
    }
    this.draining = true;
    void this.drain();
  }

  private async drain(): Promise<void> {
    try {
      for (;;) {
        const entry = this.entries.get(this.nextSeq);
        if (!entry) {
          break;
        }

        this.clearGapTimer();

        // Never apply the effects of a request whose deadline already passed.
        if (Date.now() > entry.deadline) {
          this.dropEntry(entry);
          entry.reject(new Error('Request deadline exceeded before processing.'));
          continue;
        }

        let result: HttpResult;
        try {
          result = await entry.process(entry.event);
        } catch (error) {
          // Failed/invalid: the seq is not consumed and nothing is cached.
          this.dropEntry(entry);
          entry.reject(error);
          continue;
        }

        this.dropEntry(entry);

        if (result.status === 400) {
          // A 400 never consumes the seq (PS §8.4); a retry may follow.
          entry.resolve(result);
          continue;
        }

        this.commit(entry, result);
        entry.resolve(result);
      }
    } finally {
      this.draining = false;
    }

    this.armGapTimer();
  }

  private commit(entry: Entry, result: HttpResult): void {
    const state = this.sessions.get(this.sessionId);
    this.nextSeq = entry.event.seq + 1;

    if (state) {
      state.responses.set(entry.event.seq, {
        status: result.status,
        body: structuredClone(result.body),
        payload_hash: entry.hash,
      });
      state.next_expected_seq = this.nextSeq;
    }
  }

  private dropEntry(entry: Entry): void {
    this.entries.delete(entry.event.seq);
    this.sessions.get(this.sessionId)?.pending.delete(entry.event.seq);
  }

  private armGapTimer(): void {
    if (this.gapTimer || this.draining || this.entries.size === 0) {
      return;
    }

    const state = this.sessions.get(this.sessionId);
    if (!state) {
      return;
    }

    let waiting = false;
    for (const seq of this.entries.keys()) {
      if (seq > this.nextSeq) {
        waiting = true;
        break;
      }
    }
    if (!waiting) {
      return;
    }

    const delay = Math.max(0, state.config.gap_timeout_ms);
    this.gapTimer = setTimeout(() => this.onGapExpired(), delay);
    this.gapTimer.unref?.();
  }

  private onGapExpired(): void {
    this.gapTimer = null;

    if (this.entries.has(this.nextSeq)) {
      this.pump();
      return;
    }

    let lowest = Number.POSITIVE_INFINITY;
    for (const seq of this.entries.keys()) {
      if (seq > this.nextSeq && seq < lowest) {
        lowest = seq;
      }
    }
    if (lowest === Number.POSITIVE_INFINITY) {
      return;
    }

    // Give up every missing slot before the lowest buffered seq.
    const state = this.sessions.get(this.sessionId);
    if (state) {
      const end = Math.min(lowest, this.nextSeq + MAX_ABANDONED_PER_GAP);
      for (let seq = this.nextSeq; seq < end; seq += 1) {
        state.abandoned_seqs.add(seq);
      }
      state.next_expected_seq = lowest;
    }
    this.nextSeq = lowest;
    this.pump();
  }

  private clearGapTimer(): void {
    if (this.gapTimer) {
      clearTimeout(this.gapTimer);
      this.gapTimer = null;
    }
  }
}

/**
 * Sequencer — session-wide ordering, gaps, duplicates, response cache
 * (PS §6). Never holds a session lock while waiting for a missing predecessor.
 *
 * Documented choices where the PDFs are silent:
 * - The gap timer starts when a buffered seq is blocked by a missing
 *   predecessor and is not reset by further arrivals. Expiry gives up every
 *   missing seq before the lowest buffered one; a new gap starts a new timer.
 * - If `process` throws or returns HTTP 400, the seq is not consumed and not
 *   cached; the error reaches the caller(s) of that delivery.
 * - A buffered delivery whose 8 s request deadline passed before it reached
 *   the head of the queue is rejected without applying any effect.
 */
@Injectable()
export class SequencerService
  implements SequencerServiceContract, OnModuleDestroy
{
  private readonly coordinators = new Map<string, SessionCoordinator>();

  constructor(private readonly sessions: SessionsService) {}

  submit(event: Event, process: SequencerProcessFn): Promise<HttpResult> {
    let coordinator = this.coordinators.get(event.session_id);
    if (!coordinator) {
      coordinator = new SessionCoordinator(event.session_id, this.sessions);
      this.coordinators.set(event.session_id, coordinator);
    }
    return coordinator.submit(event, process);
  }

  /** Diagnostics: buffered deliveries, active gap timer and cursor. */
  stats(sessionId: string) {
    return this.coordinators.get(sessionId)?.stats();
  }

  onModuleDestroy(): void {
    for (const coordinator of this.coordinators.values()) {
      coordinator.dispose();
    }
  }
}
