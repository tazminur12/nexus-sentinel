import type { Condition } from '../../common/types/rule.types';
import type { FactValue } from '../../common/types/rule.types';
import { evaluateOperator } from './operators';

/**
 * Recursive condition evaluation (RL §1.3).
 *
 * Empty `all` → true; empty `any` → false; `not` negates.
 */

export function evaluateCondition(
  condition: Condition,
  resolve: (fact: string) => FactValue,
): boolean {
  if ('all' in condition) {
    if (condition.all.length === 0) {
      return true;
    }

    return condition.all.every((child) => evaluateCondition(child, resolve));
  }

  if ('any' in condition) {
    if (condition.any.length === 0) {
      return false;
    }

    return condition.any.some((child) => evaluateCondition(child, resolve));
  }

  if ('not' in condition) {
    return !evaluateCondition(condition.not, resolve);
  }

  const factValue = resolve(condition.fact);
  return evaluateOperator(condition.op, factValue, condition.value);
}
