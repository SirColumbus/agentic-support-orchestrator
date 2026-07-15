import 'server-only';

import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';

import { createLogger } from '@aso/logging';

import { getWebConfig } from '../../lib/config/server';
import { ApplicationError, type ApplicationErrorCode } from './application-error';

export interface ApiErrorBody {
  readonly error: {
    readonly code: ApplicationErrorCode;
    readonly message: string;
  };
  readonly success: false;
}

export interface ApiSuccessBody<T> {
  readonly data: T;
  readonly success: true;
}

const databaseErrorMap: Readonly<Record<string, ApplicationError>> = {
  '22001': new ApplicationError('VALIDATION_FAILED', 'Review the information and try again.', 422),
  '22P02': new ApplicationError('VALIDATION_FAILED', 'Review the information and try again.', 422),
  '23505': new ApplicationError(
    'STATE_CONFLICT',
    'This item changed. Refresh it and try again.',
    409,
  ),
  '23514': new ApplicationError('VALIDATION_FAILED', 'Review the information and try again.', 422),
  '42501': new ApplicationError(
    'PERMISSION_DENIED',
    'You do not have permission for this action.',
    403,
  ),
  PT401: new ApplicationError('AUTHENTICATION_REQUIRED', 'Please sign in to continue.', 401),
  PT403: new ApplicationError(
    'PERMISSION_DENIED',
    'You do not have permission for this action.',
    403,
  ),
  PT404: new ApplicationError('RESOURCE_NOT_FOUND', 'The requested resource was not found.', 404),
  PT409: new ApplicationError(
    'STATE_CONFLICT',
    'This item changed. Refresh it and try again.',
    409,
  ),
  PT422: new ApplicationError('VALIDATION_FAILED', 'Review the information and try again.', 422),
  PT429: new ApplicationError(
    'RATE_LIMITED',
    'Too many requests. Wait a moment and try again.',
    429,
  ),
};

const hasDatabaseCode = (error: unknown): error is Readonly<{ code: string }> =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string';

export const apiSuccess = (data: unknown, status = 200): Response =>
  Response.json({ data, success: true } satisfies ApiSuccessBody<unknown>, {
    headers: { 'cache-control': 'no-store' },
    status,
  });

export const apiError = (error: unknown): Response => {
  let controlledError: ApplicationError | undefined;
  if (error instanceof ApplicationError) {
    controlledError = error;
  } else if (error instanceof ZodError) {
    controlledError = new ApplicationError(
      'VALIDATION_FAILED',
      'Review the information and try again.',
      422,
    );
  } else if (hasDatabaseCode(error)) {
    controlledError = databaseErrorMap[error.code];
  }

  if (controlledError !== undefined) {
    return Response.json(
      {
        error: { code: controlledError.code, message: controlledError.message },
        success: false,
      } satisfies ApiErrorBody,
      { headers: { 'cache-control': 'no-store' }, status: controlledError.status },
    );
  }

  const correlationId = randomUUID();
  const config = getWebConfig();
  const logger = createLogger({
    level: config.server.logLevel,
    revision: config.server.revision,
    service: 'web',
    version: config.server.version,
  });
  logger.error(
    { correlationId, errorCode: 'UNEXPECTED_ROUTE_FAILURE', event: 'web.route_failed' },
    'route request failed',
  );

  return Response.json(
    {
      error: {
        code: 'INTERNAL_ERROR',
        message: `Something went wrong. Reference ${correlationId}.`,
      },
      success: false,
    } satisfies ApiErrorBody,
    { headers: { 'cache-control': 'no-store' }, status: 500 },
  );
};
