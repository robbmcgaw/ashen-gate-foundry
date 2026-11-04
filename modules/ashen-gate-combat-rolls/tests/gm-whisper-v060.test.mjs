// 0.6.0 GM whisper for player rolls. Mocked Foundry (users, settings, socket, ChatMessage): proves the line, who gets it and what it never carries,
// not the live chat log.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ID} from '../scripts/constants.mjs';
import * as W from '../scripts/gm-whisper-core.mjs';

const handlers = {once: new Map(), on: new Map()};
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor() { this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }}}};
const gm = {id: 'gm', name: 'Robb', isGM: true, active: true}, gm2 = {id: 'gm2', name: 'Co-GM', isGM: true, active: true};
const p1 = {id: 'p1', name: 'Pat', isGM: false, active: true};
const settings = new Map(); const emitted = []; const created = [];
const users = [gm, gm2, p1]; users.get = id => users.find(u => u.id === id);
globalThis.game = {user: gm, users, settings: {register: (n, k, o) => settings.set(`${n}.${k}`, {value: o.default}), registerMenu() {}, get: (n, k) => settings.get(`${n}.${k}`)?.value, set: async (n, k, v) => { settings.set(`${n}.${k}`, {value: v}); }},
  modules: new Map([[ID, {id: ID, api: {}, active: true}]]), messages: new Map(), socket: {emit: (...a) => emitted.push(a), on() {}}, actors: Object.assign([], {get: () => null}), i18n: {localize: k => k}};
globalThis.ui = {notifications: {info() {}, error() {}}};
globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => { handlers.on.set(k, fn); return 1; }, off() {}};
globalThis.CONFIG = {DND5E: {}, statusEffects: []};
globalThis.ChatMessage = {create: async d => { created.push(d); return d; }};
const M = await import('../scripts/main.mjs');
const G = await import('../scripts/gm-whisper.mjs');
handlers.once.get('init')(); handlers.once.get('ready')();
const S = M.__socket;
const reset = () => { G.resetGmWhisperForTests(); created.length = 0; game.user = gm; settings.set(`${ID}.${W.GM_WHISPER}`, {value: true}); };
const wait = ms => new Promise(r => setTimeout(r, ms));

const hit = (extra = {}) => ({id: 'p1-a', ts: 1, kind: 'attack', item: {name: 'Longsword'}, actor: 'Aria', targets: [{name: 'Ash Goblin', hit: true}], attack: {outcome: 'hit', rolls: [{label: 'Roll', dice: [{v: 14, kept: true}], total: 19, kept: true}]}, ...extra});
const dmg = {kind: 'damage', total: 9, crit: false, parts: [{formula: '1d8 + 4', total: 9, type: 'slashing'}]};

test('line: attack and damage together read as one line; a miss, a crit, a natural 1 and several targets', () => {
  assert.equal(W.whisperPlan(hit({effect: dmg})).line, 'Aria: Longsword vs Ash Goblin: hit, 9 damage');
  assert.equal(W.whisperPlan(hit({targets: [{name: 'Ash Goblin', hit: false}], attack: {outcome: 'miss', rolls: hit().attack.rolls}})).line, 'Aria: Longsword vs Ash Goblin: miss');
  assert.equal(W.whisperPlan(hit({attack: {outcome: 'crit', rolls: hit().attack.rolls}, effect: {...dmg, total: 17, crit: true}})).line, 'Aria: Longsword vs Ash Goblin: critical hit, 17 damage (critical)');
  assert.equal(W.whisperPlan(hit({targets: [{name: 'Ash Goblin', hit: false}], attack: {outcome: 'fumble', rolls: hit().attack.rolls}})).line, 'Aria: Longsword vs Ash Goblin: miss (natural 1)');
  assert.equal(W.whisperPlan(hit({targets: [{name: 'Orc', hit: true}, {name: 'Imp', hit: false}], attack: {outcome: 'mixed', rolls: hit().attack.rolls}})).line, 'Aria: Longsword vs Orc: hit, Imp: miss');
  assert.equal(W.whisperPlan(hit({targets: [], attack: {outcome: 'unknown', rolls: hit().attack.rolls}})).line, 'Aria: Longsword: attack roll 19');
});
test('line: damage after an already whispered hit is a second, shorter line; a repeat posts nothing; a reroll says so; healing and save-spell damage', () => {
  const first = W.whisperPlan(hit());
  assert.equal(first.line, 'Aria: Longsword vs Ash Goblin: hit');
  assert.equal(W.whisperPlan(hit(), {posted: first.posted}).line, '', 'nothing new');
  const second = W.whisperPlan(hit({effect: dmg}), {posted: first.posted});
  assert.equal(second.line, 'Aria: Longsword vs Ash Goblin: 9 damage');
  const re = W.whisperPlan(hit({targets: [{name: 'Ash Goblin', hit: false}], attack: {outcome: 'miss', rolls: [{label: 'Roll', dice: [{v: 3, kept: true}], total: 8, kept: true}]}, effect: dmg}), {posted: first.posted});
  assert.match(re.line, /miss \(rerolled\)/);
  assert.equal(W.whisperPlan({id: 'h', ts: 1, kind: 'heal', item: {name: 'Cure Wounds'}, actor: 'Mira', targets: [{name: 'Aria', hit: null}], effect: {kind: 'healing', total: 7, parts: []}}).line, 'Mira: Cure Wounds on Aria: healed 7');
  assert.equal(W.whisperPlan({id: 's', ts: 1, kind: 'save', item: {name: 'Fireball'}, actor: 'Mira', targets: [{name: 'Orc', hit: null}, {name: 'Imp', hit: null}], effect: {kind: 'damage', total: 28, parts: []}}).line, 'Mira: Fireball vs Orc, Imp: 28 damage');
  assert.equal(W.whisperPlan({id: 'n', ts: 1, kind: 'save', item: {name: 'Fireball'}, effect: {kind: 'damage', total: 28, parts: []}}, {byName: 'Pat'}).line, 'Pat: Fireball: 28 damage', 'no actor and no targets');
});
test('line: a cast with nothing rolled, a bad entry and an AC smuggled into the entry give nothing, or nothing of the AC', () => {
  assert.equal(W.whisperPlan({id: 'c', ts: 1, kind: 'cast', item: {name: 'Silence'}, cast: {slot: '3rd Level'}}).line, '');
  assert.equal(W.whisperPlan(hit({attack: null})).line, ''); assert.equal(W.whisperPlan(null).line, ''); assert.equal(W.whisperPlan({}).line, '');
  const line = W.whisperPlan(hit({ac: 17, targets: [{name: 'Ash Goblin', hit: true, ac: 17, conditions: ['prone', 'hidden']}], gmNotes: 'secret', effect: dmg})).line;
  assert.doesNotMatch(line, /17\b(?! damage)|prone|hidden|secret/);
});
test('rate: one sender cannot post more than the burst in the window', () => {
  const t = []; let ok = 0; for (let i = 0; i < 30; i++) if (W.allowLine(t, 1000 + i)) ok++;
  assert.equal(ok, W.WHISPER_BURST); assert.equal(W.allowLine(t, 1000 + W.WHISPER_WINDOW + 100), true, 'old lines age out');
});

test('GM client: a player summary becomes one whisper to every GM, posted after the quiet time, attack and damage merged', async () => {
  reset();
  assert.equal(G.whisperPlayerRoll({entry: hit()}, p1, {delay: 20}), true);
  assert.equal(created.length, 0, 'not posted before the roll has settled');
  await wait(8); G.whisperPlayerRoll({entry: hit({effect: dmg})}, p1, {delay: 20});
  await wait(60);
  assert.equal(created.length, 1, 'one line for the combined roll');
  assert.deepEqual(created[0].whisper, ['gm', 'gm2']); assert.equal(created[0].flags[ID].gmWhisper, true);
  assert.equal(created[0].content, '<p class="agcr-gmline">Aria: Longsword vs Ash Goblin: hit, 9 damage</p>');
  assert.equal(created[0].speaker, undefined);
  // a later, separate damage roll adds a shorter second line, once
  G.whisperPlayerRoll({entry: hit({effect: {...dmg, total: 11}})}, p1, {delay: 5}); await wait(40);
  assert.equal(created.length, 2); assert.match(created[1].content, /Longsword vs Ash Goblin: 11 damage/);
});
test('GM client: names are escaped; a GM sender, an unknown sender, a bad summary and the setting off give nothing', async () => {
  reset();
  G.whisperPlayerRoll({entry: hit({actor: '<img src=x onerror=alert(1)>', effect: dmg})}, p1, {delay: 5}); await wait(40);
  assert.equal(created.length, 1); assert.doesNotMatch(created[0].content, /<img/); assert.match(created[0].content, /&lt;img/);
  reset();
  assert.equal(G.whisperPlayerRoll({entry: hit({effect: dmg})}, {id: 'gm2', name: 'Co-GM', isGM: true}, {delay: 5}), false, 'GM rolls never whisper');
  assert.equal(G.whisperPlayerRoll({entry: hit({effect: dmg})}, null, {delay: 5}), false);
  assert.equal(G.whisperPlayerRoll({entry: 'x'}, p1, {delay: 5}), false); assert.equal(G.whisperPlayerRoll(null, p1, {delay: 5}), false);
  assert.equal(G.whisperPlayerRoll({entry: {id: 'c', ts: 1, kind: 'cast', item: {name: 'X'}}}, p1, {delay: 5}), false, 'nothing rolled');
  settings.set(`${ID}.${W.GM_WHISPER}`, {value: false});
  assert.equal(G.whisperPlayerRoll({entry: hit({effect: dmg})}, p1, {delay: 5}), false); await wait(30);
  settings.set(`${ID}.${W.GM_WHISPER}`, {value: true});
  game.user = p1; assert.equal(G.whisperPlayerRoll({entry: hit({effect: dmg})}, p1, {delay: 5}), false, 'a player client never posts'); await wait(30);
  assert.equal(created.length, 0);
});
test('GM client: switching the setting off before the quiet time ends cancels the line; a failing ChatMessage never throws', async () => {
  reset(); G.whisperPlayerRoll({entry: hit({effect: dmg})}, p1, {delay: 20}); settings.set(`${ID}.${W.GM_WHISPER}`, {value: false}); await wait(50); assert.equal(created.length, 0);
  reset(); const real = ChatMessage.create; ChatMessage.create = async () => { throw Error('no'); }; const w = console.warn; console.warn = () => {};
  try { G.whisperPlayerRoll({entry: hit({effect: dmg})}, p1, {delay: 5}); await wait(30); } finally { ChatMessage.create = real; console.warn = w; }
});
test('GM client: a flood from one player is capped', async () => {
  reset(); for (let i = 0; i < 30; i++) G.whisperPlayerRoll({entry: hit({id: `f${i}`, effect: dmg})}, p1, {delay: 5}); await wait(60);
  assert.equal(created.length, W.WHISPER_BURST);
});

test('socket: only the coordinating GM whispers (not both GMs), through the real history-entry message; the setting is a world setting that defaults on', async () => {
  reset();
  assert.equal(settings.get(`${ID}.${W.GM_WHISPER}`).value, true);
  await S.onSocket({type: 'history-entry', entry: hit({effect: dmg})}, 'p1');
  await wait(1350);
  assert.equal(created.length, 1, 'gm is the lowest id'); assert.match(created[0].content, /Aria: Longsword vs Ash Goblin: hit, 9 damage/);
  reset(); game.user = gm2; await S.onSocket({type: 'history-entry', entry: hit({effect: dmg})}, 'p1'); await wait(1350);
  assert.equal(created.length, 0, 'gm2 is not the coordinator');
  reset(); await S.onSocket({type: 'history-entry', entry: hit({effect: dmg})}, 'gm2'); await wait(1350);
  assert.equal(created.length, 0, 'a GM-sent summary is never whispered');
});
test('structure: world setting, GM-only switch in the options, no status words', async () => {
  const src = readFileSync(new URL('../scripts/gm-whisper.mjs', import.meta.url), 'utf8');
  assert.match(src, /scope: 'world'/); assert.match(src, /default: true/);
  const {optionsHTML} = await import('../scripts/options.mjs');
  const keep = globalThis.game; const values = new Map([[W.GM_WHISPER, true]]);
  globalThis.game = {user: {isGM: false}, settings: {get: (n, k) => values.get(k)}};
  assert.doesNotMatch(optionsHTML(), /GM whisper for player rolls`?|gmWhisperPlayerRolls/);
  game.user.isGM = true; const html = optionsHTML();
  assert.match(html, /data-agp-world-box="gmWhisperPlayerRolls"[^>]*checked/); assert.match(html, /GM whisper for player rolls/);
  values.set(W.GM_WHISPER, false); assert.doesNotMatch(optionsHTML().match(/<input[^>]*gmWhisperPlayerRolls[^>]*>/)[0], /checked/);
  globalThis.game = keep;
});
test('structure: the 0.6.0 panel css keeps every panel text at the kit body size and uses tokens only', () => {
  const css = readFileSync(new URL('../styles/combat-rolls.css', import.meta.url), 'utf8').split('0.6.0 Readable panel')[1];
  assert.ok(css, 'the 0.6.0 block exists');
  assert.doesNotMatch(css, /#[0-9a-f]{3,6}\b|\d+px/i);
  assert.match(css, /\.agp \.ag-field__hint[\s\S]*?\{font-size: var\(--ag-text-md\);\}/); assert.match(css, /\.agp legend \{font-size: var\(--ag-text-md\)/);
});
