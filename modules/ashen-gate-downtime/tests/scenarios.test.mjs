/**
 * Whole flows through the real service, channel, plan, GM actions, views and camp, on the fake table (one or two GM clients and two players
 * sharing one set of world settings and one socket). Synthetic [TEST] data only. These prove logic with mocked Foundry, not the live UI.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, ACTORS} from './fake-world.mjs';
import {checkPlanEntry, createPlanStore, submitDrafts, flushLockedPlan} from '../scripts/plan.mjs';
import {createGmActions} from '../scripts/gm-actions.mjs';
import {createSources} from '../scripts/sources.mjs';
import {createCampSync} from '../scripts/camp-sync.mjs';
import {createApi} from '../scripts/api.mjs';
import {CampOverlay} from '../scripts/camp-overlay.mjs';
import {popupHtml, windowHtml} from '../scripts/view.mjs';
import {standardStepHtml} from '../scripts/outcome-view.mjs';
import {campHtml} from '../scripts/camp-view.mjs';

const tick = () => new Promise(r => setTimeout(r, 5));
const quiet = {info() {}, warn() {}, error() {}};
const CUSTOM = {id: 'DT-ACT-TEST-CAROUSING', status: 'draft', name: '[TEST] Carousing', summary: '[TEST] a night out', description: '', category: '[TEST] Town', kind: 'custom',
  slots: 1, gold: 10, pay_source: 'character', requires_approval: null, outcome_text: '', visibility: 'players', adapter: null};
const ALL = ['DT-ACT-CRAFTING', 'DT-ACT-RESEARCH', 'DT-ACT-SCRIBING', 'DT-ACT-WORKING', CUSTOM.id];

/** The Ledger and dnd5e as the service sees them, with a scroll that can disappear and a craft that can fail. */
function mockSources() {
  const calls = [];
  const s = {
    calls, rollTotal: 15, scrollHere: true, craftResult: {ok: true, message: '[TEST] Mira crafted Rope.'},
    recipes: [{id: 'REC-TEST-ROPE', name: '[TEST] Rope', effort: 'short', span: 1}, {id: 'REC-TEST-CART', name: '[TEST] Cart', effort: 'long', span: 2}],
    professions: [{professionId: 'PROF-TEST-ALCHEMY', name: '[TEST] Alchemy', xp: 12, tier: 'Journeyman', level: 4}],
    spells: [{uuid: 'C.s.ward', name: '[TEST] Ward', level: 1, scrollId: null}, {uuid: 'C.s.blaze', name: '[TEST] Blaze', level: 3, scrollId: 'SCROLL1'}],
    async options(kind, actorId, opts) {
      calls.push(['options', kind, actorId, opts.run]);
      if (kind === 'crafting') return {kind, mode: 'ledger', recipes: s.recipes.filter(r => r.span <= opts.run), knownCount: s.recipes.length};
      if (kind === 'research') return {kind, mode: 'ledger', professions: s.professions};
      return {kind, mode: 'compendium', spells: s.spells.filter(x => x.level <= opts.run).map(x => ({...x, scrollId: s.scrollHere ? x.scrollId : null}))};
    },
    checkFor: r => (r.check?.kind === 'scribing' ? {options: [{kind: 'skill', key: 'arc', label: 'Arcana'}], selected: 0} : {options: [{kind: 'tool', key: 'alchemist', label: 'Alchemist'}], selected: 0}),
    async rollCheck(actorId, option, dc) { calls.push(['roll', actorId, option.key, dc]); return s.rollTotal; },
    async craft(actorId, recipeId) { calls.push(['craft', actorId, recipeId]); if (s.craftResult instanceof Error) throw s.craftResult; return s.craftResult; },
    professionRecipes: id => (id === 'PROF-TEST-ALCHEMY' ? [{id: 'REC-TEST-ELIXIR', name: '[TEST] Elixir', tier: 'Apprentice'}] : []),
    async giveRecipe(actorId, recipeId) { calls.push(['give', actorId, recipeId]); return {ok: true, message: 'Given.'}; },
    async awardXp(actorId, profId, amount) { calls.push(['xp', actorId, profId, amount]); return {ok: true, message: `${amount} XP awarded.`}; },
    async addSpell(actorId, uuid) { calls.push(['spell', actorId, uuid]); return {ok: true, message: 'Added.'}; },
    async hasScroll() { return s.scrollHere ? {ok: true, message: ''} : {ok: false, message: 'The spell scroll is no longer in [TEST] Mira\'s inventory, so the spell was not added.'}; },
    async useScroll(actorId, id) { calls.push(['scroll', actorId, id]); if (!s.scrollHere) return {ok: false, message: 'The scroll is no longer in the inventory.'}; s.scrollHere = false; return {ok: true, message: 'Used.'}; },
  };
  return s;
}

/** GM Setup with Short 1 / Long 2, the starters plus one custom activity, and a presented downtime for Mira (p1) and Bram (p2). */
async function table({type = 'extended', extendedDays = 7, sources = mockSources(), ...opts} = {}) {
  const t = makeTable({sources, ...opts});
  await t.gm.service.seedLibrary();
  await t.gm.service.saveActivity(CUSTOM);
  await t.gm.service.saveConfig({intervals: {short: 1, long: 2}});
  await t.gm.service.createPeriod({type, extendedDays, label: '[TEST] Between jobs', activities: ALL, participants: ['A1', 'A2']});
  await t.gm.service.presentPeriod();
  await tick();
  return {t, sources};
}
const charOf = (client, actorId) => client.service.model().characters.find(c => c.actorId === actorId);
/** Plans one entry the way the window does (the same checks), reading the standard choices from the GM's client first. */
async function plan(client, store, actorId, form) {
  const m = client.service.model(), act = m.offered.find(a => a.id === form.activityId);
  const ctx = ['crafting', 'research', 'scribing'].includes(act.kind) ? await client.service.options(actorId, act.id) : null;
  const r = checkPlanEntry({character: charOf(client, actorId), offered: m.offered, drafts: store.drafts, form: {details: '', ...form}, settings: m.settings, max: m.period.maxActivities, ctx});
  if (r.ok) store.drafts.push(r.entry);
  return r;
}
const gmView = (t, id) => { const m = t.gm.service.model(); return [...m.queue, ...m.toRelease].find(r => r.id === id); };
const stored = (t, id) => Object.values(t.settings.state.periods).flatMap(p => Object.values(p.requests)).find(r => r.id === id);

test('scenario: a whole downtime with every standard activity and a custom one, from planning to the result window and the log', async () => {
  const {t, sources} = await table();
  const store = createPlanStore();
  // The player plans a week: Crafting (day 1), Research (days 2-3), Scribing a level 3 spell with a check (days 4-6), the custom activity (day 7).
  assert.equal((await plan(t.p1, store, 'A1', {activityId: 'DT-ACT-CRAFTING', start: '1', recipeId: 'REC-TEST-ROPE'})).ok, true);
  assert.equal((await plan(t.p1, store, 'A1', {activityId: 'DT-ACT-RESEARCH', start: '2', professionId: 'PROF-TEST-ALCHEMY', details: '[TEST] old formulae'})).ok, true);
  assert.equal((await plan(t.p1, store, 'A1', {activityId: 'DT-ACT-SCRIBING', start: '4', spellUuid: 'C.s.blaze', useScroll: false})).ok, true);
  const clash = await plan(t.p1, store, 'A1', {activityId: CUSTOM.id, start: '6'});
  assert.match(clash.error, /Day 6 is not free/);
  assert.equal((await plan(t.p1, store, 'A1', {activityId: CUSTOM.id, start: '7'})).ok, true);
  assert.equal(charOf(t.p1, 'A1').remaining, 7, 'nothing is held until the plan is sent');
  // Another player plans Working for their own character.
  const store2 = createPlanStore();
  assert.equal((await plan(t.p2, store2, 'A2', {activityId: 'DT-ACT-WORKING', start: '1', span: '3', details: '[TEST] with the dockhands'})).ok, true);
  assert.deepEqual((await submitDrafts(t.p1.service, 'A1', store.drafts)).failed, []);
  assert.deepEqual((await submitDrafts(t.p2.service, 'A2', store2.drafts)).failed, []);
  assert.equal(store.drafts.length, 0);
  assert.equal(charOf(t.p1, 'A1').remaining, 0);
  assert.equal(charOf(t.p1, 'A1').status, 'Waiting for GM');
  const q = t.gm.service.model().queue;
  assert.equal(q.length, 5);
  const id = name => q.find(r => r.name === name && r.actorId === 'A1')?.id;
  const [craft, research, scribe, custom] = ['Crafting', 'Research', 'Scribing', '[TEST] Carousing'].map(id);
  const working = q.find(r => r.actorId === 'A2').id;
  // A player sees none of it from the other side.
  assert.deepEqual(t.p2.service.model().characters.map(c => c.actorId), ['A2']);

  // The GM answers: approve all of Mira's (Research needs a DC), decline Bram's with a note.
  const s = t.gm.service;
  await s.approve(craft, {});
  await assert.rejects(s.approve(research, {}), /Set the DC/);
  await s.approve(research, {dc: 12});
  await s.approve(scribe, {});
  assert.equal(gmView(t, scribe).check.dc, 14, 'Arcana DC 10 + 2 per level above 1st');
  await s.approve(custom, {gold: 15, reply: '[TEST] Bring a friend.'});
  await s.reject(working, {reply: '[TEST] The docks are closed this week.', gm_note: '[TEST] secret reason'});
  const bram = t.p2.service.model().characters[0].requests[0];
  assert.deepEqual([bram.status, bram.reply, bram.gmNote], ['rejected', '[TEST] The docks are closed this week.', undefined], 'the player sees the note, never the private one');
  assert.equal(charOf(t.p2, 'A2').remaining, 7, 'a declined request frees its days');

  // Rolls: the player rolls Research; the GM rolls Scribing for them.
  await t.p1.service.roll(research);
  sources.rollTotal = 13;
  await assert.rejects(t.p2.service.roll(scribe), /no longer exists|character you own/);
  await s.roll(scribe);
  assert.equal(gmView(t, research).check.success, true);
  assert.equal(gmView(t, scribe).check.text, 'DC 14: rolled 13, not a success');
  await s.allowReroll(scribe);
  sources.rollTotal = 18;
  await t.p1.service.roll(scribe);
  assert.equal(gmView(t, scribe).check.success, true);

  // The result step, then the written results.
  assert.equal((await s.craftNow(craft)).ok, true);
  assert.equal((await s.giveRecipe(research, 'REC-TEST-ELIXIR')).ok, true);
  assert.equal((await s.awardXp(research, 2)).ok, true);
  assert.equal((await s.addSpell(scribe)).ok, true);
  assert.deepEqual(sources.calls.filter(c => ['craft', 'give', 'xp', 'spell', 'scroll'].includes(c[0])).map(c => c[0]), ['craft', 'give', 'xp', 'spell'], 'no scroll is touched for a checked spell');
  for (const [rid, text] of [[craft, '[TEST] A fine rope.'], [research, '[TEST] You learn the elixir.'], [scribe, '[TEST] Blaze is in your book.'], [custom, '[TEST] A good night.']]) await s.resolve(rid, {text});
  assert.equal(t.gm.service.model().unreleased, 4);
  assert.equal(t.p1.service.model().results.length, 0, 'nothing shows before release');
  assert.equal(charOf(t.p1, 'A1').requests.find(r => r.id === craft).statusLabel, 'Approved', 'a written result still reads Approved to the player');
  assert.equal(t.p1.pushes.filter(p => p.kind === 'result').length, 0);

  // Release: one pop-up per result, to Mira's player only; the result window shows the text and the GM's reply.
  assert.deepEqual((await s.release()).sort(), [craft, custom, research, scribe].sort());
  await tick();
  const popups = t.p1.pushes.filter(p => p.kind === 'result');
  assert.equal(popups.length, 4);
  assert.equal(t.p2.pushes.filter(p => p.kind === 'result').length, 0);
  const carousing = popups.find(p => p.payload.requestId === custom).payload;
  const html = popupHtml(carousing);
  assert.match(html, /A good night\./); assert.match(html, /From the GM: \[TEST\] Bring a friend\./); assert.match(html, /Cost: 15 gp from \[TEST\] Mira, not taken/, 'this table has no way to take gold, and the player is told');
  assert.match(html, /Announce to the table/);
  assert.equal(charOf(t.p1, 'A1').status, 'Done');
  await t.p1.service.announce(custom);
  assert.equal(t.chat.length, 1);

  // The log: the GM sees everything; each player only lines about their own character, and no GM-only line.
  const gmLog = t.gm.service.model().log.map(e => e.text), p1Log = t.p1.service.model().log.map(e => e.text), p2Log = t.p2.service.model().log.map(e => e.text);
  assert.ok(gmLog.some(l => /Bram.*declined/.test(l)) && gmLog.some(l => /set up for 7 days/.test(l)));
  assert.ok(p1Log.some(l => /Mira: result for Research is ready/.test(l)));
  assert.ok(p1Log.every(l => !/Bram/.test(l)) && p2Log.every(l => !/Mira/.test(l)));
  assert.ok(p1Log.every(l => !/resolved\.|adjusted\.|set up for/.test(l)), 'GM-only lines stay with the GM');
  // Ending the downtime: nothing is waiting, the camp and plan locks go with it.
  await s.closePeriod();
  assert.equal(t.p1.service.model().period, null);
  assert.equal(t.p1.service.model().results.length, 4, 'released results stay readable after the downtime ends');
});

test('scenario: Mark as done picking while a plan sits in the camp, then Unlock', async () => {
  const {t} = await table();
  const store = createPlanStore();
  await plan(t.p1, store, 'A1', {activityId: 'DT-ACT-WORKING', start: '1', span: '2', details: '[TEST] the guild'});
  await plan(t.p1, store, 'A1', {activityId: CUSTOM.id, start: '3'});
  // The lock is the GM's: refused for a player through every door.
  await assert.rejects(t.p1.service.lockCharacter('A1'), /Only the GM/);
  await t.gm.service.lockCharacter('A1');
  await tick();
  const lock = t.p1.pushes.find(p => p.kind === 'lock');
  assert.equal(lock.payload.actorId, 'A1');
  assert.equal(t.p2.pushes.some(p => p.kind === 'lock'), false, 'only the owner is told');
  // The player's client flushes the held plan (main.mjs onLocked does exactly this).
  // N5: before the flush, a new request in the grace window without the lock's token is refused.
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 6, span: 1}), /locked/);
  const out = await flushLockedPlan(t.p1.service, store, lock.payload.actorId, lock.payload.token);
  assert.deepEqual([out.sent, out.failed, store.drafts.length], [2, [], 0]);
  assert.equal(t.gm.service.model().queue.length, 2);
  assert.equal(charOf(t.p1, 'A1').locked, true);
  // After the grace the player can do nothing more for that character, in the window or the camp.
  Object.values(t.settings.state.periods)[0].participants.find(p => p.actorId === 'A1').finalUntil = 0;
  const again = await plan(t.p1, store, 'A1', {activityId: 'DT-ACT-WORKING', start: '4', span: '1'});
  assert.match(again.error, /locked/);
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 4, span: 1}), /locked/);
  const camp = new CampOverlay({service: t.p1.service, plan: store, env: {game: {user: t.p1.user}, ui: {notifications: quiet}}});
  await camp.dispatch('place', {id: 'DT-ACT-WORKING'});
  assert.match(camp.html(), /The GM has locked your plan/);
  assert.doesNotMatch(camp.html(), /data-action="request-cancel"/, 'no Cancel request… on a locked plan');
  // Bram is not affected.
  await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  // The GM can still answer and add.
  const first = t.gm.service.model().queue.find(r => r.actorId === 'A1');
  await t.gm.service.approve(first.id, {});
  await t.gm.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 4, span: 1});
  // The GM table shows the state in words.
  const gmHtml = windowHtml({version: 'x', tab: 'downtime', model: t.gm.service.model(), drafts: [], form: {}, dirty: false});
  assert.match(gmHtml, /Done picking/); assert.match(gmHtml, /Unlock…/); assert.match(gmHtml, /Mark \[TEST\] Bram as done picking/);
  await t.gm.service.unlockCharacter('A1');
  await tick();
  assert.ok(t.p1.pushes.some(p => p.kind === 'unlock'));
  assert.equal((await plan(t.p1, store, 'A1', {activityId: 'DT-ACT-WORKING', start: '5', span: '1'})).ok, true);
});

test('scenario: Clear log mid-downtime empties the log only, and new lines keep arriving', async () => {
  const {t} = await table();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.clearLog();
  assert.deepEqual(t.gm.service.model().log, []);
  assert.deepEqual(t.p1.service.model().log, []);
  assert.equal(t.gm.service.model().queue[0].id, r.id);
  await t.gm.service.approve(r.id, {});
  assert.deepEqual(t.p1.service.model().log.map(e => e.text), ['[TEST] Mira: Working approved.']);
});

test('scenario: Bring everyone to camp with no downtime; the GM leaving it, by Leave camp or by Esc, closes it for everyone', async () => {
  for (const how of ['leave', 'esc']) {
    const t = makeTable();
    await t.gm.service.seedLibrary();
    const gmCamp = new CampOverlay({service: t.gm.service, plan: createPlanStore(), env: {game: {user: t.gm.user}, ui: {notifications: quiet}}});
    assert.match(gmCamp.html(), /Bring everyone to camp/);
    await gmCamp.dispatch('camp-bring');
    await tick();
    // Each player's screen follows the push and the setting.
    const screens = ['p1', 'p2'].map(k => {
      const overlay = {isOpen: false, open() { this.isOpen = true; }, hide() { this.isOpen = false; }};
      return {overlay, sync: createCampSync({service: t[k].service, overlay, canShow: () => true})};
    });
    for (const sc of screens) assert.equal(sc.sync.sync(t.p1.pushes.find(p => p.kind === 'camp').payload), 'opened');
    assert.match(new CampOverlay({service: t.p1.service, plan: createPlanStore(), env: {game: {user: t.p1.user}, ui: {notifications: quiet}}}).html(), /The GM has gathered everyone at camp\. Nothing to plan yet\./);
    assert.match(gmCamp.html(), /Close camp for everyone…/);
    gmCamp.root = {remove() {}};
    if (how === 'leave') await gmCamp.dispatch('hide'); else await gmCamp.escape();
    assert.equal(gmCamp.isOpen, false);
    assert.equal(t.p1.service.model().lobby.campOpen, false, `${how}: the quiet camp is closed for everyone`);
    await tick();
    const closed = t.p1.pushes.filter(p => p.kind === 'camp').at(-1).payload;
    for (const sc of screens) { assert.equal(sc.sync.sync(closed), 'closed'); assert.equal(sc.overlay.isOpen, false); }
  }
});

test('scenario: Bring everyone to camp, then Present: the downtime\'s camp takes over and no stale quiet camp comes back at the end', async () => {
  const t = makeTable();
  await t.gm.service.seedLibrary();
  await t.gm.service.saveConfig({camp: {image: 'camp.webp'}});
  await t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  await t.gm.service.bringToCamp();
  const overlay = {isOpen: false, open() { this.isOpen = true; }, hide() { this.isOpen = false; }};
  const sync = createCampSync({service: t.p1.service, overlay, canShow: () => true});
  assert.equal(sync.sync(), 'opened');
  await t.gm.service.presentPeriod();
  assert.equal(t.gm.service.model().lobby.campOpen, false);
  assert.equal(t.p1.service.model().period.campOpen, true);
  assert.equal(sync.sync(), 'shown');
  await t.gm.service.closePeriod();
  assert.equal(sync.sync(), 'closed');
  assert.equal(overlay.isOpen, false);
});

test('scenario: a player offline at release gets no pop-up but finds the result in the window and the camp when they come back', async () => {
  const {t} = await table();
  const r = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r.id, {});
  await t.gm.service.resolve(r.id, {text: '[TEST] The dockhands owe you one.'});
  t.users.get('p2').active = false;
  await t.gm.service.release();
  await tick();
  assert.equal(t.p2.pushes.filter(p => p.kind === 'result').length, 0, 'the socket message is lost while offline (Foundry does not queue it)');
  t.users.get('p2').active = true;
  const m = t.p2.service.model();
  assert.equal(m.results.length, 1);
  assert.equal(m.results[0].result, '[TEST] The dockhands owe you one.');
  assert.equal(m.results[0].announced, false);
  const camp = new CampOverlay({service: t.p2.service, plan: createPlanStore(), env: {game: {user: t.p2.user}, ui: {notifications: quiet}}});
  await camp.dispatch('drawer');
  assert.match(camp.html(), /The dockhands owe you one\./);
  assert.match(camp.html(), /Result ready/);
});

test('scenario: two GMs: only the primary GM answers players and writes; the second GM is refused with a plain message (Q10)', async () => {
  const {t, sources} = await table({secondGM: true});
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 2});
  assert.equal(t.gm.service.model().queue.length, 1, 'written once although both GM clients got the message');
  assert.equal(Object.keys(Object.values(t.settings.state.periods)[0].requests).length, 1);
  const before = JSON.stringify(t.settings);
  const second = t.gm2.service;
  assert.equal(second.canWrite(), false);
  assert.equal(t.gm.service.canWrite(), true);
  for (const [what, run] of [
    ['approve', () => second.approve(r.id, {gold: 5})], ['decline', () => second.reject(r.id, {})], ['adjust', () => second.adjust(r.id, {gold: 5})],
    ['write result', () => second.resolve(r.id, {text: '[TEST] By the second GM.'})], ['release', () => second.release()], ['settle', () => second.deliver()],
    ['GM Setup', () => second.saveConfig({unit: 'week'})], ['activity', () => second.saveActivity({...CUSTOM, name: '[TEST] Renamed'})], ['import', () => second.applyImport({})],
    ['period', () => second.updatePeriod({carryOver: true})], ['present', () => second.presentPeriod()], ['camp', () => second.bringToCamp()], ['end', () => second.closePeriod()],
    ['lock', () => second.lockCharacter('A1')], ['clear log', () => second.clearLog()], ['re-roll', () => second.allowReroll(r.id)], ['craft', () => second.craftNow(r.id)],
    ['XP', () => second.awardXp(r.id, 1)], ['request for a character', () => second.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1})],
  ]) await assert.rejects(run(), /\[TEST\] GM is running Downtime, and only one GM can change it\. Ask them, or wait until they leave\. Nothing was changed\./, what);
  assert.equal(JSON.stringify(t.settings), before, 'nothing the second GM did was written');
  assert.equal(sources.calls.some(c => c[0] === 'craft' || c[0] === 'xp'), false, 'no partner module was called either');
  // Reading is fine: the second GM still sees everything.
  assert.equal(second.model().queue.length, 1);
  // The primary GM leaves: the second GM is now the one who writes and answers players.
  t.users.get('gm1').active = false;
  assert.equal(second.canWrite(), true);
  await second.approve(r.id, {gold: 5});
  const r2 = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 3, span: 1});
  assert.equal(r2.status, 'pending');
  assert.equal(second.model().queue.length, 2);
});

test('scenario: Player Access off mid-downtime refuses a player, keeps the camp from them, and lets a Test player through', async () => {
  const blocked = await table({access: false});
  await assert.rejects(blocked.t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1}), /hidden this Ashen Gate player interface/);
  await assert.rejects(blocked.t.p1.service.options('A1', 'DT-ACT-CRAFTING'), /hidden/);
  await blocked.t.gm.service.saveConfig({camp: {image: 'camp.webp'}});
  await blocked.t.gm.service.presentPeriod();
  await tick();
  assert.equal(blocked.t.p1.pushes.filter(p => p.kind === 'camp').length, 0, 'no camp push without access');
  const tp = await table({access: false, testPlayers: ['p2']});
  const r = await tp.t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  assert.equal(r.status, 'pending');
  await assert.rejects(tp.t.p2.service.approve(r.id, {}), /Only the GM/, 'a Test player has no GM power');
});

test('scenario: the Ledger absent, or an older Ledger without professionCheck and grantRecipe, and no spells compendium', async () => {
  const actor = {id: 'A1', name: '[TEST] Mira', classes: {wizard: {}}, system: {spells: {spell1: {max: 2}}}, items: Object.assign([], {get() { return null; }})};
  const ledger = {getKnownRecipes: () => [], getProfessions: () => [{professionId: 'PROF-TEST-ALCHEMY', name: '[TEST] Alchemy', xp: 3, tier: 'Apprentice', level: 1}], awardProfessionXP: async () => ({})};
  const game = {modules: new Map([['ashen-gate-profession-ledger', {active: true, api: ledger}]]), actors: new Map([['A1', actor], ['A2', {...actor, id: 'A2', name: '[TEST] Bram'}]]), items: {contents: []}, packs: []};
  const sources = createSources({game, env: {CONFIG: {DND5E: {skills: {}}}}});
  const {t} = await table({sources});
  // Older Ledger: research picks a profession; there is no check to roll, so the GM approves without a DC and decides by hand (F5, Q6).
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-RESEARCH', start: 1, professionId: 'PROF-TEST-ALCHEMY'});
  await t.gm.service.approve(r.id, {});
  assert.equal(gmView(t, r.id).check.text, 'No check to roll: the GM decides');
  assert.equal(charOf(t.p1, 'A1').requests[0].check.text, 'No check to roll: the GM decides', 'the player reads the same');
  assert.equal(t.gm.service.decidesByHand(r.id), true);
  await assert.rejects(t.p1.service.roll(r.id), /no check to roll yet|names no check|GM decides/);
  const notes = [];
  assert.equal(await createGmActions({service: t.gm.service, notify: (k, m) => notes.push(m)}).roll(r.id), false);
  assert.match(notes[0], /The GM decides the result/);
  await assert.rejects(t.gm.service.giveRecipe(r.id, 'REC-TEST-ELIXIR'), /check succeeded/, 'undecided: the recipe step stays closed');
  assert.match(standardStepHtml(gmView(t, r.id), {decide: true}), /Mark as success/);
  await assert.rejects(t.p1.service.decideCheck(r.id, true), /Only the GM/);
  await t.gm.service.decideCheck(r.id, false);
  await assert.rejects(t.gm.service.giveRecipe(r.id, 'REC-TEST-ELIXIR'), /check succeeded/);
  await t.gm.service.decideCheck(r.id, true);
  assert.equal(charOf(t.p1, 'A1').requests[0].check.text, 'No check to roll: the GM decided success');
  assert.match(standardStepHtml(gmView(t, r.id), {decide: true}), /aria-pressed="true" type="button" class="ag-btn ag-btn--sm" data-action="std-decide" data-value="yes"/);
  assert.doesNotMatch(standardStepHtml(gmView(t, r.id), {decide: true}), /data-action="std-recipe"[^>]*disabled/, 'Give recipe… unlocks on success');
  await assert.rejects(t.gm.service.giveRecipe(r.id, 'REC-TEST-ELIXIR'), /Update the Profession Ledger \(0\.51\.0 or later\)/, 'past the success gate: an older Ledger cannot list its recipes');
  await assert.rejects(t.gm.service.recipeChoices(r.id), /Update the Profession Ledger/);
  const said = [];
  assert.equal(await createGmActions({service: t.gm.service, notify: (k, m) => said.push(m)}).giveRecipe(r.id), false);
  assert.match(said[0], /Update the Profession Ledger/, 'Give recipe… says why instead of failing');
  const older = await t.p1.service.options('A1', 'DT-ACT-CRAFTING');
  assert.deepEqual([older.mode, /Update the Profession Ledger/.test(older.note)], ['free', true], 'older Ledger: Crafting takes free text');
  assert.equal((await t.gm.service.awardXp(r.id, 1)).ok, true);
  assert.ok(t.p1.service.model().log.some(e => e.text === '[TEST] Mira: Research decided by the GM: success.'));
  assert.match((await sources.giveRecipe('A1', 'REC-TEST-ELIXIR')).message, /Update the Profession Ledger/);
  // No spells compendium: Scribing is free text, end to end.
  const o = await t.p1.service.options('A1', 'DT-ACT-SCRIBING');
  assert.deepEqual([o.mode, /compendium was not found/.test(o.note)], ['free', true]);
  const sc = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 3, spell: '[TEST] Ward', level: 2});
  assert.deepEqual([sc.span, sc.gold, sc.needsCheck], [2, 100, null]);
  await t.gm.service.approve(sc.id, {});
  await assert.rejects(t.gm.service.decideCheck(sc.id, true), /Only Research/);
  await t.gm.service.resolve(sc.id, {text: '[TEST] Copied.'});
  // No Ledger at all: Crafting and Research take free text.
  game.modules = new Map();
  assert.equal((await t.p2.service.options('A2', 'DT-ACT-CRAFTING')).mode, 'free');
  const free = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-CRAFTING', start: 1, what: '[TEST] Rope', effort: 'short'});
  assert.equal(free.what, '[TEST] Rope');
  assert.equal((await sources.craft('A2', 'REC-TEST-ROPE')).ok, false);
});

test('scenario: a character who cannot afford Scribing can still ask; the cost is taken at release when it can be, and waits when it cannot', async () => {
  const gp = {A1: 10};
  const gifts = {payCharacter: async (id, amount) => { gp[id] += amount; }, findItem: async () => ({ok: true}), giveItem: async () => ({already: false}), fund: {available: () => false},
    funds: id => ({cp: gp[id] * 100, text: `${gp[id]} gp`}),
    charge: async (id, amount) => { if (gp[id] < amount) throw new Error(`[TEST] Mira has ${gp[id]} gp of ${amount} gp.`); gp[id] -= amount; return {paid: `${amount} gp`}; }};
  const {t} = await table({gifts});
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.blaze', useScroll: false});
  assert.equal(r.gold, 150);
  assert.match(windowHtml({version: 'x', tab: 'requests', model: t.gm.service.model(), unreleased: 0, drafts: [], form: {}, dirty: false}), /150 gp · The character pays/);
  await t.gm.service.approve(r.id, {});
  await t.gm.service.roll(r.id);
  await t.gm.service.resolve(r.id, {text: '[TEST] Done.'});
  await t.gm.service.release();
  assert.equal(gp.A1, 10, 'nothing is taken from a purse that cannot pay');
  assert.match(t.p1.service.model().results[0].cost.text, /not taken: \[TEST\] Mira has 10 gp of 150 gp/);
  gp.A1 = 200;
  await t.gm.service.deliver();
  assert.equal(gp.A1, 50);
});

test('scenario: a character deleted mid-downtime: the GM can still answer, results report the missing character, the period ends cleanly', async () => {
  const gifts = {findItem: async () => ({ok: true}), giveItem: async () => { throw new Error('The character was not found.'); }, payCharacter: async () => { throw new Error('The character was not found.'); }, fund: {available: () => false}};
  const {t} = await table({gifts});
  const r = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  const saved = ACTORS.A2; delete ACTORS.A2;
  try {
    const row = gmView(t, r.id);
    assert.equal(row.actorName, 'Unknown character');
    await t.gm.service.approve(r.id, {});
    await t.gm.service.resolve(r.id, {text: '[TEST] Gone.', items: [{uuid: 'Item.rope', name: '[TEST] Rope', quantity: 1}], gold: {amount: 5, to: 'character'}});
    await t.gm.service.release();
    const rep = await t.gm.service.lastDelivery();
    assert.ok(rep[0].lines.every(l => !l.ok), 'every line says it was not given');
    assert.equal(t.gm.service.model().outstanding, 1);
    await assert.rejects(t.gm.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 2, span: 1}), /no longer exists/);
    await assert.rejects(t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A2']}), /Close the current downtime/);
    await t.gm.service.closePeriod();
    await assert.rejects(t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A2']}), /no longer exists/);
  } finally { ACTORS.A2 = saved; }
});

test('scenario: the period changes after requests exist: an activity in use stays, a planned one is refused at Submit with its reason, limits apply to new ones', async () => {
  const {t} = await table();
  const store = createPlanStore();
  await plan(t.p1, store, 'A1', {activityId: CUSTOM.id, start: '2'});
  await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await assert.rejects(t.gm.service.updatePeriod({activities: ['DT-ACT-CRAFTING']}), /Working has requests/);
  await t.gm.service.updatePeriod({activities: ['DT-ACT-WORKING', 'DT-ACT-CRAFTING']});
  const {failed} = await submitDrafts(t.p1.service, 'A1', store.drafts);
  assert.match(failed[0], /\[TEST\] Carousing: That activity is not available in this downtime\./);
  assert.equal(store.drafts.length, 1, 'the refused entry stays in the plan');
  await t.gm.service.updatePeriod({maxActivities: 1});
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 3, span: 1}), /allows 1 activity each/);
  // GM Setup changes after a request never rewrite it.
  await t.gm.service.saveConfig({scribing: {slotsPerLevel: 2, goldPerLevel: 80}, intervals: {long: 3}});
  assert.equal(t.gm.service.model().queue[0].span, 1);
});

test('scenario: Craft now failing in the Ledger (refused, thrown, cancelled) never marks it done and can be tried again', async () => {
  const {t, sources} = await table();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 1, recipeId: 'REC-TEST-ROPE'});
  await t.gm.service.approve(r.id, {});
  sources.craftResult = {ok: false, message: '[TEST] Missing 2 hemp.'};
  assert.equal((await t.gm.service.craftNow(r.id)).message, '[TEST] Missing 2 hemp.');
  const real = createSources({game: {modules: new Map([['ashen-gate-profession-ledger', {active: true, api: {craft: async () => { throw new Error('[TEST] Ledger broke'); }}}]]), actors: new Map([['A1', {id: 'A1'}]])}});
  assert.deepEqual(await real.craft('A1', 'REC-TEST-ROPE'), {ok: false, message: '[TEST] Ledger broke'});
  const cancelled = createSources({game: {modules: new Map([['ashen-gate-profession-ledger', {active: true, api: {craft: async () => null}}]]), actors: new Map([['A1', {id: 'A1'}]])}});
  assert.equal((await cancelled.craft('A1', 'REC-TEST-ROPE')).cancelled, true);
  assert.equal(gmView(t, r.id).actions.crafted, undefined);
  assert.match(standardStepHtml(gmView(t, r.id)), /Craft now…/);
  sources.craftResult = {ok: true, message: '[TEST] Crafted.'};
  assert.equal((await t.gm.service.craftNow(r.id)).ok, true);
  assert.match(standardStepHtml(gmView(t, r.id)), /\[TEST\] Crafted\./);
});

test('scenario: the scroll is used up between the plan and the result: the spell is not added for free', async () => {
  const {t, sources} = await table();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.blaze', useScroll: true});
  await t.gm.service.approve(r.id, {});
  assert.equal(gmView(t, r.id).check, null, 'a scroll means no check');
  sources.scrollHere = false; // the player read the scroll, sold it or lost it
  const out = await t.gm.service.addSpell(r.id);
  assert.equal(out.ok, false);
  assert.match(out.message, /no longer in .*inventory, so the spell was not added/);
  assert.equal(sources.calls.some(c => c[0] === 'spell'), false, 'the spell never reached the sheet');
  assert.deepEqual(stored(t, r.id).actions ?? {}, {});
  sources.scrollHere = true;
  assert.equal((await t.gm.service.addSpell(r.id)).ok, true);
  assert.deepEqual(stored(t, r.id).actions, {spell: true, scroll: true});
  await assert.rejects(t.gm.service.addSpell(r.id), /already been added/);
});

test('scenario: the spell went on but the scroll could not be used up: pressing again only uses up the scroll', async () => {
  const {t, sources} = await table();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.blaze', useScroll: true});
  await t.gm.service.approve(r.id, {});
  const realUse = sources.useScroll;
  sources.useScroll = async () => ({ok: false, message: '[TEST] The sheet is locked.'});
  assert.equal((await t.gm.service.addSpell(r.id)).ok, false);
  assert.deepEqual(stored(t, r.id).actions, {spell: true});
  assert.match(standardStepHtml(gmView(t, r.id)), /Use up the scroll…/);
  sources.useScroll = realUse;
  assert.equal((await t.gm.service.addSpell(r.id)).ok, true);
  assert.equal(sources.calls.filter(c => c[0] === 'spell').length, 1, 'the spell is added once');
  assert.deepEqual(stored(t, r.id).actions, {spell: true, scroll: true});
  assert.match(standardStepHtml(gmView(t, r.id)), /Added, scroll used/);
});

test('scenario: sources.hasScroll reads the inventory: a missing or empty scroll is reported by name', async () => {
  const items = Object.assign([{id: 'S1', name: 'Spell Scroll: [TEST] Ward', type: 'consumable', system: {type: {value: 'scroll'}, quantity: 1}}], {get(id) { return this.find(i => i.id === id); }});
  const src = createSources({game: {modules: new Map(), actors: new Map([['A1', {id: 'A1', name: '[TEST] Mira', items}]])}});
  assert.deepEqual(await src.hasScroll('A1', 'S1'), {ok: true, message: ''});
  items[0].system.quantity = 0;
  assert.match((await src.hasScroll('A1', 'S1')).message, /\[TEST\] Mira's inventory/);
  assert.equal((await src.hasScroll('A1', 'S2')).ok, false);
  assert.equal((await src.hasScroll('A9', 'S1')).ok, false, 'never throws for a missing character');
});

test('scenario: api.gm.presentPeriod passes the camp override through', async () => {
  const t = makeTable();
  await t.gm.service.seedLibrary();
  await t.gm.service.saveConfig({camp: {image: 'camp.webp'}});
  await t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  const api = createApi({service: t.gm.service, open() {}, game: {user: t.gm.user, settings: {get: () => true}}});
  await api.gm.presentPeriod({openCamp: false});
  assert.equal(t.gm.service.model().period.status, 'presented');
  assert.equal(t.gm.service.model().period.campOpen, false, 'the GM asked for no camp');
});

test('scenario: the GM\'s camp card states the real time of Research and Crafting', async () => {
  const {t} = await table();
  const camp = new CampOverlay({service: t.gm.service, plan: createPlanStore(), env: {game: {user: t.gm.user}, ui: {notifications: quiet}}});
  await camp.dispatch('place', {id: 'DT-ACT-RESEARCH'});
  assert.match(camp.html(), /<dt>Time<\/dt><dd>2 days \(as long as a Long downtime\)<\/dd>/);
  await camp.dispatch('place', {id: 'DT-ACT-CRAFTING'});
  assert.doesNotMatch(camp.html(), /Extended proposed by the player/);
  assert.match(campHtml(camp.context()), /Extended set by the GM when approving/);
});

test('Requests: an approved request with no gold says No gold cost, not "Cost set when approved"', async () => {
  const {t} = await table();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  const html = () => windowHtml({version: 'x', tab: 'requests', model: t.gm.service.model(), unreleased: 0, drafts: [], form: {}, dirty: false});
  assert.match(html(), /Cost set when approved · The GM decides who pays/);
  await t.gm.service.approve(r.id, {gold: null});
  assert.doesNotMatch(html(), /Cost set when approved/);
  assert.match(html(), /No gold cost/);
  await t.gm.service.adjust(r.id, {gold: 12});
  assert.match(html(), /12 gp · The GM decides who pays/);
});

test('camp panels let a row\'s buttons wrap below its text (the GM drawer squeezed titles to a few letters a line)', async () => {
  const {readFile} = await import('node:fs/promises');
  const css = await readFile(new URL('../styles/downtime.css', import.meta.url), 'utf8');
  assert.match(css, /\.agdt-camp-pop \.ag-row\{flex-wrap:wrap\}/);
  assert.match(css, /\.agdt-camp-pop \.ag-row__main\{flex:1 1 14rem\}/);
});

test('scenario: a second GM leaving the quiet camp leaves it on their own screen only; it stays open for everyone', async () => {
  const t = makeTable({secondGM: true});
  await t.gm.service.seedLibrary();
  await t.gm.service.bringToCamp();
  const notes = [];
  const camp = new CampOverlay({service: t.gm2.service, plan: createPlanStore(), env: {game: {user: t.gm2.user}, ui: {notifications: {info() {}, warn: m => notes.push(m), error() {}}}}});
  camp.root = {remove() {}};
  await camp.dispatch('hide');
  assert.equal(camp.isOpen, false);
  assert.equal(t.p1.service.model().lobby.campOpen, true);
  assert.match(notes[0], /only one GM can change it/);
});

test('F5: a Research request approved with a DC before the update, never rollable, can now be decided by hand; a rollable one cannot', async () => {
  const {t, sources} = await table();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-RESEARCH', start: 1, professionId: 'PROF-TEST-ALCHEMY'});
  await t.gm.service.approve(r.id, {dc: 12});
  assert.equal(t.gm.service.decidesByHand(r.id), false, 'the Ledger names a check: it is rolled');
  await assert.rejects(t.gm.service.decideCheck(r.id, true), /rolled with Roll…/);
  // The Ledger stops naming a check (an older Ledger, or a profession with no tool or skill mapped): the stuck request opens.
  sources.checkFor = () => ({options: [], selected: 0});
  assert.equal(t.gm.service.decidesByHand(r.id), true);
  await t.gm.service.decideCheck(r.id, true);
  assert.equal((await t.gm.service.giveRecipe(r.id, 'REC-TEST-ELIXIR')).ok, true);
  await assert.rejects(t.gm.service.decideCheck(r.id, false), /stays a success/);
  // Approving with a DC typed anyway keeps an ordinary check.
  const r2 = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-RESEARCH', start: 1, professionId: 'PROF-TEST-ALCHEMY'});
  await t.gm.service.approve(r2.id, {dc: 10, manualCheck: false});
  assert.equal(gmView(t, r2.id).check.text, 'DC 10, not rolled yet');
});

test('the Ledger\'s check is found from a request view too (Roll… in the window and the camp hand in a view, not the stored request)', async () => {
  const ledger = {professionCheck: (actor, id) => (id === 'PROF-TEST-ALCHEMY' ? {options: [{kind: 'tool', key: 'alchemist'}], selected: 0} : null)};
  const src = createSources({game: {modules: new Map([['ashen-gate-profession-ledger', {active: true, api: ledger}]]), actors: new Map([['A1', {id: 'A1'}]])}, env: {CONFIG: {DND5E: {skills: {}}}}});
  assert.equal(src.checkFor({actorId: 'A1', professionId: 'PROF-TEST-ALCHEMY', check: {kind: 'research'}}).options.length, 1);
  assert.equal(src.checkFor({actorId: 'A1', inputs: {professionId: 'PROF-TEST-ALCHEMY'}, check: {kind: 'research'}}).options.length, 1);
});

test('F4: a player\'s request is announced quietly on the GM client that writes, and nowhere else; the Requests tab counts what waits', async () => {
  const {t} = await table({secondGM: true});
  const store = createPlanStore();
  await plan(t.p1, store, 'A1', {activityId: 'DT-ACT-WORKING', start: '1', span: '1'});
  await plan(t.p1, store, 'A1', {activityId: CUSTOM.id, start: '2'});
  await submitDrafts(t.p1.service, 'A1', store.drafts);
  assert.deepEqual(t.gm.notices.map(n => [n.actorName, n.activityName, n.pending]), [['[TEST] Mira', 'Working', true], ['[TEST] Mira', '[TEST] Carousing', true]]);
  assert.equal(t.gm2.notices.length + t.p1.notices.length + t.p2.notices.length, 0, 'not the second GM, not the players');
  await t.gm.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  assert.equal(t.gm.notices.length, 2, 'the GM\'s own request is not announced to the GM');
  const tabs = m => windowHtml({version: 'x', tab: 'downtime', model: m, drafts: [], form: {}, dirty: false}).match(/<nav[\s\S]*?<\/nav>/)[0];
  assert.match(tabs(t.gm.service.model()), / Requests \(2\)<\/button>/);
  assert.doesNotMatch(tabs(t.p1.service.model()), /Requests/, 'players have no Requests tab and no count');
  await t.gm.service.approve(t.gm.service.model().queue[0].id, {});
  assert.match(tabs(t.gm.service.model()), / Requests \(1\)<\/button>/);
});

test('Q11: a Short downtime does not offer Research, with a one-line reason, in the window and the camp; Long still does', async () => {
  const {t} = await table({type: 'short'});
  const m = t.p1.service.model();
  assert.equal(m.offered.some(a => a.id === 'DT-ACT-RESEARCH'), false);
  assert.deepEqual(m.notOffered, [{id: 'DT-ACT-RESEARCH', name: 'Research', reason: 'Research is not offered in a Short downtime: it takes 2 days, as long as a Long one.'}]);
  const html = windowHtml({version: 'x', tab: 'downtime', model: m, drafts: [], form: {activityId: ''}, dirty: false, actorId: 'A1'});
  assert.doesNotMatch(html, /<option value="DT-ACT-RESEARCH"/);
  assert.match(html, /Research is not offered in a Short downtime: it takes 2 days, as long as a Long one\./);
  const camp = new CampOverlay({service: t.p1.service, plan: createPlanStore(), env: {game: {user: t.p1.user}, ui: {notifications: quiet}}});
  assert.equal(camp.context().v.places.some(p => p.id === 'DT-ACT-RESEARCH'), false);
  assert.match(camp.html(), /Research is not offered in a Short downtime/);
  assert.match(windowHtml({version: 'x', tab: 'period', model: t.gm.service.model(), drafts: [], form: {}, dirty: false}), /Research is not offered in a Short downtime/);
  // A Long downtime offers it as before.
  const long = await table({type: 'long'});
  assert.equal(long.t.p1.service.model().offered.some(a => a.id === 'DT-ACT-RESEARCH'), true);
  assert.deepEqual(long.t.p1.service.model().notOffered, []);
});
