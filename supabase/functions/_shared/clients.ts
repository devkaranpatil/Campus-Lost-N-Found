// Shared helpers for the campus Edge Functions.
import { createClient } from 'npm:@supabase/supabase-js@2.119.0';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const PUBLIC_KEY = Deno.env.get('SUPABASE_PUBLISHABLE_KEY') ?? Deno.env.get('SUPABASE_ANON_KEY')!;
const SECRET_KEY = Deno.env.get('SUPABASE_SECRET_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

/** Acts as the caller (their JWT, or anonymous), so RLS applies. */
export const callerClient = (req: Request) =>
  createClient(SUPABASE_URL, PUBLIC_KEY, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: 'campus' },
  });

/** Service role: bypasses RLS. Only used after the function has checked the caller. */
export const serviceClient = () =>
  createClient(SUPABASE_URL, SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: 'campus' },
  });

/** The signed-in user behind the request, or null. */
export const getCaller = async (req: Request) => {
  const header = req.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token || token === PUBLIC_KEY) return null;
  const { data, error } = await callerClient(req).auth.getUser(token);
  return error ? null : data.user;
};

/** True for calls one of our own functions makes to another. */
export const isInternal = (req: Request) => req.headers.get('x-internal-key') === SECRET_KEY;

/** Calls another Edge Function, which gets its own worker and processing budget. */
export const callInternal = async (name: string) => {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: { apikey: PUBLIC_KEY, 'x-internal-key': SECRET_KEY, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!res.ok) throw new Error(`${name} answered ${res.status}`);
  await res.body?.cancel();
};

/** gte-small sentence embeddings (384 numbers), built into the Edge Runtime. */
// deno-lint-ignore no-explicit-any
const model = new (globalThis as any).Supabase.ai.Session('gte-small');

export const embed = async (text: string): Promise<number[]> =>
  (await model.run(text.slice(0, 2000), { mean_pool: true, normalize: true })) as number[];

export const toVector = (values: number[]) => `[${values.join(',')}]`;
