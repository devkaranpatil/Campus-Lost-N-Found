import { readFileSync } from 'fs';
import { expect, test } from '@playwright/test';
import { clearDesk, sql } from '../db';
import { emailFor, giveReason, logItem, makeAccount, openAs, runId, signIn } from './helpers';

test.beforeEach(clearDesk);

const BOTTLE = { item_title: 'Steel bottle', item_description: 'Steel bottle with a green cap', item_category: 'Other', building: 'A2', floor: 1 };

test('a guard asks for a correction and an admin approves it', async ({ browser }) => {
  const { tag } = await logItem('Gita', BOTTLE);
  const guard = await openAs(browser, 'Gita', 'GUARD', true);
  await guard.goto('/desk?tab=items');
  await guard.getByTestId(`item-${tag}`).locator('summary').click();
  await guard.getByTestId(`item-${tag}`).getByRole('button', { name: 'Ask for a correction' }).click();
  await guard.locator('#fix-title').fill('Steel flask');
  await giveReason(guard, 'Ask for correction', 'It is a flask');
  await guard.goto('/desk?tab=corrections');
  await expect(guard.getByText('Waiting for an admin')).toBeVisible();

  const admin = await openAs(browser, 'Amar', 'ADMIN');
  await admin.goto('/admin?tab=corrections');
  await expect(admin.getByText('Steel flask')).toBeVisible();
  await admin.getByRole('button', { name: 'Approve' }).click();
  await giveReason(admin, 'Approve', 'Checked at the desk');
  await admin.goto('/admin?tab=items');
  await expect(admin.getByTestId(`item-${tag}`)).toContainText('Steel flask');
});

test('a stock count finds a missing item and the principal restores it', async ({ browser }) => {
  const { tag } = await logItem('Gita', BOTTLE);
  const admin = await openAs(browser, 'Amar', 'ADMIN');
  await admin.goto('/admin?tab=count');
  await admin.getByRole('button', { name: 'Start a count' }).click();
  const missing = admin.getByRole('group', { name: `Item ${tag}` }).getByRole('button', { name: 'Missing' });
  await missing.click();
  await expect(missing).toHaveAttribute('aria-pressed', 'true');
  // Anything else held in this local database is present.
  const unanswered = admin.getByRole('group', { name: /^Item \d+$/ }).filter({ hasNot: admin.locator('[aria-pressed=true]') });
  for (let left = await unanswered.count(); left > 0; left -= 1) {
    await unanswered.first().getByRole('button', { name: 'Present' }).click();
    await expect(unanswered).toHaveCount(left - 1);
  }
  await admin.getByRole('button', { name: 'Finish count' }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Finish count' }).click();
  await expect(admin.getByText('Count finished. 1 missing.')).toBeVisible();

  const principal = await openAs(browser, 'Pavan', 'PRINCIPAL');
  await principal.goto('/principal?tab=items');
  await principal.getByLabel('Which items').selectOption('MISSING');
  await principal.getByTestId(`item-${tag}`).locator('summary').click();
  await principal.getByTestId(`item-${tag}`).getByRole('button', { name: 'It was found' }).click();
  await giveReason(principal, 'Restore', 'Behind the shelf');
  await principal.getByLabel('Which items').selectOption('AT_DESK');
  await expect(principal.getByTestId(`item-${tag}`)).toContainText('At the desk');
});

test('the principal checks and exports the log, and manages roles', async ({ page }) => {
  await makeAccount('Newguard');
  await signIn(page, 'Pavan', 'PRINCIPAL');
  await page.goto('/principal?tab=people');
  await page.getByLabel('Search by name or email').fill(emailFor('Newguard'));
  const person = page.getByTestId(`person-${emailFor('Newguard')}`);
  // Wait for the search: the list it replaces takes an open dialog with it.
  await expect(page.getByTestId(/^person-/)).toHaveCount(1);
  await person.getByRole('button', { name: 'Change role' }).click();
  await page.getByLabel('New role').selectOption('GUARD');
  await giveReason(page, 'Change role', 'Joined the desk today');
  await expect(person).toContainText('Guard');

  await page.goto('/principal?tab=log');
  await expect(page.getByText('Joined the desk today').first()).toBeVisible();
  await page.getByRole('button', { name: 'Check the log' }).click();
  await expect(page.getByText(/All \d+ entries are intact/)).toBeVisible();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export' }).click()]);
  expect(file.suggestedFilename()).toMatch(/^refound-log-.*\.csv$/);
  expect(readFileSync((await file.path())!, 'utf8')).toContain('Joined the desk today');
});

test('an admin suspends a student, who can sign in but not ask', async ({ browser }) => {
  await makeAccount('Rohan');
  const admin = await openAs(browser, 'Amar', 'ADMIN');
  await admin.goto('/admin?tab=students');
  await admin.getByLabel('Search by name or email').fill(emailFor('Rohan'));
  await expect(admin.getByTestId(/^person-/)).toHaveCount(1);
  await admin.getByTestId(`person-${emailFor('Rohan')}`).getByRole('button', { name: 'Suspend' }).click();
  await giveReason(admin, 'Suspend', 'Repeated false requests');
  await expect(admin.getByTestId(`person-${emailFor('Rohan')}`)).toContainText('Suspended');

  const student = await openAs(browser, 'Rohan');
  await expect(student.getByText(/Repeated false requests/)).toBeVisible();
  await student.goto('/ask');
  await expect(student.getByRole('button', { name: 'Send request' })).toHaveCount(0);
});

test('an admin adds, renames and retires an area; students see the change', async ({ browser, page }) => {
  const name = `E2E area ${runId}`;
  const renamed = `E2E area ${runId} B`;
  await signIn(page, 'Amar', 'ADMIN');
  await page.goto('/admin?tab=campus');
  await page.locator('#area-building').selectOption('A3');
  await page.locator('#area-floor').selectOption('2');
  await page.locator('#new-area-name').fill(name);
  await page.getByRole('button', { name: 'Add area' }).click();
  await expect(page.getByRole('button', { name: `Rename ${name}` })).toBeVisible();
  await page.locator('#new-area-name').fill(name.toUpperCase());
  await page.getByRole('button', { name: 'Add area' }).click();
  await expect(page.getByText('That area already exists on this floor')).toBeVisible();
  await page.getByRole('button', { name: `Rename ${name}` }).click();
  await page.getByLabel(`New name for ${name}`).fill(renamed);
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('button', { name: `Retire ${renamed}` })).toBeVisible();

  const student = await openAs(browser, 'Areapicker');
  const areaOption = async () => {
    await student.goto('/ask');
    await student.locator('#building').selectOption('A3');
    await student.locator('#floor').selectOption('2');
    return student.locator('#area option', { hasText: renamed });
  };
  await expect(await areaOption()).toHaveCount(1);
  await page.getByRole('button', { name: `Retire ${renamed}` }).click();
  await expect(page.getByRole('button', { name: `Restore ${renamed}` })).toBeVisible();
  await expect(await areaOption()).toHaveCount(0);
});

test('the campus model counts items by place and lists them for reviewers', async ({ page }) => {
  await logItem('Gita', { ...BOTTLE, item_title: 'Map test flask' });
  // As the switchover leaves an old item that was never placed.
  const unplaced = await logItem('Gita', { ...BOTTLE, item_title: 'Unplaced flask' });
  await sql`with old as (insert into campus.items (reporter_id, type, title, description, category, building_code, floor_level, location, item_date, contact_info)
      select logged_by, 'FOUND', 'Unplaced flask', 'Flask without a place', 'Other', 'A2', 1, 'x', current_date, 'desk' from campus.desk_items where id = ${unplaced.item_id} returning id)
    update campus.desk_items set moved_from = old.id, building_code = null, floor_level = null from old where desk_items.id = ${unplaced.item_id}`;
  await signIn(page, 'Amar', 'ADMIN');
  await page.goto('/admin?tab=campus');
  await expect(page.locator('.campus-scene canvas, [data-testid="campus-scene-fallback"]').first()).toBeVisible();
  const places = page.getByRole('navigation', { name: 'Campus places' });
  const panel = page.getByRole('region', { name: 'At this place' });
  await places.getByRole('button', { name: /^A2 building, \d+ reports?$/ }).click();
  await expect(panel.getByText('Map test flask')).toBeVisible();
  await places.getByRole('button', { name: /not placed/i }).click();
  await expect(panel.getByText('Unplaced flask')).toBeVisible();
  await places.getByRole('button', { name: /^A2 building, \d+ reports?$/ }).click();
  await page.getByLabel('What to show').selectOption('LOST');
  await expect(panel.getByText('Map test flask')).toHaveCount(0);
  await expect(panel.getByText(/Lost requests are private/)).toBeVisible();
});
