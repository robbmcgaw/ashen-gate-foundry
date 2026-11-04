/**
 * 0.58.0: the gallery viewer (lightbox) opened from the location card's thumbnails. Pure helpers (stepIndex, viewerHtml) and a small controller
 * that needs only a document, so it is tested with a fake one.
 *
 * Keys while it is open: Left / Right (and Up / Down, PageUp / PageDown) step through the images and wrap around, Home / End jump to the first / last,
 * Escape closes just the viewer (not the card under it), Tab stays inside the viewer. Clicking the dark backdrop closes it. Focus goes back to the
 * thumbnail that opened it. The items are plain data from buildCardView ({src, caption, gm}); nothing is read from anywhere else.
 */
import {esc} from './model.mjs';

/** The index a key moves to, or null when the key is not a viewer key. */
export function stepIndex(key, index, count) {
  if (!(count > 0)) return null;
  const i = Number.isInteger(index) ? Math.min(Math.max(index, 0), count - 1) : 0;
  switch (key) {
    case 'ArrowRight': case 'ArrowDown': case 'PageDown': return (i + 1) % count;
    case 'ArrowLeft': case 'ArrowUp': case 'PageUp': return (i - 1 + count) % count;
    case 'Home': return 0;
    case 'End': return count - 1;
    default: return null;
  }
}

const ICON_CLOSE = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13"/></svg>';
const ICON_PREV = '<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3L5 8l5 5"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3l5 5-5 5"/></svg>';

/** The viewer's inner HTML for items [{src, caption, gm}] at index (everything escaped). '' when there is nothing to show. */
export function viewerHtml(items, index = 0) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return '';
  const i = Math.min(Math.max(Number.isInteger(index) ? index : 0, 0), list.length - 1), it = list[i], many = list.length > 1;
  return `<div class="agl-viewer__bar"><span class="agl-viewer__count" aria-live="polite">Image ${i + 1} of ${list.length}${it.gm ? ' <span class="agl-card__gm">GM</span>' : ''}</span>
      <button type="button" class="agl-viewer__btn" data-vact="close" aria-label="Close viewer" data-tooltip="Close (Esc)">${ICON_CLOSE}</button></div>
    <div class="agl-viewer__stage">${many ? `<button type="button" class="agl-viewer__btn agl-viewer__nav" data-vact="prev" aria-label="Previous image" data-tooltip="Previous (Left arrow)">${ICON_PREV}</button>` : ''}
      <figure class="agl-viewer__fig"><img src="${esc(it.src)}" alt="${esc(it.caption || `Image ${i + 1} of ${list.length}`)}" decoding="async" draggable="false">
        <p class="agl-viewer__broken" role="status">This image could not be loaded.</p>
        ${it.caption ? `<figcaption class="agl-viewer__caption">${esc(it.caption)}</figcaption>` : ''}</figure>
      ${many ? `<button type="button" class="agl-viewer__btn agl-viewer__nav" data-vact="next" aria-label="Next image" data-tooltip="Next (Right arrow)">${ICON_NEXT}</button>` : ''}</div>`;
}

/**
 * One viewer per client. deps: {doc, win?}. open(items, index, {onClose}) shows it; close() hides it and calls onClose (so the card can put focus back).
 * Returns {open, close, isOpen, contains, index, element, onKey}.
 */
export function createGalleryViewer({doc}) {
  let el = null, items = [], at = 0, onClose = null;
  const bound = [];
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); bound.push(() => target.removeEventListener(type, fn, opts)); };
  const isOpen = () => !!el && !el.hidden;
  const draw = () => {
    el.innerHTML = viewerHtml(items, at);
    el.setAttribute('aria-label', `Image viewer, image ${at + 1} of ${items.length}`);
  };
  function show(next, keep) {
    at = next; draw();
    (el.querySelector(keep) ?? el.querySelector('[data-vact="close"]'))?.focus?.({preventScroll: true});
  }
  function close() {
    if (!isOpen()) return false;
    el.hidden = true; el.innerHTML = '';
    while (bound.length) bound.pop()();
    const cb = onClose; onClose = null; items = [];
    try { cb?.(at); } catch (err) { console.warn('ashen-gate-locations |', err); }
    return true;
  }
  function onKey(e) {
    if (!isOpen()) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') {
      const tabs = [...el.querySelectorAll('button')];
      if (!tabs.length) return;
      const first = tabs[0], last = tabs[tabs.length - 1], active = doc.activeElement;
      if (!el.contains(active)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
      e.stopPropagation();
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const next = stepIndex(e.key, at, items.length);
    if (next === null) return;
    e.preventDefault(); e.stopPropagation();
    if (next !== at) show(next, e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp' ? '[data-vact="prev"]' : e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown' ? '[data-vact="next"]' : '[data-vact="close"]');
  }
  function onClick(e) {
    if (e.target === el) return void close();
    const act = e.target?.closest?.('[data-vact]')?.dataset?.vact;
    if (act === 'close') close();
    else if (act === 'prev') show(stepIndex('ArrowLeft', at, items.length), '[data-vact="prev"]');
    else if (act === 'next') show(stepIndex('ArrowRight', at, items.length), '[data-vact="next"]');
  }
  function open(list, index = 0, opts = {}) {
    const clean = (Array.isArray(list) ? list : []).filter(x => x && typeof x.src === 'string' && x.src);
    if (!clean.length) return false;
    if (!el) {
      el = doc.createElement('div');
      el.className = 'ag-app agl-viewer';
      el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
      el.hidden = true;
      doc.body.append(el);
    }
    if (isOpen()) close();
    items = clean; onClose = typeof opts.onClose === 'function' ? opts.onClose : null;
    el.hidden = false;
    show(Math.min(Math.max(Number.isInteger(index) ? index : 0, 0), clean.length - 1), '[data-vact="close"]');
    on(doc, 'keydown', onKey, true);
    on(el, 'click', onClick);
    on(el, 'error', e => { if (e.target?.tagName === 'IMG') e.target.closest?.('.agl-viewer__fig')?.classList.add('is-broken'); }, true);
    return true;
  }
  return {open, close, onKey, get isOpen() { return isOpen(); }, get index() { return at; }, get element() { return el; }, contains: t => !!el && !el.hidden && el.contains(t)};
}
