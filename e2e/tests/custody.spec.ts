import { expect, test } from '@playwright/test';
import { clearDesk } from '../db';
import { PHOTO, askAndAnswer, giveReason, logItem, openAs } from './helpers';

// Items left by one test could match the next test's request.
test.beforeEach(clearDesk);

const LAPTOP = {
  item: { item_title: 'Silver Dell laptop', item_description: 'Silver Dell Inspiron laptop with a cracked hinge', item_category: 'Electronics', building: 'A3', floor: 2, marks: 'Sticker of a rocket under the lid' },
  request: { title: 'Dell laptop', description: 'My silver Dell Inspiron laptop, one hinge is cracked', category: 'Electronics', building_code: 'A3', floor_level: 2 },
};

test('no match, then a later match, questions, approval and handover', async ({ browser }) => {
  test.setTimeout(150_000);
  const student = await openAs(browser, 'Asha');
  const guard = await openAs(browser, 'Gopal', 'GUARD', true);
  const admin = await openAs(browser, 'Anil', 'ADMIN');

  // --- the student asks; nothing is there ------------------------------------
  await student.getByRole('link', { name: 'Ask about a lost item' }).first().click();
  await student.locator('#title').fill('Blue umbrella');
  await student.locator('#category').selectOption('Accessories');
  await student.locator('#description').fill('A dark blue folding umbrella with a wooden handle');
  await student.locator('#building').selectOption('A2');
  await student.locator('#floor').selectOption('1');
  await student.locator('#roll_number').fill('21CS042');
  await student.locator('#contact_number').fill('9876500000');
  await student.getByRole('button', { name: 'Send request' }).click();
  await expect(student).toHaveURL(/\/requests\/[0-9a-f-]{36}$/);
  await expect(student.getByText("Not at the desk. We'll tell you if that changes.")).toBeVisible();
  const requestUrl = student.url();

  // --- a finder hands it in; the guard logs it on a phone ---------------------
  await guard.getByTestId('desk-photos').setInputFiles(PHOTO);
  await guard.locator('#title').fill('Navy umbrella');
  await guard.locator('#category').selectOption('Accessories');
  await guard.locator('#description').fill('Dark blue folding umbrella, wooden handle');
  await guard.locator('#marks').fill('Initials A.K. on the strap');
  await guard.locator('#building').selectOption('A2');
  await guard.locator('#floor').selectOption('1');
  await guard.locator('#finder_name').fill('Farhan');
  expect(await guard.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing overflows on a phone').toBe(true);
  await guard.getByRole('button', { name: 'Log item' }).last().click();
  const tag = (await guard.getByTestId('item-tag').textContent())!.trim();
  const receipt = (await guard.getByTestId('receipt-code').textContent())!.trim();
  expect(receipt).toMatch(/^[A-Z2-9]{8}$/);

  // --- the finder checks the receipt, signed out --------------------------------
  const finder = await (await browser.newContext()).newPage();
  await finder.goto('/receipt');
  await finder.locator('#receipt').fill(receipt.toLowerCase());
  await finder.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(finder.getByText('The item is held by the college.')).toBeVisible();

  // --- the student is told live and answers -----------------------------------
  const answer = student.getByLabel('Your message');
  await expect(answer).toBeVisible({ timeout: 25_000 });
  await expect(student.getByText(/Navy|A\.K\.|Farhan/)).toHaveCount(0);
  for (let i = 1; await answer.isVisible() && i <= 5; i += 1) {
    if (await student.getByText('Being checked', { exact: true }).isVisible()) break;
    await answer.fill(`It has my initials A.K. (${i})`);
    await student.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(student.getByText(`It has my initials A.K. (${i})`)).toBeVisible();
    await expect(answer).toHaveValue('');
  }
  await expect(student.getByText('Being checked', { exact: true })).toBeVisible();

  // --- the admin reads the case and asks one more thing, live ------------------
  await admin.reload();
  await admin.getByRole('link', { name: /Blue umbrella/ }).click();
  await expect(admin.getByText('Initials A.K. on the strap')).toBeVisible();
  await expect(admin.getByTestId(`match-${tag}`).locator('img')).toBeVisible();
  await admin.getByLabel('Your message').fill('Where did you buy it?');
  await admin.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(student.getByText('Where did you buy it?')).toBeVisible();
  await answer.fill('At the campus store');
  await student.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(admin.getByText('At the campus store')).toBeVisible();
  await admin.getByRole('button', { name: 'Approve', exact: true }).click();
  await giveReason(admin, 'Approve', 'Initials and handle match');
  await expect(admin.getByText('Ready to collect')).toBeVisible();

  // --- the student gets the code; the guard hands the item over -----------------
  const code = (await student.getByTestId('pickup-code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{6}$/);
  await expect(student.getByAltText(`QR code for pickup code ${code}`)).toBeVisible();
  await expect(student.getByAltText('Navy umbrella')).toBeVisible();
  await expect(admin.getByText(code)).toHaveCount(0);

  await guard.getByRole('link', { name: 'Hand over', exact: true }).click();
  await guard.locator('#release-tag').fill(tag);
  await guard.locator('#release-code').fill(code);
  await guard.getByRole('button', { name: 'Look up' }).click();
  await expect(guard.getByText('21CS042')).toBeVisible();
  await guard.getByLabel(/college ID matches/).check();
  // A failed save says so and keeps the form, so the guard can try again.
  await guard.route('**/rpc/complete_release', (route) => route.abort());
  await guard.getByRole('button', { name: 'Hand over the item' }).click();
  await expect(guard.getByRole('alert')).toBeVisible();
  await guard.unroute('**/rpc/complete_release');
  await guard.getByRole('button', { name: 'Hand over the item' }).click();
  await expect(guard.getByText(/was handed to Asha/)).toBeVisible();
  await expect(student.getByText('Collected', { exact: true })).toBeVisible();
  await expect(student.getByTestId('pickup-code')).toHaveCount(0);
  await student.goto('/requests');
  await expect(student.locator(`a[href="${new URL(requestUrl).pathname}"]`)).toContainText('Collected');
});

test('high value goes through the principal; five wrong codes lock the release', async ({ browser }) => {
  test.setTimeout(150_000);
  const { tag } = await logItem('Gopal', LAPTOP.item);
  const id = await askAndAnswer('Bina', LAPTOP.request);
  const student = await openAs(browser, 'Bina');
  const admin = await openAs(browser, 'Anil', 'ADMIN');
  const principal = await openAs(browser, 'Prema', 'PRINCIPAL');
  const guard = await openAs(browser, 'Gopal', 'GUARD', true);

  await admin.goto(`/admin/cases/${id}`);
  await admin.getByRole('button', { name: 'Approve', exact: true }).click();
  await giveReason(admin, 'Approve', 'Knows the rocket sticker');
  await expect(admin.getByText('With the principal', { exact: true })).toBeVisible();

  await principal.goto('/principal');
  await principal.getByRole('link', { name: /Dell laptop/ }).click();
  await expect(principal.getByText('Knows the rocket sticker')).toBeVisible();
  await principal.getByRole('button', { name: 'Approve', exact: true }).click();
  await giveReason(principal, 'Approve', 'Agreed with the admin');
  await student.goto(`/requests/${id}`);
  await expect(student.getByTestId('pickup-code')).toBeVisible();

  await guard.getByRole('link', { name: 'Hand over', exact: true }).click();
  await guard.locator('#release-tag').fill(String(tag));
  for (const wrong of ['ZZZZZ2', 'ZZZZZ3', 'ZZZZZ4', 'ZZZZZ5', 'ZZZZZ6']) {
    await guard.locator('#release-code').fill(wrong);
    const answered = guard.waitForResponse(/lookup_release/);
    await guard.getByRole('button', { name: 'Look up' }).click();
    await answered;
  }
  await expect(guard.getByRole('alert')).toContainText(/locked/i);
  await student.reload();
  await expect(student.getByText(/This code was locked/)).toBeVisible();

  await admin.reload();
  await admin.getByRole('button', { name: 'Issue a new code' }).click();
  await giveReason(admin, 'Issue new code', 'Spoke to the student in person');
  await student.reload();
  const code = (await student.getByTestId('pickup-code').textContent())!.trim();
  await guard.locator('#release-code').fill(code);
  await guard.getByRole('button', { name: 'Look up' }).click();
  await guard.getByLabel(/college ID matches/).check();
  await guard.getByLabel('No', { exact: true }).check();
  await guard.getByLabel('Why not?').fill('The battery is flat');
  await guard.getByRole('button', { name: 'Hand over the item' }).click();
  await expect(guard.getByText(/was handed to Bina/)).toBeVisible();

  // The principal can follow the whole story.
  await principal.goto(`/principal?tab=trace&tag=${tag}`);
  await expect(principal.getByText(/Item logged/)).toBeVisible();
  await expect(principal.getByText('Given to')).toBeVisible();
  await principal.goto('/principal?tab=flags');
  await expect(principal.getByText(/locked after wrong tries/).first()).toBeVisible();
});

test('a rejected student appeals once and the principal decides', async ({ browser }) => {
  await logItem('Gopal', LAPTOP.item);
  const id = await askAndAnswer('Chetan', LAPTOP.request);
  const admin = await openAs(browser, 'Anil', 'ADMIN');
  await admin.goto(`/admin/cases/${id}`);
  await admin.getByRole('button', { name: 'Reject', exact: true }).click();
  const dialog = admin.getByRole('dialog');
  await dialog.getByLabel('Reason').fill('no');
  await dialog.getByRole('button', { name: 'Reject', exact: true }).click();
  await expect(dialog, 'a short reason is refused').toBeVisible();
  await giveReason(admin, 'Reject', 'The answers did not fit');

  const student = await openAs(browser, 'Chetan');
  await student.goto(`/requests/${id}`);
  await expect(student.getByText('The answers did not fit')).toBeVisible();
  await student.getByRole('button', { name: 'Appeal to the principal' }).click();
  await giveReason(student, 'Send appeal', 'I have the bill with me');
  await expect(student.getByText('Being checked', { exact: true })).toBeVisible();

  const principal = await openAs(browser, 'Prema', 'PRINCIPAL');
  await expect(principal.getByText('Appeal', { exact: true })).toBeVisible();
  await principal.getByRole('link', { name: /Dell laptop/ }).click();
  await principal.getByRole('button', { name: 'Reject', exact: true }).click();
  await giveReason(principal, 'Reject', 'The bill is for another model');
  await student.reload();
  await expect(student.getByText('The bill is for another model')).toBeVisible();
  await expect(student.getByRole('button', { name: 'Appeal to the principal' })).toHaveCount(0);
});

test('a failed refresh keeps the page and the answer being typed', async ({ browser }) => {
  await logItem('Gopal', LAPTOP.item);
  const id = await askAndAnswer('Deepa', LAPTOP.request);
  const student = await openAs(browser, 'Deepa', 'STUDENT', true);
  await student.goto(`/requests/${id}`);
  await student.getByLabel('Your message').fill('The serial number is 5CD');
  const lookAgain = () => student.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await student.route('**/rpc/my_request', (route) => route.abort());
  await lookAgain();
  await expect(student.getByText(/This may be out of date/)).toBeVisible();
  await expect(student.getByLabel('Your message')).toHaveValue('The serial number is 5CD');
  await student.unroute('**/rpc/my_request');
  await student.getByRole('button', { name: 'Refresh' }).click();
  await expect(student.getByText(/This may be out of date/)).toHaveCount(0);
  await expect(student.getByLabel('Your message')).toHaveValue('The serial number is 5CD');
});
