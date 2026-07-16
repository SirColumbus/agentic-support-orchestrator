import { spawnSync } from 'node:child_process';

import { dockerCommand } from './docker-command.mjs';

const projectId = 'agentic-support-orchestrator';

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

run('supabase', ['db', 'reset', '--local', '--no-seed']);
run('supabase', ['db', 'lint', '--local', '--level', 'error', '--fail-on', 'error']);
run('supabase', ['migration', 'list', '--local']);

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
  'Database verification passed: clean migrations applied and pgvector exists.\n',
);
