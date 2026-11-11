import { expect, test } from '@playwright/test';
import path from 'path';
import { PASSWORD, confirmationLinkFor, emailFor, registerViaApi, signIn } from './helpers';

const PHOTO = path.join(__dirname, '..', 'fixtures', 'photo.png');

/**
 * The whole life of a found item, with three people in separate browsers:
 * a finder reports it, a student claims it, the finder accepts, the guard
 * takes it in at the desk and hands it over with the pickup code.
 */
test('found item: report, claim, accept, desk handover', async ({ browser, request }) => {
  const finder = await (await browser.newContext()).newPage();
  const owner = await (await browser.newContext()).newPage();
  const guard = await (await browser.newContext()).newPage();

  // --- the finder signs up; posting waits for email verification ----------
  await finder.goto('/register');
  await finder.locator('#name').fill('Fiona Finder');
  await finder.locator('#email').fill(emailFor('Fiona'));
  await finder.locator('#password').fill(PASSWORD);
  await finder.locator('#confirmPassword').fill(PASSWORD);
  await finder.locator('form button[type=submit]').click();
  await expect(finder).toHaveURL(/\/login\?registered=/);
  await expect(finder.getByRole('status')).toContainText('Check your inbox');

  // The real confirmation email (local Mailpit) signs the finder in.
  await finder.goto(await confirmationLinkFor(emailFor('Fiona')));
  await expect(finder.getByText(/Your email is confirmed/)).toBeVisible();

  // --- report a found item with a photo and an ownership question ----------
  await finder.goto('/report/found');
  await finder.locator('input[type=file][multiple]').setInputFiles(PHOTO);
  await expect(finder.getByAltText('New photo preview')).toHaveCount(1);
  await finder.locator('#title').fill('Blue calculator with name sticker');
  await finder.locator('#description').fill('Casio calculator found in the computer lab, has a sticker on the back.');
  await finder.locator('#contactInfo').fill('Computer lab desk');
  await finder.locator('#building').selectOption('A3');
  await finder.locator('#floor').selectOption('2');
  await finder.locator('#verificationQuestion').fill('What name is on the sticker?');
  await finder.locator('#verificationSecret').fill('Omkar');
  await finder.locator('form button[type=submit]').click();
  await expect(finder).toHaveURL(/\/items\/[0-9a-f-]{36}$/);
  const itemUrl = new URL(finder.url()).pathname;
  await expect(finder.getByText('A3 building, 2nd floor').first()).toBeVisible();
  await expect(finder.locator('.case-file-media img')).toBeVisible();

  // --- the owner claims it, answering the question --------------------------
  await registerViaApi(request, 'Omkar');
  await signIn(owner, emailFor('Omkar'));
  await owner.goto(itemUrl);
  await owner.getByLabel('Contact number').fill('98765 00000');
  await owner.getByPlaceholder('Your answer (only the finder sees it)').fill('Omkar');
  await owner.getByRole('button', { name: 'Submit claim' }).click();
  await expect(owner.getByText('Your claim is pending review')).toBeVisible();

  // --- the finder is alerted live, compares the answer and accepts ---------
  await expect(finder.locator('.nav-unread-badge').first()).toHaveText('1');
  await finder.goto(`${itemUrl}/manage`);
  await expect(finder.getByText('You expect: Omkar')).toBeVisible();
  finder.once('dialog', (dialog) => void dialog.accept());
  await finder.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(finder.getByText('Handing it over? Enter their pickup code')).toBeVisible();

  // --- the owner gets a pickup code ------------------------------------------
  await owner.goto('/claims');
  const codeElement = owner.locator('p.font-mono');
  await expect(codeElement).toHaveText(/^[A-Z2-9]{6}$/);
  const pickupCode = (await codeElement.textContent())!.trim();
  await expect(owner.getByAltText(`QR code for pickup code ${pickupCode}`)).toBeVisible();

  // --- the guard takes the item in and hands it over at the desk ------------
  await signIn(guard, '', '', true);
  await guard.getByRole('button', { name: 'Received at desk' }).first().click();
  await expect(guard.getByText('At desk').first()).toBeVisible();
  await guard.getByRole('tab', { name: 'Pickup desk' }).click();
  await guard.locator('#pickup-code').fill(pickupCode);
  await guard.getByRole('button', { name: 'Look up' }).click();
  await expect(guard.getByText('Blue calculator with name sticker')).toBeVisible();
  await guard.getByRole('button', { name: 'Hand over and mark returned' }).click();
  await expect(guard.getByText(/handed to .* and marked returned/)).toBeVisible();

  await guard.getByRole('tab', { name: 'Activity log' }).click();
  await expect(guard.getByText('Handover', { exact: true }).first()).toBeVisible();

  // --- the owner sees it's done ----------------------------------------------
  await owner.reload();
  await expect(owner.getByText(/Handed over on/)).toBeVisible();
});

test('sign-in, forgot password and an invalid verification link', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  await expect(page).toHaveURL(/\/forgot-password$/);
  await page.locator('#email').fill('nobody@e2e.test');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText(/If an account exists for that email/)).toBeVisible();

  await page.goto(`/verify-email?token=${'0'.repeat(64)}`);
  await expect(page.getByText('This verification link is invalid or has expired')).toBeVisible();
});
