import {equal, isPlainObject} from './core.js';
/** Package-owned Item flags (0.108.2). Pure; used by the Import and Sync Actor planners and the kept-edit labels. */
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/**
 * 0.108.2: Item FLAGS the package owns on embedded Items, by explicit allow-list (never "all flags": Manager's own, dnd5e's and other
 * modules' flags are never touched). Add a namespace and its label here to carry another module's package-owned Item flags.
 * Every key under an allow-listed namespace is carried; each key's value is compared as one unit.
 */
export const ITEM_FLAG_NAMESPACES = {'ashen-gate-battle-sim': 'Battle Sim'};
const isNamespace = ns => own(ITEM_FLAG_NAMESPACES, ns);
const same = (a, b) => equal(a ?? null, b ?? null);
/** {'flags.<ns>.<key>': value} for the allow-listed flags on an Item definition or a live Item. */
export function itemFlagLeaves(item) {
  const out = {};
  for (const ns of Object.keys(ITEM_FLAG_NAMESPACES)) {
    const bag = item?.flags?.[ns];
    if (isPlainObject(bag)) for (const [k, v] of Object.entries(bag)) if (v !== undefined) out[`flags.${ns}.${k}`] = v;
  }
  return out;
}
/** The id the preview and the opt-in use for one Item flag: the same for every Actor that carries the same Item. */
export const itemFlagPath = (itemKey, flagPath) => `item:${itemKey}:${flagPath}`;
/** Splits an itemFlagPath back into {itemKey, namespace, flagKey}, or null when it is not one. */
export function parseItemFlagPath(path) {
  const at = typeof path === 'string' && path.startsWith('item:') ? path.lastIndexOf(':flags.') : -1;
  if (at < 0) return null;
  const m = /^([^.]+)\.(.+)$/.exec(path.slice(at + ':flags.'.length));
  return m && isNamespace(m[1]) ? {itemKey: path.slice('item:'.length, at), namespace: m[1], flagKey: m[2]} : null;
}
/**
 * The decision for one embedded Item's allow-listed flags (pure; Import and Sync share it).
 *  - the live Item has no such flag: filled in from the package ("Added Battle Sim data"), whatever the baseline says;
 *  - live equals the package: nothing;
 *  - live differs and the package changed since the last import (or the last import never had the flag): the package wins;
 *  - live differs and the package did not change: the GM's edit is kept and reported (Sync can opt in to the package value).
 * A flag the package does not carry is never removed, and nothing here creates or deletes Items.
 * Returns {write: [{path, value, added, replacesEdit}], kept: [{path, live, incoming}]}; path is 'flags.<ns>.<key>'.
 */
export function planItemFlags(def, liveItem, baseDef, optIn = () => false) {
  const write = [], kept = [], liveFlags = itemFlagLeaves(liveItem), baseFlags = itemFlagLeaves(baseDef);
  for (const [path, incoming] of Object.entries(itemFlagLeaves(def))) {
    const live = liveFlags[path];
    if (live === undefined) {write.push({path, value: incoming, added: true, replacesEdit: false}); continue;}
    if (same(live, incoming)) continue;
    if (own(baseFlags, path) && same(baseFlags[path], incoming)) {
      if (optIn(path)) write.push({path, value: incoming, added: false, replacesEdit: true, optedIn: true});
      else kept.push({path, live, incoming});
      continue;
    }
    write.push({path, value: incoming, added: false, replacesEdit: own(baseFlags, path) && !same(live, baseFlags[path])});
  }
  return {write, kept};
}
/** "Added Battle Sim data" for the namespaces a plan filled in. */
export const addedFlagsNote = paths => {
  const labels = [...new Set(paths.map(p => ITEM_FLAG_NAMESPACES[p.split('.')[1]]).filter(Boolean))];
  return labels.length ? `Added ${labels.join(' and ')} data` : '';
};

