import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {StrictApplicationV2} from './strict-appv2.mjs';
import {standardStepHtml} from '../scripts/outcome-view.mjs';
import {footerHtml, SUBMIT_WHY_EMPTY, SUBMIT_WHY_LOCKED} from '../scripts/view.mjs';
import {helpHtml} from '../scripts/help.mjs';

// A DialogV2 stand-in that answers with what the test queued, and records what it was asked.
const asked = [];
let answers = [];
class FakeDialog { static async wait(o) { asked.push(o); const a = answers.shift(); return typeof a === 'function' ? a(o) : a; } }
globalThis.foundry = {applications: {api: {ApplicationV2: StrictApplicationV2, DialogV2: FakeDialog}}};
const {DowntimeApp} = await import('../scripts/app.mjs');
const {createGmActions} = await import('../scripts/gm-actions.mjs');
const tick = () => new Promise(r => setTimeout(r, 10));

const sources = () => ({
  options: async kind => (kind === 'crafting' ? {kind, mode: 'ledger', recipes: [{id: 'REC-ROPE', name: '[TEST] Rope', effort: 'short', span: 1}, {id: 'REC-CART', name: '[TEST] Cart', effort: 'long', span: 7}], knownCount: 2}
    : kind === 'research' ? {kind, mode: 'ledger', professions: [{professionId: 'PROF-ALCHEMY', name: '[TEST] Alchemy', xp: 12, tier: 'Journeyman'}]}
    : {kind, mode: 'compendium', spells: [{uuid: 'C.s.2', name: '[TEST] Ward', level: 1, scrollId: null}, {uuid: 'C.s.3', name: '[TEST] Blaze', level: 3, scrollId: 'S1'}]}),
  checkFor: () => ({options: [{kind: 'skill', key: 'arc', label: 'Arcana'}], selected: 0}), rollCheck: async () => 12,
});
const appFor = c => new DowntimeApp({}, {service: c.service, env: {game: {user: c.user}, ui: {notifications: {info() {}, warn() {}, error() {}}}}, access: {get: () => true, set: async () => {}}});
async function playerForm(t, activityId, extra = {}) {
  const app = appFor(t.p1);
  app.planForm.activityId = activityId;
  Object.assign(app.planForm, extra);
  await app._renderHTML();
  await tick();
  return app._renderHTML();
}

test('player form: Crafting lists known recipes that fit with the effort shown read-only; Research lists professions', async () => {
  const t = await presented(makeTable({sources: sources()}));
  let html = await playerForm(t, 'DT-ACT-CRAFTING', {recipeId: 'REC-ROPE'});
  assert.match(html, /What are you making\?/);
  assert.match(html, /<option value="REC-ROPE" selected>\[TEST\] Rope \(Short, 1 day\)<\/option>/);
  assert.match(html, /REC-CART/, 'a 7-day recipe fits a free 7-day period');
  assert.match(html, /<output class="agdt-readonly">Short: 1 day<\/output>/);
  assert.doesNotMatch(html, /data-bind="effort"/, 'the player does not choose the effort');
  html = await playerForm(t, 'DT-ACT-RESEARCH');
  assert.match(html, /\[TEST\] Alchemy \(Journeyman, 12 XP\)/);
  assert.match(html, /<output class="agdt-readonly">7 days<\/output>/);
});

test('player form: Scribing groups spells by level and offers Use my scroll only for a scroll the character carries', async () => {
  const t = await presented(makeTable({sources: sources()}));
  let html = await playerForm(t, 'DT-ACT-SCRIBING', {spellUuid: 'C.s.2'});
  assert.match(html, /<optgroup label="Level 1"><option value="C.s.2" selected>\[TEST\] Ward<\/option><\/optgroup><optgroup label="Level 3">/);
  assert.doesNotMatch(html, /Use my scroll/);
  assert.match(html, /Arcana check, DC 10/);
  html = await playerForm(t, 'DT-ACT-SCRIBING', {spellUuid: 'C.s.3', useScroll: true});
  assert.match(html, /Use my scroll/);
  assert.match(html, /With your scroll there is no check/);
});

test('the GM table offers Mark as done picking… and Unlock…; a locked player sees the notice and cannot submit', async () => {
  const t = await presented(makeTable());
  const g = appFor(t.gm);
  assert.match(await g._renderHTML(), /Mark as done picking…/);
  await t.gm.service.lockCharacter('A1');
  const html = await g._renderHTML();
  assert.match(html, /Done picking<\/span>/); assert.match(html, /Unlock…/);
  const p = await appFor(t.p1)._renderHTML();
  assert.match(p, /The GM has locked your plan for this downtime/);
  assert.match(p, /data-action="plan-submit" disabled/);
  assert.ok(p.includes(`<span class="ag-footer__status" role="status">${SUBMIT_WHY_LOCKED}</span>`), 'the footer says why Submit is disabled');
  assert.doesNotMatch(p, /data-action="plan-add"/);
});

test('the Log tab has Clear log… for the GM only, behind a labelled danger confirmation', async () => {
  const t = await presented(makeTable());
  const g = appFor(t.gm); g.tab = 'log';
  assert.match(await g._renderHTML(), /data-action="log-clear"[^>]*>.*Clear log…/);
  const p = appFor(t.p1); p.tab = 'log';
  assert.doesNotMatch(await p._renderHTML(), /Clear log/);
  answers = [false];
  const gm = createGmActions({service: t.gm.service});
  assert.equal(await gm.clearLog(), false);
  assert.equal(asked.at(-1).window.title, 'Clear the Downtime log?');
  assert.ok(t.gm.service.model().log.length > 0);
  answers = [true];
  assert.equal(await gm.clearLog(), true);
  assert.equal(t.gm.service.model().log.length, 0);
  assert.match(await g._renderHTML(), /Nothing has happened yet/);
});

test('approving research asks for the DC and sends it; the result step shows the Ledger actions', async () => {
  const t = await presented(makeTable({sources: sources()}));
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-RESEARCH', start: 1, professionId: 'PROF-ALCHEMY'});
  answers = [o => { assert.match(o.content, /Check DC/); return {dc: '13', start: '1', span: '7', gold: '', pay_source: 'gm', reply: '', gm_note: ''}; }];
  const gm = createGmActions({service: t.gm.service});
  assert.equal(await gm.approve(r.id), true);
  const v = t.gm.service.model().queue[0];
  assert.equal(v.check.dc, 13);
  const step = standardStepHtml(v);
  assert.match(step, /Give recipe…[\s\S]*Award XP…/);
  assert.match(step, /data-action="std-recipe" disabled/, 'no recipe before a success');
  assert.match(standardStepHtml({...v, recipeId: 'REC-ROPE', what: '[TEST] Rope', professionId: null}), /Craft now…/);
  assert.match(standardStepHtml({...v, professionId: null, spellUuid: 'C.s.3', spell: '[TEST] Blaze', useScroll: true}), /Add spell to sheet…/);
  const a = appFor(t.gm); a.tab = 'requests';
  const html = await a._renderHTML();
  assert.match(html, /Roll…/);
});

test('Help names the three activities, done picking, clearing the log and bringing everyone to camp', () => {
  const h = helpHtml();
  for (const s of ['Crafting', 'Research', 'Scribing', 'Mark as done picking…', 'Clear log…', 'Bring everyone to camp']) assert.ok(h.includes(s), s);
});

test('F5: approving Research with no check to roll asks no DC and says the GM decides; the result editor offers Success / Not success', async () => {
  const src = {...sources(), checkFor: () => ({options: [], selected: 0})};
  const t = await presented(makeTable({sources: src}));
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-RESEARCH', start: 1, professionId: 'PROF-ALCHEMY'});
  answers = [o => { assert.doesNotMatch(o.content, /Check DC/); assert.match(o.content, /No check: you decide the result\./); return {start: '1', span: '7', gold: '', pay_source: 'gm', reply: '', gm_note: ''}; }];
  const gm = createGmActions({service: t.gm.service});
  assert.equal(await gm.approve(r.id), true);
  const {OutcomeEditor} = await import('../scripts/outcome-app.mjs');
  const ed = new OutcomeEditor({service: t.gm.service, request: t.gm.service.model().queue[0], items: () => [], env: {ui: {notifications: {info() {}, warn() {}}}}});
  ed.render = async () => ed;
  let html = await ed._renderHTML();
  assert.match(html, /You decide: success or not\./);
  assert.match(html, /data-action="std-recipe" disabled/);
  await ed.dispatch('std-decide', {value: 'yes'});
  html = await ed._renderHTML();
  assert.match(html, /No check to roll: the GM decided success/);
  assert.doesNotMatch(html, /data-action="std-recipe"[^>]*disabled/);
});

test('F3: the GM adds an activity for a locked character from the Downtime tab, a GM-only one too; it is approved at once and the player sees it', async () => {
  const t = await presented(makeTable({sources: sources()}));
  const SECRET = {id: 'DT-ACT-TEST-WARDENS', status: 'draft', name: '[TEST] Working with the Wardens', summary: '[TEST] agreed at the table', description: '', category: '[TEST] Town', kind: 'custom',
    slots: 2, gold: null, pay_source: 'gm', requires_approval: null, outcome_text: '', visibility: 'gm', adapter: null};
  await t.gm.service.saveActivity(SECRET);
  await t.gm.service.updatePeriod({activities: ['DT-ACT-CRAFTING', 'DT-ACT-RESEARCH', 'DT-ACT-SCRIBING', 'DT-ACT-WORKING', SECRET.id]});
  await t.gm.service.lockCharacter('A2');
  const app = appFor(t.gm);
  let html = await app._renderHTML();
  assert.match(html, /aria-label="Add an activity for \[TEST\] Bram"[^>]*>Add activity…<\/button>|data-action="gm-plan" data-id="A2"[^>]*aria-label="Add an activity for \[TEST\] Bram">Add activity…/);
  await app.dispatch('gm-plan', {id: 'A2'});
  html = await app._renderHTML();
  assert.match(html, /Add an activity for \[TEST\] Bram/);
  assert.match(html, /\[TEST\] Bram is marked as done picking\. You can still add activities\./);
  assert.match(html, /<option value="DT-ACT-TEST-WARDENS">\[TEST\] Working with the Wardens<\/option>/, 'GM-only activities are offered to the GM');
  assert.doesNotMatch(html, /<table class="ag-table">/, 'the form replaces the table, never below it');
  assert.equal(app.isDirty(), false);
  app.planForm.activityId = SECRET.id;
  assert.equal(app.isDirty(), true, 'a chosen activity is an unsaved edit');
  await app.dispatch('gm-plan-add', {});
  assert.equal(app.gmPlanFor, null);
  const bram = t.p2.service.model().characters[0];
  const req = bram.requests.find(r => r.activityId === SECRET.id);
  assert.deepEqual([req.status, req.statusLabel, req.span], ['approved', 'Approved', 2]);
  // A standard activity the same way, through the GM client's choices.
  await app.dispatch('gm-plan', {id: 'A1'});
  app.planForm.activityId = 'DT-ACT-CRAFTING';
  await app._renderHTML(); await tick();
  html = await app._renderHTML();
  assert.match(html, /<option value="REC-ROPE">\[TEST\] Rope \(Short, 1 day\)<\/option>/);
  app.planForm.recipeId = 'REC-ROPE';
  await app.dispatch('gm-plan-add', {});
  assert.equal(t.p1.service.model().characters.find(c => c.actorId === 'A1').requests[0].what, '[TEST] Rope');
  // Players never get the button or the form, and never see the GM-only activity.
  const p2 = appFor(t.p2);
  const ph = await p2._renderHTML();
  assert.doesNotMatch(ph, /gm-plan/);
  assert.doesNotMatch(ph, /<option value="DT-ACT-TEST-WARDENS"/);
  await assert.rejects(t.p2.service.request({actorId: 'A2', activityId: SECRET.id, start: 5, span: 2}), /not available|locked/);
});

// ---------- N4: Scribing tidy-ups ----------
test('N4: a spell already planned or asked for is not offered again; a second plan entry of it is refused', async () => {
  const t = await presented(makeTable({sources: sources()}));
  const {checkPlanEntry} = await import('../scripts/plan.mjs');
  const app = appFor(t.p1);
  app.planForm.activityId = 'DT-ACT-SCRIBING';
  await app._renderHTML(); await tick();
  const ctx = await t.p1.service.options('A1', 'DT-ACT-SCRIBING');
  const m = t.p1.service.model(), ch = m.characters.find(c => c.actorId === 'A1');
  const form = {activityId: 'DT-ACT-SCRIBING', start: '1', spellUuid: 'C.s.2', details: ''};
  const first = checkPlanEntry({character: ch, offered: m.offered, drafts: [], form, settings: m.settings, max: null, ctx});
  assert.equal(first.ok, true);
  app.drafts.push(first.entry);
  const again = checkPlanEntry({character: ch, offered: m.offered, drafts: app.drafts, form: {...form, start: '2'}, settings: m.settings, max: null, ctx});
  assert.deepEqual(again, {ok: false, error: '[TEST] Ward is already in your plan.'});
  const html = await app._renderHTML();
  assert.doesNotMatch(html, /<option value="C\.s\.2"/, 'the planned spell is not in the list');
  assert.match(html, /<option value="C\.s\.3"/);
  // Sent and live on the GM's side: the GM's client leaves it out for this character only.
  await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.2'});
  assert.deepEqual((await t.p1.service.options('A1', 'DT-ACT-SCRIBING')).spells.map(s => s.uuid), ['C.s.3']);
  assert.deepEqual((await t.p2.service.options('A2', 'DT-ACT-SCRIBING')).spells.map(s => s.uuid), ['C.s.2', 'C.s.3']);
});

test('N4: when a scroll request\'s scroll is gone, Approve… and Adjust… offer Scribe with a check instead (useScroll off, default Arcana DC)', async () => {
  const src = {...sources(), here: true, async hasScroll() { return src.here ? {ok: true, message: ''} : {ok: false, message: 'gone'}; }};
  const t = await presented(makeTable({sources: src}));
  const gm = createGmActions({service: t.gm.service, notify: () => {}});
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.3', useScroll: true});
  assert.equal(await t.gm.service.scrollGone(r.id), false, 'the scroll is still there');
  await assert.rejects(t.p1.service.scrollGone(r.id), /Only the GM/);
  answers = [o => { assert.doesNotMatch(o.content, /Scribe with a check instead/); return null; }];
  assert.equal(await gm.approve(r.id), false);
  src.here = false;
  assert.equal(await t.gm.service.scrollGone(r.id), true);
  // Left unticked: approved from the scroll as asked.
  answers = [o => { assert.match(o.content, /Scribe with a check instead/); assert.match(o.content, /no longer in \[TEST\] Mira&#39;s inventory/); return {dc: '14', start: '1', span: '3', gold: '150', pay_source: 'character', reply: '', gm_note: ''}; }];
  assert.equal(await gm.approve(r.id), true);
  const stored = () => Object.values(t.settings.state.periods)[0].requests[r.id];
  assert.deepEqual([stored().status, stored().inputs.useScroll, stored().check ?? null], ['approved', true, null]);
  // Adjust… ticked: an Arcana check at the default DC replaces the scroll; the player can roll.
  answers = [o => ({scribeCheck: ['1'], dc: '14', start: '1', span: '3', gold: '150', pay_source: 'character', reply: '', gm_note: ''})];
  assert.equal(await gm.approve(r.id, true), true);
  assert.deepEqual([stored().inputs.useScroll, stored().inputs.scrollId, stored().check.kind, stored().check.dc], [false, null, 'scribing', 14]);
  const mine = t.p1.service.model().characters[0].requests.find(x => x.id === r.id);
  assert.deepEqual([mine.useScroll, mine.check.canRoll], [false, true]);
  assert.ok(t.p1.service.model().log.some(e => /will use an Arcana check instead of the scroll/.test(e.text)));
  assert.equal(await t.gm.service.scrollGone(r.id), false, 'no scroll any more, nothing to offer');
  // The data layer: only to a check, never back to a scroll, and a player cannot do it.
  await assert.rejects(t.gm.service.adjust(r.id, {useScroll: true}), /only be changed to scribe with a check/);
  await assert.rejects(t.p1.service.adjust(r.id, {useScroll: false}), /Only the GM/);
});

test('N4: a scroll request whose spell is already on the sheet stays from the scroll', async () => {
  const src = {...sources(), async hasScroll() { return {ok: true, message: ''}; }, async addSpell() { return {ok: true, message: 'Added.'}; }, async useScroll() { return {ok: false, message: 'The scroll is no longer in the inventory.'}; }};
  const t = await presented(makeTable({sources: src}));
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.3', useScroll: true});
  await t.gm.service.approve(r.id, {});
  await t.gm.service.addSpell(r.id);
  await assert.rejects(t.gm.service.adjust(r.id, {useScroll: false}), /already on the sheet/);
});

// ---------- N7: the result step on the row ----------
test('N7: the Requests tab and the camp drawer show the result step on the row; the buttons run the same GM actions; players never get them', async () => {
  const calls = [];
  const src = {...sources(), async craft(a, id) { calls.push(['craft', a, id]); return {ok: true, message: '[TEST] Crafted.'}; }, async awardXp(a, p, n) { calls.push(['xp', a, p, n]); return {ok: true, message: 'XP.'}; },
    professionRecipes: () => [{id: 'REC-ELIXIR', name: '[TEST] Elixir', tier: 'Apprentice'}], async giveRecipe(a, id) { calls.push(['give', a, id]); return {ok: true, message: 'Given.'}; },
    async addSpell(a, u) { calls.push(['spell', a, u]); return {ok: true, message: 'Added.'}; }, async hasScroll() { return {ok: true, message: ''}; }, async useScroll(a, id) { calls.push(['scroll', a, id]); return {ok: true, message: 'Used.'}; }};
  const t = await presented(makeTable({sources: src}));
  const craft = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-CRAFTING', start: 4, recipeId: 'REC-ROPE'});
  const research = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-RESEARCH', start: 1, professionId: 'PROF-ALCHEMY'});
  const scroll = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.3', useScroll: true});
  const app = appFor(t.gm);
  app.tab = 'requests';
  let html = await app._renderHTML();
  assert.doesNotMatch(html, /data-action="req-craft"/, 'nothing before approval');
  await t.gm.service.approve(craft.id, {});
  await t.gm.service.approve(research.id, {dc: 12});
  await t.gm.service.approve(scroll.id, {});
  html = await app._renderHTML();
  assert.match(html, /data-action="req-craft" data-id="[^"]+"[^>]*aria-label="Craft \[TEST\] Rope for \[TEST\] Bram">Craft now…/);
  assert.match(html, /data-action="req-xp"[^>]*>Award XP…/);
  assert.doesNotMatch(html, /data-action="req-recipe"/, 'Give recipe… waits for a success');
  assert.match(html, /data-action="req-spell"[^>]*aria-label="Add \[TEST\] Blaze to \[TEST\] Bram">Add spell to sheet…/, 'with a scroll there is no check to wait for');
  // Press them on the row.
  answers = [true];
  await app.dispatch('req-craft', {id: craft.id});
  answers = [{amount: '2'}];
  await app.dispatch('req-xp', {id: research.id});
  answers = [true];
  await app.dispatch('req-spell', {id: scroll.id});
  assert.deepEqual(calls, [['craft', 'A2', 'REC-ROPE'], ['xp', 'A1', 'PROF-ALCHEMY', 2], ['spell', 'A2', 'C.s.3'], ['scroll', 'A2', 'S1']]);
  html = await app._renderHTML();
  assert.doesNotMatch(html, /data-action="req-(craft|xp|spell)"/, 'each step is done once');
  assert.match(html, /Crafted/); assert.match(html, /2 XP awarded/); assert.match(html, /Spell added, scroll used/);
  // A success opens Give recipe… on the row; it stays there after the result is written, until release.
  await t.p1.service.roll(research.id);
  await t.gm.service.resolve(research.id, {text: '[TEST] Found it.'});
  html = await app._renderHTML();
  assert.match(html, /data-action="req-recipe"[^>]*aria-label="Give a \[TEST\] Alchemy recipe to \[TEST\] Mira">Give recipe…/);
  answers = [{recipeId: 'REC-ELIXIR'}];
  await app.dispatch('req-recipe', {id: research.id});
  assert.deepEqual(calls.at(-1), ['give', 'A1', 'REC-ELIXIR']);
  // The camp drawer shows the same buttons.
  const {CampOverlay} = await import('../scripts/camp-overlay.mjs');
  const fresh = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-CRAFTING', start: 5, recipeId: 'REC-ROPE'});
  await t.gm.service.approve(fresh.id, {});
  const camp = new CampOverlay({service: t.gm.service, plan: {drafts: [], actorId: null}, env: {game: {user: t.gm.user}, ui: {notifications: {info() {}, warn() {}, error() {}}}}});
  await camp.dispatch('drawer');
  assert.match(camp.html(), /data-action="req-craft" data-id="[^"]+"/);
  // A player's window and camp never carry the step, even for their own request.
  const p = appFor(t.p1);
  assert.doesNotMatch(await p._renderHTML(), /data-action="req-(craft|recipe|xp|spell)"/);
  await assert.rejects(t.p1.service.craftNow(fresh.id), /Only the GM/);
});

test('0.8.1: a disabled Submit to GM says why, in the footer and in its tooltip (not by colour alone)', () => {
  const ctx = drafts => ({tab: 'downtime', actorId: 'A', dirty: false, drafts, model: {role: 'player', period: {id: 'P'}, characters: [{actorId: 'A', locked: false}]}});
  const empty = footerHtml(ctx([]));
  assert.match(empty, /data-action="plan-submit" disabled/);
  assert.ok(empty.includes(`role="status">${SUBMIT_WHY_EMPTY}</span>`));
  assert.ok(empty.includes(`data-tooltip="${SUBMIT_WHY_EMPTY}"`));
  const ready = footerHtml(ctx([{id: 'd1'}]));
  assert.doesNotMatch(ready, /data-action="plan-submit" disabled/);
  assert.ok(!ready.includes(SUBMIT_WHY_EMPTY));
});

test('a locked plan that is also dirty still shows the lock reason as text (not only in the tooltip)', () => {
  const ctx = {tab: 'downtime', actorId: 'A', dirty: true, drafts: [{id: 'd1'}], model: {role: 'player', period: {id: 'P'}, characters: [{actorId: 'A', locked: true}]}};
  const html = footerHtml(ctx);
  assert.match(html, /data-action="plan-submit" disabled/);
  assert.ok(html.includes(`role="status">Unsaved changes. ${SUBMIT_WHY_LOCKED}</span>`), html);
  assert.ok(html.includes(`data-tooltip="${SUBMIT_WHY_LOCKED}"`));
  const clean = footerHtml({...ctx, dirty: false});
  assert.ok(clean.includes(`role="status">${SUBMIT_WHY_LOCKED}</span>`));
});
