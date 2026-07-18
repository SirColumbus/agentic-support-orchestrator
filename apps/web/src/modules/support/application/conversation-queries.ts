import 'server-only';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import type { Tables } from '../../../types/database.generated';
import { ApplicationError } from '../../shared/application-error';
import type { CustomerCaseHistoryItem } from '../domain/contracts';

export interface ConversationSnapshot {
  readonly case: Pick<
    Tables<'support_cases'>,
    | 'case_number'
    | 'id'
    | 'resolution_code'
    | 'resolution_summary'
    | 'state_version'
    | 'status'
    | 'subject'
    | 'workflow_type'
  > | null;
  readonly caseMessages: readonly Tables<'case_messages'>[];
  readonly conversation: Tables<'support_conversations'>;
  readonly execution: Pick<
    Tables<'controlled_action_executions'>,
    'completed_at' | 'id' | 'provider_mode' | 'status'
  > | null;
  readonly messages: readonly Tables<'conversation_messages'>[];
  readonly proposal: Pick<
    Tables<'refund_proposals'>,
    'amount_minor' | 'currency' | 'id' | 'provider_mode' | 'status'
  > | null;
}

export const getConversationSnapshot = async (
  conversationId: string,
): Promise<ConversationSnapshot> => {
  const supabase = await createServerSupabaseClient();
  const { data: conversation, error: conversationError } = await supabase
    .from('support_conversations')
    .select('*')
    .eq('id', conversationId)
    .maybeSingle();

  if (conversationError !== null) throw conversationError;
  if (conversation === null) {
    throw new ApplicationError('RESOURCE_NOT_FOUND', 'The requested resource was not found.', 404);
  }

  const [messagesResult, caseResult, proposalResult] = await Promise.all([
    supabase
      .from('conversation_messages')
      .select('*')
      .eq('conversation_id', conversation.id)
      .order('sequence_number', { ascending: true }),
    conversation.case_id === null
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from('support_cases')
          .select(
            'case_number, id, resolution_code, resolution_summary, state_version, status, subject, workflow_type',
          )
          .eq('id', conversation.case_id)
          .maybeSingle(),
    supabase
      .from('refund_proposals')
      .select('amount_minor, currency, id, provider_mode, status')
      .eq('conversation_id', conversation.id)
      .maybeSingle(),
  ]);

  for (const result of [messagesResult, caseResult, proposalResult]) {
    if (result.error !== null) throw result.error;
  }

  const proposal = proposalResult.data;
  const [executionResult, caseMessagesResult] = await Promise.all([
    proposal === null
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from('controlled_action_executions')
          .select('completed_at, id, provider_mode, status')
          .eq('proposal_id', proposal.id)
          .maybeSingle(),
    conversation.case_id === null
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from('case_messages')
          .select('*')
          .eq('case_id', conversation.case_id)
          .eq('visibility', 'CUSTOMER')
          .order('created_at', { ascending: true }),
  ]);
  for (const result of [executionResult, caseMessagesResult]) {
    if (result.error !== null) throw result.error;
  }

  return {
    case: caseResult.data,
    caseMessages: caseMessagesResult.data ?? [],
    conversation,
    execution: executionResult.data,
    messages: messagesResult.data ?? [],
    proposal,
  };
};

export const listCustomerCaseHistory = async (
  tenantId: string,
): Promise<readonly CustomerCaseHistoryItem[]> => {
  const supabase = await createServerSupabaseClient();
  const { data: conversations, error: conversationError } = await supabase
    .from('support_conversations')
    .select('case_id, id, last_message_at')
    .eq('tenant_id', tenantId)
    .not('case_id', 'is', null)
    .order('last_message_at', { ascending: false })
    .limit(100);

  if (conversationError !== null) throw conversationError;
  const caseIds = conversations.map((conversation) => conversation.case_id);
  if (caseIds.length === 0) return [];

  const { data: cases, error: caseError } = await supabase
    .from('support_cases')
    .select('case_number, id, status, subject, updated_at')
    .eq('tenant_id', tenantId)
    .in('id', caseIds);
  if (caseError !== null) throw caseError;

  const caseById = new Map(cases.map((supportCase) => [supportCase.id, supportCase]));
  return conversations.flatMap((conversation) => {
    const supportCase = caseById.get(conversation.case_id);
    if (supportCase === undefined) return [];
    return [
      {
        caseId: supportCase.id,
        caseNumber: supportCase.case_number,
        conversationId: conversation.id,
        status: supportCase.status,
        subject: supportCase.subject,
        updatedAt:
          supportCase.updated_at > conversation.last_message_at
            ? supportCase.updated_at
            : conversation.last_message_at,
      },
    ];
  });
};
