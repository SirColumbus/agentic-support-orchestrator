const isMigrationRow = (value) =>
  typeof value === 'object' &&
  value !== null &&
  typeof value.local === 'string' &&
  typeof value.remote === 'string';

export const parseMigrationParity = (output) => {
  let parsed;
  try {
    parsed = JSON.parse(output);
  } catch {
    throw new Error('Database migration state could not be parsed.');
  }

  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    !('migrations' in parsed) ||
    !Array.isArray(parsed.migrations) ||
    !parsed.migrations.every(isMigrationRow)
  ) {
    throw new Error('Database migration state has an unexpected shape.');
  }

  const mismatches = parsed.migrations.filter(
    (migration) => migration.local.length === 0 || migration.remote !== migration.local,
  );
  if (mismatches.length > 0) {
    const identifiers = mismatches
      .map((migration) => migration.local || migration.remote || 'unknown')
      .join(', ');
    throw new Error(
      `Database migration state does not match this checkout: ${identifiers}. Use an isolated local stack for this branch or intentionally reset the correct local project before retrying.`,
    );
  }

  return { migrationCount: parsed.migrations.length };
};
