import { parseWorkerConfig, type ProcessEnvironment } from '@aso/config/worker';
import { createLogger, type StructuredLogger } from '@aso/logging';

import { startHealthServer } from './health-server.js';

export type ShutdownReason = 'SIGINT' | 'SIGTERM' | 'UNEXPECTED_FAILURE';

export interface WorkerRuntime {
  readonly healthUrl: string;
  readonly logger: StructuredLogger;
  shutdown: (reason: ShutdownReason) => Promise<void>;
}

export interface StartWorkerOptions {
  readonly environment: ProcessEnvironment;
  readonly logger?: StructuredLogger;
}

export const startWorker = async (options: StartWorkerOptions): Promise<WorkerRuntime> => {
  const config = parseWorkerConfig(options.environment);
  const logger =
    options.logger ??
    createLogger({
      level: config.logLevel,
      revision: config.revision,
      service: 'worker',
      version: config.version,
    });

  logger.info({ event: 'worker.starting' }, 'worker service starting');

  const healthState = { ready: false };
  const healthServer = await startHealthServer(config, healthState, logger);
  healthState.ready = true;
  logger.info({ event: 'worker.ready' }, 'worker service ready');

  let shutdownPromise: Promise<void> | undefined;
  const shutdown = (reason: ShutdownReason): Promise<void> => {
    shutdownPromise ??= (async () => {
      healthState.ready = false;
      logger.info({ event: 'worker.shutdown_started', reason }, 'worker shutdown started');
      await healthServer.close();
      logger.info({ event: 'worker.shutdown_complete', reason }, 'worker shutdown complete');
    })();
    return shutdownPromise;
  };

  return {
    healthUrl: healthServer.url,
    logger,
    shutdown,
  };
};
