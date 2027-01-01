/**
 * The move from the old student-to-student app: what is carried over, what
 * stops it, and what is closed afterwards. The move itself runs on sample old
 * data in a transaction that is always rolled back.
 */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import type { TransactionSql } from 'postgres';
import { anon, call, service, signUp, sql, tidy, today, type Session } from './support.ts';

let finder: Session, loser: Session, stranger: Session, guard: Session, admin: Session;
const oldItems: string[] = [];

before(async () => {
  finder = await signUp('Oldfinder');
  loser = await signUp('Oldloser');
  stranger = await signUp('Stranger');
  guard = await signUp('Oldguard', 'GUARD');
  admin = await signUp('Oldadmin', 'ADMIN');
});
after(async () => {
  await sql`delete from campus.items where id = any(${oldItems})`;
  await tidy();
});

const rolledBack = async (run: (tx: TransactionSql) => Promise<void>) => {
  const undo = new Error('undo');
  await sql.begin(async (tx) => { await run(tx); throw undo; }).catch((err) => { if (err !== undo) throw err; });
};
const oldReport = async (tx: TransactionSql | typeof sql, reporter: Session, fields: Record<string, unknown> = {}) => {
  const row = {
    reporter_id: reporter.id, type: 'FOUND', title: 'Old black wallet', description: 'Black leather wallet, two folds',
    category: 'Wallets', building_code: 'A2', floor_level: 1, item_date: today, contact_info: 'Room 12', location: 'x', ...fields,
  };
  const [item] = await tx`insert into campus.items ${tx(row)} returning id`;
  return item.id as string;
};
const oldClaim = async (tx: TransactionSql | typeof sql, item: string, who: Session, status = 'PENDING') => {
  const [claim] = await tx`insert into campus.claims ${tx({ item_id: item, claimant_id: who.id, student_name: who.name, contact_number: '9000000000' })} returning id`;
  if (status !== 'PENDING') await tx`update campus.claims set status = ${status} where id = ${claim.id}`;
  return claim.id as string;
};

test('items at the desk move with their details, photos, receipt and a log entry', () => rolledBack(async (tx) => {
  const open = await oldReport(tx, finder, { custody: 'AT_DESK', desk_received_at: '2026-12-01T10:00:00Z', verification_question: 'Whose photo is inside?' });
  await tx`insert into campus.item_secrets values (${open}, 'A brown dog')`;
  await tx`insert into campus.item_images (item_id, storage_path, position) values (${open}, ${`${finder.id}/${open}/a.jpg`}, 0), (${open}, ${`${finder.id}/${open}/b.jpg`}, 1)`;
  await tx`insert into campus.audit_log (actor_id, actor_name, actor_role, action, target_type, target_id, summary) values (${guard.id}, 'Oldguard', 'GUARD', 'ITEM_AT_DESK', 'ITEM', ${open}, 'x')`;
  const archived = await oldReport(tx, finder, { custody: 'AT_DESK', status: 'ARCHIVED', category: 'Books', title: 'Archived maths book' });
  const returned = await oldReport(tx, finder, { custody: 'AT_DESK', status: 'RETURNED' });
  const donated = await oldReport(tx, finder, { custody: 'AT_DESK', status: 'ARCHIVED', disposal_outcome: 'DONATED', disposed_at: new Date() });
  const elsewhere = await oldReport(tx, finder);
  // Saved before places existed, and never placed since.
  await tx`select set_config('campus.legacy_placement', 'on', true)`;
  await tx`update campus.items set building_code = null, floor_level = null, area_id = null where id = ${archived}`;
  // The label is written by the trigger, so set it with the trigger off.
  await tx`alter table campus.items disable trigger items_before_write`;
  await tx`update campus.items set location = 'Main Building' where id = ${archived}`;
  await tx`alter table campus.items enable trigger items_before_write`;

  await tx`select campus_private.run_switchover()`;

  const moved = await tx`select * from campus.desk_items where moved_from = any(${[open, archived, returned, donated, elsewhere]})`;
  assert.deepEqual(moved.map((row) => row.moved_from).sort(), [open, archived].sort());
  const item = moved.find((row) => row.moved_from === open)!;
  assert.equal(item.state, 'HELD');
  assert.equal(item.high_value, true);
  assert.equal(item.received_at.toISOString(), '2026-12-01T10:00:00.000Z');
  assert.equal(item.logged_by, guard.id, 'the guard who took it in still cannot approve its release');
  assert.equal(moved.find((row) => row.moved_from === archived)!.location, 'Main Building');
  const [details] = await tx`select * from campus.desk_item_details where item_id = ${item.id}`;
  assert.match(details.marks, /Whose photo is inside\? A brown dog/);
  const photos = await tx`select bucket, storage_path from campus.desk_item_photos where item_id = ${item.id} order by position`;
  assert.deepEqual(photos.map((row) => [row.bucket, row.storage_path.slice(-5)]), [['campus-item-images', 'a.jpg'], ['campus-item-images', 'b.jpg']]);
  const [receipt] = await tx`select * from campus.finder_receipts where item_id = ${item.id}`;
  assert.equal(receipt.finder_id, finder.id);
  assert.equal(receipt.finder_contact, 'Room 12');
  assert.equal((await tx`select 1 from campus.audit_events where target_id = ${item.id} and action = 'ITEM_MOVED'`).length, 1);

  // Running it twice moves nothing twice.
  await tx`select campus_private.run_switchover()`;
  assert.equal((await tx`select 1 from campus.desk_items where moved_from = ${open}`).length, 1);
}));

test('an accepted claim on an item at the desk stops the move', () => rolledBack(async (tx) => {
  const item = await oldReport(tx, finder, { custody: 'AT_DESK' });
  await oldClaim(tx, item, loser, 'ACCEPTED');
  await assert.rejects(tx.savepoint((inner) => inner`select campus_private.run_switchover()`), /accepted claim/i);
}));

test('people with open reports or claims are told what to do now', () => rolledBack(async (tx) => {
  await oldReport(tx, loser, { type: 'LOST', title: 'My lost umbrella' });
  const found = await oldReport(tx, finder);
  await oldClaim(tx, found, stranger);
  await tx`delete from campus.notifications where recipient_id = any(${[loser.id, finder.id, stranger.id]})`;
  await tx`select campus_private.run_switchover()`;
  const alerts = await tx`select recipient_id, message, link from campus.notifications where recipient_id = any(${[loser.id, finder.id, stranger.id]})`;
  const of = (who: Session) => alerts.filter((row) => row.recipient_id === who.id);
  assert.equal(of(loser).length, 1);
  assert.match(of(loser)[0].message, /My lost umbrella/);
  assert.equal(of(loser)[0].link, '/ask');
  assert.match(of(finder)[0].message, /guard desk/);
  assert.equal(of(stranger)[0].link, '/ask');
}));

test('old records are readable only by the people involved and reviewers, and nobody can change them', async () => {
  const item = await oldReport(sql, finder);
  oldItems.push(item);
  const claim = await oldClaim(sql, item, loser);
  await sql`insert into campus.messages (claim_id, sender_id, body) values (${claim}, ${loser.id}, 'Is it mine?')`;
  const sees = async (who: Session, table: string, column: string, id: string) =>
    ((await who.client.from(table).select('*').eq(column, id)).data ?? []).length;
  for (const who of [finder, loser, admin]) {
    assert.equal(await sees(who, 'items', 'id', item), 1, who.name);
    assert.equal(await sees(who, 'claims', 'id', claim), 1, who.name);
    assert.equal(await sees(who, 'messages', 'claim_id', claim), 1, who.name);
  }
  for (const who of [stranger, guard]) {
    assert.equal(await sees(who, 'items', 'id', item), 0, who.name);
    assert.equal(await sees(who, 'claims', 'id', claim), 0, who.name);
    assert.equal(await sees(who, 'messages', 'claim_id', claim), 0, who.name);
  }
  assert.ok((await anon.from('items').select('id').limit(1)).error, 'signed-out visitors have no access');
  assert.ok((await anon.from('item_images').select('id').limit(1)).error);

  assert.ok((await finder.client.from('items').update({ title: 'Changed title' }).eq('id', item)).error);
  assert.ok((await finder.client.from('items').delete().eq('id', item)).error);
  assert.ok((await finder.client.from('items').insert({ type: 'LOST', title: 'New one', description: 'A new old report', category: 'Other', building_code: 'A2', floor_level: 1, item_date: today, contact_info: 'x' })).error);
  assert.ok((await loser.client.from('messages').insert({ claim_id: claim, body: 'hello' })).error);
  assert.ok((await stranger.client.from('claims').insert({ item_id: item, student_name: 'S', contact_number: '1' })).error);
  assert.ok((await stranger.client.from('moderation_reports').insert({ item_id: item, reason: 'SPAM' })).error);
});

test('old photos are private: involved people and reviewers only, and held ones stay', async () => {
  const item = await oldReport(sql, finder);
  oldItems.push(item);
  await oldClaim(sql, item, loser);
  const paths = [`${finder.id}/${item}/kept.jpg`, `${finder.id}/${item}/spare.jpg`];
  for (const path of paths) {
    assert.ifError((await service.storage.from('campus-item-images').upload(path, new Uint8Array([255, 216, 255, 217]), { contentType: 'image/jpeg' })).error);
    await sql`insert into campus.item_images (item_id, storage_path) values (${item}, ${path})`;
  }
  const [desk] = await sql`insert into campus.desk_items (title, category, building_code, floor_level, location, high_value, logged_by, logged_by_name)
    values ('Held wallet', 'Other', 'A2', 1, 'A2', false, ${guard.id}, 'x') returning id`;
  await sql`insert into campus.desk_item_photos (item_id, bucket, storage_path) values (${desk.id}, 'campus-item-images', ${paths[0]})`;
  try {
    const opens = async (who: Session, path: string) => !(await who.client.storage.from('campus-item-images').createSignedUrl(path, 60)).error;
    for (const who of [finder, loser, admin]) assert.equal(await opens(who, paths[1]), true, who.name);
    assert.equal(await opens(guard, paths[0]), true, 'guards see photos of items they hold');
    assert.equal(await opens(guard, paths[1]), false);
    assert.equal(await opens(stranger, paths[0]), false);
    const url = service.storage.from('campus-item-images').getPublicUrl(paths[0]).data.publicUrl;
    assert.notEqual((await fetch(url)).status, 200, 'the public link is closed');
    assert.ok((await finder.client.storage.from('campus-item-images').upload(`${finder.id}/new.jpg`, new Uint8Array([255, 216, 255, 217]), { contentType: 'image/jpeg' })).error);

    await finder.client.storage.from('campus-item-images').remove(paths);
    const { data: left } = await service.storage.from('campus-item-images').list(`${finder.id}/${item}`);
    assert.deepEqual(left!.map((file) => file.name), ['kept.jpg']);
  } finally {
    await service.storage.from('campus-item-images').remove(paths);
  }
});

test('an old claim shows nothing about an item the college now holds', async () => {
  const item = await oldReport(sql, finder);
  oldItems.push(item);
  const claim = await oldClaim(sql, item, loser);
  const path = `${finder.id}/${item}/held.jpg`;
  assert.ifError((await service.storage.from('campus-item-images').upload(path, new Uint8Array([255, 216, 255, 217]), { contentType: 'image/jpeg' })).error);
  await sql`insert into campus.item_images (item_id, storage_path) values (${item}, ${path})`;
  const [desk] = await sql`insert into campus.desk_items (title, category, building_code, floor_level, location, high_value, logged_by, logged_by_name, moved_from)
    values ('Moved wallet', 'Other', 'A2', 1, 'A2', false, ${guard.id}, 'x', ${item}) returning id`;
  await sql`insert into campus.desk_item_photos (item_id, bucket, storage_path) values (${desk.id}, 'campus-item-images', ${path})`;
  try {
    const rows = async (who: Session, table: string, column: string, id: string) => ((await who.client.from(table).select('*').eq(column, id)).data ?? []).length;
    const opens = async (who: Session) => !(await who.client.storage.from('campus-item-images').createSignedUrl(path, 60)).error;
    assert.equal(await rows(loser, 'items', 'id', item), 0);
    assert.equal(await rows(loser, 'item_images', 'item_id', item), 0);
    assert.equal(await opens(loser), false);
    // Exactly what the page asks for: the claim itself, without the item.
    const own = await loser.client.from('claims').select('id, item_title, items(id)').is('items', null);
    assert.ifError(own.error);
    assert.ok(own.data!.some((row) => row.id === claim));
    for (const who of [finder, admin]) assert.equal(await rows(who, 'items', 'id', item), 1, who.name);
  } finally {
    await sql`delete from campus.desk_items where id = ${desk.id}`;
    await service.storage.from('campus-item-images').remove([path]);
  }
});

test('only the functions the new app uses can be called', async () => {
  const callable = async (role: string) => (await sql`
    select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'campus' and has_function_privilege(${role}, p.oid, 'execute') order by 1`).map((row) => row.name as string);
  assert.deepEqual(await callable('anon'), ['check_receipt']);
  assert.deepEqual(await callable('authenticated'), [
    'add_note', 'admin_decide', 'appeal_request', 'ask_correction', 'check_receipt', 'complete_release', 'custody_insights',
    'decide_correction', 'decide_disposal', 'desk_heat', 'desk_settings', 'export_my_data', 'finish_stock_count', 'has_password', 'items_waiting_for_match',
    'leave_campus', 'link_item', 'list_users', 'log_desk_item', 'lookup_release', 'mark_all_notifications_read', 'mark_counted',
    'my_receipts', 'my_request', 'my_requests', 'open_case', 'principal_decide', 'propose_disposal', 'red_flags', 'reissue_code',
    'rename_staff', 'restore_item', 'review_queue', 'revoke_approval', 'rule_out_item', 'send_request_message', 'set_high_value',
    'set_high_value_categories', 'set_user_role', 'set_user_suspension', 'start_stock_count', 'trace_item', 'user_history', 'verify_log', 'withdraw_request',
  ]);
  const jobs = (await sql`select jobname from cron.job`).map((row) => row.jobname);
  assert.ok(!jobs.includes('campus-expiry-sweep'));
  const live = (await sql`select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'campus' order by 1`).map((row) => row.tablename);
  assert.deepEqual(live, ['notifications', 'request_messages']);
});

test('leaving removes old reports but not an item the college holds', async () => {
  const leaver = await signUp('Leaver');
  const item = await oldReport(sql, leaver);
  const [desk] = await sql`insert into campus.desk_items (title, category, building_code, floor_level, location, high_value, logged_by, logged_by_name, moved_from)
    values ('Moved scarf', 'Clothing', 'A2', 1, 'A2', false, ${guard.id}, 'x', ${item}) returning id`;
  await call(leaver, 'leave_campus');
  assert.equal((await sql`select 1 from campus.items where id = ${item}`).length, 0);
  assert.equal((await sql`select 1 from campus.desk_items where id = ${desk.id}`).length, 1);
});
