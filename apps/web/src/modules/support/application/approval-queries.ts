import 'server-only';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import type { Tables } from '../../../types/database.generated';

export interface ApprovalQueueItem {
  readonly case: Pick<
    Tables<'support_cases'>,
    'case_number' | 'id' | 'reported_category' | 'subject'
  >;
  readonly conversationMessages: readonly Pick<
    Tables<'conversation_messages'>,
    'body' | 'id' | 'role' | 'sequence_number'
  >[];
  readonly proposal: Tables<'refund_proposals'>;
  readonly recommendation: Pick<
    Tables<'agent_recommendations'>,
    'safe_rationale' | 'suggested_next_step' | 'summary' | 'uncertainty'
  > | null;
}

export const listPendingApprovalItems = async (): Promise<readonly ApprovalQueueItem[]> => {
  const supabase = await createServerSupabaseClient();
  const { data: proposals, error: proposalError } = await supabase
    .from('refund_proposals')
    .select('*')
    .eq('status', 'PENDING_APPROVAL')
    .order('created_at', { ascending: true });
  if (proposalError !== null) throw proposalError;
  if (proposals.length === 0) return [];

  const caseIds = proposals.map((proposal) => proposal.case_id);
  const conversationIds = proposals.map((proposal) => proposal.conversation_id);
  const [casesResult, messagesResult, recommendationsResult] = await Promise.all([
    supabase
      .from('support_cases')
      .select('case_number, id, reported_category, subject')
      .in('id', caseIds),
    supabase
      .from('conversation_messages')
      .select('body, conversation_id, id, role, sequence_number')
      .in('conversation_id', conversationIds)
      .in('role', ['CUSTOMER', 'AGENT'])
      .order('sequence_number', { ascending: true }),
    supabase
      .from('agent_recommendations')
      .select('conversation_id, safe_rationale, suggested_next_step, summary, uncertainty')
      .in('conversation_id', conversationIds)
      .order('created_at', { ascending: false }),
  ]);
  for (const result of [casesResult, messagesResult, recommendationsResult]) {
    if (result.error !== null) throw result.error;
  }

  const casesById = new Map(
    (casesResult.data ?? []).map((supportCase) => [supportCase.id, supportCase]),
  );
  return proposals.flatMap((proposal) => {
    const supportCase = casesById.get(proposal.case_id);
    if (supportCase === undefined) return [];
    const recommendation = (recommendationsResult.data ?? []).find(
      (item) => item.conversation_id === proposal.conversation_id,
    );
    return [
      {
        case: supportCase,
        conversationMessages: (messagesResult.data ?? [])
          .filter((message) => message.conversation_id === proposal.conversation_id)
          .map(({ body, id, role, sequence_number: sequenceNumber }) => ({
            body,
            id,
            role,
            sequence_number: sequenceNumber,
          })),
        proposal,
        recommendation:
          recommendation === undefined
            ? null
            : {
                safe_rationale: recommendation.safe_rationale,
                suggested_next_step: recommendation.suggested_next_step,
                summary: recommendation.summary,
                uncertainty: recommendation.uncertainty,
              },
      },
    ];
  });
};
