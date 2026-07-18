import { describe, expect, it } from 'vitest';

import { isDisposableFixtureEmail } from './phase-2-stable-fixtures.mjs';

describe('phase 2 fixture ownership', () => {
  it.each([
    'northstar.customer.a@browser.fixtures.example.test',
    'northstar.agent@security.fixtures.example.test',
  ])('classifies an explicit automation identity as disposable: %s', (email) => {
    expect(isDisposableFixtureEmail(email)).toBe(true);
  });

  it.each([
    'northstar.customer.a@fixtures.example.test',
    'northstar.admin.b@fixtures.example.test',
    'customer@example.test',
  ])('preserves non-automation identities by default: %s', (email) => {
    expect(isDisposableFixtureEmail(email)).toBe(false);
  });
});
