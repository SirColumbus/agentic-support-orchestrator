import 'server-only';

import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

import { getWebConfig } from '../../lib/config/server';
import { csrfCookieName } from '../../lib/supabase/proxy';
import { ApplicationError } from './application-error';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

export const assertTrustedWriteRequest = (request: NextRequest): void => {
  const configuredOrigin = new URL(getWebConfig().server.appOrigin).origin;
  const requestOrigin = request.headers.get('origin');

  if (requestOrigin === null || requestOrigin !== configuredOrigin) {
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
