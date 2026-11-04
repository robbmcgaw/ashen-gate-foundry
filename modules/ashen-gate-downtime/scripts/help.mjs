/** Help text for the Help button (grouped by topic, same names as the window). */
export const helpHtml = () => `<div class="agdt-help">
<details open><summary>What it does</summary><p>Downtime lets the GM set aside a stretch of time between adventures. Each player fills the slots of their character with activities, the GM answers each request, and results are handed out when the GM is ready.</p></details>
<details><summary>For the GM</summary>
<ol><li><strong>Period</strong>: choose Short, Long or Extended (you type the length of an Extended downtime), the activities on offer and the characters, then <strong>Set up downtime</strong>. Players see nothing yet.</li>
<li><strong>Present to players…</strong> when you are ready. Each player now sees one slot per day (or the unit name you chose in GM Setup).</li>
<li><strong>Requests</strong> shows only what needs you: approve or decline a waiting request, then <strong>Write result…</strong> once it has happened. Finished requests are in the <strong>Log</strong>.</li>
<li><strong>Release results</strong> shows each player their own result in a pop-up. Until then only you can read results.</li>
<li><strong>End downtime…</strong> closes the period. Unspent time is lost unless carry over is on.</li></ol></details>
<details><summary>For players</summary>
<p>On the Downtime tab, choose an activity and the first slot, then <strong>Add to plan</strong>. An activity can take several slots. <strong>Submit to GM</strong> sends everything in your plan. You see only your own characters, requests and results. When the GM releases a result a small window shows it; <strong>Announce to the table</strong> there is your choice and nothing is announced for you.</p></details>
<details><summary>Camp</summary>
<p>The camp is a full-screen view of the campsite. Open it from the Dock or with <strong>Open camp</strong> on the Downtime tab. Each activity on offer is a place on the picture: choose one to see the same form as the Downtime tab, then <strong>Add to plan</strong>. The panel at the top shows your days; choose a free day to be asked where to spend it. <strong>Your plan</strong> lists what you have planned and sent, and <strong>Submit to GM</strong> sends it. <strong>List</strong> shows the same places as a list. Esc and <strong>Leave camp</strong> hide the camp on your screen only.</p></details>
<details><summary>Activities</summary>
<p>Four general activities come with the module: Crafting, Research, Scribing and Working. They have no costs or times of their own: the GM decides when approving. Scribing is the exception: its time and gold depend on the spell level, using the values in GM Setup (default 50 gp and 1 day per spell level, editable; a cantrip has none, so you set them when approving). For Crafting the player types what they make and picks an effort: Short, Long or Extended (for Extended the GM sets the time). <strong>Import file…</strong> adds more from an activity file (the module's own format; General Manager does not import it).</p></details>
<details><summary>GM Setup</summary>
<p>Periods (how many slots Short and Long have, the name of one slot, the most activities each, carry over, whether approval is required), Scribing (time and gold per spell level), Camp (picture and look) and Access (Player Access). The starting numbers are only suggestions: change them to suit your table.</p></details>
<details><summary>Other modules</summary>
<p>Other Ashen Gate modules can ask for time, offer activities and react to results through the Downtime API. Nothing else is needed for Downtime to work. Managing hirelings stays in Headquarters. Resting is separate: use the rest buttons as usual.</p></details>
</div>`;
