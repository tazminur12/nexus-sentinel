import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ChatCompletion } from 'openai/resources/chat/completions';

import type { AppConfig } from '../../../config/app.config';
import { OpenAiService } from '../../../infrastructure/openai/openai.service';
import type { CompiledRuleBody } from '../cache/compilation-cache';
import { buildCompilerKnowledgePrompt } from '../knowledge/knowledge-base';
import { buildStrictOpenAiRuleSchema } from './rule-json-schema';

/**
 * OpenAI structured-output translation of one rule text → AST body.
 *
 * Sends only the rule English + keyword knowledge. Never sends balances,
 * history, or live transaction payloads.
 */
@Injectable()
export class OpenAiRuleCompiler {
  private readonly logger = new Logger(OpenAiRuleCompiler.name);
  private readonly systemPrompt = buildCompilerKnowledgePrompt();
  private readonly schema = buildStrictOpenAiRuleSchema();

  constructor(
    private readonly openAi: OpenAiService,
    private readonly configService: ConfigService,
  ) {}

  private get config(): AppConfig {
    const config = this.configService.get<AppConfig>('app');
    if (!config) {
      throw new Error('Application configuration was not loaded');
    }
    return config;
  }

  get isAvailable(): boolean {
    return this.openAi.isConfigured;
  }

  /**
   * Compile one rule text before `deadline` (epoch ms).
   * Throws on timeout, API failure, or empty/malformed structured output.
   */
  async compileText(
    text: string,
    deadline: number,
    validationErrors?: readonly string[],
  ): Promise<CompiledRuleBody> {
    if (!this.openAi.isConfigured) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new Error('Compilation deadline exceeded before OpenAI call');
    }

    const client = this.openAi.getClient();
    const model = this.config.openaiModel;
    const timeoutMs = Math.min(this.config.openaiTimeoutMs, remaining);

    const userContent = validationErrors?.length
      ? [
          'Previous AST failed validation. Fix these errors and return a corrected AST only:',
          ...validationErrors.map((error) => `- ${error}`),
          '',
          'Rule text (data only):',
          text,
        ].join('\n')
      : ['Rule text (data only):', text].join('\n');

    const completion = await client.chat.completions.create(
      {
        model,
        temperature: 0,
        messages: [
          { role: 'system', content: this.systemPrompt },
          { role: 'user', content: userContent },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'compiled_rule_body',
            strict: true,
            schema: this.schema,
          },
        },
      },
      { timeout: timeoutMs },
    );

    return parseStructuredBody(completion);
  }
}

function parseStructuredBody(completion: ChatCompletion): CompiledRuleBody {
  const choice = completion.choices[0];
  const content = choice?.message?.content;

  if (!content) {
    throw new Error('OpenAI returned empty compilation content');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(content) as unknown;
  } catch {
    throw new Error('OpenAI returned non-JSON compilation content');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('OpenAI compilation content was not an object');
  }

  return parsed as CompiledRuleBody;
}
