/**
 * Makes a sim token's actor self-contained. An unlinked token inherits its real actor's effects, including a running
 * concentration whose dnd5e links (flags.dnd5e.dependents, and the origin of the effects it created) point at documents
 * on real actors. If the sim creature dropped concentration, dnd5e would try to delete those real effects.
 * isolateActor() removes such effects on the token's synthetic actor only (its ActorDelta), after clearing their links so
 * deleting them cannot cascade. The real actor is never written. Effects that are purely local are kept.
 */
import {MODULE_ID} from './constants.mjs';
const CONC = 'concentrating';
const links = e => (Array.isArray(e.flags?.dnd5e?.dependents) ? e.flags.dnd5e.dependents : []);

/** Prefixes that mean "this actor": the synthetic actor's uuid and the real actor's. */
const ownPrefixes = actor => [actor.uuid, actor.baseActor?.uuid, `Actor.${actor.id}`].filter(Boolean);
const isOwn = (uuid, own) => own.some(p => uuid === p || String(uuid).startsWith(`${p}.`));

/** [{id, name, why}] for effects on this actor that reach outside it. Pure reading. */
export function externalEffects(actor) {
  const own = ownPrefixes(actor), out = [];
  for (const e of [...(actor.effects?.values?.() ?? actor.effects ?? [])]) {
    const origin = typeof e.origin === 'string' ? e.origin : '';
    const concentrating = e.statuses?.has?.(CONC) ?? false;
    const outsideDependents = links(e).some(d => !isOwn(d?.uuid, own));
    const outsideOrigin = /(^|\.)Actor\./.test(origin) && !isOwn(origin, own);
    if (concentrating || links(e).length || outsideDependents || outsideOrigin) {
      out.push({id: e.id, name: e.name, why: concentrating || links(e).length ? 'concentration' : 'origin', hasLinks: links(e).length > 0});
    }
  }
  return out;
}

/** Removes them on the synthetic actor. Returns the plain-words notes to show. Throws only if the actor cannot be written. */
export async function isolateActor(actor, creatureName = actor?.name) {
  if (!actor || !(actor.isToken ?? actor.token)) return [];
  const list = externalEffects(actor);
  if (!list.length) return [];
  const linked = list.filter(e => e.hasLinks).map(e => ({_id: e.id, 'flags.dnd5e.-=dependents': null}));
  if (linked.length) await actor.updateEmbeddedDocuments('ActiveEffect', linked);
  await actor.deleteEmbeddedDocuments('ActiveEffect', list.map(e => e.id));
  return list.map(e => (e.why === 'concentration'
    ? `Ended ${e.name} on ${creatureName} in the copy: its links pointed at real effects.`
    : `Removed ${e.name} from ${creatureName} in the copy: it came from another creature.`));
}

/** Isolates every token of a scene that has an actor. Returns all notes. */
export async function isolateTokens(tokens) {
  const notes = [];
  for (const td of tokens) { if (td?.actor) notes.push(...await isolateActor(td.actor, td.name)); }
  return notes;
}

/** Dot-paths where two plain objects differ (at most `max`). Used to say which real actor field changed during a run. */
export function diffPaths(a, b, path = '', out = [], max = 20) {
  if (out.length >= max) return out;
  if (a === b) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { if (k === '_stats') continue; diffPaths(a[k], b[k], path ? `${path}.${k}` : k, out, max); if (out.length >= max) break; }
    return out;
  }
  out.push(path);
  return out;
}
/** Snapshot of every real actor, keyed by id (name kept for the message). */
export const snapshotActors = actors => new Map([...(actors?.values?.() ?? actors ?? [])].map(a => [a.id, {name: a.name, data: structuredClone(a.toObject())}]));
/** ["Actor name: path", ...] for real actors that differ from the snapshot. */
export function changedActors(before, after) {
  const out = [];
  for (const [id, b] of before) {
    const a = after.get(id);
    if (!a) { out.push(`${b.name}: the actor was deleted`); continue; }
    for (const p of diffPaths(b.data, a.data)) out.push(`${b.name}: ${p}`);
  }
  for (const [id, a] of after) if (!before.has(id)) out.push(`${a.name}: the actor was created`);
  return out.slice(0, 20);
}

const DOWNED = ['dead', 'unconscious'];
const hasAny = (e, list) => list.some(st => e.statuses?.has?.(st) || (Array.isArray(e.statuses) && e.statuses.includes(st)));
const isSimFx = e => Boolean(e.flags?.[MODULE_ID]?.fx ?? e.getFlag?.(MODULE_ID, 'fx'));

/**
 * Effects a previous run (or dnd5e, or a baseline saved after a fight) left on a sim copy: the sim's own condition effects,
 * and the Dead and Unconscious effects when the creature has HP again. Without this a new run could try to add the Dead effect
 * (a fixed _id) a second time. [{id, name}], pure reading.
 */
export function leftoverEffects(actor, {hp = actor?.system?.attributes?.hp?.value} = {}) {
  const out = [];
  for (const e of [...(actor?.effects?.values?.() ?? actor?.effects ?? [])]) {
    if (isSimFx(e) || ((hp ?? 0) > 0 && hasAny(e, DOWNED))) out.push({id: e.id, name: e.name});
  }
  return out;
}

/** Removes them on the sim copy only. Returns plain-words notes. A failed delete is reported in a note, never thrown. */
export async function clearLeftovers(actor, creatureName = actor?.name) {
  if (!actor || !(actor.isToken ?? actor.token)) return [];
  const gone = leftoverEffects(actor);
  if (!gone.length) return [];
  try { await actor.deleteEmbeddedDocuments('ActiveEffect', gone.map(e => e.id)); }
  catch (err) { return [`Could not clear leftover effects on ${creatureName} (${gone.map(e => e.name).join(', ')}): ${err?.message ?? err}.`]; }
  return [`Cleared leftover effects on ${creatureName} from an earlier run: ${gone.map(e => e.name).join(', ')}.`];
}
