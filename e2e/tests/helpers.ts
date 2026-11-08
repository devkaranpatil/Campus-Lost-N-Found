import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { MAILPIT_URL, PUBLISHABLE_KEY, SECRET_KEY, SUPABASE_URL } from '../env';

/** Unique per run, so reruns never collide with leftover accounts. */
export const runId = Date.now().toString(36);
export const emailFor = (name: string) => `${name.toLowerCase()}-${runId}@e2e.test`;
export const PASSWORD = 'password123';

const admin = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false } });

/** A confirmed campus account, created directly (stands in for sign-up + email link). */
export const registerViaApi = async (_request: APIRequestContext | null, name: string) => {
  const { error } = await admin.auth.admin.createUser({
    email: emailFor(name),
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { app: 'campus', name },
  });
  expect(error).toBeNull();
};

/** Kept for older specs: accounts from registerViaApi are already confirmed. */
export const verifyEmail = async (_email: string) => undefined;

/** A supabase-js client signed in as a test user (for setting up data quickly). */
export const clientFor = async (name: string): Promise<SupabaseClient> => {
  const client = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false }, db: { schema: 'campus' } });
  const { error } = await client.auth.signInWithPassword({ email: emailFor(name), password: PASSWORD });
  expect(error).toBeNull();
  return client;
};

/** The confirmation link Supabase emailed to this address (local Mailpit inbox). */
export const confirmationLinkFor = async (email: string): Promise<string> => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const search = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`).then((res) => res.json());
    const id = search.messages?.[0]?.ID;
    if (id) {
      const message = await fetch(`${MAILPIT_URL}/api/v1/message/${id}`).then((res) => res.json());
      const link = (message.Text as string).match(/https?:\/\/\S+verify\S+/)?.[0];
      if (link) return link;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No confirmation email for ${email}`);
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
