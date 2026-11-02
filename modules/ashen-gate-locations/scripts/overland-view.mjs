/**
 * The Travel tab (0.39.0; GM-only "Overland" tab in 0.37.0 to 0.38.0): markup only. app.mjs wires the buttons. Plain labels, no ids, no status words.
 * Players get Today (declare buttons, waiting requests) and the Journal. The GM gets the same plus direct buttons and, last, the GM-only sections.
 * A player's markup is built from the PUBLIC state alone: it never receives conditions, party modifiers or guidance.
 */
import {ACTIONS} from './overland.mjs';
import {SCOUT_LADDER} from './travel-modifiers.mjs';
import {conditionById, MAX_SEVERITY, OVERLAND_CONDITIONS} from './overland-conditions.mjs';
import {ACTION_LABEL} from './overland-preview.mjs';
import {subTabs, tabPanelAttrs} from './ag-html.mjs';

const title = id => id.replace(/-/g, ' ').replace(/^./, c => c.toUpperCase());
const TERRAIN_LABEL = {'difficult-terrain': 'Difficult terrain', marsh: 'Marsh', forest: 'Forest', hills: 'Hills', grassland: 'Grassland', road: 'Road'};
export const rowLabel = r => r.terrain !== null ? `${r.label}: ${r.terrain ? TERRAIN_LABEL[r.terrain] ?? title(r.terrain) : 'any terrain'}`
  : r.condition ? `${r.label}: ${conditionById(r.condition)?.label ?? title(r.condition)}` : r.label;
const ICON = {travel: 'fa-solid fa-shoe-prints', scout: 'fa-solid fa-binoculars', explore: 'fa-solid fa-compass'};
const signed = n => `+${n}`;
const off = html => html.replace('<button type="button"', '<button type="button" disabled');

/** GM only: the party modifiers table and the Scout ladder. */
function partyDetailCard(mods, {esc}) {
  const sources = r => `<ul class="agl-ov-sources">${r.sources.map(s => `<li>${esc(s.name)}${s.character ? ` (${esc(s.character)})` : ''}: ${esc(signed(s.value))}${s.counted ? '' : ` <span class="agl-hint">Not counted: ${esc(s.note || 'not used')}</span>`}</li>`).join('')}</ul>`;
  const table = mods.rows.length ? `<div class="ag-table-wrap"><table class="ag-table agl-ov-table"><caption class="ag-sr-only">Party travel modifiers</caption>
      <thead><tr><th scope="col">Modifier</th><th scope="col" class="is-num">Total</th><th scope="col">Cap</th><th scope="col">Sources</th></tr></thead>
      <tbody>${mods.rows.map(r => `<tr><th scope="row">${esc(rowLabel(r))}${r.unit ? `<br><span class="agl-hint">${esc(r.unit)}</span>` : ''}</th><td class="is-num">${esc(signed(r.total))}</td>
        <td>${r.cap == null ? 'No cap' : `Up to ${esc(signed(r.cap))}${r.capped ? ' (reached)' : ''}`}</td><td>${sources(r)}</td></tr>`).join('')}</tbody></table></div>`
    : `<div class="ag-empty"><i class="fa-solid fa-person-hiking" aria-hidden="true"></i><p class="ag-empty__title">No travel modifiers yet</p>
      <p class="ag-empty__text">Items and perks with travel modifiers show here while a player's character carries them (equipment when equipped).</p></div>`;
  return `<section class="ag-card" aria-labelledby="agl-ov-mods"><h3 id="agl-ov-mods">Party modifiers in detail</h3>
        ${table}
        <p class="agl-hint">Read only. Within a stacking group only the best source counts, across the whole party; different groups add up to the cap. Gear set to familiar terrain is your call and is never added.</p>
        <p class="agl-hint">Scout precision is a guide: ${SCOUT_LADDER.map(esc).join('; ')}.</p></section>`;
}

/**
 * The Modifiers card (0.49.0), the same for the GM and for players. `mv` is modifiersView(): conditions (the GM gets all six with a 0 to 3 lever each, a player only those in play)
 * and the party's bonuses. A player's card is built from named fields only: no guidance, no override, no Mounted or Announce.
 */
function modifiersCard(mv, {esc, btn, gm, applyFrom}) {
  const levels = Array.from({length: MAX_SEVERITY + 1}, (_, n) => n);
  const meta = c => c.level > 0 ? `Level ${c.level}${c.mitigation ? `, party ${esc(signed(c.mitigation))}` : ''}: ${c.remaining} ${c.remaining === 1 ? 'step' : 'steps'} left` : '';
  const row = c => `<li class="agl-tile agl-ov-cond" data-cond-row="${esc(c.id)}"><span class="agl-condrow"><strong class="agl-condrow__name">${esc(c.label)}</strong><span class="agl-condrow__text">${esc(c.meaning)}</span>${meta(c) ? `<span class="agl-condrow__text">${meta(c)}</span>` : ''}</span>
    ${gm ? `<div class="ag-segmented" role="group" aria-label="${esc(c.label)} level">${levels.map(n => `<button type="button" aria-pressed="${c.level === n}" data-action="ov-cond" data-cond="${esc(c.id)}" data-sev="${n}" aria-label="${esc(c.label)} level ${n}">${n}</button>`).join('')}</div>` : ''}</li>`;
  const conds = mv.conditions.length ? `<ul class="agl-ov-conds" aria-label="Conditions">${mv.conditions.map(row).join('')}</ul>` : '<p class="agl-hint">No conditions in play.</p>';
  const bonuses = mv.bonuses.length ? `<ul class="agl-ov-bonuses" aria-label="What the party brings">${mv.bonuses.map(b => `<li><span>${esc(b.label)}</span><strong>${esc(signed(b.value))}</strong></li>`).join('')}</ul>` : '<p class="agl-hint">No bonuses from gear yet.</p>';
  const apply = gm && applyFrom?.any ? `<div class="agl-ov-apply">${btn('ov-apply', `Apply conditions from ${applyFrom.name}`, {kind: 'sm', icon: 'fa-solid fa-download'})}</div>` : '';
  return `<aside class="ag-card agl-ov-modcard" aria-labelledby="agl-ov-modh"><h3 id="agl-ov-modh">Modifiers</h3>
    <h4>Conditions</h4>${conds}${apply}
    <h4>Party</h4>${bonuses}</aside>`;
}

const SHORTCUT_ICON = {beast: 'fa-solid fa-paw', hazard: 'fa-solid fa-triangle-exclamation', table: 'fa-solid fa-table-list', resource: 'fa-solid fa-gem'};
const SHORTCUT_NAME = {beast: 'Beast', hazard: 'Hazard', table: 'Roll table', resource: 'Gathering'};
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const areaOptions = (areas, selected, {esc, first, other = false}) => `<option value="">${esc(first)}</option>${areas.map(a => `<option value="${esc(a.id)}"${a.id === selected ? ' selected' : ''}>${esc(a.name)}${a.kind === 'region' ? ' (Region)' : ''}${a.active ? ' (party marker)' : ''}</option>`).join('')}${other ? `<option value="other"${selected === 'other' ? ' selected' : ''}>Other area (use only daily conditions and overrides)</option>` : ''}`;

/**
 * GM only: the Action preview card (0.40.0). `pv` is api.overland.previewAction(); `ui` is the card's own draft {text, cost (the adjusted cost or null),
 * destination, reached, overrideCond, overrideSev}. One primary button (Resolve); Cancel is a ghost button. Nothing here is rendered for a player.
 */
export function previewCard(pv, ui, {esc, btn, areas = [], now = ''}) {
  const label = ACTION_LABEL[pv.action], cost = ui.cost ?? pv.cost, short = pv.left < cost;
  const unit = n => (n === 1 ? 'action' : 'actions');
  const third = pv.action === 'explore' ? {name: 'Survey range', value: plural(pv.rangeRings, 'ring'), note: pv.rangeRings === 0 ? 'Current tile only' : ''}
    : pv.action === 'scout' ? {name: 'Scout precision', value: `Step ${pv.precision}`, note: SCOUT_LADDER[pv.precision]?.replace(/^\d: /, '') ?? ''}
    : {name: 'Destination', value: pv.destination?.name ?? 'Not chosen', note: pv.terrain ? `Terrain: ${TERRAIN_LABEL[pv.terrain] ?? pv.terrain}` : ''};
  const stat = (name, value, note = '') => `<div class="agl-tile agl-pv__stat"><dt>${esc(name)}</dt><dd><strong class="agl-pv__num">${esc(value)}</strong>${note ? `<span class="agl-hint">${esc(note)}</span>` : ''}</dd></div>`;
  const dest = pv.action === 'travel' ? `<div class="ag-form-grid">
      <p class="agl-ov-fact"><span>Destination</span> <strong>${esc(pv.destination?.name ?? 'Not chosen')}</strong>${pv.destination ? '' : ' <span class="agl-hint">Choose it on Today.</span>'}</p>
      <div class="ag-field agl-field"><label for="agl-pv-terrain">Destination terrain</label><select id="agl-pv-terrain"><option value="">No terrain bonus</option>${Object.entries(TERRAIN_LABEL).map(([k, v]) => `<option value="${k}"${pv.terrain === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
      ${pv.navigation?.flag === 'displacement' ? `<div class="ag-field agl-field"><label for="agl-pv-reached">Destination actually reached</label><select id="agl-pv-reached">${areaOptions(areas, ui.reached ?? (pv.destination?.kind === 'other' ? 'other' : pv.destination?.id ?? ''), {esc, first: 'Same as the destination', other: true})}</select></div>` : ''}
    </div>` : '';
  const chips = pv.conditions.length ? `<ul class="ag-chip-group agl-pv__chips" aria-label="Conditions that apply">${pv.conditions.map(c => `<li class="ag-badge">${esc(c.label)} ${esc(c.severity)}</li>`).join('')}</ul>`
    : '<p class="agl-hint">No conditions apply to this action.</p>';
  const shortcuts = pv.shortcuts.length ? `<div class="agl-pv__short" role="group" aria-label="Shortcuts for this area"><span class="agl-hint">Open (nothing is rolled or awarded):</span>
      ${pv.shortcuts.map(x => `<button type="button" class="ag-btn ag-btn--sm ag-btn--ghost" data-action="ov-open" data-uuid="${esc(x.uuid)}" data-loc="${esc(x.locationId)}"><i class="${SHORTCUT_ICON[x.kind]}" aria-hidden="true"></i><span>${esc(SHORTCUT_NAME[x.kind])}: ${esc(x.label)}</span></button>`).join('')}</div>` : '';
  const ov = pv.override;
  const override = `<fieldset class="agl-tile agl-pv__override"><legend>Override a condition for this action</legend>
      <div class="agl-pv__ovrow"><label class="ag-sr-only" for="agl-pv-ovc">Condition to override</label><select id="agl-pv-ovc"><option value="">No override</option>${OVERLAND_CONDITIONS.map(c => `<option value="${c.id}"${ov?.condition === c.id ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
      ${ov ? `<div class="ag-segmented" role="group" aria-label="Override severity">${[0, 1, 2, 3].map(n => `<button type="button" aria-pressed="${ov.severity === n}" data-action="ov-pv-ovsev" data-sev="${n}" aria-label="${esc(OVERLAND_CONDITIONS.find(c => c.id === ov.condition).label)} override severity ${n}">${n}</button>`).join('')}</div>` : ''}</div>
</fieldset>`;
  const stepper = `<div class="ag-field agl-field"><span id="agl-pv-cost-l">Adjust cost</span><div class="agl-pv__step" role="group" aria-labelledby="agl-pv-cost-l">
      <button type="button" class="ag-btn ag-btn--sm" data-action="ov-pv-cost" data-delta="-1" aria-label="Lower the cost"${cost <= 0 ? ' disabled' : ''}>−</button>
      <output id="agl-pv-cost" aria-live="polite">${esc(cost)}</output>
      <button type="button" class="ag-btn ag-btn--sm" data-action="ov-pv-cost" data-delta="1" aria-label="Raise the cost"${cost >= 5 ? ' disabled' : ''}>+</button>
      ${cost !== pv.cost ? `<span class="agl-hint">Calculated ${esc(pv.cost)}</span>` : ''}</div></div>`;
  const resolve = btn('ov-pv-resolve', `Resolve ${label} · ${cost} ${unit(cost)}`, {kind: 'primary', icon: 'fa-solid fa-check'});
  return `<section class="ag-card agl-pv" aria-labelledby="agl-pv-h">
    <header class="agl-pv__head"><h3 id="agl-pv-h">${esc(label)} · ${esc(pv.area?.name ?? 'No area chosen')}</h3><span class="agl-hint" role="status">Day ${esc(pv.day)} · ${esc(pv.left)} of ${esc(pv.total)} actions left</span></header>
    ${dest}
    <dl class="agl-pv__stats">${stat('Action cost', cost)}${stat(third.name, third.value, third.note)}${stat('Pressure', pv.pressure.label)}</dl>
    ${chips}
    ${pv.navigation ? `<p class="agl-pv__nav" role="status"><i class="fa-solid fa-compass" aria-hidden="true"></i> <strong>${esc(pv.navigation.text)}</strong></p>` : ''}
    <p class="agl-pv__calc"><strong>Calculated:</strong> ${pv.calculated.map(esc).join(' ')}</p>
    <p class="agl-pv__guide"><strong>GM guidance:</strong> ${pv.guidance.length ? pv.guidance.map(esc).join(' ') : 'Nothing special for this action.'}</p>
    ${shortcuts}${override}
    <div class="ag-field agl-field"><label for="agl-ov-text">What the party learns (optional)</label><textarea id="agl-ov-text" rows="3" maxlength="2000">${esc(ui.text ?? '')}</textarea></div>
    ${stepper}
    ${short ? `<p class="agl-pv__block" role="alert">${esc(cost === pv.cost && pv.blocked ? pv.blocked.reason : `This costs ${plural(cost, 'action')} and only ${pv.left} ${pv.left === 1 ? 'is' : 'are'} left today.`)}</p>` : ''}
    <div class="agl-pv__foot">${btn('ov-pv-cancel', 'Cancel', {kind: 'ghost'})}${short ? off(resolve) : resolve}</div></section>`;
}

/** The journal: one card per day, newest day first, the day's entries in the order they happened. */
function journalCard(journal, {esc, gm}) {
  const days = [...new Set(journal.map(e => e.day))].sort((a, b) => b - a);
  const lines = text => esc(text).replace(/\n/g, '<br>');
  const control = (action, label, what, e, extra = '') => `<button type="button" class="ag-btn ag-btn--sm${extra}" data-action="${action}" data-id="${esc(e.id)}"><span>${label}<span class="ag-sr-only"> ${esc(what)}</span></span></button>`;
  const entry = e => {
    const what = `${ACTIONS[e.kind]}, day ${e.day}`;
    return `<li class="agl-tile agl-ov-entry"><div class="agl-ov-entry__head"><i class="${ICON[e.kind]}" aria-hidden="true"></i><strong>${esc(ACTIONS[e.kind])}</strong>${e.area ? ` <span class="agl-hint">${esc(e.area)}</span>` : ''}${Number.isSafeInteger(e.cost) ? ` <span class="agl-hint">${esc(e.cost)} ${e.cost === 1 ? 'action' : 'actions'}</span>` : ''}${e.by ? ` <span class="agl-hint">Asked by ${esc(e.by)}</span>` : ''}</div>
      ${e.text ? `<p class="agl-ov-entry__text">${lines(e.text)}</p>` : ''}
      ${gm ? `<div class="agl-ov-entry__tools">${control('ov-edit', 'Edit…', what, e)}${control('ov-delete', 'Delete entry', what, e, ' ag-btn--danger')}</div>` : ''}</li>`;
  };
  return `<section class="ag-card" aria-labelledby="agl-ov-journal"><h3 id="agl-ov-journal">Journal</h3>
    ${days.length ? days.map(d => `<article class="agl-ov-daycard" aria-label="Day ${d}"><h4>Day ${d}</h4><ol class="agl-ov-entries">${journal.filter(e => e.day === d).map(entry).join('')}</ol></article>`).join('')
      : `<div class="ag-empty"><i class="fa-solid fa-book-open" aria-hidden="true"></i><p class="ag-empty__title">Nothing in the journal yet</p>
        <p class="ag-empty__text">${gm ? 'Travel, Scout or Explore adds a card here.' : 'What the party does and learns on the road appears here.'}</p></div>`}
    ${gm && days.length ? `<div class="agl-ov-journal-tools"><button type="button" class="ag-btn ag-btn--sm ag-btn--danger" data-action="ov-clear"><i class="fa-solid fa-trash" aria-hidden="true"></i><span>Clear journal…</span></button></div>` : ''}</section>`;
}

/**
 * state: api.overland.state() for the GM, api.overland.publicState() for a player; mods: partyModifiers() (GM only, null for a player);
 * userId: the viewer; sub: 'today' | 'journal' | 'settings' (settings is GM only); places: [{id, name}] the Pathfinder may propose; h: {esc, btn} from app.mjs.
 * Returns the whole pane. The GM gets the pinned footer.
 */
export function travelHtml({state, mods = null, gm = false, userId = '', text = '', preview = null, pv = {}, areas = [], sub = 'today', places = []}, {esc, btn}) {
  const none = state.left < 1;
  const tabs = [{id: 'today', label: 'Today', icon: 'fa-solid fa-sun'}, {id: 'journal', label: 'Journal', icon: 'fa-solid fa-book-open'}, ...(gm ? [{id: 'settings', label: 'Settings', icon: 'fa-solid fa-lock'}] : [])];
  const cur = tabs.some(t => t.id === sub) ? sub : 'today';
  const nav = subTabs({group: 'travel', label: 'Travel sections', tabs, selected: cur}).replace('data-tab="settings"', 'data-tab="settings" class="ag-tab--gm"');
  const panel = body => `<div ${tabPanelAttrs('travel', cur)}>${body}</div>`;
  const pf = state.pathfinder, me = pf?.userId === userId;
  const rowBtn = (action, label, what, q) => `<button type="button" class="ag-btn ag-btn--sm" data-action="${action}" data-user="${esc(q.userId)}"${action === 'ov-resolve' && none ? ' disabled' : ''}><span>${label}<span class="ag-sr-only"> ${esc(what)}</span></span></button>`;
  const requests = state.requests.length ? `<h4 id="agl-ov-req">Waiting requests</h4>
    <ul class="agl-ov-requests" aria-labelledby="agl-ov-req">${state.requests.map(q => `<li class="agl-tile agl-ov-request"><span><strong>${esc(q.name || 'A player')}</strong> asks to ${esc(ACTIONS[q.action])}.</span>
      ${gm ? `<span class="agl-ov-request__tools">${rowBtn('ov-resolve', 'Resolve…', `${ACTIONS[q.action]} request from ${q.name || 'a player'}`, q)}${rowBtn('ov-dismiss', 'Dismiss', `${ACTIONS[q.action]} request from ${q.name || 'a player'}`, q)}</span>` : ''}</li>`).join('')}</ul>` : '';
  const left = `<p class="agl-ov-left" role="status" aria-live="polite" id="agl-ov-left"><strong>${esc(state.left)} of ${esc(state.total)}</strong> actions left${gm && state.bonus ? ` <span class="agl-hint">(${esc(state.base)} plus ${esc(state.bonus)} from gear)</span>` : ''}</p>`;
  let main;
  if (gm) {
    const pfOpts = `<option value="">No Pathfinder (any player can ask)</option>${(state.players ?? []).map(p => `<option value="${esc(p.id)}"${p.id === pf?.userId ? ' selected' : ''}>${esc(p.character ? `${p.character} (${p.name})` : p.name)}</option>`).join('')}`;
    const prop = state.proposal ? `<div class="agl-tile agl-ov-proposal" role="group" aria-label="Proposed destination"><span><strong>${esc(state.proposal.name || 'The Pathfinder')}</strong> proposes <strong>${esc(state.proposal.locName)}</strong>.</span>
        <span class="agl-ov-request__tools">${btn('ov-prop-ok', 'Confirm destination', {kind: 'sm'})}${btn('ov-prop-no', 'Dismiss', {kind: 'ghost sm'})}</span></div>` : '';
    main = `<div class="agl-ov-fields">
        <div class="ag-field agl-field"><label for="agl-ov-dest">Destination today</label><select id="agl-ov-dest">${areaOptions(areas, state.destination ? (state.destination.kind === 'other' ? 'other' : state.destination.id) : '', {esc, first: 'Not chosen', other: true})}</select></div>
        <div class="ag-field agl-field"><label for="agl-ov-pf">Pathfinder</label><select id="agl-ov-pf">${pfOpts}</select></div>
        <div class="ag-field agl-field"><label for="agl-ov-area">Party is in</label><select id="agl-ov-area">${areaOptions(areas, state.area?.id ?? '', {esc, first: 'Not chosen'})}</select></div>
      </div>${prop}
      <div class="agl-ov-actions">${Object.entries(ACTIONS).map(([k, label]) => btn(`ov-${k}`, label, {icon: ICON[k]})).join('')}</div>`;
  } else {
    const can = state.canAsk !== false;
    const ask = Object.entries(ACTIONS).map(([k, label]) => { const b = btn('ov-declare', label, {icon: ICON[k], data: {kind: k}}); return none || !can ? off(b) : b; }).join('');
    const mine = state.requests.find(q => q.userId === userId);
    const note = !can ? `Only ${esc(pf?.name || 'the Pathfinder')} can ask.` : mine ? `You asked to ${esc(ACTIONS[mine.action])}. Waiting for the GM.` : none ? 'No actions are left today.' : '';
    const propose = pf && me ? (state.proposalBy === userId ? '<p class="agl-hint">You proposed a destination. Waiting for the GM.</p>'
      : places.length ? `<div class="ag-field agl-field"><label for="agl-ov-prop">Propose a destination</label><span class="agl-ov-propose"><select id="agl-ov-prop"><option value="">Choose a place…</option>${places.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select>${btn('ov-propose', 'Propose', {kind: 'sm'})}</span></div>` : '') : '';
    main = `<p class="agl-ov-fact"><span>Pathfinder</span> <strong>${pf ? esc(pf.name || 'Chosen') : 'None'}</strong></p>
      <p class="agl-ov-fact"><span>Destination</span> <strong>${esc(state.destination || 'Not chosen yet')}</strong></p>
      ${state.area ? `<p class="agl-ov-fact"><span>The party is in</span> <strong>${esc(state.area)}</strong></p>` : ''}${propose}
      <div class="agl-ov-actions">${ask}</div>${note ? `<p class="agl-hint" role="status">${note}</p>` : ''}`;
  }
  const today = `<section class="ag-card agl-ov-todaycard" aria-labelledby="agl-ov-today"><h3 id="agl-ov-today">Day ${esc(state.day)}</h3>
      <div class="agl-ov-todaygrid"><div class="agl-ov-todaymain">${left}${main}${requests}</div>${modifiersCard(state.modifiers, {esc, btn, gm, applyFrom: state.applyFrom})}</div></section>`;
  const journal = journalCard(state.journal, {esc, gm});
  if (!gm) return `<div class="agl-setup agl-overland">${nav}<div class="agl-setup__body">${panel(cur === 'journal' ? journal : today)}</div></div>`;
  const previewHtml = preview ? previewCard(preview, {...pv, text}, {esc, btn, areas}) : '';
  const settings = `<section class="ag-card" aria-labelledby="agl-ov-switches"><h3 id="agl-ov-switches">Table settings</h3>
        <label class="ag-field ag-field--inline agl-switch"><input type="checkbox" id="agl-ov-mounted" ${state.mounted ? 'checked' : ''}> Mounted</label>
        <label class="ag-field ag-field--inline agl-switch"><input type="checkbox" id="agl-ov-announce" ${state.announce ? 'checked' : ''}> Announce actions in chat</label>
        <p class="agl-hint">Mounted counts modifiers that need a mount. Applying a place's saved conditions automatically is in GM Setup.</p></section>
      ${partyDetailCard(mods ?? {rows: []}, {esc})}`;
  const body = cur === 'journal' ? journal : cur === 'settings' ? settings : `${previewHtml}${today}`;
  return `<div class="agl-setup agl-overland">${nav}
    <div class="agl-setup__body">${panel(body)}</div>
    <footer class="ag-footer"><span class="ag-btn-group">${btn('ov-undo', 'Undo last', {kind: 'ghost', icon: 'fa-solid fa-rotate-left'})}${btn('ov-reset', 'Reset travel day…', {kind: 'ghost', icon: 'fa-solid fa-calendar-xmark'})}</span>
      <span class="ag-footer__status" role="status">${none ? 'No actions left today.' : ''}</span>
      ${btn('ov-newday', 'New day…', {kind: preview ? '' : 'primary', icon: 'fa-solid fa-sun'})}</footer>
  </div>`;
}
