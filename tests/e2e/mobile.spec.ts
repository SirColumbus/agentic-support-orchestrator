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
  const drawer = page.getByRole('dialog', { name: 'Northstar Support' });
  await expect(drawer).toBeVisible();
  const drawerBox = await drawer.boundingBox();
  expect(drawerBox).not.toBeNull();
  expect((drawerBox?.x ?? 0) + (drawerBox?.width ?? 0)).toBeLessThanOrEqual(390);
  await expectNoHorizontalOverflow(page);
  await attachScreenshot(page, testInfo, 'mobile-help-drawer');
  await page.getByRole('button', { name: 'View chat history' }).click();
  await expect(page.getByText('Chat history', { exact: true })).toBeVisible();
  await expect(page.getByText('Sign in to view chat history')).toBeVisible();
  await page.getByRole('button', { name: 'Back to conversation' }).click();
  await page.keyboard.press('Escape');

  await page.goto('/auth/sign-in');
  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);
  await attachScreenshot(page, testInfo, 'mobile-sign-in');

  await signIn(page, 'northstar.customer.b@browser.fixtures.example.test', '/?support=history');
  await expect(page).toHaveURL(/\/\?support=history$/u);
  await expect(page.getByText('Chat history', { exact: true })).toBeVisible();
  await expect(page.getByText('No case history yet')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await attachScreenshot(page, testInfo, 'mobile-empty-cases');

  await page.evaluate(() => {
    window.sessionStorage.setItem(
      'northstar-support-conversation',
      '00000000-0000-4000-8000-000000000000',
    );
  });
  await page.goto('/?support=open');
  await expect(page.getByRole('heading', { name: 'How can we help?' })).toBeVisible();
  await expect(page.getByText('The requested resource was not found.')).toHaveCount(0);

  await page.goto('/northstar/support/cases/not-a-uuid');
  await expect(
    page.getByRole('heading', { name: 'We could not load this workspace' }),
  ).toBeVisible();
  await attachScreenshot(page, testInfo, 'mobile-controlled-error');
});
