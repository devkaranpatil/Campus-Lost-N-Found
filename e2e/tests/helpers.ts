import { readFileSync } from 'fs';
import path from 'path';
import { expect, type Browser, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { sql } from '../db';
import { MAILPIT_URL, PUBLISHABLE_KEY, SECRET_KEY, SUPABASE_URL, WEB_URL } from '../env';

/** Unique per run, so reruns never collide with leftover accounts. */
export const runId = Date.now().toString(36);
export const emailFor = (name: string) => `${name.toLowerCase()}-${runId}@e2e.test`;
export const PASSWORD = 'password123';
export const PHOTO = path.join(__dirname, '..', 'fixtures', 'photo.png');
export const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

type Role = 'STUDENT' | 'GUARD' | 'ADMIN' | 'PRINCIPAL';
const HOMES: Record<Role, RegExp> = { STUDENT: /\/requests$/, GUARD: /\/desk$/, ADMIN: /\/admin$/, PRINCIPAL: /\/principal$/ };
const auth = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false } });
const made = new Set<string>();

/** A confirmed account with this role (stands in for sign-up, the email link and the principal's role change). */
export const makeAccount = async (name: string, role: Role = 'STUDENT') => {
  if (made.has(name)) return;
  const { data, error } = await auth.auth.admin.createUser({ email: emailFor(name), password: PASSWORD, email_confirm: true, user_metadata: { app: 'campus', name } });
  expect(error).toBeNull();
  if (role !== 'STUDENT') await sql`update campus.profiles set role = ${role} where id = ${data.user!.id}`;
  made.add(name);
};

/** A supabase-js client signed in as a test user, for setting up quickly. */
export const clientFor = async (name: string): Promise<SupabaseClient> => {
  const client = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false }, db: { schema: 'campus' } });
  expect((await client.auth.signInWithPassword({ email: emailFor(name), password: PASSWORD })).error).toBeNull();
  return client;
};
const run = async <T>(client: SupabaseClient, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await client.rpc(fn, args);
  expect(error).toBeNull();
  return data as T;
};

export const signIn = async (page: Page, name: string, role: Role = 'STUDENT') => {
  await makeAccount(name, role);
  await page.goto('/login');
  await page.locator('input[type=email]').fill(emailFor(name));
  await page.locator('input[type=password]').fill(PASSWORD);
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(HOMES[role]);
};
/** A separate browser for each person. */
export const openAs = async (browser: Browser, name: string, role: Role = 'STUDENT', phone = false) => {
  const page = await (await browser.newContext(phone ? { viewport: { width: 375, height: 740 } } : {})).newPage();
  await signIn(page, name, role);
  return page;
};

export interface TestItem { item_title: string; item_description: string; item_category: string; building: string; floor: number | null; marks?: string }
/** A guard logs an item and the matching service reads it, without the screens. */
export const logItem = async (guard: string, item: TestItem) => {
  await makeAccount(guard, 'GUARD');
  const client = await clientFor(guard);
  const photo = `${(await client.auth.getUser()).data.user!.id}/${crypto.randomUUID()}.png`;
  expect((await client.storage.from('campus-desk-photos').upload(photo, readFileSync(PHOTO), { contentType: 'image/png' })).error).toBeNull();
  const logged = await run<{ item_id: string; tag: number; receipt: string }>(client, 'log_desk_item', { ...item, photo_paths: [photo] });
  expect((await client.functions.invoke('embed-item', { body: {} })).error).toBeNull();
  return logged;
};
/** A student sends a request and answers every question, without the screens. */
export const askAndAnswer = async (student: string, request: Record<string, unknown>) => {
  await makeAccount(student);
  const client = await clientFor(student);
  const { data, error } = await client.functions.invoke('submit-request', {
    body: { lost_on: today(), roll_number: '21CS042', contact_number: '9000000000', area_id: null, ...request },
  });
  expect(error).toBeNull();
  expect(data.state).toBe('QUESTIONS');
  for (let i = 0; i < 6; i += 1) {
    const { state } = await run<{ state: string }>(client, 'my_request', { for_request: data.request_id });
    if (state !== 'QUESTIONS') break;
    await run(client, 'send_request_message', { for_request: data.request_id, body: `My answer ${i + 1}` });
  }
  return data.request_id as string;
};

/** Fills in the reason dialog and confirms. */
export const giveReason = async (page: Page, confirm: string, reason: string) => {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Reason').fill(reason);
  await dialog.getByRole('button', { name: confirm, exact: true }).click();
  await expect(dialog).toHaveCount(0);
};

/** What the newest email to this address holds: the code, or the link (local Mailpit inbox). */
const fromEmail = async (email: string, subject: string, pattern: RegExp): Promise<string> => {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const search = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${email} subject:"${subject}"`)}`).then((res) => res.json());
    const id = search.messages?.[0]?.ID;
    if (id) {
      const message = await fetch(`${MAILPIT_URL}/api/v1/message/${id}`).then((res) => res.json());
      const found = (message.Text as string).match(pattern)?.[0];
      if (found) return found;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No "${subject}" email for ${email}`);
};

export const confirmationLinkFor = (email: string) => fromEmail(email, 'Your Refound code', /https?:\/\/\S+verify[^\s)]+/);
export const confirmationCodeFor = (email: string) => fromEmail(email, 'Your Refound code', /\b\d{6,10}\b/);
export const signInCodeFor = (email: string) => fromEmail(email, 'Your Refound sign-in code', /\b\d{6,10}\b/);
export const resetCodeFor = (email: string) => fromEmail(email, 'Reset your Refound password', /\b\d{6,10}\b/);

/** Answers the sign-up page's question about the email domain, so tests don't need the internet. */
export const answerDns = (page: Page, json: object) => page.route('https://dns.google/**', (route) => route.fulfill({ json }));

/** Opens the callback page signed in, as coming back from Google does, for someone new to the app. */
export const callbackLinkFor = async (name: string): Promise<string> => {
  expect((await auth.auth.admin.createUser({ email: emailFor(name), email_confirm: true, user_metadata: { name } })).error).toBeNull();
  const { data, error } = await auth.auth.admin.generateLink({ type: 'magiclink', email: emailFor(name), options: { redirectTo: `${WEB_URL}/auth/callback` } });
  expect(error).toBeNull();
  return data.properties!.action_link;
};
