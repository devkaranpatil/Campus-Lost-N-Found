import { expect, test } from '@playwright/test';
import { sql } from '../db';
import { PASSWORD, confirmationLinkFor, emailFor, makeAccount, openAs, signIn } from './helpers';

test('account settings: rename, alert preferences, change password', async ({ page }) => {
  await signIn(page, 'Priya');

  await page.goto('/account');
  await page.locator('#name').fill('Priya Kulkarni');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText('Name updated.')).toBeVisible();

  const emailToggle = page.getByLabel('Email: Something changes on a request');
  await expect(emailToggle).toBeChecked();
  await emailToggle.uncheck();
  await page.reload();
  await expect(page.getByLabel('Email: Something changes on a request')).not.toBeChecked();

  await page.locator('#currentPassword').fill('password123');
  await page.locator('#newPassword').fill('changed-pass-1');
  await page.locator('#confirmNewPassword').fill('changed-pass-1');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed. Other devices have been signed out.')).toBeVisible();

  // This device stays signed in with the new tokens.
  await page.reload();
  await expect(page.locator('#name')).toHaveValue('Priya Kulkarni');
});

test('staff names are locked, because the log refers to them', async ({ browser }) => {
  const guard = await openAs(browser, 'Nameguard', 'GUARD');
  await guard.goto('/account');
  await expect(guard.locator('#name')).toBeDisabled();
  await expect(guard.getByRole('heading', { name: 'Delete account' })).toHaveCount(0);
});

test('sign up, confirm by email, and land on your requests', async ({ page }) => {
  await page.goto('/register');
  await page.locator('#name').fill('Fiona Finder');
  await page.locator('#email').fill(emailFor('Fiona'));
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#confirmPassword').fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/\/login\?registered=/);
  await expect(page.getByRole('status')).toContainText('Check your inbox');
  await page.goto(await confirmationLinkFor(emailFor('Fiona')));
  await expect(page.getByText(/Your email is confirmed/)).toBeVisible();
  await page.getByRole('link', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/requests$/);
  await expect(page.getByText('No requests yet')).toBeVisible();
});

test('a student can leave, and the login no longer opens their records', async ({ page }) => {
  await makeAccount('Leaver');
  await signIn(page, 'Leaver');
  await page.goto('/account');
  await expect(page.getByRole('heading', { name: 'Delete account' })).toBeVisible();
  await page.waitForLoadState('networkidle'); // The page's own reads are done.
  // Checking the password must not make the app think someone just signed in.
  const profileCalls: string[] = [];
  page.on('request', (request) => { if (request.url().includes('/rest/v1/profiles')) profileCalls.push(request.method()); });
  await page.locator('#deletePassword').fill(PASSWORD);
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(profileCalls).toEqual([]);
  expect(await sql`select 1 from campus.profiles where email = ${emailFor('Leaver')}`).toHaveLength(0);
});

test('forgot password and an invalid verification link', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await page.locator('#email').fill('nobody@e2e.test');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText(/If an account exists for that email/)).toBeVisible();
  await page.goto(`/verify-email?token=${'0'.repeat(64)}`);
  await expect(page.getByText('This verification link is invalid or has expired')).toBeVisible();
});
