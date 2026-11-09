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
