/**
 * The Dock's settings reader and writer. `getState()` / `subscribe()` have the shape the dock and chrome files read, so they run unchanged.
 *
 * Read order for each key (rules 2 and 3 of the migration design):
 *   1. a value just announced by Foundry's onChange (this client may not be able to read it back yet)
 *   2. what the Dock has STORED. A malformed stored value reads as the default and is never repaired here; the Dock's own value is final
 *   3. read-through: until the copy has run (marker), what General Manager stored under the same key, when valid (`source`, see presets/)
 *   4. the default
 * Nothing in the other module's namespace is ever written.
 */
import { MODULE_ID } from './config.js';
import { SETTING_DEFS, DEF_BY_KEY, PROFILE_KEYS } from './settings.js';
import { cleanToolPolicy } from './tool-policy.js';
import { cleanPolicy, parseStoredPolicy } from './sidebar-policy.js';
import { readRaw } from './rawstore.js';

export const CLIENT_MARKER_KEY = `${MODULE_ID}.clientCopied`;
/** localStorage flag: this browser ignores every GM-profile hiding (a way back if a GM hid something they need). */
export const SAFE_MODE_KEY = `${MODULE_ID}.safe`;

export function createDockState({ game, source = null, storage = (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })() } = {}) {
  const listeners = new Set();
  const observed = new Map();
  let closed = false;
  const me = () => game?.user?.id ?? null;
  const emit = () => {
    if (closed) return;
    const state = getState();
    for (const fn of [...listeners]) { try { fn(state); } catch (error) { console.warn(`[${MODULE_ID}] A settings subscriber failed`, error); } }
  };

  /** Has the one-time copy finished? World marker for world and user keys, a per-device marker for client keys. */
  function copied(scope) {
    if (scope === 'client') { try { return storage?.getItem?.(CLIENT_MARKER_KEY) !== null && storage?.getItem?.(CLIENT_MARKER_KEY) !== undefined; } catch { return false; } }
    const raw = readRaw({ game, scope: 'world', namespace: MODULE_ID, key: 'migrationMarker' });
    if (raw.found === true) return !raw.invalid && typeof raw.value === 'string' && raw.value !== '';
    if (raw.found === null) { try { return String(game.settings.get(MODULE_ID, 'migrationMarker') ?? '') !== ''; } catch { return false; } }
    return false;
  }

  /** The Dock's own stored value: {state:'valid'|'invalid'|'absent', value}. Unknown storage falls back to game.settings.get versus the default. */
  function ownValue(def) {
    const raw = readRaw({ game, scope: def.scope, namespace: MODULE_ID, key: def.key, storage });
    if (raw.found === true) {
      if (raw.invalid) return { state: 'invalid' };
      const c = def.clean(raw.value);
      if (!c.ok) return { state: 'invalid' };
      return c.unset ? { state: 'absent' } : { state: 'valid', value: c.value };
    }
    if (raw.found === false) return { state: 'absent' };
    try {
      const got = game.settings.get(MODULE_ID, def.key);
      const c = def.clean(got);
      if (!c.ok) return { state: 'invalid' };
      if (c.unset || got === def.default) return { state: 'absent' };
      return { state: 'valid', value: c.value };
    } catch { return { state: 'absent' }; }
  }

  /** The other module's value for this key, through the preset's `source`, when valid. Undefined otherwise. */
  function sourceValue(def) {
    if (!source) return undefined;
    try { return source.read(def, { game, storage, userId: me() }); } catch { return undefined; }
  }

  function read(key) {
    const def = DEF_BY_KEY.get(key);
    if (!def) return undefined;
    if (observed.has(key)) { const c = def.clean(observed.get(key)); if (c.ok && !c.unset) return c.value; }
    const own = ownValue(def);
    if (own.state === 'valid') return own.value;
    if (own.state === 'invalid') return def.default;
    if (!copied(def.scope)) {
      const through = sourceValue(def);
      if (through !== undefined) return through;
    }
    // A switch that was split out of an older one starts from it while it is unset (the old key is only read, never written or removed).
    if (def.fallbackKey) return read(def.fallbackKey);
    return def.default;
  }

  /** Safe mode (localStorage on this browser): the GM profile hides nothing here. */
  function safeMode() { try { return storage?.getItem?.(SAFE_MODE_KEY) === '1'; } catch { return false; } }

  /** The sidebar tab policy of a profile's stored text. */
  const policyOf = key => parseStoredPolicy(read(key)) ?? cleanPolicy({});

  /**
   * The state the chrome reads, for the CURRENT user's profile: a player gets the world (player profile) values, a GM gets the user-scope (GM profile)
   * values, which hide nothing by default and are ignored entirely in safe mode. Same field names for both, so the chrome code does not care.
   */
  function getState() {
    const isGM = Boolean(game?.user?.isGM);
    const gmSafe = isGM && safeMode();
    const k = PROFILE_KEYS[isGM ? 'gm' : 'player'];
    const val = name => (gmSafe ? DEF_BY_KEY.get(k[name]).default : read(k[name]));
    const tabsText = gmSafe ? '' : read(k.sidebarTabs);
    const tools = cleanToolPolicy(gmSafe ? '' : read(k.tools)) ?? cleanToolPolicy('');
    return {
      hideRegionControls: val('hideRegionControls') === true, hideNoteControls: val('hideNoteControls') === true,
      hideSceneTools: val('hideRegionControls') === true && val('hideNoteControls') === true,
      hidePlayersList: val('hidePlayersList') === true, collapsePlayerSidebar: val('collapsePlayerSidebar') === true,
      autoCollapseSeconds: val('autoCollapseSeconds'), pullSceneNavigationLeft: val('pullSceneNavigationLeft') === true, dockSceneControls: val('dockSceneControls') === true,
      playerSidebarTabs: parseStoredPolicy(tabsText) ?? cleanPolicy({}), playerSidebarTabsSaved: parseStoredPolicy(tabsText) !== null,
      toolPolicy: tools, safeMode: gmSafe, profile: isGM ? 'gm' : 'player',
      playerDock: read('playerDock'), playerDockCorner: read('playerDockCorner'), hideLaunchersWithDock: read('hideLaunchersWithDock'),
      gmDock: read('gmDock'), gmDockCorner: read('gmDockCorner')
    };
  }

  function noteChange(key, value, userId) {
    const def = DEF_BY_KEY.get(key);
    if (!def) return;
    if (def.scope === 'user' && userId && me() && userId !== me()) return;
    const c = def.clean(value);
    if (c.ok) observed.set(key, value); else observed.delete(key);
    emit();
  }

  /** Writes one key. GM only (rejected here, not just hidden). Returns the value written. */
  async function write(key, value) {
    const def = DEF_BY_KEY.get(key);
    if (!def) throw new TypeError(`Unknown Dock setting ${key}`);
    if (!game?.user?.isGM) throw new Error('Only GMs may change the Dock settings');
    const c = def.clean(value);
    if (!c.ok) throw new TypeError(`${def.name} was given a value it cannot hold`);
    await game.settings.set(MODULE_ID, key, c.value);
    observed.set(key, c.value);
    emit();
    return c.value;
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') throw new TypeError('Settings subscriber must be callable');
    if (closed) throw new Error('Dock settings disposed');
    listeners.add(fn);
    return () => listeners.delete(fn);
  }
  const dispose = () => { closed = true; listeners.clear(); };
  return Object.freeze({ getState, read, write, noteChange, subscribe, refresh: emit, dispose, copied, ownValue, safeMode, policyOf });
}
