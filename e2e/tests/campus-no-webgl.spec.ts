import { expect, test } from '@playwright/test';

// A browser with WebGL switched off, like an old phone or a locked-down lab PC.
test.use({ launchOptions: { args: ['--disable-3d-apis'] } });

test('without WebGL the campus list still works and a notice replaces the model', async ({ page }) => {
  await page.goto('/browse');
  await page.getByRole('tab', { name: 'Campus map' }).click();

  await expect(page.getByTestId('campus-scene-fallback')).toBeVisible();
  await expect(page.locator('.campus-scene canvas')).toHaveCount(0);

  const places = page.getByRole('navigation', { name: 'Campus places' });
  await places.getByRole('button', { name: /^A3 building, \d+ reports?$/ }).click();
  await expect(page.getByRole('region', { name: 'Reports at this place' }).getByRole('heading', { name: 'A3 building' })).toBeVisible();
});
