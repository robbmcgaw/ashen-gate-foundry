/**
 * Scene tool policy (Dock 0.2.0): which scene control groups and tools a profile shows. Pure logic, no Foundry globals.
 *
 * Stored as JSON text, as DEVIATIONS only, so an empty policy `{}` hides nothing:
 *   {"v":1,"groups":{"walls":{"show":false},"tokens":{"tools":{"target":false},"others":"show"}}}
 * A tool is visible when its group is shown (`show !== false`) and `tools[id] ?? (others === 'hide' ? false : true)`.
 * Anything outside the shape (wrong version, too many groups or tools, bad ids, wrong types) reads as "not set" and is never repaired.
 */
export const POLICY_VERSION = 1;
export const MAX_GROUPS = 64;
export const MAX_TOOLS = 128;
const ID = /^[A-Za-z0-9_-]{1,40}$/;

/** The V14 (14.367) scene control groups and tools, from each layer's prepareSceneControls. Labels are English fallbacks; the form shows Foundry's own titles when it can. */
export const SCENE_CATALOG = Object.freeze([
  { id: 'tokens', label: 'Tokens', tools: [['select', 'Select Tokens'], ['target', 'Select Targets'], ['ruler', 'Measure Distance'], ['unconstrainedMovement', 'Unconstrained Movement']], gmOnlyTools: ['unconstrainedMovement'] },
  { id: 'templates', label: 'Measurement', tools: [], note: 'Foundry no longer offers this group to anyone.' },
  { id: 'tiles', label: 'Tiles', gmOnly: true, tools: [['select', 'Select Tiles'], ['tile', 'Place Tiles'], ['browse', 'Browse Tiles'], ['snap', 'Snap to Grid'], ['togglePalette', 'Tile Palette']] },
  { id: 'drawings', label: 'Drawings', permission: ['DRAWING_CREATE', 'Create Drawings'], tools: [['select', 'Select Drawings'], ['rect', 'Rectangle'], ['ellipse', 'Ellipse'], ['polygon', 'Polygon'], ['freehand', 'Freehand'], ['text', 'Text'], ['snap', 'Snap to Grid'], ['togglePalette', 'Drawing Palette'], ['clear', 'Clear Drawings']] },
  { id: 'walls', label: 'Walls', gmOnly: true, tools: [['select', 'Select Walls'], ['wall', 'Draw Walls'], ['solid', 'Standard Walls'], ['terrain', 'Terrain Walls'], ['invisible', 'Invisible Walls'], ['ethereal', 'Ethereal Walls'], ['doors', 'Doors'], ['secret', 'Secret Doors'], ['window', 'Windows'], ['snap', 'Snap to Grid'], ['togglePalette', 'Wall Palette'], ['closeDoors', 'Close Doors'], ['clear', 'Clear Walls']] },
  { id: 'lighting', label: 'Lighting', gmOnly: true, tools: [['select', 'Select Lights'], ['light', 'Draw Lights'], ['day', 'Day'], ['night', 'Night'], ['reset', 'Reset Fog'], ['togglePalette', 'Light Palette'], ['clear', 'Clear Lights']] },
  { id: 'sounds', label: 'Ambient Sounds', gmOnly: true, tools: [['select', 'Select Sounds'], ['sound', 'Place Sounds'], ['preview', 'Preview Sounds'], ['togglePalette', 'Sound Palette'], ['clear', 'Clear Sounds']] },
  { id: 'regions', label: 'Regions', permissionNote: true, tools: [['select', 'Select Regions'], ['templateMode', 'Template Mode'], ['rectangle', 'Rectangle'], ['circle', 'Circle'], ['ellipse', 'Ellipse'], ['cone', 'Cone'], ['ring', 'Ring'], ['line', 'Line'], ['emanation', 'Emanation'], ['polygon', 'Polygon'], ['hole', 'Hole'], ['snap', 'Snap to Grid'], ['togglePalette', 'Region Palette'], ['clear', 'Clear Regions']] },
  { id: 'notes', label: 'Journal Notes', permission: ['NOTE_CREATE', 'Create Journal Notes'], tools: [['select', 'Select Notes'], ['journal', 'Create Notes'], ['toggle', 'Toggle Notes'], ['togglePalette', 'Note Palette'], ['clear', 'Clear Notes']] }
]);
export const catalogGroup = id => SCENE_CATALOG.find(g => g.id === id) ?? null;
/** Groups whose group-level visibility is the Region / Note switch (Interface section), not this policy. */
export const SWITCHED_GROUPS = Object.freeze({ regions: 'hideRegionControls', notes: 'hideNoteControls' });

/** The cleaned policy, or null when the value is not a valid policy (so "not set" and "malformed" read the same: hide nothing). `{}` is valid. */
export function cleanToolPolicy(value) {
  let raw = value;
  if (typeof raw === 'string') {
    if (raw.trim() === '') return { v: POLICY_VERSION, groups: {} };
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.v !== POLICY_VERSION) return null;
  const groups = raw.groups ?? {};
  if (!groups || typeof groups !== 'object' || Array.isArray(groups)) return null;
  const entries = Object.entries(groups);
  if (entries.length > MAX_GROUPS) return null;
  const out = {};
  for (const [id, g] of entries) {
    if (!ID.test(id) || !g || typeof g !== 'object' || Array.isArray(g)) return null;
    const clean = {};
    if (g.show !== undefined) { if (typeof g.show !== 'boolean') return null; if (g.show === false) clean.show = false; }
    if (g.others !== undefined) { if (g.others !== 'show' && g.others !== 'hide') return null; if (g.others === 'hide') clean.others = 'hide'; }
    if (g.tools !== undefined) {
      if (!g.tools || typeof g.tools !== 'object' || Array.isArray(g.tools)) return null;
      const tools = Object.entries(g.tools);
      if (tools.length > MAX_TOOLS) return null;
      const t = {};
      for (const [tid, on] of tools) { if (!ID.test(tid) || typeof on !== 'boolean') return null; t[tid] = on; }
      if (Object.keys(t).length) clean.tools = t;
    }
    if (Object.keys(clean).length) out[id] = clean;
  }
  return { v: POLICY_VERSION, groups: out };
}
export const serializeToolPolicy = policy => { const p = cleanToolPolicy(policy) ?? { v: POLICY_VERSION, groups: {} }; return Object.keys(p.groups).length ? JSON.stringify(p) : ''; };
export const hidesNothing = policy => Object.keys((cleanToolPolicy(policy) ?? { groups: {} }).groups).length === 0;

export function groupVisible(policy, groupId) { return (policy?.groups?.[groupId]?.show) !== false; }
export function toolVisible(policy, groupId, toolId) {
  const g = policy?.groups?.[groupId];
  if (g?.show === false) return false;
  const explicit = g?.tools?.[toolId];
  return explicit !== undefined ? explicit : g?.others !== 'hide';
}
/** Number of hidden entries in a group, for the "n hidden" line (catalog tools only plus explicit deviations). */
export function hiddenCount(policy, groupId) {
  const g = policy?.groups?.[groupId];
  if (!g) return 0;
  if (g.show === false) return 1;
  return Object.values(g.tools ?? {}).filter(v => v === false).length + (g.others === 'hide' ? 1 : 0);
}

/**
 * What to hide in a controls object as the hook gives it (object keyed by group name; older cores an array of {name}):
 * `{ groups: [names], tools: {group: [ids]} }`. `switches` = {regions: bool, notes: bool} (true = hide that group). `protect` = {groups, tools:{group:[ids]}} that are
 * never hidden. Which groups a player may use is Foundry's decision (its own `visible` flags, applied after the hook): this plan only ever hides what the policy hides, never a group because it is not Tokens (0.2.6 removed the Token-only filter). `keepTokens` forces Select visible in the Tokens group (the docked layout needs a tool to stay).
 */
export function planHiding(controls, policy, { switches = {}, protect = {}, keepTokens = false } = {}) {
  const groups = [], tools = {};
  const list = Array.isArray(controls) ? controls.map(c => [c?.name, c]) : Object.entries(controls ?? {});
  const protectedGroup = id => (protect.groups ?? []).includes(id);
  const protectedTool = (g, t) => (protect.tools?.[g] ?? []).includes(t);
  for (const [id, group] of list) {
    if (!id || !group) continue;
    const switched = SWITCHED_GROUPS[id] ? switches[id] === true : false;
    const hideGroup = (switched || !groupVisible(policy, id)) && !protectedGroup(id);
    if (hideGroup) { groups.push(id); continue; }
    const present = Array.isArray(group.tools) ? group.tools.map(t => t?.name) : Object.keys(group.tools ?? {});
    for (const tid of present) {
      if (!tid) continue;
      if (!toolVisible(policy, id, tid) && !protectedTool(id, tid)) (tools[id] ??= []).push(tid);
    }
  }
  if (keepTokens) {
    const hidden = groups.indexOf('tokens');
    if (hidden >= 0) groups.splice(hidden, 1);
    if (tools.tokens) { tools.tokens = tools.tokens.filter(t => t !== 'select'); if (!tools.tokens.length) delete tools.tokens; }
  }
  return { groups, tools };
}

/** Applies a plan in place by setting `visible = false` (core's own cleaning then removes the tool, and a group left with no tools). Returns true when it changed something. */
export function applyPlan(controls, plan) {
  let changed = false;
  const get = (id) => Array.isArray(controls) ? controls.find(c => c?.name === id) : controls?.[id];
  for (const id of plan.groups) { const g = get(id); if (g && g.visible !== false) { g.visible = false; changed = true; } }
  for (const [id, ids] of Object.entries(plan.tools)) {
    const g = get(id); if (!g?.tools) continue;
    for (const tid of ids) {
      const t = Array.isArray(g.tools) ? g.tools.find(x => x?.name === tid) : g.tools[tid];
      if (t && t.visible !== false) { t.visible = false; changed = true; }
    }
  }
  return changed;
}
