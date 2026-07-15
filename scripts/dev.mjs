import { spawn } from 'node:child_process';

const services = [
  { name: 'web', workspace: '@aso/web' },
  { name: 'worker', workspace: '@aso/worker' },
];

const children = services.map(({ name, workspace }) => ({
  child: spawn('npm', ['run', 'dev', `--workspace=${workspace}`], {
    env: process.env,
    stdio: 'inherit',
  }),
  name,
}));

let stopping = false;

const stopAll = (signal) => {
  if (stopping) {
    return;
  }
  stopping = true;
  for (const { child } of children) {
    if (child.exitCode === null) {
      child.kill(signal);
    }
  }
};

for (const { child, name } of children) {
  child.on('error', () => {
    process.stderr.write(`${name} development process could not start.\n`);
    process.exitCode = 1;
    stopAll('SIGTERM');
  });
  child.on('exit', (code, signal) => {
    if (stopping) {
      return;
    }

    process.stderr.write(`${name} development process exited (${signal ?? String(code ?? 1)}).\n`);
    process.exitCode = code === 0 ? 0 : 1;
    stopAll('SIGTERM');
  });
}

process.once('SIGINT', () => {
  stopAll('SIGINT');
});
process.once('SIGTERM', () => {
  stopAll('SIGTERM');
});
