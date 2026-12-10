import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import configuration from '../../config/configuration';
import { buildAppConfig } from '../../config/app.config';
import { OpenAiModule } from '../../infrastructure/openai/openai.module';
import { CompilerService } from './compiler.service';
import { OpenAiRuleCompiler } from './openai/openai-rule-compiler';

/**
 * Live OpenAI compilation. Skipped unless a real OPENAI_API_KEY is present.
 * Never logs the key. Does not hardcode Night 0 HTTP answers — only checks
 * that a paraphrased rule produces a structurally valid AST.
 */
const envConfig = buildAppConfig(process.env as Record<string, string | undefined>);
const hasLiveKey =
  envConfig.openaiApiKey.length > 0 &&
  !envConfig.openaiApiKey.includes('your-openai');

(hasLiveKey ? describe : describe.skip)('CompilerService live OpenAI', () => {
  it('compiles a simple rule via structured output', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [configuration],
        }),
        OpenAiModule,
      ],
      providers: [OpenAiRuleCompiler, CompilerService],
    }).compile();

    const service = moduleRef.get(CompilerService);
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
            text: 'If the amount is more than 1000 Taka, decline it as mule activity, and keep checking the rest.',
          },
        ],
      },
      Date.now() + 7_000,
    );

    const latencyMs = Date.now() - started;

    expect(compiled.rules).toHaveLength(1);
    expect(compiled.rules[0].id).toBe('R-LIVE-1');
    expect(compiled.rules[0].then.decision).toMatch(/APPROVE|HOLD|DECLINE/);
    expect(typeof compiled.rules[0].stop).toBe('boolean');
    expect(latencyMs).toBeLessThan(8_000);
    process.stdout.write(`live_compile_latency_ms=${latencyMs}\n`);
  }, 15_000);
});
