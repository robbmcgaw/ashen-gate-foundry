import {infoDialog} from './ag-dialogs.mjs';
import {fold} from './ag-html.mjs';
import {aboutHtml} from './help.mjs';

/** Help for the Ashen Gate NPC Sheet: grouped in kit folds (the first starts open). Names match the sheet's own buttons and tabs. */
const li = items => `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`;
/** Each group: [title, items, gmOnly]. A GM-only group is left out of the Help a player sees. */
export const NPC_HELP_SECTIONS = [
  ['Getting started', [
    'The NPC sheet is another view of the <strong>same</strong> creature. A change here shows on the dnd5e sheet at once.',
    '<strong>Open it:</strong> on an NPC, pick <strong>Ashen Gate NPC Sheet</strong> in the sheet menu (<em>Sheet</em> in the title bar). Pick the dnd5e sheet there to switch back, or use <strong>⋯</strong> &gt; <strong>Open native sheet</strong> for dnd5e\'s own window.',
    '<strong>Hit points:</strong> type in <strong>Adjust HP</strong>, then Enter or <strong>Apply</strong>. <strong>-5</strong> is damage (temporary hit points first), <strong>+5</strong> heals, <strong>20</strong> sets hit points. <strong>Temp HP</strong> sets temporary hit points.',
    '<strong>Right-click</strong> AC, speed, initiative, hit points, an ability or a skill for dnd5e\'s settings for it. Right-click a feature to open its item.'
  ]],
  ['Running a fight', [
    '<strong>Actions</strong> lists what the creature can do, grouped as in a stat block. <strong>Use</strong> runs dnd5e\'s item use, with its dialogs and rolls. <strong>More</strong> shows the description.',
    '<strong>Recharge:</strong> a feature shows <strong>Charged</strong> or <strong>Spent</strong>. <strong>Roll</strong> rolls dnd5e\'s recharge test; the battery button marks it charged or spent without rolling.',
    '<strong>Multiattack</strong> is a reminder line above the list. Use each attack with its own <strong>Use</strong> button.',
    '<strong>Conditions</strong> (bottom, with the number active): pick <strong>Self</strong> or <strong>Target</strong> (your targeted tokens), a condition, then <strong>Apply</strong>. These are real Foundry conditions.',
    'The buttons above the chips are the GM\'s favourite conditions: one click applies one. ✕ on a chip removes it.'
  ]],
  ['Followers', [
    'A creature given to a player shows this sheet without the GM parts. Owners keep hit points, actions, traits, effects, info and conditions.',
    'With only Observer access you can look but not change anything.'
  ]],
  ['Bosses', [
    'The <strong>Boss tracker</strong> shows only for a creature with Legendary Resistance, legendary actions or a lair. Only you see it.',
    '<strong>Spend 1</strong> and <strong>Restore 1</strong> change Legendary Resistance.',
    '<strong>Spend</strong> buttons match the costs of its legendary actions. <strong>Refresh</strong> gives them all back at the start of its turn.',
    '<strong>Points this turn</strong> (1, 2 or 3) sets how many legendary actions it has and refreshes them, for creatures whose count varies. It only sets the number; you apply the rule.',
    '<strong>In its lair</strong> is dnd5e\'s Inside Lair: lair actions work only while it is ticked. <strong>Has a lair</strong> is dnd5e\'s Has Lair. dnd5e adds the lair bonus (one more legendary action, lair XP) only when both are on.'
  ], true],
  ['Shop', [
    'The <strong>Shop</strong> tab shows when the creature is one of a shop\'s Merchant actors (tokens) in Ashen Gate | Merchants. Players never get it.',
    'It shows the shop\'s name, whether it is shown to players, the merchant, place, the merchant\'s coins, whether it buys from players, and the items (price each, stock, Hidden).',
    '<strong>Edit shop…</strong> opens Merchants on that shop\'s editor.',
    '<strong>Open shop</strong> opens it as players see it. Only while the shop is shown to players.'
  ], true],
  ['Notes and the Codex', [
    '<strong>Notes</strong> holds your private notes. Other players do not see the tab, but Foundry cannot hide an actor\'s data from its owners. Keep real secrets in the Codex or a GM-only Journal.',
    'A creature imported from a Codex person record also shows <strong>Open in Codex</strong> and <strong>Reveal basics…</strong> when Codex or General Manager offers them.'
  ], true]
];
/** The Help body: a player gets the shared groups only; the GM also gets the groups marked GM. */
export function npcHelpHtml(isGM = false) {
  const groups = NPC_HELP_SECTIONS.filter(([, , gm]) => isGM || !gm);
  return '<p>Start with <em>Getting started</em>. Click a group title to open or close it.</p>' + groups.map(([title, items, gm], i) => fold({title: gm ? `${title} (GM)` : title, open: i === 0, body: li(items)})).join('');
}
export function showNpcHelp() {
  return infoDialog('NPC Sheet Help', npcHelpHtml(globalThis.game?.user?.isGM === true) + aboutHtml(), {close: 'Close'});
}
