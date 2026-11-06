/**
 * Keeps keyboard focus on the same control across a re-render (guidelines: focus stays where it was, B12).
 * `focusSelector(el, root)` describes the focused control by what is stable about it (its id, or its tag and data-* attributes) and
 * returns a selector only when that selector finds exactly that one control in `root`; otherwise null (nothing is guessed).
 * `restoreFocus(root, selector)` focuses the control the selector finds in the new render. Pure DOM reads; no state.
 */
const esc = value => (globalThis.CSS?.escape ? globalThis.CSS.escape(value) : String(value).replace(/["\\]/g, '\\$&'));
const SKIP = new Set(['data-tooltip', 'data-tooltip-direction', 'data-tooltip-class']);

export function focusSelector(el, root) {
  if (!el || !root?.querySelectorAll || !el.tagName) return null;
  const tag = String(el.tagName).toLowerCase();
  const attrs = [...(el.attributes ?? [])].filter(a => a.name.startsWith('data-') && !SKIP.has(a.name));
  const candidates = [];
  if (el.id) candidates.push(`#${esc(el.id)}`);
  if (attrs.length) candidates.push(`${tag}${attrs.map(a => `[${a.name}="${esc(a.value)}"]`).join('')}`);
  for (const selector of candidates) {
    let found;
    try { found = root.querySelectorAll(selector); } catch { continue; }
    if (found.length === 1 && found[0] === el) return selector;
  }
  return null;
}

export function restoreFocus(root, selector) {
  if (!selector || !root?.querySelector) return false;
  let target;
  try { target = root.querySelector(selector); } catch { return false; }
  if (!target || typeof target.focus !== 'function' || target.disabled) return false;
  target.focus({preventScroll: true});
  return true;
}
