/* 0.38.0: the condition picker, a select-only combobox: a button showing the current icon and name that opens a scrollable
   list of rows (icon + name) under small group headers. A native <select> cannot show pictures, so this replaces it in the
   Party Conditions card and in the pop-out overlay. The list opens in a layer on the document body (not inside the window),
   so neither the window's scrolling nor the overlay's narrow frame can clip it. Uses kit classes (ag-btn, ag-picker__*). */
import {escapeHTML as E} from './core.mjs';
import {groupConditionChoices, normKey} from './condition-kinds.mjs';
import {clampSize, stepSize, gameSizeStore, PICKER_MARGIN} from './picker-size.mjs';

let open = null;   // the one open list: {close(opts)}
/** Close any open list. Called before a window re-renders so a list never outlives its button. */
export function closePicker({focus = false} = {}) { open?.close({focus}); }

/**
 * The closed control. `id` goes on the button and its `value` attribute is the picked status id, so the code that applies
 * a condition reads `#id`.value exactly as it read the select. `iconId` keeps the old id of the picture inside it.
 */
export function pickerHTML({id, iconId = '', choices, pick, label, describedBy = '', disabled = false, cls = ''}) {
  const cur = choices.find(c => c.id === pick) ?? choices[0];
  return `<span class="agu-combo${cls ? ` ${E(cls)}` : ''}"><button type="button" id="${E(id)}" class="ag-btn agu-combo__button" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="${E(id)}-list" aria-label="${E(label)}"${describedBy ? ` aria-describedby="${E(describedBy)}"` : ''} value="${E(cur?.id ?? '')}"${disabled || !choices.length ? ' disabled' : ''}><img class="agu-status-icon agu-combo__icon"${iconId ? ` id="${E(iconId)}"` : ''} src="${E(cur?.img ?? '')}" alt=""><span class="agu-combo__name">${E(cur?.label ?? 'No conditions')}</span><i class="fa-solid fa-chevron-down agu-combo__caret" aria-hidden="true"></i></button></span>`;
}

const MARGIN = 8, MAX_H = 320;
const sel = (el, cls) => el.querySelector?.(`.${cls}`);
/**
 * Wire one closed control. `choices` are {id, label, img}; `onChange(id)` runs after a pick. Returns {open, close} (for tests).
 * Keys on the button: Down/Up/Alt+Down/Enter/Space open it; letters open it at the first match. In the list: Up/Down move,
 * Home/End jump, Enter or Space choose, Escape closes and keeps focus on the button, Tab closes, letters jump (type-ahead).
 * Focus stays on the button; aria-activedescendant names the highlighted row.
 */
export function bindPicker(button, {choices, onChange = () => {}, sizeStore = gameSizeStore} = {}) {
  if (!button || typeof button.addEventListener !== 'function') return null;
  const doc = button.ownerDocument ?? globalThis.document, view = doc?.defaultView ?? globalThis;
  const groups = groupConditionChoices(choices), flat = groups.flatMap(g => g.items);
  let pop = null, rows = [], active = -1, typed = '', typedAt = 0, offs = [];
  let size = null, pos = null, note = null;   // size: the {w,h} in force while open (null = default sizing); pos: {left, top} once placed by size

  const current = () => button.getAttribute('value') ?? button.value ?? '';
  const paint = c => {
    const img = button.querySelector?.('img'), name = sel(button, 'agu-combo__name');
    if (img) img.setAttribute('src', c.img ?? ''); if (name) name.textContent = c.label;
  };
  const setActive = i => {
    if (!pop || !rows.length) return;
    active = (i + rows.length) % rows.length;
    rows.forEach((r, n) => { if (n === active) r.setAttribute('data-active', ''); else r.removeAttribute('data-active'); });
    button.setAttribute('aria-activedescendant', rows[active].id);
    rows[active].scrollIntoView?.({block: 'nearest'});
  };
  function close({focus = true} = {}) {
    if (!pop) return;
    for (const off of offs) off(); offs = [];
    pop.remove(); pop = null; rows = []; active = -1; open = null; size = null; pos = null; note = null;
    button.setAttribute('aria-expanded', 'false'); button.removeAttribute('aria-activedescendant');
    if (focus) button.focus?.({preventScroll: true});
  }
  function choose(i) {
    const c = flat[i]; if (!c) return;
    const changed = c.id !== current();
    button.value = c.id; button.setAttribute('value', c.id); paint(c);
    close({focus: true});
    if (changed) onChange(c.id);
  }
  const vp = () => ({vw: view.innerWidth ?? 1024, vh: view.innerHeight ?? 768, minW: button.getBoundingClientRect?.().width ?? 0});
  /** Apply the remembered/resized size: fixed width and height, kept fully inside the viewport (top and left shift if needed). */
  function placeSized() {
    const st = pop.style, r = button.getBoundingClientRect?.(), v = vp();
    size = clampSize(size, v); if (!st || !r || !size) return false;
    st.setProperty('width', `${size.w}px`); st.setProperty('height', `${size.h}px`);
    st.setProperty('min-width', '0'); st.setProperty('max-width', `${v.vw - PICKER_MARGIN * 2}px`); st.setProperty('max-height', `${v.vh - PICKER_MARGIN * 2}px`);
    if (!pos) {   // first placement: below the button if it fits, else above, else as high as the viewport allows
      const below = v.vh - r.bottom - PICKER_MARGIN - 2, above = r.top - PICKER_MARGIN - 2;
      const top = size.h <= below ? r.bottom + 2 : size.h <= above ? r.top - 2 - size.h : v.vh - PICKER_MARGIN - size.h;
      pos = {left: r.left, top};
    }
    pos = {left: Math.min(Math.max(PICKER_MARGIN, pos.left), Math.max(PICKER_MARGIN, v.vw - size.w - PICKER_MARGIN)), top: Math.min(Math.max(PICKER_MARGIN, pos.top), Math.max(PICKER_MARGIN, v.vh - size.h - PICKER_MARGIN))};
    st.setProperty('left', `${Math.round(pos.left)}px`); st.setProperty('top', `${Math.round(pos.top)}px`); st.setProperty('bottom', 'auto');
    return true;
  }
  function place() {
    const st = pop.style, r = button.getBoundingClientRect?.();
    if (!st || !r) return;
    if (size && placeSized()) return;
    for (const k of ['width', 'height']) st.setProperty(k, '');
    const vw = view.innerWidth ?? 1024, vh = view.innerHeight ?? 768;
    st.setProperty('min-width', `${Math.round(r.width)}px`); st.setProperty('max-width', `${Math.max(120, vw - MARGIN * 2)}px`);
    st.setProperty('max-height', `${MAX_H}px`);
    const below = vh - r.bottom - MARGIN, above = r.top - MARGIN, h = Math.min(pop.scrollHeight || MAX_H, MAX_H);
    const up = h > below && above > below, room = Math.max(96, up ? above : below);
    st.setProperty('max-height', `${Math.min(MAX_H, room)}px`);
    const w = pop.offsetWidth || r.width, left = Math.min(Math.max(MARGIN, r.left), Math.max(MARGIN, vw - w - MARGIN));
    st.setProperty('left', `${Math.round(left)}px`);
    if (up) { st.setProperty('bottom', `${Math.round(vh - r.top + 2)}px`); st.setProperty('top', 'auto'); }
    else { st.setProperty('top', `${Math.round(r.bottom + 2)}px`); st.setProperty('bottom', 'auto'); }
  }
  /** The size right now (what the panel measures), used as the start of the first keyboard or pointer resize. */
  const measured = () => {
    if (size) return size;
    const b = pop?.getBoundingClientRect?.(); return clampSize({w: b?.width || 240, h: b?.height || 240}, vp());
  };
  const say = text => { if (note) note.textContent = text; };
  function setSize(next, {save = true} = {}) {
    if (!pop || !next) return;
    size = clampSize(next, vp()); placeSized(); say(`List size ${size.w} by ${size.h} pixels`);
    if (save) sizeStore.set(size);
  }
  function resizeBy(dir) { setSize(stepSize(measured(), dir, vp())); }
  /** Larger / Smaller buttons change width and height together. */
  function resizeBoth(sign) { const v = vp(), s = measured(); setSize(stepSize(stepSize(s, sign > 0 ? 'right' : 'left', v), sign > 0 ? 'down' : 'up', v)); }
  function resetSize() {
    sizeStore.set(null); size = null; pos = null;
    if (pop) { place(); say('List size reset to default'); }
  }
  /** Drag the corner handle: pointer moves resize live (not saved), release saves once. */
  function startDrag(e, handle) {
    if (!pop || (e.button ?? 0) !== 0) return;
    e.preventDefault?.();
    const start = measured(), x0 = e.clientX ?? 0, y0 = e.clientY ?? 0;
    const b0 = pop.getBoundingClientRect?.();
    if (!size) { size = start; pos = b0 && b0.width ? {left: b0.left, top: b0.top} : null; placeSized(); }
    try { handle.setPointerCapture?.(e.pointerId); } catch { /* optional */ }
    const move = ev => { if (pop) setSize({w: start.w + (ev.clientX ?? x0) - x0, h: start.h + (ev.clientY ?? y0) - y0}, {save: false}); };
    const stop = () => { doc.removeEventListener('pointermove', move, true); doc.removeEventListener('pointerup', stop, true); doc.removeEventListener('pointercancel', stop, true); if (pop && size) sizeStore.set(size); };
    doc.addEventListener('pointermove', move, true); doc.addEventListener('pointerup', stop, true); doc.addEventListener('pointercancel', stop, true);
    offs.push(() => { doc.removeEventListener('pointermove', move, true); doc.removeEventListener('pointerup', stop, true); doc.removeEventListener('pointercancel', stop, true); });
  }
  function sizeBar() {
    const mk = (tag, attrs = {}) => { const el = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
    const bar = mk('div', {class: 'agu-combo__size'});
    const btn = (label, text, cls, run, extra = {}) => {
      const b = mk('button', {type: 'button', class: `ag-btn ag-btn--ghost ag-btn--sm ${cls}`, 'aria-label': label, 'data-tooltip': label, tabindex: '-1', ...extra});
      b.textContent = text; b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('click', run); return b;
    };
    const handle = mk('button', {type: 'button', class: 'agu-combo__grip', 'aria-label': 'Resize list. Drag, or press Shift and an arrow key while the list is open.', 'data-tooltip': 'Drag to resize', tabindex: '-1'});
    handle.append(mk('i', {class: 'fa-solid fa-up-right-and-down-left-from-center', 'aria-hidden': 'true'}));
    handle.addEventListener('pointerdown', e => startDrag(e, handle));
    handle.addEventListener('mousedown', e => e.preventDefault());
    handle.addEventListener('dblclick', resetSize);
    handle.addEventListener('keydown', e => {
      const dir = {ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down'}[e.key];
      if (dir) { e.preventDefault(); e.stopPropagation?.(); resizeBy(dir); }
      else if (e.key === 'Enter' || e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); resetSize(); }
    });
    note = mk('span', {class: 'ag-sr-only', role: 'status', 'aria-live': 'polite'});
    bar.append(btn('Make the list smaller', 'Smaller', 'agu-combo__smaller', () => resizeBoth(-1)), btn('Make the list larger', 'Larger', 'agu-combo__larger', () => resizeBoth(1)), btn('Reset the list to its default size', 'Reset size', 'agu-combo__reset', resetSize), note, handle);
    bar.addEventListener('mousedown', e => e.preventDefault());
    return bar;
  }
  function openList(startAt = null) {
    if (pop || button.disabled || !flat.length || !doc?.body) return;
    closePicker();
    const mk = (tag, attrs = {}) => { const el = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
    pop = mk('div', {class: 'ag-app agu-combo-layer', id: `${button.id}-list-layer`});
    const list = mk('div', {class: 'ag-picker__list agu-combo__list', id: `${button.id}-list`, role: 'listbox', 'aria-label': button.getAttribute('aria-label') ?? 'Condition'});
    let n = 0;
    for (const g of groups) {
      const head = mk('div', {class: 'ag-picker__group agu-combo__head', role: 'presentation', id: `${button.id}-grp-${g.key}`});
      head.textContent = g.label;
      const grp = mk('div', {role: 'group', 'aria-labelledby': head.id, class: 'agu-combo__group'});
      grp.append(head);
      for (const c of g.items) {
        const row = mk('div', {class: 'ag-picker__option agu-combo__option', role: 'option', id: `${button.id}-opt-${n}`, 'aria-selected': String(c.id === current()), 'data-value': c.id, 'data-index': String(n)});
        const img = mk('img', {class: 'agu-status-icon', src: c.img ?? '', alt: ''}), name = mk('span', {class: 'agu-combo__name'});
        name.textContent = c.label; row.append(img, name);
        const at = n;
        row.addEventListener('mousedown', e => e.preventDefault());   // keep focus on the button
        row.addEventListener('click', () => choose(at));
        row.addEventListener('mousemove', () => { if (active !== at) setActive(at); });
        grp.append(row); n++;
      }
      list.append(grp);
    }
    rows = [...list.querySelectorAll('[role="option"]')];
    size = clampSize(sizeStore.get(), vp()); pos = null;
    pop.append(list, sizeBar()); doc.body.append(pop);
    button.setAttribute('aria-expanded', 'true');
    place();
    const idx = startAt ?? Math.max(0, flat.findIndex(c => c.id === current()));
    setActive(idx);
    const onDown = e => { if (!pop.contains(e.target) && !button.contains(e.target)) close({focus: false}); };
    const onAway = e => { if (!pop || !pop.contains?.(e.target)) close({focus: false}); };
    const onBlurWin = () => close({focus: false});
    doc.addEventListener('pointerdown', onDown, true); doc.addEventListener('mousedown', onDown, true);
    doc.addEventListener('scroll', onAway, true); view.addEventListener?.('resize', onBlurWin); view.addEventListener?.('blur', onBlurWin);
    offs = [() => doc.removeEventListener('pointerdown', onDown, true), () => doc.removeEventListener('mousedown', onDown, true), () => doc.removeEventListener('scroll', onAway, true), () => view.removeEventListener?.('resize', onBlurWin), () => view.removeEventListener?.('blur', onBlurWin)];
    open = {close};
  }
  /** Index of the next row whose name starts with what was typed (a repeated single letter cycles), or -1. */
  function typeahead(ch) {
    const now = Date.now(), fresh = now - typedAt > 700;
    typed = fresh ? ch : typed + ch; typedAt = now;
    const repeat = typed.length > 1 && [...typed].every(c => c === typed[0]);
    const from = pop ? active : flat.findIndex(c => c.id === current()), probe = normKey(repeat ? typed[0] : typed);
    const start = typed.length === 1 || repeat ? from + 1 : Math.max(from, 0);
    for (let k = 0; k < flat.length; k++) { const i = (start + k + flat.length) % flat.length; if (normKey(flat[i].label).startsWith(probe)) return i; }
    return -1;
  }
  button.addEventListener('click', () => { if (pop) close({focus: false}); else openList(); });
  button.addEventListener('keydown', e => {
    if (button.disabled || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (pop && e.shiftKey && !e.altKey) {   // resize from the keyboard: Shift + arrows; Shift + Backspace resets
      const dir = {ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down'}[k];
      if (dir) { e.preventDefault(); return resizeBy(dir); }
      if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); return resetSize(); }
    }
    if (!pop) {
      if (k === 'ArrowDown' || k === 'ArrowUp' || k === 'Enter' || k === ' ' || k === 'Spacebar') { e.preventDefault(); return openList(); }
      if (k === 'Home' || k === 'End') { e.preventDefault(); return openList(k === 'Home' ? 0 : flat.length - 1); }
      if (k.length === 1 && !e.altKey) { const i = typeahead(k); openList(i >= 0 ? i : null); e.preventDefault?.(); }
      return;
    }
    if (k === 'ArrowDown') { e.preventDefault(); setActive(active + 1); }
    else if (k === 'ArrowUp') { e.preventDefault(); setActive(active - 1); }
    else if (k === 'Home') { e.preventDefault(); setActive(0); }
    else if (k === 'End') { e.preventDefault(); setActive(rows.length - 1); }
    else if (k === 'Enter' || k === ' ' || k === 'Spacebar') { e.preventDefault(); choose(active); }
    else if (k === 'Escape') { e.preventDefault(); e.stopPropagation?.(); close({focus: true}); }
    else if (k === 'Tab') close({focus: false});
    else if (k.length === 1 && !e.altKey) { e.preventDefault(); const i = typeahead(k); if (i >= 0) setActive(i); }
  });
  // Space on a button fires click on keyup in browsers; keydown already handled it, so swallow that click once.
  button.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Spacebar') e.preventDefault?.(); });
  return {open: openList, close, get isOpen() { return Boolean(pop); }};
}
