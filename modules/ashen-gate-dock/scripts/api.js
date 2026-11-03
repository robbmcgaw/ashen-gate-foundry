/**
 * The Dock's public API (`game.modules.get('ashen-gate-dock').api`, contract ag-dock/1) and the setup hosting hook (ag-dock-setup/1).
 * register / unregister / list / onChange work for any client. open, customize, setup.open, setup.mount and migration.* are GM only:
 * each checks `game.user.isGM` here, so a console call from a player is refused whatever the UI shows.
 */
import { CONTRACT, SETUP_CONTRACT, VERSION } from './config.js';
import { TABS } from './setup-form.js';
import { previewMigration, runMigration } from './presets/ashen-migration.js';

const gm = (game, what) => { if (!game?.user?.isGM) throw new Error(`Only GMs may ${what}`); };

export function createApi({ game, registry, status, openSetup, mountSetup, notify = () => {}, migrationDeps = {} }) {
  const setup = Object.freeze({
    contract: SETUP_CONTRACT,
    tabs: () => TABS.map(t => ({ ...t })),
    open: async (options = {}) => { gm(game, 'open the Dock settings'); return openSetup({ tab: options.tab }); },
    mount: options => { gm(game, 'show the Dock settings'); return mountSetup(options); }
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
    open: async (options = {}) => { gm(game, 'open the Dock settings'); return openSetup({ tab: options.tab }); },
    customize: async () => { gm(game, 'customize the GM dock'); return openSetup({ tab: 'gm' }); },
    setup,
    migration
  });
}
