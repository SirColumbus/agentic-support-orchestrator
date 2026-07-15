import { spawnSync } from 'node:child_process';

import { PASSWORD_POLICY_MESSAGE, passwordMeetsPolicy } from '@aso/config/password-policy';

export default function globalSetup() {
  const fixturePassword = process.env['PHASE2_FIXTURE_PASSWORD'];
  if (fixturePassword === undefined || !passwordMeetsPolicy(fixturePassword)) {
    throw new Error(`PHASE2_FIXTURE_PASSWORD: ${PASSWORD_POLICY_MESSAGE}`);
  }

  const result = spawnSync('npm', ['run', 'fixtures:phase2'], {
    env: process.env,
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error('Phase 2 browser fixtures could not be prepared.');
}
