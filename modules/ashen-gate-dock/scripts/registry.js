/**
 * The Dock's entry registry (contract ag-dock/1). Pure logic over an injected `game`: no DOM, no Foundry globals.
 *
 * A module registers entries describing what its dock button opens; the Dock names no module. Entries from the fallback table
 * (presets/ashen-fallback.js) stand in for an id nobody registered, and a real registration replaces one live.
 *
 * Gating (players): `gating:'player-access'` (the default, fail closed) shows the entry only when the owning module's public
 * `api.playerAccess` answers `ag-player-access/1`, is not GM-only and says access is on for this user (or the user is a Test
 * player, ag-test-players/1). The GM is never gated. An entry is unavailable while its module is inactive.
 */
import { ACCESS_CONTRACT, LOG } from './config.js';
import { isTestPlayer } from './ag-test-players.mjs';

export const CORE_MODULE = 'core';
export const PLACEMENTS = Object.freeze(['menu', 'button']);
export const AUDIENCES = Object.freeze(['gm', 'players', 'both']);
export const GATINGS = Object.freeze(['player-access', 'none']);
export const PROFILES = Object.freeze(['player', 'gm']);
export const DEFAULT_ICON = 'fa-solid fa-circle';
const ID = /^[a-z][a-z0-9-]{0,39}$/;
const ICON = /^fa-(solid|regular|brands|duotone) fa-[a-z0-9-]+$/;
const GROUP = /^[a-z][a-z0-9-]{0,23}$/;
const text = (value, max) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const num = (value, fallback) => Number.isFinite(value) ? value : fallback;

/** Validates a registration. Returns the frozen entry, or throws a TypeError naming the problem. Never half-registers. */
export function validateEntry(raw, source = 'registered') {
  if (!raw || typeof raw !== 'object') throw new TypeError('A dock entry must be an object.');
  if (typeof raw.id !== 'string' || !ID.test(raw.id)) throw new TypeError('A dock entry needs an id of lowercase letters, digits and hyphens.');
  const moduleId = text(raw.moduleId, 80);
  if (!moduleId) throw new TypeError(`Dock entry ${raw.id} needs a moduleId.`);
  const label = text(raw.label, 60);
  if (!label) throw new TypeError(`Dock entry ${raw.id} needs a label.`);
  if (typeof raw.open !== 'function') throw new TypeError(`Dock entry ${raw.id} needs an open() function.`);
  let toggle = null;
  if (raw.toggle !== undefined && raw.toggle !== null) {
    if (typeof raw.toggle.isOpen !== 'function' || typeof raw.toggle.close !== 'function') throw new TypeError(`Dock entry ${raw.id}: toggle needs isOpen() and close().`);
    toggle = Object.freeze({ isOpen: raw.toggle.isOpen, close: raw.toggle.close });
  }
  const placement = raw.placement ?? 'menu', audience = raw.audience ?? 'both', gating = raw.gating ?? 'player-access';
  if (!PLACEMENTS.includes(placement)) throw new TypeError(`Dock entry ${raw.id}: placement must be menu or button.`);
  if (!AUDIENCES.includes(audience)) throw new TypeError(`Dock entry ${raw.id}: audience must be gm, players or both.`);
  if (!GATINGS.includes(gating)) throw new TypeError(`Dock entry ${raw.id}: gating must be player-access or none.`);
  const group = typeof raw.group === 'string' && GROUP.test(raw.group) ? raw.group : 'more';
  const order = num(raw.order, 100);
  const needs = source === 'fallback' && typeof raw.needs === 'function' ? raw.needs : null;
  return Object.freeze({
    id: raw.id, moduleId, label, icon: typeof raw.icon === 'string' && ICON.test(raw.icon) ? raw.icon : DEFAULT_ICON,
    tooltip: text(raw.tooltip, 200) || label, group, placement, audience, gating, order, gmOrder: num(raw.gmOrder, order),
    open: raw.open, toggle, needs, source
  });
}

/** Does this user pass the module's Player Access answer? Missing or invalid answers mean no. */
export async function playerMayOpen(api, user = globalThis.game?.user, g = globalThis.game) {
  const access = api?.playerAccess;
  if (access?.contract !== ACCESS_CONTRACT || typeof access.getState !== 'function') return false;
  const state = await access.getState();
  return state?.contract === ACCESS_CONTRACT && state.audience !== 'gm-only' && (state.playerAccessEnabled === true || isTestPlayer(user, g));
}

const shown = (entry, profile) => entry.audience === 'both' || entry.audience === (profile === 'gm' ? 'gm' : 'players');

/** The public, copy-safe description of an entry (no functions). */
export const describe = (entry, extra = {}) => ({
  id: entry.id, moduleId: entry.moduleId, label: entry.label, icon: entry.icon, tooltip: entry.tooltip, group: entry.group,
  placement: entry.placement, audience: entry.audience, gating: entry.gating, order: entry.order, gmOrder: entry.gmOrder, source: entry.source, ...extra
});

/**
 * game: { modules, user } read live. Nothing is cached; every read is try/caught so a bad module cannot break the dock.
 */
export function createRegistry({ game, warn = (...a) => console.warn(LOG, ...a), fallback = [] } = {}) {
  const registered = new Map();
  const fallbackById = new Map();
  const listeners = new Set();
  for (const raw of fallback) { try { const e = validateEntry(raw, 'fallback'); fallbackById.set(e.id, e); } catch (error) { warn('Fallback entry skipped', error); } }
  const emit = () => { for (const fn of [...listeners]) { try { fn(); } catch (error) { warn('A dock listener failed', error); } } };

  function register(raw) {
    let entry;
    try { entry = validateEntry(raw); } catch (error) { warn('Dock entry refused', error?.message ?? error); throw error; }
    registered.set(entry.id, entry);
    emit();
    return entry.id;
  }
  function unregister(id) {
    const had = registered.delete(id);
    if (had) emit();
    return had;
  }
  /** id -> the entry in force: a registration beats the fallback table. */
  function resolved() {
    const out = new Map(fallbackById);
    for (const [id, entry] of registered) out.set(id, entry);
    return out;
  }
  const entries = profile => [...resolved().values()].filter(e => shown(e, profile));
  const byId = id => resolved().get(id) ?? null;

  /** The GM's availability needs no Player Access answer, so it is synchronous: {ok, waiting, reason}. The GM is never gated. */
  function gmAvailability(entry) {
    try {
      if (entry.moduleId === CORE_MODULE) return { ok: true, waiting: false, reason: '' };
      const mod = game?.modules?.get?.(entry.moduleId);
      if (!mod?.active) return { ok: false, waiting: false, reason: 'module-inactive' };
      const api = mod.api;
      if (entry.needs && !api) return { ok: false, waiting: true, reason: 'api-not-ready' };
      if (entry.needs && !entry.needs(api)) return { ok: false, waiting: false, reason: 'unsupported' };
      return { ok: true, waiting: false, reason: '' };
    } catch (error) {
      warn(`${entry.id} not offered`, error);
      return { ok: false, waiting: false, reason: 'error' };
    }
  }

  /** Availability of one entry for this user right now: {ok, waiting, reason}. */
  async function availability(entry, { isGM = Boolean(game?.user?.isGM) } = {}) {
    try {
      const base = gmAvailability(entry);
      if (!base.ok || isGM) return base;
      const api = game?.modules?.get?.(entry.moduleId)?.api;
      if (entry.moduleId !== CORE_MODULE && entry.gating === 'player-access') {
        if (!api) return { ok: false, waiting: true, reason: 'api-not-ready' };
        if (!(await playerMayOpen(api, game?.user, game))) return { ok: false, waiting: false, reason: 'player-access-off' };
      }
      return base;
    } catch (error) {
      warn(`${entry.id} not offered`, error);
      return { ok: false, waiting: false, reason: 'error' };
    }
  }

  /** Every entry of a profile with its availability: { rows: [{entry, ok, reason}], waiting }. Never throws. */
  async function evaluate({ profile, isGM = Boolean(game?.user?.isGM) }) {
    const rows = [];
    let waiting = false;
    for (const entry of entries(profile).sort((a, b) => (profile === 'gm' ? a.gmOrder - b.gmOrder : a.order - b.order))) {
      const got = await availability(entry, { isGM });
      if (got.waiting) waiting = true;
      rows.push({ entry, ok: got.ok, reason: got.reason });
    }
    return { rows, waiting };
  }

  /** The public list. A player gets the player profile, available entries only; the GM gets either profile with unavailable ones and why. */
  async function list({ profile } = {}) {
    const isGM = Boolean(game?.user?.isGM);
    const want = isGM ? (profile === 'gm' ? 'gm' : 'player') : 'player';
    const { rows } = await evaluate({ profile: want, isGM });
    return rows.filter(r => isGM || r.ok).map(r => describe(r.entry, isGM ? { available: r.ok, reason: r.reason } : {}));
  }

  function onChange(fn) {
    if (typeof fn !== 'function') throw new TypeError('onChange needs a function.');
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }

  return { register, unregister, resolved, entries, byId, availability, gmAvailability, evaluate, list, onChange, emit };
}
