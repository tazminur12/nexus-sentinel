import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import configuration from '../../config/configuration';
import { buildAppConfig } from '../../config/app.config';
import { OpenAiModule } from '../../infrastructure/openai/openai.module';
import { ApiError } from '../../common/filters/api-exception.filter';
import { CompilerService } from './compiler.service';
import { OpenAiRuleCompiler } from './openai/openai-rule-compiler';
import { tryDeterministicCompile } from './parse/deterministic-parser';

/**
 * Live OpenAI compilation. Skipped unless a real OPENAI_API_KEY is present.
 * Never logs the key. Does not hardcode Night 0 HTTP answers.
 *
 * Night 0 practice texts compile via the deterministic parser; these cases
 * intentionally use novel wording that falls through to OpenAI.
 */

/** Load local `.env` into process.env for Jest (never print values). */
function loadEnvFile(): void {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    return;
  }
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || !trimmed.includes('=')) {
      continue;
    }
    const index = trimmed.indexOf('=');
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadEnvFile();

const envConfig = buildAppConfig(
  process.env as Record<string, string | undefined>,
);
const hasLiveKey =
  envConfig.openaiApiKey.length > 0 &&
  !envConfig.openaiApiKey.includes('your-openai');

(hasLiveKey ? describe : describe.skip)('CompilerService live OpenAI', () => {
  let service: CompilerService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [configuration],
          envFilePath: ['.env.local', '.env'],
        }),
        OpenAiModule,
      ],
      providers: [OpenAiRuleCompiler, CompilerService],
    }).compile();

    // OpenAiService builds the SDK client in onModuleInit.
    await moduleRef.init();

    service = moduleRef.get(CompilerService);
    service.clearCache();
  }, 20_000);

  it('reports configured model availability without printing secrets', () => {
    expect(hasLiveKey).toBe(true);
    expect(envConfig.openaiModel.length).toBeGreaterThan(0);
    expect(envConfig.openaiApiKey.includes('your-openai')).toBe(false);
  });

  it('compiles a novel amount threshold via structured output under 8s', async () => {
    const text =
      'If the amount is more than 1750 Taka, decline it as mule activity, and keep checking the rest.';
    expect(tryDeterministicCompile(text)).toBeNull();

    const started = Date.now();
    const compiled = await service.compile(
      {
        version: 'R-live',
        default: { decision: 'APPROVE', reason: 'NONE' },
        rules: [
          {
            id: 'R-LIVE-1',
            priority: 10,
            enabled: true,
            text,
          },
        ],
      },
      Date.now() + 7_500,
    );
    const latencyMs = Date.now() - started;

    expect(compiled.rules).toHaveLength(1);
    expect(compiled.rules[0].id).toBe('R-LIVE-1');
    expect(compiled.rules[0].then).toEqual({
      decision: 'DECLINE',
      reason: 'MULE_ACTIVITY',
      freeze: false,
    });
    expect(compiled.rules[0].stop).toBe(false);
    expect(compiled.rules[0].when).toEqual({
      fact: 'event.amount',
      op: 'gt',
      value: 1750,
    });
    expect(latencyMs).toBeLessThan(8_000);
    process.stdout.write(`live_compile_latency_ms=${latencyMs}\n`);
  }, 20_000);

  it('compiles nested any/all, freeze, stop, and quoted contains_any', async () => {
    // Wording chosen so the deterministic parser cannot confidently map it.
    const text =
      "Decline it as a social engineering scam and freeze the account when both the amount is more than 8800 Taka and the last outgoing memo contains any of \"urgent\" \"gift\". Once that matches, don't check any further rules.";
    expect(tryDeterministicCompile(text)).toBeNull();

    const started = Date.now();
    const compiled = await service.compile(
      {
        version: 'R-live-nested',
        default: { decision: 'APPROVE', reason: 'NONE' },
        rules: [
          {
            id: 'R-LIVE-NEST',
            priority: 3,
            enabled: true,
            text,
          },
        ],
      },
      Date.now() + 7_500,
    );
    const latencyMs = Date.now() - started;

    expect(compiled.rules[0].then).toEqual({
      decision: 'DECLINE',
      reason: 'SOCIAL_ENGINEERING_SCAM',
      freeze: true,
    });
    expect(compiled.rules[0].stop).toBe(true);
    // Independently expected shape: both amount AND memo contains_any.
    const when = compiled.rules[0].when as {
      all?: Array<Record<string, unknown>>;
    };
    expect(Array.isArray(when.all)).toBe(true);
    expect(when.all!.length).toBeGreaterThanOrEqual(2);
    expect(latencyMs).toBeLessThan(8_000);
    process.stdout.write(`live_nested_compile_latency_ms=${latencyMs}\n`);
  }, 25_000);

  it('compiles hold with missing-fact keyword and keep-checking stop=false', async () => {
    const text =
      'If f.mins_since_sim_swap is missing or null, hold it for the analysts as dormant reactivation, and keep checking the rest.';
    expect(tryDeterministicCompile(text)).toBeNull();

    const compiled = await service.compile(
      {
        version: 'R-live-missing',
        default: { decision: 'APPROVE', reason: 'NONE' },
        rules: [
          {
            id: 'R-LIVE-MISS',
            priority: 40,
            enabled: true,
            text,
          },
        ],
      },
      Date.now() + 7_500,
    );

    expect(compiled.rules[0].then.decision).toBe('HOLD');
    expect(compiled.rules[0].then.reason).toBe('DORMANT_REACTIVATION');
    expect(compiled.rules[0].then.freeze).toBe(false);
    expect(compiled.rules[0].stop).toBe(false);
    // Model may wrap a single leaf in `{ all: [leaf] }` — both are valid.
    const when = compiled.rules[0].when as Record<string, unknown>;
    const leaf =
      Array.isArray(when.all) && when.all.length === 1
        ? (when.all[0] as Record<string, unknown>)
        : when;
    expect(leaf).toEqual({
      fact: 'f.mins_since_sim_swap',
      op: 'is_missing',
      value: null,
    });
  }, 20_000);

  it('returns COMPILATION_FAILED for empty rule text within deadline', async () => {
    await expect(
      service.compile(
        {
          version: 'R-live-fail',
          default: { decision: 'APPROVE', reason: 'NONE' },
          rules: [
            {
              id: 'R-EMPTY',
              priority: 1,
              enabled: true,
              text: '   ',
            },
          ],
        },
        Date.now() + 5_000,
      ),
    ).rejects.toBeInstanceOf(ApiError);

    try {
      await service.compile(
        {
          version: 'R-live-fail-2',
          default: { decision: 'APPROVE', reason: 'NONE' },
          rules: [
            { id: 'R-EMPTY-2', priority: 1, enabled: true, text: '   ' },
          ],
        },
        Date.now() + 5_000,
      );
    } catch (error) {
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe('COMPILATION_FAILED');
    }
  }, 15_000);
});
