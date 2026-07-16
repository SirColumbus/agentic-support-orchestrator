-- Phase 2 corrective migration for the case-message command enum contract.
-- Purpose: Supabase DB lint found that PL/pgSQL CASE expressions resolve to text when inserted into enum
-- columns. Cast the message visibility/kind and audit audience explicitly.
-- Forward plan: replace only app_add_case_message with the same authorization, idempotency, and audit
-- behavior plus explicit enum casts.
-- Backward/mitigation plan: roll forward only; the prior migration may already be recorded locally.
-- Data/lock/downtime impact: function catalog replacement only; no row rewrite or backfill.
-- RLS/grants/security effect: unchanged; security-definer search_path and grants remain narrow.
-- pg-boss/pgvector effect: none.
-- Verification: clean migration reset, DB lint with zero findings, and customer/internal-message tests.

create or replace function public.app_add_case_message(
  p_case_id uuid,
  p_expected_state_version integer,
  p_body text,
  p_internal boolean,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  actor_user_id uuid := private.require_authenticated_user();
  support_case public.support_cases%rowtype;
  actor_membership_id uuid;
  actor_role public.membership_role;
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  created_message_id uuid := gen_random_uuid();
  response jsonb;
begin
  if char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception using errcode = 'PT422', message = 'invalid_message_input';
  end if;

  select * into support_case from public.support_cases where id = p_case_id for share;
  if support_case.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;

  if support_case.customer_user_id = actor_user_id then
    actor_membership_id := private.require_case_role(support_case.tenant_id, 'customer', false);
    actor_role := 'customer';
    if p_internal then
      raise exception using errcode = 'PT403', message = 'permission_denied';
    end if;
    if support_case.status not in ('SUBMITTED', 'NEEDS_INFO', 'IN_REVIEW') then
      raise exception using errcode = 'PT409', message = 'case_not_messageable';
    end if;
  else
    actor_membership_id := private.require_case_role(support_case.tenant_id, 'agent', true);
    actor_role := 'agent';
    if support_case.assigned_membership_id is distinct from actor_membership_id then
      raise exception using errcode = 'PT403', message = 'case_not_assigned';
    end if;
    if support_case.status not in ('IN_REVIEW', 'NEEDS_INFO') then
      raise exception using errcode = 'PT409', message = 'case_not_messageable';
    end if;
  end if;

  if support_case.state_version <> p_expected_state_version then
    raise exception using errcode = 'PT409', message = 'stale_state_version';
  end if;

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    support_case.tenant_id,
    actor_user_id,
    actor_membership_id,
    case when p_internal then 'add_internal_note' else 'add_case_message' end,
    p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  insert into public.case_messages (
    id, tenant_id, case_id, author_membership_id, visibility, kind, body
  )
  values (
    created_message_id,
    support_case.tenant_id,
    support_case.id,
    actor_membership_id,
    (case when p_internal then 'INTERNAL' else 'CUSTOMER' end)::public.message_visibility,
    (case when p_internal then 'INTERNAL_NOTE' else 'MESSAGE' end)::public.case_message_kind,
    btrim(p_body)
  );

  perform private.append_audit_event(
    support_case.tenant_id,
    actor_user_id,
    actor_membership_id,
    (case when p_internal then 'STAFF' else 'CUSTOMER' end)::public.audit_audience,
    case when p_internal then 'INTERNAL_NOTE_ADDED' else 'CASE_MESSAGE_ADDED' end,
    'SUPPORT_CASE',
    support_case.id,
    case when p_internal then 'add_internal_note' else 'add_case_message' end,
    p_idempotency_key,
    support_case.status::text,
    support_case.status::text,
    support_case.state_version,
    jsonb_build_object(
      'actorRole', actor_role,
      'visibility', case when p_internal then 'INTERNAL' else 'CUSTOMER' end
    )
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'messageId', created_message_id,
    'status', support_case.status,
    'stateVersion', support_case.state_version,
    'visibility', case when p_internal then 'INTERNAL' else 'CUSTOMER' end
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

revoke all on function public.app_add_case_message(uuid, integer, text, boolean, uuid)
from public, anon;
grant execute on function public.app_add_case_message(uuid, integer, text, boolean, uuid)
to authenticated;
