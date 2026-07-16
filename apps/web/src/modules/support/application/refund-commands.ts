import 'server-only';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import {
  decideRefundProposalSchema,
  prepareRefundProposalSchema,
  refundCommandResultSchema,
} from '../domain/contracts';

export const prepareRefundProposal = async (unsafeInput: unknown) => {
  const input = prepareRefundProposalSchema.parse(unsafeInput);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('app_prepare_refund_proposal', {
    p_amount_minor: input.amountMinor,
    p_case_id: input.caseId,
    p_currency: input.currency,
    p_expected_state_version: input.expectedStateVersion,
    p_idempotency_key: input.idempotencyKey,
    p_reason_code: input.reasonCode,
    p_transaction_reference: input.transactionReference,
  });
  if (error !== null) throw error;
  return refundCommandResultSchema.parse(data);
};

export const decideRefundProposal = async (unsafeInput: unknown) => {
  const input = decideRefundProposalSchema.parse(unsafeInput);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('app_decide_refund_proposal', {
    p_decision: input.decision,
    p_idempotency_key: input.idempotencyKey,
    p_proposal_id: input.proposalId,
    p_rationale: input.rationale,
  });
  if (error !== null) throw error;
  return refundCommandResultSchema.parse(data);
};
