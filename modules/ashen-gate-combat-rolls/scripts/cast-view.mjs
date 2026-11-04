/* ---- 0.43.0 The Cast step: the markup of step 1 (pure strings; no Foundry globals). Kit classes only; every changing region is a polite live region. ---- */
import {escapeHTML as E} from './constants.mjs';

const select = (name, label, options, value) => `<label class="ag-field">${E(label)}<select name="${E(name)}" data-agp-cast="${E(name)}">${options.map(o =>
  `<option value="${E(o.value)}"${o.disabled ? ' disabled' : ''}${String(o.value) === String(value) ? ' selected' : ''}>${E(o.label)}</option>`).join('')}</select></label>`;
const check = (name, label, checked, hint = '', warn = false) => `<div class="agp-toggle"><label class="ag-field ag-field--inline"><input type="checkbox" name="${E(name)}" data-agp-cast="${E(name)}"${checked ? ' checked' : ''}> ${E(label)}</label>`
  + `${hint ? `<p class="ag-field__hint${warn ? ' is-error' : ''}">${warn ? '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Not enough: ' : ''}${E(hint)}</p>` : warn ? '<p class="ag-field__hint is-error"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Not enough to pay this.</p>' : ''}</div>`;
const notice = n => `<p class="agp-notice agp-notice--${E(n.tone)}"><i class="fa-solid ${E(n.icon)}" aria-hidden="true"></i> <strong>${E(n.title)}.</strong> ${E(n.text)}</p>`;

export function slotsHTML(m) {
  const s = m.slots; if (!s) return '';
  const body = s.options.length
    ? `${select(s.name, s.label, s.options, s.value)}<p class="ag-field__hint" data-agp-slots>Slots remaining: ${E(s.remaining)}</p>`
    : '';
  return `<section class="agp-cast-sec" aria-label="${E(s.label)}">${body}${s.noneLeft ? `<p class="ag-field__hint is-error" role="alert"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> ${E(s.noneText)}</p>` : ''}</section>`;
}
export function scalingHTML(m) {
  const s = m.scaling; if (!s) return '';
  return `<section class="agp-cast-sec"><label class="ag-field">${E(s.label)}<input type="number" name="${E(s.name)}" data-agp-cast="${E(s.name)}" min="1"${s.showRange ? ` max="${E(s.max)}"` : ''} step="1" value="${E(s.value)}" inputmode="numeric"></label>${s.showRange ? `<p class="ag-field__hint">1 to ${E(s.max)}</p>` : ''}</section>`;
}
export function upcastHTML(m) {
  const u = m.upcast; if (!u) return '';
  const rows = u.rows.map(r => `<li><strong>${E(r.label)}:</strong> ${E(r.from)} <span aria-hidden="true">→</span><span class="ag-sr-only"> becomes </span> ${E(r.to)}</li>`).join('');
  const text = u.undetermined ? 'The changes at this level could not be listed here. dnd5e still applies them.'
    : u.rows.length ? '' : 'No change to damage, healing, range, targets or duration was found at this level.';
  return `<section class="agp-upcast agp-cast-sec" aria-label="What changes at this level" role="status" aria-live="polite"><h3>At ${E(m.slots ? (m.slots.options.find(o => o.selected)?.levelLabel ?? 'this level') : 'this scaling')}</h3>${rows ? `<ul class="agp-lines">${rows}</ul>` : ''}${text ? `<p class="ag-field__hint">${E(text)}</p>` : ''}</section>`;
}
export function concentrationHTML(m) {
  const c = m.concentration; if (!c) return '';
  const end = c.begin && c.endOptions.length ? select('concentration.end', c.endLabel, c.endOptions, c.end) : '';
  return `<section class="agp-conc agp-cast-sec" aria-label="Concentration">${check('concentration.begin', c.beginLabel, c.begin)}${end}<div role="status" aria-live="polite">${notice(c.notice)}${c.notes.filter(Boolean).map(n => `<p class="ag-field__hint">${E(n)}</p>`).join('')}</div></section>`;
}
export function costsHTML(m) {
  const rows = m.consumption.rows; if (!rows.length) return '';
  return `<section class="agp-cast-sec" aria-label="Costs"><h3>Costs</h3>${rows.map(r => check(r.name, r.label, r.value, r.hint, r.warn)).join('')}`
    + `${m.consumption.notes.map(n => `<p class="ag-field__hint${n.type === 'warn' ? ' is-error' : ''}" role="status">${n.type === 'warn' ? '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> ' : ''}${E(n.text)}</p>`).join('')}</section>`;
}
export function creationHTML(m) {
  const c = m.creation; if (!c) return '';
  return `<section class="agp-cast-sec" aria-label="Template">${check(c.name, c.label, c.value, c.shape ? `Template: ${c.shape}` : '')}</section>`;
}
/** Step 1: choose the level, see what changes, see what it costs and what it ends, then Cast. `error` is a plain sentence shown above the form. */
export function castBodyHTML(m, error = '') {
  if (!m) return '<p>Nothing to choose.</p>';
  return `<form class="agp-form agp-cast" id="agp-form" data-agp-form autocomplete="off">${error ? `<p class="ag-field__hint is-error" role="alert">${E(error)}</p>` : ''}${slotsHTML(m)}${scalingHTML(m)}${upcastHTML(m)}${concentrationHTML(m)}${costsHTML(m)}${creationHTML(m)}</form>`;
}
