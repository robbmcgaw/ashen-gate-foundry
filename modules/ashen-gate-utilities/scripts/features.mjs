/**
 * Ashen Gate | Utilities: the Features registry (0.46.0). Utilities is a bundle of small optional functions; GM Setup > Features
 * switches each one on or off.
 *
 * Rule for what is a feature here: small, holds no data of its own that other modules own, works alone, and can be switched off
 * cleanly. Larger functions become their own modules later.
 *
 * Saved shape: ONE world setting `features` = { <featureId>: boolean }. A MISSING key means the feature's default, so nothing
 * needs migrating and the setting is safe to re-read at any time. Unknown keys are ignored (and dropped when the GM saves).
 * Every feature that existed before 0.46.0 defaults to ON, so nothing disappears on update. A feature added later gets
 * `default: false` unless Robb says otherwise (see FEATURE_NEW_DEFAULT).
 *
 * Switching a feature OFF means that after the next reload its tab, launcher entry, Dock entry registration, hooks, socket
 * handlers and `module.api` group are never installed. Saved data (Actor flags, journal pages, settings) is never read for
 * deletion or touched. A partner that feature-detects the api group sees it absent, exactly as if the module were not installed.
 *
 * This file depends on no other module and imports nothing: the registry works on any `hooks`/`api` object it is handed.
 */
export const FEATURES_CONTRACT = 'ag-utilities-features/1';
export const FEATURES_SETTING = 'features';
/** The default for a feature added after 0.46.0 (existing ones say `default: true` themselves). */
export const FEATURE_NEW_DEFAULT = false;

/**
 * The features, in the order GM Setup lists them. `reload` is true when switching it changes hooks, the api or the Dock, so the
 * change applies after a reload. `apiGroups` names the `module.api` keys the feature owns (what a partner sees disappear).
 */
export const FEATURE_DEFS = Object.freeze([
  {id: 'groupRolls', label: 'Group rolls', description: 'The Rolls tab: Group Checks and Roll Requests, and the Roll Now prompt for players.', default: true, reload: true, apiGroups: ['rolls']},
  {id: 'rollTables', label: 'Roll tables', description: 'The GM-only Roll Tables tab: draw a native RollTable and send the result to chat.', default: true, reload: true, apiGroups: []},
  {id: 'conditions', label: 'Conditions', description: 'The party Conditions tab and overlay, condition icons, removal locks and controllers, and the Dock entry.', default: true, reload: true, apiGroups: ['conditions']},
  {id: 'stashFund', label: 'Party stash and fund', description: 'The Party Inventory tab: the shared stash, the Party Fund purse, coin exchange and Award Gold.', default: true, reload: true, apiGroups: ['stash', 'purse', 'currency', 'embed', 'gold']},
  {id: 'shops', label: 'Shops', description: 'The Shops tab: shops, services and merchant lists, buying and selling, and shop import.', default: true, reload: true, apiGroups: ['shops']},
  {id: 'itemTips', label: 'Item tooltips', description: 'Hover tooltips and click-to-open for items shown in the stash and shop windows.', default: true, reload: true, apiGroups: []}
].map(def => Object.freeze({...def, apiGroups: Object.freeze([...def.apiGroups])})));

const DEF_BY_ID = new Map(FEATURE_DEFS.map(def => [def.id, def]));
export const FEATURE_IDS = Object.freeze(FEATURE_DEFS.map(def => def.id));
export const isFeatureId = id => typeof id === 'string' && DEF_BY_ID.has(id);
export const featureDef = id => DEF_BY_ID.get(id) ?? null;

/** The saved map reduced to known ids with real booleans (anything else is a missing key). Never throws, never mutates. */
export function cleanFeatureMap(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const id of FEATURE_IDS) if (typeof raw[id] === 'boolean') out[id] = raw[id];
  return out;
}

/** Is `id` on? A missing (or non-boolean) key is the feature's default; an unknown id is off. */
export function featureEnabled(raw, id) {
  const def = DEF_BY_ID.get(id);
  if (!def) return false;
  const saved = cleanFeatureMap(raw);
  return id in saved ? saved[id] : def.default === true;
}

/** Every feature with its effective state: [{id, label, description, default, enabled, saved, reload, apiGroups}]. */
export const featureStates = raw => {
  const saved = cleanFeatureMap(raw);
  return FEATURE_DEFS.map(def => ({id: def.id, label: def.label, description: def.description, default: def.default, enabled: def.id in saved ? saved[def.id] : def.default === true,
    saved: def.id in saved, reload: def.reload, apiGroups: [...def.apiGroups]}));
};

/**
 * The map to save after changing `patch` ({id: boolean}). Unknown ids are ignored; a known id with a non-boolean throws.
 * A value equal to the feature's default is still saved (the GM chose it), so a later change of default cannot flip it.
 */
export function applyFeaturePatch(raw, patch) {
  const next = cleanFeatureMap(raw);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw TypeError('An object of feature switches is required.');
  for (const [id, value] of Object.entries(patch)) {
    if (!DEF_BY_ID.has(id)) continue;
    if (typeof value !== 'boolean') throw TypeError(`Feature ${id} needs true or false.`);
    next[id] = value;
  }
  return next;
}

/**
 * The registry. `getRaw()` returns the saved map (read fresh each time, so it never caches a stale value; a throwing reader reads
 * as "nothing saved", i.e. defaults). `hooks` is Foundry's Hooks, `getApi()` the module's api object (or null before ready).
 *
 * `bind(id, {install, uninstall})` attaches the code; `install(id)` runs it only if the feature is on, giving it a context whose
 * `hook`, `api` and `socket` calls are tracked so `uninstall(id)` can undo exactly what was installed. Hooks are registered
 * with Hooks.on only inside install, so an OFF feature registers none.
 */
export function createFeatureRegistry({getRaw = () => ({}), hooks = globalThis.Hooks, getApi = () => null, socketTables = {}} = {}) {
  const bound = new Map();
  const installed = new Map();
  const sockets = new Map(); // `${table}:${type}` -> {count, fn} so a handler two features share stays until both are gone
  const read = () => { try { return getRaw(); } catch { return {}; } };
  const isEnabled = id => featureEnabled(read(), id);

  function makeContext(id, record) {
    return {
      id,
      /** Hooks.on(event, fn), remembered for uninstall. */
      hook(event, fn) {
        const handle = hooks.on(event, fn);
        record.hooks.push({event, fn, handle});
        return handle;
      },
      /** module.api[name] = value, remembered for uninstall. */
      api(name, value) {
        const api = getApi();
        if (!api || typeof api !== 'object') return false;
        api[name] = value;
        record.api.push(name);
        return true;
      },
      /** Adds a socket handler to socketTables[table][type]; shared handlers are counted. */
      socket(table, type, fn) {
        const target = socketTables[table];
        if (!target) return false;
        const key = `${table}:${type}`;
        const entry = sockets.get(key);
        if (entry) { entry.count++; } else { sockets.set(key, {count: 1, fn}); target[type] = fn; }
        record.sockets.push({table, type});
        return true;
      }
    };
  }

  return {
    ids: () => [...FEATURE_IDS],
    isEnabled,
    isInstalled: id => installed.has(id),
    installedIds: () => [...installed.keys()],
    bind(id, code) {
      if (!DEF_BY_ID.has(id)) throw Error(`Unknown feature ${id}.`);
      bound.set(id, code ?? {});
      return this;
    },
    /** Installs one feature when it is on and not yet installed. Returns true when it installed now. Never throws. */
    install(id) {
      if (!DEF_BY_ID.has(id) || installed.has(id) || !isEnabled(id)) return false;
      const code = bound.get(id);
      const record = {hooks: [], api: [], sockets: []};
      try { code?.install?.(makeContext(id, record)); } catch (error) { console.error(`[ashen-gate-utilities] Feature ${id} could not start`, error); }
      installed.set(id, record);
      return true;
    },
    /** Installs every enabled feature, in registry order. Returns the ids installed. */
    installAll() { return FEATURE_IDS.filter(id => this.install(id)); },
    /** Removes exactly what install added: hooks, api groups, socket handlers. Saved data is never touched. */
    uninstall(id) {
      const record = installed.get(id);
      if (!record) return false;
      for (const {event, fn, handle} of record.hooks) { try { hooks.off(event, handle ?? fn); } catch { /* already gone */ } }
      const api = getApi();
      if (api && typeof api === 'object') for (const name of record.api) delete api[name];
      for (const {table, type} of record.sockets) {
        const key = `${table}:${type}`, entry = sockets.get(key);
        if (!entry) continue;
        entry.count--;
        if (entry.count <= 0) { sockets.delete(key); delete socketTables[table]?.[type]; }
      }
      try { bound.get(id)?.uninstall?.(); } catch (error) { console.warn(`[ashen-gate-utilities] Feature ${id} could not stop cleanly`, error); }
      installed.delete(id);
      return true;
    }
  };
}
