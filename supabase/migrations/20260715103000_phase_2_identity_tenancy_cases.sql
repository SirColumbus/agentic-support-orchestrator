-- Phase 2 identity, tenancy, case, RLS, and audit foundation.
-- Linked requirements: ADR-003, ADR-005, ADR-012, ADR-014, ADR-017,
-- FR-001, FR-002, FR-009, FR-015, NFR-001 through NFR-006, NFR-009, and NFR-015.
-- Forward plan: add only the workflow-neutral identity, tenant, case, message, information-request,
-- idempotency, rate-limit, and audit records required by Phase 2. Refund/action/AI/job tables are absent.
-- Expected schema effect: public user-data tables are tenant-keyed, composite-linked, RLS enabled and
-- forced, and ordinary authenticated users receive read-only table grants. Named RPCs added by the next
-- migration own every mutation.
-- Backward/mitigation plan: this is an additive pre-production migration. If rollout fails before data is
-- accepted, restore the pre-migration database. Once data exists, roll forward; do not drop audit history.
-- Data/lock/downtime impact: empty Phase 2 tables only; short catalog locks and no backfill.
-- RLS/grants/security effect: deny by default for anon; database membership is authoritative; staff case
-- reads require an active agent membership and AAL2; administrator does not inherit case access.
-- pg-boss/pgvector effect: none. AI, LangGraph, pg-boss, refund, and provider behavior remain disabled.
-- Verification: empty/prior-release migration, schema lint, generated types, RLS matrix, composite-FK
-- attacks, audit immutability, named-command tests, and Northstar/Harbor isolation.

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;

create type public.tenant_status as enum ('ACTIVE', 'SUSPENDED');
create type public.membership_role as enum ('customer', 'agent', 'approver', 'administrator');
create type public.membership_status as enum ('INVITED', 'ACTIVE', 'INACTIVE');
create type public.case_workflow_type as enum ('UNCLASSIFIED', 'REFUND');
create type public.reported_case_category as enum (
  'REFUND_REQUEST',
  'BILLING_CLARIFICATION',
  'DELIVERY_OR_ORDER_ISSUE',
  'ACCOUNT_ACCESS_OR_SECURITY',
  'BUG_REPORT',
  'FEATURE_REQUEST',
  'OTHER'
);
create type public.case_status as enum (
  'DRAFT',
  'SUBMITTED',
  'NEEDS_INFO',
  'IN_REVIEW',
  'PENDING_APPROVAL',
  'ESCALATED',
  'ACTION_IN_PROGRESS',
  'RESOLVED',
  'CANCELLED'
);
create type public.message_visibility as enum ('CUSTOMER', 'INTERNAL');
create type public.case_message_kind as enum (
  'MESSAGE',
  'INTERNAL_NOTE',
  'INFORMATION_REQUEST',
  'INFORMATION_RESPONSE',
  'SYSTEM_STATUS'
);
create type public.information_request_status as enum ('OPEN', 'PROVIDED', 'CANCELLED');
create type public.audit_audience as enum ('CUSTOMER', 'STAFF', 'ADMIN');

create sequence public.support_case_number_sequence;
revoke all on sequence public.support_case_number_sequence from public, anon, authenticated;

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug = lower(slug) and slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 2 and 120),
  case_prefix text not null unique check (case_prefix ~ '^[A-Z0-9]{2,6}$'),
  timezone text not null check (char_length(timezone) between 1 and 64),
  status public.tenant_status not null default 'ACTIVE',
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 120),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table public.tenant_memberships (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  user_id uuid not null references auth.users (id) on delete restrict,
  role public.membership_role not null,
  status public.membership_status not null default 'INVITED',
  invited_by_membership_id uuid,
  invited_at timestamptz not null default clock_timestamp(),
  activated_at timestamptz,
  disabled_at timestamptz,
  disabled_by_membership_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint tenant_memberships_tenant_id_id_key unique (tenant_id, id),
  constraint tenant_memberships_tenant_user_role_key unique (tenant_id, user_id, role),
  constraint tenant_memberships_inviter_fk
    foreign key (tenant_id, invited_by_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict,
  constraint tenant_memberships_disabler_fk
    foreign key (tenant_id, disabled_by_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict,
  constraint tenant_memberships_status_dates_check check (
    (status = 'INVITED' and activated_at is null and disabled_at is null)
    or (status = 'ACTIVE' and activated_at is not null and disabled_at is null)
    or (status = 'INACTIVE' and disabled_at is not null)
  )
);

create table public.customer_accounts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  user_id uuid not null references auth.users (id) on delete restrict,
  display_name text not null check (char_length(display_name) between 1 and 120),
  reference_code text not null check (char_length(reference_code) between 3 and 40),
  is_active boolean not null default true,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint customer_accounts_tenant_id_id_key unique (tenant_id, id),
  constraint customer_accounts_tenant_user_key unique (tenant_id, user_id),
  constraint customer_accounts_tenant_reference_key unique (tenant_id, reference_code)
);

create table public.support_cases (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  case_number text not null,
  customer_account_id uuid not null,
  customer_user_id uuid not null references auth.users (id) on delete restrict,
  created_by_membership_id uuid not null,
  assigned_membership_id uuid,
  workflow_type public.case_workflow_type not null default 'UNCLASSIFIED',
  reported_category public.reported_case_category not null,
  status public.case_status not null default 'DRAFT',
  subject text not null check (char_length(subject) between 3 and 160),
  description text not null check (char_length(description) between 10 and 5000),
  order_reference text check (order_reference is null or char_length(order_reference) between 1 and 100),
  ai_condition text not null default 'AI_DISABLED' check (ai_condition = 'AI_DISABLED'),
  state_version integer not null default 1 check (state_version > 0),
  resolution_code text check (resolution_code is null or char_length(resolution_code) between 2 and 80),
  resolution_summary text check (
    resolution_summary is null or char_length(resolution_summary) between 3 and 1000
  ),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  submitted_at timestamptz,
  resolved_at timestamptz,
  cancelled_at timestamptz,
  constraint support_cases_tenant_id_id_key unique (tenant_id, id),
  constraint support_cases_tenant_number_key unique (tenant_id, case_number),
  constraint support_cases_customer_account_fk
    foreign key (tenant_id, customer_account_id)
    references public.customer_accounts (tenant_id, id)
    on delete restrict,
  constraint support_cases_creator_fk
    foreign key (tenant_id, created_by_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict,
  constraint support_cases_assignee_fk
    foreign key (tenant_id, assigned_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict,
  constraint support_cases_customer_tenant_fk
    foreign key (tenant_id, customer_user_id)
    references public.customer_accounts (tenant_id, user_id)
    on delete restrict,
  constraint support_cases_workflow_phase_check check (workflow_type = 'UNCLASSIFIED'),
  constraint support_cases_state_dates_check check (
    (status = 'DRAFT' and submitted_at is null and resolved_at is null and cancelled_at is null)
    or (status in ('SUBMITTED', 'NEEDS_INFO', 'IN_REVIEW') and submitted_at is not null and resolved_at is null and cancelled_at is null)
    or (status = 'RESOLVED' and resolved_at is not null and cancelled_at is null)
    or (status = 'CANCELLED' and cancelled_at is not null and resolved_at is null)
  ),
  constraint support_cases_phase_state_check check (
    status not in ('PENDING_APPROVAL', 'ACTION_IN_PROGRESS')
  )
);

create table public.case_messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  case_id uuid not null,
  author_membership_id uuid not null,
  visibility public.message_visibility not null,
  kind public.case_message_kind not null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default clock_timestamp(),
  constraint case_messages_tenant_id_id_key unique (tenant_id, id),
  constraint case_messages_case_fk
    foreign key (tenant_id, case_id)
    references public.support_cases (tenant_id, id)
    on delete restrict,
  constraint case_messages_author_fk
    foreign key (tenant_id, author_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict,
  constraint case_messages_visibility_kind_check check (
    (visibility = 'INTERNAL' and kind = 'INTERNAL_NOTE')
    or (visibility = 'CUSTOMER' and kind <> 'INTERNAL_NOTE')
  )
);

create table public.information_requests (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  case_id uuid not null,
  requested_by_membership_id uuid not null,
  request_text text not null check (char_length(request_text) between 3 and 1000),
  status public.information_request_status not null default 'OPEN',
  requested_at timestamptz not null default clock_timestamp(),
  due_at timestamptz not null,
  provided_at timestamptz,
  cancelled_at timestamptz,
  constraint information_requests_tenant_id_id_key unique (tenant_id, id),
  constraint information_requests_case_fk
    foreign key (tenant_id, case_id)
    references public.support_cases (tenant_id, id)
    on delete restrict,
  constraint information_requests_requester_fk
    foreign key (tenant_id, requested_by_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict,
  constraint information_requests_status_dates_check check (
    (status = 'OPEN' and provided_at is null and cancelled_at is null)
    or (status = 'PROVIDED' and provided_at is not null and cancelled_at is null)
    or (status = 'CANCELLED' and cancelled_at is not null)
  )
);

create unique index information_requests_one_open_per_case
on public.information_requests (tenant_id, case_id)
where status = 'OPEN';

create table public.audit_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  actor_user_id uuid references auth.users (id) on delete restrict,
  actor_membership_id uuid,
  audience public.audit_audience not null,
  event_type text not null check (event_type ~ '^[A-Z0-9_]{3,80}$'),
  resource_type text not null check (resource_type ~ '^[A-Z0-9_]{3,40}$'),
  resource_id uuid not null,
  command_name text not null check (command_name ~ '^[a-z0-9_]{3,80}$'),
  idempotency_key uuid,
  from_state text,
  to_state text,
  state_version integer check (state_version is null or state_version > 0),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  occurred_at timestamptz not null default clock_timestamp(),
  constraint audit_events_actor_membership_fk
    foreign key (tenant_id, actor_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict
);

create table public.command_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  actor_user_id uuid not null references auth.users (id) on delete restrict,
  actor_membership_id uuid not null,
  command_name text not null check (command_name ~ '^[a-z0-9_]{3,80}$'),
  idempotency_key uuid not null,
  resource_id uuid,
  response jsonb,
  created_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  constraint command_keys_actor_membership_fk
    foreign key (tenant_id, actor_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict,
  constraint command_keys_tenant_actor_command_key unique (
    tenant_id,
    actor_user_id,
    command_name,
    idempotency_key
  )
);

create table public.rate_limit_records (
  tenant_id uuid not null references public.tenants (id) on delete cascade,
  principal_key text not null check (char_length(principal_key) between 1 and 120),
  action_name text not null check (action_name ~ '^[a-z0-9_.]{3,80}$'),
  window_start timestamptz not null,
  request_count integer not null check (request_count > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (tenant_id, principal_key, action_name, window_start)
);

create index tenant_memberships_user_active_idx
on public.tenant_memberships (user_id, tenant_id, role)
where status = 'ACTIVE';

create index customer_accounts_user_idx
on public.customer_accounts (user_id, tenant_id)
where is_active;

create index support_cases_customer_list_idx
on public.support_cases (tenant_id, customer_user_id, updated_at desc);

create index support_cases_operations_inbox_idx
on public.support_cases (tenant_id, status, reported_category, updated_at desc);

create index case_messages_timeline_idx
on public.case_messages (tenant_id, case_id, created_at, id);

create index audit_events_resource_timeline_idx
on public.audit_events (tenant_id, resource_type, resource_id, occurred_at, id);

create or replace function private.current_aal2()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

create or replace function private.has_active_membership(p_tenant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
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
  select
    (not p_require_aal2 or private.current_aal2())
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

create or replace function private.is_case_customer(
  p_tenant_id uuid,
  p_case_id uuid,
  p_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.support_cases as support_case
    where support_case.tenant_id = p_tenant_id
      and support_case.id = p_case_id
      and support_case.customer_user_id = p_user_id
  );
$$;

create or replace function private.can_admin_view_profile(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.tenant_memberships as target_membership
    where target_membership.user_id = p_user_id
      and private.has_active_role(target_membership.tenant_id, 'administrator', true)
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
    )
    or private.has_active_role(p_tenant_id, 'agent', true)
    or private.has_active_role(p_tenant_id, 'administrator', true);
$$;

create or replace function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  profile_name text;
begin
  profile_name := left(
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Support user'
    ),
    120
  );

  insert into public.profiles (user_id, display_name)
  values (new.id, profile_name)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function private.handle_new_auth_user();

create or replace function private.prevent_audit_event_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  raise exception using errcode = '42501', message = 'audit_events_are_append_only';
end;
$$;

create trigger audit_events_append_only
before update or delete on public.audit_events
for each row execute function private.prevent_audit_event_mutation();

alter table public.tenants enable row level security;
alter table public.tenants force row level security;
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.tenant_memberships enable row level security;
alter table public.tenant_memberships force row level security;
alter table public.customer_accounts enable row level security;
alter table public.customer_accounts force row level security;
alter table public.support_cases enable row level security;
alter table public.support_cases force row level security;
alter table public.case_messages enable row level security;
alter table public.case_messages force row level security;
alter table public.information_requests enable row level security;
alter table public.information_requests force row level security;
alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;
alter table public.command_keys enable row level security;
alter table public.command_keys force row level security;
alter table public.rate_limit_records enable row level security;
alter table public.rate_limit_records force row level security;

create policy tenants_select_active_members
on public.tenants
for select
to authenticated
using (private.has_active_membership(id));

create policy profiles_select_self_or_tenant_admin
on public.profiles
for select
to authenticated
using (user_id = auth.uid() or private.can_admin_view_profile(user_id));

create policy memberships_select_self_or_tenant_admin
on public.tenant_memberships
for select
to authenticated
using (
  user_id = auth.uid()
  or private.has_active_role(tenant_id, 'administrator', true)
);

create policy customer_accounts_select_owner_or_agent
on public.customer_accounts
for select
to authenticated
using (
  (user_id = auth.uid() and private.has_active_role(tenant_id, 'customer', false))
  or private.has_active_role(tenant_id, 'agent', true)
);

create policy support_cases_select_owner_or_agent
on public.support_cases
for select
to authenticated
using (
  (customer_user_id = auth.uid() and private.has_active_role(tenant_id, 'customer', false))
  or private.has_active_role(tenant_id, 'agent', true)
);

create policy case_messages_select_customer_safe_or_agent
on public.case_messages
for select
to authenticated
using (
  (
    visibility = 'CUSTOMER'
    and private.is_case_customer(tenant_id, case_id, auth.uid())
    and private.has_active_role(tenant_id, 'customer', false)
  )
  or private.has_active_role(tenant_id, 'agent', true)
);

create policy information_requests_select_owner_or_agent
on public.information_requests
for select
to authenticated
using (
  (
    private.is_case_customer(tenant_id, case_id, auth.uid())
    and private.has_active_role(tenant_id, 'customer', false)
  )
  or private.has_active_role(tenant_id, 'agent', true)
);

create policy audit_events_select_permitted_timeline
on public.audit_events
for select
to authenticated
using (
  resource_type = 'SUPPORT_CASE'
  and private.can_read_case_audit(tenant_id, resource_id, audience)
);

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all sequences in schema public from public, anon, authenticated;

grant select on public.tenants to authenticated;
grant select on public.profiles to authenticated;
grant select on public.tenant_memberships to authenticated;
grant select on public.customer_accounts to authenticated;
grant select on public.support_cases to authenticated;
grant select on public.case_messages to authenticated;
grant select on public.information_requests to authenticated;
grant select on public.audit_events to authenticated;

revoke all on function private.current_aal2() from public, anon, authenticated;
revoke all on function private.has_active_membership(uuid) from public, anon, authenticated;
revoke all on function private.has_active_role(uuid, public.membership_role, boolean) from public, anon, authenticated;
revoke all on function private.is_case_customer(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function private.can_admin_view_profile(uuid) from public, anon, authenticated;
revoke all on function private.can_read_case_audit(uuid, uuid, public.audit_audience) from public, anon, authenticated;
revoke all on function private.handle_new_auth_user() from public, anon, authenticated;
revoke all on function private.prevent_audit_event_mutation() from public, anon, authenticated;

grant usage on schema private to authenticated;
grant execute on function private.current_aal2() to authenticated;
grant execute on function private.has_active_membership(uuid) to authenticated;
grant execute on function private.has_active_role(uuid, public.membership_role, boolean) to authenticated;
grant execute on function private.is_case_customer(uuid, uuid, uuid) to authenticated;
grant execute on function private.can_admin_view_profile(uuid) to authenticated;
grant execute on function private.can_read_case_audit(uuid, uuid, public.audit_audience) to authenticated;
