import type { CompiledRule, Condition } from '../../common/types/rule.types';

/**
 * Collect every leaf fact keyword referenced by enabled rules (PS §8.2).
 *
 * Includes facts from rules that may never run due to an earlier `stop`.
 */

export function collectFactsFromEnabledRules(
  rules: readonly CompiledRule[],
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const rule of rules) {
    if (!rule.enabled) {
      continue;
    }

    collectFromCondition(rule.when, seen, ordered);
  }

  return ordered;
}

function collectFromCondition(
  condition: Condition,
  seen: Set<string>,
  ordered: string[],
): void {
  if ('all' in condition) {
    for (const child of condition.all) {
      collectFromCondition(child, seen, ordered);
    }
    return;
  }

  if ('any' in condition) {
    for (const child of condition.any) {
      collectFromCondition(child, seen, ordered);
    }
    return;
  }

  if ('not' in condition) {
    collectFromCondition(condition.not, seen, ordered);
    return;
  }

  if (!seen.has(condition.fact)) {
    seen.add(condition.fact);
    ordered.push(condition.fact);
  }
}
