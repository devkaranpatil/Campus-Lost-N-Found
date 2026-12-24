// Reads newly logged or corrected desk items (gte-small) and reopens requests
// they match. The desk calls it after logging, and submit-request before matching.
// Each call reads a few; callers repeat it while `more` is true.
import { corsHeaders, getCaller, isInternal, json, serviceClient } from '../_shared/clients.ts';
import { matchWaitingItems } from '../_shared/deskMatching.ts';
import { allow } from '../_shared/redis.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const service = serviceClient();
  if (!isInternal(req)) {
    const user = await getCaller(req);
    if (!user) return json({ error: 'Sign in first' }, 401);
    const { data: caller } = await service.from('profiles').select('role, suspended_at').eq('id', user.id).maybeSingle();
    if (!caller || caller.role === 'STUDENT' || caller.suspended_at) return json({ error: 'Only staff can do this' }, 403);
    if (!(await allow('embed-item', user.id, 60, '1 m'))) {
      return json({ error: 'Too many requests. Try again in a minute.' }, 429);
    }
  }

  try {
    return json(await matchWaitingItems(service));
  } catch (problem) {
    console.error('Matching failed', problem);
    return json({ error: 'Matching is not available right now. It will be tried again.' }, 503);
  }
});
