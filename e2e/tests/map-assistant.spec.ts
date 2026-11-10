import { expect, test } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PUBLISHABLE_KEY, SUPABASE_URL } from '../env';
import { PASSWORD, clientFor, emailFor, registerViaApi } from './helpers';

/** The library: A2 building, 1st floor, area "Library". */
const libraryPlace = async (client: SupabaseClient) => {
  const { data, error } = await client.from('areas').select('id').eq('building_code', 'A2').eq('level', 1).eq('name', 'Library').single();
  expect(error).toBeNull();
  return { building_code: 'A2', floor_level: 1, area_id: data!.id as string };
};

/** A finder posts a found report in the library and runs embed-item, like the app does. */
const postFoundReport = async (name: string, body: Record<string, string>) => {
  await registerViaApi(null, name);
  const client = await clientFor(name);
  const { data, error } = await client
    .from('items')
    .insert({
      type: 'FOUND',
      item_date: new Date().toISOString().slice(0, 10),
      contact_info: 'Guard desk',
      ...(await libraryPlace(client)),
      ...body,
    })
    .select('id')
    .single();
  expect(error).toBeNull();
  const token = (await client.auth.getSession()).data.session!.access_token;
  const embedded = await fetch(`${SUPABASE_URL}/functions/v1/embed-item`, {
    method: 'POST',
    headers: { apikey: PUBLISHABLE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ item_id: data!.id }),
  });
  expect(embedded.status).toBe(200);
};

test('campus map shows where reports are and filters the list', async ({ page }) => {
  await postFoundReport('Mapper', {
    title: 'Map test red umbrella',
    description: 'Red folding umbrella left near the library entrance',
    category: 'Accessories',
  });

  await page.goto('/browse');
  await page.getByRole('tab', { name: 'Campus map' }).click();
  await expect(page.locator('.leaflet-container')).toBeVisible();
  const circles = page.locator('path.leaflet-interactive');
  await expect(circles.first()).toBeVisible();

  // Clicking a circle switches back to the list, filtered to that place.
  await circles.first().click({ force: true });
  await expect(page.getByRole('tab', { name: 'List' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByLabel('Filter by location')).not.toHaveValue('');
});

test('chat helper finds a match by meaning and pre-fills a lost report', async ({ page }) => {
  await postFoundReport('Helper', {
    title: 'Grey Casio calculator',
    description: 'Grey Casio scientific calculator found on a library desk',
    category: 'Electronics',
  });
  await registerViaApi(null, 'Seeker');
  await page.goto('/login');
  await page.locator('input[type=email]').fill(emailFor('Seeker'));
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.getByRole('button', { name: 'Open the lost and found helper' }).click();
  const helper = page.getByRole('dialog', { name: 'Lost and found helper' });
  await helper.getByLabel('Describe the item').fill('I lost my grey casio calculator in the library yesterday');
  await helper.getByRole('button', { name: 'Send' }).click();

  await expect(helper.getByText(/You lost "Grey Casio calculator" at the Library/)).toBeVisible();
  await expect(helper.getByRole('link', { name: /Grey Casio calculator/ })).toBeVisible();

  await helper.getByRole('button', { name: 'Create lost report with these details' }).click();
  await expect(page).toHaveURL(/\/report\/lost$/);
  await expect(page.locator('#title')).toHaveValue('Grey Casio calculator');
  await expect(page.locator('#location')).toHaveValue('Library');
  await expect(page.locator('#category')).toHaveValue('Electronics');
});
