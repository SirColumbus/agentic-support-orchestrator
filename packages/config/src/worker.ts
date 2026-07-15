import { z } from 'zod';

import {
  parseInteger,
  readSharedServerInput,
  sharedServerSchema,
  type AppEnvironment,
  type LogLevel,
  type ProcessEnvironment,
} from './shared.js';

export type { ProcessEnvironment } from './shared.js';

const workerConfigSchema = sharedServerSchema.extend({
  healthHost: z.string().min(1).max(255),
  healthPort: parseInteger(0, 65_535),
  shutdownTimeoutMs: parseInteger(1, 60_000),
});

export interface WorkerConfig {
  readonly appEnvironment: AppEnvironment;
  readonly healthHost: string;
  readonly healthPort: number;
  readonly logLevel: LogLevel;
  readonly revision: string;
  readonly shutdownTimeoutMs: number;
  readonly version: string;
}

export const parseWorkerConfig = (environment: ProcessEnvironment): WorkerConfig => {
  const config = workerConfigSchema.parse({
    ...readSharedServerInput(environment),
    healthHost: environment.WORKER_HEALTH_HOST ?? '0.0.0.0',
    healthPort: environment.WORKER_HEALTH_PORT ?? '8081',
    shutdownTimeoutMs: environment.WORKER_SHUTDOWN_TIMEOUT_MS ?? '10000',
  });

  if (config.healthPort === 0 && config.appEnvironment !== 'test') {
    throw new Error('Worker health port 0 is allowed only in the test environment.');
  }

  return Object.freeze(config);
};
