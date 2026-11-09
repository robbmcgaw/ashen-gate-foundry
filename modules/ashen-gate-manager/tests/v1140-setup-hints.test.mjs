import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {withoutDock, withDock, withDockHosted} from './helpers-dock.mjs';
import {BACKUP_INTRO, TOKEN_STEPS} from '../scripts/backup-view.js';
import {TEST_PLAYERS_HINT} from '../scripts/test-players.js';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const tpl = read('../templates/manager.hbs'), main = read('../scripts/main.js'), backup = read('../scripts/backup-view.js'), players = read('../scripts/test-players.js');

// The 25 long hints Robb replaced on 2026-11-06 (openings are enough: each is a unique sentence). They must not come back on a screen.
const OLD_HINTS = [
  'On hides it for everyone and shows a small Paused label at the top centre',
  "Foundry's coloured glow around the screen edges is switched off too",
  'Journals and Actors keep their rule, and handout Items always stay readable',
  "Other players follow each module's own setting. Item and journal permissions",
  'Saved with Save Changes. A Test player only sees',
  'copies the current state of your Ashen Gate content to a branch',
  'To make the token: 1. On GitHub open Settings',
  'and this General Manager no longer draws them',
  'Everything about the player dock and what players see on their own screen, in three groups',
  'A small group of buttons for players in the corner you pick',
  "Moves the players' tool column (select, target, measure and so on)",
  'Foundry centres the scene navigation bar',
  'and the remaining tabs close up the space; if a player had it open they land on Chat',
  'Players see only the Items inside a folder named Player Handouts',
  'Players see only the Actors inside a folder named Players',
  'With the player dock on, the dock has a User Settings button instead. Only the panel is hidden.',
  'so the scene fills the screen. Players can expand and collapse it',
  'it closes again after this many seconds without use',
  "because the dock's Ashen Gate menu opens the same windows",
  'and this General Manager no longer draws it',
  'A small group of navigation buttons in a corner of your screen, like the player dock',
  'Load example package puts the included demonstration',
  'unreviewed until reconciled for the repo. Check copyright',
  'It only adds layers (one weather and up to two others',
  'Everyone on the scene sees changes. Weather can slow weaker player machines: use'
];

test('none of the 25 old long hints is on a screen any more', () => {
  const screens = tpl + backup + players;
  for (const old of OLD_HINTS) assert.ok(!screens.includes(old), old);
  assert.equal(OLD_HINTS.length, 25);
});

test('the proposed one-line hints are in place', () => {
  for (const hint of [
    'Off keeps Foundry\'s large Game Paused banner. On shows a small Paused label at the top center.',
    'Also turns off Foundry\'s colored glow around the screen edges.',
    'Applies to Items Manager creates or updates from now on. Existing Items are not changed.',
    "Reload that player's browser tab after saving if a launcher does not appear.",
    'The Dock module now sets what players see on their own screen.',
    'Sets the player dock and what players see on their own screen. You always see the normal screen.',
    'A small button group in the corner you pick. GMs never see the dock.',
    "Puts the players' tools in one row under the dock. Needs the player dock.",
    "Moves the players' scene navigation left, beside the dock or the scene controls.",
    'Unticked tabs disappear for players. Chat is always kept.',
    'Players see only Items in a folder named Player Handouts.',
    'Players see only Actors in a folder named Players.',
    'Hides the players, latency and FPS panel at the bottom left for players.',
    'Collapses the sidebar once when a player loads the game. Takes effect on their next load.',
    'Closes the sidebar chat or Settings after this many seconds unused. 0 turns it off.',
    'Players with the dock do not also see the Ashen Gate buttons at the top of the Actors tab.',
    'The Dock module now sets the GM dock. Your saved choices return if you turn it off.',
    'A small button group on your screen. It adds buttons and hides nothing.',
    'Load example package puts the demonstration on the Import tab. Nothing changes until you Import.',
    'Exports all tagged world Items. Check copyright and hidden GM details before you upload.',
    'Only adds layers and never removes any. Leave the seed empty for a new one.',
    'Removing a layer puts back only the fields it changed.'
  ]) assert.ok(tpl.includes(hint), hint);
  assert.equal(TEST_PLAYERS_HINT, 'These users see every Ashen Gate module as if Player Access were on.');
  // 0.118.0: GitLab only.
  assert.equal(BACKUP_INTRO, 'Copies your Ashen Gate content to a private GitLab project. The token stays on this device.');
  assert.equal(TOKEN_STEPS, 'On GitLab, open Preferences, Access tokens, and add a token with the api scope. Its account needs at least the Developer role in the backup project.');
});

test('Help holds what the hints gave up', () => {
  for (const text of [
    'Foundry\\\'s colored glow around the screen edges is switched off too', 'Pause glow',
    'Journals and Actors keep their own rule', '<strong>Test players:</strong>', '<strong>Developer Tools</strong>', '<code>template_ref</code>', '<code>foundry.folder_path</code>',
    'is never saved in the world or shown to players', 'Conditions and Quest Log show only when', 'Foundry centers the scene navigation bar',
    'any click, key press or mouse movement restarts the count', 'A roll adds one weather and up to two other layers', 'Use No weather if that happens',
    'Nothing was removed.', 'GM Setup then has no <em>Player Dock</em> or <em>GM Dock</em> sub-tab'
  ]) assert.ok(main.includes(text), text);
  assert.doesNotMatch(main.match(/const MANAGER_HELP=\[[\s\S]*?\.join\(''\);/)[0], /centre|coloured|—/, 'US spelling, no em dashes');
});

test('GM Setup sub-tabs: Dock sub-tabs are left out only while the Dock hosts its settings, and the directory filters are always in General', () => {
  assert.match(main, /const DOCK_SETUP_TABS=\['screen','gmdock'\];/);
  assert.match(main, /dockHosted\?SETUP_TABS\.filter\(t=>!DOCK_SETUP_TABS\.includes\(t\.id\)\):SETUP_TABS/);
  assert.match(main, /if\(dockHosted&&DOCK_SETUP_TABS\.includes\(this\.setupTab\)\)this\.setupTab='general';/);
  const panelsOf = html => ['general', 'screen', 'gmdock', 'sources', 'developer'].filter(id => html.includes(`{{{setupPanels.${id}}}}`));
  assert.deepEqual(panelsOf(withoutDock(tpl)), ['general', 'screen', 'gmdock', 'sources', 'developer']);
  assert.deepEqual(panelsOf(withDock(tpl)), ['general', 'screen', 'gmdock', 'sources', 'developer'], 'an older Dock keeps its Open Dock settings… sub-tabs');
  assert.deepEqual(panelsOf(withDockHosted(tpl)), ['general', 'sources', 'developer']);
  for (const html of [withoutDock(tpl), withDock(tpl), withDockHosted(tpl)]) {
    const general = html.slice(html.indexOf('{{{setupPanels.general}}}'), html.indexOf('{{{setupPanels.sources}}}'));
    assert.ok(general.indexOf('aria-label="Directory filters"') > 0 && general.includes('data-ag-setup-handouts-only') && general.includes('data-ag-setup-players-only'));
  }
});
