import 'server-only';

import type { z } from 'zod';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import type { Database } from '../../../types/database.generated';
import {
  caseCommandResultSchema,
  caseMessageSchema,
  closeCaseSchema,
  createCaseSchema,
  editCaseSchema,
  informationRequestSchema,
  informationResponseSchema,
  versionedCaseCommandSchema,
} from '../domain/contracts';

type Functions = Database['public']['Functions'];
type FunctionName = keyof Functions;

const invoke = async <Name extends FunctionName, T extends z.ZodType>(
  functionName: Name,
  args: Functions[Name]['Args'],
  responseSchema: T,
): Promise<z.infer<T>> => {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc(functionName, args);
  if (error !== null) throw error;
  return responseSchema.parse(data);
};

export const createCase = async (unsafeInput: unknown) => {
  const input = createCaseSchema.parse(unsafeInput);
  return invoke(
    'app_create_case',
    {
      p_description: input.description,
      p_idempotency_key: input.idempotencyKey,
      p_order_reference: input.orderReference,
      p_reported_category: input.reportedCategory,
      p_subject: input.subject,
      p_submit: input.submit,
      p_tenant_slug: input.tenantSlug,
    },
    caseCommandResultSchema,
  );
};

export const editCaseDraft = async (unsafeInput: unknown) => {
  const input = editCaseSchema.parse(unsafeInput);
  return invoke(
    'app_edit_case_draft',
    {
      p_case_id: input.caseId,
      p_description: input.description,
      p_expected_state_version: input.expectedStateVersion,
      p_idempotency_key: input.idempotencyKey,
      p_order_reference: input.orderReference,
      p_reported_category: input.reportedCategory,
      p_subject: input.subject,
    },
    caseCommandResultSchema,
  );
};

const versionedCommand = async (
  functionName: 'app_cancel_case' | 'app_claim_case' | 'app_submit_case',
  unsafeInput: unknown,
) => {
  const input = versionedCaseCommandSchema.parse(unsafeInput);
  return invoke(
    functionName,
    {
      p_case_id: input.caseId,
      p_expected_state_version: input.expectedStateVersion,
      p_idempotency_key: input.idempotencyKey,
    },
    caseCommandResultSchema,
  );
};

export const submitCase = (input: unknown) => versionedCommand('app_submit_case', input);
export const cancelCase = (input: unknown) => versionedCommand('app_cancel_case', input);
export const claimCase = (input: unknown) => versionedCommand('app_claim_case', input);

export const addCaseMessage = async (unsafeInput: unknown) => {
  const input = caseMessageSchema.parse(unsafeInput);
  return invoke(
    'app_add_case_message',
    {
      p_body: input.body,
      p_case_id: input.caseId,
      p_expected_state_version: input.expectedStateVersion,
      p_idempotency_key: input.idempotencyKey,
      p_internal: input.internal,
    },
    caseCommandResultSchema,
  );
};

export const requestCaseInformation = async (unsafeInput: unknown) => {
  const input = informationRequestSchema.parse(unsafeInput);
  return invoke(
    'app_request_case_information',
    {
      p_case_id: input.caseId,
      p_expected_state_version: input.expectedStateVersion,
      p_idempotency_key: input.idempotencyKey,
      p_request_text: input.requestText,
    },
    caseCommandResultSchema,
  );
};

export const provideCaseInformation = async (unsafeInput: unknown) => {
  const input = informationResponseSchema.parse(unsafeInput);
  return invoke(
    'app_provide_case_information',
    {
      p_case_id: input.caseId,
      p_expected_state_version: input.expectedStateVersion,
      p_idempotency_key: input.idempotencyKey,
      p_response_text: input.responseText,
    },
    caseCommandResultSchema,
  );
};

export const closeCaseWithoutAction = async (unsafeInput: unknown) => {
  const input = closeCaseSchema.parse(unsafeInput);
  return invoke(
    'app_close_case_without_action',
    {
      p_case_id: input.caseId,
      p_expected_state_version: input.expectedStateVersion,
      p_idempotency_key: input.idempotencyKey,
      p_resolution_code: input.resolutionCode,
      p_resolution_summary: input.resolutionSummary,
    },
    caseCommandResultSchema,
  );
};
