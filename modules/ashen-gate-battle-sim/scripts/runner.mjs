/**
 * Starts a run: checks everything, installs the write guard and the chat guard, builds the Foundry world and the
 * engine, and cleans up when the run ends. One run at a time.
 */
import {MODULE_ID, FLAG_RUN} from './constants.mjs';
import {simFlag, assertGM, assertSimScene, guardDecision, classifyWrite, originModules, SimRefusal} from './guards.mjs';
import {participants, setupProblems} from './plan.mjs';
import {createEngine} from './engine.mjs';
import {createFoundryWorld} from './foundry-world.mjs';
import {buildReport} from './report.mjs';
import {snapshotActors, changedActors} from './isolate.mjs';

/** Shared state read by the Foundry hooks that main.mjs registers. */
export const runtime = {active: null, busy: 0, onViolation: null, onWrite: null};

/** Runs fn as the sim's own work: the write guard watches it, and chat made meanwhile is silenced or whispered. */
export async function working(fn, step = '') {
  if (step && runtime.active) runtime.active.step = step;
  runtime.busy++;
  try { return await fn(); } finally { runtime.busy--; }
}

/** Plain-words description of one blocked or allowed write (full text for the report and the console). */
export function describeWrite(e) {
  const verb = e.kind === 'allowed' ? 'Allowed' : 'Blocked';
  const what = e.kind === 'blocked' ? `a change to the real ${e.doc === 'Actor' ? 'actor' : e.doc.toLowerCase()} on ${e.actor}` : `a flag write on the real actor ${e.actor}`;
  const ns = e.namespaces.length ? ` Module namespace${e.namespaces.length === 1 ? '' : 's'}: ${e.namespaces.join(', ')}.` : '';
  const mods = e.modules?.length ? ` Possible originating module${e.modules.length === 1 ? '' : 's'}: ${e.modules.join(', ')}.` : '';
  const paths = e.paths.slice(0, 8).join(', ') + (e.paths.length > 8 ? `, and ${e.paths.length - 8} more` : '');
  return `${verb} ${what}: ${paths}.${ns} It happened${e.step ? ` during ${e.step}` : ''}${e.who ? ` while ${e.who} was acting` : ''}${e.count > 1 ? ` (${e.count} times)` : ''}.${mods}`;
}

/**
 * Hook body for pre-write documents (hook = the Foundry hook name, so we know create, update or delete).
 * Returns false to cancel a write the sim must not make. Every attempt on a real document is recorded once per
 * actor and set of paths. Only a change to system data, items or effects stops the run; a flag-only write by another
 * module is cancelled and listed (or allowed and listed when the Setup rule is on).
 */
export function checkWrite(doc, hook = 'preUpdate', changes = null, options = {}, env = globalThis) {
  const run = runtime.active;
  if (!run || runtime.busy <= 0) return true;
  const verdict = guardDecision(doc, run.sceneId);
  if (verdict.allow) return true;
  const op = /^preCreate/.test(hook) ? 'create' : /^preDelete/.test(hook) ? 'delete' : 'update';
  const c = classifyWrite(doc, {op, changes}, {allowFlags: run.allowFlags === true});
  const key = `${c.kind}|${c.actor}|${[...c.paths].sort().join(',')}`;
  run.blocked ??= new Map();
  let entry = run.blocked.get(key);
  const first = !entry;
  if (first) {
    const stack = (() => { try { return new Error().stack; } catch { return ''; } })();
    entry = {...c, count: 0, step: run.step ?? '', who: run.who ?? '', modules: originModules(stack, options, MODULE_ID, env.game)};
    run.blocked.set(key, entry);
  }
  entry.count++;
  runtime.onWrite?.(entry, first);
  if (c.kind === 'blocked') runtime.onViolation?.(`Guard: stopped. ${describeWrite(entry)} The run was stopped and nothing was written.`);
  return c.allow;
}

/** Health bars on the tokens of a TEST COPY only (the copy is thrown away). A dedicated or real scene is never changed. */
export async function showBarsOnCopy(scene, parts, rules, env = globalThis) {
  if (rules.showBars === false || simFlag(scene)?.kind !== 'copy') return false;
  try {
    await scene.updateEmbeddedDocuments('Token', parts.map(p => ({_id: p.tokenId, displayBars: env.CONST?.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50})));
    return true;
  } catch (err) { console.warn(`${MODULE_ID} | could not show health bars on the test copy`, err); return false; }
}

/** Versions, date and scene name for the header of the full report. */
export function runMeta(scene, env = globalThis) {
  const ids = ['ashen-gate-manager', 'ashen-gate-utilities', 'ashen-gate-profession-ledger', 'ashen-gate-dock'];
  const modules = {[MODULE_ID]: env.game?.modules?.get?.(MODULE_ID)?.version ?? 'unknown'};
  for (const id of ids) { const m = env.game?.modules?.get?.(id); if (m?.active) modules[id] = m.version; }
  return {date: new Date().toISOString().slice(0, 10), sceneName: scene?.name ?? '', foundry: env.game?.version ?? env.game?.data?.version ?? 'unknown', dnd5e: env.game?.system?.version ?? 'unknown', modules};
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
    const start = events.find(e => e.kind === 'start');
    const slim = events.length > 6000 ? [start, ...events.slice(-5999)].filter(Boolean) : events;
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
export async function startRun({scene, setup, speed, onEvent, onState, onSnapshot, env = globalThis}) {
  assertGM(env.game);
  if (runtime.active) throw new SimRefusal('A simulation is already running. Stop it first.', 'busy');
  assertSimScene(scene, {game: env.game});
  const infos = [...(scene.tokens.values?.() ?? scene.tokens)].map(t => ({id: t.id, name: t.name, disposition: t.disposition}));
  const problems = setupProblems(setup, infos);
  if (problems.length) throw new SimRefusal(problems.join('\n'), 'setup');
  const parts = participants(setup, infos);
  for (const p of parts) {
    const td = scene.tokens.get(p.tokenId);
    if (!td?.actor) throw new SimRefusal(`A creature in the setup is no longer on the scene. Check the Creatures list.`, 'missing-token');
    if (td.actorLink === true) throw new SimRefusal(`${td.name} is linked to its actor.`, 'linked');
  }
  if (env.canvas?.scene?.id !== scene.id) await scene.view();
  // Health bars on the tokens of a TEST COPY only (the copy is thrown away; a dedicated or real scene is never changed).
  await showBarsOnCopy(scene, parts, setup.rules, env);
  runtime.active = {sceneId: scene.id, chatCards: setup.rules.chatCards === true, allowFlags: setup.rules.allowFlagWrites === true, who: '', step: '', blocked: new Map()};
  let before = null;
  try { before = snapshotActors(env.game.actors); } catch (err) { console.warn(`${MODULE_ID} | could not snapshot real actors`, err); }
  const markerIds = [...new Set(setup.sides.map(s => s.objective).filter(o => o && ['rescue', 'holdpoint', 'breakthrough'].includes(o.kind) && o.markerId).map(o => o.markerId))];
  const world = createFoundryWorld({scene, parts, rules: setup.rules, markerIds, speed, chatGuard: working, mark: step => { if (runtime.active) runtime.active.step = step; }, problem: text => engine?.problem(text), env});
  const engine = createEngine({world, setup, speed, meta: runMeta(scene, env),
    onEvent: ev => { if (ev.actor?.name && runtime.active) runtime.active.who = ev.actor.name; onEvent?.(ev); }, onState, onSnapshot,
    beforeCleanup: async events => {
      try {
        const writes = [...(runtime.active?.blocked?.values() ?? [])];
        for (const w of writes) engine.record({...w, kind: 'write', verdict: w.kind, text: describeWrite(w)});
        const allowedNs = new Set(writes.filter(w => w.kind === 'allowed').flatMap(w => w.namespaces));
        const changed = (before ? changedActors(before, snapshotActors(env.game.actors)) : []).filter(line => ![...allowedNs].some(ns => line.includes(`: flags.${ns}.`)));
        if (changed.length) { const text = `A real actor changed during the run: ${changed.join('; ')}`; console.warn(`${MODULE_ID} | ${text}`); engine.note(text); }
      } catch (err) { console.warn(`${MODULE_ID} | real actor comparison failed`, err); }
      await storeReport(scene, buildReport(events), events);
    }});
  runtime.onViolation = msg => { env.ui?.notifications?.error(msg.length > 220 ? `${msg.slice(0, 217)}...` : msg); engine.stop(); };
  runtime.onWrite = (e, first) => {
    if (!first) return;
    const full = describeWrite(e);
    console.warn(`${MODULE_ID} | ${full}`, {actor: e.actor, paths: e.paths, namespaces: e.namespaces, modules: e.modules, step: e.step, who: e.who});
    engine.note(full);
    if (e.kind !== 'blocked') env.ui?.notifications?.warn(`Battle Sim ${e.kind === 'allowed' ? 'allowed' : 'blocked'} a flag write on ${e.actor} (${e.namespaces.join(', ')}). Results lists it.`);
  };
  const done = engine.run().then(res => {
    const report = buildReport(res.events);
    return {...res, report};
  }).finally(() => { runtime.active = null; runtime.onViolation = null; runtime.onWrite = null; });
  return {engine, done};
}
