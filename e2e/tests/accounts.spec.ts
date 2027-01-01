import { expect, test } from '@playwright/test';
import { sql } from '../db';
import { PASSWORD, answerDns, callbackLinkFor, confirmationCodeFor, confirmationLinkFor, emailFor, makeAccount, openAs, resetCodeFor, signIn, signInCodeFor } from './helpers';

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
  await expect(pushToggle).toBeEnabled(); // It is off while the change is being saved.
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

test('sign up, type the emailed code in the popup, and land on your requests', async ({ page }) => {
  await answerDns(page, { Status: 0, Answer: [{ type: 15, data: '10 mail.e2e.test.' }] });
  await page.goto('/register');
  await page.locator('#name').fill('Fiona Finder');
  await page.locator('#email').fill(emailFor('Fiona'));
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#confirmPassword').fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  // The popup opens over the same page.
  const popup = page.getByRole('dialog', { name: 'Check your email' });
  await expect(popup).toContainText(emailFor('Fiona'));
  await expect(page).toHaveURL(/\/register$/);
  await expect(popup.getByRole('button', { name: 'Send a new code' })).toHaveCSS('cursor', 'pointer');
  await popup.getByLabel('Code from the email').fill('000000');
  await popup.getByRole('button', { name: 'Confirm' }).click();
  await expect(popup.getByRole('alert')).toContainText('wrong or has expired');
  await popup.getByLabel('Code from the email').fill(await confirmationCodeFor(emailFor('Fiona')));
  await popup.getByRole('button', { name: 'Confirm' }).click();
  await expect(page).toHaveURL(/\/requests$/);
  await expect(page.getByText('No requests yet')).toBeVisible();
});

test('signing in before confirming opens the same popup, and the emailed link still works', async ({ page }) => {
  await answerDns(page, { Status: 0, Answer: [{ type: 15, data: '10 mail.e2e.test.' }] });
  await page.goto('/register');
  await page.locator('#name').fill('Falguni Hasty');
  await page.locator('#email').fill(emailFor('Falguni'));
  await page.locator('#password').fill(PASSWORD);
  await page.locator('#confirmPassword').fill(PASSWORD);
  await page.getByRole('button', { name: /Create my account/ }).click();
  const popup = page.getByRole('dialog', { name: 'Check your email' });
  await popup.getByRole('button', { name: 'Close' }).click();
  await expect(popup).toHaveCount(0);
  await page.goto('/login');
  await page.locator('#email').fill(emailFor('Falguni'));
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(popup).toBeVisible();
  await page.goto(await confirmationLinkFor(emailFor('Falguni')));
  await expect(page.getByText(/Your email is confirmed/)).toBeVisible();
  await page.getByRole('link', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/requests$/);
});

test('a forgotten password is reset in a popup with the emailed code', async ({ page }) => {
  await makeAccount('Forgetful');
  await page.goto('/login');
  await page.getByRole('button', { name: 'Forgot your password?' }).click();
  const popup = page.getByRole('dialog', { name: 'Reset your password' });
  await popup.getByLabel('Email').fill(emailFor('Forgetful'));
  await popup.getByRole('button', { name: 'Send the code' }).click();
  await popup.getByLabel('Code from the email').fill(await resetCodeFor(emailFor('Forgetful')));
  // The same password is refused; the code has been used by then, and the popup goes on without it.
  await popup.getByLabel('New password', { exact: true }).fill(PASSWORD);
  await popup.getByLabel('Confirm new password').fill(PASSWORD);
  await popup.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(popup.getByRole('alert')).toContainText('different from the old password');
  await popup.getByLabel('New password', { exact: true }).fill('a-new-pass-1');
  await popup.getByLabel('Confirm new password').fill('a-new-pass-1');
  await popup.getByRole('button', { name: 'Save and sign in' }).click();
  await expect(page).toHaveURL(/\/requests$/);
});

test('an emailed code signs in without the password, and an unknown address gets the same answer', async ({ page }) => {
  await makeAccount('Codeuser');
  const email = emailFor('Codeuser');
  await page.goto('/register');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Email me a sign-in code' })).toHaveCount(0);
  const ask = async (address: string) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'Email me a sign-in code' }).click();
    await page.locator('#code-email').fill(address);
    await page.getByRole('button', { name: 'Send the code' }).click();
    await expect(page.getByRole('dialog')).toContainText(`If ${address} has an account, a code is on its way.`);
  };
  await ask('nobody@e2e.test');
  await ask(email);
  await page.getByLabel(/code/i).fill(await signInCodeFor(email));
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm' }).click();
  await expect(page).not.toHaveURL(/\/login/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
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
  // The old address opens the popup on the sign-in page.
  await page.goto('/forgot-password');
  await expect(page).toHaveURL(/\/login\?reset/);
  await page.locator('#reset-email').fill('nobody@e2e.test');
  await page.getByRole('button', { name: 'Send the code' }).click();
  await expect(page.getByText(/If an account exists for that email/)).toBeVisible();
  await page.goto(`/verify-email?token=${'0'.repeat(64)}`);
  await expect(page.getByText('This verification link is invalid or has expired')).toBeVisible();
  await page.locator('#resend-email').fill('nobody@e2e.test');
  await page.getByRole('button', { name: 'Send a new link' }).click();
  await expect(page.getByText(/the email arrives in a minute/)).toBeVisible();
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

test('both pages offer Google and Facebook, and one that is not set up says so', async ({ page }) => {
  for (const path of ['/login', '/register']) {
    await page.goto(path);
    await expect(page.getByRole('button', { name: /Continue with/ })).toHaveText(['Continue with Google', 'Continue with Facebook']);
    await page.getByRole('button', { name: 'Continue with Facebook' }).click();
    await expect(page.getByRole('alert')).toHaveText("Facebook sign-in isn't ready yet. Please use your email for now.");
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
  await page.route('**/auth/v1/settings', (route) => route.fulfill({ json: { external: { google: true, facebook: true } } }));
  for (const [name, id] of [['Google', 'google'], ['Facebook', 'facebook']]) {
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
  await page.goto(await callbackLinkFor('Passwordless'));
  await expect(page).toHaveURL(/\/requests$/);
  await sql`update auth.users set encrypted_password = '' where email = ${emailFor('Passwordless')}`;
  await page.goto('/account?tab=privacy');
  await expect(page.getByLabel('Type DELETE to confirm')).toBeVisible();
  await page.goto('/account?tab=security');
  await page.locator('#newPassword').fill(PASSWORD);
  await page.locator('#confirmNewPassword').fill(PASSWORD);
  await expect(page.locator('#currentPassword')).toHaveCount(0);
  await page.getByRole('button', { name: 'Set password' }).click();
  await expect(page.getByText('Password set. Other devices have been signed out.')).toBeVisible();
  await expect(page.locator('#currentPassword')).toBeVisible();
  await sql`update auth.users set encrypted_password = '' where email = ${emailFor('Passwordless')}`;
  await page.goto('/account?tab=privacy');
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Delete my account' }).click();
  await expect(page).toHaveURL(/\/login$/);
  expect(await sql`select 1 from campus.profiles where email = ${emailFor('Passwordless')}`).toHaveLength(0);
});
