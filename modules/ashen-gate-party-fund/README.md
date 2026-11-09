# Ashen Gate | Party Fund

Module ID `ashen-gate-party-fund` · Foundry V14 · dnd5e. The party's shared **purse and stash** in one window: **Purse** (Deposit coins from a character, Take coins out with a party vote, Change coins at the standard rates, the GM's Adjust and Award Gold), **Items** (the shared stash: Take, Add to stash…, Delete…, drag and drop, party consent for taking an item out) and **History** (the coin log and the item history together, with a Show filter). The purse moved out of Ashen Gate | Utilities in Utilities 0.49.0 and the stash in Utilities 0.51.0 (this module 0.3.0), both with their behaviour unchanged. It works on its own with the dnd5e system; Merchants (shops that pay from the purse), the Character Hub, the Dock and General Manager are optional and feature-detected.

Open it from the **Dock** (Party Fund, the one party button), from the Character Hub's Inventory → Stash, or `game.modules.get('ashen-gate-party-fund').api.open()`. The GM always sees it; players see it once **GM Setup → Player Access** is on, and then the Purse tab while **Purse on for players** is on and the Items tab while **Stash on for players** is on. Player Access gates the whole window.

## The stash character and the purse

The **stash** is an NPC Actor (named Party; rename it if you like) whose items are the stash and whose `system.currency` is the **purse**. It is found by its marker flag, never by name: this module's own `flags.ashen-gate-party-fund.partyStash`, or the `flags.ashen-gate-utilities.partyStash` that Utilities set on it before the stash moved here (read as a plain property, never rewritten). With no stash yet, the Purse and Items tabs show **Create Stash** to the GM (and a note to ask the GM to a player). While the stash is on for players they get Observer permission on it so they can read item sheets; they never edit it, and the primary GM client moves items and coins for them.

- **Purse tab:** one **Character** picker drives every form. **Deposit** moves coins from the character into the purse, **Take** moves them out (when *Party must accept when a player takes coins out* is on, every other connected player must accept; one deny, or no answer in 60 seconds, cancels; the GM is never asked), **Change coins** changes a character's or the purse's coins at the rates 1 pp = 10 gp = 100 sp = 1000 cp (you say how many you want to get; the fee is taken in the coin you give, rounded up; electrum only while it is on; the purse needs no vote). Coin moves are one currency update per document, queued so two moves never read the same total; a failed second update puts the first back. GM: **Adjust purse…** (add, remove, set, with a reason, never below 0), **Convert electrum to silver or gold…** (value kept exactly, only when the purse still holds electrum while electrum is off) and **Award Gold…** (one update per character, a chat card whispered to the GM or shown to players).
- **Items tab:** search, **Take into** a character, **Add to stash…**, a table per item type with **Take** and **Delete…**, and a drop zone over the whole tab. An item moves with everything inside a container, all or nothing. Dragging a stash row onto a character sheet takes it out (with the party vote); dragging an item from a sheet onto the tab puts it in. A GM can also add a copy from the Items sidebar. **Delete…** removes an item, or part of a stack, for good after a confirmation (no vote; GM, or a player with a character they own).
- **History tab:** the coin log (purse moves, coin exchanges, shop purchases and sales) and the item history (deposits, take-outs, deletes, gold awards), newest first, with a **Show** filter (All, Coins, Items). A player sees purse moves without any character's own coin totals, exchanges only when they were theirs or the purse's, and only gold awards the GM made public. The GM has Undo on purse adjustments, takes, electrum conversions and gold awards (a take is undone only if the character still holds the coins; refusals are logged), and **Clear Coin Log…** / **Clear Item History…**. The latest 500 entries of each list are kept (settings `fundLog` and `stashHistory`).
- **GM Setup:** *Player Access*; Purse: *Purse on for players*, *Party must accept when a player takes coins out*, *Coin exchange fee* (0 to 50 %); Stash: *Stash on for players*, *Party must accept when a player takes an item out*; Coins: *Use electrum*. Nothing changes until Save Changes.

## Coming from Ashen Gate | Utilities

- **What is copied (read once, never changed or deleted there):** the coin log (purse moves, coin exchanges and the shop entries paid from or into the purse), the stash history (deposits, take-outs, deletes and gold awards, matched by id), and the settings *Player Access*, *Purse on for players*, *Stash on for players*, the coin vote and the item vote, the exchange fee and *Use electrum* (Utilities' saved value wins once, because the purse followed it while Utilities was active). If the GM had switched Utilities' *Party stash* feature off, the stash starts off for players. The stash character and its items need no copy: nothing on the Actor is written.
- **When:** the first time the Party Fund starts after Utilities was updated to 0.51.0, on one GM client. While Utilities 0.50.x still runs the stash, this module stays quiet (no sockets, no hooks, no Dock entry, no `api.open`, no purse or stash api) and the GM sees one notice, so an item or coin never moves twice. Updating Utilities first is safe too: the stash and purse are simply not served until this module is updated.
- **Again:** the **Utilities data** section under the Purse tab previews and runs the same copy. It adds only entries and settings the Party Fund does not have and never overwrites one. Safe to run any number of times.

## Shops

Ashen Gate | Merchants asks the Party Fund, through `api.purse.trade` (`ag-party-fund-trade/1`), for the purse a shop pays from or into: the Actor (only where the user may use it), whether players may use it, the coin vote, a queue so two changes never read the same total, and the log (GM only). The Party Fund works without Merchants, and shops work without the Party Fund.

## Public API

`game.modules.get('ashen-gate-party-fund').api` (contract `ag-party-fund/0.1`): `open`, `playerAccess` (`ag-player-access/1`), `purse` (`ag-party-fund-purse/1`), `stash` (`ag-party-fund-stash/1`), `currency` (`ag-party-fund-currency/1`), `gold` (`ag-party-fund-gold/1`), `embed` (`ag-party-fund-embed/1`) and `legacy` (`ag-party-fund-legacy/1`, GM only). While Utilities 0.50.x still runs the stash the api is only `{version, contract, waiting: true}`.

- `purse.totals()` → `{cp, sp, ep, gp, pp}` (players only while the purse is on for them), `deposit({actorId, coin, amount})`, `take({actorId, coin, amount})` (a player's request goes to the GM client; take asks the party), `adjust({coin, op: 'add' | 'remove' | 'set', amount, reason})` and `undo(entryId)` (GM only), `convertElectrum({to, reason, expectEp})`, `undoConvert(entryId)`, `openAdjust()`, `openConvert()` (GM only), `exchange({payFrom: 'actor' | 'purse', actorId, from, to, receive})` → the receipt text, `quoteExchange(...)` → the plan or a refusal, `exchangeFee()`, `isEnabled()` / `setEnabled(bool)`, `isVoteRequired()` / `setVoteRequired(bool)`, `log()` (as the user may read it).
- `purse.trade`: what Merchants uses (above), including `electrumEnabled()` so Merchants shows the same coins.
- `stash.isEnabled()` / `setEnabled(bool)`, `isVoteRequired()` / `setVoteRequired(bool)` (the setters are GM only), `listItems()` (read-only rows, same gate as the Items tab), `deposit(itemUuid)`, `withdraw(itemId, actorId)` (asks the party), `deleteItem(itemId, quantity?)`, `history()` (as the user may read it), `clearHistory()` and `create()` (GM only), `open()` (the Items tab).
- `currency.electrumEnabled()`, `setElectrumEnabled(bool)` (GM only), `coins()`, and the hook `ashen-gate-party-fund.electrumChanged`.
- `gold.award({amount, mode, actorIds, reason, public, coin})`, `undo(entryId)`, `defaultRecipients()`, `openDialog()` (GM only).
- `embed.mount(element, {actorId, mode: 'fund' | 'stash'})` → `{unmount, refresh}`: the purse with its Character / Coin / Amount / Deposit / Take form, or the Items tab, with the same gates as the window.

Utilities keeps a thin, deprecated shim for its former `stash`, `embed`, `currency`, `gold`, `awardGold` and `undoGoldAward` groups that forwards to this api (see Utilities' README); new code should call this module.

## Install

Foundry or The Forge: **Add-on Modules → Install Module → Manifest URL**, paste

`https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/raw/main/modules/ashen-gate-party-fund/module.json`

and Install, then enable it in the world. Updates arrive through Check for Updates / Forge's update button. Every version from 2026-11-09 on is also kept on the [`releases` branch](https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/tree/releases) (folder `ashen-gate-party-fund-v<version>`). Change history is in [CHANGELOG.md](CHANGELOG.md).

## Test players

General Manager (0.98.0+) can list "Test players" (GM Setup > General). A Test player sees the Party Fund as if Player Access were on (*Purse on for players* and *Stash on for players* still apply). Reads only the world setting `ashen-gate-manager.testPlayers` through this module's own copy of `ag-test-players.mjs`; it grants no GM power. Contract (`ag-test-players/1`): [docs/test-players.md](../../docs/test-players.md).

## Socket messages

Channel `module.ashen-gate-party-fund`. Every emit passes `recipients` (`emitTo` in `socket.mjs`; an empty list sends nothing). Requests (`purse-deposit`, `purse-take`, `fund-exchange`, `stash-deposit`, `stash-withdraw`, `stash-delete`): active GM user ids. `receipt`: the requesting user only. `vote-request` and `vote-closed`: the poll's voters (the request says whether coins or an item are being taken out). `vote`: active GM ids. Receivers check who sent a message: a receipt or a vote request must come from a GM, a request must come from the user it names, a vote from the voter.
