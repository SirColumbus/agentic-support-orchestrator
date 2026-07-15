import { expect, test } from '@playwright/test';

import {
  attachScreenshot,
  expectAccessiblePage,
  expectNoHorizontalOverflow,
  monitorBrowserErrors,
} from './support';

test('public help and client validation work across desktop browsers', async ({
  page,
}, testInfo) => {
  const browserErrors = monitorBrowserErrors(page);
  await page.goto('/');

  await expect(page.getByRole('link', { name: 'Northstar support home' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Account security' })).toBeVisible();
  await attachScreenshot(page, testInfo, 'desktop-help-center');
  await page.getByLabel('Search for support articles').fill('billing');
  await expect(page.getByRole('link', { name: /Charges and billing/u })).toBeVisible();
  await expect(page.getByRole('link', { name: /Orders and delivery/u })).toHaveCount(0);

  await page.getByRole('button', { name: 'Open support panel' }).click();
  const dialog = page.getByRole('dialog', { name: 'Get help from Northstar Support' });
  await expect(dialog).toBeVisible();
  await expect(page.getByPlaceholder('Ask a support question...')).toBeFocused();
  await attachScreenshot(page, testInfo, 'desktop-help-drawer');
  await page.getByRole('button', { name: 'Start over' }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByPlaceholder('Ask a support question...')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open support panel' })).toBeFocused();

  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);
  expect(browserErrors).toEqual([]);

  await page.goto('/auth/sign-in');
  await attachScreenshot(page, testInfo, 'desktop-sign-in');
  await page.getByPlaceholder('Enter your email').fill('not-an-email');
  await page.getByPlaceholder('Enter your password').fill('long-enough-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('.form-alert')).toHaveText(
    'We could not sign you in with those details.',
  );
  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);
});
