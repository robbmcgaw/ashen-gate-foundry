/**
 * Codex folder tree drawing and wiring (0.55.0 for Things; 0.63.0 People uses it too, so both tabs fold, look and answer the keyboard the same way).
 * Shared by the GM's lists and the players' cards.
 * Pure strings plus small DOM binders; the Things pane (things-ui.mjs) owns the data, the dialogs and render().
 *
 * Markup: nested lists. Each folder (and each tab section in "All") is a disclosure: a <button aria-expanded> that opens or closes its body IN PLACE (no
 * re-render, so the scroll position and focus stay put) and remembers the choice per user. Arrow keys move between the buttons; Left and Right close and open.
 * Dragging a Thing (or a folder) onto a folder, tab section or the top of the list moves it; every drag has a button alternative (Move to…) in the pane.
 */
import {esc} from './model.mjs';

export const DRAG_THING = 'AshenGateThing';
export const DRAG_FOLDER = 'AshenGateThingFolder';
export const openKey = id => `thopen:${id}`;
/** 0.63.0: the class of a tree's outer box (it was .agl-tree, which the Places tree also uses, so Places picked up the Things gap and minimum height). */
export const TREE_CLASS = 'agl-ttree';
const KEYS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End']);

/**
 * One folder or tab section.
 * o: {isOpen(id) -> boolean, itemsHtml(node) -> html, tools?(node) -> html (buttons beside the name), nameHtml?(node) -> html, dropAttrs?(node) -> attributes, dragAttrs?(node) -> attributes,
 *     action? (the toggle's data-action, default 'thing-fold'; People pass 'people-fold'), noun? ([one, many], default ['thing', 'things'])}
 */
export function nodeHtml(n, o) {
  const open = o.isOpen(n.id);
  const icon = n.kind === 'tab' ? 'fa-layer-group' : 'fa-folder';
  const [one, many] = o.noun ?? ['thing', 'things'];
  const label = `${n.kind === 'tab' ? 'Tab' : 'Folder'} ${n.name}, ${n.total} ${n.total === 1 ? one : many}`;
  return `<li class="agl-tnode agl-tnode--${n.kind}" data-node="${esc(n.id)}" ${o.dropAttrs?.(n) ?? ''}>
    <div class="agl-thead" ${o.dragAttrs?.(n) ?? ''}>
      <button type="button" class="agl-ttoggle agl-tnav" data-action="${esc(o.action ?? 'thing-fold')}" data-tree-fold data-node="${esc(n.id)}" aria-expanded="${open}" aria-label="${esc(label)}">
        <i class="fa-solid ${open ? 'fa-chevron-down' : 'fa-chevron-right'}" aria-hidden="true"></i><i class="fa-solid ${icon}" aria-hidden="true"></i>
        <span class="agl-tname">${o.nameHtml ? o.nameHtml(n) : esc(n.name)}</span><span class="agl-count ag-fold__count">${n.total}</span></button>${o.tools?.(n) ?? ''}</div>
    <div class="agl-tbody"${open ? '' : ' hidden'}>${o.itemsHtml(n)}${n.children.length ? `<ul class="agl-tlist">${n.children.map(c => nodeHtml(c, o)).join('')}</ul>` : ''}</div></li>`;
}
/** A tree's outer box: the arrow keys work inside it. `attrs` adds attributes (drop targets). */
export const treeBoxHtml = (inner, attrs = '') => `<div class="${TREE_CLASS}"${attrs ? ` ${attrs}` : ''}>${inner}</div>`;
/** The top of a tree: the items that sit at the root, then the folders and tab sections. */
export function treeHtml(root, o) {
  return `${root.items.length || o.alwaysItems ? o.itemsHtml(root) : ''}${root.children.length ? `<ul class="agl-tlist agl-tlist--root">${root.children.map(c => nodeHtml(c, o)).join('')}</ul>` : ''}`;
}
/** Total of things in a node that are Revealed or Unidentified and so on is left to the caller; this only counts what the tree holds. */
export const treeCount = root => root.total ?? 0;

/** Opens or closes one disclosure in place and remembers it. `state` is a uiState. Returns the new open state. */
export function toggleNode(button, state, force) {
  const body = button.closest('.agl-tnode')?.querySelector(':scope > .agl-tbody');
  const open = typeof force === 'boolean' ? force : button.getAttribute('aria-expanded') !== 'true';
  button.setAttribute('aria-expanded', String(open));
  if (body) body.hidden = !open;
  const chev = button.querySelector('.fa-chevron-down, .fa-chevron-right');
  if (chev) { chev.classList.toggle('fa-chevron-down', open); chev.classList.toggle('fa-chevron-right', !open); }
  try { if (button.dataset.node) state?.set(openKey(button.dataset.node), open); } catch { /* the view keeps its state */ }
  return open;
}
/** The focusable controls of a tree in reading order, skipping anything inside a closed folder. */
export const navControls = root => [...(root?.querySelectorAll?.('.agl-tnav') ?? [])].filter(el => !el.closest('[hidden]'));

/**
 * Arrow-key navigation for a tree. Down/Up: next/previous control. Home/End: first/last. Right: open a closed folder (or step into it); Left: close an open
 * folder (or step out to its parent). Does nothing for keys typed in a field. Returns the handler (tests call it directly).
 */
export function treeKeydown(root, state) {
  return ev => {
    if (!KEYS.has(ev.key) || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const t = ev.target;
    if (t?.matches?.('input, textarea, select, [contenteditable="true"]') || !t?.closest?.('.agl-tnav')) return;
    const nav = navControls(root), i = nav.indexOf(t.closest('.agl-tnav'));
    if (i < 0) return;
    let to = null;
    if (ev.key === 'ArrowDown') to = nav[i + 1];
    else if (ev.key === 'ArrowUp') to = nav[i - 1];
    else if (ev.key === 'Home') to = nav[0];
    else if (ev.key === 'End') to = nav[nav.length - 1];
    else if (t.matches('.agl-ttoggle')) {
      const open = t.getAttribute('aria-expanded') === 'true';
      if (ev.key === 'ArrowRight') { if (!open) { toggleNode(t, state, true); ev.preventDefault?.(); return; } to = navControls(root)[i + 1]; }
      else if (open) { toggleNode(t, state, false); ev.preventDefault?.(); return; }
      else to = t.closest('.agl-tnode')?.parentElement?.closest?.('.agl-tnode')?.querySelector?.(':scope > .agl-thead .agl-ttoggle');
    } else if (ev.key === 'ArrowLeft') to = t.closest('.agl-tnode')?.querySelector?.(':scope > .agl-thead .agl-ttoggle');
    if (!to) return;
    ev.preventDefault?.();
    to.focus?.({preventScroll: false});
  };
}

/**
 * Wires folding, arrow keys and drag and drop under `root`.
 *  state: a uiState; drag: {onDrop({kind: 'thing' | 'folder', ids | id}, target: {tabId, folderId, node}) -> Promise, thingIds(row) -> ids, enabled}
 * The drop targets carry data-drop-tab (and data-drop-folder) attributes. Returns an unbind function.
 */
export function bindTree(root, {state, drag = null} = {}) {
  const undo = [], on = (el, type, fn) => { el.addEventListener(type, fn); undo.push(() => el.removeEventListener(type, fn)); };
  for (const b of root.querySelectorAll('[data-tree-fold]')) on(b, 'click', e => { e.preventDefault(); toggleNode(b, state); });
  for (const tree of root.querySelectorAll(`.${TREE_CLASS}`)) on(tree, 'keydown', treeKeydown(tree, state));
  if (drag?.enabled) {
    let carrying = null;
    const readTarget = el => ({tabId: el.dataset.dropTab ?? '', folderId: el.dataset.dropFolder ?? '', node: el.closest?.('.agl-tnode')?.dataset?.node ?? ''});
    for (const el of root.querySelectorAll('[data-drag-thing], [data-drag-folder]')) {
      on(el, 'dragstart', e => {
        e.stopPropagation?.();
        const folder = el.dataset.dragFolder;
        carrying = folder ? {kind: 'folder', id: folder} : {kind: 'thing', ids: drag.thingIds(el)};
        try { e.dataTransfer.setData('text/plain', JSON.stringify(folder ? {type: DRAG_FOLDER, id: folder} : {type: DRAG_THING, ids: carrying.ids})); e.dataTransfer.effectAllowed = 'move'; } catch { /* the drag still works in this window */ }
        el.classList.add('agl-dragging');
      });
      on(el, 'dragend', () => { carrying = null; el.classList.remove('agl-dragging'); for (const z of root.querySelectorAll('.agl-dragover')) z.classList.remove('agl-dragover'); });
    }
    for (const zone of root.querySelectorAll('[data-drop-tab]')) {
      on(zone, 'dragover', e => { if (!carrying) return; e.preventDefault(); e.stopPropagation?.(); zone.classList.add('agl-dragover'); try { e.dataTransfer.dropEffect = 'move'; } catch { /* ignore */ } });
      on(zone, 'dragleave', () => zone.classList.remove('agl-dragover'));
      on(zone, 'drop', e => {
        if (!carrying) return;                                              // an item from Foundry's sidebar: the tab's own drop handler adds it as a Thing
        e.preventDefault(); e.stopPropagation?.(); zone.classList.remove('agl-dragover');
        const what = carrying; carrying = null;
        Promise.resolve(drag.onDrop(what, readTarget(zone))).catch(err => globalThis.ui?.notifications?.error?.(err?.message ?? String(err)));
      });
    }
  }
  return () => undo.forEach(fn => fn());
}
