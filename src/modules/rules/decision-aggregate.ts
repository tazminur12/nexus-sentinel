import type { MoneyDecision, RuleReason } from '../../common/constants/enums';
import type { MatchedRuleDetail } from '../../common/types/rule.types';

/**
 * Aggregate matched rule outcomes.
 *
 * The official PDFs do not define multi-match aggregation (SHARED_CONTRACTS
 * §8.1). This implements the Phase 02 agreed provisional semantics only —
 * not a new invention:
 * - decision: DECLINE > HOLD > APPROVE
 * - reason_codes: evaluation order, stable first-seen dedupe
 * - freeze: final decision is DECLINE and any matched DECLINE has freeze
 */

const DECISION_RANK: Record<MoneyDecision, number> = {
  APPROVE: 0,
  HOLD: 1,
  DECLINE: 2,
};

export function aggregateMatchedRules(matched: readonly MatchedRuleDetail[]): {
  decision: MoneyDecision;
  reason_codes: RuleReason[];
  matched_rules: string[];
  freeze: boolean;
} {
  let decision: MoneyDecision = 'APPROVE';

  for (const rule of matched) {
    if (DECISION_RANK[rule.decision] > DECISION_RANK[decision]) {
      decision = rule.decision;
    }
  }

  const reason_codes: RuleReason[] = [];
  const seenReasons = new Set<RuleReason>();

  for (const rule of matched) {
    if (!seenReasons.has(rule.reason)) {
      seenReasons.add(rule.reason);
      reason_codes.push(rule.reason);
    }
  }

  const freeze =
    decision === 'DECLINE' &&
    matched.some((rule) => rule.decision === 'DECLINE' && rule.freeze);

  return {
    decision,
    reason_codes,
    matched_rules: matched.map((rule) => rule.id),
    freeze,
  };
}
