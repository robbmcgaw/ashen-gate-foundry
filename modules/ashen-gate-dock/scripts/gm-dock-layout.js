/**
 * GM dock layout (Manager 0.105.0): the pure model behind the GM dock and its Customize dialog. No DOM, no Foundry globals.
 *
 * The built-in entries (the registry's GM-profile entries, see gmEntries) are the defaults. The GM's own layout is a JSON text kept in the per-user setting
 * `gmDockLayout` (scope user: it follows the GM to any device; see gm-dock.js). Shape:
 *   {"v":1,"items":[{"t":"h","id":"h-run","label":"Run the table"},{"t":"b","id":"combat","hidden":true},
 *                   {"t":"c","id":"c-x1y2z3","kind":"document"|"macro","uuid":"...","label":"...","icon":"fa-solid fa-book"}]}
 *   t "h" a section heading, "b" a built-in entry (can be hidden and moved, never deleted), "c" a custom entry (opens a document or runs a macro).
 * `resolveLayout` defends against anything else (empty, unparseable, wrong version, junk items): it returns the defaults and never throws.
 * It does not repair the stored value; the next Save Changes in Customize simply writes a clean one.
 */

export const LAYOUT_VERSION = 1;
export const MAX_ITEMS = 80;
export const MAX_LABEL = 60;

export const SECTIONS = Object.freeze([
  Object.freeze({ id: 'h-run', label: 'Run the table' }),
  Object.freeze({ id: 'h-prep', label: 'Prep and rules' }),
  Object.freeze({ id: 'h-setup', label: 'Setup' })
]);

/**
 * The built-in entries come from the registry (registered entries and the fallback table) plus the three core entries the dock owns.
 * `setEntrySource(fn)` tells this model where to read them; `fn()` returns the GM-profile entries (registry shape: id, label, icon, tooltip,
 * group, gmOrder). A layout item of kind "b" whose id is not known right now (its module has not registered yet) is KEPT, not drawn, so
 * saving a layout never forgets a position.
 */
export const GROUP_SECTIONS = Object.freeze({ run: 'h-run', prep: 'h-prep', setup: 'h-setup' });
export const MORE_SECTION = Object.freeze({ id: 'h-more', label: 'More' });

/** The dock's own entries, always there: toggles of Foundry's sidebar tabs and the user configuration window. */
export const CORE_GM_ENTRIES = Object.freeze([
  Object.freeze({ id: 'combat', group: 'run', gmOrder: 10, label: 'Combat', icon: 'fa-solid fa-swords', kind: 'sidebar', tab: 'combat', prefer: 'popout', tooltip: 'Show or hide the combat tracker', moduleId: 'core' }),
  Object.freeze({ id: 'foundry-settings', group: 'setup', gmOrder: 130, label: 'Foundry Settings', icon: 'fa-solid fa-gears', kind: 'sidebar', tab: 'settings', prefer: 'tab', tooltip: 'Show or hide Foundry settings, modules, players and log out', moduleId: 'core' }),
  Object.freeze({ id: 'user-settings', group: 'setup', gmOrder: 140, label: 'User Settings', icon: 'fa-solid fa-user-gear', kind: 'user-config', tooltip: 'Show or hide your user settings', moduleId: 'core' })
]);

let entrySource = () => CORE_GM_ENTRIES;
export function setEntrySource(fn) { entrySource = typeof fn === 'function' ? fn : () => CORE_GM_ENTRIES; }
const safeEntries = () => { try { const list = entrySource(); return Array.isArray(list) ? list : CORE_GM_ENTRIES; } catch { return CORE_GM_ENTRIES; } };
/** The GM-profile entries in default order (group, then gmOrder). */
export function gmEntries() {
  const rank = g => g === 'run' ? 0 : g === 'prep' ? 1 : g === 'setup' ? 2 : 3;
  return [...safeEntries()].sort((a, b) => rank(a.group) - rank(b.group) || a.gmOrder - b.gmOrder);
}
export const builtinEntry = id => safeEntries().find(e => e.id === id) ?? null;
const sectionOf = entry => GROUP_SECTIONS[entry.group] ?? MORE_SECTION.id;

/** Icons the Customize dialog offers for a custom entry. Anything else stored is replaced by the default icon. */
export const ICON_CHOICES = Object.freeze([
  Object.freeze({ value: 'fa-solid fa-book', label: 'Book' }),
  Object.freeze({ value: 'fa-solid fa-scroll', label: 'Scroll' }),
  Object.freeze({ value: 'fa-solid fa-map', label: 'Map' }),
  Object.freeze({ value: 'fa-solid fa-user', label: 'Person' }),
  Object.freeze({ value: 'fa-solid fa-skull', label: 'Skull' }),
  Object.freeze({ value: 'fa-solid fa-table-list', label: 'Table' }),
  Object.freeze({ value: 'fa-solid fa-music', label: 'Music' }),
  Object.freeze({ value: 'fa-solid fa-code', label: 'Macro' }),
  Object.freeze({ value: 'fa-solid fa-dice-d20', label: 'Die' }),
  Object.freeze({ value: 'fa-solid fa-star', label: 'Star' }),
  Object.freeze({ value: 'fa-solid fa-file', label: 'Page' })
]);
const ICONS = new Set(ICON_CHOICES.map(i => i.value));
export const DEFAULT_CUSTOM_ICON = 'fa-solid fa-file';
const DOC_ICONS = Object.freeze({ JournalEntry: 'fa-solid fa-book', Scene: 'fa-solid fa-map', Macro: 'fa-solid fa-code', Actor: 'fa-solid fa-user', RollTable: 'fa-solid fa-table-list', Playlist: 'fa-solid fa-music' });
/** The icon a document type starts with in the Add dialog (the GM can change it). */
export const iconForDocument = documentName => DOC_ICONS[documentName] ?? DEFAULT_CUSTOM_ICON;
export const CUSTOM_KINDS = Object.freeze(['document', 'macro']);

/** The built-in layout: a heading per group in use and the entries under it. */
export function defaultLayout() {
  const items = [], entries = gmEntries();
  for (const section of [...SECTIONS, MORE_SECTION]) {
    const inside = entries.filter(e => sectionOf(e) === section.id);
    if (!inside.length && section.id === MORE_SECTION.id) continue;
    items.push({ t: 'h', id: section.id, label: section.label });
    for (const entry of inside) items.push({ t: 'b', id: entry.id, hidden: false });
  }
  return items;
}

const cleanLabel = (value, max = MAX_LABEL) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const ID_PATTERN = /^[a-z][a-z0-9-]{1,23}$/;
const ENTRY_ID = /^[a-z][a-z0-9-]{0,39}$/;

/**
 * The layout to draw: {items, source}. source is 'default' for an unset, unreadable or wrong-version value, else 'stored'. Never throws;
 * never repairs what is stored. Built-ins missing from a stored layout are appended (visible) so a later version's new entry still shows.
 */
export function resolveLayout(raw) {
  try {
    if (raw === undefined || raw === null || raw === '') return { items: defaultLayout(), source: 'default' };
    const data = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.v !== LAYOUT_VERSION || !Array.isArray(data.items)) return { items: defaultLayout(), source: 'default' };
    const seen = new Set(), items = [];
    for (const item of data.items.slice(0, MAX_ITEMS)) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || seen.has(item.id)) continue;
      if (item.t === 'h') {
        const label = cleanLabel(item.label);
        if (!label || !ID_PATTERN.test(item.id)) continue;
        items.push({ t: 'h', id: item.id, label });
      } else if (item.t === 'b') {
        if (!ENTRY_ID.test(item.id)) continue;
        items.push({ t: 'b', id: item.id, hidden: item.hidden === true });
      } else if (item.t === 'c') {
        const uuid = typeof item.uuid === 'string' ? item.uuid.trim() : '';
        if (!ID_PATTERN.test(item.id) || !CUSTOM_KINDS.includes(item.kind) || !uuid || uuid.length > 200) continue;
        items.push({ t: 'c', id: item.id, kind: item.kind, uuid, label: cleanLabel(item.label) || 'Entry', icon: ICONS.has(item.icon) ? item.icon : DEFAULT_CUSTOM_ICON, hidden: item.hidden === true });
      } else continue;
      seen.add(item.id);
    }
    // A built-in the stored layout does not mention (a new one, or its module registered later) goes where the default layout puts it: right after the closest
    // entry that precedes it by default order in its own group, else right after its group heading, else at the end. An entry the layout already holds (placed,
    // moved or hidden by the GM) is never touched. Nothing is written: the stored value stays as it is until the GM next saves Customize.
    const order = gmEntries();
    for (const entry of order) {
      if (seen.has(entry.id)) continue;
      const sameGroup = order.filter(e => sectionOf(e) === sectionOf(entry));
      const before = sameGroup.slice(0, sameGroup.findIndex(e => e.id === entry.id)).reverse().find(e => items.some(i => i.t === 'b' && i.id === e.id));
      let at = before ? items.findIndex(i => i.t === 'b' && i.id === before.id) + 1 : items.findIndex(i => i.t === 'h' && i.id === sectionOf(entry)) + 1;
      if (at <= 0) at = items.length;
      items.splice(at, 0, { t: 'b', id: entry.id, hidden: false });
      seen.add(entry.id);
    }
    return { items, source: 'stored' };
  } catch {
    return { items: defaultLayout(), source: 'default' };
  }
}

/** The text saved in the setting for these items (re-cleaned through resolveLayout so only valid data is written). */
export function serializeLayout(items) {
  const clean = resolveLayout({ v: LAYOUT_VERSION, items }).items;
  return JSON.stringify({ v: LAYOUT_VERSION, items: clean });
}
export const sameLayout = (a, b) => serializeLayout(a) === serializeLayout(b);

// ---- edits used by the Customize dialog (each returns a new array; an unknown id changes nothing)
const indexOf = (items, id) => items.findIndex(i => i.id === id);
export function moveItem(items, id, delta) {
  const from = indexOf(items, id), to = from + delta;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
/** Drag and drop: puts `id` where `targetId` is (before it when moving up, after it when moving down). Unknown ids change nothing. */
export function moveToItem(items, id, targetId) {
  const from = indexOf(items, id), to = indexOf(items, targetId);
  if (from < 0 || to < 0 || from === to) return items;
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
export function setItemHidden(items, id, hidden) {
  return items.map(i => i.id === id && i.t !== 'h' ? { ...i, hidden: Boolean(hidden) } : i);
}
export function renameItem(items, id, label) {
  const text = cleanLabel(label);
  if (!text) return items;
  return items.map(i => i.id === id && i.t !== 'b' ? { ...i, label: text } : i);
}
export function setItemIcon(items, id, icon) {
  return items.map(i => i.id === id && i.t === 'c' && ICONS.has(icon) ? { ...i, icon } : i);
}
/** Built-in entries are only hidden, never removed. */
export function removeItem(items, id) {
  return items.filter(i => i.id !== id || i.t === 'b');
}
/** A fresh id that no item uses: `${prefix}-${suffix}`. `random` is injectable for tests. */
export function newId(items, prefix, random = Math.random) {
  const used = new Set(items.map(i => i.id));
  for (let n = 0; n < 50; n++) {
    const id = `${prefix}-${Math.floor(random() * 36 ** 6).toString(36).padStart(6, '0')}`;
    if (!used.has(id)) return id;
  }
  return `${prefix}-${used.size + 1}`;
}
export function addHeading(items, label, random) {
  const text = cleanLabel(label, 40);
  if (!text || items.length >= MAX_ITEMS) return items;
  return [...items, { t: 'h', id: newId(items, 'h', random), label: text }];
}
export function addCustom(items, { kind, uuid, label, icon }, random) {
  const text = cleanLabel(label), id = typeof uuid === 'string' ? uuid.trim() : '';
  if (!CUSTOM_KINDS.includes(kind) || !id || !text || items.length >= MAX_ITEMS) return items;
  return [...items, { t: 'c', id: newId(items, 'c', random), kind, uuid: id, label: text, icon: ICONS.has(icon) ? icon : DEFAULT_CUSTOM_ICON, hidden: false }];
}

/**
 * The uuid in whatever the GM dropped or pasted: a Foundry drag payload (JSON with `uuid`), an `@UUID[...]{name}` link, or a bare uuid
 * such as `JournalEntry.abc123` / `Compendium.world.pack.Actor.abc`. Null when there is none. Does not check that the document exists.
 */
export function parseUuidInput(text) {
  const value = typeof text === 'string' ? text.trim() : '';
  if (!value) return null;
  try {
    const data = JSON.parse(value);
    if (data && typeof data === 'object' && typeof data.uuid === 'string' && data.uuid.trim()) return data.uuid.trim();
  } catch { /* not JSON */ }
  const link = value.match(/@UUID\[([^\]\s]+)\]/);
  if (link) return link[1];
  return /^[A-Za-z][\w-]*(\.[\w-]+)+$/.test(value) ? value : null;
}

export const GM_DOCK_CORNERS = Object.freeze({ 'top-left': 'Top left', 'top-right': 'Top right', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right' });
export const cleanGmDockCorner = value => Object.hasOwn(GM_DOCK_CORNERS, value) ? value : 'top-left';
