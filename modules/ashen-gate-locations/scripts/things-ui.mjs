/**
 * Codex > Things tab (0.52.0): the GM list + editor beside it, and the players' lore cards. One controller per Codex window.
 * It draws strings and handles `thing-*` actions; the window (app.mjs) owns render(), scroll and focus restore (keep-view.mjs) and the discard question.
 * Everything it changes goes through api.things, which re-checks who may do it.
 */
import {MODULE_ID, esc, clone} from './model.mjs';
import {THING_STATES, THING_STATE_LABELS, THING_SHOW_DEFAULTS, DEFAULT_THING_IMG, UNIDENTIFIED_THING_IMG, DEFAULT_UNIDENTIFIED_THING_LABEL, sanitizeLore, loreForEditor, filterThings, groupThings, foldKey,
  thingView, itemAccess, duplicateItemMessage} from './things.mjs';
import {fold, bindFolds, uiState} from './ag-html.mjs';
import {confirmDanger, confirmDialog, formDialog, guardDirty} from './ag-dialogs.mjs';
import {readDrop, resolveItemDrop} from './ag-item-drop.mjs';

const api = () => game.modules.get(MODULE_ID)?.api;
const things = () => api().things;
const STATE_ICONS = {hidden: 'fa-solid fa-eye-slash', unidentified: 'fa-solid fa-circle-question', revealed: 'fa-solid fa-eye'};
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
const OWN_TYPES = new Set(['AshenGateLocation', 'AshenGateLocationMove', 'AshenGateReorder']);
const worldPlayers = () => [...(game.users ?? [])].filter(u => u?.id && !u.isGM).sort((a, b) => String(a.name).localeCompare(String(b.name)));
const itemName = uuid => { try { return globalThis.fromUuidSync?.(uuid)?.name ?? ''; } catch { return ''; } };
const mem = () => uiState(MODULE_ID);

export class ThingsPane {
  /** h: {btn, tip, mark, notifyError}: the window's small HTML helpers, so the buttons and tooltips are the same ones. */
  constructor(app, h) {
    this.app = app; this.h = h;
    this.query = ''; this.groupFilter = ''; this.stateFilter = ''; this.selectedId = null; this.draft = null;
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
    this.editorBase = null;
    const rec = id ? things().list().find(t => t.id === id) : null;
    this.selectedId = rec?.id ?? null;
    this.draft = rec ? clone(rec) : null;
    this.guard.markClean();
  }
  startNew() {
    this.selectedId = null; this.editorBase = null;
    this.draft = {id: '', name: '', img: '', group: '', lore: '', itemUuid: '', showLink: true, show: {...THING_SHOW_DEFAULTS}, unidentifiedLabel: '', teaser: '', state: 'hidden', audience: {mode: 'everyone', userIds: []}, published: null};
    this.guard.markClean();
  }
  /**
   * Copies what was typed in the rich editor into the draft (and marks it unsaved). Only a value that differs from what the editor started with counts, so
   * the editor tidying the HTML it was given is never taken as an edit. No editor, or a value it cannot read: nothing happens.
   */
  syncEditor(el = this.app.element?.querySelector?.('prose-mirror[data-thing-lore]')) {
    if (!el || !this.draft) return false;
    let v = null;
    try { v = typeof el.value === 'string' ? el.value : null; } catch { v = null; }
    if (v === null || v === this.editorBase) return false;
    this.editorBase = v;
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
  /** A lore card from a player-safe view. `canOpen` decides the Open Item… button; a card reads fine without it. Parts the GM did not show are simply not there. */
  cardHtml(view, {canOpen = false} = {}) {
    const {btn} = this.h;
    if (view.unidentified) {
      return `<article class="ag-card agl-thing agl-thing--unidentified" data-thing="${esc(view.key)}">
      <header class="ag-card__head"><h3>${esc(view.name)}</h3></header>
      <div class="agl-thing__body"><img class="agl-thing__img" src="${UNIDENTIFIED_THING_IMG}" alt="" loading="lazy">
        <div class="agl-thing__lore">${view.teaser ? sanitizeLore(view.teaser) : '<p class="agl-hint">Nothing more is known about this yet.</p>'}</div></div></article>`;
    }
    const hasLore = 'lore' in view, lore = hasLore ? sanitizeLore(view.lore) : '', desc = view.itemDescription ? sanitizeLore(view.itemDescription) : '';
    const img = 'img' in view ? `<img class="agl-thing__img" src="${esc(view.img || DEFAULT_THING_IMG)}" alt="" loading="lazy">` : '';
    const body = (hasLore ? lore || (desc ? '' : '<p class="agl-hint">Nothing is written about this yet.</p>') : '') + (desc ? `<h4>About the item</h4>${desc}` : '');
    return `<article class="ag-card agl-thing" data-thing="${esc(view.key)}">
      <header class="ag-card__head"><h3>${esc(view.name)}</h3></header>
      <div class="agl-thing__body${img ? '' : ' agl-thing__body--noimg'}">${img}
        <div class="agl-thing__lore">${body}</div></div>
      ${canOpen ? `<footer class="agl-thing__foot">${btn('thing-open', 'Open Item…', {kind: 'sm', icon: 'fa-solid fa-up-right-from-square', data: {key: view.key}, title: `Open ${view.name} in Foundry`})}</footer>` : ''}
    </article>`;
  }
  /** Collapsible groups of cards. Open/closed is remembered per user (kit folds). */
  cardsHtml(views, {canOpen}) {
    return groupThings(views).map(g => fold({key: foldKey(g.key), title: g.label, count: g.items.length, open: true,
      body: `<div class="agl-thing__grid">${g.items.map(v => this.cardHtml(v, {canOpen: canOpen(v)})).join('')}</div>`})).join('');
  }
  canOpenView(v) { return !!v.itemUuid && itemAccess(v.itemUuid, game.user); }

  playerHtml() {
    if (!things().playersCanSee()) {
      return `<div class="agl-things agl-things--cards" data-things="off">${this.empty('fa-lock', 'Things are turned off', 'Your GM has not opened Things to players. Ask them to switch on Players can see Things in GM Setup.')}</div>`;
    }
    const all = things().mine();
    const rows = filterThings(all, {query: this.query});
    const body = !all.length ? this.empty('fa-gem', 'No things yet', "Your GM hasn't added anything to the Codex for you yet.")
      : !rows.length ? this.empty('fa-filter', 'Nothing matches', 'No things match this search.', this.h.btn('thing-clear', 'Clear search', {kind: 'sm', icon: 'fa-solid fa-filter-circle-xmark'}))
        : this.cardsHtml(rows, {canOpen: v => this.canOpenView(v)});
    return `<div class="ag-toolbar agl-toolbar"><label class="ag-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="agl-things-search" placeholder="Search things" value="${esc(this.query)}" aria-label="Search things"></label></div>
      <div class="agl-things agl-things--cards" data-things="player">${body}</div>`;
  }

  gmHtml() {
    const {btn, tip} = this.h;
    const all = things().list();
    const rows = filterThings(all, {query: this.query, group: this.groupFilter, state: this.stateFilter});
    const groups = [...new Set(all.map(t => t.group).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    const n = [this.groupFilter, this.stateFilter].filter(Boolean).length;
    const filterRow = this.filtersOpen ? `<div class="agl-filterrow ag-toolbar" id="agl-things-filter-row">
        <label class="ag-field ag-field--inline">Group <select data-thing-filter="group" aria-label="Filter by group"><option value="">All groups</option>${groups.map(g => `<option value="${esc(g)}"${g === this.groupFilter ? ' selected' : ''}>${esc(g)}</option>`).join('')}<option value="__none"${this.groupFilter === '__none' ? ' selected' : ''}>Other things</option></select></label>
        <label class="ag-field ag-field--inline">State <select data-thing-filter="state" aria-label="Filter by state"><option value="">Any state</option>${THING_STATES.map(s => `<option value="${s}"${s === this.stateFilter ? ' selected' : ''}>${THING_STATE_LABELS[s]}</option>`).join('')}</select></label>
        ${n ? btn('thing-clear', 'Clear filters', {kind: 'sm', icon: 'fa-solid fa-filter-circle-xmark'}) : ''}</div>` : '';
    const toolbar = `<div class="ag-toolbar agl-toolbar"><label class="ag-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="agl-things-search" placeholder="Search name or group" value="${esc(this.query)}" aria-label="Search things"></label>
      <button type="button" class="ag-chip" id="agl-things-filters-toggle" aria-pressed="${this.filtersOpen}" aria-expanded="${this.filtersOpen}" aria-controls="agl-things-filter-row"${tip('Filter the list by group and state')}><i class="fa-solid fa-filter" aria-hidden="true"></i> Filters${n ? ` (${n})` : ''}</button>
      <span class="ag-toolbar__count" aria-live="polite">Showing ${rows.length} of ${all.length}</span>
      <div class="ag-toolbar__end">${btn('thing-new', 'Add Thing…', {icon: 'fa-solid fa-plus', title: 'Pick an item, or start a lore card with no item. You can also drop an item on this tab.'})}</div></div>${filterRow}`;
    const list = rows.length ? `<ul class="agl-groups">${groupThings(rows).map(g => `<li class="agl-group">${fold({key: `thingslist:${foldKey(g.key)}`, title: g.label, count: g.items.length, open: true,
        body: `<div class="ag-rows">${g.items.map(t => this.rowHtml(t)).join('')}</div>`})}</li>`).join('')}</ul>`
      : all.length ? this.empty('fa-filter', 'Nothing matches', 'No things match this search and these filters.', btn('thing-clear', 'Clear filters', {kind: 'sm', icon: 'fa-solid fa-filter-circle-xmark'}))
        : this.empty('fa-gem', 'No things yet', 'Drop an item here, or choose Add Thing…. Players see a Thing only after you reveal it.', btn('thing-new', 'Add Thing…', {kind: 'sm', icon: 'fa-solid fa-plus'}));
    return `${toolbar}<div class="agl-things ag-split agl-body" data-things="gm" data-thing-drop="add">
      <aside class="agl-list ag-split__list">${this.publishAllHtml(all)}${list}<p class="agl-hint">Drop an item on this tab to add it as a Thing.</p></aside>
      <section class="agl-detail ag-split__detail">${this.editorHtml()}</section></div>`;
  }
  publishAllHtml(all) {
    const n = all.filter(t => t.unpublished).length;
    const b = this.h.btn('thing-publish-all', 'Publish all changes…', {kind: 'sm', icon: 'fa-solid fa-bullhorn', title: n ? `Show players the saved changes of ${n} ${n === 1 ? 'thing' : 'things'}` : 'Nothing to publish: players already see every saved change'});
    return `<div class="agl-publishall" role="group" aria-label="Publish all changes">${n ? b : b.replace('<button ', '<button disabled aria-disabled="true" ')}</div>`;
  }
  rowHtml(t) {
    const {mark, tip} = this.h, selected = t.id === this.selectedId;
    return `<button type="button" class="ag-row agl-row${selected ? ' is-selected' : ''}"${selected ? ' aria-current="true"' : ''} data-action="thing-select" data-id="${esc(t.id)}">
      <span class="ag-row__main"><span class="ag-row__title agl-row__name">${esc(t.name)}</span></span>
      <span class="ag-row__end">${t.itemUuid ? mark('fa-solid fa-link', 'Linked to an item') : ''}${t.audience.mode === 'selected' ? mark('fa-solid fa-user-lock', 'Chosen players only') : ''}
        ${t.unpublished ? `<span class="agl-dot"${tip('Saved changes not published yet')} aria-hidden="true"></span><span class="ag-sr-only">Saved changes not published yet</span>` : ''}${mark(STATE_ICONS[t.state], THING_STATE_LABELS[t.state])}</span></button>`;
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
    const hint = '<p class="agl-hint">Players read this once the Thing is Revealed and Published. Basic formatting (bold, italics, lists, headings) is kept. Links, images, scripts and secret blocks are removed when you save, and the editor has no Secret button.</p>';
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
      <div class="ag-cluster agl-shows" role="group" aria-label="What players see">${sw('show.img', 'Image', d.show.img)}${sw('show.group', 'Group', d.show.group)}${sw('show.lore', 'Lore', d.show.lore)}
        ${sw('show.itemDescription', 'Item description', d.show.itemDescription, {needsItem: true})}${sw('showLink', 'Open Item', d.showLink, {needsItem: true})}</div>
      <p class="agl-hint">${linked ? 'Item description shows the linked item\'s description as it is when you publish (GM-only secret blocks left out). Open Item adds an Open Item… button, and a player gets it only when Foundry lets them view the item.' : 'Item description and Open Item need a linked item.'}</p></section>`;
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
        ${d.id && d.itemUuid ? btn('thing-open-gm', 'Open Item…', {kind: 'sm', icon: 'fa-solid fa-up-right-from-square'}) : ''}
        ${d.id ? btn('thing-duplicate', 'Duplicate thing…', {kind: 'sm', icon: 'fa-solid fa-copy', title: 'Make a Hidden copy of the name, image, group, lore and choices, without the item link (an item can be in the Codex only once)'}) : ''}
        ${d.id ? btn('thing-delete', 'Delete thing…', {kind: 'danger sm', icon: 'fa-solid fa-trash'}) : ''}
        ${d.id && d.state !== 'hidden' ? btn('thing-publish', 'Publish', {kind: 'sm', icon: 'fa-solid fa-bullhorn', title: 'Save, then show players the current content'}) : ''}
      </div>
      <section class="ag-card agl-section"><header class="ag-card__head"><h3>Card</h3></header>
        <div class="ag-field agl-field"><label for="agl-thing-name">Name</label><input type="text" id="agl-thing-name" data-thing-bind="name" value="${esc(d.name)}" maxlength="120"></div>
        <div class="ag-field agl-field"><label for="agl-thing-group">Group</label><input type="text" id="agl-thing-group" data-thing-bind="group" value="${esc(d.group)}" maxlength="60" list="agl-thing-groups">
          <datalist id="agl-thing-groups">${[...new Set(things().list().map(t => t.group).filter(Boolean))].sort().map(g => `<option value="${esc(g)}">`).join('')}</datalist>
          <p class="agl-hint">Cards with the same group sit together in a collapsible set. Leave empty for Other things.</p></div>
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
      if (el.dataset.thingFilter === 'group') this.groupFilter = el.value; else this.stateFilter = el.value;
      this.app.render().then(() => this.app.focusBack(`[data-thing-filter="${el.dataset.thingFilter}"]`));
    });
    for (const el of root.querySelectorAll('[data-thing-bind]')) el.addEventListener(el.type === 'checkbox' ? 'change' : 'input', () => {
      if (!this.draft) return;
      setPath(this.draft, el.dataset.thingBind, el.type === 'checkbox' ? el.checked : el.value);
      this.touch();
    });
    // The rich lore editor: Foundry's <prose-mirror> fires no input event for a toolbar button, a paste or a drop, so these all read it.
    const editor = root.querySelector('prose-mirror[data-thing-lore]');
    if (editor) {
      try { this.editorBase = typeof editor.value === 'string' ? editor.value : null; } catch { this.editorBase = null; }
      watchSecretControl(editor);   // 0.54.0: no Secret block in player-facing lore
      for (const type of ['change', 'input', 'keyup', 'paste', 'drop', 'click', 'focusout']) editor.addEventListener(type, ev => {
        if (!editorEdit(ev)) return;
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
      case 'thing-clear': this.query = ''; this.groupFilter = ''; this.stateFilter = ''; await app.render(); return back('#agl-things-search');
      default: break;
    }
    if (!this.gm) return;
    switch (action) {
      case 'thing-select':
        if (el.dataset.id === this.selectedId || !(await app.confirmDiscard())) return;
        this.select(el.dataset.id); return app.render();
      case 'thing-new': return this.addDialog();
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
    try { t = await things().addFromItem(uuid); } catch (err) { if (err?.existingId) return this.showExisting({id: err.existingId, name: err.existing?.name ?? ''}, err.message); throw err; }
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
      if (this.selectedId && !filterThings([{...existing, group: existing.group ?? '', name: existing.name ?? ''}], {query: this.query, group: this.groupFilter, state: this.stateFilter}).length) { this.query = ''; this.groupFilter = ''; this.stateFilter = ''; }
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
