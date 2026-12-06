/**
 * Ashen Gate shared dialog helpers (ag-dialogs.mjs, UI kit 2).
 * Every module that ships this file ships an identical copy; scripts/check.mjs fails if the copies drift.
 *
 * Small DialogV2 helpers (Foundry's desktop app has no native prompt/confirm/alert).
 * Each helper feature-detects DialogV2 at call time and only falls back to the browser's
 * dialogs when DialogV2 is absent; with neither available it resolves as "cancelled".
 * Every DialogV2 window gets the classes 'ag-app' and 'ag-dialog' so the kit (ag-ui.css) and the
 * skins style it; buttons are always [cancel, confirm|ok] so Cancel sits bottom-left.
 * choiceDialog (kit 2.1.0) adds 'ag-dialog--choice': [cancel, ...choices], Cancel left, choices right.
 * Kit 2.2.0 adds confirmDanger (Cancel is the default button) and guardDirty (ask before unsaved edits are lost).
 * Kit 2.7.0 adds helpDialog: a module's Help as labelled folds, opened at the current tab, with Getting started and search.
 * confirmDialog is unchanged.
 */
const dialogV2 = () => globalThis.foundry?.applications?.api?.DialogV2;
const native = name => { const fn = globalThis.window?.[name] ?? globalThis[name]; return typeof fn === 'function' ? fn : null; };
const CLASSES = Object.freeze(['ag-app', 'ag-dialog']);
const classes = (danger = false) => danger ? [...CLASSES, 'ag-dialog--danger'] : [...CLASSES];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const paragraphs = text => String(text ?? '').split('\n').map(line => `<p>${esc(line)}</p>`).join('');

/** Reads {name: value} from a submitted DialogV2 form. */
export function readForm(form) {
  const out = {};
  for (const el of form?.elements ?? []) {
    if (!el?.name) continue;
    // Checkboxes collect the ticked values into an array (absent when none are ticked).
    if (el.type === 'checkbox') { if (el.checked) (out[el.name] ??= []).push(el.value); }
    else out[el.name] = el.value;
  }
  return out;
}

/**
 * Yes/no question. Cancel is on the left, the labelled action on the right. Resolves true only on the action.
 * danger: true marks the window 'ag-dialog--danger' (red action button) for removes and resets.
 */
export async function confirmDialog(message, {title = 'Confirm', yes = 'Confirm', no = 'Cancel', danger = false} = {}) {
  const D = dialogV2();
  if (D?.wait) {
    return (await D.wait({
      classes: classes(danger), window: {title}, content: paragraphs(message), modal: true, rejectClose: false,
      buttons: [{action: 'cancel', label: no, callback: () => false}, {action: 'confirm', label: yes, default: true, callback: () => true}]
    })) === true;
  }
  if (D?.confirm) return Boolean(await D.confirm({classes: classes(danger), window: {title}, content: paragraphs(message), yes: {label: yes}, no: {label: no}, rejectClose: false, modal: true}));
  const fn = native('confirm');
  return fn ? Boolean(fn(message)) : false;
}

/**
 * Form dialog. fields: [{name, label, value, type: 'text'|'textarea'|'number'|'select'|'checkbox'|'checklist', options: [{value,label,checked}], checked, hint}].
 * Resolves {name: string} on the action button (checkbox/checklist: array of ticked values, absent if none), or null when cancelled or closed.
 */
export async function formDialog(title, fields, {ok = 'Save', cancel = 'Cancel'} = {}) {
  const D = dialogV2();
  if (D?.wait) {
    const row = f => {
      const id = `agdlg-${esc(f.name)}`;
      let control;
      if (f.type === 'checklist') return `<fieldset class="form-group"><legend>${esc(f.label)}</legend>${(f.options ?? []).map(o => `<label class="checkbox"><input type="checkbox" name="${esc(f.name)}" value="${esc(o.value)}"${o.checked ? ' checked' : ''}> ${esc(o.label ?? o.value)}</label>`).join('')}${f.hint ? `<p class="hint">${esc(f.hint)}</p>` : ''}</fieldset>`;
      if (f.type === 'checkbox') control = `<input id="${id}" type="checkbox" name="${esc(f.name)}" value="${esc(f.value ?? '1')}"${f.checked ? ' checked' : ''}>`;
      else if (f.type === 'textarea') control = `<textarea id="${id}" name="${esc(f.name)}" rows="4">${esc(f.value)}</textarea>`;
      else if (f.type === 'select') control = `<select id="${id}" name="${esc(f.name)}">${(f.options ?? []).map(o => `<option value="${esc(o.value)}"${String(o.value) === String(f.value) ? ' selected' : ''}>${esc(o.label ?? o.value)}</option>`).join('')}</select>`;
      else control = `<input id="${id}" type="${f.type === 'number' ? 'number' : 'text'}" name="${esc(f.name)}" value="${esc(f.value)}"${f.type === 'number' ? ' min="0" step="1"' : ''}>`;
      return `<div class="form-group"><label for="${id}">${esc(f.label)}</label><div class="form-fields">${control}</div>${f.hint ? `<p class="hint">${esc(f.hint)}</p>` : ''}</div>`;
    };
    const result = await D.wait({
      classes: classes(), window: {title}, content: fields.map(row).join(''), modal: true, rejectClose: false,
      buttons: [{action: 'cancel', label: cancel, callback: () => null}, {action: 'ok', label: ok, default: true, callback: (event, button) => readForm(button?.form ?? event?.currentTarget?.form)}]
    });
    return result && typeof result === 'object' ? result : null;
  }
  const fn = native('prompt');
  if (!fn) return null;
  const out = {};
  for (const f of fields) {
    const v = fn(f.label, f.value ?? '');
    if (v === null || v === undefined) return null;
    out[f.name] = v;
  }
  return out;
}

/** Single text value; resolves the string, or null when cancelled. */
export async function promptText(title, label, value = '', opts = {}) {
  const r = await formDialog(title, [{name: 'value', label, value, type: opts.multiline ? 'textarea' : 'text'}], opts);
  return r ? r.value : null;
}

/** Plain-language message with a single Close button. */
export async function infoDialog(title, html, {close = 'Close'} = {}) {
  const D = dialogV2();
  if (D?.prompt) return D.prompt({classes: classes(), window: {title}, content: html, ok: {label: close}, rejectClose: false});
  const fn = native('alert');
  if (fn) fn(String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  return undefined;
}

// ---------- Help window (kit 2.7.0) ----------
const HELP_VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const helpText = html => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const helpWords = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// A fold never holds another fold: a <details> inside a section becomes a sub-heading and its text.
const unfold = html => String(html ?? '').replace(/<details\b[^>]*>/gi, '<div class="ag-help__sub">').replace(/<\/details>/gi, '</div>')
  .replace(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi, '<h4>$1</h4>');

// Help wrapped in one outer <div> (e.g. <div class="x-help">…</div>) is read from inside it.
function unwrapHelp(src) {
  for (;;) {
    const open = src.match(/^\s*<div\b[^>]*>/i);
    if (!open) return src;
    let depth = 0, end = -1;
    for (const m of src.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g)) {
      const name = m[2].toLowerCase();
      if (HELP_VOID.has(name) || m[3]) continue;
      depth += m[1] ? -1 : 1;
      if (depth === 0) { end = m.index; break; }
    }
    if (end < 0 || src.slice(src.indexOf('>', end) + 1).trim()) return src;
    src = src.slice(open[0].length, end);
  }
}

/**
 * Splits a module's help HTML at its top-level headings (pure). Returns [{kind, title, html}]:
 *   'fold'  — an <h3> and what follows it (heading: true; the title stays an <h3> inside the fold's summary), or a top-level <details> not under an <h3> (its <summary> is the title);
 *   'group' — an <h2> (a plain heading over the folds after it);
 *   'plain' — text before the first heading, or after a top-level <details>.
 * Nested <details> inside a section are flattened to sub-headings (never a fold in a fold). One outer wrapping <div> is unwrapped.
 */
export function helpSections(html) {
  const src = unwrapHelp(String(html ?? ''));
  const cuts = [];
  let depth = 0;
  for (const m of src.matchAll(/<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g)) {
    const [, close, raw, self] = m;
    const name = raw.toLowerCase();
    // A top-level <details> under an <h3> stays part of that section (flattened); elsewhere it is a section of its own.
    if (!close && depth === 0 && (name === 'h2' || name === 'h3' || (name === 'details' && cuts.at(-1)?.kind !== 'h3'))) cuts.push({at: m.index, kind: name});
    if (HELP_VOID.has(name) || self) continue;
    depth = Math.max(0, depth + (close ? -1 : 1));
  }
  const out = [];
  const plain = text => { if (helpText(text) || /<(img|hr)\b/i.test(text)) out.push({kind: 'plain', title: '', html: unfold(text.trim())}); };
  plain(src.slice(0, cuts[0]?.at ?? src.length));
  cuts.forEach((cut, i) => {
    const chunk = src.slice(cut.at, cuts[i + 1]?.at ?? src.length);
    if (cut.kind === 'details') {
      const end = chunk.toLowerCase().lastIndexOf('</details>');
      const inner = end < 0 ? chunk : chunk.slice(0, end);
      const head = inner.match(/^<details\b[^>]*>\s*(?:<summary\b[^>]*>([\s\S]*?)<\/summary>)?/i);
      out.push({kind: 'fold', title: (head?.[1] ?? '').trim(), html: unfold(unwrapHelp(inner.slice(head?.[0].length ?? 0).trim()))});
      if (end >= 0) plain(chunk.slice(end + '</details>'.length));
      return;
    }
    const head = chunk.match(new RegExp(`^<${cut.kind}\\b[^>]*>([\\s\\S]*?)</${cut.kind}>`, 'i'));
    const title = (head?.[1] ?? '').trim();
    const rest = chunk.slice(head?.[0].length ?? 0);
    if (cut.kind === 'h2') { out.push({kind: 'group', title, html: ''}); plain(rest); }
    else out.push({kind: 'fold', title, html: unfold(rest.trim()), heading: true});
  });
  return out;
}

/** True when a help section title belongs to a tab label: "Places" matches "Places: who sees it" and "Places". */
export function helpTitleMatches(title, tab) {
  const t = helpWords(helpText(title)), want = helpWords(tab);
  if (!t || !want) return false;
  return t === want || t.startsWith(`${want} `) || ` ${t} `.includes(` ${want} `);
}

/**
 * The help window's content (pure): an optional "Getting started" fold (start: an array of HTML steps, or an
 * HTML string), the sections of `html` as folds, and a search box when there are three folds or more.
 * Opens Getting started (start, or the module's own "Getting started" / "Quick start" / "What it does" fold) and every
 * fold whose title matches `tab` (a label or several);
 * with neither, the first fold. A fold that matches the tab carries data-ag-help-current for scrolling.
 */
export function helpContent(html, {tab, start} = {}) {
  const tabs = (Array.isArray(tab) ? tab : [tab]).filter(Boolean);
  const sections = helpSections(html);
  const steps = Array.isArray(start) ? (start.length ? `<ol>${start.map(s => `<li>${s}</li>`).join('')}</ol>` : '') : String(start ?? '');
  if (steps) {
    const lead = sections.findIndex(s => s.kind !== 'plain');
    sections.splice(lead < 0 ? sections.length : lead, 0, {kind: 'fold', title: 'Getting started', html: steps, start: true});
  }
  // A module's own overview fold ("Getting started", "Quick start", "What it does") always opens, like start.
  for (const s of sections) if (s.kind === 'fold' && /^(getting started|quick start|what it does)$/.test(helpWords(helpText(s.title)))) s.start = true;
  const folds = sections.filter(s => s.kind === 'fold');
  const current = new Set(folds.filter(s => !s.start && tabs.some(t => helpTitleMatches(s.title, t))));
  const anyOpen = folds.some(s => s.start) || current.size;
  let n = 0;
  const body = sections.map(sec => {
    if (sec.kind === 'group') return `<h2 class="ag-help__group">${sec.title}</h2>`;
    if (sec.kind === 'plain') return `<div class="ag-help__plain">${sec.html}</div>`;
    const i = n++;
    const open = sec.start || current.has(sec) || (!anyOpen && i === 0);
    return `<details class="ag-fold ag-help__fold"${open ? ' open' : ''}${current.has(sec) ? ' data-ag-help-current="true"' : ''}><summary class="ag-fold__summary">${sec.heading ? `<h3>${sec.title}</h3>` : `<span class="ag-fold__title">${sec.title || 'More'}</span>`}</summary><div class="ag-fold__body">${sec.html}</div></details>`;
  }).join('');
  const search = folds.length >= 3
    ? `<div class="ag-help__search"><input type="search" class="ag-help__query" placeholder="Search help" aria-label="Search help" autocomplete="off"></div><p class="ag-help__empty" role="status" hidden>No help matches that search.</p>`
    : '';
  return `<div class="ag-help">${search}${body}</div>`;
}

/**
 * Wires the help window's search under root and scrolls the first current-tab fold into view. Typing shows only the
 * folds (and plain text) that hold every word, opened; clearing it puts every fold back as it was. Returns an unbind function.
 */
export function bindHelp(root) {
  const help = root?.classList?.contains?.('ag-help') ? root : root?.querySelector?.('.ag-help');
  if (!help || help.dataset?.agHelpBound) return () => {};
  if (help.dataset) help.dataset.agHelpBound = 'true';
  help.querySelector?.('[data-ag-help-current]')?.scrollIntoView?.({block: 'nearest'});
  const input = help.querySelector('.ag-help__query');
  if (!input?.addEventListener) return () => {};
  const blocks = [...help.querySelectorAll('.ag-help__fold, .ag-help__plain, .ag-help__group')];
  const empty = help.querySelector('.ag-help__empty');
  const wasOpen = new Map(blocks.map(b => [b, Boolean(b.open)]));
  const run = () => {
    const words = helpWords(input.value).split(' ').filter(Boolean);
    let shown = 0;
    for (const b of blocks) {
      if (!words.length) { b.hidden = false; if (wasOpen.has(b) && b.classList.contains('ag-help__fold')) b.open = wasOpen.get(b); continue; }
      const text = helpWords(helpText(b.innerHTML ?? b.textContent));
      const hit = !b.classList.contains('ag-help__group') && words.every(w => text.includes(w));
      b.hidden = !hit;
      if (b.classList.contains('ag-help__fold')) b.open = hit;
      if (hit) shown++;
    }
    if (empty) empty.hidden = !words.length || shown > 0;
  };
  // The dialog content sits in a form: Enter in the search box must not submit (close) the window.
  const keep = event => { if (event.key === 'Enter') event.preventDefault?.(); };
  input.addEventListener('input', run);
  input.addEventListener('keydown', keep);
  return () => { input.removeEventListener('input', run); input.removeEventListener('keydown', keep); };
}

/** The labels of the selected tabs (top tabs and sub-tabs, role="tab" aria-selected="true") under root, without their counts. */
export function selectedTabLabels(root) {
  return [...(root?.querySelectorAll?.('[role="tab"][aria-selected="true"]') ?? [])]
    .map(t => String(t.textContent ?? '').replace(/\s+/g, ' ').replace(/\s*\(?\d+\)?$/, '').trim()).filter(Boolean);
}

/**
 * A module's Help window (kit 2.7.0): `title` (e.g. "Codex help"), the module's help HTML, and
 * {root: the module window's element (its selected tabs pick the folds to open), tab: label(s) instead of root,
 *  start: Getting started steps, close}. See helpContent and bindHelp.
 */
export async function helpDialog(title, html, {root, tab, start, close = 'Close'} = {}) {
  tab ??= selectedTabLabels(root);
  const D = dialogV2();
  const content = helpContent(html, {tab, start});
  if (D?.prompt) {
    // The render callback has not always fired in Forge (see Profession Ledger 0.35.1), so the render hook wires it too; bindHelp runs once.
    const H = globalThis.Hooks;
    const hookId = H?.on?.('renderDialogV2', (app, element) => bindHelp(element ?? app?.element));
    try {
      return await D.prompt({classes: [...classes(), 'ag-dialog--help'], window: {title, resizable: true}, position: {width: 640},
        content, ok: {label: close}, rejectClose: false, render: (event, dialog) => { bindHelp(dialog?.element ?? event?.target?.element); }});
    } finally { if (hookId !== undefined) H?.off?.('renderDialogV2', hookId); }
  }
  return infoDialog(title, html, {close});
}

/**
 * Tick-box list. items: [{key, label, checked}]. Resolves the array of ticked keys on the action button
 * (possibly empty), or null when cancelled or closed. Without DialogV2 it asks one yes/no per item.
 */
export async function checklistDialog(title, intro, items, {ok = 'Apply', cancel = 'Cancel'} = {}) {
  const D = dialogV2();
  if (D?.wait) {
    const rows = items.map((it, i) => `<div class="form-group"><label class="checkbox"><input type="checkbox" name="pick-${i}" data-key="${esc(it.key)}"${it.checked ? ' checked' : ''}> ${esc(it.label)}</label></div>`).join('');
    const result = await D.wait({
      classes: classes(), window: {title}, content: paragraphs(intro) + rows, modal: true, rejectClose: false,
      buttons: [{action: 'cancel', label: cancel, callback: () => null}, {action: 'ok', label: ok, default: true, callback: (event, button) => {
        const form = button?.form ?? event?.currentTarget?.form;
        return [...(form?.elements ?? [])].filter(el => el?.type === 'checkbox' && el.checked).map(el => el.dataset.key);
      }}]
    });
    return Array.isArray(result) ? result : null;
  }
  const fn = native('confirm');
  if (!fn) return null;
  return items.filter(it => fn(`${intro}\n\n${it.label}?`)).map(it => it.key);
}

/**
 * One of several actions. choices: [{action, label, icon?, default?, danger?}], in the order shown (after Cancel).
 * Resolves the chosen action, or null on Cancel or close. A danger choice marks the window 'ag-dialog--danger'.
 * Without DialogV2 it asks for the choice's number with prompt().
 */
export async function choiceDialog(title, html, choices, {cancel = 'Cancel'} = {}) {
  const list = (choices ?? []).filter(c => c?.action && c.action !== 'cancel');
  const D = dialogV2();
  if (D?.wait) {
    const cls = c => ['ag-dialog__choice', c.default ? 'ag-dialog__choice--default' : '', c.danger ? 'ag-dialog__choice--danger' : ''].filter(Boolean).join(' ');
    const result = await D.wait({
      classes: [...classes(list.some(c => c.danger)), 'ag-dialog--choice'], window: {title}, content: html, modal: true, rejectClose: false,
      buttons: [{action: 'cancel', label: cancel, callback: () => null},
        ...list.map(c => ({action: c.action, label: c.label, ...(c.icon ? {icon: c.icon} : {}), class: cls(c), default: Boolean(c.default), callback: () => c.action}))]
    });
    return list.some(c => c.action === result) ? result : null;
  }
  const fn = native('prompt');
  if (!fn || !list.length) return null;
  const text = String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const answer = fn(`${text}\n\n${list.map((c, i) => `${i + 1}. ${c.label}`).join('\n')}`.trim(), '');
  const pick = list[Number.parseInt(String(answer ?? '').trim(), 10) - 1];
  return pick ? pick.action : null;
}

/**
 * Destructive yes/no (kit 2.2.0): "Delete <thing>?" title, a labelled red action ("Delete <thing>", never OK/Yes),
 * and Cancel as the default button, so Enter and first focus never delete. Resolves true only on the action.
 */
export async function confirmDanger(message, {title, yes, no = 'Cancel'} = {}) {
  title ||= 'Delete?';
  yes ||= 'Delete';
  const D = dialogV2();
  const cls = [...classes(true), 'ag-dialog--danger-confirm'];
  if (D?.wait) {
    return (await D.wait({
      classes: cls, window: {title}, content: paragraphs(message), modal: true, rejectClose: false,
      buttons: [{action: 'cancel', label: no, default: true, callback: () => false}, {action: 'confirm', label: yes, default: false, callback: () => true}]
    })) === true;
  }
  if (D?.confirm) return Boolean(await D.confirm({classes: cls, window: {title}, content: paragraphs(message), yes: {label: yes, default: false}, no: {label: no, default: true}, rejectClose: false, modal: true}));
  const fn = native('confirm');
  return fn ? Boolean(fn(message)) : false;
}

/**
 * Unsaved-edit guard (kit 2.2.0) for one draft form. Tracks dirty state, writes "Unsaved changes" into the footer
 * status, and asks "Discard unsaved changes?" (Keep editing is the default) before anything throws the edits away.
 *   status: the footer status element, or a function returning it (looked up again on each change, so re-renders are fine)
 *   ask: replaces the dialog (tests, or a "Save and <action>" choiceDialog); resolves true to discard
 * Returns {dirty, watch(form), markDirty(), markClean(), confirm(), guard(fn)}:
 *   watch(form) marks dirty on input/change inside it (returns an unbind function);
 *   confirm() resolves true when clean or when the user discards (then it is clean again), false to keep editing;
 *   guard(fn) wraps a tab switch, selection change or close so it only runs after confirm().
 */
export function guardDirty({status, text = 'Unsaved changes', title = 'Discard unsaved changes?',
  message = 'Your changes have not been saved.', discard = 'Discard changes', keep = 'Keep editing', ask, onChange} = {}) {
  let dirty = false;
  const statusEl = () => (typeof status === 'function' ? status() : status) ?? null;
  const paint = () => {
    const el = statusEl();
    if (!el) return;
    if (dirty) { el.textContent = text; el.dataset.agDirty = 'true'; }
    else if (el.dataset?.agDirty) { el.textContent = ''; delete el.dataset.agDirty; }
  };
  const set = value => {
    const changed = dirty !== value;
    dirty = value;
    paint();
    if (changed) onChange?.(dirty);
  };
  const api = {
    get dirty() { return dirty; },
    markDirty() { set(true); },
    markClean() { set(false); },
    watch(form) {
      if (!form?.addEventListener) return () => {};
      const on = () => set(true);
      form.addEventListener('input', on);
      form.addEventListener('change', on);
      paint();
      return () => { form.removeEventListener('input', on); form.removeEventListener('change', on); };
    },
    async confirm() {
      if (!dirty) return true;
      const ok = ask ? await ask() : await confirmDanger(message, {title, yes: discard, no: keep});
      if (ok === true) set(false);
      return ok === true;
    },
    guard(fn) {
      return async (...args) => (await api.confirm()) ? fn(...args) : undefined;
    },
  };
  return api;
}
