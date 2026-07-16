import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { csrfCookieName } from '../../lib/supabase/proxy';
import { ApplicationError } from './application-error';
import { assertTrustedWriteRequest, isTrustedWriteOrigin } from './write-request-security';
import { readJsonBody } from './write-route';

const requestWith = ({
  body = '{}',
  contentLength,
  contentType = 'application/json',
}: {
  readonly body?: string;
  readonly contentLength?: string;
  readonly contentType?: string;
}): NextRequest =>
  new NextRequest('http://127.0.0.1:3000/api/cases', {
    body,
    headers: {
      ...(contentLength === undefined ? {} : { 'content-length': contentLength }),
      'content-type': contentType,
    },
    method: 'POST',
  });

describe('write request boundaries', () => {
  beforeEach(() => {
    vi.stubEnv('APP_ENV', 'test');
    vi.stubEnv('APP_ORIGIN', 'http://127.0.0.1:3000');
    vi.stubEnv('APP_REVISION', 'write-boundary-test');
    vi.stubEnv('APP_VERSION', '0.1.0');
    vi.stubEnv('HOSTNAME', '127.0.0.1');
    vi.stubEnv('LOG_LEVEL', 'silent');
    vi.stubEnv('NEXT_PUBLIC_APP_ENV', 'test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key-at-least-twenty-characters');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('PORT', '3000');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('requires the configured origin and matching CSRF values', () => {
    const trustedRequest = new NextRequest('http://127.0.0.1:3000/api/cases', {
      headers: {
        cookie: `${csrfCookieName}=token`,
        origin: 'http://127.0.0.1:3000',
        'x-csrf-token': 'token',
      },
      method: 'POST',
    });
    expect(() => {
      assertTrustedWriteRequest(trustedRequest);
    }).not.toThrow();

    const crossOriginRequest = new NextRequest('http://127.0.0.1:3000/api/cases', {
      headers: {
        cookie: `${csrfCookieName}=token`,
        origin: 'https://attacker.example',
        'x-csrf-token': 'token',
      },
      method: 'POST',
    });
    expect(() => {
      assertTrustedWriteRequest(crossOriginRequest);
    }).toThrow(expect.objectContaining({ code: 'ORIGIN_REJECTED', status: 403 }));
  });

  it.each([
    ['http://localhost:3000', 'http://127.0.0.1:3000'],
    ['http://127.0.0.1:3000', 'http://localhost:3000'],
    ['http://[::1]:3000', 'http://localhost:3000'],
  ])('accepts local loopback aliases %s and %s', (configuredOrigin, requestOrigin) => {
    expect(
      isTrustedWriteOrigin({
        appEnvironment: 'local',
        configuredOrigin,
        requestOrigin,
      }),
    ).toBe(true);
  });

  it.each([
    ['local', 'http://127.0.0.1:3000', null],
    ['local', 'http://127.0.0.1:3000', 'not-an-origin'],
    ['local', 'http://127.0.0.1:3000', 'http://localhost:3000/path'],
    ['local', 'http://127.0.0.1:3000', 'http://localhost:3001'],
    ['local', 'http://127.0.0.1:3000', 'https://localhost:3000'],
    ['local', 'http://127.0.0.1:3000', 'http://attacker.example:3000'],
    ['preview', 'http://127.0.0.1:3000', 'http://localhost:3000'],
    ['production', 'http://127.0.0.1:3000', 'http://localhost:3000'],
  ] as const)(
    'rejects an untrusted %s origin %s -> %s',
    (appEnvironment, configuredOrigin, requestOrigin) => {
      expect(isTrustedWriteOrigin({ appEnvironment, configuredOrigin, requestOrigin })).toBe(false);
    },
  );

  it('rejects invalid JSON, non-JSON content, and oversized bodies safely', async () => {
    await expect(readJsonBody(requestWith({ body: '{' }))).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'Expected a valid JSON request.',
    });
    await expect(readJsonBody(requestWith({ contentType: 'text/plain' }))).rejects.toBeInstanceOf(
      ApplicationError,
    );
    await expect(readJsonBody(requestWith({ body: 'x'.repeat(16_385) }))).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
      message: 'The request is too large.',
    });
    await expect(readJsonBody(requestWith({ contentLength: '16385' }))).rejects.toMatchObject({
      message: 'The request is too large.',
    });
  });
});
