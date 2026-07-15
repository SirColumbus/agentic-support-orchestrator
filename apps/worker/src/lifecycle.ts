import type { StructuredLogger } from '@aso/logging';

import type { ShutdownReason, WorkerRuntime } from './runtime.js';

const shutdownAfterFailure = (runtime: WorkerRuntime, logger: StructuredLogger): void => {
  logger.fatal(
    { errorCode: 'UNEXPECTED_FAILURE', event: 'worker.unexpected_failure' },
    'worker encountered an unexpected failure',
  );
  void runtime
    .shutdown('UNEXPECTED_FAILURE')
    .catch(() => {
      logger.fatal(
        { errorCode: 'SHUTDOWN_FAILED', event: 'worker.shutdown_failed' },
        'worker shutdown failed',
      );
    })
    .finally(() => {
      process.exitCode = 1;
    });
};

export const installProcessHandlers = (runtime: WorkerRuntime): void => {
  const requestShutdown = (reason: ShutdownReason): void => {
    void runtime
      .shutdown(reason)
      .then(() => {
        process.exitCode = 0;
      })
      .catch(() => {
        runtime.logger.fatal(
          { errorCode: 'SHUTDOWN_FAILED', event: 'worker.shutdown_failed' },
          'worker shutdown failed',
        );
        process.exitCode = 1;
      });
  };

  process.once('SIGINT', () => {
    requestShutdown('SIGINT');
  });
  process.once('SIGTERM', () => {
    requestShutdown('SIGTERM');
  });
  process.once('uncaughtException', () => {
    shutdownAfterFailure(runtime, runtime.logger);
  });
  process.once('unhandledRejection', () => {
    shutdownAfterFailure(runtime, runtime.logger);
  });
};
