/**
 * A player's plan: activities chosen for free slots, held in the window until Submit. Pure helpers (no Foundry globals) so the
 * checks the window makes before sending are the same ones the GM's client makes (rules.mjs), and are tested without a window.
 */
import {costOf, countLabel} from './rules.mjs';

/** Slot numbers (1-based) that hold no request and no planned entry. */
export function freeSlots(character, drafts = []) {
  const taken = new Set(drafts.flatMap(d => Array.from({length: d.span}, (_, i) => d.start + i)));
  return character.slots.filter(s => !s.request && !taken.has(s.n)).map(s => s.n);
}

/** Runs of consecutive numbers: [1,2,3,5] -> [[1,3],[5,5]]. */
export const runs = nums => nums.reduce((out, n) => { const last = out.at(-1); if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]); return out; }, []);

/**
 * Checks the form against the character's free slots. Returns {ok: true, entry} or {ok: false, error}. A mistake is explained in
 * a sentence next to the form; nothing is guessed or fixed.
 */
export function checkPlanEntry({character, offered, drafts, form, settings, max}) {
  const activity = offered.find(a => a.id === form.activityId);
  if (!activity) return {ok: false, error: 'Choose an activity.'};
  const unit = settings.unit;
  const start = Number(form.start);
  const c = costOf(activity, {span: form.span === '' || form.span === undefined ? undefined : Number(form.span), details: form.details ?? '', spell: form.spell, level: form.level === '' || form.level === undefined ? undefined : Number(form.level), what: form.what, effort: form.effort || undefined}, {unit, scribing: settings.scribing, intervals: settings.intervals});
  if (c.error) return {ok: false, error: c.error};
  if (!Number.isSafeInteger(start)) return {ok: false, error: `Choose the first ${unit}.`};
  const free = new Set(freeSlots(character, drafts));
  for (let n = start; n < start + c.span; n++) if (!free.has(n)) return {ok: false, error: n > character.total ? `It needs ${countLabel(c.span, unit)} from ${unit} ${start}, but the period ends at ${unit} ${character.total}.` : `${unit[0].toUpperCase()}${unit.slice(1)} ${n} is not free.`};
  if (max !== null && max !== undefined && character.requests.filter(r => ['pending', 'approved', 'resolved'].includes(r.status)).length + drafts.length >= max) return {ok: false, error: `This downtime allows ${max} ${max === 1 ? 'activity' : 'activities'} each.`};
  return {ok: true, entry: {activityId: activity.id, name: activity.name, start, span: c.span, gold: c.gold, details: form.details ?? '', ...(activity.kind === 'scribing' ? {spell: String(form.spell ?? '').trim(), level: Number(form.level)} : {}), ...(activity.kind === 'crafting' ? {what: String(form.what ?? '').trim(), effort: form.effort} : {})}};
}

/** What Submit sends for one planned entry (only the fields the request takes). */
export const toRequest = (actorId, d) => ({actorId, activityId: d.activityId, start: d.start, span: d.span, details: d.details, spell: d.spell, level: d.level, what: d.what, effort: d.effort});
