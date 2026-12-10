import { validateCompiledRuleAst } from './ast-schema';
import { validateCompiledRuleSemantics } from './semantic-validate';
import type { CompiledRuleBody } from '../cache/compilation-cache';

describe('compiled rule AST validation', () => {
  it('accepts nested all/any/not and empty groups', () => {
    const body: CompiledRuleBody = {
      when: {
        all: [
          { any: [] },
          { all: [] },
          { not: { fact: 'event.memo', op: 'is_missing', value: null } },
          {
            fact: 'event.amount',
            op: 'gte',
            value: 50_000,
          },
        ],
      },
      then: {
        decision: 'DECLINE',
        reason: 'ACCOUNT_TAKEOVER',
        freeze: true,
      },
      stop: true,
    };

    expect(validateCompiledRuleAst(body).ok).toBe(true);
    expect(validateCompiledRuleSemantics(body).ok).toBe(true);
  });

  it('allows unknown facts (missing at runtime, not compile failure)', () => {
    const body: CompiledRuleBody = {
      when: { fact: 'f.made_up_score', op: 'gt', value: 10 },
      then: { decision: 'HOLD', reason: 'NONE', freeze: false },
      stop: false,
    };

    expect(validateCompiledRuleAst(body).ok).toBe(true);
    expect(validateCompiledRuleSemantics(body).ok).toBe(true);
  });

  it('rejects non-integer numeric comparisons', () => {
    const body = {
      when: { fact: 'event.amount', op: 'gt', value: 1.5 },
      then: { decision: 'APPROVE', reason: 'NONE', freeze: false },
      stop: false,
    };

    expect(validateCompiledRuleAst(body).ok).toBe(true);
    expect(validateCompiledRuleSemantics(body as CompiledRuleBody).ok).toBe(
      false,
    );
  });

  it('normalizes freeze on non-DECLINE', () => {
    const body: CompiledRuleBody = {
      when: { all: [] },
      then: { decision: 'HOLD', reason: 'CARD_TESTING', freeze: true },
      stop: false,
    };

    const result = validateCompiledRuleSemantics(body);
    expect(result.ok).toBe(true);
    expect(result.normalized?.then.freeze).toBe(false);
  });

  it('accepts Unicode open-string values', () => {
    const body: CompiledRuleBody = {
      when: {
        fact: 'event.memo',
        op: 'contains_any',
        value: ['নগদ', 'Cash'],
      },
      then: { decision: 'DECLINE', reason: 'MULE_ACTIVITY', freeze: false },
      stop: true,
    };

    expect(validateCompiledRuleAst(body).ok).toBe(true);
    expect(validateCompiledRuleSemantics(body).ok).toBe(true);
  });

  it('rejects invalid operators structurally', () => {
    const body = {
      when: { fact: 'event.amount', op: 'approx', value: 1 },
      then: { decision: 'APPROVE', reason: 'NONE', freeze: false },
      stop: false,
    };

    expect(validateCompiledRuleAst(body).ok).toBe(false);
  });
});
