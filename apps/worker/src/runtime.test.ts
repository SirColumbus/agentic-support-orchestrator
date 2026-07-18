import { Writable } from 'node:stream';

import { afterEach, describe, expect, it } from 'vitest';

import { createLogger } from '@aso/logging';

import type { WorkerRuntime } from './runtime.js';
import { startWorker } from './runtime.js';

const testEnvironment = {
  APP_ENV: 'test',
  APP_REVISION: 'worker-test',
  APP_VERSION: '0.1.0',
  LOG_LEVEL: 'info',
  WORKER_HEALTH_HOST: '127.0.0.1',
  WORKER_HEALTH_PORT: '0',
  WORKER_SHUTDOWN_TIMEOUT_MS: '2000',
} as const;

describe('worker runtime', () => {
  let runtime: WorkerRuntime | undefined;

  afterEach(async () => {
    await runtime?.shutdown('SIGTERM');
    runtime = undefined;
  });

  it('stays live but reports unavailable when background jobs are disabled', async () => {
    runtime = await startWorker({
      environment: testEnvironment,
      logger: createLogger(
        {
          level: 'silent',
          revision: 'worker-test',
          service: 'worker',
          version: '0.1.0',
        },
        new Writable({
          write: (_chunk, _encoding, callback) => {
            callback();
          },
        }),
      ),
    });

    const [liveness, readiness] = await Promise.all([
      fetch(`${runtime.healthUrl}/health/live`),
      fetch(`${runtime.healthUrl}/health/ready`),
    ]);

    expect(liveness.status).toBe(200);
    expect(readiness.status).toBe(503);
    await expect(liveness.json()).resolves.toEqual({
      revision: 'worker-test',
      service: 'worker',
      status: 'ok',
      version: '0.1.0',
    });
    await expect(readiness.json()).resolves.toEqual({
      revision: 'worker-test',
      service: 'worker',
      status: 'unavailable',
      version: '0.1.0',
    });
  });

  it('shuts down gracefully and stops accepting health requests', async () => {
    const logLines: string[] = [];
    runtime = await startWorker({
      environment: testEnvironment,
      logger: createLogger(
        {
          level: 'info',
          revision: 'worker-test',
          service: 'worker',
          version: '0.1.0',
        },
        new Writable({
          write: (chunk: Buffer, _encoding, callback) => {
            logLines.push(chunk.toString('utf8'));
            callback();
          },
        }),
      ),
    });
    const healthUrl = runtime.healthUrl;

    await runtime.shutdown('SIGTERM');

    await expect(fetch(`${healthUrl}/health/live`)).rejects.toThrow();
    const logs = logLines.join('');
    expect(logs).toContain('worker.shutdown_started');
    expect(logs).toContain('worker.shutdown_complete');
    expect(logs).toContain('SIGTERM');
  });
});
