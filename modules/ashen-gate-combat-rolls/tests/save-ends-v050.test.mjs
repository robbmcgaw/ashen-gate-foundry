// 0.5.0 Save-ends prompts and automatic-failure notices. Mocked Foundry: proves our rules, permission checks and wiring, NOT dnd5e's real save pipeline,
// the pre-save hook firing in a live world, or two real clients.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as S from '../scripts/save-ends-core.mjs';
import {itemSnapshot} from '../scripts/effects-core.mjs';
import {ID} from '../scripts/constants.mjs';

const handlers = {once: new Map(), on: new Map()};
class FakeApp { constructor(o = {}) { this.options = o; } async render() { return this; } async close() {} }
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}};
const gm = {id: 'gm', isGM: true, active: true}, p1 = {id: 'p1', isGM: false, active: true}, p2 = {id: 'p2', isGM: false, active: true};
const users = [gm, p1, p2]; users.get = id => users.find(u => u.id === id);
const settings = new Map(), emitted = [], messages = new Map();
globalThis.game = {user: gm, users, settings: {register: (n, k, o) => settings.set(`${n}.${k}`, o.default), registerMenu() {}, get: (n, k) => settings.get(`${n}.${k}`), set: async (n, k, v) => settings.set(`${n}.${k}`, v)},
  modules: new Map([[ID, {id: ID, api: {}}]]), messages, socket: {emit: (...a) => emitted.push(a), on() {}}, actors: Object.assign([], {get: id => globalThis.actors?.[id]}), i18n: {localize: k => k}};
globalThis.ui = {notifications: {info() {}, warn() {}, error() {}}};
globalThis.Hooks = {once: (k, f) => handlers.once.set(k, f), on: (k, f) => handlers.on.set(k, f)};
globalThis.CONFIG = {DND5E: {}, statusEffects: [], Dice: {D20Roll: {DefaultConfigurationDialog: class Def { static async configure() { Def.used = true; return ['dnd5e']; } }}}};
const docs = {}; globalThis.fromUuidSync = u => docs[u] ?? null; globalThis.fromUuid = async u => docs[u] ?? null;
const M = await import('../scripts/main.mjs');
const SE = await import('../scripts/save-ends.mjs');
handlers.once.get('init')(); handlers.once.get('ready')();

const ENTRY = {effect: 'e1', ability: 'con', dc: 13, timing: 'turnEnd'};
const item = (saveEnds = [ENTRY]) => ({name: 'Roar', flags: saveEnds ? {'ashen-gate-battle-sim': {saveEnds}} : {}, effects: new Map([['e1', {id: 'e1', _id: 'e1'}]]), system: {activities: new Map()}});
const fx = (over = {}) => ({id: 'f1', name: 'Frightened', statuses: ['frightened'], item: itemSnapshot(item()), sourceEffect: 'e1', start: null, ...over});

test('the prompt text names the ability, the DC and the effect', () => {
  const r = S.savePrompts({effects: [fx()], endedActorId: 'a', bearerId: 'a', round: 3});
  assert.equal(r.prompts.length, 1); assert.equal(r.prompts[0].text, 'Roll Constitution save DC 13 to end Frightened?'); assert.deepEqual([r.prompts[0].ability, r.prompts[0].dc], ['con', 13]);
});
test('timing: only at the end of the bearer\'s own turn, never the turn it was applied, not when down', () => {
  assert.equal(S.savePrompts({effects: [fx()], endedActorId: 'other', bearerId: 'a', round: 3}).prompts.length, 0, 'someone else\'s turn');
  assert.equal(S.savePrompts({effects: [fx({start: {round: 3, actingId: 'a'}})], endedActorId: 'a', bearerId: 'a', round: 3}).prompts.length, 0, 'applied on its own turn this round');
  assert.equal(S.savePrompts({effects: [fx({start: {round: 3, actingId: 'goblin'}})], endedActorId: 'a', bearerId: 'a', round: 3}).prompts.length, 1, 'applied on another creature\'s turn: due at its first turn end');
  assert.equal(S.savePrompts({effects: [fx({start: {round: 2, actingId: 'a'}})], endedActorId: 'a', bearerId: 'a', round: 3}).prompts.length, 1, 'a later round');
  assert.equal(S.savePrompts({effects: [fx()], endedActorId: 'a', bearerId: 'a', round: 3, bearerState: 'down'}).prompts.length, 0);
});
test('invalid or absent save-ends data is ignored and reported, never repaired', () => {
  const bad = fx({item: itemSnapshot(item([{effect: 'e1', ability: 'zzz', dc: 13, timing: 'turnEnd'}]))});
  const r = S.savePrompts({effects: [bad, fx({item: itemSnapshot(item(null))})], endedActorId: 'a', bearerId: 'a', round: 1});
  assert.equal(r.prompts.length, 0); assert.equal(r.problems.length, 1); assert.match(r.problems[0], /Frightened: .*ability/);
});
test('the flag is read as a plain property: a snapshot with no getFlag works, and an Item whose getFlag throws is never asked', () => {
  const it = item(); it.getFlag = () => { throw Error('Flag scope is not valid or not currently active'); };
  assert.equal('getFlag' in itemSnapshot(it), false);
  assert.equal(S.savePrompts({effects: [fx({item: itemSnapshot(it)})], endedActorId: 'a', bearerId: 'a', round: 1}).prompts.length, 1);
  const src = readFileSync(new URL('../scripts/save-ends-core.mjs', import.meta.url), 'utf8') + readFileSync(new URL('../scripts/save-ends.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /\.getFlag\(|getFlag\?\./);
});
test('sourceEffectId reads the duplicate source, else the id', () => {
  assert.equal(S.sourceEffectId({id: 'x', _stats: {duplicateSource: 'Actor.a.Item.i.ActiveEffect.e1'}}), 'e1'); assert.equal(S.sourceEffectId({id: 'e9'}), 'e9');
});
test('who is asked: the owner, the GM only when no active player owns the creature', () => {
  assert.equal(S.promptHere({isGM: false, isOwner: true, activeNonGmOwner: true}), true);
  assert.equal(S.promptHere({isGM: true, isOwner: true, activeNonGmOwner: true}), false);
  assert.equal(S.promptHere({isGM: true, isOwner: true, activeNonGmOwner: false}), true);
  assert.equal(S.promptHere({isGM: false, isOwner: false, activeNonGmOwner: false}), false);
});
test('the prompt: Skip rolls nothing; Roll then a failure leaves the effect; a success asks the GM before removing', async () => {
  game.user = gm; let rolled = 0, deleted = 0, asked = [];
  const effect = {id: 'f1', name: 'Frightened', parent: {name: 'Orc'}, delete: async () => { deleted++; }};
  const actor = {id: 'a', statuses: new Set(), effects: {get: () => effect}, rollSavingThrow: async () => { rolled++; return [{total: actor.total, parent: {id: 'sv'}}]; }};
  const d = {effectId: 'f1', name: 'Frightened', ability: 'con', dc: 13, text: 'Roll?'};
  assert.equal(await SE.runPrompt(actor, d, {ask: async () => false}), 'skipped'); assert.equal(rolled, 0);
  actor.total = 9; let ask = async (m) => { asked.push(m); return m === 'Roll?'; };
  assert.equal(await SE.runPrompt(actor, d, {ask}), 'failed'); assert.equal(deleted, 0);
  actor.total = 15; asked = []; ask = async (m) => { asked.push(m); return true; };
  // the confirmation inside endEffect uses the module's own dialog; drive the GM function with the stub directly
  assert.equal(await SE.endEffectAsGM(effect, {ask: async m => { asked.push(m); return false; }}), 'kept'); assert.equal(deleted, 0);
  assert.match(await SE.endEffectAsGM(effect, {ask: async () => true}), /Frightened ended on Orc/); assert.equal(deleted, 1);
  assert.match(await SE.endEffectAsGM(effect, {confirm: false}), /ended/); assert.equal(deleted, 2, 'auto-apply removes without asking');
});
test('removal is checked inside the function: a player cannot end an effect', async () => {
  game.user = p1; await assert.rejects(SE.endEffectAsGM({name: 'x', delete: async () => { throw Error('written'); }}, {confirm: false}), /Only a GM can remove/);
  await assert.rejects(SE.executeEndRequest({messageId: 'a', effectUuid: 'b'}, p1), /Only a GM client/); game.user = gm;
});
test('end request: the sender must have rolled the save, the Item\'s DC and ability win, and the roll must make the DC', async () => {
  const effect = {documentName: 'ActiveEffect', id: 'f1', name: 'Frightened', parent: {id: 'a', name: 'Orc', statuses: new Set()}, delete: async () => {}, _stats: {duplicateSource: 'Item.i.ActiveEffect.e1'}, system: {origin: {activity: 'Act'}}};
  docs['E'] = effect; docs['Act'] = {item: item()};
  const save = (o = {}) => ({id: 'sv', type: 'save', author: p1, rolls: [{total: 15}], system: {ability: 'con'}, speaker: {actor: 'a'}, ...o});
  messages.set('sv', save()); messages.set('other', save({author: p2})); messages.set('low', save({rolls: [{total: 12}]})); messages.set('wis', save({system: {ability: 'wis'}})); messages.set('wrongcreature', save({speaker: {actor: 'z'}}));
  const ask = async () => true;
  const run = (id, user = p1) => SE.executeEndRequest({messageId: id, effectUuid: 'E', dc: 1, ability: 'wis'}, user, {ask});
  assert.match(await run('sv'), /ended on Orc/);
  await assert.rejects(run('other'), /not rolled by the requester/); await assert.rejects(run('low'), /did not meet the DC/); await assert.rejects(run('wis'), /not a Constitution/); await assert.rejects(run('wrongcreature'), /another creature/);
  await assert.rejects(run('nope'.padEnd(0, 'x') || 'missing'), /not found/);
});
test('socket: only the coordinating GM answers an end request, sender mismatch is refused, the receipt goes to the requester', async () => {
  emitted.length = 0; game.user = gm; messages.set('sv', {id: 'sv', type: 'save', author: p1, rolls: [{total: 15}], system: {ability: 'con'}, speaker: {actor: 'a'}});
  await M.__socket.onSocket({type: S.END_REQUEST, requestId: 'r', userId: 'p2', messageId: 'sv', effectUuid: 'E'}, 'p1');
  const rec = emitted.filter(e => e[1].type === 'receipt').at(-1); assert.equal(rec[1].ok, false); assert.match(rec[1].message, /sender mismatch/i); assert.deepEqual(rec[2], {recipients: ['p2']});
});
test('automatic failure notice: only Strength and Dexterity, only the four conditions, never a death save', () => {
  for (const s of ['paralyzed', 'stunned', 'unconscious', 'petrified']) assert.match(S.autoFailNotice({statuses: new Set([s]), ability: 'dex'}).text, /^Automatically fails \(/);
  assert.equal(S.autoFailNotice({statuses: new Set(['paralyzed']), ability: 'str'}).text, 'Automatically fails (Paralyzed)');
  assert.equal(S.autoFailNotice({statuses: new Set(['paralyzed']), ability: 'con'}), null); assert.equal(S.autoFailNotice({statuses: new Set(['prone']), ability: 'dex'}), null);
  assert.equal(S.autoFailNotice({statuses: new Set(['paralyzed']), ability: 'dex', saveType: 'death'}), null);
  assert.equal(S.autoFailMode(false), 'ask'); assert.equal(S.autoFailMode(true), 'fail'); assert.equal(settings.get(`${ID}.${S.FAIL_AUTO}`), false, 'default off');
});
test('the pre-save hook is dnd5e.preRollSavingThrowV2 and swaps in the roll step only for an auto-failing save', async () => {
  assert.ok(handlers.on.has('dnd5e.preRollSavingThrowV2')); const hook = handlers.on.get('dnd5e.preRollSavingThrowV2');
  const actor = {name: 'Orc', statuses: new Set(['paralyzed']), getActiveTokens: () => []};
  const d1 = {}; hook({subject: actor, ability: 'con'}, d1, {}); assert.equal(d1.applicationClass, undefined);
  const d2 = {}; hook({subject: actor, ability: 'dex', saveType: 'death'}, d2, {}); assert.equal(d2.applicationClass, undefined);
  const d3 = {}; hook({subject: actor, ability: 'dex'}, d3, {}); assert.equal(typeof d3.applicationClass.configure, 'function');
});
test('Fail automatically posts a chat line and returns no rolls; Roll anyway hands over to dnd5e\'s own class; the setting skips the question', async () => {
  const notice = S.autoFailNotice({statuses: new Set(['paralyzed']), ability: 'dex'}); const posted = [];
  const Orig = class { static async configure() { Orig.used = true; return ['roll']; } };
  const mk = ask => SE.failClass(Orig, {notice, actor: {name: 'Orc'}, ability: 'dex', message: {}, ask, post: async (...a) => { posted.push(a); }});
  assert.deepEqual(await mk(async () => true).configure({}, {}, {}), []); assert.equal(posted.length, 1); assert.equal(posted[0][2], 'paralyzed');
  assert.deepEqual(await mk(async () => false).configure({}, {}, {}), ['roll']); assert.equal(posted.length, 1, 'rolling anyway posts nothing');
  settings.set(`${ID}.${S.FAIL_AUTO}`, true); let asked = 0;
  assert.deepEqual(await mk(async () => { asked++; return false; }).configure({}, {}, {}), []); assert.equal(asked, 0); assert.equal(posted.length, 2, 'never silent: the chat line is still posted');
  settings.set(`${ID}.${S.FAIL_AUTO}`, false);
});
test('the options window shows Fail automatically to a GM only', async () => {
  const {optionsHTML} = await import('../scripts/options.mjs'); const keep = globalThis.game;
  globalThis.game = {user: {isGM: false}, settings: {get: () => undefined}}; assert.doesNotMatch(optionsHTML(), /failAutomatically/);
  game.user.isGM = true; assert.match(optionsHTML(), /data-agp-world-box="failAutomatically"/); globalThis.game = keep;
});
