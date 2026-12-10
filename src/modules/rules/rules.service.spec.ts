import { RulesService } from './rules.service';
import type { CompiledRuleset, FactValue } from '../../common/types/rule.types';
import { compareByCodePoint } from './rule-order';

describe('RulesService', () => {
  const service = new RulesService();

  function resolver(map: Record<string, FactValue>) {
    return (fact: string): FactValue =>
      Object.prototype.hasOwnProperty.call(map, fact) ? map[fact] : null;
  }

  it('skips disabled rules and uses the default when nothing matches', () => {
    const compiled: CompiledRuleset = {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [
        {
          id: 'R-OFF',
          priority: 1,
          enabled: false,
          when: { all: [] },
          then: { decision: 'DECLINE', reason: 'CARD_TESTING', freeze: true },
          stop: true,
        },
      ],
    };

    const result = service.evaluate(compiled, resolver({}));
    expect(result.decision).toBe('APPROVE');
    expect(result.reason_codes).toEqual(['NONE']);
    expect(result.matched_rules).toEqual([]);
    expect(result.freeze).toBe(false);
    expect(result.facts).toEqual({});
  });

  it('orders by priority then Unicode code-point id', () => {
    expect(compareByCodePoint('R-A', 'R-B')).toBeLessThan(0);
    expect(compareByCodePoint('R-10', 'R-2')).toBeLessThan(0);

    const compiled: CompiledRuleset = {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [
        {
          id: 'R-B',
          priority: 10,
          enabled: true,
          when: { all: [] },
          then: { decision: 'HOLD', reason: 'MULE_ACTIVITY', freeze: false },
          stop: false,
        },
        {
          id: 'R-A',
          priority: 10,
          enabled: true,
          when: { all: [] },
          then: { decision: 'APPROVE', reason: 'NONE', freeze: false },
          stop: false,
        },
        {
          id: 'R-Z',
          priority: 5,
          enabled: true,
          when: { all: [] },
          then: { decision: 'DECLINE', reason: 'ACCOUNT_TAKEOVER', freeze: true },
          stop: false,
        },
      ],
    };

    const result = service.evaluate(compiled, resolver({}));
    expect(result.matched_rules).toEqual(['R-Z', 'R-A', 'R-B']);
    expect(result.decision).toBe('DECLINE');
    expect(result.freeze).toBe(true);
  });

  it('stops after a matching stop rule and still echoes later rules facts', () => {
    const compiled: CompiledRuleset = {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [
        {
          id: 'R-STOP',
          priority: 1,
          enabled: true,
          when: { fact: 'event.amount', op: 'gte', value: 1 },
          then: {
            decision: 'DECLINE',
            reason: 'ACCOUNT_TAKEOVER',
            freeze: true,
          },
          stop: true,
        },
        {
          id: 'R-LATER',
          priority: 2,
          enabled: true,
          when: { fact: 'f.failed_logins_45m', op: 'gte', value: 2 },
          then: { decision: 'HOLD', reason: 'ACCOUNT_TAKEOVER', freeze: false },
          stop: false,
        },
      ],
    };

    const calls: string[] = [];
    const result = service.evaluate(compiled, (fact) => {
      calls.push(fact);
      if (fact === 'event.amount') {
        return 10;
      }
      if (fact === 'f.failed_logins_45m') {
        return 5;
      }
      return null;
    });

    expect(result.matched_rules).toEqual(['R-STOP']);
    expect(result.facts).toEqual({
      'event.amount': 10,
      'f.failed_logins_45m': 5,
    });
    expect(calls.sort()).toEqual(
      ['event.amount', 'f.failed_logins_45m'].sort(),
    );
  });

  it('aggregates conflicting outcomes as DECLINE > HOLD > APPROVE', () => {
    const compiled: CompiledRuleset = {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [
        {
          id: 'R1',
          priority: 1,
          enabled: true,
          when: { all: [] },
          then: { decision: 'APPROVE', reason: 'NONE', freeze: false },
          stop: false,
        },
        {
          id: 'R2',
          priority: 2,
          enabled: true,
          when: { all: [] },
          then: { decision: 'HOLD', reason: 'CARD_TESTING', freeze: false },
          stop: false,
        },
        {
          id: 'R3',
          priority: 3,
          enabled: true,
          when: { all: [] },
          then: {
            decision: 'DECLINE',
            reason: 'DORMANT_REACTIVATION',
            freeze: true,
          },
          stop: false,
        },
      ],
    };

    const result = service.evaluate(compiled, resolver({}));
    expect(result.decision).toBe('DECLINE');
    expect(result.reason_codes).toEqual([
      'NONE',
      'CARD_TESTING',
      'DORMANT_REACTIVATION',
    ]);
    expect(result.freeze).toBe(true);
  });

  it('does not freeze when the final decision is not DECLINE', () => {
    const compiled: CompiledRuleset = {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [
        {
          id: 'R-HOLD',
          priority: 1,
          enabled: true,
          when: { all: [] },
          then: { decision: 'HOLD', reason: 'MULE_ACTIVITY', freeze: false },
          stop: false,
        },
        {
          id: 'R-DECLINE-NO-MATCH',
          priority: 2,
          enabled: true,
          when: { fact: 'event.amount', op: 'gt', value: 999_999_999_999 },
          then: {
            decision: 'DECLINE',
            reason: 'MULE_ACTIVITY',
            freeze: true,
          },
          stop: false,
        },
      ],
    };

    const result = service.evaluate(
      compiled,
      resolver({ 'event.amount': 1 }),
    );
    expect(result.decision).toBe('HOLD');
    expect(result.freeze).toBe(false);
  });

  it('dedupes reason codes in evaluation order', () => {
    const compiled: CompiledRuleset = {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [
        {
          id: 'R1',
          priority: 1,
          enabled: true,
          when: { all: [] },
          then: {
            decision: 'HOLD',
            reason: 'ACCOUNT_TAKEOVER',
            freeze: false,
          },
          stop: false,
        },
        {
          id: 'R2',
          priority: 2,
          enabled: true,
          when: { all: [] },
          then: {
            decision: 'DECLINE',
            reason: 'ACCOUNT_TAKEOVER',
            freeze: false,
          },
          stop: false,
        },
      ],
    };

    const result = service.evaluate(compiled, resolver({}));
    expect(result.reason_codes).toEqual(['ACCOUNT_TAKEOVER']);
    expect(result.decision).toBe('DECLINE');
  });

  it('is side-effect free across repeated evaluations', () => {
    const compiled: CompiledRuleset = {
      version: 'R-1',
      default: { decision: 'APPROVE', reason: 'NONE' },
      rules: [
        {
          id: 'R1',
          priority: 1,
          enabled: true,
          when: { fact: 'event.amount', op: 'gt', value: 0 },
          then: { decision: 'HOLD', reason: 'NONE', freeze: false },
          stop: false,
        },
      ],
    };

    const first = service.evaluate(compiled, resolver({ 'event.amount': 5 }));
    const second = service.evaluate(compiled, resolver({ 'event.amount': 5 }));
    expect(first).toEqual(second);
  });
});
