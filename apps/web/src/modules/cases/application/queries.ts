import 'server-only';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import type { Tables } from '../../../types/database.generated';
import { ApplicationError } from '../../shared/application-error';

export type SupportCase = Tables<'support_cases'>;
export type CaseMessage = Tables<'case_messages'>;
export type InformationRequest = Tables<'information_requests'>;
export type AuditEvent = Tables<'audit_events'>;
export type CustomerAccount = Tables<'customer_accounts'>;

export interface CaseDetail {
  readonly auditEvents: readonly AuditEvent[];
  readonly case: SupportCase;
  readonly customerAccount: CustomerAccount | null;
  readonly informationRequests: readonly InformationRequest[];
  readonly messages: readonly CaseMessage[];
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
  const supabase = await createServerSupabaseClient();
  const { data: supportCase, error: caseError } = await supabase
    .from('support_cases')
    .select('*')
    .eq('id', caseId)
    .maybeSingle();

  if (caseError !== null) throw caseError;
  if (supportCase === null) {
    throw new ApplicationError('RESOURCE_NOT_FOUND', 'The requested resource was not found.', 404);
  }

  const [messagesResult, requestsResult, auditResult, accountResult] = await Promise.all([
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
  ]);

  for (const result of [messagesResult, requestsResult, auditResult, accountResult]) {
    if (result.error !== null) throw result.error;
  }

  return {
    auditEvents: auditResult.data ?? [],
    case: supportCase,
    customerAccount: accountResult.data,
    informationRequests: requestsResult.data ?? [],
    messages: messagesResult.data ?? [],
  };
};
