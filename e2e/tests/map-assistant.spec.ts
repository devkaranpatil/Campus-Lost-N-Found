import { expect, test, type APIRequestContext } from '@playwright/test';
import { API_URL } from '../env';
import { PASSWORD, emailFor, registerViaApi, verifyEmail } from './helpers';

/** A verified finder posts a found report straight through the API. */
const postFoundReport = async (request: APIRequestContext, name: string, body: Record<string, string>) => {
  await registerViaApi(request, name);
  await verifyEmail(emailFor(name));
  const login = await request.post(`${API_URL}/auth/login`, { data: { email: emailFor(name), password: PASSWORD } });
  const { accessToken } = await login.json();
  const created = await request.post(`${API_URL}/items`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    data: { type: 'FOUND', itemDate: new Date().toISOString().slice(0, 10), contactInfo: 'Guard desk', ...body },
  });
  expect(created.status()).toBe(201);
};

test('campus map shows where reports are and filters the list', async ({ page, request }) => {
  await postFoundReport(request, 'Mapper', {
    title: 'Map test red umbrella',
    description: 'Red folding umbrella left near the library entrance',
    category: 'Accessories',
    location: 'Library',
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

test('chat helper finds a match and pre-fills a lost report', async ({ page, request }) => {
  await postFoundReport(request, 'Helper', {
    title: 'Grey Casio calculator',
    description: 'Grey Casio scientific calculator found on a library desk',
    category: 'Electronics',
    location: 'Library',
  });
  await registerViaApi(request, 'Seeker');
  await verifyEmail(emailFor('Seeker'));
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
