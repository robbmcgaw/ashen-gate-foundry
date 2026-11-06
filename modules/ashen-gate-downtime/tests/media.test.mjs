import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaProblems, videoNote, mediaPlan, isVideoPath, isImagePath, extensionOf, LARGE_VIDEO_BYTES, cleanPath} from '../scripts/camp-media.mjs';
import {configProblems, normalizeConfig} from '../scripts/rules.mjs';
import {makeTable} from './fake-world.mjs';
import {createPlanStore} from '../scripts/plan.mjs';
import {CampOverlay} from '../scripts/camp-overlay.mjs';

test('extensions: video webm/mp4, image types, query strings and case are handled', () => {
  assert.equal(extensionOf('a/b/Camp.WEBM?v=2#t'), 'webm');
  assert.ok(isVideoPath('x.mp4') && isVideoPath('x.webm') && !isVideoPath('x.webp') && !isVideoPath('video'));
  assert.ok(isImagePath('x.webp') && isImagePath('x.JPG') && !isImagePath('x.mp4'));
});

test('validation: extensions, length, markup characters; empty means none', () => {
  assert.deepEqual(mediaProblems('', ''), []);
  assert.deepEqual(mediaProblems('worlds/t/camp.webm', 'worlds/t/poster.webp'), []);
  assert.deepEqual(mediaProblems('worlds/t/camp.jpg', ''), []);
  assert.match(mediaProblems('worlds/t/camp.mov', '')[0], /image .* or a video/);
  assert.match(mediaProblems('worlds/t/camp', '')[0], /image .* or a video/);
  assert.match(mediaProblems(`${'a'.repeat(300)}.webm`, '')[0], /longer than 300/);
  assert.match(mediaProblems('worlds/<b>.webm', '')[0], /not allowed/);
  assert.match(mediaProblems('a"b.webm', '')[0], /not allowed/);
  assert.match(mediaProblems('x.webm', 'poster.webm')[0], /not a video/);
  assert.match(mediaProblems('x.webm', 'poster')[0], /Poster picture/);
  assert.match(mediaProblems('x.webm', 'p<.webp')[0], /not allowed/);
  assert.match(mediaProblems(5, '')[0], /longer|path/);
  assert.equal(cleanPath('ok/path.webm'), true);
  assert.equal(cleanPath('bad>.webm'), false);
});

test('config: poster and video go through GM Setup validation; old worlds read the defaults and never throw', () => {
  const cfg = normalizeConfig({});
  assert.equal(cfg.camp.poster, '');
  assert.deepEqual(configProblems({...cfg, camp: {...cfg.camp, image: 'a.webm', poster: 'p.webp'}}), []);
  assert.match(configProblems({...cfg, camp: {...cfg.camp, image: 'a.avi'}})[0], /video/);
  assert.match(configProblems({...cfg, camp: {...cfg.camp, poster: 'p.mp4'}})[0], /not a video/);
  const odd = normalizeConfig({camp: {image: 'x"y.webm', poster: 5}});
  assert.equal(odd.camp.image, ''); assert.equal(odd.camp.poster, '');
  assert.equal(normalizeConfig({camp: {image: 'ok.webm', poster: 'p.webp'}}).camp.image, 'ok.webm');
});

test('the Setup note: size shown when known, a warning above the large mark, always a note when the size is unknown, never a block', () => {
  assert.equal(videoNote({image: 'a.webp', bytes: 9e9}), null);
  const big = videoNote({image: 'a.webm', bytes: 500 * 1024 * 1024});
  assert.equal(big.tone, 'warn');
  assert.match(big.text, /500 MB/); assert.match(big.text, /loads slowly for every player/); assert.match(big.text, /few MB to tens of MB/); assert.match(big.text, /still be used/);
  assert.equal(videoNote({image: 'a.mp4', bytes: 5 * 1024 * 1024}).tone, 'info');
  assert.equal(videoNote({image: 'a.mp4', bytes: LARGE_VIDEO_BYTES}).tone, 'info', 'exactly at the mark is not large');
  const unknown = videoNote({image: 'a.mp4', bytes: null});
  assert.match(unknown.text, /could not be read/); assert.match(unknown.text, /never blocked/);
  assert.deepEqual(configProblems({...normalizeConfig({}), camp: {...normalizeConfig({}).camp, image: 'huge-500mb.webm'}}), [], 'a large file is not a validation problem');
});

test('media plan: image, video with poster, reduced motion with and without a poster, and failures', () => {
  assert.equal(mediaPlan({image: ''}).kind, 'none');
  assert.deepEqual(mediaPlan({image: 'a.webp'}), {kind: 'image', src: 'a.webp', poster: '', still: false, note: ''});
  assert.deepEqual(mediaPlan({image: 'a.webm', poster: 'p.webp'}), {kind: 'video', src: 'a.webm', poster: 'p.webp', still: false, note: ''});
  const rm = mediaPlan({image: 'a.webm', poster: 'p.webp', reducedMotion: true});
  assert.deepEqual([rm.kind, rm.src, rm.still], ['image', 'p.webp', true], 'reduced motion shows the poster instead of playing');
  const rm2 = mediaPlan({image: 'a.webm', reducedMotion: true});
  assert.deepEqual([rm2.kind, rm2.still], ['video', true], 'no poster: the video is shown paused on its first frame');
  const failed = mediaPlan({image: 'a.webm', poster: 'p.webp', failed: {media: true}});
  assert.deepEqual([failed.kind, failed.src], ['image', 'p.webp']); assert.match(failed.note, /video could not be played/);
  const none = mediaPlan({image: 'a.webm', poster: 'p.webp', failed: {media: true, poster: true}});
  assert.equal(none.kind, 'none'); assert.match(none.note, /places are listed/);
  assert.equal(mediaPlan({image: 'a.webp', failed: {media: true}}).kind, 'none');
  assert.equal(mediaPlan({image: 'a.webm', poster: 'bad>.webp'}).poster, '');
});

// ---------- the overlay's one video element ----------
class Fake {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.attrs = {}; this.style = {}; this.listeners = {}; this.children = []; this.plays = 0; this.pauses = 0; this.loads = 0; this.removed = false; }
  setAttribute(k, v) { this.attrs[k] = v; } removeAttribute(k) { delete this.attrs[k]; if (k === 'src') this.src = undefined; }
  addEventListener(k, fn) { (this.listeners[k] ??= []).push(fn); } removeEventListener() {}
  fire(k) { for (const fn of this.listeners[k] ?? []) fn(); }
  play() { this.plays += 1; return Promise.resolve(); } pause() { this.pauses += 1; } load() { this.loads += 1; }
  remove() { this.removed = true; } replaceChildren(...c) { this.children = c; }
}
function stage(client, cfg, {reduced = false, hidden = false} = {}) {
  const made = [];
  const doc = {hidden, createElement: tag => { const e = new Fake(tag); made.push(e); return e; }, addEventListener() {}, removeEventListener() {}};
  const win = {matchMedia: () => ({matches: reduced, addEventListener() {}, removeEventListener() {}}), getComputedStyle: () => ({})};
  const o = new CampOverlay({service: client.service, plan: createPlanStore(), env: {document: doc, window: win, game: {user: client.user}, ui: {notifications: {info() {}, warn() {}, error() {}}}}});
  o.picEl = new Fake('div'); o.layout = () => {}; o.render = () => {};
  return {o, made, doc, videos: () => made.filter(e => e.tagName === 'VIDEO')};
}
async function withCamp(camp) {
  const t = makeTable();
  await t.gm.service.saveConfig({camp});
  return t;
}

test('a hidden camp has no video: nothing is created or downloaded until the camp is open', async () => {
  const t = await withCamp({image: 'worlds/t/camp.webm'});
  const s = stage(t.p1);
  s.o.picEl = null; // the camp layer does not exist while hidden
  s.o.syncPicture();
  assert.equal(s.made.length, 0);
  assert.equal(s.o.img, null);
});

test('the video is muted, looped, inline, without controls, metadata-only, with the poster, and plays once the camp is on screen', async () => {
  const t = await withCamp({image: 'worlds/t/camp.webm', poster: 'worlds/t/poster.webp'});
  const s = stage(t.p1);
  s.o.root = {};
  s.o.syncPicture();
  const [v] = s.videos();
  assert.equal(s.videos().length, 1);
  assert.equal(v.muted, true); assert.equal(v.loop, true); assert.equal(v.playsInline, true); assert.equal(v.controls, false);
  assert.equal(v.preload, 'metadata'); assert.equal(v.poster, 'worlds/t/poster.webp'); assert.equal(v.src, 'worlds/t/camp.webm');
  assert.equal(v.attrs['aria-hidden'], 'true');
  assert.equal(v.plays, 1);
  s.o.syncPicture(); s.o.syncPicture();
  assert.equal(s.videos().length, 1, 'only one video element however often it is redrawn');
  assert.equal(v.plays, 1, 'redraws do not restart it');
  v.videoWidth = 1280; v.videoHeight = 720; v.fire('loadedmetadata');
  assert.deepEqual(s.o.natural, {width: 1280, height: 720}, 'cover fit uses the video size, like an image');
});

test('hiding the camp pauses the video and lets go of the file', async () => {
  const t = await withCamp({image: 'worlds/t/camp.webm'});
  const s = stage(t.p1);
  s.o.root = new Fake('div'); s.o.uiEl = new Fake('div'); s.o.observers = [];
  s.o.syncPicture();
  const [v] = s.videos();
  s.o.hide({restoreFocus: false});
  assert.ok(v.pauses >= 1); assert.equal(v.src, undefined); assert.ok(v.loads >= 1); assert.equal(v.removed, true);
  assert.equal(s.o.img, null);
});

test('a page that is not visible does not start the video', async () => {
  const t = await withCamp({image: 'worlds/t/camp.webm'});
  const s = stage(t.p1, undefined, {hidden: true});
  s.o.root = {};
  s.o.syncPicture();
  assert.equal(s.videos()[0].plays, 0);
  s.doc.hidden = false; s.o.playVideo();
  assert.equal(s.videos()[0].plays, 1);
});

test('reduced motion: the poster is shown instead of playing; with no poster the video stays paused', async () => {
  const t = await withCamp({image: 'worlds/t/camp.webm', poster: 'worlds/t/poster.webp'});
  const s = stage(t.p1, undefined, {reduced: true});
  s.o.root = {};
  s.o.syncPicture();
  assert.equal(s.videos().length, 0, 'no video element at all');
  const img = s.made.find(e => e.tagName === 'IMG');
  assert.equal(img.src, 'worlds/t/poster.webp');
  const t2 = await withCamp({image: 'worlds/t/camp.webm'});
  const s2 = stage(t2.p1, undefined, {reduced: true});
  s2.o.root = {};
  s2.o.syncPicture();
  assert.equal(s2.videos().length, 1);
  assert.equal(s2.videos()[0].plays, 0, 'never plays');
});

test('a video that cannot be played falls back to the poster, then to the list with a plain message', async () => {
  const t = await withCamp({image: 'worlds/t/camp.webm', poster: 'worlds/t/poster.webp'});
  const s = stage(t.p1);
  s.o.root = {};
  s.o.syncPicture();
  s.videos()[0].fire('error');
  s.o.syncPicture();
  assert.equal(s.videos()[0].removed, true);
  const img = s.made.find(e => e.tagName === 'IMG');
  assert.equal(img.src, 'worlds/t/poster.webp');
  assert.match(s.o.context().ui.pictureNote, /video could not be played/);
  img.fire('error');
  s.o.syncPicture();
  const ctx = s.o.context();
  assert.equal(ctx.ui.hasPicture, false);
  assert.equal(ctx.ui.mode, 'list');
});

test('an image still works as before and a new file gets a fresh try after a failure', async () => {
  const t = await withCamp({image: 'worlds/t/camp.webp'});
  const s = stage(t.p1);
  s.o.root = {};
  s.o.syncPicture();
  const img = s.made.find(e => e.tagName === 'IMG');
  assert.equal(img.src, 'worlds/t/camp.webp'); assert.equal(s.videos().length, 0);
  img.fire('error');
  s.o.syncPicture();
  assert.equal(s.o.context().ui.hasPicture, false);
  await t.gm.service.saveConfig({camp: {image: 'worlds/t/other.webp'}});
  assert.equal(s.o.context().ui.hasPicture, true);
});

// ---- GM Setup render with a chosen video (the saved camp background) ----
const {StrictApplicationV2} = await import('./strict-appv2.mjs');
globalThis.foundry = {applications: {api: {ApplicationV2: StrictApplicationV2}}};
const {DowntimeApp} = await import('../scripts/app.mjs');
const {presented} = await import('./fake-world.mjs');

async function setupHtml(image, extra = {}) {
  const t = await presented(makeTable());
  const app = new DowntimeApp({}, {service: t.gm.service, env: {game: {user: t.gm.user}, ui: {notifications: {info() {}, warn() {}, error() {}}}, fetch: async () => ({ok: false}), ...extra}, access: {get: () => true, set: async () => {}}});
  app.tab = 'setup'; app.subtab = 'camp';
  return {app, t, image};
}

test('GM Setup > Camp with an .mp4 saved as the background draws, with the video note and no error', async () => {
  for (const file of ['worlds/t/camp.mp4', 'worlds/t/camp.m4v', 'worlds/t/camp.ogv', 'worlds/t/camp.webm']) {
    const {app} = await setupHtml(file);
    await app._renderHTML(); // opens the draft
    app.setupDraft.camp.image = file;
    const html = await app._renderHTML();
    assert.doesNotMatch(html, /could not be drawn|reading 'has'/, file);
    assert.ok(app.videoBytes instanceof Map);
    assert.match(app.context().mediaNote.text, /video/);
    assert.equal(mediaProblems(file, '').length, 0);
  }
});

test('GM Setup > Camp with an image, nothing, or garbage stored never throws and gives no video note', async () => {
  for (const bad of ['worlds/t/camp.webp', '', undefined, null, 5, {}, ['a.mp4']]) {
    const {app} = await setupHtml(bad);
    await app._renderHTML();
    app.setupDraft.camp.image = bad;
    const html = await app._renderHTML();
    assert.doesNotMatch(html, /could not be drawn/, String(bad));
    assert.equal(app.context().mediaNote, null, String(bad));
  }
});

test('a failing note is skipped and the window still draws', async () => {
  const {app} = await setupHtml('x.mp4');
  await app._renderHTML();
  app.setupDraft.camp.image = 'x.mp4';
  app.videoBytes = undefined; // the exact old failure
  const html = await app._renderHTML();
  assert.doesNotMatch(html, /could not be drawn/);
  assert.equal(app.context().mediaNote, null);
});

test('the camp overlay renders m4v/ogv/mp4 as a muted looping video and an image as an image', async () => {
  for (const file of ['a.mp4', 'a.m4v', 'a.ogv']) assert.equal(mediaPlan({image: file}).kind, 'video', file);
  assert.equal(mediaPlan({image: 'a.webp'}).kind, 'image');
  assert.equal(mediaPlan({image: 'a.mp4', reducedMotion: true}).still, true);
});
