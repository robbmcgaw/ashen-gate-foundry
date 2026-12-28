## 0.8.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **Wording.** The Help window is titled "Downtime Help" (capital H), the same form in every module.

- **Submit to GM says why it is disabled.** With an empty plan the footer reads "Add an activity first.", and with a locked plan "The GM has locked your plan.", beside the button and in its tooltip.

- **A locked plan always says so.** With drafts in the plan the footer showed only "Unsaved changes" and the lock reason was in the button's tooltip alone. The footer now reads "Unsaved changes. The GM has locked your plan."

## 0.8.0 — 2026-12-06

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.

## 0.7.1 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.7.0 — 2026-11-12

- **Recipes come through the Profession Ledger's own public call.** Crafting's list of known recipes and Give recipe…'s list now use the Ledger's `recipeInfo` (Ledger 0.51.0 or later), asked as the player would see them: a draft or GM-only recipe never reaches a player. Downtime no longer reads General Manager's item data itself. With an older Ledger, Crafting takes free text and says to update the Ledger, and Give recipe… says the same.
- **Scribing: no spell twice.** A spell already in your plan, or already asked for in this downtime, is not listed again. After a failed check you can ask for it again.
- **Scribe with a check instead.** When the spell scroll a request uses is no longer in the character's inventory, Approve… and Adjust… offer **Scribe with a check instead**: the scroll is dropped and an Arcana check at the usual DC takes its place, for the same days and gold.
- **Tighter lock.** After **Mark as done picking…**, only the plan the player's computer was holding can still arrive in the two-minute window; a new request is refused at once.
- **Plain status words.** A character shows **Done** only when every result is released and every day is used, or they are marked as done picking. With results in and days still free it shows **Ready · 5 days free**.
- **The result step on the row.** **Craft now…**, **Give recipe…**, **Award XP…** and **Add spell to sheet…** are on the request's row in Requests and in the camp's Requests drawer, as soon as each can be done, so you can do them during the week. The row says what is already done. In the camp drawer a row's buttons wrap when they do not fit.
- **Can I afford it?** The plan form and the camp card say what the payer holds next to the gold: "150 gp · The character pays · You have 200 gp", or "You have 40 gp: the GM may let the cost wait". When the party stash pays, it reads the Party Fund's purse (if the Party Fund lets you see it). It never stops you from asking.
- **Results seen follow the player, not the computer.** Which results you have seen is saved with your user, so a new computer does not show old results again. What 0.6.0 remembered on each computer is carried over the first time you log in there.
- **The party stash pays in one step** when Ashen Gate | Party Fund offers it (its new one-step payment): the whole amount and the change in one go, one entry in the fund log. An older Party Fund pays as before.
Check it in Forge: see the report for the clicks. Tests prove the logic with a mocked Ledger, Party Fund and dnd5e, not the live dialogs.

## 0.6.0 — 2026-11-10

- **Costs are paid.** When you release results, each activity's gold is taken once from whoever pays: the character's coins (change is made from their coins) or the party fund (needs Ashen Gate | Party Fund). "The GM decides who pays" takes nothing. The release confirmation lists the costs, the request and the Log record what was paid, and the player's result says it.
- **A payer who cannot afford it is not blocked.** You are warned, the result is released anyway, and the cost waits under *Released, not settled* with the reason (for example "Mira has 10 gp of 150 gp"). **Settle outstanding…** (was *Give outstanding items…*) tries again; **Waive the cost…** lets it go. Nothing is ever taken twice.
- **Write result…** has **Charge the cost** (ticked). Untick it to let that request's cost go. A failed Scribing check still spends the gold unless you untick it; Scribing from your own scroll costs the same days and gold.
- **Approve…** shows what the payer holds next to the gold cost.
- Results released before this update are never charged.
- **Results waiting at login.** A player who was away when results were released gets one **Downtime results** window the next time they log in, listing them all (with Announce to the table). Once closed, or once seen in its pop-up, a result does not come back on that computer.
- **Add activity…** on the GM's Downtime tab: add an activity for any character, including activities only you can see and after the character is marked as done picking. It is approved at once.
- **You are told when a request arrives**: a quiet notice (several sent together become one), and the Requests tab reads *Requests (2)* while two wait for approval.
- **Research with no check to roll** (the Profession Ledger names none for that profession, or is older): approve it without a DC, then choose **Mark as success** or **Mark as not a success** in Write result…. Give recipe… opens on a success. Older requests stuck like this can be decided too.
- Fixed: **Roll…** for Research never found the Profession Ledger's check, so it always said there was nothing to roll.
- A Short downtime no longer offers Research (it takes as long as a Long one); the form, the camp and the Period tab say why.
- **The party around the fire.** The camp shows every character of the downtime round the campfire with their token, name and one word: Crafting, Researching, Scribing, Working, Busy, Resting or Done picking. Nobody sees what the others plan, roll or get. Press your own character to open your plan.
- **Bring everyone to camp** now tells players why they are there ("The GM has gathered everyone at camp. Nothing to plan yet.") and shows the party; you read "Everyone is at camp."
- **The camp at laptop size.** The day band starts as one line per character on a laptop screen or with more than one character (**Show days** opens it). While a card, the plan or Requests drawer or the Arrange panel is open, the places move aside so none is hidden; a place's card opens on the far side. **Hide panel** folds the Arrange panel into the top bar so every place can be dragged.
- **One GM writes.** With a second GM connected, only Foundry's active GM can change Downtime; the other is told so and nothing changes.

## 0.5.2 — 2026-11-10

- **Esc in your quiet camp closes it for everyone**, the same as Leave camp. Before, it hid the camp only on your screen and left players in it.
- **Scribing from a scroll checks the scroll is still there** before the spell goes on the sheet. If the spell went on but the scroll could not be used up, the button becomes Use up the scroll…
- **The camp card gives the right time** for Research (as long as a Long downtime) and for Extended crafting (set by the GM when approving).
- **The camp's Requests drawer** puts a row's buttons below its text when both do not fit, so titles are no longer squeezed.
- **An approved request with no gold says No gold cost.**
- For partner modules: `api.gm.presentPeriod({openCamp})` passes its option through, as documented.

## 0.5.1 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.5.0 — 2026-11-09

**Crafting, Research and Scribing are standard activities.** Their name, description and who pays stay yours to edit; what they do is built in. Working and your own activities are unchanged.

- **Crafting** (with Ashen Gate | Profession Ledger): the player picks one of the character's known recipes. Only recipes whose effort fits the days left are listed, and the effort comes from the recipe (shown, not chosen). An Extended recipe needs an Extended downtime and takes all of it; you confirm the time when approving. In **Write result…**, **Craft now…** runs the Ledger's own craft for that character and recipe (materials, item, XP) and tells you what happened.
- **Research** (with the Profession Ledger): the player picks a profession. The request shows its XP and tier at the time of asking. It takes as many days as a Long downtime. When approving you set the DC (required). The player or you press **Roll…**: the Ledger's check for that profession is rolled with the DC as the target, so the chat card shows the roll and whether it succeeded. One roll per request; **Allow a re-roll…** gives one more. In **Write result…**, **Give recipe…** (after a success; any recipe of that profession) and **Award XP…** (either way; 1 for an Apprentice plus 1 per tier beyond, editable).
- **Scribing** (with dnd5e's 2024 spells compendium): the player picks a spell from a list grouped by level: spells on their class lists, at a level they can cast, not on the character yet, that fit the days left. Cantrips are not offered. Time and gold per level stay in GM Setup. The check is Arcana, DC 10 at level 1 and 2 more per level above, which you can change when approving. A player carrying a spell scroll of that spell can tick **Use my scroll**: no check. After a success (or with the scroll), **Add spell to sheet…** copies the spell onto the character and uses up the scroll, behind one confirmation.
- The Research check and **Give recipe** use the Profession Ledger's own public calls (Ledger 0.50.0 or later): the check is the same tool or skill the Ledger offers for that profession, and a given recipe goes straight into the character's known recipes. With an older Ledger, Research has no check to roll (you decide the result) and Give recipe asks you to update the Ledger.
- Without the Profession Ledger (or without the spells compendium) these activities take free text exactly as before, and the form says why. Requests saved by older versions read as before.
- **Mark as done picking…** (GM, Downtime and Period tabs): what the player has planned but not sent is sent to you (when they are online) and the character's plan is locked for the rest of the downtime: the player can no longer add, change, cancel or send activities and sees a one-line notice. You can still do everything. The character shows **Done picking**; **Unlock…** reopens it. The lock ends with the downtime.
- **Clear log…** (GM, Log tab) empties the Log. Downtimes, requests, plans, locks and results are not touched.
- **Bring everyone to camp** (GM, camp header): with no downtime presented, the quiet camp opens on every player's screen. Players cannot plan anything there. Leaving it, or **Close camp for everyone…**, closes it for everyone. No downtime is created or presented.
- Every GM action is refused for a player in the data layer, not only hidden.

Check it in Forge: with the Profession Ledger active, present a Long downtime; as a player pick Crafting (a known recipe), Research (a profession) and Scribing (a spell); as GM approve Research with a DC, press **Roll…**, then in **Write result…** try **Craft now…**, **Give recipe…**, **Award XP…** and **Add spell to sheet…**. Then try **Mark as done picking…**, **Clear log…**, and, with no downtime presented, **Bring everyone to camp** in the camp. Tests prove the logic with a mocked Ledger and dnd5e, not the live dialogs or compendium.

## 0.4.10 — 2026-11-09

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.4.9 — 2026-11-06

**Camp: "Your plan" opens again.** Setting up the camp picture replaced the player's plan with the picture settings, so Your plan failed with "Cannot read properties of undefined (reading 'length')". The picture settings now have their own place and the plan is left alone.

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual.

## 0.4.8 — 2026-11-06

Fix: choosing an MP4 (or any video) as the campsite background in GM Setup > Camp made the whole window show "Downtime could not be drawn: Cannot read properties of undefined (reading 'has')". The window never set up the place where it remembers a video's file size, so the video note failed. It is set up now, and a video already saved in your settings opens without any reset. M4V and OGV videos are accepted too, alongside WebM and MP4. If the video note ever fails, the window still draws without it. No settings or saved data change.

## 0.4.7 — 2026-11-06

UI pass: the empty states on the Downtime, Activities, Log and Requests views now show a kit icon above the title, like every other Ashen Gate empty state. Wording and behaviour are unchanged. No settings or saved data change.

## 0.4.6 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.4.5 — 2026-11-06

UI pass: checkbox rows in forms (GM Setup and Period) sit at the left under their label, instead of centred in the row with their hint. No settings or saved data change.

## 0.4.4 — 2026-11-06

Fix: GM Setup > Periods > Outcomes named the old purse module. The hint under **Pay gold into the party fund** now names the module whose purse is really used: Ashen Gate | Party Fund, or Ashen Gate | Utilities only when it is the one that is active. No settings or saved data change.

## 0.4.3 — 2026-11-05

Internal: removed the unused `PERIOD_STATUSES` export and the unused `REQUEST_STATUSES` list (the states are named in a comment; checked across all modules' source and tests). No behaviour, settings or saved data change.

# Changelog

## 0.4.2

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.4.1

Fix: **Pay gold into the party fund** follows the purse to its new module. The party purse moved from Ashen Gate | Utilities to **Ashen Gate | Party Fund**.

- Downtime pays through Ashen Gate | Party Fund's `purse.adjust` when that module is active, and Utilities' older `purse.adjust` (up to 0.48.1) second. With neither active the option is hidden and the fund path says why. No settings or saved data change.
- The messages name the Party Fund.

## 0.4.0

- **Drag-to-place editor for the camp.** With a campsite picture chosen, the GM's camp panel has **Arrange places…**. The places become draggable on the picture: drag one to move it, or focus it and press the arrow keys (1 point per press, **Shift** 5 points). A panel lists every activity on offer with **Left to right (%)** and **Top to bottom (%)** fields as the numeric fallback (0 is the left or top edge, 100 the right or bottom edge), and **Put on picture** / **Remove from picture** for each activity. Everything is a draft until **Save places** (bottom right); **Cancel** is bottom left and the footer shows **Unsaved changes**. Cancel, Esc, **Leave camp** and the Picture/List switch ask **Discard unsaved changes?** (Discard changes / Keep editing) when something changed; Esc closes the card, then the Requests drawer, then the editor, then the camp.
- **Same data, nothing new.** Positions are saved into the existing `camp.places` (`{x, y, label?, icon?}` per activity id, percent of the picture) through the existing GM-only `saveConfig` and its validator. Labels and icons are kept; places stored for activities that are not on offer now are kept untouched. A coordinate is always a number from 0 to 100 with one decimal, so a drag or nudge can never leave the picture; a typed number outside 0 to 100 (or not a number) is refused with a sentence and the field keeps its value. While no place has been saved the camp shows its default layout, and the editor starts from those positions so saving keeps what you saw.
- Saved data: nothing is migrated and nothing is written until Save places. Players never see a draft.
- Tests prove logic with mocked Foundry and stand-in elements (the draft rules, bounds, keyboard steps, numeric fallback, save and refusal, unsaved-changes prompts, the pointer drag handler); they do not prove how dragging feels in the live Forge world. Check in Forge: see the pull request.

## 0.3.1

- **Items and gold on outcomes.** *Write result…* (Requests tab and the camp) now opens a result editor: the text, optional **gold** (whole gp) and **items**. Drag items in from the Items directory or a compendium, or search this world's items by name; each has a quantity and a tick (untick one to leave it out). Nothing reaches a character until you **Release results**; you can edit a written result (*Edit result…*) any time before. The result stores only references: the item's world or compendium uuid, its permanent id when it has one, its name and the quantity (no item data is copied). Items dropped from a character are refused.
- **Release gives them.** Releasing a result adds the ticked items to the owning character's inventory (a container arrives with what is in it), pays the gold to the character's gp, whispers one chat line to the GM and the owners saying what was received, and shows the player the items and gold on the released result (and in the pop-up). A player sees only what actually arrived. Releasing twice, or pressing **Give outstanding items…**, never gives anything twice: each line is marked given as it is delivered, and a copy tagged with the grant on the character stops a repeat even if the mark was lost.
- **Failures are plain and per line.** A missing item, a deleted character or a refused fund payment is reported by name with its reason; the other lines still go through; the failed line stays outstanding (the Requests tab and the camp drawer say so) until **Give outstanding items…** succeeds. The released text is never held back.
- **Party fund (optional).** Only when *Ashen Gate | Utilities* is active and GM Setup > Periods > Outcomes > **Pay gold into the party fund** is on, an outcome's gold can go to the party fund instead of the character, through Utilities' public purse API (`purse.adjust`, GM only, so it runs on the GM's client and is logged in Utilities' history). Utilities is feature-detected and never imported; without it the option is hidden and Downtime works fully. The starter-activity pay fields and the Scribing costs are unchanged.
- **Video background.** `camp.image` may now be an image or a video (WebM or MP4); the picker offers both. A video plays muted, looped, inline, without controls, cover-fit with the same campfire focal point as a picture. Optional **poster picture** (`camp.poster`) shows while it loads, if it cannot play, and instead of playing for players who prefer reduced motion (with no poster, the video stays paused on its first frame). There is only ever one video element; it is created when the camp is on screen, loads metadata only, does not start while the page is hidden, and is paused and released when the camp is hidden. GM Setup > Camp checks the extension (image: webp, png, jpg, gif, avif, svg; video: webm, mp4), length and markup characters, and shows a plain size note: it warns above about 50 MB (a short compressed loop of a few MB to tens of MB is recommended) and always shows a note when the size cannot be read. A large file is never blocked.
- API: `api.gm.deliver(ids?)` (GM only); `api.resolve` and `service.resolve` accept `items` and `gold`. The shared `ag-item-drop.mjs` is now shipped (identical copy).
- Saved data: nothing is migrated. A result without items or gold reads as having none; `camp.poster` and `outcomes.payFund` read their defaults (empty, off). Re-running anything is safe.
- Tests prove logic with mocked Foundry (idempotent release, per-item failure, gold with and without Utilities, GM-only refusals, video and poster validation, the reduced-motion branch, one video element). Check in Forge: see the pull request.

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
