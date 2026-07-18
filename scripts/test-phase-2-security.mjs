import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';

import { createClient } from '@supabase/supabase-js';
import { isLocalSupabaseUrl } from '@aso/config/fixture-password';

import { dockerCommand } from './docker-command.mjs';
import { requireFixturePassword } from './local-fixture-password.mjs';

const password = requireFixturePassword();

const status = spawnSync('supabase', ['status', '-o', 'env'], {
  encoding: 'utf8',
  env: process.env,
  stdio: ['ignore', 'pipe', 'ignore'],
});
assert.equal(status.status, 0, 'Local Supabase status must be available.');
const values = new Map(
  status.stdout
    .split(/\r?\n/u)
    .map((line) => line.match(/^([A-Z_]+)="?([^"\r\n]*)"?$/u))
    .filter((match) => match !== null)
    .map((match) => [match[1], match[2]]),
);
const apiUrl = values.get('API_URL');
const anonKey = values.get('ANON_KEY');
const serviceRoleKey = values.get('SERVICE_ROLE_KEY');
assert.ok(
  apiUrl !== undefined &&
    anonKey !== undefined &&
    serviceRoleKey !== undefined &&
    isLocalSupabaseUrl(apiUrl),
  'Security fixtures require the loopback local Supabase stack.',
);

const createUserClient = async (email) => {
  const client = createClient(apiUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  assert.equal(error, null, `Fixture sign-in failed for ${email}.`);
  return client;
};

const decodeBase32 = (value) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const character of value.replaceAll('=', '').toUpperCase())
    bits += alphabet.indexOf(character).toString(2).padStart(5, '0');
  const bytes = [];
  for (let index = 0; index + 8 <= bits.length; index += 8)
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  return Buffer.from(bytes);
};

const totp = (secret) => {
  const counter = Math.floor(Date.now() / 30_000);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', decodeBase32(secret)).update(buffer).digest();
  const offset = digest.at(-1) & 0x0f;
  const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, '0');
};

const elevateToAal2 = async (client, label) => {
  const { data: enrollment, error: enrollmentError } = await client.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: `phase2-${label}`,
  });
  assert.equal(enrollmentError, null);
  const { error } = await client.auth.mfa.challengeAndVerify({
    factorId: enrollment.id,
    code: totp(enrollment.totp.secret),
  });
  assert.equal(error, null, `${label} MFA verification failed.`);
};

const rpc = async (client, name, args) => {
  const result = await client.rpc(name, args);
  assert.equal(result.error, null, `${name} failed: ${result.error?.code ?? 'unknown'}`);
  return result.data;
};

const runSql = (sql, expectSuccess = true) => {
  const result = spawnSync(
    dockerCommand,
    [
      'exec',
      '-i',
      'supabase_db_agentic-support-orchestrator',
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '--set',
      'ON_ERROR_STOP=1',
      '--tuples-only',
      '--no-align',
    ],
    { encoding: 'utf8', input: sql, stdio: ['pipe', 'pipe', 'pipe'] },
  );
  assert.equal(
    result.status === 0,
    expectSuccess,
    expectSuccess
      ? `Privileged local verification SQL failed: ${result.stderr.trim()}`
      : 'Invalid SQL unexpectedly passed.',
  );
  return result.stdout.trim();
};

const runJsonSql = (sql) => {
  const output = runSql(sql).split(/\r?\n/u).at(-1);
  assert.ok(output !== undefined);
  return JSON.parse(output);
};

const completeFixtureAgentRun = (runId) => {
  const taken = runJsonSql(`
    set role aso_worker;
    select private.worker_take_agent_run('${runId}'::uuid);
  `);
  assert.equal(taken.runId, runId);
  return runJsonSql(`
    set role aso_worker;
    select private.worker_complete_agent_run(
      '${runId}'::uuid,
      ${'$result$'}${JSON.stringify({
        customerReply:
          'I created a case for a specialist to review. Any refund still requires independent approval.',
        entityKind: 'TRANSACTION',
        entityReference: 'TXN-NS-1001',
        escalationReason: 'CONSEQUENTIAL_ACTION',
        intent: 'REFUND_REQUEST',
        intentConfidence: 'HIGH',
        requiresCase: true,
        requiresHuman: true,
        safeRationale: 'The request requires policy review and independent human approval.',
        suggestedNextStep: 'REVIEW_REFUND',
        summary: 'The customer requested a refund for fictional transaction TXN-NS-1001.',
        uncertainty: 'LOW',
      })}${'$result$'}::jsonb,
      'FIXTURE'::public.agent_provider_mode,
      'fixture-support-agent-v1'
    );
  `);
};

const customerA = await createUserClient('northstar.customer.a@security.fixtures.example.test');
const customerB = await createUserClient('northstar.customer.b@security.fixtures.example.test');
const harborCustomer = await createUserClient('harbor.customer@security.fixtures.example.test');

const weakPasswordUpdate = await customerA.auth.updateUser({ password: 'abcdefgh' });
assert.equal(
  weakPasswordUpdate.error?.code,
  'weak_password',
  'Supabase Auth must enforce the server-side password character policy.',
);

const createKey = randomUUID();
const created = await rpc(customerA, 'app_create_case', {
  p_description: 'The delivery is late and tracking has not updated for several days.',
  p_idempotency_key: createKey,
  p_order_reference: 'ORDER-1001',
  p_reported_category: 'DELIVERY_OR_ORDER_ISSUE',
  p_subject: 'Delivery tracking has stopped',
  p_submit: false,
  p_tenant_slug: 'northstar',
});
const duplicateCreate = await rpc(customerA, 'app_create_case', {
  p_description: 'The delivery is late and tracking has not updated for several days.',
  p_idempotency_key: createKey,
  p_order_reference: 'ORDER-1001',
  p_reported_category: 'DELIVERY_OR_ORDER_ISSUE',
  p_subject: 'Delivery tracking has stopped',
  p_submit: false,
  p_tenant_slug: 'northstar',
});
assert.equal(
  duplicateCreate.caseId,
  created.caseId,
  'Duplicate create must return the original case.',
);

const { data: auditAfterDuplicate } = await customerA
  .from('audit_events')
  .select('id')
  .eq('resource_id', created.caseId);
assert.equal(auditAfterDuplicate.length, 1, 'Duplicate command must not duplicate audit events.');

const cancellable = await rpc(customerA, 'app_create_case', {
  p_description: 'This fictional draft exists to verify the customer cancellation transition.',
  p_idempotency_key: randomUUID(),
  p_order_reference: 'ORDER-CANCEL-1001',
  p_reported_category: 'OTHER',
  p_subject: 'Customer cancellation verification',
  p_submit: false,
  p_tenant_slug: 'northstar',
});
const cancelled = await rpc(customerA, 'app_cancel_case', {
  p_case_id: cancellable.caseId,
  p_expected_state_version: cancellable.stateVersion,
  p_idempotency_key: randomUUID(),
});
assert.equal(cancelled.status, 'CANCELLED', 'Customer must be able to cancel an unclaimed draft.');

const edited = await rpc(customerA, 'app_edit_case_draft', {
  p_case_id: created.caseId,
  p_description: 'The delivery is late and tracking has not updated for four business days.',
  p_expected_state_version: created.stateVersion,
  p_idempotency_key: randomUUID(),
  p_order_reference: 'ORDER-1001',
  p_reported_category: 'DELIVERY_OR_ORDER_ISSUE',
  p_subject: 'Delivery tracking stopped four days ago',
});
const submitKey = randomUUID();
const submitted = await rpc(customerA, 'app_submit_case', {
  p_case_id: created.caseId,
  p_expected_state_version: edited.stateVersion,
  p_idempotency_key: submitKey,
});
const duplicateSubmit = await rpc(customerA, 'app_submit_case', {
  p_case_id: created.caseId,
  p_expected_state_version: edited.stateVersion,
  p_idempotency_key: submitKey,
});
assert.equal(duplicateSubmit.stateVersion, submitted.stateVersion);

const staleCustomerEdit = await customerA.rpc('app_edit_case_draft', {
  p_case_id: created.caseId,
  p_description: 'A stale edit must not change the already submitted support case.',
  p_expected_state_version: edited.stateVersion,
  p_idempotency_key: randomUUID(),
  p_order_reference: 'ORDER-1001',
  p_reported_category: 'OTHER',
  p_subject: 'Stale customer edit attempt',
});
assert.equal(staleCustomerEdit.error?.code, 'PT409', 'Stale or invalid state edits must conflict.');

const forbiddenCustomerClaim = await customerA.rpc('app_claim_case', {
  p_case_id: created.caseId,
  p_expected_state_version: submitted.stateVersion,
  p_idempotency_key: randomUUID(),
});
assert.notEqual(forbiddenCustomerClaim.error, null, 'Customer must not execute agent commands.');

for (const isolatedClient of [customerB, harborCustomer]) {
  const { data, error } = await isolatedClient
    .from('support_cases')
    .select('id')
    .eq('id', created.caseId);
  assert.equal(error, null);
  assert.equal(data.length, 0, 'Customer and tenant isolation must hide the case.');
}

await customerB.auth.updateUser({
  data: { role: 'administrator', tenant_id: '10000000-0000-4000-8000-000000000001' },
});
const { data: afterTamper } = await customerB
  .from('support_cases')
  .select('id')
  .eq('id', created.caseId);
assert.equal(afterTamper.length, 0, 'User-editable metadata must not grant access.');

const agent = await createUserClient('northstar.agent@security.fixtures.example.test');
const { data: aal1Cases } = await agent.from('support_cases').select('id');
assert.equal(aal1Cases.length, 0, 'Staff RLS must require AAL2.');
await elevateToAal2(agent, 'agent');
const { data: agentCases } = await agent
  .from('support_cases')
  .select('id')
  .in('id', [created.caseId, cancellable.caseId]);
assert.equal(agentCases.length, 2, 'AAL2 agent should see the scoped security cases.');
const claimed = await rpc(agent, 'app_claim_case', {
  p_case_id: created.caseId,
  p_expected_state_version: submitted.stateVersion,
  p_idempotency_key: randomUUID(),
});
await rpc(agent, 'app_add_case_message', {
  p_body: 'Internal verification notes must never be customer visible.',
  p_case_id: created.caseId,
  p_expected_state_version: claimed.stateVersion,
  p_idempotency_key: randomUUID(),
  p_internal: true,
});
const { data: customerMessages } = await customerA
  .from('case_messages')
  .select('body, visibility')
  .eq('case_id', created.caseId);
assert.equal(
  customerMessages.some((message) => message.visibility === 'INTERNAL'),
  false,
  'Customer must not receive internal notes.',
);

const staleInformationRequest = await agent.rpc('app_request_case_information', {
  p_case_id: created.caseId,
  p_expected_state_version: claimed.stateVersion - 1,
  p_idempotency_key: randomUUID(),
  p_request_text: 'This stale request must not be recorded.',
});
assert.equal(staleInformationRequest.error?.code, 'PT409', 'Stale commands must return conflict.');

const requested = await rpc(agent, 'app_request_case_information', {
  p_case_id: created.caseId,
  p_expected_state_version: claimed.stateVersion,
  p_idempotency_key: randomUUID(),
  p_request_text: 'Please confirm the delivery address postcode.',
});
const provided = await rpc(customerA, 'app_provide_case_information', {
  p_case_id: created.caseId,
  p_expected_state_version: requested.stateVersion,
  p_idempotency_key: randomUUID(),
  p_response_text: 'The delivery postcode is fictional code NS1 4RT.',
});
assert.equal(provided.status, 'SUBMITTED');

const agentB = await createUserClient('northstar.agent.b@security.fixtures.example.test');
await elevateToAal2(agentB, 'agent-b');
const claimAttempts = await Promise.all([
  agent.rpc('app_claim_case', {
    p_case_id: created.caseId,
    p_expected_state_version: provided.stateVersion,
    p_idempotency_key: randomUUID(),
  }),
  agentB.rpc('app_claim_case', {
    p_case_id: created.caseId,
    p_expected_state_version: provided.stateVersion,
    p_idempotency_key: randomUUID(),
  }),
]);
assert.equal(
  claimAttempts.filter((attempt) => attempt.error === null).length,
  1,
  'Concurrent claims must have exactly one winner.',
);
assert.equal(
  claimAttempts.filter((attempt) => attempt.error?.code === 'PT409').length,
  1,
  'The losing concurrent claim must receive a conflict.',
);
const winningIndex = claimAttempts[0].error === null ? 0 : 1;
const owningAgent = winningIndex === 0 ? agent : agentB;
const nonOwningAgent = winningIndex === 0 ? agentB : agent;
const reclaimed = claimAttempts[winningIndex].data;
assert.ok(reclaimed !== null && typeof reclaimed === 'object');

const forbiddenNonOwnerMessage = await nonOwningAgent.rpc('app_add_case_message', {
  p_body: 'An unassigned agent must not add this internal note.',
  p_case_id: created.caseId,
  p_expected_state_version: reclaimed.stateVersion,
  p_idempotency_key: randomUUID(),
  p_internal: true,
});
assert.equal(
  forbiddenNonOwnerMessage.error?.code,
  'PT403',
  'Only the assigned agent may mutate the case.',
);

const { data: beforeRollbackCase, error: beforeRollbackCaseError } = await owningAgent
  .from('support_cases')
  .select('state_version')
  .eq('id', created.caseId)
  .single();
const { count: beforeRollbackMessages, error: beforeRollbackMessagesError } = await owningAgent
  .from('case_messages')
  .select('id', { count: 'exact', head: true })
  .eq('case_id', created.caseId);
assert.equal(beforeRollbackCaseError, null);
assert.equal(beforeRollbackMessagesError, null);

runSql(`
  create or replace function private.phase2_reject_message_audit()
  returns trigger
  language plpgsql
  set search_path = pg_catalog
  as $$
  begin
    if new.event_type = 'CASE_MESSAGE_ADDED' then
      raise exception using errcode = 'P0001', message = 'phase2_forced_audit_failure';
    end if;
    return new;
  end;
  $$;
  create trigger phase2_reject_message_audit
  before insert on public.audit_events
  for each row execute function private.phase2_reject_message_audit();
`);
const rolledBackMessage = await owningAgent.rpc('app_add_case_message', {
  p_body: 'This message must roll back when its audit event cannot be written.',
  p_case_id: created.caseId,
  p_expected_state_version: reclaimed.stateVersion,
  p_idempotency_key: randomUUID(),
  p_internal: false,
});
assert.notEqual(rolledBackMessage.error, null, 'Audit failure must fail the entire command.');
runSql(`
  drop trigger phase2_reject_message_audit on public.audit_events;
  drop function private.phase2_reject_message_audit();
`);

const { data: afterRollbackCase, error: afterRollbackCaseError } = await owningAgent
  .from('support_cases')
  .select('state_version')
  .eq('id', created.caseId)
  .single();
const { count: afterRollbackMessages, error: afterRollbackMessagesError } = await owningAgent
  .from('case_messages')
  .select('id', { count: 'exact', head: true })
  .eq('case_id', created.caseId);
assert.equal(afterRollbackCaseError, null);
assert.equal(afterRollbackMessagesError, null);
assert.equal(afterRollbackCase.state_version, beforeRollbackCase.state_version);
assert.equal(
  afterRollbackMessages,
  beforeRollbackMessages,
  'Failed audits must roll back messages.',
);

const customerVisibleMessage = await rpc(owningAgent, 'app_add_case_message', {
  p_body: 'We reviewed the supplied details and can now close this support case.',
  p_case_id: created.caseId,
  p_expected_state_version: reclaimed.stateVersion,
  p_idempotency_key: randomUUID(),
  p_internal: false,
});
const closed = await rpc(owningAgent, 'app_close_case_without_action', {
  p_case_id: created.caseId,
  p_expected_state_version: customerVisibleMessage.stateVersion,
  p_idempotency_key: randomUUID(),
  p_resolution_code: 'ANSWERED',
  p_resolution_summary: 'Support answered the delivery question after manual review.',
});
assert.equal(closed.status, 'RESOLVED');
const { data: customerClosedCase, error: customerClosedCaseError } = await customerA
  .from('support_cases')
  .select('resolution_code, resolution_summary, status')
  .eq('id', created.caseId)
  .single();
assert.equal(customerClosedCaseError, null);
assert.deepEqual(customerClosedCase, {
  resolution_code: 'ANSWERED',
  resolution_summary: 'Support answered the delivery question after manual review.',
  status: 'RESOLVED',
});

const administrator = await createUserClient('northstar.admin@security.fixtures.example.test');
await elevateToAal2(administrator, 'administrator');
const { data: administratorCases } = await administrator.from('support_cases').select('id');
assert.equal(administratorCases.length, 0, 'Administrator must not inherit case access.');
const { data: administratorCaseAudit } = await administrator
  .from('audit_events')
  .select('id')
  .eq('resource_type', 'SUPPORT_CASE')
  .eq('resource_id', created.caseId);
assert.equal(administratorCaseAudit.length, 0, 'Administrator must not inherit case audit access.');
const forbiddenAdminClaim = await administrator.rpc('app_claim_case', {
  p_case_id: created.caseId,
  p_expected_state_version: provided.stateVersion,
  p_idempotency_key: randomUUID(),
});
assert.notEqual(forbiddenAdminClaim.error, null, 'Administrator case command must be rejected.');

const authAdmin = createClient(apiUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const invitedEmail = 'northstar.invited.agent@security.fixtures.example.test';
const inviteKey = randomUUID();
const { data: emptyInviteResult, error: emptyInviteLookupError } = await administrator.rpc(
  'app_membership_invite_result',
  { p_idempotency_key: inviteKey, p_tenant_slug: 'northstar' },
);
assert.equal(emptyInviteLookupError, null);
assert.equal(emptyInviteResult, null, 'Unused invitation keys must not reveal a result.');
const { data: invitedIdentityResult, error: invitedIdentityError } =
  await authAdmin.auth.admin.inviteUserByEmail(invitedEmail, {
    data: { display_name: 'Jordan Invited Agent', fixture: true },
    redirectTo: 'http://127.0.0.1:3000/auth/accept-invite',
  });
assert.equal(invitedIdentityError, null, 'Local invitation identity creation must succeed.');
const recordedInvite = await rpc(administrator, 'app_record_membership_invite', {
  p_customer_reference: null,
  p_display_name: 'Jordan Invited Agent',
  p_idempotency_key: inviteKey,
  p_invited_user_id: invitedIdentityResult.user.id,
  p_role: 'agent',
  p_tenant_slug: 'northstar',
});
const storedInvite = await rpc(administrator, 'app_membership_invite_result', {
  p_idempotency_key: inviteKey,
  p_tenant_slug: 'northstar',
});
assert.deepEqual(
  storedInvite,
  recordedInvite,
  'Invitation retry lookup must return stored result.',
);
const duplicateInvite = await rpc(administrator, 'app_record_membership_invite', {
  p_customer_reference: null,
  p_display_name: 'Jordan Invited Agent',
  p_idempotency_key: inviteKey,
  p_invited_user_id: invitedIdentityResult.user.id,
  p_role: 'agent',
  p_tenant_slug: 'northstar',
});
assert.deepEqual(
  duplicateInvite,
  recordedInvite,
  'Repeated invitation command must be idempotent.',
);
assert.equal(
  runSql(`
    select count(*)
    from public.audit_events
    where resource_type = 'TENANT_MEMBERSHIP'
      and resource_id = '${recordedInvite.membershipId}'
      and event_type = 'MEMBERSHIP_INVITED';
  `),
  '1',
  'Invitation retries must not duplicate audit events.',
);

const { error: invitedPasswordError } = await authAdmin.auth.admin.updateUserById(
  invitedIdentityResult.user.id,
  { email_confirm: true, password },
);
assert.equal(invitedPasswordError, null);
const invitedAgent = await createUserClient(invitedEmail);
const activationKey = randomUUID();
const activatedInvite = await rpc(invitedAgent, 'app_activate_own_invited_memberships', {
  p_idempotency_key: activationKey,
});
const duplicateActivation = await rpc(invitedAgent, 'app_activate_own_invited_memberships', {
  p_idempotency_key: activationKey,
});
assert.deepEqual(
  duplicateActivation,
  activatedInvite,
  'Invite acceptance retry must be idempotent.',
);

const disableKey = randomUUID();
const disabledCustomer = await rpc(administrator, 'app_disable_membership', {
  p_idempotency_key: disableKey,
  p_membership_id: '22000000-0000-4000-8000-000000000002',
});
const duplicateDisable = await rpc(administrator, 'app_disable_membership', {
  p_idempotency_key: disableKey,
  p_membership_id: '22000000-0000-4000-8000-000000000002',
});
assert.deepEqual(
  duplicateDisable,
  disabledCustomer,
  'Membership disable retry must be idempotent.',
);
const { data: revokedSessionActive, error: revokedSessionError } = await customerB.rpc(
  'app_current_session_active',
);
assert.equal(revokedSessionError, null);
assert.equal(revokedSessionActive, false, 'Disabled membership must revoke existing sessions.');
const { data: revokedTenantRows, error: revokedTenantRowsError } = await customerB
  .from('tenants')
  .select('id');
assert.equal(revokedTenantRowsError, null);
assert.equal(revokedTenantRows.length, 0, 'A revoked JWT must not retain RLS access.');
const revokedCommand = await customerB.rpc('app_create_case', {
  p_description: 'This stale session must not create a support case after disablement.',
  p_idempotency_key: randomUUID(),
  p_order_reference: null,
  p_reported_category: 'OTHER',
  p_subject: 'Revoked session attempt',
  p_submit: false,
  p_tenant_slug: 'northstar',
});
assert.equal(revokedCommand.error?.code, 'PT401', 'Revoked sessions must fail command RPCs.');

const approver = await createUserClient('northstar.approver@security.fixtures.example.test');
await elevateToAal2(approver, 'approver');
const { data: approverCases } = await approver.from('support_cases').select('id');
assert.equal(approverCases.length, 0, 'Approver must not inherit unrelated agent access.');

const supportConversationId = randomUUID();
const supportMessageKey = randomUUID();
const supportMessage = await rpc(customerA, 'app_send_support_message', {
  p_body: 'Please refund transaction reference TXN-NS-1001.',
  p_conversation_id: supportConversationId,
  p_idempotency_key: supportMessageKey,
  p_start_new: true,
  p_tenant_slug: 'northstar',
  p_topic: 'REFUND_REQUEST',
  p_topic_provided: true,
});
const duplicateSupportMessage = await rpc(customerA, 'app_send_support_message', {
  p_body: 'Please refund transaction reference TXN-NS-1001.',
  p_conversation_id: supportConversationId,
  p_idempotency_key: supportMessageKey,
  p_start_new: true,
  p_tenant_slug: 'northstar',
  p_topic: 'REFUND_REQUEST',
  p_topic_provided: true,
});
assert.deepEqual(
  duplicateSupportMessage,
  supportMessage,
  'Duplicate support messages must return the original run.',
);
assert.equal(
  runSql(
    `select count(*) from public.conversation_messages where conversation_id = '${supportConversationId}';`,
  ),
  '2',
  'Duplicate support messages must not duplicate the customer or progress records.',
);

for (const isolatedClient of [customerB, harborCustomer, administrator, approver]) {
  const { data, error } = await isolatedClient
    .from('support_conversations')
    .select('id')
    .eq('id', supportConversationId);
  assert.equal(error, null);
  assert.equal(data.length, 0, 'Conversation access must remain owner/role/state scoped.');
}

runSql(`set role aso_worker; select count(*) from public.support_cases;`, false);
const directConversationInsert = await customerA.from('support_conversations').insert({
  customer_account_id: '33000000-0000-4000-8000-000000000001',
  customer_user_id: (await customerA.auth.getUser()).data.user.id,
  tenant_id: '10000000-0000-4000-8000-000000000001',
});
assert.notEqual(
  directConversationInsert.error,
  null,
  'Authenticated users must not write conversation tables directly.',
);

runJsonSql(`set role aso_worker; select private.worker_take_agent_run('${supportMessage.runId}');`);
runSql(
  `set role aso_worker;
   select private.worker_complete_agent_run(
     '${supportMessage.runId}',
     '{"customerReply":"unvalidated"}'::jsonb,
     'FIXTURE',
     'fixture-invalid'
   );`,
  false,
);
const completedSupport = runJsonSql(`
  set role aso_worker;
  select private.worker_complete_agent_run(
    '${supportMessage.runId}'::uuid,
    ${'$result$'}${JSON.stringify({
      customerReply:
        'I created a case for a specialist to review. Any refund still requires independent approval.',
      entityKind: 'TRANSACTION',
      entityReference: 'TXN-NS-1001',
      escalationReason: 'CONSEQUENTIAL_ACTION',
      intent: 'REFUND_REQUEST',
      intentConfidence: 'HIGH',
      requiresCase: true,
      requiresHuman: true,
      safeRationale: 'The request requires policy review and independent human approval.',
      suggestedNextStep: 'REVIEW_REFUND',
      summary: 'The customer requested a refund for fictional transaction TXN-NS-1001.',
      uncertainty: 'LOW',
    })}${'$result$'}::jsonb,
    'FIXTURE'::public.agent_provider_mode,
    'fixture-support-agent-v1'
  );
`);
assert.equal(completedSupport.conversationId, supportConversationId);
assert.ok(typeof completedSupport.caseId === 'string');

const { data: customerConversationCase, error: customerConversationCaseError } = await customerA
  .from('support_cases')
  .select('id, state_version, status, workflow_type')
  .eq('id', completedSupport.caseId)
  .single();
assert.equal(customerConversationCaseError, null);
assert.deepEqual(customerConversationCase, {
  id: completedSupport.caseId,
  state_version: 1,
  status: 'SUBMITTED',
  workflow_type: 'REFUND',
});
const conversationalClaim = await rpc(agent, 'app_claim_case', {
  p_case_id: completedSupport.caseId,
  p_expected_state_version: 1,
  p_idempotency_key: randomUUID(),
});
const preparedProposal = await rpc(agent, 'app_prepare_refund_proposal', {
  p_amount_minor: 5000,
  p_case_id: completedSupport.caseId,
  p_currency: 'USD',
  p_expected_state_version: conversationalClaim.stateVersion,
  p_idempotency_key: randomUUID(),
  p_reason_code: 'NOT_RECEIVED',
  p_transaction_reference: 'TXN-NS-1001',
});

assert.equal(
  runSql(
    `select count(*) from public.controlled_action_executions where proposal_id = '${preparedProposal.proposalId}';`,
  ),
  '0',
  'A proposal must not create an execution before approval.',
);
assert.equal(
  runSql(`select count(*) from pgboss.job where name = 'controlled-action';`),
  '0',
  'A proposal must not enqueue a controlled action before approval.',
);
const { data: pendingApproverCases } = await approver
  .from('support_cases')
  .select('id')
  .eq('id', completedSupport.caseId);
assert.equal(pendingApproverCases.length, 1, 'AAL2 approver may see only a pending proposal case.');
const { data: pendingApproverConversation } = await approver
  .from('support_conversations')
  .select('id')
  .eq('id', supportConversationId);
assert.equal(
  pendingApproverConversation.length,
  1,
  'AAL2 approver may review the pending proposal conversation.',
);
const { data: adminPendingConversation } = await administrator
  .from('support_conversations')
  .select('id')
  .eq('id', supportConversationId);
assert.equal(
  adminPendingConversation.length,
  0,
  'Administrator must not inherit proposal evidence.',
);

runSql(`
  insert into public.tenant_memberships (
    id, tenant_id, user_id, role, status, activated_at
  )
  select
    '22000000-0000-4000-8000-00000000000a',
    membership.tenant_id,
    membership.user_id,
    'approver',
    'ACTIVE',
    clock_timestamp()
  from public.tenant_memberships as membership
  where membership.id = '22000000-0000-4000-8000-000000000004';
`);
const samePersonApproval = await agent.rpc('app_decide_refund_proposal', {
  p_decision: 'APPROVE',
  p_idempotency_key: randomUUID(),
  p_proposal_id: preparedProposal.proposalId,
  p_rationale: 'This must fail because the proposer and approver are the same person.',
});
assert.equal(
  samePersonApproval.error?.code,
  'PT403',
  'The proposal creator must never approve the same proposal.',
);

const approvalKey = randomUUID();
const approvedProposal = await rpc(approver, 'app_decide_refund_proposal', {
  p_decision: 'APPROVE',
  p_idempotency_key: approvalKey,
  p_proposal_id: preparedProposal.proposalId,
  p_rationale: 'The fictional snapshot and policy evidence support this controlled test action.',
});
const duplicateApproval = await rpc(approver, 'app_decide_refund_proposal', {
  p_decision: 'APPROVE',
  p_idempotency_key: approvalKey,
  p_proposal_id: preparedProposal.proposalId,
  p_rationale: 'The fictional snapshot and policy evidence support this controlled test action.',
});
assert.deepEqual(duplicateApproval, approvedProposal, 'Approval retry must be idempotent.');
assert.equal(
  runSql(
    `select count(*) from public.approval_events where proposal_id = '${preparedProposal.proposalId}';`,
  ),
  '1',
);
assert.equal(
  runSql(
    `select count(*) from public.controlled_action_executions where proposal_id = '${preparedProposal.proposalId}';`,
  ),
  '1',
);
assert.equal(
  runSql(
    `select count(*) from pgboss.job where name = 'controlled-action' and id = '${approvedProposal.executionId}';`,
  ),
  '1',
  'Approval retry must enqueue exactly one action job.',
);

const actionSnapshot = runJsonSql(`
  set role aso_worker;
  select private.worker_take_action_execution('${approvedProposal.executionId}');
`);
assert.deepEqual(
  {
    amountMinor: actionSnapshot.amountMinor,
    currency: actionSnapshot.currency,
    transactionReference: actionSnapshot.transactionReference,
  },
  { amountMinor: 5000, currency: 'USD', transactionReference: 'TXN-NS-1001' },
  'The worker must receive the exact approved immutable snapshot.',
);
const completedAction = runJsonSql(`
  set role aso_worker;
  select private.worker_complete_action_execution(
    '${approvedProposal.executionId}',
    'FIXTURE-REFUND-SECURITY-1'
  );
`);
const duplicateActionCompletion = runJsonSql(`
  set role aso_worker;
  select private.worker_complete_action_execution(
    '${approvedProposal.executionId}',
    'FIXTURE-REFUND-DUPLICATE'
  );
`);
assert.equal(completedAction.resultReference, 'FIXTURE-REFUND-SECURITY-1');
assert.equal(
  duplicateActionCompletion.resultReference,
  completedAction.resultReference,
  'Duplicate worker completion must preserve the original provider result.',
);
assert.equal(
  runSql(
    `select refundable_balance_minor from public.commerce_transaction_fixtures where id = '42000000-0000-4000-8000-000000000001';`,
  ),
  '7999',
  'Exactly-once execution must decrement the fixture balance once.',
);
const closedConversationWrite = await customerA.rpc('app_send_support_message', {
  p_body: 'This resolved conversation must not be reopened implicitly.',
  p_conversation_id: supportConversationId,
  p_idempotency_key: randomUUID(),
  p_start_new: false,
  p_tenant_slug: 'northstar',
  p_topic: 'OTHER',
  p_topic_provided: false,
});
assert.equal(closedConversationWrite.error?.code, 'PT409');

const rejectedConversationId = randomUUID();
const rejectedMessage = await rpc(customerA, 'app_send_support_message', {
  p_body: 'Refund transaction reference TXN-NS-1001 for another fictional review.',
  p_conversation_id: rejectedConversationId,
  p_idempotency_key: randomUUID(),
  p_start_new: true,
  p_tenant_slug: 'northstar',
  p_topic: 'REFUND_REQUEST',
  p_topic_provided: true,
});
const rejectedSupport = completeFixtureAgentRun(rejectedMessage.runId);
const rejectedClaim = await rpc(agent, 'app_claim_case', {
  p_case_id: rejectedSupport.caseId,
  p_expected_state_version: 1,
  p_idempotency_key: randomUUID(),
});
const rejectedProposal = await rpc(agent, 'app_prepare_refund_proposal', {
  p_amount_minor: 1000,
  p_case_id: rejectedSupport.caseId,
  p_currency: 'USD',
  p_expected_state_version: rejectedClaim.stateVersion,
  p_idempotency_key: randomUUID(),
  p_reason_code: 'OTHER',
  p_transaction_reference: 'TXN-NS-1001',
});
await rpc(approver, 'app_decide_refund_proposal', {
  p_decision: 'REJECT',
  p_idempotency_key: randomUUID(),
  p_proposal_id: rejectedProposal.proposalId,
  p_rationale: 'The fictional evidence does not meet the test policy for approval.',
});
assert.equal(
  runSql(
    `select count(*) from public.controlled_action_executions where proposal_id = '${rejectedProposal.proposalId}';`,
  ),
  '0',
  'Rejection must never create an execution.',
);
assert.equal(
  runSql(
    `select refundable_balance_minor from public.commerce_transaction_fixtures where id = '42000000-0000-4000-8000-000000000001';`,
  ),
  '7999',
  'Rejection must not mutate the fixture transaction.',
);

const inactive = await createUserClient('northstar.inactive@security.fixtures.example.test');
const { data: inactiveTenants } = await inactive.from('tenants').select('id');
assert.equal(inactiveTenants.length, 0, 'Inactive membership must grant no tenant access.');

const rateLimitedDraft = await rpc(customerA, 'app_create_case', {
  p_description: 'This draft is used to verify deterministic submission throttling.',
  p_idempotency_key: randomUUID(),
  p_order_reference: 'ORDER-RATE-1',
  p_reported_category: 'OTHER',
  p_subject: 'Submission rate limit verification',
  p_submit: false,
  p_tenant_slug: 'northstar',
});
runSql(`
  insert into public.rate_limit_records (
    tenant_id, principal_key, action_name, window_start, request_count
  )
  select
    membership.tenant_id,
    membership.user_id::text,
    'case.submit.principal',
    date_bin(interval '1 hour', clock_timestamp(), timestamptz '2000-01-01 00:00:00+00'),
    10
  from public.tenant_memberships as membership
  where membership.id = '22000000-0000-4000-8000-000000000001'
  on conflict (tenant_id, principal_key, action_name, window_start)
  do update set request_count = excluded.request_count, updated_at = clock_timestamp();
`);
const rateLimitedSubmit = await customerA.rpc('app_submit_case', {
  p_case_id: rateLimitedDraft.caseId,
  p_expected_state_version: rateLimitedDraft.stateVersion,
  p_idempotency_key: randomUUID(),
});
assert.equal(rateLimitedSubmit.error?.code, 'PT429', 'Submission limit must return PT429.');
const { data: unchangedRateDraft, error: unchangedRateDraftError } = await customerA
  .from('support_cases')
  .select('state_version, status')
  .eq('id', rateLimitedDraft.caseId)
  .single();
assert.equal(unchangedRateDraftError, null);
assert.deepEqual(unchangedRateDraft, { state_version: 1, status: 'DRAFT' });

runSql(`
  insert into public.rate_limit_records (
    tenant_id, principal_key, action_name, window_start, request_count
  )
  select
    membership.tenant_id,
    membership.user_id::text,
    'case.create.principal',
    date_bin(interval '1 minute', clock_timestamp(), timestamptz '2000-01-01 00:00:00+00'),
    5
  from public.tenant_memberships as membership
  where membership.id = '22000000-0000-4000-8000-000000000001'
  on conflict (tenant_id, principal_key, action_name, window_start)
  do update set request_count = excluded.request_count, updated_at = clock_timestamp();
`);
const rateLimitedCreate = await customerA.rpc('app_create_case', {
  p_description: 'This case must not be created after the principal rate limit is exhausted.',
  p_idempotency_key: randomUUID(),
  p_order_reference: null,
  p_reported_category: 'OTHER',
  p_subject: 'Creation rate limit verification',
  p_submit: false,
  p_tenant_slug: 'northstar',
});
assert.equal(rateLimitedCreate.error?.code, 'PT429', 'Creation limit must return PT429.');
const { data: privateRateRows, error: privateRateRowsError } = await customerA
  .from('rate_limit_records')
  .select('principal_key');
assert.ok(
  privateRateRowsError !== null || privateRateRows.length === 0,
  'Rate-limit records must remain opaque to users.',
);

const unconfirmedEmail = 'northstar.unconfirmed@security.fixtures.example.test';
const { error: unconfirmedCreateError } = await authAdmin.auth.admin.createUser({
  email: unconfirmedEmail,
  email_confirm: false,
  password,
  user_metadata: { display_name: 'Unconfirmed Fixture', fixture: true },
});
assert.equal(unconfirmedCreateError, null);
const unconfirmedClient = createClient(apiUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const { error: unconfirmedSignInError } = await unconfirmedClient.auth.signInWithPassword({
  email: unconfirmedEmail,
  password,
});
assert.notEqual(unconfirmedSignInError, null, 'Unconfirmed email must not establish a session.');

const service = createClient(apiUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const serviceCaseRead = await service.from('support_cases').select('id');
assert.notEqual(
  serviceCaseRead.error,
  null,
  'Service role must not have ordinary case-table privileges.',
);

const unauthorizedInsert = await customerA.from('support_cases').insert({
  case_number: 'ATTACK-1',
  created_by_membership_id: '22000000-0000-4000-8000-000000000001',
  customer_account_id: '33000000-0000-4000-8000-000000000003',
  customer_user_id: '00000000-0000-0000-0000-000000000000',
  description: 'A cross-tenant direct insert attempt that must fail safely.',
  reported_category: 'OTHER',
  subject: 'Cross tenant attempt',
  tenant_id: '10000000-0000-4000-8000-000000000002',
});
assert.notEqual(unauthorizedInsert.error, null, 'Direct cross-tenant writes must fail.');

runSql(
  `insert into public.support_cases (
    tenant_id,
    case_number,
    customer_account_id,
    customer_user_id,
    created_by_membership_id,
    reported_category,
    subject,
    description
  )
  select
    '10000000-0000-4000-8000-000000000001',
    'CROSS-TENANT-FK',
    '33000000-0000-4000-8000-000000000003',
    account.user_id,
    '22000000-0000-4000-8000-000000000001',
    'OTHER',
    'Cross tenant database attempt',
    'The composite foreign key must reject this privileged cross-tenant insert.'
  from public.customer_accounts as account
  where account.id = '33000000-0000-4000-8000-000000000003';`,
  false,
);
runSql(
  `update public.audit_events
   set metadata = metadata || '{"tampered":true}'::jsonb
   where resource_type = 'SUPPORT_CASE' and resource_id = '${created.caseId}';`,
  false,
);
runSql(
  `insert into public.support_cases (
    tenant_id,
    case_number,
    customer_account_id,
    customer_user_id,
    created_by_membership_id,
    reported_category,
    ai_condition,
    subject,
    description,
    submitted_at
  )
  select
    account.tenant_id,
    'FUTURE-STATE',
    account.id,
    account.user_id,
    '22000000-0000-4000-8000-000000000001',
    'OTHER',
    'UNVERIFIED_PROVIDER',
    'Invalid provider condition attempt',
    'The database must reject unregistered model and provider condition labels.',
    clock_timestamp()
  from public.customer_accounts as account
  where account.id = '33000000-0000-4000-8000-000000000001';`,
  false,
);

process.stdout.write(
  'Phase 2 auth, conversation, agent-boundary, approval, exactly-once action, MFA, revocation, RLS, idempotency, rate-limit, audit, and rollback checks passed.\n',
);
