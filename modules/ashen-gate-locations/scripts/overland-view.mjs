/**
 * The Travel tab (0.39.0; GM-only "Overland" tab in 0.37.0 to 0.38.0): markup only. app.mjs wires the buttons. Plain labels, no ids, no status words.
 * Players get Today (declare buttons, waiting requests) and the Journal. The GM gets the same plus direct buttons and, last, the GM-only sections.
 * A player's markup is built from the PUBLIC state alone: it never receives conditions, party modifiers or guidance.
 */
import {ACTIONS, NOT_STARTED, RUMOR_DEFAULT} from './overland.mjs';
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
function modifiersCard(mv, {esc, btn, gm, applyFrom, started = true, weather = null, weatherFrom = null}) {
  const levels = Array.from({length: MAX_SEVERITY + 1}, (_, n) => n);
  const meta = c => c.level > 0 ? `Level ${c.level}${c.mitigation ? `, party ${esc(signed(c.mitigation))}` : ''}: ${c.remaining} ${c.remaining === 1 ? 'step' : 'steps'} left` : '';
  const row = c => `<li class="agl-tile agl-ov-cond" data-cond-row="${esc(c.id)}"><span class="agl-condrow"><strong class="agl-condrow__name">${esc(c.label)}</strong><span class="agl-condrow__text">${esc(c.meaning)}</span>${meta(c) ? `<span class="agl-condrow__text">${meta(c)}</span>` : ''}</span>
    ${gm ? `<div class="ag-segmented" role="group" aria-label="${esc(c.label)} level">${levels.map(n => `<button type="button" aria-pressed="${c.level === n}" data-action="ov-cond" data-cond="${esc(c.id)}" data-sev="${n}" aria-label="${esc(c.label)} level ${n}">${n}</button>`).join('')}</div>` : ''}</li>`;
  const conds = !gm && !started ? '<p class="agl-hint">Your GM is still setting today\'s conditions.</p>'
    : mv.conditions.length ? `<ul class="agl-ov-conds" aria-label="Conditions">${mv.conditions.map(row).join('')}</ul>` : '<p class="agl-hint">No conditions in play.</p>';
  const bonuses = mv.bonuses.length ? `<ul class="agl-ov-bonuses" aria-label="What the party brings">${mv.bonuses.map(b => `<li><span>${esc(b.label)}</span><strong>${esc(signed(b.value))}</strong></li>`).join('')}</ul>` : '<p class="agl-hint">No bonuses from gear yet.</p>';
  // F9: before Start the day the levers are a GM-only draft; "Suggest from <place>" fills the draft from the place's saved conditions.
  const draft = gm && !started;
  const apply = gm && applyFrom?.any ? `<div class="agl-ov-apply">${btn('ov-apply', draft ? `Suggest from ${applyFrom.name}` : `Apply conditions from ${applyFrom.name}`, {kind: 'sm', icon: 'fa-solid fa-download'})}</div>` : '';
  // F9: Roll today's weather (the Region's weather table, Travel > Settings). The roll is shown here only; the levers stay as the GM sets them.
  const wx = !draft ? '' : `<div class="agl-ov-weather">${weatherFrom ? `${btn('ov-weather', "Roll today's weather", {kind: 'sm', icon: 'fa-solid fa-cloud-sun-rain'})}<p class="agl-hint">From ${esc(weatherFrom.table)} (${esc(weatherFrom.place)}).</p>`
      : '<p class="agl-hint">To roll the weather here, pick a weather table for the party\'s Region in Travel &gt; Settings.</p>'}
    ${weather ? `<div class="agl-tile agl-ov-wxresult" role="status"><strong>Weather roll</strong> <span class="agl-hint">${esc(weather.table)}</span><p>${weather.results.length ? weather.results.map(esc).join('; ') : 'No result.'}</p>
      <p class="agl-hint">Set the levers to match it. Nothing was changed, and players can't see this.</p>${btn('ov-weather-clear', 'Clear roll', {kind: 'ghost sm'})}</div>` : ''}</div>`;
  const start = draft ? `<div class="agl-ov-start">${btn('ov-start', 'Start the day', {kind: 'primary', icon: 'fa-solid fa-sun'})}<p class="agl-hint">Shows these levels to players and lets them ask for actions.</p></div>` : '';
  return `<aside class="ag-card agl-ov-modcard" aria-labelledby="agl-ov-modh"><h3 id="agl-ov-modh">Modifiers</h3>
    ${draft ? '<p class="ag-badge agl-ov-draft" role="status"><i class="fa-solid fa-lock" aria-hidden="true"></i> Draft: players can\'t see this yet</p>' : ''}
    <h4>Conditions</h4>${conds}${apply}${wx}${start}
    <h4>Party</h4>${bonuses}</aside>`;
}

const SHORTCUT_ICON = {beast: 'fa-solid fa-paw', hazard: 'fa-solid fa-triangle-exclamation', table: 'fa-solid fa-table-list', resource: 'fa-solid fa-gem'};
const SHORTCUT_NAME = {beast: 'Beast', hazard: 'Hazard', table: 'Roll table', resource: 'Gathering'};
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const areaOptions = (areas, selected, {esc, first, other = false}) => `<option value="">${esc(first)}</option>${areas.map(a => `<option value="${esc(a.id)}"${a.id === selected ? ' selected' : ''}>${esc(a.name)}${a.kind === 'region' ? ' (Region)' : ''}${a.active ? ' (party marker)' : ''}</option>`).join('')}${other ? `<option value="other"${selected === 'other' ? ' selected' : ''}>Other area (use only daily conditions and overrides)</option>` : ''}`;

/**
 * F5: the Action preview's heading says where the party goes, not only the place it leaves: "Travel from <area> to <destination>", "Scout from <area>",
 * "Explore <area>". A missing area or destination is left out rather than named "No area chosen".
 */
export function previewHeading(pv) {
  const area = pv?.area?.name ?? '', dest = pv?.destination?.name ?? '';
  if (pv?.action === 'travel') return ['Travel', area && `from ${area}`, dest && `to ${dest}`].filter(Boolean).join(' ');
  if (pv?.action === 'scout') return area ? `Scout from ${area}` : 'Scout';
  return area ? `Explore ${area}` : 'Explore';
}
/**
 * F5: after Take Action was refused, what the open preview should become: the player's request as it is now (another action: the preview is opened again
 * for it), or null to close it when the request is gone. A preview that is not for a request stays as it was (it is recalculated on the redraw).
 * `p` is the window's preview draft ({action, requestUserId, ...}); `requests` is the GM state's waiting requests.
 */
export function previewAfterRefusal(p, requests) {
  if (!p) return null;
  if (!p.requestUserId) return p;
  const q = (requests ?? []).find(x => x.userId === p.requestUserId);
  if (!q) return null;
  // F15: the same action asked again has a new request id; the preview takes it (and its Scout target) over.
  if (q.action === p.action && (q.rid ?? '') === (p.requestId ?? '')) return p;
  return {...p, action: q.action, terrain: '', reached: '', override: null, cost: null, requestId: q.rid ?? '', target: undefined};
}

/**
 * GM only: the Action preview card (0.40.0). `pv` is api.overland.previewAction(); `ui` is the card's own draft {text, cost (the adjusted cost or null),
 * destination, reached, overrideCond, overrideSev}. One primary button (Resolve); Cancel is a ghost button. Nothing here is rendered for a player.
 */
export function previewCard(pv, ui, {esc, btn, areas = [], now = ''}) {
  const label = ACTION_LABEL[pv.action], cost = ui.cost ?? pv.cost, short = pv.left < cost;
  const unit = n => (n === 1 ? 'action' : 'actions');
  // F5: Travel has no third tile: its destination is the fact line just above (it used to be shown twice).
  const third = pv.action === 'explore' ? {name: 'Survey range', value: plural(pv.rangeRings, 'ring'), note: pv.rangeRings === 0 ? 'Current tile only' : ''}
    : pv.action === 'scout' ? {name: 'Scout precision', value: `Step ${pv.precision}`, note: SCOUT_LADDER[pv.precision]?.replace(/^\d: /, '') ?? ''} : null;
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
  // F11: what the Scout looks for (a place on the Travel list, or a party quest objective). Players read only the masked name.
  const opt = o => `<option value="${esc(o.key)}"${pv.target?.key === o.key ? ' selected' : ''}>${esc(o.name)}${o.shownAs && o.shownAs !== o.name ? ` (players see ${esc(o.shownAs)})` : ''}</option>`;
  const tgPlaces = (pv.targets ?? []).filter(o => o.kind === 'place'), tgQuests = (pv.targets ?? []).filter(o => o.kind === 'quest');
  const target = pv.action === 'scout' ? `<div class="ag-field agl-field"><label for="agl-pv-target">Looking for (optional)</label><select id="agl-pv-target"><option value="">Nothing in particular</option>${tgPlaces.length ? `<optgroup label="Places">${tgPlaces.map(opt).join('')}</optgroup>` : ''}${tgQuests.length ? `<optgroup label="Quest objectives">${tgQuests.map(opt).join('')}</optgroup>` : ''}</select>
      ${pv.target ? `<p class="agl-hint">Precision step ${esc(pv.precision)} toward ${esc(pv.target.name)}. The journal card says: Scouted for ${esc(pv.target.shownAs)}.</p>` : ''}</div>` : '';
  // F10: Check for an encounter (opens the table, or with Roll it draws it as a GM-only whisper) and an optional "Encounter" line on the journal card.
  const et = pv.encounterTable, rec = ui.encounterRecord === true;
  const rolled = Array.isArray(ui.encounterRoll?.results) ? `<p class="agl-hint" role="status">Rolled (only you see this): ${ui.encounterRoll.results.length ? ui.encounterRoll.results.map(esc).join('; ') : 'no result'}</p>` : '';
  const encounter = `<fieldset class="agl-tile agl-pv__enc"><legend>Encounter</legend>
      ${et ? `<div class="agl-pv__encrow">${btn('ov-pv-enc', 'Check for an encounter', {kind: 'sm', icon: 'fa-solid fa-dice-d20'})}<label class="ag-field ag-field--inline agl-switch"><input type="checkbox" id="agl-pv-rollit"${ui.rollIt ? ' checked' : ''}> Roll it (only you see the result)</label></div>
        <p class="agl-hint">${esc(et.name)}${et.place && et.place !== pv.here?.name ? ` (from ${esc(et.place)})` : ''}. ${ui.rollIt ? 'Rolls it in chat for GMs only.' : 'Opens the table; nothing is rolled.'}</p>${rolled}`
    : '<p class="agl-hint">No encounter table here. Choose one in Travel &gt; Settings.</p>'}
      <label class="ag-field ag-field--inline agl-switch"><input type="checkbox" id="agl-pv-encrec"${rec ? ' checked' : ''}> Record an encounter on the journal card</label>
      ${rec ? `<div class="ag-field agl-field"><label for="agl-pv-enctext">What players read about it (optional)</label><textarea id="agl-pv-enctext" rows="2" maxlength="2000">${esc(ui.encounterText ?? '')}</textarea><p class="agl-hint">Players see "Encounter" and only the words you type here.</p></div>` : ''}
    </fieldset>`;
  // F10: Reveal here… (the places inside this one, or linked to it, that are Hidden or Unidentified); applied on Take Action through the Codex's own reveal.
  const STATE = {unidentified: 'Unidentified', revealed: 'Revealed'};
  const picks = (ui.reveal ?? []).map(x => ({...x, place: (pv.revealable ?? []).find(p => p.id === x.id)})).filter(x => x.place && x.place.options.includes(x.state));
  const reveal = pv.revealable?.length ? `<div class="agl-tile agl-pv__reveal"><div class="agl-pv__encrow">${btn('ov-pv-reveal', 'Reveal here…', {kind: 'sm', icon: 'fa-solid fa-eye'})}
      <span class="agl-hint">${esc(plural(pv.revealable.length, 'place'))} inside or linked to ${esc(pv.here?.name ?? 'here')} ${pv.revealable.length === 1 ? 'is' : 'are'} hidden or unidentified.</span></div>
      ${picks.length ? `<ul class="agl-pv__reveals" aria-label="Revealed on Take Action">${picks.map(x => `<li>${esc(x.place.name)}: as ${esc(STATE[x.state])}</li>`).join('')}</ul><p class="agl-hint">Revealed when you Take Action, and published as the Codex's Reveal does.</p>` : ''}</div>` : '';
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
  const resolve = btn('ov-pv-resolve', `Take Action · ${cost} ${unit(cost)}`, {kind: 'primary', icon: 'fa-solid fa-check'});
  return `<section class="ag-card agl-pv" aria-labelledby="agl-pv-h">
    <header class="agl-pv__head"><h3 id="agl-pv-h">${esc(previewHeading(pv))}</h3><span class="agl-hint" role="status">Day ${esc(pv.day)} · ${esc(pv.left)} of ${esc(pv.total)} actions left</span></header>
    ${dest}${target}
    <dl class="agl-pv__stats">${stat('Action cost', cost)}${third ? stat(third.name, third.value, third.note) : ''}${stat('Pressure', pv.pressure.label)}</dl>
    ${chips}
    ${pv.navigation ? `<p class="agl-pv__nav" role="status"><i class="fa-solid fa-compass" aria-hidden="true"></i> <strong>${esc(pv.navigation.text)}</strong></p>` : ''}
    <p class="agl-pv__calc"><strong>Calculated:</strong> ${pv.calculated.map(esc).join(' ')}</p>
    <p class="agl-pv__guide"><strong>GM guidance:</strong> ${pv.guidance.length ? pv.guidance.map(esc).join(' ') : 'Nothing special for this action.'}</p>
    ${shortcuts}${encounter}${reveal}${override}
    <div class="ag-field agl-field"><label for="agl-ov-text">What the party learns (optional)</label><textarea id="agl-ov-text" rows="3" maxlength="2000">${esc(ui.text ?? '')}</textarea></div>
    ${stepper}
    ${short ? `<p class="agl-pv__block" role="alert">${esc(cost === pv.cost && pv.blocked ? pv.blocked.reason : `This costs ${plural(cost, 'action')} and only ${pv.left} ${pv.left === 1 ? 'is' : 'are'} left today.`)}</p>` : ''}
    <div class="agl-pv__foot">${btn('ov-pv-cancel', 'Cancel', {kind: 'ghost'})}${short ? off(resolve) : resolve}</div></section>`;
}

/** F10: the Reveal here… dialog's fields: one choice per place (Keep as it is, then the states it may become), the current pick selected. */
export function revealFields(revealable, picked = []) {
  const LABEL = {unidentified: 'Unidentified', revealed: 'Revealed'};
  return (revealable ?? []).map(p => ({name: p.id, type: 'select', label: `${p.name} (now ${p.state === 'hidden' ? 'Hidden' : 'Unidentified'}${p.via === 'linked' ? ', linked' : ''})`,
    value: (picked ?? []).find(x => x.id === p.id)?.state ?? '', options: [{value: '', label: 'Keep as it is'}, ...p.options.map(o => ({value: o, label: `Reveal as ${LABEL[o]}`}))]}));
}
/** F10: the dialog's answer as the reveal list resolveAction takes ([{id, state}]); anything not offered is dropped. */
export const revealPicks = (form, revealable) => (revealable ?? []).filter(p => p.options.includes(form?.[p.id])).map(p => ({id: p.id, state: form[p.id]}));
/** F8: what the arrival card offers after Take Action: null unless the party arrived at a place with at least one linked scene (GM: api.travelScenes). */
export function arrivalOffer(result, scenesOf, {marks = true} = {}) {
  const a = result?.arrival;
  if (!a?.id) return null;
  let scenes = [];
  try { scenes = (scenesOf(a.id) ?? []).map(({uuid, name}) => ({uuid, name})); } catch { scenes = []; }
  return scenes.length ? {id: a.id, name: a.name, scenes, marks} : null;
}

/**
 * F8, GM only: after Take Action moved the party to a place with linked scenes. `arrival`: {id, name, scenes: [{uuid, name}], marks (the GM Setup switch:
 * activating a linked scene marks the place Active)}. Nothing happens without a click: Show scene to everyone… asks first; View scene is for the GM alone.
 */
export function arrivalCard(arrival, {esc, btn}) {
  const n = arrival.scenes.length, one = n === 1 ? arrival.scenes[0].name : '';
  return `<section class="ag-card agl-arrive" aria-labelledby="agl-arrive-h"><h3 id="agl-arrive-h"><i class="fa-solid fa-flag-checkered" aria-hidden="true"></i> The party reached ${esc(arrival.name)}</h3>
    <p class="agl-hint">${n === 1 ? `Its scene: ${esc(one)}.` : `It has ${n} scenes.`} Players stay where they are until you show one.${arrival.marks ? ` Showing a scene also marks ${esc(arrival.name)} as where the party is.` : ''}</p>
    <div class="ag-btn-group">${btn('ov-arrive-show', 'Show scene to everyone…', {kind: 'sm', icon: 'fa-solid fa-display'})}${btn('ov-arrive-view', n > 1 ? 'View scene…' : 'View scene', {kind: 'sm', icon: 'fa-solid fa-map'})}${btn('ov-arrive-close', 'Dismiss', {kind: 'ghost sm'})}</div></section>`;
}

/**
 * F9/F10, GM only (Travel > Settings): which linked Roll Table is a place's encounter table, and a Region's weather table. `rows` is tableRoles().
 * Each change applies at once (like the Travel list). Only places with linked Roll Tables are listed.
 */
export function tableRolesHtml(rows, {esc}) {
  const select = (r, role, label) => `<div class="ag-field agl-field"><label for="agl-tr-${role}-${esc(r.id)}">${label}<span class="ag-sr-only"> for ${esc(r.name)}</span></label>
      <select id="agl-tr-${role}-${esc(r.id)}" data-tr-role="${role}" data-id="${esc(r.id)}"><option value="">None</option>${r.tables.map(t => `<option value="${esc(t.id)}"${r[role] === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>`;
  const body = rows.length ? `<ul class="agl-tr-list" aria-label="Places with roll tables">${rows.map(r => `<li class="agl-tile agl-tr-row"><p class="agl-tr-name"><strong>${esc(r.name)}</strong>${r.isRegion ? ' <span class="agl-hint">(Region)</span>' : ''}</p>
      <div class="agl-tr-fields">${select(r, 'encounter', 'Encounter table')}${r.isRegion ? select(r, 'weather', 'Weather table') : ''}</div></li>`).join('')}</ul>`
    : '<div class="ag-empty"><p class="ag-empty__title">No roll tables linked yet</p><p class="ag-empty__text">Link Roll Tables to a place or Region in its editor (Roll Tables), then pick them here.</p></div>';
  return `<section class="ag-card" aria-labelledby="agl-tr-h"><h3 id="agl-tr-h">Roll tables for Travel</h3>
    <p class="agl-hint">Check for an encounter uses the place's encounter table, or the nearest Region's. Roll today's weather uses the party's Region. Changes apply at once.</p>
    ${body}</section>`;
}

/** The journal: one card per day, newest day first, the day's entries in the order they happened. */
function journalCard(journal, {esc, gm}) {
  const days = [...new Set(journal.map(e => e.day))].sort((a, b) => b - a);
  const lines = text => esc(text).replace(/\n/g, '<br>');
  const control = (action, label, what, e, extra = '') => `<button type="button" class="ag-btn ag-btn--sm${extra}" data-action="${action}" data-id="${esc(e.id)}"><span>${label}<span class="ag-sr-only"> ${esc(what)}</span></span></button>`;
  const entry = e => {
    const what = `${ACTIONS[e.kind]}, day ${e.day}`;
    return `<li class="agl-tile agl-ov-entry"><div class="agl-ov-entry__head"><i class="${ICON[e.kind]}" aria-hidden="true"></i><strong>${esc(ACTIONS[e.kind])}</strong>${e.area ? ` <span class="agl-hint">${esc(e.area)}</span>` : ''}${Number.isSafeInteger(e.cost) ? ` <span class="agl-hint">${esc(e.cost)} ${e.cost === 1 ? 'action' : 'actions'}</span>` : ''}${e.by ? ` <span class="agl-hint">Asked by ${esc(e.by)}</span>` : ''}</div>
      ${e.target ? `<p class="agl-ov-entry__text">Scouted for <strong>${esc(e.target)}</strong></p>` : ''}
      ${e.encounter ? `<p class="agl-ov-entry__text"><span class="ag-badge">Encounter</span>${e.encounterText ? ` ${lines(e.encounterText)}` : ''}</p>` : ''}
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
 * F14: the chat card Announce posts for one action (overland.mjs chatCardOf). Player-safe by construction: the same words as the public Journal card.
 * Plain markup that reads well in Foundry's chat log without module styles.
 */
export function chatCardHtml(card, esc) {
  const c = card ?? {}, lines = t => esc(t).replace(/\n/g, '<br>');
  const facts = [c.area, Number.isSafeInteger(c.cost) ? `${c.cost} ${c.cost === 1 ? 'action' : 'actions'}` : '', Number.isSafeInteger(c.left) ? `${c.left} of ${c.total} left today` : ''].filter(Boolean);
  return `<div class="agl-chat-travel"><h4><i class="${ICON[c.kind] ?? 'fa-solid fa-person-hiking'}" aria-hidden="true"></i> ${esc(c.label ?? 'Travel')}${Number.isSafeInteger(c.day) ? ` <span>· Day ${esc(c.day)}</span>` : ''}</h4>
    ${facts.length ? `<p>${facts.map(esc).join(' · ')}</p>` : ''}
    ${c.target ? `<p>Scouted for <strong>${esc(c.target)}</strong></p>` : ''}
    ${c.encounter ? `<p><strong>Encounter</strong>${c.encounterText ? `: ${lines(c.encounterText)}` : ''}</p>` : ''}
    ${c.text ? `<p>${lines(c.text)}</p>` : ''}
    ${c.by ? `<p><em>Asked by ${esc(c.by)}</em></p>` : ''}</div>`;
}

/** The New day… confirmation (F6: it says waiting requests are cleared). */
export const NEW_DAY_TEXT = 'Start the next day? The party gets its actions back, the day number goes up, the six conditions go back to 0, the destination is cleared and waiting requests are cleared. The Pathfinder and the journal are kept.';

/** F4: a normal waiting state, said once: muted text with a clock icon, a polite status (never red, never an alert). */
export const waitingNote = (text, esc) => `<p class="agl-hint agl-ov-wait" role="status"><i class="fa-solid fa-clock" aria-hidden="true"></i> <span>${esc(text)}</span></p>`;

const ACTION_INFO = {travel: 'Move the party one tile toward the destination. Terrain and conditions can raise the cost.', scout: 'Learn roughly which way a known goal lies.',
  explore: 'Survey the tile the party is on and the ones next to it.'};
/**
 * 0.50.0: the card a player gets when they pick Travel, Scout or Explore. Built from the PUBLIC state alone (masked names, the conditions in play and the party's totals):
 * never guidance, overrides, Mounted, Announce or the real name of an unidentified or hidden place. Take Action asks the GM, as the old button did. `reason` disables it.
 */
export function actionCard(kind, state, {esc, btn, can = true, userId = '', targets = [], targetPick = ''}) {
  const left = state.left ?? 0, mine = state.requests.find(q => q.userId === userId);
  // F3: the true cost, worked out on this client from the public copy (publicState().costs, the GM calculator's own rule). The GM still has the final say.
  const price = state.costs?.[kind] ?? {cost: 1, causes: [], protectedBy: 0, mayBeLess: false}, cost = price.cost;
  const why = price.causes?.length ? `${price.causes.map(c => `${c.label} ${c.severity}`).join(' and ')}${price.protectedBy ? ", less 1 for the party's gear" : ''}${price.efficiencyUsed ? `, less ${price.efficiencyUsed} for travel efficiency` : ''}` : '';
  // F4: "no actions left" and "waiting for the GM" are said once, below the action buttons (quietly); here they only disable Take Action.
  const quiet = !can || left < 1 || !!mine;
  const reason = quiet ? '' : kind === 'travel' && !state.destination ? 'The party has no destination yet.'
    : left < cost ? `This uses ${plural(cost, 'action')} and only ${left} ${left === 1 ? 'is' : 'are'} left today.` : '';
  const bonus = id => state.modifiers.bonuses.filter(b => b.id === id || b.id.startsWith(`${id}:`));
  const own = kind === 'explore' ? bonus('explore') : kind === 'scout' ? bonus('scout') : bonus('efficiency');
  const fact = (name, value, note = '') => `<div class="agl-tile agl-pv__stat"><dt>${esc(name)}</dt><dd><strong class="agl-pv__num">${esc(value)}</strong>${note ? `<span class="agl-hint">${esc(note)}</span>` : ''}</dd></div>`;
  const conds = state.modifiers.conditions.map(c => `<li>${esc(c.label)}: level ${esc(c.level)}${c.mitigation ? `, party ${esc(signed(c.mitigation))}` : ''}, ${esc(c.remaining)} ${c.remaining === 1 ? 'step' : 'steps'} left</li>`).join('');
  const take = btn('ov-declare', 'Take Action', {kind: 'primary', icon: 'fa-solid fa-check', data: {kind}});
  return `<section class="ag-card agl-ov-actcard" id="agl-ov-card" role="dialog" aria-modal="false" aria-labelledby="agl-ov-card-h" data-card="${esc(kind)}">
    <h4 id="agl-ov-card-h"><i class="${ICON[kind]}" aria-hidden="true"></i> ${esc(ACTIONS[kind])}</h4>
    <p>${esc(ACTION_INFO[kind])}</p>
    <dl class="agl-pv__stats">${fact('Uses', plural(cost, 'action'), why ? `(${why})` : '')}${fact('Left today', `${left} of ${state.total}`)}${fact('After this', Math.max(0, left - cost))}${kind === 'travel' ? fact('Destination', state.destination || 'Not chosen yet') : ''}</dl>
    <p class="agl-hint agl-ov-final">${price.mayBeLess ? "It may be less if the party's gear suits the destination's ground. " : ''}Your GM has the final say.</p>
    ${own.map(b => `<p class="agl-hint">${esc(b.label)}: ${esc(signed(b.value))} ${esc(b.unit)}</p>`).join('')}
    ${conds ? `<ul class="agl-ov-cardconds" aria-label="Conditions in play">${conds}</ul>` : '<p class="agl-hint">No conditions in play.</p>'}
    ${kind === 'scout' && targets.length ? `<div class="ag-field agl-field"><label for="agl-ov-target">Looking for (optional)</label><select id="agl-ov-target"><option value="">Nothing in particular</option>${targets.map(g => `<optgroup label="${esc(g.label)}">${g.places.map(p => `<option value="${esc(p.ref)}"${p.ref === targetPick ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('')}</select><p class="agl-hint">A place or a quest goal. Your GM tells you what you find.</p></div>` : ''}
    ${reason ? `<p class="agl-pv__block">${esc(reason)}</p>` : ''}
    <div class="agl-pv__foot">${btn('ov-card-close', 'Close', {kind: 'ghost'})}${reason || quiet ? off(take) : take}</div></section>`;
}

/**
 * 0.50.0, GM only: "Places players can travel to" (Travel > Settings). `groups` is listGroups(); `tl` is travelList() ({configured, ids}); `q` the search text.
 * Every change applies at once (like Mounted and Announce), so there is no draft. Checkboxes are real labelled controls.
 */
export function travelListHtml(groups, tl, q, {esc, btn}) {
  const count = groups.reduce((n, g) => n + g.listed, 0);
  const by = id => groups.find(g => g.state === id)?.listed ?? 0;
  const summary = tl.configured ? `${count} ${count === 1 ? 'place' : 'places'} on the list: ${by('revealed')} known, ${by('unidentified')} heard of, ${by('hidden')} rumored. Players choose only from these.`
    : 'No list yet. Players can choose any revealed place they can see. Tick a place to start one.';
  const HINT = {revealed: 'Players see the real name.', unidentified: 'Players see its unidentified label.', hidden: 'Players see only a rumor label.'};
  const place = p => `<li class="agl-tile agl-tl-row" data-tl-row data-name="${esc(p.name.toLowerCase())}"${p.visible ? '' : ' hidden'}>
      <label class="ag-field ag-field--inline agl-switch"><input type="checkbox" data-action="tl-toggle" data-id="${esc(p.id)}"${p.listed ? ' checked' : ''}> ${esc(p.name)}</label>
      ${p.listed && p.state === 'hidden' ? `<span class="ag-field agl-field agl-tl-rumor"><label for="agl-tl-r-${esc(p.id)}">Rumor label for ${esc(p.name)}</label><input type="text" id="agl-tl-r-${esc(p.id)}" data-action="tl-rumor" data-id="${esc(p.id)}" maxlength="80" value="${esc(p.rumor)}" placeholder="${esc(RUMOR_DEFAULT)}"></span>` : ''}</li>`;
  const region = (g, r) => `<div class="agl-tl-region" data-tl-region><h5>${esc(r.label)} <span class="agl-hint">${r.listed} of ${r.total}</span></h5>
      <span class="ag-btn-group">${btn('tl-add', 'Add all', {kind: 'sm', data: {ids: r.ids.join(' ')}}).replace('>Add all<', `><span>Add all<span class="ag-sr-only"> in ${esc(r.label)}, ${esc(g.label)}</span></span><`)}${btn('tl-remove', 'Remove all', {kind: 'ghost sm', data: {ids: r.ids.join(' ')}}).replace('>Remove all<', `><span>Remove all<span class="ag-sr-only"> in ${esc(r.label)}, ${esc(g.label)}</span></span><`)}</span>
      <ul class="agl-tl-list" aria-label="${esc(r.label)}, ${esc(g.label)}">${r.places.map(place).join('')}</ul></div>`;
  const body = groups.length ? groups.map(g => `<section class="agl-tl-group" aria-label="${esc(g.label)} places"><h4>${esc(g.label)} <span class="agl-hint">${g.listed} of ${g.total}. ${esc(HINT[g.state])}</span></h4>${g.regions.map(r => region(g, r)).join('')}</section>`).join('')
    : '<div class="ag-empty"><p class="ag-empty__title">No places yet</p><p class="ag-empty__text">Add Locations first, then choose which ones players can travel to.</p></div>';
  return `<section class="ag-card" aria-labelledby="agl-tl-h"><h3 id="agl-tl-h">Places players can travel to</h3>
    <p class="agl-hint" role="status" id="agl-tl-sum">${esc(summary)}</p>
    <div class="agl-tl-bar"><div class="ag-field agl-field"><label for="agl-tl-q">Search places</label><input type="search" id="agl-tl-q" value="${esc(q)}" autocomplete="off"></div>
      <span class="ag-btn-group">${tl.configured ? `${btn('tl-clear', 'Clear list', {kind: 'ghost sm'})}${btn('tl-off', 'Use every revealed place', {kind: 'ghost sm'})}` : ''}</span></div>
    ${body}</section>`;
}

/**
 * state: api.overland.state() for the GM, api.overland.publicState() for a player; mods: partyModifiers() (GM only, null for a player);
 * userId: the viewer; sub: 'today' | 'journal' | 'settings' (settings is GM only); groups: api.overland.places().groups (the Pathfinder's picker); pick: the picker's selected ref; card: the action whose card is open (a player); list: the GM's Travel list view (travelListHtml); h: {esc, btn} from app.mjs.
 * Returns the whole pane. The GM gets the pinned footer.
 */
export function travelHtml({state, mods = null, gm = false, userId = '', text = '', preview = null, pv = {}, areas = [], sub = 'today', groups = [], pick = '', card = null, listHtml = '', rolesHtml = '', arrival = null, targets = [], targetPick = ''}, {esc, btn}) {
  const none = state.left < 1;
  const tabs = [{id: 'today', label: 'Today', icon: 'fa-solid fa-sun'}, {id: 'journal', label: 'Journal', icon: 'fa-solid fa-book-open'}, ...(gm ? [{id: 'settings', label: 'Settings', icon: 'fa-solid fa-lock'}] : [])];
  const cur = tabs.some(t => t.id === sub) ? sub : 'today';
  const nav = subTabs({group: 'travel', label: 'Travel sections', tabs, selected: cur}).replace('data-tab="settings"', 'data-tab="settings" class="ag-tab--gm"');
  const panel = body => `<div ${tabPanelAttrs('travel', cur)}>${body}</div>`;
  const pf = state.pathfinder, me = pf?.userId === userId;
  const rowBtn = (action, label, what, q) => `<button type="button" class="ag-btn ag-btn--sm" data-action="${action}" data-user="${esc(q.userId)}"${action === 'ov-resolve' && none ? ' disabled' : ''}><span>${label}<span class="ag-sr-only"> ${esc(what)}</span></span></button>`;
  const requests = state.requests.length ? `<h4 id="agl-ov-req">Waiting requests</h4>
    <ul class="agl-ov-requests" aria-labelledby="agl-ov-req">${state.requests.map(q => `<li class="agl-tile agl-ov-request"><span><strong>${esc(q.name || 'A player')}</strong> asks to ${esc(ACTIONS[q.action])}${q.targetName ? ` for ${esc(q.targetName)}` : ''}.</span>
      ${gm ? `<span class="agl-ov-request__tools">${rowBtn('ov-resolve', 'Resolve…', `${ACTIONS[q.action]} request from ${q.name || 'a player'}`, q)}${rowBtn('ov-dismiss', 'Dismiss', `${ACTIONS[q.action]} request from ${q.name || 'a player'}`, q)}</span>` : ''}</li>`).join('')}</ul>` : '';
  const left = `<p class="agl-ov-left" role="status" aria-live="polite" id="agl-ov-left"><strong>${esc(state.left)} of ${esc(state.total)}</strong> actions left${gm && state.bonus ? ` <span class="agl-hint">(${esc(state.base)} plus ${esc(state.bonus)} from gear)</span>` : ''}</p>`;
  let main;
  if (gm) {
    const pfOpts = `<option value="">No Pathfinder (any player can ask)</option>${(state.players ?? []).map(p => `<option value="${esc(p.id)}"${p.id === pf?.userId ? ' selected' : ''}>${esc(p.character ? `${p.character} (${p.name})` : p.name)}</option>`).join('')}`;
    const prop = state.proposal ? `<div class="agl-tile agl-ov-proposal" role="group" aria-label="Proposed destination"><span><strong>${esc(state.proposal.name || 'The Pathfinder')}</strong> proposes <strong>${esc(state.proposal.locName)}</strong>${state.proposal.shownAs && state.proposal.shownAs !== state.proposal.locName ? ` <span class="agl-hint">(players see ${esc(state.proposal.shownAs)})</span>` : ''}.</span>
        <span class="agl-ov-request__tools">${btn('ov-prop-ok', 'Confirm destination', {kind: 'sm'})}${btn('ov-prop-no', 'Dismiss', {kind: 'ghost sm'})}</span></div>` : '';
    main = `<div class="agl-ov-fields">
        <div class="ag-field agl-field"><label for="agl-ov-area">Party is in</label><select id="agl-ov-area">${areaOptions(areas, state.area?.id ?? '', {esc, first: 'Not chosen'})}</select></div>
        <div class="ag-field agl-field"><label for="agl-ov-dest">Destination today</label><select id="agl-ov-dest">${areaOptions(areas, state.destination ? (state.destination.kind === 'other' ? 'other' : state.destination.id) : '', {esc, first: 'Not chosen', other: true})}</select></div>
        <div class="ag-field agl-field"><label for="agl-ov-pf">Pathfinder</label><select id="agl-ov-pf">${pfOpts}</select></div>
      </div>${prop}
      <div class="agl-ov-actions">${Object.entries(ACTIONS).map(([k, label]) => btn(`ov-${k}`, label, {icon: ICON[k]})).join('')}</div>`;
  } else {
    const started = state.started !== false, can = state.canAsk !== false && started;
    const ask = Object.entries(ACTIONS).map(([k, label]) => { let b = btn('ov-card', label, {icon: ICON[k], data: {kind: k}}).replace('<button type="button"', `<button type="button" aria-haspopup="dialog" aria-expanded="${card === k}" aria-controls="agl-ov-card"`); return !can ? off(b) : b; }).join('');
    const mine = state.requests.find(q => q.userId === userId);
    const note = !started ? waitingNote(NOT_STARTED, esc) : !can ? `<p class="agl-hint" role="status">Only ${esc(pf?.name || 'the Pathfinder')} can ask.</p>` : mine ? waitingNote(`You asked to ${ACTIONS[mine.action]}. Waiting for the GM.`, esc)
      : none ? '<p class="agl-hint" role="status">No actions are left today.</p>' : '';
    const waiting = state.proposalBy === userId ? waitingNote('You proposed a destination. Waiting for the GM.', esc) : '';
    // F4: the picker shows, in order, what was just picked here, then this player's own pending proposal (publicState().proposalKey, published only to them), then the day's destination.
    const sel = pick || (state.proposalBy === userId ? state.proposalKey ?? '' : '') || state.destKey || '';
    const propose = pf && me ? (groups.length ? `<div class="ag-field agl-field"><label for="agl-ov-prop">Propose a destination</label><span class="agl-ov-propose"><select id="agl-ov-prop"><option value="">Choose a place…</option>${groups.map(g => `<optgroup label="${esc(g.label)}">${g.places.map(p => `<option value="${esc(p.ref)}"${(sel ? p.ref === sel || (!!p.key && p.key === sel) : !state.destKey && g.id === 'known' && !!state.destination && p.name === state.destination) ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('')}</select>${btn('ov-propose', 'Propose', {kind: 'sm'})}</span></div>${waiting}` : waiting) : '';
    main = `${state.area ? `<p class="agl-ov-fact"><span>Party is in</span> <strong>${esc(state.area)}</strong></p>` : ''}
      <p class="agl-ov-fact"><span>Destination today</span> <strong>${esc(state.destination || 'Not chosen yet')}</strong></p>
      <p class="agl-ov-fact"><span>Pathfinder</span> <strong>${pf ? esc(pf.name || 'Chosen') : 'None'}</strong></p>${propose}
      <div class="agl-ov-actions">${ask}</div>${note}${card && can && ACTIONS[card] ? actionCard(card, state, {esc, btn, can, userId, targets, targetPick}) : ''}`;
  }
  const today = `<section class="ag-card agl-ov-todaycard" aria-labelledby="agl-ov-today"><h3 id="agl-ov-today">Day ${esc(state.day)}</h3>
      <div class="agl-ov-todaygrid"><div class="agl-ov-todaymain">${left}${main}${requests}</div>${modifiersCard(state.modifiers, {esc, btn, gm, applyFrom: state.applyFrom, started: state.started !== false, weather: gm ? state.weather : null, weatherFrom: gm ? state.weatherFrom : null})}</div></section>`;
  const journal = journalCard(state.journal, {esc, gm});
  if (!gm) return `<div class="agl-setup agl-overland">${nav}<div class="agl-setup__body">${panel(cur === 'journal' ? journal : today)}</div></div>`;
  const previewHtml = preview ? previewCard(preview, {...pv, text}, {esc, btn, areas}) : '';
  const arriveHtml = arrival && !preview && arrival.scenes?.length ? arrivalCard(arrival, {esc, btn}) : '';
  const settings = `${listHtml}${rolesHtml}<section class="ag-card" aria-labelledby="agl-ov-switches"><h3 id="agl-ov-switches">Table settings</h3>
        <label class="ag-field ag-field--inline agl-switch"><input type="checkbox" id="agl-ov-mounted" ${state.mounted ? 'checked' : ''}> Mounted</label>
        <label class="ag-field ag-field--inline agl-switch"><input type="checkbox" id="agl-ov-announce" ${state.announce ? 'checked' : ''}> Announce actions in chat</label>
        <p class="agl-hint">Mounted counts modifiers that need a mount. Applying a place's saved conditions automatically is in GM Setup.</p></section>
      ${partyDetailCard(mods ?? {rows: []}, {esc})}`;
  const body = cur === 'journal' ? journal : cur === 'settings' ? settings : `${arriveHtml}${previewHtml}${today}`;
  return `<div class="agl-setup agl-overland">${nav}
    <div class="agl-setup__body">${panel(body)}</div>
    <footer class="ag-footer"><span class="ag-btn-group">${btn('ov-undo', 'Undo last', {kind: 'ghost', icon: 'fa-solid fa-rotate-left'})}${btn('ov-reset', 'Reset travel day…', {kind: 'ghost', icon: 'fa-solid fa-calendar-xmark'})}</span>
      <span class="ag-footer__status" role="status">${none ? 'No actions left today.' : ''}</span>
      ${btn('ov-newday', 'New day…', {kind: preview || state.started === false ? '' : 'primary', icon: 'fa-solid fa-sun'})}</footer>
  </div>`;
}
