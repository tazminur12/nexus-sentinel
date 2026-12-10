import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

import type { AppConfig } from '../../config/app.config';

/**
 * The OpenAI client used to compile spoken rules.
 *
 * AI is used for one thing only: turning the English of a ruleset into the
 * exact rule language (Night Watch Rule Language §1). Individual transaction
 * decisions are never made by a model.
 */
@Injectable()
export class OpenAiService implements OnModuleInit {
  private readonly logger = new Logger(OpenAiService.name);
  private client: OpenAI | null = null;

  constructor(private readonly configService: ConfigService) {}

  /** The application configuration. */
  private get config(): AppConfig {
    const config = this.configService.get<AppConfig>('app');

    if (!config) {
      throw new Error('Application configuration was not loaded');
    }

    return config;
  }

  /** True when an API key is configured. */
  get isConfigured(): boolean {
    return this.config.openaiApiKey.length > 0;
  }

  onModuleInit(): void {
    if (!this.isConfigured) {
      this.logger.warn(
        'OPENAI_API_KEY is not set: the rule compiler will not be able to compile rulesets.',
      );
      return;
    }

    const config = this.config;

    // maxRetries: 0 — per-call deadline control lives on compile requests;
    // automatic SDK retries must not overrun the 8s decide budget (PS §12).
    this.client = new OpenAI({
      apiKey: config.openaiApiKey,
      organization: config.openaiOrganization || undefined,
      timeout: config.openaiTimeoutMs,
      maxRetries: 0,
    });

    this.logger.log(`OpenAI client ready (model: ${config.openaiModel})`);
  }

  /**
   * The underlying SDK client.
   *
   * Throws when no API key is configured, so a missing key surfaces as a
   * compile failure rather than as a silent wrong answer.
   */
  getClient(): OpenAI {
    if (!this.client) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    return this.client;
  }
}
