# Ashen Gate | Battle Sim

Module ID `ashen-gate-battle-sim` · Foundry V14 · dnd5e 6 (2024 rules). GM only. Open it from **Scenes sidebar → Battle Sim**.

Battle Sim plays a fight out on a **sim scene** with real dnd5e rolls. Tokens move and act on the scene while the **Run** tab lists every action; **Results** shows a report afterwards. Real actors and your live scenes are never changed.

## How it keeps your game safe

- A run happens only on a sim scene: a hidden **test copy** of a scene ("Make a test copy of this scene…") or a scene you **mark** ("Mark this scene as a sim scene…"). It is refused on the active scene, on a scene players are viewing, on a scene with a combat the sim did not make, and when a token is linked to its actor or has no actor. Bad data is reported, never repaired.
- Creatures are **unlinked tokens**, so damage, spent slots and conditions land on the token (its ActorDelta) and disappear when it is deleted.
- While the sim works, a **write guard** cancels any change to a real actor or to another scene and stops the run.
- Dialogs never open: every activity use and roll passes `configure: false` and the `agPanel` marker, so the Utilities Combat Rolls panel stays out of the way.
- Sim chat cards are off by default. Turn them on in Setup → Rules and they are GM whispers.

## Tabs

- **Setup**: Scene (copy, mark, baseline, reset), Sides (the disposition-to-side table, side names, death saves, defaults), Creatures (follow the disposition, pick a side or sit out, per-creature overrides, Add creature…), Rules, Appearance (see below).
- **Run**: a view switch (**Ladder**, **Armies**, **Table**) and a speed switch (**1x**, **3x**, **10x**, **Instant**), both kept per user on this device and changeable mid-fight, then Pause, Step and Stop. Every view has the round, whose turn it is, a Now acting / Last action strip, each creature's hit points, AC, initiative and conditions as text, and an objectives row. The running log is at the bottom, latest first, and collapses (**Hide log** / **Show log**); open "Why" on a line to see the choice.
- **Results**: a banner per side (winner first), the per-creature tables, Skipped actions, Writes to real actors, **Copy summary**, **Copy full report**, **Download report**, **Post summary to chat (GM only)…**.

## The Battle Ledger look

Battle Sim has its own optional look: warm parchment (light) or leather and slate (dark), EB Garamond headings and Lato body text, heraldic side colours with a crest for each side, a pennant tile per side on the Run tab, and a Results page that opens with a verdict and the **Match MVP** (the creature that dealt the most damage), then one banner and stat table per side, winner first. Every status, side, objective and result carries a word next to its icon, so colour is never the only signal. It changes how things look only; nothing about a run changes.

It shows when **both** are true: General Manager is not installed or is on its default skin (Manager writes `data-ag-skin` on `<html>`; any other Manager skin wins, and Battle Sim follows the change at once), and **Setup → Appearance → Use the default look** is off. That setting is per device and applies immediately. The status line under it says what is showing and why. Without General Manager the window simply shows the look (or the shared Ashen Gate look when the setting is on).

**Module looks (General Manager).** Battle Sim declares this look to General Manager (`flags.ashen-gate.appearance.ownLook` in `module.json`, contract `ag-appearance/1`), so it is listed under **My Appearance > Module looks** as **Use the Battle Ledger look**, next to the other looks. The switch is the same per-device choice as Use the default look, turned the other way round: ticking it turns Use the default look off, and either place updates an open Battle Sim window at once. Battle Sim exposes `game.modules.get('ashen-gate-battle-sim').api.appearanceLook` (`contract: 'ag-appearance-look/1'`, `isOn()`, `wants()`, `setOn(bool)`): `wants()` is the choice, `isOn()` is whether the look is actually showing (it yields to any Manager skin other than Standard). It touches only Battle Sim's own setting and never needs Manager, so without Manager the setting under Setup > Appearance works as before.

Files: `styles/battle-sim-skin.css` (every rule scoped to the attribute `data-bsim-skin="ledger"`), `styles/fonts/` (three Latin subsets, SIL Open Font License texts beside them). This is the one documented exception to "modules ship no skin" (CLAUDE.md, docs/ui-ux-guidelines.md section 13).

## Legendary actions

A creature with `system.resources.legact` points uses structured legendary activities (attack, save, damage, heal; cost = the activity's activation value) at the end of any other creature's turn, allies included but never its own, when the best option is worth at least **Legendary actions: use when worth at least (% of a normal action)** (Setup → Rules, default 50%) of its best normal action, and any useful option in the last window of the round, so points are not wasted. One option at a time; not when down or incapacitated; points refill at the start of its own turn. dnd5e takes the points when the activity is used. Text-only and Utility legendary actions and lair actions are listed under Skipped actions.

## Priorities, rescues and downed creatures

Each turn a creature works down: 1. survive: a creature at or below its flee threshold heals itself before fleeing, 2. rescue a downed ally with a heal in reach (worth the heal plus the ally's damage per round times the **Rescue look-ahead**, default 2 rounds; a bonus-action heal is always used and goes first), 3. heal an ally below the heal threshold, 4. stabilize a dying ally (Wisdom (Medicine) DC 10, the action) when the creature has no heal at all, 5. attack or use the best offence, preferring a likely finishing blow and not spending the rest of a Multiattack on dying targets. Healers with a ranged heal avoid ending a move next to an enemy. Each of these has a switch in Setup → Rules (default on), grouped under its priority number. A group opens by itself when one of its switches differs from the default, and the window remembers which groups you opened or closed. **Do not rescue into a certain re-down** (Priority 2): an action heal on a downed ally is skipped when the enemies in reach are expected to deal at least twice the HP the heal restores this round (a bonus-action heal is always allowed); the Why of the action taken instead says so. **Go for a concentrating enemy** (Priority 5): a concentrating enemy gets a modest extra (its chance to fail the Constitution save, times half the damage) when choosing a target. The Why of every action says which priority it used. A spell of level 1 or higher cast as the action or the bonus action leaves only cantrips and non-spell options for the other (2024 rule). **Downed enemies at 0 HP** (per side or creature): Never, Only when nothing else is in reach (default), Always.

## Team objectives

Each side has an **Objective** in Setup → Sides. The default, **Defeat the other side**, is the fight as it has always been. A fight also still ends when only one side is left standing, whatever the objectives.

- **Protect a creature**: the side loses the moment the chosen creature is at 0 HP (down, stable or dead), and wins by surviving the chosen number of rounds. Guards stand within 10 ft of it on the side of the nearest enemy, healers heal it first, and enemies favour it as a target.
- **Rescue and escape**: the captive starts restrained. The nearest ally goes next to it and spends an action to free it. Then the captive plus the chosen number of other creatures of the side must be at the exit.
- **Assassinate a target**: the side wins the moment the chosen creature of another side is down. The side favours it when choosing who to attack and where to move.
- **Hold out**: the side wins when the chosen number of rounds end with a creature of the side standing. The other side wins by clearing it first. Its creatures hold their positions and let the enemy come.
- **Hold the point**: the side wins when a creature of the side is inside the marked area at the end of each of the chosen number of rounds in a row. A round without one starts the count again.
- **Break through and escape**: the side wins when the chosen number of its creatures are at the exit.

The exit and the point are **marker tokens**: put a token on the scene, set it to Sits out on the Creatures tab, and choose it here. A creature counts as at the marker when it is within the radius set for that objective (default 10 ft for an exit, 15 ft for a point), measured the way the sim measures everything else: whole squares between the two footprints, so a creature next to the marker is 5 ft away and one standing on it is 0 ft. Markers never block movement. Each objective has a **Weight the AI toward this objective** switch (default on); with it off, the objective is still scored but the creatures act as usual. Missing choices (no creature, no marker, a marker that is fighting, more creatures required than the side has, more rounds than the round limit) are refused in Setup with a plain message, never guessed. The Results banner says why the side won or lost, and Results lists how each objective stood at the end of every round.

## Sides, dispositions and death saves

Setup → Sides maps each token disposition to a side (up to four, named by you) or to Sits out; the default is Friendly = Side A, Hostile = Side B, Neutral and Secret sit out. A creature can override that on the Creatures tab. Every other side is an enemy. Each side has **This side makes death saves**: Automatic (characters and NPCs with `system.traits.important` do, other NPCs die at 0 HP), Always, or Never. Dnd5e rolls the saves; Battle Sim applies the 2024 damage rules that dnd5e does not automate (a failure for damage at 0 HP, two for a critical hit, and death from damage of at least the maximum HP).

## Data formats Battle Sim reads (public contract)

Battle Sim reads structured fields only and does not scrape descriptions. Where dnd5e 6.0.6 has no structured field, the module defines a flag under its own id, `flags.ashen-gate-battle-sim`, because Foundry requires flags to live under a module id. These formats are a documented contract: any module (General Manager, an importer) may write them, and Battle Sim has no dependency on any Ashen Gate module.

What dnd5e 6.0.6 has, checked in its source: **Multiattack and Extra Attack are text only** (class feature `identifier: extra-attack`, no activities; the only "multiattack" in the system is a feature subtype label). There is no activity type for them (the types are attack, cast, check, damage, enchant, forward, heal, save, summon, teleport, transform and utility), and `forward` only points at another activity of the same item. **Legendary Resistance is structured**: `system.resources.legres` (`max`, `spent`, derived `value`) on NPCs, and Battle Sim uses it. Legendary actions have `system.resources.legact` and the `legendary` activation type; they are not used yet.

### Multiattack: `flags.ashen-gate-battle-sim.multiattack` on the Multiattack or Extra Attack feature

```json
{"options": [
  [{"attack": "Bite", "count": 1}, {"attack": "Claw", "count": 2}],
  [{"any": ["Greatsword", "Heavy Crossbow"], "count": 2}],
  [{"any": "*", "count": 2}]
]}
```

Each inner list is one way to spend the action, in order. `{"attack": "Bite", "count": 2}` is two attacks with the feature named Bite on the same creature. `{"any": [names], "count": 2}` is two attacks, each with either weapon, in any combination; `"*"` means any of the creature's own attacks (up to the six strongest). `count` is 1 to 6; names ignore case. Battle Sim tries every combination (capped at 32 per entry and 64 per Multiattack, pure choices first) and picks the one with the most expected damage **among the parts that can reach the target from where the creature will stand** (a part out of reach is worth nothing, since the sim loses it). If a melee variant is at least 20% better but the target is just beyond reach, the creature first walks (normal movement) to the nearest cell where it can use it; a creature on Hold, holding out or at Speed 0 stays and uses the variant that reaches. Without the flag the feature is listed under Skipped actions ("no structured Multiattack data") and the creature makes one attack per action. Fix it in the record, not in the module.

`node scripts/battle-sim-multiattack-flags.mjs <pack.json> [--write out.json]` writes the flag for sentences like "makes two Bite attacks", "makes two Greatsword or Heavy Crossbow attacks" and "makes two attacks, using X or Y in any combination", and lists the ones it cannot read.

### Checking the data: `api.checkRoster(sceneOrActors)`

Read-only and GM only. Pass a Scene (its tokens' actors), an Actor, or a list or collection of actors or tokens. It returns rows `{creature, feature, problem, hint}` for every feature named Multiattack, Multi-attack or Extra Attack (or with `system.identifier` `multiattack` or `extra-attack`) that lacks valid `multiattack` data or names an attack the creature does not have. Other modules can feature-detect it, for example a pre-session check that lists actors missing the data. It never writes and never guesses attacks from descriptions.

### Healing features: use a Heal activity

A Utility activity with no linked effect has nothing to apply. A feature such as Second Wind that restores hit points should be a **Heal** activity with its healing formula; Battle Sim then uses it like any heal, at the bonus action or action it declares, when a creature is at or below its heal threshold (Setup → Sides or the creature's overrides), and only while dnd5e's uses allow. The same script turns utility features whose sentence reads "regains 8 (1d10 + 3) Hit Points" into Heal activities. Utility activities that are left are listed under Skipped actions.

### Helpful effects: Utility and Enchant activities with effects (the generic effect rule)

A Utility or Enchant activity (action or bonus action) that links ActiveEffects is used on the creature itself or an ally in range when it is worth it. The sim reads only what the effect data says: a formula added to attack rolls or damage rolls (`system.rolls.attack.<kind>.bonus`, `system.rolls.damage.<kind>.bonus`, and the older `system.bonuses.<kind>.attack` or `.damage`), advantage on attack rolls (`system.rolls.attack.<kind>.mode` = 1), an Armor Class bonus (`system.attributes.ac.bonus`), the invisible status, and for an Enchant activity a weapon's `system.magicalBonus`. Its value is the expected damage gained over up to three rounds, and it is used when that is at least the best attack in the same slot (a bonus action needs only a small value). The effect is created on the sim copy by the same engine as conditions, and uses, spell slots and the action or bonus action are spent through dnd5e. It is not used while the creature is concentrating on something else, and not again on a target that already has it from the same creature. Changes the sim cannot read are listed as not counted; an activity with no readable change is skipped with the reason "effect cannot be valued". The Setup switch is Rules, Priority 5, "Use helpful effects".

### Combat features: reactions, survive at 1 HP, Sneak Attack, Action Surge, Cunning Action

Each feature is read in this order: the flag under `flags.ashen-gate-battle-sim` (plain property read; an invalid flag is ignored, listed as "Needs data" and fatal in the content validator), then dnd5e's own structure on the item (for imported player characters that carry no flags). A name is never enough, and a feature whose structure does not say what it does is not read: it needs the flag.

| Feature | Flag (on the feature Item) | Read from dnd5e data when there is no flag |
|---|---|---|
| Shield style reaction | `reaction`: `{"trigger": "attackHitSelf", "attackKind": "any", "effect": {"kind": "acBonus", "value": 5}}` | a reaction activity whose linked effect adds `system.attributes.ac.bonus` |
| Absorb Elements style | `reaction` with `"effect": {"kind": "halveDamage"}` | a reaction activity whose linked effect adds `system.traits.dr.value` (the listed types are the ones halved) |
| Parry style | `reaction` with `"effect": {"kind": "reduceDamage", "formula": "1d8 + 3"}` | not readable from data: flag needed |
| Relentless Endurance | `onDefeat`: `{"trigger": "wouldReachZero", "kind": "surviveAt", "setHp": 1}` (optional `maxDamage` 1 to 100) | dnd5e identifier `relentless-endurance` and limited `uses` |
| Sneak Attack | `sneakAttack`: `{}` or `{"activity": "<damage activity id>"}` | identifier `sneak-attack` and a damage activity (its formula is the extra damage) |
| Action Surge | `extraAction`: `{"count": 1}` | identifier `action-surge`, limited `uses` and an activity |
| Cunning Action | `bonusMove`: `{"dash": true, "disengage": true}` (`hide` is accepted and not simulated) | identifier `cunning-action` and an activity that takes a bonus action |

- **Reactions** (attack hits only): once a round, the pool the opportunity attacks use. An AC bonus is used only when it turns the hit into a miss (never against a natural 20). Halving or reducing damage is used when it saves a quarter of the creature's current hit points or keeps it from dropping to 0. Spell slots and uses are spent through dnd5e; linked effects are created by the effects engine. Draft kinds `redirectAttack`, `moveSelf` and `text` validate and are not simulated.
- **`onDefeat` kind `burst` (trigger `reachesZero`)** is accepted as valid data by the validator and the flag reader, but it is **not simulated**: only `surviveAt` acts in a run. A feature with a burst flag does nothing when its holder drops.
- **Survive at 1 HP**: damage that would take the creature to 0 HP leaves it at 1 HP, once (the item's uses; an item without uses once per run), unless the damage is over `maxDamage` or, with no `maxDamage`, kills outright (what is left after 0 HP is at least the hit point maximum).
- **Sneak Attack**: once a turn, on a hit with a finesse or ranged weapon, with advantage or an ally of the attacker within 5 ft of the target, and without disadvantage. The AI counts it when choosing targets and cells.
- **Action Surge**: after an attack action, one more action when it has something worth doing.
- **Cunning Action**: Dash with the bonus action when the target can only be reached by Dashing (the action stays free); Disengage with the bonus action when leaving reach would provoke opportunity attacks.
- Setup switches (all on): Priority 1 "Use a defensive reaction", Priority 5 "Count Sneak Attack", "Use an extra action", "Use Dash and Disengage as bonus actions".

### Skipped actions and non-combat features

Every skipped action is labelled in the running report and in Results: **Not a combat action** (cantrips such as Light, Mending, Prestidigitation, Guidance, Mage Hand, Minor Illusion; detection and disguise spells; and anything with an activation time of a minute or longer), **Nothing to apply** (a Utility activity with no linked effect), **Effect cannot be valued**, **Not supported in this version**, and **Needs data**.

### Areas: dnd5e's own template fields

A save or damage activity gets an area from `target.template.type` (sphere, radius, cylinder, cube, square, cone, line) and `target.template.size`. Records whose area is only in the description have no area as far as Battle Sim is concerned.

### Legendary Resistance

Battle Sim uses `system.resources.legres` when `max` is above 0, otherwise a feature named "Legendary Resistance" with limited uses. With **Spend Legendary Resistance on failed saves** on (Setup → Rules), a failed save of a creature with one left becomes a success and one use is spent, as dnd5e's own Legendary Resistance rule does.

## Conditions and effects

dnd5e does not apply an activity's effects when it is used (the chat card's Apply button does), so Battle Sim does it on the target's **sim copy only**. The data it reads is dnd5e's own, nothing new:

- An activity's `effects: [{_id}]` links an effect on the same Item. After a **hit** (attack activity) or on a **failed save** (a link with `onSave: false`; a link without it applies either way) the effect is copied onto the target. A **save activity with no activation** on the same Item that has `effects` is a rider of the attack ("or have the Prone condition"): after a hit the target rolls it and takes the effect only on a failure.
- The target's **condition immunities** (`system.traits.ci`) are checked here, because dnd5e does not check them for activity effects. A fully immune target gets nothing and the report says why; a partly immune effect keeps its other statuses. One stack per source and status set: a second application renews the first.
- **Ending:** the effect's `duration.expiry` (`targetEnd`, `targetStart`, `sourceEnd`, `sourceStart`, or core `turnStart`/`turnEnd`) or a rounds/minutes duration. Battle Sim ends the effect itself on the right turn edge in its own combat and never on the edge it was applied on. A grapple also ends when the grappler is down, dead or incapacitated. Effects without a duration last the fight. Not supported: repeat saves ("save ends"), "the next attack roll only", "can't take Reactions", push and pull. Those stay text.
- **Escape:** a grappled or restrained creature escapes with its action (the better of Athletics and Acrobatics) when it has nothing to attack, against the numeric DC of a **check activity with no activation on the same Item** (`check.dc.formula`). Without that structured DC the creature does not guess, and the report says it cannot try.
- **2024 consequences on rolls:** Advantage is passed to the attack roll against blinded, restrained, paralyzed, stunned, unconscious and petrified targets, prone targets within 5 ft, and from invisible attackers; Disadvantage on blinded, poisoned, restrained and prone attackers, frightened attackers who can see the source, grappled attackers aimed at anyone but their grappler, ranged or distant attacks on prone targets, and invisible targets. They cancel when both apply. A hit within 5 ft on a paralyzed or unconscious target is a critical hit. Paralyzed, stunned, unconscious and petrified creatures fail Strength and Dexterity saves with no roll. A prone creature stands up first (half its speed). Speed comes from dnd5e's prepared speeds, so a grappled or restrained creature has 0 and does not move; 30 ft is assumed only when no speed is set at all, and the report notes it.
- **AI:** conditions an option applies add a modest, chance-weighted amount (capped at half the option's damage) behind **Count conditions an attack applies when choosing** in Setup → Rules (on by default). Odds include Advantage, Disadvantage and automatic failures.

### Creature data (ag-combat-data/1): `useHint`, `targeting`, `spellPrefs`

All three sit under `flags.ashen-gate-battle-sim`, are read as plain properties (never `getFlag`, which throws when this module is off), and are closed shapes: an unknown key, a bad value or a name that does not exist on the same creature makes the flag invalid. An invalid flag is ignored, listed under **Needs data** with the reason, and never repaired. Combat Rolls reads the same flags for the GM's turn line.

**`useHint`, on the Item that has limited uses or a recharge** (the Item must have `system.uses.max`; dnd5e still decides whether it is available):

```json
{"priority": "save", "minTargets": 2, "hpBelowPct": 50, "roundAtLeast": 2, "note": "Hold for a cluster"}
```

`priority` is `"spend"` (default behaviour, no conditions allowed) or `"save"` (hold until **every** condition given holds). `minTargets` 1 to 6 counts the enemies the ability would hit (ignored for a single-target ability), `hpBelowPct` 1 to 100 is the creature's own HP percentage, `roundAtLeast` 1 to 20, `note` up to 80 characters. A held ability shows `Held: ...` in the Why.

**`targeting`, on the Actor** (the Actor's own flags, `foundry.data.flags` in a content record):

```json
{"order": [{"by": "class", "any": ["cleric", "druid"]}, {"by": "lowestHpPct"}, {"by": "nearest"}], "sticky": false, "avoidDowned": true}
```

`order` has 1 to 4 selectors and must end with `nearest`, `lowestHp`, `lowestHpPct`, `lowestAc` or `highestAc`. Others: `concentrating`, `class` (needs `any`, a list of dnd5e class identifiers such as `cleric`), `notRestrained`, `marked`, `lastAttacker`. A selector that matches some of the legal targets narrows to those; one that matches none is skipped.

- **`marked`** (evaluated since 0.11.0): a target is marked when it carries an ActiveEffect whose origin is an Item owned by **this** creature (`system.origin.activity`, `system.origin.item` or the effect's `origin`) **and** which is linked to this creature's concentration: the effect's `flags.dnd5e.dependentOn` or `system.origin.effect` names one of the creature's active `concentrating` effects, that concentration effect lists it in `flags.dnd5e.dependents`, or it comes from the very Item the concentration is for. Hex, Hunter's Mark and Faerie Fire are examples. An effect the sim itself applied from the creature's concentration spell counts too. No such effect on any legal target: the selector is skipped.
- **`lastAttacker`** (evaluated since 0.11.0): the last creature that damaged this one in the run (damage above 0, from another creature; opportunity attacks and Multiattack parts count, heals and misses do not). The sim records it per creature. Nobody has hurt it yet, or that creature is not a legal target now: the selector is skipped. `sticky` (default false) keeps the previous target while it is legal; `avoidDowned` (default true) skips creatures at 0 HP while anyone else is legal. There is no "healer" field on a player character: the healer rule is the class list above, chosen per creature.

**`spellPrefs`, on the caster's Spellcasting feat:**

```json
{"opener": "control", "prefer": [{"spell": "Hold Person", "when": "opener"}], "avoid": ["Zone of Truth"], "keepConcentration": true}
```

Spells are named by the exact name of a spell Item on the same creature. `prefer` has up to 8 entries in order, `when` is `opener` (the first round), `anytime`, `belowHalf` or `afterRound1`. `keepConcentration` (default true) stops a new concentration spell while the caster concentrates. In the sim the first preferred spell that holds now and can be used wins, even past the "Conserve" spell policy; "Never use leveled spells" still wins. `opener` is evaluated since 0.11.0, in round 1 only. It maps the caster's **spell** options by their dnd5e activity type: `control` is a Save activity whose linked effect applies a condition (its damage, if any, is not the point); `attack` is an Attack or Damage activity, or a Save activity that deals damage and applies no condition; `buff` is a Utility, Enchant or Heal activity (never one aimed at enemies); `summon` is a Summon activity (the sim cannot cast summons yet, so that opener changes nothing). In round 1 an option of that category wins among the usable ones, unless a `prefer` entry with `when: "opener"` is usable (that decides). It never overrides `avoid`, `keepConcentration`, the Setup rule "Never use leveled spells", Conserve (a leveled opener must still be worth over 1.5 times the best free option) or a `useHint` hold. A `buff` opener casts the buff in the creature's action (a heal spell once an ally is hurt enough for the usual heal rule). `avoid` also removes a buff spell now. No option of the category is usable: the usual choice stands.

### Save ends: `flags.ashen-gate-battle-sim.saveEnds` on the Item that carries the effect (public contract)

```json
[{"effect": "<ActiveEffect _id on the same Item>", "ability": "str|dex|con|int|wis|cha", "dc": 14, "timing": "turnEnd"}]
```

For "repeats the save at the end of each of its turns". The effect applied from this Item (see above) carries the save. At the end of each of the **affected creature's own turns** (never the turn it was applied on) it rolls that ability save against `dc` through the sim's save path, so automatic failures (paralyzed, stunned, unconscious, petrified for Strength and Dexterity) and Legendary Resistance apply, and the effect ends on a success. Each roll is a log line with a Why. `timing` must be `"turnEnd"`; `dc` is a number from 1 to 40; each effect id appears once and must exist on the Item. Invalid data is ignored and the log says why; Battle Sim never repairs it. `validSaveEnds(itemOrFlag)` and `saveEndsProblems(itemOrFlag)` (exported from `scripts/foundry-world.mjs` and `scripts/effects.mjs`) are read-only checks, like `validMultiattack`, for a content validator.

## Concentration

When damage hits a creature that is concentrating (dnd5e's `concentrating` status), the sim rolls the actor's own concentration roll (`rollConcentration`, so War Caster and similar bonuses are included) against DC 10 or half the damage, whichever is higher. A failure calls `endConcentration` and removes the effects the sim applied from that creature's concentration activities (`activity.duration.concentration`). Dropping to 0 HP ends it with no roll. The log shows each check.

## Area abilities and save abilities

A save or damage feature with an area (sphere, radius, cylinder, cube, square, cone or line) hits every creature in it: one damage roll, one saving throw per creature, half damage on a success when the feature says so. Cones and lines start at the creature; a sphere with a range is centred on a creature in range. Shapes are measured between cell centres on a square grid (an approximation of Foundry's highlight), walls block the line from the aim point, and cover and difficult terrain are not applied. **Avoid hitting allies with area effects** (Setup → Rules, on by default): an area that also catches allies is chosen only when its score (enemy damage minus ally damage × **Ally damage weight**, default 1) beats the best area that catches no allies by **Margin** (default 20%). Off: allies are ignored when choosing, but still affected. **Never use an area that could drop a nearly-dead ally** (Setup → Rules, on by default, independent of the weight and margin): an area option is excluded when an ally in the area could be reduced to 0 HP by its average damage, judged on a failed save (with no save, on the average damage itself); resistance, half damage on a success and temporary HP are not counted, so the rule errs on the safe side. A placement that catches no such ally is still allowed, and when every placement is excluded the creature uses its best non-area option as usual; the Why says `skips <option>: it could drop <ally> (<HP> HP)`. An ally already at 0 HP and dying also excludes the area (a hit adds a death-save failure) unless **Allow areas to hit downed allies** is on (default off); a stable ally is not counted. Recharge abilities come back through dnd5e's own recharge at the start of the creature's turn; if dnd5e's Auto recharge setting is off, Battle Sim says so in the running report.

## Other modules

The sim creates a real Foundry combat on the sim scene, so other installed modules may react (for example movement restrictions or targeting helpers). A write to a real actor is never let through: it is cancelled and listed under **Writes to real actors** in Results. System data, items and effects stop the run; flag-only writes by another module are listed and the run goes on. Setup → Rules has **Allow other modules' flag writes on real actors during a run** (off by default), which lets only third-party flag writes through and lists each as Allowed.

## API

`api.makeTestCopy(scene)` resolves `{scene, skippedTokens}` (the new test copy, how many actorless tokens were not copied, and `notes` about effects ended on the copies), not a scene. `markScene` resolves `{scene, notes}`, `resetScene` `{…plan, notes}` and `addCreature` `{tokens, notes}`. Every call is GM only.

## Rules calls

- **Surprise**: each side has its own **is surprised** setting in Setup → Sides (none, one or several sides). It uses dnd5e's own Surprised condition. In the 2024 rules data of dnd5e 6.0.6 it gives disadvantage on the initiative roll; the condition is removed once initiative is rolled and nobody's turn is skipped. (With dnd5e's legacy rules setting the condition gives no initiative disadvantage, so the setting has no effect there.) Setups saved with the old Ambush rule keep the same side surprised.
- Fled creatures count as defeated (a Setup rule). The fight ends in a draw at the round limit (30 by default).

## Not in this version

Batch runs, legendary and lair actions, summons, repeat saves and other effect rules dnd5e cannot express, concentration checks, Second Wind and other utility features, reactions other than opportunity attacks, Disengage, kiting, fleeing to a map edge, difficult terrain, cover, hex and gridless grids. Skipped features are listed in the running report and counted by reason in Results → Skipped actions.

## Check it in Forge

**Creature data (0.10.0).** On a **test copy** of a scene, with synthetic creatures only: (1) give a creature with a recharge breath (for example a [TEST] Spitter) the `useHint` `{"priority": "save", "roundAtLeast": 2}` on that Item (set it with the content pack, or with a macro: `item.update({"flags.ashen-gate-battle-sim.useHint": {...}})`) and run: in round 1 the log says the creature held the breath back, from round 2 it uses it. (2) Put `targeting` `{"order": [{"by": "class", "any": ["cleric", "druid"]}, {"by": "nearest"}]}` on an enemy Actor (`actor.update({"flags.ashen-gate-battle-sim.targeting": {...}})`) with a Cleric among the player characters in reach: the Why reads "targets <Cleric>: cleric or druid (its targeting data)". (3) Put `spellPrefs` on a caster's Spellcasting feat and run: an avoided spell is never cast and a preferred spell opens the fight. (4) Break one flag on purpose (a class `healer`): it shows under Needs data with the reason and the creature behaves as before.

**The Run views and speeds (0.9.0).** Run a fight in each of **Ladder**, **Armies** and **Table**. Switch view in the middle of the fight: the fight does not pause and your scroll positions stay. Try 1x, 3x, 10x and Instant (Instant draws once at the end, and Stop still works), then look at Results. Hide and show the log; close and reopen the window and check the view, speed and log choice were remembered. Narrow the window to phone width: nothing scrolls sideways and the controls wrap. Tick Setup → Appearance → **Use the default look** on and off (Table is slate and brass only in the Battle Ledger look), and check Foundry's light and dark colour schemes.

**Fixes in 0.8.1.** Run the same scene again and check: (1) a creature dropped to 0 HP is marked dead once, and if a status write ever fails the log shows a "Problem:" line and the run goes on; (2) a run stopped by a problem says "Stopped by a problem" in Results, never Draw; (3) a weapon attack's average damage in the roster now includes the ability modifier and magical bonus; (4) Magic Missile style spells roll one set of damage per dart (the activity's target count); (5) a Multiattack that names a Javelin used as both melee and ranged can use either; (6) a stopped move names a reason and counts the cells it really moved; (7) a hit that the target's Shield-type reaction turns into a miss reads "hit, but ... reaction turns it into a miss".

**The Battle Ledger look (0.8.0).** Open Battle Sim: with General Manager on its default skin (or not installed) the window is parchment-toned with EB Garamond headings. Setup → **Appearance**: tick **Use the default look** and the window changes to the shared look at once; untick to bring it back. In General Manager pick another skin (for example Stone Tablet): Battle Sim follows it and the Appearance status line says so; set Manager back to its default skin and the Battle Ledger look returns. Run a fight: the Run views update; Results opens with the verdict and Match MVP. Switch Foundry to light and to dark (Configure Settings → Core → Color Scheme) and check both.

**The fight itself.**

1. Install or update **Ashen Gate | Battle Sim**, enable it in your world, and open the Scenes sidebar: a **Battle Sim** button appears for the GM only.
2. View a live scene that has a few tokens. Open Battle Sim → Setup → Scene → **Make a test copy of this scene…**. You land on "[Sim] name"; the original is unchanged.
3. Setup → Creatures: put tokens on a side (the Sides table already maps token dispositions: Friendly is Side A, Hostile is Side B) or let them sit out. Use **Add creature…** for an actor that has no token.
4. Run → **Run simulation**. At 1x the tokens walk and act; the log fills in. Try Pause, Step, Stop and each speed.
5. Results: read the report, then **Post summary to chat (GM only)…** (players see nothing).
6. Confirm the real actors are unchanged (HP, slots), and that the test copy has the damage. **Reset scene…** brings the tokens back; **Discard test scene…** deletes the copy.
