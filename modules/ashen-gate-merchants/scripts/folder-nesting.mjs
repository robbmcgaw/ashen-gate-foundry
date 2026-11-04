/**
 * Where Merchants files its world documents (docs/folder-convention.md): the shop journals under Journal "Ashen Gate /
 * Shops". Found by Merchants' own flags, never by name. The Party Stash character stays Ashen Gate | Utilities' to file.
 */
import {ID} from './core.mjs';
import {folderIdOrNull, nestDocuments, isMigrationGM, areaPath} from './ag-folders.mjs';

export const SHOPS_PATH = areaPath('Shops');
export const SETTING = 'folderNesting', DONE = '1';
const SHOP_STORES = new Set(['shops-gm', 'shops-player']);

/** The folder id new shop journals go in (null for a non-GM, who never creates them). */
export const shopsFolderId = () => folderIdOrNull('JournalEntry', SHOPS_PATH);

export const planJournal = doc => SHOP_STORES.has(doc?.flags?.[ID]?.store) ? SHOPS_PATH : null;

/** GM, once per world: files Merchants' own loose documents into the folder above. Re-runnable; leaves anything the GM moved. */
export async function migrateFolders({game = globalThis.game, JournalEntry = globalThis.JournalEntry} = {}) {
  if (!isMigrationGM({game})) return null;
  if (game.settings.get(ID, SETTING) === DONE) return null;
  const env = {game};
  const journals = await nestDocuments({type: 'JournalEntry', docs: game.journal, plan: planJournal, update: rows => JournalEntry.updateDocuments(rows), env});
  await game.settings.set(ID, SETTING, DONE);
  return {journals};
}
