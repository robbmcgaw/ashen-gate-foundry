/**
 * Window toggling for dock entries. Every dock entry that opens a window is a toggle: the first click opens it, the second closes it, and
 * the button is pressed while the window is open. Other modules need not change: the tracker notices which windows an entry's own open()
 * created, remembers them, and closes them on the next click.
 *
 * How a window is attributed to an entry (all feature-detected, nothing is patched):
 *   - an application instance that appeared in foundry.applications.instances (and legacy ui.windows) while open() ran
 *   - a framed application that rendered while open() ran (a singleton that re-opens is not "new", but it renders)
 *   - the application instance open() returned
 * An entry that registers its own `toggle: {isOpen, close}` bypasses all of this (see dock-core.js activateEntry).
 *
 * Rules:
 *   - first click, nothing of the entry open: open() runs, its windows are remembered, the button is pressed
 *   - the entry's windows are open (tracked, or recognised by a signature learned earlier): the click closes ALL of them. A minimized window is closed too
 *   - the window was already open before the very first click (opened from a sidebar launcher): open() only re-rendered it, so it is closed
 *     again at once, which is what the click meant; its signature is learned so later clicks and the pressed state know it
 *   - a window closed with its own X, or gone, is dropped (closeApplication hooks and a rendered check); the button un-presses
 *   - clicks on one entry are handled in order (a rapid double click opens, then closes); different entries do not wait for each other
 * An open() that returns before its window exists (render() started but not awaited) is covered too: the entry waits a few seconds and the first new
 * framed window that renders is attributed to it.
 * The learned signature is the window's class name plus its static id, kept in this browser's localStorage (nothing in a world).
 */
import { MODULE_ID, LOG } from './config.js';

const RENDER_HOOKS = Object.freeze(['renderApplicationV2', 'renderApplication']);
const CLOSE_HOOKS = Object.freeze(['closeApplicationV2', 'closeApplication']);
/** The Dock's own windows are never an entry's window. */
const IGNORED_IDS = new Set(['agm-dock-setup']);
// v2 (Dock 0.2.13): signatures learned by 0.2.12 and earlier could include another module's window (e.g. Monk's Token Bar), so they are not read any more.
export const SIGNATURE_KEY = `${MODULE_ID}.windowSignatures.v2`;

const isApp = app => Boolean(app) && typeof app === 'object' && typeof app.close === 'function' && app.hasFrame !== false && !IGNORED_IDS.has(app.id ?? app.options?.id);
/** ApplicationV2 render states (14.367): RENDERING 1, RENDERED 2. A window that is still rendering counts as open (it is in the registry and about to show). */
const isAlive = app => isApp(app) && (app.rendered === true || app.state === 1 || app.state === 2 || (app.rendered === undefined && app.state === undefined && Boolean(app.element)));
/**
 * A window's kind: its class name plus the id it keeps from one opening to the next: the class's static DEFAULT_OPTIONS.id, else the instance id when that
 * is a chosen one (not the "<Class>-<n>" id Foundry generates). So a window whose id and class name differ (Class "Dashboard", id "some-module-window")
 * is told apart from other windows of the same class name.
 */
export const signatureOf = app => {
  const ctor = app?.constructor?.name;
  if (!ctor || ctor === 'Object') return null;
  const staticId = app.constructor?.DEFAULT_OPTIONS?.id;
  const own = typeof app.id === 'string' && app.id && !/-\d+$/.test(app.id) ? app.id : '';
  const id = staticId ?? own;
  // No id of its own: the class name alone would match any other module's window of that name, so it is never a signature (the instance is still tracked while it is open).
  return id ? `${ctor}|${id}` : null;
};

export function createWindowTracker({
  getInstances = () => {
    const out = [];
    try { const m = globalThis.foundry?.applications?.instances; if (m) out.push(...(typeof m.values === 'function' ? m.values() : Object.values(m))); } catch { /* none */ }
    try { const w = globalThis.ui?.windows; if (w) out.push(...Object.values(w)); } catch { /* none */ }
    return out;
  },
  hooks = globalThis.Hooks, storage = (() => { try { return globalThis.localStorage ?? null; } catch { return null; } })(),
  sleep = ms => new Promise(r => setTimeout(r, ms)), settleMs = 250, lateMs = 8000, now = () => Date.now(), pollMs = 1000, setTimer = (fn, ms) => { const id = globalThis.setInterval?.(fn, ms); id?.unref?.(); return id; }, clearTimer = id => globalThis.clearInterval?.(id), warn = (...a) => console.warn(LOG, ...a)
} = {}) {
  const tracked = new Map();      // entry id -> Set of apps
  const listeners = new Set();
  const chains = new Map();       // entry id -> promise (clicks on one entry run in order)
  const entries = new Map();      // entry id -> entry (to match learned signatures)
  let signatures = {};
  try { const raw = storage?.getItem?.(SIGNATURE_KEY); const parsed = raw ? JSON.parse(raw) : {}; if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) signatures = parsed; } catch { signatures = {}; }
  const saveSignatures = () => { try { storage?.setItem?.(SIGNATURE_KEY, JSON.stringify(signatures)); } catch { /* the pressed state just is not recognised after a reload */ } };
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch (error) { warn('A window listener failed', error); } } };
  const instances = () => { try { return getInstances().filter(isApp); } catch { return []; } };

  function learn(entryId, apps) {
    const known = new Set(signatures[entryId] ?? []);
    for (const app of apps) { const sig = signatureOf(app); if (sig) known.add(sig); }
    if (known.size !== (signatures[entryId] ?? []).length) { signatures[entryId] = [...known].slice(0, 6); saveSignatures(); }
  }
  /** The entry's windows that are open right now: tracked ones that are still alive plus any instance matching a learned signature. */
  function openWindows(entryId) {
    const found = new Set([...(tracked.get(entryId) ?? [])].filter(isAlive));
    if (tracked.has(entryId)) tracked.set(entryId, new Set(found));
    const sigs = new Set(signatures[entryId] ?? []);
    if (sigs.size) for (const app of instances()) if (isAlive(app) && sigs.has(signatureOf(app))) found.add(app);
    return [...found];
  }
  const isOpen = entryId => openWindows(entryId).length > 0;

  async function closeAll(apps) {
    await Promise.all(apps.map(async app => { try { await app.close(); } catch (error) { warn('A window did not close', error); } }));
  }

  /** Runs open() and works out which windows it brought up: { fresh, again }. fresh = new instances; again = already open before. */
  async function capture(open) {
    const before = new Set(instances());
    const touched = new Set();
    const ids = [];
    const on = app => { if (isApp(app)) touched.add(app); };
    for (const name of RENDER_HOOKS) { try { const id = hooks?.on?.(name, on); if (id !== undefined) ids.push([name, id]); } catch { /* no hook */ } }
    let result;
    const gather = () => {
      const all = new Set([...instances().filter(a => !before.has(a)), ...touched]);
      if (isApp(result)) all.add(result);
      return { fresh: [...all].filter(a => !before.has(a)), again: [...all].filter(a => before.has(a)) };
    };
    try {
      result = await open();
      let seen = gather();
      // open() may return before the window renders: look once more after a short settle.
      if (!seen.fresh.length && !seen.again.length) { await sleep(settleMs); seen = gather(); }
      return { ...seen, result };
    } finally {
      for (const [name, id] of ids) { try { hooks?.off?.(name, id); } catch { /* gone */ } }
    }
  }

  /** The entry's click. Resolves true when it did something (opened or closed), false when open() refused. Never throws for a window problem. */
  // A slow safety net for the pressed state: while any entry has been used, re-read which of them are open and tell the listeners when one changed.
  // It covers a window that finished rendering after the click was handled, a hook that never arrived, and a window closed some other way.
  const lastOpen = new Map();
  let pollId = null;
  // An open() that returns before its window exists (a launcher that starts render() and does not wait for it) and a window slower than the settle
  // wait: the entry stays "waiting" for a while, and the first new framed window that appears is attributed to it. One claim per click.
  const waiting = new Map();      // entry id -> {before:Set, until:number}
  const claim = app => {
    if (!isApp(app)) return false;
    for (const [id, w] of [...waiting]) {
      if (now() > w.until) { waiting.delete(id); continue; }
      if (w.before.has(app)) continue;
      waiting.delete(id);
      tracked.set(id, new Set([...(tracked.get(id) ?? []), app]));
      learn(id, [app]);
      return true;
    }
    return false;
  };
  function poll() {
    if (waiting.size) for (const app of instances()) if (isAlive(app) && claim(app)) break;
    let changed = false;
    for (const id of entries.keys()) { const now = isOpen(id); if (lastOpen.get(id) !== now) { lastOpen.set(id, now); changed = true; } }
    if (changed) emit();
  }
  function startPolling() { if (pollId === null && pollMs > 0) { try { pollId = setTimer(poll, pollMs) ?? null; } catch { pollId = null; } } }

  function toggle(entry) {
    entries.set(entry.id, entry);
    startPolling();
    const run = async () => {
      const open = openWindows(entry.id);
      if (open.length) { await closeAll(open); tracked.delete(entry.id); emit(); return true; }
      const got = await capture(() => entry.open());
      if (got.result === false && !got.fresh.length && !got.again.length) return false;
      waiting.delete(entry.id);
      if (!got.fresh.length && !got.again.length) waiting.set(entry.id, {before: new Set(instances()), until: now() + lateMs});
      // Only a window this open() created (fresh) or returned is ever learned or closed on evidence. A window that merely re-rendered while open()
      // ran (another module's, say Monk's Token Bar refreshing itself) is not this entry's: it is acted on only when it is the single such window.
      const strong = got.fresh.length ? [] : got.again.filter(a => a === got.result);
      const weak = got.fresh.length || strong.length || got.again.length !== 1 ? [] : got.again;
      learn(entry.id, [...got.fresh, ...strong]);
      if (!got.fresh.length && (strong.length || weak.length)) {
        // It was already open: the click meant "close it". open() only re-rendered it.
        await closeAll([...strong, ...weak]); tracked.delete(entry.id); emit(); return true;
      }
      if (got.fresh.length) tracked.set(entry.id, new Set(got.fresh));
      emit();
      return true;
    };
    const prior = chains.get(entry.id) ?? Promise.resolve();
    const next = prior.catch(() => {}).then(run);
    chains.set(entry.id, next.catch(() => {}));
    return next;
  }

  const onClose = app => {
    let changed = false;
    for (const [id, set] of tracked) if (set.delete(app)) { changed = true; if (!set.size) tracked.delete(id); }
    if (changed || signatureMatches(app)) emit();
  };
  const isTracked = app => [...tracked.values()].some(set => set.has(app));
  const signatureMatches = app => { const sig = signatureOf(app); return Boolean(sig) && Object.values(signatures).some(list => list.includes(sig)); };
  const onRendered = app => { if (isApp(app) && (claim(app) || isTracked(app) || signatureMatches(app))) emit(); };
  const hookIds = [];
  for (const name of CLOSE_HOOKS) { try { const id = hooks?.on?.(name, onClose); if (id !== undefined) hookIds.push([name, id]); } catch { /* no hook */ } }
  for (const name of RENDER_HOOKS) { try { const id = hooks?.on?.(name, onRendered); if (id !== undefined) hookIds.push([name, id]); } catch { /* no hook */ } }

  return {
    toggle, isOpen, openWindows,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    poll,
    dispose() { for (const [name, id] of hookIds.splice(0)) { try { hooks?.off?.(name, id); } catch { /* gone */ } } if (pollId !== null) { try { clearTimer(pollId); } catch { /* gone */ } pollId = null; } listeners.clear(); tracked.clear(); waiting.clear(); }
  };
}
