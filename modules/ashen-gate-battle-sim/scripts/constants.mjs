/** Shared names for Ashen Gate | Battle Sim. Flags and settings live under the module id only. */
export const MODULE_ID = 'ashen-gate-battle-sim';
export const VERSION = '0.11.1';
/** Scene flag that makes a scene a sim scene: {kind, sourceSceneId?, baseline, setup?}. */
export const FLAG_SIM = 'sim';
/** Marker on everything the sim creates on a scene (Combat, chat), so reset can find it. */
export const FLAG_RUN = 'runId';
/** Passed on every roll so Utilities' Combat Rolls panel stays out of the way (with configure:false). */
export const AG_PANEL = 'battle-sim';
export const FOLDER_NAME = 'Battle Sim';
export const MAX_SIDES = 4;
export const SIDE_KEYS = Object.freeze(['a', 'b', 'c', 'd']);
export const DEFAULT_ROUND_CAP = 30;
/** Run speeds: 1x is the pace Watch always had (about 0.7 s after each action); 3x and 10x divide that wait; Instant never waits. */
export const SPEEDS = Object.freeze(['1x', '3x', '10x', 'instant']);
export const DEFAULT_SPEED = '1x';
/** Speed names from 0.8.0 (and any API caller that still passes them) map onto the new ones. */
export const normalizeSpeed = s => (SPEEDS.includes(s) ? s : s === 'watch' ? '1x' : s === 'fast' ? '3x' : DEFAULT_SPEED);
/** Run screen views: Initiative ladder, Two armies, Table map. */
export const VIEWS = Object.freeze(['ladder', 'armies', 'table']);
export const DEFAULT_VIEW = 'ladder';
