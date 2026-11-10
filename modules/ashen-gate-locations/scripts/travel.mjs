/**
 * 0.33.0 "Travel": a user views a scene linked to a location. Pure rules here; the API wraps them (api.mjs), the window and the map pins call the API.
 *
 * Navigation is `Scene#view()` for the current user only. It never activates a scene and never moves anyone else.
 * Who may travel where:
 *  - GM: every linked scene that still resolves. No other rule.
 *  - Player: only a Revealed location they can read (their player view carries `travelScenes`, set by the GM at Publish from the per-scene
 *    switch "Players can travel here", default off), and only scenes this client can resolve AND is allowed to view. A scene the player
 *    cannot view is skipped silently: it is not named, counted or hinted at. Unidentified and Hidden locations never offer Travel.
 * "Allowed to view" for a player (conservative): the scene is in the Scenes bar for everyone (`navigation`), or the player has Observer
 * permission on it. A scene the server withholds from the player's client does not resolve at all, so it is skipped by the first check.
 */
export const TRAVEL_UNAVAILABLE = "There's no scene to view for that location.";

/** Can this user view the scene? GM: any scene. Player: navigation true, or Observer (or better) permission. */
export function sceneViewable(scene, user) {
  if (!scene || typeof scene.view !== 'function') return false;
  if (user?.isGM) return true;
  if (scene.navigation === true) return true;
  try { return scene.testUserPermission?.(user, 'OBSERVER') === true; } catch { return false; }
}

/**
 * The scenes this user may travel to: [{uuid, name, scene}] sorted by name. `uuids` is the GM's sceneUuids (GM) or the view's travelScenes (player).
 * `resolve(uuid)` returns a Scene or null/throws.
 */
export function travelOptions(uuids, {resolve, user}) {
  const out = [];
  for (const uuid of new Set(Array.isArray(uuids) ? uuids : [])) {
    let scene = null;
    try { scene = resolve(uuid); } catch { scene = null; }
    if (sceneViewable(scene, user)) out.push({uuid, name: String(scene.name ?? ''), scene});
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Button/menu text (0.60.0, was "Travel" / "Travel to scene…"): "View scene" for one scene, "View scene…" when the user has to choose. The Travel tab
 * (spending the party's actions) keeps the name Travel; this one only opens a scene for the user. The API names (travelScenes, travelToLocation) stay.
 */
export const travelLabel = count => (count > 1 ? 'View scene…' : 'View scene');
/** The tooltip on every View scene control. */
export const VIEW_SCENE_TIP = "Opens the place's scene for you only; the party doesn't move.";

/**
 * 0.46.0: is this a saved, top-level Scene document (not a temporary copy, a compendium entry or an index row)? Used to guard embedded-document writes.
 * Permissive for objects that simply do not carry the Foundry markers (a missing field never counts against a scene).
 */
export function isPersistedScene(scene) {
  if (!scene || !scene.id) return false;
  if (scene.isTemporary === true || scene.pack || scene.isEmbedded === true) return false;
  return true;
}

/**
 * 0.46.0: ONE structured line for a failed Scene#view (console.warn only; ids and flags, no secrets, no world data).
 * `state` is deps.sceneState() (viewingId, loading, ready); `inFlight` tells whether another view was already running.
 */
export function viewDiagnostics(scene, err, {state = null, inFlight = false, collection = globalThis.game?.scenes} = {}) {
  let same = null;
  try { same = scene?.id ? collection?.get?.(scene.id) === scene : null; } catch { same = null; }
  const safe = fn => { try { return fn(); } catch { return null; } };
  return {
    sceneId: scene?.id ?? null,
    isCollectionDocument: same,
    collection: safe(() => scene?.collection?.name ?? null),
    pack: safe(() => scene?.pack ?? null),
    isEmbedded: safe(() => scene?.isEmbedded ?? null),
    parent: safe(() => scene?.parent ? String(scene.parent.documentName ?? scene.parent.id ?? 'parent') : null),
    canvasLoading: state ? !!state.loading : null,
    canvasReady: state ? !!state.ready : null,
    viewingSceneId: state?.viewingId ?? null,
    viewInFlight: !!inFlight,
    error: String(err?.message ?? err ?? '')
  };
}
