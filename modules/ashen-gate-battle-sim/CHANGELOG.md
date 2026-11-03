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
