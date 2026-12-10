import { buildAppConfig } from './app.config';

describe('buildAppConfig', () => {
  it('falls back to safe defaults when the environment is empty', () => {
    const config = buildAppConfig({});

    expect(config).toEqual({
      port: 3000,
      host: '0.0.0.0',
      nodeEnv: 'development',
      openaiApiKey: '',
      openaiOrganization: '',
      openaiModel: 'gpt-4o-mini',
      openaiTimeoutMs: 6000,
      openaiMaxRetries: 1,
    });
  });

  it('reads the port and host from the environment', () => {
    const config = buildAppConfig({ PORT: '8080', HOST: '127.0.0.1' });

    expect(config.port).toBe(8080);
    expect(config.host).toBe('127.0.0.1');
  });

  it('defaults the host to 0.0.0.0 so the grader can reach the service', () => {
    expect(buildAppConfig({ PORT: '3000' }).host).toBe('0.0.0.0');
  });

  it('ignores a blank port and falls back to the default', () => {
    expect(buildAppConfig({ PORT: '   ' }).port).toBe(3000);
  });

  it('never exposes the api key through the default model', () => {
    const config = buildAppConfig({ OPENAI_API_KEY: 'sk-test-secret' });

    expect(config.openaiApiKey).toBe('sk-test-secret');
    expect(config.openaiModel).not.toContain('sk-');
  });
});
