/**
 * Types of the exact rule language (Night Watch Rule Language §1.1).
 *
 * These are the shapes a compiled rule takes. Phase 01 does not compile
 * anything yet; the types exist so the compiler, engine and rule modules
 * share one vocabulary.
 */

export type RuleOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'not_in'
  | 'contains_any'
  | 'is_missing';

export type Condition =
  | { fact: string; op: RuleOperator; value?: unknown }
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition };

export interface RuleOutcome {
  decision: 'APPROVE' | 'HOLD' | 'DECLINE';
  reason: string;
  freeze: boolean;
}

/** A compiled rule: condition, outcome and stop flag. */
export interface CompiledRule {
  id: string;
  priority: number;
  when: Condition;
  then: RuleOutcome;
  stop: boolean;
}

/** A compiled ruleset, ready for evaluation. */
export interface CompiledRuleset {
  version: string;
  default: { decision: 'APPROVE' | 'HOLD' | 'DECLINE'; reason: string };
  rules: CompiledRule[];
}
