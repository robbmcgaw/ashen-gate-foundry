/** A fake world for the engine: synthetic [TEST] creatures on an open grid with a scripted d20 and fixed damage. */
import {openGrid, gapCells} from '../scripts/grid.mjs';

export const sword = {key: 'sword', name: 'Shortsword', kind: 'attack', slot: 'action', melee: true, reach: 5, range: 5, leveled: false, toHit: 4, avg: 5, affordable: true};
export const bow = {key: 'bow', name: 'Shortbow', kind: 'attack', slot: 'action', melee: false, range: 80, leveled: false, toHit: 4, avg: 4, affordable: true};
export const claw = {key: 'claw', name: 'Claw', kind: 'attack', slot: 'action', melee: true, reach: 5, range: 5, leveled: false, toHit: 4, avg: 3, affordable: true};
export const bite = {key: 'bite', name: 'Bite', kind: 'attack', slot: 'action', melee: true, reach: 5, range: 5, leveled: false, toHit: 4, avg: 6, affordable: true};
export const multi = {key: 'multi', name: 'Multiattack', kind: 'multi', slot: 'action', melee: true, leveled: false, affordable: true, variants: [[{option: bite, count: 1}, {option: claw, count: 2}]]};
export const breath = {key: 'breath', name: 'Ash Gout', kind: 'save', slot: 'action', melee: false, range: 0, leveled: false, avg: 12, saveDc: 15, saveAbility: 'con', onSave: 'half', affordable: true, area: {shape: 'cone', size: 30, width: 5, origin: 'self'}};
export const mend = {key: 'mend', name: 'Healing Word', kind: 'heal', slot: 'bonus', melee: false, range: 60, leveled: true, avg: 6, affordable: true};

export function creature(id, name, side, cell, over = {}) {
  return {id, name, side, cell, w: 1, h: 1, hp: 10, maxHp: 10, tempHp: 0, ac: 12, speedFt: 30, state: 'up', statuses: [], saves: {}, options: [sword], params: {target: 'nearest', stance: 'aggressive', spells: 'conserve', healBelow: 35, fleeAt: 0, prefer: 'any'}, skipped: [], deathSaves: false, ...over};
}

export function fakeWorld(list, {rolls = [], grid = openGrid(), obstacles = [], markers = null} = {}) {
  const cs = new Map(list.map(c => [c.id, c]));
  let queue = [...rolls], turnIdx = 0, round = 1, order = [];
  const d20 = () => queue.length ? queue.shift() : 12;
  const log = {moves: [], performs: [], sleeps: [], focus: [], starts: []};
  const state = c => (c.hp > 0 ? 'up' : c.deathSaves ? 'down' : 'dead');
  return {
    log, grid: {cellFt: 5, inBounds: grid.inBounds, blocked: grid.blocked, sees: grid.sees},
    async creatures() { return [...cs.values()].map(c => ({...structuredClone({...c, options: undefined}), options: c.options.map(o => ({...o}))})); },
    async obstacles() { return obstacles; },
    ...(markers ? {async markers() { return markers.map(m => ({w: 1, h: 1, ...m})); }} : {}),
    async start(arg = {}) { log.starts.push(arg); for (const id of arg.restrainedIds ?? []) { const c = cs.get(id); c.restrainedFrom = c.speedFt; c.speedFt = 0; c.statuses = [...c.statuses, 'restrained']; } order = [...cs.values()].sort((a, b) => a.id.localeCompare(b.id)).map(c => c.id); turnIdx = 0; round = 1; return {round, id: order[0]}; },
    async nextTurn() { turnIdx++; if (turnIdx >= order.length) { turnIdx = 0; round++; } return {round, id: order[turnIdx]}; },
    isLastTurn() { return turnIdx === order.length - 1; },
    async refillLegendary(id) { const c = cs.get(id); if (c.legendary) c.legendary.value = c.legendary.max; },
    async end() {}, async sleep(ms) { log.sleeps.push(ms); }, async focus(id) { log.focus.push(id); },
    async markOut(id, why) { cs.get(id).state = why; },
    async move(id, cells) { log.moves.push([id, cells.length]); cs.get(id).cell = cells.at(-1); return {completed: true}; },
    async deathSave(id) { const c = cs.get(id); c.ds = (c.ds ?? 0) + 1; return {total: 10, outcome: 'failure', successes: 0, failures: c.ds}; },
    async perform(id, opt, targetId, extra = {}) {
      const me = cs.get(id), t = cs.get(targetId);
      log.performs.push([id, opt.key, targetId, extra.targetIds]);
      if (opt.slot === 'legendary' && me.legendary) me.legendary.value -= opt.cost ?? 1;
      if (opt.kind === 'save') {
        const entries = (extra.targetIds ?? [targetId]).map(tid => { const x = cs.get(tid), before = x.hp; const ok = d20() + (x.saves?.[opt.saveAbility] ?? 0) >= opt.saveDc; const dmg = ok ? Math.floor(opt.avg / 2) : opt.avg; x.hp = Math.max(0, x.hp - dmg); x.state = state(x); return {targetId: tid, details: {ability: opt.saveAbility, dc: opt.saveDc, total: 0, success: ok, damage: dmg, damageTypes: ['fire']}, targetHp: {before, after: x.hp}}; });
        return {ok: true, type: 'save', entries};
      }
      if (opt.kind === 'surge') { me.surged = (me.surged ?? 0) + 1; return {ok: true, type: 'surge', details: {}, targetHp: {before: me.hp, after: me.hp}}; }
      if (opt.kind === 'free') { t.speedFt = t.restrainedFrom ?? 30; t.statuses = t.statuses.filter(s => s !== 'restrained'); return {ok: true, type: 'free', details: {}, targetHp: {before: t.hp, after: t.hp}}; }
      if (opt.kind === 'escape') { me.held = false; me.escape = null; me.statuses = []; return {ok: true, type: 'escape', details: {skill: 'ath', total: 17, dc: 16, success: true, freed: ['Grappled']}, targetHp: {before: me.hp, after: me.hp}}; }
      if (opt.kind === 'stabilize') { t.stabilized = true; t.state = 'stable'; return {ok: true, type: 'stabilize', details: {total: 12, dc: 10, success: true}, targetHp: {before: t.hp, after: t.hp}}; }
      if (opt.kind === 'heal') { const before = t.hp; t.hp = Math.min(t.maxHp, t.hp + opt.avg); t.state = state(t); return {ok: true, type: 'heal', details: {amount: t.hp - before}, targetHp: {before, after: t.hp}}; }
      const n = d20(), total = n + opt.toHit, hit = n === 20 || (n !== 1 && total >= t.ac);
      const before = t.hp;
      if (hit) t.hp = Math.max(0, t.hp - opt.avg);
      t.state = state(t);
      return {ok: true, type: 'attack', details: {total, ac: t.ac, hit, crit: n === 20, fumble: n === 1, damage: hit ? opt.avg : 0, damageTypes: ['slashing']}, targetHp: {before, after: t.hp}};
    }
  };
}
export const setupFor = (sides = ['a', 'b'], rules = {}, {surprised = [], objectives = {}} = {}) => ({sides: sides.map(k => ({key: k, name: `Side ${k.toUpperCase()}`, params: {}, surprised: surprised.includes(k), ...(objectives[k] ? {objective: objectives[k]} : {})})), assignments: {}, rules: {fullStart: true, fledDefeated: true, roundCap: 30, chatCards: false, pan: false, ...rules}});
