## 0.3.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **Wording.** The Help window is titled "Dock Help" (capital H), the same form in every module.

- **Wording.** The built-in Dock entries read "General Manager" and "Profession Ledger", the names of the windows they open.

## 0.3.0 — 2026-12-12

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- General Manager 0.121.0 and later no longer has its own dock to fall back to: the Dock is the only place the player dock, GM dock and player-screen settings live. Nothing changes in this module.
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.

**Fix: a minimized dock no longer disappears.** Minimizing the GM dock (or the player dock) dropped its small handle to a low layer, under Foundry's own interface (the scene navigation at the top left) and every open window, so it could vanish with no way to bring the dock back. The handle now stays in the dock's own layer, above windows and below dialogs, tooltips and notifications, like the expanded dock; window clearance already keeps windows off a collapsed dock. Minimizing the GM dock also re-measures the layout at once, as the player dock already did, so docked scene controls and the scene navigation close up behind the handle. No settings or saved data change. Tests are mocked (CSS text and mocked DOM); in Forge, minimize the GM dock with the scene navigation showing and a window open at the top left, and check the handle stays visible and restores the dock.

## 0.2.19 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.2.18 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.2.17 — 2026-11-09

The built-in Ashen table's Utilities button now says what Utilities still does ("group rolls, roll tables and conditions"): the party stash and Award Gold moved to Ashen Gate | Party Fund, whose own Dock entry is the one party button. Tooltip text only; no entry, order or setting changes. Tests are mocked; hover Utilities in the Dock in Forge to see it.

## 0.2.16 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.2.15 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.2.14 — 2026-11-06

**The player dock's tracked-objectives button is now named Objectives.**

- It was "Objectives overlay". The label, tooltip, Help text and README now use the short name. The Quest Log module supplies the same label from its own dock entry (Quest Log 0.33.12). No settings or saved data change; ids are unchanged.

## 0.2.13 — 2026-11-06

**Fix: Manager and Headquarters read as open at load, and their first click closed Monk's Token Bar.**

- Cause (found in the code and reproduced with a mocked foreign window; not run live): entries without their own open-state check (Manager, Headquarters and every other launcher) are tracked by the Dock's window tracker. While an entry's `open()` ran, the tracker also learned any window that merely re-rendered at that moment (Monk's Token Bar refreshes itself) and stored its class and id as that entry's "signature". On the next load the open Token Bar matched the stored signature, so the entry read as open (pressed), and the first click closed the Token Bar; the second click opened the real window.
- Now only a window that `open()` itself created (or returned) is learned. A window that merely re-rendered is never learned and is closed only if it is the single such window and nothing was created. A window with no id of its own is never matched by class name alone. Signatures are matched exactly (class name plus id).
- Signatures stored by 0.2.12 and earlier may hold a foreign window, so they are not read; the Dock learns them again from your next clicks.
- Tests are mocked Foundry (Monk's Token Bar was not run live); they prove logic, not the live Forge.

## 0.2.12 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.2.11 — 2026-11-06

- **Shorter hints.** The Dock settings (Player Dock and GM Dock tabs) had hints of five to nine lines under single switches (the dock's button list, the scene-controls move, the sidebar tabs, the launchers). Each is now one or two short sentences; the detail they carried (what the docks hold, how auto-collapse behaves) moved into Help under "What the docks hold" and "Auto-collapse".
- Tests are mocked Foundry; they prove logic and markup, not the live Forge.

## 0.2.10 — 2026-11-06

- **One name per thing.** The player dock's top-level button that shows or hides the tracked quest objectives was named "Quest Log", the same as the Ashen Gate menu entry that opens the Quest Log window. The button is now **Objectives overlay**, with the tooltip "Show or hide the tracked quest objectives on screen (the Quest Log window opens from the Ashen Gate menu)". Help text and the README say the same. No settings or saved data change.
- Tests are mocked Foundry; they prove logic and markup, not the live Forge.

## 0.2.9 — 2026-11-05

- **Player Dock and GM Dock panels scroll.** The settings window now sizes its panes by flex instead of a percentage height, so the panels always get a bounded pane to scroll in, with the footer pinned below; horizontal scroll is hidden. Where the form is shown in General Manager's Modules area, Manager hands it a bounded pane the same way (Manager's own CSS, see its CHANGELOG). Scroll position is kept per tab across tab changes and re-renders, as before.
- **Maintenance moved into the settings.** The Dock settings header now holds only the version and Help. **Open maintenance…** is a section at the end of the GM Dock tab (the copy, replace and Reset GM view choices are unchanged). A host that mounts the form itself gets no such button.
- **Maintenance dialog.** When there is nothing to copy, no choice is the default, so Close takes focus and Enter does nothing. With something to copy, **Copy settings now** stays the default.
- **Utilities tooltip.** The built-in Utilities entry now reads "Open Utilities: party stash, Award Gold, group rolls and conditions" (Shops moved to Merchants), the same words as Utilities' and Manager's own entries.
- Removed two unused internal exports (`WORLD_PLAYER_KEYS`, `catalogGroup`). No settings or saved data change.
- Tests are mocked Foundry; they prove logic and markup, not the live Forge.

## 0.2.8

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.2.7

**Fix: windows no longer end up under the Dock.** An expanded Dock (the GM dock especially) floats above Foundry's windows, so a window opened or dragged near it had its title bar and buttons hidden under the Dock.

- Every framed window is now kept clear of the GM dock and the player dock, collapsed or expanded, wherever the dock has been moved to. A window that overlaps a dock is moved the shortest way to the nearest side of it that keeps the window fully on screen (right, left, below or above); if no side fits it is made narrower (never under 240 px), and if there is no room at all it is left alone. A window that is already clear is never touched.
- It runs when a window opens, after a window drag or resize ends, when the Dock is expanded, minimized or moved (drag, arrow keys or its position menu), when the browser window is resized, and when a saved pop-out position is restored. Presentation only: nothing is saved or written to a document.
- Tests are mocked (the clamp logic and the wiring); they do not prove how it looks in Forge. To check: open the GM dock expanded at the top left, open Settings or any module window and drag its title bar onto the Dock; on release it slides to the Dock's right edge. Then minimize and expand the Dock with a window open beside it.

## 0.2.6

**Fix: the player dock showed only the Tokens group even when other scene control groups were available to players.**

- Cause (found in the code and reproduced with mocked controls; not run live): while the scene controls were docked, the Dock added a built-in "players keep only Tokens" filter on top of the Scene tools list, so every other group was hidden for a docked player, whatever was ticked. It dated from 0.2.1, to keep the old look when the group buttons began to show.
- The filter is gone. The Dock now hides only what the Scene tools list hides. Which groups a player may use is Foundry's decision (its own visibility flags, e.g. Drawings and Journal Notes follow Configure Permissions; Tiles, Walls, Lighting and Ambient Sounds are GM-only), and the Dock never overrides it. Docking only changes the layout. A GM was never affected.
- The Player Dock tab's Scene tools list now says it plainly: a line names the groups Foundry keeps from players, and Drawings, Journal Notes and Regions say that Foundry's permission decides, with how many of the world's players currently have the Create Drawings / Create Journal Notes permission.
- If a player still lacks a group after updating, check Game Settings > Configure Permissions (Create Drawings, Create Journal Notes) for that player's role, then have the player reload.

## 0.2.5

**Fix: the docked scene controls were still misplaced at an interface scale other than 100% (top corners, and the GM's bottom corners).** 0.2.4 corrected the right edge and the player's bottom corners only. At 125% the controls sat about 170 px below a top-corner dock (and, at the GM's bottom corners, on top of it); at 80% they overlapped it.

- Cause: General Manager's older stylesheet is still loaded when the Dock is active (only its scripts stand down). It carried the pre-scale placement rules for the same element, marked `!important`, and they beat the Dock's scale-aware rules for `left`, `top` and `bottom` (the right-hand corner offsets and the player's bottom corners happened to match). The Dock's placement rules are now more specific than those, whichever stylesheet loads first, and the right corners also clear any `right` offset.
- Result: at 80%, 100% and 125% the controls sit 6 px under the dock at the top corners and keep the bottom offset at the bottom corners, GM and players alike. Scale 100% is unchanged. Nothing is added to Foundry's own scene-controls element, so its buttons, handlers and tab order are unchanged.

## 0.2.4

**Fix: the docked scene controls were misplaced when Foundry's interface scale is not 100%.** With *Settings > Configure Settings > Core > Interface scale* above or below 1, the controls under the dock drifted away from it: too low and too far right at 125%, overlapping the dock at 80%, and at a right corner (or with the sidebar collapsed) partly off screen. Scale 100% was always correct.

- Cause: Foundry scales its left interface column (`transform: scale(...)`), and the docked controls live inside it, so every offset the Dock gave them was multiplied by the scale.
- The Dock now reads that scale (and the column's origin and height) from the page and converts each offset into the column's own pixels, so the controls stay the same distance under the dock at all four corners and for a dragged dock, for the GM and for players, at any interface scale. Changing the scale while the controls are docked re-places them.
- Foundry's own scene-controls element is still used as it is (not moved or rebuilt), so its buttons, handlers and tab order are unchanged. At scale 100% nothing is added and the placement is identical to 0.2.3.

## 0.2.3

**Fix: the docked scene controls lagged one step behind a moved dock.** After dragging the dock, nudging it with the arrow keys, picking a corner from its *Move the dock* menu or choosing *Reset position* (GM and player), the controls under the dock kept following the previous placement until the next reload (a dragged dock left them at the old corner; Top right put them 56 px past the dock's right edge; the next menu choice showed the choice before it).

- Cause: the layout was only re-measured after a move, never told the new corner, so the corner recorded on the page (and the variables derived from it) stayed one move old. The dock now records the new placement first and re-applies the layout in the same step, on every drag move, every arrow-key press, every menu choice and Reset.
- Right corners still keep the controls' right edge on the dock's right edge; a dragged spot puts the controls left-aligned under the dock. Only the profile that owns the docked state updates it.

## 0.2.2

**Fixes for the docked scene controls.**

- **Players: the scene controls were not docked.** With the player dock and *Move players' scene controls under the player dock* on, a player's controls stayed in Foundry's own spot, because the GM-dock code, which also runs for players, switched the docked layout off right after the player dock switched it on. The docked layout now belongs to one profile at a time (player or GM), and the other profile no longer touches it.
- **GM: the dock and controls swapped a few seconds after opening Battle Sim, Utilities, Quest Log or Renown.** Same cause, other direction: those windows make the Dock re-check its entries, and the player dock's re-check switched the GM's docked layout off. The player dock now leaves the layout alone for a GM.
- **Right corners: the controls landed far from the right edge.** At the top-right and bottom-right corners (GM and player) the controls were measured from Foundry's left interface column, not the screen. They are now placed from the screen's width and their own measured width, so they line up under the dock, rows still wrap inside the screen, and the other corners and a dragged dock are unchanged.

## 0.2.1

**Scene controls under the dock are two rows.** With *Move players' scene controls under the player dock* or *Move my scene controls under the GM dock* on, Foundry's scene controls were shown as two vertical columns. They are now two rows directly under the dock: the group buttons on the top row, the open group's tools on the bottom row, for both profiles.

- Layout only (CSS). Foundry's own buttons and handlers are used as they are, in their own order, so the keyboard goes through the groups first, then the tools. The active group and tool keep their look, button sizes stay Foundry's, and tools hidden by the Scene tools matrix stay hidden.
- Follows the dock in every corner, including a dock you dragged. At a bottom corner the rows sit at the bottom edge with the dock above them (a wrapped row grows upward); at a right corner they are right-aligned. A row too wide for the screen wraps onto another line instead of being clipped.
- Players' view is unchanged: with the controls docked, a player still has only the Tokens group (its button is now shown on the top row; before, the group buttons were hidden), and the same tools. Other groups stay out of a docked player's controls. The GM keeps every group the matrix leaves on.

## 0.2.0

**Hide anything, per profile, with a way back; and move the docks.** The Dock settings now have the same sections in the Player Dock and GM Dock tabs. The player view keeps today's behaviour by default; the GM view hides nothing until you choose.

- **Region Controls and Journal Note controls are two separate switches** (they were one). A world that had the old single switch on starts with both on; nothing is rewritten and the old setting is kept.
- **Scene tools matrix.** Every scene control group (Tokens, Tiles, Drawings, Walls, Lighting, Sounds, Regions, Journal Notes, and groups other modules add) and each tool in it can be shown or hidden, with "New tools added later: Show / Hide" per group and the presets *Show everything* and *Token tools only*. It works through Foundry's scene controls data, so tool handlers, flyouts and the keyboard stay Foundry's, other modules' tools are covered, and a change applies without a reload.
- **GM view.** The same switches for you: hide the players list, start collapsed, auto-collapse (off), sidebar tabs, scene navigation pull, scene controls under the GM dock, and your own scene tools. They follow you to every device.
- **Lockout guards.** Your Tokens group and its Select tool, the Chat and Settings tabs, and Customize can never be hidden from yourself. Ways back: Configure Settings > Module Settings > Ashen Gate | Dock > Dock settings…, a keybinding (*Open Dock settings*, unbound by default, in Configure Controls), `api.resetGmView()` and Maintenance… > *Reset GM view…*, safe mode (set `ashen-gate-dock.safe` to `1` in this browser's local storage and the GM view hides nothing there), and turning the module off.
- **Movable docks.** Drag the new handle on either dock, or focus it and use the arrow keys (Shift for bigger steps), or press Enter for the *Move the dock* menu with the four corners and *Reset position*. A dock released near a corner snaps to it. The position is remembered per person, per device and per profile, kept on screen when the window or the sidebar changes, and an off-screen saved position falls back to the corner. Scene controls docked under the dock follow it. No animation under reduced motion. *Reset dock position* is also in the GM Dock settings.
- **Downtime joins the GM dock** (Prep and rules, after Headquarters). A GM with a saved layout gets it in the same place, unless the saved layout already holds it (placed, moved or hidden by you), which is left exactly as it is; nothing is rewritten.
- **Find My Token.** The runtime name-matching rule is gone; the first GM load after this update lists any module tool the old rule kept for players (when the scene controls are docked) in the player scene tools, and the Maintenance preview says which. Nothing a player has today goes missing.
- **Pressed state for slow windows.** A button now shows pressed for a window whose launcher starts rendering without waiting for it (Renown), or that takes longer than the short settle wait. The entry waits a few seconds for its window, a window that is still rendering counts as open, a slow re-read covers a missed hook, and a window is told apart by its id as well as its class name.
- **Hosting.** General Manager 0.109.0 hosts this settings form in its Modules area; the Dock's own window defers to it while it is there (`api.setup.registerHost`). Standalone, the Dock keeps its own window.
- Saved data: new settings in the Dock's own namespace only (player: `hideRegionControls`, `hideNoteControls`, `playerTools`; GM profile, user scope: `gmHideRegionControls`, `gmHideNoteControls`, `gmHidePlayersList`, `gmCollapseSidebar`, `gmAutoCollapseSeconds`, `gmSidebarTabs`, `gmPullSceneNavigationLeft`, `gmDockSceneControls`, `gmTools`); the migration marker moves to version 2. Positions live in this browser's local storage.

## 0.1.0

First release. The Dock takes over the player dock, the GM dock and the player-screen chrome that General Manager 0.107.0 drew, and looks and behaves the same.

- **Both docks, unchanged to look at.** The player dock (Combat, Conditions, Quest Log, User Settings, Foundry Settings, the Ashen Gate menu, round Music and Macros buttons, minimize handle, corner) and the GM dock (portrait, Music and Macros, sections, Customize) use the same markup, classes, ids, keyboard behaviour and saved positions as before, so minimized state and pop-out positions carry over.
- **Entries come from the modules.** Modules add their own buttons through `ag-dock/1` (`register`, `unregister`, `list`, `onChange`). Until a module does, a built-in table covers the Ashen Gate modules by name, so the docks are complete on day one. A real registration replaces the built-in entry live.
- **All the player-screen settings move with the dock.** Sidebar tabs players keep (Keep everything, Keep Chat only, checklist), start with the sidebar collapsed, auto-collapse of chat and Settings, hide the players list, hide Region Controls and Journal Notes, scene-control cleaning and docking under the dock, pulling the scene navigation left, and hiding the Actors sidebar launchers while the dock shows. Same defaults and behaviour.
- **Exactly one dock.** General Manager 0.108.0 stands down when the Dock is active. With an older General Manager the Dock stays idle and says so in its settings. If the Dock fails to start, Foundry is shown as it is.
- **Settings are copied, never moved.** On the first GM load the Dock copies General Manager's dock settings into its own (same names), only ever reading General Manager. Players see their dock and hidden tabs at once, even before a GM has logged in. A malformed stored value reads as the default and is reported, not repaired. Maintenance… shows the preview and can copy again.
- **Dock settings window.** Configure Settings → Module Settings → Ashen Gate | Dock → Dock settings…, or `api.open()`. Two tabs, Player Dock and GM Dock; Customize is part of the GM Dock tab. Save Changes, Cancel and an unsaved-changes guard.
- **Every window button is a toggle** (both docks, built-in and registered entries alike): the first click opens the window, the second closes it, and the button shows a pressed state while it is open, kept in step when the window is closed with its own X. No change is needed in the other modules. This fixes the GM dock's module buttons, which only re-opened their window on a second click.
- GM-only methods (`open`, `customize`, `setup.*`, `migration.*`) refuse a player.
