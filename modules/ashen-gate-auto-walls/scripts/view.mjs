/**
 * Auto Walls window markup and the in-place updates the controls make. Pure (strings in, strings out; DOM updates take
 * the root element), so tests run in Node.
 */
import {esc} from './ag-dialogs.mjs';
import {fold} from './ag-html.mjs';
import {OPTION_LIMITS} from './detect.mjs';

const MODE_CHOICES = [{value: 'outline', label: 'Floor outline', icon: 'fa-solid fa-vector-square'}, {value: 'lines', label: 'Drawn lines', icon: 'fa-solid fa-pen-ruler'}];
const TONE_CHOICES = [{value: 'auto', label: 'Auto'}, {value: 'dark', label: 'Darker'}, {value: 'light', label: 'Lighter'}];
const SNAP_CHOICES = [{value: 'off', label: 'Off'}, {value: 'quarter', label: 'Quarter square'}, {value: 'half', label: 'Half square'}, {value: 'whole', label: 'Whole square'}];

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** How a slider value reads next to it. */
export function formatValue(name, value) {
  const v = Number(value);
  switch (name) {
    case 'sensitivity': return v > 0 ? `+${v}` : String(v);
    case 'detail': return `${v} px per square`;
    case 'smoothing': return v ? String(v) : 'Off';
    case 'speck': case 'minLength': return v ? `${Math.round(v * 100) / 100} sq` : 'Off';
    case 'straighten': return v ? `${Math.round(v * 100) / 100} sq` : 'Off';
    default: return String(v);
  }
}

function radioGroup(name, label, choices, value) {
  return `<div class="ag-field agaw-field"><span class="agaw-label" id="agaw-${name}-label">${esc(label)}</span>
    <div class="ag-segmented" role="radiogroup" aria-labelledby="agaw-${name}-label" data-agaw-group="${name}">${choices.map(c =>
      `<button type="button" role="radio" aria-checked="${c.value === value}" data-agaw-choice="${esc(c.value)}">${c.icon ? `<i class="${c.icon}" aria-hidden="true"></i> ` : ''}${esc(c.label)}</button>`).join('')}</div></div>`;
}

function slider(name, label, value, hint) {
  const l = OPTION_LIMITS[name];
  return `<label class="ag-field agaw-field"><span class="agaw-label">${esc(label)} <output class="agaw-value" data-agaw-out="${name}">${esc(formatValue(name, value))}</output></span>
    <input type="range" name="${name}" min="${l.min}" max="${l.max}" step="${l.step}" value="${esc(value)}" data-agaw-opt="${name}">
    ${hint ? `<span class="ag-field__hint">${esc(hint)}</span>` : ''}</label>`;
}

const check = (name, label, checked, hint) => `<label class="ag-field ag-field--inline agaw-check"><input type="checkbox" name="${name}" data-agaw-opt="${name}"${checked ? ' checked' : ''}> ${esc(label)}</label>${hint ? `<p class="ag-field__hint agaw-check-hint">${esc(hint)}</p>` : ''}`;

/** What the preview found, as one line (also the footer status). */
export function summaryText(state) {
  if (state.error) return 'Nothing to preview';
  if (state.busy) return 'Finding walls…';
  const r = state.result;
  if (!r) return 'No preview yet';
  if (!r.walls.length) return r.skipped ? `No new walls (${plural(r.skipped, 'wall')} already there)` : 'No walls found';
  const walls = r.walls.length - r.doors;
  return `${plural(walls, 'wall')}${r.doors ? `, ${plural(r.doors, 'door')}` : ''}${r.skipped ? ` (${r.skipped} already there)` : ''}`;
}

/** The short footer status beside Create: the count to be made, or what is happening. */
export function footerText(state) {
  if (state.busy) return 'Finding walls…';
  const n = state.result?.walls?.length ?? 0;
  return n && !state.error ? `${n} to make` : '';
}

/** The primary button's label: says how many walls it makes. */
export function createLabel(state) {
  const n = state.result?.walls?.length ?? 0;
  return n ? `Create ${plural(n, 'wall')}` : 'Create walls';
}

/**
 * The whole window. state: {version, gm, sceneName, error, notes: [text], options, result, busy, autoCount, lastBatch: {count} | null, foldState}.
 */
export function windowHtml(state) {
  const o = state.options;
  const notes = (state.notes ?? []).map(n => `<p class="ag-notice ag-notice--info" role="note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>${esc(n)}</span></p>`).join('');
  const error = state.error ? `<div class="ag-notice ag-notice--warn" role="alert"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><span>${esc(state.error)}</span></div>` : '';
  const fine = fold({key: 'fine-tuning', title: 'Fine-tuning', body: [
    slider('smoothing', 'Smoothing', o.smoothing, 'Blurs the map a little first, so textures and hatching stop looking like walls.'),
    slider('speck', 'Ignore specks smaller than', o.speck, 'Blobs smaller than this many squares are ignored (rubble, furniture, dirt).'),
    slider('minLength', 'Shortest loose wall', o.minLength, 'Loose wall pieces shorter than this are dropped.'),
    slider('straighten', 'Straighten', o.straighten, 'How far a wall may bend before it gets a new corner. Higher makes fewer, longer walls.'),
    `<label class="ag-field agaw-field"><span class="agaw-label">Snap to grid</span><select name="snap" data-agaw-opt="snap">${SNAP_CHOICES.map(c => `<option value="${c.value}"${c.value === o.snap ? ' selected' : ''}>${esc(c.label)}</option>`).join('')}</select></label>`,
  ].join('')});
  const made = state.autoCount
    ? `<section class="ag-section agaw-made" aria-labelledby="agaw-made-title"><h2 class="ag-section__title" id="agaw-made-title">Walls made here</h2>
      <p class="agaw-made__text">${esc(`This scene has ${plural(state.autoCount, 'wall')} made by Auto Walls. Walls you drew yourself are never touched.`)}</p>
      <div class="ag-btn-group">${state.lastBatch ? `<button type="button" class="ag-btn" data-action="undo"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> ${esc(`Undo last ${plural(state.lastBatch.count, 'wall')}`)}</button>` : ''}
      <button type="button" class="ag-btn ag-btn--danger" data-action="remove-all"><i class="fa-solid fa-trash" aria-hidden="true"></i> Remove auto walls…</button></div></section>`
    : '';
  const disabled = !state.gm || state.error || !state.result?.walls?.length ? ' disabled' : '';
  return `<div class="ag-window agaw-shell">
  <header class="ag-header">
    <div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Auto Walls</h1></div>
    <div class="ag-header__meta"><span class="ag-version">v${esc(state.version)}</span><button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-action="help"><i class="fa-solid fa-circle-question" aria-hidden="true"></i> Help</button></div>
  </header>
  <div class="ag-scroll agaw-body">
    <p class="agaw-scene"><i class="fa-solid fa-map" aria-hidden="true"></i> ${esc(state.sceneName || 'No scene open')}</p>
    ${error}${notes}
    <form class="agaw-form" data-agaw-form autocomplete="off">
      ${radioGroup('mode', 'Find walls by', MODE_CHOICES, o.mode)}
      ${radioGroup('tone', 'Walls and empty space are', TONE_CHOICES, o.tone)}
      ${slider('sensitivity', 'Sensitivity', o.sensitivity, 'Higher finds more walls; lower ignores faint edges.')}
      ${slider('detail', 'Detail', o.detail, 'More detail follows curves closely but is slower.')}
      ${check('doors', 'Suggest doors', o.doors, 'Gaps about one square wide in a straight wall become closed doors.')}
      ${check('skipExisting', 'Skip walls already there', o.skipExisting)}
      ${fine}
    </form>
    <section class="ag-section agaw-preview" aria-labelledby="agaw-preview-title">
      <h2 class="ag-section__title" id="agaw-preview-title">Preview</h2>
      <p class="agaw-summary" data-agaw-summary role="status">${esc(summaryText(state))}</p>
      <ul class="agaw-legend"><li><span class="agaw-swatch agaw-swatch--wall" aria-hidden="true"></span> Wall: solid line</li><li><span class="agaw-swatch agaw-swatch--door" aria-hidden="true"></span> Door: line with a ring in the middle</li></ul>
    </section>
    ${made}
  </div>
  <footer class="ag-footer">
    <button type="button" class="ag-btn" data-action="close">Close</button>
    <span class="ag-footer__status" data-agaw-status>${esc(footerText(state))}</span>
    <button type="button" class="ag-btn ag-btn--primary" data-action="create"${disabled}><i class="fa-solid fa-block-brick" aria-hidden="true"></i> <span data-agaw-create>${esc(createLabel(state))}</span></button>
  </footer>
</div>`;
}

/** Updates the summary, footer status and Create button in place (no re-render, so focus and scroll stay put). */
export function updateSummary(root, state) {
  const summary = root?.querySelector?.('[data-agaw-summary]'), status = root?.querySelector?.('[data-agaw-status]');
  if (summary) summary.textContent = summaryText(state);
  if (status) status.textContent = footerText(state);
  const label = root?.querySelector?.('[data-agaw-create]');
  if (label) label.textContent = createLabel(state);
  const btn = root?.querySelector?.('[data-action="create"]');
  if (btn) btn.disabled = !state.gm || Boolean(state.error) || !state.result?.walls?.length;
}

/** Reads one control's new option value (range/select -> number or string, checkbox -> boolean). */
export function readControl(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.type === 'range' || el.type === 'number') return Number(el.value);
  return el.value;
}

export const HELP_HTML = `
<h3>What it does</h3>
<p>Auto Walls looks at the map image of the scene you are viewing and draws walls where it finds them. You see them on the map first, and nothing changes until you choose <strong>Create walls</strong>. It works in your browser; the map never leaves Foundry.</p>
<h3>Choosing a method</h3>
<p><strong>Floor outline</strong> splits the map into floor and everything else by brightness and walls the edge of the floor. Use it for rooms on a black or plain background, caves and most dungeon maps.</p>
<p><strong>Drawn lines</strong> follows wall strokes drawn over the floor and puts the wall down their middle. Use it for maps with ink-style walls on a light floor. Solid dark areas are not strokes: if it finds nothing, try Floor outline.</p>
<p><strong>Walls and empty space are</strong>: Auto works it out. Choose Darker or Lighter if the preview walls the wrong side.</p>
<h3>Getting a clean result</h3>
<ul>
<li>Raise <strong>Sensitivity</strong> if walls are missing; lower it if furniture and textures get walled.</li>
<li>Raise <strong>Smoothing</strong> and <strong>Ignore specks</strong> for busy, painted maps.</li>
<li>Raise <strong>Straighten</strong> for fewer, longer walls; lower it for round rooms and caves.</li>
<li><strong>Snap to grid</strong> lines walls up with the squares. Hex grids never snap.</li>
</ul>
<p>Clean, high-contrast maps wall well. Painted outdoor maps usually need some tidying by hand after you create the walls.</p>
<h3>Doors</h3>
<p>With <strong>Suggest doors</strong> on, a gap about one square wide in a straight wall becomes a closed door. Check them on the map; a wide archway may need its door deleted.</p>
<h3>Undo and removing</h3>
<p><strong>Undo</strong> deletes the walls you just made. <strong>Remove auto walls…</strong> deletes every wall Auto Walls made on this scene, including ones you have moved since. Walls you drew yourself are never touched.</p>
<p>Running it again with <strong>Skip walls already there</strong> on only adds the walls that are new, so you can wall one part of the map, change the settings and wall the rest.</p>
<h3>Levels</h3>
<p>On a scene with more than one level, Auto Walls reads the level you are viewing and puts the walls on that level.</p>`;
