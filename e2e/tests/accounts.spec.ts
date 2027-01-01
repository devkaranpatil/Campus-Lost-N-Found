import { expect, test } from '@playwright/test';
import { sql } from '../db';
import { PASSWORD, answerDns, callbackLinkFor, confirmationLinkFor, emailFor, makeAccount, openAs, signIn } from './helpers';

test('account settings: rename, alert preferences, change password', async ({ page }) => {
  await signIn(page, 'Priya');

  await page.goto('/account');
  await page.locator('#name').fill('Priya Kulkarni');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText('Name updated.')).toBeVisible();

  // Saved details fill in new requests.
  await page.locator('#saved-roll').fill('21CS077');
  await page.locator('#saved-contact').fill('9876511111');
  await page.getByRole('button', { name: 'Save details' }).click();
  await expect(page.getByText('Details saved.')).toBeVisible();
  await page.goto('/ask');
  await expect(page.locator('#roll_number')).toHaveValue('21CS077');
  await expect(page.locator('#contact_number')).toHaveValue('9876511111');

  await page.goto('/account?tab=notifications');
  const pushToggle = page.getByLabel('Push: Something changes on a request');
  await expect(pushToggle).toBeChecked();
  await pushToggle.uncheck();
  await page.reload();
  await expect(page.getByLabel('Push: Something changes on a request')).not.toBeChecked();

  await page.goto('/account');
  await page.getByRole('button', { name: 'Security' }).click();
  await page.locator('#currentPassword').fill('password123');
  await page.locator('#newPassword').fill('changed-pass-1');
  await page.locator('#confirmNewPassword').fill('changed-pass-1');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed. Other devices have been signed out.')).toBeVisible();

  // This device stays signed in with the new tokens.
  await page.goto('/account');
  await expect(page.locator('#name')).toHaveValue('Priya Kulkarni');
});

test('appearance settings stay on this device', async ({ page }) => {
  await signIn(page, 'Themed');
  await page.goto('/account?tab=appearance');
  await page.getByRole('radio', { name: 'Dark' }).click();
  await page.getByRole('radio', { name: 'Large', exact: true }).click();
  await page.getByLabel(/Less motion/).check();
  await page.reload();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(html).toHaveAttribute('data-text', 'large');
  await expect(html).toHaveAttribute('data-motion', 'less');
});

test('staff names are locked, because the log refers to them', async ({ browser }) => {
  const guard = await openAs(browser, 'Nameguard', 'GUARD');
  await guard.goto('/account');
  await expect(guard.locator('#name')).toBeDisabled();
  await guard.getByRole('button', { name: 'Privacy and data' }).click();
  await expect(guard.getByRole('heading', { name: 'Your data' })).toBeVisible();
  await expect(guard.getByRole('heading', { name: 'Delete account' })).toHaveCount(0);
});

test('sign up, confirm by email, and land on your requests', async ({ page }) => {
  await answerDns(page, { Status: 0, Answer: [{ type: 15, data: '10 mail.e2e.test.' }] });
  await page.goto('/register');
  await page.locator('#name').fill('Fiona Finder');
  await page.locator('#email').fill(emailFor('Fiona'));
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#confirmPassword').fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/\/login\?registered=/);
  await expect(page.getByRole('status')).toContainText('Check your inbox');
  await expect(page.getByRole('button', { name: 'Resend the link' })).toHaveCSS('cursor', 'pointer');
  // Signing in too early offers a new link.
  await page.locator('#email').fill(emailFor('Fiona'));
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('confirm your email first');
  await expect(page.getByRole('button', { name: 'Resend the link' })).toBeVisible();
  await page.goto(await confirmationLinkFor(emailFor('Fiona')));
  await expect(page.getByText(/Your email is confirmed/)).toBeVisible();
  await page.getByRole('link', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/requests$/);
  await expect(page.getByText('No requests yet')).toBeVisible();
});

test('a student can leave, and the login no longer opens their records', async ({ page }) => {
  await makeAccount('Leaver');
  await signIn(page, 'Leaver');
  await page.goto('/account?tab=privacy');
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
  // The sign-in page has an #email too, so wait until it is gone.
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await page.locator('#email').fill('nobody@e2e.test');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText(/If an account exists for that email/)).toBeVisible();
  await page.goto(`/verify-email?token=${'0'.repeat(64)}`);
  await expect(page.getByText('This verification link is invalid or has expired')).toBeVisible();
  await page.locator('#resend-email').fill('nobody@e2e.test');
  await page.getByRole('button', { name: 'Send a new link' }).click();
  await expect(page.getByText(/the link arrives in a minute/)).toBeVisible();
});

test('sign-up questions a mistyped address and refuses a domain without email', async ({ page }) => {
  await answerDns(page, { Status: 3 });
  await page.goto('/register');
  await page.locator('#name').fill('Typo Tester');
  await page.locator('#email').fill('typo@gmial.com');
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#confirmPassword').fill(PASSWORD);
  await page.getByRole('button', { name: /Create my account/ }).click();
  await page.getByRole('button', { name: 'typo@gmail.com' }).click();
  await expect(page.locator('#email')).toHaveValue('typo@gmail.com');
  await page.locator('#email').fill('someone@no-such-college.example');
  await page.getByRole('button', { name: /Create my account/ }).click();
  await expect(page.getByText("no-such-college.example can't receive email.")).toBeVisible();
  await expect(page).toHaveURL(/\/register$/);
});

test('only the sign-in providers that are set up get a button', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Continue with/ })).toHaveCount(0);
  await page.route('**/auth/v1/settings', (route) => route.fulfill({ json: { external: { google: true, facebook: true, apple: true } } }));
  for (const [name, id] of [['Google', 'google'], ['Facebook', 'facebook'], ['Apple', 'apple']]) {
    await page.goto(name === 'Google' ? '/register' : '/login');
    await page.route('**/auth/v1/authorize**', (route) => route.fulfill({ body: 'provider page' }));
    await page.getByRole('button', { name: `Continue with ${name}` }).click();
    await page.waitForURL(/authorize/);
    const sent = new URL(page.url()).searchParams;
    expect(sent.get('provider')).toBe(id);
    expect(sent.get('redirect_to')).toMatch(/\/auth\/callback$/);
  }
  await page.goto('/auth/callback#error=access_denied&error_description=User+denied');
  await expect(page.getByRole('alert')).toHaveText('Sign-in was cancelled.');
});

test('someone without a password joins, sets one, and can leave', async ({ page }) => {
  // Comes back from the provider with a session, no campus profile and no password.
  await page.goto(await callbackLinkFor('Gita'));
  await expect(page).toHaveURL(/\/requests$/);
  await sql`update auth.users set encrypted_password = '' where email = ${emailFor('Gita')}`;
  await page.goto('/account?tab=privacy');
  await expect(page.getByLabel('Type DELETE to confirm')).toBeVisible();
  await page.goto('/account?tab=security');
  await page.locator('#newPassword').fill(PASSWORD);
  await page.locator('#confirmNewPassword').fill(PASSWORD);
  await expect(page.locator('#currentPassword')).toHaveCount(0);
  await page.getByRole('button', { name: 'Set password' }).click();
  await expect(page.getByText('Password set. Other devices have been signed out.')).toBeVisible();
  await expect(page.locator('#currentPassword')).toBeVisible();
  await sql`update auth.users set encrypted_password = '' where email = ${emailFor('Gita')}`;
  await page.goto('/account?tab=privacy');
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await sql`select 1 from campus.profiles where email = ${emailFor('Gita')}`).toHaveLength(0);
});
