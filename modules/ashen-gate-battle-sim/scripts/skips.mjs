/**
 * Why an action is skipped, and how to word it. Pure: plain data in, plain data out (no Foundry globals).
 *
 * Every skipped action carries a `kind`, so the running report and Results can tell a feature that is not a combat action at
 * all (a cantrip that lights a torch) from one the sim does not simulate yet or cannot value:
 *   not-combat   not a combat action (the label for utility spells and out-of-combat features)
 *   no-effect    a Utility activity with nothing linked to it, so there is nothing the sim can apply
 *   cannot-value an activity whose effect changes the sim cannot put a number on
 *   unsupported  a combat feature the sim does not simulate in this version
 *   needs-data   data that is missing or wrong on the record (fix the record)
 */
export const SKIP_KINDS = Object.freeze({
  'not-combat': 'Not a combat action',
  'no-effect': 'Nothing to apply',
  'cannot-value': 'Effect cannot be valued',
  unsupported: 'Not supported in this version',
  'needs-data': 'Needs data'
});
export const skipLabel = kind => SKIP_KINDS[kind] ?? SKIP_KINDS.unsupported;

/**
 * Features that are not combat actions, by dnd5e identifier slug (the slug of the name when the item has no identifier). This
 * is an editorial list the GM approved; it only changes the label of a skipped action, never what a creature does. The
 * structural rules below (an activation time of a minute or more) are checked as well.
 */
export const NOT_COMBAT_IDS = Object.freeze(new Set([
  'light', 'mending', 'prestidigitation', 'detect-magic', 'identify', 'alarm', 'guidance', 'mage-hand', 'minor-illusion',
  'purify-food-and-drink', 'stonecunning', 'nystuls-magic-aura', 'elementalism', 'see-invisibility', 'disguise-self'
]));
/** Spare the Dying is used in a fight, but the sim already stabilizes a dying ally with a Wisdom (Medicine) check, so the spell is not run as well. */
export const COVERED_IDS = Object.freeze(new Set(['spare-the-dying']));

export const slug = s => String(s ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const idOf = item => slug(item?.system?.identifier || item?.name);

/** Activation types that take a minute or longer: never a combat action. */
export const LONG_ACTIVATION = Object.freeze(['minute', 'hour', 'day']);

/**
 * Classifies an activity that is not an action, bonus action, reaction or legendary action, or a utility feature that is on the
 * not-combat list. Returns {kind, reason} or null when the item is not known to be non-combat.
 */
export function notCombat(item, activity) {
  const id = idOf(item);
  if (COVERED_IDS.has(id)) return {kind: 'not-combat', reason: 'Not a combat action here: the sim already stabilizes a dying ally with a Wisdom (Medicine) check, so this is not used as well.'};
  if (NOT_COMBAT_IDS.has(id)) return {kind: 'not-combat', reason: 'Not a combat action.'};
  const act = activity?.activation?.type;
  if (LONG_ACTIVATION.includes(act)) return {kind: 'not-combat', reason: `Not a combat action (it takes ${activity.activation.value ?? 1} ${act}${(activity.activation.value ?? 1) === 1 ? '' : 's'} to use).`};
  return null;
}

/** The wording for an activity that has no combat activation. */
export function activationSkip(act) {
  if (act === 'reaction') return {kind: 'unsupported', reason: 'Reactions other than opportunity attacks are not used in this version.'};
  if (act === 'lair') return {kind: 'unsupported', reason: 'Lair actions are not used in this version.'};
  return {kind: 'unsupported', reason: 'Only Action and Bonus Action features are used in this version.'};
}
