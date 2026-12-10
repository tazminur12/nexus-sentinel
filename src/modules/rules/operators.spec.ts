import { evaluateOperator, normalizeForContains } from './operators';

describe('rule operators (RL §1.4)', () => {
  describe('eq / neq', () => {
    it('compares strings case-sensitively without trimming', () => {
      expect(evaluateOperator('eq', 'Cash', 'Cash')).toBe(true);
      expect(evaluateOperator('eq', 'Cash', 'cash')).toBe(false);
      expect(evaluateOperator('eq', ' Cash', 'Cash')).toBe(false);
      expect(evaluateOperator('neq', 'Cash', 'cash')).toBe(true);
    });

    it('requires the same JSON type', () => {
      expect(evaluateOperator('eq', true, 1)).toBe(false);
      expect(evaluateOperator('eq', true, true)).toBe(true);
      expect(evaluateOperator('neq', true, 1)).toBe(false);
      expect(evaluateOperator('neq', null, 1)).toBe(false);
    });

    it('treats missing/null as false for eq and neq', () => {
      expect(evaluateOperator('eq', null, 'x')).toBe(false);
      expect(evaluateOperator('neq', null, 'x')).toBe(false);
    });
  });

  describe('numeric comparisons', () => {
    it('compares whole numbers including >32-bit values', () => {
      const big = 5_000_000_000;
      expect(evaluateOperator('gt', big, 4_000_000_000)).toBe(true);
      expect(evaluateOperator('gte', big, big)).toBe(true);
      expect(evaluateOperator('lt', 1, big)).toBe(true);
      expect(evaluateOperator('lte', big, big)).toBe(true);
    });

    it('never treats booleans as numbers', () => {
      expect(evaluateOperator('gt', true, 0)).toBe(false);
      expect(evaluateOperator('gte', false, 0)).toBe(false);
    });

    it('returns false for missing or incompatible types', () => {
      expect(evaluateOperator('gt', null, 1)).toBe(false);
      expect(evaluateOperator('lt', '10', 5)).toBe(false);
      expect(evaluateOperator('lte', 5, '5')).toBe(false);
    });
  });

  describe('in / not_in', () => {
    it('uses strict typed membership', () => {
      expect(evaluateOperator('in', 'A', ['A', 'B'])).toBe(true);
      expect(evaluateOperator('in', 1, ['1'])).toBe(false);
      expect(evaluateOperator('not_in', 'C', ['A', 'B'])).toBe(true);
      expect(evaluateOperator('not_in', 1, [1, 2])).toBe(false);
    });

    it('handles empty arrays per the language', () => {
      expect(evaluateOperator('in', 'A', [])).toBe(false);
      expect(evaluateOperator('not_in', 'A', [])).toBe(true);
      expect(evaluateOperator('not_in', null, [])).toBe(false);
    });
  });

  describe('contains_any', () => {
    it('matches after NFC normalization and lowercasing', () => {
      const composed = 'Café';
      const decomposed = 'Cafe\u0301';
      expect(normalizeForContains(composed)).toBe(normalizeForContains(decomposed));
      expect(evaluateOperator('contains_any', composed, [decomposed.toUpperCase()])).toBe(
        true,
      );
      expect(evaluateOperator('contains_any', 'Hello WORLD', ['world'])).toBe(true);
    });

    it('matches empty-string elements against any present string', () => {
      expect(evaluateOperator('contains_any', 'x', [''])).toBe(true);
      expect(evaluateOperator('contains_any', 'x', [])).toBe(false);
    });

    it('returns false for non-string facts', () => {
      expect(evaluateOperator('contains_any', 12, ['1'])).toBe(false);
      expect(evaluateOperator('contains_any', null, ['a'])).toBe(false);
    });
  });

  describe('is_missing', () => {
    it('is true only for null/missing facts', () => {
      expect(evaluateOperator('is_missing', null, undefined)).toBe(true);
      expect(evaluateOperator('is_missing', '', undefined)).toBe(false);
      expect(evaluateOperator('is_missing', 0, undefined)).toBe(false);
      expect(evaluateOperator('is_missing', false, undefined)).toBe(false);
    });
  });
});
