## 0.22.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **Wording.** The Help window is titled "Headquarters Help" (capital H), the same form in every module.

- **Wording.** The importer fold is called "Import facilities…" (it was "Advanced: import here, or use General Manager"), like Quest Log's "Import quests…".

## 0.22.0 — 2026-12-12

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, a short **Getting started** comes first, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.
- **Only one GM sets up the save.** When more than one GM is connected, only the main GM now creates Headquarters' private save journal, carries old saves forward and tidies its settings on load. Before, every connected GM did, and two GMs loading a fresh world at the same moment could end up with two save journals, which stops Headquarters until one is deleted. Another GM just loads the existing save. With one GM nothing changes.

## 0.21.4 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.21.3 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.21.2 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.21.1 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.21.0 — 2026-11-06

**Decorations are their own thing, not facilities.** A decoration is a cosmetic object players place in their rooms for fun: a name, a short description, an optional image, optional GM-only notes, and nothing else (no stages, upkeep, staff, slots, placement rules or links). It is a record type of its own (`entity_type: "Decoration"`, id `FAC-DECOR-*`), and the facility catalog and the old art images are now one concept.

- **Facilities tab.** The sub-tab is now **Decorations** (it was named for the images only). The Facilities list holds only real facilities; the Decorations list shows decoration objects with the same Locked / Unlocked / Acquired chip, copies owned and placed, and the same Unlock, Acquire +1, **Remove copy…** and **Lock again…** actions. The old "add art" form is gone: a decoration's image is set in its record.
- **Placing.** Acquired decorations are listed under **Available Decorations** in Guildhall Builder and **Decorations** in Personal Quarters. Drag one onto the grid or use Place; select a placed decoration to rotate it (swaps its width and height), move it with the arrow buttons or take it down (it goes back to the acquired pool). They can go in a personal room and in the shared Guildhall (the shared Guildhall still needs Edit Guildhall). Decorations use no facility slot, may overlap each other and facilities, are drawn under facilities and stay inside the room. The decoration facilities no longer need a special case for slots.
- **Import.** Decoration records share the facilities file with Facility records (one array); the importer and **Update definitions from a file…** handle both, and a decoration update keeps copies and placements (a new size applies to copies placed afterwards). A Facility record in the Decoration category is refused; give it `entity_type: "Decoration"`. Guild ranks can unlock decorations (GM Setup lists them under Decorations).
- **Saved worlds move on their own, once.** On the GM's first load Headquarters converts each facility in the Decoration category into a decoration with the same id, keeps its unlock, carries its acquired copies over under the same keys and turns each installed copy into a placed decoration at the same room, position, size and rotation. The former art images become decorations (`FAC-DECOR-ART-` plus 8 hex digits, draft, unlocked) and each piece placed from them becomes a placed copy. The move only rewrites saved state, changes nothing when run again, and also runs inside every state change. Re-importing the facilities file through Update definitions from a file… afterwards just refreshes the definitions.
- **Backup export.** `exportState` gains `decoration_copies`, `decorations_placed` and `decorations` (id, name, status, version), and no longer has `config.decoration_art` or per-room `decorations`.
- **Removed.** The `add_decoration`, `move_decoration`, `rotate_decoration`, `remove_decoration` and `add_decoration_art` operations; placement uses the normal `install`, `move`, `rotate` and `uninstall` for both kinds.

## 0.20.0 — 2026-11-06

**Facilities: take back an unlock or a copy.** GM only, on the Facilities tab, each behind a confirmation with Cancel as the default.

- **Remove copy…** (on a facility that has copies) removes one owned copy. With several copies it asks which, listing copies that are not placed first and saying where each one is. A copy placed in a room is taken out of that room (like Uninstall): its staffing slots are cleared, stationed hirelings are unassigned and stay on the roster, and the room's layout is saved as changed. The facility definition, its unlock and the other copies are not touched; removing the last copy leaves the facility Unlocked.
- **Lock again…** (on an unlocked facility with no copies) returns it to Locked. It is refused, with a message, while any copy is owned: remove the copies first. A facility that the current guild rank unlocks cannot be locked here (the row says "Unlocked by Guild Rank N"); lower the rank or take it off that rank's list in GM Setup. If a higher rank also lists the facility, the confirmation says it will unlock again at that rank.

Both are enforced for the GM in the state logic, are safe to repeat (a second run changes nothing) and leave player copies and exports valid. The in-window Help and README describe them.

## 0.19.0 — 2026-11-06

**Facilities: description, suggested cost and GM notes.** A facility can now carry a player-visible `description`, GM-only `gm_notes` and, per stage, an informational `cost` of `{gp, days, upkeep_gp?}`. The price of a facility and the GM's guidance no longer have to be written as Benefits, so the Benefits tab lists only real benefits. The Facilities tab shows the description and each stage's cost (Build 300 gp, 21 days), with the GM notes in a GM-only fold; the Guildhall Builder and Personal Quarters inspector show the description and cost. Headquarters does not charge the cost. GM notes stay in the private vault: the player-synced copy, the player view, the embed and the backup export never include them. Existing definitions work unchanged; nothing saved is migrated.

**Facilities: Update definitions from a file….** Under Advanced on the Facilities tab. For ids already in the catalog it replaces the definition and keeps every acquired copy, placement, unlock, rank and stage assignment (stages match by key). A preview lists New, Updated, Unchanged and Refused before **Update N facility definitions** asks to confirm. It refuses a facility that would lose a stage some copy is at, or no longer fit its room. Running the same file again changes nothing.

**Personal Quarters: Remove personal room….** GM only. Installed facilities return to the acquired pool, stationed hirelings are unassigned, decorations are discarded and the room is removed; the shared Guildhall and other rooms are untouched. The room can be created again with Create missing player rooms.

## 0.18.0 — 2026-11-06

**GM Setup: Guild ranks tidied up.** With a full facility catalog the Guild ranks table grew a tall column of tiny checkboxes with the names far off to the right. The table now has one short row per rank (rank, shared slots, orders per downtime). Under it, each rank has its own fold, "Facilities unlocked at rank N", with the number of ticked facilities beside the title. Inside, the facilities are in a wrapping grid grouped as Profession workbenches, Decorations and any other category, each with its checkbox beside its name (the whole row is the click target), plus Select all and Select none for each group. Which facilities unlock at which rank is saved exactly as before; Save Changes, Cancel and the unsaved-changes prompt are unchanged.

**Facilities: category.** Each row shows its category (Profession, Decoration, and so on). Group has a new Category option, Filters has a Category filter, and search matches the category.

**Facilities: "Decorations" is now "Room art".** That sub-tab holds the images players can place in their Personal Quarters rooms; it does not list the decoration facilities, which are in the Facilities list under their Decoration category. Help uses the same name.

## 0.17.7 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.17.6 — 2026-11-06

**Facilities: a lighter toolbar.** The toolbar above the facility list had a search box and four drop-downs (Status, Placement, Sort, Group) in one row, and it showed even when there were no facilities to filter. Search, Sort and Group stay in the row; Status and Placement sit behind a "Filters" fold that opens by itself while one of them is set, with a count of how many are. With no facility definitions yet the toolbar and the "Unlock makes a facility eligible" line are left out and the empty state stands alone. No saved data or settings change.

## 0.17.5 — 2026-11-06

Decoration facilities no longer use facility slots. Installing a facility whose category is Decoration never counts against the shared limit (2 per rank in the default table) or the one personal slot, and the "shared facilities" count at the top of the Guildhall and the Facilities tab leaves decorations out. Workbenches and other facilities count as before, and the limits are unchanged. Saved data is untouched; nothing needs to be migrated.

## 0.17.4 — 2026-11-05

Internal: removed the unused `RECOVERABLE_CODES` export (checked across all modules' source and tests). No behaviour, settings or saved data change.

## 0.17.3 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.17.2 — 2026-11-03

Registers its own entry with the Ashen Gate | Dock.

- **Added:** when the Dock module is on, this module now registers Headquarters with it through `ag-dock/1` (label, icon, group, order and who sees it are the same as the Dock's built-in table, so the docks look exactly as before). It registers when the Dock starts and, if the Dock is already running, at ready.
- **Unchanged:** with the Dock missing, off, or on another contract, nothing happens and nothing can throw; the module opens from its own launcher as always. No settings, saved data or windows change.

## 0.17.1 — 2026-11-03

**The Locations module is now called Codex.** Wording only; no behaviour change.

- The Guildhall activation form's empty-list message now reads "Ashen Gate | Codex is not active, so locations cannot be listed." The record picker keeps the word "locations" for the records.
- Saved data: none; no migration. Tests are mocked Foundry. Check in Forge: with Codex disabled, open Headquarters before the Guildhall is activated: the Location picker says Ashen Gate | Codex is not active.

## 0.17.0 — 2026-11-01

**New: Test players.** The Headquarters launcher, player view and the player requests the GM client processes treat a Test player as if Player Access were on. Guildhall membership and Actor ownership still apply. Which users count is set in General Manager > GM Setup > General > Test players; real players still follow this module's Player Access setting, GM-only actions stay GM-only, and document permissions are unchanged.

- Reads only the world setting `ashen-gate-manager.testPlayers` (never Manager code) through the shared `ag-test-players.mjs`; no Manager, an unregistered setting or a malformed value counts as no Test players. No saved data changes.
- Check in Forge: with Player Access off here, log in as the Test player in a second browser and confirm the launcher appears; a normal player must not see it.

## 0.16.0 — 2026-11-01

**GM only: `api.exportState()` is now a proper backup export for General Manager's world backup.** Nothing changes in the window, and no saved data changes. Check in Forge: as the GM open the browser console and run `game.modules.get('ashen-gate-headquarters').api.exportState()`; it returns `{schema_version: 'ag-headquarters-state-export/0.1', format, active, state_revision, guild, config, headquarters, inventory, personal_layouts, facilities, hirelings}`. As a player the same call is refused ("Headquarters export is GM-only.").

- Before, it returned an unmarked copy of the whole private save: no schema name, rows in stored order, the editing lease and request nonces included, and every facility definition in full.
- Now it names its schema, lists rows sorted by key (rooms with the owner's name, installed facilities, staffing, personal layouts, inventory, Hirelings with the GM's notes), and lists the catalog as id, name, category, status and version only. The editing lease and the processed-request nonces are left out. There are no timestamps of its own. It only reads.

## 0.15.1 — 2026-10-26

Narrow-window fix (shared kit 2.4.0).

- **Tab rows that scroll sideways now show it.** When tabs are cut off at the edge of a narrow window, that edge fades out, and the selected tab is scrolled into view when the window opens (before, the last tabs, such as GM Setup, could be hidden with no sign that more existed). Arrow keys and Tab bring a hidden tab into view. Nothing animates.
- No change to saved data. Check in Forge: open Headquarters as the GM and make the window about 640 px wide: the tab row fades at the right edge and GM Setup is reachable; open GM Setup and reopen the window and GM Setup is scrolled into view.

## 0.15.0 — 2026-10-26

The private vault journal is filed in **Ashen Gate / Headquarters** instead of loose at the top of the Journal sidebar. On the first GM login after the vault loads, Headquarters moves its own loose vault there; one you filed elsewhere stays. Only the folder changes: the vault pointer, its content and its permissions are untouched, and nothing is deleted.

## 0.14.1 — 2026-10-25

- **Quieter console when the private vault is missing (GM only).** The red console error that appeared on every GM load while the vault Journal is missing or can't be used is now one plain yellow console note per session, with no stack. It says a recovery dialog is available and how to open it (open Headquarters as GM). Unexpected failures are still logged as errors with the red toast.
- Nothing else changes: no automatic recreate, GM only, and a new vault still needs `NEW VAULT` typed.
- Saved data: no change; no migration.

## 0.14.0 — 2026-10-24

- **Recover a lost private vault (GM only).** If Headquarters' private Journal (*Ashen Gate | Headquarters — Private Campaign State*) was deleted or can't be found, the red error and the repeated yellow warnings are replaced by one plain window with the choices. Nothing happens automatically and nothing is ever deleted.
  - **Look again** checks again, and reconnects when exactly one vault Journal exists.
  - **Pick a vault journal…** lets you choose it from the vault Journals found (shown by number and folder, no ids).
  - **Start a new private vault…** (only when no vault Journal exists at all) builds a new GM-only Journal (no player access, like the first-time setup) from the public Guildhall copy, after you type `NEW VAULT`. The save revision goes up by one. **Private-only details cannot be recovered this way**: the hireling roster, staffing, their notes and history, and private layout details. Hirelings need adding again.
  - Two or more vault Journals, or an empty or unreadable one, explain what to do and offer **Look again** only; Headquarters never chooses between copies or overwrites one.
  - Players never see the window and their view is unchanged.
- The "Private Headquarters state is not ready" warning now shows once per session instead of on every open; opening Headquarters again re-offers the recovery window.
- Help has a GM topic for this.
- Saved data: no change to the format; no migration. Recovery only runs when the GM chooses it.

## 0.13.4 — 2026-10-24

- **Activation: pick the Guildhall and Location by name.** *Guildhall record* lists the Guildhall records General Manager has imported, and *Location* lists Locations' places, each as a searchable list. Nothing to find or paste. If General Manager or Locations is off, the form says so.
- **Keys are filled in.** *Campaign key* (from the world name) and *Guild key* (`primary`) now sit under *Advanced: keys* with values already in them.
- Saved data: no change; the saved Guildhall and Location references are the same ids as before. No migration.

## 0.13.3 — 2026-10-24

- Shared UI kit 2.3.0 (id helpers and the record picker, used by Quest Log first). No change to how this module looks or works.
- Saved data: no change; no migration.

## 0.13.2 — 2026-10-24

Canonical ids (FAC-, HIRE-, HQ-, LOC-…) no longer appear in the interface. No saved-data, setting-key, flag, API or export changes; no migration.
- **Facilities, Hirelings, Guildhall Builder, Activation:** rows and cards show names only. A GM-only **Details** fold on each facility, hireling and selected piece holds the id with **Copy ID**.
- **GM Setup:** auto-unlocked facilities per Guild Rank are named checkboxes instead of a typed list of ids. Activation fields are labelled Guildhall record and Location record and have neutral placeholders.
- **Machine tokens:** a stage, status, placement or benefit recipient without a friendly label shows plain words (for example "Room owner") instead of the stored token such as room_owner; an unsupported change says so without naming the internal operation.
- **Messages:** import, activation, hireling and facility errors name the facility or hireling (or a neutral label) instead of its id. A missing name shows "Unnamed facility", "Unnamed hireling" or "Unnamed perk".

## 0.13.1 — 2026-10-23

- Removed the Alpha wording from the interface. The module description in Setup → Add-on Modules now says what the module does: *Standalone Headquarters/Guildhall builder: facilities, decorations and hosted Hirelings on an adjustable canvas image, with compact GM controls and private Journal storage.* (before: "…Guildhall Alpha… Live GM/player acceptance pending.").
- The error for a GM-only facility definition now reads "Only player-visible facility definitions can be stored. Do not import GM secrets." (before: "Alpha stores only…").
- Saved data: no change; no migration.

## 0.13.0 — 2026-10-22

UI cleanup from the October 2026 audit (HQ-01 to HQ-15). No saved-data, setting-key, flag or API changes.
- **Keyboard:** placed facilities and decorations are buttons (Tab, then Enter selects); the inspector has Move left/up/right/down buttons; **Place** puts an acquired facility in the first free space; decoration art buttons add it to your room. Dragging still works. Tabs use the arrow keys, and focus stays on the control you used after the window refreshes.
- **GM Setup is settings only:** Guild Rank moved to a row at the top of the Facilities tab (**Set rank…** asks "Set Guild Rank to N?"); **Create missing player rooms** moved to the Personal Quarters toolbar. Switching tabs or closing the window with unsaved GM Setup changes asks first (Keep editing is the default).
- **Hirelings:** toolbar with search, a status filter, a count and **Add to roster**; cards grouped Active / Departed; Working is a labelled checkbox; permanent departure, perks and history are collapsible sections. Statuses, perk states and dates are plain words and local dates; stations show the facility name (with #2 only for duplicates). Players no longer get an always-empty Hirelings tab.
- **Facilities:** Facilities and Decorations sub-tabs; filters have visible labels. The direct importer is under **Advanced: import here, or use General Manager** (with Open General Manager when it is installed), uses a keyboard-reachable file button, and keeps facilities already in the catalog instead of cancelling the import.
- Activation fields start empty (example placeholders, no demo IDs). The header has no subtitle; the Guildhall name, rank and capacity are above the builder grid. Only Guildhall Builder shows the editing lease. Removals ask with Cancel as the default. "You can edit" is read out on room tabs; Help is rewritten in plain language; plurals fixed.

## 0.12.2 — 2026-10-22

- Shared UI kit 2.2 (no visible change).

## 0.12.1 — 2026-10-21

- Shared UI kit 2.1.0 and dialog helper: choice dialogs follow the Ashen Gate look (Cancel on the left, the choices on the right); red buttons, badges and grey text on selected or striped rows are easier to read in every skin (at least 4.5:1); a hidden empty state stays hidden; disabled list rows keep readable text.
- No behaviour or saved-data changes.

## 0.12.0 — 2026-10-21

- UI standard look, same three-column builder: header "Ashen Gate | Headquarters" with the Guildhall name, rank and capacity underneath; version and Help on the right. Tabs match the other modules (Facilities and GM Setup marked GM, last); the active-button tint is gone.
- **GM Setup has one Save Changes** (bottom right, Cancel bottom left) for Player Access, Guildhall and canvas settings, and the five-rank table. Player Access no longer saves on its own button; only the parts you changed are written. Set Rank and Create Missing Player Rooms stay as their own actions. Developer Tools (Seed Test Facility Records) moved from Facilities to a collapsed section at the end of GM Setup.
- Kit buttons everywhere; Uninstall, Remove decoration, Unassign and permanent departure are red and ask first. Tile, missing-portrait and room glyphs are Font Awesome icons; zoom − and + have labels and tooltips. Personal Quarters rooms use a segmented picker (2–4 rooms) or a tab strip.
- Facilities tab: kit toolbar (search, filters, count, Import on the right), grouped rows with status badges. Benefits are rows with Active/Inactive badges; hirelings are cards with status badges; the rank table is a kit table. Empty states use the kit. Facility and copy ids show for the GM only.
- Styles use kit tokens only (Compact and Comfortable sizes, all skins); narrow windows use container queries; the window opens 1.2× larger in Comfortable. No saved-data, setting-key or API changes.

## 0.11.1 — 2026-10-21

- Confirmations name the action (no more Yes/No), Help opens with a Close button, dialogs follow the Ashen Gate look; test wording removed from player views.
- Footer no longer shows shared/state revision numbers (and Personal Quarters no longer shows a room revision); "(test default)" and "Alpha" removed from the header. Help opens as a dialog with a Close button instead of replacing the tab; its "this Alpha" and test-world notes are gone, as is "in this Alpha" on the player Hirelings tab. Empty Personal Quarters text points to the GM Setup tab; the Facilities hint points to the Activation tab. Removing a decoration and unassigning a hireling now ask first; the departure confirm names the hireling instead of its HIRE id.

## 0.11.0 — 2026-10-21

- Shared UI kit 2.0.0: rounded compact look for shared parts, Comfortable size option (General Manager → My Appearance), shared dialog helper.
- Dialogs now come from the shared `ag-dialogs.mjs` (same behaviour, now skinned).

## 0.10.0 — 2026-10-20

- **New API `embed.mount(element, {actorId, mode: 'character'})`** so a partner module (Character Hub) can show a compact, read-only Guildhall view for one character: name and rank, the facilities that character may see with stage and benefits, and Open Headquarters. Returns `{unmount, refresh}`; it refreshes itself on changes. See the README.
- Same checks and data as `playerView` (no hirelings, no other players' rooms). The Headquarters window is unchanged. No saved data changes.

# Changelog

## 0.9.0 — 2026-10-20

- **New read-only API `playerView(actor)`** for partner modules (Character Hub): `{active, guildhall: {name, rank}, facilities: [{key, facilityId, name, category, stage, room, roomOwner, benefits}], hirelings: [], hirelingsPublished: false}`. Facilities are the shared Guildhall's plus the character's owners' personal rooms.
- Hirelings stay GM-private (as in the Hirelings tab), so `hirelings` is always empty. The view is always built from the public projection: no personnel, staffing or lease data, even for the GM.
- GM or the Actor's owner only; anyone else is refused (`Actor access denied`), and players are refused while Headquarters Player Access is off. Additive only: no saved data changes.

## 0.8.1 — 2026-10-19

- Uninstall / Return facility and Mark hireling departed now use Foundry dialogs instead of the browser's `confirm` (the desktop app has none), with a labelled action button and Cancel on the left. The fixture-delete prompt does the same.
- No saved-data, permission or API changes.

## 0.8.0 — 2026-10-19

- New GM-only **Facilities** tab: every imported or seeded facility definition with Locked / Unlocked / Acquired chips, copies owned and installed, search, status and placement filters, sort and group. Unlock, Acquire +1, Import Facility Definitions JSON, Decorations and the test-record seeder moved here from GM Setup and work the same. It also opens before the Guildhall is activated (browse and import; unlock/acquire wait for activation).
- **GM Setup** now holds settings only: Player Access, Guild / Canvas settings, Five-Rank configuration, Create Missing Player Rooms. Guildhall activation stays on the not-activated screen because it is a one-time setup step.
- No saved-data changes. Player views and the import APIs are unchanged.

## 0.7.1 — 2026-10-19

- Facility definitions now import **before the Guildhall is activated** (Manager's single import and the catalog's own Import). They are library data: nothing is unlocked or acquired by importing. Before activation, the GM sees an Imported facility library list on the "Guildhall not activated" screen; after activation they are in GM Setup > Facility Catalog.
- If Headquarters refuses the facility import, Manager now gets the real reason instead of only a pop-up. Saved data format unchanged.

## 0.7.0 — 2026-10-19

- New GM-only `api.previewFacilityImport(payload)` and `api.importFacilities(payload)` so General Manager's single importer can hand facility files over (a list, or an object with `records`). New facilities are added to the catalog; facilities already there are kept as they are. The catalog's own Import button is unchanged.

## 0.6.5 — 2026-10-19

- Actors sidebar launcher: shared two-column grid layout and fixed order. No change to Player Access or saved data. Buttons wrap their labels instead of clipping, use the Ashen Gate theme tokens for hover/focus, and the grid reflows with no gap when a module is off or hidden by Player Access.

## 0.6.4 — 2026-10-18

- New look from the shared Ashen Gate UI kit (`styles/ag-ui.css`): cleaner type, consistent padding, header, tabs, buttons and fields that match every other Ashen Gate module.
- Follows the appearance chosen in General Manager, live, with no reload. Without Manager it uses the built-in Standard look.
- Dropdowns no longer cut off the bottom of their text.
- The Actors-sidebar launcher buttons now match the Manager and Location Builder buttons in the Items sidebar, with padding inside the sidebar edges.

## 0.6.3 — 2026-10-18

- Fix: the shared Ashen Gate launcher group now sits above the Actors sidebar header instead of inside it, so Foundry's Create Actor / Create Folder buttons show again. Tighter padding around the group.

## 0.6.2 — 2026-10-18

- Actors sidebar: the launcher button now joins one shared "Ashen Gate" group at the top of the Actors sidebar, with the same style as the other modules' buttons and a fixed order: Profession Ledger, Skill Trees, Quest Log, Factions & Renown, Headquarters, Utilities (#2).
- Re-rendering the sidebar no longer duplicates the button; Player Access still hides it, and the group disappears when it has no buttons.

## 0.6.1 — 2026-10-18

- Moved to the `ashen-gate-foundry` repository. No gameplay changes.
- Installs and updates through the manifest URL; releases are built automatically.

## 0.6.0 Alpha — local candidate (2026-10-17)

- Fixed shared open/close lifecycle, provided new canvas image fit/opacity/position control, compact GM controls and catalog scroll/search retention.
- Added narrow active-GM fallback in authenticated Actor-update player bridge.
- Added exact-format live cases and real-data fixtures with cautious reset.
- Maintained v0.5.2 private Journal storage and DEC-0076 ownership; not live-verified; no commit authorized.

## 0.5.3 — Alpha · 2026-10-16 · Launcher startup repair
- Register Headquarters `api.open`, Player Access and Actors render hooks in Foundry init, *before* the asynchronous private Journal migration. A vault failure no longer causes both Manager and sidebar launchers to disappear.
- Prefer V14 `foundry.documents.JournalEntry` (with legacy fallback), mount from the actual `ui.actors` directory, and retry after ready.
- Register a GM-only Foundry Settings Open fallback. Protect optional keybinding/menu registrations so failure of one cannot disable the others.
- Keep GM storage unavailable without a valid private vault; no relaxed personnel permissions, save-format change, Des bridge or Quest ASSIGN state.
- Mock-browser regressions: namespaced Journal class without a global alias, API and Settings fallback before ready, and simulated vault initialization failure with launcher remaining visible. All 53 existing Node tests pass.


## 0.5.2 — Alpha · 2026-10-16 · AG-WORK-0005
- Move authoritative Headquarters+Hirelings state from a player-synced world setting to a Foundry GM-only JournalEntry flag; `aghq-state/0.1` and existing IDs/ownership remain unchanged.
- Write only a redacted public projection to the world setting: no roster membership, Working state, personnel/departure history, occupant HIRE IDs or player request receipts.
- GM-first non-destructive migration from existing saves, private-first writes, restart recovery, and fail-closed unsafe/missing vault checks.
- Keep `getState`, `getPersonnel` and new `exportState` GM-only; player roster/staffing views withhold private data.
- Eight new targeted regressions; source and fake-browser tests; live Foundry V14 verification still pending.

## 0.5.1 — Alpha · 2026-10-16

- Reject Manager-tagged campaign-state documents as reusable HIRE/HPERK definitions.
- Reject structured source records with a mismatched canonical ID, logical type, or campaign-state scope.
- Mask restricted Hireling occupancy counts and remove player-facing GM staffing instructions.
- Preserve all existing personnel, guild, facility, room and Player Access state; no migration.
- Pin the release package for coordinated test assembly.


## 0.5.0 — Alpha · 2026-10-16

- Add Hirelings roster tab hosted in Headquarters (Des AG-WORK-0004 v1 handoff).
- Add independent mutable `personnel` section (`aghq-personnel/0.1`) in existing Guildhall world state; additive migration for 0.4.0 saves.
- GM Working ON/OFF, permanent departure (dismissed/retired/departed/deceased) with retained history and atomic HQ vacancy.
- GM station/transfer/unassign and drag Hireling card onto installed facility; no Assignment records.
- Read native Manager-tagged world Hireling/HirelingPerk sources, respecting archived-source filtering and user-facing document visibility; avoid guessing missing source fields.
- Display derived informational HPERK condition and non-stacking signals; update installed facility informational benefit activation.
- Add dedicated tests and mocked browser Hireling UI smoke checks.
- No v0.4.0 data destruction; no Foundry V14 live runtime verification.

## 0.4.0 — Alpha

Previous builder and candidate authenticated Actor-update editing transport retained. See earlier release ZIP for original release notes.
