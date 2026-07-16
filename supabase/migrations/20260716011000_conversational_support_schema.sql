-- Conversational support, advisory-agent, refund-approval, and controlled-action records.
-- Linked requirements: ADR-003, ADR-005, ADR-006, ADR-009 through ADR-014, FR-001,
-- FR-002, FR-006 through FR-009, FR-012, FR-015, NFR-002 through NFR-007, and NFR-009.
-- Forward plan: add tenant-owned conversation/run/recommendation records, explicit refund
-- proposals and approvals, a controlled-action execution record, fixture-only transaction
-- context, two pre-created pg-boss queues, and the least-privilege worker database role.
-- Backward/mitigation plan: additive pre-production migration. Once conversations or approval
-- history exist, roll forward and preserve audit/financial history. Restore is acceptable only
-- before data is accepted.
-- Data/lock/downtime impact: short constraint replacement on the empty/pre-production case table;
-- new empty tables and indexes; no backfill.
-- RLS/grants/security effect: all user-facing tables use forced RLS, customer ownership, tenant
-- roles, and no direct mutation grants. Fixture transaction rows are not exposed to users.
-- pg-boss effect: schema version 37 is required; queues are created by migration, never runtime.
-- Verification: empty/upgrade migration, generated types, Northstar/Harbor RLS, direct-write
-- denial, worker-role grants, fixture-label checks, SOD, atomic job creation, and audit rollback.

create type public.conversation_status as enum (
  'OPEN',
  'WAITING_FOR_AGENT',
  'WAITING_FOR_CUSTOMER',
  'WAITING_FOR_STAFF',
  'RESOLVED',
  'UNAVAILABLE'
);
create type public.conversation_message_role as enum ('CUSTOMER', 'AGENT', 'PROGRESS');
create type public.support_progress_code as enum (
  'UNDERSTANDING_REQUEST',
  'CHECKING_ORDER',
  'REVIEWING_POLICY',
  'PREPARING_APPROVAL',
  'WAITING_FOR_SPECIALIST',
  'REQUEST_APPROVED',
  'COMPLETING_ACTION',
  'ACTION_COMPLETED',
  'AGENT_UNAVAILABLE'
);
create type public.agent_run_status as enum (
  'QUEUED',
  'PROCESSING',
  'FAILED_RETRYABLE',
  'FAILED_FINAL',
  'COMPLETED'
);
create type public.agent_provider_mode as enum ('UNAVAILABLE', 'FIXTURE', 'ANTHROPIC');
create type public.agent_next_step as enum (
  'ANSWER',
  'REQUEST_CLARIFICATION',
  'REQUEST_REFERENCE',
  'ESCALATE_HUMAN',
  'REVIEW_REFUND'
);
create type public.recommendation_uncertainty as enum ('LOW', 'MEDIUM', 'HIGH');
create type public.refund_proposal_status as enum (
  'PENDING_APPROVAL',
  'QUEUED',
  'PROCESSING',
  'SUCCEEDED',
  'REJECTED',
  'FAILED_FINAL'
);
create type public.approval_decision as enum ('APPROVE', 'REJECT');
create type public.controlled_action_status as enum (
  'QUEUED',
  'PROCESSING',
  'SUCCEEDED',
  'FAILED_FINAL'
);

alter table public.support_cases
drop constraint support_cases_workflow_phase_check;

alter table public.support_cases
drop constraint support_cases_phase_state_check;

alter table public.support_cases
drop constraint support_cases_state_dates_check;

alter table public.support_cases
add constraint support_cases_state_dates_check check (
  (status = 'DRAFT' and submitted_at is null and resolved_at is null and cancelled_at is null)
  or (
    status in (
      'SUBMITTED',
      'NEEDS_INFO',
      'IN_REVIEW',
      'PENDING_APPROVAL',
      'ESCALATED',
      'ACTION_IN_PROGRESS'
    )
    and submitted_at is not null
    and resolved_at is null
    and cancelled_at is null
  )
  or (status = 'RESOLVED' and resolved_at is not null and cancelled_at is null)
  or (status = 'CANCELLED' and cancelled_at is not null and resolved_at is null)
);

alter table public.support_cases
drop constraint support_cases_ai_condition_check;

alter table public.support_cases
add constraint support_cases_ai_condition_check check (
  ai_condition in ('AI_DISABLED', 'FIXTURE_AGENT', 'AI_ASSISTED', 'PROVIDER_UNAVAILABLE')
);

create table public.support_conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  customer_account_id uuid not null,
  customer_user_id uuid not null references auth.users (id) on delete restrict,
  case_id uuid,
  status public.conversation_status not null default 'OPEN',
  intent public.reported_case_category,
  intent_confidence public.recommendation_uncertainty,
  entity_kind text check (entity_kind is null or entity_kind in ('ORDER', 'TRANSACTION', 'ACCOUNT')),
  entity_reference text check (
    entity_reference is null or char_length(entity_reference) between 1 and 100
  ),
  escalation_reason text check (
    escalation_reason is null
    or escalation_reason in (
      'CUSTOMER_REQUESTED_HUMAN',
      'LOW_CONFIDENCE',
      'MISSING_EVIDENCE',
      'POLICY_REVIEW_REQUIRED',
      'CONSEQUENTIAL_ACTION',
      'WORKFLOW_FAILURE'
    )
  ),
  provider_mode public.agent_provider_mode not null default 'UNAVAILABLE',
  state_version integer not null default 1 check (state_version > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  last_message_at timestamptz not null default clock_timestamp(),
  constraint support_conversations_tenant_id_id_key unique (tenant_id, id),
  constraint support_conversations_tenant_case_key unique (tenant_id, case_id),
  constraint support_conversations_customer_account_fk
    foreign key (tenant_id, customer_account_id)
    references public.customer_accounts (tenant_id, id)
    on delete restrict,
  constraint support_conversations_customer_tenant_fk
    foreign key (tenant_id, customer_user_id)
    references public.customer_accounts (tenant_id, user_id)
    on delete restrict,
  constraint support_conversations_case_fk
    foreign key (tenant_id, case_id)
    references public.support_cases (tenant_id, id)
    on delete restrict
);

create table public.conversation_messages (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  conversation_id uuid not null,
  sequence_number integer not null check (sequence_number > 0),
  role public.conversation_message_role not null,
  body text not null check (char_length(body) between 1 and 4000),
  progress_code public.support_progress_code,
  source_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  constraint conversation_messages_tenant_id_id_key unique (tenant_id, id),
  constraint conversation_messages_sequence_key unique (
    tenant_id,
    conversation_id,
    sequence_number
  ),
  constraint conversation_messages_conversation_fk
    foreign key (tenant_id, conversation_id)
    references public.support_conversations (tenant_id, id)
    on delete restrict,
  constraint conversation_messages_role_progress_check check (
    (role = 'PROGRESS' and progress_code is not null)
    or (role <> 'PROGRESS' and progress_code is null)
  )
);

create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  conversation_id uuid not null,
  triggering_message_id uuid not null,
  status public.agent_run_status not null default 'QUEUED',
  provider_mode public.agent_provider_mode not null default 'UNAVAILABLE',
  model_id text check (model_id is null or char_length(model_id) between 1 and 160),
  prompt_version text not null default 'support-agent-v1' check (
    prompt_version = 'support-agent-v1'
  ),
  attempt_count integer not null default 0 check (attempt_count between 0 and 3),
  error_code text check (error_code is null or error_code ~ '^[A-Z0-9_]{3,80}$'),
  created_at timestamptz not null default clock_timestamp(),
  started_at timestamptz,
  completed_at timestamptz,
  constraint agent_runs_tenant_id_id_key unique (tenant_id, id),
  constraint agent_runs_triggering_message_key unique (tenant_id, triggering_message_id),
  constraint agent_runs_conversation_fk
    foreign key (tenant_id, conversation_id)
    references public.support_conversations (tenant_id, id)
    on delete restrict,
  constraint agent_runs_triggering_message_fk
    foreign key (tenant_id, triggering_message_id)
    references public.conversation_messages (tenant_id, id)
    on delete restrict,
  constraint agent_runs_dates_check check (
    (status = 'QUEUED' and started_at is null and completed_at is null)
    or (status in ('PROCESSING', 'FAILED_RETRYABLE') and started_at is not null and completed_at is null)
    or (status in ('FAILED_FINAL', 'COMPLETED') and completed_at is not null)
  )
);

create table public.agent_recommendations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  conversation_id uuid not null,
  run_id uuid not null,
  intent public.reported_case_category not null,
  intent_confidence public.recommendation_uncertainty not null,
  summary text not null check (char_length(summary) between 10 and 1000),
  suggested_next_step public.agent_next_step not null,
  uncertainty public.recommendation_uncertainty not null,
  safe_rationale text not null check (char_length(safe_rationale) between 3 and 500),
  entity_kind text check (entity_kind is null or entity_kind in ('ORDER', 'TRANSACTION', 'ACCOUNT')),
  entity_reference text check (
    entity_reference is null or char_length(entity_reference) between 1 and 100
  ),
  requires_case boolean not null,
  requires_human boolean not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint agent_recommendations_tenant_id_id_key unique (tenant_id, id),
  constraint agent_recommendations_run_key unique (tenant_id, run_id),
  constraint agent_recommendations_conversation_fk
    foreign key (tenant_id, conversation_id)
    references public.support_conversations (tenant_id, id)
    on delete restrict,
  constraint agent_recommendations_run_fk
    foreign key (tenant_id, run_id)
    references public.agent_runs (tenant_id, id)
    on delete restrict
);

create table public.commerce_transaction_fixtures (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  customer_account_id uuid not null,
  reference_code text not null check (char_length(reference_code) between 3 and 100),
  status text not null check (status in ('CAPTURED', 'VOID', 'REFUNDED')),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  captured_amount_minor integer not null check (captured_amount_minor > 0),
  refundable_balance_minor integer not null check (
    refundable_balance_minor >= 0 and refundable_balance_minor <= captured_amount_minor
  ),
  captured_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint commerce_transaction_fixtures_tenant_id_id_key unique (tenant_id, id),
  constraint commerce_transaction_fixtures_reference_key unique (
    tenant_id,
    customer_account_id,
    reference_code
  ),
  constraint commerce_transaction_fixtures_customer_account_fk
    foreign key (tenant_id, customer_account_id)
    references public.customer_accounts (tenant_id, id)
    on delete restrict
);

create table public.refund_proposals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  case_id uuid not null,
  conversation_id uuid not null,
  created_by_membership_id uuid not null,
  transaction_fixture_id uuid not null,
  transaction_reference text not null check (char_length(transaction_reference) between 3 and 100),
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  reason_code text not null check (
    reason_code in (
      'DUPLICATE_CHARGE',
      'NOT_RECEIVED',
      'DEFECTIVE_NOT_AS_DESCRIBED',
      'SERVICE_NOT_DELIVERED',
      'CANCELLED_BEFORE_FULFILLMENT',
      'COURTESY',
      'OTHER'
    )
  ),
  policy_version text not null default 'POLICY-DEFAULT-1' check (
    policy_version = 'POLICY-DEFAULT-1'
  ),
  provider_mode public.agent_provider_mode not null check (provider_mode = 'FIXTURE'),
  status public.refund_proposal_status not null default 'PENDING_APPROVAL',
  idempotency_key uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  completed_at timestamptz,
  constraint refund_proposals_tenant_id_id_key unique (tenant_id, id),
  constraint refund_proposals_case_current_key unique (tenant_id, case_id),
  constraint refund_proposals_idempotency_key unique (tenant_id, idempotency_key),
  constraint refund_proposals_case_fk
    foreign key (tenant_id, case_id)
    references public.support_cases (tenant_id, id)
    on delete restrict,
  constraint refund_proposals_conversation_fk
    foreign key (tenant_id, conversation_id)
    references public.support_conversations (tenant_id, id)
    on delete restrict,
  constraint refund_proposals_creator_fk
    foreign key (tenant_id, created_by_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict,
  constraint refund_proposals_transaction_fixture_fk
    foreign key (tenant_id, transaction_fixture_id)
    references public.commerce_transaction_fixtures (tenant_id, id)
    on delete restrict,
  constraint refund_proposals_dates_check check (
    (status = 'PENDING_APPROVAL' and decided_at is null and completed_at is null)
    or (status in ('QUEUED', 'PROCESSING') and decided_at is not null and completed_at is null)
    or (status in ('SUCCEEDED', 'REJECTED', 'FAILED_FINAL') and completed_at is not null)
  )
);

create table public.approval_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  proposal_id uuid not null,
  approver_user_id uuid not null references auth.users (id) on delete restrict,
  approver_membership_id uuid not null,
  decision public.approval_decision not null,
  rationale text not null check (char_length(rationale) between 3 and 1000),
  created_at timestamptz not null default clock_timestamp(),
  constraint approval_events_tenant_id_id_key unique (tenant_id, id),
  constraint approval_events_one_decision_key unique (tenant_id, proposal_id),
  constraint approval_events_proposal_fk
    foreign key (tenant_id, proposal_id)
    references public.refund_proposals (tenant_id, id)
    on delete restrict,
  constraint approval_events_membership_fk
    foreign key (tenant_id, approver_membership_id)
    references public.tenant_memberships (tenant_id, id)
    on delete restrict
);

create table public.controlled_action_executions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  proposal_id uuid not null,
  status public.controlled_action_status not null default 'QUEUED',
  provider_mode public.agent_provider_mode not null check (provider_mode = 'FIXTURE'),
  idempotency_key uuid not null,
  attempt_count integer not null default 0 check (attempt_count between 0 and 6),
  result_reference text check (
    result_reference is null or char_length(result_reference) between 3 and 160
  ),
  created_at timestamptz not null default clock_timestamp(),
  started_at timestamptz,
  completed_at timestamptz,
  constraint controlled_action_executions_tenant_id_id_key unique (tenant_id, id),
  constraint controlled_action_executions_proposal_key unique (tenant_id, proposal_id),
  constraint controlled_action_executions_idempotency_key unique (tenant_id, idempotency_key),
  constraint controlled_action_executions_proposal_fk
    foreign key (tenant_id, proposal_id)
    references public.refund_proposals (tenant_id, id)
    on delete restrict,
  constraint controlled_action_executions_dates_check check (
    (status = 'QUEUED' and started_at is null and completed_at is null)
    or (status = 'PROCESSING' and started_at is not null and completed_at is null)
    or (status in ('SUCCEEDED', 'FAILED_FINAL') and completed_at is not null)
  )
);

create index support_conversations_customer_idx
on public.support_conversations (tenant_id, customer_user_id, updated_at desc);

create index support_conversations_case_idx
on public.support_conversations (tenant_id, case_id)
where case_id is not null;

create index conversation_messages_timeline_idx
on public.conversation_messages (tenant_id, conversation_id, sequence_number);

create index agent_runs_queue_idx
on public.agent_runs (status, created_at)
where status in ('QUEUED', 'FAILED_RETRYABLE');

create index refund_proposals_review_idx
on public.refund_proposals (tenant_id, status, created_at)
where status = 'PENDING_APPROVAL';

create or replace function private.can_read_conversation(
  p_tenant_id uuid,
  p_conversation_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from public.support_conversations as conversation
    where conversation.tenant_id = p_tenant_id
      and conversation.id = p_conversation_id
      and (
        (
          conversation.customer_user_id = auth.uid()
          and private.has_active_role(p_tenant_id, 'customer', false)
        )
        or private.has_active_role(p_tenant_id, 'agent', true)
        or (
          private.has_active_role(p_tenant_id, 'approver', true)
          and exists (
            select 1
            from public.refund_proposals as proposal
            where proposal.tenant_id = conversation.tenant_id
              and proposal.conversation_id = conversation.id
              and proposal.status = 'PENDING_APPROVAL'
          )
        )
      )
  );
$$;

create or replace function private.can_read_agent_work(
  p_tenant_id uuid,
  p_conversation_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select private.has_active_role(p_tenant_id, 'agent', true)
    or (
      private.has_active_role(p_tenant_id, 'approver', true)
      and exists (
        select 1
        from public.refund_proposals as proposal
        where proposal.tenant_id = p_tenant_id
          and proposal.conversation_id = p_conversation_id
          and proposal.status = 'PENDING_APPROVAL'
      )
    );
$$;

create or replace function private.can_read_pending_approval_case(
  p_tenant_id uuid,
  p_case_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog
as $$
  select private.has_active_role(p_tenant_id, 'approver', true)
    and exists (
      select 1
      from public.refund_proposals as proposal
      where proposal.tenant_id = p_tenant_id
        and proposal.case_id = p_case_id
        and proposal.status = 'PENDING_APPROVAL'
    );
$$;

alter table public.support_conversations enable row level security;
alter table public.support_conversations force row level security;
alter table public.conversation_messages enable row level security;
alter table public.conversation_messages force row level security;
alter table public.agent_runs enable row level security;
alter table public.agent_runs force row level security;
alter table public.agent_recommendations enable row level security;
alter table public.agent_recommendations force row level security;
alter table public.commerce_transaction_fixtures enable row level security;
alter table public.commerce_transaction_fixtures force row level security;
alter table public.refund_proposals enable row level security;
alter table public.refund_proposals force row level security;
alter table public.approval_events enable row level security;
alter table public.approval_events force row level security;
alter table public.controlled_action_executions enable row level security;
alter table public.controlled_action_executions force row level security;

drop policy support_cases_select_owner_or_agent on public.support_cases;
create policy support_cases_select_owner_agent_or_pending_approver
on public.support_cases
for select
to authenticated
using (
  (customer_user_id = auth.uid() and private.has_active_role(tenant_id, 'customer', false))
  or private.has_active_role(tenant_id, 'agent', true)
  or private.can_read_pending_approval_case(tenant_id, id)
);

create policy support_conversations_select_permitted
on public.support_conversations
for select
to authenticated
using (private.can_read_conversation(tenant_id, id));

create policy conversation_messages_select_permitted
on public.conversation_messages
for select
to authenticated
using (private.can_read_conversation(tenant_id, conversation_id));

create policy agent_runs_select_staff
on public.agent_runs
for select
to authenticated
using (private.can_read_agent_work(tenant_id, conversation_id));

create policy agent_recommendations_select_staff
on public.agent_recommendations
for select
to authenticated
using (private.can_read_agent_work(tenant_id, conversation_id));

create policy refund_proposals_select_permitted
on public.refund_proposals
for select
to authenticated
using (
  private.has_active_role(tenant_id, 'agent', true)
  or private.has_active_role(tenant_id, 'approver', true)
  or exists (
    select 1
    from public.support_cases as support_case
    where support_case.tenant_id = refund_proposals.tenant_id
      and support_case.id = refund_proposals.case_id
      and support_case.customer_user_id = auth.uid()
      and private.has_active_role(refund_proposals.tenant_id, 'customer', false)
  )
);

create policy approval_events_select_staff
on public.approval_events
for select
to authenticated
using (
  private.has_active_role(tenant_id, 'agent', true)
  or private.has_active_role(tenant_id, 'approver', true)
);

create policy controlled_action_executions_select_permitted
on public.controlled_action_executions
for select
to authenticated
using (
  private.has_active_role(tenant_id, 'agent', true)
  or private.has_active_role(tenant_id, 'approver', true)
  or exists (
    select 1
    from public.refund_proposals as proposal
    join public.support_cases as support_case
      on support_case.tenant_id = proposal.tenant_id
     and support_case.id = proposal.case_id
    where proposal.tenant_id = controlled_action_executions.tenant_id
      and proposal.id = controlled_action_executions.proposal_id
      and support_case.customer_user_id = auth.uid()
      and private.has_active_role(controlled_action_executions.tenant_id, 'customer', false)
  )
);

revoke all on public.support_conversations from public, anon, authenticated;
revoke all on public.conversation_messages from public, anon, authenticated;
revoke all on public.agent_runs from public, anon, authenticated;
revoke all on public.agent_recommendations from public, anon, authenticated;
revoke all on public.commerce_transaction_fixtures from public, anon, authenticated;
revoke all on public.refund_proposals from public, anon, authenticated;
revoke all on public.approval_events from public, anon, authenticated;
revoke all on public.controlled_action_executions from public, anon, authenticated;

grant select on public.support_conversations to authenticated;
grant select on public.conversation_messages to authenticated;
grant select on public.agent_runs to authenticated;
grant select on public.agent_recommendations to authenticated;
grant select on public.refund_proposals to authenticated;
grant select on public.approval_events to authenticated;
grant select on public.controlled_action_executions to authenticated;

revoke all on function private.can_read_conversation(uuid, uuid)
from public, anon, authenticated;
revoke all on function private.can_read_agent_work(uuid, uuid)
from public, anon, authenticated;
revoke all on function private.can_read_pending_approval_case(uuid, uuid)
from public, anon, authenticated;
grant execute on function private.can_read_conversation(uuid, uuid) to authenticated;
grant execute on function private.can_read_agent_work(uuid, uuid) to authenticated;
grant execute on function private.can_read_pending_approval_case(uuid, uuid) to authenticated;

select pgboss.create_queue(
  'support-agent',
  jsonb_build_object(
    'policy', 'short',
    'retryLimit', 2,
    'retryDelay', 10,
    'retryBackoff', true,
    'retryDelayMax', 60,
    'expireInSeconds', 30,
    'retentionSeconds', 1209600,
    'deleteAfterSeconds', 604800,
    'partition', false
  )
);

select pgboss.create_queue(
  'controlled-action',
  jsonb_build_object(
    'policy', 'short',
    'retryLimit', 5,
    'retryDelay', 60,
    'retryBackoff', true,
    'retryDelayMax', 43200,
    'expireInSeconds', 60,
    'retentionSeconds', 220752000,
    'deleteAfterSeconds', 220752000,
    'partition', false
  )
);

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'aso_worker') then
    create role aso_worker nologin noinherit nobypassrls;
  end if;
end;
$$;

-- The deployment/local database login may assume the no-login least-privilege runtime role.
-- Worker connections force SET ROLE aso_worker at session startup.
grant aso_worker to postgres;

grant usage on schema public, private, pgboss to aso_worker;
grant select, insert, update, delete on all tables in schema pgboss to aso_worker;
grant usage, select on all sequences in schema pgboss to aso_worker;
grant execute on all functions in schema pgboss to aso_worker;
