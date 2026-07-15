import { createLogger } from '@aso/logging';

import { installProcessHandlers } from './lifecycle.js';
import { startWorker } from './runtime.js';

const bootstrapLogger = createLogger({
  level: 'info',
  revision: 'unknown',
  service: 'worker',
  version: 'unknown',
});

try {
  const runtime = await startWorker({ environment: process.env });
  installProcessHandlers(runtime);
} catch {
  bootstrapLogger.fatal(
    { errorCode: 'STARTUP_FAILED', event: 'worker.startup_failed' },
    'worker startup failed',
  );
  process.exitCode = 1;
}
