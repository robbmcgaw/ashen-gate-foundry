/**
 * The Dock's public API (`game.modules.get('ashen-gate-dock').api`, contract ag-dock/1) and the setup hosting hook (ag-dock-setup/1).
 * register / unregister / list / onChange / status / resetPosition work for any client. open, customize, resetGmView, setup.* and migration.* are GM only:
 * each checks `game.user.isGM` here, so a console call from a player is refused whatever the UI shows.
 */
import { CONTRACT, SETUP_CONTRACT, VERSION } from './config.js';
import { TABS } from './setup-form.js';
import { previewMigration, runMigration } from './presets/ashen-migration.js';
import { GM_VIEW_KEYS, DEF_BY_KEY } from './settings.js';

const gm = (game, what) => { if (!game?.user?.isGM) throw new Error(`Only GMs may ${what}`); };

export function createApi({ game, registry, state, status, openSetup, mountSetup, resetPosition = () => false, notify = () => {}, migrationDeps = {} }) {
  let host = null;
  /** Opens the settings where they live: a host that registered (General Manager's Modules area) or the Dock's own window. */
  async function open(options = {}) {
    gm(game, 'open the Dock settings');
    const tab = options.tab === 'gm' ? 'gm' : 'player';
    if (host && status().state === 'running') {
      try { const got = await host.open({ tab }); if (got !== false) return got ?? host; } catch (error) { console.warn('[ashen-gate-dock] The settings host did not open; using the Dock window', error); }
    }
    return openSetup({ tab: options.tab });
  }
  const setup = Object.freeze({
    contract: SETUP_CONTRACT,
    tabs: () => TABS.map(t => ({ ...t })),
    open: options => open(options),
    mount: options => { gm(game, 'show the Dock settings'); return mountSetup(options); },
    /** A host (General Manager's Modules area) says where the form lives; the Dock's own window then defers to it. Returns an unregister function. */
    registerHost: next => {
      gm(game, 'host the Dock settings');
      if (!next || typeof next.open !== 'function') throw new TypeError('A settings host needs an open({tab}) function.');
      host = next;
      return () => { if (host === next) host = null; };
    },
    get hosted() { return host !== null; }
  });
  const migration = Object.freeze({
    preview: () => { gm(game, 'preview the Dock settings copy'); return previewMigration({ game, ...migrationDeps }); },
    run: async ({ replace = false } = {}) => { gm(game, 'copy the Dock settings'); return runMigration({ game, replace, notify, ...migrationDeps }); }
  });
  return Object.freeze({
    contract: CONTRACT,
    version: VERSION,
    register: entry => registry.register(entry),
    unregister: id => registry.unregister(id),
    list: options => registry.list(options),
    onChange: fn => registry.onChange(fn),
    status: () => ({ ...status() }),
    open,
    customize: async () => { gm(game, 'customize the GM dock'); return open({ tab: 'gm' }); },
    /** Puts the GM profile back to "hide nothing" (every GM-profile hiding setting to its default). GM only. Returns the keys it reset. */
    resetGmView: async () => {
      gm(game, 'reset the GM view');
      const done = [];
      for (const key of GM_VIEW_KEYS) { await state.write(key, DEF_BY_KEY.get(key).default); done.push(key); }
      return done;
    },
    /** Puts the current user's dock back at its corner preset on this device (the choice lives in this browser only). Any client. */
    resetPosition: () => resetPosition(),
    setup,
    migration
  });
}
