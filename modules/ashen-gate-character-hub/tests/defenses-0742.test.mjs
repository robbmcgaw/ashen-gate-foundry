/**
 * 0.74.2: the Overview's Defenses block and the two-column Professions grid. Mocked Foundry and dnd5e stand-ins: these prove
 * the data builder, the markup, the permission gating and the CSS text, not dnd5e's real trait preparation or its windows.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import {defensesData} from '../scripts/data.mjs';
import {defensesBox, professionsBox, TABS} from '../scripts/views.mjs';
import {openConfig, CONFIGS} from '../scripts/configure.mjs';
import {configChoices} from '../scripts/character.mjs';
import {ACTIONS} from '../scripts/sheet.mjs';
import {VERSION} from '../scripts/constants.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const CSS = fs.readFileSync(new URL('../styles/character-hub.css', import.meta.url), 'utf8');
const text = html => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const LEDGER = {active: true, api: {getProfessions: () => [{professionId: 'P1', name: '[TEST] Herbalism', level: 3, tier: 'Apprentice'}, {professionId: 'P2', name: '[TEST] A very long profession name indeed', level: 1}]}};

function setup(traits, {user = users.owner, modules = {}} = {}) {
  installGlobals({user, modules});
  const dt = n => ({label: n[0].toUpperCase() + n.slice(1), icon: `systems/dnd5e/icons/svg/damage/${n}.svg`, ...(['bludgeoning', 'piercing', 'slashing'].includes(n) ? {isPhysical: true} : {})});
  Object.assign(globalThis.CONFIG.DND5E, {
    damageTypes: Object.fromEntries(['fire', 'cold', 'necrotic', 'bludgeoning', 'piercing', 'slashing'].map(n => [n, dt(n)])),
    itemProperties: {mgc: {label: 'Magical'}, sil: {label: 'Silvered'}}
  });
  const labels = [];
  globalThis.dnd5e = {documents: {Trait: {keyLabel: (key, {trait}) => { labels.push([trait, key]); return `dnd5e:${trait}:${key}`; }}}, applications: {actor: {}}};
  const actor = makeActor({system: {traits}});
  return {actor, labels};
}
const FULL = {dr: {value: new Set(['fire', 'bludgeoning']), bypasses: new Set(['mgc']), custom: 'Radiant from fiends; Poison'}, di: {value: new Set(['necrotic']), bypasses: new Set(), custom: ''},
  dv: {value: new Set(['cold']), bypasses: new Set(), custom: ''}, ci: {value: new Set(['poisoned']), custom: 'Exhaustion while raging'}, dm: {amount: {fire: '-2', cold: ''}, bypasses: new Set()}};

test('builder: resistances, immunities, vulnerabilities, condition immunities, custom text and bypasses', () => {
  const {actor, labels} = setup(FULL);
  const g = Object.fromEntries(defensesData(actor).map(x => [x.key, x]));
  assert.deepEqual(Object.keys(g), ['dr', 'di', 'dv', 'dm', 'ci'], 'stable order; the empty cold amount is skipped');
  assert.deepEqual(g.dr.items.map(i => i.label), ['dnd5e:dr:fire', 'dnd5e:dr:bludgeoning', 'Radiant from fiends', 'Poison'], 'dnd5e labels first, then custom strings split on ;');
  assert.equal(g.dr.items[0].icon, 'systems/dnd5e/icons/svg/damage/fire.svg');
  assert.deepEqual(g.dr.items[0].bypass, [], 'bypass wording only on physical types');
  assert.equal(g.dr.items[1].bypass.length, 1);
  assert.match(g.dr.items[1].bypass[0], /Magical/);
  assert.equal(g.ci.items[0].icon, '', 'no damage icon on conditions');
  assert.equal(g.ci.items[1].label, 'Exhaustion while raging');
  assert.ok(labels.some(([t, k]) => t === 'ci' && k === 'poisoned'), 'Trait.keyLabel is used with the trait name');
});

test('builder: falls back to the CONFIG label when dnd5e Trait is missing; handles arrays; petrified shows All Damage', () => {
  const {actor} = setup({dr: {value: ['fire'], bypasses: [], custom: ''}});
  delete globalThis.dnd5e;
  assert.equal(defensesData(actor)[0].items[0].label, 'Fire');
  actor.hasConditionEffect = k => k === 'petrification';
  assert.deepEqual(defensesData(actor)[0].items.map(i => i.label), ['All Damage']);
});

test('builder: damage modifiers show their signed amount', () => {
  const {actor} = setup({dm: {amount: {fire: -2, cold: 1}, bypasses: new Set()}});
  const dm = defensesData(actor).find(x => x.key === 'dm');
  assert.deepEqual(dm.items.map(i => i.label), ['dnd5e:dr:fire −2', 'dnd5e:dr:cold +1']);
});

test('empty groups are hidden and no defenses means no block (no empty heading)', () => {
  const {actor} = setup({dr: {value: new Set(), custom: ''}, di: {value: new Set(['fire']), custom: ''}});
  assert.deepEqual(defensesData(actor).map(x => x.key), ['di']);
  const html = defensesBox(actor);
  assert.match(html, /Damage Immunities/); assert.doesNotMatch(html, /Damage Resistances|Vulnerabilities|Condition Immunities/);
  const none = setup({dr: {value: new Set()}, di: {value: new Set()}, ci: {value: new Set()}}).actor;
  assert.equal(defensesBox(none), '');
  assert.equal(defensesBox(makeActor()), '', 'no traits at all');
});

test('markup: text names, icons are decorative, real Configure buttons only for owners', () => {
  const {actor} = setup(FULL);
  const own = defensesBox(actor, false), ro = defensesBox(actor, true);
  assert.match(own, /Defenses/); assert.match(text(own), /Bypassed by Magical Sources|Magical/);
  assert.match(own, /<img class="agch-def__icon" src="systems\/dnd5e\/icons\/svg\/damage\/fire\.svg" alt="" aria-hidden="true">/);
  assert.match(own, /<button type="button"[^>]*data-action="configure-trait" data-trait="dr"[^>]*aria-label="Configure Damage Resistances…"/);
  assert.match(own, /data-config="trait" data-config-key="ci"/);
  assert.equal((own.match(/data-action="configure-trait"/g) ?? []).length, 5);
  assert.doesNotMatch(ro, /configure-trait|data-config=/, 'observers: read only');
  assert.match(text(ro), /dnd5e:dr:fire/);
});

test('Overview tab holds Defenses between Proficiencies and Professions; no new visibility part', () => {
  const {actor} = setup(FULL, {modules: {'ashen-gate-profession-ledger': LEDGER}});
  const html = TABS.find(t => t.id === 'overview').render({actor, editable: true});
  const at = s => html.indexOf(s);
  assert.ok(at('>Proficiencies<') > 0 && at('>Proficiencies<') < at('>Defenses<') && at('>Defenses<') < at('>Professions<'), 'order');
  assert.deepEqual(TABS.find(t => t.id === 'overview').parts, ['overview']);
});

test('configure gating: owner opens DamagesConfig / TraitsConfig, observer is refused', async () => {
  const {actor} = setup(FULL);
  const opened = [];
  class Damages { constructor(o) { opened.push(['Damages', o]); } async render() { return this; } }
  class Traits { constructor(o) { opened.push(['Traits', o]); } async render() { return this; } }
  globalThis.dnd5e = {applications: {actor: {DamagesConfig: Damages, TraitsConfig: Traits}}};
  assert.equal((await openConfig(actor, 'trait', 'dr')).ok, true);
  assert.equal((await openConfig(actor, 'trait', 'ci')).ok, true);
  assert.deepEqual(opened.map(o => [o[0], o[1].trait]), [['Damages', 'dr'], ['Traits', 'ci']]);
  assert.equal(opened[1][1].position.width, 400);
  assert.equal(opened[0][1].document, actor);
  installGlobals({user: users.observer});
  const refused = await openConfig(actor, 'trait', 'dv');
  assert.equal(refused.ok, false); assert.equal(opened.length, 2);
  assert.ok(CONFIGS.trait);
  const calls = [];
  globalThis.dnd5e = {applications: {actor: {DamagesConfig: class { constructor(o) { calls.push(o.trait); } async render() { return this; } }}}};
  installGlobals({user: users.owner});
  await ACTIONS['configure-trait']({document: actor}, {dataset: {trait: 'di'}});
  assert.deepEqual(calls, ['di']);
});

test('the ⋯ Configure… list names each defense group', () => {
  const {actor} = setup(FULL);
  const vals = configChoices(actor).map(c => c.value);
  for (const k of ['dr', 'di', 'dv', 'dm', 'ci']) assert.ok(vals.includes(`trait:${k}`), k);
  assert.ok(configChoices(actor).some(c => c.label === 'Defenses: Condition immunities'));
});

test('Professions box: still one real button, same content and labels, wrapped in a container', () => {
  const {actor} = setup({}, {modules: {'ashen-gate-profession-ledger': LEDGER}});
  const box = professionsBox(actor);
  assert.match(box, /<div class="agch-profwrap"><button type="button" class="agch-profbox"[^>]*data-action="ag-jump"[^>]*aria-label="Professions: /);
  assert.equal((box.match(/<button type="button" class="agch-profbox"/g) ?? []).length, 1, 'one profession button');
  assert.equal((box.match(/<button /g) ?? []).length, 2, 'only the section toggle besides it: no button inside the cells');
  assert.match(box, /<span class="agch-profbox__name">\[TEST\] Herbalism - Apprentice - Level 3<\/span>/);
  assert.match(box, /<span class="agch-profbox__name">\[TEST\] A very long profession name indeed - Level \d<\/span>/);
  assert.match(box, /data-tooltip="Show Ashen Gate → Professions"/);
});

test('Professions CSS: one column, names wrap, tighter rows', () => {
  assert.doesNotMatch(CSS, /agch-profbox \{[^}]*grid-template-columns/);
  assert.match(CSS, /\.agch-profbox__name \{[^}]*overflow-wrap: break-word/);
  const row = CSS.match(/\.agch-profbox__row \{[^}]*\}/)[0];
  assert.match(row, /padding: var\(--ag-space-1\) var\(--ag-space-3\)/); assert.doesNotMatch(row, /nowrap|text-overflow|overflow: hidden/);
  assert.match(CSS, /\.agch-def__item \{[^}]*overflow-wrap: anywhere/);
});

test('version strings', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(VERSION, MODULE_VERSION); assert.equal(m.version, MODULE_VERSION);
  assert.match(m.download, new RegExp(String.raw`ashen-gate-character-hub-v${MODULE_VERSION_RE}\/ashen-gate-character-hub\.zip$`));
});
