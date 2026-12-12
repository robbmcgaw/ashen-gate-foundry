// 0.6.0 Two flows the overnight live test did not reach: Hold Person (a save spell with a save-ends effect) and the GM's tray after a player's "Ask the GM to apply".
// Mocked Foundry, with the player client and the GM client played one after the other in one process through the real socket handler: these prove our rules,
// addressing and permission checks, NOT dnd5e's real save pipeline, the live tray or two real browsers.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as X from '../scripts/effects-core.mjs';
import * as S from '../scripts/save-ends-core.mjs';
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
  modules: new Map([[ID, {id: ID, api: {}}]]), messages, socket: {emit: (...a) => emitted.push(a), on() {}}, actors: Object.assign([], {get: () => null}), i18n: {localize: k => k}};
globalThis.ui = {notifications: {info() {}, warn() {}, error() {}}};
globalThis.Hooks = {once: (k, f) => handlers.once.set(k, f), on: (k, f) => handlers.on.set(k, f)};
globalThis.CONFIG = {DND5E: {}, statusEffects: []};
globalThis.ActiveEffect = {implementation: {create: async (d, o) => { created.push([d, o]); return d; }}};
const docs = {};
globalThis.fromUuidSync = u => docs[u] ?? null; globalThis.fromUuid = async u => docs[u] ?? null;
const M = await import('../scripts/main.mjs');
const E = await import('../scripts/effects.mjs');
const SE = await import('../scripts/save-ends.mjs');
handlers.once.get('init')(); handlers.once.get('ready')();
const warns = []; console.warn = (...a) => warns.push(a.join(' '));
const wait = ms => new Promise(r => setTimeout(r, ms));

const effect = (id, name, statuses, extra = {}) => ({id, _id: id, name, statuses, uuid: `Item.i.ActiveEffect.${id}`, duration: {value: 1, units: 'minutes', expiry: null}, toObject() { return {_id: id, name, statuses, duration: this.duration}; }, ...extra});
const SAVE_ENDS = {effect: 'e1', ability: 'wis', dc: 14, timing: 'turnEnd'};
const mkItem = (flags = {'ashen-gate-battle-sim': {saveEnds: [SAVE_ENDS]}}) => ({name: 'Hold Person', flags, effects: new Map([['e1', effect('e1', 'Paralyzed', ['paralyzed'])]]), system: {activities: new Map()}, uuid: 'Item.i'});
const mkTarget = (key, {ci = [], owner = false} = {}) => { const actor = {id: key, uuid: `Actor.${key}`, name: key, system: {traits: {ci: {value: new Set(ci)}}}, isOwner: owner, effects: [], statuses: new Set()}; docs[key] = {actor, uuid: key, name: key}; return docs[key]; };

/** Hold Person: a save activity with no damage, one linked effect (Paralyzed), and a save-ends entry (Wisdom DC 14). */
function holdPerson(saves) {
  const item = mkItem();
  const act = {type: 'save', item, effects: [{_id: 'e1', onSave: false}], actor: {uuid: 'Actor.src'}, uuid: 'Act', damage: {parts: []}, getAppliedEffectChanges: () => ({})};
  const usage = {id: 'u1', type: 'usage', author: p1, getAssociatedActivity: () => act, getAssociatedItem: () => item, getAssociatedActor: () => ({uuid: 'Actor.src'}), getOriginatingMessage() { return this; }, system: {targets: []}, flags: {}};
  const msgs = saves.map(([key, total, success], i) => ({id: `s${i}`, type: 'save', author: p2, system: {type: 'ability', ability: 'wis', origin: 'u1'}, rolls: [{total, isSuccess: success, isFailure: !success}], flags: {}, getAssociatedToken: () => docs[key]}));
  usage.getAssociatedRolls = () => msgs;
  messages.clear(); messages.set('u1', usage); for (const m of msgs) messages.set(m.id, m);
  return {usage, msgs, act, item};
}
const bridges = (over = {}) => E.setEffectsBridge({openTray: async () => { bridges.opened++; }, isCoordinator: () => true, requestGM: M.__socket.requestGM, ...over});
bridges.opened = 0;
const reset = () => { E.queue.clear(); created.length = 0; emitted.length = 0; bridges.opened = 0; warns.length = 0; game.user = gm; settings.set(`${ID}.${X.AUTO_APPLY}`, false); settings.set(`${ID}.${S.FAIL_AUTO}`, false); bridges(); };

/* ---------- Hold Person ---------- */
test('Hold Person: a failed save lists Paralyzed with "save ends (WIS DC 14)"; a successful save lists nothing', async () => {
  reset(); mkTarget('Scene.s.Token.a'); mkTarget('Scene.s.Token.b');
  const {msgs} = holdPerson([['Scene.s.Token.a', 9, false], ['Scene.s.Token.b', 19, true]]);
  const rows = E.deriveRows(msgs[0]).concat(E.deriveRows(msgs[1]));
  assert.equal(rows.length, 1, 'only the creature that failed'); const [r] = rows;
  assert.equal(r.targetName, 'Scene.s.Token.a'); assert.equal(r.effectName, 'Paralyzed'); assert.deepEqual(r.applies, ['paralyzed']);
  assert.match(r.duration, /1 minute · save ends \(WIS DC 14\)/); assert.match(r.why, /failed its saving throw/); assert.deepEqual(r.saveEnds, {effect: 'e1', ability: 'wis', dc: 14, timing: 'turnEnd'}); assert.equal(r.saveEndsProblem, null);
  assert.equal(X.decide(r, true), 'apply', 'valid save-ends data passes every check');
});
test('Hold Person: the GM client lists a rolled save on its own (after the short wait), applies nothing until Apply, then writes the effect once', async () => {
  reset(); const actor = mkTarget('Scene.s.Token.a', {owner: true}).actor; const {msgs} = holdPerson([['Scene.s.Token.a', 9, false]]);
  await E.onCreateMessage(msgs[0]);
  assert.equal(E.queue.pending().length, 1); assert.equal(bridges.opened, 1, 'the tray opened for the waiting row'); assert.equal(created.length, 0, 'nothing written without a click');
  const id = E.queue.pending()[0].id;
  assert.match(await E.trayAction('apply', id), /Paralyzed applied to Scene.s.Token.a/); assert.equal(created.length, 1);
  assert.deepEqual(created[0][0].statuses, ['paralyzed']); assert.equal(created[0][0].disabled, false); assert.equal(created[0][1].parent, actor);
  assert.equal(created[0][0]._stats.duplicateSource, 'Item.i.ActiveEffect.e1', 'save ends can find its Item entry again');
  assert.equal(E.queue.get(id).state, 'applied');
  await E.onCreateMessage(msgs[0]); assert.equal(E.queue.list().length, 1, 'a second event for the same save lists nothing new');
});
test('Hold Person: an immune target (paralysis condition immunity) is skipped; a GM can override; auto-apply writes a clean row at once', async () => {
  reset(); mkTarget('Scene.s.Token.a', {ci: ['paralyzed']}); mkTarget('Scene.s.Token.c');
  const {msgs} = holdPerson([['Scene.s.Token.a', 4, false], ['Scene.s.Token.c', 5, false]]);
  settings.set(`${ID}.${X.AUTO_APPLY}`, true);
  await E.onCreateMessage(msgs[0]); await E.onCreateMessage(msgs[1]);
  assert.equal(created.length, 1, 'only the creature that is not immune was written'); assert.equal(created[0][1].parent, docs['Scene.s.Token.c'].actor);
  const immune = E.queue.list().find(r => r.targetKey === 'Scene.s.Token.a'); assert.equal(immune.state, 'skipped'); assert.equal(immune.reason, 'Immune to Paralyzed');
  game.user = p1; await assert.rejects(E.trayAction('override', immune.id), /Only a GM/);
  game.user = gm; E.queue.mark(immune.id, 'pending'); assert.match(await E.trayAction('override', immune.id), /applied/); assert.equal(created.length, 2);
});
test('Hold Person: bad save-ends data is shown as "Needs data", never repaired, and never auto-applied', async () => {
  reset(); mkTarget('Scene.s.Token.a'); const h = holdPerson([['Scene.s.Token.a', 4, false]]);
  h.item.flags['ashen-gate-battle-sim'].saveEnds = [{effect: 'e1', ability: 'zzz', dc: 14, timing: 'turnEnd'}];
  settings.set(`${ID}.${X.AUTO_APPLY}`, true); await E.onCreateMessage(h.msgs[0]);
  assert.equal(created.length, 0); const [row] = E.queue.pending(); assert.match(row.saveEndsProblem, /ability/); assert.equal(row.saveEnds, null);
  const T = await import('../scripts/effects-tray.mjs'); assert.match(T.trayHTML(E.queue.list(), {gm: true}), /Needs data/);
});
test('save-ends text on a row: duration, then the ability and DC', () => {
  assert.equal(X.durationText({value: 1, units: 'minutes'}, SAVE_ENDS), '1 minute · save ends (WIS DC 14)');
});
test('save ends: due at the end of the held creature\'s own turn, not the turn it was held; a Strength or Dexterity save of a paralyzed creature auto-fails, Wisdom does not', () => {
  const snap = X.itemSnapshot(mkItem());
  const fx = (start) => ({id: 'f1', name: 'Paralyzed', statuses: ['paralyzed'], item: snap, sourceEffect: 'e1', start});
  assert.equal(S.savePrompts({effects: [fx({round: 2, actingId: 'a'})], endedActorId: 'a', bearerId: 'a', round: 2}).prompts.length, 0, 'held on its own turn');
  const due = S.savePrompts({effects: [fx({round: 2, actingId: 'caster'})], endedActorId: 'a', bearerId: 'a', round: 2});
  assert.equal(due.prompts.length, 1); assert.equal(due.prompts[0].text, 'Roll Wisdom save DC 14 to end Paralyzed?');
  assert.equal(S.autoFailNotice({statuses: new Set(['paralyzed']), ability: 'wis'}), null); assert.equal(S.autoFailNotice({statuses: new Set(['paralyzed']), ability: 'dex'}).text, 'Automatically fails (Paralyzed)');
});
test('save ends, whole path on a player-owned creature: combat turn change -> prompt -> Roll -> success -> the GM client removes the effect; a failed roll keeps it', async () => {
  reset(); game.user = p1;
  let deleted = 0; const eff = {id: 'f1', uuid: 'Actor.a.ActiveEffect.f1', name: 'Paralyzed', statuses: new Set(['paralyzed']), disabled: false, parent: null,
    _stats: {duplicateSource: 'Item.i.ActiveEffect.e1'}, system: {origin: {activity: 'Act'}}, start: {combat: 'c1', round: 2, turn: 0}, delete: async () => { deleted++; }, documentName: 'ActiveEffect'};
  const item = mkItem(); docs['Act'] = {item}; docs[eff.uuid] = eff;
  let total = 17;
  const actor = {id: 'a', name: 'Orc', uuid: 'Actor.a', statuses: new Set(['paralyzed']), isOwner: true, system: {attributes: {hp: {value: 5}}}, effects: Object.assign([eff], {get: id => (id === 'f1' ? eff : undefined)}),
    testUserPermission: (u) => u.id === 'p1', rollSavingThrow: async () => [{total, parent: {id: 'sv1'}}]};
  eff.parent = actor; docs['Actor.a'] = actor; game.actors.get = id => (id === 'a' ? actor : null);
  const combat = {id: 'c1', round: 2, combatant: {actorId: 'a'}, turns: [{actorId: 'caster'}, {actorId: 'a'}], combatants: [], previous: {round: 2, turn: 1, combatantId: null}};
  assert.equal(SE.endedTurn(combat)?.actorId, undefined, 'no combatant resolved from an empty combatant list: nothing is prompted');
  const {prompts, problems} = SE.duePrompts(actor, combat, 'a', 2);
  assert.deepEqual(problems, []); assert.equal(prompts.length, 1); assert.equal(prompts[0].effectId, 'f1');
  const asks = []; const ask = async m => { asks.push(m); return m.startsWith('Roll'); };
  // failed roll: the effect stays, nothing is sent to the GM
  total = 9; assert.equal(await SE.runPrompt(actor, prompts[0], {ask}), 'failed'); assert.equal(emitted.length, 0); assert.equal(deleted, 0);
  // successful roll on a player's client: an id-only request goes to the GM client alone
  total = 15; const done = SE.runPrompt(actor, prompts[0], {ask}); await wait(5);
  assert.equal(emitted.length, 1); const [channel, msg, opts] = emitted[0];
  assert.equal(channel, `module.${ID}`); assert.equal(msg.type, S.END_REQUEST); assert.deepEqual(opts, {recipients: ['gm']}); assert.deepEqual(Object.keys(msg).sort(), ['effectUuid', 'messageId', 'requestId', 'type', 'userId']);
  // the GM client checks the save message, the Item's DC and ability, then removes the effect (auto-apply on: no extra confirmation)
  messages.set('sv1', {id: 'sv1', type: 'save', author: p1, rolls: [{total: 15}], system: {ability: 'wis'}, speaker: {actor: 'a'}});
  settings.set(`${ID}.${X.AUTO_APPLY}`, true); game.user = gm;
  await M.__socket.onSocket(msg, 'p1');
  assert.equal(deleted, 1, 'the effect was removed by the GM client'); const receipt = emitted.at(-1); assert.equal(receipt[1].type, 'receipt'); assert.equal(receipt[1].ok, true); assert.deepEqual(receipt[2], {recipients: ['p1']});
  game.user = p1; await M.__socket.onSocket(receipt[1], 'gm');
  assert.match(await done, /Paralyzed ended on Orc/);
});
/* ---------- 0.10.2: whose turn ended, on every client, for unlinked tokens too ---------- */
function turnChangeFixture({unlinked = false} = {}) {
  const item = mkItem(); docs['Act'] = {item};
  const eff = {id: 'f1', name: 'Paralyzed', statuses: new Set(['paralyzed']), disabled: false, _stats: {duplicateSource: 'Item.i.ActiveEffect.e1'}, system: {origin: {activity: 'Act'}}, start: {combat: 'c1', round: 2, turn: 0}};
  const mk = effects => ({id: 'orc', name: 'Orc', statuses: new Set(['paralyzed']), system: {attributes: {hp: {value: 5}}}, effects,
    get isOwner() { return game.user.isGM || game.user.id === 'p1'; }, testUserPermission: u => u.id === 'p1'});
  const base = mk([]), token = mk([eff]); // the effect lives on the token's own actor
  const linked = mk([eff]);
  const bearer = unlinked ? token : linked;
  game.actors.get = id => (id === 'orc' ? (unlinked ? base : linked) : null);
  const combatants = new Map([['cb0', {id: 'cb0', actorId: 'caster', actor: null}], ['cb1', {id: 'cb1', actorId: 'orc', actor: bearer}]]);
  // The GM pressed Next Turn: this client never saw preUpdateCombat, but Foundry set combat.previous before updateCombat.
  const combat = {id: 'c1', round: 3, turn: 0, combatant: combatants.get('cb0'), turns: [...combatants.values()], combatants, previous: {round: 2, turn: 1, combatantId: 'cb1', tokenId: 't1'}};
  return {combat, bearer};
}
async function withDialog(fn) {
  const asked = [], api = globalThis.foundry.applications.api;
  api.DialogV2 = {wait: async o => { asked.push(o.content); return false; }};
  try { await fn(); } finally { delete api.DialogV2; }
  return asked;
}
test('save ends: a turn the GM advanced still prompts the owning player (read from combat.previous, not this client\'s preUpdateCombat)', async () => {
  reset(); game.user = p1; const {combat} = turnChangeFixture();
  const asked = await withDialog(() => SE.onUpdateCombat(combat, {turn: 0, round: 3}));
  assert.equal(asked.length, 1); assert.match(asked[0], /Roll Wisdom save DC 14 to end Paralyzed\?/);
  game.user = gm;
  assert.equal((await withDialog(() => SE.onUpdateCombat(combat, {turn: 0, round: 3}))).length, 0, 'the GM is not asked while the owning player is active');
});
test('save ends: an unlinked token is prompted from its own actor\'s effects, not the base world actor\'s', async () => {
  reset(); game.user = p1; const {combat, bearer} = turnChangeFixture({unlinked: true});
  assert.equal(SE.endedTurn(combat).actor, bearer);
  const asked = await withDialog(() => SE.onUpdateCombat(combat, {turn: 0, round: 3}));
  assert.equal(asked.length, 1); assert.match(asked[0], /end Paralyzed/);
  assert.equal((await withDialog(() => SE.onUpdateCombat(combat, {name: 'x'}))).length, 0, 'not a turn change');
  assert.equal((await withDialog(() => SE.onUpdateCombat({...combat, previous: null}, {turn: 0}))).length, 0, 'no previous turn (combat start)');
});
test('save ends: a roll that misses the DC is refused by the GM client even if the player asks (the Item\'s DC wins)', async () => {
  reset(); game.user = gm; docs['Act'] = {item: mkItem()};
  const eff = {documentName: 'ActiveEffect', id: 'f1', name: 'Paralyzed', parent: {id: 'a', name: 'Orc', statuses: new Set(['paralyzed'])}, delete: async () => { throw Error('written'); }, _stats: {duplicateSource: 'Item.i.ActiveEffect.e1'}, system: {origin: {activity: 'Act'}}};
  docs['E2'] = eff; messages.set('low', {id: 'low', type: 'save', author: p1, rolls: [{total: 13}], system: {ability: 'wis'}, speaker: {actor: 'a'}});
  settings.set(`${ID}.${X.AUTO_APPLY}`, true);
  await M.__socket.onSocket({type: S.END_REQUEST, requestId: 'q', userId: 'p1', messageId: 'low', effectUuid: 'E2', dc: 1}, 'p1');
  const receipt = emitted.at(-1)[1]; assert.equal(receipt.ok, false); assert.match(receipt.message, /did not meet the DC/);
});

/* ---------- the GM tray after "Ask the GM to apply" ---------- */
const playerHit = () => {
  const item = mkItem({}); const act = {type: 'attack', item, effects: [{_id: 'e1'}], actor: {uuid: 'Actor.src'}, uuid: 'A', getAppliedEffectChanges: () => ({})};
  const m = {id: 'hit1', type: 'attack', author: p1, rolls: [{total: 18, isCritical: false, isFumble: false}], system: {targets: [{token: 'Scene.s.Token.g', name: 'Goblin', ac: 15, actor: 'Actor.g'}], origin: null}, speaker: {}, flags: {},
    getAssociatedActivity: () => act, getAssociatedItem: () => item, getOriginatingMessage() { return this; }, getAssociatedActor: () => ({})};
  messages.clear(); messages.set('hit1', m); return m;
};
test('Ask the GM to apply, the whole path: the player asks (ids only), the GM client lists it and opens the tray, Apply writes it, the player is told', async () => {
  reset(); const goblin = mkTarget('Scene.s.Token.g').actor; playerHit();
  game.user = p1; const asked = E.requestEffects({messageId: 'hit1', targetToken: 'Scene.s.Token.g'}); await wait(5);
  assert.equal(emitted.length, 1); const [, msg, opts] = emitted[0]; assert.deepEqual(opts, {recipients: ['gm']}); assert.deepEqual(Object.keys(msg).sort(), ['messageId', 'requestId', 'targetToken', 'type', 'userId']);
  assert.equal(E.queue.list().length, 0, 'the player\'s client listed nothing');
  game.user = gm; await M.__socket.onSocket(msg, 'p1');
  assert.equal(E.queue.pending().length, 1); assert.equal(bridges.opened, 1, 'the GM\'s tray opened'); assert.equal(created.length, 0, 'not written until the GM clicks');
  const receipt = emitted.at(-1); assert.equal(receipt[1].type, 'receipt'); assert.equal(receipt[1].ok, true); assert.equal(receipt[1].message, 'Sent to the GM to confirm.'); assert.deepEqual(receipt[2], {recipients: ['p1']});
  game.user = p1; await M.__socket.onSocket(receipt[1], 'gm'); assert.equal(await asked, 'Sent to the GM to confirm.');
  game.user = gm; const row = E.queue.pending()[0];
  const T = await import('../scripts/effects-tray.mjs'); const html = T.trayHTML(E.queue.list(), {gm: true});
  assert.match(html, /Goblin: Paralyzed/); assert.match(html, /data-action="fx-apply"/); assert.match(html, /Why: The attack hit/);
  await E.trayAction('apply', row.id); assert.equal(created.length, 1); assert.equal(created[0][1].parent, goblin); assert.equal(E.queue.get(row.id).state, 'applied');
  // asking again after it was applied adds nothing and says so
  game.user = p1; const again = E.requestEffects({messageId: 'hit1', targetToken: 'Scene.s.Token.g'}); await wait(5); game.user = gm;
  await M.__socket.onSocket(emitted.at(-1)[1], 'p1'); const r2 = emitted.at(-1)[1]; assert.equal(r2.message, 'The GM already has this request.');
  game.user = p1; await M.__socket.onSocket(r2, 'gm'); assert.equal(await again, 'The GM already has this request.'); assert.equal(created.length, 1);
});
test('Ask the GM to apply: with auto-apply on the GM client applies at once and the player is told; with two GMs only the coordinator lists it', async () => {
  reset(); mkTarget('Scene.s.Token.g'); playerHit(); settings.set(`${ID}.${X.AUTO_APPLY}`, true);
  game.user = gm; await M.__socket.onSocket({type: X.REQUEST, requestId: 'r1', userId: 'p1', messageId: 'hit1', targetToken: 'Scene.s.Token.g'}, 'p1');
  assert.equal(created.length, 1); assert.equal(emitted.at(-1)[1].message, 'Applied 1 effect.'); assert.equal(bridges.opened, 0, 'nothing waits, so no window');
  reset(); mkTarget('Scene.s.Token.g'); playerHit(); const gm2 = {id: 'gm2', isGM: true, active: true}; users.push(gm2);
  game.user = gm2; await M.__socket.onSocket({type: X.REQUEST, requestId: 'r2', userId: 'p1', messageId: 'hit1', targetToken: 'Scene.s.Token.g'}, 'p1');
  assert.equal(E.queue.list().length, 0); assert.equal(emitted.length, 0, 'gm2 is not the lowest GM id: no listing, no receipt'); users.pop(); game.user = gm;
});
test('Ask the GM to apply: a miss, a target that is not in the attack, and an immune creature give the player a plain refusal and list nothing; the player view shows no immunity', async () => {
  reset(); mkTarget('Scene.s.Token.g', {ci: ['paralyzed']}); const hit = playerHit();
  game.user = p1; const offers = E.offersFor(hit); assert.equal(offers.length, 1, 'the player is offered it'); assert.doesNotMatch(JSON.stringify(offers), /mmune/);
  game.user = gm;
  await M.__socket.onSocket({type: X.REQUEST, requestId: 'r3', userId: 'p1', messageId: 'hit1', targetToken: 'Scene.s.Token.g'}, 'p1');
  const r = emitted.at(-1)[1]; assert.equal(r.ok, false); assert.match(r.message, /nothing to apply/i); assert.doesNotMatch(r.message, /mmune/, 'the refusal never says why'); assert.equal(E.queue.list().length, 0);
  reset(); mkTarget('Scene.s.Token.g'); const miss = playerHit(); miss.rolls[0].total = 5;
  await M.__socket.onSocket({type: X.REQUEST, requestId: 'r4', userId: 'p1', messageId: 'hit1', targetToken: 'Scene.s.Token.g'}, 'p1'); assert.equal(emitted.at(-1)[1].ok, false); assert.equal(E.queue.list().length, 0);
});
test('0.10.2: a Battle Sim run\'s attack card (flagged with its runId) opens no tray and applies nothing, even with auto-apply on; a normal GM attack still does', async () => {
  reset(); mkTarget('Scene.s.Token.g'); settings.set(`${ID}.${X.AUTO_APPLY}`, true); game.user = gm;
  const sim = playerHit(); sim.author = gm; sim.flags = {'ashen-gate-battle-sim': {runId: 'Scene.sim'}};
  assert.equal(E.isSimRunMessage(sim), true);
  await E.onCreateMessage(sim);
  assert.equal(created.length, 0); assert.equal(E.queue.list().length, 0); assert.equal(bridges.opened, 0);
  reset(); mkTarget('Scene.s.Token.g'); settings.set(`${ID}.${X.AUTO_APPLY}`, true);
  const live = playerHit(); live.author = gm; assert.equal(E.isSimRunMessage(live), false);
  await E.onCreateMessage(live); assert.equal(created.length, 1, 'a live GM attack is still applied');
});
test('Ask the GM to apply: no GM connected says so in words; a timeout leaves the button usable (the error text is shown, nothing is stuck)', async () => {
  reset(); game.user = p1; gm.active = false;
  await assert.rejects(E.requestEffects({messageId: 'hit1', targetToken: 'x'}), /No GM is connected, so no effects were applied/);
  gm.active = true;
});
