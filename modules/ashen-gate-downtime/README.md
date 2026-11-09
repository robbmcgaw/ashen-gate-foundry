# Ashen Gate | Downtime

Module ID `ashen-gate-downtime` · Foundry V14 · dnd5e 6 (2024 rules). Works on its own; no other Ashen Gate module is needed. Open it from **Actors sidebar → Downtime** (everyone allowed in; the GM always).

The GM sets aside a stretch of time between adventures. Each character gets one **slot** per day (the unit name is a setting). Players fill their slots with activities, the GM approves and resolves them, and the GM releases results.

## The flow

1. **Period** (GM): choose Short, Long or Extended, the activities on offer and the characters, then **Set up downtime**. Players see nothing yet.
2. **Present to players…** (GM). Each player now sees one slot per day. With a campsite picture set it also opens the camp on every screen (a tick turns that off; GM Setup > Camp sets the starting value). Press it again to bring the camp back for players who left it; **Close camp for everyone…** closes it everywhere, and **End downtime…** does too.
3. **Downtime** (player): pick an activity and its first slot, **Add to plan**; an activity can span several slots. **Submit to GM** sends the plan.
4. **Requests** (GM): only what needs you. **Approve…** or **Decline…** a waiting request; **Adjust…** or **Write result…** on an approved one. **Write result…** takes the text, optional gold (whole gp) and items (drag from the Items directory or a compendium, or search the world's items; a quantity each, untick to leave one out). A written result waits under *Written, not released* (**Edit result…**) until released, then lives in the **Log**.
5. **Release results** (GM): each affected player gets a pop-up with their own result (and the items and gold they received) and an optional **Announce to the table** button. The ticked items are added to the owning character's inventory and the gold to their gp, with one whispered chat line. Repeating a release never gives anything twice; a line that could not be given (item gone, character deleted) is named, stays outstanding and can be retried with **Give outstanding items…**. Nothing is announced automatically. Until released, only the GM can read a result.
6. **End downtime…** (GM). Unspent time is lost unless the period keeps it for next time.

Resting is separate: this module does not touch rests.

## Camp view

A full-screen campsite over the canvas and under Foundry's interface. Open it from the Dock (**Camp**), **Open camp** on the Downtime tab, or `api.openCamp()`. Players plan, review and submit from it; the GM sees the same places with what is waiting. **Picture / List** switches how places are shown (same places, same order). **Leave camp** and Esc hide it on your own screen only (a reload or a late joiner sees a camp the GM left open). The GM's top panel has **Requests** (the same approve, decline, adjust and write-result actions as the Requests tab) and **Release results**; hotspots show "n waiting" and players see "Result ready". The picture is the one chosen in GM Setup > Camp; `camp.places` (per activity id: `x`, `y` in percent, optional `label`, optional `icon` of anvil, book, scroll, hammer or star) says where each place sits, and defaults to an even spread until the GM places them. The GM positions them in the camp with **Arrange places…**: drag a place onto the picture (or focus it and use the arrow keys, Shift for bigger steps, or type the percentages in the panel), then **Save places**; unsaved changes are confirmed before they are discarded.

## Tabs

Downtime · Activities · Log (everyone) · Period · Requests · GM Setup (GM only, marked, last).

## Activities

Four generic activities are added the first time the GM opens the module: **Crafting**, **Research**, **Scribing**, **Working**. They are plain records with no invented mechanics. A time, cost or check that no rule or GM has given stays empty, and the GM decides when approving.

- **Scribing** copies a spell into a spellbook. Its time is *slots per spell level* and its gold *gold per spell level*, both in GM Setup (default 50 gp and 1 day per spell level, editable; a world that already saved its own values keeps them). A **cantrip** (level 0) has no time or gold in the rule, so none is invented: the player proposes the time and the GM sets time and gold when approving.
- **Crafting** is free text: the player types what they are making (plus optional notes) and picks an **effort**, Short, Long or Extended. Short and Long take the same number of slots as a Short and a Long downtime (GM Setup > Periods); for Extended the player proposes a number and the GM sets it when approving. The effort is stored on the request as `effort: "short" | "long" | "extended"`, the same names and values the Profession Ledger recipes use, so a later Ledger adapter is a plain lookup: its recipe picker will replace the free text and read the recipe's own `effort`. **Research** and **Working** take free-text details.
- Each activity names who pays: the character, the party stash (the Party Fund's purse), or the GM decides. No amounts are set by default and no gold is moved automatically.
- **Import file…** adds more from an `ag-downtime-source/0.1` file. This is the module's own import; General Manager does not import it. A bad record is refused with the reason and never repaired. Importing never touches downtimes or requests.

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
| `gm.*` | GM only | `saveConfig`, `deliver(ids?)`, `createPeriod`, `presentPeriod({openCamp?})`, `setCampOpen(bool)`, `closePeriod`, `approve`, `adjust`, `reject`, `release`, `importActivities`, … |
| `playerAccess` | | `ag-player-access/1` |

Every GM method refuses a non-GM in the data layer before reading or changing anything. A player's own actions (request, cancel, announce) go to the GM's client over the module socket, which re-checks the sender, Player Access, ownership and the rules. `api.extensions.extendedGathering` is a reserved name for a possible later feature (gathering during an Extended period); nothing registers there yet.

## State

World settings (GM write, readable by every client like other Ashen Gate state): `state` (periods, requests, log), `library` (activities), `config` (GM Setup). Nothing is stored on Actors. Nothing campaign-specific ships with the module.

## Tests

`node scripts/check.mjs ashen-gate-downtime` (Node 22, mocked Foundry). These prove logic, not the live Foundry UI.
