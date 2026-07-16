import 'server-only';

import type { NextRequest } from 'next/server';

import { requireAuthenticatedIdentity } from '../identity/application/session';
import { apiError, apiSuccess } from './api-response';
import { ApplicationError } from './application-error';
import { assertTrustedWriteRequest } from './write-request-security';

const maximumBodyBytes = 16_384;

export const readJsonBody = async (request: NextRequest): Promise<unknown> => {
  const contentType = request.headers.get('content-type');
  const declaredLengthHeader = request.headers.get('content-length');
  const declaredLength = declaredLengthHeader === null ? undefined : Number(declaredLengthHeader);
  if (contentType?.startsWith('application/json') !== true) {
    throw new ApplicationError('VALIDATION_FAILED', 'Expected a JSON request.', 422);
  }
  if (
    declaredLength !== undefined &&
    (!Number.isSafeInteger(declaredLength) ||
      declaredLength < 0 ||
      declaredLength > maximumBodyBytes)
  ) {
    throw new ApplicationError('VALIDATION_FAILED', 'The request is too large.', 422);
  }

  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > maximumBodyBytes) {
      throw new ApplicationError('VALIDATION_FAILED', 'The request is too large.', 422);
    }
    return JSON.parse(body) as unknown;
  } catch (error) {
    if (error instanceof ApplicationError) throw error;
    throw new ApplicationError('VALIDATION_FAILED', 'Expected a valid JSON request.', 422);
  }
};

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const withRouteParameter = (
  body: unknown,
  name: string,
  value: string,
): Readonly<Record<string, unknown>> => ({ ...(isRecord(body) ? body : {}), [name]: value });

export const handleWrite = async <T>(
  request: NextRequest,
  command: (body: unknown) => Promise<T>,
  successStatus = 200,
): Promise<Response> => {
  try {
    assertTrustedWriteRequest(request);
    await requireAuthenticatedIdentity();
    const result = await command(await readJsonBody(request));
    return apiSuccess(result, successStatus);
  } catch (error) {
    return apiError(error);
  }
};
