import { Client } from 'pg';

import { isLocalPostgresUrl } from '@aso/config/fixture-password';

export const reconcileStableFixturePasswords = async ({
  admin,
  databaseUrl,
  fixturePassword,
  fixtures,
  requireAll,
}) => {
  if (!isLocalPostgresUrl(databaseUrl)) {
    throw new Error('Fixture password reconciliation requires loopback PostgreSQL.');
  }

  const { data: existing, error: listError } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (listError !== null) throw new Error('Stable fixture identities could not be inspected.');

  const existingByEmail = new Map(
    existing.users
      .filter((user) => typeof user.email === 'string')
      .map((user) => [user.email.toLocaleLowerCase(), user]),
  );
  const presentUsers = [];
  let missing = 0;
  for (const fixture of fixtures) {
    const user = existingByEmail.get(fixture.email);
    if (user === undefined) {
      missing += 1;
      continue;
    }
    presentUsers.push(user);
  }

  if (requireAll && missing > 0) {
    throw new Error('Stable fixture identities are missing. Run `npm run fixtures:phase2`.');
  }
  if (presentUsers.length === 0) return { checked: 0, missing, updated: 0 };

  const database = new Client({ connectionString: databaseUrl });
  try {
    let matches;
    try {
      await database.connect();
      matches = await database.query(
        `select id::text as id,
          encrypted_password is not null
            and encrypted_password = extensions.crypt($1, encrypted_password) as password_matches
        from auth.users
        where id = any($2::uuid[])`,
        [fixturePassword, presentUsers.map((user) => user.id)],
      );
    } catch {
      throw new Error('Stable fixture passwords could not be inspected.');
    }
    if (matches.rows.length !== presentUsers.length) {
      throw new Error('Stable fixture password inspection returned an incomplete result.');
    }

    const matchingIds = new Set(
      matches.rows.filter((row) => row.password_matches === true).map((row) => row.id),
    );
    let updated = 0;
    for (const user of presentUsers) {
      if (matchingIds.has(user.id)) continue;
      const { error } = await admin.auth.admin.updateUserById(user.id, {
        password: fixturePassword,
      });
      if (error !== null) throw new Error('A stable fixture password could not be reconciled.');
      updated += 1;
    }
    return { checked: presentUsers.length, missing, updated };
  } finally {
    await database.end();
  }
};
