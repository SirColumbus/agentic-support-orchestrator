import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import {
  attachScreenshot,
  completeMfa,
  expectAccessiblePage,
  expectNoHorizontalOverflow,
  fixturePassword,
  localMailLink,
  monitorBrowserErrors,
  signIn,
} from './support';

test.describe.configure({ mode: 'serial', timeout: 90_000 });

let customerCaseId = '';
let customerConversationUrl = '';
let staffMfaSecret = '';
const customerEmail = 'northstar.customer.a@browser.fixtures.example.test';
const recoveryEmail = 'northstar.recovery@browser.fixtures.example.test';
const agentEmail = 'northstar.agent@browser.fixtures.example.test';
const caseSubject = 'The customer explicitly requested a human support specialist.';
const internalNote = 'Internal browser verification note that customers must never see.';
const customerVisibleMessage = 'Support completed the browser-based manual review.';

test('authentication is safe and unauthenticated writes return 401', async ({ page }) => {
  await page.goto('/northstar/support/cases/not-a-uuid');
  await expect(page).toHaveURL(/\/auth\/sign-in$/u);

  await page.goto('/auth/sign-in?notice=link-expired');
  await expect(page.getByRole('status')).toContainText('invalid or has expired');

  const authRequests: string[] = [];
  const applicationAuthWrites: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'POST') return;
    if (request.url().includes('/auth/v1/token')) authRequests.push(request.url());
    if (request.url().includes('127.0.0.1:3000/api/auth')) {
      applicationAuthWrites.push(request.url());
    }
  });

  await page.getByPlaceholder('Enter your email').fill('not-an-email');
  await page.getByPlaceholder('Enter your password').fill('long-enough-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  const invalidMessage = await page.locator('#sign-in-error').textContent();
  expect(authRequests).toHaveLength(0);

  await page.getByPlaceholder('Enter your email').fill('unknown@fixtures.example.test');
  await page.getByPlaceholder('Enter your password').fill(fixturePassword());
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#sign-in-error')).toBeVisible();
  const unknownMessage = await page.locator('#sign-in-error').textContent();

  await page.getByPlaceholder('Enter your email').fill(customerEmail);
  await page.getByPlaceholder('Enter your password').fill(`${fixturePassword()}-wrong`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#sign-in-error')).toBeVisible();
  const wrongPasswordMessage = await page.locator('#sign-in-error').textContent();

  expect(invalidMessage).toBe('We could not sign you in with those details.');
  expect(unknownMessage).toBe(invalidMessage);
  expect(wrongPasswordMessage).toBe(invalidMessage);
  expect(authRequests).toHaveLength(2);
  expect(authRequests.every((url) => url.startsWith('http://127.0.0.1:54321/auth/v1/token'))).toBe(
    true,
  );
  expect(applicationAuthWrites).toEqual([]);

  await page.goto('/');
  const signedOutWrite = await page.evaluate(async () => {
    const csrf = document.cookie
      .split('; ')
      .find((entry) => entry.startsWith('aso-csrf='))
      ?.split('=')[1];
    const response = await fetch('/api/cases', {
      body: JSON.stringify({}),
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrf ?? '' },
      method: 'POST',
    });
    const body = (await response.json()) as unknown;
    return { body, status: response.status };
  });
  expect(signedOutWrite.status).toBe(401);
  expect(signedOutWrite.body).toMatchObject({
    error: { code: 'AUTHENTICATION_REQUIRED' },
    success: false,
  });

  const signedOutHistory = await page.request.get(
    '/api/support/conversations?tenantSlug=northstar',
  );
  expect(signedOutHistory.status()).toBe(401);
  await expect(signedOutHistory.json()).resolves.toMatchObject({
    error: { code: 'AUTHENTICATION_REQUIRED' },
    success: false,
  });
});

test('password recovery validates locally and completes through the email link', async ({
  page,
}) => {
  await page.goto('/auth/recover');
  const recoveryRequests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/auth/v1/recover')) {
      recoveryRequests.push(request.url());
    }
  });

  await page.getByLabel('Email address').fill('not-an-email');
  await page.getByRole('button', { name: 'Send reset instructions' }).click();
  await expect(page.locator('#recovery-error')).toHaveText('Enter a valid email address.');
  expect(recoveryRequests).toHaveLength(0);

  await page.getByLabel('Email address').fill(recoveryEmail);
  await page.getByRole('button', { name: 'Send reset instructions' }).click();
  await expect(page.locator('.form-success')).toHaveText(
    'If an account matches that address, password reset instructions are on the way.',
  );
  expect(recoveryRequests).toHaveLength(1);

  const resetLink = await localMailLink(page.request, recoveryEmail, 'Reset');
  await page.goto(resetLink);
  await expect(page).toHaveURL(/\/auth\/reset-password$/u);
  const passwordUpdateRequests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/auth/v1/user')) {
      passwordUpdateRequests.push(request.url());
    }
  });

  for (const invalidPassword of ['Ab1!', 'abcdef1!', 'Abcdefg!', 'Abcdefg1']) {
    await page.getByLabel('New password', { exact: true }).fill(invalidPassword);
    await page.getByLabel('Confirm new password', { exact: true }).fill(invalidPassword);
    await page.getByRole('button', { name: 'Save password' }).click();
    await expect(page.locator('#password-error')).toHaveText(
      'Use at least 8 characters, including an uppercase letter, a number, and a special character.',
    );
  }
  expect(passwordUpdateRequests).toHaveLength(0);

  await page.getByLabel('New password', { exact: true }).fill('Abcdef1!');
  await page.getByLabel('Confirm new password', { exact: true }).fill('Abcdef2!');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.locator('#password-error')).toHaveText(
    'Make sure both password entries match.',
  );
  expect(passwordUpdateRequests).toHaveLength(0);

  const changedPassword = `Aa1!${fixturePassword()}-changed`;
  await page.getByLabel('New password', { exact: true }).fill(changedPassword);
  await page.getByLabel('Confirm new password', { exact: true }).fill(changedPassword);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page).toHaveURL(/\/\?support=history$/u);
  expect(passwordUpdateRequests).toHaveLength(1);
});

test('administrator invitation activates an agent through the email link', async ({ page }) => {
  const invitedEmail = 'northstar.invited@browser.fixtures.example.test';
  const invitedName = 'Browser Invite Agent';
  await signIn(page, 'northstar.admin@browser.fixtures.example.test', '/northstar/admin/members');
  await completeMfa(page, /\/northstar\/admin\/members$/u);

  await page.getByLabel('Full name').fill(invitedName);
  await page.getByLabel('Email address').fill(invitedEmail);
  await page.getByLabel('Role').selectOption('agent');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText(invitedName)).toBeVisible();

  const inviteLink = await localMailLink(page.request, invitedEmail, 'invited');
  await page.locator('.operations-profile').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/u);
  await page.goto(inviteLink);
  await expect(page.getByRole('heading', { name: 'Accept your invitation' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/auth/accept-invite');
  const invitedPassword = `Aa1!${fixturePassword()}-invited`;
  await page.getByLabel('New password', { exact: true }).fill(invitedPassword);
  await page.getByLabel('Confirm new password', { exact: true }).fill(invitedPassword);
  await page.getByRole('button', { name: 'Accept invitation' }).click();
  await completeMfa(page, /\/northstar\/operations$/u);
});

test('staff console keeps its compact responsive shell', async ({ page }) => {
  await signIn(page, 'northstar.agent.b@browser.fixtures.example.test', '/northstar/operations');
  await completeMfa(page, /\/northstar\/operations$/u);

  await expect(page.getByRole('link', { name: 'Northstar Console' })).toBeVisible();
  await expect(page.getByRole('link', { exact: true, name: 'Cases' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByLabel('Status')).toBeVisible();
  await expect(page.getByLabel('Category')).toBeVisible();

  const desktopSidebar = await page.locator('.operations-sidebar').boundingBox();
  expect(desktopSidebar?.width).toBe(256);
  const profileControl = page.locator('.operations-profile');
  await profileControl.click();
  await expect(page.locator('.operations-profile-menu')).toHaveAttribute('open', '');
  const tenantSettingsLink = page.getByRole('link', { name: 'Tenant settings' });
  await expect(tenantSettingsLink).toHaveAttribute('href', '/northstar/tenant');
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  const profileFocusStyle = await profileControl.evaluate((element) => {
    element.focus();
    const style = getComputedStyle(element);
    return { backgroundColor: style.backgroundColor, outlineStyle: style.outlineStyle };
  });
  expect(profileFocusStyle).toEqual({
    backgroundColor: 'rgb(240, 240, 238)',
    outlineStyle: 'none',
  });
  const profileRow = await profileControl.boundingBox();
  const profileMenu = await page.locator('.operations-profile-menu-panel').boundingBox();
  expect(profileMenu?.x).toBeCloseTo(profileRow?.x ?? 0, 0);
  expect(profileMenu?.width).toBeCloseTo(profileRow?.width ?? 0, 0);
  expect((profileMenu?.y ?? 0) + (profileMenu?.height ?? 0)).toBeLessThan(profileRow?.y ?? 0);
  await tenantSettingsLink.click();
  await expect(page).toHaveURL(/\/northstar\/tenant$/u);
  await expect(page.getByRole('heading', { level: 1, name: 'Tenant details' })).toBeVisible();
  const detailsNavigationLink = page.getByRole('link', { exact: true, name: 'Details' });
  await expect(detailsNavigationLink).toHaveAttribute('aria-current', 'page');
  expect(
    await detailsNavigationLink.evaluate((element) => {
      const style = getComputedStyle(element);
      return {
        backgroundColor: style.backgroundColor,
        fontWeight: style.fontWeight,
        height: element.getBoundingClientRect().height,
        paddingLeft: style.paddingLeft,
      };
    }),
  ).toEqual({
    backgroundColor: 'rgb(240, 239, 236)',
    fontWeight: '400',
    height: 36,
    paddingLeft: '40px',
  });
  await expect(page.locator('.operations-settings-heading strong')).toHaveCSS('font-weight', '600');
  await expect(page.getByText('View only')).toBeVisible();
  const readOnlyFields = page.locator('.tenant-settings-fields input');
  await expect(readOnlyFields).toHaveCount(5);
  expect(
    await readOnlyFields.evaluateAll((fields) =>
      fields.every((field) => field.hasAttribute('readonly')),
    ),
  ).toBe(true);
  await expect(page.getByRole('button', { name: /save|delete|edit/u })).toHaveCount(0);
  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);

  await page.setViewportSize({ height: 844, width: 390 });
  await page.reload();
  await expect(page.getByRole('link', { name: 'Northstar Console' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Tenant details' })).toBeVisible();
  const mobileSidebar = await page.locator('.operations-sidebar').boundingBox();
  expect(mobileSidebar?.height).toBe(58);
  expect(mobileSidebar?.width).toBe(390);
  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);

  await page.goto('/harbor/tenant');
  await expect(page).toHaveURL(/\/access-denied$/u);
  await expect(page.getByRole('heading', { name: 'Access unavailable' })).toBeVisible();

  await page.goto('/northstar/operations');
  await page.locator('.operations-profile').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/u);
});

test('tenant details deny signed-out and customer access', async ({ page }) => {
  await page.goto('/northstar/tenant');
  await expect(page).toHaveURL(/\/auth\/sign-in$/u);

  await signIn(page, customerEmail, '/northstar/tenant');
  await expect(page).toHaveURL(/\/access-denied$/u, { timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Access unavailable' })).toBeVisible();
  await expect(page.getByText('Northstar Commerce')).toHaveCount(0);
});

test('customer creates a case and write boundaries return controlled errors', async ({
  browser,
  page,
}, testInfo) => {
  await signIn(page, customerEmail, '/?support=open');
  await expect(page).toHaveURL(/\/\?support=open$/u);
  const browserErrors = monitorBrowserErrors(page);

  await expect(page.getByRole('dialog', { name: 'Northstar Support' })).toBeVisible();
  await page
    .getByLabel('Message Northstar Support')
    .fill(
      'My order reference BROWSER-ORDER-1001 stopped updating. I need a human support specialist.',
    );
  await page.getByRole('button', { name: 'Send message' }).click();
  const trackableCase = page.locator('.support-case-card');
  await expect(trackableCase).toBeVisible({ timeout: 20_000 });
  await expect(trackableCase).toContainText('Status: submitted');
  await expect(trackableCase).toContainText(caseSubject);

  const historyResponse = await page.request.get('/api/support/conversations?tenantSlug=northstar');
  expect(historyResponse.ok()).toBe(true);
  const historyBody = (await historyResponse.json()) as {
    readonly data: readonly {
      readonly caseId: string;
      readonly conversationId: string;
      readonly subject: string;
    }[];
  };
  const createdHistoryItem = historyBody.data.find((item) => item.subject === caseSubject);
  expect(createdHistoryItem).toBeDefined();
  customerCaseId = createdHistoryItem?.caseId ?? '';
  customerConversationUrl = `/?support=open&conversation=${createdHistoryItem?.conversationId ?? ''}`;

  const wrongTenantHistory = await page.request.get('/api/support/conversations?tenantSlug=harbor');
  expect(wrongTenantHistory.status()).toBe(404);
  await expect(wrongTenantHistory.json()).resolves.toMatchObject({
    error: { code: 'RESOURCE_NOT_FOUND' },
    success: false,
  });

  const otherCustomerContext = await browser.newContext();
  try {
    const otherCustomerPage = await otherCustomerContext.newPage();
    await signIn(
      otherCustomerPage,
      'northstar.customer.b@browser.fixtures.example.test',
      '/?support=history',
    );
    await expect(otherCustomerPage).toHaveURL(/\/\?support=history$/u);
    const otherCustomerHistory = await otherCustomerPage.request.get(
      '/api/support/conversations?tenantSlug=northstar',
    );
    expect(otherCustomerHistory.ok()).toBe(true);
    const otherCustomerHistoryBody = (await otherCustomerHistory.json()) as {
      readonly data: readonly { readonly caseId: string; readonly subject: string }[];
    };
    expect(otherCustomerHistoryBody.data).not.toContainEqual(
      expect.objectContaining({ caseId: customerCaseId }),
    );
    expect(otherCustomerHistoryBody.data).not.toContainEqual(
      expect.objectContaining({ subject: caseSubject }),
    );
  } finally {
    await otherCustomerContext.close();
  }
  await attachScreenshot(page, testInfo, 'desktop-customer-case');

  await page
    .getByLabel('Message Northstar Support')
    .fill('Customer browser message for the support timeline.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(
    page
      .locator('.support-bubble-customer')
      .filter({ hasText: 'Customer browser message for the support timeline.' }),
  ).toBeVisible();
  await expect(page.getByText(internalNote)).toHaveCount(0);

  const csrfCookie = (await page.context().cookies()).find((cookie) => cookie.name === 'aso-csrf');
  expect(csrfCookie).toBeDefined();
  const request = page.context().request;
  const localAlias = await request.post('/api/cases', {
    data: {},
    headers: {
      origin: 'http://localhost:3000',
      'x-csrf-token': csrfCookie?.value ?? '',
    },
  });
  expect(localAlias.status()).toBe(422);
  await expect(localAlias.json()).resolves.toMatchObject({
    error: { code: 'VALIDATION_FAILED' },
  });

  const crossOrigin = await request.post('/api/cases', {
    data: {},
    headers: { origin: 'https://attacker.example', 'x-csrf-token': csrfCookie?.value ?? '' },
  });
  expect(crossOrigin.status()).toBe(403);
  await expect(crossOrigin.json()).resolves.toMatchObject({ error: { code: 'ORIGIN_REJECTED' } });

  const badCsrf = await request.post('/api/cases', {
    data: {},
    headers: { origin: 'http://127.0.0.1:3000', 'x-csrf-token': 'incorrect-token' },
  });
  expect(badCsrf.status()).toBe(403);
  await expect(badCsrf.json()).resolves.toMatchObject({ error: { code: 'CSRF_REJECTED' } });

  const invalidInput = await request.post('/api/cases/not-a-uuid/submit', {
    data: { expectedStateVersion: 1, idempotencyKey: 'not-a-uuid' },
    headers: {
      origin: 'http://127.0.0.1:3000',
      'x-csrf-token': csrfCookie?.value ?? '',
    },
  });
  expect(invalidInput.status()).toBe(422);
  await expect(invalidInput.json()).resolves.toMatchObject({
    error: { code: 'VALIDATION_FAILED' },
  });

  const missingCase = await request.post(`/api/cases/${randomUUID()}/submit`, {
    data: { expectedStateVersion: 1, idempotencyKey: randomUUID() },
    headers: {
      origin: 'http://127.0.0.1:3000',
      'x-csrf-token': csrfCookie?.value ?? '',
    },
  });
  expect(missingCase.status()).toBe(404);
  await expect(missingCase.json()).resolves.toMatchObject({
    error: { code: 'RESOURCE_NOT_FOUND' },
  });

  const oversizedInput = await request.post('/api/cases', {
    data: JSON.stringify({ value: 'x'.repeat(17_000) }),
    headers: {
      'content-type': 'application/json',
      origin: 'http://127.0.0.1:3000',
      'x-csrf-token': csrfCookie?.value ?? '',
    },
  });
  expect(oversizedInput.status()).toBe(422);
  await expect(oversizedInput.json()).resolves.toMatchObject({
    error: { code: 'VALIDATION_FAILED' },
  });

  await page.getByRole('button', { name: 'View chat history' }).click();
  await expect(page.getByText('Chat history', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(caseSubject, 'u') })).toBeVisible();
  await attachScreenshot(page, testInfo, 'desktop-my-cases');
  await page.getByRole('button', { name: 'Start a new chat' }).click();
  await expect(page.getByRole('heading', { name: 'How can we help?' })).toBeVisible();
  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);
  expect(browserErrors).toEqual([]);
});

test('staff and customer complete the manual information and resolution workflow', async ({
  page,
}, testInfo) => {
  test.slow();
  expect(customerCaseId).not.toBe('');
  expect(customerConversationUrl).not.toBe('');
  await signIn(page, agentEmail, '/northstar/operations');
  staffMfaSecret = await completeMfa(page, /\/northstar\/operations$/u);
  await page.getByLabel('Status').selectOption('SUBMITTED');
  await expect.poll(() => new URL(page.url()).searchParams.get('status')).toBe('SUBMITTED');
  await page.getByLabel('Category').selectOption('DELIVERY_OR_ORDER_ISSUE');
  await expect
    .poll(() => new URL(page.url()).searchParams.get('category'))
    .toBe('DELIVERY_OR_ORDER_ISSUE');
  await page.getByRole('searchbox', { name: 'Search cases' }).fill(caseSubject);
  await expect.poll(() => new URL(page.url()).searchParams.get('q')).toBe(caseSubject);
  await expect(page.getByRole('link', { name: new RegExp(caseSubject, 'u') })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Updated at' })).toBeVisible();
  await attachScreenshot(page, testInfo, 'desktop-operations-inbox');
  const caseIdCell = page.locator('.case-table-row td:nth-child(2)');
  const caseIdCellBox = await caseIdCell.boundingBox();
  expect(caseIdCellBox).not.toBeNull();
  const caseIdCellCenter = {
    x: (caseIdCellBox?.x ?? 0) + (caseIdCellBox?.width ?? 0) / 2,
    y: (caseIdCellBox?.y ?? 0) + (caseIdCellBox?.height ?? 0) / 2,
  };
  expect(
    await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('a')?.getAttribute('href'),
      caseIdCellCenter,
    ),
  ).toBe(`/northstar/operations/cases/${customerCaseId}`);
  await page.mouse.click(caseIdCellCenter.x, caseIdCellCenter.y);
  await expect(page).toHaveURL(`/northstar/operations/cases/${customerCaseId}`, {
    timeout: 30_000,
  });
  await page.getByRole('button', { name: 'Claim case' }).click();
  await expect(page.locator('.status-pill')).toHaveText('In review');

  await page.getByRole('button', { name: 'Internal note' }).click();
  await page.getByLabel('Internal note').fill(internalNote);
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText(internalNote)).toBeVisible();
  await page.getByRole('button', { name: 'Request info' }).click();
  await page
    .getByLabel('Specific information needed')
    .fill('Please confirm the fictional delivery postcode for this browser test.');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.locator('.status-pill')).toHaveText('Needs information');
  await attachScreenshot(page, testInfo, 'desktop-operations-case');

  await page.locator('.operations-profile').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/u);
  await signIn(page, customerEmail, customerConversationUrl);
  await expect(page).toHaveURL(customerConversationUrl);
  await expect(page.locator('.support-case-card')).toContainText('Status: needs info');
  await expect(page.getByText(internalNote)).toHaveCount(0);
  await expect(
    page.getByText('Please confirm the fictional delivery postcode for this browser test.'),
  ).toBeVisible();
  await page
    .getByLabel('Message Northstar Support')
    .fill('The fictional delivery postcode is NS1 4RT for this browser test.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.locator('.support-case-card')).toContainText('Status: submitted');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/$/u);
  await signIn(page, agentEmail, `/northstar/operations/cases/${customerCaseId}`);
  await completeMfa(page, /\/northstar\/operations\/cases\//u, staffMfaSecret);
  await page.getByRole('button', { name: 'Claim case' }).click();
  await expect(page.locator('.status-pill')).toHaveText('In review');
  await page.getByLabel('Customer-visible message').fill(customerVisibleMessage);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText(customerVisibleMessage)).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  await page.getByLabel('Reason').selectOption('ANSWERED');
  await page
    .getByLabel('Customer-safe summary')
    .fill('Support answered the delivery question after manual browser review.');
  await page.getByRole('button', { name: 'Close case' }).click();
  await expect(page.locator('.status-pill')).toHaveText('Resolved');

  await page.locator('.operations-profile').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/u);
  await signIn(page, customerEmail, customerConversationUrl);
  await expect(page.locator('.support-case-card')).toContainText('Status: resolved');
  await expect(page.getByText(customerVisibleMessage)).toBeVisible();
  await expect(page.getByText(internalNote)).toHaveCount(0);
  await expect(
    page.getByText('Support answered the delivery question after manual browser review.'),
  ).toBeVisible();
  await attachScreenshot(page, testInfo, 'desktop-resolved-customer-case');
  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);
});
