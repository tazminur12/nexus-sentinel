/**
 * Typed application configuration.
 *
 * Every value comes from the environment. Nothing here has a hardcoded
 * session-specific default (gap timeout, hold capacity, ruleset) — those are
 * supplied per night by the grader inside `SESSION_START.config`.
 */

export interface AppConfig {
  /** TCP port the HTTP server binds to. */
  port: number;
  /** Interface the HTTP server binds to. Must be reachable by the grader. */
  host: string;
  /** Node environment name. */
  nodeEnv: string;
  /** OpenAI API key. Empty string means the AI compiler is unavailable. */
  openaiApiKey: string;
  /** OpenAI organization id. Optional. */
  openaiOrganization: string;
  /** Model used to compile spoken rules into the exact rule language. */
  openaiModel: string;
  /** Request timeout for a single OpenAI call, in milliseconds. */
  openaiTimeoutMs: number;
  /** Maximum number of AI retries for a single compilation call. */
  openaiMaxRetries: number;
}

function readInt(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Builds the configuration from a raw environment map.
 *
 * Kept as a pure function so tests can exercise it without touching
 * `process.env`, and so the defaults are visible in one place.
 */
export function buildAppConfig(env: Record<string, string | undefined>): AppConfig {
  return {
    port: readInt(env.PORT, 3000),
    host: env.HOST?.trim() || '0.0.0.0',
    nodeEnv: env.NODE_ENV?.trim() || 'development',
    openaiApiKey: env.OPENAI_API_KEY?.trim() ?? '',
    openaiOrganization: env.OPENAI_ORGANIZATION?.trim() ?? '',
    openaiModel: env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
    openaiTimeoutMs: readInt(env.OPENAI_TIMEOUT_MS, 6000),
    openaiMaxRetries: readInt(env.OPENAI_MAX_RETRIES, 1),
  };
}
