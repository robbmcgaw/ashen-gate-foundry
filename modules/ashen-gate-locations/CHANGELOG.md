## 0.63.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

## 0.63.0 — 2026-12-12

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, a short **Getting started** comes first, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.
- **People: Revert to pack text works again.** Reverting an edited field, or typing a field back to the pack text and saving, now really removes your edit. Before, Foundry kept the old edit, so the field still showed your text and the *Edited in your world* badge. Edits you reverted before this version may still be stored: revert them once more and they are gone. Nothing else in your saved data changes.
- **Things folders fold for players.** A player's Things tab was never wired up, so its folders, search box, tabs and filters did nothing (People search and its deity links were affected the same way). They all work now.
- **Things and People look and work the same.** People groups are now folders like Things folders: a chevron, the folder name and a count, opened and closed in place, remembered for you, opened by a search, and Up/Down/Left/Right move through them. People with no group sit at the top, as loose Things do. List rows on both tabs show a picture, the name, then badges: a Thing's state (Hidden, Unidentified, Revealed) is now a labelled badge, in the same colours as a person's *Whole party* / *Hidden*. Both lists are the same width, and players' cards use the same grid and picture size.
- **Codex spacing.** The Things toolbar and filter row no longer touch the window edge, players' People cards have the same margins as Things cards, the People toolbar shows a count like Things, and the Places tree (Tree view) no longer picks up extra gaps from the Things list. Long folder names wrap at spaces; folder buttons move under the name when the list is narrow.

## 0.61.1 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.61.0 — 2026-11-12

- **Travel: show the scene when the party arrives.** After **Take Action** moves the party to a place with linked scenes, Today shows *The party reached <place>* with **Show scene to everyone…** (choose a scene if there are several, then confirm *Show <scene> to everyone?*) and **View scene** (only you). Nothing happens until you click. Showing a scene also marks that place Active, as activating any linked scene does.
- **Travel: check for an encounter.** The Action preview has **Check for an encounter**: it opens the encounter table for the place (its own, or the nearest Region's). Tick *Roll it* to roll it in chat for GMs only. Tick *Record an encounter on the journal card* to add *Encounter*; players read only the words you type under it.
- **Travel: Reveal here….** The Action preview lists the hidden and unidentified places inside the place, or linked to it. Pick *Unidentified* or *Revealed* for each. **Take Action** reveals and publishes them as the Codex's Reveal does, and the Pathfinder's picker updates.
- **Travel: Scout can look for something.** Scout has an optional **Looking for**: a place on the Travel list (players see the name they already know) or a goal from a party quest when Quest Log is on. The Pathfinder can choose it on their Scout card, and you can change it in the preview. The journal says *Scouted for <name>*.
- **Travel: Roll today's weather.** Before **Start the day**, the draft can roll the Region's weather table. The result shows in the draft only, never in chat, and the levers stay as you set them.
- **Travel > Settings: Roll tables for Travel.** Pick each place's encounter table and each Region's weather table from the tables already linked to it. Changes apply at once.
- **Travel: a chat card per action.** With *Announce actions in chat* on, each action posts a short card: the action, the place as players see it, the cost, the actions left and what you wrote. Before, it posted one line.
- **Travel: "Nothing was changed" is always true.** If a player's request reaches you after their 15 seconds are up, it is ignored instead of being added late. A request that arrives twice counts once. Take Action on an old copy of a request (the player asked again) is refused.

## 0.60.0 — 2026-11-10

- **View scene.** The button and menu item that opens a place's scene for you alone is now called **View scene** (**View scene…** when there are several to choose from). This covers the location card, the button under a place's name, the right-click menus, the chooser (*View which scene?*), Player Preview and Linked Scenes. Its tooltip says the party doesn't move, and the per-scene tick box reads *Players can view this scene*. The Travel tab keeps the name Travel.
- **Activating a place's scene marks the party there.** When you activate a Scene that is linked to a place, that place becomes Active (*Your party is here*) and the place that had it is cleared. Viewing a scene never does this. A scene linked to several places changes nothing, and you get a note naming them. To turn it off, untick *GM Setup → Active place*. Travel's *Party is in* is not affected.
- **Travel: draft the day, then start it.** After **New day…**, the condition levers are your private draft (*Draft: players can't see this yet*). **Suggest from <place>** fills them in from that place's saved conditions. **Start the day** shows the levels to players and lets them ask for actions. Worlds already in play carry on as if the day had started.
- **Travel: New day clears waiting requests**, and its confirmation now says so.
- **Travel: players see the true cost.** The action card works out the cost from what players can already see, for example *Uses 2 actions (Difficult Terrain 2)*, and adds *Your GM has the final say.* **Take Action** is greyed out when too few actions are left.
- **Travel: character names everywhere.** Requests, proposals and the journal's *Asked by* now use the character's name (the player's name if there is no character). Older journal cards keep what they said.
- **Travel: calmer waiting.** *Waiting for the GM* appears once, as a quiet line with a clock icon, not in red. The Pathfinder's destination picker keeps showing their proposal after the window redraws or the game reloads.
- **Travel: clearer Action preview.** The heading now reads *Travel from <area> to <destination>*, *Scout from <area>* or *Explore <area>*, and the destination is shown once instead of twice. Today lists *Party is in*, *Destination today*, then *Pathfinder*. If **Take Action** is refused because the player changed or withdrew their request, the preview switches to their current request or closes. Bonuses now read "+1 step" and "+2 steps".

## 0.59.3 — 2026-11-10

- **Player Access off now stops Travel for players too.** A player could still read Travel, ask for an action or propose a destination from the console while the Codex was hidden from them; this is now refused on their client and the GM's.
- **A place revealed to selected players only is not named to everyone in Travel.** As destination, area, journal card or proposal, the other players see it as they see it on the map: its unidentified label, or Unknown area.
- **Take Action never spends the wrong action.** If the player changed their request after you opened it, Take Action now says so and spends nothing; open the request again.
- **Use every revealed place now sticks.** The Travel list no longer comes back after your next Travel change.
- **The location card's buttons have space between them** (Travel and Open in Codex…).

## 0.59.2 — 2026-11-09

- **The location card shows the scene's art to players who can travel there.** A place with no image of its own uses its first linked scene's art as the banner. Players saw it only with Observer permission on that scene; now any scene in the navigation bar counts too, the same rule as Travel. When that first scene is one the player can't see, the card uses a scene they can travel to instead. The Image toggle still decides whether a scene banner is used at all.

## 0.59.1 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.59.0 — 2026-11-09

- **Travel from the map.** The location card that opens from a pin now has a **Travel** button (or **Travel to scene…** when there are several) whenever you can go to that place's scene: for a player, a Revealed place with a scene set for travel, the same rule as Travel in the Codex. Only you move; the card closes when the scene changes.

## 0.58.11 — 2026-11-09

**Codex > Things cards read better.** A table's label column never breaks inside a word any more ("Attuneme / nt", "Sponso / r"): it is never narrower than its longest word and wraps only between words (so "Absent from Fosstryn" can still take two lines). The picture now floats at the top left of the card: the heading and the first lines sit beside it, and the tables and text below use the card's full width instead of a narrow column beside the picture. Presentation only; no data or settings change. Tests are mocked; check it in Forge: Codex > Things, any item with a table.

## 0.58.10 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.58.9 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.58.8 — 2026-11-06

UI pass: the location editor had two Delete buttons. The one in the header row is gone; **Delete location…** beside Publish stays, and it still shows a preview of what is removed, downloads a backup, then asks for a labelled confirmation (Cancel is the default). The same Delete… is still in a list row's right-click menu and in Select mode. No settings or saved data change.

## 0.58.7 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.58.6 — 2026-11-06

UI pass: small text and touch-target fixes. No settings or saved data change.

- Region and group headers in the Places list are at least 24 px tall, so they are easier to hit.
- The scene name hint under a scene in the Visibility sub-tab and inline code (the location's internal id in Details) are no smaller than 13 px.

## 0.58.5 — 2026-11-06

Fix: **Add detail** at the bottom of a location editor no longer scrolls the view up to the new row. The new row's title field takes focus without scrolling, and the editor stays where it was. No settings or saved data change.

## 0.58.4 — 2026-11-05

Faster: the **People** list, the GM **Places** list and the **Things** search. Results, order and wording are unchanged; no settings or saved data change.

- Faster People: the GM list read the Locations, quests, deities and factions again for every link on every person. It now reads each once per list. About 0.8 s down to about 0.03 s for 120 people with six links each in a world of 120 places (Node, synthetic data).
- Faster Places list: the "saved changes not published yet" check ran up to nine times per place on every redraw (row dot, Publish all count, Status filter and its counts). It now runs once per place per redraw. About 40 ms down to 13 ms for 120 places, and 65 ms down to 9 ms with the Unpublished filter on.
- Faster Things search: the plain text of each Thing's lore and item description is kept by its text, so typing in the search box no longer re-reads every Thing's HTML on each pass. About 28 ms down to 2 ms per pass for 300 Things with long lore, from the second search on.

## 0.58.3 — 2026-11-05

Fix: **Shops here** and the player **Shops** card now redraw when a shop is presented or stopped. 0.58.1 listed the Merchants hook in its notes but only the older Utilities hook was registered, and Utilities no longer fires it (0.49.0). Codex now listens to `ashen-gate-merchants.shopsChanged` as well as the older hook. No settings or saved data change.

## 0.58.2 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.58.1 — 2026-11-05

Fix: **Shops here** follows the shops to their new module. Shops moved from Ashen Gate | Utilities to **Ashen Gate | Merchants**.

- Codex asks Merchants for the shops at a place, and Utilities' older `api.shops` (up to 0.48.1) second, so it works with either. With neither active the card says to activate Merchants.
- Redraws on `ashen-gate-merchants.shopsChanged` as well as the older `ashen-gate-utilities.shopsChanged`.
- Text only otherwise: the card, its Help and its warnings name Merchants. No settings or saved data change.

## 0.58.0 — 2026-11-04

Added: the **gallery** on the location card and in the editor, and a banner guard. The module id, flags and `ag-codex-*` contracts are unchanged. Existing galleries (plain path lists from 0.57.0) read as before: every image visible, no caption.

- **Card gallery.** A revealed place's card shows small thumbnails under the description. Clicking one (or pressing Enter) opens a viewer over the card: Left / Right (and Up / Down, PageUp / PageDown) step through the images and wrap, Home / End jump to the first / last, Esc closes the viewer only (a second Esc closes the card), Tab stays inside it, and clicking the dark backdrop closes it. Each image shows its caption and "Image 2 of 5". Focus returns to the thumbnail. A broken image says so. Nothing shows when there is no gallery.
- **Who sees which image.** Each gallery entry is now `{path, caption, visible}`. **Publish copies only the images whose eye is open**, so a GM-only image is not in the published copy or the player view at all; the player view carries `{path, caption}` pairs, only while the Gallery eye is on. The card copies a fixed list of fields and drops anything marked hidden, so a GM-only image cannot reach a player's card even from a stray record. The GM's card shows the same as players by default; the **GM view** switch adds every image, each one players do not get marked GM, with a note when the whole gallery's eye is off or there are no images. A change to a GM-only image alone needs no Publish.
- **Editor.** Content tab, a **Gallery** block under the Image field: a header eye (the gallery's player toggle) and a count, then one row per image with a thumbnail, caption, path, up / down buttons, its own eye, and Remove (asks "Remove this image?" with a **Remove image** button; Cancel is the default; the file is not deleted). **Add images…** opens the file picker. Up to 24 images, no duplicates; an unusable, duplicate or surplus pick says so. Alt+Up / Alt+Down in a caption box also moves that image, and focus stays put. Everything is a draft edit: "Unsaved changes" and Save Changes in the footer as always, and the window keeps its scroll position and focus.
- **Banner.** A player's card no longer uses the art of a related scene their own client cannot observe: it shows the plain header instead (the GM always can). This replaces the 0.57.0 review point that the scene art showed whether or not the player had permission on the scene. A player who can observe the scene still sees it.
- **Content check.** `validate-content` accepts gallery entries as a path string or `{path, caption, visible}` and reports a caption that is not one line of up to 200 characters or a `visible` that is not true/false.
- Tests are mocked Foundry and a fake document; they prove the data, the keys and the editor's draft handling, not the live Forge UI.

## 0.57.0 — 2026-11-04

Added: the **location card**, and the data it needs. Double-clicking a Codex pin now opens a small card beside the pin instead of the Codex window (a per-user setting sends it to the Codex as before). The module id, flags, `ag-codex-*` contracts and every saved record are unchanged; a location without the new fields behaves as before.

- **Location card.** A non-modal dialog placed right of the pin (then left, below, above), kept inside the free part of the screen (clear of the Dock, scene controls, hotbar, players list and sidebar), following the pin as the board pans or zooms and closing if the pin leaves the screen. It closes with Esc, its close button, a click elsewhere or a second double-click on the same pin. Its banner, name, details and description are only what is revealed to the viewer; an unidentified place shows its label and teaser only; a hidden place has no card. The GM sees what players see plus a **GM view** switch that adds the GM-only parts, each marked GM. **Open in Codex…** appears only when the viewer may open the Codex.
- **Banner.** The location's own Image when set (and its player toggle is on); otherwise the art of the first related scene (the `sceneUuids` list), which the card reads on the viewer's own client; otherwise a plain header. **One review point:** to let a player's client find that scene, **Publish now copies the first related scene's uuid (`bannerSceneUuid`) into the player view**, only for a revealed place with no image and the Image toggle on. The scene's art is shown whether or not the player has permission on the scene. Switch the Image eye off to hide the banner; a scene the client cannot resolve gives the plain header. Existing places pick this up at their next Publish (they show as having unpublished changes until then).
- **Setting.** *Double-clicking a pin opens: the location card / the Codex*, per user (this browser), in Configure Settings > Ashen Gate | Codex > Open options…. Default: the location card.
- **Gallery (data only).** A location may carry an optional `gallery` list of safe image paths with its own player toggle (`show.gallery`), copied at Publish and in the player view when shown. Nothing in the UI uses it yet; a record without one reads as `[]`. The content validator reports gallery entries Locations would drop.
- **Fonts.** The card title and drop cap use EB Garamond (a Latin subset, weight 500, with its OFL text in `styles/fonts/`), local to this module; body text is the kit font.
- Tests are mocked Foundry; they prove the card's data, placement maths and close rules, not the live canvas.

## 0.55.3 — 2026-11-03

Registers its own entry with the Ashen Gate | Dock.

- **Added:** when the Dock module is on, this module now registers the Codex with it through `ag-dock/1` (label, icon, group, order and who sees it are the same as the Dock's built-in table, so the docks look exactly as before). It registers when the Dock starts and, if the Dock is already running, at ready.
- **Unchanged:** with the Dock missing, off, or on another contract, nothing happens and nothing can throw; the module opens from its own launcher as always. No settings, saved data or windows change.

## 0.55.2 — 2026-11-03

Changed: socket traffic is addressed, no longer broadcast to every client. No data, settings, API or window changes.

- **Requests go to the connected GM clients only, receipts to the requester only.** Travel requests (`travel-declare`, `travel-propose`) and their `travel-receipt`, Party Notes (`notes-request` carries the note text; `notes-receipt` carries the notes) and Share with... (`share-request`, `share-receipt`) used to reach every connected client, so another player's browser received them. Each is now sent with Foundry's `recipients` option. With no GM connected the existing behaviour stays (a clear message, nothing sent).
- **Receivers check the sender.** A receipt is accepted only when Foundry names a GM as its sender; a request is accepted only when its sender is the user it names (a missing sender is refused).
- Already addressed and unchanged: Show to Players (`show-location`) and Show Thing/Person (`show-thing`, `show-person`) go to the intended players only.
- Tests are mocked Foundry sockets and users; they prove the addressing and the sender checks in code, not what The Forge's socket delivers.

## 0.55.1 — 2026-11-03

Fixed: a false "Save changes first?" on **Show to Players**, and two Foundry 14 deprecation warnings. No data, settings or API changes.

- **Fixed: "This thing has unsaved changes" after typing nothing.** Open a Thing whose lore has a table, a span or a link, click **Show to Players** (or Duplicate, make Revealed, Publish all) and the dialog asked to save first although *Unsaved changes* was not showing. Cause: Foundry's rich text editor tidies the HTML it is given a moment after the window draws, and Codex took the tidied HTML as an edit when the button was clicked (the baseline was read before the tidy). Now, until you type, paste, drop or press a toolbar button in the editor, a changed value is taken as the editor's own tidying and becomes the new baseline; a real edit is still caught, and leaving the editor does not count as one. Plain-text lore (no rich editor) and People were not affected.
- **Fixed: `Scene#background is deprecated` in the console.** The scene picker now reads the first level's art (`levels`) and touches the old scene field only when a scene has no levels.
- **Fixed: `You are accessing the global "TextEditor"` in the console.** The enricher lookup now reads the old global only when Foundry's namespaced `TextEditor` is missing.
- Tests are mocked Foundry; they prove the dirty check and the lookups, not the live editor, which tidies HTML differently from the test double.

## 0.55.0 — 2026-11-03

Added: Things keep their formatting, Things and People get **Show to Players**, and the GM can organize Things into **tabs and folders** that players browse and search. The module id, settings and flag namespaces, `ag-codex-things/1`, `ag-codex-thing/1` and every saved Thing are unchanged; a Thing without the new fields behaves as before.

- **Fixed: a Thing lost the item's formatting.** Dropping an item (the infirmary notice) made the Thing, but its description and lore reached the player's card as plain paragraphs. Cause: the lore sanitizer kept only 14 tags and removed **every** attribute, so tables, spans, styled blocks, links, images, heading levels 1, 5 and 6 and text alignment were stripped when the item description was published (and again when the card was drawn); `@UUID[...]` links and `[[/roll]]` were left as raw text because nothing enriched them. The new pipeline (`rich-html.mjs`) sanitizes with a whitelist that keeps common formatting and a few safe attributes (class names, links and images with http, https or relative addresses, table spans, `text-align`), removes scripts, handlers, other styles, unsafe addresses, unknown tags and GM-only blocks (`secret`, `gm-only`), closes every tag it opens, and on the viewer's own client runs Foundry's `TextEditor.enrichHTML` with secrets off (feature-detected; without it the sanitized HTML is shown). The same applies to a Thing's lore, an unidentified teaser and the Journal page body, and the GM editor's *Player card* preview is the same card. Existing published Things pick it up on their next **Publish**; no data is rewritten.
- **Show to Players for Things and People**, like Places. A **Show to Players** button on the open Thing and on the open person (and **Show to Players** for several selected Things) asks *Everyone who can see it* / *Chosen players* (People: *Whole party* / *Chosen characters*; one player is a list of one) and opens the card in their Codex window. A Hidden Thing asks *Reveal and show?* first and becomes Revealed and published only if you confirm; a person gets the **basics** revealed to the party or the chosen characters (never a GM-only field). Offline players, players outside a Thing's audience and players with the tab turned off are reported and not sent to; a player who is typing or has unsaved edits only gets a notification. Messages carry only the Thing's opaque key or the person's id; the receiver checks the GM sender, Player Access and its own player view. API: `api.things.show(id, {mode, userIds, reveal})` and `api.people.show(id, {party} | {characters})` (GM only). Reuses the Places socket and the *Open the window when the GM shows a location* setting.
- **Organize Things.** **Tabs**: GM-defined, up to six besides **All**, shown as one row of sub-tabs under Things; **Manage tabs…** adds, renames, reorders and deletes (deleting asks first and moves its Things and folders to All). **Folders**: nest up to three levels inside a tab or All; **New folder…**, rename, **Move to…**, move up and down, delete (asks what happens to the Things inside and moves them up a level). A Thing lives in one folder or tab. Drag a Thing or folder onto a folder, tab section or the list, or use the **Move to…** buttons (keyboard alternative); **Select…** gives checkboxes for bulk **Move to folder…**, **Show to Players**, **Hide** and **Delete…**. The list has search (name, folder and tab names, lore), **Filters (n)** (state, audience, folder, **Sort**: Name, Recently updated, GM order), counts, arrow-key navigation (Left/Right close and open folders), folding in place (no re-render, so scroll and focus stay), the same list and editor split, and the Unsaved changes guard. Moving a Thing does not touch what you typed in the editor.
- **Players** see the same tabs (only those that hold a Thing they can see, plus All) and folder tree, built from their own copies: each published card carries only its own `tab` and `folderPath` names (while *Folder* is on under *What They See*; formerly *Group*), an opaque `sortKey` for GM order and `at` (when it was last published). A folder or tab that holds nothing a player can read is never named to them, and the layout itself stays in the GM-only data. **Search** (name, folder and tab names, lore, item description; case-insensitive; matches highlighted and counted; an Unidentified card matches on its label only), a **folder** filter, **Sort** and a *No results* state; folders, tab and sort are remembered per user, the search text is not. An Unidentified Thing shows no place.
- **Moving or renaming republishes only placement.** A move, rename or reorder updates the tab, folder names and order in the published copies at once; text is published only by Publish.
- **Data.** `thingsLayout` flag on the GM Data Journal: `{schema, tabs: [{id, name}], folders: [{id, name, parentId, tabId}]}`; a Thing gains optional `folderId`, `tabId`, `order`, `addedAt`, `updatedAt` and `organized`. **Migration:** each Thing's old **Group** becomes a top-level folder of that name, once, when the GM opens Things (or **GM Setup → Developer Tools → Organize existing groups…**, with a count first). The `group` field is kept, the Thing is marked `organized`, so running it again, or after you delete the folder, changes nothing. Things with no folder show at the top level.
- **Export / import** (`ag-codex-thing/1`): optional `folder` and `tab` on a Thing and an optional `things_layout` block (names, not ids). Files without them import as before; importing twice makes nothing twice.
- Tests are mocked Foundry (and CSS text checks); they prove the sanitizer, the model, permissions, what players are sent and the markup, not the live window, drag and drop, or Foundry's enricher.
## 0.54.1 — 2026-11-03

Fixed: the People list layout. In the GM People tab each person's name and role wrapped one letter per line and the row grew very tall, because the row's chips and the Reveal to… button left the name no width in the narrow list column.

- A row is now avatar, name, role, and the state chips on their own wrapping line; the Reveal to… button stays beside it and does not wrap. The name cell can shrink but keeps a minimum width and wraps at spaces.
- The People split has a 17 to 22rem list column and a detail pane that takes the rest (stacked on a narrow window).
- The Reveal to… dialog now has its own spacing (groups, scrolling character list, wrapping tick rows).
- Tests are mocked Foundry and CSS text checks; they do not draw the window.
## 0.54.0 — 2026-11-03

Added: **People**, the NPC Codex moved into the Codex from General Manager, plus two Things changes. The module id, settings and flag namespaces, `ag-codex-things/1` and every saved location and Thing are unchanged. Nothing in General Manager or Character Hub was touched: their NPC Codex keeps working until it is removed there.

- **People tab** (Places, People, Things, Travel, GM Setup). The GM sees the NPC records imported with General Manager, with everything Manager's NPC Codex does: search and a Filters row (All / Known to players / Hidden), a detail with **Reveals** (Hidden, Party or chosen characters per field, each saved at once; tick several fields and Apply; **Reveal basics** and **Reveal everything player-safe**; Undo; **Hide from players…**), **Edit details** (status, text edits that a re-import never overwrites with Revert to pack text, what the party has learned, connections, your notes; Save Changes with an unsaved-changes guard) and **Player preview** (as the party or one character). **Reveal to…** is on every row, on the open person and in the header menu of an NPC's Actor sheet (**Reveal in People…**). **Export people…** and **Restore reveals…** (this module's file or Manager's NPC Codex export). New: an optional **Group** on Edit details puts a person's card in a collapsible set on the players' list.
- **Players** see lore cards for the people the GM revealed to their characters: only revealed fields, **Only you** on what only their character learned, unknown connections as Unknown, grouped in collapsible sets (open/closed remembered per user). The list is built by the active GM's client for that user (a point-to-point query, as Manager did), so unrevealed fields never reach a player's client; a GM must be connected. **Refresh** asks again.
- **Players can see People** (GM Setup → People, on by default), separate from Player Access, Things and Travel. Off: the tab stays and explains it; `api.people` refuses player reads; the GM and Test players (`ag-test-players/1`) are unaffected.
- **Data.** Reveal state lives on the NPC Actor under this module's own flag `flags.ashen-gate-locations.people` (same shape as Manager's `flags.ashen-gate-manager.codex`, plus the optional `group`). **Migration:** on the primary GM's load, and from GM Setup → Developer Tools → **Copy people reveals from Manager…**, every NPC Actor that has Manager's state and no People state yet gets a copy. It never changes or deletes Manager's flags, never replaces People state that exists, reports counts, and a second run copies nothing.
- **API.** `api.people` (contract `ag-codex-people/1`): the method names and shapes of Manager's `api.codex` (`list`, `get`, `characters`, `setReveal`, `setDetails`, `setRevealMany`, `revealTo`, `undoReveal`, `canUndoReveal`, `openRevealTo`, `previewAs`, `exportAll`, `forPlayer`, `playerAccessEnabled`, `openPlayerView`, `mount`) plus `mine`, `playersCanSee`, `revertEdit`, `backupLayer`, `exportBlock`, `importBlock`, `planImport`, `applyImport`, `copyFromManager`, `copyPending`, `deityLinks`, `openDeity`. GM calls are rejected in the API for players.
- **Export / import.** `api.exportPackage()` adds an optional top-level `people` block (`{schema: "ag-codex-people/1", reveals: {<NPC id>: state}, actor_names}`: saved state per NPC id, no Actor data), left out when nothing is saved. Importing it fills in only NPCs that have no People state yet; older files import as before.
- **Things: no Secret button.** The lore editor hides the rich text editor's Secret control (Things are player-facing). The sanitizer still removes `<section class="secret">` on save, publish and draw.
- **Things: Everyone else sees it as unidentified.** For a Thing shown to chosen players, a switch (default off, applies at once) gives every other player one unidentified card: the Thing's label and teaser only, on a separate page under its own opaque key with the mirror ownership of the real page, so Foundry decides who reads which. Players outside the audience never receive the real name, image, group, lore, item or uuid; switching it off, choosing Everyone, hiding or deleting the Thing removes the page. Label and teaser edits reach them with Publish. New optional `audience.othersUnidentified` and GM-only `companionKey`/`othersPublished` on a Thing; none are exported.
- Tests are mocked Foundry: they prove logic, permissions and the markup, not the live window or Foundry's rich text editor.
## 0.53.0 — 2026-11-03

Changed: Things get a rich lore editor, a refusal that explains itself, their own Player Access switch, an Unidentified state and per-field visibility. The module id, settings and flag namespaces, `ag-codex-things/1`, `ag-codex-thing/1` and every saved Thing are unchanged: a Thing without the new fields behaves exactly as in 0.52.0 (no migration).

- **Rich lore editor.** The lore field is Foundry's own `<prose-mirror>` editor (feature-detected; a plain textarea if it is missing). Plain-text lore shows as paragraphs and is not rewritten until Save Changes, which keeps plain text as typed. HTML is sanitized by the same whitelist on save, on publish and when drawn, and now removes **secret blocks** with their content (before, only *Use item description* did). Unsaved changes, the discard questions, focus and scroll work with the editor (focus inside the editor is restored on the editor).
- **No duplicate Things, with a reason.** An item that is already a Thing is refused everywhere (drop, Add Thing…, choosing an item for a draft, the item sheet's Add to Codex, `api.things.addFromItem`, saving a new link, import) with `That item is already in the Codex as "<name>". Open that Thing to edit it.`; the window selects and scrolls to it (clearing a search that hides it) and the item sheet opens the Codex on it. The API error carries `existingId` and `existing`; new `existingForItem(uuid)` and `api.openThing(ref)`. **Duplicate thing…** now makes a Hidden copy without the item link, and says so.
- **Players can see Things** (GM Setup → Things, on by default), separate from Player Access and Travel. Off: the players' Things tab stays and explains it is turned off; `api.things.mine()` and the other player reads reject; the GM is unaffected; Test players (`ag-test-players/1`) still see Things. New `api.things.playersCanSee()`.
- **Unidentified Things.** States are Hidden / Unidentified / Revealed. Unidentified publishes only a label (the Thing's own, else the world default "Unknown thing" set in GM Setup) and an optional teaser as its own snapshot: no name, image, group, lore, item or uuid reaches the player page or view. Audience (everyone or chosen players) applies as before.
- **What They See.** Per-Thing switches for image, group, lore, item description and Open Item (replaces *Let players open the item*, same stored `showLink`). A part that is off is absent from the published copy and the player view, not blanked. *Item description* shows the linked item's description as read at publish time (secret blocks left out). Defaults keep today's behaviour.
- **Export / import.** `ag-codex-thing/1` records gain the optional keys `show`, `unidentifiedLabel`, `teaser`; older files import as before.
- Tests are mocked Foundry; they prove logic, permissions and the markup, not the live UI.
## 0.52.0 — 2026-11-03

Changed: the window is now the **Codex**, and it gains a **Things** tab. The module id (`ashen-gate-locations`), settings and flag namespaces, `game.modules.get('ashen-gate-locations').api`, contract ids, CSS classes and every saved location are unchanged.

- **Rename (display only).** Header `Ashen Gate | Codex`, module title, the GM launcher in the Scenes sidebar, the players' launcher in the Actors sidebar, the Player Access setting text, Help and README. The locations experience is the **Places** tab. Tabs are now Places, Things, Travel, GM Setup (GM Setup last, GM only).
- **Things tab.** A Thing is a Codex entry that wraps any item (a world Item, an item held by a character, a compendium Item) or stands alone as a lore card. The GM adds one with **Add Thing…** or by dropping an item on the tab; name and image default from the item and the lore starts empty (**Use item description** copies the item's description in, GM-only secret blocks left out). Optional group, optional item link, audience (Everyone or chosen players, including one player), state (Hidden or Revealed). Save Changes is private; Revealed, **Publish** and **Publish all changes…** work like Places.
- **Players get a published copy.** Name, image, group and lore only, delivered through a Journal page whose ownership Foundry enforces (hidden or not-your-audience Things are never sent, and a hidden Thing's page is blank). Cards sit in collapsible groups (open/closed remembered per user). **Open Item…** shows only when the item link exists and Foundry lets that player view the item; otherwise the card is still fully readable.
- **API.** `api.things` (contract `ag-codex-things/1`): `list`, `get`, `mine`, `save`, `remove`, `duplicate`, `setState`, `setAudience`, `publish`, `publishAll`, `hasUnpublishedChanges`, `addFromItem`, `itemDescription`, `canOpenItem`, `openItem`, `exportThings`, `importThings`. Writes are GM-only in the API; a player reads only their own views. Feature-detect with `typeof api.things === 'object'`.
- **Export / Import.** The Places export gains a top-level `things` list (left out when there are none); older files import as before; imported Things arrive Hidden and unpublished.
- **Add to Codex** entry in an item sheet's header menu for the GM (V14 header-controls hook, feature-detected).
- No migration: Things are new data only, stored in the GM Data journal (`things` flag) and a new "Codex Things (Player View)" journal.
## 0.51.0 — 2026-11-03

Added: `api.resolvedConditions(ref)` for partners. Docs: README no longer says Character Hub draws the Locations list.

- **`resolvedConditions(idOrPinKey)`.** Returns `[{label, text}]`, the conditions in play at a place exactly as a player would see them (inheritance, cascaded overrides, the section's player-visibility flag). The GM gets it for any revealed, published place; a player only for a place in their own views; hidden, unidentified, archived or unknown places give `[]`. No keys, sources or override fields are returned, and the disabled-by-ancestor details stay in the GM editor. Checked in the API layer. Lets the Character Hub's Locations card show conditions to the GM, whose record holds only raw overrides.
- **Docs.** README and a code comment now say that since Character Hub 0.73.0 the Hub shows a current-location card with Open Locations… (`activeLocations`, `getLocation`, `childrenOf`, `open`); `listModel` and `embed` stay documented as available for other consumers.
- Tests are mocked Foundry: they prove the logic and permissions, not the live window. To check in Forge: with the Hub's card showing an active place inside a Region with conditions, the GM console `game.modules.get('ashen-gate-locations').api.resolvedConditions('<pin key>')` lists the same label/text a player sees; as a player the same call for a hidden place returns `[]`.

## 0.50.0 — 2026-11-02

Changed: players choose travel places from a list you curate; Travel, Scout and Explore open a card first; a destination you confirm stays selected. Fixed: Places Here for narrower audiences; an inherited condition you turn off stays off beneath that place. Clearer pin size fields.

- **Travel list (Travel > Settings > Places players can travel to).** Tick the places players may travel to, in any state: Known (revealed), Unidentified or Hidden, searchable, grouped by state and then by Region, with **Add all** / **Remove all** per Region, **Clear list** and **Use every revealed place**. Changes apply at once (like Mounted), counts show on top. A hidden place on the list has a **Rumor label** (default "Rumored place"). **Not configured = nothing changes**: players still choose from every revealed place they can see. Once you tick a place the list is on.
- **What players see.** The Pathfinder's **Propose a destination** picker has up to three groups, empty ones left out: **Known places** (real name; a place outside the player's audience is never offered), **Heard of** (unidentified places, by the label the player already sees) and **Rumored** (hidden places, only your rumor label). The day's Destination for players uses the same masked label ("Unknown area" for a hidden place not on the list). The picker stays on the confirmed destination after you Confirm, through lever changes, sub-tab switches and other redraws; **New day** clears it.
- **Enforced, not just hidden.** With a list, players send an opaque per-entry key, never a Location id. The GM's client maps it back and refuses anything else ("That place isn't on the Travel list."), including a real id, an unlisted key or a hidden place. You bypass the list. Removing a place keeps the day's destination (you chose it) and drops a pending proposal for it with a note to you. When you reveal, hide or rename a listed place, the entry follows it (the primary GM's client refreshes the players' copy a moment later; the Travel tab also refreshes it).
- **Action card.** The Travel, Scout and Explore buttons are centred and open a card (a labelled dialog panel: `aria-expanded` / `aria-controls` on the button, Esc, Close or a click outside closes it and focus returns to the button) with what the action does, actions used / left / after, the destination (masked), and the conditions in play and the party's bonuses. **Take Action** sends the request exactly as the old button did. The reason is shown and Take Action disabled when there are no actions left, no destination for Travel, or a request is waiting. Non-Pathfinders still see disabled buttons ("Only <name> can ask."). The GM's card is the Action preview; its primary button is now **Take Action** (was Resolve). Players' card has no guidance, override, Mounted or Announce.
- **Conditions cascade.** Turning off an inherited condition on a place (or rewriting its label / text) now applies to every place inside it. The nearest override on the path to the Region decides on / off; the nearest non-empty label and text win. **Show again here** (stored as `reenable` on the override) turns it back on for that place and the places inside it. A rewrite alone never switches a condition back on. Worked out when read: nothing stored is rewritten, no migration, and a place with no places inside behaves as before. The editor says "Also turned off for places inside <name>" and, below, "Off by <name>". Players only receive the resolved conditions.
- **Places Here for narrower audiences.** A parent's published view is one shared copy and lists only children everyone who can read the parent can read, so a child restricted to some players never appeared. The reading client now adds the children it can itself open (`api.childrenOf(ref)` and the card, from the player's own views; unidentified ones by label, hidden never). The shared copy is unchanged. Player Preview has **Preview as** (Everyone, or a Test player from General Manager) and shows Places Here as that player would.
- **Map pin fields.** The editor card is **Map pin**: **Revealed pin size (pixels)** and **Unidentified pin size (pixels)** first, then the unidentified label, teaser and art; the defaults for places inside are **Pin defaults for places inside this one**. The Revealed size says when a Banner width makes it follow the banner, and for a Region that its own size beats the world Regions size and only the defaults affect the places inside. No data change.
- **API (feature-detect with `typeof api.overland.travelList === 'function'`).** `overland.travelList()` (GM) -> `{configured, ids, entries: [{id, rumor, key}]}`; `overland.setTravelList(list)` (GM) takes ids or `{id, rumor?}` (any state), or `null` to remove the list; resolves the same plus `droppedProposal`. `overland.places()` (player) -> `{limited, groups: [{id: 'known' | 'heard' | 'rumor', label, places: [{ref, name}]}]}`; `propose(ref)` takes a `ref` from it (a Location id when there is no list, otherwise a key). `publicState()` gains `travelPlaces` (opaque keys, masked) and `destKey` only while a list is on. `previewLocation(draft, state, {asUserId})` takes the previewed player.
- Storage: the GM-only store gains `travelOn` and `travelList` ([{id, key, rumor}]); the public `overland` setting gains `travelPlaces` and `destKey` only while the list is on. Nothing is migrated; missing keys mean "no list". Condition overrides gain an optional `reenable`.
- Tests are mocked Foundry: they prove the logic, permissions and markup, not the live window. To check in Forge: Travel > Settings > Places players can travel to: tick a Known, an Unidentified and a Hidden place (type a rumor label); Travel > Today > Pathfinder = a player; as that player open Propose a destination (three groups, no real names) and propose the Rumored one; as GM Confirm destination (the select stays on it; the player's picker and Destination show the rumor label); click Travel / Scout / Explore as the Pathfinder (a card opens; Esc closes it and focus returns; Take Action asks the GM); as another player the buttons are disabled; Use every revealed place restores the old picker. Locations > Fosstryn (a Region with conditions) > a place inside it > Conditions > Turn off here; open a place inside that one (Off by <name>, Show again here). Open a parent that has a child limited to one player as that player and as another (Places Here); Player Preview > Preview as. Editor > Visibility & map > Map pin > Revealed pin size.

## 0.49.0 — 2026-11-02

Changed: Travel is redesigned (sub-tabs, a Modifiers card, one destination per day, manual condition levers, a Pathfinder). Added: Region click and a Regions pin size. Fixed: condition descriptions line up.

- **Sub-tabs under Travel: Today | Journal | Settings (GM only).** Today lists only the current day: actions left, destination, Pathfinder, the action buttons, waiting requests and the Modifiers card. The Journal moved to its own sub-tab. Mounted, Announce and the party modifiers table moved to Settings. The same sub-tabs show every time for a role; changing one redraws only the Travel pane, so scroll position and focus stay.
- **Modifiers card (GM and players).** Top right of Today. Players see each condition in play with its level, a one-line meaning and the steps left after the party's mitigation, plus the party's bonuses (bonus actions, Explore range, Scout precision, terrain efficiency, condition mitigation). Never your guidance, overrides, Mounted or Announce. The data is built from named fields (levels and totals) in a new public `mods` part of the `overland` setting; the GM's client refreshes it when the Travel tab opens.
- **Destination today.** You choose it once; Travel, Scout and Explore use it. The Action preview no longer asks. Players see its name, or "Unknown area" when it is not revealed. New day clears it.
- **Conditions are manual levers (0 to 3) on Today.** Choosing a destination or an area no longer changes them. Saved "Travel conditions here" are optional: **Apply conditions from <place>** (GM), and a GM Setup switch, **Apply a place's saved conditions automatically** (off by default; new world setting `travelAutoConditions`). Per-area daily conditions are retired (`setCondition(..., {scope: 'area'})` now throws); no Location data is lost and the old overlay only lasted until New day.
- **Pathfinder.** You pick one player account, shown to everyone by their character's name. Only the Pathfinder can ask for Travel, Scout or Explore, and propose the day's destination from places they can see (you Confirm destination or Dismiss). Others see read-only buttons with "Only <name> can ask." Enforced in the service and on the GM's client (`declare`, new `propose`, and the socket); with no Pathfinder, any player can ask as before. Persists across days. New API: `overland.setPathfinder`, `setDestination`, `confirmProposal`, `dismissProposal`, `setCondition`, `applyPlaceConditions` (GM), `propose` (Pathfinder); `publicState()` adds `destination`, `pathfinder`, `canAsk`, `proposalBy`, `modifiers`.
- **Clean-up.** Shorter wording, no repeated hints, fewer badges ("GM only" and "Applies now" removed from the Travel tab), buttons start with a verb, no ids or status words.
- **Region rows open the Region.** Clicking a Region's name in the list selects it and no longer folds or unfolds it. The arrow is its own button (`aria-label` "Collapse/Expand <name>", `aria-expanded`) that folds it; the separate "open" arrow beside the header is gone. Selecting a Region by its name leaves its fold as it was. Folds are remembered as before. GM Tree rows use the same Collapse/Expand labels.
- **Regions pin size.** GM Setup > Map Pins: a **Regions size** on each state tab, for a Region's own pin. Order: size set by hand on the Note, the Region's own size, the world Regions size for that state, the size inherited from a parent Region, the world state size, the default. Other places are unaffected; Unidentified and Hidden follow Revealed's Regions size when blank. Stored in `pinStateLooks` (`regionSize`); absent means the old behaviour. `effectivePin` reports the source `world-regions`.
- **Fixed: condition descriptions.** On a location's Conditions card (and the inherited rows in the editor) the name is on its own line and the description always sits below it, left aligned at reading size, for every row. The Travel Modifiers card uses the same rows.
- Storage: public `overland` setting gains `pathfinder`, `destination`, `proposalBy`, `mods`; the GM-only store gains `destRef` and `proposal`. Missing keys default, so older worlds load unchanged and nothing is rewritten on import. No migration.
- Tests are mocked Foundry: they prove the logic, permissions and markup, not the live window. To check in Forge: Travel tab (sub-tabs Today / Journal / Settings; scroll the window, click a lever and a sub-tab: the scroll position stays); pick a Pathfinder and a Destination today; log in as that player and as another (Propose; the others see "Only <name> can ask."); set levers and see the player's Modifiers card; Apply conditions from a place; GM Setup > Map Pins > Revealed > Regions size 80 > Save Changes (Region pins grow, normal ones do not); in the list, click a Region's name (opens, fold unchanged) and its arrow (folds); open a location's Conditions card as a player.

## 0.48.0 — 2026-11-02

Added: GM Setup > Map Pins now has a tab for each pin state, and an Unidentified pin size.

- **Map Pins tabs: Revealed, Unidentified, Hidden (GM view).** Revealed holds the settings you already had (Pin look, Name under the pin, Name size, Wrap, Distance) plus a new world **Pin size**. Unidentified and Hidden each have **Same as Revealed** (on by default, so nothing changes until you untick it); with it off, every field can be set, and a blank field still follows Revealed. All three tabs save together with Save Changes; switching tabs loses nothing.
- **Pin size per state.** Unidentified pins: the location's own *Unidentified pin size*, else the one inherited from a Region, else the world Unidentified size, else the normal pin size chain. Hidden pins (and archived ones): the location's own size, the inherited one, the world Hidden size, the world Revealed size, then 48. A size you set by hand in a Note's own settings always wins, as before.
- **Unidentified pin size** on each location (*Unidentified Marker & Pin*) and **Default unidentified pin size** for places inside a Region. Blank = use the pin size. Part of the location's saved pin, so Publish carries it like Pin size; players never receive it, only the drawn pin. In Export / Import with the rest of the pin; the API's `effectivePin` also returns `unidentifiedSize`.
- A Selected-players companion pin takes the Unidentified size.
- Storage: one new optional world setting, `pinStateLooks` (display only). The older settings stay and still hold Revealed. Pins gain `flags.ashen-gate-locations.pin.state` (written only for Unidentified and Hidden pins) so each client draws the right state. No migration; deleting the setting restores the old look.

## 0.47.1 — 2026-11-02

Fixed: the Player Preview window (and other long dialogs) could not be scrolled, so long text was cut off at the bottom.

- **Player Preview.** The window is now capped to the screen height, can be resized, and its content scrolls between the title bar and the Close button, which stay in view. A long description (several long paragraphs) can be read to the end. "Also show the other states" still changes the cards in place, so your scroll position and focus stay where they are.
- **Other long dialogs.** The Delete, Archive and Unarchive previews, "Places inside are not selected", "Nothing to change", "Some map pins were left", Convert routes to locations and Locations Help now scroll inside the window with their buttons in view.
- Cause: the shared dialog window is clipped (overflow hidden) and grows to fit its content with no height limit. Fixed in this module only (`scripts/dialog-scroll.mjs`, `styles/locations.css`); the shared kit files are unchanged.
- Not changed: dialog wording, buttons, saved data (no migration). Short confirmations were not affected.
- Tests are mocked Foundry: they check the markup and CSS rules, not the live layout. To check in Forge: open a long location (the Goanna Region), Player Preview, scroll to the end of the last card, drag the window corner to resize, tick and untick "Also show the other states" (scroll position and focus stay); then Help (the ? button) and a Delete preview on a location with places inside.

## 0.47.0 — 2026-11-02

Added: a scene picker for linking scenes to a location (GM only).

- **Sort, group, search.** Linked Scenes now lists every scene A to Z (or Z to A), grouped by Foundry folder (nested path as the label, collapsible folds remembered per user) or ungrouped. Rows show a small thumbnail (local or Forge asset images only, lazy, skipped when missing), the name, folder path and art file name. The search box matches scene name, folder, background art file name and navigation name, ignoring case and accents, and shows "N of M scenes" with a Clear button.
- **Already linked.** A scene linked to this location carries a **Linked here** badge; one linked to other locations says **Linked to <names>** (GM only; this card is never in a player view).
- **Suggest matches.** Ranks scenes against the location's name: name 1.0, art file 0.95, navigation name 0.9, folder 0.5 (weights), exact and prefix matches first, near misses by spelling similarity, stop words (map, scene, the, of...) ignored; +0.08 per extra agreeing field, +0.05 when the folder matches the location's region. Score 0.55 or more is Suggested (best three, with the reason: name, art file, navigation name or folder matches), shown at the top; otherwise "No close match". It never links on its own and never browses the Assets folder. `scripts/scene-match.mjs`.
- Sort, group, search and folds are remembered per user in the browser, not saved on the location. The picker keeps its scroll position and focus after search, sort, group, Link and Unlink; typing redraws only the list.
- Not changed: link and unlink, **Players can travel here**, publishing rules, saved data (no migration).
- Tests are mocked Foundry: they prove the matching, markup and permission logic, not the live window, thumbnails or Forge asset URLs. To check in Forge: open a location, Visibility & map, Linked Scenes; try sort, Group by, search (a folder name, an art file name); click Suggest matches and Link one; open another location and see "Linked to ...".

## 0.46.0 — 2026-11-02

Added: Delete and Duplicate for a single location. Fixed: the yellow "A nonpersisted Document cannot be updated." after Travel, and the Region headers in Select mode.

- **Delete location… (GM).** In the editor (beside Publish) and as **Delete…** in a list row's right-click menu. It runs the same flow as Select mode on that location: preview of exactly what is removed (the dialog offers to add places inside it), the one-click JSON backup, then the labelled confirm **Delete <name>** / **Delete N locations**, Cancel as default. The editor closes if it showed that location. An unsaved draft has no button. The dialog now also says a pack location is created again by a later Manager import (archive keeps it out). GM only, enforced in the API as before.
- **Duplicate location… (GM).** In the editor and as **Duplicate…** in the row menu; `api.duplicateLocation(id, {withChildren})` → `{ids, names}`, GM only. The copy is saved at once, Hidden, with a new id, named "<name> (copy)" (then "(copy 2)"), selected and scrolled into view. Copied: content, look, parent, conditions, all section entries, details, Placeable, pin look and linked scenes (with their travel switches). Not copied: state, audience, Active, archive status, published copy, Party Notes, map pins, provenance; entry and detail keys are regenerated. For a location with places inside, the dialog offers only this one (default) or everything inside it.
- **Select mode, Region headers.** Ticking Regions no longer squeezes their header into a narrow column of huge letters. The tick is a small fixed box at the left of the header and the title keeps its normal size and wraps by word.
- **Travel (the yellow warning).** Travel now views the Scenes collection's own scene (the one Foundry's Scenes bar views), one view at a time; the Map Note sync skips unsaved scenes and waits while the canvas draws. If Foundry still raises the warning, Travel writes one diagnostic console line (scene id, whether it is the collection's document, collection/pack/embedded/parent, canvas loading/ready, scene on screen, another view in flight, error). The cause could not be proven offline.
- Not changed: Travel for GM and players, the failure message, saved data (no migration). This module creates no Foundry Regions.
- Tests are mocked Foundry: they prove logic, markup and permission checks, not the live window or canvas. To check in Forge: travel between two linked scenes several times as GM and as a player (no yellow warning; if it shows, send the single `Travel could not view the scene` console line); click Select with Regions in the list (headers readable); delete one location from the editor and from the row menu; duplicate one with and without places inside.

## 0.45.0 — 2026-11-01

Changed: in the player Locations list, an unidentified place ("Unknown location") now sits under its parent's Region headers (for example Fosstryn Frontier > Fosstryn) when the player can see that parent. No other change for the GM.

- **When it is grouped.** An unidentified place (and the "Everyone else sees it as unidentified" placeholder of a Selected-players place) carries its parent only when that parent is **Revealed, published, not archived, and visible to every player who can read the card**. For a placeholder the parent is the real place's parent and must be open to Everyone. Otherwise nothing changes: a hidden, unidentified or restricted parent is not named, hinted at or counted, and the place stays in the flat **Unidentified** group at the bottom. The card is one page for all its readers, so a Selected-players parent is left out even for a player who is in its audience.
- **Still generic.** The row shows only the generic label and teaser. A placeholder's view never carries the real name, id, pin key, region or description.
- **Counts.** An unidentified place does not make its parent appear as a header and is **not counted** in a header's number. The header's tooltip adds it apart ("2 places inside, and 1 unidentified"). The flat Unidentified group counts its own rows as before. `listModel` sections gain `unidentified` (additive).
- **Visible side effect.** An unidentified Region that holds a visible place and has a visible parent now nests under that parent's header instead of sitting at the top level, so the parent's count includes the places inside it.
- **Test players** get exactly the same views and rules. Saved data is unchanged (no migration); `parent` is added to the published view at the next Publish or sync, which happens when Locations syncs the player journal.
- Tests are mocked Foundry: they prove the data, privacy rules and window HTML, not a live Forge world. To check: update Locations, as a Test player open Locations and find *Shrine of the Eternal Witness* and *The Court of Names* as "Unknown location" under their Region headers, then confirm one whose parent is hidden still sits in the flat Unidentified group.

## 0.44.0 — 2026-11-01

Changed: the six **Blight** weather effects (0.41.0) are no longer part of Locations. They are scene moods, not locations, and now live in **General Manager 0.99.0** (Scenes tab and Scene Config > Basics > Weather) with the same six ids and labels. Update both together.

- **Removed from Locations:** the six `Blight:` entries in Scene Config's Weather list, the **Blight strength** field in Scene Config, the Scene update guard for it, the reduce-motion redraw hook, the *Scene effects* Help topic and the README section. Locations no longer reads or writes `flags.ashen-gate-locations.blightStrength`; an old value is left in the scene, ignored.
- **A scene that used one of the effects keeps its weather setting.** It draws again once General Manager 0.99.0 is active. Until then (Locations updated first) the scene shows no weather; with General Manager 0.99.0 updated first and Locations not yet, both register the same ids and the later one simply replaces the earlier entry.
- **Public API unchanged:** no function on `api` ever exposed these effects.
- Locations still opens and works on its own; it never needed General Manager. Tests are mocked Foundry; they prove nothing here registers weather and the API builds without a weather registry, not a live Forge world.

## 0.43.1 — 2026-11-01

Fixed: choosing something in the Travel tab no longer throws the window back to the top.

- **Travel redraws in place.** Changing the area, a switch, the Action preview or a journal entry now redraws only the Travel pane, keeping its scroll position and the focused control. The rest of the window is not rebuilt.
- **Every scroll container is kept** when the whole window does redraw (GM Setup, tables, text boxes), not only the list, detail and pane, and putting focus back never scrolls the view.
- No saved data changes. Check in Forge: open Travel, scroll down, change the Current area, a Destination and a switch, and confirm the window stays where it was and the control you used keeps focus.

## 0.43.0 — 2026-11-01

**New: Test players.** The Locations launcher, viewer, Party Notes and "Share with..." treat a Test player as if Player Access were on. `api.playerAccess.getState()` still reports the world setting alone. Which users count is set in General Manager > GM Setup > General > Test players; real players still follow this module's Player Access setting, GM-only actions stay GM-only, and document permissions are unchanged.

- Reads only the world setting `ashen-gate-manager.testPlayers` (never Manager code) through the shared `ag-test-players.mjs`; no Manager, an unregistered setting or a malformed value counts as no Test players. No saved data changes.
- Check in Forge: with Player Access off here, log in as the Test player in a second browser and confirm the launcher appears; a normal player must not see it.

## 0.42.1 — 2026-10-31

Fixed: the Player Preview no longer shows a Travel button that players would not get.

- **Preview matches players.** The Location editor's *Player Preview* showed a **Travel** button on the Revealed card whenever the location had a linked scene, even with that scene's *Players can travel here* switch off (the preview counted every linked scene, as the GM's own editor button does). It now follows the previewed draft: a Travel button appears on the **Revealed** card only, only for scenes whose switch is ticked in the draft (including unsaved ticks), only when Player Access is on, and only for scenes that still exist. The Unidentified and Hidden cards never show one. One simplification: a player's own permission to view each scene is not checked in the preview, since it shows no single player, so a ticked scene a particular player cannot open may still show the button there.
- **Unchanged.** The editor's own Travel button for the GM, the list's Travel context action, the pin right-click and the real player view all behave as before.
- New GM-only `api.previewTravelCount(uuids)` backs the preview; it names nothing. Tests are mocked Foundry; they prove the preview rules and that the other Travel paths are untouched, not the live Forge dialog.

## 0.42.0 — 2026-10-31

Changed: players are named by their character in "Also known to"; a partner's list can say **Personal** for a place revealed to your own character.

- **Character first names.** *Also known to* (a player's card), *Who Can See It* and its "shared by" badge (the GM's card) now show each player by the first word of their character's name ("Face Stomper" becomes "Face", "Geraint Wynn" becomes "Geraint"; extra spaces are ignored). A player who owns several characters lists each one's first name; a player with no character, or none this viewer may see, shows by user name as before. Display only: reveal records, audiences and exports are still keyed by user id and nothing stored changes. A player is only ever shown a character name they can already see (Limited or better on the character, or the character assigned to that player); otherwise the user name, exactly what they saw before. Who sees the list at all is unchanged.
- **Personal badge (data for the Hub).** `api.listModel` accepts `actorId` (the character whose Hub is open). A restricted row now carries `restrictedLabel`: `'Personal'` when it is revealed to that character's player, else `'Selected players'`. A player gets `'Personal'` only on their own character; the GM gets it for a player character they are viewing and keeps `'Selected players'` on their own view. Additive: `restricted`, the contract (`ag-locations-list/1`) and every other field are unchanged. The Hub list is drawn by Character Hub, so its badge reads Personal once the Hub passes `actorId` and prints `restrictedLabel`.
- Docs: README (listModel, Who Can See It), Help (Visibility). Tests are mocked Foundry; they prove the naming rules, the badge label by viewer and that no record changes, not the live Hub or Forge.

## 0.41.0 — 2026-10-31

New: six **Blight** scene effects for battle maps, picked like Foundry's own snow or leaves.

- **Where.** Scene Config → Basics → **Weather** now also lists: *Blight: Ash fall* (slow grey flakes and a few embers, sparse), *Blight: Spore drift* (sickly green-yellow motes drifting sideways and slowly rising, gently pulsing), *Blight: Red rain* (thin rust-red slanted streaks over a faint red tint), *Blight: Blight haze* (low drifting violet-grey fog with a soft vignette), *Blight: Glass motes* (tiny bright points rising and winking out) and *Blight: Warped shimmer* (rippling pale light bands with false lights flickering at the edges). It is a scene setting, so every player sees it on the canvas; only a GM can change it. Muted colours, drawn over the map without hiding it.
- **Blight strength (GM only, optional).** A new **Blight strength** field sits under Weather in Scene Config: *Default (2, Moderate)*, or 0 to 3 like the overland Blight Taint severity. 0 turns the effect off for that scene (the Weather choice stays); 1 to 3 scale how many particles there are and how strong the colour is. Stored as the Scene flag `flags.ashen-gate-locations.blightStrength`; nothing else on the Scene is written. A non-GM's change is refused in the data layer, not only hidden, and the value is always kept to a whole number from 0 to 3. Changing it redraws only the weather on the viewed scene.
- **Cost.** At most 160 particles per generator (the real count is also scaled down to the part of the scene on screen); at the default strength ash is 60 flakes and 5 embers, spores 70, glass motes 80. Haze and rain are shaders, not particles, and the haze's fog is skipped by Foundry's own low-performance mode. Particles use Foundry's built-in soft-dot texture; no images ship with the module.
- **Reduced motion.** When the system's *reduce motion* preference is on, drift slows to a crawl, spores stop pulsing, motes stop winking and the shimmer's bands and lights hold still. Turning the preference on or off redraws the viewed scene's effect.
- **Fails soft.** Each effect is added only when this Foundry build has what it needs (`CONFIG.weatherEffects`, the particle generator, the weather shader classes); a missing piece skips just those effects, logs one console line and never stops Locations opening. No migration: no Scene is rewritten and scenes that never use these effects are untouched.
- Docs: README (Scene effects), Help (Scene effects), `docs/scene-effects.md`. Tests are mocked Foundry; they prove registration, the strength mapping, reduced motion and the GM guard, not how the effects look in a live canvas.

## 0.40.1 — 2026-10-31

Fixed: Travel boxes were drawn as pills. New: GM-only **Reset travel day…** for testing.

- **Root cause.** `locations.css` gave the Action preview's stat tiles and override group, the condition rows, the waiting requests and the Journal cards `border-radius: var(--ag-radius-control)`. That kit token is `999px` (a pill, meant for buttons, inputs, chips and segmented controls), so on tall, multi-line boxes the corners clipped the text and the 0 to 3 control floated in the corner.
- **Fix.** One shared class, `.agl-tile`, now carries every such box: the kit's box radius (`--ag-radius`), one padding, a sunken surface. Pills stay on buttons, chips and the 0 to 3 / override segmented controls. Condition rows keep the name and its one-line description beside the control and wrap it underneath when narrow; the "Here: … Effective N" line is normal-weight muted text with the value emphasised. The preview's tiles show a muted label over an emphasised value with a normal-weight note, auto-fit to the width; the override select and its control wrap instead of crushing the hint; the text box and the cost stepper have even spacing. The location editor's Travel conditions rows use the same tile. A style test fails if `locations.css` ever uses `--ag-radius-control` or `999px` again.
- **Reset travel day…** (Travel tab, footer, beside Undo last and New day…). Opens *Reset travel day?* (**Reset day**, danger, Cancel is the default) with a Day number (default 1) and four boxes: *Clear the travel journal* (off), *Clear today's actions used (restore all actions)* (on), *Clear pending requests* (off), *Clear the daily condition overlay* (on). New GM-only `api.overland.resetDay({day, clearJournal, clearUsed, clearRequests, clearDaily})`, refused for players in the API and the service, day held to a whole number from 1. Posts no chat line; Location records, persistent conditions, the current area, Mounted and Announce are never touched. `ag-overland/1` and every other method are unchanged.
- Docs: README, Help (Travel). Tests are mocked Foundry; they do not open the real window.

## 0.40.0 — 2026-10-31

New: Travel works out each action for you. The GM sees a calculated cost and result in an Action preview and resolves it in one step. No dice, no automatic encounters, nothing applied to characters.

- **Conditions on places.** New GM-only field `overlandConditions` (`{conditionId: 0..3}`, the six ids only, sparse) on Locations and Regions, edited in the location editor (*Content*, **Travel conditions here**: Inherit, 0 to 3, with an "Inherited from" note). The nearest place that sets a condition wins, an explicit 0 clears an inherited value, severities never add across levels. Never published or in a player view or export; the GM export/import carry it (an update that leaves it out keeps the world's). The narrative Conditions section is untouched.
- **Daily vs persistent.** The Travel tab's conditions are now **Daily conditions: weather and temporary effects**, for all areas or the current area. **New day…** clears only these. An action uses max(place, daily) per condition. **GM override** in the preview replaces one condition's severity for that preview only.
- **Areas.** **Current area** (a Location or Region; defaults to the place marked Active, then the last area used) and, for Travel, a **Destination** (or *Other area*, which uses only daily conditions and overrides). Not every tile needs to be a Location. The public state carries only the area's display name (a Hidden place reads "Unknown area").
- **Action preview** (GM only): the cost, survey rings / Scout precision / destination, encounter pressure (normal, elevated, high, dominant), condition chips, a *Calculated* line, *GM guidance*, shortcuts that open the area's Beasts, Hazards, Roll Tables and gathering entries, an optional text box, **Adjust cost** and one **Resolve** button. The direct buttons and **Resolve…** on a request open it first instead of spending.
- **Calculator** (`overland-preview.mjs`, pure): conditions add at most +1 to Travel's cost, then mitigation and terrain efficiency reduce it (1 to 2); Explore range, Scout precision and the navigation flags follow the rules in `docs/modifiers-schema.md`. Mitigation protects the party only: it never lowers a condition on a place or the pressure label.
- **Resolve and Undo.** `resolveAction` spends the calculated (or adjusted) cost, adds the Journal card (action, area name, cost only), clears the matching request and moves the current area on Travel, as one step. **Undo last** gives back the recorded cost and the previous area.
- **API.** New GM-only `api.overland.previewAction()` and `api.overland.resolveAction()`; `ag-overland/1` and every existing method are unchanged. `state()` gains `area`, `areaConditions` and `here` (GM only); `publicState()` and Journal cards gain the area name and a card's cost.
- Existing worlds: no migration; missing fields read as defaults. Docs: README, Help (Travel), `docs/modifiers-schema.md`, `docs/perks-and-modifiers-for-gpt.md`, `scripts/validate-content.mjs`. Tests are mocked Foundry; they do not open the real window.

## 0.39.0 — 2026-10-31

Changed: the GM-only Overland tab is now **Travel**, a tab players can have, with a Journal. Conditions only.

- **Travel tab, second in the window** (Locations, Travel, GM Setup). The GM always sees it; players see it only while the new GM Setup setting **Travel for players** is on (world setting, off by default). The word Overland is gone from the window, Help and README; the internal `api.overland` and `ag-overland/1` names stay.
- **Players** see Day N, Actions left X of Y (the party's shared pool), three buttons Travel / Scout / Explore that ask the GM for an action (one waiting request per user, visible to everyone with who asked), and the Journal. They never see conditions, severities, party modifiers, mitigation, Mounted, Announce or guidance.
- **GM** sees the same plus direct Travel / Scout / Explore buttons (each spends one action and adds a Journal card, with an optional box for what the party learns), **Resolve** / **Dismiss** on a request, **Undo last**, **New day…**, and, last and marked GM only: Table settings (Mounted, Announce), Today's conditions and Party modifiers, as in 0.38.0.
- **Journal** (replaces the short log): one card per day, newest day first. GM: **Edit…**, **Delete entry** (labelled confirm, Cancel is the default) and **Clear journal…**. The journal stays when the day changes.
- **Conditions only.** The condition/hazard split is gone from every label, doc and fixture: one list called Conditions. The six ids and the cap of 3 are unchanged; `hard-ground` is now labelled **Difficult Terrain**. `kind` stays on the exported objects (always `'condition'`) and is never shown.
- **No leaks.** The `overland` world setting (readable by every client) now holds only the public part: day, actions used, the day's total, waiting requests and the Journal. Condition severities, Mounted and Announce are stored in the GM Data Journal. Migration (primary GM's client, first load; safe to run again): moves them out of the public setting and clears them there, and turns the old log into Journal cards.
- **API.** New `api.overland.publicState()` (GM, or a player while Travel for players is on; the public part only) and `api.overland.declare(action)` (players, while on). `state()` and `partyModifiers()` stay GM only and gain `enabled`, `requests` and `journal` (state) and `log` is now derived from the journal. Players are refused in the API and again in the service.
- Docs: README, Help ("Travel"), `docs/modifiers-schema.md`, `docs/perks-and-modifiers-for-gpt.md`. Tests are mocked Foundry; they do not open the real window.

## 0.38.0 — 2026-10-31

Changed: overland conditions and hazards are now ONE concept with six fixed ids, set day by day in the Overland tab.

- **Six conditions and hazards.** Natural ones are *conditions*: Harsh Weather (`harsh-weather`), Hard Ground (`hard-ground`), Poor Visibility (`poor-visibility`). Unnatural ones are *hazards*: Warped Paths (`warped-paths`), Blight Taint (`blight-taint`), Ashen Menace (`ashen-menace`). They replace the old `applies.condition` ids (cold, heat, rain-and-wind, dust-and-ash, darkness, difficult-terrain and the region ids), which the owner check now reports as errors that say to update the pack and re-import. The list is one module, `overland-conditions.mjs`, used by the owner check, `scripts/validate-content.mjs` and the docs.
- **Today's conditions (Overland tab, GM only).** A severity 0 to 3 for each (applies at once), the party's mitigation from `condition.mitigation` (up to +3), and the steps remaining (severity minus mitigation, never below 0), with a one-line reminder of what that usually means while any remain. Nothing is applied for you. **New day…** clears every severity back to 0 (the confirmation says so).
- **API.** `overland.state()` has `conditions` (`{id: severity}`); `overland.partyModifiers()` has `conditions` (all six with `severity`, `mitigation`, `remaining`) and `severity`/`remaining` on condition rows. Still GM only, refused in the API and the service.
- Existing worlds: a saved state without `conditions` reads as all six at 0; no migration. Items imported with old condition ids must be re-imported after the pack is updated (the import is blocked until then).
- Docs: `docs/modifiers-schema.md`, `docs/perks-and-modifiers-for-gpt.md`, fixtures, Help ("Overland travel") and the README. Tests are mocked Foundry; they do not open the real window.

## 0.37.1 — 2026-10-31

Changed: condition mitigation now has a party cap.

- **`condition.mitigation` stops at +3 per named condition.** The party total for one condition (`applies.condition`) is capped at 3 steps, applied after stacking (highest per stack group, groups add), like the other travel targets. Two different conditions each get their own +3. The Overland tab's Party modifiers table shows "Up to +3" for these rows, with "(reached)" when the uncapped sum goes over; a sum of exactly 3 is not flagged. `api.overland.partyModifiers()` rows carry `cap: 3` and `capped` the same way.
- Docs: `docs/modifiers-schema.md` (The `travel` scope) updated.
- Nothing stored changes; no migration. Tests are mocked Foundry; they do not open the real window.

## 0.37.0 — 2026-10-30

New: a light overland travel utility and the `travel` modifier scope. You adjudicate at the table; this keeps a tally and adds up what the party carries.

- **Overland tab (GM only, after Locations, before GM Setup).** Shows the day and **Actions left X of Y**. Y is 3 plus the party's bonus actions (capped at +2). **Travel**, **Scout** and **Explore** each spend one action and add a line to a short log; **Undo last** takes back the latest; **New day…** asks first, gives the actions back and adds one to the day. **Mounted** and **Announce to players** (off by default; one short chat line per action) apply at once. Fights, encounters and talking cost no actions. Nothing is rolled: you roll the day's conditions yourself beforehand. There are no Travel, Scout or Explore controls anywhere for players.
- **Party modifiers (read only).** Each total with its sources (item or perk name and character), the cap, and why a source was not counted. The Scout precision ladder (0 direction only, 1 a named region or quadrant, 2 a named landmark or route) is plain help text; anything finer is your call.
- **`travel` modifier scope (Locations owns it).** Items (`ITEM-*`) and perks (`PERK-*`) can carry `travel.actions`, `travel.efficiency`, `scout.precision`, `explore.range` and `condition.mitigation` in the shared `ag-modifiers/0.1` block. `api.modifiers` (`contract: 'ag-modifier/1'`) is the owner check General Manager 0.88.0+ calls on import and before Apply. Targets, ranges, `applies` keys, stacking and counting rules: `docs/modifiers-schema.md`. Items count while on a player's character (equipment while equipped); `when: mounted` and items on a character's mount (Character Hub's `api.companions`, when active) count only while Mounted is on. `familiar_terrain` is your call and is never added.
- **For partners:** `api.overland.state()` and `api.overland.partyModifiers()` are read only and GM only (a player is refused in the API, not just hidden in the window). The state lives in a world setting owned by Locations.
- Help has a new **Overland travel** entry. Nothing stored changes for existing worlds; no migration. Tests are mocked Foundry; they do not open the real window.

## 0.36.1 — 2026-10-30

Fixed: dragging a location from the list onto the map sometimes showed the drag but placed nothing.

- **Drop is caught on the map itself.** The drop is now handled by a listener on the map canvas that runs before Foundry's own drop handling, so another module's drop handler can no longer swallow it. The old `dropCanvasData` hook stays as a fallback; whichever fires first places the pin and the other does nothing, so one drop is one pin. GM only; other drags are left alone.
- **Never silent.** A placement now says "Placed <location> on <scene>." A drop that cannot be placed (no scene open, unreadable drop, location not found, or any error) shows a warning or the error.
- **Placed pins are checked.** After Place on map or a drop, Locations waits for Foundry to draw the pin, pans to it when it is off screen, and if it cannot be seen it says why in plain words (not drawn, hidden, Map Notes turned off, zero size, empty picture, transparent) and logs the details to the console. A pin that looks fine gets the "Placed" note.
- Nothing stored changes; no migration. Tests are mocked Foundry; they do not drag on the real canvas.

## 0.36.0 — 2026-10-30

New: a pin in the Locations list shows where the party is. Fixed: Travel did nothing for players. Fixed: Beasts with `CRE-*` ids were dropped on import.

- **Your party is here.** A pin icon (tooltip and screen-reader text "Your party is here") now sits in a folder's header right after the count, before the arrow, when the place the GM marked Active is inside that folder. It is drawn on the nearest folder you can actually see: if the folder is folded it is on that folder, if an outer folder is folded it moves up to the outer one; a non-Region place with places nested under it shows it on its row when that row is closed. A place that is showing keeps its **Here now** badge. Players get it only for a place they can already see (a hidden place never shows a marker; an unidentified one is the generic row). The GM's Group by Region list has it too.
- **For partners (additive; `LIST_CONTRACT` unchanged):** `api.listModel` rows and folders carry `hereNow` and `containsHere` booleans so Character Hub's list can draw the same pin.
- **Travel works for players.** The Travel button under the name was wired inside the window's GM-only action handler, so a player's click was swallowed with no message. It now runs for everyone; the API still decides who may go where.
- **Travel never fails silently.** A refusal or failure shows a short warning ("That scene isn't available to you right now." / "That scene could not be opened right now." / "Wait for the current scene to finish loading, then try again."), and clicking Travel for the scene you are already viewing says so. After the switch, Travel checks the canvas really shows the scene. A scene Foundry's uuid lookup misses is found through the Scenes collection.
- **Fix: Beasts import.** A Beasts entry whose `sourceId` is a permanent creature id (`CRE-*`) is kept (as is `NPC-*`) instead of being dropped, so GM Beasts lists no longer come out empty. The unlinked-Actor picker matches Beasts by `CRE-*`/`NPC-*` too. Beasts stay GM only (never in a player view); People stay `NPC-*` only; any other id is still dropped. The content validator says "NPC-* or CRE-*".
- Nothing stored changes; no migration. Tests are mocked Foundry; they do not open the real window.

## 0.35.0 — 2026-10-29

Change: the **Travel** button sits directly under the location's name.

- **Placement.** In the GM editor and in the player view the button is now in the title block, right under the name. The old button in the editor's header row is gone, so there is exactly one in the view. Nothing appears when you have no scene to go to (no disabled placeholder). One scene: **Travel**. Several: **Travel to scene…**, which opens the same chooser as before.
- **Who sees it** is still the API's call (`travelScenes`): a GM for any linked scene that still exists; a player only for a Revealed location, a scene the GM ticked **Players can travel here** and published, and that the player may view. Hidden and Unidentified places show nothing. Unticked scenes are never named to players.
- The editor's button follows the saved location: linking a scene, or ticking *Players can travel here*, then **Save Changes** redraws it (a player's follows **Publish**). The right-click menus on pins and list rows and the API are unchanged. The Character Hub embed only lists places and opens Locations, so it has no title block and no Travel button.
- Nothing stored changes; no migration. Tests are mocked Foundry; they do not open the real window.

## 0.34.0 — 2026-10-29

New: `api.listModel(...)`, the Locations list as data for Character Hub.

- **`listModel({query, filters, sort, sortDesc, revealedOnly})`** returns what the window shows this user: the nested Region folders, the search, the same filter dropdowns (with counts) and sort options. A partner draws its own markup from it and opens a place with the existing `openLocation(ref)`. It is built by the same functions the window uses (`list-filter.mjs`, `region-groups.mjs`, `tree.mjs`), and the window now reads its filter list and its quest, material and node-template helpers from the same place (`FILTER_CONTROLS`, `listContext`), so the two lists cannot drift. Details in the README (`listModel`).
- **Permissions are the window's:** a GM gets the GM list; a player gets only published views (hidden places and every GM field are absent, unidentified places show their generic label and carry no id), search and name order only, and nothing while Player Access is off. Enforced in the API, not by the partner's buttons.
- **New hook** `ashen-gate-locations.listChanged` (no payload): a partner redraws when the list may have changed.
- **Embed:** the partner embed no longer draws its own **Open Locations** button (the host window already has one, so Character Hub showed it twice). Nothing else in the embed changed.
- Nothing stored changes; no migration. The window looks and behaves as before.
- Tests are mocked Foundry; they do not open the real window. `list-model-v0340.test.mjs` compares the model with the window's own HTML for search, filters and every sort.

## 0.33.0 — 2026-10-29

New: **Travel** to a location's linked scene, from a map pin, a list row or the location's header.

- **Right-click > Travel.** Right-click a location's Map Note or its row in the list and choose **Travel**; the location's header also has a **Travel** button (**Travel to scene…** when several scenes are linked, which opens a small chooser listing the scenes by name). It calls `Scene#view()` for you alone: no scene is activated, no one else moves. Foundry gives players no right-click menu on a Note, so the module draws its own small menu from a listener it adds to each of its pins when they are drawn; core's own handling of the click is left alone (a GM's right-click may still do what Foundry does with it, and the Travel menu appears beside that).
- **GM:** any linked scene that still exists. **Players:** only for a Revealed location they can read, and only scenes the GM ticks **Players can travel here** (new, per linked scene on *Visibility & map → Linked Scenes*, off by default) that the player's own client can view (the scene's Navigation is on, or they have Observer permission). The switch reaches players at **Publish**, as `travelScenes` (uuids only) in the player view. A scene a player cannot view is skipped and never named; Hidden and Unidentified locations never offer Travel. The API enforces this, not the buttons.
- **API:** `travelScenes(idOrPinKey)` → `[{uuid, name}]` and `travelToLocation(idOrPinKey, {sceneUuid})` → `{ok, reason?}` (README).
- **Data:** `travelSceneUuids` is additive: absent means none; always a subset of `sceneUuids`; kept by Save, Export, Import and a Manager update (an update that leaves it out keeps the world's). No migration.
- Tests use mocked Foundry; they check the rules, the HTML and the listener wiring, not the live canvas.
- Check in Forge: update Locations. As GM, link two scenes to a Revealed location (*Visibility & map → Linked Scenes*), tick *Players can travel here* on one, Save Changes, Publish. Right-click its pin, or its list row: **Travel to scene…** lists only what you may go to; pick one and only your view changes. Then as a player (or in a private window): the same right-click offers **Travel** for the ticked scene only if its Navigation is on or you have Observer permission on it; a Hidden or Unidentified place offers nothing.

## 0.32.2 — 2026-10-29

Fix: you can fold any folder in the list, even with a place open.

- **Any folder folds.** Click a Region header (Group by Region and the player list) or a folder arrow (Tree) to fold or unfold it, including the top-level folder and every folder that holds the place you have open. The open place stays open in the editor; its row is simply hidden inside the folded folder until you unfold it.
- **Picking a place arranges the folders, once.** The rule: when the open place changes (a row click, a Map Note or API open, a Tree/list switch, or the window opening on a place), every folder that does *not* hold it folds and the folders on its path unfold. After that your own clicks stick: saves, Publish and redraws never reopen a folder you folded. Opening the window with nothing open (it just shows the first row) does not fold anything. The folded state is still remembered per user in this browser.
- **Search.** A search or filter opens the folders that hold a match, as before, but you can fold one while searching; that lasts until you change the search text or filters and is not saved.
- **Players** get the same behaviour, built only from the places they can see; a hidden Region is never named. No data change and no migration.
- Tests use mocked Foundry; they check the logic and the HTML, not the live window.
- Check in Forge: update Locations. Group by Region: click a place inside *Fosstryn Frontier > Fosstryn*; the other Regions fold and its path opens. Click the *Fosstryn Frontier* header: it folds although the place is open (focus stays on the header). Edit and Save Changes: it stays folded. Click another place in a different Region: the first folds, the new path opens. Type a search, fold a header, change the search: it reopens. Repeat in Tree and as a player.

## 0.32.1 — 2026-10-29

Fix: the **Inside** list offers Regions only, and **Region** is a drop-down of your Regions.

- **Inside lists Regions only.** The Place card's *Inside* select (and *Move to…*, which now shares the same list) offers only places ticked *This is a Region (a folder)*, sorted by path (*Fosstryn Frontier › Fosstryn › The Muster*; the path is shown when two Regions share a name). Still excluded: the place itself and anything inside it. A place's current parent stays listed and selected even if it is not a Region, labelled *(not a Region)*, so opening a record never changes it; a deleted parent still shows as before. To put a place inside a non-Region, tick *This is a Region* on the container first.
- **Region is a drop-down.** The Content tab's *Region* offers *No region* and each Region's name once. A record's existing text that names no Region (for example *Eastern Mountains*) stays selected as *(custom)*. The stored value is still the plain name, so Group by Region, filters, search, imports and Manager are unchanged. Changing *Inside* to a Region fills *Region* with its name, but only if *Region* was empty or the old parent Region's name.
- No data change and no migration. Tree, list and the API still accept any parent id, including a non-Region one.
- Tests use mocked Foundry; they check the data and the HTML, not the live window.
- Check in Forge: update Locations. Open a place, Visibility & map tab: *Inside* lists only Regions (an existing non-Region parent shows *(not a Region)* and stays selected). Click *Move to…*: the same Regions. Content tab: *Region* is a drop-down; a record with free text shows it as *(custom)*. Change *Inside* to a Region and watch *Region* follow, then Save Changes.

## 0.32.0 — 2026-10-29

New: a GM-only **Beasts** block, unidentified pin labels that are always drawn, and nested Region headers in the list.

- **Beasts (GM only).** A new block beside People on the Content sub-tab: the creature Actors that may roam here. Drop an Actor on it, or choose one and click **Link**; each row has a note for you. It has no eye and no "Show section to players" switch because players never see it. The data layer enforces that: Beasts are kept off the published copy, the Player View pages, Player Preview, the player API and a player client's own reads, even if an entry's `visible` or `sections.beasts` is true. Both default to false. Export, Import, a Manager update, Archive and the normaliser keep `beasts` and `sections.beasts`; an update record that leaves them out keeps the world's.
- **Unidentified pin labels are always shown.** The label under an unidentified pin (for example "Abandoned Hamlet") is now drawn all the time, not only on hover, in both *Name under the pin* modes. It is read from the pin's player page, so pins already on the map change at once and nothing is written. Revealed pins behave as before (they follow *Name under the pin*). With *Keep pin art proportions* on and *show name* off, no label is drawn, as before.
- **Nested Region headers.** The list nests places under collapsible headers by Region ancestry: *Fosstryn Frontier* > *Fosstryn* > *The Muster*. For the GM this is **Group by Region** (the default view; Tree mode is unchanged); players get the same. Headers are buttons that fold and unfold (`aria-expanded`), show how many places are inside, and which are folded is remembered for each user in this browser. A search, or the open place, keeps its headers open. The arrow beside a header opens the Region itself. Places with no Region above them stay in the free-text Region groups.
- **Players never learn a hidden Region's name.** A player's list is built only from what they can see: a revealed Region says so (`isRegion` in its view); an unidentified place is a header only when a visible place is inside it, under its generic label; a visible place whose Region is hidden has no parent in its view, so it falls into the nearest visible ancestor's header (or the flat groups).
- Tests use mocked Foundry; they check the data and the HTML, not the live window or canvas.
- Check in Forge: update Locations. Beasts: open a location, Content sub-tab, link a creature in **Beasts**, Save Changes, then open **Player Preview** (nothing from Beasts). Pins: put an unidentified location's pin on a scene and look at the map without hovering. Headers: open the Locations list as GM (default Group by Region) and as a player, fold a Region and reopen the window.

## 0.31.0 — 2026-10-29

New: **Publish all changes…** (GM). One button to publish every location whose saved changes players do not see yet.

- At the top of the Locations list. It is disabled, with the reason, when nothing is waiting. It asks first ("Publish N locations?"), then publishes every revealed or unidentified location that has saved changes, in one step, exactly as Publish does for one.
- Hidden and archived locations are skipped. Nothing else changes: state, Active, who can see it, pins and Party Notes are left alone. Running it again publishes nothing.
- If the open editor has unsaved changes, it offers **Save and publish all changes** first (or Keep editing).
- API (GM only, rejected for anyone else): `publishAllLocations()` resolves `{published, ids}`.
- Tests use mocked Foundry; they check the logic and the HTML, not the live window.
- Check in Forge: update Locations. Edit and Save Changes on two revealed locations, then click **Publish all changes…** at the top of the list and confirm.

## 0.30.0 — 2026-10-28

New: **People** and **Shops** on a location. Links only; nothing is given to anyone, and nothing is shown to players until you say so.

- **People (GM).** A new **People** block in the Content sub-tab. Drop an NPC Actor (or a Journal about someone) on it, or choose one from the list and click **Link**. Each person has an eye (hidden from players by default), a *Name shown to players* and an optional short note, both yours: nothing is read from the Actor, so its stat block and notes can never reach a player. The block has the usual **Show section to players** switch, and players see edits after **Publish**, like Factions.
- **Suggestions from General Manager.** If your NPCs were imported by General Manager, People lists the ones whose record names this place, each with **Link <name>** (one click; nothing links by itself). A record that *places* the NPC here (`found_at`, `located_at`, `based_at` and the like, or a plain `location_id`) is listed first as "Its record places it here"; a record that only has a `related` link to this place is listed after as "Its record only mentions this place". Player characters, archived NPCs and Character Hub level-up backups are never suggested. Only NPC records General Manager imported can be suggested; a hand-made NPC is linked by drop or the list.
- **Re-import safe.** A link keeps the NPC record's permanent id beside the Actor's world link. If the Actor is deleted and imported again (a new world link), the row shows **Re-link to <name>**; one click points it at the new Actor, and **Save Changes** (then Publish) keeps it. Nothing is re-linked behind your back, and an id shared by two Actors is never guessed.
- **Players** get a **People** card with the visible names. Each name is a link that opens the Actor or Journal only if Foundry's own permission lets that player open it; otherwise just the name. The Journal page players open from a pin lists the names only.
- **Shops here (GM).** Content sub-tab, below the blocks. It lists the shops and services linked to this location in Ashen Gate | Utilities (a shop's place is set in the shop's editor), with who each is shown to. **Include places inside** adds shops linked to places inside this one. **Present…** asks *All players* or *Chosen players*; **Stop showing** (while shown) asks first; **Open** (while shown) opens the shop as players see it. They act at once and are badged *Applies now*; Utilities does the work and only the GM can use them.
- **Shops (players).** A location a player can see shows a **Shops** card with **Open shop** for each shop the GM has presented to that player at that place. It never lists a shop that is not shown to them and shows nothing when there is none. It follows Present and Stop showing without reopening the window. It needs Utilities 0.35.0 or later with *Shops on for players*, and only places revealed to everyone are matched (Utilities leaves a place's key off the shop for a Selected-players or unidentified place).
- Without Utilities, or with an older one, Locations works as before; the GM's Shops here card says to activate or update Utilities, and players see nothing.
- Storage and tools: People are part of a location (`npcs`, with `sections.npcs`), so Export / Import carry them, an update import that leaves them out keeps the world's, Archive keeps them, and records from before 0.30.0 simply have none. Hidden stays hidden through all of it.
- Tests use mocked Foundry and a mocked Utilities; they check the data, the HTML and the API calls, not the live windows.
- Check in Forge: update Locations and Utilities. See the README ("People and Shops") for the click-through.

## 0.29.0 — 2026-10-28

Changed: the Description block is easier to find and says what it is for.

- The editor's **Description** (Content sub-tab, first block by default) is taller (6 rows) and says "A few sentences on what this place looks and feels like." Help now explains it.
- Nothing about how Description works changed: the eye beside it decides whether players see it once the location is Revealed and Published, it is the first block by default and you can still move it, and it is in Export / Import as before. No new data fields.
- Tests use mocked Foundry; they check the data and HTML, not the live window.

## 0.28.0 — 2026-10-28

New: **Everyone else sees it as unidentified**, a per-location option for Selected-players locations (GM).

- In **Who Can See It**, with **Selected players** chosen, tick **Everyone else sees it as unidentified**. Players you did not pick then see an unidentified marker at the same spot (the generic unidentified label and pin art) instead of nothing, and cannot open the real page. The players you picked are unchanged: real name, art, pin and page. Unticked (the default), the others still see nothing, exactly as before.
- How it works: a second, generic page in *Locations (Player View)* that only the non-selected players can open (and any player created later), and a second Map Note beside the real one, at the same position and size, bound to that page. Selected players cannot open that page, so Foundry hides the second pin from them. The page and pin carry only the unidentified label and an unrelated random key: no name, description, teaser, id or pin key.
- You see both pins on the scene. The second one's label starts with "Unidentified view:" on your screen only.
- The second pin follows the real one when you move it, and is removed when you untick the option, switch back to Everyone, set the location Hidden, archive it (it returns on Restore) or delete it. Hidden always wins: a Hidden location shows nobody anything. Changing who is selected moves the second pin with it. A pin you resized by hand keeps its size; Map Notes without this module's flags are never touched.
- Players: a player who is not selected sees only "Unknown location" (or your label) in their Locations list; the real entry never appears for them, in the window or in the API.
- GM API: `setAudience(id, {othersUnidentified})` (boolean, GM only); `getAudience` returns `othersUnidentified`. Export / Import carry it (an update import keeps the world's value). Records from before 0.28.0 read as off and are not rewritten.
- Limit: Foundry sends every Map Note to every player's client and hides the ones whose page they cannot open. As with Selected-players pins since 1.8.0, the real Note's position, art path and random pin key are therefore readable in its data; the real name, text and content never are.
- Tests use mocked Foundry documents and permissions. They check the data, ownership and sync, not Foundry's live per-user hiding of Notes, which needs a check in a Forge world with two player accounts.

## 0.27.3 — 2026-10-28

Fixed: clicking a location in the list no longer scrolls the list back to the top.

- The list (flat, grouped and Tree) keeps its scroll position when the window redraws: selecting a location, opening or closing a folder or group, Tree / List, filters and search, Select mode, Archived, and saving. Before, only the right-hand details kept their place.
- If the selected location is out of sight (opened from a pin or Show to Players, or a new location), the list scrolls just far enough to show it. Clicking a row you can already see moves nothing.
- A newly selected location starts at the top of its details; redrawing the same location (a save, a toggle) and switching editor tabs keep each tab's scroll.
- Keyboard focus stays on the same control after a redraw (the row you clicked, the Tree toggle, a tab, a field with its cursor).
- Tests use mocked DOM objects; they check the logic, not the real Foundry window.

## 0.27.2 — 2026-10-28

Changed: players no longer see the threat level on the Locations list; they see it on the location itself, labelled.

- The list rows (flat, grouped, Tree and search results) show no threat badge for players. The GM's list is unchanged.
- In a location's details the threat now reads **Threat Level:** followed by the badge. The Journal page players open from a pin says "Threat Level: Hot" in the same way. The GM's *Player preview* shows the same as players.
- Nothing about who can see a threat changed: if the threat is hidden from players it stays hidden.
- Tests use mocked Foundry; they check the HTML, not the live window.

## 0.27.1 — 2026-10-28

Changed: a location with **Keep pin art proportions** on no longer draws its name under the pin, so wide art that already reads as a banner is not labelled twice.

- Applies in both *Name under the pin* modes (*Only when hovering* and *Always shown*), for GM and players. The pin art, click, drag and hover are unchanged.
- **Existing locations that already have Keep pin art proportions ticked (0.27.0) lose their label under the pin after this update.** That is intended.
- To bring the name back for one location, tick the new **Show the name under the pin** (*Visibility & map*, beside *Keep pin art proportions*; it only appears while that is on; hint: "The wide art usually carries the name, so it is hidden by default."), then **Save Changes**. It is off by default, saved with the location, included in Export / Import (an update import that leaves it out keeps your value), and needs no Publish.
- Only the drawn label is hidden. The Note's text and label data are not changed, so what players may read, and the Selected-players rule, stay as they were. Pins with Keep proportions off are unchanged.
- New: **Banner width** (*Visibility & map*, below Pin size; only while Keep pin art proportions is on). A number box and a slider, kept in step, 48 to 1024 px in steps of 8; empty means off, so *Pin size* is the height as in 0.27.0. With a width set the pin is that many canvas pixels wide and the height follows the image (the 4:1 / 1:4 limit still applies; the width is still the frame width). *Pin size* is greyed with "Using Banner width" while a width is set, and "Draws about 320 x 80" shows the result once the image has loaded. Saved with the location, in Export / Import (an update import that leaves it out keeps your value), no Publish needed; placed pins update on Save. If you change a placed pin's size in Foundry's own Note settings, that pin ignores the width and uses your size as its height. The name (when shown) is placed from the drawn rectangle.
- Tests use mocked Foundry; they check the flags, the hooks and the saved data, not the real canvas drawing.

## 0.27.0 — 2026-10-28

New: **Keep pin art proportions**, a tick box per location, so wide art (a district banner, say) is no longer squashed into a square.

- Open a location, **Visibility & map**, and tick **Keep pin art proportions** next to *Pin size*, then **Save Changes**. That location's pin is drawn wider or taller to match its image. *Pin size* sets the height; the width follows the picture, up to 4 times the height. A taller picture is limited the same way (width at least a quarter of the height). A more extreme image is shown whole inside that limit rather than stretched.
- The frame, shaded backing and *Image only* look follow the new shape. Click, hover, drag and double-click work across the whole pin. The name under the pin keeps its place (below by default, using the pin height) and the *Name distance* setting still applies; with a Left or Right name it clears the wider edge.
- Off by default, so no existing pin changes. Untick and Save to go back to the square. It applies to whichever image the pin shows (revealed, unidentified, hidden, archived), needs no Publish, and is not inherited: places inside a Region and the Region's *Default pin* settings are unchanged.
- Saved with the location and included in Export / Import (an update import that leaves it out keeps your value). Players never get the setting, only the drawn pin; the player view and published content are unchanged.
- Foundry's drag-select box still treats a pin as its square; clicking and dragging the pin itself use the full shape.
- Tests use mocked Foundry and PIXI. They check the maths, the saved data and the hooks, not the real canvas drawing.

## 0.26.0 — 2026-10-28

New: **select several locations, then Archive or Delete them together** (GM only). Built for trimming the world after Manager brought in places you moved to the reserve pack.

- **Select** (toolbar) shows a tick box on every row. **Select all N shown** takes whatever the list shows now, so narrow it first with the **Region** filter, the other Filters, the search box, or the new **Id starts with** box (for example `LOC-FRONTIER-`; the only place an id is typed). The bar above the list counts *selected* and *shown*.
- **Archive…** shows exactly which locations it will archive, then takes them off the list and out of players' sight (as if Hidden). Nothing is lost: content, state, audience, Party Notes and map pins are kept; the pins stay on the scene for you and are closed to players. **Undo** appears for 30 seconds. **Archived (n)** (toolbar) lists them; tick some and **Restore…** them with the state they had (none becomes active).
- **Delete…** is permanent: a preview, a one-click **JSON backup** of exactly those locations (the same file Export writes; Import brings them back), then **Delete N locations** (red, Cancel is the default). A location with places inside it can only be deleted together with them; the window offers to add them. Map Notes this module placed are removed; Notes whose image or size you changed by hand are kept and listed. Party Notes stay stored and return if the same id is imported again.
- **Imports:** an archived location stays archived when it is imported again (an `update` import still refreshes its definition; a package can never archive or restore anything). Manager's refresh can restore with `importLocations(records, {mode, unarchive: true})`; nothing in Manager calls that today. A *deleted* location is created again by any pack Manager imports that still contains it, so use Archive for places you want to keep out.
- General Manager's sync can call `archiveLocations(ids, {source: 'ashen-gate-manager', reason})` → `{archived, alreadyArchived, skipped: [{id, reason}]}` and `restoreLocations(ids, {source})`. A call from a source other than the window skips a location whose places inside are not in the same list, with reason `has-children`; Party Notes, state and pins are kept.
- Unsaved edits: archiving or deleting the location open in the editor asks first (Keep editing is the default).
- API (GM only, refused for players in the API itself): `previewBulk`, `archiveLocations`, `restoreLocations`, `deleteLocations`, `idsWithPrefix`, `countArchived`, `listLocations({archived})`, `exportPackage({ids})`, `importLocations(…, {unarchive})`. Archived locations are left out of the default `listLocations`, `activeLocations`, `childrenOf`, `locationsForQuest`, `locationsWithMaterial` and `nodesForMaterial`. The one-at-a-time **Delete location** button in the editor is unchanged.
- Tests use mocked Foundry; they do not render the real window. Nothing saved is rewritten: existing records simply have no `archived` flag.

## 0.25.1 — 2026-10-28

Changed: the GM **Locations** button now sits in the **Scenes** sidebar instead of the Items sidebar.

- As GM, open the Scenes tab: **Locations** is in the Ashen Gate shelf above the search bar. The Items sidebar no longer shows it (General Manager's button stays there).
- Players are unaffected: the player-facing Locations button in the Actors sidebar (Player Access) is unchanged, and players never see a button in Scenes.
- Nothing saved changes. Tests use mocked Foundry; they do not render the real sidebar.

## 0.25.0 — 2026-10-28

New: **Default pin for places inside this one** (Region-level pin art).

- In the editor, **Visibility & map → Unidentified Marker & Pin**, any place has *Default pin image (revealed)*, *Default pin image (hidden / unidentified)* and *Default pin size*. Every place inside it, at any depth, uses them when it has none of its own. Order: the place's own value, then the nearest place above it that sets one (each of the three is looked up separately), then GM Setup's *Default unidentified pin image*, then Foundry's built-in icons. A place's own value is never changed.
- The empty boxes now show what the place would use (including what it inherits). Draft and **Save Changes** as before, with the usual *Unsaved changes* guard.
- Placed pins refresh when you save, like any other pin change. A Note whose image or size you changed by hand in Foundry's Note settings is left alone, as before.
- GM only: saved with the location, not published, never in a player view or page. Players still get just the pin image on the Note they already see. Old locations simply have no default (no migration, nothing rewritten). Export and import round-trip it; an update import that leaves it out keeps the world's value.
- API: GM `effectivePin(idOrPinKey)` returns the resolved image, hidden image and size and where each came from. A missing parent or a parent loop ends the lookup without hanging.
- Tests use mocked Foundry; they do not render the canvas or the editor in a real browser.

## 0.24.1 — 2026-10-28

New: **Name distance from the pin** (GM Setup → Map Pins), for the name under a map pin.

- Whole pixels, −40 to 40, default 0 (Foundry's own position, so nothing changes until you set it). **Negative numbers move the name closer to the pin.** Foundry leaves a 12 px gap between the pin's edge and the label's box, and the label box itself has room above the letters (line spacing plus the outline), so the visible gap is larger than 12 px; **−8 is a good starting value**, then adjust. The name never goes past the pin's edge.
- Works with Pin look *Image only*, any icon size and any text anchor, in both *Always shown* and *Only when hovering*. Display only: the Note's own text anchor and settings are never written, and the position is recalculated from Foundry's rule on every refresh, so it does not drift.
- Tests use mocked Foundry; they do not render the canvas.

## 0.24.0 — 2026-10-28

New: **Active locations**, where the party is now.

- **Editor head: Active / Not active** (GM). One click, applies at once: no Save, no Publish, and it never touches unsaved edits. Several locations can be active (a Region being active implies nothing for the places inside it). New and existing locations start Not active; an import never switches one on.
- **Players** see a *Here now* badge on an active place they can see, in their list (active places come first) and in the viewer, and get "The party is now at <name>." (an Unidentified place uses its unidentified label; a Selected-players place goes only to those players). Hidden places are never shown or counted.
- **A Hidden location** asks **Reveal and make active?** first; it is never revealed silently. Making a place Hidden again clears Active.
- **GM list:** an *Active* badge on rows and **Filters → Status → Active (n)**.
- **For other modules:** `setLocationActive(ref, bool)` (GM), `activeLocations()`, `isLocationActive(ref)` and the hook `ashen-gate-locations.activeChanged`, fired on every client with `{keys, added, removed}`. See the README API table. The Profession Ledger reads a place's gathering nodes with `resourcesAt(key)`.
- Active is live state like Revealed, stored on the location and carried in the player view, not part of the published content. No migration: locations without it read Not active. Tests use mocked Foundry.

## 0.23.0 — 2026-10-28

New: **Show to Players**. The GM opens a location in everyone else's Locations window.

- **Where:** the location editor's head, beside Place on Scene (GM only, shown for saved locations). Press **Show to Players**: every other connected client who may see that location gets its Locations window opened on it, like Foundry's own Show to Players for journals. You get "Shown to N players", or a note that nobody who can see it is connected.
- **Who sees what:** Revealed and Unidentified locations only (an unidentified one opens its unidentified card and label, never the name); a Selected-players location goes only to those players. A **Hidden** location asks **Reveal and show** first and is never revealed silently. Each player's client checks again with the module's own player view and opens nothing if it would not show them the location.
- **On the player's side:** the one window switches to the location (no second window) and comes to the front. It does not take keyboard focus from a field the player is typing in, and a player with unsaved Party Notes is not interrupted (they get "The GM is showing …"). The same location shown twice within a second opens once.
- **GM Setup → Show to Players:** "Players' windows open automatically when the GM shows a location" (on by default). Off: players get only the notification.
- Uses the module's existing socket (the same channel as Party Notes and Share with…); the message carries only the location's pin key. Only a GM's message is accepted. No world data is written, so there is no migration. New API: `showToPlayers(ref)` (GM).
- Tests use mocked Foundry; they do not prove the real socket or window.

## 0.22.2 — 2026-10-28

New: **Wrap the name after (characters)** for the name under a map pin.

- **GM Setup → Map Pins → Wrap the name after (characters):** a whole number, 6 to 60, or 0 for no wrapping (the default, so nothing changes until you set it). Longer names break between words, centred under the pin; a single word longer than the limit is cut. Saved with **Save Changes** and applied on every screen at once; set it back to 0 and the name is one line again.
- **Name under the pin** is now a choice, **Always shown** or **Only when hovering** (Foundry's own behaviour, the default for a fresh world), instead of a checkbox. A world that had the old box ticked reads as Always shown, and unticked as Only when hovering; the old saved value is kept, not rewritten. **Name size, outline and Wrap apply in both modes** whenever a pin's name is shown, so with *Only when hovering* the hover label is now also drawn at the Name size (default 14) rather than Foundry's 32; set the pin's own Font Size to override.
- Only the label drawn on the map is wrapped. The location's name and the Note's own text are never changed or written. The unidentified label wraps the same way, and a hidden pin still shows no name.
- Tests use mocked Foundry; they do not render the canvas.

## 0.22.1 — 2026-10-28

Player Preview shows only the card for the location's current state.

- **Before:** it always showed both Unidentified and Revealed, which read as noise. **Now:** one card, for the state the location is in (Hidden shows "Hidden: players see nothing.", and says its map pins are invisible to them when the location is placeable). Selected-players locations show the same view and the same list of who sees it, as before.
- **Also show the other states** (a checkbox at the bottom of the preview, off by default) shows the other states' cards as before, with **(current)** on the current one. It changes in place without reopening the dialog, and Locations remembers your choice on this computer.
- Display only: what players actually see is unchanged, and nothing is saved by previewing. Tests use mocked Foundry. Check in Forge: Locations > open a location > Player Preview.

## 0.22.0 — 2026-10-28

New: **Name size** for the name under a map pin.

- **GM Setup → Map Pins → Name size (pixels):** 8 to 48, default 14, saved with **Save Changes** and applied on every screen at once. It sets the pin name's size when *Show the name under the pin* is on; the outline and shadow scale with it so a small name stays readable. Before, the name used Foundry's Note default of 32.
- **Per pin:** activate the Notes layer, right-click or double-click the note, and set **Font Size** in its configuration. A Font Size other than Foundry's default 32 overrides the module setting for that pin.
- Display only: no Note is written and nothing needs migrating. Pin look and Show the name work as before.
- Tests use mocked Foundry; they do not render the canvas.

## 0.21.0 — 2026-10-28

New: **Pin look**. Map pins from Locations can be drawn as just their image, with the name under them.

- **GM Setup → Map Pins → Pin look:** *Framed (Foundry default)* (as before, and the default) or *Image only*, which hides Foundry's square and shaded backing around the pin image. While you hover or select an Image-only pin the frame comes back, so you can see what you are about to drag. Pins stay clickable and draggable, and double-click still opens the location.
- **Show the name under the pin:** keeps the pin's name visible instead of only on hover, with a heavier outline and a soft shadow so it reads on a busy map. A hidden pin never shows a name, an unidentified pin shows only its unidentified label, and a Selected-players pin shows its page name only to the players who can see it, exactly as before.
- Both are world settings saved with **Save Changes**, and apply on every player's screen at once. They touch only pins placed from Locations (Notes carrying a location pin key); other Map Notes are not changed.
- No change to saved data and no migration: nothing on the map is rewritten, a pin's own image, size and text anchor keep working, and switching back restores the framed look.
- Tests use mocked Foundry; they do not render the canvas. Check in Forge: see the click-steps in the pull request.

## 0.20.7 — 2026-10-26

Keyboard and narrow-window fixes (shared kit 2.4.0).

- **What players see** (Hidden / Unidentified / Revealed) is now a group of pressed buttons, not a radio group: each choice saves, asks and publishes, so the arrow keys must not step through it. Tab to a button and press Enter or Space, as before.
- **A narrow window no longer scrolls a list inside the page.** When the list and the editor stack, the list takes its natural height and the window scrolls once. Side by side (wider windows) the list and the editor keep their own scroll.
- **Stacked list and editor: picking a row brings the editor into view.** In a narrow window, picking a row (or creating a new one) scrolls to the editor and moves focus to its heading, and a **Back to list** button at its top (shown only while stacked) scrolls back to the selected row and focuses it. Wide windows are unchanged; scrolling is instant under reduced motion.
- **Tab rows that scroll sideways now show it.** When tabs are cut off at the edge of a narrow window, that edge fades out, and the selected tab is scrolled into view when the window opens (before, the last tabs, such as GM Setup, could be hidden with no sign that more existed). Arrow keys and Tab bring a hidden tab into view. Nothing animates.
- No change to saved data. Check in Forge: open Locations > a location. Make the window narrow (about 600 px or less): the place list is full length with no scroll box of its own, and one scroll bar moves the whole page. In GM Setup or Locations, narrow the window until a tab is cut off: its edge fades.

## 0.20.6 — 2026-10-26

Fix: in Tree view, places nested four or five levels deep had their names squeezed to a few letters per line.

- **Why:** each level indented 12px and the badge and counts stayed beside the name, so at depth four (Overworld › Frontier › Town › Muster › Guildhall) the name was 25 to 66px wide and broke mid-word ("[TEST] / Mus / ter"). From the third level down the indent is smaller, and the badge and counts drop under the name when the row is tight. Measured in a headless browser with that five-level example: every name is one line, 103 to 157px wide.
- Presentation only: no saved data changes. Check in Forge: Locations > Tree with places five levels deep; every name reads on one line.

## 0.20.5 — 2026-10-26

Internal: the **Ashen Gate / Locations** Journal folder is now found or created with the shared race-safe folder helper, so Locations and another Ashen Gate module starting at the same moment cannot make two **Ashen Gate** folders. Nothing moves and no saved data changes.

## 0.20.4 — 2026-10-26

Locations ignores Manager bulk writes (Sync, Import) while they run and redraws once when they finish. No change to saved data.

## 0.20.3 — 2026-10-24

- Shared UI kit 2.3.0 (id helpers and the record picker, used by Quest Log first). No change to how this module looks or works.
- Saved data: no change; no migration.

## 0.20.2 — 2026-10-24

**Canonical ids and machine tokens are no longer shown.** Nobody sees `LOC-*`, `MAT-*`, `NODE-*` or `QUEST-*` text in Locations any more, GM included. Status words from other modules (such as `reveal_gated`) are shown as plain words ("Reveal gated") in the GM's quest and material pickers; players never see them.

- The editor's ID line is now a **Details** fold under the place's name, with **Copy id**. It is the only place an id appears.
- A material on a gathering node is picked **by name** from a list (it was a text box that showed `MAT-*`). A saved material the world no longer has reads "Unknown material".
- A quest, place, scene, material or node template that can no longer be found reads "Unknown quest", "Deleted location", "Linked scene (missing)", "Unknown material" or "This node template no longer exists" instead of its id. Error and notice messages name places by their name (or say "No location found with that reference.").
- A node with no name and a material shows "Resource" to players instead of the material id. Search by id still matches; it just is not displayed.
- Saved data, ids, API calls and export files: unchanged. No migration.

## 0.20.1 — 2026-10-23

QA pass at sandbox volume (about 110 places across the main and sandbox packs, 100+ gathering entries).

- **Fixed:** gathering entries that refer to a Profession Ledger node template carry no skill or name of their own, so the GM list's **search**, **Profession** filter and **Group by Gathering profession** found none of them (every entry in the sandbox sites is such a reference). The list now reads the template's activity and name (a copy used for the list only; nothing is saved). Without the Ledger the list behaves as before.
- **Group by Reveal status** (Hidden, Unidentified, Revealed) in the list's Filters row, to see at a glance what is still hidden.
- **Checked, no change needed:** the S01 and S10 Location files import with no errors or skips (59 places, 106 gathering entries; with the main pack's L01 and L02 first, every parent resolves); the list, tree, search and filters stay fast at this size. Saved data: unchanged. No migration.

## 0.20.0 — 2026-10-22

**Routes retired.** Routes were finicky in play, so they are gone. A road, river or pass is now just a location whose **Type** is *Route*: a container for hazards, loot, gathering resources and roll tables. It is not linked to other locations (plain parent/child, no ends, nothing drawn on the map). When the party travels, the GM rules and rolls.

- **Removed:** the Routes tab (GM and players), the route editor and cards, legs and hazard chance, journeys (Start / Next leg / Pause / Resume / End journey), the Travel tracker window and its Token-controls button, Foraging/Navigation checks, night watches and pace, the journey-driven party marker, route map drawings, the journey strip in the Character Hub embed, and GM Setup's leg length. Their API calls are gone too (see the README).
- **New on every location** (*Content* sub-tab): **Hazards** (name, note, optional Roll Table; **Add hazard…**, **Edit…**, **Remove**, **Open table**, **Roll**) and **Roll Tables** (link or drop a table; **Roll** draws it to chat, GM only). Both are GM only until you show an entry with its 👁; players see a shown entry after **Publish**, while the place is revealed, and never a hazard's table. Enforced in the API as well as hidden in the window.
- **Type** suggests *Route* (and the types already in use); any text is still allowed.
- **What to do with old routes:** nothing is deleted. Your routes, route ids and journey stay in the world, untouched and unused. **GM Setup → Developer Tools → Convert routes to locations…** (shown only while the world has stored routes) previews, then makes one Hidden *Route* location per route, with a new `LOC-*` id, inside the start location's parent (or inside the start location at the top level), the old hazard table as a GM-only roll table and a GM-only hazard with the route's GM notes. It never converts a route twice and never changes the stored route. Leftovers you can delete by hand if you like: the *Locations (Routes)* Journal, the party marker Map Note (it now opens nothing) and any route drawing.
- **Import/export:** locations carry `hazards` and `rollTables` (ids kept; `roll_tables` is read too). A Route record no longer fails a file: it is skipped with "Routes are retired; make a location with type Route instead." and the file's locations still import. Export no longer writes Route records.
- Saved data: additive (`hazards`, `rollTables`, `convertedFromRoute`; older locations read with none). The route settings are no longer registered; their stored values stay. No migration.

## 0.19.0 — 2026-10-22

UI cleanup from the October UI audit (no new mechanics).

- **Location editor sub-tabs:** **Content** (type, region, threat, image and the blocks), **Visibility & map** (*Who Can See It*, *Place*, *Unidentified Marker & Pin*, *Linked Scenes*) and **Party Notes**, under one footer. Switching keeps unsaved edits and is remembered per user. The image is a thumbnail beside its field. **Place on Scene** moved from the footer to the editor head, next to **Move to…** and **Delete location**.
- **Applies now:** *Who Can See It* (locations and routes), *Map Drawing* and *Journey* carry an **Applies now** badge; everything else waits for **Save Changes**.
- **Save first, never silently:** Place on Scene, a location or route state change, Start journey, Link selected drawing and Draw for me now ask **Save and …** / **Keep editing** when there are unsaved edits. Discard questions use the shared guard (Keep editing is the default).
- **Toolbar:** one row (search · **Filters (n)** · **Tree** · count · Import… · Export · New location). The filters, Sort, Group by and *Show representative-only too* open in a second row from **Filters**; it remembers whether it was open. **Import…** is a real button.
- **Gathering nodes:** each node is one summary row (name, skill, tier, DC, status, Mark exhausted/Restore, tools); materials, availability, note and Exotic materials sit in an **Edit node** fold (open for a node you just added). **Add node…** asks *From template* or *Custom* (straight to Custom without the Profession Ledger).
- **Routes:** the route editor has **Route** and **Journey** sub-tabs; the journey banner's **Open** goes to Journey. The unknown-path switch reads "Show "Unknown path" from the visible end" with the rest as a hint.
- **Players** always see the **Routes** tab (an empty state until a route is revealed), so the tab bar no longer changes mid-session. Party Notes buttons read **Save Party Notes** / **Cancel notes edit**.
- **Keyboard and screen readers:** place, quest, document, crumb and route-end links are real buttons; status icons (state, Region, representative-only, selected players, unpublished, route state, broken endpoint) carry text; tab rows use arrow keys; repeated entry tools name their entry ("Remove [TEST] Faction A"); the Travel tracker strip names its hazard legs and marks them with an icon; hazard cards no longer re-announce as alerts; search waits for a pause in typing.
- **Confirmations:** Delete location, Delete route, Clear Party Notes and End journey default to Cancel; Hidden → Unidentified asks first (**Make unidentified**); hazard **Dismiss** says players never learn of it.
- **Smaller fixes:** long switch labels wrap instead of clipping; in-card empty text is a hint line; kit meter for the tracker's long-route bar and the Character Hub embed; kit search box and empty states in the embed; kit card heads and form grid; Travel tracker footer puts End journey on the left; Help is grouped by topic; the Items sidebar launcher is called **Locations**; "Quest Manager" reads "Quest Log" in Locations' messages; Developer Tools says it runs at once.
- Saved data: unchanged. No migration. Linked Scenes keeps its place in a location's stored block order (it is GM-only and never shown to players).

## 0.18.1 — 2026-10-22

- Shared UI kit 2.2 (no visible change).

## 0.18.0 — 2026-10-22

- Version renumbered from 1.18.0 to 0.18.0. Foundry will not offer this as an update because the number is lower: uninstall and reinstall Locations from its manifest URL (`https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-locations/module.json`); your world data is kept (it lives in the world, not the module).
- No other change: 0.18.0 is the same code as 1.18.0. The entries below keep their old 1.x numbers.
- Other Ashen Gate modules detect Locations features by its API, not its version number, so they keep working with 0.18.0 (General Manager 0.46.0 stopped comparing Locations versions in its Pre-session check).
- Saved data: unchanged. No migration.

## 1.18.0 — 2026-10-22

- **Node templates (Profession Ledger 0.25.0+):** under *Gathering Resources*, choose a node template (grouped by activity) and click **Add node**. The entry stores only a reference (`nodeId: 'NODE-…'`) plus what belongs to the place: its name here, tier (inside the template's range), DC, whether players see the DC, finite, available and a note. Leave a field blank / on *Template* to use the template's value. The template's name, activity, tier range and materials are shown read only; **Gathering Nodes** / **Open in Ledger** opens the Ledger's Gathering Nodes tab to edit them.
- A template that has been deleted never breaks the Location: the entry shows "Node template NODE-… no longer exists" and keeps its data. Without the Ledger (or if it refuses the GM-only call) the editor shows the custom-node entry as before, with a note.
- **Players** see a referenced node in the Ledger's player shape (`templates.playerView`): name, activity, tier, the first common/rare material and quantity, finite and play state. Never chances, Exotic candidates, the template's note or a DC that is not shown. The player page is rebuilt from the template whenever Locations writes it (Save, Publish, exhaust).
- **Hunting:** "Skinning & Harvesting" and "Hunting/Skinning" read as *Hunting* everywhere in Locations (skill list, editor, cards, player pages). Stored values are migrated on read; a record is only rewritten when you next save it. Imports are not rewritten.
- Import/export and General Manager's hand-off carry `nodeId` entries unchanged; `scripts/validate-content.mjs` checks them (a NODE-* id, no inline materials on a reference).
- Saved data: additive. Entries without `nodeId` read exactly as before. No migration.

## 1.17.4 — 2026-10-21

- Character Hub level-up backups (the GM-only "<Name> - level X" copies) no longer appear in the night-watch list, with or without a Primary Party, and the API refuses one as a watch. Players never see a backup's name in the watch order.
- Saved data: no change. No migration.

## 1.17.3 — 2026-10-21

- **Loot & Rewards and Resources** use the shared item-drop helper (`ag-item-drop/1`, same file as Quest Log). A folder now says "Drop items one at a time.", a journal or Actor says "Drop an item.", and a missing item says so. Before, these drops did nothing.
- A dropped loot Item also stores its permanent id (`itemId`) when it has one. Loot is still only a link: nothing is created, copied or given.
- Notes, faction and detail drops still accept any document they did before, and now warn when the document is missing instead of doing nothing.
- No saved-data migration: `itemId` is optional; older loot entries read as `null`.

## 1.17.2 — 2026-10-21

- Repo check only: the Player Preview window (a custom dialog with the kit classes) is marked as allowed for the stricter UI lint.
- No behaviour or saved-data changes.

## 1.17.1 — 2026-10-21

- Shared UI kit 2.1.0 and dialog helper: choice dialogs follow the Ashen Gate look (Cancel on the left, the choices on the right); red buttons, badges and grey text on selected or striped rows are easier to read in every skin (at least 4.5:1); a hidden empty state stays hidden; disabled list rows keep readable text.
- Deleting a route that has a map drawing asks in the shared choice dialog: Cancel, **Delete route, keep drawing** or **Delete route and drawing** (both red). Same results as before.
- Screen-reader labels use the kit helper (no local copy).
- No behaviour or saved-data changes.

## 1.17.0 — 2026-10-21

- **UI standard look** (same layout): header reads *Ashen Gate | Locations* with the version and Help on the right; tabs scroll sideways on narrow windows, GM Setup last and marked GM.
- **Toolbar:** search, filters (inline), count, then Import / Export and a plain **New location** on the right. Tree is a toggle chip.
- **Lists:** compact kit rows (no double padding); groups still fold and show counts. Threat badges use the kit colours; Deadly is a solid red fill.
- **Editors:** Cancel bottom-left, Save Changes bottom-right (the only gold button). **Delete location** / **Delete route** moved to the top of the editor, away from Cancel. Marker state and route discovery are segmented controls.
- **GM Setup:** settings only, one **Save Changes** for Player Access, Unidentified Pins and the default leg length (Player Access no longer saves the moment you tick it). Cancel puts the fields back. Import/Export moved to the Locations toolbar; Developer Tools is a collapsed section at the end.
- **Travel tracker:** same header style; the night-watch table is a striped kit table; opacity slider unchanged. A disabled Roll button says why under it.
- Foundry tooltips replace native hover text; icon-only buttons have labels. Comfortable size (General Manager → My Appearance) opens the windows 1.2× larger. No saved-data, setting or flag changes.

## 1.16.1 — 2026-10-21

- Confirmations name the action (no more Yes/No), Help opens with a Close button, dialogs follow the Ashen Gate look; test wording removed from player views.
- Delete location, Delete route, Clear Party Notes and discarding unsaved changes show a red action button; Abort journey now reads End journey. Move to… and Share with… use the shared form dialog.

## 1.16.0 — 2026-10-21

- Shared UI kit 2.0.0: rounded compact look for shared parts, Comfortable size option (General Manager → My Appearance), shared dialog helper.

## 1.15.2 — 2026-10-21

- **Fix: routes can no longer end up with 0 km or endless legs.** Distances and leg lengths are kept to 0.01 km; a value that rounds to 0 (e.g. 0.004) is now refused with a clear message in the route editor, `saveRoute` and Route import (it used to be saved as 0, and a 0 leg gave Infinity legs). The GM Setup default leg length is checked the same way. Existing routes are unchanged.
- **Fix: night watches take only characters.** `travel.setBehaviours` refuses an NPC or any Actor that isn't one of the characters the GM can put on watch (the Primary Party's characters, else every character Actor). Someone already on a watch can stay or be taken off. The watch panel is unchanged.
- Docs: corrected API comments (`getJourney` player shape, `travel.state()`, behaviour panels now ship). No saved-data change, no migration.

## 1.15.1 — 2026-10-20

- Test fix only: a Travel tracker test could fail at random when a generated pin or route key contained "25". No change to the module's behaviour or saved data.

## 1.15.0 — 2026-10-20

- **Travel behaviours in the Travel tracker, tracking only.** Three collapsible panels for the current journey, each with a **Track on this journey** switch (all on by default). Nothing is automated: no effect on rolls, the hazard chance, legs, supplies or rest.
  - **Pace:** Slow / Normal / Fast, chosen by the GM; players see the current pace.
  - **Night watches:** the GM ticks characters for the first, second and third watch; players see the watch order.
  - **Foraging and navigation** (GM only): a skill for each (Survival by default, the GM can change it) and **Foraging check** / **Navigation check** buttons that open **Utilities → Rolls** with the check filled in (Group result, the party ticked; change anything, then Start Rolls). Needs Ashen Gate Utilities 0.13.0+ (`api.rolls.open`); without it the panel is hidden.
- **API (`travel`, GM only):** `getBehaviours()`, `setBehaviours(patch)`, `openCheck('forage'|'navigate')`, plus `checksAvailable()`. Players' `travel.state()` may carry `behaviours: {pace?, watch?}`. Every write is rejected for players in the API.
- **Extension point:** behaviour panels can now handle their own controls (`act(action, {isGM, el})` with `data-travel` / `data-travel-change="bh:<id>:<action>"`); a `'gm'` panel's actions are refused for players.
- Saved data: additive only (`behaviours` on the journey; pace and watch names on the players' progress page). Old journeys read with the defaults. No migration. Stored shape: `docs/routes-schema.md`.

## 1.14.0 — 2026-10-20

- **Travel tracker:** a small pop-out window (about 320 × 420, resizable) to keep open over the map while travelling. Open it from the new **person-hiking** button in the Token controls (left of the map) or **Travel tracker** on a journey in Locations → Routes.
  - **GM:** route name, From → To, a progress strip with a marker per leg (current leg highlighted, hazard legs outlined), "Leg 3 of 8, 15 of 40 km", the hazard chance and safe legs in a row, a big **Roll next leg**, the hazard card (**Reroll / Dismiss / Share to players**), **Pause / Resume**, **End journey** (asks first), **Open route** in Locations, and the latest legs. Same rules and API as the Routes tab; the tracker keeps no state of its own.
  - **Players** (with Player Access): route name, strip and "Leg 3 of 8", plus only the hazards the GM shared (and turning back). Never the chance, rolls or table results. It updates for everyone when the GM rolls.
  - **Fade slider** for the window background (per user, default opaque), and the window remembers its position and size per user (client settings).
- **Pause journey** (new): a paused journey refuses Next leg until **Resume**; players see "Paused". API: `pauseJourney()`, `resumeJourney()`.
- **New API `travel`:** `travel.open()`, `travel.state()` (read-only, player-safe), `travel.behaviours.register(...)`: an extension point for optional per-journey panels (no travel behaviours ship yet). See the README.
- Saved data: additive only (`paused` on the journey; the players' progress page may carry `paused` and `log` with the shared lines). No migration.

## 1.13.1 — 2026-10-20

- **Route defaults are now 5 km per leg and a 5% base hazard chance** (were 10 km and 10%). Only the shipped defaults change: a leg length saved in GM Setup → *Routes*, and the leg length and base chance saved on each route, stay as they are. New routes and imported routes without `leg_km` / `hazard_base_percent` get the new defaults. `docs/routes-schema.md` updated.
- No saved data changes.

## 1.13.0 — 2026-10-20

- **New API `embed.mount(element, {actorId, mode: 'character'})`** so a partner module (Character Hub) can show a compact, read-only Locations view: the party's journey progress and the revealed places the user can see, grouped by region, with search and Open. Returns `{unmount, refresh}`; it refreshes itself on changes. See the README.
- Built from the same player views as the window (no GM fields, no hazard chances). The Locations window is unchanged. No saved data changes.

# Changelog

## 1.12.0 — 2026-10-20

- **Routes on the map.** A route's new **Map Drawing** card:
  - **Link selected drawing:** select one of your own Foundry drawings on the canvas (Drawing tools), then click it. The drawing is marked with the route (`flags['ashen-gate-locations'].routeId`) and the route remembers the drawing.
  - **Draw for me:** adds a straight line between the two locations' pins on the scene you are viewing, already linked. Reshape it with Foundry's Drawing tools.
  - **Unlink:** the drawing stays on the map as it is.
- **Visibility:** Locations shows a linked drawing only while every player can see the whole route (discovered, both ends visible to each of them, nobody left out), and hides it otherwise. A drawing is shown to everyone or no one, so one player left out hides it. Locations only ever changes the drawing's *hidden* setting, never its line or text (the card warns when a drawing has text). Foundry still sends hidden drawings' data to every client, like any hidden document, so a drawing must hold nothing secret.
- **Party marker** follows the linked line (when it is a simple, unrotated line on the marker's scene) instead of going straight between the pins.
- **Deleting a route** with a drawing asks: *Delete Route, Keep Drawing* or *Delete Route and Drawing*. Nothing else ever deletes a drawing.
- Saved data: additive (`drawingUuid` on routes; world-local, never exported, kept by re-import). API: new `routeDrawing`, `linkRouteDrawing`, `unlinkRouteDrawing`, `drawRoute`; `deleteRoute(id, {deleteDrawing})`.

## 1.11.0 — 2026-10-20

- **Journeys (GM).** On a saved route, **Start journey** (From → To, or To → From unless the route is one-way). The party marker sits on the start pin. **Next leg** travels one leg and rolls d100 against the current hazard chance:
  - no hazard: the chance doubles for the next leg (at most 100%);
  - hazard: the route's hazard table is rolled (or the result is just "Hazard!" when it has none or the table is missing), whispered to the GM and shown in the Journey card with **Reroll**, **Dismiss** and **Share with players** (posts the result to chat with no route or place names). The chance goes back to the route's base chance. The next leg waits until the hazard is dismissed or shared.
  - Every journey starts at the base chance. Example with 25%: 25, 50, 100 (so leg 3 is certain), then back to 25 after the hazard.
- **Arrival:** after the last leg the marker moves to the destination pin and the trip ("Travel: From → To, N km, N legs, N hazards.") is added to the destination's **Party Notes** through the existing GM Party Notes path. A place the readers of those notes cannot see is written as "an unknown place". If someone is editing those notes, the journey says so and **Retry log** adds it later.
- **Turn back** (the legs travelled become the legs back; not on one-way routes) and **Abort journey** (asks first; writes nothing to Party Notes).
- **Party marker:** a Map Note ("Party") on the scene you are viewing if it holds both route pins, otherwise the first scene that does, placed between the pins in proportion to the legs travelled. Double-clicking it opens the Routes tab.
- **Players** see the marker and "The party is travelling from A to B: leg 3 of 4" (an end they may not all see is left out). Never the hazard chance, the rolls or a hazard the GM has not shared. Enforced in the data layer: the progress page carries nothing else.
- Saved data: additive (`travel` on the GM Data Journal: the journey, the party's location and the last 20 journeys; a "Party" page in the Routes Journal). Route re-import never touches a journey. API: new `getJourney`, `startJourney`, `nextLeg`, `rerollHazard`, `dismissHazard`, `shareHazard`, `reverseJourney`, `abortJourney`, `retryTravelLog`. Hooks for later (not used yet): `ashenGateLocations.journeyStart`, `.journeyLeg`, `.journeyArrived` (GM client), e.g. for a campaign clock or a per-leg group check.
- Not in this version yet: linking routes to map drawings (the marker moves in a straight line between pins).

## 1.10.0 — 2026-10-20

- **Routes between locations (point-crawl, GM).** New **Routes** tab: join two locations, pick From and To by name, set the distance in km and, optionally, this route's own leg length (otherwise the world default from GM Setup → *Routes*, 10 km to start). Legs = distance ÷ leg length, rounded up. Optional name, one-way, terrain, hazard table (a world Roll Table; a missing one falls back to "Hazard!") and base hazard chance (10% to start), and GM notes. Search, grouped by discovery; Delete asks first.
- **Stable route ids.** Each route gets an `RTE-*` id from its two ends on first save. It never changes and is never reused, even after a delete (import refuses a deleted route's id too).
- **Discovery and visibility.** Unknown (new routes; players get nothing), Rumoured, Known, Explored. A player sees a discovered route only while both ends are visible to them and they are in the route's **Who Can See It** (Everyone or Selected players). Optional per route: show an unnamed "Unknown path" from the one end a player can see. Players never get the hazard chance, table, GM notes, the route id, or anything of a place they cannot see. Enforced in the data layer: route pages are readable only by the players each version is for; every route write is GM-only in the API.
- **Players** get a read-only **Routes** tab once a route is visible to them (ends, km, legs, terrain).
- **Import / export.** Route records (`entity_type: "Route"`) go in the same `ag-foundry-import/0.2` package, after the locations they join; per-record problems (missing endpoint, duplicate id, bad numbers) are reported. Re-import keeps existing routes; update mode keeps discovery state and audience. Schema: `docs/routes-schema.md`.
- Saved data: additive (`routes` and `routeIds` on the GM Data Journal, a new *Locations (Routes)* Journal). No migration. API: new `listRoutes`, `getRoute`, `saveRoute`, `setRouteState`, `setRouteAudience`, `deleteRoute`, `importRoutes`, `ROUTE_STATES`; `importPackage` also reports `routes`, `exportPackage` includes routes. Existing calls keep their shapes.
- Not in this version yet: journeys (Next leg, hazard rolls), the party marker, and linking routes to map drawings.

## 1.9.0 — 2026-10-19

- **Exotic materials on gathering nodes (optional, GM only).** Each node in *Gathering Resources* has an *Exotic materials* row. Pick an Exotic from the imported catalog by name (no ids to type), then choose its rule:
  - **Random discovery:** the Profession Ledger may find it on a successful check, at its discovery chance (default 2%).
  - **Designated source:** its own chance (required) and condition (any success, or success by 5+ only), used instead of the discovery roll.
  - Adding one makes it eligible, not a sure award; the Ledger (0.15.0+) decides when gathering.
  - Draft or GM-only Exotics are listed but disabled, with the fix (e.g. "Draft: approve it in General Manager first"). The Ledger awards only approved, player-visible materials.
  - With the Ledger active, the list shows only Exotics gathered by the node's profession with a tier not above the node's, and each entry shows whether it is eligible. Without the Ledger, every imported Exotic-quality material is listed.
- **Players never see Exotic candidates:** they are not in the player view, the published Journal page, or `resourcesAt` for players.
- **Tier DC defaults are now 10 / 12 / 15 / 18 / 20**, the same as the Ledger (a test keeps them equal).
  - DCs already saved on nodes are not changed.
  - Changing a node's tier moves its DC when it was a tier default (old or new table); a custom DC stays.
- Saved data: nodes gain an additive `exotics` list (empty for existing nodes). It goes through export/import. `resourcesAt` for the GM gains `exotics`; nothing else in the API changed. No migration needed.

## 1.8.1 — 2026-10-19

- **Faster Save and Publish with many locations.** Building the player views no longer re-reads the whole list for every location, so saving 500 locations drops from about 1.4 s to about 0.1 s of module work (measured with the mocked Foundry layer), and a save that changes nothing no longer rewrites the GM data record.
- **Deadly-threat badge** text is now dark on the red fill instead of white, so it is readable.
- **Saved data:** no changes. No API changes. Benchmark: `node tests/bench/locations-bench.mjs`.

## 1.8.0 — 2026-10-19

- **Region inheritance is now off by default.** A Region passes its Conditions to the places inside it only when you tick **Pass conditions to places inside** (shown under *This is a Region*). A place's inherited-conditions list appears only when a Region above it has this on. **Existing worlds:** on the GM's first login, every Region that was already passing conditions (it has conditions and places inside it) is switched on, so nothing changes, and a notice lists them; all others are off. Re-running changes nothing.
- **Tree (folders).** A **Tree** button beside *Group by* shows locations inside their Regions as folders to any depth (e.g. Overworld › Frontier › Town › Muster › Guildhall), with counts (directly · in total), Expand all / Collapse all, open folders remembered while the game is open, **+** on a folder to create a place inside it, drag onto a folder to move (loops refused) with **Undo**, **Move to…** on the card for the keyboard, and a breadcrumb path on the card. Filters and search still apply and keep the folders leading to each match. Players' list nests the places they can see under the visible places they are in; a place they cannot see is never named (unidentified ones show their label).
- **Who Can See It: Everyone or Selected players.** Only the ticked players get the card, its pins (Foundry's own Note permissions, through per-player page ownership), its Party Notes and its quest links; for everyone else it is exactly like Hidden. Players who can see it can **Share with…** other players (adds only, needs a GM connected); the card shows "shared by" and you untick to undo. Sharing can be turned off per location. Existing locations stay *Everyone*.
- **Placeable on a map.** New checkbox (on for places, off for Regions). Place on Scene and dragging onto the map offer only placeable locations unless you tick **Show representative-only too**; a place that already has a pin always shows it on its card. New **Placeable** filter.
- **Saved data:** additive (`passConditions`, `placeable`, `audience`), plus the re-runnable inheritance migration above. Player pages now name each player in their ownership. Export/import carry the new fields. API: new `moveLocation`, `getAudience`, `setAudience`, `shareLocation`, `pinsOf`, and `listLocations({placeableOnly})`; existing calls keep their shapes.

## 1.7.0 — 2026-10-19

- **Party Notes save without a GM connected.** Players can now Edit and Save Party Notes when no GM is logged in. The same rules apply: one editor at a time (the lock lapses after 2 minutes idle), and a save based on an older copy is refused with your text kept in the box. If two players hit Edit or Save at the very same moment, one wins and the other is told so.
- **How:** a new *Locations (Shared Notes)* Journal holds one generic "Party Notes" page per location players can see (Revealed or Unidentified), keyed by pin key only: no LOC ids, names or GM data. Players own those pages, so they can write them directly. A Hidden location's page is blanked and closed to players (its notes are kept in the GM-only *Locations (Party Notes)* Journal first), so players can neither read nor write it.
- **When a GM connects** (and whenever a player saves while a GM is on) the GM's client reconciles: players' saves move into the GM store. If both sides changed, the newer text wins and the older one is kept below it under a "----- Earlier version …" divider; nothing is dropped. With a GM online, saves still go through the GM's client as before, and the GM can still Take Over and Clear.
- Trade-off (agreed): a player who knows the browser console could edit the Party Notes of a location they can already see.
- **Saved data:** additive. On the GM's first login after updating, the shared Journal is created and existing notes are copied into it; nothing is deleted. Re-running changes nothing. No API changes.

## 1.6.1 — 2026-10-19

- **Location Builder list: real filters, sort and search (GM).**
  - **Filters** (all combine): Threat, Region, Profession (a location matches any of its professions), Quest (any / has linked quest / no quest / a specific quest) and Status (Hidden / Unidentified / Revealed / Unpublished edits). Each dropdown shows counts. **Clear filters** resets them and the search; **Showing N of M** is always visible.
  - **Sort by** Name, Threat, Region then name, Gathering nodes or Status, with a direction button.
  - **Group by** None, Region, Threat, Gathering profession or Quest. Groups still fold and show counts.
  - **Search** now also matches threat, gathering skills and node names, material names and linked quest names (several words must all match), so "Herbalism" finds locations with Herbalism nodes.
  - Removed the "Show only one group" toggle (filters replace it). When nothing matches the list says so with a Clear filters button, and the open location stays selected.
- Players' list is unchanged. No saved-data changes.

## 1.6.0 — 2026-10-19

- **New threat levels: Settled and Light.** The list now runs Settled, Light, Normal, Hot, Deadly (safest to most dangerous). Existing locations keep their value.
- **Location Builder list (GM):** every group shows how many locations it holds and folds with a click. **Group by** Region, Threat level or Gathering profession (a location with nodes for several professions appears under each). Locations are sorted by name inside each group.
- **Show only one group:** turn it on, then click a group heading to hide everything else; click it again to show all.
- Players' list is unchanged (revealed places, grouped by region).
- No saved-data changes.

## 1.5.2 — 2026-10-19

- **Fixed: the window going blank.** Pressing Tab out of a new detail's title, or clicking an eye (reveal) icon, scrolled the whole window out of view (the hidden checkbox behind each eye was not anchored to its label). Closing and reopening only brought it back. Fixed in the stylesheet.
- If the window ever fails to draw, it now shows the error inside the window with a **Retry** button (and logs it to the console) instead of an empty window. Your unsaved edits stay in memory.
- **Fixed: Link a quest picker.** The GM's picker lists every Quest, Order and Contract from Quest Log whatever its reveal status, marking Hidden and draft ones, e.g. "Hidden · draft". If Quest Log's full list can't be read, it falls back to visible quests and logs why to the console instead of showing an empty picker. Players still see only what Quest Log lets them see. (Quest Log 0.6.1 adds the draft label.)
- No saved-data changes.

## 1.5.1 — 2026-10-19

- Actors launcher joins the shared two-column grid in the fixed order. GM-only Location Builder button in the Items sidebar now sits beside General Manager (Manager first, Locations second) in a tidy grid. No saved-data changes. Buttons wrap their labels instead of clipping, use the Ashen Gate theme tokens for hover/focus, and the grid reflows with no gap when a module is off or hidden by Player Access.

## 1.5.0 — 2026-10-19

Nested point-crawl, part 3 of 3: shared Party Notes.

- **Party Notes.** Every location players can see (Revealed, or Unidentified by its label) has a **Party Notes** card that the whole party reads and edits together. It is separate from your own *Notes* section and clearly labelled.
- **One editor at a time.** **Edit** takes a lock; everyone else sees "*name* is editing" and can still read. **Save Notes** or **Cancel** releases it, and it lapses after 2 minutes without typing or when that player disconnects. Each save carries the version it started from, so a save based on an older copy is refused with a message and the text stays in the box. Everyone's window updates live.
- **GM:** sees Party Notes on every location (hidden ones too), can edit, **Take Over** from a player, and **Clear** (with a confirmation).
- **Secure write path.** Players get no new permissions on any document. They ask the primary GM's client over the module socket (`"socket": true`), which checks the sender, Player Access, that the location is visible to players, the lock and the version before writing. Hidden, unknown and made-up locations all get the same refusal. A GM must be connected for players to save; reading works without one.
- **Campaign state, not definition.** Stored in a new *Locations (Party Notes)* Journal (no player permission) keyed by `LOC-*` id; each visible location's player page carries a copy keyed by pin key only. Save Changes, Publish, reveal changes, imports (Manager or Import JSON), Map Note changes and deleting + re-importing a location never lose them. Hiding a location removes the copy from its player page; the notes come back when it is visible again. Exports leave them out.
- Additive only: no change to location records, pages' existing flags or exports, and no migration. Plain text, capped at 20,000 characters, always escaped on display.
- API: `getPartyNotes`, `editPartyNotes`, `savePartyNotes`, `releasePartyNotes`, GM-only `clearPartyNotes`, `PARTY_NOTES`. Existing calls are unchanged.

## 1.4.0 — 2026-10-19

Nested point-crawl, part 2 of 3: a reorderable card, custom details, Loot & Rewards, Region conditions.

- **Reorder the card.** Every block (Description, Conditions, Places Inside, Gathering Resources, Factions, Quests, Related Locations, Loot & Rewards, Notes, Linked Scenes) and every entry inside a list has a grip to drag, ▲▼ buttons, and Alt+Up / Alt+Down on the grip for the keyboard. Only the order is stored (a `layout` list of block keys; entries keep their keys, so nothing is re-keyed). Players see published blocks in your order, and a block with nothing to show has no title or count. A reorder is a saved edit: it reaches players on **Publish**.
- **Add Detail.** A custom block on one location: a title, text and an optional linked Actor/Item/Journal/Roll Table. It has its own 👁 (new ones start unrevealed) and its own place in the order. No shared list of details, no new entity type.
- **Loot & Rewards.** Drag an Item (world or compendium) into the list, or type a plain reward (coins, a clue, a favour, a key). You choose the title, description and image players see, and set **Available / Discovered / Taken** yourself. It is a link only: nothing is ever created, moved or equipped on an Actor. Each entry has its own 👁. Players can open the linked Item only if Foundry's own permissions let them; otherwise they see just the title, description and image you wrote. One Item can be linked from many locations.
- **Regions.** Tick *This is a Region* and its **Conditions** apply to every place inside it, at any depth. Each place shows where a condition comes from and can *Turn off here* or change its label/text without touching the Region. Only conditions are inherited, never resources, factions, quests, loot, state or visibility. Players never see a Region's name through this. A player sees an inherited condition only when the Region isn't Hidden, its Conditions section is shown, that condition's 👁 is on, and the place's own Conditions section is shown too.
- Everything here is additive. 1.3.0 locations load unchanged with the default order and no false "unpublished" flag. Exports carry the new fields; an import that leaves them out keeps the world's, and imports still never change state, published content or exhausted nodes.
- API: no new calls and no changed shapes (`resourcesAt`, `nodesForMaterial` and the rest are as before). Location records and player views gain `layout`, `details`, `conditions`, `loot`, `isRegion` and `conditionOverrides` (views: `layout`, `details`, `conditions`, `loot`).

## 1.3.0 — 2026-10-19

Nested point-crawl, part 1 of 3: marker states, private Save, pin art, nesting.

- **Hidden / Unidentified / Revealed** replace the *Revealed to players* switch. Unidentified shows players only a label (per location, or the world default from GM Setup) and an optional teaser, on the pin and in their Locations list. Nothing else about it reaches players.
- **Save Changes is private.** Players see edits only after **Publish** (or Reveal / Unidentified). **Player Preview** shows what they would see. A dot in the list marks locations with unpublished edits. Marking a node exhausted still shows at once.
- **Pins no longer carry the `LOC-*` id.** Map Notes and player pages are bound by a random pin key, so an unidentified pin can't give the name away. `LOC-*` ids are unchanged everywhere else, including exports.
- **Pin art:** per-location image for revealed, a separate image for hidden/unidentified, and size. World default unidentified image in GM Setup. Built-in Foundry icons until set. If you change a placed pin's image or size in Foundry's Note settings, that pin keeps it. Native Notes are never touched.
- **Nesting:** a location can sit inside another (any depth; loops are refused). The card lists the places inside; players see each one only once it's revealed (unidentified ones by label). **Linked scenes** with an *Open scene* button that moves only you.
- Migration runs once on the GM's client and is safe to re-run: `revealed` becomes Revealed/Hidden (players keep seeing what they saw), and existing pins and pages switch to pin keys in place.
- Imports keep each location's state, what players currently see, its pin key and exhausted nodes; an *update* import's changes wait for Publish. New fields export and import; a package that leaves them out keeps the world's values.
- API: `setLocationState`, `publishLocation`, `previewLocation`, `hasUnpublishedChanges`, `childrenOf`, `STATES`; `getLocation`/`openLocation` also take a pin key; players' `listLocations({includeUnidentified: true})`. Existing calls return the same shapes as before (players' lists stay revealed-only).

## 1.2.0 — 2026-10-18

- New GM-only API `importLocations(records, {mode})` for General Manager's single import run. `mode: "skip"` (default) leaves any existing location id exactly as it is; `mode: "update"` replaces its definition but keeps whether it is revealed and which finite nodes are exhausted. Returns `{created, updated, skipped: [{id, reason}]}`.
- **Import JSON** in GM Setup stays as a secondary path for using Locations without General Manager. It still skips existing ids.

## 1.1.0 — 2026-10-18

- Gathering resources are now **gathering nodes** (#21): skill, tier 1–5, DC (defaults 10/12/13/14/15 by tier, editable), a common material and an optional rare one (success by 5+), quantities, *Finite* and *Available* switches, and a note. Edited inline in the GM builder.
- Finite nodes can be marked exhausted (struck through) and restored with one click.
- Players see the DC only when the GM turns on its 👁.
- API for the Profession Ledger: `resourcesAt` returns node fields, plus new `nodesForMaterial`, GM-only `markNodeExhausted` and `GATHERING` constants.
- 1.0.x data loads unchanged (old entries become tier-1, DC 10, finite nodes) and is saved in the new shape on your next save.
- Import format extended with the node fields. The playtest pack (0.3.0) gives each location 1–2 nodes.

## 1.0.2 — 2026-10-18

- Removed the stand-in copies of the shared classes from `locations.css`; the kit now provides them, so Locations matches the other modules exactly.

## 1.0.1 — 2026-10-18

- Loads the shared Ashen Gate UI kit (`styles/ag-ui.css`) first, so the window, its kit classes and the Location Builder button in the Items sidebar get the shared look and follow the appearance chosen in General Manager, live.
- Dropdowns no longer cut off the bottom of their text.

## 1.0.0 — 2026-10-18

Rebuilt from scratch (#12). Simpler, and players can now see what you reveal.

- Locations have a name, type, region, description, image and threat level (**Normal / Hot / Deadly** badge). The `LOC-*` ID is made from the name; you never type it.
- Sections: gathering resources (drop material Items or type one; each has an *Available* switch), factions (drop Actors/Journals or type), Quest Manager quests, related locations, and notes (free text, or drop an Actor, Item, Journal or Roll Table to link it).
- Player visibility per location (*Revealed*), per section and per field/entry. It is enforced in the stored data: the player-readable Journal only ever contains what players may see.
- Place a location on the current scene as a Map Note (button, or drag from the list onto the canvas). The note opens the location, and players only see notes for revealed locations.
- Player viewer in the shared Actors-sidebar launcher group, with a *Player Access* switch in GM Setup. The GM builder stays in the Items sidebar.
- Quests link to Quest Manager (0.5.0+ lists every quest for the GM); clicking one opens the Quest Log.
- Import/export as Location records in an `ag-foundry-import/0.2` package; synthetic `[TEST]` sample included.
- API for Profession Ledger: `getLocation`, `listLocations({revealedOnly})`, `resourcesAt`, `locationsWithMaterial`.
- Removed: regions hierarchy, map registry and scene management, publish step and resolver adapters. Data from 0.8.x (test-only) is ignored, not deleted.

## 0.8.1 — 2026-10-18

- Moved to the `ashen-gate-foundry` repository. No gameplay changes.
