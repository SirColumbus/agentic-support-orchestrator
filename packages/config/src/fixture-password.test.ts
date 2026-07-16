import { describe, expect, it } from 'vitest';

import {
  FIXTURE_PASSWORD_SETUP_MESSAGE,
  isLocalSupabaseUrl,
  resolveFixturePassword,
} from './fixture-password.js';

describe('fixture password resolution', () => {
  it('requires a persistent ignored local password outside CI', () => {
    expect(resolveFixturePassword({ ci: false })).toEqual({
      message: FIXTURE_PASSWORD_SETUP_MESSAGE,
      success: false,
    });
  });

  it('uses the persistent local password and rejects accidental shell rotation', () => {
    expect(resolveFixturePassword({ ci: false, localPassword: 'LocalDev1!' })).toEqual({
      password: 'LocalDev1!',
      source: 'local-env-file',
      success: true,
    });
    expect(
      resolveFixturePassword({
        ci: false,
        environmentPassword: 'Different1!',
        localPassword: 'LocalDev1!',
      }),
    ).toEqual({
      message:
        'Refusing to rotate local fixture identities with a different shell password. Use `npm run fixtures:configure` to change the persistent local password deliberately.',
      success: false,
    });
  });

  it('accepts a runtime-only password in CI and still enforces policy', () => {
    expect(resolveFixturePassword({ ci: true, environmentPassword: 'Disposable1!' })).toEqual({
      password: 'Disposable1!',
      source: 'ci-environment',
      success: true,
    });
    expect(resolveFixturePassword({ ci: true, environmentPassword: 'weak' }).success).toBe(false);
  });
});

describe('local Supabase fixture boundary', () => {
  it('accepts only loopback HTTP URLs with explicit ports', () => {
    expect(isLocalSupabaseUrl('http://127.0.0.1:54321')).toBe(true);
    expect(isLocalSupabaseUrl('http://localhost:54321')).toBe(true);
    expect(isLocalSupabaseUrl('https://project.supabase.co')).toBe(false);
    expect(isLocalSupabaseUrl('http://192.168.1.20:54321')).toBe(false);
    expect(isLocalSupabaseUrl('not-a-url')).toBe(false);
  });
});
