/**
 * Codex > People tab (0.54.0): the GM list + detail beside it (Reveals, Edit details, Player preview) and the players' lore cards. One controller per Codex window.
 * It draws strings and handles `people-*` actions; the window (app.mjs) owns render(), scroll and focus restore (keep-view.mjs) and the discard question.
 * Everything it changes goes through api.people, which re-checks who may do it. The reveal rules are the NPC Codex's, ported from General Manager.
 */
import {MODULE_ID} from './model.mjs';
import {STATUS_VALUES, STATUS_LABELS, GROUP_LIMIT} from './people.mjs';
import {esc, peopleTree, PEOPLE_TREE, portraitHtml, renderPlayerPeopleHtml, filterPeopleCards} from './people-render.mjs';
import {treeHtml, treeBoxHtml, bindTree, openKey} from './things-tree-ui.mjs';
import {askRevealTo, bulkStatus, runBulkReveal} from './people-reveal-dialog.mjs';
import {bindFolds, uiState, subTabs, tabPanelAttrs, bindTablist, bindRadioGroups, fileButton, bindFileButtons} from './ag-html.mjs';
import {confirmDanger, guardDirty} from './ag-dialogs.mjs';
import {askShowTo, showSummary} from './show-dialog.mjs';

const api = () => game.modules.get(MODULE_ID)?.api;
const people = () => api().people;
const mem = () => uiState(MODULE_ID);
export const PEOPLE_TABS = [{id: 'reveals', label: 'Reveals'}, {id: 'edit', label: 'Edit details'}, {id: 'preview', label: 'Player preview'}];
export const PEOPLE_FILTERS = [['all', 'All'], ['known', 'Known to players'], ['hidden', 'Hidden']];
const MESSAGE = 'Reveal a person to the party or to single characters: use Reveal to… for a quick pick, or tick several fields on Reveals. Players only ever receive what is revealed.';

/** The GM list after search and the known/hidden filter. */
export function filterGmPeople(all, {query = '', state = 'all'} = {}) {
  const q = String(query).trim().toLowerCase();
  return all.filter(e => (state === 'all' || (state === 'hidden') === (e.discoveryMode === 'hidden'))
    && (!q || [e.name, e.group, e.fields.find(f => f.key === 'role')?.value].some(v => String(v ?? '').toLowerCase().includes(q))));
}

export class PeoplePane {
  /** h: {btn, tip, mark, notifyError, NOW}: the window's small HTML helpers, so the buttons and tooltips are the same ones. */
  constructor(app, h) {
    this.app = app; this.h = h;
    this.query = ''; this.stateFilter = 'all'; this.selectedId = null; this.draft = null; this.previewAs = ''; this.bulk = new Map(); this.note = null;
    this.message = MESSAGE; this.playerEntries = null; this.playerError = ''; this.playerLoaded = false;
    this.filtersOpen = mem().get('peopleFiltersOpen', false, [true, false]);
    this.guard = guardDirty({status: () => this.app.element?.querySelector?.('[data-editor="person"] .ag-footer__status'), message: 'You have unsaved changes to this person.'});
  }
  get gm() { return game.user?.isGM === true; }
  get dirty() { return this.guard.dirty; }
  get sub() { return mem().get('peopleSub', 'reveals', PEOPLE_TABS.map(t => t.id)); }
  /** 0.63.0: a folder is open unless this user closed it (the same memory as Things folders); a search or filter shows every folder open. */
  isOpen(id, force = false) { return force || mem().get(openKey(id), true) !== false; }

  // ---------- selection ----------
  select(id) {
    this.selectedId = id || null; this.draft = null; this.guard.markClean();
  }
  revealSelected() {
    const row = this.app.element?.querySelector?.('.agl-list [aria-current="true"]');
    try { row?.scrollIntoView?.({block: 'nearest', inline: 'nearest'}); } catch { /* the row stays where it is */ }
  }
  touch() {
    this.guard.markDirty();
    const save = this.app.element?.querySelector?.('[data-action="people-save"] span');
    if (save) save.textContent = 'Save Changes •';
  }
  /** Reads the Edit details form into the draft (unsaved) so a re-render keeps what was typed. */
  readForm(root = this.app.element) {
    const form = root?.querySelector?.('[data-people-form]');
    if (!form || !this.selectedId) return;
    const edits = {};
    form.querySelectorAll('[data-people-edit]').forEach(el => { edits[el.dataset.peopleEdit] = el.value; });
    this.draft = {id: this.selectedId, learned: form.querySelector('[data-people-learned]')?.value ?? '', notes: form.querySelector('[data-people-notes]')?.value ?? '',
      links: form.querySelector('[data-people-links]')?.value ?? '', group: form.querySelector('[data-people-group]')?.value ?? '',
      status: form.querySelector('[data-people-status]')?.value, edits};
  }

  // ---------- HTML ----------
  empty(icon, title, text, action = '') {
    return `<div class="ag-empty"><i class="fa-solid ${icon}" aria-hidden="true"></i><p class="ag-empty__title">${esc(title)}</p><p class="ag-empty__text">${esc(text)}</p>${action}</div>`;
  }
  async html() { return this.gm ? this.gmHtml() : this.playerHtml(); }

  /** Players: the lore cards the GM revealed to them. Loaded through api.people (the active GM answers); the last answer is kept while a redraw is cheap. */
  async playerHtml(reload = !this.playerLoaded) {
    const {btn} = this.h;
    if (!people().playersCanSee()) {
      return `<div class="agl-people agl-people--cards" data-people="off">${this.empty('fa-lock', 'People are turned off', 'Your GM has not opened People to players. Ask them to switch on Players can see People in GM Setup.')}</div>`;
    }
    if (reload) {
      try { this.playerEntries = await people().forPlayer(); this.playerError = ''; } catch (err) { this.playerEntries = []; this.playerError = err?.message ?? String(err); }
      this.playerLoaded = true;
    }
    const deityLink = people().deityLinks(), all = this.playerEntries ?? [], searching = !!this.query.trim(), n = searching ? filterPeopleCards(all, this.query).length : all.length;
    const count = all.length && !this.playerError ? `<span class="ag-toolbar__count" aria-live="polite">${searching ? `${n} ${n === 1 ? 'result' : 'results'}` : `${n} ${n === 1 ? 'person' : 'people'}`}</span>` : '';
    return `<div class="ag-toolbar agl-toolbar"><label class="ag-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="agl-people-search" placeholder="Search people" value="${esc(this.query)}" aria-label="Search people"></label>
      ${count}<div class="ag-toolbar__end">${btn('people-refresh', 'Refresh', {kind: 'sm', icon: 'fa-solid fa-rotate', title: 'Ask your GM for the latest list'})}</div></div>`
      + renderPlayerPeopleHtml(all, {message: this.playerError, deityLink, query: this.query, isOpen: id => this.isOpen(id)});
  }

  gmHtml() {
    const {btn, tip} = this.h;
    let all = [];
    try { all = people().list(); } catch (err) { return this.empty('fa-triangle-exclamation', 'People can not be shown', err?.message ?? String(err)); }
    const rows = filterGmPeople(all, {query: this.query, state: this.stateFilter});
    const known = all.filter(e => e.discoveryMode !== 'hidden').length;
    const n = this.stateFilter !== 'all' ? 1 : 0;
    const filterRow = this.filtersOpen ? `<div class="ag-toolbar agl-filter-row" id="agl-people-filter-row"><label class="ag-field ag-field--inline">Show <select data-people-filter="state" aria-label="Filter by who knows"><option value="all"${this.stateFilter === 'all' ? ' selected' : ''}>All (${all.length})</option><option value="known"${this.stateFilter === 'known' ? ' selected' : ''}>Known to players (${known})</option><option value="hidden"${this.stateFilter === 'hidden' ? ' selected' : ''}>Hidden (${all.length - known})</option></select></label>
      ${n ? btn('people-clear', 'Clear filters', {kind: 'sm', icon: 'fa-solid fa-filter-circle-xmark'}) : ''}</div>` : '';
    const toolbar = `<div class="ag-toolbar agl-toolbar"><label class="ag-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" id="agl-people-search" placeholder="Search name, role or group" value="${esc(this.query)}" aria-label="Search people"></label>
      <button type="button" class="ag-chip" id="agl-people-filters-toggle" aria-pressed="${this.filtersOpen}" aria-expanded="${this.filtersOpen}" aria-controls="agl-people-filter-row"${tip('Filter the list by who knows them')}><i class="fa-solid fa-filter" aria-hidden="true"></i> Filters${n ? ` (${n})` : ''}</button>
      <span class="ag-toolbar__count" aria-live="polite">Showing ${rows.length} of ${all.length}</span>
      <div class="ag-toolbar__end">${fileButton({label: 'Restore reveals…', accept: '.json,application/json', icon: 'fa-solid fa-file-import', className: 'ag-btn ag-btn--sm', data: {import: 'people'}})}${btn('people-export', 'Export people…', {kind: 'sm', icon: 'fa-solid fa-file-export', title: 'Download a GM file: it holds GM-only fields'})}</div></div>${filterRow}`;
    // 0.63.0: groups are folders of the shared tree (the same look, keys and memory as Things folders).
    const filtered = !!this.query.trim() || this.stateFilter !== 'all';
    const list = rows.length ? treeBoxHtml(treeHtml(peopleTree(rows), {...PEOPLE_TREE, isOpen: id => this.isOpen(id, filtered),
        itemsHtml: nd => (nd.items.length ? `<ul class="agl-titems ag-rows">${nd.items.map(e => `<li class="agl-titem">${this.rowHtml(e)}</li>`).join('')}</ul>` : '')}))
      : all.length ? this.empty('fa-filter', 'Nothing matches', 'No people match this search and filter.', btn('people-clear', 'Clear filters', {kind: 'sm', icon: 'fa-solid fa-filter-circle-xmark'}))
        : this.empty('fa-address-book', 'No people yet', 'NPC records (entity type NPC) appear here once you import them with General Manager. Players see a person only after you reveal them.');
    return `${toolbar}<div class="agl-people agl-people--split ag-split agl-body" data-people="gm">
      <aside class="agl-list ag-split__list">${list}<p class="agl-hint">${people().playersCanSee() ? 'Shared with players.' : 'Not shared with players: turn it on in GM Setup.'}</p></aside>
      <section class="agl-detail ag-split__detail" aria-label="Person details">${this.detailHtml(all)}</section></div>`;
  }
  rowHtml(e) {
    const {mark, tip} = this.h, selected = e.id === this.selectedId, role = e.fields.find(f => f.key === 'role')?.value;
    // 0.54.1: name and role on top, the state chips on their own wrapping line under them, so a narrow list column never squeezes the name.
    return `<div class="agl-prow"><button type="button" class="ag-row agl-row agl-tnav agl-prow__row${selected ? ' is-selected' : ''}"${selected ? ' aria-current="true"' : ''} data-action="people-select" data-id="${esc(e.id)}">
      ${portraitHtml(e.img, e.name)}<span class="ag-row__main agl-prow__main"><span class="ag-row__title agl-row__name">${esc(e.name)}</span>${role ? `<span class="ag-row__meta">${esc(role)}</span>` : ''}
        <span class="agl-prow__chips"><span class="ag-badge${e.discovery.party ? ' ag-badge--ok' : ''}">${esc(e.discoveryLabel)}</span>${e.revealedCount ? `<span class="ag-badge">${e.revealedCount} ${e.revealedCount === 1 ? 'field' : 'fields'}</span>` : ''}${e.onlyYou ? mark('fa-solid fa-lock', 'Only you can see this person') : ''}</span></span></button>
      <button type="button" class="ag-btn ag-btn--sm agl-prow__reveal" data-action="people-reveal-to" data-id="${esc(e.id)}" aria-label="Reveal ${esc(e.name)} to players…"${tip(`Reveal ${e.name} to players…`)}><i class="fa-solid fa-eye" aria-hidden="true"></i> Reveal to…</button></div>`;
  }

  // ---------- detail ----------
  chipsOf(rule, chars) {
    const nameOf = id => chars.find(c => c.id === id)?.name ?? 'Unknown character';
    return rule.party ? [{text: 'Whole party', cls: ' ag-badge--ok'}] : rule.actors.length ? rule.actors.map(id => ({text: nameOf(id), cls: ' ag-badge--accent'})) : [{text: 'Hidden', cls: ''}];
  }
  /** Hidden | Party buttons (each saves at once, so they are pressed-buttons, not a radio group) plus a Characters menu and the chips of who can see it now. */
  controlHtml(key, label, rule, mode, chars) {
    const press = (m, text) => `<button type="button" aria-pressed="${mode === m}" data-action="people-seg" data-key="${esc(key)}" data-mode="${m}">${text}</button>`;
    const n = rule.actors.length;
    return `<div class="agl-pcontrol"><div class="agl-pcontrol__row"><div class="ag-segmented" role="group" aria-label="Who knows: ${esc(label)}">${press('hidden', 'Hidden')}${press('party', 'Party')}</div>
      <details class="agl-pchars"${this.openChars === key ? ' open' : ''}><summary class="ag-btn ag-btn--sm${mode === 'actors' ? ' is-on' : ''}" aria-label="Characters who know: ${esc(label)}">Characters${n && mode === 'actors' ? ` (${n})` : ''} <i class="fa-solid fa-caret-down" aria-hidden="true"></i></summary>
        <div class="agl-pchars__pop">${chars.length ? chars.map(c => `<label class="ag-field ag-field--inline agl-switch"><input type="checkbox" data-people-actor="${esc(key)}" value="${esc(c.id)}" ${rule.actors.includes(c.id) ? 'checked' : ''}> ${esc(c.name)}</label>`).join('')
          : '<p class="agl-hint">No player characters yet (character Actors with a player owner).</p>'}</div></details></div>
      <div class="agl-pchips" role="group" aria-label="Can see this now"><span class="agl-hint">Can see:</span>${this.chipsOf(rule, chars).map(c => `<span class="ag-badge${c.cls}">${esc(c.text)}</span>`).join('')}</div></div>`;
  }
  bulkFor(id) {
    let b = this.bulk.get(id);
    if (!b) { b = {keys: new Set(), mode: 'party', chars: new Set()}; this.bulk.set(id, b); }
    return b;
  }
  bulkHtml(d, chars) {
    const b = this.bulkFor(d.id), known = new Set(chars.map(c => c.id));
    for (const id of [...b.chars]) if (!known.has(id)) b.chars.delete(id);
    const rows = [{key: 'discovery', label: 'Name and portrait', empty: false}, ...d.fields.map(f => ({key: f.key, label: f.label, empty: f.empty}))];
    for (const r of rows) if (r.empty) b.keys.delete(r.key);
    const st = bulkStatus({count: b.keys.size, mode: b.mode, charCount: b.chars.size});
    const note = this.note?.id === d.id ? this.note : null, warn = note && (note.tone === 'warn' || note.tone === 'danger');
    let canUndo = false; try { canUndo = people().canUndoReveal(d.id); } catch { /* not a GM */ }
    const {btn} = this.h;
    const radio = (m, text) => `<button type="button" role="radio" aria-checked="${b.mode === m}" tabindex="${b.mode === m ? 0 : -1}" data-mode="${m}">${text}</button>`;
    return `<section class="agl-pbulk" aria-label="Reveal several fields at once" data-people-bulk><h4>Reveal several fields at once</h4>
      <div class="agl-pbulk__cols">
        <fieldset class="agl-pbulk__group"><legend>Fields</legend>
          <div class="ag-cluster">${btn('people-bulk-keys', 'Select all revealable', {kind: 'sm ghost', data: {keys: 'all'}})}${btn('people-bulk-keys', 'Select none', {kind: 'sm ghost', data: {keys: 'none'}})}</div>
          ${rows.map(r => `<label class="ag-field ag-field--inline agl-switch"><input type="checkbox" data-people-bulk-key="${esc(r.key)}" ${b.keys.has(r.key) ? 'checked' : ''} ${r.empty ? 'disabled' : ''}> <span>${esc(r.label)}${r.empty ? ' <small>Not set</small>' : ''}</span></label>`).join('')}</fieldset>
        <fieldset class="agl-pbulk__group"><legend>Who</legend>
          <div class="ag-segmented" role="radiogroup" aria-label="Who learns the ticked fields" data-people-bulk-mode>${radio('hidden', 'Hidden')}${radio('party', 'Whole party')}${radio('actors', 'Chosen characters')}</div>
          <div role="group" aria-label="Characters">${chars.length ? chars.map(c => `<label class="ag-field ag-field--inline agl-switch"><input type="checkbox" data-people-bulk-char value="${esc(c.id)}" ${b.chars.has(c.id) ? 'checked' : ''}> <span>${esc(c.name)}${c.owners?.length ? ` <small>(${esc(c.owners.join(', '))})</small>` : ''}</span></label>`).join('')
            : '<p class="agl-hint">No player characters yet (character Actors with a player owner). The whole party still works.</p>'}</div>
          ${chars.length ? `<div class="ag-cluster">${btn('people-bulk-chars', 'All', {kind: 'sm ghost', data: {chars: 'all'}})}${btn('people-bulk-chars', 'Clear', {kind: 'sm ghost', data: {chars: 'none'}})}</div>` : ''}</fieldset></div>
      <div class="agl-pbulk__actions"><span class="agl-hint">One click:</span>
        ${btn('people-preset-basics', 'Reveal basics', {kind: 'sm', data: {preset: 'basics'}}).replace('<button ', `<button data-people-preset ${st.presetsOk ? '' : 'disabled '}`)}
        ${btn('people-preset-everything', 'Reveal everything player-safe', {kind: 'sm', data: {preset: 'everything'}}).replace('<button ', `<button data-people-preset ${st.presetsOk ? '' : 'disabled '}`)}
        <span class="agl-hint" data-people-reason ${st.presetsOk ? 'hidden' : ''}>These need an audience: choose Whole party, or tick at least one character.</span>
        ${btn('people-bulk-apply', st.label, {kind: 'primary sm'}).replace('<button ', `<button data-people-apply aria-describedby="agl-people-bulk-hint" ${st.disabled ? 'disabled ' : ''}`)}</div>
      <p class="agl-hint" id="agl-people-bulk-hint" data-people-bulk-hint>${esc(st.hint)}</p>
      <p class="agl-pnote${warn ? ' agl-pnote--warn' : ''}" role="status" aria-live="polite">${warn ? '<i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i> ' : ''}${esc(note?.text ?? '')}${canUndo ? ` ${btn('people-undo', 'Undo last reveal', {kind: 'sm ghost', icon: 'fa-solid fa-rotate-left'})}` : ''}</p></section>`;
  }
  linksHtml(d) {
    if (!d.links.length) return '<p class="agl-hint">No connections. Add links under Edit details.</p>';
    const how = people().deityLinks();
    return `<div class="agl-plinks">${d.links.map(l => {
      if (l.kind === 'deity') { const h = how(l); return h.open
        ? `<button type="button" class="ag-btn ag-btn--sm ag-btn--ghost agl-plink is-open" data-people-deity="${esc(l.id)}"><i class="fa-solid fa-sun" aria-hidden="true"></i> ${esc(l.name)}</button>`
        : `<span class="agl-plink agl-plink--deity" data-tooltip="${esc(h.title)}" data-tooltip-class="ag-tooltip">${esc(l.name)}</span>`; }
      return `<span class="agl-plink agl-plink--${esc(l.kind)}">${esc(l.name)}</span>`;
    }).join('')}</div>`;
  }
  revealsHtml(d, chars) {
    const {btn} = this.h;
    const fields = d.fields.map(f => `<div class="agl-pfield"><div class="agl-pfield__body"><div class="agl-plabel">${esc(f.label)}${f.edited ? ' <span class="ag-badge ag-badge--accent">Edited in your world</span>' : ''}</div>
      ${f.key === 'links' ? this.linksHtml(d) : f.empty ? '<p class="agl-hint">Not set.</p>' : `<p class="agl-pvalue">${esc(f.value)}</p>`}</div>${this.controlHtml(f.key, f.label, f.rule, f.mode, chars)}</div>`).join('');
    return `<div class="ag-section__head agl-preveals-head">${this.h.NOW}<span class="agl-hint">Each choice saves at once. Players see it next time they open the Codex.</span>
      ${btn('people-hide-all', 'Hide from players…', {kind: 'danger sm', icon: 'fa-solid fa-eye-slash'})}</div>
      ${this.bulkHtml(d, chars)}
      <div class="agl-pfield agl-pfield--discovery"><div class="agl-pfield__body"><div class="agl-plabel">Players know this person</div><p class="agl-hint">Name and portrait. Nothing else shows to a player until this includes them.</p></div>${this.controlHtml('discovery', 'who knows this person', d.discovery, d.discoveryMode, chars)}</div>
      ${fields}`;
  }
  editHtml(d) {
    const dr = this.draft?.id === d.id ? this.draft : null;
    const life = dr?.status ?? d.life.value;
    const edit = d.editFields.map(f => {
      const value = dr?.edits?.[f.key] ?? f.value, edited = value !== f.pack;
      const lock = f.gmOnly ? ` <span class="agl-lock" data-tooltip="Only you" data-tooltip-class="ag-tooltip"><i class="fa-solid fa-lock" aria-hidden="true"></i><span class="ag-sr-only">Only you</span></span>` : '';
      return `<div class="ag-field agl-field agl-pedit" data-people-editrow="${esc(f.key)}"><label for="agl-pedit-${esc(f.key)}">${esc(f.label)}${lock}</label>
        ${f.multiline ? `<textarea id="agl-pedit-${esc(f.key)}" rows="${f.rows}" data-people-edit="${esc(f.key)}" data-pack="${esc(f.pack)}">${esc(value)}</textarea>` : `<input type="text" id="agl-pedit-${esc(f.key)}" data-people-edit="${esc(f.key)}" data-pack="${esc(f.pack)}" value="${esc(value)}">`}
        <span class="agl-peditmark" data-people-editmark ${edited ? '' : 'hidden'}><span class="ag-badge ag-badge--accent">Edited in your world</span> <button type="button" class="ag-btn ag-btn--sm ag-btn--ghost" data-people-revert="${esc(f.key)}" aria-label="Revert ${esc(f.label)} to pack text">Revert to pack text</button></span></div>`;
    }).join('');
    const stat = d.gmFields.find(f => f.label === 'Stat block');
    const statText = stat ? (Array.isArray(stat.value) ? stat.value.join('\n') : stat.value) : '';
    return `<form class="agl-editor" data-editor="person" data-people-form autocomplete="off" onsubmit="return false">
      <p class="agl-hint">Your edits are a layer over the pack record: a Sync or re-import never overwrites them. Players see your edited text for any field you have revealed. Save Changes saves everything below.</p>
      <div class="ag-field agl-field"><label for="agl-people-status">Status</label><select id="agl-people-status" data-people-status aria-describedby="agl-people-status-hint">${STATUS_VALUES.map(v => `<option value="${v}"${v === life ? ' selected' : ''}>${esc(STATUS_LABELS[v])}</option>`).join('')}</select>
        <p class="agl-hint" id="agl-people-status-hint">Players see it only when you reveal Status on Reveals. It changes no Actor, token or combat state.</p></div>
      <div class="ag-field agl-field"><label for="agl-people-group">Group</label><input type="text" id="agl-people-group" data-people-group maxlength="${GROUP_LIMIT}" value="${esc(dr?.group ?? d.group)}">
        <p class="agl-hint">Cards with the same group sit together in a collapsible set on the players' list. Leave empty for Other people.</p></div>
      ${edit}
      ${stat ? `<div class="ag-field agl-field"><span class="agl-plabel">Stat block <span class="agl-lock" data-tooltip="Only you" data-tooltip-class="ag-tooltip"><i class="fa-solid fa-lock" aria-hidden="true"></i><span class="ag-sr-only">Only you</span></span> <span class="agl-hint">Read-only</span></span><p class="agl-pvalue">${esc(statText)}</p></div>` : ''}
      <div class="ag-field agl-field"><label for="agl-people-learned">What the party has learned</label><textarea id="agl-people-learned" rows="3" data-people-learned>${esc(dr?.learned ?? d.learned)}</textarea></div>
      <div class="ag-field agl-field"><label for="agl-people-links">Connections</label><input type="text" id="agl-people-links" data-people-links value="${esc(dr?.links ?? d.gmLinks.join(' '))}" aria-describedby="agl-people-links-hint"><p class="agl-hint" id="agl-people-links-hint">Ids separated by spaces: LOC-, FAC-, DEITY-, QUEST-, NPC-.</p></div>
      <div class="ag-field agl-field"><label for="agl-people-notes">Your notes <span class="agl-lock" data-tooltip="Only you" data-tooltip-class="ag-tooltip"><i class="fa-solid fa-lock" aria-hidden="true"></i><span class="ag-sr-only">Only you</span></span></label><textarea id="agl-people-notes" rows="3" data-people-notes>${esc(dr?.notes ?? d.notes)}</textarea></div>
      <footer class="ag-footer agl-footer">${this.h.btn('people-cancel', 'Cancel', {kind: 'ghost'})}<span class="ag-footer__status" role="status">${this.dirty ? 'Unsaved changes' : ''}</span>
        ${this.h.btn('people-save', this.dirty ? 'Save Changes •' : 'Save Changes', {kind: 'primary', icon: 'fa-solid fa-floppy-disk'})}</footer></form>`;
  }
  previewHtml(d, chars) {
    let body = '<p class="agl-hint">Choose the party or a character to see exactly what they receive.</p>';
    if (this.previewAs) {
      const ids = this.previewAs === 'party' ? [] : [this.previewAs];
      const entry = people().previewAs(ids).filter(e => e.id === d.id);
      body = renderPlayerPeopleHtml(entry.length ? entry : [], {deityLink: people().deityLinks()});
      if (!entry.length) body = '<p class="agl-hint">This player does not know this person yet.</p>';
      else if (entry.some(e => e.fields.some(f => f.links?.some(l => l.unknown && ['location', 'quest', 'renown'].includes(l.kind)))))
        body += '<p class="agl-hint">Places, quests and factions show as Unknown here. The player sees a name only if their own Codex, Quest Log or Renown shows it to them.</p>';
    }
    const opts = [{value: '', label: 'Choose who to preview'}, {value: 'party', label: 'The party'}, ...chars.map(c => ({value: c.id, label: c.owners?.length ? `${c.name} (${c.owners.join(', ')})` : c.name}))];
    return `<div class="agl-ppreview"><label class="ag-field ag-field--inline">Preview as <select data-people-preview aria-label="Preview as">${opts.map(o => `<option value="${esc(o.value)}"${o.value === this.previewAs ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select></label>${body}</div>`;
  }
  detailHtml(all) {
    const found = all.find(e => e.id === this.selectedId);
    if (!found) return `${this.empty('fa-address-book', 'No person chosen', 'Choose a person to set who knows what. Reveals, what the party has learned, connections and your notes are kept on re-import.')}<p class="agl-hint" role="status">${esc(this.message)}</p>`;
    const {btn, mark} = this.h;
    let chars = []; try { chars = people().characters(); } catch { chars = []; }
    const d = found, sub = this.sub;
    const panels = {reveals: this.revealsHtml(d, chars), edit: this.editHtml(d), preview: this.previewHtml(d, chars)};
    return `<div class="agl-pdetail__head">${portraitHtml(d.img, d.name, true)}<div class="agl-pdetail__title"><h2 class="agl-editor__title">${esc(d.name)}${d.onlyYou ? ` <span class="ag-badge" data-tooltip="Only you can see this person or its GM-only fields" data-tooltip-class="ag-tooltip">Only you</span>` : ''}${d.life.showChip ? ` <span class="ag-badge agl-life agl-life--${esc(d.life.value)}">${esc(d.life.chip)}</span>` : ''}</h2></div>
      ${btn('people-show', 'Show to Players', {icon: 'fa-solid fa-bullseye', data: {id: d.id}, title: 'Reveals the basics, then opens this person in the Codex window of the players you choose'})}${btn('people-reveal-to', 'Reveal to…', {icon: 'fa-solid fa-eye', data: {id: d.id}})}${d.uuid ? btn('people-open-actor', 'Actor sheet', {icon: 'fa-solid fa-user'}) : ''}${btn('people-close', '', {kind: 'ghost icon', icon: 'fa-solid fa-xmark', title: 'Close details'})}</div>
      ${subTabs({group: 'agl-people', label: 'Person sections', tabs: PEOPLE_TABS, selected: sub})}
      ${PEOPLE_TABS.map(t => `<section class="agl-subpanel" ${tabPanelAttrs('agl-people', t.id, {hidden: t.id !== sub})}>${panels[t.id]}</section>`).join('')}
      <p class="agl-hint" role="status">${esc(this.message)}</p>`;
  }

  // ---------- binding ----------
  bind(root) {
    bindFolds(root, mem());
    this.unbindTree?.();
    this.unbindTree = bindTree(root, {state: mem()});   // 0.63.0: the folders (GM list and player cards), as on the Things tab
    bindTablist(root.querySelector('.agl-people') ?? root);
    for (const g of root.querySelectorAll('[data-people-bulk-mode]')) bindRadioGroups(g);
    bindFileButtons(root, ([file]) => this.restoreFile(file).catch(this.h.notifyError));
    root.querySelector('#agl-people-search')?.addEventListener('input', e => { this.query = e.target.value; this.app.searchSoon('#agl-people-search'); });
    root.querySelector('#agl-people-filters-toggle')?.addEventListener('click', async () => {
      this.filtersOpen = mem().set('peopleFiltersOpen', !this.filtersOpen);
      await this.app.render(); this.app.focusBack('#agl-people-filters-toggle');
    });
    root.querySelector('[data-people-filter]')?.addEventListener('change', e => { this.stateFilter = e.target.value; this.app.render().then(() => this.app.focusBack('[data-people-filter="state"]')); });
    for (const b of root.querySelectorAll('.agl-people .ag-tabs--sub [data-tab]')) b.addEventListener('click', async () => {
      this.readForm(root);
      mem().set('peopleSub', b.dataset.tab); await this.app.render(); this.app.focusBack(`.agl-people .ag-tabs--sub [data-tab="${b.dataset.tab}"]`);
    });
    root.querySelector('[data-people-preview]')?.addEventListener('change', e => { this.previewAs = e.target.value; this.app.render().then(() => this.app.focusBack('[data-people-preview]')); });
    for (const el of root.querySelectorAll('[data-people-actor]')) el.addEventListener('change', () => this.run(async () => {
      this.openChars = el.dataset.peopleActor;
      await people().setReveal(this.selectedId, el.dataset.peopleActor, {mode: 'actor', actorId: el.value, on: el.checked});
      this.message = 'Saved. Players see the change next time they open the Codex.';
      await this.app.render(); this.app.focusBack(`[data-people-actor="${el.dataset.peopleActor}"][value="${el.value}"]`);
    }));
    for (const el of root.querySelectorAll('[data-people-deity]')) el.addEventListener('click', e => { e.preventDefault(); try { people().openDeity(el.dataset.peopleDeity); } catch (err) { ui.notifications?.warn(err.message); } });
    // Edit details: typing is a draft until Save Changes; "Edited in your world" and Revert follow the text live.
    const form = root.querySelector('[data-people-form]');
    if (form) {
      const note = () => { this.readForm(root); this.touch();
        form.querySelectorAll('[data-people-edit]').forEach(el => { const m = el.closest('[data-people-editrow]')?.querySelector('[data-people-editmark]'); if (m) m.hidden = el.value === el.dataset.pack; }); };
      form.addEventListener('input', note); form.addEventListener('change', note);
      for (const b of form.querySelectorAll('[data-people-revert]')) b.addEventListener('click', e => {
        e.preventDefault(); const el = form.querySelector(`[data-people-edit="${b.dataset.peopleRevert}"]`); if (!el) return;
        el.value = el.dataset.pack ?? ''; el.dispatchEvent(new Event('input', {bubbles: true})); el.focus?.();
      });
      this.guard.watch?.(form);
    }
    // Reveal-several panel: ticks live in memory and are reflected in place, so nothing re-renders and focus and scroll stay.
    const panel = root.querySelector('[data-people-bulk]');
    if (panel && this.selectedId) {
      const b = this.bulkFor(this.selectedId);
      for (const el of panel.querySelectorAll('[data-people-bulk-key]')) el.addEventListener('change', () => { if (el.checked) b.keys.add(el.dataset.peopleBulkKey); else b.keys.delete(el.dataset.peopleBulkKey); this.syncBulk(root); });
      for (const el of panel.querySelectorAll('[data-people-bulk-char]')) el.addEventListener('change', () => { if (el.checked) { b.chars.add(el.value); b.mode = 'actors'; } else b.chars.delete(el.value); this.syncBulk(root); });
      for (const r of panel.querySelectorAll('[data-people-bulk-mode] [role="radio"]')) r.addEventListener('click', () => { b.mode = r.dataset.mode; this.syncBulk(root); });
    }
  }
  /** Reflects the panel's ticks into the open window without a re-render. */
  syncBulk(root = this.app.element) {
    const panel = root?.querySelector?.('[data-people-bulk]'); if (!panel || !this.selectedId) return;
    const b = this.bulkFor(this.selectedId), st = bulkStatus({count: b.keys.size, mode: b.mode, charCount: b.chars.size});
    for (const r of panel.querySelectorAll('[data-people-bulk-mode] [role="radio"]')) { const on = r.dataset.mode === b.mode; r.setAttribute('aria-checked', on ? 'true' : 'false'); r.setAttribute('tabindex', on ? '0' : '-1'); }
    for (const el of panel.querySelectorAll('[data-people-bulk-key]')) el.checked = b.keys.has(el.dataset.peopleBulkKey);
    for (const el of panel.querySelectorAll('[data-people-bulk-char]')) el.checked = b.chars.has(el.value);
    const apply = panel.querySelector('[data-people-apply]'); if (apply) { apply.textContent = st.label; apply.disabled = st.disabled; }
    for (const el of panel.querySelectorAll('[data-people-preset]')) el.disabled = !st.presetsOk;
    const why = panel.querySelector('[data-people-reason]'); if (why) why.hidden = st.presetsOk;
    const hint = panel.querySelector('[data-people-bulk-hint]'); if (hint) hint.textContent = st.hint;
  }
  run(fn) { return fn().catch(err => { this.message = err?.message ?? String(err); ui.notifications?.error?.(this.message); this.app.render().catch(() => {}); }); }

  // ---------- actions ----------
  async onAction(action, el) {
    const app = this.app;
    if (action === 'people-fold') return undefined;   // opened and closed in place by the tree (things-tree-ui.mjs)
    if (action === 'people-refresh') { this.playerLoaded = false; await app.render(); return app.focusBack('[data-action="people-refresh"]'); }
    if (!this.gm) return undefined;
    switch (action) {
      case 'people-select':
        if (el.dataset.id === this.selectedId || !(await app.confirmDiscard())) return undefined;
        this.select(el.dataset.id); this.openChars = null; await app.render(); return app.focusBack(`[data-action="people-select"][data-id="${CSS.escape(el.dataset.id)}"]`);
      case 'people-clear': this.query = ''; this.stateFilter = 'all'; await app.render(); return app.focusBack('#agl-people-search');
      case 'people-close': if (!(await app.confirmDiscard())) return undefined; this.select(null); return app.render();
      case 'people-seg': return this.run(async () => {
        this.readForm();
        await people().setReveal(this.selectedId, el.dataset.key, {mode: el.dataset.mode});
        this.message = 'Saved. Players see the change next time they open the Codex.';
        await app.render(); app.focusBack(`[data-action="people-seg"][data-key="${el.dataset.key}"][data-mode="${el.dataset.mode}"]`);
      });
      case 'people-reveal-to': return this.run(() => this.revealTo(el.dataset.id));
      case 'people-show': return this.run(() => this.showToPlayers(el.dataset.id));
      case 'people-hide-all': return this.run(async () => {
        const e = people().get(this.selectedId);
        if (!(await confirmDanger(`Hide ${e.name} and every field from all players? What the party has learned and your notes are kept.`, {title: 'Hide this person from players?', yes: 'Hide from players'}))) return;
        for (const key of ['discovery', ...e.fields.map(f => f.key)]) await people().setReveal(e.id, key, {mode: 'hidden'});
        this.message = `${e.name} is hidden from players.`; await app.render(); app.focusBack('[data-action="people-hide-all"]');
      });
      case 'people-bulk-keys': { const b = this.bulkFor(this.selectedId); b.keys.clear();
        if (el.dataset.keys === 'all') app.element.querySelectorAll('[data-people-bulk-key]:not(:disabled)').forEach(k => b.keys.add(k.dataset.peopleBulkKey));
        return this.syncBulk(); }
      case 'people-bulk-chars': { const b = this.bulkFor(this.selectedId); b.chars.clear();
        if (el.dataset.chars === 'all') { app.element.querySelectorAll('[data-people-bulk-char]').forEach(c => b.chars.add(c.value)); b.mode = 'actors'; }
        return this.syncBulk(); }
      case 'people-bulk-apply': case 'people-preset-basics': case 'people-preset-everything': return this.run(async () => {
        const b = this.bulkFor(this.selectedId), id = this.selectedId, preset = action === 'people-preset-basics' ? 'basics' : action === 'people-preset-everything' ? 'everything' : null;
        const out = await runBulkReveal({svc: people(), id, bulk: b, preset, confirmHide: () => confirmDanger(
          `Hide ${b.keys.size} field${b.keys.size === 1 ? '' : 's'} of ${people().get(id).name} from all players? The Undo button stays available right after.`,
          {title: 'Hide these fields from players?', yes: `Hide ${b.keys.size} field${b.keys.size === 1 ? '' : 's'}`})});
        if (out.cancelled) return;
        this.note = {id, text: out.message, tone: out.tone}; this.message = out.ok ? 'Saved.' : out.message;
        ui.notifications?.[out.tone === 'danger' || out.tone === 'warn' ? 'warn' : 'info']?.(out.message);
        await app.render(); app.focusBack(`[data-action="${action}"]`);
      });
      case 'people-undo': return this.run(async () => {
        try { const r = await people().undoReveal(this.selectedId); this.note = {id: this.selectedId, text: r.message, tone: 'ok'}; this.message = 'Saved.'; ui.notifications?.info?.(r.message); }
        catch (err) { this.note = {id: this.selectedId, text: err.message, tone: 'warn'}; ui.notifications?.warn?.(err.message); }
        await app.render(); app.focusBack('[data-people-apply]');
      });
      case 'people-save': return this.run(async () => {
        this.readForm();
        const d = this.draft; if (!d) { this.message = 'Nothing to save.'; return app.render(); }
        let res;
        try { res = await people().setDetails(d.id, {learned: d.learned, notes: d.notes, links: d.links, group: d.group, status: d.status, edits: d.edits}); }
        catch (err) { this.message = err.message; ui.notifications?.error?.(err.message); await app.render(); return app.focusBack('[data-action="people-save"]'); }
        this.draft = null; this.guard.markClean();
        this.message = res.rejected.length ? `Saved. Not a linkable id, left out: ${res.rejected.join(', ')}. Use LOC-, FAC-, DEITY-, QUEST-, NPC- style ids.` : 'Saved.';
        ui.notifications?.[res.rejected.length ? 'warn' : 'info']?.(this.message);
        await app.render(); app.focusBack('[data-action="people-save"]');
      });
      case 'people-cancel': this.draft = null; this.guard.markClean(); this.message = 'Changes discarded.'; await app.render(); return app.focusBack('[data-action="people-cancel"]');
      case 'people-export': {
        const data = people().exportAll();
        const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}), a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = `AG_People_${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        this.message = 'People exported (GM file: it contains GM-only fields).'; await app.render(); return app.focusBack('[data-action="people-export"]');
      }
      case 'people-open-actor': {
        const uuid = people().get(this.selectedId).uuid, doc = uuid ? await (globalThis.fromUuid ?? foundry.utils.fromUuid)(uuid) : null;
        return doc?.sheet?.render?.({force: true});
      }
      default: return undefined;
    }
  }
  /** Reveal to… (a list row, the open person, an Actor sheet): pick characters and fields, confirm, apply through the GM-only api. */
  async revealTo(id) {
    const pick = await askRevealTo({entry: people().get(id), characters: people().characters()});
    if (pick) {
      const result = await people().setRevealMany(id, {fields: pick.fields, mode: pick.mode, characters: pick.characters});
      this.note = {id, text: result.message, tone: 'ok'}; this.message = 'Saved.'; ui.notifications?.info?.(result.message);
    }
    await this.app.render(); this.app.focusBack(`[data-action="people-reveal-to"][data-id="${CSS.escape(id)}"]`);
    return pick;
  }
  /** Show to Players (0.55.0): reveals the basics to the party or chosen characters, then opens this person on their screens. */
  async showToPlayers(id) {
    const entry = people().get(id);
    const pick = await askShowTo({kind: 'person', name: entry.name, characters: people().characters(), warn: t => ui.notifications?.warn?.(t)});
    if (pick) {
      const r = await people().show(id, pick.mode === 'party' ? {party: true} : {characters: pick.ids});
      this.message = showSummary(r); ui.notifications?.info?.(this.message);
    }
    await this.app.render(); this.app.focusBack(`[data-action="people-show"][data-id="${CSS.escape(id)}"]`);
    return pick;
  }
  /** Restore reveals… : plan, confirm, apply. A file that is not a People (or Manager NPC Codex) export is refused with the reason. */
  async restoreFile(file) {
    const plan = people().planImport(JSON.parse(await file.text()));
    if (plan.errors.length) { this.message = `${file.name} was not used: ${plan.errors.join(' ')}`; ui.notifications?.warn?.(this.message); return this.app.render(); }
    const yes = await confirmDanger(`Replace reveals, learned text, links and notes for ${plan.apply.length} ${plan.apply.length === 1 ? 'person' : 'people'} with the ones in ${file.name}?${plan.missing.length ? `\n${plan.missing.length} in the file are not in this world and are skipped.` : ''}\nNPC content is not changed; it comes from the package import.`,
      {title: 'Restore reveals?', yes: `Restore ${plan.apply.length} ${plan.apply.length === 1 ? 'person' : 'people'}`});
    if (!yes) return undefined;
    const r = await people().applyImport(plan);
    this.message = `Restored ${r.done}.${r.errors.length ? ` Not restored: ${r.errors.join('; ')}` : ''}`; ui.notifications?.[r.errors.length ? 'warn' : 'info']?.(this.message);
    return this.app.render();
  }
}
