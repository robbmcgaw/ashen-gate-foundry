/**
 * The GM dock settings (0.121.0). General Manager no longer draws a GM dock: the Dock module (ashen-gate-dock) does. These three settings stay
 * registered, never shown, only so the Dock can still copy them from here (same names) and nothing saved is lost.
 * `gmDock` (client, Boolean, default on), `gmDockCorner` (client, String, default top-left), `gmDockLayout` (user scope, JSON text, default empty).
 */
export const GM_DOCK_KEY = 'gmDock';
export const GM_DOCK_CORNER_KEY = 'gmDockCorner';
export const GM_DOCK_LAYOUT_KEY = 'gmDockLayout';
export const GM_DOCK_SETTING_KEYS = Object.freeze([GM_DOCK_KEY, GM_DOCK_CORNER_KEY, GM_DOCK_LAYOUT_KEY]);
export const GM_DOCK_CORNERS = Object.freeze({ 'top-left': 'Top left', 'top-right': 'Top right', 'bottom-left': 'Bottom left', 'bottom-right': 'Bottom right' });

/** Registers the three GM dock settings (config: false). onChange(key, value) runs on this client when one changes. */
export function registerGmDockSettings({ game, namespace, onChange = () => {} }) {
  game.settings.register(namespace, GM_DOCK_KEY, {
    name: 'Show the GM dock',
    hint: 'A small group of GM navigation buttons in a corner of your screen, like the player dock: Combat, Conditions, the Ashen Gate windows, Manager and your settings. Kept on this device. Nothing else in Foundry is hidden or moved.',
    scope: 'client', config: false, type: Boolean, default: true, onChange: value => onChange(GM_DOCK_KEY, value)
  });
  game.settings.register(namespace, GM_DOCK_CORNER_KEY, {
    name: 'GM dock corner', hint: 'Which corner of the screen the GM dock sits in. Kept on this device.',
    scope: 'client', config: false, type: String, choices: GM_DOCK_CORNERS, default: 'top-left', onChange: value => onChange(GM_DOCK_CORNER_KEY, value)
  });
  game.settings.register(namespace, GM_DOCK_LAYOUT_KEY, {
    name: 'GM dock layout', hint: 'Which entries your GM dock shows, in what order. Set with Customize in the dock. Kept for your user on every device.',
    scope: 'user', config: false, type: String, default: '', onChange: value => onChange(GM_DOCK_LAYOUT_KEY, value)
  });
}
