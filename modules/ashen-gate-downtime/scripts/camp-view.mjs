/**
 * HTML for the Camp view. Pure: a context in, a string out, using the shared kit's classes (the layout classes are agdt-camp-*).
 * The picture itself is not drawn here (the overlay keeps one <img> so a redraw never reloads it); this draws everything on top of it:
 * skip link, panel, places (as buttons, in list order), the list, the plan drawer and the place card. DOM order is the focus order.
 */
import {esc} from './ag-dialogs.mjs';
import {btn, planInputs, EFFORT_LABELS, receivedHtml, attachedHtml, standardDetail, checkButtons, stepButtons, stepDoneText, lockedNotice, costLine, unsettledHtml, notOfferedText} from './view.mjs';
import {freeSlots} from './plan.mjs';
import {edgeText} from './camp-geometry.mjs';
import {countLabel} from './rules.mjs';

/** Line icons (24 box, stroke), drawn inline so they never depend on a font. Decorative: the name is always in the text beside them. */
const PATHS = {
  anvil: 'M3 7h13a4 4 0 0 1-4 4v2h3l1 3H7l1-3h3v-2C7 11 4 9 3 7zM16 7h5c0 2-2 3-4 3',
  book: 'M4 4.5A1.5 1.5 0 0 1 5.5 3H19v15H5.5A1.5 1.5 0 0 0 4 19.5v-15zM4 19.5A1.5 1.5 0 0 0 5.5 21H19v-3',
  scroll: 'M8 3h10a2 2 0 0 1 2 2v2h-9v11a3 3 0 0 1-6 0V5a2 2 0 0 1 2-2zM11 18h6a3 3 0 0 0 3-3V7',
  hammer: 'M13 4l7 7-3 3-7-7 3-3zM9.5 8.5L3 15l6 6 6.5-6.5',
  star: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4l-5.3 3 1.2-6L3.4 9.3l6-.7z',
  x: 'M5 5l14 14M19 5L5 19', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14',
  right: 'M9 5l7 7-7 7', up: 'M5 15l7-7 7 7', down: 'M5 9l7 7 7-7', send: 'M3 11l18-8-8 18-2-8z', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2', plus: 'M12 5v14M5 12h14', check: 'M4 12l5 5L20 6',
};
export const campIcon = name => `<svg class="agdt-camp-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${PATHS[name] ?? PATHS.star}"/></svg>`;
const cbtn = (action, label, {kind = '', ic = '', data = {}, disabled = false, pressed, expanded} = {}) =>
  `<button type="button" class="ag-btn${kind ? ` ag-btn--${kind.split(' ').join(' ag-btn--')}` : ''}" data-action="${esc(action)}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}${disabled ? ' disabled' : ''}${pressed !== undefined ? ` aria-pressed="${pressed}"` : ''}${expanded !== undefined ? ` aria-expanded="${expanded}"` : ''}>${ic ? campIcon(ic) : ''}${esc(label)}</button>`;
const notice = (tone, text) => `<p class="ag-notice ag-notice--${tone}" role="${tone === 'danger' ? 'alert' : 'status'}"><span>${esc(text)}</span></p>`;
const cap = s => `${s[0].toUpperCase()}${s.slice(1)}`;
const TONE = {pending: 'warn', approved: 'accent', resolved: 'ok', done: 'ok', rejected: 'danger'};

// ---------- panel ----------
function modeControl(c) {
  if (!c.ui.hasPicture) return '';
  const on = c.ui.mode;
  return `<div class="ag-segmented" role="radiogroup" aria-label="How places are shown">
    <button type="button" role="radio" aria-checked="${on === 'picture'}" data-action="mode" data-type="picture">${campIcon('map')}Picture</button>
    <button type="button" role="radio" aria-checked="${on === 'list'}" data-action="mode" data-type="list">${campIcon('list')}List</button></div>`;
}

function chip(ch, v, c) {
  const label = `${ch.dayLabel}${ch.name ? `: ${esc(ch.name)}` : ''}`;
  const inner = `<span class="agdt-camp-chip__day">${label}</span><small>${ch.key === 'done' ? `${campIcon('check')}` : ''}${esc(ch.status)}</small>`;
  if (v.gm) return `<li><span class="agdt-camp-chip" data-k="${esc(ch.key)}">${inner}</span></li>`;
  const picking = c.ui.pick && c.ui.pick.actorId === ch.actorId && c.ui.pick.n === ch.n;
  return `<li><button type="button" class="agdt-camp-chip" data-k="${esc(ch.key)}" data-action="${ch.key === 'free' ? 'freeday' : 'chip'}" data-id="${esc(ch.actorId)}" data-index="${ch.n}"${picking ? ' aria-pressed="true"' : ''}>${inner}</button></li>`;
}

function characterRows(c) {
  const v = c.v;
  // Folded (F6): one short line per character, "[TEST] Mira: 6 of 7 days planned · Waiting for GM", side by side when they fit.
  if (!c.ui.bandOpen) return v.characters.map(ch => `<div class="agdt-camp-crow"><span class="agdt-camp-cname">${esc(ch.name)}:</span><span class="agdt-camp-meta">${esc(ch.summary ?? ch.status)}</span></div>`).join('');
  return v.characters.map(ch => `<div class="agdt-camp-crow"><span class="agdt-camp-cname">${esc(ch.name)}</span><ul class="agdt-camp-chips" aria-label="${esc(`${ch.name}'s ${v.unit}s`)}">${ch.chips.map(x => chip(x, v, c)).join('')}</ul>${v.gm ? `<span class="agdt-camp-meta">${esc(ch.status)}</span>` : ''}</div>`).join('');
}

/** GM: bring everyone to the quiet camp (no presented downtime needed), or close it for everyone once it is open. */
const lobbyBtn = v => (v.lobbyOpen ? cbtn('camp-close', 'Close camp for everyone…', {kind: 'danger', ic: 'x'}) : cbtn('camp-bring', 'Bring everyone to camp', {ic: 'send'}));

export function bandHtml(c) {
  const v = c.v, leave = cbtn('hide', 'Leave camp', {ic: 'x'});
  const windowBtn = cbtn('window', 'Open Downtime window…');
  const note = c.ui.pictureNote ? `<p class="agdt-camp-msg" role="status">${esc(c.ui.pictureNote)}</p>` : '';
  if (v.state === 'quiet') {
    // F7 / Q9: the quiet camp the GM gathered everyone to says why they are there; without a gathering it reads as before.
    const why = v.gathered ? (v.gm ? 'Everyone is at camp.' : 'The GM has gathered everyone at camp. Nothing to plan yet.') : (v.gm ? 'No downtime period is set up.' : 'No downtime right now. Your GM will start one.');
    return `<div class="agdt-camp-top"><h2 class="agdt-camp-title" id="agdt-camp-h" tabindex="-1">${v.gathered ? 'Around the fire' : 'The camp is quiet'}</h2>
      <span class="agdt-camp-meta">${why}</span>
      <span class="agdt-camp-end">${v.gm ? lobbyBtn(v) + windowBtn : ''}${leave}</span></div>${note}`;
  }
  if (v.state === 'no-character') {
    return `<div class="agdt-camp-top"><h2 class="agdt-camp-title" id="agdt-camp-h" tabindex="-1">${esc(v.period.label)}</h2><span class="ag-badge">${esc(v.periodBadge)}</span>
      <span class="agdt-camp-meta">No character of yours is in this downtime. Ask your GM to add your character.</span><span class="agdt-camp-end">${leave}</span></div>${note}`;
  }
  if (c.ui.arrange) {
    // F6: the panel folds into this band (Hide panel), so every place on the picture can be dragged; Cancel and Save places come along.
    const a = c.ui.arrange, folded = a.folded === true;
    const toggle = cbtn('arrange-fold', folded ? 'Show panel' : 'Hide panel', {kind: 'sm', ic: folded ? 'down' : 'up', expanded: !folded});
    const keep = folded ? `<span class="ag-footer__status" id="agdt-arr-status" role="status">${a.dirty ? 'Unsaved changes' : ''}</span>${cbtn('arrange-cancel', 'Cancel')}${cbtn('arrange-save', 'Save places', {kind: 'primary', disabled: !a.dirty})}` : '';
    return `<div class="agdt-camp-top"><h2 class="agdt-camp-title" id="agdt-camp-h" tabindex="-1">${esc(v.period.label)}</h2><span class="ag-badge">Arranging places</span>
      <span class="agdt-camp-meta">${folded ? 'Drag the places on the picture, or focus one and use the arrow keys.' : 'Drag the places on the picture, or use the panel. Hide the panel to reach the places under it.'}</span><span class="agdt-camp-end">${toggle}${keep}${leave}</span></div>${folded && a.error ? `<div id="agdt-arr-error" role="alert">${notice('danger', a.error)}</div>` : ''}${note}`;
  }
  const pickName = c.ui.pick ? v.characters.find(x => x.actorId === c.ui.pick.actorId)?.name : '';
  const msg = c.ui.pick ? `<p class="agdt-camp-msg" role="status">Choose a place for ${esc(v.unit)} ${c.ui.pick.n}${v.characters.length > 1 ? ` of ${esc(pickName)}` : ''}.</p>`
    : c.ui.msg ? `<p class="agdt-camp-msg" role="${c.ui.msgKind === 'err' ? 'alert' : 'status'}">${esc(c.ui.msg)}</p>`
    : !v.gm && !v.draftCount && !v.planned.used ? `<p class="agdt-camp-msg">Pick a place in camp to plan what to do with your ${esc(v.unit)}s.${notOfferedText(c.model) ? ` ${esc(notOfferedText(c.model))}` : ''}</p>` : '';
  const actions = v.gm
    ? `${cbtn('drawer', `Requests${v.waiting + v.toResolve ? ` (${v.waiting + v.toResolve})` : ''}`, {ic: 'clock', expanded: c.ui.drawer})}${cbtn('release', v.unreleased ? `Release results (${v.unreleased})` : 'Release results', {kind: 'primary', ic: 'send', disabled: !v.unreleased})}${c.ui.hasPicture ? cbtn('arrange', 'Arrange places…', {ic: 'map'}) : ''}${windowBtn}${v.campOpen ? cbtn('camp-close', 'Close camp for everyone…', {kind: 'danger', ic: 'x'}) : v.period.status === 'setup' ? lobbyBtn(v) : ''}`
    : `${cbtn('drawer', `Your plan${v.draftCount ? ` (${v.draftCount})` : ''}`, {ic: 'clock', expanded: c.ui.drawer})}${cbtn('submit', 'Submit to GM', {kind: 'primary', ic: 'send', disabled: !v.draftCount})}`;
  return `<div class="agdt-camp-top"><h2 class="agdt-camp-title" id="agdt-camp-h" tabindex="-1">${esc(v.period.label)}</h2><span class="ag-badge">${esc(v.periodBadge)}</span>
      ${v.gm ? `<span class="ag-badge${v.period.status === 'presented' ? ' ag-badge--ok' : ''}">${esc(v.period.statusLabel)}</span><span class="agdt-camp-meta">${esc(v.waitingText)}</span>` : `<span class="agdt-camp-meta">${esc(v.plannedText)}</span>`}
      <span class="agdt-camp-end">${modeControl(c)}${actions}${cbtn('days', c.ui.bandOpen ? `Hide ${v.unit}s` : `Show ${v.unit}s`, {kind: 'sm', ic: c.ui.bandOpen ? 'up' : 'down', expanded: c.ui.bandOpen})}${leave}</span></div>
    <div class="agdt-camp-chars"${c.ui.bandOpen ? '' : ' data-folded="1"'}>${characterRows(c)}</div>${msg}${note}`;
}

// ---------- places ----------
const statusLine = (p, pin) => [p.placed ? p.status : `Not placed. ${p.status}`, pin?.pinned ? edgeText(pin.edge) : ''].filter(Boolean).join(' · ');

export function hotspotsHtml(c) {
  const arranging = Boolean(c.ui.arrange);
  const placed = c.v.places.filter(p => p.placed && (!arranging || c.ui.arrange.draft[p.id]));
  if (!placed.length) return '';
  return `<div class="agdt-camp-places" id="agdt-camp-places" role="group" aria-label="Places in camp">${placed.map(p => {
    const pin = c.pins?.[p.id];
    if (arranging) {
      const at = `${p.x} percent from the left, ${p.y} percent from the top`;
      return `<button type="button" class="agdt-camp-hs" data-action="arrange-pin" data-arrange-pin data-id="${esc(p.id)}" data-pinned="${pin?.pinned ? 1 : 0}" aria-label="${esc(`Move ${p.label}. Now ${at}. Arrow keys move it 1 point, Shift and an arrow key 5.`)}">
      <span class="agdt-camp-hs__mark">${campIcon(p.icon)}</span>
      <span class="agdt-camp-hs__label"><b>${esc(p.label)}</b><small>${esc(`${p.x}%, ${p.y}%${pin?.pinned ? ` · ${edgeText(pin.edge)}` : ''}`)}</small></span></button>`;
    }
    return `<button type="button" class="agdt-camp-hs" data-action="place" data-id="${esc(p.id)}" data-pinned="${pin?.pinned ? 1 : 0}">
      <span class="agdt-camp-hs__mark">${campIcon(p.icon)}</span>
      <span class="agdt-camp-hs__label"><b>${esc(p.label)}</b><small>${esc(statusLine(p, pin))}</small></span></button>`;
  }).join('')}</div>`;
}

/** The GM's place editor panel: the numeric fallback for every activity on offer, and the pinned Cancel / Save footer. */
export function arrangeHtml(c) {
  const a = c.ui.arrange;
  if (!a || a.folded) return '';
  const row = p => {
    const on = Boolean(a.draft[p.id]), id = esc(p.id);
    const num = (axis, label) => `<label class="ag-field agdt-arr-num"><span>${label} (%)</span><input type="number" min="0" max="100" step="0.5" inputmode="decimal" id="agdt-arr-${axis}-${id}" data-arrange="${axis}" data-id="${id}" aria-label="${esc(`${p.label}: ${label.toLowerCase()} (%)`)}" value="${on ? esc(a.draft[p.id][axis]) : ''}"${on ? '' : ' disabled'}></label>`;
    return `<li class="agdt-arr-row" data-on="${on ? 1 : 0}"><div class="agdt-arr-head"><b>${esc(p.label)}</b>${on ? '' : '<span class="ag-badge">Not on the picture</span>'}</div>
      <div class="agdt-arr-nums">${num('x', 'Left to right')}${num('y', 'Top to bottom')}</div>
      ${cbtn(on ? 'arrange-remove' : 'arrange-add', on ? 'Remove from picture' : 'Put on picture', {kind: 'sm', data: {id: p.id}})}</li>`;
  };
  const rows = c.v.places.map(row).join('') || '<li class="ag-field__hint">Nothing is on offer.</li>';
  return `<section class="agdt-camp-pop agdt-camp-arrange" role="group" aria-labelledby="agdt-camp-arrange-h" data-keep="arrange">
    <div class="agdt-camp-pop__head"><h2 class="agdt-camp-pop__title" id="agdt-camp-arrange-h" tabindex="-1">Arrange places</h2></div>
    <p class="ag-field__hint">Drag a place on the picture, or focus it and use the arrow keys (Shift for bigger steps). You can also type the numbers here: 0 is the left or top edge of the picture, 100 the right or bottom edge. Nothing is saved until you choose Save places.</p>
    <div id="agdt-arr-error" role="alert">${a.error ? notice('danger', a.error) : ''}</div>
    <ul class="agdt-arr-rows">${rows}</ul>
    <div class="agdt-camp-pop__foot">${cbtn('arrange-cancel', 'Cancel')}<span class="ag-footer__status" id="agdt-arr-status" role="status">${a.dirty ? 'Unsaved changes' : ''}</span>${cbtn('arrange-save', 'Save places', {kind: 'primary', disabled: !a.dirty})}</div></section>`;
}

/** Activities the GM has not put on the picture: still reachable, in list order, so every activity keeps exactly one place to open. */
export function unplacedHtml(c) {
  const rest = c.v.places.filter(p => !p.placed);
  if (!rest.length) return '';
  return `<section class="agdt-camp-pop agdt-camp-unplaced" aria-labelledby="agdt-camp-unplaced-h"><h2 id="agdt-camp-unplaced-h" class="agdt-camp-pop__title">Not placed on the picture</h2>
    <ul class="agdt-camp-rows">${rest.map(p => `<li>${rowButton(p)}</li>`).join('')}</ul></section>`;
}

function rowButton(p) {
  return `<button type="button" class="agdt-camp-rowbtn" data-action="place" data-id="${esc(p.id)}">${campIcon(p.icon)}<span class="agdt-camp-rowbtn__text"><b>${esc(p.label)}</b><small>${esc(statusLine(p))}</small></span>${campIcon('right')}</button>`;
}

export function listHtml(c) {
  const items = c.v.places;
  const hint = c.ui.pick ? `Choose where to spend ${c.v.unit} ${c.ui.pick.n}.` : 'The same places as the picture, in the same order.';
  return `<section class="agdt-camp-pop agdt-camp-list" id="agdt-camp-places" aria-labelledby="agdt-camp-list-h" data-keep="list"><h2 class="agdt-camp-pop__title" id="agdt-camp-list-h" tabindex="-1">Places in camp</h2>
    <p class="ag-field__hint">${esc(hint)}${notOfferedText(c.model) ? ` ${esc(notOfferedText(c.model))}` : ''}</p>
    <ul class="agdt-camp-rows">${items.map(p => `<li>${rowButton(p)}</li>`).join('') || '<li class="ag-field__hint">Nothing is on offer.</li>'}</ul></section>`;
}

// ---------- plan drawer ----------
const rangeOf = (from, to, unit) => (from === to ? `${cap(unit)} ${from}` : `${cap(unit)}s ${from} to ${to}`);

export function drawerHtml(c) {
  const m = c.model, unit = m.unit, multi = m.characters.length > 1;
  const who = name => (multi ? `${esc(name)}: ` : '');
  const drafts = c.drafts, sentRows = m.characters.flatMap(ch => ch.requests).filter(r => r.status !== 'cancelled' && !r.resultReady);
  const draftRow = d => {
    const ch = m.characters.find(x => x.actorId === d.actorId);
    return `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${who(ch?.name ?? '')}${esc(rangeOf(d.start, d.start + d.span - 1, unit))}: ${esc(d.name)}${d.what ? ` (${esc(d.what)})` : ''}${d.spell ? ` (${esc(d.spell)}, level ${esc(d.level)})` : ''}</span><span class="ag-row__meta"><span class="ag-badge">Planned, not sent</span></span></span>
      <span class="ag-row__end">${btn('draft-remove', 'Remove', {kind: 'sm', data: {index: drafts.indexOf(d)}, aria: `Remove ${d.name} from the plan`})}</span></li>`;
  };
  const lockedIds = new Set(m.characters.filter(x => x.locked).map(x => x.actorId));
  const sentRow = r => {
    const detail = [r.spell ? `${r.spell}, level ${r.level}` : '', r.what, r.effort ? `${EFFORT_LABELS[r.effort]} effort` : '', standardDetail(r), r.details].filter(Boolean).join(' · ');
    return `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${who(r.actorName)}${esc(r.range)}: ${esc(r.name)}</span><span class="ag-row__meta"><span class="ag-badge${TONE[r.status] ? ` ag-badge--${TONE[r.status]}` : ''}">${esc(r.statusLabel)}</span>${detail ? ` ${esc(detail)}` : ''}${r.reply ? ` · GM: ${esc(r.reply)}` : ''}</span></span>
      <span class="ag-row__end">${r.status === 'pending' && !lockedIds.has(r.actorId) ? btn('request-cancel', 'Cancel request…', {kind: 'sm', data: {id: r.id}, aria: `Cancel ${r.name}`}) : ''}${checkButtons(r)}</span></li>`;
  };
  const results = m.results.map(r => `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(r.actorName)}: ${esc(r.name)} (${esc(r.range)})</span><span class="agdt-text">${esc(r.result)}</span>${receivedHtml(r.outcome)}${costLine(r)}</span>
    <span class="ag-row__end">${r.announced ? '<span class="ag-badge ag-badge--ok">Announced</span>' : btn('announce', 'Announce to the table', {kind: 'sm', data: {id: r.id}, aria: `Announce ${r.name} to the table`})}</span></li>`).join('');
  const nothing = !drafts.length && !sentRows.length && !m.results.length;
  return `<section class="agdt-camp-pop agdt-camp-drawer" aria-labelledby="agdt-camp-drawer-h" data-keep="drawer">
    <div class="agdt-camp-pop__head"><h2 class="agdt-camp-pop__title" id="agdt-camp-drawer-h" tabindex="-1">Your plan</h2>
      <button type="button" class="ag-btn ag-btn--icon ag-btn--sm" data-action="drawer" data-id="close" aria-label="Close your plan" data-tooltip="Close your plan">${campIcon('x')}</button></div>
    ${nothing ? `<p class="ag-field__hint">Nothing planned yet. Pick a place in camp, or choose a free ${esc(unit)} above.</p>` : ''}
    ${drafts.length ? `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Not sent yet</h3></div><ul class="ag-rows">${drafts.map(draftRow).join('')}</ul></div>` : ''}
    ${sentRows.length ? `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Sent to the GM</h3></div><ul class="ag-rows">${sentRows.map(sentRow).join('')}</ul></div>` : ''}
    ${results ? `<div class="ag-section" aria-live="polite"><div class="ag-section__head"><h3 class="ag-section__title">Results</h3></div><ul class="ag-rows">${results}</ul></div>` : ''}
    <div class="agdt-camp-pop__foot"><span class="ag-footer__status" role="status">${drafts.length ? `${drafts.length} not sent` : ''}</span>${cbtn('submit', 'Submit to GM', {kind: 'primary', ic: 'send', disabled: !drafts.length, data: {id: 'drawer'}})}</div></section>`;
}

// ---------- GM requests drawer ----------
/** The GM's queue inside the camp: the same requests, buttons and rules as the Requests tab (the buttons run the same GM actions). */
export function gmDrawerHtml(c) {
  const m = c.model;
  const row = (r, actions) => {
    const detail = [r.spell ? `${r.spell}, level ${r.level}` : '', r.what, r.effort ? `${EFFORT_LABELS[r.effort]} effort` : '', standardDetail(r), stepDoneText(r), r.details].filter(Boolean).join(' · ');
    const gold = r.gold === null || r.gold === undefined ? '' : ` · ${r.gold} gp`;
    return `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(r.actorName)}: ${esc(r.name)} (${esc(r.range)})</span>
      <span class="ag-row__meta"><span class="ag-badge${TONE[r.status] ? ` ag-badge--${TONE[r.status]}` : ''}">${esc(r.statusLabel)}</span>${esc(gold)}${detail ? ` · ${esc(detail)}` : ''}</span>${attachedHtml(r.outcome, r.cost)}</span>
      <span class="ag-row__end">${actions}</span></li>`;
  };
  const who = r => `${r.name} for ${r.actorName}`;
  const section = (title, list, actions) => (list.length ? `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">${esc(title)}</h3><span class="ag-badge">${list.length}</span></div><ul class="ag-rows">${list.map(r => row(r, actions(r))).join('')}</ul></div>` : '');
  const pending = m.queue.filter(r => r.status === 'pending'), approved = m.queue.filter(r => r.status === 'approved');
  const sm = (action, label, r) => cbtn(action, label, {kind: 'sm', data: {id: r.id}}).replace('<button ', `<button aria-label="${esc(`${label.replace('…', '')} ${who(r)}`)}" `);
  const nothing = !pending.length && !approved.length && !m.toRelease.length && !m.outstanding;
  const owed = unsettledHtml(m, {mk: cbtn});
  return `<section class="agdt-camp-pop agdt-camp-drawer" aria-labelledby="agdt-camp-drawer-h" data-keep="drawer">
    <div class="agdt-camp-pop__head"><h2 class="agdt-camp-pop__title" id="agdt-camp-drawer-h" tabindex="-1">Requests</h2>
      <button type="button" class="ag-btn ag-btn--icon ag-btn--sm" data-action="drawer" data-id="close" aria-label="Close requests" data-tooltip="Close requests">${campIcon('x')}</button></div>
    ${nothing ? '<p class="ag-field__hint">Nothing needs you. Requests from your players appear here.</p>' : ''}
    ${owed}
    ${section('Waiting for approval', pending, r => sm('req-approve', 'Approve…', r) + sm('req-reject', 'Decline…', r))}
    ${section('Approved, waiting for a result', approved, r => checkButtons(r, {gm: true}) + stepButtons(r) + sm('req-resolve', 'Write result…', r) + sm('req-adjust', 'Adjust…', r))}
    ${section('Written, not released', m.toRelease, r => stepButtons(r) + sm('req-resolve', 'Edit result…', r))}
    <div class="agdt-camp-pop__foot"><span class="ag-footer__status" role="status">${m.unreleased ? `${m.unreleased} not released` : ''}</span>${cbtn('release', m.unreleased ? `Release results (${m.unreleased})` : 'Release results', {kind: 'primary', ic: 'send', disabled: !m.unreleased, data: {id: 'drawer'}})}</div></section>`;
}

// ---------- place card ----------
function activityFacts(a, c) {
  const m = c.model, unit = m.unit, sc = m.settings.scribing, iv = m.settings.intervals;
  const time = a.kind === 'scribing' ? `${countLabel(sc.slotsPerLevel, unit)} per spell level` : a.kind === 'crafting' ? `Short ${countLabel(iv.short, unit)}, Long ${countLabel(iv.long, unit)}, Extended set by the GM when approving`
    : a.kind === 'research' ? `${countLabel(iv.long, unit)} (as long as a Long downtime)` : a.slots === null ? 'The player chooses; the GM can change it' : countLabel(a.slots, unit);
  const gold = a.kind === 'scribing' ? `${sc.goldPerLevel} gp per spell level` : a.gold === null ? 'Set when approved' : `${a.gold} gp`;
  return `<dl class="ag-kv"><dt>Time</dt><dd>${esc(time)}</dd><dt>Gold</dt><dd>${esc(gold)}</dd><dt>Who pays</dt><dd>${esc(a.payLabel)}</dd></dl>`;
}

export function cardHtml(c) {
  const m = c.model, p = c.v.places.find(x => x.id === c.ui.cardId), a = m.offered.find(x => x.id === c.ui.cardId);
  if (!p || !a) return '';
  const head = `<div class="agdt-camp-pop__head">${campIcon(p.icon)}<h2 class="agdt-camp-pop__title" id="agdt-camp-card-h" tabindex="-1">${esc(p.label)}</h2>
    <button type="button" class="ag-btn ag-btn--icon ag-btn--sm" data-action="card-close" aria-label="${esc(`Close ${p.label}`)}" data-tooltip="Close">${campIcon('x')}</button></div>
    <p class="ag-field__hint">${esc(a.summary || a.description)}${a.needsApproval ? ' The GM approves it first.' : ''}</p>`;
  const here = c.v.gm ? m.queue.filter(r => r.activityId === a.id)
    : m.characters.flatMap(ch => ch.requests).filter(r => r.activityId === a.id && ['pending', 'approved', 'resolved'].includes(r.status));
  const hereRows = here.length ? `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">${c.v.gm ? 'Requests here' : 'Already planned here'}</h3></div><ul class="ag-rows">${here.map(r => `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(r.actorName)}: ${esc(r.range)}</span><span class="ag-row__meta"><span class="ag-badge${TONE[r.status] ? ` ag-badge--${TONE[r.status]}` : ''}">${esc(r.statusLabel)}</span></span></span></li>`).join('')}</ul></div>` : '';
  if (c.v.gm) {
    return `<section class="agdt-camp-pop agdt-camp-card" role="dialog" aria-modal="false" aria-labelledby="agdt-camp-card-h" data-keep="card">${head}${activityFacts(a, c)}${hereRows}
      <div class="agdt-camp-pop__foot"><span></span>${cbtn('card-close', 'Close')}</div></section>`;
  }
  const ch = m.characters.find(x => x.actorId === c.actorId) ?? m.characters[0];
  const picker = m.characters.length > 1 ? `<label class="ag-field"><span>Character</span><select data-bind="actorId">${m.characters.map(x => `<option value="${esc(x.actorId)}"${x.actorId === ch.actorId ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : '';
  const free = freeSlots(ch, c.drafts).length > 0;
  return `<section class="agdt-camp-pop agdt-camp-card" role="dialog" aria-modal="false" aria-labelledby="agdt-camp-card-h" data-keep="card">${head}${hereRows}
    <form data-form="plan" novalidate class="agdt-camp-form">${picker}
      ${ch.locked ? lockedNotice() : free ? planInputs(c, ch, a, {pick: false}) : notice('info', `Every ${m.unit} already has an activity.`)}
      <div id="agdt-camp-form-err" role="alert">${c.planError ? notice('danger', c.planError) : ''}</div>
      <div class="agdt-camp-pop__foot">${cbtn('card-close', 'Cancel')}${free && !ch.locked ? `<button type="submit" class="ag-btn ag-btn--primary" data-action="plan-add">${campIcon('plus')}Add to plan</button>` : '<span></span>'}</div></form></section>`;
}

// ---------- the party around the fire (N1, Q4) ----------
/**
 * Each character of the downtime (or, in the quiet camp, of the party) with portrait, name and one public word. Nothing else: never what
 * they plan, roll or receive. The viewer's own token opens their plan; the others are just there. Positioned by the overlay's layout.
 */
export function partyHtml(c) {
  const v = c.v, list = v.party ?? [];
  if (!list.length) return '';
  const face = p => `<span class="agdt-camp-tok__face">${p.img ? `<img src="${esc(p.img)}" alt="" loading="lazy" decoding="async">` : `<span aria-hidden="true">${esc((p.name || '?').slice(0, 1))}</span>`}</span>`;
  const words = p => `<span class="agdt-camp-tok__label"><b>${esc(p.name)}${p.mine ? ' <span class="agdt-camp-tok__you">(you)</span>' : ''}</b>${p.status ? `<small>${esc(p.status)}</small>` : ''}</span>`;
  const item = p => (p.mine && v.state === 'ready'
    ? `<li class="agdt-camp-tok" data-id="${esc(p.actorId)}" data-mine="1"><button type="button" class="agdt-camp-tok__btn" data-action="token" data-id="${esc(p.actorId)}" aria-label="${esc(`${p.name}${p.status ? `, ${p.status}` : ''}: open your plan`)}">${face(p)}${words(p)}</button></li>`
    : `<li class="agdt-camp-tok" data-id="${esc(p.actorId)}"${p.mine ? ' data-mine="1"' : ''}>${face(p)}${words(p)}</li>`);
  return `<section class="agdt-camp-party" aria-labelledby="agdt-camp-party-h"><h2 class="ag-sr-only" id="agdt-camp-party-h">Around the fire</h2><ul>${list.map(item).join('')}</ul></section>`;
}

/** Everything on top of the picture. */
export function campHtml(c) {
  const v = c.v, ready = v.state === 'ready', arranging = ready && Boolean(c.ui.arrange);
  const showList = ready && c.ui.mode === 'list' && !arranging;
  return `<button type="button" class="ag-btn agdt-camp-skip" data-action="skip">Skip to places</button>
    <section class="agdt-camp-band" data-surface="${esc(v.surface)}" aria-labelledby="agdt-camp-h">${bandHtml(c)}</section>
    ${(ready || v.state === 'quiet') && !arranging ? partyHtml(c) : ''}
    ${ready && !showList ? hotspotsHtml(c) + (arranging ? '' : unplacedHtml(c)) : ''}
    ${showList ? listHtml(c) : ''}
    ${arranging ? arrangeHtml(c) : ''}
    ${ready && !arranging && c.ui.drawer ? (v.gm ? gmDrawerHtml(c) : drawerHtml(c)) : ''}
    ${ready && !arranging && c.ui.cardId ? cardHtml(c) : ''}`;
}
