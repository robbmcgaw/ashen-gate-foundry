/**
 * The skin list, in picker order (docs/skin-contract.md). Standard is the default (again since 0.118.2; Tiles was 0.117.0 to 0.118.1).
 * Adding a skin: one data file in this folder and one line here. Retired skin ids (Parchment, High Contrast, Moss Plum) are not here on
 * purpose: they resolve to the default (see appearance.js).
 */
import STANDARD from './standard.js';
import TILES from './tiles.js';
import PANE from './pane.js';
import HAIRLINE from './hairline.js';
import CHROME_98 from './chrome-98.js';
import SLAB from './slab.js';
import BROADSHEET from './broadsheet.js';
export const SKIN_DATA = Object.freeze([STANDARD, TILES, PANE, HAIRLINE, CHROME_98, SLAB, BROADSHEET]);
export const DEFAULT_SKIN_ID = STANDARD.id;
