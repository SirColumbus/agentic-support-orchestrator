import { parseWebConfig } from './packages/config/dist/web.js';
import { createLogger } from './packages/logging/dist/index.js';

const bootstrapLogger = createLogger({
  level: 'info',
  revision: 'unknown',
  service: 'web',
  version: 'unknown',
});

try {
  const config = parseWebConfig(process.env);
  const logger = createLogger({
    level: config.server.logLevel,
    revision: config.server.revision,
    service: 'web',
    version: config.server.version,
  });

  logger.info({ event: 'web.starting' }, 'web service starting');
  await import('./apps/web/server.js');
} catch {
  bootstrapLogger.fatal(
    { errorCode: 'STARTUP_FAILED', event: 'web.startup_failed' },
    'web startup failed',
  );
  process.exitCode = 1;
}
