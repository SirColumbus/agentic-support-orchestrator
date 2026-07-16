'use client';

import type { ApiErrorBody, ApiSuccessBody } from './api-response';

const readCookie = (name: string): string | undefined => {
  const prefix = `${encodeURIComponent(name)}=`;
  const match = document.cookie.split('; ').find((entry) => entry.startsWith(prefix));
  return match === undefined ? undefined : decodeURIComponent(match.slice(prefix.length));
};

export class ClientApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ClientApiError';
    this.code = code;
    this.status = status;
  }
}

export const apiWrite = async <T>(
  path: string,
  body: unknown,
  method: 'POST' | 'PUT' = 'POST',
): Promise<T> => {
  const csrfToken = readCookie('aso-csrf');
  const headers = new Headers();
  headers.set('content-type', 'application/json');
  if (csrfToken !== undefined) headers.set('x-csrf-token', csrfToken);

  const response = await fetch(path, { body: JSON.stringify(body), headers, method });
  const responseBody = (await response.json()) as ApiSuccessBody<T> | ApiErrorBody;
  if (!response.ok || !responseBody.success) {
    const error = responseBody as ApiErrorBody;
    throw new ClientApiError(error.error.code, error.error.message, response.status);
  }
  return responseBody.data;
};

export const apiRead = async <T>(path: string): Promise<T> => {
  const response = await fetch(path, { cache: 'no-store', method: 'GET' });
  const responseBody = (await response.json()) as ApiSuccessBody<T> | ApiErrorBody;
  if (!response.ok || !responseBody.success) {
    const error = responseBody as ApiErrorBody;
    throw new ClientApiError(error.error.code, error.error.message, response.status);
  }
  return responseBody.data;
};
