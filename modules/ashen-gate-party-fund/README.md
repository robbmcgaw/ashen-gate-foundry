# Ashen Gate | Party Fund

Module ID `ashen-gate-party-fund` · Foundry V14 · dnd5e. The party's shared purse: **Deposit** coins from a character, **Take** coins out (the other connected players vote), **Change coins** at the standard rates, the GM's **Adjust** and **Undo**, and a **Log** of who moved how much and when. It moved out of Ashen Gate | Utilities in 0.1.0 with its behaviour unchanged. It works on its own with the dnd5e system; Utilities (the party stash character that holds the coins), Merchants (shops that pay from the purse), the Character Hub, the Dock and General Manager are optional and feature-detected.

Open it from the **Dock** (Party Fund), from the Character Hub's Inventory → Party stash, or `game.modules.get('ashen-gate-party-fund').api.open()`. The GM always sees it; players see it once **GM Setup → Player Access** and **Party Fund on for players** are on.

## The purse

The purse is the `system.currency` of the **party stash** character, an NPC Actor that **Ashen Gate | Utilities** creates and owns (with the stash's items, Award Gold and its History). The Party Fund finds it by Utilities' own marker (`flags.ashen-gate-utilities.partyStash`, read as a plain property, so it works whether or not Utilities is active) and writes only the five coin fields. With no stash yet, the tab says to create one in Utilities.

- **Party Fund tab:** one **Character** picker drives every form. **Deposit** moves coins from the character into the purse, **Take** moves them out (when *Party must accept when a player takes coins out* is on, every other connected player must accept; one deny, or no answer in 60 seconds, cancels; the GM is never asked), **Change coins** changes a character's or the purse's coins at the rates 1 pp = 10 gp = 100 sp = 1000 cp (you say how many you want to get; the fee is taken in the coin you give, rounded up; electrum only while it is on; the purse needs no vote). Coin moves are one currency update per document, queued so two moves never read the same total; a failed second update puts the first back.
- **GM:** **Adjust purse…** (add, remove, set, with a reason, never below 0), **Convert electrum to silver or gold…** (value kept exactly, only when the purse still holds electrum while electrum is off), and **Undo** in the log (a take is undone only if the character still holds the coins; an adjustment only if the purse still holds them; the refusal is logged).
- **Log:** newest first. A player sees purse moves without any character's own coin totals, and exchanges only when they were theirs or the purse's. The latest 500 entries are kept (setting `fundLog`). Chat cards for deposits, takes and exchanges are whispered to the player and the GM, never public.
- **GM Setup:** *Player Access*, *Party Fund on for players* (off by default), *Party must accept when a player takes coins out*, *Use electrum* (follows Utilities while it is active), and the *Coin exchange fee* (0 to 50 %). Nothing changes until Save Changes.

**No purse yet:** the empty state (window and Character Hub embed) shows **Open Utilities…** to the GM when Utilities' `api.openTab` and `api.canOpenTab('inventory')` exist (Utilities 0.50.0+, feature-detected, GM only). It opens Utilities on Party Inventory, where the stash is created. Without that API there is no button.

## Coming from Ashen Gate | Utilities

- **What is copied:** the coin log (purse moves, coin exchanges, and the shop entries (and any exchange a retired Bank service logged) paid from or into the purse; the stash's item and gold-award entries stay in Utilities) and the settings *Player Access*, *Party Fund on for players* (from the stash switch, so exactly the people who saw the purse still do), the coin vote (an unsaved one keeps following the stash item vote, now as a saved value), the exchange fee and *Use electrum*. The purse itself needs no copy: it is still the stash's coins.
- **When:** the first time the Party Fund starts after Utilities was updated to 0.49.0. While Utilities 0.48.x still runs the Party Fund, this module stays quiet (no sockets, no Dock entry, no `api.open`, no purse api) and the GM sees one notice, so a coin move never happens twice.
- **Again:** the **Utilities data** section under the GM's Log previews and runs the same copy. It adds only entries the Party Fund does not have (matched by id) and never overwrites one. Utilities' data is never changed.

## Shops

Ashen Gate | Merchants asks the Party Fund, through `api.purse.trade` (`ag-party-fund-trade/1`), for the purse a shop pays from or into: the Actor (only where the user may use it), whether players may use it, the coin vote, a queue so two changes never read the same total, and the log (GM only). The Party Fund works without Merchants, and shops work without the Party Fund.

## Public API

`game.modules.get('ashen-gate-party-fund').api` (contract `ag-party-fund/0.1`): `open`, `playerAccess` (`ag-player-access/1`), `purse` (`ag-party-fund-purse/1`), `embed` (`ag-party-fund-embed/1`) and `legacy` (`ag-party-fund-legacy/1`, GM only).

- `purse.totals()` → `{cp, sp, ep, gp, pp}` (players only while the Party Fund is on for them), `deposit({actorId, coin, amount})`, `take({actorId, coin, amount})` (a player's request goes to the GM client; take asks the party), `adjust({coin, op: 'add' | 'remove' | 'set', amount, reason})` and `undo(entryId)` (GM only), `convertElectrum({to, reason, expectEp})`, `undoConvert(entryId)`, `openAdjust()`, `openConvert()` (GM only), `exchange({payFrom: 'actor' | 'purse', actorId, from, to, receive})` → the receipt text, `quoteExchange(...)` → the plan or a refusal, `exchangeFee()`, `isEnabled()` / `setEnabled(bool)`, `isVoteRequired()` / `setVoteRequired(bool)`, `log()` (as the user may read it).
- `purse.trade`: what Merchants uses (above), including `electrumEnabled()` so Merchants shows the same coins.
- `embed.mount(element, {actorId, mode: 'fund'})` → `{unmount, refresh}`: the purse with its Character / Coin / Amount / Deposit / Take form, with the same gates as the window.

Older callers: Downtime's *Pay gold into the party fund* and the Character Hub's party stash panel read this api first and Utilities' `api.purse` (up to 0.48.1) second.

## Install

Foundry or The Forge: **Add-on Modules → Install Module → Manifest URL**, paste

`https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/raw/main/modules/ashen-gate-party-fund/module.json`

and Install, then enable it in the world. Updates arrive through Check for Updates / Forge's update button. Every version from 2026-11-09 on is also kept on the [`releases` branch](https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/tree/releases) (folder `ashen-gate-party-fund-v<version>`). Change history is in [CHANGELOG.md](CHANGELOG.md).

## Test players

General Manager (0.98.0+) can list "Test players" (GM Setup > General). A Test player sees the Party Fund as if Player Access were on (*Party Fund on for players* still applies). Reads only the world setting `ashen-gate-manager.testPlayers` through this module's own copy of `ag-test-players.mjs`; it grants no GM power. Contract (`ag-test-players/1`): [docs/test-players.md](../../docs/test-players.md).

## Socket messages

Channel `module.ashen-gate-party-fund`. Every emit passes `recipients` (`emitTo` in `socket.mjs`; an empty list sends nothing). Requests (`purse-deposit`, `purse-take`, `fund-exchange`): active GM user ids. `receipt`: the requesting user only. `vote-request` and `vote-closed`: the poll's voters. `vote`: active GM ids. Receivers check who sent a message: a receipt or a vote request must come from a GM, a request must come from the user it names, a vote from the voter.
