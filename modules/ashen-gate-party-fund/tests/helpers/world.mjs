// A small mocked Foundry world for the 0.3.0 tests: a GM, two players, a stash Actor with items and coins, two characters, world settings that
// behave like Foundry's (register, get, set, onChange) and a storage the legacy-import code can read. Mocked: proves logic and markup, not the live UI.
import {ID} from '../../scripts/core.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

export const LEGACY = 'ashen-gate-utilities';
export const gm = {id: 'gm', name: 'GM', isGM: true, active: true};
export const alice = {id: 'alice', name: 'Alice', isGM: false, active: true};
export const bob = {id: 'bob', name: 'Bob', isGM: false, active: true};

export function buildWorld({stashFlags = {[ID]: {partyStash: true}}, withStash = true, legacyRegistered = [], legacyStored = {}, modules = []} = {}) {
  const handlers = {once: new Map(), on: new Map()}, settings = new Map(), registered = new Set(legacyRegistered), stored = new Map(Object.entries(legacyStored));
  const sent = [], updates = [], hookCalls = [];
  const mkItems = () => {
    const m = new Map();
    return {get: id => m.get(id), get size() { return m.size; }, get contents() { return [...m.values()]; }, [Symbol.iterator]: () => m.values(),
      add(d) { const id = d.id ?? `i${m.size + 1}`; const it = {...structuredClone(d), id, documentName: 'Item', uuid: `Item.${id}`, toObject() { return structuredClone({...this, _id: this.id}); }, async update(u) { for (const [k, v] of Object.entries(u)) if (k === 'system.quantity') this.system.quantity = v; return this; }, async delete() { m.delete(id); return this; }}; m.set(id, it); return it; }};
  };
  const mkActor = (id, name, owner, flags = {}, currency = {cp: 0, sp: 0, ep: 0, gp: 0, pp: 0}) => {
    const a = {id, name, type: owner ? 'character' : 'npc', documentName: 'Actor', statuses: new Set(), effects: [], flags, system: {currency: {...currency}}, ownership: {}, items: mkItems(),
      getFlag: (ns, k) => flags[ns]?.[k], testUserPermission: (u, level) => u.isGM || u.id === owner || level === 'LIMITED',
      async createEmbeddedDocuments(t, list) { return list.map(d => a.items.add(d)); },
      async deleteEmbeddedDocuments(t, ids) { return Promise.all(ids.map(i => a.items.get(i)?.delete())); },
      async update(d) { updates.push({id, d}); for (const [k, v] of Object.entries(d)) { const path = k.split('.'), last = path.pop(); path.reduce((o, p) => o[p], a)[last] = v; } }};
    return a;
  };
  const stash = mkActor('stash', 'Party', null, stashFlags, {cp: 0, sp: 0, ep: 0, gp: 10, pp: 0});
  const wren = mkActor('pcA', '[TEST] Wren', 'alice', {}, {cp: 0, sp: 0, ep: 0, gp: 20, pp: 0}), ash = mkActor('pcB', '[TEST] Ash', 'bob', {}, {cp: 0, sp: 0, ep: 0, gp: 5, pp: 0});
  const users = [gm, alice, bob]; users.get = id => users.find(u => u.id === id);
  const actors = [...(withStash ? [stash] : []), wren, ash]; actors.get = id => actors.find(a => a.id === id);
  const mods = new Map([[ID, {id: ID, active: true, version: MODULE_VERSION}], ...modules]);
  let socketFn = null;
  globalThis.HTMLElement = class {};
  globalThis.foundry = {utils: {randomID: () => `rid${Math.random().toString(36).slice(2, 14)}`}, applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; } }}}};
  globalThis.CONST = {DOCUMENT_OWNERSHIP_LEVELS: {OBSERVER: 2}};
  globalThis.ChatMessage = {create: async d => d, getSpeaker: () => ({})};
  globalThis.game = {user: gm, users, actors, items: mkItems(), time: {worldTime: 5}, modules: mods, tables: [], messages: new Map(), i18n: {localize: x => x},
    settings: {settings: {has: k => registered.has(k)}, storage: {get: () => ({getSetting: key => stored.has(key) ? {key, _source: {value: JSON.stringify(stored.get(key))}} : undefined})},
      register: (ns, key, o) => settings.set(`${ns}.${key}`, {value: o.default, onChange: o.onChange}), get: (ns, key) => settings.get(`${ns}.${key}`)?.value,
      set: async (ns, key, v) => { const x = settings.get(`${ns}.${key}`); x.value = v; stored.set(`${ns}.${key}`, structuredClone(v)); x.onChange?.(v); }},
    socket: {emit: (ch, msg, opts) => sent.push({...msg, _to: opts?.recipients}), on: (ch, fn) => { socketFn = fn; }}};
  globalThis.CONFIG = {DND5E: {skills: {}}, statusEffects: [], Item: {typeLabels: {loot: 'Loot', weapon: 'Weapon'}}};
  globalThis.ui = {notifications: {info() {}, warn: m => hookCalls.push(['warn', m]), error() {}}};
  globalThis.Hooks = {once: (k, fn) => handlers.once.set(k, fn), on: (k, fn) => { handlers.on.set(k, fn); return 1; }, off() {}, callAll: (...a) => hookCalls.push(['callAll', ...a])};
  const as = async (user, fn) => { const was = game.user; game.user = user; try { return await fn(); } finally { game.user = was; } };
  return {handlers, settings, stored, registered, sent, updates, hookCalls, stash, wren, ash, users, actors, mods, as, socket: (...a) => socketFn(...a),
    boot() { handlers.once.get('init')(); handlers.once.get('ready')(); return game.modules.get(ID).api; },
    tick: (ms = 5) => new Promise(r => setTimeout(r, ms))};
}
