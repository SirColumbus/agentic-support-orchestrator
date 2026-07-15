import { spawnSync } from 'node:child_process';

const commands = {
  reset: ['db', 'reset', '--local', '--no-seed'],
  start: ['start'],
  stop: ['stop'],
};

const requestedCommand = process.argv[2];
const args = commands[requestedCommand];

if (args === undefined) {
  process.stderr.write('Expected one Supabase command: start, stop, or reset.\n');
  process.exit(2);
}

const result = spawnSync('supabase', args, {
  env: {
    ...process.env,
    DO_NOT_TRACK: '1',
    SUPABASE_TELEMETRY_DISABLED: '1',
  },
  stdio: 'inherit',
});

if (result.error !== undefined) {
  process.stderr.write('Supabase CLI could not start.\n');
}

process.exit(result.status ?? 1);
