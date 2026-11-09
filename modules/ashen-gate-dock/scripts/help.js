/** In-app Help for the Dock (shown from the Setup window's header). Plain text in HTML; no ids. */
export const HELP_HTML = `
<p>The Dock puts two small groups of buttons in a corner of the screen: the <strong>player dock</strong> for players and the <strong>GM dock</strong> for you. It also sets what players see on their own screen. You always see the normal screen unless you choose otherwise.</p>
<h3>Player Dock — what players see</h3>
<ul>
<li><strong>Dock:</strong> <em>Show the player dock</em> and its corner. <em>Move players' scene controls under the player dock</em> puts them in two rows (the group on top, its tools below). <em>Pull the scene navigation to the left</em> works with or without the dock.</li>
<li><strong>Interface:</strong> tick the sidebar tabs players keep (Chat always stays; <em>Keep everything</em> and <em>Keep Chat only</em> tick the whole list). Hide the Region Controls, the Journal Note controls or the players list. <em>Start players with the sidebar collapsed</em> takes effect the next time the game loads.</li>
<li><strong>Auto-collapse:</strong> the sidebar chat or Settings panel closes again after the number of seconds you set without use. It stays open while the pointer is over it, something is typed in the chat box, or a window or menu from it is open. 0 turns it off.</li>
<li><strong>Scene tools:</strong> show or hide every scene control group and tool. <em>New tools added later</em> is set to Show or Hide per group. Presets: <em>Show everything</em> and <em>Token tools only</em>. Which groups a player can use at all is Foundry's decision (GM-only groups, and groups behind a permission such as Create Drawings); the tab says so under each group.</li>
<li><strong>Launchers:</strong> hide the Actors sidebar launchers while the dock is showing (on by default). GMs always see their launchers.</li>
</ul>
<h3>GM Dock — your own view</h3>
<ul>
<li><strong>Dock:</strong> <em>Show the GM dock</em> and its corner are kept on this device. Moving your scene controls under the dock and pulling your scene navigation left follow you to every device. <em>Reset dock position</em> applies now.</li>
<li><strong>Interface and Scene tools:</strong> the same switches as for players, for your view only. They hide nothing until you choose. Your Tokens group and Select tool, the Chat and Settings tabs and Customize can never be hidden from you.</li>
<li><strong>Customize:</strong> tick the entries you want and put them in order (drag a row, or <em>Move up</em> and <em>Move down</em>). <em>Add heading</em> adds a heading. Add your own entry by dragging a Journal, Scene, Actor, Roll Table, Playlist or Macro into <em>Add an entry</em>, or pasting its link. <em>Reset to defaults</em> starts over. Your entries and order follow you to every device. <em>Customize…</em> on the GM dock opens this tab.</li>
</ul>
<h3>Save your changes</h3>
<ul>
<li>Nothing is kept until <strong>Save Changes</strong>. <strong>Cancel</strong> puts every control back to what is saved.</li>
<li>Switching between the two tabs loses nothing. Closing the window with unsaved changes asks first.</li>
<li>Buttons marked <em>Applies now</em> act at once.</li>
</ul>
<h3>What the docks hold</h3>
<ul>
<li><strong>Player dock:</strong> Combat (with a small round Macros button), Conditions and Objectives (each only while its module is on and the player may open it), User Settings, Foundry Settings, and an Ashen Gate menu of the windows that player may open (with a small round Music button, and the Quest Log window). A button minimizes the dock to a small handle.</li>
<li><strong>GM dock:</strong> Combat, Conditions, the Ashen Gate windows, Manager and your settings, with round Music and Macros buttons and a minimize handle.</li>
<li>With the player dock on, players can still open Combat and Settings from it even when that sidebar tab is hidden.</li>
<li>Other Ashen Gate modules add their own buttons. A module's button shows for a player only while that module is on and the player may open it.</li>
</ul>
<h3>Move a dock</h3>
<ul>
<li>Drag it by its handle (the arrows icon), or focus the handle and use the arrow keys.</li>
<li>Press Enter on the handle for a menu of the four corners and <em>Reset position</em>.</li>
<li>It snaps to a corner when you let go near one. The position is kept on this device for each person.</li>
</ul>
<h3>If something goes wrong</h3>
<ul>
<li>If you hid something you need: <em>Configure Settings</em> → <em>Module Settings</em> → <em>Ashen Gate | Dock</em> → <em>Dock settings…</em>, or use the <em>Open Dock settings</em> keybinding.</li>
<li><em>Open maintenance…</em> (GM Dock tab) → <em>Reset GM view…</em> turns your whole GM view back to showing everything. Players are not affected.</li>
<li>Disabling the module in <em>Manage Modules</em> gives you stock Foundry back.</li>
</ul>
<h3>Maintenance</h3>
<ul>
<li><em>Open maintenance…</em> shows which settings the Dock took over from General Manager when it was first used.</li>
<li><em>Copy settings now</em> copies what is still missing; a value the Dock already holds is kept. <em>Replace from General Manager…</em> overwrites the Dock's values, after a confirmation.</li>
<li>Neither ever changes anything in General Manager.</li>
</ul>
<h3>How it works</h3>
<ul>
<li>Everything the Dock does is on screen only. Nothing is locked, removed or re-permissioned.</li>
<li>Modules that do not add their own dock button yet are covered by a built-in list, so the docks look the same either way.</li>
</ul>`;
