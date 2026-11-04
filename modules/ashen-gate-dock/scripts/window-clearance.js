/**
 * Window clearance (Dock 0.2.7): Foundry windows never sit under a dock. The GM dock (and the player dock) float above windows, so a window opened
 * or dragged to the dock's edge had its title bar and buttons hidden under it. The rule is applied to every framed window, for the GM dock and the
 * player dock alike, collapsed (a small handle) or expanded, wherever the person has moved the dock to: when a window overlaps a dock it is moved
 * the shortest way to the nearest side of the dock that fits on screen (right, left, below or above); when no side fits, the window is made
 * narrower, and when even that cannot give it room, it is left where it is (nothing is ever resized below a usable minimum or sent off screen).
 *
 * When it runs (all debounced; nothing is patched): a window renders (checked again a moment later, once it has settled), a window is placed by the
 * pop-out memory (`ag-dock.windowPlaced` hook), a pointer is released (the end of a window drag or resize, or of a dock drag), a click (the
 * dock's Minimize / position menu), an arrow key is released (the dock moved with the keyboard), and the browser window is resized.
 * A window only moves when it actually overlaps a dock, so a window that is clear is never touched. Presentation only: no document, setting or flag
 * is written. Foundry's own `setPosition` does the move; every Foundry call is feature-detected and wrapped, and nothing here throws.
 */
export const DOCK_IDS = Object.freeze(['agm-gm-dock', 'agm-player-dock']);
export const GAP_PX = 8;
export const MIN_WINDOW_WIDTH = 240;
export const SETTLE_MS = 60;
export const LATE_MS = 400;
export const PLACED_HOOK = 'ag-dock.windowPlaced';

const finite = n => typeof n === 'number' && Number.isFinite(n);
const sides = r => ({ left: r.left, top: r.top, right: finite(r.right) ? r.right : r.left + r.width, bottom: finite(r.bottom) ? r.bottom : r.top + r.height });

/** Do two rectangles ({left, top, width, height}) share any area? Touching edges do not count. */
export function overlaps(a, b) {
  const p = sides(a), q = sides(b);
  return p.left < q.right && p.right > q.left && p.top < q.bottom && p.bottom > q.top;
}

/**
 * How far to move (and, when it cannot fit otherwise, narrow) a window so it clears every obstacle. Rectangles are in viewport pixels.
 * Returns {dx, dy, dw} (dw <= 0) or null when nothing needs to change or nothing can be done. The shortest move to a side that keeps the window
 * fully on screen wins (a tie goes to the sideways move); a window that fits on no side is narrowed (kept at least `minWidth` wide) to sit right
 * or left of the obstacle.
 */
export function planClearance(rect, obstacles, viewport, { gap = GAP_PX, minWidth = MIN_WINDOW_WIDTH } = {}) {
  if (!rect || !finite(rect.left) || !finite(rect.top) || !finite(rect.width) || !finite(rect.height) || rect.width <= 0 || rect.height <= 0) return null;
  const vw = viewport?.width, vh = viewport?.height;
  if (!finite(vw) || !finite(vh) || vw <= 0 || vh <= 0) return null;
  let cur = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
  let dx = 0, dy = 0, dw = 0;
  const list = (obstacles ?? []).filter(o => o && finite(o.left) && finite(o.top) && finite(o.width) && finite(o.height) && o.width > 0 && o.height > 0);
  for (let pass = 0; pass <= list.length; pass++) {
    const hit = list.find(o => overlaps(cur, o));
    if (!hit) break;
    const o = sides(hit), w = cur.width, h = cur.height;
    const moves = [
      { dx: o.right + gap - cur.left, dy: 0, ok: o.right + gap + w <= vw },
      { dx: o.left - gap - w - cur.left, dy: 0, ok: o.left - gap - w >= 0 },
      { dx: 0, dy: o.bottom + gap - cur.top, ok: o.bottom + gap + h <= vh },
      { dx: 0, dy: o.top - gap - h - cur.top, ok: o.top - gap - h >= 0 }
    ].filter(m => m.ok).sort((a, b) => (Math.abs(a.dx) + Math.abs(a.dy)) - (Math.abs(b.dx) + Math.abs(b.dy)));
    let step = moves[0] ?? null;
    if (!step) {
      // No side fits at full size: narrow the window and put it beside the obstacle, whichever side leaves more room.
      const rightRoom = vw - (o.right + gap), leftRoom = o.left - gap;
      const best = Math.max(rightRoom, leftRoom);
      if (best < minWidth) return dx || dy || dw ? { dx, dy, dw } : null;
      if (rightRoom >= leftRoom) step = { dx: o.right + gap - cur.left, dy: 0, dw: rightRoom - w };
      else step = { dx: -cur.left, dy: 0, dw: leftRoom - w };
    }
    const sw = step.dw ?? 0;
    dx += step.dx; dy += step.dy; dw += sw;
    cur = { left: cur.left + step.dx, top: cur.top + step.dy, width: cur.width + sw, height: cur.height };
  }
  if (!dx && !dy && !dw) return null;
  return { dx: Math.round(dx), dy: Math.round(dy), dw: Math.round(dw) };
}

const elementOf = app => { try { const el = app?.element; return el && !el.getBoundingClientRect && el[0] ? el[0] : el; } catch { return null; } };
const isWindow = app => Boolean(app) && typeof app === 'object' && typeof app.setPosition === 'function' && app.hasFrame !== false && finite(app.position?.left) && finite(app.position?.top);

export function createWindowClearance({
  doc = globalThis.document, win = globalThis.window, hooks = globalThis.Hooks,
  getInstances = () => {
    const out = [];
    try { const m = globalThis.foundry?.applications?.instances; if (m) out.push(...(typeof m.values === 'function' ? m.values() : Object.values(m))); } catch { /* none */ }
    try { const w = globalThis.ui?.windows; if (w) out.push(...Object.values(w)); } catch { /* none */ }
    return out;
  },
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id)
} = {}) {
  const timers = new Map();
  const viewport = () => ({ width: Number(win?.innerWidth) || 0, height: Number(win?.innerHeight) || 0 });
  /** The docks that are on screen right now, collapsed or expanded, as measured. */
  function obstacles() {
    const out = [];
    for (const id of DOCK_IDS) {
      try {
        const el = doc?.getElementById?.(id);
        if (!el || el.hidden) continue;
        const r = el.getBoundingClientRect?.();
        if (r && finite(r.left) && finite(r.top) && r.width > 0 && r.height > 0) out.push({ left: r.left, top: r.top, width: r.width, height: r.height });
      } catch { /* this dock is not measured */ }
    }
    return out;
  }
  /** Moves every window that overlaps a dock. Returns how many were moved. */
  function check() {
    let moved = 0;
    try {
      const docks = obstacles();
      if (!docks.length) return 0;
      const seen = new Set();
      for (const app of getInstances()) {
        try {
          if (!isWindow(app) || seen.has(app)) continue;
          seen.add(app);
          const el = elementOf(app), r = el?.getBoundingClientRect?.();
          if (!r || !finite(r.left)) continue;
          const plan = planClearance({ left: r.left, top: r.top, width: r.width, height: r.height }, docks, viewport());
          if (!plan) continue;
          // The window's own coordinates may be scaled (interface scale): convert the viewport distance back into them.
          const scale = el.offsetWidth > 0 && r.width > 0 ? r.width / el.offsetWidth : 1;
          const next = { left: Math.round(app.position.left + plan.dx / scale), top: Math.round(app.position.top + plan.dy / scale) };
          if (plan.dw && finite(app.position.width)) next.width = Math.max(1, Math.round(app.position.width + plan.dw / scale));
          app.setPosition(next);
          moved++;
        } catch { /* this window stays where it is */ }
      }
    } catch { /* never throw */ }
    return moved;
  }
  function schedule(delays = [SETTLE_MS]) {
    for (const ms of delays) {
      try {
        if (timers.has(ms)) clearTimer(timers.get(ms));
        timers.set(ms, setTimer(() => { timers.delete(ms); check(); }, ms));
      } catch { /* the next event checks again */ }
    }
  }
  const onRender = () => schedule([SETTLE_MS, LATE_MS]);
  const onActivity = () => schedule([SETTLE_MS]);
  const onKey = event => { if (typeof event?.key === 'string' && event.key.startsWith('Arrow')) schedule([SETTLE_MS]); };
  const hookIds = [];
  for (const name of ['renderApplicationV2', 'renderApplication', PLACED_HOOK]) { try { const id = hooks?.on?.(name, onRender); if (id !== undefined) hookIds.push([name, id]); } catch { /* no hook */ } }
  try { doc?.addEventListener?.('pointerup', onActivity, true); doc?.addEventListener?.('click', onActivity, true); doc?.addEventListener?.('keyup', onKey, true); } catch { /* optional */ }
  try { win?.addEventListener?.('resize', onActivity); } catch { /* optional */ }
  return {
    check, schedule, obstacles,
    stop() {
      for (const [name, id] of hookIds.splice(0)) { try { hooks?.off?.(name, id); } catch { /* gone */ } }
      try { doc?.removeEventListener?.('pointerup', onActivity, true); doc?.removeEventListener?.('click', onActivity, true); doc?.removeEventListener?.('keyup', onKey, true); win?.removeEventListener?.('resize', onActivity); } catch { /* gone */ }
      for (const id of timers.values()) { try { clearTimer(id); } catch { /* gone */ } }
      timers.clear();
    }
  };
}

/** Wires the clearance for `installChrome`: returns the stop function. */
export function installWindowClearance(options = {}) {
  const clearance = createWindowClearance(options);
  const stop = () => clearance.stop();
  stop.check = clearance.check;
  return stop;
}
