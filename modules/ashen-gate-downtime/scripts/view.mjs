/**
 * HTML for the Downtime window. Pure: a context in, a string out, using the shared kit's classes. The first tab is drawn by
 * `VIEWS.downtime`; the Camp view can replace that one entry without touching the rest of the window.
 */
import {esc} from './ag-dialogs.mjs';
import {subTabs, tabPanelAttrs} from './ag-html.mjs';
import {freeSlots, draftsOf} from './plan.mjs';
import {countLabel, extendedValue} from './rules.mjs';
import {longestRun, scribingDC, researchSpan} from './standard.mjs';
import {TYPE_LABELS, PERIOD_TYPES, INTERVAL_TYPES, PAY_SOURCES, PAY_LABELS} from './constants.mjs';

const icon = c => (c ? `<i class="${esc(c)}" aria-hidden="true"></i> ` : '');
export const btn = (action, label, {kind = '', ic = '', data = {}, disabled = false, tip = '', aria = ''} = {}) =>
  `<button type="button" class="ag-btn${kind ? ` ag-btn--${kind.split(' ').join(' ag-btn--')}` : ''}" data-action="${esc(action)}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}${disabled ? ' disabled' : ''}${tip ? ` data-tooltip="${esc(tip)}"` : ''}${aria ? ` aria-label="${esc(aria)}"` : ''}>${icon(ic)}${esc(label)}</button>`;
const field = (label, control, hint = '') => `<label class="ag-field"><span>${esc(label)}</span>${control}${hint ? `<span class="ag-field__hint">${esc(hint)}</span>` : ''}</label>`;
const checkbox = (bind, label, checked, hint = '') => `<label class="ag-field agdt-check"><span><input type="checkbox" data-bind="${esc(bind)}"${checked ? ' checked' : ''}> ${esc(label)}</span>${hint ? `<span class="ag-field__hint">${esc(hint)}</span>` : ''}</label>`;
const options = (pairs, value) => pairs.map(([k, l]) => `<option value="${esc(k)}"${String(k) === String(value) ? ' selected' : ''}>${esc(l)}</option>`).join('');
const empty = (title, text, icon = 'fa-hourglass-half') => `<div class="ag-empty"><i class="fa-solid ${icon}" aria-hidden="true"></i><p class="ag-empty__title">${esc(title)}</p><p class="ag-empty__text">${esc(text)}</p></div>`;
const notice = (tone, text, ic = 'fa-circle-info') => `<p class="ag-notice ag-notice--${tone}" role="${tone === 'danger' ? 'alert' : 'status'}"><i class="fa-solid ${ic}" aria-hidden="true"></i><span>${esc(text)}</span></p>`;
/** What a player received with a released result: items and gold, or nothing. */
export function receivedHtml(o) {
  if (!o || (!o.items.length && !o.gold)) return '';
  const parts = [...o.items.map(i => `${esc(i.name)}${i.quantity > 1 ? ` x${esc(i.quantity)}` : ''}`), ...(o.gold ? [esc(o.goldText)] : [])];
  return `<span class="agdt-received">Received: ${parts.join(', ')}</span>`;
}
/** What the GM attached to a result, line by line with its state, and its cost (what is or was taken, from whom). */
export function attachedHtml(o, cost = null) {
  const lines = o ? [...o.items.map(i => `${esc(i.name)}${i.quantity > 1 ? ` x${esc(i.quantity)}` : ''}: ${esc(i.state)}`), ...(o.gold ? [`${esc(o.goldText)}: ${esc(o.goldState)}`] : [])] : [];
  if (cost?.text) lines.push(`${cost.text.startsWith('Cost') ? '' : 'Cost: '}${esc(cost.text)}`);
  if (!lines.length) return '';
  return `<ul class="agdt-attached">${lines.map(l => `<li>${l}</li>`).join('')}</ul>`;
}
/** A player's line about the cost of a released result ("Cost: 150 gp paid by [TEST] Mira"), or nothing. */
export const costLine = r => (r?.cost?.text ? `<span class="agdt-cost">${esc(r.cost.text)}.</span>` : '');
const cap = s => `${s[0].toUpperCase()}${s.slice(1)}`;
const TONE = {pending: 'warn', approved: 'accent', resolved: 'ok', rejected: 'danger', cancelled: ''};
const statusBadge = r => `<span class="ag-badge${TONE[r.status] ? ` ag-badge--${TONE[r.status]}` : ''}">${esc(r.statusLabel)}</span>`;
const goldText = (gold, payLabel) => (gold === null || gold === undefined ? `Cost set when approved · ${payLabel}` : `${gold} gp · ${payLabel}`);
/**
 * Item 3: what the payer holds next to the gold, while planning (" · You have 200 gp", " · You have 40 gp: the GM may let the cost wait").
 * Never blocks. c.afford(actorId, gold, pay) is the service's affordability; '' when there is nothing to say.
 */
const affordText = (c, character, act, gold) => {
  if (!act || typeof c.afford !== 'function') return '';
  let a = null;
  try { a = c.afford(character.actorId, gold, act.pay); } catch { a = null; }
  return a?.text ? ` · ${a.text}` : '';
};
const rangeOf = (from, to, unit) => (from === to ? `${cap(unit)} ${from}` : `${cap(unit)}s ${from} to ${to}`);

export const TABS = [
  {id: 'downtime', label: 'Downtime', icon: 'fa-campground'},
  {id: 'activities', label: 'Activities', icon: 'fa-list-check'},
  {id: 'log', label: 'Log', icon: 'fa-clock-rotate-left'},
  {id: 'period', label: 'Period', icon: 'fa-hourglass-half', gm: true},
  {id: 'requests', label: 'Requests', icon: 'fa-inbox', gm: true},
  {id: 'setup', label: 'GM Setup', icon: 'fa-sliders', gm: true},
];
export const tabsFor = role => TABS.filter(t => role === 'gm' || !t.gm);
/** F4: the GM's Requests tab carries how many requests wait for approval: "Requests (3)". */
export const waitingCount = m => (m.role === 'gm' ? m.queue.filter(r => r.status === 'pending').length : 0);
const tabLabel = (t, m) => (t.id === 'requests' && waitingCount(m) ? `${t.label} (${waitingCount(m)})` : t.label);

// ---------- Downtime (player view; the GM sees the table) ----------
function segments(character, allDrafts) {
  const drafts = draftsOf(character, allDrafts), out = [];
  for (const s of character.slots) {
    const draft = drafts.find(d => s.n >= d.start && s.n < d.start + d.span);
    const key = s.request ? `r:${s.request.id}` : draft ? `d:${allDrafts.indexOf(draft)}` : 'free';
    const last = out.at(-1);
    if (last && last.key === key && key !== 'free' || last && key === 'free' && last.key === 'free') last.to = s.n;
    else out.push({key, from: s.n, to: s.n, request: s.request, draft: draft ?? null, index: draft ? allDrafts.indexOf(draft) : -1});
  }
  return out;
}

export const EFFORT_LABELS = {short: 'Short', long: 'Long', extended: 'Extended'};
/**
 * The planning fields: activity (only when `pick`), first slot, the fields that kind of activity needs, and the details with its
 * cost hint. Shared by the Downtime tab and the Camp view's place card, so both follow the same rules and say the same things.
 * `act` is the offered activity the form is set to (null until chosen). c needs: form, model, drafts, planCost, planLevelInvalid.
 */
/** A one-line, read-only value inside the form grid (the effort a recipe sets). */
const readonlyField = (label, value) => `<div class="ag-field"><span>${esc(label)}</span><output class="agdt-readonly">${esc(value)}</output></div>`;

/** The form fields of a standard activity with its partner (Ledger recipes or professions, compendium spells). ctx: the choices from the GM's client. */
function standardInputs(c, character, act, ctx, {pick, unit, offered, free}) {
  const f = c.form, iv = c.model.settings.intervals, sc = c.model.settings.scribing;
  const run = longestRun(free);
  const first = `${pick ? field('Activity', `<select data-bind="activityId"><option value="">Choose an activity</option>${options(offered.map(a => [a.id, a.name]), f.activityId)}</select>`, notOfferedText(c.model)) : ''}
      ${field(`First ${unit}`, `<select data-bind="start">${options(free.map(n => [n, `${cap(unit)} ${n}`]), f.start || free[0])}</select>`)}`;
  const notes = hint => field('Notes for the GM (optional)', `<textarea rows="2" maxlength="500" data-bind="details">${esc(f.details)}</textarea>`, hint);
  if (ctx.mode === 'loading') return `<div class="ag-form-grid">${first}</div>${notice('info', act.kind === 'scribing' ? 'Reading the spells you can learn…' : 'Reading your character from the Profession Ledger…')}`;
  if (act.kind === 'crafting') {
    const list = (ctx.recipes ?? []).filter(r => r.span <= run), sel = list.find(r => r.id === f.recipeId);
    const none = !list.length ? notice('info', ctx.knownCount ? `No recipe your character knows fits the ${unit}s left.` : 'Your character knows no recipes yet. Learn one in the Profession Ledger.') : '';
    return `<div class="ag-form-grid">${first}
      ${list.length ? field('What are you making?', `<select data-bind="recipeId"><option value="">Choose a recipe</option>${options(list.map(r => [r.id, `${r.name} (${EFFORT_LABELS[r.effort]}, ${countLabel(r.span, unit)})`]), f.recipeId)}</select>`) : ''}
      ${readonlyField('Effort', sel ? `${EFFORT_LABELS[sel.effort]}: ${countLabel(sel.span, unit)}` : 'Set by the recipe')}</div>${none}
      ${notes(`Short takes ${countLabel(iv.short, unit)}, Long ${countLabel(iv.long, unit)}; an Extended recipe takes the whole Extended downtime and the GM confirms it. The GM crafts it with the Profession Ledger when writing the result. ${goldText(act.gold, act.payLabel)}${affordText(c, character, act, act.gold)}.`)}`;
  }
  if (act.kind === 'research') {
    const list = ctx.professions ?? [];
    const span = researchSpan({intervals: iv});
    return `<div class="ag-form-grid">${first}
      ${list.length ? field('Profession', `<select data-bind="professionId"><option value="">Choose a profession</option>${options(list.map(p => [p.professionId, `${p.name} (${p.tier}, ${p.xp} XP)`]), f.professionId)}</select>`) : ''}
      ${readonlyField('Time', countLabel(span, unit))}</div>${list.length ? '' : notice('info', 'Your character has no profession yet.')}
      ${span > run ? notice('info', `Research takes ${countLabel(span, unit)} in a row, and fewer are free.`) : ''}
      ${notes(`Say what you look into. The GM sets the DC when approving; then you roll your profession's check. ${goldText(act.gold, act.payLabel)}${affordText(c, character, act, act.gold)}.`)}`;
  }
  // N4: a spell already in this character's plan is not offered again (the GM's client leaves out the ones already asked for).
  const planned = new Set(draftsOf(character, c.drafts).map(d => d.spellUuid).filter(Boolean));
  const list = (ctx.spells ?? []).filter(s => s.level * sc.slotsPerLevel <= run && !planned.has(s.uuid)), sel = list.find(s => s.uuid === f.spellUuid);
  const groups = [...new Set(list.map(s => s.level))].map(l => `<optgroup label="Level ${l}">${options(list.filter(s => s.level === l).map(s => [s.uuid, s.name]), f.spellUuid)}</optgroup>`).join('');
  const useScroll = Boolean(sel?.scrollId) && (f.useScroll === true || f.useScroll === 'true');
  const hint = sel ? `Takes ${countLabel(sel.level * sc.slotsPerLevel, unit)} and ${sel.level * sc.goldPerLevel} gp. ${useScroll ? 'With your scroll there is no check; the scroll is used up.' : `Arcana check, DC ${scribingDC(sel.level)} unless the GM changes it.`}` : 'Choose a spell to see the time, gold and check.';
  return `<div class="ag-form-grid">${first}
      ${list.length ? field('Spell', `<select data-bind="spellUuid"><option value="">Choose a spell</option>${groups}</select>`) : ''}</div>
      ${list.length ? '' : notice('info', `No spell your character can learn fits the ${unit}s left.`)}
      ${sel?.scrollId ? checkbox('useScroll', 'Use my scroll', useScroll, `You carry a spell scroll of ${sel.name}.`) : ''}
      ${notes(`${hint} ${act.payLabel}${sel ? affordText(c, character, act, sel.level * sc.goldPerLevel) : ''}.`)}`;
}

/** The one-line reason an activity on the period's list is not offered (Q11), or ''. */
export const notOfferedText = m => (m?.notOffered ?? []).map(x => x.reason).join(' ');

export function planInputs(c, character, act, {pick = true} = {}) {
  const f = c.form, unit = c.model.unit, offered = c.model.offered, iv = c.model.settings.intervals;
  const free = freeSlots(character, c.drafts);
  const ctx = c.stdOptions;
  if (act && ctx && ctx.kind === act.kind && ctx.mode !== 'free') return standardInputs(c, character, act, ctx, {pick, unit, offered, free});
  const freeNote = act && ctx?.mode === 'free' && ctx.note ? notice('info', ctx.note) : '';
  const scribing = act?.kind === 'scribing', crafting = act?.kind === 'crafting';
  const cantrip = scribing && String(f.level).trim() === '0';
  const fixed = act && act.slots !== null && !scribing && !crafting;
  const needsSpan = !scribing && !crafting ? true : crafting ? f.effort === 'extended' : cantrip;
  const cost = c.planCost;
  let hint = '';
  if (scribing) hint = cantrip ? `A cantrip has no set time or gold. Propose the ${unit}s; the GM sets the time and gold when approving.` : cost?.span ? `Takes ${countLabel(cost.span, unit)} and ${cost.gold} gp${affordText(c, character, act, cost.gold)}.` : c.planLevelInvalid ? 'You tamper with secret magics.' : 'Enter the spell and its level to see the time and gold.';
  else if (crafting) hint = `Short takes ${countLabel(iv.short, unit)}, Long ${countLabel(iv.long, unit)}. For Extended, propose the ${unit}s and the GM sets them when approving. ${goldText(act.gold, act.payLabel)}${affordText(c, character, act, act.gold)}.`;
  else if (act) hint = `${act.slots === null ? `You choose how many ${unit}s it takes; the GM can change it.` : `Takes ${countLabel(act.slots, unit)}.`} ${goldText(act.gold, act.payLabel)}${affordText(c, character, act, act.gold)}.`;
  const spanLabel = crafting || cantrip ? `${cap(unit)}s you propose` : `${cap(unit)}s it takes`;
  return `<div class="ag-form-grid">
      ${pick ? field('Activity', `<select data-bind="activityId"><option value="">Choose an activity</option>${options(offered.map(a => [a.id, a.name]), f.activityId)}</select>`, notOfferedText(c.model)) : ''}
      ${field(`First ${unit}`, `<select data-bind="start">${options(free.map(n => [n, `${cap(unit)} ${n}`]), f.start || free[0])}</select>`)}
      ${crafting ? field('What are you making?', `<input type="text" maxlength="80" data-bind="what" value="${esc(f.what)}">`) + field('Effort', `<select data-bind="effort"><option value="">Choose the effort</option>${options(Object.entries(EFFORT_LABELS), f.effort)}</select>`) : ''}
      ${scribing ? field('Spell', `<input type="text" maxlength="80" data-bind="spell" value="${esc(f.spell)}">`) + field('Spell level (0 for a cantrip)', `<input type="number" min="0" max="9" step="1" data-bind="level" value="${esc(f.level)}">`) : ''}
      ${needsSpan ? field(spanLabel, `<input type="number" min="1" step="1" data-bind="span" value="${esc(fixed ? act.slots : f.span)}"${fixed ? ' readonly' : ''}>`) : ''}
    </div>
    ${freeNote}${field(crafting ? 'Notes for the GM (optional)' : 'Details for the GM', `<textarea rows="2" maxlength="500" data-bind="details">${esc(f.details)}</textarea>`, hint)}`;
}

/** The one-line notice a player sees when the GM marked their character as done picking. */
export const lockedNotice = () => notice('info', 'The GM has locked your plan for this downtime. Your requests are with the GM.', 'fa-lock');

/** Words about a standard request: the profession with its XP and tier, the check, what the GM did on the result step. */
export function standardDetail(r) {
  return [r.profession ? `${r.profession}${r.tier ? ` (${r.tier}${r.xp !== null && r.xp !== undefined ? `, ${r.xp} XP` : ''})` : ''}` : '', r.useScroll ? 'From a scroll' : '', r.check?.text ?? ''].filter(Boolean).join(' · ');
}
/** Roll… for the owner or the GM on an approved request with a check; Allow a re-roll… for the GM once rolled. */
export function checkButtons(r, {gm, mk = btn} = {}) {
  if (!r.check || r.status !== 'approved') return '';
  const who = `${r.name} for ${r.actorName}`;
  return (r.check.canRoll ? mk('req-roll', 'Roll…', {kind: 'sm', data: {id: r.id}, aria: `Roll the check of ${who}`}) : '')
    + (gm && r.check.total !== null && !r.check.reroll ? mk('req-reroll', 'Allow a re-roll…', {kind: 'sm', data: {id: r.id}, aria: `Allow a re-roll for ${who}`}) : '');
}
/**
 * N7: the result step of a standard activity on the request's row (Requests tab and the camp drawer), so the GM can do it as the week
 * goes: only the steps that can be done now (Craft now…, Give recipe… after a success, Award XP…, Add spell to sheet… after a success or
 * with a scroll, Use up the scroll…). The same GM actions and service checks as in Write result…. GM request views only (they carry actions).
 */
export function stepButtons(r, {mk = btn} = {}) {
  const a = r.actions;
  if (!a || !(r.status === 'approved' || (r.status === 'resolved' && !r.released))) return '';
  const who = r.actorName, out = [];
  if (r.recipeId && !a.crafted) out.push(mk('req-craft', 'Craft now…', {kind: 'sm', data: {id: r.id}, aria: `Craft ${r.what} for ${who}`}));
  if (r.professionId && !a.recipe && r.check?.success === true) out.push(mk('req-recipe', 'Give recipe…', {kind: 'sm', data: {id: r.id}, aria: `Give a ${r.profession} recipe to ${who}`}));
  if (r.professionId && !a.xp) out.push(mk('req-xp', 'Award XP…', {kind: 'sm', data: {id: r.id}, aria: `Award ${r.profession} XP to ${who}`}));
  if (r.spellUuid && a.spell && r.useScroll && !a.scroll) out.push(mk('req-spell', 'Use up the scroll…', {kind: 'sm', data: {id: r.id}, aria: `Use up the spell scroll of ${r.spell} for ${who}`}));
  else if (r.spellUuid && !a.spell && (r.useScroll || r.check?.success === true)) out.push(mk('req-spell', 'Add spell to sheet…', {kind: 'sm', data: {id: r.id}, aria: `Add ${r.spell} to ${who}`}));
  return out.join('');
}
/** What the GM already did on the result step, in words for the row ("Crafted · 2 XP awarded"). */
export function stepDoneText(r) {
  const a = r.actions ?? {};
  return [a.crafted ? 'Crafted' : '', a.recipe ? `Recipe given: ${a.recipe}` : '', a.xp ? `${a.xp} XP awarded` : '', a.spell ? (a.scroll ? 'Spell added, scroll used' : 'Spell added') : ''].filter(Boolean).join(' · ');
}

function planForm(c, character) {
  const act = c.model.offered.find(a => a.id === c.form.activityId);
  const free = freeSlots(character, c.drafts);
  if (character.locked) return `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Add an activity</h3></div>${lockedNotice()}</div>`;
  return `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Add an activity</h3></div>
    ${free.length ? `${planInputs(c, character, act)}
    ${c.planError ? notice('danger', c.planError, 'fa-triangle-exclamation') : ''}
    <div class="ag-card__actions">${btn('plan-add', 'Add to plan', {ic: 'fa-solid fa-plus'})}</div>`
    : notice('info', `Every ${c.model.unit} already has an activity.`)}</div>`;
}

function slotRows(c, character) {
  const unit = c.model.unit;
  return `<ul class="ag-rows">${segments(character, c.drafts).map(seg => {
    const label = rangeOf(seg.from, seg.to, unit);
    if (seg.key === 'free') return `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(label)}</span><span class="ag-row__meta">Free</span></span></li>`;
    if (seg.draft) return `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(label)}: ${esc(seg.draft.name)}${seg.draft.what ? ` (${esc(seg.draft.what)})` : ''}</span><span class="ag-row__meta"><span class="ag-badge">Not submitted</span></span></span>
      <span class="ag-row__end">${btn('plan-remove', 'Remove', {kind: 'sm', data: {index: seg.index}, aria: `Remove ${seg.draft.name} from the plan`})}</span></li>`;
    const r = seg.request;
    const detail = [r.spell ? `${r.spell}, level ${r.level}` : '', standardDetail(r), r.details].filter(Boolean).join(' · ');
    return `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(label)}: ${esc(r.name)}${r.what ? ` (${esc(r.what)})` : ''}</span><span class="ag-row__meta">${statusBadge(r)}${r.effort ? ` ${esc(EFFORT_LABELS[r.effort])} effort` : ''}${detail ? ` ${esc(detail)}` : ''}${r.reply ? ` · GM: ${esc(r.reply)}` : ''}</span></span>
      <span class="ag-row__end">${r.status === 'pending' && !character.locked ? btn('request-cancel', 'Cancel request…', {kind: 'sm', data: {id: r.id}, aria: `Cancel ${r.name}`}) : ''}${checkButtons(r)}</span></li>`;
  }).join('')}</ul>`;
}

function resultsBlock(c) {
  const done = c.model.results;
  if (!done.length) return '';
  return `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Results</h3></div><ul class="ag-rows">${done.map(r => `<li class="ag-row agdt-result"><span class="ag-row__main"><span class="ag-row__title">${esc(r.actorName)}: ${esc(r.name)} (${esc(r.range)})</span><span class="agdt-text">${esc(r.result)}</span>${receivedHtml(r.outcome)}${costLine(r)}</span>
    <span class="ag-row__end">${r.announced ? '<span class="ag-badge ag-badge--ok">Announced</span>' : btn('announce', 'Announce to the table', {kind: 'sm', data: {id: r.id}, ic: 'fa-solid fa-bullhorn', aria: `Announce ${r.name} to the table`})}</span></li>`).join('')}</ul></div>`;
}

function playerDowntime(c) {
  const m = c.model;
  if (!m.period) return m.results.length ? resultsBlock(c) : empty('No downtime right now', 'Your GM will start one. It appears here when it begins.');
  if (!m.characters.length) return empty('No character of yours is in this downtime', 'Ask your GM to add your character.');
  const ch = m.characters.find(x => x.actorId === c.actorId) ?? m.characters[0];
  const picker = m.characters.length > 1 ? field('Character', `<select data-bind="actorId">${options(m.characters.map(x => [x.actorId, x.name]), ch.actorId)}</select>`) : '';
  const pct = ch.total ? Math.round((ch.remaining / ch.total) * 100) : 0;
  return `<div class="ag-section__head"><h2 class="ag-section__title">${esc(m.period.label)}</h2><span class="ag-badge">${esc(m.period.typeLabel)} · ${esc(m.period.lengthLabel)}</span>${btn('open-camp', 'Open camp', {kind: 'sm', ic: 'fa-solid fa-campground'})}</div>
    ${picker}
    <div class="ag-meter"><span class="ag-meter__label">${esc(ch.name)}</span><span class="ag-meter__value">${esc(countLabel(ch.remaining, m.unit))} left of ${ch.total}</span><span class="ag-meter__track" role="progressbar" aria-label="${esc(`${m.unit}s left`)}" aria-valuemin="0" aria-valuemax="${ch.total}" aria-valuenow="${ch.remaining}" aria-valuetext="${esc(`${countLabel(ch.remaining, m.unit)} left of ${ch.total}`)}" style="--ag-meter:${pct}%"><span class="ag-meter__fill"></span></span></div>
    <div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Your ${esc(m.unit)}s</h3></div>${slotRows(c, ch)}</div>
    ${planForm(c, ch)}${resultsBlock(c)}`;
}

const pickingCell = x => (x.locked
  ? `<span class="ag-badge ag-badge--ok">Done picking</span> ${btn('char-unlock', 'Unlock…', {kind: 'sm', data: {id: x.actorId}, aria: `Unlock the plan of ${x.name}`})}`
  : btn('char-lock', 'Mark as done picking…', {kind: 'sm', data: {id: x.actorId}, aria: `Mark ${x.name} as done picking`}));
const planCell = (x, m) => (m.period?.status === 'presented' ? btn('gm-plan', 'Add activity…', {kind: 'sm', data: {id: x.actorId}, aria: `Add an activity for ${x.name}`}) : '<span class="ag-field__hint">After you present it</span>');
const partyTable = (m, {plan = false} = {}) => `<div class="ag-table-wrap"><table class="ag-table"><thead><tr><th scope="col">Character</th><th scope="col">Time left</th><th scope="col">Status</th>${m.role === 'gm' ? '<th scope="col">Picking</th>' : ''}${plan ? '<th scope="col">Plan</th>' : ''}</tr></thead><tbody>
    ${m.characters.map(x => `<tr><th scope="row">${esc(x.name)}</th><td>${esc(countLabel(x.remaining, m.unit))} of ${x.total}</td><td>${esc(x.status)}</td>${m.role === 'gm' ? `<td>${pickingCell(x)}</td>` : ''}${plan ? `<td>${planCell(x, m)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;

/**
 * F3: the GM adds an activity for one character (any activity on offer, GM-only ones too, the same choices as the player's form). It is
 * approved at once. It works after the character is marked as done picking. Drawn in place of the table, with Cancel and Add activity.
 */
function gmPlanCard(c) {
  const m = c.model, ch = m.characters.find(x => x.actorId === c.gmPlanFor);
  if (!ch) return '';
  const act = m.offered.find(a => a.id === c.form.activityId);
  const free = freeSlots(ch, []);
  const note = ch.locked ? notice('info', `${ch.name} is marked as done picking. You can still add activities.`, 'fa-lock') : '';
  return `<div class="ag-card agdt-gm-plan" data-keep="gm-plan"><div class="ag-card__head"><h3 class="ag-card__title" id="agdt-gm-plan-h" tabindex="-1">Add an activity for ${esc(ch.name)}</h3></div>
    <p class="ag-field__hint">It is approved at once and shows as Approved to ${esc(ch.name)}'s player. Activities only you can see are listed too.</p>${note}
    ${free.length ? planInputs(c, ch, act) : notice('info', `Every ${m.unit} of ${ch.name} already has an activity.`)}
    ${c.planError ? notice('danger', c.planError, 'fa-triangle-exclamation') : ''}
    <div class="ag-card__actions agdt-gm-plan__actions">${btn('gm-plan-cancel', 'Cancel')}${free.length ? btn('gm-plan-add', 'Add activity', {kind: 'primary', ic: 'fa-solid fa-plus'}) : ''}</div></div>`;
}

function gmDowntime(c) {
  const m = c.model;
  if (!m.period) return empty('No downtime period', 'Open the Period tab to set one up and present it to the players.');
  const head = `<div class="ag-section__head"><h2 class="ag-section__title">${esc(m.period.label)}</h2><span class="ag-badge">${esc(m.period.typeLabel)} · ${esc(m.period.lengthLabel)}</span><span class="ag-badge ${m.period.status === 'presented' ? 'ag-badge--ok' : ''}">${esc(m.period.statusLabel)}</span>${btn('open-camp', 'Open camp', {kind: 'sm', ic: 'fa-solid fa-campground'})}</div>`;
  return head + (c.gmPlanFor && m.characters.some(x => x.actorId === c.gmPlanFor) ? gmPlanCard(c) : partyTable(m, {plan: true}));
}

/** The first tab. Replace this entry for the Camp view. */
export const VIEWS = {downtime: c => (c.model.role === 'gm' ? gmDowntime(c) : playerDowntime(c))};

// ---------- Activities ----------
function activityRow(a, c) {
  const time = a.kind === 'scribing' ? 'Time and gold per spell level (see GM Setup)' : a.kind === 'crafting' ? 'Time from the effort of the recipe: Short, Long or Extended' : a.kind === 'research' ? `Takes ${countLabel(c.model.settings.intervals.long, c.model.unit)} (as long as a Long downtime)` : a.slots === null ? 'Time set when you choose' : countLabel(a.slots, c.model.unit);
  const cost = a.kind === 'scribing' ? '' : ` · ${goldText(a.gold, a.payLabel)}`;
  const gmEnd = c.model.role === 'gm' && !a.registered ? `<span class="ag-row__end">${btn('activity-edit', 'Edit…', {kind: 'sm', data: {id: a.id}, aria: `Edit ${a.name}`})}${btn('activity-delete', 'Delete…', {kind: 'sm danger', data: {id: a.id}, aria: `Delete ${a.name}`})}</span>` : '';
  return `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(a.name)}${a.visibility === 'gm' ? ' <span class="ag-badge">GM only</span>' : ''}${a.registered ? ' <span class="ag-badge">From another module</span>' : ''}</span>
    <span class="ag-row__meta">${esc(a.summary || a.description)} · ${esc(time)}${esc(cost)}${a.needsApproval ? ' · Needs GM approval' : ''}</span></span>${gmEnd}</li>`;
}
export function activitiesHtml(c) {
  const list = c.model.activities, gm = c.model.role === 'gm';
  const groups = [...new Set(list.map(a => a.category || 'Other'))];
  const toolbar = gm ? `<div class="ag-toolbar"><span class="ag-toolbar__count">${list.length} ${list.length === 1 ? 'activity' : 'activities'}</span><span class="ag-toolbar__end">${c.fileButton}${btn('activity-new', 'New activity…', {ic: 'fa-solid fa-plus'})}</span></div>` : '';
  const problems = gm && c.libraryProblems.length ? notice('danger', `${c.libraryProblems.length} stored ${c.libraryProblems.length === 1 ? 'activity has' : 'activities have'} a problem and ${c.libraryProblems.length === 1 ? 'is' : 'are'} left out: ${c.libraryProblems[0]}`, 'fa-triangle-exclamation') : '';
  const body = list.length ? groups.map(g => `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">${esc(g)}</h3></div><ul class="ag-rows">${list.filter(a => (a.category || 'Other') === g).map(a => activityRow(a, c)).join('')}</ul></div>`).join('')
    : empty('No activities yet', gm ? 'Create one, or import an activity file.' : 'Your GM has not added any activities.', 'fa-list-check');
  return `${toolbar}${problems}${body}`;
}

// ---------- Log ----------
export function logHtml(c) {
  const rows = c.model.log;
  const toolbar = c.model.role === 'gm' ? `<div class="ag-toolbar"><span class="ag-toolbar__count">${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}</span><span class="ag-toolbar__end">${btn('log-clear', 'Clear log…', {kind: 'danger', ic: 'fa-solid fa-trash', disabled: !rows.length})}</span></div>` : '';
  if (!rows.length) return toolbar + empty('Nothing has happened yet', 'Requests, approvals and results appear here.', 'fa-scroll');
  const periods = [...new Set(rows.map(r => r.period))];
  return toolbar + periods.map(p => `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">${esc(p)}</h3></div><ol class="ag-rows agdt-log">${rows.filter(r => r.period === p).map(r => `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(r.text)}</span></span></li>`).join('')}</ol></div>`).join('');
}

// ---------- Period (GM) ----------
const extendedBad = d => d.type === 'extended' && extendedValue(d.extendedDays) === null;
function extendedField(d, unit) {
  const bad = extendedBad(d), msg = String(d.extendedDays ?? '').trim() === '' ? `Enter how many ${unit}s this downtime lasts.` : `Enter a whole number of ${unit}s, 1 or more.`;
  return `<label class="ag-field"><span>Length (${esc(unit)}s)</span><input type="number" min="1" step="1" data-bind="p:extendedDays" value="${esc(d.extendedDays)}"${bad ? ' aria-invalid="true" aria-describedby="agdt-ext-msg"' : ''} required>
    <span class="ag-field__hint" id="agdt-ext-msg"${bad ? ' role="status"' : ''}>${bad ? esc(msg) : 'Any whole number.'}</span></label>`;
}
function periodSetup(c) {
  const d = c.periodDraft, m = c.model, cfg = c.settings;
  return `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Set up a downtime</h3></div>
    <p class="ag-field__hint">Players see nothing until you present it.</p>
    <div class="ag-field"><span id="agdt-type-label">Kind of downtime</span><div class="ag-segmented" role="radiogroup" aria-labelledby="agdt-type-label">${PERIOD_TYPES.map(t => `<button type="button" role="radio" aria-checked="${d.type === t}" tabindex="${d.type === t ? 0 : -1}" data-action="period-type" data-type="${t}">${esc(TYPE_LABELS[t])}${t === 'extended' ? '' : ` (${esc(cfg.intervals[t])})`}</button>`).join('')}</div></div>
    <div class="ag-form-grid">
      ${d.type === 'extended' ? extendedField(d, m.unit) : ''}
      ${field('Name', `<input type="text" maxlength="80" data-bind="p:label" value="${esc(d.label)}" placeholder="${esc(`${TYPE_LABELS[d.type]} downtime`)}">`)}
      ${field('Most activities each', `<input type="number" min="1" step="1" data-bind="p:maxActivities" value="${esc(d.maxActivities)}">`, 'Leave empty for no limit.')}
    </div>
    ${checkbox('p:carryOver', 'Keep unspent time for the next downtime', d.carryOver, 'Off: unspent time is lost.')}
    <fieldset class="ag-field"><legend>Activities on offer</legend>${c.library.map(a => `<label class="agdt-check"><input type="checkbox" data-bind="p:act" value="${esc(a.id)}"${d.activities.includes(a.id) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('') || '<span class="ag-field__hint">Add activities first.</span>'}</fieldset>
    <fieldset class="ag-field"><legend>Characters</legend>${c.candidates.map(a => `<label class="agdt-check"><input type="checkbox" data-bind="p:char" value="${esc(a.id)}"${d.participants.includes(a.id) ? ' checked' : ''}> ${esc(a.name)}</label>`).join('') || '<span class="ag-field__hint">No player-owned characters were found.</span>'}</fieldset>
    ${c.periodError ? notice('danger', c.periodError, 'fa-triangle-exclamation') : ''}</div>`;
}
function periodActive(c) {
  const p = c.model.period, m = c.model;
  return `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">${esc(p.label)}</h3><span class="ag-badge">${esc(p.typeLabel)} · ${esc(p.lengthLabel)}</span><span class="ag-badge ${p.status === 'presented' ? 'ag-badge--ok' : ''}">${esc(p.statusLabel)}</span>${p.campOpen ? '<span class="ag-badge ag-badge--ok">Camp open</span>' : ''}</div>
    <dl class="ag-kv"><dt>Unspent time</dt><dd>${p.carryOver ? 'Kept for next time' : 'Lost'}</dd><dt>Most activities each</dt><dd>${p.maxActivities === null ? 'No limit' : esc(p.maxActivities)}</dd>
    <dt>On offer</dt><dd>${m.offered.map(a => esc(a.name)).join(', ') || 'Nothing'}${m.notOffered?.length ? `<span class="ag-field__hint">${esc(notOfferedText(m))}</span>` : ''}</dd></dl>
    <div class="ag-card__actions">${btn('period-activities', 'Change activities…')}${btn('period-limits', 'Change limits…')}${btn('period-present', 'Present to players…', {kind: p.status === 'setup' ? 'primary' : '', ic: 'fa-solid fa-bullhorn', tip: p.status === 'setup' ? '' : 'Opens the camp again for players who left it'})}${p.campOpen ? btn('camp-close', 'Close camp for everyone…', {kind: 'danger', ic: 'fa-solid fa-door-closed'}) : ''}${btn('period-close', 'End downtime…', {kind: 'danger', ic: 'fa-solid fa-flag-checkered'})}</div></div>
    ${partyTable(m)}`;
}
export const periodHtml = c => (c.model.period ? periodActive(c) : periodSetup(c));

// ---------- Requests (GM) ----------
function requestRow(r) {
  const detail = [r.spell ? `${r.spell}, level ${r.level}` : '', r.what, r.effort ? `${EFFORT_LABELS[r.effort]} effort` : '', standardDetail(r), stepDoneText(r), r.details].filter(Boolean).join(' · ');
  const actions = r.status === 'pending'
    ? btn('req-approve', 'Approve…', {kind: 'sm', data: {id: r.id}, aria: `Approve ${r.name} for ${r.actorName}`}) + btn('req-reject', 'Decline…', {kind: 'sm', data: {id: r.id}, aria: `Decline ${r.name} for ${r.actorName}`})
    : r.status === 'resolved' ? stepButtons(r) + btn('req-resolve', 'Edit result…', {kind: 'sm', data: {id: r.id}, aria: `Edit the result of ${r.name} for ${r.actorName}`})
    : checkButtons(r, {gm: true}) + stepButtons(r) + btn('req-resolve', 'Write result…', {kind: 'sm', data: {id: r.id}, aria: `Write the result of ${r.name} for ${r.actorName}`}) + btn('req-adjust', 'Adjust…', {kind: 'sm', data: {id: r.id}, aria: `Adjust ${r.name} for ${r.actorName}`});
  return `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(r.actorName)}: ${esc(r.name)} (${esc(r.range)})</span>
    <span class="ag-row__meta">${statusBadge(r)} ${esc(r.status !== 'pending' && (r.gold === null || r.gold === undefined) ? 'No gold cost' : goldText(r.gold, r.payLabel))}${detail ? ` · ${esc(detail)}` : ''}</span>${attachedHtml(r.outcome, r.cost)}</span><span class="ag-row__end">${actions}</span></li>`;
}
/** A released result with something not settled: what is outstanding, and Waive the cost… when its cost could not be taken. */
function unsettledRow(r) {
  return `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(r.actorName)}: ${esc(r.name)} (${esc(r.range)})</span>${attachedHtml(r.outcome, r.cost)}</span>
    <span class="ag-row__end">${r.cost?.due ? btn('cost-waive', 'Waive the cost…', {kind: 'sm', data: {id: r.id}, aria: `Waive the cost of ${r.name} for ${r.actorName}`}) : ''}</span></li>`;
}
/** The "not settled" block shared by the Requests tab and the camp drawer. mk: the button maker of the view. */
export function unsettledHtml(m, {mk = btn} = {}) {
  if (!m.outstanding) return '';
  return `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">Released, not settled</h3><span class="ag-badge ag-badge--warn">${m.outstanding}</span></div>
    <p class="ag-notice ag-notice--warn" role="status"><span>${m.outstanding} released ${m.outstanding === 1 ? 'result has' : 'results have'} items or gold that did not reach the character, or a cost that was not taken.</span></p>
    <ul class="ag-rows">${(m.unsettled ?? []).map(unsettledRow).join('')}</ul><div class="ag-card__actions">${mk('deliver', 'Settle outstanding…', {kind: 'sm'})}</div></div>`;
}
/** Only what needs the GM: waiting for approval, and approved but still waiting for a result. Finished requests are in the Log. */
export function requestsHtml(c) {
  const q = c.model.queue;
  const note = c.unreleased ? notice('info', `${c.unreleased} ${c.unreleased === 1 ? 'result is' : 'results are'} written but not released. Finished requests are in the Log.`) : '';
  const owed = unsettledHtml(c.model);
  if (!q.length && !c.model.toRelease.length) return note + owed + empty('Nothing needs you', c.model.period?.status === 'presented' ? 'Requests from your players appear here. Finished ones are in the Log.' : 'Present a downtime on the Period tab to receive requests.', 'fa-inbox');
  const groups = [['Waiting for approval', q.filter(r => r.status === 'pending')], ['Approved, waiting for a result', q.filter(r => r.status === 'approved')], ['Written, not released', c.model.toRelease]];
  return note + owed + groups.filter(([, l]) => l.length).map(([t, l]) => `<div class="ag-section"><div class="ag-section__head"><h3 class="ag-section__title">${esc(t)}</h3><span class="ag-badge">${l.length}</span></div><ul class="ag-rows">${l.map(requestRow).join('')}</ul></div>`).join('');
}

// ---------- GM Setup ----------
export const SETUP_TABS = [{id: 'periods', label: 'Periods'}, {id: 'scribing', label: 'Scribing'}, {id: 'camp', label: 'Camp'}, {id: 'access', label: 'Access'}];
export function setupHtml(c) {
  const d = c.setupDraft, u = d.unit || 'day';
  const panes = {
    periods: `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Periods</h3></div>
      <p class="ag-field__hint">Each ${esc(u)} is one slot a player fills with an activity. An Extended downtime has no fixed length: you enter it when you set one up.</p>
      <div class="ag-form-grid">${INTERVAL_TYPES.map(t => field(`${TYPE_LABELS[t]} period (${u}s)`, `<input type="number" min="1" step="1" data-bind="intervals:${t}" value="${esc(d.intervals[t])}">`)).join('')}
      ${field('Name of one slot', `<input type="text" maxlength="20" data-bind="unit" value="${esc(d.unit)}">`, 'For example day or week.')}
      ${field('Most activities each', `<input type="number" min="1" step="1" data-bind="maxActivities" value="${esc(d.maxActivities)}">`, 'Leave empty for no limit.')}</div>
      ${checkbox('carryOver', 'Keep unspent time for the next downtime', d.carryOver, 'The default for a new downtime. You can change it per downtime.')}
      ${checkbox('requireApproval', 'Require GM approval', d.requireApproval, 'On: every request waits for you. An activity can also ask for approval itself.')}</div>
      ${c.model.settings.fundAvailable ? `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Outcomes</h3></div>${checkbox('outcomes:payFund', 'Pay gold into the party fund', d.outcomes.payFund, `When a result carries gold you may choose the party fund instead of the character. The gold goes into the party purse of ${c.model.settings.fundName ?? 'Ashen Gate | Party Fund'}.`)}</div>` : ''}`,
    scribing: `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Scribing</h3></div>
      <p class="ag-field__hint">Copying a spell into a spellbook. The time and gold come from the spell's level. Default 50 gp and 1 day per spell level, editable.</p>
      <div class="ag-form-grid">${field(`${cap(u)}s per spell level`, `<input type="number" min="1" max="50" step="1" data-bind="scribing:slotsPerLevel" value="${esc(d.scribing.slotsPerLevel)}">`)}
      ${field('Gold per spell level', `<input type="number" min="0" step="1" data-bind="scribing:goldPerLevel" value="${esc(d.scribing.goldPerLevel)}">`)}</div></div>`,
    camp: `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Campsite</h3></div>
      <p class="ag-field__hint">The background of the Camp view: a 16:9 picture (1920x1080, WebP or JPG, under about 500 KB) or a short video (WebM, MP4, M4V or OGV), with calm edges and a calm strip along the top. A video plays muted and looped, and the poster picture (optional) shows while it loads, if it cannot play, and for players who prefer reduced motion.</p>
      ${field('Campsite picture or video', `<input type="text" maxlength="300" data-bind="camp:image" value="${esc(d.camp.image)}" placeholder="Choose a file">`)}
      <div class="ag-card__actions">${btn('choose-image', 'Choose picture or video…', {ic: 'fa-solid fa-image'})}</div>
      ${c.mediaNote ? notice(c.mediaNote.tone === 'warn' ? 'warn' : 'info', c.mediaNote.text, c.mediaNote.tone === 'warn' ? 'fa-triangle-exclamation' : 'fa-circle-info') : ''}
      ${field('Poster picture (optional)', `<input type="text" maxlength="300" data-bind="camp:poster" value="${esc(d.camp.poster)}" placeholder="Choose a file">`, 'Used with a video. A picture, not a video.')}
      <div class="ag-card__actions">${btn('choose-poster', 'Choose poster…', {ic: 'fa-solid fa-image'})}</div>
      <div class="ag-form-grid">${field('Campfire, left to right (%)', `<input type="number" min="0" max="100" step="1" data-bind="camp:focalX" value="${esc(d.camp.focalX)}">`, '50 is the middle.')}
      ${field('Campfire, top to bottom (%)', `<input type="number" min="0" max="100" step="1" data-bind="camp:focalY" value="${esc(d.camp.focalY)}">`, '50 is the middle.')}
      ${field('Panel look', `<select data-bind="camp:surface">${options([['frosted', 'Frosted glass'], ['fade', 'Fade']], d.camp.surface)}</select>`)}</div>
      ${checkbox('camp:autoOpen', 'Open the camp on every screen when I present', d.camp.autoOpen, 'Only when a campsite picture is chosen. You can change it each time you present. Present to players… again brings the camp back for players who left it.')}</div>`,
    access: `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Player access</h3></div>
      ${checkbox('playerAccess', 'Show Downtime to players', d.playerAccess, 'Off hides the launcher and the window from players. Nothing is deleted.')}</div>`,
  };
  const sub = c.subtab;
  return `${subTabs({group: 'agdt-setup', label: 'GM Setup sections', tabs: SETUP_TABS, selected: sub})}
    <div ${tabPanelAttrs('agdt-setup', sub)} class="agdt-panel ag-scroll" data-keep="setup-panel">${c.setupErrors.length ? notice('danger', c.setupErrors[0], 'fa-triangle-exclamation') : ''}${panes[sub] ?? panes.periods}</div>`;
}

// ---------- window ----------
/** Why Submit to GM is disabled: shown beside the button and as its tooltip. */
export const SUBMIT_WHY_EMPTY = 'Add an activity first.';
export const SUBMIT_WHY_LOCKED = 'The GM has locked your plan.';
export function footerHtml(c) {
  const status = `<span class="ag-footer__status" role="status">${c.dirty ? 'Unsaved changes' : ''}</span>`;
  // A disabled Submit says why, in words beside it and in its tooltip (a tooltip alone does not show on a phone).
  // The reason always shows; with unsaved changes it follows them (a locked plan with drafts is dirty too).
  const why = text => `<span class="ag-footer__status" role="status">${c.dirty ? `Unsaved changes. ${text}` : text}</span>`;
  if (c.tab === 'setup') return `<footer class="ag-footer">${btn('setup-cancel', 'Cancel')}${status}${btn('setup-save', 'Save Changes', {kind: 'primary'})}</footer>`;
  if (c.tab === 'downtime' && c.model.role === 'player' && c.model.period && c.model.characters.find(x => x.actorId === c.actorId)?.locked) return `<footer class="ag-footer"><span></span>${why(SUBMIT_WHY_LOCKED)}${btn('plan-submit', 'Submit to GM', {kind: 'primary', disabled: true, tip: SUBMIT_WHY_LOCKED})}</footer>`;
  if (c.tab === 'downtime' && c.model.role === 'player' && c.model.period) return `<footer class="ag-footer">${btn('plan-cancel', 'Cancel', {disabled: !c.drafts.length})}${c.drafts.length ? status : why(SUBMIT_WHY_EMPTY)}${btn('plan-submit', c.drafts.length ? `Submit to GM (${c.drafts.length})` : 'Submit to GM', {kind: 'primary', disabled: !c.drafts.length, tip: c.drafts.length ? '' : SUBMIT_WHY_EMPTY})}</footer>`;
  if (c.tab === 'period' && !c.model.period) return `<footer class="ag-footer">${btn('period-reset', 'Cancel')}${status}${btn('period-create', 'Set up downtime', {kind: 'primary', disabled: extendedBad(c.periodDraft)})}</footer>`;
  if (c.tab === 'requests') return `<footer class="ag-footer"><span></span>${status}${btn('release', c.unreleased ? `Release results (${c.unreleased})` : 'Release results', {kind: 'primary', disabled: !c.unreleased, ic: 'fa-solid fa-paper-plane'})}</footer>`;
  return '';
}

export function bodyHtml(c) {
  const t = c.tab;
  if (t === 'activities') return activitiesHtml(c);
  if (t === 'log') return logHtml(c);
  if (t === 'period' && c.model.role === 'gm') return periodHtml(c);
  if (t === 'requests' && c.model.role === 'gm') return requestsHtml(c);
  if (t === 'setup' && c.model.role === 'gm') return setupHtml(c);
  return (VIEWS.downtime)(c);
}

export function windowHtml(c) {
  const tabs = tabsFor(c.model.role);
  return `<div class="ag-window agdt-root">
    <header class="ag-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Downtime</h1></div>
      <div class="ag-header__meta"><span class="ag-version">v${esc(c.version)}</span>${btn('help', 'Help', {kind: 'ghost sm', ic: 'fa-solid fa-circle-question'})}</div></header>
    <nav class="ag-tabs agdt-tabs" role="tablist" aria-label="Downtime sections">${tabs.map(t => `<button type="button" role="tab" id="agdt-tab-${t.id}" data-tab="${t.id}" aria-controls="agdt-pane" aria-selected="${c.tab === t.id}" class="${c.tab === t.id ? 'active' : ''}${t.gm ? ' ag-tab--gm' : ''}">${icon(`fa-solid ${t.icon}`)}${esc(tabLabel(t, c.model))}</button>`).join('')}</nav>
    <div class="agdt-pane ag-scroll" id="agdt-pane" role="tabpanel" aria-labelledby="agdt-tab-${c.tab}" data-keep="pane">${bodyHtml(c)}</div>
    ${footerHtml(c)}</div>`;
}

/** F1: the one window a player sees at login listing the results released while they were away. Close (left) only. */
export function resultsWindowHtml(list) {
  const rows = list.map(r => `<li class="ag-row agdt-result"><span class="ag-row__main"><span class="ag-eyebrow">${esc(r.actorName)}</span><span class="ag-row__title">${esc(r.name)} (${esc(r.range)})</span><span class="agdt-text">${esc(r.result)}</span>${receivedHtml(r.outcome)}${costLine(r)}${r.reply ? `<span class="ag-field__hint">From the GM: ${esc(r.reply)}</span>` : ''}</span>
    <span class="ag-row__end">${r.announced ? '<span class="ag-badge ag-badge--ok">Announced</span>' : btn('announce', 'Announce to the table', {kind: 'sm', data: {id: r.id}, ic: 'fa-solid fa-bullhorn', aria: `Announce ${r.name} for ${r.actorName} to the table`})}</span></li>`).join('');
  return `<div class="ag-window agdt-popup agdt-results"><div class="ag-scroll agdt-pane" data-keep="results">
    <p class="ag-field__hint">${list.length === 1 ? 'The GM released this result while you were away.' : `The GM released these ${list.length} results while you were away.`} They stay on the Downtime tab and in the camp.</p>
    <ul class="ag-rows">${rows}</ul></div>
    <footer class="ag-footer">${btn('close', 'Close')}<span class="ag-footer__status" role="status"></span><span></span></footer></div>`;
}

/** The small window a player sees when the GM releases a result. */
export function popupHtml(r) {
  return `<div class="ag-window agdt-popup"><div class="ag-scroll agdt-pane" data-keep="popup">
    <p class="ag-eyebrow">${esc(r.actorName)}</p><h2 class="ag-section__title">${esc(r.name)}</h2><p class="ag-field__hint">${esc(r.range)}</p>
    <p class="agdt-text">${esc(r.text)}</p>
    ${receivedHtml(r.outcome)}
    ${r.reply ? `<p class="ag-field__hint">From the GM: ${esc(r.reply)}</p>` : ''}
    ${r.costText ? `<p class="ag-field__hint">${esc(r.costText)}.</p>` : r.costText === undefined && r.gold !== null && r.gold !== undefined ? `<p class="ag-field__hint">${esc(goldText(r.gold, r.pay))}</p>` : ''}
    <p class="ag-field__hint" data-announce-status role="status"></p></div>
    <footer class="ag-footer">${btn('close', 'Close')}<span class="ag-footer__status"></span>${btn('announce', 'Announce to the table', {ic: 'fa-solid fa-bullhorn'})}</footer></div>`;
}
export {PAY_SOURCES, PAY_LABELS};
