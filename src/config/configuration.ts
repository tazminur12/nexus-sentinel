import { buildAppConfig } from './app.config';

/**
 * Nest configuration factory. Registered as the `default` namespace so
 * `ConfigService.get<AppConfig>('app')` resolves the typed shape.
 */
export default () => ({
  app: buildAppConfig(process.env),
});
