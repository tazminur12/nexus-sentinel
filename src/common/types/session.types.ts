import type { HoldStatus, Rail } from '../constants/enums';
import type { Event, SessionConfig } from './event.types';
import type { HttpResult } from './response.types';
import type { CompiledRuleset } from './rule.types';

/**
 * Session-local banking and delivery state (PS §5–§6, §10).
 *
 * No cross-session state. Everything below lives inside one `session_id`.
 */

/** Mutable per-account money state for the night. */
export interface AccountState {
  account_id: string;
  customer_id: string;
  /**
   * Available balance: opening balance after approved debits, open holds
   * and credits so far (PS §10.1).
   */
  balance: number;
  /** Freeze lasts until night end; money-in still credits (PS §10.5). */
  frozen: boolean;
}

/**
 * An open or resolved hold created by a final HOLD decision.
 * Keyed by the originating money-out `seq`.
 */
export interface HoldRecord {
  seq: number;
  account_id: string;
  amount: number;
  /** Dhaka `YYYY-MM-DDTHH` bucket of the held event's `ts`. */
  hour_bucket: string;
  rail: Rail | null;
  /** INTERNAL receiver, when applicable. */
  counterparty_account_id: string | null;
  status: HoldStatus;
}

/** Payee confirmed FRAUD via ANALYST_VERDICT on a TRANSFER (PS §10.4). */
export interface ConfirmedFraudRecord {
  /** `counterparty.account_id`. */
  account_id: string;
  confirmed_by_seq: number;
}

/**
 * A future (or gap-waiting) delivery buffered by the sequencer.
 * Waiter promises are owned by the sequencer implementation, not this record.
 */
export interface PendingDelivery {
  event: Event;
  payload_hash: string;
  arrived_at_ms: number;
}

/** Cached HTTP answer for exact duplicate replay (PS §6). */
export interface CachedResponse {
  status: number;
  body: HttpResult['body'];
  payload_hash: string;
}

/**
 * Full mutable state of one simulated night.
 * Only Storage / Sessions / Sequencer / Ledger mutate this; Features and
 * Rules receive {@link SessionSnapshot} only.
 */
export interface SessionState {
  session_id: string;
  config: SessionConfig;
  accounts: Map<string, AccountState>;
  /**
   * Live compiled rules. `null` after a failed SESSION_START compilation
   * (events that reach the engine use the ruleset default only — RL §1.8).
   */
  compiled_rules: CompiledRuleset | null;
  /** Valid processed events in seq order, regardless of decision. */
  history: Event[];
  next_expected_seq: number;
  abandoned_seqs: Set<number>;
  responses: Map<number, CachedResponse>;
  /** Buffered arrivals with seq > next_expected_seq. */
  pending: Map<number, PendingDelivery>;
  holds: Map<number, HoldRecord>;
  /** Final HOLD count per Dhaka hour bucket. */
  hold_counts: Map<string, number>;
  fraud_payees: Set<string>;
  ended: boolean;
}

/**
 * Read-only view for feature resolution and rule evaluation.
 * Callers must not mutate maps/arrays obtained from a snapshot.
 */
export interface SessionSnapshot {
  readonly session_id: string;
  readonly config: Readonly<SessionConfig>;
  readonly accounts: ReadonlyMap<string, Readonly<AccountState>>;
  readonly compiled_rules: CompiledRuleset | null;
  readonly history: readonly Event[];
  readonly holds: ReadonlyMap<number, Readonly<HoldRecord>>;
  readonly fraud_payees: ReadonlySet<string>;
  readonly next_expected_seq: number;
  readonly ended: boolean;
}
