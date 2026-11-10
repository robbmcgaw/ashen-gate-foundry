import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';

const tick = () => new Promise(r => setTimeout(r, 5));
const WORK = {activityId: 'DT-ACT-WORKING', details: '[TEST] with the guild'};
const asks = (c, over = {}) => c.service.request({actorId: 'A1', start: 1, span: 2, ...WORK, ...over});

test('the starter activities are seeded once and a deleted one does not come back', async () => {
  const t = makeTable();
  assert.equal(await t.gm.service.seedLibrary(), true);
  assert.equal(await t.gm.service.seedLibrary(), false);
  assert.deepEqual(Object.keys(t.gm.service.library()).sort(), ['DT-ACT-CRAFTING', 'DT-ACT-RESEARCH', 'DT-ACT-SCRIBING', 'DT-ACT-WORKING']);
  await t.gm.service.deleteActivity('DT-ACT-CRAFTING');
  await t.gm.service.seedLibrary();
  assert.equal(t.gm.service.library()['DT-ACT-CRAFTING'], undefined);
});

test('the flow: set up, present, request, approve, resolve, release, announce', async () => {
  const t = await presented(makeTable());
  assert.equal(t.p1.service.model().period.lengthLabel, '7 days');
  const r = await asks(t.p1);
  assert.equal(r.status, 'pending');
  assert.equal(t.gm.service.model().queue.length, 1);
  await t.gm.service.approve(r.id, {gold: 10, reply: 'Fine.'});
  const resolved = await t.gm.service.resolve(r.id, {text: '[TEST] You earn their trust.'});
  assert.equal(resolved.status, 'resolved');
  // Unreleased: the player sees "Approved" and no result.
  const before = t.p1.service.model().characters[0].requests[0];
  assert.equal(before.statusLabel, 'Approved'); assert.equal(before.result, ''); assert.equal(before.resultReady, false);
  assert.deepEqual(t.p1.service.model().results, []);
  assert.equal(t.p1.pushes.filter(p => p.kind === 'result').length, 0);
  assert.deepEqual(await t.gm.service.release(), [r.id]);
  await tick();
  const got = t.p1.pushes.filter(p => p.kind === 'result');
  assert.equal(got.length, 1);
  assert.equal(got[0].payload.text, '[TEST] You earn their trust.');
  assert.equal(t.p2.pushes.filter(p => p.kind === 'result').length, 0, 'another player gets nothing');
  const after = t.p1.service.model().characters[0].requests[0];
  assert.equal(after.statusLabel, 'Done'); assert.equal(after.result, '[TEST] You earn their trust.');
  // Never announced automatically.
  assert.equal(t.chat.length, 0);
  assert.equal(after.announced, false);
  await t.p1.service.announce(r.id);
  assert.equal(t.chat.length, 1);
  assert.match(t.chat[0].html, /You earn their trust/);
  assert.equal(t.p1.service.model().characters[0].requests[0].announced, true);
  await assert.rejects(t.p1.service.announce(r.id), /already announced/);
  assert.equal(t.chat.length, 1);
});

test('players cannot see a period that is still being set up', async () => {
  const t = makeTable();
  await t.gm.service.seedLibrary();
  await t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  assert.equal(t.p1.service.getPeriod(), null);
  assert.equal(t.p1.service.model().period, null);
  assert.equal(t.gm.service.getPeriod().phase, 'setup');
  await assert.rejects(asks(t.p1, {span: 1}), /not been presented/);
  assert.equal(t.p1.service.getBudget('A1'), null);
});

test('the GM-only methods refuse a player and change nothing', async () => {
  const t = await presented(makeTable());
  const r = await asks(t.p1);
  const before = JSON.stringify(t.settings);
  const s = t.p1.service;
  const calls = [
    () => s.gmConfig(), () => s.saveConfig({unit: 'week'}), () => s.seedLibrary(), () => s.saveActivity({id: 'DT-ACT-X'}), () => s.deleteActivity('DT-ACT-WORKING'),
    () => s.previewImport({}), () => s.applyImport({}), () => s.createPeriod({}), () => s.updatePeriod({label: 'x'}), () => s.presentPeriod(), () => s.closePeriod(),
    () => s.approve(r.id, {}), () => s.adjust(r.id, {}), () => s.reject(r.id, {}), () => s.resolve(r.id, {text: 'x'}), () => s.release(), () => s.listRequests(),
  ];
  for (const call of calls) await assert.rejects(call(), /Only the GM/);
  assert.equal(JSON.stringify(t.settings), before);
  const api = (await import('../scripts/api.mjs')).createApi({service: s, open() {}, game: {user: {isGM: false}, settings: {get: () => true}}});
  for (const fn of [() => api.resolve(r.id, {text: 'x'}), () => api.gm.release(), () => api.gm.approve(r.id, {}), () => api.gm.config(), () => api.gm.importActivities({}), () => api.gm.closePeriod()]) await assert.rejects(fn(), /Only the GM/);
  assert.equal(JSON.stringify(t.settings), before);
});

test('a player cannot approve, resolve or release their own request by any route', async () => {
  const t = await presented(makeTable());
  const r = await asks(t.p1);
  await assert.rejects(t.p1.channel.ask('approve', {requestId: r.id}), /Unknown action/);
  await assert.rejects(t.p1.service.perform('approve', {id: 'p1', isGM: false}, {requestId: r.id}), /Unknown action/);
  assert.equal(t.gm.service.model().queue[0].status, 'pending');
});

test('players see only their own characters, requests and results', async () => {
  const t = await presented(makeTable());
  const mine = await asks(t.p1), theirs = await asks(t.p2, {actorId: 'A2'});
  await t.gm.service.approve(mine.id, {}); await t.gm.service.approve(theirs.id, {});
  await t.gm.service.resolve(theirs.id, {text: '[TEST] Secret result.'});
  await t.gm.service.release();
  const m1 = t.p1.service.model();
  assert.deepEqual(m1.characters.map(c => c.name), ['[TEST] Mira'], 'Pip is not in this downtime');
  assert.ok(!JSON.stringify(m1).includes('Secret result'), 'no trace of another player\'s result');
  // Around the fire (N1, Q4) every character of the downtime shows with name, portrait and one public word, and nothing else.
  assert.ok(!JSON.stringify({...m1, party: null}).includes('[TEST] Bram'));
  assert.deepEqual(m1.party.find(x => x.actorId === 'A2'), {actorId: 'A2', name: '[TEST] Bram', img: 'b.webp', status: 'Working', mine: false});
  assert.equal(m1.queue.length, 0);
  assert.ok(m1.log.every(e => !e.text.includes('Bram')));
  assert.equal(JSON.stringify(m1).includes('gm_note'), false);
  assert.throws(() => t.p1.service.getBudget('A2'), /character you own/);
  assert.deepEqual(t.p1.service.getBudget('A1'), {total: 7, spent: 2, remaining: 5, unit: 'day'});
  assert.equal(t.gm.service.model().characters.length, 2);
});

test('a player cannot request, cancel or announce for someone else\'s character', async () => {
  const t = await presented(makeTable());
  await assert.rejects(asks(t.p2, {actorId: 'A1'}), /character you own/);
  await assert.rejects(asks(t.p1, {actorId: 'NOPE'}), /no longer exists/);
  const r = await asks(t.p1);
  await assert.rejects(t.p2.service.cancel(r.id), /character you own/);
  await t.gm.service.approve(r.id, {}); await t.gm.service.resolve(r.id, {text: 'x'}); await t.gm.service.release();
  await assert.rejects(t.p2.service.announce(r.id), /Only the player/);
  await assert.rejects(t.gm.service.announce(r.id), /Only the player/);
  assert.equal(t.chat.length, 0);
});

test('player access off: a player is refused, a Test player is not, the GM always works', async () => {
  const off = await presented(makeTable({access: false}));
  await assert.rejects(asks(off.p1), /hidden this Ashen Gate player interface/);
  await asks(off.gm);
  const test = await presented(makeTable({access: false, testPlayers: ['p1']}));
  assert.equal((await asks(test.p1)).status, 'pending');
  await assert.rejects(test.p1.service.approve('x', {}), /Only the GM/);
  await assert.rejects(asks(test.p2), /hidden this Ashen Gate player interface/);
});

test('requests: overlap, bounds and the activity limit are refused and nothing is saved', async () => {
  const t = await presented(makeTable(), {maxActivities: 2});
  await asks(t.p1, {start: 2, span: 2});
  const rev = () => t.settings.state.rev;
  const before = rev();
  await assert.rejects(asks(t.p1, {start: 3, span: 1}), /Day 3 already has/);
  await assert.rejects(asks(t.p1, {start: 7, span: 2}), /period ends at day 7/);
  assert.equal(rev(), before);
  await asks(t.p1, {start: 6, span: 1});
  await assert.rejects(asks(t.p1, {start: 1, span: 1}), /allows 2 activities each/);
});

test('scribing takes its time and gold from GM Setup; a cantrip keeps time and gold for the GM', async () => {
  const t = await presented(makeTable());
  await t.gm.service.saveConfig({scribing: {slotsPerLevel: 2, goldPerLevel: 50}});
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 1, spell: '[TEST] Spark', level: 2});
  assert.deepEqual([r.span, r.gold], [4, 100]);
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 5, spell: 'x', level: 10}), /Spell level/);
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 5, spell: 'x', level: 0}), /cantrip has no set time/);
  const c = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 5, spell: '[TEST] Spark', level: 0, span: 1});
  assert.deepEqual([c.span, c.gold, c.status], [1, null, 'pending'], 'no number invented; the GM is asked');
  const ok = await t.gm.service.approve(c.id, {span: 2, gold: 0});
  assert.deepEqual([ok.span, ok.gold], [2, 0]);
});

test('adjusting and approving: slots are checked, gold and pay source are set by the GM', async () => {
  const t = await presented(makeTable());
  const a = await asks(t.p1, {start: 1, span: 1}), b = await asks(t.p1, {start: 2, span: 1});
  await assert.rejects(t.gm.service.approve(a.id, {span: 2}), /Day 2 already/);
  const ok = await t.gm.service.approve(a.id, {span: 1, gold: 25, pay_source: 'party_stash', gm_note: 'private'});
  assert.deepEqual([ok.status, ok.gold, ok.pay_source], ['approved', 25, 'party_stash']);
  assert.equal(t.p1.service.model().characters[0].requests[0].gmNote, undefined);
  await assert.rejects(t.gm.service.approve(a.id, {}), /Only a waiting request/);
  await assert.rejects(t.gm.service.adjust(b.id, {gold: -3}), /Gold must be/);
  await assert.rejects(t.gm.service.adjust(b.id, {pay_source: 'bank'}), /who pays/);
  await t.gm.service.reject(b.id, {reply: 'Not this time.'});
  assert.equal(t.p1.service.model().characters[0].requests[1].reply, 'Not this time.');
  await asks(t.p1, {start: 2, span: 1});
});

test('resolve needs approval first; an unreleased result can be reworded, a released one cannot', async () => {
  const t = await presented(makeTable());
  const r = await asks(t.p1);
  await assert.rejects(t.gm.service.resolve(r.id, {text: 'x'}), /Approve the request/);
  await t.gm.service.approve(r.id, {});
  await assert.rejects(t.gm.service.resolve(r.id, {text: '  '}), /Write the result/);
  await t.gm.service.resolve(r.id, {text: 'one'}); await t.gm.service.resolve(r.id, {text: 'two'});
  await t.gm.service.release();
  await assert.rejects(t.gm.service.resolve(r.id, {text: 'three'}), /already been released/);
  assert.deepEqual(await t.gm.service.release(), []);
});

test('with approval off a request is approved at once; the GM\'s own request is always approved', async () => {
  const t = await presented(makeTable());
  await t.gm.service.saveConfig({requireApproval: false});
  assert.equal((await asks(t.p1, {start: 1, span: 1})).status, 'approved');
  await t.gm.service.saveConfig({requireApproval: true});
  assert.equal((await asks(t.p1, {start: 2, span: 1})).status, 'pending');
  assert.equal((await asks(t.gm, {start: 3, span: 1})).status, 'approved');
});

test('cancelling: only a waiting request, only by its owner', async () => {
  const t = await presented(makeTable());
  const r = await asks(t.p1);
  await t.p1.service.cancel(r.id);
  assert.equal(t.p1.service.model().characters[0].requests[0].status, 'cancelled');
  await asks(t.p1);
  const r2 = (await t.gm.service.listRequests())[0];
  await t.gm.service.approve(r2.id, {});
  await assert.rejects(t.p1.service.cancel(r2.id), /Only a waiting request/);
});

test('ending a period: waiting requests are cancelled; unspent time is lost, or carried when asked', async () => {
  for (const carry of [false, true]) {
    const t = await presented(makeTable(), {carryOver: carry});
    await asks(t.p1, {start: 1, span: 3});
    await t.gm.service.closePeriod();
    assert.equal(t.gm.service.getPeriod(), null);
    assert.equal(t.p1.service.model().period, null);
    await t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1', 'A2']});
    await t.gm.service.presentPeriod();
    const budget = t.gm.service.getBudget('A1');
    assert.equal(budget.total, carry ? 1 + 7 : 1, carry ? 'all 7 slots carried (the waiting request was cancelled at the end)' : 'unspent time lost');
  }
});

test('only one period at a time; lengths come from GM Setup; Extended takes any whole number', async () => {
  const t = await presented(makeTable());
  await assert.rejects(t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']}), /Close the current/);
  await t.gm.service.closePeriod();
  await assert.rejects(t.gm.service.createPeriod({type: 'extended', extendedDays: 2.5, activities: ['DT-ACT-WORKING'], participants: ['A1']}), /whole number/);
  const p = await t.gm.service.createPeriod({type: 'extended', extendedDays: 45, activities: ['DT-ACT-WORKING'], participants: ['A1']});
  assert.equal(p.length, 45);
  await t.gm.service.closePeriod();
  await t.gm.service.saveConfig({intervals: {long: 10}, unit: 'week'});
  const q = await t.gm.service.createPeriod({type: 'long', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  assert.deepEqual([q.length, q.unit], [10, 'week']);
  await assert.rejects(t.gm.service.createPeriod({type: 'short', activities: [], participants: ['A1']}), /Close the current|at least one activity/);
});

test('settings problems are refused with a sentence and not saved', async () => {
  const t = makeTable();
  await assert.rejects(t.gm.service.saveConfig({intervals: {long: 0}}), /Long period/);
  await assert.rejects(t.gm.service.saveConfig({unit: '<b>'}), /Unit name/);
  assert.deepEqual(t.settings.config, {});
  const saved = await t.gm.service.saveConfig({maxActivities: 3, camp: {focalX: 40}});
  assert.equal(saved.maxActivities, 3); assert.equal(saved.camp.focalX, 40); assert.equal(saved.camp.surface, 'frosted');
});

test('the API: charge, registerActivity, onResolved', async () => {
  const t = await presented(makeTable());
  const c = await t.p1.service.charge('A1', 2, {source: 'ashen-gate-test', reason: '[TEST] crafting'});
  assert.deepEqual([c.start, c.span, c.status], [1, 2, 'approved']);
  assert.deepEqual(t.p1.service.getBudget('A1'), {total: 7, spent: 2, remaining: 5, unit: 'day'});
  await assert.rejects(t.p1.service.charge('A2', 1, {source: 's'}), /character you own/);
  await assert.rejects(t.p1.service.charge('A1', 9, {source: 's'}), /no free run/);
  await assert.rejects(t.p1.service.charge('A1', 1, {}), /which module/);
  const off = t.gm.service.registerActivity({id: 'DT-ACT-PARTNER', status: 'draft', name: '[TEST] Partner', kind: 'custom', slots: 1, gold: null, pay_source: 'gm', requires_approval: null, visibility: 'players'});
  assert.ok(t.gm.service.library()['DT-ACT-PARTNER'].registered);
  assert.throws(() => t.gm.service.registerActivity({id: 'DT-ACT-WORKING'}), /./);
  assert.throws(() => t.gm.service.registerActivity({id: 'DT-ACT-WORKING', status: 'draft', name: 'x', kind: 'custom', slots: 1, gold: null, pay_source: 'gm', requires_approval: null, visibility: 'players'}), /already in the library/);
  assert.equal(JSON.stringify(t.settings.library).includes('PARTNER'), false, 'never saved');
  off();
  assert.equal(t.gm.service.library()['DT-ACT-PARTNER'], undefined);
  const seen = [];
  const stop = t.gm.service.onResolved(e => seen.push(e));
  t.gm.service.onResolved(() => { throw new Error('a partner bug'); });
  const r = await asks(t.p1, {start: 4, span: 1});
  await t.gm.service.approve(r.id, {});
  await t.gm.service.resolve(r.id, {text: 'done'});
  assert.deepEqual(seen.map(e => [e.requestId, e.status]), [[r.id, 'resolved']]);
  stop();
});

test('import and edits never touch periods or requests; an activity in use cannot be deleted', async () => {
  const t = await presented(makeTable());
  await asks(t.p1);
  const stateBefore = JSON.stringify(t.settings.state);
  const data = {schema_version: 'ag-downtime-source/0.1', package: {id: 'DT-PKG-TEST', name: '[TEST]'}, activities: [{id: 'DT-ACT-TEST-NEW', status: 'draft', name: '[TEST] New', kind: 'custom', slots: 1, gold: null, pay_source: 'gm', requires_approval: null, visibility: 'players'}]};
  const items = await t.gm.service.applyImport(data);
  assert.equal(items[0].action, 'add');
  assert.equal(JSON.stringify(t.settings.state), stateBefore);
  await assert.rejects(t.gm.service.applyImport({...data, activities: [{...data.activities[0], slots: 0}]}), /slots must be/);
  await assert.rejects(t.gm.service.deleteActivity('DT-ACT-WORKING'), /part of a downtime/);
  await t.gm.service.deleteActivity('DT-ACT-TEST-NEW');
});

test('a broken stored activity is left out and reported, never repaired', async () => {
  const t = await presented(makeTable());
  t.settings.library.activities['DT-ACT-BROKEN'] = {id: 'DT-ACT-BROKEN', name: 'x'};
  assert.equal(t.gm.service.library()['DT-ACT-BROKEN'], undefined);
  assert.ok(t.gm.service.libraryProblems().length);
  assert.deepEqual(t.settings.library.activities['DT-ACT-BROKEN'], {id: 'DT-ACT-BROKEN', name: 'x'});
});

test('the log: players see public lines about their own characters; the GM sees everything', async () => {
  const t = await presented(makeTable());
  const r = await asks(t.p1), q = await asks(t.p2, {actorId: 'A2'});
  await t.gm.service.approve(r.id, {}); await t.gm.service.resolve(r.id, {text: 'x'});
  const mine = t.p1.service.model().log.map(e => e.text).join('|');
  assert.match(mine, /Mira asked to do Working/); assert.match(mine, /approved/);
  assert.doesNotMatch(mine, /Bram/); assert.doesNotMatch(mine, /resolved/, 'resolved is a GM line until release');
  const all = t.gm.service.model().log.map(e => e.text).join('|');
  assert.match(all, /Bram/); assert.match(all, /resolved/);
  assert.ok(q);
});

test('the GM client can be unreachable: the player is told and nothing changes', async () => {
  const t = await presented(makeTable());
  t.gm.user.active = false;
  await assert.rejects(asks(t.p1), /No GM is connected/);
  t.gm.user.active = true;
  const slow = makeTable();
  await presented(slow);
  slow.clients.delete('gm1');
  await assert.rejects(slow.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1}), /did not answer/);
});

test('work left over from an ended downtime stays in the GM queue; a carried period counts only held slots', async () => {
  const t = await presented(makeTable(), {carryOver: true});
  const r = await asks(t.p1, {start: 1, span: 3});
  await t.gm.service.approve(r.id, {});
  const waiting = await asks(t.p1, {start: 5, span: 1});
  await t.gm.service.closePeriod();
  const q = await t.gm.service.listRequests();
  assert.deepEqual(q.map(x => [x.id, x.status]), [[r.id, 'approved']], 'the approved one remains; the waiting one was cancelled');
  await t.gm.service.resolve(r.id, {text: '[TEST] done after the end'});
  await t.gm.service.release();
  assert.equal(t.p1.service.model().results.length, 1, 'the player can still read it after the downtime ended');
  assert.equal(t.p2.service.model().results.length, 0);
  assert.equal(t.p1.pushes.filter(p => p.kind === 'result').length, 1);
  await t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  await t.gm.service.presentPeriod();
  assert.equal(t.gm.service.getBudget('A1').total, 1 + 4, 'seven slots, three held by the approved request');
  assert.ok(waiting.id);
});

test('fresh install: Short is 1 slot, Long is 2, Extended needs an explicit whole number; saved values and existing periods are not rewritten', async () => {
  const t = makeTable(); await t.gm.service.seedLibrary();
  const mk = input => t.gm.service.createPeriod({activities: ['DT-ACT-WORKING'], participants: ['A1'], ...input});
  for (const bad of [{}, {extendedDays: 0}, {extendedDays: 2.5}, {extendedDays: '7'}, {extendedDays: null}, {extendedDays: 9999}]) await assert.rejects(mk({type: 'extended', ...bad}), /whole number of days/);
  assert.deepEqual(t.settings.state, {}, 'nothing saved by a refused period');
  assert.equal((await mk({type: 'short'})).length, 1);
  await t.gm.service.closePeriod();
  assert.equal((await mk({type: 'long'})).length, 2);
  await t.gm.service.closePeriod();
  assert.equal((await mk({type: 'extended', extendedDays: 21})).length, 21);
  await t.gm.service.closePeriod();
  // An older world that saved Long 7 and Extended 30 keeps 7; the old Extended value is not used.
  t.settings.config = {intervals: {short: 1, long: 7, extended: 30}};
  assert.equal((await mk({type: 'long'})).length, 7);
  await t.gm.service.closePeriod();
  await t.gm.service.saveConfig({intervals: {long: 3}});
  assert.deepEqual(Object.values(t.settings.state.periods).map(p => p.length), [1, 2, 21, 7], 'earlier periods keep their length when GM Setup changes');
  await assert.rejects(t.gm.service.createPeriod({type: 'extended', activities: ['DT-ACT-WORKING'], participants: ['A1']}), /whole number of days/);
});

test('crafting is free text plus an effort stored on the request; Extended time is set by the GM', async () => {
  const t = await presented(makeTable());
  await t.gm.service.saveConfig({intervals: {long: 2}});
  const ask = over => t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 1, what: '[TEST] Rope', details: 'thick', ...over});
  await assert.rejects(ask({effort: undefined}), /Choose the effort/);
  await assert.rejects(ask({what: '', effort: 'short'}), /what you are making/);
  await assert.rejects(ask({effort: 'extended'}), /Extended effort needs/);
  const s = await ask({effort: 'short'});
  assert.deepEqual([s.effort, s.span, s.what], ['short', 1, '[TEST] Rope']);
  const l = await ask({start: 2, effort: 'long'});
  assert.deepEqual([l.effort, l.span], ['long', 2]);
  const e = await ask({start: 4, effort: 'extended', span: 2});
  assert.deepEqual([e.effort, e.span], ['extended', 2]);
  assert.equal(t.settings.state.periods[Object.keys(t.settings.state.periods)[0]].requests[e.id].effort, 'extended');
  const adj = await t.gm.service.approve(e.id, {span: 3});
  assert.equal(adj.span, 3);
  assert.equal(adj.effort, 'extended');
});

test('an activity\'s own approval flag wins: false skips approval even while the module setting is on', async () => {
  const t = await presented(makeTable());
  await t.gm.service.saveActivity({id: 'DT-ACT-TEST-QUICK', status: 'draft', name: '[TEST] Quick', kind: 'custom', slots: 1, gold: null, pay_source: 'gm', requires_approval: false, visibility: 'players'});
  await t.gm.service.updatePeriod({activities: ['DT-ACT-WORKING', 'DT-ACT-TEST-QUICK']});
  assert.equal((await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-TEST-QUICK', start: 1})).status, 'approved');
  assert.equal((await asks(t.p1, {start: 2, span: 1})).status, 'pending', 'activities that do not say follow the setting');
});

test('the GM queue holds only what needs the GM; finished requests live in the Log', async () => {
  const t = await presented(makeTable());
  const a = await asks(t.p1, {start: 1, span: 1}), b = await asks(t.p1, {start: 2, span: 1}), c = await asks(t.p1, {start: 3, span: 1});
  const queue = async () => (await t.gm.service.listRequests()).map(r => r.status);
  assert.deepEqual(await queue(), ['pending', 'pending', 'pending']);
  await t.gm.service.approve(a.id, {}); await t.gm.service.approve(b.id, {}); await t.gm.service.reject(c.id, {});
  assert.deepEqual(await queue(), ['approved', 'approved'], 'declined leaves the queue');
  await t.gm.service.resolve(a.id, {text: 'x'});
  assert.deepEqual(await queue(), ['approved'], 'resolved leaves the queue before release');
  assert.equal(t.gm.service.model().unreleased, 1);
  await t.gm.service.release();
  assert.equal(t.gm.service.model().unreleased, 0);
  assert.match(t.gm.service.model().log.map(e => e.text).join('|'), /Working resolved/, 'it is in the Log');
});

test('ending a downtime logs each cancelled waiting request and keeps approved ones in the queue', async () => {
  const t = await presented(makeTable());
  const a = await asks(t.p1, {start: 1, span: 1}); await asks(t.p1, {start: 2, span: 1});
  await t.gm.service.approve(a.id, {});
  await t.gm.service.closePeriod();
  assert.deepEqual((await t.gm.service.listRequests()).map(r => r.status), ['approved']);
  assert.equal(t.gm.service.model().log.filter(e => /cancelled because the downtime ended/.test(e.text)).length, 1);
});
