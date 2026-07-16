import { readFileSync, renameSync, writeFileSync } from 'node:fs';

import { PASSWORD_POLICY_MESSAGE, passwordMeetsPolicy } from '@aso/config/password-policy';

import { localEnvironmentFile } from './local-fixture-password.mjs';

const readSecret = (prompt) =>
  new Promise((resolve, reject) => {
    if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
      reject(new Error('Fixture password configuration requires an interactive terminal.'));
      return;
    }

    process.stdout.write(prompt);
    process.stdin.setEncoding('utf8');
    process.stdin.setRawMode(true);
    process.stdin.resume();
    let value = '';

    const finish = (error) => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.removeListener('data', onData);
      process.stdout.write('\n');
      if (error === undefined) resolve(value);
      else reject(error);
    };

    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\u0003') {
          finish(new Error('Fixture password configuration was cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          finish();
          return;
        }
        if (character === '\u007f' || character === '\b') {
          value = value.slice(0, -1);
          continue;
        }
        if (character >= ' ') value += character;
      }
    };

    process.stdin.on('data', onData);
  });

try {
  const password = await readSecret('Choose a private local fixture password: ');
  if (!passwordMeetsPolicy(password)) throw new Error(PASSWORD_POLICY_MESSAGE);
  const confirmation = await readSecret('Confirm the fixture password: ');
  if (password !== confirmation) throw new Error('The fixture passwords did not match.');

  let existing = '';
  try {
    existing = readFileSync(localEnvironmentFile, 'utf8');
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }

  const retainedLines = existing
    .split(/\r?\n/u)
    .filter((line) => !line.startsWith('PHASE2_FIXTURE_PASSWORD='));
  while (retainedLines.at(-1) === '') retainedLines.pop();
  retainedLines.push(`PHASE2_FIXTURE_PASSWORD=${JSON.stringify(password)}`, '');

  const temporaryFile = `${localEnvironmentFile}.tmp-${process.pid}`;
  writeFileSync(temporaryFile, retainedLines.join('\n'), { encoding: 'utf8', mode: 0o600 });
  renameSync(temporaryFile, localEnvironmentFile);
  process.stdout.write(
    'Private local fixture password saved in ignored .env.local. It was not printed.\n',
  );
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Configuration failed.'}\n`);
  process.exitCode = 1;
}
