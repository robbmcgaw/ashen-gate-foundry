/** Help text for the Help button (grouped by topic, same names as the window). */
export const helpHtml = () => `<div class="agdt-help">
<details open><summary>What it does</summary><p>Downtime lets the GM set aside a stretch of time between adventures. Each player fills the slots of their character with activities, the GM answers each request, and results are handed out when the GM is ready.</p></details>
<details><summary>For the GM</summary>
<ol><li><strong>Period</strong>: choose Short, Long or Extended (you type the length of an Extended downtime), the activities on offer and the characters, then <strong>Set up downtime</strong>. Players see nothing yet.</li>
<li><strong>Present to players…</strong> when you are ready. Each player now sees one slot per day (or the unit name you chose in GM Setup). With a campsite picture set, the camp also opens on every screen (a tick in the dialog turns that off). Press it again to bring the camp back for players who left it. <strong>Close camp for everyone…</strong> closes it on all screens.</li>
<li><strong>Requests</strong> shows only what needs you: approve or decline a waiting request, then <strong>Write result…</strong> once it has happened: the text, optional gold and items (drag them in or search the world's items; untick one to leave it out). Finished requests are in the <strong>Log</strong>.</li>
<li><strong>Release results</strong> shows each player their own result in a pop-up and adds the attached items and gold to their character. Until then only you can read results and nothing is given. If an item could not be given you are told which, and <strong>Give outstanding items…</strong> tries again without giving anything twice.</li>
<li><strong>End downtime…</strong> closes the period. Unspent time is lost unless carry over is on.</li></ol></details>
<details><summary>For players</summary>
<p>On the Downtime tab, choose an activity and the first slot, then <strong>Add to plan</strong>. An activity can take several slots. <strong>Submit to GM</strong> sends everything in your plan. You see only your own characters, requests and results. When the GM releases a result a small window shows it; <strong>Announce to the table</strong> there is your choice and nothing is announced for you.</p></details>
<details><summary>Camp</summary>
<p>The camp is a full-screen view of the campsite. Open it from the Dock or with <strong>Open camp</strong> on the Downtime tab. Each activity on offer is a place on the picture: choose one to see the same form as the Downtime tab, then <strong>Add to plan</strong>. The panel at the top shows your days; choose a free day to be asked where to spend it. <strong>Your plan</strong> lists what you have planned and sent, and <strong>Submit to GM</strong> sends it. <strong>List</strong> shows the same places as a list. Esc and <strong>Leave camp</strong> hide the camp on your screen only; the GM can open it again. With no downtime presented, <strong>Bring everyone to camp</strong> (GM) opens the quiet camp on every player's screen; when you leave it, or press <strong>Close camp for everyone…</strong>, it closes for everyone. As GM, the top panel has <strong>Requests</strong> (approve, decline, write results and adjust without leaving the camp) and <strong>Release results</strong>. <strong>Arrange places…</strong> (GM, with a campsite picture chosen) lets you position the places: drag each one onto the picture, or focus it and use the arrow keys (Shift for bigger steps), or type its numbers in the panel (0 to 100, from the left and from the top). An activity can be taken off the picture and put back. Nothing changes for anyone until <strong>Save places</strong>; Cancel, Esc and Leave camp ask before throwing away unsaved changes.</p></details>
<details><summary>Activities</summary>
<p>Crafting, Research and Scribing are standard activities: their behaviour is built in, and you can still rename them, reword them and choose who pays. Working and your own activities take free text. <strong>Import file…</strong> adds more from an activity file (the module's own format; General Manager does not import it).</p>
<h4>Crafting</h4>
<ul><li>The player picks one of the character's known recipes (Profession Ledger). Only recipes whose effort fits the time left are listed.</li>
<li>The recipe sets the effort: Short and Long take as many days as a Short and a Long downtime; an Extended recipe takes a whole Extended downtime, and you confirm the time when approving.</li>
<li>In <strong>Write result…</strong>, press <strong>Craft now…</strong>. The Ledger uses the materials, makes the item and offers its XP, and you are told what happened.</li>
<li>Without the Profession Ledger the player types what they make and picks the effort.</li></ul>
<h4>Research</h4>
<ul><li>The player picks one of the character's professions. The request shows its XP and tier at the time of asking.</li>
<li>It takes as many days as a Long downtime.</li>
<li>When approving, set the DC (required).</li>
<li>The player, or you, presses <strong>Roll…</strong>. The roll is the profession's own check from the Ledger, and the chat card says whether it succeeded. One roll per request; <strong>Allow a re-roll…</strong> gives one more.</li>
<li>In <strong>Write result…</strong>: <strong>Give recipe…</strong> after a success (any recipe of that profession), and <strong>Award XP…</strong> either way (1 for an Apprentice, plus 1 per tier beyond; you can change it).</li>
<li>Without the Profession Ledger the player types what they look into.</li></ul>
<h4>Scribing</h4>
<ul><li>The player picks a spell, grouped by level: spells on their class lists, at a level they can cast, not on the character yet, and that fit the time left. Cantrips are not offered.</li>
<li>Time and gold per spell level come from GM Setup (default 1 day and 50 gp). You can change the time when approving.</li>
<li>The check is Arcana, DC 10 at level 1 and 2 more per level above (you can change it when approving). It is rolled with <strong>Roll…</strong> like Research.</li>
<li>If the character carries a spell scroll of that spell, <strong>Use my scroll</strong> skips the check.</li>
<li>After a success (or with the scroll), <strong>Add spell to sheet…</strong> in <strong>Write result…</strong> copies the spell onto the character and uses up the scroll.</li>
<li>Without the D&amp;D 2024 spells compendium the player types the spell and its level.</li></ul></details>
<details><summary>Done picking</summary>
<ul><li>On the Downtime or Period tab, <strong>Mark as done picking…</strong> next to a character sends what their player has planned but not sent (if they are online) and locks the plan for the rest of the downtime.</li>
<li>The player can no longer add, change, cancel or send activities. You still can.</li>
<li><strong>Unlock…</strong> reopens the plan.</li></ul></details>
<details><summary>Log</summary><p><strong>Clear log…</strong> (GM) empties the Log. Downtimes, requests, plans and results stay as they are.</p></details>
<details><summary>Campsite video</summary><p>The campsite can be a picture or a short video (WebM, MP4, M4V or OGV), chosen in GM Setup &gt; Camp. It plays muted and looped. The optional poster picture shows while it loads and for players who prefer reduced motion. Big videos load slowly for every player: a short compressed loop of a few MB to tens of MB is best. A large file is still used.</p></details>
<details><summary>GM Setup</summary>
<p>Periods (how many slots Short and Long have, the name of one slot, the most activities each, carry over, whether approval is required), Scribing (time and gold per spell level), Camp (picture and look) and Access (Player Access). The starting numbers are only suggestions: change them to suit your table.</p></details>
<details><summary>Other modules</summary>
<p>Other Ashen Gate modules can ask for time, offer activities and react to results through the Downtime API. Nothing else is needed for Downtime to work. Managing hirelings stays in Headquarters. Resting is separate: use the rest buttons as usual.</p></details>
</div>`;
