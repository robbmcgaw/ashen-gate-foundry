/**
 * Re-positionable docks (Dock 0.2.0). The corner presets stay (the Dock settings pick the default corner); on top of that each person can move their own
 * dock: drag the handle, or focus it and use the arrow keys, or open its menu and pick a preset. The choice is remembered per user, per device and per
 * profile (player dock, GM dock) in this browser only, and never leaves it:
 *   localStorage  agm-player-dock-pos:<userId>   agm-gm-dock-pos:<userId>      value  {"corner":"bottom-left"}  or  {"x":120,"y":340}
 * A preset record ({corner}) overrides the corner setting for this person; free coordinates make the dock "custom". Resetting removes the record.
 *
 * Rules: clamped to the viewport on resize and whenever the sidebar or scene controls change (apply() runs then); released near a corner preset it snaps
 * to it; a saved position that is off-screen falls back to the preset (and is kept, so a larger window brings it back); scene controls docked under the dock
 * follow it (dock-controls.js reads the measured position); no animation at all under prefers-reduced-motion. Presentation only: nothing is written to Foundry.
 */
export const POSITION_KEY_PREFIX = Object.freeze({ player: 'agm-player-dock-pos:', gm: 'agm-gm-dock-pos:' });
export const CORNER_PRESETS = Object.freeze({ 'top-left': 'Top left', 'top-right': 'Top right', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right' });
export const MARGIN_PX = 8;
export const SNAP_PX = 64;
export const STEP_PX = 10;
export const BIG_STEP_PX = 50;
export const CLICK_SLOP_PX = 4;
/** At least this much of the dock must stay on screen on each axis, or the saved position counts as unreachable. */
export const MIN_VISIBLE_PX = 40;

const finite = n => typeof n === 'number' && Number.isFinite(n);

/** {corner} | {x, y} | null. Anything else (wrong type, NaN, unknown corner) is null and ignored; nothing is repaired. */
export function cleanPosition(raw) {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (typeof v.corner === 'string') return Object.hasOwn(CORNER_PRESETS, v.corner) ? { corner: v.corner } : null;
  if (finite(v.x) && finite(v.y)) return { x: Math.round(v.x), y: Math.round(v.y) };
  return null;
}
export function readPosition(storage, profile, userId) {
  try { const raw = storage?.getItem?.(`${POSITION_KEY_PREFIX[profile] ?? ''}${userId ?? ''}`); return raw ? cleanPosition(raw) : null; } catch { return null; }
}
export function writePosition(storage, profile, userId, pos) {
  try { storage?.setItem?.(`${POSITION_KEY_PREFIX[profile] ?? ''}${userId ?? ''}`, JSON.stringify(pos)); return true; } catch { return false; }
}
export function clearPosition(storage, profile, userId) {
  try { storage?.removeItem?.(`${POSITION_KEY_PREFIX[profile] ?? ''}${userId ?? ''}`); return true; } catch { return false; }
}

/** Keeps the whole dock inside the viewport (with a margin; a dock bigger than the viewport sticks to the top-left margin). */
export function clampPosition({ x, y }, size, viewport, margin = MARGIN_PX) {
  const maxX = Math.max(margin, viewport.w - size.w - margin), maxY = Math.max(margin, viewport.h - size.h - margin);
  return { x: Math.round(Math.min(maxX, Math.max(margin, x))), y: Math.round(Math.min(maxY, Math.max(margin, y))) };
}
/** Can the person still reach this dock? Needs MIN_VISIBLE_PX of it on screen on both axes. */
export function isReachable({ x, y }, size, viewport) {
  return x + size.w > MIN_VISIBLE_PX && y + size.h > MIN_VISIBLE_PX && x < viewport.w - MIN_VISIBLE_PX && y < viewport.h - MIN_VISIBLE_PX;
}
/** The preset whose measured top-left is within `threshold` px of the dragged dock's top-left, else null. `presetRects`: {corner: {left, top}}. */
export function snapTarget(rect, presetRects, threshold = SNAP_PX) {
  let best = null, bestD = Infinity;
  for (const [corner, r] of Object.entries(presetRects ?? {})) {
    if (!r || !finite(r.left) || !finite(r.top)) continue;
    const d = Math.hypot(rect.left - r.left, rect.top - r.top);
    if (d <= threshold && d < bestD) { best = corner; bestD = d; }
  }
  return best;
}
/** One arrow-key step from a rect's top-left. Shift makes it big. Unknown keys return null. */
export function nudge({ x, y }, key, big = false) {
  const n = big ? BIG_STEP_PX : STEP_PX;
  const d = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[key];
  return d ? { x: x + d[0], y: y + d[1] } : null;
}

const make = (doc, tag, attrs = {}, text = '') => { const el = doc.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); if (text) el.textContent = text; return el; };

/**
 * Wires one dock element. The element must contain the move handle button `[data-agm-dock="move"]` (dock-core.js builds it).
 * `getPreset()` is the corner the settings say. `onChange(corner)` runs after any move so the caller can re-measure the layout (docked controls).
 * Returns {apply, reset, setPosition, destroy, current}. Never throws.
 */
export function createDockPositioner({ doc, win = globalThis.window, dock, profile, userId, storage, getPreset, onChange = () => {}, noun = 'dock' }) {
  const handle = dock.querySelector?.('[data-agm-dock="move"]') ?? null;
  const vp = () => ({ w: Number(win?.innerWidth) || 0, h: Number(win?.innerHeight) || 0 });
  const rectOf = () => { try { const r = dock.getBoundingClientRect?.(); return r && finite(r.left) ? r : null; } catch { return null; } };
  // Scene controls docked under the dock travel with it, so they count toward its height when keeping the pair on screen.
  const underHeight = () => {
    try {
      if (!doc?.body?.classList?.contains?.('agm-controls-docked')) return 0;
      const v = Number.parseFloat(doc.documentElement?.style?.getPropertyValue?.('--agm-controls-h'));
      return Number.isFinite(v) && v > 0 ? v + MARGIN_PX : 0;
    } catch { return 0; }
  };
  const sizeOf = () => { const r = rectOf(); return r ? { w: r.width, h: r.height + underHeight() } : null; };
  const reduced = () => { try { return Boolean(win?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches); } catch { return true; } };
  let dragging = null, menu = null, menuOpen = false, effective = null, suppressClick = false;

  function clearInline() { for (const p of ['left', 'top', 'right', 'bottom']) { try { dock.style?.removeProperty?.(p); } catch { /* none */ } } dock.removeAttribute?.('data-menu-side'); dock.removeAttribute?.('data-menu-v'); }
  function setCorner(corner) { clearInline(); dock.setAttribute('data-corner', corner); effective = corner; }
  function setCustom(pos) {
    const size = sizeOf(), v = vp();
    clearInline();
    dock.setAttribute('data-corner', 'custom');
    dock.style?.setProperty?.('left', `${pos.x}px`); dock.style?.setProperty?.('top', `${pos.y}px`);
    dock.style?.setProperty?.('right', 'auto'); dock.style?.setProperty?.('bottom', 'auto');
    if (size && v.w) {
      dock.setAttribute('data-menu-side', pos.x + size.w / 2 > v.w / 2 ? 'left' : 'right');
      dock.setAttribute('data-menu-v', pos.y + size.h / 2 > v.h / 2 ? 'up' : 'down');
    }
    effective = 'custom';
  }
  const presetFor = () => { const c = getPreset?.(); return Object.hasOwn(CORNER_PRESETS, c) ? c : 'top-left'; };

  /** Puts the dock where this person wants it, or at the preset. Returns the corner in force ('custom' for free coordinates). */
  function apply() {
    try {
      const rec = readPosition(storage, profile, userId);
      if (rec?.corner) { setCorner(rec.corner); return effective; }
      if (rec && finite(rec.x)) {
        // Measure at the preset first so a size is known even on the first draw.
        if (!sizeOf() || sizeOf().w === 0) { setCorner(presetFor()); }
        const size = sizeOf(), v = vp();
        if (size && size.w > 0 && v.w > 0 && isReachable(rec, size, v)) { setCustom(clampPosition(rec, size, v)); return effective; }
      }
      setCorner(presetFor());
    } catch (error) { console.warn('[ashen-gate-dock] Dock position not applied', error); try { setCorner('top-left'); } catch { /* nothing */ } }
    return effective;
  }
  const changed = () => { try { onChange(effective); } catch { /* the layout catches up on the next render */ } };

  function presetRects() {
    const out = {}, keep = { corner: dock.getAttribute('data-corner'), left: dock.style?.getPropertyValue?.('left'), top: dock.style?.getPropertyValue?.('top') };
    try {
      for (const corner of Object.keys(CORNER_PRESETS)) {
        clearInline(); dock.setAttribute('data-corner', corner);
        const r = rectOf(); if (r) out[corner] = { left: r.left, top: r.top };
      }
    } finally { dock.setAttribute('data-corner', keep.corner ?? 'top-left'); if (keep.corner === 'custom') { dock.style?.setProperty?.('left', keep.left); dock.style?.setProperty?.('top', keep.top); } }
    return out;
  }
  const settle = () => { if (!reduced()) { dock.classList?.add?.('agm-dock--settling'); win?.setTimeout?.(() => dock.classList?.remove?.('agm-dock--settling'), 200); } };

  function setPosition(pos) {
    const clean = cleanPosition(pos);
    if (!clean) return false;
    if (clean.corner) { writePosition(storage, profile, userId, clean); settle(); setCorner(clean.corner); }
    else {
      const size = sizeOf(), v = vp();
      const at = size && v.w ? clampPosition(clean, size, v) : clean;
      writePosition(storage, profile, userId, at); setCustom(at);
    }
    changed();
    return true;
  }
  function reset() { clearPosition(storage, profile, userId); settle(); setCorner(presetFor()); changed(); return effective; }
  const here = () => { const r = rectOf(); return r ? { x: Math.round(r.left), y: Math.round(r.top) } : { x: MARGIN_PX, y: MARGIN_PX }; };

  // ---- drag
  function onDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    const r = rectOf(); if (!r) return;
    dragging = { id: event.pointerId, sx: event.clientX, sy: event.clientY, left: r.left, top: r.top, moved: false };
    try { handle.setPointerCapture?.(event.pointerId); } catch { /* the move events still arrive */ }
  }
  function onMove(event) {
    if (!dragging || (event.pointerId !== undefined && event.pointerId !== dragging.id)) return;
    const dx = event.clientX - dragging.sx, dy = event.clientY - dragging.sy;
    if (!dragging.moved && Math.hypot(dx, dy) < CLICK_SLOP_PX) return;
    dragging.moved = true;
    closeMenu();
    const size = sizeOf(), v = vp();
    const pos = clampPosition({ x: dragging.left + dx, y: dragging.top + dy }, size ?? { w: 0, h: 0 }, v);
    setCustom(pos); dragging.last = pos;
    changed();
  }
  function onUp(event) {
    if (!dragging) return;
    const d = dragging; dragging = null;
    try { handle.releasePointerCapture?.(d.id); } catch { /* released already */ }
    if (!d.moved) return;
    suppressClick = true; win?.setTimeout?.(() => { suppressClick = false; }, 0);
    const pos = d.last ?? here();
    const target = snapTarget({ left: pos.x, top: pos.y }, presetRects());
    if (target) setPosition({ corner: target }); else setPosition(pos);
  }
  // ---- keyboard on the handle: arrows nudge (Shift = big step); Enter / Space / click opens the menu
  function onKey(event) {
    if (menuOpen) { if (event.key === 'Escape') { event.preventDefault?.(); closeMenu(true); } return; }
    const step = nudge(here(), event.key, event.shiftKey === true);
    if (!step) return;
    event.preventDefault?.();
    setPosition(step);
  }
  // ---- menu
  function buildMenu() {
    menu = make(doc, 'div', { class: 'agm-dock__menu agm-dock__movemenu', role: 'menu', 'aria-label': `Move the ${noun}`, 'data-agm-movemenu': '' });
    menu.hidden = true;
    const item = (label, action, icon) => {
      const b = make(doc, 'button', { type: 'button', role: 'menuitem', class: 'ag-btn ag-btn--ghost agm-dock__item', 'data-agm-move': action, tabindex: '-1' });
      b.append(make(doc, 'i', { class: icon, 'aria-hidden': 'true' }), make(doc, 'span', {}, label));
      b.addEventListener('click', event => { event.preventDefault?.(); closeMenu(true); if (action === 'reset') reset(); else setPosition({ corner: action }); });
      return b;
    };
    for (const [corner, label] of Object.entries(CORNER_PRESETS)) menu.append(item(label, corner, 'fa-solid fa-arrows-to-dot'));
    menu.append(item('Reset position', 'reset', 'fa-solid fa-rotate-left'));
    menu.addEventListener('keydown', event => {
      const items = [...menu.querySelectorAll('[role="menuitem"]')], at = items.indexOf(doc.activeElement);
      const go = i => { event.preventDefault?.(); items[(i + items.length) % items.length]?.focus?.(); };
      if (event.key === 'ArrowDown') go(at + 1); else if (event.key === 'ArrowUp') go(at < 0 ? -1 : at - 1);
      else if (event.key === 'Home') go(0); else if (event.key === 'End') go(-1);
      else if (event.key === 'Escape') { event.preventDefault?.(); event.stopPropagation?.(); closeMenu(true); } else if (event.key === 'Tab') closeMenu();
    });
    dock.append(menu);
  }
  function openMenu() { if (!menu) buildMenu(); menu.hidden = false; menuOpen = true; handle.setAttribute('aria-expanded', 'true'); menu.querySelector('[role="menuitem"]')?.focus?.(); }
  function closeMenu(refocus = false) { if (!menu || !menuOpen) return; menu.hidden = true; menuOpen = false; handle.setAttribute('aria-expanded', 'false'); if (refocus) handle.focus?.(); }
  const onClick = event => { event.preventDefault?.(); if (suppressClick) return; if (menuOpen) closeMenu(true); else openMenu(); };
  const onOutside = event => { if (menuOpen && !dock.contains(event.target)) closeMenu(); };

  // ---- viewport
  const onResize = () => { apply(); changed(); };
  if (handle) {
    handle.addEventListener('pointerdown', onDown); handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp); handle.addEventListener('pointercancel', onUp);
    handle.addEventListener('keydown', onKey); handle.addEventListener('click', onClick);
  }
  doc?.addEventListener?.('click', onOutside, true);
  win?.addEventListener?.('resize', onResize);
  return {
    apply, reset, setPosition, closeMenu, get current() { return effective; }, get menuOpen() { return menuOpen; },
    destroy() { doc?.removeEventListener?.('click', onOutside, true); win?.removeEventListener?.('resize', onResize); }
  };
}
