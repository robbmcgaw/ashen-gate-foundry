# Ashen Gate — Foundry VTT modules

Fourteen Foundry VTT (V14, dnd5e) modules for the Ashen Gate D&D 2024 supplement. Each module installs on its own and keeps its own id, settings and public API (`game.modules.get(id)?.api`). **General Manager** is the optional GM hub: it owns source-definition import and shared appearance. Every other module opens and works without it and feature-detects its partners. Each module's own state (Actor progression, Renown, Headquarters, Codex, Quests, Cinders) belongs to that module.

| Module | What it does | Where it opens |
|---|---|---|
| Character Hub (alpha) | Alternative dnd5e character sheet on the real Actor, with the native sheet one click away | Character sheet menu → Ashen Gate Character Hub |
| Renown (formerly Factions & Renown) | Factions, group and personal Renown, discovery, rewards, service requests | Actors sidebar → Renown |
| Headquarters | Shared Guildhall layout, facilities, hirelings, personal quarters | Actors sidebar → Headquarters |
| Codex (id `ashen-gate-locations`) | The party Codex: Places (campaign places with threat, gathering nodes, party notes, map pins, per-player visibility) and Things | Actors sidebar → Codex; GM: Scenes sidebar → Codex |
| General Manager | GM-only importer, library, appearance and Player Access overview | GM: Items sidebar → General Manager |
| Profession Ledger | Crafting, recipes, gathering, Actor-owned profession XP | Actors sidebar → Professions |
| Quest Manager | Quests, orders and contracts with Party and Individual logs | Actors sidebar → Quests |
| Skill Trees | Perk-based progression trees | Actors sidebar → Skill Trees |
| Utilities | Group checks, roll requests, conditions, RollTable sharing (the party stash and Award Gold moved to the Party Fund in 0.51.0) | Actors sidebar → Utilities |
| Merchants | Shops, merchant tokens, linked merchant Actors, the shop windows (buy and sell) and the GM log; moved out of Utilities 0.49.0 with its data kept | Dock menu → Merchants; GM: Configure Settings → Ashen Gate \| Merchants |
| Party Fund | The shared purse and stash in one window: Purse (Deposit, Take, Adjust, Undo, Change coins, Award Gold), Items (the stash) and History, with consent votes; the purse moved out of Utilities 0.49.0 and the stash in 0.51.0, both with their data kept | Dock menu → Party Fund (the one party button); also panels in the Character Hub |
| Combat Rolls | The Combat Rolls panel: casting or using an item, the attack and its damage, healing and save-spell damage in one window in place of dnd5e's roll windows, with a History of your recent actions | Opens by itself when you roll; History from the Dock, options in Configure Settings → Ashen Gate \| Combat Rolls |
| Cinders | Cinder instances with their own powers and points, sockets, Push and Backfire, and the shared Strain resource (with a Strain chip on tokens) | Actors sidebar → Cinders; also a tab in the Character Hub |
| Battle Sim | GM-only fight simulator: plays a fight out on a test copy or sim scene with real dnd5e rolls, a running report and a results report | GM: Scenes sidebar → Battle Sim |
| Downtime | Downtime periods with one slot per day for each character: the GM sets a period and presents it, players fill their slots with activities, the GM approves and resolves, and released results reach each player in a pop-up | Actors sidebar → Downtime |
| Dock | The player dock and the GM dock, and the player-screen chrome that goes with them (sidebar tabs, players list, scene controls, collapse). Other modules add their own buttons | Corner of the screen; GM: Configure Settings → Module Settings → Ashen Gate \| Dock |

Actors-sidebar launchers are player-facing and gated by each module's Player Access setting. Each module's README has its tabs, public API and install steps.

## Install / update

In Foundry (or The Forge): **Add-on Modules → Install Module → Manifest URL**, paste a URL below, Install.
After that, updates show up through Foundry's normal **Check for Updates** / Forge's update button.

| Module | ID | Manifest URL |
|---|---|---|
| Character Hub | `ashen-gate-character-hub` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-character-hub/module.json` |
| Renown | `ashen-gate-factions` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-factions/module.json` |
| Headquarters | `ashen-gate-headquarters` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-headquarters/module.json` |
| Codex (Locations) | `ashen-gate-locations` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-locations/module.json` |
| General Manager | `ashen-gate-manager` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-manager/module.json` |
| Profession Ledger | `ashen-gate-profession-ledger` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-profession-ledger/module.json` |
| Quest Manager | `ashen-gate-quest-manager` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-quest-manager/module.json` |
| Skill Trees | `ashen-gate-skill-trees` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-skill-trees/module.json` |
| Utilities | `ashen-gate-utilities` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-utilities/module.json` |
| Merchants | `ashen-gate-merchants` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-merchants/module.json` |
| Party Fund | `ashen-gate-party-fund` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-party-fund/module.json` |
| Combat Rolls | `ashen-gate-combat-rolls` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-combat-rolls/module.json` |
| Cinders | `ashen-gate-cinders` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-cinders/module.json` |
| Battle Sim | `ashen-gate-battle-sim` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-battle-sim/module.json` |
| Downtime | `ashen-gate-downtime` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-downtime/module.json` |
| Dock | `ashen-gate-dock` | `https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry/main/modules/ashen-gate-dock/module.json` |

Every version from 2026-11-09 on is also kept on the [`releases` branch](https://github.com/robbmcgaw/ashen-gate-foundry/tree/releases) for manual install or rollback. Each module's `CHANGELOG.md` is the change history.

## How releases work

1. Change a module and bump `version` (and the matching `download` URL) in its `module.json`, add a `CHANGELOG.md` entry.
2. Merge to `main`.
3. On `main`, run `scripts/release.sh`. It runs all checks, then for every module whose version isn't released yet builds `<id>.zip` into `releases/<id>-v<version>/` on the `releases` branch and tags the commit `<id>-v<version>`.
4. Push `main`, `releases` and the new tags to GitHub (`origin`). Forge offers the update.

## Checks

```bash
node scripts/check.mjs                  # all modules
node scripts/check.mjs ashen-gate-factions   # one module
```

Validates each `module.json` (id, version, manifest/download URLs, listed files), syntax-checks every script and runs the module's tests.

To check authored content (import JSON, before it goes to Foundry) against the modules' own validators:

```bash
node scripts/validate-content.mjs path/to/files-or-folder
```

Files in a folder named `invalid` must be rejected (examples of common mistakes). Nothing is written.

## Layout

```
modules/<module-id>/     module source, tests, README, CHANGELOG
test-fixtures/           shared test data used by more than one module
scripts/check.mjs        the one check script
scripts/validate-content.mjs  runs content files through the import validators
scripts/release.sh       builds and records new module versions on the releases branch
```

Design documents, setting content and campaign material live in the private `ashen-gate-supplement` repository. Keep this repository free of spoilers: it is public.
