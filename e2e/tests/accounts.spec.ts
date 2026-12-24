import { expect, test } from '@playwright/test';
import { emailFor, registerViaApi, signIn } from './helpers';

test('account settings: rename, alert preferences, change password', async ({ page, request }) => {
  await registerViaApi(request, 'Priya');
  await signIn(page, emailFor('Priya'));

  await page.goto('/account');
  await page.locator('#name').fill('Priya Kulkarni');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByText('Name updated.')).toBeVisible();

  const emailToggle = page.getByLabel('Email: My claim is accepted');
  await expect(emailToggle).toBeChecked();
  await emailToggle.uncheck();
  await page.reload();
  await expect(page.getByLabel('Email: My claim is accepted')).not.toBeChecked();

  await page.locator('#currentPassword').fill('password123');
  await page.locator('#newPassword').fill('changed-pass-1');
  await page.locator('#confirmNewPassword').fill('changed-pass-1');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed. Other devices have been signed out.')).toBeVisible();

  // This device stays signed in with the new tokens.
  await page.reload();
  await expect(page.locator('#name')).toHaveValue('Priya Kulkarni');
});

// Moves to the admin dashboard in phase 3.
test.fixme('guard suspends a student, who can no longer sign in', async ({ browser, request }) => {
  await registerViaApi(request, 'Rohan');

  const guard = await (await browser.newContext()).newPage();
  await signIn(guard, '', '', true);
  await guard.getByRole('tab', { name: 'People' }).click();
  await guard.getByLabel('Search accounts').fill(emailFor('Rohan'));
  await guard.getByRole('button', { name: 'Search' }).click();
  await expect(guard.getByText(emailFor('Rohan'))).toBeVisible();

  guard.once('dialog', (dialog) => void dialog.accept('Repeated fake claims'));
  await guard.getByRole('row', { name: new RegExp(emailFor('Rohan')) }).getByRole('button', { name: 'Suspend' }).click();
  await expect(guard.getByText(/^Suspended /)).toBeVisible();

  const student = await (await browser.newContext()).newPage();
  await student.goto('/login');
  await student.locator('input[type=email]').fill(emailFor('Rohan'));
  await student.locator('input[type=password]').fill('password123');
  await student.locator('form button[type=submit]').click();
  // Suspension is campus-only (the login is shared with another app): the
  // student gets in but sees why they can't post.
  await expect(student.getByRole('status')).toContainText('Repeated fake claims');
});
