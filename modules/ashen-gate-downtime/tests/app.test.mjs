import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {capture, restore, focusSelector} from '../scripts/keep-view.mjs';
import {tabsFor, popupHtml} from '../scripts/view.mjs';
import {helpHtml} from '../scripts/help.mjs';

import {StrictApplicationV2} from './strict-appv2.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');
globalThis.foundry = {applications: {api: {ApplicationV2: StrictApplicationV2}}};
const {DowntimeApp, ResultPopup, newActivityId} = await import('../scripts/app.mjs');
const {ACTIVITY_ID} = await import('../scripts/source.mjs');

class El {
  constructor(attrs = {}, tag = 'div') { this.attrs = attrs; this.tagName = tag.toUpperCase(); this.scrollTop = 0; this.scrollLeft = 0; this.focused = false; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  focus() { this.focused = true; }
}
function fakeContent() {
  return {els: [], dataset: {}, addEventListener() {}, matches: () => false, set innerHTML(html) {
    this._html = html;
    this.els = [...html.matchAll(/data-keep="([^"]+)"/g)].map(m => new El({'data-keep': m[1]}));
    this.btn = /data-action="plan-add"/.test(html) ? new El({'data-action': 'plan-add'}, 'button') : null;
  }, get innerHTML() { return this._html; }, querySelectorAll(sel) { return sel === '[data-keep]' ? this.els : []; },
  querySelector(sel) { return this.btn && sel.includes('plan-add') ? this.btn : null; }, contains(el) { return el === this.old; }};
}
const appFor = (client, userId) => new DowntimeApp({}, {service: client.service, env: {game: {user: client.user}, ui: {notifications: {info() {}, warn() {}, error() {}}}}, access: {get: () => true, set: async () => {}}});

test('a re-render keeps the scroll position of every scroll area and the focused control', async () => {
  const t = await presented(makeTable());
  const app = appFor(t.p1);
  const content = fakeContent();
  app._replaceHTML(await app._renderHTML(), content);
  const pane = content.els.find(e => e.getAttribute('data-keep') === 'pane');
  assert.ok(pane, 'the player pane is a keep region');
  pane.scrollTop = 321;
  const old = new El({'data-action': 'plan-add'}, 'button'); content.old = old;
  const snap = capture(content, old);
  assert.equal(snap.focus, 'button[data-action="plan-add"]');
  app._replaceHTML(await app._renderHTML(), content);
  const again = content.els.find(e => e.getAttribute('data-keep') === 'pane');
  assert.equal(again.scrollTop, 321, 'the redraw starts from a fresh element, then restores the position');
  restore(content, snap);
  assert.equal(content.btn.focused, true);
  // GM Setup keeps its inner panel too.
  const g = appFor(t.gm); g.tab = 'setup';
  const gc = fakeContent();
  g._replaceHTML(await g._renderHTML(), gc);
  gc.els.find(e => e.getAttribute('data-keep') === 'setup-panel').scrollTop = 77;
  g._replaceHTML(await g._renderHTML(), gc);
  assert.equal(gc.els.find(e => e.getAttribute('data-keep') === 'setup-panel').scrollTop, 77);
  assert.equal(focusSelector(new El({'data-action': 'req-approve', 'data-id': 'R1'}, 'button')), 'button[data-action="req-approve"][data-id="R1"]');
});

test('typed plan values survive a redraw (drafts live in the app, not the DOM)', async () => {
  const t = await presented(makeTable());
  const app = appFor(t.p1);
  await app._renderHTML();
  app.planForm = {...app.planForm, activityId: 'DT-ACT-WORKING', details: '[TEST] my notes', span: '2'};
  const html = await app._renderHTML();
  assert.match(html, /my notes/);
  assert.match(html, /<option value="DT-ACT-WORKING" selected>/);
});

test('roles: a player gets three tabs, the GM six with the GM ones last and marked', async () => {
  assert.deepEqual(tabsFor('player').map(t => t.label), ['Downtime', 'Activities', 'Log']);
  assert.deepEqual(tabsFor('gm').map(t => t.label), ['Downtime', 'Activities', 'Log', 'Period', 'Requests', 'GM Setup']);
  const t = await presented(makeTable());
  const p = await appFor(t.p1)._renderHTML(), g = await appFor(t.gm)._renderHTML();
  assert.equal((p.match(/role="tab"/g) ?? []).length, 3);
  assert.equal((g.match(/role="tab"/g) ?? []).length, 6);
  assert.equal((g.match(/ag-tab--gm/g) ?? []).length, 3);
  assert.doesNotMatch(p, /GM Setup|data-tab="(period|requests|setup)"/);
  assert.match(g, /<h1><span class="ag-header__brand">Ashen Gate<\/span> \| Downtime<\/h1>/);
  assert.match(p, new RegExp(String.raw`class="ag-version">v${MODULE_VERSION_RE}`));
});

test('a player never gets a GM control, another player\'s name, or a result before release', async () => {
  const t = await presented(makeTable());
  const r = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1, details: '[TEST] private plan'});
  await t.gm.service.approve(r.id, {gm_note: 'GM only note'}); await t.gm.service.resolve(r.id, {text: '[TEST] hidden result'});
  const html = await appFor(t.p1)._renderHTML();
  for (const bad of ['Bram', 'private plan', 'GM only note', 'hidden result', 'req-approve', 'setup-save', 'period-close']) assert.ok(!html.includes(bad), bad);
  const mine = await appFor(t.p2)._renderHTML();
  assert.doesNotMatch(mine, /hidden result/, 'not even the owner sees it before release');
  await t.gm.service.release();
  assert.match(await appFor(t.p2)._renderHTML(), /hidden result/);
  assert.match(await appFor(t.p2)._renderHTML(), /Announce to the table/);
  assert.ok(!(await appFor(t.p1)._renderHTML()).includes('hidden result'));
});

test('keyboard and wording rules: clickable things are buttons, buttons start with a verb, no ids or status words', async () => {
  const t = await presented(makeTable());
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  const pages = [];
  for (const who of [t.p1, t.gm]) for (const tab of ['downtime', 'activities', 'log', 'period', 'requests', 'setup']) { const a = appFor(who); a.tab = tab; pages.push(await a._renderHTML()); }
  const g = appFor(t.gm); g.tab = 'setup'; for (const sub of ['periods', 'scribing', 'camp', 'access']) { g.subtab = sub; pages.push(await g._renderHTML()); }
  const verbs = /^(Add|Remove|Cancel|Keep|Submit|Announce|Approve|Decline|Adjust|Write|Edit|Delete|Release|Present|End|Change|Set up|Save|Help|Import|New|Choose|Close|Retry|Open|Leave|Mark|Unlock|Clear|Roll|Allow|Bring|Give|Award|Craft)/;
  for (const html of pages) {
    assert.doesNotMatch(html, /<(div|span|li|a)\b[^>]*data-action/, 'no data-action on a non-button');
    for (const [, label] of html.matchAll(/<button[^>]*class="ag-btn[^>]*>(?:<i[^>]*><\/i> )?([^<]+)<\/button>/g)) assert.match(label, verbs, label);
    assert.doesNotMatch(html.replace(/(?:data-[a-z-]+|value|id|for|aria-controls|aria-labelledby)="[^"]*"/g, ''), /\b(DT-ACT|DT-REQ|DT-PER|DT-LOG)-/, 'no raw ids in visible text');
    assert.doesNotMatch(html, /\b(alpha|beta|experimental|coming soon|work in progress)\b/i);
    assert.doesNotMatch(html, /<button[^>]*\stitle=/);
  }
  assert.doesNotMatch(helpHtml(), /\b(alpha|beta|experimental|coming soon)\b/i);
  assert.ok(r.id);
});

test('the GM approval queue groups requests and the footer release button counts unreleased results', async () => {
  const t = await presented(makeTable());
  const a = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  const g = appFor(t.gm); g.tab = 'requests';
  let html = await g._renderHTML();
  assert.match(html, /Waiting for approval/); assert.match(html, /Approve…/); assert.match(html, /Decline…/);
  assert.match(html, /<button[^>]*data-action="release"[^>]*disabled/);
  await t.gm.service.approve(a.id, {}); await t.gm.service.resolve(a.id, {text: 'ok'});
  html = await g._renderHTML();
  assert.match(html, /Release results \(1\)/); assert.doesNotMatch(html, /data-action="release"[^>]*disabled/);
});

test('the Period tab sets up with the seeded numbers shown as labelled editable values', async () => {
  const t = makeTable(); await t.gm.service.seedLibrary();
  const g = appFor(t.gm); g.tab = 'period';
  const html = await g._renderHTML();
  for (const label of ['Short (1)', 'Long (2)']) assert.ok(html.includes(label), label);
  assert.match(html, />Extended</, 'Extended shows no count');
  assert.match(html, /Set up downtime/);
  assert.doesNotMatch(html, /data-action="period-create"[^>]*disabled/);
  g.periodDraft.type = 'extended';
  let ext = await g._renderHTML();
  assert.match(ext, /Length \(days\)/); assert.match(ext, /Enter how many days this downtime lasts/);
  assert.match(ext, /data-action="period-create"[^>]*disabled/, 'Set up is disabled while the length is empty');
  g.periodDraft.extendedDays = '2.5';
  ext = await g._renderHTML();
  assert.match(ext, /Enter a whole number of days, 1 or more/); assert.match(ext, /data-action="period-create"[^>]*disabled/);
  g.periodDraft.extendedDays = '14';
  ext = await g._renderHTML();
  assert.doesNotMatch(ext, /data-action="period-create"[^>]*disabled/); assert.doesNotMatch(ext, /aria-invalid/);
  g.tab = 'setup'; g.subtab = 'periods';
  const setup = await g._renderHTML();
  assert.match(setup, /data-bind="intervals:short"/); assert.match(setup, /data-bind="intervals:long"/); assert.doesNotMatch(setup, /intervals:extended|suggested length/i);
});

test('closing the window asks first when there is a plan or unsaved setup; a clean window closes', async () => {
  const t = await presented(makeTable());
  const app = appFor(t.p1);
  await app._renderHTML();
  app.guard = {confirm: async () => true, markDirty() {}, markClean() {}};
  assert.equal(await app.close(), app);
  let asked = 0;
  app.guard = {confirm: async () => { asked++; return false; }, markDirty() {}, markClean() {}};
  app.drafts.push({activityId: 'x', name: 'x', start: 1, span: 1});
  assert.equal(app.isDirty(), true);
  await app.close();
  assert.equal(asked, 1);
});

test('the result pop-up shows the player their own result and an optional Announce button', async () => {
  const html = popupHtml({actorName: '[TEST] Mira', name: 'Working', range: 'Day 1', text: '[TEST] Result', reply: '', gold: null});
  assert.match(html, /\[TEST\] Result/); assert.match(html, /data-action="announce"[^>]*>.*Announce to the table/s); assert.match(html, /data-action="close"/);
  const t = await presented(makeTable());
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r.id, {}); await t.gm.service.resolve(r.id, {text: '[TEST] ok'}); await t.gm.service.release();
  const popup = new ResultPopup({requestId: r.id, actorName: 'x', name: 'Working', range: 'Day 1', text: 'ok'}, {service: t.p1.service, env: {ui: {notifications: {warn() {}}}}});
  const content = {querySelector: () => ({}), dataset: {}};
  await popup.onClick({target: {closest: () => ({dataset: {action: 'announce'}})}, preventDefault() {}}, content);
  assert.equal(popup.announced, true);
  assert.equal(t.chat.length, 1);
});

test('a new activity gets a permanent id that passes the validator, unique among those in use', () => {
  const id = newActivityId('[TEST] Tinkering & Fun!', []);
  assert.equal(id, 'DT-ACT-TEST-TINKERING-FUN'); assert.match(id, ACTIVITY_ID);
  assert.equal(newActivityId('[TEST] Tinkering & Fun!', [id]), `${id}-2`);
  assert.match(newActivityId('', []), ACTIVITY_ID);
  assert.match(newActivityId('!!!', []), ACTIVITY_ID);
});

test('typing a Scribing level refreshes the cost line without waiting for blur', async () => {
  const t = await presented(makeTable());
  const app = appFor(t.p1);
  await app._renderHTML();
  let redraws = 0; app.redraw = () => { redraws++; };
  const typeInto = (bind, value) => app.onBind({target: {closest: () => ({dataset: {bind}, value, type: 'text'})}}, true);
  app.planForm = {...app.planForm, activityId: 'DT-ACT-SCRIBING'};
  typeInto('level', '2');
  assert.equal(redraws, 1); assert.equal(app.planForm.level, '2');
  typeInto('spell', '[TEST] Shield'); assert.equal(redraws, 1, 'typing the spell name does not redraw');
  assert.match(await app._renderHTML(), /Takes 2 days and 100 gp\./);
});

test('Scribing cost line: out-of-range or fractional level says the secret-magics line; blank, cantrip and 1-9 are unchanged', async () => {
  const t = await presented(makeTable());
  const app = appFor(t.p1);
  await app._renderHTML();
  const lineFor = async level => { app.planForm = {...app.planForm, activityId: 'DT-ACT-SCRIBING', spell: '[TEST] Shield', level}; return app._renderHTML(); };
  for (const bad of ['10', '3.5', '-1', '99']) {
    const html = await lineFor(bad);
    assert.match(html, /You tamper with secret magics\./, bad); assert.doesNotMatch(html, /Enter the spell and its level/, bad); assert.doesNotMatch(html, /Takes \d+ days?/, bad);
  }
  assert.match(await lineFor(''), /Enter the spell and its level to see the time and gold\./);
  assert.match(await lineFor('0'), /A cantrip has no set time or gold/);
  assert.match(await lineFor('2'), /Takes 2 days and 100 gp\./);
  assert.match(await lineFor('9'), /Takes 9 days and 450 gp\./);
  for (const ok of ['', '0', '2', '9']) assert.doesNotMatch(await lineFor(ok), /secret magics/);
});

test('crafting form asks for text and an effort; a cantrip asks for a time; the queue shows only what needs the GM', async () => {
  const t = await presented(makeTable());
  const app = appFor(t.p1);
  await app._renderHTML();
  app.planForm = {...app.planForm, activityId: 'DT-ACT-CRAFTING'};
  let html = await app._renderHTML();
  assert.match(html, /What are you making\?/); assert.match(html, /<option value="extended">Extended/); assert.doesNotMatch(html, /data-bind="span"/);
  app.planForm.effort = 'extended';
  assert.match(await app._renderHTML(), /Days you propose/);
  app.planForm = {...app.planForm, activityId: 'DT-ACT-SCRIBING', level: '0'};
  html = await app._renderHTML();
  assert.match(html, /A cantrip has no set time or gold/); assert.match(html, /data-bind="span"/);
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await t.gm.service.approve(r.id, {}); await t.gm.service.resolve(r.id, {text: 'x'});
  const g = appFor(t.gm); g.tab = 'requests';
  html = await g._renderHTML();
  assert.doesNotMatch(html, /data-action="req-approve"|Write result/); assert.match(html, /1 result is written but not released/);
  assert.match(html, /Written, not released/, 'a written result can still be edited (items can be unticked) until it is released'); assert.match(html, /Edit result/);
});

test('the Downtime, Log and Requests empty states carry the kit icon', async () => {
  const {logHtml, requestsHtml, VIEWS} = await import('../scripts/view.mjs');
  const icon = /<div class="ag-empty"><i class="fa-solid fa-[a-z-]+" aria-hidden="true"><\/i><p class="ag-empty__title">/;
  assert.match(VIEWS.downtime({model: {role: 'gm', period: null, results: [], characters: []}}), icon);
  assert.match(VIEWS.downtime({model: {role: 'player', period: null, results: [], characters: []}}), icon);
  assert.match(logHtml({model: {log: []}}), icon);
  assert.match(requestsHtml({unreleased: 0, model: {queue: [], toRelease: [], outstanding: 0, period: null}}), icon);
});
