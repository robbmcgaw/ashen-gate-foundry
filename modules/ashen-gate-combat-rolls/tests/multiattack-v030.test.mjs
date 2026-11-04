// 0.3.0 Multiattack. Mocked Foundry and a mocked dnd5e pipeline: Activity#use is a spy that opens the attack roll the way dnd5e does. These prove our logic and wiring,
// NOT dnd5e's real behaviour or the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../scripts/multiattack-core.mjs';
import {validMultiattack} from '../scripts/ag-rules-contracts.mjs';

const BS = 'ashen-gate-battle-sim';
const singles = [{name: 'Bone Slam', key: 'i1', avg: 14}, {name: 'Rattle Claw', key: 'i2', avg: 7}, {name: 'Gaze', key: 'i3', avg: 3}];
const feature = flag => ({flags: {[BS]: {multiattack: flag}}, getFlag() { throw Error('getFlag must never be called'); }});

/* ================= pure ================= */
test('the flag is read as a plain property, never with getFlag; absent or invalid gives no step', () => {
  const flag = {options: [[{attack: 'Bone Slam', count: 2}, {attack: 'Rattle Claw', count: 1}]]};
  assert.deepEqual(M.readFlag(feature(flag)), flag);
  assert.equal(M.multiattackOptions(feature(undefined), singles), null, 'absent');
  assert.equal(M.multiattackOptions({}, singles), null); assert.equal(M.multiattackOptions(null, singles), null);
  for (const bad of [{options: []}, {options: [[]]}, {options: [[{attack: 'Bone Slam', count: 0}]]}, {options: [[{attack: 'Bone Slam', count: 9}]]}, {options: [[{attack: '', count: 1}]]}, {options: 'x'}, 'x', 7]) {
    assert.equal(validMultiattack(bad), false); assert.equal(M.multiattackOptions(feature(bad), singles), null, JSON.stringify(bad));
  }
  assert.equal(M.multiattackOptions(feature({options: [[{attack: 'Nothing Here', count: 1}]]}), singles), null, 'every variant names an attack the creature lacks');
});
test('multiattackOptions: labels, "any" combinations, a missing attack drops only its variant and is named', () => {
  const o = M.multiattackOptions(feature({options: [[{attack: 'Bone Slam', count: 2}, {attack: 'Rattle Claw', count: 1}], [{attack: 'Gaze', count: 1}], [{attack: 'Ghost', count: 1}]]}), singles);
  assert.deepEqual(o.options.map(x => x.label), ['Bone Slam x2, Rattle Claw x1', 'Gaze x1']); assert.deepEqual(o.missing, ['Ghost']);
  assert.deepEqual(o.options[0].attacks.map(a => a.name), ['Bone Slam', 'Bone Slam', 'Rattle Claw']);
  const any = M.multiattackOptions(feature({options: [[{any: ['Bone Slam', 'Rattle Claw'], count: 2}]]}), singles);
  assert.deepEqual(any.options.map(x => x.label), ['Bone Slam x2', 'Rattle Claw x2', 'Bone Slam x1, Rattle Claw x1']);
  assert.equal(M.multiattackOptions(feature({options: [[{any: '*', count: 1}]]}), singles).options.length, 3);
});
test('the run: pick, start with a target for each attack, record, skip, summary, sequence and footer', () => {
  const o = M.multiattackOptions(feature({options: [[{attack: 'Bone Slam', count: 2}, {attack: 'Rattle Claw', count: 1}], [{attack: 'Gaze', count: 1}]]}), singles);
  const run = M.newRun(o);
  assert.equal(M.canStart(run), false, 'two options: pick one first'); assert.equal(M.footerForRun(run).primary.disabled, true);
  run.chosen = 0; assert.equal(M.canStart(run), true); assert.equal(M.footerForRun(run).primary.label, 'Start Multiattack');
  assert.equal(M.startRun(run, 'T1'), true); assert.equal(run.phase, 'between'); assert.deepEqual(run.attacks.map(a => a.target), ['T1', 'T1', 'T1']);
  assert.equal(M.setTarget(run, 2, 'T2'), true); assert.equal(run.attacks[1].target, 'T2');
  assert.equal(M.footerForRun(run).primary.label, 'Roll Bone Slam (1 of 3)'); assert.deepEqual(M.footerForRun(run).menu.map(m => m.label), ['Roll all remaining attacks', 'Skip this attack']);
  assert.equal(M.finishCurrent(run, {outcome: 'hit', total: 22, damage: 15}), true);
  assert.equal(run.attacks[0].text, 'Hit · 15'); assert.equal(M.setTarget(run, 1, 'T9'), false, 'a rolled attack keeps its target');
  assert.equal(M.skipCurrent(run), true); assert.equal(run.attacks[1].text, 'Skipped');
  assert.deepEqual(M.footerForRun(run).menu.map(m => m.label), ['Skip this attack'], 'the last one: nothing left to roll all');
  M.finishCurrent(run, {outcome: 'miss', total: 12}); assert.equal(run.phase, 'done'); assert.equal(run.attacks[2].text, 'Miss · 12');
  assert.equal(M.summary(run), '1 of 2 hit, 15 damage'); assert.deepEqual(M.sequence(run).map(x => x.state), ['done', 'skipped', 'done']);
  assert.equal(M.footerForRun(run).primary.label, 'Done');
});

/* ================= wiring ================= */
const ID = 'ashen-gate-combat-rolls';
const clone = v => Array.isArray(v) ? v.map(clone) : (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v;
const deep = (a, b) => { for (const [k, v] of Object.entries(b ?? {})) a[k] = (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype && a[k] && typeof a[k] === 'object') ? deep(a[k], v) : v; return a; };
const hooks = new Map();
globalThis.Hooks = {on: (n, f) => { hooks.set(n, [...(hooks.get(n) ?? []), f]); }, call: (n, ...a) => { for (const f of hooks.get(n) ?? []) if (f(...a) === false) return false; return true; }, callAll: (n, ...a) => { for (const f of hooks.get(n) ?? []) f(...a); }};
class FakeApp { constructor(o = {}) { this.options = o; this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; this._onClose({}); } _onClose() {} }
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}, utils: {deepClone: clone, mergeObject: (a, b) => deep(clone(a), b)}};
const store = new Map();
globalThis.game = {system: {id: 'dnd5e'}, user: {id: 'u1', targets: new Set(), isGM: false}, i18n: {localize: k => k}, users: [], messages: new Map(), combat: null,
  settings: {register: (ns, k, o) => store.set(k, o.default), get: (ns, k) => store.get(k), set: async (ns, k, v) => { store.set(k, v); }}};
let rolledDice = [15];
class FakeD20 {
  static fromConfig(c) { const r = new FakeD20(); r.options = {...c.options}; r.parts = c.parts; r.data = c.data; r.formula = '1d20 + 6'; return r; }
  async evaluate() { const n = Math.max(...rolledDice); this.d20 = {total: n, results: rolledDice.map(v => ({result: v, active: v === n}))}; this.total = n + 6; this.isCritical = n >= 20; this.isFumble = n === 1; }
}
class FakeDamage { static fromConfig(c) { const r = new FakeDamage(); r.options = {...c.options}; r.data = c.data; r.parts = c.parts; r.formula = c.parts.join(' + '); r.total = 9; r.isCritical = c.options.isCritical === true; return r; } }
class AttackDlg { static async configure() { return ['dnd5e-attack']; } }
class DamageDlg { static async configure() { return ['dnd5e-damage']; } }
globalThis.dnd5e = {applications: {dice: {AttackRollConfigurationDialog: AttackDlg, DamageRollConfigurationDialog: DamageDlg}}};
globalThis.CONFIG = {Dice: {D20Roll: Object.assign(FakeD20, {DefaultConfigurationDialog: AttackDlg}), DamageRoll: FakeDamage, BasicRoll: {getMessageMode: () => 'public'}},
  ChatMessage: {modes: {public: {label: 'Public'}}}, DND5E: {damageTypes: {slashing: {label: 'Slashing'}}, healingTypes: {}, conditionTypes: {}}, statusEffects: []};
const P = await import('../scripts/attack-panel.mjs');
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setImmediate(r)); };
console.warn = () => {};
const targeted = [];
const tokens = {T1: {name: 'Mira', object: {setTarget: (...a) => targeted.push(['T1', ...a])}}, T2: {name: 'Aldric', object: {setTarget: (...a) => targeted.push(['T2', ...a])}}};
globalThis.fromUuidSync = uuid => tokens[uuid] ?? null;
const uses = [];
function mkCreature(flag, {useBehaviour} = {}) {
  const actor = {id: 'a1', name: '[TEST] Grave Warden', statuses: new Set(), system: {}, isOwner: true, items: new Map()};
  const mk = (id, name, extra = {}) => {
    const item = {id, name, actor, type: 'feat', system: {properties: new Set(), range: {}, activities: new Map()}};
    const activity = {type: 'attack', name, item, actor, id: `act-${id}`, damage: {parts: [1]}, criticalThreshold: 20, getActionType: () => 'mwak', activation: {type: 'action'},
      getDamageConfig: cfg => ({...cfg, rolls: [{parts: ['2d8', '5'], data: {}, options: {type: 'slashing', types: ['slashing']}}]}),
      async rollDamage(cfg, dlg, msg) {
        const config = {...cfg, ...activity.getDamageConfig(cfg), subject: activity, hookNames: ['damage', ''], critical: {}};
        const dialog = {options: {buildConfig: (p, c) => c}, ...dlg}; const message = {data: {}, ...msg};
        Hooks.call('dnd5e.preRollDamageV2', config, dialog, message);
        return await (dialog.applicationClass ?? DamageDlg).configure(config, dialog, message);
      },
      use: async () => { uses.push(name); if (useBehaviour === 'refuse') return undefined; return await rollAttack(activity); }, ...extra};
    item.system.activities.set(activity.id, activity); actor.items.set(id, item); return {item, activity};
  };
  mk('i1', 'Bone Slam'); mk('i2', 'Rattle Claw');
  const multi = mk('i0', 'Multiattack'); multi.item.type = 'feat'; multi.item.flags = flag === undefined ? {} : {[BS]: {multiattack: flag}};
  multi.activity.type = 'utility';
  return {actor, multi};
}
/** Mimics the attack roll dnd5e starts inside Activity#use; resolves when the player has rolled (or closed the panel). */
async function rollAttack(activity) {
  const config = {subject: activity, hookNames: ['attack', ''], rolls: [{parts: ['@mod'], data: {}, options: {}}]};
  const dialog = {applicationClass: AttackDlg, options: {abilityOptions: [], ammunitionOptions: [], attackModeOptions: [], masteryOptions: [], buildConfig: () => {}}};
  const message = {data: {flavor: 'x', speaker: {}, system: {targets: []}}};
  Hooks.call('dnd5e.preRollAttackV2', config, dialog, message);
  const rolls = await dialog.applicationClass.configure(config, dialog, message);
  if (!rolls.length) return rolls;
  for (const r of rolls) await r.evaluate();
  const msg = {id: 'm1', author: {id: 'u1'}, speaker: {}, rolls, system: {targets: [{name: 'Mira', ac: 15, token: 'T1', actor: 'x'}], origin: {id: 'card1'}}};
  rolls.forEach(r => { r.parent = msg; });
  Hooks.callAll('dnd5e.postRollAttack', rolls, {subject: activity});
  return rolls;
}
const reset = () => { P.resetForTests(); hooks.clear(); store.clear(); P.registerAttackPanelSettings(); game.user.targets = new Set(); game.user.isGM = false; rolledDice = [15]; uses.length = 0; targeted.length = 0; };
const html = () => P.__panel.html();
const click = async (a, el) => { const r = P.__panel.action(a, el); await settle(); return r; };
const flag2 = {options: [[{attack: 'Bone Slam', count: 2}, {attack: 'Rattle Claw', count: 1}]]};
const useMulti = async (c, usageConfig = {}) => { Hooks.callAll('dnd5e.postUseActivity', c.multi.activity, usageConfig, {}); await settle(); };

test('using a flagged Multiattack opens the step; the single option is preselected; Start makes the sequence with a target select for each attack', async () => {
  reset(); P.installAttackPanel(); const c = mkCreature(flag2);
  game.user.targets = new Set([{document: {name: 'Mira', uuid: 'T1'}}, {document: {name: 'Aldric', uuid: 'T2'}}]);
  await useMulti(c);
  let s = P.currentSession(); assert.equal(s.kind, 'multi'); assert.equal(s.run.phase, 'pick');
  assert.match(html(), /Choose how to attack/); assert.match(html(), /Bone Slam x2, Rattle Claw x1/); assert.match(html(), /role="radio"[^>]*aria-checked="true"/);
  assert.match(html(), /data-agp-primary[^>]*>Start Multiattack</); assert.doesNotMatch(html(), /data-agp-primary[^>]*disabled/);
  await click('agp-multi-start');
  assert.equal(s.run.phase, 'between'); const h = html();
  assert.match(h, /data-agp-primary[^>]*>Roll Bone Slam \(1 of 3\)</); assert.equal((h.match(/data-agp-multi-target=/g) ?? []).length, 3, 'a target for each attack');
  assert.match(h, /aria-label="Multiattack"/); assert.match(h, /3\. Rattle Claw/); assert.equal(uses.length, 0, 'nothing is used until the player rolls');
  P.__panel.cancel(); await settle();
});
test('each attack calls Activity#use once on the click; the attack opens linked to the run; Next attack returns to the sequence', async () => {
  reset(); P.installAttackPanel(); const c = mkCreature(flag2); game.user.targets = new Set([{document: {name: 'Mira', uuid: 'T1'}}, {document: {name: 'Aldric', uuid: 'T2'}}]);
  await useMulti(c); await click('agp-multi-start');
  P.__panel.multi.target(2, 'T2');
  const roll1 = click('agp-multi-roll'); await settle();
  assert.deepEqual(uses, ['Bone Slam'], 'one use for the first attack'); assert.deepEqual(targeted[0].slice(0, 3), ['T1', true, {releaseOthers: true, groupSelection: true}]);
  let s = P.currentSession(); assert.equal(s.kind, 'attack'); assert.ok(s.multi, 'linked to the run'); assert.match(html(), /aria-label="Multiattack"/); assert.match(html(), /1\. Bone Slam <span class="ag-badge ag-badge--accent">Next/);
  await click('agp-roll-both'); await roll1; await settle();
  assert.equal(s.step, 'rolled'); assert.match(html(), /data-agp-primary[^>]*>Next attack</);
  assert.equal(P.currentSession(), s, 'no auto-close inside a Multiattack'); P.__panel.closer.reset();
  await click('agp-multi-next');
  s = P.currentSession(); assert.equal(s.kind, 'multi'); assert.equal(s.run.cursor, 1); assert.match(html(), /1\. Bone Slam <strong>Hit · 9<\/strong>/); assert.match(html(), /Roll Bone Slam \(2 of 3\)/);
  const roll2 = click('agp-multi-roll'); await settle();
  assert.deepEqual(uses, ['Bone Slam', 'Bone Slam'], 'one use per attack, never two for the same click'); assert.deepEqual(targeted.at(-1).slice(0, 1), ['T2'], 'the second attack targets Aldric');
  assert.equal(P.__panel.multi.run.pending.n, 2); const again = await P.__panel.multi.rollCurrent(); assert.equal(again, false, 'a second click while one is pending does nothing'); assert.equal(uses.length, 2);
  rolledDice = [3]; await click('agp-roll-both'); await roll2; await settle();
  assert.equal(P.currentSession().attack.hit.overall, 'miss'); assert.match(html(), /Damage not rolled because the attack missed/);
  await click('agp-multi-next'); assert.match(html(), /2\. Bone Slam <strong>Miss · 9<\/strong>/);
  P.__panel.cancel(); await settle();
});
test('Roll all remaining attacks: each remaining attack is used once, rolled without stopping, and the run ends with a summary that closes by itself', async t => {
  reset(); P.installAttackPanel(); const c = mkCreature(flag2); game.user.targets = new Set([{document: {name: 'Mira', uuid: 'T1'}}]);
  await useMulti(c); await click('agp-multi-start');
  P.__panel.action('agp-menu'); assert.match(html(), /Roll all remaining attacks/); assert.match(html(), /Skip this attack/);
  await click('agp-multi-all'); await settle(); await settle();
  assert.deepEqual(uses, ['Bone Slam', 'Bone Slam', 'Rattle Claw'], 'three attacks, three uses, none repeated');
  const s = P.currentSession(); assert.equal(s.kind, 'multi'); assert.equal(s.run.phase, 'done');
  assert.match(html(), /MULTIATTACK DONE: 3 OF 3 HIT, 27 DAMAGE/); assert.match(html(), /data-agp-primary[^>]*>Done</);
  t.mock.timers.enable({apis: ['setTimeout']}); P.__panel.closer.reset(); P.__panel.syncCloser(); assert.match(html(), /Closes in 4 s\./);
  t.mock.timers.tick(4100); assert.equal(P.currentSession(), null); assert.equal(P.__panel.multi.active(), null);
});
test('skip: the attack is marked skipped and never used; an invalid, absent, bypassed or foreign Multiattack opens nothing and the feature works as before', async () => {
  reset(); P.installAttackPanel(); let c = mkCreature(flag2); await useMulti(c); await click('agp-multi-start');
  P.__panel.action('agp-multi-skip'); assert.equal(P.__panel.multi.run.attacks[0].status, 'skipped'); assert.match(html(), /1\. Bone Slam <strong>Skipped<\/strong>/); assert.deepEqual(uses, []);
  P.__panel.cancel(); await settle(); assert.equal(P.currentSession(), null);
  for (const flag of [undefined, {options: []}, {options: [[{attack: 'Ghost', count: 1}]]}, 'nonsense']) { c = mkCreature(flag); await useMulti(c); assert.equal(P.currentSession(), null, JSON.stringify(flag)); }
  c = mkCreature(flag2); await useMulti(c, {agPanel: 'battle-sim'}); assert.equal(P.currentSession(), null, 'the Battle Sim bypass');
  c.actor.isOwner = false; await useMulti(c); assert.equal(P.currentSession(), null, 'not the owner');
  c.actor.isOwner = true; store.set('attackPanelEnabled', false); await useMulti(c); assert.equal(P.currentSession(), null, 'the panel is off');
});
test('a use dnd5e refuses quietly (no ammunition) says so after a short wait and leaves the attack to try again or skip', async t => {
  reset(); P.installAttackPanel(); const c = mkCreature(flag2, {useBehaviour: 'refuse'}); await useMulti(c); await click('agp-multi-start');
  t.mock.timers.enable({apis: ['setTimeout']});
  await P.__panel.multi.rollCurrent(); assert.deepEqual(uses, ['Bone Slam']); assert.match(html(), /Waiting for dnd5e/);
  t.mock.timers.tick(1600); assert.match(html(), /Bone Slam was not rolled: dnd5e did not start the attack/); assert.equal(P.__panel.multi.run.pending, null);
  assert.match(html(), /data-agp-primary[^>]*>Roll Bone Slam \(1 of 3\)</, 'can be tried again'); assert.equal(P.__panel.multi.run.attacks[0].status, 'pending');
  P.__panel.cancel();
});
test('the Multiattack step has no GM-only data and Activity#use is called only from the Multiattack flow', async () => {
  const fs = await import('node:fs');
  const panel = fs.readFileSync(new URL('../scripts/attack-panel.mjs', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(panel, /\.use\(/, 'the single-attack panel never calls use');
  const flow = fs.readFileSync(new URL('../scripts/multiattack.mjs', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal((flow.match(/\.use\(/g) ?? []).length, 1, 'exactly one call site, on the player\'s click');
  assert.doesNotMatch(flow + fs.readFileSync(new URL('../scripts/multiattack-core.mjs', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''), /getFlag/);
  assert.equal(fs.readFileSync(new URL('../scripts/ag-rules-multiattack.mjs', import.meta.url), 'utf8').includes('RULES_REVISION'), true, 'the shared file is used as it is');
});
