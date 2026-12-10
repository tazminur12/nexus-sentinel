import type { Decision, ReasonCode } from '../constants/enums';
import type { Event, SessionConfig } from '../types/event.types';
import type { DecideResponse, ErrorCode, HttpResult } from '../types/response.types';
import type {
  CompiledRuleset,
  FactMap,
  FactValue,
  RawRuleset,
  RuleResult,
} from '../types/rule.types';
import type { SessionSnapshot, SessionState } from '../types/session.types';

/**
 * Shared Nest module integration contracts (Phase 02).
 *
 * Concrete services implement these interfaces. Method bodies may still throw
 * until later phases; signatures and error behaviour are frozen here so both
 * feature branches share one vocabulary.
 */

/** Structural validation before any session mutation (PS §7, §8.4). */
export interface ValidationServiceContract {
  /**
   * Parse and structurally validate a raw JSON body into a typed {@link Event}.
   *
   * Throws `ApiError` with:
   * - `400 MALFORMED_JSON` — not a JSON object (also Fastify parse failures)
   * - `400 MISSING_FIELD` — required field absent or null
   * - `400 INVALID_FIELD` — wrong type or impossible value
   * - `400 UNKNOWN_TYPE` — `type` not in the closed event-type list
   *
   * Does not mutate session state and does not consume `seq`.
   */
  validateStructure(raw: unknown): Event;

  /**
   * Session-aware checks that need an existing night.
   *
   * Throws `ApiError` with:
   * - `400 UNKNOWN_SESSION` — no SESSION_START for this `session_id`
   * - `400 UNKNOWN_ACCOUNT` — money source or INTERNAL receiver not in config
   *
   * `session` is `null` when the night does not exist yet; SESSION_START is
   * the only type allowed in that case.
   */
  validateContext(event: Event, session: SessionSnapshot | null): void;

  /** Error codes this module may raise (excludes sequencer/compiler codes). */
  readonly errorCodes: readonly ErrorCode[];
}

/** Night lifecycle: create, snapshot, end (PS §5–§6). */
export interface SessionsServiceContract {
  /**
   * Initialise session-local state from `SESSION_START.config`.
   * Opening balances come from `config.accounts`. Does not compile rules.
   *
   * Throws if the session already exists (caller maps to `INVALID_FIELD`).
   */
  create(sessionId: string, config: SessionConfig): SessionState;

  /** Mutable state, or `undefined` when the night was never started. */
  get(sessionId: string): SessionState | undefined;

  /** Read-only snapshot for features/rules; `undefined` if unknown. */
  snapshot(sessionId: string): SessionSnapshot | undefined;

  /** Mark the night ended after `SESSION_END`. */
  end(sessionId: string): void;

  has(sessionId: string): boolean;
}

/**
 * Low-level session registry (in-memory Map only).
 * SessionsService is the domain facade; StorageService is the map.
 */
export interface StorageServiceContract {
  get(sessionId: string): SessionState | undefined;

  /**
   * Create and register a new night. Throws if `sessionId` already exists.
   * `initial` must already contain opening accounts from config.
   */
  create(sessionId: string, initial: SessionState): SessionState;

  has(sessionId: string): boolean;

  remove(sessionId: string): void;

  readonly size: number;
}

/** Spoken rules → validated AST (RL §1). AI only here. */
export interface CompilerServiceContract {
  /**
   * Compile a ruleset atomically before the absolute `deadline` (epoch ms).
   *
   * Resolves with a validated {@link CompiledRuleset}.
   * Rejects / throws `ApiError` `422 COMPILATION_FAILED` on failure.
   * Never evaluates transactions or invents fraud policy.
   */
  compile(ruleset: RawRuleset, deadline: number): Promise<CompiledRuleset>;
}

/** Deterministic evaluation of a compiled ruleset (RL §1.2–§1.4). */
export interface RulesServiceContract {
  /**
   * Evaluate enabled rules in priority order (ties: ascending Unicode id).
   * Stop only on a matching `stop` rule. Use ruleset default when none match.
   *
   * Does not mutate banking state. `factResolver` returns the fact value or
   * `null` when missing; operators treat missing/null/type-mismatch as false
   * except `is_missing`.
   */
  evaluate(
    compiled: CompiledRuleset,
    factResolver: (fact: string) => FactValue,
  ): RuleResult;
}

/** Built-in facts and `f.*` features (RL §1.5–§1.6, §2). */
export interface FeaturesServiceContract {
  /**
   * Resolve every requested fact keyword for the current event against a
   * read-only snapshot. History excludes the current event unless a feature
   * is marked `+current` in the registry.
   *
   * Unknown keywords → `null` (missing), not an error.
   * Must not mutate `snapshot` or session state.
   */
  resolve(
    event: Event,
    snapshot: SessionSnapshot,
    requestedFacts: readonly string[],
  ): FactMap;
}

/**
 * Early ledger classification before / instead of rule evaluation
 * (PS §10.2 steps 1–3). Does not mutate state.
 */
export type LedgerPrecheckResult =
  | { kind: 'MONEY_IN' }
  | { kind: 'ACCOUNT_FROZEN' }
  | { kind: 'INSUFFICIENT_FUNDS' }
  | { kind: 'EVALUATE' }
  | { kind: 'NON_MONEY' }
  | { kind: 'VERDICT' };

/**
 * Final money decision fed into {@link LedgerServiceContract.apply}.
 * Built from precheck early exits or from rules + hold-capacity + freeze.
 */
export interface LedgerApplyInput {
  decision: Decision;
  reason_codes: ReasonCode[];
  matched_rules: string[];
  /** True when step 6 must freeze the source account. */
  freeze: boolean;
  facts?: FactMap;
  explanation?: string;
}

/** Sole owner of financial mutation (PS §10). */
export interface LedgerServiceContract {
  /**
   * Steps 1–3 of the money pipeline, or classify non-money / verdict events.
   * Uses pre-event available balances. Does not mutate state.
   */
  precheck(event: Event, state: SessionSnapshot): LedgerPrecheckResult;

  /**
   * Hold-capacity may be applied by Decide before calling this, or inside
   * `apply` when `outcome.decision === 'HOLD'` — agree in Phase 07/10 that
   * capacity override happens once. Then apply freeze, money effects and
   * `balance_after` (PS §10.2 steps 5–7). Mutates `state` exactly once.
   */
  apply(
    event: Event,
    outcome: LedgerApplyInput,
    state: SessionState,
  ): DecideResponse;

  /**
   * Apply `ANALYST_VERDICT` money effects and fraud-payee confirmation
   * (PS §10.4). Mutates `state`. Returns the ACK body for the verdict event.
   */
  verdict(event: Event, state: SessionState): DecideResponse;
}

/**
 * Callback that processes one eligible event after sequencing admits it.
 * DecideService supplies this; Sequencer must not hold a session lock across
 * the wait for a missing predecessor.
 */
export type SequencerProcessFn = (event: Event) => Promise<HttpResult>;

/** Session-wide ordering, duplicates, gaps, response cache (PS §6). */
export interface SequencerServiceContract {
  /**
   * Admit `event` into the night's seq order.
   *
   * - Exact duplicate → replay cached {@link HttpResult} without calling `process`.
   * - Same seq, different payload → `409 PAYLOAD_MISMATCH`.
   * - Seq already abandoned / past → `409 STALE_SEQ`.
   * - Future seq → buffer; wait for predecessors or `gap_timeout_ms`, then
   *   call `process` for each eligible seq in order.
   * - `process` runs under the session mutation queue (not while sleeping).
   *
   * Resolves the caller's HTTP response for this delivery.
   */
  submit(event: Event, process: SequencerProcessFn): Promise<HttpResult>;
}

/** Orchestrates validation → sequencing → compile/rules/ledger (PS §10). */
export interface DecideServiceContract {
  /**
   * Handle one `/decide` body end-to-end within the 8 s request budget.
   * Returns the HTTP status and body; does not invent successful answers
   * for unimplemented phases — callers still throw until wired.
   */
  decide(raw: unknown): Promise<HttpResult>;
}
