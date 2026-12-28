## 0.5.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

## 0.5.0 — 2026-12-12

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, a short **Getting started** comes first, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.
- **The stash can no longer duplicate an item.** Two moves of the same item at nearly the same moment (a double drop, a drop on the sheet and on the list, or the GM's Take at the same time as a player's) could leave two copies. Every stash move (Add to stash, Take, Delete) now runs one at a time on the GM's client, and each one checks again that the item is still there; the second move is refused ("That item is no longer there") instead of making a copy. A player's Take still waits for the party vote first, so a vote never holds up anyone else.
- **The right GM answers.** With two GM-level users connected, Party Fund now uses the same GM client as Downtime and the Profession Ledger (Foundry's active GM: a full GM before an Assistant GM), so every write to the purse goes through one queue.
- **Clearer timeout message.** When the GM's client doesn't answer in time, the message no longer says "Nothing was changed" (the GM may still finish). It now says the result is not known yet and asks you to check the purse, the stash and History before trying again.

No settings or saved data change.

## 0.4.1 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.4.0 — 2026-11-12

- **One-step payments from the purse.** New `api.purse.pay({amountCp, reason, source?})` (GM only, like Adjust; same contract `ag-party-fund-purse/1`) takes a whole amount from the party purse, choosing the coins the way a Merchants shop is paid (gold first, then smaller coins, then the smallest larger coin; change back largest coin first, never electrum) in **one** update of the stash. Electrum pays only while *Use electrum* is on; electrum held while it is off is left alone. Returns `{ok: true, paid, change, before, after, entryId}` or `{ok: false, error: 'short' | 'denied' | 'no-stash' | 'bad', message}`; a refusal never throws and changes nothing. Other modules (Downtime) no longer need two Adjusts to make change, so a purse can't be left half-changed.
- **History.** Each payment is one row ("GM paid 1 gp 5 sp from the party purse (Downtime)", with the reason and "Paid 1 pp · change 8 gp 5 sp"). The GM can **Undo** it: the paid coins go back and the change comes out in one update, refused and noted on the row if the purse no longer holds the change. Players see the row without undo details. Help and README updated. No settings or saved data change.

## 0.3.1 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.3.0 — 2026-11-09

**The party stash moved here from Utilities: Party Fund is now the one place for the purse and the stash.** The window has three tabs: **Purse** (what was the Party Fund tab), **Items** (what was Utilities → Party Inventory → Items) and **History** (the coin log and the item history in one list with a Show filter of All, Coins or Items). The item stash is called the **stash** everywhere (Add to stash…, Stash on for players, the Hub's Stash view).

- **Moved with its behaviour unchanged:** Take (with the party vote), Add to stash…, Delete…, drag and drop onto the Items tab and onto character sheets, containers moving whole, item tooltips, the stash history and its Undo-able gold awards, **Award Gold…** (now on the Purse tab for the GM), the take-out vote prompt, the GM Setup switches and the `stash`, `embed`, `currency` and `gold` api groups.
- **No more Open Utilities….** With no stash yet, the Purse and Items tabs (and the Character Hub embed) show **Create Stash** to the GM. The stash is still found by its marker flag, this module's own or the one Utilities set (`flags.ashen-gate-utilities.partyStash`, read, never rewritten).
- **GM Setup** is now Player Access (for the whole window), Purse (*Purse on for players*, the coin vote, the exchange fee), Stash (*Stash on for players*, *Party must accept when a player takes an item out*) and Coins (*Use electrum*, which this module owns now; Merchants and the Character Hub follow it).
- **Nothing is lost.** The first time this version starts after Utilities was updated (0.51.0), one GM client copies what Utilities saved under this module's ids: the stash history (matched by id), the stash's on/off and vote settings, and the electrum switch (Utilities' saved value wins once). It is read-only on the Utilities side and writes nothing to the stash character. It can be run again from **Utilities data** under the Purse tab and only adds what is missing. While Utilities 0.50.x still runs the stash this module waits (one notice, no Dock entry, no sockets) so nothing moves twice; update Party Fund first, then Utilities.
- **New settings** (world, not shown in Configure Settings): `stashEnabled`, `stashVoteRequired`, `stashHistory`, `stashAdoption`.
- **API.** New groups `stash` (`ag-party-fund-stash/1`), `currency` (`ag-party-fund-currency/1`), `gold` (`ag-party-fund-gold/1`); `embed` also mounts `stash`. The old `Open Utilities…` action is gone. Tests are mocked; check it in Forge: open the Party Fund as GM and as a player, take and stash an item, award gold, read History.

## 0.2.2 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.2.1 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.2.0 — 2026-11-06

The "No party purse yet" empty state (in the Party Fund window and in the Character Hub embed) now has an **Open Utilities…** button for the GM. It opens Ashen Gate | Utilities on Party Inventory, where the party stash is created. The button needs Utilities 0.50.0 or later (it uses `api.openTab`, feature-detected); with an older Utilities, or for a player, there is no button and nothing else changes. Paired with Utilities 0.50.0. No settings or saved data change.

## 0.1.6 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.1.5 — 2026-11-06

The Bank service is retired in Merchants 0.2.0; **Change coins** here is the one way to change coins.

- Internal names no longer say Bank: `bankQuote` and `bankText` are `exchangeQuote` and `exchangeText`, and the exchange refusal reads "The exchange fee must be a whole number from 0 to 50." The Settings note no longer points to a Bank's own fee.
- Old log rows from a retired Bank service stay readable in the Party Fund log (shown as an Exchange) and are still copied from Utilities. Saved data is not changed.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.1.4 — 2026-11-06

UI pass. Labels only; no settings, saved data or API change.
- **Buttons that open a dialog end with an ellipsis:** **Adjust purse…** and **Convert electrum to silver or gold…** (the electrum notice names the same button).
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.1.3 — 2026-11-05

- **Merchants can follow Use electrum.** The trade api (`purse.trade`, still `ag-party-fund-trade/1`) gains `electrumEnabled()`, and the Party Fund fires `ashen-gate-party-fund.electrumChanged` when its switch changes, so Merchants shows the same coins without a second switch. Additive; no saved value changes.
- **Waiting means waiting.** While Utilities 0.48.x still runs the Party Fund, this module no longer registers a Dock entry or offers `api.open` (matches the README: no launcher that cannot serve requests).
- **Help.** The *Utilities data* copy is at the bottom of the Party Fund tab, not "under the Log".
- **Cleanup.** Removed extraction leftovers nothing used (`entryCoin`, `coinsText`, `SHOP_HISTORY_KINDS`, `NO_CHANGE`, `coinCopy`, the unused `__socket` export and dormant flag) and three CSS rules for UI that is gone (`.agpf-line`, `.agpf-subpanel`, `.agpf-purse-line`). The shop and bank log kinds Merchants writes are kept. No behaviour change.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.1.2 — 2026-11-05

**Fixed: the embed said "Merchants is hidden by the GM" instead of naming the Party Fund** (a leftover from the extraction). Player-facing text only; no settings, data or API changes. Tests are mocked Foundry; they prove the markup, not the live Forge.

## 0.1.1 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.1.0 — 2026-11-05

New module: **Ashen Gate | Party Fund**. The party's shared purse, moved out of Utilities with its behaviour unchanged.

- **Moved, not changed.** The purse (the coins of the party stash character), **Deposit**, **Take** (with the party vote), **Change coins** at the standard rates with the GM's fee, the GM's **Adjust** and **Undo**, the electrum conversion, the coin log, the whispered cards, and the embed that the Character Hub shows under Inventory → Party stash.
- **The stash stays in Utilities.** The purse is the `system.currency` of the party stash Actor, which Ashen Gate | Utilities creates and owns (items, Award Gold, the stash History). The Party Fund finds that Actor by Utilities' own marker (`flags.ashen-gate-utilities.partyStash`, read as a plain property, so it works whether or not Utilities is active) and writes only its five coin fields. Without a stash the tab says to create one in Utilities.
- **Own namespace.** Settings, the fund log, the module socket (`module.ashen-gate-party-fund`, addressed with `recipients` and sender-checked as in Utilities 0.44.2) and the public api (`api.purse`, contract `ag-party-fund-purse/1`; `api.embed`, `ag-party-fund-embed/1`) belong to the Party Fund.
- **Nothing is lost.** The coin log (purse moves, exchanges, and the shop and bank entries paid from or into the purse) and the settings (Player Access, *Party Fund on for players* from the stash switch, the coin vote, the exchange fee, electrum) are read from Utilities and copied once when Utilities has been updated to 0.49.0; Utilities' data is never changed. An unsaved coin vote keeps following the stash item vote. The Log's **Utilities data** copies again on request (adds only what is missing, never overwrites). While Utilities 0.48.x still runs the Party Fund, this module waits and says so.
- **Shops.** Ashen Gate | Merchants lets a shop pay from, or into, the purse through `api.purse.trade` (`ag-party-fund-trade/1`); the Party Fund works without Merchants.
- **Downtime** and **Character Hub** read `ashen-gate-party-fund` first and Utilities' older `api.purse` second.
- **Dock.** Registers a Party Fund entry (Run group, Player Access applies) through `ag-dock/1`; nothing happens without the Dock. There is no Actors-sidebar button.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.
