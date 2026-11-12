/** 0.49.0: clicking a Region's name opens it; its chevron button alone folds it. Mocked Foundry: logic and HTML, not the live window. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installFoundry} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
globalThis.CSS ??= {escape: v => String(v)};
const {LocationsApp} = await import('../scripts/app.mjs');

async function seed() {
  const game = installFoundry();
  const mod = {version: MODULE_VERSION, active: true};
  mod.api = createApi({version: MODULE_VERSION, isGM: () => game.user.isGM, playerAccessEnabled: () => true, setPlayerAccess: async () => {}, readAll, writeAll, readViews, placeNote, open: () => {}, openLocation: () => {}});
  game.modules = {get: id => id === 'ashen-gate-locations' ? mod : null};
  const api = mod.api, ids = {};
  for (const [k, name, extra] of [['north', 'North', {isRegion: true}], ['keep', 'Keep', {isRegion: true}], ['hall', 'Hall', {}], ['pier', 'Pier', {}]]) ids[k] = (await api.saveLocation({id: `LOC-${k.toUpperCase()}`, name: `[TEST] ${name}`, ...extra})).id;
  await api.moveLocation(ids.keep, ids.north); await api.moveLocation(ids.hall, ids.keep);
  return ids;
}
const pane = html => html.slice(html.indexOf('<aside'), html.indexOf('</aside>'));
const head = (html, id) => pane(html).match(new RegExp(`<h3 class="agl-group__title agl-rgroup__title[^"]*">(?:(?!</h3>).)*data-id="${id}"(?:(?!</h3>).)*</h3>`, 's'))?.[0] ?? '';

test('a Region header is two buttons: a chevron that folds (aria-label, aria-expanded) and the name that opens; the old arrow button is gone', async () => {
  const ids = await seed();
  const app = new LocationsApp(); app.render = async () => {};
  const html = pane(await app._renderHTML());
  const h = head(html, ids.north);
  assert.match(h, new RegExp(`<button type="button" class="agl-rgroup__chev" data-action="region-fold" data-id="${ids.north}" aria-expanded="(true|false)" aria-label="(Collapse|Expand) \\[TEST\\] North"`));
  assert.match(h, new RegExp(`class="agl-group__head ag-eyebrow agl-rgroup__name[^"]*"[^>]*data-action="select" data-id="${ids.north}"><span>\\[TEST\\] North</span>`));
  assert.doesNotMatch(html, /fa-arrow-right/, 'no separate arrow beside the header');
  assert.equal((h.match(/<button/g) ?? []).length, 2);
});
test('clicking the name selects the Region and never folds or unfolds it; the chevron folds without selecting', async () => {
  const ids = await seed();
  const app = new LocationsApp(); app.render = async () => {};
  app.select(ids.hall); await app._renderHTML();
  const state = async id => (head(pane(await app._renderHTML()), id).match(/aria-expanded="(true|false)"/) ?? [])[1];
  assert.equal(await state(ids.keep), 'true');
  await app.onAction({dataset: {action: 'region-fold', id: ids.keep}});
  assert.equal(await state(ids.keep), 'false'); assert.equal(app.selectedId, ids.hall, 'the chevron does not select');
  await app.onAction({dataset: {action: 'select', id: ids.keep}});
  assert.equal(app.selectedId, ids.keep);
  assert.equal(await state(ids.keep), 'false', 'opening a collapsed Region leaves it collapsed');
  await app.onAction({dataset: {action: 'region-fold', id: ids.keep}});
  assert.equal(await state(ids.keep), 'true'); assert.equal(app.selectedId, ids.keep);
  await app.onAction({dataset: {action: 'select', id: ids.north}});
  assert.equal(await state(ids.north), 'true', 'and an open one stays open'); assert.match(head(pane(await app._renderHTML()), ids.north), /is-selected[^>]*aria-current="true"/);
});
test('both controls are real buttons, so Enter and Space work; focus selectors survive a redraw', async () => {
  const ids = await seed();
  const app = new LocationsApp(); app.render = async () => {};
  const h = head(pane(await app._renderHTML()), ids.north);
  assert.ok(!/<(a|div|span)[^>]*(onclick|role="button")/.test(h));
  const {focusSelector} = await import('../scripts/keep-view.mjs');
  const attr = {tagName: 'BUTTON', getAttribute: k => ({'data-action': 'region-fold', 'data-id': ids.north})[k] ?? null};
  assert.match(focusSelector(attr), /button\[data-action="region-fold"\]\[data-id=/);
});
