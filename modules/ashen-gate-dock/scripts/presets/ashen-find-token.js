/**
 * "Find My Token" and similar tools another module adds to the Tokens group of the scene controls. General Manager 0.107.x kept them for players with the
 * scene controls docked, recognising them by name, label or icon with this pattern at runtime. From Dock 0.2.0 that is a scene tool policy instead
 * (tool-policy.js), and this pattern is used ONCE, by the settings migration, to list such a tool explicitly in the policy so nothing a player has today goes missing.
 * It is never used at runtime.
 */
export const FIND_TOKEN_PATTERN = /find[\s_-]*(my)?[\s_-]*token|locate[\s_-]*(my)?[\s_-]*token|my[\s_-]*token|token[\s_-]*(find|locate)|fa-(location-)?crosshairs|fa-binoculars|fa-street-view|fa-magnifying-glass-location/i;
const CORE_TOKEN_TOOLS = Object.freeze(['select', 'target', 'ruler', 'unconstrainedMovement']);

/** The ids of tools in the Tokens group (live controls: an object keyed by group, or an array of {name}) that the old pattern would have kept. */
export function findTokenToolIds(controls, localize = s => s) {
  const out = [];
  try {
    const groups = Array.isArray(controls) ? controls : Object.values(controls ?? {});
    const tokens = groups.find(g => g?.name === 'tokens' || g?.name === 'token');
    const tools = Array.isArray(tokens?.tools) ? tokens.tools : Object.values(tokens?.tools ?? {});
    for (const tool of tools) {
      const id = tool?.name;
      if (!id || CORE_TOKEN_TOOLS.includes(id)) continue;
      const label = typeof tool.title === 'string' ? localize(tool.title) : '';
      if (FIND_TOKEN_PATTERN.test(`${id} ${label} ${tool.icon ?? ''}`)) out.push(id);
    }
  } catch { /* the list stays as far as it got */ }
  return out;
}
