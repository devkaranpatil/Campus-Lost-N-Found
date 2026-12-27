import { execSync } from 'child_process';
import path from 'path';

/**
 * Browser tests run against the local Supabase stack (`npm run db:start` at
 * the repo root) and start their own frontend on WEB_PORT.
 */
const status = Object.fromEntries(
  execSync('npx supabase status -o env', { cwd: path.join(__dirname, '..'), encoding: 'utf8' })
    .split('\n')
    .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map((match) => [match[1], match[2]])
);

export const SUPABASE_URL = status.API_URL;
export const PUBLISHABLE_KEY = status.PUBLISHABLE_KEY || status.ANON_KEY;
export const SECRET_KEY = status.SECRET_KEY || status.SERVICE_ROLE_KEY;
export const DB_URL = status.DB_URL;
export const MAILPIT_URL = status.MAILPIT_URL;
export const WEB_PORT = 5198;
export const WEB_URL = `http://localhost:${WEB_PORT}`;

if (!SUPABASE_URL?.includes('127.0.0.1')) {
  throw new Error('Browser tests only run against the local Supabase stack');
}
