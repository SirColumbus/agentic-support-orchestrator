const safeBuildValuePattern = /^[0-9A-Za-z._-]+$/;

export interface HealthResponseBody {
  readonly revision: string;
  readonly service: 'web';
  readonly status: 'ok' | 'unavailable';
  readonly version: string;
}

const safeBuildValue = (value: string | undefined): string =>
  value !== undefined && safeBuildValuePattern.test(value) ? value : 'unknown';

export const createHealthBody = (
  status: HealthResponseBody['status'],
  build?: Readonly<{ revision: string; version: string }>,
): HealthResponseBody => ({
  revision: safeBuildValue(build?.revision ?? process.env['APP_REVISION']),
  service: 'web',
  status,
  version: safeBuildValue(build?.version ?? process.env['APP_VERSION']),
});

export const healthResponse = (body: HealthResponseBody, status = 200): Response =>
  Response.json(body, {
    headers: {
      'cache-control': 'no-store',
    },
    status,
  });
