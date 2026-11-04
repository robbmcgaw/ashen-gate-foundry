/** Ashen Gate | Battle Sim: GM-only fight simulator on a sim scene. Entry point. */
import {MODULE_ID, VERSION} from './constants.mjs';
import {assertGM} from './guards.mjs';
import {createApi} from './api.mjs';
import {mountBattleSimLauncher} from './launcher.mjs';
import {checkWrite, checkChat} from './runner.mjs';
import {adoptDock} from './ag-dock-register.mjs';
import {DOCK_ENTRIES} from './dock-entries.mjs';
import {registerSkinSetting, createAppearanceLook} from './skin.mjs';
adoptDock(DOCK_ENTRIES); // registers this module's Ashen Gate | Dock entry; does nothing when the Dock is absent

let app = null;
async function open() {
  assertGM(game);
  const {BattleSimApp} = await import('./app.mjs');
  if (!app || app._state === -1 || !app.rendered) app = new BattleSimApp();
  await app.render({force: true});
  return app;
}

Hooks.once('init', () => {
  try { registerSkinSetting(game); } catch (err) { console.warn(`${MODULE_ID} | could not register the look setting`, err); }
});

Hooks.once('ready', () => {
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = createApi({open, appearanceLook: createAppearanceLook({game, onChange: () => (app?.rendered ? app.refreshLook() : undefined)})});
  // Write guard: while the sim is working, a change to a real actor or another scene is cancelled and the run stops.
  for (const hook of ['preUpdateActor', 'preUpdateItem', 'preCreateItem', 'preDeleteItem', 'preCreateActiveEffect', 'preUpdateActiveEffect', 'preDeleteActiveEffect', 'preUpdateActorDelta', 'preUpdateToken', 'preUpdateCombat', 'preUpdateCombatant']) {
    Hooks.on(hook, (doc, changes, options) => checkWrite(doc, hook, changes, options));
  }
  Hooks.on('preCreateChatMessage', message => checkChat(message));
  console.info(`${MODULE_ID} | ${VERSION} ready`);
});

Hooks.on('renderSceneDirectory', (appInstance, html) => {
  mountBattleSimLauncher(html ?? appInstance?.element, {isGM: game.user?.isGM === true, onOpen: () => game.modules.get(MODULE_ID).api.open()});
});
