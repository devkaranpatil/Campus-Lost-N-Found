import { createClient } from '@supabase/supabase-js';
import { clearDesk, sql } from './db';
import { SECRET_KEY, SUPABASE_URL } from './env';

/** Deletes every test account with its requests, items and photos. */
export default async function globalTeardown() {
  const admin = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false } });
  const photos = await sql`select name from storage.objects where bucket_id = 'campus-desk-photos'
    and split_part(name, '/', 1) in (select id::text from auth.users where email like '%@e2e.test')`;
  if (photos.length) await admin.storage.from('campus-desk-photos').remove(photos.map((photo) => photo.name as string));
  await clearDesk();
  await sql`delete from campus.areas where name like 'E2E area %'`;
  const users = await sql`select id from auth.users where email like '%@e2e.test'`;
  for (const user of users) await admin.auth.admin.deleteUser(user.id as string);
  await sql.end();
}
