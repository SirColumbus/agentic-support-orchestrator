import { spawnSync } from 'node:child_process';

import { createClient } from '@supabase/supabase-js';
import { isLocalSupabaseUrl } from '@aso/config/fixture-password';

import { resetFixtureMfaFactors } from './fixture-mfa-reset.mjs';
import { stableFixtures } from './phase-2-stable-fixtures.mjs';

const requestedEmail = process.argv[2]?.trim().toLocaleLowerCase();
const fixture = stableFixtures.find((candidate) => candidate.email === requestedEmail);
if (fixture === undefined) {
  process.stderr.write(
    'Provide the email of a stable local fixture account. Hosted and non-fixture users are not allowed.\n',
  );
  process.exit(1);
}

const status = spawnSync('supabase', ['status', '-o', 'env'], {
  encoding: 'utf8',
  env: process.env,
  stdio: ['ignore', 'pipe', 'ignore'],
});
if (status.status !== 0 || typeof status.stdout !== 'string') {
  process.stderr.write('Local Supabase status is unavailable. Start Supabase first.\n');
  process.exit(1);
}

const values = new Map(
  status.stdout
    .split(/\r?\n/u)
    .map((line) => line.match(/^([A-Z_]+)="?([^"\r\n]*)"?$/u))
    .filter((match) => match !== null)
    .map((match) => [match[1], match[2]]),
);
const apiUrl = values.get('API_URL');
const serviceRoleKey = values.get('SERVICE_ROLE_KEY');
if (apiUrl === undefined || serviceRoleKey === undefined || !isLocalSupabaseUrl(apiUrl)) {
  process.stderr.write('MFA reset is restricted to the loopback local Supabase stack.\n');
  process.exit(1);
}

const admin = createClient(apiUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

try {
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error !== null) throw new Error('Could not inspect local fixture users.');
  const user = data.users.find(
    (candidate) => candidate.email?.toLocaleLowerCase() === fixture.email,
  );
  if (user === undefined)
    throw new Error('The requested stable local fixture user does not exist.');

  const result = await resetFixtureMfaFactors({ admin, userId: user.id });
  process.stdout.write(
    `Reset ${result.deleted} MFA factor${result.deleted === 1 ? '' : 's'} for ${fixture.email}. Sign in again to enroll a new authenticator.\n`,
  );
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Local MFA reset failed.'}\n`);
  process.exitCode = 1;
}
