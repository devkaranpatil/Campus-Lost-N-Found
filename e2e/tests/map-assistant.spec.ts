import { expect, test } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PUBLISHABLE_KEY, SUPABASE_URL } from '../env';
import { PASSWORD, clientFor, emailFor, registerViaApi, runId, signIn } from './helpers';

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

test('campus map lists reports by building, floor and area', async ({ page }) => {
  await postFoundReport('Mapper', {
    title: 'Map test red umbrella',
    description: 'Red folding umbrella left near the library entrance',
    category: 'Accessories',
  });

  await page.goto('/browse');
  await page.getByRole('tab', { name: 'Campus map' }).click();
  // The 3D model, or its notice where the test browser has no WebGL.
  await expect(page.locator('.campus-scene canvas, [data-testid="campus-scene-fallback"]').first()).toBeVisible();
  const places = page.getByRole('navigation', { name: 'Campus places' });
  const panel = page.getByRole('region', { name: 'Reports at this place' });

  await places.getByRole('button', { name: /^A2 building, \d+ reports?$/ }).click();
  await expect(panel.getByRole('heading', { name: 'A2 building' })).toBeVisible();
  await places.getByRole('button', { name: /^1st floor, \d+ reports?$/ }).click();
  await places.getByRole('button', { name: /^Library, \d+ reports?$/ }).click();

  await expect(panel.getByRole('heading', { name: 'A2 building · 1st floor · Library' })).toBeVisible();
  await expect(panel.getByText('Map test red umbrella').first()).toBeVisible();

  // A place with nothing reported says so.
  await places.getByRole('button', { name: /^Lawn, 0 reports$/ }).click();
  await expect(panel.getByText('No reports here for the current filters.')).toBeVisible();

  // The list filter uses buildings now.
  await page.getByRole('tab', { name: 'List' }).click();
  await page.getByLabel('Filter by building').selectOption('A2');
  // exact: "Clear filters" is also on the page once a filter is chosen.
  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  await expect(page.getByText('Map test red umbrella').first()).toBeVisible();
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

  await expect(helper.getByText(/You lost "Grey Casio calculator" at Library, A2 building, 1st floor/)).toBeVisible();
  await expect(helper.getByRole('link', { name: /Grey Casio calculator/ })).toBeVisible();

  await helper.getByRole('button', { name: 'Create lost report with these details' }).click();
  await expect(page).toHaveURL(/\/report\/lost$/);
  await expect(page.locator('#title')).toHaveValue('Grey Casio calculator');
  await expect(page.locator('#building')).toHaveValue('A2');
  await expect(page.locator('#floor')).toHaveValue('1');
  await expect(page.locator('#area option:checked')).toHaveText('Library');
  await expect(page.locator('#category')).toHaveValue('Electronics');
});

test('guards see every report on the campus model and can filter it', async ({ page }) => {
  await postFoundReport('Insighter', {
    title: 'Insights test steel flask',
    description: 'Steel flask left on a library table',
    category: 'Accessories',
  });

  await signIn(page, '', '', true);
  await page.getByRole('tab', { name: 'Insights' }).click();
  const places = page.getByRole('navigation', { name: 'Campus places' });
  const panel = page.getByRole('region', { name: 'Reports at this place' });

  await places.getByRole('button', { name: /^A2 building, \d+ reports?$/ }).click();
  await expect(panel.getByRole('link', { name: 'Insights test steel flask' }).first()).toBeVisible();

  // Lost reports only: the found flask drops out of the list.
  await page.getByLabel('Reports to show').selectOption('LOST');
  await expect(panel.getByRole('link', { name: 'Insights test steel flask' })).toHaveCount(0);

  await page.getByLabel('Reports to show').selectOption('ARCHIVED');
  await expect(panel.getByRole('heading', { name: 'A2 building' })).toBeVisible();
});

// Moves to the admin dashboard in phase 3.
test.fixme('a guard adds, renames and retires an area; reporters see the change', async ({ browser, page }) => {
  const name = `E2E area ${runId}`;
  const renamed = `E2E area ${runId} B`;
  const openEditor = async () => {
    await page.getByRole('tab', { name: 'Insights' }).click();
    await page.locator('#area-building').selectOption('A3');
    await page.locator('#area-floor').selectOption('2');
  };

  await signIn(page, '', '', true);
  await openEditor();
  await page.locator('#new-area-name').fill(name);
  await page.getByRole('button', { name: 'Add area' }).click();
  await expect(page.getByRole('button', { name: `Rename ${name}` })).toBeVisible();

  // The same name again (in another case) is refused with a clear message.
  await page.locator('#new-area-name').fill(name.toUpperCase());
  await page.getByRole('button', { name: 'Add area' }).click();
  await expect(page.getByText('That area already exists on this floor')).toBeVisible();

  await page.getByRole('button', { name: `Rename ${name}` }).click();
  await page.getByLabel(`New name for ${name}`).fill(renamed);
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('button', { name: `Retire ${renamed}` })).toBeVisible();

  // A student filing a report on that floor can pick it.
  await registerViaApi(null, 'Areapicker');
  const student = await (await browser.newContext()).newPage();
  await signIn(student, emailFor('Areapicker'));
  const areaOption = async () => {
    await student.goto('/report/found');
    await student.locator('#building').selectOption('A3');
    await student.locator('#floor').selectOption('2');
    return student.locator('#area option', { hasText: renamed });
  };
  await expect(await areaOption()).toHaveCount(1);

  // Retired: gone from new reports.
  await page.getByRole('button', { name: `Retire ${renamed}` }).click();
  await expect(page.getByRole('button', { name: `Restore ${renamed}` })).toBeVisible();
  await expect(await areaOption()).toHaveCount(0);
});
