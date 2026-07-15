export const PASSWORD_MINIMUM_LENGTH = 8;

export const PASSWORD_POLICY_MESSAGE =
  'Use at least 8 characters, including an uppercase letter, a number, and a special character.';

export const passwordMeetsPolicy = (password: string): boolean =>
  password.length >= PASSWORD_MINIMUM_LENGTH &&
  /[A-Z]/u.test(password) &&
  /[0-9]/u.test(password) &&
  /[^A-Za-z0-9]/u.test(password);
