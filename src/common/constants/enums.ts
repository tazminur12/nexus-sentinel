/**
 * Decisions, reason codes and pipeline enumerations.
 *
 * Sources: Night Watch Problem Statement §7.4–§7.5, §8.1, §8.3, §8.4.
 */

export const DECISIONS = ['APPROVE', 'HOLD', 'DECLINE', 'ACK'] as const;
export type Decision = (typeof DECISIONS)[number];

/** Money-pipeline decisions only (never ACK). */
export const MONEY_DECISIONS = ['APPROVE', 'HOLD', 'DECLINE'] as const;
export type MoneyDecision = (typeof MONEY_DECISIONS)[number];

/** Fraud families a rule may report. */
export const FRAUD_REASONS = [
  'ACCOUNT_TAKEOVER',
  'MULE_ACTIVITY',
  'SOCIAL_ENGINEERING_SCAM',
  'CARD_TESTING',
  'DORMANT_REACTIVATION',
] as const;
export type FraudReason = (typeof FRAUD_REASONS)[number];

/** `NONE` plus the fraud families: what `then.reason` / ruleset default may hold. */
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

export const CUSTOMER_SEGMENTS = [
  'STUDENT',
  'SALARIED',
  'BUSINESS',
  'ELDERLY',
  'EXPAT_FAMILY',
  'GENERAL',
] as const;
export type CustomerSegment = (typeof CUSTOMER_SEGMENTS)[number];

export const AGE_BANDS = ['18-25', '26-35', '36-45', '46-59', '60+'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

export const HOLD_STATUSES = ['OPEN', 'CAPTURED', 'RELEASED'] as const;
export type HoldStatus = (typeof HOLD_STATUSES)[number];
