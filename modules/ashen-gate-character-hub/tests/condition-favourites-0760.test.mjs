/** 0.76.0: favourite conditions (GM Setup) replace the per-browser recents. Mocked Foundry: logic, markup and CSS text, not the live Forge window. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import * as fav from '../scripts/condition-favourites.mjs';
import * as conds from '../scripts/conditions.mjs';
import {gmSetupTab} from '../scripts/companion-views.mjs';
import {ACTIONS, EDITS} from '../scripts/sheet.mjs';
import {MODULE_ID} from '../scripts/constants.mjs';

const ALL = ['blinded', 'prone', 'exhaustion', 'poisoned', 'frightened', 'grappled', 'restrained', 'stunned', 'charmed', 'deafened'];
const LABEL = id => id[0].toUpperCase() + id.slice(1);
function world({user = users.gm, ids = ALL, stored} = {}) {
  installGlobals({user, settings: stored === undefined ? {} : {[fav.SETTING]: stored}});
  CONFIG.statusEffects = ids.map(id => ({id, img: `s/${id}.svg`}));
  CONFIG.DND5E.conditionTypes = Object.fromEntries(ids.map(id => [id, {label: LABEL(id)}]));
  game.settings.get = (scope, key) => game.settings.store[key];
  game.settings.set = async (scope, key, v) => { game.settings.store[key] = v; };
  game.actors = Object.assign([], {get: () => null});
  return game.settings.store;
}
const choices = () => conds.conditionChoices(null);
const quick = html => [...html.matchAll(/data-action="cond-quick" data-status="([^"]+)"/g)].map(m => m[1]);
const strip = () => conds.conditionsStripHtml({actor: makeActor(), editable: true, sheet: {}});
const sheet = () => ({favDraft: null, rendered: 0, render() { this.rendered++; }});

test('default list: Prone, Poisoned, Frightened, Grappled, Restrained, Stunned, only those that exist', () => {
  world();
  assert.deepEqual(quick(strip()), ['prone', 'poisoned', 'frightened', 'grappled', 'restrained', 'stunned']);
  world({ids: ['blinded', 'prone', 'poisoned', 'exhaustion']});
  assert.deepEqual(quick(strip()), ['prone', 'poisoned'], 'missing conditions are skipped, nothing invented');
  assert.deepEqual(fav.defaultFavourites(choices()), ['prone', 'poisoned']);
});

test('a configured list shows in the stored order; the drop-down keeps every other condition', () => {
  world({stored: ['stunned', 'blinded']});
  const html = strip();
  assert.deepEqual(quick(html), ['stunned', 'blinded']);
  assert.match(html, /<option value="deafened">/);
  world({stored: []});
  assert.doesNotMatch(strip(), /cond-quick|agch-conds__favourites/, 'a saved empty list means no quick buttons');
});

test('unknown, duplicate and non-string ids are ignored and the list is capped at 6', () => {
  world({stored: ['nope', 'prone', 'prone', 7, null, 'blinded', 'charmed', 'deafened', 'stunned', 'grappled', 'restrained']});
  assert.deepEqual(quick(strip()), ['prone', 'blinded', 'charmed', 'deafened', 'stunned', 'grappled']);
  world({stored: 'garbage'});
  assert.deepEqual(quick(strip()).length, 6, 'an unreadable value falls back to the default');
  assert.equal(fav.MAX_FAVOURITES, 6);
});

test('GM-only write: players are refused and nothing is stored; the GM saves, bad lists are refused', async () => {
  let store = world({user: users.owner});
  const r = await fav.setFavourites(['prone'], choices());
  assert.equal(r.ok, false); assert.equal(fav.SETTING in store, false);
  assert.equal((await fav.resetFavourites(choices())).ok, false);
  store = world();
  assert.deepEqual((await fav.setFavourites(['blinded', 'prone'], choices())).result, ['blinded', 'prone']);
  assert.deepEqual(store[fav.SETTING], ['blinded', 'prone']);
  for (const bad of [['nope'], ['prone', 'prone'], ALL.slice(0, 7), 'prone', null]) assert.equal((await fav.setFavourites(bad, choices())).ok, false);
  assert.deepEqual(store[fav.SETTING], ['blinded', 'prone'], 'a refused write changes nothing');
});

test('reset restores the default list (the ones that exist)', async () => {
  const store = world({stored: ['blinded']});
  assert.equal((await fav.resetFavourites(choices())).ok, true);
  assert.deepEqual(store[fav.SETTING], [...fav.DEFAULT_FAVOURITES]);
});

test('GM Setup card is a draft form: edits stay in the draft, Save Changes writes, Cancel discards, Unsaved changes shows', async () => {
  const store = world(), s = sheet();
  let html = gmSetupTab({sheet: s});
  assert.match(html, /Favourite conditions/); assert.doesNotMatch(html, /Unsaved changes<\/span>/);
  EDITS['fav-add'](s, {value: 'blinded'});
  assert.equal(fav.workingFavourites(s, choices()).includes('blinded'), false, 'the cap holds: the default list is already full');
  ACTIONS['fav-remove'](s, {dataset: {status: 'stunned'}});
  EDITS['fav-add'](s, {value: 'blinded'});
  ACTIONS['fav-down'](s, {dataset: {status: 'prone'}});
  assert.equal(fav.SETTING in store, false, 'nothing is written until Save Changes');
  html = gmSetupTab({sheet: s});
  assert.match(html, /data-fav-status[^>]*data-ag-dirty="true">Unsaved changes/);
  assert.match(html, /data-action="fav-cancel"[\s\S]*data-fav-status[\s\S]*data-action="fav-save"/, 'Cancel left, Save Changes right');
  const r = await ACTIONS['fav-save'](s);
  assert.equal(r.ok, true); assert.deepEqual(store[fav.SETTING], ['poisoned', 'prone', 'frightened', 'grappled', 'restrained', 'blinded']);
  assert.equal(s.favDraft, null);
  EDITS['fav-add'](s, {value: 'charmed'});
  assert.equal(fav.workingFavourites(s, choices()).length, 6, 'the cap holds in the draft');
  ACTIONS['fav-remove'](s, {dataset: {status: 'blinded'}}); ACTIONS['fav-cancel'](s);
  assert.equal(s.favDraft, null); assert.equal(fav.SETTING in {...store, x: 1}, true);
  ACTIONS['fav-remove'](s, {dataset: {status: 'prone'}}); ACTIONS['fav-reset'](s);
  assert.deepEqual(s.favDraft, [...fav.DEFAULT_FAVOURITES]);
});

test('a player never gets the GM Setup tab or a way to save, and the buttons give players no new action', async () => {
  world({user: users.owner});
  const s = sheet(); EDITS['fav-add'](s, {value: 'blinded'});
  assert.equal((await ACTIONS['fav-save'](s)).ok, false);
  assert.equal(game.settings.store[fav.SETTING], undefined);
  const me = makeActor(); me.toggleStatusEffect = async id => { me.statuses.add(id); return true; };
  const viewer = conds.conditionsStripHtml({actor: me, editable: false, sheet: {}});
  assert.match(viewer, /data-action="cond-quick"[^>]*disabled/, 'an observer sees the buttons disabled, as before');
  assert.match(strip(), /data-action="cond-quick"(?![^>]*disabled)/, 'an owner can use them through the same applyCondition rules');
});

test('quick buttons render with fixed-size icons, in markup and in CSS', () => {
  world();
  const html = strip();
  const quickHtml = html.slice(html.indexOf('agch-conds__favourites'), html.indexOf('agnpc-conds__chips'));
  const imgs = quickHtml.match(/<img\b[^>]*>/g) ?? [];
  assert.equal(imgs.length, 6);
  for (const t of imgs) assert.match(t, /width="20" height="20"/);
  const css = fs.readFileSync(new URL('../styles/npc-sheet.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const r = css.split('}').map(x => x.trim()).filter(x => x.startsWith('.agnpc-app .agnpc-conds img {')).join(' ');
  for (const re of [/width: 1\.25rem/, /height: 1\.25rem/, /max-width: 1\.25rem/, /max-height: 1\.25rem/, /flex: none/]) assert.match(r, re);
  const card = gmSetupTab({sheet: sheet()});
  for (const t of card.match(/agch-favs__row">(<img\b[^>]*>)/g)) assert.match(t, /width="20" height="20"/);
  const hub = fs.readFileSync(new URL('../styles/character-hub.css', import.meta.url), 'utf8');
  assert.match(hub, /\.agch-favs__row img \{[^}]*width: 1\.25rem[^}]*max-height: 1\.25rem/);
});

test('no recents code is left; the old key is only ever named by the inert retire function', async () => {
  const dir = new URL('../scripts/', import.meta.url);
  for (const f of fs.readdirSync(dir)) {
    const src = fs.readFileSync(new URL(f, dir), 'utf8');
    for (const re of [/rememberCondition/, /recentConditions\s*\(/, /RECENT_MAX/, /RECENT_SETTING/, /registerConditionSettings/, /__recent\b/, /Recent conditions/])
      assert.doesNotMatch(src, re, `${f} still has ${re}`);
    if (f !== 'condition-favourites.mjs') assert.doesNotMatch(src, /recentConditions/, f);
  }
  const store = world(); store.recentConditions = ['prone'];
  const calls = []; game.settings.get = () => calls.push('get'); game.settings.set = async () => calls.push('set');
  for (let i = 0; i < 3; i++) assert.deepEqual(fav.retireRecentConditions(), {ok: true, key: 'recentConditions', changed: false});
  assert.deepEqual(calls, []); assert.deepEqual(store.recentConditions, ['prone'], 'stored data is left alone');
  assert.equal(MODULE_ID, 'ashen-gate-character-hub');
});
