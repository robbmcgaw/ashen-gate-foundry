/**
 * Codex > Things layout (0.55.0): tabs and folders for the GM, and the same tree for players. Pure model: no Foundry globals, no storage, no UI.
 *
 * GM data (never shipped to a player): the layout {tabs: [{id, name}], folders: [{id, name, parentId, tabId}]} lives in the GM Data Journal's `thingsLayout`
 * flag; each Thing record gains `folderId`, `tabId` and `order`. Up to MAX_TABS tabs ("All" is always there and is not stored); folders nest up to
 * MAX_DEPTH levels and belong to one tab (or none); a Thing is in one folder (or the root of its tab, or of "All" with no tab).
 * Player data: a published snapshot carries only `tab` (a name), `folderPath` (an array of names) and `sortKey` for the Thing's OWN placement, so a folder or
 * tab that holds nothing a player can see is never named to them. Ids, empty folders and other Things' placement stay on the GM side.
 */
import {line} from './model.mjs';

export const LAYOUT_SCHEMA = 'ag-codex-things-layout/1';
export const MAX_TABS = 6;
export const MAX_DEPTH = 3;
export const NAME_MAX = 60;
export const TAB_ID = /^TTAB-[A-Z0-9]{6,16}$/;
export const FOLDER_ID = /^TFLD-[A-Z0-9]{6,16}$/;
export const THING_SORTS = Object.freeze([['name', 'Name'], ['updated', 'Recently updated'], ['manual', 'GM order']]);
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rid = prefix => `${prefix}-${Array.from({length: 8}, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('')}`;
export const newTabId = (taken = []) => { for (let i = 0; i < 50; i++) { const id = rid('TTAB'); if (!taken.includes(id)) return id; } throw new Error('Could not make a tab id.'); };
export const newFolderId = (taken = []) => { for (let i = 0; i < 50; i++) { const id = rid('TFLD'); if (!taken.includes(id)) return id; } throw new Error('Could not make a folder id.'); };

const nameOf = (v, fallback) => line(v, NAME_MAX) || fallback;
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

export const emptyLayout = () => ({schema: LAYOUT_SCHEMA, tabs: [], folders: []});

// ---------- normalize ----------
/** A stored layout as a clean one: valid ids, unique, tabs capped, parents in the same tab, no cycle, no folder deeper than MAX_DEPTH. Never throws. */
export function normalizeLayout(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const tabs = [], seen = new Set();
  for (const t of Array.isArray(r.tabs) ? r.tabs : []) {
    if (!t || !TAB_ID.test(t.id ?? '') || seen.has(t.id) || tabs.length >= MAX_TABS) continue;
    seen.add(t.id); tabs.push({id: t.id, name: nameOf(t.name, 'Tab')});
  }
  const tabIds = new Set(tabs.map(t => t.id)), folders = [], fseen = new Set();
  for (const f of Array.isArray(r.folders) ? r.folders : []) {
    if (!f || !FOLDER_ID.test(f.id ?? '') || fseen.has(f.id)) continue;
    fseen.add(f.id);
    folders.push({id: f.id, name: nameOf(f.name, 'Folder'), parentId: FOLDER_ID.test(f.parentId ?? '') ? f.parentId : '', tabId: tabIds.has(f.tabId) ? f.tabId : ''});
  }
  const by = new Map(folders.map(f => [f.id, f]));
  for (const f of folders) {
    const p = by.get(f.parentId);
    if (f.parentId && (!p || p.tabId !== f.tabId)) f.parentId = '';
  }
  for (const f of folders) {                                   // break cycles and cap the depth
    let depth = 0, cur = f; const path = new Set();
    while (cur && depth <= MAX_DEPTH + 1) { if (path.has(cur.id)) { f.parentId = ''; break; } path.add(cur.id); depth++; cur = by.get(cur.parentId); }
    if (depth > MAX_DEPTH) f.parentId = '';
  }
  return {schema: LAYOUT_SCHEMA, tabs, folders};
}

// ---------- reading ----------
export const tabOf = (layout, id) => layout.tabs.find(t => t.id === id) ?? null;
export const folderOf = (layout, id) => layout.folders.find(f => f.id === id) ?? null;
/** Folders from the top down to `id` (inclusive). */
export function folderChain(layout, id) {
  const out = []; let cur = folderOf(layout, id);
  while (cur && out.length <= MAX_DEPTH) { out.unshift(cur); cur = folderOf(layout, cur.parentId); }
  return out;
}
export const folderDepth = (layout, id) => folderChain(layout, id).length;
export const childFolders = (layout, parentId = '', tabId = '') => layout.folders.filter(f => (f.parentId || '') === (parentId || '') && (parentId ? true : f.tabId === (tabId || '')));
export function descendantFolderIds(layout, id) {
  const out = new Set([id]); let grew = true;
  while (grew) { grew = false; for (const f of layout.folders) if (!out.has(f.id) && out.has(f.parentId)) { out.add(f.id); grew = true; } }
  return out;
}
export const folderHeight = (layout, id) => 1 + Math.max(0, ...layout.folders.filter(f => f.parentId === id).map(f => folderHeight(layout, f.id)));
const height = (layout, id) => 1 + Math.max(0, ...layout.folders.filter(f => f.parentId === id).map(f => height(layout, f.id)));
const uniqueName = (layout, {parentId, tabId, name, exceptId = ''}) => {
  const sibs = childFolders(layout, parentId, tabId).filter(f => f.id !== exceptId);
  let n = name, i = 2;
  while (sibs.some(f => same(f.name, n))) n = `${name.slice(0, NAME_MAX - 5)} (${i++})`;
  return n;
};
/** "Items / Lanterns / Spare": a readable place for the GM (move dialog, filters). */
export function placeLabel(layout, thing) {
  const p = placementOf(layout, thing);
  return [p.tab, ...p.folderPath].filter(Boolean).join(' / ') || 'No folder';
}

/** Where a Thing sits now: {tabId, folderId, tab, folderPath}. A folder or tab that no longer exists means the root. */
export function placementOf(layout, thing) {
  const folder = thing?.folderId ? folderOf(layout, thing.folderId) : null;
  const tabId = folder ? folder.tabId : (tabOf(layout, thing?.tabId) ? thing.tabId : '');
  return {tabId, folderId: folder?.id ?? '', tab: tabOf(layout, tabId)?.name ?? '', folderPath: folder ? folderChain(layout, folder.id).map(f => f.name) : []};
}
const pad = (n, w) => String(Math.max(0, Math.min(n, 10 ** w - 1))).padStart(w, '0');
const cmpOrder = (a, b) => (Number(a.order) || 0) - (Number(b.order) || 0) || (Number(a.addedAt) || 0) - (Number(b.addedAt) || 0) || String(a.name).localeCompare(String(b.name));
/**
 * Every Thing's placement for its published snapshot: Map id -> {tab, folderPath, sortKey}. `sortKey` is an opaque string that sorts tabs, folders and
 * Things in the GM's order; it holds no names.
 */
export function placements(layout, things) {
  const out = new Map(), groups = new Map();
  for (const t of things) {
    const p = placementOf(layout, t), k = `${p.tabId}|${p.folderId}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({t, p});
  }
  for (const list of groups.values()) {
    list.sort((a, b) => cmpOrder(a.t, b.t));
    list.forEach(({t, p}, rank) => {
      const tabIdx = p.tabId ? layout.tabs.findIndex(x => x.id === p.tabId) + 1 : 0;
      const chain = p.folderId ? folderChain(layout, p.folderId) : [];
      const segs = chain.map(f => `0${pad(childFolders(layout, f.parentId, f.tabId).findIndex(x => x.id === f.id), 3)}`);
      out.set(t.id, {tab: p.tab, folderPath: p.folderPath, sortKey: [pad(tabIdx, 2), ...segs, `1${pad(rank, 4)}`].join('.')});
    });
  }
  return out;
}

// ---------- editing (every function returns new data; nothing is changed in place) ----------
const withLayout = (layout, patch) => normalizeLayout({...layout, ...patch});
const copyThings = things => things.map(t => ({...t}));

export function addTab(layout, name, id) {
  const n = nameOf(name, '');
  if (!n) throw new Error('Give the tab a name.');
  if (layout.tabs.length >= MAX_TABS) throw new Error(`There can be at most ${MAX_TABS} tabs besides All.`);
  if (same(n, 'All') || layout.tabs.some(t => same(t.name, n))) throw new Error(`There is already a tab called "${n}".`);
  const tab = {id: id ?? newTabId(layout.tabs.map(t => t.id)), name: n};
  return {layout: withLayout(layout, {tabs: [...layout.tabs, tab]}), tab};
}
export function renameTab(layout, id, name) {
  const n = nameOf(name, '');
  if (!tabOf(layout, id)) throw new Error('No tab found.');
  if (!n) throw new Error('Give the tab a name.');
  if (same(n, 'All') || layout.tabs.some(t => t.id !== id && same(t.name, n))) throw new Error(`There is already a tab called "${n}".`);
  return withLayout(layout, {tabs: layout.tabs.map(t => t.id === id ? {...t, name: n} : t)});
}
export function moveTab(layout, id, toIndex) {
  const i = layout.tabs.findIndex(t => t.id === id);
  if (i < 0) throw new Error('No tab found.');
  const tabs = [...layout.tabs], [t] = tabs.splice(i, 1);
  tabs.splice(Math.max(0, Math.min(tabs.length, toIndex)), 0, t);
  return withLayout(layout, {tabs});
}
/** Deletes a tab: its Things and folders move to All (no tab) and keep their folder tree. */
export function removeTab(layout, things, id) {
  const tab = tabOf(layout, id);
  if (!tab) throw new Error('No tab found.');
  const moved = things.filter(t => placementOf(layout, t).tabId === id).length;
  const folders = layout.folders.map(f => f.tabId === id ? {...f, tabId: ''} : f);
  // Top-level folders of the tab join the untabbed root: keep their names unique there.
  let lay = {...layout, tabs: layout.tabs.filter(t => t.id !== id), folders};
  for (const f of folders.filter(f => f.tabId === '' && !f.parentId && layout.folders.find(o => o.id === f.id).tabId === id)) {
    f.name = uniqueName({...lay, folders: lay.folders.filter(x => x.id !== f.id)}, {parentId: '', tabId: '', name: f.name});
  }
  return {layout: normalizeLayout(lay), things: copyThings(things).map(t => t.tabId === id ? {...t, tabId: ''} : t), moved, name: tab.name};
}

export function addFolder(layout, {name, parentId = '', tabId = ''} = {}) {
  const n = nameOf(name, '');
  if (!n) throw new Error('Give the folder a name.');
  const parent = parentId ? folderOf(layout, parentId) : null;
  if (parentId && !parent) throw new Error('No folder found.');
  if (parent && folderDepth(layout, parent.id) >= MAX_DEPTH) throw new Error(`Folders can be nested ${MAX_DEPTH} levels deep.`);
  const tid = parent ? parent.tabId : (tabOf(layout, tabId) ? tabId : '');
  const folder = {id: newFolderId(layout.folders.map(f => f.id)), name: uniqueName(layout, {parentId: parent?.id ?? '', tabId: tid, name: n}), parentId: parent?.id ?? '', tabId: tid};
  return {layout: withLayout(layout, {folders: [...layout.folders, folder]}), folder};
}
export function renameFolder(layout, id, name) {
  const f = folderOf(layout, id), n = nameOf(name, '');
  if (!f) throw new Error('No folder found.');
  if (!n) throw new Error('Give the folder a name.');
  const final = uniqueName(layout, {parentId: f.parentId, tabId: f.tabId, name: n, exceptId: id});
  return withLayout(layout, {folders: layout.folders.map(x => x.id === id ? {...x, name: final} : x)});
}
/** Moves a folder (and everything in it) under another folder, to the top of a tab, or to the top level. Refuses a cycle and anything deeper than MAX_DEPTH. */
export function moveFolder(layout, things, id, {parentId = '', tabId = ''} = {}) {
  const f = folderOf(layout, id);
  if (!f) throw new Error('No folder found.');
  const parent = parentId ? folderOf(layout, parentId) : null;
  if (parentId && !parent) throw new Error('No folder found.');
  if (parent && descendantFolderIds(layout, id).has(parent.id)) throw new Error("A folder can't be moved into itself or one of its own folders.");
  const tid = parent ? parent.tabId : (tabOf(layout, tabId) ? tabId : '');
  const base = parent ? folderDepth(layout, parent.id) : 0;
  if (base + height(layout, id) > MAX_DEPTH) throw new Error(`That would nest folders more than ${MAX_DEPTH} levels deep.`);
  const sub = descendantFolderIds(layout, id);
  const name = uniqueName(layout, {parentId: parent?.id ?? '', tabId: tid, name: f.name, exceptId: id});
  const folders = layout.folders.map(x => x.id === id ? {...x, name, parentId: parent?.id ?? '', tabId: tid} : sub.has(x.id) ? {...x, tabId: tid} : x);
  const moved = copyThings(things).map(t => sub.has(t.folderId) ? {...t, tabId: tid} : t);
  // Move to the end of its new siblings, so the order the GM sees is the order they chose.
  const moving = folders.find(x => x.id === id);
  return {layout: withLayout(layout, {folders: [...folders.filter(x => x !== moving), moving]}), things: moved};
}
/** Reorders a folder among its siblings: dir -1 (up) or +1 (down). */
export function shiftFolder(layout, id, dir) {
  const f = folderOf(layout, id);
  if (!f) throw new Error('No folder found.');
  const sibs = childFolders(layout, f.parentId, f.tabId), i = sibs.findIndex(x => x.id === id), j = i + (dir < 0 ? -1 : 1);
  if (j < 0 || j >= sibs.length) return layout;
  const order = sibs.map(x => x.id); [order[i], order[j]] = [order[j], order[i]];
  const rank = new Map(order.map((fid, k) => [fid, k]));
  const sibIds = new Set(order);
  const rest = layout.folders.filter(x => !sibIds.has(x.id));
  return withLayout(layout, {folders: [...rest, ...layout.folders.filter(x => sibIds.has(x.id)).sort((a, b) => rank.get(a.id) - rank.get(b.id))]});
}
/** Deletes a folder: its Things and folders move up one level (to the parent folder, or the top of its tab). */
export function removeFolder(layout, things, id) {
  const f = folderOf(layout, id);
  if (!f) throw new Error('No folder found.');
  const kids = layout.folders.filter(x => x.parentId === id);
  let lay = {...layout, folders: layout.folders.filter(x => x.id !== id).map(x => x.parentId === id ? {...x, parentId: f.parentId} : x)};
  for (const k of kids) {
    const others = {...lay, folders: lay.folders.filter(x => x.id !== k.id)};
    const nm = uniqueName(others, {parentId: f.parentId, tabId: f.tabId, name: k.name});
    lay = {...lay, folders: lay.folders.map(x => x.id === k.id ? {...x, name: nm} : x)};
  }
  const inside = things.filter(t => t.folderId === id).length;
  return {layout: normalizeLayout(lay), things: copyThings(things).map(t => t.folderId === id ? {...t, folderId: f.parentId, tabId: f.tabId} : t), moved: {things: inside, folders: kids.length}, name: f.name};
}
/** Puts Things in a folder, or at the top of a tab (folderId ''), or with no tab. */
export function moveThings(layout, things, ids, {folderId = '', tabId = ''} = {}) {
  const folder = folderId ? folderOf(layout, folderId) : null;
  if (folderId && !folder) throw new Error('No folder found.');
  if (!folder && tabId && !tabOf(layout, tabId)) throw new Error('No tab found.');
  const want = new Set(ids);
  let moved = 0;
  const out = copyThings(things).map(t => {
    if (!want.has(t.id)) return t;
    moved++;
    const next = {...t, folderId: folder?.id ?? '', tabId: folder ? folder.tabId : tabId};
    if (!next.folderId) delete next.folderId;
    if (!next.tabId) delete next.tabId;
    return next;
  });
  return {things: out, moved};
}
/** Reorders a Thing among the Things in its folder (GM order): dir -1 or +1. Re-numbers that folder's Things 10, 20, 30 ... */
export function shiftThing(layout, things, id, dir) {
  const me = things.find(t => t.id === id);
  if (!me) throw new Error('No Thing found.');
  const p = placementOf(layout, me);
  const sibs = things.filter(t => { const q = placementOf(layout, t); return q.tabId === p.tabId && q.folderId === p.folderId; }).sort(cmpOrder);
  const i = sibs.findIndex(t => t.id === id), j = i + (dir < 0 ? -1 : 1);
  if (j < 0 || j >= sibs.length) return things;
  const ids = sibs.map(t => t.id); [ids[i], ids[j]] = [ids[j], ids[i]];
  const rank = new Map(ids.map((tid, k) => [tid, (k + 1) * 10]));
  return copyThings(things).map(t => rank.has(t.id) ? {...t, order: rank.get(t.id)} : t);
}

// ---------- find or make a place by names (import, migration) ----------
/** The tab called `tabName` (made when missing and there is room) and the folders of `path` (made when missing, to MAX_DEPTH). */
export function ensurePath(layout, tabName, path = []) {
  let lay = layout, tabId = '';
  const tn = line(tabName, NAME_MAX);
  if (tn && !same(tn, 'All')) {
    const have = lay.tabs.find(t => same(t.name, tn));
    if (have) tabId = have.id;
    else if (lay.tabs.length < MAX_TABS) { const r = addTab(lay, tn); lay = r.layout; tabId = r.tab.id; }
  }
  let parentId = '';
  for (const raw of (Array.isArray(path) ? path : []).slice(0, MAX_DEPTH)) {
    const n = nameOf(raw, '');
    if (!n) break;
    const hit = childFolders(lay, parentId, tabId).find(f => same(f.name, n));
    if (hit) { parentId = hit.id; continue; }
    const r = addFolder(lay, {name: n, parentId, tabId}); lay = r.layout; parentId = r.folder.id;
  }
  return {layout: lay, tabId, folderId: parentId};
}

// ---------- the old `group` label ----------
/** Things whose `group` label has not been turned into a folder yet. */
export const groupCandidates = things => things.filter(t => t.group && !t.folderId && !t.organized);
/** What "Organize existing groups…" would do: {things, folders (new top-level folders), names}. Nothing is changed. */
export function planGroups(layout, things) {
  const cands = groupCandidates(things);
  const names = [...new Set(cands.map(t => t.group))];
  const fresh = names.filter(n => !childFolders(layout, '', '').some(f => same(f.name, n)));
  return {things: cands.length, folders: fresh.length, names};
}
/**
 * Turns each remaining `group` label into a top-level folder of that name (a Thing keeps its tab; no tab means the untabbed root). The `group` field stays as it
 * was, and the Thing is marked `organized`, so running it again changes nothing, even after the GM later deletes or renames the folder.
 */
export function applyGroups(layout, things) {
  let lay = layout, moved = 0;
  const out = copyThings(things);
  for (const t of out) {
    if (!t.group || t.folderId || t.organized) continue;
    const r = ensurePath(lay, tabOf(lay, t.tabId)?.name ?? '', [t.group]);
    lay = r.layout;
    if (r.folderId) { t.folderId = r.folderId; t.tabId = r.tabId; if (!t.tabId) delete t.tabId; moved++; }
    t.organized = true;
  }
  return {layout: lay, things: out, moved};
}

// ---------- search / filter / sort ----------
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', apos: "'", '#39': "'"};
/** Lower-case plain text of an HTML string, for searching. */
const stripHtml = html => String(html ?? '').replace(/<[^>]*>/g, ' ').replace(/&(#?\w+);/g, (m, e) => ENT[e] ?? m).replace(/\s+/g, ' ').trim().toLowerCase();
// Faster search: every search draw read the lore and item description of every Thing through three regex passes. The result depends only on the text, so it is kept
// by the text itself (it can never be stale) and the memory is bounded: the whole memo is dropped when it passes PLAIN_MEMO_MAX entries.
const PLAIN_MEMO_MAX = 1500, plainMemo = new Map();
export const plainText = html => {
  const raw = String(html ?? '');
  if (raw.length < 40) return stripHtml(raw);
  let out = plainMemo.get(raw);
  if (out === undefined) { if (plainMemo.size >= PLAIN_MEMO_MAX) plainMemo.clear(); plainMemo.set(raw, out = stripHtml(raw)); }
  return out;
};
export const norm = q => String(q ?? '').trim().toLowerCase();
/** Does the player view match the search? Name, folder and tab names, group, lore and item description; an unidentified card matches on its label only. */
export function viewMatches(view, q) {
  const s = norm(q);
  if (!s) return true;
  if (view.unidentified) return String(view.name ?? '').toLowerCase().includes(s);
  return [view.name, view.tab, ...(view.folderPath ?? []), view.group, plainText(view.lore), plainText(view.itemDescription)].some(x => String(x ?? '').toLowerCase().includes(s));
}
/** The GM's search: name, group, tab and folder names, lore, teaser, label and what players read. */
export function recordMatches(layout, thing, q) {
  const s = norm(q);
  if (!s) return true;
  const p = placementOf(layout, thing);
  return [thing.name, thing.group, p.tab, ...p.folderPath, plainText(thing.lore), thing.teaser, thing.unidentifiedLabel, plainText(thing.published?.itemDescription)]
    .some(x => String(x ?? '').toLowerCase().includes(s));
}
/** `text` escaped, with each search match inside <mark>. */
export function markText(text, q) {
  const raw = String(text ?? ''), s = norm(q), e = v => v.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  if (!s) return e(raw);
  let out = '', i = 0; const low = raw.toLowerCase();
  for (let at = low.indexOf(s); at >= 0; at = low.indexOf(s, i)) { out += e(raw.slice(i, at)) + `<mark>${e(raw.slice(at, at + s.length))}</mark>`; i = at + s.length; }
  return out + e(raw.slice(i));
}
const byName = (a, b) => String(a.name).localeCompare(String(b.name));
/** A comparer for items of either side: `name`, `updated` (newest first; a player's `at`, the GM's `updatedAt`), or `manual` (GM order). */
export function itemComparer(sort) {
  if (sort === 'updated') return (a, b) => (Number(b.at ?? b.updatedAt) || 0) - (Number(a.at ?? a.updatedAt) || 0) || byName(a, b);
  if (sort === 'manual') return (a, b) => String(a.sortKey || '~').localeCompare(String(b.sortKey || '~')) || cmpOrder(a, b);
  return byName;
}

// ---------- trees (the same node shape for the GM and for players) ----------
// node: {kind: 'folder' | 'tab', id, name, depth, folderId?, tabId?, children: [node], items: [item], total}
const node = (kind, id, name, depth, extra = {}) => ({kind, id, name, depth, children: [], items: [], total: 0, ...extra});
const count = n => { n.total = n.items.length + n.children.reduce((s, c) => s + count(c), 0); return n.total; };
/**
 * The GM's tree. tab: 'all' (the untabbed tree, then one branch per tab), '' (untabbed only) or a tab id. `keep(thing)` filters Things; when `filtered`, folders that
 * end up empty are pruned. Items: the records, sorted by `sort` (name | updated | manual).
 */
export function buildGmTree(layout, things, {tab = 'all', sort = 'name', keep = () => true, filtered = false} = {}) {
  const cmp = itemComparer(sort);
  const place = new Map(things.map(t => [t.id, placementOf(layout, t)]));
  const folderNode = (f, depth, tabId) => {
    const n = node('folder', f.id, f.name, depth, {folderId: f.id, tabId});
    n.items = things.filter(t => place.get(t.id).folderId === f.id && keep(t)).sort(cmp);
    n.children = childFolders(layout, f.id, tabId).map(c => folderNode(c, depth + 1, tabId));
    return n;
  };
  const section = (tabId, kind, id, name) => {
    const n = node(kind, id, name, 0, {tabId});
    n.items = things.filter(t => { const p = place.get(t.id); return p.tabId === tabId && !p.folderId && keep(t); }).sort(cmp);
    n.children = childFolders(layout, '', tabId).map(f => folderNode(f, 1, tabId));
    return n;
  };
  const prune = n => { n.children = n.children.filter(c => prune(c) > 0); return count(n); };
  const sortFolders = n => { if (sort === 'name') n.children.sort(byName); n.children.forEach(sortFolders); };
  const root = section(tab === 'all' ? '' : tab, 'tab', 'root', '');
  if (tab === 'all') for (const t of layout.tabs) root.children.push(section(t.id, 'tab', `tab:${t.id}`, t.name));
  root.children.forEach(c => { if (c.kind === 'folder') sortFolders({children: [c]}); else sortFolders(c); });
  if (tab === 'all') root.children = [...root.children.filter(c => c.kind === 'folder').sort(sort === 'name' ? byName : () => 0), ...root.children.filter(c => c.kind === 'tab')];
  if (filtered) { root.children = root.children.filter(c => prune(c) > 0); count(root); } else count(root);
  return root;
}

/** Placement of a player view: {tab, path, sortKey}. A snapshot from before 0.55.0 only has `group`, which acts as a one-level folder. */
export function viewPlace(view) {
  const path = (Array.isArray(view.folderPath) && view.folderPath.length ? view.folderPath : view.group ? [view.group] : []).map(x => line(x, NAME_MAX)).filter(Boolean).slice(0, MAX_DEPTH);
  return {tab: view.unidentified ? '' : line(view.tab, NAME_MAX), path: view.unidentified ? [] : path, sortKey: String(view.sortKey ?? '')};
}
/** The tabs a player gets: only those holding at least one view that passes `keep`, in the GM's order. [{name, count}] (All excluded). */
export function playerTabs(views, keep = () => true) {
  const by = new Map();
  for (const v of views) {
    const p = viewPlace(v);
    if (!p.tab || !keep(v)) continue;
    const e = by.get(p.tab) ?? {name: p.tab, count: 0, key: p.sortKey || '~'};
    e.count++; if ((p.sortKey || '~') < e.key) e.key = p.sortKey || '~';
    by.set(p.tab, e);
  }
  return [...by.values()].sort((a, b) => a.key.localeCompare(b.key) || a.name.localeCompare(b.name)).map(({name, count}) => ({name, count}));
}
/** Every folder path a player can pick in the folder filter: ["Lanterns", "Lanterns / Spare"]. Built only from the views passed in. */
export function playerFolders(views, tab = 'all') {
  const set = new Set();
  for (const v of views) {
    const p = viewPlace(v);
    if (tab !== 'all' && p.tab !== tab) continue;
    for (let i = 1; i <= p.path.length; i++) set.add(p.path.slice(0, i).join(' / '));
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}
/**
 * A player's tree from their own views. tab: 'all' or a tab name. folder: '' or "A / B" (shows that folder only). keep(view) filters (search).
 * Folders exist only because a visible view sits in them.
 */
export function buildPlayerTree(views, {tab = 'all', folder = '', sort = 'name', keep = () => true} = {}) {
  const cmp = itemComparer(sort);
  const root = node('tab', 'root', '', 0);
  const tabs = new Map();
  const tabNode = name => { if (!tabs.has(name)) tabs.set(name, node('tab', `tab:${name}`, name, 0, {key: '~'})); return tabs.get(name); };
  const entries = [];
  for (const v of views) {
    const p = viewPlace(v);
    if ((tab !== 'all' && p.tab !== tab) || !keep(v)) continue;
    if (folder && p.path.join(' / ') !== folder && !p.path.join(' / ').startsWith(`${folder} / `)) continue;
    entries.push({v, p});
  }
  for (const {v, p} of entries) {
    let cur = tab === 'all' && p.tab ? tabNode(p.tab) : root;
    if (cur !== root && p.sortKey && p.sortKey < cur.key) cur.key = p.sortKey;
    const base = 0;
    p.path.forEach((name, i) => {
      const id = `${cur.id}/${name}`;
      let child = cur.children.find(c => c.id === id);
      if (!child) { child = node('folder', id, name, base + i + 1, {key: p.sortKey}); cur.children.push(child); }
      if (p.sortKey && (!child.key || p.sortKey < child.key)) child.key = p.sortKey;
      cur = child;
    });
    cur.items.push({...v, sortKey: p.sortKey});
  }
  const orderTabs = [...tabs.values()].sort((a, b) => String(a.key).localeCompare(String(b.key)) || a.name.localeCompare(b.name));
  const order = n => {
    n.items.sort(cmp);
    if (n.kind === 'folder' || n.kind === 'tab') n.children.sort((a, b) => (sort === 'manual' && a.kind === 'folder' ? String(a.key ?? '').localeCompare(String(b.key ?? '')) : 0) || byName(a, b));
    n.children.forEach(order);
  };
  order(root);
  if (tab === 'all') root.children.push(...orderTabs.map(t => { order(t); return t; }));
  count(root);
  return root;
}

// ---------- export / import (name based, so a file works in any world) ----------
/** The optional `things_layout` block of an export: tabs in order and every folder as {tab, path}. null when there is nothing to say. */
export function exportLayoutBlock(layout) {
  if (!layout.tabs.length && !layout.folders.length) return null;
  return {schema: LAYOUT_SCHEMA, tabs: layout.tabs.map(t => t.name),
    folders: layout.folders.map(f => ({tab: tabOf(layout, f.tabId)?.name ?? '', path: folderChain(layout, f.id).map(x => x.name)}))};
}
/** Applies an imported `things_layout` block (missing tabs and folders are made; nothing is renamed or removed). */
export function importLayoutBlock(layout, block) {
  let lay = layout;
  if (!block || typeof block !== 'object') return lay;
  for (const n of (Array.isArray(block.tabs) ? block.tabs : []).slice(0, MAX_TABS)) lay = ensurePath(lay, n, []).layout;
  for (const f of (Array.isArray(block.folders) ? block.folders : []).slice(0, 500)) if (f && typeof f === 'object') lay = ensurePath(lay, f.tab, f.path).layout;
  return lay;
}

// ---------- Move to… ----------
/**
 * The places a Move to… dialog offers: [{value, label}]. 't:' is "no tab" (the top of All), 't:<tabId>' the top of a tab, 'f:<folderId>' a folder.
 * exclude: a folder being moved (it and its folders are not offered); height: how many levels the moved folder tree needs (0 for Things).
 */
export function moveDestinations(layout, {exclude = '', height = 0} = {}) {
  const banned = exclude ? descendantFolderIds(layout, exclude) : new Set();
  const out = [{value: 't:', label: 'No tab (top level of All)'}];
  const folders = (parentId, tabId, prefix) => {
    for (const f of childFolders(layout, parentId, tabId)) {
      if (banned.has(f.id)) continue;
      const label = [prefix, f.name].filter(Boolean).join(' / ');
      if (!height || folderDepth(layout, f.id) + height <= MAX_DEPTH) out.push({value: `f:${f.id}`, label});
      folders(f.id, tabId, label);
    }
  };
  folders('', '', '');
  for (const t of layout.tabs) { out.push({value: `t:${t.id}`, label: `${t.name} (top level)`}); folders('', t.id, t.name); }
  return out;
}
/** A moveDestinations value as {folderId, tabId}. Anything unknown is the top level of All. */
export function parseDestination(layout, value) {
  const [kind, id] = String(value ?? '').split(/:(.*)/s);
  if (kind === 'f' && folderOf(layout, id)) return {folderId: id, tabId: folderOf(layout, id).tabId};
  if (kind === 't' && tabOf(layout, id)) return {folderId: '', tabId: id};
  return {folderId: '', tabId: ''};
}
