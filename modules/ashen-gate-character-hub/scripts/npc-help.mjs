import {infoDialog} from './ag-dialogs.mjs';
import {fold} from './ag-html.mjs';
import {aboutHtml} from './help.mjs';

/** Help for the Ashen Gate NPC Sheet: grouped in kit folds (the first starts open). Names match the sheet's own buttons and tabs. */
const li = items => `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`;
export const NPC_HELP_SECTIONS = [
  ['Getting started', [
    'The NPC sheet is another view of the <strong>same</strong> creature. Change something here and the standard dnd5e sheet shows it at once.',
    '<strong>Open it:</strong> use the sheet menu (<em>Sheet</em> in the window title bar) on an NPC and choose <strong>Ashen Gate NPC Sheet</strong>. Choose the dnd5e sheet there to switch back, or <strong>⋯</strong> &gt; <strong>Open native sheet</strong> for dnd5e\'s own window.',
    '<strong>Hit points:</strong> type in <strong>Adjust HP</strong> and press Enter or <strong>Apply</strong>. <strong>-5</strong> is damage (temporary hit points go first), <strong>+5</strong> is healing, and <strong>20</strong> sets hit points. <strong>Temp HP</strong> sets temporary hit points.',
    'Right-click AC, speed, initiative, hit points, an ability or a skill to open dnd5e\'s own settings for it. Right-click a feature to open its item.'
  ]],
  ['Running a fight', [
    '<strong>Actions</strong> lists what the creature can do, grouped as in a stat block. <strong>Use</strong> runs dnd5e\'s own item use, with its dialogs and rolls. <strong>More</strong> shows the description.',
    'A feature that recharges shows <strong>Charged</strong> or <strong>Spent</strong>. <strong>Roll</strong> rolls dnd5e\'s recharge test. The battery button marks it charged or spent without rolling.',
    '<strong>Multiattack</strong> is shown as a reminder line above the list. Use each attack with its own <strong>Use</strong> button.',
    '<strong>Conditions</strong> at the bottom (with the number active) put real Foundry conditions on the creature or on your targeted tokens: pick <strong>Self</strong> or <strong>Target</strong>, a condition, then <strong>Apply</strong>. The buttons above the chips are your GM\'s favourite conditions: one click applies one. ✕ on a chip removes one.'
  ]],
  ['Bosses (GM)', [
    'The <strong>Boss tracker</strong> shows only for a creature with Legendary Resistance, legendary actions or a lair. Only the GM sees it.',
    '<strong>Spend 1</strong> and <strong>Restore 1</strong> change Legendary Resistance. <strong>Spend</strong> buttons match the costs of its legendary actions; <strong>Refresh</strong> gives them all back at the start of its turn.',
    '<strong>Points this turn</strong> (1, 2 or 3) sets how many legendary actions it has and refreshes them, for creatures whose count varies. It only sets the number; you apply the rule.',
    '<strong>In its lair</strong> is dnd5e\'s Inside Lair setting. Lair actions can be used only while it is ticked. <strong>Has a lair</strong> is dnd5e\'s Has Lair setting; dnd5e adds the lair bonus (one more legendary action, lair XP) only when both are on.'
  ]],
  ['Notes and the Codex (GM)', [
    '<strong>Notes</strong> holds your private notes. Other players do not see the tab, but Foundry cannot hide an actor\'s data from the people who own it. Keep real secrets in the Codex or a GM-only Journal.',
    'A creature imported from a Codex person record also shows <strong>Open in Codex</strong> and <strong>Reveal basics…</strong> when Codex or General Manager offers them.'
  ]],
  ['Followers', [
    'A creature given to a player shows the same sheet without the boss tracker, Notes and Codex links. Owners keep hit points, actions, traits, effects, info and conditions. Players with only Observer access can look but not change anything.'
  ]]
];
export function npcHelpHtml() {
  return '<p>Start with <em>Getting started</em>. Click a group title to open or close it.</p>' + NPC_HELP_SECTIONS.map(([title, items], i) => fold({title, open: i === 0, body: li(items)})).join('');
}
export function showNpcHelp() {
  return infoDialog('NPC Sheet Help', npcHelpHtml() + aboutHtml(), {close: 'Close'});
}
