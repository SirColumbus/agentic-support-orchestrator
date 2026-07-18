import { spawnSync } from 'node:child_process';

import { createClient } from '@supabase/supabase-js';
import { isLocalSupabaseUrl } from '@aso/config/fixture-password';

import { reconcileStableFixturePasswords } from './fixture-auth-reconciliation.mjs';
import { requireFixturePassword } from './local-fixture-password.mjs';
import { stableFixtures } from './phase-2-stable-fixtures.mjs';

const main = async () => {
  const fixturePassword = requireFixturePassword();
  const status = spawnSync('supabase', ['status', '-o', 'env'], {
    encoding: 'utf8',
    env: process.env,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (status.status !== 0 || typeof status.stdout !== 'string') {
    throw new Error('Local Supabase status is unavailable. Start Supabase first.');
  }

  const values = new Map(
    status.stdout
      .split(/\r?\n/u)
      .map((line) => line.match(/^([A-Z_]+)="?([^"\r\n]*)"?$/u))
      .filter((match) => match !== null)
      .map((match) => [match[1], match[2]]),
  );
  const apiUrl = values.get('API_URL');
  const databaseUrl = values.get('DB_URL');
  const serviceRoleKey = values.get('SERVICE_ROLE_KEY');
  if (
    apiUrl === undefined ||
    databaseUrl === undefined ||
    serviceRoleKey === undefined ||
    !isLocalSupabaseUrl(apiUrl)
  ) {
    throw new Error('Local Supabase did not provide the required fixture endpoints.');
  }

  const admin = createClient(apiUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const result = await reconcileStableFixturePasswords({
    admin,
    databaseUrl,
    fixturePassword,
    fixtures: stableFixtures,
    requireAll: true,
  });

  process.stdout.write(
    `Local fixture authentication verified: ${result.checked} stable identities checked, ${result.updated} reconciled.\n`,
  );
};

try {
  await main();
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'Fixture authentication failed.'}\n`,
  );
  process.exitCode = 1;
}
