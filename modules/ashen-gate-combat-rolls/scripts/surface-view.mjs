/* ---- 0.2.0 The one-surface panel: markup. ----
   Pure functions from a plain model to HTML (kit classes, no Foundry globals). The model holds only what this viewer may see: targets arrive as
   buildTargetView results, so nothing here decides what is hidden. Everything clickable is a real button. */
import {escapeHTML as E} from './constants.mjs';
import {tip} from './ui-parts.mjs';

const icon = (name, extra = '') => `<i class="fa-solid ${E(name)}"${extra} aria-hidden="true"></i>`;
const GM_FLAG = '<span class="ag-gm-flag">GM</span>';
const chip = (text, tone = '', extra = '') => `<span class="ag-chip${tone ? ` ag-chip--${E(tone)}` : ''}"${extra}>${E(text)}</span>`;

export function headerHTML(h) {
  const art = h.img ? `<img class="agp-icon" src="${E(h.img)}" alt="" width="40" height="40" data-agp-icon>` : '<span class="agp-icon agp-icon--fallback" aria-hidden="true"><i class="fa-solid fa-hand-fist"></i></span>';
  return `<header class="agp-hd">${art}<div class="agp-hd-t"><h2 class="agp-title">${E(h.title)}</h2>${h.line ? `<p class="agp-sub">${E(h.line)}</p>` : ''}</div>`
    + `<div class="agp-hd-end">${h.gm ? `<span class="ag-gm-flag" ${tip('You are seeing GM detail')}>GM</span>` : ''}`
    + `<button type="button" class="ag-btn ag-btn--ghost ag-btn--icon" data-action="agp-history" aria-label="History" aria-expanded="${h.historyOpen === true}" ${tip('History')}>${icon('fa-clock-rotate-left')}</button></div></header>`;
}

export function tilesHTML(tiles) {
  if (!tiles?.length) return '';
  return `<div class="agp-tiles" style="--agp-tile-count:${tiles.length}">${tiles.map(t => `<div class="agp-tile${t.hidden ? ' is-hidden' : ''}"><small>${E(t.label)}</small><b>${E(t.value)}</b><small>${E(t.sub ?? '')}</small></div>`).join('')}</div>`;
}

/** The quiet dot-separated facts line (the Action marker shows once, here) and the chips under it (mastery, roll mode and its reasons, state). */
export function contextHTML(c) {
  const facts = (c.facts ?? []).map(f => (f.dot ? `<span>${`<span class="agp-dot${f.dot === 'used' ? ' is-used' : ''}" aria-hidden="true"></span>`}${E(f.text)}${f.dot === 'used' ? ' <span class="ag-sr-only">(used)</span>' : ' <span class="ag-sr-only">(available)</span>'}</span>` : `<span>${E(f.text)}</span>`));
  const line = facts.length ? `<p class="agp-facts">${facts.join('<i aria-hidden="true"> · </i>')}</p>` : '';
  const chips = (c.chips ?? []).map(x => (x.badge ? `<span class="ag-badge${x.tone ? ` ag-badge--${E(x.tone)}` : ''}">${E(x.text)}</span>` : chip(x.text, x.tone)) + (x.gm ? GM_FLAG : '')).join('');
  return line || chips ? `<div class="agp-ctx">${line}${chips ? `<div class="agp-chips">${chips}</div>` : ''}</div>` : '';
}

export function resultHTML(r) {
  if (!r) return '';
  const dice = (r.dice ?? []).map(d => (d.kept ? `<span class="agp-die is-kept${d.nat ? ' is-nat' : ''}">${E(d.value)}</span>` : `<span class="agp-die is-dropped"><s>${E(d.value)}</s><span class="ag-sr-only"> (not kept)</span></span>`)).join('');
  return `<section class="agp-sec agp-result" aria-label="Attack result"><div class="agp-dice">${dice}${r.math ? `<span class="agp-math">${E(r.math)}</span>` : ''}<span class="agp-big">${E(r.total)}</span></div>`
    + `<p class="agp-banner agp-banner--${E(r.cls)}" role="status" aria-live="polite">${icon(r.icon)} ${E(r.text)}</p>`
    + ((r.notes ?? []).length ? `<ul class="agp-notes">${r.notes.map(n => `<li>${E(n)}</li>`).join('')}</ul>` : '')
    + `${r.extraHtml ?? ''}</section>`;
}

function hpHTML(v, after) {
  if (v.hp && v.hp.max) {
    const now = v.hp.value ?? 0, shown = after ?? now, ratio = v.hp.max ? shown / v.hp.max : 0, tone = ratio <= 0.25 ? 'danger' : ratio <= 0.5 ? 'warn' : 'ok';
    const ghost = after !== null && after !== undefined && now > after ? ((now - after) / v.hp.max) * 100 : 0;
    return `<div class="ag-meter ag-meter--${tone} agp-meter"><span class="ag-meter__track" role="img" aria-label="Hit points ${E(shown)} of ${E(v.hp.max)}"><span class="ag-meter__fill" style="width:${Math.max(0, ratio * 100)}%"></span>${ghost ? `<span class="ag-meter__fill ag-meter__ghost" style="width:${ghost}%"></span>` : ''}</span><span class="ag-meter__value">${after !== null && after !== undefined && after !== now ? `${E(now)} to ${E(after)}` : E(now)} / ${E(v.hp.max)}</span></div>`;
  }
  return v.health ? `<div class="agp-meter">${chip(v.health)}</div>` : '';
}
function defensesChips(d) {
  if (!d) return '';
  const row = (arr, tone, lead) => arr.map(x => chip(`${lead} ${x}`, tone)).join('');
  return row(d.resist, 'warn', 'Resists') + row(d.immune, 'danger', 'Immune to') + row(d.vulnerable, 'ok', 'Vulnerable to') + row(d.conditionImmune, 'accent', 'Condition immune:');
}
/** The GM-only block of a target card. Rendered only when the view carries it, which buildTargetView does for a GM viewer alone. */
export function gmDetailHTML(g) {
  if (!g) return '';
  const defs = defensesChips(g.defenses);
  const saves = Object.entries(g.saves ?? {}).map(([k, v]) => chip(`Save ${k} ${v}`)).join('');
  const bits = [saves, g.legendaryActions ? chip(`Legendary actions ${g.legendaryActions}`) : '', g.legendaryResistances ? chip(`Legendary resistance ${g.legendaryResistances}`) : '',
    g.concentration ? chip(g.concentration, 'accent') : '', g.afterDefenses && g.afterDefenses.total !== null ? chip(`After defenses ${g.afterDefenses.total}`) : ''].join('');
  return `<div class="agp-gm" aria-label="GM detail"><div class="agp-gmrow">${GM_FLAG}<span class="agp-lbl">Defenses</span>${defs || '<span class="agp-hint">None listed</span>'}</div>${bits ? `<div class="agp-gmrow">${bits}</div>` : ''}</div>`;
}

export function targetsHTML(list, heading) {
  if (!list?.length) return `<section class="agp-sec" aria-label="${E(heading)}"><div class="agp-sechd"><span class="agp-lbl">${E(heading)}</span></div><p class="agp-hint">No target is selected.</p></section>`;
  const cards = list.map(t => {
    const v = t.view, o = t.outcome;
    const acChip = v.ac !== null ? `<span class="agp-ac">${icon('fa-shield-halved')} AC ${E(v.ac)}</span>` : (t.showAcSlot ? `<span class="agp-ac is-hidden" ${tip('The GM keeps target AC hidden')}>${icon('fa-shield-halved')} AC -</span>` : '');
    const badge = o ? `<span class="ag-badge${o.tone ? ` ag-badge--${E(o.tone)}` : ''}">${E(o.text)}</span>` : '';
    const detail = t.open ? `<div class="agp-tdetail"><div class="agp-chips">${v.range ? chip(`${v.range} away`) : ''}${chip(v.cover || 'No cover')}${v.conditions.map(c => chip(c.label, c.tone)).join('')}${v.conditionsHidden ? '<span class="agp-hint">Conditions hidden by the GM</span>' : (!v.conditions.length ? '<span class="agp-hint">No conditions</span>' : '')}</div>${gmDetailHTML(v.gm)}</div>` : '';
    const dmg = t.damageNote ? `<p class="agp-hint">${E(t.damageNote)}</p>` : '';
    return `<div class="agp-tgt${o ? ' is-out' : ''}"><button type="button" class="agp-card-hd" data-action="agp-target" data-agp-target="${E(t.id)}" aria-expanded="${t.open === true}"><span class="agp-tn">${E(v.name || 'Target')}${v.sub ? `<small>${E(v.sub)}</small>` : ''}</span><span class="agp-chips">${acChip}${badge}</span>${icon('fa-chevron-down', ' data-agp-caret')}</button>`
      + `<div class="agp-tbody">${hpHTML(v, t.hpAfter ?? null)}${dmg}${v.conditions.length && !t.open ? `<div class="agp-chips">${v.conditions.map(c => chip(c.label, c.tone)).join('')}</div>` : ''}</div>${detail}</div>`;
  }).join('');
  return `<section class="agp-sec" aria-label="${E(heading)}"><div class="agp-sechd"><span class="agp-lbl">${E(heading)}</span><span class="agp-hint">Select a target for detail</span></div>${cards}</section>`;
}

/** Damage rows. Each row is {type, formula, right (HTML), note, typeSelect (HTML), situational (HTML), shield}. */
export function damageHTML(d) {
  if (!d) return '';
  const rows = d.rows.map(r => `<div class="agp-dr${r.shield ? ' is-res' : ''}"><span class="t">${E(r.type)}</span><span class="f">${E(r.formula)}${r.rolled ? ` = ${E(r.rolled)}` : ''}</span><span class="r">${r.right ?? ''}</span>${r.typeSelect ?? ''}${r.note ? `<span class="n">${E(r.note)}</span>` : ''}</div>`).join('');
  return `<section class="agp-sec" aria-label="${E(d.title)}"><div class="agp-sechd"><span class="agp-lbl">${E(d.title)}</span><span class="agp-hint">${E(d.hint)}</span></div>${rows || '<p class="agp-hint">No damage formula.</p>'}</section>`;
}

export function foldHTML({open, label, body}) {
  return `<div class="agp-fold"><button type="button" data-action="agp-fold" aria-expanded="${open === true}"><span>${E(label)}</span>${icon('fa-chevron-down')}</button>${open ? `<div class="agp-fold-in">${body}</div>` : ''}</div>`;
}

/**
 * 0.9.0: the "Use a maneuver?" prompt of a Fighter after a hit, drawn as a question card the player answers (never a modal, nothing blocks).
 * m = {offer (maneuver-core), state: 'open' | 'busy' | 'used', name, error, dice (text), fresh (first draw: a one-time highlight)}.
 * The answers are one row: the On hit maneuvers (verb first, tagged with their 2024 timing), then "No maneuver"; every other timing is under an "Also available" row; with no Superiority Dice left the maneuver buttons are
 * disabled and the reason is text. The group is named by its heading.
 */
const andList = l => (l.length < 3 ? l.join(' and ') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
export function maneuverHTML(m) {
  if (!m?.offer) return '';
  const o = m.offer;
  if (m.state === 'used') return `<section class="agp-sec agp-mv agp-mv--done" aria-label="Maneuver"><p class="agp-hint" role="status" aria-live="polite">${icon('fa-check')} Used ${E(m.name)}. It is posted to chat.</p></section>`;
  const busy = m.state === 'busy', off = o.disabled || busy;
  const btn = x => `<button type="button" class="ag-btn agp-mv-btn" data-action="agp-mv-use" data-agp-mv="${E(x.id)}"${off ? ' disabled' : ''}>Use ${E(x.name)} <span class="agp-mv-tag">${E(x.cost ? `${x.tag} · ${x.cost}` : x.tag)}</span></button>`;
  const hit = o.options.filter(x => x.group === 'hit'), also = o.options.filter(x => x.group !== 'hit');
  const alsoHtml = also.length ? `<div class="agp-mv-also" role="group" aria-labelledby="agp-mv-also"><p class="agp-mv-alsol" id="agp-mv-also">Also available</p><div class="agp-mv-answers">${also.map(btn).join('')}</div></div>` : '';
  const notes = [busy ? `Using ${m.name}…` : '', o.disabled ? o.reason : '', m.error ?? '', o.reactions.length ? `${andList(o.reactions)} ${o.reactions.length === 1 ? 'is a Reaction' : 'are Reactions'}, used on the enemy's turn.` : ''].filter(Boolean);
  return `<section class="agp-sec agp-mv${m.fresh ? ' is-new' : ''}" role="group" aria-labelledby="agp-mv-q">`
    + `<div class="agp-mv-head"><span class="ag-icon-chip" aria-hidden="true">${icon('fa-circle-question')}</span>`
    + `<div class="agp-mv-text"><h3 class="agp-mv-q" id="agp-mv-q">Use a maneuver?</h3><p class="agp-mv-sub">Spend a Superiority Die on this hit, or skip.</p></div>`
    + `${m.dice ? `<span class="agp-mv-dice">${E(m.dice)}</span>` : ''}</div>`
    + `<div class="agp-mv-answers">${hit.map(btn).join('')}<button type="button" class="ag-btn agp-mv-skip" data-action="agp-mv-skip"${busy ? ' disabled' : ''}>No maneuver</button></div>`
    + alsoHtml
    + (notes.length ? `<p class="agp-hint" role="status" aria-live="polite">${notes.map(E).join(' ')}</p>` : '')
    + `<label class="ag-field ag-field--inline agp-dontask"><input type="checkbox" data-action="agp-mv-dontask"${busy ? ' disabled' : ''}> Don't ask again (until Foundry reloads)</label></section>`;
}

/** The one Lucky / Inspiration bar. */
export function rerollBarHTML(b, dontAsk) {
  if (!b) return '';
  const seg = b.sources.length > 1 ? `<span class="ag-segmented" role="radiogroup" aria-label="Reroll with">${b.sources.map(s => `<button type="button" role="radio" data-action="agp-reroll-source" data-agp-source="${E(s.id)}" aria-checked="${s.selected}">${E(s.label)}${s.left !== null ? ` · ${E(s.left)} left` : ''}</button>`).join('')}</span>` : `<span class="agp-hint">${E(b.sources[0].label)}${b.sources[0].left !== null ? ` · ${E(b.sources[0].left)} left` : ''}</span>`;
  return `<div class="agp-ask" role="group" aria-label="Reroll"><span class="agp-ask-t"><strong>Reroll this attack?</strong><br><span class="agp-hint" role="status" aria-live="polite">${E(b.hint)}</span></span>${seg}`
    + `<button type="button" class="ag-btn ag-btn--primary ag-btn--sm" data-action="agp-reroll-yes">${E(b.confirm)}</button><button type="button" class="ag-btn ag-btn--sm" data-action="agp-reroll-no">Keep roll</button>`
    + `<label class="ag-field ag-field--inline agp-dontask"><input type="checkbox" data-action="agp-reroll-dontask"${dontAsk ? ' checked' : ''}> Don't ask again (until Foundry reloads)</label></div>`;
}

/** The footer: Cancel / Reroll… / Keep open on the left, the status line, the split primary button on the right. */
export function footerHTML(f, status) {
  const left = f.left ? `<button type="button" class="ag-btn ${f.left.action === 'agp-reroll-open' ? '' : 'ag-btn--ghost'}" data-action="${E(f.left.action)}">${E(f.left.label)}</button>` : '<span></span>';
  const p = f.primary;
  const menu = f.menu?.length ? `<button type="button" class="ag-btn ag-btn--primary agp-caret" data-action="agp-menu" aria-haspopup="menu" aria-expanded="${f.menuOpen === true}" aria-label="More ways to roll">${icon('fa-chevron-down')}</button>`
    + (f.menuOpen ? `<div class="agp-menu" role="menu">${f.menu.map(m => `<button type="button" role="menuitem" data-action="${E(m.action)}">${E(m.label)}</button>`).join('')}</div>` : '') : '';
  return `<footer class="agp-ft">${left}<span class="agp-ft-s" role="status" aria-live="polite" data-agp-status${status ? ` ${tip(status)}` : ''}>${E(status ?? '')}</span><span class="agp-split"><button type="button" class="ag-btn ag-btn--primary" data-action="${E(p.action)}" data-agp-primary${p.disabled ? ' disabled' : ''}>${E(p.label)}</button>${menu}</span></footer>`;
}

export function historyPopHTML(listHtml, openFull) {
  return `<div class="agp-pop" role="dialog" aria-label="History"><div class="agp-sechd"><span class="agp-lbl">Last actions</span></div>${listHtml}<div class="agp-pop-ft"><button type="button" class="ag-btn ag-btn--sm" data-action="agp-history-full">${E(openFull)}</button><button type="button" class="ag-btn ag-btn--sm ag-btn--ghost" data-action="agp-history">Close history</button></div></div>`;
}

/** Everything in one frame. `body` is the already-built section list. */
export function surfaceHTML({step, head, body, footer, status, pop}) {
  return `<div class="agp agp--surface" data-step="${E(step)}">${headerHTML(head)}<div class="agp-scroll">${body}</div>${footerHTML(footer, status)}${pop ?? ''}</div>`;
}
