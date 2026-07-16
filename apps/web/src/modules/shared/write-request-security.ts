import 'server-only';

import type { WebServerConfig } from '@aso/config/web';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

import { getWebConfig } from '../../lib/config/server';
import { csrfCookieName } from '../../lib/supabase/proxy';
import { ApplicationError } from './application-error';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

type AppEnvironment = WebServerConfig['appEnvironment'];

const localAppEnvironments: ReadonlySet<AppEnvironment> = new Set(['local', 'test']);
const loopbackHostnames = new Set(['127.0.0.1', '[::1]', 'localhost']);

interface TrustedWriteOriginInput {
  readonly appEnvironment: AppEnvironment;
  readonly configuredOrigin: string;
  readonly requestOrigin: string | null;
}

const parseCanonicalOrigin = (value: string): URL | undefined => {
  try {
    const parsed = new URL(value);
    return parsed.origin === value ? parsed : undefined;
  } catch {
    return undefined;
  }
};

export const isTrustedWriteOrigin = ({
  appEnvironment,
  configuredOrigin,
  requestOrigin,
}: TrustedWriteOriginInput): boolean => {
  if (requestOrigin === null) return false;

  const configuredUrl = parseCanonicalOrigin(configuredOrigin);
  const requestUrl = parseCanonicalOrigin(requestOrigin);
  if (configuredUrl === undefined || requestUrl === undefined) return false;
  if (requestUrl.origin === configuredUrl.origin) return true;
  if (!localAppEnvironments.has(appEnvironment)) return false;

  return (
    requestUrl.protocol === configuredUrl.protocol &&
    requestUrl.port === configuredUrl.port &&
    loopbackHostnames.has(requestUrl.hostname) &&
    loopbackHostnames.has(configuredUrl.hostname)
  );
};

export const assertTrustedWriteRequest = (request: NextRequest): void => {
  const { appEnvironment, appOrigin } = getWebConfig().server;
  const configuredOrigin = new URL(appOrigin).origin;
  const requestOrigin = request.headers.get('origin');

  if (!isTrustedWriteOrigin({ appEnvironment, configuredOrigin, requestOrigin })) {
    throw new ApplicationError('ORIGIN_REJECTED', 'The request origin was rejected.', 403);
  }

  const csrfCookie = request.cookies.get(csrfCookieName)?.value;
  const csrfHeader = request.headers.get('x-csrf-token');
  if (
    csrfCookie === undefined ||
    csrfHeader === null ||
    !timingSafeEqual(digest(csrfCookie), digest(csrfHeader))
  ) {
    throw new ApplicationError('CSRF_REJECTED', 'The request could not be verified.', 403);
  }
};
