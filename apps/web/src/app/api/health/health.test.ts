import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const validEnvironment = {
  APP_ENV: 'test',
  APP_ORIGIN: 'http://127.0.0.1:3000',
  APP_REVISION: 'health-test',
  APP_VERSION: '0.1.0',
  HOSTNAME: '127.0.0.1',
  LOG_LEVEL: 'silent',
  NEXT_PUBLIC_APP_ENV: 'test',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key-at-least-twenty-characters',
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  PORT: '3000',
} as const;

describe('web health routes', () => {
  beforeEach(() => {
    vi.stubEnv('APP_ENV', validEnvironment.APP_ENV);
    vi.stubEnv('APP_ORIGIN', validEnvironment.APP_ORIGIN);
    vi.stubEnv('APP_REVISION', validEnvironment.APP_REVISION);
    vi.stubEnv('APP_VERSION', validEnvironment.APP_VERSION);
    vi.stubEnv('HOSTNAME', validEnvironment.HOSTNAME);
    vi.stubEnv('LOG_LEVEL', validEnvironment.LOG_LEVEL);
    vi.stubEnv('NEXT_PUBLIC_APP_ENV', validEnvironment.NEXT_PUBLIC_APP_ENV);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', validEnvironment.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', validEnvironment.NEXT_PUBLIC_SUPABASE_URL);
    vi.stubEnv('PORT', validEnvironment.PORT);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('reports liveness with safe build information', async () => {
    const { GET } = await import('./live/route');
    const response = GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({
      revision: 'health-test',
      service: 'web',
      status: 'ok',
      version: '0.1.0',
    });
  });

  it('reports readiness when startup configuration is valid', async () => {
    const { GET } = await import('./ready/route');
    const response = GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      revision: 'health-test',
      service: 'web',
      status: 'ok',
      version: '0.1.0',
    });
  });

  it('fails readiness safely when startup configuration is invalid', async () => {
    vi.stubEnv('PORT', 'invalid');
    const { GET } = await import('./ready/route');
    const response = GET();
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(503);
    expect(body['status']).toBe('unavailable');
    expect(JSON.stringify(body)).not.toContain('invalid');
  });
});
