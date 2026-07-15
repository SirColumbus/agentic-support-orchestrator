import { randomUUID } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  caseMessageSchema,
  closeCaseSchema,
  informationRequestSchema,
  informationResponseSchema,
} from '../cases/domain/contracts';
import { apiError } from './api-response';

const versionedCommand = {
  caseId: randomUUID(),
  expectedStateVersion: 1,
  idempotencyKey: randomUUID(),
};

describe('Phase 2 boundary contracts', () => {
  it('matches database text limits and manual closure codes', () => {
    expect(
      caseMessageSchema.safeParse({ ...versionedCommand, body: 'x'.repeat(4_000) }).success,
    ).toBe(true);
    expect(
      caseMessageSchema.safeParse({ ...versionedCommand, body: 'x'.repeat(4_001) }).success,
    ).toBe(false);
    expect(
      informationRequestSchema.safeParse({ ...versionedCommand, requestText: 'x'.repeat(1_001) })
        .success,
    ).toBe(false);
    expect(
      informationResponseSchema.safeParse({ ...versionedCommand, responseText: 'x'.repeat(4_001) })
        .success,
    ).toBe(false);

    for (const resolutionCode of ['ANSWERED', 'DUPLICATE_CASE', 'NO_ACTION_REQUIRED']) {
      expect(
        closeCaseSchema.safeParse({
          ...versionedCommand,
          resolutionCode,
          resolutionSummary: 'A manual support outcome.',
        }).success,
      ).toBe(true);
    }
    expect(
      closeCaseSchema.safeParse({
        ...versionedCommand,
        resolutionCode: 'REFUND_APPROVED',
        resolutionSummary: 'This must never become a Phase 2 authority path.',
      }).success,
    ).toBe(false);
  });

  it.each([
    ['PT401', 401, 'AUTHENTICATION_REQUIRED'],
    ['PT403', 403, 'PERMISSION_DENIED'],
    ['PT404', 404, 'RESOURCE_NOT_FOUND'],
    ['PT409', 409, 'STATE_CONFLICT'],
    ['PT422', 422, 'VALIDATION_FAILED'],
    ['PT429', 429, 'RATE_LIMITED'],
    ['23505', 409, 'STATE_CONFLICT'],
    ['42501', 403, 'PERMISSION_DENIED'],
  ])('maps database code %s to a safe API response', async (code, status, safeCode) => {
    const response = apiError({ code, message: 'sensitive provider detail' });
    const body = (await response.json()) as {
      readonly error: { readonly code: string; readonly message: string };
    };

    expect(response.status).toBe(status);
    expect(body.error.code).toBe(safeCode);
    expect(body.error.message).not.toContain('sensitive');
  });
});
