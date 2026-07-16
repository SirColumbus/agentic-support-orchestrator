import { spawn } from 'node:child_process';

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
  const server = spawn(process.execPath, ['apps/web/server.js'], {
    env: process.env,
    stdio: 'inherit',
  });
  let stopping = false;
  const requestStop = (signal) => {
    if (stopping) return;
    stopping = true;
    logger.info({ event: 'web.stopping', signal }, 'web service stopping');
    if (server.exitCode === null) server.kill(signal);
  };

  process.once('SIGINT', () => {
    requestStop('SIGINT');
  });
  process.once('SIGTERM', () => {
    requestStop('SIGTERM');
  });
  server.once('error', () => {
    logger.fatal(
      { errorCode: 'STARTUP_FAILED', event: 'web.startup_failed' },
      'web startup failed',
    );
    process.exitCode = 1;
  });
  server.once('exit', (code, signal) => {
    process.exitCode = stopping ? 0 : signal === null ? (code ?? 1) : 1;
  });
} catch {
  bootstrapLogger.fatal(
    { errorCode: 'STARTUP_FAILED', event: 'web.startup_failed' },
    'web startup failed',
  );
  process.exitCode = 1;
}
