import { Writable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { createLogger, withCorrelation } from './index.js';

const REDACTED_FOR_TEST = '[Redacted]';

const createCapture = () => {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString('utf8'));
      callback();
    },
  });

  return { chunks, destination };
};

describe('structured logging', () => {
  it('redacts sensitive values recursively while retaining safe identifiers', () => {
    const capture = createCapture();
    const logger = withCorrelation(
      createLogger(
        {
          level: 'info',
          revision: 'test-revision',
          service: 'worker',
          version: '0.1.0',
        },
        capture.destination,
      ),
      { correlationId: 'correlation-123', jobId: 'job-123' },
    );

    logger.info(
      {
        event: 'redaction.test',
        headers: {
          authorization: 'Bearer secret-auth-value',
          cookie: 'session=secret-cookie-value',
          'set-cookie': 'session=secret-set-cookie-value',
        },
        nested: {
          credentials: {
            apiKey: 'secret-api-key-value',
            connectionString: 'postgresql://secret-connection-value',
            password: 'secret-password-value',
            token: 'secret-token-value',
          },
        },
        safeCount: 2,
      },
      'redaction test',
    );

    const output = capture.chunks.join('');
    const record = JSON.parse(output) as Record<string, unknown>;

    expect(output).not.toContain('secret-auth-value');
    expect(output).not.toContain('secret-cookie-value');
    expect(output).not.toContain('secret-set-cookie-value');
    expect(output).not.toContain('secret-api-key-value');
    expect(output).not.toContain('secret-connection-value');
    expect(output).not.toContain('secret-password-value');
    expect(output).not.toContain('secret-token-value');
    expect(output).toContain(REDACTED_FOR_TEST);
    expect(record['correlationId']).toBe('correlation-123');
    expect(record['jobId']).toBe('job-123');
    expect(record['service']).toBe('worker');
    expect(record['safeCount']).toBe(2);
  });
});
