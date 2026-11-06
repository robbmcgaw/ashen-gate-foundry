/**
 * My Appearance (0.116.0): the data for the window and the event wiring, apart from Foundry's window class so both can be tested.
 *
 * Everything here applies at once ("Applies now"): a slider previews while it moves and is saved when released, a switch or choice is
 * saved when changed. The window is re-rendered only for a structural change (a tab, a skin, Reset all, a pasted preset); sliders,
 * readouts and notes are updated in place so the scroll position and the focused control never move.
 */
import {esc} from './ag-dialogs.mjs';

export const AP_TABS = Object.freeze([
  Object.freeze({id: 'skin', label: 'Skin'}),
  Object.freeze({id: 'colours', label: 'Colours'}),
  Object.freeze({id: 'type', label: 'Type & size'}),
  Object.freeze({id: 'spacing', label: 'Spacing & shape'}),
  Object.freeze({id: 'accessibility', label: 'Accessibility'}),
]);
/** The world-default window has no Skin tab: the GM picks the world skin in GM Setup. */
export const tabsFor = mode => mode === 'world' ? AP_TABS.filter(t => t.id !== 'skin') : AP_TABS;
export const knownTab = (tab, mode = 'personal') => tabsFor(mode).some(t => t.id === tab) ? tab : tabsFor(mode)[0].id;

const ratioText = n => `${n.toFixed(1)}:1`;

/** The contrast readout: one row per check, each with text (never colour alone). */
export function reportHtml(adjust) {
  const rows = (adjust?.report ?? []).map(r => `<li class="agm-ap-check"><span class="agm-ap-check__name">${esc(r.label)}</span>`
    + `<span class="agm-ap-check__ratio">${esc(ratioText(r.ratio))} <span class="agm-ap-check__need">needs ${esc(ratioText(r.target))}</span></span>`
    + (r.pass ? '<span class="ag-badge ag-badge--ok"><i class="fa-solid fa-check" aria-hidden="true"></i> Pass</span>'
      : '<span class="ag-badge ag-badge--danger"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Below target</span>') + '</li>').join('');
  return rows ? `<ul class="agm-ap-checks">${rows}</ul>` : '<p class="ag-field__hint">This skin gives no colours to check.</p>';
}
/** What the guard limited, in sentences; empty text when nothing was. */
export function adjustHtml(adjust) {
  const notes = adjust?.notes ?? [];
  if (!notes.length) return '';
  return `<div class="ag-notice ag-notice--info"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><div><strong>Kept readable</strong><ul class="agm-ap-notes">${notes.map(n => `<li>${esc(n.message)}</li>`).join('')}</ul></div></div>`;
}

const GROUP_OF_TAB = {colours: 'colours', type: 'type', spacing: 'spacing', accessibility: 'accessibility'};
const fmt = (v, step) => { const d = (String(step).split('.')[1] ?? '').length; return Number(v).toFixed(d); };

/**
 * rows for the active tab, from the controller. Each row: {id, label, hint, kind, min, max, step, unit, value, valueText, default, changed, note, choices?, checked?}.
 * `changed` is whether the person (or, in world mode, the GM) has set it, which is what the reset arrow undoes.
 */
export function buildRows(controller, {mode = 'personal', tab}) {
  const state = controller.getState();
  const own = mode === 'world' ? state.worldOverrides : state.overrides;
  const adjust = controller.getAdjustments();
  const group = GROUP_OF_TAB[tab];
  return controller.listSliders().filter(s => s.group === group).map(s => {
    const set = Object.hasOwn(own, s.id);
    const value = set ? own[s.id] : s.default;
    const note = adjust.notes.find(n => n.id === s.id)?.message ?? '';
    const row = {id: s.id, label: s.label, hint: s.hint ?? '', kind: s.kind, unit: s.unit ?? '', changed: set, note, isRange: s.kind === 'range', isChoice: s.kind === 'choice', isSwitch: s.kind === 'switch',
      resetLabel: `Reset ${s.label}`};
    if (s.kind === 'range') Object.assign(row, {min: s.min, max: s.max, step: s.step, default: s.default, value, valueText: fmt(value ?? 0, s.step)});
    else if (s.kind === 'choice') Object.assign(row, {value, choices: s.choices.map(c => ({...c, checked: c.id === value, name: s.id}))});
    else Object.assign(row, {checked: Boolean(value)});
    return row;
  });
}

/** Everything the template needs for one render. */
export function buildContext({controller, mode = 'personal', tab, version = '', extras = {}}) {
  const active = knownTab(tab, mode);
  const state = controller.getState();
  const adjust = controller.getAdjustments();
  const overrides = mode === 'world' ? state.worldOverrides : state.overrides;
  const count = Object.keys(overrides).length;
  return {
    version, mode, isWorld: mode === 'world', isPersonal: mode !== 'world', tab: active,
    title: mode === 'world' ? 'Default look for everyone' : 'My Appearance',
    tabs: tabsFor(mode).map(t => ({...t, selected: t.id === active, tabindex: t.id === active ? 0 : -1})),
    isSkinTab: active === 'skin', isColoursTab: active === 'colours', isTypeTab: active === 'type', isSpacingTab: active === 'spacing', isAccessibilityTab: active === 'accessibility',
    rows: active === 'skin' ? [] : buildRows(controller, {mode, tab: active}),
    colours: adjust.colours ?? null,
    reportHtml: reportHtml(adjust), adjustHtml: adjustHtml(adjust),
    allPass: (adjust.report ?? []).every(r => r.pass),
    changedCount: count, hasChanges: count > 0,
    ...extras,
  };
}

/** Updates the open window from the controller without re-rendering: slider and number values, reset arrows, notes, hex readouts, contrast readout. */
export function refreshInPlace(root, {controller, mode = 'personal', tab}) {
  if (!root?.querySelectorAll) return;
  const rows = tab === 'skin' ? [] : buildRows(controller, {mode, tab});
  const active = root.ownerDocument?.activeElement ?? null;
  for (const row of rows) {
    const range = root.querySelector(`[data-ap-range="${row.id}"]`), number = root.querySelector(`[data-ap-number="${row.id}"]`);
    // Never overwrite the box a person is typing in.
    if (range && range !== active) range.value = String(row.value);
    if (number && number !== active) number.value = row.valueText;
    const reset = root.querySelector(`[data-ap-reset="${row.id}"]`);
    if (reset) reset.disabled = !row.changed;
    const note = root.querySelector(`[data-ap-note="${row.id}"]`);
    if (note) { note.textContent = row.note; note.hidden = !row.note; }
    for (const radio of root.querySelectorAll(`[data-ap-choice="${row.id}"]`)) radio.checked = radio.value === row.value;
    const box = root.querySelector(`[data-ap-switch="${row.id}"]`);
    if (box && row.isSwitch) box.checked = row.checked;
  }
  const adjust = controller.getAdjustments();
  const report = root.querySelector('[data-ap-report]'); if (report) report.innerHTML = reportHtml(adjust);
  const adj = root.querySelector('[data-ap-adjust]'); if (adj) adj.innerHTML = adjustHtml(adjust);
  const c = adjust.colours;
  if (c) for (const [name, hex] of Object.entries(c)) { const el = root.querySelector(`[data-ap-hex="${name}"]`); if (el) el.textContent = hex; const sw = root.querySelector(`[data-ap-swatch="${name}"]`); if (sw?.style) sw.style.setProperty('--ap-swatch', hex); }
  const resetAll = root.querySelector('[data-ap-reset-all]');
  if (resetAll) resetAll.disabled = !Object.keys(mode === 'world' ? controller.getState().worldOverrides : controller.getState().overrides).length;
  const now = root.querySelector('[data-ap-current-skin]'); if (now) now.textContent = controller.listSkins().find(s => s.id === controller.getState().effective)?.label ?? '';
}

const numberOf = el => { const t = String(el?.value ?? '').trim(); return t === '' ? NaN : Number(t); };

/**
 * One delegated listener per event on the window root (call once, from _onFirstRender). `app` supplies the current mode and tab and the
 * actions that are not sliders. Returns an unbind function.
 *   app.controller, app.mode(), app.tab(), app.announce(text), app.onTab(id), app.onSkin(value), app.onSize(value), app.onChat(on), app.onLook(id, on),
 *   app.onResetAll(), app.onCopy(), app.onPaste(), app.onDone(), app.onHelp(), app.restoreFocus(selector)
 */
export function bindAppearance(root, app) {
  const set = (id, value, persist) => {
    const patch = {[id]: value};
    const done = app.mode() === 'world' ? app.controller.setWorldOverrides(patch, {persist}) : app.controller.setOverrides(patch, {persist});
    return Promise.resolve(done).catch(error => app.announce(`Not saved: ${error?.message ?? error}`));
  };
  const idOf = el => el.dataset.apRange ?? el.dataset.apNumber;
  const onInput = event => {
    const el = event.target;
    if (!el?.matches?.('[data-ap-range], [data-ap-number]')) return;
    const id = idOf(el), v = numberOf(el);
    if (!Number.isFinite(v)) return;
    const twin = root.querySelector(el.dataset.apRange !== undefined ? `[data-ap-number="${id}"]` : `[data-ap-range="${id}"]`);
    if (twin) twin.value = String(v);
    // A GM's world default reaches every player, so it is saved when released, not on every pixel.
    if (app.mode() !== 'world') void set(id, v, false);
  };
  const onChange = event => {
    const el = event.target;
    if (!el?.matches) return;
    if (el.matches('[data-ap-range], [data-ap-number]')) {
      const v = numberOf(el);
      if (Number.isFinite(v)) void set(idOf(el), v, true).then(() => refreshInPlace(root, {controller: app.controller, mode: app.mode(), tab: app.tab()}));
      else refreshInPlace(root, {controller: app.controller, mode: app.mode(), tab: app.tab()}); // an empty or invalid box goes back to the stored value
    } else if (el.matches('[data-ap-choice]')) void set(el.dataset.apChoice, el.value, true);
    else if (el.matches('[data-ap-switch]')) void set(el.dataset.apSwitch, el.checked ? true : null, true);
    else if (el.matches('[data-ap-chat]')) app.onChat(el.checked);
    else if (el.matches('[data-ap-look]')) app.onLook(el.dataset.apLook, el.checked);
    else if (el.matches('[data-ap-size]')) app.onSize(el.value);
  };
  const onClick = event => {
    const el = event.target?.closest?.('[data-ap-reset], [data-ap-tab], [data-ap-reset-all], [data-ap-copy], [data-ap-paste], [data-ap-done], [data-ap-help], [data-ap-size-btn]');
    if (!el) return;
    if (el.dataset.apReset !== undefined) {
      const id = el.dataset.apReset;
      const done = app.mode() === 'world' ? app.controller.setWorldOverrides({[id]: null}) : app.controller.resetOverride(id);
      void Promise.resolve(done).then(() => { refreshInPlace(root, {controller: app.controller, mode: app.mode(), tab: app.tab()}); app.restoreFocus(`[data-ap-range="${id}"], [data-ap-choice="${id}"], [data-ap-switch="${id}"]`); }).catch(error => app.announce(`Not saved: ${error?.message ?? error}`));
    } else if (el.dataset.apTab !== undefined) { event.preventDefault?.(); app.onTab(el.dataset.apTab); }
    else if (el.dataset.apResetAll !== undefined) app.onResetAll();
    else if (el.dataset.apCopy !== undefined) app.onCopy();
    else if (el.dataset.apPaste !== undefined) app.onPaste();
    else if (el.dataset.apDone !== undefined) app.onDone();
    else if (el.dataset.apHelp !== undefined) { event.preventDefault?.(); app.onHelp(); }
    else if (el.dataset.apSizeBtn !== undefined) app.onSize(el.dataset.apSizeBtn);
  };
  root.addEventListener('input', onInput);
  root.addEventListener('change', onChange);
  root.addEventListener('click', onClick);
  return () => { root.removeEventListener('input', onInput); root.removeEventListener('change', onChange); root.removeEventListener('click', onClick); };
}

/** Copies text to the clipboard; true when it worked. Falls back to a hidden textarea for browsers without the async API. Never throws. */
export async function copyText(text, {nav = globalThis.navigator, doc = globalThis.document} = {}) {
  try { if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(text); return true; } } catch { /* try the fallback */ }
  try {
    const box = doc.createElement('textarea'); box.value = text; box.setAttribute('readonly', ''); box.style.position = 'fixed'; box.style.opacity = '0';
    doc.body.appendChild(box); box.select(); const ok = doc.execCommand?.('copy'); box.remove(); return Boolean(ok);
  } catch { return false; }
}
