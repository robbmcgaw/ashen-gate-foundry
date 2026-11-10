import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {StrictApplicationV2} from './strict-appv2.mjs';
import {standardStepHtml} from '../scripts/outcome-view.mjs';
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
