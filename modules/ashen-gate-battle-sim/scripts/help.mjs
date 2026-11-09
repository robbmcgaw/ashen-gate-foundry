/** Help text for the Help button (grouped by task, same names as the window). Battle Sim is GM only. */
const sec = (title, body, open = false) => `<details${open ? ' open' : ''}><summary>${title}</summary>${body}</details>`;
const ul = items => `<ul>${items.map(i => `<li>${i}</li>`).join('')}</ul>`;

export const helpHtml = () => `<div class="bsim-help">`
  + sec('Quick start', `<p>Battle Sim plays out a fight on a sim scene with real dnd5e rolls. GM only.</p><ol>
<li><strong>Setup → Scene:</strong> get a sim scene.</li>
<li><strong>Setup → Sides</strong> and <strong>Creatures:</strong> say who fights whom, then <strong>Save setup</strong>.</li>
<li><strong>Run:</strong> pick a speed and press <strong>Run simulation</strong>.</li>
<li><strong>Results:</strong> read who won and why.</li></ol>`, true)
  + sec('Setup → Scene: a safe place to fight', ul([
    'A fight runs only on a sim scene, never on a live scene.',
    '<strong>Make a test copy of this scene…</strong> copies the scene you are viewing as "[Sim] name", hidden from players, with unlinked tokens. The original is never changed. <strong>Discard test scene…</strong> deletes the copy, its tokens, combat and sim chat.',
    '<strong>Mark this scene as a sim scene…</strong> uses a scene you built for this. Its tokens must be unlinked. <strong>Unmark scene…</strong> keeps the scene and tokens but removes its saved setup.',
    'Damage, spent slots and conditions land on the unlinked tokens only. If anything would change a real actor or another scene, the run stops and says why.',
    '<strong>Save baseline…</strong> remembers the tokens as they are now. <strong>Reset scene…</strong> deletes the tokens and combat and brings the baseline back.',
    'Square grids only.']))
  + sec('Setup → Sides and Creatures', ul([
    '<strong>Token dispositions:</strong> map Hostile, Neutral, Friendly and Secret to a side or to Sits out. Default: Friendly is Side A, Hostile is Side B, the rest sit out.',
    '<strong>Add side</strong> (up to four) and type a <strong>Side name</strong>. Every other side is an enemy.',
    'Each side and each creature has: <strong>Who it attacks</strong>, <strong>Stance</strong>, <strong>Melee or ranged</strong>, <strong>Leveled spells</strong>, <strong>Downed enemies at 0 HP</strong>, <strong>Heal allies below (% HP)</strong> and <strong>Flee at or below (% HP)</strong>. A creature left on "Side default" follows its side.',
    '<strong>This side makes death saves:</strong> Automatic (characters and NPCs marked important do, other NPCs die at 0 HP), Always or Never. Standard rules: three successes stable, three failures dead, natural 20 back at 1 HP, natural 1 two failures, damage at 0 HP one failure (two on a critical); damage of at least its maximum HP, or that much past 0, kills.',
    '<strong>… is surprised</strong> on a side card uses dnd5e\'s Surprised condition: disadvantage on initiative, removed once initiative is rolled, no lost turn.',
    '<strong>Creatures:</strong> give a creature its own side or make it sit out. <strong>Add creature…</strong> places unlinked tokens of a world actor.',
    'Run with unsaved Setup changes asks: <strong>Save and run</strong> or <strong>Keep editing</strong>.']))
  + sec('Setup → Sides: objectives', `${ul([
    '<strong>Defeat the other side</strong> (default).',
    '<strong>Protect a creature:</strong> lose the moment it is at 0 HP; win by surviving the set rounds. Guards screen it, healers heal it first, enemies favour it.',
    '<strong>Rescue and escape:</strong> the captive starts restrained; the nearest ally frees it with an action; then it and the set number of others must reach the exit.',
    '<strong>Assassinate a target:</strong> win the moment the chosen enemy is down.',
    '<strong>Hold out:</strong> win when the set rounds end with a creature standing. Its creatures wait for the enemy.',
    '<strong>Hold the point:</strong> a creature inside the marked area at the end of the set number of rounds in a row.',
    '<strong>Break through and escape:</strong> the set number of creatures reach the exit.'])}
<p>Exit and point are marker tokens set to Sits out; the radius counts whole squares. <strong>Weight the AI toward this objective</strong> is on by default. A fight still ends when one side is left.</p>`)
  + sec('Setup → Rules', ul([
    '<strong>Start at full HP and resources</strong>, <strong>Fled creatures count as defeated</strong>, <strong>Round limit</strong> (a draw), <strong>Post sim chat cards (GM only)</strong>, <strong>Pan to the active creature while watching</strong>.',
    '<strong>Spend Legendary Resistance on failed saves</strong>; <strong>Legendary actions: use when worth at least (% of a normal action)</strong>, default 50%.',
    '<strong>Avoid hitting allies with area effects</strong>, with <strong>Ally damage weight</strong> and <strong>Margin over the best area with no allies (%)</strong>.',
    '<strong>Never use an area that could drop a nearly-dead ally</strong> (on) and <strong>Allow areas to hit downed allies</strong> (off).',
    '<strong>Show health bars on the test copy\'s tokens</strong> (test copies only).',
    '<strong>AI priorities:</strong> a group per priority (next section), every switch on by default.']))
  + sec('How a creature chooses', `<p>Each turn it works down this list. Every log line's <strong>Why</strong> starts with the priority it used.</p><ol>
<li><strong>Survive:</strong> at or below its flee threshold it heals itself first (bonus action, then action) and flees only if still low. Uses a defensive reaction (Shield, Absorb Elements, Parry) once a round when it turns a hit into a miss or saves a good share of HP.</li>
<li><strong>Rescue:</strong> heals a downed ally (0 HP, not dead) in reach. Worth the heal plus the ally's damage per round times <strong>Rescue look-ahead (rounds)</strong> (default 2). A bonus-action heal (Healing Word) is always used first. <strong>Do not rescue into a certain re-down</strong> skips an action heal the enemies would undo.</li>
<li><strong>Heal:</strong> an ally below the heal threshold, when the heal is worth at least the best attack. Healers with a ranged heal stay out of melee.</li>
<li><strong>Stabilize:</strong> with no heal at all, walks to a dying ally and makes a Wisdom (Medicine) check, DC 10.</li>
<li><strong>Attack:</strong> the best offence. Prefers a likely finishing blow (50% or better) without overkill, keeps Multiattack attacks for standing enemies, and counts Sneak Attack, applied conditions and concentrating enemies. Uses buffs when worth at least the best attack, Action Surge, and Cunning Action to Dash or Disengage.</li></ol>
<p>A leveled spell cast as the action or bonus action leaves only cantrips and non-spell options for the other (2024 rule).</p>`)
  + sec('Run', ul([
    '<strong>1x:</strong> animation (unless reduced motion is on), panning, and about 0.7 seconds after each action.',
    '<strong>3x</strong> and <strong>10x:</strong> that pause divided by three or ten; no animation or panning.',
    '<strong>Instant:</strong> no pauses; drawn once at the end. <strong>Stop</strong> still works.',
    '<strong>Pause</strong> stops before the next action (<strong>Resume</strong> goes on), <strong>Step</strong> runs one action, <strong>Stop</strong> ends the run and keeps the report.',
    'Views, same facts in each: <strong>Ladder</strong> (turn order), <strong>Armies</strong> (a column per side, team HP), <strong>Table</strong> (portraits with an HP ring and the sim\'s advice).',
    'Each creature shows HP with a word (Healthy, Bloodied, Critical, Down, Stable, Dead, Fled), AC, initiative, conditions, concentration and Acting, Acted or Waiting.',
    'The log (latest first) folds with <strong>Hide log</strong> and <strong>Show log</strong>; <strong>Why</strong> on a line shows how the creature chose.',
    'Speed and view are kept on this device and can change mid-fight.']))
  + sec('Results', ul([
    'One banner per side, winner first: Winner, Defeated, Fled, Draw or Stopped, with damage, kills, rounds survived, first to fall and each creature\'s health.',
    'Below: per-creature tables, <strong>Round timeline</strong>, <strong>Objective progress</strong>, <strong>Conditions and effects</strong> (applied, refused, ended) and <strong>Skipped actions and non-combat features</strong>.',
    '<strong>Copy summary</strong> is the short version. <strong>Copy full report</strong> and <strong>Download report</strong> give everything, including Setup and the whole log with every Why. If the clipboard is refused, the text shows in a box.',
    '<strong>Post summary to chat (GM only)…</strong> whispers a short summary to the GMs.']))
  + sec('What the sim plays', ul([
    '<strong>Conditions and effects:</strong> a hit or failed save applies the linked effects to the target\'s copy (not to immune targets); they end on their own turn edge. 2024 condition rules apply. A held creature escapes only with a numeric escape DC in the data.',
    '<strong>Save ends</strong> effects roll again at the end of each of the affected creature\'s turns and end on a success. <strong>Concentration:</strong> a damaged caster rolls a Constitution save (DC 10 or half the damage); on a failure its effects end.',
    '<strong>Multiattack</strong> and Extra Attack need structured Multiattack data on the feature (see the README). Without it: one attack per action, and the feature is listed under Skipped actions.',
    '<strong>Areas</strong> (breath weapons, burst spells) hit every creature in the area, one save each, half damage when the feature says so. <strong>Recharge</strong> uses dnd5e\'s recharge roll at the start of the turn.',
    '<strong>Legendary actions:</strong> one at the end of another creature\'s turn (never its own) when worth the Rules percentage, or any useful one late in the round, while it is up and not incapacitated. Points return at the start of its turn. Text-only and Utility ones are skipped.',
    '<strong>Reactions, Sneak Attack, Action Surge, Cunning Action, Relentless Endurance</strong> and heals such as Second Wind are read from dnd5e\'s data or a Battle Sim flag (see the README). A feature the data does not explain, such as Parry, needs the flag.',
    'Nothing is guessed from descriptions. Missing data is reported in Setup → Creatures, Results and the report; fix the record.']))
  + sec('Skipped and not played', ul([
    'Skipped actions are labelled <strong>Not a combat action</strong> (utility cantrips, detection, anything taking a minute or more), <strong>Nothing to apply</strong>, <strong>Effect cannot be valued</strong>, <strong>Not supported in this version</strong> or <strong>Needs data</strong>.',
    'Not played: lair actions, summons, cast, check, teleport and transform activities, reactions other than opportunity attacks and defensive reactions, kiting, difficult terrain, cover, flying, and hex or gridless grids.']))
  + sec('Other modules', ul([
    'The sim runs a real Foundry combat, so other modules may react to it. Battle Sim does not change them.',
    'A write by another module to a real actor is cancelled and listed under <strong>Writes to real actors</strong> in Results (actor, changed paths, module, sim step). A change to system data, items or effects also stops the run; a flag-only write is listed and the run goes on.',
    '<strong>Allow other modules\' flag writes on real actors during a run</strong> lets only those flag writes through (never Ashen Gate, dnd5e or core flags) and lists each as Allowed.']))
  + sec('Look', ul([
    'The Battle Ledger look (a crest per side; Results open with the verdict and <strong>Match MVP</strong>, most damage dealt) shows when General Manager is absent or on its default skin.',
    '<strong>Setup → Appearance → Use the default look</strong> switches to the shared Ashen Gate look. Applies at once, kept on this device. Another General Manager skin always wins.']))
  + `</div>`;
