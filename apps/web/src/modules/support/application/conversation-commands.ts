import 'server-only';

import { randomUUID } from 'node:crypto';

import { createServerSupabaseClient } from '../../../lib/supabase/server';
import { sendSupportMessageSchema, supportMessageResultSchema } from '../domain/contracts';

export const sendSupportMessage = async (unsafeInput: unknown) => {
  const input = sendSupportMessageSchema.parse(unsafeInput);
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.rpc('app_send_support_message', {
    p_body: input.body,
    p_conversation_id: input.conversationId ?? randomUUID(),
    p_idempotency_key: input.idempotencyKey,
    p_start_new: input.conversationId === null,
    p_tenant_slug: input.tenantSlug,
    p_topic: input.topic ?? 'OTHER',
    p_topic_provided: input.topic !== null,
  });
  if (error !== null) throw error;
  return supportMessageResultSchema.parse(data);
};
