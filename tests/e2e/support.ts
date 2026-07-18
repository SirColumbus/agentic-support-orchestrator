import { createHmac } from 'node:crypto';
import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { passwordMeetsPolicy } from '@aso/config/password-policy';

export const fixturePassword = (): string => {
  const password = process.env['PHASE2_FIXTURE_PASSWORD'];
  if (password === undefined || !passwordMeetsPolicy(password)) {
    throw new Error('Runtime fixture password is unavailable.');
  }
  return password;
};

export const monitorBrowserErrors = (page: Page) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => {
    errors.push(error.message);
  });
  return errors;
};

export const expectNoHorizontalOverflow = async (page: Page) => {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1);
};

export const expectAccessiblePage = async (page: Page) => {
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
};

export const signIn = async (page: Page, email: string, next = '/workspace') => {
  await page.goto(`/auth/sign-in?next=${encodeURIComponent(next)}`);
  await page.getByPlaceholder('Enter your email').fill(email);
  await page.getByPlaceholder('Enter your password').fill(fixturePassword());
  await page.getByRole('button', { name: 'Sign in' }).click();
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const recordString = (record: Record<string, unknown>, key: string): string | undefined => {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
};

const hasRecipient = (message: Record<string, unknown>, email: string): boolean => {
  const recipients = message['To'];
  return (
    Array.isArray(recipients) &&
    recipients.some(
      (recipient) => isRecord(recipient) && recordString(recipient, 'Address') === email,
    )
  );
};

const findLocalMailLink = async (
  request: APIRequestContext,
  email: string,
  subjectFragment: string,
): Promise<string | undefined> => {
  const listResponse = await request.get('http://127.0.0.1:54324/api/v1/messages');
  if (!listResponse.ok()) return undefined;
  const listBody: unknown = await listResponse.json();
  if (!isRecord(listBody) || !Array.isArray(listBody['messages'])) return undefined;

  const message = listBody['messages']
    .filter(isRecord)
    .filter(
      (candidate) =>
        hasRecipient(candidate, email) &&
        recordString(candidate, 'Subject')?.includes(subjectFragment) === true,
    )
    .sort((left, right) =>
      (recordString(right, 'Created') ?? '').localeCompare(recordString(left, 'Created') ?? ''),
    )[0];
  if (message === undefined) return undefined;
  const messageId = recordString(message, 'ID');
  if (messageId === undefined) return undefined;

  const detailResponse = await request.get(
    `http://127.0.0.1:54324/api/v1/message/${encodeURIComponent(messageId)}`,
  );
  if (!detailResponse.ok()) return undefined;
  const detailBody: unknown = await detailResponse.json();
  if (!isRecord(detailBody)) return undefined;
  const textBody = recordString(detailBody, 'Text');
  return textBody
    ?.match(/https?:\/\/[^\s)]+/gu)
    ?.find((candidate) => candidate.includes('/auth/v1/verify'));
};

export const localMailLink = async (
  request: APIRequestContext,
  email: string,
  subjectFragment: string,
): Promise<string> => {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        link = await findLocalMailLink(request, email, subjectFragment);
        return link;
      },
      { message: `Expected a local ${subjectFragment} email for the fictional fixture.` },
    )
    .toBeTruthy();
  if (link === undefined) throw new Error('The expected local fixture email link was unavailable.');
  return link;
};

const decodeBase32 = (value: string): Buffer => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const character of value.replaceAll('=', '').toUpperCase()) {
    const position = alphabet.indexOf(character);
    if (position < 0) throw new Error('Invalid authenticator setup key.');
    bits += position.toString(2).padStart(5, '0');
  }
  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
};

const currentTotp = (secret: string): string => {
  const counter = Math.floor(Date.now() / 30_000);
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac('sha1', decodeBase32(secret)).update(buffer).digest();
  const offset = (digest.at(-1) ?? 0) & 0x0f;
  const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, '0');
};

export const completeMfa = async (
  page: Page,
  destination: RegExp,
  knownSecret?: string,
): Promise<string> => {
  await expect(page).toHaveURL(/\/auth\/mfa/u, { timeout: 30_000 });
  await expect(page.getByLabel('Verification code')).toBeVisible();
  const displayedSecret =
    knownSecret === undefined ? await page.locator('.field-hint code').textContent() : undefined;
  const secret = knownSecret ?? displayedSecret?.trim();
  if (secret === undefined || secret.length === 0) throw new Error('MFA setup key is unavailable.');
  await page.getByLabel('Verification code').fill(currentTotp(secret));
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page).toHaveURL(destination, { timeout: 30_000 });
  return secret;
};

export const attachScreenshot = async (page: Page, testInfo: TestInfo, name: string) => {
  const outputPath = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ caret: 'initial', fullPage: true, path: outputPath });
  await testInfo.attach(name, {
    contentType: 'image/png',
    path: outputPath,
  });
  if (process.env['CI'] !== 'true' && testInfo.project.name.startsWith('chromium')) {
    const evidenceDirectory = path.resolve('docs/phase-2/evidence');
    await mkdir(evidenceDirectory, { recursive: true });
    await copyFile(outputPath, path.join(evidenceDirectory, `${name}.png`));
  }
};
