import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { MongoClient } from 'mongodb';
import { API_URL, E2E_MONGO_URI } from '../env';

/** Unique per run, so reruns never collide with leftover accounts. */
export const runId = Date.now().toString(36);
export const emailFor = (name: string) => `${name.toLowerCase()}-${runId}@e2e.test`;
export const PASSWORD = 'password123';

/** Marks an account verified directly in the test database (stands in for clicking the emailed link). */
export const verifyEmail = async (email: string) => {
  const client = new MongoClient(E2E_MONGO_URI);
  try {
    await client.connect();
    const result = await client.db().collection('users').updateOne({ email }, { $set: { emailVerified: true } });
    expect(result.matchedCount).toBe(1);
  } finally {
    await client.close();
  }
};

export const registerViaApi = async (request: APIRequestContext, name: string) => {
  const response = await request.post(`${API_URL}/auth/register`, {
    data: { name, email: emailFor(name), password: PASSWORD, confirmPassword: PASSWORD },
  });
  expect(response.status()).toBe(201);
};

export const signIn = async (page: Page, email: string, password = PASSWORD, guard = false) => {
  await page.goto(guard ? '/login?mode=guard' : '/login');
  if (!guard) {
    await page.locator('input[type=email]').fill(email);
    await page.locator('input[type=password]').fill(password);
  }
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(guard ? /\/admin$/ : /\/dashboard$/);
};
