## 0.5.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

## 0.5.0 — 2026-12-12

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, a short **Getting started** comes first, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.
- **Trades in different shops can't overlap any more.** Purchases and sales used to wait in line only within one shop, so one character buying or selling in two shops at nearly the same moment could be charged once for two items, or sell an item twice and end up with neither the item nor the payment. Every purchase and sale now runs one at a time on the GM's client, and each checks the character's coins again when its turn comes; if they changed, that trade is refused and nothing is charged. A party vote still happens before the trade waits its turn, so a vote never holds up other shops.
- **The right GM answers.** With two GM-level users connected, Merchants now uses the same GM client as Party Fund, Downtime and the Profession Ledger (Foundry's active GM: a full GM before an Assistant GM), so purse writes from shops and from Party Fund go through one queue.

No settings or saved data change.

## 0.4.2 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.4.1 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.4.0 — 2026-11-09

- **For partner modules:** `shops.forActor(actor)` (GM only) gives the shop an Actor runs, with a display summary, and `shops.edit(id)` opens the Merchants window on that shop's editor. The Character Hub's NPC Shop tab uses both.

## 0.3.0 — 2026-11-09

- **Smart guess for Merchant actors (tokens).** In the shop editor's Details, **Suggested** offers up to three Actors that likely run this shop: the NPC the shop's record names first, then Actors whose name (or token name) matches the merchant, then the shop's name. Player characters, level backups and Actors already running another shop are never offered. **Link <name>** adds one to the draft (Save Changes keeps it), and **Choose Actor…** lists the same Actors first with the best one already chosen. Nothing is linked without your click.

## 0.2.6 — 2026-11-09

- **Shop window coins, two rows, nothing folded.** **Paying as** the chosen character now shows every coin (platinum, gold, silver, copper; electrum while it is on), zeros included. The **Party purse** sits on the row below with every coin too, while Party Fund is active. The closed Coins fold is gone, and with it the merchant's coins in the shop window; the Buy preview still shows what you pay and any change.

## 0.2.5 — 2026-11-09

**Use electrum follows the Party Fund first.** The Party Fund took over the party stash and the electrum switch from Utilities (Party Fund 0.3.0, Utilities 0.51.0), so Merchants now follows the Party Fund's switch (its trade api's `electrumEnabled`) while that module is active, then an older Utilities' (up to 0.50.x, or its deprecated forwarding shim), then its own setting. GM Setup's hint says which. Nothing is saved or changed; shops and the party purse work as before. Tests are mocked; check in Forge: GM Setup → Use electrum reads "Follows Ashen Gate | Party Fund".

## 0.2.4 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.2.3 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.2.2 — 2026-11-06

**Shops → Maintenance** no longer shows a "Nothing to copy" note. The Utilities data section (with **Copy from Utilities…**) is shown only while Utilities still holds shop data; otherwise it is hidden. Help and the README say so. No settings or saved data change.

## 0.2.1 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.2.0 — 2026-11-06

The Bank service is retired. Players change coins with **Change coins** in the Party Fund module.

- Removed: the *New Bank* button, the service editor (type select, fee, Log), the player Bank window, services in the Shops list, merchant lists, merchant tokens and the Maintenance link plan, `api.shops.services` (list, get, create, save, duplicate, delete, types, log, quote, use), the `service-use` socket request, and the Bank chat card and exchange maths. Help and the README no longer mention the Bank.
- Saved data is never deleted. A service page an older world still holds stays in the GM Data journal, untouched; Merchants no longer reads it, and the Player View drops its page on the next sync, so players no longer see it.
- A merchant list that still names a service id shows that entry as *Missing*; take it off in the list editor.
- Import JSON and General Manager skip a `Service` record with "Services are retired" and import the rest of the file. Copy from Utilities no longer copies service pages.
- The Shops list sub-tab is named **Shops**.

## 0.1.5 — 2026-11-06

UI pass. No settings, saved data or API change.
- **Fixed: the drop zones in the shop editor lost their look when Shops moved out of Utilities.** "Choose Actor…" and "Add item…" now sit in a dashed drop box again, instead of running into the sentence after them (the same rule also covers the merchant-actors box).
- **Fixed: the "Party purse: approve purchase?" window had lost its padding and button row.** It is laid out as intended again.
- **Narrow shop editor:** below about 600 px of content each item is a small card (name and remove button, then price, stock and Hidden with their labels, then flavour and cost) instead of a table that scrolls sideways and clips Cost and Hidden.
- **Labels:** **Choose image…** ends with an ellipsis (it opens the file picker) and never wraps; **Remove all** (Merchant actors) reads **Unlink all**, as its tooltip does.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.1.4 — 2026-11-06

Docs: Help and the README now say that **Copy from Utilities…** (Shops → Maintenance → Utilities data) shows only while Utilities still holds shop data. In a world without any, that section shows a one-line "Nothing to copy" note instead of leaving the control unexplained. No settings or saved data change.

## 0.1.3 — 2026-11-05

- **Use electrum follows the Party Fund.** With Utilities not running the switch, Merchants now follows the Party Fund's *Use electrum* (read through the Party Fund's `purse.trade.electrumEnabled`, feature-detected) instead of keeping a second switch of its own; GM Setup says so and disables the box. Without the Party Fund it keeps its own setting. No saved value changes and nothing is migrated.
- **Waiting means waiting.** While Utilities 0.48.x still runs Shops, Merchants no longer registers a Dock entry or offers `api.open`, so nothing can launch a window that cannot serve requests (matches the README).
- **Cleanup.** Removed leftovers of the extraction that nothing used: `appendFundLog`, `approvalLabel`, `entryCoin`, `PURSE_KINDS`, `SHOP_HISTORY_KINDS`, `FUND_LOG_CAP`, `EP_IN_SP`/`EP_IN_CP`, `shopLine` and `exchangeLine`, the unused `uninstallMerchantTokens` and `__socket` exports, the unused dormant flag, and one CSS rule for the old purse card. Tests that only pinned `shopLine` were trimmed. No behaviour change.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.

## 0.1.2 — 2026-11-05

**Fixed: the Bank's "deprecated" notice sent you to "Merchants → Party Fund", a tab that does not exist** (the Party Fund is its own module). It now says the Party Fund module. README: the GM's Shops tab has three sub-tabs (Shops & services, Merchant lists, Maintenance), not two. Text only; no settings, data or API changes. Tests are mocked Foundry; they prove the markup, not the live Forge.

## 0.1.1 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.1.0 — 2026-11-05

New module: **Ashen Gate | Merchants**. Shops, services, merchant lists, buying and selling, merchant tokens (the Token HUD button and the players' double-click), Link merchant actors…, the Bank, the GM shop log and the shop importer, moved out of Utilities with their behaviour unchanged.

- **Moved, not changed.** The Shops tab and the shop windows, the Present / Stop showing flow, buy and sell (all or nothing on the GM client), merchant lists with their Open switches, the deprecated Bank, chat cards, the importer and exporter, and merchant tokens (one Actor runs one shop; several Actors per shop). The token double-click and the Token HUD button are the same code.
- **Own namespace.** Settings, the GM Data and Player View journals (now named *Merchants Shops (GM Data)* and *Merchants Shops (Player View)*), the module socket (`module.ashen-gate-merchants`, addressed with `recipients` and sender-checked as in Utilities 0.44.2) and the public api (`api.shops`, contract `ag-merchants-shops/1`) belong to Merchants. The record schema ids stored inside shops (`ag-utilities-shop/1`) keep their names.
- **Nothing is lost.** Utilities' shops, services, lists, shop logs and shop settings are read and copied once under Merchants' id when Utilities has been updated to 0.49.0; Utilities' data is never changed. **Shops → Maintenance → Utilities data** runs the same copy again (adds only what is missing, never overwrites). While Utilities 0.48.x still runs Shops, Merchants waits and says so.
- **Party Fund optional.** A shop pays from, or into, the party purse through the Party Fund's `purse.trade` api when that module is active; without it no purse is offered and everything else works. The vote follows the Party Fund's coin vote until you save one here.
- **Dock.** Registers a Merchants entry (Run group, Player Access applies) through `ag-dock/1`; nothing happens without the Dock. There is no Actors-sidebar button.
- **Partners.** Codex and General Manager read `ashen-gate-merchants` first and Utilities' older api second.
- Tests are mocked Foundry; they prove the logic and the markup, not the live Forge.
