/**
 * Robb's Q3 (instead of "Travel moves the marker"): when the GM ACTIVATES a Scene that is one of a place's linked scenes (a Location's `sceneUuids`), that
 * place becomes the party's Active place (the existing Active switch, "Your party is here", api.activeLocations() and the
 * `ashen-gate-locations.activeChanged` notice), and Active is cleared on every other place. Pure rules plus a small handler; no Foundry globals (main.mjs
 * supplies them).
 *
 *  - Only activation counts: Foundry's `updateScene` with `active: true`. Viewing a scene (Scene#view, the Codex's View scene) never changes anything.
 *  - Only the primary GM's client writes, so several connected GMs never write twice.
 *  - A scene linked to several places changes nothing: the GM gets a notice naming them (the module never guesses).
 *  - A Hidden (or never published) place cannot be Active (api.setLocationActive's rule): nothing changes and the GM is told.
 *  - The GM Setup switch "Activating a place's scene marks the party there" (on by default) turns it off.
 *  - Travel's own "Party is in" is a separate thing and is not touched here.
 */
export const SCENE_MARKS_SETTING = 'sceneMarksParty';

/** The uuid spellings a Scene may be linked by: its uuid and the world form `Scene.<id>`. */
export function sceneRefsOf(scene) {
  const out = new Set();
  if (typeof scene?.uuid === 'string' && scene.uuid) out.add(scene.uuid);
  if (typeof scene?.id === 'string' && scene.id) out.add(`Scene.${scene.id}`);
  return out;
}

/**
 * What activating `scene` should do to the GM's location records.
 * Returns {kind: 'none'} (no place links it), {kind: 'many', places: [{id, name}]}, {kind: 'hidden', place}, {kind: 'same', place} (already the only Active
 * place) or {kind: 'set', place, clear: [ids of the other Active places]}.
 */
export function planSceneActive(scene, locations) {
  const refs = sceneRefsOf(scene);
  if (!refs.size) return {kind: 'none'};
  const live = (Array.isArray(locations) ? locations : []).filter(l => l && !l.archived);
  const linked = live.filter(l => (Array.isArray(l.sceneUuids) ? l.sceneUuids : []).some(u => refs.has(u)));
  if (!linked.length) return {kind: 'none'};
  const place = l => ({id: l.id, name: l.name});
  if (linked.length > 1) return {kind: 'many', places: linked.map(place).sort((a, b) => a.name.localeCompare(b.name))};
  const [target] = linked;
  if (target.state === 'hidden' || !target.published) return {kind: 'hidden', place: place(target)};
  const clear = live.filter(l => l.active === true && l.id !== target.id).map(l => l.id);
  if (target.active === true && !clear.length) return {kind: 'same', place: place(target)};
  return {kind: 'set', place: place(target), clear};
}

/**
 * deps: {isPrimaryGM(), enabled() -> the GM Setup switch, readAll() -> GM location records, writeAll(records) -> Promise, notify?(text) (GM only, this client),
 * log?(text)}. onUpdateScene is the `updateScene` hook. Resolves the plan it acted on (or null when it ignored the event). Never throws.
 */
export function createSceneParty(deps) {
  const say = text => { try { deps.notify?.(text); } catch { /* a notice is never worth a failure */ } };
  return {
    async onUpdateScene(scene, changes) {
      try {
        if (changes?.active !== true) return null;              // activation only; Scene#view writes nothing
        if (deps.isPrimaryGM?.() !== true) return null;         // one writer
        if (deps.enabled?.() === false) return null;
        const all = deps.readAll();
        const plan = planSceneActive(scene, all);
        if (plan.kind === 'many') {
          const names = plan.places.map(p => p.name).join(', ');
          say(`${scene?.name ? `The scene ${scene.name}` : 'That scene'} is linked to several places (${names}), so the party marker was not moved. Mark the right place Active yourself.`);
          deps.log?.(`scene ${scene?.id} activated; linked to several places (${plan.places.map(p => p.id).join(', ')}); Active unchanged`);
        } else if (plan.kind === 'hidden') {
          say(`${plan.place.name} is hidden, so it was not marked as where the party is. Reveal it, then mark it Active.`);
        } else if (plan.kind === 'set') {
          for (const l of all) if (l.id === plan.place.id) l.active = true; else if (plan.clear.includes(l.id)) l.active = false;
          await deps.writeAll(all);
        }
        return plan;
      } catch (err) {
        deps.log?.(`marking the party at an activated scene's place failed: ${err?.message ?? err}`);
        return null;
      }
    }
  };
}
