import type { Condition, RuleOperator } from '../../../common/types/rule.types';
import type { CompiledRuleBody } from '../cache/compilation-cache';
import { MAX_CONDITION_DEPTH } from './ast-schema';

export interface SemanticValidationResult {
  ok: boolean;
  errors: string[];
  /** Normalized body (freeze cleared on non-DECLINE, etc.). */
  normalized?: CompiledRuleBody;
}

/**
 * Semantic checks after structural validation.
 *
 * Unknown facts are allowed (RL: missing at runtime, not compile failure).
 */
export function validateCompiledRuleSemantics(
  body: CompiledRuleBody,
): SemanticValidationResult {
  const errors: string[] = [];

  const depth = conditionDepth(body.when);
  if (depth > MAX_CONDITION_DEPTH) {
    errors.push(`condition nesting depth ${depth} exceeds ${MAX_CONDITION_DEPTH}`);
  }

  collectConditionErrors(body.when, errors);

  let freeze = body.then.freeze;
  if (freeze && body.then.decision !== 'DECLINE') {
    // Freeze is only defined on DECLINE (RL §1.2). Normalize rather than invent policy.
    freeze = false;
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: [],
    normalized: {
      when: body.when,
      then: {
        decision: body.then.decision,
        reason: body.then.reason,
        freeze,
      },
      stop: body.stop,
    },
  };
}

function conditionDepth(condition: Condition, depth = 1): number {
  if ('all' in condition) {
    if (condition.all.length === 0) {
      return depth;
    }
    return Math.max(
      ...condition.all.map((child) => conditionDepth(child, depth + 1)),
    );
  }

  if ('any' in condition) {
    if (condition.any.length === 0) {
      return depth;
    }
    return Math.max(
      ...condition.any.map((child) => conditionDepth(child, depth + 1)),
    );
  }

  if ('not' in condition) {
    return conditionDepth(condition.not, depth + 1);
  }

  return depth;
}

function collectConditionErrors(condition: Condition, errors: string[]): void {
  if ('all' in condition) {
    for (const child of condition.all) {
      collectConditionErrors(child, errors);
    }
    return;
  }

  if ('any' in condition) {
    for (const child of condition.any) {
      collectConditionErrors(child, errors);
    }
    return;
  }

  if ('not' in condition) {
    collectConditionErrors(condition.not, errors);
    return;
  }

  validateLeaf(condition.fact, condition.op, condition.value, errors);
}

function validateLeaf(
  fact: string,
  op: RuleOperator,
  value: unknown,
  errors: string[],
): void {
  if (typeof fact !== 'string' || fact.length === 0) {
    errors.push('leaf fact must be a non-empty string');
    return;
  }

  switch (op) {
    case 'is_missing':
      return;
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      if (!isWholeNumber(value)) {
        errors.push(`${op} requires a whole-number value for fact ${fact}`);
      }
      return;
    case 'in':
    case 'not_in':
      if (!Array.isArray(value)) {
        errors.push(`${op} requires an array value for fact ${fact}`);
      }
      return;
    case 'contains_any':
      if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
        errors.push(`contains_any requires a string array for fact ${fact}`);
      }
      return;
    case 'eq':
    case 'neq':
      if (
        value !== null &&
        typeof value !== 'string' &&
        typeof value !== 'number' &&
        typeof value !== 'boolean'
      ) {
        errors.push(`${op} value must be a JSON scalar for fact ${fact}`);
      }
      if (typeof value === 'number' && !Number.isFinite(value)) {
        errors.push(`${op} numeric value must be finite for fact ${fact}`);
      }
      return;
    default:
      errors.push(`unsupported operator ${String(op)}`);
  }
}

function isWholeNumber(value: unknown): boolean {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Number.isInteger(value)
  );
}
