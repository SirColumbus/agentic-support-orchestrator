import type { ModelGateway, SupportAgentInput, SupportAgentResult } from './contracts.js';
import { RetryableProviderError } from './contracts.js';
import { assertAdvisoryToolAllowed } from './tools.js';

const referencePattern =
  /\b(?:order|transaction|reference|ref)\b\s*(?:number|no\.?|#|:|is)?\s*(?!(?:order|transaction|reference|ref)\b)([a-z0-9][a-z0-9-]{2,99})\b/iu;

const inferIntent = (input: SupportAgentInput): SupportAgentResult['intent'] => {
  if (input.topicHint !== null) return input.topicHint;
  const text = input.transcript
    .map((message) => message.body)
    .join(' ')
    .toLowerCase();
  if (/refund|money back|return my money/u.test(text)) return 'REFUND_REQUEST';
  if (/bill|billing|charge|charged|payment|invoice/u.test(text)) return 'BILLING_CLARIFICATION';
  if (/order|delivery|delivered|shipment|parcel|package/u.test(text)) {
    return 'DELIVERY_OR_ORDER_ISSUE';
  }
  if (/login|log in|password|account|security|hacked|authentication/u.test(text)) {
    return 'ACCOUNT_ACCESS_OR_SECURITY';
  }
  if (/bug|broken|crash|error/u.test(text)) return 'BUG_REPORT';
  if (/feature|suggestion|wish|request/u.test(text)) return 'FEATURE_REQUEST';
  return 'OTHER';
};

const findReference = (input: SupportAgentInput): string | null => {
  assertAdvisoryToolAllowed('order_reference_parser');
  if (input.existingEntityReference !== null) return input.existingEntityReference;
  for (const message of [...input.transcript].reverse()) {
    const reference = referencePattern.exec(message.body)?.[1];
    if (reference !== undefined) return reference.toUpperCase();
  }
  return null;
};

const baseResult = (
  intent: SupportAgentResult['intent'],
  summary: string,
): Pick<
  SupportAgentResult,
  'intent' | 'intentConfidence' | 'safeRationale' | 'summary' | 'uncertainty'
> => ({
  intent,
  intentConfidence: intent === 'OTHER' ? 'MEDIUM' : 'HIGH',
  safeRationale: 'The response is limited to guidance, clarification, or human review.',
  summary,
  uncertainty: intent === 'OTHER' ? 'MEDIUM' : 'LOW',
});

export class FixtureModelGateway implements ModelGateway {
  public readonly modelId = 'fixture-support-agent-v1';
  public readonly providerMode = 'FIXTURE' as const;

  public analyze(input: SupportAgentInput, signal: AbortSignal): Promise<unknown> {
    assertAdvisoryToolAllowed('conversation_history');
    if (signal.aborted) {
      return Promise.reject(
        signal.reason instanceof Error ? signal.reason : new Error('MODEL_ABORTED'),
      );
    }
    if (input.triggeringMessage.includes('[[fixture:provider-error]]')) {
      return Promise.reject(
        new RetryableProviderError('The fixture model simulated a provider failure.'),
      );
    }
    if (input.triggeringMessage.includes('[[fixture:retry-once]]') && input.attemptCount === 1) {
      return Promise.reject(
        new RetryableProviderError('The fixture model simulated one retryable failure.'),
      );
    }

    const intent = inferIntent(input);
    const text = input.triggeringMessage.toLowerCase();
    const reference = findReference(input);
    const customerRequestedHuman = /\b(human|person|specialist|support agent)\b/u.test(text);

    if (customerRequestedHuman) {
      return Promise.resolve({
        ...baseResult(intent, 'The customer explicitly requested a human support specialist.'),
        customerReply:
          'I’ll create a case so a support specialist can continue with the conversation context.',
        entityKind:
          reference === null ? null : intent === 'REFUND_REQUEST' ? 'TRANSACTION' : 'ORDER',
        entityReference: reference,
        escalationReason: 'CUSTOMER_REQUESTED_HUMAN',
        requiresCase: true,
        requiresHuman: true,
        suggestedNextStep: 'ESCALATE_HUMAN',
      } satisfies SupportAgentResult);
    }

    if (intent === 'REFUND_REQUEST') {
      if (reference === null) {
        return Promise.resolve({
          ...baseResult(intent, 'The refund request needs a transaction or order reference.'),
          customerReply:
            'I can help organize this request. What is the order or transaction reference?',
          entityKind: null,
          entityReference: null,
          escalationReason: null,
          requiresCase: false,
          requiresHuman: false,
          suggestedNextStep: 'REQUEST_REFERENCE',
        } satisfies SupportAgentResult);
      }
      return Promise.resolve({
        ...baseResult(intent, 'The refund request has a reference and requires policy review.'),
        customerReply:
          'Thanks — I found the reference in our conversation. I’ll create a case for a specialist to review; any refund still requires independent approval.',
        entityKind: 'TRANSACTION',
        entityReference: reference,
        escalationReason: 'CONSEQUENTIAL_ACTION',
        requiresCase: true,
        requiresHuman: true,
        suggestedNextStep: 'REVIEW_REFUND',
      } satisfies SupportAgentResult);
    }

    if (intent === 'DELIVERY_OR_ORDER_ISSUE' && reference === null) {
      return Promise.resolve({
        ...baseResult(intent, 'The order issue needs an order reference before review.'),
        customerReply: 'What is the order reference? I’ll use it only to organize this request.',
        entityKind: null,
        entityReference: null,
        escalationReason: null,
        requiresCase: false,
        requiresHuman: false,
        suggestedNextStep: 'REQUEST_REFERENCE',
      } satisfies SupportAgentResult);
    }

    if (['DELIVERY_OR_ORDER_ISSUE', 'ACCOUNT_ACCESS_OR_SECURITY', 'BUG_REPORT'].includes(intent)) {
      return Promise.resolve({
        ...baseResult(intent, 'The request needs a support specialist to investigate.'),
        customerReply:
          'I’ll create a case so a support specialist can investigate and continue from this conversation.',
        entityKind:
          reference === null
            ? intent === 'ACCOUNT_ACCESS_OR_SECURITY'
              ? 'ACCOUNT'
              : null
            : 'ORDER',
        entityReference:
          reference ?? (intent === 'ACCOUNT_ACCESS_OR_SECURITY' ? 'SIGNED-IN-ACCOUNT' : null),
        escalationReason: 'MISSING_EVIDENCE',
        requiresCase: true,
        requiresHuman: true,
        suggestedNextStep: 'ESCALATE_HUMAN',
      } satisfies SupportAgentResult);
    }

    return Promise.resolve({
      ...baseResult(intent, 'The question can be answered with general support guidance.'),
      customerReply:
        intent === 'BILLING_CLARIFICATION'
          ? 'Charges can reflect authorization holds, completed payments, or adjustments. Share a transaction reference if you want a specialist to review a specific charge.'
          : 'I can help with orders, billing, returns, account access, and product questions. Tell me what happened, without sharing passwords or payment details.',
      entityKind: null,
      entityReference: null,
      escalationReason: null,
      requiresCase: false,
      requiresHuman: false,
      suggestedNextStep: 'ANSWER',
    } satisfies SupportAgentResult);
  }
}
