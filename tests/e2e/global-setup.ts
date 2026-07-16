import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';

import { resolveFixturePassword } from '@aso/config/fixture-password';

export default function globalSetup() {
  const localEnvironmentFile = path.resolve('.env.local');
  const resolution = resolveFixturePassword({
    ci: process.env['CI'] === 'true',
    environmentPassword: process.env['PHASE2_FIXTURE_PASSWORD'],
    localPassword:
      process.env['CI'] !== 'true' && existsSync(localEnvironmentFile)
        ? parseEnv(readFileSync(localEnvironmentFile, 'utf8'))['PHASE2_FIXTURE_PASSWORD']
        : undefined,
  });
  if (!resolution.success) throw new Error(resolution.message);
  process.env['PHASE2_FIXTURE_PASSWORD'] = resolution.password;

  const result = spawnSync('npm', ['run', 'fixtures:phase2'], {
    env: process.env,
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error('Phase 2 browser fixtures could not be prepared.');
}
