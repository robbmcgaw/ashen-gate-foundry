import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {placeProblems, placesProblems, normalizePlaces, seedLayout, resolvePlaces} from '../scripts/camp-places.mjs';
import {safeArea, coverLayout, placePin, edgeText, resolveMode, campLayering, escapeStep, clamp} from '../scripts/camp-geometry.mjs';
import {configProblems, normalizeConfig, DEFAULT_CONFIG} from '../scripts/rules.mjs';
import {campView} from '../scripts/camp-model.mjs';
import {campHtml} from '../scripts/camp-view.mjs';
import {createPlanStore} from '../scripts/plan.mjs';
import {CampOverlay} from '../scripts/camp-overlay.mjs';

const KEY = 'DT-ACT-CRAFTING';

test('places schema: valid, bad key, bad percent, bad icon, bad label, unknown field', () => {
  assert.deepEqual(placeProblems(KEY, {x: 0, y: 100, label: 'The anvil', icon: 'anvil'}), []);
  assert.match(placeProblems('crafting', {x: 1, y: 1})[0], /activity id/);
  assert.match(placeProblems(KEY, {x: -1, y: 5})[0], /x\)/);
  assert.match(placeProblems(KEY, {x: 5, y: 101})[0], /y\)/);
  assert.match(placeProblems(KEY, {x: 5, y: 5, icon: 'sword'})[0], /icon/);
  assert.match(placeProblems(KEY, {x: 5, y: 5, label: '<b>'})[0], /name/);
  assert.match(placeProblems(KEY, {x: 5, y: 5, label: ' pad'})[0], /name/);
  assert.match(placeProblems(KEY, {x: NaN, y: 5})[0], /x\)/);
  assert.match(placeProblems(KEY, {x: 5, y: 5, z: 1})[0], /known field/);
  assert.equal(placesProblems([]).length, 1);
});

test('config: places are validated on save and normalised on read', () => {
  const cfg = normalizeConfig({});
  assert.deepEqual(cfg.camp.places, {});
  assert.deepEqual(DEFAULT_CONFIG.camp.places, {});
  assert.deepEqual(configProblems({...cfg, camp: {...cfg.camp, places: {[KEY]: {x: 10, y: 20}}}}), []);
  assert.match(configProblems({...cfg, camp: {...cfg.camp, places: {[KEY]: {x: 200, y: 20}}}})[0], /Camp place/);
  const read = normalizeConfig({camp: {places: {[KEY]: {x: 10, y: 20, icon: 'star'}, bad: {x: 1, y: 1}, 'DT-ACT-B': {x: 'a', y: 1}}}});
  assert.deepEqual(Object.keys(read.camp.places), [KEY]);
  assert.deepEqual(normalizePlaces(null), {});
});

test('the GM saves places through the service; a player cannot; a bad place is refused', async () => {
  const t = makeTable();
  await t.gm.service.saveConfig({camp: {places: {[KEY]: {x: 30, y: 40}}}});
  assert.deepEqual(t.gm.service.config().camp.places, {[KEY]: {x: 30, y: 40}});
  await assert.rejects(t.gm.service.saveConfig({camp: {places: {[KEY]: {x: 130, y: 40}}}}), /Camp place/);
  await assert.rejects(t.p1.service.saveConfig({camp: {places: {}}}), /Only the GM/);
  assert.deepEqual(t.gm.service.config().camp.places, {[KEY]: {x: 30, y: 40}});
});

test('seed layout: evenly spread, in range, ordered, deterministic', () => {
  assert.deepEqual(seedLayout(0), []);
  assert.deepEqual(seedLayout(1), [{x: 50, y: 66}]);
  for (const n of [2, 3, 4, 5, 8, 11, 20]) {
    const l = seedLayout(n);
    assert.equal(l.length, n);
    assert.deepEqual(l, seedLayout(n));
    assert.ok(l.every(p => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100));
    assert.equal(new Set(l.map(p => `${p.x},${p.y}`)).size, n, `no two places share a spot (n=${n})`);
  }
  const four = seedLayout(4);
  assert.deepEqual(four.map(p => p.x), [22, 41, 60, 79]);
});

test('resolvePlaces: seeds until the GM places one, then lists the rest as not placed', () => {
  const acts = [{id: 'DT-ACT-A', name: 'A', kind: 'crafting'}, {id: 'DT-ACT-B', name: 'B', kind: 'research'}, {id: 'DT-ACT-C', name: 'C', kind: 'custom'}];
  const seeded = resolvePlaces(acts, {});
  assert.ok(seeded.every(p => p.placed && p.seeded));
  assert.deepEqual(seeded.map(p => p.icon), ['anvil', 'book', 'star']);
  const edited = resolvePlaces(acts, {'DT-ACT-B': {x: 5, y: 6, label: 'Desk', icon: 'scroll'}, 'DT-ACT-GONE': {x: 1, y: 1}});
  assert.deepEqual(edited.map(p => p.placed), [false, true, false]);
  assert.equal(edited[1].label, 'Desk'); assert.equal(edited[1].icon, 'scroll');
  assert.deepEqual(edited.map(p => p.id), acts.map(a => a.id), 'list order is the offered order');
  assert.deepEqual(resolvePlaces(null, {}), []);
});

test('safe area: columns cut from their side, the hotbar from the bottom, never to nothing', () => {
  const vp = {width: 1920, height: 1080};
  const rects = [
    {left: 1600, top: 0, right: 1920, bottom: 1080}, // sidebar
    {left: 8, top: 100, right: 56, bottom: 400}, // scene controls
    {left: 80, top: 8, right: 216, bottom: 160}, // dock
    {left: 600, top: 1000, right: 1100, bottom: 1072}, // hotbar
  ];
  const f = safeArea(vp, rects, {margin: 4});
  assert.deepEqual(f, {l: 220, t: 0, r: 1596, b: 996});
  assert.deepEqual(safeArea(vp, []), {l: 0, t: 0, r: 1920, b: 1080});
  assert.deepEqual(safeArea(vp, [{left: 0, top: 0, right: 1900, bottom: 1070}]), {l: 0, t: 0, r: 1920, b: 1080}, 'a cut that leaves too little is skipped');
  assert.deepEqual(safeArea(vp, [{left: NaN, top: 0, right: 10, bottom: 10}, null]), {l: 0, t: 0, r: 1920, b: 1080});
});

test('safe area follows the sidebar when it collapses or the UI scale changes', () => {
  const vp = {width: 1600, height: 900};
  const open = safeArea(vp, [{left: 1300, top: 0, right: 1600, bottom: 900}]);
  const closed = safeArea(vp, [{left: 1536, top: 0, right: 1600, bottom: 900}]);
  assert.equal(open.r, 1300); assert.equal(closed.r, 1536);
});

test('cover layout: fills the viewport, keeps the focal point in the free area, clamps at the edges', () => {
  const free = {l: 220, t: 100, r: 1596, b: 996};
  const g = coverLayout({width: 1920, height: 1080, image: {width: 1920, height: 1080}, focalX: 62, focalY: 58, free});
  assert.equal(g.scale, 1); assert.equal(g.ox, 0); assert.equal(g.oy, 0);
  assert.ok(g.focalVisible);
  // a taller window: the picture is scaled to cover and shifted toward the focal point, never showing an empty edge
  const tall = coverLayout({width: 1000, height: 1000, image: {width: 1920, height: 1080}, focalX: 55, focalY: 50, free: {l: 0, t: 0, r: 1000, b: 1000}});
  assert.ok(tall.iw >= 1000 && tall.ih >= 1000);
  assert.ok(tall.ox <= 0 && tall.ox >= 1000 - tall.iw);
  assert.ok(Math.abs(tall.focal.x - 500) < 1e-6, 'focal is centred when room allows');
  const edge = coverLayout({width: 1000, height: 1000, image: {width: 1920, height: 1080}, focalX: 100, focalY: 50});
  assert.equal(edge.ox, 1000 - edge.iw, 'clamped at the right edge');
  const fallback = coverLayout({width: 800, height: 450, image: null, focalX: NaN, focalY: 50});
  assert.equal(fallback.iw, 800);
  assert.equal(clamp(5, 0, 3), 3);
});

test('places pin to the edge of the free area with a direction, and stay inside', () => {
  const geo = {ox: -500, oy: 0, iw: 3000, ih: 1000};
  const area = {l: 100, t: 100, r: 900, b: 800};
  const pad = {x: 50, top: 20, bottom: 60};
  const inside = placePin({x: 30, y: 40}, geo, area, pad);
  assert.deepEqual([inside.x, inside.y, inside.pinned], [400, 400, false]);
  const left = placePin({x: 5, y: 40}, geo, area, pad);
  assert.equal(left.x, 150); assert.ok(left.edge.left && left.pinned);
  const corner = placePin({x: 100, y: 100}, geo, area, pad);
  assert.deepEqual([corner.x, corner.y], [850, 740]);
  assert.ok(corner.edge.right && corner.edge.down);
  assert.equal(edgeText(left.edge), 'further left');
  assert.equal(edgeText(corner.edge), 'further right and down');
  assert.equal(edgeText(inside.edge), '');
  const tiny = placePin({x: 50, y: 50}, geo, {l: 0, t: 0, r: 40, b: 40}, pad);
  assert.ok(Number.isFinite(tiny.x) && Number.isFinite(tiny.y));
});

test('mode: list without a picture, stored choice wins, narrow defaults to list', () => {
  assert.equal(resolveMode({stored: 'picture', width: 1200, hasPicture: false}), 'list');
  assert.equal(resolveMode({stored: 'list', width: 1600, hasPicture: true}), 'list');
  assert.equal(resolveMode({stored: null, width: 360, hasPicture: true}), 'list');
  assert.equal(resolveMode({stored: null, width: 1600, hasPicture: true}), 'picture');
  assert.equal(resolveMode({stored: 'picture', width: 360, hasPicture: true}), 'picture');
});

test('layering: one below the lowest interface z-index, floor above the canvas, fallback 20', () => {
  assert.deepEqual(campLayering({interfaceZs: [30, 30, NaN, 35], canvasZ: 0}), {z: 29, beforeInterface: true});
  assert.equal(campLayering({interfaceZs: [NaN, NaN]}).z, 20);
  assert.equal(campLayering({interfaceZs: [1], canvasZ: 0}).z, 1, 'a tie is broken by putting the camp before #interface in the page');
  assert.ok(campLayering({interfaceZs: [30], canvasZ: 0}).z < 100, 'always below windows (100+) and the Dock (5000)');
});

test('Esc closes the top layer first', () => {
  assert.equal(escapeStep({card: 'X', drawer: true}), 'card');
  assert.equal(escapeStep({card: null, drawer: true}), 'drawer');
  assert.equal(escapeStep({card: null, drawer: false}), 'hide');
});

// ---------- the view over real service data ----------
const overlayFor = (client, plan = createPlanStore()) => new CampOverlay({service: client.service, plan, env: {game: {user: client.user}, ui: {notifications: {info() {}, warn() {}, error() {}}}}});

test('a player sees the period, their days, their places in list order and no GM data', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  const html = o.html();
  assert.match(html, /Long downtime/);
  assert.match(html, /0 of 7 days planned/);
  assert.match(html, /\[TEST\] Mira/);
  const outsideParty = html.replace(/<section class="agdt-camp-party"[\s\S]*?<\/section>/, '');
  assert.doesNotMatch(outsideParty, /\[TEST\] Bram/, 'another character appears only around the fire');
  assert.match(html, /<li class="agdt-camp-tok" data-id="A2">[\s\S]*?<b>\[TEST\] Bram<\/b><small>Resting<\/small>/);
  const order = [...html.matchAll(/data-action="place" data-id="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(order, ['DT-ACT-CRAFTING', 'DT-ACT-RESEARCH', 'DT-ACT-SCRIBING', 'DT-ACT-WORKING']);
  assert.match(html, /Free to plan/);
  assert.doesNotMatch(html, /waiting for you/);
  assert.match(html, /The GM has not chosen a campsite picture yet/);
  assert.match(html, /Places in camp/, 'no picture: the list is shown');
});

test('no period: a quiet camp with a plain message and no places', async () => {
  const t = makeTable();
  const html = overlayFor(t.p1).html();
  assert.match(html, /The camp is quiet/);
  assert.match(html, /Your GM will start one/);
  assert.doesNotMatch(html, /data-action="place"/);
  assert.match(overlayFor(t.gm).html(), /No downtime period is set up/);
});

test('with a picture the places are buttons on the picture, with status text; unplaced ones stay reachable', async () => {
  const t = await presented(makeTable());
  await t.gm.service.saveConfig({camp: {image: 'camp.webp', places: {'DT-ACT-RESEARCH': {x: 40, y: 50, label: '[TEST] Desk', icon: 'book'}}}});
  const o = overlayFor(t.p1);
  o.viewport = {width: 1600, height: 900};
  const html = o.html();
  assert.match(html, /class="agdt-camp-places"/);
  assert.match(html, /\[TEST\] Desk/);
  assert.equal([...html.matchAll(/class="agdt-camp-hs"/g)].length, 1);
  assert.match(html, /Not placed on the picture/);
  assert.match(html, /Not placed\. Free to plan/);
  assert.equal([...html.matchAll(/data-action="place"/g)].length, 4, 'every activity keeps exactly one place to open');
  assert.match(html, /role="radio" aria-checked="true" data-action="mode" data-type="picture"/);
});

test('a place card uses the existing planning form and the Scribing cost line; adding goes through the same checks', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  await o.dispatch('place', {id: 'DT-ACT-SCRIBING'});
  let html = o.html();
  assert.match(html, /Enter the spell and its level to see the time and gold\./);
  o.form.spell = '[TEST] Spark'; o.form.level = '10';
  assert.match(o.html(), /You tamper with secret magics\./);
  o.form.level = '2';
  assert.match(o.html(), /Takes 2 days and 100 gp\./);
  o.planAdd();
  assert.equal(o.plan.drafts.length, 1);
  assert.equal(o.plan.drafts[0].actorId, 'A1');
  assert.equal(o.view.cardId, null);
  html = o.html();
  assert.match(html, /2 of 7 days planned/);
  assert.match(html, /Planned, not sent/);
  assert.match(html, /Added Scribing to your plan/);
  // a mistake is explained next to the form
  await o.dispatch('place', {id: 'DT-ACT-SCRIBING'});
  o.form.spell = ''; o.form.level = '1';
  o.planAdd();
  assert.match(o.html(), /Name the spell/);
});

test('Submit to GM from the camp sends through the service; the drafts are cleared; shared plan shows in both views', async () => {
  const t = await presented(makeTable());
  const plan = createPlanStore();
  const o = overlayFor(t.p1, plan);
  await o.dispatch('place', {id: 'DT-ACT-WORKING'});
  o.form.span = '2'; o.planAdd();
  assert.equal(plan.drafts.length, 1);
  await o.dispatch('submit');
  assert.equal(plan.drafts.length, 0);
  const html = o.html();
  assert.match(html, /Waiting for GM/);
  assert.equal(t.gm.service.model().queue.length, 1);
  assert.equal(t.gm.service.model().queue[0].activityId, 'DT-ACT-WORKING');
});

test('a refused entry stays in the plan with its reason', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  await o.dispatch('place', {id: 'DT-ACT-WORKING'});
  o.form.span = '2'; o.planAdd();
  await t.gm.service.updatePeriod({maxActivities: 1}).catch(() => {});
  o.plan.drafts[0].span = 99; // the GM's client re-checks and refuses
  await o.dispatch('submit');
  assert.equal(o.plan.drafts.length, 1);
  assert.equal(o.view.msgKind, 'err');
});

test('the GM sees waiting counts per place and no planning form', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  await o.dispatch('place', {id: 'DT-ACT-WORKING'});
  o.form.span = '1'; o.planAdd(); await o.dispatch('submit');
  const g = overlayFor(t.gm);
  let html = g.html();
  assert.match(html, /1 request is waiting for you/);
  assert.match(html, /1 waiting/);
  assert.match(html, /Nothing waiting/);
  assert.match(html, /\[TEST\] Bram/, 'the GM sees every character');
  await g.dispatch('place', {id: 'DT-ACT-WORKING'});
  html = g.html();
  assert.match(html, /Requests here/);
  assert.doesNotMatch(html, /data-form="plan"/);
});

test('free day: pick a day, then the card starts on that day', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  await o.dispatch('freeday', {id: 'A1', index: '3'});
  assert.match(o.html(), /Choose a place for day 3/);
  await o.dispatch('place', {id: 'DT-ACT-RESEARCH'});
  assert.equal(o.form.start, '3');
  assert.match(o.html(), /<option value="3" selected>Day 3/);
});

test('the drawer lists the plan and results; Esc order: card, drawer, hide', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  await o.dispatch('drawer');
  assert.match(o.html(), /Nothing planned yet/);
  await o.dispatch('place', {id: 'DT-ACT-RESEARCH'});
  assert.equal(o.view.drawer, false, 'opening a place closes the drawer');
  o.escape();
  assert.equal(o.view.cardId, null);
  await o.dispatch('drawer');
  o.escape();
  assert.equal(o.view.drawer, false);
});

test('typed values in a place survive closing with Esc and are dropped by Cancel', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  await o.dispatch('place', {id: 'DT-ACT-RESEARCH'});
  o.form.details = '[TEST] my notes';
  o.escape();
  await o.dispatch('place', {id: 'DT-ACT-RESEARCH'});
  assert.match(o.html(), /my notes/);
  await o.dispatch('card-close', {});
  await o.dispatch('place', {id: 'DT-ACT-RESEARCH'});
  assert.doesNotMatch(o.html(), /my notes/);
});

test('a player who is not in the downtime is told so; nothing crashes on a stale card', async () => {
  const t = await presented(makeTable(), {participants: ['A2']});
  const o = overlayFor(t.p1);
  assert.match(o.html(), /No character of yours is in this downtime/);
  const t2 = await presented(makeTable());
  const o2 = overlayFor(t2.p1);
  o2.view.cardId = 'DT-ACT-GONE';
  assert.doesNotThrow(() => o2.html());
  assert.equal(o2.view.cardId, null);
});

test('status words and ids stay out of the visible camp text', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  await o.dispatch('drawer');
  const text = o.html().replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /DT-ACT|DT-REQ|\balpha\b|\bbeta\b/i);
});

test('campView and campHtml accept an empty model without throwing', () => {
  const model = {role: 'player', unit: 'day', period: null, characters: [], offered: [], queue: [], results: [], settings: {scribing: {}, intervals: {}}};
  const v = campView({model, cfg: normalizeConfig({}), drafts: []});
  assert.equal(v.state, 'quiet');
  assert.doesNotThrow(() => campHtml({v, model, ui: {mode: 'list', hasPicture: false, bandOpen: true}, form: {}, drafts: [], pins: {}}));
});

test('campOpen: GM-written, only while presented, cleared when the downtime ends, never writable by a player', async () => {
  const t = await presented(makeTable());
  assert.equal(t.p1.service.model().period.campOpen, false);
  assert.equal(await t.gm.service.setCampOpen(true), true);
  assert.equal(t.p1.service.model().period.campOpen, true);
  await assert.rejects(t.p1.service.setCampOpen(false), /Only the GM/);
  await assert.rejects(t.gm.service.setCampOpen('yes'), /open or closed/);
  await t.gm.service.closePeriod();
  assert.equal(t.p1.service.model().period, null);
  const t2 = makeTable();
  await t2.gm.service.seedLibrary();
  await t2.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  await assert.rejects(t2.gm.service.setCampOpen(true), /Present the downtime/);
});

// ---------- a stand-in page for the overlay's own DOM work ----------
test('re-rendering keeps the scroll position of every scroll area and the focused control', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  class El { constructor(a, tag = 'div') { this.attrs = a; this.tagName = tag.toUpperCase(); this.scrollTop = 0; this.scrollLeft = 0; this.focused = false; }
    getAttribute(k) { return this.attrs[k] ?? null; } focus() { this.focused = true; } }
  const els = [];
  let btn = null;
  o.uiEl = {
    set innerHTML(h) { els.length = 0; for (const m of h.matchAll(/data-keep="([^"]+)"/g)) els.push(new El({'data-keep': m[1]})); btn = new El({'data-action': 'drawer'}, 'button'); this._h = h; },
    get innerHTML() { return this._h; },
    querySelectorAll(sel) { return sel === '[data-keep]' ? els : []; },
    querySelector(sel) { return /data-action="drawer"/.test(sel) ? btn : null; },
    contains: el => el === o.activeStub,
  };
  o.layout = () => {};
  o.env = {...o.env, document: {get activeElement() { return o.activeStub; }}};
  o.view.drawer = true;
  o.render();
  const drawer = els.find(e => e.getAttribute('data-keep') === 'drawer');
  assert.ok(drawer, 'the drawer is a keep region');
  drawer.scrollTop = 140;
  o.activeStub = new El({'data-action': 'drawer'}, 'button');
  o.render();
  assert.equal(els.find(e => e.getAttribute('data-keep') === 'drawer').scrollTop, 140);
  assert.equal(btn.focused, true);
});

test('showing the camp picture never replaces the player plan: Your plan opens after the picture is set up', async () => {
  const t = await presented(makeTable());
  const o = overlayFor(t.p1);
  o.picEl = {replaceChildren() {}};
  o.syncPicture();
  assert.ok(Array.isArray(o.plan.drafts), 'the plan store still has its drafts');
  await o.dispatch('drawer');
  assert.match(o.html(), /Nothing planned yet/);
});
