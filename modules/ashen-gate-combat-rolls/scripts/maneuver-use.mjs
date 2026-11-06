/* ---- 0.9.0 Using a maneuver: the one place the maneuver prompt reaches dnd5e. ----
   Item#use runs dnd5e's own use of the Item's activity: it spends the Superiority Die (the activity's consumption), checks it can be used and posts its card.
   `configure: false` skips dnd5e's usage window (the player already chose in the panel). Resolves with dnd5e's results, or a falsy value when dnd5e did not use it. */
export const useManeuverItem = item => item.use({}, {configure: false}, {});
