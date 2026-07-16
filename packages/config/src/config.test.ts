import { describe, expect, it } from 'vitest';

import { parseAdminConfig } from './admin.js';
import { parsePublicConfig } from './public.js';
import { parseWebConfig } from './web.js';
import { parseWorkerConfig } from './worker.js';

const sharedEnvironment = {
  APP_ENV: 'test',
  APP_ORIGIN: 'http://127.0.0.1:3000',
  APP_REVISION: 'test-revision',
  APP_VERSION: '0.1.0',
  LOG_LEVEL: 'info',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key-with-safe-length',
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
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
      public: {
        appEnvironment: 'test',
        supportAgentMode: 'disabled',
        supabaseAnonKey: 'test-anon-key-with-safe-length',
        supabaseUrl: 'http://127.0.0.1:54321',
      },
      server: {
        appEnvironment: 'test',
        appOrigin: 'http://127.0.0.1:3000',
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

  it('parses the service-role key only through the dedicated admin contract', () => {
    expect(
      parseAdminConfig({
        NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
        SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key-with-safe-length',
      }),
    ).toEqual({
      serviceRoleKey: 'test-service-role-key-with-safe-length',
      supabaseUrl: 'http://127.0.0.1:54321',
    });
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
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key-with-safe-length',
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      SERVER_TOKEN: 'should-not-be-readable',
    });

    expect(publicConfig).toEqual({
      appEnvironment: 'test',
      supportAgentMode: 'disabled',
      supabaseAnonKey: 'test-anon-key-with-safe-length',
      supabaseUrl: 'http://127.0.0.1:54321',
    });
    expect(Object.keys(publicConfig)).toEqual([
      'appEnvironment',
      'supportAgentMode',
      'supabaseAnonKey',
      'supabaseUrl',
    ]);
    expect(JSON.stringify(publicConfig)).not.toContain('should-not-be-readable');
  });

  it('requires explicit server-only providers and a database for job processing', () => {
    expect(() =>
      parseWorkerConfig({
        ...sharedEnvironment,
        WORKER_JOB_MODE: 'enabled',
      }),
    ).toThrow('DATABASE_URL is required');

    const enabled = parseWorkerConfig({
      ...sharedEnvironment,
      COMMERCE_PROVIDER_MODE: 'fixture',
      DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
      SUPPORT_AGENT_MODE: 'fixture',
      WORKER_JOB_MODE: 'enabled',
    });
    expect(enabled.workerJobMode).toBe('enabled');
    expect(enabled.supportAgentMode).toBe('fixture');
    expect(enabled.commerceProviderMode).toBe('fixture');
  });

  it('rejects fixture providers outside local and test', () => {
    expect(() =>
      parseWorkerConfig({
        ...sharedEnvironment,
        APP_ENV: 'production',
        COMMERCE_PROVIDER_MODE: 'fixture',
      }),
    ).toThrow('Fixture providers are allowed only');
    expect(() =>
      parsePublicConfig({
        NEXT_PUBLIC_APP_ENV: 'production',
        NEXT_PUBLIC_SUPPORT_AGENT_MODE: 'fixture',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key-with-safe-length',
        NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
      }),
    ).toThrow('Fixture support agent mode is allowed only');
  });
});
