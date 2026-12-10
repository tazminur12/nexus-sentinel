import type { CompiledRule } from '../../common/types/rule.types';

/**
 * Evaluation order (RL §1.2): lower priority first; ties by ascending
 * Unicode code-point order of `id` (not localeCompare).
 */

export function sortRulesForEvaluation(
  rules: readonly CompiledRule[],
): CompiledRule[] {
  return [...rules].sort((left, right) => {
    if (left.priority !== right.priority) {
      return left.priority - right.priority;
    }

    return compareByCodePoint(left.id, right.id);
  });
}

export function compareByCodePoint(left: string, right: string): number {
  let leftIndex = 0;
  let rightIndex = 0;

  while (leftIndex < left.length && rightIndex < right.length) {
    const leftPoint = left.codePointAt(leftIndex) ?? 0;
    const rightPoint = right.codePointAt(rightIndex) ?? 0;
    const delta = leftPoint - rightPoint;

    if (delta !== 0) {
      return delta;
    }

    leftIndex += leftPoint > 0xffff ? 2 : 1;
    rightIndex += rightPoint > 0xffff ? 2 : 1;
  }

  // Remaining code-unit length after equal shared prefixes.
  return left.length - leftIndex - (right.length - rightIndex);
}
