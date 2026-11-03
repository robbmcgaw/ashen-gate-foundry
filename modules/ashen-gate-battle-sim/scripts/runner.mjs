/**
 * Starts a run: checks everything, installs the write guard and the chat guard, builds the Foundry world and the
 * engine, and cleans up when the run ends. One run at a time.
 */
import {MODULE_ID, FLAG_RUN} from './constants.mjs';
import {assertGM, assertSimScene, guardDecision, SimRefusal} from './guards.mjs';
import {participants, setupProblems} from './plan.mjs';
import {createEngine} from './engine.mjs';
import {createFoundryWorld} from './foundry-world.mjs';
import {buildReport} from './report.mjs';
import {snapshotActors, changedActors} from './isolate.mjs';

/** Shared state read by the Foundry hooks that main.mjs registers. */
export const runtime = {active: null, busy: 0, onViolation: null};

/** Runs fn as the sim's own work: the write guard watches it, and chat made meanwhile is silenced or whispered. */
export async function working(fn) {
  runtime.busy++;
  try { return await fn(); } finally { runtime.busy--; }
}

/** Hook body for pre-write documents. Returns false to cancel a write the sim must not make. */
export function checkWrite(doc) {
  const run = runtime.active;
  if (!run || runtime.busy <= 0) return true;
  const verdict = guardDecision(doc, run.sceneId);
  if (verdict.allow) return true;
  runtime.onViolation?.(`Guard: ${verdict.reason}${run.who ? ` while ${run.who} was acting` : ''}. A copied creature still pointed at a real document (for example a running concentration). The run was stopped and nothing was written.`);
  return false;
}

/** Hook body for new chat messages: while the sim is working they are dropped, or kept as GM whispers when cards are on. */
export function checkChat(message, env = globalThis) {
  const run = runtime.active;
  if (!run || runtime.busy <= 0) return true;
  if (!run.chatCards) return false;
  const gms = env.ChatMessage?.getWhisperRecipients?.('GM')?.map(u => u.id) ?? [];
  message.updateSource?.({whisper: gms, flags: {[MODULE_ID]: {[FLAG_RUN]: run.sceneId}}});
  return true;
}

/** The last report is kept on the sim scene (never in a world setting, which every player's client receives). */
export function storeReport(scene, report, events) {
  try {
    const slim = events.length > 1500 ? events.slice(-1500) : events;
    return scene.update({[`flags.${MODULE_ID}.lastRunJson`]: JSON.stringify({report, events: slim})});
  } catch (err) { console.warn(`${MODULE_ID} | could not store the report`, err); }
}
export function loadLastRun(scene) {
  try { const v = JSON.parse(scene?.getFlag?.(MODULE_ID, 'lastRunJson') ?? scene?.flags?.[MODULE_ID]?.lastRunJson ?? 'null'); return v?.report ? v : null; } catch { return null; }
}

/**
 * Validates and starts a run. Returns {engine, done}. Throws SimRefusal with a plain message when it may not run.
 * `speed` is a function so the speed can change while running.
 */
export async function startRun({scene, setup, speed, onEvent, onState, env = globalThis}) {
  assertGM(env.game);
  if (runtime.active) throw new SimRefusal('A simulation is already running. Stop it first.', 'busy');
  assertSimScene(scene, {game: env.game});
  const problems = setupProblems(setup);
  if (problems.length) throw new SimRefusal(problems.join('\n'), 'setup');
  const parts = participants(setup);
  for (const p of parts) {
    const td = scene.tokens.get(p.tokenId);
    if (!td?.actor) throw new SimRefusal(`A creature in the setup is no longer on the scene. Check the Creatures list.`, 'missing-token');
    if (td.actorLink === true) throw new SimRefusal(`${td.name} is linked to its actor.`, 'linked');
  }
  if (env.canvas?.scene?.id !== scene.id) await scene.view();
  runtime.active = {sceneId: scene.id, chatCards: setup.rules.chatCards === true, who: ''};
  let before = null;
  try { before = snapshotActors(env.game.actors); } catch (err) { console.warn(`${MODULE_ID} | could not snapshot real actors`, err); }
  const world = createFoundryWorld({scene, parts, rules: setup.rules, speed, chatGuard: working, env});
  const engine = createEngine({world, setup, speed, onEvent: ev => { if (ev.actor?.name && runtime.active) runtime.active.who = ev.actor.name; onEvent?.(ev); }, onState,
    beforeCleanup: async events => {
      try {
        const changed = before ? changedActors(before, snapshotActors(env.game.actors)) : [];
        if (changed.length) { const text = `A real actor changed during the run: ${changed.join('; ')}`; console.warn(`${MODULE_ID} | ${text}`); engine.note(text); }
      } catch (err) { console.warn(`${MODULE_ID} | real actor comparison failed`, err); }
      await storeReport(scene, buildReport(events), events);
    }});
  runtime.onViolation = msg => { env.ui?.notifications?.error(msg); engine.note(msg); engine.stop(); };
  const done = engine.run().then(res => {
    const report = buildReport(res.events);
    return {...res, report};
  }).finally(() => { runtime.active = null; runtime.onViolation = null; });
  return {engine, done};
}
