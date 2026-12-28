## 0.36.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **Wording.** The importer fold is called "Import quests…" (it was "Advanced: import here, or use General Manager"), in the list and in Help.

## 0.36.0 — 2026-12-12

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, a short **Getting started** comes first, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.
- **Individual quests reach players who are offline.** A quest you publish or advance for a character between sessions is now shared with that character's player even when they are not connected, along with their Character notes. Before, it stayed hidden from them until something else changed. Quests shared before this fix are re-shared automatically when the GM loads the world.
- **Blocked updates show in the import preview.** When a re-import (update) would drop or rename an objective that already has progress in this world, the preview now says the quest is blocked and will not update, and names the objective. The quest and its progress are kept as they are, as before; put the objective back in the file or clear its progress first.

## 0.35.1 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.35.0 — 2026-11-09

- **Remove an objective (GM).** Each step in a quest's Objectives has a **Remove** button. It asks first; the step and its progress go when you **Save Changes**, and **Cancel** puts it back. A quest always keeps at least one objective.

## 0.34.0 — 2026-11-09

- **Fold a quest in the objectives overlay.** Click a quest's name in the Tracked objectives overlay to hide its objectives; while folded it shows how many are done. Click again to open it. Each person's overlay remembers which quests they folded.

## 0.33.15 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.33.14 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.33.13 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.33.12 — 2026-11-06

The player dock's tracked-objectives button is named **Objectives** (it was "Objectives overlay"). It matches Dock 0.2.14. The Quest Log's own **Show objectives overlay** toolbar button is unchanged. No settings or saved data change.

## 0.33.11 — 2026-11-06

UI pass.

- **Reveal / Hide moved into a row menu.** On Party and Individual, a hidden quest's **Reveal to players** wrapped over two lines in the narrow list. Each row now ends with a **More actions** button (three dots, GM only) that opens a short menu holding **Hide from players** or **Reveal to players**. The button names its quest for screen readers, Escape closes the menu, and focus stays on the dots after any redraw; the list keeps its scroll place. Permissions and behaviour of Hide / Reveal are unchanged (GM only, refused in the data layer for anyone else). The embedded list no longer shows the button, which did nothing there.
- **One tracker setting.** GM Setup had two near-identical checkboxes. They are now one: **Open the tracked-objectives window on players' screens when the GM shows or reveals a quest**. Saved data is not rewritten: the new setting (`openTracker`) is empty until you press Save Changes in GM Setup, and until then it reads the two older settings (`showOpensWindow`, `openForPlayers`) and is on if either is on. Because Show was on by default and Reveal off, a world that never touched either will now also pop the window on a reveal; untick the box and save to turn both off. The older settings stay registered and are never written.

## 0.33.11 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change. The Journal keeps its inner width wrapper; the kit now names its window container, so Back to list follows the window width either way.

## 0.33.9 — 2026-11-06

UI pass: the GM Quests list and the Journal. No settings or saved data change.

- **Quests list:** the status badge ("Hidden", "Active"...) was cut off at the right edge of a narrow list column. Each quest line now shrinks to the column, so the title gives way (with its ellipsis) and the status stays whole.
- **Quests toolbar:** one row again at the default window size. **Collapse all groups** and **Expand all groups** are icon buttons (with a label and tooltip) beside Group and Sort, so **New quest** and the count stay on the same row.
- **Journal:** the **Back to list** button showed while the session list and the page were still side by side. It now appears only when the window is narrow enough to stack them.
- Inline code is no smaller than 13 px.

## 0.33.8 — 2026-11-06

The player dock's tracked-objectives button is named **Objectives overlay** (it was "Quest Log", the same name as the button that opens the Quest Log window). It matches Dock 0.2.10. No settings or saved data change.

## 0.33.7 — 2026-11-06

**Faster Quests tab and import preview.** Drawing the GM quest list, typing in its search box and previewing an import no longer scan every Item in the world once per reward.

- **Measured** (mocked, 250 quests with 3 item rewards each, 2,000 world Items): drawing the list takes 16.7 ms instead of 3.1 ms, about 5 times faster. The more Items the world has, the bigger the difference.
- **Unchanged:** the same reward names, and the same rule for which Item a reward id means (an active Item bound to that id; none or several means "no Item yet"). A new test compares the one-pass lookup with the old per-id one for retired, superseded, archived, duplicate and invalid ids.
- Tests are mocked Foundry. Check in Forge: open Quests, type in the search box with quests that have item rewards; the cards should follow your typing without a pause.

## 0.33.6 — 2026-11-06

**A GM can open a Hidden quest from a quest link.** Clicking a quest link in Codex (or any module that opens a quest here) showed "That quest is not available in your Quest Log" for a quest that is still Hidden, because only quests with a player view could be opened.

- **Now:** for the GM, a link to a quest that has no player view yet opens the Quests tab with that quest selected, the same record the GM Quests tab lists. A quest that exists in the Quest Log still opens where it did before.
- **Players:** unchanged. A player is only ever taken to a quest they may already see; a Hidden or draft quest still answers "not available", decided in the Quest Log's API, not by hiding a button.
- Tests are mocked Foundry. Check in Forge: as the GM, click a quest link to a Hidden quest in Codex (a Location's Quests list): Quest Log opens on the Quests tab with it selected. As a player, the same link still says it is not available.

## 0.33.5 — 2026-11-05

Housekeeping only: no setting, saved data, window or API behaviour changes.

- Removed unused code: the unhandled-by-any-button `save-source` and `save-state` aliases (Save Changes is `save-quest`), `importSources`, `CARD_STATES`, `isArchived`, an unused store constant and unused imports.
- Removed unused styles (`.agq-filters`, `.agq-mono`, `.agq-objctls`, `.agq-objctl`, `.agq-jside__archived`).
- Tests are mocked Foundry. Check in Forge: GM → Quest Log: edit a quest and Save Changes; filters, bulk actions, the Bounty Board and the Journal look and work as before.

## 0.33.4 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.33.3 — 2026-11-03

Registers its own entry with the Ashen Gate | Dock.

- **Added:** when the Dock module is on, this module now registers Quest Log and the quest tracker with it through `ag-dock/1` (label, icon, group, order and who sees it are the same as the Dock's built-in table, so the docks look exactly as before). It registers when the Dock starts and, if the Dock is already running, at ready.
- **Unchanged:** with the Dock missing, off, or on another contract, nothing happens and nothing can throw; the module opens from its own launcher as always. No settings, saved data or windows change.

## 0.33.2 — 2026-11-03

**Game Journal socket messages are addressed.** No data, settings, API or window changes.

- **Requests go to the connected GM clients only, the receipt to the requester only.** A player's New session or Rename session request (`journal-request`) and the GM's answer (`journal-receipt`, which carries the new session id) used to reach every connected client. Both are now sent with Foundry's `recipients` option, and nothing is sent when there is nobody to send it to. With no GM connected the existing "A GM must be connected..." message stays.
- **Receivers check the sender.** A receipt is accepted only when Foundry names a GM as its sender; a request is accepted only when its sender is the user it names (a missing sender is refused).
- `show-quest` (Show to Players) was already addressed and is unchanged. No other message is sent.
- Tests are mocked sockets and users; they prove the addressing and the sender checks in code, not what The Forge's socket delivers.

## 0.33.1 — 2026-11-03

**NPC links follow the move to People.** The NPC Codex moved from General Manager to Codex's **People**, so the quest giver picker now lists people from People (in Codex).

- **Quest giver picker.** Reads `api.people.list()` first (the role shown beside a name comes from the person's Role field). If People is not available it falls back to Manager's `api.codex.list()`, but only when that returns a list; Manager's forwarder answers a message object when Codex is missing, which is treated as unavailable and never throws. When neither is available the giver link stays read-only, as before, and the note now reads "People (in Codex) is not available, so this link is kept as it is."
- No saved data, API or behaviour changes otherwise.
- Tests are mocked Foundry. Check in Forge: open a quest, Links, and open the Quest giver picker.

## 0.33.0 — 2026-11-03

**Bounty Board.** A new **Bounty Board** tab, for players and the GM, where the GM pins quests, work orders and contracts as postings (hunts, deliveries, crafting orders and the like).

- **Pin, don't reveal.** The GM pins any quest, order or contract with **Post to board** at the top of its editor, or ticks several and uses **Post to board…** in the bulk bar. Pinning never reveals the quest. Players get a posting **card** only: title, short pitch, poster, difficulty, expiry note, reward summary, tags and a state word (Open, Accepted, Completed or Failed). Objectives, notes, locations and the GM source are never on a card. Drafts, GM-only definitions and archived quests cannot be posted; archiving, deleting or unpinning a quest removes its card at once.
- **Posting fields** (all optional, kept on the quest's play state as `board`): board title, pitch (plain text; a blank line starts a paragraph, `**bold**` and `*italic*` work), poster, difficulty or level, reward summary, up to six tags, expiry note (text only, nothing expires by itself) and the order. Empty fields use the quest's own title, its public description (only once players can already see the quest) and the item rewards set to *Shown*; the private outcome notes are never used. The tags you use are remembered as suggestions.
- **Player view.** Cards grouped by first tag in folds (open or closed is remembered), a search, and per card **Accept posting** and **Open quest**. Accepting adds the quest to your own tracked list through the existing tracking and remembers the acceptance for you; it needs Player Access (or being a Test player). A quest the GM has not revealed stays unreadable: its card shows "Accepted" and the details appear in your tracker once the GM reveals it, under the usual reveal rules.
- **GM view.** Every posting with its state and who accepted, search plus tag and state filters, an editor beside the list (**Save posting**, Cancel, Unsaved changes guard), **Move up** / **Move down** buttons (keyboard reachable; announced; offered while the list is unfiltered), **Unpin** (the text is kept for next time) and **Reveal to players** for a posted quest that is still hidden.
- **API `ag-bounty-board/1`** at `api.board` (feature-detect it): GM only `list`, `pin`, `unpin`, `update`, `reorder`, `tags`; players `mine` and `accept`. Player reads are named-field cards (`questId`, `kind`, `title`, `pitch`, `poster`, `reward`, `tags`, `difficulty`, `expiry`, `order`, `state`, `scope`, `actorId`, plus `status`, `accepted`, `canOpen`), and the GM checks are in the API, not only in the buttons.
- **Saved data:** new and optional, no migration. A card is a small Journal under **Ashen Gate / Quests / Quest Board** (Observer for players, like a quest's view); a posting is `state.board` on the quest; a player's acceptances are the User flag `board`; the tag list is the world setting `boardTags`. Nothing existing is rewritten. Export JSON (definitions only) does not carry postings; the backup that Delete… downloads carries them under `states`; importing a quest again never touches its posting.
- Tests are mocked Foundry. Check in Forge: see the README, *Bounty Board*.

## 0.32.1 — 2026-11-03

**The Locations module is now called Codex.** Wording only; no behaviour change.

- The Links section's message when the module is off now reads "Ashen Gate | Codex is not active, so these links are kept as they are."; opening a location from a quest without it says "Codex is not active."; Help and README name Codex.
- **Unchanged on purpose:** the quest's own "Locations" and "Locations shown to players" link fields and the Locations heading on a quest card name the linked records (the data kind), not the module.
- Saved data: none; no migration. Tests are mocked Foundry. Check in Forge: with Codex disabled, open a quest > Links: the greyed location fields say "Ashen Gate | Codex is not active".

## 0.32.0 — 2026-11-01

**New: Test players.** The Quest Log launcher, window, tracker, Game Journal and objective lookups treat a Test player as if Player Access were on. "Show to players" from the GM still needs Player Access on for the world. Which users count is set in General Manager > GM Setup > General > Test players; real players still follow this module's Player Access setting, GM-only actions stay GM-only, and document permissions are unchanged.

- Reads only the world setting `ashen-gate-manager.testPlayers` (never Manager code) through the shared `ag-test-players.mjs`; no Manager, an unregistered setting or a malformed value counts as no Test players. No saved data changes.
- Check in Forge: with Player Access off here, log in as the Test player in a second browser and confirm the launcher appears; a normal player must not see it.

## 0.31.0 — 2026-10-30

- **`api.exportSource()`** (GM only, refused for players): returns the package the **Export JSON** button downloads (`schema_version` `ag-quest-source/0.1`, every quest, order and contract, definitions only, no play state). The button now calls the same function, so there is one code path. General Manager's *Back up world now…* uses it for `quests.json`. Feature-detect it (`typeof api.exportSource === 'function'`). Nothing saved is changed.

## 0.30.0 — 2026-10-29

A quest reveal now pops the small tracker on players' screens, not the whole Quest Log, and the GM can hide a quest again with one click.

- **Reveal / Show to Players open the tracker, not the Quest Log.** On a player's screen, a quest revealed by Show to Players (or, with the GM Setup switch on, by a normal reveal) no longer opens or switches the Quest Log window and never takes focus; a Quest Log that is already open is only refreshed. The *Tracked objectives* window pops (or is refreshed and brought to the front) instead:
  - A player who tracks nothing they can see gets the revealed quest tracked (their own tracked list only).
  - A player who already tracks something keeps that choice: the tracker pops showing it, and the usual notification names the new quest.
  - A quest with no revealed objective, and nothing else to show, gives the notification only. A player who may not see the quest gets nothing.
  - The tracker's saved Show/Hide choice is not changed by a reveal; it closes again with its own Hide button or when it has nothing left to show.
- **Open Quest Log** icon button in the tracker's header (aria-label and tooltip), beside the existing fade and Hide controls.
- **Hide from players / Reveal to players** on every Party and Individual row (GM only; text and icon, no confirmation, focus stays on the button). Hiding reuses the existing reveal state: a reveal-gated quest only has Revealed cleared; a player-visible one is set to Hidden and remembers its status (`statusBeforeHide`), which Reveal puts back. Nothing is deleted; status, progress, notes and reveals are kept. Players lose it from their lists, tracker (it drops out without error), API and exports. Hidden quests stay in the GM's rows marked *Hidden from players*. Reveal to players runs the same reveal-and-show path as above. An Individual quest is only ever visible to that character's players, so hiding it hides it from them only.
- GM Setup wording now says "tracker" for the two Players' screens switches; the settings and defaults are unchanged. No saved data is migrated (one optional state field, `statusBeforeHide`, is written only when hiding a player-visible quest).
- Tests use mocked Foundry; they prove the logic and wiring, not the live windows.

## 0.29.0 — 2026-10-28

New: **select several quests, then Archive or Delete them together** (GM only), for trimming quests that arrived from a pack you have since moved to the reserve.

- The **Quests** list already had tick boxes and **Select all N shown**. The Filters row now also has **Source pack** and **Id starts with** (for example `QUEST-FRONTIER-`; the only place an id is typed), plus the existing Type, Status (the Active, Hidden, … views), Location and Region. Select all shown takes exactly what the list shows.
- **Archive…** shows which quests it will archive and who loses them, then takes them off the list and away from players, as if Hidden. Status, progress, notes and rewards are kept. **Undo** shows for 30 seconds. The new **Archived** view (with a count, beside Contracts) lists them; **Restore…** brings them back exactly as they were, and they reappear for players only if they were revealed and not Hidden.
- **Delete…** is permanent: a preview, a one-click JSON backup of exactly those quests (the Export JSON format, with their play state under `states`; Import JSON reads it), then **Delete N quests** (red; Cancel is the default). A quest that still has assignments is left alone and listed. Character notes go to the GM archive as before. Locations and other modules that still name a deleted or archived quest ignore the link.
- Archiving or deleting the quest open in the editor with unsaved changes is refused until you save or cancel. An import never changes play state, so an archived quest stays archived when Manager imports it again; only Restore brings it back.
- API (GM only, refused for players in the data layer): `previewBulk`, `archiveQuests(ids, {source, reason})` → `{archived, alreadyArchived, skipped: [{id, reason}], …}`, `restoreQuests(ids, {source})` → `{restored, skipped}`, `deleteQuests(ids)` → `{done, failed, skipped, backup}`, `idsWithPrefix`, `countArchived`. `listQuests()` leaves archived quests out unless `{includeArchived: true}`. General Manager's sync uses archiveQuests / restoreQuests.
- Also: a test that read the private sandbox files now skips unless all three files are present.
- Tests use mocked Foundry; they do not render the real window.

## 0.28.0 — 2026-10-28

Show to Players: a GM button that opens a quest on everyone else's screen.

- **Show to Players** sits at the top of a quest's editor, beside Delete quest. It opens that quest in the Quest Log on every other connected player's client that may see it, and tells you "Shown to N players". A character-only quest reaches only the players who own that character.
- **Not visible yet?** You are asked **Reveal it, then show it?** (button **Reveal and show**). The confirmation says what changes (marked Revealed; a Hidden quest becomes Available). Cancel changes nothing. Drafts and GM-only definitions are refused and never revealed this way.
- **On the player's screen** the one Quest Log window switches to the quest instead of stacking, does not take the cursor from a field they are typing in, and ignores repeats within 1.5 seconds. If they are typing in the Quest Log itself, or the setting below is off, they get a notification instead.
- **New GM Setup setting, Players' screens:** "Players' windows open automatically when the GM shows a quest" (world setting, on by default; off means a notification only). Saved with Save Changes.
- **Permissions:** the GM button and send are GM-only. The socket message is just a type and the opaque id of the quest's published view (no name, id, objectives, rewards or notes), sent only to connected players who may see that view, on the Quest Log's existing socket channel. Each receiving client ignores it unless the sender is a GM, then re-checks Player Access and its own permission to the quest; if either fails, nothing opens and no error shows.
- No saved data changes. Tests use mocked Foundry; they prove the logic and wiring, not the live socket, windows or focus. Check in Forge with two browsers: see the PR.

## 0.27.2 — 2026-10-26

Narrow-window fixes (shared kit 2.4.0).

- **A narrow window no longer scrolls a list inside the page.** When the list and the editor stack, the list takes its natural height and the window scrolls once. Side by side (wider windows) the list and the editor keep their own scroll.
- The Quest Log remembers where you were scrolled in that single scroll area when the window redraws.
- **Stacked list and editor: picking a row brings the editor into view.** In a narrow window, picking a row (or creating a new one) scrolls to the editor or reading pane and moves focus to its heading, and a **Back to list** button at its top (shown only while stacked) scrolls back to the selected row and focuses it. Wide windows are unchanged; scrolling is instant under reduced motion.
- **Tab rows that scroll sideways now show it.** When tabs are cut off at the edge of a narrow window, that edge fades out, and the selected tab is scrolled into view when the window opens (before, the last tabs, such as GM Setup, could be hidden with no sign that more existed). Arrow keys and Tab bring a hidden tab into view. Nothing animates.
- No change to saved data. Check in Forge: Quest Log > Quests with the window about 600 px wide or less: the quest list is full length with no scroll box of its own, and the editor follows it.

## 0.27.1 — 2026-10-26

Fix: the objective rows in the quest editor ran off the right edge when the window was a little narrower than its default.

- **Why:** each objective row (Key, Objective, Shown, Progress, Revealed) wanted about 41rem, but the editor sits beside the quest list, so between a window width of about 640 and 880px the editor scrolled sideways and Progress and Revealed were cut off. The row now wraps onto a second line from 60rem of window width and into one column from 40rem, as before. Measured in a headless browser at 500, 640, 700, 800, 900, 940, 1000 and 1200px: no sideways scroll at any of them.
- README: the held reward copies folder is **Ashen Gate / Backups / Quest Rewards** (it still said the old name). The module description no longer uses internal terms.
- Presentation only: no saved data changes. Check in Forge: GM > Quests > open a quest > Objectives, then drag the window narrower; nothing scrolls sideways.

## 0.27.0 — 2026-10-26

Held reward copies (GM-only Items made when a reward is dropped from a character) now sit in **Ashen Gate / Backups / Quest Rewards** instead of a second top-level Item folder. On the first GM login after updating, Quest Log moves its own held copies from **Ashen Gate Rewards (Quest Log)**; anything you filed elsewhere stays. Quest journals stay in **Ashen Gate / Quests**, now looked up with the shared race-safe folder helper. Nothing is deleted and no ownership or permission changes.

## 0.26.0 — 2026-10-26

GM Quests list: every quest is one line, like the Character Hub's rows.

- **Why:** each quest was a card of three to five wrapped lines (about 163px each in the 18rem list column), so 36 quests were about 5,900px of scrolling and about four cards were on screen. Now each is one 32px line: 36 quests are about 1,200px.
- **One line, always.** Always shown: the pick box, the title (a long one ends in an ellipsis; the tooltip has the full title, location and giver) and the status. As the list column widens a row adds progress (18rem), visibility (20rem), kind and level (28rem), the progress bar and location (36rem), giver (46rem) and last change (54rem). The list is a container, so the same steps apply in the stacked narrow layout.
- **Nothing is lost.** The chevron at the end of each row opens, in place and without a redraw, the full title and every fact: kind, level, visibility (as words), location, giver or source, audience, tags, rewards and last change. Pick, select (the whole row), bulk actions, group folds, sort and filters work as before. Group headers stay pinned while a group scrolls.
- Presentation only: no quest data, flags or settings change. Player tabs (Party, Individual) are unchanged. Tests use mocked Foundry and prove markup and CSS text; the widths were checked in a real browser with 36 quests.

## 0.25.1 — 2026-10-26

The Quest Log ignores Manager bulk writes (Sync, Import) while they run and redraws once when they finish. No change to saved data.

## 0.25.0 — 2026-10-25

`api.supersedeIds` for General Manager's `supersedes`.

- **`api.supersedeIds({OLD_ID: 'NEW_ID'}, {dryRun})`** (GM only, safe to run again): a quest, order or contract that named an old id (its giver, issuing faction or any typed link) names the new one, and the remembered link name moves with it. Progress and reveal state are untouched. Quest, Order and Contract ids are not re-keyed. General Manager calls it when you apply a package; nothing happens by itself.
- Saved data: no migration. Tested with mocked data only (logic, not the live Forge UI).

## 0.24.0 — 2026-10-25

One session number, starting at 0, that the GM can edit; and no hidden journal menu.
- **Sessions start at 0.** A new journal's first session is *Session 0*, then one more than the highest.
- **Edit the number.** The GM's pencil beside a session now has **Session number** (a whole number, 0 or more). Two sessions may share a number: the GM is asked first and can keep editing. Players never see the field and the store refuses a number from them (also over the socket).
- **Next session number…** (GM, in the session list) sets the number the next *New session* uses, once; leave it alone to use the highest plus one.
- **One number everywhere.** The page title, the session list and the Journal entry name all use it; a name that is only a number ("Session 0") follows the number, so it can no longer read "Session 2 - Session 0". The list no longer repeats the number on a second line.
- **Export is one button** with every export under it. **Rename** is gone (use the pencil). **Archive session**, **Restore session** and **Delete session** are plain buttons next to Export, GM only (still refused by the store for anyone else). **Show archived sessions** is a visible toggle in the session list. Delete still asks "Delete <session>?" with a danger button that is never the default.
- Saved data: nothing is renumbered. A session saved with a counter that disagrees with a name like "Session 0" (for example number 2, named Session 0) shows the name's number; nothing is written until the GM opens the pencil and saves, which stores that number once (re-running changes nothing). Ids (`SESSION-nnn`) never change. New setting `nextSessionNumber` (world, empty by default).

## 0.23.0 — 2026-10-24

Pick links by name; IDs are made for you.
- **The permanent ID is made from the title.** A new quest, work order or contract gets `QUEST-`, `ORDER-` or `CONTRACT-` plus its title, with `-2`, `-3`... added if that is taken. It never changes after creation, so renaming the quest leaves it alone. You no longer type it. It shows read-only in *Details (IDs)*; a new quest also has *Advanced: set ID (optional)*, checked for prefix, characters and that it is not already used.
- **New *Links* section.** Quest giver (NPC), Faction, Locations, Locations shown to players and Prerequisite quests are searchable pickers that list records by name (with a type hint, grouped, and a clear *None*). The Quest giver, Faction and Prerequisite links are saved as typed references, Locations in the quest's location list, and *Shown to players* in the quest's campaign state, exactly where those links were kept before.
- **Broken links say so.** A linked record that no longer exists shows *Missing: <last known name>* with *Replace...* and *Remove*, never an ID. If the partner module (Locations, General Manager, Renown) is off, its links are kept and shown read-only.
- **Details (IDs)** no longer holds the location ID text boxes; use *Links*.
- Saved data: no change to quests already saved; their IDs and links keep working. The quest's campaign state gains an optional `linkNames` (last known names). No migration.

## 0.22.2 — 2026-10-24

The Journal's top is two slim rows, so the page gets the room.
- **Row 1: title and where you are.** *Session 2 - Market day* with the date and subtitle on the line under it, then **Whose journal** (or My journal / Party journal for players) and **More…**.
- **Row 2: the formatting toolbar** (with Auto format…). The rows of buttons that sat above it are gone.
- **More… menu** holds the less-used actions, each under its same label: **Export Journal** (greyed with its reason when no player journal is picked), **Export Group Journal**, **Export GM Journal** and **Export This Session** (GM), **Rename session…**, **Show archived sessions** (GM, was a checkbox in the session list), **Archive session** / **Restore session** and **Delete session…** (GM). Players see only the exports (and Rename for a session they started); the GM-only items are not drawn for them, and the store still refuses them. Keyboard: Enter, Space or Down opens it; Up, Down, Home and End move; Escape closes and returns to **More…**; Tab leaves; choosing an item returns to **More…**, also after the window redraws.
- On a 900 by 700 window the area above the page went from about 240 px (GM) and 161 px (player) to about 97 px. Measured on the real markup and styles in a scratch page, not in Foundry.
- Unchanged: the session list on the left, Save / Discard in the pinned footer, the unsaved-changes rules, GM-only notes.
- Saved data: no change; no migration.

## 0.22.1 — 2026-10-24

Fix: the Journal's first block was a quote, and Quote nested quotes.
- **Quote is a real toggle.** With the cursor or selection in a quote, **Quote** takes the quote off (every level, so a quote inside a quote comes off in one press) and keeps all the text. Otherwise it puts every paragraph, list or heading the selection touches into **one** quote. It no longer nests a second quote.
- **An empty page starts as a normal paragraph.** Clicking into an empty journal page now puts the cursor in a plain paragraph, so the first thing typed is ordinary text (before, text typed into an empty page sat outside any block, and an empty quote left on a page stayed a quote). If you click away having typed nothing, the page goes back to empty and nothing is saved. A page that holds only an empty quote is now treated as an empty page.
- **Text typed outside any block** gets a normal paragraph.
- **Remove quote formatting** (toolbar, shown only when the page's first block is a quote) takes the quote off that first block of an existing page after you confirm. Its words stay as ordinary paragraphs; **Undo auto format** puts it back, and it is an unsaved change until you save (Discard changes works too). Only the first block is touched, and running it again changes nothing.
- **Auto format** offers the same as an explicit checkbox, **Un-quote the first block**, off by default, in its preview when the first block is a quote. Nothing is un-quoted unless ticked.
- **Markdown** export writes paragraphs inside a quote as one quoted block.
- Saved data: no change; no migration. Existing quotes with words in them are never changed unless you choose Remove quote formatting.


## 0.22.0 — 2026-10-24

GM Quests list: group headers fold.
- **Collapsible groups.** Each header under *Group by* (Status, Location, Type, Level, Region, Giver) is now a fold with the quest count in it: click it, or press Enter or Space on it, to open or close the group. *No grouping* stays one flat list.
- **Collapse all / Expand all** sit in the toolbar next to *Sort*. They are off with *No grouping*, with nothing to fold, and while a search or filter is on.
- **Filters keep every match visible.** While a search or any filter (Type, Location, Level, Region, Giver, Visible) is on, the groups that still have quests are open; this is not saved, and groups with no matches stay hidden as before. Clear the search and your own open and closed choices come back.
- **Remembered per user, per Group by choice.** Opening or closing a group is saved for you only, separately for each way of grouping. With more than 12 quests in all, groups start closed (except the one holding the quest you have open); with 12 or fewer they start open.
- Picking a quest, the editor beside the list, scroll place and keyboard focus behave as before.
- Saved data: no change to quests or settings; the open/closed choices are browser-only UI memory. No migration.

## 0.21.1 — 2026-10-24

- **Ids are out of the Quest Log's screens.** Quest cards no longer show a `QUEST-…` line, *Sort* has no *ID* choice, the item rewards table and the Give rewards panel no longer print an item's id (an item that can't be found reads *Item not found*), assignments read *Assignment 1, 2…*, and messages, confirmations and tooltips name quests and items, never ids. A quest with no title reads *Untitled quest*, a location the Locations module can't name reads *Unnamed location*, and an unknown character reads *Unknown character*. Search still finds a quest by its id.
- **Details (IDs) fold in the quest editor.** Permanent ID (with *Copy ID*), related location IDs and public location IDs moved there, closed by default. The source JSON fold still shows everything.
- **Machine wording.** Quest Log printed no relation names; an assignment's execution status now reads as words (*Pending*), and tests now also check that players see no snake_case or status tokens.
- **Import messages** shown in Quest Log's *Import JSON…* and error pop-ups use quest names in place of ids. The importer API's own warning text is unchanged.
- Saved data: no change; no migration.
## 0.21.0 — 2026-10-24

Export a whole journal in one file (Journal tab).
- **Export Journal.** Downloads every session of the player journal you are looking at as one Markdown file, with each session's number, name and date as a heading, oldest first. A player gets it on their own journal (*My journal*); the GM gets it on the player journal picked under *Whose journal*. On the party journal it is switched off and says why (hover, and a line under the buttons).
- **Export Group Journal.** The party journal of every session in one file. Anyone who can read the party journal can export it.
- **Export GM Journal.** (GM only.) Your GM-only notes from every session in one file. The button is not drawn for players, and the API refuses a player (`api.journal.exportJournal('gm')`); it is not a socket request, so no message carries page text.
- Each button asks first and says what it covers: for the GM that is every session including archived ones; a player gets the sessions they can see (archived sessions are hidden from players, so they are not exported). Files are named `<world>-player-<name>-journal-YYYY-MM-DD.md`, `<world>-group-journal-...` and `<world>-gm-journal-...`. Nobody can export a page they cannot read, and the Markdown is the same as before (a heading inside a page sits two levels lower under its session heading).
- **Renamed: Export Markdown is now Export This Session** (GM), so it is not confused with the new buttons. It still downloads only the open session with the party journal and every player's journal. `api.journal.exportMarkdown` is unchanged.
- Saved data: no change; no migration. New API call `api.journal.exportJournal(kind, {userId})`.

## 0.20.0 — 2026-10-24

The Game Journal (Journal tab), a focused pass.
- **More formatting.** The toolbar adds Strikethrough, Highlight, Title heading (H1), Quote and Divider next to Bold, Italic, Underline, Heading, Subheading, Normal text and the two lists. Pages store `hr` and `mark` as well as the earlier tags (still no attributes, links, images or scripts); Export Markdown writes a divider as `---` and keeps highlighted text as plain text.
- **Auto format…** (in the toolbar) tidies pasted or typed text: extra and trailing spaces and blank lines, bullet lines (• - * –) and `1.` / `2)` numbered lines into real lists, spacing around commas and full stops, and a lone `Title:` or ALL CAPS line into a heading (only plain text standing alone with something after it). It lists what it will change and waits for **Apply auto format**; **Undo auto format** puts the text back, and the page is an ordinary unsaved change until saved (Discard changes works too). It never changes a word: if the letters differ at all, it changes nothing. Existing headings, lists, quotes and dividers are left as they are.
- **GM-only notes.** On the party journal the GM gets a *GM-only notes* section under the book that players cannot see. It is its own page (`NONE` for every player in Foundry) and Quest Log's journal API refuses it to players for read, write, search and listing; Export Markdown leaves it out unless the GM asks (`exportMarkdown(id, {includeGmNotes: true})`). No socket message carries page text.
- **Date.** Renaming a session (pencil) shows a **Date** field for the GM. It starts as the day the session began; change it to the day you played, or clear it to go back to automatic. Players can still rename but not change the date. The date shows under the session title and in the session list.
- **Session number.** The title at the top of the journal reads *Session 3 - Market day*. A session still named *Session 3* shows just that.
- **Delete from the archive.** An archived session now has **Delete session…** (GM only): *Delete <session>?* then **Delete session**, with Cancel as the default. It removes the session's party journal, GM-only notes and every player's journal for good; a session must be archived first. A player's call is refused in the API, and it is not a socket request at all (`api.journal.remove(id)`).
- **Fix: a block at the top of the session list.** *New session* used to open the Name and Subtitle form by itself at the top of the list (the indented block above the other sessions). It now opens the new session on its own page; use the pencil to name it.
- Saved data: new optional `date` on a session record (absent means automatic) and a GM-only notes page per session. Sessions made before this get the page the next time the GM's client is ready (Quest Log adds it once; running it again adds nothing). Existing entries and pages are not rewritten.

## 0.19.2 — 2026-10-23

- **Fix: no raw id in a vanished Location filter.** When the Location picked in *Filters (n)* no longer matches any quest, the select now reads the location's name (or *a location that no longer matches* if it can't be found) followed by *(none now)*, not its `LOC-…` id.
- Saved data: no change; no migration.

## 0.19.1 — 2026-10-23

- **Fix: a filter whose value has gone.** If the Level, Region, Giver or Location you picked in *Filters (n)* is no longer in the list (say the only level-5 quest changed), the select now keeps it, marked *(none now)*, instead of showing *Any level* while the filter was still applied and counted. Pick *Any…* or *Clear filters* to drop it.
- **Fix: givers that read alike.** Two givers whose ids differ only by kind (an NPC and a faction both called Warden) are now two entries in the Giver filter and group, told apart as *Warden (Npc)* and *Warden (Faction)*, instead of merging into one.
- Saved data: no change; no migration.

## 0.19.0 — 2026-10-23

The Quests list at the size of a real campaign (about 90 quests, work orders and contracts).
- **Group, sort and filter by level and region.** *Group* and *Sort* gain **Level**; *Group* gains **Region**. **Filters (n)** now has Level, Region and Giver next to Type, Location and Visibility. The level comes from the quest file's `recommended_level`; the region from the quest's locations, when Ashen Gate | Locations is active (without it the list works as before, with no region groups). Quests without a level or region go last under *No level* / *No region*.
- **Kind of quest on the card.** The type badge now reads *Quest · Exploration*, *Order · Crafting*, *Contract · Escort* (the quest file's `quest_type`, the work order domain or `contract_type`), and a *Level n* badge shows when the quest has one. Search also finds the kind, level (*level 4*) and region.
- **Givers by name.** A giver set by id (`NPC-HALE-MARROW`) shows as *Hale Marrow* on cards and in the Giver group and filter; searching for the id still works.
- The Quest Log's importer takes the sandbox quest, work order and contract files (S03, S07, S12) with no errors.
- Saved data: no change; no migration.

## 0.18.2 — 2026-10-23

- **Fix: recipes and materials as quest rewards.** A quest file's `outcomes.item_rewards[].item_id` can now be a recipe (`REC-*`) or material (`MAT-*`) id as well as an `ITEM-*` id. Before, a learnable recipe reward stopped the import with "item_id must be an ITEM-* id."; the message is now "item_id must be an ITEM-*, REC-* or MAT-* id." Uuids, duplicates and other prefixes (`PERK-*`, `PROF-*` …) are still refused.
- The reward finds the recipe or material Item General Manager imported, by that id. *Give rewards* copies it to each character with its source intact, so a recipe shows under *Recipes to learn* in the Profession Ledger and Learn works on it. Players still see only name, picture and quantity.
- `node scripts/validate-content.mjs` uses the same rule, and drops the "must be imported as an Item" note when the recipe or material is defined beside the quest file.
- Saved data: no change; no migration.

## 0.18.1 — 2026-10-23

- **Fix: Type change on a new quest.** Choosing *Work Order* in a new, unsaved quest now shows the *Work order domain* list straight away (Crafting picked, as before), and the first *Create quest* saves the domain you chose. Switching back to Quest or to Contract hides it again. Title, description and everything else you typed stay, the editor still says *Unsaved changes*, and focus stays on Type.
- The Permanent ID follows the Type while it still starts with the old prefix (`QUEST-BELLOWS` becomes `ORDER-BELLOWS`), so the ID and Type agree when you save.
- Saved data: no change; no migration.

## 0.18.0 — 2026-10-22

- **Creative Work Orders.** A Work Order (`ORDER-*`) can now have the domain *Creative* as well as *Crafting* and *Production*, for Artistry commissions such as composing a ballad or painting a portrait. The quest editor's *Work order domain* list offers Creative; new orders still start on Crafting.
- An order with no domain, or one the Quest Log doesn't know, is still refused, now with "Work Order requires a crafting, production or creative domain."
- Saved data: no change; no migration.

## 0.17.0 — 2026-10-22

UI cleanup from the October UI audit. Nothing about quests, journals or saved data changes; no migration.
- **One name: Quest Log.** Module title, Actors-sidebar launcher (was *Quests*), window, Help and embed all say Quest Log. The module id stays `ashen-gate-quest-manager`.
- **Header** shows only the version and Help (no subtitle). **Show objectives overlay** moved to the right end of the Party and Individual toolbar, and out of GM Setup.
- **Party and Individual** have one full-width toolbar like the Quests tab: search, status, count, overlay toggle. Individual picks its character in the toolbar; Party picks whose notes to show in the *Character notes* heading.
- **Location links** in a quest (and in the Character Hub embed) are real buttons: Tab reaches them, Enter opens the location.
- **Quests tab toolbar** is one row: search, **Filters (n)** (opens a second row with type, location and visibility, plus Clear filters), group, sort, count, **New quest**. Ticking quests shows the bulk actions as a full-width row above the list instead of inside the list column.
- **Import / Export** moved to *Advanced: import here, or use General Manager* at the end of the list. *Import JSON…* now shows what the file adds and asks *Import N quests?* before writing; quests already in the world are kept as they are (as with General Manager's importer).
- **Quest editor:** sections are the kit's folds. Only Basics, Audience and Objectives start open (your own open/closed choices are kept). The source JSON is its own section, *Advanced: source JSON*; once you edit it the save bar says *Saving from JSON; form edits are ignored*. *Individual character* shows only for an individual quest. The GM info line moved into Help.
- **Item rewards** say *Applies now* (they save as you change them) and the table is down to four columns: *Shown to players* and *Goes to* sit under the item name. *Give rewards* is its own box with its footer at the bottom.
- **Delegated assignments** have their own section after Save changes, *Assignments (saved separately)*, with Cancel / status / **Save assignment**. *Load into editor* (was *Edit*) fills the JSON, scrolls to it, focuses it and shows *Editing ASSIGN-…*.
- **Never lose edits:** closing the window with unsaved quest changes now asks first. Delete, remove and archive confirmations default to Cancel.
- **Tabs** are one Tab stop with Left/Right/Home/End; the quest views and the journal switch move with the arrow keys too.
- **Journal:** players switch *My journal* / *Party journal* with a segmented control; the GM's picker is *Whose journal*. *Export Markdown* and *Archive session* sit on their own line under the session title. The page goes to one column when the page pane (not the window) is under about 46rem. *New session* is a secondary button, and is disabled with "New session needs a GM connected" when a player has no GM online. The formatting toolbar is one Tab stop (arrow keys), shows Bold / Italic / Underline / list state, and both headings use text glyphs (H2, H3).
- GM Setup → Player access says that the Journal tab also follows Character Hub's Quests visibility.
- Saved data: no change. Editor sections gain two keys in the per-user `gmView` flag (`json`, `assignments`); older flags read with defaults. The Filters row and the Advanced fold remember open/closed per user in the browser.

## 0.16.1 — 2026-10-22

- Shared UI kit 2.2 (no visible change).

## 0.16.0 — 2026-10-22

- **New Journal tab** (players and GM, after Individual): session notes written in an open book. Text fills the left page, then the right; narrow windows show one page. Toolbar: bold, italic, underline, heading, subheading, normal text, bulleted and numbered lists (Ctrl+B / I / U work too). Pasted text keeps only those formats.
- **New session** (GM or player) starts *Session N* with a party journal and a journal for each player, then opens its name and optional subtitle for editing. The sidebar lists sessions newest first with name, subtitle, number and date; the newest one is marked *Current*. The GM and the player who started a session can rename it (pencil); a player's New session and rename need a GM connected.
- **My journal / Party journal** switch above the book. Your own journal is yours only; every player can write the party journal. The GM reads every page (a *Journal* picker: party or any player) and writes the party journal; players' own journals are read only to the GM.
- Pages save when you click away from the book, on **Save** (Ctrl+S), and before you switch page, session or tab or close the window. The footer shows *Saved* / *Unsaved changes*; **Discard changes** puts the saved text back (asks first). If someone else saved the same page while you were writing, Save asks before replacing their text; your text stays in the book.
- **Search** in the sidebar looks through session names and every page you may read.
- GM: **Export Markdown** downloads a session (party journal, then each player's). **Archive session** (red, asks first) hides it from players and makes it read only; nothing is deleted. Tick *Show archived sessions* to find it and **Restore session**.
- Players see the tab when Quest Log's Player Access is on and the Character Hub (when active) shows *Ashen Gate: Quests*. The API refuses them otherwise.
- Saved data: one Journal entry per session in *Ashen Gate / Quests / Game Journal* (flag `session`), its pages flagged `journalPage`. Players get OWNER on the party page and their own page (so they write without a GM), NONE on the other players' pages. Pages for a player added later are added when the GM is connected. Nothing opens by itself. New API `api.journal` (`ag-quest-journal/1`). Module socket on. Existing quests and notes are untouched; no migration.

## 0.15.0 — 2026-10-22

- **Quests tab views:** All, Drafts, Hidden, Active (Available or Active), Completed / Failed, Orders and Contracts, each with a count. Your last view, sort, grouping and editor sections come back next time (per GM).
- **Cleaner quest cards:** type badge (Quest / Order / Contract), status, *Visible to players* or *GM only*, location, giver or faction when the quest names one (typed refs such as `quest_giver`, `issued_by`, `offered_by_faction`); without one, the quest's source / issuer notes show as its **Source** line, in full, audience (Party, or Individual with the character), objectives done (2/5), rewards (item rewards and the suggested-rewards text, where coin is written) and when it last changed. Text wraps; nothing is cut off.
- **Group and sort:** group by status, location, type or giver; sort by title, status, location or recently changed (also type and ID). Group by giver uses that Source text when there is no typed giver. Search matches title, ID, location (ID or name), giver or Source text, tags (when a quest file has them) and the individual character. New quest sits on the right of the toolbar.
- **Editor:** sections that fold open and closed (Basics, Audience, Objectives, Rewards, Campaign status and reveal, GM notes). One save bar stays at the bottom of the editor: Cancel on the left, **Save changes** on the right, and a clear *Unsaved changes* note (also in the editor header). One save writes the definition and the campaign state together. Objective progress and reveal sit beside each objective. The scroll and focus behaviour from 0.14.0 is kept. Item rewards and delegated assignments still save on their own.
- **Bulk actions** on ticked quests: set status, hide, reveal, duplicate (a GM-only draft copy with a new `-COPY` id) and delete. Set status, reveal and delete ask first and say which quests players will newly see; delete has a red, labelled button. A bulk reveal never publishes a draft or a GM-only definition. A quest that can't be changed is listed with the reason; the others still change.
- Drafts stay GM only: a new quest is saved Hidden as a draft, as before.
- Saved data: new per-user flag `gmView` (view, sort, grouping, editor sections). Quests themselves are stored as before. No migration.

## 0.14.0 — 2026-10-22

- **No journals pop open.** Assigning, revealing or completing a quest, or giving rewards, no longer opens journal pages or entries on anyone's screen (journals and reward items are created with their sheet closed; a player's client also closes a Quest Log journal that opens by itself right after the GM wrote it).
- New GM Setup switch, off by default: **Open the Quest Log for players when a quest is revealed to them**. It opens the player's Quest Log window at that quest, never a journal.
- **Objectives overlay:** drag it by its header (kept on screen); a minus button by each quest stops tracking it; a slider in the header fades the background from 100 % to 0 % while the header and text stay solid. Place and fade are kept per user.
- **Quest editor keeps its place.** Saving, picking a quest in the list or another client's change no longer scrolls the list or editor back to the top; each list and each quest's editor keeps its own scroll. The field you are typing in keeps focus.
- **Character pickers list player characters only** (dnd5e characters a player owns): the individual-character dropdown, the character selector and party reward recipients. NPCs, monsters, GM-only actors and level backups ("… - level X") are left out. A quest already set to another actor keeps it, labelled "(not a player character)".
- Players no longer get a Quest Log entry in Configure Settings (every Quest Log setting was already hidden; their Settings window now also drops any Quest Log entry).
- Saved data: new per-user flag `overlay` (place and fade) and world setting `openForPlayers` (off). Nothing else changes. No migration.

## 0.13.1 — 2026-10-21

- Character Hub level-up backups ("<Name> - level X") no longer appear in the character selector or the individual-quest character picker, and are not counted as party reward recipients.
- Assigning an individual quest to a backup, giving it a reward (Give rewards or drag onto its sheet) or saving character notes on it is refused: "That is a level backup copy, not a playable character."
- Saved data: no change. No migration.

## 0.13.0 — 2026-10-21

- Quest files can list item rewards (`outcomes.item_rewards`: `item_id`, `quantity`, `visibility`, `recipient`, GM-only `note`). They appear in the quest's Item rewards list and are given like any other reward.
- Import checks them and names the quest and entry for each mistake (unknown key, a uuid instead of `item_id`, duplicate id, bad value, more than 50).
- The import warns, and still imports, when an item id has no item in the world yet.
- Reimporting keeps the GM's reward changes and every grant; a reward taken out of the file after it was given shows "No longer in the quest".
- Quests saved earlier with a malformed reward entry still open and publish (the entry is skipped).

## 0.12.0 — 2026-10-21

- Give quest rewards: when a quest is saved as Completed and something is owed, the **Give rewards** panel opens (also from a button on the reward list). Pick who gets each reward, check **Will receive**, then **Grant rewards** (asks first). Results are shown per character.
- All or nothing per character; containers keep their contents; never given twice in the same round, even after a crash. **Grant again** gives a reward once more (asks first).
- Drag a reward row onto a character sheet to give it (GM only, recorded once).
- Whispered chat card to the GMs and the recipients' players. Character Hub's Journey records the reward when the Hub is there.
- Players' quests count as rewarded once every reward they can see is given.
- Saved data: grant records in the quest's `rewards` block (added in 0.11.0); nothing else changes.

## 0.11.0 — 2026-10-21

- Quest editor: new **Item rewards** list. Drop items from a character or NPC sheet, a compendium or the Items sidebar; set quantity, who sees it and who it goes to. Changes save at once.
- Items dropped from a sheet are copied into a GM-only Items folder, *Ashen Gate Rewards (Quest Log)*; the character or NPC is never changed. Folders are refused.
- Players see the rewards each row allows (name, picture, quantity) under **Rewards** in the quest.
- Nothing is granted to characters yet. The old checkbox now reads *Rewards handled outside Quest Log*.
- New GM-only API `api.rewards` (`ag-quest-rewards/1`). Saved data: an optional `rewards` block on quest state; quests without it work as before, so no migration.

## 0.10.2 — 2026-10-21

- Shared item-drop helper (`ag-item-drop/1`); no visible change.

## 0.10.1 — 2026-10-21

- Shared UI kit 2.1.0 and dialog helper: choice dialogs follow the Ashen Gate look (Cancel on the left, the choices on the right); red buttons, badges and grey text on selected or striped rows are easier to read in every skin (at least 4.5:1); a hidden empty state stays hidden; disabled list rows keep readable text.
- No behaviour or saved-data changes.

## 0.10.0 — 2026-10-21

- Ashen Gate UI standard look (same layout): header with the overlay toggle, version and Help on the right; scrolling tabs with icons; GM tabs marked.
- Quests tab: one toolbar with search, status chips, filters, count, and **New quest** on the right (Import and Export beside it). The list is left-aligned rows with objectives done (e.g. 2/4), a thin progress bar and status badges, grouped under headings with counts.
- Quest editor: Cancel bottom-left and Save bottom-right for the definition and for progress & reveal; **Delete quest** sits in the editor header (red, asks first). Fields use the kit layout.
- GM Setup: **Player Access now saves with Save Changes** together with the compendium pack IDs (Cancel puts the form back). Same setting keys.
- Objectives overlay: theme colours, round close button with a label.
- Empty states, notices and tooltips follow the kit; works at narrow window sizes and the Comfortable size. The embedded view (Character Hub) keeps its layout.
- No saved data, flag or setting changes.

## 0.9.1 — 2026-10-21

- Confirmations name the action and follow the Ashen Gate look: Delete quest asks "Delete [quest name]?" (red, no id), Delete assignment is red, and leaving unsaved quest changes asks Discard changes / Keep editing. Cancel is on the left. No behaviour or saved data changes.

## 0.9.0 — 2026-10-21

- Shared UI kit 2.0.0: rounded compact look for shared parts, Comfortable size option (General Manager → My Appearance), shared dialog helper.
- Dialogs now come from the shared `ag-dialogs.mjs` (same behaviour, now skinned).
- Quest cards keep box corners (not the new pill shape) so multi-line cards and the selected edge look right.

## 0.8.0 — 2026-10-20

- **New API `embed.mount(element, {actorId, mode: 'character'})`** so a partner module (Character Hub) can show a character's quests inside its own window: Party and Individual quests with search and Track, and the selected quest's objectives, locations, party notes and Character notes (Save). Returns `{unmount, refresh}`; it refreshes itself on changes. See the README.
- Same visibility and checks as the Quest Log window. GM authoring and progress stay in the window. The window itself is unchanged. No saved data changes.

## 0.7.2 — 2026-10-19

- Delete quest, Delete assignment and the "discard unsaved source changes" question now use Foundry dialogs (the desktop app has no browser `confirm`), with a labelled action button and Cancel on the left.
- New **Help** button in the header (draft text). The window title now reads `Ashen Gate | Quest Log`, matching its header. Module id, API and saved data are unchanged.

## 0.7.1 — 2026-10-19

- Fewer pointless writes: re-publishing a quest whose player view hasn't changed no longer rewrites its Quest Log journal. This happens on every user or actor change, for every Individual quest, and each write made every open window re-render. Real changes publish exactly as before.
- No saved-data or permission changes.

## 0.7.0 — 2026-10-19

- New GM-only **Quests** tab: every quest, order and contract (Draft, Hidden, Available, Active, Completed, Failed) with search, filters (type, status, location, visible to players), sort, and group by status or type. Pick one to edit it in the same tab, or press **New quest** to draft. Import JSON and Export Sources are small buttons in its toolbar.
- **GM Setup** is now settings only: Player Access, objectives overlay, compendium pack IDs.
- "Draft" is a label for a quest still marked draft and never taken out of Hidden; drafts are never shown to players. Player view, API and saved data are unchanged.

## 0.6.0 — 2026-10-19

- New GM-only `api.previewQuestImport(payload, {mode})` and `api.importQuests(payload, {mode})` so General Manager's single importer can hand Quest files over. New quests are created; existing ones are kept (or, with mode `update`, get their definition replaced while status and notes stay). Quest Log's own Import JSON is unchanged.

## 0.6.1 — 2026-10-19

- `api.listQuests()` (GM-only) also returns each quest's `kind` (quest, order, contract) and `definitionStatus` (draft, approved...), so Locations can label draft and hidden quests in its picker. Nothing saved changes.

## 0.5.1 — 2026-10-18

- New look from the shared Ashen Gate UI kit (`styles/ag-ui.css`): cleaner type, consistent padding, header, tabs, buttons and fields that match every other Ashen Gate module.
- Follows the appearance chosen in General Manager, live, with no reload. Without Manager it uses the built-in Standard look.
- Dropdowns no longer cut off the bottom of their text.
- The Actors-sidebar launcher buttons now match the Manager and Location Builder buttons in the Items sidebar, with padding inside the sidebar edges.

## 0.5.2 — 2026-10-19

- Actors sidebar launcher label is now "Quests" (tooltip "Quest Log"), in the shared two-column grid with a fixed order. Buttons wrap their labels instead of clipping, use the Ashen Gate theme tokens for hover/focus, and the grid reflows with no gap when a module is off or hidden by Player Access.

## 0.5.0 — 2026-10-18

- Quest details list the Locations linked to a quest (from Locations 1.0, or the Location IDs set on the quest); click one to open it. Shown only when the Locations module is active and the location is revealed to you.
- New GM-only `api.listQuests()` so Locations can offer every quest when linking.

## 0.4.3 — 2026-10-18

- Fix: the shared Ashen Gate launcher group now sits above the Actors sidebar header instead of inside it, so Foundry's Create Actor / Create Folder buttons show again. Tighter padding around the group.

## 0.4.1 — 2026-10-18

- Moved to the `ashen-gate-foundry` repository. No gameplay changes.
- Installs and updates through the manifest URL; releases are built automatically.

## 0.4.2 — 2026-10-18

- Actors sidebar: the launcher button now joins one shared "Ashen Gate" group at the top of the Actors sidebar, with the same style as the other modules' buttons and a fixed order: Profession Ledger, Skill Trees, Quest Log, Factions & Renown, Headquarters, Utilities (#2).
- Re-rendering the sidebar no longer duplicates the button; Player Access still hides it, and the group disappears when it has no buttons.

## 0.4.0 Alpha — UI, reveal and tracking (2026-10-17)

- Normal GM source form and clearer per-quest publish/reveal flow; JSON behind Advanced.
- Player tracking for multiple quests and optional objectives overlay from authorized projections only.
- Player interface toggle moved into GM Setup, optional compendium settings explained, consistent title/launcher.
- Tracking/permissions tests, real Foundry import fixtures, setup/reset and five-column manual tests. No live V14 verification.

# Quest Manager change history

## 0.3.1 Alpha (2026-10-16, targeted local release; no commit)

- Strict Objective source and Manager native-projection envelope checks, including nonempty typed relations, legal scope, source provenance types and exact reference fields; campaign-state Objective definitions rejected.
- Standalone bundled Archie resolver 0.1-prototype contract aligned to the pinned `f535fe085cc3446dd3e82dd796df95118631b145` consumer handoff, with GM-only configured compendium pack loading and `refreshCompendiums`.
- Exact pack-only Objective resolution without Manager, world-over-pack DEC-0078 precedence, explicit conflicts and archived-copy exclusion. Type/kind validation inspects only the resolved native binding; no display-name fallback.
- Unchanged player-safe Quest projection/reveal gate, five campaign statuses, Party/Individual views and GM-only Quest-owned Assignment state.
- Focused source/mocked regression suite; no live Foundry V14 acceptance.

## 0.3.0 Alpha (2026-10-16, local candidate)

- Reconciled against GitHub main `d2e2820cb20f1691e166bbf762731cd3144c62bb` (initial build read), DEC-0077–0081, shared Objective/Assignment schemas and Archie/Borris `ag-definition-resolver/0.1-prototype` consumer handoff.
- Added exact-ID/type read-only Objective consumer, native Manager world document fallback when Manager is disabled, duplicate/archive checks and fail-closed player views. No display-name fallback.
- Added a separate GM-owned `ASSIGN-*` delegated execution Journal and GM Setup editor; validated typed target, participants/results; GM-only read/write API. Prevented Objective deletion while linked Assignment exists.
- Hardened duplicate native/domain bindings and private/public views. Explicit GM-only objectives cannot be published via per-objective reveal flags.
- Retained Party/Individual views, five campaign statuses, independent source lifecycle, GM review/reveal/progress, reward handling and character-authored notes.
- Added source-level and mocked tests for Manager enabled/disabled, opaque hidden results, and Assignment ownership; **no Foundry runtime test**.

## 0.2.0 Alpha (source package supplied locally)

- Previous independent Quest Log, GM source and campaign Journal state, public projections, Actor notes, and permission tests (39 tests passed).
- Previous source package and Foundry UI were implementation candidates, not canonical final Quest design artifacts or live Foundry-tested packages.
