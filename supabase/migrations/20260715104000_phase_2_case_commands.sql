-- Phase 2 named case and membership commands.
-- Linked requirements: ACT-003 through ACT-011, ACT-024, ACT-034 through ACT-036,
-- C-01 through C-09, C-12, NFR-002 through NFR-006, and NFR-015.
-- Forward plan: expose narrowly granted security-definer RPCs for the Phase 2 manual case path.
-- Every mutation derives the actor from auth.uid(), derives tenant/role from active database membership,
-- enforces optimistic state_version and command idempotency, and appends audit evidence atomically.
-- Backward/mitigation plan: additive functions only. Roll forward to correct behavior after deployment;
-- do not remove command or audit history once used.
-- Data/lock/downtime impact: no backfill; functions take row locks only on the command resource and
-- rate-limit bucket. Concurrent stale commands fail without mutation.
-- RLS/grants/security effect: authenticated receives execute only on named public RPCs. Public/anon and
-- direct table mutations remain revoked. Every security-definer function uses an explicit safe search_path.
-- pg-boss/pgvector/refund/AI effect: none. Case submission records AI_DISABLED and creates no fake job.
-- Verification: role matrix, wrong-tenant/owner denial, AAL2 staff enforcement, stale state, duplicate key,
-- claim concurrency, message visibility, audit rollback/immutability, and rate-limit tests.

create or replace function private.claim_command(
  p_tenant_id uuid,
  p_actor_user_id uuid,
  p_actor_membership_id uuid,
  p_command_name text,
  p_idempotency_key uuid
)
returns table (command_id uuid, existing_response jsonb, is_new boolean)
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  inserted_id uuid;
  prior_response jsonb;
begin
  insert into public.command_keys (
    tenant_id,
    actor_user_id,
    actor_membership_id,
    command_name,
    idempotency_key
  )
  values (
    p_tenant_id,
    p_actor_user_id,
    p_actor_membership_id,
    p_command_name,
    p_idempotency_key
  )
  on conflict (tenant_id, actor_user_id, command_name, idempotency_key) do nothing
  returning id into inserted_id;

  if inserted_id is not null then
    return query select inserted_id, null::jsonb, true;
    return;
  end if;

  select stored.response
  into prior_response
  from public.command_keys as stored
  where stored.tenant_id = p_tenant_id
    and stored.actor_user_id = p_actor_user_id
    and stored.command_name = p_command_name
    and stored.idempotency_key = p_idempotency_key;

  if prior_response is null then
    raise exception using errcode = 'PT409', message = 'command_in_progress';
  end if;

  return query select null::uuid, prior_response, false;
end;
$$;

create or replace function private.complete_command(
  p_command_id uuid,
  p_resource_id uuid,
  p_response jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  update public.command_keys
  set resource_id = p_resource_id,
      response = p_response,
      completed_at = clock_timestamp()
  where id = p_command_id;

  if not found then
    raise exception using errcode = 'PT500', message = 'command_completion_failed';
  end if;
end;
$$;

create or replace function private.append_audit_event(
  p_tenant_id uuid,
  p_actor_user_id uuid,
  p_actor_membership_id uuid,
  p_audience public.audit_audience,
  p_event_type text,
  p_resource_type text,
  p_resource_id uuid,
  p_command_name text,
  p_idempotency_key uuid,
  p_from_state text,
  p_to_state text,
  p_state_version integer,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
begin
  insert into public.audit_events (
    tenant_id,
    actor_user_id,
    actor_membership_id,
    audience,
    event_type,
    resource_type,
    resource_id,
    command_name,
    idempotency_key,
    from_state,
    to_state,
    state_version,
    metadata
  )
  values (
    p_tenant_id,
    p_actor_user_id,
    p_actor_membership_id,
    p_audience,
    p_event_type,
    p_resource_type,
    p_resource_id,
    p_command_name,
    p_idempotency_key,
    p_from_state,
    p_to_state,
    p_state_version,
    p_metadata
  );
end;
$$;

create or replace function private.consume_rate_limit(
  p_tenant_id uuid,
  p_principal_key text,
  p_action_name text,
  p_limit integer,
  p_window interval
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  current_window timestamptz;
  new_count integer;
begin
  current_window := date_bin(p_window, clock_timestamp(), timestamptz '2000-01-01 00:00:00+00');

  insert into public.rate_limit_records (
    tenant_id,
    principal_key,
    action_name,
    window_start,
    request_count
  )
  values (p_tenant_id, p_principal_key, p_action_name, current_window, 1)
  on conflict (tenant_id, principal_key, action_name, window_start)
  do update
    set request_count = public.rate_limit_records.request_count + 1,
        updated_at = clock_timestamp()
    where public.rate_limit_records.request_count < p_limit
  returning request_count into new_count;

  if new_count is null then
    raise exception using errcode = 'PT429', message = 'rate_limit_exceeded';
  end if;
end;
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
  if actor_user_id is null then
    raise exception using errcode = 'PT401', message = 'authentication_required';
  end if;
  return actor_user_id;
end;
$$;

create or replace function private.require_case_role(
  p_tenant_id uuid,
  p_role public.membership_role,
  p_require_aal2 boolean
)
returns uuid
language plpgsql
stable
security definer
set search_path = pg_catalog
as $$
declare
  membership_id uuid;
begin
  select membership.id
  into membership_id
  from public.tenant_memberships as membership
  join public.tenants as tenant on tenant.id = membership.tenant_id
  where membership.tenant_id = p_tenant_id
    and membership.user_id = auth.uid()
    and membership.role = p_role
    and membership.status = 'ACTIVE'
    and tenant.status = 'ACTIVE';

  if membership_id is null then
    if private.has_active_membership(p_tenant_id) then
      raise exception using errcode = 'PT403', message = 'permission_denied';
    end if;
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;

  if p_require_aal2 and not private.current_aal2() then
    raise exception using errcode = 'PT403', message = 'mfa_required';
  end if;

  return membership_id;
end;
$$;

create or replace function public.app_create_case(
  p_tenant_slug text,
  p_reported_category public.reported_case_category,
  p_subject text,
  p_description text,
  p_order_reference text,
  p_submit boolean,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  actor_user_id uuid := private.require_authenticated_user();
  actor_membership_id uuid;
  customer_account_id uuid;
  tenant_id uuid;
  tenant_prefix text;
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  created_case_id uuid := gen_random_uuid();
  created_case_number text;
  initial_status public.case_status := case when p_submit then 'SUBMITTED' else 'DRAFT' end;
  response jsonb;
begin
  if char_length(btrim(p_subject)) not between 3 and 160
     or char_length(btrim(p_description)) not between 10 and 5000
     or (p_order_reference is not null and char_length(btrim(p_order_reference)) not between 1 and 100)
  then
    raise exception using errcode = 'PT422', message = 'invalid_case_input';
  end if;

  select tenant.id, tenant.case_prefix, membership.id, account.id
  into tenant_id, tenant_prefix, actor_membership_id, customer_account_id
  from public.tenants as tenant
  join public.tenant_memberships as membership
    on membership.tenant_id = tenant.id
   and membership.user_id = actor_user_id
   and membership.role = 'customer'
   and membership.status = 'ACTIVE'
  join public.customer_accounts as account
    on account.tenant_id = tenant.id
   and account.user_id = actor_user_id
   and account.is_active
  where tenant.slug = p_tenant_slug
    and tenant.status = 'ACTIVE';

  if tenant_id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    tenant_id,
    actor_user_id,
    actor_membership_id,
    'create_case',
    p_idempotency_key
  ) as claimed;

  if not is_new then
    return existing_response;
  end if;

  perform private.consume_rate_limit(
    tenant_id,
    actor_user_id::text,
    'case.create.principal',
    5,
    interval '1 minute'
  );
  perform private.consume_rate_limit(
    tenant_id,
    'tenant',
    'case.create.tenant',
    100,
    interval '1 minute'
  );

  if p_submit then
    perform private.consume_rate_limit(
      tenant_id,
      actor_user_id::text,
      'case.submit.principal',
      10,
      interval '1 hour'
    );
    perform private.consume_rate_limit(
      tenant_id,
      'tenant',
      'case.submit.tenant',
      200,
      interval '1 hour'
    );
  end if;

  created_case_number := tenant_prefix || '-' || lpad(
    nextval('public.support_case_number_sequence')::text,
    7,
    '0'
  );

  insert into public.support_cases (
    id,
    tenant_id,
    case_number,
    customer_account_id,
    customer_user_id,
    created_by_membership_id,
    workflow_type,
    reported_category,
    status,
    subject,
    description,
    order_reference,
    submitted_at
  )
  values (
    created_case_id,
    tenant_id,
    created_case_number,
    customer_account_id,
    actor_user_id,
    actor_membership_id,
    'UNCLASSIFIED',
    p_reported_category,
    initial_status,
    btrim(p_subject),
    btrim(p_description),
    nullif(btrim(p_order_reference), ''),
    case when p_submit then clock_timestamp() else null end
  );

  perform private.append_audit_event(
    tenant_id,
    actor_user_id,
    actor_membership_id,
    'CUSTOMER',
    case when p_submit then 'CASE_CREATED_AND_SUBMITTED' else 'CASE_DRAFT_CREATED' end,
    'SUPPORT_CASE',
    created_case_id,
    'create_case',
    p_idempotency_key,
    null,
    initial_status::text,
    1,
    jsonb_build_object(
      'reportedCategory', p_reported_category,
      'workflowType', 'UNCLASSIFIED',
      'aiCondition', 'AI_DISABLED'
    )
  );

  response := jsonb_build_object(
    'caseId', created_case_id,
    'caseNumber', created_case_number,
    'status', initial_status,
    'stateVersion', 1,
    'workflowType', 'UNCLASSIFIED',
    'aiCondition', 'AI_DISABLED'
  );
  perform private.complete_command(command_id, created_case_id, response);
  return response;
end;
$$;

create or replace function public.app_edit_case_draft(
  p_case_id uuid,
  p_expected_state_version integer,
  p_subject text,
  p_description text,
  p_order_reference text,
  p_reported_category public.reported_case_category,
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
  if char_length(btrim(p_subject)) not between 3 and 160
     or char_length(btrim(p_description)) not between 10 and 5000
     or (p_order_reference is not null and char_length(btrim(p_order_reference)) not between 1 and 100)
  then
    raise exception using errcode = 'PT422', message = 'invalid_case_input';
  end if;

  select * into support_case
  from public.support_cases
  where id = p_case_id
  for update;

  if support_case.id is null or support_case.customer_user_id <> actor_user_id then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  actor_membership_id := private.require_case_role(support_case.tenant_id, 'customer', false);

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    support_case.tenant_id,
    actor_user_id,
    actor_membership_id,
    'edit_case_draft',
    p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  if support_case.status <> 'DRAFT' then
    raise exception using errcode = 'PT409', message = 'case_not_editable';
  end if;
  if support_case.state_version <> p_expected_state_version then
    raise exception using errcode = 'PT409', message = 'stale_state_version';
  end if;

  update public.support_cases
  set subject = btrim(p_subject),
      description = btrim(p_description),
      order_reference = nullif(btrim(p_order_reference), ''),
      reported_category = p_reported_category,
      state_version = state_version + 1,
      updated_at = clock_timestamp()
  where id = p_case_id
  returning * into support_case;

  perform private.append_audit_event(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'CUSTOMER',
    'CASE_DRAFT_EDITED', 'SUPPORT_CASE', support_case.id, 'edit_case_draft',
    p_idempotency_key, 'DRAFT', 'DRAFT', support_case.state_version,
    jsonb_build_object('reportedCategory', support_case.reported_category)
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'caseNumber', support_case.case_number,
    'status', support_case.status,
    'stateVersion', support_case.state_version
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

create or replace function public.app_submit_case(
  p_case_id uuid,
  p_expected_state_version integer,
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
  select * into support_case from public.support_cases where id = p_case_id for update;
  if support_case.id is null or support_case.customer_user_id <> actor_user_id then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  actor_membership_id := private.require_case_role(support_case.tenant_id, 'customer', false);

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'submit_case', p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  if support_case.status <> 'DRAFT' then
    raise exception using errcode = 'PT409', message = 'case_not_submittable';
  end if;
  if support_case.state_version <> p_expected_state_version then
    raise exception using errcode = 'PT409', message = 'stale_state_version';
  end if;

  perform private.consume_rate_limit(
    support_case.tenant_id, actor_user_id::text, 'case.submit.principal', 10, interval '1 hour'
  );
  perform private.consume_rate_limit(
    support_case.tenant_id, 'tenant', 'case.submit.tenant', 200, interval '1 hour'
  );

  update public.support_cases
  set status = 'SUBMITTED',
      state_version = state_version + 1,
      submitted_at = clock_timestamp(),
      updated_at = clock_timestamp()
  where id = p_case_id
  returning * into support_case;

  perform private.append_audit_event(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'CUSTOMER',
    'CASE_SUBMITTED', 'SUPPORT_CASE', support_case.id, 'submit_case', p_idempotency_key,
    'DRAFT', 'SUBMITTED', support_case.state_version,
    jsonb_build_object('aiCondition', 'AI_DISABLED', 'workflowType', 'UNCLASSIFIED')
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'caseNumber', support_case.case_number,
    'status', support_case.status,
    'stateVersion', support_case.state_version,
    'aiCondition', 'AI_DISABLED'
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

create or replace function public.app_cancel_case(
  p_case_id uuid,
  p_expected_state_version integer,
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
  previous_state text;
begin
  select * into support_case from public.support_cases where id = p_case_id for update;
  if support_case.id is null or support_case.customer_user_id <> actor_user_id then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  actor_membership_id := private.require_case_role(support_case.tenant_id, 'customer', false);

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'cancel_case', p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  if support_case.status not in ('DRAFT', 'SUBMITTED') or support_case.assigned_membership_id is not null then
    raise exception using errcode = 'PT409', message = 'case_not_cancellable';
  end if;
  if support_case.state_version <> p_expected_state_version then
    raise exception using errcode = 'PT409', message = 'stale_state_version';
  end if;
  previous_state := support_case.status::text;

  update public.support_cases
  set status = 'CANCELLED',
      state_version = state_version + 1,
      cancelled_at = clock_timestamp(),
      updated_at = clock_timestamp()
  where id = p_case_id
  returning * into support_case;

  perform private.append_audit_event(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'CUSTOMER',
    'CASE_CANCELLED', 'SUPPORT_CASE', support_case.id, 'cancel_case', p_idempotency_key,
    previous_state, 'CANCELLED', support_case.state_version, '{}'::jsonb
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'caseNumber', support_case.case_number,
    'status', support_case.status,
    'stateVersion', support_case.state_version
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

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
    support_case.tenant_id, actor_user_id, actor_membership_id,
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
    case when p_internal then 'INTERNAL' else 'CUSTOMER' end,
    case when p_internal then 'INTERNAL_NOTE' else 'MESSAGE' end,
    btrim(p_body)
  );

  perform private.append_audit_event(
    support_case.tenant_id, actor_user_id, actor_membership_id,
    case when p_internal then 'STAFF' else 'CUSTOMER' end,
    case when p_internal then 'INTERNAL_NOTE_ADDED' else 'CASE_MESSAGE_ADDED' end,
    'SUPPORT_CASE', support_case.id,
    case when p_internal then 'add_internal_note' else 'add_case_message' end,
    p_idempotency_key, support_case.status::text, support_case.status::text,
    support_case.state_version,
    jsonb_build_object('actorRole', actor_role, 'visibility', case when p_internal then 'INTERNAL' else 'CUSTOMER' end)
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

create or replace function public.app_claim_case(
  p_case_id uuid,
  p_expected_state_version integer,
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
  select * into support_case from public.support_cases where id = p_case_id for update;
  if support_case.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  actor_membership_id := private.require_case_role(support_case.tenant_id, 'agent', true);

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'claim_case', p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  if support_case.status <> 'SUBMITTED' or support_case.assigned_membership_id is not null then
    raise exception using errcode = 'PT409', message = 'case_not_claimable';
  end if;
  if support_case.state_version <> p_expected_state_version then
    raise exception using errcode = 'PT409', message = 'stale_state_version';
  end if;

  update public.support_cases
  set assigned_membership_id = actor_membership_id,
      status = 'IN_REVIEW',
      state_version = state_version + 1,
      updated_at = clock_timestamp()
  where id = p_case_id
  returning * into support_case;

  perform private.append_audit_event(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'CUSTOMER',
    'CASE_CLAIMED', 'SUPPORT_CASE', support_case.id, 'claim_case', p_idempotency_key,
    'SUBMITTED', 'IN_REVIEW', support_case.state_version, '{}'::jsonb
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'status', support_case.status,
    'stateVersion', support_case.state_version,
    'assignedMembershipId', actor_membership_id
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

create or replace function public.app_request_case_information(
  p_case_id uuid,
  p_expected_state_version integer,
  p_request_text text,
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
  request_id uuid := gen_random_uuid();
  response jsonb;
begin
  if char_length(btrim(p_request_text)) not between 3 and 1000 then
    raise exception using errcode = 'PT422', message = 'invalid_information_request';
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
    'request_case_information', p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  if support_case.status <> 'IN_REVIEW' then
    raise exception using errcode = 'PT409', message = 'case_not_reviewable';
  end if;
  if support_case.state_version <> p_expected_state_version then
    raise exception using errcode = 'PT409', message = 'stale_state_version';
  end if;

  insert into public.information_requests (
    id, tenant_id, case_id, requested_by_membership_id, request_text, due_at
  )
  values (
    request_id,
    support_case.tenant_id,
    support_case.id,
    actor_membership_id,
    btrim(p_request_text),
    clock_timestamp() + interval '7 days'
  );

  insert into public.case_messages (
    tenant_id, case_id, author_membership_id, visibility, kind, body
  )
  values (
    support_case.tenant_id,
    support_case.id,
    actor_membership_id,
    'CUSTOMER',
    'INFORMATION_REQUEST',
    btrim(p_request_text)
  );

  update public.support_cases
  set status = 'NEEDS_INFO',
      state_version = state_version + 1,
      updated_at = clock_timestamp()
  where id = p_case_id
  returning * into support_case;

  perform private.append_audit_event(
    support_case.tenant_id, actor_user_id, actor_membership_id, 'CUSTOMER',
    'CASE_INFORMATION_REQUESTED', 'SUPPORT_CASE', support_case.id,
    'request_case_information', p_idempotency_key, 'IN_REVIEW', 'NEEDS_INFO',
    support_case.state_version, jsonb_build_object('informationRequestId', request_id)
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'informationRequestId', request_id,
    'status', support_case.status,
    'stateVersion', support_case.state_version
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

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
  if p_resolution_code not in ('MANUAL_RESOLVED', 'NO_ACTION_REQUIRED', 'DUPLICATE_CASE')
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

create or replace function public.app_record_membership_invite(
  p_tenant_slug text,
  p_invited_user_id uuid,
  p_role public.membership_role,
  p_display_name text,
  p_customer_reference text,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  actor_user_id uuid := private.require_authenticated_user();
  tenant_id uuid;
  actor_membership_id uuid;
  invited_membership_id uuid := gen_random_uuid();
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  response jsonb;
begin
  select tenant.id into tenant_id
  from public.tenants as tenant
  where tenant.slug = p_tenant_slug and tenant.status = 'ACTIVE';
  if tenant_id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  actor_membership_id := private.require_case_role(tenant_id, 'administrator', true);

  if p_invited_user_id = actor_user_id then
    raise exception using errcode = 'PT403', message = 'self_role_change_forbidden';
  end if;
  if p_role in ('approver', 'administrator') then
    raise exception using errcode = 'PT422', message = 'two_administrator_confirmation_required';
  end if;
  if char_length(btrim(p_display_name)) not between 1 and 120 then
    raise exception using errcode = 'PT422', message = 'invalid_member_input';
  end if;
  if p_role = 'customer'
     and (p_customer_reference is null or char_length(btrim(p_customer_reference)) not between 3 and 40)
  then
    raise exception using errcode = 'PT422', message = 'customer_reference_required';
  end if;

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    tenant_id, actor_user_id, actor_membership_id, 'record_membership_invite', p_idempotency_key
  ) as claimed;
  if not is_new then return existing_response; end if;

  update public.profiles
  set display_name = btrim(p_display_name), updated_at = clock_timestamp()
  where user_id = p_invited_user_id;
  if not found then
    raise exception using errcode = 'PT422', message = 'invited_identity_missing';
  end if;

  insert into public.tenant_memberships (
    id, tenant_id, user_id, role, status, invited_by_membership_id
  )
  values (
    invited_membership_id, tenant_id, p_invited_user_id, p_role, 'INVITED', actor_membership_id
  );

  if p_role = 'customer' then
    insert into public.customer_accounts (
      tenant_id, user_id, display_name, reference_code
    )
    values (
      tenant_id, p_invited_user_id, btrim(p_display_name), btrim(p_customer_reference)
    );
  end if;

  perform private.append_audit_event(
    tenant_id, actor_user_id, actor_membership_id, 'ADMIN',
    'MEMBERSHIP_INVITED', 'TENANT_MEMBERSHIP', invited_membership_id,
    'record_membership_invite', p_idempotency_key, null, 'INVITED', null,
    jsonb_build_object('role', p_role)
  );

  response := jsonb_build_object(
    'membershipId', invited_membership_id,
    'status', 'INVITED',
    'role', p_role,
    'userId', p_invited_user_id
  );
  perform private.complete_command(command_id, invited_membership_id, response);
  return response;
exception
  when unique_violation then
    raise exception using errcode = 'PT409', message = 'membership_already_exists';
end;
$$;

create or replace function public.app_activate_own_invited_memberships(
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  actor_user_id uuid := private.require_authenticated_user();
  invited_membership public.tenant_memberships%rowtype;
  activated_ids uuid[] := '{}'::uuid[];
begin
  for invited_membership in
    select *
    from public.tenant_memberships
    where user_id = actor_user_id and status = 'INVITED'
    for update
  loop
    update public.tenant_memberships
    set status = 'ACTIVE', activated_at = clock_timestamp(), updated_at = clock_timestamp()
    where id = invited_membership.id;

    perform private.append_audit_event(
      invited_membership.tenant_id, actor_user_id, invited_membership.id, 'ADMIN',
      'MEMBERSHIP_INVITE_ACCEPTED', 'TENANT_MEMBERSHIP', invited_membership.id,
      'activate_own_invited_memberships', p_idempotency_key, 'INVITED', 'ACTIVE', null,
      jsonb_build_object('role', invited_membership.role)
    );
    activated_ids := array_append(activated_ids, invited_membership.id);
  end loop;

  if cardinality(activated_ids) = 0 then
    raise exception using errcode = 'PT409', message = 'no_pending_invitation';
  end if;

  return jsonb_build_object('activatedMembershipIds', to_jsonb(activated_ids));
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

revoke all on function private.claim_command(uuid, uuid, uuid, text, uuid) from public, anon, authenticated;
revoke all on function private.complete_command(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.append_audit_event(
  uuid, uuid, uuid, public.audit_audience, text, text, uuid, text, uuid, text, text, integer, jsonb
) from public, anon, authenticated;
revoke all on function private.consume_rate_limit(uuid, text, text, integer, interval) from public, anon, authenticated;
revoke all on function private.require_authenticated_user() from public, anon, authenticated;
revoke all on function private.require_case_role(uuid, public.membership_role, boolean) from public, anon, authenticated;

revoke all on function public.app_create_case(
  text, public.reported_case_category, text, text, text, boolean, uuid
) from public, anon;
revoke all on function public.app_edit_case_draft(
  uuid, integer, text, text, text, public.reported_case_category, uuid
) from public, anon;
revoke all on function public.app_submit_case(uuid, integer, uuid) from public, anon;
revoke all on function public.app_cancel_case(uuid, integer, uuid) from public, anon;
revoke all on function public.app_add_case_message(uuid, integer, text, boolean, uuid) from public, anon;
revoke all on function public.app_claim_case(uuid, integer, uuid) from public, anon;
revoke all on function public.app_request_case_information(uuid, integer, text, uuid) from public, anon;
revoke all on function public.app_provide_case_information(uuid, integer, text, uuid) from public, anon;
revoke all on function public.app_close_case_without_action(uuid, integer, text, text, uuid) from public, anon;
revoke all on function public.app_record_membership_invite(
  text, uuid, public.membership_role, text, text, uuid
) from public, anon;
revoke all on function public.app_activate_own_invited_memberships(uuid) from public, anon;
revoke all on function public.app_disable_membership(uuid, uuid) from public, anon;

grant execute on function public.app_create_case(
  text, public.reported_case_category, text, text, text, boolean, uuid
) to authenticated;
grant execute on function public.app_edit_case_draft(
  uuid, integer, text, text, text, public.reported_case_category, uuid
) to authenticated;
grant execute on function public.app_submit_case(uuid, integer, uuid) to authenticated;
grant execute on function public.app_cancel_case(uuid, integer, uuid) to authenticated;
grant execute on function public.app_add_case_message(uuid, integer, text, boolean, uuid) to authenticated;
grant execute on function public.app_claim_case(uuid, integer, uuid) to authenticated;
grant execute on function public.app_request_case_information(uuid, integer, text, uuid) to authenticated;
grant execute on function public.app_provide_case_information(uuid, integer, text, uuid) to authenticated;
grant execute on function public.app_close_case_without_action(uuid, integer, text, text, uuid) to authenticated;
grant execute on function public.app_record_membership_invite(
  text, uuid, public.membership_role, text, text, uuid
) to authenticated;
grant execute on function public.app_activate_own_invited_memberships(uuid) to authenticated;
grant execute on function public.app_disable_membership(uuid, uuid) to authenticated;
