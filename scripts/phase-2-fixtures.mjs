import { spawnSync } from 'node:child_process';

import { createClient } from '@supabase/supabase-js';
import { isLocalSupabaseUrl } from '@aso/config/fixture-password';

import { dockerCommand } from './docker-command.mjs';
import { reconcileStableFixturePasswords } from './fixture-auth-reconciliation.mjs';
import { resolveFixturePasswordFromEnvironment } from './local-fixture-password.mjs';
import { isDisposableFixtureEmail, stableFixtures } from './phase-2-stable-fixtures.mjs';

const passwordResolution = resolveFixturePasswordFromEnvironment();
if (!passwordResolution.success) {
  process.stderr.write(`${passwordResolution.message}\n`);
  process.exit(1);
}
const fixturePassword = passwordResolution.password;
process.env['PHASE2_FIXTURE_PASSWORD'] = fixturePassword;

const status = spawnSync('supabase', ['status', '-o', 'env'], {
  encoding: 'utf8',
  env: process.env,
  stdio: ['ignore', 'pipe', 'ignore'],
});
if (status.status !== 0 || typeof status.stdout !== 'string') {
  process.stderr.write('Local Supabase status is unavailable.\n');
  process.exit(1);
}

const statusValues = new Map(
  status.stdout
    .split(/\r?\n/u)
    .map((line) => line.match(/^([A-Z_]+)="?([^"\r\n]*)"?$/u))
    .filter((match) => match !== null)
    .map((match) => [match[1], match[2]]),
);
const apiUrl = statusValues.get('API_URL');
const databaseUrl = statusValues.get('DB_URL');
const serviceRoleKey = statusValues.get('SERVICE_ROLE_KEY');
if (
  apiUrl === undefined ||
  databaseUrl === undefined ||
  serviceRoleKey === undefined ||
  !isLocalSupabaseUrl(apiUrl)
) {
  process.stderr.write('Local Supabase did not provide the required fixture endpoints.\n');
  process.exit(1);
}

const browserFixtures = [
  {
    displayName: 'Browser Nora Customer',
    email: 'northstar.customer.a@browser.fixtures.example.test',
    key: 'browserCustomerA',
    scope: 'browser',
  },
  {
    displayName: 'Browser Casey Customer',
    email: 'northstar.customer.b@browser.fixtures.example.test',
    key: 'browserCustomerB',
    scope: 'browser',
  },
  {
    displayName: 'Browser Riley Recovery',
    email: 'northstar.recovery@browser.fixtures.example.test',
    key: 'browserRecoveryCustomer',
    scope: 'browser',
  },
  {
    displayName: 'Browser Avery Agent',
    email: 'northstar.agent@browser.fixtures.example.test',
    key: 'browserAgent',
    scope: 'browser',
  },
  {
    displayName: 'Browser Bailey Agent',
    email: 'northstar.agent.b@browser.fixtures.example.test',
    key: 'browserAgentB',
    scope: 'browser',
  },
  {
    displayName: 'Browser Amara Administrator',
    email: 'northstar.admin@browser.fixtures.example.test',
    key: 'browserAdministrator',
    scope: 'browser',
  },
];

const securityFixtures = [
  {
    displayName: 'Security Nora Customer',
    email: 'northstar.customer.a@security.fixtures.example.test',
    key: 'securityCustomerA',
    scope: 'security',
  },
  {
    displayName: 'Security Casey Customer',
    email: 'northstar.customer.b@security.fixtures.example.test',
    key: 'securityCustomerB',
    scope: 'security',
  },
  {
    displayName: 'Security Harper Customer',
    email: 'harbor.customer@security.fixtures.example.test',
    key: 'securityHarborCustomer',
    scope: 'security',
  },
  {
    displayName: 'Security Avery Agent',
    email: 'northstar.agent@security.fixtures.example.test',
    key: 'securityAgent',
    scope: 'security',
  },
  {
    displayName: 'Security Bailey Agent',
    email: 'northstar.agent.b@security.fixtures.example.test',
    key: 'securityAgentB',
    scope: 'security',
  },
  {
    displayName: 'Security Priya Approver',
    email: 'northstar.approver@security.fixtures.example.test',
    key: 'securityApprover',
    scope: 'security',
  },
  {
    displayName: 'Security Amara Administrator',
    email: 'northstar.admin@security.fixtures.example.test',
    key: 'securityAdministrator',
    scope: 'security',
  },
  {
    displayName: 'Security Inactive Agent',
    email: 'northstar.inactive@security.fixtures.example.test',
    key: 'securityInactive',
    scope: 'security',
  },
];

const fixtures = [...stableFixtures, ...browserFixtures, ...securityFixtures];

const admin = createClient(apiUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const passwordReconciliation = await reconcileStableFixturePasswords({
  admin,
  databaseUrl,
  fixturePassword,
  fixtures: stableFixtures,
  requireAll: false,
});

const { data: existing, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 });
if (listError !== null) throw listError;
const disposableUsers = existing.users.filter((user) => {
  const email = user.email;
  return email !== undefined && isDisposableFixtureEmail(email);
});
const disposableUserInsertSql =
  disposableUsers.length === 0
    ? ''
    : `insert into fixture_cleanup_users (id) values ${disposableUsers
        .map((user) => `('${user.id}'::uuid)`)
        .join(', ')};`;

const clearAutomationData = spawnSync(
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
  ],
  {
    encoding: 'utf8',
    input: `begin;
    create temp table fixture_cleanup_users (id uuid primary key) on commit drop;
    ${disposableUserInsertSql}

    create temp table fixture_cleanup_memberships on commit drop as
      select membership.id
      from public.tenant_memberships as membership
      join fixture_cleanup_users as fixture_user on fixture_user.id = membership.user_id;

    create temp table fixture_cleanup_accounts on commit drop as
      select account.id
      from public.customer_accounts as account
      join fixture_cleanup_users as fixture_user on fixture_user.id = account.user_id;

    create temp table fixture_cleanup_cases on commit drop as
      select support_case.id
      from public.support_cases as support_case
      join fixture_cleanup_users as fixture_user
        on fixture_user.id = support_case.customer_user_id;

    create temp table fixture_cleanup_conversations on commit drop as
      select conversation.id
      from public.support_conversations as conversation
      join fixture_cleanup_users as fixture_user
        on fixture_user.id = conversation.customer_user_id;

    create temp table fixture_cleanup_runs on commit drop as
      select run.id
      from public.agent_runs as run
      join fixture_cleanup_conversations as conversation
        on conversation.id = run.conversation_id;

    create temp table fixture_cleanup_proposals on commit drop as
      select proposal.id
      from public.refund_proposals as proposal
      where proposal.case_id in (select id from fixture_cleanup_cases)
         or proposal.conversation_id in (select id from fixture_cleanup_conversations);

    create temp table fixture_cleanup_executions on commit drop as
      select execution.id
      from public.controlled_action_executions as execution
      join fixture_cleanup_proposals as proposal on proposal.id = execution.proposal_id;

    create temp table fixture_cleanup_resources (id uuid primary key) on commit drop;
    insert into fixture_cleanup_resources (id)
      select id from fixture_cleanup_cases
      union
      select id from fixture_cleanup_conversations
      union
      select id from fixture_cleanup_runs
      union
      select id from fixture_cleanup_proposals
      union
      select id from fixture_cleanup_executions;

    delete from pgboss.job as job
    where job.data ->> 'runId' in (select id::text from fixture_cleanup_runs)
       or job.data ->> 'executionId' in (select id::text from fixture_cleanup_executions);

    delete from public.controlled_action_executions
    where id in (select id from fixture_cleanup_executions);

    delete from public.approval_events
    where proposal_id in (select id from fixture_cleanup_proposals);

    delete from public.refund_proposals
    where id in (select id from fixture_cleanup_proposals);

    delete from public.agent_recommendations
    where conversation_id in (select id from fixture_cleanup_conversations);

    delete from public.agent_runs
    where id in (select id from fixture_cleanup_runs);

    delete from public.conversation_messages
    where conversation_id in (select id from fixture_cleanup_conversations);

    delete from public.support_conversations
    where id in (select id from fixture_cleanup_conversations);

    delete from public.information_requests
    where case_id in (select id from fixture_cleanup_cases);

    delete from public.case_messages
    where case_id in (select id from fixture_cleanup_cases);

    -- Local automation identities are recreated between runs. Disable only the append-only
    -- guard inside this transaction, delete only their scoped audit rows, and restore it before
    -- commit. Any failure rolls the trigger state and data cleanup back together.
    alter table public.audit_events disable trigger audit_events_append_only;
    delete from public.audit_events
    where resource_id in (select id from fixture_cleanup_resources)
       or resource_id in (select id from fixture_cleanup_memberships)
       or actor_membership_id in (select id from fixture_cleanup_memberships)
       or actor_user_id in (select id from fixture_cleanup_users);
    alter table public.audit_events enable trigger audit_events_append_only;

    delete from public.command_keys
    where resource_id in (select id from fixture_cleanup_resources)
       or actor_user_id in (select id from fixture_cleanup_users);

    delete from public.rate_limit_records;

    delete from public.support_cases
    where id in (select id from fixture_cleanup_cases);

    delete from public.commerce_transaction_fixtures
    where customer_account_id in (select id from fixture_cleanup_accounts);

    delete from public.customer_accounts
    where id in (select id from fixture_cleanup_accounts);

    delete from public.tenant_memberships
    where id in (select id from fixture_cleanup_memberships);
    commit;`,
    stdio: ['pipe', 'pipe', 'pipe'],
  },
);
if (clearAutomationData.status !== 0) {
  const databaseError = clearAutomationData.stderr.trim().split(/\r?\n/u).at(-1);
  process.stderr.write(
    `Fixture automation data could not be cleared${databaseError === undefined ? '.' : `: ${databaseError}`}\n`,
  );
  process.exit(1);
}

for (const user of disposableUsers) {
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error !== null) throw error;
}

const identities = new Map();
const existingByEmail = new Map(
  existing.users
    .filter((user) => typeof user.email === 'string')
    .map((user) => [user.email.toLocaleLowerCase(), user]),
);
for (const fixture of fixtures) {
  const existingUser = fixture.scope === 'demo' ? existingByEmail.get(fixture.email) : undefined;
  if (existingUser !== undefined) {
    identities.set(fixture.key, existingUser.id);
    continue;
  }
  const { data, error } = await admin.auth.admin.createUser({
    email: fixture.email,
    email_confirm: true,
    password: fixturePassword,
    user_metadata: {
      display_name: fixture.displayName,
      fixture: true,
      fixture_scope: fixture.scope,
    },
  });
  if (error !== null) throw error;
  identities.set(fixture.key, data.user.id);
}

const uuid = (key) => {
  const value = identities.get(key);
  if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/u.test(value))
    throw new Error('Invalid fixture identity.');
  return value;
};

const northstarTenantId = '10000000-0000-4000-8000-000000000001';
const harborTenantId = '10000000-0000-4000-8000-000000000002';
const membershipFixtures = [
  {
    id: '20000000-0000-4000-8000-000000000001',
    identityKey: 'demoCustomerA',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '20000000-0000-4000-8000-000000000002',
    identityKey: 'demoCustomerB',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '20000000-0000-4000-8000-000000000009',
    identityKey: 'demoRecoveryCustomer',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '20000000-0000-4000-8000-000000000003',
    identityKey: 'demoHarborCustomer',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: harborTenantId,
  },
  {
    id: '20000000-0000-4000-8000-000000000004',
    identityKey: 'demoAgent',
    role: 'agent',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '20000000-0000-4000-8000-000000000008',
    identityKey: 'demoAgentB',
    role: 'agent',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '20000000-0000-4000-8000-000000000005',
    identityKey: 'demoApprover',
    role: 'approver',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '20000000-0000-4000-8000-000000000006',
    identityKey: 'demoAdministrator',
    role: 'administrator',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '20000000-0000-4000-8000-000000000007',
    identityKey: 'demoInactive',
    role: 'agent',
    status: 'INACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '21000000-0000-4000-8000-000000000001',
    identityKey: 'browserCustomerA',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '21000000-0000-4000-8000-000000000002',
    identityKey: 'browserCustomerB',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '21000000-0000-4000-8000-000000000009',
    identityKey: 'browserRecoveryCustomer',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '21000000-0000-4000-8000-000000000004',
    identityKey: 'browserAgent',
    role: 'agent',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '21000000-0000-4000-8000-000000000008',
    identityKey: 'browserAgentB',
    role: 'agent',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '21000000-0000-4000-8000-000000000006',
    identityKey: 'browserAdministrator',
    role: 'administrator',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '22000000-0000-4000-8000-000000000001',
    identityKey: 'securityCustomerA',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '22000000-0000-4000-8000-000000000002',
    identityKey: 'securityCustomerB',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '22000000-0000-4000-8000-000000000003',
    identityKey: 'securityHarborCustomer',
    role: 'customer',
    status: 'ACTIVE',
    tenantId: harborTenantId,
  },
  {
    id: '22000000-0000-4000-8000-000000000004',
    identityKey: 'securityAgent',
    role: 'agent',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '22000000-0000-4000-8000-000000000008',
    identityKey: 'securityAgentB',
    role: 'agent',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '22000000-0000-4000-8000-000000000005',
    identityKey: 'securityApprover',
    role: 'approver',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '22000000-0000-4000-8000-000000000006',
    identityKey: 'securityAdministrator',
    role: 'administrator',
    status: 'ACTIVE',
    tenantId: northstarTenantId,
  },
  {
    id: '22000000-0000-4000-8000-000000000007',
    identityKey: 'securityInactive',
    role: 'agent',
    status: 'INACTIVE',
    tenantId: northstarTenantId,
  },
];
const customerFixtures = [
  {
    displayName: 'Nora Customer',
    id: '30000000-0000-4000-8000-000000000001',
    identityKey: 'demoCustomerA',
    referenceCode: 'NS-CUST-001',
    tenantId: northstarTenantId,
  },
  {
    displayName: 'Casey Customer',
    id: '30000000-0000-4000-8000-000000000002',
    identityKey: 'demoCustomerB',
    referenceCode: 'NS-CUST-002',
    tenantId: northstarTenantId,
  },
  {
    displayName: 'Riley Recovery',
    id: '30000000-0000-4000-8000-000000000004',
    identityKey: 'demoRecoveryCustomer',
    referenceCode: 'NS-CUST-003',
    tenantId: northstarTenantId,
  },
  {
    displayName: 'Harper Customer',
    id: '30000000-0000-4000-8000-000000000003',
    identityKey: 'demoHarborCustomer',
    referenceCode: 'HR-CUST-001',
    tenantId: harborTenantId,
  },
  {
    displayName: 'Browser Nora Customer',
    id: '32000000-0000-4000-8000-000000000001',
    identityKey: 'browserCustomerA',
    referenceCode: 'NS-BROWSER-001',
    tenantId: northstarTenantId,
  },
  {
    displayName: 'Browser Casey Customer',
    id: '32000000-0000-4000-8000-000000000002',
    identityKey: 'browserCustomerB',
    referenceCode: 'NS-BROWSER-002',
    tenantId: northstarTenantId,
  },
  {
    displayName: 'Browser Riley Recovery',
    id: '32000000-0000-4000-8000-000000000004',
    identityKey: 'browserRecoveryCustomer',
    referenceCode: 'NS-BROWSER-003',
    tenantId: northstarTenantId,
  },
  {
    displayName: 'Security Nora Customer',
    id: '33000000-0000-4000-8000-000000000001',
    identityKey: 'securityCustomerA',
    referenceCode: 'NS-SECURITY-001',
    tenantId: northstarTenantId,
  },
  {
    displayName: 'Security Casey Customer',
    id: '33000000-0000-4000-8000-000000000002',
    identityKey: 'securityCustomerB',
    referenceCode: 'NS-SECURITY-002',
    tenantId: northstarTenantId,
  },
  {
    displayName: 'Security Harper Customer',
    id: '33000000-0000-4000-8000-000000000003',
    identityKey: 'securityHarborCustomer',
    referenceCode: 'HR-SECURITY-001',
    tenantId: harborTenantId,
  },
];
const transactionFixtures = [
  {
    accountId: '30000000-0000-4000-8000-000000000001',
    amount: 12_999,
    capturedDaysAgo: 5,
    currency: 'USD',
    id: '31000000-0000-4000-8000-000000000001',
    referenceCode: 'TXN-NS-1001',
    tenantId: northstarTenantId,
  },
  {
    accountId: '30000000-0000-4000-8000-000000000002',
    amount: 7500,
    capturedDaysAgo: 3,
    currency: 'USD',
    id: '31000000-0000-4000-8000-000000000002',
    referenceCode: 'TXN-NS-2001',
    tenantId: northstarTenantId,
  },
  {
    accountId: '30000000-0000-4000-8000-000000000003',
    amount: 4500,
    capturedDaysAgo: 2,
    currency: 'GBP',
    id: '31000000-0000-4000-8000-000000000003',
    referenceCode: 'TXN-HR-1001',
    tenantId: harborTenantId,
  },
  {
    accountId: '32000000-0000-4000-8000-000000000001',
    amount: 12_999,
    capturedDaysAgo: 5,
    currency: 'USD',
    id: '41000000-0000-4000-8000-000000000001',
    referenceCode: 'TXN-NS-1001',
    tenantId: northstarTenantId,
  },
  {
    accountId: '32000000-0000-4000-8000-000000000002',
    amount: 7500,
    capturedDaysAgo: 3,
    currency: 'USD',
    id: '41000000-0000-4000-8000-000000000002',
    referenceCode: 'TXN-NS-2001',
    tenantId: northstarTenantId,
  },
  {
    accountId: '33000000-0000-4000-8000-000000000001',
    amount: 12_999,
    capturedDaysAgo: 5,
    currency: 'USD',
    id: '42000000-0000-4000-8000-000000000001',
    referenceCode: 'TXN-NS-1001',
    tenantId: northstarTenantId,
  },
  {
    accountId: '33000000-0000-4000-8000-000000000002',
    amount: 7500,
    capturedDaysAgo: 3,
    currency: 'USD',
    id: '42000000-0000-4000-8000-000000000002',
    referenceCode: 'TXN-NS-2001',
    tenantId: northstarTenantId,
  },
  {
    accountId: '33000000-0000-4000-8000-000000000003',
    amount: 4500,
    capturedDaysAgo: 2,
    currency: 'GBP',
    id: '42000000-0000-4000-8000-000000000003',
    referenceCode: 'TXN-HR-1001',
    tenantId: harborTenantId,
  },
];
const quoteSqlText = (value) => `'${value.replaceAll("'", "''")}'`;
const profileValues = fixtures
  .map((fixture) => `('${uuid(fixture.key)}', ${quoteSqlText(fixture.displayName)})`)
  .join(',\n  ');
const membershipValues = membershipFixtures
  .map(
    (fixture) =>
      `('${fixture.id}', '${fixture.tenantId}', '${uuid(fixture.identityKey)}', '${fixture.role}', '${fixture.status}', clock_timestamp(), ${fixture.status === 'INACTIVE' ? 'clock_timestamp()' : 'null'})`,
  )
  .join(',\n  ');
const customerValues = customerFixtures
  .map(
    (fixture) =>
      `('${fixture.id}', '${fixture.tenantId}', '${uuid(fixture.identityKey)}', ${quoteSqlText(fixture.displayName)}, '${fixture.referenceCode}')`,
  )
  .join(',\n  ');
const transactionValues = transactionFixtures
  .map(
    (fixture) =>
      `('${fixture.id}', '${fixture.tenantId}', '${fixture.accountId}', '${fixture.referenceCode}', 'CAPTURED', '${fixture.currency}', ${fixture.amount}, ${fixture.amount}, clock_timestamp() - interval '${fixture.capturedDaysAgo} days')`,
  )
  .join(',\n  ');

const fixtureSql = `
begin;
insert into public.tenants (id, slug, name, case_prefix, timezone, status) values
  ('${northstarTenantId}', 'northstar', 'Northstar Commerce', 'NS', 'Africa/Lagos', 'ACTIVE'),
  ('${harborTenantId}', 'harbor', 'Harbor Retail', 'HR', 'UTC', 'ACTIVE')
on conflict (id) do update set
  slug = excluded.slug,
  name = excluded.name,
  case_prefix = excluded.case_prefix,
  timezone = excluded.timezone,
  status = excluded.status,
  updated_at = clock_timestamp();

insert into public.profiles (user_id, display_name) values
  ${profileValues}
on conflict (user_id) do update set display_name = excluded.display_name, updated_at = clock_timestamp();

insert into public.tenant_memberships (id, tenant_id, user_id, role, status, activated_at, disabled_at) values
  ${membershipValues}
on conflict (id) do update set
  tenant_id = excluded.tenant_id,
  user_id = excluded.user_id,
  role = excluded.role,
  status = excluded.status,
  activated_at = excluded.activated_at,
  disabled_at = excluded.disabled_at,
  updated_at = clock_timestamp();

insert into public.customer_accounts (id, tenant_id, user_id, display_name, reference_code) values
  ${customerValues}
on conflict (id) do update set
  tenant_id = excluded.tenant_id,
  user_id = excluded.user_id,
  display_name = excluded.display_name,
  reference_code = excluded.reference_code,
  is_active = true,
  updated_at = clock_timestamp();

-- Fictional commerce snapshots used only by the local/test fixture action provider.
insert into public.commerce_transaction_fixtures (
  id,
  tenant_id,
  customer_account_id,
  reference_code,
  status,
  currency,
  captured_amount_minor,
  refundable_balance_minor,
  captured_at
) values
  ${transactionValues}
on conflict (id) do nothing;
commit;
`;

const insertFixtures = spawnSync(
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
  ],
  { encoding: 'utf8', input: fixtureSql, stdio: ['pipe', 'pipe', 'pipe'] },
);
if (insertFixtures.status !== 0) {
  process.stderr.write('Phase 2 fixture rows could not be inserted.\n');
  process.exit(1);
}

process.stdout.write(
  `Phase 2 fictional fixtures seeded: ${stableFixtures.length} stable demo identities preserved, ${passwordReconciliation.updated} drifted passwords reconciled, and ${browserFixtures.length + securityFixtures.length} disposable automation identities prepared. Password remained runtime-only.\n`,
);
