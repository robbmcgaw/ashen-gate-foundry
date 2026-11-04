/** 0.57.0: the location card. Mocked data and a tiny fake document: these prove the card's logic (what it shows, where it goes, how it closes), not the live Foundry canvas. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {normalizeLocation, publishable, playerView, hasUnpublishedChanges, GALLERY_MAX} from '../scripts/model.mjs';
import {buildCardView, cardHtml, pinOpensMode, PIN_OPENS_DEFAULT, PIN_OPENS_SETTING, safeArea, placeCard, cardSize, pinBox, pinOnScreen, pointInBox, closeReturnsFocus} from '../scripts/card-view.mjs';
import {createPinCard} from '../scripts/pin-card.mjs';
import {optionsHtml} from '../scripts/card-options.mjs';

const base = (id, extra = {}) => normalizeLocation({id, name: `[TEST] ${id}`, state: 'revealed', type: 'Ruin', region: '[TEST] Coast', description: 'First para.\n\nSecond para.', threat: 'hot',
  sceneUuids: ['Scene.SCENEA', 'Scene.SCENEB'], beasts: [{label: '[TEST] SECRETBEAST', sourceId: 'CRE-TEST-BEAST', uuid: 'Actor.b1'}],
  sections: {notes: true}, notes: [{key: 'n1', title: 'GMNOTE', text: 'GM-ONLY text', visible: false}, {key: 'n2', title: 'Public', text: 'seen', visible: true}], ...extra});
const pub = l => ({...l, published: publishable(l)});
const view = (l, all = []) => playerView(pub(l), all);
const art = uuid => ({'Scene.SCENEA': 'scenes/a.webp'}[uuid] ?? '');
const P = {isGM: false}, G = {isGM: true};
const opts = (o = {}) => ({canOpenCodex: true, resolveSceneArt: art, ...o});

// ---------- data layer ----------
test('gallery: normalised to [] when missing, safe paths only, no duplicates, capped; own show toggle; copied at Publish', () => {
  assert.deepEqual(base('LOC-A').gallery, []);
  const l = base('LOC-B', {gallery: ['a.webp', 'a.webp', 'javascript:alert(1)', 'x"y.png', 7, 'b.webp'], show: {gallery: false}});
  assert.deepEqual(l.gallery.map(g => g.path), ['a.webp', 'b.webp']);
  assert.equal(l.show.gallery, false); assert.equal(base('LOC-A').show.gallery, true);
  assert.equal(base('LOC-C', {gallery: Array.from({length: 40}, (_, i) => `g${i}.webp`)}).gallery.length, GALLERY_MAX);
  assert.deepEqual(publishable(l).gallery.map(g => g.path), ['a.webp', 'b.webp']);
  assert.equal(view(base('LOC-B', {gallery: ['a.webp']})).gallery[0].path, 'a.webp');
  assert.equal(view(l).gallery, undefined, 'toggle off: players get no gallery');
  assert.equal(view(base('LOC-D')).gallery, undefined, 'empty gallery is not sent');
});
test('Publish derives bannerSceneUuid from the first related scene; a draft never holds one; a changed scene list counts as unpublished', () => {
  const l = base('LOC-A');
  assert.equal(l.bannerSceneUuid, '');
  assert.equal(publishable(l).bannerSceneUuid, 'Scene.SCENEA');
  assert.equal(publishable(base('LOC-N', {sceneUuids: []})).bannerSceneUuid, '');
  assert.equal(hasUnpublishedChanges(pub(l)), false);
  assert.equal(hasUnpublishedChanges({...pub(l), sceneUuids: ['Scene.SCENEB']}), true);
});
test('the player view carries the scene uuid only for a revealed place without an image while the Image toggle is on', () => {
  assert.equal(view(base('LOC-A')).bannerSceneUuid, 'Scene.SCENEA');
  assert.equal(view(base('LOC-B', {img: 'art/own.webp'})).bannerSceneUuid, undefined);
  assert.equal(view(base('LOC-C', {show: {img: false}})).bannerSceneUuid, undefined, 'switching Image off switches the scene banner off');
  assert.equal(view(base('LOC-D', {state: 'unidentified'})).bannerSceneUuid, undefined);
  assert.equal(view(base('LOC-E', {state: 'hidden'})), null);
  assert.equal(JSON.stringify(view(base('LOC-A'))).includes('SCENEB'), false, 'only the first scene, and sceneUuids never');
});

// ---------- buildCardView ----------
test('player, revealed: only shown fields; banner order image > scene > none; the Image toggle gates the scene banner', () => {
  const full = buildCardView(P, view(base('LOC-A', {img: 'art/own.webp'})), opts());
  assert.equal(full.state, 'revealed'); assert.equal(full.name, '[TEST] LOC-A');
  assert.deepEqual(full.chips.map(c => `${c.label}:${c.value}`), ['Region:[TEST] Coast', 'Type:Ruin', 'Threat:Hot']);
  assert.deepEqual(full.paragraphs, ['First para.', 'Second para.']);
  assert.deepEqual([full.banner.source, full.banner.src], ['image', 'art/own.webp']);
  const scene = buildCardView(P, view(base('LOC-A')), opts());
  assert.deepEqual([scene.banner.source, scene.banner.src], ['scene', 'scenes/a.webp']);
  assert.equal(buildCardView(P, view(base('LOC-A', {show: {img: false}})), opts()).banner.source, 'none');
  assert.equal(buildCardView(P, view(base('LOC-A', {sceneUuids: []})), opts()).banner.source, 'none');
  assert.equal(buildCardView(P, view(base('LOC-A', {sceneUuids: ['Scene.GONE']})), opts()).banner.source, 'none', 'an unreadable scene gives the plain header');
  assert.equal(buildCardView(P, view(base('LOC-A')), opts({resolveSceneArt: () => { throw new Error('no permission'); }})).banner.source, 'none', 'a throwing reader never throws');
  assert.equal(buildCardView(P, view(base('LOC-A')), {canOpenCodex: true}).banner.source, 'none', 'no reader: plain header');
  assert.equal(buildCardView(P, view(base('LOC-A', {img: 'art/own.webp'})), opts({resolveSceneArt: () => 'scenes/z.webp'})).banner.src, 'art/own.webp', 'the image field wins');
});
test('player, per-field show toggles hide only that field', () => {
  const v = buildCardView(P, view(base('LOC-A', {show: {type: false, region: false, description: false, threat: false}})), opts());
  assert.deepEqual(v.chips, []); assert.deepEqual(v.paragraphs, []); assert.equal(v.empty, true); assert.equal(v.kicker, 'Place');
  assert.deepEqual(buildCardView(P, view(base('LOC-A', {show: {description: false}})), opts()).chips.length, 3);
});
test('player, unidentified: label and teaser only; hidden or unknown state: no card', () => {
  const l = base('LOC-U', {state: 'unidentified', unidentifiedLabel: 'A dark shape', teaser: 'Something stirs.', img: 'art/own.webp'});
  const v = buildCardView(P, view(l), opts());
  assert.equal(v.state, 'unidentified'); assert.equal(v.name, 'A dark shape'); assert.equal(v.teaser, 'Something stirs.');
  assert.deepEqual(v.chips, []); assert.deepEqual(v.paragraphs, []); assert.equal(v.banner.source, 'none');
  assert.equal(buildCardView(P, view(base('LOC-H', {state: 'hidden'})), opts()), null);
  assert.equal(buildCardView(P, null, opts()), null);
  assert.equal(buildCardView(P, {state: 'weird', name: 'x'}, opts()), null);
  assert.equal(buildCardView(P, view(base('LOC-X', {state: 'unidentified'})), opts({label: 'Unknown location'})).name, 'Unknown location');
});
test('no GM field reaches a player card, even when a view carries stray keys', () => {
  const stray = {...view(base('LOC-A')), beasts: [{label: 'SECRETBEAST'}], sceneUuids: ['Scene.SCENEB'], gmNotes: 'GM-ONLY text', notes: [{title: 'GMNOTE', text: 'GM-ONLY text'}], gallery: ['hidden.webp'], hiddenField: 'SECRETFIELD'};
  const v = buildCardView(P, stray, opts());
  const out = JSON.stringify(v) + cardHtml(v);
  for (const needle of ['SECRETBEAST', 'SCENEB', 'GM-ONLY', 'GMNOTE', 'hidden.webp', 'SECRETFIELD', 'beasts', 'sceneUuids']) assert.equal(out.includes(needle), false, needle);
  assert.equal(v.gm, null);
  assert.equal(out.includes('data-act="gmview"'), false, 'players have no GM view switch');
  const un = buildCardView(P, {...view(base('LOC-U', {state: 'unidentified'})), description: 'LEAK', beasts: ['SECRETBEAST'], region: 'LEAKREGION'}, opts());
  assert.equal((JSON.stringify(un) + cardHtml(un)).match(/LEAK|SECRETBEAST/), null);
  assert.equal(JSON.stringify(buildCardView(P, view(base('LOC-A')), opts({gmView: true}))).includes('GM-ONLY'), false, 'a player cannot ask for the GM view');
});
test('GM: sees what players see by default; GM view adds hidden fields, beasts and unpublished notes, each marked GM', () => {
  const l = pub(base('LOC-A', {show: {region: false, description: false}}));
  const plain = buildCardView(G, l, opts());
  assert.deepEqual(plain.chips.map(c => c.label), ['Type', 'Threat'], 'same as the player card');
  assert.deepEqual(plain.paragraphs, []); assert.equal(plain.gm.on, false); assert.deepEqual(plain.gm.beasts, []);
  const html = cardHtml(plain);
  assert.equal(html.includes('SECRETBEAST') || html.includes('GM-ONLY'), false);
  assert.match(html, /data-act="gmview"[^>]*aria-pressed="false"|aria-pressed="false"[^>]*data-act="gmview"|data-act="gmview"/);
  const gm = buildCardView(G, l, opts({gmView: true}));
  assert.equal(gm.gm.on, true);
  assert.deepEqual(gm.chips.map(c => [c.label, c.gm]), [['Region', true], ['Type', false], ['Threat', false]]);
  assert.equal(gm.gm.descGm, true); assert.deepEqual(gm.gm.beasts, ['[TEST] SECRETBEAST']);
  assert.deepEqual(gm.gm.hiddenNotes.map(n => n.title), ['GMNOTE']);
  const gmHtml = cardHtml(gm);
  assert.match(gmHtml, /SECRETBEAST/); assert.match(gmHtml, /agl-card__gm">GM</); assert.equal(gmHtml.includes('>Public<'), false, 'a note players see is not a GM-only part');
});
test('GM: a hidden or archived place gets a card saying so; an unidentified one shows the player card until GM view', () => {
  const hid = buildCardView(G, base('LOC-H', {state: 'hidden'}), opts());
  assert.equal(hid.state, 'hidden'); assert.match(hid.gm.note, /Players do not see this place/); assert.equal(hid.banner.source, 'none');
  assert.match(buildCardView(G, pub(base('LOC-R', {archived: true})), opts()).gm.note, /Archived/);
  const un = pub(base('LOC-U', {state: 'unidentified', unidentifiedLabel: 'A dark shape', teaser: 'Something stirs.'}));
  assert.equal(buildCardView(G, un, opts()).name, 'A dark shape');
  const real = buildCardView(G, un, opts({gmView: true}));
  assert.equal(real.name, '[TEST] LOC-U'); assert.equal(real.gm.stateLabel, 'Unidentified');
  assert.equal(buildCardView(G, {nonsense: 1}, opts()), null);
});
test('GM view banner: the image regardless of its toggle, else the first scene, marked GM when players do not get it', () => {
  const off = pub(base('LOC-A', {show: {img: false}}));
  assert.equal(buildCardView(G, off, opts()).banner.source, 'none', 'default GM card matches the player card');
  const gm = buildCardView(G, off, opts({gmView: true}));
  assert.deepEqual([gm.banner.source, gm.gm.bannerGm], ['scene', true]);
  assert.equal(buildCardView(G, pub(base('LOC-A')), opts({gmView: true})).gm.bannerGm, false);
});
test('Open in Codex… is offered only when the viewer can open the Codex', () => {
  const v = view(base('LOC-A'));
  const withBtn = cardHtml(buildCardView(P, v, opts({canOpenCodex: true})));
  const without = cardHtml(buildCardView(P, v, opts({canOpenCodex: false})));
  assert.match(withBtn, /data-act="codex"[^>]*>.*Open in Codex…/s);
  assert.equal(without.includes('data-act="codex"'), false); assert.equal(without.includes('Open in Codex'), false);
  assert.equal(buildCardView(P, v, {}).codex, false, 'default is off');
  assert.equal(buildCardView(G, pub(base('LOC-A')), opts({canOpenCodex: false})).codex, false);
});
test('card markup escapes text and uses real buttons with labels', () => {
  const v = buildCardView(P, view(base('LOC-A', {name: '<b>[TEST]</b> & "Q"', description: '<script>x</script>\nline'})), opts());
  const html = cardHtml(v);
  assert.equal(/<script|<b>\[TEST/.test(html), false);
  assert.match(html, /<button type="button" class="agl-card__close" data-act="close" aria-label="Close card"/);
  assert.match(html, /<img src="scenes\/a\.webp" alt="Scene image of /);
  assert.equal(cardHtml(null), '');
});

// ---------- setting ----------
test('setting: per user, defaults to the card, anything unknown reads as the card', () => {
  assert.equal(PIN_OPENS_DEFAULT, 'card'); assert.equal(PIN_OPENS_SETTING, 'pinOpens');
  assert.equal(pinOpensMode(undefined), 'card'); assert.equal(pinOpensMode(''), 'card'); assert.equal(pinOpensMode('weird'), 'card'); assert.equal(pinOpensMode('codex'), 'codex');
  const main = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /game\.settings\.register\(MODULE_ID, PIN_OPENS_SETTING, \{[^}]*scope: 'client', config: false, type: String, default: PIN_OPENS_DEFAULT/);
  assert.match(main, /registerMenu\(MODULE_ID, 'options'[\s\S]*?restricted: false/);
  assert.match(optionsHtml('codex'), /<option value="codex" selected>The Codex<\/option>/); assert.match(optionsHtml(undefined), /<option value="card" selected>The location card<\/option>/);
});
test('activateNote branches on the setting: the card by default (and returns false), the Codex path otherwise; party markers still open nothing', () => {
  const main = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  const h = main.slice(main.indexOf("Hooks.on('activateNote'"), main.indexOf("// 0.57.0: the card follows the pin"));
  const cardAt = h.indexOf("pinOpens() === 'card'"), codexAt = h.indexOf('openLocation(ref)'), marker = h.indexOf('partyMarker');
  assert.ok(marker > -1 && marker < cardAt && cardAt > -1 && cardAt < codexAt, 'marker, then the card branch, then the Codex path');
  assert.match(h.slice(cardAt, codexAt), /pinCard\(\)\.toggle\(note, ref\);[\s\S]*return false;/);
  assert.match(main, /const pinOpens = \(\) => \{ try \{ return pinOpensMode\(game\.settings\.get\(MODULE_ID, PIN_OPENS_SETTING\)\); \} catch \{ return PIN_OPENS_DEFAULT; \} \}/);
});

// ---------- geometry ----------
test('safeArea cuts the interface rectangles out of the viewport and never leaves less than a third', () => {
  const vp = {width: 1000, height: 600};
  const a = safeArea(vp, [{left: 0, top: 0, right: 60, bottom: 600}, {left: 900, top: 0, right: 1000, bottom: 600}, {left: 300, top: 540, right: 700, bottom: 600}], {margin: 8});
  assert.ok(a.l >= 68 && a.r <= 892 && a.b <= 532, JSON.stringify(a));
  assert.deepEqual(safeArea(vp, [{left: 0, top: 0, right: 1000, bottom: 600}]), {l: 0, t: 0, r: 1000, b: 600}, 'a cut that leaves too little is skipped');
  assert.deepEqual(safeArea(vp, [{left: NaN, top: 0, right: 5, bottom: 5}, null]), {l: 0, t: 0, r: 1000, b: 600});
});
test('placeCard: right, then left, below, above; clamped inside the area', () => {
  const area = {l: 0, t: 0, r: 1000, b: 600}, size = {w: 300, h: 200};
  const at = (cx, cy) => ({l: cx - 20, t: cy - 20, r: cx + 20, b: cy + 20});
  assert.equal(placeCard({pin: at(300, 300), size, area}).side, 'right');
  const right = placeCard({pin: at(300, 300), size, area});
  assert.equal(right.x, 320 + 14); assert.equal(right.y, 200);
  assert.equal(placeCard({pin: at(900, 300), size, area}).side, 'left');
  assert.equal(placeCard({pin: at(500, 100), size: {w: 900, h: 200}, area}).side, 'below');
  assert.equal(placeCard({pin: at(500, 500), size: {w: 900, h: 200}, area}).side, 'above');
  const edge = placeCard({pin: at(300, 10), size, area});
  assert.ok(edge.y >= 8, 'clamped to the top margin');
  const tiny = placeCard({pin: at(500, 300), size: {w: 984, h: 584}, area});
  assert.ok(tiny.x >= 8 && tiny.y >= 8 && tiny.x + 984 <= 992 + 1e-6 && tiny.y + 584 <= 592 + 1e-6, JSON.stringify(tiny));
  for (const [x, y] of [[5, 5], [995, 595], [500, 5], [5, 300]]) {
    const p = placeCard({pin: at(x, y), size, area});
    assert.ok(p.x >= 8 && p.y >= 8 && p.x + 300 <= 992 && p.y + 200 <= 592, `${x},${y} ${JSON.stringify(p)}`);
  }
});
test('cardSize shrinks to a narrow free area; pinBox maps a note through the stage transform; off-screen and hit tests', () => {
  assert.deepEqual(cardSize({l: 0, t: 0, r: 1000, b: 600}), {w: 300, maxH: 584});
  assert.equal(cardSize({l: 0, t: 0, r: 220, b: 600}).w, 204);
  const box = pinBox({document: {x: 100, y: 50}, controlIcon: {width: 48, height: 48}}, {a: 2, b: 0, c: 0, d: 2, tx: 10, ty: 20}, {left: 5, top: 7});
  assert.deepEqual(box, {l: 215 - 48, t: 127 - 48, r: 215 + 48, b: 127 + 48});
  assert.deepEqual(pinBox({document: {x: 0, y: 0, iconSize: 40}}, undefined, undefined), {l: -20, t: -20, r: 20, b: 20});
  const board = {width: 1000, height: 600};
  assert.equal(pinOnScreen({l: 10, t: 10, r: 50, b: 50}, board), true);
  assert.equal(pinOnScreen({l: -50, t: 10, r: -1, b: 50}, board), false); assert.equal(pinOnScreen({l: 1001, t: 10, r: 1040, b: 50}, board), false);
  assert.equal(pinOnScreen({l: -20, t: 10, r: 20, b: 50}, board), true, 'half on screen stays open');
  assert.equal(pointInBox(10, 10, {l: 0, t: 0, r: 20, b: 20}), true); assert.equal(pointInBox(30, 10, {l: 0, t: 0, r: 20, b: 20}), false);
});

// ---------- the controller: a fake document ----------
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.dataset = {}; this.style = {}; this.attrs = {}; this.children = []; this.l = {}; this.hidden = false; this.innerHTML = ''; this.offsetHeight = 220; this.classList = {add() {}}; this.focused = 0; }
  setAttribute(k, v) { this.attrs[k] = v; } hasAttribute(k) { return k in this.attrs; }
  addEventListener(t, f) { (this.l[t] ??= new Set()).add(f); } removeEventListener(t, f) { this.l[t]?.delete(f); }
  append(c) { this.children.push(c); c.parent = this; } remove() { this.removed = true; }
  contains(n) { return n === this || this.inner?.has(n); }
  querySelector() { return null; } closest() { return null; }
  focus() { this.focused++; } getBoundingClientRect() { return {left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600}; }
}
function rig(over = {}) {
  const body = new El('body'), board = new El('canvas');
  const doc = new El('document'); doc.body = body; doc.createElement = t => new El(t); doc.querySelectorAll = () => [];
  const win = new El('window'); win.innerWidth = 1000; win.innerHeight = 600;
  const note = {document: {id: 'N1', x: 300, y: 300}, controlIcon: {width: 40, height: 40}};
  const other = {document: {id: 'N2', x: 600, y: 300}, controlIcon: {width: 40, height: 40}};
  const canvas = {app: {view: board}, stage: {worldTransform: {a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0}}};
  const opened = [];
  let views = {K1: view(base('LOC-A')), K2: view(base('LOC-B'))};
  const card = createPinCard({doc, win, canvas: () => canvas, isGM: () => false, read: ref => views[ref] ?? null, canOpenCodex: () => over.codex ?? true, openCodex: r => opened.push(r), resolveSceneArt: art, ...over});
  return {card, doc, win, note, other, board, opened, canvas, setViews: v => { views = v; }};
}
const fire = (target, type, e) => [...(target.l[type] ?? [])].forEach(f => f(e));

test('double-click opens the card for that pin and a second double-click on the same pin closes it', () => {
  const r = rig();
  assert.equal(r.card.toggle(r.note, 'K1'), 'opened');
  assert.equal(r.card.isOpen, true); assert.equal(r.card.element.hidden, false);
  assert.equal(r.card.element.attrs.role, 'dialog'); assert.equal(r.card.element.attrs['aria-label'], 'Location card: [TEST] LOC-A');
  assert.match(r.card.element.innerHTML, /\[TEST\] LOC-A/); assert.equal(r.card.element.style.left, '334px');
  assert.equal(r.card.toggle(r.note, 'K1'), 'closed');
  assert.equal(r.card.isOpen, false); assert.equal(r.card.element.hidden, true);
  assert.equal(r.board.attrs.tabindex, '-1', 'focus returned to the board'); assert.ok(r.board.focused >= 1);
});
test('another pin replaces the card; an unknown or hidden place opens nothing', () => {
  const r = rig();
  r.card.toggle(r.note, 'K1');
  assert.equal(r.card.toggle(r.other, 'K2'), 'opened'); assert.equal(r.card.ref, 'K2');
  r.card.close('gone');
  assert.equal(r.card.toggle(r.note, 'NOPE'), 'none'); assert.equal(r.card.isOpen, false);
});
test('close paths: Escape (focus to board), close button (focus to board), click elsewhere (focus left alone), press on the open pin does not close', () => {
  const r = rig();
  const key = (k, target) => { let stopped = false; fire(r.doc, 'keydown', {key: k, target: target ?? new El('div'), preventDefault() {}, stopPropagation() { stopped = true; }}); return stopped; };
  r.card.toggle(r.note, 'K1');
  assert.equal(key('a'), false); assert.equal(r.card.isOpen, true, 'other keys do nothing');
  assert.equal(key('Escape', Object.assign(new El('input'), {tagName: 'INPUT'})), false); assert.equal(r.card.isOpen, true, 'Escape inside another text field is theirs');
  assert.equal(key('Escape'), true); assert.equal(r.card.isOpen, false);
  assert.ok(r.board.focused >= 1);

  r.board.focused = 0; r.card.toggle(r.note, 'K1');
  fire(r.card.element, 'click', {target: {closest: () => ({dataset: {act: 'close'}})}});
  assert.equal(r.card.isOpen, false); assert.ok(r.board.focused >= 1);

  r.board.focused = 0; r.card.toggle(r.note, 'K1');
  fire(r.doc, 'pointerdown', {target: new El('div'), clientX: 300, clientY: 300});
  assert.equal(r.card.isOpen, true, 'a press on the open pin is the start of the second double-click');
  fire(r.doc, 'pointerdown', {target: new El('div'), clientX: 800, clientY: 100});
  assert.equal(r.card.isOpen, false); assert.equal(r.board.focused, 0, 'click elsewhere leaves focus where the user clicked');
  assert.equal([...(r.doc.l.keydown ?? [])].length + [...(r.doc.l.pointerdown ?? [])].length, 0, 'document listeners are removed when closed');
});
test('a press inside the card does not close it', () => {
  const r = rig();
  r.card.toggle(r.note, 'K1');
  const inside = new El('p'); r.card.element.inner = new Set([inside]);
  fire(r.doc, 'pointerdown', {target: inside, clientX: 900, clientY: 500});
  assert.equal(r.card.isOpen, true);
});
test('the card closes when the pin leaves the screen (pan) and follows it while it is on screen', () => {
  const r = rig();
  r.card.toggle(r.note, 'K1');
  r.canvas.stage.worldTransform = {a: 1, b: 0, c: 0, d: 1, tx: 100, ty: 0};
  r.card.follow(); r.win.requestAnimationFrame = undefined;
  r.card.follow();
  assert.equal(r.card.element.style.left, '434px', 'moved with the pin');
  r.canvas.stage.worldTransform = {a: 1, b: 0, c: 0, d: 1, tx: 5000, ty: 0};
  r.card.follow();
  assert.equal(r.card.isOpen, false);
});
test('Open in Codex… calls the Codex on that place and closes the card; it is not drawn when the viewer cannot open the Codex', () => {
  const r = rig();
  r.card.toggle(r.note, 'K1');
  assert.match(r.card.element.innerHTML, /data-act="codex"/);
  fire(r.card.element, 'click', {target: {closest: () => ({dataset: {act: 'codex'}})}});
  assert.deepEqual(r.opened, ['K1']); assert.equal(r.card.isOpen, false);
  const n = rig({codex: false});
  n.card.toggle(n.note, 'K1');
  assert.equal(n.card.element.innerHTML.includes('data-act="codex"'), false);
});
test('a refresh redraws from current data and closes when the place is hidden meanwhile', () => {
  const r = rig();
  r.card.toggle(r.note, 'K1');
  r.setViews({K1: view(base('LOC-A', {name: '[TEST] Renamed'}))}); r.card.refresh();
  assert.match(r.card.element.innerHTML, /Renamed/);
  r.setViews({}); r.card.refresh();
  assert.equal(r.card.isOpen, false);
});
test('GM view switch toggles the GM-only parts on the card', () => {
  const rec = pub(base('LOC-A'));
  const g = rig({isGM: () => true, read: () => rec});
  g.card.toggle(g.note, 'K1');
  assert.equal(g.card.element.innerHTML.includes('SECRETBEAST'), false);
  fire(g.card.element, 'click', {target: {closest: () => ({dataset: {act: 'gmview'}})}});
  assert.match(g.card.element.innerHTML, /SECRETBEAST/);
  fire(g.card.element, 'click', {target: {closest: () => ({dataset: {act: 'gmview'}})}});
  assert.equal(g.card.element.innerHTML.includes('SECRETBEAST'), false);
});
test('closeReturnsFocus: Escape, the button and the second double-click return focus to the board; outside and off-screen do not', () => {
  for (const r of ['escape', 'button', 'again']) assert.equal(closeReturnsFocus(r), true);
  for (const r of ['outside', 'offscreen', 'gone', 'replaced', 'nonsense']) assert.equal(closeReturnsFocus(r), false);
});

// ---------- files ----------
test('the card font ships with its licence text and the stylesheet points at it; the card has no canvas pointer capture', () => {
  assert.ok(fs.existsSync(new URL('../styles/fonts/EBGaramond-500-latin.woff2', import.meta.url)));
  assert.match(fs.readFileSync(new URL('../styles/fonts/OFL-EBGaramond.txt', import.meta.url), 'utf8'), /SIL OPEN FONT LICENSE/i);
  const css = fs.readFileSync(new URL('../styles/locations.css', import.meta.url), 'utf8');
  assert.match(css, /@font-face \{ font-family: "AG Codex Serif"; src: url\("fonts\/EBGaramond-500-latin\.woff2"\)/);
  assert.match(css, /\.agl-card__title \{[^}]*var\(--agl-serif\)/);
  assert.match(css, /prefers-reduced-motion: reduce\) \{ \.agl-card/);
  assert.equal(/\.agl-card[^{]*\{[^}]*pointer-events:\s*none/.test(css.replace(/::after[^{]*\{[^}]*\}/g, '')), false);
});
