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
  commerceProviderMode: z.enum(['disabled', 'fixture']),
  databaseUrl: z.string().min(1).max(4096).optional(),
  healthHost: z.string().min(1).max(255),
  healthPort: parseInteger(0, 65_535),
  shutdownTimeoutMs: parseInteger(1, 60_000),
  supportAgentMode: z.enum(['disabled', 'fixture']),
  supportAgentTimeoutMs: parseInteger(100, 30_000),
  workerJobMode: z.enum(['disabled', 'enabled']),
});

export interface WorkerConfig {
  readonly appEnvironment: AppEnvironment;
  readonly commerceProviderMode: 'disabled' | 'fixture';
  readonly databaseUrl?: string | undefined;
  readonly healthHost: string;
  readonly healthPort: number;
  readonly logLevel: LogLevel;
  readonly revision: string;
  readonly shutdownTimeoutMs: number;
  readonly supportAgentMode: 'disabled' | 'fixture';
  readonly supportAgentTimeoutMs: number;
  readonly version: string;
  readonly workerJobMode: 'disabled' | 'enabled';
}

export const parseWorkerConfig = (environment: ProcessEnvironment): WorkerConfig => {
  const config = workerConfigSchema.parse({
    ...readSharedServerInput(environment),
    commerceProviderMode: environment.COMMERCE_PROVIDER_MODE ?? 'disabled',
    databaseUrl: environment.DATABASE_URL,
    healthHost: environment.WORKER_HEALTH_HOST ?? '0.0.0.0',
    healthPort: environment.WORKER_HEALTH_PORT ?? '8081',
    shutdownTimeoutMs: environment.WORKER_SHUTDOWN_TIMEOUT_MS ?? '10000',
    supportAgentMode: environment.SUPPORT_AGENT_MODE ?? 'disabled',
    supportAgentTimeoutMs: environment.SUPPORT_AGENT_TIMEOUT_MS ?? '5000',
    workerJobMode: environment.WORKER_JOB_MODE ?? 'disabled',
  });

  if (config.healthPort === 0 && config.appEnvironment !== 'test') {
    throw new Error('Worker health port 0 is allowed only in the test environment.');
  }

  if (config.workerJobMode === 'enabled' && config.databaseUrl === undefined) {
    throw new Error('DATABASE_URL is required when worker job processing is enabled.');
  }

  if (
    (config.supportAgentMode === 'fixture' || config.commerceProviderMode === 'fixture') &&
    !['local', 'test'].includes(config.appEnvironment)
  ) {
    throw new Error('Fixture providers are allowed only in local or test environments.');
  }

  if (config.workerJobMode === 'enabled' && config.supportAgentMode === 'disabled') {
    throw new Error('Support agent mode must be configured when worker jobs are enabled.');
  }

  if (config.workerJobMode === 'enabled' && config.commerceProviderMode === 'disabled') {
    throw new Error('Commerce provider mode must be configured when worker jobs are enabled.');
  }

  return Object.freeze(config);
};
