import { spawn } from 'node:child_process';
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
    cwd: path.join(repositoryRoot, 'apps/worker'),
  },
};

const requestedTarget = process.argv[2];
const target = targets[requestedTarget];

if (target === undefined) {
  process.stderr.write('Expected one local runtime target: web or worker.\n');
  process.exit(2);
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
