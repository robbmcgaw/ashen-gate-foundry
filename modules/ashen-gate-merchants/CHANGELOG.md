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
