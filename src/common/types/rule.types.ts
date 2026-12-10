import type { MoneyDecision, RuleReason } from '../constants/enums';

/**
 * Exact rule language (Night Watch Rule Language §1.1–§1.4).
 *
 * Official rulesets arrive with English `text`; the compiler produces the
 * AST below. Rulesets from the grader are always well-formed (RL §1.1) —
 * validate the generated AST, not speculative restrictions on input text.
 */

export const RULE_OPERATORS = [
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'not_in',
  'contains_any',
  'is_missing',
] as const;
export type RuleOperator = (typeof RULE_OPERATORS)[number];

/** JSON scalar a compiled leaf may compare against. */
export type JsonScalar = string | number | boolean | null;

/**
 * Recursive condition AST.
 *
 * Empty `all` is true; empty `any` is false; `not` negates.
 * `is_missing` ignores `value` when present.
 */
export type Condition =
  | { fact: string; op: RuleOperator; value?: unknown }
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition };

export interface RuleOutcome {
  decision: MoneyDecision;
  reason: RuleReason;
  /** Only meaningful on DECLINE; normalized to false when omitted by the model. */
  freeze: boolean;
}

/**
 * One spoken rule as delivered by the grader (RL §1.1).
 * Only metadata is JSON; the rule body is English `text`.
 */
export interface RawRule {
  id: string;
  priority: number;
  enabled: boolean;
  text: string;
}

/** Natural-language ruleset on SESSION_START.config.rules / RULES_UPDATE. */
export interface RawRuleset {
  version: string;
  default: { decision: MoneyDecision; reason: RuleReason };
  rules: RawRule[];
}

/**
 * A compiled rule ready for evaluation.
 *
 * RL §1.1 shows `{id, when, then, stop}`. We also preserve `priority` and
 * `enabled` from the input metadata so evaluation order and skips stay
 * deterministic without a second lookup (AGENTS §8 / RL §1.2).
 */
export interface CompiledRule {
  id: string;
  priority: number;
  enabled: boolean;
  when: Condition;
  then: RuleOutcome;
  stop: boolean;
}

/** Compiled ruleset after successful AST validation. */
export interface CompiledRuleset {
  version: string;
  default: { decision: MoneyDecision; reason: RuleReason };
  rules: CompiledRule[];
}

/**
 * Spec version of the compiler prompt / AST checks.
 * Cache keys must include this so a prompt change invalidates entries.
 */
export const COMPILER_SPEC_VERSION = 'night-watch-rl-1';

/** Value of a resolved fact for evaluation and `facts` echo. */
export type FactValue = string | number | boolean | null;

/** Map of fact keyword → value; missing facts are `null` in responses. */
export type FactMap = Record<string, FactValue>;

/** One matched rule during evaluation (evaluation order). */
export interface MatchedRuleDetail {
  id: string;
  decision: MoneyDecision;
  reason: RuleReason;
  freeze: boolean;
  stop: boolean;
}

/**
 * Result of deterministic rule evaluation.
 *
 * Aggregation of multiple matching decisions is **not** spelled out in the
 * official PDFs. Provisional team assumption (document, do not treat as
 * official): DECLINE > HOLD > APPROVE; reason codes in evaluation order with
 * stable first-seen deduplication; freeze when the final decision is DECLINE
 * and any matched DECLINE rule has `freeze: true`.
 */
export interface RuleResult {
  decision: MoneyDecision;
  reason_codes: RuleReason[];
  matched_rules: string[];
  matched: MatchedRuleDetail[];
  freeze: boolean;
  /** Facts requested by every enabled rule of the live ruleset. */
  facts: FactMap;
}
