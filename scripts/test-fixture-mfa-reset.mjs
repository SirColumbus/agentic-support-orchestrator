import assert from 'node:assert/strict';

import { resetFixtureMfaFactors } from './fixture-mfa-reset.mjs';

const deleted = [];
const admin = {
  auth: {
    admin: {
      mfa: {
        deleteFactor: ({ id, userId }) => {
          deleted.push({ id, userId });
          return Promise.resolve({ data: { id }, error: null });
        },
        listFactors: () =>
          Promise.resolve({
            data: {
              factors: [
                { id: 'factor-one', status: 'verified' },
                { id: 'factor-two', status: 'unverified' },
              ],
            },
            error: null,
          }),
      },
    },
  },
};

const result = await resetFixtureMfaFactors({ admin, userId: 'fixture-user' });
assert.deepEqual(result, { deleted: 2 });
assert.deepEqual(deleted, [
  { id: 'factor-one', userId: 'fixture-user' },
  { id: 'factor-two', userId: 'fixture-user' },
]);

const failingAdmin = {
  auth: { admin: { mfa: { listFactors: () => Promise.resolve({ data: null, error: {} }) } } },
};
await assert.rejects(
  resetFixtureMfaFactors({ admin: failingAdmin, userId: 'fixture-user' }),
  /Could not list the local fixture MFA factors/u,
);

const deleteFailingAdmin = {
  auth: {
    admin: {
      mfa: {
        deleteFactor: () => Promise.resolve({ data: null, error: {} }),
        listFactors: () =>
          Promise.resolve({ data: { factors: [{ id: 'factor-one' }] }, error: null }),
      },
    },
  },
};
await assert.rejects(
  resetFixtureMfaFactors({ admin: deleteFailingAdmin, userId: 'fixture-user' }),
  /Could not reset the local fixture MFA factors/u,
);

process.stdout.write('Local fixture MFA reset removes every stale factor and fails closed.\n');
