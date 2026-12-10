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
 * Cases intentionally use wording the deterministic parser cannot finish so
 * the live model path is exercised.
 */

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

const NOVEL_DEVICES =
  'If this customer has logged in from 3 or more distinct device ids in the 60 minutes before this event, hold it for the analysts as an account takeover, and keep checking the rest.';

const NOVEL_CARD =
  'If this card has 4 or more card transactions in the 5 minutes before this event, decline it as card testing and freeze the account, and don\'t check any further rules.';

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

    await moduleRef.init();

    service = moduleRef.get(CompilerService);
    service.clearCache();
  }, 20_000);

  it('reports configured model availability without printing secrets', () => {
    expect(hasLiveKey).toBe(true);
    expect(envConfig.openaiModel.length).toBeGreaterThan(0);
    expect(envConfig.openaiApiKey.includes('your-openai')).toBe(false);
  });

  it('compiles a novel feature rule via OpenAI under 8s', async () => {
    expect(tryDeterministicCompile(NOVEL_DEVICES)).toBeNull();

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
            text: NOVEL_DEVICES,
          },
        ],
      },
      Date.now() + 7_500,
    );
    const latencyMs = Date.now() - started;

    expect(compiled.rules).toHaveLength(1);
    expect(compiled.rules[0].id).toBe('R-LIVE-1');
    expect(compiled.rules[0].then.decision).toBe('HOLD');
    expect(compiled.rules[0].then.reason).toBe('ACCOUNT_TAKEOVER');
    expect(compiled.rules[0].stop).toBe(false);
    // Accept leaf or single-element all; keyword must be the devices window.
    const when = compiled.rules[0].when as {
      fact?: string;
      op?: string;
      value?: unknown;
      all?: Array<{ fact: string; op: string; value: unknown }>;
    };
    const leaf =
      Array.isArray(when.all) && when.all.length === 1 ? when.all[0] : when;
    expect(leaf.fact).toBe('f.devices_60m');
    expect(leaf.op).toBe('gte');
    expect(leaf.value).toBe(3);
    expect(latencyMs).toBeLessThan(8_000);
    process.stdout.write(`live_compile_latency_ms=${latencyMs}\n`);
  }, 20_000);

  it('compiles multiple novel rules atomically within one deadline', async () => {
    expect(tryDeterministicCompile(NOVEL_DEVICES)).toBeNull();
    expect(tryDeterministicCompile(NOVEL_CARD)).toBeNull();

    const started = Date.now();
    const compiled = await service.compile(
      {
        version: 'R-live-multi',
        default: { decision: 'APPROVE', reason: 'NONE' },
        rules: [
          {
            id: 'R-LIVE-A',
            priority: 10,
            enabled: true,
            text: NOVEL_DEVICES,
          },
          {
            id: 'R-LIVE-B',
            priority: 20,
            enabled: true,
            text: NOVEL_CARD,
          },
        ],
      },
      Date.now() + 7_500,
    );
    const latencyMs = Date.now() - started;

    expect(compiled.rules).toHaveLength(2);
    expect(compiled.rules.map((rule) => rule.id)).toEqual([
      'R-LIVE-A',
      'R-LIVE-B',
    ]);
    expect(latencyMs).toBeLessThan(8_000);
    process.stdout.write(`live_multi_compile_latency_ms=${latencyMs}\n`);
  }, 25_000);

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
