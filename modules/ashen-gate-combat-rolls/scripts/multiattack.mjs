/* ---- 0.3.0 Multiattack: the flow (the Foundry side). ----
   After a Multiattack feature with a valid flag is used (dnd5e posts its card), the panel opens on a step that picks one of the flag's options. Each attack is then
   rolled on the player's click by calling dnd5e's Activity#use for that attack, exactly as the player would from the sheet, so ammunition, charges and recharge are
   taken once per attack by dnd5e (Robb approved calling use here; the single-attack panel never does). The attack's roll opens as the usual attack surface, linked to
   the run; Continue returns to the sequence. "Roll all remaining attacks" chains them without stopping. An absent or invalid flag opens nothing. */
import {readFlag, multiattackOptions, newRun, startRun, setTarget, currentAttack, remaining, finishCurrent, skipCurrent, canStart, PHASE, footerForRun} from './multiattack-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
export const GRACE_MS = 1500;

/** The creature's own single attacks: {name, key, avg, activity, item}. One entry per feature or weapon that has an attack activity. */
export function singlesOf(actor, except) {
  const items = safe(() => [...(actor?.items?.values?.() ?? actor?.items ?? [])], []);
  const out = [];
  for (const item of items) {
    if (!item || item === except) continue;
    const acts = safe(() => [...(item.system?.activities?.values?.() ?? item.system?.activities ?? [])], []);
    const activity = acts.find(a => a?.type === 'attack' && typeof a.use === 'function');
    if (!activity) continue;
    const avg = safe(() => Number(activity.damage?.parts?.[0]?.average ?? activity.damage?.parts?.[0]?.number * (activity.damage?.parts?.[0]?.denomination + 1) / 2) || 0, 0);
    out.push({name: String(item.name ?? ''), key: String(item.id ?? item.name), avg, activity, item});
  }
  return out;
}

/**
 * @param {object} host what the panel gives the flow: {getSession, setSession, render, showPanel, closePanel, warn, targetChoices(), focusTarget(uuid), isOwner(actor)}
 */
export function createMultiattack(host) {
  let run = null, singles = [], seq = 0;
  const viewSession = (r, activity) => ({id: `agp-m${++seq}`, kind: 'multi', step: 'multi', type: 'attack', activity, item: activity?.item, actor: r.actor, run: r, ui: {fold: false, menu: false, hist: false, ask: false, source: '', open: {}, note: ''}, form: {mode: 0, toggles: {}, touched: {}, selects: {}, fields: {}}, hist: null, effects: [], grantNotes: []});
  const active = () => run;
  const show = () => { const v = host.getSession(); if (v?.kind === 'multi' && v.run === run) { host.render(); return; } host.setSession(run.view); host.render(); };

  /** dnd5e.postUseActivity: open the step when this use is a Multiattack feature with a valid flag. Returns true when it did. */
  async function startFromUse(activity, usageConfig) {
    try {
      if (usageConfig?.agPanel || !readFlag(activity?.item)) return false;
      const actor = activity.actor ?? activity.item?.actor;
      if (!actor || host.isOwner?.(actor) === false) return false;
      const all = singlesOf(actor, activity.item);
      const found = multiattackOptions(activity.item, all);
      if (!found) return false;
      singles = all;
      run = newRun({options: found.options, missing: found.missing, activity, actor});
      run.view = viewSession(run, activity);
      host.setSession(run.view);
      await host.showPanel();
      return true;
    } catch (e) { host.warn('The Multiattack step could not open.', e); run = null; return false; }
  }

  function pick(i) { if (!run || run.phase !== PHASE.PICK) return false; const n = Number(i); if (!(n >= 0 && n < run.options.length)) return false; run.chosen = n; host.render(); return true; }
  function start() {
    if (!run || !canStart(run)) return false;
    const choices = host.targetChoices();
    startRun(run, choices[0]?.value ?? '');
    host.render();
    return true;
  }
  function target(n, value) { if (!run) return false; return setTarget(run, Number(n), value); }

  /** Rolls the attack at the cursor: the player's click calls Activity#use for it, once. */
  async function rollCurrent() {
    const r = run, a = r && currentAttack(r);
    if (!a || r.pending) return false;
    const single = singles.find(x => x.key === a.key);
    if (!single) { r.error = `${a.name} is no longer on this creature.`; host.render(); return false; }
    r.pending = {n: a.n, activity: single.activity, linked: false}; r.error = '';
    safe(() => host.focusTarget(a.target), null);
    host.render();
    const p = r.pending;
    try { await single.activity.use({}, {}, {}); }
    catch (e) { host.warn(`${a.name} could not be used.`, e); if (r.pending === p) { r.pending = null; r.error = `${a.name} could not be used.`; host.render(); } return false; }
    // dnd5e may refuse quietly (no ammunition, no charge): then no attack roll ever opens. Say so after a short wait.
    setTimeout(() => { if (run === r && r.pending === p && !p.linked) { r.pending = null; r.error = `${a.name} was not rolled: dnd5e did not start the attack. Try again or skip it.`; if (host.getSession()?.kind === 'multi') host.render(); } }, GRACE_MS);
    return true;
  }
  async function rollAll() { if (!run || run.phase !== PHASE.BETWEEN) return false; run.rollAll = true; return rollCurrent(); }
  function skip() { if (!run || !skipCurrent(run)) return false; run.rollAll = false; host.render(); return true; }

  /** The panel built an attack session for the activity this run just used. */
  function link(session, config) {
    const r = run;
    if (!r?.pending || config?.subject !== r.pending.activity) return false;
    session.multi = {run: r, n: r.pending.n}; r.pending.linked = true;
    return true;
  }
  /** The attack session is finished (a hit with its damage, a miss, or no damage): record it and go back to the sequence. */
  function finishAttack(s, result) {
    const r = s.multi?.run; if (!r || r !== run || r.phase !== PHASE.BETWEEN) return false;
    if (!finishCurrent(r, result)) return false;
    r.view.activity = r.view.activity ?? r.activity;
    host.setSession(r.view);
    host.render();
    if (r.rollAll && r.phase === PHASE.BETWEEN) void rollCurrent();
    return true;
  }
  const isRollAll = s => Boolean(s?.multi?.run.rollAll);
  const footer = () => (run ? footerForRun(run) : null);
  const left = () => (run ? remaining(run).length : 0);
  function end() { run = null; singles = []; }
  return {startFromUse, pick, start, target, rollCurrent, rollAll, skip, link, finishAttack, isRollAll, footer, active, left, end, get run() { return run; }};
}
