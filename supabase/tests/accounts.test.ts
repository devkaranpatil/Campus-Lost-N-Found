/** Sign-in with Google, Facebook or Apple: the domain rule and accounts without a password. */
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { anon, call, tidy, refused, signUp, sql } from './support.ts';

after(tidy);

/** What Supabase Auth asks the database before it creates an account. */
const askHook = async (email: string, provider: string, metadata: Record<string, string> = {}) => {
  const event = { user: { email, app_metadata: { provider, providers: [provider] }, user_metadata: metadata } };
  const [row] = await sql`select campus_private.hook_before_user_created(${sql.json(event)}) as answer`;
  return row.answer as { error?: { message: string } };
};

test('the college email rule also covers Google, Facebook and Apple', async () => {
  const [before] = await sql`select value from campus_private.settings where key = 'allowed_email_domains'`;
  await sql`update campus_private.settings set value = '["pict.edu"]' where key = 'allowed_email_domains'`;
  try {
    for (const provider of ['google', 'facebook', 'apple']) {
      assert.match((await askHook('someone@gmail.com', provider)).error?.message ?? '', /campus email/, provider);
      assert.deepEqual(await askHook('someone@pict.edu', provider), {}, provider);
    }
    assert.match((await askHook('someone@gmail.com', 'email', { app: 'campus' })).error?.message ?? '', /campus email/);
    assert.deepEqual(await askHook('voter@gmail.com', 'email'), {});
  } finally {
    await sql`update campus_private.settings set value = ${before.value} where key = 'allowed_email_domains'`;
  }
  assert.deepEqual(await askHook('someone@gmail.com', 'google'), {}, 'any domain is fine when the rule is empty');
});

test('the app can tell whether an account has a password', async () => {
  const student = await signUp('Passless');
  assert.equal(await call(student, 'has_password'), true);
  // Supabase leaves this empty for someone who only ever signed in with Google.
  await sql`update auth.users set encrypted_password = '' where id = ${student.id}`;
  assert.equal(await call(student, 'has_password'), false);
  await refused({ client: anon }, 'has_password', {});
});
