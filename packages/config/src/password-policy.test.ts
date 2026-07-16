import { describe, expect, it } from 'vitest';

import {
  PASSWORD_MINIMUM_LENGTH,
  PASSWORD_POLICY_MESSAGE,
  passwordMeetsPolicy,
} from './password-policy.js';

describe('password policy', () => {
  it('uses an eight-character minimum and describes every requirement', () => {
    expect(PASSWORD_MINIMUM_LENGTH).toBe(8);
    expect(PASSWORD_POLICY_MESSAGE).toBe(
      'Use at least 8 characters, including an uppercase letter, a number, and a special character.',
    );
  });

  it('rejects passwords missing any requested requirement', () => {
    expect(passwordMeetsPolicy('')).toBe(false);
    expect(passwordMeetsPolicy('Abc1!xy')).toBe(false);
    expect(passwordMeetsPolicy('abcdef1!')).toBe(false);
    expect(passwordMeetsPolicy('Abcdefg!')).toBe(false);
    expect(passwordMeetsPolicy('Abcdefg1')).toBe(false);
  });

  it('accepts passwords that meet exactly the requested requirements', () => {
    expect(passwordMeetsPolicy('Abcdef1!')).toBe(true);
    expect(passwordMeetsPolicy('ABCDEFG1!')).toBe(true);
  });
});
