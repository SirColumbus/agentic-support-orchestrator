import { describe, expect, it } from 'vitest';

import { safeRelativePath } from './safe-relative-path';

describe('safeRelativePath', () => {
  it('accepts local application paths', () => {
    expect(safeRelativePath('/northstar/support?case=one#messages', '/workspace')).toBe(
      '/northstar/support?case=one#messages',
    );
  });

  it.each([
    null,
    '',
    '//attacker.example/path',
    'https://attacker.example/path',
    'javascript:alert(1)',
    '\\attacker.example\\path',
  ])('rejects unsafe redirect value %s', (value) => {
    expect(safeRelativePath(value, '/workspace')).toBe('/workspace');
  });
});
