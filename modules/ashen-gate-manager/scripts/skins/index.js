/**
 * The skin list, in picker order (docs/skin-contract.md). Tiles is the default. Adding a skin: one data file in this folder and one line here.
 * Retired skin ids (Standard, Parchment, High Contrast, Moss Plum) are not here on purpose: they resolve to the default (see appearance.js).
 */
import TILES from './tiles.js';
import PANE from './pane.js';
import HAIRLINE from './hairline.js';
import CHROME_98 from './chrome-98.js';
import SLAB from './slab.js';
import BROADSHEET from './broadsheet.js';
export const SKIN_DATA = Object.freeze([TILES, PANE, HAIRLINE, CHROME_98, SLAB, BROADSHEET]);
export const DEFAULT_SKIN_ID = TILES.id;
