/** 0.58.1: the gallery on the location card and in the editor, and the banner scene guard. Mocked data and a tiny fake document: these prove the logic (what a viewer
 *  may see, keys, reorder maths, the editor markup), not the live Foundry UI. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {normalizeLocation, normalizeGallery, publishable, playerView, hasUnpublishedChanges, GALLERY_MAX} from '../scripts/model.mjs';
import {buildCardView, cardHtml, galleryItems, mayReadSceneArt} from '../scripts/card-view.mjs';
import {stepIndex, viewerHtml, createGalleryViewer} from '../scripts/gallery-viewer.mjs';
import {galleryAdd, galleryRemove, galleryMove, galleryUpdate} from '../scripts/gallery-edit.mjs';
import {createPinCard} from '../scripts/pin-card.mjs';

const G0 = [{path: 'art/a.webp', caption: 'The gate', visible: true}, {path: 'art/secret.webp', caption: 'GMSECRETCAPTION', visible: false}, {path: 'art/c.webp', caption: '', visible: true}];
const base = (id, extra = {}) => normalizeLocation({id, name: `[TEST] ${id}`, state: 'revealed', type: 'Ruin', description: 'Text.', gallery: G0, ...extra});
const pub = l => ({...l, published: publishable(l)});
const view = (l, all = []) => playerView(pub(l), all);
const P = {isGM: false}, GM = {isGM: true};
const srcs = v => v.gallery.map(g => g.src);

// ---------- data layer: players never receive a GM-only image ----------
test('normalizeGallery: strings (0.57.0) read as visible with no caption; objects keep caption and visibility; duplicates, unsafe paths and the cap apply', () => {
  assert.deepEqual(normalizeGallery(['a.webp', 'a.webp', 'javascript:x', 'b"c.png', 9, null]), [{path: 'a.webp', caption: '', visible: true}]);
  assert.deepEqual(normalizeGallery([{path: 'a.webp', caption: ' Two\nlines ', visible: false}, {path: 'a.webp'}, {caption: 'no path'}]), [{path: 'a.webp', caption: 'Two lines', visible: false}]);
  assert.deepEqual(normalizeGallery('nope'), []); assert.deepEqual(normalizeGallery(undefined), []);
  assert.equal(normalizeGallery(Array.from({length: 40}, (_, i) => `g${i}.webp`)).length, GALLERY_MAX);
  assert.equal(normalizeGallery([{path: 'a.webp', visible: 'no'}])[0].visible, true, 'a non-boolean visible is the default');
  const again = normalizeGallery(normalizeGallery(G0)); assert.deepEqual(again, normalizeGallery(G0), 're-runnable');
});
test('Publish copies only the visible images; the published copy and the player view hold no GM-only image or caption', () => {
  const l = base('LOC-A');
  assert.deepEqual(publishable(l).gallery.map(g => g.path), ['art/a.webp', 'art/c.webp']);
  assert.equal(JSON.stringify(pub(l).published).includes('secret.webp') || JSON.stringify(pub(l).published).includes('GMSECRETCAPTION'), false);
  const v = view(l);
  assert.deepEqual(v.gallery, [{path: 'art/a.webp', caption: 'The gate'}, {path: 'art/c.webp', caption: ''}]);
  assert.equal(JSON.stringify(v).includes('secret') || JSON.stringify(v).includes('GMSECRET'), false);
  assert.equal(view(base('LOC-B', {show: {gallery: false}})).gallery, undefined, 'the gallery eye off: no gallery key at all');
  assert.equal(view(base('LOC-C', {gallery: [{path: 'x.webp', visible: false}]})).gallery, undefined, 'only hidden images: no key');
});
test('a record whose published copy still holds a hidden entry (a stored or tampered page) still never sends it', () => {
  const l = {...base('LOC-A'), published: {...publishable(base('LOC-A')), gallery: G0}};
  const v = playerView(l, []);
  assert.deepEqual(v.gallery.map(g => g.path), ['art/a.webp', 'art/c.webp']);
});
test('gallery edits are unpublished changes; a hidden image changes the draft but not what players hold', () => {
  const l = pub(base('LOC-A'));
  assert.equal(hasUnpublishedChanges(l), false);
  assert.equal(hasUnpublishedChanges({...l, gallery: galleryUpdate(l.gallery, 'art/secret.webp', {caption: 'new GM caption'})}), false, 'a GM-only change needs no Publish');
  assert.equal(hasUnpublishedChanges({...l, gallery: galleryUpdate(l.gallery, 'art/a.webp', {caption: 'Changed'})}), true);
  assert.equal(hasUnpublishedChanges({...l, gallery: galleryUpdate(l.gallery, 'art/secret.webp', {visible: true})}), true);
  const legacy = normalizeLocation({...pub(base('LOC-L', {gallery: ['a.webp', 'b.webp']})), published: {name: 'x', gallery: ['a.webp', 'b.webp']}});
  assert.deepEqual(legacy.published.gallery.map(g => g.path), ['a.webp', 'b.webp'], '0.57.0 data (plain strings) still reads');
});

// ---------- buildCardView ----------
test('player card: only the visible images, in order, with captions; never a hidden one even from a stray view', () => {
  const v = buildCardView(P, view(base('LOC-A')), {});
  assert.deepEqual(srcs(v), ['art/a.webp', 'art/c.webp']); assert.deepEqual(v.gallery.map(g => g.caption), ['The gate', '']); assert.ok(v.gallery.every(g => g.gm === false));
  const stray = {...view(base('LOC-A')), gallery: [{path: 'art/a.webp', caption: 'ok'}, {path: 'art/secret.webp', caption: 'GMSECRETCAPTION', visible: false}, 'art/bare.webp', {path: 'javascript:alert(1)'}, {path: 'a"b.png'}]};
  const out = buildCardView(P, stray, {});
  assert.deepEqual(srcs(out), ['art/a.webp']);
  const text = JSON.stringify(out) + cardHtml(out);
  for (const needle of ['secret.webp', 'GMSECRETCAPTION', 'bare.webp', 'javascript']) assert.equal(text.includes(needle), false, needle);
  assert.equal(buildCardView(P, view(base('LOC-A', {show: {gallery: false}})), {}).gallery.length, 0);
  assert.equal(buildCardView(P, {...view(base('LOC-A')), gallery: 'nope'}, {}).gallery.length, 0);
  assert.equal(buildCardView(P, view(base('LOC-U', {state: 'unidentified'})), {}).gallery.length, 0, 'an unidentified place has no gallery');
  assert.equal(buildCardView(P, {...view(base('LOC-U', {state: 'unidentified'})), gallery: [{path: 'leak.webp'}]}, {}).gallery.length, 0);
  assert.equal(buildCardView(P, view(base('LOC-A')), {gmView: true}).gallery.length, 2, 'a player cannot ask for the GM view');
});
test('player card cannot reach a hidden image through the data it holds, even with every image field present on the record', () => {
  const l = base('LOC-A');
  const v = buildCardView(P, view(l), {resolveSceneArt: () => 'scenes/x.webp'});
  const blob = JSON.stringify(v) + cardHtml(v) + JSON.stringify(view(l));
  assert.equal(/secret|GMSECRET/.test(blob), false);
});
test('GM card: by default what players see; GM view adds the hidden images and the eye-off gallery, each marked GM, with a note', () => {
  const l = pub(base('LOC-A'));
  const plain = buildCardView(GM, l, {});
  assert.deepEqual(srcs(plain), ['art/a.webp', 'art/c.webp']);
  const gm = buildCardView(GM, l, {gmView: true});
  assert.deepEqual(gm.gallery.map(g => [g.src, g.gm]), [['art/a.webp', false], ['art/secret.webp', true], ['art/c.webp', false]]);
  const html = cardHtml(gm);
  assert.match(html, /aria-label="View image 2 of 3: GMSECRETCAPTION \(GM only\)"/); assert.match(html, /agl-card__thumb--gm/);
  const off = buildCardView(GM, pub(base('LOC-B', {show: {gallery: false}})), {gmView: true});
  assert.equal(off.gallery.every(g => g.gm), true); assert.match(off.gm.galleryNote, /eye is off/);
  assert.match(cardHtml(off), /Players do not see the gallery/);
  const unpublished = buildCardView(GM, {...pub(base('LOC-C', {gallery: ['one.webp']})), gallery: normalizeGallery(['one.webp', 'new.webp'])}, {gmView: true});
  assert.deepEqual(unpublished.gallery.map(g => [g.src, g.gm]), [['one.webp', false], ['new.webp', true]], 'an image added since Publish is GM only until published');
});
test('empty state: no gallery means no gallery markup for players; the GM view says so', () => {
  const empty = base('LOC-E', {gallery: []});
  assert.equal(cardHtml(buildCardView(P, view(empty), {})).includes('agl-card__gallery'), false);
  assert.equal(cardHtml(buildCardView(GM, pub(empty), {})).includes('agl-card__gallery'), false);
  const gm = buildCardView(GM, pub(empty), {gmView: true});
  assert.equal(gm.gm.galleryNote, 'No gallery images yet.'); assert.match(cardHtml(gm), /No gallery images yet\./);
});
test('thumbnails are real buttons with labels; text is escaped', () => {
  const v = buildCardView(P, view(base('LOC-A', {gallery: [{path: 'art/a.webp', caption: '<b>"Hi" & bye</b>'}]})), {});
  const html = cardHtml(v);
  assert.match(html, /<button type="button" class="agl-card__thumb" data-act="photo" data-i="0" aria-label="View image 1 of 1: &lt;b&gt;&quot;Hi&quot; &amp; bye&lt;\/b&gt;">/);
  assert.equal(html.includes('<b>"Hi"'), false);
  assert.match(html, /aria-label="Gallery, 1 image"/);
});
test('galleryItems never throws and keeps only safe, unique, non-hidden entries up to the cap', () => {
  assert.deepEqual(galleryItems(undefined), []); assert.deepEqual(galleryItems(null), []); assert.deepEqual(galleryItems([null, 3, {}]), []);
  assert.equal(galleryItems(Array.from({length: 60}, (_, i) => ({path: `p${i}.webp`}))).length, GALLERY_MAX);
  assert.equal(galleryItems([{path: 'a.webp'}, {path: 'a.webp'}]).length, 1);
});

// ---------- viewer ----------
class El {
  constructor(tag = 'div') { this.tagName = tag.toUpperCase(); this.children = []; this.listeners = {}; this.attrs = {}; this.hidden = false; this._html = ''; this.style = {}; this.dataset = {}; this.offsetHeight = 300; this.scrollTop = 0; this.classList = {add: () => {}}; this.focused = 0; }
  setAttribute(k, v) { this.attrs[k] = v; }
  append(c) { this.children.push(c); }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] ?? []).filter(x => x !== f); }
  set innerHTML(v) { this._html = v; } get innerHTML() { return this._html; }
  querySelector(sel) { const m = /data-vact="(\w+)"/.exec(sel); return m && this._html.includes(`data-vact="${m[1]}"`) ? Object.assign(new El('button'), {parent: this, name: m[1], focus: () => { this.focusedName = m[1]; }}) : null; }
  querySelectorAll() { return []; }
  contains(t) { return t === this || !!t?.parent; }
  focus() {}
}
const fakeDoc = () => { const d = new El('document'); d.body = new El('body'); d.createElement = t => new El(t); d.activeElement = null; return d; };
const key = (key, extra = {}) => ({key, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...extra});
const fire = (doc, e) => (doc.listeners.keydown ?? []).forEach(f => f(e));
const ITEMS = [{src: 'a.webp', caption: 'One', gm: false}, {src: 'b.webp', caption: '', gm: true}, {src: 'c.webp', caption: 'Three', gm: false}];

test('stepIndex: arrows wrap, Home/End jump, other keys are not viewer keys', () => {
  assert.equal(stepIndex('ArrowRight', 2, 3), 0); assert.equal(stepIndex('ArrowLeft', 0, 3), 2); assert.equal(stepIndex('ArrowDown', 0, 3), 1); assert.equal(stepIndex('PageUp', 1, 3), 0);
  assert.equal(stepIndex('Home', 2, 3), 0); assert.equal(stepIndex('End', 0, 3), 2); assert.equal(stepIndex('a', 0, 3), null); assert.equal(stepIndex('ArrowRight', 0, 0), null);
  assert.equal(stepIndex('ArrowRight', 0, 1), 0); assert.equal(stepIndex('ArrowLeft', 99, 3), 1, 'an out-of-range index is clamped first');
});
test('viewerHtml: caption, counter, GM mark, escaped; nav buttons only with several images; empty list gives nothing', () => {
  const html = viewerHtml([{src: 'a.webp', caption: '<i>x</i>', gm: true}, ITEMS[0]], 0);
  assert.match(html, /Image 1 of 2/); assert.match(html, /agl-card__gm">GM</); assert.equal(html.includes('<i>x</i>'), false); assert.match(html, /&lt;i&gt;x&lt;\/i&gt;/);
  assert.match(html, /data-vact="prev"/); assert.match(html, /data-vact="next"/); assert.match(html, /data-vact="close"[^>]*aria-label="Close viewer"/);
  assert.equal(viewerHtml([ITEMS[0]], 0).includes('data-vact="next"'), false);
  assert.equal(viewerHtml([], 0), ''); assert.equal(viewerHtml(null), '');
  assert.equal(viewerHtml([{src: 'a.webp', caption: ''}], 0).includes('<figcaption'), false);
});
test('viewer: opens on the chosen image; arrows, Home/End step; Esc closes only the viewer and calls onClose with the index; nothing opens without images', () => {
  const doc = fakeDoc(), v = createGalleryViewer({doc});
  assert.equal(v.open([], 0), false); assert.equal(v.isOpen, false);
  let closedAt = -1;
  assert.equal(v.open(ITEMS, 1, {onClose: i => { closedAt = i; }}), true);
  assert.equal(v.isOpen, true); assert.equal(v.index, 1); assert.match(v.element.innerHTML, /b\.webp/);
  assert.equal(v.element.attrs['aria-modal'], 'true'); assert.match(v.element.attrs['aria-label'], /image 2 of 3/);
  const right = key('ArrowRight'); fire(doc, right); assert.equal(v.index, 2); assert.equal(right.prevented && right.stopped, true);
  fire(doc, key('ArrowRight')); assert.equal(v.index, 0, 'wraps');
  fire(doc, key('End')); assert.equal(v.index, 2); fire(doc, key('Home')); assert.equal(v.index, 0);
  fire(doc, key('ArrowRight', {altKey: true})); assert.equal(v.index, 0, 'modified keys are left alone');
  fire(doc, key('x')); assert.equal(v.index, 0);
  const esc = key('Escape'); fire(doc, esc);
  assert.equal(v.isOpen, false); assert.equal(closedAt, 0); assert.equal(esc.stopped, true);
  assert.equal((doc.listeners.keydown ?? []).length, 0, 'its key listener is gone');
  fire(doc, key('ArrowRight')); assert.equal(v.index, 0);
});
test('viewer: the buttons and the backdrop work like the keys', () => {
  const doc = fakeDoc(), v = createGalleryViewer({doc});
  v.open(ITEMS, 0);
  const click = (target) => v.element.listeners.click.forEach(f => f({target}));
  const btn = name => ({closest: () => ({dataset: {vact: name}})});
  click(btn('next')); assert.equal(v.index, 1); click(btn('prev')); click(btn('prev')); assert.equal(v.index, 2);
  click(btn('close')); assert.equal(v.isOpen, false);
  v.open(ITEMS, 0); click(v.element); assert.equal(v.isOpen, false, 'a click on the dark backdrop closes it');
  assert.equal(v.open(ITEMS, 99), true); assert.equal(v.index, 2, 'an out-of-range start is clamped');
});

// ---------- card + viewer together ----------
function fakeCard() {
  const doc = fakeDoc(); doc.querySelectorAll = () => [];
  const win = {innerWidth: 1000, innerHeight: 800, addEventListener() {}, removeEventListener() {}};
  const record = pub(base('LOC-A'));
  const card = createPinCard({doc, win, canvas: () => ({app: {view: null}, stage: {worldTransform: {a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0}}}), isGM: () => false,
    read: () => view(base('LOC-A')), canOpenCodex: () => false, openCodex() {}, label: () => '', resolveSceneArt: () => ''});
  void record;
  return {doc, card};
}
test('card: a thumbnail opens the viewer on that image; Esc closes the viewer first and the card stays; a second Esc closes the card', () => {
  const {doc, card} = fakeCard();
  const note = {document: {x: 100, y: 100}};
  assert.equal(card.toggle(note, 'ref'), 'opened');
  assert.match(card.element.innerHTML, /data-act="photo" data-i="1"/);
  card.element.listeners.click.forEach(f => f({target: {closest: sel => (sel === '[data-act]' ? {dataset: {act: 'photo'}} : {dataset: {i: '1'}})}}));
  assert.equal(card.viewer.isOpen, true); assert.equal(card.viewer.index, 1);
  assert.match(card.viewer.element.innerHTML, /art\/c\.webp/); assert.equal(card.viewer.element.innerHTML.includes('secret'), false);
  const e1 = key('Escape'); fire(doc, e1);
  assert.equal(card.viewer.isOpen, false); assert.equal(card.isOpen, true, 'the card is still open');
  const e2 = key('Escape'); fire(doc, e2);
  assert.equal(card.isOpen, false);
});
test('card: a press outside while the viewer is open does not close the card; closing the card closes the viewer', () => {
  const {card} = fakeCard();
  card.toggle({document: {x: 100, y: 100}}, 'ref');
  card.element.listeners.click.forEach(f => f({target: {closest: sel => (sel === '[data-act]' ? {dataset: {act: 'photo'}} : {dataset: {i: '0'}})}}));
  card.onPointerDown({target: {}, clientX: 900, clientY: 700});
  assert.equal(card.isOpen, true);
  card.close('button');
  assert.equal(card.viewer.isOpen, false);
});

// ---------- editor helpers ----------
test('galleryAdd: adds visible with no caption; refuses unsafe, duplicate and past the cap; never mutates', () => {
  const list = normalizeGallery(G0), snap = JSON.stringify(list);
  const ok = galleryAdd(list, 'art/new.webp', 'New'); assert.equal(ok.added, true); assert.deepEqual(ok.list.at(-1), {path: 'art/new.webp', caption: 'New', visible: true});
  assert.equal(galleryAdd(list, 'art/a.webp').reason, 'duplicate'); assert.equal(galleryAdd(list, 'javascript:x').reason, 'unsafe'); assert.equal(galleryAdd(list, '').reason, 'unsafe');
  const full = normalizeGallery(Array.from({length: GALLERY_MAX}, (_, i) => `g${i}.webp`));
  assert.equal(galleryAdd(full, 'one-more.webp').reason, 'full');
  assert.equal(JSON.stringify(list), snap);
});
test('galleryMove / galleryRemove / galleryUpdate: order and fields change, nothing else', () => {
  const list = normalizeGallery(G0);
  assert.deepEqual(galleryMove(list, 'art/c.webp', -1).map(g => g.path), ['art/a.webp', 'art/c.webp', 'art/secret.webp']);
  assert.deepEqual(galleryMove(list, 'art/a.webp', 1).map(g => g.path), ['art/secret.webp', 'art/a.webp', 'art/c.webp']);
  assert.deepEqual(galleryMove(list, 'art/a.webp', -1).map(g => g.path), list.map(g => g.path), 'the top stays put');
  assert.deepEqual(galleryMove(list, 'nope', 1).map(g => g.path), list.map(g => g.path));
  assert.deepEqual(galleryRemove(list, 'art/secret.webp').map(g => g.path), ['art/a.webp', 'art/c.webp']);
  const up = galleryUpdate(list, 'art/a.webp', {caption: 'X', visible: false, path: 'evil.webp'});
  assert.deepEqual(up[0], {path: 'evil.webp', caption: 'X', visible: false}, 'the helper trusts its caller for the path; the editor never passes one');
});

// ---------- editor markup (read from the source: the editor needs the live window) ----------
const app = fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8');
test('editor source: Gallery block with empty state, header eye, caption, per-image eye, up/down buttons, labelled Remove confirmation, kit footer untouched', () => {
  const m = app.slice(app.indexOf('galleryHtml(d) {'), app.indexOf('/** 0.20.0: suggested values'));
  assert.match(m, /No gallery images yet/); assert.match(m, /eye\('show\.gallery'/); assert.match(m, /data-gal-caption/); assert.match(m, /data-gal-visible/);
  assert.match(m, /'gallery-move'/); assert.match(m, /'gallery-remove'/); assert.match(m, /Add images…/);
  assert.match(app, /confirmDanger\(`Remove \$\{n\} from the gallery\?[^`]*`, \{title: 'Remove this image\?', yes: 'Remove image'\}\)/);
  assert.match(app, /ev\.altKey && .*|!ev\.altKey \|\| \(ev\.key !== 'ArrowUp'/);
  assert.match(app, /case 'gallery-add'[\s\S]*GALLERY_ADD_MESSAGES/);
  assert.match(app, /Save Changes/, 'the one footer is still there');
});
test('editor edits are draft edits: captions and eyes mark it unsaved (touch), add/remove set dirty; none call the API', () => {
  const from = app.indexOf('// 0.58.1: gallery captions'), m = app.slice(from, app.indexOf("for (const el of root.querySelectorAll('[data-toggle]'))", from));
  assert.match(m, /galleryUpdate\(this\.draft\.gallery[^;]*\); this\.touch\(\);/);
  assert.equal(/api\(\)\./.test(m), false);
  const act = app.slice(app.indexOf("case 'gallery-add'"), app.indexOf("case 'browse-img'"));
  assert.equal((act.match(/this\.dirty = true/g) ?? []).length, 2); assert.equal(/api\(\)\./.test(act), false);
  assert.match(app, /moveGallery\(path, by, focus\)[\s\S]*this\.touch\(\);\s+return this\.render\(\)\.then\(\(\) => this\.focusBack\(focus\)\)/);
});

// ---------- banner scene guard ----------
test('mayReadSceneArt: the GM always; a player only for a scene they can observe; missing or throwing checks skip the scene', () => {
  const scene = ok => ({testUserPermission: (u, level) => { assert.equal(level, 'OBSERVER'); return ok; }});
  assert.equal(mayReadSceneArt(scene(false), GM), true);
  assert.equal(mayReadSceneArt(scene(true), P), true); assert.equal(mayReadSceneArt(scene(false), P), false);
  assert.equal(mayReadSceneArt({}, P), false, 'no permission check: skipped'); assert.equal(mayReadSceneArt(null, P), false);
  assert.equal(mayReadSceneArt({testUserPermission() { throw new Error('x'); }}, P), false);
  assert.equal(mayReadSceneArt(scene(true), undefined), true);
  // 0.59.2: the Travel rule. A scene in the navigation bar shows its art to a player without Observer; one that is not, still does not.
  assert.equal(mayReadSceneArt({...scene(false), navigation: true}, P), true);
  assert.equal(mayReadSceneArt({...scene(false), navigation: false}, P), false);
  const main = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /!mayReadSceneArt\(scene, game\.user\)\) return ''/);
});
test('banner: a player whose client cannot observe the first related scene gets the plain header; one who can gets its art', () => {
  const v = view(base('LOC-A', {sceneUuids: ['Scene.SCENEA']}));
  const reader = observe => uuid => (mayReadSceneArt({testUserPermission: () => observe}, P) ? 'scenes/a.webp' : '');
  assert.equal(buildCardView(P, v, {resolveSceneArt: reader(false)}).banner.source, 'none');
  assert.equal(buildCardView(P, v, {resolveSceneArt: reader(true)}).banner.source, 'scene');
});
