import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outputPath = path.join(repositoryRoot, 'apps/web/src/types/database.generated.ts');

const result = spawnSync(
  'supabase',
  ['gen', 'types', 'typescript', '--local', '--schema', 'public'],
  {
    cwd: repositoryRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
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
  env: process.env,
  stdio: 'ignore',
});
if (formatResult.error !== undefined || formatResult.status !== 0) {
  process.stderr.write('Generated database type formatting failed.\n');
  process.exit(formatResult.status ?? 1);
}
process.stdout.write('Generated typed Supabase database contract.\n');
