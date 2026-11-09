# Ashen Gate | Headquarters

Module ID `ashen-gate-headquarters` · Foundry V14 · dnd5e. A shared Guildhall: build its layout from facilities, keep a hirelings roster, personal quarters and benefits. Facility effects are informational; this module does not apply mechanics. Open it from **Actors sidebar → Headquarters** (players when **GM Setup → Player Access** is on).

**Sidebar folders.** The private vault journal files under **Ashen Gate / Headquarters**; see docs/folder-convention.md.

## Tabs

- **Guildhall Builder** (shown as **Activation** until the GM activates the Guildhall, a one-time setup step): place acquired facilities on the Guildhall canvas by dragging, or with **Place** (first free space) and the inspector's **Move** buttons from the keyboard.
- **Personal Quarters**: per-player rooms. The GM's **Create missing player rooms** is on this tab's toolbar, with **Remove personal room…** beside it (see below).
- **Benefits**: what the installed facilities offer and whether each is active.
- **Hirelings** (GM): the hosted hirelings roster with search, a status filter, Active / Departed groups, **Add to roster**, stations, Working and permanent departures. Players don't get this tab.
- **Facilities** (GM): a guild row with the current rank and **Set rank…** (asks first), then two sub-tabs. **Facilities** lists every imported or seeded facility definition with Locked / Unlocked / Acquired status, copies owned and installed, search, filters, sort and grouping, Unlock and Acquire +1, with **Remove copy…** and **Lock again…** to take them back (see below); an **Advanced: import here, or use General Manager** fold keeps a direct JSON import and **Update definitions from a file…** (see below). Each row shows the facility's description, its suggested cost per stage (for example *Build 300 gp, 21 days*) and, in a GM-only fold, its GM notes. Each row shows its category; Group and Filters can use it. **Decorations** lists decoration objects (see below) with the same Locked / Unlocked / Acquired chip and the same Unlock, Acquire +1, Remove copy… and Lock again… actions. The Facilities list holds only real facilities. It also works before the Guildhall is activated, so facilities and decorations can be imported first.
- **GM Setup** (GM): settings only: Player Access, Guildhall and canvas settings and the guild rank table, all saved together by **Save Changes**. Unsaved changes are kept until you discard them. Developer Tools (the test-record seeder) are collapsed at the end.

State is kept in a GM-only Journal; players see filtered views.

## Facility definition fields (0.19.0)

Optional fields on a Facility record; definitions without them work unchanged and nothing saved is migrated.

- `description`: player-visible text, a string of up to 600 characters. Shown on the Facilities tab and in the Guildhall Builder and Personal Quarters inspector.
- `gm_notes`: GM-only text, a string of up to 800 characters. Kept only in the GM's private vault: the player-synced copy of the catalog, `playerView`, the embed and `exportState` never include it. Shown only in the Facilities tab's GM notes fold.
- per stage `cost`: `{gp, days, upkeep_gp?}`, whole numbers of 0 or more (`upkeep_gp` optional). **Informational only: Headquarters never charges it.** The first stage reads *Build 300 gp, 21 days*, later stages *Upgrade 600 gp, 14 days*, with *, upkeep N gp* when set.

The Benefits tab lists only the stage's `benefits` array: put a price or GM guidance in `cost` and `gm_notes`, not in benefits. See `examples/facility-example.json`.

## Decorations (0.21.0)

A decoration is a cosmetic object players place in their rooms for fun. It is a separate record type from a facility (`entity_type: "Decoration"`, id `FAC-DECOR-*`) and has **no** stages, upkeep, staffing, hirelings, slots, placement rules or links, so it never counts against the shared or personal facility limit.

Fields: `id`, `entity_type`, `status`, `version`, `scope`, `provenance`, `visibility` (`player`), `refs`, `name`, plus optional `description` (player-visible, up to 600), `gm_notes` (GM-only, up to 800, never in the player-synced copy, `playerView`, the embed or `exportState`), `art` (an image path or https URL, or empty) and `width`/`height` (squares, 1-12, default 1x1). Any other field is refused. See `examples/decoration-example.json`.

Flow, as for facilities: **Unlock**, **Acquire +1** (a copy), then place it. Players place copies from **Available Decorations** (Guildhall Builder, after Edit Guildhall) and **Decorations** (Personal Quarters) by dragging or with Place, in their own room or in the shared Guildhall, and rotate, move or take down a placed one. Taking down returns the copy to the acquired pool. Decorations may overlap each other and facilities, are drawn under facilities, and are limited to the room bounds. A decoration with no image shows its name. **Remove copy…** takes a copy away (out of its room if placed) and **Lock again…** relocks it once no copy is left. Both are enforced for the GM in the state logic.

Decorations import and update with the facilities file: a Facility and Decoration records may share one JSON array, in General Manager or under Advanced. Update definitions from a file replaces a decoration's definition and keeps its copies and placements; a new size applies to copies placed afterwards.

### Moving from decoration facilities and the old art library

Worlds before 0.21.0 held the decorations as facilities in the Decoration category, and a list of art images (the former art library) that players could place freely. On the GM's first load of 0.21.0 Headquarters moves them, once, with no action needed: each Decoration-category facility becomes a decoration with the same id (name, description, GM notes, image and size carried over; its unlock stays), its acquired copies keep their keys, and each placed copy keeps its room, position, size and rotation (the room revision changes). Each art image becomes a decoration `FAC-DECOR-ART-<8 hex digits>` (draft, unlocked, named from the file name) and each piece placed from it becomes an acquired, placed copy at the same spot. The migration only moves saved state, is safe to repeat (a second run changes nothing) and also runs inside every state change. Re-importing the facilities file afterwards (Update definitions from a file…) refreshes the definitions; it is not needed for the copies.

### Update definitions from a file…

Facilities tab, under **Advanced**. Pick the same kind of facilities file as the importer. Ids already in the catalog get their whole definition replaced (name, category, placements, description, GM notes, stages with benefits and costs); new ids are added as the importer does. Acquired copies, installations (x, y and rotation), unlocks, guild rank and stage assignments are kept; stages are matched by `key`. A preview lists **New**, **Updated**, **Unchanged** and **Refused** with counts, and nothing is written until you confirm **Update N facility definitions** (Cancel is the default). A facility is refused, and left as it is, when the file would remove a stage key some copy is at, leave an installed piece in a room its placements no longer allow, shrink or grow a piece so it no longer fits its room or overlaps another, or cut staffing below the hirelings stationed there. Running the same file again changes nothing. GM only.

### Remove copy… and Lock again…

Facilities tab, GM only, each asks first (Cancel is the default). **Remove copy…** appears on a facility that has copies. With several copies it asks which one, listing copies that are not placed first and saying where each is. A copy placed in a room is taken out of it like Uninstall: its staffing slots go, stationed hirelings are unassigned (they stay on the roster) and the room's revision changes. The facility definition, its unlock and the other copies are untouched, so removing the last copy leaves the facility Unlocked. **Lock again…** appears on an unlocked facility with no copies and returns it to Locked; it is refused while any copy is owned. A facility that the current guild rank unlocks cannot be locked (the row says *Unlocked by Guild Rank N*): lower the rank or take it off that rank's unlock list in GM Setup. If a higher rank also names the facility, the confirmation says it will unlock again at that rank. Repeating either action changes nothing.

### Remove personal room…

Personal Quarters, GM only, for the selected room (for example a player who left the game). The confirmation names the owner and counts the facilities installed, hirelings stationed and decorations placed there. On confirm: installed facilities return to the acquired pool, stationed hirelings are unassigned (they stay on the roster), the room's decorations return to the acquired decorations, and the room and its layout are removed. The shared Guildhall, other rooms and the player's character are untouched. **Create missing player rooms** makes a fresh room if the player returns. The shared Guildhall cannot be removed.

## If the private vault Journal is lost (GM only)

Private state (hirelings and their notes, private layouts) lives in a Journal named *Ashen Gate | Headquarters — Private Campaign State*, with no player access. If it is deleted (for example while cleaning up Journals) or can't be found, Headquarters stays locked for the GM and one window opens, on load and again each time the GM opens Headquarters. It never acts by itself and never deletes anything:

- **Look again** re-checks; if the Journal is back, or exactly one vault Journal exists, Headquarters reconnects to it.
- **Pick a vault journal…** reconnects to the one vault Journal found (shown by number and folder, never by id).
- **Start a new private vault…**, offered only when no vault Journal exists, asks you to type `NEW VAULT`, then creates a new GM-only Journal (default permission none) from the public Guildhall copy, points Headquarters at it and raises the save revision by one. **Hirelings, staffing, notes, history and other private-only details are gone for good and can't be rebuilt from the public copy.** If you can restore the old Journal from a backup or export, do that and choose Look again instead.
- With two or more vault Journals, or an empty or unreadable one, the window explains and offers only **Look again**: tidy or restore the Journals in Foundry first.
- Cancel leaves everything as it was. The "not ready" warning shows once per session. Players never see any of this.

## Relation to other modules

Independent. General Manager hands facility files to `api.previewFacilityImport` / `api.importFacilities` (GM only): new facilities are added and existing ids are kept. Importing never unlocks or acquires anything. Updating existing definitions is done in Headquarters itself (Facilities tab).

## Public API

`game.modules.get('ashen-gate-headquarters').api`: `open`, `playerAccess` (`ag-player-access/1`), `playerView`, `embed.mount`, `inspectFacilityRef`, and GM-only `getState`, `exportState` (0.16.0: `ag-headquarters-state-export/0.1`, see below), `getPersonnel`, `reconcileDepartures`, `previewFacilityImport`, `importFacilities`.

`api.exportState()` (GM only, read-only, writes nothing; optional: feature-detect it) returns the GM's Headquarters state as plain JSON, schema `ag-headquarters-state-export/0.1`: `{schema_version, format, active, state_revision, guild, config, headquarters, inventory, personal_layouts, facilities, hirelings}`. Before 0.16.0 it returned a raw copy of the private save with no schema, in stored order, including the editing lease and request nonces. Now rows are sorted by key, there are no timestamps of its own, facility definitions are reduced to id, name, category, status and version (the content pack holds them), and the lease and nonces are left out. General Manager's world backup uses it; see `docs/world-backup.md`.

### `playerView(actor)` (0.9.0)

Player-safe, read-only Guildhall view for one character, for partner modules such as Character Hub.

```js
game.modules.get('ashen-gate-headquarters').api.playerView(actor)
// → {active: true, guildhall: {name, rank},
//    facilities: [{key, facilityId: 'FAC-…', name, category, stage, room: 'shared'|'personal', roomOwner, benefits: [{name, description, recipient}]}],
//    hirelings: [], hirelingsPublished: false}
```

- `facilities`: facilities installed in the shared Guildhall, plus those in the personal rooms of the players who own this character (`roomOwner` is that player's name; `null` for shared). Sorted personal first, then by name. Benefits are the installed stage's informational benefits.
- `hirelings` is always `[]` and `hirelingsPublished` is `false`. The hireling roster, Working status and staffing are GM-private in Headquarters and are not published to players, so this API doesn't publish them either.
- Built from the public projection for every caller, the GM included, so it never contains personnel, staffing occupants, history or the editor lease.
- Guildhall not activated → `{active: false, guildhall: null, facilities: [], hirelings: [], hirelingsPublished: false}`.
- **Permission:** the GM, or a user with **Owner** permission on the Actor. Anyone else gets `Error('Actor access denied')`. Players also get an error while Headquarters Player Access is off.


### `embed.mount(element, options)` (0.10.0)

Shows a compact, **read-only** Guildhall view for one character inside another module's window, for example Character Hub's Ashen Gate → Base: the Guildhall's name and rank and the facilities that character may see (Guildhall rooms and their own room), each with its stage and benefits, and **Open Headquarters**. Building, staffing and everything else stay in the Headquarters window.

```js
const api = game.modules.get('ashen-gate-headquarters')?.api;
if (api?.embed?.mount) {
  const view = api.embed.mount(element, {actorId: actor.id, mode: 'character'});
  // later: view.refresh();  view.unmount();
}
```

- `element`: a DOM element the caller owns. Headquarters replaces its contents and adds the class `aghq-embed`.
- `options.actorId`: the character. `options.mode`: `'character'` (the only mode; `api.embed.modes` lists them). An unknown mode or a missing element throws.
- Returns `{unmount(), refresh()}`. It refreshes itself when the Guildhall or Player Access changes and unmounts itself if the element has left the page.
- **Permission:** the same as `playerView`: players see "The GM has hidden Headquarters." while Player Access is off; only the GM or the Actor's owner sees the view; it shows only `playerView`'s player-safe data, so other players' rooms, hirelings and private state never appear.

## Install

Foundry or The Forge: **Add-on Modules → Install Module → Manifest URL**, paste

`https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/raw/main/modules/ashen-gate-headquarters/module.json`

and Install. Updates arrive through Check for Updates / Forge's update button. Every version from 2026-11-09 on is also kept on the [`releases` branch](https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/tree/releases) (folder `ashen-gate-headquarters-v<version>`) for manual install or rollback. Change history is in [CHANGELOG.md](CHANGELOG.md).

## Test players

General Manager (0.98.0+) can list "Test players" (GM Setup > General). A Test player sees the Headquarters launcher and player view as if Player Access were on (Guildhall membership and Actor ownership still apply). Real players keep following Headquarters' Player Access setting.

- Reads only the world setting `ashen-gate-manager.testPlayers` (an array of User ids) through this module's own copy of `ag-test-players.mjs`; it never imports Manager code. No Manager, an unregistered setting or a malformed value means no Test players, and it never throws.
- It grants no GM power: GM-only actions stay GM-only, and document permissions (Actor ownership, Item and journal permissions) are checked as for any player.
- Contract (`ag-test-players/1`) and the full list of modules: [docs/test-players.md](../../docs/test-players.md).
