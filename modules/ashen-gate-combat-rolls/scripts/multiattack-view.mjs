/* ---- 0.3.0 Multiattack: markup (pure; kit classes). ---- */
import {escapeHTML as E} from './constants.mjs';
import {sequence, PHASE, summary} from './multiattack-core.mjs';

/** The sequence strip: progress, then one entry per attack. `current` marks the attack being rolled. */
export function sequenceHTML(run) {
  const seq = sequence(run), done = seq.filter(x => x.state === 'done' || x.state === 'skipped').length;
  const lis = seq.map(x => `<li class="${x.state === 'done' ? 'is-done' : ''}"${x.state === 'current' ? ' aria-current="step"' : ''}>${x.n}. ${E(x.name)}${x.text ? ` <strong>${E(x.text)}</strong>` : x.state === 'current' ? ' <span class="ag-badge ag-badge--accent">Next</span>' : ''}</li>`).join('');
  const pct = seq.length ? Math.round((done / seq.length) * 100) : 0;
  return `<section class="agp-sec agp-seq" aria-label="Multiattack"><div class="agp-sechd"><span class="agp-lbl">Multiattack</span><span class="agp-hint">${done} of ${seq.length} rolled</span></div>`
    + `<div class="agp-prog" role="progressbar" aria-valuemin="0" aria-valuemax="${seq.length}" aria-valuenow="${done}" aria-label="Attacks rolled"><span style="width:${pct}%"></span></div><ol class="agp-seqlist" aria-label="Attacks">${lis}</ol></section>`;
}
/** The step that picks an option. */
export function pickHTML(run) {
  const opts = run.options.map(o => `<button type="button" role="radio" data-action="agp-multi-pick" data-agp-option="${o.index}" aria-checked="${run.chosen === o.index}">${E(o.label)}</button>`).join('');
  const miss = run.missing.length ? `<p class="agp-hint">Not available on this creature: ${run.missing.map(E).join(', ')}.</p>` : '';
  return `<section class="agp-sec" aria-label="Multiattack options"><div class="agp-sechd"><span class="agp-lbl">Choose how to attack</span></div><div class="ag-segmented agp-multi-opts" role="radiogroup" aria-label="Multiattack option">${opts}</div>${miss}</section>`;
}
/** A target for each attack still to roll. `choices` are {value, label}. */
export function targetsPickHTML(run, choices) {
  const rows = run.attacks.filter(a => a.status === 'pending').map(a => `<label class="ag-field agp-multi-target">${a.n}. ${E(a.name)}<select data-agp-multi-target="${a.n}">${choices.length ? choices.map(c => `<option value="${E(c.value)}"${c.value === a.target ? ' selected' : ''}>${E(c.label)}</option>`).join('') : '<option value="">No target</option>'}</select></label>`).join('');
  return rows ? `<section class="agp-sec" aria-label="Targets"><div class="agp-sechd"><span class="agp-lbl">Target for each attack</span></div>${rows}</section>` : '';
}
export function doneHTML(run) {
  return `<section class="agp-sec"><p class="agp-banner agp-banner--${run.attacks.some(a => ['hit', 'crit', 'mixed'].includes(a.outcome)) ? 'hit' : 'miss'}" role="status" aria-live="polite">MULTIATTACK DONE: ${E(summary(run).toUpperCase())}</p></section>`;
}
export const phaseBody = (run, choices) => (run.phase === PHASE.PICK ? pickHTML(run) : `${sequenceHTML(run)}${run.phase === PHASE.DONE ? doneHTML(run) : targetsPickHTML(run, choices)}`) + (run.error ? `<p class="ag-field__hint is-error" role="alert">${E(run.error)}</p>` : '');
