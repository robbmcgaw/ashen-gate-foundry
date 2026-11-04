/**
 * The place editor's rules (0.4.1): a draft copy of `config.camp.places` that the GM drags, nudges or types into, and the patch that saves it.
 * Pure: no Foundry globals, no DOM. The data shape is the one camp-places.mjs defines and validates ({x, y, label?, icon?} per activity id, x and y
 * percent of the picture, 0 to 100); nothing here adds a field. Every function returns a new draft and never changes the one it is given.
 *
 * Rules: a coordinate is always a finite number from 0 to 100 and is rounded to one decimal, so a dragged or nudged place can never leave the
 * picture and nothing odd reaches the saved data. Typed numbers outside 0 to 100 (or not numbers) are refused with a sentence, not clamped silently.
 * Places already stored for activities that are not on offer now are kept as they are. While no offered activity has a stored place the camp shows
 * the seed layout, so the draft starts from those seed positions: saving then stores what the GM was looking at, not a single place.
 */
import {placesProblems, normalizePlaces, seedLayout} from './camp-places.mjs';

export const STEP = 1;
export const BIG_STEP = 5;
export const AXES = Object.freeze(['x', 'y']);

const finite = v => typeof v === 'number' && Number.isFinite(v);
const round1 = v => Math.round(v * 10) / 10;
/** A percent kept inside the picture: 0 to 100, one decimal. A non-number gives null. */
export const clampPct = v => (finite(v) ? round1(Math.min(100, Math.max(0, v))) : null);
const copy = draft => Object.fromEntries(Object.entries(draft ?? {}).map(([k, p]) => [k, {...p}]));

/** The draft the editor starts from. offered: [{id}] (the activities on offer); stored: config.camp.places. */
export function startDraft(offered, stored) {
  const draft = copy(normalizePlaces(stored));
  const list = Array.isArray(offered) ? offered : [];
  if (list.length && !list.some(a => draft[a.id])) {
    const seeds = seedLayout(list.length);
    list.forEach((a, i) => { draft[a.id] = {x: seeds[i].x, y: seeds[i].y}; });
  }
  return draft;
}

const stable = draft => JSON.stringify(Object.keys(draft ?? {}).sort().map(k => [k, draft[k].x, draft[k].y, draft[k].label ?? null, draft[k].icon ?? null]));
/** Does the draft differ from where it started? */
export const isDirty = (base, draft) => stable(base) !== stable(draft);

/** A pointer position (px, relative to the camp layer) as percent of the picture, or null while the picture's size is unknown. geo: coverLayout result. */
export function pointToPercent(point, geo) {
  if (!point || !finite(point.x) || !finite(point.y) || !geo || !(geo.iw > 0) || !(geo.ih > 0) || !finite(geo.ox) || !finite(geo.oy)) return null;
  return {x: clampPct((point.x - geo.ox) / geo.iw * 100), y: clampPct((point.y - geo.oy) / geo.ih * 100)};
}

/** Puts one place at x, y (clamped). A place that is not in the draft is added. Unknown ids that fail the id rule are refused by placesProblems on save. */
export function movePlace(draft, id, at) {
  const x = clampPct(at?.x), y = clampPct(at?.y);
  if (x === null || y === null) return draft;
  const next = copy(draft);
  next[id] = {...next[id], x, y};
  return next;
}

/** One arrow-key step. Shift (big) moves 5 points, otherwise 1. Other keys change nothing. */
export function nudgePlace(draft, id, key, big = false) {
  const p = draft?.[id];
  const n = big ? BIG_STEP : STEP;
  const d = {ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n]}[key];
  if (!p || !d) return draft;
  return movePlace(draft, id, {x: p.x + d[0], y: p.y + d[1]});
}

/** The numeric fallback: one typed coordinate. Returns {ok: true, draft} or {ok: false, error}. */
export function setCoordinate(draft, id, axis, text) {
  if (!AXES.includes(axis) || !draft?.[id]) return {ok: false, error: 'That place is not on the picture.'};
  const raw = typeof text === 'number' ? String(text) : String(text ?? '').trim();
  const n = raw === '' ? NaN : Number(raw);
  const name = axis === 'x' ? 'Left to right (x)' : 'Top to bottom (y)';
  if (!finite(n) || n < 0 || n > 100) return {ok: false, error: `${name} must be a number from 0 to 100.`};
  return {ok: true, draft: movePlace(draft, id, {x: axis === 'x' ? n : draft[id].x, y: axis === 'y' ? n : draft[id].y})};
}

/** A spot for an activity being put on the picture: the first seed spot that is not close to a place already there. */
export function freeSpot(draft) {
  const taken = Object.values(draft ?? {});
  const free = seedLayout(12).find(s => taken.every(p => Math.hypot(p.x - s.x, p.y - s.y) >= 10));
  return free ?? {x: 50, y: 66};
}
export function putOnPicture(draft, id) {
  if (draft?.[id]) return draft;
  return movePlace(draft, id, freeSpot(draft));
}
export function takeOffPicture(draft, id) {
  if (!draft?.[id]) return draft;
  const next = copy(draft);
  delete next[id];
  return next;
}

/** The first thing wrong with the draft as a sentence, or '' when it can be saved. Uses the same validator as saving settings. */
export const draftProblem = draft => placesProblems(draft)[0] ?? '';
/** The patch for service.saveConfig. */
export const savePatch = draft => ({camp: {places: copy(draft)}});
