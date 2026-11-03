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

- **Setup**: Scene (copy, mark, baseline, reset), Sides (names, defaults), Creatures (side per token, per-creature overrides, Add creature…), Rules.
- **Run**: speed (Watch, Fast, Instant), Pause, Step, Stop, and the running report. Open "Why" on a line to see the choice.
- **Results**: the report, **Copy summary**, **Post summary to chat (GM only)…**.

## Multiattack data

Multiattack is text on most monsters, and Battle Sim does not read text. A creature makes several attacks in one action only when its Multiattack (or Extra Attack) feature carries this structured flag, `flags.ashen-gate-battle-sim.multiattack`:

```json
{"options": [[{"attack": "Bite", "count": 1}, {"attack": "Claw", "count": 2}]]}
```

Each inner list is one way to spend the action, in order; the AI picks the option with the most expected damage. `attack` is the name of another attack feature on the same creature (case does not matter) and `count` is 1 to 6. Without the flag, the feature is listed under Skipped actions in Results ("no structured Multiattack data") and the creature makes one attack per action. Fix it in the record, not in the module. `node scripts/battle-sim-multiattack-flags.mjs <pack.json> [--write out.json]` fills in the flag for plain "makes two Bite attacks" sentences and lists the rest to write by hand.

## Area abilities and save abilities

A save or damage feature with an area (sphere, radius, cylinder, cube, square, cone or line) hits every creature in it: one damage roll, one saving throw per creature, half damage on a success when the feature says so. Cones and lines start at the creature; a sphere with a range is centred on a creature in range. Shapes are measured between cell centres on a square grid (an approximation of Foundry's highlight), walls block the line from the aim point, and cover and difficult terrain are not applied. **Avoid hitting allies with area effects** (Setup → Rules, on by default) makes allies in the area count against it when the AI chooses where to aim. Recharge abilities come back through dnd5e's own recharge at the start of the creature's turn; if dnd5e's Auto recharge setting is off, Battle Sim says so in the running report.

## Other modules

The sim creates a real Foundry combat on the sim scene, so other installed modules may react (for example movement restrictions or targeting helpers). A write to a real actor is never let through: it is cancelled and listed under **Writes to real actors** in Results. System data, items and effects stop the run; flag-only writes by another module are listed and the run goes on. Setup → Rules has **Allow other modules' flag writes on real actors during a run** (off by default), which lets only third-party flag writes through and lists each as Allowed.

## API

`api.makeTestCopy(scene)` resolves `{scene, skippedTokens}` (the new test copy, how many actorless tokens were not copied, and `notes` about effects ended on the copies), not a scene. `markScene` resolves `{scene, notes}`, `resetScene` `{…plan, notes}` and `addCreature` `{tokens, notes}`. Every call is GM only.

## Rules calls

- **Surprise**: Ambush uses dnd5e's own Surprised condition. In the 2024 rules data of dnd5e 6.0.6 it gives disadvantage on the initiative roll; the condition is removed once initiative is rolled.
- Fled creatures count as defeated (a Setup rule). The fight ends in a draw at the round limit (30 by default).

## Not in this version

Batch runs, legendary and lair actions, summons, conditions and effects applied by hits and failed saves, concentration checks, Second Wind and other utility features, reactions other than opportunity attacks, Disengage, kiting, fleeing to a map edge, difficult terrain, cover, hex and gridless grids. Skipped features are listed in the running report and counted by reason in Results → Skipped actions.

## Check it in Forge

1. Install or update **Ashen Gate | Battle Sim**, enable it in your world, and open the Scenes sidebar: a **Battle Sim** button appears for the GM only.
2. View a live scene that has a few tokens. Open Battle Sim → Setup → Scene → **Make a test copy of this scene…**. You land on "[Sim] name"; the original is unchanged.
3. Setup → Creatures: put tokens on Side A or Side B (or **Sort by token disposition**). Use **Add creature…** for an actor that has no token.
4. Run → **Run simulation**. With Watch speed the tokens walk and act; the running report scrolls. Try Pause, Step, Stop and the speed switch.
5. Results: read the report, then **Post summary to chat (GM only)…** (players see nothing).
6. Confirm the real actors are unchanged (HP, slots), and that the test copy has the damage. **Reset scene…** brings the tokens back; **Discard test scene…** deletes the copy.
