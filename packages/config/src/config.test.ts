import { describe, expect, it } from 'vitest';

import { parsePublicConfig } from './public.js';
import { parseWebConfig } from './web.js';
import { parseWorkerConfig } from './worker.js';

const sharedEnvironment = {
  APP_ENV: 'test',
  APP_REVISION: 'test-revision',
  APP_VERSION: '0.1.0',
  LOG_LEVEL: 'info',
} as const;

describe('environment configuration', () => {
  it('accepts valid web and worker configuration', () => {
    const web = parseWebConfig({
      ...sharedEnvironment,
      HOSTNAME: '127.0.0.1',
      NEXT_PUBLIC_APP_ENV: 'test',
      PORT: '3100',
    });
    const worker = parseWorkerConfig({
      ...sharedEnvironment,
      WORKER_HEALTH_HOST: '127.0.0.1',
      WORKER_HEALTH_PORT: '8181',
      WORKER_SHUTDOWN_TIMEOUT_MS: '5000',
    });

    expect(web).toEqual({
      public: { appEnvironment: 'test' },
      server: {
        appEnvironment: 'test',
        host: '127.0.0.1',
        logLevel: 'info',
        port: 3100,
        revision: 'test-revision',
        version: '0.1.0',
      },
    });
    expect(worker.healthPort).toBe(8181);
    expect(worker.shutdownTimeoutMs).toBe(5000);
  });

  it('fails when required environment variables are missing', () => {
    expect(() => parseWorkerConfig({})).toThrow();
    expect(() => parseWebConfig({ NEXT_PUBLIC_APP_ENV: 'test' })).toThrow();
  });

  it('fails when environment variables are malformed or contradictory', () => {
    expect(() =>
      parseWorkerConfig({
        ...sharedEnvironment,
        WORKER_HEALTH_PORT: 'not-a-port',
      }),
    ).toThrow();
    expect(() =>
      parseWebConfig({
        ...sharedEnvironment,
        NEXT_PUBLIC_APP_ENV: 'production',
      }),
    ).toThrow('Public and server application environments must match.');
    expect(() =>
      parseWorkerConfig({
        ...sharedEnvironment,
        APP_ENV: 'production',
        WORKER_HEALTH_PORT: '0',
      }),
    ).toThrow('Worker health port 0 is allowed only in the test environment.');
  });

  it('keeps public configuration separate from server-only values', () => {
    const publicConfig = parsePublicConfig({
      DATABASE_URL: 'postgresql://should-not-be-readable',
      NEXT_PUBLIC_APP_ENV: 'test',
      SERVER_TOKEN: 'should-not-be-readable',
    });

    expect(publicConfig).toEqual({ appEnvironment: 'test' });
    expect(Object.keys(publicConfig)).toEqual(['appEnvironment']);
    expect(JSON.stringify(publicConfig)).not.toContain('should-not-be-readable');
  });
});
