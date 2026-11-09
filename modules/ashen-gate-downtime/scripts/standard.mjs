/**
 * Pure rules for the three standard activities (Crafting, Research, Scribing) when their partners are there: the Profession Ledger
 * for Crafting and Research, the dnd5e spells compendium for Scribing. No Foundry globals: sources.mjs reads the world and hands the
 * plain data in. Robb's decisions (2026-11-09) are the only numbers here: Research takes the Long period's slots, Scribing's DC is
 * 10 + 2 per spell level above 1st, and the default XP award is 1 + 1 for each tier beyond Apprentice.
 */
import {LIMITS} from './constants.mjs';

export const EFFORT_KEYS = Object.freeze(['short', 'long', 'extended']);
export const TIERS = Object.freeze(['Apprentice', 'Journeyman', 'Expert', 'Artisan', 'Master']);
export const DC_RANGE = Object.freeze({min: 1, max: 40});
const wholeIn = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;

/** A recipe's effort as short|long|extended (any case), or null when it is missing or unknown. */
export const effortKey = e => { const k = String(e ?? '').trim().toLowerCase(); return EFFORT_KEYS.includes(k) ? k : null; };

/**
 * Slots a recipe's effort takes in this period: Short and Long are the GM Setup counts; Extended only exists in an Extended
 * period and takes its whole length (the GM confirms the span when approving). null = it cannot be done in this period.
 */
export function recipeSpan(effort, cfg, period) {
  const k = effortKey(effort);
  if (!k) return null;
  if (k === 'extended') return period?.type === 'extended' && wholeIn(period.length, 1, LIMITS.maxSlots) ? period.length : null;
  return cfg.intervals[k] ?? null;
}

/** The longest run of consecutive free slot numbers. */
export function longestRun(free) {
  let best = 0, cur = 0, last = null;
  for (const n of [...free].sort((a, b) => a - b)) { cur = last !== null && n === last + 1 ? cur + 1 : 1; best = Math.max(best, cur); last = n; }
  return best;
}

/** Research takes the Long period's slot count (GM Setup). */
export const researchSpan = cfg => cfg.intervals.long;

/** Scribing's Arcana DC: 10 at level 1, +2 for each level above (2 → 12, 3 → 14 …). */
export const scribingDC = level => (wholeIn(level, 1, LIMITS.maxSpellLevel) ? 10 + 2 * (level - 1) : null);

/** The default profession XP award: Apprentice 1, Journeyman 2, Expert 3, Artisan 4, Master 5. An unknown tier counts as Apprentice. */
export function defaultXp(tier) {
  const i = TIERS.findIndex(t => t.toLowerCase() === String(tier ?? '').trim().toLowerCase());
  return i < 0 ? 1 : i + 1;
}

export const dcProblem = dc => (wholeIn(dc, DC_RANGE.min, DC_RANGE.max) ? '' : `Set the DC as a whole number from ${DC_RANGE.min} to ${DC_RANGE.max}.`);

/** The recipes a character can pick for Crafting now: known, an item craft (not an activity), with an effort that fits the free run. */
export function fittingRecipes(recipes, {cfg, period, run}) {
  return (recipes ?? []).map(r => ({...r, effort: effortKey(r.effort), span: recipeSpan(r.effort, cfg, period)}))
    .filter(r => r.effort && r.span !== null && r.span <= run)
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- the Ledger's check for a profession ----------
/** Copies of the Ledger's built-in defaults (Profession Ledger checks.mjs, 0.48): a profession's tool and its check skill. GM edits come from its saved mapping. */

// ---------- spells ----------
/** The highest spell level a character can cast: the highest level with slots, or the pact magic level. 0 = none. */
export function maxCastLevel(spells) {
  let best = 0;
  for (let l = 1; l <= LIMITS.maxSpellLevel; l++) if (Number(spells?.[`spell${l}`]?.max) > 0) best = l;
  const pact = spells?.pact;
  if (Number(pact?.max) > 0 && Number(pact?.level) > best) best = Math.min(LIMITS.maxSpellLevel, Number(pact.level));
  return best;
}

const lower = s => String(s ?? '').trim().toLowerCase();
/** True when the character already has this spell: same source uuid, else same identifier, else same name. */
export function alreadyKnown(spell, owned) {
  return owned.some(o => (spell.uuid && o.sourceUuid && o.sourceUuid === spell.uuid) || (spell.identifier && o.identifier && o.identifier === spell.identifier) || (lower(o.name) && lower(o.name) === lower(spell.name)));
}

/**
 * The spells a character can learn by Scribing: on the spell list of one of their classes, levels 1 to the highest they can cast,
 * not already on the character, and whose time fits the free run. Sorted by level, then name.
 * spells: [{uuid, name, level, identifier?}]; lists: [Set of uuids or identifiers] (one per class the character has).
 */
export function learnableSpells({spells, lists, maxLevel, owned, run, slotsPerLevel}) {
  const onList = s => lists.some(l => l.has(s.uuid) || (s.identifier && l.has(s.identifier)));
  const seen = new Set();
  return (spells ?? []).filter(s => wholeIn(s.level, 1, maxLevel) && s.level * slotsPerLevel <= run && onList(s) && !alreadyKnown(s, owned ?? []))
    .filter(s => (seen.has(s.uuid) ? false : seen.add(s.uuid)))
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

/** [{level, label, spells}] for a grouped select. */
export const groupByLevel = list => [...new Set(list.map(s => s.level))].map(level => ({level, label: `Level ${level}`, spells: list.filter(s => s.level === level)}));

/**
 * The spell scroll for a spell in an inventory: a consumable of type scroll whose Cast activity names the spell's uuid, else one named
 * "Spell Scroll: <spell name>". items: [{id, name, type, subtype, quantity, castUuids: [..]}].
 */
export function scrollFor(items, spell) {
  const scrolls = (items ?? []).filter(i => i.type === 'consumable' && i.subtype === 'scroll' && Number(i.quantity ?? 1) > 0);
  return scrolls.find(i => spell.uuid && (i.castUuids ?? []).includes(spell.uuid)) ?? scrolls.find(i => lower(i.name) === `spell scroll: ${lower(spell.name)}`) ?? null;
}

/** What using up one scroll does: lower the quantity, or delete it when it is the last one. */
export const scrollUse = item => (Number(item?.quantity ?? 1) > 1 ? {update: {_id: item.id, 'system.quantity': Number(item.quantity) - 1}} : {delete: item.id});
