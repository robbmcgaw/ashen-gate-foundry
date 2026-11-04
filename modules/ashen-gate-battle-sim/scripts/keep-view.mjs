/**
 * Keeps the reader's place when the window redraws: the scroll position of every element marked data-keep="name" and the
 * focused control. Plain DOM calls only, so it is tested with stand-in elements.
 */
const ATTRS = ['data-bind', 'data-action', 'data-token', 'data-speed', 'data-view', 'data-tab', 'data-scene'];
const esc = s => (globalThis.CSS?.escape ? globalThis.CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'));

/** A selector that finds the same control after a redraw, or null. */
export function focusSelector(el) {
  if (!el?.getAttribute) return null;
  const id = el.getAttribute('id');
  if (id) return `#${esc(id)}`;
  const found = ATTRS.filter(a => el.getAttribute(a) !== null && el.getAttribute(a) !== undefined);
  if (!found.length) return null;
  return `${String(el.tagName ?? '').toLowerCase()}${found.map(a => `[${a}="${esc(el.getAttribute(a))}"]`).join('')}`;
}

export function capture(content, active = globalThis.document?.activeElement) {
  const scroll = {};
  for (const el of content.querySelectorAll('[data-keep]')) scroll[el.getAttribute('data-keep')] = {top: el.scrollTop || 0, left: el.scrollLeft || 0};
  const focus = active && content.contains?.(active) ? focusSelector(active) : null;
  const caret = focus && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  return {scroll, focus, caret};
}

export function restore(content, snap) {
  for (const el of content.querySelectorAll('[data-keep]')) {
    const s = snap.scroll[el.getAttribute('data-keep')];
    if (s) { el.scrollTop = s.top; el.scrollLeft = s.left; }
  }
  if (snap.focus) {
    const next = content.querySelector(snap.focus);
    try { next?.focus({preventScroll: true}); if (next && snap.caret) next.setSelectionRange?.(...snap.caret); } catch { /* focus stays where it lands */ }
  }
}
