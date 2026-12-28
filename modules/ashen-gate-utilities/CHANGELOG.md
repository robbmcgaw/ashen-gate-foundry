## 0.52.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **Phone width.** The check bar keeps its normal height on touch (it is a display, not a button), and condition icons, including the map overlay, keep their size.

- **Closing the roll dialog is not an error.** A player who cancels the dnd5e roll dialog from the Rolls tab no longer gets a red "Native roll cancelled." message; nothing is counted and nothing is shown.

- **Wording.** The header button reads "My Appearance", the name of General Manager's window (it said "Appearance").

## 0.52.0 — 2026-12-06

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, a short **Getting started** comes first, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.

## 0.51.2 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.51.1 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.51.0 — 2026-11-09

**The party stash moved to Ashen Gate | Party Fund.** Party Fund 0.3.0 now owns the stash character's items, **Take**, **Add to stash…**, **Delete…**, drag and drop, the stash history, **Award Gold**, the take-out vote, item tooltips and the *Use electrum* switch, in a window with Purse, Items and History tabs. Utilities keeps **Rolls**, **Roll Tables** and **Conditions**.

- **Nothing is lost.** The stash character and its items are not touched. The stash history, the stash settings and the electrum switch stay in the world exactly where they are; Party Fund 0.3.0 reads them and copies them once under its own ids (it never changes or deletes Utilities' data). Utilities stops registering `stashEnabled`, `stashVoteRequired`, `electrumEnabled`, `stashHistory`, `stashNameMigration` and `folderNesting`. A saved *Party stash* feature switch is kept in `features` for Party Fund to read once.
- **Order: update Party Fund (0.3.0) first, then Utilities, then reload.** Party Fund waits (one notice, no Dock entry, nothing served twice) while Utilities is 0.50.x. If Utilities is updated first, the stash and purse are not served until Party Fund is updated; nothing is deleted. With Party Fund missing, GM Setup shows one line to install it; with an older Party Fund, a line to update it.
- **Gone from Utilities:** the Party Inventory tab, its Dock wording (the Utilities button says group rolls, roll tables and conditions; the Dock has one party button, the Party Fund), the *Party stash* and *Item tooltips* features, the stash vote prompt, the stash and gold GM Setup settings, `stash`/`embed`/`currency`/`gold` as real features.
- **Deprecated shim.** While Party Fund is active, `api.stash`, `api.embed`, `api.currency`, `api.gold`, `api.awardGold` and `api.undoGoldAward` still exist and forward every call to Party Fund's api (marked `deprecated: true`; `scripts/party-shim.mjs`, no state of its own), so older Character Hub and Merchants versions and GM macros keep working. They are absent when Party Fund is not active. Nothing in this repository uses them any more. The hook `ashen-gate-utilities.electrumChanged` is relayed from Party Fund's.
- Start Rolls still ticks the dnd5e Primary Party (else the connected players' characters) by default; that small default list is now Utilities' own.
- Tests are mocked; check in Forge: open Utilities (Rolls, Roll Tables, Conditions work as before), GM Setup shows no stash settings, and Party Fund's Items tab holds the same stash.

## 0.50.3 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.50.2 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.50.1 — 2026-11-06

Fix: removing **Concentrating** from the Conditions window (or the overlay, or on a player's request) no longer fails with "Concentrating is still on <name>: another effect or module keeps it".
- **Cause:** the effect dnd5e creates when a concentration spell is cast has a random id, and Foundry's condition toggle only looks for the status's fixed id, so it found nothing to remove. The token HUD works because dnd5e ends concentration itself.
- **Now:** Concentrating is ended with dnd5e's own `endConcentration()`, the same call the token HUD makes: every concentration effect on the character ends, and so do the effects the spell put on others. Anything left over, and every other condition, goes through the usual toggle, and the Actor is still re-read so a removal that did not happen is never reported as done.
- Who may remove it is unchanged: the GM's client does the work, and a player's request is re-checked there.
- Tests are mocked Foundry; they prove the logic, not the live Forge.

## 0.50.0 — 2026-11-06

New API for partner modules: `api.openTab(tab)` opens Utilities on a tab (for example `'inventory'`, Party Inventory) and `api.canOpenTab(tab)` says whether the current user can. GM only, rejected in the API (`GM only.`); a tab that is switched off or unknown is refused. `api.open()` is unchanged. The Party Fund uses it for its "Open Utilities…" button. No settings or saved data change.

## 0.49.5 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change. The unselected radio ring in Rolls is easy to see in dark skins.

## 0.49.4 — 2026-11-06

Docs and comments only: the README and code comments no longer list the Bank among what moved to Merchants, because the Bank service is retired (Merchants 0.2.0; players change coins in the Party Fund). The old log kind `bank-exchange` is still recognised so Party Fund can copy those rows. No behaviour, settings or saved data change.

## 0.49.3 — 2026-11-06

UI pass. No settings or saved data change.
- **Group rolls:** the two result options' hints (and the "(Custom)" and "(Read only)" notes in the conditions overlay) are no longer smaller than 13 px.
- **Roll Tables:** a world with no RollTables now says so instead of showing an empty drop-down.
- **Labels:** **Award Gold…** ends with an ellipsis because it opens a dialog; the Conditions button reads **Apply condition**; the Roll Tables switch reads "Send drawn results automatically".
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.49.2 — 2026-11-05

- **README.** The Party Inventory tab has Items and History only (the purse and Change coins are the Party Fund's), and the embed no longer claims to refresh on the purse or to preselect a character for coin Deposit/Take.
- **Cleanup.** Removed leftovers of the 0.49.0 move that nothing used: the `wholeAmount`, `checkCoin` and `EP_IN_SP`/`EP_IN_CP` coin helpers, `featureDef`, `OVERLAY_SCOPES`, a dead test helper, and CSS for the old Shops list and purse form (`.agu-sc*`, `.agu-srow*`, `.agu-purse-*`, `.agu-merchant`, `.agu-shop-drop`, `.agu-bonuses`, `.agu-ov-group`, `.agu-pick-icon`). No behaviour change.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.49.1 — 2026-11-05

Text only: the Dock entry's tooltip no longer mentions shops (they moved to Merchants in 0.49.0). It now reads "Open Utilities: party stash, Award Gold, group rolls and conditions", the same as the Dock's and Manager's copies. No settings, saved data or API change.

## 0.49.0 — 2026-11-05

**Shops and the Party Fund moved out.** Shops are now **Ashen Gate | Merchants** and the party purse is **Ashen Gate | Party Fund**, each its own module with its own settings, socket and api. Utilities deletes that code. The party stash character and its items, Award Gold, the stash History, Rolls, Roll Tables and Conditions stay.

- **Nothing is lost.** Shop records, merchant links, shop logs, the coin log and their settings stay in the world exactly as they were. Merchants and the Party Fund read them and copy them once under their own ids (they never change Utilities' data), and **wait** while Utilities is 0.48.x so a shop never opens twice and a coin never moves twice. Utilities stops registering `shopsEnabled`, `shopPurseVote`, `purseVoteRequired` and `exchangeFeePercent`; their saved values stay where they are.
- **Order.** Install **Merchants** and **Party Fund**, then update Utilities to 0.49.0 and reload; they take over on that reload. Updating Utilities first only means Shops and the Party Fund are missing until they are installed (nothing is deleted).
- **GM Setup** shows one line for each new module while it is not active. The Shops tab, Party Inventory → Party Fund sub-tab, the *Shops* feature, the coin vote, the exchange fee and the Shopping settings are gone from here; *Use electrum* stays (Party Fund and Merchants follow it).
- **Stash History** no longer lists purse, exchange or shop entries; they remain in the setting and the Party Fund copies them into its log.
- **API.** The `shops` and `purse` groups are gone (use `ashen-gate-merchants` and `ashen-gate-party-fund`); `stash`, `embed` (stash items only), `currency`, `gold`, `awardGold`, `undoGoldAward`, `rolls` and `conditions` are unchanged. The hook `ashen-gate-utilities.shopsChanged` is not fired any more.
- **Features.** Switching *Party stash and fund* off before keeps working: the key is the same and now means the stash only. A saved `shops` key is ignored.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.48.2 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.48.1 — 2026-11-05

**Fixed: double-clicking a merchant token did nothing for players in Foundry 14.** Found in a live test (real mouse double-click on a token as a player, Foundry 14.367, the pack's merchant NPCs). No data, settings or API changes.

- **Cause 1: Foundry never offered the double-click.** In V14 a user may only double-click a token when `Token#_canView` allows it, which needs at least Limited permission on the Actor. The pack's merchant NPCs are not shared with players, so the double-click was dropped before it reached Utilities. `_canView` now also says yes for a token a player may open a shop from (the same test the double-click uses: not the GM, Shops and Player Access on, the Actor linked to a shop). It never says no where Foundry says yes.
- **Cause 2: the wrapper came too late for the scene on screen.** Each token binds its click callbacks when it is drawn, and the scene open at load is drawn before Utilities' ready hook installs the wrapper, so those tokens kept the unwrapped function. Tokens already on the canvas are now re-pointed at the wrapped functions when Shops starts (and back when it is switched off). Scenes drawn later were never affected.
- **Unchanged:** shown shop opens the player view, a shop not shown says "The shop is closed." once per 3 seconds, the GM keeps the Actor sheet and the Token HUD **Open shop** button, an unshown-while-open window shows its closed state.
- **Check in Forge:** (1) as a player (or Test player), double-click a merchant NPC's token on the scene you were already viewing when you loaded Foundry, with the shop shown to you: the shop opens. (2) Hide the shop (Stop showing) and double-click again: "The shop is closed." (3) Double-click a token that is not a merchant: Foundry's usual behaviour (nothing, or its sheet if you have access). (4) As GM, double-click opens the Actor sheet and the Token HUD has **Open shop**.
- Tests are mocked Foundry; they prove the wrapper, the permission rule and the re-pointing, not the live canvas. The live check was run in the 14.367 test harness.

## 0.48.0 — 2026-11-04

**New: several Actors per shop, and Shops → Maintenance → Link merchant actors…** Sets up merchant tokens for the shops that already have a mapping.

- **A shop can have several Actors.** Marit and Ewan can both front one stall; a double-click on either token opens the same shop. The editor's **Merchant actors (tokens)** has **Choose Actor…**, drop, a removable chip per Actor and **Remove all**. One Actor still belongs to at most one shop (a second shop taking it is refused with the first shop's name). Stored as the list `merchantActorUuids`; the 0.47.0 single `merchantActorUuid` is read as a one-item list, with no migration, and the next save writes the list and drops the single field. The Token HUD button, the players' index page and the "Merchant token linked" mark use the list.
- **Preview, then Apply.** The new **Maintenance** sub-tab lists each shop or service with Actors to add: the merchant, every Actor it would get, where each came from and any reason one is left out. Untick rows; **Link n** adds only the ticked ones. It only adds, so links you made stay, and a second run changes nothing.
- **Structured matches only, no name guessing:** (1) the Actor saved in the shop editor, when it is a world Actor that still exists; (2) every merchant NPC id of the shop (below) matched to the Actor's General Manager source id (`flags['ashen-gate-manager'].source.sourceId`). An NPC id two Actors share, an Actor that already runs another shop, or one two shops in the preview both resolve to, is left out with the reason. A shop with no usable mapping says "No NPC id on this shop" or "NPC not in this world".
- **Import keeps the pack's merchant NPCs.** All of a Shop or Service record's `related` refs starting `NPC-` are stored as `merchantNpcIds`: set on create, replaced by Import with Update, never cleared by a file that has none, written back by Export as `related` refs. Duplicate starts without them. A malformed NPC id skips that record with a plain message.
- **API:** `api.shops.merchantTokens.autoLink({apply, ids})`, GM only (refused for players in the API itself). Without `apply: true` it previews and writes nothing. The players' merchant-token index page is rebuilt after links change, the same way as after a shop save.
- **Validator:** `scripts/validate-content.mjs` rejects a Shop `related` ref that is not an `NPC-*` id.
- No migration: shops without the new fields behave as before. Tests are mocked Foundry and prove the logic, not the live window.

## 0.47.0 — 2026-11-04

**New: merchant tokens.** Link a shop to an NPC and place its token on a scene.

- **Link:** shop and service editor, Details, **Merchant actor (token)**: choose or drop an Actor; Clear unlinks. One Actor, one shop (a second link is refused; Duplicate starts unlinked). Stored on the shop record only (`merchantActorUuid`), nothing on the Actor. Not in the import schema, left out of Export, kept by Import with Update.
- **Players:** double-click a linked token to open the shop while it is shown to you; otherwise nothing opens and you see "The shop is closed." (not repeated within 3 seconds). `api.shops.open` refuses a shop that is not shown to the player; the token path never falls back to a merchant list's read-only look.
- **GM:** double-click still opens the Actor sheet. New **Open shop** button on the Token HUD for a linked token. The shops list marks linked shops "Merchant token linked".
- Part of the Shops feature: with Shops off the double-click hook is not installed. It wraps `Token#_onClickLeft2` once, falls through to Foundry for everything else, and never throws.
- Players can read which Actors have a merchant token (uuids only) from the Player View journal; shop names, state and contents stay hidden until shown.
- No migration: a shop without the field has no token. Tests are mocked Foundry and prove the logic, not the live canvas.

## 0.46.0 — 2026-11-04

**New: GM Setup → Features. Each part of Utilities can be switched on or off.** Utilities is a bundle of small optional functions; larger ones will become their own modules later.

- **Features:** Group rolls, Roll tables, Conditions, Party stash and fund (with Award Gold), Shops and Item tooltips. Every one is ON until you change it, so nothing disappears on update. One switch per feature in GM Setup, saved with Save Changes like the rest of that tab.
- **Applies after a reload.** Switching a feature off removes its tab, its Dock entry, its hooks, its socket handlers and its `module.api` group at the next reload. The Features list marks a pending change "Applies after reload". With every feature off the window opens with an empty state and GM Setup.
- **Your data is never touched.** The stash, the purse, shop journals, condition settings, the Rolls history and every Actor flag stay exactly as they are and are there again when you switch the feature back on. Nothing is migrated.
- **Partners see it as absent.** Another module that checks `game.modules.get('ashen-gate-utilities').api.<group>` finds the group missing, exactly as if Utilities were not installed (Character Hub, Locations, General Manager and the Dock already handle that). GM Setup also hides the settings of an off feature.
- **Saved as one world setting, `features`**: `{ <featureId>: true|false }`. A missing key means the feature's default (ON for every feature above; a feature added later starts OFF), unknown keys are ignored.
- **API:** `module.api.features` (`ag-utilities-features/1`): `list()` and `set(id, enabled)`, both GM only. General Manager may read it; this GM Setup page stays the owner.
- **Appearance:** Utilities only feature-detects General Manager's My Appearance call and never compares its appearance contract string, so it already works with both `ag-appearance/0.1-beta` and the coming `ag-appearance/1`; with no appearance API it keeps the kit defaults and shows no button. No code change; tests now cover both strings and absence.
- Tests are mocked Foundry and prove the logic, not the live window.

## 0.45.0 — 2026-11-04

**Removed: the Combat Rolls panel is now its own module, Ashen Gate | Combat Rolls.** Utilities goes back to small table tools.

- **Moved out.** The Cast step, the attack, damage and healing panel, the History of your last 25 actions, the roll-mode and advantage reading, the panel extras and the Combat Rolls card in the Rolls tab are gone from Utilities, with the 11 client settings that went with them and the socket messages `consume-grant` and `history-entry`. Install **Ashen Gate | Combat Rolls** (manifest URL in the README) and enable it to keep the panel. Until then dnd5e's own roll windows apply, as with the panel switched off.
- **Nothing is carried over.** Your Combat Rolls choices and History were stored on this browser under Utilities and start at their defaults in the new module. No Actor, Item or world data is changed or migrated.
- **GM Setup** shows a one-line pointer, "Combat Rolls is now its own module: Ashen Gate | Combat Rolls", while that module is not active.
- **Everything else is unchanged:** Rolls (Group Checks and Roll Requests), RollTable sharing, Conditions and the overlay, the Party Stash and Party Fund, Shops and services, Award Gold, item tips, Player Access, the Dock entries and every api group. The content flags `grantsAttack` and `oncePerTurn` under `flags.ashen-gate-utilities` are still honoured: the new module reads both namespaces.

## 0.44.4 — 2026-11-03

Registers its own entry with the Ashen Gate | Dock.

- **Added:** when the Dock module is on, this module now registers Utilities and Conditions with it through `ag-dock/1` (label, icon, group, order and who sees it are the same as the Dock's built-in table, so the docks look exactly as before). It registers when the Dock starts and, if the Dock is already running, at ready.
- **Unchanged:** with the Dock missing, off, or on another contract, nothing happens and nothing can throw; the module opens from its own launcher as always. No settings, saved data or windows change.

## 0.44.3 — 2026-11-03

**Fixed: a cast that begins concentration now says so in the History.** Casting Bless with nothing else concentrated on left the concentration line out; it now reads "Began concentration on Bless" (and still "Ended concentration on X" when casting ends another). It follows dnd5e's own usage settings for the cast. No saved data to migrate; entries made before this keep what they had. Tests are mocked Foundry.

## 0.44.2 — 2026-11-03

**Fixed: Utilities socket messages are now addressed, so other players no longer receive requests, receipts or votes that are not theirs.** A live check found that a Guiding Bolt request (the message and the target's effect) and its receipt reached every connected client, and that a forged history message reached everyone.

- Requests (conditions, stash, purse, shops, services, exchange, ended effects) go only to the active GM clients; the GM's answer goes only to the player who asked; a stash take-out vote request and its closing message go only to the voters, and a vote only to the GM clients; the shop ping goes only to the players it is for (it never named a shop).
- Receivers also check the sender: a receipt, vote request, vote close or shop ping that did not come from a GM is ignored, and a history summary is kept only when a player's client sent it.
- With no GM connected nothing changes: "A GM must be connected" as before. No saved data, nothing to migrate. Tests are mocked Foundry; Foundry honouring `recipients` was confirmed live for the history summary.

## 0.44.1 — 2026-11-03

**Fixed: Combat Rolls no longer covers the canvas while you place a template.** When a cast places a measured template, the window minimizes while you aim and place it, and comes back by itself when dnd5e is done (placed, cancelled or failed). The placement is dnd5e's own and is unchanged. A window you had minimized yourself stays as you left it, and nothing happens without a cast waiting in the window (Battle Sim, the chat card's Place Measured Template button, the panel switched off). No saved data. Tests are mocked Foundry: they prove the logic, not the canvas.

## 0.44.0 — 2026-11-03

**Changed: the panel is now called Combat Rolls.** Added: a **Roll damage** button after a save spell is cast, and the cast in the History.

- **Name.** The window, its Help, the History window, the Rolls card, the setting labels and the docs all say **Combat Rolls**. The setting keys are unchanged, so your choices are kept.
- **Roll damage after a cast.** The finished Cast card of a save spell (Fireball) has a **Roll damage** button. It rolls the spell's damage, at the level you cast it, through Combat Rolls in the same window (steps 1 Cast, 2 Damage, 3 Result), exactly as the chat card's Damage button does. Nothing is used or consumed again; the panel never calls `Activity#use`.
- **One History entry per use.** The cast creates the entry: the item, the slot level, the concentration you began or ended, the costs you ticked and whether a template is placed (never an AC or anything GM-only). The attack, damage or healing that follows fills in the same entry, whether you roll it from Combat Rolls, from the chat card's Damage or Heal button, or (for an attack item) from a separate damage card. The entry is matched by the usage chat message when it is known, otherwise by the same character, item and activity (the newest cast of it from the last 15 minutes that has no damage yet; a link by the chat message has no time limit). If no match is found the damage gets its own entry, as before. Casts with nothing to roll (a utility spell) are listed too.
- **Saved data:** history entries may carry two new small fields (`cast`, `link`); older entries are read as before, nothing to migrate. The `link` stays on your browser and is never sent to a GM client. Tests are mocked Foundry and a mocked dnd5e use pipeline: they prove the logic and structure, not dnd5e's live behaviour.

## 0.43.0 — 2026-11-03

**Added: the Cast step, step 1 of the panel.** Using a leveled spell or an item with something to choose now starts in the panel instead of dnd5e's usage window, and the same window carries on into the attack, the damage or the healing: **Cast (or Use) → Attack → Result → Damage**, or **Cast → Healing → Result**.

- **What step 1 shows.** The spell slot level you cast at, with the slots you have left at every level; what changes at that level (the damage or healing formula, and the range, targets or duration, as dnd5e works them out for that level); a **concentration notice** that says plainly when using this ends your current concentration on another effect, and lets you choose which one; the **costs** dnd5e will take (spell slot, item charges, uses, ammunition, item quantity, legendary actions) as tick boxes with how many you have; and whether a **measured template** is placed. **Cast spell** (or **Use item** / **Use feature**) is the one primary button. A cantrip or an item with nothing to choose has no step 1, as before.
- **Nothing is consumed twice, and not by us.** The panel stands in for dnd5e's usage window and puts your choices into the same usage settings dnd5e is already using; dnd5e then takes the costs, begins concentration, posts the card and places the template, once. The panel never calls `Activity#use`.
- **When it stays out.** A use that is set to skip the dialog (a held key, `configure: false`, the Battle Sim), anything carrying the panel's marker, another module's dialog, cast and forward activities, summon, enchant, transform and order activities (their own dialogs), and any use where dnd5e's details cannot be read. dnd5e's own window opens in those cases. **Use dnd5e's dialogs** in the window menu opens dnd5e's window from step 1 (your choices so far carry over). The master setting **Use the Attack, Damage and Healing panel** still turns everything off, and the new **Start with the Cast step** (Rolls, per user, default on) turns off step 1 alone.
- **Upcast text.** Only what dnd5e itself prepares for the chosen level is listed: the damage or healing formulas, and the range, target and duration labels. If none of those differ it says so, and if they cannot be read it says that dnd5e still applies the change. Other effects of a higher slot (for example a changed save or a rider in the description) are not listed.
- A save spell or utility activity ends on a short finished card (Posted to chat) because dnd5e rolls nothing by itself for it.
- **Saved data:** one new client setting (`attackPanelCastStep`); nothing to migrate. Tests are mocked Foundry and a mocked dnd5e use pipeline: they prove the logic and structure, not dnd5e's live behaviour, the canvas or template placement.

## 0.42.0 — 2026-11-03

**Added: healing, save spells and damage-only activities in the panel, and a history of your last 25 actions.** The Attack and Damage panel is now the **Attack, Damage and Healing panel**.

- **Healing.** A Heal activity (Cure Wounds, Healing Word, a potion) opens the panel instead of dnd5e's roll window: **Step 1** the healing formula as dnd5e builds it, a Situational Bonus, Roll Mode and, where the item offers a choice, the healing type; **Step 2** a big **Healing** total, the per-part breakdown and the names of who it is for. The chat message is posted by dnd5e exactly as before. Healing cannot be a critical hit, so there is no Critical Hit tick.
- **Save spells and damage-only activities.** The damage of a Save activity (Fireball) or a Damage activity opens the same panel: formula, Situational Bonus, Roll Mode, a damage type choice where offered, Critical Hit only if dnd5e allows it for that activity, and a line above with the **save DC and ability** and what a successful save does. After rolling: a big **Damage** total with the per-part breakdown and the targets. The targets still roll their own saves from the chat card, as in dnd5e; the panel does not touch that.
- **When it opens.** From the Hub Use buttons, the chat card's Heal and Damage buttons and macros, the same way as for attacks. It never opens for a roll that is set to skip the dialog, for another module's dialog, or for an activity with nothing to roll (cast-only, utility, summon, enchant, forward, a save without damage). **Use dnd5e's dialogs** in the window menu still hands one roll back, and Utilities, Rolls, **Use the Attack, Damage and Healing panel** still turns it all off for you. Nothing is consumed twice: the panel never calls `Activity#use`.
- **History.** A clock button (**History**) in the panel header opens a read-only list of your last **25 actions**, newest first, one card each: the item picture and name, who acted, the targets, the d20s and total with HIT, MISS or CRITICAL HIT (a miss never shows AC; nothing in the history ever shows AC), the damage or healing total with each part and type, the save DC line, a reroll as both rolls, and a time label ("2 min ago", with the clock time on hover). A card fills in when the damage or healing is rolled after the attack. **Clear history** asks first. It is kept on this browser. **Open history** is also in Rolls, in the panel's settings.
- **GM: Show everyone's rolls to me** (Rolls, off by default). On: your history also lists the actions your players roll. Players' clients send a small summary (names, rolls, totals, outcome; never an AC or GM data) addressed to GM users only; your client keeps it only while the switch is on and drops it otherwise. Off: only your own.
- **Petrified** is added to the target table: attack rolls against a Petrified creature have Advantage (2024).
- **Saved data:** two new client settings (`actionHistory`, `actionHistoryShowAll`); nothing to migrate. One new socket message (`history-entry`, no reply). The setting key `attackPanelEnabled` is unchanged. Tests are mocked Foundry and a mocked dnd5e pipeline: they prove the logic and structure, not dnd5e's live behaviour, the canvas or the socket between two real clients.

## 0.41.1 — 2026-11-03

**Fixed: the Attack and Damage panel now sets Advantage, Normal or Disadvantage from the target, your conditions and the situation.** Before, a Guiding Bolt mark (or Faerie Fire, Blinded and so on) on the target changed nothing, because dnd5e 6.0.6 reads advantage only from the attacker. The panel now collects every source, shows why, and pre-selects the result; you can always change it, and once you pick a mode yourself it stays.

- **Sources.** dnd5e's own advantage or disadvantage (character, item, held key; always shown, read from the roll, never recomputed); your own Poisoned, Blinded, Restrained, Prone (disadvantage) and Invisible (advantage); on the target Guiding Bolt and Faerie Fire (advantage), Blinded, Paralyzed, Stunned, Unconscious, Restrained (advantage), Prone (advantage within 5 feet, disadvantage farther away, or by melee / ranged when the distance is unknown) and Invisible (disadvantage); long range and a hostile creature within 5 feet of a ranged attacker (disadvantage). Any target effect with the flag `flags.ashen-gate-utilities.grantsAttack` also counts (see the README).
- **The 2024 rule.** Any advantage and any disadvantage cancel to a straight roll, whatever their number; otherwise the one side present wins. A **Why** list beside the mode says each source in words ("Advantage: Guiding Bolt on Goblin. Disadvantage: you are Poisoned. Result: Normal.") and Effects contributing lists each one ("Target: Guiding Bolt, Advantage").
- **Several targets.** dnd5e rolls one attack for all of them, so only a source every target has is applied; one that only some have is listed in a note and not used.
- **Guiding Bolt ends with your attack.** After you roll an attack that used it, the effect on the target is removed, hit or miss. A player does not own the NPC, so the request goes to the GM client, which re-checks that you rolled that attack against that creature and that the effect is one an attack ends; with no GM connected the panel says "Remove the Guiding Bolt on <target> yourself (no GM connected)". A reroll does not ask again. The roll is never blocked by this.
- **New setting, Auto-detect advantage and disadvantage** (Rolls, Attack and Damage panel, default on, per user). Off: only dnd5e's own choice, as before. The "Rule reminder" rows and "Reminder:" lines for what is now applied (Invisible, Prone, long range, a hostile creature next to you) are no longer repeated. Frightened stays a reminder: its line of sight cannot be read.
- **Damage step.** The attack recap at the top is now the same big banner as the Result step (HIT, CRITICAL HIT, MISS...) with a d20 icon, the d20 faces and total, and the targets beneath; it stays while damage is configured and after it is rolled. The damage formula is larger, and Situational Bonus reads the same as on the attack step.
- **Saved data:** one new client setting (`attackPanelAutoMode`); nothing to migrate. Tests are mocked Foundry and prove the logic and structure, not dnd5e's live behaviour, the canvas or the socket between two real clients.

## 0.41.0 — 2026-11-03

**Added: extras in the Attack and Damage panel.** Each one appears only when it applies, and each can be hidden for yourself in **Rolls, Attack and Damage panel, Panel options**.

- **Bonus dice.** Bless (+1d4) and Bane (-1d4) on the attack, Bardic Inspiration (die from its effect, or the bard's level, else a "Bonus die" chip with a size choice remembered for the character), and Hex, Hunter's Mark and Divine Favor on the damage step. Tick a chip to add its die to the roll; the formula shows it. A chip is left out when the effect already adds its bonus through dnd5e, so nothing counts twice. Bardic Inspiration's effect is switched off once you have rolled with it.
- **Cover.** The Result step says "Cover: half (+2 AC)" and the hit or miss uses the target's AC with it (dnd5e already includes a cover status in AC; it is not added twice). A cover choice per target on the Attack step (None, Half, Three-quarters) changes the hit test only. Total cover says the target cannot be targeted.
- **Once-per-turn damage.** Sneak Attack, Colossus Slayer and Divine Fury (and any item or effect flagged `oncePerTurn`) get a tick on the Damage step, with the dice read from the feature (a Dice field if they cannot be read). After you roll with it ticked it shows **Used this turn** until your next turn in combat, the end of combat, or **Reset**; outside combat it stays until Reset or the next combat round.
- **Two-handed grip** for versatile weapons on the Damage step, picking dnd5e's versatile damage.
- **Reroll** on the Result step: Heroic Inspiration ("Spend Heroic Inspiration and reroll?", you keep the new roll) and Lucky (you keep the higher roll). The reroll is posted to chat marked as a reroll, uses no ammunition, and spends its source once, after it posts. Halfling Lucky is already part of dnd5e's roll, so the panel says so instead of offering a button.
- **Reminders** (short "Reminder:" lines, nothing applied): long range, a ranged attack with a hostile creature within 5 feet, Prone targets, you or the target Invisible or Hiding, and your weapon's mastery property.
- **Clearer result and damage.** The header shows the item's image. The Result step opens with a large banner (CRITICAL HIT, NATURAL 1: MISS, HIT, MISS; icon plus text), the d20 faces and the total big, the formula small beneath, then a row per target. After damage is rolled the panel stays on a "Damage rolled" summary: a big total, the damage type names and a breakdown such as "2d6 + 4 Piercing = 11". The panel opens a little wider (420 wide; your saved width still wins) and taller.
- **AC is no longer shown on a miss.** Result rows show Hit or Miss only; a target's AC appears as a small line on a hit. The GM can turn on **Show AC on misses (GM only)** in Rolls, Attack and Damage panel for their own rolls (client setting `attackPanelShowAcOnMiss`, default off).
- The option registry gains `kind`, `group`, `order`, `always`, `variants`, `fields`, `lines`, `actions` and a `result` step (see the README). A failing option is hidden and logged once.
- **Saved data:** two new client settings (hidden options, remembered die sizes) and an actor flag `flags.ashen-gate-utilities.oncePerTurn` for the Used this turn marker; nothing to migrate. Tests are mocked Foundry and prove the logic and structure, not dnd5e's live behaviour or the canvas.

## 0.40.0 — 2026-11-03

**New: the Attack and Damage panel.** One small window for the attack and then the damage, instead of dnd5e's attack roll window followed by a hunt for the chat card's Damage button and a second window.

- **Step 1, Attack.** The item name, the attack formula as dnd5e builds it (with its `adv` / `dis` marks), a Situational bonus, Roll Mode (dnd5e's own modes, remembered per user), and Advantage / Normal / Disadvantage with dnd5e's own choice pre-selected and the reason when it is known. Ability, attack mode, ammunition and weapon mastery selects appear when the item offers them, as in dnd5e's window. **Triple advantage** (Elven Accuracy) rolls three d20 and keeps the highest; it uses dnd5e's own `elvenAccuracy` roll option and only applies when you roll with Advantage. **Effects contributing** lists, best effort, active effects, character and item bonuses and condition reductions that touch the roll, plus short rule reminders for conditions on you and your targets (labelled as reminders, because dnd5e does not apply them from the status alone). The section is left out when nothing is found.
- **Step 2, Result.** The same window shows the d20 results and total, the targets with Hit / Miss against their AC (a critical hit always hits, a natural 1 misses), natural 20 / natural 1 and critical notes (dnd5e's own critical range, including a weapon's), and says the result in a live region. With no target it says to compare the total with the AC.
- **Step 3, Damage.** The damage formulas as dnd5e builds them, a Situational bonus per damage part, a damage type choice where the item offers one, and **Critical hit**. It is ticked for a critical attack roll, with the reason shown. dnd5e 6.0.6 does not automate "a hit from within 5 feet on a Paralyzed or Unconscious target is a critical hit", so the panel ticks it only when the attacker and the single target are touching on a square 5-foot grid; otherwise it leaves it unticked and says so in a note. You can always tick or untick it. **Roll damage** posts dnd5e's normal damage message, linked to the same usage card as the attack. A miss shows Miss with Close and **Roll damage anyway**.
- **Auto-advance** (button in the panel and a setting in Rolls, Attack and Damage panel) moves to damage by itself when the attack hits a known target (it stays on the result when there is no target to compare with). Off, it waits on the result with **Continue to damage**. Default on.
- **Settings (per user, this browser):** Use the Attack and Damage panel (default on), Auto-advance, Roll Mode, and the panel position (kept inside the screen). **Use dnd5e's dialogs** in the window menu hands that one roll back to dnd5e's own window. Esc closes the panel without rolling.
- **Safe by design.** The panel only stands in for dnd5e's dialog class when dnd5e chose its own default and the roll was not already set to skip the dialog; a roll from another module, a fast-forward key or a macro that skips the dialog is left alone, as are saving-throw spells and any activity without an attack roll. It never calls Activity#use, so uses and resources are consumed once by dnd5e as before. If anything dnd5e needs is missing or throws, dnd5e's own windows open as before and one console warning is logged.
- An internal option registry (id, label, step, detect, apply, text, remember) holds Triple advantage and Critical hit; it is documented in the README for later options.
- **Unchanged:** every other Utilities tab and API. Saved data: four new client settings, nothing to migrate. Tests are mocked Foundry and prove the logic and structure, not dnd5e's live behaviour. Check in Forge: use a weapon as a player, roll, see the result, let it advance to damage, roll damage.

## 0.39.1 — 2026-11-03

**Fixed: in the conditions overlay's "Show only my character" view, your own character is always the selected one.**

- Before, the overlay opened with nothing selected, and clicking your own card cleared it, so you had to pick your character before Apply worked. In Self scope a player's own character is now selected on open, when you switch to Self (even if another character was selected in Party view), and after any refresh (party list or ownership change, another user's action, re-render).
- With several characters of your own, your User Character is selected, else your first; you can still pick another of your own, and that pick is kept. With one character its card is fixed as selected (not clearable). The condition picker and Apply work for it straight away.
- **Unchanged:** Show the whole party keeps your selection as before; the GM view is unchanged; who may change what is unchanged. No saved data, no migration. Tests are mocked Foundry, not the live UI. Check in Forge as a player: pop out the overlay, switch to Show only my character, Apply a condition without clicking the card.

## 0.39.0 — 2026-11-03

**Added: the condition picker list can be resized, and it remembers the size.**

- A size bar under the open list: a **corner handle** (drag; double-click resets), **Smaller**, **Larger** and **Reset size** buttons. With the list open, **Shift + arrow keys** on the picker button resize it and **Shift + Backspace** resets.
- The size stays between a usable minimum (160 x 120 px) and the screen (never larger than the viewport); a saved size that no longer fits a smaller window is shrunk to fit when the list opens. The list scrolls inside when it is smaller than its contents; opening, closing and resizing never move the page or window scroll.
- Saved per user on this browser in a new client setting (`conditionPickerSize`, `{w, h}`). Nothing saved means the previous automatic size. Applies everywhere Utilities shows the picker (Conditions tab, overlay).
- **Unchanged:** which conditions are listed and how they are grouped. Saved data: none to migrate (the setting is new and empty). Tests are mocked Foundry, not a live browser. Check in Forge: Conditions tab, open the Native condition list, drag the bottom-right handle, close and reopen.

## 0.38.1 — 2026-11-03

**The Locations module is now called Codex.** Wording only; no behaviour change.

- The shop and merchant-list editors' Settlement field says "Ashen Gate | Codex is not active, so type the settlement" and "Typed while Codex was off"; the hint reads "Settlements from Codex. Players see the name only once it is revealed in Codex."; README names Codex.
- **Unchanged:** ids, API calls, and the words "location" and "place" for the records.
- Saved data: none; no migration. Tests are mocked Foundry. Check in Forge: with Codex disabled, Shops > New shop: the Settlement field explains that Ashen Gate | Codex is not active.

## 0.38.0 — 2026-11-02

**Changed: the condition picker shows icons, groups and no duplicates, and the overlay can show only your character.**

- **Picker with icons.** The native drop-down in the Conditions tab and the pop-out overlay is replaced by a button (current icon and name) that opens a scrollable list: each row is an icon and a name. Keys: Down/Up/Enter/Space open it; Up, Down, Home, End move; Enter or Space choose; Escape closes and returns focus to the button; typing the first letters jumps to a name; a click outside, scrolling the page or resizing closes it. It is a combobox/listbox with `aria-selected` and `aria-activedescendant`, uses the kit's picker classes and colours, and fades only when reduced motion is off. The list opens in a layer on the page body, so the overlay's small window never clips it, and it flips above the button or shifts sideways to stay on screen. The separate icon beside the old drop-down is now inside the button. Apply reads the same control (`#agu-condition-status`, `#agu-ov-status`) as before; `api` behaviour is unchanged.
- **Groups.** Under small, non-selectable headers: Incapacitating, Movement restricting, Sensory and mental, Debilitating, Buffs and stances, Other (statuses not in the table). A to Z inside a group, empty groups hidden. Display only; the table is data in `scripts/condition-kinds.mjs` (status id first, then name).
- **No duplicates in the list.** One entry per status id; entries with the same name (case and spacing ignored) and the same or a similar icon are one condition, keeping dnd5e system, then Foundry core, then module/custom. Entries with different names (for example Exhausted and Exhaustion) are never merged; entries with a different exclusive group or riders are kept. Only the list changes; no status effect, Actor or Item is touched. GMs can read what was left out and which names look alike with `api.conditions.choiceReport()` in the console.
- **Overlay: own character first, and Self / Party.** The overlay lists the viewer's own characters first (the assigned character, then any other character they own); a GM with no assigned character sees the same order as before. A small icon button in the overlay's top row (next to the opacity slider; no new row, default size unchanged) switches **Show only my character** / **Show the whole party**; it is saved per user and browser, restored when the overlay opens, shown only to someone with a character of their own, and never hides your character from Party. If the picked card falls outside Self, the first of your own is picked. It changes only what is listed: who may see or change which condition is decided exactly as before.
- New client setting `overlayScope` (party | self, default party). Saved data is not changed.
- Tests use mocked Foundry and a fake DOM; they prove the logic, attributes and keys, not how the list looks or feels in the live Forge window.
- Check in Forge: open Utilities > Conditions and the pop-out overlay; open the picker in each, check icons, group headers and that no name repeats; pick one and Apply; try Up/Down/Home/End/Enter/Escape and typing letters; as a player, check your character is first and the person/group button works.

## 0.37.0 — 2026-11-01

**New: Test players.** The Utilities launcher, conditions overlay, shops and party stash treat a Test player as if Player Access were on (the stash and shops switches still apply). Which users count is set in General Manager > GM Setup > General > Test players; real players still follow this module's Player Access setting, GM-only actions stay GM-only, and document permissions are unchanged.

- Reads only the world setting `ashen-gate-manager.testPlayers` (never Manager code) through the shared `ag-test-players.mjs`; no Manager, an unregistered setting or a malformed value counts as no Test players. No saved data changes.
- Check in Forge: with Player Access off here, log in as the Test player in a second browser and confirm the launcher appears; a normal player must not see it.

## 0.36.1 — 2026-10-30

Fixed: a player the GM has hidden Utilities from could leave the Conditions overlay switched on without it opening.

- `api.conditions.openOverlay()` now checks access first and refuses before changing anything. Before, it turned the saved overlay setting on and only then threw "Utilities access is hidden by the GM.", so a click on General Manager's dock Conditions button left a stale "on" that could pop the overlay open later if access came back. A refused call now leaves every setting exactly as it was. `toggleOverlay()` already checked first and is covered by tests. Return values and the message text are unchanged.
- If a user loses access while the overlay setting is on, the overlay closes and that user's own saved flag is cleared, so it does not reopen when access is restored. Only the current user's own setting is touched.
- Tests use mocked Foundry; they check the API and window state, not the live windows.

## 0.36.0 — 2026-10-30

Added: a way for other modules to tell whether the Conditions overlay is open, and to toggle it. No window or setting changes.

- **`api.conditions.isOverlayOpen()`** returns `true` while the overlay window is open for this user and `false` otherwise (closed, hidden from this user by Player Access, or called before the world is ready). It reads the real window, not the page, and never throws.
- **`api.conditions.toggleOverlay()`** closes the overlay if it is open and opens it if it is not. Opening returns the same window object as `openOverlay()` and has the same permission rule (a player the GM has hidden Utilities from is refused); closing resolves to `false`. Calling it twice in a row ends where it started.
- `openOverlay()` and `closeOverlay()` behave exactly as before. General Manager's player dock can use these to make its Conditions button close the overlay on a second click.
- Tests use mocked Foundry; they check the API and window state, not the live windows.
- Check in Forge: update Utilities. As a player, open the Conditions overlay from the dock, click the dock button again and it closes; close it with its own X and the next click opens it. In the console, `game.modules.get('ashen-gate-utilities').api.conditions.isOverlayOpen()` reports `true` or `false` to match.

## 0.35.0 — 2026-10-28

Added: a read-only way for Locations to list the shops at a place. No window or setting changes.

- **`api.shops.atPlace(locationId, {includeChildren})`** (GM only; players get "GM only."): the shops and services linked to that place, and with `includeChildren` the places inside it. Each row is `{id, name, merchant, kind, presented, mode, count}`: no stock, coins, prices or GM notes. Services of a type this version does not know are left out.
- **Player view: `placeKey`.** A shop shown to a player now carries the linked place's map-pin key (the same key Locations gives players for that place; never its LOC id), but only when its name is already shown to them (the place is revealed to everyone in Locations). A place that is hidden, unidentified or limited to chosen players leaves nothing behind in the player's data. Nothing visible in the shop window changed.
- **Hook `ashen-gate-utilities.shopsChanged`** fires on every client when Present, Stop showing or a shop change reaches the journals, so Locations can redraw its Shops cards.
- Tests use mocked Foundry; they check the API, the stored view and the hook, not the live windows.
- Check in Forge: update Utilities. Nothing looks different on its own. With Locations 0.30.0 the **Shops here** section lists the shops linked to a location.

## 0.34.0 — 2026-10-28

The Party Stash character is named "Party".

- **New stashes are named "Party"** (was "Ashen Gate | Party Stash"). The feature is still called the Party Stash everywhere in the UI, README and Help.
- **Existing worlds: one automatic rename.** The first time a GM loads the world on this version, a stash character still named exactly "Ashen Gate | Party Stash" is renamed "Party" and the GM sees one notice: The Party Stash character is now named "Party". A stash you already renamed is left alone. Only the name changes: items, coins, permissions, folder and the stash marker are untouched, and older History entries keep the names they were written with. It runs once (a world setting marks it done) and only on the active GM's client.
- The stash is found by its own marker, never by name, so a player character that happens to be called "Party" is not mistaken for it (and the reverse). The test fixture reset now finds the stash the same way.
- Check in Forge: update Utilities and reload as GM. Actors sidebar > Ashen Gate > Party: the character is now "Party" and one notice appears. Open Actors > Utilities > Party Inventory: the stash opens with its items and coins as before.

## 0.33.2 — 2026-10-26

Keyboard and narrow-window fixes (shared kit 2.4.0).

- **Arrow keys on the value switches.** Left/Right (or Up/Down) move to the next choice and pick it, Home/End jump to the ends, and the group is one Tab stop, in the Party Fund (Change coins action, Whose coins), the shop window (Buy / Sell, Coins go to) and the Bank (Whose coins).
- **Tab rows that scroll sideways now show it.** When tabs are cut off at the edge of a narrow window, that edge fades out, and the selected tab is scrolled into view when the window opens (before, the last tabs, such as GM Setup, could be hidden with no sign that more existed). Arrow keys and Tab bring a hidden tab into view. Nothing animates.
- No change to saved data. Check in Forge: Party Inventory > Party Fund > Change coins; Tab to the action switch and press the right arrow: the next action is picked and focus stays on it.

## 0.33.1 — 2026-10-26

Wording fix. No behaviour or saved data changed.

- A code comment said nothing secret is written to synced settings. That was not accurate: the Party Stash history (GM-only gold awards and coin totals) is a world setting, and any world setting can be read from a player's browser console. The comment and the README now say so. The windows and API still show players only what they may see.

## 0.33.0 — 2026-10-26

The shop journals and the Party Stash now sit under the **Ashen Gate** folder: **Ashen Gate / Shops** (Journals, including *Utilities Shops (Player View)*, which used to sit loose at the top) and **Ashen Gate / Party** (the Party Stash character). On the first GM login after updating, Utilities moves its own loose documents there; anything you filed elsewhere stays. Nothing is deleted and no ownership or permission changes.

## 0.32.0 — 2026-10-26

Shops (GM): each shop and service is one line, like the Character Hub's rows.

- **Why:** a row was an avatar, a title, two meta lines and a wrapping group of buttons: 64px at a wide window, 80px at 640px and about 126px at 360px, where the buttons dropped under the text and some sat off the right edge. 32 shops took 2,100px at the widest and 4,100px at the narrowest. Now every row is 38px and 32 shops take about 1,270px at any width.
- **One line, always.** Always shown: the picture, the name (a long one ends in an ellipsis; hover for the full name), who it is shown to (an eye icon, the words from 66rem), the chevron, **Edit** and **Present…** / **Open** / **Stop showing**, which are pinned at the right (labels from 72rem, icons with an aria-label and tooltip below). Columns are added by the window's width, last-used first: items (30rem), merchant (38rem), place (46rem), cash (56rem). A service shows its type where a shop shows its items.
- **Nothing is lost.** The chevron opens, in place with no redraw, the full name and every fact: merchant, place, items or type, cash, who it is shown to. It stays open while the window is open.
- Presentation only: no shop, service, list or setting data changes. The party stash, the player shop views and the shop editor are unchanged (the stash keeps its 64px pictures from 0.30.4; its rows read fine, see the pull request).
- Tests use mocked Foundry and prove markup and CSS text. Widths were checked in a real browser with 32 shops.

## 0.31.1 — 2026-10-26

Conditions, Party stash and Shops ignore Manager bulk writes (Sync, Import) while they run and refresh once when they finish. No change to saved data.

## 0.31.0 — 2026-10-25

- **Only real conditions are offered.** The condition lists (Conditions tab, overlay, and the Character Hub's list through Utilities) now offer only statuses Foundry can toggle. A group name (dnd5e's "cover" group) or dnd5e's automatic effects (encumbrance) are never offered; Half Cover, Three-Quarters Cover and Total Cover are separate conditions.
- **A refused change reads as one plain line**, for example "Couldn't apply Half Cover to Quest: Foundry doesn't recognise that condition." instead of Foundry's raw "Invalid status ID" message.
- **Condition icons.** Each condition shows a small icon beside its name: in the overlay chips, beside the Apply list in the Conditions tab and the overlay (it follows the picked condition), and in the existing rows. Order: your custom icon, then the condition's own Foundry icon, then a generic one. The name is always shown as text.
- **Your own icons (GM).** Conditions tab → *Condition icons*: **Choose icon…** (file picker, images only) and **Reset icon** per condition, including Custom statuses currently on a character. Saved in the world (new setting, nothing to migrate), shown everywhere Utilities lists a condition. Players only see the result; the write is refused for non-GMs. Token status icons are not changed.
- API: `conditions.icons.get()`, `.set(id, path)` and `.reset(id)` (GM only) added to `ag-utilities-conditions/1`; the shared `choices()` list carries the icon in `img`.

## 0.30.4 — 2026-10-24

- **Bigger pictures in the Party stash.** Item pictures in the stash table (the Utilities window and the Party stash view in the Character Hub's Inventory tab) are about twice as large, show the whole icon, and the rows stay aligned. Compact density gets a proportionally smaller size.
- The table headers now read *Weight* and *Value* (hover shows *Weight per item* / *Value per item*). The amounts are still per item.
- Saved data: no change; no migration.

## 0.30.3 — 2026-10-24

- **No place ids on screen.** A shop, service or merchant list whose place was deleted in Locations now reads *Missing: a place that no longer exists* (in the Shops list heading, the place line and the *Settlement* choice, where you can pick another settlement or None). With Locations switched off the list heading reads *Place name unavailable*. These used to print the place's id.
- Saved data: no change; the saved place is kept until you change it. No migration.

## 0.30.2 — 2026-10-24

- Shared UI kit 2.3.0 (id helpers and the record picker, used by Quest Log first). No change to how this module looks or works.
- Saved data: no change; no migration.

## 0.30.1 — 2026-10-24

- **No raw ids on screen.** A deleted shop or service on a merchant list now reads "Deleted shop or service" instead of its `SHOP-…` / `SVC-…` id. The Import JSON preview no longer lists `ITEM-…` / `REC-…` ids or shop ids: missing items show as "Item line 1…", and a new **Copy missing item ids** button puts the ids on your clipboard for importing with General Manager. Warnings and errors (a skipped import record, merchant-list "Not opened", "id is already used", unknown list entries on import, export notes) name the shop or just count entries. Search still finds a shop by its id.
- **No machine tokens either.** An item type Foundry has no label for (for example `some_type`) now shows as plain words in the shop views. Utilities prints no refs, relations or status tokens; the new test checks the Shops views for them.
- No change to saved data, settings, ids, exports or the API shape; nothing to migrate.

## 0.30.0 — 2026-10-24

The conditions overlay now lists every player character and lets you change conditions from it.

- **A card for every player character**, including those with no conditions (the name, a small portrait if there is one, and "No conditions"). Conditions are compact chips; a chip's remove button works as before. Other characters that carry a condition are still listed.
- **Select a card** (a button; it shows a check and a heavier outline, and says it is pressed to screen readers; click it again to clear). The overlay header then offers a condition list (the same shared list as the tracker's Apply, Exhaustion included) and **Apply** for that character, with a line saying who you are changing.
- **Who can use it:** the GM and condition controllers on every player character; everyone else on their own character and on any non-player character. For another player's character an ordinary player sees the cards and the header controls disabled with "Only the GM or a condition controller can change another player's conditions." Apply and Remove still go through the same checked path as the tracker (on the GM client for players), so the header is never the only guard. Player Access still hides all of it.
- Opacity slider, position, size, pop-out and show/hide are unchanged. Cards are sized to their content, names wrap rather than truncate, and the header keeps a constant height so nothing jumps when you select.
- No change to saved data or settings; nothing to migrate.

## 0.29.2 — 2026-10-24

Who may change conditions, as the GM decided: **players and the GM can change conditions on every actor that is not a player's character, and players can change their own character.** The GM can change everything.

- **Players:** your own character, and any monster, NPC or creature, whether it is linked to a character or an unlinked token. Another player's character is refused with "... is another player's character: only the GM can change its conditions." Player Access still gates all of it.
- **No more locks.** The per-character *Unlock for Owner* / *Locked* control and the GM Setup switch *Players apply and remove conditions on their own characters* are gone from the screens: owners always manage their own character now. Their saved values are kept and harmless (nothing reads them; `api.conditions.setUnlocked` / `ownersManage` still exist).
- **Condition controllers** keep one meaning: a controller can also change other players' characters, like the GM. Help and GM Setup say so.
- **Exhaustion is back on the shared list** (the tracker's Apply list and the Character Hub's), applied and removed as before.
- New for partners: `api.conditions.canChangeActor(actor, statusId, apply, userId)` answers the same question for any Actor document (the Hub uses it for unlinked tokens), and `api.conditions.isPlayerCharacter(actor)`. The tracker's Apply, Remove and the API calls all use this one rule.
- No saved data is deleted or rewritten.

## 0.29.1 — 2026-10-24

- **One conditions list.** The Conditions tracker's Apply list and the Character Hub's conditions strip now offer the same conditions (the Hub reads Utilities' list when Utilities is active): every native status by name, A to Z, without the read-only Strain chip and without Exhaustion (it has levels; use the pill beside HP in the Hub). Before, the two lists differed. New `api.conditions.choices()` returns it as `[{id, label, img}]`.
- No change to saved data or settings; nothing to migrate.

## 0.29.0 — 2026-10-24

- **Party stash: Delete…** Every item row in *Party Inventory → Items* (and in the Character Hub's *Inventory → Party stash*, which shows the same list) now has a **Delete…** button next to Take. For a stack it first asks how many (the full number deletes the whole stack), then shows "Delete <item>?" saying it cannot be undone and that Take is the way to keep it; **Cancel is the default**. A container is deleted whole, and the confirmation says that everything inside goes with it.
- **Who can delete:** the GM, and any player who can take from the stash (Player Access and the stash on, and a character they own). It is checked on the GM client, not only by hiding the button. There is no party vote for a delete.
- **Recorded:** each delete is a *Deleted* entry in the stash History (who, what, how many, and how many were left), visible to everyone who can see the History. Take and Add to stash are unchanged.
- API: `api.stash.deleteItem(itemId, quantity?)` (additive; the stash contract id is unchanged).
- No change to saved data or settings; nothing to migrate.

## 0.28.3 — 2026-10-24

- **Condition buttons follow Player Access.** When the GM hides Utilities from players, the Character Hub's conditions strip no longer offers Apply or a chip's ✕ that then failed with "Utilities access is hidden"; Utilities' conditions API now says no up front (`canApply` / `canRemove`), as the tracker itself already does.
- **Marks have names, not ids.** A Character Hub mark on a party character (for example Vexed) showed as `agch-vex` with a Custom badge in Party Conditions and the overlay. It now shows the mark's own name.
- No change to saved data, settings or the API shape; nothing to migrate.

## 0.28.2 — 2026-10-23

- **Shops: no raw ids on screen.** The Shops list, the shop and merchant-list editor headings, the Import JSON preview and the item rows in the shop editor no longer show `SHOP-…` / `ITEM-…` ids. Search still finds a shop by its id. An item that has no permanent id shows a "No permanent id" badge.
- **Import JSON preview stays readable for trainer shops.** When a shop has more than three item lines that aren't in the world yet (for example recipe sheets from the crafting packs), they fold into one "N items not found in this world" disclosure instead of one text line each. A warning above the list says what to do: import the Items (and crafting packs) with General Manager first, then import the file again with *Update shops that already exist* on, which fills the skipped lines in. Nothing else about importing changes: a missing item still skips only its own line.
- Shop imports look items up through one index instead of searching the Items list once per line.
- A settings hint no longer says "New module".
- No change to saved data, settings or the API; nothing to migrate.

## 0.28.1 — 2026-10-23

- **Party stash: a tidy purse at every width.** In the Character Hub's *Inventory → Party stash* the purse is one card again. The *Party purse* title has the GM's *Adjust Purse* (and *Convert electrum to silver/gold* when shown) on its line, at the right; they move under the title only when both can't fit. The coins are centred below, and wrap into centred rows on a narrow pane. Under them, *Character*, *Coin*, *Amount*, *Deposit* and *Take* are one centred group laid out by the pane's own width: one line on a wide pane; *Character* on its own line and the rest below on a medium one; on a narrow one *Character*, then *Coin* and *Amount* side by side, then *Deposit* and *Take* as two equal buttons. The select, the amount box and the buttons are the same height, the amount box fits six digits, and nothing runs off the side. The coin vote (GM) or the player's note is a small centred line under the form.
- **Stash toolbar.** *Search items*, *Take into*, the item count and *Add to stash…* sit on one line on a wide pane; on a narrower one the search gets its own line, and *Add to stash…* always ends its line at the right. Same in the Utilities window's *Party Inventory → Items*.
- The *Party Fund* purse uses the same card (title and GM tools on one line, coins centred). Who may deposit or take, the vote, messages, keyboard use, tab order and focus after a re-render are unchanged. No change to saved data, settings or the API; nothing to migrate.

## 0.28.0 — 2026-10-23

- **Party stash: a shorter purse.** In the Character Hub's *Inventory → Party stash*, *Character*, *Coin*, *Amount*, *Deposit* and *Take* now sit in the *Party purse* heading row instead of a second row below the coins. The selects and the amount box are sized to their content; on a narrow window the row wraps, with Deposit and Take kept together. The Coin list shows the coin's name (Gold, Silver, …).
- **Coins on one line.** Each coin in a purse now reads `[icon] Copper 124` on one line, in a single row that wraps, instead of a tall box; the CP/SP/GP/PP abbreviations are gone. The icon is named for screen readers. The same coin row is used everywhere a purse is shown (Party Fund, the Bank, shop windows), so they match. Electrum still appears only while *Use electrum* is on (or, dimmed, while the purse still holds some).
- Who may deposit or take, the checks, the vote, messages, keyboard use and focus after a re-render are unchanged. No change to saved data, settings or the API; nothing to migrate.

## 0.27.1 — 2026-10-23

- **Space presses the focused button again, and no longer pauses the game.** With a Utilities button, tab, switch, list or text box focused (for example *Add to stash…*, *Choose Actor…* or *Add item…*), Space used to reach Foundry's own Space shortcut, which paused or unpaused the game, and the button did nothing. Space and Enter now stay with the Utilities window (also the Character Hub's party stash, shop windows, the conditions overlay and the take-out vote) and press the control, exactly like a click. Typing a space in a text box works as before. With nothing in a Utilities window focused, Space still pauses as usual.
- **Focus comes back to the button after its dialog.** After *Choose Actor…* and *Add item…* (and every other Utilities button that opens a dialog: Help, Award gold, Adjust purse, Share…, Present…, Restock, Delete…, Buy… and Sell… in a shop window, Remove on the conditions overlay, the Open/Closed switch on a merchant list), focus goes back to that button when the dialog closes, whether you confirm, cancel or press Escape, as *Add to stash…* already did. If you click somewhere else meanwhile, focus stays where you put it.
- No change to saved data, settings or the API; nothing to migrate.

## 0.27.0 — 2026-10-22

- **Keyboard and click alternatives to drag and drop** (UI audit UT-31). Each opens a small dialog (Cancel on the left, the labelled action on the right) and then does exactly what the drop does, through the same code, so the same rules and permissions apply. Dragging still works as before.
  - **Party Inventory → Items: Add to stash…** (toolbar, also in the Character Hub's party stash). Pick the character (skipped when you own only one), then the item. The whole stack moves and a container brings what is inside it, as when you drag it. Players see only their own characters; the GM can pick any character, or copy an item from the Items sidebar. Turned off for players while the stash is off.
  - **Take** on each stash row was already the keyboard way to take an item out (into the character in *Take into*); it still asks the party when the take-out vote is on. Focus now stays on the stash after a Take.
  - **Shops → shop editor → Items: Add item…** — from the Items sidebar, a whole Items folder, or any Actor's inventory. Same lines as a drop; saved with Save Changes. Compendium items still need a drag (or bring them into the Items sidebar first).
  - **Shop or service editor → Details: Choose Actor…** — the merchant's name and portrait from an Actor, as when you drop one.
  - Shop editing stays GM only, checked in the code, not just hidden. Focus goes back to the button after the dialog closes.
- No change to saved data, settings or the API; nothing to migrate.

## 0.26.1 — 2026-10-22

- **Conditions → Apply works again** (Foundry V14, dnd5e 6). Applying any condition from the *Native condition* list showed `Invalid status ID "…" provided to Actor#toggleStatusEffect`. Two causes: every option in the list was marked selected, so the list always showed its last entry and went back to it whenever the window re-rendered (any actor or effect change), and Apply sent that status instead of the one chosen; and V14 keys `CONFIG.statusEffects` by id where Utilities expected an array. The list now reads the status list in either shape, offers each native status once (the Strain chip stays out), keeps your pick across re-renders, and only ever passes Foundry an id it knows. Older ids from API callers (`blind`, `stun`, `restrain`, …) map to the dnd5e id; unknown ids are refused with "Unknown native status." before reaching Foundry. Who may apply or remove is unchanged.
- **Overlay background slider** works in the overlay window and when the overlay is popped out to its own browser window: the value is set on the window itself (inline) and applied again after popping out or back in. Still saved per user.
- No change to saved data or settings; nothing to migrate.

## 0.26.0 — 2026-10-22

- **UI cleanup** (UI audit 2026-10, Utilities). No change to saved data, settings, flags, ids or the API; nothing to migrate.
- **Tabs:** six for the GM (Rolls, Party Inventory, Shops, Conditions, Roll Tables, GM Setup; GM tabs last). Roll history is **Rolls → History**; players no longer get an empty Roll Tables tab. No header subtitle; no footer on tabs without a form. Every tab row (top tabs and sub-tabs) is one Tab stop with Left/Right/Home/End; focus and scroll stay put after a re-render.
- **Sub-tabs** use the kit's tabs everywhere: Rolls (Current / History), Party Inventory (Items / Party Fund / History), Shops (GM: **Shops & services** / **Merchant lists**; players: Open shops / **Merchant lists**).
- **Rolls:** **Start Rolls** is a fold, open while nothing is running or shown; skills are toggle chips. **End & Record** is the primary button, **Cancel Session** a quiet one.
- **Party Inventory:** the GM's stash card is one line (stash · items · On/Off badge · Award Gold). The stash's On/Off switch lives only in GM Setup; the badge links there. **Party Fund:** one **Character** picker drives **Deposit**, **Take** and **Change coins**, shown one at a time, each with its own primary button; the **Log** is a fold.
- **Shops (GM):** the Shop editor sub-tab is gone: **Edit** / **New shop** open the editor in place of the list with **All shops** to go back. The editor has tabs **Details**, **Items** and **Coins & buying** under one footer; the items table has five columns, with flavour and cost on a second line. Duplicate, Present… / Stop showing, Restock and the merchant's coin buttons sit under an **Applies now** badge (they change the saved shop at once). Rows keep Edit and Present… / Open / Stop showing, with the cash in the meta line. Import JSON… (a keyboard-reachable file button) and Export are grouped; **New Bank (deprecated)** is a small button. Sort has a visible label.
- **Merchant lists:** each card is a summary (shared with, "n of m open", Share…, Open all, Close all…, Edit, Delete…) with its stores in a **Stores** fold; the duplicate "Shown to" badges and the long hint are gone (now in Help). **Close all…** asks first and names stores also shown to players outside the list; closing one such store asks too. The list editor has **All merchant lists**, **Share…**, a Danger zone with **Delete list…**, the shop editor's Settlement select, and a labelled **Add** select.
- **Shop window:** one line "Paying as [character]" with that character's coins; the party purse and the merchant's coins are in a closed **Coins** fold. Ware cards use the kit card.
- **Vote prompt:** the title and buttons say what is approved (*Party purse: approve purchase?*, *Party purse: approve take-out?*, *Party stash: approve take-out?*; Deny / Allow …), and the seconds count down.
- **Confirmations:** every removal (delete shop, service or list, remove an item, clear history, undo, revoke, discard changes) uses the kit's danger confirmation: Cancel is the default. GM Setup asks before a tab switch or close drops unsaved edits; the window asks before closing over an unsaved shop or list.
- **Kit parts:** Rolls, roll History, Conditions, stash History and the Party Fund log are kit rows; the stash is a kit table per item type; one button helper, one empty state. The explanations that sat on working screens (stash, Conditions, merchant lists) moved into Help, now grouped by tab.

## 0.25.1 — 2026-10-22

- Shared UI kit 2.2 (no visible change).

## 0.25.0 — 2026-10-22

- **Merchant lists for any group:** a list (a settlement, a faction, a guild…) has a name, an optional settlement (Locations active) and its shops and services in order. **Share…** shares it with nobody (*Hidden*), the *Whole party* or chosen players; players see only the lists shared with them.
- **Open / Closed per entry:** a switch on each entry opens that store to the list's players (the same Present as the shop's own button, added to whoever already sees it) or closes it (Stop showing, for every player). **Open all** / **Close all** on each card; entries that can't open (missing, unknown service type) are skipped and named. Opening needs the list shared. Purchases, sales and services still need a presented (Open) store, checked in the API and on the GM client.
- Players: an Open entry shows **Open** and **Open shop**; any other shows **Closed** and **Look inside** (read only).
- **Party Fund** (Party Inventory → Party Fund) replaces the Bank for everyday use: the party purse (Deposit / Take, GM Adjust and Convert, as before), **Change coins** (your character's or the party purse's coins at the standard rates; no fee unless the GM sets **GM Setup → Party Fund → Coin exchange fee**, 0–50 %, default 0; electrum only while *Use electrum* is on; party purse: no vote), and a **Log** of the latest 20 coin movements (who, when, how much). Exchanges run on the GM client in the purse queue, are in stash History as `coin-exchange`, and post a card whispered to the player and the GM. Deposit and Take now post that card too. Items shows the purse in one line with a button to Party Fund; the embedded stash (Character Hub) keeps the full purse strip.
- **Bank deprecated:** existing and imported Bank services keep working (exchange only) and keep their logs; the editor, the type select, the New service tooltip and the import preview say it is deprecated.
- **API:** `api.shops.merchants.setAudience(id, {mode, userIds})`, `entries(id)`, `setOpen(id, entryId, bool)`, `setAllOpen(id, bool)`; `save` takes `audience`; `setVisible(id, bool)` still works (true = whole party). `api.purse.exchange(req)`, `quoteExchange(req)`, `exchangeFee()`. Socket `fund-exchange`.
- Saved data: merchant lists gain `audience` (`visible` kept, derived from it). A one-time GM migration on load writes it (*Show to players* on → whole party, off → hidden); it is re-runnable and writes nothing once done; a list it can't read is left as it is. New world setting `exchangeFeePercent` (default 0). Stash History gets `coin-exchange` entries. Import/export format unchanged; Bank logs untouched.

## 0.24.0 — 2026-10-22

- **Item tooltips and click-to-open** in the shop editor, the shop window (buy and sell), the Buy and Sell previews and the party stash: hover shows dnd5e's own item tooltip, click opens the item. A character's or the stash's Item uses its own sheet; a shop line opens a temporary, read-only copy (never created in the world). Players' tooltips come only from a trimmed copy in the player view: the name and description they may see, the shop's price, no flags, effects, cost or GM notes, never a hidden line. Without dnd5e's tooltips the plain name tooltip stays.
- **Shop cards:** wares (buy and sell) are cards grouped by category (item type) with the price as coins, the stock and the action; the editor's items table is grouped the same way. No clipped text.
- **Coins:** one shared style for every coin box and amount (shop and merchant purses, the party purse, the Bank, prices, previews, chat cards): the coin's icon, a soft glow in copper, silver, gold or platinum, text centred. Electrum only while *Use electrum* is on (dimmed while a purse still holds some, as before).
- **Settlement** replaces *Linked location* in the shop and service editors and *Group by city* in the list: only Locations' settlements are listed (Locations' `isSettlement` when present, else `settlement: true` / `kind` or `locationType` "settlement", else a Type of Settlement, City, Town, Village or Hamlet); a shop already linked to another place keeps it, marked. Without Locations it is a text field. The list groups by the nearest settlement.
- **Merchant from an Actor:** drop an Actor on a shop or service in the editor to fill the merchant name and portrait; both stay editable, **Clear** empties them. The Actor is kept only as a reference note, so a deleted Actor never breaks the shop; players never get it.
- Saved data: additive only. Optional `settlement` (text) and `merchant.actor` ({uuid, id, name}) on shops and services; the player view lines gain `tip`. No migration. Merchant lists and the Bank's rules are unchanged.

## 0.23.0 — 2026-10-22

- **Players change conditions on their own characters:** new GM Setup switch **Players apply and remove conditions on their own characters** (default off). On: owners get **Apply** and **Remove** for native conditions on every character they own. Off: as before, per character with **Unlock for Owner** in the Conditions tab — an unlocked character's owner can now also **apply** native conditions, not only remove them.
- **Condition controllers** (GM Setup, saved with Save Changes): ticked players apply and remove native conditions on every character, like the GM, and nothing else. The Conditions tab lists them for the GM with **Revoke** (asks to confirm, takes effect at once); a controller sees a *Condition controller* badge. They still need Player Access.
- Enforced on the GM client: a player's apply or remove is re-checked there (owner/switch/unlock or controller, Player Access, native status, sender) and refused otherwise; the player client never edits the Actor. Custom statuses stay GM only; the Cinders Strain chip stays read only for everyone.
- **Overlay background slider** (in the overlay, per user, 0–100 %, default 25 % as before): fades only the window background; the header (now solid), names, conditions and × stay opaque.
- **Fix:** Utilities no longer shows in Foundry's Configure Settings (players saw an empty entry). Player Access was its only listed setting and is in GM Setup.
- API `conditions`: `canApply`, `apply`, `ownersManage`, `setOwnersManage`, `isController`, `controllers`, `setController` (setters and `controllers` GM only).
- Saved data: additive only. New world settings `ownersManageConditions` (false) and `conditionControllers` ({}), client setting `overlayOpacity` (25). No migration.

## 0.22.2 — 2026-10-21

- **Fix: Character Hub level backups are not party characters.** A copy the Hub keeps on level-up ("<Name> - level X", in Ashen Gate / Level backups) no longer shows in Conditions, Rolls, Award Gold, the stash's take list or shop buyer lists, and is not ticked from the dnd5e Primary Party.
- A copy is refused as a target in the API too, for the GM as well: rolls, gold awards, purse deposit/take, stash withdraw and deposit from its sheet, condition locks, and shop buy/sell/services ("That is a level backup copy, not a playable character."). Detected by the Hub's `levelBackup` flag only; nothing is imported from the Hub, and nothing changes without it.
- Saved data: no change. No migration.

## 0.22.1 — 2026-10-21

- **Strain chip read only:** statuses whose id starts with `ag-strain-` (the Cinders 0.8.0 Strain chip) show in Conditions and the overlay with a **Read only** marker ("Changed in Ashen Gate | Cinders or the Character Hub Strain bar") and no Remove / ×, for the GM and for owners of unlocked characters. They are left out of the GM **Apply** list.
- `api.conditions.canRemove` is false for them and `api.conditions.remove` (and player removal requests on the GM client) refuses them with a message saying where to change Strain. Detected by status id only; nothing is imported from Cinders.
- **Fix:** Remove and Apply re-check the character afterwards. If the condition is still there (or wasn't applied) because another effect or module refused the change, you get an error instead of "Removed …".
- Saved data: no change. No migration.

## 0.22.0 — 2026-10-21

- **Chat cards:** every purchase, sale and Bank exchange posts a card whispered to the player who made it and the GM (no public card): who, character, item ×quantity (or coins given and got, with the fee), the total as the shop shows it, and the shop or bank name. The card is posted after the change is done; if chat fails, nothing is refused or put back (a console warning only).
- **Bank log** (GM): each bank keeps its own log of exchanges (who, whose coins, from → to, fee, time), the last 200, shown newest first in a **Log** section of the bank's editor. It lives on the bank's page in the GM Data journal (no player permission); `api.shops.services.log(id)` is GM only. Writing the log can't undo or refuse an exchange.
- Saved data: additive only. Exchanges are appended to the `log` on the bank's own GM Data page (created empty with the bank; a page without one reads as an empty log). Stash History is unchanged. No migration.

## 0.21.0 — 2026-10-21

- **Import JSON** and **Export** on the Shops toolbar (GM). Import reads `Shop`, `Service` and `MerchantList` records from an `ag-foundry-import/0.2` file, shows a preview (Create / Update / Kept / Skipped with the reason, item lines not found), then **Import N**. **Update shops that already exist** switches between keeping and updating existing ids.
- Lines find their Item by permanent id (`item_id`), then `item_uuid`; a line whose item isn't found is skipped and reported, the rest of the shop imports. Prices are stored as copper; ep is refused while *Use electrum* is off. Deleted ids are refused.
- Import writes definitions only: nothing is shown to players, merchant lists come in hidden, and an update keeps stock left, hand-added lines, the merchant's coins now, the location, GM notes, who it is shown to and the sales log.
- **API** (`api.shops`, GM only): `importShops(records, {mode})`, `previewImport(records, {mode})`, `exportShops(ids?)`.
- `scripts/validate-content.mjs` checks Shop, Service and MerchantList records with the same rules; field reference in `docs/shop-schema.md`.
- Saved data: additive only. Imported lines carry an `importKey` so a later update finds them again; existing shops are unchanged. No migration.

## 0.20.1 — 2026-10-21

- **Fix:** a container dropped from a compendium into the party stash now brings its contents (nested containers too, links kept).
- The party stash and the shop editor now read drops with the shared Ashen Gate item-drop helper (`ag-item-drop.mjs`, same file as Quest Log and the other modules). Refusals use its wording: "Drop an item.", "Drop items one at a time." (a folder on the stash list), "That item no longer exists or you can't see it." The shop editor still takes folders (up to 100 items per folder) and a compendium container dropped on a shop now lists its contents too.
- Unchanged: moving items between characters and the stash (all or nothing), the take-out vote, history, purse, gold and shops. Players still can only stash items from their own characters.
- Saved data: no change. No migration.

## 0.20.0 — 2026-10-21

- **Merchant lists** (GM: Shops → Merchant lists): group a city's shops and services in order, then **Show to players (read only)**. Players get Shops → **Merchant list**: each entry with **Look inside** (read only, Buy / Sell / Bank off with "Ask the GM to open this") and an **Open** badge when it is presented to them. A list never lets anyone buy, sell or use a service, also in the API and on the GM client.
- **Services:** **New service** on the Shops toolbar; the editor shows a service type and its settings instead of items and coins. Present / Stop showing / Duplicate / Delete as for shops. A service type this version doesn't know is kept, listed as "Unknown service type", and never shown to players.
- **Bank** (first service): whose coins (character or party purse, no vote), change from, into, how many to get, a preview, **Confirm exchange**. Standard rates, whole coins only ("Ask for a multiple of 10 sp"), optional per-bank fee (0–50 %, default 0, rounded up, in the coin given), no electrum while it is off, unlimited coins. One coin update on the GM client; stash History `bank-exchange`.
- **API** (`api.shops`): `services.*` (`list`, `get`, `create`, `save`, `duplicate`, `delete`, `types`, `quote`, `use`), `merchants.*` (`list`, `get`, `save`, `setVisible`, `delete`), `browse()`. Socket `service-use`.
- Saved data: additive only. Services are new pages in the GM Data journal, lists use its existing lists page, shown lists are new Player View pages, and stash History gets `bank-exchange` entries. No migration.

## 0.19.0 — 2026-10-21

- **Selling to a shop** (design §7c, S1–S9): a shown shop with **Buys from players** on gets a **Buy / Sell** switch in its window. Sell lists the character's items with what the shop pays, and greyed items with the reason they can't be sold (containers, equipped or attuned, wrong type, *Not for sale*, no value). **Coins go to** the character or the party purse.
- **Sell…** or a drag from your own character sheet onto the shop window opens the sale: how many (stacks), what the merchant pays, from where, where the coins go and before → after, then **Sell item**.
- Price: percent × the item's own price × quantity, rounded down to whole copper. Paid from the merchant's coins (largest first, never ep), or unlimited with no purse. Can't pay: "Sorry, the vendor can't afford that." to the player, **Top up shop purse** whispered to the GM.
- The item goes into the shop: stock raised on the same item, or a new hidden line marked **Bought from players** in the editor.
- All or nothing on the GM client (shop page, then coins, then the item, last), in the same queue as purchases; failures put earlier steps back. Party purse sales go to stash History (`shop-sale`); every sale is in the shop's log.
- An open shop editor follows sales and purchases on its shop, so Save Changes no longer puts back sold stock or drops a sold-in line.
- **API** (`api.shops`): `quoteSell`, `sell` (player or GM).
- Saved data: additive only (a `soldIn` mark on sold-in lines, the `buys` summary in the player view). No migration.

## 0.18.0 — 2026-10-21

- **Present a shop** to all players (also those who log in later) or to chosen players: **Present…** on a shop row or in the editor, **Stop showing** to end it, **Open** to see it as players do. Rows show "Shown to all players" / "Shown to N players".
- **Players buy:** the shop opens in its own window for the players it is shown to (and in a new player **Shops** tab → Open shops). **Buy…** asks how many, which of your characters gets it, and who pays (party purse or a character's coins), then shows the total, what you pay, the change and what is left before **Confirm purchase**. Refusals end "Nothing was charged."
- **All or nothing on the GM client:** every purchase is checked again (Player Access, shops on, shown to you, item still for sale and unchanged, stock, your characters), then items, coins and the shop's stock and coins change in that order; a failure puts the earlier steps back, and the GM is whispered what to fix by hand if that fails too. One purchase at a time per shop; a repeated request is never carried out twice; a late GM answer is whispered to the buyer.
- **Party purse purchases** use the party vote when *Party must accept when a player spends the party purse* is on (GM Setup → Shopping; follows the coin vote until saved), and are listed in stash History. The merchant can't make change: exact payment if possible, else refused, with a **Top up shop purse** button whispered to the GM.
- **GM Setup → Shopping:** *Shops on for players* (off by default) and the purse vote above, saved with Save Changes.
- **API** (`api.shops`): `present`, `stopShowing`, `presented` (GM); `open`, `forMe`, `quote`, `buy` (player or GM).
- Saved data: new and additive only. A Journal **Utilities Shops (Player View)** (one page per presented shop, Observer only for the players it is shown to), two new world settings, a new stash History kind `shop-purchase`. Players never read the GM Data journal. No migration.

## 0.17.0 — 2026-10-21

- **New Shops tab (GM only for now)**, between Party Inventory and Roll Tables, with two parts: **Shops** and **Shop editor**. Players see nothing new yet.
- **Shops list:** search (name, merchant, place, item names, id), sort (Group by city, Name, Merchant, Recently changed), count, **New shop**. Shops are grouped under their city (the top of the linked location in Locations) with counts; each row shows the merchant's art or initials, merchant, place, item count, hidden items and cash ("Unlimited cash" or the coins), with **Edit** and **Duplicate**.
- **Shop editor:** shop name, merchant name and art (file picker; initials when empty), linked location (only while Locations is active), flavour text, GM notes. **Items for sale** table: price (number + coin), stock (blank = unlimited), flavour, cost (GM), Hidden, Remove (asks first). Drop items from a sheet, the Items sidebar, a compendium or a folder; a container brings its contents; the source item is never changed; a repeat is marked "Already in this shop". **Restock** puts stock back to where it started.
- **Merchant's coins** (off by default): Add / Remove / Set… with a reason and a labelled confirmation, **Restock cash**, *Show merchant's coins to players* (on by default). **Buys from players**: switch (off), percent (50), item types; saved now, used in a later version.
- Cancel bottom-left, Save Changes bottom-right; **Delete shop** in a Danger zone, with a confirmation; refused while a shop is shown to players. A deleted shop's id is never reused.
- Electrum follows *Use electrum*: no ep in prices or coins while it is off.
- **API:** `api.shops` (`ag-utilities-shops/1`): `list`, `get`, `create`, `save`, `duplicate`, `delete(id, {confirm: true})`, `addItems`, `restock`, `adjustPurse`, `setPurse`, `restockCash`, `log`. Every call is GM only (`GM only.`).
- Saved data: new, additive only. A Journal **Utilities Shops (GM Data)** with no player permission, made on the first save and found by its flag. No existing setting, flag or document changes; no migration.

## 0.16.1 — 2026-10-21

- Shared UI kit 2.1.0 and dialog helper: choice dialogs follow the Ashen Gate look (Cancel on the left, the choices on the right); red buttons, badges and grey text on selected or striped rows are easier to read in every skin (at least 4.5:1); a hidden empty state stays hidden; disabled list rows keep readable text.
- No behaviour or saved-data changes.

## 0.16.0 — 2026-10-21

- UI standard look (same layout): header shows Appearance, then the version, then Help; tabs scroll sideways on narrow windows and History / GM Setup are marked GM-only; buttons, badges, fields, empty states and tooltips use the shared kit. Award Gold looks the same everywhere; a finished check shows a big Success / Failure verdict.
- **GM Setup:** Cancel bottom-left and Save Changes bottom-right in the window footer. Player Access saves only with Save Changes, like every other GM Setup setting (same setting); Cancel puts the boxes back to the saved values.
- Party stash rows are striped; the search box and item count sit in the stash toolbar. Window sizes follow General Manager's Comfortable size; narrow windows reflow by window width, not screen width.
- No saved-data, setting or flag changes.

## 0.15.1 — 2026-10-21

- Confirmations name the action (no more Yes/No), Help opens with a Close button, dialogs follow the Ashen Gate look; test wording removed from player views.
- Header shows just the version (no "Alpha · GM/Player"); the "live acceptance pending" footer text is gone; the no-characters hint now reads "Add at least two characters to start a check." Confirm titles are questions; clearing history and undoing an award, conversion, purse change or condition removal use a red action button.

## 0.15.0 — 2026-10-21

- Shop rules for the coming Shopping feature (no visible change yet): prices in whole copper, change-making with an optional shop purse (exact payment, else "The merchant can't make change"), purchase checks, selling to a shop (sell value, checks, the vendor's payout, stock), the Bank's exchange quote, the player view of a shop or service (no GM data) and History entries. Electrum stays out of all of it while *Use electrum* is off.
- No saved-data changes, no new settings, nothing to click in Forge.

## 0.14.0 — 2026-10-21

- Shared UI kit 2.0.0: rounded compact look for shared parts, Comfortable size option (General Manager → My Appearance), shared dialog helper.
- Dialogs now come from the shared `ag-dialogs.mjs` (same behaviour, now skinned). Local result/check-bar classes renamed from `.ag-` to `.agu-` (no visual change).

## 0.13.2 — 2026-10-21

- **New GM Setup setting: Use electrum** (world setting, default **off**). Off: electrum (ep) is left out of the party purse (cp/sp/gp/pp), Award Gold, coin Deposit/Take, Adjust Purse and the embedded stash (Character Hub); an item priced in ep shows the same value in gp/sp/cp. ep moves and awards are also refused in the API and on the GM client, so nothing new is ever made in electrum. On: everything as before.
- **Money is never hidden.** If the purse still holds electrum while the setting is off, its ep line stays (dimmed) with a note, and the GM gets **Convert electrum to silver/gold**: all of it to silver (1 ep = 5 sp) or to gold (2 ep = 1 gp, an odd one → 5 sp). An exact before → after preview and confirmation come first; it's one purse update, recorded in stash History with **Undo**. Nothing converts automatically. Past History rows keep the coins they recorded.
- **API:** `api.currency` (`ag-utilities-currency/1`): `electrumEnabled()`, `coins()` (the coins to offer), `setElectrumEnabled(bool)` (GM only), hook `ashen-gate-utilities.electrumChanged`. `api.purse` gains `convertElectrum({to, reason})`, `undoConvert(entryId)`, `openConvert()` (GM only). `purse.coins` and `purse.totals()` still list all five coins.
- Character sheets (dnd5e) are not touched.
- Saved data: one new world setting `electrumEnabled`, and History entries of a new kind `purse-convert`. The purse still stores ep; no migration.

## 0.13.1 — 2026-10-21

- **Fix: a container (backpack, pouch…) moved to or from the party stash now takes everything inside it.** dnd5e keeps a container's contents as separate items pointing at the container; until now only the container itself moved, so it arrived empty and its contents stayed behind on the old sheet, loose (no longer in any container). Now the container and all its contents (nested containers too) move together, both directions, on every path: Utilities window, drag and drop, the Character Hub (`api.stash.deposit` / `withdraw` and the embedded stash) and the take-out vote. Quantities and all item data are kept; equipped/attuned are kept as before (no reset).
- **All or nothing.** Every copy is created and checked on the receiving side before anything is removed from the giving side. If any part fails, the copies are removed again, nothing is deleted from the source, and the player is told.
- Stash History, the vote prompt and the move message say what moved with it, e.g. "put Backpack (with 3 items inside) in the stash". Older entries read as before.
- An item taken out of a container (e.g. a pouch inside a backpack) arrives loose, not inside a container.
- Saved data: history entries for containers gain an optional `contents` count. No migration; existing items are not changed.

## 0.13.0 — 2026-10-20

- **`api.rolls.open({skills, dc?, mode, actorIds?, title?})`** (GM only), for partner modules such as Locations' Travel tracker: opens Utilities on **Rolls** with the *Start Rolls* form filled in (mode *Group result* or *Individual rolls*, ticked skills, DC, characters, title). Nothing is sent to players until the GM clicks **Start Rolls**, and every field can still be changed. If a roll is already running, the Rolls tab shows it as usual and nothing is replaced. Players calling it get `GM only.`
- No saved-data changes.

## 0.12.0 — 2026-10-20

- **New API `embed.mount(element, {actorId, mode: 'stash'})`** so a partner module (Character Hub) can show the real party stash inside its own window: the purse strip and the Items list with search, open item, Take, drag in and out, coin Deposit / Take and the GM's Adjust Purse. Returns `{unmount, refresh}`; it refreshes itself on stash changes. See the README.
- Same permissions as the Utilities window, enforced in the same functions: GM always; players need Player Access and the stash on; take-outs keep the party vote.
- The Utilities window is unchanged. No saved data changes.

## 0.11.0 — 2026-10-20

- **New read-only API `stash.listItems()`** for partner modules (Character Hub): `[{id, uuid, img, name, quantity, weight, value, type, typeLabel}]`, sorted by type then name; `[]` when there is no stash or it is empty.
- Same gate as the stash tab: the GM always; players are refused while Player Access is off or the stash is off for players. Listing moves nothing; the take-out vote is unchanged. Additive only: no saved data changes.

## 0.10.1 — 2026-10-19

- **New: separate coin vote setting.** GM Setup has **Party must accept when a player takes coins out**, independent of the item take-out vote. Off: a player's Take from the purse applies at once (same bounds, ownership and one-update-per-document rules) and the History entry reads "No vote needed". On: the existing vote prompt, unchanged.
- Default keeps today's behaviour: until the GM saves GM Setup, the coin vote follows the item vote; once saved it is independent. GM-only to change (world setting, and the API refuses players).
- The GM sees "Coin vote: on/off" under the purse strip; players' purse note reflects it. Help and README updated.
- Saved data: one new world setting `purseVoteRequired` (blank = follow the item vote). No migration needed.
- API: `api.purse.isVoteRequired()`, `api.purse.setVoteRequired(bool)` (GM-only).

## 0.10.0 — 2026-10-19

- **Fix: Party Inventory → Items column headers line up with their rows.** The last column was sized `auto` per row (empty in the header, a Take button in rows), so every grid worked out different widths and headers drifted. Header and rows now render the same cells from one column list and share one CSS template (`--agu-stash-cols`, fixed widths, no `auto`); the narrow layout uses the same rule for both. The last column is now headed **Action** (over Take); **Type** sits over the type text. Text sizes unchanged.
- **New: Party purse** strip at the top of Party Inventory → Items: five labelled counters (Copper, Silver, Electrum, Gold, Platinum) read from the stash Actor's dnd5e `system.currency` (the stash is a dnd5e NPC, which has currency; no new storage).
  - Players: pick their character, a coin and an amount, then **Deposit** (no vote) or **Take** (same party vote as items when *Party must accept* is on). The GM client re-checks ownership and amounts; never more than the giver holds, nothing goes negative, one update per document, only `system.currency.<coin>` changes. If the second update fails the first is put back.
  - GM: **Adjust Purse** (Add / Remove / Set to, optional reason, labelled confirmation). GM-only in the API (`api.purse.adjust`), not just the button. The GM sees and manages the purse even when the stash is off for players.
  - Stash **History** logs every deposit, take (including denied / timed-out) and adjustment with who, coin, amount, purse before → after and reason. GM **Undo** on adjustments and completed takes, once; refused (and the reason shown) if it would take the purse or the character below 0. Players see purse rows without the character's own coin totals.
- **Award Gold** now has a **Coin** choice (cp/sp/ep/gp/pp, default gp) with the same each/split and Undo logic. Older gold awards (no coin recorded) still read as gp.
- Saved data: additive only. New history kinds `purse-deposit`, `purse-take`, `purse-adjust`; gold awards gain `coin`. Old entries render unchanged. No migration needed.
- API: new `api.purse` (`totals`, `deposit`, `take`, `adjust`, `undo`, `openAdjust`); `awardGold` accepts `coin`.
- Not included: currency conversion / making change (possible follow-up).

## 0.9.0 — 2026-10-19

- **Group Checks** and **Roll Requests** are now one **Rolls** tab with one start form. Pick characters (the dnd5e Primary Party is ticked by default, else characters owned by connected players), skills, an optional DC, and a **Result** choice (default **Group result**):
  - *Group result* is the old Group Check: characters choose from the ticked skills, rolls per character 1–5, the average is compared with the DC, tally whispered to the GM.
  - *Individual rolls* is the old Roll Request: tick exactly one skill, one roll per character, each result shown on its own (Success/Failure per roll when a DC is set).
- Unchanged: one active roll at a time across both modes, GM-only Start/Skip/End/Cancel, the GM-client roll check and "Roll not counted" whispers, the player prompt and Roll Now, finished-result card, History.
- Saved data: none changed. History still labels entries Group Check or Roll Request, so old entries show as before. The old `checks`/`rolls` window tab ids both open Rolls.
- No public API changes (there was no start-roll API to keep).

## 0.8.0 — 2026-10-19

- New GM-only **Award Gold** (Party Inventory: next to the stash on/off toggle and in stash **History**). Enter gp, choose *each character gets this* (default) or *split evenly*, an optional reason, and tick characters. Default ticks: members of the dnd5e Primary Party, or characters owned by connected players when no Primary Party is set. A confirmation lists each character's gp before → after; a split pays whole gp only and any remainder is **not handed out** (it stays with you) and is shown before you confirm.
- Each character gets one update to `system.currency.gp`; no other coins or fields change. A chat card goes to the GM (or to everyone if ticked). The award is written to stash History with amount, characters, before/after gp, reason, time and GM.
- **Undo** on a gold History row takes the gold back from each character who still has at least that much, refuses (and names) anyone who has spent it, and never undoes a character twice. Players see only public awards in History, without gp totals.
- API: `api.awardGold({amount, mode, actorIds, reason, public})`, `api.undoGoldAward(entryId)` (also under `api.gold`); GM-only inside the API.
- Saved data: adds a `gold-award` entry type to the existing stash History list (additive; old entries render unchanged). Needs dnd5e currency; refuses clearly if `system.currency.gp` is missing.

## 0.7.3 — 2026-10-19

- A Group Check / Roll Request roll the GM client cannot count (the check already ended, the character's slots are used up, the roll proof doesn't match) is no longer dropped silently: the player and the GM get a whispered "Roll not counted: <reason>" chat line. Before, the player only saw "awaiting GM acceptance" forever.
- No saved-data or permission changes.

## 0.7.2 — 2026-10-19

- Skip / End / Cancel on a check, Clear stash history and Remove a non-native condition now use Foundry dialogs instead of the browser's `confirm` (which the desktop app lacks). Each has a labelled action button, with Cancel on the left. The test-fixture reset prompts do the same.
- New **Help** button in the header (draft text).
- No saved-data or permission changes.

## 0.7.1 — 2026-10-19

- If a finished Group Check's tally can't be posted to GM chat, the GM now gets a warning notification instead of a console-only message. The result itself was already saved and still shows in Group Checks and History.
- No saved-data or permission changes.

# Changelog — Ashen Gate | Utilities

## 0.7.0 — 2026-10-19

The party stash now lives inside the Utilities window; there is no separate stash window any more.

- **Party Inventory** tab hosts the stash: item list with details, search, Take, and an **Items / History** sub-tab. The "Open Party Stash" button is gone.
- Drop an item from any character sheet (Tidy5e included) anywhere on the Party Inventory tab to stash it; the tab outlines and the drop strip lights up while you drag. Drag a row onto a character sheet to take it out.
- Rules unchanged: whole stacks, party vote (GM toggle, GM never voted on, 60 s timeout), History log (GM clears), GM-side writes, stash on/off for players. No saved-data changes; the `stash` API keeps its shape (`stash.open()` now opens Utilities on Party Inventory).
- Utilities can be resized narrower (min 360 px); the item list collapses to a compact layout when the window is narrow.

## 0.6.1 — 2026-10-19

- Actors sidebar launcher is the full-width row under the other launchers. Buttons wrap their labels instead of clipping, use the Ashen Gate theme tokens for hover/focus, and the grid reflows with no gap when a module is off or hidden by Player Access.

## 0.6.0 — 2026-10-19

Party stash: optional take-out vote and a history log.

- New GM Setup checkbox **Party must accept when a player takes an item out**. On (the default, same as 0.5.x): any other player can deny, and no answer in 60 seconds cancels. Off: a player withdraws freely with no vote. The GM is never voted on. The primary GM client checks the setting when it runs the move, so a player client can't skip or force a vote.
- New **History** tab in the Party Stash window: every deposit and take-out with who (player and character), the item (icon, name, quantity), how it was approved (party accepted, party denied, no answer in time, no vote needed, GM), and real and world time. Denied and timed-out take-outs are listed too. Players can read it while the stash is on; only the GM can clear it (with a confirmation).
- The log is written only by the GM client, stored in the new hidden world setting `stashHistory`, and keeps the latest 500 entries (oldest trimmed). It shows 50 at a time with **Show more**.
- API (additive): `stash.isVoteRequired()`, `stash.setVoteRequired(bool)`, `stash.history()`, `stash.clearHistory()`. Existing calls are unchanged.
- New world settings `stashVoteRequired` (default on) and `stashHistory` (default empty). No migration needed.

## 0.5.0 — 2026-10-18

Party stash overhaul.

- The party stash has its own **Party Stash** window instead of opening the Actor's features tab. Each item shows its icon, name, quantity, weight, value and type, grouped by type, with a search box. Click a name to open the item's sheet.
- GM world toggle (GM Setup, or Party Inventory → **Turn On for Players**). Off by default; while off, players can't see the stash or move items. While on, players get Observer permission on the stash Actor so item sheets open read-only.
- **Drag in:** drag an item from your own character sheet onto the Party Stash window. The GM client moves it (no copy left behind).
- **Take out:** drag a row onto your character sheet, or use **Take**. Every other connected player gets an Accept/Deny popup. Any deny, or no answer within 60 seconds, cancels and the item stays. On approval the GM client moves it. Dragging a stash item onto a sheet never makes a native copy.
- The GM moves items freely: drag from any sheet into the stash, drag a row onto any sheet, or use Take with any character. No vote.
- Player actions are checked again by the primary GM client (stash on, Player Access on, you own the character); the player's own client never edits the stash.
- New world setting `stashEnabled` (hidden, default off). No migration needed: the existing stash Actor is reused.

## 0.4.0 — 2026-10-18

Conditions overhaul.

- Players now see the same Conditions view as the GM, for every party character they can see (Limited permission or better). The GM still sees every character.
- Per-character removal lock, set by the GM in the Conditions tab (**Unlock for Owner** / **Lock Removal**). Every character starts locked. When a character is unlocked, its owner can remove its conditions.
- The lock is enforced, not just hidden: a player's removal is sent to the primary GM client over the module socket, which checks ownership and the lock again before removing. A locked, unowned or forged request changes nothing, and the player is told why.
- New **Pop Out Overlay**: a mostly transparent window with each character's name in bold, then a bulleted list of their conditions, with a small × where you may remove one. It is a per-user toggle, remembers where you put it, and updates live.
- Custom statuses work as in 0.3.x: marked Custom, traced to their source effect, and the GM can always remove them. Players can't remove Custom statuses, even when unlocked.
- New settings: `conditionUnlocks` (world, hidden, starts empty, so everything is locked), `overlayOpen` and `overlayPosition` (per user). No migration needed. The module now uses a socket (`"socket": true`).

## 0.3.1 — 2026-10-18

- New look from the shared Ashen Gate UI kit (`styles/ag-ui.css`): cleaner type, consistent padding, header, tabs, buttons and fields that match every other Ashen Gate module.
- Follows the appearance chosen in General Manager, live, with no reload. Without Manager it uses the built-in Standard look.
- Dropdowns no longer cut off the bottom of their text.
- The Actors-sidebar launcher buttons now match the Manager and Location Builder buttons in the Items sidebar, with padding inside the sidebar edges.
- New **Appearance** button in the header, for players and the GM. It opens General Manager's My Appearance window, and it is hidden when Manager isn't active.

## 0.3.0 — 2026-10-18

Beta-feedback quick wins.

- Group Check: the finished result now stays on screen for everyone until the GM clicks **Clear Result** (or starts the next check). It is also still saved to History.
- Group Check: when a check finishes, the GM gets a whispered chat message tallying every character's roll, the average, the DC and the verdict.
- Group Check: bigger type, and a segmented check bar that lights up as each roll comes in.
- Group Check: the roll form shows each character's skill bonus, and pre-selects Advantage or Disadvantage from the character's sheet and active effects (dnd5e roll modes, plus Midi-QOL style effect flags). The player can change it before rolling. The GM sees each pending character's bonuses for the allowed skills.
- RollTables: tables with document or compendium results can now be rolled. Utilities uses Foundry's own `RollTable#draw`, lists the drawn documents with an Open button and sends them as `@UUID` links.
- Conditions: statuses Foundry does not list (for example "magical" or "thinking" on imported characters) are marked Custom, traced to the effect that grants them, and linked to its source when known. The GM can always remove them: effects on the Actor are deleted, effects inherited from an Item are disabled instead of editing the Item.
- New setting `lastResult` (world, hidden) holds the finished check; no migration needed, it starts empty.

## 0.2.4 — 2026-10-18

- Fix: the shared Ashen Gate launcher group now sits above the Actors sidebar header instead of inside it, so Foundry's Create Actor / Create Folder buttons show again. Tighter padding around the group.

## 0.2.3 — 2026-10-18

- Fix: opening the Utilities window failed in Foundry V14 with "Cannot add property minWidth, object is not extensible". ApplicationV2 window position doesn't accept `minWidth`/`minHeight`; the minimum size is now set in CSS.

## 0.2.2 — 2026-10-18

- Actors sidebar: the launcher button now joins one shared "Ashen Gate" group at the top of the Actors sidebar, with the same style as the other modules' buttons and a fixed order: Profession Ledger, Skill Trees, Quest Log, Factions & Renown, Headquarters, Utilities (#2).
- Re-rendering the sidebar no longer duplicates the button; Player Access still hides it, and the group disappears when it has no buttons.

## 0.2.1 — 2026-10-18

- Moved to the `ashen-gate-foundry` repository. No gameplay changes.
- Installs and updates through the manifest URL; releases are built automatically.

## 0.2.0 Alpha — 2026-10-17 — Uncommitted review candidate

- Group Check resolve/archive/clear path, early end with audited skips; one active interaction without stale cross-tab mirroring.
- Dedicated Group Check and Public Roll Request surfaces; automatic pending-roll player prompt and larger Roll Now button.
- Detailed GM session History with individual DC comparison and group results.
- Party-native Condition overview, remote ActiveEffect refresh, native icon presentation.
- RollTable text-only preflight before rolling, including fail-closed document results.
- GM-only Observer-independent stash preview, minimum window size, compact controls and Actors launcher rank 60 group.
- GM-only real Foundry fixtures, 32 manual tests with outcome/notes on same row, and 57 passing source tests.

## 0.1.0 Alpha — 2026-10-16 — GitHub published prior release

- Initial Group Checks, public skill Roll Requests, text RollTable Messenger, native conditions, and GM-only Party Inventory preview.
