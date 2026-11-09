# Ashen Gate | Utilities

Module ID `ashen-gate-utilities` · Foundry V14 · dnd5e. Table utilities for the party: group checks and roll requests (one Rolls tab), RollTable sharing, a shared conditions view and a shared party stash. It works on its own; General Manager and the other Ashen Gate modules are not needed.

**Sidebar folders.** The Party Stash files under **Ashen Gate / Party**. The stash is an NPC Actor named **Party** (worlds from before 0.34.0 had it named *Ashen Gate | Party Stash*; a one-time GM rename updates that exact name and leaves any name you chose; Utilities finds the Actor by its own marker, never by name); see docs/folder-convention.md.

Open it from **Actors sidebar → Utilities**. The GM always sees it; players see it once **GM Setup → Player Access** is on.

## Features (GM Setup → Features)

Utilities is a bundle of small optional functions. **GM Setup → Features** has one switch per feature, saved with Save Changes, applied after you reload the world:

- **Group rolls:** the Rolls tab (Group Checks, Roll Requests, Roll Now). API group `rolls`.
- **Roll tables:** the GM-only Roll Tables tab.
- **Conditions:** the Conditions tab and overlay, icons, removal locks and controllers, and the Dock entry. API group `conditions`.
- **Party stash:** the Party Inventory tab and Award Gold. API groups `stash`, `currency`, `embed`, `gold` (and `awardGold`, `undoGoldAward`).
- **Item tooltips:** hover tips and click-to-open for items in the stash window.

Every feature is on until you switch it off. A missing saved value means the feature's default, so updating changes nothing. A feature that is off has no tab, no Dock entry, no hooks, no socket handlers and no API group (a partner module sees it as if Utilities did not provide it), and its settings are hidden in GM Setup. Saved data (the stash Actor, shop journals, condition settings, history) is never changed or deleted; switch the feature back on and it is all there. With every feature off the window shows an empty state and the GM keeps GM Setup. The saved shape is one world setting `features` = `{ featureId: boolean }`; `module.api.features` (`ag-utilities-features/1`, GM only: `list()`, `set(id, enabled)`) reads and writes it.

## Tabs

- **Rolls:** the GM picks characters (the dnd5e Primary Party is ticked by default), skills and an optional DC, and chooses how the result works:
  - **Group result** (a Group Check): characters choose from the ticked skills, optionally several rolls each; the average of accepted totals is compared with the DC for one Success or Failure. The tally is whispered to the GM.
  - **Individual rolls** (a Roll Request): each character makes one roll of the one ticked skill; each result is shown on its own (Success/Failure per roll when a DC is set).

  Eligible connected players are prompted and roll from the compact player view (**Roll Now**, with advantage/disadvantage). Only one roll can run at a time. **End & Record** closes an incomplete one and records the remaining slots as Skipped; **Cancel Session** files it as cancelled.

  The GM's Rolls tab has two sub-tabs (0.26.0): **Current** (the running check or the last result, then **Start Rolls**, a fold that is open while nothing is running or shown; skills are toggle chips) and **History** (finished and cancelled checks, labelled Group Check or Roll Request, with per-character results, average and outcome).
- **Party Inventory:** one shared stash (a Utilities-flagged NPC Actor). **Add to stash…** (or drop an item from any character sheet onto the tab) stashes it; **Take** (or drag a row onto a character sheet) takes it out. Taking an item out needs every other connected player to accept (GM can turn the vote off; the GM is never asked; 60 second timeout). A container (backpack, pouch…) moves with everything inside it, nested containers included; the move is all or nothing. Items / History sub-tabs list contents and movements (the purse is the Party Fund's). The GM turns the stash on or off for players in **GM Setup**; the GM's line above the sub-tabs shows the stash, its item count, an On/Off badge with **Change in GM Setup**, and **Award Gold**.
- **Use electrum (GM Setup, default off):** off leaves electrum (ep) out of Award Gold and every coin choice and display; ep awards are refused. Ashen Gate | Party Fund, Ashen Gate | Merchants and the Character Hub follow this switch while Utilities is active (they keep a switch of their own for when it is not). The `currency` api below carries it.
- **Award Gold (GM):** pay coins (gp by default, or cp/sp/pp, and ep while electrum is on) to ticked characters (each, or split evenly in whole coins; a remainder is not handed out). Writes only `system.currency.<coin>`, posts a chat card and logs to stash History, where the GM can Undo it for anyone who still has the gold.
- **Roll Tables** (GM; players have no Roll Tables tab since 0.26.0): draws a native RollTable and shows the result with an editable preview, whisper to chosen players, and Auto-Send. Document results are sent as `@UUID` links.
- **Conditions:** one party view of native conditions. Conditions are locked per character; the GM unlocks a character so its owner can apply and remove that character's native conditions, or turns on **Players apply and remove conditions on their own characters** in GM Setup for every character. The GM can also tick **Condition controllers** in GM Setup: those players apply and remove native conditions on every character (conditions only), are listed in the Conditions tab and can be revoked there at any time. Custom statuses stay GM only. **Pop Out Overlay** opens a per-user conditions window with a background slider (0–100 %, remembered per user; text and header stay solid). The Cinders Strain chip (`ag-strain-*` statuses) is listed read only: it follows the character's Strain, so it is never offered for Remove or Apply here (the API refuses it too). Only statuses Foundry can actually toggle are offered (Half, Three-Quarters and Total Cover are separate conditions; dnd5e's automatic effects such as encumbrance are not offered), and a refused change reads as one plain line naming the condition. Each condition shows a small icon beside its name (its own Foundry icon, or the generic one). The GM can open **Condition icons** in the Conditions tab to **Choose icon…** (any image from the file picker) or **Reset icon** per condition; the choice is saved in the world, shows in this window, the overlay and the Character Hub conditions list, and does not change token status icons. **Condition picker (0.38.0):** the condition list in the Conditions tab and in the overlay is a custom listbox (a button with the picked icon and name; a scrollable list of icon + name rows under small non-selectable group headers: Incapacitating, Movement restricting, Sensory and mental, Debilitating, Buffs and stances, Other; A to Z inside a group; empty groups hidden; unlisted ones under Other). Keys: Down/Up/Enter/Space open; Up, Down, Home, End move; Enter or Space choose; Escape closes and returns to the button; letters jump to a name. The list opens in a layer on the page, so the overlay's narrow window cannot clip it, and it flips above or shifts to stay inside the screen. Duplicates are left out of the list only (nothing is deleted from Foundry): one entry per status id, and entries with the same name (ignoring case and spacing) and a similar icon count as one, keeping dnd5e system, then Foundry core, then module statuses; different names (for example Exhausted and Exhaustion) are never merged. **Resizable list (0.39.0):** the open list has a size bar: a corner handle to drag (double-click resets), Smaller, Larger and Reset size buttons, and keys on the picker button while the list is open (Shift + arrow keys resize, Shift + Backspace resets). The size is kept between a minimum (160 x 120 px) and the screen size, saved per user on this browser (client setting `conditionPickerSize`, `{w, h}`), and applies to the Conditions tab and the overlay; nothing saved means the old automatic size. Reset size clears it. The grouping table is `scripts/condition-kinds.mjs`. GM console: `game.modules.get('ashen-gate-utilities').api.conditions.choiceReport()` lists what is shown, what was left out and which names look alike. **Overlay (0.38.0):** your own character (the one assigned to you, then any other you own) is listed first; a small person/group icon button in the overlay's top row switches **Show only my character** / **Show the whole party** (remembered per user and browser; shown only if you have a character; display only, permissions are unchanged; the window keeps its 240 px default width). **Self selection (0.39.1):** in Show only my character, a player's own character is always the selected one (the User Character when you own several, else your first), on open, on switching to Self and after any refresh; with a single character its card is fixed as selected. Show the whole party is unchanged.
- **GM Setup** (GM): Player Access and other settings.

**Where data is kept.** Utilities keeps its records (the active check, the Party Stash history with gold awards and coin totals) in world settings. The windows and the API show players only what they may see, but world settings are sent to every connected browser, so a player who opens the browser console could read the raw history. That is fine for this table; it is not a secret store.

Player actions that change shared state (stash moves, applying or removing conditions) are carried out by the active GM client, which re-checks ownership and the lock, so a GM must be logged in for those.

## Shops and the Party Fund (moved in 0.49.0)

Shops (the Shops tab, merchant lists, buying and selling, merchant tokens, shop import) are now **Ashen Gate | Merchants** (`ashen-gate-merchants`). The party purse (Deposit, Take, Change coins, Adjust, the coin log) is now **Ashen Gate | Party Fund** (`ashen-gate-party-fund`). The party stash **character** and its items stay here, and so do Award Gold and the stash History; the purse is that character's coins, which the Party Fund reads and writes.

- **Nothing is lost.** Shop records, merchant links, the coin log and their settings stay exactly where they were and are read, never changed or deleted, by the new modules, which copy them once under their own ids when Utilities is 0.49.0. Utilities no longer registers those settings (their saved values stay in the world).
- **Order.** While Utilities is 0.48.x with Shops or the stash on, Merchants and the Party Fund wait and say so; update Utilities, reload, and they take over.
- **Pointers.** GM Setup shows a one-line pointer for each new module while it is not active. The old API groups `shops` and `purse` are gone from Utilities; Codex, General Manager, Downtime and the Character Hub read the new modules first.
- The stash History no longer lists purse, exchange or shop entries (they are in the Party Fund's log, copied there).

## Combat Rolls

The Combat Rolls panel (the Cast step, attack, damage, healing, save-spell damage and the History) is no longer part of Utilities. It is its own module, **Ashen Gate | Combat Rolls** (`ashen-gate-combat-rolls`), since Utilities 0.45.0. Its client settings and History start at their defaults there. Utilities' GM Setup shows a one-line pointer while that module is not active.

## Public API

`game.modules.get('ashen-gate-utilities').api`: `open`, `openTab` and `canOpenTab` (0.50.0, see below), `playerAccess` (`ag-player-access/1`), `conditions` (`icons.get`, `icons.set` and `icons.reset` (GM only), `isUnlocked`, `setUnlocked`, `canRemove`, `remove`, `canApply`, `apply`, `ownersManage`, `setOwnersManage`, `isController`, `controllers`, `setController`, `openOverlay`, `closeOverlay`, `isOverlayOpen`, `toggleOverlay`) and `stash` (`isEnabled`, `setEnabled`, `isVoteRequired`, `setVoteRequired`, `history`, `clearHistory`, `open`, `deposit`, `withdraw`, `listItems`), `embed` (`mount`), `rolls` (`open`, GM only), `currency` (`electrumEnabled`, `coins`, `setElectrumEnabled`), plus GM-only `awardGold({amount, mode, actorIds, reason, public})` and `undoGoldAward(entryId)` (also as `gold`).

### `openTab` / `canOpenTab` (0.50.0)

`api.openTab(tab)` opens Utilities on a tab (`'rolls'`, `'inventory'` (Party Inventory), `'conditions'`, `'tables'`, `'setup'`) and returns the window; if it is already open it switches tab (asking first when GM Setup has unsaved edits). `api.canOpenTab(tab)` returns true when the current user is the GM and that tab exists right now (a tab whose feature is switched off does not). **GM only**, rejected in the API (`GM only.`); an unknown or switched-off tab throws. Partners feature-detect it and show their button only when it exists and `canOpenTab` is true; a missing API means no button:

```js
const u = game.modules.get('ashen-gate-utilities')?.api;
if (u?.openTab && u.canOpenTab('inventory')) u.openTab('inventory');
```

### `currency` (0.13.2)

Whether this world uses electrum, so partner modules (Character Hub, the Party Fund, Merchants) can show the same coins as Utilities. Feature-detect it; an older Utilities has no `currency`.

```js
const cur = game.modules.get('ashen-gate-utilities')?.api?.currency;
const useEp = cur?.electrumEnabled?.() ?? true;   // older Utilities: assume dnd5e's five coins
const coins = cur?.coins?.() ?? ['cp', 'sp', 'ep', 'gp', 'pp'];  // ['cp','sp','gp','pp'] while electrum is off
Hooks.on('ashen-gate-utilities.electrumChanged', on => { /* re-render */ });
```

- `electrumEnabled()`: the GM Setup *Use electrum* setting (world, default `false`). Anyone can read it.
- `coins()`: the coins to offer in a choice. While it is off, still show an existing ep balance rather than hiding money.
- `setElectrumEnabled(bool)`: GM only (`GM only.`).
- `contract`: `'ag-utilities-currency/1'`; `hook`: the hook name above, called with the new value.
- Converting a purse's electrum is the Party Fund's (`purse.convertElectrum`).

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

### `stash.listItems()` (0.11.0)

Read-only list of the party stash's items, for partner modules such as Character Hub. The coins are the Party Fund's `purse.totals()`.

```js
game.modules.get('ashen-gate-utilities').api.stash.listItems()
// → [{id, uuid, img, name, quantity, weight: '2 lb' | '—', value: '5 gp' | '—', type: 'loot', typeLabel: 'Loot'}, ...]
```

- One row per Item on the stash Actor, sorted by type label, then name. Weight and value are per item, as shown in the stash tab.
- No stash Actor yet, or an empty stash → `[]`.
- **Permission:** the GM always. Players see the same items as the stash tab: they get an error while Utilities Player Access is off (`Utilities access is hidden by the GM.`) or the GM has turned the stash off for players (`The GM has turned the party stash off.`). Listing never moves anything; taking an item out still follows the take-out vote (`stash.isVoteRequired()`).

### `embed.mount(element, options)` (0.12.0)

Shows the party stash (the Items list) inside another module's window, for example Character Hub's Inventory → Party stash. Utilities draws it and handles its buttons; the caller only provides an element.

```js
const api = game.modules.get('ashen-gate-utilities')?.api;
if (api?.embed?.mount) {
  const view = api.embed.mount(element, {actorId: actor.id, mode: 'stash'});
  // later: view.refresh();  view.unmount();
}
```

- `element`: a DOM element the caller owns. Utilities replaces its contents and adds the classes `ag-utilities agu-embed` (so its styles apply).
- `options.actorId` (optional): the character preselected for Take, when this user may use it (GM: any character; player: a character they own). Otherwise the first allowed character.
- `options.mode`: `'stash'` (the only mode; `api.embed.modes` lists them). An unknown mode or a missing element throws.
- Returns `{unmount(), refresh()}`. `unmount` removes the listeners and empties the element. It refreshes itself when stash items or the stash settings change, and unmounts itself if the element has left the page.
- Works in the embed: search, open an item sheet, **Take** into a character, drag a row onto a sheet, **Add to stash…** or drop an item onto the embed to stash it. Not in the embed: stash History, Award Gold, turning the stash on or off (use the Utilities window).
- **Permission:** the same as the Utilities window, checked when drawing and again by every action: the GM always; players see "Utilities is hidden by the GM." while Player Access is off and "The GM has turned the party stash off." while the stash is off. Take-outs keep the party vote. Players never get GM-only controls.

## Install

Foundry or The Forge: **Add-on Modules → Install Module → Manifest URL**, paste

`https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/raw/main/modules/ashen-gate-utilities/module.json`

and Install. Updates arrive through Check for Updates / Forge's update button. Every version from 2026-11-09 on is also kept on the [`releases` branch](https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/tree/releases) (folder `ashen-gate-utilities-v<version>`) for manual install or rollback. Change history is in [CHANGELOG.md](CHANGELOG.md).

## Test players

General Manager (0.98.0+) can list "Test players" (GM Setup > General). A Test player sees the Utilities launcher, conditions overlay and party stash as if Player Access were on (the stash switch still applies). Real players keep following Utilities' Player Access setting.

- Reads only the world setting `ashen-gate-manager.testPlayers` (an array of User ids) through this module's own copy of `ag-test-players.mjs`; it never imports Manager code. No Manager, an unregistered setting or a malformed value means no Test players, and it never throws.
- It grants no GM power: GM-only actions stay GM-only, and document permissions (Actor ownership, Item and journal permissions) are checked as for any player.
- Contract (`ag-test-players/1`) and the full list of modules: [docs/test-players.md](../../docs/test-players.md).

## Socket messages (0.44.2)

Channel `module.ashen-gate-utilities`. Every emit passes `recipients` (`emitTo` in `main.mjs`; an empty list sends nothing). Requests (`remove-status`, `apply-status`, `stash-deposit`, `stash-withdraw`, `stash-delete`): active GM user ids. `receipt`: the requesting user only. `stash-vote-request` and `stash-poll-closed`: the poll's voters. `stash-vote`: active GM ids. `shop-presented`: the chosen players (all non-GM users for "all"); it carries no shop id or name. Receivers check the Foundry-supplied sender: requests must come from the claimed user; `receipt`, `stash-vote-request`, `stash-poll-closed` and `shop-presented` only from a GM.
