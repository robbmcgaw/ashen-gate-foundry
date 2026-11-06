## 0.29.0 — 2026-11-06

**Skill Trees no longer carries the 0.15/0.16 Strain and Cinder leftovers.** Ashen Gate | Cinders has its own data now, so the one-time hand-over is gone.

- Removed: `api.accounts.legacyData()`, which handed the old Strain config, Cinder limits, Cinder records and bearer links to Cinders for its one-time take-over, and the hidden `strainConfig`, `maxCindersPerActor` and `initialCinderPoints` settings Skill Trees registered for it.
- Kept: the Cinder trees themselves, the 16-point Cinder wallet, `api.accounts` (`ag-tree-accounts/1`: `treeBySource`, `account`, `setAccount`, `grants`) and the progress and check hooks. The "Cinders is not installed" states are unchanged.
- Nothing saved is deleted or rewritten; the old setting values and the old Cinder records in the GM journal are simply no longer read.
- Tests are mocked Foundry. Check in Forge: open Skill Trees → Cinders and open a Cinder tree for a character who bears that Cinder; unlock and refund a power as before. With Cinders enabled and a Cinder bound, nothing else changes.

