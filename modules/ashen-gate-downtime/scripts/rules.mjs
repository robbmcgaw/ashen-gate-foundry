/**
 * Pure rules for Downtime: settings, slot arithmetic and request checks. No Foundry globals, no invented mechanics:
 * the only numbers here are technical bounds, the editable starting values in DEFAULT_CONFIG (plain seeds the GM changes
 * in GM Setup, not rules), and Robb's Scribing decision (see DEFAULT_CONFIG).
 */
import {LIMITS, PERIOD_TYPES, INTERVAL_TYPES, SURFACES, LIVE_STATUSES} from './constants.mjs';
import {placesProblems, normalizePlaces} from './camp-places.mjs';
import {mediaProblems, cleanPath} from './camp-media.mjs';
import {researchSpan} from './standard.mjs';

/**
 * Editable starting values for a fresh install. Short 1 and Long 2 intervals are Robb's answer (2026-11-03); a stored value, such as an older 7, is the GM's own and wins.
 * Extended has no setting: the GM types a whole number when setting up a period.
 * Scribing defaults are Robb's decision (2026-11-03): 50 gp and 1 downtime day (one slot) per spell level. The GM can change both
 * per level in GM Setup; a saved value is never replaced, the defaults only fill values that were never set.
 */
export const DEFAULT_CONFIG = Object.freeze({
  intervals: Object.freeze({short: 1, long: 2}),
  unit: 'day',
  requireApproval: true,
  carryOver: false,
  maxActivities: null,
  scribing: Object.freeze({slotsPerLevel: 1, goldPerLevel: 50}),
  outcomes: Object.freeze({payFund: false}),
  camp: Object.freeze({image: '', poster: '', focalX: 50, focalY: 50, surface: 'frosted', autoOpen: true, places: Object.freeze({})}),
});

const plain = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const wholeIn = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const cleanText = (v, max) => typeof v === 'string' && v.length >= 1 && v.length <= max && v === v.trim() && !/[<>]/.test(v);

/** Problems with a settings object (what GM Setup is about to save). Empty array means valid. */
export function configProblems(c) {
  const e = [];
  if (!plain(c)) return ['Settings must be an object.'];
  for (const type of INTERVAL_TYPES) if (!wholeIn(c.intervals?.[type], 1, LIMITS.maxSlots)) e.push(`${type[0].toUpperCase()}${type.slice(1)} period: enter a whole number from 1 to ${LIMITS.maxSlots}.`);
  if (!cleanText(c.unit, 20)) e.push('Unit name: enter a short word such as day (plain text, up to 20 characters).');
  if (typeof c.requireApproval !== 'boolean') e.push('Require GM approval must be on or off.');
  if (typeof c.carryOver !== 'boolean') e.push('Carry over must be on or off.');
  if (c.maxActivities !== null && !wholeIn(c.maxActivities, 1, LIMITS.maxActivities)) e.push(`Maximum activities: leave empty for no limit, or enter a whole number from 1 to ${LIMITS.maxActivities}.`);
  if (!wholeIn(c.scribing?.slotsPerLevel, 1, 50)) e.push('Scribing time per spell level: enter a whole number from 1 to 50.');
  if (!(typeof c.scribing?.goldPerLevel === 'number' && Number.isFinite(c.scribing.goldPerLevel) && c.scribing.goldPerLevel >= 0 && c.scribing.goldPerLevel <= 1e6)) e.push('Scribing gold per spell level: enter 0 or more.');
  if (typeof c.outcomes?.payFund !== 'boolean') e.push('Pay gold into the party fund must be on or off.');
  const camp = c.camp;
  e.push(...mediaProblems(camp?.image, camp?.poster ?? ''));
  for (const k of ['focalX', 'focalY']) if (!(typeof camp?.[k] === 'number' && camp[k] >= 0 && camp[k] <= 100)) e.push(`Campfire ${k === 'focalX' ? 'horizontal' : 'vertical'} position: enter 0 to 100.`);
  if (!SURFACES.includes(camp?.surface)) e.push('Surface look must be frosted or fade.');
  if (typeof camp?.autoOpen !== 'boolean') e.push('Open the camp when presenting must be on or off.');
  e.push(...placesProblems(camp?.places ?? {}));
  return e;
}

/** Stored settings with defaults filled in for anything missing or of the wrong type. Reading never throws. */
export function normalizeConfig(raw) {
  const d = DEFAULT_CONFIG, r = plain(raw) ? raw : {};
  const num = (v, fallback, lo, hi) => (wholeIn(v, lo, hi) ? v : fallback);
  return {
    intervals: Object.fromEntries(INTERVAL_TYPES.map(t => [t, num(r.intervals?.[t], d.intervals[t], 1, LIMITS.maxSlots)])),
    unit: cleanText(r.unit, 20) ? r.unit : d.unit,
    requireApproval: typeof r.requireApproval === 'boolean' ? r.requireApproval : d.requireApproval,
    carryOver: typeof r.carryOver === 'boolean' ? r.carryOver : d.carryOver,
    maxActivities: r.maxActivities === null || r.maxActivities === undefined ? null : num(r.maxActivities, null, 1, LIMITS.maxActivities),
    scribing: {
      slotsPerLevel: num(r.scribing?.slotsPerLevel, d.scribing.slotsPerLevel, 1, 50),
      goldPerLevel: typeof r.scribing?.goldPerLevel === 'number' && r.scribing.goldPerLevel >= 0 && r.scribing.goldPerLevel <= 1e6 ? r.scribing.goldPerLevel : d.scribing.goldPerLevel,
    },
    outcomes: {payFund: typeof r.outcomes?.payFund === 'boolean' ? r.outcomes.payFund : d.outcomes.payFund},
    camp: {
      image: cleanPath(r.camp?.image) ? r.camp.image : d.camp.image,
      poster: cleanPath(r.camp?.poster) ? r.camp.poster : d.camp.poster,
      focalX: typeof r.camp?.focalX === 'number' && r.camp.focalX >= 0 && r.camp.focalX <= 100 ? r.camp.focalX : d.camp.focalX,
      focalY: typeof r.camp?.focalY === 'number' && r.camp.focalY >= 0 && r.camp.focalY <= 100 ? r.camp.focalY : d.camp.focalY,
      surface: SURFACES.includes(r.camp?.surface) ? r.camp.surface : d.camp.surface,
      autoOpen: typeof r.camp?.autoOpen === 'boolean' ? r.camp.autoOpen : d.camp.autoOpen,
      places: normalizePlaces(r.camp?.places),
    },
  };
}

/** "1 day", "7 days". Plural by adding s: the GM's unit word is used as typed. */
export const countLabel = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** The typed Extended length as a number, or null while it is empty or not a whole number from 1 to the limit. */
export function extendedValue(text) {
  const t = String(text ?? '').trim();
  const n = /^\d+$/.test(t) ? Number(t) : null;
  return n !== null && wholeIn(n, 1, LIMITS.maxSlots) ? n : null;
}

/** Slots in a new period: the configured count for Short and Long; for Extended the GM's own whole number, which must be given (no default). */
export function periodLength(type, cfg, extended) {
  if (!PERIOD_TYPES.includes(type)) return {error: 'Choose Short, Long or Extended.'};
  if (type !== 'extended') return {length: cfg.intervals[type]};
  if (!wholeIn(extended, 1, LIMITS.maxSlots)) return {error: `Enter the length of the Extended downtime as a whole number of ${cfg.unit}s, from 1 to ${LIMITS.maxSlots}.`};
  return {length: extended};
}

// ---------- slots ----------
export const participant = (period, actorId) => period?.participants?.find(p => p.actorId === actorId) ?? null;
/** Slots one character has in a period: the period length plus any slots carried over from the last one. */
export const capacityOf = (period, actorId) => (participant(period, actorId) ? period.length + (participant(period, actorId).extra || 0) : 0);
export const requestList = period => Object.values(period?.requests ?? {});
export const liveRequests = (period, actorId) => requestList(period).filter(r => r.actorId === actorId && LIVE_STATUSES.includes(r.status));
export const slotsOf = r => Array.from({length: r.span}, (_, i) => r.start + i);

/** Slot number -> the live request holding it, for one character. */
export function slotMap(period, actorId, ignoreId = null) {
  const map = new Map();
  for (const r of liveRequests(period, actorId)) if (r.id !== ignoreId) for (const n of slotsOf(r)) map.set(n, r);
  return map;
}

/** {total, spent, remaining}. Computed from the requests every time, so it cannot drift. */
export function budgetOf(period, actorId) {
  const total = capacityOf(period, actorId);
  const spent = Math.min(total, slotMap(period, actorId).size);
  return {total, spent, remaining: Math.max(0, total - spent)};
}

/** Does this activity need the GM's approval? The activity's own true/false wins (false skips approval even while the module setting is on); null follows the module setting "Require GM approval". */
export const approvalNeeded = (activity, cfg) => (typeof activity?.requires_approval === 'boolean' ? activity.requires_approval : cfg.requireApproval !== false);

/**
 * Scribing time (slots) and gold for a spell level, from GM Setup. A cantrip (level 0) has no time or gold in the rule, so it
 * returns {span: null, gold: null, ask: true}: the player proposes the time and the GM sets time and gold at approval.
 */
export function scribingCost(level, cfg) {
  if (!wholeIn(level, 0, LIMITS.maxSpellLevel)) return {error: `Spell level must be a whole number from 0 (a cantrip) to ${LIMITS.maxSpellLevel}.`};
  if (level === 0) return {span: null, gold: null, ask: true};
  return {span: level * cfg.scribing.slotsPerLevel, gold: level * cfg.scribing.goldPerLevel};
}

/** Slots for a Crafting effort: the same counts as the period types. Extended has none here: the player proposes it and the GM sets it at approval. */
export const EFFORTS = Object.freeze(['short', 'long', 'extended']);
export const effortSpan = (effort, cfg) => (effort === 'extended' ? null : cfg.intervals[effort] ?? null);

/**
 * What a request would take: {span, gold, inputs, effort} or {error}. input: {activityId, start, span?, details?, spell?, level?, what?, effort?}.
 * Only the fields that matter are kept, so a request never stores stray data. `effort` is stored on the request as short|long|extended.
 */
export function costOf(activity, input, cfg, ctx = null) {
  const details = typeof input.details === 'string' ? input.details : '';
  if (details.length > LIMITS.maxDetails) return {error: `Details are longer than ${LIMITS.maxDetails} characters.`};
  const proposed = () => (wholeIn(input.span, 1, LIMITS.maxSlots) ? input.span : null);
  const std = standardCost(activity, input, cfg, ctx, details);
  if (std) return std;
  if (activity.kind === 'scribing') {
    const spell = typeof input.spell === 'string' ? input.spell.trim() : '';
    if (!spell || spell.length > LIMITS.maxName) return {error: 'Name the spell to scribe (up to 80 characters).'};
    const c = scribingCost(input.level, cfg);
    if (c.error) return c;
    if (c.ask) {
      const span = proposed();
      if (span === null) return {error: `A cantrip has no set time. Choose how many ${cfg.unit}s you propose; the GM sets the time and gold.`};
      return {span, gold: null, inputs: {details, spell, level: 0}};
    }
    return {span: c.span, gold: c.gold, inputs: {details, spell, level: input.level}};
  }
  if (activity.kind === 'crafting') {
    const what = typeof input.what === 'string' ? input.what.trim() : '';
    if (!what || what.length > LIMITS.maxName) return {error: 'Say what you are making (up to 80 characters).'};
    if (!EFFORTS.includes(input.effort)) return {error: 'Choose the effort: Short, Long or Extended.'};
    const span = effortSpan(input.effort, cfg) ?? proposed();
    if (span === null) return {error: `An Extended effort needs the number of ${cfg.unit}s you propose; the GM sets it when approving.`};
    return {span, gold: activity.gold, inputs: {details, what}, effort: input.effort};
  }
  const span = activity.slots ?? input.span;
  if (!wholeIn(span, 1, LIMITS.maxSlots)) return {error: `Choose how many ${cfg.unit}s this takes (a whole number of 1 or more).`};
  return {span, gold: activity.gold, inputs: {details}};
}

/**
 * The standard activities when their partner is there (ctx from sources.mjs, worked out on the GM's client): Crafting picks a known
 * recipe (its effort sets the time), Research picks a profession (its XP and tier are recorded), Scribing picks a learnable spell
 * (optionally from a scroll the character owns). Returns null when ctx says free text, so the activity works as before.
 */
export function standardCost(activity, input, cfg, ctx, details) {
  if (!ctx || ctx.kind !== activity.kind || ctx.mode === 'free') return null;
  if (activity.kind === 'crafting') {
    const r = (ctx.recipes ?? []).find(x => x.id === input.recipeId);
    if (!r) return {error: 'Choose a recipe your character knows that fits the time left.'};
    return {span: r.span, gold: activity.gold, inputs: {details, what: r.name, recipeId: r.id}, effort: r.effort};
  }
  if (activity.kind === 'research') {
    const p = (ctx.professions ?? []).find(x => x.professionId === input.professionId);
    if (!p) return {error: 'Choose one of your character\'s professions.'};
    return {span: researchSpan(cfg), gold: activity.gold, inputs: {details, professionId: p.professionId, profession: p.name, xp: p.xp, tier: p.tier}};
  }
  if (activity.kind === 'scribing') {
    const sp = (ctx.spells ?? []).find(x => x.uuid === input.spellUuid);
    if (!sp) return {error: 'Choose a spell your character can learn in the time left.'};
    const useScroll = input.useScroll === true || input.useScroll === 'true';
    if (useScroll && !sp.scrollId) return {error: `Your character has no spell scroll of ${sp.name}.`};
    const c = scribingCost(sp.level, cfg);
    if (c.error || c.ask) return {error: 'Cantrips cannot be scribed.'};
    return {span: c.span, gold: c.gold, inputs: {details, spell: sp.name, level: sp.level, spellUuid: sp.uuid, useScroll, scrollId: useScroll ? sp.scrollId : null}};
  }
  return null;
}

/**
 * A locked plan (the GM marked the character done picking) refuses a player's changes; the GM is never refused. Returns a sentence or ''.
 * N5: during the short grace after the lock, only a request carrying the lock's token (the plan the player's client held) gets through.
 */
export function lockProblem(period, actorId, who, now, {action = 'request', token = null} = {}) {
  const part = participant(period, actorId);
  if (!part?.locked || who?.isGM) return '';
  if (action === 'request' && Number.isFinite(part.finalUntil) && now <= part.finalUntil && typeof part.finalToken === 'string' && part.finalToken && token === part.finalToken) return '';
  return 'The GM has locked this character\'s plan for this downtime.';
}

/**
 * Everything wrong with a request, as plain sentences (empty = it fits). ignoreId lets an adjustment move an existing request.
 * period.maxActivities (null = off) limits how many live requests one character may hold.
 */
export function requestProblems(period, activity, input, cfg, {ignoreId = null, ctx = null} = {}) {
  const e = [];
  if (!period || period.status === 'closed') return ['There is no open downtime period.'];
  if (!participant(period, input.actorId)) return ['That character is not part of this downtime.'];
  if (!activity || !period.activities.includes(activity.id)) return ['That activity is not available in this downtime.'];
  const c = costOf(activity, input, cfg, ctx);
  if (c.error) return [c.error];
  const total = capacityOf(period, input.actorId);
  if (!wholeIn(input.start, 1, total)) return [`Choose a first ${cfg.unit} from 1 to ${total}.`];
  if (input.start + c.span - 1 > total) e.push(`It needs ${countLabel(c.span, cfg.unit)} from ${cfg.unit} ${input.start}, but the period ends at ${cfg.unit} ${total}.`);
  else {
    const taken = slotMap(period, input.actorId, ignoreId);
    const clash = Array.from({length: c.span}, (_, i) => input.start + i).filter(n => taken.has(n));
    if (clash.length) e.push(`${cfg.unit[0].toUpperCase()}${cfg.unit.slice(1)} ${clash.join(', ')} already ${clash.length === 1 ? 'has' : 'have'} an activity.`);
  }
  if (period.maxActivities !== null && period.maxActivities !== undefined && !ignoreId) {
    if (liveRequests(period, input.actorId).length >= period.maxActivities) e.push(`This downtime allows ${period.maxActivities} ${period.maxActivities === 1 ? 'activity' : 'activities'} each.`);
  }
  return e;
}
