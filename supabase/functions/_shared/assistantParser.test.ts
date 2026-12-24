/**
 * The chat helper's reading of places. No database needed:
 *   npm run test:unit
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLACES,
  PLACE_ALIASES,
  composeReply,
  isFinder,
  missingFields,
  parseLevel,
  parsePlace,
  sanitizeDraft,
  updateDraft,
} from './assistantParser.ts';

const NOW = new Date(2026, 10, 10);

test('named spots resolve to their building, floor and area', () => {
  assert.deepEqual(parsePlace('I lost my grey casio calculator in the library yesterday'), { building: 'A2', level: 1, area: 'Library' });
  assert.deepEqual(parsePlace('left it in the reading hall'), { building: 'A2', level: 1, area: 'Reading hall' });
  assert.deepEqual(parsePlace('left it in the gym'), { building: 'F', level: -1, area: 'Gym' });
  assert.deepEqual(parsePlace('found near the main auditorium'), { building: 'F', level: 0, area: 'Main auditorium' });
  assert.deepEqual(parsePlace('at the T&P office'), { building: 'A1', level: 1, area: 'T&P office' });
  assert.deepEqual(parsePlace('in the fab lab'), { building: 'FABLAB', level: 0, area: 'Fab Lab' });
  assert.deepEqual(parsePlace('robotics workshop'), { building: 'EDC', level: 0, area: 'Robotics club workshop' });
});

test('a building, with or without a floor', () => {
  assert.deepEqual(parsePlace('lost on the second floor of A3'), { building: 'A3', level: 2 });
  assert.deepEqual(parsePlace('f building 3rd floor'), { building: 'F', level: 3 });
  assert.deepEqual(parsePlace('found on the ground floor of a2'), { building: 'A2', level: 0 });
  assert.deepEqual(parsePlace('near a2 library'), { building: 'A2', level: 1, area: 'Library' });
  assert.deepEqual(parsePlace('girls hostel 2nd floor'), { building: 'GH', level: 2 });
  assert.deepEqual(parsePlace("in the boys' hostel"), { building: 'BH' });
  assert.deepEqual(parsePlace('lost it in the canteen'), { building: 'CANTEEN' });
});

test('a floor the building does not have is ignored', () => {
  assert.deepEqual(parsePlace('found in a1 basement'), { building: 'A1' });
  assert.deepEqual(parsePlace('A2 5th floor'), { building: 'A2' });
});

test('outdoor places need no floor', () => {
  assert.deepEqual(parsePlace('left on the cricket ground'), { building: 'GROUND' });
  assert.deepEqual(parsePlace('at the basketball court'), { building: 'BASKETBALL' });
  assert.deepEqual(parsePlace('on the lawn'), { building: 'LAWN' });
  assert.deepEqual(parsePlace('near the main gate'), { building: 'GATE' });
});

test('item words are not mistaken for places', () => {
  assert.deepEqual(parsePlace('lost my library card in the canteen'), { building: 'CANTEEN' });
  assert.deepEqual(parsePlace('gym bag lost in a3'), { building: 'A3' });
  assert.equal(parsePlace('lost my cricket bat'), undefined);
  assert.equal(parsePlace('somewhere in the hostel'), undefined);
  assert.equal(parsePlace('I lost my wallet'), undefined);
});

test('floors are read in words and numbers', () => {
  assert.equal(parseLevel('on the first floor'), 1);
  assert.equal(parseLevel('4th floor corridor'), 4);
  assert.equal(parseLevel('floor 3'), 3);
  assert.equal(parseLevel('in the basement'), -1);
  assert.equal(parseLevel('ground floor'), 0);
  assert.equal(parseLevel('on the cricket ground'), undefined);
});

test('the conversation asks for the floor, then accepts a short answer', () => {
  const first = 'I lost my black wallet in A3 yesterday';
  let draft = updateDraft({}, first, NOW);
  assert.equal(draft.building, 'A3');
  assert.equal(draft.level, undefined);
  assert.deepEqual(missingFields(draft), ['level']);
  assert.match(composeReply(draft, first), /Which floor of the A3 building\?/);

  draft = updateDraft(draft, '2', NOW);
  assert.equal(draft.level, 2);
  assert.deepEqual(missingFields(draft), []);
  assert.match(composeReply(draft, '2'), /at A3 building, 2nd floor/);
});

test('a short floor answer the building does not have is not accepted', () => {
  const draft = updateDraft({ category: 'Keys', building: 'A2', itemDate: '2026-11-09' }, '5', NOW);
  assert.equal(draft.level, undefined);
  assert.deepEqual(missingFields(draft), ['level']);
});

test('a bare "hostel" asks which one', () => {
  const text = 'I lost my keys in the hostel today';
  const draft = updateDraft({}, text, NOW);
  assert.equal(draft.building, undefined);
  assert.match(composeReply(draft, text), /Which hostel/);
});

test('a short answer to "Which hostel?" picks the hostel', () => {
  const asked = updateDraft({}, 'I lost my keys in the hostel today', NOW);
  assert.equal(updateDraft(asked, 'girls', NOW).building, 'GH');
  assert.equal(updateDraft(asked, "the boys'", NOW).building, 'BH');
  assert.equal(updateDraft(asked, 'Ladies', NOW).building, 'GH');
  const withFloor = updateDraft(asked, 'boys, 3rd floor', NOW);
  assert.equal(withFloor.building, 'BH');
  assert.equal(withFloor.level, 3);
  // Only a short answer counts, and only while no building is known.
  assert.equal(updateDraft(asked, 'my friend the girls captain has it', NOW).building, undefined);
  assert.equal(updateDraft({ building: 'A2' }, 'boys', NOW).building, 'A2');
});

test('an outdoor place completes the draft without a floor', () => {
  const text = 'lost my bottle on the lawn today';
  const draft = updateDraft({}, text, NOW);
  assert.equal(draft.building, 'LAWN');
  assert.deepEqual(missingFields(draft), []);
  assert.match(composeReply(draft, text), /at Lawn/);
});

test('a draft sent back by the browser is cleaned', () => {
  assert.deepEqual(sanitizeDraft({ type: 'LOST', building: 'A2', level: 1, area: ' Library ' }), { building: 'A2', level: 1, area: 'Library' });
  assert.deepEqual(sanitizeDraft({ building: 'constructor', level: 1 }), {});
  assert.deepEqual(sanitizeDraft({ building: 'A2', level: 7, area: 'Library' }), { building: 'A2' });
  assert.deepEqual(sanitizeDraft({ building: 'A2', level: '1' }), { building: 'A2' });
  assert.deepEqual(sanitizeDraft({ building: 'LAWN', level: 0 }), { building: 'LAWN' });
  assert.deepEqual(sanitizeDraft({ location: 'Library' }), {});
  assert.deepEqual(sanitizeDraft('nonsense'), {});
});

test('every alias points at a real place and floor', () => {
  for (const [phrase, place] of PLACE_ALIASES) {
    const known = PLACES[place.building];
    assert.ok(known, `${phrase}: unknown building ${place.building}`);
    if (place.level !== undefined) assert.ok(known.levels.includes(place.level), `${phrase}: ${place.building} has no level ${place.level}`);
    if (place.area !== undefined) assert.notEqual(place.level, undefined, `${phrase}: an area needs a floor`);
  }
});

test('the helper never says whether something is at the desk', () => {
  const text = 'I lost my black wallet in the library yesterday';
  const reply = composeReply(updateDraft({}, text, NOW), text);
  assert.match(reply, /^You lost "Black wallet" at Library, A2 building, 1st floor on 2026-11-09\./);
  assert.match(reply, /check the details/i);
  assert.doesNotMatch(reply, /match|report/i);
});

test('someone who found an item is sent to the guard desk', () => {
  assert.equal(isFinder('I found a phone in the canteen'), true);
  assert.equal(isFinder('I lost my phone in the canteen'), false);
  assert.equal(isFinder('has anyone found my phone'), false);
});
