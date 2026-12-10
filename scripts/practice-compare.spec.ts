import {
  compareDelivery,
  factsEqual,
  stableEqual,
} from './practice-compare';

describe('practice-compare', () => {
  it('ignores explanation and compares scored fields', () => {
    const result = compareDelivery(
      200,
      {
        decision: 'HOLD',
        reason_codes: ['ACCOUNT_TAKEOVER'],
        matched_rules: ['R-1'],
        actions: [],
        balance_after: 100,
        facts: { 'f.out_count_10m': 1 },
        explanation: 'expected text',
      },
      200,
      {
        decision: 'HOLD',
        reason_codes: ['ACCOUNT_TAKEOVER'],
        matched_rules: ['R-1'],
        actions: [],
        balance_after: 100,
        facts: { 'f.out_count_10m': 1 },
        explanation: 'different unscored text',
      },
    );

    expect(result.ok).toBe(true);
    expect(result.mismatches).toEqual([]);
  });

  it('treats facts key order as unscored', () => {
    expect(
      factsEqual(
        { 'f.a': 1, 'account.balance': 2 },
        { 'account.balance': 2, 'f.a': 1 },
      ),
    ).toBe(true);
  });

  it('flags reason_codes order mismatches', () => {
    const result = compareDelivery(
      200,
      { reason_codes: ['A', 'B'] },
      200,
      { reason_codes: ['B', 'A'] },
    );
    expect(result.ok).toBe(false);
    expect(result.mismatches[0]?.field).toBe('reason_codes');
  });

  it('compares error codes on 4xx', () => {
    const result = compareDelivery(
      409,
      { error: 'STALE_SEQ' },
      409,
      { error: 'STALE_SEQ' },
    );
    expect(result.ok).toBe(true);
    expect(stableEqual({ a: 1 }, { a: 1 })).toBe(true);
  });
});
