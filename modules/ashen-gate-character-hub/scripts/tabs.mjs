/**
 * Combat, Inventory (character or stash), Magic and Features views. Every list is a column-headed list of item
 * cards (cards.mjs). The paper doll, initiative and rests are in character.mjs.
 */
import {esc} from './constants.mjs';
import {btn} from './buttons.mjs';
import {withManeuvers, superiorityStatus} from './maneuvers.mjs';
import {inventoryData, combatData, spellsData, featuresData} from './items.mjs';
import {partyStashHtml, partyStashUsable, electrumHidden} from './partners.mjs';
import {headerData} from './data.mjs';
import {canSee, hiddenBadge} from './visibility.mjs';
import {sectionHtml, sectionKey} from './collapse.mjs';
import {cardList, COLUMNS as C, containerLead, containerAttrs, flagBadges} from './cards.mjs';
import {professionRow} from './profession-name.mjs';
import {featureOrigins, hasPartnerOrigin, originGroups, originGroupKey} from './feature-origin.mjs';
import {activeHidden} from './hidden-groups.mjs';
import {ORGANIZE, listChoice, sortRows, groupRows, GROUP_BY, orderGroups, filterRows, FILTERS, actionLabel} from './organize.mjs';
import {favoritesSupported, isFavorite} from './item-actions.mjs';
import {tooltipAttrs} from './tooltips.mjs';
import {coinIcon} from './coins.mjs';
import {ADD_LABELS, addReason} from './item-add.mjs';
import {showDescriptions, descriptionsToggle, spellList, preparedIndicator, SPELL_COLUMNS, castingException} from './spell-rows.mjs';
import {preparationSummary} from './spell-prep.mjs';
import {showItemDescriptions, itemDescriptionsToggle, itemListFn, itemCols} from './item-rows.mjs';
import {stateBadge} from './compact-rows.mjs';

/** Kit empty state: a title and, optionally, the next step. */
const empty = (title, text = '') => `<div class="ag-empty"><p class="ag-empty__title">${esc(title)}</p>${text ? `<p class="ag-empty__text">${esc(text)}</p>` : ''}</div>`;
const pips = (value, max) => `${value} / ${max}`;
// 0.56.0: in the one-line rows Use is a fixed-width button (agch-use) so the actions track never changes size.
const useBtn = (row, off, compact = false) => row.usable ? btn('item-use', 'Use', {kind: 'sm', extra: compact ? 'agch-use agch-act agch-act--use' : '', icon: 'fa-solid fa-dice-d20', data: {id: row.id}, title: `Use ${row.name}`, disabled: off}) : '';
const attunedBadge = r => r.attuned ? '<span class="ag-badge ag-badge--accent" data-tooltip="Attuned"><i class="fa-solid fa-sun" aria-hidden="true"></i> Attuned</span>' : '';
/** The one-line rows keep only the state badges that matter at a glance, as icon and word: Equipped and Attuned. Everything else is in the open row. */
const equippedBadgeCompact = r => (r.equippable && r.equipped ? stateBadge('fa-shield-halved', 'Equipped') : '');
const attunedBadgeCompact = r => (r.attuned ? stateBadge('fa-sun', 'Attuned') : '');
/** Open-row facts the line no longer shows: equipped state, the weapon's mastery (its badge and rules tooltip). */
const itemExtraFacts = r => [...(r.equippable ? [['Equipped', r.equipped ? 'Yes' : 'No']] : []), ...(r.attuned ? [['Attuned', 'Yes']] : []), ...(r.mastery ? [['Mastery', {html: masteryBadge(r)}]] : [])];
/**
 * A weapon's mastery (0.30.0): the name from dnd5e's CONFIG.DND5E.weaponMasteries; hover shows dnd5e's own rules page
 * for it (rich tooltip) or, without dnd5e's tooltips, just the name. Dimmed when dnd5e says the character can't use it.
 */
export function masteryBadge(r) {
  const m = r?.mastery;
  if (!m) return '';
  const off = m.mastered === false, label = `${m.label} weapon mastery${off ? ' (not mastered by this character)' : ''}`;
  return `<span class="ag-badge agch-mastery${off ? ' is-off' : ' ag-badge--accent'}"${tooltipAttrs(m.reference, label, {kind: 'rule'})} aria-label="${esc(label)}"><i class="fa-solid fa-medal" aria-hidden="true"></i> ${esc(m.label)}</span>`;
}
/** The band at the top of a tab that stays in view while its list scrolls (0.30.0). 0.33.0 (CH-07): one toolbar row (Magic adds its spell levels). */
const stickyBand = html => `<div class="agch-sticky">${html}</div>`;

/**
 * The Add button at the right end of a tab's toolbar (0.45.0): "Add item…", "Add spell…", "Add feature…", "Add attack…".
 * Disabled, with the reason as its tooltip, for anyone who can't add (item-add.mjs checks again when it runs).
 */
export function addButton(ctx, tab) {
  const reason = addReason(ctx.actor, tab) || (ctx.editable ? '' : 'You can only add to a character you own.');
  return btn('item-add', ADD_LABELS[tab].button, {kind: 'sm', icon: 'fa-solid fa-plus', data: {tab}, title: reason || `${ADD_LABELS[tab].button.replace('…', '')} from the compendiums, or create one`, disabled: !!reason, aria: ADD_LABELS[tab].button});
}
const addEnd = (ctx, tab) => `<div class="ag-toolbar__end">${addButton(ctx, tab)}</div>`;
/** A list that takes dropped Items (0.45.0): the Hub's content drop handler reads data-item-drop. Not for observers. */
export const dropZone = (ctx, tab, html) => `<div class="agch-itemzone"${ctx.editable && !addReason(ctx.actor, tab) ? ` data-item-drop="${tab}"` : ''}>${html}</div>`;

/** Search box for a tab (filters rows by name without a re-render; the text is kept per tab). */
const searchBox = (ctx, what) => `<label class="ag-search agch-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-filter data-tab="${esc(ctx.tab ?? '')}" placeholder="Search ${esc(what)}" aria-label="Search ${esc(what)}" value="${esc(ctx.sheet?.filters?.[ctx.tab] ?? '')}" data-ag-always></label>`;
/** Group-by and sort selects for Combat, Magic and Features (remembered per user). Observers can use them too. */
function organizeSelects(tab, choice = null) {
  const o = ORGANIZE[tab], c = choice ?? listChoice(tab);
  const sel = (field, label, list) => `<label class="agch-orgsel"><span>${label}</span><select data-edit="list-sort" data-tab="${tab}" data-field="${field}" data-ag-always aria-label="${label}">${list.map(([k, l]) => `<option value="${k}"${c[field] === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  return sel('group', 'Group', o.groups) + sel('sort', 'Sort', o.sorts);
}
/** The favourite star (dnd5e's own favourites); nothing when this dnd5e version has none. */
function starBtn(actor, row, off) {
  if (!favoritesSupported(actor)) return '';
  const item = actor.items?.get?.(row.id), on = isFavorite(actor, item);
  return `<button type="button" class="agch-star${on ? ' is-on' : ''}" data-action="item-favorite" data-id="${esc(row.id)}" aria-pressed="${on}" data-tooltip="${on ? `Remove ${esc(row.name)} from favourites` : `Add ${esc(row.name)} to favourites`}" aria-label="${on ? 'Unfavourite' : 'Favourite'} ${esc(row.name)}"${off ? ' disabled' : ''}><i class="${on ? 'fa-solid' : 'fa-regular'} fa-star" aria-hidden="true"></i></button>`;
}
/** Favourites first, in their own group: the starred rows (they also stay in their normal group). */
function favouritesSection(actor, tab, rows, columns, card, expanded, list = null) {
  if (!favoritesSupported(actor)) return '';
  const favs = rows.filter(r => isFavorite(actor, actor.items?.get?.(r.id)));
  return favs.length ? sectionHtml(sectionKey(tab, 'favourites'), `<i class="fa-solid fa-star agch-star__head" aria-hidden="true"></i> Favourites <span class="ag-badge">${favs.length}</span>`, (list ?? itemListFn(false))(favs, columns, {card, expanded, listKey: `${tab}-fav`})) : '';
}

// ---------- Combat ----------
/** Action-type chips for the dnd5e activation types these rows have (only when there is more than one). */
function actionChips(tab, all, f) {
  const types = orderGroups([...new Set(all.map(r => r.actType || 'none'))].map(k => ({key: k, label: actionLabel(k === 'none' ? '' : k)})), 'action').map(g => g.key);
  return types.length > 1 ? types.map(t => filterBtn(tab, 'action', t, esc(actionLabel(t === 'none' ? '' : t)), f.action === t, `Show only ${actionLabel(t === 'none' ? '' : t)}`)).join('') : '';
}
/**
 * Combat (0.31.0): one list grouped by main category (Combat, Professions, Consumables, Features, Trinkets) or by action
 * type, with search, sort, filter chips and favourites like Magic and Features; the search, selects and chips sit in
 * 0.30.0's frozen band (stickyBand).
 */
function combatTab(ctx) {
  const {actor, editable, sheet} = ctx, off = !editable, d = combatData(actor), h = headerData(actor), expanded = sheet?.expanded;
  const {group, sort} = listChoice('combat'), f = sheet?.listFilters?.combat ?? {};
  // dnd5e's damage labels include healing (heal activities), so the column is headed Dice (0.55.0; it was Damage / Healing).
  const dmg = {...C.damage, label: 'Dice'};
  const weaponCols = [dmg, C.toHit, C.range, C.properties], actionCols = [C.range, dmg, C.uses, C.recovery], mixedCols = [dmg, C.toHit, C.range, C.uses];
  const compact = !showItemDescriptions(), list = itemListFn(compact, 'combat'), late = cols => itemCols(cols, compact);
  // 0.56.0: one-line rows keep Equipped / Attuned beside the name; mastery and "not equipped" are in the open row. The long rows keep their chips.
  const card = r => ({iconUse: !off, controls: useBtn(r, off, compact), star: starBtn(actor, r, off),
    badges: compact ? `${equippedBadgeCompact(r)}${attunedBadgeCompact(r)}` : `${masteryBadge(r)}${r.type === 'weapon' && !r.equipped ? '<span class="ag-badge">Not equipped</span>' : ''}${attunedBadge(r)}`,
    extraFacts: itemExtraFacts(r)});
  const shown = sortRows(filterRows(d.rows, f), sort);
  const groups = orderGroups(groupRows(shown, group === 'none' ? () => null : GROUP_BY[group], {allLabel: 'Everything'}), group);
  const colsFor = g => late(group !== 'category' ? mixedCols : g.key === 'combat' ? weaponCols : actionCols);
  const sections = groups.map(g => sectionHtml(sectionKey('combat', group, g.key), `${esc(g.label)} <span class="ag-badge">${g.items.length}</span>`, list(g.items, colsFor(g), {card, expanded, listKey: `combat-${group}-${g.key}`}))).join('');
  const toolbar = `<div class="ag-toolbar agch-toolbar">${searchBox(ctx, 'weapons and actions')}${filtersControl(ctx, 'combat', `${actionChips('combat', d.rows, f)}${filterToggles('combat', f)}`, `<div class="agch-filtermenu__opts">${itemDescriptionsToggle()}</div>`)}
    <div class="ag-toolbar__end">${h.hp.value <= 0 ? btn('roll-death', 'Death save', {icon: 'fa-solid fa-dice-d20', disabled: off}) : ''}${addButton(ctx, 'combat')}</div></div>`;
  const body = sections || (d.rows.length ? empty('Nothing matches.', 'Change the search or use Clear filters.') : empty('No weapons or actions yet.', 'Weapons, and items or features you can use, show here.'));
  // 0.79.0: a Battle Master sees the Superiority Dice left (and their size) at the top of Combat.
  const sup = superiorityStatus(actor);
  const supLine = sup ? `<p class="agch-superiority${sup.left === 0 ? ' is-empty' : ''}"><i class="fa-solid fa-dice-d20" aria-hidden="true"></i> ${esc(sup.text)}${sup.left === 0 ? ' <span class="ag-badge">None left until a rest</span>' : ''}</p>` : '';
  return dropZone(ctx, 'combat', `${stickyBand(toolbar)}
    ${supLine}${favouritesSection(actor, 'combat', shown, late(mixedCols), card, expanded, list)}${body}
    <p class="agch-muted agch-hint">Use opens dnd5e's own usage dialog: attacks, damage, targets and resource use happen there. Initiative rolls from the tile on the left. Hide unequipped leaves out weapons and gear you carry but have not equipped. Add attack… picks a weapon or an attack feature from the compendiums, or creates one; you can also drop an item here.</p>`);
}

// ---------- Inventory ----------
/** True when any item the character owns (containers' contents too: they are Items on the Actor) has "diamond" in its name. */
export const hasDiamond = actor => [...(actor?.items ?? [])].some(i => /diamond/i.test(String(i.name ?? '')));
// 0.54.0: the diamond message is a character notice in the window's title bar (header-notice.mjs), not an Inventory banner.

/**
 * Carried weight (0.30.0): a small kit meter beside the coin purse, filled with dnd5e's carried weight against its
 * carrying capacity (system.attributes.encumbrance). Nothing when dnd5e gives no capacity.
 */
export function weightBar(enc) {
  if (!enc) return '';
  const text = `${enc.value} / ${enc.max} ${enc.units}`, tip = `Carried weight ${text} (dnd5e's carrying capacity)${enc.over ? ': over capacity' : ''}`;
  return `<span class="ag-meter${enc.over ? ' ag-meter--danger' : ''} agch-weight" data-tooltip="${esc(tip)}"><span class="ag-meter__label agch-weight__label"><i class="fa-solid fa-weight-hanging" aria-hidden="true"></i><span class="ag-sr-only">Carried weight</span></span><span class="ag-meter__value">${esc(text)}</span><span class="ag-meter__track" role="progressbar" aria-valuemin="0" aria-valuemax="${enc.max}" aria-valuenow="${Math.min(enc.value, enc.max)}" aria-valuetext="${esc(text)}" aria-label="${esc(tip)}" style="--ag-meter:${enc.pct}%"><span class="ag-meter__fill"></span></span></span>`;
}
/** The coin purse and the weight bar beside it, at the top of the Inventory list (it scrolls with the list since 0.33.0). */
function purseHtml(ctx, d) {
  const off = !ctx.editable;
  // Electrum follows Utilities' "Use electrum" (off: no ep box, unless the character still has some: then it shows dimmed).
  const offEp = electrumHidden(), coins = d.currency.filter(c => !(offEp && c.key === 'ep' && !c.value));
  const coinBox = c => { const dim = offEp && c.key === 'ep';
    return `<label class="agch-coin agch-coin--${esc(c.key)}${dim ? ' is-off' : ''}"${dim ? ' data-tooltip="Electrum is off in Utilities. This character still has some; you can lower it but not add any."' : ` data-tooltip="${esc(c.label)}"`}>${coinIcon(c.key)}<span>${esc(c.abbr)}</span><input type="number" min="0" step="1"${dim ? ` max="${c.value}"` : ''} data-edit="currency" data-key="${esc(c.key)}" value="${c.value}" aria-label="${esc(c.label)}"${off ? ' disabled' : ''}></label>`; };
  return `<div class="agch-purse"><div class="agch-currency agch-coins" role="group" aria-label="Currency">${coins.map(coinBox).join('')}</div>${weightBar(d.encumbrance)}</div>${offEp && coins.some(c => c.key === 'ep') ? '<p class="agch-muted agch-ep-off">Electrum is off in Utilities: it only shows because this character still has some. You can lower it but not add any.</p>' : ''}`;
}

function inventoryTab(ctx, d = inventoryData(ctx.actor)) {
  const {actor, editable, sheet} = ctx, off = !editable, toParty = partyStashUsable(), expanded = sheet?.expanded;
  const qtyField = r => `<input type="number" min="0" step="1" data-edit="item-qty" data-id="${esc(r.id)}" value="${r.quantity}" aria-label="${esc(r.name)} quantity"${off ? ' disabled' : ''}>`;
  const minusBtn = r => btn('item-qty', '', {kind: 'sm', icon: 'fa-solid fa-minus', data: {id: r.id, step: -1}, title: `One fewer ${r.name}`, disabled: off || r.quantity <= 0});
  const plusBtn = r => btn('item-qty', '', {kind: 'sm', icon: 'fa-solid fa-plus', data: {id: r.id, step: 1}, title: `One more ${r.name}`, disabled: off});
  const compact = !showItemDescriptions(), list = itemListFn(compact, 'inventory');
  // 0.57.0: on the one-line row Quantity is just the number field (typing works as before); minus and plus are in the open row at every width (0.57.1: and the field too, once Qty has left the line).
  const qty = {...C.quantity, fact: r => String(r.quantity), render: r => compact ? `<span class="agch-qty">${qtyField(r)}</span>` : `<span class="agch-qty">${minusBtn(r)}${qtyField(r)}${plusBtn(r)}</span>`};
  const columns = itemCols([qty, C.weight, C.value, C.uses], compact);
  // 0.56.0: the one-line rows give each action a fixed slot (Use, Equip / Unequip, Attune, Move to stash), empty when it does not apply,
  // so the buttons line up in every row. They are labelled when the Hub is wide and an icon cluster (aria-label and tooltip kept) below that.
  const slot = k => `<span class="agch-act agch-act--${k}" aria-hidden="true"></span>`;
  // 0.57.0: Equip / Equipped and Attune / Attuned are toggle buttons in the pinned track, like Magic's Prepare / Prepared: the same size
  // in both states, gold fill and the word (Equipped, Attuned) when on, aria-pressed always; icon-only below the label step.
  const toggle = (action, on, word, onWord, icon, slotName, r, data, tip) => btn(action, on ? onWord : word, {kind: on ? 'primary' : 'sm', extra: `agch-act agch-tog agch-act--${slotName}${on ? ' is-on' : ''}`, icon: `fa-solid ${icon}`, data, title: tip, aria: `${on ? onWord : word} ${r.name}`, pressed: on, disabled: off});
  const controls = r => compact ? [
    r.usable && r.type === 'consumable' ? useBtn(r, off, true) : slot('use'),
    r.equippable ? toggle(r.equipped ? 'item-unequip' : 'item-equip', r.equipped, 'Equip', 'Equipped', 'fa-shield-halved', 'equip', r, {id: r.id}, `${r.equipped ? 'Unequip' : 'Equip'} ${r.name}`) : slot('equip'),
    r.canAttune ? toggle('item-attune', r.attuned, 'Attune', 'Attuned', 'fa-sun', 'attune', r, {id: r.id, attuned: r.attuned ? 0 : 1}, `${r.attuned ? 'End attunement to' : 'Attune to'} ${r.name}${r.attunement === 'optional' ? ' (attunement optional)' : ' (requires attunement)'}`) : slot('attune'),
    toParty ? btn('item-deposit', '', {kind: 'sm', extra: 'agch-act agch-act--stash', icon: 'fa-solid fa-people-carry-box', data: {id: r.id}, title: `Move ${r.name} to the stash`, disabled: off}) : slot('stash')
  ].join('') : [
    r.usable && r.type === 'consumable' ? useBtn(r, off) : '',
    r.equippable ? btn(r.equipped ? 'item-unequip' : 'item-equip', r.equipped ? 'Unequip' : 'Equip', {kind: r.equipped ? 'primary' : 'sm', data: {id: r.id}, disabled: off}) : '',
    r.canAttune ? btn('item-attune', r.attuned ? 'Unattune' : 'Attune', {kind: 'sm', data: {id: r.id, attuned: r.attuned ? 0 : 1}, title: r.attunement === 'optional' ? 'Attunement optional' : 'Requires attunement', disabled: off}) : '',
    toParty ? btn('item-deposit', '', {kind: 'sm', icon: 'fa-solid fa-people-carry-box', data: {id: r.id}, title: `Move ${r.name} to the stash`, disabled: off}) : ''
  ].join('');
  // 0.57.1: minus and plus are always here; the number field joins them once Qty has left the line (CSS shows agch-crow__qtyfield at that step).
  const qtyRow = r => `<div class="agch-crow__qtyrow"><span>Quantity</span>${minusBtn(r)}<span class="agch-crow__qtyfield">${qtyField(r)}</span>${plusBtn(r)}</div>`;
  const card = r => ({iconUse: !off, controls: controls(r), lead: containerLead(r), star: starBtn(actor, r, off),
    badges: compact ? '' : `${masteryBadge(r)}${attunedBadge(r)}`,
    extraFacts: [...itemExtraFacts(r), ...(r.canAttune ? [['Attunement', r.attuned ? 'Attuned' : r.attunement === 'optional' ? 'Optional, not attuned' : 'Required, not attuned']] : [])], ...(compact ? {detailExtra: qtyRow(r)} : {})});
  // A container's contents sit in a folding row under it (fold state shared with headings).
  const after = r => r.contents?.length ? `<li class="agch-contents"${containerAttrs(r)}>${list(r.contents, columns, {card, expanded, listKey: `inv-${r.id}`, nested: true})}</li>` : '';
  const groups = d.groups.map(g => sectionHtml(sectionKey('inventory', g.type), esc(g.label), list(g.items, columns, {card, after, expanded, listKey: `inv-${g.type}`}))).join('') || empty('No items yet.', 'Items on this character show here.');
  return `${groups}
    <p class="agch-muted agch-hint">Equipped items also show in the slots around the portrait.${toParty ? ' <i class="fa-solid fa-people-carry-box" aria-hidden="true"></i> moves an item to the stash; take items back from Stash.' : ''}</p>`;
}

/** Inventory: this character's items, or (toggle) the stash and purse (Ashen Gate | Party Fund). Players only get the views shown to them. */
function inventoryShell(ctx) {
  const mine = canSee('inventory'), stash = canSee('partyStash') || canSee('partyFund');
  const party = stash && (ctx.sheet?.invView === 'party' || !mine), d = party ? null : inventoryData(ctx.actor);
  const seg = (view, label, part) => `<button type="button" data-action="inv-view" data-view="${view}" data-ag-always role="radio" aria-checked="${(view === 'party') === party}">${esc(label)}${hiddenBadge(part)}</button>`;
  const segs = mine && stash ? `<div class="ag-segmented agch-seg" role="radiogroup" aria-label="Whose items">${seg('character', 'Character', 'inventory')}${seg('party', 'Stash', 'partyStash')}</div>` : '';
  const html = `${stickyBand(`<div class="ag-toolbar agch-toolbar">${segs}
    ${searchBox(ctx, 'items')}${d ? filtersControl(ctx, 'inventory', '', `<div class="agch-filtermenu__opts">${itemDescriptionsToggle()}</div>`, {label: 'View', title: 'View', icon: 'fa-sliders'}) : ''}
    ${d ? `<span class="ag-badge${d.attunement.value > d.attunement.max ? ' ag-badge--danger' : ''}" data-tooltip="Attuned items">Attuned ${d.attunement.value} / ${d.attunement.max}</span>` : ''}${d ? addEnd(ctx, 'inventory') : ''}</div>`)}
    ${d ? purseHtml(ctx, d) : ''}${party ? partyStashHtml(ctx.actor) : inventoryTab(ctx, d)}`;
  return party ? html : dropZone(ctx, 'inventory', html);
}

// ---------- Filters (Magic, Features) ----------

const filterBtn = (tab, key, value, label, on, title = '') => `<button type="button" class="ag-chip agch-filter" data-action="list-filter" data-tab="${tab}" data-key="${key}" data-value="${esc(value)}" data-ag-always aria-pressed="${on}"${title ? ` data-tooltip="${esc(title)}"` : ''}>${label}</button>`;
/** Toggle buttons for a tab's filters. f is the sheet's filter state for the tab. */
function filterToggles(tab, f) {
  return FILTERS[tab].map(([k, label]) => filterBtn(tab, k, '1', esc(label), !!f[k])).join('');
}
const isOn = v => v !== null && v !== undefined && v !== false;
/** How many of a tab's filters are on (Magic's spell level is not counted: its strip shows it). */
export const activeFilters = (tab, f = {}) => Object.entries(f).filter(([k, v]) => isOn(v) && !(tab === 'magic' && k === 'level')).length;
/**
 * Filters (n) (0.33.0, CH-07): one button in the toolbar opens a popover with Group, Sort and the filter chips; n counts
 * the filters that are on. Clear filters sits beside it while any filter is on. The popover is a Hub menu
 * (sheet.menu 'filters:<tab>'), so a click outside or Escape closes it.
 */
export function filtersControl(ctx, tab, chips, extra = '', {label = 'Filters', title = 'Group, sort and filter', icon = 'fa-filter', choice = null} = {}) {
  const f = ctx.sheet?.listFilters?.[tab] ?? {}, n = activeFilters(tab, f), open = ctx.sheet?.menu === `filters:${tab}`;
  const any = Object.values(f).some(isOn);
  const pop = open ? `<div class="agch-menu agch-filtermenu" role="group" aria-label="${esc(title)}">
      <header class="agch-menu__head"><strong>${esc(title)}</strong>${btn('menu-close', '', {kind: 'ghost', icon: 'fa-solid fa-xmark', title: 'Close', always: true})}</header>
      ${ORGANIZE[tab] ? `<div class="agch-filtermenu__selects">${organizeSelects(tab, choice)}</div>` : ''}${chips ? `<div class="agch-filters" role="group" aria-label="Filters">${chips}</div>` : ''}${extra}</div>` : '';
  return `<span class="agch-filterwrap"><button type="button" class="ag-btn ag-btn--sm agch-filtersbtn${n ? ' is-on' : ''}" data-action="filters-menu" data-tab="${tab}" data-ag-always aria-haspopup="true" aria-expanded="${open}"><i class="fa-solid ${icon}" aria-hidden="true"></i><span>${esc(label)}${n ? ` (${n})` : ''}</span></button>${pop}</span>
    ${any ? `<button type="button" class="ag-chip agch-filter agch-filter--clear" data-action="list-filter" data-tab="${tab}" data-key="clear" data-ag-always>Clear filters</button>` : ''}`;
}

// ---------- Magic ----------
function magicTab(ctx) {
  const {actor, editable, sheet} = ctx, off = !editable, d = spellsData(actor), expanded = sheet?.expanded;
  if (!d.levels.length && !d.pact) return dropZone(ctx, 'magic', `${stickyBand(`<div class="ag-toolbar agch-toolbar">${addEnd(ctx, 'magic')}</div>`)}${empty('No spells yet.', 'Add a spell, or drop one here.')}`);
  const {group, sort} = listChoice('magic'), f = sheet?.listFilters?.magic ?? {};
  const long = showDescriptions();
  // 0.55.0: in the one-line rows Prepare, Prepared and Always are the same size (only the colour and the text differ); a spell with
  // nothing to prepare keeps an empty slot so Cast stays in its column.
  const prepBtn = s => btn('spell-prepare', s.prepared ? 'Prepared' : 'Prepare', {kind: long ? (s.prepared ? 'primary' : 'sm') : 'sm', extra: long ? '' : `agch-prep${s.prepared ? ' ag-btn--primary is-prepared' : ''}`, data: {id: s.id}, title: s.prepared ? 'Unprepare' : 'Prepare', disabled: off});
  const prep = s => s.always ? `<span class="ag-badge${long ? '' : ' agch-prep agch-prep--always'}" data-tooltip="Always prepared">Always</span>`
    : s.canPrepare ? prepBtn(s) : long ? '' : '<span class="agch-prep agch-prep--none" aria-hidden="true"></span>';
  // Long rows keep 0.33.0's four fact columns, with the spell level and school beside the name (unless the list is grouped by them).
  const columns = long ? [C.castTime, C.range, C.duration, C.components] : SPELL_COLUMNS;
  const spellBadges = r => long ? `${group === 'level' ? '' : `<span class="ag-badge">${esc(r.facts.level || (r.level ? `Level ${r.level}` : 'Cantrip'))}</span>`}${group === 'school' || !r.facts.school ? '' : `<span class="ag-badge">${esc(r.facts.school)}</span>`}` : `${flagBadges(r.facts).trim()}${castingException(r.facts)}`.trim();
  const list = long ? (rows, cols, o) => cardList(rows, cols, {...o, cls: 'agch-spelllist'}) : spellList;
  const castBtn = s => btn('item-use', 'Cast', {kind: 'sm', extra: long ? '' : 'agch-cast', icon: 'fa-solid fa-wand-sparkles', data: {id: s.id}, title: `Cast ${s.name}`, disabled: off});
  const card = s => ({iconUse: !off, controls: `${prep(s)}${castBtn(s)}`, star: starBtn(actor, s, off), badges: spellBadges(s)});
  const all = d.levels.flatMap(l => l.spells), shown = filterRows(all, f, {slotsLeft: d.slotsLeft, pact: d.pact});
  const slotBadge = l => l.slots ? ` <span class="ag-badge" data-tooltip="Slots left">${pips(l.slots.value, l.slots.max)} slots</span>` : '';
  // Spell-level buttons (dnd5e's slots): click to show only that level, again to show all.
  const strip = `<div class="agch-slotstrip" role="group" aria-label="Show one spell level">${d.levels.filter(l => l.spells.length || l.slots).map(l =>
    filterBtn('magic', 'level', String(l.level), `${esc(l.label)}${l.slots ? ` <b>${pips(l.slots.value, l.slots.max)}</b>` : ''}`, f.level !== null && f.level !== undefined && Number(f.level) === l.level, `Show only ${l.label}${l.slots ? ` (${l.slots.value} of ${l.slots.max} slots left)` : ''}`)).join('')}
    ${d.pact ? `<span class="ag-badge" data-tooltip="Pact Magic slots">Pact (level ${d.pact.level}) ${pips(d.pact.value, d.pact.max)}</span>` : ''}${preparedIndicator(preparationSummary(actor))}</div>`;
  let sections;
  if (group === 'level') {
    sections = d.levels.filter(l => f.level === null || f.level === undefined || Number(f.level) === l.level).map(l => {
      const rows = sortRows(shown.filter(s => s.level === l.level), sort);
      return rows.length || !l.spells.length ? sectionHtml(sectionKey('magic', l.level), `${esc(l.label)}${slotBadge(l)}`, rows.length ? list(rows, columns, {card, expanded, listKey: `magic-${l.level}`}) : empty('No spells at this level.')) : '';
    }).join('');
  } else {
    const groups = groupRows(sortRows(shown, sort), group === 'none' ? () => null : GROUP_BY[group], {allLabel: 'All spells'});
    orderGroups(groups, group);
    sections = groups.map(g => sectionHtml(sectionKey('magic', group, g.key), esc(g.label), list(g.items, columns, {card, expanded, listKey: `magic-${group}-${g.key}`}))).join('');
  }
  return dropZone(ctx, 'magic', `${stickyBand(`<div class="ag-toolbar agch-toolbar">${searchBox(ctx, 'spells')}${filtersControl(ctx, 'magic', filterToggles('magic', f), `<div class="agch-filtermenu__opts">${descriptionsToggle()}</div>`)}${addEnd(ctx, 'magic')}</div>${strip}`)}
    ${favouritesSection(actor, 'magic', sortRows(shown, sort), columns, card, expanded, list)}${sections || empty('Nothing matches.', 'Change the search or use Clear filters.')}
    <p class="agch-muted agch-hint">Cast opens dnd5e's casting dialog (slot level, upcasting and consumption). Castable only: cantrips, and prepared spells with a slot of their level or higher left. Add spell… picks a spell from the compendiums or creates one; you can also drop one here. The star is dnd5e's own favourite (also on the standard sheet).</p>`);
}

// ---------- Features ----------
/** 0.62.0: the "Hidden groups (n)" control above the list: opens the list of hidden groups, each with Show, plus Show all. */
function hiddenGroupsBar(groups, open, off) {
  const items = open ? `<ul class="agch-hiddengroups__list">${groups.map(g => `<li><span>${esc(g.label)}</span>${btn('group-show', 'Show', {kind: 'sm', icon: 'fa-solid fa-eye', data: {key: g.key}, title: `Show ${g.label} in this list again`, aria: `Show ${g.label}`, disabled: off})}</li>`).join('')}
    ${groups.length > 1 ? `<li>${btn('group-show-all', 'Show all', {kind: 'sm', title: 'Show every hidden group again', disabled: off})}</li>` : ''}</ul>` : '';
  return `<div class="agch-hiddengroups"><button type="button" class="ag-btn ag-btn--sm" data-action="hidden-groups-toggle" data-ag-always aria-expanded="${open}" data-tooltip="Groups hidden from this list. Nothing is deleted."><i class="fa-solid fa-eye-slash" aria-hidden="true"></i><span>Hidden groups (${groups.length})</span></button>${items}</div>`;
}
function featuresTab(ctx) {
  const {actor, editable, sheet} = ctx, off = !editable, d = featuresData(actor), expanded = sheet?.expanded;
  const raw = d.groups.flatMap(g => g.items.map(r => ({...r, typeKey: g.key, typeLabel: g.label})));
  const origins = featureOrigins(actor, raw);   // 0.58.0: Origin grouping; the default is Origin only when a profession or Cinder feature is there
  const all = raw.map(r => professionRow(r, origins.get(r.id)));   // 0.62.1: a profession's rows read without " — Profession"; search still matches the full name
  const {group, sort} = listChoice('features', {group: hasPartnerOrigin(origins) ? 'origin' : 'type'}), f = sheet?.listFilters?.features ?? {};
  const compact = !showItemDescriptions(), list = itemListFn(compact, 'features');
  const typeCol = {...C.type, render: r => esc(r.typeLabel || r.facts.type || '—'), tip: r => r.typeLabel || r.facts.type, fact: r => r.typeLabel || r.facts.type};
  const columns = itemCols([...(group === 'type' ? [] : [typeCol]), ...(group === 'activation' ? [] : [C.activation]), C.uses, C.recovery], compact);
  const card = r => ({iconUse: !off, controls: useBtn(r, off, compact), star: starBtn(actor, r, off)});
  // 0.62.0: hidden Origin groups (hidden-groups.mjs) leave the list in every Group view; the Items themselves are untouched.
  const originAll = originGroups(all, origins), hiddenSet = activeHidden(actor, originAll), hiddenGroups = originAll.filter(g => hiddenSet.has(g.key));
  const rowHidden = r => hiddenSet.has(originGroupKey(origins.get(r.id)));
  const visible = hiddenSet.size ? all.filter(r => !rowHidden(r)) : all, shown = filterRows(visible, f);
  const hideBtn = g => g.section === 'profession' && !off ? btn('group-hide', 'Hide', {kind: 'sm', icon: 'fa-solid fa-eye-slash', data: {key: g.key}, title: `Hide ${g.label} from this list (nothing is deleted)`, aria: `Hide ${g.label}`, extra: 'agch-sec__hide'}) : '';
  const groups0 = group === 'origin' ? originGroups(sortRows(shown, sort), origins).map(g => ({...g, headEnd: hideBtn(g)})) : group === 'type' ? d.groups.map(g => ({key: g.key, label: g.label, items: sortRows(shown.filter(r => r.typeKey === g.key), sort)})).filter(g => g.items.length)
    : orderGroups(groupRows(sortRows(shown, sort), group === 'none' ? () => null : GROUP_BY[group], {allLabel: 'All features'}), group);
  const groups = withManeuvers(actor, groups0);   // 0.76.6: Battle Master maneuvers in their own "Maneuvers" group
  const one = g => sectionHtml(sectionKey('features', group === 'type' ? g.key : `${group}-${g.key}`), esc(g.label), list(g.items, columns, {card, expanded, listKey: `features-${group}-${g.key}`}), {headEnd: g.headEnd ?? ''});
  // 0.72.0: in the Origin view every profession's section sits under one collapsible "Professions" header (default open, remembered like the others).
  const profs = group === 'origin' ? groups.filter(g => g.section === 'profession') : [];
  const sections = groups.map(g => {
    if (!profs.includes(g)) return one(g);
    return g === profs[0] ? sectionHtml(sectionKey('features', 'professions-all'), 'Professions', profs.map(one).join(''), {extra: 'agch-sec--parent'}) : '';
  }).join('');
  const hiddenBar = hiddenGroups.length ? hiddenGroupsBar(hiddenGroups, sheet?.hiddenGroupsOpen === true, off) : '';
  const emptyState = all.length ? (visible.length ? empty('Nothing matches.', 'Change the search or use Clear filters.') : empty('All groups are hidden.', 'Use Hidden groups above to show them again. Nothing was deleted.')) : empty('No features yet.', 'Class, species and other features show here.');
  // Action-type buttons for the dnd5e activation types these features have.
  const actBtns = actionChips('features', all, f);
  return dropZone(ctx, 'features', `${stickyBand(`<div class="ag-toolbar agch-toolbar">${searchBox(ctx, 'features')}${filtersControl(ctx, 'features', `${actBtns}${filterToggles('features', f)}`, `<div class="agch-filtermenu__opts">${itemDescriptionsToggle()}</div>`, {choice: {group, sort}})}${addEnd(ctx, 'features')}</div>`)}
    ${hiddenBar}${favouritesSection(actor, 'features', sortRows(shown, sort), columns, card, expanded, list)}${sections || emptyState}
    <p class="agch-muted agch-hint">Class, species and background are on the card at the top of the character. Level up is under the character's name; it opens dnd5e's own advancement. Add feature… picks a feature from the compendiums or creates one; you can also drop one here. The star is dnd5e's own favourite (also on the standard sheet).</p>`);
}

export const ITEM_TABS = [
  {id: 'combat', label: 'Combat', icon: 'fa-solid fa-khanda', render: combatTab, parts: ['combat']},
  {id: 'inventory', label: 'Inventory', icon: 'fa-solid fa-sack', render: inventoryShell, parts: ['inventory', 'partyStash', 'partyFund']},
  {id: 'magic', label: 'Magic', icon: 'fa-solid fa-wand-sparkles', render: magicTab, parts: ['magic']},
  {id: 'features', label: 'Features', icon: 'fa-solid fa-star', render: featuresTab, parts: ['features']}
];
