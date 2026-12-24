import { expect, test } from '@playwright/test';
import { sql } from '../db';
import { emailFor, makeAccount, openAs, signIn, today } from './helpers';

test('visitors see no items, can switch theme, and old links lead somewhere sensible', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Lost something on campus/ })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Check a receipt' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Account and theme' }).click();
  await expect(page.getByRole('menuitem', { name: 'Create free account' })).toBeVisible();
  const next = (await page.locator('html').getAttribute('data-theme')) === 'dark' ? 'Light' : 'Dark';
  await page.getByRole('menuitemradio', { name: next }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', next.toLowerCase());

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
});

test('the chat helper fills in the Ask form and shows no items', async ({ page }) => {
  await signIn(page, 'Seeker');
  await page.getByRole('button', { name: 'Open the lost and found helper' }).click();
  const helper = page.getByRole('dialog', { name: 'Lost and found helper' });
  await helper.getByLabel('Describe the item').fill('I lost my grey casio calculator in the library yesterday');
  await helper.getByRole('button', { name: 'Send' }).click();
  await helper.getByRole('button', { name: 'Fill in the form with these details' }).click();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.locator('#title')).toHaveValue(/casio calculator/i);
  await expect(page.locator('#building')).toHaveValue('A2');
  await expect(page.locator('#floor')).toHaveValue('1');
  await expect(page.locator('#area option:checked')).toHaveText('Library');
  await expect(page.locator('#category')).toHaveValue('Electronics');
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
