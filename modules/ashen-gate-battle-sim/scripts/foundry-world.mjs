/**
 * The Foundry and dnd5e side of a run: reads creatures from sim-scene tokens, builds the combat, moves tokens and
 * performs actions through dnd5e activities with every dialog bypassed. Everything here runs only on a sim scene, on
 * unlinked tokens' synthetic actors (assertSimScene and the write guard enforce that). Foundry V14 names were checked
 * against the V14 build 367 client source; dnd5e names against release 6.0.6. Lines marked UNVERIFIED were not run live.
 */
import {MODULE_ID, FLAG_RUN, AG_PANEL, normalizeSpeed} from './constants.mjs';
import {key as cellKey, footprint, gapFt} from './grid.mjs';
import {isolateActor, clearLeftovers} from './isolate.mjs';
import {AREA_SHAPES} from './area.mjs';
import {validMultiattack, saveEndsProblems, validSaveEnds, MAX_VARIANTS, useHintProblems, useHintFor, targetingProblems, targetingFor, spellPrefsProblems, spellPrefsFor, isSpellcastingFeat, markedBy, spellOpenerCategory} from './ag-rules-contracts.mjs';
import {expandMultiattack} from './ag-rules-multiattack.mjs';
import {readFeatures, activitiesOf, decideReaction, surviveApplies, sneakApplies} from './combat-flags.mjs';
import {notCombat, activationSkip} from './skips.mjs';
import {readEffects, hasValue} from './effect-rule.mjs';
import {attackMods, autoFailSave, effectLinks, escapeInfo, expiryOf, conditionImmunities, effectDue, planEffectApplication, saveOutcome, deathDamageOutcome, ESCAPABLE, INCAPACITATING} from './ag-rules-conditions.mjs';

const SUPPORTED = new Set(['attack', 'save', 'damage', 'heal']);
const SKIP_REASONS = {
  cast: 'Cast activities are not supported in this version.', check: 'Ability check activities are not supported in this version (an escape DC is read only from a check activity with a numeric DC and no activation).',
  enchant: 'Enchant activities are not supported in this version.', forward: 'Forward activities are not supported in this version.',
  summon: 'Summoning is not supported in this version.', teleport: 'Teleport activities are not supported in this version.',
  transform: 'Transform activities are not supported in this version.'
};
const asArray = c => (c?.values ? [...c.values()] : Array.isArray(c) ? c : []);

/** Average of a dice formula, from the minimum and maximum results. Returns null when it cannot be read. */
export function averageOf(formula, data = {}, RollClass = globalThis.Roll) {
  try {
    if (!formula) return 0;
    const lo = new RollClass(formula, data).evaluateSync({minimize: true}).total;
    const hi = new RollClass(formula, data).evaluateSync({maximize: true}).total;
    return (lo + hi) / 2;
  } catch { return null; }
}
function partFormula(part) {
  if (part?.custom?.enabled && part.custom.formula) return part.custom.formula;
  if (typeof part?.formula === 'string' && part.formula) return part.formula;
  const dice = part?.number && part?.denomination ? `${part.number}d${part.denomination}` : '';
  return [dice, part?.bonus].filter(Boolean).join(' + ');
}
/**
 * The damage rolls dnd5e itself will make for this activity, as [{formula, data}]. getDamageConfig is dnd5e's own resolver: it
 * adds the weapon's ability modifier (@mod) and magical bonus, the scaling at the cast level and any applied-rule bonus, none of
 * which are in the stored damage part. Returns null when the activity cannot say (older data or a test stand-in).
 */
function resolvedRolls(activity, data) {
  if (typeof activity.getDamageConfig !== 'function') return null;
  try {
    const rolls = activity.getDamageConfig({}, {rollData: data})?.rolls;
    if (!Array.isArray(rolls)) return null;
    return rolls.filter(r => r?.parts?.length).map(r => ({formula: r.parts.join(' + '), data: r.data ?? data}));
  } catch { return null; }
}
function averageDamage(activity, data) {
  const resolved = activity.type === 'heal' ? null : resolvedRolls(activity, data);
  if (resolved) {
    let total = 0;
    for (const r of resolved) { const a = averageOf(r.formula, r.data); if (a === null) return null; total += a; }
    return total;
  }
  const parts = activity.type === 'heal' ? [activity.healing].filter(Boolean) : asArray(activity.damage?.parts);
  let total = 0;
  for (const p of parts) { const f = partFormula(p); const a = averageOf(f, data); if (a === null) return null; total += a; }
  return total;
}
/**
 * How many times a damage activity with no roll to hit and no save lands on its target: Magic Missile's darts. Read from the
 * activity's own target count (a deterministic formula such as "3" or "@item.level + 2", resolved with the roll data at the
 * cast level). 1 for everything else.
 */
export function dartsOf(item, activity, data) {
  if (activity.type !== 'damage' || item.type !== 'spell' || activity.target?.template?.type) return 1;
  const raw = activity.target?.affects?.count;
  if (raw === undefined || raw === null || String(raw).trim() === '') return 1;
  const n = Number.isFinite(Number(raw)) ? Number(raw) : averageOf(String(raw), data);
  return Number.isFinite(n) && n > 1 ? Math.min(20, Math.floor(n)) : 1;
}
/**
 * Speed in feet from dnd5e's prepared data (system.attributes.movement.speeds, which already includes conditions and
 * effects: a grappled, restrained or paralyzed creature has 0). 0 stays 0. The sim moves on a flat grid, so the higher of
 * walking and flying counts. Only when neither is set at all is 30 assumed, and `assumed` says so.
 */
export function speedOf(movement) {
  const set = ['walk', 'fly'].map(k => movement?.speeds?.[k]).filter(v => v !== null && v !== undefined && v !== '').map(Number).filter(Number.isFinite);
  return set.length ? {ft: Math.max(...set), assumed: false} : {ft: 30, assumed: true};
}
const num = v => (Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * The AI's description of one activity, or {skip: reason}. Area save and damage activities carry an `area` the AI uses to find targets.
 */
export function buildOption(actor, item, activity) {
  const type = activity.type;
  const nc = notCombat(item, activity);
  if (nc) return {skip: nc.reason, kind: nc.kind};
  const act = activity.activation?.type;
  const slot = act === 'action' ? 'action' : act === 'bonus' ? 'bonus' : act === 'legendary' ? 'legendary' : null;
  if (type === 'utility' || type === 'enchant') {
    if (!slot) { const s = activationSkip(act); return {skip: s.reason, kind: s.kind}; }
    return buildBuff(actor, item, activity, slot);
  }
  if (!SUPPORTED.has(type)) return {skip: SKIP_REASONS[type] ?? `${type} activities are not supported in this version.`, kind: 'unsupported'};
  if (!slot) { const s = activationSkip(act); return {skip: s.reason, kind: s.kind}; }
  const data = activity.getRollData?.({deterministic: true}) ?? actor.getRollData?.() ?? {};
  const each = averageDamage(activity, data);
  if (each === null) return {skip: 'Its damage formula could not be read.', kind: 'needs-data'};
  const darts = dartsOf(item, activity, data);
  const avg = each * darts;
  const r = activity.range ?? {}, ir = item.system?.range ?? {};
  const units = r.units || ir.units || 'ft';
  const reach = Math.max(5, num(r.reach) ?? num(ir.reach) ?? 5);
  const value = num(r.value) ?? num(ir.value);
  const touchLike = units === 'touch' || units === 'self' || (units === 'ft' && !value);
  const actionType = activity.actionType ?? '';
  const melee = type === 'attack' ? String(actionType).startsWith('m') || (!actionType && touchLike) : touchLike;
  const range = touchLike ? 5 : units === 'mi' ? 5280 * (value ?? 1) : value ?? 5;
  const mod = String(activity.labels?.modifier ?? '').replace(/\s/g, '');
  const toHit = /^[+-]?\d+$/.test(mod) ? Number(mod) : null;
  const ability = [...(activity.save?.ability ?? [])][0];
  const tpl = activity.target?.template ?? {};
  let area = null;
  if (tpl.type && (type === 'save' || type === 'damage')) {
    if (!AREA_SHAPES.includes(tpl.type)) return {skip: `The ${tpl.type} area shape is not supported in this version.`, kind: 'unsupported'};
    const size = num(tpl.size);
    if (!size) return {skip: 'Its area has no size.', kind: 'needs-data'};
    const selfOrigin = ['cone', 'line'].includes(tpl.type) || units === 'self' || !value;
    area = {shape: tpl.type, size, width: num(tpl.width) ?? 5, origin: selfOrigin ? 'self' : 'point'};
  }
  const option = {
    key: `${item.id}.${activity.id}`, itemId: item.id, activityId: activity.id, name: item.name, kind: type, itemType: item.type, finesse: Boolean(item.system?.properties?.has?.('fin')), slot, cost: slot === 'legendary' ? Math.max(1, num(activity.activation?.value) ?? 1) : undefined, melee, reach: melee ? reach : undefined,
    range, selfOnly: units === 'self', leveled: item.type === 'spell' && (item.system?.level ?? 0) > 0,
    toHit: toHit ?? 4, estimated: type === 'attack' && toHit === null, avg, ...(darts > 1 ? {darts} : {}),
    saveDc: num(activity.save?.dc?.value) ?? 10, saveAbility: ability ?? 'dex', onSave: activity.damage?.onSave ?? 'none',
    area,
    applies: effectLinks(activity).map(l => ({statuses: [...(item.effects?.get?.(l.id)?.statuses ?? [])], onSave: l.onSave})).filter(a => a.statuses.length)
  };
  return {option};
}

/** Average of an effect-change formula against the actor's roll data, or null. */
const changeAvg = (actor, activity) => { const data = activity.getRollData?.({deterministic: true}) ?? actor.getRollData?.() ?? {}; return f => { const n = Number(f); return Number.isFinite(n) && String(f).trim() !== '' ? n : averageOf(String(f ?? ''), data); }; };
const changesOf = e => { const c = e?.system?.changes ?? e?.changes ?? []; return (c?.values ? [...c.values()] : Array.isArray(c) ? c : []).map(x => ({key: x.key, type: x.type, mode: x.mode, value: x.value})); };

/**
 * A Utility or Enchant activity whose linked ActiveEffects help someone (the generic effect rule). The changes the sim can read
 * (attack and damage bonuses, advantage on attacks, AC, a weapon's magical bonus) give the option a value; an effect with no
 * readable change is skipped with the reason. Effects on an enemy and transform-style effects are not valued.
 */
function buildBuff(actor, item, activity, slot) {
  const links = effectLinks(activity);
  if (!links.length) return {skip: 'This Utility activity has no linked effect, so there is nothing the sim can apply. If it heals, make it a Heal activity with the healing formula (see the module README).', kind: 'no-effect'};
  const effs = links.map(l => item.effects?.get?.(l.id));
  if (effs.some(e => !e)) return {skip: `${item.name} links an effect it does not have.`, kind: 'needs-data'};
  const affects = activity.target?.affects?.type ?? '';
  if (affects === 'enemy') return {skip: 'Its effect lands on an enemy; the sim values only conditions that attacks and saves apply.', kind: 'cannot-value'};
  const r = activity.range ?? {}, ir = item.system?.range ?? {};
  const units = r.units || ir.units || (affects === 'self' ? 'self' : 'ft');
  const value = num(r.value) ?? num(ir.value);
  const selfOnly = affects === 'self' || units === 'self';
  const range = selfOnly ? 0 : units === 'touch' || !value ? 5 : units === 'mi' ? 5280 * value : value;
  const read = readEffects(effs.map(e => ({name: e.name, changes: changesOf(e), statuses: [...(e.statuses ?? [])], duration: e.duration})), changeAvg(actor, activity), {expiryOf});
  if (type_isEnchant(activity) && !(read.parts.magical > 0)) return {skip: `Its enchantment changes (${read.ignored.join(', ') || 'none'}) are not something the sim can value, so it is not used.`, kind: 'cannot-value'};
  if (!hasValue(read.parts)) return {skip: `Its effect changes (${read.ignored.join(', ') || 'none'}) are not something the sim can value, so it is not used.`, kind: 'cannot-value'};
  const concentration = Boolean(activity.duration?.concentration) || Boolean(item.system?.properties?.has?.('concentration'));
  return {option: {
    key: `${item.id}.${activity.id}`, itemId: item.id, activityId: activity.id, name: item.name, kind: 'buff', slot, melee: false, range: range || 5, selfOnly,
    leveled: item.type === 'spell' && (item.system?.level ?? 0) > 0, avg: 0, affordable: affordable(actor, item, activity),
    buff: {mode: type_isEnchant(activity) ? 'enchant' : 'effect', parts: read.parts, rounds: read.rounds, understood: read.understood, ignored: read.ignored, concentration, effectNames: effs.map(e => e.name), profileId: links[0].id}
  }};
}
const type_isEnchant = a => a.type === 'enchant';


/** The Sneak Attack damage the AI may count: {avg} from the damage activity's own formula, or null. */
function sneakInfo(actor, feat) {
  if (!feat.sneak) return null;
  const act = asArray(feat.sneak.item.system?.activities).find(x => (x._id ?? x.id) === feat.sneak.activity);
  if (!act) return null;
  const avg = averageDamage(act, act.getRollData?.({deterministic: true}) ?? actor.getRollData?.() ?? {});
  return avg > 0 ? {avg} : null;
}

/** Can this activity be paid for right now (slot, uses)? Never throws. */
export function affordable(actor, item, activity) {
  try {
    if (activity.canUse === false) return false;
    if (activity.requiresSpellSlot) {
      const lvl = item.system?.level ?? 0;
      const key = globalThis.CONFIG?.DND5E?.spellcasting?.[item.system?.method]?.getSpellSlotKey?.(lvl) ?? `spell${lvl}`;
      if (!(actor.system?.spells?.[key]?.value > 0)) return false;
    }
    const iu = item.system?.uses, au = activity.uses;
    if (iu?.max && !(iu.value > 0)) return false;
    if (au?.max && !(au.value > 0)) return false;
    return true;
  } catch { return true; }
}

const flagOf = item => item.getFlag?.(MODULE_ID, 'multiattack') ?? item.flags?.[MODULE_ID]?.multiattack ?? null;
export {validMultiattack, validSaveEnds, saveEndsProblems};
const NEEDS_MULTI = /^(multi-?attack|extra attack)/i;
const isMultiItem = item => flagOf(item) || NEEDS_MULTI.test(item.name ?? '') || ['multiattack', 'extra-attack'].includes(item.system?.identifier);

const HINT = "Add the flag to the creature's Multiattack item; the format is in Help.";
const names = o => (o.options ?? []).flat().flatMap(e => ('attack' in e ? [e.attack] : e.any === '*' ? [] : e.any ?? [])).filter(n => typeof n === 'string');

/**
 * The Multiattack data check for one actor: [{feature, problem}] for every Multiattack or Extra Attack feature that does not
 * carry valid `flags.ashen-gate-battle-sim.multiattack` naming only features the actor has. Read-only; it never guesses
 * attacks from descriptions.
 */
export function multiattackProblems(actor) {
  const items = asArray(actor?.items);
  const have = new Set(items.map(i => String(i.name ?? '').trim().toLowerCase()));
  const out = [];
  for (const item of items) {
    if (!isMultiItem(item)) continue;
    const flag = flagOf(item);
    if (!flag) out.push({feature: item.name, problem: 'it has no flags.ashen-gate-battle-sim.multiattack data'});
    else if (!validMultiattack(flag)) out.push({feature: item.name, problem: 'the Multiattack data is not valid (options must be non-empty lists of attacks with a count from 1 to 6)'});
    else {
      const gone = [...new Set(names(flag).filter(n => !have.has(n.trim().toLowerCase()) || n.trim().toLowerCase() === String(item.name ?? '').trim().toLowerCase()))];
      if (gone.length) out.push({feature: item.name, problem: `the data names attacks this creature does not have: ${gone.join(', ')}`});
    }
  }
  return out;
}
export const multiattackHint = HINT;


/**
 * expandMultiattack matches an attack by name and takes the first option with that name. A creature with two activities of one
 * name (a Javelin that is both a melee and a ranged attack) would then only ever Multiattack with the first of them, which is
 * out of range at distance. So the shared expander is run once for each way of choosing one option per repeated name, and the
 * variants are pooled (same attacks and counts listed once). The shared file is not changed.
 */
export function expandWithModes(flag, singles) {
  const byName = new Map();
  for (const o of singles) { const k = String(o.name).trim().toLowerCase(); byName.set(k, [...(byName.get(k) ?? []), o]); }
  const repeated = [...byName.values()].filter(list => list.length > 1).slice(0, 3);
  if (!repeated.length) return expandMultiattack(flag, singles);
  let picks = [[]];
  for (const list of repeated) picks = picks.flatMap(p => list.map(o => [...p, o]));
  const variants = [], seen = new Set();
  let missing = null;
  for (const pick of picks) {
    const chosen = new Set(pick);
    const pool = singles.filter(o => !repeated.some(list => list.includes(o)) || chosen.has(o));
    const r = expandMultiattack(flag, pool);
    missing ??= r.missing;
    for (const v of r.variants) {
      const sig = v.map(c => `${c.option.key}x${c.count}`).join('+');
      if (seen.has(sig) || variants.length >= MAX_VARIANTS) continue;
      seen.add(sig); variants.push(v);
    }
  }
  return {variants, missing: missing ?? []};
}

/**
 * The creature data of ag-combat-data/1 beyond attacks, read as plain properties (never getFlag): the Actor's targeting, the Spellcasting
 * feat's spellPrefs and, per Item, useHint. Valid data is returned; invalid data is ignored and listed in `problems` as {name, problem}
 * (the sim shows "Ignored: ..." and never repairs it).
 */
export function readCreatureData(actor) {
  const items = asArray(actor?.items), problems = [];
  const spellNames = items.filter(i => i.type === 'spell').map(i => i.name);
  const targeting = targetingFor(actor);
  for (const p of targetingProblems(actor)) problems.push({name: actor?.name ?? 'Creature', problem: p});
  let spellPrefs = null;
  for (const item of items) {
    for (const p of [...useHintProblems(item), ...spellPrefsProblems(item, {spellNames})]) problems.push({name: item.name, problem: p});
    if (!spellPrefs && isSpellcastingFeat(item)) spellPrefs = spellPrefsFor(item, {spellNames});
  }
  const hints = new Map(items.map(i => [i, useHintFor(i)]).filter(([, h]) => h));
  const classes = items.filter(i => i.type === 'class').map(i => String(i.system?.identifier ?? '').toLowerCase()).filter(Boolean);
  return {targeting, spellPrefs, hints, classes, problems};
}

/** Options and skipped notes for an actor's items. */
export function readActions(actor) {
  const options = [], skipped = [], multi = [];
  const feat = readFeatures(asArray(actor.items));
  const data = readCreatureData(actor);
  for (const p of data.problems) skipped.push({name: p.name, reason: `Ignored: ${p.problem}. Fix the flag on the creature (format in the module README).`, kind: 'needs-data'});
  const handled = new Set([...feat.reactions.map(r => r.item), feat.survive?.item, feat.sneak?.item, feat.surge?.item, feat.bonusMove?.item].filter(Boolean));
  for (const p of feat.problems) skipped.push({name: p.feature, reason: `Ignored: ${p.problem}. Fix the flag on the item (format in the module README).`, kind: 'needs-data'});
  if (feat.surge) {
    const act = asArray(feat.surge.item.system?.activities).find(x => (x._id ?? x.id) === feat.surge.activityId) ?? asArray(feat.surge.item.system?.activities)[0];
    if (act) options.push({key: `${feat.surge.item.id}.surge`, itemId: feat.surge.item.id, activityId: act.id, name: feat.surge.item.name, kind: 'surge', slot: 'surge', melee: false, range: 0, leveled: false, avg: 0, affordable: affordable(actor, feat.surge.item, act)});
  }
  for (const item of asArray(actor.items)) {
    if (handled.has(item)) continue;
    if (!['weapon', 'spell', 'feat'].includes(item.type)) continue;
    if (item.type === 'weapon' && item.system?.equipped === false) continue;
    if (item.type === 'spell' && item.system?.method === 'spell' && (item.system.level ?? 0) > 0 && item.system.prepared === 0) continue;
    if (isMultiItem(item)) { multi.push(item); continue; }
    const acts = asArray(item.system?.activities);
    for (const activity of acts) {
      // Riders belong to another activity of the same item: a save with effects, or a check with a numeric DC (the escape), and no activation.
      if (!activity.activation?.type && ((activity.type === 'save' && effectLinks(activity).length) || (activity.type === 'check' && escapeInfo(item)))) continue;
      const built = buildOption(actor, item, activity);
      if (built.skip) { if (item.type !== 'feat' || acts.length) skipped.push({name: item.name, reason: built.skip, kind: built.kind ?? 'unsupported'}); continue; }
      built.option.affordable = affordable(actor, item, activity);
      if (data.hints.has(item)) built.option.hint = data.hints.get(item);
      if (item.type === 'spell' && item.system?.properties?.has?.('concentration')) built.option.concentration = true;
      if (item.type === 'spell') {
        // spellPrefs.opener: the category of this spell option from dnd5e's activity type (shared rule), judged on the option the sim built.
        const o = built.option;
        const opener = spellOpenerCategory({type: activity.type, appliesCondition: (o.applies ?? []).some(a => a.statuses.length), hasDamage: activity.type !== 'heal' && (o.avg ?? 0) > 0, affects: activity.target?.affects?.type ?? ''});
        if (opener) o.opener = opener;
      }
      options.push(built.option);
    }
  }
  const singles = options.filter(o => (o.kind === 'attack' || o.kind === 'save' || o.kind === 'damage') && o.slot === 'action' && !o.area);
  for (const item of multi) {
    const flag = flagOf(item);
    const problem = multiattackProblems(actor).find(p => p.feature === item.name);
    if (problem && !(flag && validMultiattack(flag) && /does not have/.test(problem.problem))) { skipped.push({name: item.name, reason: `Needs Multiattack data: ${problem.problem}. ${HINT}`, kind: 'needs-data'}); continue; }
    const {variants, missing} = expandWithModes(flag, singles);
    if (!variants.length) { skipped.push({name: item.name, reason: `Needs Multiattack data: the data names attacks this creature cannot use: ${missing.join(', ') || 'none'}. ${HINT}`, kind: 'needs-data'}); continue; }
    if (missing.length) skipped.push({name: item.name, reason: `Needs Multiattack data: part of it was dropped, ${missing.join(', ')} is not a usable attack on this creature. ${HINT}`, kind: 'needs-data'});
    const usable = variants.filter(v => v.every(c => c.option.affordable !== false));
    options.push({key: `multi.${item.id}`, itemId: item.id, name: 'Multiattack', kind: 'multi', slot: 'action', variants: usable.length ? usable : variants, melee: variants.flat().every(c => c.option.melee), leveled: false, affordable: usable.length > 0});
  }
  return {options, skipped};
}

/**
 * Legendary Resistance left on an actor, from dnd5e's own NPC field (system.resources.legres) or, failing that, a
 * "Legendary Resistance" feature with limited uses. Returns {left, spend()} or null.
 */
export function legendaryResistance(actor) {
  const legres = actor?.system?.resources?.legres;
  if (legres?.max > 0) return {left: legres.value ?? Math.max(0, legres.max - (legres.spent ?? 0)), spend: () => actor.update({'system.resources.legres.spent': (legres.spent ?? 0) + 1})};
  const item = asArray(actor?.items).find(i => /^legendary resistance/i.test(i.name) && i.system?.uses?.max);
  if (item) return {left: item.system.uses.value ?? 0, spend: () => item.update({'system.uses.spent': (item.system.uses.spent ?? 0) + 1})};
  return null;
}

/**
 * The rolls as dnd5e's DamageDescription list. Values stay positive for damage AND healing: dnd5e's own calculateDamage
 * turns a "healing" type into a heal (it negates it itself), and a "temphp" type becomes temporary hit points. Negating a
 * healing roll here as well made dnd5e negate it twice, so a heal was applied as damage (Battle Sim 0.6.0 bug).
 */
const damageList = (rolls, E = globalThis) => {
  const agg = E.dnd5e?.dice?.aggregateDamageRolls;
  const list = agg ? agg(rolls, {respectProperties: true}) : rolls;
  return list.map(r => ({value: Math.max(0, r.total), type: r.options?.type, properties: new Set(r.options?.properties ?? [])}));
};
const hpOf = actor => { const hp = actor.system.attributes.hp; return (hp.value ?? 0) + (hp.temp ?? 0); };

/**
 * Builds the world the engine drives. `tokens` are TokenDocuments of the participants (id -> {side, params}).
 */
export function createFoundryWorld({scene, parts, rules, speed = () => '1x', chatGuard = fn => fn(), mark = () => {}, problem = () => {}, markerIds = [], env = globalThis}) {
  const tokens = new Map(parts.map(p => [p.tokenId, scene.tokens.get(p.tokenId)]));
  const meta = new Map(parts.map(p => [p.tokenId, p]));
  const grid = scene.grid;
  const cellFt = Number(grid.distance) || 5;
  const rect = scene.dimensions?.sceneRect;
  const out = new Map();
  let combat = null;
  const sneakUsed = new Set(), survivedOnce = new Set(), reactLog = [], surviveLog = [];
  const featsOf = actor => readFeatures(asArray(actor.items));
  const cellOf = td => grid.getOffset({x: td.x + 1, y: td.y + 1});
  const topLeft = cell => grid.getTopLeftPoint(cell);
  const center = cell => grid.getCenterPoint(cell);
  const unitW = td => Math.max(1, Math.round(td.width)), unitH = td => Math.max(1, Math.round(td.height));
  const backend = name => env.CONFIG?.Canvas?.polygonBackends?.[name];
  const collides = (kind, a, b) => { try { return Boolean(backend(kind)?.testCollision(center(a), center(b), {type: kind, mode: 'any'})); } catch { return false; } };

  /**
   * Does this creature make death saving throws at 0 HP? Per side: Always, Never, or Automatic, which follows dnd5e: player
   * characters and NPCs marked important (system.traits.important) do, other NPCs die at 0 HP.
   */
  function makesDeathSaves(td) {
    const mode = meta.get(td.id)?.deathSaves ?? 'auto';
    if (mode === 'always') return true;
    if (mode === 'never') return false;
    return td.actor.type === 'character' || Boolean(td.actor.system?.traits?.important);
  }
  /** up, down (dying), stable (0 HP, three successes), dead, or fled. */
  function stateOf(td) {
    if (out.has(td.id)) return out.get(td.id);
    const a = td.actor, hp = a.system.attributes.hp.value, death = a.system.attributes.death ?? {};
    if (hp > 0) return 'up';
    if (!makesDeathSaves(td)) return 'dead';
    if ((death.failure ?? 0) >= 3) return 'dead';
    return (death.success ?? 0) >= 3 ? 'stable' : 'down';
  }
  /** The sim's own effects on an actor: [{status, sourceId}] per status, with the token that applied it. */
  const fxOf = e => e?.flags?.[MODULE_ID]?.fx ?? e?.getFlag?.(MODULE_ID, 'fx') ?? null;
  const condsOf = actor => asArray(actor.effects).flatMap(e => { const fx = fxOf(e); return fx && !e.disabled ? (fx.statuses ?? []).map(status => ({status, sourceId: fx.sourceId})) : []; });
  /** The escape check of a grapple or restraint on this actor, from the effect's own data: {dc, ability, skills, names} or null. */
  const escapeOf = actor => {
    const held = asArray(actor.effects).filter(e => { const fx = fxOf(e); return fx?.escape && (fx.statuses ?? []).some(s => ESCAPABLE.includes(s)); });
    if (!held.length) return null;
    const best = held.map(e => fxOf(e).escape).sort((a, b) => b.dc - a.dc)[0];
    return {...best, names: held.map(e => e.name)};
  };
  const actingId = () => combat?.combatant?.tokenId ?? null;

  const errText = err => String(err?.message ?? err ?? 'unknown error');
  /** The fixed _id dnd5e and Foundry give a status effect (dnd5edead0000000 for Dead), or null. */
  const fixedIdOf = status => { try { return env.CONFIG?.statusEffects?.find?.(e => e.id === status)?._id ?? null; } catch { return null; } };
  const hasStatus = (actor, status) => {
    if (actor.statuses?.has?.(status)) return true;
    const fixed = fixedIdOf(status);
    return Boolean(fixed && actor.effects?.get?.(fixed));
  };
  /** Deletes one effect of a sim copy; one that is already gone, or a failed write, is a problem line and never stops the run. */
  async function dropEffect(e) {
    try { await e.delete(); } catch (err) {
      if (/does not exist|not found/i.test(errText(err))) return;
      problem(`Could not remove ${e?.name ?? 'an effect'}: ${errText(err)}. The run goes on.`);
    }
  }
  const pause = ms => new Promise(r => setTimeout(r, ms));
  /**
   * Makes a status (dead, unconscious, prone...) present or absent on a sim copy, safely to repeat. Three writers can add the
   * same status effect with the same fixed _id at once: dnd5e (at 0 HP in combat), Foundry (when the combatant is marked
   * defeated) and the sim. So: look first, give a write already in flight a moment to land, and treat "already exists" as
   * done. Any other failure is a problem line in the log; it never stops the run. Returns true when the status is as asked.
   */
  async function setStatus(actor, status, active, opts = {}) {
    if (!actor) return false;
    try {
      if (active && hasStatus(actor, status)) return true;
      if (active) { for (let i = 0; i < 6 && !hasStatus(actor, status); i++) await pause(25); if (hasStatus(actor, status)) return true; }
      await actor.toggleStatusEffect(status, {active, ...opts});
      return true;
    } catch (err) {
      if (active && (/already exists/i.test(errText(err)) || hasStatus(actor, status))) return true;
      console.warn(`${MODULE_ID} | could not ${active ? 'set' : 'clear'} ${status} on ${actor.name}`, err);
      problem(`Could not ${active ? 'set' : 'clear'} the ${status} status on ${actor.name}: ${errText(err)}. The run goes on.`);
      return false;
    }
  }

  /**
   * Creates the activity's linked effects on the target's sim copy. dnd5e does not apply effects when an activity is used (the
   * chat card's Apply button does), so the sim does it: the Item's effect is copied, the target's condition immunities are
   * honoured (dnd5e does not check them for activity effects), there is one stack per source and status set, and the end of
   * the effect is kept in a flag the sim itself ends on the right turn edge (see expire). `failed` is true or false for a
   * saving throw, null for an attack: a link with onSave false applies only when failed is not false.
   */
  const snap1 = x => ({id: x.id, statuses: [...(x.actor.statuses ?? [])], conds: condsOf(x.actor)});
  /** Advantage, Disadvantage and automatic critical hits for an attack from one token on another (2024 condition rules). */
  function modsFor(td, tt, ranged) {
    const box = x => ({cell: cellOf(x), w: unitW(x), h: unitH(x)});
    const distFt = gapFt(box(td), box(tt), cellFt);
    return attackMods({attacker: snap1(td), target: snap1(tt), distFt, ranged, sees: id => { const s = tokens.get(id); return s ? !collides('sight', cellOf(td), cellOf(s)) : false; }});
  }

  async function applyEffects(td, tt, item, activity, failed) {
    const results = [];
    const bases = new Map(), links = [];
    for (const l of effectLinks(activity)) {
      let base = null;
      try { base = (await l.link?.getEffect?.()) ?? item.effects?.get?.(l.id) ?? null; } catch { base = null; }
      const data = base ? base.toObject() : null;
      if (data) bases.set(l.id, {base, data});
      links.push({id: l.id, onSave: l.onSave, found: Boolean(base), name: data ? data.name ?? base.name ?? 'Effect' : null, statuses: data ? [...(data.statuses ?? [])] : []});
    }
    for (const p of planEffectApplication({links, failed, immune: conditionImmunities(tt.actor), sourceId: td.id, targetName: tt.name, item})) {
      if (!p.apply) { results.push({targetId: tt.id, name: p.name, ...(p.statuses ? {statuses: p.statuses} : {}), applied: false, reason: p.reason}); continue; }
      const {base, data} = bases.get(p.effectId);
      const {name, applies, blocked, key, escape, saveEnds, saveEndsProblem} = p;
      delete data._id;
      data.statuses = applies; data.transfer = false; data.disabled = false; data.origin = activity.uuid ?? item.uuid ?? data.origin;
      let extra = {};
      try { extra = activity.getAppliedEffectChanges?.(base, {target: tt.actor}) ?? {}; } catch { extra = {}; }
      data.duration = {...(data.duration ?? {}), ...(extra.duration ?? {})};
      try { if (data.system?.changes?.length) data.system.changes = await env.CONFIG?.ActiveEffect?.documentClass?.forApplication?.(data.system.changes, activity, tt.actor) ?? data.system.changes; } catch { /* the changes stay as written */ }
      const end = expiryOf(data.duration);
      data.duration = {value: null, units: 'seconds', expiry: null};
      const old = asArray(tt.actor.effects).find(e => fxOf(e)?.key === key);
      data.flags = {...(data.flags ?? {}), [MODULE_ID]: {...(data.flags?.[MODULE_ID] ?? {}), fx: {key, sourceId: td.id, sourceName: td.name, statuses: applies, edge: end?.edge ?? null, rounds: end?.rounds ?? null, round: combat?.round ?? 0, actingId: actingId(), escape, saveEnds: saveEnds ? {ability: saveEnds.ability, dc: saveEnds.dc} : null, concentration: Boolean(activity.duration?.concentration)}}};
      try {
        if (old) await old.delete();
        await tt.actor.createEmbeddedDocuments('ActiveEffect', [data]);
      } catch (err) {
        console.warn(`${MODULE_ID} | could not apply ${name} to ${tt.name}`, err);
        problem(`Could not apply ${name} to ${tt.name}: ${errText(err)}. The run goes on without it.`);
        results.push({targetId: tt.id, name, statuses: applies, applied: false, reason: `the effect could not be written (${errText(err)})`});
        continue;
      }
      results.push({targetId: tt.id, name, statuses: applies, applied: true, refreshed: Boolean(old), blocked, edge: end?.edge ?? null, rounds: end?.rounds ?? null,
        escapeMissing: p.escapeMissing, saveEnds: saveEnds ? {ability: saveEnds.ability, dc: saveEnds.dc} : null, saveEndsProblem, concentration: Boolean(activity.duration?.concentration)});
    }
    return results;
  }

  /** An ally of td (same side, standing, not incapacitated) within 5 ft of tt. */
  function allyNear(td, tt) {
    const box = x => ({cell: cellOf(x), w: unitW(x), h: unitH(x)});
    for (const o of tokens.values()) {
      if (o.id === td.id || o.id === tt.id || meta.get(o.id)?.side !== meta.get(td.id)?.side || stateOf(o) !== 'up') continue;
      if (INCAPACITATING.some(st => o.actor.statuses?.has?.(st))) continue;
      if (gapFt(box(o), box(tt), cellFt) <= 5) return true;
    }
    return false;
  }
  /**
   * The target's reaction against an attack that hit (Shield, Absorb Elements, Parry style), once a round (the engine's reaction pool).
   * `kind` 'acBonus' is judged on the attack roll; 'damage' on the damage about to be applied (halveDamage, reduceDamage).
   * Returns {name, why, missed?, multiplier?, effects} or null. Uses and spell slots are spent through dnd5e's own activity use.
   */
  async function reactionAgainst(td, tt, c) {
    if (!c.spent || c.spent.has(tt.id) || stateOf(tt) !== 'up' || INCAPACITATING.some(st => tt.actor.statuses?.has?.(st))) return null;
    for (const rx of featsOf(tt.actor).reactions) {
      const kind = rx.effect.kind;
      if ((c.kind === 'acBonus') !== (kind === 'acBonus')) continue;
      if (rx.attackKind === 'melee' && !c.melee || rx.attackKind === 'ranged' && c.melee) continue;
      const ritem = tt.actor.items.get(rx.item.id);
      const ract = ritem?.system?.activities?.get?.(rx.activityId) ?? asArray(ritem?.system?.activities).find(x => (x._id ?? x.id) === rx.activityId);
      if (!ritem || !affordable(tt.actor, ritem, ract ?? {})) continue;
      const hp = hpOf(tt.actor);
      let reduction = 0;
      if (kind === 'reduceDamage') { try { reduction = (await new env.Roll(rx.effect.formula, tt.actor.getRollData?.() ?? {}).evaluate()).total; } catch { reduction = 0; } }
      const covered = kind !== 'halveDamage' || !rx.effect.types?.length || (c.dmgTypes ?? []).some(t => rx.effect.types.includes(t));
      const d = decideReaction({effect: rx.effect, total: c.total, ac: c.ac, nat20: c.nat20, damage: c.amount, hp, reduction, typeCovered: covered});
      if (!d.use) continue;
      if (ract) { const used = await ract.use({subsequentActions: false, create: {measuredTemplate: false}, ...c.roll}, {configure: false}, {create: false}); if (!used) continue; }
      c.spent.add(tt.id);
      const effects = ract && effectLinks(ract).length ? await applyEffects(tt, tt, ritem, ract, null) : [];
      const out = {actorId: tt.id, name: ritem.name, kind, why: d.why, effects};
      if (kind === 'acBonus') out.missed = true;
      else out.multiplier = kind === 'halveDamage' ? 0.5 : Math.max(0, (c.amount - Math.min(c.amount, reduction)) / c.amount);
      return out;
    }
    return null;
  }

  /**
   * Which creatures mark this one: it carries an ActiveEffect whose origin is an Item of that creature and which is linked to that creature's concentration
   * (dnd5e's own links, read by the shared markedBy), or an effect this sim applied from that creature's concentration spell while it still concentrates.
   */
  function markersOf(td) {
    const out = [];
    for (const o of tokens.values()) {
      if (o.id === td.id) continue;
      try {
        const own = asArray(td.actor.effects).some(e => { const fx = e?.flags?.[MODULE_ID]?.fx; return fx?.concentration === true && fx.sourceId === o.id && !e.disabled && o.actor.statuses?.has?.('concentrating') === true; });
        if (own || markedBy(o.actor, td.actor)) out.push(o.id);
      } catch { /* odd data marks nothing */ }
    }
    return out;
  }

  function snapshot(td) {
    const a = td.actor, sys = a.system, m = meta.get(td.id);
    const acts = readActions(a);
    const feat = readFeatures(asArray(a.items));
    const creature = readCreatureData(a);
    const saves = Object.fromEntries(Object.entries(sys.abilities ?? {}).map(([k, v]) => [k, Number(v?.save?.value ?? v?.mod ?? 0)]));
    return {
      id: td.id, name: td.name, img: td.texture?.src ?? '', initiative: combat?.combatants?.find?.(c => c.tokenId === td.id)?.initiative ?? null, side: m.side, params: m.params, cell: cellOf(td), w: unitW(td), h: unitH(td),
      hp: sys.attributes.hp.value, maxHp: sys.attributes.hp.max, tempHp: sys.attributes.hp.temp ?? 0, ac: sys.attributes.ac?.value ?? 10,
      speedFt: speedOf(sys.attributes.movement).ft, speedAssumed: speedOf(sys.attributes.movement).assumed, state: stateOf(td), statuses: [...(a.statuses ?? [])], concentrating: Boolean(a.statuses?.has?.('concentrating')), conds: condsOf(a), fx: asArray(a.effects).map(e => ({fx: fxOf(e), e})).filter(x => x.fx).map(x => ({name: x.e.name, sourceId: x.fx.sourceId})), escape: escapeOf(a), immune: conditionImmunities(a), saves,
      options: acts.options, skipped: acts.skipped, targeting: creature.targeting, spellPrefs: creature.spellPrefs, classes: creature.classes, sneak: sneakInfo(a, feat), bonusMove: feat.bonusMove ? {dash: feat.bonusMove.dash, disengage: feat.bonusMove.disengage} : null, multi: multiattackProblems(a), legendary: sys.resources?.legact?.max > 0 ? {max: sys.resources.legact.max, value: sys.resources.legact.value ?? Math.max(0, sys.resources.legact.max - (sys.resources.legact.spent ?? 0))} : null, deathSaves: makesDeathSaves(td), death: {success: sys.attributes.death?.success ?? 0, failure: sys.attributes.death?.failure ?? 0}
    };
  }

  const api = {
    grid: {
      cellFt, inBounds: c => { const p = topLeft(c); return !rect || (p.x >= rect.x && p.y >= rect.y && p.x < rect.x + rect.width && p.y < rect.y + rect.height); },
      blocked: (a, b) => collides('move', a, b), sees: (a, b) => !collides('sight', a, b)
    },
    async creatures() {
      const list = [...tokens.values()].map(snapshot);
      // markedBy: the ids of the creatures whose concentration this creature carries an effect of (Hex, Hunter's Mark, Faerie Fire), for the targeting selector "marked".
      for (const c of list) c.markedBy = markersOf(tokens.get(c.id));
      return list;
    },
    async obstacles() {
      const cells = [];
      // Marker tokens (an objective's exit or point) are places, not obstacles: creatures may stand on them.
      for (const td of asArray(scene.tokens)) if (!tokens.has(td.id) && !markerIds.includes(td.id)) cells.push(...footprint(cellOf(td), unitW(td), unitH(td)));
      return cells;
    },
    /** The exit and point tokens of the objectives: [{id, name, cell, w, h}]. */
    async markers() {
      return markerIds.map(id => scene.tokens.get(id)).filter(Boolean).map(td => ({id: td.id, name: td.name, cell: cellOf(td), w: unitW(td), h: unitH(td)}));
    },
    async start({surprisedIds = [], restrainedIds = [], fullStart = true}) {
      const notes = [];
      await chatGuard(async () => {
        try {
          const hasRecharge = a => asArray(a.items).some(i => asArray(i.system?.uses?.recovery).some(r => r.period === 'recharge'));
          if (env.game?.settings?.get?.('dnd5e', 'autoRecharge') === 'no' && [...tokens.values()].some(td => hasRecharge(td.actor))) notes.push("dnd5e's Auto recharge setting is off, so recharge abilities (breath weapons and similar) will not come back during this fight.");
        } catch { /* the setting is optional */ }
        mark('preparing the copies');
        for (const td of tokens.values()) notes.push(...await isolateActor(td.actor, td.name));
        if (fullStart) {
          for (const td of tokens.values()) {
            try { await td.actor.longRest({dialog: false, chat: false, newDay: true, advanceTime: false, advanceBastionTurn: false}); }
            catch (err) { const hp = td.actor.system.attributes.hp; await td.actor.update({'system.attributes.hp.value': hp.max, 'system.attributes.hp.temp': 0}); console.warn(`${MODULE_ID} | long rest failed for ${td.name}; restored HP only`, err); }
          }
        }
        for (const td of tokens.values()) notes.push(...await clearLeftovers(td.actor, td.name));
        mark('creating the combat');
        combat = await env.Combat.create({scene: scene.id, active: true, flags: {[MODULE_ID]: {[FLAG_RUN]: scene.id}}});
        await combat.createEmbeddedDocuments('Combatant', [...tokens.values()].map(td => ({tokenId: td.id, sceneId: scene.id, actorId: td.actorId})));
        for (const id of surprisedIds) await setStatus(tokens.get(id)?.actor, 'surprised', true);
        mark('rolling initiative');
        await combat.rollInitiative(combat.combatants.map(c => c.id));
        for (const id of surprisedIds) await setStatus(tokens.get(id)?.actor, 'surprised', false);
        // A rescue captive starts restrained (the condition is removed only when a rescuer frees it).
        for (const id of restrainedIds) await setStatus(tokens.get(id)?.actor, 'restrained', true);
        mark('starting the combat');
        await combat.startCombat();
      });
      return {round: combat.round, id: combat.combatant?.tokenId, notes};
    },
    async nextTurn() { mark('the next turn'); await chatGuard(() => combat.nextTurn()); return {round: combat.round, id: combat.combatant?.tokenId}; },
    /** Deletes the sim's combat. Never Combat#endCombat: in V14 that opens an "End Combat?" dialog and waits for an answer. */
    async end() { mark('ending the combat'); if (combat) { const c = combat; combat = null; try { await chatGuard(() => c.delete()); } catch (err) { console.warn(`${MODULE_ID} | could not delete the sim combat (Reset scene… removes it)`, err); } } },
    /** A new turn for a creature: its once-a-turn riders (Sneak Attack) are available again. */
    beginTurn(id) { sneakUsed.delete(id); },
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    async focus(id) {
      const td = tokens.get(id);
      try { const c = center(cellOf(td)); await env.canvas?.animatePan?.({x: c.x, y: c.y, duration: 250}); } catch { /* panning is cosmetic */ }
    },
    /** The turn that just ended was the last one of the round. */
    isLastTurn() { return Boolean(combat) && combat.turn === (combat.turns?.length ?? 0) - 1; },
    /** A legendary creature regains all its legendary action points at the start of its own turn. */
    async refillLegendary(id) {
      const a = tokens.get(id)?.actor, la = a?.system?.resources?.legact;
      if (la?.max > 0 && (la.spent ?? 0) > 0) await chatGuard(() => a.update({'system.resources.legact.spent': 0}), 'regaining legendary actions');
    },
    async markOut(id, why) {
      out.set(id, why);
      const td = tokens.get(id), c = combat?.combatants.find(x => x.tokenId === id);
      await chatGuard(async () => {
        try { if (c && !c.defeated) await c.update({defeated: true}); } catch (err) { problem(`Could not mark ${td.name} defeated in the combat: ${errText(err)}. The run goes on.`); }
        if (why === 'dead') await setStatus(td.actor, 'dead', true, {overlay: true});
      });
    },
    /**
     * Moves a token along cells. Returns {completed, reached, reason?}: `reached` is how many of the cells it really got through
     * (read from where the token ended up), so a movement Foundry stopped part-way is reported truthfully. Foundry's
     * TokenDocument#move resolves false when the movement was stopped (a wall, door, region or another movement still running);
     * a stopped movement is tried once more after the token's animation has finished, then reported with that reason.
     */
    async move(id, cells) {
      const td = tokens.get(id);
      const animate = normalizeSpeed(speed()) === '1x' && env.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches !== true;
      const reachedOf = list => { const at = cellOf(td); const k = list.findIndex(c => c.i === at.i && c.j === at.j); return k + 1; };
      let reached = 0, reason = '';
      for (let attempt = 0; attempt < 2; attempt++) {
        const left = cells.slice(reached);
        if (!left.length) return {completed: true, reached: cells.length};
        const waypoints = left.map(c => { const p = topLeft(c); return {x: p.x, y: p.y}; });
        try {
          if (attempt > 0) { try { await td.object?.movementAnimationPromise; } catch { /* nothing was animating */ } }
          mark('moving');
          const done = await chatGuard(() => td.move(waypoints, {method: 'api', animate, showRuler: false, pan: false}));
          if (done !== false) return {completed: true, reached: cells.length};
          reason = 'Foundry stopped the movement (a wall, door, region or another token in the way, or an earlier movement still running)';
        } catch (err) { console.warn(`${MODULE_ID} | move failed`, err); reason = `the movement failed: ${errText(err)}`; }
        reached += Math.max(0, reachedOf(left));
      }
      return {completed: false, reached, reason};
    },
    async deathSave(id) {
      const td = tokens.get(id), a = td.actor;
      mark('a death save');
      const rolls = await chatGuard(() => a.rollDeathSave({agPanel: AG_PANEL}, {configure: false}, {create: false}));
      const death = a.system.attributes.death ?? {};
      const r = rolls?.[0];
      const revived = a.system.attributes.hp.value > 0;
      const outcome = revived ? 'revived' : death.failure >= 3 ? 'dead' : death.success >= 3 ? 'stable' : r?.total >= 10 ? 'success' : 'failure';
      await chatGuard(async () => {
        if (revived) await setStatus(a, 'unconscious', false);
        if (outcome === 'dead') await markDead(td);
      });
      return {total: r?.total ?? 0, outcome, successes: death.success ?? 0, failures: death.failure ?? 0};
    },
    /**
     * Ends the sim's effects whose time has come. dnd5e's own expiry depends on the combat an effect was created in and on
     * game.combat, so the sim keeps each effect's end in a flag and ends it here: event 'turnStart' or 'turnEnd' for the
     * creature `id` (rounds is the current round), or 'roundStart' for effects counted in rounds. An effect never ends on
     * the turn edge it was applied on. A grapple also ends when its grappler is down, dead or incapacitated. Returns what ended.
     */
    async expire(event, id, round) {
      const ended = [];
      for (const td of tokens.values()) {
        for (const e of asArray(td.actor.effects)) {
          const fx = fxOf(e);
          if (!fx) continue;
          const src = tokens.get(fx.sourceId);
          const due = effectDue({fx, event, actorId: id, bearerId: td.id, round, bearerState: stateOf(td), sourceState: src ? {state: stateOf(src), incapacitated: INCAPACITATING.some(s => src.actor.statuses?.has?.(s))} : null});
          if (due?.save) {
            const sv = await saveRoll(td, td, due.save.ability, due.save.dc, {agPanel: AG_PANEL});
            if (sv) {
              const saveEnd = {ability: fx.saveEnds.ability, dc: fx.saveEnds.dc, total: sv.total, success: sv.success, auto: sv.auto ?? null, legendary: sv.legendary ?? null};
              if (!sv.success) { ended.push({targetId: td.id, targetName: td.name, name: e.name, statuses: fx.statuses ?? [], ended: false, saveEnd}); continue; }
              await chatGuard(() => dropEffect(e), 'ending an effect');
              ended.push({targetId: td.id, targetName: td.name, name: e.name, statuses: fx.statuses ?? [], why: 'it passed its saving throw', saveEnd});
            }
            continue;
          }
          const why = due?.why ?? null;
          if (!why) continue;
          await chatGuard(() => dropEffect(e), 'ending an effect');
          ended.push({targetId: td.id, targetName: td.name, name: e.name, statuses: fx.statuses ?? [], why});
        }
      }
      return ended;
    },
    /** Stands a prone creature up (the sim copy's Prone condition is removed). */
    async standUp(id) { const td = tokens.get(id); await chatGuard(() => setStatus(td.actor, 'prone', false), 'standing up'); },
    async perform(id, option, targetId, extra = {}) {
      const td = tokens.get(id), tt = tokens.get(targetId);
      if (option.kind === 'stabilize') {
        if (!tt) return {ok: false, reason: 'The creature to stabilize is no longer there.'};
        mark('stabilizing');
        return chatGuard(async () => {
          const rolls = await td.actor.rollSkill({skill: 'med', agPanel: AG_PANEL}, {configure: false}, {create: false});
          const total = rolls?.[0]?.total;
          if (total === undefined) return {ok: false, reason: 'The Medicine check returned nothing.'};
          const success = total >= 10;
          if (success) await tt.actor.update({'system.attributes.death.success': 3});
          const hp = tt.actor.system.attributes.hp.value;
          return {ok: true, type: 'stabilize', details: {total, dc: 10, success}, targetHp: {before: hp, after: hp}};
        }, 'stabilizing');
      }
      if (option.kind === 'free') {
        if (!tt) return {ok: false, reason: 'The captive is no longer there.'};
        mark('freeing the captive');
        return chatGuard(async () => {
          await setStatus(tt.actor, 'restrained', false);
          const hp = tt.actor.system.attributes.hp.value;
          return {ok: true, type: 'free', details: {}, targetHp: {before: hp, after: hp}};
        }, 'freeing the captive');
      }
      if (option.kind === 'escape') {
        const info = escapeOf(td.actor);
        if (!info) return {ok: false, reason: 'It has nothing to escape from, or the escape DC is not in the data.'};
        mark('escaping');
        return chatGuard(async () => {
          const skills = td.actor.system.skills ?? {};
          const skill = [...info.skills].sort((a, b) => (skills[b]?.total ?? -9) - (skills[a]?.total ?? -9))[0];
          const rolls = await td.actor.rollSkill({skill, agPanel: AG_PANEL}, {configure: false}, {create: false});
          const total = rolls?.[0]?.total;
          if (total === undefined) return {ok: false, reason: 'The escape check returned nothing.'};
          const success = total >= info.dc;
          const freed = [];
          if (success) for (const e of asArray(td.actor.effects)) { const fx = fxOf(e); if (fx?.escape && (fx.statuses ?? []).some(s => ESCAPABLE.includes(s))) { freed.push(e.name); await dropEffect(e); } }
          const hp = td.actor.system.attributes.hp.value;
          return {ok: true, type: 'escape', details: {skill, total, dc: info.dc, success, freed}, targetHp: {before: hp, after: hp}};
        }, 'escaping');
      }
      const item = td.actor.items.get(option.itemId);
      const activity = item?.system?.activities?.get(option.activityId);
      if (!activity || !tt) return {ok: false, reason: 'The feature or its target is no longer there.'};
      const create = rules.chatCards === true;
      const msg = {create};
      const roll = {agPanel: AG_PANEL};
      const noDialog = {configure: false};
      return chatGuard(async () => {
        // dnd5e takes the target AC from the roll config below, so targeting is only needed for the chat card. Skipping it
        // leaves the GM's own targets alone and keeps targeting helpers from other modules out of the run.
        if (rules.chatCards === true) { mark('targeting'); tt.object?.setTarget?.(true, {releaseOthers: true}); }
        mark(`using ${option.name}`);
        const used = await activity.use({subsequentActions: false, create: {measuredTemplate: false}, ...roll}, noDialog, msg);
        if (!used) return {ok: false, reason: 'It could not be used (out of uses, slots or ammunition?).'};
        const before = hpOf(tt.actor), hpBefore = tt.actor.system.attributes.hp.value;
        const types = rolls => [...new Set(rolls.map(r => r.options?.type).filter(Boolean))];
        const apply = (rolls, multiplier, crit = false, opts = {}) => deal(tt, rolls, multiplier, crit, opts);
        const finish = async (type, details) => {
          await afterDamage(tt);
          const after = tt.actor.system.attributes.hp.value;
          return {ok: true, type, details, targetHp: {before: hpBefore, after}, hpTotalBefore: before};
        };
        if (option.kind === 'surge') { const hp = tt.actor.system.attributes.hp.value; return {ok: true, type: 'surge', details: {}, targetHp: {before: hp, after: hp}}; }
        if (option.kind === 'buff') {
          const hp = tt.actor.system.attributes.hp.value;
          if (option.buff?.mode === 'enchant') {
            const weapon = tt.actor.items.get(extra.enchantItemId);
            if (!weapon) return {ok: false, reason: 'The weapon to enchant is no longer there.'};
            const ok = activity.canEnchant?.(weapon);
            if (ok !== undefined && ok !== true && !(Array.isArray(ok) && !ok.length)) return {ok: false, reason: 'The weapon cannot take this enchantment.'};
            const conc = asArray(td.actor.effects).find(e => e.statuses?.has?.('concentrating'));
            const made = await activity.applyEnchantment?.(option.buff.profileId, weapon, {concentration: conc, strict: false});
            return {ok: true, type: 'buff', details: {enchanted: weapon.name}, targetHp: {before: hp, after: hp}, effects: [{targetId: tt.id, name: made?.name ?? option.buff.effectNames?.[0] ?? option.name, statuses: [], applied: Boolean(made), ...(made ? {} : {reason: 'the enchantment could not be applied'}), rounds: null}]};
          }
          const effects = await applyEffects(td, tt, item, activity, null);
          return {ok: true, type: 'buff', details: {}, targetHp: {before: hp, after: hp}, effects};
        }
        if (option.kind === 'heal') {
          const rolls = await activity.rollDamage({...roll}, noDialog, msg);
          if (!rolls?.length) return {ok: false, reason: 'The healing roll returned nothing.'};
          const temp0 = tt.actor.system.attributes.hp.temp ?? 0;
          // `only: 'healing'` is dnd5e's own switch for treating the rolls as healing (it also lets a "maximum" part raise max HP).
          await apply(rolls, 1, false, {only: 'healing'});
          const r = await finish('heal', {});
          r.details.amount = Math.max(0, r.targetHp.after - r.targetHp.before);
          r.details.temp = Math.max(0, (tt.actor.system.attributes.hp.temp ?? 0) - temp0);
          return r;
        }
        if (option.kind === 'attack') {
          const mods = modsFor(td, tt, !option.melee);
          const rolls = mods.adv ? [{options: {advantage: true}}] : mods.dis ? [{options: {disadvantage: true}}] : undefined;
          const attack = await activity.rollAttack({target: tt.actor.system.attributes.ac?.value, ...roll, ...(rolls ? {rolls} : {})}, noDialog, msg);
          const a = attack?.[0];
          if (!a) return {ok: false, reason: 'The attack roll returned nothing.'};
          const ac = tt.actor.system.attributes.ac?.value ?? 10;
          const nat = Boolean(a.isCritical), fumble = Boolean(a.isFumble);
          let hit = nat || (!fumble && a.total >= ac);
          const crit = nat || (hit && mods.autoCrit);
          let dmg = 0, dt = [];
          const reactions = [];
          // Reaction against the hit (Shield style): used only when it turns the hit into a miss, once a round.
          if (hit && !nat && rules.aiUseReactions !== false) {
            const rx = await reactionAgainst(td, tt, {kind: 'acBonus', total: a.total, ac, nat20: nat, melee: option.melee, spent: extra.reactions, roll});
            if (rx) { reactions.push(rx); if (rx.missed) hit = false; }
          }
          let sneak = null;
          if (hit) {
            const rolls = await activity.rollDamage({isCritical: crit, ...roll}, noDialog, msg);
            if (rolls?.length) {
              dt = types(rolls);
              let mult = 1;
              if (!reactions.length && rules.aiUseReactions !== false) {
                const amount = Math.max(0, tt.actor.calculateDamage?.(damageList(rolls, env), {multiplier: 1})?.amount ?? 0);
                const rx = await reactionAgainst(td, tt, {kind: 'damage', amount, dmgTypes: dt, melee: option.melee, spent: extra.reactions, roll});
                if (rx) { reactions.push(rx); mult = rx.multiplier; }
              }
              await apply(rolls, mult, crit);
            }
            const fs = featsOf(td.actor).sneak;
            if (fs && item.type === 'weapon' && tt.actor.system.attributes.hp.value >= 0) {
              const verdict = sneakApplies({advantage: mods.adv, disadvantage: mods.dis, allyAdjacent: allyNear(td, tt), weaponOk: item.system?.properties?.has?.('fin') || !option.melee, used: sneakUsed.has(td.id)});
              if (verdict.applies) {
                const sact = fs.item.system?.activities?.get?.(fs.activity) ?? asArray(fs.item.system?.activities).find(x => (x._id ?? x.id) === fs.activity);
                const srolls = sact ? await sact.rollDamage({isCritical: crit, ...roll}, noDialog, msg) : null;
                if (srolls?.length) { sneakUsed.add(td.id); await apply(srolls, 1, crit); sneak = {name: fs.item.name, why: verdict.why, types: types(srolls)}; }
              }
            }
          }
          const r = await finish('attack', {total: a.total, ac, hit, crit, fumble, damage: 0, damageTypes: dt, roll: mods.adv ? 'advantage' : mods.dis ? 'disadvantage' : mods.flat ? 'normal' : 'normal', reasons: [...mods.advantage, ...mods.disadvantage], autoCrit: Boolean(mods.autoCrit && !nat && hit), ...(sneak ? {sneak} : {}), ...(reactions.find(x => x.missed) ? {turnedMissBy: {name: reactions.find(x => x.missed).name, by: tt.name}} : {})});
          r.reactions = reactions;
          dmg = Math.max(0, r.hpTotalBefore - hpOf(tt.actor));
          r.details.damage = dmg;
          r.effects = [];
          if (hit && (tt.actor.system.attributes.hp.value > 0 || makesDeathSaves(tt))) {
            r.effects.push(...await applyEffects(td, tt, item, activity, null));
            r.riders = [];
            // A rider is a save activity on the same item with no activation of its own: "or have the Prone condition".
            for (const rider of asArray(item.system?.activities)) {
              if (rider.id === activity.id || rider.type !== 'save' || rider.activation?.type || !effectLinks(rider).length) continue;
              const ability = [...(rider.save?.ability ?? [])][0] ?? 'dex', dc = num(rider.save?.dc?.value) ?? 10;
              const sv = await saveRoll(td, tt, ability, dc, roll);
              if (!sv) continue;
              r.riders.push({name: rider.name || item.name, ability, dc, total: sv.total, success: sv.success, auto: sv.auto ?? null, legendary: sv.legendary ?? null});
              r.effects.push(...await applyEffects(td, tt, item, rider, !sv.success));
            }
          }
          return r;
        }
        if (option.kind === 'save' || option.kind === 'damage') {
          const ids = [...new Set(extra.targetIds?.length ? extra.targetIds : [targetId])].filter(i => tokens.has(i));
          let rolls = (option.avg || activity.damage?.parts?.length) ? await activity.rollDamage({...roll}, noDialog, msg) : null;
          // Darts (Magic Missile): the activity's damage is rolled once per dart, all landing on the same target.
          if (rolls?.length && option.darts > 1) for (let i = 1; i < option.darts; i++) { const more = await activity.rollDamage({...roll}, noDialog, msg); if (more?.length) rolls = [...rolls, ...more]; }
          if (option.kind === 'damage' && !rolls?.length) return {ok: false, reason: 'The damage roll returned nothing.'};
          const dt = rolls?.length ? types(rolls) : [];
          const entries = [];
          for (const id of ids) {
            const t = tokens.get(id), b4 = hpOf(t.actor), hp0 = t.actor.system.attributes.hp.value;
            let details = {damage: 0, damageTypes: dt}, mult = 1;
            if (option.kind === 'save') {
              const sv = await saveRoll(td, t, option.saveAbility, option.saveDc, roll);
              if (!sv) { entries.push({targetId: id, details: {ability: option.saveAbility, dc: option.saveDc, total: 0, success: false, damage: 0, damageTypes: [], skipped: true}, targetHp: {before: hp0, after: hp0}}); continue; }
              mult = sv.success ? (option.onSave === 'half' ? 0.5 : 0) : 1;
              details = {ability: option.saveAbility, dc: option.saveDc, total: sv.total, success: sv.success, damage: 0, damageTypes: dt, ...(sv.auto ? {auto: sv.auto} : {}), ...(sv.legendary ? {legendary: sv.legendary} : {})};
            }
            if (rolls?.length && mult > 0) await deal(t, rolls, mult);
            await afterDamage(t);
            details.damage = Math.max(0, b4 - hpOf(t.actor));
            const effects = t.actor.system.attributes.hp.value > 0 || makesDeathSaves(t) ? await applyEffects(td, t, item, activity, option.kind === 'save' ? !details.success : null) : [];
            entries.push({targetId: id, details, targetHp: {before: hp0, after: t.actor.system.attributes.hp.value}, effects});
          }
          if (!entries.length) return {ok: false, reason: 'The saving throw returned nothing.'};
          return {ok: true, type: option.kind, entries, details: entries[0].details, targetHp: entries[0].targetHp};
        }
        return {ok: false, reason: `${option.kind} actions cannot be performed directly.`};
      });
    }
  };

  /** One saving throw through dnd5e (dialogs off), with Legendary Resistance. Returns {total, success, legendary} or null. */
  async function saveRoll(td, t, ability, dc, roll) {
    const auto = autoFailSave({statuses: [...(t.actor.statuses ?? [])]}, ability);
    const saves = auto ? [{total: 0}] : await t.actor.rollSavingThrow({ability, target: dc, ...roll}, {configure: false}, {create: false});
    const sv = saves?.[0];
    if (!sv) return null;
    const lr = rules.legendaryResistance !== false ? legendaryResistance(t.actor) : null;
    const {success, spendLegendary, legendary} = saveOutcome({total: sv.total, dc, auto, lrLeft: lr?.left ?? null, lrAllowed: rules.legendaryResistance});
    if (spendLegendary) await lr.spend();
    return {total: sv.total, success, legendary, auto};
  }

  async function markDead(td) {
    const c = combat?.combatants.find(x => x.tokenId === td.id);
    // Marking the combatant defeated makes Foundry add the Dead overlay itself, and dnd5e adds it at 0 HP, so the sim goes last.
    try { if (c && !c.defeated) await c.update({defeated: true}); } catch (err) { problem(`Could not mark ${td.name} defeated in the combat: ${errText(err)}. The run goes on.`); }
    await setStatus(td.actor, 'dead', true, {overlay: true});
  }

  /** Applies damage, then the 2024 rules for a creature at 0 HP (see deathRules). */
  async function deal(t, rolls, multiplier, crit = false, applyOpts = {}) {
    if (!(multiplier > 0)) return;
    const list = damageList(rolls, env);
    const hp0 = t.actor.system.attributes.hp.value, temp0 = t.actor.system.attributes.hp.temp ?? 0;
    let amount = null;
    try { amount = t.actor.calculateDamage?.(list, {multiplier, ...applyOpts})?.amount ?? null; } catch { amount = null; }
    if (amount === null) amount = list.reduce((n, d) => n + Math.max(0, d.value), 0) * multiplier;
    await t.actor.applyDamage(list, {multiplier, isDelta: true, ...applyOpts});
    await surviveCheck(t, {amount, hp0, temp0});
    await deathRules(t, {amount, hp0, temp0, crit});
    await concentrationCheck(t, amount);
  }


  /**
   * Survive-at-1-HP (Relentless Endurance style): damage that would take a creature to 0 HP leaves it at 1 HP instead, once (the
   * item's own uses; an item without uses once per run), unless the damage is over its limit or kills outright (2024 rules).
   */
  async function surviveCheck(t, {amount, hp0, temp0}) {
    const a = t.actor;
    if (!(amount > 0) || a.system.attributes.hp.value > 0) return;
    const sv = featsOf(a).survive;
    if (!sv) return;
    const u = sv.item.system?.uses, limited = Number(u?.max) > 0;
    if (limited ? !(u.value > 0) : survivedOnce.has(t.id)) return;
    const verdict = surviveApplies({amount: Math.max(0, amount - temp0), hp: hp0, max: a.system.attributes.hp.max, maxDamage: sv.maxDamage});
    if (!verdict.applies) { surviveLog.push({targetId: t.id, name: sv.item.name, used: false, why: verdict.why}); return; }
    await a.update({'system.attributes.hp.value': 1});
    if (limited) await sv.item.update({'system.uses.spent': (u.spent ?? 0) + 1}); else survivedOnce.add(t.id);
    surviveLog.push({targetId: t.id, name: sv.item.name, used: true, why: verdict.why});
  }

  const concLog = [];
  /** Ends a creature's concentration: dnd5e's own endConcentration, and the sim effects its spell applied. Returns the effects removed. */
  async function endConcentrationOf(t) {
    try { await t.actor.endConcentration?.(); } catch (err) { console.warn(`${MODULE_ID} | endConcentration failed`, err); }
    const gone = [];
    for (const o of tokens.values()) for (const e of asArray(o.actor.effects)) {
      const fx = fxOf(e);
      if (fx?.concentration && fx.sourceId === t.id) { gone.push({targetName: o.name, name: e.name}); await dropEffect(e); }
    }
    return gone;
  }
  /**
   * 2024 rule: damage to a concentrating creature needs a Constitution save, DC 10 or half the damage if higher; dropping to
   * 0 HP ends it outright. The roll is dnd5e's own concentration roll (its bonuses, such as War Caster, are included), compared
   * with the DC here. A failure ends the concentration and the effects the sim created from that spell.
   */
  async function concentrationCheck(t, amount) {
    const a = t.actor;
    if (!(amount > 0) || !a.statuses?.has?.('concentrating')) return;
    const entry = {targetId: t.id, damage: amount};
    if (a.system.attributes.hp.value <= 0) { entry.dropped = true; entry.broken = true; }
    else {
      const dc = Math.max(10, Math.floor(amount / 2));
      const cfg = {agPanel: AG_PANEL};
      const rolls = a.rollConcentration ? await a.rollConcentration(cfg, {configure: false}, {create: false}) : await a.rollSavingThrow({ability: 'con', ...cfg}, {configure: false}, {create: false});
      const total = rolls?.[0]?.total;
      if (total === undefined) return;
      Object.assign(entry, {dc, total, broken: total < dc});
    }
    entry.ended = entry.broken ? await endConcentrationOf(t) : [];
    concLog.push(entry);
  }

  /**
   * Damage and death saves. dnd5e rolls the saves and counts them, but does not add failures for damage taken at 0 HP or
   * kill outright from massive damage, so the 2024 rules are applied here to the creature's own copy:
   * damage that drops a creature to 0 HP and leaves at least its maximum HP over kills it; damage at 0 HP is one failed death
   * save (two for a critical hit), and damage of at least the maximum HP kills.
   */
  async function deathRules(t, {amount, hp0, temp0, crit}) {
    const a = t.actor;
    if (!(amount > 0) || !makesDeathSaves(t)) return;
    const {failures, changed} = deathDamageOutcome({amount, hp0, temp0, now: a.system.attributes.hp.value, max: a.system.attributes.hp.max, failures: a.system.attributes.death?.failure ?? 0, crit});
    if (changed) await a.update({'system.attributes.death.failure': failures});
  }

  /** At 0 HP a creature that makes death saves is unconscious (or dead after three failures); any other is dead. */
  async function afterDamage(td) {
    const a = td.actor;
    if (a.system.attributes.hp.value > 0) return;
    if (!makesDeathSaves(td)) { await markDead(td); return; }
    if ((a.system.attributes.death?.failure ?? 0) >= 3) await markDead(td);
    else await setStatus(a, 'unconscious', true);
  }
  const performInner = api.perform;
  api.perform = async (...args) => {
    concLog.length = 0; surviveLog.length = 0;
    const res = await performInner(...args);
    if (res?.ok) { res.concentration = concLog.splice(0); res.survives = surviveLog.splice(0); }
    return res;
  };
  api.combat = () => combat;
  return api;
}
