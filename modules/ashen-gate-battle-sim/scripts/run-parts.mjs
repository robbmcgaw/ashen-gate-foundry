/** Small HTML pieces shared by the Setup, Run and Results screens. Pure: values in, strings out. */
import {esc} from './ag-dialogs.mjs';
import {describe} from './log.mjs';
import {hpBand} from './run-model.mjs';

export const icon = c => (c ? `<i class="${esc(c)}" aria-hidden="true"></i> ` : '');
/** Battle Ledger decoration. These render in every look but only the Battle Ledger stylesheet shows them (battle-sim.css hides them). */
export const CRESTS = {a: 'shield', b: 'sword', c: 'crown', d: 'flame'};
export const crestHtml = key => `<span class="bsim-crest" data-crest="${CRESTS[key] ?? 'shield'}" aria-hidden="true"></span>`;
export const iconHtml = name => `<span class="bsim-ic" data-ic="${esc(name)}" aria-hidden="true"></span>`;

export const btn = (action, label, {kind = '', ic = '', data = {}, disabled = false, tip = ''} = {}) =>
  `<button type="button" class="ag-btn${kind ? ` ag-btn--${kind.split(' ').join(' ag-btn--')}` : ''}" data-action="${esc(action)}"${Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}${disabled ? ' disabled' : ''}${tip ? ` data-tooltip="${esc(tip)}"` : ''}>${icon(ic)}${esc(label)}</button>`;

/**
 * A path or URL that is safe to hand to an <img>: a local path or a Forge asset URL, with an image extension. Anything else
 * (other hosts, data:, javascript:, protocol-relative, "..", video) returns '' and the caller draws an initial instead.
 */
export function safeImageSrc(src) {
  const s = String(src ?? '').trim();
  if (!s || s.length > 500 || /[\u0000-\u001f"'<>`\\]/.test(s) || s.includes('..')) return '';
  if (!/\.(webp|png|jpe?g|avif|gif|svg)(\?[\w=&.%-]*)?$/i.test(s)) return '';
  if (s.startsWith('//')) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return /^https:\/\/assets\.forge-vtt\.com\/[^\s]+$/i.test(s) ? s : '';
  return s;
}

/** One log line, as HTML. */
export function lineHtml(ev) {
  const d = describe(ev);
  if (d.tone === 'hidden' || !d.text) return '';
  const tone = esc(d.tone);
  if (d.tone === 'round') return `<li class="bsim-line bsim-line--round"><h4>${esc(d.text)}</h4></li>`;
  const why = d.why ? `<details class="bsim-why"><summary>Why</summary><p>${esc(d.why)}</p></details>` : '';
  return `<li class="bsim-line bsim-line--${tone}"${d.tone === 'turn' ? ' data-turn="1"' : ''}><span>${esc(d.text)}</span>${why}</li>`;
}
/** Plan events carry the reason for the turn; they attach to the turn line as its "Why". */
export const planHtml = text => `<details class="bsim-why"><summary>Why</summary><p>${esc(text)}</p></details>`;
export function logHtml(events, {newestFirst = false} = {}) {
  const out = [];
  for (const ev of events) {
    if (ev.kind === 'plan') { const last = out.at(-1); if (last?.turn) last.why = ev.text; continue; }
    const html = lineHtml(ev);
    if (html) out.push({html, turn: ev.kind === 'turn'});
  }
  const rows = out.map(l => (l.why ? l.html.replace('</li>', `${planHtml(l.why)}</li>`) : l.html));
  return (newestFirst ? rows.reverse() : rows).join('');
}

const HP_WORDS = {healthy: 'Healthy', bloodied: 'Bloodied', critical: 'Critical'};
const BAND_TONE = {healthy: 'ok', bloodied: 'warn', critical: 'danger'};

/** One health bar: the kit meter with the numbers and a word beside it, so colour is never the only signal. */
export function hpBar(c, {label = 'Hit points'} = {}) {
  const max = Math.max(0, c.maxHp ?? 0), hp = Math.max(0, c.hp ?? 0);
  const out = ['dead', 'fled', 'down', 'stable'].includes(c.state);
  const band = out ? 'critical' : hpBand(hp, max);
  const pct = max ? Math.min(100, Math.round(hp / max * 100)) : 0;
  const word = c.state === 'dead' ? 'Dead' : c.state === 'down' ? 'Down' : c.state === 'stable' ? 'Stable' : c.state === 'fled' ? 'Fled' : HP_WORDS[band];
  return `<span class="ag-meter ag-meter--${BAND_TONE[band]} bsim-hpbar"><span class="ag-meter__track" role="progressbar" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${hp}" aria-valuetext="${hp} of ${max} hit points, ${word}" aria-label="${esc(label)} for ${esc(c.name)}" style="--ag-meter:${pct}%"><span class="ag-meter__fill"></span></span></span>
    <span class="bsim-hptext">${hp}/${max}${c.tempHp ? ` +${c.tempHp} temp` : ''} <span class="ag-badge ag-badge--${BAND_TONE[band]}">${word}</span></span>`;
}

