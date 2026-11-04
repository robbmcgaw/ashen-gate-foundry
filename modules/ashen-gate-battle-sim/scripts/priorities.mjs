/**
 * The AI priorities as they appear in Setup → Rules: one collapsible group per priority number, each holding its switches.
 * Pure data and two helpers; the switches themselves are the rules keys in plan.mjs (all on by default).
 */
export const AI_GROUPS = Object.freeze([
  {n: 1, key: 'survive', title: 'Survive', items: [
    {rule: 'aiSelfHealFlee', label: 'Heal itself before fleeing', hint: 'A creature at or below its flee threshold uses a heal on itself first, then flees only if still low.'},
    {rule: 'aiUseReactions', label: 'Use a defensive reaction when it matters', hint: 'A reaction that adds Armor Class (Shield), halves or reduces the damage (Absorb Elements, Parry) is used once a round when it turns a hit into a miss, or saves at least a quarter of the creature\'s current hit points or keeps it from dropping to 0.'}]},
  {n: 2, key: 'rescue', title: 'Rescue', items: [
    {rule: 'aiRescueSafe', label: 'Do not rescue into a certain re-down', hint: 'Skips an action heal on a downed ally when the enemies in reach are expected to deal at least twice the HP it would restore this round. A bonus-action heal is always allowed.'},
    {rule: 'rescueHorizon', label: 'Rescue look-ahead (rounds)', number: {min: 0, max: 6, step: 1}, hint: "Reviving a downed ally is worth what the heal restores plus the ally's own damage per round times this."}]},
  {n: 3, key: 'heal', title: 'Heal', items: [
    {rule: 'aiHealerSafe', label: 'Healers stay out of melee when a ranged heal is enough', hint: 'A healer does not end its move next to an enemy if it can heal from range.'}]},
  {n: 4, key: 'stabilize', title: 'Stabilize', items: [
    {rule: 'aiStabilize', label: 'Stabilize a dying ally when no heal is available', hint: 'Uses the action for a Wisdom (Medicine) check against DC 10, the core Stabilize rule.'}]},
  {n: 5, key: 'attack', title: 'Attack', items: [
    {rule: 'aiFinishLow', label: 'Finish a low enemy first, no overkill', hint: 'Picks the enemy it can probably drop, and sends extra attacks of a Multiattack elsewhere once it is down.'},
    {rule: 'aiSkipDying', label: 'Do not spend a Multiattack on dying targets', hint: 'Remaining attacks go to standing enemies; a downed enemy gets at most one attack.'},
    {rule: 'aiUseEffects', label: 'Use helpful effects (buffs, enchantments)', hint: 'A Utility or Enchant feature whose effects add attack or damage bonuses, advantage on attacks or Armor Class is used on itself or an ally when its value, worked out from the effect data over up to three rounds, is at least the best attack in the same slot (a bonus action only needs a small value). Effects the sim cannot read are never guessed.'},
    {rule: 'aiValueSneak', label: 'Count Sneak Attack when choosing', hint: 'An attack that would qualify for Sneak Attack (finesse or ranged weapon, with advantage or an ally next to the target) is worth the extra damage times its chance to hit.'},
    {rule: 'aiUseExtraAction', label: 'Use an extra action (Action Surge)', hint: 'After an attack action, spends the feature for one more action when that action has something worth doing.'},
    {rule: 'aiUseBonusMove', label: 'Use Dash and Disengage as bonus actions (Cunning Action)', hint: 'A creature that must Dash to reach its target uses the bonus action for it and keeps its action; one that would provoke opportunity attacks by leaving reach Disengages with the bonus action instead.'},
    {rule: 'aiBreakConcentration', label: 'Go for a concentrating enemy', hint: 'A concentrating enemy is worth a modest extra (its chance to fail the Constitution save times half the damage), so it is chosen over the usual target when that makes it the better one.'},
    {rule: 'aiValueEffects', label: 'Count conditions an attack applies when choosing', hint: 'A knockdown, grapple or blinding effect adds a modest amount to an option, chance-weighted and capped at half its damage. Never counted for a target that is immune or already has it.'}]}
]);

/** The key a group's open or closed state is remembered under (the shared kit's fold key). */
export const groupFoldKey = g => `bsim-priority-${g.n}`;
/** True when any switch in the group is not on its default. defaults: the DEFAULT_RULES object. */
export const groupDiffers = (g, rules, defaults) => g.items.some(i => (rules?.[i.rule] ?? defaults[i.rule]) !== defaults[i.rule]);
/** The group a rule belongs to, or null. */
export const groupOfRule = rule => AI_GROUPS.find(g => g.items.some(i => i.rule === rule)) ?? null;
