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

test.describe.configure({ mode: 'serial' });

let customerCaseUrl = '';
let staffMfaSecret = '';
const customerEmail = 'northstar.customer.a@fixtures.example.test';
const recoveryEmail = 'northstar.recovery@fixtures.example.test';
const agentEmail = 'northstar.agent@fixtures.example.test';
const caseSubject = 'Browser verified delivery case';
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
  await expect(page).toHaveURL(/\/#my-cases$/u);
  expect(passwordUpdateRequests).toHaveLength(1);
});

test('administrator invitation activates an agent through the email link', async ({ page }) => {
  const invitedEmail = 'northstar.browser.invited@fixtures.example.test';
  const invitedName = 'Browser Invite Agent';
  await signIn(page, 'northstar.admin@fixtures.example.test', '/northstar/admin/members');
  await completeMfa(page, /\/northstar\/admin\/members$/u);

  await page.getByLabel('Full name').fill(invitedName);
  await page.getByLabel('Email address').fill(invitedEmail);
  await page.getByLabel('Role').selectOption('agent');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText(invitedName)).toBeVisible();

  const inviteLink = await localMailLink(page.request, invitedEmail, 'invited');
  await page.getByRole('button', { name: 'Sign out' }).click();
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

test('customer creates a case and write boundaries return controlled errors', async ({
  page,
}, testInfo) => {
  await signIn(page, customerEmail, '/?support=open');
  await expect(page).toHaveURL(/\/\?support=open$/u);
  const browserErrors = monitorBrowserErrors(page);

  await expect(page.getByRole('dialog', { name: 'Tell us what happened' })).toBeVisible();
  await page.getByLabel('What do you need help with?').fill('short');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.form-alert')).toContainText('at least 10 characters');

  await page
    .getByLabel('What do you need help with?')
    .fill('My order tracking stopped updating four business days ago.');
  await page.getByLabel('Best matching category').selectOption('DELIVERY_OR_ORDER_ISSUE');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Subject').fill(caseSubject);
  await page.getByLabel('Order or transaction reference').fill('BROWSER-ORDER-1001');
  await page
    .getByLabel('Anything else we should know?')
    .fill('The carrier page still shows the same fictional depot scan.');
  await page.getByRole('button', { name: 'Review case' }).click();
  await page.getByRole('button', { name: 'Submit case' }).click();
  await expect(page.getByText('Case created')).toBeVisible();
  await page.getByRole('link', { name: 'View case' }).click();
  await expect(page.locator('.status-pill')).toHaveText('Submitted');
  await expect(page.getByText('Manual triage · AI disabled')).toBeVisible();
  customerCaseUrl = page.url();
  await attachScreenshot(page, testInfo, 'desktop-customer-case');

  await page.getByLabel('Add a message').fill('Customer browser message for the support timeline.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Customer browser message for the support timeline.')).toBeVisible();
  await expect(page.getByText(internalNote)).toHaveCount(0);

  const csrfCookie = (await page.context().cookies()).find((cookie) => cookie.name === 'aso-csrf');
  expect(csrfCookie).toBeDefined();
  const request = page.context().request;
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

  await page.getByRole('link', { name: 'My cases' }).click();
  await expect(page).toHaveURL(/\/#my-cases$/u);
  await expect(page.getByRole('link', { name: new RegExp(caseSubject, 'u') })).toBeVisible();
  await attachScreenshot(page, testInfo, 'desktop-my-cases');
  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);
  expect(browserErrors).toEqual([]);
});

test('staff and customer complete the manual information and resolution workflow', async ({
  page,
}, testInfo) => {
  expect(customerCaseUrl).not.toBe('');
  await signIn(page, agentEmail, '/northstar/operations');
  staffMfaSecret = await completeMfa(page, /\/northstar\/operations$/u);
  await page.getByLabel('Status').selectOption('SUBMITTED');
  await page.getByLabel('Category').selectOption('DELIVERY_OR_ORDER_ISSUE');
  await page.getByRole('button', { name: 'Apply filter' }).click();
  await expect(page.getByRole('link', { name: new RegExp(caseSubject, 'u') })).toBeVisible();
  await attachScreenshot(page, testInfo, 'desktop-operations-inbox');
  await page.getByRole('link', { name: new RegExp(caseSubject, 'u') }).click();
  await page.getByRole('button', { name: 'Claim case' }).click();
  await expect(page.locator('.status-pill')).toHaveText('In review');

  await page.getByLabel('Internal note').fill(internalNote);
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText(internalNote)).toBeVisible();
  await page
    .getByLabel('Specific information needed')
    .fill('Please confirm the fictional delivery postcode for this browser test.');
  await page.getByRole('button', { name: 'Send request' }).click();
  await expect(page.locator('.status-pill')).toHaveText('Needs information');
  await attachScreenshot(page, testInfo, 'desktop-operations-case');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/u);
  await signIn(page, customerEmail, customerCaseUrl.replace('http://127.0.0.1:3000', ''));
  await expect(page).toHaveURL(customerCaseUrl);
  await expect(page.locator('.status-pill')).toHaveText('Needs information');
  await expect(page.getByText(internalNote)).toHaveCount(0);
  await expect(
    page.getByText('Please confirm the fictional delivery postcode for this browser test.'),
  ).toBeVisible();
  await page
    .getByLabel('Your response')
    .fill('The fictional delivery postcode is NS1 4RT for this browser test.');
  await page.getByRole('button', { name: 'Provide information' }).click();
  await expect(page.locator('.status-pill')).toHaveText('Submitted');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/u);
  await signIn(
    page,
    agentEmail,
    customerCaseUrl.replace('/support/', '/operations/').replace('http://127.0.0.1:3000', ''),
  );
  await completeMfa(page, /\/northstar\/operations\/cases\//u, staffMfaSecret);
  await page.getByRole('button', { name: 'Claim case' }).click();
  await expect(page.locator('.status-pill')).toHaveText('In review');
  await page.getByLabel('Customer-visible message').fill(customerVisibleMessage);
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText(customerVisibleMessage)).toBeVisible();
  await page.getByLabel('Reason').selectOption('ANSWERED');
  await page
    .getByLabel('Customer-safe summary')
    .fill('Support answered the delivery question after manual browser review.');
  await page.getByRole('button', { name: 'Close case' }).click();
  await expect(page.locator('.status-pill')).toHaveText('Resolved');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/auth\/sign-in$/u);
  await signIn(page, customerEmail, customerCaseUrl.replace('http://127.0.0.1:3000', ''));
  await expect(page.locator('.status-pill')).toHaveText('Resolved');
  await expect(page.getByText(customerVisibleMessage)).toBeVisible();
  await expect(page.getByText(internalNote)).toHaveCount(0);
  await expect(
    page.getByText('Support answered the delivery question after manual browser review.'),
  ).toBeVisible();
  await attachScreenshot(page, testInfo, 'desktop-resolved-customer-case');
  await expectAccessiblePage(page);
  await expectNoHorizontalOverflow(page);
});
