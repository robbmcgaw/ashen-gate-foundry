// Mocked Foundry pieces shared by the Dock tests: a settings store that behaves like Foundry's (registered defaults, Setting rows
// with user ids, client settings in localStorage text) and small module/registry builders. Proves logic, not the live V14 UI.
import {fakeStorage} from '../../../scripts/kit-tests/fake-dom.mjs';

export function makeGame({isGM = true, userId = 'u1', modules = new Map(), rows = [], storage = fakeStorage(), registered = []} = {}) {
  const regs = new Map(registered.map(k => [k, {}]));
  const world = rows.map(r => ({user: null, ...r}));
  const calls = [];
  const coll = {
    getSetting: (key, user = null) => world.find(r => r.key === key && (r.user ?? null) === (user ?? null)),
    find: fn => world.find(fn)
  };
  const settings = {
    settings: {has: id => regs.has(id)},
    storage: new Map([['world', coll], ['user', coll]]),
    register(ns, key, cfg) { regs.set(`${ns}.${key}`, cfg); },
    registerMenu() {},
    get(ns, key) {
      const id = `${ns}.${key}`, cfg = regs.get(id);
      if (!cfg) throw new Error(`not registered ${id}`);
      if (cfg.scope === 'client') { const t = storage.getItem(id); return t === null ? cfg.default : JSON.parse(t); }
      const row = world.find(r => r.key === id && (cfg.scope === 'user' ? r.user === userId : r.user === null));
      return row ? row.value : cfg.default;
    },
    async set(ns, key, value) {
      const id = `${ns}.${key}`, cfg = regs.get(id);
      if (!cfg) throw new Error(`not registered ${id}`);
      calls.push([ns, key, value]);
      if (cfg.scope === 'client') storage.setItem(id, JSON.stringify(value));
      else {
        const user = cfg.scope === 'user' ? userId : null;
        const row = world.find(r => r.key === id && r.user === user);
        if (row) row.value = value; else world.push({key: id, user, value});
      }
      cfg.onChange?.(value, {}, userId);
      return value;
    }
  };
  return {user: {isGM, id: userId}, users: new Map(), modules, settings, calls, world, storage};
}

export const mod = (api, extra = {}) => ({active: true, api, ...extra});
export const accessApi = (open, {on = true, audience = 'player'} = {}) => ({
  open,
  playerAccess: {contract: 'ag-player-access/1', getState: () => ({contract: 'ag-player-access/1', audience, playerAccessEnabled: on})}
});
export const tick = () => new Promise(r => setTimeout(r, 0));
export const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
export const MANAGER = 'ashen-gate-manager';
