import { z } from 'zod';

import { reportedCaseCategories } from '../../cases/domain/contracts';

export const supportTopics = [
  { label: 'Orders', value: 'DELIVERY_OR_ORDER_ISSUE' },
  { label: 'Billing', value: 'BILLING_CLARIFICATION' },
  { label: 'Returns', value: 'REFUND_REQUEST' },
  { label: 'Account', value: 'ACCOUNT_ACCESS_OR_SECURITY' },
  { label: 'Authentication', value: 'ACCOUNT_ACCESS_OR_SECURITY' },
] as const;

export const supportTopicSchema = z.enum([
  'DELIVERY_OR_ORDER_ISSUE',
  'BILLING_CLARIFICATION',
  'REFUND_REQUEST',
  'ACCOUNT_ACCESS_OR_SECURITY',
]);

export const sendSupportMessageSchema = z
  .object({
    body: z.string().trim().min(1).max(4000),
    conversationId: z.uuid().nullable().default(null),
    idempotencyKey: z.uuid(),
    tenantSlug: z.string().trim().min(2).max(63),
    topic: z.enum(reportedCaseCategories).nullable().default(null),
  })
  .strict();

export const supportMessageResultSchema = z
  .object({
    conversationId: z.uuid(),
    messageId: z.uuid(),
    runId: z.uuid(),
    stateVersion: z.number().int().positive(),
    status: z.literal('WAITING_FOR_AGENT'),
  })
  .strict();

export type SupportTopic = z.infer<typeof supportTopicSchema>;
export type SupportMessageResult = z.infer<typeof supportMessageResultSchema>;

export const customerCaseHistoryQuerySchema = z
  .object({
    tenantSlug: z.string().trim().min(2).max(63),
  })
  .strict();

export interface CustomerCaseHistoryItem {
  readonly caseId: string;
  readonly caseNumber: string;
  readonly conversationId: string;
  readonly status: string;
  readonly subject: string;
  readonly updatedAt: string;
}

export const prepareRefundProposalSchema = z
  .object({
    amountMinor: z.number().int().positive(),
    caseId: z.uuid(),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/u),
    expectedStateVersion: z.number().int().positive(),
    idempotencyKey: z.uuid(),
    reasonCode: z.enum([
      'DUPLICATE_CHARGE',
      'NOT_RECEIVED',
      'DEFECTIVE_NOT_AS_DESCRIBED',
      'SERVICE_NOT_DELIVERED',
      'CANCELLED_BEFORE_FULFILLMENT',
      'COURTESY',
      'OTHER',
    ]),
    transactionReference: z.string().trim().min(3).max(100),
  })
  .strict();

export const decideRefundProposalSchema = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT']),
    idempotencyKey: z.uuid(),
    proposalId: z.uuid(),
    rationale: z.string().trim().min(3).max(1000),
  })
  .strict();

export const refundCommandResultSchema = z
  .object({
    caseId: z.uuid(),
    proposalId: z.uuid(),
  })
  .loose();
