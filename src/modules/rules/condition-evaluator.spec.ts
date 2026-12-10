import { evaluateCondition } from './condition-evaluator';
import type { FactValue } from '../../common/types/rule.types';

describe('condition evaluator (RL §1.3)', () => {
  const facts: Record<string, FactValue> = {
    'event.amount': 100,
    'event.memo': null,
    'counterparty.is_new': true,
  };

  const resolve = (fact: string): FactValue =>
    Object.prototype.hasOwnProperty.call(facts, fact) ? facts[fact] : null;

  it('evaluates empty all as true and empty any as false', () => {
    expect(evaluateCondition({ all: [] }, resolve)).toBe(true);
    expect(evaluateCondition({ any: [] }, resolve)).toBe(false);
  });

  it('evaluates nested all / any / not', () => {
    const condition = {
      all: [
        { fact: 'counterparty.is_new', op: 'eq' as const, value: true },
        {
          any: [
            { fact: 'event.amount', op: 'gte' as const, value: 50 },
            { fact: 'event.amount', op: 'lt' as const, value: 0 },
          ],
        },
      ],
    };

    expect(evaluateCondition(condition, resolve)).toBe(true);
    expect(
      evaluateCondition({ not: condition }, resolve),
    ).toBe(false);
  });

  it('turns a false leaf into true under not (including missing neq)', () => {
    // neq on missing → false; not → true (RL §1.4 intended).
    expect(
      evaluateCondition(
        { not: { fact: 'missing.fact', op: 'neq', value: 1 } },
        resolve,
      ),
    ).toBe(true);
  });

  it('treats null event.memo as missing for is_missing', () => {
    expect(
      evaluateCondition(
        { fact: 'event.memo', op: 'is_missing', value: null },
        resolve,
      ),
    ).toBe(true);
  });
});
