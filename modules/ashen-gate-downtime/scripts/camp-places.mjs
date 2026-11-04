/**
 * Where the activities sit in the camp picture: the `config.camp.places` schema, its validator, and the seed layout used until the
 * GM places them. Pure: no Foundry globals.
 *
 *   config.camp.places = { "DT-ACT-CRAFTING": { x: 24, y: 70, label?: "The anvil", icon?: "anvil" }, ... }
 *
 * x and y are percent of the picture (0 at the left/top edge, 100 at the right/bottom edge). label defaults to the activity name,
 * icon to the one for its kind. One place per activity (the key is the activity id). GM-write like the rest of `camp`.
 */
import {CAMP_ICONS, KIND_ICONS, LIMITS} from './constants.mjs';

export const PLACE_KEY = /^DT-ACT-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export const MAX_PLACES = 200;
const plain = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const pct = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
const labelOk = v => typeof v === 'string' && v.length >= 1 && v.length <= LIMITS.maxPlaceLabel && v === v.trim() && !/[<>]/.test(v);

/** Problems with one place (empty array = valid). */
export function placeProblems(key, place) {
  const e = [];
  if (!PLACE_KEY.test(String(key))) return [`Camp place "${String(key).slice(0, 40)}": the key must be an activity id such as DT-ACT-CRAFTING.`];
  if (!plain(place)) return [`Camp place ${key}: it must be an object with x and y.`];
  if (!pct(place.x)) e.push(`Camp place ${key}: left to right (x) must be a number from 0 to 100.`);
  if (!pct(place.y)) e.push(`Camp place ${key}: top to bottom (y) must be a number from 0 to 100.`);
  if (place.label !== undefined && !labelOk(place.label)) e.push(`Camp place ${key}: the name must be plain text of 1 to ${LIMITS.maxPlaceLabel} characters, without < or > or spaces at the ends.`);
  if (place.icon !== undefined && !CAMP_ICONS.includes(place.icon)) e.push(`Camp place ${key}: the icon must be one of ${CAMP_ICONS.join(', ')}.`);
  for (const k of Object.keys(place)) if (!['x', 'y', 'label', 'icon'].includes(k)) e.push(`Camp place ${key}: "${k}" is not a known field.`);
  return e;
}

/** Problems with a whole places object, as plain sentences (empty array = valid). */
export function placesProblems(places) {
  if (!plain(places)) return ['Camp places must be an object keyed by activity id.'];
  const keys = Object.keys(places);
  if (keys.length > MAX_PLACES) return [`Camp places: at most ${MAX_PLACES}.`];
  return keys.flatMap(k => placeProblems(k, places[k]));
}

/** The valid entries of stored places, copied. A bad entry is dropped alone (reading never throws and never repairs a value). */
export function normalizePlaces(raw) {
  const out = {};
  if (!plain(raw)) return out;
  for (const key of Object.keys(raw).slice(0, MAX_PLACES)) {
    if (placeProblems(key, raw[key]).length) continue;
    const {x, y, label, icon} = raw[key];
    out[key] = {x, y, ...(label !== undefined ? {label} : {}), ...(icon !== undefined ? {icon} : {})};
  }
  return out;
}

/**
 * The seed layout: n places spread evenly over the lower, open part of the picture (the top strip belongs to the panel), in the
 * order given, rows filled left to right and a short last row centred. Returns [{x, y}] with whole percents.
 */
export function seedLayout(n) {
  if (!Number.isInteger(n) || n <= 0) return [];
  const box = {x0: 12, x1: 88, y0: 48, y1: 84}; // percent of the picture
  if (n === 1) return [{x: 50, y: 66}];
  const rows = n <= 4 ? 1 : n <= 10 ? 2 : 3, cols = Math.ceil(n / rows);
  const out = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols), inRow = row === rows - 1 ? n - row * cols : cols, col = i - row * cols;
    const x = box.x0 + (box.x1 - box.x0) * (col + 0.5) / inRow;
    // One row is staggered a little so neighbouring labels do not touch; several rows are spread top to bottom.
    const y = rows === 1 ? (box.y0 + box.y1) / 2 + (n >= 3 ? (i % 2 ? 8 : -8) : 0) : box.y0 + (box.y1 - box.y0) * row / (rows - 1);
    out.push({x: Math.round(x), y: Math.round(y)});
  }
  return out;
}

/**
 * The places for the activities on offer, in the offered (list) order. activities: [{id, name, kind}]; stored: normalized places.
 * While the GM has placed none of them, every activity gets a seed position (placed: true, seeded: true). Once the GM has placed at
 * least one, only the activities with a stored place are on the picture; the rest are listed as not placed (placed: false) and keep a
 * seed position that is never drawn. A place for an activity that is not on offer is ignored.
 */
export function resolvePlaces(activities, stored) {
  const list = Array.isArray(activities) ? activities : [];
  const hasStored = list.some(a => stored?.[a.id]);
  const seeds = seedLayout(list.length);
  return list.map((a, i) => {
    const own = stored?.[a.id];
    const base = {id: a.id, name: a.name, kind: a.kind, summary: a.summary ?? ''};
    if (own) return {...base, label: own.label ?? a.name, icon: own.icon ?? KIND_ICONS[a.kind] ?? 'star', x: own.x, y: own.y, placed: true, seeded: false};
    return {...base, label: a.name, icon: KIND_ICONS[a.kind] ?? 'star', x: seeds[i].x, y: seeds[i].y, placed: !hasStored, seeded: !hasStored};
  });
}
