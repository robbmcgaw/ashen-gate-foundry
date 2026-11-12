/** 0.74.2: the header menu's People item prefers Codex's api.people and falls back to Manager's api.codex. Mocked Foundry: proves the
 *  availability rules, the call order, the labels and the version strings; it does not prove the live Codex or Manager windows. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, users} from './foundry-mock.mjs';
import {codexAvailable, codexBtn, openCodex, peopleProvider} from '../scripts/codex.mjs';
import {moreItems} from '../scripts/views.mjs';
import {HELP_HTML} from '../scripts/help.mjs';
import {ACTIONS} from '../scripts/sheet.mjs';
import {VERSION} from '../scripts/constants.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit
const MODULE_VERSION_RE = MODULE_VERSION.replaceAll('.', '\\.');

const calls = [];
const people = ({can = true, open = true} = {}) => ({active: true, api: {people: {playersCanSee: () => can, ...(open ? {openPlayerView: async id => { calls.push(['people.open', id]); return 'P'; }} : {})}}});
const manager = ({access = true} = {}) => ({active: true, api: {codex: {playerAccessEnabled: () => access, openPlayerView: async () => { calls.push(['manager.open']); return 'M'; }}}});
const setup = (user, {p, m} = {}) => {
  calls.length = 0;
  installGlobals({user, modules: {...(p ? {'ashen-gate-locations': p} : {}), ...(m ? {'ashen-gate-manager': m} : {})}});
};

test('availability matrix: People / Manager forwarder / GM / player / switch off', () => {
  const rows = [
    // [label, user, People, Manager, expected available, provider]
    ['GM, People on', users.gm, people(), null, true, 'people'],
    ['GM, People switched off for players', users.gm, people({can: false}), null, true, 'people'],
    ['player, People on', users.owner, people(), null, true, 'people'],
    ['player, People off', users.owner, people({can: false}), null, false, 'people'],
    ['player, People off but Manager would say yes: People wins', users.owner, people({can: false}), manager({access: true}), false, 'people'],
    ['GM, Manager only', users.gm, null, manager(), true, 'manager'],
    ['player, Manager only, shared', users.owner, null, manager({access: true}), true, 'manager'],
    ['player, Manager only, not shared', users.owner, null, manager({access: false}), false, 'manager'],
    ['GM, neither', users.gm, null, null, false, null],
    ['player, neither', users.owner, null, null, false, null],
    ['People without openPlayerView falls back to Manager', users.owner, people({open: false}), manager(), true, 'manager'],
    ['inactive Codex is ignored', users.gm, {active: false, api: people().api}, null, false, null]
  ];
  for (const [label, user, p, m, want, provider] of rows) {
    setup(user, {p, m});
    assert.equal(codexAvailable(), want, label);
    assert.equal(peopleProvider(), provider, label);
    assert.equal(codexBtn() !== '', want, `${label}: button`);
  }
});

test('a throwing playersCanSee hides the item for a player instead of breaking', () => {
  setup(users.owner, {p: {active: true, api: {people: {playersCanSee: () => { throw new Error('x'); }, openPlayerView: async () => 1}}}});
  assert.equal(codexAvailable(), false);
});

test('open goes to People first, even when Manager is also present', async () => {
  setup(users.gm, {p: people(), m: manager()});
  const r = await openCodex();
  assert.equal(r.ok, true); assert.equal(r.result, 'P');
  assert.deepEqual(calls, [['people.open', undefined]]);
  assert.equal((await ACTIONS['codex-open']({menu: 'more', render() {}})).result, 'P');
});

test('fallback: Manager api.codex opens only when People is missing', async () => {
  setup(users.owner, {m: manager()});
  assert.equal((await openCodex()).result, 'M');
  assert.deepEqual(calls, [['manager.open']]);
});

test('neither module: refused with a short reason, no throw; players told when People is off', async () => {
  setup(users.gm);
  const r = await openCodex();
  assert.equal(r.ok, false); assert.match(r.error, /People is not available/);
  assert.deepEqual(moreItems({menu: 'more'}).map(i => i[1]).includes('People'), false);
  setup(users.owner, {p: people({can: false})});
  assert.match((await openCodex()).error, /hasn't shared People/);
  assert.deepEqual(calls, []);
});

test('open errors are reported, not thrown', async () => {
  setup(users.gm, {p: {active: true, api: {people: {playersCanSee: () => true, openPlayerView: async () => { throw new Error('boom'); }}}}});
  assert.deepEqual(await openCodex(), {ok: false, error: 'People: boom'});
});

test('labels: the menu entry reads Open People… with a People tooltip; no NPC Codex wording in the UI', () => {
  setup(users.gm, {p: people()});
  const html = codexBtn({menu: true});
  assert.match(html, /Open People…/); assert.match(html, /data-action="codex-open"/); assert.match(html, /agch-menu__btn/);
  assert.match(html, /People in Codex/); assert.doesNotMatch(html, /NPC Codex/);
  assert.ok(moreItems({menu: 'more'}).some(([, name]) => name === 'People'));
  assert.match(HELP_HTML, /Open People…/); assert.doesNotMatch(HELP_HTML, /NPC Codex/);
  const readme = fs.readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /Open People…/);
});

test('version strings are 0.76.15 everywhere', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.equal(VERSION, MODULE_VERSION); assert.equal(m.version, MODULE_VERSION);
  assert.match(m.download, new RegExp(String.raw`ashen-gate-character-hub-v${MODULE_VERSION_RE}\/ashen-gate-character-hub\.zip$`));
  assert.match(fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), new RegExp(String.raw`^## ${MODULE_VERSION_RE} `));
});
