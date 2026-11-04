/* ---- 0.41.1 Combat Rolls panel: every source of advantage or disadvantage the panel adds, in ONE data file. ----
   Nothing here runs; roll-grants-core.mjs reads these tables. To add a source, add a row (ids are permanent, never reused).
   Matching is by lower-cased, punctuation-free effect name (exact, or the name followed by more words, so "Guiding Bolt (marked)" matches
   "guiding bolt"), by `identifier`, and by status id. A content-pack effect can also declare itself with the generic flag
   `flags.ashen-gate-combat-rolls.grantsAttack`, or the older `flags.ashen-gate-utilities.grantsAttack`, which is still read (see README); that is the data way to add a source without touching this file.

   Row fields
     id        stable id of the source
     label     what the player reads ("Guiding Bolt")
     mode      'advantage' | 'disadvantage'  (a row with `byRange: true` decides by distance instead, see PRONE)
     scope     'all' | 'melee' | 'ranged'    which attack rolls it touches
     consume   true: the effect ends with the first attack roll made against its holder (target effects only)
     names / identifiers / statuses   what identifies it on the actor */

/** Effects (not conditions) on the TARGET that grant a roll mode to attackers. dnd5e 6.0.6 reads nothing of this from a target. */
export const TARGET_EFFECT_GRANTS = Object.freeze([
  // SRD 2024 Guiding Bolt: effect "Guiding Bolt", status `marked`, no changes. It is NOT matched by the `marked` status: other effects use it too.
  {id: 'guidingBolt', label: 'Guiding Bolt', mode: 'advantage', scope: 'all', consume: true, names: ['guiding bolt'], identifiers: ['guiding-bolt'], statuses: []},
  // SRD 2024 Faerie Fire's effect is named "Outlined" (the 2014 one "Faerie Fire"). The attacker must be able to see the target.
  {id: 'faerieFire', label: 'Faerie Fire', mode: 'advantage', scope: 'all', consume: false, names: ['faerie fire', 'outlined'], identifiers: ['faerie-fire'], statuses: [], note: 'if you can see it'}
]);

/** 2024 conditions on the TARGET. Status ids are dnd5e's; an effect with the same name counts too. */
export const TARGET_CONDITION_GRANTS = Object.freeze([
  {id: 'target.blinded', label: 'Blinded', mode: 'advantage', scope: 'all', statuses: ['blinded']},
  {id: 'target.paralyzed', label: 'Paralyzed', mode: 'advantage', scope: 'all', statuses: ['paralyzed']},
  // 2024 Petrified: attack rolls against the creature have Advantage.
  {id: 'target.petrified', label: 'Petrified', mode: 'advantage', scope: 'all', statuses: ['petrified']},
  {id: 'target.stunned', label: 'Stunned', mode: 'advantage', scope: 'all', statuses: ['stunned']},
  {id: 'target.unconscious', label: 'Unconscious', mode: 'advantage', scope: 'all', statuses: ['unconscious']},
  {id: 'target.restrained', label: 'Restrained', mode: 'advantage', scope: 'all', statuses: ['restrained']},
  // 2024 Prone: advantage when the attacker is within 5 feet, otherwise disadvantage. Distance when it is known, else melee / ranged.
  {id: 'target.prone', label: 'Prone', byRange: true, statuses: ['prone']},
  {id: 'target.invisible', label: 'Invisible', mode: 'disadvantage', scope: 'all', statuses: ['invisible'], note: 'unless you can see invisible'}
]);

/** 2024 conditions on the ATTACKER that change its own attack rolls and that dnd5e 6.0.6 does not apply (conditionEffects.attackDisadvantage is defined but never read). */
export const ATTACKER_CONDITION_GRANTS = Object.freeze([
  {id: 'self.poisoned', label: 'Poisoned', mode: 'disadvantage', scope: 'all', statuses: ['poisoned']},
  {id: 'self.blinded', label: 'Blinded', mode: 'disadvantage', scope: 'all', statuses: ['blinded']},
  {id: 'self.restrained', label: 'Restrained', mode: 'disadvantage', scope: 'all', statuses: ['restrained']},
  {id: 'self.prone', label: 'Prone', mode: 'disadvantage', scope: 'all', statuses: ['prone']},
  {id: 'self.invisible', label: 'Invisible', mode: 'advantage', scope: 'all', statuses: ['invisible']}
]);

/** Situations read from the table top (distance, neighbours). Each is applied only when the fact is known; dnd5e 6.0.6 applies none of them. */
export const SITUATION_GRANTS = Object.freeze([
  {id: 'situation.longRange', label: 'Long range', mode: 'disadvantage', scope: 'ranged'},
  {id: 'situation.hostileNear', label: 'A hostile creature within 5 feet', mode: 'disadvantage', scope: 'ranged'}
]);

/** Statuses the panel now applies itself, so their generic "Rule reminder" rows are dropped while automatic detection is on. Frightened stays a reminder: its line of sight is not known. */
export const APPLIED_STATUSES = Object.freeze({
  attacker: [...new Set(ATTACKER_CONDITION_GRANTS.flatMap(r => r.statuses))],
  target: [...new Set(TARGET_CONDITION_GRANTS.flatMap(r => r.statuses))]
});

export const GRANT_FLAG = 'grantsAttack';
export const GRANT_MODES = Object.freeze(['advantage', 'disadvantage']);
export const GRANT_SCOPES = Object.freeze(['all', 'melee', 'ranged']);
