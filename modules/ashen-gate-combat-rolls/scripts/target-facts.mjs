/* ---- 0.2.0 Target facts: the Foundry side. ----
   Reads a target creature's dnd5e data into the raw shape visibility-core.mjs turns into what one viewer may see. Raw facts never go to the renderer; they pass
   through buildTargetView first. Every read is fail-soft (a missing field is just absent). */
import {revealKey} from './visibility-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
const label = (table, key) => safe(() => { const v = table?.[key]; const n = typeof v === 'string' ? v : v?.label ?? v?.name; return globalThis.game?.i18n?.localize?.(n) ?? n; }, '') || '';
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const names = (set, table) => [...(set ?? [])].map(k => label(table, k) || cap(String(k))).filter(Boolean);

/** "Small humanoid" or "Player character, level 3" from the actor. */
function subLine(actor) {
  if (!actor) return '';
  if (actor.type === 'character') { const lvl = safe(() => actor.system.details.level, null); return lvl ? `Player character · level ${lvl}` : 'Player character'; }
  const size = label(globalThis.CONFIG?.DND5E?.actorSizes, safe(() => actor.system.traits.size, ''));
  const type = label(globalThis.CONFIG?.DND5E?.creatureTypes, safe(() => actor.system.details.type?.value, ''));
  return [size, type.toLowerCase()].filter(Boolean).join(' ');
}
const damageLabels = set => names(set, globalThis.CONFIG?.DND5E?.damageTypes);
const trait = (actor, key) => safe(() => actor.system.traits[key], null);
function defensesOf(actor) {
  const dr = trait(actor, 'dr'), di = trait(actor, 'di'), dv = trait(actor, 'dv'), ci = trait(actor, 'ci');
  if (![dr, di, dv, ci].some(Boolean)) return null;
  return {resist: damageLabels(dr?.value), immune: damageLabels(di?.value), vulnerable: damageLabels(dv?.value), conditionImmune: names(ci?.value, globalThis.CONFIG?.DND5E?.conditionTypes)};
}
const pair = r => (r && Number.isFinite(Number(r.max)) && Number(r.max) > 0 ? `${Number(r.value ?? 0)} of ${Number(r.max)}` : null);
/** What Actor#calculateDamage makes of damage parts against this creature, as {total, byType}; null when dnd5e cannot say. `parts`: [{value, type}]. */
export function afterDefenses(actor, parts) {
  if (typeof actor?.calculateDamage !== 'function' || !parts?.length) return null;
  return safe(() => {
    const out = actor.calculateDamage(parts.map(p => ({value: p.value, type: p.type, properties: new Set()})), {ignore: {}}) ?? [];
    const list = [...out];
    return {total: list.reduce((n, d) => n + (Number(d.value) || 0), 0), byType: list.map(d => ({type: d.type ?? '', value: Number(d.value) || 0}))};
  }, null);
}

/**
 * The raw facts of one target as the panel's target list (currentTargets / targetsOf) describes it.
 * @param {object} t {name, ac, token, actor, statuses, effects}
 * @param {object} ctx {statusName, distance (feet or null), cover (text), damageParts ([{value, type}]), saveAbility}
 */
export function rawTargetFacts(t, ctx = {}) {
  const actor = safe(() => (t.actorDoc ?? globalThis.fromUuidSync?.(t.actor, {strict: false}) ?? globalThis.fromUuidSync?.(t.token, {strict: false})?.actor), null);
  const statuses = [...(t.statuses ?? [])];
  const conditions = statuses.filter(s => s !== 'concentrating' && !/^cover/.test(s)).map(s => ({label: ctx.statusName ? ctx.statusName(s) : s, tone: 'warn'}));
  const concentrating = statuses.includes('concentrating');
  if (concentrating) conditions.push({label: 'Concentrating', tone: 'accent'});
  const hp = safe(() => actor.system.attributes.hp, null);
  const defenses = actor ? defensesOf(actor) : null;
  const after = actor && ctx.damageParts ? afterDefenses(actor, ctx.damageParts) : null;
  const saveMod = ctx.saveAbility ? safe(() => actor.system.abilities[ctx.saveAbility]?.save?.value ?? actor.system.abilities[ctx.saveAbility]?.save, null) : null;
  return {
    key: t.token ?? '', name: t.name ?? '', sub: subLine(actor), range: Number.isFinite(ctx.distance) ? `${ctx.distance} ft` : '', cover: ctx.cover ?? '', ac: t.ac ?? null,
    hp: hp ? {value: Number(hp.value), max: Number(hp.max), temp: Number(hp.temp) || 0} : null, conditions, defenses, afterDefenses: after,
    gm: {
      saves: Number.isFinite(Number(saveMod)) && ctx.saveAbility ? {[ctx.saveAbility.toUpperCase()]: `${Number(saveMod) >= 0 ? '+' : ''}${Number(saveMod)}`} : {},
      legendaryActions: pair(safe(() => actor.system.resources.legact, null)), legendaryResistances: pair(safe(() => actor.system.resources.legres, null)),
      concentration: concentrating ? 'Concentrating: a hit calls for a save, DC 10 or half the damage if higher' : null
    }
  };
}
export const targetKey = revealKey;
