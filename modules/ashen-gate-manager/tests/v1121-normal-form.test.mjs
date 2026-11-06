// 0.112.2: dnd5e's own normalisation of a document (a legacy field it drops, a number it stores as text) is not a GM edit.
// The shapes below are what the live Forge-like harness showed (dnd5e 6.0.6): feature Items lose system.activation.type/cost, an activity's
// range.value comes back as text, a loot Item loses system.rarity. The document factory here mimics that; a real edit still shows.
import test from 'node:test';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {MODULE_ID, exportedFields} from '../scripts/core.js';
import {sourceMetadata} from '../scripts/source-projection.mjs';
import {buildSyncSet, makeSnapshot, nameIndex, planSync, SYNC_PHRASE} from '../scripts/sync.js';
import {executeSync, buildSyncBackup} from '../scripts/sync-apply.js';
import {syncView} from '../scripts/sync-view.js';
import {itemKeys, ITEM_FLAG, ACTOR_ITEMS_FLAG, planActor as planImportActor} from '../scripts/actor-update.js';
import {keptLabel, keptValue, replacementSummary, replacementText} from '../scripts/kept-edits.js';

const GM = {isGM: true}, clone = v => structuredClone(v), isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const read = rel => fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
function expand(obj) { const out = {}; for (const [k, v] of Object.entries(obj)) { const keys = k.split('.'); let o = out; for (const part of keys.slice(0, -1)) o = o[part] ??= {}; o[keys.at(-1)] = isObj(v) ? assign(o[keys.at(-1)] ?? {}, expand(v)) : clone(v); } return out; }
function assign(a, b) { for (const [k, v] of Object.entries(b)) a[k] = isObj(v) && isObj(a[k]) ? assign(a[k], v) : clone(v); return a; }
function merge(a, b) { for (const [k, v] of Object.entries(b)) { if (k.startsWith('-=')) { delete a[k.slice(2)]; continue; } a[k] = isObj(v) && isObj(a[k]) ? merge(a[k], v) : isObj(v) ? merge({}, v) : clone(v); } return a; }
let ids = 0;
class Doc {
  constructor(raw) { this.documentName = 'Actor'; this.raw = clone(raw); this.raw._id ??= `A${++ids}`; this.writes = []; }
  get id() { return this.raw._id; } get uuid() { return `Actor.${this.id}`; } get name() { return this.raw.name; } get type() { return this.raw.type; }
  get folder() { return null; } get hasPlayerOwner() { return false; }
  getFlag(s, k) { return clone(this.raw.flags?.[s]?.[k]); } toObject() { return clone(this.raw); }
  async update(d) { this.writes.push(clone(d)); merge(this.raw, expand(d)); return this; }
  async createEmbeddedDocuments(n, l) { this.writes.push({create: n, list: clone(l)}); (this.raw.items ??= []).push(...l.map(x => ({...clone(x), _id: `e${++ids}`}))); }
  async updateEmbeddedDocuments(n, l) { this.writes.push({update: n, list: clone(l)}); for (const u of l) merge(this.raw.items.find(x => x._id === u._id), expand(u)); }
  async deleteEmbeddedDocuments(n, d) { this.writes.push({delete: n, ids: d}); this.raw.items = this.raw.items.filter(x => !d.includes(x._id)); }
}
const rec = (id, data) => ({id, entity_type: 'NPC', status: 'approved', version: '1.0.0', visibility: 'player', refs: [], provenance: {source: 'test'}, foundry: {document_type: 'Actor', data}});
const creature = (id, name, over = {}) => rec(id, {name, type: 'npc', img: 'icons/test/a.webp', prototypeToken: {disposition: -1, texture: {src: 'icons/test/a.webp'}},
  system: {abilities: {str: {value: 10}}, attributes: {ac: {flat: 12}, hp: {value: 20, max: 20, temp: 0}}, details: {biography: {value: '<p>bio</p>'}}},
  items: [{name: 'Claw', type: 'weapon', system: {description: {value: 'Claw'}, quantity: 1, uses: {spent: 0}}}], ...over});
const M1 = {schema_version: 'ag-foundry-import/0.1', package_id: 'PKG-MAIN', version: '1.0.0'};
const set1 = records => buildSyncSet([{filename: 'PKG-MAIN.json', kind: 'manager', payload: {manifest: M1, records}}]);
const worldDoc = (record, edit = () => {}) => {
  const raw = clone(record.foundry.data), keys = itemKeys(raw.items);
  raw.items = raw.items.map((it, i) => ({_id: `i${i}`, ...clone(it), flags: {[MODULE_ID]: {[ITEM_FLAG]: keys[i]}}}));
  raw.flags = {[MODULE_ID]: {source: {...sourceMetadata(record, {manifest: M1}, []), managedFields: exportedFields(record)}, [ACTOR_ITEMS_FLAG]: {version: 1}}};
  const d = new Doc(raw); edit(d.raw); return d;
};
function makeWorld(docs, extra = {}) {
  const world = {docs, downloads: []};
  const sourceOf = (record, manifest) => ({...sourceMetadata(record, {manifest}, record.refs ?? []), managedFields: exportedFields(record), pagesDefinition: []});
  const ctx = () => ({includeDrafts: true, deleteUnscoped: false, overwriteEdited: false, retiredIds: new Set(), ledger: {}, buildFlag: sourceOf, externalIds: new Set(), updateExternal: true,
    sceneActorIds: new Set(), hotbarMacroIds: new Set(), isProtectedFolder: () => false, locationIds: null, routeIds: null, specialistApi: () => null, updateActors: true, ...extra});
  world.plan = (set, over = {}) => planSync(set, {docs: docs.map(d => makeSnapshot(d, ctx())), characterCount: 0, unflaggedNames: nameIndex([])}, {...ctx(), ...over});
  world.adapter = (set, over = {}) => ({async backup(plan) { world.downloads.push(buildSyncBackup(plan)); }, async replan() { return world.plan(set); }, async create() { throw new Error('no create'); },
    docFor: row => docs.find(d => d.getFlag(MODULE_ID, 'source')?.sourceId === row.id), buildFlag: row => sourceOf(row.record, row.manifest), async bindLinks() {}, apis: {}, async retire() {}, async saveLedger() {}, ...over});
  return world;
}

import {setDocumentFactory, normalForm, expandFlat} from '../scripts/normal-form.js';
import {richTextMatches, htmlForm} from '../scripts/rich-link-match.js';

/** What dnd5e 6.0.6 does to the shapes the pack uses (observed in the harness world), applied to a plain object. */
function dnd5eLike(documentName, data) {
  const out = clone(data);
  const fix = item => {
    if (item?.system) {
      delete item.system.activation; // legacy: moved into activities
      for (const a of Object.values(item.system.activities ?? {})) if (a?.range && a.range.value !== undefined && a.range.value !== null) a.range.value = String(a.range.value);
      if (item.type === 'loot') delete item.system.rarity;
    }
    return item;
  };
  if (documentName === 'Item') return fix(out);
  if (documentName === 'Actor') { out.items = (out.items ?? []).map(fix); if (out.system?.attributes?.prof !== undefined) delete out.system.attributes.prof; }
  return out;
}
const swarm = (over = {}) => rec('NPC-SWARM', {name: 'Ash Mite Swarm', type: 'npc', img: 'icons/test/a.webp', prototypeToken: {disposition: -1, texture: {src: 'icons/test/a.webp'}},
  system: {abilities: {str: {value: 10}}, attributes: {ac: {flat: 12}, hp: {value: 20, max: 20, temp: 0}}, details: {biography: {value: '<p>bio</p>'}}},
  items: [
    {name: 'Swarm', type: 'feat', system: {description: {value: 'Swarm'}, type: {value: 'monster'}, activation: {type: '', cost: 0}, activities: {}}},
    {name: 'Bites', type: 'feat', system: {description: {value: 'Bite'}, activation: {type: 'action', cost: 1},
      activities: {a: {type: 'attack', name: 'Bites', activation: {type: 'action', value: 1, override: true}, damage: {includeBase: false, parts: [{custom: {enabled: true, formula: '2d4+2'}, types: ['piercing']}]}, range: {override: true, value: 5, units: 'ft'}}}}}
  ], ...over});
/** The world as Foundry holds it right after the import: the baseline is the package, the live Items are what dnd5e kept. */
function importedWorld(record, edit = () => {}) {
  const d = worldDoc(record);
  d.raw.items = d.raw.items.map(it => ({...dnd5eLike('Item', it), _id: it._id, flags: it.flags}));
  edit(d.raw); return d;
}
const items = plan => plan.rows.find(r => r.id === 'NPC-SWARM');

test('B2: a world imported seconds ago and nothing edited: no overwrite, no "edited in your world" (feature Items lose system.activation)', () => {
  setDocumentFactory(dnd5eLike);
  try {
    const world = makeWorld([importedWorld(swarm())], {updateActors: false});
    const plan = world.plan(set1([swarm()])), row = items(plan);
    assert.equal(row.group, 'untouched'); assert.equal(row.unchanged, true, row.reason);
    assert.equal(plan.counts.overwrite, 0); assert.equal(plan.counts.keptEdited, 0);
  } finally { setDocumentFactory(null); }
});

test('without the normal form the same world looks edited (the shape of the original report)', () => {
  setDocumentFactory(() => null);
  try {
    const world = makeWorld([importedWorld(swarm())], {updateActors: false});
    const row = items(world.plan(set1([swarm()])));
    assert.notEqual(row.unchanged, true);
    assert.match(row.reason, /edited in your world/);
  } finally { setDocumentFactory(null); }
});

test('a real edit to an Actor feature is still found and kept', () => {
  setDocumentFactory(dnd5eLike);
  try {
    const world = makeWorld([importedWorld(swarm(), raw => { raw.items[1].system.activities.a.damage.parts[0].custom.formula = '4d6'; })], {updateActors: false});
    const row = items(world.plan(set1([swarm()])));
    assert.equal(row.group, 'untouched'); assert.equal(row.keptEdited, true);
    assert.match(row.reason, /edited in your world/);
    assert.deepEqual(row.editedFields, ["items.feat:Bites"]);
  } finally { setDocumentFactory(null); }
});

test('a package change after the import is still an overwrite, not hidden by the normal form', () => {
  setDocumentFactory(dnd5eLike);
  try {
    const world = makeWorld([importedWorld(swarm())], {updateActors: false});
    const changed = swarm(); changed.foundry.data.items[1].system.activities.a.range.value = 10;
    const row = items(world.plan(set1([changed])));
    assert.equal(row.group, 'overwrite'); assert.ok(row.changes.some(c => /Bites/.test(c.path)));
  } finally { setDocumentFactory(null); }
});

test('import path (Update existing actors): the dropped legacy field is not planned as an Item update', () => {
  setDocumentFactory(dnd5eLike);
  try {
    const record = swarm(), d = importedWorld(record);
    const plan = planImportActor(record, [d.toObject()], {updateExisting: true});
    assert.notEqual(plan.action, 'update', plan.reason);
  } finally { setDocumentFactory(null); }
});

test('normalForm: expands flat fields, builds through the factory, and treats a dropped path as empty', () => {
  setDocumentFactory(dnd5eLike);
  try {
    assert.deepEqual(expandFlat({'system.a.b': 1, 'system.c': [1]}), {system: {a: {b: 1}, c: [1]}});
    const f = normalForm('Item', 'loot', {name: 'Pitons', 'system.rarity': 'common', 'system.price.value': 10});
    assert.equal(f.has('system.rarity'), false); assert.equal(f.get('system.price.value'), 10);
    assert.equal(normalForm('Item', 'loot', null), null);
  } finally { setDocumentFactory(null); }
});

test('rich text: data-ag-ref cells and entity forms of the same text are equal; a different link target is not', () => {
  const ids = new Map([['Item.abc', 'PROF-ALCHEMY']]);
  const cells = new Map([['crafted_by', new Set(['PROF-ALCHEMY'])]]);
  const incoming = '<td data-ag-ref="crafted_by">Alchemy</td><p>x</p>';
  assert.equal(richTextMatches('<td data-ag-ref="crafted_by">@UUID[Item.abc]{Alchemy}</td><p>x</p>', incoming, ids, cells), true);
  assert.equal(richTextMatches('<td data-ag-ref="crafted_by">@UUID[Item.zzz]{Alchemy}</td><p>x</p>', incoming, ids, cells), false);
  const saved = globalThis.document;
  globalThis.document = {createElement: () => { let v = ''; return {set innerHTML(x) { v = String(x).replace(/&middot;/g, '\u00b7').replace(/&#x27;/g, "'"); }, get innerHTML() { return v; }}; }};
  try {
    assert.equal(htmlForm('A &middot; B &#x27;c&#x27;'), htmlForm('A \u00b7 B \'c\''));
    assert.equal(richTextMatches(htmlForm("<p>[[AGREF:PROF-ALCHEMY|Night&#x27;s]] &middot;</p>"), htmlForm("<p>[[AGREF:PROF-ALCHEMY|Night's]] \u00b7</p>"), ids), false); // no link in the live text: still a difference
  } finally { globalThis.document = saved; }
});

import {focusSelector, restoreFocus} from '../scripts/focus-key.js';
const tpl = read('../templates/manager.hbs'), mainSrc = read('../scripts/main.js');

test('B8: Save as layer, Save as mood and Apply to scene are disabled with a reason until a control has moved, and turn on in place', () => {
  for (const action of ['draft-save-layer', 'draft-save-mood', 'draft-apply'])
    assert.match(tpl, new RegExp(`data-ag-action="${action}" data-ag-draft-needs aria-describedby="agscenes-draft-hint" \\{\\{#unless moods\\.draftTouched\\}\\}disabled\\{\\{/unless\\}\\}`));
  assert.match(tpl, /id="agscenes-draft-hint" \{\{#if moods\.draftTouched\}\}hidden\{\{\/if\}\}>Move a fine-tune control to enable these\./);
  assert.match(mainSrc, /ctx\.draftTouched=draft\.touched\.length>0/);
  assert.match(mainSrc, /querySelectorAll\('\[data-ag-draft-needs\]'\)\.forEach\(b=>\{b\.disabled=false;\}\)/);
});

test('B10: Sync text names no person and no sandbox pack', () => {
  for (const file of ['../scripts/sync-view.js', '../scripts/main.js', '../scripts/github-view.js', '../README.md']) {
    const text = read(file);
    assert.doesNotMatch(text, /for Robb's pack|main and sandbox|the sandbox ZIP|a main pack and a sandbox pack|a separate sandbox pack/, file);
  }
  assert.match(read('../README.md'), /Shops, Services and Merchant Lists to Merchants/);
});

test('B9: expected refusals warn without a console error', () => {
  assert.match(mainSrc, /const refuse = message => ui\.notifications\.warn\(message,\{console:false\}\)/);
  assert.match(mainSrc, /return refuse\('Move a fine-tune control first\.'\)/);
});

/** A tiny DOM: elements with attributes, a root that can query them. */
const fakeEl = (tag, attrs = {}, id = '') => ({tagName: tag.toUpperCase(), id, attributes: Object.entries(attrs).map(([name, value]) => ({name, value})), disabled: false, focused: 0, focus(o) { this.focused++; this.opts = o; }});
const fakeRoot = els => ({
  querySelectorAll(sel) { return els.filter(e => match(e, sel)); },
  querySelector(sel) { return els.find(e => match(e, sel)) ?? null; }
});
function match(e, sel) {
  if (sel.startsWith('#')) return e.id === sel.slice(1);
  const m = /^([a-z]+)((?:\[[^\]]+\])*)$/.exec(sel); if (!m || m[1] !== e.tagName.toLowerCase()) return false;
  return [...m[2].matchAll(/\[([^=\]]+)="([^"]*)"\]/g)].every(([, k, v]) => e.attributes.some(a => a.name === k && a.value === v));
}

test('B12: focus is remembered by stable data attributes and put back on the same chip after a re-render', () => {
  const chipA = fakeEl('button', {'data-ag-library-system-chip': 'dnd5e', 'aria-pressed': 'true'});
  const chipB = fakeEl('button', {'data-ag-library-system-chip': 'ag', 'aria-pressed': 'false'});
  const before = fakeRoot([chipA, chipB]);
  const selector = focusSelector(chipB, before);
  assert.equal(selector, 'button[data-ag-library-system-chip="ag"]');
  const chipB2 = fakeEl('button', {'data-ag-library-system-chip': 'ag', 'aria-pressed': 'true'}); // a new element after the redraw
  const after = fakeRoot([fakeEl('button', {'data-ag-library-system-chip': 'dnd5e'}), chipB2]);
  assert.equal(restoreFocus(after, selector), true);
  assert.equal(chipB2.focused, 1); assert.deepEqual(chipB2.opts, {preventScroll: true});
});

test('B12: a control that cannot be told apart is not guessed, and a missing or disabled target is left alone', () => {
  const a = fakeEl('button', {'data-x': '1'}), b = fakeEl('button', {'data-x': '1'});
  assert.equal(focusSelector(a, fakeRoot([a, b])), null);
  assert.equal(focusSelector(fakeEl('button'), fakeRoot([])), null);
  assert.equal(restoreFocus(fakeRoot([]), 'button[data-x="1"]'), false);
  const off = fakeEl('button', {'data-x': '1'}); off.disabled = true;
  assert.equal(restoreFocus(fakeRoot([off]), 'button[data-x="1"]'), false);
  assert.match(mainSrc, /focusedControl=this\.element\?\.contains\?\.\(active\)\?focusSelector\(active,this\.element\)/);
  assert.match(mainSrc, /restoreFocus\(root,remembered\)/);
});
