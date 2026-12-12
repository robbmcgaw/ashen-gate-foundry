/* ---- 0.41.1 Combat Rolls panel: the attack mode computed from every detectable source (pure rules, no Foundry globals). ----
   Sources: (a) what dnd5e already computed for this roll (read from the roll config, never recomputed), (b) the attacker's own conditions, (c) the
   target's effects and conditions, (d) the situation (long range, a hostile creature next to the attacker). The tables are in roll-grants-table.mjs.
   2024 rule: any advantage and any disadvantage cancel to a straight roll whatever the counts; otherwise the one side present wins.
   dnd5e 6.0.6 rolls ONE attack for every selected target (Activity#rollAttack), so a source that only some targets have is not applied; it is said in a note. */
import {ownFlags} from './constants.mjs';
import {
  TARGET_EFFECT_GRANTS, TARGET_CONDITION_GRANTS, ATTACKER_CONDITION_GRANTS, SITUATION_GRANTS, GRANT_FLAG, GRANT_MODES, GRANT_SCOPES
} from './roll-grants-table.mjs';

const isObj = v => v !== null && typeof v === 'object';
const str = v => (typeof v === 'string' ? v : '');
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
const nameIs = (name, wanted) => { const n = norm(name); return (wanted ?? []).some(w => n === w || n.startsWith(`${w} `)); };
const live = e => isObj(e) && e.disabled !== true && e.isSuppressed !== true && e.active !== false;
const SIDE = {advantage: 1, disadvantage: -1};
export const MODE_TEXT = {1: 'Advantage', [-1]: 'Disadvantage', 0: 'Normal'};
export const isMelee = actionType => actionType === 'mwak' || actionType === 'msak';
export const isRanged = actionType => actionType === 'rwak' || actionType === 'rsak';
/** Whether a grant's scope touches this attack. A melee or ranged scope needs the attack type to be known. */
export const scopeFits = (scope, actionType) => scope === 'all' || (scope === 'melee' && isMelee(actionType)) || (scope === 'ranged' && isRanged(actionType));

/** The statuses and normalised names of an effect list, for matching conditions that were added as a plain effect. */
export function effectFacts(effects) {
  const statuses = new Set(), names = new Set();
  for (const e of effects ?? []) {
    if (!live(e)) continue;
    names.add(norm(e.name ?? e.label));
    for (const s of safe(() => [...(e.statuses ?? [])], [])) statuses.add(s);
  }
  return {statuses, names};
}

/** The generic grant flag of an effect, validated. Anything malformed is ignored (fix the effect's data, not here). */
export function readGrantFlag(effect) {
  const f = ownFlags(effect)[GRANT_FLAG];
  if (!isObj(f) || !GRANT_MODES.includes(f.mode)) return null;
  const scope = f.scope === undefined ? 'all' : f.scope;
  if (!GRANT_SCOPES.includes(scope)) return null;
  if (f.consume !== undefined && typeof f.consume !== 'boolean') return null;
  return {mode: f.mode, scope, consume: f.consume === true};
}
/** What an effect on a target grants: a table row, else the generic flag, else null. */
export function effectGrant(effect) {
  if (!live(effect)) return null;
  const name = effect.name ?? effect.label, identifier = str(effect.flags?.dnd5e?.identifier) || str(effect.system?.identifier) || str(effect.identifier);
  const statuses = safe(() => [...(effect.statuses ?? [])], []);
  for (const row of TARGET_EFFECT_GRANTS) {
    if (nameIs(name, row.names) || (identifier && row.identifiers?.includes(identifier)) || statuses.some(s => row.statuses?.includes(s))) return {...row};
  }
  const flag = readGrantFlag(effect);
  return flag ? {id: `flag:${norm(name) || 'effect'}`, label: str(name) || 'Effect', ...flag} : null;
}

/** dnd5e's own advantage and disadvantage for the roll, read from the config it passed (same reading as dnd5e's dialog; nothing is recomputed). */
export function dndFlags(rollConfigs, adv = {ADVANTAGE: 1, DISADVANTAGE: -1}) {
  let a = false, d = false;
  for (const r of rollConfigs ?? []) {
    const o = r?.options; if (!o) continue;
    if (o.advantageMode === adv.ADVANTAGE) a = true;
    else if (o.advantageMode === adv.DISADVANTAGE) d = true;
    if (o.advantage) a = true;
    if (o.disadvantage) d = true;
  }
  return {advantage: a, disadvantage: d};
}
/** The 2024 rule: both sides present cancel; otherwise the side present. */
export const modeFrom = (hasAdvantage, hasDisadvantage) => (hasAdvantage && !hasDisadvantage ? 1 : hasDisadvantage && !hasAdvantage ? -1 : 0);

const distanceOf = (facts, t) => facts?.distances?.find(d => (d.key && d.key === t.key) || (!d.key && d.name === t.name))?.feet ?? null;

/** Sources of one target: effects, conditions, and the per-target situations. Each {id, side, label, consume?, effect?}. */
export function targetSources(t, {actionType, facts, range} = {}) {
  const out = [];
  const effects = (t.effects ?? []).filter(live);
  for (const e of effects) {
    const g = effectGrant(e);
    if (!g || !scopeFits(g.scope, actionType)) continue;
    out.push({id: g.id, side: SIDE[g.mode], label: `${g.label} on ${t.name || 'the target'}`, short: g.label, note: g.note ?? '', consume: g.consume === true, effect: {uuid: e.uuid ?? null, id: e.id ?? null, name: str(e.name ?? e.label), actorUuid: t.actor ?? null}});
  }
  const fx = effectFacts(effects), own = new Set([...(t.statuses ?? []), ...fx.statuses]);
  const feet = distanceOf(facts, t);
  const gm = new Set(out.map(s => s.short));
  for (const row of TARGET_CONDITION_GRANTS) {
    const has = row.statuses.some(s => own.has(s)) || fx.names.has(norm(row.label));
    if (!has || gm.has(row.label)) continue;
    let side = row.mode ? SIDE[row.mode] : 0, label = `${row.label} ${t.name || 'target'}`;
    if (row.byRange) {
      if (feet !== null) side = feet <= 5 ? 1 : -1;
      else if (isMelee(actionType)) side = 1;
      else if (isRanged(actionType)) side = -1;
      else continue;
    } else if (!scopeFits(row.scope, actionType)) continue;
    out.push({id: row.id, side, label: `${t.name || 'The target'} is ${row.label}${row.note ? ` (${row.note})` : ''}`, short: row.label, note: row.note ?? '', consume: false});
  }
  if (isRanged(actionType) && num(range?.value) && num(range?.long) && range.long > range.value && feet !== null && feet > range.value && feet <= range.long) {
    const row = SITUATION_GRANTS.find(r => r.id === 'situation.longRange');
    out.push({id: row.id, side: SIDE[row.mode], label: `${t.name || 'The target'} is at long range (about ${Math.round(feet)} feet)`, short: row.label, consume: false});
  }
  return out;
}

/**
 * Everything the attack step needs about the mode.
 * @param {object} p
 * @param {{advantage:boolean, disadvantage:boolean}} p.dnd   what dnd5e already decided
 * @param {boolean} p.auto            "Auto-detect advantage and disadvantage" (b, c and d are skipped when off)
 * @param {{statuses?:Iterable<string>, effects?:object[]}} p.attacker
 * @param {{key:string,name:string,actor?:string,statuses?:Iterable<string>,effects?:object[]}[]} p.targets
 * @param {string} p.actionType       mwak, rwak, msak, rsak or undefined
 * @param {{distances?:{key?:string,name:string,feet:number}[], hostileAdjacent?:boolean|null}} p.facts
 * @param {{value?:number,long?:number}} p.range
 */
export function computeAttackMode({dnd = {}, auto = true, attacker = {}, targets = [], actionType, facts = {}, range = {}} = {}) {
  const advantage = [], disadvantage = [], notes = [], consume = [];
  const add = s => (s.side > 0 ? advantage : disadvantage).push(s);
  if (dnd.advantage) add({id: 'dnd5e.advantage', side: 1, label: 'your character, the item or a held key (dnd5e)', who: 'dnd5e'});
  if (dnd.disadvantage) add({id: 'dnd5e.disadvantage', side: -1, label: 'your character, the item or a held key (dnd5e)', who: 'dnd5e'});
  const partial = [];
  if (auto) {
    // (b) the attacker
    const af = effectFacts(attacker.effects), own = new Set([...(attacker.statuses ?? []), ...af.statuses]);
    for (const row of ATTACKER_CONDITION_GRANTS) {
      if (!(row.statuses.some(s => own.has(s)) || af.names.has(norm(row.label))) || !scopeFits(row.scope, actionType)) continue;
      add({id: row.id, side: SIDE[row.mode], label: `you are ${row.label}`, who: 'attacker'});
    }
    // (d) a hostile creature next to a ranged attacker
    if (isRanged(actionType) && facts.hostileAdjacent === true) add({id: 'situation.hostileNear', side: -1, label: 'a hostile creature that can act is within 5 feet of you', who: 'situation'});
    // (c) targets: only what every target has is applied (one roll for all of them)
    const per = (targets ?? []).map(t => ({t, list: targetSources(t, {actionType, facts, range})}));
    if (per.length) {
      const keyOf = s => `${s.id}|${s.side}`;
      const common = per[0].list.filter(s => per.every(p => p.list.some(x => keyOf(x) === keyOf(s))));
      for (const s of common) {
        const same = per.map(p => p.list.find(x => keyOf(x) === keyOf(s)));
        add({id: s.id, side: s.side, who: 'target', short: s.short, note: s.note, label: per.length === 1 ? s.label : `${s.short} on every target`, consume: s.consume});
        if (s.consume) same.forEach((x, i) => consume.push({grantId: s.id, effectUuid: x.effect?.uuid ?? null, effectName: x.effect?.name || s.short, targetName: per[i].t.name || 'the target', actorUuid: per[i].t.actor ?? null}));
      }
      const seen = new Set(common.map(keyOf));
      for (const {t, list} of per) for (const s of list) {
        if (seen.has(keyOf(s)) || partial.some(p => keyOf(p) === keyOf(s))) continue;
        partial.push(s);
        const who = per.filter(p => p.list.some(x => keyOf(x) === keyOf(s))).map(p => p.t.name || 'a target');
        notes.push(`${s.short} (${MODE_TEXT[s.side]}) applies to ${who.join(' and ')} only, so it is not used: dnd5e makes one attack roll for every target. Roll the targets separately to use it.`);
      }
    }
  }
  const mode = modeFrom(advantage.length > 0, disadvantage.length > 0);
  return {mode, advantage, disadvantage, notes, consume, partial, targets: (targets ?? []).length};
}

/** The "Why" lines: one per side present, then the result. Text only; colour is never the signal. */
export function whyLines(r) {
  if (!r || (!r.advantage.length && !r.disadvantage.length && !(r.notes ?? []).length)) return [];
  const out = [];
  if (r.advantage.length) out.push(`Advantage: ${[...new Set(r.advantage.map(s => s.label))].join('; ')}.`);
  if (r.disadvantage.length) out.push(`Disadvantage: ${[...new Set(r.disadvantage.map(s => s.label))].join('; ')}.`);
  if (r.advantage.length || r.disadvantage.length) out.push(r.advantage.length && r.disadvantage.length ? 'Result: Normal. Advantage and disadvantage cancel out, whatever their number.' : `Result: ${MODE_TEXT[r.mode]}.`);
  for (const n of r.notes ?? []) out.push(n);
  return out;
}
/** Rows for the Effects list: 'Target: Guiding Bolt' with 'Advantage'. dnd5e's own contribution is already listed from the effects it read. */
export function grantRows(r) {
  const rows = [];
  for (const s of [...r.advantage, ...r.disadvantage]) {
    if (s.who === 'dnd5e') continue;
    const name = s.who === 'target' ? `Target: ${s.short}` : s.who === 'attacker' ? `You: ${s.label.replace(/^you are /, '')}` : s.label.replace(/^./, c => c.toUpperCase());
    rows.push({name, what: `${MODE_TEXT[s.side]}${s.note ? ` (${s.note})` : ''}`, adv: s.side, source: s.who === 'target' ? 'target' : s.who === 'attacker' ? 'condition' : 'situation'});
  }
  return rows;
}

/* ---------- consumption (the GM side checks everything again) ---------- */
/** The one-time effects among the sources that applied; each is asked for once per roll. */
export const consumeRequests = (r, done = new Set()) => (r?.consume ?? []).filter(c => c.effectUuid && !done.has(c.effectUuid));
/**
 * The GM client's check of a consume request. Throws with a plain reason; returns the effect to remove.
 * deps: {getMessage(id), resolveEffect(uuid) -> effect}. The requester must be the author of an attack message that targets the effect's holder,
 * and the effect must be a table or flagged effect that is consumed by an attack.
 */
export async function verifyConsume(msg, user, deps) {
  const message = await deps.getMessage(String(msg?.messageId ?? ''));
  if (!message) throw new Error('That attack message was not found.');
  if (message.type !== 'attack') throw new Error('Only an attack roll can end that effect.');
  if ((message.author?.id ?? message.user?.id) !== user?.id) throw new Error('Only the player who rolled the attack can end its effect.');
  if (!(message.rolls?.length)) throw new Error('That message has no attack roll.');
  const effect = await deps.resolveEffect(String(msg?.effectUuid ?? ''));
  if (!effect || effect.documentName !== 'ActiveEffect') throw new Error('The effect was not found.');
  const grant = effectGrant(effect);
  if (!grant || grant.consume !== true) throw new Error('That effect is not one an attack ends.');
  const holder = effect.parent;
  const targeted = (message.system?.targets ?? []);
  const ids = [holder?.uuid, holder?.token?.uuid, holder?.parent?.uuid].filter(x => typeof x === 'string' && x);
  const hit = [...targeted].some(d => ids.includes(d?.actor) || ids.includes(d?.token));
  if (!hit) throw new Error('That attack was not made against this creature.');
  return effect;
}
