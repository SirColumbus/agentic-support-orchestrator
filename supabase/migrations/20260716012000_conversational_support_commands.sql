-- Conversational support commands, advisory worker boundaries, and governed refund execution.
-- Linked requirements: ADR-003, ADR-005, ADR-006, ADR-009 through ADR-014, FR-001,
-- FR-002, FR-006 through FR-009, FR-012, FR-015, NFR-002 through NFR-007, and NFR-009.
-- Forward plan: customer messages atomically enqueue advisory work; schema-validated worker
-- results may answer, ask, or create a case but cannot approve or execute an action. Refunds
-- require an assigned agent proposal, a distinct AAL2 approver, and a worker-only execution.
-- Backward/mitigation plan: additive pre-production functions. Preserve case, audit, approval,
-- and execution history and roll forward after use.
-- Data/lock/downtime impact: short row locks on one conversation, case, proposal, or execution.
-- RLS/grants/security effect: authenticated users receive only narrow app RPCs; aso_worker
-- receives only worker RPCs plus pg-boss access granted by the preceding schema migration.
-- Verification: command idempotency, tenant/owner/AAL2/SOD denial, invalid model output rollback,
-- no action before approval, rejection without a job, and exactly-once fixture execution.

create or replace function private.enqueue_pgboss_job(
  p_queue_name text,
  p_job_id uuid,
  p_data jsonb,
  p_singleton_key text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog
as $$
#variable_conflict use_variable
declare
  inserted_job_id uuid;
begin
  insert into pgboss.job (
    id,
    name,
    data,
    priority,
    start_after,
    singleton_key,
    expire_seconds,
    deletion_seconds,
    keep_until,
    retry_limit,
    retry_delay,
    retry_backoff,
    retry_delay_max,
    policy,
    dead_letter,
    heartbeat_seconds
  )
  select
    p_job_id,
    queue.name,
    p_data,
    0,
    clock_timestamp(),
    p_singleton_key,
    queue.expire_seconds,
    queue.deletion_seconds,
    clock_timestamp() + queue.retention_seconds * interval '1 second',
    queue.retry_limit,
    queue.retry_delay,
    queue.retry_backoff,
    queue.retry_delay_max,
    queue.policy,
    queue.dead_letter,
    queue.heartbeat_seconds
  from pgboss.queue as queue
  where queue.name = p_queue_name
  on conflict do nothing
  returning id into inserted_job_id;

  if inserted_job_id is null then
    raise exception using errcode = 'PT500', message = 'job_enqueue_failed';
  end if;
end;
$$;

create or replace function public.app_prepare_refund_proposal(
  p_case_id uuid,
  p_expected_state_version integer,
  p_transaction_reference text,
  p_amount_minor integer,
  p_currency text,
  p_reason_code text,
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
  support_case public.support_cases%rowtype;
  conversation_id uuid;
  transaction_fixture public.commerce_transaction_fixtures%rowtype;
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  proposal_id uuid := gen_random_uuid();
  response jsonb;
begin
  if char_length(btrim(p_transaction_reference)) not between 3 and 100
     or p_amount_minor <= 0
     or btrim(p_currency) !~ '^[A-Z]{3}$'
     or p_reason_code not in (
       'DUPLICATE_CHARGE',
       'NOT_RECEIVED',
       'DEFECTIVE_NOT_AS_DESCRIBED',
       'SERVICE_NOT_DELIVERED',
       'CANCELLED_BEFORE_FULFILLMENT',
       'COURTESY',
       'OTHER'
     )
  then
    raise exception using errcode = 'PT422', message = 'invalid_refund_proposal';
  end if;

  select * into support_case
  from public.support_cases as stored
  where stored.id = p_case_id
  for update;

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
    support_case.tenant_id,
    actor_user_id,
    actor_membership_id,
    'prepare_refund_proposal',
    p_idempotency_key
  ) as claimed;
  if not is_new then
    return existing_response;
  end if;

  if support_case.workflow_type <> 'REFUND'
     or support_case.status <> 'IN_REVIEW'
  then
    raise exception using errcode = 'PT409', message = 'case_not_refund_reviewable';
  end if;
  if support_case.state_version <> p_expected_state_version then
    raise exception using errcode = 'PT409', message = 'stale_state_version';
  end if;

  select stored.id into conversation_id
  from public.support_conversations as stored
  where stored.tenant_id = support_case.tenant_id
    and stored.case_id = support_case.id;

  if conversation_id is null then
    raise exception using errcode = 'PT409', message = 'conversation_required';
  end if;

  select * into transaction_fixture
  from public.commerce_transaction_fixtures as fixture
  where fixture.tenant_id = support_case.tenant_id
    and fixture.customer_account_id = support_case.customer_account_id
    and fixture.reference_code = btrim(p_transaction_reference)
  for update;

  if transaction_fixture.id is null
     or transaction_fixture.status <> 'CAPTURED'
     or transaction_fixture.captured_at < clock_timestamp() - interval '30 days'
     or transaction_fixture.currency <> btrim(p_currency)
     or transaction_fixture.refundable_balance_minor < p_amount_minor
  then
    raise exception using errcode = 'PT422', message = 'transaction_not_refundable';
  end if;

  insert into public.refund_proposals (
    id,
    tenant_id,
    case_id,
    conversation_id,
    created_by_membership_id,
    transaction_fixture_id,
    transaction_reference,
    amount_minor,
    currency,
    reason_code,
    provider_mode,
    idempotency_key
  )
  values (
    proposal_id,
    support_case.tenant_id,
    support_case.id,
    conversation_id,
    actor_membership_id,
    transaction_fixture.id,
    transaction_fixture.reference_code,
    p_amount_minor,
    transaction_fixture.currency,
    p_reason_code,
    'FIXTURE',
    p_idempotency_key
  );

  update public.support_cases
  set status = 'PENDING_APPROVAL',
      state_version = state_version + 1,
      updated_at = clock_timestamp()
  where id = support_case.id
  returning * into support_case;

  update public.support_conversations
  set status = 'WAITING_FOR_STAFF',
      escalation_reason = 'CONSEQUENTIAL_ACTION',
      state_version = state_version + 1,
      updated_at = clock_timestamp()
  where id = conversation_id;

  perform private.append_conversation_message(
    support_case.tenant_id,
    conversation_id,
    'PROGRESS',
    'A refund proposal is waiting for independent approval',
    'PREPARING_APPROVAL',
    proposal_id
  );

  perform private.append_audit_event(
    support_case.tenant_id,
    actor_user_id,
    actor_membership_id,
    'STAFF',
    'REFUND_PROPOSAL_PREPARED',
    'SUPPORT_CASE',
    support_case.id,
    'prepare_refund_proposal',
    p_idempotency_key,
    'IN_REVIEW',
    'PENDING_APPROVAL',
    support_case.state_version,
    jsonb_build_object(
      'proposalId', proposal_id,
      'providerMode', 'FIXTURE',
      'policyVersion', 'POLICY-DEFAULT-1'
    )
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'proposalId', proposal_id,
    'status', support_case.status,
    'proposalStatus', 'PENDING_APPROVAL',
    'stateVersion', support_case.state_version
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

create or replace function public.app_decide_refund_proposal(
  p_proposal_id uuid,
  p_decision public.approval_decision,
  p_rationale text,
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
  proposal public.refund_proposals%rowtype;
  proposer_user_id uuid;
  support_case public.support_cases%rowtype;
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  execution_id uuid;
  response jsonb;
begin
  if char_length(btrim(p_rationale)) not between 3 and 1000 then
    raise exception using errcode = 'PT422', message = 'invalid_approval_rationale';
  end if;

  select * into proposal
  from public.refund_proposals as stored
  where stored.id = p_proposal_id
  for update;

  if proposal.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  actor_membership_id := private.require_case_role(proposal.tenant_id, 'approver', true);

  select membership.user_id into proposer_user_id
  from public.tenant_memberships as membership
  where membership.tenant_id = proposal.tenant_id
    and membership.id = proposal.created_by_membership_id;

  if proposer_user_id = actor_user_id then
    raise exception using errcode = 'PT403', message = 'separation_of_duties_required';
  end if;

  select claimed.command_id, claimed.existing_response, claimed.is_new
  into command_id, existing_response, is_new
  from private.claim_command(
    proposal.tenant_id,
    actor_user_id,
    actor_membership_id,
    'decide_refund_proposal',
    p_idempotency_key
  ) as claimed;
  if not is_new then
    return existing_response;
  end if;

  if proposal.status <> 'PENDING_APPROVAL' then
    raise exception using errcode = 'PT409', message = 'proposal_already_decided';
  end if;

  select * into support_case
  from public.support_cases as stored
  where stored.tenant_id = proposal.tenant_id
    and stored.id = proposal.case_id
  for update;

  if support_case.status <> 'PENDING_APPROVAL' then
    raise exception using errcode = 'PT409', message = 'case_not_pending_approval';
  end if;

  insert into public.approval_events (
    tenant_id,
    proposal_id,
    approver_user_id,
    approver_membership_id,
    decision,
    rationale
  )
  values (
    proposal.tenant_id,
    proposal.id,
    actor_user_id,
    actor_membership_id,
    p_decision,
    btrim(p_rationale)
  );

  if p_decision = 'REJECT' then
    update public.refund_proposals
    set status = 'REJECTED',
        decided_at = clock_timestamp(),
        completed_at = clock_timestamp()
    where id = proposal.id;

    update public.support_cases
    set status = 'RESOLVED',
        resolution_code = 'REFUND_REJECTED',
        resolution_summary = 'An independent approver rejected the refund proposal.',
        state_version = state_version + 1,
        resolved_at = clock_timestamp(),
        updated_at = clock_timestamp()
    where id = support_case.id
    returning * into support_case;

    update public.support_conversations
    set status = 'RESOLVED',
        state_version = state_version + 1,
        updated_at = clock_timestamp(),
        last_message_at = clock_timestamp()
    where id = proposal.conversation_id;

    perform private.append_conversation_message(
      proposal.tenant_id,
      proposal.conversation_id,
      'AGENT',
      'A specialist reviewed the refund proposal and could not approve it. Your case record has been updated.',
      null,
      proposal.id
    );
  else
    execution_id := gen_random_uuid();

    update public.refund_proposals
    set status = 'QUEUED',
        decided_at = clock_timestamp()
    where id = proposal.id;

    insert into public.controlled_action_executions (
      id,
      tenant_id,
      proposal_id,
      provider_mode,
      idempotency_key
    )
    values (
      execution_id,
      proposal.tenant_id,
      proposal.id,
      proposal.provider_mode,
      proposal.idempotency_key
    );

    update public.support_cases
    set status = 'ACTION_IN_PROGRESS',
        state_version = state_version + 1,
        updated_at = clock_timestamp()
    where id = support_case.id
    returning * into support_case;

    update public.support_conversations
    set status = 'WAITING_FOR_STAFF',
        state_version = state_version + 1,
        updated_at = clock_timestamp()
    where id = proposal.conversation_id;

    perform private.append_conversation_message(
      proposal.tenant_id,
      proposal.conversation_id,
      'PROGRESS',
      'The refund proposal was approved',
      'REQUEST_APPROVED',
      proposal.id
    );
    perform private.append_conversation_message(
      proposal.tenant_id,
      proposal.conversation_id,
      'PROGRESS',
      'Completing the approved action',
      'COMPLETING_ACTION',
      execution_id
    );

    perform private.enqueue_pgboss_job(
      'controlled-action',
      execution_id,
      jsonb_build_object('executionId', execution_id),
      proposal.id::text
    );
  end if;

  perform private.append_audit_event(
    proposal.tenant_id,
    actor_user_id,
    actor_membership_id,
    'STAFF',
    case when p_decision = 'APPROVE' then 'REFUND_PROPOSAL_APPROVED' else 'REFUND_PROPOSAL_REJECTED' end,
    'SUPPORT_CASE',
    support_case.id,
    'decide_refund_proposal',
    p_idempotency_key,
    'PENDING_APPROVAL',
    support_case.status::text,
    support_case.state_version,
    jsonb_build_object(
      'proposalId', proposal.id,
      'decision', p_decision,
      'executionId', execution_id
    )
  );

  response := jsonb_build_object(
    'caseId', support_case.id,
    'proposalId', proposal.id,
    'decision', p_decision,
    'caseStatus', support_case.status,
    'stateVersion', support_case.state_version,
    'executionId', execution_id
  );
  perform private.complete_command(command_id, support_case.id, response);
  return response;
end;
$$;

create or replace function private.append_conversation_message(
  p_tenant_id uuid,
  p_conversation_id uuid,
  p_role public.conversation_message_role,
  p_body text,
  p_progress_code public.support_progress_code,
  p_source_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  next_sequence integer;
  created_message_id uuid;
begin
  select coalesce(max(message.sequence_number), 0) + 1
  into next_sequence
  from public.conversation_messages as message
  where message.tenant_id = p_tenant_id
    and message.conversation_id = p_conversation_id;

  insert into public.conversation_messages (
    tenant_id,
    conversation_id,
    sequence_number,
    role,
    body,
    progress_code,
    source_id
  )
  values (
    p_tenant_id,
    p_conversation_id,
    next_sequence,
    p_role,
    p_body,
    p_progress_code,
    p_source_id
  )
  returning id into created_message_id;

  return created_message_id;
end;
$$;

create or replace function public.app_send_support_message(
  p_tenant_slug text,
  p_conversation_id uuid,
  p_start_new boolean,
  p_body text,
  p_topic public.reported_case_category,
  p_topic_provided boolean,
  p_idempotency_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
#variable_conflict use_variable
declare
  actor_user_id uuid := private.require_authenticated_user();
  actor_membership_id uuid;
  customer_account_id uuid;
  tenant_id uuid;
  command_id uuid;
  existing_response jsonb;
  is_new boolean;
  created_conversation_id uuid := p_conversation_id;
  created_message_id uuid;
  created_run_id uuid := gen_random_uuid();
  conversation public.support_conversations%rowtype;
  response jsonb;
begin
  if char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception using errcode = 'PT422', message = 'invalid_support_message';
  end if;

  select tenant.id, membership.id, account.id
  into tenant_id, actor_membership_id, customer_account_id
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
    'send_support_message',
    p_idempotency_key
  ) as claimed;

  if not is_new then
    return existing_response;
  end if;

  perform private.consume_rate_limit(
    tenant_id,
    actor_user_id::text,
    'support.message.principal',
    20,
    interval '1 minute'
  );
  perform private.consume_rate_limit(
    tenant_id,
    'tenant',
    'support.message.tenant',
    500,
    interval '1 minute'
  );

  if p_start_new then
    insert into public.support_conversations (
      id,
      tenant_id,
      customer_account_id,
      customer_user_id,
      status,
      intent
    )
    values (
      created_conversation_id,
      tenant_id,
      customer_account_id,
      actor_user_id,
      'WAITING_FOR_AGENT',
      case when p_topic_provided then p_topic else null end
    )
    returning * into conversation;
  else
    select * into conversation
    from public.support_conversations as stored
    where stored.id = p_conversation_id
      and stored.tenant_id = tenant_id
      and stored.customer_user_id = actor_user_id
    for update;

    if conversation.id is null then
      raise exception using errcode = 'PT404', message = 'resource_not_found';
    end if;
    if conversation.status = 'RESOLVED' then
      raise exception using errcode = 'PT409', message = 'conversation_closed';
    end if;
    if exists (
      select 1
      from public.agent_runs as pending_run
      where pending_run.tenant_id = tenant_id
        and pending_run.conversation_id = conversation.id
        and pending_run.status in ('QUEUED', 'PROCESSING', 'FAILED_RETRYABLE')
    ) then
      raise exception using errcode = 'PT409', message = 'agent_response_pending';
    end if;

    update public.support_conversations
    set status = 'WAITING_FOR_AGENT',
        intent = case when p_topic_provided then p_topic else intent end,
        state_version = state_version + 1,
        updated_at = clock_timestamp(),
        last_message_at = clock_timestamp()
    where id = conversation.id
    returning * into conversation;
  end if;

  created_message_id := private.append_conversation_message(
    tenant_id,
    conversation.id,
    'CUSTOMER',
    btrim(p_body),
    null,
    null
  );

  perform private.append_conversation_message(
    tenant_id,
    conversation.id,
    'PROGRESS',
    'Understanding your request',
    'UNDERSTANDING_REQUEST',
    created_run_id
  );

  insert into public.agent_runs (
    id,
    tenant_id,
    conversation_id,
    triggering_message_id
  )
  values (
    created_run_id,
    tenant_id,
    conversation.id,
    created_message_id
  );

  perform private.enqueue_pgboss_job(
    'support-agent',
    created_run_id,
    jsonb_build_object('runId', created_run_id),
    created_run_id::text
  );

  perform private.append_audit_event(
    tenant_id,
    actor_user_id,
    actor_membership_id,
    'CUSTOMER',
    'SUPPORT_MESSAGE_ACCEPTED',
    'SUPPORT_CONVERSATION',
    conversation.id,
    'send_support_message',
    p_idempotency_key,
    null,
    'WAITING_FOR_AGENT',
    conversation.state_version,
    jsonb_build_object('runId', created_run_id, 'messageId', created_message_id)
  );

  response := jsonb_build_object(
    'conversationId', conversation.id,
    'messageId', created_message_id,
    'runId', created_run_id,
    'status', 'WAITING_FOR_AGENT',
    'stateVersion', conversation.state_version
  );
  perform private.complete_command(command_id, conversation.id, response);
  return response;
end;
$$;

create or replace function private.worker_take_agent_run(p_run_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  run public.agent_runs%rowtype;
  conversation public.support_conversations%rowtype;
  triggering_body text;
  transcript jsonb;
begin
  select * into run
  from public.agent_runs as stored
  where stored.id = p_run_id
  for update;

  if run.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  if run.status not in ('QUEUED', 'FAILED_RETRYABLE') or run.attempt_count >= 3 then
    raise exception using errcode = 'PT409', message = 'agent_run_not_available';
  end if;

  update public.agent_runs
  set status = 'PROCESSING',
      attempt_count = attempt_count + 1,
      started_at = coalesce(started_at, clock_timestamp()),
      error_code = null
  where id = run.id
  returning * into run;

  select * into conversation
  from public.support_conversations as stored
  where stored.tenant_id = run.tenant_id
    and stored.id = run.conversation_id;

  select message.body into triggering_body
  from public.conversation_messages as message
  where message.tenant_id = run.tenant_id
    and message.id = run.triggering_message_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object('role', timeline.role, 'body', timeline.body)
      order by timeline.sequence_number
    ),
    '[]'::jsonb
  )
  into transcript
  from (
    select message.sequence_number, message.role, message.body
    from public.conversation_messages as message
    where message.tenant_id = run.tenant_id
      and message.conversation_id = run.conversation_id
      and message.role in ('CUSTOMER', 'AGENT')
    order by message.sequence_number desc
    limit 12
  ) as timeline;

  return jsonb_build_object(
    'runId', run.id,
    'tenantId', run.tenant_id,
    'conversationId', run.conversation_id,
    'attemptCount', run.attempt_count,
    'triggeringMessage', triggering_body,
    'topicHint', conversation.intent,
    'existingEntityKind', conversation.entity_kind,
    'existingEntityReference', conversation.entity_reference,
    'caseId', conversation.case_id,
    'transcript', transcript
  );
end;
$$;

create or replace function private.worker_complete_agent_run(
  p_run_id uuid,
  p_result jsonb,
  p_provider_mode public.agent_provider_mode,
  p_model_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
#variable_conflict use_variable
declare
  run public.agent_runs%rowtype;
  conversation public.support_conversations%rowtype;
  intent public.reported_case_category;
  intent_confidence public.recommendation_uncertainty;
  suggested_next_step public.agent_next_step;
  uncertainty public.recommendation_uncertainty;
  requires_case boolean;
  requires_human boolean;
  customer_reply text;
  summary text;
  safe_rationale text;
  entity_kind text;
  entity_reference text;
  escalation_reason text;
  next_status public.conversation_status;
  progress_code public.support_progress_code;
  progress_body text;
  created_case_id uuid;
  created_case_number text;
  tenant_prefix text;
  customer_membership_id uuid;
  recommendation_id uuid;
begin
  if jsonb_typeof(p_result) <> 'object'
     or exists (
       select 1
       from jsonb_object_keys(p_result) as supplied(key)
       where supplied.key <> all (array[
         'intent',
         'intentConfidence',
         'summary',
         'suggestedNextStep',
         'uncertainty',
         'safeRationale',
         'entityKind',
         'entityReference',
         'requiresCase',
         'requiresHuman',
         'escalationReason',
         'customerReply'
       ])
     )
     or coalesce(p_result->>'intent', '') not in (
       'REFUND_REQUEST',
       'BILLING_CLARIFICATION',
       'DELIVERY_OR_ORDER_ISSUE',
       'ACCOUNT_ACCESS_OR_SECURITY',
       'BUG_REPORT',
       'FEATURE_REQUEST',
       'OTHER'
     )
     or coalesce(p_result->>'intentConfidence', '') not in ('LOW', 'MEDIUM', 'HIGH')
     or coalesce(p_result->>'suggestedNextStep', '') not in (
       'ANSWER',
       'REQUEST_CLARIFICATION',
       'REQUEST_REFERENCE',
       'ESCALATE_HUMAN',
       'REVIEW_REFUND'
     )
     or coalesce(p_result->>'uncertainty', '') not in ('LOW', 'MEDIUM', 'HIGH')
     or jsonb_typeof(p_result->'requiresCase') <> 'boolean'
     or jsonb_typeof(p_result->'requiresHuman') <> 'boolean'
     or char_length(btrim(coalesce(p_result->>'summary', ''))) not between 10 and 1000
     or char_length(btrim(coalesce(p_result->>'safeRationale', ''))) not between 3 and 500
     or char_length(btrim(coalesce(p_result->>'customerReply', ''))) not between 1 and 4000
     or (
       p_result->>'entityKind' is not null
       and p_result->>'entityKind' not in ('ORDER', 'TRANSACTION', 'ACCOUNT')
     )
     or (
       p_result->>'entityReference' is not null
       and char_length(btrim(p_result->>'entityReference')) not between 1 and 100
     )
     or (
       p_result->>'escalationReason' is not null
       and p_result->>'escalationReason' not in (
         'CUSTOMER_REQUESTED_HUMAN',
         'LOW_CONFIDENCE',
         'MISSING_EVIDENCE',
         'POLICY_REVIEW_REQUIRED',
         'CONSEQUENTIAL_ACTION',
         'WORKFLOW_FAILURE'
       )
     )
     or p_provider_mode not in ('FIXTURE', 'ANTHROPIC')
     or char_length(btrim(p_model_id)) not between 1 and 160
  then
    raise exception using errcode = 'PT422', message = 'invalid_agent_result';
  end if;

  intent := (p_result->>'intent')::public.reported_case_category;
  intent_confidence := (p_result->>'intentConfidence')::public.recommendation_uncertainty;
  suggested_next_step := (p_result->>'suggestedNextStep')::public.agent_next_step;
  uncertainty := (p_result->>'uncertainty')::public.recommendation_uncertainty;
  requires_case := (p_result->>'requiresCase')::boolean;
  requires_human := (p_result->>'requiresHuman')::boolean;
  customer_reply := btrim(p_result->>'customerReply');
  summary := btrim(p_result->>'summary');
  safe_rationale := btrim(p_result->>'safeRationale');
  entity_kind := nullif(btrim(p_result->>'entityKind'), '');
  entity_reference := nullif(btrim(p_result->>'entityReference'), '');
  escalation_reason := nullif(btrim(p_result->>'escalationReason'), '');

  if (suggested_next_step = 'ANSWER' and (requires_case or requires_human))
     or (
       suggested_next_step in ('REQUEST_CLARIFICATION', 'REQUEST_REFERENCE')
       and (requires_case or requires_human)
     )
     or (
       suggested_next_step in ('ESCALATE_HUMAN', 'REVIEW_REFUND')
       and (not requires_case or not requires_human or escalation_reason is null)
     )
     or (suggested_next_step = 'REVIEW_REFUND' and intent <> 'REFUND_REQUEST')
     or ((entity_kind is null) <> (entity_reference is null))
  then
    raise exception using errcode = 'PT422', message = 'invalid_agent_decision';
  end if;

  select * into run
  from public.agent_runs as stored
  where stored.id = p_run_id
  for update;

  if run.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  if run.status <> 'PROCESSING' then
    raise exception using errcode = 'PT409', message = 'agent_run_not_processing';
  end if;

  select * into conversation
  from public.support_conversations as stored
  where stored.tenant_id = run.tenant_id
    and stored.id = run.conversation_id
  for update;

  insert into public.agent_recommendations (
    tenant_id,
    conversation_id,
    run_id,
    intent,
    intent_confidence,
    summary,
    suggested_next_step,
    uncertainty,
    safe_rationale,
    entity_kind,
    entity_reference,
    requires_case,
    requires_human
  )
  values (
    run.tenant_id,
    run.conversation_id,
    run.id,
    intent,
    intent_confidence,
    summary,
    suggested_next_step,
    uncertainty,
    safe_rationale,
    entity_kind,
    entity_reference,
    requires_case,
    requires_human
  )
  returning id into recommendation_id;

  if requires_case and conversation.case_id is null then
    select tenant.case_prefix into tenant_prefix
    from public.tenants as tenant
    where tenant.id = run.tenant_id;

    select membership.id into customer_membership_id
    from public.tenant_memberships as membership
    where membership.tenant_id = run.tenant_id
      and membership.user_id = conversation.customer_user_id
      and membership.role = 'customer'
      and membership.status = 'ACTIVE';

    if customer_membership_id is null then
      raise exception using errcode = 'PT409', message = 'customer_membership_inactive';
    end if;

    created_case_id := gen_random_uuid();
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
      ai_condition,
      submitted_at
    )
    values (
      created_case_id,
      run.tenant_id,
      created_case_number,
      conversation.customer_account_id,
      conversation.customer_user_id,
      customer_membership_id,
      (case when intent = 'REFUND_REQUEST' then 'REFUND' else 'UNCLASSIFIED' end)::public.case_workflow_type,
      intent,
      'SUBMITTED',
      left(summary, 160),
      summary,
      case when entity_kind in ('ORDER', 'TRANSACTION') then entity_reference else null end,
      case when p_provider_mode = 'FIXTURE' then 'FIXTURE_AGENT' else 'AI_ASSISTED' end,
      clock_timestamp()
    );

    update public.support_conversations
    set case_id = created_case_id
    where id = conversation.id;

    perform private.append_audit_event(
      run.tenant_id,
      null,
      null,
      'CUSTOMER',
      'CASE_CREATED_FROM_CONVERSATION',
      'SUPPORT_CASE',
      created_case_id,
      'worker_complete_agent_run',
      run.id,
      null,
      'SUBMITTED',
      1,
      jsonb_build_object(
        'conversationId', conversation.id,
        'recommendationId', recommendation_id,
        'workflowType', case when intent = 'REFUND_REQUEST' then 'REFUND' else 'UNCLASSIFIED' end,
        'aiCondition', case when p_provider_mode = 'FIXTURE' then 'FIXTURE_AGENT' else 'AI_ASSISTED' end
      )
    );
  else
    created_case_id := conversation.case_id;
    if created_case_id is not null then
      select support_case.case_number into created_case_number
      from public.support_cases as support_case
      where support_case.tenant_id = run.tenant_id
        and support_case.id = created_case_id;
    end if;
  end if;

  next_status := case suggested_next_step
    when 'ANSWER' then 'RESOLVED'
    when 'REQUEST_CLARIFICATION' then 'WAITING_FOR_CUSTOMER'
    when 'REQUEST_REFERENCE' then 'WAITING_FOR_CUSTOMER'
    else 'WAITING_FOR_STAFF'
  end;

  if suggested_next_step = 'REQUEST_REFERENCE' then
    progress_code := 'CHECKING_ORDER';
    progress_body := 'Waiting for the order or transaction reference';
  elsif suggested_next_step = 'REVIEW_REFUND' then
    progress_code := 'REVIEWING_POLICY';
    progress_body := 'A specialist needs to review the refund request';
  elsif suggested_next_step = 'ESCALATE_HUMAN' then
    progress_code := 'WAITING_FOR_SPECIALIST';
    progress_body := 'Waiting for a support specialist';
  else
    progress_code := null;
    progress_body := null;
  end if;

  if progress_code is not null then
    perform private.append_conversation_message(
      run.tenant_id,
      conversation.id,
      'PROGRESS',
      progress_body,
      progress_code,
      run.id
    );
  end if;

  perform private.append_conversation_message(
    run.tenant_id,
    conversation.id,
    'AGENT',
    customer_reply,
    null,
    run.id
  );

  update public.agent_runs
  set status = 'COMPLETED',
      provider_mode = p_provider_mode,
      model_id = btrim(p_model_id),
      completed_at = clock_timestamp(),
      error_code = null
  where id = run.id;

  update public.support_conversations
  set status = next_status,
      intent = intent,
      intent_confidence = intent_confidence,
      entity_kind = coalesce(entity_kind, support_conversations.entity_kind),
      entity_reference = coalesce(entity_reference, support_conversations.entity_reference),
      escalation_reason = escalation_reason,
      provider_mode = p_provider_mode,
      state_version = state_version + 1,
      updated_at = clock_timestamp(),
      last_message_at = clock_timestamp()
  where id = conversation.id;

  perform private.append_audit_event(
    run.tenant_id,
    null,
    null,
    'STAFF',
    'AGENT_RECOMMENDATION_RECORDED',
    'SUPPORT_CONVERSATION',
    conversation.id,
    'worker_complete_agent_run',
    run.id,
    'WAITING_FOR_AGENT',
    next_status::text,
    conversation.state_version + 1,
    jsonb_build_object(
      'recommendationId', recommendation_id,
      'suggestedNextStep', suggested_next_step,
      'providerMode', p_provider_mode,
      'requiresHuman', requires_human
    )
  );

  return jsonb_build_object(
    'conversationId', conversation.id,
    'caseId', created_case_id,
    'caseNumber', created_case_number,
    'status', next_status,
    'recommendationId', recommendation_id
  );
end;
$$;

create or replace function private.worker_take_action_execution(p_execution_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  execution public.controlled_action_executions%rowtype;
  proposal public.refund_proposals%rowtype;
begin
  select * into execution
  from public.controlled_action_executions as stored
  where stored.id = p_execution_id
  for update;

  if execution.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  if execution.status <> 'QUEUED' then
    raise exception using errcode = 'PT409', message = 'execution_not_available';
  end if;

  select * into proposal
  from public.refund_proposals as stored
  where stored.tenant_id = execution.tenant_id
    and stored.id = execution.proposal_id
  for update;

  if proposal.status <> 'QUEUED' then
    raise exception using errcode = 'PT409', message = 'proposal_not_queued';
  end if;

  update public.controlled_action_executions
  set status = 'PROCESSING',
      attempt_count = attempt_count + 1,
      started_at = coalesce(started_at, clock_timestamp())
  where id = execution.id
  returning * into execution;

  update public.refund_proposals
  set status = 'PROCESSING'
  where id = proposal.id;

  return jsonb_build_object(
    'executionId', execution.id,
    'tenantId', execution.tenant_id,
    'proposalId', proposal.id,
    'providerMode', proposal.provider_mode,
    'transactionFixtureId', proposal.transaction_fixture_id,
    'transactionReference', proposal.transaction_reference,
    'amountMinor', proposal.amount_minor,
    'currency', proposal.currency,
    'reasonCode', proposal.reason_code,
    'policyVersion', proposal.policy_version,
    'idempotencyKey', execution.idempotency_key
  );
end;
$$;

create or replace function private.worker_complete_action_execution(
  p_execution_id uuid,
  p_result_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  execution public.controlled_action_executions%rowtype;
  proposal public.refund_proposals%rowtype;
  transaction_fixture public.commerce_transaction_fixtures%rowtype;
  support_case public.support_cases%rowtype;
begin
  if char_length(btrim(p_result_reference)) not between 3 and 160 then
    raise exception using errcode = 'PT422', message = 'invalid_result_reference';
  end if;

  select * into execution
  from public.controlled_action_executions as stored
  where stored.id = p_execution_id
  for update;

  if execution.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  if execution.status = 'SUCCEEDED' then
    return jsonb_build_object(
      'executionId', execution.id,
      'proposalId', execution.proposal_id,
      'status', execution.status,
      'resultReference', execution.result_reference
    );
  end if;
  if execution.status <> 'PROCESSING' then
    raise exception using errcode = 'PT409', message = 'execution_not_processing';
  end if;

  select * into proposal
  from public.refund_proposals as stored
  where stored.tenant_id = execution.tenant_id
    and stored.id = execution.proposal_id
  for update;

  select * into transaction_fixture
  from public.commerce_transaction_fixtures as fixture
  where fixture.tenant_id = proposal.tenant_id
    and fixture.id = proposal.transaction_fixture_id
  for update;

  if proposal.status <> 'PROCESSING'
     or proposal.provider_mode <> 'FIXTURE'
     or transaction_fixture.status <> 'CAPTURED'
     or transaction_fixture.reference_code <> proposal.transaction_reference
     or transaction_fixture.currency <> proposal.currency
     or transaction_fixture.refundable_balance_minor < proposal.amount_minor
  then
    raise exception using errcode = 'PT409', message = 'execution_snapshot_changed';
  end if;

  update public.commerce_transaction_fixtures
  set refundable_balance_minor = refundable_balance_minor - proposal.amount_minor,
      status = case
        when refundable_balance_minor - proposal.amount_minor = 0 then 'REFUNDED'
        else status
      end
  where id = transaction_fixture.id;

  update public.controlled_action_executions
  set status = 'SUCCEEDED',
      result_reference = btrim(p_result_reference),
      completed_at = clock_timestamp()
  where id = execution.id
  returning * into execution;

  update public.refund_proposals
  set status = 'SUCCEEDED',
      completed_at = clock_timestamp()
  where id = proposal.id;

  update public.support_cases
  set status = 'RESOLVED',
      resolution_code = 'REFUNDED',
      resolution_summary = 'The independently approved refund was completed.',
      state_version = state_version + 1,
      resolved_at = clock_timestamp(),
      updated_at = clock_timestamp()
  where tenant_id = proposal.tenant_id
    and id = proposal.case_id
  returning * into support_case;

  update public.support_conversations
  set status = 'RESOLVED',
      state_version = state_version + 1,
      updated_at = clock_timestamp(),
      last_message_at = clock_timestamp()
  where tenant_id = proposal.tenant_id
    and id = proposal.conversation_id;

  perform private.append_conversation_message(
    proposal.tenant_id,
    proposal.conversation_id,
    'PROGRESS',
    'The approved action is complete',
    'ACTION_COMPLETED',
    execution.id
  );
  perform private.append_conversation_message(
    proposal.tenant_id,
    proposal.conversation_id,
    'AGENT',
    'The approved refund has been completed. You can find the final status in your case.',
    null,
    execution.id
  );

  perform private.append_audit_event(
    proposal.tenant_id,
    null,
    null,
    'CUSTOMER',
    'REFUND_EXECUTION_COMPLETED',
    'SUPPORT_CASE',
    proposal.case_id,
    'worker_complete_action_execution',
    execution.idempotency_key,
    'ACTION_IN_PROGRESS',
    'RESOLVED',
    support_case.state_version,
    jsonb_build_object(
      'proposalId', proposal.id,
      'executionId', execution.id,
      'providerMode', execution.provider_mode,
      'resultReference', execution.result_reference
    )
  );

  return jsonb_build_object(
    'executionId', execution.id,
    'proposalId', proposal.id,
    'caseId', proposal.case_id,
    'status', execution.status,
    'resultReference', execution.result_reference
  );
end;
$$;

create or replace function private.worker_fail_action_execution(
  p_execution_id uuid,
  p_error_code text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  execution public.controlled_action_executions%rowtype;
  proposal public.refund_proposals%rowtype;
  support_case public.support_cases%rowtype;
begin
  if p_error_code !~ '^[A-Z0-9_]{3,80}$' then
    raise exception using errcode = 'PT422', message = 'invalid_error_code';
  end if;

  select * into execution
  from public.controlled_action_executions as stored
  where stored.id = p_execution_id
  for update;

  if execution.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  if execution.status <> 'PROCESSING' then
    raise exception using errcode = 'PT409', message = 'execution_not_processing';
  end if;

  select * into proposal
  from public.refund_proposals as stored
  where stored.tenant_id = execution.tenant_id
    and stored.id = execution.proposal_id
  for update;

  update public.controlled_action_executions
  set status = 'FAILED_FINAL',
      completed_at = clock_timestamp()
  where id = execution.id
  returning * into execution;

  update public.refund_proposals
  set status = 'FAILED_FINAL',
      completed_at = clock_timestamp()
  where id = proposal.id;

  update public.support_cases
  set status = 'ESCALATED',
      state_version = state_version + 1,
      updated_at = clock_timestamp()
  where tenant_id = proposal.tenant_id
    and id = proposal.case_id
  returning * into support_case;

  update public.support_conversations
  set status = 'WAITING_FOR_STAFF',
      escalation_reason = 'WORKFLOW_FAILURE',
      state_version = state_version + 1,
      updated_at = clock_timestamp(),
      last_message_at = clock_timestamp()
  where tenant_id = proposal.tenant_id
    and id = proposal.conversation_id;

  perform private.append_conversation_message(
    proposal.tenant_id,
    proposal.conversation_id,
    'PROGRESS',
    'A specialist needs to complete the approved request',
    'WAITING_FOR_SPECIALIST',
    execution.id
  );
  perform private.append_conversation_message(
    proposal.tenant_id,
    proposal.conversation_id,
    'AGENT',
    'The approved action could not be completed automatically. A support specialist will continue from your case.',
    null,
    execution.id
  );

  perform private.append_audit_event(
    proposal.tenant_id,
    null,
    null,
    'STAFF',
    'REFUND_EXECUTION_FAILED_FINAL',
    'SUPPORT_CASE',
    proposal.case_id,
    'worker_fail_action_execution',
    execution.idempotency_key,
    'ACTION_IN_PROGRESS',
    'ESCALATED',
    support_case.state_version,
    jsonb_build_object(
      'proposalId', proposal.id,
      'executionId', execution.id,
      'errorCode', p_error_code
    )
  );

  return jsonb_build_object(
    'executionId', execution.id,
    'proposalId', proposal.id,
    'caseId', proposal.case_id,
    'status', execution.status
  );
end;
$$;

create or replace function private.worker_fail_agent_run(
  p_run_id uuid,
  p_final boolean,
  p_error_code text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  run public.agent_runs%rowtype;
  final_failure boolean;
begin
  if p_error_code !~ '^[A-Z0-9_]{3,80}$' then
    raise exception using errcode = 'PT422', message = 'invalid_error_code';
  end if;

  select * into run
  from public.agent_runs as stored
  where stored.id = p_run_id
  for update;

  if run.id is null then
    raise exception using errcode = 'PT404', message = 'resource_not_found';
  end if;
  if run.status <> 'PROCESSING' then
    raise exception using errcode = 'PT409', message = 'agent_run_not_processing';
  end if;

  final_failure := p_final or run.attempt_count >= 3;

  update public.agent_runs
  set status = (
        case when final_failure then 'FAILED_FINAL' else 'FAILED_RETRYABLE' end
      )::public.agent_run_status,
      provider_mode = 'UNAVAILABLE',
      error_code = p_error_code,
      completed_at = case when final_failure then clock_timestamp() else null end
  where id = run.id;

  if final_failure then
    perform private.append_conversation_message(
      run.tenant_id,
      run.conversation_id,
      'PROGRESS',
      'The support agent is temporarily unavailable',
      'AGENT_UNAVAILABLE',
      run.id
    );
    perform private.append_conversation_message(
      run.tenant_id,
      run.conversation_id,
      'AGENT',
      'I could not complete that review right now. Please try again, or ask for a support specialist.',
      null,
      run.id
    );

    update public.support_conversations
    set status = 'UNAVAILABLE',
        provider_mode = 'UNAVAILABLE',
        escalation_reason = 'WORKFLOW_FAILURE',
        state_version = state_version + 1,
        updated_at = clock_timestamp(),
        last_message_at = clock_timestamp()
    where id = run.conversation_id;
  end if;

  perform private.append_audit_event(
    run.tenant_id,
    null,
    null,
    'STAFF',
    case when final_failure then 'AGENT_RUN_FAILED_FINAL' else 'AGENT_RUN_RETRY_SCHEDULED' end,
    'SUPPORT_CONVERSATION',
    run.conversation_id,
    'worker_fail_agent_run',
    run.id,
    'PROCESSING',
    case when final_failure then 'UNAVAILABLE' else 'WAITING_FOR_AGENT' end,
    null,
    jsonb_build_object('errorCode', p_error_code, 'attemptCount', run.attempt_count)
  );

  return jsonb_build_object(
    'runId', run.id,
    'final', final_failure,
    'attemptCount', run.attempt_count
  );
end;
$$;

revoke all on function private.enqueue_pgboss_job(text, uuid, jsonb, text)
from public, anon, authenticated, aso_worker;
revoke all on function private.append_conversation_message(
  uuid, uuid, public.conversation_message_role, text, public.support_progress_code, uuid
)
from public, anon, authenticated, aso_worker;

revoke all on function public.app_send_support_message(
  text, uuid, boolean, text, public.reported_case_category, boolean, uuid
)
from public, anon;
revoke all on function public.app_prepare_refund_proposal(
  uuid, integer, text, integer, text, text, uuid
)
from public, anon;
revoke all on function public.app_decide_refund_proposal(
  uuid, public.approval_decision, text, uuid
)
from public, anon;

grant execute on function public.app_send_support_message(
  text, uuid, boolean, text, public.reported_case_category, boolean, uuid
)
to authenticated;
grant execute on function public.app_prepare_refund_proposal(
  uuid, integer, text, integer, text, text, uuid
)
to authenticated;
grant execute on function public.app_decide_refund_proposal(
  uuid, public.approval_decision, text, uuid
)
to authenticated;

revoke all on function private.worker_take_agent_run(uuid)
from public, anon, authenticated;
revoke all on function private.worker_complete_agent_run(
  uuid, jsonb, public.agent_provider_mode, text
)
from public, anon, authenticated;
revoke all on function private.worker_fail_agent_run(uuid, boolean, text)
from public, anon, authenticated;
revoke all on function private.worker_take_action_execution(uuid)
from public, anon, authenticated;
revoke all on function private.worker_complete_action_execution(uuid, text)
from public, anon, authenticated;
revoke all on function private.worker_fail_action_execution(uuid, text)
from public, anon, authenticated;

grant execute on function private.worker_take_agent_run(uuid) to aso_worker;
grant execute on function private.worker_complete_agent_run(
  uuid, jsonb, public.agent_provider_mode, text
)
to aso_worker;
grant execute on function private.worker_fail_agent_run(uuid, boolean, text) to aso_worker;
grant execute on function private.worker_take_action_execution(uuid) to aso_worker;
grant execute on function private.worker_complete_action_execution(uuid, text) to aso_worker;
grant execute on function private.worker_fail_action_execution(uuid, text) to aso_worker;
