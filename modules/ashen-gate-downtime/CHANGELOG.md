# Changelog

## 0.3.0

- **Present opens the camp for everyone.** **Present to players…** (Period tab) now also opens the camp on every screen when a campsite picture is set. A tick in the dialog turns that off for this press; its starting value is **GM Setup > Camp > Open the camp on every screen when I present** (on by default). Press **Present to players…** again at any time to bring the camp back up for players who left it. **End downtime…** closes the camp everywhere. **Close camp for everyone…** (GM only, labelled danger confirmation, on the Period tab and in the camp's top panel) closes it on every screen while the downtime goes on.
- **Players stay in charge of their own screen.** Esc and **Leave camp** hide the camp on that screen only, and it stays hidden until the GM opens it again. A reload or a player who joins late sees an open camp. A player without Downtime access is never shown it.
- **How it is kept in step.** The period carries `campOpen` (0.2.0) and a new `campSeq` that goes up every time the GM opens or re-opens the camp. Opening and closing are also pushed over the module socket (kind `camp`, to every player with access) so screens react at once. The GM actions (`presentPeriod`, `setCampOpen`, `closePeriod`) refuse a non-GM in the service, not only by hiding buttons. `api.gm.presentPeriod({openCamp})` takes an optional override.
- **Requests inside the camp.** The GM's top panel gets **Requests (n)** (a drawer with the same Approve…, Decline…, Write result…, Adjust… and **Release results** as the Requests tab, in the same order and with the same forms; the buttons run one shared set of GM actions used by both windows) and **Release results (n)**. Hotspots show "n waiting" (or "n to resolve"). Players see "Result ready" on the place and "Done" on their day once a result is released, and keep **Announce to the table** in their plan drawer and in the result pop-up.
- Saved data: nothing is migrated. A period without `campSeq` reads 0, and a world without the new setting `camp.autoOpen` reads on. Re-running anything is safe.
- Tests prove logic with mocked Foundry (presenting, re-pressing, closing, GM-only refusals, the per-screen sync in either arrival order, the GM drawer). Check in Forge: see the pull request for the click path.

## 0.2.0

- **Camp view.** A full-screen campsite you open from the Dock (Camp), from **Open camp** on the Downtime tab, or with `api.openCamp()`. The GM's campsite picture (GM Setup > Camp) fills the screen, kept centred on the campfire in the area Foundry's own interface leaves free. A panel along the top shows the period, each character's days as chips with a text status, "n of m days planned", Your plan and Submit to GM. Every activity on offer is one place on the picture: a button with its name and status that opens a card with the same planning form, rules and cost lines as the Downtime tab (including the Scribing line). A Picture/List switch shows the same places, in the same order, as a list (the list is the default on a narrow window, and when there is no picture, with a plain message). A place outside the visible area is pinned to the edge and says "further left", "further up" and so on. Esc closes the card, then the plan drawer, then hides the camp on your own screen; so does Leave camp. Nothing is closed for anyone else.
- **Places (new setting data).** `config.camp.places`: per activity id, `{x, y}` as percent of the picture (0 to 100), an optional `label` and an optional `icon` (anvil, book, scroll, hammer, star). GM-write and validated by the same check as the rest of GM Setup. Until the GM has placed any, the places are spread evenly across the lower part of the picture. Once some are placed, an unplaced activity is listed as "Not placed" and stays reachable. Dragging places on the picture comes in a later release.
- **Camp flag.** `campOpen` on the period (false by default, turned off when the downtime ends), GM-write through `api.gm.setCampOpen(bool)`. It can only be turned on while the downtime is presented. Nothing opens the camp on other screens yet; that comes with the GM's Present and Close buttons in a later release.
- **Plans belong to a character.** Planned entries now remember their character, so planning for one character no longer blocks days or counts against the limit of another, and Submit sends each to the right character. The window and the Camp view share one plan on your screen. It is still never saved.
- Requests now carry their activity (public field) in the window's model.
- Layering (checked from the Dock's CSS, not live): canvas, then the camp, then Foundry's interface, then windows (z-index from 100) and the Dock (5000), dialogs (5001). The camp is inserted before `#interface` and given a z-index one below the lowest one found on `#interface` and its regions (20 when none is readable).
- Saved data: nothing is migrated. A world without `camp.places` or `campOpen` reads the defaults.
- Check in Forge: see the pull request for the click path.

## 0.1.5

- **Scribing cost line.** If the Spell level is above 9 or not a whole number (10, 3.5), the line under the Scribing form reads "You tamper with secret magics." A blank level still shows "Enter the spell and its level to see the time and gold."; 0 and 1 to 9 are unchanged. Validation is unchanged: such a level is still refused when you click Add to plan.
- Saved data: none touched.
- Check in Forge: Downtime > Add an activity > Scribing, type 10, then 3.5 in Spell level: the line reads "You tamper with secret magics." Type 2: it reads "Takes 2 days and 100 gp."

## 0.1.4

- **Scribing cost line.** The "Takes N days and X gp." line under the Scribing form now updates as you type the spell level, not only after you click out of the field. The cost itself is unchanged (50 gp and 1 day per spell level; a cantrip stays "propose the time, GM sets time and gold").
- Saved data: none touched.
- Check in Forge: as a player, Downtime > Add an activity > Scribing, click the Spell level field and type 2: the line reads "Takes 2 days and 100 gp." immediately and the cursor stays in the field. Type 0: it switches to the cantrip text and asks for a time.

## 0.1.3

- **Scribing defaults.** Robb's decision: copying a spell into a spellbook costs 50 gp and 1 downtime day per spell level (a level 3 spell takes 3 days and 150 gp). These are the defaults in GM Setup > Scribing, still editable. Cantrips stay open: the player proposes the time and the GM sets time and gold when approving.
- Saved data: nothing is migrated. A world that already saved its own Scribing values keeps them; the defaults only fill values that were never set.
- Check in Forge: GM Setup > Scribing shows 1 day and 50 gp per spell level. A level 2 Scribing request shows 2 days and 100 gp.

## 0.1.2

- **Fix: Downtime could not open.** Opening it (Actors-sidebar button, `api.open()`, dock entry) failed with "Cannot set property form of #<ApplicationV2> which has only a getter". The window now keeps its plan form under a private name. Nothing is saved differently; no migration.
- **GM dock.** Downtime now registers its dock entry for the GM as well as players (Prep and rules), so the GM can open it from the dock. It registers only if the Dock is installed and running `ag-dock/1`; the Actors-sidebar button works without it.
- Tests: the mock ApplicationV2 now rejects assignment to the read-only members (`form`, `element`, `window`, `options`, `id`, `position`, `state`, `title`, `rendered`, `minimized`), like Foundry V14 does.
- Check in Forge: as a player and as the GM, click the Downtime button in the Actors sidebar and the dock entry; the window opens. In the GM dock, Downtime is under Prep and rules.

## 0.1.1

- **Period lengths.** Short is 1 slot and Long is 2 slots on a fresh install (GM Setup > Periods, still editable). An Extended downtime has no setting: in Period, choosing Extended asks for a whole number of days (1 or more), shows a message until it is valid, and keeps Set up downtime disabled until then. The old "suggested Extended length" field is gone.
- Saved data: nothing is migrated. A GM Setup value you already saved (for example Long 7) stays as it is, and downtimes already set up keep their length.
- **Cantrips.** Scribing no longer refuses a cantrip. The rule gives it no time or gold, so none is invented: the player proposes the time and the GM sets time and gold when approving.
- **Approval flag.** An activity's own *not needed* now skips approval even while Require GM approval is on; the setting is the default for activities that do not say.
- **Queue and Log.** Requests shows only what needs the GM (waiting for approval, and approved but waiting for a result). A written result leaves the queue and lives in the Log. When a downtime ends, waiting requests are cancelled and logged as cancelled; approved ones stay in the queue until resolved.
- **Crafting.** Free text plus an effort (Short, Long or Extended), stored on the request as `effort`. Short and Long use the period counts; Extended is proposed by the player and set by the GM at approval. A crafting record must have `slots: null`.
- Check in Forge: Period tab, pick Short (1 day), Long (2 days), Extended (asks for a number). Add a Crafting activity: type what and pick an effort. Add a level 0 Scribing: propose a time.

## 0.1.0

First release of Ashen Gate | Downtime.

- **Periods and slots.** The GM sets up a Short, Long or Extended period and presents it to the players. Each character gets one slot per interval (a day by default). Extended can be any whole number. The counts for Short and Long, and the name of one slot, are editable in GM Setup.
- **Activities.** Four general activities come with the module: Crafting, Research, Scribing and Working. They carry no invented costs or times: where a rule or the GM has not given a value it is empty and the GM decides when approving. Scribing takes its time and gold from the spell level, using two GM Setup values.
- **Plan and submit.** A player adds activities to free slots (an activity can fill several), then submits them to the GM. They see only their own characters, requests and results.
- **Approval and results.** Every request waits for the GM by default (one setting, with a per-activity override). The GM approves, adjusts or declines, writes a result, then releases results: each affected player gets a small pop-up with their own result and an optional Announce to the table button. Nothing is announced automatically; unreleased results are visible only to the GM.
- **Cost.** Each activity names who pays (the character, the party stash, or the GM decides). No amounts are set by default, and nothing is taken from anyone automatically.
- **Time.** Unspent time is lost unless the downtime keeps it for next time. An optional limit on activities each is off by default.
- **Log.** A log of requests, approvals and results; players see their own lines.
- **Import.** Activity files in the module's own format (`ag-downtime-source/0.1`): Activities tab → Import file…. The checker refuses a bad record and says why; it never repairs. Importing never touches downtimes or requests.
- **API (`ag-downtime/1`).** `getPeriod`, `getBudget`, `registerActivity`, `request`, `charge`, `onResolved` and a GM-only `resolve`, plus GM methods under `api.gm`. Every GM method refuses a non-GM.
- **Access.** Player Access (`ag-player-access/1`) and Test players (`ag-test-players/1`) work as in the other modules. Launcher: Actors sidebar → Downtime.
- GM Setup also stores the campsite picture, campfire position and panel look for the Camp view.
- Not in this release: the Camp view, adapters for other modules, automatic gold payment.
