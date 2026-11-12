/** 0.55.0 Show to players for Things and People. Mocked users, socket and API: proves permissions, audiences, reveal scope, offline users and the
 *  receiver's checks, not Foundry's real socket or the Codex window opening. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installFoundry, gm, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {readThings, writeThings, readThingViews, readThingsLayout, writeThingsLayout} from '../scripts/things-store.mjs';
import {itemAccess} from '../scripts/things.mjs';
import {createTargetShow, SHOW_THING, SHOW_PERSON} from '../scripts/show-targets.mjs';
import {createPeopleService} from '../scripts/people-service.mjs';
import {isTestPlayer} from '../scripts/ag-test-players.mjs';
import {showSummary} from '../scripts/show-dialog.mjs';
import {SOCKET} from '../scripts/party-notes.mjs';
import {MODULE_ID} from '../scripts/model.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
globalThis.CSS ??= {escape: v => String(v)};
const {ThingsPane} = await import('../scripts/things-ui.mjs');
const {PeoplePane} = await import('../scripts/people-ui.mjs');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const h = {btn: (a, l, o = {}) => `<button type="button" data-action="${a}"${Object.entries(o.data ?? {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}${o.title ? ` data-tooltip="${esc(o.title)}"` : ''}><span>${esc(l)}</span></button>`,
  tip: () => '', mark: () => '', notifyError() {}, NOW: ''};
const log = []; globalThis.ui = {notifications: {info: t => log.push(['info', t]), warn: t => log.push(['warn', t]), error: t => log.push(['error', t])}};
const dialogs = []; let asked = [];
globalThis.foundry.applications.api.DialogV2 = {wait: async o => { asked.push(o); return dialogs.shift(); }};
const fakeApp = () => ({element: null, renders: 0, async render() { this.renders++; }, focusBack() {}, confirmDiscard: async () => true, saveFirst: async () => true, searchSoon() {}});

const ITEM = {documentName: 'Item', uuid: 'Item.lamp1', name: '[TEST] Lamp', img: 'icons/svg/light.svg', type: 'loot', system: {description: {value: '<p>Brass</p>'}}};
const users = (list => Object.assign(list, {get: id => list.find(u => u.id === id)}))([
  {id: 'gm', isGM: true, active: true, name: 'GM'}, {id: 'gm2', isGM: true, active: true, name: 'GM2'},
  {id: 'p1', isGM: false, active: true, name: 'Sam'}, {id: 'p2', isGM: false, active: true, name: 'Kit'}, {id: 'p3', isGM: false, active: false, name: 'Off'}, {id: 'p4', isGM: false, active: true, name: 'Tess'}]);
let emitted, settings, testPlayers;
function setup(me = 'gm') {
  const game = installFoundry();
  game.users = users; game.user = users.get(me);
  emitted = []; log.length = 0; dialogs.length = 0; asked = [];
  settings = {playerAccessEnabled: true, thingsForPlayers: true, peopleForPlayers: true}; testPlayers = [];
  const playerAccessFor = u => settings.playerAccessEnabled || testPlayers.includes(u.id);
  const thingsFor = u => settings.thingsForPlayers || testPlayers.includes(u.id), peopleFor = u => settings.peopleForPlayers || testPlayers.includes(u.id);
  const showTargets = createTargetShow({users, currentUser: () => game.user, socket: {emit: (...a) => emitted.push(a)},
    mayOpen: (u, kind) => (kind === 'thing' ? playerAccessFor(u) && thingsFor(u) : playerAccessFor(u) && peopleFor(u)),
    getView: async () => null, autoOpen: () => true, open: async () => true, notify() {}});
  const pc = (id, name, owner) => ({id, name, type: 'character', hasPlayerOwner: true, flags: {}, getFlag: () => undefined, testUserPermission: u => u.id === owner});
  const npc = (id, def) => ({id, name: def.name, uuid: `Actor.${id}`, img: '', type: 'npc', flags: {'ashen-gate-manager': {source: {definition: def}}},
    getFlag(scope, key) { return this.flags[scope]?.[key]; }, async setFlag(scope, key, v) { (this.flags[scope] ??= {})[key] = structuredClone(v); return this; }});
  game.actors = {contents: [npc('mira', {id: 'NPC-TEST-MIRA', entity_type: 'NPC', name: '[TEST] Mira', role: 'Keeper', appearance: 'Grey cloak', wants: 'SECRET-WANTS', gm_notes: ['SECRET-NOTE'], stat_block: 'SECRET-STATS'}),
    pc('a1', '[TEST] Ash', 'p1'), pc('a2', '[TEST] Bo', 'p2'), pc('a4', '[TEST] Cy', 'p4')]};
  game.settings = {get: () => false};
  const people = createPeopleService({game, moduleId: MODULE_ID, access: u => playerAccessFor(u) && peopleFor(u)});
  const mod = {version: MODULE_VERSION, active: true};
  mod.api = createApi({version: MODULE_VERSION, isGM: () => game.user.isGM, playerAccessEnabled: () => settings.playerAccessEnabled, thingsForPlayers: () => settings.thingsForPlayers, setPlayerAccess: async () => {},
    readAll, writeAll, readViews, placeNote, open: () => {}, openLocation: () => {}, playerIds: () => ['p1', 'p2', 'p3', 'p4'], showTargets, people, openPlayerView: () => {},
    things: {readAll: readThings, writeAll: writeThings, readLayout: readThingsLayout, writeLayout: writeThingsLayout, readViews: readThingViews, playerIds: () => ['p1', 'p2', 'p3', 'p4'],
      resolveItem: async () => ITEM, canOpen: uuid => itemAccess(uuid, game.user, {fromUuidSync: () => ITEM}), open: async () => {}}});
  game.modules = {get: id => id === MODULE_ID ? mod : null};
  return {game, api: mod.api, t: mod.api.things, people: mod.api.people, showTargets, actors: game.actors.contents};
}
const asUser = (game, id) => { game.user = users.get(id); };
const sent = () => emitted.map(([chan, msg, opts]) => ({chan, msg, to: opts?.recipients}));

// ---------- Things ----------
test('api.things.show is GM only, sends only the opaque key on the module socket, to connected users who may see it, other GMs included', async () => {
  const { game, t } = setup();
  const th = await t.save({name: 'REAL-NAME', lore: '<p>REAL-LORE</p>'}); await t.setState(th.id, 'revealed');
  const r = await t.show(th.id);
  assert.deepEqual(sent().map(s => [s.chan, s.msg.type, s.to]), [[SOCKET, SHOW_THING, ['gm2', 'p1', 'p2', 'p4']]]);
  assert.equal(sent()[0].msg.ref, t.get(th.id).key); assert.equal(sent()[0].msg.userId, 'gm'); assert.doesNotMatch(JSON.stringify(emitted), /THING-|REAL-/);
  assert.deepEqual([r.sent, r.recipients, r.offline, r.revealed], [3, 4, ['p3'], false], 'three players reached, one offline');
  assert.match(showSummary(r), /Shown to 3 players\. Not reached: 1 offline/);
  for (const u of ['p1', 'gm2']) { if (u !== 'gm2') { asUser(game, u); await assert.rejects(() => t.show(th.id), /Only the GM/); } }
  asUser(game, 'gm'); await assert.rejects(() => t.show(th.id, {mode: 'nobody'}), /Unknown audience/); await assert.rejects(() => t.show('THING-NOPE'), /No Thing found/);
  await assert.rejects(() => t.show(th.id, {mode: 'selected', userIds: ['gm2']}), /Not a player/); await assert.rejects(() => t.show(th.id, {mode: 'selected', userIds: []}), /at least one player/);
});

test('audiences: one chosen player reaches only that player; a chosen player outside the audience or offline is reported, never sent to; the Thing\'s own audience still rules', async () => {
  const { t } = setup();
  const th = await t.save({name: '[TEST] Lamp'}); await t.setState(th.id, 'revealed');
  let r = await t.show(th.id, {mode: 'selected', userIds: ['p2']});
  assert.deepEqual(sent().at(-1).to, ['p2']); assert.equal(r.sent, 1); assert.match(showSummary(r), /^Shown to 1 player\.$/);
  r = await t.show(th.id, {mode: 'selected', userIds: ['p1', 'p3', 'p4']}); assert.deepEqual(sent().at(-1).to, ['p1', 'p4']); assert.deepEqual(r.offline, ['p3']);
  await t.setAudience(th.id, {mode: 'selected', userIds: ['p1']});
  r = await t.show(th.id, {mode: 'selected', userIds: ['p1', 'p2']}); assert.deepEqual(sent().at(-1).to, ['p1']); assert.deepEqual(r.outside, ['p2']);
  assert.match(showSummary(r), /can't see it \(not in its audience\)/);
  r = await t.show(th.id); assert.deepEqual(sent().at(-1).to, ['gm2', 'p1'], 'everyone: only those in the audience (and the other GM)');
  const n = emitted.length;
  r = await t.show(th.id, {mode: 'selected', userIds: ['p2']}); assert.equal(emitted.length, n, 'nobody reachable: nothing is sent'); assert.equal(r.sent, 0); assert.match(showSummary(r), /No players were reached/);
});

test('Player Access and the Things switch are enforced when sending; a Test player counts as allowed', async () => {
  const { t } = setup();
  const th = await t.save({name: '[TEST] Lamp'}); await t.setState(th.id, 'revealed');
  settings.thingsForPlayers = false;
  let r = await t.show(th.id); assert.deepEqual(r.blocked, ['p1', 'p2', 'p4']); assert.equal(r.sent, 0);
  assert.equal(emitted.filter(e => e[1].type === SHOW_THING).length, 1, 'only the other GM was sent to'); assert.deepEqual(sent().at(-1).to, ['gm2']);
  testPlayers = ['p2']; emitted.length = 0; r = await t.show(th.id); assert.deepEqual(sent().at(-1).to, ['gm2', 'p2'], 'a Test player still gets it'); assert.deepEqual(r.blocked, ['p1', 'p4']);
  assert.match(showSummary(r), /have this tab turned off/);
  testPlayers = []; settings.thingsForPlayers = true; settings.playerAccessEnabled = false; emitted.length = 0; r = await t.show(th.id); assert.equal(r.blocked.length, 3);
  assert.equal(isTestPlayer({id: 'p2', isGM: false}, {modules: {get: () => ({active: false})}}), false);
});

test('a Hidden Thing becomes Revealed only when the GM chooses Show with reveal (the window confirms first); an Unidentified Thing stays unidentified', async () => {
  const { t } = setup();
  const th = await t.save({name: '[TEST] Lamp', lore: '<p>Brass</p>'});
  await assert.rejects(() => t.show(th.id), e => e.code === 'hidden' && /hidden/.test(e.message));
  assert.equal(t.get(th.id).state, 'hidden'); assert.equal(emitted.length, 0);
  const r = await t.show(th.id, {reveal: true});
  assert.equal(r.revealed, true); assert.equal(t.get(th.id).state, 'revealed'); assert.ok(t.get(th.id).published); assert.equal(emitted.length, 1);
  const u = await t.save({name: 'REAL', unidentifiedLabel: 'Bundle'}); await t.setState(u.id, 'unidentified');
  const r2 = await t.show(u.id); assert.equal(r2.revealed, false); assert.equal(t.get(u.id).state, 'unidentified');
  // the window: Cancel on the short dialog changes nothing
  const pane = new ThingsPane(fakeApp(), h);
  const hidden = await t.save({name: '[TEST] Rope'});
  pane.select(hidden.id);
  dialogs.push(false); await pane.showToPlayers();
  assert.match(asked.at(-1).window.title, /^Reveal and show\?$/); assert.equal(asked.at(-1).buttons[1].label, 'Reveal and show'); assert.equal(t.get(hidden.id).state, 'hidden');
  dialogs.push(true, {mode: 'selected', ids: ['p1']}); emitted.length = 0; await pane.showToPlayers();
  assert.equal(t.get(hidden.id).state, 'revealed'); assert.deepEqual(sent().at(-1).to, ['p1']); assert.equal(log.at(-1)[1], 'Shown to 1 player.');
  assert.match(pane.editorHtml(), /data-action="thing-show"[^>]*data-tooltip="Opens this Thing/);
});

test('the show window asks Everyone or Chosen players; choosing Chosen players with nobody ticked is refused with a hint', async () => {
  const { t } = setup();
  const th = await t.save({name: '[TEST] Lamp'}); await t.setState(th.id, 'revealed');
  const pane = new ThingsPane(fakeApp(), h); pane.select(th.id);
  dialogs.push({mode: 'selected', ids: undefined}); await pane.showToPlayers();
  assert.equal(log.at(-1)[0], 'warn'); assert.match(log.at(-1)[1], /Tick at least one player/); assert.equal(emitted.length, 0);
  const html = asked.at(-1).content;
  assert.match(html, /<select[^>]*name="mode"/); assert.match(html, /Everyone who can see it/); assert.match(html, /Chosen players/);
  for (const name of ['Sam', 'Kit', 'Tess']) assert.ok(html.includes(`> ${name}`) || html.includes(name), name);
  assert.match(html, /Off \(offline\)/); assert.equal(asked.at(-1).window.title, 'Show [TEST] Lamp to players');
  dialogs.push({mode: 'everyone'}); await pane.showToPlayers(); assert.equal(sent().at(-1).to.length, 4);
});

test('the receiver opens a card only for an active GM sender, when this user may read the tab, and the player view returns it; a repeat is ignored', async () => {
  const opened = [], notes = []; let view = {key: 'abcdef123456abcd', name: 'Lamp'}, ok = true, access = true, auto = true, now = 1000;
  const me = {current: 'p1'};
  const svc = createTargetShow({users, currentUser: () => users.get(me.current), socket: {emit() {}}, mayOpen: () => access, getView: async (kind, ref) => (view ? {...view, kind, ref} : null),
    autoOpen: () => auto, open: async (kind, ref) => { opened.push([kind, ref]); return ok; }, notify: t => notes.push(t), now: () => now, wait: async () => {}});
  const msg = (over = {}) => ({type: SHOW_THING, ref: 'abcdef123456abcd', userId: 'gm', ...over});
  assert.equal(await svc.onSocket({type: 'other'}, 'gm'), false);
  await svc.onSocket(msg({userId: 'p2'}), 'p2'); assert.equal(opened.length, 0, 'a player cannot broadcast');
  await svc.onSocket(msg(), 'p4'); assert.equal(opened.length, 0);
  await svc.onSocket(msg({userId: 'gm2'}), 'gm'); assert.equal(opened.length, 0, 'the sender id must match the server-supplied one');
  await svc.onSocket(msg({ref: 'THING-ABCD1234'}), 'gm'); assert.equal(opened.length, 0, 'a THING id is not a key');
  access = false; await svc.onSocket(msg(), 'gm'); assert.equal(opened.length, 0, 'Player Access or the switch is off'); access = true;
  await svc.onSocket(msg(), 'gm'); assert.deepEqual(opened, [['thing', 'abcdef123456abcd']]);
  await svc.onSocket(msg(), 'gm'); assert.equal(opened.length, 1, 'repeat within a second'); now += 1500;
  view = null; now += 1500; await svc.onSocket(msg(), 'gm'); assert.equal(opened.length, 1); assert.deepEqual(notes, [], 'not visible to this user: open nothing, say nothing');
  view = {key: 'x', name: 'Lamp'}; ok = false; now += 1500; await svc.onSocket(msg(), 'gm'); assert.deepEqual(notes, ['The GM is showing Lamp.'], 'could not open (typing or unsaved edits): a notification');
  auto = false; ok = true; now += 1500; await svc.onSocket(msg(), 'gm'); assert.equal(notes.length, 2);
  me.current = 'gm'; now += 1500; await svc.onSocket(msg(), 'gm'); assert.equal(opened.length, 2, 'the sender\'s own client opens nothing');
  me.current = 'p1'; auto = true; now += 1500; await svc.onSocket({type: SHOW_PERSON, ref: 'NPC-TEST-MIRA', userId: 'gm'}, 'gm'); assert.deepEqual(opened.at(-1), ['person', 'NPC-TEST-MIRA']);
  await svc.onSocket({type: SHOW_PERSON, ref: '../../x y', userId: 'gm'}, 'gm'); assert.equal(opened.length, 3);
});

// ---------- People ----------
test('api.people.show is GM only and needs the party or at least one character', async () => {
  const { game, people } = setup();
  await assert.rejects(() => people.show('NPC-TEST-MIRA', {}), /Choose the party or at least one character/);
  await assert.rejects(() => people.show('NPC-TEST-MIRA', {party: true, characters: ['a1']}), /not both/);
  await assert.rejects(() => people.show('NPC-TEST-MIRA', {characters: ['Nobody']}), /not a player character/);
  await assert.rejects(() => people.show('NPC-NOPE', {party: true}), /not in this world/);
  assert.equal(emitted.length, 0);
  asUser(game, 'p1'); await assert.rejects(() => people.show('NPC-TEST-MIRA', {party: true}), /Only the GM/);
});

test('people: Show reveals only the basics (never a GM-only field) to the party, then opens it on every connected player\'s screen', async () => {
  const { people, actors } = setup();
  const r = await people.show('NPC-TEST-MIRA', {party: true});
  assert.ok(r.revealed.length > 0 && r.revealed.includes('discovery')); assert.equal(r.name, '[TEST] Mira');
  const state = actors[0].flags[MODULE_ID].people;
  assert.equal(state.discovery.party, true); assert.equal(state.fields.wants?.party ?? false, false, 'the secret "wants" stays hidden'); assert.equal(state.fields.gm_notes, undefined);
  assert.deepEqual(sent().at(-1).to, ['p1', 'p2', 'p4']); assert.deepEqual(r.offline, ['p3']); assert.equal(sent().at(-1).msg.type, SHOW_PERSON); assert.equal(sent().at(-1).msg.ref, 'NPC-TEST-MIRA');
  assert.doesNotMatch(JSON.stringify(emitted), /SECRET|Grey cloak|Keeper|Mira/, 'only the id travels');
  const out = JSON.stringify(await people.forPlayer());
  assert.doesNotMatch(out, /SECRET/);
});

test('people: Show to chosen characters reveals to those characters only and opens it for the players who own them (one player = one character)', async () => {
  const { people, actors, game } = setup();
  const r = await people.show('NPC-TEST-MIRA', {characters: ['a1']});
  const state = actors[0].flags[MODULE_ID].people;
  assert.equal(state.discovery.party, false); assert.deepEqual(state.discovery.actors, ['a1']);
  assert.deepEqual(sent().at(-1).to, ['p1']); assert.equal(r.sent, 1);
  const r2 = await people.show('NPC-TEST-MIRA', {characters: ['[TEST] Cy', 'a2']});
  assert.deepEqual(sent().at(-1).to, ['p2', 'p4'].sort()); assert.deepEqual(actors[0].flags[MODULE_ID].people.discovery.actors.sort(), ['a1', 'a2', 'a4'], 'reveals add to what was already revealed');
  void r2;
  const mine = await people.show('NPC-TEST-MIRA', {characters: ['a1']});
  assert.deepEqual(mine.revealed, [], 'already revealed: nothing changes, it is still opened'); assert.deepEqual(sent().at(-1).to, ['p1']);
  void game;
});

test('people: an offline owner is reported and sees it next time; People off for a player blocks the open, not the GM-set reveal', async () => {
  const { people, actors } = setup();
  const r = await people.show('NPC-TEST-MIRA', {characters: ['a1', 'a2']}); void r;
  users.get('p2').active = false;
  const off = await people.show('NPC-TEST-MIRA', {characters: ['a2']});
  assert.equal(off.sent, 0); assert.deepEqual(off.offline, ['p2']); assert.match(showSummary(off), /No players were reached\. Not reached: 1 offline/);
  users.get('p2').active = true;
  settings.peopleForPlayers = false; const blocked = await people.show('NPC-TEST-MIRA', {party: true});
  assert.deepEqual(blocked.blocked.sort(), ['p1', 'p2', 'p4']); assert.equal(blocked.sent, 0); assert.equal(actors[0].flags[MODULE_ID].people.discovery.party, true, 'the reveal was still made');
  testPlayers = ['p4']; const tp = await people.show('NPC-TEST-MIRA', {party: true}); assert.deepEqual(sent().at(-1).to, ['p4'], 'a Test player is reached'); assert.equal(tp.sent, 1);
});

test('the People window: Show to Players beside Reveal to…, asks Whole party or Chosen characters, and reports who was reached', async () => {
  const { people } = setup();
  const pane = new PeoplePane(fakeApp(), h);
  pane.selectedId = 'NPC-TEST-MIRA';
  const html = pane.detailHtml(people.list());
  assert.match(html, /data-action="people-show" data-id="NPC-TEST-MIRA"[^>]*data-tooltip="Reveals the basics/); assert.match(html, /data-action="people-reveal-to"/);
  dialogs.push({mode: 'characters', ids: ['a1']}); await pane.onAction('people-show', {dataset: {id: 'NPC-TEST-MIRA'}});
  assert.match(asked.at(-1).content, /Whole party/); assert.match(asked.at(-1).content, /Chosen characters/); assert.match(asked.at(-1).content, /\[TEST\] Ash \(Sam\)/);
  assert.deepEqual(sent().at(-1).to, ['p1']); assert.equal(log.at(-1)[1], 'Shown to 1 player.');
  dialogs.push({mode: 'characters', ids: undefined}); const n = emitted.length; await pane.onAction('people-show', {dataset: {id: 'NPC-TEST-MIRA'}});
  assert.equal(emitted.length, n); assert.match(log.at(-1)[1], /Tick at least one character/);
  dialogs.push({mode: 'party'}); await pane.onAction('people-show', {dataset: {id: 'NPC-TEST-MIRA'}}); assert.deepEqual(sent().at(-1).to, ['p1', 'p2', 'p4']);
});

test('the sender checks: only a GM sends, and the Thing key must be real', async () => {
  const { game, showTargets } = setup('p1');
  assert.throws(() => showTargets.sendThing({key: 'abcdef123456abcd', state: 'revealed', published: {name: 'x'}, audience: {mode: 'everyone', userIds: []}}), /Only the GM/);
  assert.throws(() => showTargets.sendPerson('NPC-TEST-MIRA', ['p2']), /Only the GM/);
  asUser(game, 'gm'); assert.throws(() => showTargets.sendThing({key: 'not a key', state: 'revealed', published: {}}), /hidden/);
  assert.throws(() => showTargets.sendPerson('../x', ['p2']), /No person/);
  assert.deepEqual(showTargets.sendPerson('NPC-TEST-MIRA', []), {sent: 0, recipients: 0, offline: [], outside: [], blocked: [], skipped: []});
});
