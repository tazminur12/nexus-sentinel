import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';

import { ApiError } from '../../common/filters/api-exception.filter';
import type { RawRuleset } from '../../common/types/rule.types';
import configuration from '../../config/configuration';
import { OpenAiService } from '../../infrastructure/openai/openai.service';
import { CompilerService } from './compiler.service';
import { OpenAiRuleCompiler } from './openai/openai-rule-compiler';
import { resolveCompiledRulesAfterAttempt } from './session-compile-policy';
import { FEATURE_KEYWORDS, KNOWN_FACT_SET } from './knowledge/keywords';

const ATO_02_TEXT =
  "If the customer's SIM was swapped 60 minutes ago or less, and it's a transfer to a payee they have never paid before, and on top of both of those either the amount is 50000 Taka or more or the account has already sent 1 or more outgoing payments (transfers, MFS cash-outs, card payments or bill payments) in the 10 minutes before this one, then decline it as an account takeover, freeze the account, and don't check any further rules.";

const ATO_03_TEXT =
  'If the customer has failed to log in 2 or more times in the 45 minutes before this event, and their SIM was swapped 60 minutes ago or less, hold it for the analysts as an account takeover, and keep checking the rest.';

function baseRuleset(rules: RawRuleset['rules']): RawRuleset {
  return {
    version: 'R-test',
    default: { decision: 'APPROVE', reason: 'NONE' },
    rules,
  };
}

describe('CompilerService', () => {
  let service: CompilerService;
  let openAiCompile: jest.Mock;

  beforeEach(async () => {
    openAiCompile = jest.fn();

    const module: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [configuration],
        }),
      ],
      providers: [
        CompilerService,
        {
          provide: OpenAiRuleCompiler,
          useValue: {
            isAvailable: false,
            compileText: openAiCompile,
          },
        },
        {
          provide: OpenAiService,
          useValue: { isConfigured: false },
        },
      ],
    }).compile();

    service = module.get(CompilerService);
    service.clearCache();
  });

  it('compiles an official ruleset deterministically without OpenAI', async () => {
    const started = Date.now();
    const compiled = await service.compile(
      baseRuleset([
        {
          id: 'R-ATO-02',
          priority: 10,
          enabled: true,
          text: ATO_02_TEXT,
        },
        {
          id: 'R-ATO-03',
          priority: 20,
          enabled: true,
          text: ATO_03_TEXT,
        },
      ]),
      Date.now() + 5_000,
    );
    const latencyMs = Date.now() - started;

    expect(openAiCompile).not.toHaveBeenCalled();
    expect(compiled.version).toBe('R-test');
    expect(compiled.default).toEqual({ decision: 'APPROVE', reason: 'NONE' });
    expect(compiled.rules).toHaveLength(2);
    expect(compiled.rules[0].id).toBe('R-ATO-02');
    expect(compiled.rules[0].priority).toBe(10);
    expect(compiled.rules[0].enabled).toBe(true);
    expect(compiled.rules[0].then.freeze).toBe(true);
    expect(compiled.rules[0].stop).toBe(true);
    expect(compiled.rules[1].then.decision).toBe('HOLD');
    expect(compiled.rules[1].stop).toBe(false);
    expect(latencyMs).toBeLessThan(500);
  });

  it('caches validated compilation by identical text', async () => {
    const ruleset = baseRuleset([
      { id: 'R1', priority: 1, enabled: true, text: ATO_02_TEXT },
    ]);

    await service.compile(ruleset, Date.now() + 5_000);
    const sizeAfterFirst = service.getCacheSize();
    await service.compile(
      baseRuleset([
        { id: 'R2', priority: 2, enabled: false, text: ATO_02_TEXT },
      ]),
      Date.now() + 5_000,
    );

    expect(service.getCacheSize()).toBe(sizeAfterFirst);
    expect(openAiCompile).not.toHaveBeenCalled();
  });

  it('uses OpenAI when deterministic parsing cannot finish', async () => {
    openAiCompile.mockResolvedValue({
      when: { fact: 'f.devices_60m', op: 'gte', value: 3 },
      then: { decision: 'HOLD', reason: 'ACCOUNT_TAKEOVER', freeze: false },
      stop: false,
    });

    const compiled = await service.compile(
      baseRuleset([
        {
          id: 'R-X',
          priority: 1,
          enabled: true,
          text: 'If the customer used 3 or more distinct devices in the 60 minutes before this event, hold it for the analysts as an account takeover, and keep checking the rest.',
        },
      ]),
      Date.now() + 5_000,
    );

    expect(openAiCompile).toHaveBeenCalled();
    expect(compiled.rules[0].when).toEqual({
      fact: 'f.devices_60m',
      op: 'gte',
      value: 3,
    });
  });

  it('fails compilation when the remaining deadline is too small for OpenAI', async () => {
    openAiCompile.mockImplementation(async (_text, deadline: number) => {
      if (deadline - Date.now() < 400) {
        throw new Error('Compilation deadline exceeded before OpenAI call');
      }
      return {
        when: { fact: 'event.amount', op: 'gt', value: 1 },
        then: { decision: 'APPROVE', reason: 'NONE', freeze: false },
        stop: false,
      };
    });

    await expect(
      service.compile(
        baseRuleset([
          {
            id: 'R-LATE',
            priority: 1,
            enabled: true,
            text: 'If the customer used 3 or more distinct devices in the 60 minutes before this event, hold it for the analysts as an account takeover, and keep checking the rest.',
          },
        ]),
        Date.now() + 50,
      ),
    ).rejects.toMatchObject({ code: 'COMPILATION_FAILED' });
  });


  it('throws COMPILATION_FAILED atomically when any rule fails', async () => {
    openAiCompile.mockRejectedValue(new Error('model down'));

    await expect(
      service.compile(
        baseRuleset([
          { id: 'R-ok', priority: 1, enabled: true, text: ATO_02_TEXT },
          {
            id: 'R-bad',
            priority: 2,
            enabled: true,
            text: 'Something vague about risk scores without stop wording.',
          },
        ]),
        Date.now() + 5_000,
      ),
    ).rejects.toBeInstanceOf(ApiError);

    try {
      await service.compile(
        baseRuleset([
          {
            id: 'R-bad',
            priority: 2,
            enabled: true,
            text: 'Something vague about risk scores without stop wording.',
          },
        ]),
        Date.now() + 5_000,
      );
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe('COMPILATION_FAILED');
      expect((error as ApiError).getStatus()).toBe(422);
    }
  });

  it('fails when the deadline is already past', async () => {
    await expect(
      service.compile(
        baseRuleset([
          { id: 'R1', priority: 1, enabled: true, text: ATO_02_TEXT },
        ]),
        Date.now() - 1,
      ),
    ).rejects.toMatchObject({ code: 'COMPILATION_FAILED' });
  });
});

describe('knowledge registry', () => {
  it('includes expanded feature windows from RL §2', () => {
    expect(KNOWN_FACT_SET.has('f.failed_logins_45m')).toBe(true);
    expect(KNOWN_FACT_SET.has('f.out_count_10m')).toBe(true);
    expect(KNOWN_FACT_SET.has('f.out_sum_90m')).toBe(true);
    expect(FEATURE_KEYWORDS.length).toBeGreaterThanOrEqual(40);
  });
});

describe('session compile policy', () => {
  const compiled = {
    version: 'R-1',
    default: { decision: 'APPROVE' as const, reason: 'NONE' as const },
    rules: [],
  };

  it('keeps previous rules after a failed RULES_UPDATE', () => {
    const result = resolveCompiledRulesAfterAttempt({
      kind: 'RULES_UPDATE',
      previous: compiled,
      attempt: { ok: false },
    });

    expect(result).toEqual({ ok: false, compiled_rules: compiled });
  });

  it('clears rules after a failed SESSION_START', () => {
    const result = resolveCompiledRulesAfterAttempt({
      kind: 'SESSION_START',
      previous: null,
      attempt: { ok: false },
    });

    expect(result).toEqual({ ok: false, compiled_rules: null });
  });
});
