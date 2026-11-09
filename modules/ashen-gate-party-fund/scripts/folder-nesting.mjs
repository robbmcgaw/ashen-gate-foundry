/**
 * Where the Party Fund files its world document (docs/folder-convention.md): the stash character under Actor "Ashen Gate / Party".
 * The stash made before the stash moved here was filed by Ashen Gate | Utilities; this module only files one it creates itself.
 */
import {folderIdOrNull, areaPath} from './ag-folders.mjs';

export const STASH_PATH = areaPath('Party');

/** The folder id the stash character goes in (null for a non-GM, who never creates it). */
export const stashFolderId = () => folderIdOrNull('Actor', STASH_PATH);
