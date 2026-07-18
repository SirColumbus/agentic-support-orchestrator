import { PASSWORD_POLICY_MESSAGE, passwordMeetsPolicy } from './password-policy.js';

const isLoopbackHostname = (hostname: string): boolean =>
  ['127.0.0.1', '::1', '[::1]', 'localhost'].includes(hostname);

export const FIXTURE_PASSWORD_SETUP_MESSAGE =
  'Run `npm run fixtures:configure` once to store a private local fixture password in the ignored .env.local file.';

export type FixturePasswordResolution =
  | {
      readonly password: string;
      readonly source: 'ci-environment' | 'local-env-file';
      readonly success: true;
    }
  | { readonly message: string; readonly success: false };

export interface FixturePasswordInput {
  readonly ci: boolean;
  readonly environmentPassword?: string | undefined;
  readonly localPassword?: string | undefined;
}

const invalidPasswordMessage = `PHASE2_FIXTURE_PASSWORD: ${PASSWORD_POLICY_MESSAGE}`;

export const resolveFixturePassword = ({
  ci,
  environmentPassword,
  localPassword,
}: FixturePasswordInput): FixturePasswordResolution => {
  if (ci) {
    return environmentPassword !== undefined && passwordMeetsPolicy(environmentPassword)
      ? { password: environmentPassword, source: 'ci-environment', success: true }
      : { message: invalidPasswordMessage, success: false };
  }

  if (localPassword === undefined) {
    return { message: FIXTURE_PASSWORD_SETUP_MESSAGE, success: false };
  }
  if (!passwordMeetsPolicy(localPassword)) {
    return { message: invalidPasswordMessage, success: false };
  }
  if (environmentPassword !== undefined && environmentPassword !== localPassword) {
    return {
      message:
        'Refusing to rotate local fixture identities with a different shell password. Use `npm run fixtures:configure` to change the persistent local password deliberately.',
      success: false,
    };
  }

  return { password: localPassword, source: 'local-env-file', success: true };
};

export const isLocalSupabaseUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' && isLoopbackHostname(url.hostname) && url.port.length > 0;
  } catch {
    return false;
  }
};

export const isLocalPostgresUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (
      ['postgres:', 'postgresql:'].includes(url.protocol) &&
      isLoopbackHostname(url.hostname) &&
      url.port.length > 0
    );
  } catch {
    return false;
  }
};
