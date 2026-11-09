/**
 * 0.57.0: the location card that opens when a pin is double-clicked (setting "Double-clicking a pin opens").
 *
 * createPinCard(deps) keeps one non-modal card on screen. Pins are canvas objects with no DOM node, so the card is placed from the note's position
 * through the stage transform and follows it on canvasPan and window resize. Pointer events exist only on the card, never on the canvas.
 * What the card shows comes only from buildCardView (card-view.mjs). deps are injected so the open/close rules run in tests with a small fake document.
 *
 * deps: {doc, win, canvas(), isGM(), read(ref) -> player view | GM record | null, canOpenCodex(), openCodex(ref), label(), resolveSceneArt(uuid), notify?(text),
 *   travelCount?(ref) -> scenes this user may travel to, travel?(ref) (0.59.0: the card's Travel button, the Codex's own travel)}
 */
import {createGalleryViewer} from './gallery-viewer.mjs';
import {buildCardView, cardHtml, placeCard, cardSize, safeArea, pinBox, pinOnScreen, pointInBox, closeReturnsFocus, AVOID_SELECTORS, CARD_MARGIN} from './card-view.mjs';

export function createPinCard(deps) {
  const {doc, win} = deps;
  const viewer = deps.viewer ?? createGalleryViewer({doc});
  let lastView = null;           // the view last drawn (its gallery feeds the viewer)
  let el = null;                 // the card element, created on first open
  let current = null;            // {ref, note, gmView}
  let raf = 0;
  const listeners = [], bound = [];   // the card's own listeners, and the document/window ones that exist only while it is open
  const on = (target, type, fn, opts, into = listeners) => { target.addEventListener(type, fn, opts); into.push(() => target.removeEventListener(type, fn, opts)); };

  const board = () => deps.canvas()?.app?.view ?? null;
  const origin = () => { const r = board()?.getBoundingClientRect?.(); return {left: r?.left ?? 0, top: r?.top ?? 0, width: r?.width ?? win.innerWidth, height: r?.height ?? win.innerHeight}; };
  const boxOf = () => (current?.note ? pinBox(current.note, deps.canvas()?.stage?.worldTransform, origin()) : null);

  const travelCountOf = ref => { try { return typeof deps.travel === 'function' ? Number(deps.travelCount?.(ref)) || 0 : 0; } catch { return 0; } };
  const viewFor = () => {
    if (!current) return null;
    const record = deps.read(current.ref);
    if (!record) return null;
    return buildCardView({isGM: deps.isGM()}, record, {gmView: current.gmView, canOpenCodex: deps.canOpenCodex(), label: deps.label?.() ?? '', resolveSceneArt: deps.resolveSceneArt, travel: travelCountOf(current.ref)});
  };

  function ensureEl() {
    if (el) return el;
    el = doc.createElement('section');
    el.className = 'ag-app agl-card';
    el.setAttribute('role', 'dialog');
    el.setAttribute('tabindex', '-1');
    el.hidden = true;
    doc.body.append(el);
    on(el, 'click', onClick);
    on(el, 'error', e => { // a banner image that fails to load becomes the plain header
      if (e.target?.tagName === 'IMG') e.target.closest?.('.agl-card__banner')?.classList.add('agl-card__banner--none');
    }, true);
    return el;
  }

  function onClick(e) {
    const act = e.target?.closest?.('[data-act]')?.dataset?.act;
    if (act === 'close') close('button');
    else if (act === 'gmview' && current) { current.gmView = !current.gmView; render(); el.querySelector('[data-act="gmview"]')?.focus?.({preventScroll: true}); }
    else if (act === 'photo' && current) openPhoto(Number(e.target.closest('[data-act="photo"]').dataset.i));
    // 0.59.0: Travel views the place's scene for this user only; the scene change tears the canvas down, which closes the card.
    else if (act === 'travel' && current) Promise.resolve(deps.travel(current.ref)).catch(err => console.warn('ashen-gate-locations |', err));
    else if (act === 'codex' && current) { const ref = current.ref; close('button', {focus: false}); Promise.resolve(deps.openCodex(ref)).catch(err => console.warn('ashen-gate-locations |', err)); }
  }

  /** Opens the viewer on the card's gallery; Esc or its close button puts focus back on that thumbnail. */
  function openPhoto(i) {
    const items = lastView?.gallery ?? [];
    if (!items.length) return;
    viewer.open(items, i, {onClose: at => el?.querySelector?.(`[data-act="photo"][data-i="${at}"]`)?.focus?.({preventScroll: true})});
  }

  function render() {
    const view = viewFor();
    // An image taken away while the viewer shows it (hidden, unpublished, removed) closes the viewer; unrelated updates leave it open.
    if (viewer.isOpen && (view?.gallery ?? []).map(g => g.src).join('\n') !== (lastView?.gallery ?? []).map(g => g.src).join('\n')) viewer.close();
    lastView = view;
    if (!view) { close('gone'); return false; }
    const scroller = el.querySelector('.agl-card__scroll'), top = scroller?.scrollTop ?? 0;
    el.setAttribute('aria-label', `Location card: ${view.name}`);
    el.innerHTML = cardHtml(view);
    const next = el.querySelector('.agl-card__scroll'); if (next && top) next.scrollTop = top;
    place();
    return true;
  }

  /** Puts the card beside the pin inside the safe area, or closes it when the pin has left the screen. */
  function place() {
    if (!current || !el || el.hidden) return;
    const box = boxOf(), o = origin();
    if (!box) return;
    const rel = {l: box.l - o.left, t: box.t - o.top, r: box.r - o.left, b: box.b - o.top};
    if (!pinOnScreen(rel, o)) { close('offscreen'); return; }
    const rects = [];
    for (const sel of AVOID_SELECTORS) for (const n of doc.querySelectorAll?.(sel) ?? []) { const r = n.getBoundingClientRect?.(); if (r) rects.push({left: r.left - o.left, top: r.top - o.top, right: r.right - o.left, bottom: r.bottom - o.top}); }
    const area = safeArea({width: o.width, height: o.height}, rects, {margin: CARD_MARGIN});
    const size = cardSize(area);
    el.style.width = `${size.w}px`; el.style.maxHeight = `${size.maxH}px`;
    const spot = placeCard({pin: rel, size: {w: size.w, h: Math.min(el.offsetHeight || size.maxH, size.maxH)}, area});
    el.style.left = `${Math.round(spot.x + o.left)}px`; el.style.top = `${Math.round(spot.y + o.top)}px`;
    el.dataset.side = spot.side;
  }
  const follow = () => { if (!current) return; win.cancelAnimationFrame?.(raf); raf = win.requestAnimationFrame ? win.requestAnimationFrame(place) : (place(), 0); };

  function focusBoard() {
    try { const b = board(); if (b) { if (!b.hasAttribute('tabindex')) b.setAttribute('tabindex', '-1'); b.focus({preventScroll: true}); } } catch { /* nothing to focus */ }
  }

  function open(note, ref) {
    if (current?.note !== note) current = {ref, note, gmView: false}; else current.ref = ref;
    ensureEl();
    if (!viewFor()) { current = null; return false; }
    el.hidden = false;
    if (!render()) return false;
    bind();
    el.focus({preventScroll: true});
    return true;
  }

  function close(reason = 'button', {focus} = {}) {
    if (!current && (!el || el.hidden)) return false;
    current = null; lastView = null;
    viewer.close?.();
    if (el) { el.hidden = true; el.innerHTML = ''; }
    unbind();
    if (focus ?? closeReturnsFocus(reason)) focusBoard();
    return true;
  }

  /** Double-click on a pin: opens its card, or closes it when this pin's card is already open. Returns 'opened' | 'closed' | 'none'. */
  function toggle(note, ref) {
    if (current && (current.note === note || current.ref === ref)) { close('again'); return 'closed'; }
    return open(note, ref) ? 'opened' : 'none';
  }

  // Closing paths other than the card's own buttons.
  const isEditable = t => !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
  function onKey(e) {
    if (viewer.isOpen) return;     // the viewer handles its own keys (Esc closes it, not the card)
    if (e.key !== 'Escape' || !current) return;
    if (isEditable(e.target) && !el.contains(e.target)) return;
    e.preventDefault(); e.stopPropagation();
    close('escape');
  }
  function onPointerDown(e) {
    if (!current || el.contains(e.target) || viewer.isOpen) return;
    const box = boxOf();
    if (box && pointInBox(e.clientX, e.clientY, box, 2)) return; // a press on the open pin is the start of double-clicking it again
    close('outside');
  }
  function bind() {
    if (bound.length) return;
    on(doc, 'keydown', onKey, true, bound);
    on(doc, 'pointerdown', onPointerDown, true, bound);
    on(win, 'resize', follow, undefined, bound);
  }
  function unbind() { while (bound.length) bound.pop()(); }

  return {
    toggle, open, close, follow, refresh: () => { if (current && !el.hidden) render(); },
    /** Test and hook access. */
    get isOpen() { return !!current; }, get viewer() { return viewer; }, get ref() { return current?.ref ?? null; }, get note() { return current?.note ?? null; }, get element() { return el; }, onKey, onPointerDown,
    destroy() { close('gone'); while (listeners.length) listeners.pop()(); el?.remove?.(); el = null; }
  };
}
