/**
 * The Dock's Setup form (GM only): one form, two sub-tabs (Player Dock, GM Dock), one draft, one footer. Plain DOM calls (testable with a mocked
 * DOM), so the standalone window (setup-window.js) and General Manager's Modules area (ag-dock-setup/1 `mount`) show the same thing.
 *
 * Each profile tab has the same sections: Dock (show, corner, scene controls under the dock, scene navigation), Interface (Region Controls and Journal Note
 * controls as separate switches, players list, start collapsed, auto-collapse, sidebar tabs), Scene tools (the matrix, scene-matrix.js) and, for players,
 * Launchers; the GM Dock tab also holds Customize (gm-dock-customize.js). The player profile is world-scope ("Everyone"), the GM profile user-scope
 * ("Follows you") and hides NOTHING by default. Nothing is saved until Save Changes. Cancel puts every control back. Switching tabs loses nothing.
 * Every write goes through the settings controller, which refuses a non-GM; the form is not the gate.
 */
import { make } from './dock-core.js';
import { guardDirty } from './ag-dialogs.mjs';
import { CORNERS, PROFILE_KEYS } from './settings.js';
import { CORE_TAB_IDS, checklistRows, summarizeRows, policyFromChecklist, presetPolicy, parseStoredPolicy, cleanPolicy, serializePolicy, tabKept } from './sidebar-policy.js';
import { listExtraTabs, GM_PROTECTED_TABS } from './sidebar-tabs.js';
import { createCustomizeForm } from './gm-dock-customize.js';
import { createSceneMatrix } from './scene-matrix.js';

/** How many of the world's non-GM users Foundry lets use a permission, read from Foundry's own `User#can`. null when Foundry does not say. Never throws. */
export function playerAccessFromUsers(permission, users = globalThis.game?.users) {
  try {
    const players = [...(users?.contents ?? users ?? [])].filter(u => u && !u.isGM && typeof u.can === 'function');
    if (!players.length) return null;
    return { yes: players.filter(u => u.can(permission) === true).length, total: players.length };
  } catch { return null; }
}
import { cleanToolPolicy, serializeToolPolicy, toolVisible, groupVisible, SCENE_CATALOG } from './tool-policy.js';
import { resolveLayout, serializeLayout, sameLayout } from './gm-dock-layout.js';
import { fromUuidSafe } from './gm-dock.js';

export const TABS = Object.freeze([{ id: 'player', label: 'Player Dock' }, { id: 'gm', label: 'GM Dock' }]);
const SCOPE_BADGES = Object.freeze({ world: 'Everyone (world)', user: 'Follows you', client: 'This device' });
const PROFILES = Object.freeze(['player', 'gm']);
const NOUN = Object.freeze({ player: 'player', gm: 'GM' });
const BOOLEAN_KEYS = Object.freeze(['playerDock', 'gmDock', 'hideLaunchersWithDock']
  .concat(PROFILES.flatMap(p => ['dockSceneControls', 'pullSceneNavigationLeft', 'hideRegionControls', 'hideNoteControls', 'hidePlayersList', 'collapsePlayerSidebar'].map(n => PROFILE_KEYS[p][n]))));
const CORNER_KEYS = Object.freeze(PROFILES.map(p => PROFILE_KEYS[p].corner));
const SECONDS_KEYS = Object.freeze(PROFILES.map(p => PROFILE_KEYS[p].autoCollapseSeconds));

const text = (doc, tag, attrs, value) => { const el = make(doc, tag, attrs); el.textContent = value; return el; };
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function createSetupForm(doc, { game, state, fromUuid = globalThis.fromUuid, notify = () => {}, onDirty = () => {}, onCancel = null, tab = 'player', uid = 'agm-setup', askDiscard,
  hideTabs = false, resetPosition = () => false, onMaintenance = null, getLive = () => globalThis.ui?.controls?.controls ?? null, getPlayerAccess = playerAccessFromUsers, localize = s => globalThis.game?.i18n?.localize?.(s) ?? s } = {}) {
  const isGM = Boolean(game?.user?.isGM);
  const root = make(doc, 'div', { class: 'ag-pad agm-setup', 'data-agm-setup': '' });
  const tabsRow = make(doc, 'div', { class: 'ag-tabs ag-tabs--sub', role: 'tablist', 'aria-label': 'Dock profiles' });
  const panels = make(doc, 'div', { class: 'agm-setup__panels ag-scroll', 'data-agm-setup-panels': '' });
  const status = make(doc, 'span', { class: 'ag-footer__status', role: 'status', 'aria-live': 'polite', 'data-agm-setup-status': '' });
  const note = make(doc, 'p', { class: 'agm-setup__message', role: 'alert', 'data-agm-setup-message': '' });
  const cancelBtn = text(doc, 'button', { type: 'button', class: 'ag-btn', 'data-agm-setup-act': 'cancel' }, 'Cancel');
  const saveBtn = text(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--primary', 'data-agm-setup-act': 'save' }, 'Save Changes');
  const footer = make(doc, 'footer', { class: 'ag-footer agm-setup__footer' }, [cancelBtn, status, saveBtn]);
  if (!hideTabs) root.append(tabsRow);
  root.append(panels, note, footer);

  const guard = guardDirty({ status: () => status, ask: askDiscard, onChange: dirty => onDirty(dirty) });
  let destroyed = false, current = TABS.some(t => t.id === tab) ? tab : 'player';

  // ---- the draft: one value per editable setting, read from what is saved
  const read = key => state.read(key);
  let baseline = {}, draft = {};
  const controls = new Map(); // key -> { set(value) } to push a value into the control
  const matrices = new Map(); // profile -> matrix handle
  const tabsDraftOf = p => draft.tabs[p];
  function loadBaseline() {
    baseline = { tabs: {}, tools: {} };
    for (const key of [...BOOLEAN_KEYS, ...CORNER_KEYS, ...SECONDS_KEYS]) baseline[key] = read(key);
    for (const p of PROFILES) {
      baseline.tabs[p] = parseStoredPolicy(read(PROFILE_KEYS[p].sidebarTabs)) ?? cleanPolicy({});
      baseline.tools[p] = cleanToolPolicy(read(PROFILE_KEYS[p].tools)) ?? cleanToolPolicy('');
    }
    draft = { ...baseline, tabs: structuredClone(baseline.tabs), tools: structuredClone(baseline.tools) };
  }
  loadBaseline();

  // ---- control builders
  const hint = (value, id) => text(doc, 'p', { class: 'ag-field__hint', ...(id ? { id } : {}) }, value);
  const badge = scope => text(doc, 'span', { class: 'ag-badge' }, SCOPE_BADGES[scope]);
  const section = (title, scope, ...kids) => {
    const head = make(doc, 'div', { class: 'ag-section__head' }, [text(doc, 'h3', { class: 'ag-section__title' }, title), ...(scope ? [badge(scope)] : [])]);
    return make(doc, 'section', { class: 'ag-section agm-setup__group', 'aria-label': title }, [head, ...kids]);
  };
  function checkbox(key, label, help, { after } = {}) {
    const id = `${uid}-${key}`;
    const input = make(doc, 'input', { type: 'checkbox', id, 'data-agm-setup-key': key, 'aria-describedby': `${id}-hint` });
    const set = value => { input.checked = value === true; if (value === true) input.setAttribute('checked', ''); else input.removeAttribute('checked'); };
    set(draft[key]);
    input.addEventListener('change', () => { draft[key] = input.checked === true; after?.(input.checked === true); });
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
  function seconds(key, help) {
    const id = `${uid}-${key}`;
    const input = make(doc, 'input', { type: 'number', min: '0', max: '600', step: '1', id, 'data-agm-setup-key': key });
    input.value = String(draft[key]);
    input.addEventListener('input', () => { draft[key] = input.value; });
    controls.set(key, { set: value => { input.value = String(value); } });
    return make(doc, 'div', { class: 'ag-field' }, [text(doc, 'label', { for: id }, 'Auto-collapse chat and Settings after (seconds)'), input, hint(help)]);
  }

  // ---- the sidebar tab checklist, per profile
  function tabChecklist(p) {
    const box = make(doc, 'div', { class: 'agm-checks', 'data-agm-setup-tabs': p });
    const summary = text(doc, 'span', { class: 'ag-field__hint', role: 'status', 'data-agm-tab-summary': p }, '');
    let rows = [];
    const protectedIds = p === 'gm' ? GM_PROTECTED_TABS : ['chat'];
    const listed = () => rows.map(r => r.id);
    const keptNow = () => rows.filter(r => r.kept).map(r => r.id);
    const pick = () => policyFromChecklist(listed(), [...keptNow(), ...(p === 'gm' ? ['settings'] : [])]);
    function draw() {
      rows = checklistRows(tabsDraftOf(p), listExtraTabs(doc)).map(r => ({ ...r, locked: protectedIds.includes(r.id), kept: protectedIds.includes(r.id) ? true : r.kept }));
      for (const old of [...box.children]) old.remove();
      for (const row of rows) {
        const input = make(doc, 'input', { type: 'checkbox', 'data-agm-setup-tab': row.id, 'data-agm-profile': p });
        input.checked = row.kept; if (row.kept) input.setAttribute('checked', '');
        if (row.locked) input.disabled = true;
        input.addEventListener('change', () => { row.kept = input.checked === true; draft.tabs[p] = pick(); summary.textContent = summarizeRows(rows); });
        const lab = make(doc, 'label', { class: 'ag-field--inline' }, [input]);
        lab.append(text(doc, 'span', {}, ` ${row.label}${row.locked ? ' (always kept)' : ''}${row.note ? ` (${row.note})` : ''}`));
        box.append(lab);
      }
      summary.textContent = summarizeRows(rows);
    }
    function preset(which) {
      draft.tabs[p] = presetPolicy(which, listed());
      if (p === 'gm' && which === 'chat') draft.tabs[p] = policyFromChecklist(listed(), ['settings']);
      draw(); guard.markDirty(); box.querySelector('input')?.focus?.();
    }
    const btn = (which, label) => { const b = text(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--sm', 'data-agm-tab-preset': which, 'data-agm-profile': p }, label); b.addEventListener('click', () => preset(which)); return b; };
    draw();
    return { draw, node: make(doc, 'fieldset', { class: 'ag-field' }, [text(doc, 'legend', {}, p === 'gm' ? 'Tabs I keep' : 'Tabs players keep'), box,
      make(doc, 'div', { class: 'ag-cluster' }, [btn('everything', 'Keep everything'), btn('chat', 'Keep Chat only'), summary]),
      hint(p === 'gm' ? 'An unticked tab disappears for you. Chat and Settings always stay, so you can always reach the Dock settings.' : 'An unticked tab disappears for players and the remaining tabs close up the space; if a player had it open they land on Chat. Tabs other modules add are listed too. With the player dock on, players can still open Combat and Settings from it. Keep Chat only also hides tabs added later.')]) };
  }

  // ---- one profile's panel
  const tabLists = new Map();
  function profilePanel(p) {
    const k = PROFILE_KEYS[p], isP = p === 'player', scope = isP ? 'world' : 'user';
    const matrix = createSceneMatrix(doc, {
      profile: p, isGM: !isP, uid, localize, live: getLive, playerAccess: getPlayerAccess, policy: () => draft.tools[p], replace: next => { draft.tools[p] = next; },
      isSwitched: gid => draft[gid === 'regions' ? k.hideRegionControls : k.hideNoteControls] === true,
      setSwitch: (gid, hide) => { const key = gid === 'regions' ? k.hideRegionControls : k.hideNoteControls; draft[key] = hide; controls.get(key)?.set(hide); },
      onChange: () => guard.markDirty()
    });
    matrices.set(p, matrix);
    const refreshMatrix = () => matrix.refresh();
    const tabs = tabChecklist(p); tabLists.set(p, tabs);
    const dockGroup = isP
      ? section('Dock', 'world',
        checkbox(k.shown, 'Show the player dock', 'A small group of buttons for players in the corner you pick: Combat (with a small round Macros button beside it), Conditions and Objectives overlay (each only while its module is on and the player may open it; the Quest Log window opens from the Ashen Gate menu), User Settings, Foundry Settings and an Ashen Gate menu of the windows that player may open (with a small round Music button beside it), plus a button that minimizes the dock to a small handle. Each player can also move their own dock with its handle. GMs never see the player dock.'),
        corners(k.corner, 'Player dock corner', 'player-corner'),
        checkbox(k.dockSceneControls, 'Move players\' scene controls under the player dock', 'Needs the player dock. Moves the players\' scene controls to just under the dock in two rows: the Tokens group on top, its tools below (players get every group Foundry lets them use, not just Tokens). The buttons work as before.'),
        checkbox(k.pullSceneNavigationLeft, 'Pull the scene navigation to the left', 'Moves the players\' scene navigation bar to sit beside the player dock (dock in the top left corner) or beside the scene controls. It works with or without the dock.'))
      : section('Dock', 'client',
        checkbox(k.shown, 'Show the GM dock', 'A small group of navigation buttons in a corner of your screen, like the player dock: Combat, Conditions, the Ashen Gate windows, Manager and your settings, with round Music and Macros buttons and a minimize handle. Nothing in Foundry\'s sidebar, hotbar or scene controls is hidden or moved by it. The dock and its corner are kept on this device.'),
        corners(k.corner, 'GM dock corner', 'gm-corner'),
        checkbox(k.dockSceneControls, 'Move my scene controls under the GM dock', 'Needs the GM dock. Your scene controls sit just under the dock in two rows: the groups on top, the open group\'s tools below; every group and tool stays reachable. Follows you to every device.'),
        checkbox(k.pullSceneNavigationLeft, 'Pull my scene navigation to the left', 'Moves your scene navigation bar to sit beside the GM dock or the scene controls. Follows you to every device.'),
        (() => {
          const row = make(doc, 'div', { class: 'ag-field' });
          const b = text(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--sm', 'data-agm-setup-act': 'reset-position' }, 'Reset dock position');
          const done = text(doc, 'span', { class: 'ag-field__hint', role: 'status', 'data-agm-position-note': '' }, '');
          b.addEventListener('click', () => { const ok = resetPosition(); done.textContent = ok === false ? 'Nothing to reset on this device.' : 'The dock is back at its corner on this device.'; });
          row.append(b, text(doc, 'span', { class: 'ag-badge' }, 'Applies now'), done, hint('Drag the dock by its handle (or focus the handle and use the arrow keys) to put it anywhere; the position is kept on this device only.'));
          return row;
        })());
    const interfaceGroup = section('Interface', scope,
      ...(isP ? [] : [hint('The GM view hides nothing unless you choose to. These switches are for you only; players are not affected.')]),
      checkbox(k.hideRegionControls, isP ? 'Hide Region Controls from players\' scene controls' : 'Hide Region Controls from my scene controls', 'Removes the Regions tool group. Only the buttons go: permissions and regions are unchanged.', { after: refreshMatrix }),
      checkbox(k.hideNoteControls, isP ? 'Hide Journal Note controls from players\' scene controls' : 'Hide Journal Note controls from my scene controls', 'Removes the Journal Notes tool group. Only the buttons go: permissions and notes are unchanged.', { after: refreshMatrix }),
      checkbox(k.hidePlayersList, isP ? 'Hide the players list from players' : 'Hide the players list from me', 'Hides the players, latency and FPS panel at the bottom left. Only the panel is hidden.'),
      checkbox(k.collapsePlayerSidebar, isP ? 'Start players with the sidebar collapsed' : 'Start my sidebar collapsed', 'Collapses the sidebar once when the game loads. It can be expanded afterwards. It takes effect the next time the game loads, not live.'),
      seconds(k.autoCollapseSeconds, 'When the sidebar chat or the Settings panel is opened, it closes again after this many seconds without use. It stays open while the pointer is over it, something is typed in the chat box, or a window or menu from it is open. 0 turns it off.'),
      tabs.node);
    const toolsGroup = section('Scene tools', scope,
      hint(isP ? 'Choose which scene control groups and tools players see. Only the buttons are hidden: nothing is locked and permissions do not change. Groups Foundry keeps from players (GM-only groups, or a missing permission) never appear for them, whatever is ticked. Tools another module adds to a group are listed when the controls have been built on this screen.' : 'Choose which scene control groups and tools you see. Your Tokens group and its Select tool are always on, and Chat and Settings are always kept, so you can always get back here.'),
      matrix.root);
    const kids = [dockGroup, interfaceGroup, toolsGroup];
    if (isP) kids.push(section('Launchers', 'world', checkbox('hideLaunchersWithDock', 'Hide the Actors sidebar launchers while the dock is showing', 'On by default: a player who has the player dock does not also see the Ashen Gate launcher buttons at the top of the Actors tab, because the dock\'s Ashen Gate menu opens the same windows. A minimized dock still counts as showing. Only the buttons are hidden: Player Access and permissions are unchanged. GMs always see their launchers.')));
    return kids;
  }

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
  const safe = Boolean(state.safeMode?.());
  const playerPanel = make(doc, 'div', { id: `${uid}-panel-player`, role: 'tabpanel', 'aria-labelledby': `${uid}-tab-player`, 'data-agm-panel': 'player', tabindex: '0' }, profilePanel('player'));
  const gmPanel = make(doc, 'div', { id: `${uid}-panel-gm`, role: 'tabpanel', 'aria-labelledby': `${uid}-tab-gm`, 'data-agm-panel': 'gm', tabindex: '0', hidden: '' }, [
    ...(safe ? [make(doc, 'p', { class: 'ag-notice ag-notice--warn', role: 'status', 'data-agm-safe-note': '' }, [text(doc, 'span', {}, 'Safe mode is on in this browser, so your GM view hides nothing here. Remove the "ashen-gate-dock.safe" entry from this browser\'s local storage to turn it off.')])] : []),
    ...profilePanel('gm'),
    section('Customize', 'user',
      hint('Choose which entries your GM dock shows and in what order. Your entries and order are kept for your user on every device. Add your own entries by dragging a Journal, Scene, Actor, Roll Table, Playlist or Macro into the Add an entry box.'),
      customizeHost),
    ...(typeof onMaintenance === 'function' ? [section('Maintenance', null,
      hint('Copy settings the Dock took over from General Manager, replace them, or put your GM view back to showing everything.'),
      (() => {
        const row = make(doc, 'div', { class: 'ag-field' });
        const b = text(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--sm', 'data-agm-setup-act': 'maintenance' }, 'Open maintenance…');
        b.addEventListener('click', () => { void Promise.resolve(onMaintenance()).catch(error => notify(error?.message ?? String(error))); });
        row.append(b);
        return row;
      })())] : [])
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
  show(current);

  // ---- save, cancel
  const say = message => { note.textContent = message; };
  const sameTabs = (a, b) => {
    const x = cleanPolicy(a), y = cleanPolicy(b);
    return x.others === y.others && [...new Set([...CORE_TAB_IDS, ...x.keep, ...x.hide, ...y.keep, ...y.hide])].every(id => tabKept(x, id) === tabKept(y, id));
  };
  /** The docked layout needs the Tokens group with at least one tool; a draft that removes it cannot be saved. */
  function checkDocking() {
    for (const p of PROFILES) {
      if (draft[PROFILE_KEYS[p].dockSceneControls] !== true) continue;
      const policy = draft.tools[p], tokens = SCENE_CATALOG.find(g => g.id === 'tokens');
      const shown = groupVisible(policy, 'tokens') && tokens.tools.some(([id]) => (p === 'gm' || id !== 'unconstrainedMovement') && toolVisible(policy, 'tokens', id));
      if (!shown) throw new TypeError(`Scene controls under the ${NOUN[p]} dock need the Tokens group with at least one tool shown.`);
    }
  }
  /** The changes the draft holds: [[key, value]]. Throws a TypeError with a plain message when a value cannot be saved. */
  function changes() {
    const out = [];
    for (const key of [...BOOLEAN_KEYS, ...CORNER_KEYS]) if (!sameJson(draft[key], baseline[key])) out.push([key, draft[key]]);
    for (const key of SECONDS_KEYS) {
      const n = Number(draft[key]);
      if (draft[key] === '' || !Number.isFinite(n) || n < 0) throw new TypeError('Auto-collapse seconds must be 0 or more.');
      if (n !== baseline[key]) out.push([key, Math.min(600, Math.round(n))]);
    }
    for (const p of PROFILES) {
      if (!sameTabs(draft.tabs[p], baseline.tabs[p])) out.push([PROFILE_KEYS[p].sidebarTabs, serializePolicy(draft.tabs[p])]);
      if (serializeToolPolicy(draft.tools[p]) !== serializeToolPolicy(baseline.tools[p])) out.push([PROFILE_KEYS[p].tools, serializeToolPolicy(draft.tools[p])]);
    }
    const layout = customize?.state().items;
    if (layout && !sameLayout(layout, layoutAtLoad())) out.push(['gmDockLayout', serializeLayout(layout)]);
    checkDocking();
    return out;
  }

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
    for (const tabs of tabLists.values()) tabs.draw();
    for (const m of matrices.values()) m.rebuild();
  }
  function reset() {
    say('');
    draft = { ...baseline, tabs: structuredClone(baseline.tabs), tools: structuredClone(baseline.tools) };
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
    /** The host asks before it switches away or closes: resolves false when the GM keeps editing; a discarded draft is dropped (every control back to what is saved). */
    confirmLeave: async () => { const was = guard.dirty; const ok = await guard.confirm(); if (ok && was) reset(); return ok; },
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
