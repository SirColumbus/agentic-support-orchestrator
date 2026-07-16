import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const environmentFile = path.join(repositoryRoot, '.env.local');

try {
  process.loadEnvFile(environmentFile);
} catch (error) {
  if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
    process.stderr.write('Local environment file could not be loaded.\n');
    process.exit(1);
  }
}

const targets = {
  web: {
    args: [path.join(repositoryRoot, 'node_modules/next/dist/bin/next'), 'dev'],
    cwd: path.join(repositoryRoot, 'apps/web'),
  },
  worker: {
    args: ['--import', 'tsx', path.join(repositoryRoot, 'apps/worker/src/index.ts')],
    cwd: repositoryRoot,
  },
};

const requestedTarget = process.argv[2];
const target = targets[requestedTarget];

if (target === undefined) {
  process.stderr.write('Expected one local runtime target: web or worker.\n');
  process.exit(2);
}

const localDefaults = {
  APP_ENV: 'local',
  APP_ORIGIN: 'http://127.0.0.1:3000',
  APP_REVISION: 'local',
  APP_VERSION: '0.1.0',
  LOG_LEVEL: 'info',
  NEXT_PUBLIC_APP_ENV: 'local',
  PORT: '3000',
};

for (const [name, value] of Object.entries(localDefaults)) {
  process.env[name] ??= value;
}

const needsWebSupabase =
  requestedTarget === 'web' &&
  (process.env['NEXT_PUBLIC_SUPABASE_URL'] === undefined ||
    process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] === undefined ||
    process.env['SUPABASE_SERVICE_ROLE_KEY'] === undefined);
const needsWorkerDatabase =
  requestedTarget === 'worker' &&
  process.env['WORKER_JOB_MODE'] === 'enabled' &&
  process.env['DATABASE_URL'] === undefined;

if (needsWebSupabase || needsWorkerDatabase) {
  const status = spawnSync('supabase', ['status', '-o', 'env'], {
    cwd: repositoryRoot,
    encoding: 'utf8',
    env: process.env,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  if (status.status !== 0 || typeof status.stdout !== 'string') {
    process.stderr.write('Local Supabase credentials are unavailable. Start Supabase first.\n');
    process.exit(1);
  }
  const values = new Map(
    status.stdout
      .split(/\r?\n/u)
      .map((line) => line.match(/^([A-Z_]+)="?([^"\r\n]*)"?$/u))
      .filter((match) => match !== null)
      .map((match) => [match[1], match[2]]),
  );
  if (requestedTarget === 'web') {
    process.env['NEXT_PUBLIC_SUPABASE_URL'] ??= values.get('API_URL');
    process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY'] ??= values.get('ANON_KEY');
    process.env['SUPABASE_SERVICE_ROLE_KEY'] ??= values.get('SERVICE_ROLE_KEY');
  } else {
    process.env['DATABASE_URL'] ??= values.get('DB_URL');
  }
}

const child = spawn(process.execPath, target.args, {
  cwd: target.cwd,
  env: process.env,
  stdio: 'inherit',
});

let stopping = false;

child.on('error', () => {
  process.stderr.write(`${requestedTarget} process could not start.\n`);
  process.exitCode = 1;
});
child.on('exit', (code, signal) => {
  process.exitCode = stopping ? 0 : signal === null ? (code ?? 1) : 1;
});

process.once('SIGINT', () => {
  stopping = true;
  child.kill('SIGINT');
});
process.once('SIGTERM', () => {
  stopping = true;
  child.kill('SIGTERM');
});
