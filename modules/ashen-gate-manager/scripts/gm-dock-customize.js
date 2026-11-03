/**
 * Customize the GM dock (Manager 0.105.0). A kit dialog (GM only) where the GM chooses what the GM dock shows and in what order:
 * show or hide each entry, reorder (drag and drop, or the Move up / Move down buttons), add and rename section headings, add custom
 * entries that open a document or run a macro, pick the corner, and Reset to defaults. Nothing is saved until Save Changes; Cancel drops
 * the draft. The layout is saved in the user-scoped setting `gmDockLayout`, the corner in the client setting `gmDockCorner` (gm-dock.js).
 *
 * `createCustomizeForm` builds the form with plain DOM calls (testable with a mocked DOM). `openGmDockCustomize` wraps it in a DialogV2
 * and writes the settings. Every Foundry call is feature-detected; a missing document is shown as "Missing", never thrown.
 */
import { make } from './dock-core.js';
import { fromUuidSafe } from './gm-dock.js';
import {
  resolveLayout, serializeLayout, sameLayout, defaultLayout, builtinEntry, moveItem, moveToItem, setItemHidden, renameItem, setItemIcon, removeItem,
  addHeading, addCustom, parseUuidInput, iconForDocument, ICON_CHOICES, GM_DOCK_CORNERS, cleanGmDockCorner
} from './gm-dock-layout.js';

const option = (doc, value, label, selected) => {
  const el = make(doc, 'option', { value });
  el.textContent = label;
  if (selected) el.setAttribute('selected', '');
  return el;
};
const labelled = (doc, text, control, id) => {
  control.setAttribute('id', id);
  const label = make(doc, 'label', { for: id });
  label.textContent = text;
  return make(doc, 'div', { class: 'ag-field' }, [label, control]);
};
const button = (doc, text, attrs = {}) => {
  const el = make(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--sm', ...attrs });
  el.textContent = text;
  return el;
};

/**
 * The form. Returns {root, state(), render()}. state() = {items, corner, dirty}. `fromUuid` looks up a pasted or dropped link;
 * `missing` (Set of custom entry ids) marks entries that no longer resolve.
 */
export function createCustomizeForm(doc, { items, corner = 'top-left', fromUuid, missing = new Set(), uid = 'agm-cust' }) {
  const start = { items: resolveLayout({ v: 1, items }).items, corner: cleanGmDockCorner(corner) };
  let draft = { items: start.items, corner: start.corner };
  let message = '', dragId = null;
  const root = make(doc, 'div', { class: 'agm-cust', 'data-agm-cust': '' });
  const dirtyNote = make(doc, 'p', { class: 'agm-cust__dirty', role: 'status', 'data-agm-cust-dirty': '' });
  const note = make(doc, 'p', { class: 'agm-cust__message', role: 'status', 'aria-live': 'polite', 'data-agm-cust-message': '' });
  const list = make(doc, 'ol', { class: 'agm-cust__list', 'aria-label': 'GM dock entries, in order' });

  const dirty = () => !sameLayout(draft.items, start.items) || draft.corner !== start.corner;
  const say = text => { message = text; note.textContent = text; };
  const update = (items, focusKey = null) => { draft.items = items; render(focusKey); };

  function rowLabel(item) {
    if (item.t === 'b') return builtinEntry(item.id)?.label ?? item.id;
    return item.label;
  }

  function row(item, index) {
    const name = rowLabel(item);
    const li = make(doc, 'li', { class: `agm-cust__row agm-cust__row--${item.t === 'h' ? 'heading' : 'entry'}`, 'data-id': item.id, draggable: 'true' });
    li.addEventListener('dragstart', event => { dragId = item.id; try { event.dataTransfer?.setData?.('text/plain', `agm-dock-row:${item.id}`); if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'; } catch { /* the buttons still work */ } });
    li.addEventListener('dragover', event => { if (dragId) event.preventDefault?.(); });
    li.addEventListener('drop', event => {
      if (!dragId) return;
      event.preventDefault?.();
      const from = dragId; dragId = null;
      if (from !== item.id) update(moveToItem(draft.items, from, item.id), `move-up:${from}`);
    });
    li.addEventListener('dragend', () => { dragId = null; });
    const kids = [];
    if (item.t === 'h') {
      const input = make(doc, 'input', { type: 'text', class: 'agm-cust__name', value: item.label, maxlength: '40', 'aria-label': `Section heading ${index + 1}` });
      input.value = item.label;
      input.addEventListener('change', () => { const next = renameItem(draft.items, item.id, input.value); if (next === draft.items) input.value = item.label; update(next, `name:${item.id}`); });
      kids.push(make(doc, 'span', { class: 'agm-cust__kind' }, [Object.assign(make(doc, 'span'), { textContent: 'Heading' })]), input);
    } else {
      const show = make(doc, 'input', { type: 'checkbox', 'data-agm-cust-show': item.id, 'aria-label': `Show ${name} in the dock` });
      if (!item.hidden) show.setAttribute('checked', '');
      show.checked = !item.hidden;
      show.addEventListener('change', () => update(setItemHidden(draft.items, item.id, !show.checked), `show:${item.id}`));
      const glyph = make(doc, 'i', { class: item.t === 'b' ? builtinEntry(item.id)?.icon ?? '' : item.icon, 'aria-hidden': 'true' });
      kids.push(show, glyph);
      if (item.t === 'c') {
        const input = make(doc, 'input', { type: 'text', class: 'agm-cust__name', value: item.label, maxlength: '60', 'aria-label': `Name of ${name}` });
        input.value = item.label;
        input.addEventListener('change', () => { const next = renameItem(draft.items, item.id, input.value); if (next === draft.items) input.value = item.label; update(next, `name:${item.id}`); });
        const icon = make(doc, 'select', { class: 'agm-cust__icon', 'aria-label': `Icon of ${name}` });
        for (const choice of ICON_CHOICES) icon.append(option(doc, choice.value, choice.label, choice.value === item.icon));
        icon.value = item.icon;
        icon.addEventListener('change', () => update(setItemIcon(draft.items, item.id, icon.value), `icon:${item.id}`));
        const what = make(doc, 'span', { class: 'agm-cust__kind' });
        what.textContent = (item.kind === 'macro' ? 'Runs a macro' : 'Opens a document') + (missing.has(item.id) ? ' (Missing)' : '');
        kids.push(input, icon, what);
      } else {
        const text = make(doc, 'span', { class: 'agm-cust__name' });
        text.textContent = name;
        kids.push(text);
      }
    }
    const up = button(doc, 'Move up', { 'data-agm-cust-act': `move-up:${item.id}`, 'aria-label': `Move ${name} up` });
    const down = button(doc, 'Move down', { 'data-agm-cust-act': `move-down:${item.id}`, 'aria-label': `Move ${name} down` });
    if (index === 0) up.setAttribute('disabled', '');
    if (index === draft.items.length - 1) down.setAttribute('disabled', '');
    up.addEventListener('click', () => update(moveItem(draft.items, item.id, -1), `move-up:${item.id}`));
    down.addEventListener('click', () => update(moveItem(draft.items, item.id, 1), `move-down:${item.id}`));
    kids.push(up, down);
    if (item.t !== 'b') {
      const remove = button(doc, 'Remove', { 'data-agm-cust-act': `remove:${item.id}`, 'aria-label': `Remove ${name}` });
      remove.addEventListener('click', () => { const at = draft.items.findIndex(i => i.id === item.id); const next = removeItem(draft.items, item.id); const near = next[Math.min(at, next.length - 1)]; update(next, near ? `move-up:${near.id}` : 'add-heading'); });
      kids.push(remove);
    }
    li.append(...kids);
    return li;
  }

  function render(focusKey = null) {
    for (const old of [...list.children]) old.remove();
    draft.items.forEach((item, index) => list.append(row(item, index)));
    dirtyNote.textContent = dirty() ? 'Unsaved changes' : '';
    note.textContent = message;
    if (focusKey) {
      const [kind, id] = focusKey.split(/:(.*)/s);
      const sel = {
        'move-up': `[data-agm-cust-act="move-up:${id}"]`, 'move-down': `[data-agm-cust-act="move-down:${id}"]`, remove: `[data-agm-cust-act="remove:${id}"]`,
        show: `[data-agm-cust-show="${id}"]`
      }[kind];
      const rowEl = list.querySelector(`[data-id="${id}"]`);
      let target = sel ? list.querySelector(sel) : kind === 'name' ? rowEl?.querySelector('input[type="text"]') : kind === 'icon' ? rowEl?.querySelector('select') : root.querySelector('[data-agm-cust-field="heading"]');
      // The control may be disabled at the end of the list: fall back to the other Move button of the same row.
      if (!target || target.getAttribute('disabled') !== null) target = list.querySelector(`[data-agm-cust-act="move-${kind === 'move-up' ? 'down' : 'up'}:${id}"]`) ?? target;
      target?.focus?.();
    }
  }

  // ---- add a heading
  const headingInput = make(doc, 'input', { type: 'text', maxlength: '40', 'data-agm-cust-field': 'heading', placeholder: 'Section heading' });
  const addHeadingBtn = button(doc, 'Add heading', { 'data-agm-cust-act': 'add-heading' });
  addHeadingBtn.addEventListener('click', () => {
    const next = addHeading(draft.items, headingInput.value);
    if (next === draft.items) { say('Type a heading first.'); render(); headingInput.focus?.(); return; }
    headingInput.value = ''; say('Heading added at the end. Move it where you want it.'); update(next, `move-up:${next.at(-1).id}`);
  });

  // ---- add a custom entry (document or macro) by dropping its link or pasting its UUID
  const uuidInput = make(doc, 'input', { type: 'text', 'data-agm-cust-field': 'uuid', placeholder: 'Drag a document here, or paste its link or UUID', autocomplete: 'off' });
  const nameInput = make(doc, 'input', { type: 'text', maxlength: '60', 'data-agm-cust-field': 'name', placeholder: 'Defaults to the document name' });
  const iconSelect = make(doc, 'select', { 'data-agm-cust-field': 'icon' });
  iconSelect.append(option(doc, '', 'Match the document type', true), ...ICON_CHOICES.map(c => option(doc, c.value, c.label, false)));
  iconSelect.value = '';
  const addEntryBtn = button(doc, 'Add entry', { 'data-agm-cust-act': 'add-entry' });
  uuidInput.addEventListener('dragover', event => event.preventDefault?.());
  uuidInput.addEventListener('drop', event => {
    event.preventDefault?.();
    let text = '';
    try { text = event.dataTransfer?.getData?.('text/plain') ?? ''; } catch { text = ''; }
    const uuid = parseUuidInput(text);
    if (uuid) { uuidInput.value = uuid; say(''); render(); } else say('That is not a document link. Drag a journal, scene, macro, actor, roll table or playlist from its sidebar tab.');
  });
  addEntryBtn.addEventListener('click', async () => {
    const uuid = parseUuidInput(uuidInput.value);
    if (!uuid) { say('That is not a document link. Drag one in, or paste its link or UUID.'); render(); uuidInput.focus?.(); return; }
    const found = await fromUuidSafe(fromUuid, uuid);
    if (!found) { say('No document was found for that link, so nothing was added.'); render(); uuidInput.focus?.(); return; }
    const isMacro = found.documentName === 'Macro';
    if (!isMacro && typeof found.sheet?.render !== 'function') { say('That kind of document cannot be opened from the dock.'); render(); return; }
    const next = addCustom(draft.items, { kind: isMacro ? 'macro' : 'document', uuid, label: nameInput.value || found.name || 'Entry', icon: iconSelect.value || iconForDocument(found.documentName) });
    if (next === draft.items) { say('The GM dock has no room for more entries.'); render(); return; }
    uuidInput.value = ''; nameInput.value = ''; iconSelect.value = '';
    say(`${next.at(-1).label} added at the end. Move it where you want it.`);
    update(next, `move-up:${next.at(-1).id}`);
  });

  // ---- corner and reset
  const cornerSelect = make(doc, 'select', { 'data-agm-cust-field': 'corner' });
  for (const [value, label] of Object.entries(GM_DOCK_CORNERS)) cornerSelect.append(option(doc, value, label, value === draft.corner));
  cornerSelect.value = draft.corner;
  cornerSelect.addEventListener('change', () => { draft.corner = cleanGmDockCorner(cornerSelect.value); render(); });
  const reset = button(doc, 'Reset to defaults', { 'data-agm-cust-act': 'reset' });
  reset.addEventListener('click', () => {
    draft = { items: defaultLayout(), corner: 'top-left' };
    cornerSelect.value = 'top-left';
    say('Back to the built-in entries. Save Changes to keep this; Cancel keeps what you had.');
    render('reset');
    reset.focus?.();
  });

  const intro = make(doc, 'p', { class: 'agm-cust__intro' });
  intro.textContent = 'Tick the entries you want in the GM dock and put them in the order you like: drag a row, or use Move up and Move down. Headings group the buttons. Customize… itself always stays at the bottom.';
  const addBox = make(doc, 'fieldset', { class: 'agm-cust__add' }, [
    Object.assign(make(doc, 'legend'), { textContent: 'Add an entry' }),
    labelled(doc, 'Document link or UUID', uuidInput, `${uid}-uuid`),
    labelled(doc, 'Name', nameInput, `${uid}-name`),
    labelled(doc, 'Icon', iconSelect, `${uid}-icon`),
    addEntryBtn,
    labelled(doc, 'Heading to add', headingInput, `${uid}-heading`),
    addHeadingBtn
  ]);
  root.append(intro, dirtyNote, list, addBox, labelled(doc, 'Dock corner', cornerSelect, `${uid}-corner`), reset, note);
  render();
  return { root, render, state: () => ({ items: draft.items, corner: draft.corner, dirty: dirty() }) };
}

/**
 * Opens the dialog. Resolves {saved:boolean}. GM only (rejected here, not just hidden). `getSetting`/`setSetting` read and write the two settings;
 * `notify` tells the GM about a failure. The dock redraws itself from the settings, so nothing else is called here.
 */
export async function openGmDockCustomize({ game, getSetting, setSetting, fromUuid = globalThis.fromUuid, notify = () => {}, doc = globalThis.document, dialogApi = globalThis.foundry?.applications?.api?.DialogV2 }) {
  if (!game?.user?.isGM) throw new Error('Only the GM can customize the GM dock.');
  if (typeof dialogApi?.wait !== 'function') { notify('The Customize window needs Foundry V14 dialogs, which are not available here.'); return { saved: false }; }
  const items = resolveLayout(getSetting('gmDockLayout')).items;
  const missing = new Set();
  for (const item of items) if (item.t === 'c' && !(await fromUuidSafe(fromUuid, item.uuid))) missing.add(item.id);
  const form = createCustomizeForm(doc, { items, corner: getSetting('gmDockCorner'), fromUuid, missing });
  const result = await dialogApi.wait({
    classes: ['ag-app', 'ag-dialog', 'agm-cust-dialog'], window: { title: 'Customize the GM dock', resizable: true }, position: { width: 560 },
    content: '<div data-agm-cust-host></div>', modal: true, rejectClose: false,
    render: (event, dialog) => { try { (dialog?.element ?? event?.target?.element)?.querySelector?.('[data-agm-cust-host]')?.append(form.root); } catch (error) { console.warn('[ashen-gate-manager] Customize form not shown', error); } },
    buttons: [
      { action: 'cancel', label: 'Cancel', callback: () => false },
      { action: 'save', label: 'Save Changes', default: true, callback: () => true }
    ]
  });
  if (result !== true) return { saved: false };
  const next = form.state();
  try {
    if (serializeLayout(next.items) !== serializeLayout(items)) await setSetting('gmDockLayout', serializeLayout(next.items));
    if (next.corner !== cleanGmDockCorner(getSetting('gmDockCorner'))) await setSetting('gmDockCorner', next.corner);
  } catch (error) { notify(error?.message ?? 'The GM dock could not be saved.'); return { saved: false }; }
  return { saved: true };
}
