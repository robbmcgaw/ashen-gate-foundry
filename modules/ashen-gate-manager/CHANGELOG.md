## 0.121.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **Wording.** The Help windows read "General Manager Help", "My Appearance Help" and "Default Look Help". The Dock shows "General Manager" and "My Appearance", the names of the windows they open. The content backup is called **Back up content to GitHub…** in the Export tab, its confirmation dialog and Help (it copies Ashen Gate content, not the whole world).

- **Wording.** Three confirmation dialogs that said to make a safety copy with "Back up world now…" now name the button as it is called, **Back up content to GitHub…**. README and code comments use the same name.

## 0.121.0 — 2026-12-12

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- **The docks come from the Dock module only.** General Manager's own player dock, GM dock and player-screen tools (sidebar tabs, scene controls, collapse, launcher hiding) are removed, with GM Setup's *Player Dock* and *GM Dock* sub-tabs. *Ashen Gate | Dock* draws all of it and its settings are in **Modules → Player Dock / GM Dock**. Without the Dock module the Modules tab says to turn it on. Your saved dock choices are kept (the Dock can still copy them); about 2,000 lines of duplicate code are gone.
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.

**Sync notices a dropped connection again.** Sync from package was meant to stop with a clear message when the connection to the server drops mid-write, and to wait for Foundry to reconnect before the next batch. It was listening in the wrong place, so neither happened: a cut-off write only ended after the five-minute timeout. It now listens to Foundry's game connection itself. To check in Forge, press F12 and type `game.socket.connected`; it should say `true`.

If the import preview hits an error after you change the profile, a supersede choice, **Update existing** or **Update existing Actors**, the window now shows the error message instead of silently keeping the old preview.

Removed an old sidebar hook that Foundry V13 and V14 no longer fire; the Manager button in the Items sidebar is unchanged. No settings or saved data change.

## 0.120.0 — 2026-11-28

**Pull and Back up world use GitHub again.** The section on the Import tab is **Pull from GitHub** and the Export action is **Back up world to GitHub**; GitLab is no longer used and nothing is sent there. Enter the repository as `owner/name`. A campaign repository saved under its GitLab name (`ashen-gate-group/ashen-gate-supplement`) reads as its GitHub home `robbmcgaw/ashen-gate-supplement`, and the backup repository defaults to it. Tokens are GitHub fine-grained personal access tokens made for that one repository: Contents set to Read-only to pull, Contents set to Read and write to back up. Each is kept on this device only and sent to `api.github.com` only. **Each device needs its tokens pasted in once:** a GitLab token still saved on a device is cleared the first time a GM opens the world and is never used. The first Check for updates after this says nothing has been pulled yet; pull once and it compares as before. A backup is still one commit to a private repository, never to the default branch; it now writes every ticked file in that commit, and a backup where nothing changed makes no commit. The tidier Pull section of 0.118.0 (settings folded into one line once saved) stays.

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.119.0 — 2026-11-12

- **The original look is the default again, for everyone.** Standard (warm gold on charcoal, the look from before the skins) now stays dark under **Match system**, like the original, which had no light mode; only choosing **Light** gives its parchment look. Other skins still follow the computer.
- **The world look returns to Standard once.** A world that saved another skin (Tiles was the default for a while) is set back to Standard the first time the GM loads it, with one notice. A skin you pick for the world afterwards is kept, and each person's own skin choice is untouched.
- Every My Appearance slider and switch works on Standard as before.

## 0.118.3 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.118.2 — 2026-11-09

**Standard is back, and it is the default again.** The original Ashen Gate look (warm gold on charcoal) returns as **Ashen Gate — Standard**, first in the My Appearance skin list and the world default. It is the shared kit's own look: no stylesheet or fonts of its own, so every My Appearance slider and switch (text size, spacing, control height, corners, borders, shadows, line height, letter spacing, Contrast boost, reduced motion) works on it exactly as on the other skins. Its dark mode is the original Standard (one colour is a step lighter: the red, #e1827b instead of #e0817a, so it reads 4.5:1 on its own pale-red fill like every skin's); its light mode is the old Parchment palette (light parchment with ink and bronze), so Light, Dark and Match system all work. The id is the original `ag-default`, so a world or a person that chose Standard before 0.117.0 gets it back with no change to their setting. Tiles, Pane, Hairline, Chrome 98, Slab and Broadsheet stay as they are. The retired Parchment, High Contrast and Moss Plum ids now fall back to Standard. No world data changes. Tests are mocked; check it in Forge: open My Appearance, pick Standard, try Light, Dark and a few sliders.

## 0.118.1 — 2026-11-09

The GM Dock layout's Utilities button tooltip now says "group rolls, roll tables and conditions" (the party stash and Award Gold moved to Ashen Gate | Party Fund, which has its own Dock entry). Text only; no layout, order or setting changes. Tests are mocked.

## 0.118.0 — 2026-11-09

**Pull and Back up are GitLab only, and the Pull section is tidier.** The GitHub option is gone from Pull (Import tab) and Back up world (GM Setup, Export): no Service choice, no GitHub code path, and any GitHub token still saved on a device is cleared the first time a GM opens the world. A project saved under its old GitHub name (`robbmcgaw/ashen-gate-supplement`) reads as its GitLab home `ashen-gate-group/ashen-gate-supplement`. The section is now **Pull from GitLab**: once a project and a token are saved, the settings fold into one line (project · branch · folders · token saved) with **Change settings**; **Check for updates** and **Find packs** lead, and **Pull selected packs** appears once there are packs to pull. Sync's notices say GitLab. Nothing in the world changes; Sync, its preview and the backup's safety rules work exactly as before.

## 0.117.0 — 2026-11-09

**Six new skins, each in Light and Dark. Tiles is the new default.**

- The skins are **Tiles** (the default: a calm canvas with content in rounded tiles), **Pane** (restrained frosted glass), **Hairline** (quiet one-pixel rules, dark by default), **Chrome 98** (grey bevelled desktop), **Slab** (flat, bold, thick borders) and **Broadsheet** (editorial print). Standard, Parchment, High Contrast and Moss Plum are retired: **Contrast boost** (My Appearance > Accessibility) replaces High Contrast on every skin, and a saved choice of a retired skin simply shows Tiles. Nothing saved is rewritten.
- My Appearance > Skin has a new **Light or dark** setting (Light, Dark or Match system; default Match system, saved on this device and applied at once). Each skin card previews both looks. `html[data-ag-scheme]` now follows the mode in use, and `api.appearance` state gains `mode`.
- Each skin ships its own fonts (OFL licence texts beside them), loaded only while that skin is in use. Pane has a Low effects fallback (no blur).
- A skin is now one data file in `scripts/skins/` plus one stylesheet; `docs/skin-contract.md` says how, and one test (`skins-contract.test.mjs`) checks every skin in both modes (contrast, scoping, fonts, licences).
- Windows of modules without Manager keep the shared kit look (warm gold on charcoal); Battle Sim's Battle Ledger look now yields to any Manager skin except Tiles (Battle Sim 0.11.5).
- Tests are mocked: in Forge open My Appearance > Skin, try each skin in Light, Dark and Match system, then open a few Ashen Gate windows.

**My Appearance: make the look your own (sliders, colours, accessibility), applied at once.**

- New sections in My Appearance: **Skin**, **Colours** (accent hue, saturation and lightness, background and text lightness), **Type & size** (text size, heading size, line height, letter spacing, plus the existing Compact and Comfortable size), **Spacing & shape** (padding and gaps, control height, corner radius, control corners, border width and strength, shadow strength) and **Accessibility** (Contrast boost, Reduce motion, Low effects). Every control has a number box, a reset arrow, and a live preview strip and contrast readout beside it. **Reset all…**, **Copy preset** and **Paste preset…** move your settings to another browser or to a friend.
- Everything applies as you make it and is saved on this device; there is no Save or Cancel any more (skin, size, chat style and module looks included). Done closes the window.
- Text stays readable: a setting that would drop text below 4.5:1 or control edges below 3:1 is limited, and the Contrast box and the slider say why. **Contrast boost** raises the targets in any skin (Boosted: text 7:1, edges 4.5:1; Maximum: 12:1 and 7:1 with 2px borders). **Low effects** turns off backdrop blur and glow and softens shadows.
- GM Setup > General: **Set default look…** opens the same window for everyone's default values (text size, spacing, colours and so on); **Clear default look…** removes them. A player's own value always wins, key by key; the world skin is still chosen in the skin cards.
- `api.appearance` gains `listSliders`, `getOverrides`, `setOverride(s)`, `resetOverride(s)`, `getAdjustments`, `exportPreset`, `importPreset` and the GM-only `getWorldOverrides`, `setWorldOverrides`, `resetWorldOverrides`; `getState()` adds `overrides` and `adjustments`. The contract stays `ag-appearance/1`; `<html>` gains `data-ag-motion`, `data-ag-effects` and `data-ag-contrast` while a person has asked for them. Details in docs/ui-ux-guidelines.md section 13b.
- Two new settings: `appearanceOverrides` (client, one JSON string, validated on every read) and `worldAppearanceOverrides` (world, GM only). Nothing existing is changed or migrated; with no values set every window looks as before.
- Tests are mocked: open My Appearance in Forge, drag a slider and watch a window change.

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.116.0 — 2026-11-09

**Pull and Back up work with GitLab.** Pull from GitHub (Import tab) and Back up world to GitHub (GM Setup and Export) each get a *Service* choice: GitLab or GitHub. For GitLab, enter the project as `group/project` and use a GitLab token (Preferences > Access tokens): `read_api` to pull, `api` to back up. Pull reads the branch, the whole file list and every file at one commit, as before; Check for updates works the same. A GitLab backup keeps every safety rule (private project only, never the default branch, one commit for all files), refuses a token whose account is below the Developer role, and sends only the files whose content changed. Each service keeps its own token on this device, so a token is only ever sent to the service it was made for. A device with nothing saved starts on GitLab; settings saved before this version stay on GitHub until you switch, and switching Backup to GitLab with the old default repository in the box picks the GitLab project `ashen-gate-group/ashen-gate-supplement`. No world data changes.

## 0.115.1 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.115.0 — 2026-11-06

**Headquarters files can carry Decoration records.** Headquarters 0.21.0 makes decorations a record type of their own (`entity_type: "Decoration"`, id `FAC-DECOR-*`), kept in the same facilities file as the Facility records. Manager now recognises a file whose records are all Facility or Decoration (a bare list, or `records[]` with no `schema_version`) as a Headquarters file, previews each row as Facility or Decoration and hands the file to Headquarters as before. Sync and the result panel list Decoration rows with the other Headquarters records, and the link check finds a decoration through Headquarters' own list. Nothing else changes: Headquarters still adds only ids it does not have yet (an existing id is kept), and an older Headquarters keeps working with a Facility-only file.

## 0.114.0 — 2026-11-06

**GM Setup hints are one line; the longer explanations are in Help. With the Dock module's settings in Modules, the Player Dock and GM Dock sub-tabs are gone.**

- **Changed (GM Setup, Scenes > Live):** the hints under General, Player Dock, GM Dock, Developer Tools and Scenes > Live, and the World backup text, are one line each. What they said before is in the Help window: the GM Setup paragraph, the Dock module and GM dock paragraphs, the Scenes paragraph, the Who can read imported Items paragraph, Back up and export, and two new paragraphs, Test players and Developer Tools.
- **Changed (GM Setup):** when the Dock module hosts its settings in Modules > Player Dock and Modules > GM Dock, GM Setup has General, Core sources and Developer Tools only (the two Dock sub-tabs only pointed at Modules). A remembered Player Dock or GM Dock sub-tab opens General. With no Dock module the two sub-tabs and their settings are as before, and with an older Dock they still show the Open Dock settings… button.
- **Changed (GM Setup > General):** the two directory filters (Show players only Player Handouts in the Items tab, and the Players folder in the Actors tab) now sit in General, in a Directory filters section, with or without the Dock module. Their saved values are unchanged.

## 0.113.2 — 2026-11-06

**Fixed: Core links, Restore Ashen Gate text and Undo no longer cut an Item off from its package record.** Writing an Item's whole `system` in one step (adopting a core item, undoing an adopt, restoring crafted text) also replaced the Item's flags in Foundry V14 with dnd5e, which removed Manager's source binding. The next Sync then saw an unmanaged Item with the record's name and refused to create the record. The Item's own flags are now sent back with every such write, so the source binding and the core link stay. Items already cut off are not repaired: delete or rename them, then Sync again.

- **Changed (Sync):** the refusal "An unmanaged document with this name exists" now names the blocking document, its folder and id, for example "(Alchemy - Items, id XYZ); delete or rename it first". The same goes for a rename that is refused because the new name is taken.

## 0.113.1 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.113.0 — 2026-11-06

**One way to back up and export, one place for player access.** Several overlapping tools are folded into the ones that cover the job.

- **Changed (Items > Export):** **Back up world now…** is the first and main action; **Export edited records…** is the second (the offline file the world-to-pack reconcile reads). **Export selected / local edits…** is folded into it: tick records under Records, then tick *Only the N records ticked under Records* in the dialog (the Records Actions menu has **Export edited records…** as a shortcut). `api.exportEdits` takes `onlyUuids` for the same thing.
- **Removed (Items > Export):** *Export everything*, *Back up before play*, *Export changed since last export* and *Copy summary* (More), and the public `api.backup()`. The stored `worldExportSnapshot` setting is left as it is; nothing reads it any more.
- **Changed (Items > Checks):** one **Player access** section. Pick a kind (Items, Journal entries, Actors), then **Hide…** or **Release…** to see the records by folder, untick what should stay as it is, and confirm. It replaces *Release player-visible records* (find-and-release in one go). **Release items in use…** is a preset button in the same section.
- **Removed (Items > Checks):** *Release player-visible records* and *Make materials visible to players…* (Release…, kind Items, covers Materials; Release items in use… covers what your party uses). Hide works on Items only. The Pre-session check line and the Help paragraphs point at Player access.
- **Changed (Modules tab):** the buttons are **Turn on for players**, **Turn off for players** and **Turn off all**, and the card badge reads *On for players* or *Off for players*, so "hide from players" means one thing (Player access in Items > Checks). What each button does is unchanged.
- **Text:** the Help paragraphs for the above, and the README, say the same.

## 0.112.2 — 2026-11-06

**Counts read properly, and a few small targets and labels are tidied.**

- **Fixed:** counts in messages, confirmation buttons and the windows say "1 record" / "2 records", not "record(s)" (about 200 places in Import, Sync, Items, Folders, Core links, Assets and Scenes). Where a count changed a verb it now agrees ("1 ticked document was left as it is").
- **Fixed:** Items > Browse: the name of each record is a full-height button (it was 18 px tall, under the 24 px target size).
- **Fixed:** inline code in hints and tables (`core_ref`, file names) no longer drops below the 13 px text floor.
- **Text:** GM Setup's sub-tabs are "Player Dock" and "GM Dock", as in Modules and the Dock's own window (they said "Player dock" and "GM dock").
- **Text:** Modules: a card no longer prints the module's internal id under its name (the Codex card showed `ashen-gate-locations`), and a module without a Player Access control says "This version has no Player Access control." instead of naming a contract.

## 0.112.1 — 2026-11-06

**Sync no longer reports dnd5e's own changes as work to do or as your edits.** On a world imported moments earlier from the same pack, the sync preview listed about 740 records to overwrite and about 720 as "Kept: edited in your world", though nothing had been touched.

- **Fixed:** Sync now compares a record the way dnd5e stores it. A value the system drops (an Item's old `system.activation`), stores as text (an activity's `range.value`), or renames is no longer a difference, and it is never called a GM edit. The normal form comes from dnd5e itself (a throwaway document built from the package fields, never saved), for the record's own fields and for the Items inside an Actor. A real change still shows: it differs from both the package and the last import. *Update existing actors* on the Import tab uses the same rule, so it no longer plans an Item update for a dropped field.
- **Fixed:** Sync matches the `data-ag-ref` cells of a record's text (the links in recipe, material and item descriptions) to their links, as the import preview already did, so those Items are no longer listed as differing.
- **Fixed:** text that differs only in how the browser writes it (`&#x27;` and `'`, `&middot;` and `·`) is the same text, inside link text too.
- **Fixed:** Scenes > Live: Save as layer…, Save as mood… and Apply to scene are off until a fine-tune control has been moved, with "Move a fine-tune control to enable these." beside them (they used to open an error).
- **Fixed:** keyboard focus stays on the control you used (filter chips, buttons that redraw the window) after the window redraws.
- **Fixed:** expected refusals (nothing ticked, no choice made) show as a warning without a red console error and stack.
- **Text:** Sync from package no longer names a person or a "sandbox" pack; the README says Sync hands shops to Merchants.

## 0.112.0 — 2026-11-06

**Faster import preview and Apply on big worlds, and faster Browse and icon picks.** No result, order or message changes.

- Faster import preview. On a world of about 2,000 imported records, previewing a re-import took minutes because every record scanned every world document again. The preview now reads the world once, and Apply no longer rebuilds each document's baseline just to read its id. Measured on a mocked 1,980-record world: preview 3.5 min to 1.2 s, Apply 2.9 min to 2.5 s.
- Faster Actor matching. Matching an Actor record to its world Actor reads the Actor's flags instead of copying the whole Actor for every record.
- Faster Browse grouping. Sorting a grouped Browse list and the facet value lists no longer rebuild a collator on every comparison (grouped by Owner or Pack: about 125 ms to 11 ms at 2,400 rows).
- Faster definition lookups. `resolve`, `list` and `readSource` on the definition reader find a record's rows by id in one step instead of scanning every row (listing 2,300 records: 44 ms to 12 ms).
- Faster smart icon picks. The folder lists for an icon concept are built once per icon index, and a name word's forms once per record, not once per candidate file.
- No settings or saved data change.

## 0.111.7 — 2026-11-05

Fix: Modules > Player Dock / GM Dock. The Dock's form now gets a bounded pane and scrolls inside it with its own Cancel / Save Changes footer pinned (CSS only). Text: the GM dock layout's Utilities tooltip no longer mentions shops (they moved to Merchants); it reads "Open Utilities: party stash, Award Gold, group rolls and conditions", the same as the Dock's and Utilities' entries. No settings or saved data change.

## 0.111.6 — 2026-11-05

**Clean-up from the Manager audit. No behaviour changes.**

- **Removed:** the unused macro loader (`scripts/macros.js`) and the empty `macros/` folder (the Macros tab left in 0.16.0; nothing loaded them), with the tests that only pinned them. Macro records in packages still import.
- **Removed:** three sample files nothing loads (`demo-package-update.json`, `template-package.json`, `AG_Manager_FolderLinks_v0.6.0_Test.json`).
- **Fixed:** the *Download template example* file (GM Setup > Developer Tools) is now a valid `ag-foundry-import/0.2` package (it was 0.1 with an `example_only` record).
- **Tidied:** a Library filter binding for a select that no longer exists, unused imports, one unused local and one unused CSS selector; `package.json` no longer carries a stale version.
- **Check in Forge:** GM Setup > Developer Tools > download the template example and load it on the Import tab: it previews without errors.

## 0.111.5 — 2026-11-05

**Sync no longer stops on an older Renown.** Previewing a Sync that carries a Renown (factions) file, with a Renown too old to update existing records, threw "notes is not defined" instead of showing the plan. The note that Renown needs an update was written to a list that was not passed in.

- **Fixed:** the Sync plan now receives its notes list when it plans the records other modules own, so the "Renown needs an update to refresh existing factions and deities" note appears on the Sync page and the preview completes.
- **Check in Forge:** with a Renown that does not offer update mode (or a test world where it is disabled), choose a package folder or ZIP that includes a factions file with ids already in the world, open Sync, and press the preview: the plan lists the factions as untouched and shows the note; no error toast.
- **Tests:** a mocked planSync with an older Renown stand-in.

## 0.111.4 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.111.3 — 2026-11-05

**Shops and the party purse moved to their own modules; Manager follows.** Shops left Ashen Gate | Utilities for **Ashen Gate | Merchants**, and the party purse for **Ashen Gate | Party Fund**.

- **Shop import.** The Shop, Service and MerchantList records are handed to Merchants' `shops.importShops` when that module is active, and to Utilities' older `shops` api (up to 0.48.1) otherwise. A Merchants that is waiting for Utilities to be updated is skipped. The preview and the "needs" note name Merchants. Ledger entries and Sync name the hand-off Merchants.
- **Links to shops.** A `SHOP-` link resolves against Merchants' shops first and Utilities' second; the preview says "Merchants record".
- **Backup.** The Shops backup file reads Merchants' export first and Utilities' second. Pre-session check and the world export list Merchants and Party Fund.
- No settings or saved data change.

## 0.111.2 — 2026-11-04

**Form controls are easier to see on Parchment.** The resting border of buttons, inputs and selects was a faint hairline (about 1.5:1 against its surroundings on Parchment), so fields were hard to find.

- **Changed:** the Parchment border colour is darker, so every control edge is at least 3:1 against the surface, the sunken field fill and the raised card fill. Lines and dividers that use the same colour are darker too. Standard is unchanged on purpose: its border is the shared kit default in every module, so darkening it is a kit-wide change. High Contrast and Moss Plum are unchanged.
- **Skin fallback:** a personal skin that was removed or is unknown now falls back to the world default skin, and if that is also unknown to Standard. This was already how the controller resolved it; it is now covered by tests. Saved choices are never rewritten, so a skin that comes back is picked up again.
- **Unchanged:** the `ag-appearance/1` contract, its state fields and the setting keys.
- **Tests:** the skin contrast test computes the resting control edge from the skin tokens for all four skins; Parchment is held to 3:1, and Standard's recorded gap stays.

## 0.111.1 — 2026-11-04

**Sync says why a required link has no target.** After a Sync, Recipes showed `Required link ITEM-ALCHEMY-HEALING-DRAUGHT: missing.` with no hint whether the Item was never written, was refused, or is archived.

- **Changed:** the message now ends with the reason: the Item is archived in Manager (restore it), the Sync did not write it and why (a retired id, an unmanaged document with the same name, archived by hand), the record is in the package but no world document carries its id (not created, or its Manager source flag was lost), or no chosen file carries it.
- **Plan notes:** a record that needs another record this Sync refuses to write (and no live world document carries) gets a note on the Sync page before you run it ("its required link X will not bind because this Sync does not write that record: reason"). The Sync still runs as before.
- **Safer lookup:** a required link that finds no target re-reads the world once before it is reported, so a document created or restored earlier in the same run is never missed. Adopted (core-linked) Items keep their Ashen Gate source id and are found as before.
- **Re-run:** running the same Sync again binds the links as soon as the target exists; nothing is duplicated and no Actor, flag or play state is rewritten.
- **Check in Forge:** (1) Items directory: search the 8 Items (Healing Draught, Antitoxin, Potion of Climbing, Potion of Greater Healing, Potion of Superior Healing, Potion of Fire Resistance, Potion of Supreme Healing, Iron Caltrops). For each, note whether it exists, whether it sits in an Archive folder, and whether Manager (Items > Records) shows it as an Ashen Gate record. (2) Choose the same two ZIPs again and press the plan button: the Sync page now lists a note for each Recipe whose Item is refused, with the reason. (3) Fix what it names (rename or delete a same-name copy you made yourself, restore an archived Item), preview again, run the Sync, and the failures should be gone.

## 0.111.0 — 2026-11-04

**Appearance, stage 1b: a real contract, four skins, a scheme attribute, Module looks and a Dock entry.** Appearance stays in General Manager.

- **Contract `ag-appearance/1`** replaces `ag-appearance/0.1-beta`. The old string stays on the API as `legacyContract`. Character Hub 0.76.2 and Utilities 0.46.0 accept both strings.
- **`data-ag-scheme="dark|light"`** is set on `<html>` beside `data-ag-skin`, from a `scheme` each skin declares (Standard, High Contrast and Moss Plum dark; Parchment light). `listSkins()` and `getState()` report it, and Manager calls the hook `ag-appearance.changed` after a change.
- **Four skins.** Standard, Parchment, High Contrast and Moss Plum stay. Removed: Slate, Ember, Verdigris, Blightgreen, Cinderlight, Hearthfire, Frostbound, Daylight, Stone Tablet, Tome Pages, Ledger Book, Field Journal, Frontier Map, Black Ink, Iron and Ember (and their seven stylesheets). A saved choice naming one of them shows Standard (or the GM's world default, for a personal choice) and is left in the settings; nothing is rewritten, so there is no migration. Save in My Appearance no longer rewrites your personal skin unless you changed it. Contrast (text 4.5:1, High Contrast 7:1) is checked for all four, and the declared scheme is checked against each skin's colours.
- **Module looks** in My Appearance (per device, saved with Save My Appearance): lists each active module that declares `flags.ashen-gate.appearance.ownLook` in its `module.json` and offers `api.appearanceLook = {isOn(), wants(), setOn(bool)}`. The module keeps its own setting. A declaring module with no working API is listed as unavailable with a reason and never breaks the window. `scripts/check.mjs` fails a module that declares `ownLook` without documenting it.
- **Appearance entry in the Dock** (players and GM, group Setup), registered through the shared `ag-dock-register.mjs`; it opens My Appearance. Without the Dock nothing changes: the Settings entry, Utilities and the Hub still open it.
- **`api.appearance.getState()` is appearance only.** The player-screen settings it used to return (sidebar tabs, dock corner, auto-collapse, handouts and Players-folder filters, the dock switches) are no longer in it. Manager's own code reads them from its controller, and the Dock reads its own state, so nothing in the suite changes.
- **Help** says which parts of Foundry a skin restyles.
- **Check in Forge:** (1) My Appearance as GM and as a player: four skin cards; pick each, Save, and in the console `document.documentElement.dataset.agSkin` and `.agScheme` match (Parchment is `light`). (2) In GM Setup > General set the world default to Moss Plum. (3) Set `userSkin` to a removed id, e.g. `game.settings.set('ashen-gate-manager','userSkin','ag-slate')`, reload: the window shows the world default and `game.settings.get('ashen-gate-manager','userSkin')` still returns `ag-slate`. (4) Module looks shows "No module offers its own look" until a module declares one. (5) With the Dock on, the dock menu has Appearance for players and the GM; it opens My Appearance. With the Dock off, the Settings entry still works.

## 0.110.3 — 2026-11-04

**Sync files existing documents into the cleaned-up folders.** The 2026-11-03 content cleanup renamed pack folders (no Sandbox, Development, Hunting-Skinning or Approved Creatures folders). Sync never re-filed documents already in your world, so they would have stayed in the old folders.

- **Added:** Sync's preview has a **Folder moves** section and a count badge listing each old folder, its new folder and how many documents move. Running the Sync moves them first. A run that has nothing else to do shows "Only folder moves" and needs no typed phrase.
- **Moves:** Sandbox/Vendor Finds, Sandbox/Fluff Items and Sandbox/Resister Keepsakes to Items/Vendor Finds, Items/Fluff Items and Items/Resister Keepsakes; Development/Professions to Professions/Tier N - Apprentice or Journeyman/<Profession> - Recipes, Items or Field Materials (by record id); Professions/Hunting-Skinning/Perks to Professions/Hunting/Perks; Professions/Artistry/Professions to Professions/Definitions; Bestiary/Approved Creatures to Bestiary/Ashen Creatures.
- **Safe:** only documents Manager imported (by record id) that still sit in the exact old folder move; anything you filed elsewhere, anything Manager did not import and the old folders themselves are left alone. Nothing is deleted. The destination folder is created when missing and reused when it exists. These moves keep no done marker, so a second preview says nothing to do.
- **Unchanged:** the creature moves from Draft Frontier Creatures and Draft Ashen Additions still run on their own when the world opens.

## 0.110.2 — 2026-11-03

Registers its own entry with the Ashen Gate | Dock.

- **Added:** when the Dock module is on, this module now registers Manager with it through `ag-dock/1` (label, icon, group, order and who sees it are the same as the Dock's built-in table, so the docks look exactly as before). It registers when the Dock starts and, if the Dock is already running, at ready.
- **Unchanged:** with the Dock missing, off, or on another contract, nothing happens and nothing can throw; the module opens from its own launcher as always. No settings, saved data or windows change.

## 0.110.1 — 2026-11-04

**Pre-session check: Battle Sim Multiattack data.** When Ashen Gate | Battle Sim is on, one line lists the creatures in the world that have a Multiattack or Extra Attack feature without valid Battle Sim data (WARN with their names; PASS when there are none). Nothing is shown when Battle Sim is off or too old to offer `api.checkRoster`. Read-only: it asks Battle Sim's own check and writes nothing. To fix a creature, correct its record's `flags.ashen-gate-battle-sim.multiattack` in the content pack and re-import. No setting, data or dependency change. Tests are mocked Foundry; they prove the logic, not the live V14 UI.
## 0.110.0 — 2026-11-04

**Existing Actors now receive the Active Effects the pack puts on their features.** The pack is gaining structured effects on the embedded Items of creatures (a feature that applies a condition, linked from its activity). New Actors got them when created, but updating an existing Actor skipped every Item `effects` array, so your world's creatures never received one.

- With *Also update Actors from the package* (Sync) or *Update existing actors* (Import), the update now carries the package's effects on the Items it put on the Actor. An effect is matched by its package `_id` (the same `_id` the activities link to). One the live Item lacks is added, even when the last import already had it (row says "Added effects"); an equal one is left alone; one the package changed since the last import is updated field by field; one you edited by hand, with the package unchanged, is kept and listed under **Kept: your Actor edits** as "<Effect> effect on <Item>" with the 0.108.1 *Use the package value* choice (Sync).
- The activity links (`system.activities.<id>.effects`) and any new activities travel with the Item's other package-owned values as before; effects are written first so a link points at an effect that exists. Created effects keep their package `_id`.
- Never deleted, never created, never touched: a live effect the package does not have, effects on the Actor itself, effects on Items you added, no Item is created or deleted for an effect. Art, biography, HP, XP and ownership rules are unchanged. A second run says nothing to do. Creating an Actor is unchanged.
- An effect with no usable `_id` in the package is reported in the row and not carried (fix it in the pack). Saved data: no migration. Tests are mocked Foundry; they prove the logic, not the live V14 embedded-document writes.

## 0.109.0 — 2026-11-04

**The Dock's settings live in the Modules area, and the Pre-session check watches the Dock.** With Ashen Gate | Dock 0.2.0 or later on, the Modules tab gets two more sub-tabs, **Player Dock** and **GM Dock**, next to **Modules**. The Dock draws its settings form there; this window only supplies the container (`ag-dock-setup/1`). Without the Dock, or with Dock 0.1.0, the Modules tab looks exactly as before.

- **Hosted form.** Typed edits, scroll position and the focused control survive this window redrawing (the form is detached before a redraw and attached after). Switching between Player Dock and GM Dock keeps one draft; leaving for the Modules sub-tab, another tab or closing the window asks first when there are unsaved changes ("Keep editing" is the default).
- **One place.** This module tells the Dock where its settings live, so the Dock's own window, its Configure Settings button, its keybinding and the GM dock's Customize… all open Modules > Player Dock or GM Dock while it is hosted here. Turn this module off and the Dock opens its own window again.
- **GM Setup > Player dock and GM dock** now point to Modules > Player Dock and GM Dock (a button each) instead of "Managed by the Dock module". The directory filters (Player Handouts, Players folder) stay under Player dock. With Dock 0.1.0 the old pointer and its Open Dock settings… button stay.
- **Pre-session check: Dock module.** When the Dock is on, one line reports it: PASS when it is running, FAIL when it is on but not running (the docks are not drawn), WARN when it stands by. Nothing is shown when the Dock is off.
- No setting key removed or changed; no data change. Tests are mocked Foundry and DOM; they prove the logic, the markup and the wiring, not the live V14 layout.

## 0.108.2 — 2026-11-04

**Existing Actors now receive Battle Sim's Multiattack data.** The packs carry `flags.ashen-gate-battle-sim.multiattack` on Multiattack and Extra Attack Items. New Actors got it, but updating an existing Actor skipped all Item flags, so Sync said "already matches" and Battle Sim kept listing those features as having no structured Multiattack data. The data was right; the Actor update did not carry it.

- With *Also update Actors from the package* (Sync) or *Update existing actors* (Import), the Actor update now carries Item flags from an explicit allow-list of namespaces, starting with `ashen-gate-battle-sim` (every key under it). Manager's own flags, dnd5e's and other modules' flags are never touched; another namespace is a one-line addition to the list.
- An Item without the flag gets it (row says "Added Battle Sim data"). A value the package changed since the last import replaces the old one. A value you edited by hand, with the package unchanged, is kept and listed under **Kept: your Actor edits** as "Battle Sim multiattack on <Item>", with the 0.108.1 *Use the package value* choice (Sync). Items are matched as before; no Item is created or deleted for a flag; art, biography, HP, XP and ownership rules are unchanged; a second run says nothing to do.
- Saved data: no migration; the first Sync after updating fills in the missing flags. Tests are mocked Foundry; they prove the logic, not the live V14 window.

## 0.108.1 — 2026-11-04

**Sync no longer says an Actor "already matches the package" when it is keeping your edits, and lets you choose the package value.** With *Also update Actors from the package* on, an Actor field you changed that the package had not changed since the last import was kept silently, so an Actor whose token disposition was Neutral while the package says Hostile was reported as matching. The data is unchanged; this is a transparency and control fix.

- The row now says what is kept: "No package changes since your last import. Kept your values: Token disposition is Neutral (the package says Hostile)." (with the keeping-your-art sentence when art is kept). A row with real updates lists both. New **Kept: your Actor edits** group and an "Actors with kept edits" badge.
- **Use the package value** per field, or for every kept edit of one kind (**Keep all of this kind** undoes it). Nothing changes by default. The package value is written like any other owned field; the run asks a separate confirmation naming the Actor count and fields (**Replace my edits**, Cancel is the default). GM only. Art and the biography are never offered; HP, XP, level, conditions, items you added, ownership and folder are untouched; tokens already placed on scenes are not changed.
- Import with *Update existing actors* also reports kept edits (no longer "Unchanged") but has no opt-in. Saved data: no change, no migration. Tests are mocked Foundry; they prove the logic and markup, not the live V14 window.

## 0.108.0 — 2026-11-04

**General Manager hands the docks to the Dock module when it is installed and on.** With Ashen Gate | Dock active, this module no longer draws the player dock or the GM dock and no longer hides or moves anything on the players' screen; the Dock does all of it, looking and behaving the same. With the Dock off or not installed, everything here works exactly as in 0.107.1.

- **One dock, never two.** This module declares in its manifest (`flags.ashen-gate.defersDockTo = ag-dock/1`) that it defers, and the Dock declares that it provides `ag-dock/1`; each side reads the other's `active` state and manifest flag once at load, so the order the modules load in does not matter. An older General Manager (before 0.108.0) makes the Dock stand by, so exactly one dock runs in every combination.
- **What stands down while the Dock is on:** the player dock, the GM dock, the sidebar tab hiding, start-collapsed, the chat and Settings auto-collapse, the scene-controls hiding and docking, the players list hiding and the launcher hiding. The directory filters (*Show players only Player Handouts*, *Show players only the Players folder*) stay here and keep working.
- **GM Setup > Player dock and GM dock** show *Managed by the Dock module* with an **Open Dock settings…** button instead of the dock controls (the directory filters stay under Player dock). Nothing is lost: every setting key is still registered and keeps its value, so turning the Dock module off brings the old controls and the old dock back.
- `api.gmDock.customize()` opens the Dock's GM Dock tab while the Dock is on, and the old Customize window otherwise.
- The old three sidebar switches are no longer copied into the checklist while the Dock is on (the Dock reads them itself); no setting is written or removed by this release.
- Install order does not matter: update this module, then install and enable the Dock, or the other way round. Saved data: no change, no migration. Tests are mocked Foundry and DOM; they prove the logic, the markup and the wiring, not the live V14 layout.

## 0.107.1 — 2026-11-03

**The player dock's Ashen Gate menu offers Downtime.** Ashen Gate | Downtime (new module) has an Actors-sidebar launcher like the other player-facing modules, and the dock menu now lists it with the same name and icon, so a player with the dock keeps access. It is shown only when Downtime is installed and enabled and its Player Access allows the player. Nothing else changes; no saved data.

## 0.107.0 — 2026-11-03

**Players with the dock no longer see the Actors sidebar launchers, and the dock settings are in one place.**

- **Launchers hide while the dock shows.** For a player, while the player dock is showing, the Ashen Gate launcher buttons at the top of the Actors tab are hidden: the dock's Ashen Gate menu opens the same windows. A minimized dock still counts as showing. With the dock off, or in a world without General Manager, every launcher behaves as before. GMs are never affected. The group is hidden with CSS keyed on a `body[data-agm-hide-launchers]` hook Manager owns, so it leaves no gap, is skipped by Tab, and no other module's code is touched. If keyboard focus was on a launcher when it hid, it moves to the dock's Ashen Gate button.
- **New switch, on by default:** GM Setup > Player dock > Launchers > *Hide the Actors sidebar launchers while the dock is showing*. Untick it and Save Changes to show the launchers beside the dock again.
- **GM Setup regrouped.** *Player screen* is now **Player dock**, in three groups: **Dock** (Show the player dock, corner, scene controls under the dock, pull the scene navigation left), **Hide Foundry's own interface** (Tabs players keep, directory filters, Region Controls and Journal Notes, the players list, collapse and auto-collapse) and **Launchers**. The GM dock settings (Show the GM dock, Customize…) have their own **GM dock** sub-tab next to it, out of General. Controls only moved: same setting keys, same defaults, same saved values.
- Saved data: one new world setting, `hideLaunchersWithDock` (default on); nothing existing changes; no migration. Tests are mocked Foundry and DOM; they prove the logic, the markup and the wiring, not the live V14 layout.
- Check in Forge: (1) as GM, GM Setup: sub-tabs General, Player dock, GM dock, Core sources, Developer Tools; Player dock shows Dock, Hide Foundry's own interface, Launchers; GM dock shows Show the GM dock and Customize…; your own Actors tab still shows the launchers. (2) Tick *Show the player dock* and leave the new switch ticked, Save Changes. As a player (second browser) with Player Access on for some modules: the Actors tab has no Ashen Gate buttons and no gap, and the dock's Ashen Gate menu lists the windows. (3) Minimize the dock: still no launchers. (4) GM Setup: untick the new switch, Save Changes: the launchers appear at once for the player. (5) Re-tick it, then untick *Show the player dock*, Save Changes: the launchers appear. (6) Player, dock on: Tab through the Actors tab; focus never lands on a hidden button.

## 0.106.1 — 2026-11-03

**Fix: importing the same pack file again no longer says "update" for records that did not change.**

- After an import, Manager turns the `[[AGREF:ID|Label]]` markers and `data-ag-ref` cells in a description into links, and remembers that linked text as the last import. The next preview compared the package's unlinked text with it, so every such record showed as "update" (and again after each apply). The planner now treats a marker or ref cell and its link as the same text when the words between them are identical and each link points at the right document (the one with that id, or for a ref cell one of the record's refs for that relation). A link to any other document, a changed source text, and an in-world edit are still reported as before (update, update, local edit or conflict). The comparison is shared with Sync (`scripts/rich-link-match.js`).
- Saved data: none; no data changed. Tests are mocked Foundry; they prove the planner, not the live V14 world.
- Check in Forge: (1) General Manager > import a pack file (for example the Materials file), check the import, then apply it. (2) Check the same file again: it should say 0 update (those records "unchanged"). (3) Change a sentence of one record in the source file and preview: only that record says update; apply, then check again: 0 update. (4) Edit a description in the world and preview the unchanged file: that record shows as a kept local edit, not an update.

## 0.106.0 — 2026-11-03

**Battle Sim is now on the GM dock.**

- New default GM dock entry **Battle Sim** under *Run the table*, after Renown. It opens Battle Sim through its public `api.open()` and is left out while that module is inactive or has no `open()`, like the other module entries. It can be hidden and reordered in **Customize…**. A layout saved by 0.105.0 gets it added at the end (visible) without being rewritten; use Customize to move it. The player dock is unchanged.
- Saved data: none. Tests are mocked Foundry and DOM; they prove the model and wiring, not the live V14 layout.
- Check in Forge: (1) with Battle Sim enabled, reload as GM: the dock shows Battle Sim after Renown (or, if you customized the dock before, at the end of the list); click it and Battle Sim opens. (2) Customize…: Battle Sim is listed; untick it, Save Changes: it disappears; tick it again to bring it back. (3) Disable the Battle Sim module and reload: the entry is gone. (4) As a player: no GM dock, player dock unchanged.

## 0.105.0 — 2026-11-03

**New GM dock: your own navigation, floating like the player dock. It only adds; nothing else in Foundry is hidden or moved.**

- **GM dock.** A group of buttons in a screen corner (top left by default), with the same look, keyboard and ARIA behaviour as the player dock: real buttons with an icon and text, toggles with `aria-pressed`, a minimize handle that is remembered per user in this browser, scrolls inside itself when taller than the window, stays in front of Ashen Gate and Foundry windows and under Foundry's dialogs. *Run the table*: Combat, Conditions, Codex, Utilities, Quest Log, Renown. *Prep and rules*: Professions, Skill Trees, Cinders, Headquarters. *Setup*: Manager, Foundry Settings, User Settings. Then **Customize…**. Round Music and Macros buttons and your portrait (character image, else user avatar) sit in the top row. Module entries open that module's own window through its public `api.open()` and are left out while the module is not active; you are never gated by Player Access.
- **Show the GM dock** in GM Setup > General (a setting for this device, on by default, saved with Save Changes), next to **Customize the GM dock…**.
- **Customize…** (GM only): tick entries on or off, reorder by dragging or with Move up / Move down, add, rename and remove headings, choose the corner, add your own entries by dropping or pasting a Journal, Scene, Actor, Roll Table, Playlist or Macro link or UUID (documents open their sheet, macros run; a deleted one shows as a disabled "(Missing)" entry) and **Reset to defaults**. Nothing is kept until Save Changes. Your layout is a per-user setting (`gmDockLayout`, follows you to any device); the corner is a setting for this device. A missing or unreadable saved layout simply shows the built-in one.
- **Shared code.** The dock shell, helpers, pressed-state sync, sidebar-tab toggles and hook wiring moved to `scripts/dock-core.js`; the player dock uses it and behaves exactly as before.
- Saved data: three new settings (`gmDock`, `gmDockCorner`, `gmDockLayout`); nothing existing is changed; no migration. Tests are mocked Foundry and DOM; they prove the model, wiring and markup, not the live V14 layout.
- Check in Forge: (1) reload as GM: the dock shows top left with Music and Macros round buttons, your portrait and the minimize handle; the sidebar, hotbar and scene controls are unchanged. (2) Click Combat, Conditions, Codex, Foundry Settings, User Settings: each opens, and the toggles close on the second press. (3) Minimize, reload: it stays minimized. (4) GM Setup > General > GM dock: untick Show the GM dock, Save Changes: the dock disappears; tick and save: it returns. (5) Customize…: hide an entry, move another with Move up, drag a row, add a heading, drop a Journal from the sidebar into Add an entry and Add entry, Save Changes: the dock redraws with your choices; reload and they stay. Delete that Journal: its button shows "(Missing)" and is disabled. (6) Reset to defaults then Save Changes restores the built-in list. (7) Shrink the browser window: the dock body scrolls inside the dock. (8) Log in as a player: no GM dock; the player dock is as before.

## 0.104.0 — 2026-11-03

**The NPC Codex moved to Codex > People; the dock's Music and Macros buttons are smaller and sit beside your portrait.**

- **NPC Codex moved to Codex > People** (Ashen Gate | Codex 0.54.0+). Removed from Manager: the NPC Codex tab (the window now has five tabs: Import, Items, Modules, Scenes, GM Setup), the player NPC Codex window and its Game Settings entry, the *Reveal to…* control in an NPC Actor sheet's header menu (Codex has *Reveal in People…*), the Manager card in Player Access, the NPC Codex note in GM Setup, and the old Items view. A remembered `codex` tab or Items view lands on Import / Items > Browse.
- **Browse and reference links** now point at Codex: an NPC row has **Open in Codex > People** (the extra "NPC Codex" row kind is gone; `type:person` finds it), and a player's NPC link opens Codex > People when Codex reveals that person to them. Help and the Pre-session check say where it went; the check now also counts NPCs whose old reveals are not yet copied to People (a read-only dry run, `api.people.copyPending()`).
- **`api.codex` still works, deprecated.** It forwards every old method to `api.people` of Codex (same names) so Quest Log and the Character Hub keep working until they switch. With Codex off or older it answers `{ok: false, message: 'NPC Codex moved to Codex > People: enable Ashen Gate | Codex.'}` and never throws. `api.playerAccess` is no longer published; Manager's `ashen-gate-manager.codexForPlayer` query handler is gone (players ask Codex's own).
- **Your data is untouched.** `flags.ashen-gate-manager.codex` on every NPC and the `codexPlayerAccess` setting stay stored in your world, unused. The world backup's `npc_codex` section keeps its name and shape: it now comes from Codex (`api.people.backupLayer()`, same rows plus `group`), and falls back to reading Manager's old flags (read only) when Codex is missing. World export also leaves out `flags.ashen-gate-locations.people`. A Supersede run also updates the connections list kept in Codex.
- **Player dock: Music and Macros are smaller and moved.** Both are now 28px round icon buttons (a 36px touch target) in the dock's top row, right beside the character portrait (Music, then Macros, then the minimize handle). Ashen Gate and Combat go back to their normal full width. Without a portrait (no Character Hub, or no character) the two buttons sit in the same place, so the dock does not jump. Toggle behaviour, pressed state, labels, notices and focus are unchanged; they hide with the rest when the dock is minimized.
- Saved data: none written; no migration. Tests are mocked Foundry; they prove the forwarder, the backup source and the markup, not the live layout.
- Check in Forge: (1) as GM, open General Manager: five tabs, no NPC Codex tab; Help has the "NPC Codex moved to Codex > People" paragraph; Modules lists no General Manager card. (2) Open an NPC Actor sheet header menu: no *Reveal to…* from Manager. (3) Items > Browse: search an NPC; its row shows **Open in Codex > People** and it opens Codex on that person. (4) Modules > Run pre-session check: a People line under Migration. (5) As a player (or a Test player) with the dock on: Music and Macros are small round buttons beside your portrait; press each; Ashen Gate and Combat are full width again. (6) Disable Codex, reload, run `game.modules.get('ashen-gate-manager').api.codex.list()` in the console: it returns the "moved" message, no error.

## 0.103.1 — 2026-11-03

**One name for the places module: Codex.** Locations is now shown as **Codex** (Ashen Gate | Codex) everywhere in the suite. Wording only; no behaviour change.

- **Renamed where it names the module, window or launcher:** the player dock's Ashen Gate menu entry, the Modules tab and Player Access lists, the pre-session check lines, Sync and Import messages ("Codex is not active: enable Codex", "Handing N Locations records to Codex"), the travel modifier scope's module title, Help and README.
- **Fixed wording:** the import result said Locations was opened from the Items sidebar launcher; Codex's launcher is in the Scenes sidebar (Codex > Places tab).
- **Unchanged on purpose:** where the word names the data kind (the Locations backup section and `locations.json`, the Sync "Locations" count, the Locations record folder), API and id names.
- Saved data: none; no migration. Tests are mocked Foundry. Check in Forge: as a player the dock's Ashen Gate menu says **Codex**; GM Modules tab lists **Codex**; with Codex disabled, Sync preview says "Codex is not active: enable Codex to import this record."

## 0.103.0 — 2026-11-02

**Player dock: Music and Macros buttons.** A small round music-note button now sits on the Ashen Gate row, to its right. It opens Foundry's Playlists tab (what is playing, and your own volume sliders) and a second press puts things back.

- **True toggle.** Pressing it opens the sidebar on Playlists (expanding it if it was collapsed); pressing it again returns to the tab that was open before and re-collapses the sidebar if the dock had expanded it. If you change tab or collapse the sidebar yourself, the button follows (it shows as pressed only while Playlists is showing).
- **Same rules as the rest of the dock.** Players only, only while the dock is on, even if the Playlists tab is hidden from players in the sidebar checklist. Round, 44px, icon only with the name "Music" for screen readers and a tooltip, a heavier border when pressed, keyboard order right after Ashen Gate.
- **Macros button too.** A matching round button (code icon) sits right of **Combat** and shows or hides the Macros tab with the same toggle rules, gating and fail-soft notice ("The macros could not be opened from here.").
- **Locations from the dock.** The Ashen Gate menu's Locations entry already calls the Locations module's own `open()`; it never went through the Character Hub, and a test now pins that.
- **Fails soft.** If this Foundry cannot open the tab you get "The music controls could not be opened from here."; the other dock buttons and popout position memory are unchanged.
- Saved data: none; no migration. Docs: README, Help (Player screen), Player dock setting hint. Tests are mocked Foundry; they prove the markup, aria state and toggle logic, not the live layout.
- Check in Forge: as a player (or a Test player) with the dock on, press the round note beside **Ashen Gate**: the sidebar opens on Playlists and the button shows a heavier border. Press it again: back to the previous tab. Collapse the sidebar yourself and the button un-presses. Tab from Ashen Gate lands on it.

## 0.102.1 — 2026-11-02

**Fixed: "Weather agBlightWarpedShimmer is not available in this world".** Red rain, Blight haze and Warped shimmer were never added to the weather list (only Ash fall, Spore drift and Glass motes were), because their shader classes were looked up before the canvas existed. They are now found at start-up, and added again once the game is ready if they were missing. Scenes that already picked them keep their choice.
- **Ash tint is now only a tint.** It used to switch on Foundry's snow as well, which is why *Ash tint* made snow fall and *Ash fall* looked like a plain tint. Ash tint now changes the colour grade only; **Ash fall** is the one with falling ash. A scene that already has Ash tint on keeps its snow until you remove and re-add the layer.

- Tests are mocked Foundry. Check in Forge: update Manager, reload, Scenes > Moods & layers > add **Warped shimmer** to the current scene, then press Apply. No error, and Scene Config > Basics > Weather lists all six *Blight:* choices.

## 0.102.0 — 2026-11-02

**World backup: your portrait and token art now reaches GitHub.** The backup gains a **Portrait and token art** box that writes `world-backup/art.json` (schema `ag-art-export/0.1`) beside the existing files. It lists, for each imported Actor, Item and Journal whose art you changed, the portrait path and (for Actors) the prototype token's image, size, scale and dynamic ring, so the content pack and a fresh world can learn the art you linked in Items > Assets.

- **Why `manager-edits.json` never had it.** "Art is always yours": edit detection skips every art path, and an unedited field is written from the import baseline, which holds the package's art. So every record showed the stock image. That file's shape is unchanged; the art lives in the new file.
- **File shape.** `{schema, world, rows:[{id, document_type, name, img, token?:{src, ring?, width, height, scale}, prototype:true, changed:[...]}]}`, rows sorted by id, no timestamps (a rerun on an unchanged world is identical), paths as stored (Forge URLs and `%20` kept). Full description in `docs/world-backup.md`.
- **Only what you changed.** A row appears only when the art differs from the record's stored default. Left out: player characters, scene tokens (only the prototype token), icons Manager picked itself, placeholder icons, Roll Tables and Macros, documents Manager did not import.
- **GM only, read-only.** New `api.exportArt()` (GM only, throws for anyone else) returns the same object; nothing is downloaded and nothing in the world is written. New box starts ticked (a saved choice keeps its other ticks).
- Saved data: none; no migration. Docs: README, `docs/world-backup.md`, Help (Back up world to GitHub). Tests are mocked Foundry; they prove the logic and file shape, not a live backup.
- Check in Forge: update Manager, Items > Export > Back up world now… (leave Portrait and token art ticked), then open `world-backup/art.json` on the backup branch; an Actor you linked art to should list its `img` and `token.src`.

## 0.101.0 — 2026-11-02

**Player dock: the combat tracker pop-out comes back where you left it.** When you drag or resize the combat tracker that the dock opens, close it and open it again from the dock, it now returns to the same spot and size instead of Foundry's default place. The same applies to any other sidebar tab the dock opens as a pop-out window.

- **Per user, per browser.** The position is kept in this browser's local storage under the signed-in user (key `agm-dock-window:<user id>:<tab id>`), so it never reaches the world, other players or another computer, and no world setting, flag or document is written.
- **Saved when you move, resize or close it.** A short pause after you let go of the window frame or it changes size, and once more when it closes (the dock's second press or the window's own X). Nothing is written when the position has not changed.
- **Always on screen.** On reopening, the saved rectangle is fitted into the current browser window: never wider or taller than it, never smaller than a minimum, and moved fully inside, so a smaller window or another monitor cannot hide it. A missing or damaged saved value is ignored and the pop-out opens exactly as before.
- **Fails soft.** Every Foundry call is feature-detected; if this Foundry does not report a position, the dock behaves as in 0.100.0. The dock's second press still closes the pop-out.
- Saved data: new browser-local keys only; no migration. Docs: README (player dock), Help (Player screen). Tests are mocked Foundry; they prove the saving, restoring, clamping and per-user keys, not how the live window moves.
- Check in Forge: as a player (or a Test player) open **Combat** from the dock, drag and resize the tracker, close it (press Combat again or use its X), press **Combat** again; it should return to the same place and size. Shrink the browser window, then reopen it from the dock; it should sit fully inside.

## 0.100.0 — 2026-11-01

**Sync preview: a record held back by a retired id can be allowed again.** In Import > Sync, the **Refused** group of the sync preview "This id was deleted by an earlier sync and stays retired" now has **Allow these ids again…** (GM only) and **Allow again…** on each row. It asks "Allow N ids again?", explains that the ids were removed by an earlier Sync, that allowing them lets the next Sync create the records again from the pack and that nothing else changes, and on **Allow ids** (never the default button) removes only those ids from the world setting `syncRetiredIds`, then previews again. The Refused section stays open and the scroll position and focus are kept.

- **Superseded ids stay retired.** An old id that a `supersedes` replaced is never allowed. From now on those ids are also written to a new hidden world setting `syncSupersededIds`. Older data cannot tell them apart, so an id is allowed only when the package being previewed carries a record with that exact id and no `supersedes` in the package names it as an old id; otherwise the row says it stays retired.
- **Enforced in the data layer.** `api.sync.allowRetiredIds(ids)` (GM only, throws for anyone else) returns `{allowed, unchanged, refused:[{id, reason}]}`, removes only the ids it allows and is safe to run again. It needs a Sync preview that carries each id.
- Saved data: `syncSupersededIds` is new (empty by default); `syncRetiredIds` is only read and shortened; no migration, no World document is written. Docs: README (Sync), Help (Sync from package). Tests are mocked Foundry; they prove the logic, the preview HTML and the confirmation text, not the live dialog or window.
- Check in Forge: preview a Sync with a pack whose records sit in Refused with the retired-id reason; press **Allow these ids again…**, read the dialog, press **Allow ids**; the group should drop those rows and the Create group should list them. Then run Sync with every pack file chosen.

## 0.99.0 — 2026-11-01

**New: six Blight weather effects in the Scenes tab.** *Ash fall*, *Spore drift*, *Red rain*, *Blight haze*, *Glass motes* and *Warped shimmer* are now one-click layers under **Scenes > Moods & layers > Add a layer**, each with a light colour grade, and they are choices in Scene Config > Basics > **Weather** (*Blight: Ash fall* and so on, in the same list as Foundry's own). They moved here from Locations (0.41.0 to 0.43.1), where they did not belong: they are scene moods and have nothing to do with Locations. Players see them with no permission. Update Locations to 0.44.0 at the same time.

- **Same six ids** (`agBlightAshFall`, `agBlightSporeDrift`, `agBlightRedRain`, `agBlightHaze`, `agBlightGlassMotes`, `agBlightWarpedShimmer`) and the same `Blight: ` labels, so a scene that already picked one keeps it and draws the same thing.
- **One fixed look each, no strength control.** Each effect draws what Locations drew at its default strength (2, Moderate). The old Scene flag `flags.ashen-gate-locations.blightStrength` is **ignored** (including a 0 that used to switch the effect off); it is left in the scene untouched and harmless.
- **Two old layers renamed, ids kept.** The colour-only layers *Ash fall* (`ash-fall`) and *Blight haze* (`blight-haze`) are now **Ash tint** and **Sickly tint**, so the new weather layers can take the names *Ash fall* and *Blight haze*. Favourites, saved looks and layers already on a scene follow the ids. A world that saved its own layer list gets the new names on any copy you have not edited (a layer you edited or renamed keeps your name); the six new layers appear under Add a layer, or with **Add missing defaults** if your world kept its own list.
- **Reduced motion and No flashing.** With the system's reduce-motion preference on, the drift slows to a crawl and the pulse, wink and flicker stop. **Glass motes** (winking) and **Warped shimmer** (flickering lights) are marked as flashing: the **No flashing** switch refuses to add them, keeps them out of Random weather, and a scene that already uses them draws them without the wink and flicker while it is on (the setting is read when the weather is drawn). The other four do not flash. Random weather proposes the six like any other weather layer.
- **Fails soft.** Each effect is added only when Foundry has what it needs (`CONFIG.weatherEffects`, the particle generator, the weather shader classes); a missing piece skips just those effects, logs one console line and never throws. A layer whose weather is missing refuses with a clear message and changes nothing.
- Docs: README (Scenes), Help (Scenes), `docs/scene-effects.md`. Tests are mocked Foundry; they prove registration, ids and labels, the fixed look, the layers and renames, flashing and motion handling, not how the effects look on a live canvas.
- Check in Forge: Scene Config > Basics > Weather lists the six *Blight:* choices; Scenes > Moods & layers > Add a layer lists the six new layers and *Ash tint* / *Sickly tint*; an existing scene that used a Blight effect still shows it.

## 0.98.0 — 2026-11-01

**New: Test players.** Pick one or more of your world's player users in **GM Setup > General > Test players**; those users see every Ashen Gate module as if its Player Access were on, while your other players keep following each module's own setting. Item and journal permissions are unchanged, and a Test player gets no GM power.

- The list is the world setting `ashen-gate-manager.testPlayers` (an array of User ids, default none, not shown in Foundry's Game Settings). Only the GM can change it: GM Setup refuses anyone else and a write by a non-GM user is cancelled. Also `api.testPlayers` (`contract: 'ag-test-players/1'`, `get()`, GM-only `set(ids)`).
- The Modules tab shows a **Test players: on** note on each player-facing module's card while the list is not empty. The NPC Codex and the player dock follow the same rule for a Test player.
- Check in Forge: GM Setup > General > Test players: tick your test account, Save Changes. Log in as that user in a second browser with Player Access off in each module and confirm each launcher appears; a normal player must not see them.

## 0.97.0 — 2026-11-01

- **Back up world now… can include Skill Trees, Cinders, Profession Ledger and Headquarters state.** Four new tick boxes, ticked by default (a choice you saved earlier keeps its other ticks; only the new boxes start ticked): **Skill Trees layouts and progress** (`world-backup/skill-trees.json`, `ag-skill-trees-state-export/0.1`, Skill Trees 0.25.0), **Cinders instances and Strain** (`cinders.json`, `ag-cinders-state-export/0.1`, Cinders 0.17.0), **Profession Ledger state** (`ledger.json`, `ag-ledger-state-export/0.1`, Profession Ledger 0.44.0) and **Headquarters state** (`headquarters.json`, `ag-headquarters-state-export/0.1`, Headquarters 0.16.0). Each is that module's own GM-only `api.exportState()` written exactly as returned. All four are **play state**, not content: the dialog hint, Help, README and `docs/world-backup.md` say so, the content reconcile skips unknown schemas, and nothing is ever imported. A module that is missing, off or too old to offer `exportState` is skipped with a plain reason (for example "update Cinders"); one that throws is skipped as "it could not be read just now". Same write path and safety as the other types: private repository only, never the default branch, one commit, the token never in any message, an unticked box is neither written nor removed from the branch, GM only. The GPT-facing backup list (`docs/perks-and-modifiers-for-gpt.md`) lists the new files as read-only play state.
- **Core links: Ashen Gate crafted items are link only.** Adopting a core item used to replace the world Item's whole `system`, so a crafted "Padded Bedroll" or "Patchwork Blanket" showed a core Bedroll's or Blanket's description, weight, price and activities. An item is crafted when its stored source definition has `created_by_recipe_id`, `profession_id` or `tierId`, or it has Ashen Gate activities or effects. For those, Core links now only stores the link and may take the core item's image, and only while the item's own image is the default placeholder. The scan says **Link only: this is an Ashen Gate crafted item** on those rows. Plain gear (no crafting fields) adopts exactly as before; Undo last core link handles both.
- **Items > Checks > Restore Ashen Gate text on linked crafted items…** (GM only). Repairs Items an earlier version already adopted: for world Items with a core link marked adopted AND a crafting definition, it puts back `system.description`, `system.weight`, `system.price` and `system.activities` from the Ashen Gate record stored on the Item (the import baseline in `managedFields`, or `definition.foundry.data.system` when the Item carries it; only the parts that record has). Quantity, the source label, name, folder and ownership are not touched, plain gear is never touched, and an Item with nothing stored is listed and left alone. The preview counts how many change; the confirmation is **Restore N items** on the right, Cancel on the left. Chunked and idempotent (a restored Item is no longer marked adopted); what was replaced is kept on the Item (`craftedRestore` flag) and `api.craftedRestore.undo()` puts it back. Links from activities to effects are made again by the next Sync or re-import.
- **Sync fills an empty source label on unchanged Items.** Sync did not write records that already match the package, so Items imported before 0.91.0 never got the Custom Label "Ashen Gate" unless the maintenance button was run. The same apply step now also fills an EMPTY `system.source.custom` on Manager-imported Items found already up to date: one batched write per 50 Items that lack it, nothing for an Item that already has a label (a label you typed is never replaced), and a record kept because you edited it is not touched. The result line adds "N source labels set". **Set Ashen Gate source label…** stays as the catch-up.
- Saved data: Core Links gains `adoptedPaths: ['img']` on crafted links and a `craftedRestore` flag on restored Items; nothing is migrated and older saved state reads as before. Tests are mocked Foundry and a mocked GitHub; the live Forge window, a real commit, a real world's crafted Items and Foundry's handling of the replacing `system` write have not been seen.

## 0.96.0 — 2026-11-01

- **NPC Codex: edit the NPC's text in your world.** NPC Codex > an NPC > **Edit details** now holds the name, role, appearance, signature line, wants, knows, portrayal, session role and GM notes (one note per line) as editable fields; the stat block stays read-only. Edits are a layer over the pack record, stored in the Codex state (`edits`) on the Actor, never in the stored record, so a Sync or re-import that rereads the pack cannot overwrite them. The Codex reads your text first, so players see the edited text for any field you have revealed. A field you changed carries **Edited in your world** and **Revert to pack text** (puts the pack text back in the box; Save Changes then drops the edit). Save Changes saves everything on the page; typed edits show **Unsaved changes** and survive a re-render, and switching section or tab asks before discarding them. GM only, enforced in the service (`api.codex.setDetails(id, {edits: {role: 'Harbour clerk'}})`, `{edits: {role: null}}` or `revertEdit(id, 'role')` to revert); length caps match learned and notes (name 200, role 400, GM notes 8000, the rest 4000). Portrayal, session role and GM notes are never revealable and never reach a player, edited or not. The Actor, its name and its sheet are not changed.
- **Status: Alive, Deceased or Unknown** (default Alive), a dropdown on Edit details saved with Save Changes and kept in the Codex state (`status`). It is a revealable field like the others, so a player sees it only when you reveal **Status** to them; hidden, nothing about it reaches the player. It shows as a small text chip beside the name (**Deceased**, **Status unknown**). No preset or default reveal includes it: **Reveal basics** and **Reveal everything player-safe** leave it hidden, so reveal it on its own. It does not touch the Actor, tokens or combat.
- **One "Only you" chip.** The GM view shows a single small **Only you** chip beside the NPC's name while the NPC is hidden from players or its record is GM-only, instead of a tag on every GM-only field. GM-only fields carry a quiet cue: a muted left border and a lock icon with the tooltip "Only you" (and text for screen readers).
- **World backup carries the layer.** `manager-edits.json` (the **Edited Actors** tick) gains an additive `npc_codex` array beside `records` and `world_only`: per NPC with saved Codex state, the edits, status, learned text, notes, GM-added links, discovery and per-field reveals (world-local Actor ids with `actor_names`). The schema string stays `ag-world-edits/0.1`; readers that ignore unknown keys are unaffected. The Codex export and restore carry `edits` and `status` too (same `ag-npc-codex-export/0.1`).
- Saved data: the Codex flag gains `edits` and `status`; older saved state reads as no edits and Alive, no migration. The tab was renamed from Notes & links to **Edit details**. Tests are mocked Foundry and source-text checks; the live Forge window, a real Sync over an edited NPC and a player's codex have not been seen.

## 0.95.0 — 2026-10-31

- **Items > Checks > Items your players use > Release items in use…** (GM only). Releases to players just the Items the current party uses, one tier at a time, instead of everything. Skill Trees shows or unlocks a perk for a player only when the perk Item is readable by players, and Manager imports Items GM-only; this raises exactly the ones in use. Characters are world Actors of type character that a non-GM user owns.
- **Professions** (read through the Profession Ledger's `getProfessions`): for each profession a character holds, its perks and recipes at the character's current tier and below, never above, plus the materials those recipes need and the items they make. Artistry disciplines are professions too, so they follow the same rule. Tier order is the Ledger's (Apprentice, Journeyman, Expert, Artisan, Master); a record's tier is read from its stored definition (`tier`, `tierId`, `tier_id` or `tier_requirement`), and one with no readable tier is left alone.
- **Cinders** (read through the Cinders and Skill Trees public APIs): for each bound Cinder, its signature ability and passive; its core powers whose `tier_requirement` is no higher than the points the character has earned on the Cinder's tree; and the enhancements (-P / -M / -G) only of powers the character has unlocked. When the points or a requirement cannot be read, only the powers already unlocked and the next one are released.
- **Same rules as Materials visible to players:** approved and player-visible records only, a default of None is raised to Observer and nothing is ever lowered, per-player ownership and Item content are untouched, Items you hid on purpose are skipped, and Manager's baseline flag is written so a later Sync keeps the choice. Professions and Cinders nobody uses, draft, GM-only and reveal-gated records, Items on Actors and non-Ashen-Gate Items are never touched. The preview is grouped by character and profession or Cinder and counts only Items that would change; the button is **Release N items** on the right, Cancel on the left. Writes are chunked, re-runnable and idempotent; run it again after a tier-up. If Profession Ledger, Cinders or Skill Trees is missing, that part is skipped with a plain note. Nothing is posted to chat.
- Saved data: only the default ownership and Manager's ownership baseline flag of the chosen Items change. Tests are mocked Foundry; the live Forge window, a real Ledger or Cinders world and a player's Skill Trees tab have not been seen.

## 0.94.0 — 2026-10-31

- **Fix: the NPC Codex no longer says "Unknown user." for players.** Foundry V14 hands a query handler the requesting User document (`options.user`) and sets no `userId`; the GM's client now reads the sender from `options.user.id` (falling back to `userId` / `from`) and only refuses when none resolves. Every GM-side re-check is unchanged: the request is answered only on a GM client, only while player access is on, and only with the reveals for characters that player owns. No other Ashen Gate module registers a query handler.
- **Player dock stays in front of windows.** The dock now sits in a layer above Ashen Gate and Foundry windows (Character Hub, Skill Trees, Locations, Quest Log, character and item sheets), so a window dragged over it no longer hides it and its buttons keep working while a window sits partly behind. It stays under Foundry's dialogs, tooltips and notifications (tooltips and notifications use higher layers; dialogs are lifted one step above the dock while it is shown), and a minimized dock keeps its previous layering and can still be covered. The dock covers only its own box and passes every click outside it through. The token controls docked under it keep their previous layering.
- Saved data: nothing changes. Tests are mocked Foundry and a CSS text check; the live V14 stacking and a player's real codex request have not been seen.

## 0.93.0 — 2026-10-31

- **Back up world now… can include Party characters.** New tick box **Party characters**, ticked by default (a choice you saved earlier keeps its other ticks; only this new box starts ticked). It writes `world-backup/party.json`, a slim, readable copy of the players' character sheets so Claude can read them from the backup instead of a hand export. This is **play state** (it holds character sheets), in its own schema `ag-party-sheets-export/0.1`; the content reconcile lists and skips it and it is never imported.
- **Who:** world characters that a non-GM user owns, sorted by name. GM-owned characters, NPCs and characters nobody plays are left out.
- **What each character has:** Actor id, name, owner, level, classes (levels and subclass), species and background, ability scores and save proficiency, skill proficiency, HP max and temporary max, AC, speed, initiative bonus, armor, weapon, tool and language proficiencies, currency, features (source, activation and a plain-text description of at most 600 characters), spells (level, prepared, school) and inventory (type, quantity, equipped, attuned, rarity). No biography, notes, private text, effects or flags, and no timestamps.
- **Ashen Gate state** is read only through the public APIs of Profession Ledger (professions and selected perks), Cinders (bound Cinders and unlocked powers) and Skill Trees (points per tree), and only when that module is active and has the call. Otherwise that part of the file says `skipped` with the reason. Nothing was added to those modules.
- Same write path and safety as the other types: private repository only, never the default branch, one commit, the token never in any message, and an unticked box is neither written nor removed from the branch. The dialog hint, Help, README and `docs/world-backup.md` say it holds play state.
- Saved data: nothing changes. Tests are mocked Foundry and a mocked GitHub; a real world's sheets and a real commit have not been seen.

## 0.92.0 — 2026-10-31

- **Crimson, the tenth Cinder, is recognised in Items > Assets.** Files named like `Crimson_Cinder_Stage_01.webp` to `_05` are grouped as one Crimson row, matched to the Crimson Cinder record by name and linked to the Cinder itself, like the other nine. Zero-padded stage numbers (`_01`) already worked and are now covered by a test.
- **A further Cinder needs no update.** Manager also recognises the one-word name of any Cinder record (a MUT-* record) imported in the world, dropping a trailing " Cinder" (so "Scarlet Cinder" gives `Scarlet_Cinder_Stage_1.webp`). Ashen Gate | Cinders has no public call that lists its Cinders, so the names come from Manager's own imported records; nothing was added to Cinders. Without any such record the fixed ten names are used.
- A name still has to be a whole word and the only Cinder name in the file, next to the word "stage" and a number; any other file goes to the normal record matching as before.
- Help and README list the new name. Saved data: nothing changes. Tests are mocked Foundry; the live Assets window has not been seen.

## 0.91.0 — 2026-10-31

- **Every Ashen Gate Item shows "Ashen Gate" as its source.** Items Manager creates from an Ashen Gate record (import, Sync create or recreate, and the Items it creates on an Actor) get the dnd5e Custom Label `Ashen Gate` (Item sheet > Configure Source > Custom Label, `system.source.custom`), which the sheet header shows. It is filled in only when the label is empty; a label you or a package set is never replaced, and nothing clears it. Book, Page, License, Rules Version and the description are not touched.
- **Re-import and Sync** fill an empty label on the Items they write (an overwrite, a full rename, a re-bind, a re-import update). An Item they leave unchanged is not written, so use the action below for those. A recreated Item keeps the label of the Item it replaces.
- **Core links adopt keeps the label.** Adopt still replaces the Item's whole `system` with the core item's, as before (so the description and the source Book now come from the core item); the Item's own Custom Label is carried across instead of being blanked, and an Item with none gets `Ashen Gate`. The adopt preview shows the same result. Undo restores the old `system` as before.
- **Set Ashen Gate source label…** (Items > Checks, GM only, checked in the data layer). For Items already in your world. The confirmation says how many Items change and how many already have a label; Set label on N is on the right and Cancel on the left. Only an empty label on a Manager-imported world Item is filled; running it again changes nothing more. Items that did not come from an Ashen Gate record are never touched.
- Saved data: no migration runs by itself; the action above is opt-in. Tests are mocked Foundry; the live Checks section, the confirmation and a real import have not been seen.

## 0.90.0 — 2026-10-31

- **Back up world now… can include Renown standings.** New tick box **Renown standings and claims**, ticked by default (a choice you saved earlier keeps its other ticks; only this new box starts ticked). It writes `world-backup/standings.json` from Renown's `exportState()`: each faction's and character's standing and rank, claims, requests, uses and choices, who has discovered what, who is recruited, and Vows, in the schema `ag-factions-state-export/0.1`. This is **play state**, not content; the content reconcile does not read it. It is skipped with a plain reason when Renown is missing, off or older than 0.27.0 ("update Renown"). It uses the same write path as the other types: private repository only, never the default branch, one commit, the token never in any message, and a box you leave unticked is neither written nor removed from the branch. The dialog hint and Help say it holds play state.
- Needs Renown 0.27.0 for the standings file; every other backup type is unchanged.
- Tests are mocked Foundry and a mocked GitHub; the live dialog and a real commit have not been seen.

## 0.89.0 — 2026-10-31

Two small features: imported Materials are readable by players, and a Recipe can say what its extra gold pays for. No stored data is rewritten by an import; the maintenance action below is opt-in.

- **Materials visible to players.** A Material whose record is `approved` with `player` visibility is now created readable by every player (default ownership Observer), even while new Items are GM-only (GM Setup > Items and players), so a player can open one a gather gives them or a recipe links to (the Ledger's "Items players can't open"). A later import or Sync only raises a plain None default to Observer for such a Material: it never lowers a level, never touches a per-player ownership entry, and leaves a Material you hid on purpose alone. GM-only and draft Materials, and every other kind of Item, behave as before.
- **Make materials visible to players…** (Items > Checks > Materials visible to players; GM only, checked in the data layer). For Materials already in your world. The confirmation says how many Items change; Make N visible is on the right and Cancel on the left. It raises only a default of None to Observer, writes Manager's own ownership bookkeeping flag with it and nothing else, and reports how many were changed, already visible and skipped (not approved, GM-only or revealed later, archived, hidden on purpose). Running it again changes nothing more. Help explains it.
- **`additional_gp_flavor` on a Recipe** (optional, display only). 1 to 40 characters of lower-case letters, digits, spaces, commas, apostrophes and hyphens, no space at either end, no markup; valid only when `additional_gp` is above 0. The Import preview refuses a bad value with a message and `scripts/validate-content.mjs` does the same. It is stored with the record's definition exactly as written and never applied; the recipe preview and Browse show it as "Additional gold: 75 gp (ash and vials)". Schema note: `docs/recipe-gold-flavor-schema.md`; examples in `test-fixtures/recipe-gold-flavor/`. The Ledger does not show it yet.
- Tests are mocked Foundry; the live Items > Checks section, the confirmation and a real import have not been seen.

## 0.88.0 — 2026-10-30

New: Manager knows the `travel` modifier scope. Owner: Ashen Gate | Locations (0.37.0+).

- An `ITEM-*` or `PERK-*` record may carry a `modifiers` block with scope `travel` (targets `travel.actions`, `travel.efficiency`, `scout.precision`, `explore.range`, `condition.mitigation`; ranges and rules in `docs/modifiers-schema.md`). Manager checks the shared shape as before, then asks Locations' `api.modifiers.validate` to check each entry's target, range and `applies`, in the Import preview and again just before Apply.
- If Locations is inactive, or an older version that does not check modifiers, the import shows the existing "not checked" warning and still imports. Importing never applies a modifier; Locations reads the imported definition at play time.
- Scope `cinder` is unchanged. No stored data changes; no migration. Tests are mocked Foundry; the live Import window has not been seen.

## 0.87.0 — 2026-10-30

Back up world to GitHub: choose which types to back up, and Quests and Factions are now written in the modules' own export formats. GM only; nothing in your world is changed by a backup.

- **Choose the types.** The *Back up world now…* confirmation has one tick box per type: Edited Items, Edited Journals, Edited Actors, Edited Roll Tables, Edited Macros (together `manager-edits.json`, using the edits bundle's own record-type choice), Locations, Quests, Orders and Contracts, Factions and deities, and Shops. All are ticked the first time; your last choice is remembered on this device (a client setting) and is saved when you press **Back up**, not when you cancel. Back up is on the right, Cancel on the left; nothing ticked is refused before anything is sent.
- **Unticked means untouched.** A type left unticked is not read, not written and not removed from the branch: the commit is built on top of the branch's tree and only replaces the files that were written, so the previous file stays.
- **`quests.json` is Quest Log's Export JSON** (`schema_version` `ag-quest-source/0.1`) and **`factions.json` is Renown's Export** (`schema_version` `ag-factions-source-export/0.4`), read through the new Quest Log `api.exportSource()` and Renown `api.exportDefinitions()`. The custom `ag-world-backup/0.1` wrapper is gone, and Quest progress and Renown standings are no longer part of the backup. `manager-edits.json` stays `ag-world-edits/0.1`; Locations and Shops are unchanged. A Quest Log or Renown too old to have those methods is skipped, and the dialog says to update it.
- Every 0.86.0 safety rule is unchanged: a public repository and the default branch (and main or master) are refused before any write, the GM check is in the data layer, and the token is never put in a message.
- Help updated for the per-type choice. Needs Quest Log 0.31.0 and Renown 0.26.0 for their types.

## 0.86.0 — 2026-10-30

Back up world to GitHub. GM only; nothing in your world is changed by a backup.

- **Back up world now…** (Items > Export) copies the current state of your content to a branch of a private GitHub repository, as pretty JSON under `world-backup/`: `manager-edits.json` (edited records, the same bundle as Export edited records, including records made by hand), `locations.json` (Locations export), `quests.json` (Quests, Orders and Contracts with their source and play state, read through Quest Log's GM api), `factions.json` (Renown factions and deities, definitions only: Renown has no export of standings) and `shops.json` (Utilities shop export). A module that is missing, inactive or too old is skipped, and the confirmation says why.
- **Confirmation first.** The dialog lists every file with its size, the target repository and branch, anything left out, and says the backup includes play state (reveals, notes and standings) and goes to a private repository branch. Back up on the right, Cancel on the left.
- **Safety checks before any write.** GitHub is asked about the repository first: a repository that is not private is refused, and so is the default branch (and main or master). The GM check is in the data layer. One commit "World backup <date> <time>" holds every file; a new branch is created from the default branch, and only at the end, so a failure leaves the repository as it was. A backup with nothing changed since the last one sends nothing.
- **Settings** (GM Setup > General > World backup, saved with Save Changes): repository (default is set), branch (default `world-backup`) and a write token. The token is a separate field from the read-only Pull token, is kept on this device only, is shown back masked, and **Clear token…** removes it. It never appears in a message or the console.
- Plain-words messages for a rejected token, a token without Contents Read and write, a repository the token cannot see, a busy GitHub and no connection. The Help dialog explains what is sent and the three steps to make the token.
- Tests are mocked (Foundry and GitHub); the live Forge window and real GitHub calls have not been seen.

## 0.85.4 — 2026-10-30

Fix: the scene navigation bar sat far from the left edge for players whose scene controls are docked. Visual only and for players: GMs see the normal interface, and no permission, document or saved data changes.

- **The real cause.** The bar does not live in the middle interface column; in V14 it is inside `#ui-left-column-2`, which starts after `#ui-left-column-1`, and core reserves that first column for the scene controls: its width is `--control-columns` x 32px plus 8px gaps. Core sets `--control-columns` itself (inline on `#ui-left`) to the tool count x 40px divided by the tool strip's height, plus one. Docking turns the controls into a one-row strip about 32px tall, so core reserved 8 columns (312px, plus the 16px padding and 16px gap, so the bar started 344px in) for controls that Manager had already moved out to sit under the dock. The 0.85.0 and 0.85.3 nudges looked at the wrong container and never moved it.
- **Fix.** While the scene controls are docked, a stylesheet rule collapses that reserved column (`--control-columns: 0` and a zero-width first column) so the bar starts at the real left edge of the interface. Nothing is set on core elements by script. The controls, their tools and flyouts, and the expanded scene list are untouched. Undocking, switching the dock off, or being the GM restores core's layout.
- **Pull the scene navigation to the left** now finds the bar wherever it is (by its id, not by assuming its parent) and measures through the interface scale.
- **Diagnostics.** `<body>` carries `data-agm-nav-parent="<id of the bar's parent>"` while Manager is active (for example `ui-left-column-2`), and `data-agm-nav-shift="<px>"` while the bar is being moved.
- Tests are mocked; the live Forge layout has not been seen.

## 0.85.3 — 2026-10-30

Fix: the scene navigation bar no longer gets pushed away from the dock. Visual only and for players: GMs see the normal interface, and no permission, document or saved data changes.

- **What was wrong.** The 0.85.0 nudge assumed the bar sits at the top left of the screen and always shifted it so it started beside the dock column. In V14 core the bar sits in the middle interface column (60% wide and centred, so it starts about 20% of the screen width from the left at 100% interface scale), and the shift was applied as a `left` offset on top of that natural position, measured from the bar's own already shifted position. The result could be a large empty gap between the dock and the bar, and a stale shift when the dock moved.
- **Now collision-based.** With the dock in the top-left corner, Manager reads the bar's own natural position (its nudge switched off first, so it never measures its own shift) and moves it right only by the amount it would overlap the dock column (the dock, plus the docked token controls under it) plus a small gap. If it does not overlap, nothing is applied. The nudge is a visual `translate`, divided by the interface scale. It works the same with Monk's Scene Navigation, which keeps core's `#scene-navigation` element: Manager only nudges it if it would overlap the dock.
- **Always removed.** The nudge (`body.agm-nav-offset`, `--agm-nav-shift`) is cleared when the dock moves to another corner, is switched off or hidden, and for GMs; it is recomputed when the dock is minimized or resized, the sidebar collapses, or the window resizes. Manager sets nothing on the bar itself.
- **Diagnostic.** While Manager is nudging the bar, `<body>` carries `data-agm-nav-shift="<px>"`; the attribute is absent otherwise. If the bar is far from the left and the attribute is absent, the distance is Foundry's own layout, not Manager.
- **New setting: Pull the scene navigation to the left** (GM Setup, Player screen, Scene controls and navigation; off by default, live, players only). Foundry centres the bar, so it naturally sits about 20% of the screen width in. With the setting on, the bar moves left so its left edge sits a small gap right of the dock column and its docked token controls (dock in the top left corner), else right of Foundry's scene controls, else near the screen edge (controls docked under a dock in another corner, or hidden). It works without the dock too. It only ever moves left, except that overlapping the dock or the controls still pushes it right. Its scene list opens as before. With the setting off, only the overlap nudge applies.
- **Fix: sidebar auto-collapse was held open by "text" with nothing typed.** The typed-text check counted every non-blank value in any `input`, `textarea` or contenteditable inside the sidebar, and only skipped checkbox-like types. Number, hidden and free-text fields that always hold a value (the chat dice tray modifier showing `0`, a roll formula, hidden form fields) therefore kept the sidebar open for ever (`data-agm-idle-busy="text"`). Now only the chat message editor (`#chat-message`, its editable area; empty paragraphs, placeholders, tags, zero-width and non-breaking spaces count as empty) and genuine free-text or search fields (not read-only, disabled, hidden, number or part of the dice tray / roll controls) count. When text is the reason, the diagnostic names the element, for example `data-agm-idle-busy="text:prose-mirror#chat-message"`. The V14 core chat templates were not available locally, so the exact element that matched before is inferred from the old rule, not seen.
- Tests are mocked; the live Forge layout has not been seen.

## 0.85.2 — 2026-10-30

Player dock: new button labels and order. Visual only and for players: GMs see the normal interface, and no permission, document or saved data changes.

- **Labels.** User Configuration is now **User Settings**, Settings is now **Foundry Settings**, and Quest Tracker is now **Quest Log** (label and tooltip; it still shows or hides the tracked objectives). Every button opens on the first press and closes on the second, as before.
- **Order, top to bottom.** Combat, Conditions, Quest Log, User Settings, Foundry Settings, Ashen Gate. Conditions, Quest Log and the Ashen Gate menu still show only while their module is active and the player may open it, and appear or disappear live.
- Internal slot names, `data-agm-dock` values and the Character Hub portrait slot are unchanged. The Help and the Player dock hints in GM Setup use the new names.
- Tests are mocked; the live Forge dock has not been seen.

## 0.85.1 — 2026-10-30

Fix: the players' sidebar auto-collapse now actually collapses. Visual only and for players: GMs see the normal interface, and no permission, document or saved data changes.

- **What was wrong.** (1) V14's chat box is a `<prose-mirror id="chat-message">` whose editor is a contenteditable element, and core focuses it by itself every time the sidebar expands (`ChatLog#_toggleNotifications` calls `inputElement.focus()`). Auto-collapse counted any focused field as "in use", so after opening Chat the sidebar was held open for ever, even with an empty box. (2) The typed-text check only looked at `textarea` and `input`, so it could not see what was typed in that editor either. (3) The count started only on a render or on pointer events, and the pointer being over the sidebar blocked it. Expanding by clicking a tab (core toggles a class and fires `collapseSidebar`, no render) or by the chat keyboard shortcut therefore never began a count unless the pointer left the sidebar again. (4) The pointer flag was set by enter and cleared by leave, and it stuck when the sidebar was re-rendered under the pointer or the pointer left the window.
- **Fixed.** Only typed text (read from the contenteditable editor as well as text boxes), a focused select list, an open window or menu, the pointer really being over the sidebar, or the dock's menu keep it open. An empty chat box that has focus no longer does, and nothing is blurred. The pointer is checked with `:hover` when the count ends, so a stuck enter/leave flag recovers. The count is armed on Foundry's `renderSidebar`, `collapseSidebar` (sidebar expanded or collapsed by any path) and `changeSidebarTab` hooks, and cancelled when the sidebar collapses.
- **Open windows and menus are checked more carefully.** Core's context menu (`nav#context-menu`) exists only while open and is never inserted empty, and dialogs are `<dialog>` elements opened with `show()`, so no always-present container was found in the 14.367 source; the check now still requires one to be shown (not hidden, a dialog with `open`, a menu with entries). The Settings window ids were also wrong and are now the real ones (`#settings-config`, `#module-management`, `#controls-config`, and the User Configuration window).
- **Diagnostics.** While a count runs the page body carries `data-agm-idle-armed="<seconds>"`; when the last check found the sidebar in use it carries `data-agm-idle-busy="pointer|focus|text|window|dock-menu"`. Both are removed when the sidebar collapses or the feature is off. Inspect `<body>` in the browser devtools and report them if it still stays open.
- Nothing was wrapped or overridden. Tests are mocked (a DOM mirroring the 14.367 sidebar and chat structure, fake timers); the live Forge sidebar has not been seen.

## 0.85.0 — 2026-10-30

The player dock: User Configuration toggles, the corner setting works again, and the 0.83.0 bottom-left scene navigation is undone. Visual only and for players: GMs see the normal interface, and no permission, document or saved data changes.

- **User Configuration is a true toggle.** The first press opens your user configuration window, the second closes it, and `aria-pressed` follows the real window. The open window is found in Foundry's own registry of open windows (`foundry.applications.instances`: an instance of `foundry.applications.sheets.UserConfig` for this user that is rendered), so closing it with its own X resets the button with no bookkeeping; the dock also re-reads the state on Foundry's `renderUserConfig` and `closeUserConfig` hooks. Closing calls that window's own `close()`. Names checked against the Foundry 14.367 source.
- **Fix: the dock corner setting works again.** Since 0.83.0 *Move the scene navigation to the bottom left* forced a bottom-left stack that overrode *Player dock corner*. With it gone, the corner always applies, and the whole group follows it: the dock, the token controls row under it (when *Move players' scene controls under the player dock* is on) and the minimized handle. Corners: top left, top right, bottom left and (new) bottom right. The corner is written to `data-agm-dock-corner` on the page body whenever the dock shows, with or without docked controls.
- **Reverted: Move the scene navigation to the bottom left (0.83.0).** It reserved screen space for the scene list that players might open, and it fought the corner setting. The setting is removed from GM Setup > Player screen, and its stylesheet rules and measured sizes (`--agm-nav-h`, the stack variables, the reserved top gap above the top-left dock) are gone. The stored key `moveSceneNavigation` stays registered but hidden and is ignored, so worlds that had it on load without change and nothing is migrated.
- **Scene navigation is Foundry's own, top left, all the time.** Only when the dock is in the top-left corner is `#scene-navigation` slid to the right of the dock column (the dock, or the token controls under it if they are wider), by a measured `--agm-dock-w` and a small gap, as a relative offset (`body.agm-nav-offset`). I chose "to the right" over "below the stack" because it reserves nothing above, below or for the expanded scene list, and the navigation keeps its normal height. In any other corner it is not touched. It follows the dock when minimized.
- The tidy token controls row from 0.83.0 (group button hidden, Select, Select Targets, Measure and Find My Token in one row) is unchanged.
- Help describes all of this. Tests are mocked: the live V14 layout, the interface scale and the navigation offset have not been seen on screen.

## 0.84.1 — 2026-10-30

Fix: the player dock now follows the sidebar being collapsed or expanded. Visual only and for players: GMs see the normal interface, and no permission, document or saved data changes.

- **What was wrong.** Manager assumed Foundry marks a collapsed sidebar with a `collapsed` class on `#sidebar`. Foundry 14.367 has no such class: the state is the class `expanded` on `#sidebar-content`, exposed as `ui.sidebar.expanded`, and a fresh sidebar starts without it (collapsed). So the two dock rules keyed on `#sidebar.collapsed` never matched: the top-right player dock and the docked scene controls stayed at the wide "next to the sidebar" offset even with the sidebar collapsed, leaving a gap at the right edge. They now follow `#sidebar-content:not(.expanded)`, live, with no script.
- **Auto-collapse and the dock's Combat/Settings peek** read the state through one helper, `isSidebarExpanded` (`ui.sidebar.expanded` first, the `#sidebar-content.expanded` class as fallback, never a class on `#sidebar`). Behaviour is unchanged where Foundry reports the state; when neither can say, auto-collapse now does nothing instead of assuming the sidebar is open.
- **Start collapsed** still uses Foundry's own `ui.sidebar.collapse()`, but leaves a sidebar that is already collapsed alone (Foundry 14 starts that way) instead of firing the collapse hook for nothing.
- Nothing was wrapped or overridden; a new chat message while collapsed still shows Foundry's own popup or pip and does not expand the sidebar.
- Tests are mocked (a DOM mirroring `#sidebar > #sidebar-content.expanded`, the `expanded` getter, `collapse`/`expand`); names were checked against the Foundry 14.367 source, and the live Forge sidebar has not been seen.

## 0.84.0 — 2026-10-30

GM Setup has a new **Player screen** sub-tab, and the sidebar tab switches are one checklist. Everything is visual only and for players: GMs always see the normal interface, and no permission, document or campaign data changes.

- **GM Setup > Player screen** (next to General) gathers every setting about what players see, in five labelled groups: **Sidebar tabs**, **Directory filters** (Player Handouts in Items, the Players folder in Actors), **Scene controls and navigation**, **Player dock** (show, corner, hide the players list) and **Collapse** (start collapsed, auto-collapse seconds). Every setting that existed still exists and behaves as before; they moved out of General > Sidebar and are saved with Save Changes like the rest.
- **One checklist, "Tabs players keep"**, replaces *Hide the Journals tab*, *Hide the Compendiums tab* and *Show players only the Chat tab*. Chat is always kept; Combat, Scenes, Placeables, Actors, Items, Journals, Tables, Cards, Macros, Playlists, Compendiums and Settings can each be ticked or unticked, and tabs other modules add are listed too. **Keep everything** and **Keep Chat only** tick or untick the whole list in the form (nothing is saved until Save Changes); *Keep Chat only* also hides tabs added later, as the old switch did. An unticked tab disappears for players and the rest close up with no gap; a player who had it open lands on Chat; the dock still opens Combat and Settings.
- **Why the Journals and Compendiums switches seemed to do nothing.** The tab ids and page elements they used are the right ones for Foundry 14.367 (`journal`, `compendium`, `#sidebar-tabs`, `li > button[data-tab]`, `section#<id>`), so this was not a name mismatch. They only ever changed what *players* see: you are exempt, so on the GM screen nothing moved. And with *Show players only the Chat tab* on, they were fully overridden, because that switch already hides both. One checklist makes the state visible in one place.
- **Fix: a tab Foundry itself had hidden for a player could be shown again** when the Ashen Gate setting was switched off (a hidden tab was always un-hidden on restore). A tab is now put back exactly as it was. Tabs also re-apply after any sidebar tab redraws (`renderAbstractSidebarTab`), not only the Journal and Compendium directories, and Placeables and Macros (new in V14) are known tabs.
- **Migration (automatic, safe to repeat).** One new world setting, `playerSidebarTabs`. The first time a GM loads the world, the old settings are copied into it; the old three settings are never changed or deleted, and nothing else is written. Until it is copied (and for players meanwhile) the old settings are read as a fallback, so nobody sees a change. The mapping:
  - *Show players only the Chat tab* on: Chat kept, every other tab unticked, tabs added later hidden (Journals and Compendiums switches then did not matter, as before).
  - otherwise *Hide the Journals tab* on: Journals unticked; *Hide the Compendiums tab* on: Compendiums unticked; every other tab ticked.
  - none on: nothing is written (an empty checklist already means every tab is kept).
  Once the checklist has a saved value the old settings are ignored for good, and running the migration again changes nothing.
- Help describes the new layout. Tests are mocked: the live V14 sidebar, tab column and GM Setup layout have not been seen; ids and DOM were checked against the Foundry 14.367 source.

## 0.83.0 — 2026-10-30

The player dock, tidied, and the missing Quest Tracker button fixed. Everything is visual only and for players: GMs always see the normal interface, and no permission, document or saved data changes.

- **New setting: Move the scene navigation to the bottom left** (GM Setup > General > Sidebar, off by default, GM only, live, needs the player dock). For players the bottom left becomes one stack, top to bottom: the player dock, the token controls in a single row, then the scene navigation. The existing elements are re-anchored with CSS and measured sizes (nothing is rebuilt or moved in the page); the scene list grows upward from the navigation so it is never clipped at the bottom of the screen. It is a separate setting, not a change to *Move players' scene controls under the player dock*, so the 0.82.0 setting keeps doing exactly what it did; while the new one is on it takes over placement for players.
- **Cleaner token controls** (whenever the controls are docked, by either setting): the group button with the person icon is hidden, and only Select, Select Targets, Measure and Find My Token remain, in one horizontal row. The active-tool highlight and pop-out sub-tools are Foundry's own and unchanged. Any other tool is hidden for players, and its name is written to `data-agm-tools-hidden` on the page body so it can be reported. Nothing is hidden if the open group is not the token group.
- **Dock layout.** The minimize button is now on the same row as the portrait and Open Hub (alone and right-aligned when there is no portrait; the handle stays when minimized). User Configuration is a pill button like the others. Order, top to bottom: Combat, Settings, Conditions, Quest Tracker, User Configuration, Ashen Gate. The portrait slot (`[data-agm-dock-slot="portrait"]`) keeps its attribute and still takes no space when empty; it now sits in the top row (`.agm-dock__head`) beside the minimize button.
- **Combat, Settings, Conditions and Quest Tracker are real toggles.** The first press opens, the second closes (a pop-out with its own close; Settings or Combat opened in the sidebar goes back to the tab that was open and collapses again if the dock expanded it). `aria-pressed` follows the real state. Closing Settings by hand also stops the auto-collapse count. Conditions uses Utilities' `conditions.toggleOverlay()` and `isOverlayOpen()` when they exist, and falls back to `openOverlay()` for older Utilities.
- **Fix: the Quest Tracker (and Conditions) button appeared only after a full reload.** The dock checked each module's API and Player Access once when it was built and again only when the sidebar or scene controls redrew. Quest Log publishes its API in its own `ready` hook, which can run after the dock's first check, and a GM turning Player Access on or off changed nothing on a connected player's dock. The dock now re-reads the current module state, with nothing cached, on `ready`, on any change to an Ashen Gate module's world setting (`updateSetting`, `createSetting`, `deleteSetting`; this is how Player Access changes reach connected players, in both directions), on sidebar and scene-control draws, and with a short, bounded retry while an active module has no API yet. Buttons and the open Ashen Gate menu appear when access turns on and disappear when it turns off, without a reload. Quest Log and Utilities close their own overlays when access is turned off.
- Help describes all of this. One new world setting (`moveSceneNavigation`), read as off when absent, no migration. Tests are mocked: the live V14 layout has not been seen; core ids were checked against Foundry 14.367 source.

## 0.82.0 — 2026-10-30

More for the player dock. Everything is visual only and for players: you always see the normal interface, and no permission, document or saved data changes. Three new settings in **GM Setup > General > Sidebar** (all off by default except the 8-second timer, GM only, saved with Save Changes), plus new dock buttons.

- **Hide the players list from players.** The players / latency / FPS panel at the bottom left is hidden for players. The dock gets a **User Configuration** link (it opens the player's own user configuration window) so they can still reach it. Live.
- **Move players' scene controls under the player dock.** Needs the dock. The existing tool column is re-anchored under the dock (it is not rebuilt or moved in the page), so the scene navigation takes the top left corner. Tool selection, the highlighted tool and the pop-out sub-tools work as before. If it ever lands badly, turn the setting off. Live.
- **Auto-collapse chat and Settings after (seconds).** Default 8, 0 turns it off. When a player opens the sidebar chat or the dock's Settings, it collapses again after that long unused. It stays open while the pointer is over it, text is typed in the chat box (or the cursor is in a field), or a window or menu from it is open; any click, key press or mouse movement restarts the count. Settings gives way to Chat when it closes. You are never collapsed. Live.
- **New dock buttons.** **Quest Tracker** shows or hides Quest Log's Tracked objectives window (the player's own choice, the same one Quest Log keeps) and **Conditions** opens Utilities' Conditions window. Each appears only if its module is active and the player may open it (Player Access on), the same check as the Ashen Gate menu. Both use those modules' existing public API; nothing was added to them.
- **Minimize the dock.** A small button at the top of the dock folds it down to a single handle and back. It is a real button (keyboard and screen readers), and each player's choice is remembered on their device. The Character Hub's reserved portrait slot is unchanged and hides with the dock body.
- Help describes the settings. One new world setting (auto-collapse seconds) and two new on/off ones (players list, scene controls), read as off or 8 when absent, no migration. Tests are mocked: the live V14 scene controls, players list, sidebar and dock placement have not been seen.

## 0.81.0 — 2026-10-29

A clean, almost full-canvas screen for players. Four optional settings in **GM Setup > General > Sidebar** (all off by default, saved with Save Changes, GM only), plus the corner for the dock. Everything is visual only: no permission, document or saved data changes, and you always see the normal interface.

- **Hide Region Controls and Journal Notes from players' scene controls.** Players no longer see those two tool groups; if one was open they land on the Token controls. Live.
- **Show players only the Chat tab in the sidebar.** Every other sidebar tab (including tabs other modules add) is hidden for players, and the remaining tab sits alone with no gap. Live.
- **Start players with the sidebar collapsed.** Collapses the sidebar once when a player loads the game. Players expand and collapse it as usual afterwards, and it is not closed again by later renders or chat messages. Takes effect the next time a player loads the game.
- **Show the player dock** and **Player dock corner** (top left, top right or bottom left). A small group of buttons for players: **Combat** (opens the combat tracker), **Settings** (opens the sidebar Settings tab: Configure Settings, Manage Modules, Players, Log Out) and **Ashen Gate**, a menu of the Ashen Gate windows that player may open. A window is listed only if its module is active, has an open function, and reports Player Access on through the shared Player Access contract, the same gate its Actors launcher uses. Escape closes the menu and returns focus to the button. A slot is reserved for the Character Hub's player-portrait button.
- Help describes the settings. One new stylesheet (`player-dock.css`). Six new world settings, read as off when absent, no migration. Tests are mocked: the live V14 scene controls, sidebar and dock placement have not been seen.

## 0.80.0 — 2026-10-29

A fourth sidebar setting for players, and hidden tabs no longer leave a gap.

- **Hide the Compendiums tab from players** (GM Setup > General > Sidebar, off by default, GM only). Players no longer see the Compendiums tab; if it was open they land on Chat. You always see it. Only the tab is hidden: compendium permissions are unchanged, and links and Ashen Gate windows that open compendium entries still work for players.
- **Fix:** hiding the Journals tab left an empty space in the player's tab column. A hidden tab now gives up its whole slot, so the remaining tab icons sit together with no gap. This covers the Journals and Compendiums settings.
- Help describes the new setting. No saved data changes: one new world setting, read as off when absent, no migration. Tests are mocked: the live V14 sidebar has not been seen.

## 0.79.0 — 2026-10-29

Three optional sidebar settings for players, in **GM Setup > General > Sidebar** (all off by default, saved with Save Changes, GM only).

- **Hide the Journals tab from players.** Players no longer see the Journals tab; if it was open they land on Chat. You always see it.
- **Show players only Player Handouts in the Items tab.** Players' Items list shows just the Items inside a folder named Player Handouts (any capitals, spaces around it ignored) and its subfolders, with the folders above it; everything else, and empty folders, are hidden. With no such folder, players see an empty Items tab.
- **Show players only the Players folder in the Actors tab.** The same for Actors and a folder named Players. The Ashen Gate buttons in the Actors tab stay visible and work as before.
- All three only change what the sidebar lists. No permission changes, and journals, Items and Actors still open for players from handouts, quests, locations, character sheets, links and compendiums. They apply as soon as you save and whenever the sidebar redraws.
- Help describes them under GM Setup. No saved data changes: three new world settings, read as off when absent, no migration. Tests are mocked: the live V14 sidebar has not been seen.

## 0.78.0 — 2026-10-29

Sync warns when it holds an older GitHub pull.

- Pulling again from GitHub (Find packs, Pull selected packs) only reads the files; Sync keeps the files of the last **Preview in Sync from package**. Pressing **Preview sync** then re-checked those old files, so it showed no changes, or errors naming a file that no longer exists on the branch.
- Now, when a pull finishes at a different commit than the one Sync holds, Sync shows a notice at its top (with the short commit ids), the Pull section says Sync is holding older files, **Preview sync** and the run button are disabled with a reason, and the data layer refuses both until **Preview in Sync from package** loads the new pull. Files you chose by hand are never affected, and nothing in your world changes.
- Help describes it under Pull from GitHub.

## 0.77.0 — 2026-10-28

Export edited records.

- **New Items > Export > Export edited records…** (GM only; the data layer refuses anyone else). Pick the record types (all ticked), optionally **Include unchanged records** and **Include records not in any package**, read the preview (a count per type, then each edited record with the names of its changed fields), and download one file, `AG_World_Edits_<date>.json` (`ag-world-edits/0.1`). **Copy summary** in the preview copies the edited records' names only.
- It uses Sync's own judgement of "edited in your world", so a weight, rarity, quote or resolved link that only looks different is not listed. It covers Items (and their Manager-made effects), Journals (pages), NPC Actors (and their package Items), Roll Tables (results) and Macros. Player characters are never read.
- Each record is in the shape of the import record, so the content pack can be updated from it. Unedited fields hold the import value and edited fields the world's value. Play state (HP, spell slots, currency, resources, the biography), art, ownership, folders, ids, sort and stats are never in the file.
- Read-only: no document, flag or setting is written. Format: [`docs/world-edits-export.md`](../../docs/world-edits-export.md). API: `api.exportEdits(options)`.
- No saved data changes.

## 0.76.0 — 2026-10-28

Sync: you decide whether existing locations, routes and shops are replaced.

- **Why.** Sync always handed Locations, Routes and Shops (Services, Merchant Lists) to Locations and Utilities in update mode. The only brake was Manager's hand-off ledger, so in a world where you had already built, edited, nested or revealed locations and no hand-off was recorded, the first Sync passed every location on once and replaced its definition (text, name, parent, layout). The plain Import tab had a switch for this; Sync had none.
- **New Advanced switch "Also update existing locations, routes and shops"** (off by default, GM only, not remembered between sessions). **Off:** Sync never replaces a location, route, shop, service or merchant list that Locations or Utilities already holds, whatever the ledger says (a first hand-off included, and Also overwrite records I edited does not change it); new ones are still created. They are listed under **Kept: update switch off** with a count and the explanation "Turn on Also update existing locations, routes and shops to replace their definitions; reveal and play state is always kept". **On:** exactly as before (ledger fingerprint, Unchanged, Kept: edited in, Also overwrite records I edited).
- **Enforced when it runs, not only in the preview.** The planner stamps the switch on the plan, and the executor reads it from there (and from the live setting): with it off a plan row that says "update" for a location, route or shop is refused and logged, and Locations and Utilities are called in create-only mode.
- **Preview** shows a one-line note near those rows saying which mode applies, and a "kept: update switch off" badge.
- **Help** now says where each switch lives (plain Import file options vs Sync Advanced) and that Quest Log and Renown hand-offs are not affected by either (they have their own update mode). The plain Import switch is unchanged.
- Archive (0.75.0) and renames (0.74.0) are unaffected. No saved data changes.

## 0.75.0 — 2026-10-28

Sync: archive records that are no longer in the package, instead of deleting them.

- **New Advanced switch "Also archive records that are no longer in the package"** (off by default, GM only; the data layer refuses anyone else). It is the safe alternative to Also delete: a record Manager imported (it carries Manager's source flag with an id) that none of the ticked packs carries, for example one that moved to the reserve pack, is **archived**, not deleted. Archive is Manager's own reversible archive: the document moves to an "Ashen Gate — Archive <type>" folder, is hidden from players (default ownership None, the previous value is remembered) and keeps its permanent id, which is **not retired**. Covers Items, Journals, NPC and creature Actors, Roll Tables and Macros. With the switch on, nothing is deleted by that sync (a record the files dropped is archived instead).
- **Restored by itself.** When a later Sync includes the record again (for example you tick the reserve pack), it is listed under **Restore from the archive**, put back in its folder and made readable as before, then compared with the package as usual. Sync restores only what Sync archived; a record you archived by hand in Library stays refused until you restore it. This works whether or not the switch is on. Library's Restore now also works for archived Actors, Roll Tables and Macros.
- **Preview.** A new **Archive** group lists every record by name, grouped by type, with a count per type and a count per package (the file the records came from). The preview explains: Archive keeps everything restorable; Delete retires ids for good (the Delete group says so too). A JSON backup of every archived document downloads first, and the typed phrase is required (the data layer re-checks both). Idempotent: a second preview finds nothing left to archive.
- **Never touched:** documents without Manager's flag (never read), Character Actors, Actors a player owns, anything marked Keep, in a protected folder, on a hotbar, or with tokens on a scene (listed with the reason), and **anything a record in the ticked packs still needs**: hard references, followed through the documents those need. Those are listed under **Kept: still referenced**. Optional references do not keep a record.
- **Locations and Quest Log** own their records, so Manager only asks. It looks for `archiveLocations` / `restoreLocations` on the Locations API and `archiveQuests` / `restoreQuests` on the Quest Log API (both of a pair must exist) and passes only the ids it handed over earlier (its ledger). Until a module has them, those records appear as **Not archived: needs a Locations / Quest Log update** and are left exactly as they are. The expected shapes are in the pull request.
- No saved data changes. The switch is not remembered between sessions; archived documents carry a lifecycle flag (`archivedBy: "sync"`, `previousOwnershipDefault`) that older versions ignore.

## 0.74.0 — 2026-10-28

Sync: renames follow the package, and Actors can be updated from it.

- **Why a renamed record did not rename its world document.** Sync does compare names, but a rename was only ever one line inside an Overwrite row: it needed the typed phrase, and if you had edited the same document in any other way (a Journal page, say) the whole record was "Kept: edited in your world", name included. The normal Import never updates an existing Roll Table or Macro, blocks a Journal whose pages changed, and an Actor update there writes only name, image, token and items. Hand-off records (Locations, Routes, Shops, Renown) go to their module, which applies the name itself.
- **New "Renames" fold in the Sync preview** (`Old name → New name`, with the kind). It covers Items, Journals, Actors, Roll Tables and Macros. The same document is renamed (permanent id, uuid, links, folder, ownership, sheets and tokens stay; nothing is duplicated). A rename counts only while the world name is still the one the last import gave it: a name you changed by hand is kept, unless Also overwrite records I edited is on. A record that stays "Kept: edited in your world" for another reason is still renamed (only its name is written). A rename onto the name of an unmanaged document is refused.
- **Renames need no typed phrase** when that is all the run does (the button reads "Rename 3 records"). Any other write still needs it; the run reads this from the plan's rows, not from a flag. The backup includes renamed documents.
- **New Advanced switch "Also update Actors from the package"** (off by default, GM only; the data layer refuses anyone else). NPC Actors take the package's new stat block by a three-way comparison (last import, world, package): what the package changed is written (abilities, skills, traits, AC, max HP, name, the package's embedded items, features and spells), what it did not change is left alone. Kept: art and token settings you set, ownership, folder, items you added, item uses and quantities, current HP (until the NPC is back at its imported HP; never above the new max) and the biography unless it is still as imported. Only embedded items carrying the package's mark are ever removed; one whose type changed is replaced by a new one (diffing cannot change a type in place), and items you added are never touched. Shown under "Actor updates" with a count badge; same backup and typed phrase. Off: nothing about Actors changes.
- **Hand-off rows** for Locations and the other modules now say "Renamed in the package: A → B" when the name changed since the last hand-off.
- No saved data changes.

## 0.73.0 — 2026-10-28

Preview and Browse know GM-applied enchantments.

- A Recipe with `kind: "activity"` and `gm_applied: true` (Profession Ledger 0.38.0 shows **Request enchanting…** for it) now shows a **GM-applied** chip, an **Applied by: GM** line and a **Bring: <text>** line (from `bring.text`, 1 to 80 characters) in the import preview and in Browse, next to the existing Activity label, Workstation or Tools line and Effect note. Searching "GM-applied" or the bring text finds it.
- Import is unchanged: `gm_applied`, `bring` and `effect_note` are stored whole in the source definition like every other field, and a re-import or Sync keeps them. The pre-session Recipes check now also confirms that the ingredients of a GM-applied enchantment exist (a plain activity is still skipped).
- No saved data changes. The recipe pack that uses these fields should be imported after the Ledger is updated to 0.38.0 or later.

## 0.72.2 — 2026-10-28

Sync: recreate Items whose type changed.

- **New Advanced switch in Sync from package: "Also recreate Items whose type changed".** dnd5e cannot change an Item's type in place, so such records (for example a crafted result corrected from loot to equipment) were refused with "Sync does not change an Item's type". Off by default: they stay in the Refused list, with a hint to tick the switch. On: each becomes a **Recreate** row (name, old type to new type), counted in the summary, listed in a **Recreate (N)** fold, and included in the backup with its full document.
- **Running it is a swap, not a retire.** The new Item is created from the package first (same folder, readable by players as the Items setting says, Manager source flag and baseline rebuilt); flags other modules put on the old Item are copied over (not Manager's, Foundry core's or the system's); art you set is kept unless "Also replace art I set" is ticked. Then the old Item is deleted. If anything fails before that, the new Item is removed again and the old one stays; the id is never added to the retired list, so the next Sync shows Already matches. GM only, stoppable, safe to run again. Copies on character sheets are separate documents and are not touched.
- Check afterwards anything that stored the old Item's world uuid: the Item has a new Foundry uuid (see the PR for which modules store the permanent id).

## 0.72.1 — 2026-10-28

Sync from package: the run button says what it does.

- **The button label now matches the plan.** A plan with only metadata refreshes reads "Refresh metadata on 33 records" (before: "Replace 0 records and delete 0"). Mixed plans read, for example, "Replace 4 records, refresh metadata on 33 records and delete 2"; zero parts are left out. The button is red with a trash icon only when records are overwritten or deleted; otherwise it is a normal primary button.
- **Metadata-only plans are explained** at the top of Confirm and run: "Nothing in your world's content changes. 33 records will have their stored package data (definition, version, provenance) updated", and what that is for (new package fields such as `former_starting` reach the world). The confirmation dialog says the same.
- **New "Metadata refreshes (N)" fold** lists the records that will be refreshed, instead of one line inside Overwrite.
- **The phrase field and the run button sit together,** and a **Jump to confirm and run** button above the preview scrolls to them and focuses the field.
- The backup that downloads first includes the records a metadata refresh touches; the hint now says so.

## 0.72.0 — 2026-10-28

Items are GM-only by default; hide or release them by folder.

- **New setting (GM Setup > Items and players): "New Items are readable by players".** Default **No: GM only**. New Items Manager creates, and Items it updates, get default ownership None, and an update never raises them. **Yes** is the 0.55.0 rule (approved + player-visible records are readable). Journals and Actors are unchanged. Handout Items (HandoutItem records) stay readable either way so item links in a revealed handout still open. Nothing already in your world changes when you save the setting.
- **Items > Checks > Player access to Items:** **Hide items from players…** lists the Manager Items players can read now, by folder (untick folders or single Items to leave them), and sets their default ownership to None after a labelled confirmation ("Hide N items from players?" / "Hide items"). **Release items to players…** does the opposite for approved, player-visible Items players cannot read, by folder or one by one. Only the default changes: a permission you gave one player, handout Items and the copies on character sheets are never touched. GM only, can be stopped, safe to run again.
- Heads-up: features that read world Items for players (Profession Ledger recipe, material and result lookups, shop goods, item links) show a hidden Item as not released until you release it. Release what players need, for example the Recipes and Materials folders, with the new tool.
- The Pre-session check no longer warns about GM-only Items; it still checks Journals and Actors.

## 0.71.6 — 2026-10-28

Sync preview: refused records are listed, and it says which commit you pulled.

- **New "Refused" list in the Sync preview.** Every record Sync refused is listed by name under the reason it was refused (for example "An unmanaged document with this name exists; rename or resolve it first", or "2 world documents share this id"), instead of sitting inside the Untouched list.
- **The pull and the preview name the commit.** After Pull from GitHub the message reads "Read N files from owner/repo@branch at commit abc1234", and the Sync preview shows "Pulled from GitHub: owner/repo@branch at commit abc1234, N files sent to this sync", so you can see which version you are syncing.
- No change to what Sync compares or writes.

## 0.71.5 — 2026-10-28

Sync no longer keeps offering the same records.

- **Fix: records that came back as "will refresh" on every Sync, even right after Apply.** Foundry stores the text of table results and item effects with the apostrophe written another way (a package's `&#x27;` is kept as `'`), so Sync saw a difference it could never remove: the six Travel Encounters tables and five Cinder mount/pet gear items (Windcloth Caparison, Green Grazer, Duskwool Cape, Hearth-Bound, Quick to Wake). Text that differs only in how an apostrophe or quote is written now counts as the same text. After this update the next Sync preview lists them as Already matches.
- **Fix: "1 GM edit replaced" on those items was wrong.** Any change to an effect was counted as a GM edit. It is now counted only when the live effect differs from both the package and what the last import wrote.
- Nothing is written to your world by this change; only the comparison is different. A real change in the package still shows, and a real edit you made to an effect is still counted.

## 0.71.4 — 2026-10-28

Link files to records works again in Foundry V14; the pack list is calmer.

- **Fix: "0 image(s) linked, 5 skipped (the write failed) ... flatMap is not a function".** In V14 `game.scenes` and `scene.tokens` are collections, not Arrays, so reading the tokens already on scenes failed, and because that read sat inside the Actor write, nothing was saved. Every such read now goes through one helper that accepts collections (Items > Assets: Link files to records with "Turn on token ring" and "Also update tokens already on scenes", the hidden-ring scan and fix, the in-use image scan, and the Pre-session scene-token lookup).
- **Safer:** reading the scenes is now its own step. If it ever fails again, the Actor image and ring still link, and the message says the tokens on scenes were not updated and why (never "0 linked" because of a read error).
- **No more V14 deprecation warnings** from `Scene#background` (the in-use image scan now reads each level's background and textures when the scene has levels, and Scene#background only on older cores) and from `ActiveEffect duration.seconds` (read from the new duration value and units when present; older cores unchanged).
- **Pull from GitHub: calmer pack list.** Packs with a manifest are listed as before. Folders without a manifest now sit together in one closed fold, "Other folders without a manifest (n)", with the explanation once. The fold stays open (and shows "n ticked") while any folder inside is ticked, and remembers open/closed on this device. What is pulled and in which order is unchanged.

## 0.71.3 — 2026-10-28

Sync from package now removes fields the package dropped.

- **Fix:** when a package removed a field from a record (for example an Artistry recipe's old `workstation`, `tool` or `access` after the one-requirement pass), Sync and Import wrote the new definition on top of the stored one, so the removed field stayed in the world copy. The Profession Ledger then still showed both a tool and a station. The stored record text (the definition, and its provenance) is now **replaced** by the package's version, so removed fields go.
- Those records show as **Will update** ("Content already matches; refreshes definition") in the next Sync preview, and **Already matches** after it. Only the stored record text changes: name, description, art, folder, ownership, items on characters and every other module's data are not touched, and ids never change.
- Applies to Sync (including Replace in place), Import updates and the opt-in Actor update. Safe to run again.

## 0.71.2 — 2026-10-26

Narrow-window fixes (shared kit 2.4.0).

- **A narrow window no longer scrolls a list inside the page.** When the list and the editor stack, the list takes its natural height and the window scrolls once. Side by side (wider windows) the list and the editor keep their own scroll.
- Items > Records and NPC Codex: the record rows lose their 20 rem scroll box when the window is narrow.
- **Stacked list and editor: picking a row brings the editor into view.** In a narrow window, picking a row (or creating a new one) scrolls to the record or NPC details and moves focus to its heading, and a **Back to list** button at its top (shown only while stacked) scrolls back to the selected row and focuses it. Wide windows are unchanged; scrolling is instant under reduced motion.
- **Tab rows that scroll sideways now show it.** When tabs are cut off at the edge of a narrow window, that edge fades out, and the selected tab is scrolled into view when the window opens (before, the last tabs, such as GM Setup, could be hidden with no sign that more existed). Arrow keys and Tab bring a hidden tab into view. Nothing animates.
- No change to saved data. Check in Forge: Items > Records, then narrow the window to about 600 px: the record list runs full length and the details follow it.

## 0.71.1 — 2026-10-26

Creatures move into Ashen Gate/Bestiary.

- The creature pack now files its Actors under "Ashen Gate/Bestiary/Frontier Creatures" and "Ashen Gate/Bestiary/Ashen Additions", but Sync never re-files documents already in your world. Manager now moves the creatures it imported (records whose id starts `CRE-`) out of the old top-level Actor folders "Draft Frontier Creatures" and "Draft Ashen Additions" into the new folders, once, when the world opens (GM only; also before an Import or Sync).
- **Safe:** only Manager-imported creatures in those exact folders move; anything else in them, a folder you renamed or filed elsewhere, and everything else stays. The new folders are created if missing and reused if they exist (no duplicates). No folder is ever deleted: the old Draft folders are left empty for you to remove. Running it again changes nothing.
- No change to saved data beyond the existing "folder renames done" record.

## 0.71.0 — 2026-10-26

Item activities can point at their effects.

- **The link:** in a package, an activity names its effect by the effect's own `eff_id`: `system.activities.<activityId>.effects: [{"eff_id": "EFF-..."}]` (an optional `level: {min, max}` is kept). After Manager has created or updated the Item's effects it finds each effect on that Item by its `eff_id` and writes dnd5e's real link, `[{"_id": "<the effect's id in your world>"}]`. dnd5e applies an effect that stays on the Item (`transfer: false`) only through such a link, from the activity's "apply effect" button, so this is what makes perks like Panacea Hand or Battle Hymn work.
- **Import, Sync and re-runs:** the link is resolved on every import and sync, so worlds that already hold the effect under a random id are fixed by the next run. A record whose only difference is a missing or stale link shows as a quiet metadata refresh ("activity effect links"), never as an Overwrite, and a correctly linked Item stays Unchanged.
- **Never silent:** an `eff_id` that no effect on the Item carries is reported once per record in the import report (and in the preview when the record itself lacks that effect); an existing link is not blanked by it. Activities without `effects` are not touched, and the raw `eff_id` form is never stored on the Item.
- No change to saved data; no migration.

## 0.70.10 — 2026-10-26

- **Smaller window.** Manager opens at 1000 x 760 (was 1020 x 820). The layout is fluid, so the same content fits.
- README: the Sync "Files" note describes content packs generically (no private pack names or build scripts).
- Release packaging (workflow, not module code): zips for Profession Ledger and Headquarters no longer include test-only folders (Ledger `data/`, Headquarters `examples/`). Folders that modules read at runtime or that the documented console test steps import (Manager `samples/`, Locations `examples/`, the `fixtures/` folders of Utilities, Factions and Headquarters) stay.

## 0.70.9 — 2026-10-26

Fix: the NPC Codex now treats a faction Renown has not named for a player as Unknown.

- Renown's player view calls an unnamed faction "Unknown faction"; the Codex still looked for the older wording "Unknown Organization", so such a link showed as a known faction called "Unknown faction" instead of "Unknown". It now recognises both wordings. A test covers each.
- No change to saved data. Mocked tests only; check in Forge as a player on an NPC whose Codex entry links a faction the party knows only by a hidden name: the link reads Unknown.

## 0.70.8 — 2026-10-26

Recipes show their one requirement: a tool or a station.

- **Workstation:** a recipe record with `workstation` now shows "Workstation: <name>" in the preview and Browse, and never its tools. A recipe with `required_tools` shows "Tools: A or B" (any one of them, for crafts as well as activities; crafts used to be joined with commas). A recipe with neither shows "Tools: Profession default" (the Ledger's configured tool). If a record carries both (a content mistake) the station is shown.
- **Nothing is dropped on import:** Manager stores the whole record in the source flag, so `workstation` reaches the Ledger as written; a test now proves it. No change to saved data.

## 0.70.7 — 2026-10-26

Import tab: **Clear inputs…**, and a tidier page (three steps, one scroll area).

- **Clear inputs…** (Import and Sync): returns the page to its empty starting state: the chosen files or ZIP, the package list, the preview and its results, your ticks, the typed "Replace content from package" phrase, messages, progress and GitHub pull results. It only forgets what this window holds; your world, the hand-off record, your backups and your settings are never touched. It asks first, is off (with the reason shown) while an import or sync is running, and after a sync that did not finish (cancelled, interrupted or with failures) it becomes **Discard the unfinished sync…**, a separate danger confirmation, because running the same files again would have finished it.
- **Three steps:** 1 Choose a package (or the files), 2 Preview, 3 Confirm and run. The footer keeps Cancel on the left and the one primary action on the right.
- **One scroll area:** the ZIP file list and the preview table no longer scroll inside their own boxes, and the Import messages (errors, review notes, links, results) now sit in the page under the step content instead of in a second scrolling drawer; the bar to open and filter them stays at the bottom. The preview shows 100 records at a time with **Show 100 more**; selecting and Import still cover every record.
- **Advanced:** the Load details (package, version, schema, ZIP portrait upload) and the Options (profile, update toggles, icons) are one **Advanced** fold in Import. In Sync, the three "Also…" switches (delete records not in the files, overwrite edited records, replace art) are one **Advanced** fold that opens by itself while any is on and says which are on when closed.
- Nothing was removed: modes, Sync rows (Overwrite, Unchanged, Kept), staged art, progress, Cancel and resume work as before.
- No change to saved data.

## 0.70.6 — 2026-10-26

Help catches up with 0.68 to 0.70.5. No behaviour change, no saved-data change.

- **Sync from package** now explains the hand-off rows: a record that has not changed is listed as "Already matches the package" and is not passed on again; the first Sync after 0.70.5 says "No earlier import is recorded for this record" and passes it on once; a record edited in the other module's own window is "Kept: edited in <module>" until you tick "Also overwrite records I edited".
- **Reference links** (`@AGRef[id]{Label}`, 0.68.0) have a Help paragraph: names not ids, handout Item twin, what players may open, how the GM opens a person.

## 0.70.5 — 2026-10-26

Sync from package: records handed to other modules (Locations, Skill Trees, Quests, Shops, Renown and the rest) show as Unchanged when nothing changed.

- **Why they always said Overwrite:** these records have no per-field preview, so Manager had nothing to compare and treated every one as an update ("Passed to Skill Trees, which keeps its own state; no per-field preview is available").
- **Now:** after each hand-off Manager remembers a fingerprint of the record exactly as it handed it over (in the same hand-off record it already kept, per module and id). The next preview compares the incoming record with it: the same record is listed as **Unchanged** ("Already matches the package") and is not passed on again; a changed record is Overwrite; only the records that changed are passed on.
- **First sync after this update:** there is no earlier fingerprint, so each record says "No earlier import is recorded for this record, so it is passed on once and remembered" and is passed on one more time; the next sync shows Unchanged.
- **Edited in the other module:** a module that can report the state of its own copy (`contentFingerprint(id)`, detected, none required) lets Manager see edits made in that module's own window. Such a record is **Kept: edited in <module>** and is only replaced when you tick "Also overwrite records I edited". Modules that cannot say are judged by the fingerprint alone.
- Each module's records are tracked separately (by package line or specialist file), and a module that is not active is skipped as before. GM only; the bulk-write, progress and chunking behaviour of 0.70.x is unchanged.
- No change to saved data beyond a fingerprint added to the existing hand-off record; no migration.

## 0.70.4 — 2026-10-26

Fixes 0.70.3, where Sync failed every record with "Cannot add property parent, object is not extensible".

- **Cause:** the bulk-write flag was one shared frozen object (`Object.freeze({agBulk: true})` in `bulk.js`) passed to Foundry's update, create and delete calls. Foundry writes `parent`, `pack`, `diff` and other keys onto the options it is given, so every write that received it threw. Every write now gets its own fresh plain object. Nothing is lost: the failed records were not changed, and running the same Sync again finishes the job.
- **Stops early on a systematic fault:** 25 records in a row failing with the same error stop the run (or, in the link step, the link step; the rest of the Sync still finishes) with one line saying so, instead of grinding through hundreds.
- **One line, not hundreds:** many records failing the same way show as "N records failed with the same error: <message> (for example …)".
- **Real error in the console:** the first failure of each kind logs the original error with its stack and the record's name once.
- Note: third-party modules (for example D&D Beyond Importer) have their own item hooks that run for every document; Ashen Gate cannot silence those.
- No change to saved data.

## 0.70.3 — 2026-10-26

Sync from package no longer freezes the browser tab when it starts saving links.

- **Cause:** 0.70.1 wrote links 50 documents at a time. Foundry then fires every module's update hooks for all 50 at once, and Skill Trees' hook re-published its whole player view to a world setting for EACH Item (a projection that scanned every document in the world for every tree node, and a settings write each). Fifty of those at once blocked the main thread. Profession Ledger, Utilities, Quest Log, Locations, Renown and the Hub also redrew or rescanned on each of those updates.
- **Bulk writes:** every write Sync, Import and the References conversion make now carries `agBulk` in its options. Every Ashen Gate module's document hooks return at once for such a write (this works on every connected client), and Manager announces `ashenGate.bulkFinished` when it is over (and tells the other clients through the socket), so each module refreshes once. Manager's own reference-link cache is invalidated once instead of once per document. Foundry's other hooks and your own modules still see the writes as usual.
- **Smaller steps:** link writes are 10 documents per request inside chunks of 25 with a yield between, the world is read in slices with progress ("Reading the world n of N"), and a chunk that takes longer than 20 s halves the next ones (never below 5). Each chunk's time is logged to the console.
- **Progress:** the line shows two labelled clocks, "run" (the whole Sync) and "step" (the step now running), and the count moves every 10 records inside a chunk.
- **Cannot hold the Sync hostage:** if the link step makes no progress for two minutes, it is abandoned: records and hand-offs still finish, the result says "Links are not bound yet", deletes are skipped, and running the same Sync again binds them.
- **Until links are bound** a description that still holds an import marker now shows the record's name (the same name-based link as everywhere else), never an id or a broken inline roll.
- Pattern bound: the related-cell pattern can no longer scan an unclosed tag to the end of a long description.
- New socket flag in module.json (`"socket": true`) for the one-line "bulk finished" message. No change to saved data.

## 0.70.2 — 2026-10-26

NPC Codex: the bulk reveal panel and its one-click presets always answer, and changing a reveal no longer scrolls the page to the top.

- **Every outcome is now visible.** Reveal basics, Reveal everything player-safe and Apply to N fields show a line under the buttons: what was revealed ("Revealed 3 fields to Aldric and Merra."), "Nothing to reveal: those fields are already revealed or empty.", or why nothing happened ("Choose who can see it first: whole party or characters." / "Tick at least one field first."). Failures show "Nothing was changed: <reason>" in red with a warning icon, and as a notification. The preset buttons stay greyed out until an audience is chosen, and a red line next to them says why. Presets never pick an audience for you.
- **The panel's buttons were silently ignored while Manager thought it was busy** (an import, sync or other long job). Codex actions are no longer held back by that, since they only write NPC reveal flags.
- **No more jump to the top.** The Codex detail pane keeps its scroll position when a reveal changes (per-field Hidden / Party / Characters, the Characters menu, the multi-field panel, Reveal to…, Undo). The Characters menu stays open and focus stays on the box you ticked.
- Saved data: no change, no migration.

## 0.70.1 — 2026-10-26

Sync from package no longer stalls on "Binding links between records…", says what it is doing, and survives a dropped connection.

- **Cause:** for every record, the link step searched every Manager document in the world (and rebuilt the id set, and searched the package's record list), so the work grew with the square of the number of records; with about 2,100 records that is millions of lookups and minutes of a frozen window. The step before it (and a normal Import) rebuilt the same id set three times per record. Writes were one document at a time, awaited, each firing every module's update hooks and a redraw.
- **Fix:** every lookup is built once per run; links are written in chunks of 50 (one request per document type, one for each Actor's Items, one for each Journal's pages, with no redraw); a record whose links are already bound is not written again, so a re-run after Cancel only does what is left. The "remember how Foundry stored it" step is chunked and batched the same way.
- **Progress you can read:** the line shows the step and its own count, the record being written, the elapsed time and a heartbeat every 2 s. After 60 s with no movement it says "Sync has not moved for 60 s: <step>, <n of N>. Wait, or Cancel; running the same sync again resumes" and logs the record name to the console. Cancel works while links are bound (it stops between chunks). Handing records to Locations, Quests and the other modules now says which module and how many records.
- **Lost connection:** a write the server never answers no longer hangs the window. Sync stops with "Connection lost during <step>, n of N. Reload the page and run the same Sync again; it resumes". The history entry is written with a time limit. Nothing is half-deleted: deletes run last and only after every earlier step worked.
- **Errors by name:** a link or write error in the result names the record, never only an id, and is never swallowed.
- **Older References sections (0.68.0 conversion):** it used to run on every world load, one awaited update per description (1,391 of them), unannounced, and could overlap a Sync. It now shows one notice, writes 50 at a time without redraws, steps aside while a Sync or Import runs (and resumes after), and records in a world setting that the world is done so later loads skip it.
- Import: the id set is built once per import instead of once per record.
- No change to saved data beyond one new yes/no world setting; no migration.

## 0.70.0 — 2026-10-26

Art is always yours: a portrait, token image or token ring you set yourself no longer holds a record back in Sync, and is never overwritten.

- **What counts as art:** a document's `img` (an Actor's portrait, an Item's icon), an Actor's token image (`prototypeToken.texture.src`) and the token ring (`prototypeToken.ring.*`, including the subject image and scale). Token size, tint and name, and images written inside page or description text, are not art.
- **The rule:** if the world's art is still the package's value from the last import, a newer package's art flows in as before. If you changed it (Items > Assets > Link files to records, the token ring tool, or by hand in Foundry), it is kept and is no longer counted as an edit.
- **Sync from package:** a record whose only changes are art now updates fully (new stat blocks, items, text) except the art; before, it was "Kept: edited in your world" and received nothing. A record with other edits is kept exactly as before. **Also overwrite records I edited** no longer replaces your art. A new, separate, off-by-default option **Also replace art I set** does, and only that one.
- **Preview:** a "Keeping your art" list with a short line per record (for example "Keeping your portrait and token art"), expandable to the fields, and a "keeping your art" count. The backup before writing still holds everything.
- **Update existing actors and Also apply updates:** the same rule; an image you changed is kept instead of being replaced or reported as a conflict.
- **Stays consistent:** the record of the last import keeps the PACKAGE's art value, never yours, so running the same sync twice changes nothing, and a later package art change reaches records you never customised while your own art keeps winning. A document the package no longer carries is still kept (not deleted) when you set its art.
- No change to saved data; no migration.

## 0.69.0 — 2026-10-25

Related lists come back, only where they help players: an Item that points to a person, a handout or a quest ends with a short "Related" list.

- **The rule:** an Item's description ends with a Related list of up to **5** reference links when its `refs` point at a **person** (`NPC-`), a **handout** (`HANDOUT-` or its Item twin `ITEM-HANDOUT-`) or a **quest, order or contract** (`QUEST-`, `ORDER-`, `CONTRACT-`). Order: handouts, then people, then quests (file order inside each). Plain gear, materials, recipes, shops, locations, factions, creatures and perks never get a list, and neither do GM-only records. Structural relations (`requires_material`, `produces`, `starting_recipe`, `crafted_by`, `located_at`, `perk_of`, ...) are ignored whatever they point at. An Item never lists itself, its own journal or the journal it is the player copy of (`also_available_as_journal`); a journal and its Item twin are one line.
- **How it is written:** on Import and Sync from package, as Manager's own section at the very end of the description (after the table, Effect & Rules and Outcomes and limits). It is the same marked section older imports used, so the next import or sync updates or removes it instead of duplicating it. Importing the same package twice gives identical text, and Sync reports no change for an Item that already has its list.
- **Kept as before:** an Item whose description you edited in Foundry is not touched (the preview says "Kept: edited" or shows the conflict, as for any other field). A list that 0.68.0 converted from an older "References" section is replaced by the current rule on the next import or sync of an unedited Item, or removed when the Item no longer qualifies.
- **Players:** each line shows the record's name (or a neutral word such as Person, Handout, Quest) and only when they may open it; a line they cannot open is not drawn, and a list with none is not drawn at all. The GM sees every line. No ids appear in visible text.
- **Quests, orders and contracts** in a reference link now open in the Quest Log (name shown to the viewer when the Quest Log reports it: the GM any, a player a quest they can see). Without the Quest Log they are plain text. The click is checked again when pressed.
- No change to saved data; no migration. Items already in your world get their list the next time you import or sync their package.

## 0.68.0 — 2026-10-25

Reference links show names, prefer a handout's Item, and open NPCs reliably (also inside Monk's Enhanced Journal).

- **Names, not ids:** references to other records now show the record's name with a type icon (for example a person or a handout) instead of `NPC-...` / `HANDOUT-...`. A record the viewer may not see, or one missing from the world, is plain text with the author's wording or a neutral word.
- **Item twin first:** a reference to a handout journal opens its player Item twin when the world has one and the viewer may see it; otherwise the journal.
- **Players:** links only to documents they may see (Observer permission, not GM-only). An NPC reference opens the NPC Codex at that NPC when the Codex reveals it to them; otherwise it is plain text, not a dead link.
- **GM:** NPC references open the Actor sheet directly, through Manager's own click handler, so Monk's Enhanced Journal no longer swallows them. Foundry's normal content links are unchanged.
- **Older "References" sections** (imports before 0.54.2, the ones listing `related: <id>`) are turned into a "Related" list of these links when the GM loads the world. Only that section changes; an unedited description stays unedited, and the next import of the record still removes it as before.
- Import: `[[AGREF]]` markers and related-record cells that point at an Actor or a handout journal are written as `@AGRef[<id>]{Label}` (resolved when shown); other targets stay Foundry `@UUID` links. Sync from package treats both forms as unchanged.
- API: `api.references.resolve(id, label)`, `api.references.convertLegacy()` (GM); `api.codex.openPlayerView(id)` takes an optional NPC id.

## 0.67.0 — 2026-10-25

NPC Codex: revealing to one or more players is much faster.

- **Reveals sub-tab, reveal several fields at once:** tick fields (**Select all revealable** / **Select none**), choose who (**Hidden**, **Whole party** or **Chosen characters**, picked from checkable chips that show each character's name and player, with **All** and **Clear**), then **Apply to N fields**. Characters you pick are added to what each field already shows; a field already shown to the whole party is left as it is. Hiding asks for a labelled confirmation first. The per-field controls stay for fine tuning, and each field now shows chips for who can see it ("Whole party", character names, "Hidden") so you do not need Player preview to check.
- **One-click presets:** **Reveal basics** (name and portrait, role, appearance) and **Reveal everything player-safe** (everything that has content; portrayal, session role, stat block and GM notes are never included) to the chosen audience. **Undo last reveal** puts back what the last bulk reveal on that NPC changed, as long as nothing has touched those fields since. Undo is remembered only while the window session lasts; nothing new is saved in the world.
- **Reveal to…:** a button on every NPC row, on the open NPC and, for GMs, in the header menu of an Ashen Gate NPC's Actor sheet. A small window: tick characters (default: the whole party, or the players who are online when only some are), tick fields (default: name and portrait, role, appearance, signature line), confirm. Keyboard accessible; focus returns to the button that opened it.
- A confirmation line after every reveal ("Revealed 3 fields to Aldric and Merra."). The Player preview picker now shows each character with their player.
- **API (GM only):** `api.codex.setRevealMany(id, {fields | preset, mode, characters})`, `revealTo(id, {party | characters, fields | preset})` for macros (characters by id or exact name), `undoReveal(id)`, `canUndoReveal(id)`, `openRevealTo(id)`; `characters()` also returns `owners` and `present`. Every call checks everything first and writes once. `setReveal` is unchanged. GM-only fields can never be revealed.
- Saved data: no change and no migration; reveals are still `{party, actors[]}` per field on the NPC Actor.

## 0.66.1 — 2026-10-25

Assets: the token ring now actually shows, and can be applied to tokens already on scenes. Fixes 0.63.0.

- **Why no ring showed (checked in a real Foundry 14.367 render):** Manager turned the ring on but left Foundry's *subject scale* at 1. At that scale Foundry draws the ring inside the token's square, underneath the art, so a full-bleed square portrait covers it completely (a faint grey circle was all that was visible). Scales of 0.8 and up stayed hidden; 0.7 touched the corners of square art; **0.6 frames the art with a clear ring.** Turning the ring on now also sets the subject scale to 0.6 (`RING_SUBJECT_SCALE` in `scripts/token-ring.js`), only while it is still Foundry's default 1. A scale you chose is kept, and a ring that is already on is still never touched. The ring is drawn a little outside the token's square (about 15% each side), which is how Foundry pads a ring around a subject.
- **Tokens already on a scene keep their own copy of the ring settings**, so changing the Actor never changed them; only tokens dragged out afterwards got the ring. New tick box **Also update tokens already on scenes** (ticked by default, needs Turn on token ring), shown when a linked Actor has such tokens, with the count ("N token(s) on scenes will get the ring") and repeated in the Link confirmation and result. It only changes tokens of the Actors whose ring Manager just turned on, only where the token's own ring is off, fills only blank colours and keeps a scale you set. GM only, nothing written until Link.
- If you turn the ring on yourself in an Actor's Prototype Token, Foundry does not update tokens already placed either; set it on those tokens in their own Token Config, or link the Actor's art here with both boxes ticked.
- **Fix hidden token rings** (Assets sub-tab, its own fold; GM only): repairs the Actors you already linked with 0.63.0. **Find hidden token rings** lists Manager-imported Actors (NPC-… and CRE-…) whose ring is on at the default size 1 with exactly the colour pair Manager writes for them, shows "N Actor(s) and M token(s) on scenes will be resized so the ring shows", and **Fix N ring(s)…** (after a confirmation) sets only the ring's subject scale to 0.6. **Also update tokens already on scenes** is ticked. A ring you set up yourself (other colours, or a scale you chose) is never listed, each Actor is re-read when you confirm, and running it again changes nothing more.
- Saved data: no migration. Tested with mocked data plus a real Foundry 14.367 render.

## 0.66.0 — 2026-10-25

Factions and deities now refresh in update mode: Import and Sync from package hand Renown 0.18.0 the file in `update` mode.

- **Renown's factions and deities are no longer skip-only.** Renown (the *Renown* specialist) now has `canUpdate`, so Import's *Update existing factions* switch and Sync from package pass `mode: 'update'` to Renown. Renown rewrites the definition of a faction or deity already in the world and keeps standings, claims, requests, choices and what the party learned (details in Renown's CHANGELOG 0.18.0). Manager never touches that state.
- **Older Renown:** Manager feature-detects `api.importOptions` (Renown 0.18.0+). Without it nothing changes: existing records are kept, new ones are added, and the preview says *Renown needs an update to refresh existing factions and deities*.
- **Previews show Renown's own summary** per record: *Update* with what changes (field names, counts of milestones, rewards and entries added, removed or changed), *Unchanged*, or *Kept: edited* for a definition edited in Renown since its last import. In Sync those count under *Kept: edited in your world*, and **Also overwrite records I edited** is handed to Renown as `overwriteEdited`. (The single-file Import tab never overwrites edited definitions; use Sync, or Renown's own Import…)
- The Import confirmation and Help say that Renown saves a snapshot of the old definitions first and that import stops if it cannot.
- Saved data: no change, no migration. The hand-off ledger records updated Renown ids as before. Tested with mocked data only (logic, not the live Forge UI).

## 0.65.1 — 2026-10-25

Assets: the lists in Files waiting to upload (and Files with no match) now scroll.

- **Fix:** with many files (29 matched, say) the list showed about a dozen rows and the rest, with their Upload ticks, could not be reached. The kit's row list is a flex column that hides overflow, so a capped list squashed its rows instead of scrolling. Capped row lists (Unmatched files, Matched files, Files with no match, Upload results, Library check results) now keep each row's height and scroll inside their own box; the Cancel and Upload footer stays below them.
- Each of those lists can be focused with Tab and scrolled with the arrow, Page Up/Down and Home/End keys; ticks and buttons keep their order and labels.
- Tables (Cinder rows, link preview) were not affected. Saved data: no change. Tested with mocked data only (the stylesheet and markup are checked in the Node suite, not the live Forge UI).

## 0.65.0 — 2026-10-25

Assets: see which dropped files fit no record before anything is uploaded, and list the ones that fit none.

- **Match first, upload second.** Dropping files on the bar (or **Choose files…**) no longer uploads them at once. Manager reads the file names (no network): record permanent ids, record names and Cinder stage names, the same matching **Link files to records** uses. **Files waiting to upload** says, for example, "5 files: 3 matched, 1 needs a pick, 1 with no match."
- **Unmatched files are not uploaded unless you say so.** Each file has an **Upload** tick; files that fit no record start unticked (`UPLOAD_UNMATCHED_BY_DEFAULT` in `scripts/asset-stage.js` is the one setting), and **Upload unmatched files too** ticks or unticks them all. A file that fits two records equally counts as "needs a pick", not as unmatched, and is ticked. Thumbnails come from the file on your computer, nothing is sent.
- **One button.** Nothing is uploaded until you press **Upload N files and preview links**; with everything matched that is one click. Cancel uploads nothing. An unticked file is skipped: not uploaded and not deleted. The result reads "N uploaded, M ready to link, K skipped", and after you press Link "N uploaded, M linked, K skipped".
- **Files already in the library that fit no record** (from **Find matching files**, or because you ticked them) are listed under **Files with no match** in **Link files to records**, with a thumbnail and **Keep in library** (default) or **On the delete list** per file, plus **Add all to the delete list** and **Keep all in the library**.
- **Manager cannot delete files.** Foundry's FilePicker gives modules browse, create folder and upload only, and The Forge's Assets Library is reached through it (see 0.57.0); no supported delete was found, and none is faked. **Copy N file names to delete** copies the folder-and-name of the files on the list, and **Open the Assets Library** opens the Forge page where you delete them. Only files that fit no record, are not the image of any Manager record or of any Actor, Item, scene, token, tile, journal, table or macro in the world, and are directly in the folder you are viewing can be on the list (`removalList`, GM only); files in folders below are counted, not listed.
- The count "N file(s) fit no record" now matches the list: a file that is already a record's image, is used elsewhere in the world, or fits a record only as a second choice is not counted.
- NPC, Item, Cinder stage art and token ring linking are unchanged. GM only. Saved data: no change; no migration. Tested with mocked data only (logic, not the live Forge UI).

## 0.64.0 — 2026-10-25

`supersedes`: a new record can take over from an old permanent id and replace the old document in place.

- **The field:** a record may carry `"supersedes": ["<old permanent id>"]` (optional, additive; `ag-foundry-import/0.1` and `/0.2`). It is an array of well-formed ids, never the record's own id, never listed twice, never an id that is still a record in the same package, and no two records may claim the same old id. Anything else stops the import with a message that names the record. See `docs/supersedes-schema.md`.
- **Import and Sync from package:** a record whose old id is bound to a document in your world gets a **Replaces** choice per record: **Yes, replace it**, **No, add separately** or **Skip**. Nothing is written before Apply (Import) or the confirmation phrase (Sync), and both download a backup of the old documents first. With no old document in the world, or when the new id already exists, the record is handled as before.
- **Yes keeps the same document:** tokens on scenes, ownership, folder, links and the NPC Codex notes stay. The name, image, token name and image, description, biography and Manager's stored record text come from the new record; a token ring that is already on is kept; items and pages you added stay; current HP and other play state are kept. Actors, Journals and Items can be replaced; player characters never.
- **Sync never deletes** a document whose id a record supersedes (it is replaced, or kept and listed as Not removed), and a replaced document is never "missing from the package". Running the same files again changes nothing. The old ids are retired for good (never reused).
- **Other modules:** after a replacement Manager moves its own references (record refs and GM-added Codex links) to the new id and asks Renown and Quest Log, when they support it, to move theirs (`api.supersedeIds`, GM only, dry run first). An absent or older module is simply not asked.
- **Renown files:** a Factions file that carries `supersedes` on entries gets one row, "move saved ids to their new ids", which runs before the Renown import.
- A reference that still names a superseded id resolves to its replacement in the same package, with a note.
- Saved data: no migration. Tested with mocked data only (logic, not the live Forge UI).

## 0.63.0 — 2026-10-25

Assets: Foundry's token ring turns on when you link art to an NPC or creature.

- **Turn on token ring** is a box above the preview table in **Link files to records**, ticked by default. It applies to the Actors linked in that batch. Untick it and no ring is touched. Nothing is written until you press Link.
- **Colours:** NPC people (NPC-…) get a green ring, bestiary creatures (CRE-…) red, and Ashen creatures (CRE-ASHEN-… and CRE-ASH-…, the bestiary's Ashen family) black, each on a darker background of the same hue. The rule is one small function in `scripts/token-ring.js` (`RING_RULES`), so it is a one-place change.
- **Safe by design:** a ring is only turned on for an Actor whose ring is off; an Actor that already has its ring on is left exactly as the GM set it, colours included. A colour the GM set on a ring that is off is kept. Player characters and Actors with no rule are never touched. Only `prototypeToken.ring.enabled` and the two colours are written; the ring's subject is left empty so Foundry uses the linked token image and follows it when the art changes. The Link confirmation and result say how many rings were turned on and how many were already on.
- This is Foundry's own ring, not Tokenizer's: having Tokenizer installed does not matter, but a token image with a ring baked in by Tokenizer would show two rings.
- Newly imported Actors are not given a ring; only linking art does.
- Saved data: no change; no migration. Tested with mocked data only (logic, not the live Forge UI).

## 0.62.0 — 2026-10-25

Assets: Cinder stage art now belongs to the Cinder itself. Needs Ashen Gate | Cinders 0.13.0 for this; older Cinders keep the 0.61.0 behaviour.

- **Echo_Cinder_Stage_1.webp to 5 are matched to the Cinder, not to a character's copy.** Each of the nine Cinders (Ember, Frost, Gale, Echo, Lumen, Root, Stone, Tide, Veil) is found by name among the Cinders imported into the world, so it works with nobody having it yet and applies to every bearer. The old message "No Cinder named Echo is bound to a character yet" is gone.
- **Link writes through `api.cinder.setDefinitionArtStages`** (feature-detected). It is kept by Cinders in a world setting, so re-importing the Cinders through Manager never wipes it. Unlocks needed are 0, 3, 6, 10, 14 (the first as many as there are stages), or the Cinder's own numbers when it already has the same number of stages. A lone stage 1 now says a Cinder needs 2 to 5 stages (nothing is written).
- **Preview:** each row shows the Cinder's current image beside the new one for every stage, how many characters have it now, and Yes / No / Different… as before. Nothing is written until Link; a gap in the numbers still blocks that Cinder. A character whose own Cinder has stages set by hand keeps showing those; the row and the result name how many.
- **Older Cinders** (no `setDefinitionArtStages`) fall back to the 0.61.0 path (the Cinders characters already have) and say so when nobody has it. GM only, as before.
- Saved data: no change; no migration. Tested with mocked data only (logic, not the live Forge UI).

## 0.61.0 — 2026-10-25

Assets: Cinder stage art.

- **Drop Cinder stage images and they are matched to the Cinder.** Files named like `Echo_Cinder_Stage_1.webp` (Ember, Frost, Gale, Echo, Lumen, Root, Stone, Tide, Veil; stages 1 to 5; any capitals; webp, png or jpg; spaces, dashes or underscores; `stage1` or `Stage 1`) are uploaded like any other Assets file, then shown in **Link files to records** as one row per Cinder, with its stages in order, the current image beside each new one, the reason ("Matched Cinder name and stage number") and Yes / No / Different… (pick another Cinder). **Find matching files** does the same for a folder. These files are no longer offered to NPCs, Items or other records.
- **Link sets the Cinder's art stages through Ashen Gate | Cinders** (`api.cinder.setArtStages`). Unlocks needed are 0, 3, 6, 10, 14 (the first as many as there are stages), or the Cinder's own numbers when it already has the same number of stages. A single stage 1 image sets the Cinder's one image (`setArt`). A gap (stage 3 missing), an unbound Cinder, or a Cinders that is off or too old to do this is explained on the row and nothing is written. Nothing is written until Link; GM only, checked in the code as well as hidden in the window.
- Saved data: no change; no migration. Tested with mocked data only (logic, not the live Forge UI).

## 0.60.16 — 2026-10-25

Three new skins from the Studio look book: Black Ink, Iron and Ember, Moss Plum.

- **Black Ink:** OLED black, bone-white capitals (Space Grotesk), no rounding at all, thin outlines, flat, dense.
- **Iron and Ember:** iron plates with engraved capitals (Cinzel headings, Alegreya Sans text), 6 to 10px corners, bevels, layered cards and an orange glow on the primary button.
- **Moss Plum:** Moss and Bone colours (deep green, antler-bone text) and compact density, with Dusk Plum's type (Outfit), rounded corners, borders and soft depth.
- They appear in My Appearance and the GM Setup world default with swatches. Existing skins and the default are unchanged. A saved skin id that no longer exists still falls back to Standard.
- Fonts are not downloaded: each skin names its family first, then a safe fallback stack, so the named font shows only where it is installed. Comfortable size scales each skin's text, spacing and control heights.
- Saved data: no change; no migration. Tested with mocked data only (logic and contrast, not the live Forge UI).

## 0.60.15 — 2026-10-25

Companion items can say which Hub socket they fit.

- **New optional item flag `ashen-gate-character-hub.companion.slot`.** Allowed values: `saddle` or `tack` (only with role `mount-gear`), `head` or `body` (only with role `pet-clothing`). It only controls which Character Hub sockets the item fits. It is a managed field like `companion.role`: written when the Item is created, updated on re-import and in Sync from package, kept if you edited it in Foundry, and part of the stored baseline.
- **A slot that is not a slot, or does not match the role, is not imported.** The preview says why (for example "companion.slot not imported: slot head goes only with companion.role pet-clothing, but this item's role flag is mount-gear"). The rest of the Item imports normally; nothing wrong is ever written. The slot needs the role flag on the same record.
- `scripts/validate-content.mjs` reports the same warnings as notes. `docs/companion-items-schema.md` and `docs/item-effects-schema.md` list the new flag.
- Saved data: no change; no migration. Tested with mocked data only (logic, not the live Forge UI).

## 0.60.14 — 2026-10-25

Fixes from a live Foundry V14 test run.

- **Sync from package: Choose files… now takes the files.** The picker was wired twice, and the first handler cleared the chosen files before the second one read them, so a real file dialog showed "No files chosen". It is wired once now.
- **Sync from package: a record you did not touch now previews as unchanged.** After an import, dnd5e stores some values in a different shape (weight as a number plus unit, rarity spelled its own way) and the import turns `[[AGREF:…]]` markers into links. Sync compared those literally and called the record changed or edited. It now treats the same weight, the same rarity and links to the right records as equal. A different weight or unit, a different rarity, a changed or re-pointed link, and any other edit are still found, kept unless you tick "Also overwrite records I edited", and replaced from the package when you do. Locations, Shops, Quests, Skill Trees and the other module-owned records still show as "replace" when they exist, because Manager hands those to their module without a field-by-field preview.
- **Assets: Actors on Manager's default image no longer say "Set by you".** An Actor whose portrait is the default and whose token is still the art the import gave it is a Default image and starts on Yes. A token you changed yourself still starts on No.
- **Assets: weaker file matches are shown.** When a record has a better file (for example `Tobin.webp` for Tobin Marsh), a weaker one that also fits (`Marsh.webp`) is listed under the file name instead of disappearing. Only the best-fitting file is ever offered for a record, so nothing is guessed.
- Saved data: no change; no migration. Tested with mocked data only (logic, not the live Forge UI).

## 0.60.13 — 2026-10-24

Assets: every match now has three clear choices.

- **Yes, No or Different…** on each row of *Link files to records*, replacing the tick box. Guesses start on Yes (images set in Foundry start on No and need your Yes; rows where several records or files fit start with nothing chosen until you pick). The Image now and New image columns follow your choice straight away ("Will change" or "Skipped, stays as it is").
- **Different…** opens a list of every record this tab can link (NPCs first, then other Actors, Items, roll tables, macros, journals), with a box to type part of a name. Names and a kind label only. Picking one gives that row's file to that record instead; its own current images are shown. If that record's image was set in Foundry the row starts on No.
- **One file per record.** If two rows would write to the same record, both say so and Link stays off until you set one to No or choose a different record.
- **Bulk buttons:** *Yes to all matches* (leaves images set in Foundry and unresolved picks alone), *No to all*, *Reset to guesses*.
- **Count line:** "N will be linked, M skipped." above Link; the Link button shows the same number.
- Phone width stacks each row; every control is a labelled button, and focus stays on the control you used. Nothing is written until you press Link; the safeguards (changed since the preview is skipped, Actors write only portrait and token image) are unchanged.
- Saved data: no change; no migration. Tested with mocked data only (logic, not the live Forge UI).

## 0.60.12 — 2026-10-24

Sync from package and import now use Foundry V14's own data names, so the console no longer prints deprecation warnings and "could not compare" errors are gone.

- **Fixed: "could not compare" a Roll Table in Sync.** Sync read the old `documentCollection` shim on live table results, which throws on some results (`Cannot read properties of null (reading 'type')`). It now compares results through `type`, `name`, `description`, `img`, `documentUuid`, `weight` and `range` only. Packages that still say `text`, `documentCollection` and `documentId` are read and mapped, so no package needs changing.
- **No more deprecation warnings** for `TableResult#text`, `TableResultData#documentCollection` and the numeric `mode` of an Active Effect change. Roll Table results and Item effects are written with `description`, `documentUuid` and the string change `type` (add, multiply, override, upgrade, downgrade, custom). Older numeric modes in packages and in earlier imports' stored baselines are still read and mapped, so existing effects are not rewritten or reported as edited.
- Same rules as before: Sync deletes only what Manager imported, never touches character sheets, keeps records you edited unless you opt in, and the package wins for unedited ones.
- Also: the import path clones package data with structuredClone instead of the deprecated foundry.utils.deepClone.
- Tests use mocked Foundry data with throwing deprecated getters; they prove the code never reads the old properties.

## 0.60.11 — 2026-10-24

Scenes, second iteration. Everything is previewable and undoable, nothing is written without Apply, GM only.

- **Seven new layers.** Blight: **Ash fall**, **Blight haze**, **Ember glow**, **Heat shimmer**. Atmosphere: **Fog bank**, **Candlelit interior**, **Underwater murk**. (Ash fall uses core snow weather under a grey tint, and Heat shimmer is a warm tint only: Foundry has no ash or heat-distortion effect.) Worlds with a saved list do not get them silently: Moods & layers shows "Add shipped presets", which adds only what is missing and never changes your own presets.
- **Time of day blend** (Live > Fine-tune): pick two moods and drag the slider; on release the controls below fill with the blend. It is a draft until *Apply to scene*.
- **Random weather** (Live): a seeded proposal (same seed, same result), shown as text first. It only adds layers (one weather and up to two others, Blight ones a little more often), optionally a new mood if "Keep the current mood" is off. *Apply this roll* does it; *Discard* drops it.
- **Looks** (new Scenes sub-tab): save a scene's mood and layers under a name, preview what it would do to chosen scenes or every scene in a folder, then *Apply look*. Rows say Will change, Nothing to change, or Cannot apply and why. **Undo last batch** puts every scene back (a value you changed since is kept). A look can link a playlist; it starts or stops only if you tick that when applying.
- **Default look per scene** (Looks, off by default): with "Restore default looks when a scene is activated" on, activating a scene that has a default look applies it (no music, no fade, and not if it already shows it).
- **No flashing** switch (Live): presets can be marked "Flashing or strobing"; while the switch is on they refuse to apply and never come up in Random weather. None of the shipped presets flash (Manager has no lightning or strobe effect); the switch covers presets you or an imported file mark.
- **Macro API:** `game.modules.get('ashen-gate-manager').api.scenes.apply("Name")` applies a look, mood or layer by name (looks first). Also `names`, `listLooks`, `saveLook`, `removeLook`, `previewLook`, `applyLook`, `undoLastBatch`, `setDefaultLook`, `setAutoLook`, `getCalm`, `setCalm`, `planPreset`, `addNewDefaults`.
- Moods files may carry `"flashing": true` on a preset (optional; older files import as before).
- Saved data: three new world settings (looks, default-look switch, No flashing) and an optional `defaultLook` flag on a scene you choose; nothing existing is rewritten; no migration.
- Tested with mocked Foundry only (logic, not the live Forge UI or how the effects look).

## 0.60.10 — 2026-10-24

- **Fix: Preview sync no longer stops with "Cannot read properties of null (reading 'type')".** Sync read the type of embedded Items, effects, pages and table results (and of the item list saved at the last import) without allowing for an empty or missing entry, so one odd entry in one document stopped the whole preview. Those lists now skip empty entries.
- **One document that cannot be compared no longer stops the preview.** It is listed under Untouched as "Could not compare this record" with the reason, left exactly as it is (never written, never deleted), and the rest of the preview carries on. If the preview itself still fails, the message now says which step (reading the files, reading your world, comparing) and the full error with its stack is in the browser console (F12).
- Sync's safety rules are unchanged: it only deletes documents Manager imported, and never touches character sheets. Tested with mocked data only; not run in a live Foundry.
- Saved data: no change; no migration.

## 0.60.9 — 2026-10-24

- **Assets: matching images to records by name.** After you drop images on the Assets bar (or Choose files…), Manager now previews which records they fit, and **Find matching files** does the same for a folder. A file named after a record's permanent id still wins. Otherwise it guesses from the file name: the whole name, then first and last name, then a single first or last name (Actors only; at least 3 letters, not a very common word). Case, `_ - .`, sizes, trailing numbers and words like portrait, token, final, img and copy are ignored, as are titles (Mr, Dame, the) in the record name. Each row says why it fits, strongest first, NPCs first. Guesses start ticked unless the record's image was set in Foundry.
- **Never guessed between.** A file that fits several records equally, or a record that fits several files, shows as an unticked row with a list to pick from. Picking ticks it (unless the image was set in Foundry).
- **Existing Actors can be linked here.** Only the portrait and the prototype token image change (the token ring and everything else are untouched), and only when the row is ticked and you press Link. The table shows the old images. A record or token image that changed since the preview is skipped. No rename, move or delete.
- Saved data: no change; no migration.

## 0.60.8 — 2026-10-24

- **Small pause indicator also removes Foundry's pause screen effect.** With *Show the pause as a small indicator* on, the teal glow around the screen edges (and the dimmed side panels) is switched off while the game is paused, so only the small Paused label remains. With the setting off, or the game running, nothing changes. The effect's exact source could not be checked in a live Foundry, so this targets the usual layers; if a glow remains, the README (Pause glow) says how to find it, and a GM can run `game.modules.get('ashen-gate-manager').api.pauseGlowReport()` while paused.
- Saved data: no change; no migration.

## 0.60.7 — 2026-10-24

- **Pull from GitHub: folders without a manifest start unticked.** After Find packs, packs with a manifest are still ticked. A folder with no manifest (for example an old or archive folder) now starts unticked and says "No manifest: files import in name order. Tick only if you want this folder." Tick it yourself to pull it. Import order and everything else about pulling is unchanged.
- **Skill Trees import preview shows the tree summary.** When Skill Trees describes a new tree (for example how many nodes it has), the preview row shows that line instead of "New; imported through Skill Trees." Older Skill Trees versions show the old line. Nothing else changes.
- Saved data: no change; no migration.

## 0.60.6 — 2026-10-24

- **Fix: Sync from package no longer reports "unresolved required reference" for records another file in the sync defines.** A package that links to a profession (or any record) defined in an earlier file, such as the Crafting Extensions pack linking to `PROF-*`, was checked against an empty list of known records during Sync, so every cross-file link failed and the whole sync was stopped. Sync now checks links against the world, the other files in the sync, and the file itself. A link to a record that is in none of them is still reported.
- Saved data: no change. No migration.

## 0.60.5 — 2026-10-24

- **Scene moods and layers: the id is made from the label.** The new mood / layer editor no longer asks for an *Id*. It is made from the label when you save (lower-case words joined by dashes, `-2`, `-3`... if taken) and does not change later. *Advanced: set id (optional)* is still there for a new one. A duplicate also gets a made id instead of a typed `-copy`.
- Saved data: no change; existing moods and layers keep their ids. No migration.

## 0.60.4 — 2026-10-24

- Shared UI kit 2.3.0 (id helpers and the record picker, used by Quest Log first). No change to how this module looks or works.
- Saved data: no change; no migration.

## 0.60.3 — 2026-10-25

Hide ids from the UI. Permanent record ids (REC-, MAT-, NPC-, DEITY- and the rest) no longer show in Manager's rows, lists, tooltips, labels or messages; names show instead.

- **Where the id went:** GM-only places keep it, in a collapsed **Details** fold with a **Copy id** button: the import preview rows, import results and history, Items → Records (the detail pane), Core links, Browse (rows and detail), the Housekeeping report and the NPC Codex detail. Search by id still matches for the GM.
- **Names in messages:** import errors, review notes and results, Records actions, Check library, Codex errors, Browse "open" messages and the world-export summary use the record's name (or "this record") instead of its id. A link to a record that is not in this world reads "Location record (not in this world)". Validation messages about a link to a record that is not in the package can still name the missing id, because there is no name to show.
- **Machine words are gone from the screens:** relation names (such as `also_available_as_journal`), status and visibility values (`reveal_gated`, `gm`, `approved`) and entity types (`HandoutItem`) show as readable labels ("Also available as a journal", "Revealed by the GM", "Handout item") in Records, Browse, the import preview and the status filters. Stored values are unchanged.
- **No more "References" list in item descriptions.** Import used to append a list of the record's links, with the raw relation name and the id, to the description (players could read it). It no longer does, and a link written as `[[AGREF:ID|ID]]` now shows the linked document's name. Links stay in the record's data. On a re-import that already updates a record, the old list is removed from its description only if nobody has edited the description since the last import (it matches what the last import wrote); edited descriptions are left as they are. A record with an old list and no other change is refreshed the same way.
- **Related-record cells (author contract).** In an item description, a table cell written as `<td data-ag-ref="created_by">Iron Caltrops</td>` becomes a content link to the record linked under that relation (Recipe: Iron Caltrops) when that record is in the world and visible to players; otherwise it stays plain text. Re-importing, Sync from package and Update existing all resolve it the same way, and the marker stays so it can be resolved again. A record with links but no marker gets nothing added. See the README.
- **Not changed:** stored data, ids, flags, APIs and export file formats. The Pre-session check still names records by id on purpose, so the report can be pasted where players can read it without revealing hidden names.
- Tests are mocked (including a new no-ids test); please check the screens above in Forge.

## 0.60.2 — 2026-10-24

Fixes to **Pull from GitHub** (0.60.0). Stacked on 0.60.1.
- **Saving the token.** The token box was a password field, so the browser or a password manager filled it with a saved password (Robb's box showed 10 dots) and the save then complained about the token. It is now a plain text box shown as dots, with browser and password-manager autofill switched off. The pasted text is cleaned first (a trailing new line, invisible characters, wrapping quotes, a leading "Bearer"). Save settings now checks the token against GitHub for the chosen repository and says "saved" only when GitHub accepts it; a token GitHub refuses is not stored. Messages say which it is: "The pasted text does not look like a token: …" (wrong text, with what is wrong), "GitHub rejected the token (401) …", or "a well-formed token, but GitHub cannot see owner/name (404) …". An empty box with a token already saved just saves the other settings and says the token was not changed.
- **Doubled folder names.** A manifest may list paths from the repository root (as a pack built in the repository does), paths relative to its own folder, or bare file names (as in a ZIP). Each entry is tried root-relative first, then manifest-folder-relative, then as the one file of that name under the manifest's folder, using the repository's file list. Manifest order is kept and `..` still cannot leave the repository.
- **Folders without a manifest** (such as a sandbox pack) are now offered as a pack of their `.json` files in name order. Gathering node files are left out (the Profession Ledger imports them) and the pack row says so. A folder a manifest already lists is not offered twice.
- **Readable names.** Packs are named from the manifest's title or name (plus version), else from the file or folder name with dates and "manifest" removed. Rows show file names, not repository paths, in the pack list and the progress table. Tests are mocked; the real GitHub and Forge round trip is unchecked.

## 0.60.1 — 2026-10-24

**Fix: the compact pause indicator was invisible.** With *Show the pause as a small indicator* on, the big banner was hidden but the small Paused label never appeared. Foundry forces anything marked hidden to stay hidden, and the label was marked that way. It is now hidden by the module's own style instead, so it shows at the top centre while the game is paused. Style only; no saved data changes.

## 0.60.0 — 2026-10-24

**Pull from GitHub** (Import tab, GM only). Reads a content pack straight from a GitHub repository instead of downloading ZIP files, and hands it to Sync from package.
- **Settings you enter:** repository (owner/name), branch (main unless you change it), and the folder or manifest file of each pack (one per line). Nothing is prefilled.
- **Token:** a fine-grained, read-only personal access token (Contents: read) for that one repository. It is stored on this device only (a client setting, never a world setting, so players can never read it), is sent only to api.github.com, is never logged or put in a message, and is shown back masked. **Remove token…** deletes it (confirmation, Cancel is the default).
- **Find packs** lists the manifests under your paths (a main pack and a sandbox pack are separate lines); tick the ones to pull. **Pull selected packs** reads every file the manifest lists, in order and relative to the manifest folder, at one commit, four at a time, with a progress list and Cancel. Files over 1 MB are read through the git blobs API.
- **Plain-language errors** for an expired or rejected token, no access to the repository, a missing file or branch, rate limits and being offline.
- **Nothing partial reaches Sync:** if any file cannot be read, nothing is sent (a half-read pack would look like deletions to Sync).
- **Check for updates** (only when you press it; nothing runs at startup) compares each file's blob SHA with your last pull and says "Up to date" or how many files changed, per pack line.
- **Apply:** **Preview in Sync from package** puts the files through Sync's existing input stage and preview, so nothing changes before you confirm, edited records are kept by default and character sheets are never touched. **Use the normal import instead** lists them as the normal import's multi-file list.
- **Gathering node files** are imported by the Profession Ledger's own import; they are read, listed as handled by the Ledger and not sent to Sync.
- Saved data: three new client settings (token, pull settings, last-pull SHAs). No world data changes, no migration. Tests use a mocked fetch: the real GitHub round trip has not been tried.

## 0.59.0 — 2026-10-24

**Compact pause.** New GM setting **Show the pause as a small indicator** in **GM Setup → General → Game pause** (saved with Save Changes). Off by default, which leaves Foundry's large Game Paused banner exactly as it is.
- **On:** for everyone in the world the big banner is hidden and a small **Paused** label (pause icon plus the word) sits at the top centre of the screen. It does not take clicks, uses the skin's colours and has no animation.
- It follows Foundry's real paused state, including when you load the world already paused and after a reconnect. Pausing and resuming (the Pause button, the spacebar hotkey, other modules) are not touched; only the banner's look is replaced.
- Saved data: one new world setting, `compactPause`, read as off when absent. No migration. New `styles/pause.css`. Tests are mocked: how it looks in Forge has not been seen.

## 0.58.0 — 2026-10-24

**Chat reskin.** The chat sidebar and its messages follow your Ashen Gate skin. Presentation only: Foundry's and dnd5e's own messages, buttons, roll privacy and message menu are the real ones, just restyled. Stacked on 0.57.0.
- **Messages:** one header line (portrait, name, quiet player name and time, small menu). Whispers use a dashed edge, blind rolls a dotted edge and out-of-character messages a double edge, so state never rests on colour alone.
- **Rolls:** small formula, large total, *Critical* and *Fumble* labelled; natural 20 and natural 1 dice are outlined, dropped dice (advantage/disadvantage) struck through.
- **Item cards:** the description starts closed (dnd5e's own chevron still opens it, and an open one scrolls inside a capped height), tags are one quiet wrapped line, a card's attack and damage messages sit close together, and the action buttons (Attack, Damage, Critical, Save, Apply, and so on) are labelled, at least 36px tall, full width on the narrow sidebar, with clear hover and focus rings; the first action is the filled one and actions come last.
- **Chat box:** compact roll-mode row, tidy message box, the editor's Format toolbar appears only while you are typing; the Dice Tray module's tray (if installed) is restyled too.
- **Setting:** *Style the chat panel with this skin* in **My Appearance** (this device, on by default, saved with Save My Appearance). Nothing is saved or migrated; with it off, chat looks as Foundry made it.
- New `styles/chat.css`. Tests are mocked: how it looks in Forge has not been seen.

## 0.57.0 — 2026-10-24

New **Items → Assets** sub-tab (GM only) for the Forge Assets Library.
- **Browse:** thumbnails with folder navigation, a breadcrumb, search, *Show more* and a *Copy path* button on every image. On The Forge it opens the Assets Library; a Source menu switches to the Foundry data folder, which is also what you get when not on The Forge.
- **Add files:** drop several images onto the folder, or press *Choose files…* (a real button, so it works from the keyboard). Each file shows its result (uploaded, replaced, skipped, not uploaded); three upload at a time and *Stop* ends the run. If any file already exists in the folder you are asked once: skip them (the default) or replace them (a red button). Only image files are uploaded. *Create folder…* makes a folder in the one you are viewing.
- **Link files to records:** *Find matching files* looks in the folder you are viewing and the folders under it (up to 4 deep, 200 folder reads) for files named after a record's permanent id, such as `NPC-OREN.webp`. A table shows each record, the file, its image now and the new image. Nothing is written until *Link*. Records with a default image, an icon Manager chose or a file this tab linked earlier start ticked. A record whose image you set in Foundry, or that came with the import, starts unticked and is replaced only if you tick it. A record that changed since the preview is skipped. Only `img` (and Manager's own icon flags) is written. There is no undo, but the table lists every old image.
- **Actors are not linked here.** An existing Actor changes only through Import with *Update existing actors*, so Actors with a matching file are listed as not changed.
- **Missing art:** records with no image or a generic one, filter by kind and by none/generic, with the file name to use. After *Find matching files* a row says "File found" when its file is already in the library. Names are shown, not ids.
- **Rename, move and delete are not offered.** Foundry's FilePicker gives modules browse, create folder and upload only, and The Forge's Assets Library is reached through that same FilePicker, so there is nothing to build these on. The tab says so and has *Manage on Forge…* (opens the Assets Library page). The Forge's own source could not be read while building this; if Forge exposes a delete API, it can be added later.
- Saved data: nothing new is stored. Linking writes only the record's image and Manager's existing icon flags. No migration. Tests are mocked (FilePicker, documents); please check in Forge.

## 0.56.0 — 2026-10-24

**Sync from package** (Import tab). One switch, off by default, that makes the world match the package files you choose, as if they were literally the old ones. It is separate from *Update existing actors* and *Also apply updates*, which keep your edits; while Sync is on the normal import is paused, so the two never mix.

- **Choose everything in one go.** Pick several JSON files and ZIPs at once (Robb's pack is two ZIPs, main and sandbox). "Missing from the package" is judged against the union of all of them, per package line, so syncing the main ZIP alone never removes the sandbox records, and the preview says which package lines it compared against. A ZIP with an import-order manifest (`ag-alpha-manifest/1`) holds a whole pack. Each ZIP keeps its 50-file limit; a sync may join up to 150 files. An id in two files with different content is refused everywhere.
- **Preview first, nothing changes before you confirm.** Create, Overwrite (per-field differences on expand), Kept: edited in your world, Delete (every record by name and kind) and Untouched, with the same counts the run applies. A "Not removed" list for records other modules own.
- **Unedited records update fully; edited ones are kept.** Records match a world document by Manager's permanent id, never by name. Items (with their effects), Journals (pages by name), Roll Tables (results), Macros and NPC Actors take everything the package defines, but a record changed in your world since its import (judged from Manager's record of the last import; an Actor or other document with no such record counts as edited) is left alone and listed under *Kept: edited in your world (N)* with its field differences on expand. The off-by-default option *Also overwrite records I edited* lets the package win instead; the preview then counts the edited fields that will be lost. The same rule applies to deletes: an edited record (or one with no import record) that the files no longer carry is kept, under *Kept: edited in your world, no longer in the package*, and deleted only with that option ticked. An NPC keeps current and temporary HP, death saves, spell slot use, item quantities and uses, and its biography (the GM notes). Items copied onto Actors by the package follow it; items you added to an Actor stay. Fields the package no longer defines, fields adopted from a 2024 core item (Core links) and Actor effects are left as they are.
- **Character sheets are never touched.** No Actor of type character is created, overwritten or deleted, nor anything on one (Items, effects, flags), nor any hotbar. A world Item that is also on a character sheet can be overwritten or deleted and the sheet's copy stays exactly as it is. Refused in the data layer, not just hidden.
- **Delete only what Manager imported.** A document is deleted only when it carries Manager's source flag, its package line (`packageId`) is one of the lines in this sync, and no chosen file has its id. Records imported by an older Manager have no package line and are kept unless you tick *Also delete records not in these files*. Never deleted, and listed as Not removed instead: Keep here, protected-folder, archived, player-owned and scene-placed Actors, macros on a hotbar, Actors that are not NPCs, and records another surviving record still refers to. Deleted ids are retired (a world setting) and a later package cannot reuse one; an id that still exists can always be updated.
- **Other modules' records** (Locations, Routes, Shops and the Quest, Skill Tree, Headquarters, Renown and Strain files) are passed to those modules' own import APIs in update mode; each keeps its own state. Manager now remembers which ids it handed over (a hidden world setting, filled by normal imports too) and lists the ones a newer package drops as *Not removed: remove it in <module>*. Manager never deletes another module's records.
- **Safe to interrupt and repeat.** A typed confirmation (*Replace content from package*), a red *Replace N records and delete M* button, an automatic JSON backup of everything overwritten or deleted (and the other modules' exports) before the first write, and a world check just before writing. Work runs in chunks of 20 with a progress bar and *Cancel sync*. Deletes run last and only when nothing before them failed. Running the same files again changes nothing; a cancelled or failed run is finished by running it again. Rich-text links and other values Foundry stores differently from the package are remembered, so they are not reported as changes forever.
- ZIP artwork uploads to the same folders as a normal import (when *Upload matching ZIP portraits* is on).
- Page links in a Journal are now found by page name when the name is unique (a sync can add or drop pages).
- A record a sync creates, or writes because its content or metadata changed, gets the 0.55.0 ownership rule through the same functions the importer uses (`initialOwnership`, `releasable`): approved + player-visible Items, Journals and Actors become readable by players (Observer), a default is only ever raised. Records whose content already matches are not written; *Release player-visible records…* covers those.
- Saved data: two new hidden world settings, `syncRetiredIds` and `handoffLedger`, both empty by default; no migration. The source flag gains an optional `syncMemo` text on documents a sync writes. Existing documents are untouched until you run a sync. (Tests are mocked; please check on a copy of a world in Forge.)

## 0.55.0 — 2026-10-24

Fix: after an import, every gathering node material, recipe and similar record showed **Unreleased** in Profession Ledger. Manager created every imported world document hidden from players (default ownership None), even when the record is approved and player-visible, and the Ledger rightly treated a record players cannot read as not released.

- **Imports are readable by players when the record says so.** An Item, Journal entry or Actor whose record is `approved` with `player` visibility is now created with default ownership Observer. GM-only (`gm`), `reveal_gated` and not-approved records stay None, and Tables and Macros are unchanged. A re-import raises a None default to Observer under the same rule; it never lowers anything, never touches per-user ownership, and leaves alone a default you lowered on purpose after Manager released the record.
- **Worlds imported before 0.55.0 need a one-time release.** Open **Items → Checks → Release player-visible records…**, press *Find hidden player-visible records*, read the counts and examples, then *Release*. It sets only the default ownership to Observer for approved, player-visible records, in chunks with a progress bar and Cancel, and running it again does nothing. Records that were not imported by Manager are not touched.
- **Pre-session check** has a new *Player visibility* line (WARN while approved, player-visible records are still hidden, with the id list and where to fix it).
- Help and README explain the rule. Saved data: only `ownership.default` and a small `ownershipBaseline` flag on documents you release or import; nothing else changes. Tests are mocked; please check in Forge (see the PR).

## 0.54.1 — 2026-10-23

Fix: when one player saved My Appearance, every other client changed to that skin too. Foundry tells every client when any user's per-user setting changes, and Manager adopted the value it was handed as its own. Now a per-user skin is taken only from your own changes, and another user's change is ignored. The world default and your own Size are unchanged. Saved data is untouched. (Tests are mocked; please check with two accounts in Forge.)

## 0.54.0 — 2026-10-23

Nine new appearance skins, 16 in all. Pick them in GM Setup → General (world default) or My Appearance (your own; every player can choose any of them).

- **Colour skins:** *Blightgreen* (olive-grey with a pale lime accent), *Cinderlight* (near-black with one orange-gold ember), *Hearthfire* (warm amber on dark oak), *Frostbound* (cold blue-white on deep navy), *High Contrast* (pure black and white, yellow focus ring; text at least 7:1 and borders at least 4.5:1) and *Daylight* (cool, low-glare paper with a calm teal accent). Daylight is the only light one.
- **Shaped skins:** *Ledger Book* (ruled lines, column rules and stamped headings on green-cream paper), *Field Journal* (leather cover, stitched edges, pasted-note cards) and *Frontier Map* (faint contour lines, a compass rose beside the title, sepia ink). Like Stone Tablet and Tome Pages they only reshape the shared kit components, work at both sizes, use no images beyond inline SVG and have no animation.
- Every text, status, focus-ring and border pairing of the nine skins is checked by a test (text 4.5:1, focus ring and borders 3:1).
- Saved data: no change. Existing skin choices stay as they are. No migration.

## 0.53.1 — 2026-10-23

Code-read review fixes for the pre-session check and ZIP import.

- **Pre-session check uses Quest Log's item rule.** The Recipes and Skill trees rows counted retired, superseded and archived items, and ids shared by two items, as present. They now count only active items with exactly one holder of the id, so a recipe or perk is flagged when Quest Log would call its item missing.
- **Quest rewards row flags shared ids.** A reward whose item id is held by two items (Quest Log status "conflict") is now listed, as well as one that is missing.
- **ZIP import order no longer depends on the browser's language, and honours the intended order.** Files of the same kind are sorted by plain character comparison and by the number in the `L18_25`-style prefix, not by `localeCompare`. If the ZIP holds the alpha import manifest (`ordered_files`), that order is used (the manifest is listed as used, not as an unknown file). Without it, files sharing a prefix import after the files whose ids they name, so the two `L18_25` files import Artistry first, then Act One. Content files are unchanged.
- Saved data: unchanged. No migration.

## 0.53.0 — 2026-10-23

Pre-session check (Modules tab, GM only). Still strictly read-only: it writes nothing to the world.

- **Clear results** next to *Run pre-session check* removes the report from the window. The report is not saved anywhere (no setting or flag), so this changes nothing in the world. With no report, Clear, Copy and Download are off and the section says "Run the check to see results." Focus stays on *Run pre-session check* after Run and moves there after Clear.
- **Character Hub and Cinders** are in the check: *Module versions* shows them active, not active or not installed like the others, and *Player Access* reads Cinders' switch. Character Hub has no Player Access switch (players open it as their character's sheet), so its line is N-A.
- **New content checks**, each PASS / WARN / N-A with what to do; long lists stop after 10 ids ("and 12 more"):
  - *Recipes*: a craft recipe whose result item (`result_item_id`) or `MAT-*` ingredient is not in the world. Activity recipes are never flagged.
  - *Skill trees*: a tree node whose perk has no imported Item (N-A without Skill Trees).
  - *Core links*: imported Items with a `core_ref` that are not linked yet; "Adopt them in Items > Core links". An Item linked without adopting (Core links' link-only choice) counts as done, as it does in Core links.
  - *Profession Ledger*: tool and skill names from imported profession content that match no dnd5e tool or skill (N-A without the Ledger).
  - *Quest rewards*: a quest item reward whose item is not in the world (N-A without Quest Log's rewards list).
  - *Imports*: N-A. Manager does not store Blocked or Conflict results (it works them out when you preview a package), so the check does not guess them.
- Saved data: no change; no migration.

## 0.52.2 — 2026-10-23

Import fixes from the real-Foundry test run.

- **Deep folder paths no longer fail the import.** Foundry allows at most 4 folder levels. A deeper `folder_path` keeps its first 3 levels and joins the rest into the 4th with " - ": *Ashen Gate/Professions/Artistry/Music/Compositions* files into *Ashen Gate/Professions/Artistry/**Music - Compositions***. Same path, same folder every time, so re-imports reuse it. Applies to Items, Journals, Actors, Roll Tables and Macros. The Import preview shows the folder that will be used under the record's type, plus one note listing the shortened paths. Content files are unchanged. A failed earlier run may have left an empty *Music* folder; it can be deleted.
- **Re-importing a package you already imported plans Update again.** Foundry stores Manager's last-import record of each field in nested form after a document update, and Manager misread that as the package having removed `system`, so every changed record showed Blocked "Source removed system". Manager now reads both forms, so a changed record is Update, one where your edit would be overwritten is Conflict, and a field a package really removed is still Blocked.
- **ZIP import ("Import everything without stopping"): Blocked and Conflict records are listed under Needs your decision** with their reason (grouped, e.g. "Blocked (reason): A, B"), instead of being counted as Skipped.
- **Browse: "activity" finds activity recipes.** The word activity (or activities) now matches activity recipes and names with the word, not every crafted item whose description mentions a dnd5e activity. Other words still search descriptions.
- Saved data: no change; no migration. Earlier imports are read as they are.

## 0.52.1 — 2026-10-23

- Removed the Beta wording from the interface. The module description in Setup → Add-on Modules now reads *GM-only import/library and optional module hub, Player Access dashboard, plus the appearance controller with separate GM and player choices. For Foundry V14.* (before: "…Beta; Foundry V14 runtime unverified.").
- Import messages no longer say "in alpha": a Journal template that shares pages says "Journal pages cannot be shared between records.", and a blocked full replacement says "Full source replacement works for Items only."
- Internal contract ids (such as `ag-appearance/0.1-beta`) keep their names. Saved data: no change; no migration.

## 0.52.0 — 2026-10-23

Browse search and smart icons, from the live test.

- **Browse search finds what a row shows.** Every chip on a Browse row is now searchable, so "activity" lists the activity recipes and "creative" the creative professions. A recipe is also found by its profession's word for a recipe: if a profession calls its recipes "Compositions", searching "composition" lists the profession and its recipes. Craft recipes don't match "activity". Typing in the search box now always starts at the first page of results (before, only Enter went back to page 1).
- **Smart icons: fewer odd picks.**
  - Id-like parts of a name ("LIT-01", "MUS-01", anything with a digit), [TEST]-style tags and words under 4 letters are ignored, except a short list of real words such as axe, bow, orb and ale.
  - A keyword only matches a whole word or its plural, never the start of a longer word ("Lutenist" is not a lute).
  - Creative words point at Foundry core art that exists: artistry, art, painting, portrait, canvas and brush give a paint brush; music, lute, lyre, ballad, song and instrument give an instrument; poem, verse, literary, quill and scroll give a scroll, quill or book; play, mask, theatre and performance give a mask.
  - When nothing fits the name well enough, the record gets Manager's generic icon for its type, and the Import preview says **no confident match** (Improve icons says "No confident match; use Change…"). The kind or the description alone no longer picks an icon, so an activity recipe with an unhelpful name gets the generic recipe icon instead of a random mask.
  - Unchanged: an icon set on a record or by you in Foundry is always kept, Change… and Undo work as before, and imports, ids and saved data don't change.
- Saved data: no change; no migration.

## 0.51.0 — 2026-10-22

- **Creative Work Orders.** Import now accepts a Work Order (`ORDER-*`) whose `work_order_domain` is `creative` (Artistry commissions such as a ballad or a portrait), alongside `crafting` and `production`. A missing or unknown domain is still refused, now with "Work Order requires a crafting, production or creative domain." Matches Quest Log 0.18.0.
- Saved data: no change; no migration.

## 0.50.0 — 2026-10-22

Import a whole ZIP without confirming each file.

- **Import everything without stopping** (new, off by default, on the ZIP files list). Each ticked file is previewed in the usual order and its new records and metadata refreshes are imported straight away, with the same checks, backups, Import history and results as pressing Import yourself. Your Options (profile, update and icon settings) still apply, and records the preview blocks or excludes are never imported. It starts off again for every new ZIP.
- **Also apply updates to records that already exist** (only with the first box). Off: records already in your world are left as they are and listed as **Needs your decision** in the summary. On: the updates your Options allow are applied too, after Manager downloads its usual backup of the changed documents. An icon-only change counts as an update.
- **Pauses only when needed.** Auto mode stops at a file with errors, or when an import fails or cannot start; **Skip this file** goes on with the rest, **Stop ZIP import** ends it. While it runs, the window shows "File n of m" with the file name, and **Stop ZIP import** stays available (it stops after the current file).
- **Summary.** At the end, one row per file: Created, Updated, Unchanged, Needs your decision, Skipped and Failed, with the same Done / Done with notes / Needs attention labels as the Import results panel.
- Quest Log, Skill Trees, Strain, Headquarters and Renown files run through their own modules the same way. A file whose module is off or too old is listed as Nothing to import, with the reason.
- With the box off, ZIP import works exactly as before.

## 0.49.0 — 2026-10-22

For effect notes and recipe names in Profession Ledger 0.29.0. Display only: imports, ids and saved data don't change.

- **Effect notes on activities.** An activity recipe's effect note (`effect_note`, up to 400 characters: a boon the GM decides at the table) shows in Browse as an **Effect note** chip and detail field, and Browse search finds its words. The Import preview row says "Effect note" after the effort and tier. A note on a craft recipe is not shown (the Ledger ignores it).
- **What a profession calls a recipe.** A Profession record's `recipeLabel` / `recipeLabelPlural` (1–30 characters each) shows in Browse as **Recipe label**, for example "Formula / Formulas", as a chip and detail field, and in the Import preview row. A profession with only a recipe label and no category now shows it too. A label longer than 30 characters is ignored, as in the Ledger.
- Re-importing a record that gains either field shows as a metadata refresh, as for any new field.
- New sample: `samples/AG_Artistry_v0.49.0_Test.json` (synthetic [TEST] data) adds an effect note and recipe labels to the Artistry sample.
- **Content checker** (`scripts/validate-content.mjs`, repo root): notes, not errors, when an effect note isn't text, is over 400 characters or is on a craft recipe, and when a recipe label isn't 1–30 characters of text.

## 0.48.0 — 2026-10-22

For the new Artistry profession in Profession Ledger 0.28.0.

- **Creative professions import.** A Profession record with `profession_kind: "creative"` (or `category: "creative"`) imports like a crafting or gathering one. Artistry is `PROF-ARTISTRY`.
- **Activity recipes import.** A Recipe record with `kind: "activity"` (a performance, a painting) has no ingredients and no result item. It imports as its recipe Item, the thing a character learns, and nothing else: no result Item and no "missing result item" or "no ingredients" problem. Recipes without `kind` are craft recipes and import exactly as before, errors included.
- **Import preview:** under the Type, a recipe shows *Activity* or *Craft* with its effort and tier ("Activity · Short effort · Apprentice"), and a profession shows its category ("Creative"). The downloaded preview report has the same line.
- **Browse:** recipes get an *Activity* or *Craft* chip, professions their category, with *Recipe kind*, *Effort*, *Tier*, *Tools* or *Profession category* in the detail. Searching "activity" finds activities.
- **"Any musical instrument"** (also "Musical instrument", "music") is a group of tools. Manager never checked tool names, so it imports in a profession's access list and in `required_tools` like any other.
- **Smart icons know creative words:** music, instrument, lute, lyre, drum, song, performance (instruments); paint, brush, canvas, art (painting); sculpt, statue (sculpture); poem, verse (scrolls and quills); play, mask, theatre (masks). "Instrument" now means a musical instrument, not a hand tool. An activity whose name matches nothing gets a stage or instrument icon instead of a document.
- The new fields (`kind`, `access`, the creative category) are kept whole in the stored definition and in world export.
- New sample: `samples/AG_Artistry_v0.48.0_Test.json` ([TEST] Artistry and two [TEST] activities).
- Saved data: no change. No migration.

## 0.47.0 — 2026-10-22

- **Smart icons.** A record with no icon, or only a placeholder (blank, Foundry's bag / mystery man / d20 / dice art, dnd5e's default item art, Manager's own generic icons, or a local file that is missing), now gets a fitting icon from Foundry's own icon library (core `icons/`, plus `systems/dnd5e/icons` when it can be read), picked from its name, kind and tags: "Iron Caltrops" gets a caltrops icon, "Healing Draught" a potion, "Oak Shield" a shield. The same record always gets the same icon. If nothing fits, the generic category icon is used as before. The words-to-folders list is in `scripts/icon-keywords.js` and easy to extend.
- **Icons you chose are never replaced.** An icon set in the import file is kept exactly as written, even a generic one used by many records (the brown scroll stays). Remote URLs and `assets/` or `worlds/` paths are never touched. On a re-import Manager fills an icon only when the world copy still has a placeholder; an icon you changed in Foundry stays. Icons Manager picked before are picked again only when you tick **Re-pick smart icons**. A re-import whose only change is filling a placeholder icon shows as **Icon** in the preview.
- **Import preview: Icon column.** Each record that gets a chosen icon shows a small picture, the path and why ("matched: potion"), with **Change…** to pick another file (your pick is what Import writes) and **Use suggestion** to go back. **Choose icons for records without one** in Options turns it off (on by default; remembered per user). The icon library is indexed once per browser in the background ("Indexing icons…"); the preview never waits for it, and if the library cannot be read (on The Forge, say) generic icons are used.
- **Items → Checks → Improve icons.** *Find placeholder icons* lists world Items and Actors whose icon is a placeholder, with a suggestion and **Change…** for each (player characters start unticked). **Apply (n)…** writes in chunks of 50 with **Cancel**, **Download backup** saves the current icons first, and **Undo last icon change** puts the last run back (only icons still as Manager left them). GM only.
- Each imported Item, Actor, Roll Table and Macro now records who chose its icon: `flags.ashen-gate-manager.iconSource` (`smart`, `authored` or `fallback`) and `flags.ashen-gate-manager.iconPath`. A Change… pick counts as `authored`. Packages may leave out `foundry.data.img`: Manager chooses one.
- Saved data: no migration. New world setting `iconUndo` (hidden) for Undo; the icon index is cached in this browser's localStorage. Documents imported before 0.47.0 keep their icons; placeholder ones can be filled by a re-import or Improve icons.

## 0.46.1 — 2026-10-22

- Locations 0.20.0 retired routes. A Route record in an import is now skipped with "Routes are retired; make a location with type Route instead." (it used to say to enable or update Locations). Location records in the same file still import. Manager still passes Route records on to a Locations that can import them.
- Saved data: no change. No migration.

## 0.46.0 — 2026-10-22

UI/UX cleanup (docs/ui-audit-2026-10.md, General Manager; shared kit 2.2 helpers). Nothing about importing changes.

- **Six tabs: Import · Items · NPC Codex · Modules · Scenes · GM Setup.** NPC Codex is its own tab (it was the 8th icon in the Items rail). History is now **Import → Import history**. The arrow keys move between tabs; focus stays on the tab you picked.
- **Text sub-tabs instead of icon rails.** Items: **Browse · Records · Folders · Core links · Checks · Export**. Scenes: **Live · Moods & layers · Export & import**. The search and filter toolbar shows only on Browse, Records, Folders and Core links.
- **Items filters behind Filters (n).** The toolbar is one row (search, Filters (n), Sort / Group on Browse, Clear filters, Load compendiums); Filters (n) opens a second row with Source, Type, Origin, Rarity, Folder, *Has core_ref* and, on Browse, its own filters. Results start right under the toolbar. The search syntax moved to Help.
- **Folders in four folds:** Clean compendiums (open), Organize a selection, Rules & protected folders, History. Shorter help text; the full "how the rules decide" is in Help.
- **NPC Codex detail sub-tabs: Reveals · Notes & links · Player preview.** Reveals are marked *Applies now*; Notes & links has its own Save Changes at the bottom. Unsaved notes are kept while you switch sub-tabs and asked about before you pick another NPC or close the window.
- **Appearance:** the world default skin is set only in **GM Setup → General**, with the skin cards. The header button is now **My Appearance** (your own skin and size). In My Appearance, Size now saves with *Save My Appearance* (it used to save on click), with Cancel and an "Unsaved changes" status.
- **GM Setup sub-tabs: General · Core sources · Developer Tools.** Developer Tools now holds the example package, the sample/starter/manifest downloads (moved from Import → Options) and *Adopt & tag world Items* (moved from the Items rail). Unsaved GM Setup changes survive tab switches and re-renders; closing the window asks first.
- **NPC Codex player access is on the Modules tab.** General Manager now has a card there, *General Manager (NPC Codex)*, with Reveal / Hide like the other modules, and **Hide all** covers it. It uses the same setting as before (`codexPlayerAccess`); GM Setup shows its state with a link to Modules. The Manager window itself stays GM-only.
- **Import Options:** one drafts control, the **Import profile** (Development includes draft, proposed and example records). The separate *Include draft* box is gone.
- **Keyboard and screen readers:** every file picker (Import, organize rules Import, Codex restore, moods file) is a real button the keyboard can reach. Deity links in the GM and player Codex are buttons. Message-bar chips are plain toggle chips; the menus no longer claim a menu role they don't support. Module card **Open** buttons name their module. My Appearance and the player Codex have Help.
- **Shared kit parts:** Records and NPC Codex use the kit split, key/values, rows, cards and segmented radios (so Stone Tablet and Tome Pages reshape them); toned text on tinted fills uses the kit ink tokens (clearer on light skins); History, Checks and Pre-session statuses have toned badges. Removals ask with the kit danger confirm, where Cancel is the default.
- **Labels:** preview-then-apply buttons say **Apply (n)…** (Clean compendiums, Organize, Core links); imports say **Import (n)**. The mood editor replaces the list while you edit, with a way back.
- Removed the unused `appearance-consumer.mjs` helper. `api.appearance.applyTo` is documented as needed only for detached roots (pop-outs); no appearance setting or API name changed.
- Saved data: unchanged. No setting, flag or id was renamed and nothing is migrated; sub-tab, fold and Filters-row choices are remembered per user in this browser.

## 0.45.2 — 2026-10-22

- Shared UI kit 2.2 (no visible change).

## 0.45.1 — 2026-10-22

- **Works with Locations 0.18.0.** Locations was renumbered from 1.18.0 to 0.18.0 (the suite is pre-release). Manager never compares a Locations version number any more: the Pre-session check's *Module versions* row asks whether Locations offers `importLocations`, `previewLocation`, `setLocationState` and `publishLocation`, and its *Migration* row runs when Locations has `moveLocation` and `setAudience`. Before this, Locations 0.18.0 would have been reported as "older than 1.3.0" and its migration skipped. Route import, Browse and World export already checked for `importRoutes` / `listRoutes` and are unchanged; their "not active" messages no longer name a version.
- Saved data: unchanged. No migration.

## 0.45.0 — 2026-10-22

- **Import tab, less scrolling.** The tab is now a short row of controls (choose file, what is loaded, Clear, Download report) and folds: **Load** (package details), **ZIP files** (the file list), **Options** (drafts, update switches, profile, advanced/sample files) and **Preview** (summary and the record table, which scrolls inside its own box). Which folds are open is remembered on this device. **Validate & Preview** and **Import Selected Documents** stay in view.
- **Messages in a bottom bar.** Validation errors, Import review notes, Links to other Ashen Gate modules and Import results moved out of the tab into a bar at the bottom of the window with a count for each; open it to read one kind at a time in a box of limited height with its own scroll. It opens by itself on new errors or a new result, and stays shut once you close it.
- **Items tab lists** (Adopt table, Checks results, Clean compendiums and Organize groups, rules, Core links) scroll inside their own box like the Ashen Gate records list, so no tab needs endless page scrolling.
- **Clean compendiums no longer freezes on big worlds.** Commit writes 50 documents at a time without redrawing the sidebar for each, gives Foundry a turn between chunks, and shows a progress bar with **Cancel move**. Cancel stops after the current chunk: what was moved stays moved and is in **Undo last organize**, the rest is untouched. If a write fails part way, what was written is in Undo too. Undo and Organize Apply also write in chunks of 50.
- **"Cinder - Powers" folder.** Cinder powers filed under `Ashen Gate/Cinders/Powers` now go to `Ashen Gate/Cinders/Cinder - Powers`. An existing `Ashen Gate/Cinders/Powers` folder is renamed once (when the GM loads the world, and before an import), only if it holds Manager-imported powers; any other folder called Powers is never touched, and if a "Cinder - Powers" folder already sits beside it nothing is renamed. Nothing else in the folder changes.
- **Players' Game Settings show nothing of General Manager.** My Appearance is GM-only there (players use the Appearance button in Ashen Gate | Utilities); **Open NPC Codex** appears for players only while GM Setup → *Let players open the NPC Codex* is on.
- **Character Hub follows Player Access.** Revealing a module on the Modules tab also switches on its parts in the Character Hub's Player visibility (through the Hub's public `api.playerVisibility.set`, when the Hub is active); revealing Cinders also shows the Strain bar, and hiding Cinders (or Hide all) hides it. You can still turn parts off in the Hub's GM Setup.
- Saved data: two new settings, `importLayout` (this device's folds) and `folderRenames` (world, records the one-time rename). No migration of existing data.

## 0.44.3 — 2026-10-22

- **Import fix:** after Apply, the link pass no longer reports "Optional link LOC-/FACTION-/QUEST-…: missing" for records that exist in Locations, Renown, Quest Log or Headquarters. It now asks the owning module (when active) whether it holds the record; if it does, the link is kept by its permanent id and History shows one note per record, "Linked by permanent id to Renown record FACTION-…". If that module hasn't imported the record yet, the note reads "will link when Renown imports it" (plus "Renown is not active in this world" when it is off). Ids no module owns are still "missing".
- `SHOP-` ids belong to Utilities: a link to a shop is informational in the preview and after Apply, like the other modules' records. No new linking is added.
- No import-behaviour or saved-data changes beyond the link check (a link to an existing record of another module is no longer listed as unresolved on the Manager document).

## 0.44.2 — 2026-10-21

- **Import preview:** an optional link to a record another Ashen Gate module owns and imports itself (Locations `LOC-`/`RTE-`, Renown `FACTION-`/`RENOWN-`/`DEITY-`, Quest Log `QUEST-`/`ORDER-`/`CONTRACT-`/`ASSIGN-`, Headquarters `FAC-`) is no longer listed as an "absent" reference in Import review notes. It shows in a separate info box, **Links to other Ashen Gate modules**, as "links to Renown record FACTION-… (imported separately)", adding "Renown is not active in this world" when that module is off. Links to ids no module owns are still warnings.
- A *required* link to such a record still blocks the import as before; its message now says which module it comes from and to import it there first.
- No import-behaviour or saved-data changes.

## 0.44.1 — 2026-10-21

- **Import fix:** choosing a file in the Import tab while an import was running cleared the loaded package and aborted the import part way ("Cannot read properties of null (reading 'records')"). While an import is writing, the file picker and the other Import options (profile, drafts, update switches, ZIP ticks, record ticks, portrait upload) are now disabled, and their handlers ignore any change, so the running import always finishes. Choosing a file (the same one included) works again as soon as it ends.
- No saved-data changes.

## 0.44.0 — 2026-10-21

- **Import:** `Shop`, `Service` and `MerchantList` records (shopping, Utilities 0.21.0+) are listed in the preview like Routes (create / update / kept, with drafts and blocked statuses as usual) and handed to Utilities' `api.shops.importShops` after the package's Items are created, in the same run. The results panel shows each one, with any item line Utilities couldn't find.
- Without Utilities 0.21.0 (or with it off) they are skipped as "Needs Utilities 0.21.0 or later"; nothing else in the import changes.
- The update switch is now **Update existing locations, routes and shops**. Shop stock left, coins, sales and who a shop is shown to are always kept.
- No saved-data changes.

## 0.43.1 — 2026-10-21

- Shared UI kit 2.1.0 and dialog helper: choice dialogs follow the Ashen Gate look (Cancel on the left, the choices on the right); red buttons, badges and grey text on selected or striped rows are easier to read in every skin (at least 4.5:1); a hidden empty state stays hidden; disabled list rows keep readable text.
- Stone Tablet and Tome Pages red buttons use the same easier-to-read red text; screen-reader labels use the kit helper (no local copy).
- No behaviour or saved-data changes.

## 0.43.0 — 2026-10-21

- **UI standard look (same layout).** Standard header (Ashen Gate | General Manager, GM only flag, version read from the module, Help); the emblem is the boxes icon used everywhere else. The header and tabs stay in place while a long tab scrolls. GM Setup is the last tab.
- **Buttons look right.** The old panel button rule that gave every button a gold border is gone: Cancel is a plain ghost button, small buttons are small, and Remove / Reset / Hide buttons are red (each still asks first). Remove sits in the editor header, never next to Cancel. Editors and GM Setup end with Cancel on the left and Save on the right.
- **GM Setup:** settings only, all saved together with **Save Changes** (Cancel drops them). New **World appearance** field (the same setting as the header Appearance menu). **Let players open the NPC Codex** no longer saves the moment you tick it. **Load example** moved to Developer Tools at the bottom. Same setting keys; no saved data changes.
- **Appearance menu:** the chosen skin card is highlighted again, the saved world default is marked, and it has a Cancel button.
- **Items:** one toolbar (search, filters, Sort, Group, one Clear filters, one Load compendiums) and one pager style. Kit tables with stripes, kit badges and rarity badges, kit empty states. Pre-session check stays a tool on the Modules tab.
- Tooltips use Foundry's tooltip instead of slow browser hover text; icon-only buttons have labels. Settings menu now reads "General Manager / Open General Manager". My Appearance and the player NPC Codex use the standard header and open larger at Comfortable size.

## 0.42.1 — 2026-10-21

- Confirmations name the action (no more Yes/No), Help opens with a Close button, dialogs follow the Ashen Gate look; test wording removed from player views.
- All 24 confirmations use the shared dialog helper with sentence-case question titles ("Delete managed content permanently?", "Replace fields from the source?", "Hide all player windows?", "Copy into a staging compendium?"). Delete, archive, replace, hide, undo and reset are marked as danger. Messages name documents instead of ids.
- "Beta" is gone from the window header; "pending Tim confirmation" and the "Other workstreams" note are gone from the Import and Modules tabs.
- Preview and item-card errors show as a red notice instead of a badge.

## 0.42.0 — 2026-10-21

- Shared UI kit 2.0.0: rounded compact look for shared parts, Comfortable size option (General Manager → My Appearance), shared dialog helper.
- **Size setting:** new per-device **Size** switch (Compact / Comfortable) in My Appearance and in the GM Appearance popover. It is a client setting (`uiSize`, this browser only), any player can change it, and it applies right away: Manager writes `data-ag-size` on the page and every Ashen Gate window follows. Compact is the default; without Manager every module stays Compact. The General Manager window opens 1.2× larger at Comfortable. `api.appearance.listSizes()` / `setSize()`; `getState()` gains `size`.
- Rarity colours now come from the kit (Common is grey so it shows on light skins); Manager's own rarity pills keep their classes.
- Stone Tablet and Tome Pages keep their own corners and shape the new kit parts.

## 0.41.2 — 2026-10-21

- **Organize rules import checks the file first.** A file of the wrong kind (for example an Organize backup), with no rules list, with no rules or with an invalid rule is refused with the reason before anything is asked. It no longer asks "Replace with 0 rules?" first.
- **Scene moods import:** a preset with a `kind` other than `mood` or `layer` is now reported and skipped (it was silently read as a mood). The same id twice in one file shows in the preview (the later copy is skipped) instead of showing as New and then failing at Import. Import is all or nothing: both lists are checked before anything is saved, and a failed save puts the other back.
- **Core Links:** a D&D Beyond import with no core source book no longer counts as 2024 from dnd5e's default `rules` value alone, so it is not offered as a weak 2024 candidate.
- **NPC Codex:** re-importing an NPC whose record text changed (role, wants, codex block, ...) but whose Actor did not now updates the stored record (with *Update existing actors* on), so the Codex shows the new text. Before, it said Unchanged.
- **NPC Codex:** revealing an unknown field now says it is not a Codex field and lists the ones you can reveal (it used to say GM-only). The GM view no longer looks among Renown deities for a faction link (deities are `DEITY-` links).
- `api.definitions.dispose()` and `api.appearance.refresh()` now refuse non-GM callers.
- Messages say **Items** where they still said Library.
- No saved data changes; no migration.

## 0.41.1 — 2026-10-21

- **Security fix: the NPC Codex could show players linked records they had not found.** A player's Codex is built on the GM's client, where Locations, Quest Log and Renown answer with GM data, so the Connections list could carry the name (or, when no name was found, the id) of a hidden location, unrevealed quest, undiscovered faction or undiscovered NPC.
- Now every link kind follows the owning module's own player view: a **location** only if the player's Locations shows it as revealed, a **quest** only if the player's Quest Log shows it, a **faction** only if the player's Renown shows it with its name, an **NPC** only if that NPC is discovered in the Codex for the party or one of the player's characters, a **deity** only if Renown says they discovered it (as in 0.40.0). The player's own client lists what it can see and sends only those ids to the GM; the GM never adds a name for them.
- Anything else shows as **Unknown**, with no id, no name and no link. A link whose module is missing, hidden or failing is Unknown too.
- **Preview as player** shows locations, quests and factions as Unknown (the GM's client cannot run those modules' player views for someone else) and says so under the preview.
- No saved data changes; no migration.

## 0.41.0 — 2026-10-21

- **Modifiers on items and perks.** `ITEM-*` and `PERK-*` records may carry a record-level `modifiers` block (`ag-modifiers/0.1`): a list of `ag-modifier/1` entries `{target, value, label, scope?, op?, applies?, stack?, requires?}`. Manager checks the shape (schema, 1–20 entries, a known scope on the entry or the block, no unknown fields, `op` only `add`, a whole-number value that isn't 0, a label, `applies` an object, `requires` lists of canonical ids). The only scope is `cinder`. A modifiers block on any other record (a `POWER-*` uses `power.modifiers`) is refused.
- **The scope's module checks the rest.** Each scope's entries go to its owner's public `api.modifiers.validate(entries, {recordId, record})` (feature-detected) in the Import preview and again just before Apply; its errors block the import. Ashen Gate | Cinders 0.1.0 has no modifier check yet, so these records import with one "not checked" warning. Manager never applies a modifier.
- **`implementation`** (optional, display only) on any perk-like record: `automatic`, `informational` or `gm_resolved`. Anything else is refused. `HPERK-*` keeps Headquarters' own rule (which also allows `hybrid`).
- The blocks are stored as written in the record's definition (`source.definition`), like `power`. Import never touches Cinder instances, sockets, bearers or Strain.
- `scripts/validate-content.mjs` runs the same checks (and the scope owner's exported `validateModifiers` once it has one). New schema reference: `docs/modifiers-schema.md`, synthetic set in `test-fixtures/modifiers/`. `docs/perks-and-modifiers-architecture.md` (approved, with Robb's decisions) and the ChatGPT brief `docs/perks-and-modifiers-for-gpt.md` are now on main.
- No saved data changes; no migration.

## 0.40.0 — 2026-10-21

- **NPC Codex links to deities.** `codex.links` (and Connections added in the Codex) now accept `DEITY-*` ids. In the GM and player Codex a deity link opens **Ashen Gate | Renown**'s Pantheon on that deity (`api.open({deityId, actorId, tab: 'pantheon'})`, feature-detected).
- **Players never learn about an undiscovered deity.** The GM side asks Renown which deities each player's characters have discovered (`getPantheon`); any other deity link is sent as **Unknown**, with no id or name. The player's own client double-checks with Renown's player-filtered `getDeities`.
- Renown missing or hidden, or the deity not in this world: the link is plain text with a tooltip, never an error.
- `scripts/validate-content.mjs` accepts `DEITY-` in `codex.links`. `docs/npc-codex-schema.md` updated.
- No saved data changes; no migration.

## 0.39.0 — 2026-10-21

- **Cinder content imports and is checked.** Cinder definitions (`MUT-*` with a `cinder` block), powers (`POWER-*` with a `power` block) and Backfire tables (`BF-*`, `entity_type: "BackfireTable"`) import as ordinary documents. Their typed blocks are checked by **Ashen Gate | Cinders** (`api.cinder.validateDefinition`) in the Import preview and again just before Apply, so a mistake (a lethal Backfire effect, a Push with no Strain cost, an unknown modifier) blocks the import with Cinders' message. Without Cinders the records still import, with a warning that their blocks were not checked.
- **Strain config files** (`ag-strain-config/0.1`: band names, Backfire schedule, rest recovery, effect-roll bonus) are recognised on the Import tab and handed to Ashen Gate | Cinders (`api.strain.previewConfigImport` / `importConfig`). They are also read from a ZIP bundle, after tree files. It only changes the Strain config, never a character's Strain.
- **Importing never touches live play state:** no Cinder instance, bearer, points, unlocks, Strain or Backfire is created or changed by an import or a re-import.
- `scripts/validate-content.mjs` checks the same blocks and the Strain config file (and notes references to records outside the file). New schema reference for content writers: `docs/cinder-strain-schema.md`, with a complete synthetic set in `test-fixtures/cinder/`.
- No saved data changes; no migration.

## 0.38.1 — 2026-10-21

- **Fix: hand-made Homebrew items were filed under Core 5.5e.** dnd5e 6.0.6 gives every new Item `system.source.rules: "2024"` (or `"2014"` in a legacy-rules world) and `revision: 1` with an empty book, and Organize, Clean compendiums, the Items Origin filter and Core Links' world candidates all treated that rules value as core. Core now needs **positive evidence**: a Plutonium import, a core source book (PHB/DMG/MM 2014 or 2024, SRD 5.1/5.2, `XPHB`…, and full titles like `Player's Handbook (2024)`), or a dnd5e system compendium. A copy from a dnd5e compendium or a D&D Beyond import with no core book is **weak** evidence. An item with only the default rules, no source, a custom source or a third-party/homebrew book is **Homebrew**. 2014 core and SRD 5.1 still count as Core.
- **Why, per move:** the Organize and Clean compendiums previews show the reason for each move (e.g. `Core 5.5e: source book PHB 2024`, `Homebrew: no source book (rules "2024" alone is dnd5e's default for new items)`).
- **Weak evidence starts unticked** in Clean compendiums, with a note; Organize marks it "weak evidence: check it".
- **Keep here in Clean compendiums:** world rows now have Keep here (same flag as Organize's). Protected folders also hold items in place.
- `docs/organize-rules.md` updated.
- **Migration:** none; no saved data changes. Saved custom rules are unchanged (`sourceTagged` just reads the new evidence). Items already moved by a previous run go back with **Undo last organize** if that run is still the most recent and the items have not been moved since.

## 0.38.0 — 2026-10-21

- **Item preview.** In Items → All items, picking an Item's name shows dnd5e's own item card (the same `richTooltip` card the native sheet's tooltip uses) in the details pane, with below it: where it lives (World, or Compendium: label and id, locked or not), the full folder path, the uuid, and type, rarity, source (book, page, 2024/2014 rules), origin, core_ref, Ashen Gate id, price, weight and attunement when present. Ashen Gate records shows the same preview for an Item. Hovering an Item name there (and in Adopt and tag) shows dnd5e's tooltip through its `data-tooltip-html` + uuid mechanism. Read-only and GM-only (the preview checks the GM itself); a compendium item is loaded on its own by uuid, never the whole pack.
- **Player access is back on the Modules tab.** Each module card shows a badge (Visible to players, Hidden from players, GM only, Not installed, Module disabled, Player access unsupported) and **Reveal to players** / **Hide from players** next to **Open**; **Refresh** and **Hide all** (asks first, reports failures) sit at the top of the tab. Same safeguards and the same `ag-player-access/1` calls: each module saves its own setting, eligibility is re-checked at click time, Manager stores nothing. Removed from the Appearance panel.
- **Appearance is a dropdown in the top bar** (next to Help), no longer a tab: the same skin cards and swatches, Save World Default, Open My Appearance, the effective/override line and status. Closes on Escape or a click outside; arrow keys move between skins; fits narrow windows. The old tab id `appearance` still works: it stays on the previous tab and opens the dropdown. Help and GM Setup now point to the new places.
- **Migration:** none; no saved data changes. Public API unchanged.

## 0.37.0 — 2026-10-21

- **Item Active Effects from a file.** Item records may carry `foundry.data.effects`, so a package can ship mount and pet gear, perks and magic items with their bonuses as real Active Effects. Each effect has its own permanent `eff_id` (stored on the effect as `flags.ashen-gate-manager.effect.effId`; never matched by name), `name`, `transfer` (required), `changes[]` `{key, mode, value, priority?}`, and optionally `img`, `description`, `disabled`, `duration {seconds, rounds, turns}` and `statuses`. `mode` takes Foundry's numbers 0–5 or the names `custom`, `multiply`, `add`, `downgrade`, `upgrade`, `override`. Format: `docs/item-effects-schema.md`.
- **Re-import:** new effects are created; an effect Manager made is updated field by field, and a field you edited in Foundry is kept (if the file and you both changed the same field, that effect is kept whole). An effect missing from the file is never deleted; effects made by hand are never touched. A re-import of the same file writes nothing. The preview lists every effect under its Item as New, Update, Kept or Untouched; the result panel gives counts.
- **Safe by design:** empty keys, bad modes, non-string/number values, unknown effect fields and duplicate `eff_id`s are errors; at most 20 effects per Item and 30 changes per effect. Keys mentioning macros or scripts, `flags.core.*` and document fields are rejected, and nothing in an effect runs.
- **Item flags allow-list:** only `ashen-gate-character-hub.companion.role` (`mount-gear`, `mount-perk`, `pet-clothing`, `pet-perk`) is imported, as a managed field. Other flags (and effect flags) are dropped with a preview warning; Manager's own source flag is always written from the record. A newly managed field whose live value already equals the file (e.g. a role you set by hand) is adopted instead of blocking the Item; a different live value still blocks for review.
- `scripts/validate-content.mjs` checks `effects` with the same rules, and notes dropped flags and companion items with `transfer: true`. `docs/companion-items-schema.md`: the [TEST] Saddle example now carries a Walk speed +10 effect.
- GM-only as before: the import refuses players, and the effect writer checks the GM itself. World Items only: Actor-embedded Items, templates and compendiums are unchanged.
- **Migration:** none. `effects` and `flags` are new optional fields, old files import unchanged, and no saved data changes.

## 0.36.0 — 2026-10-21

- **Items tab.** Browse, Library, Organize and Core Links are now one **Items** tab with the Library-style icon rail: **All items** (the Browse search), **Ashen Gate records** (the Library list, inspector and Actions), **Folders** (Organize), **Core links**, **Checks** (Check library and the Housekeeping report), plus **Export and backup**, **Adopt and tag** and **NPC Codex** (the other Library rail entries, so nothing is lost). The Library, Organize and Core Links buttons are gone from the top bar.
- **Shared filters, kept across the rail:** search, Source (World or one compendium), Type, Origin (Ashen Gate, Core 2024, Core 2014, DDB / Plutonium, Homebrew), Rarity, Folder (with sub-folders) and *Has core_ref*. Origin comes from what importers write: Manager's source flag, `flags.ddbimporter` / `flags.plutonium`, then `system.source` 2024 or 2014 (or a dnd5e system pack); anything else is Homebrew. Rarity shows in the shared colours (common white, uncommon green, rare blue, very rare purple, legendary orange, artifact red), CSS variables `--ag-rarity-*` on `:root`.
- **Folders: this selection or folder.** Filter (e.g. Origin: DDB / Plutonium, or one Folder), then choose *This selection or folder* and Preview: only those documents are planned, and Apply runs exactly what was previewed. Choosing it switches Move to *Refile everything* so documents in your own folders are included (you can switch it back). Preview, Download backup, confirmation, Undo, protected folders and Keep here work as before. Organize uses the Source filter (World when All sources).
- **Clean compendiums** (Folders view, one button). Checks the world sidebar (Items, Actors, Journals) and every compendium against the folder rules (Ashen Gate / Core 5.5e / Homebrew), with *Refile everything*, so whole imported sets (DDB, Plutonium) in their own folders are found too. The preview lists every move by place and document type, each ticked; untick any (or *Untick all* per group), then **Commit**. Writes go in batches of 250 with a progress bar; Download backup, a labelled confirmation and **Undo last organize** (the whole run, every place) work as for Organize. Protected folders, Keep here and player characters are never moved. Locked world compendiums are not read and are listed as "locked, skipped" with how to unlock; module and system compendiums are listed as skipped (Foundry does not allow changing them). A move whose document changed since the preview is left alone and named. API: `api.organize.cleanPreview()` / `cleanApply({moves})`, GM-only.
- **Core links:** with filters on, only matching scanned items are shown; Apply and Download backup use only the ticked rows you can see. Apply is still opt-in with a confirmation and backup.
- **Large worlds:** All items and Ashen Gate records draw 100 rows per page; filtering 2,500 items stays well under a second in tests.
- **Migration:** none; no saved data changes. Old tab ids `browse`, `library`, `organize` and `corelinks` (and Library rail sections) open the matching rail entry. API names are unchanged; `api.organize.preview/apply` accept optional `ids` and `folderId`, `api.browse.search` accepts optional `shared` filters. Everything stays GM-only in the API.

## 0.35.1 — 2026-10-21

Alpha-test fixes.

- **Scenes: Cold night and Blood moon now show.** Foundry only blends the night tint in as the scene gets dark, and only when *Blend day and night colours with darkness* is on. Both layers now turn that on, and on a bright scene the message says to add a darker mood or raise Darkness. Saved, unedited copies of these two default layers are read as the fixed version (nothing rewritten); layers you edited are left alone.
- **Scenes: Back to normal restores the scene's original values.** It used to undo only moods and layers, so a fine-tune change (or swapping moods after one) could leave the scene dark. Manager now records each field's value before it first changes it (mood, layer or fine-tune) in the scene's `moodStack` flag, and Back to normal writes all of them back and clears the fine-tune draft. Removing a single layer still keeps your own edits. Scenes from 0.35.0 restore from their stored stack; no migration step needed.
- **Organize: buttons work again.** Preview, Apply, Download backup, Undo, Cancel and Run report were wired to the Core Links handler since 0.26.0 and did nothing. Every Preview now also says what it checked and why nothing would move (e.g. items in your own folders need *Move: Refile everything*). Organize works on the whole world sidebar or one compendium, not a single folder; the toolbar now says so.
- **Core Links:** a scan with no Ashen Gate items carrying `core_ref` now explains that and what to do.
- **Library:** the empty state says Library lists only Ashen Gate records imported through Manager, and points to Browse for other items.
- **GM Setup:** plain-language labels and hints for *Let players open the NPC Codex* and *Core sources*. Behaviour unchanged.

## 0.35.0 — 2026-10-20

- **Scenes: layers.** You can now stack layers on top of the base mood from an *Add a layer* strip: Mist, Rain, Snow, Cold night, Blood moon, Hearth glow, Pitch black, Bright moon. They are editable like moods (Moods & layers → Edit / Duplicate / New layer). Core Foundry has one weather per scene, so a weather layer replaces the weather below it, and the message says which.
- **Safe undo per layer.** *On this scene now* lists the mood and its layers, each with a remove button. Removing one puts back only the fields it changed. A field you changed since (Scene config or Fine-tune) is kept, and the message names it. If a higher layer also set the field, nothing visible changes until that layer goes. **Back to normal** removes everything the same way.
- **Fine-tune this scene.** Sliders and switches for every supported field: darkness, global illumination (on, bright, glow, colour), day/night colour blending, day and night tint (hue, intensity, luminosity, saturation, shadows), weather, and explored/unexplored fog colours. It is a draft until **Apply to scene**, which writes only what you moved. *Save as layer… / Save as mood…* turns it into a preset.
- **Transition picker** (Instant, 3 s, 10 s, 30 s or the preset's own) fades darkness using core's darkness animation. Presets can carry their own transition.
- **Favourites per scene:** star a mood in Moods & layers and it's listed first on that scene.
- **Export / import moods file** (`ashen-gate-moods.json`, format in `docs/scene-moods-schema.md`). Import shows a preview first: new, already the same, same id with different values (Keep mine / Replace mine / Keep both), or skipped. Scenes are never changed by import.
- **Clearer feedback:** badges for core *Suppress Weather* / *Adjust Darkness* regions and Darkness Lock; layers whose weather isn't in this world are marked; fields this Foundry lacks are listed instead of shown.
- New: world setting `sceneLayers`; scene flags `moodStack` and `moodFavourites`. **Migration:** a scene with the 0.22.0 `moodBase`/`mood` flags is read as a one-entry stack. Back to normal still restores it exactly, and the old flags are cleared on the next change. Safe to re-run. Saved mood presets are unchanged.
- API `api.scenes` adds `addLayer`, `removeEffect`, `applyDraft`, `toggleFavourite`, `exportPresets`, `previewImport`, `importPresets`. Every function refuses players.

## 0.34.0 — 2026-10-20

- **Browse: Renown deities.** With Renown 0.11.0 or later, each deity from Renown's `api.getDeities()` is a **Deity** row (Ashen Gate) with chips for tier (major / lesser), domain and discovery, plus status and visibility. Search finds it by name, id (`id:DEITY-`), tags, title, domain and portfolio; `type:deity` and `tier:lesser` work. Details list title, domain, portfolio, discovery and relations (with Resonance / Dissonance), and related deities by id. **Open in Renown** shows Renown's Pantheon at that deity. Without Renown (or an older one) there are no deity rows and nothing else changes. Discovery shows the source setting (placeholder / sharing); who has discovered a deity stays in Renown.
- **Browse: NPC Codex.** Each NPC Codex entry (`api.codex.list`) is listed, with chips for who knows it (party / *n* characters / hidden), how many fields are revealed and how many links. It merges with the NPC's world Actor (and any Journal with the same id) into one row: *Found in* World • NPC Codex. **Open in NPC Codex** jumps to Library → NPC Codex at that NPC; **Sheet** still opens the Actor. `type:npc-codex` finds them.
- Browse stays read-only and GM-only (a player is refused before anything is read). Help text and README updated. No saved-data changes.

## 0.33.0 — 2026-10-20

- **NPC Codex** (Library → NPC Codex on the rail). Lists every imported NPC record (`entity_type: "NPC"`) with portrait, role and how much players know. For each NPC you set who knows it (name and portrait) and, field by field, who knows its role, appearance, signature line, wants, knows, *what the party has learned* and its connections: **Hidden**, **Party** or specific **Characters**.
- Portrayal, session role, stat block, GM notes and your own Codex notes are GM-only and never sent to players. **Preview as** the party or one character shows exactly what that player gets. **Hide from players…** (with confirmation) hides an NPC and every field.
- **Connections:** ids from the record's `codex.links` and `refs`, plus ones you add (`LOC-`, `FAC-`, `QUEST-`, `NPC-` …). Names come from Locations, Renown and Quests when they are active; the Codex never changes their state.
- **Players:** GM Setup → *Players can open the NPC Codex* (off by default). Players open it from Configure Settings → *Open NPC Codex*. Their client asks the connected GM, who sends back only what is revealed to that player's characters.
- **Import:** NPC records import exactly as before. New optional record block `codex` (`links`, `default_reveal`); `default_reveal` only applies until you change that NPC. Re-import never touches reveals, learned text or notes. Schema and example: `docs/npc-codex-schema.md`.
- **Export:** Codex → *Export codex* (GM file: definitions plus reveals) and *Restore reveals from a codex export*. The world export leaves Codex state out.
- **API:** `api.codex` (`list`, `get`, `setReveal`, `setDetails`, `previewAs`, `exportAll`, `forPlayer`, `openPlayerView`, `mount`). GM functions refuse players.
- New: Actor flag `flags.ashen-gate-manager.codex` (written only from the Codex) and world setting `codexPlayerAccess`. No migration; nothing existing changes.

## 0.32.0 — 2026-10-20

- **Library layout.** Library is now a list beside a detail pane, with an icon rail (like the Character Hub) for **Records**, **Check library**, **Export and backup** and **Adopt and tag**, so these no longer stack down one long page.
- **Records:** one search box, system chips with counts, and *More filters* (status, package, show archived). Rows are grouped by system (Unclassified / Shared last) and show name, ID, status, version and edit count at one height. Click a row for its details on the right; nothing is clipped, numbers line up.
- The seven command buttons are one **Actions** menu that appears when records are ticked. Archive, Restore and Delete confirmations now name the action on their button; the final Delete dialog lists the records it will delete.
- Narrow windows: the detail pane moves under the list, and the rail goes across the top.
- Layout only: every Library action, setting and API works as before. No saved-data changes.

## 0.31.0 — 2026-10-20

- **Organize: 2014 and SRD 5.1 count as Core.** A non-Ashen-Gate Item now goes under **Core 5.5e** when it was imported by Plutonium, or its `system.source` says 2024 (as before) **or 2014 core**: rules `2014`, book PHB / DMG / MM (legacy codes, `PHB'14` too) or SRD 5.1. Items with no source, or a third-party or homebrew source, still go under **Homebrew**. Run Organize → Preview: 2014 / SRD 5.1 items an earlier run filed under Homebrew show as moves back to Core 5.5e.
- **Core Links is unchanged:** it still only links and adopts 2024 content; 2014 and SRD 5.1 items are never candidates. The two tests are now separate in code (`isCoreSource` for Organize, `isSource2024` for Core Links; `isSourceTagged` is gone).
- The `sourceTagged` match key keeps its name so saved custom rules still work; it now means *core source*. `docs/organize-rules.md` updated. No saved-data changes.

## 0.30.0 — 2026-10-20

- **Organize: Homebrew folder.** In the default rules, a non-Ashen-Gate Item goes under **Core 5.5e** only when it is *source-tagged*: imported by Plutonium (`flags.plutonium`) or marked 2024 in `system.source` (rules `2024`, or book PHB'24 / DMG'24 / MM'24 / SRD 5.2, `XPHB`-style names too). Every other non-Ashen-Gate Item goes under a new top-level **Homebrew** tree with the same sub-folders (`Homebrew/Spells/Level 3`, `Homebrew/Items/Rare Magic`, `Homebrew/Items/Weapons`, …). Ashen Gate records and Actor/Journal rules are unchanged.
- New rule match key `sourceTagged` (true/false) for custom rules. **Saved custom rules are untouched**; *Reset rules to defaults* picks up the new ones. Items an earlier run filed under Core 5.5e that are not source-tagged show in Preview as moves to Homebrew.
- The Organize card says which items go to Core 5.5e and which to Homebrew.
- **Core Links** uses the same source-tagged test for world Items and world compendiums, so a Plutonium item whose book Manager doesn't recognise is now a candidate too. 2014 content is still never a candidate.
- Rule format documented in `docs/organize-rules.md`. No saved-data changes.

## 0.29.0 — 2026-10-20

- **Renown deities** (Renown 0.11.0 or later). A Renown file with `schema_version` `ag-factions-source-export/0.4` (factions and deities in `definitions[]`) is recognised and handed to Renown unchanged, as 0.3 files are.
- **Import preview:** each row of a Renown file shows *Deity* or *Faction*, as Renown reports it. An older Renown that does not report it shows *Faction*, as before.
- **World export** has a new `deities` section with each deity's definition, read from Renown's `getDeities()`. With an older Renown it is listed as not available. The `factions` section is unchanged.
- No saved-data changes.

## 0.28.0 — 2026-10-20

- **Renown naming.** The Factions module is now shown as **Renown** (Ashen Gate | Renown), so Manager's text follows: import results (*Renown > GM Setup (Actors sidebar launcher)*), Browse source labels and "Open it in Renown", the specialist-file handoff, the campaign-standing notice, Pre-session check rows (*Renown*, *Renown definitions*), Player access and the Browse help. Module id `ashen-gate-factions`, its API, flags, the `ag-factions-` file schema and "faction" entries are unchanged. No saved-data changes.

## 0.27.0 — 2026-10-20

- **Route records import** (needs Locations 1.10.0 or later). A Manager package can carry `entity_type: "Route"` records (point-crawl routes between locations; schema in `docs/routes-schema.md`). In the same run they go to Locations **after** the locations they join, whatever their order in the file.
- **Preview** lists each route: *create*, *update* (with *Update existing locations and routes*), *skipped* (already exists, a draft, or Locations missing/too old) or *blocked* with the reason: an endpoint that is neither in Locations nor created by this import, the same location twice, or a bad `distance_km`. Locations checks every other field on Apply; its reason for any refusal (e.g. a bad `leg_km`) is shown per record in the **Import results** panel.
- **Re-import never touches play state:** a route's discovery state, who can see it, its map drawing and any journey stay as they are, like a location's marker state.
- A record that requires a location living only in Locations (a route's endpoint) no longer fails validation as an unresolved reference.
- **ZIP bundles:** a Manager file holding only Route records is imported after the other Manager files in the ZIP, so its locations exist first.
- **Browse** and **World export** list routes (export without play state). An older Locations shows them as not available.
- The *Update existing locations* switch is now *Update existing locations and routes*. `scripts/validate-content.mjs` runs Route records through Locations' own checks. No saved-data changes.

## 0.26.0 — 2026-10-20

- **Core Links** (new GM-only tab). **Scan** checks every Ashen Gate world Item whose source data has `core_ref` against 2024 (5.5e) core items. It looks in this order: world items imported by Plutonium or marked 2024, 2024 entries in world compendiums, the GM's core sources, then the dnd5e 2024 packs. Legacy 2014 content is never used. Items without `core_ref` are never touched.
- Matches are HIGH (same name, type, and the `core_ref` book/rarity when given), MEDIUM (same name, something else differs) or LOW (similar name). Only HIGH is ticked; MEDIUM and LOW need your tick. Each row shows the source (e.g. "Plutonium world item", "dnd5e 2024 pack: …"), other candidates and a field diff.
- **Apply** (with confirmation) always stores the link (`flags.ashen-gate-manager.coreLink`: uuid, source, name, type, matched on, confidence, date) and, by default, **adopts** the core item's image and data (description included). Name, Ashen Gate id, Manager source data, folder and ownership stay. Adopt falls back to **link only** (with the reason shown) when it would change the item type or lose the stack quantity the Ledger and Utilities use; any row can be set to Link only. **Download backup** and **Undo last core link** (last 5 runs). Re-running changes nothing; a link whose core item is gone shows as **Re-link**.
- **Re-import:** an adopted item's image and data are a known local edit. The preview says "Core-linked to …: keeps the adopted core image and data" and does not overwrite, conflict or block on them; other fields (e.g. name) still update. Library's "replace from source" refuses core-adopted items until the link is undone.
- **GM Setup** tab (new): **Core sources**: automatic detection on/off, plus extra compendiums and world Item folders to treat as core sources.
- World Items only: copies in player inventories or on Actors are never touched. GM only, enforced in the API (`api.coreLinks.preview / apply / undoLast / describeSources / saveSources`). New world settings `coreSources` and `coreLinkHistory`. No migration.

## 0.25.0 — 2026-10-20

- **Organize folders** (new GM-only **Organize** tab). Files world Items, Actors and Journals (or one unlocked world compendium) into a structured folder tree, e.g. `Core 5.5e/Items/Uncommon Magic`, `Core 5.5e/Spells/Level 3`, `Ashen Gate/Professions/Apprentice/Materials`. Re-run any time: anything already in place is left alone, so a second run changes nothing.
- **Preview** shows every move grouped by destination folder with counts, the folders that would be created, and what is skipped and why (protected, keep-here, player character, your own folder, no rule). **Apply** (with confirmation) re-plans, creates missing folders and changes **only the folder** of each document; nothing is renamed, edited or deleted and no folder is ever deleted (empty folders are listed). **Download backup** saves the current folders first; **Undo last organize** puts documents back (last 5 runs kept; anything you moved by hand since is left alone).
- Two modes: **Only unfiled and misfiled** (default: unfiled documents and ones already under `Ashen Gate…`/`Core 5.5e`) or **Refile everything** (also from your own folders). **Protect folder** (inherited by sub-folders) and per-document **Keep here** are always skipped. Player characters and player-owned actors stay where they are. Locked, module and system compendiums are inspect-only.
- **Rules** are an editable first-match list (Edit as JSON, Export, Import, Reset to defaults). Ashen Gate records match on Manager's source data (kind, tier, visibility, status, id prefix); other content on dnd5e fields (item type, rarity, armor/consumable type, spell level, creature type, CR).
- **Housekeeping report** (read-only): Ashen Gate ids found more than once across the world and compendiums, and likely temporary records ([TEST] names, example_only). Nothing is changed.
- GM only, enforced in the API (`api.organize.preview / apply / undoLast / saveSchema / setFolderProtected / setKeepFolder / housekeeping`). New world settings `organizeSchema` (empty = defaults) and `organizeHistory`; new flags `organizeProtected` (Folder) and `keepFolder` (document), written only when the GM sets them. No migration.

## 0.24.0 — 2026-10-20

- **Browse** (new GM-only tab). One searchable list across world Actors, Items, Journals and Journal pages, the Ashen Gate records partner modules expose through their public APIs (Locations, Quest Log, Factions, Skill Trees with their perk nodes, Headquarters facilities, Profession Ledger materials), and compendium entries. Compendiums are read from pack indexes only (no full documents) and load when you press **Load compendiums**, then stay cached until Refresh.
- **Ashen Gate / Non-Ashen Gate / All** selector at the top. Ashen Gate = Manager-imported documents (source flag) or partner-module records; everything else (core, system, other modules) is Non-Ashen Gate.
- Search is instant, ignores case and accents, and matches name, id, tags and description text; every word must match. Prefixes: `id:MAT-HERB`, `tag:`, `type:`, `status:`, `tier:`, `pack:`, `owner:`. Filters with counts that combine: kind, AG type, owner/module, category, profession, tier, rarity/quality, status, visibility, pack/folder, **Only imported by Manager**, **Unlinked** (record with no world document); **Clear** resets them. Sort by name, type or recently changed; group by kind, category, owner, pack/folder, AG type, profession or tier. 100 rows per page.
- Each row shows name, id, kind/type chips, status and visibility chips, tier/profession/quality when known, and where it was found (World, compendium name, or module). **Open** shows the world or compendium sheet, or the owning module at that record (Locations card, Quest Log quest, Skill Trees tree); a module with no open-at-record API opens its window with a hint. **Copy id**. Name opens a **details** panel with the key fields and related records by id (both directions). World and compendium rows drag like sidebar entries (`text/plain` drag data) onto sheets, the canvas or journals.
- The same record never appears twice: rows with the same canonical id or uuid merge (world document first) and list every place they were found.
- The index rebuilds after Actor/Item/Journal/page create/update/delete (debounced) and on **Refresh**. Strictly read-only: nothing here edits a record, setting or flag. GM only, also checked in the API (`api.browse.search / getIndex / detail / open / dragData / refresh / loadCompendiums / status`). No saved-data change, no migration. Saved searches are not in this version.

## 0.23.0 — 2026-10-20

- **ZIP bundles with several import files.** A ZIP may now hold Manager packages plus Quest, Skill Tree, Headquarters and Factions files (the same files Manager already recognises one at a time). Import shows a **ZIP contents** list: file, type, record count and status, with a checkbox per file (all ticked except files with errors). Other JSON is listed as skipped with the reason.
- **Import selected files** runs the ticked files one at a time through the normal preview and Apply, Manager packages first, then Quests, Skill Trees, Headquarters, Factions (Locations stay inside Manager packages and go to Locations after their documents, as before). Each file gets its own entry in the Import results panel; a file that fails to load or validate gets a "Needs attention" result and the rest continue. **Skip this file** and **Stop ZIP import** are available. Nothing writes until you confirm each Apply.
- Ids that appear in an earlier file of the same ZIP are reported and left out of the later file (never overwritten). Artwork with the same file name in two folders is reported and not uploaded. Over 50 import files in one ZIP is refused with a clear message before anything loads. Same safety limits as before (60 MB, 500 files, unsafe paths, 25 MB/100 MB expanded, 10 MB JSON); nothing in a ZIP is executed. GM only (`planBundleImport` refuses non-GMs).
- A ZIP with exactly one Manager package and no other import file behaves exactly as before. No saved-data change, no migration.

## 0.22.0 — 2026-10-20

- **Scene moods** (new GM-only **Scenes** tab). Shows the current scene (viewed, else active; or pick any scene) and its mood. One click applies **Day, Twilight, Windy (leaves), Storm** or **Night**; **Back to normal** puts the scene back exactly as it was. Optional 3-second darkness fade.
- A mood is a small preset listing only the scene fields it sets: darkness, global illumination, day/night tint (hue, intensity, luminosity, saturation, shadows) and core weather (or **No weather**). Edit, add and remove presets (saved per world); the shipped five are marked **Default**; **Reset moods to defaults** asks first.
- Core Foundry only, no other module needed. Each field and weather id is checked on the live scene first; if one is missing, nothing changes and the GM gets a message naming it.
- Before a scene's first mood, its original values are kept in a scene flag (`moodBase`, never overwritten) and the mood id in `mood`; Back to normal clears both. GM only, also checked in the API (`api.scenes.applyMood / restore / listMoods / savePreset / removePreset`). Existing scenes are untouched until a mood is applied. No migration.

## 0.21.2 — 2026-10-19

- **Appearance cards are the selector.** In My Appearance and Manager → Appearance, the dropdown is gone: click a skin card to choose it (the chosen card is highlighted). My Appearance has an **Inherit world default** card for what the dropdown's "Use GM default" did. Cards are a keyboard radio group (Tab in, arrow keys move and choose, Space/Enter activate) and wrap at narrow widths. Save buttons, status lines and what gets saved are unchanged; nothing applies until you Save. Pure UI change, no saved-data change.

## 0.21.1 — 2026-10-19

- **Parchment contrast.** Parchment's accent (links, accent badges), danger, ok and warn colours were 3.1–4.0:1 on the parchment surfaces and on their own badge tints, below WCAG AA. They are now darker bronze/brick/green/amber (accent #734e21, danger #94352e, ok #25603b, warn #734f0c), all at least 4.5:1; the light-parchment-with-ink-and-bronze look stays.
- Stone Tablet's danger text was 4.43:1 on the danger badge/button tint; lightened a few steps (#f9b3aa). Parchment's focus ring is slightly darker (#a5772b) to hold 3:1. Standard's danger is 4.48:1 on its tint and is left alone because it is the kit default shared by every module. No other skin changed.
- Contrast test now covers every skin against the kit's real pairs (links, status text, badges, danger button, focus ring). No saved-data change.

## 0.21.0 — 2026-10-19

- **Pre-session check** (Modules tab, GM only). **Run pre-session check** lists PASS / WARN / FAIL / N-A lines for: Ashen Gate module versions (inactive or too old for Manager's hand-offs warns), each module's GM data (Locations GM Data, Quest GM sources, Skill Trees definitions, Factions definitions, Headquarters vault), Player Access per module (a hidden player launcher warns), [TEST] records players can see, hidden names in player views, the Locations 1.8.0 migration and pending GM notice, and Foundry / dnd5e versions. A summary line ends the list. **Copy report** copies it as plain text; **Download report** saves a .txt.
- Leak scan uses the modules' own player views (Locations player previews, Quest Log's visible quests) and reports hits by record id, never by name. Factions, Skill Trees and Headquarters have no player view Manager can call, so they show "could not check". A gm-visibility Item that players can open is a FAIL.
- Strictly read-only: it never creates, changes or deletes a document, flag or setting. Missing modules show "not installed". GM only, checked inside the function too (`api.preSessionCheck()`).
- **Back up before play** (Library tab, next to Export). Saves all Ashen Gate data in one file, `AG_Backup_<date>.json`, using the same code as **Export everything**. It does not change the "changed since last export" baseline: a backup is not an export. GM only, checked inside the function too (`api.backup()`). Nothing in the world changes.

## 0.20.0 — 2026-10-19

- **Two new structural skins** in Appearance (GM world default) and My Appearance (per player): **Ashen Gate — Stone Tablet** (carved stone slabs, chiselled bevels, engraved uppercase headings, inset carved tabs, lichen-green primary actions, ember focus ring) and **Ashen Gate — Tome Pages** (vellum pages with paper grain, leather-bound title bar, gutter and corner shading, small-capital headings with ornamental rules, ribbon bookmark on the open tab, rubric-red primary actions). They reshape every Ashen Gate window and the sidebar launchers, not just colours.
- Each skin's stylesheet is loaded only while it is the effective skin and only matches when it is active; the five colour skins are unchanged. No web fonts (uses Foundry's own Modesto Condensed/Amiri with system serif fallbacks) and no images beyond inline noise. Text keeps WCAG AA contrast; focus rings stay visible; no animation.
- Saved appearance settings are untouched; an unknown skin still falls back to Standard. My Appearance now shows each skin's description.

## 0.19.0 — 2026-10-19

- **Update existing actors** (Import tab, opt-in, off by default). Re-importing a file can now update Actors Manager created earlier. Actors are matched only by their permanent id, never by name. The preview marks each Actor CREATE, UPDATE or SKIPPED and lists every field that would change.
- Only the package's own definition changes: name, image (if the file gives one), the token settings the file defines, and the package's embedded items (new ones added, changed descriptions and rules updated). Kept as they are: HP and other system values, XP and level, conditions/effects, items players added, quantities, uses and equipped state, biography/notes, ownership, folder, and every other module's flags. A field the GM edited and the package did not change is kept.
- Applying asks for a separate **Update existing Actors** confirmation listing each change, and a JSON backup of those Actors downloads before anything is written. **Download backup of N actor(s)** under the preview downloads it on its own. GM only, also checked where the write happens. Running the same import again changes nothing.
- Actors imported before 0.19.0 work: their package items are recognised on the first update (an item with duplicate copies is left alone and listed). Items removed from the package stay on the Actor.

## 0.18.1 — 2026-10-19

- World export no longer stores record names in the saved snapshot (a world setting players could read), so hidden record names cannot leak. It keeps only content hashes. "Removed since last export" now lists ids and sections, not names. An older snapshot that still has names loads fine and is rewritten without them on the next export.

## 0.18.0 — 2026-10-19

- **Export Ashen Gate data** (Library tab). One button group: **Export everything**, **Export changed since last export**, and **Copy summary**. Each Export saves ONE JSON file (`AG_World_Export_<date>.json`) of every Ashen Gate tagged world document plus the definitions Locations, Quest Log, Factions, Skill Trees and Headquarters expose; a module that is off or too old is listed as "not available". Definitions only: no actor progress, stash, party notes, quest status or other play state. GM only. "Changed" compares content hashes with a snapshot saved (new world setting, additive) after the last export; the first run exports everything. Format is documented in the README.

## 0.17.0 — 2026-10-19

- **Import results panel.** After every Apply, the Import tab keeps a plain result panel (newest first, until you press Clear results): per module and file what was created, updated, kept and what failed, with the reason, what to do about it, and where to find it afterwards (for example Quest Log > GM Setup). Applies that cannot start (module off, nothing selected, file not loaded) are listed there too, not only as a pop-up. The History tab entry is unchanged.
- Player Access now lists **Locations** as player-capable with its own toggle, like the others (only Manager and a separate Location Builder stay GM only). Locations is also listed when not installed.
- Skill Trees warnings and notes from the owning module now show in the result rows.

## 0.16.0 — 2026-10-19

- The **Macros** tab is gone for now (install, export and custom macro JSON). Macros already installed in a world stay as they are, and nothing stored changed.
- Importing Macro documents inside an import package works as before (for example the `[TEST] Link test data` macro). Imported Macros are still never executed.

## 0.15.0 — 2026-10-19

- The **Templates** tab is gone. The three sample downloads (template package, Import JSON starter, source manifest) are under **Import → Advanced / sample files**. Packages that use templates still compile as before.
- The **Audit** tab is gone. **Library → Check library** shows the same results inline.
- The two bundled legacy experimental macros (14-tree generator, tree access sync) are removed from the Macros tab. Macros already installed in a world are not touched. Custom macro JSON still works.

## 0.14.0 — 2026-10-19

- **One import for everything.** Manager now recognises Quest, Skill Tree, Headquarters facility and Factions files by their shape and hands them to that module (Quest Log 0.6.0+, Skill Trees 0.7.0+, Headquarters 0.7.0+, Factions 0.7.0+). The preview shows each record as new or kept, and you pick what to import. Records already in the world are kept; tick **Update existing** to replace Quests and Skill Trees (their status and purchases are protected). Headquarters and Factions only add new ones. If a module is off, its rows say so.
- A file Manager cannot use now says what it looks like (top-level keys, record types) and which module's import similar files belong to.
- Fix: a failed load no longer leaves the previous file shown as "loaded". The banner and file name clear on every new attempt, and you can pick the same file again.
- The row of module buttons under the header is gone; the **Modules** tab opens and manages modules.
- **Export** is no longer a tab. Adopting and exporting world Items now lives in **Library**, next to export of selected records.
- **Player Access** moved under **Appearance** as a compact list below the skin selector.
- Fix (appearance for players): a player's screen could keep the previous world default after the GM changed it, because the setting was re-read before Foundry had stored it. Manager now uses the value Foundry sends with the change. Players who picked their own look in My Appearance keep it; anyone who has not reloaded since a module update needs one refresh.

## 0.13.0 — 2026-10-18

- **One import for everything.** Location records in an `ag-foundry-import/0.2` package are now imported by Manager's normal run when Locations (1.2.0+) is active: Items and other documents first, then the Locations are passed to `api.importLocations` in the same Apply, so Material references resolve. You no longer import the same file a second time in Location Builder.
- Location rows appear in the normal preview (create, or skipped with a reason) and in the import message and History (imported count, skipped count with reasons). Existing location ids are kept as they are unless you tick the new **Update existing locations** option.
- If Locations is not active the rows are skipped and the preview says "N location records skipped: enable Locations".
- Draft locations follow **Include drafts** like every other record.

## 0.13.1 — 2026-10-19

- GM-only Items sidebar launcher moved to `scripts/items-launcher.js`: General Manager always first, Locations second, in one shared two-column group whichever module renders first. Still GM-only (checked on render and on click). No saved-data changes. Buttons wrap their labels instead of clipping, use the Ashen Gate theme tokens for hover/focus, and the grid reflows with no gap when a module is off or hidden by Player Access.

## 0.12.2 — 2026-10-18

- Header is one line: title and version on the left, Help and the "GM only" chip on the right. The empty emblem box (non-existent `fa-gate` icon) is replaced by a `fa-dungeon` icon.
- Module launchers moved to one compact row under the header with short labels and icons (Professions, Skill Trees, Quests, Factions, Headquarters, Locations, Utilities), in the same order as the Actors-sidebar launchers. Full name and state stay in the tooltip; inactive modules stay disabled. Wraps only at narrow widths. (#3)

## 0.12.3 — 2026-10-18

- New look from the shared Ashen Gate UI kit (`styles/ag-ui.css`): cleaner type, consistent padding, header, tabs, buttons and fields that match every other Ashen Gate module.
- Follows the appearance chosen in General Manager, live, with no reload. Without Manager it uses the built-in Standard look.
- Dropdowns no longer cut off the bottom of their text.
- Appearance now themes the whole page: Manager writes the effective skin (GM world default or your own override) to the document, so every Ashen Gate window and sidebar launcher follows it, not only Manager's own windows.
- Two new skins: **Verdigris** (dark teal with brass) and **Parchment** (light). Standard, Slate and Ember are refreshed.
- My Appearance has a new layout with a colour preview of each skin.
- New `api.appearance.openMyAppearance()`, so other modules (Utilities) can open the player-safe My Appearance window.
- The General Manager button in the Items sidebar is styled by the shared kit, so it matches the Location Builder button and the Actors-sidebar launchers.

## 0.12.1 — 2026-10-18

- Moved to the `ashen-gate-foundry` repository. No gameplay changes.
- Installs and updates through the manifest URL; releases are built automatically.

## v0.12.0 Beta — AG-WORK-0018 (2026-10-17)

- Fix Library local-edit scanning to compare serialized Foundry document data, avoiding render failures when live accessors expose non-cloneable document values.
- Reject invalid RollTable result types and malformed ranges/weights during whole-package preflight, before any documents are written. Update the prior synthetic fixture to V14's string result types.
- Route JSON/template/source exports through Foundry's file-save utility so actions save a file instead of navigating the browser to raw JSON; keep the browser fallback for unsupported runtimes.
- Add current-version header, compact direct Ashen Gate module buttons, and remove the redundant workflow subtitle.
- Normalize macro line endings when checking bundled macro re-imports; preserve edit conflict detection.
- Added reproducible valid/blocked RollTable fixtures and setup/reset notes. Node/mock only; live Foundry V14 acceptance remains separate.

## v0.11.2 Beta - 2026-10-16

- Reject `campaign_state` and unsupported scopes in the native definition reader; preserve unscoped Manager projections as valid.
- Add a regression covering a campaign-state Recipe incorrectly resolving as a reusable definition.
- 156 Node tests pass. No migration or campaign/Actor progression writes; live Foundry V14 remains untested.

## v0.11.1 Beta - 2026-10-16

- Pass the injected reveal policy into native definition visibility checks. Revealed records remain subject to current-user Foundry document permission; unrevealed, unreadable, and reveal-policy errors fail closed.
- Add a focused regression test; no data migration.
- 155 Node tests pass. Live Foundry V14 remains untested.

## v0.11.0 Beta — AG-WORK-0014; DEC-0077–0081 (2026-10-16)

- Built from the complete v0.10.0 Beta baseline; retained Items, Journals, Actors, RollTables, Macros, JSON/ZIP import, nested folders, icon fallbacks, Library, archive/restore, macro safety, Player Access, module launchers, and GM/player Appearance.
- Aligned Manager's read-only `ag-definition-resolver/0.1-prototype` consumer to Archie handoff b196dd7 (world unique active precedence over matching pack source, no world fallthrough, typed lookup, duplicate conflict, archived exclusion, permission-safe source read, GM reference validation, provider and explicit pack adapters).
- Preserved full reusable non-Foundry source definition in Manager projection source flags, including MAT/REC/PERK structured properties, provenance, version, and required/optional typed refs. Metadata-only reimport remains non-destructive to native Actor progress and campaign state.
- Explicit canonical NPC logical `entity_type: NPC` vs Foundry `document_type: Actor`; reject `entity_type: Actor` instead of silently rewriting IDs.
- Fixed CI-only test harness dependency: the v0.7.0 ZIP tests now import Manager’s bundled JSZip rather than a machine-specific global installation.
- Added synthetic end-to-end lifecycle/reader tests. Live Foundry V14 GM/player tests still outstanding.

## 0.10.0 Beta — 2026-10-16
- AG-WORK-0013/0014: preserve missing optional canonical source refs and expose authorized read-only native-definition reader using Archie resolver v0.1 baseline semantics.
- Add resolved/unresolved source-ref diagnostics; test five document kinds, archive, player access, explicit packs and event refresh.
- 142 Node local tests passed; Foundry V14 runtime test pending; no campaign migrations or gameplay changes.

## v0.8.0 — Player Access Controller Beta
- DEC-0072 / `ag-player-access/1` GM-only dashboard, per-owner API read/write, honest unsupported and missing statuses, Hide All with partial failure reports.
- Added status refresh and module-tile access labels; Manager advertises its own GM-only read-only capability.
- Preserved v0.7.0 import pipeline and existing specialist campaign/Actor state.
- See README-v0.8.0.md for GM/player runtime tests still outstanding.

## v0.7.0 — Actor & Document Import Beta
- Actor, RollTable, Macro create-only import support; ZIP package selection and opt-in bundled art upload.
- Expanded typed folders, UUID bindings, fallbacks, importer type counts and simplified Import UI.
- Stu 8-Actor JSON validated locally; live Foundry/dnd5e runtime remains unverified. See README-v0.7.0.md.

# Changelog

## 0.6.0 — Import Fidelity Beta (2026-10-15)
- New optional nested `foundry.folder_path` for Items/Journals; create/reuse typed folders on first import.
- Bundled category fallback icons with preservation of authored art, plus detected-404 fallback.
- Final world UUID binding pass for typed refs and provisional `[[AGREF:ID|Label]]` rich-text placeholders; missing and ambiguous targets reported.
- GM-only General Manager Items directory launcher; header and help improvements; compatibility with `ag-foundry-import/0.2` retained.
- Synthetic three-record clean-import fixture; local automated tests and release notes.

Earlier 0.5.1 changes are documented in `README-v0.5.1.md`.

## v0.9.1 — GM/player Appearance & Resolver Handoff Beta
- From exact v0.8.0 baseline: GM Appearance world default, separate player-safe per-user My Appearance screen, three scoped semantic token palettes.
- Optional `ag-appearance/0.1-beta` GM/player-safe setting API and specialist fallback/cleanup example. No gameplay or Player Access state copied or mutated.
- GM-only read-only helper to audit typed AG source IDs via Archie `ag-definition-resolver/0.1-prototype`, without mandating an SDK or choosing world-vs-compendium precedence.
- Existing JSON/ZIP document importing and Library untouched. Source-reviewed, local tests only. See README-v0.9.1.md.
