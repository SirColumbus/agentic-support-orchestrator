-- Phase 2 corrective migration for revoked-session denial and command-contract alignment.
-- Linked requirements: NFR-001 through NFR-006, ACT-004 through ACT-011, ACT-024,
-- ACT-034 through ACT-035, C-07, SEC-003, SEC-006, SEC-018, and STM-007.
-- Forward plan: require a confirmed Auth identity backed by a live auth.sessions row at the
-- database boundary, remove administrator inheritance from case-audit reads, revoke sessions when
-- membership access is disabled, return provided-information cases to the unassigned submitted queue,
-- and align manual no-action resolution codes with the typed web contract.
-- Backward/mitigation plan: roll forward only. Restoring a disabled membership requires an explicit
-- future membership command; deleted sessions intentionally require a new sign-in.
-- Data/lock/downtime impact: function and policy replacement only. Membership disable deletes the
-- target identity's Auth sessions in the same short transaction; no table backfill is required.
-- RLS/grants/security effect: stale or revoked JWTs cannot use application RLS or command RPCs even
-- before JWT expiry. Public/anon execution remains revoked and security-definer search_path is fixed.
-- pg-boss/pgvector/refund/AI effect: none.
-- Verification: confirmed/unconfirmed identity tests, revoked-session API/RPC/RLS tests, administrator
-- audit denial, request/provide/reclaim flow, closure-code contract, and audit rollback injection.

create or replace function private.current_authenticated_identity()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from auth.users as auth_user
    join auth.sessions as auth_session
      on auth_session.user_id = auth_user.id
    where auth_user.id = auth.uid()
      and auth_user.email_confirmed_at is not null
      and auth_session.id = case
        when coalesce(auth.jwt() ->> 'session_id', '')
          ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        then (auth.jwt() ->> 'session_id')::uuid
        else null
      end
  );
$$;

create or replace function private.has_active_membership(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select private.current_authenticated_identity()
    and exists (
      select 1
      from public.tenant_memberships as membership
      join public.tenants as tenant on tenant.id = membership.tenant_id
      where membership.tenant_id = p_tenant_id
        and membership.user_id = auth.uid()
        and membership.status = 'ACTIVE'
        and tenant.status = 'ACTIVE'
    );
$$;

create or replace function private.has_active_role(
  p_tenant_id uuid,
  p_role public.membership_role,
  p_require_aal2 boolean default false
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select private.current_authenticated_identity()
    and (not p_require_aal2 or private.current_aal2())
    and exists (
      select 1
      from public.tenant_memberships as membership
      join public.tenants as tenant on tenant.id = membership.tenant_id
      where membership.tenant_id = p_tenant_id
        and membership.user_id = auth.uid()
        and membership.role = p_role
        and membership.status = 'ACTIVE'
        and tenant.status = 'ACTIVE'
    );
$$;

create or replace function private.can_read_case_audit(
  p_tenant_id uuid,
  p_resource_id uuid,
  p_audience public.audit_audience
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select
    (
      p_audience = 'CUSTOMER'
      and private.is_case_customer(p_tenant_id, p_resource_id, auth.uid())
      and private.has_active_role(p_tenant_id, 'customer', false)
    )
    or private.has_active_role(p_tenant_id, 'agent', true);
$$;

create or replace function private.require_authenticated_user()
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  actor_user_id uuid := auth.uid();
begin
  if actor_user_id is null or not private.current_authenticated_identity() then
    raise exception using errcode = 'PT401', message = 'authentication_required';
  end if;
  return actor_user_id;
end;
$$;

create or replace function public.app_current_session_active()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select private.current_authenticated_identity();
$$;

drop policy profiles_select_self_or_tenant_admin on public.profiles;
create policy profiles_select_self_or_tenant_admin
on public.profiles
for select
to authenticated
using (
  (user_id = auth.uid() and private.current_authenticated_identity())
  or private.can_admin_view_profile(user_id)
);

drop policy memberships_select_self_or_tenant_admin on public.tenant_memberships;
create policy memberships_select_self_or_tenant_admin
on public.tenant_memberships
for select
to authenticated
using (
  (user_id = auth.uid() and private.current_authenticated_identity())
  or private.has_active_role(tenant_id, 'administrator', true)
);

create or replace function public.app_provide_case_information(
  p_case_id uuid,
  p_expected_state_version integer,
  p_response_text text,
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
  open_request_id uuid;
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  response jsonb;
begin
  if char_length(btrim(p_response_text)) not between 1 and 4000 then
    raise exception using errcode = 'PT422', message = 'invalid_information_response';
  end if;

  select * into support_case from public.support_cases where id = p_case_id for update;
  if support_case.id is null or support_case.customer_user_id <> actor_user_id then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  actor_membership_id := private.require_case_role(support_case.tenant_id, 'customer', false);

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    support_case.tenant_id, actor_user_id, actor_membership_id,
    'provide_case_information', p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  if support_case.status <> 'NEEDS_INFO' then
    raise exception using errcode = 'PT409', message = 'case_not_waiting_for_information';
  end if;
  if support_case.state_version <> p_expected_state_version then
    raise exception using errcode = 'PT409', message = 'stale_state_version';
  end if;

  select request.id into open_request_id
  from public.information_requests as request
  where request.tenant_id = support_case.tenant_id
    and request.case_id = support_case.id
    and request.status = 'OPEN'
  for update;

  if open_request_id is null then
    raise exception using errcode = 'PT409', message = 'information_request_missing';
  end if;

  insert into public.case_messages (
    tenant_id, case_id, author_membership_id, visibility, kind, body
  )
  values (
    support_case.tenant_id,
    support_case.id,
    actor_membership_id,
    'CUSTOMER',
    'INFORMATION_RESPONSE',
    btrim(p_response_text)
  );

  update public.information_requests
  set status = 'PROVIDED', provided_at = clock_timestamp()
  where id = open_request_id;

  update public.support_cases
  set status = 'SUBMITTED',
      assigned_membership_id = null,
      state_version = state_version + 1,
      updated_at = clock_timestamp()
  where id = p_case_id
  returning * into support_case;

  perform private.append_audit_event(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'CUSTOMER',
    'CASE_INFORMATION_PROVIDED', 'SUPPORT_CASE', support_case.id,
    'provide_case_information', p_idempotency_key, 'NEEDS_INFO', 'SUBMITTED',
    support_case.state_version, jsonb_build_object('informationRequestId', open_request_id)
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'informationRequestId', open_request_id,
    'status', support_case.status,
    'stateVersion', support_case.state_version
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

create or replace function public.app_close_case_without_action(
  p_case_id uuid,
  p_expected_state_version integer,
  p_resolution_code text,
  p_resolution_summary text,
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
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  response jsonb;
begin
  if p_resolution_code not in ('ANSWERED', 'DUPLICATE_CASE', 'NO_ACTION_REQUIRED')
     or char_length(btrim(p_resolution_summary)) not between 3 and 1000
  then
    raise exception using errcode = 'PT422', message = 'invalid_resolution';
  end if;

  select * into support_case from public.support_cases where id = p_case_id for update;
  if support_case.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  actor_membership_id := private.require_case_role(support_case.tenant_id, 'agent', true);
  if support_case.assigned_membership_id is distinct from actor_membership_id then
    raise exception using errcode = 'PT403', message = 'case_not_assigned';
  end if;

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    support_case.tenant_id, actor_user_id, actor_membership_id,
    'close_case_without_action', p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  if support_case.status <> 'IN_REVIEW' then
    raise exception using errcode = 'PT409', message = 'case_not_reviewable';
  end if;
  if support_case.state_version <> p_expected_state_version then
    raise exception using errcode = 'PT409', message = 'stale_state_version';
  end if;

  update public.support_cases
  set status = 'RESOLVED',
      resolution_code = p_resolution_code,
      resolution_summary = btrim(p_resolution_summary),
      state_version = state_version + 1,
      resolved_at = clock_timestamp(),
      updated_at = clock_timestamp()
  where id = p_case_id
  returning * into support_case;

  perform private.append_audit_event(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'CUSTOMER',
    'CASE_RESOLVED_WITHOUT_ACTION', 'SUPPORT_CASE', support_case.id,
    'close_case_without_action', p_idempotency_key, 'IN_REVIEW', 'RESOLVED',
    support_case.state_version, jsonb_build_object('resolutionCode', p_resolution_code)
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'status', support_case.status,
    'stateVersion', support_case.state_version,
    'resolutionCode', support_case.resolution_code
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

create or replace function public.app_disable_membership(
  p_membership_id uuid,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  actor_user_id uuid := private.require_authenticated_user();
  target_membership public.tenant_memberships%rowtype;
  actor_membership_id uuid;
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  response jsonb;
begin
  select * into target_membership
  from public.tenant_memberships
  where id = p_membership_id
  for update;
  if target_membership.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  actor_membership_id := private.require_case_role(
    target_membership.tenant_id, 'administrator', true
  );

  if target_membership.user_id = actor_user_id then
    raise exception using errcode = 'PT403', message = 'self_disable_forbidden';
  end if;
  if target_membership.role in ('approver', 'administrator') then
    raise exception using errcode = 'PT422', message = 'two_administrator_confirmation_required';
  end if;

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    target_membership.tenant_id, actor_user_id, actor_membership_id,
    'disable_membership', p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  if target_membership.status = 'INACTIVE' then
    raise exception using errcode = 'PT409', message = 'membership_already_inactive';
  end if;

  update public.tenant_memberships
  set status = 'INACTIVE',
      disabled_at = clock_timestamp(),
      disabled_by_membership_id = actor_membership_id,
      updated_at = clock_timestamp()
  where id = target_membership.id;

  if target_membership.role = 'customer' then
    update public.customer_accounts
    set is_active = false, updated_at = clock_timestamp()
    where tenant_id = target_membership.tenant_id
      and user_id = target_membership.user_id;
  end if;

  delete from auth.sessions where user_id = target_membership.user_id;

  perform private.append_audit_event(
    target_membership.tenant_id, actor_user_id, actor_membership_id, 'ADMIN',
    'MEMBERSHIP_DISABLED', 'TENANT_MEMBERSHIP', target_membership.id,
    'disable_membership', p_idempotency_key, target_membership.status::text, 'INACTIVE', null,
    jsonb_build_object('role', target_membership.role)
  );

  response := jsonb_build_object(
    'membershipId', target_membership.id,
    'status', 'INACTIVE',
    'role', target_membership.role,
    'userId', target_membership.user_id
  );
  perform private.complete_command(command_id, target_membership.id, response);
  return response;
end;
$$;

revoke all on function private.current_authenticated_identity() from public, anon, authenticated;
revoke all on function public.app_current_session_active() from public, anon;
grant execute on function private.current_authenticated_identity() to authenticated;
grant execute on function public.app_current_session_active() to authenticated;

revoke all on function public.app_provide_case_information(uuid, integer, text, uuid)
from public, anon;
grant execute on function public.app_provide_case_information(uuid, integer, text, uuid)
to authenticated;

revoke all on function public.app_close_case_without_action(uuid, integer, text, text, uuid)
from public, anon;
grant execute on function public.app_close_case_without_action(uuid, integer, text, text, uuid)
to authenticated;

revoke all on function public.app_disable_membership(uuid, uuid) from public, anon;
grant execute on function public.app_disable_membership(uuid, uuid) to authenticated;
