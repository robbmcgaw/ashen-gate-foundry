/**
 * Codex > Things tab (0.52.0): the GM list + editor beside it, and the players' lore cards. One controller per Codex window.
 * It draws strings and handles `thing-*` actions; the window (app.mjs) owns render(), scroll and focus restore (keep-view.mjs) and the discard question.
 * Everything it changes goes through api.things, which re-checks who may do it.
 */
import {MODULE_ID, esc, clone} from './model.mjs';
import {THING_STATES, THING_STATE_LABELS, THING_SHOW_DEFAULTS, DEFAULT_THING_IMG, UNIDENTIFIED_THING_IMG, DEFAULT_UNIDENTIFIED_THING_LABEL, sanitizeLore, loreForEditor,
  thingView, itemAccess, duplicateItemMessage} from './things.mjs';
import {THING_SORTS, MAX_DEPTH, MAX_TABS, buildGmTree, buildPlayerTree, playerTabs, playerFolders, viewMatches, viewPlace, recordMatches, markText, norm, descendantFolderIds, folderChain,
  folderDepth, folderHeight, folderOf, tabOf, moveDestinations, parseDestination, placeLabel} from './things-layout.mjs';
import {treeHtml, treeBoxHtml, bindTree, openKey, TREE_CLASS, DRAG_THING, DRAG_FOLDER} from './things-tree-ui.mjs';
import {enrichIn} from './rich-html.mjs';
import {askShowTo, showSummary} from './show-dialog.mjs';
import {fold, bindFolds, uiState, subTabs, tabPanelAttrs, bindTablist} from './ag-html.mjs';
import {confirmDanger, confirmDialog, formDialog, promptText, guardDirty} from './ag-dialogs.mjs';
import {readDrop, resolveItemDrop} from './ag-item-drop.mjs';

const api = () => game.modules.get(MODULE_ID)?.api;
const things = () => api().things;
const STATE_ICONS = {hidden: 'fa-solid fa-eye-slash', unidentified: 'fa-solid fa-circle-question', revealed: 'fa-solid fa-eye'};
/** 0.63.0: a row's state is a text badge, in the same tones as a person's "who knows" badge (Revealed like Whole party, Hidden plain). */
const STATE_TONES = {hidden: '', unidentified: ' ag-badge--accent', revealed: ' ag-badge--ok'};
/** True when Foundry's rich text editor element (<prose-mirror>, V13+) is there. Otherwise the lore is a plain textarea. */
export const richEditorAvailable = () => { try { return !!globalThis.customElements?.get?.('prose-mirror'); } catch { return false; } };
/**
 * 0.54.0: Things lore is player-facing, so the rich editor must not offer its Secret block (GM-only text does not belong in a player card, and the sanitizer would
 * strip it anyway). Hides every control inside the editor that inserts one: Foundry labels it `data-action="secret"` and "Secret". Returns how many it hid.
 * Safe on any element (no DOM, no controls: 0); calling it again is harmless.
 */
export function hideSecretControl(root) {
  let n = 0;
  try {
    const hit = el => {
      const bits = [el.getAttribute?.('data-action'), el.getAttribute?.('data-tooltip'), el.getAttribute?.('aria-label'), el.getAttribute?.('title'), el.getAttribute?.('data-secret') != null ? 'secret' : '', el.dataset?.action];
      if (bits.some(b => /^secret$/i.test(String(b ?? '').trim()) || /^editor\.secret$/i.test(String(b ?? '').trim()))) return true;
      return /^(button|li)$/i.test(el.tagName ?? '') && !el.children?.length && /^secret$/i.test(String(el.textContent ?? '').trim());
    };
    for (const el of root?.querySelectorAll?.('[data-action], [data-tooltip], [aria-label], [title], [data-secret], menu li, button') ?? []) {
      if (!hit(el)) continue;
      if (el.hidden !== true) n++;
      el.hidden = true; el.setAttribute?.('hidden', ''); el.setAttribute?.('aria-hidden', 'true'); if (el.style) el.style.display = 'none';
      if (el.tabIndex !== undefined && el.tabIndex !== -1) { try { el.tabIndex = -1; } catch { /* ignore */ } }
    }
  } catch { /* the editor keeps its menu; the sanitizer still strips secret blocks */ }
  return n;
}
/** Keeps the Secret control hidden while the editor builds and rebuilds its menu (dropdowns draw on first open). */
export function watchSecretControl(editor) {
  hideSecretControl(editor);
  try {
    const M = globalThis.MutationObserver;
    if (!M) return null;
    const mo = new M(() => hideSecretControl(editor));
    mo.observe(editor, {childList: true, subtree: true});
    return mo;
  } catch { return null; }
}
const NAV_KEYS = /^(Arrow|Page|Home$|End$|Tab$|Shift$|Control$|Alt$|Meta$|Escape$|CapsLock$|F\d)/;
/** An edit in the rich editor that may fire no input event: a toolbar button (bold, lists ...), a typed key, paste or drop. */
export const editorEdit = ev => ev?.type === 'click' ? !!ev.target?.closest?.('button, [data-action], menu li') : ev?.type === 'keyup' ? !NAV_KEYS.test(String(ev.key ?? '')) : true;
const setPath = (obj, path, value) => { const keys = path.split('.'); const last = keys.pop(); let o = obj; for (const k of keys) o = o[k] ??= {}; o[last] = value; };
const OWN_TYPES = new Set(['AshenGateLocation', 'AshenGateLocationMove', 'AshenGateReorder', DRAG_THING, DRAG_FOLDER]);
const worldPlayers = () => [...(game.users ?? [])].filter(u => u?.id && !u.isGM).sort((a, b) => String(a.name).localeCompare(String(b.name)));
const itemName = uuid => { try { return globalThis.fromUuidSync?.(uuid)?.name ?? ''; } catch { return ''; } };
const mem = () => uiState(MODULE_ID);

export class ThingsPane {
  /** h: {btn, tip, mark, notifyError}: the window's small HTML helpers, so the buttons and tooltips are the same ones. */
  constructor(app, h) {
    this.app = app; this.h = h;
    // The search text is never remembered: a new window starts clean. The tab, sort, open folders and filter row are (per user, this device).
    this.query = ''; this.stateFilter = ''; this.audienceFilter = ''; this.folderFilter = ''; this.selectedId = null; this.draft = null;
    this.tabSel = mem().get('thingsTab', 'all'); this.sort = mem().get('thingsSort', 'name', THING_SORTS.map(s => s[0]));
    this.picking = false; this.picked = new Set(); this.focusKey = ''; this.pendingFocus = ''; this.shownIds = []; this.preparing = false;
    this.filtersOpen = mem().get('thingsFiltersOpen', false, [true, false]);
    this.guard = guardDirty({status: () => this.app.element?.querySelector?.('[data-editor="thing"] .ag-footer__status'), message: 'You have unsaved changes to this Thing.'});
  }
  get gm() { return game.user?.isGM === true; }
  /** The unsaved-changes flag. Reads the rich editor first, because a toolbar click can change the text without any input event. */
  get dirty() { this.syncEditor(); return this.guard.dirty; }
  /** All records this user may list: GM full records; a player the published copies. */
  list() { return things().list(); }

  // ---------- selection ----------
  select(id) {
    this.editorBase = null; this.editorTouched = false;
    const rec = id ? things().list().find(t => t.id === id) : null;
    this.selectedId = rec?.id ?? null;
    this.draft = rec ? clone(rec) : null;
    this.guard.markClean();
  }
  startNew() {
    this.selectedId = null; this.editorBase = null; this.editorTouched = false;
    this.draft = {id: '', name: '', img: '', group: '', lore: '', itemUuid: '', ...(this.tabSel !== 'all' ? {tabId: this.tabSel} : {}), showLink: true, show: {...THING_SHOW_DEFAULTS}, unidentifiedLabel: '', teaser: '', state: 'hidden', audience: {mode: 'everyone', userIds: []}, published: null};
    this.guard.markClean();
  }
  /**
   * Copies what was typed in the rich editor into the draft (and marks it unsaved). Only a value that differs from what the editor started with counts, so
   * the editor tidying the HTML it was given is never taken as an edit. No editor, or a value it cannot read: nothing happens.
   * 0.55.1: <prose-mirror> normalises the HTML a moment after the render, so the baseline read at render time can be stale. Until the person has done
   * something in the editor (`editorTouched`) a changed value is the editor tidying: it becomes the new baseline and is never counted as an edit.
   */
  syncEditor(el = this.app.element?.querySelector?.('prose-mirror[data-thing-lore]')) {
    if (!el || !this.draft) return false;
    let v = null;
    try { v = typeof el.value === 'string' ? el.value : null; } catch { v = null; }
    if (v === null || v === this.editorBase) return false;
    this.editorBase = v;
    if (!this.editorTouched) return false;
    if (v === this.draft.lore) return false;
    this.draft.lore = v; this.touch();
    return true;
  }
  /** After a render: scrolls the selected row into view the minimum distance (the window's own scroll positions are restored by keep-view). */
  revealSelected() {
    const row = this.app.element?.querySelector?.('.agl-list [aria-current="true"]');
    try { row?.scrollIntoView?.({block: 'nearest', inline: 'nearest'}); } catch { /* the row stays where it is */ }
  }
  touch() {
    this.guard.markDirty();
    const save = this.app.element?.querySelector?.('[data-thing-action="save"] span, [data-action="thing-save"] span');
    if (save) save.textContent = 'Save Changes •';
  }

  // ---------- HTML ----------
  html() { this.syncEditor(); return this.gm ? this.gmHtml() : this.playerHtml(); }
  empty(icon, title, text, action = '') {
    return `<div class="ag-empty"><i class="fa-solid ${icon}" aria-hidden="true"></i><p class="ag-empty__title">${esc(title)}</p><p class="ag-empty__text">${esc(text)}</p>${action}</div>`;
  }
  /**
   * A lore card from a player-safe view. `canOpen` decides the Open Item… button; a card reads fine without it. Parts the GM did not show are simply not there.
   * 0.55.0: the lore and item description are drawn as HTML (sanitized again here) and enriched on this client after the render (rich-html.mjs).
   */
  cardHtml(view, {canOpen = false, q = ''} = {}) {
    const {btn} = this.h;
    const title = q ? markText(view.name, q) : esc(view.name);
    if (view.unidentified) {
      return `<article class="ag-card agl-thing agl-thing--unidentified" data-thing="${esc(view.key)}">
      <header class="ag-card__head"><h3>${title}</h3></header>
      <div class="agl-thing__body"><img class="agl-thing__img" src="${UNIDENTIFIED_THING_IMG}" alt="" loading="lazy">
        <div class="agl-thing__lore agl-rich" data-rich>${view.teaser ? sanitizeLore(view.teaser) : '<p class="agl-hint">Nothing more is known about this yet.</p>'}</div></div></article>`;
    }
    const hasLore = 'lore' in view, lore = hasLore ? sanitizeLore(view.lore) : '', desc = view.itemDescription ? sanitizeLore(view.itemDescription) : '';
    const img = 'img' in view ? `<img class="agl-thing__img" src="${esc(view.img || DEFAULT_THING_IMG)}" alt="" loading="lazy">` : '';
    const body = (hasLore ? lore || (desc ? '' : '<p class="agl-hint">Nothing is written about this yet.</p>') : '') + (desc ? `<h4>About the item</h4>${desc}` : '');
    return `<article class="ag-card agl-thing" data-thing="${esc(view.key)}">
      <header class="ag-card__head"><h3>${title}</h3></header>
      <div class="agl-thing__body${img ? '' : ' agl-thing__body--noimg'}">${img}
        <div class="agl-thing__lore agl-rich" data-rich>${body}</div></div>
      ${canOpen ? `<footer class="agl-thing__foot">${btn('thing-open', 'Open Item…', {kind: 'sm', icon: 'fa-solid fa-up-right-from-square', data: {key: view.key}, title: `Open ${view.name} in Foundry`})}</footer>` : ''}
    </article>`;
  }
  canOpenView(v) { return !!v.itemUuid && itemAccess(v.itemUuid, game.user); }
  isOpen(id, force) { return force || mem().get(openKey(id), true) !== false; }

  // ---------- players ----------
  /** The players' tab ids are positions ('t0', 't1' ...) because a tab's name is the only thing a player holds. */
  playerTabIds(all) { return playerTabs(all).map((t, i) => ({id: `t${i}`, name: t.name})); }
  playerHtml() {
    const {btn, tip} = this.h;
    if (!things().playersCanSee()) {
      return `<div class="agl-things agl-things--cards" data-things="off">${this.empty('fa-lock', 'Things are turned off', 'Your GM has not opened Things to players. Ask them to switch on Players can see Things in GM Setup.')}</div>`;
    }
    const all = things().mine();
    if (this.focusKey) {
      const v = all.find(x => x.key === this.focusKey);
      if (v) { this.query = ''; this.folderFilter = ''; if (this.tabSel !== 'all' && viewPlace(v).tab !== this.tabSel) this.tabSel = 'all'; this.pendingFocus = this.focusKey; }
      this.focusKey = '';
    }
    const tabs = this.playerTabIds(all);
    if (this.tabSel !== 'all' && !tabs.some(t => t.name === this.tabSel)) this.tabSel = 'all';
    const q = this.query, searching = !!norm(q), keep = v => viewMatches(v, q);
    const counts = new Map(playerTabs(all, keep).map(t => [t.name, t.count]));
    const selId = this.tabSel === 'all' ? 'all' : tabs.find(t => t.name === this.tabSel).id;
    const tabsRow = tabs.length ? `<div id="agl-things-tabs">${subTabs({group: 'agl-things', label: 'Things sections', selected: selId,
      tabs: [{id: 'all', label: 'All', count: all.filter(keep).length}, ...tabs.map(t => ({id: t.id, label: t.name, count: counts.get(t.name) ?? 0}))]})}</div>` : '';
    const folders = playerFolders(all, this.tabSel);
    if (this.folderFilter && !folders.includes(this.folderFilter)) this.folderFilter = '';
    const root = buildPlayerTree(all, {tab: this.tabSel, folder: this.folderFilter, sort: this.sort, keep});
    const n = (this.folderFilter ? 1 : 0) + (this.sort !== 'name' ? 1 : 0);
    const filterRow = this.filtersOpen ? `<div class="ag-toolbar agl-filter-row" id="agl-things-filter-row">
        ${folders.length ? `<label class="ag-field ag-field--inline">Folder <select data-thing-filter="folder" aria-label="Filter by folder"><option value="">All folders</option>${folders.map(f => `<option value="${esc(f)}"${f === this.folderFilter ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></label>` : ''}
        <label class="ag-field ag-field--inline">Sort <select data-thing-filter="sort" aria-label="Sort things">${THING_SORTS.map(([v, l]) => `<option value="${v}"${v === this.sort ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        ${n ? btn('thing-clear', 'Clear filters', {kind: 'sm', icon: 'fa-solid fa-filter-circle-xmark'}) : ''}</div>` : '';
    const toolbar = `<div class="ag-toolbar agl-toolbar"><label class="ag-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="agl-things-search" placeholder="Search things" value="${esc(this.query)}" aria-label="Search things"></label>
      <button type="button" class="ag-chip" id="agl-things-filters-toggle" aria-pressed="${this.filtersOpen}" aria-expanded="${this.filtersOpen}" aria-controls="agl-things-filter-row"${tip('Filter by folder and change the order')}><i class="fa-solid fa-filter" aria-hidden="true"></i> Filters${n ? ` (${n})` : ''}</button>
      <span class="ag-toolbar__count" aria-live="polite">${searching ? `${root.total} ${root.total === 1 ? 'result' : 'results'}` : `${root.total} ${root.total === 1 ? 'thing' : 'things'}`}</span></div>${filterRow}`;
    const items = n => n.items.length ? `<div class="agl-thing__grid">${n.items.map(v => this.cardHtml(v, {canOpen: this.canOpenView(v), q})).join('')}</div>` : '';
    const tree = root.total ? treeBoxHtml(treeHtml(root, {isOpen: id => this.isOpen(id, searching), itemsHtml: items}))
      : !all.length ? this.empty('fa-gem', 'No things yet', "Your GM hasn't added anything to the Codex for you yet.")
        : this.empty('fa-filter', 'No results', searching ? 'No things match this search.' : 'Nothing is in this tab or folder.', btn('thing-clear', searching ? 'Clear search' : 'Clear filters', {kind: 'sm', icon: 'fa-solid fa-filter-circle-xmark'}));
    return `${tabsRow}<div class="agl-tabpanel" ${tabPanelAttrs('agl-things', selId)}>${toolbar}<div class="agl-things agl-things--cards" data-things="player">${tree}</div></div>`;
  }

  // ---------- GM ----------
  /** Keeps the selected tab and the folder filter real after tabs or folders changed. */
  fixSelection(layout) {
    if (this.tabSel !== 'all' && !layout.tabs.some(t => t.id === this.tabSel)) this.tabSel = 'all';
    if (this.folderFilter && !layout.folders.some(f => f.id === this.folderFilter)) this.folderFilter = '';
  }
  gmFilters() { return [this.stateFilter, this.audienceFilter, this.folderFilter, this.sort !== 'name' ? this.sort : ''].filter(Boolean).length; }
  gmHtml() {
    const {btn, tip} = this.h;
    const all = things().list(), layout = things().layout();
    this.fixSelection(layout);
    const q = this.query, inFolder = this.folderFilter ? descendantFolderIds(layout, this.folderFilter) : null;
    const keep = t => recordMatches(layout, t, q) && (!this.stateFilter || t.state === this.stateFilter) && (!this.audienceFilter || t.audience.mode === this.audienceFilter)
      && (!inFolder || inFolder.has(t.folderId));
    const filtered = !!(norm(q) || this.stateFilter || this.audienceFilter || this.folderFilter);
    const root = buildGmTree(layout, all, {tab: this.tabSel, sort: this.sort, keep, filtered});
    const shown = new Set(); const collect = n => { n.items.forEach(t => shown.add(t.id)); n.children.forEach(collect); }; collect(root);
    this.shownIds = [...shown];
    const tabCount = id => buildGmTree(layout, all, {tab: id, keep, filtered: true}).total;
    const selId = this.tabSel === 'all' ? 'all' : `t${layout.tabs.findIndex(t => t.id === this.tabSel)}`;
    const tabsRow = `<div id="agl-things-tabs">${subTabs({group: 'agl-things', label: 'Things sections', selected: selId,
      tabs: [{id: 'all', label: 'All', count: all.filter(keep).length}, ...layout.tabs.map((t, i) => ({id: `t${i}`, label: t.name, count: tabCount(t.id)}))]})}</div>`;
    const n = this.gmFilters();
    const folderOpts = layout.folders.map(f => ({id: f.id, label: folderChain(layout, f.id).map(x => x.name).join(' / ')})).sort((a, b) => a.label.localeCompare(b.label));
    const filterRow = this.filtersOpen ? `<div class="ag-toolbar agl-filter-row" id="agl-things-filter-row">
        <label class="ag-field ag-field--inline">State <select data-thing-filter="state" aria-label="Filter by state"><option value="">Any state</option>${THING_STATES.map(s => `<option value="${s}"${s === this.stateFilter ? ' selected' : ''}>${THING_STATE_LABELS[s]}</option>`).join('')}</select></label>
        <label class="ag-field ag-field--inline">Audience <select data-thing-filter="audience" aria-label="Filter by audience"><option value="">Anyone</option><option value="everyone"${this.audienceFilter === 'everyone' ? ' selected' : ''}>Everyone</option><option value="selected"${this.audienceFilter === 'selected' ? ' selected' : ''}>Chosen players</option></select></label>
        ${folderOpts.length ? `<label class="ag-field ag-field--inline">Folder <select data-thing-filter="folder" aria-label="Filter by folder"><option value="">All folders</option>${folderOpts.map(f => `<option value="${esc(f.id)}"${f.id === this.folderFilter ? ' selected' : ''}>${esc(f.label)}</option>`).join('')}</select></label>` : ''}
        <label class="ag-field ag-field--inline">Sort <select data-thing-filter="sort" aria-label="Sort things">${THING_SORTS.map(([v, l]) => `<option value="${v}"${v === this.sort ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        ${n ? btn('thing-clear', 'Clear filters', {kind: 'sm', icon: 'fa-solid fa-filter-circle-xmark'}) : ''}</div>` : '';
    const toolbar = `<div class="ag-toolbar agl-toolbar"><label class="ag-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="agl-things-search" placeholder="Search name, folder or text" value="${esc(this.query)}" aria-label="Search things"></label>
      <button type="button" class="ag-chip" id="agl-things-filters-toggle" aria-pressed="${this.filtersOpen}" aria-expanded="${this.filtersOpen}" aria-controls="agl-things-filter-row"${tip('Filter the list by state, audience and folder, and change the order')}><i class="fa-solid fa-filter" aria-hidden="true"></i> Filters${n ? ` (${n})` : ''}</button>
      <span class="ag-toolbar__count" aria-live="polite">Showing ${root.total} of ${all.length}</span>
      <div class="ag-toolbar__end">${btn('thing-new', 'Add Thing…', {icon: 'fa-solid fa-plus', title: 'Pick an item, or start a lore card with no item. You can also drop an item on this tab.'})}</div></div>${filterRow}`;
    const rootTab = this.tabSel === 'all' ? '' : this.tabSel;
    const body = root.total || (!filtered && (root.children.length || layout.tabs.length))
      ? `<div class="${TREE_CLASS}" data-drop-tab="${esc(rootTab)}" data-drop-folder="">${treeHtml(root, {isOpen: id => this.isOpen(id, filtered), itemsHtml: n => this.itemsHtml(n, {q, shift: this.sort === 'manual' && !filtered}),
        tools: n => this.nodeTools(n, layout), dropAttrs: n => `data-drop-tab="${esc(n.tabId ?? '')}" data-drop-folder="${n.kind === 'folder' ? esc(n.id) : ''}"`,
        dragAttrs: n => n.kind === 'folder' ? `draggable="true" data-drag-folder="${esc(n.id)}"` : '', alwaysItems: false})}</div>`
      : all.length ? this.empty('fa-filter', 'Nothing matches', 'No things match this search and these filters.', btn('thing-clear', 'Clear filters', {kind: 'sm', icon: 'fa-solid fa-filter-circle-xmark'}))
        : this.empty('fa-gem', 'No things yet', 'Drop an item here, or choose Add Thing…. Players see a Thing only after you reveal it.', btn('thing-new', 'Add Thing…', {kind: 'sm', icon: 'fa-solid fa-plus'}));
    const emptyTab = this.tabSel !== 'all' && !root.total && !filtered ? '<p class="agl-hint">This tab is empty. Add a folder, or use Move to… to put Things in it.</p>' : '';
    return `${tabsRow}<div class="agl-tabpanel" ${tabPanelAttrs('agl-things', selId)}>${toolbar}<div class="agl-things ag-split agl-body" data-things="gm" data-thing-drop="add">
      <aside class="agl-list ag-split__list">${this.organizeHtml(all)}${this.bulkBarHtml()}${body}${emptyTab}<p class="agl-hint">Drop an item on this tab to add it as a Thing. Drag a Thing onto a folder to move it, or use Move to….</p></aside>
      <section class="agl-detail ag-split__detail">${this.editorHtml()}</section></div></div>`;
  }
  organizeHtml(all) {
    const {btn} = this.h;
    return `<div class="agl-organize ag-cluster" role="group" aria-label="Organize things">
      ${btn('thing-folder-new', 'New folder…', {kind: 'sm', icon: 'fa-solid fa-folder-plus', data: {parent: '', tab: this.tabSel === 'all' ? '' : this.tabSel}, title: this.tabSel === 'all' ? 'Make a folder at the top level' : 'Make a folder at the top of this tab'})}
      ${btn('thing-tabs', 'Manage tabs…', {kind: 'sm', icon: 'fa-solid fa-layer-group', title: 'Add, rename, reorder or delete the tabs under Things'})}
      <button type="button" class="ag-btn ag-btn--sm" data-action="thing-pick-mode" aria-pressed="${this.picking}"><i class="fa-solid fa-square-check" aria-hidden="true"></i><span>${this.picking ? 'Done selecting' : 'Select…'}</span></button>
      ${this.publishAllHtml(all)}</div>`;
  }
  nodeTools(n, layout) {
    const {btn} = this.h, id = n.id;
    if (n.kind === 'tab') return n.tabId ? btn('thing-folder-new', '', {kind: 'sm ghost', icon: 'fa-solid fa-folder-plus', title: `New folder in ${n.name}…`, data: {parent: '', tab: n.tabId}}) : '';
    const deep = folderDepth(layout, id) >= MAX_DEPTH;
    return `<span class="agl-ttools" role="group" aria-label="Folder ${esc(n.name)}">
      ${deep ? '' : btn('thing-folder-new', '', {kind: 'sm ghost', icon: 'fa-solid fa-folder-plus', title: `New folder inside ${n.name}…`, data: {parent: id, tab: n.tabId ?? ''}})}
      ${btn('thing-folder-rename', '', {kind: 'sm ghost', icon: 'fa-solid fa-pen', title: `Rename ${n.name}…`, data: {id}})}
      ${btn('thing-folder-move', '', {kind: 'sm ghost', icon: 'fa-solid fa-folder-tree', title: `Move ${n.name} to…`, data: {id}})}
      ${this.sort === 'name' ? '' : `${btn('thing-folder-shift', '', {kind: 'sm ghost', icon: 'fa-solid fa-arrow-up', title: `Move ${n.name} up`, data: {id, dir: -1}})}${btn('thing-folder-shift', '', {kind: 'sm ghost', icon: 'fa-solid fa-arrow-down', title: `Move ${n.name} down`, data: {id, dir: 1}})}`}
      ${btn('thing-folder-delete', '', {kind: 'sm ghost danger', icon: 'fa-solid fa-trash', title: `Delete ${n.name}…`, data: {id}})}</span>`;
  }
  itemsHtml(n, {q = '', shift = false} = {}) {
    return n.items.length ? `<ul class="agl-titems ag-rows">${n.items.map(t => this.rowHtml(t, {q, shift})).join('')}</ul>` : '';
  }
  publishAllHtml(all) {
    const n = all.filter(t => t.unpublished).length;
    const b = this.h.btn('thing-publish-all', 'Publish all changes…', {kind: 'sm', icon: 'fa-solid fa-bullhorn', title: n ? `Show players the saved changes of ${n} ${n === 1 ? 'thing' : 'things'}` : 'Nothing to publish: players already see every saved change'});
    return n ? b : b.replace('<button ', '<button disabled aria-disabled="true" ');
  }
  bulkBarHtml() {
    if (!this.picking) return '';
    const {btn} = this.h, n = this.picked.size, off = n ? '' : ' disabled aria-disabled="true"';
    const b = (action, label, opts) => btn(action, label, {kind: 'sm', ...opts}).replace('<button ', `<button${off} `);
    return `<div class="agl-bulkbar" role="group" aria-label="Selected things"><span class="agl-bulkbar__n" role="status" aria-live="polite">${n} selected</span>
      ${btn('thing-pick-all', 'Select all shown', {kind: 'sm ghost'})}${btn('thing-pick-none', 'Clear selection', {kind: 'sm ghost'})}
      ${b('thing-bulk-move', 'Move to folder…', {icon: 'fa-solid fa-folder-tree'})}${b('thing-bulk-show', 'Show to Players', {icon: 'fa-solid fa-bullseye'})}
      ${b('thing-bulk-hide', 'Hide', {icon: 'fa-solid fa-eye-slash'})}${b('thing-bulk-delete', 'Delete…', {icon: 'fa-solid fa-trash', kind: 'danger sm'})}</div>`;
  }
  rowHtml(t, {q = '', shift = false} = {}) {
    const {mark, tip, btn} = this.h, selected = t.id === this.selectedId, picked = this.picked.has(t.id);
    return `<li class="agl-titem" data-id="${esc(t.id)}" ${this.picking ? '' : `draggable="true" data-drag-thing="${esc(t.id)}"`}>
      ${this.picking ? `<label class="agl-pick"><input type="checkbox" data-thing-pick="${esc(t.id)}" ${picked ? 'checked' : ''}><span class="ag-sr-only">Select ${esc(t.name)}</span></label>` : ''}
      <button type="button" class="ag-row agl-row agl-tnav agl-prow__row${selected ? ' is-selected' : ''}"${selected ? ' aria-current="true"' : ''} data-action="thing-select" data-id="${esc(t.id)}">
      <img class="agl-portrait agl-portrait--sq" src="${esc(t.img || DEFAULT_THING_IMG)}" alt="" loading="lazy">
      <span class="ag-row__main agl-prow__main"><span class="ag-row__title agl-row__name">${q ? markText(t.name, q) : esc(t.name)}</span>
        <span class="agl-prow__chips"><span class="ag-badge${STATE_TONES[t.state] ?? ''}"><i class="${STATE_ICONS[t.state]}" aria-hidden="true"></i> ${esc(THING_STATE_LABELS[t.state])}</span>${t.audience.mode === 'selected' ? '<span class="ag-badge">Chosen players</span>' : ''}${t.itemUuid ? mark('fa-solid fa-link', 'Linked to an item') : ''}${t.unpublished ? `<span class="agl-dot"${tip('Saved changes not published yet')} aria-hidden="true"></span><span class="ag-sr-only">Saved changes not published yet</span>` : ''}</span></span></button>
      ${shift ? `${btn('thing-shift', '', {kind: 'sm ghost', icon: 'fa-solid fa-arrow-up', title: `Move ${t.name} up`, data: {id: t.id, dir: -1}})}${btn('thing-shift', '', {kind: 'sm ghost', icon: 'fa-solid fa-arrow-down', title: `Move ${t.name} down`, data: {id: t.id, dir: 1}})}` : ''}</li>`;
  }

  audienceHtml(d) {
    const a = d.audience, ids = new Set(a.userIds), players = worldPlayers();
    const radio = (mode, label) => `<label class="ag-field ag-field--inline agl-switch"><input type="radio" name="agl-thing-audience" data-thing-audience="mode" value="${mode}" ${a.mode === mode ? 'checked' : ''}> ${label}</label>`;
    const list = a.mode !== 'selected' ? '' : players.length ? `<ul class="ag-list agl-entries agl-audience">${players.map(u => `<li><label class="ag-field ag-field--inline agl-switch"><input type="checkbox" data-thing-audience="user" value="${esc(u.id)}" ${ids.has(u.id) ? 'checked' : ''}> ${esc(u.character?.name ? `${u.name} (${u.character.name})` : u.name)}</label></li>`).join('')}</ul>`
      : '<p class="agl-hint">No player accounts in this world yet.</p>';
    return `<section class="ag-card agl-section"><header class="ag-card__head"><h3>Who Can See It</h3>${d.id ? this.h.NOW : '<span class="agl-hint">Saved with Save Changes</span>'}</header>
      <div class="ag-cluster" role="radiogroup" aria-label="Who can see this thing">${radio('everyone', 'Everyone')}${radio('selected', 'Chosen players')}</div>${list}
      ${a.mode === 'selected' ? `<label class="ag-field ag-field--inline agl-switch"><input type="checkbox" data-thing-audience="others" ${a.othersUnidentified ? 'checked' : ''}> Everyone else sees it as unidentified</label>
      <p class="agl-hint">Players you did not pick see only this Thing's unidentified label and teaser, never its name, image, group, lore or item; they cannot open the real card. A Hidden Thing still shows nobody anything.</p>` : ''}
      <p class="agl-hint">${a.mode === 'selected' ? `Only ticked players get this card, even a single player, and only while it is Unidentified or Revealed. ${a.othersUnidentified ? 'Everyone else sees only the unidentified card.' : 'Everyone else sees nothing, exactly as if it were Hidden.'}` : 'Every player gets this card once it is Unidentified or Revealed.'}</p></section>`;
  }

  /** The card players currently hold for this draft (its last published copy), or null. */
  previewView(d) {
    const label = this.worldLabel();
    const v = thingView(d, {label});
    if (v) return v;
    if (!d.published || !d.key) return null;
    return thingView({...d, state: d.published.unidentified ? 'unidentified' : 'revealed'}, {label});
  }
  worldLabel() { try { return String(game.settings.get(MODULE_ID, 'unidentifiedThingLabel') || '').trim() || DEFAULT_UNIDENTIFIED_THING_LABEL; } catch { return DEFAULT_UNIDENTIFIED_THING_LABEL; } }
  /** The lore field: Foundry's rich text editor when it exists, else a plain textarea (the same text, saved the same way). */
  loreFieldHtml(d) {
    const hint = '<p class="agl-hint">Players read this once the Thing is Revealed and Published. Formatting (paragraphs, headings, bold, italics, lists, tables, quotes, links, images, content links) is kept. Scripts, secret blocks and anything unsafe are removed when you save, and the editor has no Secret button.</p>';
    if (richEditorAvailable()) {
      return `<div class="ag-field agl-field agl-lore" role="group" aria-labelledby="agl-thing-lore-label"><span id="agl-thing-lore-label" class="agl-lore__label">Lore</span>
        <prose-mirror class="agl-thing__editor" id="agl-thing-lore" name="lore" data-thing-lore value="${esc(loreForEditor(d.lore))}"></prose-mirror>${hint}</div>`;
    }
    return `<div class="ag-field agl-field"><label for="agl-thing-lore">Lore</label><textarea id="agl-thing-lore" rows="9" data-thing-bind="lore" placeholder="What the party can look up about this. Blank lines make paragraphs.">${esc(d.lore)}</textarea>${hint}</div>`;
  }
  /** "What they see": one switch per part of a Revealed Thing. A part that is off is not sent to players. */
  showHtml(d) {
    const linked = !!d.itemUuid;
    const sw = (bind, label, on, {needsItem = false} = {}) => `<label class="ag-field ag-field--inline agl-switch"><input type="checkbox" data-thing-bind="${bind}" ${on ? 'checked' : ''}${needsItem && !linked ? ' disabled' : ''}> ${label}</label>`;
    return `<section class="ag-card agl-section"><header class="ag-card__head"><h3>What They See</h3></header>
      <p class="agl-hint">When the Thing is Revealed, players see its name and the parts ticked here. A part that is off is not sent to them at all.</p>
      <div class="ag-cluster agl-shows" role="group" aria-label="What players see">${sw('show.img', 'Image', d.show.img)}${sw('show.group', 'Folder', d.show.group)}${sw('show.lore', 'Lore', d.show.lore)}
        ${sw('show.itemDescription', 'Item description', d.show.itemDescription, {needsItem: true})}${sw('showLink', 'Open Item', d.showLink, {needsItem: true})}</div>
      <p class="agl-hint">Folder shows the Thing's own tab and folder names, so players can browse (never the other folders). ${linked ? 'Item description shows the linked item\'s description as it is when you publish, keeping its formatting (GM-only secret blocks left out). Open Item adds an Open Item… button, and a player gets it only when Foundry lets them view the item.' : 'Item description and Open Item need a linked item.'}</p></section>`;
  }
  /** What players see while the Thing is Unidentified: a label and an optional teaser, nothing else. */
  unidentifiedHtml(d) {
    return `<section class="ag-card agl-section"><header class="ag-card__head"><h3>While Unidentified</h3></header>
      <div class="ag-field agl-field"><label for="agl-thing-unid">Unidentified label</label><input type="text" id="agl-thing-unid" data-thing-bind="unidentifiedLabel" maxlength="80" value="${esc(d.unidentifiedLabel)}" placeholder="${esc(this.worldLabel())} (world default)"></div>
      <div class="ag-field agl-field"><label for="agl-thing-teaser">Teaser</label><textarea id="agl-thing-teaser" rows="2" data-thing-bind="teaser" placeholder="Optional, e.g. A bundle wrapped in oilcloth.">${esc(d.teaser)}</textarea></div>
      <p class="agl-hint">Players see only the label and the teaser, never the name, image, group, lore or item. Save Changes, then Publish to update what they see.</p></section>`;
  }

  editorHtml() {
    const d = this.draft, {btn, tip} = this.h;
    if (!d) return this.empty('fa-gem', 'No thing selected', 'Pick one from the list, or choose Add Thing….');
    const linkName = d.itemUuid ? itemName(d.itemUuid) : '';
    const link = d.itemUuid
      ? `<p>${linkName ? `Linked to <strong>${esc(linkName)}</strong>.` : 'The linked item is no longer available. The card still works without it.'}</p>`
      : '<p class="agl-hint">No item linked: this is a lore card only.</p>';
    const STATE_TIPS = {hidden: 'Withdraw it from players at once', unidentified: 'Players see only the label and teaser', revealed: 'Reveal and publish the saved content'};
    const stateBar = d.id ? `<div class="ag-segmented agl-state" role="group" aria-label="What players see">${THING_STATES.map(st => `<button type="button" aria-pressed="${d.state === st}" data-action="thing-state" data-state="${st}"${
      tip(d.state === st ? `${THING_STATE_LABELS[st]} (current)` : STATE_TIPS[st])}><i class="${STATE_ICONS[st]}" aria-hidden="true"></i> ${THING_STATE_LABELS[st]}</button>`).join('')}</div>` : '';
    const pv = d.id ? this.previewView(d) : null;
    const card = pv ? fold({key: 'thing-card', title: 'Player card', hint: d.unpublished ? 'Players see an older version' : '', body: this.cardHtml(pv, {canOpen: false})}) : '';
    return `<form class="agl-editor" data-editor="thing" autocomplete="off" onsubmit="return false">
      <header class="agl-editor__head"><h2 class="agl-editor__title">${esc(d.name || 'New thing')}</h2>${stateBar}</header>
      <div class="ag-cluster agl-actions">
        ${d.id ? btn('thing-show', 'Show to Players', {kind: 'sm', icon: 'fa-solid fa-bullseye', title: 'Opens this Thing in the Codex window of the players you choose'}) : ''}
        ${d.id && d.itemUuid ? btn('thing-open-gm', 'Open Item…', {kind: 'sm', icon: 'fa-solid fa-up-right-from-square'}) : ''}
        ${d.id ? btn('thing-duplicate', 'Duplicate thing…', {kind: 'sm', icon: 'fa-solid fa-copy', title: 'Make a Hidden copy of the name, image, group, lore and choices, without the item link (an item can be in the Codex only once)'}) : ''}
        ${d.id ? btn('thing-delete', 'Delete thing…', {kind: 'danger sm', icon: 'fa-solid fa-trash'}) : ''}
        ${d.id && d.state !== 'hidden' ? btn('thing-publish', 'Publish', {kind: 'sm', icon: 'fa-solid fa-bullhorn', title: 'Save, then show players the current content'}) : ''}
      </div>
      <section class="ag-card agl-section"><header class="ag-card__head"><h3>Card</h3></header>
        <div class="ag-field agl-field"><label for="agl-thing-name">Name</label><input type="text" id="agl-thing-name" data-thing-bind="name" value="${esc(d.name)}" maxlength="120"></div>
        <div class="ag-field agl-field agl-folderfield"><span class="agl-lore__label" id="agl-thing-folder-label">Folder</span>
          <div class="agl-field__row"><span class="agl-folderfield__where" aria-labelledby="agl-thing-folder-label">${esc(this.placeText(d))}</span>${btn('thing-move', 'Move to…', {kind: 'sm', icon: 'fa-solid fa-folder-tree', title: 'Put this Thing in a folder or tab. Applies at once.'})}</div>
          <p class="agl-hint">Folders and tabs group the Things for you and for players (turn Folder off under What They See to keep its place private). Moving applies at once and does not need Save Changes.</p></div>
        <div class="ag-field agl-field"><label for="agl-thing-img">Image</label><div class="agl-field__row"><input type="text" id="agl-thing-img" data-thing-bind="img" value="${esc(d.img)}" placeholder="${esc(DEFAULT_THING_IMG)}">${btn('thing-browse-img', 'Browse…', {kind: 'sm', icon: 'fa-solid fa-folder-open'})}</div></div>
        ${this.loreFieldHtml(d)}
      </section>
      <section class="ag-card agl-section" data-thing-drop="link"><header class="ag-card__head"><h3>Item</h3></header>${link}
        <div class="ag-cluster">${btn('thing-choose-item', d.itemUuid ? 'Change item…' : 'Choose item…', {kind: 'sm', icon: 'fa-solid fa-link'})}
          ${d.itemUuid ? btn('thing-use-description', 'Use item description', {kind: 'sm', icon: 'fa-solid fa-file-lines', title: "Replace the lore with the item's description (GM-only secret blocks left out)"}) : ''}
          ${d.itemUuid ? btn('thing-unlink', 'Remove link', {kind: 'ghost sm', icon: 'fa-solid fa-link-slash'}) : ''}</div>
        <p class="agl-hint">Drop an item here to link it. The link is a pointer: nothing is copied to any character. An item can be in the Codex only once.</p></section>
      ${this.audienceHtml(d)}${this.showHtml(d)}${this.unidentifiedHtml(d)}${card}
      <footer class="ag-footer agl-footer">${btn('thing-cancel', 'Cancel', {kind: 'ghost'})}<span class="ag-footer__status" role="status">${this.dirty ? 'Unsaved changes' : ''}</span>
        ${btn('thing-save', this.dirty ? 'Save Changes •' : 'Save Changes', {kind: 'primary', icon: 'fa-solid fa-floppy-disk'})}</footer></form>`;
  }

  // ---------- binding ----------
  bind(root) {
    bindFolds(root, mem());
    const search = root.querySelector('#agl-things-search');
    search?.addEventListener('input', e => { this.query = e.target.value; this.app.searchSoon('#agl-things-search'); });
    root.querySelector('#agl-things-filters-toggle')?.addEventListener('click', async () => {
      this.filtersOpen = mem().set('thingsFiltersOpen', !this.filtersOpen);
      await this.app.render(); this.app.focusBack('#agl-things-filters-toggle');
    });
    for (const el of root.querySelectorAll('[data-thing-filter]')) el.addEventListener('change', () => {
      const which = el.dataset.thingFilter;
      if (which === 'state') this.stateFilter = el.value;
      else if (which === 'audience') this.audienceFilter = el.value;
      else if (which === 'folder') this.folderFilter = el.value;
      else if (which === 'sort') this.sort = mem().set('thingsSort', THING_SORTS.some(x => x[0] === el.value) ? el.value : 'name');
      this.app.render().then(() => this.app.focusBack(`[data-thing-filter="${which}"]`));
    });
    for (const b of root.querySelectorAll('#agl-things-tabs [data-tab]')) b.addEventListener('click', () => this.pickTab(b.dataset.tab).catch(this.h.notifyError));
    for (const el of root.querySelectorAll('[data-thing-pick]')) el.addEventListener('change', () => {
      if (el.checked) this.picked.add(el.dataset.thingPick); else this.picked.delete(el.dataset.thingPick);
      this.app.render().then(() => this.app.focusBack(`[data-thing-pick="${CSS.escape(el.dataset.thingPick)}"]`));
    });
    this.unbindTree?.();
    this.unbindTree = bindTree(root, {state: mem(), drag: this.gm ? {enabled: !this.picking, thingIds: row => (this.picked.has(row.dataset.dragThing) ? [...this.picked] : [row.dataset.dragThing]),
      onDrop: (what, target) => this.dropMove(what, target)} : null});
    if (this.pendingFocus) {
      const card = root.querySelector(`[data-thing="${CSS.escape(this.pendingFocus)}"]`);
      this.pendingFocus = '';
      try { card?.scrollIntoView?.({block: 'center'}); card?.classList.add('agl-flash'); } catch { /* the card is there; it just is not scrolled to */ }
    }
    enrichIn(root).catch(() => {});   // 0.55.0: content links and rolls in lore and item descriptions

    for (const el of root.querySelectorAll('[data-thing-bind]')) el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => {
      if (!this.draft) return;
      setPath(this.draft, el.dataset.thingBind, el.type === 'checkbox' ? el.checked : el.value);
      this.touch();
    });
    // The rich lore editor: Foundry's <prose-mirror> fires no input event for a toolbar button, a paste or a drop, so these all read it.
    const editor = root.querySelector('prose-mirror[data-thing-lore]');
    if (editor) {
      this.editorTouched = false;
      try { this.editorBase = typeof editor.value === 'string' ? editor.value : null; } catch { this.editorBase = null; }
      watchSecretControl(editor);   // 0.54.0: no Secret block in player-facing lore
      for (const type of ['change', 'input', 'keyup', 'paste', 'drop', 'click', 'focusout']) editor.addEventListener(type, ev => {
        if (!editorEdit(ev)) return;
        if (type !== 'focusout') this.editorTouched = true;   // leaving the editor alone is not an edit; typing, pasting, dropping and toolbar buttons are
        if (type === 'paste' || type === 'drop' || type === 'click') setTimeout(() => this.syncEditor(editor), 0); else this.syncEditor(editor);
      });
    }
    for (const el of root.querySelectorAll('[data-thing-audience]')) el.addEventListener('change', () => this.onAudience(el).catch(this.h.notifyError));
    for (const zone of root.querySelectorAll('[data-thing-drop]')) {
      zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('agl-dragover'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('agl-dragover'));
      zone.addEventListener('drop', e => {
        e.preventDefault(); e.stopPropagation(); zone.classList.remove('agl-dragover');
        this.onDrop(zone.dataset.thingDrop, readDrop(e)).catch(this.h.notifyError);
      });
    }
  }

  // ---------- actions ----------
  async onAction(action, el) {
    const {notifyError} = this.h, app = this.app;
    this.syncEditor();
    const back = sel => app.focusBack(sel);
    switch (action) {
      case 'thing-open': return this.openItem(el.dataset.key);
      case 'thing-fold': return undefined;   // opened and closed in place by the tree (things-tree-ui.mjs)
      case 'thing-clear': this.query = ''; this.stateFilter = ''; this.audienceFilter = ''; this.folderFilter = ''; this.sort = mem().set('thingsSort', 'name'); await app.render(); return back('#agl-things-search');
      default: break;
    }
    if (!this.gm) return;
    switch (action) {
      case 'thing-select':
        if (el.dataset.id === this.selectedId || !(await app.confirmDiscard())) return;
        this.select(el.dataset.id); return app.render();
      case 'thing-new': return this.addDialog();
      case 'thing-show': return this.showToPlayers();
      case 'thing-move': return this.draft ? (await this.moveDialog(this.draft.id ? [this.draft.id] : []).then(ok => ok && this.afterOrg('[data-action="thing-move"]'))) : undefined;
      case 'thing-folder-new': return this.newFolder(el);
      case 'thing-folder-rename': return this.renameFolder(el.dataset.id);
      case 'thing-folder-move': return this.moveFolder(el.dataset.id);
      case 'thing-folder-shift': return this.shiftFolder(el.dataset.id, Number(el.dataset.dir));
      case 'thing-folder-delete': return this.deleteFolder(el.dataset.id);
      case 'thing-shift': return this.shiftThing(el.dataset.id, Number(el.dataset.dir));
      case 'thing-tabs': return this.manageTabs();
      case 'thing-pick-mode': this.picking = !this.picking; if (!this.picking) this.picked.clear(); await app.render(); return back('[data-action="thing-pick-mode"]');
      case 'thing-pick-all': this.picked = new Set(this.shownIds); await app.render(); return back('[data-action="thing-pick-all"]');
      case 'thing-pick-none': this.picked.clear(); await app.render(); return back('[data-action="thing-pick-none"]');
      case 'thing-bulk-move': return this.bulk('move');
      case 'thing-bulk-show': return this.bulk('show');
      case 'thing-bulk-hide': return this.bulk('hide');
      case 'thing-bulk-delete': return this.bulk('delete');
      case 'thing-choose-item': return this.chooseItem();
      case 'thing-cancel': if (this.draft?.id) this.select(this.draft.id); else this.select(null); return app.render();
      case 'thing-save': { const saved = await this.save(); if (!saved) return; ui.notifications.info(saved.state === 'hidden' ? `Saved ${saved.name}.` : `Saved ${saved.name}. Players see the change after you publish.`); return app.render(); }
      case 'thing-state': return this.setState(el.dataset.state);
      case 'thing-publish': {
        const saved = await this.save(); if (!saved) return;
        await things().publish(saved.id); this.select(saved.id); ui.notifications.info(`Published ${saved.name}.`); return app.render();
      }
      case 'thing-publish-all': return this.publishAll();
      case 'thing-duplicate': {
        if (!(await app.saveFirst('duplicate it', this.dirty, 'thing'))) return;
        const saved = await this.save(); if (!saved) return;
        const copy = await things().duplicate(saved.id); this.select(copy.id);
        ui.notifications.info(`Made a Hidden copy: ${copy.name}. It has the same image, group and lore, but no item link, because an item can be in the Codex only once.`); return app.render();
      }
      case 'thing-delete': return this.deleteOne();
      case 'thing-open-gm': return this.draft?.id ? this.openItem(this.draft.key) : undefined;
      case 'thing-browse-img': {
        const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
        return new FP({type: 'image', current: this.draft.img, callback: path => { this.draft.img = path; this.touch(); app.render(); }}).render(true);
      }
      case 'thing-use-description': {
        if (this.draft.lore.trim() && !(await confirmDialog('Replace the lore you wrote with the item description?', {title: 'Replace lore?', yes: 'Replace lore'}))) return;
        this.draft.lore = await things().itemDescription(this.draft.itemUuid); this.touch(); await app.render(); return back('#agl-thing-lore');
      }
      case 'thing-unlink': this.draft.itemUuid = ''; this.touch(); await app.render(); return back('[data-action="thing-choose-item"]');
      default: return undefined;
    }
  }

  async save() {
    const d = this.draft;
    if (!d) return null;
    if (!d.name.trim()) { ui.notifications.warn('Give the thing a name first.'); return null; }
    if (!this.dirty && d.id) return d;
    const saved = await things().save(d);
    this.select(saved.id);
    return saved;
  }
  async setState(state) {
    const d = this.draft;
    if (!d?.id || (d.state === state && !this.dirty)) return;
    if (!(await this.app.saveFirst(`make it ${THING_STATE_LABELS[state].toLowerCase()}`, this.dirty, 'thing'))) return;
    const who = d.audience.mode === 'selected' ? `${d.audience.userIds.length} chosen ${d.audience.userIds.length === 1 ? 'player' : 'players'}` : 'every player';
    const Who = who[0].toUpperCase() + who.slice(1);
    if (state === 'revealed') {
      if (!(await confirmDialog(`Reveal ${d.name}? ${Who} will be able to read its card.`, {title: 'Reveal thing?', yes: 'Reveal thing'}))) return;
    } else if (state === 'unidentified' && d.state === 'hidden') {
      if (!(await confirmDialog(`Make ${d.name} unidentified? ${Who} will see only its label and teaser, never its name, image, lore or item.`, {title: 'Make thing unidentified?', yes: 'Make unidentified'}))) return;
    }
    const saved = await this.save(); if (!saved) return;
    await things().setState(saved.id, state);
    this.select(saved.id);
    ui.notifications.info(`${saved.name} is now ${THING_STATE_LABELS[state].toLowerCase()}.`);
    await this.app.render(); this.app.focusBack(`[data-action="thing-state"][data-state="${state}"]`);
  }
  async publishAll() {
    if (!(await this.app.saveFirst('publish all changes', this.dirty, 'thing'))) return;
    if (this.dirty) { const s = await this.save(); if (!s) return; }
    const n = things().list().filter(t => t.unpublished).length;
    if (!n) { ui.notifications.info('Nothing to publish.'); return this.app.render(); }
    const noun = `${n} ${n === 1 ? 'thing' : 'things'}`;
    if (!(await confirmDialog(`Show players the saved changes of ${noun}? Hidden things stay hidden.`, {title: `Publish ${noun}?`, yes: `Publish ${noun}`}))) return;
    const r = await things().publishAll();
    if (this.selectedId) this.select(this.selectedId);
    ui.notifications.info(`Published ${r.published} ${r.published === 1 ? 'thing' : 'things'}.`);
    await this.app.render(); this.app.focusBack('[data-action="thing-publish-all"]');
  }
  async deleteOne() {
    const d = this.draft; if (!d?.id) return;
    if (!(await confirmDanger(`${d.name} will be removed from the Codex for everyone. The item it points to is not touched.`, {title: `Delete ${d.name}?`, yes: 'Delete thing'}))) return;
    await things().remove(d.id);
    this.select(null); ui.notifications.info(`Deleted ${d.name}.`);
    return this.app.render();
  }
  async onAudience(el) {
    const d = this.draft; if (!d) return;
    const a = d.audience, next = {mode: a.mode, userIds: [...a.userIds], othersUnidentified: a.othersUnidentified === true};
    if (el.dataset.thingAudience === 'mode') next.mode = el.value;
    else if (el.dataset.thingAudience === 'others') next.othersUnidentified = el.checked;
    else next.userIds = el.checked ? [...new Set([...next.userIds, el.value])] : next.userIds.filter(u => u !== el.value);
    if (!d.id) { d.audience = next; this.touch(); return this.app.render(); }
    const saved = await things().setAudience(d.id, next);
    d.audience = saved.audience; d.unpublished = saved.unpublished;
    return this.app.render();
  }

  // ---------- tabs, folders and showing (0.55.0) ----------
  /** GM, before the Things tab draws: turns old `group` labels into folders (once; safe to run again). */
  async prepare() {
    if (!this.gm || this.preparing) return;
    this.preparing = true;
    try {
      const plan = things().planGroups();
      if (plan.things) { const r = await things().organizeGroups(); if (r.moved) ui.notifications.info(`Organized ${r.moved} ${r.moved === 1 ? 'thing' : 'things'} into folders from their groups. The groups are kept.`); }
    } catch (err) { console.warn(`${MODULE_ID} | organizing groups`, err); } finally { this.preparing = false; }
  }
  /** Runs an organizing step; a refusal (too deep, a cycle, a duplicate tab name) is a warning in the Codex, never an error window. */
  async run(fn) { try { return await fn(); } catch (err) { ui.notifications.warn(err?.message ?? String(err)); return null; } }
  /** After a move or a state change made outside the form: the open draft takes the new place and play state, and keeps everything typed. */
  refreshDraft() {
    const d = this.draft; if (!d?.id) return;
    const rec = things().list().find(t => t.id === d.id);
    if (!rec) return;
    for (const k of ['folderId', 'tabId', 'order']) { if (rec[k] === undefined) delete d[k]; else d[k] = rec[k]; }
    d.state = rec.state; d.audience = rec.audience; d.published = rec.published; d.unpublished = rec.unpublished;
  }
  async afterOrg(selector) { this.refreshDraft(); await this.app.render(); if (selector) this.app.focusBack(selector); }
  placeText(d) {
    if (!d.id) return d.tabId && tabOf(things().layout(), d.tabId) ? `Will start in ${tabOf(things().layout(), d.tabId).name} (top level)` : 'Will start at the top level';
    return placeLabel(things().layout(), d);
  }
  playerList() {
    return [...(game.users ?? [])].filter(u => u?.id && !u.isGM).map(u => ({id: u.id, name: u.name, character: u.character?.name ?? '', active: u.active === true})).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  }
  /** Which tab a tab-row button means: 'all', or 't<n>' for the nth tab. */
  tabForId(id) {
    if (id === 'all') return 'all';
    const i = Number(String(id).slice(1));
    if (this.gm) return things().layout().tabs[i]?.id ?? 'all';
    return this.playerTabIds(things().mine())[i]?.name ?? 'all';
  }
  async pickTab(id) {
    const next = this.tabForId(id);
    if (next === this.tabSel) return;
    this.tabSel = mem().set('thingsTab', next);
    await this.app.render(); this.app.focusBack(`#agl-things-tabs [data-tab="${CSS.escape(id)}"]`);
  }
  async newFolder(el) {
    const name = await promptText('New folder', 'Folder name', '', {ok: 'Create folder'});
    if (!name?.trim()) return;
    const f = await this.run(() => things().addFolder({name, parentId: el.dataset.parent || '', tabId: el.dataset.tab || ''}));
    if (!f) return;
    if (f.parentId) mem().set(openKey(f.parentId), true);
    ui.notifications.info(`Made the folder ${f.name}.`);
    return this.afterOrg(`[data-action="thing-fold"][data-node="${CSS.escape(f.id)}"]`);
  }
  async renameFolder(id) {
    const f = folderOf(things().layout(), id); if (!f) return;
    const name = await promptText(`Rename ${f.name}`, 'Folder name', f.name, {ok: 'Rename folder'});
    if (!name?.trim() || name.trim() === f.name) return;
    if (!(await this.run(() => things().renameFolder(id, name)))) return;
    return this.afterOrg(`[data-action="thing-fold"][data-node="${CSS.escape(id)}"]`);
  }
  async moveFolder(id) {
    const layout = things().layout(), f = folderOf(layout, id); if (!f) return;
    const options = moveDestinations(layout, {exclude: id, height: folderHeight(layout, id)});
    const r = await formDialog(`Move ${f.name}`, [{name: 'to', label: 'Move to', type: 'select', options, value: f.parentId ? `f:${f.parentId}` : `t:${f.tabId}`,
      hint: `Everything in the folder goes with it. Folders can be nested ${MAX_DEPTH} levels deep.`}], {ok: 'Move folder'});
    if (!r) return;
    const to = parseDestination(layout, r.to);
    if (!(await this.run(() => things().moveFolder(id, {parentId: to.folderId, tabId: to.tabId})))) return;
    if (to.folderId) mem().set(openKey(to.folderId), true);
    return this.afterOrg(`[data-action="thing-fold"][data-node="${CSS.escape(id)}"]`);
  }
  async shiftFolder(id, dir) {
    if (!(await this.run(() => things().shiftFolder(id, dir)))) return;
    return this.afterOrg(`[data-action="thing-folder-shift"][data-id="${CSS.escape(id)}"][data-dir="${dir}"]`);
  }
  async deleteFolder(id) {
    const layout = things().layout(), f = folderOf(layout, id); if (!f) return;
    const n = things().list().filter(t => t.folderId === id).length, k = layout.folders.filter(x => x.parentId === id).length;
    const up = f.parentId ? folderOf(layout, f.parentId)?.name : tabOf(layout, f.tabId)?.name ?? 'the top level';
    const inside = n || k ? `Its ${n} ${n === 1 ? 'thing' : 'things'}${k ? ` and ${k} ${k === 1 ? 'folder' : 'folders'}` : ''} move up a level, to ${f.parentId ? up : f.tabId ? `the top of ${up}` : up}.` : 'It is empty.';
    if (!(await confirmDanger(`${inside} No Thing is deleted.`, {title: `Delete ${f.name}?`, yes: 'Delete folder'}))) return;
    const r = await this.run(() => things().removeFolder(id)); if (!r) return;
    ui.notifications.info(`Deleted the folder ${r.name}.`);
    return this.afterOrg('[data-action="thing-folder-new"]');
  }
  /** The "Manage tabs…" window: rename, reorder (Position), delete (its Things and folders move to All) and add. All is always there. */
  async manageTabs() {
    const layout = things().layout(), fields = [];
    layout.tabs.forEach((t, i) => fields.push({name: `name:${t.id}`, label: `Tab ${i + 1}`, type: 'text', value: t.name},
      {name: `pos:${t.id}`, label: `Position of ${t.name}`, type: 'number', value: String(i + 1)},
      {name: `del:${t.id}`, label: `Delete ${t.name}: its things and folders move to All`, type: 'checkbox', checked: false, value: '1'}));
    const room = MAX_TABS - layout.tabs.length;
    for (let i = 0; i < Math.min(room, 2); i++) fields.push({name: `new:${i}`, label: 'New tab name', type: 'text', value: '', hint: i === 0 ? `Up to ${MAX_TABS} tabs besides All. Leave empty to add none.` : undefined});
    if (!layout.tabs.length && !room) return;
    const r = await formDialog('Manage tabs', fields, {ok: 'Save tabs'});
    if (!r) return;
    const kept = [], removed = [];
    layout.tabs.forEach((t, i) => {
      const row = {id: t.id, name: String(r[`name:${t.id}`] ?? t.name).trim() || t.name, pos: Number(r[`pos:${t.id}`]) || i + 1, i};
      if (r[`del:${t.id}`]) removed.push({id: t.id, name: t.name, remove: true}); else kept.push(row);
    });
    kept.sort((a, b) => a.pos - b.pos || a.i - b.i);
    const rows = [...kept.map(({id, name}) => ({id, name})), ...[0, 1].map(i => String(r[`new:${i}`] ?? '').trim()).filter(Boolean).map(name => ({name})), ...removed];
    if (removed.length) {
      const names = removed.map(x => x.name), moved = things().list().filter(t => removed.some(x => x.id === (layout.folders.find(f => f.id === t.folderId)?.tabId || t.tabId))).length;
      const ok = await confirmDanger(`${moved} ${moved === 1 ? 'thing' : 'things'} (and the folders in ${removed.length === 1 ? 'it' : 'them'}) move to All. No Thing is deleted.`,
        {title: removed.length === 1 ? `Delete ${names[0]}?` : `Delete ${removed.length} tabs?`, yes: removed.length === 1 ? 'Delete tab' : 'Delete tabs'});
      if (!ok) return;
    }
    if (!(await this.run(() => things().saveTabs(rows)))) return;
    return this.afterOrg('[data-action="thing-tabs"]');
  }
  /** Move to…: the keyboard alternative to dragging. `ids` are Thing ids; an unsaved new Thing just takes the place for when it is saved. */
  async moveDialog(ids) {
    const layout = things().layout();
    const one = ids.length === 1 ? things().list().find(t => t.id === ids[0]) ?? (this.draft && !this.draft.id ? this.draft : null) : null;
    const options = moveDestinations(layout);
    const here = one ? (one.folderId && folderOf(layout, one.folderId) ? `f:${one.folderId}` : `t:${one.tabId ?? ''}`) : 't:';
    const r = await formDialog(ids.length > 1 ? `Move ${ids.length} things` : `Move ${one?.name || 'this Thing'}`,
      [{name: 'to', label: 'Move to', type: 'select', options, value: options.some(o => o.value === here) ? here : 't:', hint: 'A folder or the top of a tab. Applies at once.'}], {ok: 'Move'});
    if (!r) return false;
    const to = parseDestination(layout, r.to);
    if (!ids.length || (ids.length === 1 && this.draft && !this.draft.id)) {
      if (to.folderId) this.draft.folderId = to.folderId; else delete this.draft.folderId;
      if (to.tabId) this.draft.tabId = to.tabId; else delete this.draft.tabId;
      this.touch(); return true;
    }
    const res = await this.run(() => things().moveThings(ids, {folderId: to.folderId, tabId: to.tabId}));
    if (!res) return false;
    if (to.folderId) mem().set(openKey(to.folderId), true);
    ui.notifications.info(`Moved ${res.moved} ${res.moved === 1 ? 'thing' : 'things'}.`);
    return true;
  }
  /** A drag finished on a folder, a tab section or the top of the list. */
  async dropMove(what, target) {
    if (what.kind === 'folder') {
      if (!(await this.run(() => things().moveFolder(what.id, {parentId: target.folderId, tabId: target.tabId})))) return;
      if (target.folderId) mem().set(openKey(target.folderId), true);
      return this.afterOrg(`[data-action="thing-fold"][data-node="${CSS.escape(what.id)}"]`);
    }
    const res = await this.run(() => things().moveThings(what.ids, {folderId: target.folderId, tabId: target.tabId}));
    if (!res) return;
    if (target.folderId) mem().set(openKey(target.folderId), true);
    ui.notifications.info(`Moved ${res.moved} ${res.moved === 1 ? 'thing' : 'things'}.`);
    return this.afterOrg(`.agl-titem[data-id="${CSS.escape(what.ids[0])}"] [data-action="thing-select"]`);
  }
  async shiftThing(id, dir) {
    if (!(await this.run(() => things().shiftThing(id, dir)))) return;
    return this.afterOrg(`[data-action="thing-shift"][data-id="${CSS.escape(id)}"][data-dir="${dir}"]`);
  }
  /** Show to Players for the open Thing (the same action and wording as Places). */
  async showToPlayers() {
    const d = this.draft; if (!d?.id) return;
    if (!(await this.app.saveFirst('show it', this.dirty, 'thing'))) return;
    const saved = await this.save(); if (!saved) return;
    return this.showThings([saved.id]);
  }
  async showThings(ids) {
    const list = things().list().filter(t => ids.includes(t.id));
    if (!list.length) return;
    const hidden = list.filter(t => t.state === 'hidden');
    if (hidden.length) {
      const msg = list.length === 1 ? `${list[0].name} is hidden. Reveal it, then show it? The players who can see it will be able to read its card.`
        : `${hidden.length} of these ${list.length} things ${hidden.length === 1 ? 'is' : 'are'} hidden. Reveal ${hidden.length === 1 ? 'it' : 'them'}, then show them? The players who can see each one will be able to read its card.`;
      if (!(await confirmDialog(msg, {title: 'Reveal and show?', yes: 'Reveal and show'}))) return;
    }
    const pick = await askShowTo({kind: 'thing', name: list.length === 1 ? list[0].name : `${list.length} things`, players: this.playerList(), warn: t => ui.notifications.warn(t)});
    if (!pick) return;
    let last = null;
    for (const t of list) { last = await this.run(() => things().show(t.id, {mode: pick.mode, userIds: pick.ids, reveal: true})); if (!last) return; }
    ui.notifications.info(list.length === 1 ? showSummary(last) : `Showed ${list.length} things. ${showSummary(last)}`);
    return this.afterOrg('[data-action="thing-show"], [data-action="thing-bulk-show"]');
  }
  // ----- bulk -----
  pickedIds() { return [...this.picked].filter(id => things().list().some(t => t.id === id)); }
  async bulk(action) {
    const ids = this.pickedIds();
    if (!ids.length) return;
    const all = things().list(), chosen = all.filter(t => ids.includes(t.id));
    const noun = `${ids.length} ${ids.length === 1 ? 'thing' : 'things'}`;
    if (action === 'move') { if (!(await this.moveDialog(ids))) return; }
    else if (action === 'show') { const draftHit = this.draft?.id && ids.includes(this.draft.id) && this.dirty; if (draftHit && !(await this.app.saveFirst('show it', true, 'thing'))) return; if (draftHit && !(await this.save())) return; return this.showThings(ids); }
    else if (action === 'hide') {
      const live = chosen.filter(t => t.state !== 'hidden');
      if (!live.length) { ui.notifications.info('Those things are already hidden.'); return; }
      if (!(await confirmDialog(`Hide ${live.length} ${live.length === 1 ? 'thing' : 'things'}? Players stop seeing ${live.length === 1 ? 'it' : 'them'} at once. Nothing is deleted.`, {title: `Hide ${live.length} ${live.length === 1 ? 'thing' : 'things'}?`, yes: 'Hide things'}))) return;
      for (const t of live) await things().setState(t.id, 'hidden');
      ui.notifications.info(`Hid ${live.length} ${live.length === 1 ? 'thing' : 'things'}.`);
    } else if (action === 'delete') {
      if (this.draft?.id && ids.includes(this.draft.id) && !(await this.app.confirmDiscard())) return;
      if (!(await confirmDanger(`${noun} will be removed from the Codex for everyone. The items they point to are not touched.`, {title: `Delete ${noun}?`, yes: `Delete ${noun}`}))) return;
      for (const id of ids) await things().remove(id);
      if (this.draft?.id && ids.includes(this.draft.id)) this.select(null);
      this.picked.clear();
      ui.notifications.info(`Deleted ${noun}.`);
    }
    return this.afterOrg('[data-action="thing-pick-mode"]');
  }

  // ---------- items ----------
  /** The picker: a world Item, a pasted uuid (an item on an Actor or in a compendium), or none. Resolves {uuid}|null. */
  async pickItem({none = true} = {}) {
    const items = [...(game.items ?? [])].sort((a, b) => String(a.name).localeCompare(String(b.name))).slice(0, 500);
    const r = await formDialog('Choose an item', [
      {name: 'world', label: 'World item', type: 'select', value: '', options: [{value: '', label: none ? 'No item: a lore card only' : 'Choose an item'}, ...items.map(i => ({value: i.uuid, label: `${i.name} (${i.type})`}))]},
      {name: 'uuid', label: 'Or paste an item link', type: 'text', value: '', hint: 'Use this for an item a character holds or one in a compendium: right-click its name in the sheet or compendium and copy its UUID. Dropping the item on this tab works too.'}
    ], {ok: 'Choose item'});
    if (!r) return null;
    return {uuid: String(r.uuid || r.world || '').trim()};
  }
  async addDialog() {
    if (!(await this.app.confirmDiscard())) return;
    const pick = await this.pickItem(); if (!pick) return;
    if (!pick.uuid) { this.startNew(); return this.app.render().then(() => this.app.focusBack('#agl-thing-name')); }
    return this.addItem(pick.uuid);
  }
  async addItem(uuid) {
    const existing = things().list().find(t => t.itemUuid === uuid);
    if (existing) return this.showExisting(existing);
    let t;
    try { t = await things().addFromItem(uuid, this.tabSel !== 'all' ? {tabId: this.tabSel} : {}); } catch (err) { if (err?.existingId) return this.showExisting({id: err.existingId, name: err.existing?.name ?? ''}, err.message); throw err; }
    this.select(t.id);
    ui.notifications.info(`Added ${t.name}. It is hidden until you reveal it.`);
    await this.app.render(); this.app.focusBack('#agl-thing-lore');
  }
  /**
   * Explains why an item was not added again, and selects the Thing that already has it (scrolled into view the minimum distance; the window keeps its other
   * scroll positions). Selecting asks first when the open Thing has unsaved edits; the message is shown either way.
   */
  async showExisting(existing, message = duplicateItemMessage(existing.name)) {
    ui.notifications.warn(message);
    if (existing.id === this.selectedId || await this.app.confirmDiscard()) {
      this.select(existing.id);
      // A search or filter that hides the Thing would hide the answer, so it is cleared.
      if (this.selectedId && (this.query || this.stateFilter || this.audienceFilter || this.folderFilter)) { this.query = ''; this.stateFilter = ''; this.audienceFilter = ''; this.folderFilter = ''; }   // a filter that hides the Thing would hide the answer
      await this.app.render();
      this.revealSelected();
    }
  }
  async chooseItem() {
    const pick = await this.pickItem({none: false}); if (!pick?.uuid) return;
    return this.linkDraft(pick.uuid);
  }
  async linkDraft(uuid) {
    const doc = await fromUuid(uuid).catch(() => null);
    if (!doc || doc.documentName !== 'Item') return ui.notifications.warn("That item no longer exists or you can't see it.");
    const d = this.draft; if (!d) return;
    const twin = things().list().find(t => t.itemUuid === doc.uuid && t.id !== d.id);
    if (twin) return ui.notifications.warn(duplicateItemMessage(twin.name));
    d.itemUuid = doc.uuid;
    if (!d.name.trim()) d.name = doc.name;
    if (!d.img) d.img = doc.img ?? '';
    this.touch(); await this.app.render();
  }
  /** A drop on the tab adds a Thing; a drop on the Item card links the open draft. Folders and non-items are refused with a message. */
  async onDrop(zone, data) {
    if (!data?.type && !data?.uuid) return;
    if (OWN_TYPES.has(data.type)) return;
    const {ok, items, reason} = await resolveItemDrop(data);
    if (!ok) return ui.notifications.warn(reason);
    const doc = items[0];
    if (zone === 'link' && this.draft) return this.linkDraft(doc.uuid);
    if (!(await this.app.confirmDiscard())) return;
    return this.addItem(doc.uuid);
  }
  async openItem(key) {
    try { await things().openItem(key); } catch (err) { ui.notifications.warn(err?.message ?? String(err)); }
    this.app.focusBack(`[data-action="thing-open"][data-key="${CSS.escape(key)}"]`);
  }
}
