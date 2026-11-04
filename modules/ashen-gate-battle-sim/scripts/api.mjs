/**
 * Public API: game.modules.get('ashen-gate-battle-sim').api. Every function checks assertGM() first and throws a
 * SimRefusal for anyone else, so the GM-only rule holds even if the window is bypassed.
 */
import {VERSION, MODULE_ID} from './constants.mjs';
import {assertGM, assertSimScene, runBlockedReason, isSimScene, simFlag} from './guards.mjs';
import * as ops from './scene-ops.mjs';
import {startRun, loadLastRun, runtime} from './runner.mjs';
import {summaryText} from './report.mjs';
import {multiattackProblems, multiattackHint} from './foundry-world.mjs';

const gm = fn => (...args) => { assertGM(globalThis.game); return fn(...args); };

/** Whispers the summary to every GM. Never public. */
export async function postSummary(report, env = globalThis) {
  assertGM(env.game);
  if (!report) return null;
  const whisper = env.ChatMessage.getWhisperRecipients('GM').map(u => u.id);
  const lines = summaryText(report).split('\n').map(l => `<p>${l.replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]))}</p>`).join('');
  return env.ChatMessage.create({content: `<h3>Battle Sim</h3>${lines}`, whisper, speaker: {alias: 'Battle Sim'}, flags: {[MODULE_ID]: {summary: true}}});
}

const asList = c => (c?.values ? [...c.values()] : c?.contents ? [...c.contents] : Array.isArray(c) ? c : c ? [c] : []);

/**
 * Read-only Multiattack data check. Accepts a Scene (its tokens' actors), an Actor, or a list or collection of actors or
 * tokens. Returns rows {creature, feature, problem, hint}; never writes and never guesses attacks from text.
 */
export function checkRoster(subject) {
  const items = subject?.tokens ? asList(subject.tokens) : asList(subject);
  const rows = [];
  for (const it of items) {
    const actor = it?.actor ?? it;
    if (!actor?.items) continue;
    for (const m of multiattackProblems(actor)) rows.push({creature: it?.actor ? (it.name ?? actor.name) : actor.name, feature: m.feature, problem: m.problem, hint: multiattackHint});
  }
  return rows;
}

export function createApi({open, appearanceLook}) {
  return {
    version: VERSION,
    // Not GM-gated: it reads and writes only this device's "Use the default look" setting (General Manager's Module looks, ag-appearance/1).
    appearanceLook,
    checkRoster: gm(subject => checkRoster(subject)),
    open: gm(open),
    isRunning: () => Boolean(runtime.active),
    isSimScene: gm(scene => isSimScene(scene)),
    simInfo: gm(scene => simFlag(scene)),
    listSimScenes: gm(() => ops.listSimScenes()),
    runBlockedReason: gm(scene => runBlockedReason(scene)),
    assertSimScene: gm(scene => assertSimScene(scene)),
    makeTestCopy: gm(scene => ops.makeTestCopy(scene)),
    markScene: gm(scene => ops.markScene(scene)),
    unmarkScene: gm(scene => ops.unmarkScene(scene)),
    discardCopy: gm(scene => ops.discardCopy(scene)),
    saveBaseline: gm(scene => ops.captureBaseline(scene)),
    resetScene: gm(scene => ops.resetScene(scene)),
    addCreature: gm((scene, actor, count) => ops.addCreature(scene, actor, count)),
    saveSetup: gm((scene, setup) => ops.saveSetup(scene, setup)),
    readSetup: gm(scene => ops.readSetupJson(scene)),
    run: gm(opts => startRun(opts)),
    lastRun: gm(scene => loadLastRun(scene)),
    postSummary: gm(report => postSummary(report))
  };
}
