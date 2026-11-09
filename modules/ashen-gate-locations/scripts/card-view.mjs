/**
 * 0.57.0: the location card's data and geometry. Pure: no Foundry, no DOM, so it is tested without a browser.
 *
 * buildCardView(viewer, loc, options) is the ONLY thing that decides what the card shows. A player passes the player view the Codex already gives
 * them (readViews / getLocation); the function copies a fixed list of fields out of it and nothing else, so hidden-field text, GM notes, beasts, linked
 * scenes and an unrevealed gallery cannot reach the card even if a stray key were present. The GM passes the full record: the card then shows what the
 * players would see, and the "GM view" switch adds the GM-only parts, each marked GM.
 *
 * Banner order: the place's own image (the Content tab's Image, when its player toggle is on), else the art of the first related scene (a scene uuid
 * the Publish step copied into the player view, only while the Image toggle is on), else a plain header. The scene's art is read on the viewer's own
 * client through `options.resolveSceneArt(uuid)`, which must never throw; a scene the client cannot resolve gives the plain header.
 */
import {travelLabel} from './travel.mjs';
import {normalizeLocation, playerView, safePath, GALLERY_MAX, threatLabel, line, text, DEFAULT_UNIDENTIFIED_LABEL, esc} from './model.mjs';

/** Client setting: what double-clicking a pin opens. */
export const PIN_OPENS_SETTING = 'pinOpens';
export const PIN_OPENS = Object.freeze({card: 'The location card', codex: 'The Codex'});
export const PIN_OPENS_DEFAULT = 'card';
/** Anything but 'codex' is the card (a missing, empty or unknown stored value reads as the default). */
export const pinOpensMode = value => (value === 'codex' ? 'codex' : PIN_OPENS_DEFAULT);

const paragraphs = value => String(value ?? '').split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
const NO_BANNER = Object.freeze({source: 'none', src: '', alt: '', gm: false});
const STATE_NAMES = {hidden: 'Hidden', unidentified: 'Unidentified', revealed: 'Revealed'};

/** Banner for the card: own image, else the art of the first scene in `sceneUuids` this client may read, else none. Never throws. */
function bannerFor({img, sceneUuid, sceneUuids, name, resolveSceneArt}) {
  const own = safePath(img);
  if (own) return {source: 'image', src: own, alt: `Image of ${name}`, gm: false};
  const tries = [...new Set([sceneUuid, ...(Array.isArray(sceneUuids) ? sceneUuids : [])].filter(u => typeof u === 'string' && u))];
  if (typeof resolveSceneArt === 'function') for (const uuid of tries) {
    let src = '';
    try { src = String(resolveSceneArt(uuid) ?? ''); } catch { src = ''; }
    src = safePath(src);
    if (src) return {source: 'scene', src, alt: `Scene image of ${name}`, gm: false};
  }
  return {...NO_BANNER};
}

/**
 * 0.58.1: the gallery of a player view: [{src, caption, gm: false}]. Only objects with a safe path and not marked hidden are read (a stray string or an
 * entry with visible:false is dropped), so a GM-only image cannot reach the card even if it were in the data. Never throws.
 */
export function galleryItems(list, {includeHidden = false} = {}) {
  const out = [], seen = new Set();
  for (const g of Array.isArray(list) ? list : []) {
    if (!g || typeof g !== 'object' || (g.visible === false && !includeHidden)) continue;
    const src = safePath(g.path);
    if (!src || seen.has(src)) continue;
    seen.add(src);
    out.push({src, caption: line(g.caption, 200), gm: false});
    if (out.length >= GALLERY_MAX) break;
  }
  return out;
}

/**
 * 0.58.1: may this viewer's client use a scene's art for the banner? The GM always. A player only for a scene their own client can observe (Foundry's
 * document permission check); a scene without that check, or one that throws, is skipped (the card then shows the plain header). Never throws.
 */
export function mayReadSceneArt(scene, user) {
  if (!scene) return false;
  if (user?.isGM === true) return true;
  // 0.59.2: the same rule as Travel (sceneViewable): a scene in the navigation bar is one players can already see and travel to.
  if (scene.navigation === true) return true;
  try { return typeof scene.testUserPermission === 'function' && scene.testUserPermission(user, 'OBSERVER') === true; } catch { return false; }
}

/** The player-visible card from a player view (or a GM's playerView of a record). Reads a fixed list of fields; null when there is nothing to show. */
function fromPlayerView(v, options) {
  if (!v || typeof v !== 'object') return null;
  const ref = line(v.key, 40);
  if (v.state === 'unidentified') {
    const name = line(v.name, 80) || line(options.label, 80) || DEFAULT_UNIDENTIFIED_LABEL;
    return {ref, state: 'unidentified', kicker: 'Unidentified', name, teaser: text(v.teaser, 2000), chips: [], paragraphs: [], empty: false, banner: {...NO_BANNER}, gallery: []};
  }
  if (v.state !== 'revealed') return null;
  const name = line(v.name, 200) || 'Place';
  const chips = [];
  if (v.region) chips.push({label: 'Region', value: line(v.region), gm: false});
  if (v.type) chips.push({label: 'Type', value: line(v.type), gm: false});
  if (v.threat) chips.push({label: 'Threat', value: threatLabel(v.threat), gm: false});
  const body = paragraphs(v.description);
  // The image toggle was applied at Publish: an `img` or `bannerSceneUuid` is only ever in a view whose Image toggle is on.
  // 0.59.2: when the banner scene is one this player cannot read, the scenes they may travel to are tried next (only while the Image toggle allowed a scene banner).
  const sceneBanner = !v.img && v.bannerSceneUuid;
  const banner = bannerFor({img: v.img, sceneUuid: sceneBanner ? line(v.bannerSceneUuid, 300) : '', sceneUuids: sceneBanner && Array.isArray(v.travelScenes) ? v.travelScenes.map(u => line(u, 300)) : [], name, resolveSceneArt: options.resolveSceneArt});
  return {ref, state: 'revealed', kicker: v.type ? line(v.type) : 'Place', name, teaser: '', chips, paragraphs: body, empty: !body.length && !chips.length, banner, gallery: galleryItems(v.gallery)};
}

/**
 * The card for one viewer. viewer: {isGM}. loc: a player view (non-GM) or a GM location record (GM). options:
 * {gmView (GM only: add the GM-only parts), canOpenCodex (show Open in Codex), label (the world's unidentified label), resolveSceneArt(uuid) => src}.
 * Returns null when this viewer gets no card (a hidden place, nothing to read). Plain data only.
 */
export function buildCardView(viewer, loc, options = {}) {
  const isGM = viewer?.isGM === true;
  const codex = options.canOpenCodex === true;
  // 0.59.0: how many scenes this user may travel to from here (travelScenes decides: a player only for a Revealed place with travel scenes).
  const travel = Math.max(0, Math.floor(Number(options.travel) || 0));
  if (!isGM) {
    const base = fromPlayerView(loc, options);
    return base ? {...base, codex, travel, gm: null} : null;
  }
  const rec = normalizeLocation(loc);
  if (!rec.id) return null;
  const pv = playerView(rec, [], {label: options.label ?? ''});
  const base = fromPlayerView(pv, options);
  const gmView = options.gmView === true;
  const seen = f => pv?.state === 'revealed' && !!pv[f];            // does a player get this field?
  const view = base ? {...base} : {ref: rec.pinKey, state: 'hidden', kicker: 'Hidden', name: rec.name, teaser: '', chips: [], paragraphs: [], empty: false, banner: {...NO_BANNER}, gallery: []};
  view.ref = rec.pinKey;
  view.codex = codex;
  view.travel = travel;
  const note = rec.archived ? 'Archived. Players do not see this place.' : rec.state === 'hidden' ? 'Players do not see this place.' : '';
  view.gm = {on: gmView, stateLabel: rec.archived ? 'Archived' : STATE_NAMES[rec.state] ?? '', note: gmView ? '' : note, descGm: false, beasts: [], hiddenNotes: [], bannerGm: false, galleryNote: ''};
  if (!gmView) return view;
  // GM view: the real name and every authored field, each one the players do not get marked GM.
  view.name = rec.name;
  view.kicker = rec.type || 'Place';
  view.teaser = '';
  view.chips = [['Region', 'region', rec.region], ['Type', 'type', rec.type], ['Threat', 'threat', rec.threat ? threatLabel(rec.threat) : '']]
    .filter(([, , value]) => value).map(([label, f, value]) => ({label, value: line(value), gm: !seen(f)}));
  view.paragraphs = paragraphs(rec.description);
  view.gm.descGm = view.paragraphs.length > 0 && !seen('description');
  view.empty = !view.paragraphs.length && !view.chips.length;
  view.banner = bannerFor({img: rec.img, sceneUuid: (rec.sceneUuids ?? [])[0], name: rec.name, resolveSceneArt: options.resolveSceneArt});
  view.gm.bannerGm = view.banner.source !== 'none' && !(pv?.state === 'revealed' && (pv.img || pv.bannerSceneUuid));
  // 0.58.1: the GM view lists every gallery image; the ones players do not get (hidden entry, eye off, not published yet) are marked GM.
  {
    const seenByPlayers = new Set(view.gallery.map(g => g.src));
    view.gallery = galleryItems(rec.gallery, {includeHidden: true}).map(g => ({...g, gm: !seenByPlayers.has(g.src)}));
    if (!view.gallery.length) view.gm.galleryNote = 'No gallery images yet.';
    else if (!rec.show?.gallery) view.gm.galleryNote = 'Players do not see the gallery (its eye is off).';
  }
  view.gm.beasts = (rec.beasts ?? []).map(b => line(b.label || b.sourceId, 80)).filter(Boolean);
  const hiddenNotes = [];
  for (const n of rec.notes ?? []) if (!(rec.sections?.notes && n.visible)) hiddenNotes.push({title: line(n.title, 80), text: text(n.text, 600)});
  for (const d of rec.details ?? []) if (!d.visible) hiddenNotes.push({title: line(d.title, 80), text: text(d.text, 600)});
  view.gm.hiddenNotes = hiddenNotes.filter(n => n.title || n.text);
  return view;
}

/* ---------------------------------------------------------------------------------------------------------------- markup */
const ICON_CLOSE = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>';
const ICON_BOOK = '<i class="fa-solid fa-book-open" aria-hidden="true"></i>';
const ICON_MAP = '<i class="fa-solid fa-map" aria-hidden="true"></i>';

/** The card's inner HTML for a view from buildCardView (everything escaped). */
export function cardHtml(view) {
  if (!view) return '';
  const gm = view.gm;
  const b = view.banner ?? NO_BANNER;
  const banner = b.src
    ? `<div class="agl-card__banner"><img src="${esc(b.src)}" alt="${esc(b.alt)}" decoding="async" draggable="false">${b.source === 'scene' ? '<span class="agl-card__tag">Scene image</span>' : ''}${gm?.bannerGm ? '<span class="agl-card__tag agl-card__tag--gm">GM</span>' : ''}</div>`
    : '<div class="agl-card__banner agl-card__banner--none" aria-hidden="true"></div>';
  const chips = view.chips.length
    ? `<ul class="agl-card__chips" aria-label="Details">${view.chips.map(c => `<li class="agl-card__chip${c.gm ? ' agl-card__chip--gm' : ''}"><b>${esc(c.label)}</b> ${esc(c.value)}${c.gm ? ' <span class="agl-card__gm">GM</span>' : ''}</li>`).join('')}</ul>`
    : '';
  const desc = view.paragraphs.length
    ? `<div class="agl-card__desc">${view.paragraphs.map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</div>${gm?.descGm ? '<p class="agl-card__empty"><span class="agl-card__gm">GM</span> Players do not see the description.</p>' : ''}`
    : view.teaser ? `<div class="agl-card__desc"><p>${esc(view.teaser)}</p></div>`
    : view.state === 'revealed' && view.empty ? '<p class="agl-card__empty">Nothing more is known about this place yet.</p>' : '';
  const items = Array.isArray(view.gallery) ? view.gallery : [];
  const gallery = items.length
    ? `<div class="agl-card__gallery"><p class="agl-card__label">Gallery</p><ul class="agl-card__thumbs" aria-label="Gallery, ${items.length} ${items.length === 1 ? 'image' : 'images'}">${items.map((g, i) =>
      `<li><button type="button" class="agl-card__thumb${g.gm ? ' agl-card__thumb--gm' : ''}" data-act="photo" data-i="${i}" aria-label="${esc(`View image ${i + 1} of ${items.length}${g.caption ? `: ${g.caption}` : ''}${g.gm ? ' (GM only)' : ''}`)}"><img src="${esc(g.src)}" alt="" loading="lazy" decoding="async" draggable="false">${g.gm ? '<span class="agl-card__tag agl-card__tag--gm">GM</span>' : ''}</button></li>`).join('')}</ul>${gm?.galleryNote ? `<p class="agl-card__empty"><span class="agl-card__gm">GM</span> ${esc(gm.galleryNote)}</p>` : ''}</div>`
    : gm?.on && gm.galleryNote ? `<div class="agl-card__gallery"><p class="agl-card__label">Gallery</p><p class="agl-card__empty">${esc(gm.galleryNote)}</p></div>` : '';
  const gmBlocks = gm?.on
    ? [gm.beasts.length ? `<div class="agl-card__gmbox"><strong>Beasts <span class="agl-card__gm">GM</span></strong>${esc(gm.beasts.join(', '))}</div>` : '',
      ...gm.hiddenNotes.map(n => `<div class="agl-card__gmbox"><strong>${esc(n.title || 'Note')} <span class="agl-card__gm">GM</span></strong>${esc(n.text)}</div>`)].join('')
    : '';
  const gmRow = gm
    ? `<div class="agl-card__gmrow"><span>${gm.on ? `State: ${esc(gm.stateLabel)}. GM-only parts are marked GM.` : gm.note ? esc(gm.note) : 'Showing what players see.'}</span><button type="button" class="ag-btn ag-btn--sm agl-card__toggle" data-act="gmview" aria-pressed="${gm.on ? 'true' : 'false'}">GM view</button></div>`
    : '';
  const travel = view.travel > 0 ? `<button type="button" class="ag-btn" data-act="travel" data-tooltip="${view.travel > 1 ? 'Choose a linked scene to view. Only you move.' : 'Views the linked scene. Only you move.'}">${ICON_MAP} ${esc(travelLabel(view.travel))}</button>` : '';
  const open = `${travel}${view.codex ? `<button type="button" class="ag-btn ag-btn--primary" data-act="codex">${ICON_BOOK} Open in Codex…</button>` : ''}`;
  return `<div class="agl-card__scroll">
      <div class="agl-card__top">${banner}<button type="button" class="agl-card__close" data-act="close" aria-label="Close card" data-tooltip="Close">${ICON_CLOSE}</button></div>
      <div class="agl-card__body">
        <p class="agl-card__kicker">${esc(view.kicker)}</p>
        <h2 class="agl-card__title">${esc(view.name)}</h2>
        ${chips}${chips || desc ? '<hr class="agl-card__rule">' : ''}${desc}${gallery}${gmBlocks}
      </div>
    </div>${gmRow}${open ? `<div class="agl-card__foot">${open}</div>` : ''}`;
}

/* -------------------------------------------------------------------------------------------------------------- geometry */
const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const areaOf = f => Math.max(0, f.r - f.l) * Math.max(0, f.b - f.t);

/** Parts of Foundry's interface the card keeps clear of (copied from the Downtime camp layer, which keeps its own copy: modules share no code). */
export const AVOID_SELECTORS = Object.freeze(['.agm-dock', '#scene-controls', '#scene-navigation', '#hotbar', '#players', '#sidebar', '[data-ag-camp-avoid]']);

/**
 * The free area: the viewport minus the rectangles the interface covers (copied from Downtime's camp-geometry safeArea). rects: [{left, top, right, bottom}].
 * Each rectangle cuts the free area from the side that gives up the least; a cut that would leave less than minShare of the width or height is skipped.
 * Returns {l, t, r, b}.
 */
export function safeArea(viewport, rects = [], {margin = 0, minShare = 0.3} = {}) {
  const W = num(viewport?.width, 0), H = num(viewport?.height, 0);
  let free = {l: 0, t: 0, r: W, b: H};
  const list = (Array.isArray(rects) ? rects : []).map(r => ({left: num(r?.left, NaN), top: num(r?.top, NaN), right: num(r?.right, NaN), bottom: num(r?.bottom, NaN)}))
    .filter(r => [r.left, r.top, r.right, r.bottom].every(Number.isFinite) && r.right - r.left > 1 && r.bottom - r.top > 1)
    .sort((a, b) => (b.right - b.left) * (b.bottom - b.top) - (a.right - a.left) * (a.bottom - a.top));
  for (const r of list) {
    if (!(r.left < free.r && r.right > free.l && r.top < free.b && r.bottom > free.t)) continue;
    const options = [
      {...free, l: Math.max(free.l, r.right + margin)},
      {...free, r: Math.min(free.r, r.left - margin)},
      {...free, t: Math.max(free.t, r.bottom + margin)},
      {...free, b: Math.min(free.b, r.top - margin)}
    ].filter(o => o.r - o.l >= W * minShare && o.b - o.t >= H * minShare);
    if (!options.length) continue;
    let best = options[0];
    for (const o of options) if (areaOf(o) > areaOf(best)) best = o;
    free = best;
  }
  return free;
}

export const CARD_WIDTH = 300, CARD_GAP = 14, CARD_MARGIN = 8;
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Where the card goes. pin: {l, t, r, b} (the pin's box in the same coordinates as `area`), size: {w, h} of the card, area: the safe area.
 * Tries right of the pin, then left, below and above; the first that fits whole inside the area (minus the margin) wins, otherwise the right side;
 * the result is always clamped into the area. Returns {x, y, side}.
 */
export function placeCard({pin, size, area, gap = CARD_GAP, margin = CARD_MARGIN}) {
  const w = size.w, h = size.h, cx = (pin.l + pin.r) / 2, cy = (pin.t + pin.b) / 2;
  const cands = [
    {x: pin.r + gap, y: cy - h / 2, side: 'right'}, {x: pin.l - gap - w, y: cy - h / 2, side: 'left'},
    {x: cx - w / 2, y: pin.b + gap, side: 'below'}, {x: cx - w / 2, y: pin.t - gap - h, side: 'above'}];
  const fits = c => c.x >= area.l + margin - 0.5 && c.y >= area.t + margin - 0.5 && c.x + w <= area.r - margin + 0.5 && c.y + h <= area.b - margin + 0.5;
  const pick = cands.find(fits) ?? cands[0];
  return {x: clamp(pick.x, area.l + margin, area.r - margin - w), y: clamp(pick.y, area.t + margin, area.b - margin - h), side: pick.side};
}

/** The card's width and the tallest it may be inside the area (it scrolls inside that height). */
export function cardSize(area, {width = CARD_WIDTH, margin = CARD_MARGIN} = {}) {
  return {w: Math.min(width, Math.max(160, area.r - area.l - 2 * margin)), maxH: Math.max(160, area.b - area.t - 2 * margin)};
}

/** True while any part of the pin is inside the board (box {l, t, r, b} against {width, height}); the card closes when this turns false. */
export const pinOnScreen = (pin, board) => !(pin.r < 0 || pin.l > board.width || pin.b < 0 || pin.t > board.height);
/** Is the point inside the pin's box? (A press on the open pin is not "click elsewhere".) */
export const pointInBox = (x, y, box, slop = 0) => x >= box.l - slop && x <= box.r + slop && y >= box.t - slop && y <= box.b + slop;

/**
 * The pin's box on screen. note: {document: {x, y, iconSize?}, controlIcon?: {width, height}}, transform: the stage's worldTransform {a, b, c, d, tx, ty},
 * origin: the canvas element's {left, top} on the page. The note's x/y is the centre of its icon.
 */
export function pinBox(note, transform, origin = {left: 0, top: 0}) {
  const x = num(note?.document?.x, 0), y = num(note?.document?.y, 0);
  const a = num(transform?.a, 1), b = num(transform?.b, 0), c = num(transform?.c, 0), d = num(transform?.d, 1);
  const sx = Math.hypot(a, b) || 1, sy = Math.hypot(c, d) || 1;
  const cx = a * x + c * y + num(transform?.tx, 0) + num(origin.left, 0), cy = b * x + d * y + num(transform?.ty, 0) + num(origin.top, 0);
  const w = Math.max(8, (num(note?.controlIcon?.width, 0) || num(note?.document?.iconSize, 40)) * sx);
  const h = Math.max(8, (num(note?.controlIcon?.height, 0) || num(note?.document?.iconSize, 40)) * sy);
  return {l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2};
}

/**
 * Which way a close was asked for and whether focus goes back to the board. Click elsewhere leaves focus where the user clicked; the pin leaving the
 * screen is not a user action either, so it leaves focus alone. Escape, the close button and double-clicking the pin again return it to the board.
 */
export const CLOSE_REASONS = Object.freeze({escape: true, button: true, again: true, outside: false, offscreen: false, replaced: false, gone: false});
export const closeReturnsFocus = reason => CLOSE_REASONS[reason] === true;
