/**
 * The window's data, built from the state for ONE viewer. This is where "players see only their own requests and results"
 * is enforced for everything the window and the read API show: a player's model contains only characters they own,
 * only the public fields of their requests, and a result only after the GM released it. Pure: no Foundry globals.
 *
 * deps: {state, cfg, library ({id: activity}), user: {id, isGM}, isOwner(userId, actorId), actorInfo(actorId) -> {name, img}|null}
 */
import {TYPE_LABELS, PAY_LABELS, KIND_LABELS, LIVE_STATUSES} from './constants.mjs';
import {activePeriod, checkKind} from './ops.mjs';
import {outcomeView, requestOutstanding} from './outcome.mjs';
import {costView} from './cost.mjs';
import {researchSpan} from './standard.mjs';
import {budgetOf, slotMap, requestList, capacityOf, countLabel, approvalNeeded, participant} from './rules.mjs';

const GM_STATUS = {pending: 'Waiting for approval', approved: 'Approved', rejected: 'Declined', cancelled: 'Cancelled'};
const PLAYER_STATUS = {pending: 'Waiting for GM', approved: 'Approved', rejected: 'Declined', cancelled: 'Cancelled'};

export function statusLabel(r, gm) {
  if (r.status === 'resolved') return gm ? (r.result.released ? 'Released' : 'Resolved, not released') : (r.result.released ? 'Done' : 'Approved');
  return (gm ? GM_STATUS : PLAYER_STATUS)[r.status] ?? '';
}
/** A request's check as anyone may see it: the DC, the total and whether it succeeded, and whether it can be rolled now. Older requests have none. */
export function checkView(r) {
  const c = r.check;
  if (c?.manual === true) {
    const decided = typeof c.success === 'boolean' ? c.success : null;
    return {kind: c.kind, dc: null, total: null, success: decided, reroll: false, canRoll: false, manual: true,
      text: decided === null ? 'No check to roll: the GM decides' : `No check to roll: the GM decided ${decided ? 'success' : 'not a success'}`};
  }
  if (!c || !Number.isSafeInteger(c.dc)) return null;
  const rolled = Number.isSafeInteger(c.total);
  return {kind: c.kind, dc: c.dc, total: rolled ? c.total : null, success: rolled ? c.success === true : null, reroll: c.reroll === true,
    canRoll: r.status === 'approved' && (!rolled || c.reroll === true),
    text: rolled ? `DC ${c.dc}: rolled ${c.total}, ${c.success ? 'success' : 'not a success'}${c.reroll ? ' (a re-roll is allowed)' : ''}` : `DC ${c.dc}, not rolled yet`};
}
export const rangeLabel = (r, unit) => (r.span === 1 ? `${unit} ${r.start}` : `${unit}s ${r.start} to ${r.start + r.span - 1}`);

/** One request as the viewer may see it. A player never gets gm_note, an unreleased result or the real status behind "Approved". */
export function requestView(r, deps, library = deps.library) {
  const gm = deps.user.isGM === true, period = deps.state.periods[r.periodId];
  const unit = period?.unit ?? deps.cfg.unit;
  const activity = r.activityId ? library[r.activityId] : null;
  const out = {
    id: r.id, actorId: r.actorId, activityId: r.activityId ?? null, actorName: deps.actorInfo(r.actorId)?.name ?? 'Unknown character',
    name: activity?.name ?? (r.external ? r.external.source : 'Activity'), kind: activity ? KIND_LABELS[activity.kind] ?? '' : '',
    start: r.start, span: r.span, range: rangeLabel(r, unit), status: gm ? r.status : (r.status === 'resolved' && !r.result.released ? 'approved' : r.status),
    statusLabel: statusLabel(r, gm), gold: r.gold, pay: r.pay_source, payLabel: PAY_LABELS[r.pay_source] ?? '', reply: r.reply,
    details: r.inputs?.details ?? '', what: r.inputs?.what ?? '', effort: r.effort ?? null, spell: r.inputs?.spell ?? '', level: r.inputs?.level ?? null, external: Boolean(r.external),
    resultReady: r.status === 'resolved' && r.result.released, announced: r.result.announced === true,
    releasedAt: r.status === 'resolved' && r.result.released && Number.isFinite(r.result.releasedAt) ? r.result.releasedAt : null,
    result: r.status === 'resolved' && (gm || r.result.released) ? r.result.text : '',
    outcome: r.status === 'resolved' ? outcomeView(r.result, {gm, released: r.result.released === true}) : null,
    recipeId: r.inputs?.recipeId ?? null, professionId: r.inputs?.professionId ?? null, profession: r.inputs?.profession ?? '',
    xp: Number.isSafeInteger(r.inputs?.xp) ? r.inputs.xp : null, tier: r.inputs?.tier ?? '', spellUuid: r.inputs?.spellUuid ?? null, useScroll: r.inputs?.useScroll === true,
    needsCheck: checkKind(r), check: checkView(r),
    cost: costView(r, {gm, actorName: deps.actorInfo(r.actorId)?.name ?? null}),
  };
  if (gm) out.actions = {...(r.actions ?? {})};
  if (gm) { out.gmNote = r.gm_note; out.released = r.result.released; out.periodId = r.periodId; out.chargeCost = r.result?.chargeCost !== false; }
  return out;
}

/**
 * N6: a character's status in plain words. "Done" only when every live request is released AND either every day is used or the GM marked
 * the character as done picking; with results in but days still free it reads "Ready · 5 days free". `word` is the short form for lines
 * that already say the time ("5 days left · Ready").
 */
export function characterStatus(live, {remaining, locked, unit, library}) {
  if (live.some(r => r.status === 'pending')) return {status: 'Waiting for GM', word: 'Waiting for GM'};
  if (live.length && live.every(r => r.status === 'resolved' && r.result.released)) {
    if (remaining <= 0 || locked) return {status: 'Done', word: 'Done'};
    return {status: `Ready · ${countLabel(remaining, unit)} free`, word: 'Ready'};
  }
  if (live.length) { const s = `Chose: ${live.map(r => library[r.activityId]?.name ?? 'Activity').filter((n, i, a) => a.indexOf(n) === i).join(', ')}`; return {status: s, word: s}; }
  return {status: 'Has not chosen', word: 'Has not chosen'};
}

function characterView(period, actorId, deps) {
  const info = deps.actorInfo(actorId), b = budgetOf(period, actorId), map = slotMap(period, actorId);
  const gm = deps.user.isGM === true;
  const slots = Array.from({length: capacityOf(period, actorId)}, (_, i) => {
    const r = map.get(i + 1);
    return {n: i + 1, request: r ? requestView(r, deps) : null, first: r ? r.start === i + 1 : false};
  });
  const mine = requestList(period).filter(r => r.actorId === actorId).sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)).map(r => requestView(r, deps));
  const live = requestList(period).filter(r => r.actorId === actorId && LIVE_STATUSES.includes(r.status));
  const locked = participant(period, actorId)?.locked === true;
  const {status, word} = characterStatus(live, {remaining: b.remaining, locked, unit: period.unit, library: deps.library});
  return {
    actorId, name: info?.name ?? 'Unknown character', img: info?.img ?? '', mine: deps.isOwner(deps.user.id, actorId), ...b, slots, requests: mine, status, statusWord: word,
    summary: `${countLabel(b.remaining, period.unit)} left · ${word}`, gmView: gm, locked,
  };
}

export function activityView(a, cfg) {
  return {id: a.id, name: a.name, summary: a.summary, description: a.description, category: a.category, kind: a.kind, kindLabel: KIND_LABELS[a.kind] ?? '',
    slots: a.slots, gold: a.gold, pay: a.pay_source, payLabel: PAY_LABELS[a.pay_source] ?? '', visibility: a.visibility, needsApproval: approvalNeeded(a, cfg), status: a.status, adapter: a.adapter, registered: a.registered === true};
}

/**
 * Q11 (Robb): an activity on the period's list that is not offered to plan, with the one-line reason; '' when it is offered. Research takes
 * as long as a Long downtime, so a Short downtime does not offer it (rather than offering it and refusing every request).
 */
export function notOfferedReason(a, period, cfg) {
  if (a?.kind === 'research' && period?.type === 'short' && researchSpan(cfg) > period.length) {
    return `${a.name} is not offered in a Short downtime: it takes ${countLabel(researchSpan(cfg), period.unit ?? cfg.unit)}, as long as a Long one.`;
  }
  return '';
}

/**
 * N1 / Q4: the one public word for a character in the party around the fire. Everyone in the downtime may read it; it never says what
 * they plan, roll or receive beyond the kind of work: "Done picking" (the GM locked the plan), else the kind of the latest live request
 * ("Crafting", "Researching", "Scribing", "Working"; "Busy" for anything else, an activity only the GM sees, or another module's time),
 * else "Resting".
 */
export const PUBLIC_WORDS = Object.freeze({crafting: 'Crafting', research: 'Researching', scribing: 'Scribing', working: 'Working'});
export function publicStatus(period, actorId, library) {
  if (participant(period, actorId)?.locked === true) return 'Done picking';
  const live = requestList(period).filter(r => r.actorId === actorId && LIVE_STATUSES.includes(r.status)).sort((a, b) => b.created - a.created || b.id.localeCompare(a.id));
  if (!live.length) return 'Resting';
  const a = live[0].activityId ? library[live[0].activityId] : null;
  return a && a.visibility === 'players' ? PUBLIC_WORDS[a.kind] ?? 'Busy' : 'Busy';
}
/**
 * The party around the fire, for every viewer of the camp: name, portrait (token picture first) and the public word, nothing else. In a
 * downtime: its characters; in the quiet camp the GM gathered: the player-owned characters, with no word. `mine` marks the viewer's own.
 */
function partyOf(deps, period, lobby) {
  const who = period ? period.participants.map(x => x.actorId) : lobby ? (deps.candidates?.() ?? []).map(c => c.id) : [];
  return who.map(actorId => {
    const info = deps.actorInfo(actorId);
    if (!info) return null;
    return {actorId, name: info.name, img: info.token || info.img || '', status: period ? publicStatus(period, actorId, deps.library) : '', mine: deps.isOwner(deps.user.id, actorId) && deps.user.isGM !== true};
  }).filter(Boolean);
}

/** The period as this viewer may see it: null while it is only being set up (players), or when there is none. */
export function buildModel(deps) {
  const {state, cfg, user} = deps, gm = user.isGM === true;
  const p = activePeriod(state);
  const visible = p && (gm || p.status === 'presented') ? p : null;
  const own = visible ? visible.participants.filter(x => gm || deps.isOwner(user.id, x.actorId)) : [];
  const period = visible && {
    id: visible.id, label: visible.label, type: visible.type, typeLabel: TYPE_LABELS[visible.type], status: visible.status,
    statusLabel: visible.status === 'setup' ? 'Not yet presented' : 'Presented', length: visible.length, unit: visible.unit,
    lengthLabel: countLabel(visible.length, visible.unit), carryOver: visible.carryOver, maxActivities: visible.maxActivities,
    activityIds: visible.activities, campOpen: visible.campOpen === true, campSeq: Number.isSafeInteger(visible.campSeq) ? visible.campSeq : 0,
  };
  const activities = Object.values(deps.library).filter(a => gm || a.visibility === 'players').map(a => activityView(a, cfg)).sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
  const characters = visible ? own.map(x => characterView(visible, x.actorId, deps)) : [];
  // The GM's queue is only what needs the GM: requests waiting for approval, and approved ones still waiting for a result (also from an ended
  // downtime). Once a request is resolved it leaves the queue and lives in the Log.
  const queue = gm ? Object.values(state.periods).flatMap(per => requestList(per).filter(r => r.status === 'pending' || r.status === 'approved'))
    .sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)).map(r => requestView(r, deps)) : [];
  const toRelease = gm ? Object.values(state.periods).flatMap(per => requestList(per).filter(r => r.status === 'resolved' && !r.result.released))
    .sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)).map(r => requestView(r, deps)) : [];
  const unreleased = toRelease.length;
  // Released results with something not settled: an item or gold not given, or a cost not taken (GM only).
  const unsettled = gm ? Object.values(state.periods).flatMap(per => requestList(per).filter(r => r.status === 'resolved' && r.result.released && requestOutstanding(r)))
    .sort((a, b) => a.created - b.created || a.id.localeCompare(b.id)).map(r => requestView(r, deps)) : [];
  const outstanding = unsettled.length;
  // A player's released results, from this downtime and from ended ones (their own characters only).
  const results = !gm ? Object.values(state.periods).flatMap(per => requestList(per).filter(r => deps.isOwner(user.id, r.actorId) && r.status === 'resolved' && r.result.released))
    .sort((a, b) => b.created - a.created || b.id.localeCompare(a.id)).map(r => requestView(r, deps)) : [];
  return {
    role: gm ? 'gm' : 'player', unit: cfg.unit, settings: {unit: cfg.unit, requireApproval: cfg.requireApproval, scribing: cfg.scribing, intervals: cfg.intervals, payFund: cfg.outcomes.payFund, fundAvailable: deps.fundAvailable?.() === true, fundName: deps.fundName?.() ?? null}, period, characters, activities, queue, toRelease, unreleased, outstanding, unsettled, results,
    offered: visible ? visible.activities.map(id => deps.library[id]).filter(a => a && (gm || a.visibility === 'players') && !notOfferedReason(a, visible, cfg)).map(a => activityView(a, cfg)) : [],
    notOffered: visible ? visible.activities.map(id => deps.library[id]).filter(a => a && (gm || a.visibility === 'players') && notOfferedReason(a, visible, cfg)).map(a => ({id: a.id, name: a.name, reason: notOfferedReason(a, visible, cfg)})) : [],
    log: logEntries(deps), rev: state.rev,
    lobby: {campOpen: state.camp?.open === true, campSeq: Number.isSafeInteger(state.camp?.seq) ? state.camp.seq : 0},
    party: partyOf(deps, visible, state.camp?.open === true),
  };
}

/** Activity log, newest first. A player sees only public lines about their own characters (and the period's public lines). */
export function logEntries(deps) {
  const gm = deps.user.isGM === true;
  const rows = [];
  for (const p of Object.values(deps.state.periods)) {
    for (const e of p.events) {
      if (!gm && (e.gm || (e.actorId && !deps.isOwner(deps.user.id, e.actorId)))) continue;
      if (!gm && !e.actorId && p.status === 'setup') continue;
      rows.push({id: e.id, at: e.at, text: e.text, period: p.label, actorId: e.actorId});
    }
  }
  return rows.sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
}
