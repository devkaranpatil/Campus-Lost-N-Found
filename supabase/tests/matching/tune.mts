/**
 * Scores the labelled pairs with the real matching model and shows what each
 * threshold would catch. Local stack only. Needs `npm run functions:serve`.
 *
 *   npm run tune:matching            all pairs
 *   npm run tune:matching -- 2       the first 2 of each kind (a quick check)
 */
import { callFunction, logItem, signUp, sql, tidy, today } from '../support.ts';
import { PAIRS, type Pair } from './pairs.ts';

const most = Number(process.argv[2]) || PAIRS.length;
const chosen = [...PAIRS.filter((p) => p.same).slice(0, most), ...PAIRS.filter((p) => !p.same).slice(0, most)];

/** How strongly one pair matches, with the same boosts as campus_private.match_strength. */
const score = async (pair: Pair, guard: Awaited<ReturnType<typeof signUp>>, student: typeof guard) => {
  const [item_title, item_category, item_description] = pair.found;
  const { item_id } = await logItem(guard, null, { item_title, item_category, item_description });
  const [title, category, description] = pair.lost;
  // Submitting also reads the item that is waiting.
  const sent = await callFunction('submit-request', {
    title, category, description, building_code: 'A2', floor_level: 1, lost_on: today, roll_number: 'TUNE1', contact_number: '9000000000',
  }, student);
  if (sent.status !== 200) throw new Error(`${title}: ${sent.data.error}`);
  const [row] = await sql`
    select (1 - (i.embedding operator(extensions.<=>) r.embedding))::float as similarity
    from campus_private.desk_item_embeddings i, campus_private.request_embeddings r
    where i.item_id = ${item_id} and r.request_id = ${sent.data.request_id}`;
  // Removed so the student stays under the weekly limit and pairs don't mix.
  await sql`delete from campus.requests where id = ${sent.data.request_id}`;
  await sql`delete from campus.desk_items where id = ${item_id}`;
  return row.similarity + 0.05 - (category === item_category ? 0 : 0.03);
};

try {
  const [guard, student] = await Promise.all([signUp('Tuner', 'GUARD'), signUp('Asker')]);
  const results: { pair: Pair; strength: number }[] = [];
  for (const pair of chosen) results.push({ pair, strength: await score(pair, guard, student) });

  for (const { pair, strength } of results.sort((a, b) => b.strength - a.strength)) {
    console.log(strength.toFixed(3), pair.same ? 'same     ' : 'different', `${pair.lost[0]} / ${pair.found[0]}`);
  }
  const yes = results.filter((r) => r.pair.same);
  const no = results.filter((r) => !r.pair.same);
  console.log('\nthreshold  true matches caught  wrong matches');
  let best = 0;
  for (let t = 0.76; t <= 0.941; t += 0.01) {
    const caught = yes.filter((r) => r.strength >= t).length;
    if (caught >= yes.length * 0.95) best = t;
    console.log(`${t.toFixed(2)}       ${caught}/${yes.length}                ${no.filter((r) => r.strength >= t).length}/${no.length}`);
  }
  console.log(best ? `\nHighest threshold that still catches 95% of true matches: ${best.toFixed(2)}` : '\nNo threshold in this range catches 95% of true matches.');
  console.log("To change it, add a migration that updates 'match_threshold' in campus_private.settings.");
} finally {
  await tidy();
}
