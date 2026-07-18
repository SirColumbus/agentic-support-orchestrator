import { spawnSync } from 'node:child_process';

import { parseMigrationParity } from './database-migration-parity.mjs';
import { resolveDatabaseVerificationMode } from './database-verification-mode.mjs';
import { dockerCommand } from './docker-command.mjs';

const projectId = 'agentic-support-orchestrator';

let verificationMode;
try {
  verificationMode = resolveDatabaseVerificationMode({
    args: process.argv.slice(2),
    ci: process.env['CI'],
  });
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'Database verification mode is invalid.'}\n`,
  );
  process.exit(2);
}

const run = (command, args, captureOutput = false) => {
  const result = spawnSync(command, args, {
    encoding: captureOutput ? 'utf8' : undefined,
    env: {
      ...process.env,
      DO_NOT_TRACK: '1',
      SUPABASE_TELEMETRY_DISABLED: '1',
    },
    stdio: captureOutput ? 'pipe' : 'inherit',
  });

  if (result.error !== undefined || result.status !== 0) {
    process.stderr.write(`Database verification command failed: ${command} ${args.join(' ')}\n`);
    process.exit(result.status ?? 1);
  }

  return captureOutput ? result.stdout.trim() : '';
};

if (verificationMode === 'clean') {
  run('supabase', ['db', 'reset', '--local', '--no-seed']);
}
run('supabase', ['db', 'lint', '--local', '--level', 'error', '--fail-on', 'error']);
const migrationOutput = run(
  'supabase',
  ['migration', 'list', '--local', '--output-format', 'json'],
  true,
);
let migrationParity;
try {
  migrationParity = parseMigrationParity(migrationOutput);
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'Database migration verification failed.'}\n`,
  );
  process.exit(1);
}

const vectorExtension = run(
  dockerCommand,
  [
    'exec',
    `supabase_db_${projectId}`,
    'psql',
    '--username',
    'postgres',
    '--dbname',
    'postgres',
    '--tuples-only',
    '--no-align',
    '--command',
    "select extname from pg_extension where extname = 'vector';",
  ],
  true,
);

if (vectorExtension !== 'vector') {
  process.stderr.write('Database verification failed: pgvector is not installed.\n');
  process.exit(1);
}

process.stdout.write(
  verificationMode === 'clean'
    ? `Database verification passed: CI clean migrations applied with ${migrationParity.migrationCount} migrations in parity and pgvector exists.\n`
    : `Database verification passed without resetting data: DB lint, ${migrationParity.migrationCount} migrations in parity, and pgvector checks succeeded.\n`,
);
