export const resetFixtureMfaFactors = async ({ admin, userId }) => {
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error !== null) throw new Error('Could not list the local fixture MFA factors.');

  let deleted = 0;
  for (const factor of data.factors) {
    const { error: deleteError } = await admin.auth.admin.mfa.deleteFactor({
      id: factor.id,
      userId,
    });
    if (deleteError !== null) throw new Error('Could not reset the local fixture MFA factors.');
    deleted += 1;
  }

  return { deleted };
};
