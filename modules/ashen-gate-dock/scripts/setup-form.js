/**
 * The Dock's Setup form (GM only): one form, two sub-tabs (Player Dock, GM Dock), one draft, one footer. Plain DOM calls (testable with a mocked
 * DOM), so the standalone window (setup-window.js) and, later, General Manager's Modules area (ag-dock-setup/1 `mount`) show the same thing.
 *
 * Nothing is saved until Save Changes. Cancel puts every control back to what is saved. Switching sub-tabs loses nothing (one draft). The
 * GM Dock tab holds the Customize layout editor (gm-dock-customize.js), not a separate dialog. Every write goes through the settings
 * controller, which refuses a non-GM; the form is not the gate.
 */
import { make } from './dock-core.js';
import { guardDirty } from './ag-dialogs.mjs';
import { SETTING_DEFS, CORNERS } from './settings.js';
import { CORE_TAB_IDS, checklistRows, summarizeRows, policyFromChecklist, presetPolicy, parseStoredPolicy, cleanPolicy, serializePolicy, tabKept } from './sidebar-policy.js';
import { listExtraTabs } from './sidebar-tabs.js';
import { createCustomizeForm } from './gm-dock-customize.js';
import { resolveLayout, serializeLayout, sameLayout } from './gm-dock-layout.js';
import { fromUuidSafe } from './gm-dock.js';

export const TABS = Object.freeze([{ id: 'player', label: 'Player Dock' }, { id: 'gm', label: 'GM Dock' }]);
const SCOPE_BADGES = Object.freeze({ world: 'Everyone (world)', user: 'Follows you', client: 'This device' });
const BOOLEAN_KEYS = Object.freeze(['playerDock', 'dockSceneControls', 'pullSceneNavigationLeft', 'hideLaunchersWithDock', 'hidePlayerSceneTools', 'hidePlayersList', 'collapsePlayerSidebar', 'gmDock']);
const CORNER_KEYS = Object.freeze(['playerDockCorner', 'gmDockCorner']);

const text = (doc, tag, attrs, value) => { const el = make(doc, tag, attrs); el.textContent = value; return el; };

export function createSetupForm(doc, { game, state, fromUuid = globalThis.fromUuid, notify = () => {}, onDirty = () => {}, onCancel = null, tab = 'player', uid = 'agm-setup', askDiscard } = {}) {
  const root = make(doc, 'div', { class: 'ag-pad agm-setup', 'data-agm-setup': '' });
  const tabsRow = make(doc, 'div', { class: 'ag-tabs ag-tabs--sub', role: 'tablist', 'aria-label': 'Dock profiles' });
  const panels = make(doc, 'div', { class: 'agm-setup__panels ag-scroll', 'data-agm-setup-panels': '' });
  const status = make(doc, 'span', { class: 'ag-footer__status', role: 'status', 'aria-live': 'polite', 'data-agm-setup-status': '' });
  const note = make(doc, 'p', { class: 'agm-setup__message', role: 'alert', 'data-agm-setup-message': '' });
  const cancelBtn = text(doc, 'button', { type: 'button', class: 'ag-btn', 'data-agm-setup-act': 'cancel' }, 'Cancel');
  const saveBtn = text(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--primary', 'data-agm-setup-act': 'save' }, 'Save Changes');
  const footer = make(doc, 'footer', { class: 'ag-footer agm-setup__footer' }, [cancelBtn, status, saveBtn]);
  root.append(tabsRow, panels, note, footer);

  const guard = guardDirty({ status: () => status, ask: askDiscard, onChange: dirty => onDirty(dirty) });
  let destroyed = false, current = TABS.some(t => t.id === tab) ? tab : 'player';

  // ---- the draft: one value per editable setting, read from what is saved
  const read = key => state.read(key);
  let baseline = {}, draft = {};
  const controls = new Map(); // key -> { set(value) } to push a value into the control
  const loadBaseline = () => {
    baseline = {};
    for (const def of SETTING_DEFS) if (def.key !== 'gmDockLayout' && def.key !== 'migrationMarker') baseline[def.key] = read(def.key);
    baseline.tabs = parseStoredPolicy(baseline.playerSidebarTabs) ?? cleanPolicy({});
    draft = { ...baseline, tabs: structuredClone(baseline.tabs) };
  };
  loadBaseline();

  // ---- control builders
  const hint = (value, id) => text(doc, 'p', { class: 'ag-field__hint', ...(id ? { id } : {}) }, value);
  const badge = scope => text(doc, 'span', { class: 'ag-badge' }, SCOPE_BADGES[scope]);
  const section = (title, scope, ...kids) => {
    const head = make(doc, 'div', { class: 'ag-section__head' }, [text(doc, 'h3', { class: 'ag-section__title' }, title), ...(scope ? [badge(scope)] : [])]);
    return make(doc, 'section', { class: 'ag-section agm-setup__group', 'aria-label': title }, [head, ...kids]);
  };
  function checkbox(key, label, help) {
    const id = `${uid}-${key}`;
    const input = make(doc, 'input', { type: 'checkbox', id, 'data-agm-setup-key': key, 'aria-describedby': `${id}-hint` });
    const set = value => { input.checked = value === true; if (value === true) input.setAttribute('checked', ''); else input.removeAttribute('checked'); };
    set(draft[key]);
    input.addEventListener('change', () => { draft[key] = input.checked === true; });
    controls.set(key, { set });
    const lab = make(doc, 'label', { class: 'ag-field--inline', for: id }, [input]);
    lab.append(text(doc, 'span', {}, ` ${label}`));
    return make(doc, 'div', { class: 'ag-field' }, [lab, hint(help, `${id}-hint`)]);
  }
  function corners(key, legend, group) {
    const set = make(doc, 'fieldset', { class: 'ag-field', 'data-agm-setup-key': key }, [text(doc, 'legend', {}, legend)]);
    const inputs = [];
    for (const [value, label] of Object.entries(CORNERS)) {
      const input = make(doc, 'input', { type: 'radio', name: `${uid}-${group}`, value, 'data-agm-setup-corner': key });
      input.checked = draft[key] === value;
      input.addEventListener('change', () => { if (input.checked) draft[key] = value; });
      inputs.push(input);
      const lab = make(doc, 'label', { class: 'ag-field--inline' }, [input]);
      lab.append(text(doc, 'span', {}, ` ${label}`));
      set.append(lab);
    }
    controls.set(key, { set: value => { for (const input of inputs) input.checked = input.getAttribute('value') === value; } });
    return set;
  }

  // ---- the sidebar tab checklist
  const tabBox = make(doc, 'div', { class: 'agm-checks', 'data-agm-setup-tabs': '' });
  const tabSummary = make(doc, 'span', { class: 'ag-field__hint', role: 'status', 'data-agm-tab-summary': '' });
  let tabRows = [];
  const listed = () => tabRows.map(r => r.id);
  const keptNow = () => tabRows.filter(r => r.kept).map(r => r.id);
  function drawTabs() {
    tabRows = checklistRows(draft.tabs, listExtraTabs(doc));
    for (const old of [...tabBox.children]) old.remove();
    for (const row of tabRows) {
      const input = make(doc, 'input', { type: 'checkbox', 'data-agm-setup-tab': row.id });
      input.checked = row.kept; if (row.kept) input.setAttribute('checked', '');
      if (row.locked) input.disabled = true;
      input.addEventListener('change', () => {
        row.kept = input.checked === true;
        draft.tabs = policyFromChecklist(listed(), keptNow());
        tabSummary.textContent = summarizeRows(tabRows);
      });
      const lab = make(doc, 'label', { class: 'ag-field--inline' }, [input]);
      lab.append(text(doc, 'span', {}, ` ${row.label}${row.locked ? ' (always kept)' : ''}${row.note ? ` (${row.note})` : ''}`));
      tabBox.append(lab);
    }
    tabSummary.textContent = summarizeRows(tabRows);
  }
  function preset(which) {
    draft.tabs = presetPolicy(which, listed());
    drawTabs();
    guard.markDirty();
    tabBox.querySelector('input')?.focus?.();
  }
  const presetBtn = (which, label) => { const b = text(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--sm', 'data-agm-tab-preset': which }, label); b.addEventListener('click', () => preset(which)); return b; };

  // ---- auto-collapse seconds
  const secondsId = `${uid}-autoCollapseSeconds`;
  const seconds = make(doc, 'input', { type: 'number', min: '0', max: '600', step: '1', id: secondsId, 'data-agm-setup-key': 'autoCollapseSeconds' });
  seconds.value = String(draft.autoCollapseSeconds);
  seconds.addEventListener('input', () => { draft.autoCollapseSeconds = seconds.value; });
  controls.set('autoCollapseSeconds', { set: value => { seconds.value = String(value); } });

  // ---- the two panels
  const playerPanel = make(doc, 'div', { id: `${uid}-panel-player`, role: 'tabpanel', 'aria-labelledby': `${uid}-tab-player`, 'data-agm-panel': 'player', tabindex: '0' }, [
    section('Dock', 'world',
      checkbox('playerDock', 'Show the player dock', 'A small group of buttons for players in the corner you pick: Combat (with a small round Macros button beside it), Conditions and Quest Log (each only while its module is on and the player may open it), User Settings, Foundry Settings and an Ashen Gate menu of the windows that player may open (with a small round Music button beside it), plus a button that minimizes the dock to a small handle. GMs never see the player dock.'),
      corners('playerDockCorner', 'Player dock corner', 'player-corner'),
      checkbox('dockSceneControls', 'Move players\' scene controls under the player dock', 'Needs the player dock. Moves the players\' tool column to just under the dock, as one row of Select, Select Targets, Measure and Find My Token. The tools work as before.'),
      checkbox('pullSceneNavigationLeft', 'Pull the scene navigation to the left', 'Moves the players\' scene navigation bar to sit beside the player dock (dock in the top left corner) or beside the scene controls. It works with or without the dock.')),
    section('Interface', 'world',
      make(doc, 'fieldset', { class: 'ag-field' }, [text(doc, 'legend', {}, 'Tabs players keep'), tabBox,
        make(doc, 'div', { class: 'ag-cluster' }, [presetBtn('everything', 'Keep everything'), presetBtn('chat', 'Keep Chat only'), tabSummary]),
        hint('An unticked tab disappears for players and the remaining tabs close up the space; if a player had it open they land on Chat. Tabs other modules add are listed too. With the player dock on, players can still open Combat and Settings from it. Keep Chat only also hides tabs added later.')]),
      checkbox('hidePlayerSceneTools', 'Hide Region Controls and Journal Notes from players\' scene controls', 'Removes those two tool groups for players. Only the buttons go: permissions, notes and regions are unchanged.'),
      checkbox('hidePlayersList', 'Hide the players list from players', 'Hides the players, latency and FPS panel at the bottom left for players. Only the panel is hidden.'),
      checkbox('collapsePlayerSidebar', 'Start players with the sidebar collapsed', 'Collapses the sidebar once when a player loads the game. Players can expand it afterwards. It takes effect the next time a player loads the game, not live.'),
      make(doc, 'div', { class: 'ag-field' }, [text(doc, 'label', { for: secondsId }, 'Auto-collapse chat and Settings after (seconds)'), seconds,
        hint('When a player opens the sidebar chat or the Settings panel, it closes again after this many seconds without use. It stays open while the pointer is over it, something is typed in the chat box, or a window or menu from it is open. 0 turns it off.')])),
    section('Launchers', 'world',
      checkbox('hideLaunchersWithDock', 'Hide the Actors sidebar launchers while the dock is showing', 'On by default: a player who has the player dock does not also see the Ashen Gate launcher buttons at the top of the Actors tab, because the dock\'s Ashen Gate menu opens the same windows. A minimized dock still counts as showing. Only the buttons are hidden: Player Access and permissions are unchanged. GMs always see their launchers.'))
  ]);

  const missing = new Set();
  const layoutAtLoad = () => resolveLayout(read('gmDockLayout')).items;
  let customize = null;
  const customizeHost = make(doc, 'div', { 'data-agm-customize-host': '' });
  function buildCustomize() {
    customize = createCustomizeForm(doc, { items: layoutAtLoad(), corner: draft.gmDockCorner, fromUuid, missing, uid: `${uid}-cust`, showCorner: false, onChange: () => guard.markDirty() });
    for (const old of [...customizeHost.children]) old.remove();
    customizeHost.append(customize.root);
    void (async () => {
      for (const item of layoutAtLoad()) if (item.t === 'c' && !(await fromUuidSafe(fromUuid, item.uuid))) missing.add(item.id);
      if (missing.size && !destroyed) customize?.render();
    })();
  }
  buildCustomize();
  const gmPanel = make(doc, 'div', { id: `${uid}-panel-gm`, role: 'tabpanel', 'aria-labelledby': `${uid}-tab-gm`, 'data-agm-panel': 'gm', tabindex: '0', hidden: '' }, [
    section('Dock', 'client',
      checkbox('gmDock', 'Show the GM dock', 'A small group of navigation buttons in a corner of your screen, like the player dock: Combat, Conditions, the Ashen Gate windows, Manager and your settings, with round Music and Macros buttons and a minimize handle. It only adds buttons: nothing in Foundry\'s sidebar, hotbar or scene controls is hidden or moved. Kept on this device.'),
      corners('gmDockCorner', 'GM dock corner', 'gm-corner')),
    section('Customize', 'user',
      hint('Choose which entries your GM dock shows and in what order. Your entries and order are kept for your user on every device. Add your own entries by dragging a Journal, Scene, Actor, Roll Table, Playlist or Macro into the Add an entry box.'),
      customizeHost)
  ]);
  panels.append(playerPanel, gmPanel);
  const panelFor = id => id === 'gm' ? gmPanel : playerPanel;

  // ---- sub-tabs
  const tabButtons = new Map();
  for (const t of TABS) {
    const b = text(doc, 'button', { type: 'button', role: 'tab', id: `${uid}-tab-${t.id}`, 'data-tab': t.id, 'aria-controls': `${uid}-panel-${t.id}` }, t.label);
    b.addEventListener('click', () => show(t.id));
    b.addEventListener('keydown', event => {
      const i = TABS.findIndex(x => x.id === t.id);
      const to = event.key === 'ArrowRight' ? i + 1 : event.key === 'ArrowLeft' ? i - 1 : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : null;
      if (to === null) return;
      event.preventDefault?.();
      const next = TABS[(to + TABS.length) % TABS.length];
      show(next.id); tabButtons.get(next.id)?.focus?.();
    });
    tabButtons.set(t.id, b);
    tabsRow.append(b);
  }
  const scrolls = { player: 0, gm: 0 };
  function show(id) {
    if (!TABS.some(t => t.id === id)) return current;
    scrolls[current] = panels.scrollTop ?? 0;
    current = id;
    for (const t of TABS) {
      const on = t.id === id, b = tabButtons.get(t.id);
      b.setAttribute('aria-selected', String(on)); b.setAttribute('tabindex', on ? '0' : '-1');
      panelFor(t.id).hidden = !on;
    }
    panels.scrollTop = scrolls[id] ?? 0;
    return current;
  }
  drawTabs();
  show(current);

  // ---- save, cancel
  const say = message => { note.textContent = message; };
  /** The changes the draft holds: [[key, value]]. Throws a TypeError with a plain message when a value cannot be saved. */
  function changes() {
    const out = [];
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    for (const key of [...BOOLEAN_KEYS, ...CORNER_KEYS]) if (!same(draft[key], baseline[key])) out.push([key, draft[key]]);
    const n = Number(draft.autoCollapseSeconds);
    if (draft.autoCollapseSeconds === '' || !Number.isFinite(n) || n < 0) throw new TypeError('Auto-collapse seconds must be 0 or more.');
    if (n !== baseline.autoCollapseSeconds) out.push(['autoCollapseSeconds', Math.min(600, Math.round(n))]);
    if (!sameTabs(draft.tabs, baseline.tabs)) out.push(['playerSidebarTabs', serializePolicy(draft.tabs)]);
    const layout = customize?.state().items;
    if (layout && !sameLayout(layout, layoutAtLoad())) out.push(['gmDockLayout', serializeLayout(layout)]);
    return out;
  }
  const sameTabs = (a, b) => {
    const x = cleanPolicy(a), y = cleanPolicy(b);
    return x.others === y.others && [...new Set([...CORE_TAB_IDS, ...x.keep, ...x.hide, ...y.keep, ...y.hide])].every(id => tabKept(x, id) === tabKept(y, id));
  };

  async function save() {
    say('');
    let list;
    try { list = changes(); } catch (error) { say(error?.message ?? 'Some values cannot be saved.'); return false; }
    const failed = [];
    for (const [key, value] of list) {
      try { await state.write(key, value); } catch (error) { failed.push(error?.message ?? String(error)); }
    }
    if (failed.length) { say(`Some settings were not saved: ${failed.join(' ')}`); return false; }
    loadBaseline();
    syncControls();
    buildCustomize();
    guard.markClean();
    notify(list.length ? 'Dock settings saved.' : 'Nothing to save.');
    return true;
  }
  function syncControls() {
    for (const [key, control] of controls) control.set(draft[key]);
    drawTabs();
  }
  function reset() {
    say('');
    draft = { ...baseline, tabs: structuredClone(baseline.tabs) };
    syncControls();
    buildCustomize();
    guard.markClean();
  }
  saveBtn.addEventListener('click', () => { void save(); });
  cancelBtn.addEventListener('click', async () => {
    if (onCancel) { await onCancel(); return; }
    if (await guard.confirm()) reset();
  });
  guard.watch(root);

  // ---- handle: show/attach/detach keep the draft; scroll and focus come back
  let detachedFocus = null;
  const handle = {
    root, show, tab: () => current, isDirty: () => guard.dirty, save, reset,
    confirmLeave: () => guard.confirm(),
    detach() {
      scrolls[current] = panels.scrollTop ?? 0;
      detachedFocus = doc.activeElement && root.contains(doc.activeElement) ? doc.activeElement : null;
      root.remove();
    },
    attach(container) {
      container.append(root);
      panels.scrollTop = scrolls[current] ?? 0;
      detachedFocus?.focus?.();
      detachedFocus = null;
    },
    destroy() { destroyed = true; root.remove(); }
  };
  return handle;
}
