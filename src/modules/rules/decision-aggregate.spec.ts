import { aggregateMatchedRules } from './decision-aggregate';
import type { MatchedRuleDetail } from '../../common/types/rule.types';

/**
 * Characterises the documented provisional multi-match aggregation
 * (PDFs do not define official multi-match decision merge — see FINAL_AUDIT A1).
 * Do not treat this as an official Night Watch requirement.
 */
describe('aggregateMatchedRules (documented provisional behaviour)', () => {
  const match = (
    partial: Partial<MatchedRuleDetail> & Pick<MatchedRuleDetail, 'id' | 'decision'>,
  ): MatchedRuleDetail => ({
    reason: 'NONE',
    freeze: false,
    stop: false,
    ...partial,
  });

  it('ranks DECLINE over HOLD over APPROVE', () => {
    const result = aggregateMatchedRules([
      match({ id: 'R-H', decision: 'HOLD', reason: 'ACCOUNT_TAKEOVER' }),
      match({
        id: 'R-D',
        decision: 'DECLINE',
        reason: 'MULE_ACTIVITY',
        freeze: true,
      }),
    ]);
    expect(result.decision).toBe('DECLINE');
    expect(result.freeze).toBe(true);
    expect(result.matched_rules).toEqual(['R-H', 'R-D']);
    expect(result.reason_codes).toEqual(['ACCOUNT_TAKEOVER', 'MULE_ACTIVITY']);
  });

  it('dedupes reason codes in evaluation order', () => {
    const result = aggregateMatchedRules([
      match({ id: 'A', decision: 'HOLD', reason: 'CARD_TESTING' }),
      match({ id: 'B', decision: 'HOLD', reason: 'CARD_TESTING' }),
      match({ id: 'C', decision: 'APPROVE', reason: 'NONE' }),
    ]);
    expect(result.decision).toBe('HOLD');
    expect(result.reason_codes).toEqual(['CARD_TESTING', 'NONE']);
  });

  it('sets freeze only when final decision is DECLINE and a DECLINE rule freezes', () => {
    const noFreeze = aggregateMatchedRules([
      match({ id: 'H', decision: 'HOLD', freeze: false }),
      match({ id: 'D', decision: 'DECLINE', freeze: false, reason: 'MULE_ACTIVITY' }),
    ]);
    expect(noFreeze.freeze).toBe(false);

    const withFreeze = aggregateMatchedRules([
      match({ id: 'D', decision: 'DECLINE', freeze: true, reason: 'MULE_ACTIVITY' }),
    ]);
    expect(withFreeze.freeze).toBe(true);
  });
});
