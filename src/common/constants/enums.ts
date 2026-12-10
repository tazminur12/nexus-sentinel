/**
 * Decisions, reason codes and pipeline error codes.
 *
 * Sources: Night Watch Problem Statement §8.1 (decisions), §8.3 (reason
 * codes), §8.4 (error codes).
 */

export const DECISIONS = ['APPROVE', 'HOLD', 'DECLINE', 'ACK'] as const;
export type Decision = (typeof DECISIONS)[number];

/** Fraud families a rule may report. */
export const FRAUD_REASONS = [
  'ACCOUNT_TAKEOVER',
  'MULE_ACTIVITY',
  'SOCIAL_ENGINEERING_SCAM',
  'CARD_TESTING',
  'DORMANT_REACTIVATION',
] as const;
export type FraudReason = (typeof FRAUD_REASONS)[number];

/** `NONE` plus the fraud families: what `then.reason` may hold. */
export const RULE_REASONS = ['NONE', ...FRAUD_REASONS] as const;
export type RuleReason = (typeof RULE_REASONS)[number];

/** System codes set by the decision pipeline, never by a rule. */
export const SYSTEM_REASONS = [
  'ACCOUNT_FROZEN',
  'INSUFFICIENT_FUNDS',
  'HOLD_CAPACITY_EXCEEDED',
] as const;
export type SystemReason = (typeof SYSTEM_REASONS)[number];

/** Every reason code that can appear in `reason_codes`. */
export const REASON_CODES = ['NONE', ...FRAUD_REASONS, ...SYSTEM_REASONS] as const;
export type ReasonCode = (typeof REASON_CODES)[number];

export const ACTION_TYPES = ['FREEZE'] as const;
export type ActionType = (typeof ACTION_TYPES)[number];

export const RAILS = ['NPSB', 'BEFTN', 'RTGS', 'INTERNAL'] as const;
export type Rail = (typeof RAILS)[number];

export const ENTRY_MODES = ['ONLINE', 'POS'] as const;
export type EntryMode = (typeof ENTRY_MODES)[number];

export const VERDICTS = ['FRAUD', 'LEGIT'] as const;
export type Verdict = (typeof VERDICTS)[number];
