/** F6 (the camp at laptop size), F7 (the quiet camp says why) and N1/Q4 (the party around the fire, public words only). Synthetic [TEST] data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {bandStartsOpen, reserveFor, squeezeLayout, partyRing, avoidOverlaps, coverLayout, placePin} from '../scripts/camp-geometry.mjs';
import {pointToPercent} from '../scripts/camp-arrange.mjs';
import {publicStatus} from '../scripts/model.mjs';
import {createPlanStore} from '../scripts/plan.mjs';
import {CampOverlay} from '../scripts/camp-overlay.mjs';

const quiet = {info() {}, warn() {}, error() {}};
const overlayFor = (client, {height = 1080} = {}) => {
  const o = new CampOverlay({service: client.service, plan: createPlanStore(), env: {game: {user: client.user}, ui: {notifications: quiet}, window: {innerHeight: height}}});
  return o;
};
const overlaps = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2;

test('F6 geometry: the band starts folded on a laptop-height screen or with more than one character; panels leave room; a squeeze is exact both ways', () => {
  assert.equal(bandStartsOpen({height: 1080, characters: 1}), true);
  assert.equal(bandStartsOpen({height: 768, characters: 1}), false);
  assert.equal(bandStartsOpen({height: 1080, characters: 2}), false);
  assert.equal(bandStartsOpen({height: 0, characters: 1}), true, 'an unknown height does not fold it');
  const area = {l: 60, t: 170, r: 1056, b: 700};
  assert.deepEqual(reserveFor(area, [{left: 640, right: 1048}], {gap: 8}), {l: 60, t: 170, r: 632, b: 700}, 'a drawer on the right cuts from the right');
  assert.deepEqual(reserveFor(area, [{left: 70, right: 460}], {gap: 8}), {l: 468, t: 170, r: 1056, b: 700}, 'a card on the left cuts from the left');
  assert.deepEqual(reserveFor(area, [{left: 100, right: 1000}], {gap: 8, minWidth: 200}), area, 'a cut that leaves no room is skipped');
  const geo = coverLayout({width: 1366, height: 768, image: {width: 1920, height: 1080}, focalX: 50, focalY: 65, free: area});
  const to = {l: 60, t: 170, r: 632, b: 700}, sq = squeezeLayout(geo, area, to);
  assert.equal(squeezeLayout(geo, area, area), geo, 'no panel: nothing changes');
  for (const p of [{x: 0, y: 10}, {x: 25, y: 48}, {x: 75, y: 84}, {x: 100, y: 100}]) {
    const pin = placePin(p, sq, to);
    if (!pin.pinned) {
      const back = pointToPercent({x: pin.x, y: pin.y}, sq);
      assert.ok(Math.abs(back.x - p.x) < 0.01 && Math.abs(back.y - p.y) < 0.01, `a drag reads back the same place (${p.x}, ${p.y})`);
    }
  }
  const xs = [10, 25, 50, 75, 90].map(x => placePin({x, y: 50}, sq, to, {x: 0, top: 0, bottom: 0}).x);
  assert.deepEqual([...xs].sort((a, b) => a - b), xs, 'places keep their order beside the panel');
  assert.ok(xs.every(x => x >= to.l && x <= to.r), 'and stay out from under it');
});

test('N1 geometry: the party sits round the fire inside the area, a strip for a big party, and steps off the places', () => {
  const area = {l: 60, t: 170, r: 1056, b: 700}, pad = {x: 63, y: 42};
  for (const n of [1, 2, 3, 5, 8, 9, 12]) {
    const ring = partyRing({n, focal: {x: 560, y: 500}, area, pad});
    assert.equal(ring.strip, false);
    assert.equal(ring.points.length, n);
    assert.ok(ring.points.every(p => p.x >= area.l + pad.x && p.x <= area.r - pad.x && p.y >= area.t + pad.y && p.y <= area.b - pad.y), `n=${n} inside`);
    assert.equal(new Set(ring.points.map(p => `${Math.round(p.x)},${Math.round(p.y)}`)).size, n, `n=${n} no two on one spot`);
  }
  assert.ok(partyRing({n: 3, focal: {x: 560, y: 400}, area, pad}).points.every(p => p.y >= 400), 'up to 8 sit on the near side of the fire, below it');
  assert.equal(partyRing({n: 13, focal: {x: 560, y: 500}, area, pad}).strip, true);
  assert.equal(partyRing({n: 0, focal: {x: 0, y: 0}, area, pad}).points.length, 0);
  const places = [{x: 560, y: 560, w: 180, h: 70}, {x: 420, y: 560, w: 180, h: 70}];
  const tokens = [{x: 560, y: 570, w: 120, h: 80}, {x: 600, y: 570, w: 120, h: 80}, {x: 430, y: 540, w: 120, h: 80}];
  const moved = avoidOverlaps(tokens, places, area, {gap: 4});
  for (const t of moved) for (const p of places) assert.equal(overlaps(t, p), false, 'no token on a place');
  for (let i = 0; i < moved.length; i++) for (let j = i + 1; j < moved.length; j++) assert.equal(overlaps(moved[i], moved[j]), false, 'nor on another token');
  assert.deepEqual(places, [{x: 560, y: 560, w: 180, h: 70}, {x: 420, y: 560, w: 180, h: 70}], 'places never move');
});

test('N1 / Q4: the public word for each character, never more: Resting, the kind of work, Busy, Done picking', async () => {
  const t = await presented(makeTable());
  const SECRET = {id: 'DT-ACT-TEST-SECRET', status: 'draft', name: '[TEST] The vault', summary: '', description: '', category: '', kind: 'working', slots: 1, gold: null, pay_source: 'gm', requires_approval: null, outcome_text: '', visibility: 'gm', adapter: null};
  await t.gm.service.saveActivity(SECRET);
  await t.gm.service.updatePeriod({activities: ['DT-ACT-CRAFTING', 'DT-ACT-RESEARCH', 'DT-ACT-SCRIBING', 'DT-ACT-WORKING', SECRET.id]});
  const word = id => t.p2.service.model().party.find(p => p.actorId === id).status;
  assert.equal(word('A1'), 'Resting');
  const craft = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 1, what: '[TEST] A secret blade', effort: 'short', details: '[TEST] for the duke'});
  assert.equal(word('A1'), 'Crafting');
  await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 2, spell: '[TEST] Ward', level: 1});
  assert.equal(word('A1'), 'Scribing', 'the latest live request');
  await t.gm.service.request({actorId: 'A1', activityId: SECRET.id, start: 5, span: 1});
  assert.equal(word('A1'), 'Busy', 'an activity only the GM sees is just "Busy"');
  await t.gm.service.lockCharacter('A1');
  assert.equal(word('A1'), 'Done picking');
  const before = JSON.stringify(t.p2.service.model().party);
  assert.doesNotMatch(before, /secret blade|duke|Ward|vault|DT-REQ|gold|check|result/i, 'no plan, detail, roll or result of another character');
  assert.deepEqual(Object.keys(t.p2.service.model().party[0]).sort(), ['actorId', 'img', 'mine', 'name', 'status']);
  await t.gm.service.reject(craft.id, {reply: '[TEST] No.'});
  const period = Object.values(t.settings.state.periods)[0];
  assert.equal(publicStatus(period, 'A2', {}), 'Resting');
  assert.equal(publicStatus({...period, requests: {X: {id: 'X', actorId: 'A2', activityId: null, status: 'approved', created: 1, external: {source: 'hq'}}}}, 'A2', {}), 'Busy', 'another module\'s time');
});

test('N1 in the camp: everyone in the downtime around the fire; your own token opens your plan; others are only a name and a word', async () => {
  const t = await presented(makeTable());
  await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 2, details: '[TEST] with the smugglers'});
  const o = overlayFor(t.p1);
  const html = o.html();
  assert.match(html, /<section class="agdt-camp-party" aria-labelledby="agdt-camp-party-h">/);
  assert.match(html, /<button type="button" class="agdt-camp-tok__btn" data-action="token" data-id="A1" aria-label="\[TEST\] Mira, Resting: open your plan">/);
  assert.match(html, /<li class="agdt-camp-tok" data-id="A2"><span class="agdt-camp-tok__face"><img src="b.webp" alt=""[^>]*><\/span><span class="agdt-camp-tok__label"><b>\[TEST\] Bram<\/b><small>Working<\/small><\/span><\/li>/);
  assert.doesNotMatch(html, /smugglers/);
  await o.dispatch('token', {id: 'A1'});
  assert.equal(o.view.drawer, true);
  assert.match(o.html(), /Your plan/);
  // The GM sees the same party, with no token of their own.
  assert.doesNotMatch(overlayFor(t.gm).html(), /data-action="token"/);
  // Arranging places hides the party, so every place can be dragged.
  const gm = overlayFor(t.gm);
  await t.gm.service.saveConfig({camp: {image: 'camp.webp'}});
  gm.arrangeStart();
  assert.doesNotMatch(gm.html(), /agdt-camp-party/);
});

test('F7 / Q9: the quiet camp says why everyone is there, and shows the party; without a gathering it reads as before', async () => {
  const t = makeTable();
  await t.gm.service.seedLibrary();
  assert.match(overlayFor(t.p1).html(), /The camp is quiet[\s\S]*No downtime right now\. Your GM will start one\./);
  assert.doesNotMatch(overlayFor(t.p1).html(), /agdt-camp-party/);
  await t.gm.service.bringToCamp();
  const p = overlayFor(t.p1).html(), g = overlayFor(t.gm).html();
  assert.match(p, /Around the fire<\/h2>\s*<span class="agdt-camp-meta">The GM has gathered everyone at camp\. Nothing to plan yet\.<\/span>/);
  assert.match(g, /<span class="agdt-camp-meta">Everyone is at camp\.<\/span>/);
  assert.match(p, /\[TEST\] Mira[\s\S]*\[TEST\] Bram[\s\S]*\[TEST\] Pip/, 'the party is there');
  assert.doesNotMatch(p, /data-action="token"/, 'nothing to plan: tokens are not buttons');
  assert.doesNotMatch(p, /<small>/, 'and carry no word');
});

test('F6 in the camp: the day band starts folded at laptop height (one line each), Show days unfolds it; Arrange folds its panel into the band', async () => {
  const t = await presented(makeTable());
  const small = overlayFor(t.p1, {height: 768});
  let html = small.html();
  assert.match(html, /<div class="agdt-camp-chars" data-folded="1"><div class="agdt-camp-crow"><span class="agdt-camp-cname">\[TEST\] Mira:<\/span><span class="agdt-camp-meta">0 of 7 days planned · Has not chosen<\/span>/);
  assert.match(html, /aria-expanded="false"[^>]*>.*Show days/);
  await small.dispatch('days');
  assert.match(small.html(), /<ul class="agdt-camp-chips"/);
  assert.match(overlayFor(t.p1, {height: 1080}).html(), /<ul class="agdt-camp-chips"/, 'a tall screen with one character starts open');
  assert.match(overlayFor(t.gm, {height: 1080}).html(), /data-folded="1"/, 'the GM with two characters starts folded');
  await t.gm.service.saveConfig({camp: {image: 'camp.webp'}});
  const gm = overlayFor(t.gm);
  gm.arrangeStart();
  html = gm.html();
  assert.match(html, /class="agdt-camp-pop agdt-camp-arrange"/);
  assert.match(html, /data-action="arrange-fold" aria-expanded="true">.*Hide panel/);
  await gm.dispatch('arrange-fold');
  html = gm.html();
  assert.doesNotMatch(html, /agdt-camp-arrange"/, 'folded: no panel over the picture');
  assert.match(html, /Show panel[\s\S]*data-action="arrange-cancel"[\s\S]*data-action="arrange-save"/, 'Cancel and Save places stay in reach, in the band');
  assert.equal((html.match(/data-arrange-pin/g) ?? []).length, 4, 'every place on offer can be dragged');
});
