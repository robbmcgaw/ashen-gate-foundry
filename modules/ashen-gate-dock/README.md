# Ashen Gate | Dock

Module ID `ashen-gate-dock` · Foundry V14 · dnd5e 6. Works on its own; no other Ashen Gate module is needed. It adds two small groups of buttons in a screen corner, the **player dock** and the **GM dock**, and holds everything about what players see on their own screen.

## What it does
- **Player dock** (players only): Combat, Conditions, Objectives (shows or hides the tracked quest objectives; the Quest Log window opens from the Ashen Gate menu), User Settings, Foundry Settings, an *Ashen Gate* menu of the windows that player may open, round Music and Macros buttons, and a minimize handle.
- **GM dock** (GMs only): Combat, Conditions and the Ashen Gate windows under headings, your own entries, Foundry Settings, User Settings.
- **Player-screen chrome**: which sidebar tabs players keep, start with the sidebar collapsed, auto-collapse of chat and Settings, hide the players list, hide Region Controls and Journal Notes, scene controls under the dock (two rows: groups on top, the open group's tools below; a docked player gets every group Foundry allows them, and the Scene tools list says which ones Foundry keeps from them), scene navigation pulled left, Actors sidebar launchers hidden while the dock shows. Visual only; nothing is locked, removed or re-permissioned.

## Windows stay clear of the Dock
A Foundry window that opens or is dragged onto a dock (GM or player, collapsed or expanded) is moved to the nearest side of it that fits on screen, so title bars and buttons are never hidden under the Dock. A window that is already clear is not touched.

## Every window button is a toggle
A dock button that opens a window closes it on the second click, and is pressed while the window is open. This works for any module without changes on its side: the Dock notices the windows an entry's `open()` brings up (new application instances, and windows that re-render during the call) and closes them on the next click. A window you close with its own X un-presses the button. A window that was already open when you first click (opened from the Actors sidebar) is closed by that click; the Dock remembers what kind of window it was (kept in this browser only), so later it also shows as pressed when opened from elsewhere. A minimized window is closed by the click, not restored. A module may register its own `toggle: {isOpen, close}` and the Dock uses that instead.

## Hide anything, per profile
The Player Dock and GM Dock tabs have the same sections: **Dock** (show, corner, scene controls under the dock, scene navigation), **Interface** (Region Controls and Journal Note controls as separate switches, players list, start collapsed, auto-collapse, sidebar tabs) and **Scene tools** (every group and tool, shown or hidden; *New tools added later*; *Show everything*, *Token tools only*). The player profile is everyone's view and keeps today's defaults. The GM profile is yours alone, follows you to every device and hides **nothing** by default.

Your own view can never lock you out: your Tokens group and Select tool, the Chat and Settings tabs and Customize cannot be hidden from yourself. Ways back: the *Dock settings…* button in Configure Settings > Module Settings, the *Open Dock settings* keybinding (Configure Controls, unbound by default), Maintenance… > *Reset GM view…* or `api.resetGmView()`, safe mode (set `ashen-gate-dock.safe` to `1` in this browser's local storage: your GM view hides nothing there), or turning the module off in Manage Modules.

## Moving a dock
Each dock has a handle: drag it, or focus it and press the arrow keys (Shift for bigger steps), or press Enter for the position menu (four corners and *Reset position*). A dock released near a corner snaps to it; one dragged off-screen is kept on screen; scene controls docked under it follow it. Positions are per person, per device and per profile, kept in this browser only. *Reset dock position* is in the GM Dock settings.

## Settings
**Configure Settings → Module Settings → Ashen Gate | Dock → Dock settings…** (GM) or `game.modules.get('ashen-gate-dock').api.open()`. Tabs: **Player Dock** and **GM Dock** (Customize is part of that tab). Changes are saved with **Save Changes**; **Cancel** puts every control back; **Maintenance…** (header) shows what was copied from General Manager and can copy again. **Help** is in the header.

## With General Manager
General Manager 0.108.0 and later stand down their own dock and chrome when this module is active, and General Manager's Player dock / GM dock settings tabs point here. With an older General Manager this module stays idle (the old dock keeps running) and the settings window says so. Since General Manager 0.121.0 there is no General Manager dock to come back: with this module off there is no player or GM dock.

First GM load after enabling: the dock settings are **copied** from General Manager (same names, new namespace). General Manager is only read: nothing in it is changed, moved or deleted. Until a GM has logged in, players read General Manager's values directly, so nothing changes for them.

## Public API (`ag-dock/1`)
`game.modules.get('ashen-gate-dock').api`. Compare `api.contract === 'ag-dock/1'`, not the module version.

| Member | Who | What |
|---|---|---|
| `register(entry)` / `unregister(id)` | any client | Add or remove a dock entry (runtime only, nothing is saved). A duplicate id replaces the earlier entry. A bad entry throws a `TypeError` and registers nothing. |
| `list({profile})` | any client | A promise of the entries. Players get the player profile, available entries only. A GM gets either profile (`'player'`, `'gm'`) with unavailable entries and why. |
| `onChange(fn)` | any client | Returns an `off()` function; runs when entries change. |
| `open({tab})` / `customize()` | GM only | Open the settings (`tab` is `'player'` or `'gm'`); `customize()` opens the GM Dock tab. They open General Manager's Modules area instead of the Dock window while it hosts the form. |
| `resetGmView()` | GM only | Puts every GM-profile hiding setting back to its default (hide nothing). Returns the keys it reset. |
| `resetPosition()` | any client | Puts this person's dock back at its corner on this device. |
| `setup` (`ag-dock-setup/1`) | GM only | `tabs()`, `open()`, `mount({container, tab, onDirty, hideTabs})` renders the same form into a host's container and returns a handle (`show`, `attach`, `detach`, `isDirty`, `confirmLeave`, `destroy`); `registerHost({open({tab})})` says where the form lives so the Dock window defers. |
| `migration` | GM only | `preview()` (writes nothing) and `run({replace})`. |
| `status()` | any client | `{state: 'running' \| 'standby' \| 'failed', reason, version, contract}`. |

An entry: `{ id, moduleId, label, icon, tooltip?, group?, placement?, audience?, gating?, order?, gmOrder?, open(), toggle?: {isOpen(), close()} }`. `placement` is `'menu'` (inside the Ashen Gate menu, the default) or `'button'`; `audience` is `'gm'`, `'players'` or `'both'` (default); `gating` is `'player-access'` (default: shown to players only while the module's `api.playerAccess` says so) or `'none'`; `group` is `'run'`, `'prep'`, `'setup'` or any other name (the GM dock heading). A module registers from its own `ready`, and also listens for the `ag-dock.ready` hook from `init`, so either load order works. Missing Dock or a different `contract` means do nothing.

## Tests
`node scripts/check.mjs ashen-gate-dock` (Node 22, mocked Foundry). They prove logic, not the live Foundry UI.
