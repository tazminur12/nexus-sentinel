import type { Decision, ReasonCode } from '../constants/enums';
import type { FactMap } from './rule.types';

/**
 * Response and error shapes graded by the Night Watch harness (PS §8).
 */

export interface FreezeAction {
  type: 'FREEZE';
  account_id: string;
}

export type Action = FreezeAction;

/** Successful `/decide` body (PS §8.1–§8.2). */
export interface DecideResponse {
  decision: Decision;
  reason_codes: ReasonCode[];
  matched_rules: string[];
  actions: Action[];
  /**
   * Available balance of `account_id` after this event.
   * Money events only; omit or null on non-money.
   */
  balance_after?: number | null;
  /**
   * Facts read by enabled rules of the live ruleset.
   * Omit or `{}` when the rule engine was not reached.
   */
  facts?: FactMap;
  /** Required on money events; unscored (PS §8.2). */
  explanation?: string;
}

/** Canonical non-money ACK (PS §8.2). */
export const ACK_RESPONSE: DecideResponse = {
  decision: 'ACK',
  reason_codes: ['NONE'],
  matched_rules: [],
  actions: [],
};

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

/** Error body (PS §8.4): exactly `{ "error": "CODE" }`. */
export interface ErrorResponse {
  error: ErrorCode;
}

/** HTTP status + body returned to the grader for one delivery. */
export interface HttpResult {
  status: number;
  body: DecideResponse | ErrorResponse;
}
