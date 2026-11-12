/** Help text for the Help button (grouped by task, same names as the window). GM-only steps carry a GM lead-in. */
export const helpHtml = () => `<div class="agdt-help">
<details open><summary>What it does</summary>
<p>The GM sets aside time between adventures. Players fill their character's days with activities. The GM answers each request and hands out results.</p>
<p>A downtime has one slot per day (or the slot name the GM chose).</p>
<p><strong>GM:</strong> one GM runs Downtime. With a second GM connected, only Foundry's active GM can change it; the other is told so and nothing changes.</p></details>

<details><summary>Plan your downtime</summary>
<ol><li>On the <strong>Downtime</strong> tab, choose an <strong>Activity</strong> and the first day.</li>
<li>Fill in what the activity asks for, then <strong>Add to plan</strong>. An activity can take several days.</li>
<li><strong>Remove</strong> takes an activity out of the plan before you send it.</li>
<li><strong>Submit to GM</strong> sends everything in your plan.</li></ol>
<ul><li>Next to an activity's gold, the form says what your character has (or the party fund, when the party stash pays). Short of it? You can still ask: the GM may let the cost wait.</li></ul>
<ul><li><strong>Cancel request…</strong> takes back a request the GM has not answered yet.</li>
<li>You see only your own characters, requests and results.</li>
<li>If the GM has locked your plan, you can no longer add, change, cancel or send activities.</li></ul></details>

<details><summary>Results</summary>
<ul><li>When the GM releases a result, a small window shows it. Items and gold that came with it are now on your character.</li>
<li>Away when it was released? The next time you log in, one <strong>Downtime results</strong> window lists everything you missed. After you close it, it does not come back, on this computer or any other.</li>
<li>The activity's cost is taken when the result is released: from your character's coins (with change) or from the party fund, as the activity says. The result says what was paid, or why it was not.</li>
<li><strong>Announce to the table</strong> shares it in chat. Nothing is announced for you.</li></ul></details>

<details><summary>Camp</summary>
<p>A full-screen view of the campsite. Open it from the Dock or with <strong>Open camp</strong> on the Downtime tab.</p>
<ul><li>Each activity on offer is a place on the picture. Choose one, fill in the same form as the Downtime tab, then <strong>Add to plan</strong>.</li>
<li>The top panel shows your days. Choose a free day to be asked where to spend it. On a laptop screen, or with more than one character, it starts as one line per character: <strong>Show days</strong> opens it.</li>
<li>Around the fire sits everyone in the downtime, each with a portrait and one word: Crafting, Researching, Scribing, Working, Busy, Resting or Done picking. Nobody sees what the others plan, roll or get. Press your own character to open <strong>Your plan</strong>.</li>
<li>A place's card opens on the far side of the screen. While a card or a panel is open, the places move aside so none is hidden under it.</li>
<li><strong>Your plan</strong> lists what you have planned and sent. <strong>Submit to GM</strong> sends it.</li>
<li><strong>List</strong> shows the same places as a list.</li>
<li><strong>Leave camp</strong> or Esc hides the camp on your screen only. The GM can open it again.</li>
<li><strong>GM:</strong> <strong>Requests</strong> lets you approve, decline, write results and adjust without leaving the camp. <strong>Release results</strong> is there too.</li>
<li><strong>GM:</strong> with no downtime presented, <strong>Bring everyone to camp</strong> opens the quiet camp on every player's screen. Players read that you gathered everyone and that there is nothing to plan yet, and see the party around the fire. When you leave it, or press <strong>Close camp for everyone…</strong>, it closes for everyone.</li></ul></details>

<details><summary>Arrange places (GM)</summary>
<p>Needs a campsite picture. In the camp, press <strong>Arrange places…</strong>.</p>
<ul><li>Drag a place onto the picture, or focus it and use the arrow keys (Shift for bigger steps).</li>
<li>Or type its numbers in the panel: 0 to 100, from the left and from the top.</li>
<li><strong>Remove from picture</strong> and <strong>Put on picture</strong> take a place off the picture and back.</li>
<li><strong>Hide panel</strong> folds the panel into the top bar, so you can drag places that were under it. <strong>Cancel</strong> and <strong>Save places</strong> stay there. <strong>Show panel</strong> brings it back.</li>
<li>Nothing changes for anyone until <strong>Save places</strong>. Cancel, Esc and Leave camp ask before throwing away unsaved changes.</li></ul></details>

<details><summary>Crafting</summary>
<p>Needs Ashen Gate | Profession Ledger (0.51.0 or later). Without it, the player types what they make and picks the effort.</p>
<ul><li>Pick one of the character's known recipes. Only recipes that fit the days left are listed.</li>
<li>The recipe sets the effort. Short and Long take as many days as a Short and a Long downtime. An Extended recipe takes a whole Extended downtime.</li>
<li><strong>GM:</strong> confirm the time of an Extended recipe when you approve.</li>
<li><strong>GM:</strong> in <strong>Write result…</strong>, press <strong>Craft now…</strong>. The Ledger uses the materials, makes the item and offers its XP. You are told what happened.</li></ul></details>

<details><summary>Research</summary>
<p>Needs Ashen Gate | Profession Ledger. Without it, the player types what they look into.</p>
<ul><li>Pick one of the character's professions. The request shows its XP and tier at the time of asking.</li>
<li>It takes as many days as a Long downtime, so a Short downtime does not offer it. The form says why.</li>
<li><strong>GM:</strong> set the DC when you approve. It is required when there is a check to roll.</li>
<li>No check to roll (the Profession Ledger names none for that profession, or is older)? <strong>GM:</strong> approve without a DC, then in <strong>Write result…</strong> choose <strong>Mark as success</strong> or <strong>Mark as not a success</strong>.</li>
<li>Once approved, the player or the GM presses <strong>Roll…</strong>. It rolls the profession's own check, and the chat card says whether it succeeded.</li>
<li>One roll per request. <strong>GM:</strong> <strong>Allow a re-roll…</strong> gives one more.</li>
<li><strong>GM:</strong> in <strong>Write result…</strong>, <strong>Give recipe…</strong> after a success (any recipe of that profession). <strong>Award XP…</strong> either way: 1 for an Apprentice, plus 1 per tier beyond. You can change the amount.</li></ul></details>

<details><summary>Scribing</summary>
<p>Needs the D&amp;D 2024 spells compendium. Without it, the player types the spell and its level.</p>
<ul><li>Pick a spell, grouped by level. Listed: spells on your class lists, at a level you can cast, not on the character yet, that fit the days left. No cantrips.</li>
<li>Time and gold per spell level come from GM Setup (default 1 day and 50 gp).</li>
<li>The check is Arcana: DC 10 at level 1, plus 2 per level above. Roll it with <strong>Roll…</strong>, like Research.</li>
<li>A spell already in your plan, or already asked for in this downtime, is not listed again. After a failed check you can ask for it again.</li>
<li>Carrying a spell scroll of that spell? Tick <strong>Use my scroll</strong> to skip the check. It costs the same days and gold.</li>
<li><strong>GM:</strong> if that scroll is gone when you approve or adjust, tick <strong>Scribe with a check instead</strong>: an Arcana check replaces the scroll, for the same days and gold.</li>
<li>A failed check still spends the gold. <strong>GM:</strong> untick <strong>Charge the cost</strong> in <strong>Write result…</strong> to let it go.</li>
<li><strong>GM:</strong> you can change the time and the DC when you approve.</li>
<li><strong>GM:</strong> after a success (or with the scroll), <strong>Add spell to sheet…</strong> in <strong>Write result…</strong> copies the spell onto the character and uses up the scroll.</li></ul></details>

<details><summary>Period (GM)</summary>
<ol><li>Choose Short, Long or Extended. For Extended, type its length.</li>
<li>Pick the activities on offer and the characters, then <strong>Set up downtime</strong>. Players see nothing yet.</li>
<li><strong>Present to players…</strong> when you are ready. With a campsite picture, the camp opens on every screen (a tick in the dialog turns that off). Press it again to bring the camp back for players who left it.</li>
<li><strong>End downtime…</strong> closes the period. Unspent time is lost unless <strong>Keep unspent time for the next downtime</strong> is on.</li></ol>
<ul><li><strong>Change activities…</strong> and <strong>Change limits…</strong> edit a running downtime.</li>
<li><strong>Close camp for everyone…</strong> closes the camp on all screens.</li></ul></details>

<details><summary>Plan for a character (GM)</summary>
<ol><li>On the <strong>Downtime</strong> tab, press <strong>Add activity…</strong> next to a character.</li>
<li>Choose any activity on offer, including ones only you can see, and fill it in as a player would.</li>
<li><strong>Add activity</strong>. It is approved at once, and the player sees it as Approved.</li></ol>
<ul><li>It works after the character is marked as done picking.</li>
<li><strong>Cancel</strong> asks before throwing away what you chose.</li></ul></details>

<details><summary>Done picking (GM)</summary>
<ul><li>On the Downtime or Period tab, press <strong>Mark as done picking…</strong> next to a character.</li>
<li>What their player planned but did not send is sent to you (if they are online). The plan is locked for the rest of the downtime.</li>
<li>The player can no longer add, change, cancel or send activities. You still can.</li>
<li><strong>Unlock…</strong> reopens the plan.</li>
<li>The Status column reads <strong>Done</strong> once every result is released and every day is used, or the character is marked as done picking. With results in and days still free it reads <strong>Ready · 5 days free</strong>.</li></ul></details>

<details><summary>Requests (GM)</summary>
<p>Shows only what needs you. Finished requests are in the <strong>Log</strong>.</p>
<ul><li>When a player sends a request, a short notice tells you (one notice for several sent together). The tab reads <strong>Requests (2)</strong> while two wait for approval; the camp's <strong>Requests</strong> button counts too.</li></ul>
<ul><li><strong>Approve…</strong> or <strong>Decline…</strong> a waiting request.</li>
<li><strong>Adjust…</strong> changes an approved request: days, gold, who pays, notes.</li>
<li><strong>Write result…</strong> once it has happened: the text, optional gold and items. Drag items in or search the world's items; untick one to leave it out. <strong>Edit result…</strong> changes it until you release it.</li>
<li><strong>Craft now…</strong>, <strong>Give recipe…</strong>, <strong>Award XP…</strong> and <strong>Add spell to sheet…</strong> are on the request's row too (and in the camp's Requests), as soon as each can be done, so you can do them during the week. The row says what is done.</li>
<li><strong>Approve…</strong> shows what the payer holds next to the gold cost.</li>
<li><strong>Write result…</strong> has <strong>Charge the cost</strong>, ticked. Untick it to let this request's cost go.</li>
<li><strong>Release results</strong> shows each player their result, gives the items and gold, and takes each cost once: from the character's coins (with change) or the party fund (needs Ashen Gate | Party Fund). <strong>The GM decides who pays</strong> takes nothing. Until then only you can read results.</li>
<li>If a payer cannot afford it, you are warned, the result is still released, and the cost waits under <strong>Released, not settled</strong>. So does an item that could not be given.</li>
<li><strong>Settle outstanding…</strong> tries again. Nothing is given or taken twice. <strong>Waive the cost…</strong> lets a cost go for good.</li></ul></details>

<details><summary>Activities</summary>
<ul><li>Players see what is on offer, with time and cost.</li>
<li><strong>GM:</strong> <strong>New activity…</strong>, <strong>Edit…</strong> and <strong>Delete…</strong> manage your own activities. Working and your own activities take free text.</li>
<li><strong>GM:</strong> Crafting, Research and Scribing work as above. You can still rename them, reword them and choose who pays.</li>
<li><strong>GM:</strong> <strong>Import file…</strong> adds activities from a Downtime activity file. General Manager does not import it.</li></ul></details>

<details><summary>Log</summary>
<ul><li>Requests, approvals and results, by downtime.</li>
<li><strong>GM:</strong> <strong>Clear log…</strong> empties the Log. Downtimes, requests, plans and results stay as they are.</li></ul></details>

<details><summary>GM Setup (GM)</summary>
<ul><li><strong>Periods:</strong> days in a Short and a Long downtime, the name of one slot, most activities each, keeping unspent time, and whether every request needs approval.</li>
<li><strong>Scribing:</strong> time and gold per spell level.</li>
<li><strong>Camp:</strong> the campsite picture or video and the panel look.</li>
<li><strong>Access:</strong> whether players see Downtime.</li></ul>
<p>The starting numbers are only suggestions. Change them to suit your table.</p>
<p><strong>Campsite video:</strong> WebM, MP4, M4V or OGV. It plays muted and looped. The optional poster picture shows while it loads and for players who prefer reduced motion. Big videos load slowly for every player: a short compressed loop of a few MB to tens of MB is best.</p></details>

<details><summary>Other modules</summary>
<ul><li>Downtime works on its own. Other Ashen Gate modules can ask for time, offer activities and react to results.</li>
<li>Hirelings stay in Headquarters. Resting is separate: use the rest buttons as usual.</li></ul></details>
</div>`;
