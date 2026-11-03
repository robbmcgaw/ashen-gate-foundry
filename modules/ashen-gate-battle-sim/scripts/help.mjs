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
<p>Speed: <strong>Watch</strong> animates movement with short pauses, <strong>Fast</strong> skips the animation and pauses, <strong>Instant</strong> is as fast as the world allows. Pause stops before the next action, Step runs one action, Stop ends the run and keeps the report. Open "Why" on a line to see how the creature chose.</p></details>
<details><summary>Results</summary><p>Damage dealt and taken, hits, misses, critical hits, healing, kills, rounds, who fell first and a round timeline. <strong>Post summary to chat (GM only)…</strong> whispers a short summary to the GMs.</p></details>
<details><summary>What it does not do yet</summary>
<p>Legendary and lair actions, summons, Multiattack, area effects beyond the chosen creature, conditions that spells apply, concentration checks, reactions other than opportunity attacks, difficult terrain, cover and flying. Anything it skips is listed in the running report. Square grids only.</p></details>
</div>`;
