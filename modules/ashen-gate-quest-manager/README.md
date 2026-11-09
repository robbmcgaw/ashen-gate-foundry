# Ashen Gate | Quest Log

Module ID `ashen-gate-quest-manager` · Foundry V14 · dnd5e. Quest, Work Order and Contract objectives with a Party log and per-character Individual logs, GM-driven reveal, progress and rewards, and GM-only Assignment records. Open it from **Actors sidebar → Quest Log** (players when **GM Setup → Player Access** is on).

**Sidebar folders.** Held reward copies file under **Ashen Gate / Backups / Quest Rewards**; quest journals under **Ashen Gate / Quests**; see docs/folder-convention.md.

## Tabs

- **Party** and **Individual:** what players can see. Tick **Track** on a quest, then **Show objectives overlay** (right end of the toolbar) for a small on-screen tracker (display only; it does not change progress). Individual is scoped to the character's owner.
- **Quests** (GM): every quest, order and contract as one line (0.26.0): title and status always, then progress, visible to players or GM only, kind and level, location, giver and last change as the list column widens; the chevron opens a row with every fact in place (full title, type, level, visibility, location, giver or faction (a typed ref when the quest names one, otherwise its source / issuer notes as the Source line), audience, tags, rewards, last change). Facts: giver or faction (a typed ref when the quest names one, otherwise its source / issuer notes as the Source line), audience (party, or the individual character), objectives done (e.g. 2/5), rewards (item rewards and the suggested-rewards text) and when it last changed. Views with counts under the tabs: All, Drafts, Hidden, Active (Available or Active), Completed / Failed, Orders, Contracts. The toolbar has search (title, ID, location, giver, tags), **Filters (n)** (type, location and visibility in a second row), group (status, location, type, giver) and sort (title, status, location, recently changed, type, ID); **New quest** is on the right. Import JSON… (with a preview) and Export JSON sit under *Advanced: import here, or use General Manager* at the end of the list; General Manager's importer is the usual path. Your view, sort, grouping and editor sections are remembered for you. Tick cards for bulk actions (a row above the list): set status, hide, reveal, duplicate (a GM-only draft copy) and delete (asks first). A bulk reveal never publishes a draft. The editor has sections that fold (Basics, Audience, Objectives, Rewards, Campaign status and reveal, GM notes, Advanced: source JSON) and one save bar at the bottom: Cancel, an unsaved-changes note, **Save changes**. Item rewards save as you change them (*Applies now*); delegated assignments have their own section after the save bar with **Save assignment**. Drafts are never shown to players.
- **Bounty Board:** postings the GM pins for the players (0.33.0, see *Bounty Board* below).
- **Journal:** session notes in an open book, for players and the GM (see *Game Journal* below).
- **GM Setup** (GM): Player access, players' screens (including whether a quest you show opens on their screens) and compendium pack IDs, saved together with **Save Changes**.

Three objective types share one model: `QUEST-*`, `ORDER-*` (crafting, production or creative work order) and `CONTRACT-*`. Hidden / Available / Active / Completed / Failed are campaign statuses, separate from a source definition's own `status` (draft, approved, …). `ASSIGN-*` Assignments are GM-only execution records attached to an objective; they make no automatic Faction, Profession, Location or Headquarters changes.

## Game Journal (0.16.0, updated 0.21.0)

Socket (0.33.2): the New session and Rename session requests go to the connected GM clients only, and the answer to the player who asked only.

- **New session** (GM or a player; a player needs a GM connected) creates *Session N* (`SESSION-001`, `SESSION-002`, …) with a party journal and one journal per player user. Name and optional subtitle can be changed by the GM and by whoever started it.
- Players switch between **My journal** and **Party journal**; the GM picks the party journal or any player's journal (read only) from **Journal**. Search covers session names and the pages the viewer may read.
- Toolbar: bold, italic, underline, strikethrough, highlight, title heading, heading, subheading, normal text, bulleted and numbered lists, quote and divider. Stored as HTML with those tags only (no attributes, no links, images or scripts). **Auto format…** previews a conservative tidy-up (spacing, blank lines, bullet and numbered lines to lists, punctuation spacing, lone `Title:`/ALL CAPS lines to headings) and **Undo auto format** reverses it.
- The top of the page is two rows: the title (with date and subtitle) with *Whose journal* and **More…**, then the formatting toolbar. **More…** holds the exports, Rename session…, Show archived sessions, Archive / Restore and Delete session….
- GM only: **GM-only notes** under the party journal (its own page, NONE for every player; refused to players in the API and left out of Export This Session by default); the session **Date** (set in the rename form; automatic until changed); **Delete session…** on an archived session. The title reads *Session N - name*.
- Saves on leaving the book, on **Save** / Ctrl+S, and before switching or closing. A page someone else saved meanwhile asks before it is replaced.
- Export: **Export Journal** (your own journal, or for the GM the player journal on screen), **Export Group Journal**, and for the GM **Export GM Journal** each download every session (the GM: archived ones too) oldest first as one Markdown file; **Export This Session** (GM) downloads only the open session. GM: **Archive session** (hidden from players, read only, nothing deleted) and **Restore session**.
- Storage: one JournalEntry per session in *Ashen Gate / Quests / Game Journal*. Entry: OBSERVER for everyone. Party page: OWNER for everyone. A player's page: OWNER for that player, NONE for the other players. Foundry's own ownership lets players write their pages with no GM connected, and stops them writing anyone else's; Quest Log's API checks the same rules before every read and write. These entries are also listed in Foundry's Journal sidebar under that folder (a player opening one sees the party page and their own only).
- API `api.journal` (`ag-quest-journal/1`): `isAvailable()`, `list({archived})`, `get(id)`, `pages(id)`, `read(id, target)`, `write(id, target, html, {base, force})`, `create({name, subtitle})`, `rename(id, {name, subtitle})`, `search(query)`; GM only: `archive(id)`, `restore(id)`, `remove(id)` (archived sessions only), `exportMarkdown(id, {includeGmNotes})`. `rename` also takes `date` (`YYYY-MM-DD`, GM only). `target` is `'me'`, `'party'` or a player's user id; `'gm-notes'` is the GM-only page (GM only).

## Item rewards (0.11.0)

In the quest editor (Quests tab), **Item rewards** sits in the *Rewards* section. Drop items on it from a character or NPC sheet, a compendium or the Items sidebar; each change saves at once.
- Per row: quantity, **Shown to players** (after it's completed, the default; while the quest is visible; never), and **Goes to** (one chosen character, the default; each character; split). Goes to is fixed on individual quests.
- An item dropped from a sheet is copied into a GM-only Items folder, **Ashen Gate / Backups / Quest Rewards**; the character or NPC keeps its item. Removing the row (asks first) deletes that held copy.
- Folders are refused ("Drop items one at a time."), and so is anything that isn't an item.
- Players see the rewards their row allows (name, picture and quantity only) under **Rewards** in the quest.
- *Rewards handled outside Quest Log* is the old checkbox, unchanged.
- API (GM only, contract `ag-quest-rewards/1`): `api.rewards.list(questId)`, `addFromDrop(questId, dropData)`, `update(questId, key, {quantity, visibility, recipient})`, `remove(questId, key)`.

## Giving rewards (0.12.0)

Every grant is started and confirmed by the GM; nothing is ever taken from anyone.
- Set a quest to **Completed** and save: if anything is still owed, the **Give rewards** panel opens under the reward list (or press **Give rewards** in its head). Tick what to give, pick the character for "One character", untick characters for "Each character", or share out "Split" in whole numbers. **Will receive** shows the result; **Grant rewards** asks first, then lists what each character got. **Not now** leaves the rewards pending.
- Party characters are the characters players own; individual quests always give to their character.
- Each character's items are created in one go, or not at all. Containers arrive with their contents. Each grant is a new item (no stacking).
- A reward is never given twice in the same round: saving Completed again offers only what is still owed, and a crash between creating items and saving the record is repaired from the items' tags.
- **Grant again** on a given row (asks first) lets you give it once more.
- Drag a row onto a character sheet to give it to that character (GM only, recorded; a second drop says "Already given to …").
- A whispered chat card goes to the GMs and the players who own the recipients. With Character Hub 0.25.0 or later, the character's Journey records the reward.
- Players see who got what nowhere; their quest counts as rewarded once every reward they can see is given (or the checkbox is ticked).
- API (GM only): `api.rewards.grantable(questId)`, `grant(questId, choices)`, `grantAgain(questId, rewardKey, {confirm: true})`.

## Item rewards in quest files (0.13.0)

A quest record can list item rewards in `outcomes.item_rewards` (at most 50):

```json
"outcomes": {
  "description": "[TEST] Coin reward is GM-handled.",
  "item_rewards": [
    {"item_id": "ITEM-TEST-HEALING-DRAUGHT", "quantity": 2, "recipient": "each"},
    {"item_id": "ITEM-TEST-RUSTED-BLADE", "visibility": "gm", "note": "[TEST] If slain."}
  ]
}
```

| Field | Rule |
|---|---|
| `item_id` | Required. An `ITEM-*` id, a `REC-*` recipe id or a `MAT-*` material id (0.18.2), unique within the quest. Never a Foundry uuid. |
| `quantity` | Optional whole number, 1 or more (default 1). |
| `visibility` | Optional: `on_complete` (default), `shown` or `gm`. |
| `recipient` | Optional: `chosen` (default), `each` or `split`. |
| `note` | Optional, up to 300 characters, shown to the GM only. |

- Unknown keys, a `uuid`, a duplicate `item_id`, a bad value or more than 50 entries stop the import with an error naming the quest and the entry.
- The item itself is imported as an Item (in the same file, the same bundle or earlier). General Manager imports each Recipe record as its recipe Item and each Material record as its material Item, matched by the `REC-*` / `MAT-*` id. A given recipe Item arrives as an ordinary recipe Item with its source intact, so the character can learn it with Learn in the Profession Ledger. If the world has no item with that id yet, the import warns and still brings the quest in; the row shows Missing until the item arrives.
- Reimporting with *update* keeps the GM's changes (quantity, visibility, recipient, removed rows) and every grant. A reward taken out of the file that was already given stays in the GM list as "No longer in the quest".
- Examples and common mistakes: `docs/fixtures/item-rewards/` (`quest-recipe-rewards.json` shows REC/MAT rewards) (check with `node scripts/validate-content.mjs`).

## Superseded ids (0.25.0)

`api.supersedeIds({OLD: 'NEW'}, {dryRun})` (GM only, safe to run again) renames an id a quest names (giver, faction, typed link) and the remembered link name; progress is untouched. General Manager calls it when you apply a package with `supersedes`. See `docs/supersedes-schema.md`.

## Show to Players (0.28.0)

GM only. At the top of a quest's editor (Quests tab), **Show to Players** pops the small tracked-objectives window on every other connected player's screen that may see the quest (0.30.0: it no longer opens the Quest Log). A character-only (Individual) quest goes only to the players who own that character, and you see "Shown to N players".

- If the quest is not visible to players yet, you are asked **Reveal it, then show it?** first. Nothing is revealed without that confirmation. A Hidden quest is revealed and set to Available; drafts and GM-only definitions are refused.
- On the player's screen the tracker pops (or is refreshed and brought forward). A player who tracks nothing visible gets the quest tracked; one who already tracks something keeps it and gets a notification naming the quest; a quest with nothing revealed yet gives the notification only. An open Quest Log is only refreshed. The tracker header has an **Open Quest Log** button. With Player Access off nothing is sent.
- 0.30.0: **Hide from players** / **Reveal to players** on each Party and Individual row (GM only, reversible; status, progress and notes are kept). Since 0.33.11 they sit in the row's **More actions** menu (the three dots at the end of the row; Escape closes it and focus stays on the dots), so the narrow list keeps one line per quest.
- GM Setup > Players' screens: **Open the tracked-objectives window on players' screens when the GM shows or reveals a quest** (0.33.11: one setting; it replaced two). On: Show to Players and a newly revealed quest pop the window for each player who may see the quest. Off: players only get a notification. It starts as on if either of the two older settings was on, and nothing is rewritten until you press Save Changes in GM Setup.
- Only an opaque key goes over the socket. Each player's client checks the sender is a GM and that the player may see the quest before opening it; if not, nothing opens and no message appears.

## Bounty Board (0.33.0)

A tab for players and the GM. The GM **pins** any quest, order or contract as a posting; players see a card and can **accept** it.

**GM.** Pin from a quest's editor (**Post to board**, or **Unpin from board**), or tick quests and use **Post to board…** in the bulk bar (drafts, GM-only definitions and archived quests are skipped). On the Bounty Board tab pick a posting to edit its card and press **Save posting**; **Move up** / **Move down** set the order players see (buttons, so keyboard users can reorder too); **Unpin** takes it off and keeps its text. Each row says who accepted. **Pinning is not revealing:** a hidden quest shows only its card, and **Reveal to players** (or the usual reveal) is a separate step.

**Posting fields** (all optional): board title, pitch, poster, difficulty or level, reward summary, up to six tags (groups on the player view; your tags are remembered), expiry note (text only; nothing is removed by itself). Defaults: the quest's title; its public description as the pitch, only once players can already see the quest; the item rewards set to *Shown* as the reward. Private outcome notes are never used.

**Player.** Cards grouped by first tag, each with a state word (Open, Accepted, Completed, Failed). **Accept posting** adds the quest to your tracked list (the same list as **Track**) and is remembered per player; **Open quest** shows when the quest is visible to you. Needs Player Access, or being a Test player. Accepting does not reveal anything: for a quest the GM has not revealed, you see "Accepted" and the details arrive in your tracker when the GM reveals it.

**What is stored.** A card is a small Journal under Ashen Gate / Quests / Quest Board holding only the card fields; the posting is `state.board` on the quest (GM-only play state, `{v:1, pinned, order, title, pitch, poster, reward, difficulty, expiry, tags}`; no `board` means not on the board, so there is no migration); acceptances are the User flag `board`; remembered tags are the world setting `boardTags`. Export JSON (definitions only) does not include postings. The backup that **Delete…** downloads has them under `states`, and importing a quest never changes its posting.

**API (`ag-bounty-board/1`, `api.board`; feature-detect it).**

```js
const board = game.modules.get('ashen-gate-quest-manager')?.api?.board;
if (board) {
  // GM only (refused for players in the API itself)
  await board.pin('QUEST-EXAMPLE', {title: 'Slay the Cinder King', tags: ['Hunt'], poster: 'Warden Vale'});
  await board.update('QUEST-EXAMPLE', {reward: '200 gp'});     // only the fields given change; '' clears one
  await board.reorder(['QUEST-EXAMPLE']);                       // listed first, in that order
  board.list();                                                 // posted quests in order: {questId, name, kind, posting, card, state, playerVisible, acceptedBy, ...}
  await board.unpin('QUEST-EXAMPLE');                           // text kept; false if it was not posted
  // Players (and a GM previewing)
  board.mine();                                                 // [{questId, kind, title, pitch, poster, reward, tags, difficulty, expiry, order, state, scope, actorId, status, accepted, canOpen}]
  await board.accept('QUEST-EXAMPLE');                          // {status: 'accepted' | 'already_accepted', canOpen}
}
```

`list`, `pin`, `unpin`, `update`, `reorder` and `tags` throw for anyone who is not a GM. `mine` and `accept` need Player Access (or Test player); a GM cannot `accept`. `pin` refuses drafts, GM-only definitions and archived quests, unknown fields and over-long text.

**Check in Forge.** (1) As GM, Quests tab > a hidden quest > **Post to board**; confirm the prompt. (2) Bounty Board tab: edit its title, pitch and tags, **Save posting**. (3) Log in as a player (or a Test player) > Quest Log > Bounty Board: the card shows, with no objectives or quest text. (4) **Accept posting**: the card says Accepted; as GM the row says who accepted. (5) As GM, open the row's **More actions** (three dots) > **Reveal to players**; the player's tracker now shows the quest. (6) Back on the GM board use **Move down** with the keyboard (Tab to the arrow, Enter) and check the player's order changes. (7) **Unpin**: the card disappears for the player.

## Select, Archive and Delete (0.29.0)

GM only. On the Quests tab, tick quests (or **Select all N shown** after narrowing with Search, Filters → Source pack / **Id starts with** / Type / Location, or the status views). **Archive…** previews, then hides them from the list and from players, keeping status, progress, notes and rewards; **Undo** for 30 seconds; the **Archived** view lists them and **Restore…** brings them back. **Delete…** previews, downloads a JSON backup of exactly those quests, then asks **Delete N quests** (Cancel is the default); quests with assignments are skipped. Archived quests stay archived when Manager imports them again.

API (GM only): `previewBulk('archive'|'restore'|'delete', ids)`, `archiveQuests(ids, {source, reason})` → `{archived, alreadyArchived, skipped: [{id, reason}]}`, `restoreQuests(ids, {source})` → `{restored, skipped}`, `deleteQuests(ids)` → `{done, failed, skipped, backup}`, `idsWithPrefix(prefix, {archived})`, `countArchived()`, `listQuests({includeArchived})`.

## Relation to other modules

**Links to people (0.33.1).** The Quest giver picker in a quest's Links lists the people of Codex's **People** (`api.people.list`, GM only). If People is not available it uses General Manager's deprecated `api.codex.list` only when that returns a list; with neither, the giver link is kept read-only.

Independent. General Manager can hand Quest files to `api.previewQuestImport` / `api.importQuests` (GM only); Quest's own Import keeps working. Location links appear on quests when Codex is active. Factions can reference Objective ids and only reads Quest data through feature-detected, GM-only diagnostics.

## Privacy

Source and campaign state live in GM-only Journals; players see only permission-filtered projections of revealed data. GM-only Journals must never be given player ownership.

## Public API

`game.modules.get('ashen-gate-quest-manager').api`:

```js
const api = game.modules.get('ashen-gate-quest-manager')?.api;
const result = api?.resolveObjective('QUEST-EXAMPLE', {entityType: 'Objective'});
const view = api?.getVisibleObjective('QUEST-EXAMPLE'); // sanitized player view
```

Also: `open`, `openObjective`, `board` (0.33.0, `ag-bounty-board/1`, see *Bounty Board*), `embed` (`mount`, see below), `tracking`, `listVisible`, `consumer` (`resolveObjective`, `refreshCompendiums`, `getDefinitionReaderStatus`), `assignments` (`list`, `get`, `save`, `remove`; GM only), `listQuests`, `getGMSource`, `getGMState`, `exportSource` (0.31.0: the `ag-quest-source/0.1` package the Export JSON button downloads), `setGMState`, `previewQuestImport`, `importQuests` (all GM only) and `playerAccess` (`ag-player-access/1`). Player reads need Player Access and a published, readable projection. Compendium-based definitions are configured by exact pack id in GM Setup → Compendium packs.

### `embed.mount(element, options)` (0.8.0)

Shows one character's quests inside another module's window, for example Character Hub's Ashen Gate → Quests: the Party quests and that character's Individual quests on the left (search, **Track**), the selected quest's objectives, locations, shared party notes and **Character notes** (Save) on the right, and an **Open Quest Log** button.

```js
const api = game.modules.get('ashen-gate-quest-manager')?.api;
if (api?.embed?.mount) {
  const view = api.embed.mount(element, {actorId: actor.id, mode: 'character'});
  // later: view.refresh();  view.unmount();
}
```

- `element`: a DOM element the caller owns. Quest Log replaces its contents and adds the class `agq-embed` (and, until 0.11, the old name `ag-quest-embed`; nothing is styled by it).
- `options.actorId`: the character whose Individual quests and notes are shown. `options.mode`: `'character'` (the only mode; `api.embed.modes` lists them). An unknown mode or a missing element throws.
- Returns `{unmount(), refresh()}`. It refreshes itself whenever the Quest Log window would (quest, actor, user or setting changes) and unmounts itself if the element has left the page.
- **Permission:** the same as the Quest Log window's Party and Individual tabs. Players see "Quest Log is hidden" while Player Access is off, and only quests whose published view they can read. Track and Save Character Notes go through the window's own checks (a quest must still be visible; notes need Owner on the character). GM authoring, reveal and progress are not in the embed.

## Install

Foundry or The Forge: **Add-on Modules → Install Module → Manifest URL**, paste

`https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/raw/main/modules/ashen-gate-quest-manager/module.json`

and Install. Updates arrive through Check for Updates / Forge's update button. Every version from 2026-11-09 on is also kept on the [`releases` branch](https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/tree/releases) (folder `ashen-gate-quest-manager-v<version>`) for manual install or rollback. Change history is in [CHANGELOG.md](CHANGELOG.md).

## Test players

General Manager (0.98.0+) can list "Test players" (GM Setup > General). A Test player sees the Quest Log launcher, window and tracker as if Player Access were on. Real players keep following the Quest Log's Player Access setting.

- Reads only the world setting `ashen-gate-manager.testPlayers` (an array of User ids) through this module's own copy of `ag-test-players.mjs`; it never imports Manager code. No Manager, an unregistered setting or a malformed value means no Test players, and it never throws.
- It grants no GM power: GM-only actions stay GM-only, and document permissions (Actor ownership, Item and journal permissions) are checked as for any player.
- Contract (`ag-test-players/1`) and the full list of modules: [docs/test-players.md](../../docs/test-players.md).
