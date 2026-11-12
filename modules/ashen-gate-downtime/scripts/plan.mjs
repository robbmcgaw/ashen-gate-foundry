/**
 * A player's plan: activities chosen for free slots, held in the window until Submit. Pure helpers (no Foundry globals) so the
 * checks the window makes before sending are the same ones the GM's client makes (rules.mjs), and are tested without a window.
 */
import {costOf, countLabel, scribingCost} from './rules.mjs';

/** The planned entries that belong to this character (an entry without an actorId belongs to whoever is being planned for). */
export const draftsOf = (character, drafts = []) => drafts.filter(d => !d.actorId || d.actorId === character.actorId);

/** Slot numbers (1-based) that hold no request and no planned entry. */
export function freeSlots(character, drafts = []) {
  const taken = new Set(draftsOf(character, drafts).flatMap(d => Array.from({length: d.span}, (_, i) => d.start + i)));
  return character.slots.filter(s => !s.request && !taken.has(s.n)).map(s => s.n);
}

/** Runs of consecutive numbers: [1,2,3,5] -> [[1,3],[5,5]]. */
export const runs = nums => nums.reduce((out, n) => { const last = out.at(-1); if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]); return out; }, []);

/**
 * Checks the form against the character's free slots. Returns {ok: true, entry} or {ok: false, error}. A mistake is explained in
 * a sentence next to the form; nothing is guessed or fixed.
 */
export function checkPlanEntry({character, offered, drafts, form, settings, max, ctx = null, gm = false}) {
  const activity = offered.find(a => a.id === form.activityId);
  if (!activity) return {ok: false, error: 'Choose an activity.'};
  if (character.locked && !gm) return {ok: false, error: 'The GM has locked your plan for this downtime.'};
  if (ctx && ctx.kind === activity.kind && ctx.mode === 'loading') return {ok: false, error: 'Your choices are still being read. Try again in a moment.'};
  const unit = settings.unit;
  const start = Number(form.start);
  const c = costOf(activity, {span: form.span === '' || form.span === undefined ? undefined : Number(form.span), details: form.details ?? '', spell: form.spell, level: form.level === '' || form.level === undefined ? undefined : Number(form.level), what: form.what, effort: form.effort || undefined,
    recipeId: form.recipeId, professionId: form.professionId, spellUuid: form.spellUuid, useScroll: form.useScroll === true || form.useScroll === 'true'}, {unit, scribing: settings.scribing, intervals: settings.intervals}, ctx);
  if (c.error) return {ok: false, error: c.error};
  if (!Number.isSafeInteger(start)) return {ok: false, error: `Choose the first ${unit}.`};
  const free = new Set(freeSlots(character, drafts));
  for (let n = start; n < start + c.span; n++) if (!free.has(n)) return {ok: false, error: n > character.total ? `It needs ${countLabel(c.span, unit)} from ${unit} ${start}, but the period ends at ${unit} ${character.total}.` : `${unit[0].toUpperCase()}${unit.slice(1)} ${n} is not free.`};
  if (max !== null && max !== undefined && character.requests.filter(r => ['pending', 'approved', 'resolved'].includes(r.status)).length + draftsOf(character, drafts).length >= max) return {ok: false, error: `This downtime allows ${max} ${max === 1 ? 'activity' : 'activities'} each.`};
  const std = ctx && ctx.kind === activity.kind && ctx.mode !== 'free';
  if (std && activity.kind === 'scribing' && draftsOf(character, drafts).some(d => d.spellUuid && d.spellUuid === c.inputs.spellUuid)) return {ok: false, error: `${c.inputs.spell} is already in your plan.`};
  const extra = !std ? {} : activity.kind === 'crafting' ? {recipeId: c.inputs.recipeId, what: c.inputs.what, effort: c.effort}
    : activity.kind === 'research' ? {professionId: c.inputs.professionId, profession: c.inputs.profession}
    : {spellUuid: c.inputs.spellUuid, spell: c.inputs.spell, level: c.inputs.level, useScroll: c.inputs.useScroll};
  return {ok: true, entry: {activityId: activity.id, actorId: character.actorId, name: activity.name, start, span: c.span, gold: c.gold, details: form.details ?? '', ...(activity.kind === 'scribing' ? {spell: String(form.spell ?? '').trim(), level: Number(form.level)} : {}), ...(activity.kind === 'crafting' ? {what: String(form.what ?? '').trim(), effort: form.effort} : {}), ...extra}};
}

/** Time and gold for the Scribing form, as the plan form shows them: {planCost, planLevelInvalid}. Other kinds have none. */
export function planCostFor(activity, form, cfg) {
  if (activity?.kind !== 'scribing' || form.level === '') return {planCost: null, planLevelInvalid: false};
  const s = scribingCost(Number(form.level), cfg);
  return s.error ? {planCost: null, planLevelInvalid: true} : {planCost: s, planLevelInvalid: false};
}

/** What Submit sends for one planned entry (only the fields the request takes). */
export const toRequest = (actorId, d) => ({actorId, activityId: d.activityId, start: d.start, span: d.span, details: d.details, spell: d.spell, level: d.level, what: d.what, effort: d.effort,
  ...Object.fromEntries(['recipeId', 'professionId', 'spellUuid', 'useScroll'].filter(k => d[k] !== undefined).map(k => [k, d[k]]))});

/** The choices of a standard activity for the form, read once per state revision from the GM's client. Returns {mode: 'loading'} until they arrive. */
export function optionsFor(plan, service, {rev, actorId, activity}, onReady = () => {}) {
  if (!actorId || !['crafting', 'research', 'scribing'].includes(activity?.kind) || service.standardAvailable?.() === false) return null;
  plan.options ??= new Map();
  const key = `${rev}|${actorId}|${activity.id}`;
  const have = plan.options.get(key);
  if (have) return have;
  const loading = {kind: activity.kind, mode: 'loading'};
  plan.options.set(key, loading);
  Promise.resolve().then(() => service.options(actorId, activity.id))
    .then(ctx => ctx ?? {kind: activity.kind, mode: 'free', note: ''}, err => ({kind: activity.kind, mode: 'free', note: `The choices could not be read (${err?.message ?? err}), so this takes free text.`}))
    .then(ctx => { plan.options.set(key, ctx); for (const k of plan.options.keys()) if (!k.startsWith(`${rev}|`)) plan.options.delete(k); onReady(); });
  return loading;
}

/**
 * The GM marked a character as done picking: send the entries this client still holds for that character to the GM (the same request a
 * player's Submit makes, carrying the lock's token so the GM's client lets them in) and drop them from the plan, sent or not, since the plan
 * is now locked. Returns {sent, failed}.
 */
export async function flushLockedPlan(service, plan, actorId, token = null) {
  const mine = plan.drafts.filter(d => (d.actorId ?? plan.actorId) === actorId);
  const all = [...mine], {failed} = await submitDrafts(service, actorId, mine, {finalToken: token});
  for (const d of all) { const i = plan.drafts.indexOf(d); if (i >= 0) plan.drafts.splice(i, 1); }
  return {sent: all.length - failed.length, failed};
}

/** The plan a player is building on this client. The Downtime window and the Camp view share one, so a plan made in either shows in both. Never saved. */
export const createPlanStore = () => ({drafts: [], actorId: null});

/**
 * Sends each planned entry for one character through the service. Entries that were sent leave `drafts`; the ones the GM's client
 * refused stay, with the reason. Returns {failed: ['<name>: <reason>', ...]}.
 */
export async function submitDrafts(service, actorId, drafts, {finalToken = null} = {}) {
  const failed = [];
  for (const d of [...drafts]) {
    try { await service.request({...toRequest(d.actorId ?? actorId, d), ...(typeof finalToken === 'string' && finalToken ? {finalToken} : {})}); drafts.splice(drafts.indexOf(d), 1); }
    catch (err) { failed.push(`${d.name}: ${err.message}`); }
  }
  return {failed};
}
