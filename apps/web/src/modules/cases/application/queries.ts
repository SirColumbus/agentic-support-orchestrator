import 'server-only';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import type { Tables } from '../../../types/database.generated';
import { ApplicationError } from '../../shared/application-error';
import { caseIdSchema } from '../domain/contracts';

export type SupportCase = Tables<'support_cases'>;
export type CaseMessage = Tables<'case_messages'>;
export type InformationRequest = Tables<'information_requests'>;
export type AuditEvent = Tables<'audit_events'>;
export type CustomerAccount = Tables<'customer_accounts'>;
export type SupportConversation = Tables<'support_conversations'>;
export type ConversationMessage = Tables<'conversation_messages'>;
export type AgentRecommendation = Tables<'agent_recommendations'>;
export type RefundProposal = Tables<'refund_proposals'>;
export type ApprovalEvent = Tables<'approval_events'>;
export type ControlledActionExecution = Tables<'controlled_action_executions'>;

export interface CaseDetail {
  readonly auditEvents: readonly AuditEvent[];
  readonly approvalEvent: ApprovalEvent | null;
  readonly agentRecommendations: readonly AgentRecommendation[];
  readonly case: SupportCase;
  readonly controlledActionExecution: ControlledActionExecution | null;
  readonly conversation: SupportConversation | null;
  readonly conversationMessages: readonly ConversationMessage[];
  readonly customerAccount: CustomerAccount | null;
  readonly informationRequests: readonly InformationRequest[];
  readonly messages: readonly CaseMessage[];
  readonly refundProposal: RefundProposal | null;
}

export const listCases = async (filters?: {
  readonly category?: SupportCase['reported_category'];
  readonly status?: SupportCase['status'];
}): Promise<readonly SupportCase[]> => {
  const supabase = await createServerSupabaseClient();
  let query = supabase
    .from('support_cases')
    .select('*')
    .order('updated_at', { ascending: false })
    .limit(100);

  if (filters?.category !== undefined) query = query.eq('reported_category', filters.category);
  if (filters?.status !== undefined) query = query.eq('status', filters.status);

  const { data, error } = await query;
  if (error !== null) throw error;
  return data;
};

export const getCaseDetail = async (caseId: string): Promise<CaseDetail> => {
  const parsedCaseId = caseIdSchema.safeParse(caseId);
  if (!parsedCaseId.success) {
    throw new ApplicationError('RESOURCE_NOT_FOUND', 'The requested resource was not found.', 404);
  }

  const supabase = await createServerSupabaseClient();
  const { data: supportCase, error: caseError } = await supabase
    .from('support_cases')
    .select('*')
    .eq('id', parsedCaseId.data)
    .maybeSingle();

  if (caseError !== null) throw caseError;
  if (supportCase === null) {
    throw new ApplicationError('RESOURCE_NOT_FOUND', 'The requested resource was not found.', 404);
  }

  const [messagesResult, requestsResult, auditResult, accountResult, conversationResult] =
    await Promise.all([
      supabase
        .from('case_messages')
        .select('*')
        .eq('case_id', supportCase.id)
        .order('created_at', { ascending: true }),
      supabase
        .from('information_requests')
        .select('*')
        .eq('case_id', supportCase.id)
        .order('requested_at', { ascending: false }),
      supabase
        .from('audit_events')
        .select('*')
        .eq('resource_type', 'SUPPORT_CASE')
        .eq('resource_id', supportCase.id)
        .order('occurred_at', { ascending: true }),
      supabase
        .from('customer_accounts')
        .select('*')
        .eq('id', supportCase.customer_account_id)
        .maybeSingle(),
      supabase
        .from('support_conversations')
        .select('*')
        .eq('case_id', supportCase.id)
        .maybeSingle(),
    ]);

  for (const result of [
    messagesResult,
    requestsResult,
    auditResult,
    accountResult,
    conversationResult,
  ]) {
    if (result.error !== null) throw result.error;
  }

  const conversation = conversationResult.data;
  const [conversationMessagesResult, recommendationsResult, proposalResult] = await Promise.all([
    conversation === null
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from('conversation_messages')
          .select('*')
          .eq('conversation_id', conversation.id)
          .order('sequence_number', { ascending: true }),
    conversation === null
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from('agent_recommendations')
          .select('*')
          .eq('conversation_id', conversation.id)
          .order('created_at', { ascending: true }),
    conversation === null
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from('refund_proposals')
          .select('*')
          .eq('conversation_id', conversation.id)
          .maybeSingle(),
  ]);
  for (const result of [conversationMessagesResult, recommendationsResult, proposalResult]) {
    if (result.error !== null) throw result.error;
  }

  const proposal = proposalResult.data;
  const [approvalResult, executionResult] = await Promise.all([
    proposal === null
      ? Promise.resolve({ data: null, error: null })
      : supabase.from('approval_events').select('*').eq('proposal_id', proposal.id).maybeSingle(),
    proposal === null
      ? Promise.resolve({ data: null, error: null })
      : supabase
          .from('controlled_action_executions')
          .select('*')
          .eq('proposal_id', proposal.id)
          .maybeSingle(),
  ]);
  for (const result of [approvalResult, executionResult]) {
    if (result.error !== null) throw result.error;
  }

  return {
    auditEvents: auditResult.data ?? [],
    approvalEvent: approvalResult.data,
    agentRecommendations: recommendationsResult.data ?? [],
    case: supportCase,
    controlledActionExecution: executionResult.data,
    conversation,
    conversationMessages: conversationMessagesResult.data ?? [],
    customerAccount: accountResult.data,
    informationRequests: requestsResult.data ?? [],
    messages: messagesResult.data ?? [],
    refundProposal: proposal,
  };
};
