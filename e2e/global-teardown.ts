import { createClient } from '@supabase/supabase-js';
import { SECRET_KEY, SUPABASE_URL } from './env';

/** Deletes every test account (and, by cascade, its campus data). */
export default async function globalTeardown() {
  const admin = createClient(SUPABASE_URL, SECRET_KEY, { auth: { persistSession: false } });
  for (let page = 1; page < 20; page += 1) {
    const { data } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    const users = data?.users ?? [];
    for (const user of users) {
      if (user.email?.endsWith('@e2e.test')) await admin.auth.admin.deleteUser(user.id);
    }
    if (users.length < 200) break;
  }
}
