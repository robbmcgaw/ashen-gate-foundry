/** Setup data: sides, per-creature parameters, rules toggles, and the reset plan. Pure functions. */
import {SIDE_KEYS, MAX_SIDES, DEFAULT_ROUND_CAP} from './constants.mjs';

export const TARGETS = Object.freeze({nearest: 'Nearest enemy', 'lowest-hp': 'Lowest HP', 'lowest-ac': 'Lowest AC', 'highest-threat': 'Most dangerous', 'focus-fire': 'Keep the same target'});
export const STANCES = Object.freeze({aggressive: 'Aggressive: move to attack', hold: 'Hold: stay put, act on what comes close'});
export const SPELLS = Object.freeze({conserve: 'Conserve: leveled spells only when much better', nova: 'Nova: best option every turn', never: 'Never use leveled spells'});
export const PREFER = Object.freeze({any: 'Whatever does the most damage', melee: 'Melee when possible', ranged: 'Ranged when possible'});

export const DEFAULT_PARAMS = Object.freeze({target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 35, fleeAt: 0, prefer: 'any'});
const ONE_OF = (v, map, fb) => (v in map ? v : fb);
const pct = (v, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : fb; };

/** A complete, valid parameter set from partial input. */
export function normalizeParams(raw = {}, base = DEFAULT_PARAMS) {
  return {
    target: ONE_OF(raw.target, TARGETS, base.target), stance: ONE_OF(raw.stance, STANCES, base.stance),
    spells: ONE_OF(raw.spells, SPELLS, base.spells), prefer: ONE_OF(raw.prefer, PREFER, base.prefer),
    healBelow: pct(raw.healBelow, base.healBelow), fleeAt: pct(raw.fleeAt, base.fleeAt)
  };
}

/** Side defaults overlaid with the token's own overrides (only keys it sets). */
export const effectiveParams = (sideParams, override) => normalizeParams(override ?? {}, normalizeParams(sideParams ?? {}));

export const DEFAULT_RULES = Object.freeze({fullStart: true, ambush: false, fledDefeated: true, roundCap: DEFAULT_ROUND_CAP, chatCards: false, pan: true, allowFlagWrites: false, avoidFriendlyFire: true, allyWeight: 1, allyMargin: 20, legendaryResistance: true});

const clampNum = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, n)) : fb; };
const sideName = i => `Side ${SIDE_KEYS[i].toUpperCase()}`;

/** Valid setup from saved or partial data; assignments are kept only for tokens that still exist. */
export function normalizeSetup(raw = {}, tokenIds = []) {
  const n = Math.min(MAX_SIDES, Math.max(2, Array.isArray(raw.sides) ? raw.sides.length : 2));
  const sides = Array.from({length: n}, (_, i) => {
    const s = raw.sides?.[i] ?? {};
    return {key: SIDE_KEYS[i], name: String(s.name || sideName(i)).slice(0, 40), params: normalizeParams(s.params ?? {})};
  });
  const ids = new Set(tokenIds);
  const assignments = {};
  for (const [id, a] of Object.entries(raw.assignments ?? {})) {
    if (!ids.has(id) || !sides.some(s => s.key === a?.side)) continue;
    assignments[id] = {side: a.side, override: a.override && typeof a.override === 'object' ? Object.fromEntries(Object.entries(normalizeParams(a.override, {})).filter(([k]) => k in a.override)) : null};
  }
  const r = raw.rules ?? {};
  const cap = Math.round(Number(r.roundCap));
  const rules = {
    fullStart: r.fullStart !== false, ambush: r.ambush === true, fledDefeated: r.fledDefeated !== false,
    roundCap: Number.isFinite(cap) && cap >= 1 ? Math.min(200, cap) : DEFAULT_ROUND_CAP, chatCards: r.chatCards === true, pan: r.pan !== false, allowFlagWrites: r.allowFlagWrites === true, avoidFriendlyFire: r.avoidFriendlyFire !== false,
    allyWeight: clampNum(r.allyWeight, 0, 5, 1), allyMargin: clampNum(r.allyMargin, 0, 500, 20), legendaryResistance: r.legendaryResistance !== false
  };
  return {sides, assignments, rules};
}

/** [{tokenId, side, params}] for assigned tokens, in side order. */
export function participants(setup) {
  const out = [];
  for (const side of setup.sides) {
    for (const [id, a] of Object.entries(setup.assignments)) if (a.side === side.key) out.push({tokenId: id, side: side.key, params: effectiveParams(side.params, a.override)});
  }
  return out;
}

/** Problems with a setup before a run: needs two sides with at least one creature each. */
export function setupProblems(setup) {
  const used = setup.sides.filter(s => Object.values(setup.assignments).some(a => a.side === s.key));
  return used.length < 2 ? ['Put at least one creature on each of two sides in Setup.'] : [];
}

/** Which tokens to delete and recreate to bring a sim scene back to its baseline. */
export function resetPlan({currentTokenIds = [], baseline = [], combatIds = [], messageIds = []}) {
  return {deleteTokenIds: [...currentTokenIds], createTokens: baseline.map(t => structuredClone(t)), deleteCombatIds: [...combatIds], deleteMessageIds: [...messageIds]};
}

/** Default side for a token disposition: friendly -> first side, hostile -> second. */
export const sideForDisposition = (d, sides) => (d === 1 ? sides[0]?.key : d === -1 ? sides[1]?.key : null) ?? null;
