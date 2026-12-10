import type { Decision, EntryMode, Rail, ReasonCode, RuleReason, Verdict } from '../constants/enums';

/**
 * Core domain types for the Night Watch API.
 *
 * Field shapes follow Night Watch Problem Statement §7. Blocks that the spec
 * marks optional are optional here too.
 */

/** A timestamp as sent by the grader: `YYYY-MM-DDTHH:MM:SS+06:00`. */
export type Timestamp = string;

export interface CustomerBlock {
  id: string;
  segment: string;
  age_band: string;
  account_age_days: number;
  last_active_days: number;
  avg_monthly_out: number;
  home_geo: string;
}

export interface CounterpartyBlock {
  account_id: string;
  bank: string;
  name: string;
  /** `YYYY-MM-DD`, or null when the customer never paid this payee. */
  first_seen: string | null;
}

export interface BeneficiaryBlock {
  account_id: string;
  bank: string;
  name: string;
}

export interface MerchantBlock {
  id: string;
  category: string;
  country: string;
}

/** One account of the night, as declared in `SESSION_START.config.accounts`. */
export interface AccountConfig {
  account_id: string;
  customer_id: string;
  balance: number;
}

/** The night-wide configuration carried by `SESSION_START`. */
export interface SessionConfig {
  night_start: Timestamp;
  night_end: Timestamp;
  hold_capacity_per_hour: number;
  /** Session-specific; never hardcoded. */
  gap_timeout_ms: number;
  accounts: AccountConfig[];
}

/** A rule as it arrives: only metadata is JSON, the rule itself is English. */
export interface RawRule {
  id: string;
  priority: number;
  enabled: boolean;
  text: string;
}

export interface RawRuleset {
  version: string;
  default: { decision: Decision; reason: RuleReason };
  rules: RawRule[];
}

/** The event envelope plus the fields of its type. */
export interface RawEvent {
  session_id: string;
  seq: number;
  /**
   * The event type. Kept as a plain string because an unknown type is a
   * `400 UNKNOWN_TYPE` at validation time, not a type error.
   */
  type: string;
  ts: Timestamp;
  received_at: Timestamp;
  customer?: CustomerBlock;
  account_id?: string;
  amount?: number;
  rail?: Rail;
  device_id?: string;
  geo?: string;
  counterparty?: CounterpartyBlock;
  merchant?: MerchantBlock;
  beneficiary?: BeneficiaryBlock;
  config?: SessionConfig;
  rules?: RawRuleset;
  memo?: string | null;
  agent_id?: string;
  card_id?: string;
  entry_mode?: EntryMode;
  biller_category?: string;
  source?: string;
  source_country?: string;
  success?: boolean;
  old_device_id?: string;
  new_device_id?: string;
  method?: string;
  ref_seq?: number;
  verdict?: Verdict;
  [key: string]: unknown;
}

export interface Action {
  type: 'FREEZE';
  account_id: string;
}

/** The response body of a successful `/decide` call (§8.1). */
export interface DecideResponse {
  decision: Decision;
  reason_codes: ReasonCode[];
  matched_rules: string[];
  actions: Action[];
  /** Money events only. */
  balance_after?: number | null;
  /** Facts read by the live rules. */
  facts?: Record<string, unknown>;
  /** Money events only. */
  explanation?: string;
}

/** The body of an error response (§8.4). */
export interface ErrorResponse {
  error: string;
}

/** Error codes the grader grades on (§8.4). */
export const ERROR_CODES = [
  'MALFORMED_JSON',
  'MISSING_FIELD',
  'INVALID_FIELD',
  'UNKNOWN_TYPE',
  'UNKNOWN_SESSION',
  'UNKNOWN_ACCOUNT',
  'PAYLOAD_MISMATCH',
  'STALE_SEQ',
  'COMPILATION_FAILED',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];
