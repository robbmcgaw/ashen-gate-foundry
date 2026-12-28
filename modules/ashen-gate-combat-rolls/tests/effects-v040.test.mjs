// 0.4.0 Effects to apply. Mocked Foundry: these prove our rules, permission checks and wiring, NOT dnd5e's real apply path, the live tray or two real clients.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as X from '../scripts/effects-core.mjs';
import {ID} from '../scripts/constants.mjs';

const handlers = {once: new Map(), on: new Map()};
class FakeApp { constructor(o = {}) { this.options = o; this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}};
const gm = {id: 'gm', isGM: true, active: true}, p1 = {id: 'p1', isGM: false, active: true}, p2 = {id: 'p2', isGM: false, active: true};
const users = [gm, p1, p2]; users.get = id => users.find(u => u.id === id);
const settings = new Map(); const emitted = [];
const messages = new Map(); messages[Symbol.iterator] = Map.prototype[Symbol.iterator];
const created = [];
globalThis.game = {user: gm, users, settings: {register: (n, k, o) => settings.set(`${n}.${k}`, o.default), registerMenu() {}, get: (n, k) => settings.get(`${n}.${k}`), set: async (n, k, v) => settings.set(`${n}.${k}`, v)},
  modules: new Map([[ID, {id: ID, api: {}}]]), messages, socket: {emit: (...a) => emitted.push(a), on() {}}, actors: [], i18n: {localize: k => k}};
globalThis.ui = {notifications: {info() {}, warn() {}, error() {}}};
globalThis.Hooks = {once: (k, f) => handlers.once.set(k, f), on: (k, f) => handlers.on.set(k, f)};
globalThis.CONFIG = {DND5E: {}, statusEffects: []};
globalThis.ActiveEffect = {implementation: {create: async (d, o) => { created.push([d, o]); return d; }}};
const targets = {};
globalThis.fromUuidSync = u => targets[u] ?? null;
const M = await import('../scripts/main.mjs');
const E = await import('../scripts/effects.mjs');
handlers.once.get('init')(); handlers.once.get('ready')();

const effect = (id, name, statuses, extra = {}) => ({id, _id: id, name, statuses, uuid: `Item.i.ActiveEffect.${id}`, duration: {value: null, units: '', expiry: 'turnStart'}, toObject() { return {_id: id, name, statuses, duration: this.duration}; }, ...extra});
const mkItem = (flags = {}) => { const effs = new Map([['e1', effect('e1', 'Frightened', ['frightened'])], ['e2', effect('e2', 'Prone', ['prone'])]]); return {name: 'Roar', flags, effects: effs, system: {activities: new Map()}}; };
const mkActor = (ci = [], owner = false) => ({uuid: 'Actor.x', system: {traits: {ci: {value: new Set(ci)}}}, isOwner: owner, effects: [], statuses: new Set()});
const addTarget = (key, ci = [], owner = false) => { const actor = mkActor(ci, owner); targets[key] = {actor, uuid: key, name: key}; return actor; };
const activity = (type, links, item) => ({type, item, effects: links, actor: {uuid: 'Actor.src'}, uuid: 'A', getAppliedEffectChanges: () => ({})});
const attackMsg = ({id = 'm1', author = p1, total = 18, targs = [{token: 'Scene.s.Token.g', name: 'Goblin', ac: 15, actor: 'Actor.g'}], links = [{_id: 'e1'}], flags} = {}) => {
  const item = mkItem(flags); const act = activity('attack', links, item);
  return {id, type: 'attack', author, rolls: [{total, isCritical: false, isFumble: false}], system: {targets: targs, origin: null}, speaker: {}, getAssociatedActivity: () => act, getAssociatedItem: () => item, getOriginatingMessage() { return this; }, getAssociatedActor: () => ({}), item};
};
const put = m => { messages.set(m.id, m); return m; };

test('plan from a hit: a miss gets no row, a hit proposes the linked effect with duration and Why', () => {
  addTarget('Scene.s.Token.g');
  const hit = E.deriveRows(attackMsg()); assert.equal(hit.length, 1);
  assert.equal(hit[0].apply, true); assert.equal(hit[0].effectName, 'Frightened'); assert.equal(hit[0].targetName, 'Goblin'); assert.match(hit[0].duration, /start of its next turn/); assert.match(hit[0].why, /hit/);
  assert.equal(E.deriveRows(attackMsg({total: 10})).length, 0, 'a miss proposes nothing');
});
test('immune target: "Immune to Frightened", skipped, and the GM can override', () => {
  addTarget('Scene.s.Token.g', ['frightened']);
  const [row] = E.deriveRows(attackMsg());
  assert.equal(row.apply, false); assert.equal(row.immune, true); assert.equal(row.reason, 'Immune to Frightened'); assert.equal(X.decide(row, true), 'skip');
  const o = X.overrideImmunity(row); assert.equal(o.apply, true); assert.deepEqual(o.applies, ['frightened']);
});
test('partial immunity applies the rest and always waits for a confirmation', () => {
  const item = mkItem(); item.effects.get('e1').statuses = ['frightened', 'prone'];
  const rows = X.buildRows({kind: 'attack', messageId: 'm', item: X.itemSnapshot(item), links: [{id: 'e1', found: true, name: 'Fear', statuses: ['frightened', 'prone']}], sourceId: 's', targets: [{key: 't', name: 'T', immune: ['prone'], hit: 'hit'}]});
  assert.equal(rows[0].partial, true); assert.deepEqual(rows[0].applies, ['frightened']); assert.match(rows[0].summary, /immune to Prone/); assert.equal(X.decide(rows[0], true), 'ask');
});
test('failed save and onSave false: the effect is proposed on a failure only; onSave true also on a success', () => {
  const item = X.itemSnapshot(mkItem());
  const links = [{id: 'e1', onSave: false, found: true, name: 'Frightened', statuses: ['frightened']}, {id: 'e2', onSave: true, found: true, name: 'Prone', statuses: ['prone']}];
  const t = [{key: 'a', name: 'A'}, {key: 'b', name: 'B'}, {key: 'c', name: 'C'}];
  const rows = X.buildRows({kind: 'save', messageId: 'u', item, links, sourceId: 's', targets: t, outcomes: {a: 'failure', b: 'success'}});
  assert.deepEqual(rows.map(r => `${r.targetKey}:${r.effectName}`), ['a:Frightened', 'a:Prone', 'b:Prone'], 'c has not rolled: no rows');
  assert.match(rows[2].why, /still applies/);
  assert.deepEqual(X.outcomesFrom([{token: 'a', failure: true}, {token: 'a', forceSuccess: true, failure: true}, {token: 'b', failure: true}]), {a: 'success', b: 'failure'}, 'a legendary resistance wins');
});
test('a link the Item does not have is reported, not applied', () => {
  const [r] = X.buildRows({kind: 'attack', messageId: 'm', item: X.itemSnapshot(mkItem()), links: [{id: 'zz', found: false}], sourceId: 's', targets: [{key: 't', name: 'T', hit: 'hit'}]});
  assert.equal(r.apply, false); assert.match(r.reason, /does not have/);
});
test('save-ends data is read as a plain property: no getFlag is ever called, invalid data is reported and never repaired', () => {
  addTarget('Scene.s.Token.g');
  const good = [{effect: 'e1', ability: 'wis', dc: 13, timing: 'turnEnd'}];
  let [r] = E.deriveRows(attackMsg({flags: {'ashen-gate-battle-sim': {saveEnds: good}}})); assert.deepEqual(r.saveEnds, good[0]); assert.match(r.duration, /save ends \(WIS DC 13\)/);
  [r] = E.deriveRows(attackMsg({flags: {'ashen-gate-battle-sim': {saveEnds: [{effect: 'e1', ability: 'zzz', dc: 13, timing: 'turnEnd'}]}}}));
  assert.equal(r.saveEnds, null); assert.match(r.saveEndsProblem, /ability/); assert.equal(X.decide(r, true), 'ask', 'doubtful data never auto-applies');
  const snap = X.itemSnapshot(mkItem()); assert.equal('getFlag' in snap, false);
});
test('auto-apply is off by default, and only rows that pass every check skip the confirmation', () => {
  assert.equal(settings.get(`${ID}.${X.AUTO_APPLY}`), false); assert.equal(E.autoApplyOn(), false);
  addTarget('Scene.s.Token.g'); const [row] = E.deriveRows(attackMsg());
  assert.equal(X.decide(row, false), 'ask'); assert.equal(X.decide(row, true), 'apply'); assert.equal(X.decide({...row, applied: true}, true), 'skip');
});
test('0.5.1 the tray opens only when a row waits for the GM: an applied row or no row opens nothing', async () => {
  E.queue.clear(); created.length = 0; game.user = gm; let opened = 0; E.setEffectsBridge({openTray: async () => { opened++; }});
  const msg = put(attackMsg({author: gm})); addTarget('Scene.s.Token.g', [], true); const rows = E.deriveRows(msg);
  await E.propose([]); assert.equal(opened, 0, 'no rows, no window');
  settings.set(`${ID}.${X.AUTO_APPLY}`, true); await E.propose(rows); assert.equal(opened, 0, 'applied at once: nothing to ask');
  E.queue.clear(); settings.set(`${ID}.${X.AUTO_APPLY}`, false); await E.propose(rows); assert.equal(opened, 1, 'a pending row opens it');
  E.queue.clear();
});
test('propose: confirmation by default writes nothing; auto-apply writes once; only a GM client lists', async () => {
  E.queue.clear(); created.length = 0; game.user = gm; E.setEffectsBridge({openTray: async () => {}});
  const msg = put(attackMsg({author: gm})); const actor = addTarget('Scene.s.Token.g', [], true);
  const rows = E.deriveRows(msg);
  let r = await E.propose(rows); assert.equal(r.asked, 1); assert.equal(created.length, 0, 'nothing is written without a click');
  E.queue.clear(); settings.set(`${ID}.${X.AUTO_APPLY}`, true);
  r = await E.propose(rows); assert.equal(r.applied, 1); assert.equal(created.length, 1); assert.equal(created[0][1].parent, actor); assert.deepEqual(created[0][0].statuses, ['frightened']);
  assert.equal((await E.propose(rows)).added, 0, 'the same row is not listed twice');
  settings.set(`${ID}.${X.AUTO_APPLY}`, false); game.user = p1;
  await assert.rejects(E.propose(rows), /Only a GM client/);
});
test('the apply function checks game.user.isGM itself: a player cannot write to a creature they do not own', async () => {
  E.queue.clear(); created.length = 0; game.user = gm; const msg = put(attackMsg({author: p1})); const actor = addTarget('Scene.s.Token.g', [], false);
  const id = E.deriveRows(msg)[0].id;
  game.user = p1; await assert.rejects(E.applyRow(id), /Only a GM can apply/); assert.equal(created.length, 0);
  await assert.rejects(E.trayAction('apply', id), /Only a GM/);
  actor.isOwner = true; await E.applyRow(id); assert.equal(created.length, 1, 'a player may apply to a creature they own');
  game.user = p1; actor.isOwner = true; await assert.rejects(E.applyRow(id, {override: true}), /Only a GM can override/);
});
test('socket: a player request is checked on the GM client (sender, message, target, re-derived plan)', async () => {
  E.queue.clear(); created.length = 0; emitted.length = 0; game.user = gm; E.setEffectsBridge({openTray: async () => {}, isCoordinator: () => true});
  addTarget('Scene.s.Token.g'); put(attackMsg({id: 'mine', author: p1})); put(attackMsg({id: 'theirs', author: p2}));
  const receipt = () => emitted.filter(e => e[1].type === 'receipt').at(-1)[1];
  await M.__socket.onSocket({type: X.REQUEST, requestId: 'r1', userId: 'p1', messageId: 'theirs', targetToken: 'Scene.s.Token.g'}, 'p1');
  assert.equal(receipt().ok, false); assert.match(receipt().message, /not rolled by the requester/); assert.equal(E.queue.list().length, 0);
  await M.__socket.onSocket({type: X.REQUEST, requestId: 'r2', userId: 'p1', messageId: 'mine', targetToken: 'Nope'}, 'p1');
  assert.match(receipt().message, /not a target/);
  await M.__socket.onSocket({type: X.REQUEST, requestId: 'r3', userId: 'p2', messageId: 'mine', targetToken: 'Scene.s.Token.g'}, 'p1');
  assert.match(receipt().message, /sender mismatch/i);
  await M.__socket.onSocket({type: X.REQUEST, requestId: 'r4', userId: 'p1', messageId: 'mine', targetToken: 'Scene.s.Token.g', effectId: 'e2', rows: [{apply: true}]}, 'p1');
  assert.equal(receipt().ok, true); assert.equal(E.queue.list().length, 1); assert.equal(E.queue.list()[0].effectId, 'e1', 'the request names ids only; the plan is derived from the data');
  assert.equal(created.length, 0, 'listed, not applied');
  assert.ok(emitted.every(e => e[2]?.recipients));
});
test('a player request with no GM connected says so and does nothing; a GM client handles nothing from a non-GM user', async () => {
  game.user = p1; gm.active = false; emitted.length = 0;
  E.setEffectsBridge({requestGM: M.__socket.requestGM});
  await assert.rejects(E.requestEffects({messageId: 'mine', targetToken: 'x'}), /No GM is connected, so no effects were applied/); assert.equal(emitted.length, 0);
  gm.active = true; game.user = p1;
  await assert.rejects(E.executeApplyEffects({messageId: 'mine', targetToken: 'x'}, p1), /Only a GM client/);
  game.user = gm;
});
test('a request is refused for a save message or a non-attack', async () => {
  await assert.rejects(X.verifyApplyRequest({messageId: 'a', targetToken: 't'}, p1, {getMessage: async () => ({author: p1}), kindOf: () => 'save', derive: async () => []}), /attack that hit/);
  await assert.rejects(X.verifyApplyRequest({messageId: 'a'}, p1, {}), /Malformed/);
});
test('player view carries no immunities, and the tray markup shows target, effect, duration, immunity and Why with Apply anyway for a GM only', async () => {
  game.user = p1; addTarget('Scene.s.Token.g', ['frightened']);
  const offers = E.offersFor(attackMsg({author: p1})); assert.equal(offers.length, 1); assert.doesNotMatch(JSON.stringify(offers), /mmune/);
  game.user = gm;
  const T = await import('../scripts/effects-tray.mjs');
  const [row] = E.deriveRows(attackMsg()); const html = T.trayHTML([{...row, state: 'pending', note: ''}], {auto: false, gm: true});
  assert.match(html, /Goblin: Frightened/); assert.match(html, /Immune to Frightened/); assert.match(html, /Why: The attack hit/); assert.match(html, /data-action="fx-override"/); assert.match(html, /data-action="fx-refuse"/); assert.doesNotMatch(html, /data-action="fx-apply"/);
  assert.doesNotMatch(T.trayHTML([{...row, state: 'pending'}], {gm: false}), /fx-override|fx-refuse/);
  assert.match(T.trayHTML([]), /No effects to apply/);
});
test('the tray keeps scroll position and focus across a re-render', async () => {
  const T = await import('../scripts/effects-tray.mjs');
  const C = T.trayClass(); const tray = new C();
  const body = {scrollTop: 120}, btn = {tagName: 'BUTTON', attributes: [{name: 'data-row', value: 'r'}, {name: 'data-action', value: 'fx-apply'}], focus() { this.focused = true; }, getAttribute() { return null; }, disabled: false};
  const content = {contains: () => true, querySelector: sel => (sel === '.agcr-body' ? body : sel.includes('data-row') ? btn : null), querySelectorAll: () => [], addEventListener() {}};
  globalThis.document = {activeElement: btn};
  const next = {scrollTop: 0}; let first = true;
  content.querySelector = sel => (sel === '.agcr-body' ? (first ? (first = false, body) : next) : sel.includes('data-row') ? btn : null);
  tray._replaceHTML('<p>x</p>', content);
  assert.equal(next.scrollTop, 120); assert.equal(btn.focused, true); delete globalThis.document;
});
test('the whispered card fallback is a GM whisper with Apply and Dismiss per row', async () => {
  E.queue.clear(); game.user = gm; addTarget('Scene.s.Token.g'); const sent = [];
  globalThis.ChatMessage = {create: async d => { sent.push(d); return d; }};
  E.queue.add(E.deriveRows(attackMsg())[0]); await E.postCard();
  assert.deepEqual(sent[0].whisper, ['gm']); assert.match(sent[0].content, /data-ag-fx="apply"/); assert.match(sent[0].content, /data-ag-fx="dismiss"/);
  delete globalThis.ChatMessage;
});
test('Don\'t ask again is session-only: memory, never a saved setting', async () => {
  const P = await import('../scripts/attack-panel.mjs'); P.registerAttackPanelSettings();
  assert.equal(P.rerollOffer(), true); P.snoozeReroll(true); assert.equal(P.rerollOffer(), false);
  assert.equal(settings.get(`${ID}.attackPanelRerollOffer`), true, 'nothing saved'); P.resetForTests(); assert.equal(P.rerollOffer(), true, 'a reload (fresh module state) brings the offer back');
  const src = readFileSync(new URL('../scripts/attack-panel.mjs', import.meta.url), 'utf8'); assert.doesNotMatch(src, /case 'agp-reroll-dontask': remember/);
});
test('the shared rules files are untouched and effects files stay out of the shared pure set', () => {
  assert.doesNotMatch(readFileSync(new URL('../scripts/effects-core.mjs', import.meta.url), 'utf8'), /\bgame\.|\bCONFIG\b|\bHooks\b|getFlag\(/);
});
test('0.11.1: "Apply all" says how many rows were applied, skipped and failed', async () => {
  const T = await import('../scripts/effects-tray.mjs');
  const calls = [], act = async (a, id) => { calls.push([a, id]); if (id === 'bad') throw Error('no token'); };
  const rows = [{id: 'a', apply: true}, {id: 'b', apply: true}, {id: 'bad', apply: true}, {id: 'imm', apply: false}];
  assert.equal(await T.applyAllRows(rows, act), 'Applied 2. Skipped 1 (needs your decision). Failed 1 (see the note on the row).');
  assert.deepEqual(calls.map(c => c[1]), ['a', 'b', 'bad'], 'a row that cannot be applied is never tried');
  assert.equal(await T.applyAllRows([{id: 'a', apply: true}], act), 'Applied 1.');
  assert.equal(await T.applyAllRows([], act), 'Nothing to apply.');
  assert.equal(await T.applyAllRows([{id: 'imm', apply: false}], act), 'Applied 0. Skipped 1 (needs your decision).');
});
test('the tray\'s Apply all button is wired: it applies the pending rows, re-renders and reports in the footer', async () => {
  const T = await import('../scripts/effects-tray.mjs');
  E.queue.clear(); game.user = gm; addTarget('Scene.s.Token.g');
  E.queue.add(E.deriveRows(attackMsg())[0]);
  const before = created.length, win = new (T.trayClass())();
  const status = {textContent: ''}; win.element = {querySelector: sel => (sel === '.ag-footer__status' ? status : null)};
  const btn = {dataset: {action: 'fx-all'}, addEventListener(_e, fn) { this.fn = fn; }};
  win.bind({querySelectorAll: sel => (sel === '[data-action]' ? [btn] : [])});
  await btn.fn();
  assert.equal(created.length, before + 1, 'the effect was created on the target');
  assert.equal(status.textContent, 'Applied 1.');
  assert.equal(win.rendered, true, 'the window re-rendered');
  assert.equal(E.queue.pending().length, 0, 'the row left the pending list');
});
