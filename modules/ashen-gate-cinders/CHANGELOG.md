## 0.20.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **Every Strain change shows a message.** Add, Remove, Set, a Push and a rest all show "Strain 4 → 6 for <name>." on the GM's screen (or that Strain stayed where it was), so a tap on a phone is never a guess.

- **Wording.** The Help window is titled "Cinders Help" (capital H), the same form in every module.

## 0.20.0 — 2026-12-06

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, a short **Getting started** comes first, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- **Settings live in one place.** Player Access, Cinders per character, Starting Cinder points, Sockets per Cinder and Show Strain chip on tokens are set in **GM Setup → General** only; they no longer appear a second time under Configure Settings → Module Settings. Saved values are kept.
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.

## 0.19.5 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.19.4 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.19.3 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.19.2 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.19.1 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.19.0 — 2026-11-06

**The one-time moves from Skill Trees 0.15/0.16 and the Repair buttons are gone.** The world is already on Ashen Gate | Cinders, so none of it is needed, and bad data is fixed in the data rather than by a button.

- Removed: the automatic take-over on the first GM login, Manage's "Take over from Skill Trees" and "Move existing Cinder progress…", their notices, the "Moved from older data" badge, and `api.cinder.migrate()` and `api.adoptLegacy()`.
- Removed: Manage → Check → "Repair…" and `api.cinder.repair()`. Check stays and only reports; it changes nothing and still lists missing or extra bearer items, stale socket/art copies and bearers that are gone.
- Kept: `api.cinder.rehook(actor)`, which Character Hub's level-backup Restore calls to re-link a character from the Cinder records.
- A character with Cinder tree progress that no Cinder holds is still refused a bind, now with "already has progress on this Cinder's tree that no Cinder holds."
- Nothing saved is deleted or rewritten. The old `legacyAdopted` setting is no longer registered (its stored value is just ignored), and Cinder records keep any `migratedFrom` field they already have.
- Tests are mocked Foundry. Check in Forge: GM → Cinders → Manage → Cinders: no "Take over" or "Move existing Cinder progress" notice and no "Moved from older data" badge, and your Cinders, bearers, points and powers are as before; Manage → Check shows the report (or "Every Cinder, bearer and power Item agrees.") with no Repair button; reload as GM and no "took over from Skill Trees" message appears. Bind, Transfer and Unbind still work.

## 0.18.5 — 2026-11-06

UI pass. Label only; no settings, saved data or API change.
- **New Cinder…** (Manage → Cinders) ends with an ellipsis, because it opens a dialog to pick the Cinder.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.18.4 — 2026-11-05

**Delete Cinder is disabled, with the reason, on a Cinder that still has a bearer.** Before, the button was live and then refused with a dialog.

- Manage → Cinders: a bound Cinder's Delete button is greyed and its tooltip says to unbind it first. Unbound Cinders delete exactly as before (the refusal stays in the data layer too).
- Removed unused code and CSS: `CINDER_SCHEMA`, `bearerView`, `startingStages`, `.agc-id`. No settings, saved data or windows change.
- Tests are mocked Foundry. Check in Forge: GM → Manage → Cinders: a bound Cinder's trash button is greyed with "Unbind it from <name> first"; after Unbind it works.

## 0.18.3 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.18.2 — 2026-11-03

Registers its own entry with the Ashen Gate | Dock.

- **Added:** when the Dock module is on, this module now registers Cinders with it through `ag-dock/1` (label, icon, group, order and who sees it are the same as the Dock's built-in table, so the docks look exactly as before). It registers when the Dock starts and, if the Dock is already running, at ready.
- **Unchanged:** with the Dock missing, off, or on another contract, nothing happens and nothing can throw; the module opens from its own launcher as always. No settings, saved data or windows change.

## 0.18.1 — 2026-11-03

Socket requests and results are addressed, not broadcast.

- **Changed:** a player's Push, Use or socket-change request now goes only to the connected GM clients, and the GM client's answer goes only to the player who asked. Other players' clients no longer receive either. With no GM connected you still get the same message and nothing is sent.
- **Checked:** an answer is accepted only when Foundry says a GM sent it, and a request is handled only when its claimed player is the one who sent it.
- **Audit:** `cinder-runtime.mjs` is the only file that emits: `cinder-push`, `cinder-use`, `cinder-socket` requests to active GM ids; `cinder-result` to the requester id.

## 0.18.0 — 2026-11-01

**New: Test players.** The Cinders launcher, window and player calls (including Push requests the GM client checks) treat a Test player as if Player Access were on. Which users count is set in General Manager > GM Setup > General > Test players; real players still follow this module's Player Access setting, GM-only actions stay GM-only, and document permissions are unchanged.

- Reads only the world setting `ashen-gate-manager.testPlayers` (never Manager code) through the shared `ag-test-players.mjs`; no Manager, an unregistered setting or a malformed value counts as no Test players. No saved data changes.
- Check in Forge: with Player Access off here, log in as the Test player in a second browser and confirm the launcher appears; a normal player must not see it.

## 0.17.0 — 2026-11-01

**New (GM only): `api.exportState()` so General Manager's world backup can save your Cinders and Strain.** Nothing changes in the window, and no saved data changes. Check in Forge: as the GM open the browser console and run `game.modules.get('ashen-gate-cinders').api.exportState()`; it returns `{schema_version: 'ag-cinders-state-export/0.1', config, cinders, stage_art, strain}`. As a player the same call is refused ("GM only").

- `cinders`: every Cinder (bound, unbound or lost) with its ids, bearer, points, unlocked nodes, powers and enhancements, art and stage in use, sockets and attached items.
- `stage_art`: the stage art you gave each kind of Cinder (Manage → Cinders → Stage art). `strain`: each character's Strain value, band and how many history entries it holds (the entries themselves are not copied). `config`: Cinders per character, starting points, sockets per Cinder and the Strain config.
- Rows are sorted by id so a re-run changes only what changed; there are no timestamps. It only reads, through the registry, the character reads and the Strain reads the module already uses.

## 0.16.3 — 2026-10-31

Fix: the Stages… window (Manage → Cinders → Stage art, and the per-character Stages…) could not be scrolled or clicked.

- **Stage art window works again.** Choose image…, Add stage, Remove, the arrows and the number fields now respond, the window body scrolls when it is taller than the screen, and Save Changes / Cancel stay pinned at the bottom. Two causes: each stage row shared a style name with the orb on the sheet, which made every row a tall square and pushed the buttons off-screen; and the editor's inner form was dropped when the window opened, so its buttons were never connected.
- **The image picker opens in front of the window.** The window is no longer a locked (modal) window, so the Assets Library picker is usable on top of it. Pressing Enter in a field no longer presses Save Changes.
- No change to saved stages or any other data. Check in Forge: Cinders → Manage → Cinders → Stage art… on a Cinder with no stages, shrink the browser window, scroll the window, press Choose image…, pick a file, Save Changes.

## 0.16.2 — 2026-10-26

Narrow-window fix (shared kit 2.4.0).

- **Tab rows that scroll sideways now show it.** When tabs are cut off at the edge of a narrow window, that edge fades out, and the selected tab is scrolled into view when the window opens (before, the last tabs, such as GM Setup, could be hidden with no sign that more existed). Arrow keys and Tab bring a hidden tab into view. Nothing animates.
- No change to saved data. Check in Forge: open Cinders and make the window narrow: the tab row fades at the cut-off edge.

## 0.16.1 — 2026-10-26

- **Safer Push confirm when Backfire is guaranteed.** The one-mode Push confirm now uses the danger confirm: **Use without Push** is the default button (Enter and first focus choose it), and Push is a red button you have to pick on purpose. Closing the window never Pushes.
- Module description rewritten in plain words (no internal contract names).

## 0.16.0 — 2026-10-26

The GM-only records journal is filed in **Ashen Gate / Cinders** instead of loose at the top of the Journal sidebar. On the first GM login after updating, Cinders moves its own loose journal there; one you filed elsewhere stays. Nothing is deleted and no ownership or permission changes.

## 0.15.0 — 2026-10-26

Manage → Cinders: each Cinder is one line, like the Character Hub's rows.

- **Why:** the Manage table became labelled stacked blocks at 40rem or less (a 640px window or narrower): four labelled lines and wrapping buttons, about 214px per Cinder, and still about 91px per Cinder at 980px because the three buttons wrapped. Now a Cinder is 37px at 640px and wider and 41px at 360px.
- **One line.** Always: the bearer (an ellipsis when long) and the buttons, pinned at the right as icons (each with an aria-label naming the Cinder, and a tooltip), with their words from 52rem. Points appear at 30rem and Powers at 40rem of window width. Below 30rem Points and Powers sit in a small line under the bearer, so nothing is hidden.
- Same buttons, same confirmations, same data; only the layout changed. The Sockets list, the Cinder sheet and GM Setup are unchanged: those lists hold at most 12 rows and were checked (43px a row at 480px and wider; 78px a row at 360px, where the buttons drop under the name but stay in reach).
- Tests use mocked Foundry and prove markup and CSS text; widths were checked in a real browser.

## 0.14.1 — 2026-10-26

Only the GM can detach an item from a Cinder socket.

- **Detach is GM-only, checked in the data layer.** `api.sockets.detach` refuses anyone but the GM with "Only the GM can detach an item from a Cinder." before any request is sent, and the GM client refuses a forged detach request from a player too. Attach and Swap are unchanged for the character's owner (Player Access on, Cinder not locked).
- **No working Detach for players.** Tapping a filled socket now goes straight to Swap for a player; the GM still gets Swap or Detach. `api.sockets.hosts()` / `slots()` report `canDetach`. Manage → Sockets (GM only) shows Detach only when `canDetach`.
- No saved-data change. Tests use mocked Foundry and prove the checks, not the live window.

## 0.14.0 — 2026-10-25

The GM can delete a Cinder, for example one made with New Cinder that was never bound. Additive; no migration, no saved-data change.

- **Delete Cinder…** on every row of Manage → Cinders (GM only). It first works out what would go and shows it with counts; **Delete <Cinder>** is never the default button (Cancel is).
- **What it removes, only what belongs to that one Cinder:** its record (points, unlocked powers, socket list, own art and stages) and any leftovers that name it: bearer links on characters, the signature-ability / passive copies it gave, and the "attached to a Cinder" mark on items (the items stay).
- **What it never touches:** the Cinder definition imported by General Manager, the stage art set for the kind of Cinder (other Cinders of that kind use it), Skill Trees, Strain, and any other item on a character. A General Manager re-import only brings back definitions, never a Cinder, so a deleted Cinder does not reappear.
- **A Cinder with a bearer is refused**, naming the character: Unbind… it first. (A Cinder whose bearer is no longer in this world can be deleted.)
- **Safe to run again:** characters are cleaned first and the record is removed last, so a failure leaves the Cinder in Manage and Delete can be run again.
- **API (GM only, checked in the data layer):** `api.cinder.planDeleteCinder(idOrName)` (writes nothing; returns the lines, counts and `blocked`) and `api.cinder.deleteCinder(idOrName, {confirm: true})`. A name works when only one Cinder has it. Hook kind `delete`.

## 0.13.0 — 2026-10-25

Stage art belongs to the Cinder itself, not only to a character's copy. Additive: a Cinder with no stage art looks exactly as before; no migration.

- **Stage art on the Cinder.** Manage → Cinders has a **Stage art** card with one row per Cinder (Ember, Frost, Gale, Echo, …) and **Stage art…** (the same editor as Stages…). It works with nobody bearing the Cinder and applies to every bearer. Saved in a world setting keyed by the permanent Cinder id, so a General Manager re-import never wipes it.
- **Order used for a Cinder:** the bearer's own **Stages…** first, then this stage art, then `cinder.artStages` on the imported record, then `cinder.art`. **Auto again**, **Hold this stage** and **Change art…** work as before; bearers with no stages of their own pick the new art up at once, and a hold past the new number of stages is cleared.
- **API (GM only, checked in the data layer):** `api.cinder.setDefinitionArtStages(idOrName, stages | null)` and `getDefinitionArtStages(idOrName)` (a permanent id such as the Cinder's, or its name; `null` goes back to the imported record's stages). `api.cinder.stages(instanceId)` also reports `world`, `record` and `source`. Everything else is unchanged.
- Saved data: one new world setting (default empty); unreadable entries are ignored. No registry, flag or id change.

## 0.12.2 — 2026-10-24

- Shared UI kit 2.3.0 (id helpers and the record picker, used by Quest Log first). No change to how this module looks or works.
- Saved data: no change; no migration.

## 0.12.1 — 2026-10-24

- Canonical ids (MUT-*, POWER-*, ITEM-* and similar) no longer appear in the UI. Manage no longer prints the definition id beside each Cinder's name. The New Cinder picker, Check rows, Bind warnings, socket refusals, and Push and Backfire messages use display names (a neutral label such as "Unnamed Cinder" when a record is missing). Raw tokens are gone too: a wrong-kind bearer item says "a signature ability, not passive" instead of `signature_active`, and an unknown modifier target reads "modifier". No saved data, ids, flags or API change.

## 0.12.0 — 2026-10-24

Art stages: a Cinder's orb can change as its bearer advances. Additive: Cinders without stages look and behave exactly as before; no migration.

- **Stages.** A definition can give `cinder.artStages` (2 to 5 `{art, at}`), and a Cinder can have its own set (**Stages…**). Stage 1 applies from the bind; a later stage applies once the bearer has that many Skill Tree nodes unlocked on the Cinder's tree (suggested 0, 3, 6, 10, 14). `cinder.art` stays the fallback and the image for Cinders without stages. The orb updates when the bearer unlocks (or loses) a node, in the Cinders tab and the Character Hub.
- **GM control.** Binding card: **Stages…** (editor with image picker, Unlocks needed, reorder, remove, preview, Save Changes / Cancel, unsaved-changes guard), **Hold this stage**, **Set stage…** and **Auto again**. Only the GM can change stages or the hold: the API (`api.cinder.setArtStages`, `setStageHold`, `stages`) refuses everyone else.
- **Players** see only the current stage on the orb. The bearer's copy carries just the current image, not the other stages or their numbers.
- **Change art…** still pins one image on the orb (it wins over stages); **Reset to default orb** gives the stages back.
- Import check: `cinder.artStages` errors name the stage (count, image path, whole-number Unlocks needed, stage 1 at 0, rising order). Manage → Check / Repair also cover the stage copy.
- Reads the unlock count from the Cinder's tree account; nothing new is needed from Skill Trees.

## 0.11.0 — 2026-10-22

UI cleanup (audit 2026-10, CN-01 to CN-12). No rules or saved data change: same setting keys, flags and ids, no migration.

- **Manage** has sub-tabs **Cinders | Sockets | Check** (kit sub-tabs, arrow keys, remembered per user). Check shows a count when it has rows. In Sockets each Cinder is a fold (name · bearer · n of m in use · lock badge); Attach… comes first, then Lock and Socket count…, right-aligned, with the "Attach needs…" hint on its own line. The long explanations moved to Help.
- **Repair…** asks first ("Repair Cinders?"), listing what it fixes; when it takes items off characters Cancel is the default.
- **GM Setup** has sub-tabs **General | Strain** under the one Save Changes footer. General now edits **Cinders per character**, **Starting Cinder points**, **Sockets per Cinder** and **Show Strain chip on tokens** (same settings; staged and checked until Save Changes, nothing saved while a field is marked). Strain starts with the **Strain config file** row (Import Strain config… / Export / Reset Strain to defaults…) and puts Bands (open), Backfire chance, Rules and Effect roll bonus in folds. A refused save opens the marked field's sub-tab and fold and focuses it.
- Leaving GM Setup or closing the window with unsaved changes asks "Discard unsaved changes?" (Keep editing is the default). Before, leaving the tab dropped them silently.
- **Cinders tab:** the signature ability and passive are the first rows of **Powers** (badged, with the same mode stats; "Push is offered when you use it from the character sheet."). The two per-device switches are in an **On this device** fold. Sockets on the orbit show a gem and their number; the filled ones are listed by name under the orb. **Items that fit** are buttons that open Attach with the item chosen (still draggable).
- The Strain card is one shared partial (the no-Cinder copy now has the "every use backfires" notice too) and reads **Backfire N%** instead of a bare N%; the duplicate line and the Strain part of the orb legend are gone. GM buttons read **Add Strain… / Remove Strain… / Set Strain…**; Bind / Transfer / Unbind / Detach / Repair end in "…".
- Unbind, Detach and Reset Strain use the kit's danger confirmation (Cancel is the default). Focus returns to the button you used after a re-render.
- Uses the shared kit 2.2 helpers (subTabs, bindTablist, folds, fileButton, confirmDanger, guardDirty, uiState).

## 0.10.1 — 2026-10-22

- Shared UI kit 2.2 (no visible change).

## 0.10.0 — 2026-10-22

- **Signature ability and passive.** A Cinder definition (`MUT-*`, `cinder.schema: "ag-cinder/0.2"`) may name `cinder.bearer_items: {active, passive}`: two Power records of the new kinds `signature_active` (summary, Push modes, and the Item's own dnd5e activities, uses and recovery) and `signature_passive` (summary, no Push modes, a transferring Active Effect). From the moment a Cinder is bound its bearer has a copy of each, tagged with the Cinder (`flags.ashen-gate-cinders.bearerItem`). They cost no points and are not tree nodes; tree powers, perks and socket items modify the ability's Push as usual, and a tree node can open a new Push mode on it (`requires.powers`). `ag-cinder/0.1` files stay valid.
- Bind gives them (never twice; a missing or wrong-kind record never stops the bind, the GM is told), transfer moves them, unbind removes them; a deleted bearer needs nothing. Skill Trees' perk copies are never touched.
- **Push on use:** using the signature ability's dnd5e use button offers a Push (dnd5e `postUseActivity`, after the use): one mode asks "Push [mode]?" with the Strain cost and Backfire %; several show a button each; **Use without Push** keeps the plain use. A Push runs the normal path (Strain, Backfire roll, chat card; a player's is rolled on the GM's client). Without a Push, the automatic Backfire at the normal-use point still applies; the use is never blocked. Offered once per use and only for signature abilities. **GM Setup → Offer a Push when a signature ability is used** (world, default on) and **Offer a Push when I use the signature ability on this device** in the Cinders tab (client).
- Players use the items but cannot change their mechanics or effects, delete or copy them (refused on the client making the change; the GM can).
- Cinders tab: **Signature ability** and **Passive** under the orb with their summaries. `api.cinder.list` adds `signature: {active, passive}`; `push` / `previewPush` take the signature ability.
- **Manage → Check** lists missing and extra bearer items (and records that are missing or of the wrong kind); **Repair** gives missing ones and removes duplicates and copies on non-bearers: re-runnable, and the way Cinders bound before 0.10.0 get theirs. `api.cinder.rehook` (Character Hub's level-backup Restore) does the same for one character. A definition that cannot be read at that moment leaves its copies alone.
- Content: `validateDefinition` and `scripts/validate-content.mjs` check `bearer_items` and the new kinds (a passive with Push modes is an error; a signature record of the wrong kind in the same file is an error, one outside the file a note). New fixtures in `test-fixtures/cinder/`; schema in `docs/cinder-strain-schema.md`.
- Saved data: new optional `cinder.bearer_items` in content; new Item flag `flags.ashen-gate-cinders.bearerItem`; new settings `pushOffer` (world) and `pushOfferLocal` (client), both default on. No migration beyond Repair.

## 0.9.0 — 2026-10-22

- **Strain editor** in GM Setup → Strain (GM only): edit band names and From / To ranges (add or remove bands; leave the last band's To empty for open-ended), the Backfire % for Strain 0–10, the guaranteed-Backfire point, the normal-use Backfire point, whether modifiers can prevent the guaranteed Backfire, the maximum Strain (empty = none), long and short rest recovery, and the Backfire effect-roll Strain bonus (on/off, starting Strain, every N).
- Edits stay a draft until **Save Changes** (bottom right); **Cancel** (bottom left) or leaving the tab drops them. Each field shows its problem next to it as you type (gaps or overlaps between bands, a Backfire % lower than the one before, numbers out of range); Save Changes checks the whole draft with the same check as Import and saves nothing while anything is marked.
- Saving writes through the same path as Import Strain Config (`api.strain.importConfig`, GM only, refused for players in the API), so the Strain chip statuses re-register and chips rename. Character Strain is never changed (a lower maximum does not lower anyone's Strain).
- Import / Export / Reset to Defaults stay; they work on the saved config (Import and Reset discard unsaved edits after their confirmation, Export never includes them).
- **Players no longer see Ashen Gate | Cinders in Configure Settings**: on a player's client every Cinders setting is marked not shown and the category is removed from the Settings window. The GM's settings are unchanged.
- **Default art per Cinder kind:** a `MUT-*` record's `cinder` block may carry an optional `art` image path (same rules as the GM's art; checked on import). A new Cinder starts with its definition's art unless the GM picks another; a Cinder with no art of its own (older ones, or after **Reset to default orb**) draws its definition's art, then the default orb. The definition art is copied to the bearer's Cinder pointer (`defaultArt`) so players see it; Check / Repair cover it. `api.cinder.list` returns `art` (resolved), `ownArt`, `defaultArt` and `artSource`; `api.cinder.create(definitionId, {art})` can override.
- **Glow behind art:** when a Cinder shows art, the Strain-toned orb stays behind it as a soft glow and the image gets a halo in the same tone (calm, warm, ember, hot); the whole transparent image shows, no cropping.
- **Rotating art:** a Cinder's image turns slowly (one turn in about 90 s) on its still glow; CSS only, no script loop, paused while the window is minimized and never under reduced motion. The default orb does not turn. GM Setup → Cinder art → **Rotate Cinder art** (world, default on, saved with Save Changes); anyone can turn it off on their own device with **Rotate the art on this device** under the orb in the Cinders tab (client setting). Neither is listed in Configure Settings.
- Saved data: same `strainConfig` setting and shape (`ag-strain-config/0.1`); new optional `cinder.art` in content and `defaultArt` on bearer pointers; new settings `rotateArt` (world) and `rotateArtLocal` (client), both default on. No migration.

## 0.8.1 — 2026-10-21

- Character Hub level-backup copies (Actors with the Hub's `levelBackup` flag) no longer appear in the Cinders character list or the Bind / Transfer choices.
- They are refused as a target in the API too: bind, transfer, rehook, Push, sockets, Strain changes, Cinder tree points and player requests relayed to the GM all say "That is a level backup copy, not a playable character." Manage → Check / Repair and Move existing Cinder progress skip them.
- Saved data: no change. No migration.

## 0.8.0 — 2026-10-21

- **Strain chip on tokens:** a character with Strain above 0 carries one status for its Strain band (`ag-strain-<band index>`, one per band of the Strain config, so the band thresholds and names come from GM Setup → Strain). Its name shows the level, e.g. "Strain 6/10 (Band 3)", in the token tooltip. Everyone who can see the token sees it, and Utilities' Conditions view and overlay list it like any other status. Strain 0 = no chip.
- Display only: the chip has no changes and is never read back; Strain stays the Actor value. The active GM's client keeps exactly one chip per Actor in step whenever Strain changes, and checks every Actor on load. Other effects are never touched; a copied Actor without Strain (a Character Hub level backup) loses the chip.
- Only that sync can add, change or remove a chip. The Token HUD doesn't offer these statuses, and any other attempt (a sheet, Utilities' Remove or Apply, a macro) is refused with a note to change Strain in Cinders or the Character Hub Strain bar.
- New GM setting **Show Strain chip on tokens** (Configure Settings, default on; turning it off removes every chip). No chips while Character Hub hides the Strain bar from players (GM Setup → Player Visibility), the GM included.
- Icons are Foundry core placeholders, listed in one table (`STRAIN_CHIP_ICONS` in `scripts/strain-chip.mjs`) ready to swap for art.
- **Saved data:** new world setting `strainChip`; chips are ordinary ActiveEffects on the Actor, rebuilt from Strain. Nothing is migrated. Before disabling Cinders, turn the setting off to clear the chips (without Cinders they would stay as Custom statuses the GM can remove).

## 0.7.0 — 2026-10-21

- **`api.cinder.rehook(actor)`** (GM only): re-links one character to the Cinders it bears after its Actor data was replaced in place (Character Hub 0.28.0 calls it when the GM restores a level backup). The Cinder records stay the truth and are never changed: the character's bearer links are rewritten from them (links to Cinders it no longer bears are dropped), its Cinder tree progress is set from each Cinder through Skill Trees (Cinder powers it doesn't bear are removed), and its items' socket markers are set from the sockets. Re-running it changes nothing more. Fires `ashenGateCinder.changed` with kind `rehook`. Without Skill Trees the links and markers are still fixed and the result says the tree progress was not checked.
- No saved-data or setting change.

## 0.6.0 — 2026-10-21

- **Cinder sheet** in the Cinders tab: the Cinder is an orb ringed by the bearer's Strain (10 segments, then exact "+N over 10" pips that players see too), with its sockets on an orbit around it. Beside it: bearer, "Unspent: n" with **Open skill tree**, Strain, powers with each Push mode's cost, Strain after and Backfire % (perk and socket modifiers included), and the perks and socket items that count. A character with more than one Cinder gets a Cinder picker.
- **Sockets on the orbit** in attach order (no reordering): a socket added by a perk, power or item shows "+1"; an item over capacity is dimmed under the orb as inactive. Tap a socket to attach, swap or detach, or drag an item onto it. Same rules as before through `api.sockets` (owner while Player Access is on and not GM-locked; GM always, plus dropping a world Item).
- **Cinder art:** a shared default orb whose colour follows Strain, or the Cinder's own image. GM only: double-click the orb (or **Change art…**) to pick a file (Assets Library, `ashen-gate/cinders/`), **Reset to default orb** to go back.
- GM-only **Binding** card: current bearer and since when.
- Push asks with Cancel on the left and Push on the right; the Push button is red when the Backfire is guaranteed.
- API: `api.cinder.setArt(instanceId, path | null)` (GM only, rejected for players; hook `ashenGateCinder.changed` kind `art`). `api.cinder.list()` adds `art`, `unspent`, `treeId`, and `bearerSince` for the GM.
- **Saved data:** a new optional `art` on each Cinder record, copied to the bearer's Cinder pointer. Records saved before read as no art (the default orb); nothing is migrated. Manage → Check / Repair also cover the art copy.
- Docs: `docs/cinder-strain-schema.md` → Cinder art, `docs/perks-and-modifiers-for-gpt.md`.

## 0.5.1 — 2026-10-21

- Shared UI kit 2.1.0 and dialog helper: choice dialogs follow the Ashen Gate look (Cancel on the left, the choices on the right); red buttons, badges and grey text on selected or striped rows are easier to read in every skin (at least 4.5:1); a hidden empty state stays hidden; disabled list rows keep readable text.
- No behaviour or saved-data changes.

## 0.5.0 — 2026-10-21

- UI standard look: "Ashen Gate | Cinders" header with version and Help on the right, tabs that scroll sideways on narrow windows (Manage and GM Setup marked GM), kit cards, tables, badges and empty states. The window opens 1.2× larger in Comfortable size.
- Strain is the same row as Character Hub's: slim bar with the number beside it, band, Backfire chance, yellow then red as it rises, and a red "+N over" badge.
- Manage: **New Cinder** is a plain + button at the top right; when it can't be used, the reason is shown as text. The Cinders table stacks into labelled rows on narrow windows.
- **GM Setup → Player Access** is now a checkbox saved with **Save Changes** (Cancel bottom-left). Same setting; nothing changes until you save.
- No saved-data changes.

## 0.4.1 — 2026-10-21

- Confirmations name the action (no more Yes/No), Help opens with a Close button, dialogs follow the Ashen Gate look; test wording removed from player views.
- Unbind, Detach and Reset to defaults use a red action button; Push asks "Push [power]?". The Bind, Transfer, Create, Attach, Swap, Sockets and Strain forms use the shared form dialog (same fields).

## 0.4.0 — 2026-10-21

- Shared UI kit 2.0.0: rounded compact look for shared parts, Comfortable size option (General Manager → My Appearance), shared dialog helper.

## 0.3.1 — 2026-10-21

- **Cinder point cap is now 16** (was 13), matching Skill Trees 0.17.1. Starting Cinder points stay inside the 16-point wallet; the setting now goes up to 16. Default (1 at first bind) unchanged. Saved Cinders are not rewritten.

## 0.3.0 — 2026-10-21

- **Cinder sockets.** Each Cinder has sockets that hold items: by default 3, set by the new GM setting **Sockets per Cinder**, or a number the GM sets on one Cinder (Manage → Sockets → Socket count). An item fits when it is an `ITEM-*` imported by General Manager whose record has `cinder` modifiers. No new content block is needed. Its modifiers count for that Cinder while it is in an active socket: in the Push preview, the Push itself, Backfire severity and rest recovery.
- **New modifier target `sockets.count`:** a perk, a power or a socket item can add (or remove) sockets. A socket item's own `sockets.count` counts only while that item is active without it.
- **Fewer sockets than items:** nothing is deleted or detached. Items are active in socket order up to the number of sockets; the rest show as "inactive: over capacity" until one is removed.
- **Attach, Detach, Swap** in the Cinders tab, for the bearer's owner while Player Access is on, and for the GM. **Manage → Sockets** for the GM: the same actions, Lock / Unlock for players, Socket count, and a **drop target**. Drag an Item from the Items sidebar onto a socket and it is copied to the bearer and attached, or swapped in if the socket is full. If it doesn't fit, nothing is copied.
- **Enforced on the GM client:** every change is checked there. The checks are bearer ownership, Player Access, the GM lock, that the item is on the bearer and fits, and free capacity. A repeated operation id does nothing. One registry write, then the bearer's copy (`flags.ashen-gate-cinders.cinders[].sockets`) and the item's marker (`flags.ashen-gate-cinders.attachedTo`).
- **Transfer or unbind:** attached items stay with the old bearer, detached and unmarked. An item that leaves the bearer's inventory leaves its socket empty.
- **Manage → Check** reports socket copies and markers that disagree with the Cinder, and items that left the bearer. **Repair** fixes them and never deletes an item.
- `api.sockets` (contract `ag-sockets/1`): `hosts`, `slots`, `socketable`, `canAttach`, `attach`, `detach`, `swap`; GM: `setLocked`, `setCount`, `attachDropped`. Hook `ashenGateSockets.changed`.
- **Migration:** none needed. Cinders saved before 0.3.0 read as having no attached items, the default count and no lock, and the new fields are written on their next change. Nothing is rewritten on load.
- Docs: `docs/cinder-strain-schema.md` → Sockets, `docs/modifiers-schema.md`, `docs/perks-and-modifiers-for-gpt.md`.

## 0.2.0 — 2026-10-21

- **Perks can change Cinders.** A `PERK-*` Item on the character whose record has a `modifiers` block (`ag-modifiers/0.1`, scope `cinder`, General Manager 0.41.0+) now counts in the Push preview, the Push itself (cost and Backfire chance), the Backfire effect roll and rest recovery, for every Cinder the character bears. Its labels show in the preview and on the chat card like a power's. A perk shares `stack` groups with the powers (largest counts); two copies of one perk count once; for rest recovery a perk counts once per character. Removing the perk Item removes its effect.
- **The shared modifier shape (`ag-modifier/1`).** `power.modifiers` and perk modifiers take `applies.powers` / `applies.modes` (the old top-level `powers` / `modes` still work), `requires.powers` (counts only while those powers are unlocked on the Cinder), and `scope: "cinder"` / `op: "add"`, both optional.
- **`api.modifiers`** (contract `ag-modifier/1`, scope `cinder`): `validate` is the check General Manager calls when importing a `modifiers` block (a wrong target, a value outside −100…100 or 0, a bad `applies` / `requires` blocks the import). `forActor(actor)` lists a character's perk modifiers (GM or owner, while Player Access allows). `scripts/validate-content.mjs` uses the same check.
- An `ITEM-*` with cinder modifiers does nothing yet: items will count only while attached to a Cinder socket (next Cinders release). Import shows a note saying so.
- `docs/cinder-strain-schema.md` and `docs/modifiers-schema.md` updated; `test-fixtures/modifiers/invalid/unknown-target.json` added.
- No saved data changes; no migration. Nothing is written to perks or Actors.

## 0.1.0 — 2026-10-21

First release. Strain, Cinder instances, Push and Backfire move here from Ashen Gate | Skill Trees 0.15.0–0.16.0, unchanged in behaviour.
- **Needs Skill Trees 0.17.0 or later** for Cinder trees, powers and points; update both together. Next to Skill Trees 0.15.0/0.16.0, which still run their own Strain and Cinders, this module stays off and says "Update Ashen Gate | Skill Trees to 0.17.0 or later". Without Skill Trees, Strain still works and the Cinder parts say what is missing.
- **Strain:** one value per character, under the same flag as before (`flags.ashen-gate-strain`, so no data changes). `api.strain` (contract `ag-strain/1`) is the single door for every system that changes it. Bands and Backfire % come from the Strain config. A long rest removes 1. GM Setup → Strain has Import / Export / Reset.
- **Cinders:** each Cinder keeps its own points and unlocked powers and moves with them. The **Manage** tab (GM) has New Cinder, Bind, Transfer, Unbind, Check and Repair, and Move existing Cinder progress. One bearer per Cinder, up to the per-character limit (default 1), never two of a kind. The starting point(s) come once per Cinder at first binding. Transfer leaves Strain and conditions with the previous bearer.
- **Push and Backfire:** from the **Cinders** tab. Strain is always gained, and the chance is taken from the Strain after the gain. On a Backfire there are two rolls (category, then effect, with higher Strain pushing toward the severe end). One chat card, plus an optional temporary status. Normal use at Strain 10 or more backfires automatically, without adding Strain. A Backfire never kills or removes a character.
- **Strain bar** on the Cinders tab: it fills to 10 and then shows how far past 10, with the band name and current Backfire %. The GM gets Add / Remove / Set with a reason.
- **Skill Trees link:** through its public `api.accounts` (`ag-tree-accounts/1`) and hooks only. A bearer's progress goes onto their Cinder tree, and only a Cinder's bearer can gain points or unlocks on that tree.
- **Takes over from Skill Trees 0.15/0.16 once:** any Strain config, Cinder limits, Cinder records and bearer links they saved. This happens automatically on the first GM login and can be re-run from Manage. Nothing in Skill Trees is changed.
- Actors-sidebar launcher; GM-controlled **Player Access**.
