import {helpDialog} from './ag-dialogs.mjs';
import {fold} from './ag-html.mjs';
import {MODULE_ID, esc} from './constants.mjs';

/** Ashen Gate modules the Hub works with, for the About lines in Help. */
export const PARTNER_MODULES = ['ashen-gate-manager', 'ashen-gate-profession-ledger', 'ashen-gate-skill-trees', 'ashen-gate-cinders', 'ashen-gate-factions',
  'ashen-gate-quest-manager', 'ashen-gate-locations', 'ashen-gate-headquarters', 'ashen-gate-utilities', 'ashen-gate-party-fund'];
/** "About": the Hub's version and each active partner module's version (read from Foundry's module list only). */
export function aboutHtml(modules = globalThis.game?.modules) {
  const mod = id => { try { return modules?.get?.(id) ?? null; } catch { return null; } };
  const name = m => String(m?.title ?? m?.id ?? '').replace(/^Ashen Gate \| /, '');
  const hub = mod(MODULE_ID), active = PARTNER_MODULES.map(mod).filter(m => m?.active);
  const rows = active.map(m => `<li>${esc(name(m))} <span class="ag-version">v${esc(m.version ?? '?')}</span></li>`).join('');
  return `<h4 class="agch-help-about">About</h4><p>Ashen Gate | Character Hub <span class="ag-version">v${esc(hub?.version ?? '')}</span></p>${rows ? `<p>Active Ashen Gate modules:</p><ul>${rows}</ul>` : '<p>No other Ashen Gate modules are active.</p>'}`;
}

/**
 * Help dialog text: a quick start, then task-based groups in kit folds (the first starts open). Written for a player at the
 * table; GM-only notes sit in their own fold, shown to the GM only. Names match the Hub's own buttons and tabs.
 */
const li = items => `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`;
const group = (title, items, open = false) => fold({title, open, body: li(items)});
export const HELP_SECTIONS = [
  ['Getting started', [
    'The Hub is another view of the <strong>same</strong> character. A change here shows on the dnd5e sheet at once, and the other way round.',
    '<strong>Open it:</strong> click your portrait in the player dock, or pick <strong>Ashen Gate Character Hub</strong> in the sheet menu (<em>Sheet</em> in the title bar). Pick the dnd5e sheet there to switch back.',
    '<strong>Dock portrait:</strong> click it once to open your Hub and click it again to close it. Keyboard: Tab to it, then Enter or Space.',
    '<strong>Layout:</strong> character on the left, the open tab in the middle, tabs down the right edge. In a narrow window the tabs become one row at the top.',
    '<strong>Hide character</strong> folds the character column down to Cinders, HP and AC (narrow window). <strong>Show character</strong> opens it again.',
    '<strong>Compact</strong> (top right) shrinks the Hub to one narrow column; <strong>Full</strong> brings everything back.',
    '<strong>Appearance…</strong> changes the look for you only. In Compact it can also make the background see-through.',
    '<strong>Pop out</strong> moves the Hub to its own browser window (for a second screen); <strong>Pop in</strong> brings it back. It shows only where Foundry can detach windows.',
    'The <strong>⋯</strong> menu: <strong>Configure…</strong>, <strong>Open People…</strong> (when your GM shares People; opens Codex on People) and <strong>Open native sheet</strong>.',
    'If you only observe a character, you can look but not change or roll.',
    'Some tabs and parts show only when your GM turns them on or the matching module is active.'
  ]],
  ['Your character', [
    '<strong>Name and title:</strong> the pen beside the name opens <strong>Edit name and title…</strong>. Everyone who can see the character sees the title.',
    '<strong>Art:</strong> the picture button (<strong>Change portrait…</strong> or <strong>Change token art…</strong>), or double-click the big picture. Owner only. With Tokenizer on, it opens Tokenizer.',
    '<strong>Abilities:</strong> click a tile for a check; click the line under it for a save.',
    '<strong>Rolls</strong> open dnd5e\'s roll dialog. Shift, Alt or Ctrl work as usual.',
    '<strong>Right-click</strong> AC, initiative, speed, the HP bar, an ability, a skill, senses or proficiencies to open dnd5e\'s settings for it. A right-click never rolls.',
    '<strong>Hit points:</strong> type an amount, then <strong>−</strong> for damage (temp HP first) or <strong>+</strong> to heal. Double-click the bar to set current HP, temp HP and the max adjustment.',
    '<strong>HP bar:</strong> current HP first, then temp HP in silver stripes, then missing HP. A blue outline is extra max HP; dark green hatching is max HP lost. Hover for numbers.',
    '<strong>Rests:</strong> the cup is a Short Rest, the tent a Long Rest (beside Hit Dice). Both open dnd5e\'s rest dialogs.',
    '<strong>Equipment slots:</strong> hover for the name, click to open the item, right-click to unequip. Click an empty slot to equip a carried item that fits.',
    'A slot\'s small <strong>⋯</strong>: Use, Attune, Swap, Move to stash, Move to…. A glow means attuned; the border colour is the rarity.',
    'Equipping an item that needs attunement asks whether to attune. At your limit you can unattune another item.',
    '<strong>Level up:</strong> the arrow button, top right. Pick a class to advance, or <strong>Add a class</strong> to multiclass. Available with milestone levelling or once you have the XP.',
    'A note in the title bar says whether you carry a resurrection diamond. In a narrow window or Compact it is a gem button; hover or click to read it.'
  ]],
  ['Item tabs', [
    '<strong>Overview:</strong> skills, passives, senses, proficiencies and defenses (right-click a defense to change it). With the Profession Ledger, your professions show with tier and level; click to open Ashen Gate → Professions.',
    '<strong>Combat, Inventory, Magic and Features</strong> show one line per item. Click the name or chevron for the description and <strong>Open</strong> (the item sheet). Click again to close. In a narrow window, columns move into the open row.',
    'A Battle Master sees <strong>Superiority Dice</strong> left of the total, and the die size, at the top of <strong>Combat</strong>.',
    '<strong>Search and filter:</strong> each tab has a search box. <strong>Filters</strong> holds <strong>Group</strong>, <strong>Sort</strong> and filter buttons, with a count of those on. <strong>Clear filters</strong> turns them off.',
    '<strong>Long rows:</strong> <strong>Filters → Show item descriptions</strong> (Inventory: <strong>View</strong>) and <strong>Show spell descriptions</strong> (Magic). For you only.',
    'The <strong>star</strong> adds an item to your favourites (the same list as the dnd5e sheet). Favourites show at the top.',
    '<strong>Use</strong> and <strong>Cast</strong> open dnd5e\'s dialog. Clicking an item\'s icon uses it too.',
    '<strong>Add</strong> with <strong>Add attack…</strong>, <strong>Add item…</strong>, <strong>Add spell…</strong> or <strong>Add feature…</strong> (right of the toolbar): <strong>Browse compendiums…</strong> to tick several, or <strong>Create new…</strong> for a blank one. Or drag an item onto the list. Classes come from Level up.',
    '<strong>Delete</strong> an item: right-click its row (or Menu key, Shift+F10), <strong>Delete…</strong>, confirm. Perks are refunded in Skill Trees. The GM removes Cinder items, companion gear, profession features, classes, species and backgrounds.',
    '<strong>Magic:</strong> <strong>C</strong> marks concentration and <strong>R</strong> marks a ritual. <strong>Prepared</strong> (gold) means ready; <strong>Always</strong> means fixed. Click a spell level to fold it or show only that level.',
    '<strong>Preparing spells:</strong> the strip under the search shows prepared spells against your class limit (e.g. <em>Wizard 4/6</em>). Cantrips, always-prepared, at-will, innate and ritual-only spells do not count.',
    'Over the limit, the Hub offers to swap one spell for another, or Cancel. A class with no dnd5e limit is never blocked.',
    '<strong>Features:</strong> group by <strong>Origin</strong> (class, species, feats, professions, Cinders). <strong>Hide</strong> on a profession heading hides it; <strong>Hidden groups (n)</strong> shows it again. Nothing is deleted.',
    '<strong>Inventory:</strong> <strong>Character</strong> shows your items, coins and weight. <strong>Stash</strong> shows the shared stash and purse (Party Fund). <strong>Move to stash</strong> hands an item over.'
  ]],
  ['Effects, Companions and Journey', [
    '<strong>Effects:</strong> every effect on you, grouped like the dnd5e sheet, with source and time left. The switch turns one on or off at once.',
    '<strong>Edit</strong>, <strong>Add effect</strong> and <strong>Delete</strong> (asks first) are for the owner and the GM. An effect from an item is changed on the item.',
    '<strong>Companions:</strong> one Mount box and up to three Pet boxes. Drop an Actor on a box, or <strong>Find an Actor by name…</strong> or <strong>or link a world Actor…</strong>. You need Observer permission on it.',
    'Pets and mounts you own are under <strong>Yours to use</strong>. The active pet or mount list picks which one you manage; <strong>None</strong> clears the box.',
    '<strong>Companion gear:</strong> items on your character marked as companion gear or perks. Drop gear on a socket or <strong>Add gear…</strong>; <strong>Remove</strong> takes it out.',
    '<strong>Journey:</strong> your milestones, newest first: level-ups, Renown and Piety ranks, finished quests, first bond with each Cinder. The GM can add notes.',
    '<strong>Journey → Biography:</strong> the same Biography as the dnd5e sheet. Owner: type, then <strong>Save Changes</strong> (<strong>Cancel</strong> discards). Others see only the public biography and appearance.',
    'Click a section heading to fold it. The Hub remembers that on this computer.'
  ]],
  ['Marks and the quick bar', [
    '<strong>Mastery &amp; marks</strong> (bottom): target a token (T), click a mark such as Vex or Hunter\'s Mark; click again to remove it. Marking an enemy needs the GM online.',
    'Sap and Slow put a real effect on the target; Vex marks it; Topple asks for the Constitution save. Cleave, Graze, Nick and Push only show their rule. ✕ removes a mark early.',
    'Conditions are managed in <strong>Ashen Gate | Utilities</strong> (its conditions window and tab). The Hub does not apply or remove them.',
    '<strong>Quick bar:</strong> the <strong>Quick bar</strong> button at the right of the bottom bar opens it. Drag an item or macro onto a slot; click a slot to use it.',
    'Right-click a slot, or press Delete, to clear it. <strong>Undo</strong> shows for five seconds.',
    'The quick bar is <strong>always linked</strong> to page 1 of your Foundry hotbar, for the character whose Hub is in front. Other pages are never touched.'
  ]],
  ['Ashen Gate tab', [
    'One sub-tab per active module: <strong>Professions</strong>, <strong>Skill Trees</strong>, <strong>Cinders</strong>, <strong>Renown</strong>, <strong>Quest Log</strong>, <strong>Codex</strong> and <strong>Headquarters</strong>. Each shows the module\'s own view, or a summary and <strong>Open</strong>.',
    'The thin bar along the bottom edge has the same buttons (hidden in Compact).',
    '<strong>Codex:</strong> a card for the place the party is in now: name, what your GM has told you, its conditions and places inside. Click a name to open it. <strong>Open Codex…</strong> opens the full window. No place set: the tab says so.',
    '<strong>Skill Trees:</strong> <strong>Professions</strong> shows your profession trees; <strong>Cinders</strong> lists each Cinder you bear with its progress and <strong>Open Skill Trees…</strong>.',
    '<strong>Cinders:</strong> an orb for each Cinder you bear sits at the top of the character column; click it to open Ashen Gate → Cinders.',
    'Each Cinder lists its Push lines and sockets. <strong>Attach</strong> or <strong>Swap</strong> on a socket row, or drag an item onto it. A locked Cinder cannot be changed. <strong>Open skill tree</strong> opens its tree.',
    '<strong>Strain</strong> (with Cinders) sits beside your hit dice. The bar fills to 10, then shows how far past it you are, the band name and the Backfire chance on a Push.',
    'When a Backfire is guaranteed, Push asks first; Cancel is the default.'
  ]],
  ['Keyboard and accessibility', [
    'The tab list is one Tab stop: arrow keys move, Enter opens. Escape closes an open menu.',
    'Enter or Space rolls from a tile, skill or save.',
    '<strong>Keys 1-9 and 0</strong> use slots 1-10 of the Hub in front, never while you type in a box. Change them in Configure Controls → Ashen Gate | Character Hub.',
    'Right-click menus also open with the Menu key or Shift+F10.',
    'Icon-only buttons have a name for screen readers; hover or focus to see it.'
  ]]
];
/** Shown to the GM only, after the player groups. */
export const GM_HELP_SECTION = ['For the GM', [
  '<strong>GM Setup</strong> (last tab) → <strong>Player visibility:</strong> which parts players see. Hidden parts show you a <em>Hidden from players</em> badge. <strong>Quick set</strong> asks first.',
  '<strong>Favourite conditions:</strong> the quick condition buttons on the NPC sheet (up to 6, in order; <strong>Save Changes</strong> applies them).',
  '<strong>Hub appearance</strong> sets the look players start from. <strong>Spell preparation</strong> → <strong>Enforce spell preparation limits</strong>; you are never blocked, only told.',
  '<strong>Pet slots</strong> sets how many Pet boxes a character has. <strong>Companion types</strong> overrides what kind of companion an NPC counts as.',
  '<strong>Backups:</strong> each level-up keeps a copy of the character in the Actors sidebar under Ashen Gate / Backups. <strong>Restore backup…</strong> (⋯ menu) puts one back after you confirm, and keeps the current character as another copy.',
  'Only you can <strong>Detach</strong> an item from a Cinder socket (it stays in the inventory), change Strain with − and +, add Journey notes and hide Journey entries.'
]];

const INTRO = '<p>Start with <em>Getting started</em>. Click a group title to open or close it.</p>';
/** The Help body for a player, or for the GM (adds the "For the GM" fold). Never includes GM-only text for players. */
export function helpHtml(isGM = false) {
  const sections = isGM ? [...HELP_SECTIONS, GM_HELP_SECTION] : HELP_SECTIONS;
  return INTRO + sections.map(([title, items], i) => group(title, items, i === 0)).join('');
}
/** The player version of the Help body (no GM fold, no About). */
export const HELP_HTML = helpHtml(false);

/** Help opens the shared help window (folds, search) with one Close button; About (module versions) comes last. */
export function showHelp(sheet) {
  const isGM = globalThis.game?.user?.isGM === true;
  return helpDialog('Character Hub Help', helpHtml(isGM) + aboutHtml(), {root: sheet?.element, close: 'Close'});
}
