/**
 * The form dnd5e and Foundry store a document in (Manager 0.112.1).
 *
 * A package record is written in whatever shape its author used (older dnd5e paths such as `system.activation.cost`, a number where
 * the schema holds a string, a rarity under its old name). The moment a document is created its data model cleans, migrates and
 * coerces that data, so the world holds a different but equivalent form. Comparing the package literally against the world made a
 * record nobody touched look like a GM edit, and made a Sync want to rewrite it again and again (the rewrite is normalised away too).
 *
 * `normalForm()` answers "what would dnd5e itself store for these fields?" by running them through the document class (a throwaway
 * document that is never added to the world, so nothing is written and no hook fires). Sync treats a world value that equals the
 * normal form of the package (or of the last import's baseline) as unchanged. A real edit is still an edit: it differs from both.
 *
 * Pure apart from the document factory, which tests replace with `setDocumentFactory`.
 */
import {isPlainObject} from './core.js';

/** documentName -> (data) => plain object, or null when the class is unavailable (no Foundry, or the data is refused). */
const defaultFactory = (documentName, data) => {
  const cls = globalThis.CONFIG?.[documentName]?.documentClass;
  if (typeof cls !== 'function') return null;
  try { return new cls(data).toObject(); } catch { return null; }
};
let factory = defaultFactory;
const cache = new Map();
const CACHE_LIMIT = 6000;

/** Tests: swap the document factory (null restores dnd5e's). Clears the cache. */
export function setDocumentFactory(fn) { factory = typeof fn === 'function' ? fn : defaultFactory; cache.clear(); }
/** Called at the start of each planning pass: forms are never kept between passes. */
export function resetNormalForms() { cache.clear(); }

/** {'a.b': 1} -> {a: {b: 1}}. A path that is also the parent of another keeps the deeper one. */
export function expandFlat(flat) {
  const out = {};
  for (const [path, value] of Object.entries(flat ?? {})) {
    const keys = path.split('.');
    let o = out;
    for (const k of keys.slice(0, -1)) { if (!isPlainObject(o[k])) o[k] = {}; o = o[k]; }
    o[keys.at(-1)] = value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }
  return out;
}
const read = (object, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), object);

function build(documentName, type, data) {
  const key = `${documentName}|${type ?? ''}|${JSON.stringify(data)}`;
  if (cache.has(key)) return cache.get(key);
  let form = null;
  try {
    const object = factory(documentName, {...data, ...(type !== undefined && data.type === undefined ? {type} : {})});
    if (isPlainObject(object)) form = {get: path => read(object, path), has: path => read(object, path) !== undefined};
  } catch { form = null; }
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, form);
  return form;
}

/** The normal form of flat package fields (`{'system.rarity': 'rare', ...}`) for a document of this type, or null when it cannot be worked out. */
export function normalForm(documentName, type, flat) {
  if (!isPlainObject(flat)) return null;
  const {items: _items, ...rest} = flat; // embedded Items are normalised one by one (normalFormOfData)
  return build(documentName, type, expandFlat(rest));
}
/** The normal form of one nested document definition (an Actor's embedded Item). */
export function normalFormOfData(documentName, data) {
  if (!isPlainObject(data)) return null;
  const {_id, effects: _effects, ...rest} = data;
  return build(documentName, rest.type, JSON.parse(JSON.stringify(rest)));
}
/** A memoised accessor for a form built on first use (most paths never need it). */
export const lazyForm = make => { let done = false, form = null; return () => { if (!done) { done = true; try { form = make() ?? null; } catch { form = null; } } return form; }; };

/**
 * Is `live` what dnd5e stores for the package value at `path`? A path the data model dropped (a legacy field) is the same as an
 * empty one. `same` is the caller's comparison (it knows rarity, weight and quote forms).
 */
export function matchesNormal(form, path, live, same) {
  if (!form) return false;
  if (!form.has(path)) return live === null || live === undefined;
  return same(live, form.get(path));
}
