# Ashen Gate | Utilities

Module ID `ashen-gate-utilities` · Foundry V14 · dnd5e. Table utilities for the party: group checks and roll requests (one Rolls tab), RollTable sharing, and a shared conditions view. (The party stash, the purse and Award Gold are **Ashen Gate | Party Fund**'s since 0.51.0.) It works on its own; General Manager and the other Ashen Gate modules are not needed.

Open it from **Actors sidebar → Utilities**. The GM always sees it; players see it once **GM Setup → Player Access** is on.

## Features (GM Setup → Features)

Utilities is a bundle of small optional functions. **GM Setup → Features** has one switch per feature, saved with Save Changes, applied after you reload the world:

- **Group rolls:** the Rolls tab (Group Checks, Roll Requests, Roll Now). API group `rolls`.
- **Roll tables:** the GM-only Roll Tables tab.
- **Conditions:** the Conditions tab and overlay, icons, removal locks and controllers, and the Dock entry. API group `conditions`.

Every feature is on until you switch it off. A missing saved value means the feature's default, so updating changes nothing. A feature that is off has no tab, no Dock entry, no hooks, no socket handlers and no API group (a partner module sees it as if Utilities did not provide it), and its settings are hidden in GM Setup. Saved data (condition settings, history) is never changed or deleted; switch the feature back on and it is all there. With every feature off the window shows an empty state and the GM keeps GM Setup. The saved shape is one world setting `features` = `{ featureId: boolean }`; `module.api.features` (`ag-utilities-features/1`, GM only: `list()`, `set(id, enabled)`) reads and writes it.

## Tabs

- **Rolls:** the GM picks characters (the dnd5e Primary Party is ticked by default), skills and an optional DC, and chooses how the result works:
  - **Group result** (a Group Check): characters choose from the ticked skills, optionally several rolls each; the average of accepted totals is compared with the DC for one Success or Failure. The tally is whispered to the GM.
  - **Individual rolls** (a Roll Request): each character makes one roll of the one ticked skill; each result is shown on its own (Success/Failure per roll when a DC is set).

  Eligible connected players are prompted and roll from the compact player view (**Roll Now**, with advantage/disadvantage). Only one roll can run at a time. **End & Record** closes an incomplete one and records the remaining slots as Skipped; **Cancel Session** files it as cancelled.

  The GM's Rolls tab has two sub-tabs (0.26.0): **Current** (the running check or the last result, then **Start Rolls**, a fold that is open while nothing is running or shown; skills are toggle chips) and **History** (finished and cancelled checks, labelled Group Check or Roll Request, with per-character results, average and outcome).
- **Roll Tables** (GM; players have no Roll Tables tab since 0.26.0): draws a native RollTable and shows the result with an editable preview, whisper to chosen players, and Auto-Send. Document results are sent as `@UUID` links.
- **Conditions:** one party view of native conditions. Conditions are locked per character; the GM unlocks a character so its owner can apply and remove that character's native conditions, or turns on **Players apply and remove conditions on their own characters** in GM Setup for every character. The GM can also tick **Condition controllers** in GM Setup: those players apply and remove native conditions on every character (conditions only), are listed in the Conditions tab and can be revoked there at any time. Custom statuses stay GM only. **Pop Out Overlay** opens a per-user conditions window with a background slider (0–100 %, remembered per user; text and header stay solid). The Cinders Strain chip (`ag-strain-*` statuses) is listed read only: it follows the character's Strain, so it is never offered for Remove or Apply here (the API refuses it too). Only statuses Foundry can actually toggle are offered (Half, Three-Quarters and Total Cover are separate conditions; dnd5e's automatic effects such as encumbrance are not offered), and a refused change reads as one plain line naming the condition. Each condition shows a small icon beside its name (its own Foundry icon, or the generic one). The GM can open **Condition icons** in the Conditions tab to **Choose icon…** (any image from the file picker) or **Reset icon** per condition; the choice is saved in the world, shows in this window, the overlay and the Character Hub conditions list, and does not change token status icons. **Condition picker (0.38.0):** the condition list in the Conditions tab and in the overlay is a custom listbox (a button with the picked icon and name; a scrollable list of icon + name rows under small non-selectable group headers: Incapacitating, Movement restricting, Sensory and mental, Debilitating, Buffs and stances, Other; A to Z inside a group; empty groups hidden; unlisted ones under Other). Keys: Down/Up/Enter/Space open; Up, Down, Home, End move; Enter or Space choose; Escape closes and returns to the button; letters jump to a name. The list opens in a layer on the page, so the overlay's narrow window cannot clip it, and it flips above or shifts to stay inside the screen. Duplicates are left out of the list only (nothing is deleted from Foundry): one entry per status id, and entries with the same name (ignoring case and spacing) and a similar icon count as one, keeping dnd5e system, then Foundry core, then module statuses; different names (for example Exhausted and Exhaustion) are never merged. **Resizable list (0.39.0):** the open list has a size bar: a corner handle to drag (double-click resets), Smaller, Larger and Reset size buttons, and keys on the picker button while the list is open (Shift + arrow keys resize, Shift + Backspace resets). The size is kept between a minimum (160 x 120 px) and the screen size, saved per user on this browser (client setting `conditionPickerSize`, `{w, h}`), and applies to the Conditions tab and the overlay; nothing saved means the old automatic size. Reset size clears it. The grouping table is `scripts/condition-kinds.mjs`. GM console: `game.modules.get('ashen-gate-utilities').api.conditions.choiceReport()` lists what is shown, what was left out and which names look alike. **Overlay (0.38.0):** your own character (the one assigned to you, then any other you own) is listed first; a small person/group icon button in the overlay's top row switches **Show only my character** / **Show the whole party** (remembered per user and browser; shown only if you have a character; display only, permissions are unchanged; the window keeps its 240 px default width). **Self selection (0.39.1):** in Show only my character, a player's own character is always the selected one (the User Character when you own several, else your first), on open, on switching to Self and after any refresh; with a single character its card is fixed as selected. Show the whole party is unchanged.
- **GM Setup** (GM): Player Access and other settings.

**Where data is kept.** Utilities keeps its records (the active check, the finished checks, condition settings) in world settings. The windows and the API show players only what they may see, but world settings are sent to every connected browser, so a player who opens the browser console could read the raw records. That is fine for this table; it is not a secret store.

Player actions that change shared state (applying or removing conditions) are carried out by the active GM client, which re-checks ownership and the lock, so a GM must be logged in for those.

## Shops, the Party Fund and the party stash (moved in 0.49.0 and 0.51.0)

Shops (the Shops tab, merchant lists, buying and selling, merchant tokens, shop import) are **Ashen Gate | Merchants** (`ashen-gate-merchants`) since 0.49.0. The party purse (Deposit, Take, Change coins, Adjust, the coin log) is **Ashen Gate | Party Fund** (`ashen-gate-party-fund`) since 0.49.0, and **since 0.51.0 the party stash is the Party Fund's too**: the stash character and its items, Take, Add to stash…, Delete…, drag and drop, the stash history, **Award Gold**, the item tooltips, the take-out vote, the *Use electrum* switch and the old *Party stash* and *Item tooltips* features. The Party Fund window has Purse, Items and History tabs. Utilities keeps Rolls, Roll Tables and Conditions.

- **Nothing is lost.** The stash character and its items are not touched. The stash history (item moves and gold awards), the stash's on/off and vote settings, and the electrum switch stay in the world exactly where they are; the Party Fund reads them and copies them once under its own ids (it never changes or deletes Utilities' data). Utilities stops registering `stashEnabled`, `stashVoteRequired`, `electrumEnabled`, `stashHistory`, `stashNameMigration` and `folderNesting`; their saved values stay where they are. A saved *Party stash* feature switch is kept in the `features` setting for the Party Fund to read once.
- **Order.** Install or update **Ashen Gate | Party Fund** to 0.3.0 first, then update Utilities, reload. While Utilities is 0.50.x with the stash on, the Party Fund waits (one notice, no Dock entry, nothing served twice). Updating Utilities first is safe too: the stash and the purse are simply not served until the Party Fund is updated.
- **Pointers.** GM Setup shows one line for the Party Fund while it is not active (install and enable it) or too old (update it). There is no Party Inventory tab and no Dock button for the stash here; the Dock has one party button, the Party Fund.
- **Deprecated shim.** While the Party Fund is active, Utilities keeps the old API groups `stash`, `embed`, `currency`, `gold`, `awardGold` and `undoGoldAward` and forwards every call to the Party Fund's api (`scripts/party-shim.mjs`; each group says `deprecated: true`). It holds no state or settings. Older Character Hub and Merchants versions keep working through it; nothing in this repository uses it any more, so it can go once those are updated everywhere. New code calls the Party Fund's api (`stash`, `currency`, `gold`, `embed`). The hook `ashen-gate-utilities.electrumChanged` is relayed from `ashen-gate-party-fund.electrumChanged` for the same reason.

## Combat Rolls

The Combat Rolls panel (the Cast step, attack, damage, healing, save-spell damage and the History) is no longer part of Utilities. It is its own module, **Ashen Gate | Combat Rolls** (`ashen-gate-combat-rolls`), since Utilities 0.45.0. Its client settings and History start at their defaults there. Utilities' GM Setup shows a one-line pointer while that module is not active.

## Public API

`game.modules.get('ashen-gate-utilities').api`: `open`, `openTab` and `canOpenTab` (0.50.0, see below), `playerAccess` (`ag-player-access/1`), `conditions` (`icons.get`, `icons.set` and `icons.reset` (GM only), `isUnlocked`, `setUnlocked`, `canRemove`, `remove`, `canApply`, `apply`, `ownersManage`, `setOwnersManage`, `isController`, `controllers`, `setController`, `openOverlay`, `closeOverlay`, `isOverlayOpen`, `toggleOverlay`)and `rolls` (`open`, GM only), and `features` (GM only). While Ashen Gate | Party Fund is active, the deprecated forwarding groups `stash`, `embed`, `currency`, `gold`, `awardGold` and `undoGoldAward` are there too (see above); they are absent otherwise.

### `openTab` / `canOpenTab` (0.50.0)

`api.openTab(tab)` opens Utilities on a tab (`'rolls'`, `'conditions'`, `'tables'`, `'setup'`; `'inventory'` is gone with the stash) and returns the window; if it is already open it switches tab (asking first when GM Setup has unsaved edits). `api.canOpenTab(tab)` returns true when the current user is the GM and that tab exists right now (a tab whose feature is switched off does not). **GM only**, rejected in the API (`GM only.`); an unknown or switched-off tab throws. Partners feature-detect it and show their button only when it exists and `canOpenTab` is true; a missing API means no button:

```js
const u = game.modules.get('ashen-gate-utilities')?.api;
if (u?.openTab && u.canOpenTab('conditions')) u.openTab('conditions');
```

### `rolls.open(request)` (0.13.0, GM only)

Opens Utilities on the **Rolls** tab with the *Start Rolls* form filled in. It starts nothing: the GM reviews or changes the form and clicks **Start Rolls**.

```js
const rolls = game.modules.get('ashen-gate-utilities')?.api?.rolls;
if (game.user.isGM && rolls?.open) {
  await rolls.open({skills: ['sur'], mode: 'group', dc: 15, actorIds: ['<actorId>'], title: 'Foraging'});
  // → {app, prefill: {mode, skills, dc, actorIds, title}, busy}
}
```

- `skills`: dnd5e skill ids (`rolls.skills` lists them: `acr` … `sur`). Unknown ids are dropped; at least one must remain. *Individual rolls* keeps the first only.
- `mode`: `'group'` (*Group result*) or `'individual'` (*Individual rolls*); anything else throws.
- `dc` (optional): whole number 0–100; omitted → the form's usual 15; `null` → no DC.
- `actorIds` (optional): character Actor ids to tick; ids that are not characters are dropped. Omitted → the usual party default.
- `title` (optional, up to 120 characters).
- `busy` is true when a roll is already running; the tab then shows that roll and the form waits until it ends.
- **Permission:** GM only, rejected in the API (`GM only.`), not just hidden.

## Install

Foundry or The Forge: **Add-on Modules → Install Module → Manifest URL**, paste

`https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/raw/main/modules/ashen-gate-utilities/module.json`

and Install. Updates arrive through Check for Updates / Forge's update button. Every version from 2026-11-09 on is also kept on the [`releases` branch](https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/tree/releases) (folder `ashen-gate-utilities-v<version>`) for manual install or rollback. Change history is in [CHANGELOG.md](CHANGELOG.md).

## Test players

General Manager (0.98.0+) can list "Test players" (GM Setup > General). A Test player sees the Utilities launcher and conditions overlay as if Player Access were on. Real players keep following Utilities' Player Access setting.

- Reads only the world setting `ashen-gate-manager.testPlayers` (an array of User ids) through this module's own copy of `ag-test-players.mjs`; it never imports Manager code. No Manager, an unregistered setting or a malformed value means no Test players, and it never throws.
- It grants no GM power: GM-only actions stay GM-only, and document permissions (Actor ownership, Item and journal permissions) are checked as for any player.
- Contract (`ag-test-players/1`) and the full list of modules: [docs/test-players.md](../../docs/test-players.md).

## Socket messages (0.44.2)

Channel `module.ashen-gate-utilities`. Every emit passes `recipients` (`emitTo` in `main.mjs`; an empty list sends nothing). Requests (`remove-status`, `apply-status`): active GM user ids. `receipt`: the requesting user only. Receivers check the Foundry-supplied sender: requests must come from the claimed user; `receipt` only from a GM. (The stash's requests and take-out vote are the Party Fund's own messages on its own channel.)
