// Chat helper: reads a description with the keyword parser, then finds open
// reports that MEAN the same thing (gte-small vectors), not just share words.
// Works signed in or out; matches are limited to open, public reports.
import {
  CAMPUS_LOCATIONS,
  ITEM_CATEGORIES,
  composeReply,
  missingFields,
  updateDraft,
  type AssistantDraft,
} from '../_shared/assistantParser.ts';
import { callerClient, corsHeaders, embed, getCaller, json, toVector } from '../_shared/clients.ts';
import { allow, cached, callerKey, hashKey } from '../_shared/redis.ts';

/** Keeps only valid, known values from the draft the client sends back. */
const readDraft = (value: unknown): AssistantDraft => {
  if (!value || typeof value !== 'object') return {};
  const raw = value as Record<string, unknown>;
  const draft: AssistantDraft = {};
  if (raw.type === 'LOST' || raw.type === 'FOUND') draft.type = raw.type;
  if ((ITEM_CATEGORIES as readonly unknown[]).includes(raw.category)) draft.category = raw.category as AssistantDraft['category'];
  if ((CAMPUS_LOCATIONS as readonly unknown[]).includes(raw.location)) draft.location = raw.location as AssistantDraft['location'];
  if (typeof raw.itemDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.itemDate)) draft.itemDate = raw.itemDate;
  if (typeof raw.title === 'string') draft.title = raw.title.slice(0, 100);
  if (typeof raw.description === 'string') draft.description = raw.description.slice(0, 1000);
  return draft;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const user = await getCaller(req);
  if (!(await allow('assistant', callerKey(req, user?.id), 20, '1 m'))) {
    return json({ error: 'You are sending messages too quickly. Wait a minute and try again.' }, 429);
  }

  const body = await req.json().catch(() => ({}));
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text) return json({ error: 'Tell me what you lost or found' }, 400);
  if (text.length > 500) return json({ error: 'Please keep it under 500 characters' }, 400);

  const draft = updateDraft(readDraft(body.draft), text);

  // Semantic search: lost -> look among found reports, and vice versa.
  const wantType = draft.type === 'LOST' ? 'FOUND' : draft.type === 'FOUND' ? 'LOST' : null;
  // Embeddings are deterministic, so identical questions reuse the cached vector.
  const query = `${draft.title ?? ''}. ${draft.category ?? ''}. ${draft.description ?? text}`;
  const vector = await cached(`emb:${await hashKey(query)}`, 60 * 60 * 24, () => embed(query));
  const client = callerClient(req);
  const { data: hits, error: matchError } = await client.rpc('match_items', {
    query_embedding: toVector(vector),
    want_type: wantType,
    want_category: draft.category ?? null,
    min_similarity: 0.78,
    max_results: 5,
  });
  if (matchError) return json({ error: matchError.message }, 500);

  const ids = (hits ?? []).map((hit: { id: string }) => hit.id);
  let matches: Record<string, unknown>[] = [];
  if (ids.length > 0) {
    const { data, error } = await client
      .from('items')
      .select('id, title, type, category, location, status, item_date, item_images(storage_path, position)')
      .in('id', ids);
    if (error) return json({ error: error.message }, 500);
    const order = new Map(ids.map((id: string, index: number) => [id, index]));
    matches = (data ?? []).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }

  return json({
    draft,
    missing: missingFields(draft),
    reply: composeReply(draft, matches.length),
    matches,
  });
});
