import { z } from 'zod';

export const reportedCaseCategories = [
  'REFUND_REQUEST',
  'BILLING_CLARIFICATION',
  'DELIVERY_OR_ORDER_ISSUE',
  'ACCOUNT_ACCESS_OR_SECURITY',
  'BUG_REPORT',
  'FEATURE_REQUEST',
  'OTHER',
] as const;

const idempotencyKey = z.uuid();
export const caseIdSchema = z.uuid();
const stateVersion = z.number().int().positive();

export const caseInputSchema = z.object({
  description: z.string().trim().min(10).max(5_000),
  idempotencyKey,
  orderReference: z.string().trim().max(100).optional().default(''),
  reportedCategory: z.enum(reportedCaseCategories),
  subject: z.string().trim().min(3).max(160),
});

export const createCaseSchema = caseInputSchema.extend({
  submit: z.boolean(),
  tenantSlug: z.string().trim().min(2).max(63),
});

export const editCaseSchema = caseInputSchema.extend({
  caseId: caseIdSchema,
  expectedStateVersion: stateVersion,
});

export const versionedCaseCommandSchema = z.object({
  caseId: caseIdSchema,
  expectedStateVersion: stateVersion,
  idempotencyKey,
});

export const caseMessageSchema = versionedCaseCommandSchema.extend({
  body: z.string().trim().min(1).max(4_000),
  internal: z.boolean().default(false),
});

export const informationRequestSchema = versionedCaseCommandSchema.extend({
  requestText: z.string().trim().min(3).max(1_000),
});

export const informationResponseSchema = versionedCaseCommandSchema.extend({
  responseText: z.string().trim().min(1).max(4_000),
});

export const closeCaseSchema = versionedCaseCommandSchema.extend({
  resolutionCode: z.enum(['ANSWERED', 'DUPLICATE_CASE', 'NO_ACTION_REQUIRED']),
  resolutionSummary: z.string().trim().min(3).max(1_000),
});

export const caseCommandResultSchema = z
  .object({
    caseId: z.uuid(),
    caseNumber: z.string().optional(),
    stateVersion: z.number().int().positive(),
    status: z.string(),
  })
  .loose();

export type CreateCaseInput = z.infer<typeof createCaseSchema>;
