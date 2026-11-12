// 0.7.0 The GM's turn line (useHint, targeting with the healer rule, spellPrefs). Synthetic [TEST] creatures; mocked Foundry (combat, tokens, settings, chat):
// proves the lines, who gets the card and what the button does, not the live chat log or a real recharge roll.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ID, VERSION, escapeHTML} from '../scripts/constants.mjs';
import * as C from '../scripts/turn-line-core.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const NS = 'ashen-gate-battle-sim';
const handlers = {once: new Map(), on: new Map()};
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: class { async render() { return this; } async close() {} }}}};
const gm = {id: 'gm', name: 'Robb', isGM: true, active: true}, gm2 = {id: 'gm2', name: 'Co-GM', isGM: true, active: true}, p1 = {id: 'p1', name: 'Pat', isGM: false, active: true};
const settings = new Map(); const created = []; const targeted = [];
const users = [gm, gm2, p1]; users.get = id => users.find(u => u.id === id);
globalThis.game = {user: gm, users, settings: {register: (n, k, o) => settings.set(`${n}.${k}`, {value: o.default}), registerMenu() {}, get: (n, k) => settings.get(`${n}.${k}`)?.value, set: async (n, k, v) => { settings.set(`${n}.${k}`, {value: v}); }},
  modules: new Map([[ID, {id: ID, api: {}, active: true}]]), messages: new Map(), socket: {emit() {}, on() {}}, actors: Object.assign([], {get: () => null}), i18n: {localize: k => k}};
globalThis.ui = {notifications: {info() {}, error() {}, warn() {}}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => { handlers.on.set(k, fn); return 1; }, off() {}};
globalThis.CONFIG = {DND5E: {}, statusEffects: []};
globalThis.CONST = {GRID_TYPES: {SQUARE: 1}};
globalThis.ChatMessage = {create: async d => { created.push(d); return d; }};
const tokenObjs = new Map();
globalThis.canvas = {grid: {size: 100, type: 1}, scene: {grid: {distance: 5, units: 'ft'}}, tokens: {get: id => tokenObjs.get(id)}};
await import('../scripts/main.mjs');
const T = await import('../scripts/turn-line.mjs');
handlers.once.get('init')(); handlers.once.get('ready')();
const reset = () => { T.resetTurnLinesForTests(); created.length = 0; targeted.length = 0; game.user = gm; settings.set(`${ID}.${C.TURN_LINES}`, {value: true}); settings.set('dnd5e.autoRecharge', {value: 'npc'}); };

const boom = () => { throw new Error('Flag scope is not valid or not currently active'); };
const charged = (name, hint, uses = {max: 1, value: 1, recovery: [{period: 'recharge', formula: '5'}]}, extra = {}) => ({name, type: 'feat', flags: {[NS]: {useHint: hint}}, system: {uses}, getFlag: boom, ...extra});
const cand = (id, over = {}) => ({id, name: id, distFt: 10, hp: 20, maxHp: 20, ac: 15, concentrating: false, classes: ['fighter'], restrained: false, ...over});

// ---------- the lines ----------
test('useHint lines: ready with the hold text, uncharged, recharge not rolled when Auto recharge is off, spend, hold by round and HP', () => {
  const line = (item, o = {}) => C.hintLines({items: [item], ...o}).map(l => l.text);
  assert.deepEqual(line(charged('Choking Cloud', {priority: 'save', minTargets: 2, note: 'Hold for a cluster'})), ['Choking Cloud: ready, Hold for a cluster']);
  assert.deepEqual(line(charged('Choking Cloud', {priority: 'save', minTargets: 2})), ['Choking Cloud: ready, hold until 2+ targets']);
  assert.deepEqual(line(charged('Terrifying Roar', {priority: 'spend'})), ['Terrifying Roar: ready, use when available']);
  assert.deepEqual(line(charged('Choking Cloud', {priority: 'save'}, {max: 1, value: 0, recovery: [{period: 'recharge', formula: '5'}]})), ['Choking Cloud: uncharged (Recharge 5–6)']);
  assert.deepEqual(line(charged('Choking Cloud', {priority: 'save'}, {max: 1, value: 0, recovery: [{period: 'recharge', formula: '5'}]}), {autoRecharge: false}), ["Choking Cloud: Recharge 5–6 not rolled (dnd5e's Auto recharge is off; roll it from the sheet)"]);
  assert.deepEqual(line(charged('Breath', {priority: 'spend'}, {max: 1, value: 0, recovery: [{period: 'recharge', formula: '6'}]})), ['Breath: uncharged (Recharge 6)']);
  assert.deepEqual(line(charged('Call the Congregation', {priority: 'save', roundAtLeast: 2, hpBelowPct: 75}, {max: 3, value: 2, recovery: [{period: 'day', formula: ''}]}), {round: 1}), ['Call the Congregation: ready (2 of 3 left), waiting for round 2 (it is round 1)']);
  assert.deepEqual(line(charged('Call the Congregation', {priority: 'save', hpBelowPct: 75}, {max: 1, value: 1}), {hpPct: 100}), ['Call the Congregation: ready, waiting until its HP is at or below 75% (it is at 100%)']);
  // an Item with no flag, an invalid flag, or a hint with no limited uses gives no hint line
  assert.deepEqual(C.hintLines({items: [{name: 'Bite', system: {}}, charged('Bad', {priority: 'maybe'}), charged('No uses', {priority: 'spend'}, {})]}), []);
});
test('targeting line: the healer rule suggests the cleric; no candidate says so; an invalid order is not used', () => {
  const actor = {name: 'Hunter', flags: {[NS]: {targeting: {order: [{by: 'class', any: ['cleric', 'druid']}, {by: 'nearest'}]}}}};
  const group = [cand('Tobin', {distFt: 5}), cand('Mira', {distFt: 25, classes: ['cleric']})];
  const l = C.targetLine({actor, candidates: group});
  assert.equal(l.text, 'Prefers cleric or druid, then nearest. Suggests: Mira (cleric or druid).'); assert.equal(l.tokenId, 'Mira');
  assert.equal(C.targetLine({actor, candidates: [group[0]]}).text, 'Prefers cleric or druid, then nearest. Suggests: Tobin (nearest).');
  assert.deepEqual(C.targetLine({actor, candidates: []}), {kind: 'target', text: 'Prefers cleric or druid, then nearest. No legal target in view.', tokenId: null});
  assert.equal(C.targetLine({actor: {flags: {[NS]: {targeting: {order: [{by: 'class', any: ['healer']}, {by: 'nearest'}]}}}}, candidates: group}), null);
  assert.equal(C.targetLine({actor: {flags: {}}, candidates: group}), null);
  // sticky keeps the GM's last Target it while it is legal
  const sticky = {flags: {[NS]: {targeting: {order: [{by: 'nearest'}], sticky: true}}}};
  assert.equal(C.targetLine({actor: sticky, candidates: group, previousId: 'Mira'}).tokenId, 'Mira');
});
test('spell line: opener, what is preferred now with uses left, what is avoided, concentration; only on a valid Spellcasting feat', () => {
  const spell = (name, uses) => ({name, type: 'spell', system: uses ? {uses} : {}});
  const feat = prefs => ({name: 'Spellcasting', type: 'feat', flags: {[NS]: {spellPrefs: prefs}}, getFlag: boom});
  const items = prefs => [feat(prefs), spell('Hold Person', {max: 3, value: 3}), spell('Ray of Enfeeblement'), spell('Zone of Truth'), spell('Vampiric Touch', {max: 1, value: 0})];
  const p = {opener: 'control', prefer: [{spell: 'Hold Person', when: 'opener'}, {spell: 'Ray of Enfeeblement', when: 'anytime'}, {spell: 'Vampiric Touch', when: 'anytime'}], avoid: ['Zone of Truth']};
  assert.equal(C.spellLine({items: items(p), round: 1}).text, 'Open with control; prefers Hold Person (3 of 3 left), Ray of Enfeeblement, Vampiric Touch (none left); avoids Zone of Truth.');
  assert.equal(C.spellLine({items: items(p), round: 2, concentrating: true}).text, 'Prefers Ray of Enfeeblement, Vampiric Touch (none left); avoids Zone of Truth; is concentrating and will not start another concentration spell.');
  assert.equal(C.spellLine({items: items({...p, keepConcentration: false}), round: 2, concentrating: true}).text.includes('concentrating'), false);
  assert.equal(C.spellLine({items: items({prefer: [{spell: 'Fireball', when: 'anytime'}]})}), null, 'a spell the caster does not have: invalid, not used');
  assert.equal(C.spellLine({items: [spell('Hold Person')]}), null);
});
test('buildTurnLines: nothing for a creature without data; invalid data is listed as Ignored and never used', () => {
  assert.deepEqual(C.buildTurnLines({actor: {name: 'Goblin', flags: {}}, items: [{name: 'Scimitar', system: {}}]}), []);
  assert.equal(C.turnCardHTML({name: 'Goblin', lines: []}, escapeHTML), '');
  const lines = C.buildTurnLines({actor: {name: 'Hunter', flags: {[NS]: {targeting: {order: []}}}}, items: [charged('Cloud', {priority: 'spend', minTargets: 3}), {name: 'Spellcasting', flags: {[NS]: {spellPrefs: {opener: 'heal'}}}}]});
  assert.deepEqual(lines.map(l => l.kind), ['problem', 'problem', 'problem']);
  assert.match(lines[0].text, /^Ignored: targeting\.order must be a list of 1 to 4 selectors/);
  assert.match(lines[1].text, /^Ignored on Cloud: useHint with priority "spend" cannot have conditions/);
  assert.match(lines[2].text, /^Ignored on Spellcasting: spellPrefs\.opener must be one of/);
});
test('card: names and lines are escaped; only a target line with a token gets a Target it button naming the token id', () => {
  const html = C.turnCardHTML({name: '<b>Bad</b>', lines: [{kind: 'hint', text: 'x <img src=1>'}, {kind: 'target', text: 'Suggests: A', tokenId: 'tok"1'}, {kind: 'target', text: 'none', tokenId: null}]}, escapeHTML);
  assert.doesNotMatch(html, /<b>|<img/); assert.match(html, /&lt;b&gt;Bad/);
  assert.equal((html.match(/data-agcr-target/g) ?? []).length, 1); assert.match(html, /data-agcr-target="tok&quot;1"/);
});

// ---------- the Foundry half ----------
const tokenDoc = (id, x, over = {}) => ({id, name: id, x, y: 0, width: 1, height: 1, disposition: 1, hidden: false, ...over});
const actorOf = (over = {}) => ({type: 'npc', hasPlayerOwner: false, statuses: new Set(), system: {attributes: {hp: {value: 30, max: 30}, ac: {value: 14}}}, classes: {}, items: [], flags: {}, ...over});
function mkCombat({npcActor, extra = [], round = 1, turn = 0} = {}) {
  const npc = {id: 'cn', tokenId: 'tn', name: 'Ashen Hunter', isDefeated: false, token: tokenDoc('tn', 0, {disposition: -1}), actor: npcActor};
  const pcs = [
    {id: 'c1', name: 'Tobin', isDefeated: false, token: tokenDoc('t1', 200, {name: 'Tobin'}), actor: actorOf({type: 'character', classes: {fighter: {}}, system: {attributes: {hp: {value: 20, max: 20}, ac: {value: 17}}}})},
    {id: 'c2', name: 'Mira', isDefeated: false, token: tokenDoc('t2', 500, {name: 'Mira'}), actor: actorOf({type: 'character', classes: {cleric: {}}, system: {attributes: {hp: {value: 18, max: 18}, ac: {value: 16}}}})},
    {id: 'c3', name: 'Hidden', isDefeated: false, token: tokenDoc('t3', 100, {hidden: true}), actor: actorOf({type: 'character', classes: {cleric: {}}})},
    {id: 'c4', name: 'Fallen', isDefeated: true, token: tokenDoc('t4', 100), actor: actorOf({type: 'character'})},
    {id: 'c5', name: 'Ally', isDefeated: false, token: tokenDoc('t5', 100, {disposition: -1}), actor: actorOf()}, ...extra
  ];
  const combatants = [npc, ...pcs];
  return {id: 'k1', started: true, round, turn, combatant: npc, combatants};
}
const hunterActor = () => actorOf({flags: {[NS]: {targeting: {order: [{by: 'class', any: ['cleric', 'druid']}, {by: 'nearest'}]}}}, getFlag: boom, items: [charged('Choking Cloud', {priority: 'save', roundAtLeast: 2})]});

test('the card: whispered to every GM with the hint, the healer suggestion, and the module flag; hidden, defeated and same-side creatures are never candidates', async () => {
  reset();
  const combat = mkCombat({npcActor: hunterActor()});
  assert.deepEqual(T.candidatesFor(combat, combat.combatant).map(c => c.id), ['t1', 't2']);
  assert.deepEqual(T.candidatesFor(combat, combat.combatant).map(c => c.distFt), [10, 25], 'edge to edge, in feet');
  const m = await T.postTurnLine(combat, {delay: 0});
  assert.deepEqual(m.whisper, ['gm', 'gm2']); assert.deepEqual(m.flags[ID].turnLine, {combat: 'k1', token: 'tn'});
  assert.match(m.content, /Choking Cloud: ready, waiting for round 2 \(it is round 1\)/);
  assert.match(m.content, /Prefers cleric or druid, then nearest\. Suggests: Mira \(cleric or druid\)\./);
  assert.match(m.content, /data-agcr-target="t2"/);
  assert.doesNotMatch(m.content, /Hidden|Fallen|Ally/);
  assert.equal(created.length, 1);
  assert.equal(await T.postTurnLine(combat, {delay: 0}), null, 'one card per turn');
});
test('the card: not for a player character, not for a creature with no data, not with the setting off, not on a player client, and gone if the turn moved on', async () => {
  reset();
  assert.equal(await T.postTurnLine(mkCombat({npcActor: actorOf({type: 'character', flags: hunterActor().flags})}), {delay: 0}), null);
  assert.equal(await T.postTurnLine(mkCombat({npcActor: actorOf({hasPlayerOwner: true, flags: hunterActor().flags})}), {delay: 0}), null);
  assert.equal(await T.postTurnLine(mkCombat({npcActor: actorOf()}), {delay: 0}), null, 'no combat data, no card');
  settings.set(`${ID}.${C.TURN_LINES}`, {value: false}); assert.equal(await T.postTurnLine(mkCombat({npcActor: hunterActor()}), {delay: 0}), null);
  reset(); game.user = p1; assert.equal(await T.postTurnLine(mkCombat({npcActor: hunterActor()}), {delay: 0}), null, 'a player client never posts');
  reset(); const c = mkCombat({npcActor: hunterActor()}); c.started = false; assert.equal(await T.postTurnLine(c, {delay: 0}), null);
  reset(); const moving = mkCombat({npcActor: hunterActor()}); const p = T.postTurnLine(moving, {delay: 20}); moving.combatant = moving.combatants[1]; assert.equal(await p, null, 'the turn moved on during the recharge wait');
  assert.equal(created.length, 0);
});
test('the card reads the item after the recharge wait, so a recharge dnd5e just rolled is shown', async () => {
  reset();
  const actor = actorOf({items: [charged('Choking Cloud', {priority: 'spend'}, {max: 1, value: 0, recovery: [{period: 'recharge', formula: '5'}]})]});
  const combat = mkCombat({npcActor: actor});
  const p = T.postTurnLine(combat, {delay: 30});
  actor.items[0].system.uses.value = 1; // dnd5e rolled a 6
  const m = await p;
  assert.match(m.content, /Choking Cloud: ready/); assert.doesNotMatch(m.content, /uncharged/);
  reset(); settings.set('dnd5e.autoRecharge', {value: 'no'});
  const m2 = await T.postTurnLine(mkCombat({npcActor: actorOf({items: [charged('Choking Cloud', {priority: 'spend'}, {max: 1, value: 0, recovery: [{period: 'recharge', formula: '5'}]})]})}), {delay: 0});
  assert.match(m2.content, /Recharge 5–6 not rolled/);
});
test('updateCombat: only a turn or round change on the coordinating GM client posts, through the real hook', async () => {
  reset();
  const hook = handlers.on.get('updateCombat'); assert.equal(typeof hook, 'function');
  const c = mkCombat({npcActor: hunterActor()});
  await T.onUpdateCombat(c, {name: 'x'}, {delay: 0}); assert.equal(created.length, 0, 'not a turn change');
  await T.onUpdateCombat(c, {turn: 0}, {isCoordinator: () => false, delay: 0}); assert.equal(created.length, 0, 'not the coordinator');
  await T.onUpdateCombat(c, {turn: 0}, {delay: 0}); assert.equal(created.length, 1);
  assert.equal(typeof handlers.on.get('renderChatMessageHTML'), 'function');
  assert.equal(game.settings.get(ID, C.TURN_LINES), true, 'the world setting defaults on');
});
test('Target it: sets the GM\'s own targets only, refuses a player, and remembers the pick for a sticky order', () => {
  reset();
  const tok = {name: 'Mira', setTarget: (on, opts) => targeted.push([on, opts])}; tokenObjs.set('t2', tok);
  assert.equal(T.targetIt('t2', {combatId: 'k1', fromTokenId: 'tn'}), 'Mira');
  assert.deepEqual(targeted, [[true, {releaseOthers: true, groupSelection: false}]]);
  assert.throws(() => T.targetIt('missing'), /not on this scene/);
  game.user = p1; assert.throws(() => T.targetIt('t2'), /Only a GM/);
  assert.equal(targeted.length, 1);
  // the button on a rendered card
  game.user = gm;
  const btn = {dataset: {agcrTarget: 't2'}, listeners: [], addEventListener(t, fn) { this.listeners.push(fn); }};
  const root = {querySelector() {}, querySelectorAll: sel => (sel === '[data-agcr-target]' ? [btn] : [])};
  T.bindTurnCard({flags: {[ID]: {turnLine: {combat: 'k1', token: 'tn'}}}}, root);
  btn.listeners[0](); assert.equal(targeted.length, 2);
  // sticky: the next card keeps that pick while it is legal
  const sticky = actorOf({flags: {[NS]: {targeting: {order: [{by: 'nearest'}], sticky: true}}}});
  return T.postTurnLine(mkCombat({npcActor: sticky}), {delay: 0}).then(m => assert.match(m.content, /Suggests: Mira \(keeps its previous target\)/));
});

// ---------- manifest, options, docs ----------
test('version 0.x, download agrees, the options window offers the GM switch, and the README documents the turn line', async () => {
  const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
  const manifest = JSON.parse(read('../module.json'));
  assert.equal(VERSION, MODULE_VERSION); assert.equal(manifest.version, VERSION); assert.match(manifest.version, /^0\./);
  assert.ok(manifest.download.endsWith(`/ashen-gate-combat-rolls-v${VERSION}/ashen-gate-combat-rolls.zip`));
  assert.match(read('../CHANGELOG.md'), new RegExp(String.raw`^## ${MODULE_VERSION_RE} `));
  assert.match(read('../scripts/options.mjs'), /GM turn line for NPCs/);
  const readme = read('../README.md');
  for (const k of ['useHint', 'targeting', 'spellPrefs', 'healer']) assert.match(readme, new RegExp(k));
  assert.doesNotMatch((read("../scripts/turn-line-core.mjs") + read("../scripts/turn-line.mjs")).replace(/never getFlag|not getFlag/g, ""), /getFlag/);
});

// ---------- 0.8.0: marked, lastAttacker and the opener spells ----------
const dmgMsg = (over = {}) => ({type: 'damage', timestamp: 2000, rolls: [{options: {type: 'slashing'}}], speaker: {token: 't2', actor: 'A2'}, system: {targets: [{token: 'tn', actor: 'AN', name: 'Ashen Hunter'}]}, ...over});
const me = {tokens: ['tn', 'Scene.S.Token.tn'], actors: ['AN', 'Actor.AN']};
test('lastAttackerOf: the newest damage message aimed at this creature in this combat names the speaker; healing, self, older, other-target and unknown give nothing', () => {
  const last = msgs => C.lastAttackerOf(msgs, {me, since: 1000});
  assert.deepEqual(last([dmgMsg({timestamp: 1500, speaker: {token: 't1'}}), dmgMsg()]), {token: 't2', actor: 'A2'}, 'the newest wins');
  assert.deepEqual(last([dmgMsg({system: {targets: [{token: 'Scene.S.Token.tn'}]}})]), {token: 't2', actor: 'A2'}, 'a token uuid or an actor id matches too');
  assert.deepEqual(last([dmgMsg({system: {targets: [{actor: 'AN'}]}})]), {token: 't2', actor: 'A2'});
  assert.equal(last([dmgMsg({timestamp: 500})]), null, 'before this combat');
  assert.equal(last([dmgMsg({system: {targets: [{token: 'other'}]}})]), null, 'aimed at someone else');
  assert.equal(last([dmgMsg({type: 'roll'}), dmgMsg({rolls: []})]), null, 'not a damage message / nothing rolled');
  assert.equal(last([dmgMsg({rolls: [{options: {type: 'healing'}}]}), dmgMsg({rolls: [{options: {types: ['temphp']}}]})]), null, 'healing is not damage');
  assert.equal(last([dmgMsg({speaker: {token: 'tn'}})]), null, 'its own damage is not an attacker');
  assert.deepEqual(last([dmgMsg({speaker: {token: 'tn'}, timestamp: 3000}), dmgMsg()]), {token: 't2', actor: 'A2'}, 'its own newer message is skipped, the one before counts');
  assert.equal(last([dmgMsg({speaker: {}})]), null, 'no speaker is not guessed');
  assert.equal(C.lastAttackerOf([dmgMsg()], {me, since: undefined}), null, 'no combat start known');
  assert.equal(C.lastAttackerOf([dmgMsg()], {me: {tokens: [], actors: []}, since: 1000}), null);
  assert.equal(last(undefined), null); assert.equal(last([null, 5, {}]), null);
});
test('candidates: marked (dnd5e concentration link) and lastAttacker (chat log) are answered, and the suggestion follows them', () => {
  reset();
  const lock = {id: 'AN', uuid: 'Actor.AN', items: [{id: 'hex', uuid: 'Actor.AN.Item.hex'}], effects: [{id: 'conc', uuid: 'Actor.AN.ActiveEffect.conc', statuses: new Set(['concentrating']), flags: {dnd5e: {item: {id: 'hex'}}}}],
    flags: {[NS]: {targeting: {order: [{by: 'marked'}, {by: 'lastAttacker'}, {by: 'nearest'}]}}}, getFlag: boom};
  const combat = mkCombat({npcActor: actorOf(lock)});
  combat._stats = {createdTime: 1000};
  const tobin = combat.combatants.find(c => c.id === 'c1'), mira = combat.combatants.find(c => c.id === 'c2');
  mira.actor.id = 'A2';
  game.messages = [dmgMsg()];
  let c = T.candidatesFor(combat, combat.combatant);
  assert.deepEqual(c.map(x => [x.id, x.marked, x.lastAttacker]), [['t1', false, false], ['t2', false, true]]);
  // Tobin carries Hex from the NPC's Item, depending on its concentration: marked wins over lastAttacker
  tobin.actor.effects = [{id: 'h1', uuid: 'Actor.T.ActiveEffect.h1', system: {origin: {activity: 'Actor.AN.Item.hex.Activity.a', effect: 'Actor.AN.ActiveEffect.conc'}}, flags: {dnd5e: {dependentOn: 'Actor.AN.ActiveEffect.conc'}}}];
  c = T.candidatesFor(combat, combat.combatant);
  assert.deepEqual(c.map(x => [x.id, x.marked]), [['t1', true], ['t2', false]]);
  const lines = C.buildTurnLines({actor: lock, items: [], candidates: c});
  assert.match(lines[0].text, /^Prefers marked, then last attacker, then nearest\. Suggests: Tobin \(marked\)\./);
  // with no log and nothing marked the selectors are skipped, never an error
  tobin.actor.effects = []; game.messages = []; combat._stats = {};
  assert.deepEqual(T.candidatesFor(combat, combat.combatant).map(x => [x.marked, x.lastAttacker]), [[false, false], [false, false]]);
  game.messages = undefined;
  assert.equal(T.candidatesFor(combat, combat.combatant).length, 2, 'a missing chat log never throws');
});
test('spell line: the opener names the caster\'s spells of that category (activity types), leaving out the avoided; none found says only the category', () => {
  const spell = (name, acts, effects = []) => ({name, type: 'spell', system: {level: 2, activities: new Map(acts.map((a, i) => [`a${i}`, a]))}, effects: new Map(effects.map(e => [e.id, e]))});
  const hold = spell('Hold Person', [{type: 'save', effects: [{_id: 'f1'}], damage: {parts: []}}], [{id: 'f1', statuses: new Set(['paralyzed'])}]);
  const bolt = spell('Fire Bolt', [{type: 'attack', damage: {parts: [{}]}}]), blast = spell('Burning Hands', [{type: 'save', effects: [], damage: {parts: [{}]}}]), bless = spell('Bless', [{type: 'utility', target: {affects: {type: 'ally'}}}]), zone = spell('Zone of Truth', [{type: 'save', effects: [{_id: 'f2'}]}], [{id: 'f2', statuses: new Set(['charmed'])}]);
  const feat = o => ({name: 'Spellcasting', flags: {[NS]: {spellPrefs: o}}});
  const text = (o, round = 1) => C.spellLine({items: [feat(o), hold, bolt, blast, bless, zone], round}).text;
  assert.equal(text({opener: 'control'}), 'Open with control (Hold Person, Zone of Truth).');
  assert.equal(text({opener: 'control', avoid: ['Zone of Truth']}), 'Open with control (Hold Person); avoids Zone of Truth.');
  assert.equal(text({opener: 'attack'}), 'Open with attack (Fire Bolt, Burning Hands).');
  assert.equal(text({opener: 'buff'}), 'Open with buff (Bless).');
  assert.equal(text({opener: 'summon'}), 'Open with summon.');
  assert.equal(C.spellLine({items: [feat({opener: 'control'}), hold], round: 2}), null, 'only the first round');
  assert.deepEqual(C.openerSpells([{name: 'Odd', system: {activities: 7}, effects: 3}, null], 'control'), []);
});
