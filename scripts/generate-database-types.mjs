import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputPath = path.join(repositoryRoot, 'apps/web/src/types/database.generated.ts');
const toolEnvironment = {
  ...process.env,
  PATH: ['/Applications/Docker.app/Contents/Resources/bin', process.env['PATH'] ?? ''].join(
    path.delimiter,
  ),
};

const status = spawnSync('supabase', ['status', '-o', 'env'], {
  cwd: repositoryRoot,
  encoding: 'utf8',
  env: toolEnvironment,
  stdio: ['ignore', 'pipe', 'ignore'],
});
const databaseUrl =
  process.env['DATABASE_URL'] ??
  (typeof status.stdout === 'string'
    ? status.stdout.match(/^DB_URL="?([^"\r\n]+)"?$/mu)?.[1]
    : undefined);

if (databaseUrl === undefined) {
  process.stderr.write('Local database URL is unavailable. Start Supabase first.\n');
  process.exit(1);
}

const result = spawnSync(
  'supabase',
  ['gen', 'types', 'typescript', '--db-url', databaseUrl, '--schema', 'public'],
  {
    cwd: repositoryRoot,
    encoding: 'utf8',
    env: {
      ...toolEnvironment,
      DO_NOT_TRACK: '1',
      SUPABASE_TELEMETRY_DISABLED: '1',
    },
    maxBuffer: 10 * 1024 * 1024,
  },
);

if (result.error !== undefined || result.status !== 0 || result.stdout.trim() === '') {
  process.stderr.write('Database type generation failed.\n');
  process.exit(result.status ?? 1);
}

mkdirSync(path.dirname(outputPath), { recursive: true });
writeFileSync(outputPath, result.stdout, { encoding: 'utf8', mode: 0o644 });
const prettierPath = path.join(repositoryRoot, 'node_modules/prettier/bin/prettier.cjs');
const formatResult = spawnSync(process.execPath, [prettierPath, '--write', outputPath], {
  cwd: repositoryRoot,
  env: toolEnvironment,
  stdio: 'ignore',
});
if (formatResult.error !== undefined || formatResult.status !== 0) {
  process.stderr.write('Generated database type formatting failed.\n');
  process.exit(formatResult.status ?? 1);
}
process.stdout.write('Generated typed Supabase database contract.\n');
