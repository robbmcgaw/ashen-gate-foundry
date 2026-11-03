/** Help text for the Help button (grouped by topic, same names as the window). */
export const helpHtml = () => `<div class="bsim-help">
<details open><summary>What it does</summary><p>Battle Sim plays out a fight on a sim scene using real dnd5e rolls. Tokens move and act on the scene while the Run tab lists every action. It is GM only.</p></details>
<details><summary>Sim scenes keep your game safe</summary>
<p>A fight runs only on a sim scene, never on a live scene. Setup &rarr; Scene offers two ways to get one:</p>
<ul><li><strong>Make a test copy of this scene</strong> duplicates the scene you are viewing as "[Sim] name", hidden from players, with unlinked copies of its tokens. The original is never changed.</li>
<li><strong>Mark this scene as a sim scene</strong> uses a scene you built for the purpose. Its tokens must be unlinked.</li></ul>
<p>Creatures are unlinked tokens, so damage, spent slots and conditions land on the token and vanish when it is deleted. Real actors are never written to. If anything is about to change a real actor or another scene, the run stops and says so.</p>
<p><strong>Save baseline…</strong> remembers the tokens as they are now. <strong>Reset scene…</strong> deletes the tokens and combat and brings the baseline back.</p></details>
<details><summary>Setup</summary>
<p><strong>Creatures</strong>: put each token on a side, or leave it out. Sort by token disposition does a first pass for you. <strong>Add creature…</strong> places unlinked tokens of a world actor.</p>
<p><strong>Sides</strong> and each creature have the same parameters: who it attacks, stance, melee or ranged, leveled spells, heal threshold, flee threshold. Player characters and monsters use the same decisions.</p>
<p><strong>Rules</strong>: start at full HP and resources, ambush (the second side is surprised, which gives disadvantage on initiative through dnd5e's Surprised condition), whether fled creatures count as defeated, the round limit (a draw), sim chat cards, and panning.</p></details>
<details><summary>Run</summary>
<p>Speed, and exactly what each one does:</p>
<ul><li><strong>Watch</strong>: tokens move with Foundry's animation, the view pans to the active creature (if Setup &rarr; Rules has it on), and there is a pause of about 0.7 seconds after each action. The report fills in line by line.</li>
<li><strong>Fast</strong>: no animation and no panning, a pause of about 0.15 seconds after each action. The report still fills in line by line.</li>
<li><strong>Instant</strong>: no animation, no panning and no pauses. The report window is redrawn once at the start of each round and at the end, so a long fight finishes as fast as the world allows. The full log is in the Run tab afterwards.</li></ul>
<p>Pause stops before the next action, Step runs one action, Stop ends the run and keeps the report. Open "Why" on a line to see how the creature chose.</p></details>
<details><summary>Results</summary><p>Damage dealt and taken, hits, misses, critical hits, healing, kills, rounds, who fell first and a round timeline. <strong>Post summary to chat (GM only)…</strong> whispers a short summary to the GMs.</p></details>
<details><summary>Other modules and the sim's combat</summary>
<p>The sim creates a real Foundry combat on the sim scene, so other installed modules may react to it. Examples: a module that restricts token movement during combat, or one that saves your targets. Battle Sim does not change other modules.</p>
<p>It never lets anything write to a real actor. If another module tries, the write is cancelled and listed under <strong>Writes to real actors</strong> in Results, with the actor, the changed paths, the module namespace and the step the sim was in. A change to system data, items or effects also stops the run. A flag-only write by another module is listed and the run goes on. <strong>Allow other modules' flag writes on real actors during a run</strong> in Setup &rarr; Rules lets only those flag writes through (never Ashen Gate, dnd5e or core flags) and lists each one as Allowed.</p></details>
<details><summary>Multiattack, areas and recharge</summary>
<p><strong>Multiattack</strong> works when the feature carries structured Multiattack data (see the module README), including "two attacks, either weapon, in any combination". The creature then makes those attacks in one action, choosing a target for each attack as it goes. Without the data it makes one attack per action and the feature is listed under Skipped actions in Results.</p>
<p><strong>Area abilities</strong> (breath weapons, burst spells) hit every creature in the area, with one save each and half damage when the feature says so. <strong>Avoid hitting allies with area effects</strong> in Setup &rarr; Rules sets how much allies in the area count against it (a weight) and how much better an area that catches allies must be (a margin).</p>
<p><strong>Legendary Resistance</strong>: with the Setup rule on, a failed save of a creature that has one left becomes a success. <strong>Healing features</strong> such as Second Wind work when they are Heal activities (see the README).</p>
<p><strong>Recharge</strong> abilities come back through dnd5e's own recharge roll at the start of the creature's turn.</p></details>
<details><summary>What it does not do yet</summary>
<p>Legendary and lair actions, summons, conditions and effects from hits and failed saves, concentration checks, Second Wind and other utility features, reactions other than opportunity attacks, Disengage, kiting, difficult terrain, cover and flying. Anything it skips is listed in the running report and counted by reason under Results &rarr; Skipped actions. Square grids only.</p></details>
</div>`;
