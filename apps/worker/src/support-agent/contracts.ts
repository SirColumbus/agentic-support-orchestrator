import { z } from 'zod';

export const supportIntentSchema = z.enum([
  'REFUND_REQUEST',
  'BILLING_CLARIFICATION',
  'DELIVERY_OR_ORDER_ISSUE',
  'ACCOUNT_ACCESS_OR_SECURITY',
  'BUG_REPORT',
  'FEATURE_REQUEST',
  'OTHER',
]);

export const uncertaintySchema = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export const nextStepSchema = z.enum([
  'ANSWER',
  'REQUEST_CLARIFICATION',
  'REQUEST_REFERENCE',
  'ESCALATE_HUMAN',
  'REVIEW_REFUND',
]);
export const escalationReasonSchema = z.enum([
  'CUSTOMER_REQUESTED_HUMAN',
  'LOW_CONFIDENCE',
  'MISSING_EVIDENCE',
  'POLICY_REVIEW_REQUIRED',
  'CONSEQUENTIAL_ACTION',
  'WORKFLOW_FAILURE',
]);

export const supportAgentInputSchema = z
  .object({
    attemptCount: z.number().int().min(1).max(3),
    caseId: z.uuid().nullable(),
    conversationId: z.uuid(),
    existingEntityKind: z.enum(['ORDER', 'TRANSACTION', 'ACCOUNT']).nullable(),
    existingEntityReference: z.string().min(1).max(100).nullable(),
    runId: z.uuid(),
    tenantId: z.uuid(),
    topicHint: supportIntentSchema.nullable(),
    transcript: z
      .array(
        z
          .object({
            body: z.string().min(1).max(4000),
            role: z.enum(['CUSTOMER', 'AGENT']),
          })
          .strict(),
      )
      .max(12),
    triggeringMessage: z.string().min(1).max(4000),
  })
  .strict();

export const supportAgentResultSchema = z
  .object({
    customerReply: z.string().min(1).max(4000),
    entityKind: z.enum(['ORDER', 'TRANSACTION', 'ACCOUNT']).nullable(),
    entityReference: z.string().min(1).max(100).nullable(),
    escalationReason: escalationReasonSchema.nullable(),
    intent: supportIntentSchema,
    intentConfidence: uncertaintySchema,
    requiresCase: z.boolean(),
    requiresHuman: z.boolean(),
    safeRationale: z.string().min(3).max(500),
    suggestedNextStep: nextStepSchema,
    summary: z.string().min(10).max(1000),
    uncertainty: uncertaintySchema,
  })
  .strict()
  .superRefine((result, context) => {
    if ((result.entityKind === null) !== (result.entityReference === null)) {
      context.addIssue({
        code: 'custom',
        message: 'Entity kind and reference must be supplied together.',
      });
    }
    const isConsequential = ['ESCALATE_HUMAN', 'REVIEW_REFUND'].includes(result.suggestedNextStep);
    if (isConsequential !== result.requiresCase || isConsequential !== result.requiresHuman) {
      context.addIssue({
        code: 'custom',
        message: 'Only escalation paths may require a case and human review.',
      });
    }
    if (isConsequential !== (result.escalationReason !== null)) {
      context.addIssue({
        code: 'custom',
        message: 'Only escalation paths may carry an escalation reason.',
      });
    }
    if (result.suggestedNextStep === 'REVIEW_REFUND' && result.intent !== 'REFUND_REQUEST') {
      context.addIssue({ code: 'custom', message: 'Refund review requires refund intent.' });
    }
  });

export type SupportAgentInput = z.infer<typeof supportAgentInputSchema>;
export type SupportAgentResult = z.infer<typeof supportAgentResultSchema>;

export interface ModelGateway {
  readonly modelId: string;
  readonly providerMode: 'FIXTURE';
  analyze: (input: SupportAgentInput, signal: AbortSignal) => Promise<unknown>;
}

export class RetryableProviderError extends Error {
  public readonly errorCode = 'MODEL_PROVIDER_UNAVAILABLE';
}
