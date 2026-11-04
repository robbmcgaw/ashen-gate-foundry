/**
 * The Run screen: three layouts (Initiative ladder, Two armies, Table map) of ONE view-model (run-model.mjs). The layouts only decide
 * where facts go; the header, the Now acting / Last action strip, the creature facts and the log are the same in all three.
 * Pure: context in, string out. The app re-renders only the [data-live] regions while a fight runs (see app.mjs).
 */
import {esc} from './ag-dialogs.mjs';
import {runModel} from './run-model.mjs';
import {btn, crestHtml, iconHtml, logHtml, safeImageSrc} from './run-parts.mjs';

export const VIEW_LABELS = {ladder: 'Ladder', armies: 'Armies', table: 'Table'};
export const SPEED_LABELS = {'1x': '1x', '3x': '3x', '10x': '10x', instant: 'Instant'};
const TONE = {healthy: 'ok', bloodied: 'warn', critical: 'danger'};
const CHIP_TONE = {act: 'accent', down: 'danger', conc: 'accent', cond: 'warn'};

const segmented = (label, action, key, labels, value) =>
  `<div class="ag-segmented" role="radiogroup" aria-label="${esc(label)}">${Object.entries(labels).map(([k, l]) =>
    `<button type="button" role="radio" aria-checked="${value === k}" tabindex="${value === k ? 0 : -1}" data-action="${action}" data-${key}="${k}" class="${value === k ? 'active' : ''}">${esc(l)}</button>`).join('')}</div>`;

/** Round portrait from the actor or token image (safe paths only), or the initial. */
export function portraitHtml(k) {
  const src = safeImageSrc(k.img);
  return src ? `<img class="bsim-pic" src="${esc(src)}" alt="" loading="lazy">` : `<span class="bsim-pic bsim-pic--initial" aria-hidden="true">${esc(k.initial)}</span>`;
}
/** Conditions, concentration, downed and acting as text chips. */
export const chipsHtml = k => (k.chips.length ? `<span class="bsim-chips">${k.chips.map(c => `<span class="ag-badge ag-badge--${CHIP_TONE[c.kind] ?? 'accent'} bsim-tag bsim-tag--${c.kind}">${esc(c.text)}</span>`).join('')}</span>` : '');
const hpText = k => `${k.hp}/${k.maxHp}${k.tempHp ? ` +${k.tempHp} temp` : ''}`;
const sub = k => `AC ${esc(k.ac ?? '-')}${k.initiative !== null ? ` · Initiative ${esc(k.initiative)}` : ''}`;
/** The kit meter alone (the numbers are drawn beside it). */
export const meterHtml = (k, cls = '') => `<span class="ag-meter ag-meter--${TONE[k.band]} bsim-meter${cls ? ` ${cls}` : ''}"><span class="ag-meter__track" role="progressbar" aria-valuemin="0" aria-valuemax="${k.maxHp}" aria-valuenow="${k.hp}" aria-valuetext="${k.hp} of ${k.maxHp} hit points, ${esc(k.bandWord)}" aria-label="Hit points for ${esc(k.name)}" style="--ag-meter:${k.pct}%"><span class="ag-meter__fill"></span></span></span>`;
const teamMeter = g => `<span class="ag-meter ag-meter--${TONE[g.pct <= 25 ? 'critical' : g.pct <= 50 ? 'bloodied' : 'healthy']} bsim-meter bsim-meter--slim"><span class="ag-meter__track" role="progressbar" aria-valuemin="0" aria-valuemax="${g.maxHp}" aria-valuenow="${g.hp}" aria-valuetext="${g.hp} of ${g.maxHp} team hit points" aria-label="Team hit points, ${esc(g.name)}" style="--ag-meter:${g.pct}%"><span class="ag-meter__fill"></span></span></span>`;

// ---------- common parts ----------
export function headHtml(m) {
  const turn = m.turn ? `Turn: <strong>${esc(m.turn.name)}</strong> <span class="bsim-turn__side">${esc(m.turn.sideName)}</span>` : m.finished ? 'The fight is over' : m.live ? 'Between turns' : 'No one is acting';
  return `<h3 class="bsim-roundline">${m.round ? `Round ${m.round}` : 'Round -'}<small> of ${m.cap}</small></h3>
    <p class="bsim-turnline" aria-label="Whose turn it is">${turn}</p>
    <p class="bsim-status" role="status" aria-live="polite"><span class="ag-badge${m.live ? ' ag-badge--accent' : ''}" data-status>${esc(m.statusWord)}</span></p>`;
}

export function controlsHtml(m) {
  const paused = m.paused;
  return `<div class="bsim-ctl">${segmented('View', 'view', 'view', VIEW_LABELS, m.view)}${segmented('Speed', 'speed', 'speed', SPEED_LABELS, m.speed)}
    <span class="bsim-ctl__run">${btn(paused ? 'resume' : 'pause', paused ? 'Resume' : 'Pause', {ic: paused ? 'fa-solid fa-play' : 'fa-solid fa-pause', disabled: !m.live})}${btn('step', 'Step', {ic: 'fa-solid fa-forward-step', disabled: !m.live, tip: 'Run one action, then pause'})}${btn('stop', 'Stop', {kind: 'danger', ic: 'fa-solid fa-stop', disabled: !m.live})}</span></div>`;
}

export function nowHtml(m) {
  const cap = m.view === 'table' ? "The sim's advice" : m.turn ? 'Now acting' : m.finished ? 'Fight over' : 'Now acting';
  const who = m.turn ? `<strong>${esc(m.turn.name)}</strong> <span class="bsim-now__side">${esc(m.turn.sideName)}</span>` : `<span class="bsim-now__side">${m.finished ? 'The fight has ended.' : m.live ? 'Waiting for the next turn.' : 'Nobody is acting yet.'}</span>`;
  const plan = m.turn ? `<p class="bsim-now__plan"><span class="bsim-now__k">Plan</span> ${esc(m.plan || 'Choosing an action.')}</p>` : '';
  return `<section class="bsim-now bsim-now--${m.view}" aria-label="${esc(cap)} and last action"><p class="bsim-now__cap">${esc(cap)}</p><p class="bsim-now__who">${who}</p>${plan}
    <p class="bsim-now__last"><span class="bsim-now__k">Last action</span> ${m.last ? esc(m.last.text) : 'None yet.'}</p></section>`;
}

const objectivesHtml = m => (m.objectives.length ? `<ul class="bsim-objrow" aria-label="Objectives">${m.objectives.map(o =>
  `<li class="bsim-obj bsim-side--${esc(o.key)}"><span class="bsim-obj__g">${crestHtml(o.key)}</span><span class="bsim-obj__t"><b>${esc(o.name)}</b><span>${esc(o.label)}${o.text ? `. ${esc(o.text)}` : ''}</span></span><span class="bsim-obj__state is-${o.state}">${iconHtml(o.state)}${esc(o.word)}</span></li>`).join('')}</ul>` : '');

// ---------- the three layouts ----------
function ladderHtml(m) {
  const rung = k => {
    const cls = `bsim-rung bsim-side--${esc(k.side)}${k.active ? ' is-acting' : ''}${k.played && !k.active ? ' is-played' : ''}${k.out ? ' is-out' : ''}`;
    const mark = `<span class="bsim-mk" data-crest="${esc(k.crest)}" aria-hidden="true">${esc(k.initial)}</span>`;
    if (k.active) return `<li class="${cls}" aria-current="step">${mark}<article class="bsim-acard"><header class="bsim-acard__head">${portraitHtml(k)}<span class="bsim-acard__name"><strong>${esc(k.name)}</strong><span class="bsim-sub">${esc(k.sideName)} · ${sub(k)}</span></span>${chipsHtml(k)}</header>
      <div class="bsim-acard__hp">${meterHtml(k, 'bsim-meter--big')}<span class="bsim-hpnum">${hpText(k)} <span class="bsim-sub">${esc(k.bandWord)}</span></span></div>${k.death ? `<p class="bsim-sub">${esc(k.death)}</p>` : ''}</article></li>`;
    return `<li class="${cls}">${mark}<div class="bsim-rung__row"><span class="bsim-rung__name">${esc(k.name)}</span><span class="bsim-hpnum">${hpText(k)}</span>
      <span class="bsim-sub">${esc(k.sideName)} · ${esc(k.turnWord)} · ${sub(k)}</span>${chipsHtml(k)}${meterHtml(k, 'bsim-meter--slim')}${k.death ? `<span class="bsim-sub">${esc(k.death)}</span>` : ''}</div></li>`;
  };
  const recent = m.recent.length ? `<ul class="bsim-recent">${m.recent.map(r => `<li class="bsim-recent__${esc(r.tone)}">${esc(r.text)}</li>`).join('')}</ul>` : '<p class="bsim-sub">Nothing has happened yet.</p>';
  const teams = m.sides.map(g => `<li class="bsim-side--${esc(g.key)}${g.out ? ' is-out' : ''}">${crestHtml(g.key)}<b>${esc(g.name)}</b><span class="bsim-sub">${g.standing} of ${g.total} standing · Team HP ${g.hp}/${g.maxHp}</span></li>`).join('');
  return `<div class="bsim-ladder"><ol class="bsim-spine bsim-scroll" data-keep="ladder" aria-label="Turn order, highest initiative first">${m.ladder.map(rung).join('')}</ol>
    <aside class="bsim-ladder__side"><section class="bsim-box" aria-label="Recent actions"><h4>Recent actions</h4>${recent}</section><section class="bsim-box" aria-label="Sides"><h4>Sides</h4><ul class="bsim-teams">${teams}</ul></section></aside></div>`;
}

function armiesHtml(m) {
  const row = k => `<li class="bsim-troop${k.active ? ' is-acting' : ''}${k.played && !k.active ? ' is-played' : ''}${k.out ? ' is-out' : ''}">
    <span class="bsim-troop__name">${esc(k.name)}</span><span class="bsim-hpnum">${hpText(k)}</span>${meterHtml(k, 'bsim-meter--slim')}
    <span class="bsim-sub">${esc(k.turnWord)} · ${sub(k)}</span>${chipsHtml(k)}${k.death ? `<span class="bsim-sub">${esc(k.death)}</span>` : ''}</li>`;
  return `<div class="bsim-armies">${m.sides.map(g => `<section class="bsim-army bsim-side--${esc(g.key)}${g.out ? ' is-out' : ''}" aria-label="${esc(g.name)}">
    <header class="bsim-army__head">${crestHtml(g.key)}<h4>${esc(g.name)}</h4><p class="bsim-sub">${g.standing} of ${g.total} standing · ${g.dealt} damage dealt</p>${teamMeter(g)}<p class="bsim-sub">Team HP ${g.hp}/${g.maxHp}</p></header>
    <ul class="bsim-troops bsim-scroll" data-keep="army-${esc(g.key)}">${g.cards.map(row).join('')}</ul></section>`).join('')}</div>`;
}

function tableHtml(m) {
  const tok = k => {
    const caption = k.chips.length ? k.chips.map(c => c.text).join(', ') : k.turnWord;
    return `<li class="bsim-tok bsim-side--${esc(k.side)}${k.active ? ' is-acting' : ''}${k.played && !k.active ? ' is-played' : ''}${k.out ? ' is-out' : ''}">
      <span class="bsim-ring bsim-ring--${TONE[k.band]}" role="img" aria-label="${esc(k.name)}: ${k.hp} of ${k.maxHp} hit points, ${esc(k.bandWord)}" style="--p:${k.pct}"><span class="bsim-face">${portraitHtml(k)}</span>${k.initiative !== null ? `<span class="bsim-ini">Init ${esc(k.initiative)}</span>` : ''}</span>
      <span class="bsim-tok__name">${esc(k.name)}</span><span class="bsim-hpnum">${hpText(k)} · AC ${esc(k.ac ?? '-')}</span><span class="bsim-tok__cap">${esc(caption)}</span>${k.death ? `<span class="bsim-sub">${esc(k.death)}</span>` : ''}</li>`;
  };
  return `<div class="bsim-tablemap">${m.sides.map(g => `<section class="bsim-trow bsim-side--${esc(g.key)}${g.out ? ' is-out' : ''}" aria-label="${esc(g.name)}"><header class="bsim-rowlab">${crestHtml(g.key)}<h4>${esc(g.name)}</h4><span class="bsim-sub">${g.standing} of ${g.total} standing · Team HP ${g.hp}/${g.maxHp}</span></header>
    <ul class="bsim-toks bsim-scroll" data-keep="toks-${esc(g.key)}">${g.cards.map(tok).join('')}</ul></section>`).join('')}</div>`;
}

const LAYOUTS = {ladder: ladderHtml, armies: armiesHtml, table: tableHtml};

/** Everything under the header that changes while a fight runs: the strip, objectives and the chosen layout. */
export function bodyHtml(m, c = {}) {
  if (m.empty) return `<div class="ag-empty"><p class="ag-empty__title">${c.run?.events?.length ? 'No combatants to show' : 'Nothing has run yet'}</p><p class="ag-empty__text">Choose Run simulation. Each move, attack and spell appears here as it happens, and the tokens act on the scene.</p></div>`;
  return `${nowHtml(m)}${objectivesHtml(m)}${(LAYOUTS[m.view] ?? ladderHtml)(m)}`;
}

export function logSectionHtml(m, events) {
  const open = m.log.open;
  return `<section class="bsim-logbox" aria-label="Running log"><div class="bsim-logbox__head"><h3 class="bsim-logbox__title">Log</h3><span class="ag-field__hint">Latest first</span>
    <button type="button" class="ag-btn ag-btn--sm bsim-logbox__toggle" data-action="toggle-log" aria-expanded="${open}" aria-controls="bsim-logbody">${open ? 'Hide log' : 'Show log'}</button></div>
    <div id="bsim-logbody" class="bsim-logbody"${open ? '' : ' hidden'}><ol class="bsim-log" role="log" aria-label="Running report, latest first" tabindex="0" data-keep="log">${logHtml(events, {newestFirst: true})}</ol></div></section>`;
}

/** The Run tab. c.view, c.logOpen and c.speed come from this user's saved choices. */
export function runHtml(c) {
  const m = runModel(c);
  const note = !m.live ? `<p class="ag-field__hint">Other installed modules may react to the sim's combat, for example movement restrictions or targeting helpers. Results lists any writes to real actors that Battle Sim blocked or allowed.</p>` : '';
  return `<div class="bsim-runroot" data-bsim-view="${esc(m.view)}">
    <section class="bsim-runtop" aria-label="Run status and controls"><div class="bsim-runtop__id" data-live="head">${headHtml(m)}</div><div class="bsim-runtop__ctl">${controlsHtml(m)}</div></section>
    <div class="bsim-live" data-live="body">${bodyHtml(m, c)}</div>
    ${logSectionHtml(m, c.run?.events ?? [])}${note}</div>`;
}

