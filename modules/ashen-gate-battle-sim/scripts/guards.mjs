/**
 * Permission and safety checks. Pure functions over plain data or Foundry documents, so they can be tested with stand-ins.
 * Every Battle Sim entry point (window, API, scene operations, run) starts with assertGM(); every run starts with
 * assertSimScene(). Bad data is refused with a message that says what to fix, never repaired by code.
 */
import {MODULE_ID, FLAG_SIM} from './constants.mjs';

export class SimRefusal extends Error {
  constructor(message, code = 'refused') {
    super(message);
    this.name = 'SimRefusal';
    this.code = code;
  }
}

/** Throws unless the current user is a GM. */
export function assertGM(game = globalThis.game) {
  if (!game?.user?.isGM) throw new SimRefusal('Only the GM can use Battle Sim.', 'not-gm');
  return true;
}

/** The sim flag on a scene, or null. */
export function simFlag(scene) {
  const flag = scene?.getFlag?.(MODULE_ID, FLAG_SIM) ?? scene?.flags?.[MODULE_ID]?.[FLAG_SIM] ?? null;
  return flag && typeof flag === 'object' ? flag : null;
}
export const isSimScene = scene => Boolean(simFlag(scene));

const values = c => (c?.values ? [...c.values()] : c?.contents ? [...c.contents] : Array.isArray(c) ? c : []);
const label = token => token?.name || 'A token';

/**
 * Problems with the tokens on a scene that stop a run. Each is a sentence that says what to change.
 * Tokens that are not in the sim still count: a linked token anywhere on the scene is refused (design 2.4).
 */
export function tokenProblems(tokens) {
  const out = [];
  for (const token of values(tokens)) {
    if (token.actorLink === true) out.push(`${label(token)} is linked to its actor, so the sim would change the real actor. Turn off Link Actor Data in the token's settings (Identity tab), or delete the token and use Add creature… instead.`);
    else if (!token.actor) out.push(`${label(token)} has no actor. Delete the token or give it an actor.`);
  }
  return out;
}

/**
 * Throws a SimRefusal unless a run may start on this scene. Returns the sim flag.
 * Refuses: non-GM, no sim flag, the active scene, a scene players are viewing, a scene whose own source is itself,
 * a scene with a combat the sim did not make, a grid that is not square, and any linked or actorless token.
 */
export function assertSimScene(scene, {game = globalThis.game} = {}) {
  assertGM(game);
  if (!scene) throw new SimRefusal('There is no scene to run on. View a sim scene first.', 'no-scene');
  const flag = simFlag(scene);
  if (!flag) throw new SimRefusal(`${scene.name} is not a sim scene. Make a test copy of it, or mark it as a sim scene, in Setup.`, 'not-sim');
  if (scene.active) throw new SimRefusal(`${scene.name} is the active scene, so players can see it. Run on a test copy instead.`, 'active');
  if (flag.sourceSceneId && flag.sourceSceneId === scene.id) throw new SimRefusal(`${scene.name} lists itself as its own source. Make a fresh test copy.`, 'self-source');
  const viewers = values(game?.users).filter(u => u.active && !u.isGM && u.viewedScene === scene.id);
  if (viewers.length) throw new SimRefusal(`${viewers.map(u => u.name).join(', ')} ${viewers.length === 1 ? 'is' : 'are'} viewing ${scene.name}. Ask them to leave it first.`, 'viewed');
  const grid = scene.grid;
  if (grid && !(grid.isSquare ?? grid.type === 1)) throw new SimRefusal('Battle Sim moves tokens on square grids only. This scene uses a hex or gridless grid.', 'grid');
  const foreign = values(game?.combats).filter(c => (c.scene?.id ?? c.scene) === scene.id && !c.getFlag?.(MODULE_ID, 'runId') && !c.flags?.[MODULE_ID]?.runId);
  if (foreign.length) throw new SimRefusal(`${scene.name} already has a combat that the sim did not make. End or delete it first.`, 'foreign-combat');
  const problems = tokenProblems(scene.tokens);
  if (problems.length) throw new SimRefusal(problems.join('\n'), 'bad-tokens');
  return flag;
}

/** Why Run is disabled for a scene, or '' when it may run. Never throws. */
export function runBlockedReason(scene, opts) {
  try { assertSimScene(scene, opts); return ''; } catch (err) { return err.message; }
}

/** Walks up from an Actor, Item, ActiveEffect or ActorDelta to the actor that owns it (or null). */
export function owningActor(doc) {
  let d = doc;
  for (let i = 0; d && i < 6; i++) {
    const name = d.documentName ?? d.constructor?.documentName;
    if (name === 'Actor') return d;
    if (name === 'ActorDelta') return d.syntheticActor ?? d.parent?.actor ?? d;
    d = d.parent;
  }
  return null;
}

/** True when this actor is an unlinked token's synthetic actor on the given scene. */
export function isSimTokenActor(actor, simSceneId) {
  if (!actor) return false;
  const synthetic = actor.isToken === true || actor.token != null;
  const sceneId = actor.token?.parent?.id ?? actor.parent?.parent?.id ?? null;
  return synthetic && sceneId === simSceneId;
}

/**
 * Write-guard decision for one document that is about to change while a run is working.
 * Actors, items, effects and deltas may change only when they belong to a synthetic token actor on the sim scene.
 * Tokens, combats and combatants may change only on the sim scene.
 * Returns {allow, reason}.
 */
export function guardDecision(doc, simSceneId) {
  const name = doc?.documentName ?? doc?.constructor?.documentName;
  if (['Actor', 'Item', 'ActiveEffect', 'ActorDelta'].includes(name)) {
    const actor = owningActor(doc);
    if (isSimTokenActor(actor, simSceneId) || (name === 'ActorDelta' && (doc.parent?.parent?.id ?? null) === simSceneId)) return {allow: true, reason: ''};
    return {allow: false, reason: `a real ${name === 'Actor' ? 'actor' : name.toLowerCase()} (${doc?.name ?? 'unnamed'}) was about to change`};
  }
  if (['Token', 'Combat', 'Combatant'].includes(name)) {
    const sceneId = name === 'Combat' ? (doc.scene?.id ?? doc.scene) : name === 'Combatant' ? (doc.parent?.scene?.id ?? doc.parent?.scene) : doc.parent?.id;
    if (sceneId === simSceneId) return {allow: true, reason: ''};
    return {allow: false, reason: `a ${name.toLowerCase()} on another scene was about to change`};
  }
  return {allow: true, reason: ''};
}

/** Namespaces the sim never lets another module write on a real actor, even with the flag toggle on. */
export const isOwnNamespace = ns => /^ashen-gate-/.test(ns) || ns === 'dnd5e' || ns === 'core';

/** Dotted paths of a (possibly nested) update object. Foundry may already hand over flat or nested keys. */
export function flattenPaths(obj, prefix = '', out = []) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) { if (prefix) out.push(prefix); return out; }
  const keys = Object.keys(obj);
  if (!keys.length && prefix) { out.push(prefix); return out; }
  for (const k of keys) flattenPaths(obj[k], prefix ? `${prefix}.${k}` : k, out);
  return out;
}

const IGNORED = /^(_id|_stats(\.|$))/;

/**
 * Classifies a write that guardDecision refused.
 *   kind 'blocked'  system data, items, effects or anything else on a real document: always cancelled, stops the run.
 *   kind 'flags'    an update that touches only flags of namespaces that are not ashen-gate-*, dnd5e or core, on a real actor:
 *                   cancelled and listed, the run goes on.
 *   kind 'allowed'  the same, when "Allow other modules' flag writes" is on: let through and listed.
 * Returns {kind, allow, actor, doc, paths, namespaces}.
 */
export function classifyWrite(doc, {op = 'update', changes = null} = {}, {allowFlags = false} = {}) {
  const name = doc?.documentName ?? doc?.constructor?.documentName ?? 'document';
  const actor = owningActor(doc);
  const base = {actor: actor?.name ?? doc?.name ?? 'an unnamed document', doc: name, paths: [], namespaces: []};
  if (name === 'Actor' && op === 'update') {
    const paths = flattenPaths(changes).filter(p => !IGNORED.test(p));
    const flagsOnly = paths.length > 0 && paths.every(p => p.startsWith('flags.'));
    const namespaces = [...new Set(paths.filter(p => p.startsWith('flags.')).map(p => p.split('.')[1]))];
    if (flagsOnly && namespaces.length && namespaces.every(ns => !isOwnNamespace(ns))) {
      return {...base, paths, namespaces, kind: allowFlags ? 'allowed' : 'flags', allow: allowFlags};
    }
    return {...base, paths, namespaces, kind: 'blocked', allow: false};
  }
  const paths = op === 'update' ? flattenPaths(changes).filter(p => !IGNORED.test(p)) : [`(${op} ${name}${doc?.name ? ` "${doc.name}"` : ''})`];
  return {...base, paths, kind: 'blocked', allow: false};
}

/** Module ids named in a stack trace (/modules/<id>/) or used as keys in write options, minus this module. */
export function originModules(stack = '', options = {}, selfId = MODULE_ID, game = globalThis.game) {
  const found = new Set([...String(stack).matchAll(/\/modules\/([a-z0-9_-]+)\//gi)].map(m => m[1]));
  for (const k of Object.keys(options ?? {})) if (game?.modules?.has?.(k)) found.add(k);
  found.delete(selfId);
  return [...found];
}
