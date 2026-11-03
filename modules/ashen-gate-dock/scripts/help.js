/** In-app Help for the Dock (shown from the Setup window's header). Plain text in HTML; no ids. */
export const HELP_HTML = `
<h3>What the Dock does</h3>
<p>The Dock draws two small groups of buttons in a corner of the screen: the <strong>player dock</strong> for players and the <strong>GM dock</strong> for you. It also holds everything about what players see on their own screen: which sidebar tabs they keep, the players list, the Region and Note controls, where their scene controls sit, whether the sidebar starts collapsed and when the chat and Settings fold away again. All of it is visual only. Nothing is locked, removed or re-permissioned, and you always see the normal screen.</p>
<h3>Player Dock</h3>
<p><strong>Dock</strong>: show the dock, pick its corner, move players' scene controls under it, and pull the scene navigation to the left. <strong>Interface</strong>: the checklist of sidebar tabs players keep (Chat is always kept; <em>Keep everything</em> and <em>Keep Chat only</em> tick the whole list), hide the Region Controls and Journal Notes, hide the players list, start with the sidebar collapsed, and auto-collapse the chat and Settings after a number of seconds (0 is off). <strong>Launchers</strong>: hide the Actors sidebar launchers while the dock is showing (on by default).</p>
<h3>GM Dock</h3>
<p><em>Show the GM dock</em> and its corner are kept on this device. <strong>Customize</strong> is part of this tab: tick the entries you want, put them in order (drag a row, or Move up and Move down), add or rename headings, add your own entries by dragging a Journal, Scene, Actor, Roll Table, Playlist or Macro in, and <em>Reset to defaults</em>. Your entries and order follow you to every device. The Customize… button is not needed on the dock itself: it opens this tab.</p>
<h3>Saving</h3>
<p>Changes are kept only when you press <strong>Save Changes</strong>. <strong>Cancel</strong> puts every control back to what is saved. Switching between the two tabs loses nothing. Closing the window with unsaved changes asks first.</p>
<h3>Other modules</h3>
<p>Modules add their own buttons to the docks. A module's button shows for a player only while that module is on and the player may open it. Modules that have not been updated to add their own button are covered by a built-in list, so the docks look the same either way.</p>
<h3>If something goes wrong</h3>
<p>Everything the Dock does is on screen only, so disabling the module in <em>Manage Modules</em> gives you stock Foundry back. If you hid a tool you need, open <em>Configure Settings</em>, then <em>Module Settings</em>, then <em>Ashen Gate | Dock</em> and press <em>Dock settings…</em>.</p>
<h3>Maintenance…</h3>
<p>Shows what was copied from General Manager when the Dock was first used, and can copy again. Copying never changes anything in General Manager.</p>`;
