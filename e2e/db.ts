// From the repo root's packages: the database tests use the same one.
import postgres from 'postgres';
import { DB_URL } from './env';

/** Set-up and clean-up only; the tests act through the app. */
export const sql = postgres(DB_URL, { max: 1 });

const TEST_USERS = sql`select id from auth.users where email like '%@e2e.test'`;

/** Removes requests and desk items made by test accounts, so tests don't match each other's items. */
export const clearDesk = async () => {
  await sql`delete from campus.stock_counts where started_by in (${TEST_USERS})`;
  await sql`delete from campus.requests where student_ref in (${TEST_USERS})`;
  await sql`delete from campus.desk_items where logged_by in (${TEST_USERS})`;
};
