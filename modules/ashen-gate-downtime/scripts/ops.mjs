/**
 * State changes for Downtime, as plain functions over the state object. They check the business rules (slots, statuses,
 * lengths) and throw a DowntimeRefusal with a plain sentence; WHO may call them is the service's job (service.mjs).
 * No Foundry globals. `env`: {cfg, library ({id: activity}), actorName(id) -> string|null, now()}.
 */
import {DowntimeRefusal, refuse} from './guards.mjs';
import {PERIOD_TYPES, TYPE_LABELS, PAY_SOURCES, LIVE_STATUSES, LIMITS} from './constants.mjs';
import {outcomeProblems, buildOutcome} from './outcome.mjs';
import {periodLength, requestProblems, approvalNeeded, slotMap, capacityOf, participant, requestList, liveRequests, costOf, countLabel, lockProblem} from './rules.mjs';
import {dcProblem, scribingDC} from './standard.mjs';
import {costAtRelease, costRecord, payerText} from './cost.mjs';

export const emptyState = () => ({rev: 0, seq: 0, activeId: null, carry: {}, periods: {}, camp: {open: false, seq: 0}});
const plain = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Stored state with its top-level shape guaranteed. A broken value reads as an empty state; it is never "repaired" in place. */
export function readState(raw) {
  if (!plain(raw) || !plain(raw.periods)) return emptyState();
  const camp = plain(raw.camp) ? {open: raw.camp.open === true, seq: Number.isSafeInteger(raw.camp.seq) ? raw.camp.seq : 0} : {open: false, seq: 0};
  const state = {rev: Number(raw.rev) || 0, seq: Number(raw.seq) || 0, activeId: typeof raw.activeId === 'string' ? raw.activeId : null, carry: plain(raw.carry) ? raw.carry : {}, periods: raw.periods, camp};
  migrateResults(state);
  return state;
}

/**
 * Saved-data migration (0.6.0, re-runnable): a result released before costs were charged has no cost record. It gets {state: 'legacy'},
 * which is never charged, so upgrading never takes gold for something released earlier. Reading twice gives the same state; it is saved
 * with the next change. Nothing else is touched.
 */
export function migrateResults(state) {
  let changed = 0;
  for (const p of Object.values(state.periods ?? {})) {
    for (const r of Object.values(plain(p?.requests) ? p.requests : {})) {
      if (!plain(r?.result) || r.result.released !== true || costRecord(r.result)) continue;
      r.result.cost = {state: 'legacy', amount: 0, from: 'gm', paid: '', error: '', at: null};
      changed += 1;
    }
  }
  return changed;
}

/**
 * The camp without a presented downtime ("Bring everyone to camp"): a world-level flag and its own opening count, so players see the
 * quiet camp. Nothing about any period changes.
 */
export function setLobbyCamp(state, open) {
  if (typeof open !== 'boolean') refuse('The camp is either open or closed.');
  state.camp.open = open;
  if (open) state.camp.seq += 1;
  return {...state.camp};
}
const nextId = (state, prefix) => `${prefix}-${String(++state.seq).padStart(4, '0')}`;
export const activePeriod = state => (state.activeId ? state.periods[state.activeId] ?? null : null);
const EVENTS_KEPT = 500;

function event(state, period, env, {type, actorId = null, requestId = null, text, gm = false}) {
  period.events.push({id: nextId(state, 'DT-LOG'), at: env.now(), type, actorId, requestId, text, gm});
  if (period.events.length > EVENTS_KEPT) period.events.splice(0, period.events.length - EVENTS_KEPT);
}
const nameOf = (env, id) => env.actorName(id) ?? 'A character';
const wholeIn = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

// ---------- periods ----------
export function createPeriod(state, input, env) {
  const open = activePeriod(state);
  if (open) refuse('Close the current downtime before starting another.');
  const len = periodLength(input.type, env.cfg, input.extendedDays);
  if (len.error) refuse(len.error);
  const label = input.label === undefined || input.label === '' ? `${TYPE_LABELS[input.type]} downtime` : input.label;
  if (typeof label !== 'string' || label.length > LIMITS.maxName || /[<>]/.test(label)) refuse('Give the downtime a name of up to 80 characters, without < or >.');
  const activities = Array.isArray(input.activities) ? [...new Set(input.activities)] : [];
  if (!activities.length) refuse('Choose at least one activity for this downtime.');
  for (const id of activities) if (!env.library[id]) refuse('One of the chosen activities no longer exists.');
  const actors = Array.isArray(input.participants) ? [...new Set(input.participants)] : [];
  if (!actors.length) refuse('Choose at least one character.');
  for (const id of actors) if (env.actorName(id) === null) refuse('One of the chosen characters no longer exists.');
  const carryOver = input.carryOver ?? env.cfg.carryOver;
  const max = input.maxActivities === undefined ? env.cfg.maxActivities : input.maxActivities;
  if (typeof carryOver !== 'boolean') refuse('Carry over must be on or off.');
  if (max !== null && !wholeIn(max, 1, LIMITS.maxActivities)) refuse('Maximum activities must be empty or a whole number of 1 or more.');
  const period = {
    id: nextId(state, 'DT-PER'), type: input.type, label, unit: env.cfg.unit, length: len.length, activities,
    participants: actors.map(actorId => ({actorId, extra: wholeIn(state.carry[actorId], 1, LIMITS.maxSlots) ? state.carry[actorId] : 0})),
    carryOver, maxActivities: max, status: 'setup', campOpen: false, campSeq: 0, requests: {}, events: [], notes: '', created: env.now(), closed: null,
  };
  for (const id of actors) delete state.carry[id];
  state.periods[period.id] = period;
  state.activeId = period.id;
  event(state, period, env, {type: 'period', text: `${label} set up for ${countLabel(period.length, period.unit)}.`, gm: true});
  return period;
}

function open(state) {
  const p = activePeriod(state);
  if (!p) refuse('There is no open downtime period.');
  return p;
}

export function updatePeriod(state, patch, env) {
  const p = open(state);
  if (patch.label !== undefined) {
    if (typeof patch.label !== 'string' || !patch.label || patch.label.length > LIMITS.maxName || /[<>]/.test(patch.label)) refuse('Give the downtime a name of up to 80 characters, without < or >.');
    p.label = patch.label;
  }
  if (patch.activities !== undefined) {
    const list = Array.isArray(patch.activities) ? [...new Set(patch.activities)] : [];
    if (!list.length) refuse('Keep at least one activity.');
    for (const id of list) if (!env.library[id]) refuse('One of the chosen activities no longer exists.');
    const inUse = requestList(p).filter(r => LIVE_STATUSES.includes(r.status) && r.activityId && !list.includes(r.activityId));
    if (inUse.length) refuse(`${env.library[inUse[0].activityId]?.name ?? 'An activity'} has requests, so it cannot be removed from this downtime.`);
    p.activities = list;
  }
  if (patch.carryOver !== undefined) { if (typeof patch.carryOver !== 'boolean') refuse('Carry over must be on or off.'); p.carryOver = patch.carryOver; }
  if (patch.maxActivities !== undefined) {
    if (patch.maxActivities !== null && !wholeIn(patch.maxActivities, 1, LIMITS.maxActivities)) refuse('Maximum activities must be empty or a whole number of 1 or more.');
    p.maxActivities = patch.maxActivities;
  }
  return p;
}

export function presentPeriod(state, env) {
  const p = open(state);
  if (p.status !== 'setup') refuse('This downtime has already been presented.');
  p.status = 'presented';
  event(state, p, env, {type: 'period', text: `${p.label} began.`});
  return p;
}

/**
 * Whether the GM has opened the camp for the table (the flag a reload or a late joiner reads). It can only be turned on while the
 * period is presented; closing the period turns it off.
 */
export function setCampOpen(state, open, env) {
  const p = activePeriod(state);
  if (typeof open !== 'boolean') refuse('The camp is either open or closed.');
  if (open && (!p || p.status !== 'presented')) refuse('Present the downtime before opening the camp.');
  if (!p) return null;
  p.campOpen = open;
  // Every opening (including the GM pressing Present again) is a new "seq", so players who left the camp on their own screen are brought back.
  if (open) p.campSeq = (Number.isSafeInteger(p.campSeq) ? p.campSeq : 0) + 1;
  return p;
}

/** Closes the period. Requests still waiting are cancelled; unspent slots are kept for next time only when the period's carry over is on. */
export function closePeriod(state, env) {
  const p = open(state);
  for (const r of requestList(p)) if (r.status === 'pending') {
    r.status = 'cancelled'; r.reply = r.reply || 'The downtime ended before the GM answered.';
    event(state, p, env, {type: 'cancelled', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: ${env.library[r.activityId]?.name ?? 'Activity'} cancelled because the downtime ended.`});
  }
  for (const part of p.participants) {
    const unspent = Math.max(0, capacityOf(p, part.actorId) - slotMap(p, part.actorId).size);
    if (p.carryOver && unspent > 0) state.carry[part.actorId] = unspent; else delete state.carry[part.actorId];
  }
  p.status = 'closed';
  p.campOpen = false;
  p.closed = env.now();
  state.activeId = null;
  event(state, p, env, {type: 'period', text: `${p.label} ended.`});
  return p;
}

// ---------- requests ----------
function requestIn(state, id, { anyPeriod = true } = {}) {
  for (const p of Object.values(state.periods)) {
    const r = p.requests[id];
    if (r && (anyPeriod || p.id === state.activeId)) return {period: p, request: r};
  }
  return refuse('That request no longer exists.');
}
export const findRequest = (state, id) => requestIn(state, id);

/** who: {userId, isGM}. A player's request waits for approval unless approval is off; the GM's own request is approved at once. */
export function submitRequest(state, input, who, env) {
  const p = open(state);
  if (p.status !== 'presented') refuse('This downtime has not been presented to the players yet.');
  const activity = env.library[input.activityId];
  if (activity && activity.visibility === 'gm' && !who.isGM) refuse('That activity is not available in this downtime.');
  const locked = lockProblem(p, input.actorId, who, env.now(), {token: input.finalToken});
  if (locked) refuse(locked);
  const ctx = env.options ?? null;
  const problems = requestProblems(p, activity, input, env.cfg, {ctx});
  if (problems.length) refuse(problems[0]);
  const c = costOf(activity, input, env.cfg, ctx);
  const status = who.isGM || !approvalNeeded(activity, env.cfg) ? 'approved' : 'pending';
  const r = {
    id: nextId(state, 'DT-REQ'), periodId: p.id, actorId: input.actorId, userId: who.userId, activityId: activity.id, external: null,
    start: input.start, span: c.span, inputs: c.inputs, effort: c.effort ?? null, status, gold: c.gold, pay_source: activity.pay_source, reply: '', gm_note: '',
    result: {text: '', released: false, announced: false}, created: env.now(),
  };
  if (status === 'approved' && checkKind(r)) r.check = newCheck(r, checkKind(r) === 'scribing' ? scribingDC(r.inputs.level) : null);
  p.requests[r.id] = r;
  event(state, p, env, {type: 'request', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)} ${status === 'pending' ? 'asked to do' : 'will do'} ${activity.name}.`});
  return r;
}

/** Returns {toCheck: true} when a scroll Scribing request was changed to scribe with a check instead (N4). */
function adjustFields(state, p, r, adj, env) {
  let toCheck = false;
  if (adj.useScroll !== undefined) {
    if (adj.useScroll !== false) refuse('A request can only be changed to scribe with a check.');
    if (r.inputs?.useScroll === true) {
      if (r.actions?.spell) refuse('The spell is already on the sheet from the scroll, so it stays that way.');
      r.inputs = {...r.inputs, useScroll: false, scrollId: null};
      toCheck = true;
    }
  }
  if (adj.pay_source !== undefined) { if (!PAY_SOURCES.includes(adj.pay_source)) refuse('Choose who pays.'); r.pay_source = adj.pay_source; }
  if (adj.gold !== undefined) {
    if (adj.gold !== null && !(typeof adj.gold === 'number' && Number.isFinite(adj.gold) && adj.gold >= 0 && adj.gold <= 1e9)) refuse('Gold must be empty or 0 or more.');
    r.gold = adj.gold;
  }
  for (const key of ['reply', 'gm_note']) if (adj[key] !== undefined) {
    if (typeof adj[key] !== 'string' || adj[key].length > LIMITS.maxText) refuse('That note is too long.');
    r[key] = adj[key];
  }
  const start = adj.start ?? r.start, span = adj.span ?? r.span;
  if (start !== r.start || span !== r.span) {
    const total = capacityOf(p, r.actorId);
    if (!wholeIn(start, 1, total) || !wholeIn(span, 1, LIMITS.maxSlots)) refuse(`Choose a first ${p.unit} from 1 to ${total} and a whole number of ${p.unit}s.`);
    if (start + span - 1 > total) refuse(`That runs past the end of the period (${p.unit} ${total}).`);
    const taken = slotMap(p, r.actorId, r.id);
    for (let n = start; n < start + span; n++) if (taken.has(n)) refuse(`${p.unit[0].toUpperCase()}${p.unit.slice(1)} ${n} already has an activity.`);
    r.start = start; r.span = span;
  }
  if (toCheck) event(state, p, env, {type: 'adjusted', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: ${env.library[r.activityId]?.name ?? 'Activity'} will use an Arcana check instead of the scroll.`});
  return {toCheck};
}

// ---------- checks (Research and Scribing with their partners) ----------
/** Which check a request needs: 'research' (a Ledger profession), 'scribing' (a compendium spell, not from a scroll), or null (none, or an older free-text request). */
export function checkKind(r) {
  if (r.inputs?.professionId) return 'research';
  if (r.inputs?.spellUuid && r.inputs.useScroll !== true) return 'scribing';
  return null;
}
const newCheck = (r, dc) => ({kind: checkKind(r), dc, total: null, success: null, rolledBy: null, reroll: false});
/** The DC on approval: required for Research, defaulting to 10 + 2 per level above 1st for Scribing. A rolled check keeps its DC. */
function applyDc(r, adj, {approving}) {
  const kind = checkKind(r);
  if (!kind) return;
  // Research with no check to roll (the Ledger names none for this profession, or is older): the GM decides the result by hand (Robb Q6).
  // Only the service sets manualCheck, after asking the Ledger; a DC typed anyway makes it an ordinary check.
  const noDc = adj?.dc === undefined || adj?.dc === null || adj?.dc === '';
  if (kind === 'research' && adj?.manualCheck === true && noDc) {
    if (!r.check?.manual) r.check = {...newCheck(r, null), manual: true};
    return;
  }
  const cur = r.check?.manual && !noDc ? null : r.check ?? null;
  const dc = adj?.dc === undefined || adj?.dc === null || adj?.dc === '' ? (cur?.dc ?? (kind === 'scribing' ? scribingDC(r.inputs.level) : null)) : adj.dc;
  if (dc === null) refuse('Set the DC for this check before approving.');
  const bad = dcProblem(dc);
  if (bad) refuse(bad);
  if (cur && cur.total !== null && cur.dc !== dc) refuse('The check has been rolled, so its DC stays. Allow a re-roll first to change it.');
  if (!cur || approving) r.check = {...newCheck(r, dc), ...(cur && cur.total !== null ? cur : {}), dc};
  else r.check.dc = dc;
}

/** Records a check total rolled through dnd5e (by the owner or the GM). One roll per request unless the GM allowed a re-roll. */
export function recordRoll(state, id, {total, userId}, env) {
  const {period: p, request: r} = requestIn(state, id);
  if (r.status !== 'approved') refuse('Only an approved request can be rolled.');
  if (r.check?.manual) refuse('There is no check to roll: the GM decides the result.');
  if (!r.check || !Number.isSafeInteger(r.check.dc)) refuse('This request has no check to roll.');
  if (r.check.total !== null && r.check.reroll !== true) refuse('This check has already been rolled. The GM can allow a re-roll.');
  if (!(Number.isSafeInteger(total) && total >= -20 && total <= 100)) refuse('The roll did not give a usable total.');
  r.check = {...r.check, total, success: total >= r.check.dc, rolledBy: typeof userId === 'string' ? userId : null, reroll: false};
  event(state, p, env, {type: 'rolled', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: ${env.library[r.activityId]?.name ?? 'Activity'} check ${r.check.success ? 'succeeded' : 'did not succeed'} (${total}).`});
  return r;
}

/**
 * GM: decides a Research check by hand (Success / Not success) when there is no check to roll. `allowed` is the service's answer to "is
 * there really nothing to roll?" (a manual check, or one never rolled whose profession has no check in the Ledger).
 */
export function decideCheck(state, id, {success, allowed}, env) {
  const {period: p, request: r} = requestIn(state, id);
  if (!(r.status === 'approved' || (r.status === 'resolved' && !r.result.released))) refuse('That result has already been released.');
  if (checkKind(r) !== 'research') refuse('Only Research is decided by hand.');
  if (typeof success !== 'boolean') refuse('Choose success or not a success.');
  if (!(r.check?.manual === true || (allowed === true && (r.check?.total ?? null) === null))) refuse('This check is rolled with Roll…, not decided by hand.');
  if (!success && r.actions?.recipe) refuse('A recipe was given for this success, so it stays a success.');
  r.check = {...newCheck(r, r.check?.dc ?? null), manual: true, success};
  event(state, p, env, {type: 'decided', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: ${env.library[r.activityId]?.name ?? 'Activity'} decided by the GM: ${success ? 'success' : 'not a success'}.`});
  return r;
}

export function allowReroll(state, id) {
  const {request: r} = requestIn(state, id);
  if (r.status !== 'approved' || !r.check || r.check.manual || r.check.total === null) refuse('There is no rolled check to roll again.');
  r.check.reroll = true;
  return r;
}

const ACTION_KEYS = ['crafted', 'recipe', 'xp', 'spell', 'scroll'];
/** What the GM did on the result step (Craft now, Give recipe, Award XP, Add spell), so each is done once and the GM sees it. */
export function markAction(state, id, patch) {
  const {request: r} = requestIn(state, id);
  if (!(r.status === 'approved' || (r.status === 'resolved' && !r.result.released))) refuse('That result has already been released.');
  const clean = Object.fromEntries(Object.entries(patch ?? {}).filter(([k, v]) => ACTION_KEYS.includes(k) && ['string', 'number', 'boolean'].includes(typeof v)).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, 200) : v]));
  r.actions = {...(r.actions ?? {}), ...clean};
  return r;
}

// ---------- done picking ----------
/** How long a player's client may still send the plan it held when the GM locked it (the plan lives only on that client). */
export const FINAL_GRACE_MS = 120000;
/**
 * GM: lock (or unlock) one character's plan for the rest of the period. Stored on the period's participant, so it ends with the period.
 * N5: a lock carries a fresh token, sent only to the owners' clients with the lock; during the grace window only requests that carry it
 * (the plan those clients held) are accepted. Locking again replaces it; unlocking removes it.
 */
export function setLock(state, actorId, locked, env, {token = null} = {}) {
  const p = open(state);
  const part = participant(p, actorId);
  if (!part) refuse('That character is not part of this downtime.');
  if (typeof locked !== 'boolean') refuse('A plan is either locked or open.');
  if (locked) { part.locked = true; part.finalUntil = env.now() + FINAL_GRACE_MS; if (typeof token === 'string' && token) part.finalToken = token; else delete part.finalToken; }
  else { delete part.locked; delete part.finalUntil; delete part.finalToken; }
  event(state, p, env, {type: 'lock', actorId, text: `${nameOf(env, actorId)}: ${locked ? 'marked as done picking' : 'plan reopened'}.`});
  return p;
}

/** GM: empties the log of every period. Nothing else changes. */
export function clearLog(state) {
  for (const p of Object.values(state.periods)) p.events = [];
  return true;
}

export function approveRequest(state, id, adj, env) {
  const {period: p, request: r} = requestIn(state, id);
  if (r.status !== 'pending') refuse('Only a waiting request can be approved.');
  adjustFields(state, p, r, adj ?? {}, env);
  applyDc(r, adj, {approving: true});
  r.status = 'approved';
  event(state, p, env, {type: 'approved', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: ${env.library[r.activityId]?.name ?? 'Activity'} approved.`});
  return r;
}

export function adjustRequest(state, id, adj, env) {
  const {period: p, request: r} = requestIn(state, id);
  if (!['pending', 'approved'].includes(r.status)) refuse('Only a waiting or approved request can be adjusted.');
  const {toCheck} = adjustFields(state, p, r, adj ?? {}, env);
  if (r.status === 'approved' && (adj?.dc !== undefined || toCheck)) applyDc(r, adj, {approving: false});
  event(state, p, env, {type: 'adjusted', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: ${env.library[r.activityId]?.name ?? 'Activity'} adjusted.`, gm: true});
  return r;
}

export function rejectRequest(state, id, adj, env) {
  const {period: p, request: r} = requestIn(state, id);
  if (!['pending', 'approved'].includes(r.status)) refuse('Only a waiting or approved request can be declined.');
  for (const key of ['reply', 'gm_note']) if (adj?.[key] !== undefined) {
    if (typeof adj[key] !== 'string' || adj[key].length > LIMITS.maxText) refuse('That note is too long.');
    r[key] = adj[key];
  }
  r.status = 'rejected';
  event(state, p, env, {type: 'rejected', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: ${env.library[r.activityId]?.name ?? 'Activity'} declined.`});
  return r;
}

/** Writes the result. It stays hidden from players until released. May be called again to reword a result that is not released yet. */
export function resolveRequest(state, id, input, env) {
  const {period: p, request: r} = requestIn(state, id);
  if (r.status === 'pending') refuse('Approve the request before resolving it.');
  if (!(r.status === 'approved' || (r.status === 'resolved' && !r.result.released))) refuse(r.status === 'resolved' ? 'That result has already been released.' : 'Only an approved request can be resolved.');
  const text = input?.text;
  if (typeof text !== 'string' || !text.trim() || text.length > LIMITS.maxText) refuse('Write the result (up to 2000 characters).');
  const wanted = {items: input.items, gold: input.gold};
  const problems = outcomeProblems(wanted, {payFund: env.cfg.outcomes?.payFund === true, fundAvailable: env.fundAvailable?.() === true});
  if (problems.length) refuse(problems[0]);
  if (input.chargeCost !== undefined && typeof input.chargeCost !== 'boolean') refuse('Charge the cost must be on or off.');
  const chargeCost = typeof input.chargeCost === 'boolean' ? input.chargeCost : r.result?.chargeCost !== false;
  r.result = {text, released: false, announced: false, ...buildOutcome(wanted, r.result), chargeCost};
  r.status = 'resolved';
  event(state, p, env, {type: 'resolved', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: ${env.library[r.activityId]?.name ?? 'Activity'} resolved.`, gm: true});
  return r;
}

/** Releases resolved results (the given request ids, or every unreleased one). Returns the requests released. */
export function releaseResults(state, ids, env) {
  const all = Object.values(state.periods).flatMap(p => requestList(p));
  const chosen = Array.isArray(ids) ? ids.map(id => requestIn(state, id).request) : all.filter(r => r.status === 'resolved' && !r.result.released);
  const out = [];
  for (const r of chosen) {
    if (r.status !== 'resolved' || r.result.released) continue;
    const p = state.periods[r.periodId];
    r.result.released = true;
    r.result.releasedAt = env.now();
    r.result.cost = costAtRelease(r); // taken once, right after this (service.deliverIds); never again on a later release
    event(state, p, env, {type: 'released', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: result for ${env.library[r.activityId]?.name ?? 'an activity'} is ready.`});
    out.push(r);
  }
  return out;
}

/** Records the outcome of one delivery step on a released request. A line that is already given stays given; a cost taken stays taken. */
export function markDelivered(state, id, patch, env = null) {
  const {period: p, request: r} = requestIn(state, id);
  if (!(r.status === 'resolved' && r.result.released)) return r;
  if (patch.kind === 'cost') {
    const c = costRecord(r.result);
    if (!c || c.state !== 'due') return r;
    const who = payerText(c.from, env?.actorName?.(r.actorId) ?? null), what = env?.library?.[r.activityId]?.name ?? 'an activity';
    if (patch.ok) {
      r.result.cost = {...c, state: 'taken', paid: String(patch.paid ?? '').slice(0, 120), error: '', at: env?.now?.() ?? null};
      if (env) event(state, p, env, {type: 'cost', actorId: r.actorId, requestId: r.id, text: c.from === 'party_stash' ? `The party fund paid ${c.amount} gp for ${nameOf(env, r.actorId)}: ${what}.` : `${who} paid ${c.amount} gp for ${what}.`});
    } else {
      r.result.cost = {...c, error: String(patch.error ?? '').slice(0, 300)};
      if (env) event(state, p, env, {type: 'cost', actorId: r.actorId, requestId: r.id, gm: true, text: `${nameOf(env, r.actorId)}: ${c.amount} gp for ${what} not taken. ${r.result.cost.error}`});
    }
    return r;
  }
  if (patch.kind === 'gold') {
    if (patch.ok) { r.result.goldGiven = true; r.result.goldError = ''; } else if (r.result.goldGiven !== true) r.result.goldError = String(patch.error ?? '').slice(0, 300);
    return r;
  }
  const line = (r.result.items ?? []).find(l => l.key === patch.key);
  if (!line) return r;
  if (patch.ok) { line.given = true; line.error = ''; } else if (line.given !== true) line.error = String(patch.error ?? '').slice(0, 300);
  return r;
}

/** GM: lets the cost of a released result go (it was not taken and will not be). */
export function waiveCost(state, id, env) {
  const {period: p, request: r} = requestIn(state, id);
  const c = costRecord(r.result);
  if (!(r.status === 'resolved' && r.result.released) || c?.state !== 'due') refuse('There is no cost waiting to be taken on that result.');
  r.result.cost = {...c, state: 'waived'};
  event(state, p, env, {type: 'cost', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)}: the ${c.amount} gp for ${env.library[r.activityId]?.name ?? 'an activity'} is not charged.`});
  return r;
}

export function cancelRequest(state, id, env, who = {isGM: true}) {
  const {period: p, request: r} = requestIn(state, id);
  const locked = lockProblem(p, r.actorId, who, env.now(), {action: 'cancel'});
  if (locked) refuse(locked);
  if (r.status !== 'pending') refuse('Only a waiting request can be cancelled.');
  r.status = 'cancelled';
  event(state, p, env, {type: 'cancelled', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)} cancelled ${env.library[r.activityId]?.name ?? 'an activity'}.`});
  return r;
}

export function markAnnounced(state, id) {
  const {request: r} = requestIn(state, id);
  if (!(r.status === 'resolved' && r.result.released)) refuse('There is no released result to announce.');
  if (r.result.announced) refuse('That result was already announced.');
  r.result.announced = true;
  return r;
}

/**
 * ag-downtime/1 charge: spends `amount` slots of one character for another module's work, in the first free run.
 * It is recorded as an approved request with no activity; it never needs approval.
 */
export function chargeSlots(state, input, who, env) {
  const p = open(state);
  if (p.status !== 'presented') refuse('This downtime has not been presented to the players yet.');
  if (!participant(p, input.actorId)) refuse('That character is not part of this downtime.');
  const locked = lockProblem(p, input.actorId, who, env.now(), {action: 'charge'});
  if (locked) refuse(locked);
  const amount = input.amount;
  if (!wholeIn(amount, 1, LIMITS.maxSlots)) refuse('Charge a whole number of 1 or more.');
  if (typeof input.source !== 'string' || !input.source || input.source.length > 80) refuse('Say which module is charging the time.');
  if (input.reason !== undefined && (typeof input.reason !== 'string' || input.reason.length > LIMITS.maxDetails)) refuse('The reason is too long.');
  const total = capacityOf(p, input.actorId), taken = slotMap(p, input.actorId);
  let start = null;
  for (let s = 1; s + amount - 1 <= total && start === null; s++) if (Array.from({length: amount}, (_, i) => s + i).every(n => !taken.has(n))) start = s;
  if (start === null) refuse(`There is no free run of ${countLabel(amount, p.unit)} left for that character.`);
  if (p.maxActivities !== null && p.maxActivities !== undefined && liveRequests(p, input.actorId).length >= p.maxActivities) refuse(`This downtime allows ${p.maxActivities} ${p.maxActivities === 1 ? 'activity' : 'activities'} each.`);
  const r = {
    id: nextId(state, 'DT-REQ'), periodId: p.id, actorId: input.actorId, userId: who.userId, activityId: null, external: {source: input.source, reason: input.reason ?? ''},
    start, span: amount, inputs: {details: input.reason ?? ''}, effort: null, status: 'approved', gold: null, pay_source: 'gm', reply: '', gm_note: '',
    result: {text: '', released: false, announced: false}, created: env.now(),
  };
  p.requests[r.id] = r;
  event(state, p, env, {type: 'charge', actorId: r.actorId, requestId: r.id, text: `${nameOf(env, r.actorId)} spent ${countLabel(amount, p.unit)} on ${input.reason || input.source}.`});
  return r;
}

export { DowntimeRefusal };
