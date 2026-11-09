/** Help text for the Help button of the Combat Rolls options window. A GM also sees the GM sections; a player sees only their own steps. */
const sec = (title, items) => `<h3>${title}</h3><ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`;

export const helpHtml = ({gm = false} = {}) => `<div class="agcr-help">`
  + sec('Cast or use', [
    'The first step appears only when there is something to choose: the spell slot level (with the slots you have left), what changes at that level, concentration (it says when casting ends your current concentration), costs and a template.',
    'Press <em>Cast spell</em>. dnd5e takes the costs once. The window steps aside while you place a template.',
    'The same window then goes on to the attack, damage or healing. A save spell offers <em>Roll damage</em>. The cast and the roll after it are one History entry.',
    'Nothing to choose: no step. A utility or template-only spell (Silence, Detect Magic, Mage Hand) never opens the panel; dnd5e handles it as usual.',
    'Turn the step off with <em>Start with the Cast step</em> in the options.'])
  + sec('Attack', [
    'Use a weapon or attack spell. One window handles the attack and then the damage, in place of dnd5e\'s roll windows.',
    'The top shows the item, who is using it and the tiles <em>To hit</em>, <em>Target AC</em>, <em>Hit chance</em> and <em>Expected damage</em>.',
    'Below: the <em>Action</em> dot (in combat only; filled when free, hollow when used this round), the distance and what you chose when casting. Chips show the weapon mastery and whether you roll with Advantage, Normal or Disadvantage, and why.',
    '<em>Roll options</em> holds the ability, attack mode, ammunition, roll mode, <em>Triple advantage</em> and the extras.',
    '<em>Situational Bonus</em> boxes are always in view: <em>Attack roll</em> adds to the d20, <em>Damage</em> to the damage (also when <em>Roll attack and damage</em> rolls it). They count for this roll only.',
    'Press <em>Roll attack and damage</em>: it rolls the attack and, on a hit, the damage. Its arrow offers <em>Roll attack only</em> and <em>Roll at normal (ignore Advantage)</em> or <em>(ignore Disadvantage)</em>. The panel remembers your last choice.',
    'After an attack-only hit, press <em>Roll damage</em>, or <em>Roll damage as a critical hit</em> from its menu.',
    '<em>Critical hit</em> is ticked for a critical attack roll. You can change it under <em>Roll options</em>.'])
  + sec('Healing and save damage', [
    'Healing (a Heal activity such as Cure Wounds) and the damage of save spells and damage-only activities (Fireball) open the same panel in two steps.',
    'First set it up: the formula, a situational bonus, the roll mode, and a type where the item offers a choice. Then see the result: a big total, each part and the target names.',
    'A save spell shows its save DC and ability. Targets roll their own saves from the chat card, as in dnd5e.',
    'Activities with nothing to roll (cast-only, utility, summon, enchant and similar) are left to dnd5e.'])
  + sec('Targets', [
    'What you see of a target is set by the GM: <em>Hit or miss only</em>, <em>Health and conditions</em> or <em>Everything</em>.',
    'With <em>Auto reveal AC on first hit</em> on, a target\'s AC shows once a hit lands on it.',
    'Select a target card to open its detail.'])
  + sec('Finishing and closing', [
    'A finished roll closes the panel after about 4 seconds. <em>Keep open</em> stops that. With <em>Close the panel a few seconds after a roll</em> off, it stays until you press <em>Done</em>.',
    '<em>Reroll…</em> opens one bar for Lucky and Heroic Inspiration. <em>Don\'t ask again</em> hides the offer until Foundry reloads; <em>Offer a reroll with Lucky or Heroic Inspiration</em> in the options is the permanent switch.',
    'Esc closes a menu first, then the panel.',
    'If a roll is still waiting (a hit with no damage yet, an open offer), closing asks first. <em>Keep rolling</em> is the default.',
    'Closed it anyway? <em>Reopen last roll</em> in the History window brings it back.',
    '<em>Use dnd5e\'s dialogs</em> in the window menu opens dnd5e\'s own window for that roll.'])
  + sec('Multiattack', [
    'Works for a Multiattack or Extra Attack feature that has its attacks set up (the feature\'s structured Multiattack data). A feature without it works as before.',
    'Use the feature, pick how to attack and choose a target for each attack.',
    'Roll them one at a time (<em>Roll Bone Slam (2 of 3)</em>), or use the arrow: <em>Roll all remaining attacks</em> or <em>Skip this attack</em>.',
    'Each attack is used like any attack from your sheet, so ammunition and charges are taken once per attack.'])
  + sec('Use a maneuver?', [
    'A Battle Master always sees <em>Superiority Dice</em> left of the total, and the die size, in the line under the attack\'s name.',
    'A Fighter with maneuvers sees this after an attack hits, on their own character only. It lists the maneuvers used when a hit lands (tagged <em>On hit</em>) and the Superiority Dice left.',
    'Other non-Reaction maneuvers are under <em>Also available</em> with their timing (Before the hit, Instead of an attack, When you move, On a check, Bonus Action), as a reminder only. For example Precision Attack must be used before the result is known, so it is too late for this hit.',
    'A maneuver the module does not know is tagged <em>Maneuver</em>. Reactions (Parry, Riposte) are not listed.',
    'Press a maneuver: dnd5e uses it (spends the die, posts its card) and the damage goes on. <em>No maneuver</em> or <em>Roll damage</em> skips it. With no dice left the buttons are disabled and say why.',
    '<em>Don\'t ask again</em> hides it until Foundry reloads; <em>Offer maneuvers on a hit</em> in the options is the permanent switch.'])
  + sec('Extras', [
    'They appear only when they apply: bonus dice (Bless, Bane, Bardic Inspiration, Hex and similar), cover on the target, once-per-turn damage such as Sneak Attack (with a <em>Used this turn</em> marker), a two-handed grip for versatile weapons, rerolls and short reminders.',
    'Hide any you never use under <em>Panel options</em> in the options.'])
  + sec('History', [
    'The <em>History</em> button (clock) in the panel header shows your last five actions and <em>Open full history…</em>. <em>Open history…</em> in the options opens it too.',
    'The full list shows your last 25 actions, newest first: the d20s and total, hit or miss, damage or healing with its parts, the save DC, rerolls and when.',
    'It is kept on this browser. <em>Clear history</em> empties it after you confirm.'])
  + sec('Effects and saves', [
    'When your attack hits, the result lists the effects it links to (Frightened, Prone and so on) with <em>Ask the GM to apply</em>. Nothing is applied while no GM is connected.',
    '<em>Save ends:</em> when an effect with a repeating save is on a creature, at the end of that creature\'s own turn its owner is asked, for example "Roll Constitution save DC 13 to end Frightened?": <em>Roll</em> or <em>Skip</em>. It never asks on the turn the effect was applied. A success removes the effect once the GM confirms it.',
    '<em>Automatically fails:</em> a Paralyzed, Stunned, Unconscious or Petrified creature\'s Strength or Dexterity save says so, with <em>Fail automatically</em> and <em>Roll anyway</em>.'])
  + (gm ? sec('GM', [
    '<em>What players see of a target</em>: pick <em>Players may see</em> and <em>Auto reveal AC on first hit</em>. You always see everything; a target card\'s detail also shows you defenses, save modifiers, legendary actions and resistances, and the concentration check.',
    '<em>Effects to apply</em> tray: after a hit or a failed save, each proposed effect is a row with the target, the effect, how long it lasts and why. Press <em>Apply</em> or <em>Refuse</em>. An immune target is skipped; <em>Apply anyway</em> overrides that.',
    '<em>Apply effects automatically from Combat Rolls</em> applies rows that pass every check without asking (also save-ends successes). Immune and doubtful rows still wait for you.',
    '<em>Fail automatically without asking</em> skips the automatic-fail question; the save fails at once with a chat line.',
    '<em>GM whisper for player rolls</em>: a one-line whisper when a player\'s attack, damage or healing finishes, such as <em>Aria: Longsword vs Ash Goblin: hit, 9 damage</em>. Names, hit or miss and totals only, never an AC. Your own rolls are not whispered.',
    '<em>GM turn line for NPCs</em>: at the start of an NPC\'s turn, a creature with combat data whispers you one card: abilities ready, who it would target (<em>Target it</em> sets your own targets) and its spell preferences. Nothing is rolled or changed.',
    '<em>Show everyone\'s rolls to me</em> adds your players\' actions to your history.',
    'These GM options are world settings for the whole table.']) : '')
  + sec('Options', [
    'Open them from <em>Configure Settings</em>, <em>Ashen Gate | Combat Rolls</em>, <em>Open options…</em>.',
    gm ? 'Options without a GM mark are yours alone and are remembered on this browser.' : 'They are yours alone and are remembered on this browser.'])
  + `</div>`;
