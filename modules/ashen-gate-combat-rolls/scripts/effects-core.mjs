/* ---- 0.4.0 Effects to apply: the rules half. ----
   Pure: plain data in, plain data out, no Foundry or dnd5e globals. After a hit (attack activity) or a failed save (save activity) the activity's linked
   effects are proposed to the targets. This file turns what Foundry glue read (the activity's links, the item, the targets with their outcome and their
   condition immunities) into rows with the shared `planEffectApplication` (ag-rules-conditions.mjs, used as it is), decides what needs a confirmation, and
   checks a player's request. Nothing here writes anything. */
import {planEffectApplication, expiryOf} from './ag-rules-conditions.mjs';
import {CONTRACT_NAMESPACE, saveEndsProblems} from './ag-rules-contracts.mjs';

/** The socket request type a player's client sends: it names ids only (a chat message id and a target token). */
export const REQUEST = 'apply-effects';
/** World setting key: skip the confirmation for rows that pass every check (default off). */
export const AUTO_APPLY = 'autoApplyEffects';

const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const cap = s => String(s ?? '').replace(/^./, c => c.toUpperCase());
const listOf = (a, b) => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`) || b;

/* ---------- ids ---------- */
/** One row is one effect on one target for one roll: messageId (the attack message, or the save activity's usage message), the target token's uuid, the effect id. */
export const rowId = (messageId, targetKey, effectId) => [messageId, targetKey, effectId].join('|');
export function parseRowId(id) {
  const p = String(id ?? '').split('|');
  return p.length === 3 && p.every(Boolean) ? {messageId: p[0], targetKey: p[1], effectId: p[2]} : null;
}

/* ---------- reading ---------- */
/**
 * A plain snapshot of an Item for the shared planner: its name, its flags and the ids of its effects, and its activities (the escape check). It deliberately has
 * no `getFlag`: Foundry's getFlag throws when Battle Sim is not active, so the shared rules fall back to the plain `flags` property (the contract's read rule).
 */
export function itemSnapshot(item) {
  const effs = item?.effects;
  const list = effs?.values ? [...effs.values()] : Array.isArray(effs) ? effs : [];
  return {name: item?.name ?? 'This item', flags: item?.flags ?? {}, effects: list.map(e => ({_id: e._id ?? e.id, id: e.id ?? e._id})), system: {activities: item?.system?.activities}};
}

/** Hit, miss or unknown for one attack roll against one AC: a critical hit always hits, a fumble always misses (the same rule as the AC reveal check). */
export function attackResult(roll, ac) {
  if (roll?.isCritical === true) return 'hit';
  if (roll?.isFumble === true) return 'miss';
  const total = num(roll?.total), a = num(ac);
  return total === null || a === null ? 'unknown' : total >= a ? 'hit' : 'miss';
}

/**
 * The save outcome per target token from the save messages of one usage: [{token, success, failure, forceSuccess, autoFail}]. A forced success (a legendary
 * resistance) beats a failed roll; an automatic failure (0.5.0) is a failure. Later entries for the same token replace earlier ones.
 */
export function outcomesFrom(saves) {
  const out = {};
  for (const m of saves ?? []) {
    if (!m?.token) continue;
    if (m.autoFail) out[m.token] = 'failure';
    else if (m.forceSuccess || m.success) out[m.token] = 'success';
    else if (m.failure) out[m.token] = 'failure';
    else delete out[m.token];
  }
  return out;
}

/* ---------- text ---------- */
const EDGE = {targetStart: 'Until the start of its next turn', targetEnd: 'Until the end of its next turn', sourceStart: 'Until the start of the attacker\'s next turn', sourceEnd: 'Until the end of the attacker\'s next turn'};
/** The duration of an effect in words, from `{value, units, expiry}`. */
export function durationText(duration, saveEnds = null) {
  const d = duration ?? {};
  const e = expiryOf(d);
  let t = 'No set duration';
  if (e?.edge) t = EDGE[e.edge];
  else if (Number(d.value) > 0 && d.units) t = `${d.value} ${String(d.units).replace(/s$/, '')}${Number(d.value) === 1 ? '' : 's'}`;
  else if (e?.rounds) t = `${e.rounds} round${e.rounds === 1 ? '' : 's'}`;
  if (saveEnds) t += ` · save ends (${String(saveEnds.ability).toUpperCase()} DC ${saveEnds.dc})`;
  return t;
}
/** Why a row is proposed: the roll that led to it. */
export function whyText(kind, failed, onSave) {
  if (kind === 'attack') return 'The attack hit.';
  if (failed === true) return 'It failed its saving throw.';
  return onSave === true ? 'It saved, and this effect still applies on a successful save.' : 'It saved.';
}

/* ---------- the plan ---------- */
/**
 * Rows for one roll. `kind` is 'attack' or 'save'; `messageId` the message the rows belong to; `item` the Item snapshot; `links` the activity's effect links with
 * the Item's effect already looked up: [{id, onSave, found, name, statuses, duration}]; `sourceId` the creature applying the effects; `targets`
 * [{key, name, immune: [status ids], hit: 'hit'|'miss'|'unknown' (attacks)}]; `outcomes` {targetKey: 'failure'|'success'} (saves); `applied` row ids already
 * applied; `labelOf` turns a status id into its name. A target that was missed, has no save yet or that no link reaches gets no row at all.
 * Every row: {id, messageId, kind, targetKey, targetName, effectId, effectName, statuses, applies, blocked, apply, immune, partial, reason, summary, duration,
 * why, key, saveEnds, saveEndsProblem, escapeMissing, applied}. A row with apply false is skipped (immune, or a link the Item does not have).
 */
export function buildRows({kind, messageId, item, links, sourceId, targets, outcomes = {}, applied = [], labelOf = cap}) {
  const rows = [], done = new Set(applied);
  for (const t of targets ?? []) {
    let failed = null;
    if (kind === 'attack') { if (t.hit !== 'hit') continue; }
    else { const o = outcomes[t.key]; if (o === 'failure') failed = true; else if (o === 'success') failed = false; else continue; }
    const plan = planEffectApplication({links: (links ?? []).map(l => ({id: l.id, onSave: l.onSave, found: l.found, name: l.name, statuses: l.statuses})), failed, immune: t.immune ?? [], sourceId, targetName: t.name, item});
    for (const p of plan) {
      const link = (links ?? []).find(l => l.id === p.effectId);
      const id = rowId(messageId, t.key, p.effectId);
      const immune = !p.apply && Boolean(p.statuses?.length);
      // The planner names the blocked statuses for an applied row only; for a fully immune row they are the ones the target is immune to.
      const blocked = p.blocked ?? (immune ? p.statuses.filter(x => (t.immune ?? []).includes(x)) : []);
      const saveEnds = p.saveEnds ?? null;
      // The shared planner reads the flag through getFlag when the Item has it; the snapshot has none, so the "ignored and reported" text is worked out here.
      const flag = item?.flags?.[CONTRACT_NAMESPACE]?.saveEnds;
      const saveEndsProblem = p.apply && !saveEnds && flag !== undefined ? (saveEndsProblems(item)[0] ?? null) : null;
      rows.push({
        id, messageId, kind, targetKey: t.key, targetName: t.name, effectId: p.effectId, effectName: p.name, statuses: p.statuses ?? [], applies: p.applies ?? [], blocked,
        apply: p.apply, immune, partial: p.apply && blocked.length > 0,
        reason: immune ? `Immune to ${listOf(blocked.map(labelOf))}` : p.apply ? '' : p.reason,
        summary: !p.apply ? '' : blocked.length ? `Applies ${listOf(p.applies.map(labelOf))}; immune to ${listOf(blocked.map(labelOf))}` : '',
        duration: durationText(link?.duration, saveEnds), why: whyText(kind, failed, link?.onSave), key: p.key ?? '', saveEnds, saveEndsProblem, escapeMissing: p.escapeMissing === true, applied: done.has(id)
      });
    }
  }
  return rows;
}

/** A GM's override of an immunity: the same row, applying every status. Only the GM client may use it (the apply function checks). */
export const overrideImmunity = row => (row?.immune && row.statuses?.length ? {...row, apply: true, immune: false, partial: false, applies: [...row.statuses], blocked: [], overridden: true, reason: '', summary: ''} : row);

/** Does a row pass every check? Only such rows skip the confirmation when auto-apply is on. */
export const passesEveryCheck = row => Boolean(row) && row.apply === true && !row.partial && !row.saveEndsProblem && !row.escapeMissing && !row.applied;
/** 'skip' (immune, a missing link, already applied), 'apply' (auto-apply is on and every check passed) or 'ask' (the GM confirms). */
export function decide(row, auto) {
  if (!row || !row.apply || row.applied) return 'skip';
  return auto === true && passesEveryCheck(row) ? 'apply' : 'ask';
}
/** Who may write an effect onto a creature: a GM, or the owner of that creature. A player never writes to a creature they do not own. */
export const mayApply = ({isGM, ownsTarget}) => isGM === true || ownsTarget === true;

/* ---------- a player's request ---------- */
/**
 * The GM client's check of a player's request {messageId, targetToken}, as verifyReveal/verifyConsume do for theirs. deps: {getMessage(id), kindOf(message),
 * derive(message) -> rows}. The message must exist, be an attack the requester rolled (a GM requester may name any), and the plan re-derived from the message and
 * the Item data must still hold rows to apply to that target; nothing the request says about the effect is used. Returns those rows.
 */
export async function verifyApplyRequest(msg, user, deps) {
  const id = typeof msg?.messageId === 'string' ? msg.messageId : '', target = typeof msg?.targetToken === 'string' ? msg.targetToken : '';
  if (!id || !target) throw Error('Malformed request.');
  const message = await deps.getMessage(id);
  if (!message) throw Error('That roll was not found.');
  if (deps.kindOf(message) !== 'attack') throw Error('Only the effects of an attack that hit can be requested.');
  if (user?.isGM !== true && (message.author?.id ?? message.user?.id) !== user?.id) throw Error('That attack was not rolled by the requester.');
  if (![...(message.system?.targets ?? [])].some(t => t?.token === target)) throw Error('That creature was not a target of the attack.');
  const rows = (await deps.derive(message)).filter(r => r.targetKey === target && r.apply);
  if (!rows.length) throw Error('There is nothing to apply to that creature: the attack did not hit it, or it has no effect that applies.');
  return rows;
}

/* ---------- the queue (the GM client's tray) ---------- */
/** The proposals the GM's tray lists. Memory only: a reload empties it. A row id already listed (in any state) is not added again. */
export function createQueue() {
  const map = new Map();
  return {
    add(row) { if (!row?.id || map.has(row.id)) return false; map.set(row.id, {...row, state: 'pending', note: ''}); return true; },
    mark(id, state, note = '') { const r = map.get(id); if (!r) return false; r.state = state; r.note = note; return true; },
    get: id => map.get(id) ?? null,
    list: () => [...map.values()],
    pending: () => [...map.values()].filter(r => r.state === 'pending'),
    appliedIds: () => [...map.values()].filter(r => r.state === 'applied').map(r => r.id),
    clearDone() { for (const [k, r] of map) if (r.state !== 'pending') map.delete(k); },
    clear: () => map.clear()
  };
}

/* ---------- what is written ---------- */
/**
 * The data of the ActiveEffect created on a target when dnd5e's own apply path cannot be used (it is missing, or the target is immune to some of the statuses so
 * only the rest may be applied). Mirrors EffectApplicationElement#_prepareEffectData (dnd5e 6.0.6): the Item's effect, enabled, not transferring, the statuses
 * that apply, where it came from, and the duration the activity gives it. `source` is the effect's plain data, `origin` {activity, message, concentration, scaling, level}.
 */
export function buildEffectData({source, applies, duplicateSource, changes = {}, origin = {}}) {
  const data = JSON.parse(JSON.stringify(source ?? {}));
  data.disabled = false; data.transfer = false;
  if (applies) data.statuses = [...applies];
  data._stats = {...(data._stats ?? {}), duplicateSource: duplicateSource ?? null, compendiumSource: null};
  for (const [k, v] of Object.entries(changes ?? {})) data[k] = v && typeof v === 'object' && !Array.isArray(v) ? {...(data[k] ?? {}), ...v} : v;
  data.flags = {...(data.flags ?? {}), dnd5e: {...(data.flags?.dnd5e ?? {}), dependentOn: origin.concentration ?? undefined, scaling: origin.scaling, spellLevel: origin.level}};
  data.system = {...(data.system ?? {}), origin: {...(data.system?.origin ?? {}), [origin.activity ? 'activity' : 'item']: origin.activity ?? origin.item, effect: origin.concentration, message: origin.message, profile: origin.profile}};
  return data;
}
