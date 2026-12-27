// Chat helper for students: turns plain words into a filled-in Ask form.
// It never looks at the desk, so it can't reveal what is there.
import { composeReply, isFinder, missingFields, sanitizeDraft, updateDraft } from '../_shared/assistantParser.ts';
import { corsHeaders, getCaller, json, serviceClient } from '../_shared/clients.ts';
import { allow } from '../_shared/redis.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const user = await getCaller(req);
  if (!user) return json({ error: 'Sign in first' }, 401);
  const { data: caller } = await serviceClient().from('profiles').select('role, suspended_at').eq('id', user.id).maybeSingle();
  if (caller?.role !== 'STUDENT' || caller.suspended_at) return json({ error: 'The helper is for active student accounts' }, 403);
  if (!(await allow('assistant', user.id, 20, '1 m'))) {
    return json({ error: 'You are sending messages too quickly. Wait a minute and try again.' }, 429);
  }

  const body = await req.json().catch(() => null);
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text) return json({ error: 'Tell me what you lost' }, 400);
  if (text.length > 500) return json({ error: 'Please keep it under 500 characters' }, 400);

  const previous = sanitizeDraft(body.draft);
  if (isFinder(text)) {
    return json({
      draft: previous,
      missing: missingFields(previous),
      reply: 'Thank you for picking it up. Please take it to the guard desk and ask for a receipt. If you lost something yourself, tell me about that.',
    });
  }
  const draft = updateDraft(previous, text);
  return json({ draft, missing: missingFields(draft), reply: composeReply(draft, text) });
});
