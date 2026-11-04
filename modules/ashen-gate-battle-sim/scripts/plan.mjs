/** Setup data: sides, per-creature parameters, rules toggles, and the reset plan. Pure functions. */
import {SIDE_KEYS, MAX_SIDES, DEFAULT_ROUND_CAP} from './constants.mjs';
import {normalizeObjective, objectiveProblems} from './objectives.mjs';

export const TARGETS = Object.freeze({nearest: 'Nearest enemy', 'lowest-hp': 'Lowest HP', 'lowest-ac': 'Lowest AC', 'highest-threat': 'Most dangerous', 'focus-fire': 'Keep the same target'});
export const STANCES = Object.freeze({aggressive: 'Aggressive: move to attack', hold: 'Hold: stay put, act on what comes close'});
export const SPELLS = Object.freeze({conserve: 'Conserve: leveled spells only when much better', nova: 'Nova: best option every turn', never: 'Never use leveled spells'});
export const PREFER = Object.freeze({any: 'Whatever does the most damage', melee: 'Melee when possible', ranged: 'Ranged when possible'});

export const DOWNED = Object.freeze({never: 'Never attack downed creatures', 'nothing-else': 'Only when nothing else is in reach', always: 'Always, like any other target'});
export const DEFAULT_PARAMS = Object.freeze({target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 35, fleeAt: 0, prefer: 'any', attackDowned: 'nothing-else'});
const ONE_OF = (v, map, fb) => (v in map ? v : fb);
const pct = (v, fb) => { const n = Number(v); return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : fb; };

/** A complete, valid parameter set from partial input. */
export function normalizeParams(raw = {}, base = DEFAULT_PARAMS) {
  return {
    target: ONE_OF(raw.target, TARGETS, base.target), stance: ONE_OF(raw.stance, STANCES, base.stance),
    spells: ONE_OF(raw.spells, SPELLS, base.spells), prefer: ONE_OF(raw.prefer, PREFER, base.prefer), attackDowned: ONE_OF(raw.attackDowned, DOWNED, base.attackDowned),
    healBelow: pct(raw.healBelow, base.healBelow), fleeAt: pct(raw.fleeAt, base.fleeAt)
  };
}

/** Side defaults overlaid with the token's own overrides (only keys it sets). */
export const effectiveParams = (sideParams, override) => normalizeParams(override ?? {}, normalizeParams(sideParams ?? {}));

export const DEFAULT_RULES = Object.freeze({fullStart: true, fledDefeated: true, roundCap: DEFAULT_ROUND_CAP, chatCards: false, pan: true, allowFlagWrites: false, avoidFriendlyFire: true, neverDropAlly: true, allowDownedAllyHits: false, allyWeight: 1, allyMargin: 20, legendaryResistance: true, showBars: true, rescueHorizon: 2, legendaryMinPct: 50, aiSkipDying: true, aiFinishLow: true, aiStabilize: true, aiSelfHealFlee: true, aiHealerSafe: true, aiValueEffects: true, aiBreakConcentration: true, aiRescueSafe: true, aiUseEffects: true, aiUseReactions: true, aiValueSneak: true, aiUseExtraAction: true, aiUseBonusMove: true});

export const OUT = 'out';
/** Death saves at 0 HP per side: automatic (characters and important NPCs do), always, or never. */
export const DEATH_MODES = Object.freeze(['auto', 'always', 'never']);
export const DEATH_LABELS = Object.freeze({auto: 'Automatic: player characters make death saves, other NPCs die at 0 HP', always: 'Always: everyone on this side makes death saves', never: 'Never: everyone on this side dies at 0 HP'});
export const DEFAULT_DISPOSITIONS = Object.freeze({friendly: 'a', hostile: 'b', neutral: '', secret: ''});
const clampNum = (v, lo, hi, fb) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v !== null ? Math.min(hi, Math.max(lo, n)) : fb; };
const sideName = i => `Side ${SIDE_KEYS[i].toUpperCase()}`;

/** Valid setup from saved or partial data; assignments are kept only for tokens that still exist. */
export function normalizeSetup(raw = {}, tokenIds = []) {
  const n = Math.min(MAX_SIDES, Math.max(2, Array.isArray(raw.sides) ? raw.sides.length : 2));
  const sides = Array.from({length: n}, (_, i) => {
    const s = raw.sides?.[i] ?? {};
    // Surprised is per side. Setups saved before that had one switch, Rules -> Ambush, which made the second side surprised:
    // it maps to the same side. A saved per-side value always wins, so running this again changes nothing.
    const surprised = typeof s.surprised === 'boolean' ? s.surprised : (raw.rules?.ambush === true && i === 1);
    return {key: SIDE_KEYS[i], name: String(s.name || sideName(i)).slice(0, 40), params: normalizeParams(s.params ?? {}), deathSaves: DEATH_MODES.includes(s.deathSaves) ? s.deathSaves : 'auto', surprised,
      objective: normalizeObjective(s.objective ?? {}, tokenIds.length ? tokenIds : null)};
  });
  const ids = new Set(tokenIds);
  const assignments = {};
  for (const [id, a] of Object.entries(raw.assignments ?? {})) {
    const override = a?.override && typeof a.override === 'object' ? Object.fromEntries(Object.entries(normalizeParams(a.override, {})).filter(([k]) => k in a.override)) : null;
    const valid = sides.some(s => s.key === a?.side) || a?.side === OUT;
    // A per-creature entry is its side choice ('out' = sits out) and/or parameter overrides; '' follows the disposition.
    if (!ids.has(id) || !(valid || (a?.side === '' && override && Object.keys(override).length))) continue;
    assignments[id] = {side: valid ? a.side : '', override: override && Object.keys(override).length ? override : null};
  }
  // Setups saved before dispositions existed only ever put explicitly chosen tokens in the sim, so they keep doing that.
  const legacy = raw.dispositions === undefined && (raw.sides !== undefined || Object.keys(raw.assignments ?? {}).length > 0);
  const base = legacy ? {hostile: '', neutral: '', friendly: '', secret: ''} : DEFAULT_DISPOSITIONS;
  const dispositions = Object.fromEntries(Object.keys(DEFAULT_DISPOSITIONS).map(k => {
    const v = raw.dispositions?.[k] ?? base[k];
    return [k, sides.some(sd => sd.key === v) ? v : ''];
  }));
  const r = raw.rules ?? {};
  const cap = Math.round(Number(r.roundCap));
  const rules = {
    fullStart: r.fullStart !== false, fledDefeated: r.fledDefeated !== false,
    roundCap: Number.isFinite(cap) && cap >= 1 ? Math.min(200, cap) : DEFAULT_ROUND_CAP, chatCards: r.chatCards === true, pan: r.pan !== false, allowFlagWrites: r.allowFlagWrites === true, avoidFriendlyFire: r.avoidFriendlyFire !== false, neverDropAlly: r.neverDropAlly !== false, allowDownedAllyHits: r.allowDownedAllyHits === true,
    allyWeight: clampNum(r.allyWeight, 0, 5, 1), allyMargin: clampNum(r.allyMargin, 0, 500, 20), legendaryResistance: r.legendaryResistance !== false, showBars: r.showBars !== false, rescueHorizon: clampNum(r.rescueHorizon, 0, 6, 2), legendaryMinPct: clampNum(r.legendaryMinPct, 0, 100, 50),
    aiSkipDying: r.aiSkipDying !== false, aiFinishLow: r.aiFinishLow !== false, aiStabilize: r.aiStabilize !== false, aiSelfHealFlee: r.aiSelfHealFlee !== false, aiHealerSafe: r.aiHealerSafe !== false, aiValueEffects: r.aiValueEffects !== false, aiBreakConcentration: r.aiBreakConcentration !== false, aiRescueSafe: r.aiRescueSafe !== false, aiUseEffects: r.aiUseEffects !== false, aiUseReactions: r.aiUseReactions !== false, aiValueSneak: r.aiValueSneak !== false, aiUseExtraAction: r.aiUseExtraAction !== false, aiUseBonusMove: r.aiUseBonusMove !== false
  };
  return {sides, dispositions, assignments, rules};
}

/** Token disposition numbers (Foundry's CONST.TOKEN_DISPOSITIONS) and the keys the setup stores them under. */
export const DISPOSITION_KEYS = Object.freeze({'-1': 'hostile', 0: 'neutral', 1: 'friendly', '-2': 'secret'});
export const DISPOSITION_LABELS = Object.freeze({hostile: 'Hostile', neutral: 'Neutral', friendly: 'Friendly', secret: 'Secret'});

/** Which side a token fights for: its own choice, else its disposition's side. '' means it sits out. */
export function sideOf(setup, token) {
  const a = setup.assignments[token.id];
  if (a?.side === OUT) return '';
  if (a?.side) return a.side;
  return setup.dispositions[DISPOSITION_KEYS[token.disposition]] ?? '';
}

/** [{tokenId, side, params}] for tokens that fight, in side order. tokens: [{id, disposition}]. */
export function participants(setup, tokens = []) {
  const out = [];
  for (const side of setup.sides) {
    for (const t of tokens) if (sideOf(setup, t) === side.key) out.push({tokenId: t.id, side: side.key, deathSaves: side.deathSaves ?? 'auto', params: effectiveParams(side.params, setup.assignments[t.id]?.override)});
  }
  return out;
}

/** Problems with a setup before a run: needs at least two sides with a creature each, and every objective filled in. tokens: [{id, name?, disposition}]. */
export function setupProblems(setup, tokens = []) {
  const used = new Set(tokens.map(t => sideOf(setup, t)).filter(Boolean));
  const own = used.size < 2 ? ['Put at least one creature on each of two sides in Setup. Check the disposition table in Setup → Sides and the Side choice on the Creatures tab.'] : [];
  return [...own, ...objectiveProblems(setup, tokens.map(t => ({id: t.id, name: t.name ?? 'A token', side: sideOf(setup, t)}))).map(p => p.text)];
}

/** Which tokens to delete and recreate to bring a sim scene back to its baseline. */
export function resetPlan({currentTokenIds = [], baseline = [], combatIds = [], messageIds = []}) {
  return {deleteTokenIds: [...currentTokenIds], createTokens: baseline.map(t => structuredClone(t)), deleteCombatIds: [...combatIds], deleteMessageIds: [...messageIds]};
}
