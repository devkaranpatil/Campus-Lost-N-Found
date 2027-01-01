import { expect, test } from '@playwright/test';
import { sql } from '../db';
import { emailFor, makeAccount, openAs, signIn, today } from './helpers';

test('visitors see no items, can switch theme, and old links lead somewhere sensible', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Lost something on campus/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Check a receipt' }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Get started' })).toBeVisible();
  const next = (await page.locator('html').getAttribute('data-theme')) === 'dark' ? 'light' : 'dark';
  await page.getByRole('button', { name: `Use the ${next} theme` }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', next);

  await page.getByRole('contentinfo').getByRole('link', { name: 'Privacy' }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { name: 'What is stored' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: /@/ })).toHaveAttribute('href', /^mailto:/);

  await page.goto('/browse');
  await expect(page.getByText("This page isn't on the map")).toBeVisible();
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login$/);
});

test('each role lands on its own page and is kept out of the others', async ({ browser }) => {
  const student = await openAs(browser, 'Hari');
  await expect(student.locator('.sidebar-link--active')).toHaveCount(1);
  for (const url of ['/desk', '/admin', '/principal', '/dashboard']) {
    await student.goto(url);
    await expect(student).toHaveURL(/\/requests$/);
  }
  const guard = await openAs(browser, 'Navguard', 'GUARD');
  await guard.goto('/admin');
  await expect(guard).toHaveURL(/\/desk$/);
  // The panel holds every page, and marks the open one.
  await guard.getByRole('link', { name: 'Items held' }).click();
  await expect(guard).toHaveURL(/tab=items$/);
  await expect(guard.locator('.sidebar-link--active')).toHaveText('Items held');
  await expect(guard.getByRole('heading', { level: 1, name: 'Items held' })).toBeVisible();
});

test('the landing page keeps its header when signed in, with the account in place of Sign in', async ({ page }) => {
  await signIn(page, 'Seeker');
  await page.goto('/');
  const header = page.getByRole('banner');
  await expect(header.getByRole('link', { name: 'My requests' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
  await expect(page.locator('.sidebar')).toHaveCount(0);
  await header.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('menuitem', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.locator('.sidebar')).toBeVisible();
  await page.goto('/');
  await page.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(header.getByRole('link', { name: 'Sign in' })).toBeVisible();
});

test('a misspelt item name is offered a correction, never forced', async ({ page }) => {
  await signIn(page, 'Seeker');
  await page.goto('/ask');
  const title = page.locator('#title');
  await title.fill('Black kalculaor');
  await page.getByRole('button', { name: 'Black calculator' }).click();
  await expect(title).toHaveValue('Black calculator');
  await expect(page.getByText('Did you mean')).toHaveCount(0);
  await title.fill('Casio umbrela');
  await expect(page.getByText('Did you mean')).toBeVisible();
  await expect(title).toHaveValue('Casio umbrela');
});

test('a plain description fills in the Ask form and shows no items', async ({ page }) => {
  await signIn(page, 'Seeker');
  await page.goto('/ask');
  await page.getByLabel('Describe the item').fill('I lost my grey casio calculator in the library yesterday');
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await expect(page.locator('#title')).toHaveValue(/casio calculator/i);
  await expect(page.locator('#building')).toHaveValue('A2');
  await expect(page.locator('#floor')).toHaveValue('1');
  await expect(page.locator('#area option:checked')).toHaveText('Library');
  await expect(page.locator('#category')).toHaveValue('Electronics');
  // A second try can start fresh instead of adding to the first.
  await page.getByRole('button', { name: 'Start over' }).click();
  await page.getByLabel('Describe the item').fill('Lost a red scarf');
  await page.getByRole('button', { name: 'Fill in the form' }).click();
  await expect(page.locator('#description')).toHaveValue(/scarf/i);
  await expect(page.locator('#description')).not.toHaveValue(/casio/i);
});

test('on a phone, the pages that do not fit the bottom bar are under More', async ({ browser }) => {
  const admin = await openAs(browser, 'Phoneadmin', 'ADMIN', true);
  await admin.getByRole('button', { name: 'More' }).click();
  await admin.getByRole('navigation', { name: 'More pages' }).getByRole('link', { name: 'Stock count' }).click();
  await expect(admin).toHaveURL(/tab=count$/);
  await expect(admin.getByRole('navigation', { name: 'More pages' })).toHaveCount(0);
});

test('signing in plays the logo animation once, and never with less motion', async ({ page, browser }) => {
  // Counts covers as they appear, because one lasts under a second.
  const count = () => {
    const seen = window as unknown as { covers: number };
    seen.covers = 0;
    new MutationObserver((changes) => changes.forEach((change) => change.addedNodes.forEach((node) => { if (node instanceof Element && node.matches('.signin-cover')) seen.covers += 1; }))).observe(document, { childList: true, subtree: true });
  };
  const covers = (on: typeof page) => on.evaluate(() => (window as unknown as { covers: number }).covers);
  await page.addInitScript(count);
  await signIn(page, 'Animated');
  await expect(page.locator('.signin-cover')).toHaveCount(0);
  expect(await covers(page)).toBe(1);
  await page.reload();
  await expect(page.locator('.sidebar')).toBeVisible();
  expect(await covers(page)).toBe(0);

  const calm = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage();
  await calm.addInitScript(count);
  await signIn(calm, 'Animated');
  await expect(calm.locator('.sidebar')).toBeVisible();
  expect(await covers(calm)).toBe(0);
});

test('reports from the old app stay readable to the person who made them', async ({ browser }) => {
  await makeAccount('Oldtimer');
  await sql`insert into campus.items (reporter_id, type, title, description, category, building_code, floor_level, location, item_date, contact_info)
    select id, 'LOST', 'Old red scarf', 'A red scarf from last month', 'Clothing', 'A2', 1, 'x', ${today()}, 'Room 4' from campus.profiles where email = ${emailFor('Oldtimer')}`;
  const mine = await openAs(browser, 'Oldtimer');
  await mine.goto('/earlier');
  await expect(mine.getByText('Lost: Old red scarf')).toBeVisible();
  const other = await openAs(browser, 'Hari');
  await other.goto('/earlier');
  await expect(other.getByText('Nothing here')).toBeVisible();
});
