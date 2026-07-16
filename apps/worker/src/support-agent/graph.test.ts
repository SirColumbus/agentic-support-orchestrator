import { describe, expect, it } from 'vitest';

import type { SupportAgentInput } from './contracts.js';
import { RetryableProviderError } from './contracts.js';
import { FixtureModelGateway } from './fixture-gateway.js';
import { createSupportAgentGraph } from './graph.js';
import { advisoryReadTools, assertAdvisoryToolAllowed } from './tools.js';

const input = (message: string, overrides?: Partial<SupportAgentInput>): SupportAgentInput => ({
  attemptCount: 1,
  caseId: null,
  conversationId: '10000000-0000-4000-8000-000000000011',
  existingEntityKind: null,
  existingEntityReference: null,
  runId: '10000000-0000-4000-8000-000000000012',
  tenantId: '10000000-0000-4000-8000-000000000001',
  topicHint: null,
  transcript: [{ body: message, role: 'CUSTOMER' }],
  triggeringMessage: message,
  ...overrides,
});

describe('support agent graph', () => {
  const gateway = new FixtureModelGateway();
  const graph = createSupportAgentGraph(gateway, 1000);

  it('asks for a relevant reference without creating a case', async () => {
    await expect(graph.invoke(input('I want a refund for my purchase.'))).resolves.toMatchObject({
      entityReference: null,
      intent: 'REFUND_REQUEST',
      requiresCase: false,
      requiresHuman: false,
      suggestedNextStep: 'REQUEST_REFERENCE',
    });
  });

  it('extracts a relevant transaction reference and recommends human refund review', async () => {
    await expect(
      graph.invoke(input('Refund transaction reference TXN-NS-1001 please.')),
    ).resolves.toMatchObject({
      entityKind: 'TRANSACTION',
      entityReference: 'TXN-NS-1001',
      escalationReason: 'CONSEQUENTIAL_ACTION',
      requiresCase: true,
      requiresHuman: true,
      suggestedNextStep: 'REVIEW_REFUND',
    });
  });

  it('answers informational billing questions without manufacturing a case or entity', async () => {
    await expect(
      graph.invoke(input('Why can a card charge still be pending?')),
    ).resolves.toMatchObject({
      entityKind: null,
      entityReference: null,
      intent: 'BILLING_CLARIFICATION',
      requiresCase: false,
      requiresHuman: false,
      suggestedNextStep: 'ANSWER',
    });
  });

  it('honors a direct human request and preserves the advisory boundary', async () => {
    await expect(graph.invoke(input('I need a human support specialist.'))).resolves.toMatchObject({
      escalationReason: 'CUSTOMER_REQUESTED_HUMAN',
      requiresCase: true,
      requiresHuman: true,
      suggestedNextStep: 'ESCALATE_HUMAN',
    });
  });

  it('surfaces deterministic retryable provider failures', async () => {
    await expect(graph.invoke(input('[[fixture:provider-error]]'))).rejects.toBeInstanceOf(
      RetryableProviderError,
    );
  });

  it('rejects model output that does not satisfy the closed schema', async () => {
    const invalidGraph = createSupportAgentGraph(
      {
        analyze: () => Promise.resolve({ customerReply: 'Unvalidated output' }),
        modelId: 'invalid-fixture',
        providerMode: 'FIXTURE',
      },
      1000,
    );
    await expect(invalidGraph.invoke(input('Help me.'))).rejects.toMatchObject({
      name: 'ZodError',
    });
  });

  it('exposes only advisory read tools', () => {
    expect(advisoryReadTools).toEqual(['conversation_history', 'order_reference_parser']);
    expect(() => assertAdvisoryToolAllowed('execute_refund')).toThrow('TOOL_NOT_ALLOWED');
  });
});
