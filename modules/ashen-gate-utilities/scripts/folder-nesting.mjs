/**
 * Where Utilities files its world documents (docs/folder-convention.md): the Party Stash character under Actor "Ashen Gate / Party".
 * Found by Utilities' own flag, never by name. (The shop journals are Ashen Gate | Merchants' to file since 0.49.0.)
 */
import {ID} from './core.mjs';
import {folderIdOrNull, nestDocuments, isMigrationGM, areaPath} from './ag-folders.mjs';

export const STASH_PATH = areaPath('Party');
export const SETTING = 'folderNesting', DONE = '1';

/** The folder id the Party Stash goes in (null for a non-GM, who never creates it). */
export const stashFolderId = () => folderIdOrNull('Actor', STASH_PATH);

export const planActor = doc => doc?.flags?.[ID]?.partyStash === true ? STASH_PATH : null;

/** GM, once per world: files Utilities' own loose Party Stash into the folder above. Re-runnable; leaves anything the GM moved. */
export async function migrateFolders({game = globalThis.game, Actor = globalThis.Actor} = {}) {
  if (!isMigrationGM({game})) return null;
  if (game.settings.get(ID, SETTING) === DONE) return null;
  const env = {game};
  const actors = await nestDocuments({type: 'Actor', docs: game.actors, plan: planActor, update: rows => Actor.updateDocuments(rows), env});
  await game.settings.set(ID, SETTING, DONE);
  return {actors};
}
