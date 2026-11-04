// 0.4.1 drag-to-place editor. Mocked: pure rules, the saved data, the draft/save/cancel flow and the pointer and key handling on stand-in elements.
// No layout engine and no live Foundry here; how it feels to drag in Forge is checked by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {startDraft, isDirty, pointToPercent, movePlace, nudgePlace, setCoordinate, putOnPicture, takeOffPicture, freeSpot, draftProblem, savePatch, clampPct} from '../scripts/camp-arrange.mjs';
import {placesProblems, seedLayout} from '../scripts/camp-places.mjs';
import {escapeStep} from '../scripts/camp-geometry.mjs';
import {createPlanStore} from '../scripts/plan.mjs';
import {CampOverlay} from '../scripts/camp-overlay.mjs';
import {campHtml} from '../scripts/camp-view.mjs';
import {helpHtml} from '../scripts/help.mjs';

const IDS = ['DT-ACT-CRAFTING', 'DT-ACT-RESEARCH', 'DT-ACT-SCRIBING', 'DT-ACT-WORKING'];
const offered = IDS.map(id => ({id}));

test('start: stored places are copied; with none stored the seed layout is the draft, so saving keeps what the GM saw', () => {
  const stored = {'DT-ACT-RESEARCH': {x: 40, y: 50, label: 'Desk', icon: 'book'}};
  const d = startDraft(offered, stored);
  assert.deepEqual(d, stored);
  d['DT-ACT-RESEARCH'].x = 1;
  assert.equal(stored['DT-ACT-RESEARCH'].x, 40, 'the stored object is never changed');
  const seeded = startDraft(offered, {});
  assert.deepEqual(Object.keys(seeded), IDS);
  assert.deepEqual(IDS.map(id => ({x: seeded[id].x, y: seeded[id].y})), seedLayout(4));
  assert.deepEqual(startDraft(offered, {'DT-ACT-GONE': {x: 5, y: 5}}), {'DT-ACT-GONE': {x: 5, y: 5}, ...Object.fromEntries(IDS.map((id, i) => [id, seedLayout(4)[i]]))}, 'a place for an activity not on offer is kept');
  assert.deepEqual(startDraft([], {}), {});
  assert.deepEqual(startDraft(offered, {junk: {x: 'a'}, 'DT-ACT-WORKING': {x: 1, y: 2}}), {'DT-ACT-WORKING': {x: 1, y: 2}}, 'unreadable entries are not carried');
});

test('coordinates are always 0 to 100, one decimal; bounds hold for drags, nudges and edges', () => {
  assert.equal(clampPct(-5), 0); assert.equal(clampPct(140), 100); assert.equal(clampPct(33.349), 33.3); assert.equal(clampPct(NaN), null); assert.equal(clampPct('5'), null);
  const geo = {ox: -200, oy: -50, iw: 2000, ih: 1000};
  assert.deepEqual(pointToPercent({x: 800, y: 450}, geo), {x: 50, y: 50});
  assert.deepEqual(pointToPercent({x: -900, y: 5000}, geo), {x: 0, y: 100}, 'dragged far outside the picture: pinned to its edge');
  for (const bad of [null, {x: NaN, y: 1}, {x: 1, y: Infinity}]) assert.equal(pointToPercent(bad, geo), null);
  for (const bad of [null, {ox: 0, oy: 0, iw: 0, ih: 10}, {ox: NaN, oy: 0, iw: 10, ih: 10}]) assert.equal(pointToPercent({x: 1, y: 1}, bad), null);
  const d = {A: {x: 99.5, y: 0.5}};
  assert.equal(movePlace(d, 'A', {x: 500, y: -500}).A.x, 100);
  assert.deepEqual(movePlace(d, 'A', {x: 'a', y: 1}), d, 'a bad point changes nothing');
});

test('keyboard: arrows nudge by 1, Shift by 5, never past the edges; other keys do nothing', () => {
  const d = {A: {x: 50, y: 50}};
  assert.deepEqual(nudgePlace(d, 'A', 'ArrowRight').A, {x: 51, y: 50});
  assert.deepEqual(nudgePlace(d, 'A', 'ArrowLeft', true).A, {x: 45, y: 50});
  assert.deepEqual(nudgePlace(d, 'A', 'ArrowUp', true).A, {x: 50, y: 45});
  assert.deepEqual(nudgePlace(d, 'A', 'ArrowDown').A, {x: 50, y: 51});
  assert.equal(nudgePlace({A: {x: 98, y: 2}}, 'A', 'ArrowRight', true).A.x, 100);
  assert.equal(nudgePlace({A: {x: 98, y: 2}}, 'A', 'ArrowUp', true).A.y, 0);
  assert.equal(nudgePlace(d, 'A', 'Enter'), d); assert.equal(nudgePlace(d, 'B', 'ArrowUp'), d);
});

test('numeric fallback: valid numbers apply, anything else is refused with a sentence and changes nothing', () => {
  const d = {A: {x: 10, y: 20, label: 'Desk'}};
  const ok = setCoordinate(d, 'A', 'x', '42.5');
  assert.equal(ok.ok, true); assert.deepEqual(ok.draft.A, {x: 42.5, y: 20, label: 'Desk'}, 'label and icon survive');
  assert.equal(setCoordinate(d, 'A', 'y', 0).draft.A.y, 0);
  assert.equal(setCoordinate(d, 'A', 'y', '100').draft.A.y, 100);
  for (const bad of ['', '  ', 'abc', '-1', '100.5', '1e9', null, undefined, 'NaN', 'Infinity']) {
    const r = setCoordinate(d, 'A', 'x', bad);
    assert.equal(r.ok, false, String(bad)); assert.match(r.error, /0 to 100/);
  }
  assert.equal(setCoordinate(d, 'B', 'x', 5).ok, false); assert.equal(setCoordinate(d, 'A', 'z', 5).ok, false);
});

test('put on and take off the picture; a new place avoids the ones already there; label and icon are never invented', () => {
  let d = {};
  for (const id of IDS) d = putOnPicture(d, id);
  const pts = Object.values(d).map(p => `${p.x},${p.y}`);
  assert.equal(new Set(pts).size, 4);
  assert.deepEqual(Object.keys(d[IDS[0]]).sort(), ['x', 'y']);
  assert.equal(putOnPicture(d, IDS[0]), d, 'already there: unchanged');
  const off = takeOffPicture(d, IDS[1]);
  assert.equal(IDS[1] in off, false); assert.equal(IDS[1] in d, true);
  assert.equal(takeOffPicture(off, 'DT-ACT-NONE'), off);
  const full = Object.fromEntries(seedLayout(12).map((s, i) => [`DT-ACT-${i}`, s]));
  assert.ok(freeSpot(full).x >= 0);
});

test('dirty tracking and the save patch use the existing data shape and validator', () => {
  const base = {A: {x: 1, y: 2}};
  assert.equal(isDirty(base, {A: {x: 1, y: 2}}), false);
  assert.equal(isDirty(base, {A: {x: 1.1, y: 2}}), true);
  assert.equal(isDirty(base, {}), true);
  assert.equal(isDirty(movePlace(movePlace(base, 'A', {x: 9, y: 9}), 'A', {x: 1, y: 2}), base), false, 'dragged back to where it started is clean again');
  const good = {'DT-ACT-CRAFTING': {x: 12.5, y: 80, label: 'Anvil', icon: 'anvil'}};
  assert.equal(draftProblem(good), '');
  assert.deepEqual(savePatch(good), {camp: {places: good}});
  assert.notEqual(savePatch(good).camp.places, good, 'the patch is a copy');
  assert.match(draftProblem({lowercase: {x: 1, y: 1}}), /activity id/);
  assert.deepEqual(placesProblems(startDraft(offered, {})), []);
});

test('Esc order: card, drawer, the editor, then hide', () => {
  assert.equal(escapeStep({card: null, drawer: false, arrange: true}), 'arrange');
  assert.equal(escapeStep({card: null, drawer: true, arrange: true}), 'drawer');
  assert.equal(escapeStep({card: 'X', drawer: false, arrange: true}), 'card');
  assert.equal(escapeStep({card: null, drawer: false}), 'hide');
});

// ---------- the overlay's flow over the real service ----------
const notes = [];
const overlayFor = (client, {discard = true} = {}) => {
  const asked = [];
  const o = new CampOverlay({service: client.service, plan: createPlanStore(), confirmDiscard: async () => { asked.push(1); return discard; },
    env: {game: {user: client.user}, ui: {notifications: {info: m => notes.push(['info', m]), warn: m => notes.push(['warn', m]), error: m => notes.push(['error', m])}}}});
  o.viewport = {width: 1600, height: 900};
  o.asked = asked; o.renders = 0;
  o.render = () => { o.renders++; };
  return o;
};
const withPicture = async (t, places = {}) => { await presented(t); await t.gm.service.saveConfig({camp: {image: 'camp.webp', places}}); return t; };
const reqs = (o, id) => o.view.arrange.draft[id];

test('a GM starts the editor; a player cannot; without a picture there is no button and no editor', async () => {
  const t = await withPicture(makeTable(), {'DT-ACT-RESEARCH': {x: 40, y: 50, label: '[TEST] Desk', icon: 'book'}});
  const gm = overlayFor(t.gm), p = overlayFor(t.p1);
  assert.match(gm.html(), /data-action="arrange"/);
  assert.doesNotMatch(p.html(), /data-action="arrange"|Arrange places/);
  p.arrangeStart(); assert.equal(p.view.arrange, null);
  gm.arrangeStart();
  assert.ok(gm.view.arrange);
  const html = gm.html();
  assert.match(html, /Arrange places/); assert.match(html, /data-arrange-pin/); assert.match(html, /Unsaved changes|Save places/);
  assert.doesNotMatch(html, /data-action="place"/, 'the normal place buttons are replaced while arranging');
  assert.doesNotMatch(html, /data-action="drawer"/);
  const t2 = await presented(makeTable());
  const gm2 = overlayFor(t2.gm);
  assert.doesNotMatch(gm2.html(), /data-action="arrange"/);
  gm2.arrangeStart(); assert.equal(gm2.view.arrange, null);
});

test('the panel lists every activity with number fields; one not on the picture is disabled and offers Put on picture', async () => {
  const t = await withPicture(makeTable(), {'DT-ACT-RESEARCH': {x: 40, y: 50}});
  const o = overlayFor(t.gm); o.arrangeStart();
  const html = o.html();
  assert.equal([...html.matchAll(/data-arrange="x"/g)].length, 4);
  assert.match(html, /id="agdt-arr-x-DT-ACT-RESEARCH"[^>]*value="40"/);
  assert.match(html, /id="agdt-arr-x-DT-ACT-WORKING"[^>]*value=""[^>]* disabled/);
  assert.match(html, /data-action="arrange-add"[^>]*data-id="DT-ACT-WORKING"/);
  assert.match(html, /data-action="arrange-remove"[^>]*data-id="DT-ACT-RESEARCH"/);
  assert.match(html, /<button[^>]*data-action="arrange-save" disabled/, 'Save is off until something changes');
  assert.match(html, /aria-label="Move DT|Move [^"]*Arrow keys move it 1 point/);
});

test('drag: pointer moves update the draft and mark it dirty; the window is drawn once at the end', async () => {
  const t = await withPicture(makeTable(), {'DT-ACT-RESEARCH': {x: 40, y: 50}});
  const o = overlayFor(t.gm); o.arrangeStart();
  o.geo = {ox: 0, oy: 0, iw: 1000, ih: 500}; o.area = {l: 0, t: 0, r: 1000, b: 500}; o.pins = {'DT-ACT-RESEARCH': {x: 400, y: 250}};
  const style = {}; const pin = {dataset: {id: 'DT-ACT-RESEARCH', arrangePin: ''}, style, setPointerCapture() {}, releasePointerCapture() {}, closest() { return pin; }};
  const field = {value: ''};
  o.root = {contains: () => true, getBoundingClientRect: () => ({left: 0, top: 0})};
  o.uiEl = {querySelector: sel => (/data-arrange-pin/.test(sel) ? pin : /agdt-arr-x/.test(sel) ? field : null)};
  const rendersBefore = o.renders;
  o.onPointerDown({button: 0, pointerId: 1, clientX: 400, clientY: 250, target: pin});
  o.onPointerMove({pointerId: 1, clientX: 402, clientY: 251, preventDefault() {}});
  assert.equal(reqs(o, 'DT-ACT-RESEARCH').x, 40, 'a tiny wobble is a click, not a drag');
  o.onPointerMove({pointerId: 1, clientX: 600, clientY: 100, preventDefault() {}});
  assert.deepEqual([reqs(o, 'DT-ACT-RESEARCH').x, reqs(o, 'DT-ACT-RESEARCH').y], [60, 20]);
  assert.equal(style.left, '600px'); assert.equal(field.value, '60');
  o.onPointerMove({pointerId: 1, clientX: 5000, clientY: -300, preventDefault() {}});
  assert.deepEqual([reqs(o, 'DT-ACT-RESEARCH').x, reqs(o, 'DT-ACT-RESEARCH').y], [100, 0], 'dropped past the edge: kept on the picture');
  assert.equal(o.renders, rendersBefore, 'no redraw while the pointer is down');
  o.onPointerUp({});
  assert.equal(o.renders, rendersBefore + 1);
  assert.equal(o.drag, null);
  o.onPointerMove({pointerId: 1, clientX: 1, clientY: 1}); assert.equal(reqs(o, 'DT-ACT-RESEARCH').x, 100, 'moves after release are ignored');
  const other = {button: 2, pointerId: 2, clientX: 0, clientY: 0, target: pin};
  o.onPointerDown(other); assert.equal(o.drag, null, 'only the main button drags');
  // nothing stored yet
  assert.equal(t.gm.service.config().camp.places['DT-ACT-RESEARCH'].x, 40);
});

test('keyboard: arrows nudge the focused place and keep the focus on it; Shift is bigger', async () => {
  const t = await withPicture(makeTable(), {'DT-ACT-RESEARCH': {x: 40, y: 50}});
  const o = overlayFor(t.gm); o.arrangeStart();
  const pin = {dataset: {id: 'DT-ACT-RESEARCH'}, closest: () => pin};
  let prevented = 0, stopped = 0;
  o.onKey({key: 'ArrowRight', target: pin, preventDefault() { prevented++; }, stopPropagation() { stopped++; }});
  o.onKey({key: 'ArrowDown', shiftKey: true, target: pin, preventDefault() {}, stopPropagation() {}});
  assert.deepEqual([reqs(o, 'DT-ACT-RESEARCH').x, reqs(o, 'DT-ACT-RESEARCH').y], [41, 55]);
  assert.equal(prevented, 1); assert.equal(stopped, 1);
  assert.equal(o.focusNext, 'button[data-arrange-pin][data-id="DT-ACT-RESEARCH"]');
  assert.match(o.html(), /Unsaved changes/);
});

test('typed numbers: a good one applies when the field changes, a bad one shows a message and the draft is untouched', async () => {
  const t = await withPicture(makeTable(), {'DT-ACT-RESEARCH': {x: 40, y: 50}});
  const o = overlayFor(t.gm); o.arrangeStart();
  const field = (axis, value) => ({closest: () => ({dataset: {id: 'DT-ACT-RESEARCH', arrange: axis}, value})});
  o.onBind({target: field('x', '12')}, true);
  assert.equal(reqs(o, 'DT-ACT-RESEARCH').x, 40, 'typing alone does not commit');
  o.onBind({target: field('x', '12')}, false);
  assert.equal(reqs(o, 'DT-ACT-RESEARCH').x, 12);
  o.onBind({target: field('y', '250')}, false);
  assert.equal(reqs(o, 'DT-ACT-RESEARCH').y, 50);
  assert.match(o.html(), /role="alert">[^]*Top to bottom \(y\) must be a number from 0 to 100/);
  o.onBind({target: field('y', '75')}, false);
  assert.equal(reqs(o, 'DT-ACT-RESEARCH').y, 75); assert.doesNotMatch(o.html(), /must be a number from 0 to 100/);
});

test('save writes only camp.places through the service and ends the editor; labels and icons stay; places for other activities stay', async () => {
  const t = await withPicture(makeTable(), {'DT-ACT-RESEARCH': {x: 40, y: 50, label: '[TEST] Desk', icon: 'book'}, 'DT-ACT-OLD': {x: 3, y: 4}});
  const before = t.gm.service.config();
  const o = overlayFor(t.gm); o.arrangeStart();
  await o.arrangeSave();
  assert.ok(o.view.arrange, 'nothing changed: nothing to save');
  o.arrangeChange(movePlace(o.view.arrange.draft, 'DT-ACT-RESEARCH', {x: 70, y: 20}));
  o.arrangeChange(putOnPicture(o.view.arrange.draft, 'DT-ACT-WORKING'));
  await o.arrangeSave();
  assert.equal(o.view.arrange, null);
  const after = t.gm.service.config();
  assert.deepEqual(after.camp.places['DT-ACT-RESEARCH'], {x: 70, y: 20, label: '[TEST] Desk', icon: 'book'});
  assert.deepEqual(after.camp.places['DT-ACT-OLD'], {x: 3, y: 4});
  assert.ok(after.camp.places['DT-ACT-WORKING']);
  assert.equal(after.camp.image, 'camp.webp'); assert.deepEqual(after.intervals, before.intervals); assert.equal(after.camp.focalX, before.camp.focalX);
  assert.ok(notes.some(n => /Camp places saved/.test(n[1])));
  assert.equal(placesProblems(after.camp.places).length, 0);
});

test('a refused save keeps the draft and says why; a player cannot save through the service', async () => {
  const t = await withPicture(makeTable(), {'DT-ACT-RESEARCH': {x: 40, y: 50}});
  const o = overlayFor(t.gm); o.arrangeStart();
  o.arrangeChange(movePlace(o.view.arrange.draft, 'DT-ACT-RESEARCH', {x: 10, y: 10}));
  const real = o.service.saveConfig;
  o.service.saveConfig = async () => { throw new Error('The settings could not be saved.'); };
  await o.arrangeSave();
  o.service.saveConfig = real;
  assert.ok(o.view.arrange); assert.equal(o.view.arrange.error, 'The settings could not be saved.'); assert.equal(reqs(o, 'DT-ACT-RESEARCH').x, 10);
  assert.equal(t.gm.service.config().camp.places['DT-ACT-RESEARCH'].x, 40);
  o.arrangeChange({lowercase: {x: 1, y: 1}});
  await o.arrangeSave();
  assert.match(o.view.arrange.error, /activity id/);
  await assert.rejects(t.p1.service.saveConfig(savePatch({'DT-ACT-RESEARCH': {x: 1, y: 1}})), /Only the GM/);
});

test('unsaved changes: leaving asks first; Keep editing keeps the draft, Discard changes drops it; a clean editor leaves without asking', async () => {
  const t = await withPicture(makeTable(), {'DT-ACT-RESEARCH': {x: 40, y: 50}});
  const clean = overlayFor(t.gm); clean.arrangeStart();
  await clean.arrangeCancel();
  assert.equal(clean.view.arrange, null); assert.equal(clean.asked.length, 0);
  const keep = overlayFor(t.gm, {discard: false}); keep.arrangeStart();
  keep.arrangeChange(nudgePlace(keep.view.arrange.draft, 'DT-ACT-RESEARCH', 'ArrowLeft'));
  await keep.dispatch('arrange-cancel');
  assert.equal(keep.asked.length, 1); assert.ok(keep.view.arrange); assert.equal(reqs(keep, 'DT-ACT-RESEARCH').x, 39);
  await keep.dispatch('hide');
  assert.equal(keep.asked.length, 2); assert.ok(keep.view.arrange, 'Leave camp also asks');
  await keep.dispatch('mode', {type: 'list'});
  assert.ok(keep.view.arrange, 'switching to the list also asks');
  keep.confirmDiscard = async () => true;
  await keep.escape();
  assert.equal(keep.view.arrange, null, 'Esc asks, then closes the editor');
  assert.equal(t.gm.service.config().camp.places['DT-ACT-RESEARCH'].x, 40, 'nothing was saved');
  const gone = overlayFor(t.gm); gone.arrangeStart();
  gone.arrangeChange(nudgePlace(gone.view.arrange.draft, 'DT-ACT-RESEARCH', 'ArrowLeft'));
  gone.root = {remove() {}}; gone.env = {...gone.env, document: null, window: null};
  gone.hide({restoreFocus: false, byUser: false});
  assert.equal(gone.view.arrange, null, 'hiding the camp ends the editor');
});

test('the camp is drawn from the draft while editing and from the stored places after; nobody else sees the draft', async () => {
  const t = await withPicture(makeTable(), {'DT-ACT-RESEARCH': {x: 40, y: 50}});
  const gm = overlayFor(t.gm), p = overlayFor(t.p1);
  gm.arrangeStart();
  gm.arrangeChange(movePlace(gm.view.arrange.draft, 'DT-ACT-RESEARCH', {x: 91, y: 9}));
  assert.equal(gm.context().v.places.find(x => x.id === 'DT-ACT-RESEARCH').x, 91);
  assert.equal(p.context().v.places.find(x => x.id === 'DT-ACT-RESEARCH').x, 40);
  assert.equal(gm.cfg.camp.places['DT-ACT-RESEARCH'].x, 40);
});

test('view: the editor panel and pins carry the accessible text and the footer rules', async () => {
  const t = await withPicture(makeTable(), {});
  const o = overlayFor(t.gm); o.arrangeStart();
  o.arrangeChange(nudgePlace(o.view.arrange.draft, IDS[0], 'ArrowRight'));
  const html = campHtml(o.context());
  assert.match(html, /data-action="arrange-cancel">Cancel</);
  assert.match(html, /id="agdt-arr-status" role="status">Unsaved changes</);
  assert.match(html, /<button[^>]*ag-btn--primary[^>]*data-action="arrange-save">[^<]*<\/svg>Save places|data-action="arrange-save"[^>]*>(<svg[^>]*>.*?<\/svg>)?Save places</s);
  assert.doesNotMatch(html, /arrange-save"[^>]* disabled/);
  assert.equal([...html.matchAll(/data-arrange-pin/g)].length, 4);
  assert.doesNotMatch(html, /DT-ACT-[A-Z]+<\/|>DT-ACT/, 'no raw ids as visible text');
});

test('help mentions the editor and keeps the production wording', () => {
  assert.match(helpHtml(), /Arrange places/);
  assert.doesNotMatch(helpHtml(), /\b(alpha|beta|experimental|coming soon)\b/i);
});
