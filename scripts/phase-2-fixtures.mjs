import { spawnSync } from 'node:child_process';

import { createClient } from '@supabase/supabase-js';
import { isLocalSupabaseUrl } from '@aso/config/fixture-password';

import { dockerCommand } from './docker-command.mjs';
import { resolveFixturePasswordFromEnvironment } from './local-fixture-password.mjs';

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
const serviceRoleKey = statusValues.get('SERVICE_ROLE_KEY');
if (apiUrl === undefined || serviceRoleKey === undefined || !isLocalSupabaseUrl(apiUrl)) {
  process.stderr.write('Local Supabase did not provide the required fixture endpoints.\n');
  process.exit(1);
}

const fixtures = [
  {
    displayName: 'Nora Customer',
    email: 'northstar.customer.a@fixtures.example.test',
    key: 'customerA',
  },
  {
    displayName: 'Casey Customer',
    email: 'northstar.customer.b@fixtures.example.test',
    key: 'customerB',
  },
  {
    displayName: 'Riley Recovery',
    email: 'northstar.recovery@fixtures.example.test',
    key: 'recoveryCustomer',
  },
  {
    displayName: 'Harper Customer',
    email: 'harbor.customer@fixtures.example.test',
    key: 'harborCustomer',
  },
  { displayName: 'Avery Agent', email: 'northstar.agent@fixtures.example.test', key: 'agent' },
  {
    displayName: 'Bailey Agent',
    email: 'northstar.agent.b@fixtures.example.test',
    key: 'agentB',
  },
  {
    displayName: 'Priya Approver',
    email: 'northstar.approver@fixtures.example.test',
    key: 'approver',
  },
  {
    displayName: 'Amara Administrator',
    email: 'northstar.admin@fixtures.example.test',
    key: 'administrator',
  },
  {
    displayName: 'Inactive Agent',
    email: 'northstar.inactive@fixtures.example.test',
    key: 'inactive',
  },
];

const admin = createClient(apiUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const clearPhaseData = spawnSync(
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
    input: `truncate table
      pgboss.job,
      public.controlled_action_executions,
      public.approval_events,
      public.refund_proposals,
      public.commerce_transaction_fixtures,
      public.agent_recommendations,
      public.agent_runs,
      public.conversation_messages,
      public.support_conversations,
      public.audit_events,
      public.command_keys,
      public.rate_limit_records,
      public.information_requests,
      public.case_messages,
      public.support_cases,
      public.customer_accounts,
      public.tenant_memberships,
      public.tenants
    restart identity cascade;`,
    stdio: ['pipe', 'pipe', 'pipe'],
  },
);
if (clearPhaseData.status !== 0) {
  process.stderr.write('Fixture data could not be cleared.\n');
  process.exit(1);
}

const fixtureSuffix = '@fixtures.example.test';
const { data: existing, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 });
if (listError !== null) throw listError;
for (const user of existing.users) {
  if (user.email?.endsWith(fixtureSuffix) === true) {
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error !== null) throw error;
  }
}

const identities = new Map();
for (const fixture of fixtures) {
  const { data, error } = await admin.auth.admin.createUser({
    email: fixture.email,
    email_confirm: true,
    password: fixturePassword,
    user_metadata: { display_name: fixture.displayName, fixture: true },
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

const fixtureSql = `
begin;
insert into public.tenants (id, slug, name, case_prefix, timezone) values
  ('10000000-0000-4000-8000-000000000001', 'northstar', 'Northstar Commerce', 'NS', 'Africa/Lagos'),
  ('10000000-0000-4000-8000-000000000002', 'harbor', 'Harbor Retail', 'HR', 'UTC');

insert into public.profiles (user_id, display_name) values
  ('${uuid('customerA')}', 'Nora Customer'),
  ('${uuid('customerB')}', 'Casey Customer'),
  ('${uuid('recoveryCustomer')}', 'Riley Recovery'),
  ('${uuid('harborCustomer')}', 'Harper Customer'),
  ('${uuid('agent')}', 'Avery Agent'),
  ('${uuid('agentB')}', 'Bailey Agent'),
  ('${uuid('approver')}', 'Priya Approver'),
  ('${uuid('administrator')}', 'Amara Administrator'),
  ('${uuid('inactive')}', 'Inactive Agent')
on conflict (user_id) do update set display_name = excluded.display_name, updated_at = clock_timestamp();

insert into public.tenant_memberships (id, tenant_id, user_id, role, status, activated_at, disabled_at) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '${uuid('customerA')}', 'customer', 'ACTIVE', clock_timestamp(), null),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '${uuid('customerB')}', 'customer', 'ACTIVE', clock_timestamp(), null),
  ('20000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000001', '${uuid('recoveryCustomer')}', 'customer', 'ACTIVE', clock_timestamp(), null),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', '${uuid('harborCustomer')}', 'customer', 'ACTIVE', clock_timestamp(), null),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '${uuid('agent')}', 'agent', 'ACTIVE', clock_timestamp(), null),
  ('20000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000001', '${uuid('agentB')}', 'agent', 'ACTIVE', clock_timestamp(), null),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '${uuid('approver')}', 'approver', 'ACTIVE', clock_timestamp(), null),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', '${uuid('administrator')}', 'administrator', 'ACTIVE', clock_timestamp(), null),
  ('20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', '${uuid('inactive')}', 'agent', 'INACTIVE', clock_timestamp(), clock_timestamp());

insert into public.customer_accounts (id, tenant_id, user_id, display_name, reference_code) values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '${uuid('customerA')}', 'Nora Customer', 'NS-CUST-001'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '${uuid('customerB')}', 'Casey Customer', 'NS-CUST-002'),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '${uuid('recoveryCustomer')}', 'Riley Recovery', 'NS-CUST-003'),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', '${uuid('harborCustomer')}', 'Harper Customer', 'HR-CUST-001');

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
  ('31000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'TXN-NS-1001', 'CAPTURED', 'USD', 12999, 12999, clock_timestamp() - interval '5 days'),
  ('31000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000002', 'TXN-NS-2001', 'CAPTURED', 'USD', 7500, 7500, clock_timestamp() - interval '3 days'),
  ('31000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000003', 'TXN-HR-1001', 'CAPTURED', 'GBP', 4500, 4500, clock_timestamp() - interval '2 days');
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

process.stdout.write('Phase 2 fictional fixtures seeded. Password remained runtime-only.\n');
for (const fixture of fixtures) process.stdout.write(`- ${fixture.key}: ${fixture.email}\n`);
