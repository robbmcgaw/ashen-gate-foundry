/**
 * The Scene tools matrix of the Setup form: one fold per scene control group (Tokens, Tiles, Drawings, ...), a "Show <group>" box and one box per tool, and
 * "New tools added later: Show | Hide". Plain DOM calls (testable with a mocked DOM). It edits a draft tool policy (tool-policy.js, deviations only) and never saves.
 *
 * Rows come from the V14 catalog merged with the live controls of this client (tools another module added are found there and stored by id). Groups Foundry
 * restricts to GMs are not listed for the player profile. Regions and Journal Notes: the group is shown or hidden by the switches in the Interface section (the
 * same state, so this fold shows only their tools); a GM's Tokens group and Select tool are always on.
 */
import { make } from './dock-core.js';
import { SCENE_CATALOG, SWITCHED_GROUPS, groupVisible, toolVisible, hiddenCount, cleanToolPolicy } from './tool-policy.js';

const text = (doc, tag, attrs, value) => { const el = make(doc, tag, attrs); el.textContent = value; return el; };

/** Merged rows: [{id, label, note, switched, tools: [{id, label, gmOnly}], extra}] for a profile. `live` = ui.controls.controls (object keyed by group or array). */
export function matrixRows({ profile, live = null, localize = s => s }) {
  const liveList = Array.isArray(live) ? live.map(g => [g?.name, g]) : Object.entries(live ?? {});
  const liveById = new Map(liveList.filter(([id]) => id));
  const rows = [];
  for (const g of SCENE_CATALOG) {
    if (profile === 'player' && (g.gmOnly || g.id === 'templates')) continue;
    const gmOnlyTools = new Set(g.gmOnlyTools ?? []);
    const tools = g.tools.filter(([id]) => profile === 'gm' || !gmOnlyTools.has(id)).map(([id, label]) => ({ id, label, extra: false }));
    const known = new Set(g.tools.map(([id]) => id));
    const l = liveById.get(g.id);
    for (const t of Array.isArray(l?.tools) ? l.tools : Object.values(l?.tools ?? {})) {
      if (t?.name && !known.has(t.name) && !tools.some(x => x.id === t.name)) tools.push({ id: t.name, label: typeof t.title === 'string' ? localize(t.title) : t.name, extra: true });
    }
    rows.push({ id: g.id, label: g.label, note: g.note ?? '', switched: Object.hasOwn(SWITCHED_GROUPS, g.id), tools, extra: false });
  }
  for (const [id, l] of liveById) {
    if (SCENE_CATALOG.some(g => g.id === id)) continue;
    const tools = (Array.isArray(l?.tools) ? l.tools : Object.values(l?.tools ?? {})).filter(t => t?.name).map(t => ({ id: t.name, label: typeof t.title === 'string' ? localize(t.title) : t.name, extra: true }));
    rows.push({ id, label: typeof l.title === 'string' ? localize(l.title) : id, note: 'Added by a module', switched: false, tools, extra: true });
  }
  return rows;
}

/** Groups Foundry offers to GMs only (players never get them, whatever is ticked): labels, for the note under the player matrix. */
export const gmOnlyGroupLabels = () => SCENE_CATALOG.filter(g => g.gmOnly || g.id === 'templates').map(g => g.label);

/**
 * The plain line under a permission-gated group's fold (player profile). `access` = {yes, total} from the current non-GM users, or null when unknown.
 * Foundry, not the Dock, decides: the group is on a player's screen only when Foundry's own permission lets them use it.
 */
export function accessNote(group, access) {
  if (!group) return '';
  if (group.permission) {
    const [, label] = group.permission;
    const base = `Foundry shows this group to a player only when their role has the "${label}" permission (Game Settings > Configure Permissions).`;
    if (!access || !access.total) return base;
    return `${base} Right now ${access.yes} of ${access.total} player${access.total === 1 ? '' : 's'} ${access.yes === 1 ? 'has' : 'have'} it.`;
  }
  if (group.permissionNote) return 'Foundry decides which players get this group; a player whose role is not allowed will not see it, whatever is ticked here.';
  return '';
}

/** Edits that keep the draft in deviation form: a value equal to the default is removed. Each returns the same policy object. */
export function setGroupShow(policy, gid, show) {
  const g = (policy.groups[gid] ??= {});
  if (show) delete g.show; else g.show = false;
  return prune(policy, gid);
}
export function setToolShown(policy, gid, tid, shown) {
  const g = (policy.groups[gid] ??= {});
  const dflt = g.others !== 'hide';
  g.tools ??= {};
  if (shown === dflt) delete g.tools[tid]; else g.tools[tid] = shown;
  return prune(policy, gid);
}
export function setOthers(policy, gid, others) {
  const g = (policy.groups[gid] ??= {});
  if (others === 'hide') g.others = 'hide'; else delete g.others;
  // Explicit entries equal to the new default are redundant.
  const dflt = g.others !== 'hide';
  for (const [tid, v] of Object.entries(g.tools ?? {})) if (v === dflt) delete g.tools[tid];
  return prune(policy, gid);
}
function prune(policy, gid) {
  const g = policy.groups[gid];
  if (g?.tools && !Object.keys(g.tools).length) delete g.tools;
  if (g && !Object.keys(g).length) delete policy.groups[gid];
  return policy;
}
/** "Token tools only": Select, Select Targets and Measure in Tokens, every other group hidden. `switchedOn` is asked to hide Regions and Notes (the switches). */
export function tokenToolsOnly(rows) {
  const policy = cleanToolPolicy('');
  policy.groups.tokens = { tools: { select: true, target: true, ruler: true }, others: 'hide' };
  for (const r of rows) if (r.id !== 'tokens' && !r.switched) policy.groups[r.id] = { show: false };
  return policy;
}

/**
 * Builds the section. `api`: { policy() -> draft policy, replace(policy), isSwitched(gid) -> bool, setSwitch(gid, hide), isGM, live(), localize, onChange(), uid }.
 * Returns {root, rebuild()}.
 */
export function createSceneMatrix(doc, api) {
  const root = make(doc, 'div', { class: 'agm-matrix', 'data-agm-matrix': api.profile });
  const toolbar = make(doc, 'div', { class: 'ag-cluster' });
  const list = make(doc, 'div', { class: 'agm-matrix__list' });
  const summary = text(doc, 'span', { class: 'ag-field__hint', role: 'status', 'data-agm-matrix-summary': '' }, '');
  const everything = text(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--sm', 'data-agm-matrix-preset': 'everything' }, 'Show everything');
  const tokensOnly = text(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--sm', 'data-agm-matrix-preset': 'tokens' }, 'Token tools only');
  toolbar.append(everything, tokensOnly, summary);
  const unavailable = api.profile === 'player'
    ? text(doc, 'p', { class: 'ag-field__hint', 'data-agm-matrix-unavailable': '' }, `Not listed because Foundry offers them to GMs only, so players never see them: ${gmOnlyGroupLabels().join(', ')}.`)
    : null;
  root.append(toolbar, list); if (unavailable) root.append(unavailable);
  const counts = new Map();

  const refreshCounts = rows => {
    let total = 0;
    for (const r of rows) {
      const n = hiddenCount(api.policy(), r.id) + (r.switched && api.isSwitched(r.id) ? 1 : 0);
      total += n;
      const el = counts.get(r.id); if (el) el.textContent = n ? `${n} hidden` : '';
    }
    summary.textContent = total ? `${total} hidden` : 'Nothing hidden';
  };

  function build() {
    const rows = matrixRows({ profile: api.profile, live: api.live?.() ?? null, localize: api.localize });
    for (const old of [...list.children]) old.remove();
    counts.clear();
    for (const r of rows) {
      const count = text(doc, 'span', { class: 'ag-fold__count' }, '');
      counts.set(r.id, count);
      const details = make(doc, 'details', { class: 'ag-fold', 'data-agm-matrix-group': r.id });
      details.append(make(doc, 'summary', { class: 'ag-fold__summary' }, [text(doc, 'span', { class: 'ag-fold__title' }, r.label), count]));
      const body = make(doc, 'div', { class: 'ag-fold__body' });
      const locked = api.isGM && r.id === 'tokens';
      if (r.note) body.append(text(doc, 'p', { class: 'ag-field__hint' }, r.note));
      if (api.profile === 'player') {
        const g = SCENE_CATALOG.find(x => x.id === r.id), perm = g?.permission?.[0];
        const msg = accessNote(g, perm ? (api.playerAccess?.(perm) ?? null) : null);
        if (msg) body.append(text(doc, 'p', { class: 'ag-field__hint', 'data-agm-matrix-access': r.id }, msg));
      }
      if (r.switched) body.append(text(doc, 'p', { class: 'ag-field__hint' }, r.id === 'regions' ? 'The group is shown or hidden with Hide Region Controls above.' : 'The group is shown or hidden with Hide Journal Note controls above.'));
      else if (r.tools.length || r.extra) {
        const box = make(doc, 'input', { type: 'checkbox', 'data-agm-matrix-show': r.id, 'aria-label': `Show ${r.label}` });
        box.checked = groupVisible(api.policy(), r.id); if (box.checked) box.setAttribute('checked', '');
        if (locked) { box.disabled = true; box.checked = true; }
        box.addEventListener('change', () => { setGroupShow(api.policy(), r.id, box.checked); api.onChange(); refreshCounts(rows); });
        const lab = make(doc, 'label', { class: 'ag-field--inline' }, [box]);
        lab.append(text(doc, 'span', {}, ` Show ${r.label}${locked ? ' (always on for you)' : ''}`));
        body.append(lab);
      }
      for (const t of r.tools) {
        const box = make(doc, 'input', { type: 'checkbox', 'data-agm-matrix-tool': `${r.id}.${t.id}`, 'aria-label': `${t.label}${t.extra ? ' (added by a module)' : ''}` });
        const on = toolVisible(api.policy(), r.id, t.id); box.checked = on; if (on) box.setAttribute('checked', '');
        const lockedTool = api.isGM && r.id === 'tokens' && t.id === 'select';
        if (lockedTool) { box.disabled = true; box.checked = true; }
        box.addEventListener('change', () => { setToolShown(api.policy(), r.id, t.id, box.checked); api.onChange(); refreshCounts(rows); });
        const lab = make(doc, 'label', { class: 'ag-field--inline' }, [box]);
        lab.append(text(doc, 'span', {}, ` ${t.label}${lockedTool ? ' (always on for you)' : ''}${t.extra ? ' (added by a module)' : ''}`));
        body.append(lab);
      }
      if (!r.tools.length && !r.extra && !r.switched) body.append(text(doc, 'p', { class: 'ag-field__hint' }, 'Nothing to show or hide here.'));
      // What happens to a tool this list does not know yet (a module adds it later).
      const name = `${api.uid}-${api.profile}-${r.id}-others`;
      const fs = make(doc, 'fieldset', { class: 'ag-field' }, [text(doc, 'legend', {}, 'New tools added later')]);
      for (const [value, label] of [['show', 'Show'], ['hide', 'Hide']]) {
        const radio = make(doc, 'input', { type: 'radio', name, value, 'data-agm-matrix-others': `${r.id}.${value}` });
        radio.checked = (api.policy().groups[r.id]?.others ?? 'show') === value; if (radio.checked) radio.setAttribute('checked', '');
        radio.addEventListener('change', () => { if (radio.checked) { setOthers(api.policy(), r.id, value); api.onChange(); refreshCounts(rows); } });
        const lab = make(doc, 'label', { class: 'ag-field--inline' }, [radio]); lab.append(text(doc, 'span', {}, ` ${label}`)); fs.append(lab);
      }
      if (r.tools.length || r.extra) body.append(fs);
      details.append(body);
      list.append(details);
    }
    refreshCounts(rows);
    return rows;
  }
  let rows = build();
  everything.addEventListener('click', () => { api.replace(cleanToolPolicy('')); for (const r of rows) if (r.switched) api.setSwitch(r.id, false); rows = build(); api.onChange(); everything.focus?.(); });
  tokensOnly.addEventListener('click', () => {
    api.replace(tokenToolsOnly(rows));
    for (const r of rows) if (r.switched) api.setSwitch(r.id, true);
    rows = build(); api.onChange(); tokensOnly.focus?.();
  });
  return { root, rebuild: () => { rows = build(); }, refresh: () => refreshCounts(rows) };
}
