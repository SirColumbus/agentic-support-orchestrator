import { expect, test } from '@playwright/test';

import {
  attachScreenshot,
  expectAccessiblePage,
  expectNoHorizontalOverflow,
  signIn,
} from './support';

test('mobile help, authentication, and empty customer cases remain usable', async ({
  page,
}, testInfo) => {
  await page.goto('/');
  await expectNoHorizontalOverflow(page);
  await attachScreenshot(page, testInfo, 'mobile-help-center');

  await page.getByRole('button', { name: 'Open support panel' }).click();
  const drawer = page.getByRole('dialog', { name: 'Get help from Northstar Support' });
  await expect(drawer).toBeVisible();
  const drawerBox = await drawer.boundingBox();
  expect(drawerBox).not.toBeNull();
  expect((drawerBox?.x ?? 0) + (drawerBox?.width ?? 0)).toBeLessThanOrEqual(390);
  await expectNoHorizontalOverflow(page);
  await attachScreenshot(page, testInfo, 'mobile-help-drawer');
  await page.keyboard.press('Escape');

  await page.goto('/auth/sign-in');
  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);
  await attachScreenshot(page, testInfo, 'mobile-sign-in');

  await signIn(page, 'northstar.customer.b@fixtures.example.test', '/#my-cases');
  await expect(page).toHaveURL(/\/#my-cases$/u);
  await expect(page.getByRole('heading', { name: 'My cases' })).toBeVisible();
  await expect(page.getByText('No cases yet')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await attachScreenshot(page, testInfo, 'mobile-empty-cases');

  await page.goto('/northstar/support/cases/not-a-uuid');
  await expect(
    page.getByRole('heading', { name: 'We could not load this workspace' }),
  ).toBeVisible();
  await attachScreenshot(page, testInfo, 'mobile-controlled-error');
});
