import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
  'Fixture authentication verification requires the loopback local Supabase stack.',
);

const authAdmin = createClient(apiUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const email = 'northstar.customer.a@fixtures.example.test';

const reconcile = () => {
  const result = spawnSync('npm', ['run', 'fixtures:auth:reconcile'], {
    encoding: 'utf8',
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  assert.equal(
    result.status,
    0,
    `Fixture authentication reconciliation failed: ${result.stderr.trim()}`,
  );
  return result.stdout;
};

const signIn = async () => {
  const client = createClient(apiUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  assert.equal(error, null, 'The configured stable fixture password must authenticate.');
  assert.ok(data.user !== null, 'The stable fixture identity must be returned.');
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
  assert.equal(result.status, 0, 'Fixture authentication sentinel cleanup must succeed.');
};

reconcile();
const stableCustomer = await signIn();
const { data: createdCase, error: createCaseError } = await stableCustomer.client.rpc(
  'app_create_case',
  {
    p_description: 'This case verifies password reconciliation without deleting customer data.',
    p_idempotency_key: randomUUID(),
    p_order_reference: null,
    p_reported_category: 'OTHER',
    p_subject: 'Fixture authentication reconciliation',
    p_submit: false,
    p_tenant_slug: 'northstar',
  },
);
assert.equal(createCaseError, null, 'The authentication sentinel case must be created.');
assert.equal(
  typeof createdCase?.caseId,
  'string',
  'The authentication sentinel case ID is required.',
);
const stableCaseId = createdCase.caseId;

try {
  const driftedPassword = `Drift-${randomUUID()}-Aa1!`;
  const { error: driftError } = await authAdmin.auth.admin.updateUserById(stableCustomer.userId, {
    password: driftedPassword,
  });
  assert.equal(driftError, null, 'The password-drift sentinel must be installed.');

  const rejectedConfiguredPassword = createClient(apiUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error: rejectedConfiguredPasswordError } =
    await rejectedConfiguredPassword.auth.signInWithPassword({ email, password });
  assert.equal(
    rejectedConfiguredPasswordError?.code,
    'invalid_credentials',
    'The sentinel must prove drift before reconciliation.',
  );

  assert.match(
    reconcile(),
    /1 reconciled/u,
    'Exactly one drifted stable password must be repaired.',
  );
  const repairedCustomer = await signIn();
  assert.equal(
    repairedCustomer.userId,
    stableCustomer.userId,
    'Reconciliation must preserve the stable Auth user ID.',
  );
  const { data: repairedCases, error: repairedCasesError } = await repairedCustomer.client
    .from('support_cases')
    .select('id')
    .eq('id', stableCaseId);
  assert.equal(repairedCasesError, null, 'Repaired customer case lookup must succeed.');
  assert.deepEqual(
    repairedCases,
    [{ id: stableCaseId }],
    'Reconciliation must preserve existing customer cases.',
  );
  assert.match(reconcile(), /0 reconciled/u, 'A second reconciliation must be a no-op.');
} finally {
  const { error: restorePasswordError } = await authAdmin.auth.admin.updateUserById(
    stableCustomer.userId,
    { password },
  );
  assert.equal(restorePasswordError, null, 'Stable fixture password cleanup must succeed.');
  cleanupStableCase(stableCaseId);
}

process.stdout.write(
  'Fixture password drift was repaired idempotently while the stable Auth identity and customer case were preserved.\n',
);
