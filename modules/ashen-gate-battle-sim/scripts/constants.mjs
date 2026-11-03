/** Shared names for Ashen Gate | Battle Sim. Flags and settings live under the module id only. */
export const MODULE_ID = 'ashen-gate-battle-sim';
export const VERSION = '0.1.0';
/** Scene flag that makes a scene a sim scene: {kind, sourceSceneId?, baseline, setup?}. */
export const FLAG_SIM = 'sim';
/** Marker on everything the sim creates on a scene (Combat, chat), so reset can find it. */
export const FLAG_RUN = 'runId';
/** Passed on every roll so Utilities' Attack and Damage panel stays out of the way (with configure:false). */
export const AG_PANEL = 'battle-sim';
export const FOLDER_NAME = 'Battle Sim';
export const MAX_SIDES = 4;
export const SIDE_KEYS = Object.freeze(['a', 'b', 'c', 'd']);
export const DEFAULT_ROUND_CAP = 30;
export const SPEEDS = Object.freeze(['watch', 'fast', 'instant']);
