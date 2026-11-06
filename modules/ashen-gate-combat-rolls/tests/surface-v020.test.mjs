// 0.2.0 The one surface. Mocked Foundry and a mocked dnd5e rolling pipeline: these prove our logic (what each viewer is given, the click counts, the timer, the reroll bar,
// scroll and focus kept), NOT dnd5e's behaviour or the live window.
import test, {mock} from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../scripts/surface-core.mjs';
import * as V from '../scripts/visibility-core.mjs';
import * as VW from '../scripts/surface-view.mjs';

/* ================= pure: formulas, chances, tiles ================= */
test('averageFormula: dice and flat parts, a critical doubles the dice only, unreadable terms give null', () => {
  assert.deepEqual(S.averageFormula('1d8 + 4'), {avg: 8.5, critAvg: 13});
  assert.deepEqual(S.averageFormula('2d6 + 1d4 + 3'), {avg: 12.5, critAvg: 22});
  assert.deepEqual(S.averageFormula('2d8 - 1'), {avg: 8, critAvg: 17});
  assert.deepEqual(S.averageFormula('1d10'), {avg: 5.5, critAvg: 11});
  for (const bad of ['', '@mod + 1d4', 'floor(1d4)', '1d8 * 2', null]) assert.deepEqual(S.averageFormula(bad), {avg: null, critAvg: null}, String(bad));
});
test('toHitParts: the modifier after the d20, dice averaged separately', () => {
  assert.deepEqual(S.toHitParts('1d20 + 6'), {flat: 6, extra: 0, text: '+6'});
  assert.deepEqual(S.toHitParts('1d20 + 6 + 1d4'), {flat: 6, extra: 2.5, text: '+6 + 1d4'});
  assert.equal(S.toHitParts('1d20 - 1').flat, -1);
  assert.equal(S.toHitParts('1d20').text, '+0');
  assert.equal(S.toHitParts('1d20 + @mod').flat, null, 'an unresolved term is unknown, never guessed');
});
test('hitChance: natural 1 misses, a natural 20 hits, advantage, disadvantage, Elven Accuracy, wider critical range', () => {
  const c = o => S.hitChance({ac: 15, flat: 5, ...o});
  assert.equal(c({}).hit, 0.55); assert.equal(c({}).crit, 0.05);
  assert.equal(Math.round(c({mode: 1}).hit * 10000) / 10000, 0.7975); assert.equal(Math.round(c({mode: -1}).hit * 10000) / 10000, 0.3025);
  assert.equal(Math.round(c({mode: 1, triple: true}).hit * 10000) / 10000, 0.9089);
  assert.equal(c({ac: 40}).hit, 0.05, 'a 20 always hits'); assert.equal(c({ac: 1}).hit, 0.95, 'a 1 always misses');
  assert.equal(c({ac: 40, critMin: 19}).hit, 0.1);
  assert.equal(S.hitChance({ac: null, flat: 5}), null); assert.equal(S.hitChance({ac: 12, flat: null}), null);
});
test('expectedDamage: ordinary hits average, critical hits use the critical average, misses nothing', () => {
  const ch = S.hitChance({ac: 15, flat: 5}); // 55% hit, 5% of them critical
  assert.equal(Math.round(S.expectedDamage({chance: ch, avg: 8.5, critAvg: 13}) * 1000) / 1000, 0.5 * 8.5 + 0.05 * 13);
  assert.equal(S.expectedDamage({chance: null, avg: 8}), null);
});
const tgt = (ac, extra = {}) => ({ac, cover: '', ...extra});
test('attackTiles: AC and hit chance read from the sanitized targets; hidden AC leaves a dash and says so', () => {
  const toHit = S.toHitParts('1d20 + 6'), damage = {avg: 8.5, critAvg: 13};
  const open = S.attackTiles({toHit, mode: 0, damage, targets: [tgt(18)]});
  assert.deepEqual(open.map(t => t.id), ['tohit', 'ac', 'chance', 'damage']);
  assert.equal(open[1].value, '18'); assert.equal(open[2].value, '45%'); assert.equal(open[3].label, 'Expected damage');
  const hidden = S.attackTiles({toHit, mode: 0, damage, targets: [tgt(null)]});
  assert.equal(hidden[1].value, '-'); assert.equal(hidden[1].sub, 'Hidden by the GM'); assert.equal(hidden[2].value, '-'); assert.equal(hidden[3].label, 'Average damage');
  assert.doesNotMatch(JSON.stringify(hidden), /18/);
  const many = S.attackTiles({toHit, mode: 1, damage, targets: [tgt(14), tgt(18)]});
  assert.equal(many[1].value, '14-18'); assert.match(many[2].value, /^\d+%-\d+%$/);
  assert.equal(S.attackTiles({toHit, mode: 0, damage: null, targets: []})[1].sub, 'No target');
});
test('effectTiles: save DC, targets and the average', () => {
  const t = S.effectTiles({kind: 'save', save: {dc: 15, ability: 'Dexterity', onSave: 'half'}, targets: [{}, {}], damage: {avg: 28, critAvg: 28}});
  assert.deepEqual(t.map(x => [x.label, x.value]), [['Save DC', '15'], ['Targets', '2'], ['Average damage', '28']]);
  assert.equal(t[0].sub, 'Dexterity · half on save');
  assert.equal(S.effectTiles({kind: 'heal', targets: [], damage: {avg: 9, critAvg: 9}}).at(-1).label, 'Average healing');
});

/* ================= pure: the footer and the click counts ================= */
test('footerModel: the split button for each state, and the remembered choice', () => {
  const ready = S.footerModel({step: 'attack', choice: 'both'});
  assert.equal(ready.primary.label, 'Roll attack and damage'); assert.deepEqual(ready.menu.map(m => m.label), ['Roll attack only']);
  const adv = S.footerModel({step: 'attack', choice: 'both', mode: 1});
  assert.deepEqual(adv.menu.map(m => m.label), ['Roll attack only', 'Roll at normal (ignore Advantage)']);
  const only = S.footerModel({step: 'attack', choice: 'attack', mode: -1});
  assert.equal(only.primary.label, 'Roll attack'); assert.deepEqual(only.menu.map(m => m.label), ['Roll attack and damage', 'Roll at normal (ignore Disadvantage)']);
  assert.equal(S.footerModel({step: 'attack', hasDamage: false, choice: 'both'}).primary.label, 'Roll attack', 'nothing to roll after it');
  const hit = S.footerModel({step: 'result', overall: 'hit'});
  assert.equal(hit.primary.label, 'Roll damage'); assert.deepEqual(hit.menu.map(m => m.label), ['Roll damage as a critical hit', 'Done']);
  const miss = S.footerModel({step: 'result', overall: 'miss'});
  assert.equal(miss.primary.label, 'Done'); assert.deepEqual(miss.menu.map(m => m.label), ['Roll damage anyway']);
  assert.equal(miss.left.label, 'Keep open');
  assert.equal(S.footerModel({step: 'result', overall: 'miss', canReroll: true}).left.label, 'Reroll…');
  const done = S.footerModel({step: 'rolled'});
  assert.equal(done.primary.label, 'Done'); assert.equal(done.left.label, 'Keep open');
  assert.equal(S.footerModel({step: 'damage', attack: false, damageWord: 'healing'}).primary.label, 'Roll healing');
  assert.equal(S.footerModel({step: 'rolling'}).primary.disabled, true);
  assert.equal(S.normalizeChoice('x'), 'both'); assert.equal(S.normalizeChoice('attack'), 'attack');
});

/* ================= pure: the auto-close timer ================= */
function fakeTimers() { const t = []; return {t, set: (f, ms) => { t.push({f, ms, live: true}); return t.length - 1; }, clear: id => { if (t[id]) t[id].live = false; }, fire: () => t.filter(x => x.live).forEach(x => { x.live = false; x.f(); })}; }
test('AutoCloser: arms once per state, closes after the delay, Keep open stops it, pause and resume hold it, a setting off never arms', () => {
  const ft = fakeTimers(); let closed = 0, on = true;
  const c = new S.AutoCloser({set: ft.set, clear: ft.clear, onClose: () => { closed++; }, enabled: () => on});
  assert.equal(c.start('a'), true); assert.equal(c.start('a'), false, 'the same state does not re-arm'); assert.equal(ft.t[0].ms, S.AUTO_CLOSE_MS);
  ft.fire(); assert.equal(closed, 1); assert.equal(c.start('a'), false, 'it has fired for this state');
  c.reset(); c.start('b'); c.keep(); ft.fire(); assert.equal(closed, 1, 'kept open'); assert.equal(c.start('c'), false);
  c.reset(); c.start('d'); c.pause(); ft.fire(); assert.equal(closed, 1, 'paused'); c.resume(); ft.fire(); assert.equal(closed, 2);
  c.reset(); on = false; assert.equal(c.start('e'), false); assert.equal(c.armed, false);
});
test('statusLine says what happens next', () => {
  assert.equal(S.statusLine({step: 'terminal', autoCloseOn: true}), 'Closes in 4 s.');
  assert.equal(S.statusLine({step: 'terminal', autoCloseOn: true, kept: true}), 'Stays open until you close it.');
  assert.equal(S.statusLine({step: 'attack', autoCloseOn: true}), '');
});

/* ================= pure: the reroll bar ================= */
test('rerollBar: one bar for both sources, the chosen one explains itself, Don\'t ask again and a spent reroll give none', () => {
  const sources = [{id: 'inspiration', label: 'Inspiration', left: 1}, {id: 'lucky', label: 'Lucky', left: 2}];
  const b = S.rerollBar({sources}); assert.equal(b.sources.length, 2); assert.equal(b.chosen, 'inspiration'); assert.equal(b.confirm, 'Reroll with Inspiration');
  const l = S.rerollBar({sources, chosen: 'lucky'}); assert.match(l.hint, /higher roll/); assert.equal(l.confirm, 'Reroll with Lucky');
  assert.equal(S.rerollBar({sources, dontAsk: true}), null); assert.equal(S.rerollBar({sources: []}), null);
  assert.equal(S.rerollBar({sources, state: {done: true}}), null); assert.equal(S.rerollBar({sources, state: {busy: true}}), null);
  const html = VW.rerollBarHTML(l, false);
  assert.match(html, /role="radiogroup"/); assert.match(html, /Lucky · 2 left/); assert.match(html, /Don't ask again/); assert.match(html, /<button type="button" class="ag-btn ag-btn--primary ag-btn--sm" data-action="agp-reroll-yes">Reroll with Lucky/);
});

/* ================= pure: what each viewer is given ================= */
const RAW = {key: 'Scene.s.Token.t1', name: '[TEST] Ash Goblin', sub: 'Small humanoid', range: '5 ft', cover: '', ac: 18, hp: {value: 4, max: 7, temp: 0}, conditions: [{label: 'Prone', tone: 'warn'}],
  defenses: {resist: ['Fire'], immune: [], vulnerable: [], conditionImmune: []}, afterDefenses: {total: 4, byType: [{type: 'fire', value: 4}]},
  gm: {saves: {DEX: '+3'}, legendaryActions: '3 of 3', legendaryResistances: '3 of 3', concentration: 'Concentrating'}};
test('rights: three levels, the GM, and a revealed AC', () => {
  const r = (gm, level, revealed) => V.rights({gm, level, revealed});
  assert.deepEqual(r(false, 'hit'), {gm: false, ac: false, chance: false, hpn: false, hps: false, cond: false, res: false});
  assert.deepEqual(r(false, 'health'), {gm: false, ac: false, chance: false, hpn: false, hps: true, cond: true, res: false});
  assert.deepEqual(r(false, 'full'), {gm: false, ac: true, chance: true, hpn: true, hps: true, cond: true, res: true});
  assert.equal(r(false, 'hit', true).ac, true); assert.equal(r(false, 'hit', true).hpn, false, 'a revealed AC reveals nothing else');
  assert.ok(Object.entries(r(true, 'hit')).every(([, v]) => v === true));
  assert.equal(V.normalizeLevel('nonsense'), 'hit'); assert.equal(V.normalizeLevel(undefined), 'hit');
});
test('buildTargetView: a player at "hit" is given no AC, hit points, conditions, defenses or GM detail at all', () => {
  const v = V.buildTargetView(RAW, {gm: false, level: 'hit'});
  assert.equal(v.ac, null); assert.equal(v.hp, null); assert.equal(v.health, null); assert.deepEqual(v.conditions, []); assert.equal(v.defenses, null); assert.equal(v.gm, null); assert.equal(v.afterDefenses, null);
  const text = JSON.stringify(v);
  for (const secret of ['18', 'Prone', 'Fire', 'Concentrating', '3 of 3', '+3', 'Bloodied', 'Hurt']) assert.ok(!text.includes(secret), `${secret} must not be in the player's view`);
});
test('buildTargetView: "health" adds the health state and conditions; "full" adds AC, exact hit points and defenses; the GM block is for a GM only', () => {
  const h = V.buildTargetView(RAW, {gm: false, level: 'health'});
  assert.equal(h.health, 'Hurt'); assert.deepEqual(h.conditions.map(c => c.label), ['Prone']); assert.equal(h.ac, null); assert.equal(h.hp, null); assert.equal(h.gm, null);
  assert.equal(V.buildTargetView({...RAW, hp: {value: 3, max: 7}}, {gm: false, level: 'health'}).health, 'Bloodied');
  assert.equal(V.buildTargetView({...RAW, hp: {value: 7, max: 7}}, {gm: false, level: 'health'}).health, 'Unhurt');
  const f = V.buildTargetView(RAW, {gm: false, level: 'full'});
  assert.equal(f.ac, 18); assert.deepEqual(f.hp, {value: 4, max: 7, temp: 0}); assert.deepEqual(f.defenses.resist, ['Fire']); assert.equal(f.afterDefenses.total, 4); assert.equal(f.gm, null);
  const g = V.buildTargetView(RAW, {gm: true, level: 'hit'});
  assert.equal(g.ac, 18); assert.equal(g.gm.saves.DEX, '+3'); assert.equal(g.gm.legendaryActions, '3 of 3'); assert.equal(g.gm.concentration, 'Concentrating'); assert.deepEqual(g.gm.defenses.resist, ['Fire']);
  assert.ok(Object.isFrozen(g));
  const revealed = V.buildTargetView(RAW, {gm: false, level: 'hit', revealed: true});
  assert.equal(revealed.ac, 18); assert.equal(revealed.hp, null); assert.deepEqual(revealed.conditions, []);
  assert.equal(V.buildTargetView(null, {}).ac, null, 'a missing target never throws');
});
test('the target card markup of a player never contains a hidden value; the GM block renders for a GM view only', () => {
  const card = (viewer, open = true) => VW.targetsHTML([{id: '0', view: V.buildTargetView(RAW, viewer), outcome: {tone: 'ok', text: 'Hit'}, open, showAcSlot: true}], 'Target');
  const player = card({gm: false, level: 'hit'});
  assert.doesNotMatch(player, /AC 18|Prone|Fire|DEX|Legendary|Concentrat|Bloodied|Hurt/); assert.match(player, /AC -/); assert.match(player, /Conditions hidden by the GM/); assert.doesNotMatch(player, /aria-label="GM detail"/);
  const gm = card({gm: true, level: 'hit'});
  assert.match(gm, /AC 18/); assert.match(gm, /aria-label="GM detail"/); assert.match(gm, /Resists Fire/); assert.match(gm, /Save DEX \+3/); assert.match(gm, /Legendary actions 3 of 3/); assert.match(gm, /Legendary resistance 3 of 3/); assert.match(gm, /After defenses 4/);
  assert.match(card({gm: true, level: 'hit'}, false), /aria-expanded="false"/);
  assert.doesNotMatch(card({gm: true, level: 'hit'}, false), /aria-label="GM detail"/, 'closed until the card is opened');
});
test('reasonChips: a reason that names a target condition is generic when conditions are hidden', () => {
  const reasons = [{label: 'Prone target within 5 ft', who: 'target'}, {label: 'Faerie Fire', who: 'target'}, {label: 'You are Invisible', who: 'attacker'}];
  assert.deepEqual(V.reasonChips(reasons, {gm: false}, 'hit'), ['From a target condition', 'You are Invisible']);
  assert.deepEqual(V.reasonChips(reasons, {gm: false}, 'health'), ['Prone target within 5 ft', 'Faerie Fire', 'You are Invisible']);
  assert.deepEqual(V.reasonChips(reasons, {gm: true}, 'hit').length, 3);
});

/* ================= pure: auto reveal ================= */
test('auto reveal: only the hit target, only with the option on; the flag key has no dots; a verified request only', async () => {
  const key = V.revealKey('Scene.s1.Token.t1'); assert.equal(key, 'Scene~s1~Token~t1');
  const set = V.revealedKeys({[key]: true, other: false, junk: 'x'}); assert.deepEqual([...set], [key]);
  assert.equal(V.isRevealed({autoReveal: true, revealed: set, key: 'Scene.s1.Token.t1'}), true);
  assert.equal(V.isRevealed({autoReveal: false, revealed: set, key: 'Scene.s1.Token.t1'}), false, 'option off');
  assert.equal(V.isRevealed({autoReveal: true, revealed: set, key: 'Scene.s1.Token.t2'}), false, 'another target');
  assert.equal(V.isRevealed({autoReveal: true, revealed: new Set(), key: 'x', hitNow: true}), true);
  const msg = {id: 'm1', author: {id: 'u1'}, rolls: [{total: 20}], system: {targets: [{token: 'T1', ac: 18}, {token: 'T2', ac: 25}]}};
  const deps = {getMessage: async id => (id === 'm1' ? msg : null)};
  assert.equal(await V.verifyReveal({messageId: 'm1', targetUuid: 'T1'}, {id: 'u1'}, deps), 'T1');
  await assert.rejects(V.verifyReveal({messageId: 'm1', targetUuid: 'T2'}, {id: 'u1'}, deps), /did not hit/);
  await assert.rejects(V.verifyReveal({messageId: 'm1', targetUuid: 'T1'}, {id: 'u2'}, deps), /not rolled by the requester/);
  await assert.rejects(V.verifyReveal({messageId: 'm1', targetUuid: 'T9'}, {id: 'u1'}, deps), /not a target/);
  await assert.rejects(V.verifyReveal({messageId: 'zz', targetUuid: 'T1'}, {id: 'u1'}, deps), /not found/);
  await assert.rejects(V.verifyReveal({}, {id: 'u1'}, deps), /Malformed/);
  msg.rolls[0] = {total: 3, isFumble: true}; await assert.rejects(V.verifyReveal({messageId: 'm1', targetUuid: 'T1'}, {id: 'u1'}, deps), /did not hit/);
  msg.rolls[0] = {total: 3, isCritical: true}; assert.equal(await V.verifyReveal({messageId: 'm1', targetUuid: 'T2'}, {id: 'u1'}, deps), 'T2', 'a critical hit always hits');
});

/* ================= wiring against a mocked dnd5e pipeline ================= */
const ID = 'ashen-gate-combat-rolls';
const clone = v => Array.isArray(v) ? v.map(clone) : (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;
const deep = (a, b) => { for (const [k, v] of Object.entries(b ?? {})) a[k] = (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype && a[k] && typeof a[k] === 'object') ? deep(a[k], v) : v; return a; };
const hooks = new Map();
globalThis.Hooks = {on: (n, f) => { hooks.set(n, [...(hooks.get(n) ?? []), f]); }, call: (n, ...a) => { for (const f of hooks.get(n) ?? []) if (f(...a) === false) return false; return true; }, callAll: (n, ...a) => { for (const f of hooks.get(n) ?? []) f(...a); }};
class FakeApp { constructor(o = {}) { this.options = o; this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; this._onClose({}); } _onClose() {} }
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}, utils: {deepClone: clone, mergeObject: (a, b) => deep(clone(a), b)}};
const store = new Map();
const combatUpdates = [];
globalThis.game = {system: {id: 'dnd5e'}, user: {id: 'u1', targets: new Set(), isGM: false}, i18n: {localize: k => k}, users: [], messages: new Map(),
  settings: {register: (ns, k, o) => store.set(k, o.default), get: (ns, k) => store.get(k), set: async (ns, k, v) => { store.set(k, v); }}};
let rolledDice = [15];
class FakeD20 {
  static fromConfig(c) { const r = new FakeD20(); r.options = {...c.options}; r.parts = c.parts; r.data = c.data; r.formula = '1d20 + 6'; return r; }
  async evaluate() { const n = Math.max(...rolledDice); this.d20 = {total: n, results: rolledDice.map(v => ({result: v, active: v === n}))}; this.total = n + 6; this.isCritical = n >= 20; this.isFumble = n === 1; }
  static async buildPost(rolls, cfg, msg) { const doc = {id: 'm2', system: {origin: {id: 'card1'}}}; rolls.forEach(r => { r.parent = doc; }); return doc; }
}
class FakeDamage { static fromConfig(c) { const r = new FakeDamage(); r.options = {...c.options}; r.data = c.data; r.parts = c.parts; r.formula = c.parts.join(' + '); r.total = 9; r.isCritical = c.options.isCritical === true; return r; } }
class AttackDlg { static async configure() { return ['dnd5e-attack']; } }
class DamageDlg { static async configure() { return ['dnd5e-damage']; } }
globalThis.dnd5e = {applications: {dice: {AttackRollConfigurationDialog: AttackDlg, DamageRollConfigurationDialog: DamageDlg}}};
globalThis.CONFIG = {Dice: {D20Roll: Object.assign(FakeD20, {DefaultConfigurationDialog: AttackDlg}), DamageRoll: FakeDamage, BasicRoll: {getMessageMode: () => 'public'}},
  ChatMessage: {modes: {public: {label: 'Public'}, gm: {label: 'GM'}}}, DND5E: {damageTypes: {slashing: {label: 'Slashing'}}, healingTypes: {}, conditionTypes: {prone: {name: 'Prone'}}, creatureTypes: {humanoid: {label: 'Humanoid'}}, actorSizes: {sm: {label: 'Small'}}}, statusEffects: []};
const P = await import('../scripts/attack-panel.mjs');
const R = await import('../scripts/reveal.mjs');
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r)); };
console.warn = () => {};
const gobActor = {uuid: 'ACT.gob', statuses: new Set(['prone']), system: {attributes: {ac: {value: 15}, hp: {value: 4, max: 7, temp: 0}}, details: {type: {value: 'humanoid'}}, traits: {size: 'sm', dr: {value: new Set(['fire'])}}, resources: {legact: {value: 3, max: 3}}},
  calculateDamage: parts => parts.map(p => ({...p, value: Math.floor(p.value / 2)}))};
globalThis.fromUuidSync = uuid => (uuid === 'ACT.gob' ? gobActor : uuid === 'Scene.s.Token.t1' ? {name: 'Goblin', actor: gobActor, parent: null} : null);
const reset = () => { P.resetForTests(); R.resetRevealMemory(); hooks.clear(); store.clear(); P.registerAttackPanelSettings(); game.user.isGM = false; game.user.targets = new Set(); game.combat = null; rolledDice = [15]; combatUpdates.length = 0; P.__panel.closer.reset(); };
function mkActivity(extra = {}, actor = {id: 'a', name: '[TEST] Aldric Vane', statuses: new Set(), system: {}, items: new Map(), isOwner: true}) {
  const item = {name: '[TEST] Longsword +1', type: 'weapon', actor, system: {properties: new Set(), range: {}}};
  const activity = {type: 'attack', name: 'Longsword', item, actor, damage: {parts: [1]}, criticalThreshold: 20, getActionType: () => 'mwak', activation: {type: 'action'},
    getDamageConfig: cfg => ({...cfg, rolls: [{parts: ['1d8', '4'], data: {}, options: {type: 'slashing', types: ['slashing']}}]}),
    async rollDamage(cfg, dlg, msg) {
      const config = {...cfg, ...activity.getDamageConfig(cfg), subject: activity, hookNames: ['damage', ''], critical: {}};
      const dialog = {options: {buildConfig: (p, c) => c}, ...dlg}; const message = {data: {}, ...msg};
      Hooks.call('dnd5e.preRollDamageV2', config, dialog, message);
      return await (dialog.applicationClass ?? DamageDlg).configure(config, dialog, message);
    }, ...extra};
  return activity;
}
async function rollAttack(activity, targets = [{name: '[TEST] Ash Goblin', ac: 15, token: 'Scene.s.Token.t1', actor: 'ACT.gob'}]) {
  const config = {subject: activity, hookNames: ['attack', ''], rolls: [{parts: ['@mod'], data: {}, options: {}}]};
  const dialog = {applicationClass: AttackDlg, options: {abilityOptions: [], ammunitionOptions: [], attackModeOptions: [], masteryOptions: [], buildConfig: () => {}}};
  const message = {data: {flavor: 'x', speaker: {}, system: {targets: []}}};
  Hooks.call('dnd5e.preRollAttackV2', config, dialog, message);
  const ctl = {config, dialog, message, targets, messages: []};
  ctl.promise = (async () => {
    const rolls = await dialog.applicationClass.configure(config, dialog, message);
    if (!rolls.length) return rolls;
    for (const r of rolls) await r.evaluate();
    const msg = {id: 'm1', author: {id: 'u1'}, speaker: {}, rolls, system: {targets: ctl.targets, origin: {id: 'card1'}}};
    rolls.forEach(r => { r.parent = msg; });
    Hooks.callAll('dnd5e.postRollAttack', rolls, {subject: activity});
    return rolls;
  })();
  await settle();
  return ctl;
}
const html = () => P.__panel.html();
const click = async (a, el) => { const r = P.__panel.action(a, el); await settle(); return r; };

test('click counts: one action rolls the attack and the damage; a miss with Lucky is three; attack only then Roll damage is two', async () => {
  reset(); P.installAttackPanel(); store.set('attackPanelRollChoice', 'both'); P.__panel.closer.reset();
  let clicks = 0;
  let ctl = await rollAttack(mkActivity()); let s = P.currentSession();
  assert.match(html(), /data-agp-primary[^>]*>Roll attack and damage</);
  clicks++; await click('agp-roll-both'); await ctl.promise; await settle();
  assert.equal(s.step, 'rolled'); assert.equal(clicks, 1, 'hit: attack and damage with one click'); assert.equal(s.damageResult.length, 1);
  P.__panel.cancel(); await settle();

  // a miss, then Lucky turns it into a hit: roll, Reroll…, confirm
  rolledDice = [3]; const lucky = {name: 'Lucky', system: {identifier: 'lucky', uses: {max: '3', spent: 0, value: 3}}, update: async () => {}};
  const actor = {id: 'a', name: '[TEST] Aldric Vane', statuses: new Set(), system: {}, items: [lucky], isOwner: true};
  ctl = await rollAttack(mkActivity({}, actor)); s = P.currentSession(); clicks = 0;
  clicks++; await click('agp-roll-both'); await ctl.promise; await settle();
  assert.equal(s.step, 'result'); assert.equal(s.attack.hit.overall, 'miss'); assert.match(html(), /data-action="agp-reroll-open">Reroll…</);
  rolledDice = [18];
  clicks++; await click('agp-reroll-open'); clicks++; await click('agp-reroll-yes'); await settle();
  assert.equal(clicks, 3); assert.equal(s.step, 'rolled', 'the reroll hit, so the damage followed by itself'); assert.equal(s.damageResult.length, 1);
  P.__panel.cancel(); await settle();

  // attack only (remembered), then Roll damage: two
  rolledDice = [15]; store.set('attackPanelRollChoice', 'attack');
  ctl = await rollAttack(mkActivity()); s = P.currentSession(); clicks = 0;
  assert.match(html(), /data-agp-primary[^>]*>Roll attack</);
  clicks++; await click('agp-roll-attack'); await ctl.promise; await settle();
  assert.equal(s.step, 'result'); assert.match(html(), /data-agp-primary[^>]*>Roll damage</);
  clicks++; await click('agp-continue'); await settle();
  assert.equal(s.step, 'rolled'); assert.equal(clicks, 2);
  P.__panel.cancel(); await settle();
});
test('the split button remembers the last choice; Roll at normal ignores advantage for that roll only; Roll damage as a critical hit', async () => {
  reset(); P.installAttackPanel();
  let ctl = await rollAttack(mkActivity()); let s = P.currentSession();
  await click('agp-roll-attack'); await ctl.promise; await settle();
  assert.equal(store.get('attackPanelRollChoice'), 'attack'); P.__panel.cancel(); await settle();
  ctl = await rollAttack(mkActivity()); s = P.currentSession(); assert.match(html(), /data-agp-primary[^>]*>Roll attack</, 'remembered');
  await click('agp-roll-both'); assert.equal(store.get('attackPanelRollChoice'), 'both'); await ctl.promise; await settle(); P.__panel.cancel(); await settle();
  // normal: forced, and not remembered as a choice
  ctl = await rollAttack(mkActivity()); s = P.currentSession(); s.form.mode = 1; s.form.touched.mode = true;
  await click('agp-roll-normal'); const rolls = await ctl.promise; await settle();
  assert.equal(rolls[0].options.advantageMode, 0); assert.equal(store.get('attackPanelRollChoice'), 'both'); P.__panel.cancel(); await settle();
  // critical from the menu
  store.set('attackPanelRollChoice', 'attack');
  ctl = await rollAttack(mkActivity()); s = P.currentSession(); await click('agp-roll-attack'); await ctl.promise; await settle();
  await click('agp-continue-crit'); assert.equal(s.step, 'rolled'); assert.equal(s.damageResult[0].critical, true); P.__panel.cancel(); await settle();
});
test('a hit that needs a choice (a damage type) stops at the damage step instead of rolling by itself', async () => {
  reset(); P.installAttackPanel();
  const a = mkActivity({getDamageConfig: cfg => ({...cfg, rolls: [{parts: ['3d8'], data: {}, options: {type: 'acid', types: ['acid', 'cold']}}]})});
  CONFIG.DND5E.damageTypes.acid = {label: 'Acid'}; CONFIG.DND5E.damageTypes.cold = {label: 'Cold'};
  const ctl = await rollAttack(a); const s = P.currentSession();
  await click('agp-roll-both'); await ctl.promise; await settle();
  assert.equal(s.step, 'damage'); assert.match(html(), /Damage type/); assert.match(html(), /data-agp-primary[^>]*>Roll damage</);
  await click('agp-submit'); assert.equal(s.step, 'rolled'); P.__panel.cancel(); await settle();
});

test('what a player sees follows the GM setting at the three levels; the GM sees everything', async () => {
  reset(); P.installAttackPanel();
  game.user.targets = new Set([{document: {name: '[TEST] Ash Goblin', uuid: 'Scene.s.Token.t1'}, actor: gobActor}]);
  const ctl = await rollAttack(mkActivity()); const s = P.currentSession();
  const view = (level, gm) => { store.set('targetVisibility', level); game.user.isGM = gm; return html(); };
  let h = view('hit', false);
  assert.match(h, /AC -/); assert.doesNotMatch(h, /Prone|Hurt|Bloodied|Unhurt|4 \/ 7|AC 15|Resists/); assert.match(h, /Hidden by the GM/);
  h = view('health', false); assert.match(h, /Hurt/); assert.match(h, /Prone/); assert.doesNotMatch(h, /4 \/ 7|AC 15/);
  h = view('full', false); assert.match(h, /AC 15/); assert.match(h, /4 \/ 7/); assert.doesNotMatch(h, /aria-label="GM detail"/);
  h = view('hit', true); assert.match(h, /AC 15/); assert.match(h, /4 \/ 7/); assert.match(h, /GM/);
  s.ui.open['0'] = true; h = html(); assert.match(h, /aria-label="GM detail"/); assert.match(h, /Legendary actions 3 of 3/); assert.match(h, /Resists Fire/);
  game.user.isGM = false; assert.doesNotMatch(html(), /Legendary|Resists/);
  assert.match(html().match(/<div class="agp-tiles"[\s\S]*?<\/div><\/div>/)[0], /Hidden by the GM/, 'the AC tile says it is hidden');
  P.__panel.cancel(); await ctl.promise;
});
test('reasons for advantage: a target-condition reason is generic for a player at "hit" and named at "health"', async () => {
  reset(); P.installAttackPanel();
  game.user.targets = new Set([{document: {name: '[TEST] Ash Goblin', uuid: 'Scene.s.Token.t1'}, actor: gobActor}]);
  const ctl = await rollAttack(mkActivity()); const s = P.currentSession();
  s.grants = {advantage: [{label: 'target is prone and within 5 ft', who: 'target'}], disadvantage: [], mode: 1};
  store.set('targetVisibility', 'hit'); assert.match(html(), /From a target condition/); assert.doesNotMatch(html(), /target is prone/);
  store.set('targetVisibility', 'health'); assert.match(html(), /target is prone and within 5 ft/);
  P.__panel.cancel(); await ctl.promise;
});

test('auto reveal: a GM client writes the flag on the combat; a player client asks the GM; a later viewer at "hit" then sees the AC', async () => {
  reset(); P.installAttackPanel(); store.set('attackPanelRollChoice', 'attack');
  const combat = {id: 'c1', started: true, round: 1, flags: {}, update: async u => { combatUpdates.push(u); for (const [k, v] of Object.entries(u)) { const path = k.split('.'); let o = combat; path.slice(0, -1).forEach(p => { o = o[p] ??= {}; }); o[path.at(-1)] = v; } }};
  game.combat = combat;
  // GM client
  game.user.isGM = true;
  let ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; await settle();
  assert.deepEqual(combatUpdates, [{[`flags.${ID}.revealedAc.Scene~s~Token~t1`]: true}], 'the key only, never an AC value');
  assert.doesNotMatch(JSON.stringify(combat.flags), /15/); P.__panel.cancel(); await settle();
  // another viewer, a player at "hit": the AC shows for the revealed target only
  game.user.isGM = false; store.set('targetVisibility', 'hit');
  game.user.targets = new Set([{document: {name: '[TEST] Ash Goblin', uuid: 'Scene.s.Token.t1'}, actor: gobActor}]);
  ctl = await rollAttack(mkActivity()); assert.match(html(), /AC 15/, 'revealed for the rest of the combat');
  store.set('autoRevealAc', false); assert.match(html(), /AC -/, 'the option off hides it again'); store.set('autoRevealAc', true);
  P.__panel.cancel(); await ctl.promise; await settle();
  // a player's own hit asks the GM client with the message and the target
  const asked = []; P.setRevealBridge(async d => { asked.push(d); return 'ok'; }); R.resetRevealMemory(); game.combat = null;
  ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; await settle();
  assert.deepEqual(asked, [{messageId: 'm1', targetUuid: 'Scene.s.Token.t1'}]); assert.match(html(), /AC 15/, 'this hit shows its AC at once');
  P.__panel.cancel(); await settle();
  // a miss reveals nothing; the option off asks nothing
  asked.length = 0; rolledDice = [3]; ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; await settle();
  assert.deepEqual(asked, []); assert.match(html(), /AC -/); P.__panel.cancel(); await settle();
  rolledDice = [15]; store.set('autoRevealAc', false); ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; await settle(); assert.deepEqual(asked, []); P.__panel.cancel(); await settle();
});
test('the Action marker: a dot on the facts line once, in combat only, set when an Action activity is used and read against the round', async () => {
  reset(); P.installAttackPanel();
  const actor = {id: 'a', name: '[TEST] Aldric Vane', statuses: new Set(), system: {}, items: new Map(), flags: {}, isOwner: true, update: async u => { actor.flags[ID] = {actionUsed: u[`flags.${ID}.actionUsed`]}; }};
  assert.equal(R.actionUsed(actor), null, 'no combat, no marker');
  game.combat = {id: 'c1', started: true, round: 2};
  assert.equal(R.actionUsed(actor), false);
  const a = mkActivity({}, actor); const ctl = await rollAttack(a);
  assert.equal((html().match(/agp-dot/g) ?? []).length, 1, 'shown once'); assert.doesNotMatch(html(), /agp-dot is-used/);
  hooks.get('dnd5e.postUseActivity')[0](a, {}, {}); await settle();
  assert.equal(R.actionUsed(actor), true); assert.match(html(), /agp-dot is-used/); assert.equal((html().match(/>Action</g) ?? []).length, 0, 'not repeated in the header');
  game.combat.round = 3; assert.equal(R.actionUsed(actor), false, 'a new round clears it without a write');
  P.__panel.cancel(); await ctl.promise;
});

test('auto-close: closes about 4 seconds after a finished roll, Keep open stops it, a miss closes too, a hit waiting for damage does not, the setting off never closes', async t => {
  reset(); P.installAttackPanel(); store.set('attackPanelRollChoice', 'both'); t.mock.timers.enable({apis: ['setTimeout']});
  let ctl = await rollAttack(mkActivity()); await click('agp-roll-both'); await ctl.promise;
  t.mock.timers.tick(10); await Promise.resolve(); P.__panel.syncCloser();
  assert.equal(P.currentSession().step, 'rolled'); assert.match(html(), /Closes in 4 s\./);
  t.mock.timers.tick(3900); assert.notEqual(P.currentSession(), null, 'not yet');
  t.mock.timers.tick(200); assert.equal(P.currentSession(), null, 'closed by itself'); assert.equal(P.__panel.window(), null, 'the window is closed');
  // Keep open
  ctl = await rollAttack(mkActivity()); await click('agp-roll-both'); await ctl.promise; P.__panel.syncCloser();
  P.__panel.action('agp-keep'); t.mock.timers.tick(10000); assert.equal(P.currentSession().step, 'rolled', 'kept open'); assert.match(html(), /Stays open until you close it\./);
  P.__panel.cancel();
  // menu open holds it; closing the menu lets it run
  ctl = await rollAttack(mkActivity()); await click('agp-roll-both'); await ctl.promise; P.__panel.syncCloser();
  P.__panel.action('agp-menu'); P.__panel.syncCloser(); t.mock.timers.tick(10000); assert.notEqual(P.currentSession(), null, 'held while the menu is open');
  P.__panel.action('agp-menu'); P.__panel.syncCloser(); t.mock.timers.tick(4100); assert.equal(P.currentSession(), null);
  // a miss is finished too; a hit after Roll attack only is not
  rolledDice = [3]; ctl = await rollAttack(mkActivity()); await click('agp-roll-both'); await ctl.promise; P.__panel.syncCloser(); assert.match(html(), /Missed: no damage rolled\. Closes in 4 s\./);
  t.mock.timers.tick(4100); assert.equal(P.currentSession(), null);
  rolledDice = [15]; store.set('attackPanelRollChoice', 'attack'); ctl = await rollAttack(mkActivity()); await click('agp-roll-attack'); await ctl.promise; P.__panel.syncCloser();
  t.mock.timers.tick(20000); assert.equal(P.currentSession().step, 'result', 'waits for Roll damage'); P.__panel.cancel();
  // the client setting off
  store.set('attackPanelAutoClose', false); store.set('attackPanelRollChoice', 'both'); P.__panel.closer.reset(); rolledDice = [15];
  ctl = await rollAttack(mkActivity()); await click('agp-roll-both'); await ctl.promise; P.__panel.syncCloser(); t.mock.timers.tick(20000);
  assert.equal(P.currentSession().step, 'rolled'); assert.doesNotMatch(html(), /Closes in/); P.__panel.cancel();
});
test('Done closes the panel at once (a finished roll) and a reroll in progress holds the timer', async t => {
  reset(); P.installAttackPanel(); t.mock.timers.enable({apis: ['setTimeout']}); rolledDice = [3];
  const actor = {id: 'a', name: 'A', statuses: new Set(), system: {attributes: {inspiration: true}}, items: new Map(), isOwner: true, update: async () => {}};
  let ctl = await rollAttack(mkActivity({}, actor)); await click('agp-roll-attack'); await ctl.promise; P.__panel.syncCloser();
  P.__panel.action('agp-reroll-open'); P.__panel.syncCloser(); t.mock.timers.tick(10000); assert.notEqual(P.currentSession(), null, 'the open reroll bar holds the timer');
  await P.__panel.action('agp-done'); assert.notEqual(P.currentSession(), null, '0.5.2: an open reroll bar and an undamaged hit are pending, so Done asks first (no dialog here: kept)');
  P.__panel.doneNow(); assert.equal(P.currentSession(), null);
});

/* ================= scroll and focus survive a re-render ================= */
test('swapContent keeps the body scroll position (also across steps) and the focused control, and falls back to the primary button', async () => {
  reset(); P.installAttackPanel();
  const ctl = await rollAttack(mkActivity());
  const mkEl = (attrs, extra = {}) => ({attributes: Object.entries(attrs).map(([name, value]) => ({name, value})), tagName: 'BUTTON', getAttribute: n => attrs[n], focused: false, focus() { this.focused = true; }, ...extra});
  let body = {scrollTop: 240}; const primary = mkEl({'data-action': 'agp-roll-both', 'data-agp-primary': ''});
  const content = {innerHTML: '', dataset: {}, listeners: [], addEventListener(n, f) { this.listeners.push(n); }, contains: el => el === fold || el === gone, querySelector(sel) { if (sel === '.agp-scroll') return body; if (sel.includes('data-agp-primary')) return primary; if (sel.includes('data-action="agp-fold"')) return foldNext; return null; }, querySelectorAll: () => []};
  const fold = mkEl({'data-action': 'agp-fold'}), foldNext = mkEl({'data-action': 'agp-fold'}), gone = mkEl({'data-action': 'agp-removed'});
  globalThis.document = {activeElement: fold};
  const old = body; body = {scrollTop: 0}; // the new markup starts at the top
  const newBody = body;
  content.querySelector = sel => { if (sel === '.agp-scroll') return content.phase === 'after' ? newBody : old; if (sel.includes('data-agp-primary')) return primary; if (sel.includes('agp-fold')) return foldNext; return null; };
  content.phase = 'before';
  const realInner = Object.getOwnPropertyDescriptor(content, 'innerHTML');
  Object.defineProperty(content, 'innerHTML', {set(v) { content.phase = 'after'; }, get: () => ''});
  P.__panel.swapContent(content, '<div class="agp-scroll"></div>');
  assert.equal(newBody.scrollTop, 240, 'the scroll position is where it was'); assert.equal(foldNext.focused, true, 'the focus went back to the same control');
  // the focused control is gone: the primary button takes it
  content.phase = 'before'; newBody.scrollTop = 0; old.scrollTop = 55; document.activeElement = gone; primary.focused = false;
  P.__panel.swapContent(content, '<div class="agp-scroll"></div>');
  assert.equal(newBody.scrollTop, 55); assert.equal(primary.focused, true);
  delete globalThis.document; P.__panel.cancel(); await ctl.promise;
});
test('a real update through the panel (a menu toggle) goes through the same swap and a typed Situational Bonus keeps its caret by updating the tiles in place', async () => {
  reset(); P.installAttackPanel();
  const ctl = await rollAttack(mkActivity()); const s = P.currentSession();
  const before = html();
  P.__panel.action('agp-menu'); assert.match(html(), /role="menu"/); assert.match(before, /aria-expanded="false"/);
  P.__panel.action('agp-menu'); assert.doesNotMatch(html(), /role="menu"/);
  const src = (await import('node:fs')).readFileSync(new URL('../scripts/attack-panel.mjs', import.meta.url), 'utf8');
  assert.match(src, /function refreshTiles/); assert.match(src, /tiles\.outerHTML/);
  P.__panel.cancel(); await ctl.promise;
});

/* ================= keyboard, kit, wording ================= */
test('everything clickable is a real button; icon buttons are labelled; no status words; reduced motion is respected', async () => {
  reset(); P.installAttackPanel();
  const ctl = await rollAttack(mkActivity()); const s = P.currentSession(); s.ui.fold = true; s.ui.menu = true; s.ui.hist = true;
  const h = html();
  assert.doesNotMatch(h, /<(div|span|a|i)[^>]*(onclick|role="button")/);
  for (const m of h.matchAll(/<button type="button"[^>]*aria-label="([^"]+)"/g)) assert.ok(m[1]);
  // 0.9.0: no header close (the window close and the footer Cancel remain); the footer status is one line with the full text in a tooltip.
  assert.doesNotMatch(h, /data-action="agp-close"/); assert.match(h, /data-action="agp-history" aria-label="History"/);
  assert.match(h, /data-agp-status data-tooltip="[^"]+" data-tooltip-class="ag-tooltip">/);
  const css0 = (await import('node:fs')).readFileSync(new URL('../styles/combat-rolls.css', import.meta.url), 'utf8');
  assert.match(css0, /\.agp-ft-s \{[^}]*white-space:nowrap;overflow:hidden;text-overflow:ellipsis/);
  assert.match(h, /role="dialog" aria-label="History"/); assert.match(h, /aria-haspopup="menu"/);
  const src = ['attack-panel', 'surface-core', 'surface-view', 'visibility-core', 'reveal', 'target-facts'].map(f => ID && String((await_read(f)))).join('\n');
  assert.doesNotMatch(src.replace(/\/\*[\s\S]*?\*\//g, ''), /\b(Alpha|Beta|Preview)\b/);
  const css = (await import('node:fs')).readFileSync(new URL('../styles/combat-rolls.css', import.meta.url), 'utf8');
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*agp--surface/);
  P.__panel.cancel(); await ctl.promise;
});
function await_read(f) { return globalThis.process.getBuiltinModule('node:fs').readFileSync(new URL(`../scripts/${f}.mjs`, import.meta.url), 'utf8'); }

test('0.5.3: Advantage / Normal / Disadvantage is on the attack face outside the fold, once, and clicking it changes the mode', async () => {
  reset(); P.installAttackPanel();
  game.user.targets = new Set([{document: {name: '[TEST] Ash Goblin', uuid: 'Scene.s.Token.t1'}, actor: gobActor}]);
  const ctl = await rollAttack(mkActivity()); const s = P.currentSession();
  const face = html();
  assert.match(face, /class="agp-quick"/, 'a quick mode row on the attack face');
  assert.equal((face.match(/data-agp-mode=/g) ?? []).length, 3, 'three choices, once (the closed fold does not repeat them)');
  const beforeFold = face.indexOf('agp-quick'), foldAt = face.indexOf('agp-fold');
  assert.ok(beforeFold > -1 && foldAt > beforeFold, 'the row comes before the Roll options fold');
  s.ui.fold = true;
  assert.equal((html().match(/data-agp-mode=/g) ?? []).length, 3, 'an open fold does not repeat the mode choices');
  P.__panel.cancel(); await ctl.promise;
});
