import { Injectable } from '@nestjs/common';

import { HTTP_BAD_REQUEST } from '../../common/constants/protocol';
import type { SessionsServiceContract } from '../../common/contracts';
import { ApiError } from '../../common/filters/api-exception.filter';
import type { Event, SessionConfig } from '../../common/types/event.types';
import type { CompiledRuleset } from '../../common/types/rule.types';
import type {
  AccountState,
  CachedResponse,
  HoldRecord,
  SessionSnapshot,
  SessionState,
} from '../../common/types/session.types';
import {
  createFallbackRuleset,
  createSessionState,
  findEventInHistoryBySeq,
  freezeClone,
  toSessionSnapshot,
} from '../../infrastructure/storage/session.store';
import { StorageService } from '../../infrastructure/storage/storage.service';

/**
 * Session lifecycle and safe state access (Problem Statement §5–§6, §10;
 * Rule Language §1.6, §1.8).
 *
 * One session is one simulated night. `SESSION_START` creates it;
 * `SESSION_END` marks it ended without deleting history or cached responses.
 * Financial mutations (debits, credits, holds, freezes, verdicts) belong
 * exclusively to {@link LedgerService}.
 */
@Injectable()
export class SessionsService implements SessionsServiceContract {
  constructor(private readonly storage: StorageService) {}

  /**
   * Initialize session-local state from `SESSION_START.config`.
   * Opening balances come from `config.accounts`. Does not compile rules.
   *
   * Throws `ApiError(INVALID_FIELD, 400)` when `sessionId` is empty or
   * already exists (without mutating the existing session).
   */
  create(sessionId: string, config: SessionConfig): SessionState {
    if (!sessionId || typeof sessionId !== 'string') {
      throw new ApiError(
        'INVALID_FIELD',
        HTTP_BAD_REQUEST,
        'Session id must be a non-empty string',
      );
    }

    if (this.storage.has(sessionId)) {
      throw new ApiError(
        'INVALID_FIELD',
        HTTP_BAD_REQUEST,
        `Session already exists: ${sessionId}`,
      );
    }

    const state = createSessionState(sessionId, config);
    return this.storage.create(sessionId, state);
  }

  /** Mutable state for internal engine consumers (Sequencer/Ledger). */
  get(sessionId: string): SessionState | undefined {
    return this.storage.get(sessionId);
  }

  /** Point-in-time read-only snapshot for Features and Rules. */
  snapshot(sessionId: string): SessionSnapshot | undefined {
    const state = this.storage.get(sessionId);
    return state ? toSessionSnapshot(state) : undefined;
  }

  /**
   * Mark the night ended after `SESSION_END`.
   * Preserves state, history, and response cache so duplicates/late arrivals
   * continue to behave deterministically.
   */
  end(sessionId: string): void {
    const state = this.requireSession(sessionId);
    state.ended = true;
  }

  /** True when the session has been created. */
  has(sessionId: string): boolean {
    return this.storage.has(sessionId);
  }

  /**
   * Atomically replace the active compiled ruleset (`SESSION_START` success or
   * `RULES_UPDATE` success). Preserves all history, balances, holds, freezes,
   * fraud payees, and sequencing state.
   */
  setCompiledRules(sessionId: string, ruleset: CompiledRuleset): void {
    const state = this.requireSession(sessionId);
    state.compiled_rules = freezeClone(ruleset);
  }

  /**
   * Returns the live compiled ruleset, or the RL §1.8 default-only fallback
   * ruleset when `SESSION_START` compilation failed (`compiled_rules === null`).
   */
  getEffectiveRuleset(sessionId: string): CompiledRuleset | undefined {
    const state = this.storage.get(sessionId);
    if (!state) {
      return undefined;
    }

    return state.compiled_rules ?? createFallbackRuleset(state.config);
  }

  /** Active ruleset version string, falling back to `config.rules.version`. */
  getActiveRulesetVersion(sessionId: string): string | undefined {
    const state = this.storage.get(sessionId);
    if (!state) {
      return undefined;
    }

    return state.compiled_rules
      ? state.compiled_rules.version
      : state.config.rules.version;
  }

  /**
   * Append one valid, non-duplicate, non-abandoned processed event to the
   * session's seq-ordered history (RL §1.6).
   *
   * Returns `true` if appended, `false` if skipped as duplicate or abandoned.
   * Throws on cross-session or out-of-order (`seq < lastSeq`) attempts.
   */
  appendHistory(sessionId: string, event: Event): boolean {
    const state = this.requireSession(sessionId);

    if (event.session_id !== sessionId) {
      throw new Error(
        `Cannot append event for session "${event.session_id}" to session "${sessionId}"`,
      );
    }

    if (state.abandoned_seqs.has(event.seq)) {
      return false;
    }

    if (findEventInHistoryBySeq(state.history, event.seq) !== undefined) {
      return false;
    }

    if (state.history.length > 0) {
      const lastSeq = state.history[state.history.length - 1].seq;
      if (event.seq < lastSeq) {
        throw new Error(
          `Out-of-order history append for session "${sessionId}": seq ${event.seq} < last seq ${lastSeq}`,
        );
      }
    }

    state.history.push(freezeClone(event));
    return true;
  }

  /** Read-only event history in ascending `seq` order for the feature engine. */
  getHistory(sessionId: string): readonly Event[] | undefined {
    const state = this.storage.get(sessionId);
    if (!state) {
      return undefined;
    }

    return Object.freeze(
      state.history.map((event) =>
        Object.isFrozen(event) ? event : freezeClone(event),
      ),
    );
  }

  /** Look up a processed event in history by `seq` (supports `ANALYST_VERDICT`). */
  getEventBySeq(sessionId: string, seq: number): Readonly<Event> | undefined {
    const state = this.storage.get(sessionId);
    if (!state) {
      return undefined;
    }

    const found = findEventInHistoryBySeq(state.history, seq);
    if (!found) {
      return undefined;
    }

    return Object.isFrozen(found) ? found : freezeClone(found);
  }

  /** Read-only account lookup by `account_id`. */
  getAccount(
    sessionId: string,
    accountId: string,
  ): Readonly<AccountState> | undefined {
    const account = this.storage.get(sessionId)?.accounts.get(accountId);
    return account ? Object.freeze({ ...account }) : undefined;
  }

  /** True when `accountId` is declared in this session's config. */
  hasAccount(sessionId: string, accountId: string): boolean {
    return this.storage.get(sessionId)?.accounts.has(accountId) ?? false;
  }

  /** Read-only account lookup by `customer_id` (1:1 per PS §7.5). */
  getAccountByCustomerId(
    sessionId: string,
    customerId: string,
  ): Readonly<AccountState> | undefined {
    const state = this.storage.get(sessionId);
    if (!state) {
      return undefined;
    }

    for (const account of state.accounts.values()) {
      if (account.customer_id === customerId) {
        return Object.freeze({ ...account });
      }
    }

    return undefined;
  }

  /** Read-only hold record lookup by originating `seq`. */
  getHold(sessionId: string, seq: number): Readonly<HoldRecord> | undefined {
    const hold = this.storage.get(sessionId)?.holds.get(seq);
    return hold ? Object.freeze({ ...hold }) : undefined;
  }

  /** Number of final HOLDs recorded in the given Dhaka `YYYY-MM-DDTHH` bucket. */
  getHoldCount(sessionId: string, hourBucket: string): number | undefined {
    const state = this.storage.get(sessionId);
    if (!state) {
      return undefined;
    }

    return state.hold_counts.get(hourBucket) ?? 0;
  }

  /** True if `counterpartyAccountId` has been confirmed FRAUD in this session. */
  isConfirmedFraudPayee(
    sessionId: string,
    counterpartyAccountId: string,
  ): boolean {
    return (
      this.storage.get(sessionId)?.fraud_payees.has(counterpartyAccountId) ??
      false
    );
  }

  /** Read-only lookup of a cached HTTP response for `seq`. */
  getCachedResponse(
    sessionId: string,
    seq: number,
  ): Readonly<CachedResponse> | undefined {
    const cached = this.storage.get(sessionId)?.responses.get(seq);
    return cached ? freezeClone(cached) : undefined;
  }

  private requireSession(sessionId: string): SessionState {
    const state = this.storage.get(sessionId);
    if (!state) {
      throw new ApiError(
        'UNKNOWN_SESSION',
        HTTP_BAD_REQUEST,
        `Unknown session: ${sessionId}`,
      );
    }

    return state;
  }
}
