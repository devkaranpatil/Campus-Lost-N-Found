// Computes a report's meaning vector (gte-small) and creates match alerts.
// The app calls this right after a report is created or its text is edited.
import { corsHeaders, embed, getCaller, json, serviceClient, toVector } from '../_shared/clients.ts';
import { allow } from '../_shared/redis.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const user = await getCaller(req);
  if (!user) return json({ error: 'Sign in first' }, 401);
  if (!(await allow('embed-item', user.id, 30, '1 m'))) {
    return json({ error: 'Too many requests. Try again in a minute.' }, 429);
  }

  const { item_id: itemId } = await req.json().catch(() => ({}));
  if (typeof itemId !== 'string' || !/^[0-9a-f-]{36}$/i.test(itemId)) {
    return json({ error: 'A valid item_id is required' }, 400);
  }

  const service = serviceClient();
  const [{ data: item }, { data: caller }] = await Promise.all([
    service.from('items').select('id, title, description, category, reporter_id').eq('id', itemId).maybeSingle(),
    service.from('profiles').select('role, suspended_at').eq('id', user.id).maybeSingle(),
  ]);
  if (!item) return json({ error: 'Item not found' }, 404);
  const callerIsGuard = caller?.role === 'ADMIN' && !caller?.suspended_at;
  if (item.reporter_id !== user.id && !callerIsGuard) {
    return json({ error: 'You can only process your own reports' }, 403);
  }

  const vector = await embed(`${item.title}. ${item.category}. ${item.description}`);
  const { data: created, error } = await service.rpc('service_store_embedding', {
    target_id: itemId,
    vec: toVector(vector),
  });
  if (error) return json({ error: error.message }, 500);

  return json({ alerts_created: created });
});
