/** Shared names for Ashen Gate | Downtime. Settings and flags live under the module id only. */
export const MODULE_ID = 'ashen-gate-downtime';
export const VERSION = '0.3.2';
/** Public API contract other modules compare (never the module version). */
export const CONTRACT = 'ag-downtime/1';
/** The module's own import format (activity records); Manager does not import it. */
export const SOURCE_SCHEMA = 'ag-downtime-source/0.1';
export const SOCKET = `module.${MODULE_ID}`;

export const SETTING_STATE = 'state';
export const SETTING_LIBRARY = 'library';
export const SETTING_CONFIG = 'config';

export const PERIOD_TYPES = Object.freeze(['short', 'long', 'extended']);
/** Types whose length is a GM Setup count. Extended has none: the GM types a whole number each time a period is set up. */
export const INTERVAL_TYPES = Object.freeze(['short', 'long']);
export const TYPE_LABELS = Object.freeze({short: 'Short', long: 'Long', extended: 'Extended'});
export const PAY_SOURCES = Object.freeze(['character', 'party_stash', 'gm']);
export const PAY_LABELS = Object.freeze({character: 'The character pays', party_stash: 'The party stash pays', gm: 'The GM decides who pays'});
export const KINDS = Object.freeze(['crafting', 'research', 'scribing', 'working', 'custom']);
export const KIND_LABELS = Object.freeze({crafting: 'Crafting', research: 'Research', scribing: 'Scribing', working: 'Working', custom: 'Other'});
export const VISIBILITIES = Object.freeze(['players', 'gm']);
export const SURFACES = Object.freeze(['frosted', 'fade']);
/** Icons a camp place can carry (config.camp.places[id].icon). A fixed set: the Camp view draws each one itself. */
export const CAMP_ICONS = Object.freeze(['anvil', 'book', 'scroll', 'hammer', 'star']);
/** Icon a place gets when the GM has not chosen one, by activity kind. */
export const KIND_ICONS = Object.freeze({crafting: 'anvil', research: 'book', scribing: 'scroll', working: 'hammer', custom: 'star'});

/** Request states. A resolved request keeps its result text hidden from players until the GM releases it. */
export const REQUEST_STATUSES = Object.freeze(['pending', 'approved', 'rejected', 'resolved', 'cancelled']);
/** Statuses that hold slots (a rejected or cancelled request frees them). */
export const LIVE_STATUSES = Object.freeze(['pending', 'approved', 'resolved']);
export const PERIOD_STATUSES = Object.freeze(['setup', 'presented', 'closed']);

/** Technical bounds, not balance. */
export const LIMITS = Object.freeze({maxSlots: 400, maxText: 2000, maxName: 80, maxDetails: 500, maxSpellLevel: 9, maxActivities: 100, maxPlaceLabel: 40, maxOutcomeItems: 20, maxItemQuantity: 999, maxGold: 1000000});

/**
 * Extension points for later features. Nothing implements them in 0.1.0; the names are reserved so a later release can
 * register without changing the state shape. `extendedGathering`: gathering nodes offered during an Extended period.
 */
export const EXTENSIONS = Object.freeze(['extendedGathering']);
