import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

import { resolveFixturePassword } from '@aso/config/fixture-password';

export const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const localEnvironmentFile = path.join(repositoryRoot, '.env.local');

const localPassword = () => {
  if (process.env['CI'] === 'true' || !existsSync(localEnvironmentFile)) return undefined;
  return parseEnv(readFileSync(localEnvironmentFile, 'utf8'))['PHASE2_FIXTURE_PASSWORD'];
};

export const resolveFixturePasswordFromEnvironment = () =>
  resolveFixturePassword({
    ci: process.env['CI'] === 'true',
    environmentPassword: process.env['PHASE2_FIXTURE_PASSWORD'],
    localPassword: localPassword(),
  });

export const requireFixturePassword = () => {
  const resolution = resolveFixturePasswordFromEnvironment();
  if (!resolution.success) throw new Error(resolution.message);
  process.env['PHASE2_FIXTURE_PASSWORD'] = resolution.password;
  return resolution.password;
};
