import type { RuleOperator } from '../../common/types/rule.types';
import type { FactValue } from '../../common/types/rule.types';

/**
 * Leaf operators (Night Watch Rule Language §1.4).
 *
 * Missing/null/incompatible → false for every operator except `is_missing`.
 * No evaluation errors; no third truth value.
 */

export function evaluateOperator(
  op: RuleOperator,
  fact: FactValue,
  value: unknown,
): boolean {
  switch (op) {
    case 'is_missing':
      return fact === null || fact === undefined;
    case 'eq':
      return isPresent(fact) && sameJsonType(fact, value) && fact === value;
    case 'neq':
      // Missing/null/type-mismatch → false (RL §1.4), not "not equal".
      return isPresent(fact) && sameJsonType(fact, value) && fact !== value;
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte':
      return compareNumeric(op, fact, value);
    case 'in':
      return membership(fact, value, true);
    case 'not_in':
      return membership(fact, value, false);
    case 'contains_any':
      return containsAny(fact, value);
    default:
      return false;
  }
}

function isPresent(fact: FactValue): fact is Exclude<FactValue, null> {
  return fact !== null && fact !== undefined;
}

/** Strict JSON type equality: string | number | boolean | null. */
function sameJsonType(fact: FactValue, value: unknown): boolean {
  if (fact === null) {
    return value === null;
  }

  return typeof fact === typeof value;
}

function compareNumeric(
  op: 'gt' | 'gte' | 'lt' | 'lte',
  fact: FactValue,
  value: unknown,
): boolean {
  if (typeof fact !== 'number' || typeof value !== 'number') {
    return false;
  }

  if (!Number.isFinite(fact) || !Number.isFinite(value)) {
    return false;
  }

  // Booleans are never numbers (already excluded by typeof).
  switch (op) {
    case 'gt':
      return fact > value;
    case 'gte':
      return fact >= value;
    case 'lt':
      return fact < value;
    case 'lte':
      return fact <= value;
  }
}

function membership(
  fact: FactValue,
  value: unknown,
  requireIn: boolean,
): boolean {
  if (!Array.isArray(value)) {
    return false;
  }

  if (!isPresent(fact)) {
    return false;
  }

  if (value.length === 0) {
    // Empty in → false; empty not_in → true for a present compatible fact.
    return !requireIn;
  }

  const found = value.some(
    (element) => sameJsonType(fact, element) && fact === element,
  );

  return requireIn ? found : !found;
}

function containsAny(fact: FactValue, value: unknown): boolean {
  if (typeof fact !== 'string' || !Array.isArray(value)) {
    return false;
  }

  if (value.length === 0) {
    return false;
  }

  if (!value.every((item) => typeof item === 'string')) {
    return false;
  }

  const haystack = normalizeForContains(fact);

  for (const element of value) {
    // Empty-string element matches any present string (RL §1.4).
    if (element === '') {
      return true;
    }

    if (haystack.includes(normalizeForContains(element))) {
      return true;
    }
  }

  return false;
}

/** Unicode NFC + lowercase for contains_any (RL §1.4). */
export function normalizeForContains(text: string): string {
  return text.normalize('NFC').toLowerCase();
}
