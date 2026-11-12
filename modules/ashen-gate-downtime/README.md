# Ashen Gate | Downtime

Module ID `ashen-gate-downtime` · Foundry V14 · dnd5e 6 (2024 rules). Works on its own; no other Ashen Gate module is needed. Open it from **Actors sidebar → Downtime** (everyone allowed in; the GM always).

The GM sets aside a stretch of time between adventures. Each character gets one **slot** per day (the unit name is a setting). Players fill their slots with activities, the GM approves and resolves them, and the GM releases results.

## The flow

1. **Period** (GM): choose Short, Long or Extended, the activities on offer and the characters, then **Set up downtime**. Players see nothing yet.
2. **Present to players…** (GM). Each player now sees one slot per day. With a campsite picture set it also opens the camp on every screen (a tick turns that off; GM Setup > Camp sets the starting value). Press it again to bring the camp back for players who left it; **Close camp for everyone…** closes it everywhere, and **End downtime…** does too.
3. **Downtime** (player): pick an activity and its first slot, **Add to plan**; an activity can span several slots. **Submit to GM** sends the plan.
4. **Requests** (GM): only what needs you. When a player's request arrives, the GM client that writes shows a quiet notice ("[TEST] Mira asked to do Crafting."; several within five seconds become one "3 new requests."); the tab reads **Requests (n)** while n wait for approval. Players and a second GM get no notice. **Approve…** or **Decline…** a waiting request; **Adjust…** or **Write result…** on an approved one. **Write result…** takes the text, optional gold (whole gp) and items (drag from the Items directory or a compendium, or search the world's items; a quantity each, untick to leave one out). A written result waits under *Written, not released* (**Edit result…**) until released, then lives in the **Log**.
5. **Release results** (GM): each affected player gets a pop-up with their own result (and the items and gold they received, and what they paid) and an optional **Announce to the table** button. The ticked items are added to the owning character's inventory and the gold to their gp, with one whispered chat line. Repeating a release never gives anything twice; a line that could not be given (item gone, character deleted) is named, stays outstanding under *Released, not settled* and can be retried with **Settle outstanding…**. Nothing is announced automatically. Until released, only the GM can read a result.
   A player who was offline at release gets one **Ashen Gate | Downtime results** window the next time they log in, listing every result of their own characters released while they were away (each with **Announce to the table**; **Close** on the left). Closing it, or seeing a result in its live pop-up, marks it seen in that browser (local storage under the module and world id; no world write), so a reload shows nothing. Player Access off shows nothing; results released before 0.6.0 count as seen.
6. **Costs** are taken at release, once, by who pays: *the character pays* takes the request's gold from the character's dnd5e coins in one update (gold first, then smaller coins, then the smallest larger coin; change back largest first, never electrum); *the party stash pays* takes it from *Ashen Gate | Party Fund*'s purse through its public `purse.totals()` and `purse.adjust({coin, op, amount, reason})` (one fund-log entry per coin moved; feature-detected; without it the cost waits with the reason); *the GM decides who pays* takes nothing. A payer who cannot afford it is not blocked: the release goes ahead, the GM is warned (in the release confirmation and after it), the player's result says it was not taken and why, and it waits until **Settle outstanding…** takes it or **Waive the cost…** lets it go. **Write result…** has **Charge the cost** (on); unticking it lets that request's cost go (a failed Scribing check still costs the gold unless the GM unticks it; Scribing from a scroll costs the same). What was taken is recorded on the request (`result.cost`) and in the Log. Results released before 0.6.0 are never charged.
7. **End downtime…** (GM). Unspent time is lost unless the period keeps it for next time.

Resting is separate: this module does not touch rests.

## Camp view

A full-screen campsite over the canvas and under Foundry's interface. Open it from the Dock (**Camp**), **Open camp** on the Downtime tab, or `api.openCamp()`. Players plan, review and submit from it; the GM sees the same places with what is waiting. **Picture / List** switches how places are shown (same places, same order). **Leave camp** and Esc hide it on your own screen only (a reload or a late joiner sees a camp the GM left open). The GM's top panel has **Requests** (the same approve, decline, adjust and write-result actions as the Requests tab) and **Release results**; hotspots show "n waiting" and players see "Result ready". The picture is the one chosen in GM Setup > Camp; `camp.places` (per activity id: `x`, `y` in percent, optional `label`, optional `icon` of anvil, book, scroll, hammer or star) says where each place sits, and defaults to an even spread until the GM places them. The GM positions them in the camp with **Arrange places…**: drag a place onto the picture (or focus it and use the arrow keys, Shift for bigger steps, or type the percentages in the panel), then **Save places**; unsaved changes are confirmed before they are discarded. **Hide panel** folds the Arrange panel into the top bar (Cancel and Save places come along) so every place can be dragged.

**Around the fire** (0.6.0): every character of the downtime sits round the campfire with their token picture (else the portrait), name and one public word: *Done picking*, else the kind of their latest live request (*Crafting*, *Researching*, *Scribing*, *Working*; *Busy* for anything else, a GM-only activity or another module's time), else *Resting*. That word is all anyone learns about another character: the player model's `party` holds only `{actorId, name, img, status, mine}`, never requests, rolls, costs or results. Your own token opens your plan. In the quiet camp the GM gathered everyone to, the player-owned characters sit there with no word, and the band says why: players read "The GM has gathered everyone at camp. Nothing to plan yet.", the GM "Everyone is at camp." Arranging places hides the party.

**At laptop size** (1366×768 with Foundry's sidebar): the day band starts folded to one line per character when the screen is under 900 px high or you have more than one character (**Show days** unfolds it). The picture is fitted below the band and never moves; while the plan drawer, the Requests drawer, the Arrange panel or a place card is open, the places and the party are drawn in the space it leaves (squeezed sideways, in the same order; a drag reads back exactly), so no panel covers a place. A place card docks on the side away from its place.

## Tabs

Downtime · Activities · Log (everyone) · Period · Requests · GM Setup (GM only, marked, last).

## Activities

Four activities are added the first time the GM opens the module: **Crafting**, **Research**, **Scribing**, **Working**. Crafting, Research and Scribing are **standard activities**: their name, description and who pays are editable, their behaviour is built in (by `kind`). Working and the GM's own activities stay plain records: free text, and the time, cost or check the GM gives.

- **Crafting** with *Ashen Gate | Profession Ledger*: "What are you making?" lists the character's known recipes whose effort fits the longest run of free days. The recipe's `effort` sets the time (shown read-only): Short and Long take the GM Setup counts; Extended fits only an Extended downtime and takes its whole length (the GM confirms the span when approving). The request stores `inputs.recipeId` and the recipe name; **Craft now…** in the result editor runs the Ledger's `craft(actor, recipeId, {confirm: true})` and reports its outcome (never throws). The recipes come from the Ledger's public `recipeInfo(actor, null, {playerView})` (Ledger 0.51.0), asked as the player would see them, so a draft or GM-only recipe never reaches a player; Downtime reads no other module's flags or records. Without the Ledger, or with an older one that has no `recipeInfo`: free text and a chosen effort, as before (an older Ledger says to update it).
- **Research** with the Ledger: the player picks one of the character's professions (`getProfessions`); the request records its XP and tier at request time. It takes `intervals.long` slots, so a Short downtime does not offer it (it stays on the period's list; the plan form, the camp and the Period tab say in one line why it is missing). Approving needs a **DC** (1 to 40). The owner or the GM presses **Roll…**: the profession's check as the Ledger picks it (its tool when the character is proficient, else its check skill; the Ledger's saved tools-and-checks mapping over its defaults), rolled with `rollToolCheck` / `rollSkill` and the DC as `target`, so the chat card shows success. The total and success are recorded; one roll per request unless the GM allows a re-roll. When the Ledger names no check for the profession (an older Ledger without `professionCheck`, or no tool or skill mapped), there is nothing to roll: Approve… asks no DC and says so, the request reads "No check to roll: the GM decides", and the result editor offers **Mark as success** / **Mark as not a success** (GM only, `service.decideCheck`; the Log records it). A request approved with a DC before this, never rollable, can be decided the same way. The result editor offers **Give recipe…** after a success (any recipe of that profession, listed by the Ledger's `recipeInfo(actor, null, {professionId})`; it goes straight into the character's known recipes through the Ledger's GM-only `grantRecipe`, no recipe Item; an older Ledger says to update it) and **Award XP…** either way (`awardProfessionXP`, default 1 + 1 per tier beyond Apprentice, editable). Without the Ledger: free text.
- **Scribing** with dnd5e's D&D 2024 spells compendium (`dnd5e.spells24`, feature-detected; Ashen Gate custom spells imported as a Spell source join the list): the player picks a spell, grouped by level, that is on a class spell list of the character (`dnd5e.registry.spellLists`), at a level they can cast (slots or pact magic), not already on the character (source uuid, identifier, then name), and whose time fits the free days. Cantrips are not offered. Time is *slots per spell level* and gold *gold per spell level* (GM Setup, default 1 day and 50 gp); the GM can change the time when approving. The check is Arcana, DC 10 + 2 per level above 1st (editable when approving), rolled with **Roll…**. If the character carries a spell scroll of that spell (a scroll consumable whose Cast activity names the spell, or named "Spell Scroll: <spell>"), **Use my scroll** skips the check. After a success or with the scroll, **Add spell to sheet…** copies the spell Item onto the character (prepared state left to the player) and uses up the scroll (quantity −1, or deleted), behind one confirmation. Without the compendium or the spell lists: the free-text spell and level of before.
- Each activity names who pays: the character, the party stash (the Party Fund's purse), or the GM decides. The cost is taken when the result is released (see *Costs* above).
- The choices are worked out on the GM's client (the player's form asks for them over the socket), and the GM's client checks every request against them again: only the fields the choice gives are stored. Older free-text requests keep working.
- **Import file…** adds more from an `ag-downtime-source/0.1` file. This is the module's own import; General Manager does not import it. A bad record is refused with the reason and never repaired. Importing never touches downtimes or requests.

## Done picking, Log and the quiet camp

- **Add activity…** (GM, per character on the Downtime tab, once the downtime is presented): the planning form for that character, in place of the table, with every activity on offer (GM-only ones included) and the same standard choices as the player's form. **Add activity** sends it as the GM's request, approved at once; it works after **Mark as done picking…**. Cancel asks before discarding a chosen activity.

- **Mark as done picking…** (GM, per character on the Downtime and Period tabs): the owners' clients send the plan they hold (it lives only there) as normal requests, then the character's plan is locked for the rest of the period (`participants[].locked` on the period). A player's request, cancel or charge for that character is refused in the data layer (a two-minute window lets the held plan arrive). The GM can still add, adjust, approve, decline and resolve. **Unlock…** reopens it. Older periods read as unlocked.
- **Clear log…** (GM, Log tab) empties every period's log entries. Nothing else changes.
- **Bring everyone to camp** (GM, camp header, when no downtime is presented): opens the quiet camp on every player's screen through the same camp push, with a world-level flag (`state.camp`). No period is created or presented. The GM leaving the camp, or **Close camp for everyone…**, closes it for everyone.

## GM Setup

- **Periods**: slots in a Short and a Long period (starting values 1 and 2, change them freely; an Extended downtime has no setting, you type its length when you set it up), the name of one slot (day), most activities each (off), keep unspent time by default (off), **Require GM approval** (on). That setting is the default for activities that do not say; an activity can set its own flag: *always ask* or *not needed*, and the activity's own flag wins in both directions.
- **Scribing**: slots per spell level (default 1 day) and gold per spell level (default 50 gp), editable.
- **Camp**: campsite picture or video (a 16:9 picture, about 1920x1080 WebP or JPG under 500 KB, or a short WebM/MP4/M4V/OGV loop; calm edges and a calm strip along the top), an optional poster picture, campfire position, panel look. A video plays muted and looped; the poster shows while it loads, if it fails and for reduced motion. GM Setup warns about large video files (a few MB to tens of MB is recommended) but never blocks them.
- **Outcomes**: **Pay gold into the party fund** (shown only when *Ashen Gate | Party Fund* is active, or Utilities up to 0.48.1; off by default). When on, a result's gold can go to the party purse through the Party Fund's public `purse.adjust` API instead of the character.
- **Camp** also has **Open the camp on every screen when I present** (on).
- **Access**: Player Access.

## Public API (`ag-downtime/1`)

`game.modules.get('ashen-gate-downtime').api`. Compare `api.contract === 'ag-downtime/1'`, not the module version.

| Call | Who | Does |
|---|---|---|
| `getPeriod()` | viewer | The open period (players only once presented), or `null` |
| `getBudget(actor)` | owner or GM | `{total, spent, remaining, unit}`, or `null` |
| `registerActivity(def)` | any | Offer an activity for this session only (never saved); returns a function that withdraws it |
| `request({actorId, activityId, start, span?, inputs?})` | owner or GM | Ask for an activity; resolves `{requestId, status}` |
| `charge(actor, amount, {source, reason})` | owner or GM | Spend slots for another module's work (no approval) |
| `onResolved(fn)` | any | Called on the GM's client when a request is resolved (public fields); returns a function that stops it |
| `resolve(requestId, {text, items?, gold?})` | GM only | Write a result (hidden until released). `items`: `[{uuid, itemId?, name, quantity, include?}]`; `gold`: `{amount, to: 'character' \| 'fund'}` |
| `gm.*` | GM only | `saveConfig`, `deliver(ids?)` (settles items, gold and costs), `createPeriod`, `presentPeriod({openCamp?})`, `setCampOpen(bool)`, `closePeriod`, `approve`, `adjust`, `reject`, `release`, `importActivities`, … |
| `playerAccess` | | `ag-player-access/1` |

`gm`-only service methods added in 0.5.0: `lockCharacter`, `unlockCharacter`, `clearLog`, `bringToCamp`, `allowReroll`, `craftNow`, `recipeChoices`, `giveRecipe`, `awardXp`, `addSpell`. Every GM method refuses a non-GM in the data layer before reading or changing anything. A player's own actions (request, cancel, announce) go to the GM's client over the module socket, which re-checks the sender, Player Access, ownership and the rules. `api.extensions.extendedGathering` is a reserved name for a possible later feature (gathering during an Extended period); nothing registers there yet.

## One GM writes

Downtime is written by one GM client: Foundry's active GM (`game.users.activeGM`). A second GM can read everything, but every change they make (approve, write a result, release, GM Setup, the camp, …) is refused in the service with a plain sentence naming the GM who writes, and nothing is written. When that GM leaves, the next active GM writes. Players' requests always go to that one client.

## State

World settings (GM write, readable by every client like other Ashen Gate state): `state` (periods, requests, log), `library` (activities), `config` (GM Setup). Nothing is stored on Actors. Nothing campaign-specific ships with the module.

## Tests

`node scripts/check.mjs ashen-gate-downtime` (Node 22, mocked Foundry). These prove logic, not the live Foundry UI.
