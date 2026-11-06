/**
 * GM dock layout (Manager 0.105.0): the pure model behind the GM dock and its Customize dialog. No DOM, no Foundry globals.
 *
 * The built-in entries (GM_DOCK_ENTRIES) are the mandatory defaults. The GM's own layout is a JSON text kept in the per-user setting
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
 * The built-in entries, in default order. `launcher` = the module whose public `api.open()` the entry calls (feature-detected, hidden when the
 * module is not active or has no open()). `kind` picks the other behaviours: sidebar tab toggles, the Conditions overlay, the General Manager
 * window, the User Configuration window. Labels and icons match the player dock where the entry exists there.
 */
export const GM_DOCK_ENTRIES = Object.freeze([
  Object.freeze({ id: 'combat', section: 'h-run', label: 'Combat', icon: 'fa-solid fa-swords', kind: 'sidebar', tab: 'combat', prefer: 'popout', tooltip: 'Show or hide the combat tracker' }),
  Object.freeze({ id: 'conditions', section: 'h-run', label: 'Conditions', icon: 'fa-solid fa-heart-pulse', kind: 'conditions', moduleId: 'ashen-gate-utilities', tooltip: 'Show or hide the conditions window' }),
  Object.freeze({ id: 'codex', section: 'h-run', label: 'Codex', icon: 'fa-solid fa-map-location-dot', kind: 'launcher', launcher: 'ashen-gate-locations', tooltip: 'Open the Codex' }),
  Object.freeze({ id: 'utilities', section: 'h-run', label: 'Utilities', icon: 'fa-solid fa-dice-d20', kind: 'launcher', launcher: 'ashen-gate-utilities', tooltip: 'Open Utilities: party stash, Award Gold, group rolls and conditions' }),
  Object.freeze({ id: 'quest-log', section: 'h-run', label: 'Quest Log', icon: 'fa-solid fa-scroll', kind: 'launcher', launcher: 'ashen-gate-quest-manager', tooltip: 'Open the Quest Log' }),
  Object.freeze({ id: 'renown', section: 'h-run', label: 'Renown', icon: 'fa-solid fa-shield-halved', kind: 'launcher', launcher: 'ashen-gate-factions', tooltip: 'Open Renown' }),
  Object.freeze({ id: 'battle-sim', section: 'h-run', label: 'Battle Sim', icon: 'fa-solid fa-chess-knight', kind: 'launcher', launcher: 'ashen-gate-battle-sim', tooltip: 'Open Battle Sim' }),
  Object.freeze({ id: 'professions', section: 'h-prep', label: 'Professions', icon: 'fa-solid fa-book-open', kind: 'launcher', launcher: 'ashen-gate-profession-ledger', tooltip: 'Open the Profession Ledger' }),
  Object.freeze({ id: 'skill-trees', section: 'h-prep', label: 'Skill Trees', icon: 'fa-solid fa-diagram-project', kind: 'launcher', launcher: 'ashen-gate-skill-trees', tooltip: 'Open Skill Trees' }),
  Object.freeze({ id: 'cinders', section: 'h-prep', label: 'Cinders', icon: 'fa-solid fa-fire', kind: 'launcher', launcher: 'ashen-gate-cinders', tooltip: 'Open Cinders' }),
  Object.freeze({ id: 'headquarters', section: 'h-prep', label: 'Headquarters', icon: 'fa-solid fa-building', kind: 'launcher', launcher: 'ashen-gate-headquarters', tooltip: 'Open Headquarters' }),
  Object.freeze({ id: 'manager', section: 'h-setup', label: 'Manager', icon: 'fa-solid fa-book-skull', kind: 'manager', tooltip: 'Open General Manager' }),
  Object.freeze({ id: 'foundry-settings', section: 'h-setup', label: 'Foundry Settings', icon: 'fa-solid fa-gears', kind: 'sidebar', tab: 'settings', prefer: 'tab', tooltip: 'Show or hide Foundry settings, modules, players and log out' }),
  Object.freeze({ id: 'user-settings', section: 'h-setup', label: 'User Settings', icon: 'fa-solid fa-user-gear', kind: 'user-config', tooltip: 'Show or hide your user settings' })
]);
const BUILTIN_BY_ID = new Map(GM_DOCK_ENTRIES.map(e => [e.id, e]));
export const builtinEntry = id => BUILTIN_BY_ID.get(id) ?? null;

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

/** The built-in layout: three headings and the mandatory entries under them. */
export function defaultLayout() {
  const items = [];
  for (const section of SECTIONS) {
    items.push({ t: 'h', id: section.id, label: section.label });
    for (const entry of GM_DOCK_ENTRIES) if (entry.section === section.id) items.push({ t: 'b', id: entry.id, hidden: false });
  }
  return items;
}

const cleanLabel = (value, max = MAX_LABEL) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const ID_PATTERN = /^[a-z][a-z0-9-]{1,23}$/;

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
        if (!BUILTIN_BY_ID.has(item.id)) continue;
        items.push({ t: 'b', id: item.id, hidden: item.hidden === true });
      } else if (item.t === 'c') {
        const uuid = typeof item.uuid === 'string' ? item.uuid.trim() : '';
        if (!ID_PATTERN.test(item.id) || !CUSTOM_KINDS.includes(item.kind) || !uuid || uuid.length > 200) continue;
        items.push({ t: 'c', id: item.id, kind: item.kind, uuid, label: cleanLabel(item.label) || 'Entry', icon: ICONS.has(item.icon) ? item.icon : DEFAULT_CUSTOM_ICON, hidden: item.hidden === true });
      } else continue;
      seen.add(item.id);
    }
    for (const entry of GM_DOCK_ENTRIES) if (!seen.has(entry.id)) items.push({ t: 'b', id: entry.id, hidden: false });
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
