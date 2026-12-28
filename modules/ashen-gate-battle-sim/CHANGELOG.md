## 0.12.1 — 2026-12-28

- **Touch sizes (kit 2.8.0).** On a phone or tablet (coarse pointer) buttons, inputs, tabs, row actions and icon buttons now have a 44px target. Mouse devices are unchanged. The same kit change ships in every module.

- **Touch sizes win in every skin.** On a phone or tablet the 44px minimum now also holds with General Manager's Broadsheet, Chrome 98, Hairline, Pane, Slab and Tiles looks, and in Battle Sim's Battle Ledger look and Character Hub's comfortable size, which used to set smaller sizes of their own. The personal control size still scales the result.

- **Icons keep their size on touch.** Decorative icons (row icons, icon chips, the orb, item and condition pictures) no longer grow to 44px on a phone or tablet; only controls and row actions do.

- **Wording.** The Help window is titled "Battle Sim Help" (capital H), the same form in every module.

- **Disabled buttons say why.** Before a run, the Results footer says "Run a simulation first…" beside Copy, Download and Post (and in their tooltips). When Run is blocked, the reason also shows on the Setup tab and in Run's tooltip. Wording: **Save Changes** (was Save setup) and **Post summary to chat…** (was Post summary to chat (GM only)…).

## 0.12.0 — 2026-12-06

- **Help is easier to find your way around.** Each topic is a fold you can open or close, the topics for the tab you are on open by themselves, and a **Search help** box at the top shows only the topics that mention what you type (shared kit 2.7.0).
- The module now tells Foundry it is made for dnd5e 6 (tested on 6.0.6) and verified on Foundry V14, with no upper limit, so a future Foundry version shows the usual "not verified" note instead of being refused.

## 0.11.8 — 2026-11-28

Updates now come from GitHub again: the manifest and download addresses point at `github.com/robbmcgaw/ashen-gate-foundry` (GitLab is no longer used). Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.11.7 — 2026-11-09

- **Help rewritten.** Short sections named after what you do, with steps as lists and the same names as the buttons on screen. Players see only their own steps; GM-only parts are marked or left out of the player version, and the how-it-works detail is at the end.

## 0.11.6 — 2026-11-09

The optional Battle Ledger look follows Manager's default skin again: it shows when General Manager is absent or on **Standard** (`ag-default`, the default again in Manager 0.118.2), and yields to any other skin, as before 0.117.0. No setting changes.

## 0.11.5 — 2026-11-09

**The Battle Ledger look follows Manager's new default skin.** General Manager 0.117.0 makes Tiles its default skin, so the Ledger look now shows when Manager is absent or on Tiles (and the per-device "Use the default look" setting is off); any other Manager skin still wins. Tests are mocked: in Forge, with Manager on Tiles, open Battle Sim and check the Ledger look, then pick Slab in My Appearance and check it yields.

**Shared kit 2.6.0: padding, gaps, corners, borders, shadows, text and line sizes now follow personal appearance tokens.**

- Nothing looks different today. Spacing, control height, corner radius, border width, shadow strength, text and heading size, line height and letter spacing are multiplied by scale tokens that stay at 1 until a person changes them in General Manager > My Appearance (a later Manager version). The module's own styles now use those tokens for hairline borders, corners and heading sizes.
- No settings, saved data or behaviour change. Tests prove the CSS is unchanged at default values; check the look in Forge with the Standard skin at both sizes.

## 0.11.4 — 2026-11-09

Updates now come from GitLab: the manifest and download addresses point at `gitlab.com/ashen-gate-group/ashen-gate-foundry`. Reinstall the module once from its new manifest URL (Forge → Setup → Add-on Modules); after that, updates are offered as usual. No settings or saved data change.

## 0.11.3 — 2026-11-06

Shared UI kit 2.5.1: inline code is never smaller than 13 px, segmented buttons are 24 px tall, radio buttons have a clearly visible ring in every skin, and a stacked list and detail follows the window width. No settings or saved data change.

## 0.11.2 — 2026-11-06

**Faster fights.** Same decisions, same log: a seeded fight now produces the identical event log it did in 0.11.0 (the new `seeded-fights` test compares three of them).

- **Faster area placement.** Cones, lines, spheres and cubes are set up once per placement instead of once per cell tested, and creatures are scanned without building a footprint list each time. A placement search is about 2.3 times faster (1,800 searches over 14 creatures: 600 ms to 250 ms).
- **Faster movement planning.** When a creature has to move into range, it tries the nearest cells first and stops at the first cell from which something reaches, instead of scoring every cell it could reach and then picking. The cell chosen is the same (cheapest, then the lowest key).
- Measured on a mocked 6 against 6 fight with nine options each (breath cone, ranged, melee, Multiattack, healing): 6.1 to 8.4 fights per second (about 35 percent), whole run including the mocked world. Melee-only fights are unchanged. Tests are mocked; check in Forge by running a fight with a dragon-style cone creature and the party in view.

## 0.11.1 — 2026-11-05

Housekeeping only: no fight, setup, setting or saved-data behaviour changes.

- Help (Results) had a broken sentence about the per-creature tables; it now reads properly.
- README test steps: the old "Sort by token disposition" control no longer exists (the Sides table does that); the step now says so.
- Removed unused imports, an unused variable, the unused helpers `cellKeys` and `defaultObjective`, and the unused `.bsim-death` style.
- Tests are mocked Foundry. Check in Forge: open Battle Sim, Run, Results, Help: the Results text reads cleanly; run a fight as usual.

## 0.11.0 — 2026-11-05

**The creature data now evaluates `marked`, `lastAttacker` and `spellPrefs.opener`** (they were valid data and skipped in 0.10.0). Same flags, nothing to change on creatures; Combat Rolls 0.8.0 evaluates the same three on the GM's turn line. Shared rules revision 3.

- **`marked`** (targeting): a target is marked when it carries an ActiveEffect whose origin is an Item owned by this creature and which is linked to this creature's concentration (dnd5e 6.0.6: `flags.dnd5e.dependentOn` / `system.origin.effect` naming its concentration effect, the legacy `flags.dnd5e.dependents` list, or the same Item as the concentration). Hex, Hunter's Mark, Faerie Fire. Not marked: skipped, as before.
- **`lastAttacker`** (targeting): the last creature that damaged this one, tracked per creature by the engine (damage above 0). Nobody yet, or not a legal target: skipped.
- **`opener`** (spellPrefs): round 1 only. `control` = a Save spell whose linked effect applies a condition; `attack` = an Attack or Damage spell (or a damaging Save spell with no condition); `buff` = a Utility, Enchant or Heal spell; `summon` = a Summon spell (not simulated). An option of that category wins among the usable ones unless a `prefer` entry with `when: "opener"` is usable. It never overrides `avoid`, `keepConcentration`, "Never use leveled spells", Conserve (a leveled opener must be worth over 1.5 times the best free option) or a `useHint` hold.
- `avoid` now also removes a buff (Utility/Enchant) spell from the choice; before it only affected attacks and saves.
- All three read plain properties (never `getFlag`). No settings or saved data changed. Tests are mocked Foundry.

## 0.10.1 — 2026-11-05

Text is at least 13 px; the Standard skin's control edges are clearer.

## 0.10.0 — 2026-11-05

**Creature data: hold a recharge ability, choose targets by a list, prefer spells.** Three new public flags of the combat data contract (`ag-combat-data/1`), read as plain properties under `flags.ashen-gate-battle-sim` (never `getFlag`). Without a flag, nothing changes. Combat Rolls 0.7.0 reads the same flags for the GM's turn line.

- **`useHint`** on the Item that has limited uses or a recharge: `{"priority": "save", "minTargets": 2, "hpBelowPct": 50, "roundAtLeast": 2, "note": "..."}`. A `"save"` ability is held back until every stated condition holds, even when it is affordable (before, the sim spent a charged recharge at once). The Why says `Held: Choking Cloud (waiting for 2 or more targets (1 now))`; when the slot then has nothing else to do, the log says `<name> holds back: ...`. `"spend"` (the default behaviour) allows no conditions. `minTargets` counts the enemies in the best area placement and is ignored for a single-target ability.
- **`targeting`** on the Actor: `{"order": [{"by": "class", "any": ["cleric", "druid"]}, {"by": "nearest"}], "sticky": false, "avoidDowned": true}`. The first selector that matches any legal target narrows the choice, the next breaks ties, the last must always have an answer. This replaces Setup's target priority for that creature; the "healer" is a class list in the creature's own flag. Selectors: nearest, lowestHp, lowestHpPct, lowestAc, highestAc, concentrating, class, notRestrained, marked, lastAttacker. `marked` and `lastAttacker` are valid data but are not evaluated yet (the selector is skipped). The finishing-blow and break-concentration Setup rules still run first.
- **`spellPrefs`** on the caster's Spellcasting feat: `{"opener": "control", "prefer": [{"spell": "Hold Person", "when": "opener"}], "avoid": ["Zone of Truth"], "keepConcentration": true}`. `avoid` removes a spell from the choice, `keepConcentration` (default true) stops a new concentration spell while it concentrates, and the first preferred spell that holds now (opener = round 1, anytime, belowHalf = HP at or below half, afterRound1) and is usable wins over expected-damage scoring, including past the "Conserve" spell policy; the Setup rule "Never use leveled spells" still wins. `opener` is validated and shown but not simulated yet.
- Invalid flags are ignored and listed under **Needs data** with the reason; the sim never repairs them. The validators are pure functions in the shared `ag-rules-contracts.mjs` (rules revision 2), identical in Combat Rolls, and the public content validator (`scripts/validate-content.mjs`) now fails a pack record whose `useHint`, `spellPrefs` or `targeting` is invalid.
- The view now carries the round number so `roundAtLeast` and `opener` can be judged. No settings or saved data changed. Tests are mocked Foundry.

## 0.9.2 — 2026-11-04

**The Battle Ledger look is declared to General Manager.** General Manager 0.111.0 lists each module's own look under My Appearance > Module looks; Battle Sim now appears there.

- **Added:** a Module looks declaration (`flags.ashen-gate.appearance.ownLook`, id `battle-ledger`) and `api.appearanceLook` (`isOn`, `wants`, `setOn`). Ticking **Use the Battle Ledger look** in My Appearance turns the per-device **Use the default look** setting off; unticking turns it on. An open Battle Sim window redraws at once.
- **Unchanged:** Setup > Appearance > **Use the default look** still works exactly as before, and Battle Sim still yields to any Manager skin other than Standard. Without General Manager nothing lists the look and everything works as before. No simulation logic, flags, saved setups or shared ag-rules files changed.
- **Where it shows:** the row says "Chosen, but not showing while a skin other than Standard is active." when you want the look but Manager is on another skin.

## 0.9.1 — 2026-11-04

**Fix: the shared rules no longer call getFlag.**

- The shared rules files (`ag-rules-conditions.mjs`, `ag-rules-contracts.mjs`) read the Item's `saveEnds` flag as a plain property (`item.flags['ashen-gate-battle-sim'].saveEnds`), as the combat data contract says, instead of `getFlag`, which Foundry throws from when this module is not active. Results are the same when it is active. Combat Rolls carries the identical files (0.5.3), so its effects tray no longer depends on Battle Sim being on. A regression test uses an Item whose `getFlag` throws. No flags, settings or saved data changed.

## 0.9.0 — 2026-11-04

**Run screen: Ladder, Armies and Table views, four speeds, and a collapsible log.**

- **View switch** on Run (a segmented control: Ladder, Armies, Table; default Ladder; kept per user on this device). Switching redraws only the views, in place: the fight does not pause or restart, and scroll positions and focus stay put. All three are drawn from one view-model, so they show the same facts.
  - **Ladder:** a vertical turn order from the highest initiative, the creature acting expanded, creatures that have acted this round faded and marked Acted, with recent actions and the sides beside it.
  - **Armies:** a column per side with a crest header, standing count, damage dealt and a slim team hit-point bar; slim hit-point lines per creature.
  - **Table:** round portraits (the token image, or the initial) in a row per side, a hit-point ring, an initiative tag and a caption under each token, with the sim's advice as one captioned strip. In the Battle Ledger look it uses slate and brass tokens of its own (`--bsim-t-*`, light and dark); otherwise it uses the kit's tokens.
- **Common to all three:** round and whose turn it is at the top; status, view, speed, Pause/Resume, Step and Stop; a **Now acting / Last action** strip (the sim's plan for the creature acting and the last action in one line); per creature the name, side, hit points as numbers with a bar or ring and a word, AC, initiative, and conditions, concentration, Down, Dead, Acting as text chips; the objectives row.
- **Log** moved to the bottom of Run, **latest first**, with **Hide log** / **Show log** (remembered). "Why" stays behind an expander on each line.
- **Speeds: 1x, 3x, 10x, Instant** (replacing Watch, Fast, Instant). Pacing already existed: a wait after every action (Watch 700 ms, Fast 150 ms, Instant none). 1x is that 700 ms; 3x is 233 ms; 10x is 70 ms; animation and panning stay at 1x only, and not at all when the device asks for reduced motion. **Instant** draws nothing during the fight and draws everything once at the end (it used to redraw each round); it gives the window a turn every few actions so Pause, Step and Stop still work. Changing the speed applies to the next action; leaving Instant mid-fight brings the screen up to date. A 0.8.0 setting of Watch or Fast from the API maps to 1x or 3x; a stored 0.8.0 speed choice falls back to 1x.
- **Replaced:** the 0.8.0 Combatants list (with its Roster/Initiative switch) and the Battle Ledger round shield and side tiles. Their facts are in the new views.
- Results is unchanged. No flags, combat data contract, saved setups or shared ag-rules files changed; new choices are per-user client memory only, with no migration.
- The Battle Ledger look styles the three layouts (heraldic Armies headers, brass-and-slate Table). The new Run rules in the default look use kit tokens only.

## 0.8.1 — 2026-11-04

**Fixes from a full test fight.**

- **A status write can no longer stop a run.** Dead, Unconscious and the other status effects are now set only when missing and treated as done when dnd5e or Foundry added the same fixed-id effect first ("The _id dnd5edead0000000 already exists"). Any other failed effect write becomes a "Problem:" line in the log and the run goes on. A run starts by clearing the Dead and Unconscious effects and the sim's own condition effects left on the copies, and Reset no longer brings them back from a baseline saved after a fight.
- **Stopped by a problem is not a draw.** The Results headline, every side's status, the text report and the export say "Stopped by a problem"; no winner, no draw and no Match MVP are declared.
- **Damage averages include what dnd5e adds when it rolls**: the ability modifier, a weapon's magical bonus and the scaling at the cast level (read from the activity's own resolved damage). This raises weapon averages in the roster and the AI's estimates.
- **Magic Missile style spells** (a damage activity with no attack roll or save and a target count) roll once per dart, and the average counts every dart.
- **Multiattack with a repeated name**: a creature with a melee and a ranged Javelin can now Multiattack with either; variants are built for each.
- **Stopped moves** log a reason and the cells really moved (a stopped movement is retried once after the token's animation ends).
- **Log order**: a hit that Shield or a similar reaction turns into a miss reads "hit, but X's Shield reaction turns it into a miss".
- Check in Forge: see the README, Check it in Forge.

## 0.8.0 — 2026-11-04

**The Battle Ledger look.**

- **A new look** for the whole window: parchment (light) or leather and slate (dark) tones, EB Garamond headings and Lato body text, hairline rules, heraldic side colours (azure, crimson, verdigris, amber) with a crest for each side (shield, sword, crown, flame).
- **Run** opens with a round counter, one tile per side (standing, damage dealt, team hit-point bar) and an objectives row (icon, state word and the latest progress). The Combatants panel gets round portraits and Dmg, Taken and KO columns, with the same status words plus an icon.
- **Results** opens with a verdict (result, rounds, the winning side's objective) and the **Match MVP** (most damage, as the report always counted it), then one banner per side, winner first, each with a stat table: Dmg, Taken, Hit/Miss, Crit, Heal, KO, status and hit-point bar. On a narrow window the rows become cards. Struck-through names for creatures that are out; every icon has its word.
- **Setup** keeps its layout and takes the same look; a new **Appearance** sub-tab holds **Use the default look** (per device, applies now) and a line saying what is showing and why.
- **When it shows:** only when General Manager is absent or on its default skin (`<html data-ag-skin>` absent or `ag-default`) and the setting is off. Any other Manager skin wins, and the window follows a change of skin at once.
- The default look, behaviour, saved setups, API and reports are unchanged. No animation under reduced motion.
- **Files:** `styles/battle-sim-skin.css` (every rule scoped to `.bsim-app[data-bsim-skin="ledger"]`), `styles/fonts/` (EB Garamond 500, Lato 400 and 700, Latin subsets, OFL texts). The repo rules gain a narrow written exception for this one file (CLAUDE.md, docs/ui-ux-guidelines.md section 13), and `scripts/ui-lint.mjs` allows px sizes and token colours in that file only.
- Check in Forge: see the README, Check it in Forge.

## 0.7.2 — 2026-11-04

**Areas never drop a nearly-dead ally.**

- **New rule (Setup → Rules, next to "Avoid hitting allies with area effects", on by default):** "Never use an area that could drop a nearly-dead ally". An area option (save or damage with an area) is excluded for a placement when an ally in it has HP at or below the option's average damage, judged on a failed save (no save: the average damage). Resistance, half damage on a success and temporary HP are not counted. If every placement is excluded the creature uses its best non-area option as usual. The Why says "skips Thunderwave: it could drop Belwar Pickshine (4 HP)". The ally weight and margin are unchanged and apply to the placements that remain.
- **"Allow areas to hit downed allies" (default off):** an ally at 0 HP and dying is not dropped further, but a hit adds a death-save failure, so an area that would reach one is excluded too unless this is on. A stable ally is not counted.
- Docs: `onDefeat` kind `burst` (trigger `reachesZero`) is valid data but is not simulated; only `surviveAt` acts. The README now says so plainly.
- The shared ag-rules files are unchanged.

## 0.7.1 — 2026-11-04

**Reactions, survive at 1 HP, Sneak Attack, Action Surge and Cunning Action.**

- **Flags** `reaction`, `onDefeat` (surviveAt), `sneakAttack`, `extraAction` and `bonusMove` under `flags.ashen-gate-battle-sim` on the feature Item, with closed shapes. An invalid flag is ignored and listed as Needs data; the content validator (`scripts/validate-content.mjs`) fails on it. `reaction` and `onDefeat` follow the draft combat data contract; `halveDamage`, an optional `maxDamage` and the other three flags are additions (see the PR).
- **From dnd5e data first.** Imported player characters carry no flags, so each feature is also read from dnd5e's structure (activity type and activation, linked effects, uses, the item's identifier together with that structure). A name alone never counts; a feature the data does not explain needs the flag.
- **Reactions** against an attack that hits, once a round (the pool opportunity attacks use): an AC bonus when it turns the hit into a miss, halve or reduce damage when it saves a quarter of the creature's HP or keeps it up. **Relentless:** 1 HP instead of 0, once, unless over its limit or killed outright. **Sneak Attack:** extra damage once a turn with advantage or an adjacent ally; the AI counts it. **Action Surge:** a second action after an attack. **Cunning Action:** Dash and Disengage as bonus actions.
- Setup switches (on): defensive reactions, count Sneak Attack, extra action, bonus Dash and Disengage.
- The shared ag-rules files are unchanged; the new logic is in `combat-flags.mjs` (not shared).
- Check in Forge: see the README, Combat features.

## 0.7.0 — 2026-11-04

**Skipped actions are labelled, and Utility and Enchant features with effects are used.**

- **Labels.** A skipped action now says why: Not a combat action (Light, Mending, Prestidigitation, Detect Magic, Identify, Alarm, Guidance, Mage Hand, Minor Illusion, Purify Food and Drink, Stonecunning, Nystul's Magic Aura, Elementalism, See Invisibility, Disguise Self, and anything with an activation time of a minute or longer), Nothing to apply, Effect cannot be valued, Not supported in this version, or Needs data. The running report shows "[not a combat action]"; the Results table has a Kind column. Spare the Dying is labelled as covered by the Stabilize action.
- **Generic effect rule.** A Utility or Enchant activity (action or bonus action) with linked effects is used on itself or an ally in range when its value, worked out only from the effect data (attack and damage bonuses, advantage on attacks, Armor Class, invisible, a weapon's magical bonus), over at most three rounds, is at least the best attack in the same slot. The effect is created on the sim copy by the same engine as conditions; uses, slots and the action are spent by dnd5e. Not while concentrating on something else, not twice on the same target. Changes the sim cannot read are named, never guessed. Setup switch: Rules, Priority 5, "Use helpful effects" (on).
- The shared ag-rules files are unchanged.
- Check in Forge: see the README, Helpful effects.

## 0.6.1 — 2026-11-04

**Bug fixes: heals, Multiattack choice and movement, and three log fixes.**

- **Heal activities no longer hurt.** The sim negated a healing roll and dnd5e's own damage calculation negated it again, so Second Wind applied as damage (37 -> 24 HP) and temporary HP (Adrenaline Rush) came out as 0. Rolls now go to dnd5e unchanged and dnd5e does the healing, capped at maximum HP. A temporary HP heal is logged as "gives N temporary HP".
- **Multiattack uses what can reach.** A variant is now scored by the parts that can reach the target from where the creature will stand (a part out of reach is worth nothing). With the target already in reach, nothing changes. With a melee variant best but the target a few feet beyond reach, the creature first walks (normal movement, no Dash) to the nearest cell where that variant is worth at least 20% more than the best one it can use from where it stands; otherwise it uses the variant that does reach (the ranged one). Hold position, holding out and Speed 0 still stay put. The Why names the variant and the numbers.
- **Log.** When the planned target has fallen the Why says so ("Pony is dead, so Maelin targets Velwin: nearest") instead of naming the old target. A hit on a creature already at 0 HP reads "was already at 0 HP" instead of "0 -> 0 HP". A downed or stable creature that is skipped gets a note ("Velwin is unconscious and stable, so no turn.").
- The shared ag-rules files are unchanged.
- Check in Forge: run the same sim as before with a Heal activity (Second Wind, Adrenaline Rush) and a Multiattack creature starting 15 to 40 ft from the enemy; the report shows heals that raise HP, the Multiattack creature stepping up or shooting, and no "no target in range" notes.

## 0.6.0 — 2026-11-04

**Team objectives, AI priority groups, and Surprised for any side.**

- **Team objectives.** Each side picks an objective in Setup → Sides: Defeat the other side (the default, unchanged), Protect a creature, Rescue and escape, Assassinate a target, Hold out, Hold the point, or Break through and escape. Exits and points are marker tokens chosen in Setup (tokens set to Sits out), with a radius in feet per objective (default 10 ft for an exit, 15 ft for a point), measured the way the sim measures distance. Each objective has an AI switch (default on). Missing or impossible choices are refused in Setup with a plain message. The end banner says why the side won or lost, and Results lists each objective's progress for every round.
- **AI priorities in groups.** Setup → Rules lists the AI switches under Priority 1 Survive, 2 Rescue, 3 Heal, 4 Stabilize and 5 Attack. Each is a collapsible group, remembered per user, and opens by itself only when one of its switches differs from the default.
- **Surprised for any side.** The Ambush rule (which always made the second side surprised) is now a Surprised setting on each side card: none, one or several sides. Saved setups keep the same side surprised. The effect is unchanged: dnd5e's Surprised condition, disadvantage on the initiative roll, removed after initiative, no turn skipped.
- The shared pure rules files are unchanged.
- Check in Forge: Setup → Sides, pick Protect a creature for Side A and run; open Rules and change one Priority switch; tick Side A is surprised and run.

## 0.5.1 — 2026-11-04

**Behaviour unchanged. The pure rules now live in shared files.**

- The pure rules moved out of `effects.mjs`, `multiattack.mjs` and `foundry-world.mjs` into `ag-rules-conditions.mjs`, `ag-rules-contracts.mjs` and `ag-rules-multiattack.mjs` (plain data in, plain data out, no Foundry globals), each with a `RULES_REVISION`. `effects.mjs` and `multiattack.mjs` re-export them.
- Four rules that were inline in the Foundry glue are now pure functions with unit tests: `effectDue` (when an effect ends), `planEffectApplication` (which linked effects apply), `saveOutcome` (save success and Legendary Resistance), `deathDamageOutcome` (death saves from damage). The Foundry side still rolls, creates and deletes.
- `scripts/check.mjs` now keeps copies of these files identical across modules and fails if one mentions a Foundry global. The content validator imports the contract from `ag-rules-contracts.mjs`.
- Check in Forge: rerun a sim with a Multiattack creature, an applied condition and a save-ends, and compare the report with an earlier run; they should match.

## 0.5.0 — 2026-11-04

**Save ends, concentration, and two more AI rules.**

- **Save ends (public contract).** `flags.ashen-gate-battle-sim.saveEnds` on the Item that carries an effect: `[{effect, ability, dc, timing: "turnEnd"}]`. At the end of each of the affected creature's turns it rolls that save (automatic failures and Legendary Resistance apply) and the effect ends on a success. Logged with a Why. `validSaveEnds` and `saveEndsProblems` are read-only validators for the content validator; invalid data is ignored and reported, never repaired.
- **Concentration.** Damage to a concentrating creature forces dnd5e's concentration roll against DC 10 or half the damage; a failure (or 0 HP) ends it and the effects the sim applied from it.
- **AI, Priority 5:** a concentrating enemy gets a modest extra when choosing a target (Setup switch, on).
- **AI, Priority 2:** no action rescue into a certain re-down, when the enemies in reach are expected to deal at least twice the HP the heal restores; a bonus-action heal is always allowed (Setup switch, on).
- Check in Forge: see the README, Save ends and Concentration.

## 0.4.1 — 2026-11-03

Registers its own entry with the Ashen Gate | Dock.

- **Added:** when the Dock module is on, this module now registers Battle Sim with it through `ag-dock/1` (label, icon, group, order and who sees it are the same as the Dock's built-in table, so the docks look exactly as before). It registers when the Dock starts and, if the Dock is already running, at ready.
- **Unchanged:** with the Dock missing, off, or on another contract, nothing happens and nothing can throw; the module opens from its own launcher as always. No settings, saved data or windows change.

## 0.4.0 — 2026-11-03

**Conditions and effects.**

- **Effects are applied.** dnd5e does not apply an activity's effects on use, so the sim creates them on the target's test copy from the activity's `effects` links: after a hit, on a failed save for `onSave: false` links, and for rider save activities (no activation) on the same Item. Condition immunities are checked first, there is one stack per source and status, and the report lists applied, refused and ended effects (Results has a Conditions and effects table).
- **Effects end on time.** The sim ends each effect on the right turn edge in its own combat (`targetEnd`, `targetStart`, `sourceEnd`, `sourceStart`, core `turnStart` or `turnEnd`, or rounds), never on the edge it was applied on, and ends a grapple when its grappler is down or incapacitated.
- **Speed fix.** Speed is read from dnd5e's prepared speeds, not the deprecated `movement.walk`. 0 stays 0, so a grappled or restrained creature no longer moves; 30 ft is assumed only when no speed is set, with a note in the report.
- **2024 consequences.** Advantage and Disadvantage are passed into attack rolls from conditions (prone by distance, grappled, restrained, blinded, poisoned, frightened with line of sight, invisible, paralyzed, stunned, unconscious, petrified), automatic critical hits within 5 ft of paralyzed or unconscious targets, automatic failure of Strength and Dexterity saves, petrified creatures make no opportunity attacks, a prone creature stands up for half its speed.
- **Escape.** A held creature with a numeric DC on a check activity of the same Item uses its action to escape (Athletics or Acrobatics) when it has nothing to attack. No structured DC: no guess, and the report says so.
- **AI.** Applied conditions add a modest value (new Setup switch, on), and the odds include Advantage, Disadvantage and automatic failures.
- Not built: repeat saves, "next attack only", can't take Reactions, push and pull, concentration checks on damage.
- Check in Forge: see the README, Conditions and effects.

## 0.3.3 — 2026-11-03

**AI priorities, Robb's approved list.** Every Why starts with its priority number. Each rule has a Setup, Rules switch, on by default, shown in the report's Setup snapshot.

- **Priority 1, survive:** at or below the flee threshold a creature uses a heal on itself first (bonus action, then action) and flees only if still low.
- **Priorities renumbered:** 2 rescue a downed ally, 3 heal an ally below the threshold, 4 stabilize, 5 attack.
- **Priority 4, stabilize:** a creature with no heal of any kind walks next to a dying ally and uses its action on a Wisdom (Medicine) check against DC 10 (core Stabilize action); on a success the ally is stable. Logged as "tries to stabilize".
- **Priority 5, finishing blow:** an enemy the best option is likely to drop (50% or better) is chosen first, the one with the most HP it can still drop, to avoid overkill.
- **Priority 5, Multiattack:** the rest of a Multiattack is not spent on dying targets; a downed enemy gets at most one attack, and the rest go to standing enemies in range (otherwise it stops, with a note).
- **Healer positioning:** a healer with a ranged heal avoids ending its move next to an enemy when the heal still reaches.
- Not built (held): breaking concentration, and not rescuing into a certain re-down.
- Check in Forge: Setup, Rules shows five new switches; run a fight with a low-HP healer, a dying ally and a Multiattack monster and read the Why lines.

## 0.3.2 — 2026-11-03

**Legendary actions.**

- A creature with legendary action points (dnd5e `system.resources.legact`) uses structured legendary activities (attack, save, damage, heal; cost from the activity's activation value) at the end of another creature's turn. The AI scores each option like a normal action, within the points it has left, and uses the best one at the end of any other creature's turn (allies included, never its own) when it is worth at least the new Setup percentage of its normal action (default 50%). In the last window of the round any useful option is used, so points are not wasted.
- One option at a time. Not while down or incapacitated. Points come back at the start of its own turn; dnd5e spends them when the activity is used.
- The log reads "Legendary action (N of M points left): …" with a Why, and the full report lists each legendary option's cost.
- Text-only legendary actions, Utility legendary activities and lair actions stay in the Skipped actions table.
- Check in Forge: run a fight with a creature that has legendary action points and a structured legendary Attack; after each enemy turn the report shows a legendary line, and its points come back on its own turn.

## 0.3.1 — 2026-11-03

**Rescues come first, and a downed creature is not attacked by accident.**

- **Priorities, in order, shown in every Why:** 1. rescue a downed ally (0 HP, dying or stable) with a heal that reaches them; 2. heal an ally below the threshold; 3. attack or use the best offence.
- **Rescue.** A heal is worth what it restores plus the ally's own damage per round times the new Setup rule **Rescue look-ahead** (default 2 rounds), so a cheap heal beats an attack. A bonus-action heal (Healing Word style) is always taken for a downed ally in range and goes before the action, which stays free. An action heal is taken when it is worth at least the best attack. Heals off (threshold 0) turns rescues off too.
- **2024 spell restriction.** A spell of level 1 or higher cast with the action or the bonus action leaves only cantrips and non-spell options for the other.
- **Downed enemies at 0 HP** (per side or creature): Never, Only when nothing else is in reach (default), Always. Before this, enemies never attacked downed creatures.
- Check in Forge: drop a PC to 0 HP in a fight with a cleric that has Healing Word; the log shows "Priority 1 (rescue a downed ally) … as a bonus action, keeping the action free".

## 0.3.0 — 2026-11-03

**Sides by disposition, side banners in Results, a live Combatants panel, death saves per side, and a full report to copy.**

- **Sides setup.** A table in Setup → Sides maps each token disposition (Hostile, Neutral, Friendly, Secret) to a side or to Sits out. New setups default to Friendly = A and Hostile = B; setups saved earlier keep their explicit choices only, so existing runs behave the same. Each creature can follow its disposition (the default), sit out, or have its own side. Up to four sides with editable names; every other side is an enemy (three-way fights work), friendly-fire and area rules use sides, and the last side standing wins (several standing at the round limit is a draw).
- **Results banners.** One banner per side in a fixed colour from the kit's tokens, with the name and a text status (Winner, Defeated, Fled, Draw, Stopped), standing, damage dealt and taken, kills, rounds survived, first to fall, most damage, and a health bar per creature. The winner comes first. Copy summary matches.
- **Combatants panel** on the Run tab: portrait, side, state, health bar with numbers and a word, AC, initiative, conditions, concentration, and death saves while dying; grouped by side, ordered by roster or initiative; updated per action, or once per round on Instant. New Setup rule (on): health bars on the tokens of the test copy only.
- **Death saves per side** (Setup → Sides): Automatic (player characters and NPCs marked important make death saves; other NPCs die at 0 HP), Always, or Never. 2024 rules: unconscious at 0 HP, one roll per turn, three successes Stable, three failures Dead, natural 20 back at 1 HP, natural 1 two failures; damage at 0 HP is a failure (two for a critical hit); damage of at least the maximum HP at 0, or left over when dropping to 0, kills. Dnd5e rolls and counts the saves; Battle Sim adds the damage rules, which dnd5e does not automate. Stable and dying creatures show in the panel and banners.
- **Multiattack data check.** Any creature with a Multiattack or Extra Attack feature that has no valid `multiattack` flag, or names attacks it does not have, is reported as "Needs Multiattack data": a warning in Setup → Creatures, a line at the top of Results, in Copy summary and in the full report, and in the Skipped actions reasons. The new read-only `api.checkRoster(sceneOrActors)` returns the same rows for other modules. Nothing is written and no attacks are guessed from text.
- **Full report.** Results has Copy full report and Download report: versions, Setup snapshot, roster (actions read, with expected values, and skipped features with reasons), results, and the whole running log with every Why. If the clipboard refuses, the text appears in a box to select.
- Check in Forge: set Friendly and Hostile to different sides in Setup → Sides, run a fight with the Run tab open, watch the Combatants panel; open Results for the banners; try Copy full report.

## 0.2.1 — 2026-11-03

**Multiattack in any combination, a friendlier friendly-fire rule, Legendary Resistance, and healing features.**

- **Checked dnd5e 6.0.6 for structured data.** Multiattack and Extra Attack are text only in dnd5e (no activity type, no field). Legendary Resistance is structured (`system.resources.legres`), so Battle Sim uses it. The module's own flags stay under `flags.ashen-gate-battle-sim` and are documented in the README as a public contract.
- **"X or Y in any combination".** A Multiattack entry can be `{"any": [names], "count": n}` (or `"*"` for any of the creature's attacks). Every combination is considered (capped, pure choices first) and the one with the most expected damage is used.
- **Friendly fire.** The on/off rule gains an **Ally damage weight** (default 1) and a **Margin** (default 20%): an area that also catches allies is chosen only when enemy damage minus ally damage × weight beats the best ally-free area by the margin. Off ignores allies when choosing.
- **Legendary Resistance.** New Setup rule (on): a failed save of a creature with Legendary Resistance left (dnd5e's `legres`, or a limited-use feature of that name) becomes a success and spends one use; the running report says so.
- **Healing features.** A Heal activity on a bonus action (Second Wind and similar) is used when the creature is at or below its heal threshold, as dnd5e's uses allow. Utility activities have no structured effect and are listed under Skipped actions with the fix. `scripts/battle-sim-multiattack-flags.mjs` now also writes the any-combination flag and turns "regains 8 (1d10 + 3) Hit Points" utility features into Heal activities in a pack.
- **The chat summary** (Copy summary, Post summary to chat) now includes the Skipped actions table (reason, count, creatures) and the Writes to real actors list, not just a count.
- **Speeds now differ.** Watch: animation, panning (if on) and a pause of about 0.7 s per action. Fast: no animation or panning and about 0.15 s per action. Instant: no animation, panning or pauses, and the running report redraws once per round and at the end. Help says exactly this.
- Conditions and effects from hits and failed saves, and concentration saves, come next (0.2.2).
- Check in Forge: a boss with Legendary Resistance fails a save and the line reads "Legendary Resistance spent"; set the flag on a Multiattack with an `any` entry and watch it pick a weapon per attack.

## 0.2.0 — 2026-11-03

**Fights look like fights: Multiattack, area abilities and a Skipped actions table.**

- **Multiattack and Extra Attack.** A creature whose Multiattack feature carries structured data (`flags.ashen-gate-battle-sim.multiattack`, format in the README) makes those attacks in one action. Each attack picks its own target from what is in range at that moment, and the AI weighs the whole sequence by expected damage. Most monsters only have Multiattack as text, and the module does not read text: those features are listed under Skipped actions with the reason, and `node scripts/battle-sim-multiattack-flags.mjs` fills the flag into a pack for the plain sentences.
- **Area and save abilities.** Save and damage features with an area (sphere, radius, cylinder, cube, square, cone, line) hit everyone in it: one damage roll, a saving throw per creature, half damage on a success when the feature says so. The AI picks where to aim for the most expected damage on enemies. New Setup rule **Avoid hitting allies with area effects** (on): allies in the area count against it. Single-target saves are unchanged.
- **Recharge.** Recharge abilities are unavailable until dnd5e recharges them at the start of the creature's turn; a note appears if dnd5e's Auto recharge setting is off.
- **Skipped actions table** in Results: each reason, how many times, and which creatures. Reasons are more specific (reactions, legendary actions, lair actions, utility features such as Second Wind, unsupported area shapes).
- Action economy is unchanged: movement (with Dash), one action (a Multiattack is the action), one bonus action, and one reaction per round for opportunity attacks.
- Not in this version: conditions and effects from hits and failed saves, concentration saves, Disengage, kiting, fleeing to an edge, reactions beyond opportunity attacks, legendary actions, summons, utility features, cover and difficult terrain.
- Check in Forge: run a fight with a creature that has Multiattack data and one with a cone or sphere ability; see the Multiattack lines in the running report, the saves for each creature in the area, and the Skipped actions table in Results.

## 0.1.4 — 2026-11-03

**Guard diagnostics, and other modules' flag writes no longer end a run.** In a world with other combat and targeting modules, those modules reacted to the sim's combat and tried to write to real actors; the guard stopped the run five times and blamed concentration.

- Every blocked write now says what was about to change: the real actor, the changed paths, the module namespaces in flag keys, the step the sim was in (preparing the copies, rolling initiative, starting the combat, the next turn, using a feature, moving, ...), the creature acting, and any originating module ids found in the call stack or write options. The notification is short; the running report and the console have the full text. One entry per actor and set of paths, with a count.
- **Writes to real actors** appears in Results with everything blocked or allowed during the run, even when the run was stopped.
- Writes are classified: system data, items and effects on a real actor are always blocked and stop the run. A write that touches only flags of namespaces other than Ashen Gate, dnd5e and core is cancelled and listed, and the run goes on.
- New Setup rule **Allow other modules' flag writes on real actors during a run** (off by default). On: only those third-party flag writes are let through, each listed as Allowed. Nothing else is ever allowed. No module names are built into the logic.
- The sim no longer targets tokens unless sim chat cards are on: dnd5e takes the target's AC from the roll config, so targeting only mattered for the chat card. This leaves your own targets alone and keeps targeting helpers out of the run.
- Run tab and Help now say other installed modules may react to the sim's combat (movement restrictions, targeting helpers) and where to see what they did.
- Check in Forge: run the same sim again. Results lists "Writes to real actors" with the exact module namespace and paths.
- Follow-up, not built: running without a Foundry Combat document (see the pull request for what that would gain and lose).

## 0.1.3 — 2026-11-03

**Fix: a creature that was concentrating in your live game no longer stops a run.** An unlinked token inherits its real actor's effects, including a running concentration whose links point at effects on real actors (for example Bless on another character). When the sim creature lost concentration, dnd5e tried to delete those real effects; the write guard rightly cancelled it, but that ended the run.

- Every sim token's copy is now self-contained: effects that reach outside it (concentration and its dependents, effects that came from another creature) are ended on the token's own copy only, after their links are cleared so nothing cascades. Purely local effects stay. Real actors are never written.
- This happens when a test copy is made, a scene is marked, a scene is reset, a creature is added, and again at the start of every run. What was ended is shown as a note, for example "Ended Concentrating: Bless on Cleric in the copy".
- The guard is unchanged, but its stop notice now names the creature that was acting and the likely cause.
- After a run, Battle Sim compares every real actor with how it was before and, if anything differs, adds a note and a console warning naming the actor and the field.
- API: `markScene`, `resetScene` and `addCreature` now resolve objects with a `notes` list (`{scene, notes}`, `{…plan, notes}`, `{tokens, notes}`); `makeTestCopy` adds `notes` too.
- Check in Forge: have one PC concentrate on Bless on another PC, make a test copy, run the fight to the end. The notes mention the ended concentration, the run finishes, and the real Bless on the other PC is still there.

## 0.1.2 — 2026-11-03

**Fix: a run now finishes.** At the end of a fight Battle Sim called Foundry's Combat#endCombat, which in V14 opens an "End Combat?" dialog and waits for an answer, so the run never completed, the report was not saved and the sim combat stayed behind. It now deletes the sim's own combat directly, with no dialog. The report is saved before any cleanup, and a cleanup failure no longer stops a run from finishing.

- Nothing else in a run opens a dialog (initiative, turns, start, rests and rolls were checked against the V14 and dnd5e source).
- Docs: `api.makeTestCopy(scene)` resolves `{scene, skippedTokens}`.
- Check in Forge: run a fight to the end. The Results tab opens by itself, the Run tab shows Finished, no dialog appears, and `game.combats` has no combat left for the sim scene.

## 0.1.1 — 2026-11-03

Docs only, no behaviour change. The README and a code comment now call the Utilities panel that Battle Sim keeps out of the way by its new name, **Combat Rolls** (Utilities 0.44.0).

## 0.1.0 — 2026-11-03

**Ashen Gate | Battle Sim (GM only).** Plays out a fight on a sim scene with real dnd5e rolls, shows every action in a running report while the tokens move and act on the scene, and ends with a results report. Open it from **Scenes sidebar → Battle Sim**.

- **Sim scenes only.** Setup → Scene offers **Make a test copy of this scene…** (a hidden "[Sim] name" duplicate with unlinked copies of the tokens; the original is never changed) and **Mark this scene as a sim scene…** (a scene you built for it). **Save baseline…**, **Reset scene…**, **Discard test scene…** and **Unmark scene…** are confirmed. Linked tokens and tokens without an actor are refused with a message; nothing is repaired.
- **Real actors are never written to.** Creatures are unlinked tokens, so changes land on the token. A write guard cancels any change to a real actor or another scene while the sim works, and stops the run.
- **Setup.** Put tokens on up to four sides, set parameters per side and per creature (who it attacks, stance, melee or ranged, leveled spells, heal threshold, flee threshold), and set rules: start at full HP and resources (on), ambush (the second side is surprised, through dnd5e's Surprised condition), fled creatures count as defeated (on), round limit (30, a draw), sim chat cards (off), pan to the active creature.
- **Run.** Watch (animated, short pauses), Fast and Instant; Pause, Step and Stop. A scrolling running report lists each move, attack, save, heal and fall, each with a collapsed "Why".
- **Results.** Winner, rounds, first to fall, damage dealt and taken, hits, misses, critical hits, healing and kills per creature, a round timeline, and **Post summary to chat (GM only)…**.
- Not in this version: batch runs, legendary and lair actions, summons, Multiattack, area effects (an area spell hits only the chosen creature), conditions applied by spells, concentration checks, difficult terrain, cover, hex and gridless grids. Skipped features are listed in the running report.
- API: `game.modules.get('ashen-gate-battle-sim').api` (every call is GM only).
- Check in Forge: see the module README, "Check it in Forge".
