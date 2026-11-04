/**
 * Sim-scene operations. These are the only places the module writes to scenes. Each starts with assertGM() and is
 * confirmed in the window first (labelled danger dialogs). Nothing here touches the source scene of a test copy, a real
 * actor, or the active scene.
 */
import {MODULE_ID, FLAG_SIM, FOLDER_NAME} from './constants.mjs';
import {assertGM, SimRefusal, simFlag, isSimScene, tokenProblems} from './guards.mjs';
import {resetPlan} from './plan.mjs';
import {ensureFolderPath, areaPath} from './ag-folders.mjs';
import {isolateTokens} from './isolate.mjs';

const list = c => (c?.values ? [...c.values()] : c?.contents ? [...c.contents] : Array.isArray(c) ? c : []);
const flagKey = `flags.${MODULE_ID}.${FLAG_SIM}`;
const tokenData = t => { const d = t.toObject(); return d; };

export const listSimScenes = (game = globalThis.game) => list(game?.scenes).filter(isSimScene);

/** Refuses a scene that players could see: the active scene or one a player is viewing. */
function assertHidden(scene, game) {
  if (scene.active) throw new SimRefusal(`${scene.name} is the active scene, so players can see it.`, 'active');
  const viewers = list(game?.users).filter(u => u.active && !u.isGM && u.viewedScene === scene.id);
  if (viewers.length) throw new SimRefusal(`${viewers.map(u => u.name).join(', ')} ${viewers.length === 1 ? 'is' : 'are'} viewing ${scene.name}.`, 'viewed');
}
function assertSquare(scene) {
  if (scene.grid && !(scene.grid.isSquare ?? scene.grid.type === 1)) throw new SimRefusal('Battle Sim moves tokens on square grids only. This scene uses a hex or gridless grid.', 'grid');
}

/** A hidden duplicate named "[Sim] <name>" with unlinked copies of the source tokens and a saved baseline. */
export async function makeTestCopy(source, env = globalThis) {
  assertGM(env.game);
  if (!source) throw new SimRefusal('There is no scene to copy. View the scene you want to copy first.', 'no-scene');
  if (isSimScene(source)) throw new SimRefusal(`${source.name} is already a sim scene.`, 'already-sim');
  assertSquare(source);
  const folder = await ensureFolderPath('Scene', areaPath(FOLDER_NAME), {game: env.game, Folder: env.Folder}).catch(() => null);
  const data = source.toObject();
  delete data._id;
  const tokens = list(source.tokens).filter(t => t.actor).map(t => { const d = tokenData(t); delete d._id; d.actorLink = false; delete d.delta; return d; });
  const skippedTokens = list(source.tokens).length - tokens.length;
  Object.assign(data, {name: `[Sim] ${source.name}`, active: false, navigation: false, ownership: {default: env.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.NONE ?? 0}, folder: folder?.id ?? null, tokens});
  data.flags = {...(data.flags ?? {}), [MODULE_ID]: {[FLAG_SIM]: {kind: 'copy', sourceSceneId: source.id, baseline: []}}};
  const copy = await env.Scene.create(data);
  const notes = await isolateTokens(list(copy.tokens));
  await captureBaseline(copy, env);
  return {scene: copy, skippedTokens, notes};
}

/** Marks a scene the GM built for the purpose. Its tokens become the baseline. Refuses bad tokens, never repairs them. */
export async function markScene(scene, env = globalThis) {
  assertGM(env.game);
  if (isSimScene(scene)) throw new SimRefusal(`${scene.name} is already a sim scene.`, 'already-sim');
  assertHidden(scene, env.game);
  assertSquare(scene);
  const problems = tokenProblems(scene.tokens);
  if (problems.length) throw new SimRefusal(problems.join('\n'), 'bad-tokens');
  const notes = await isolateTokens(list(scene.tokens));
  await scene.update({[flagKey]: {kind: 'dedicated', baseline: list(scene.tokens).map(tokenData)}});
  return {scene, notes};
}

export async function unmarkScene(scene, env = globalThis) {
  assertGM(env.game);
  const flag = simFlag(scene);
  if (!flag) throw new SimRefusal(`${scene.name} is not a sim scene.`, 'not-sim');
  if (flag.kind === 'copy') throw new SimRefusal('A test copy cannot be unmarked. Discard it instead.', 'copy');
  await scene.update({[`flags.${MODULE_ID}.-=${FLAG_SIM}`]: null, [`flags.${MODULE_ID}.-=setupJson`]: null});
  return scene;
}

/** Deletes a test copy with its combats and sim chat. The source scene is never touched. */
export async function discardCopy(scene, env = globalThis) {
  assertGM(env.game);
  const flag = simFlag(scene);
  if (flag?.kind !== 'copy') throw new SimRefusal(`${scene?.name ?? 'This scene'} is not a test copy, so it cannot be discarded here.`, 'not-copy');
  await deleteSimDocuments(scene, env);
  await scene.delete();
}

export async function captureBaseline(scene, env = globalThis) {
  assertGM(env.game);
  const flag = simFlag(scene);
  if (!flag) throw new SimRefusal(`${scene.name} is not a sim scene.`, 'not-sim');
  const problems = tokenProblems(scene.tokens);
  if (problems.length) throw new SimRefusal(problems.join('\n'), 'bad-tokens');
  await scene.update({[flagKey]: {...flag, baseline: list(scene.tokens).map(tokenData)}});
}

async function deleteSimDocuments(scene, env) {
  const combats = list(env.game.combats).filter(c => (c.scene?.id ?? c.scene) === scene.id).map(c => c.id);
  const messages = list(env.game.messages).filter(m => m.getFlag?.(MODULE_ID, 'runId') === scene.id).map(m => m.id);
  if (combats.length) await env.Combat.deleteDocuments(combats);
  if (messages.length) await env.ChatMessage.deleteDocuments(messages);
  return {combats, messages};
}

/**
 * A baseline saved after a fight can carry the Dead or Unconscious effect (a fixed _id) or the sim's own condition effects in a
 * token's delta. A reset must not bring them back, so they are left out of the recreated token.
 */
export function withoutDownedEffects(token) {
  const t = structuredClone(token);
  const effects = t.delta?.effects;
  if (Array.isArray(effects)) {
    t.delta.effects = effects.filter(e => !(e.statuses ?? []).some(s => s === 'dead' || s === 'unconscious') && !e.flags?.[MODULE_ID]?.fx);
  }
  return t;
}

/** Puts the scene back to its baseline: fresh tokens (fresh deltas), no combats, no sim chat. */
export async function resetScene(scene, env = globalThis) {
  assertGM(env.game);
  const flag = simFlag(scene);
  if (!flag) throw new SimRefusal(`${scene.name} is not a sim scene.`, 'not-sim');
  assertHidden(scene, env.game);
  if (!flag.baseline?.length) throw new SimRefusal('This scene has no saved baseline. Save the baseline first.', 'no-baseline');
  const plan = resetPlan({currentTokenIds: list(scene.tokens).map(t => t.id), baseline: flag.baseline});
  await deleteSimDocuments(scene, env);
  if (plan.deleteTokenIds.length) await scene.deleteEmbeddedDocuments('Token', plan.deleteTokenIds);
  if (plan.createTokens.length) await scene.createEmbeddedDocuments('Token', plan.createTokens.map(withoutDownedEffects), {keepId: true});
  const notes = await isolateTokens(list(scene.tokens));
  return {...plan, notes};
}

/** Adds `count` unlinked tokens of a world actor on free cells near the middle of the scene. */
export async function addCreature(scene, actor, count = 1, env = globalThis) {
  assertGM(env.game);
  if (!isSimScene(scene)) throw new SimRefusal(`${scene.name} is not a sim scene.`, 'not-sim');
  const grid = scene.grid, rect = scene.dimensions?.sceneRect;
  const taken = new Set(list(scene.tokens).map(t => { const o = grid.getOffset({x: t.x + 1, y: t.y + 1}); return `${o.i},${o.j}`; }));
  const mid = grid.getOffset({x: (rect?.x ?? 0) + (rect?.width ?? 0) / 2, y: (rect?.y ?? 0) + (rect?.height ?? 0) / 2});
  const docs = [];
  for (let r = 0; docs.length < count && r < 40; r++) {
    for (let di = -r; di <= r && docs.length < count; di++) for (let dj = -r; dj <= r && docs.length < count; dj++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const cell = {i: mid.i + di, j: mid.j + dj};
      const k = `${cell.i},${cell.j}`;
      if (taken.has(k)) continue;
      taken.add(k);
      const p = grid.getTopLeftPoint(cell);
      const td = await actor.getTokenDocument({x: p.x, y: p.y, actorLink: false});
      const d = td.toObject(); delete d._id; d.actorLink = false; delete d.delta;
      docs.push(d);
    }
  }
  if (!docs.length) throw new SimRefusal('There is no free space to place the creature.', 'no-space');
  const created = await scene.createEmbeddedDocuments('Token', docs);
  return {tokens: created, notes: await isolateTokens(list(created))};
}

export const saveSetup = (scene, setup) => scene.update({[`flags.${MODULE_ID}.setupJson`]: JSON.stringify(setup)});
export function readSetupJson(scene) {
  try { return JSON.parse(scene?.getFlag?.(MODULE_ID, 'setupJson') ?? scene?.flags?.[MODULE_ID]?.setupJson ?? '{}'); } catch { return {}; }
}
