import 'server-only';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import type { Tables } from '../../../types/database.generated';
import { ApplicationError } from '../../shared/application-error';

export interface ConversationSnapshot {
  readonly case: Pick<
    Tables<'support_cases'>,
    'case_number' | 'id' | 'state_version' | 'status' | 'workflow_type'
  > | null;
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
          .select('case_number, id, state_version, status, workflow_type')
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
  const executionResult =
    proposal === null
      ? { data: null, error: null }
      : await supabase
          .from('controlled_action_executions')
          .select('completed_at, id, provider_mode, status')
          .eq('proposal_id', proposal.id)
          .maybeSingle();
  if (executionResult.error !== null) throw executionResult.error;

  return {
    case: caseResult.data,
    conversation,
    execution: executionResult.data,
    messages: messagesResult.data ?? [],
    proposal,
  };
};
