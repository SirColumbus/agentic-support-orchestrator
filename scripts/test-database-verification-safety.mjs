import assert from 'node:assert/strict';

import { parseMigrationParity } from './database-migration-parity.mjs';
import { resolveDatabaseVerificationMode } from './database-verification-mode.mjs';

assert.equal(
  resolveDatabaseVerificationMode({ args: [], ci: undefined }),
  'non-destructive',
  'Local database verification must be non-destructive by default.',
);
assert.equal(
  resolveDatabaseVerificationMode({ args: ['--clean'], ci: 'true' }),
  'clean',
  'CI must be able to request clean migration verification explicitly.',
);
assert.throws(
  () => resolveDatabaseVerificationMode({ args: ['--clean'], ci: undefined }),
  /CI-only/u,
  'A local clean-verification request must fail closed.',
);
assert.throws(
  () => resolveDatabaseVerificationMode({ args: ['--unknown'], ci: 'true' }),
  /Unsupported database verification argument/u,
  'Unknown verification modes must fail closed.',
);

assert.deepEqual(
  parseMigrationParity(
    JSON.stringify({
      migrations: [
        { local: '20260715000100', remote: '20260715000100' },
        { local: '20260716012000', remote: '20260716012000' },
      ],
    }),
  ),
  { migrationCount: 2 },
  'An exact local database and checkout migration match must pass.',
);
assert.throws(
  () =>
    parseMigrationParity(JSON.stringify({ migrations: [{ local: '', remote: '20260717010000' }] })),
  /20260717010000/u,
  'An applied migration missing from the checkout must fail verification.',
);
assert.throws(
  () =>
    parseMigrationParity(JSON.stringify({ migrations: [{ local: '20260717010000', remote: '' }] })),
  /20260717010000/u,
  'A checkout migration missing from the database must fail verification.',
);
assert.throws(
  () => parseMigrationParity('{not-json'),
  /could not be parsed/u,
  'Malformed CLI output must fail closed.',
);
assert.throws(
  () => parseMigrationParity(JSON.stringify({ migrations: [{ local: 1, remote: 1 }] })),
  /unexpected shape/u,
  'Unexpected migration output must fail closed.',
);

process.stdout.write('Database verification safety checks passed.\n');
