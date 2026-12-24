// A student asks whether something they lost is at the desk. The meaning vector
// is computed first, so the request is saved and matched together or not at all.
import { callInternal, corsHeaders, embed, getCaller, json, serviceClient, toVector } from '../_shared/clients.ts';
import { matchingText } from '../_shared/deskMatching.ts';
import { allow } from '../_shared/redis.ts';
import { within } from '../_shared/within.ts';

const TEXT_LIMITS: Record<string, [number, number, string]> = {
  title: [3, 100, 'Name the item in 3 to 100 characters'],
  description: [10, 1000, 'Describe the item in 10 to 1000 characters'],
  category: [1, 40, 'Choose a category'],
  building_code: [1, 20, 'Choose where on campus'],
  roll_number: [1, 40, 'Enter your roll number'],
  contact_number: [5, 40, 'Enter a contact number'],
};

/** The checked details, or the message to show. The database checks them again. */
const readDetails = (body: Record<string, unknown>): Record<string, unknown> | string => {
  const details: Record<string, unknown> = {};
  for (const [field, [min, max, message]] of Object.entries(TEXT_LIMITS)) {
    const value = typeof body[field] === 'string' ? (body[field] as string).trim() : '';
    if (value.length < min || value.length > max) return message;
    details[field] = value;
  }
  const { floor_level: floor, area_id: area, lost_on: lost } = body;
  if (floor != null && !Number.isInteger(floor)) return 'Choose a floor';
  if (area != null && !(typeof area === 'string' && /^[0-9a-f-]{36}$/i.test(area))) return 'Choose an area from the list';
  if (typeof lost !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(lost) || Number.isNaN(Date.parse(lost))) return 'Choose the day you lost it';
  return { ...details, floor_level: floor ?? null, area_id: area ?? null, lost_on: lost };
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);

  const user = await getCaller(req);
  if (!user) return json({ error: 'Sign in first' }, 401);
  const service = serviceClient();
  const { data: caller } = await service.from('profiles').select('role, suspended_at').eq('id', user.id).maybeSingle();
  if (caller?.role !== 'STUDENT' || caller.suspended_at) {
    return json({ error: 'Only active student accounts can send a request' }, 403);
  }
  if (!(await allow('submit-request', user.id, 10, '1 m'))) {
    return json({ error: 'Too many requests. Try again in a minute.' }, 429);
  }

  const body = await req.json().catch(() => null);
  const details = readDetails(body && typeof body === 'object' ? body : {});
  if (typeof details === 'string') return json({ error: details }, 400);

  // Items logged while matching was down would otherwise be missed. Any still
  // unread afterwards reopen this request once they are read.
  await within(6000, callInternal('embed-item')).catch((problem) => console.error('Matching earlier items failed', problem));

  let vector: number[];
  try {
    vector = await embed(matchingText(details.title as string, details.category as string, details.description as string));
  } catch (problem) {
    console.error('Reading a request failed', problem);
    return json({ error: 'We couldn’t check the desk just now. Nothing was sent, so please try again.' }, 503);
  }
  const { data, error } = await service.rpc('service_submit_request', { student: user.id, details, vec: toVector(vector) });
  if (!error) return json(data);
  if (error.code === 'P0001') return json({ error: error.message }, 400);
  if (error.code === '42501') return json({ error: error.message }, 403);
  if (error.code?.startsWith('23') || error.code?.startsWith('22')) return json({ error: 'Check the details and try again' }, 400);
  console.error('Saving a request failed', error);
  return json({ error: 'Your request could not be saved. Please try again.' }, 500);
});
