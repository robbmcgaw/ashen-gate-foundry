/**
 * 0.74.0: the Ashen Gate NPC Sheet. Mocked Foundry globals and a tiny fake DOM: these prove the registration, the data builders, the permission rules and the
 * markup, not the live Foundry window, dnd5e's real data preparation or its dialogs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor, makeItem, users, FakeActorSheetV2} from './foundry-mock.mjs';
import {registerNpcSheet, createNpcSheetClass, NPC_ACTIONS, NPC_EDITS, notesDirty, leaveNotes} from '../scripts/npc-sheet.mjs';
import {parseHpInput, npcAccess, actionGroups, traitRows, bossData, multiattackHint, rechargeOf, crText, hasSpells} from '../scripts/npc-data.mjs';
import * as npc from '../scripts/npc-actions.mjs';
import {codexNpcId, codexAvailable, revealBasics} from '../scripts/npc-codex.mjs';
import {shellHtml, npcTabs} from '../scripts/npc-views.mjs';
import {npcHelpHtml, NPC_HELP_SECTIONS} from '../scripts/npc-help.mjs';
import {VERSION, NPC_SHEET_LABEL} from '../scripts/constants.mjs';
import {captureScroll} from '../scripts/redraw.mjs';

const manifest = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
const read = f => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const Sheet = createNpcSheetClass(FakeActorSheetV2);

const act = (type, extra = {}) => ({activation: {type, ...extra}});
const feat = (id, name, activities, system = {}) => ({id, name, type: 'feat', system: {activities, description: {value: `<p>${name} text.</p>`}, ...system}});
function boss({perms, resources, items = [], flags = {}, details = {}} = {}) {
  const actor = makeActor({perms: perms ?? {owner: 'OWNER', observer: 'OBSERVER'}, system: {
    details: {cr: 0.5, xp: {value: 100}, alignment: 'Neutral', type: {value: 'undead'}},
    traits: {size: 'lg'},
    resources: {legres: {max: 3, spent: 1, value: 2}, legact: {max: 3, spent: 0, value: 3}, lair: {value: true, inside: false}, ...resources}, ...details},
  items: [
    feat('multi', 'Multiattack', [], {description: {value: '<p>[TEST] Two claw attacks.</p>'}}),
    feat('claw', '[TEST] Claw', [{...act('action'), save: {ability: new Set(['dex']), dc: {value: 15}}}]),
    feat('quick', '[TEST] Quick Bite', [act('bonus')]),
    feat('parry', '[TEST] Parry', [act('reaction')]),
    feat('tail', '[TEST] Tail Sweep', [act('legendary', {value: 2})]),
    feat('lairq', '[TEST] Tremor', [act('lair')]),
    feat('breath', '[TEST] Breath', [act('action')], {uses: {max: 1, spent: 1, value: 0, recovery: [{period: 'recharge', formula: '5'}]}}),
    feat('aura', '[TEST] Dread Aura', []),
    ...items]});
  actor.type = 'npc'; actor.flags = flags;
  return actor;
}
const asGM = () => installGlobals({user: users.gm});

test('registration: npc only, never default, its own sheet name', () => {
  const calls = [];
  const env = {Actor: class Actor {}, foundry: {applications: {sheets: {ActorSheetV2: FakeActorSheetV2}, apps: {DocumentSheetConfig: {registerSheet: (...a) => calls.push(a)}}}}};
  const Cls = registerNpcSheet(env);
  assert.equal(calls.length, 1);
  const [doc, scope, cls, opts] = calls[0];
  assert.equal(doc, env.Actor); assert.equal(scope, 'ashen-gate-character-hub'); assert.equal(cls, Cls);
  assert.deepEqual(opts.types, ['npc']); assert.equal(opts.makeDefault, false); assert.equal(opts.label, 'Ashen Gate NPC Sheet');
  assert.equal(NPC_SHEET_LABEL, opts.label);
  assert.equal(Cls.name, 'AshenGateNpcSheet', 'a different class name from the Hub, so Foundry lists both');
  assert.equal(registerNpcSheet({}), null, 'missing Foundry classes do not throw');
});

test('HP adjust text: -N damage, +N healing, N sets, bad input is refused', () => {
  assert.deepEqual(parseHpInput('-5'), {ok: true, kind: 'damage', amount: 5});
  assert.deepEqual(parseHpInput(' + 7 '), {ok: true, kind: 'heal', amount: 7});
  assert.deepEqual(parseHpInput('20'), {ok: true, kind: 'set', amount: 20});
  assert.deepEqual(parseHpInput('0'), {ok: true, kind: 'set', amount: 0});
  assert.equal(parseHpInput('−3').kind, 'damage', 'typographic minus');
  for (const bad of ['', '  ', 'abc', '5d6', '1.5', '--3', '-0', '+0', '12x']) assert.equal(parseHpInput(bad).ok, false, bad);
});

test('applying HP text: damage takes temp first, healing stops at max, set is clamped, observers are refused', async () => {
  installGlobals({user: users.owner});
  const actor = boss();
  actor.system.attributes.hp = {value: 20, temp: 5, max: 24, tempmax: 0, effectiveMax: 24};
  assert.equal((await npc.applyHpText(actor, '-8')).ok, true);
  assert.deepEqual(actor.calls.at(-1)[1], {'system.attributes.hp.value': 17, 'system.attributes.hp.temp': 0});
  await npc.applyHpText(actor, '+50');
  assert.equal(actor.calls.at(-1)[1]['system.attributes.hp.value'], 24);
  await npc.applyHpText(actor, '99');
  assert.equal(actor.calls.at(-1)[1]['system.attributes.hp.value'], 24, 'set stops at the maximum');
  await npc.applyHpText(actor, '3');
  assert.equal(actor.calls.at(-1)[1]['system.attributes.hp.value'], 3);
  const before = actor.calls.length;
  assert.equal((await npc.applyHpText(actor, 'nope')).ok, false);
  assert.equal(actor.calls.length, before, 'bad input writes nothing');
  assert.equal((await npc.setTempHp(actor, '7')).ok, true);
  installGlobals({user: users.observer});
  assert.equal((await npc.applyHpText(actor, '-1')).ok, false);
  assert.equal((await npc.setTempHp(actor, '1')).ok, false);
});

test('action groups: stat-block order, save DC, legendary cost, recharge, multiattack hint, passive traits', () => {
  asGM();
  const actor = boss();
  const groups = actionGroups(actor);
  assert.deepEqual(groups.map(g => g.key), ['action', 'bonus', 'reaction', 'legendary', 'lair']);
  const claw = groups[0].items.find(r => r.id === 'claw');
  assert.equal(claw.facts.save, 'DC 15 Dex');
  assert.equal(groups[3].items[0].cost, 2);
  const breath = groups[0].items.find(r => r.id === 'breath');
  assert.deepEqual({min: breath.recharge.min, charged: breath.recharge.charged, label: breath.recharge.label}, {min: 5, charged: false, label: 'Recharge 5–6'});
  assert.equal(rechargeOf(makeItem(feat('x', 'x', []), actor)), null);
  assert.match(multiattackHint(actor).text, /Two claw attacks/);
  assert.ok(!groups.flatMap(g => g.items).some(r => r.id === 'multi'), 'Multiattack with nothing to use is only the hint line');
  assert.deepEqual(traitRows(actor).map(r => r.id), ['aura']);
  assert.equal(crText(0.125), '1/8'); assert.equal(crText(5), '5'); assert.equal(crText(null), '—');
});

test('lair gating: lair rows are blocked with a reason until In its lair is on', async () => {
  asGM();
  const actor = boss();
  const lair = () => actionGroups(actor).find(g => g.key === 'lair').items[0];
  assert.match(lair().blocked, /In its lair/);
  const sheet = new Sheet({document: actor});
  const r = await NPC_ACTIONS['item-use'](sheet, {dataset: {id: 'lairq'}}, null);
  assert.equal(r.ok, false); assert.match(r.error, /In its lair/);
  assert.equal(actor.items.get('lairq').calls.length, 0, 'no use while the lair is off');
  assert.equal((await npc.setLair(actor, 'inside', true)).ok, true);
  assert.equal(actor.system.resources.lair.inside, true);
  assert.equal(lair().blocked, '');
  await NPC_ACTIONS['item-use'](sheet, {dataset: {id: 'lairq'}}, null);
  assert.equal(actor.items.get('lairq').calls[0][0], 'use');
});

test('boss counters: spend, restore, refresh and points write dnd5e fields; only the GM may', async () => {
  asGM();
  const actor = boss();
  const b = bossData(actor);
  assert.deepEqual([b.legres.value, b.legres.max, b.legact.value, b.costs], [2, 3, 3, [1, 2]]);
  assert.equal((await npc.changeLegres(actor, 1)).ok, true);
  assert.equal(actor.system.resources.legres.spent, 2);
  assert.equal((await npc.changeLegres(actor, -1)).ok, true);
  assert.equal(actor.system.resources.legres.spent, 1);
  actor.system.resources.legres.spent = 3;
  assert.equal((await npc.changeLegres(actor, 1)).ok, false, 'none left');
  actor.system.resources.legres.spent = 0;
  assert.equal((await npc.changeLegres(actor, -1)).ok, false, 'already full');
  assert.equal((await npc.spendLegact(actor, 2)).ok, true);
  assert.equal(actor.system.resources.legact.spent, 2);
  const r = await npc.spendLegact(actor, 2);
  assert.equal(r.ok, false); assert.match(r.error, /Only 1 legendary action left/);
  assert.equal((await npc.refreshLegact(actor)).ok, true);
  assert.equal(actor.system.resources.legact.spent, 0);
  assert.equal((await npc.setLegactPoints(actor, 2)).ok, true);
  assert.deepEqual([actor.system.resources.legact.max, actor.system.resources.legact.spent], [2, 0]);
  assert.equal((await npc.setLegactPoints(actor, 0)).ok, false);
  assert.equal((await npc.setLair(actor, 'bogus', true)).ok, false);
  for (const user of [users.owner, users.observer]) {
    installGlobals({user});
    for (const call of [() => npc.changeLegres(actor, 1), () => npc.spendLegact(actor, 1), () => npc.refreshLegact(actor), () => npc.setLegactPoints(actor, 3), () => npc.setLair(actor, 'inside', true), () => npc.saveNotes(actor, 'x')]) {
      const res = await call();
      assert.equal(res.ok, false); assert.match(res.error, /Only a GM/);
    }
  }
  const sheet = new Sheet({document: actor});
  const edit = await NPC_EDITS['npc-lair'](sheet, {dataset: {field: 'inside'}, checked: true});
  assert.equal(edit.ok, false, 'the lair checkbox handler refuses an owner');
  assert.equal(bossData(makeActorNoBoss()), null);
});
function makeActorNoBoss() { const a = boss({resources: {legres: {max: 0, spent: 0}, legact: {max: 0, spent: 0}, lair: {value: false, inside: false}}}); for (const id of ['tail', 'lairq']) a.items.splice(a.items.findIndex(i => i.id === id), 1); return a; }

test('recharge: roll uses dnd5e, set charged/spent writes uses.spent, already charged is refused', async () => {
  installGlobals({user: users.owner});
  const actor = boss();
  const breath = actor.items.get('breath');
  let rolled = 0;
  breath.system.uses.rollRecharge = async function () { rolled++; return []; };
  assert.equal((await npc.rollRecharge(actor, 'breath')).ok, true);
  assert.equal(rolled, 1);
  assert.equal((await npc.setCharged(actor, 'breath', true)).ok, true);
  assert.equal(breath.system.uses.spent, 0);
  assert.match((await npc.rollRecharge(actor, 'breath')).error, /already charged/);
  assert.equal((await npc.setCharged(actor, 'breath', false)).ok, true);
  assert.equal(breath.system.uses.spent, 1);
  assert.equal((await npc.rollRecharge(actor, 'claw')).ok, false, 'not a recharge feature');
  installGlobals({user: users.observer});
  assert.equal((await npc.rollRecharge(actor, 'breath')).ok, false);
});

test('GM view: boss tracker, Notes tab, recharge control; Spells tab only with spells', async () => {
  asGM();
  const actor = boss();
  const html = await new Sheet({document: actor})._renderHTML();
  assert.match(html, /aria-label="Boss tracker"/);
  assert.match(html, /data-action="npc-legres"/); assert.match(html, /data-action="npc-legact" data-cost="2"/);
  assert.match(html, /data-points="3"/); assert.match(html, /data-edit="npc-lair" data-field="inside"/); assert.match(html, /In its lair/);
  assert.match(html, /data-action="npc-recharge-roll"/); assert.match(html, /Spent/);
  assert.match(html, /data-tab="notes"/); assert.match(html, /aria-label="Notes \(GM only\)"/);
  assert.doesNotMatch(html, /data-tab="spells"/);
  assert.match(html, /data-npc-hp/); assert.match(html, /role="meter"/);
  assert.deepEqual(npcTabs({actor, access: npcAccess(actor)}).map(t => t.id), ['actions', 'traits', 'effects', 'info', 'notes']);
  actor.items.push(makeItem({id: 'sp', name: '[TEST] Spark', type: 'spell', system: {level: 0, activities: [act('action')]}}, actor));
  assert.equal(hasSpells(actor), true);
  assert.ok(npcTabs({actor, access: npcAccess(actor)}).some(t => t.id === 'spells'));
});

test('follower view: an owner keeps HP, Use and conditions but gets no boss band, Notes tab or Codex links', async () => {
  installGlobals({user: users.owner, modules: {'ashen-gate-manager': {active: true, api: {codex: {openPlayerView: () => 1, revealTo: () => 1}}}}});
  const actor = boss({flags: {'ashen-gate-manager': {source: {definition: {entity_type: 'NPC', id: 'NPC-TEST'}}}, 'ashen-gate-character-hub': {gmNotes: 'SECRET TEST NOTE'}}});
  const html = await new Sheet({document: actor})._renderHTML();
  for (const gone of [/Boss tracker/, /npc-legres/, /npc-lair/, /data-tab="notes"/, /data-npc-notes/, /npc-codex/, /SECRET TEST NOTE/, /Legendary Resistance/]) assert.doesNotMatch(html, gone, String(gone));
  assert.match(html, /data-action="item-use"/); assert.match(html, /data-npc-hp/); assert.match(html, /agch-conds/); assert.match(html, /data-tab="info"/);
  assert.equal(npc.readNotes(actor), '', 'non-GM reads no notes');
});

test('observer view is read only; limited view shows the portrait only', async () => {
  installGlobals({user: users.observer});
  const actor = boss();
  const html = await new Sheet({document: actor})._renderHTML();
  assert.match(html, /View only/);
  assert.doesNotMatch(html, /data-npc-hp|npc-hp-apply|<button[^>]*data-action="item-use"|Boss tracker|data-tab="notes"|npc-recharge/);
  assert.match(html, /role="tablist"/);
  const limited = boss({perms: {owner: 'OWNER', observer: 'LIMITED'}});
  limited.limited = true;
  const lh = await new Sheet({document: limited})._renderHTML();
  assert.match(lh, /limited access/); assert.doesNotMatch(lh, /data-tab=|role="tablist"|agnpc-vitals/);
  assert.deepEqual(npcAccess(limited), {gm: false, owner: false, editable: false, observer: false, limited: true});
});

test('Codex links: GM only, Codex NPCs only, API optional', async () => {
  const flags = {'ashen-gate-manager': {source: {definition: {entity_type: 'NPC', id: 'NPC-TEST'}}}};
  const seen = [];
  const people = {openPlayerView: id => seen.push(['open', id]), revealTo: (id, o) => seen.push(['reveal', id, o])};
  const mgr = {codex: {openPlayerView: id => seen.push(['mgr-open', id]), revealTo: (id, o) => seen.push(['mgr-reveal', id, o])}};
  installGlobals({user: users.gm, modules: {}});
  const actor = boss({flags});
  assert.equal(codexNpcId(actor), 'NPC-TEST');
  assert.equal(codexAvailable(actor), false, 'no API: no links, and the sheet still opens');
  assert.doesNotMatch(await new Sheet({document: actor})._renderHTML(), /npc-codex/);
  installGlobals({user: users.gm, modules: {'ashen-gate-locations': {active: true, api: {people}}, 'ashen-gate-manager': {active: true, api: mgr}}});
  const html = await new Sheet({document: actor})._renderHTML();
  assert.match(html, /Open in Codex/); assert.match(html, /Reveal basics…/);
  await NPC_ACTIONS['npc-codex-open']({document: actor});
  assert.deepEqual(seen.pop(), ['open', 'NPC-TEST']);
  assert.equal((await revealBasics(actor, async () => false)).result, null, 'Cancel reveals nothing');
  assert.equal(seen.length, 0);
  await revealBasics(actor, async () => true);
  assert.deepEqual(seen.pop(), ['reveal', 'NPC-TEST', {party: true, preset: 'basics'}]);
  installGlobals({user: users.gm, modules: {'ashen-gate-manager': {active: true, api: mgr}}});
  await revealBasics(actor, async () => true);
  assert.deepEqual(seen.pop(), ['mgr-reveal', 'NPC-TEST', {party: true, preset: 'basics'}]);
  assert.equal(codexAvailable(boss()), false, 'not a Codex person');
  installGlobals({user: users.owner, modules: {'ashen-gate-manager': {active: true, api: mgr}}});
  assert.equal(codexAvailable(actor), false); assert.equal((await revealBasics(actor, async () => true)).ok, false);
  installGlobals({user: users.gm, modules: {'ashen-gate-locations': {active: true, api: {people: {openPlayerView: () => { throw new Error('boom'); }}}}}});
  assert.match((await NPC_ACTIONS['npc-codex-open']({document: actor})).error, /boom/);
});

test('GM notes: saved as a module flag by the GM only; the draft guard asks before discarding', async () => {
  asGM();
  const actor = boss();
  assert.equal((await npc.saveNotes(actor, 'a\r\nb')).ok, true);
  assert.equal(actor.flags['ashen-gate-character-hub'].gmNotes, 'a\nb');
  assert.equal(npc.readNotes(actor), 'a\nb');
  assert.equal((await npc.saveNotes(actor, 'x'.repeat(20001))).ok, false);
  const sheet = new Sheet({document: actor});
  assert.match(await sheet._renderHTML(), /data-tab="notes"/);
  sheet.tab = 'notes';
  const html = await sheet._renderHTML();
  assert.match(html, /<textarea[^>]*data-npc-notes[^>]*>a\nb<\/textarea>/);
  assert.match(html, /Foundry cannot hide actor data/);
  sheet.notesDraft = 'changed';
  assert.equal(notesDirty(sheet), true);
  assert.match(await sheet._renderHTML(), /Unsaved changes/);
  assert.equal(await leaveNotes(sheet, async () => false), false);
  assert.equal(sheet.notesDraft, 'changed', 'Keep editing keeps the draft');
  assert.equal(await leaveNotes(sheet, async () => true), true);
  assert.equal(sheet.notesDraft, null);
  const closed = await new Sheet({document: actor}).close({force: true}).catch(() => null);
  assert.ok(closed === null || closed === undefined || typeof closed === 'object');
  installGlobals({user: users.owner});
  assert.equal((await NPC_ACTIONS['npc-notes-save'](new Sheet({document: actor}), {})).ok, false);
});

test('empty states: a creature with nothing still gets the same tabs with messages', async () => {
  asGM();
  const actor = makeActor({system: {details: {cr: 1, type: {value: 'beast'}}, traits: {size: 'med'}, resources: {}}});
  actor.type = 'npc';
  const sheet = new Sheet({document: actor});
  assert.match(await sheet._renderHTML(), /No actions yet/);
  assert.doesNotMatch(await sheet._renderHTML(), /Boss tracker/);
  sheet.tab = 'traits'; assert.match(await sheet._renderHTML(), /No passive traits/);
  sheet.tab = 'effects'; assert.match(await sheet._renderHTML(), /No effects/);
  sheet.tab = 'info'; assert.match(await sheet._renderHTML(), /Abilities/);
  assert.equal(bossData(actor), null);
});

test('a re-render keeps scroll and focus; identical HTML is not redrawn', () => {
  asGM();
  const doc = {activeElement: null};
  const el = (tagName, classes = [], attrs = {}, props = {}) => { const e = {tagName, classList: classes, attributes: Object.entries(attrs).map(([name, value]) => ({name, value: String(value)})), scrollTop: 0, scrollLeft: 0, disabled: false, ownerDocument: doc, ...props,
    matches: sel => sel.split(',').map(s => s.trim().toUpperCase()).includes(tagName), focus() { doc.activeElement = e; }, setSelectionRange() {}, value: '', defaultValue: ''}; return e; };
  const page = () => [el('DIV', ['agch-body']), el('BUTTON', [], {'data-action': 'npc-hp-apply'})];
  let kids = [], sets = 0, html = '';
  const content = {ownerDocument: doc, scrollTop: 0, scrollLeft: 0, classList: [], tagName: 'SECTION', addEventListener() {}, querySelector: () => null,
    get innerHTML() { return html; }, set innerHTML(v) { html = v; sets++; kids = page(); },
    querySelectorAll: sel => (sel === '*' ? kids : kids.filter(k => k.matches(sel))), contains: t => kids.includes(t)};
  const sheet = new Sheet({document: boss()});
  Object.defineProperty(sheet, 'element', {value: {querySelector: () => null, ownerDocument: doc}, configurable: true});
  sheet._replaceHTML('<p>one</p>', content);
  assert.equal(sets, 1);
  kids[0].scrollTop = 120; kids[1].focus();
  sheet._replaceHTML('<p>one</p>', content);
  assert.equal(sets, 1, 'same HTML: no redraw, so nothing moves');
  sheet._replaceHTML('<p>two</p>', content);
  assert.equal(sets, 2);
  assert.equal(kids[0].scrollTop, 120, 'scroll position restored');
  assert.equal(doc.activeElement, kids[1], 'focus returns to the same control');
  assert.deepEqual(Object.values(captureScroll(content)).map(s => s.top), [120]);
});

test('Help names the sheet buttons and has no status words or ids; sources use no status words', () => {
  const text = npcHelpHtml().replace(/<[^>]+>/g, '');
  assert.doesNotMatch(text, /(alpha|beta|preview|experimental|coming soon)|New/i);
  const views = read('../scripts/npc-views.mjs') + read('../scripts/npc-sheet.mjs') + read('../scripts/npc-actions.mjs') + read('../scripts/npc-codex.mjs');
  for (const label of ['Adjust HP', 'Apply', 'Spend 1', 'Restore 1', 'Refresh', 'Points this turn', 'In its lair', 'Has a lair', 'Open in Codex', 'Reveal basics', 'Boss tracker', 'Notes', 'Roll']) assert.ok(views.includes(label), label);
  assert.equal(NPC_HELP_SECTIONS.length, 5);
});

test('version is 0.74.4 everywhere and the stylesheet is listed', () => {
  assert.equal(VERSION, '0.74.4'); assert.equal(manifest.version, '0.74.4');
  assert.match(manifest.download, /ashen-gate-character-hub-v0\.74\.4\/ashen-gate-character-hub\.zip$/);
  assert.ok(manifest.styles.includes('styles/npc-sheet.css'));
  assert.match(read('../CHANGELOG.md'), /^## 0\.74\.4 /);
  assert.match(read('../README.md'), /NPC sheet/);
});

const CSS = fs.readFileSync(new URL('../styles/npc-sheet.css', import.meta.url), 'utf8');
const block = q => { const at = CSS.indexOf(q); assert.ok(at >= 0, q); return CSS.slice(at, CSS.indexOf('\n', at)); };
test('narrow layout (0.74.3): the two-column grid is scoped to wide windows, the Hub tab row applies below 900px', () => {
  assert.match(block('@container (min-width: 901px)'), /grid-template-areas: "pane rail"/);
  assert.match(block('@container (max-width: 900px) { .agnpc-app .agnpc-split'), /grid-template-columns: minmax\(0, 1fr\)[^}]*"rail" "pane"/);
  const unscoped = CSS.split('\n').filter(l => /^\.agnpc-app \.agnpc-split\b/.test(l));
  assert.deepEqual(unscoped, [], 'no unscoped split rule that would beat the Hub narrow rule');
  const hub = fs.readFileSync(new URL('../styles/character-hub.css', import.meta.url), 'utf8');
  assert.match(hub, /@container \(max-width: 900px\) \{\s*\.agch-app \.agch-railcol \{ position: sticky/, 'the Hub rule the sheet relies on');
});
test('narrow layout (0.74.3): tiles wrap 2x2, the header stacks later in source order, the abilities table scrolls in its own box', async () => {
  assert.match(block('@container (max-width: 640px)'), /\.agnpc-tiles \{ grid-template-columns: repeat\(2/);
  assert.ok(CSS.indexOf('@container (max-width: 420px)') > CSS.indexOf('@container (max-width: 900px) { .agnpc-app .agnpc-vitals'), 'the 420px rule comes after the 900px one so it wins');
  assert.match(block('.agnpc-app .agnpc-tablewrap'), /overflow-x: auto/);
  installGlobals({user: users.gm});
  const actor = boss(); actor.type = 'npc';
  const s = new Sheet({document: actor}); s.tab = 'info';
  const html = await s._renderHTML();
  assert.match(html, /<div class="agnpc-tablewrap"[^>]*><table class="ag-table agnpc-abilities">[\s\S]*<\/table><\/div>/);
  assert.match(html, /class="agch-split agnpc-split"/); assert.match(html, /class="ag-siderail agch-rail"/);
});

test('Defenses strip (0.74.4): on every tab for GM, owner and observer, shared Hub builder, hidden when empty, configure only for editors', async () => {
  const withDefs = () => { const a = boss(); a.system.traits.dr = {value: new Set(['fire']), bypasses: new Set(), custom: ''}; a.system.traits.ci = {value: new Set(['charmed']), custom: ''}; a.system.traits.dv = {value: new Set(), custom: 'Radiant Light'}; return a; };
  for (const [user, editable] of [[users.gm, true], [users.owner, true], [users.observer, false]]) {
    installGlobals({user});
    const actor = withDefs();
    for (const tab of ['actions', 'traits', 'info', 'effects']) {
      const s = new Sheet({document: actor}); s.tab = tab;
      const html = await s._renderHTML();
      assert.match(html, /class="agnpc-defs"/, `${user.name} ${tab}`);
      assert.match(html, /Resist<\/span>[\s\S]*Fire/); assert.match(html, /Condition immune/); assert.match(html, /Vulnerable<\/span>[\s\S]*Radiant Light/);
      assert.doesNotMatch(html, /agnpc-defs__group[^>]*aria-label="Damage Immunities"/, 'empty groups are left out');
      assert.equal(/class="agnpc-defs__group"[^>]*data-config="trait"/.test(html), editable, 'right-click configure only for editors');
    }
  }
  installGlobals({user: users.gm});
  assert.doesNotMatch(await new Sheet({document: boss()})._renderHTML(), /agnpc-defs/, 'no defenses: no strip');
  const src = read('../scripts/npc-views.mjs');
  assert.match(src, /defensesData[^\n]*from '\.\/data\.mjs'/); assert.match(src, /defensesBox\(actor, off\)/, 'Info uses the Hub block');
  assert.equal(typeof NPC_ACTIONS['configure-trait'], 'function');
  assert.ok(CSS.indexOf('.agnpc-defs__body { display: flex; flex-wrap: wrap') > 0, 'the strip wraps');
});

test('Info and rows cleanup (0.74.4): one key/value grid, no Skills section when empty, hint under the tab, compact rows', async () => {
  installGlobals({user: users.gm});
  const actor = boss(); actor.type = 'npc';
  for (const k of Object.keys(actor.system.skills)) actor.system.skills[k].proficient = 0;
  const s = new Sheet({document: actor}); s.tab = 'info';
  const html = await s._renderHTML();
  assert.match(html, /class="agnpc-kv"/); assert.doesNotMatch(html, /class="ag-kv"/);
  assert.doesNotMatch(html, /No skill proficiencies/); assert.doesNotMatch(html, />Skills</);
  assert.ok(html.indexOf('agnpc-foot') > html.indexOf('Token'), 'the hint comes after the sections, one muted line');
  actor.system.skills.ath.proficient = 1;
  assert.match(await s._renderHTML(), />Skills</);
  assert.match(block('.agnpc-app .agnpc-kv {'), /grid-template-columns: minmax\(8rem, 10rem\) minmax\(0, 1fr\)/);
  assert.match(CSS, /--agch-icon-size: var\(--ag-icon-chip\)/);
  assert.match(block('.agnpc-app .agch-cards > li > .agch-item__img'), /justify-self: start/);
  s.tab = 'traits';
  const traits = await s._renderHTML();
  assert.doesNotMatch(traits, /agch-card__headrow/, 'a list with no fact columns has no ITEM / ACTIONS header');
  s.tab = 'actions';
  assert.match(await s._renderHTML(), /agch-card__headrow/); 
});

import {parseGmSections, splitBlocks, gmSectionsOf, moveGmSections, restoreGmSections, postReadAloud, movePreview} from '../scripts/npc-gm-sections.mjs';
const BIO = '<h2>[TEST] Ash Mite</h2><p><em>A test role.</em></p><p>Description.</p><table><tr><td>Size</td><td>Tiny</td></tr></table><h3>Traits</h3><p>Swarm.</p>'
  + '<h3>Read Aloud — GM</h3><p>The air <b>hums</b> &amp; stings.</p><h3>GM Tactics and Notes</h3><p>Tactics: swarm the weakest.</p><p>Synergy: with the [TEST] Queen.</p><ul><li>Flees at 5 HP</li></ul>'
  + '<h3>GM Loot - Rare Salvage</h3><p>[TEST] Chitin <script>alert(1)</script>plates.</p>';
const bioActor = (html, flags = {}) => { const a = boss({flags}); a.system.details = {...a.system.details, biography: {value: html}}; a._source = {system: {details: {biography: {value: html}}}}; a.update = async function (diff) { this.calls.push(['update', diff]); for (const [k, v] of Object.entries(diff)) { const keys = k.split('.'); let o = this; for (const x of keys.slice(0, -1)) o = (o[x] ??= {}); const last = keys.at(-1); if (last.startsWith('-=')) delete o[last.slice(2)]; else o[last] = v; if (k === 'system.details.biography.value') this._source.system.details.biography.value = v; } return this; }; return a; };

test('GM sections parser: real-shaped HTML, odd headings, missing sections, nesting, plain text only', () => {
  const p = parseGmSections(BIO);
  assert.deepEqual(p.found, ['readAloud', 'notes', 'loot']);
  assert.equal(p.sections.readAloud, 'The air hums & stings.');
  assert.equal(p.sections.notes.length, 3); assert.match(p.sections.notes[0], /^Tactics: swarm/); assert.match(p.sections.notes[2], /Flees at 5 HP/);
  assert.equal(p.sections.loot.length, 1); assert.doesNotMatch(p.sections.loot[0], /<script/);
  assert.equal(p.rest, '<h2>[TEST] Ash Mite</h2><p><em>A test role.</em></p><p>Description.</p><table><tr><td>Size</td><td>Tiny</td></tr></table><h3>Traits</h3><p>Swarm.</p>', 'everything else stays byte for byte');
  for (const h of ['Read Aloud - GM', 'READ-ALOUD', 'read aloud']) assert.deepEqual(parseGmSections(`<h2>${h}</h2><p>x</p>`).found, ['readAloud'], h);
  assert.deepEqual(parseGmSections('<h2>GM Loot: Whatever</h2><p>a</p><p>b</p>').sections.loot, ['a', 'b']);
  assert.deepEqual(parseGmSections('<p>Plain only.</p>').found, []);
  assert.deepEqual(parseGmSections('').found, []);
  const only = parseGmSections('<h3>Traits</h3><p>t</p><h3>GM Tactics and Notes</h3><div><div><p>nested</p></div></div>');
  assert.deepEqual(only.sections.notes, ['nested']); assert.equal(only.sections.readAloud, ''); assert.equal(only.rest, '<h3>Traits</h3><p>t</p>');
  assert.equal(parseGmSections('<p><strong>Read Aloud</strong></p><p>boxed</p>').sections.readAloud, 'boxed', 'a short bold paragraph heading works');
  assert.equal(splitBlocks('<div><div>a</div></div><p>b</p>').length, 2);
  assert.equal(parseGmSections('<h3>GM Tactics and Notes</h3><p>unclosed').sections.notes.length, 1);
});

test('Notes tab shows the sections in order, hides empty ones; the flag wins; non-GMs get nothing', async () => {
  installGlobals({user: users.gm});
  const actor = bioActor(BIO);
  const s = new Sheet({document: actor}); s.tab = 'notes';
  const html = await s._renderHTML();
  const at = k => html.indexOf(k);
  assert.ok(at('Read aloud') > 0 && at('Read aloud') < at('GM tactics and notes') && at('GM tactics and notes') < at('GM loot') && at('GM loot') < at('My notes'));
  assert.match(html, /agnpc-readaloud__text[\s\S]*The air hums &amp; stings/); assert.match(html, /npc-readaloud/); assert.match(html, /Move GM sections out of Details…/);
  assert.doesNotMatch(html, /<script/);
  const none = bioActor('<p>Nothing.</p>'); const s2 = new Sheet({document: none}); s2.tab = 'notes';
  const h2 = await s2._renderHTML(); assert.doesNotMatch(h2, /Read aloud|GM tactics|GM loot|Move GM/); assert.match(h2, /My notes/);
  const flagged = bioActor(BIO, {'ashen-gate-character-hub': {gmSections: {readAloud: 'From the flag.', notes: ['n1'], loot: []}}});
  const g = gmSectionsOf(flagged); assert.equal(g.source, 'flag'); assert.equal(g.sections.readAloud, 'From the flag.'); assert.deepEqual(g.sections.loot, []);
  installGlobals({user: users.owner});
  assert.equal(gmSectionsOf(actor).source, 'none', 'non-GM reads nothing');
  assert.doesNotMatch(await new Sheet({document: actor})._renderHTML(), /Read aloud|GM tactics|data-tab="notes"/);
});

test('move and restore: one update, backup kept, idempotent, GM only, Cancel changes nothing', async () => {
  installGlobals({user: users.gm});
  const actor = bioActor(BIO);
  assert.equal(movePreview(actor).length, 3);
  assert.equal((await moveGmSections(actor, async () => false)).result, null); assert.equal(actor.calls.length, 0);
  let asked = ''; const r = await moveGmSections(actor, async m => { asked = m; return true; });
  assert.equal(r.ok, true); assert.match(asked, /Restore to Details/); assert.equal(actor.calls.length, 1, 'a single update');
  assert.doesNotMatch(actor._source.system.details.biography.value, /Read Aloud|GM Tactics|GM Loot/);
  assert.match(actor._source.system.details.biography.value, /^<h2>\[TEST\] Ash Mite<\/h2>/);
  assert.equal(actor.flags['ashen-gate-character-hub'].gmSections.readAloud, 'The air hums & stings.');
  assert.match(actor.flags['ashen-gate-character-hub'].gmSectionsBackup.html, /GM Loot - Rare Salvage/);
  const g = gmSectionsOf(actor); assert.deepEqual([g.source, g.moved, g.canMove, g.canRestore], ['flag', true, false, true]);
  const again = await moveGmSections(actor, async () => { throw new Error('no dialog'); });
  assert.match(again.notice, /Already moved/); assert.equal(actor.calls.length, 1, 'idempotent');
  assert.equal((await restoreGmSections(actor, async () => true)).ok, true);
  assert.match(actor._source.system.details.biography.value, /Read Aloud — GM[\s\S]*GM Loot - Rare Salvage/);
  assert.equal(actor.flags['ashen-gate-character-hub'].gmSections, undefined);
  assert.equal(gmSectionsOf(actor).source, 'details', 'round trip: parsed from Details again');
  assert.equal((await restoreGmSections(actor, async () => true)).ok, false, 'nothing left to restore');
  assert.equal((await moveGmSections(bioActor('<p>x</p>'), async () => true)).result, null, 'nothing found: no change');
  for (const user of [users.owner, users.observer]) {
    installGlobals({user});
    for (const call of [() => moveGmSections(actor, async () => true), () => restoreGmSections(actor, async () => true), () => postReadAloud(actor)]) assert.match((await call()).error, /Only a GM/);
  }
});

test('post to chat: a public read-aloud card from the GM only', async () => {
  installGlobals({user: users.gm});
  const sent = []; globalThis.ChatMessage = {create: async d => { sent.push(d); return {id: 'm'}; }};
  try {
    const actor = bioActor(BIO);
    assert.equal((await postReadAloud(actor)).ok, true);
    assert.match(sent[0].content, /agnpc-readaloud-card[\s\S]*The air hums &amp; stings/); assert.equal(sent[0].whisper, undefined);
    assert.equal((await postReadAloud(bioActor('<p>x</p>'))).ok, false);
  } finally { delete globalThis.ChatMessage; }
});
