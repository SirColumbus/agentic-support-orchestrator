-- Phase 2 invitation retry lookup for stable external-command orchestration.
-- Linked requirements: NFR-001, NFR-004, NFR-006, ACT-034, SEC-018, and STM-007.
-- Forward plan: let an authenticated AAL2 tenant administrator retrieve only their own completed
-- membership-invite command response before the application contacts the Auth admin API again.
-- Backward/mitigation plan: roll forward only; removing this function would reintroduce duplicate
-- external invite attempts on otherwise safe client retries.
-- Data/lock/downtime impact: one stable function, no table changes or backfill.
-- RLS/grants/security effect: the fixed command name, current actor, tenant, active administrator
-- membership, and AAL2 checks prevent command-ledger enumeration. Public and anon remain revoked.
-- pg-boss/pgvector/refund/AI effect: none.
-- Verification: repeat an invitation with one idempotency key and assert that the stored response is
-- returned without a second Auth invitation or duplicate audit event.

create or replace function public.app_membership_invite_result(
  p_tenant_slug text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  current_actor_user_id uuid := private.require_authenticated_user();
  current_tenant_id uuid;
  stored_response jsonb;
begin
  select tenant.id
  into current_tenant_id
  from public.tenants as tenant
  where tenant.slug = p_tenant_slug
    and tenant.status = 'ACTIVE';

  if current_tenant_id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;

  perform private.require_case_role(current_tenant_id, 'administrator', true);

  select command.response
  into stored_response
  from public.command_keys as command
  where command.tenant_id = current_tenant_id
    and command.actor_user_id = current_actor_user_id
    and command.command_name = 'record_membership_invite'
    and command.idempotency_key = p_idempotency_key
    and command.completed_at is not null;

  return stored_response;
end;
$$;

revoke all on function public.app_membership_invite_result(text, uuid) from public, anon;
grant execute on function public.app_membership_invite_result(text, uuid) to authenticated;
