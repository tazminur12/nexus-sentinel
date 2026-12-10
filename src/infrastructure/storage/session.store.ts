import { Injectable } from '@nestjs/common';

import type { RawEvent } from '../../common/types/event.types';
import { payloadHash } from '../../common/utils/hash';

/**
 * A stored response, keyed by the seq it answers.
 *
 * The grader re-delivers events (§6: "the same event may reach you more than
 * once"), and a duplicate must repeat the answer given the first time —
 * even if the rules changed in between.
 */
export interface StoredResponse {
  /** HTTP status of the original answer. */
  status: number;
  /** The original response body. */
  body: unknown;
  /** Hash of the payload that produced this answer. */
  payloadHash: string;
}

/** A seq the night has already given up on. */
export interface SeqRecord {
  hash: string;
  response: StoredResponse;
}

/**
 * In-memory store of one simulated night.
 *
 * One session is one night; nights are fully isolated and nothing carries
 * over between them (Problem Statement §5). Phase 01 only needs the shape of
 * the store — the sequencer, ledger and session modules fill it in later.
 */
@Injectable()
export class SessionStore {
  /** Responses already given, by seq. */
  readonly responses = new Map<number, StoredResponse>();

  /** Payloads already seen, by seq, to detect `PAYLOAD_MISMATCH`. */
  readonly seenPayloads = new Map<number, string>();

  /** Seqs the night has already given up on, to detect `STALE_SEQ`. */
  readonly abandonedSeqs = new Set<number>();

  /** The event history of the night, in seq order. */
  readonly history: RawEvent[] = [];

  /** The seq the night is currently waiting on. */
  nextExpectedSeq = 1;

  /** Returns the stored answer for `seq`, if there is one. */
  getResponse(seq: number): StoredResponse | undefined {
    return this.responses.get(seq);
  }

  /** Stores the answer for `seq` together with the payload that produced it. */
  putResponse(seq: number, event: RawEvent, status: number, body: unknown): void {
    const hash = payloadHash(event);
    this.responses.set(seq, { status, body, payloadHash: hash });
    this.seenPayloads.set(seq, hash);
  }

  /** The hash recorded for `seq`, if the seq was ever seen. */
  getPayloadHash(seq: number): string | undefined {
    return this.seenPayloads.get(seq);
  }

  /** Forgets everything about this night. */
  reset(): void {
    this.responses.clear();
    this.seenPayloads.clear();
    this.abandonedSeqs.clear();
    this.history.length = 0;
    this.nextExpectedSeq = 1;
  }
}
