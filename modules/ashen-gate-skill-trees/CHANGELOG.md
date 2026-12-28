## 0.30.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **Unlock asks for a GM first.** A player who taps Unlock on a perk with no GM online is told so straight away, before the "Unlock this perk?" question, not after they confirm.

- **Wording.** The Help window is titled "Skill Trees Help" (capital H), the same form in every module.

## 0.30.0 — 2026-12-12

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, a short **Getting started** comes first, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.
- **Unlock answers go to the right player only.** When a player asks to unlock a perk, the GM's answer is now sent only to that player, and a player's window believes an answer only when it comes from a GM. Another player can no longer make someone's unlock look as if it worked or failed.
- **No error when Skill Trees is hidden from players.** If the GM hides Skill Trees while a player's window would redraw, the player sees a short message and the window closes, instead of an error.

## 0.29.5 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.29.4 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.29.3 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.29.2 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.29.1 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.29.0 — 2026-11-06

**Skill Trees no longer carries the 0.15/0.16 Strain and Cinder leftovers.** Ashen Gate | Cinders has its own data now, so the one-time hand-over is gone.

- Removed: `api.accounts.legacyData()`, which handed the old Strain config, Cinder limits, Cinder records and bearer links to Cinders for its one-time take-over, and the hidden `strainConfig`, `maxCindersPerActor` and `initialCinderPoints` settings Skill Trees registered for it.
- Kept: the Cinder trees themselves, the 16-point Cinder wallet, `api.accounts` (`ag-tree-accounts/1`: `treeBySource`, `account`, `setAccount`, `grants`) and the progress and check hooks. The "Cinders is not installed" states are unchanged.
- Nothing saved is deleted or rewritten; the old setting values and the old Cinder records in the GM journal are simply no longer read.
- Tests are mocked Foundry. Check in Forge: open Skill Trees → Cinders and open a Cinder tree for a character who bears that Cinder; unlock and refund a power as before. With Cinders enabled and a Cinder bound, nothing else changes.

## 0.28.5 — 2026-11-06

UI pass: inline code (ids and file-format names) is no smaller than 13 px, the suite's text floor. No settings, saved data or behaviour change.

## 0.28.4 — 2026-11-05

Housekeeping only: no setting, saved data, window or behaviour changes.

- Removed unused code: three unused imports in the window, `PROFESSION_TREE_NODES`, the unused library grouping helpers `libraryGroups` and `libraryItems`, and three unused styles.
- Removed the unreferenced sample files `data/demo-trees.json` and `data/template-16-levels.json` (Git history keeps them).
- Tests are mocked Foundry. Check in Forge: open Skill Trees as GM and as a player; the Tree Library, tooltips and embeds look and work as before.

## 0.28.3 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.28.2 — 2026-11-03

Registers its own entry with the Ashen Gate | Dock.

- **Added:** when the Dock module is on, this module now registers Skill Trees with it through `ag-dock/1` (label, icon, group, order and who sees it are the same as the Dock's built-in table, so the docks look exactly as before). It registers when the Dock starts and, if the Dock is already running, at ready.
- **Unchanged:** with the Dock missing, off, or on another contract, nothing happens and nothing can throw; the module opens from its own launcher as always. No settings, saved data or windows change.

## 0.28.1 — 2026-11-01

**Fix: a Cinder tree shown "As you unlock" now appears with its silhouettes even when only some of its perks are released.** Tests are mocked Foundry; the live window was not run, so the steps to check in Forge are in the pull request.

- **Cause.** When the player view was built, every node whose perk was not released to players (Manager status approved, player-visible, readable by all players) was thrown away before publishing. In a progressive tree that left only the released nodes in the shared copy: with just the first power released, the player saw one node, "Tree as a list" had one row, and unlocking it revealed nothing because the other nodes did not exist on the player's side (so no character record was written either).
- **Fix.** In a progressive tree, a node the GM set to shown whose perk is not released (or whose status is still draft) is now published as a silhouette: position and prerequisite ids only, never a name, text or picture. It stays "Undiscovered" and cannot be taken until the perk is released through General Manager and the player view is republished. Placeholder nodes and nodes the GM keeps hidden are still not published. Trees that are not progressive are unchanged.
- **Silhouettes are easier to see.** A solid backing, a dashed ring in the text colour and a full-strength question mark, so they read on the dark canvas and on a background picture. They keep the "Undiscovered" label.
- **Show Cinder trees to their bearers…** now also says how many perks are not released yet and show as Undiscovered.
- New tests (`reveal-v0281.test.mjs`) use a synthetic 24-node tree with one released perk: 24 nodes and 23 silhouettes in the shared setting, 5 nodes for a Test player and a normal player, the next ring after unlocking once the perks are released, refund re-hiding it, and no hidden name, text or picture anywhere. No saved data changes; republish the player view after updating.

## 0.28.0 — 2026-11-01

**New: players can see their own Cinder tree before unlocking anything, and later tiers stay hidden until reached. A new GM action releases all ten Cinder trees at once.** Tests are mocked Foundry; the live window was not run, so the steps to check in Forge are in the pull request.

- **Why a bearer saw nothing.** Every Cinder tree was GM-only with every node hidden, and the player projection drops GM-only trees, so the Cinders tab said "has no bound Cinder yet" even with a Cinder bound.
- **New tree field `reveal: "progressive"`** (absent = today's behaviour; any other value is dropped with a validation warning). Tree settings has **Reveal: All shown / As you unlock**; `api.exportState()` and the player copy carry it. Per character, in the player's window, the GM's Player preview and the Character Hub embed (one rule, `reveal.mjs`): a node is *shown* when it is unlocked, has no prerequisites, or is available now; a *silhouette* ("Undiscovered": no name, text, picture or cost) when one of its prerequisites is shown; otherwise *hidden* (not drawn, not in the list, tooltips, `embed.data` or labels). The GM's own view is unchanged. On a six-power Cinder tree with three enhancements each: nothing unlocked shows the first power plus four silhouettes; after the first power, its enhancements and the second power are shown, the third power and the second power's enhancements are silhouettes.
- **How this avoids leaking (the decision).** The published player copy is one world setting that every client can read, and the Cinder trees will have every node `shown`. Publishing the full text and hiding nodes at render time would put every later power's name, text and picture in that setting (readable from the browser console by any player, including other Cinders' trees). So the shared copy of a progressive tree carries full text for nodes with no prerequisites only, and every other node is published as a silhouette (position and prerequisite ids). The text a character may see is written by the GM client onto that character (flag `revealV1`) before their progress is saved and whenever the player view is republished; it holds only the nodes that character can currently see. A missing record leaves a node a silhouette. The unlock check on the GM client still uses the full private tree. `api.listTrees()` shows a player each progressive tree as if nothing were unlocked. Tests prove a hidden node's name, text and picture never reach the shared setting, the window model, tooltips, list notes, edges, panel, labels or `embed.data`.
- **A stored `hidden` or `teaser` node is not a floor in a progressive tree**: it is simply not published, and validation warns. In other trees nothing changes.
- **New GM action: Tree Library > Checks & maintenance > Show Cinder trees to their bearers…** (asks first; `api.showCinderTrees()`, GM only, checked in the data layer, safe to run again). Every `cinder_milestone` tree becomes player-visible with `reveal: "progressive"` and every node `player` / `shown` (placeholder nodes stay GM-only); status, positions, art, tiers, costs, prerequisites and progress are not touched; the player view is republished and the notice reports the counts. Perks must still be released through General Manager (Release items in use…).
- **Empty state.** The Cinders tab says "<name> has a bound Cinder, but its tree has not been released yet. Ask your GM." when a Cinder is bound but its tree is not released, and keeps "has no bound Cinder yet" for no bound Cinder.
- No saved data is rewritten on update; the new character record appears on the next progress change or republish. Docs: README (0.28.0 additions), `docs/cinder-strain-schema.md`, `docs/world-backup.md`.

## 0.27.1 — 2026-11-01

**Fix: clicking a perk no longer breaks the Skill Trees window.** Selecting a perk whose description came in a wrapper (every profession perk) put a stray closing tag in the Selected perk panel. It closed the panel's own section early, the window then had two top-level pieces, and Foundry refused to draw it ("Template part main must render a single HTML element"), so the window would not open again.

- The pieces the perk card splits out of a description are now balanced: a closing tag with no opener is dropped and anything left open is closed. The same text is used by the panel, the Details fold in the Character Hub embed and the hover card, so all three are covered.
- New test checks the card and the panel stay balanced for wrapped descriptions. No saved data changes.
- Tests are mocked Foundry, not the live window.

## 0.27.0 — 2026-11-01

**New: Professions and Cinders tabs, a readable Selected perk panel with Unlock / Refund / Open sheet buttons, locked perks that say what they need, and trees you cannot use are hidden. Hub embed fixes.** Tests are mocked Foundry; the live window was not run, so the steps to check in Forge are below.

- **Professions and Cinders tabs.** Same two tabs for every role. Professions keeps the Artistry-style sub-tabs (one level only) and also holds any other tree (generic point trees); Cinders lists the selected character's Cinder trees, with the same perk panel and buttons. A character with no bound Cinder gets an empty state, not a missing tab. The GM sees every Cinder tree, bound ones first and marked "(bound)". Each tab remembers its last tree. `api.open({tab: 'professions' | 'cinders', treeId?, actorId?})`: a known tree decides its own tab, an unknown `tab` is ignored, every earlier call works the same.
- **Why a Test player could not reach a Cinder tree.** The tree list is filtered by the selected character, and the window picked the first character alphabetically. A Test player whose first character held no Cinder saw no Cinder tree (the GM is never filtered). The window now opens on the first character who has a tree under the tab you asked for, and a character with no Cinder says so. Test players already passed every access gate in the module (checked with Player Access off: window, list, points, open, unlock request) and gain no GM power. A GM adding or removing a Test player now updates the launcher and any open window without a reload.
- **Selected perk panel.** The description table shows as label/value chips (Specialty, Tier, Type, Automation, Uses, Tool ...), then Effect & Rules as paragraphs, then Notes. It is the same sanitised text as the hover card (no scripts, links or styles).
- **Click, hover, buttons.** Clicking a perk (or pressing Enter) only selects it; hovering shows the card on the right and it goes away when the pointer or keyboard focus leaves. Nothing is pinned any more. The panel has **Unlock (N points)…** when the perk can be taken, **Refund…** when it is learned, and **Open sheet…**; each is disabled with the reason written under it (no points left, "Needs <perk>", "Needs <Tool> proficiency", "Only the GM can refund a perk", "Learn this perk to open its sheet", "Choose a character first"). Right-click, the Menu key and Shift+Enter select the perk and move focus to its button. Players still act only on their own characters; the GM is unchanged.
- **Locked perks say what they need** everywhere in the window and in the Hub embed: "Needs Scribe for Hire", "Needs A and B", "Needs one of C or D", "Excluded by E", "Needs a perk the GM has not revealed yet". The reason sits under the Locked badge and in "Tree as a list".
- **Trees you cannot use are hidden (players).** A tree can carry a proficiency requirement (`access`, per tree: each Artistry sub-tree names its own tool). When the Profession Ledger says the character lacks it and the character owns no perk in that tree, the tree is hidden; it returns when they have it. If they own perks there but lost the proficiency the tree stays, with the note "Needs <Tool> proficiency". A collapsed line "N trees hidden until you have the right tool proficiency" lists them. The GM sees every tree, marked "hidden from players" when a player would not. No Ledger, or a tree without `access`: nothing is hidden. New `api.treeVisibility(actorId)` (documented in the README) gives the Character Hub the same answer.
- **Hub embed.** (G) Panel ids are unique per mounted copy and the tab buttons find their panel inside their own block (no document-wide id), so Hub plus a pop-out of the same character cannot show one tab's perks under another. (H) `embed.data` nodes carry `requiresAll` and `requiresAny` as perk names (no ids), and locked rows say what is needed. (I) A closed profession header now hides its sub-tabs and panels like every other block. (J) The embed hides gated trees like the window and shows the same hint.
- Internal: the version is 0.27.0 in `module.json`, its download URL, `VERSION` and the tests that pin it. No saved data changes.

Check in Forge: see the pull request.

## 0.26.0 — 2026-11-01

**New: Test players.** The Skill Trees launcher, window and unlock requests (the GM client checks the requesting user) treat a Test player as if Player Access were on. Which users count is set in General Manager > GM Setup > General > Test players; real players still follow this module's Player Access setting, GM-only actions stay GM-only, and document permissions are unchanged.

- Reads only the world setting `ashen-gate-manager.testPlayers` (never Manager code) through the shared `ag-test-players.mjs`; no Manager, an unregistered setting or a malformed value counts as no Test players. No saved data changes.
- Check in Forge: with Player Access off here, log in as the Test player in a second browser and confirm the launcher appears; a normal player must not see it.

## 0.25.0 — 2026-11-01

**New (GM only): `api.exportState()` so General Manager's world backup can save your tree layouts and every character's progress.** Nothing changes in the window, and no saved data changes. Check in Forge: as the GM open the browser console and run `game.modules.get('ashen-gate-skill-trees').api.exportState()`; it returns `{schema_version: 'ag-skill-trees-state-export/0.1', trees, progress}`. As a player the same call is refused ("GM only").

- `trees`: each tree's id, name, kind, status, visibility, source ref and look settings, with every node's id, perk id, x/y, cost, requires, excludes, status, visibility and display. Perk text is not included (the content pack holds it); only a custom node keeps its own name.
- `progress`: for each character with stored progress, the unlocked and kept node ids per tree and the points earned, spent and available. Level-backup copies and NPCs are left out.
- Rows are sorted by id so a re-run changes only what changed; there are no timestamps. It only reads, through the same readers the window uses. The existing Export and Back up progress downloads are unchanged.

## 0.24.4 — 2026-10-31

Character Hub: the available-perk cards in the Skill Trees tab are readable now. No saved data changed.

- **Each available perk is a card, not a wall of text.** Before, the embed stripped every tag from the perk's description, so its table and headings ran together ("Margin NotesProfession / TreeArtistry...Specialty..."). Now the card has a title row (perk name, a cost chip such as "1 point", and Unlock at the right), a line of labelled chips taken from the perk's own table (Specialty, Tier, Type, Automation, Uses, Tool; Requires only when it is not "Nothing"), and the first sentence of Effect & Rules.
- **Details** (a button, `aria-expanded`) opens the full effect, notes and any other sections as formatted text, with tables and headings kept. It stays open when the card redraws, and focus stays on the same control.
- **Cards are grouped under their tier** (for example "Apprentice (level 1)") in level order. Cards use the standard box corners; only chips and buttons are rounded. They wrap in a narrow Hub panel and never cut off text.
- **Clearer Unlock errors.** If a perk is not released to players, a player now sees "The GM has not released this perk to players yet." The GM sees the existing message plus a hint that the perk Item's default ownership may be None, and the GM's Unlock button shows as disabled with that reason before any click.
- Same data in the embed API: each node in `embed.data` keeps `text` (now the clean first sentence) and gains `meta`, `tier`, `summary`, `detailsHtml`, `unlockable` and `blocked`.
- Check in Forge: Character Hub > Ashen Gate > Skill Trees, open a tree with available perks. Each perk shows name, cost and Unlock on one row, then small Label: value chips, then one sentence. Click Details: the full text appears; click Unlock on another perk: Details on the remaining cards stays as you left it. Narrow the Hub panel: chips and text wrap.

## 0.24.3 — 2026-10-31

Tooltip fix. No saved data changed.

- **The perk card at the top right now goes away when you stop pointing at the node.** Before, it fell back to the last selected node when the pointer left, so on a tree where a node had been selected or pinned (a Cinder power, for example) the card stayed up until you hovered a different node. Now it shows the node under the pointer, or the node you reached with Tab, and nothing otherwise.
- **It also hides** when focus leaves the node, on Esc, when you scroll, zoom with the wheel, pan or start dragging a node, and when the window re-renders or closes. A node you clicked with the mouse no longer keeps the card up.
- **A card you pinned on purpose stays.** Right-click, the Menu key or Shift+Enter still pins a node so its card keeps Open perk sheet / Unlock / Refund; Esc, or pinning another node, releases it.
- **Touch and pen:** a tap shows the card and it stays until you tap somewhere else.
- Applies to every tree (profession, Cinder, generic). Check in Forge: open a Cinder tree, hover a power, move the pointer to empty canvas: the card disappears. Tab to a node: it appears; Tab away or press Esc: it disappears.

## 0.24.2 — 2026-10-26

Narrow-window fix (shared kit 2.4.0).

- **Tab rows that scroll sideways now show it.** When tabs are cut off at the edge of a narrow window, that edge fades out, and the selected tab is scrolled into view when the window opens (before, the last tabs, such as GM Setup, could be hidden with no sign that more existed). Arrow keys and Tab bring a hidden tab into view. Nothing animates.
- No change to saved data. Check in Forge: open Skill Trees and make the window narrow: the tab row fades at the cut-off edge.

## 0.24.1 — 2026-10-26

Wording fix. No behaviour or saved data changed.

- **Honest wording about the player view.** Earlier notes (0.23.3) said other trees were hidden and "enforced in the data and API layer". To be exact: the windows and the API filter trees by character, and GM-only nodes are left out of the published copy, but the published copy is stored in a world setting and a technically minded player can read it from the browser console. That is fine for this table. README, Help and the module description now say so.
- Module description rewritten in plain words (no internal contract names).

## 0.24.0 — 2026-10-26

The GM-only definitions journal is filed in **Ashen Gate / Skill Trees** instead of loose at the top of the Journal sidebar. On the first GM login after updating, Skill Trees moves its own loose journal there; one you filed elsewhere stays. Nothing is deleted and no ownership or permission changes.

## 0.23.3 — 2026-10-26

Fix: players saw every published tree, including ones for professions and Cinders their character does not have.

- **Players see only the trees their character holds.** A profession tree shows when the Profession Ledger gives the character that profession (level 1 or more). A Cinder tree shows when a Cinder made from it is bound to the character. Any other tree shows once the GM has awarded the character points in it. A character that has already bought a node in a tree always keeps seeing that tree. With no trees yet, the window says "No skill trees yet. Trees appear when your character gains a profession or Cinder."
- **Enforced in the data and API layer, not just the window.** The tree picker, `listTrees`, `listTreesForProfession`, `actorProgress`, `pointsSummary`, `professionWallet`, `professionReport`, the embed (`embed.data` and the Unlock button), `open` with a tree id, and Unlock (the player's request and the GM client's check) all use the same rule. An unrelated tree and a tree that does not exist get the same answer ("Unknown tree"), so a player cannot tell a hidden tree exists. If the Profession Ledger or Cinders is missing, a player does not see its trees (hidden, not shown); the GM is never filtered and the module always opens.
- **GM:** sees every tree as before. **Player preview** now shows the trees the chosen character holds (pick another character to see as them).
- A player with several characters sees the trees any of them holds in the API's tree list; the window and the per-character calls show the chosen character's trees only.
- Saved data: no change, no migration. Tests are mocked Foundry and pure logic; they prove the rules and wiring, not how the window looks in the live Forge.

## 0.23.2 — 2026-10-26

Fixes a browser freeze when General Manager syncs many Items. The player view was re-published to a world setting for every perk Item that changed (each time scanning the whole world once per tree node); a burst of 50 Items blocked the tab. Now: Manager bulk writes are ignored while they run, any burst of perk changes is one publish after a short pause, and a publish looks perks up from one pass over the world instead of one scan per node. No change to saved data.

## 0.23.1 — 2026-10-25

Fixes from the first live Foundry test run.

- **Tree backgrounds and tier icons now show.** A local image path (for example `worlds/<world>/bg.png`) was resolved against the module's stylesheet, so the browser asked for `/modules/ashen-gate-skill-trees/styles/worlds/...` and got a 404. Local paths now point from the site root (through Foundry's route prefix when there is one). Forge asset addresses are unchanged. Applies to the canvas background and the level-band icons.
- **Trees open fitted.** The fit was worked out before the window had a width, so the first open sat at 25%. It now waits for the window to be laid out, re-fits if the window is resized, and stops as soon as you zoom, pan or press *Fit tree to window*.
- **Crossroads ring appears.** A crossroads is a perk that needs a specific perk *and* one of several others ("Requires A and one of B or C"), or one of each of two groups. The old check only counted the second form, so no shipped perk got the double ring. Rival pairs are unchanged.
- Saved data: no change, no migration. Tests are mocked Foundry and pure logic; they prove the rules and wiring, not how the window looks in the live Forge.

## 0.23.0 — 2026-10-24

Tree nodes are icons; specialties, rival pairs and crossroads are readable on the canvas; imports show counts.

- **Nodes are just the perk's icon**, a little bigger than before, with no text, box or point badge. The ring is the state: locked is greyed, available has a gold ring, learned is bright green. Rival-pair nodes get a dashed outer ring and crossroads nodes a double outer ring, so colour is not the only signal. Positions and spacing are unchanged (a node keeps its old footprint); lines now stop at the icon's ring.
- **Hover or keyboard focus shows the whole perk** in the card at the top right: name, tier and level (for example "Expert (level 7)"), point cost, the perk's description as the Item has it (its table and Effect & Rules, shown as plain structure: no links, images, styles or GM secret sections), what it needs and who its rivals are. Players get the same text (it is part of the shared player view, 8,000 characters at most per perk, else plain text).
- **Click opens the perk's Item sheet.** The GM opens the world perk; a player opens the copy on their own sheet once learned (the player view carries no world ids, so a perk they have not learned says to learn it first). Unlock and Refund never happen on a plain click: **right-click, the Menu key or Shift+Enter** pins a node, and its card shows **Open perk sheet**, **Unlock** (a player asks; the GM client does it) and, for the GM only, **Remove / Refund**, each with the existing confirmation. The Perk tab keeps the same buttons. In **Edit layout** a click still selects the node for editing; Open perk sheet is on its card.
- **Specialty labels.** A node may carry an optional `lane` text (up to 40 characters); the canvas prints each lane's name above its column. Nodes without one print nothing; teasers and hidden nodes never show theirs to players.
- **Rival pairs and crossroads in words.** The card says "Choose one: X or Y" on both nodes; the connecting line is thicker, dotted and labelled "Choose one". A node needing a perk and one of several reads "Requires A and one of B or C"; a crossroads reads "Requires one of A or B, and one of C or D". The legend explains every ring and line.
- **Import preview and checks.** `previewTreeImport` rows carry a `summary` ("24 nodes, 3 rival pairs, up to 21 can be taken together"). The "have 24 nodes (16 can be chosen)" warning is replaced by a range: a profession tree warns only below 20 or above 36 nodes, or when its rival pairs leave fewer than 16 perks that can be held together.
- **Opens fitted.** The first time a tree opens in a window it is zoomed so its whole width shows (the widest trees span about 1,900 px); the zoom reset button is now "Fit tree to window". Zoom runs 25% to 160%.
- Help and README rewritten for the above. Saved data: no change and no migration; `lane` is an optional new field on a node, and older layouts simply have none.
- Tests are mocked Foundry and pure logic: they prove the rules, wording and wiring, not how the window looks or behaves in the live Forge.

## 0.22.2 — 2026-10-24

- **Create tree: pick the profession or mutation by name.** For a Profession or Cinder tree, *Create tree* shows a searchable list of the Profession (or Mutation) records General Manager imported, instead of a box to paste an id into. Generic trees show none. If you forget to choose, it says *Choose the profession this tree is for.*; if there are no records it says to import them first.
- Saved data: no change; trees already created keep their links. No migration.

## 0.22.1 — 2026-10-24

- Shared UI kit 2.3.0 (id helpers and the record picker, used by Quest Log first). No change to how this module looks or works.
- Saved data: no change; no migration.

## 0.22.0 — 2026-10-24

Tree Library: easier to navigate and sort.

- **Folders by type.** The library groups trees in collapsible folders, each with a count: Crafting professions, Gathering professions, Creative professions, Cinder powers, Other trees and Test trees. A tree's folder comes from what it already says: Cinder trees by their kind; profession trees by the profession they belong to (Alchemy, Blacksmithing, Cooking, Engineering, Enchanting, Inscription, Jewelcrafting, Leatherworking and Tailoring are crafting; Archaeology, Fishing, Herbalism, Hunting/Skinning and Mining are gathering; Artistry is creative); trees marked Test, or named [TEST], [QA], Prototype or Demo, go to Test trees; anything else is in Other trees. Empty folders are not shown. Professions with several trees (Artistry) keep their heading and shared points line inside the folder.
- **Sort, group, search and filters.** Sort by name (A–Z or Z–A), level range, recently edited, most perks or release status. "Folders" can group by Type, Release status, Visibility, or show one plain list. Search matches the tree name, type, status and visibility. "Filters (n)" holds Type, Release status and Visibility with Clear filters. While a search or filter is on, folders open so no match is hidden.
- **Remembered per user:** which folders are open, the sort, the grouping and the filters (this browser, like the other Skill Trees memory). The search text is not.
- **Recently edited** uses a new optional `updatedAt` on each layout, set whenever a layout is saved with a change. Layouts not saved since this version show no date and sort last. Saved data: no migration; an older layout simply has no `updatedAt`. It is not published to players.
- **Players** see the same folders in the Tree list on the Skill Trees tab (grouped Tree choices), for the trees they can already see. Who can see what is unchanged: the Tree Library tab itself is still GM-only.
- Keeps Open and Export on each row, Export all trees and New tree. The folders are the shared kit's folds, so Tab, Enter and Space work and the open state is announced.

## 0.21.2 — 2026-10-24

- Canonical ids (PERK-…, PROF-…, node and tree ids) no longer show in the window. The perk shelf lists names and status words, the Create tree and Assign perk dialogs, the Edit node dialog, the Saved data check, the Profession perk check, the Ledger import table and every error or reason message name the perk or tree instead.
- The GM's selected-perk panel (Skill Trees tab, Edit layout) keeps the id in a "Details" fold with a Copy id button. Searching the perk shelf by id still works.
- Machine words are hidden too: a perk missing from the world reads "Unnamed perk" (the Ledger import table, canvas, embed and unlock reasons), and an unknown history entry reads "Change". Status, visibility, display and provider values were already shown as words.
- Saved data: no change; no migration. Import and validation messages for tree files still quote ids (GM file authoring).

## 0.21.1 — 2026-10-23

- Removed the Alpha wording: the GM Actor progress backup file's note now reads "GM backup only. It is not restored automatically." (before: "…No automatic restore in this alpha.").
- Saved data: no change; no migration.

## 0.21.0 — 2026-10-22

Professions with several skill trees (first use: Artistry with Music, Performance, Visual Arts and Literary Arts).

- **One wallet per profession.** Profession trees with the same profession (`sourceRef`) now share one pot of points: 1 per profession level, 16 at most, however the character splits them between the trees. A pick in one tree lowers what is left in the others straight away. Unlocks, refunds, GM grants, keep, review, undo, the over-allocation check, the Character panel, the Character Hub embed and the chat notes all count the whole profession. A profession with one tree works exactly as before.
- **Shown once.** The Tree list shows such a profession once ("Artistry (4 trees)") with tabs below it for its trees (arrow keys work; the last tree you opened is remembered). The Character tab shows the shared total and how many points each tree uses. The Tree Library groups the trees under one heading with the shared wallet; the Character Hub embed shows one entry with tabs. GM review of a lowered level lists the perks from all of the profession's trees in one dialog, and the Ledger level-change note is posted once per profession.
- **No shared perks.** A perk may sit on only one tree of a profession; saving or importing a second copy is refused ("put shared perks in one tree").
- **Optional proficiency gate.** A tree can carry `access` (tool and/or skill proficiencies, any one is enough, plus a note). Players without one can still browse the tree, but its perks say "Needs … proficiency" and cannot be picked. The Profession Ledger does the check; without it (or an older Ledger) nothing is blocked. The GM is never blocked and can still grant.
- **For partner modules:** new `listTreesForProfession(sourceRef)`, `professionWallet(actorId, sourceRef)` and `embed.data(actorId)`; `pointsSummary` and `professionReport` rows of a shared profession say so. Existing results are unchanged for single trees.
- Saved data: no change and no migration. Each tree still keeps its own unlocks on the character; the shared total is worked out when needed. Profession XP, levels, points and tier thresholds are unchanged.

## 0.20.0 — 2026-10-22

UI cleanup (audit ST-01, ST-03 to ST-18). No new mechanics; tree visibility, publishing and hidden-prerequisite rules are unchanged.

- **Sidebar sub-tabs (ST-01, ST-11):** Tree and Character stay pinned at the top; below them **Perk** (the selected perk and its actions, plus Tree as a list), **Character** (points, Award points, the characters on a profession tree, History, and Reset in a "Reset this tree…" fold) and, for the GM, **Edit** (Tree settings, Appearance, Undo/Redo and the Perks list). Selecting a node opens Perk. The sub-tab and open folds are remembered per user.
- **Player preview and Edit layout** are pressed/unpressed buttons in the canvas bar, so they stay visible with the menu closed (ST-12).
- **Tree Library sub-tabs (ST-03, ST-04, ST-18):** **Trees** (search, Export all trees, New tree; each row has Open and Export) and **Checks & maintenance** (saved-data and profession perk checks, Give missing perks, the older-data moves, the progress backup and a secondary Republish player view). "Review Legacy" is now "Migrate legacy trees (n)…". GM Setup holds only Player access and Developer Tools, and shows Player access before GM storage exists (ST-16).
- **Dialogs (ST-05, ST-07, ST-09):** every form dialog has Cancel on the left. Edit properties shows Status, Visibility and Display first, with plain labels, and groups the prerequisite table by tier. Award points asks once; its button names the amount. Removals and resets use the kit's danger confirmation (Cancel is the default button).
- **Keyboard and accessibility (ST-08, ST-10, ST-17):** Connect prerequisite has a Cancel connecting button and Esc. In Edit layout, arrow keys move the focused node (Shift: 50 px) and Move node… sets an exact position. Undo/Redo are disabled when there is nothing to undo or redo. Top tabs and sub-tabs take arrow keys; focus stays on the clicked control after a re-render. Leaving GM Setup with unsaved changes asks first.
- **Kit parts (ST-06, ST-13, ST-14):** canvas banners are kit notices; the Character Hub embed uses kit badges and empty states, shows full perk text and has no button inside a summary; chat card buttons use the kit button.
- **Text (ST-15):** the settings hint and Help are up to date (Help is grouped by topic); no raw ids, status values or "(s)" plurals in the window.
- Saved data: no change. No migration. Setting keys, flags and ids are unchanged.

## 0.19.6 — 2026-10-22

- Shared UI kit 2.2 (no visible change).

## 0.19.5 — 2026-10-22

- The Undo confirmation in a character's History no longer shows raw `<strong>` tags (or `&amp;` for names with special characters): the message is plain text, escaped once by the shared dialog helper. All other Skill Trees confirmations were checked and were already plain text.
- Saved data: no change. No migration.

## 0.19.4 — 2026-10-21

- Character Hub level-up backup copies ("<Name> - level X") no longer appear in the character picker and are refused as a target for points, unlocks, refunds, resets and partner account writes ("That is a level backup copy, not a playable character."). The embed and profession level notes skip them too. Works with or without Character Hub.
- Saved data: no change. No migration.

## 0.19.3 — 2026-10-21

- Tree board drops (GM edit mode) read the drag with the shared item-drop helper (`ag-item-drop/1`), so any normal Foundry Item drag works, including ones that don't carry plain JSON (e.g. General Manager's Browse tab).
- A folder, a missing item or a non-Item (Actor, Journal) now gives a clear warning ("Drop items one at a time.", "Drop an item.", …). The perk rules are unchanged: feat only, a `PERK-*`/`POWER-*` id, the one world Item, no duplicates.
- No change to unlocks, perk grants or saved data.

## 0.19.2 — 2026-10-21

- Repo check only: the Tree appearance window (a custom dialog with the kit classes) is marked as allowed for the stricter UI lint, and the board-size CSS exemptions now give a full reason.
- No behaviour or saved-data changes.

## 0.19.1 — 2026-10-21

- Shared UI kit 2.1.0 and dialog helper: choice dialogs follow the Ashen Gate look (Cancel on the left, the choices on the right); red buttons, badges and grey text on selected or striped rows are easier to read in every skin (at least 4.5:1); a hidden empty state stays hidden; disabled list rows keep readable text.
- Screen-reader labels use the kit helper (no local copy).
- No behaviour or saved-data changes.

## 0.19.0 — 2026-10-21

- UI standard look: "Ashen Gate | Skill Trees" header with a muted version and Help, kit tabs (Tree Library and GM Setup marked GM, last), kit cards, empty states, notices and dialog fields; tokens for every size so Comfortable grows the window and text.
- Perk nodes show their whole name: the box keeps its width and grows taller, and the arrows follow the real border. Hovering a node shows one tooltip (the corner card), no browser title.
- Zoom buttons are icons (reset zoom is the ↺ icon). Button hover text uses Foundry tooltips.
- Tree Library: a toolbar with search, a count and New tree on the right, and a list of the trees with status, visibility and Open.
- GM Setup: Player Access is a checkbox saved with Save Changes (Cancel drops the change). Import Ledger perk choices and the legacy v0.1 tools move to their own "Data tools" card; Developer Tools at the bottom keeps only the QA install and reset. No saved data or setting keys change.

## 0.18.1 — 2026-10-21

- Confirmations name the action (no more Yes/No), Help opens with a Close button, dialogs follow the Ashen Gate look; test wording removed from player views.
- Reset tree, Remove node, Refund, Undo and Remove test records use a red action button. GM Setup no longer says "Alpha release"; the empty tree list says "No trees yet. Create one with New tree." Tree appearance gets a Cancel button.

## 0.18.0 — 2026-10-21

- Shared UI kit 2.0.0: rounded compact look for shared parts, Comfortable size option (General Manager → My Appearance), shared dialog helper.

## 0.17.1 — 2026-10-21

- **Cinder point cap is now 16** (was 13). A `cinder_milestone` tree's wallet holds up to 16 lifetime points. Tree View shows "Cinder • 16-point milestone wallet", New tree and Award say 16.
- **Saved and old trees:** nothing is rewritten. A tree saved or imported with `maxPoints: 13` still loads, validates and works; it reads as 16. Import accepts 13 or 16 for a Cinder tree (16 is the default); any other number is refused. Points already awarded are unchanged.
- Starting points and GM awards (one point per uniquely labelled milestone) are unchanged.

## 0.17.0 — 2026-10-21

- **Strain, Cinder instances, Push and Backfire moved to the new module Ashen Gate | Cinders** (`ashen-gate-cinders` 0.1.0). Install it alongside this version, and update both together: Cinders 0.1.0 refuses to start next to Skill Trees 0.15.0/0.16.0. The Cinders tab, the Push section and GM Setup → Strain are gone from this window; they are in the Cinders window now. `api.strain` and `api.cinder` are removed from Skill Trees.
- Skill Trees keeps the Cinder trees themselves: `cinder_milestone` trees with POWER-* nodes, the 13-point wallet, points and unlocks.
- **New `api.accounts`** (contract `ag-tree-accounts/1`) for partner modules: `treeBySource`, `account`, `setAccount` (keeps perk Items in step, never duplicating), `grants`, `legacyData`.
  - New hooks: `ashenGateSkillTrees.progressChanged` after every account write, and `ashenGateSkillTrees.checkProgress`, which lets a partner refuse points or an unlock with a reason. For example, Cinders allows only a Cinder's bearer to gain progress on its tree.
  - Skill Trees names no partner and works the same without one.
- **Saved data:** nothing is rewritten. Anything 0.15.0/0.16.0 saved (Strain config, Cinder records, bearer pointers) stays where it was, readable through `api.accounts.legacyData()`. Ashen Gate | Cinders adopts it once (re-runnable). Strain on characters (`flags.ashen-gate-strain`) was never Skill Trees' data and is unchanged.

## 0.16.0 — 2026-10-21

Cinders: each Cinder keeps its own progress and moves between bearers; Push and Backfire.
- **Cinder instances.** A Cinder is now a thing of its own, made from a Cinder (MUT-*) definition. It keeps its points and unlocked powers wherever it goes. New GM-only **Cinders** tab: **New Cinder**, **Bind**, **Transfer**, **Unbind**, and a **Check** with **Repair**.
  - A bearer cannot release a Cinder; only the GM binds, transfers or unbinds it. One bearer per Cinder; a character bears at most **Cinders per character** (setting, default 1) and never two of the same kind.
  - The first time a Cinder is bound it gets **Starting Cinder points** (setting, default 1), once per Cinder. A transferred Cinder keeps its points and powers and gets no new starting point.
  - **Transfer** gives the new bearer the Cinder's power Items (never duplicates), then removes them from the previous bearer. Strain and Backfire conditions stay with the previous bearer.
  - A deleted bearer leaves the Cinder **Lost** with all its progress; bind it again any time.
  - The bearer's copy of the progress stays where the tree window reads it, so the tree, points and unlocks work as before. Once a Cinder of a kind exists, only its bearer can gain points or unlocks on that tree.
- **Move existing Cinder progress** (Cinders tab, shown when there is any): turns each character's Cinder tree progress from before 0.16.0 into a Cinder bound to that character. It shows what it will do first. It keeps the Items, adds no starting point and is safe to run again. Until it runs, those trees work as before.
- **Push.** Select an unlocked Cinder power in the tree: the **Push** section lists the Push modes it has now, with the Strain cost and Backfire chance. Push confirms first; the GM client then does the rest:
  - every Push gains Strain (at least 1), and the Backfire chance uses the Strain after the gain;
  - on a Backfire it rolls the **category** (one of the Backfire tables for that power), then the **effect** on that table, mildest first. Higher Strain adds to the effect roll (default +1 at Strain 5, +1 more every 2 Strain; Strain config `effect_roll.strain_bonus`). Perk severity modifiers add on top;
  - one chat card shows everything. If the effect names a dnd5e status with a duration, it is applied; otherwise the GM adjudicates from the card. A player's Push is rolled and recorded by the GM client (a GM must be logged in).
  - If the Strain change can't be saved, the Push doesn't happen at all.
- **Normal use at Strain 10+.** Using a Cinder power (dnd5e activity) at or above `normal_use_backfire_at` (10) backfires automatically. It adds no Strain, and the use itself is never blocked.
- **Never lethal.** Backfire effects are temporary statuses only. Dead, unconscious, exhaustion, petrified, sleeping and HP changes are refused by the definition check and by the engine. Backfire never deletes a character or a Cinder or takes its progress.
- **Perk modifiers** (on POWER-* definitions): `push.cost`, `backfire.chance`, `backfire.severity`, `strain.recovery`. They are added together; modifiers sharing a `stack` name count only the strongest. A perk opens a new Push mode by being listed in that mode's `requires.powers`. `strain.recovery` adds to a rest that already recovers Strain.
- New API `api.cinder` (contract `ag-cinder/1`), hook `ashenGateCinder.changed`. Strain config gains `effect_roll`. See the README.
- **Saved data:** additive. Cinders are stored in the GM-only definitions Journal (flag `cinders`). Bearers get `flags.ashen-gate-skill-trees.cinders` pointers. Nothing existing is rewritten until the GM runs Move existing Cinder progress.

## 0.15.0 — 2026-10-21

- **New: Strain**, one shared number per character, kept as a separate part of Skill Trees. Its data is saved on the Actor under its own flag name (`flags.ashen-gate-strain.state`), not the Skill Trees one, so it can become its own module later without changing saved data.
- **New API `api.strain`** (contract `ag-strain/1`), the single way for any module (crafting, hazards, items, spells, rests) to change Strain: `get`, `history`, `add`, `remove`, `set`, `config`, plus GM-only `previewConfigImport`, `importConfig` and `resetConfig`. Every change needs a source and a reason and goes into a short history (last 30). A change sent twice with the same `opId` only counts once. Writes run on a GM client only; players can read their own characters' Strain. Hook `ashenGateStrain.changed` fires on every client. See the README.
- **Bands and Backfire chance** come from a Strain config: the default schedule 0/5/10/20/25/35/50/60/75/90/100% for Strain 0–10, guaranteed from 10, neutral band names (`Band 0`–`Band 6`), no maximum (Strain can go past 10). Campaign band names arrive by importing a config file (`ag-strain-config/0.1`).
- **Rest recovery:** a long rest removes 1 Strain and a short rest 0 (both in the config). It is taken from dnd5e's rest chat message, once per rest.
- **GM Setup → Strain** shows the bands, chances and rules, with Import / Export / Reset to Defaults for the config. It never changes character Strain.
- Cinder Push and Backfire are not in this version. No existing saved data changes; no migration needed.

## 0.14.0 — 2026-10-20

- **New API `embed.mount(element, {actorId, mode: 'character'})`** so a partner module (Character Hub) can show a compact list of a character's trees: points, Available now perks with a real **Unlock**, Unlocked perks, Locked perks with the reason, and Open tree. Returns `{unmount, refresh}` and refreshes itself on changes. See the README.
- Unlock goes through the same confirm and checks as the window (players' unlocks are done by the GM client). Players see the published trees only. The full graph and GM tools stay in the window.
- The Skill Trees window is unchanged. No saved data changes.

## 0.13.0 — 2026-10-20

- **New read-only API `pointsSummary(actor)`** for partner modules (Character Hub): `[{treeId, name, kind, level, earned, spent, available}]`, one row per tree the caller can see. Profession trees earn 1 point per Profession Ledger level (`null` when the Ledger is unavailable); other trees earn GM-awarded points.
- GM or the Actor's owner only; anyone else is refused (`Actor access denied`), and players are refused while Skill Trees Player Access is off. Additive only: no saved data changes.

## 0.12.0 — 2026-10-19

Review, undo and older Ledger perk choices for profession trees.
- **Review** (GM): when a lower profession level leaves perks above it, click **Review** on the tree's banner or in the GM's whisper. One dialog lists the flagged perks, each with **Keep** (preselected) or **Remove**, plus an optional reason. Removals happen in dependency order. If removing a perk would leave a kept perk without its prerequisite, nothing changes and the dialog says which perk.
- **Undo** (GM): each pick, GM grant, removal and keep in a character's **History** has an **Undo** button. A removed perk comes back exactly as it was on the sheet (uses, edits) when its data was kept (the last 10 removals), otherwise as a fresh copy. Undo refuses when the tree changed underneath or the change was already undone.
- **Import Ledger perk choices** (GM Setup → Developer Tools): finds perks saved as chosen in older Profession Ledger data and shows what would happen first. On confirm it allocates them on the matching profession tree. A perk Item already on the sheet is linked, not copied again. Unknown perks are left alone. The Ledger's own record is not changed. Safe to run again. Characters this leaves above their level are flagged for review.
- New API: `resolve`, `undo`, `importLedgerPerkChoices`. History entries now carry an `id`. No other saved-data change.

## 0.11.0 — 2026-10-19

Profession trees now work. The Profession Ledger owns XP and level; Skill Trees owns which perks are picked and the perk Items.
- **Points from the Ledger level:** 1 point per profession level, level 1 included (level 16 = 16 points). A profession tree has 24 perks, so a character picks 16. Every profession perk costs 1 point (a perk's own point cost is ignored here). The sidebar shows *x of y points used · 24 perks in this tree*.
- **Level gates:** each perk needs the level of its tier: Apprentice 1, Journeyman 4, Expert 7, Artisan 10, Master 13. A node's own minimum level can raise this, never lower it. Prerequisites and exclusions work as on other trees.
- **Players pick their own** perks while a GM is logged in. The GM client checks the level, points and prerequisites and adds the perk Item. There is no approval step. Players cannot undo a pick.
- **GM controls** (select a profession tree):
  - A **Characters** list shows every character on that tree: level, points used, and *Needs review* or *n to choose*. Click a name to switch to that character.
  - **Remove (point returned):** takes the perk off the sheet, with an optional reason.
  - **Grant (GM override):** gives a perk whatever the points, level or prerequisites. A reason is required.
  - **Keep at this level:** keeps a perk the level no longer covers.
  - **History:** each character's last 50 picks, removals, grants and keeps, with who and why.
- **Lowering the level never removes anything.** If perks are left above the level, or more points are used than the level gives, the character is flagged. The GM gets a whisper with a **Review** button, the tree shows a banner, and the player cannot pick again until the GM keeps or removes them. Kept perks still use their points. If the level drops below the kept level, the character is flagged again.
- **Level up:** the owner gets a whisper, *n perks to choose in <tree>*, with an **Open Skill Tree** button.
- **Tree Library → Profession perk check:** a read-only report per character. It lists over-spent points, perks above the level, missing or duplicate perk Items, orphan Items, broken prerequisites and an inactive Ledger, with an **Open** button for each character.
- If the Profession Ledger (0.14.0+) is off or missing, profession trees still open and say points are unavailable. Nothing is removed. Cinder and generic trees are unchanged.
- **Saved data:** additive only. Each character's tree record gains `kept` and `history` (older records read as empty). No migration is needed.
- New API: `overrideGrant`, `keep`, `professionReport`, `reconcileProfessions`. `refund` takes an optional `{reason}`.

## 0.10.1 — 2026-10-19

- If the automatic player-view publish fails after a world perk Item changes, the GM now gets an error notification (once, until a publish works again) instead of a console-only error. Players keep seeing the previous trees until **Tree Library → Publish Player View** succeeds.
- No saved-data or permission changes.

## 0.10.0 — 2026-10-19

- New GM-only **Tree Library** tab: New Tree, Export Selected / All Trees, Saved data check, **Give Missing Perks**, Publish Player View and Backup Actor Tree Progress. All work as before.
- **GM Setup** now holds settings only: Player Access (plus Initialize GM Storage on a fresh world) and the Developer Tools (QA fixtures, legacy review).
- No saved-data changes. Player views, import APIs and permissions are unchanged.

## 0.9.0 — 2026-10-19

- **New layout.** The window is two panes: a collapsible sidebar (tree and character pickers, points, Player Preview / Edit Layout, the selected perk with its actions, the Perks list, Tree as a list) and a tall canvas that scrolls and zooms (Ctrl + mouse wheel, drag empty canvas to pan). On narrow windows the sidebar becomes a drawer opened with **Menu**. Scroll position is kept when you click a node. Every existing function is unchanged.
- **Smaller nodes.** Compact is the new default (names wrap to two lines; the full name is in the tooltip). Each tree can switch to Normal in **Edit Layout → Appearance**.
- **Corner tooltip.** Hover or Tab to a node, or select it: a small card in the top-right of the canvas shows name, cost, short text, prerequisites and Locked / Available / Unlocked. Press Enter or Space to select a focused node.
- **Level / tier bands.** In Appearance a GM can add bands (level, optional name, where it starts) with an optional icon picked with the Foundry file browser; the icon shows behind the level badge, with a built-in icon when empty. Players see them.
- **Canvas background.** Appearance also sets a background image (Cover, Tile or Fixed) with an opacity slider. If the file is missing the canvas simply shows no image.
- Saved data: three optional, additive tree fields (`nodeSize`, `background`, `tiers`); nothing existing is rewritten. Images must be local files or https addresses on The Forge (assets.forge-vtt.com or another *.forge-vtt.com host), as png, jpg, webp, gif, svg or avif; every other address and anything unsafe is dropped on save, import and publish. Players' view carries the same three fields.

## 0.8.1 — 2026-10-19

- Importing trees through General Manager no longer needs a manual "Initialize GM Storage" first. The import creates the module's own GM-only definitions Journal (no player access) when it is missing and says so in the result. Nothing else about storage changed; the GM Setup button still works.

## 0.8.0 — 2026-10-19

- Every node is now a world perk (`PERK-*`, or `POWER-*` on Cinder trees). Name, text, picture and point cost come from the perk. Add perks by dragging them from the Items sidebar or the Perks list, or with **Add**. **Assign Perk** turns an older custom node into a perk node. No more custom nodes.
- Unlocking adds the perk to the character sheet (a tagged copy, never twice). Players unlock their own characters while a GM is logged in; the GM client checks and writes. GM **Refund** and **Reset Tree** give points back and remove the perk from the sheet. A perk missing from the world is reported and nothing is unlocked. Profession trees stay read-only (the Ledger owns them).
- Clearer graph: arrows from prerequisite to the perk it opens (they follow nodes while you drag), dashed OR arrows, red ✕ exclusion lines, a legend, and the same information as text in the inspector and **Tree as a list**. Prerequisites, OR groups and exclusions are set in a table in Edit Properties.
- Removed Skill Trees' own Import Tree Layout JSON button (it did nothing: the window re-rendered right after opening the file picker, which dropped the file listener). Import tree files through General Manager. Export buttons stay for backups. Tree files are now `ag-skill-trees/0.3`; 0.2 files still import.
- **GM Setup → Saved data check** lists custom nodes and perks missing from the world; **Give Missing Perks** adds Items for unlocks made earlier. Saved trees and Actor progress are read as they are; nothing is rewritten or dropped.

## 0.7.0 — 2026-10-19

- New GM-only, UI-less `api.previewTreeImport(pack, {mode})` and `api.importTrees(pack, {mode})` so General Manager's single importer can hand tree layouts over. New trees are created; existing ones are kept (or, with mode `update`, replaced; purchased nodes stay protected). Actor progress is never touched.

## 0.6.3 — 2026-10-18

- Fix: the shared Ashen Gate launcher group now sits above the Actors sidebar header instead of inside it, so Foundry's Create Actor / Create Folder buttons show again. Tighter padding around the group.

## 0.6.5 — 2026-10-19

- Actors sidebar launcher joins the shared two-column grid in the fixed order. Buttons wrap their labels instead of clipping, use the Ashen Gate theme tokens for hover/focus, and the grid reflows with no gap when a module is off or hidden by Player Access.

## 0.6.4 — 2026-10-18

- New look from the shared Ashen Gate UI kit (`styles/ag-ui.css`): cleaner type, consistent padding, header, tabs, buttons and fields that match every other Ashen Gate module.
- Follows the appearance chosen in General Manager, live, with no reload. Without Manager it uses the built-in Standard look.
- Dropdowns no longer cut off the bottom of their text.
- The Actors-sidebar launcher buttons now match the Manager and Location Builder buttons in the Items sidebar, with padding inside the sidebar edges.

## 0.6.1 — 2026-10-18

- Moved to the `ashen-gate-foundry` repository. No gameplay changes.
- Installs and updates through the manifest URL; releases are built automatically.

## 0.6.2 — 2026-10-18

- Actors sidebar: the launcher button now joins one shared "Ashen Gate" group at the top of the Actors sidebar, with the same style as the other modules' buttons and a fixed order: Profession Ledger, Skill Trees, Quest Log, Factions & Renown, Headquarters, Utilities (#2).
- Re-rendering the sidebar no longer duplicates the button; Player Access still hides it, and the group disappears when it has no buttons.

## v0.6.0 Alpha — 2026-10-17 (local, unpublished)

- AG-WORK-0011 + FB-2026-10-16-001: Actors launch button joins single shared launcher shelf, consistent direct-child module/order metadata (rank 30), with idempotent same-group sorting and Player Access protection.
- FB-2026-10-16-003 / AG-FOUNDRY-DEV/1.7: compact Player Access control and GM Setup actions, medium startup window and width-responsive canvas/inspector.
- Replace GM-only Add Demo Trees action with Install QA Fixture Records / Reset QA Fixture, creating tagged real Foundry Actor/Item/Journal-backed tree records and preventing cleanup of progress owned by unrelated Actors; existing demos and Actor data remain unchanged.
- Prevent disabled-perk-action confusion: `PERK-*` linked nodes cannot show an enabled generic-wallet Record Unlock button.
- Drop stale closed-window singleton for clean reopen. Release v0.6.0 because installable source/UI/features changed.
- 61/61 local Node tests passed; live Foundry not run; no GitHub commit.

## v0.6.0 Alpha — 2026-10-17 (local, unpublished)

- AG-WORK-0011 + FB-2026-10-16-001: Actors launch button joins single shared launcher shelf, consistent direct-child module/order metadata (rank 30), with idempotent same-group sorting and Player Access protection.
- FB-2026-10-16-003 / AG-FOUNDRY-DEV/1.7: compact Player Access control and GM Setup actions, medium startup window and width-responsive canvas/inspector.
- Replace GM-only Add Demo Trees action with Install QA Fixture Records / Reset QA Fixture, creating tagged real Foundry Actor/Item/Journal-backed tree records and preventing cleanup of progress owned by unrelated Actors; existing demos and Actor data remain unchanged.
- Prevent disabled-perk-action confusion: `PERK-*` linked nodes cannot show an enabled generic-wallet Record Unlock button.
- Drop stale closed-window singleton for clean reopen. Release v0.6.0 because installable source/UI/features changed.
- 61/61 local Node tests passed; live Foundry not run; no GitHub commit.

# Changelog

## v0.5.1 — AG-WORK-0013 consumer permission hardening (2026-10-16)

- Ignore caller-supplied viewer in world-native definition lookups; use Foundry `game.user`. Opaque `not_found` for non-GM duplicate/type/version/lifecycle failures.
- Permit `publicForAll` only for the real GM; Observer callback errors fail closed; exact `expectedVersion` supported for GM diagnostics.
- 5 targeted local consumer regressions; 52/52 existing-plus-new tests pass. No mutable state change, compendium adapter not yet integrated, no live Foundry test.


## v0.5.0 — AG-WORK-0011 / 0016 implementation (2026-10-16)

**Scope:** AG-WORK-0011 (Foundry Tooling) and AG-WORK-0016 (shared UI reference).

**Verified source baseline:** the actual prior ZIP in this conversation; Work Queue compatibility-report version numbers were not installable source releases.

**New:** temporary read-only canonical source-ID lookup of active native world documents; strict duplicate/archive and player access handling; a provenance-preserving, fail-closed check for imported materials and perks; Actors launcher rank cooperation; baseline --ag-* CSS token fallbacks.

**Specific authority safeguard:** Skill Trees cannot purchase Profession PERK-* using Cinder/generic tree points; Profession selection remains Ledger-owned until the Tim source contract is tested.

**Missing in this Alpha:** live Foundry 14 tests; Tim/Manager round-trip for structured Recipe/Perk data; compendium lookup; approved resolver provider version; full live Manager skin subscription. These are NOT claimed implemented.

**State migration:** none; existing settings and Actor flags are unchanged. No automatic grants or source reimports.

**Versioning:** first actual installable successor to the confirmed release, not a repackage of a claimed nonexistent 0.6.0/0.5.0 checkpoint.




## v0.4.0 — Player Access contract (DEC-0072; 2026-10-15)

- Adds independently registered GM-restricted world Boolean setting `playerAccessEnabled` and optional interoperability API `game.modules.get('ashen-gate-skill-trees').api.playerAccess`: `contract: ag-player-access/1`, `getState()`, `setEnabled(boolean)`.
- **Existing-player-interface upgrade default: Visible**. The setting begins `true` if it did not previously exist; a GM may switch to Hidden locally in GM Setup / Module Settings or centrally from a Manager supporting the contract.
- Hidden removes the Actors launcher for non-GMs, closes rendered player windows on setting sync, and rejects public opening paths (including macro/API and direct app renders); re-enabling restores the button. GMs remain able to open and administer the module. Player permissions, record visibility and role controls still apply when Visible.
- Does not remove, migrate, reset, regrant or disable stored progression, owned Features, Items, recipes, tree layouts, gathering awards or ordinary Foundry effects. No gameplay balance or canonical schemas altered.
- Local UI enhancement: real GM Setup Player Access status + Hide/Show button, independent of Manager. Sensitive tool buttons remain separately GM-only.
- Implements approved DEC-0072 with `foundry/integration/PLAYER_ACCESS_CONTRACT.md` and Foundry development standard AG-FOUNDRY-DEV/1.4 at GitHub `7cc5895eef480e0f6e3b62db4ab07d9e91616b5e`; `foundry.folder_path` remains Manager/content-author responsibility.
- Automated tests: **30 passed; zero failed**. No live Foundry V14 or multi-client test, no UI screenshots. The manager's centralized panel is a **separate build** and must be tested after Borris releases it.
## 0.3.0 — Shared UI/development-standard alignment (2026-10-15)

- Follow AG-FOUNDRY-DEV/1.3, DEC-0068–0071: versioned Ashen Gate window identity, fixed top-level `Skill Trees | GM Setup` navigation and clearer player/GM boundaries.
- Move import, export, public publication and backup actions to GM Setup; put demos and legacy migration in a GM-only, explicitly experimental Developer Tools area.
- Preserve accessible player Actors sidebar launcher, GM-guarded operations, canonical source namespace checks and Foundry's separate Item/Journal folder ownership.
- Keep layout wire format `ag-skill-trees/0.2`, private GM Journal and Actor `progressV2` unchanged. No migration, rewards, or Profession XP authority shift.
- Add version/audience/layout checks to local automated tests. Full Foundry V14 GM/player click-through and screenshots remain pending.

## 0.2.1 — Archie cross-contract safeguards (2026-10-15)

- Enforce Profession `PERK-*` and Cinder `POWER-*` Feature bindings; `HPERK-*` stays with Hirelings (DEC-0062/0063).
- Reject wrong-domain Feature drag/drop and layout JSON imports; preserve legacy POWER references using `unlocks_perk` with a warning.
- Keep canonical `ag-source-package/0.1` and generated Manager `ag-foundry-import/0.2` files separate from Skill Trees `ag-skill-trees/0.2` layouts (DEC-0067).
- Retain Actor progress flags and GM private layouts unchanged.

## 0.2.0 — Visual multi-system prototype (2026-10-15)

- Keep module ID `ashen-gate-skill-trees`; do not automatically modify v0.1 Actor flags or TheRipper Journals.
- Split private GM-owned graph definitions from redacted player world projections.
- Add GM tree editing (drop imported Features, drag nodes, connect prerequisites, OR/AND/exclusions, undo/redo, import/export).
- Replace old sequential-stage assumption with DAG-based prerequisite validation.
- Add capped (13 lifetime) Cinder milestone wallets and separate configurable generic wallets; GM-managed point awards and unlocks.
- Replace player purchase with private GM request pending an authoritative server-side authorization flow.
- Keep Profession trees read-only pending Tim/Ledger adapter; disable implicit Feature granting and experimental XP purchases.
- Add legacy v0.1 hidden-draft migration preview and GM backup+clear for legacy world settings.

**Not included:** real Cinder/Profession content, World Item grants, secure self-spend, battle-tested multiplayer permission or item rewards, automated actual Foundry V14 verification.
