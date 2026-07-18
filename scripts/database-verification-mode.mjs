const cleanFlag = '--clean';

export const resolveDatabaseVerificationMode = ({ args, ci }) => {
  const unsupportedArgs = args.filter((argument) => argument !== cleanFlag);
  if (unsupportedArgs.length > 0) {
    throw new Error(`Unsupported database verification argument: ${unsupportedArgs[0]}`);
  }

  const cleanRequested = args.includes(cleanFlag);
  if (cleanRequested && ci !== 'true') {
    throw new Error(
      'Clean database verification is CI-only because it resets the target database. Use `npm run db:verify` for a non-destructive local check or `npm run db:reset` when an intentional local reset is required.',
    );
  }

  return cleanRequested ? 'clean' : 'non-destructive';
};
