import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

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
assert.ok(
  apiUrl !== undefined && anonKey !== undefined && isLocalSupabaseUrl(apiUrl),
  'Session persistence verification requires the loopback local Supabase stack.',
);

const seedFixtures = () => {
  const result = spawnSync('npm', ['run', 'fixtures:phase2'], {
    env: process.env,
    stdio: 'inherit',
  });
  assert.equal(result.status, 0, 'Phase 2 fixtures must seed successfully.');
};

const signIn = async (email) => {
  const client = createClient(apiUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert.equal(error, null, `Fixture sign-in failed for ${email}.`);
  assert.ok(data.user !== null, `Fixture identity was unavailable for ${email}.`);
  return { client, userId: data.user.id };
};

const cleanupStableCase = (caseId) => {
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
    ],
    {
      encoding: 'utf8',
      input: `begin;
      alter table public.audit_events disable trigger audit_events_append_only;
      delete from public.audit_events where resource_id = '${caseId}'::uuid;
      alter table public.audit_events enable trigger audit_events_append_only;
      delete from public.command_keys where resource_id = '${caseId}'::uuid;
      delete from public.support_cases where id = '${caseId}'::uuid;
      commit;`,
      stdio: ['pipe', 'ignore', 'pipe'],
    },
  );
  assert.equal(result.status, 0, 'Stable case sentinel cleanup must succeed.');
};

seedFixtures();
const stable = await signIn('northstar.agent.b@fixtures.example.test');
const disposable = await signIn('northstar.agent.b@browser.fixtures.example.test');
const stableCustomer = await signIn('northstar.customer.a@fixtures.example.test');
const otherStableCustomer = await signIn('northstar.customer.b@fixtures.example.test');
const { data: createdCase, error: createCaseError } = await stableCustomer.client.rpc(
  'app_create_case',
  {
    p_description: 'This case verifies that fixture preparation preserves normal customer data.',
    p_idempotency_key: randomUUID(),
    p_order_reference: null,
    p_reported_category: 'OTHER',
    p_subject: 'Fixture persistence verification',
    p_submit: false,
    p_tenant_slug: 'northstar',
  },
);
assert.equal(createCaseError, null, 'Stable customer case creation must succeed.');
assert.equal(typeof createdCase?.caseId, 'string', 'Stable customer case ID must be returned.');
const stableCaseId = createdCase.caseId;

try {
  seedFixtures();

  const { data: stableUser, error: stableUserError } = await stable.client.auth.getUser();
  assert.equal(
    stableUserError,
    null,
    'Stable demo identity must remain valid after fixture reseeding.',
  );
  assert.equal(stableUser.user.id, stable.userId, 'Stable demo identity ID must not change.');
  const { data: stableSessionActive, error: stableSessionError } = await stable.client.rpc(
    'app_current_session_active',
  );
  assert.equal(stableSessionError, null, 'Stable demo session check must succeed.');
  assert.equal(stableSessionActive, true, 'Stable demo session must survive fixture reseeding.');
  const { data: stableMemberships, error: stableMembershipError } = await stable.client
    .from('tenant_memberships')
    .select('role, status, tenant_id')
    .eq('user_id', stable.userId);
  assert.equal(stableMembershipError, null, 'Stable demo membership lookup must succeed.');
  assert.deepEqual(stableMemberships, [
    {
      role: 'agent',
      status: 'ACTIVE',
      tenant_id: '10000000-0000-4000-8000-000000000001',
    },
  ]);

  const { data: ownCases, error: ownCasesError } = await stableCustomer.client
    .from('support_cases')
    .select('id')
    .eq('id', stableCaseId);
  assert.equal(ownCasesError, null, 'Stable customer case lookup must succeed.');
  assert.deepEqual(ownCases, [{ id: stableCaseId }], 'Fixture reseeding must preserve own cases.');

  const { data: otherCustomerCases, error: otherCustomerCasesError } =
    await otherStableCustomer.client.from('support_cases').select('id').eq('id', stableCaseId);
  assert.equal(otherCustomerCasesError, null, 'Non-owner case lookup must deny without leaking.');
  assert.deepEqual(otherCustomerCases, [], "Customers must not see another customer's cases.");

  const { data: disposableSessionActive, error: disposableSessionError } =
    await disposable.client.rpc('app_current_session_active');
  assert.equal(disposableSessionError, null, 'Disposable session denial must be explicit.');
  assert.equal(
    disposableSessionActive,
    false,
    'Reseeding must revoke only disposable automation sessions.',
  );
  const recreatedDisposable = await signIn('northstar.agent.b@browser.fixtures.example.test');
  assert.notEqual(
    recreatedDisposable.userId,
    disposable.userId,
    'Disposable automation identity must be recreated for deterministic auth state.',
  );
} finally {
  cleanupStableCase(stableCaseId);
}

process.stdout.write(
  'Stable demo session, membership, and customer case survived fixture reseeding; ownership isolation passed and the disposable automation session was revoked as intended.\n',
);
