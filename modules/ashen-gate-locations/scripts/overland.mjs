/**
 * Travel (0.37.0 as "overland travel"; player-facing Travel tab and Journal since 0.39.0). The party shares a few actions a day (Travel, Scout, Explore);
 * the GM adjudicates the rest at the table. This file is the state and the service behind the Travel tab and api.overland (the internal names
 * `overland` and `ag-overland/1` stay for compatibility). No Foundry globals: main.mjs supplies them. Nothing here rolls.
 *
 * The state is stored in TWO places, because world settings are readable by every client:
 *  - PUBLIC (the `overland` world setting): {day, used, total, requests, journal}. Players may read all of it.
 *  - SECRET (the GM Data Journal's `overland` flag, GM only): {mounted, announce, conditions}. Never in the world setting.
 * A world saved before 0.39.0 holds the secret keys (and a short `log`) in the public setting; planMigration() moves them.
 */
import {CONDITION_IDS, OVERLAND_CONDITIONS, normalizeConditions, stepsRemaining, effectiveLocationConditions} from './overland-conditions.mjs';
import {blockModifiers, combine, SCOUT_LADDER, MODIFIER_SCOPE, TERRAINS, TARGETS} from './travel-modifiers.mjs';
import {ACTION_LABEL, actionCost, calculateAction, cleanOverride} from './overland-preview.mjs';
import {DEFAULT_UNIDENTIFIED_LABEL, PIN_KEY, QUEST_ID} from './model.mjs';

export const NOT_LISTED = "That place isn't on the Travel list.";
export const NOT_A_TARGET = "That isn't something the party can scout for.";
/** F11: a quest objective as a Scout target: `q:<quest id>:<objective key>`. Quest Log's own ids, already in the player's Quest Log; never shown. */
const QUEST_TARGET = /^q:((?:QUEST|ORDER|CONTRACT)-[A-Z0-9]+(?:-[A-Z0-9]+)*):([A-Za-z0-9_-]{1,40})$/;
/**
 * F11: the quest objectives a Scout may aim at, from Quest Log's public views (api.listVisible(), feature-detected by the caller). Only PARTY quests
 * (every player can read them, and the Journal is public), only quests still open, only objectives Quest Log shows and not yet done or failed.
 * Returns [{key, name}] with name "<quest>: <objective>", sorted.
 */
export function questTargets(views) {
  const out = [];
  for (const v of Array.isArray(views) ? views : []) {
    if (!v || v.scope !== 'party' || !QUEST_ID.test(v.id ?? '') || ['Completed', 'Failed', 'Hidden'].includes(v.status)) continue;
    for (const o of Array.isArray(v.objectives) ? v.objectives : []) {
      if (!o || o.complete || o.failed || !/^[A-Za-z0-9_-]{1,40}$/.test(o.key ?? '')) continue;
      const name = [short(v.name, 60), short(o.goal, 80)].filter(Boolean).join(': ');
      if (name) out.push({key: `q:${v.id}:${o.key}`, name: name.slice(0, 120)});
    }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
export const isTargetKey = k => typeof k === 'string' && (TRAVEL_KEY.test(k) || LOC_ID.test(k) || QUEST_TARGET.test(k));
export const OVERLAND_CONTRACT = 'ag-overland/1';
export const BASE_ACTIONS = 3;
export const JOURNAL_MAX = 400;
export const TEXT_MAX = 2000;
export const REQUESTS_MAX = 12;
export const ACTIONS = Object.freeze({travel: 'Travel', scout: 'Scout', explore: 'Explore'});
/** The keys that used to live in the public setting and are now GM only. */
export const SECRET_KEYS = Object.freeze(['mounted', 'announce', 'conditions']);
export const COST_MAX = 5;
const MOVES_MAX = 20;
const TERRAIN_NAME = Object.freeze({'difficult-terrain': 'Difficult terrain', marsh: 'Marsh', forest: 'Forest', hills: 'Hills', grassland: 'Grassland', road: 'Road'});
export const RUMOR_DEFAULT = 'Rumored place';
export const TRAVEL_LIST_MAX = 400;
const TRAVEL_KEY = /^tk[a-z0-9]{8,24}$/;
/** F15: the id a player's request carries (the socket's requestId). */
const REQUEST_ID = /^[A-Za-z0-9_-]{1,64}$/;
const LOC_ID = /^LOC-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const TERRAIN_BY_TYPE = Object.freeze({'difficult terrain': 'difficult-terrain', marsh: 'marsh', forest: 'forest', hills: 'hills', grassland: 'grassland', road: 'road'});
const whole = (v, min, max) => Number.isSafeInteger(v) && v >= min ? Math.min(v, max) : min;
const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const short = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const body = v => typeof v === 'string' ? v.replace(/\r\n?/g, '\n').trim().slice(0, TEXT_MAX) : '';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const newEntryId = () => `j${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** The PUBLIC part, whatever is in the world setting: {day, used, total, requests: [{userId, name, action}], journal: [{id, day, kind, text, by}]}. Unknown and legacy keys are dropped. */
export function normalizePublic(raw) {
  const r = obj(raw), seenUsers = new Set(), seenIds = new Set();
  const requests = (Array.isArray(r.requests) ? r.requests : []).filter(q => q && typeof q.userId === 'string' && q.userId && q.userId.length <= 64 && ACTIONS[q.action] && !seenUsers.has(q.userId) && seenUsers.add(q.userId))
    .map(q => ({userId: q.userId, name: short(q.name, 60), action: q.action, ...(REQUEST_ID.test(q.rid ?? '') ? {rid: q.rid} : {}),
      ...(q.action === 'scout' && short(q.targetName, 120) ? {targetName: short(q.targetName, 120)} : {})})).slice(0, REQUESTS_MAX);
  const journal = (Array.isArray(r.journal) ? r.journal : []).filter(e => e && typeof e.id === 'string' && e.id && e.id.length <= 64 && ACTIONS[e.kind] && Number.isSafeInteger(e.day) && e.day >= 1 && !seenIds.has(e.id) && seenIds.add(e.id))
    .map(e => ({id: e.id, day: e.day, kind: e.kind, text: body(e.text), by: short(e.by, 60) || null,
      ...(Number.isSafeInteger(e.cost) && e.cost >= 0 && e.cost <= COST_MAX ? {cost: e.cost} : {}), ...(short(e.area, 80) ? {area: short(e.area, 80)} : {}), ...entryExtras(e)})).slice(-JOURNAL_MAX);
  return {day: whole(r.day, 1, 99999), used: whole(r.used, 0, 99), total: whole(r.total, BASE_ACTIONS, BASE_ACTIONS + 2), requests, journal, area: short(r.area, 80),
    // F9: false only while the GM drafts today's conditions (before Start the day). A world saved before has no key: it counts as started.
    started: r.started !== false,
    pathfinder: short(r.pathfinder, 64), destination: short(r.destination, 80), proposalBy: short(r.proposalBy, 64), mods: normalizePubMods(r.mods),
    ...(Array.isArray(r.travelPlaces) ? {travelPlaces: normalizeTravelPlaces(r.travelPlaces)} : {}), ...(TRAVEL_KEY.test(r.destKey ?? '') ? {destKey: r.destKey} : {}),
    ...(DEST_TERRAINS.includes(r.destTerrain) ? {destTerrain: r.destTerrain} : {}),
    ...(r.proposalBy && (TRAVEL_KEY.test(r.proposalKey ?? '') || PIN_KEY.test(r.proposalKey ?? '')) ? {proposalKey: r.proposalKey} : {})};
}
/**
 * F10/F11: what else a journal card may say, all of it written for players: `target` (F11, the Scout's "Looking for" as players see it) and
 * `encounter` / `encounterText` (F10: the GM ticked "Record an encounter"; the text only if the GM typed it). Never a roll result or a table.
 */
const entryExtras = e => ({...(e.kind === 'scout' && short(e.target, 120) ? {target: short(e.target, 120)} : {}),
  ...(e.encounter === true ? {encounter: true, ...(body(e.encounterText) ? {encounterText: body(e.encounterText)} : {})} : {})});
/** F3: the destination's terrain as players may read it: a terrain id, 'none' (a place they can see with no terrain type), or absent (not known to players). */
const DEST_TERRAINS = Object.freeze([...TERRAINS, 'none']);
/**
 * F3: what an action will cost, worked out on a PLAYER's client from the public copy alone (the levels in play and the party's totals), with the same rule
 * as the GM calculator (actionCost). `destTerrain`: a terrain id, 'none', or undefined when players cannot see the destination's terrain; then the
 * party's terrain efficiency is left out and `mayBeLess` says the GM's figure may be lower. Returns {cost, causes, protectedBy, efficiencyUsed, mayBeLess}.
 */
export function playerCost(action, mods, destTerrain) {
  const m = normalizePubMods(mods), eff = m.party.efficiency, known = DEST_TERRAINS.includes(destTerrain);
  const efficiency = action === 'travel' ? (known && destTerrain !== 'none' ? eff[destTerrain] ?? eff['*'] ?? 0 : eff['*'] ?? 0) : 0;
  const c = actionCost(action, m.conditions, {mitigation: m.party.mitigation, efficiency});
  const terrainOnly = Object.entries(eff).some(([t, v]) => t !== '*' && v > (eff['*'] ?? 0));
  return {...c, mayBeLess: action === 'travel' && !known && c.cost > 1 && terrainOnly};
}
/**
 * 0.50.0: the Travel list as players may read it (null = no list, the old behaviour). Entries are {key: opaque 'tk...', views: [pin keys of the place's player views]} for a place
 * that is revealed or unidentified (the player's own views decide whether and how it shows), or {key, rumor: label} for a hidden place. Never a LOC id or a real name.
 */
export function normalizeTravelPlaces(raw) {
  if (!Array.isArray(raw)) return null;
  const seen = new Set();
  return raw.filter(e => e && typeof e.key === 'string' && TRAVEL_KEY.test(e.key) && !seen.has(e.key) && seen.add(e.key)).slice(0, TRAVEL_LIST_MAX).map(e => {
    const views = (Array.isArray(e.views) ? e.views : []).filter(k => typeof k === 'string' && PIN_KEY.test(k)).slice(0, 2);
    return views.length ? {key: e.key, views} : {key: e.key, rumor: short(e.rumor, 80) || RUMOR_DEFAULT};
  });
}
/** The GM-only list: [{id, key, rumor}] from ids or {id, rumor?} items; the first of a repeated id wins. `key` is kept when valid (the caller gives new entries one). */
export function normalizeTravelList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set(), out = [];
  for (const it of raw) {
    const o = typeof it === 'string' ? {id: it} : obj(it);
    if (typeof o.id !== 'string' || !LOC_ID.test(o.id) || seen.has(o.id)) continue;
    seen.add(o.id);
    out.push({id: o.id, key: TRAVEL_KEY.test(o.key ?? '') ? o.key : '', rumor: short(o.rumor, 80)});
  }
  return out.slice(0, TRAVEL_LIST_MAX);
}
export const newTravelKey = () => `tk${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}${Date.now().toString(36).slice(-4)}`;
/**
 * 0.49.0: what players may read about the party's modifiers, written by the GM's client into the public setting: the conditions in play ({id: 1..3}, the GM's manual
 * levers) and the party's own totals. Totals only: never item names, characters, sources, guidance or the Mounted switch.
 */
export function normalizePubMods(raw) {
  const r = obj(raw), c = obj(r.conditions), p = obj(r.party);
  const conditions = Object.fromEntries(CONDITION_IDS.filter(id => Number.isSafeInteger(c[id]) && c[id] > 0).map(id => [id, Math.min(3, c[id])]));
  const n = (v, max) => Number.isSafeInteger(v) && v > 0 ? Math.min(v, max) : 0;
  const efficiency = Object.fromEntries([...TERRAINS, '*'].filter(t => n(obj(p.efficiency)[t], 2)).map(t => [t, n(obj(p.efficiency)[t], 2)]));
  const mitigation = Object.fromEntries(CONDITION_IDS.filter(id => n(obj(p.mitigation)[id], 3)).map(id => [id, n(obj(p.mitigation)[id], 3)]));
  return {conditions, party: {actions: n(p.actions, 2), explore: n(p.explore, 2), scout: n(p.scout, 2), efficiency, mitigation}};
}
/** The party totals worth publishing, from combine()'s result. */
export function pubPartyOf(mods) {
  const rows = Array.isArray(mods?.rows) ? mods.rows : [];
  const efficiency = {}, mitigation = {};
  for (const r of rows) {
    if (r.target === 'travel.efficiency' && r.total > 0) efficiency[r.terrain || '*'] = r.total;
    if (r.target === 'condition.mitigation' && r.condition && r.total > 0) mitigation[r.condition] = r.total;
  }
  return {actions: mods?.bonus?.actions ?? 0, explore: mods?.bonus?.explore ?? 0, scout: mods?.bonus?.scout ?? 0, efficiency, mitigation};
}
/**
 * The Modifiers card's data, for the GM and for players alike: built from NAMED fields only (levels and totals), so nothing else can ride along.
 * levels: {id: 0..3}; party: normalizePubMods().party. Returns {conditions: [{id, label, meaning, level, mitigation, remaining}] (in play only, unless `all`),
 * bonuses: [{id, label, value, unit}]}.
 */
export function modifiersView(levels, party, {all = false} = {}) {
  const lv = normalizeConditions(levels), p = obj(party), mit = obj(p.mitigation);
  const conditions = OVERLAND_CONDITIONS.filter(c => all || lv[c.id] > 0).map(c => {
    const m = Number.isSafeInteger(mit[c.id]) ? Math.min(3, mit[c.id]) : 0;
    return {id: c.id, label: c.label, meaning: c.hits, level: lv[c.id], mitigation: m, remaining: stepsRemaining(lv[c.id], m)};
  });
  const bonuses = [];
  // F5: "+1 step", "+2 steps".
  const n = (v, one, many) => (v === 1 ? one : many);
  if (p.actions > 0) bonuses.push({id: 'actions', label: TARGETS['travel.actions'].label, value: p.actions, unit: 'a day'});
  if (p.explore > 0) bonuses.push({id: 'explore', label: TARGETS['explore.range'].label, value: p.explore, unit: n(p.explore, 'extra ring of tiles', 'extra rings of tiles')});
  if (p.scout > 0) bonuses.push({id: 'scout', label: TARGETS['scout.precision'].label, value: p.scout, unit: n(p.scout, 'step', 'steps')});
  for (const [t, v] of Object.entries(obj(p.efficiency))) if (v > 0) bonuses.push({id: `efficiency:${t}`, label: `${TARGETS['travel.efficiency'].label}: ${t === '*' ? 'any terrain' : TERRAIN_NAME[t] ?? t}`, value: v, unit: n(v, 'step of terrain cost removed', 'steps of terrain cost removed')});
  for (const c of OVERLAND_CONDITIONS) if (mit[c.id] > 0) { const m = Math.min(3, mit[c.id]); bonuses.push({id: `mitigation:${c.id}`, label: `${c.label} mitigation`, value: m, unit: n(m, 'step reduced', 'steps reduced')}); }
  return {conditions, bonuses};
}
const areaRefOf = v => { const o = obj(v); return LOC_ID.test(o.id ?? '') ? {id: o.id, name: short(o.name, 120)} : null; };
/** 0.49.0: the day's destination: a Location or Region ({id, name}) or the "Other area" marker ({id: '', name: 'Other area'}). */
const destRefOf = v => { const o = obj(v); return o.id === '' && o.name === 'Other area' ? {id: '', name: 'Other area'} : areaRefOf(v); };
const proposalOf = v => { const o = obj(v); return typeof o.userId === 'string' && o.userId && LOC_ID.test(o.locId ?? '') ? {userId: o.userId.slice(0, 64), name: short(o.name, 60), locId: o.locId, locName: short(o.locName, 120), shownAs: short(o.shownAs, 80)} : null; };
/** The SECRET part: {mounted, announce, conditions: {id: 0..3} (daily, all areas), areaConditions: {LOC id: {id: 1..3}} (daily, one area), areaRef: {id, name} | null (the party's current area), moves: [{entryId, prevRef}] (for Undo)}. */
export function normalizeSecret(raw) {
  const r = obj(raw), areaConditions = {};
  for (const [id, set] of Object.entries(obj(r.areaConditions))) {
    if (!LOC_ID.test(id)) continue;
    const c = Object.fromEntries(Object.entries(normalizeConditions(set)).filter(([, v]) => v > 0));
    if (Object.keys(c).length) areaConditions[id] = c;
  }
  const moves = (Array.isArray(r.moves) ? r.moves : []).filter(m => m && typeof m.entryId === 'string').map(m => ({entryId: m.entryId.slice(0, 64), prevRef: areaRefOf(m.prevRef)})).slice(-MOVES_MAX);
  return {mounted: r.mounted === true, announce: r.announce === true, conditions: normalizeConditions(r.conditions), areaConditions, areaRef: areaRefOf(r.areaRef), moves,
    // F9: has the GM started the day? Until then the levers are a GM-only draft. No key (a world saved before) = started.
    started: r.started !== false,
    destRef: destRefOf(r.destRef), proposal: proposalOf(r.proposal), askTargets: askTargetsOf(r.askTargets), tableRoles: tableRolesOf(r.tableRoles), weather: weatherOf(r.weather),
    ...(r.travelOn === true ? {travelOn: true, travelList: normalizeTravelList(r.travelList)} : {})};
}
export const TABLE_ROLES = Object.freeze({encounter: 'Encounter table', weather: 'Weather table'});
/**
 * F9/F10, GM only: which of a place's linked Roll Tables Travel uses, [{placeId, role: 'encounter' | 'weather', tableId}] (tableId: the place's own
 * Roll Tables entry id). The data has no such convention, so the GM picks (Travel > Settings). Weather is for Regions only. A list (the flag merges objects).
 */
function tableRolesOf(raw) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).map(obj).filter(o => LOC_ID.test(o.placeId ?? '') && TABLE_ROLES[o.role] && typeof o.tableId === 'string' && o.tableId && o.tableId.length <= 40
    && !seen.has(`${o.placeId}:${o.role}`) && seen.add(`${o.placeId}:${o.role}`)).map(o => ({placeId: o.placeId, role: o.role, tableId: o.tableId})).slice(0, TRAVEL_LIST_MAX);
}
/** F9, GM only: today's weather roll, shown in the draft and never applied to the levers: {day, table, place, results: [text]} or null. */
function weatherOf(raw) {
  const o = obj(raw);
  if (!Number.isSafeInteger(o.day) || o.day < 1) return null;
  return {day: o.day, table: short(o.table, 120), place: short(o.place, 120), results: (Array.isArray(o.results) ? o.results : []).map(x => short(x, 500)).filter(Boolean).slice(0, 10)};
}
/**
 * F11, GM only: the target each waiting Scout request named, [{userId, rid, key}] (the key as the GM resolves it: a Travel list key, a LOC id or a quest key).
 * A list, not an object keyed by user: the GM Data Journal's flag merges objects on update, so a removed key would come back.
 */
function askTargetsOf(raw) {
  const seen = new Set();
  return (Array.isArray(raw) ? raw : []).map(obj).filter(o => typeof o.userId === 'string' && o.userId && o.userId.length <= 64 && isTargetKey(o.key) && !seen.has(o.userId) && seen.add(o.userId))
    .map(o => ({userId: o.userId, rid: typeof o.rid === 'string' ? o.rid.slice(0, 64) : '', key: o.key})).slice(0, REQUESTS_MAX);
}
const hasSecret = raw => Object.keys(obj(raw)).length > 0;
/** The whole working state: the public setting plus the GM-only store. A world not yet migrated still has the secret keys in the public setting; they are read from there until planMigration moves them. */
export function joinState(publicRaw, secretRaw) {
  return {travelPlaces: null, destKey: '', travelOn: false, travelList: [], ...normalizePublic(publicRaw), ...normalizeSecret(hasSecret(secretRaw) ? secretRaw : publicRaw)};
}
export const splitState = state => ({
  public: {day: state.day, used: state.used, total: state.total, requests: state.requests.map(q => ({...q})), journal: state.journal.map(e => ({...e})), area: state.area ?? '', started: state.started !== false,
    pathfinder: state.pathfinder ?? '', destination: state.destination ?? '', proposalBy: state.proposal?.userId ?? '', mods: structuredClone(state.mods ?? normalizePubMods(null)),
    ...(state.travelPlaces ? {travelPlaces: state.travelPlaces} : {}), ...(state.destKey ? {destKey: state.destKey} : {}), ...(state.destTerrain ? {destTerrain: state.destTerrain} : {}),
    ...(state.proposal && state.proposalKey ? {proposalKey: state.proposalKey} : {})},
  secret: {mounted: state.mounted, announce: state.announce, started: state.started !== false, conditions: {...state.conditions}, areaConditions: structuredClone(state.areaConditions ?? {}),
    areaRef: state.areaRef ? {...state.areaRef} : null, destRef: state.destRef ? {...state.destRef} : null, proposal: state.proposal ? {...state.proposal} : null,
    // Always written, also when off: the GM Data Journal's flag is MERGED on update (as Foundry does), so a key left out would keep its old value and the list could never be turned off.
    // F11: only targets of Scout requests still waiting (same request id) are kept. Always written (the flag merges on update): a dropped target must not come back.
    askTargets: (state.askTargets ?? []).filter(t => state.requests.some(q => q.userId === t.userId && q.action === 'scout' && (q.rid ?? '') === (t.rid ?? ''))).map(t => ({...t})),
    tableRoles: (state.tableRoles ?? []).map(t => ({...t})), weather: state.weather ? structuredClone(state.weather) : null,
    travelOn: state.travelOn === true, travelList: state.travelOn === true ? (state.travelList ?? []).map(e => ({...e})) : [], moves: (state.moves ?? []).map(m => ({entryId: m.entryId, prevRef: m.prevRef ? {...m.prevRef} : null}))}
});

/**
 * Re-runnable migration planner (0.39.0). From the public setting it takes the secret keys (mounted, announce, conditions) into the GM-only store
 * (an existing GM-only store wins) and turns the old short `log` into journal cards (ids `old-<n>`, so running it twice adds nothing).
 * Returns {changed, public, secret}; `public` has none of the old keys.
 */
export function planMigration(publicRaw, secretRaw) {
  const r = obj(publicRaw);
  const changed = SECRET_KEYS.some(k => k in r) || 'log' in r;
  const pub = normalizePublic(publicRaw);
  if ('log' in r) {
    const old = (Array.isArray(r.log) ? r.log : []).filter(e => e && ACTIONS[e.kind] && Number.isSafeInteger(e.day) && e.day >= 1)
      .map((e, i) => ({id: `old-${i + 1}`, day: e.day, kind: e.kind, text: '', by: null}));
    const have = new Set(pub.journal.map(e => e.id));
    pub.journal = [...old.filter(e => !have.has(e.id)), ...pub.journal].slice(-JOURNAL_MAX);
  }
  return {changed, public: pub, secret: normalizeSecret(hasSecret(secretRaw) ? secretRaw : r)};
}

/**
 * F14: the player-safe chat card for one action, from its journal card only: {kind, label, day, area, cost, left, total, text, by, target?, encounter?, encounterText?}.
 * No GM-only field can reach it: every value is one the public Journal already shows.
 */
export function chatCardOf(entry, {kind, cost, left, total}) {
  const e = obj(entry), k = ACTIONS[e.kind] ? e.kind : kind;
  return {kind: k, label: ACTIONS[k], day: Number.isSafeInteger(e.day) ? e.day : null, area: short(e.area, 80), cost: Number.isSafeInteger(e.cost) ? e.cost : cost, left, total,
    text: body(e.text), by: short(e.by, 60), ...(short(e.target, 120) ? {target: short(e.target, 120)} : {}),
    ...(e.encounter === true ? {encounter: true, encounterText: body(e.encounterText)} : {})};
}
export const totalActions = bonus => BASE_ACTIONS + whole(bonus, 0, 2);
export const actionsLeft = (state, bonus) => Math.max(0, totalActions(bonus) - state.used);
export const logLine = e => `Day ${e.day}: ${ACTIONS[e.kind]}`;

/** Spends one action and adds a journal card for it. Throws when none are left (the GM can start a New day, or adjudicate a bonus action at the table). */
export function spend(state, kind, bonus, {text = '', by = null, id = newEntryId(), cost = null, area = '', target = '', encounter = false, encounterText = ''} = {}) {
  if (!ACTIONS[kind]) throw new Error(`Unknown action "${kind}". Use one of: ${Object.keys(ACTIONS).join(', ')}.`);
  const n = cost === null ? 1 : cost;
  if (!Number.isSafeInteger(n) || n < 0 || n > COST_MAX) throw new Error(`The cost is a whole number from 0 to ${COST_MAX}.`);
  if (actionsLeft(state, bonus) < n) throw new Error('No actions left today. Start a New day when the party has rested.');
  const entry = {id, day: state.day, kind, text: body(text), by: short(by, 60) || null, ...(cost === null ? {} : {cost: n}), ...(short(area, 80) ? {area: short(area, 80)} : {}),
    ...entryExtras({kind, target, encounter, encounterText})};
  return {...state, used: state.used + n, journal: [...state.journal, entry].slice(-JOURNAL_MAX)};
}
/** Takes back the latest journal card from today and gives its action back. Throws when there is none. */
export function undo(state) {
  const last = state.journal.at(-1);
  const cost = last?.cost ?? 1;
  if (!last || last.day !== state.day || state.used < cost) throw new Error('Nothing to undo today.');
  const move = (state.moves ?? []).find(m => m.entryId === last.id);
  return {...state, used: state.used - cost, journal: state.journal.slice(0, -1),
    ...(move ? {areaRef: move.prevRef, moves: state.moves.filter(m => m !== move)} : {})};
}
/**
 * A new day gives the actions back, adds one to the day, clears the DAILY conditions (all areas and per area) back to 0 and (F6) drops the waiting requests:
 * a request is about today's actions. F9: the new day starts as a draft (the GM sets the levers privately, then Start the day). Persistent conditions on Locations and Regions are untouched; the journal and the Pathfinder stay.
 */
export const newDay = state => ({...state, day: state.day + 1, used: 0, conditions: normalizeConditions(null), areaConditions: {}, moves: [], destRef: null, destination: '', proposal: null, requests: [], started: false, weather: null});
/**
 * Testing aid (0.40.1): sets the day number (a whole number from 1; anything else reads as 1) and, per option, restores today's actions (`clearUsed`),
 * empties the journal (`clearJournal`), drops the waiting requests (`clearRequests`) and clears the daily condition overlay, all areas and per area (`clearDaily`).
 * Defaults: clearUsed and clearDaily on, the other two off. The party's current area, mounted, announce and every Location or Region record stay as they are.
 */
export function resetDay(state, {day = 1, clearJournal = false, clearUsed = true, clearRequests = false, clearDaily = true} = {}) {
  const n = typeof day === 'number' || (typeof day === 'string' && day.trim() !== '') ? Math.trunc(Number(day)) : 1;
  const next = {...state, day: Number.isFinite(n) ? whole(n, 1, 99999) : 1};
  if (clearUsed) next.used = 0;
  if (clearJournal) { next.journal = []; next.moves = []; }
  if (clearRequests) next.requests = [];
  if (clearDaily) { next.conditions = normalizeConditions(null); next.areaConditions = {}; next.destRef = null; next.destination = ''; next.proposal = null; next.weather = null; }
  return next;
}
/** Sets one DAILY condition (one of the six) to severity 0 to 3, for all areas (default) or for one area (`scope: 'area'` with `areaId`). */
export function setCondition(state, id, severity, {scope = 'all', areaId = ''} = {}) {
  if (!CONDITION_IDS.includes(id)) throw new Error(`Unknown condition "${id}". Use one of: ${CONDITION_IDS.join(', ')}.`);
  if (!Number.isSafeInteger(severity) || severity < 0 || severity > 3) throw new Error('Severity is a whole number from 0 to 3.');
  if (scope === 'area') throw new Error('Conditions for one area were retired in 0.49.0. Set the condition for the whole day.');
  return {...state, conditions: {...state.conditions, [id]: severity}};
}
export const NOT_STARTED = "Your GM hasn't started the day yet.";
export const onlyMessage = name => `Only ${name || 'the Pathfinder'} can ask.`;
/** One waiting request per user: a second one from the same user replaces the first. F15: `opts.rid` is the request's id; F11: `opts.targetName` the Scout's masked "Looking for". */
export function addRequest(state, user, action, opts = {}) {
  if (!ACTIONS[action]) throw new Error(`Unknown action "${action}". Use one of: ${Object.keys(ACTIONS).join(', ')}.`);
  if (!user?.id || user.isGM) throw new Error('Only players can ask for an action.');
  if (state.started === false) throw new Error(NOT_STARTED);
  if (state.used >= state.total) throw new Error('No actions left today.');
  if (state.pathfinder && state.pathfinder !== user.id) throw new Error(onlyMessage(state.pathfinderName));
  const others = state.requests.filter(q => q.userId !== user.id);
  const rid = REQUEST_ID.test(opts?.rid ?? '') ? opts.rid : '', targetName = action === 'scout' ? short(opts?.targetName, 120) : '';
  return {...state, requests: [...others, {userId: user.id, name: short(user.name, 60), action, ...(rid ? {rid} : {}), ...(targetName ? {targetName} : {})}].slice(-REQUESTS_MAX)};
}
export function takeRequest(state, userId) {
  const request = state.requests.find(q => q.userId === userId);
  if (!request) throw new Error('That request is no longer waiting.');
  return {request, state: {...state, requests: state.requests.filter(q => q.userId !== userId)}};
}
export function editEntry(state, id, text) {
  if (!state.journal.some(e => e.id === id)) throw new Error('That journal entry is gone.');
  return {...state, journal: state.journal.map(e => e.id === id ? {...e, text: body(text)} : e)};
}
export function deleteEntry(state, id) {
  if (!state.journal.some(e => e.id === id)) throw new Error('That journal entry is gone.');
  return {...state, journal: state.journal.filter(e => e.id !== id)};
}
export const clearJournal = state => ({...state, journal: [], moves: []});

/**
 * Party sources for the table: every Ashen Gate ITEM-* / PERK-* on a party character (player-owned `character` Actor) that carries travel modifiers.
 * Equipment counts while equipped. When Character Hub exposes a character's mount (api.companions), the items assigned to that mount count only
 * while the Mounted switch is on; without the Hub every item is simply "on the character".
 * deps.mountItems?(actor) -> Set of Item ids on that character's mount (or null when unknown).
 */
export function collectSources(actors, {mountItems = null} = {}) {
  const out = [];
  for (const actor of actors ?? []) {
    let mount = null;
    try { mount = mountItems ? mountItems(actor) : null; } catch { mount = null; }
    const seen = new Set();
    for (const item of [...(actor?.items ?? [])]) {
      const src = item?.flags?.['ashen-gate-manager']?.source, id = src?.sourceId;
      if (typeof id !== 'string' || !/^(ITEM|PERK)-/.test(id) || seen.has(id)) continue;
      const modifiers = blockModifiers(src.definition);
      if (!modifiers.length) continue;
      seen.add(id);
      const onMount = mount instanceof Set && mount.has(item.id);
      out.push({sourceId: id, name: item.name ?? id, character: actor.name ?? '', modifiers, mountItem: onMount,
        inactive: !onMount && id.startsWith('ITEM-') && item.type === 'equipment' && item.system?.equipped !== true ? 'not equipped' : null});
    }
  }
  return out;
}

/**
 * The partyModifiers() shape: the combined party rows, plus for each of the six conditions its severity today, the party's
 * mitigation (the condition.mitigation total, capped at 3) and the steps remaining = max(0, severity - mitigation). Condition rows carry the same three numbers.
 */
export function withConditions(mods, conditions) {
  const sev = normalizeConditions(conditions);
  const mitigation = id => mods.rows.find(r => r.target === 'condition.mitigation' && r.condition === id)?.total ?? 0;
  for (const r of mods.rows) if (r.condition) Object.assign(r, {severity: sev[r.condition] ?? 0, remaining: stepsRemaining(sev[r.condition], r.total)});
  const list = OVERLAND_CONDITIONS.map(c => ({id: c.id, label: c.label, kind: c.kind, hits: c.hits, guidance: c.guidance,
    severity: sev[c.id], mitigation: mitigation(c.id), remaining: stepsRemaining(sev[c.id], mitigation(c.id))}));
  return {contract: OVERLAND_CONTRACT, scope: MODIFIER_SCOPE, ...mods, ladder: [...SCOUT_LADDER], conditions: list};
}

/** The name players may read for an area: a Revealed place by name, an Unidentified one by its label, a Hidden one not at all. */
export function publicAreaName(loc) {
  if (!loc) return '';
  if (loc.state === 'revealed') return short(loc.name, 80);
  return loc.state === 'unidentified' ? short(loc.unidentifiedLabel, 80) || DEFAULT_UNIDENTIFIED_LABEL : 'Unknown area';
}
/** The destination terrain a Location's free-text type names ("Forest", "Marsh", ...), or ''. */
export const terrainOfLocation = loc => TERRAIN_BY_TYPE[String(loc?.type ?? '').trim().toLowerCase()] ?? '';
const SHORTCUT_MAX = 12;
/** Buttons that open the area's own Beasts, Hazards, Roll Tables and gathering entries. They only open things; nothing is rolled or awarded. */
export function areaShortcuts(loc) {
  if (!loc) return [];
  const out = [];
  for (const b of loc.beasts ?? []) out.push({kind: 'beast', label: b.label || 'Beast', uuid: b.uuid || '', locationId: loc.id});
  for (const h of loc.hazards ?? []) out.push({kind: 'hazard', label: h.name || 'Hazard', uuid: h.tableUuid || '', locationId: loc.id});
  for (const t of loc.rollTables ?? []) out.push({kind: 'table', label: t.name || 'Roll table', uuid: t.uuid || '', locationId: loc.id});
  for (const r of loc.resources ?? []) out.push({kind: 'resource', label: r.label || r.nodeId || 'Gathering spot', uuid: r.uuid || '', locationId: loc.id});
  return out.slice(0, SHORTCUT_MAX);
}

/**
 * deps: {isGM(), playerTravel() -> is Travel for players on?, playerAccess?(user = this client's user) -> Player Access as that user sees it (Test players count), read() -> the public setting, write(object) -> Promise,
 *        readSecret() -> the GM-only object (GM clients only), writeSecret(object) -> Promise, actors() -> party character Actors, mountItems?(actor),
 *        announce?(text), sendDeclare?(action) -> Promise (a player's client asks the primary GM's client), id?(),
 *        locations?() -> the GM's normalized Location records (GM clients only; 0.40.0: areas, persistent conditions, shortcuts)}.
 * Players may only publicState() and declare(), and only while Travel for players is on; everything else is GM only. The checks live here, not in the tab.
 */
export function createOverland(deps) {
  const gm = () => deps.isGM() === true;
  const enabled = () => deps.playerTravel?.() === true;
  const requireGM = () => { if (!gm()) throw new Error('Only the GM can use Travel.'); };
  // Player Access as `user` sees it (main.mjs: the world setting, or a Test player). Travel lives in the Codex, so with the Codex hidden from a player their
  // Travel calls are refused too, here and on the GM's client for socket requests. A host that does not supply the check keeps the old behaviour.
  const access = user => { try { return typeof deps.playerAccess === 'function' ? deps.playerAccess(user) === true : true; } catch { return false; } };
  const HIDDEN = 'The Codex is hidden from players right now.';
  const requireView = () => {
    if (gm()) return;
    if (!access()) throw new Error(HIDDEN);
    if (!enabled()) throw new Error('Travel is not open to players. Ask your GM to turn on Travel for players.');
  };
  let queue = Promise.resolve();
  const serial = fn => { const run = queue.then(fn, fn); queue = run.catch(() => {}); return run; };
  const stored = () => joinState(deps.read(), deps.readSecret());
  const locs = () => { try { return gm() ? deps.locations?.() ?? [] : []; } catch { return []; } };
  const kindOf = l => (l.isRegion ? 'region' : 'location');
  const refOf = l => ({id: l.id, name: l.name, kind: kindOf(l)});
  /** An area reference from a request: a LOC id -> {id, name, kind}; 'other' -> the "Other area" marker; empty -> null. */
  const resolveArea = (v, {allowOther = false} = {}) => {
    if (v === undefined || v === null || v === '') return null;
    if (v === 'other') { if (!allowOther) throw new Error('Choose a Location or Region for the current area.'); return {id: '', name: 'Other area', kind: 'other'}; }
    const l = locs().find(x => x.id === v);
    if (!l) throw new Error('That area is not one of your Locations or Regions.');
    return refOf(l);
  };
  /** The party's current area: the one chosen or last used, else the Location marked "the party is here" (the Active switch). */
  const currentArea = state => {
    const all = locs(), chosen = state.areaRef && all.find(l => l.id === state.areaRef.id && !l.archived);
    if (chosen) return {...refOf(chosen), source: 'chosen'};
    const marker = all.find(l => l.active === true && !l.archived);
    return marker ? {...refOf(marker), source: 'marker'} : null;
  };
  // 0.49.0: the six conditions are the GM's manual levers (state.conditions). What a place saved is only offered ("Apply conditions from"), never mixed in.
  const persistentOf = areaId => areaId ? effectiveLocationConditions(areaId, locs()) : {severities: normalizeConditions(null), sources: Object.fromEntries(CONDITION_IDS.map(id => [id, null]))};
  const hereOf = (state, area) => {
    const persist = persistentOf(area?.id);
    const daily = normalizeConditions(state.conditions);
    return {persistent: persist.severities, sources: persist.sources, daily, effective: daily};
  };
  const destOf = state => { const d = state.destRef; if (!d) return null; if (!d.id) return {id: '', name: 'Other area', kind: 'other'}; const l = locs().find(x => x.id === d.id && !x.archived); return l ? refOf(l) : {id: d.id, name: d.name, kind: 'location'}; };
  const applyFromOf = (state, area) => { const place = destOf(state)?.id ? destOf(state) : area?.id ? area : null; if (!place) return null; const sev = persistentOf(place.id).severities; return {id: place.id, name: place.name, any: CONDITION_IDS.some(id => sev[id] > 0), severities: sev}; };
  const playersList = () => { try { return gm() ? deps.players?.() ?? [] : []; } catch { return []; } };
  const nameOfUser = id => { try { return id ? deps.userLabel?.(id) ?? '' : ''; } catch { return ''; } };
  const meId = () => { try { return deps.userId?.() ?? ''; } catch { return ''; } };
  /** What players may read as a place's name: a Revealed place by name, an Unidentified one by its label, a Hidden one on the Travel list by its rumor label, else "Unknown area". */
  const maskedName = (loc, st) => {
    if (!loc) return '';
    // The public Travel copy is one world setting every player reads, so a place revealed to Selected players only is named as everyone else sees it:
    // its unidentified label when they get the unidentified companion pin, otherwise not at all.
    if (loc.state === 'revealed' && loc.audience?.mode === 'selected') return loc.audience.othersUnidentified === true ? short(loc.unidentifiedLabel, 80) || DEFAULT_UNIDENTIFIED_LABEL : 'Unknown area';
    if (loc.state !== 'hidden') return publicAreaName(loc);
    const e = st?.travelOn ? st.travelList.find(x => x.id === loc.id) : null;
    return e ? e.rumor || RUMOR_DEFAULT : 'Unknown area';
  };
  /** The opaque key a player's picker uses for the destination (0.50.0): its Travel list entry's key, or '' (no list: the picker matches the destination's name instead). */
  const placeKey = (loc, st) => (loc && st.travelOn ? st.travelList.find(x => x.id === loc.id)?.key ?? '' : '');
  const pubPlaces = (st, all) => st.travelOn ? st.travelList.map(e => {
    const l = all.find(x => x.id === e.id);
    if (!l || l.archived || !e.key) return null;
    if (l.state === 'hidden') return {key: e.key, rumor: e.rumor || RUMOR_DEFAULT};
    return {key: e.key, views: [l.pinKey, ...(l.state === 'unidentified' && l.companionKey ? [l.companionKey] : [])]};
  }).filter(Boolean) : null;
  /**
   * F3: the destination's terrain id for the player's cost, only when every player can see the place (Revealed to everyone) and its published Type is shown
   * to them: 'none' when that Type names no terrain, '' (not published) otherwise. Never a name, and never the GM's draft Type.
   */
  const publicTerrain = loc => {
    if (!loc || loc.archived || loc.state !== 'revealed' || loc.audience?.mode === 'selected') return '';
    const pub = loc.published;
    if (!pub || typeof pub !== 'object') return '';
    return terrainOfLocation(pub.show?.type ? pub : null) || 'none';
  };
  /**
   * F4: an opaque key for the Pathfinder's pending proposal, so their picker can show it after a reload: its Travel list key, or (no list) the place's pin key,
   * which the proposer's own view carries and which names nothing. Never a LOC id or a name.
   */
  const proposalKeyOf = st => {
    const loc = st.proposal ? locs().find(l => l.id === st.proposal.locId) : null;
    if (!loc) return '';
    return st.travelOn ? placeKey(loc, st) : PIN_KEY.test(loc.pinKey ?? '') ? loc.pinKey : '';
  };
  /** The place itself, then its parents (cycle-safe). */
  const lineage = (loc, all) => { const out = [], seen = new Set(); for (let p = loc; p && !seen.has(p.id); p = all.find(x => x.id === p.parentLocationId)) { seen.add(p.id); out.push(p); } return out; };
  /** F9/F10: the linked Roll Table a place uses for `role`: {uuid, name, place} or null. */
  const roleTableOf = (st, loc, role) => {
    const pick = (st.tableRoles ?? []).find(t => t.placeId === loc?.id && t.role === role);
    const t = pick ? (loc.rollTables ?? []).find(x => x.id === pick.tableId && x.uuid) : null;
    return t ? {uuid: t.uuid, name: t.name || 'Roll table', place: loc.name} : null;
  };
  /** F10: the encounter table for a place: its own, else the nearest Region around it that has one. */
  const encounterTableFor = (st, loc) => { if (!loc) return null; for (const p of lineage(loc, locs())) { if (p !== loc && !p.isRegion) continue; const t = roleTableOf(st, p, 'encounter'); if (t) return t; } return null; };
  /** F9: the weather table for today: the Region the party is in (itself, or the nearest Region around it), else around the destination. */
  const weatherTableFor = st => {
    const all = locs(), area = currentArea(st), dest = st.destRef?.id ? all.find(l => l.id === st.destRef.id) : null;
    for (const start of [area?.id ? all.find(l => l.id === area.id) : null, dest]) {
      if (!start) continue;
      for (const p of lineage(start, all)) if (p.isRegion) { const t = roleTableOf(st, p, 'weather'); if (t) return t; }
    }
    return null;
  };
  /**
   * F10: the places "Reveal here…" offers for `loc`: Hidden or Unidentified places inside it (any depth) and places linked to it (Related Locations,
   * either way). [{id, name, state, via: 'inside' | 'linked', options: ['unidentified', 'revealed'] | ['revealed']}], by name. GM only (real names).
   */
  const revealableAt = loc => {
    if (!loc) return [];
    const all = locs().filter(l => !l.archived), out = new Map();
    const add = (l, via) => { if (l && l.id !== loc.id && (l.state === 'hidden' || l.state === 'unidentified') && !out.has(l.id)) out.set(l.id, {id: l.id, name: l.name, state: l.state, via, options: l.state === 'hidden' ? ['unidentified', 'revealed'] : ['revealed']}); };
    for (const l of all) if (lineage(l, all).slice(1).some(p => p.id === loc.id)) add(l, 'inside');
    const linked = new Set((loc.related ?? []).map(e => e.locationId));
    for (const l of all) if (linked.has(l.id) || (l.related ?? []).some(e => e.locationId === loc.id)) add(l, 'linked');
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  /** F11: Quest Log's public views on this client (feature-detected: api.listVisible), or []. Never throws. */
  const questViews = () => { try { const q = deps.quests?.(); return typeof q?.listVisible === 'function' ? q.listVisible() ?? [] : []; } catch { return []; } };
  /**
   * F11, GM: what the Scout may look for. Places: the Travel list (any state, by the name players see), or with no list every place Revealed to everyone.
   * Quest objectives: party quests from Quest Log (questTargets). [{key, kind, name (the GM's), shownAs (what players read)}].
   */
  const targetOptions = st => {
    const all = locs().filter(l => !l.archived);
    const places = st.travelOn
      ? st.travelList.map(e => ({e, l: all.find(x => x.id === e.id)})).filter(x => x.l && x.e.key).map(({e, l}) => ({key: e.key, kind: 'place', id: l.id, name: l.name, shownAs: maskedName(l, st)}))
      : all.filter(l => l.state === 'revealed' && l.audience?.mode !== 'selected').map(l => ({key: l.id, kind: 'place', id: l.id, name: l.name, shownAs: maskedName(l, st)}));
    const quests = questTargets(questViews()).map(q => ({key: q.key, kind: 'quest', name: q.name, shownAs: q.name}));
    const byName = (a, b) => a.name.localeCompare(b.name);
    return [...places.sort(byName), ...quests];
  };
  /**
   * F11: a Scout target key -> {key, kind, name, shownAs}, or throws NOT_A_TARGET. For a player's request (`user`), the same rules as a proposal:
   * a Travel list key (a Revealed place only if that player can see it) or, with no list, a place they can see; a quest objective of a party quest.
   */
  const resolveTarget = (st, key, user = null) => {
    if (!isTargetKey(key)) throw new Error(NOT_A_TARGET);
    if (QUEST_TARGET.test(key)) { const q = questTargets(questViews()).find(x => x.key === key); if (!q) throw new Error(NOT_A_TARGET); return {key, kind: 'quest', name: q.name, shownAs: q.name}; }
    let loc;
    if (st.travelOn) {
      const entry = TRAVEL_KEY.test(key) ? st.travelList.find(e => e.key === key) : null;
      loc = entry ? locs().find(l => l.id === entry.id && !l.archived) : null;
      if (!loc || (user && loc.state === 'revealed' && deps.canSee && !deps.canSee(user.id, loc))) throw new Error(NOT_A_TARGET);
    } else {
      loc = LOC_ID.test(key) ? locs().find(l => l.id === key && !l.archived) : null;
      if (!loc || (user ? !(deps.canSee ? deps.canSee(user.id, loc) : loc.state === 'revealed') : !targetOptions(st).some(o => o.key === key))) throw new Error(NOT_A_TARGET);
    }
    return {key, kind: 'place', id: loc.id, name: loc.name, shownAs: maskedName(loc, st)};
  };
  const pubParty = state => state.mods?.party ?? normalizePubMods(null).party;
  const party = state => combine(collectSources(deps.actors(), {mountItems: deps.mountItems}), {mounted: state.mounted});
  const publicView = state => ({contract: OVERLAND_CONTRACT, enabled: enabled(), day: state.day, total: state.total, used: state.used, left: Math.max(0, state.total - state.used), started: state.started !== false,
    area: state.area ?? '', destination: state.destination ?? '',
    pathfinder: state.pathfinder ? {userId: state.pathfinder, name: nameOfUser(state.pathfinder)} : null, proposalBy: state.proposalBy ?? '',
    // F4: the proposing player's own picker shows their pending proposal after a reload; nobody else is handed the key.
    ...(state.proposalKey && state.proposalBy && state.proposalBy === meId() ? {proposalKey: state.proposalKey} : {}),
    ...(state.travelPlaces ? {travelPlaces: state.travelPlaces.map(e => ({...e, ...(e.views ? {views: [...e.views]} : {})}))} : {}), ...(state.destKey ? {destKey: state.destKey} : {}),
    canAsk: !state.pathfinder || state.pathfinder === meId() || gm(),
    modifiers: modifiersView(state.mods?.conditions, pubParty(state)),
    // F3: the cost of each action as the player's card shows it, from the public copy only (see playerCost).
    costs: Object.fromEntries(Object.keys(ACTIONS).map(k => [k, playerCost(k, state.mods, state.destTerrain)])),
    requests: state.requests.map(q => ({userId: q.userId, name: q.name, action: q.action, ...(q.targetName ? {targetName: q.targetName} : {})})),
    journal: state.journal.map(e => ({...e}))});
  const travelListOf = st => ({configured: st.travelOn === true, ids: st.travelList.map(e => e.id), entries: st.travelList.map(e => ({id: e.id, rumor: e.rumor, key: e.key}))});
  const autoOn = () => { try { return deps.autoConditions?.() === true; } catch { return false; } };
  const gmView = (state, mods) => { const area = currentArea(state); return ({contract: OVERLAND_CONTRACT, enabled: enabled(), day: state.day, used: state.used, base: BASE_ACTIONS, bonus: mods.bonus.actions,
    total: totalActions(mods.bonus.actions), left: actionsLeft(state, mods.bonus.actions), mounted: state.mounted, announce: state.announce, conditions: {...state.conditions}, started: state.started !== false,
    requests: state.requests.map(q => ({...q})), journal: state.journal.map(e => ({...e})),
    log: state.journal.slice(-20).map(e => ({kind: e.kind, day: e.day, text: logLine(e)})),
    area, areaConditions: structuredClone(state.areaConditions ?? {}), here: hereOf(state, area),
    destination: destOf(state), pathfinder: state.pathfinder ? {userId: state.pathfinder, name: nameOfUser(state.pathfinder)} : null,
    proposal: state.proposal ? {...state.proposal} : null, travelList: travelListOf(state), players: playersList(), applyFrom: (a => a && {id: a.id, name: a.name, any: a.any})(applyFromOf(state, area)),
    modifiers: modifiersView(state.conditions, pubPartyOf(mods), {all: true}), autoConditions: autoOn(),
    // F9: the draft's weather roll (today's only) and where Roll today's weather would draw from.
    weather: state.weather?.day === state.day ? structuredClone(state.weather) : null, weatherFrom: (t => t && {table: t.name, place: t.place})(weatherTableFor(state))}); };
  /** Writes what changed: the GM-only store first, then the public setting (with the live total of actions). */
  const commit = async next => {
    const mods = party(next), area = next.areaRef ? locs().find(l => l.id === next.areaRef.id) : null;
    const destLoc = next.destRef?.id ? locs().find(l => l.id === next.destRef.id) : null;
    const state = {...next, total: totalActions(mods.bonus.actions), area: maskedName(area, next),
      destination: next.destRef ? (next.destRef.id ? maskedName(destLoc, next) : 'Other area') : '', proposalBy: next.proposal?.userId ?? '',
      destKey: next.destRef?.id ? placeKey(destLoc, next) : '', proposalKey: proposalKeyOf(next), destTerrain: publicTerrain(destLoc), travelPlaces: pubPlaces(next, locs()),
      // F9: the levers reach players only once the GM has started the day; before that they are a GM-only draft.
      mods: normalizePubMods({conditions: next.started === false ? {} : next.conditions, party: pubPartyOf(mods)})}, parts = splitState(state);
    const rawSecret = deps.readSecret();
    if (!same(rawSecret, parts.secret)) await deps.writeSecret(parts.secret);
    if (!same(deps.read(), parts.public)) await deps.write(parts.public);
    return {state, mods};
  };
  const edit = async change => {
    requireGM();
    return serial(async () => { const done = await commit(change(stored())); return gmView(done.state, done.mods); });
  };
  /**
   * F14: with Announce on, each action posts a short card players may read: the action, the place by the name players see (the journal card's), the cost,
   * the actions left, and the journal card's own words (the GM's "What the party learns", the Scout's target, an encounter the GM chose to record).
   * Built from the journal card alone, so it never says more than the Journal. `deps.announce(text, card)`: `text` is the one-line fallback.
   */
  const speak = async (kind, {state, mods}, cost = 1) => {
    if (!state.announce || !deps.announce) return;
    const left = actionsLeft(state, mods.bonus.actions), e = state.journal.at(-1);
    await deps.announce(`${ACTIONS[kind]}: the party uses ${cost === 1 ? 'a travel action' : `${cost} travel actions`} (${left} left today).`, chatCardOf(e, {kind, cost, left, total: totalActions(mods.bonus.actions)}));
  };
  /** The calculator's input for one request, from the stored state. Throws for an unknown action or area. */
  const buildPreview = (state, mods, req = {}) => {
    const r = obj(req);
    if (!ACTIONS[r.action]) throw new Error(`Unknown action "${r.action}". Use one of: ${Object.keys(ACTIONS).join(', ')}.`);
    const area = r.area === undefined ? currentArea(state) : resolveArea(r.area);
    const destination = r.action === 'travel' ? (r.destination === undefined ? destOf(state) : resolveArea(r.destination, {allowOther: true})) : null;
    const all = locs(), destLoc = destination?.id ? all.find(l => l.id === destination.id) : null, areaLoc = area?.id ? all.find(l => l.id === area.id) : null;
    const severities = hereOf(state, area).effective;
    const terrain = TERRAINS.includes(r.terrain) ? r.terrain : terrainOfLocation(destLoc);
    const left = actionsLeft(state, mods.bonus.actions);
    const calc = calculateAction({action: r.action, area, destination, severities, party: mods, left, terrain, override: cleanOverride(r.override)});
    // F11: what the Scout looks for: `r.target` (a key, or '' for nothing in particular), else the target the waiting request named.
    let target = null, targets = [];
    if (r.action === 'scout') {
      targets = targetOptions(state);
      const asked = typeof r.requestUserId === 'string' ? (state.askTargets ?? []).find(t => t.userId === r.requestUserId) : null;
      const key = typeof r.target === 'string' ? r.target : asked?.key ?? '';
      if (key) { try { target = resolveTarget(state, key); } catch { target = null; } }
      if (target && !targets.some(o => o.key === target.key)) targets = [...targets, target];
    }
    // F10: the place this action happens at (Travel: where the party arrives), its encounter table and what "Reveal here…" can show.
    const hereLoc = r.action === 'travel' ? destLoc ?? areaLoc ?? null : areaLoc ?? null;
    const here = hereLoc ? {id: hereLoc.id, name: hereLoc.name} : null;
    return {contract: OVERLAND_CONTRACT, ...calc, day: state.day, total: totalActions(mods.bonus.actions), left, terrain, target, targets,
      here, encounterTable: encounterTableFor(state, hereLoc), revealable: revealableAt(hereLoc),
      shortcuts: areaShortcuts(r.action === 'travel' ? destLoc ?? areaLoc : areaLoc), requestUserId: typeof r.requestUserId === 'string' ? r.requestUserId : null};
  };
  /** F15: a socket request past its deadline (the player's client is about to give up with "Nothing was changed") is refused before anything is written. */
  const lateCheck = opts => {
    const d = opts?.deadline, clock = typeof opts?.now === 'function' ? opts.now : Date.now;
    if (Number.isFinite(d) && clock() > d) throw new Error('The request reached the GM too late. Nothing was changed; ask again.');
  };
  const withAuto = (next, placeId) => (autoOn() && placeId ? {...next, conditions: normalizeConditions(persistentOf(placeId).severities)} : next);
  const api = {
    /** GM: {contract, enabled, day, used, base, bonus, total, left, mounted, announce, conditions, requests, journal, log}. */
    state() { requireGM(); const s = stored(); return gmView(s, party(s)); },
    /** A player (only while Travel for players is on) or the GM: {contract, enabled, day, total, used, left, requests: [{userId, name, action}], journal: [{id, day, kind, text, by}]}. The PUBLIC part only. */
    publicState() { requireView(); return publicView(normalizePublic(deps.read())); },
    /** GM: {contract, scope, mounted, bonus, ladder, conditions, rows}. */
    partyModifiers() { requireGM(); const s = stored(); return withConditions(structuredClone(party(s)), s.conditions); },
    /** A player (only while Travel for players is on): asks the GM for an action. One waiting request per user. Resolves {contract, requested: true, action}. */
    async declare(action, opts = {}) {
      if (gm()) throw new Error('The GM uses the Travel, Scout and Explore buttons directly.');
      requireView();
      if (!ACTIONS[action]) throw new Error(`Unknown action "${action}". Use one of: ${Object.keys(ACTIONS).join(', ')}.`);
      // F11: a Scout may name what it looks for (an opaque key from scoutTargets()); the GM's client checks it again.
      const target = typeof opts?.target === 'string' ? opts.target : '';
      if (target && (action !== 'scout' || !isTargetKey(target))) throw new Error(NOT_A_TARGET);
      const pub = normalizePublic(deps.read());
      if (pub.started === false) throw new Error(NOT_STARTED);
      if (pub.pathfinder && pub.pathfinder !== meId()) throw new Error(onlyMessage(nameOfUser(pub.pathfinder)));
      if (pub.used >= pub.total) throw new Error('No actions left today.');
      if (target && TRAVEL_KEY.test(target) && !(pub.travelPlaces ?? []).some(e => e.key === target)) throw new Error(NOT_A_TARGET);
      if (!deps.sendDeclare) throw new Error('Travel is unavailable.');
      await deps.sendDeclare(action, target ? {target} : {});
      return {contract: OVERLAND_CONTRACT, requested: true, action, ...(target ? {target} : {})};
    },
    /** The primary GM's client, for a player's request (the socket handler has already matched the sender): the same rules again. */
    async receiveDeclare(user, action, opts = {}) {
      requireGM();
      if (!access(user)) throw new Error(HIDDEN);
      if (!enabled()) throw new Error('Travel is not open to players.');
      // F2: a request carries the same label as the Pathfinder row (the character's name, else the user's), so the request, the journal's "Asked by" and the
      // proposal all name the same person. Cards written before keep the text they had.
      const asker = {...user, name: nameOfUser(user?.id) || user?.name || ''};
      return serial(async () => {
        const st = stored(), wanted = typeof opts?.target === 'string' && opts.target ? opts.target : '';
        if (wanted && action !== 'scout') throw new Error(NOT_A_TARGET);
        const target = wanted ? resolveTarget(st, wanted, user) : null;
        let next = addRequest({...st, pathfinderName: nameOfUser(st.pathfinder)}, asker, action, {rid: opts?.requestId, targetName: target?.shownAs});
        next = {...next, askTargets: [...(st.askTargets ?? []).filter(t => t.userId !== user.id), ...(target ? [{userId: user.id, rid: REQUEST_ID.test(opts?.requestId ?? '') ? opts.requestId : '', key: target.key}] : [])]};
        lateCheck(opts);
        await commit(next);
        return {requested: true};
      });
    },
    /**
     * 0.49.0, the Pathfinder only (a player's client): proposes the day's destination from the places they can see; the GM confirms. Resolves {contract, proposed: true}.
     * The check is here and again on the GM's client (receivePropose), not only in the window.
     */
    async propose(locId) {
      if (gm()) throw new Error('The GM sets the destination directly.');
      requireView();
      const pub = normalizePublic(deps.read());
      if (!pub.pathfinder) throw new Error('The GM has not picked a Pathfinder yet.');
      if (pub.pathfinder !== meId()) throw new Error(`Only ${nameOfUser(pub.pathfinder) || 'the Pathfinder'} can propose a destination.`);
      if (!LOC_ID.test(locId ?? '') && !TRAVEL_KEY.test(locId ?? '')) throw new Error('Choose a place to propose.');
      if (pub.travelPlaces && !pub.travelPlaces.some(e => e.key === locId)) throw new Error(NOT_LISTED);
      if (!deps.sendPropose) throw new Error('Travel is unavailable.');
      await deps.sendPropose(locId);
      return {contract: OVERLAND_CONTRACT, proposed: true};
    },
    /** The primary GM's client, for a Pathfinder's proposal: the sender must be the Pathfinder and the place must be one that player can see. */
    async receivePropose(user, locId, opts = {}) {
      requireGM();
      if (!access(user)) throw new Error(HIDDEN);
      if (!enabled()) throw new Error('Travel is not open to players.');
      return serial(async () => {
        const st = stored();
        if (!user?.id || user.isGM) throw new Error('Only a player can propose a destination.');
        if (!st.pathfinder) throw new Error('The GM has not picked a Pathfinder yet.');
        if (st.pathfinder !== user.id) throw new Error(`Only ${nameOfUser(st.pathfinder) || 'the Pathfinder'} can propose a destination.`);
        let loc;
        if (st.travelOn) {
          // 0.50.0: with a Travel list a player names an entry by its opaque key; a LOC id (even a real, listed one) is refused.
          const entry = TRAVEL_KEY.test(locId ?? '') ? st.travelList.find(e => e.key === locId) : null;
          loc = entry ? locs().find(l => l.id === entry.id && !l.archived) : null;
          if (!loc) throw new Error(NOT_LISTED);
          // Known places keep the audience rule: a place this player cannot see is never offered.
          if (loc.state === 'revealed' && deps.canSee && !deps.canSee(user.id, loc)) throw new Error(NOT_LISTED);
        } else {
          loc = LOC_ID.test(locId ?? '') ? locs().find(l => l.id === locId && !l.archived) : null;
          if (!loc || !(deps.canSee ? deps.canSee(user.id, loc) : loc.state === 'revealed')) throw new Error('That place is not one you can see.');
        }
        lateCheck(opts);
        await commit({...st, proposal: {userId: user.id, name: short(nameOfUser(user.id) || user.name, 60), locId: loc.id, locName: loc.name, shownAs: maskedName(loc, st)}});
        return {proposed: true};
      });
    },
    /** GM: spends one action and adds a journal card with the optional text. */
    async act(kind, {text = ''} = {}) {
      requireGM();
      return serial(async () => {
        const s = stored(), done = await commit(spend(s, kind, party(s).bonus.actions, {text, id: deps.id?.()}));
        await speak(kind, done);
        return gmView(done.state, done.mods);
      });
    },
    /** GM: carries out a waiting request (spends one action, adds a card that names who asked). */
    async resolve(userId, {text = ''} = {}) {
      requireGM();
      return serial(async () => {
        const s = stored(), taken = takeRequest(s, userId);
        const done = await commit(spend(taken.state, taken.request.action, party(s).bonus.actions, {text, by: taken.request.name, id: deps.id?.()}));
        await speak(taken.request.action, done);
        return gmView(done.state, done.mods);
      });
    },
    /** GM: the calculator's answer for one action, from the stored state. Reads only; nothing is spent. */
    previewAction(req) { requireGM(); const s = stored(); return buildPreview(s, party(s), req); },
    /**
     * GM: carries out an action in ONE step: spends the calculated cost (or the GM's adjusted `cost`, 0 to 5), adds the journal card (action, area name, cost;
     * nothing secret), clears the waiting request `requestUserId`, and for Travel moves the party's current area to the destination actually reached (`reached`, default the destination).
     */
    async resolveAction(req = {}) {
      requireGM();
      return serial(async () => {
        const s = stored(), mods = party(s), pv = buildPreview(s, mods, req), r = obj(req);
        const cost = r.cost === undefined || r.cost === null ? pv.cost : r.cost;
        if (!Number.isSafeInteger(cost) || cost < 0 || cost > COST_MAX) throw new Error(`The cost is a whole number from 0 to ${COST_MAX}.`);
        if (actionsLeft(s, mods.bonus.actions) < cost) throw new Error(pv.blocked?.reason ?? 'No actions left today. Start a New day when the party has rested.');
        const taken = typeof r.requestUserId === 'string' && r.requestUserId ? takeRequest(s, r.requestUserId) : {request: null, state: s};
        // The player may have asked for something else since the GM opened this request (one request per user, a new ask replaces it): never spend the old action on the new request.
        if (taken.request && taken.request.action !== pv.action) throw new Error(`${taken.request.name || 'That player'} now asks to ${ACTIONS[taken.request.action]}. Open the request again.`);
        // F15: the same action asked again (for example a Scout for another target) is a new request: its id differs from the one the GM opened.
        if (taken.request?.rid && typeof r.requestId === 'string' && r.requestId && r.requestId !== taken.request.rid) throw new Error(`${taken.request.name || 'That player'} asked again. Open the request again.`);
        const all = locs();
        let areaRef = s.areaRef, here = pv.area?.id ? all.find(l => l.id === pv.area.id) : null;
        if (pv.action === 'travel') {
          const reachedRef = resolveArea(r.reached !== undefined ? r.reached : r.destination !== undefined ? r.destination : (pv.destination?.kind === 'other' ? 'other' : pv.destination?.id), {allowOther: true});
          here = reachedRef?.id ? all.find(l => l.id === reachedRef.id) : null;
          areaRef = reachedRef?.id ? {id: reachedRef.id, name: reachedRef.name} : areaRef;
        } else if (pv.area?.id) areaRef = {id: pv.area.id, name: pv.area.name};
        const moved = JSON.stringify(areaRef) !== JSON.stringify(s.areaRef);
        // F10: places to reveal, checked against what "Reveal here…" offers for this action before anything is spent.
        const reveals = (Array.isArray(r.reveal) ? r.reveal : []).map(obj).filter(x => x.id);
        for (const x of reveals) {
          const c = pv.revealable.find(p => p.id === x.id);
          if (!c || !c.options.includes(x.state)) throw new Error('That place cannot be revealed from here. Open Reveal here… again.');
        }
        if (reveals.length && typeof deps.reveal !== 'function') throw new Error('Revealing places is unavailable.');
        const enc = obj(r.encounter);
        const id = deps.id?.() ?? newEntryId(), areaName = maskedName(here, s);
        let next = spend(taken.state, pv.action, mods.bonus.actions, {text: r.text, by: taken.request?.name ?? null, id, cost, area: areaName, target: pv.target?.shownAs ?? '',
          encounter: enc.record === true, encounterText: enc.record === true ? enc.text : ''});
        if (moved) next = {...next, areaRef, moves: [...(next.moves ?? []), {entryId: id, prevRef: s.areaRef}].slice(-MOVES_MAX)};
        if (moved && pv.action === 'travel') next = withAuto(next, areaRef?.id);   // 0.49.0: only with the GM Setup switch on
        let done = await commit(next);
        // F10: each ticked place goes through the Codex's own state change (api.setLocationState: it publishes the saved content), then the public copy is refreshed.
        const revealed = [], revealFailed = [];
        for (const x of reveals) {
          const c = pv.revealable.find(p => p.id === x.id);
          try { await deps.reveal(x.id, x.state); revealed.push({id: c.id, name: c.name, state: x.state}); }
          catch (err) { revealFailed.push({id: c.id, name: c.name, state: x.state, reason: err?.message ?? String(err)}); }
        }
        if (revealed.length) done = await commit(stored());
        await speak(pv.action, done, cost);
        const entry = done.state.journal.find(e => e.id === id) ?? done.state.journal.at(-1);
        // F8: where the party arrived (GM only): the window offers that place's scenes. Nothing is shown or activated here.
        const arrival = pv.action === 'travel' && moved && areaRef?.id ? {id: areaRef.id, name: areaRef.name} : null;
        return {contract: OVERLAND_CONTRACT, action: pv.action, cost, area: areaName, summary: [ACTION_LABEL[pv.action], areaName, `${cost} ${cost === 1 ? 'action' : 'actions'}`].filter(Boolean).join(' \u00b7 '),
          entry: {...entry}, preview: pv, arrival, revealed, revealFailed, state: gmView(done.state, done.mods)};
      });
    },
    /**
     * F10, GM: "Check for an encounter" with Roll it: draws the encounter table of the place this action happens at (as previewAction reports it) as a
     * GM-only (whispered) chat message. Nothing reaches players; the journal card says "Encounter" only if the GM ticks it at Take Action.
     * Resolves {table, place, results: [text]}.
     */
    async rollEncounter(req) {
      requireGM();
      const s = stored(), pv = buildPreview(s, party(s), req);
      if (!pv.encounterTable) throw new Error('No encounter table for this place. Choose one in Travel > Settings.');
      if (typeof deps.drawTable !== 'function') throw new Error('Roll tables are unavailable.');
      const r = await deps.drawTable(pv.encounterTable.uuid, {whisper: true, title: `Encounter check: ${pv.encounterTable.name}`});
      return {table: pv.encounterTable.name, place: pv.encounterTable.place, results: [...(r?.results ?? [])]};
    },
    /**
     * F9, GM, while the day is a draft: Roll today's weather draws the weather table of the party's Region (Travel > Settings) without posting to chat,
     * and keeps the result in the GM-only store to show in the draft. The levers never change: the GM sets them. Resolves the GM state().
     */
    async rollWeather() {
      requireGM();
      return serial(async () => {
        const s = stored();
        if (s.started !== false) throw new Error('The day has started. Roll the weather while the day is still a draft (after New day…).');
        const t = weatherTableFor(s);
        if (!t) throw new Error('No weather table for the party\'s Region. Choose one in Travel > Settings.');
        if (typeof deps.drawTable !== 'function') throw new Error('Roll tables are unavailable.');
        const r = await deps.drawTable(t.uuid, {whisper: false});
        const done = await commit({...s, weather: weatherOf({day: s.day, table: t.name, place: t.place, results: r?.results ?? []})});
        return gmView(done.state, done.mods);
      });
    },
    /** F9: clears today's weather roll from the draft. */
    clearWeather: () => edit(s => ({...s, weather: null})),
    /**
     * F9/F10, GM: the places with linked Roll Tables and which of them Travel uses: [{id, name, isRegion, tables: [{id, name}], encounter: tableId | '', weather: tableId | ''}].
     * Weather is offered for Regions only.
     */
    tableRoles() {
      requireGM();
      const s = stored(), role = (id, r) => (s.tableRoles ?? []).find(t => t.placeId === id && t.role === r)?.tableId ?? '';
      return locs().filter(l => !l.archived && (l.rollTables ?? []).some(t => t.uuid)).map(l => ({id: l.id, name: l.name, isRegion: l.isRegion === true,
        tables: l.rollTables.filter(t => t.uuid).map(t => ({id: t.id, name: t.name || 'Roll table'})), encounter: role(l.id, 'encounter'), weather: l.isRegion ? role(l.id, 'weather') : ''}))
        .sort((a, b) => (b.isRegion - a.isRegion) || a.name.localeCompare(b.name));
    },
    /** F9/F10, GM: picks the place's linked Roll Table for `role` ('encounter' or 'weather' (Regions only)), or null / '' for none. Applies at once. */
    setTableRole: (placeId, role, tableId) => edit(s => {
      if (!TABLE_ROLES[role]) throw new Error('Choose an encounter or a weather table.');
      const loc = locs().find(l => l.id === placeId && !l.archived);
      if (!loc) throw new Error('That place is not one of your Locations or Regions.');
      if (role === 'weather' && !loc.isRegion) throw new Error('Only a Region has a weather table.');
      const rest = (s.tableRoles ?? []).filter(t => !(t.placeId === placeId && t.role === role));
      if (tableId === null || tableId === undefined || tableId === '') return {...s, tableRoles: rest};
      if (!(loc.rollTables ?? []).some(t => t.id === tableId && t.uuid)) throw new Error(`That table is not linked to ${loc.name}.`);
      return {...s, tableRoles: [...rest, {placeId, role, tableId}]};
    }),
    /** F11, GM: what a Scout may look for: [{key, kind: 'place' | 'quest', name, shownAs}]. Players get theirs from api.overland.scoutTargets(). */
    scoutTargets() { requireGM(); return targetOptions(stored()).map(({id, ...o}) => o); },
    /** GM: the Locations and Regions the party can be in, for the area pickers: [{id, name, kind, parent, active}]. */
    areas() { requireGM(); const all = locs().filter(l => !l.archived); return all.map(l => ({...refOf(l), parent: all.find(p => p.id === l.parentLocationId)?.name ?? '', active: l.active === true, type: l.type ?? ''})).sort((a, b) => a.name.localeCompare(b.name)); },
    /** GM: sets the party's current area (a Location or Region id, or null). With the GM Setup switch on, the area's saved conditions are applied. */
    setArea: ref => edit(s => { const a = resolveArea(ref); return withAuto({...s, areaRef: a ? {id: a.id, name: a.name} : null}, a?.id); }),
    /** GM (0.49.0): the day's destination, set once: a Location or Region id, 'other', or null to clear. Never changes the conditions unless the GM Setup switch is on. */
    setDestination: ref => edit(s => { const a = resolveArea(ref, {allowOther: true}); return withAuto({...s, destRef: a ? {id: a.id, name: a.name} : null, proposal: null}, a?.id); }),
    /** GM (0.49.0): one player account is the day's Pathfinder (userId), or null for none (then any player can ask). Kept across days. */
    setPathfinder: userId => edit(s => {
      if (userId === null || userId === undefined || userId === '') return {...s, pathfinder: '', proposal: null};
      if (typeof userId !== 'string' || (deps.isPlayer && !deps.isPlayer(userId))) throw new Error('Choose one of the players.');
      return {...s, pathfinder: userId, proposal: s.proposal?.userId === userId ? s.proposal : null};
    }),
    /** GM (0.50.0): the Travel list: {configured, ids, entries: [{id, rumor, key}]}. Not configured = players choose from every revealed place they can see. */
    travelList() { requireGM(); return travelListOf(stored()); },
    /**
     * GM (0.50.0): sets the Travel list from ids or {id, rumor?} items (any state: revealed, unidentified or hidden), or null to go back to "every revealed place".
     * A hidden place shows to players only as its rumor label (default "Rumored place"). A pending proposal for a place that left the list is dropped; the day's destination stays.
     * Resolves {contract, ...travelList(), droppedProposal: the real place name | ''}.
     */
    async setTravelList(list) {
      requireGM();
      return serial(async () => {
        const s = stored();
        if (list === null || list === undefined) { await commit({...s, travelOn: false, travelList: []}); return {contract: OVERLAND_CONTRACT, ...travelListOf({travelOn: false, travelList: []}), droppedProposal: ''}; }
        if (!Array.isArray(list)) throw new Error('The Travel list is a list of places.');
        const all = locs(), want = normalizeTravelList(list);
        if (want.length !== new Set(list.map(i => (typeof i === 'string' ? i : i?.id))).size) throw new Error('The Travel list can only hold Locations or Regions.');
        for (const e of want) if (!all.some(l => l.id === e.id && !l.archived)) throw new Error('That place is not one of your Locations or Regions.');
        const old = new Map(s.travelList.map(e => [e.id, e]));
        const next = want.map(e => ({id: e.id, rumor: e.rumor, key: old.get(e.id)?.key || e.key || newTravelKey()}));
        const dropped = s.proposal && !next.some(e => e.id === s.proposal.locId) ? s.proposal : null;
        await commit({...s, travelOn: true, travelList: next, proposal: dropped ? null : s.proposal});
        return {contract: OVERLAND_CONTRACT, ...travelListOf({travelOn: true, travelList: next}), droppedProposal: dropped?.locName ?? ''};
      });
    },
    /** GM (0.49.0): accepts the Pathfinder's proposed destination. */
    confirmProposal: () => edit(s => { if (!s.proposal) throw new Error('There is no proposal to confirm.'); const a = resolveArea(s.proposal.locId); return withAuto({...s, destRef: {id: a.id, name: a.name}, proposal: null}, a.id); }),
    dismissProposal: () => edit(s => ({...s, proposal: null})),
    /** GM (0.49.0): sets the six levers from what the destination (else the current area) saves. Nothing else changes. */
    applyPlaceConditions: () => edit(s => { const from = applyFromOf(s, currentArea(s)); if (!from) throw new Error('Choose a destination or an area first.'); return {...s, conditions: normalizeConditions(from.severities)}; }),
    /** GM: refreshes the player-readable copy of the party totals and the conditions (run when the Travel tab opens). Resolves true when it wrote. */
    async syncPublic() {
      requireGM();
      return serial(async () => { const s = stored(), before = JSON.stringify(deps.read()); await commit(s); return JSON.stringify(deps.read()) !== before; });
    },
    /** GM (F9): publishes the drafted levels in play and lets players ask. Safe to call again. New day returns to the draft. */
    startDay: () => edit(s => ({...s, started: true})),
    dismiss: userId => edit(s => takeRequest(s, userId).state),
    undo: () => edit(undo),
    newDay: () => edit(newDay),
    /** GM only (0.40.1), for testing: {day = 1, clearJournal = false, clearUsed = true, clearRequests = false, clearDaily = true}. See resetDay(). Resolves the GM state(). */
    resetDay: (opts = {}) => edit(s => resetDay(s, obj(opts))),
    setMounted: value => edit(s => ({...s, mounted: value === true})),
    /** GM: a DAILY condition, for all areas (default) or `{scope: 'area'}` for the current area. */
    setCondition: (id, severity, opts = {}) => edit(s => setCondition(s, id, severity, {scope: opts?.scope === 'area' ? 'area' : 'all', areaId: opts?.scope === 'area' ? currentArea(s)?.id ?? '' : ''})),
    setAnnounce: value => edit(s => ({...s, announce: value === true})),
    editEntry: (id, text) => edit(s => editEntry(s, id, text)),
    deleteEntry: id => edit(s => deleteEntry(s, id)),
    clearJournal: () => edit(clearJournal),
    /** GM, safe to run again: moves the old secret keys out of the public setting, turns the old log into journal cards and refreshes the public total. Resolves {moved, journal}. */
    async migrate() {
      requireGM();
      return serial(async () => {
        const plan = planMigration(deps.read(), deps.readSecret()), next = {...plan.public, ...plan.secret};
        const before = stored();
        if (!plan.changed) {
          // F9: a GM-only store saved before the draft step has no `started`: it is written as started (re-runnable; a no-op once the key is there).
          const raw = obj(deps.readSecret()), needsStart = hasSecret(raw) && !('started' in raw);
          if (needsStart || before.total !== totalActions(party(before).bonus.actions)) await commit(before);
          return {moved: false, journal: before.journal.length, ...(needsStart ? {started: true} : {})};
        }
        await commit(next);
        return {moved: true, journal: next.journal.length};
      });
    }
  };
  return Object.freeze(api);
}

let current = null;
/** The window's handle on the service (main.mjs sets it on ready). Not part of the public api. */
export const useOverland = service => { current = service; };
export const overland = () => current;
