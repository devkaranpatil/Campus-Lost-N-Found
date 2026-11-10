import { expect, test } from '@playwright/test';
import { clientFor, emailFor, registerViaApi, signIn } from './helpers';

const today = () => new Date().toISOString().slice(0, 10);

test('signed-out visitors see reports, and the account menu switches theme', async ({ page }) => {
  await registerViaApi(null, 'Gita');
  const gita = await clientFor('Gita');
  const { error } = await gita.from('items').insert({ type: 'FOUND', title: 'Grey hoodie', description: 'Grey hoodie left in lab 3', category: 'Clothing', building_code: 'A2', floor_level: 1, item_date: today(), contact_info: 'Guard desk' });
  expect(error).toBeNull();

  await page.goto('/');
  await expect(page.locator('.hm-fresh-card', { hasText: 'Grey hoodie' })).toBeVisible();
  await page.goto('/browse');
  await expect(page.getByText('Grey hoodie').first()).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: 'Account and theme' }).click();
  await expect(page.getByRole('menuitem', { name: 'Create free account' })).toBeVisible();
  const next = (await page.locator('html').getAttribute('data-theme')) === 'dark' ? 'Light' : 'Dark';
  await page.getByRole('menuitemradio', { name: next }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', next.toLowerCase());
});

test('dashboard: one active nav link, claims on my reports, honest claim badges, 404', async ({ page }) => {
  await registerViaApi(null, 'Hari');
  await registerViaApi(null, 'Isha');
  const hari = await clientFor('Hari');
  const isha = await clientFor('Isha');
  const { data: item } = await hari.from('items').insert({ type: 'FOUND', title: 'Steel bottle', description: 'Steel bottle by the canteen', category: 'Other', building_code: 'CANTEEN', floor_level: 0, item_date: today(), contact_info: 'Guard desk' }).select('id').single();
  const claim = await isha.from('claims').insert({ item_id: item!.id, student_name: 'Isha', contact_number: '9000000000' });
  expect(claim.error).toBeNull();

  await signIn(page, emailFor('Hari'));
  await page.goto('/dashboard');
  await expect(page.locator('.sidebar-link--active')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Claims on your reports' })).toBeVisible();
  await expect(page.getByText('Isha wants Steel bottle')).toBeVisible();
  await expect(page.locator('.claim-summary-card .status-badge').first()).toHaveText('Pending review');

  await page.goto('/no-such-page');
  await expect(page.getByText("This page isn't on the map")).toBeVisible();
});

test('guards land on the guard desk even from the student sign-in tab', async ({ page }) => {
  await page.goto('/login');
  await page.locator('input[type=email]').fill('guard@pict.edu');
  await page.locator('input[type=password]').fill('pict123');
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/\/admin$/);
});
