/**
 * The Dock's saved settings: same key names as General Manager 0.107.0 used, in the `ashen-gate-dock` namespace (all `config:false`,
 * world ones `restricted:true`, so they are never edited in Foundry's own Settings screen and Foundry itself refuses a player's write).
 * `clean(raw)` returns {ok, value}: a malformed stored value is {ok:false} and reads as the default. Nothing here repairs stored data.
 */
import { MODULE_ID } from './config.js';
import { cleanPolicy, parseStoredPolicy, serializePolicy } from './sidebar-policy.js';
import { cleanToolPolicy, serializeToolPolicy } from './tool-policy.js';

export const CORNERS = Object.freeze({ 'top-left': 'Top left', 'top-right': 'Top right', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right' });
export const DEFAULT_CORNER = 'top-left';
export const DEFAULT_AUTO_COLLAPSE_SECONDS = 8;
export const MAX_AUTO_COLLAPSE_SECONDS = 600;

const bool = raw => typeof raw === 'boolean' ? { ok: true, value: raw } : { ok: false };
const corner = raw => typeof raw === 'string' && Object.hasOwn(CORNERS, raw) ? { ok: true, value: raw } : { ok: false };
const seconds = raw => {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return { ok: false };
  return { ok: true, value: Math.min(MAX_AUTO_COLLAPSE_SECONDS, Math.max(0, Math.round(raw))) };
};
/** '' means not set; anything else must parse to a policy object. */
const tabs = raw => {
  if (raw === '' || raw === undefined || raw === null) return { ok: true, unset: true, value: '' };
  const policy = parseStoredPolicy(raw);
  return policy ? { ok: true, value: serializePolicy(policy) } : { ok: false };
};
const text = raw => typeof raw === 'string' ? { ok: true, value: raw } : { ok: false };
/** '' means not set (hide nothing); anything else must be a valid scene tool policy. */
const toolPolicy = raw => {
  if (raw === '' || raw === undefined || raw === null) return { ok: true, unset: true, value: '' };
  const policy = cleanToolPolicy(raw);
  return policy ? { ok: true, value: serializeToolPolicy(policy) } : { ok: false };
};

/** scope: 'world' | 'client' | 'user'. `state` is the name in getState() (the names the chrome files read). */
export const SETTING_DEFS = Object.freeze([
  { key: 'playerDock', state: 'playerDock', scope: 'world', type: Boolean, default: false, clean: bool, name: 'Show the player dock', hint: 'Players get a small group of buttons in a corner of the screen.' },
  { key: 'playerDockCorner', state: 'playerDockCorner', scope: 'world', type: String, default: DEFAULT_CORNER, clean: corner, choices: CORNERS, name: 'Player dock corner', hint: 'Which corner of the screen the player dock sits in.' },
  { key: 'dockSceneControls', state: 'dockSceneControls', scope: 'world', type: Boolean, default: false, clean: bool, name: 'Move players\' scene controls under the player dock', hint: 'Needs the player dock.' },
  { key: 'hidePlayerSceneTools', state: 'hideSceneTools', scope: 'world', type: Boolean, default: false, clean: bool, name: 'Hide Region Controls and Journal Notes from players\' scene controls', hint: 'Only the buttons are hidden.' },
  { key: 'hidePlayersList', state: 'hidePlayersList', scope: 'world', type: Boolean, default: false, clean: bool, name: 'Hide the players list from players', hint: 'Only the panel is hidden.' },
  { key: 'collapsePlayerSidebar', state: 'collapsePlayerSidebar', scope: 'world', type: Boolean, default: false, clean: bool, name: 'Start players with the sidebar collapsed', hint: 'Applied once when a player loads the game.' },
  { key: 'autoCollapseSeconds', state: 'autoCollapseSeconds', scope: 'world', type: Number, default: DEFAULT_AUTO_COLLAPSE_SECONDS, clean: seconds, name: 'Auto-collapse chat and Settings after (seconds)', hint: '0 turns it off.' },
  { key: 'pullSceneNavigationLeft', state: 'pullSceneNavigationLeft', scope: 'world', type: Boolean, default: false, clean: bool, name: 'Pull the scene navigation to the left', hint: 'Players only.' },
  { key: 'hideLaunchersWithDock', state: 'hideLaunchersWithDock', scope: 'world', type: Boolean, default: true, clean: bool, name: 'Hide the Actors sidebar launchers while the dock is showing', hint: 'On by default.' },
  { key: 'playerSidebarTabs', state: 'playerSidebarTabs', scope: 'world', type: String, default: '', clean: tabs, name: 'Sidebar tabs players keep', hint: 'Which sidebar tabs players see. Chat is always kept.' },
  { key: 'hideRegionControls', state: 'hideRegionControls', scope: 'world', type: Boolean, default: false, fallbackKey: 'hidePlayerSceneTools', clean: bool, name: 'Hide Region Controls from players\' scene controls', hint: 'Only the buttons are hidden.' },
  { key: 'hideNoteControls', state: 'hideNoteControls', scope: 'world', type: Boolean, default: false, fallbackKey: 'hidePlayerSceneTools', clean: bool, name: 'Hide Journal Note controls from players\' scene controls', hint: 'Only the buttons are hidden.' },
  { key: 'playerTools', state: 'playerTools', scope: 'world', type: String, default: '', clean: toolPolicy, name: 'Scene tools players see', hint: 'Deviations from showing everything.' },
  { key: 'gmHideRegionControls', state: 'gmHideRegionControls', scope: 'user', type: Boolean, default: false, clean: bool, name: 'Hide Region Controls from my scene controls', hint: 'Follows you to every device.' },
  { key: 'gmHideNoteControls', state: 'gmHideNoteControls', scope: 'user', type: Boolean, default: false, clean: bool, name: 'Hide Journal Note controls from my scene controls', hint: 'Follows you to every device.' },
  { key: 'gmHidePlayersList', state: 'gmHidePlayersList', scope: 'user', type: Boolean, default: false, clean: bool, name: 'Hide the players list from me', hint: 'Follows you to every device.' },
  { key: 'gmCollapseSidebar', state: 'gmCollapseSidebar', scope: 'user', type: Boolean, default: false, clean: bool, name: 'Start my sidebar collapsed', hint: 'Applied once when you load the game.' },
  { key: 'gmAutoCollapseSeconds', state: 'gmAutoCollapseSeconds', scope: 'user', type: Number, default: 0, clean: seconds, name: 'Auto-collapse my chat and Settings after (seconds)', hint: '0 turns it off.' },
  { key: 'gmSidebarTabs', state: 'gmSidebarTabs', scope: 'user', type: String, default: '', clean: tabs, name: 'Sidebar tabs I keep', hint: 'Chat and Settings are always kept for you.' },
  { key: 'gmPullSceneNavigationLeft', state: 'gmPullSceneNavigationLeft', scope: 'user', type: Boolean, default: false, clean: bool, name: 'Pull my scene navigation to the left', hint: 'Follows you to every device.' },
  { key: 'gmDockSceneControls', state: 'gmDockSceneControls', scope: 'user', type: Boolean, default: false, clean: bool, name: 'Move my scene controls under the GM dock', hint: 'Needs the GM dock.' },
  { key: 'gmTools', state: 'gmTools', scope: 'user', type: String, default: '', clean: toolPolicy, name: 'Scene tools I see', hint: 'Deviations from showing everything.' },
  { key: 'gmDock', state: 'gmDock', scope: 'client', type: Boolean, default: true, clean: bool, name: 'Show the GM dock', hint: 'Kept on this device.' },
  { key: 'gmDockCorner', state: 'gmDockCorner', scope: 'client', type: String, default: DEFAULT_CORNER, clean: corner, choices: CORNERS, name: 'GM dock corner', hint: 'Kept on this device.' },
  { key: 'gmDockLayout', state: 'gmDockLayout', scope: 'user', type: String, default: '', clean: text, name: 'GM dock layout', hint: 'Which entries your GM dock shows, in what order. Kept for your user on every device.' },
  { key: 'migrationMarker', state: 'migrationMarker', scope: 'world', type: String, default: '', clean: text, name: 'Settings copied from General Manager', hint: 'Written once, after the copy succeeded.' }
]);
export const DEF_BY_KEY = new Map(SETTING_DEFS.map(def => [def.key, def]));
export const WORLD_PLAYER_KEYS = Object.freeze(SETTING_DEFS.filter(d => d.scope === 'world' && d.key !== 'migrationMarker').map(d => d.key));

/** Registers every setting. onChange(key, value, userId) runs on this client when one changes. */
export function registerDockSettings({ game, onChange = () => {} }) {
  for (const def of SETTING_DEFS) {
    game.settings.register(MODULE_ID, def.key, {
      name: def.name, hint: def.hint, scope: def.scope, config: false, type: def.type, default: def.default,
      ...(def.scope === 'world' ? { restricted: true } : {}),
      ...(def.choices ? { choices: def.choices } : {}),
      onChange: (value, options, userId) => onChange(def.key, value, typeof userId === 'string' ? userId : options?.userId)
    });
  }
}
export { cleanPolicy };

/**
 * The two profiles. Each profile's settings are the same set of switches; the player profile is world-scope (everyone), the GM profile is user-scope (follows
 * the GM). `state` names are what the chrome reads; the controller resolves them for the current user's profile.
 */
export const PROFILE_KEYS = Object.freeze({
  player: Object.freeze({ hideRegionControls: 'hideRegionControls', hideNoteControls: 'hideNoteControls', hidePlayersList: 'hidePlayersList', collapsePlayerSidebar: 'collapsePlayerSidebar',
    autoCollapseSeconds: 'autoCollapseSeconds', sidebarTabs: 'playerSidebarTabs', pullSceneNavigationLeft: 'pullSceneNavigationLeft', dockSceneControls: 'dockSceneControls', tools: 'playerTools',
    shown: 'playerDock', corner: 'playerDockCorner' }),
  gm: Object.freeze({ hideRegionControls: 'gmHideRegionControls', hideNoteControls: 'gmHideNoteControls', hidePlayersList: 'gmHidePlayersList', collapsePlayerSidebar: 'gmCollapseSidebar',
    autoCollapseSeconds: 'gmAutoCollapseSeconds', sidebarTabs: 'gmSidebarTabs', pullSceneNavigationLeft: 'gmPullSceneNavigationLeft', dockSceneControls: 'gmDockSceneControls', tools: 'gmTools',
    shown: 'gmDock', corner: 'gmDockCorner' })
});
/** The GM profile's hiding settings (user scope): "Reset GM view" puts every one back to its default (hide nothing). */
export const GM_VIEW_KEYS = Object.freeze(['gmHideRegionControls', 'gmHideNoteControls', 'gmHidePlayersList', 'gmCollapseSidebar', 'gmAutoCollapseSeconds', 'gmSidebarTabs', 'gmPullSceneNavigationLeft', 'gmDockSceneControls', 'gmTools']);
