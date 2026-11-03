/**
 * The Foundry and dnd5e side of a run: reads creatures from sim-scene tokens, builds the combat, moves tokens and
 * performs actions through dnd5e activities with every dialog bypassed. Everything here runs only on a sim scene, on
 * unlinked tokens' synthetic actors (assertSimScene and the write guard enforce that). Foundry V14 names were checked
 * against the V14 build 367 client source; dnd5e names against release 6.0.6. Lines marked UNVERIFIED were not run live.
 */
import {MODULE_ID, FLAG_RUN, AG_PANEL} from './constants.mjs';
import {key as cellKey, footprint} from './grid.mjs';
import {isolateActor} from './isolate.mjs';

const SUPPORTED = new Set(['attack', 'save', 'damage', 'heal']);
const SKIP_REASONS = {
  cast: 'Cast activities are not supported in this version.', check: 'Ability check activities are not supported in this version.',
  enchant: 'Enchant activities are not supported in this version.', forward: 'Forward activities are not supported in this version.',
  summon: 'Summoning is not supported in this version.', teleport: 'Teleport activities are not supported in this version.',
  transform: 'Transform activities are not supported in this version.', utility: 'Utility activities are not supported in this version.'
};
const asArray = c => (c?.values ? [...c.values()] : Array.isArray(c) ? c : []);

/** Average of a dice formula, from the minimum and maximum results. Returns null when it cannot be read. */
export function averageOf(formula, data = {}, RollClass = globalThis.Roll) {
  try {
    if (!formula) return 0;
    const lo = new RollClass(formula, data).evaluateSync({minimize: true}).total;
    const hi = new RollClass(formula, data).evaluateSync({maximize: true}).total;
    return (lo + hi) / 2;
  } catch { return null; }
}
function partFormula(part) {
  if (part?.custom?.enabled && part.custom.formula) return part.custom.formula;
  if (typeof part?.formula === 'string' && part.formula) return part.formula;
  const dice = part?.number && part?.denomination ? `${part.number}d${part.denomination}` : '';
  return [dice, part?.bonus].filter(Boolean).join(' + ');
}
function averageDamage(activity, data) {
  const parts = activity.type === 'heal' ? [activity.healing].filter(Boolean) : asArray(activity.damage?.parts);
  let total = 0;
  for (const p of parts) { const f = partFormula(p); const a = averageOf(f, data); if (a === null) return null; total += a; }
  return total;
}
const num = v => (Number.isFinite(Number(v)) ? Number(v) : null);

/**
 * The AI's description of one activity, or {skip: reason}. Area spells are marked partial: they affect only the chosen creature.
 */
export function buildOption(actor, item, activity) {
  const type = activity.type;
  if (!SUPPORTED.has(type)) return {skip: SKIP_REASONS[type] ?? `${type} activities are not supported in this version.`};
  const act = activity.activation?.type;
  const slot = act === 'action' ? 'action' : act === 'bonus' ? 'bonus' : null;
  if (!slot) return {skip: 'Only Action and Bonus Action features are used in this version.'};
  const data = activity.getRollData?.({deterministic: true}) ?? actor.getRollData?.() ?? {};
  const avg = averageDamage(activity, data);
  if (avg === null) return {skip: 'Its damage formula could not be read.'};
  const r = activity.range ?? {}, ir = item.system?.range ?? {};
  const units = r.units || ir.units || 'ft';
  const reach = Math.max(5, num(r.reach) ?? num(ir.reach) ?? 5);
  const value = num(r.value) ?? num(ir.value);
  const touchLike = units === 'touch' || units === 'self' || (units === 'ft' && !value);
  const actionType = activity.actionType ?? '';
  const melee = type === 'attack' ? String(actionType).startsWith('m') || (!actionType && touchLike) : touchLike;
  const range = touchLike ? 5 : units === 'mi' ? 5280 * (value ?? 1) : value ?? 5;
  const mod = String(activity.labels?.modifier ?? '').replace(/\s/g, '');
  const toHit = /^[+-]?\d+$/.test(mod) ? Number(mod) : null;
  const ability = [...(activity.save?.ability ?? [])][0];
  const option = {
    key: `${item.id}.${activity.id}`, itemId: item.id, activityId: activity.id, name: item.name, kind: type, slot, melee, reach: melee ? reach : undefined,
    range, selfOnly: units === 'self', leveled: item.type === 'spell' && (item.system?.level ?? 0) > 0,
    toHit: toHit ?? 4, estimated: type === 'attack' && toHit === null, avg,
    saveDc: num(activity.save?.dc?.value) ?? 10, saveAbility: ability ?? 'dex', onSave: activity.damage?.onSave ?? 'none',
    partial: Boolean(activity.target?.template?.type) ? 'Area effects hit only the chosen creature in this version.' : ''
  };
  return {option};
}

/** Can this activity be paid for right now (slot, uses)? Never throws. */
export function affordable(actor, item, activity) {
  try {
    if (activity.canUse === false) return false;
    if (activity.requiresSpellSlot) {
      const lvl = item.system?.level ?? 0;
      const key = globalThis.CONFIG?.DND5E?.spellcasting?.[item.system?.method]?.getSpellSlotKey?.(lvl) ?? `spell${lvl}`;
      if (!(actor.system?.spells?.[key]?.value > 0)) return false;
    }
    const iu = item.system?.uses, au = activity.uses;
    if (iu?.max && !(iu.value > 0)) return false;
    if (au?.max && !(au.value > 0)) return false;
    return true;
  } catch { return true; }
}

/** Options and skipped notes for an actor's items. */
export function readActions(actor) {
  const options = [], skipped = [];
  for (const item of asArray(actor.items)) {
    if (!['weapon', 'spell', 'feat'].includes(item.type)) continue;
    if (item.type === 'weapon' && item.system?.equipped === false) continue;
    if (item.type === 'spell' && item.system?.method === 'spell' && (item.system.level ?? 0) > 0 && item.system.prepared === 0) continue;
    const acts = asArray(item.system?.activities);
    if (/^multiattack$/i.test(item.name)) { skipped.push({name: item.name, reason: 'Multiattack is not modelled in this version: each creature makes one attack per action.'}); continue; }
    for (const activity of acts) {
      const built = buildOption(actor, item, activity);
      if (built.skip) { if (item.type !== 'feat' || acts.length) skipped.push({name: item.name, reason: built.skip}); continue; }
      built.option.affordable = affordable(actor, item, activity);
      if (built.option.partial) skipped.push({name: item.name, reason: built.option.partial});
      options.push(built.option);
    }
  }
  return {options, skipped};
}

const damageList = (rolls, E = globalThis) => {
  const agg = E.dnd5e?.dice?.aggregateDamageRolls;
  const list = agg ? agg(rolls, {respectProperties: true}) : rolls;
  const healing = E.CONFIG?.DND5E?.healingTypes ?? {};
  return list.map(r => ({value: Math.max(0, r.total) * (r.options?.type in healing ? -1 : 1), type: r.options?.type, properties: new Set(r.options?.properties ?? [])}));
};
const hpOf = actor => { const hp = actor.system.attributes.hp; return (hp.value ?? 0) + (hp.temp ?? 0); };

/**
 * Builds the world the engine drives. `tokens` are TokenDocuments of the participants (id -> {side, params}).
 */
export function createFoundryWorld({scene, parts, rules, speed = () => 'watch', chatGuard = fn => fn(), mark = () => {}, env = globalThis}) {
  const tokens = new Map(parts.map(p => [p.tokenId, scene.tokens.get(p.tokenId)]));
  const meta = new Map(parts.map(p => [p.tokenId, p]));
  const grid = scene.grid;
  const cellFt = Number(grid.distance) || 5;
  const rect = scene.dimensions?.sceneRect;
  const out = new Map();
  let combat = null;
  const cellOf = td => grid.getOffset({x: td.x + 1, y: td.y + 1});
  const topLeft = cell => grid.getTopLeftPoint(cell);
  const center = cell => grid.getCenterPoint(cell);
  const unitW = td => Math.max(1, Math.round(td.width)), unitH = td => Math.max(1, Math.round(td.height));
  const backend = name => env.CONFIG?.Canvas?.polygonBackends?.[name];
  const collides = (kind, a, b) => { try { return Boolean(backend(kind)?.testCollision(center(a), center(b), {type: kind, mode: 'any'})); } catch { return false; } };

  function stateOf(td) {
    if (out.has(td.id)) return out.get(td.id);
    const a = td.actor, hp = a.system.attributes.hp.value, death = a.system.attributes.death;
    if (hp > 0) return 'up';
    if (!death) return 'dead';
    return (death.failure ?? 0) >= 3 ? 'dead' : 'down';
  }
  function snapshot(td) {
    const a = td.actor, sys = a.system, m = meta.get(td.id);
    const acts = readActions(a);
    const saves = Object.fromEntries(Object.entries(sys.abilities ?? {}).map(([k, v]) => [k, Number(v?.save?.value ?? v?.mod ?? 0)]));
    return {
      id: td.id, name: td.name, side: m.side, params: m.params, cell: cellOf(td), w: unitW(td), h: unitH(td),
      hp: sys.attributes.hp.value, maxHp: sys.attributes.hp.max, tempHp: sys.attributes.hp.temp ?? 0, ac: sys.attributes.ac?.value ?? 10,
      speedFt: Number(sys.attributes.movement?.walk) || Number(sys.attributes.movement?.fly) || 30, state: stateOf(td), statuses: [...(a.statuses ?? [])], saves,
      options: acts.options, skipped: acts.skipped, deathSaves: Boolean(sys.attributes.death)
    };
  }

  const api = {
    grid: {
      cellFt, inBounds: c => { const p = topLeft(c); return !rect || (p.x >= rect.x && p.y >= rect.y && p.x < rect.x + rect.width && p.y < rect.y + rect.height); },
      blocked: (a, b) => collides('move', a, b), sees: (a, b) => !collides('sight', a, b)
    },
    async creatures() {
      return [...tokens.values()].map(snapshot);
    },
    async obstacles() {
      const cells = [];
      for (const td of asArray(scene.tokens)) if (!tokens.has(td.id)) cells.push(...footprint(cellOf(td), unitW(td), unitH(td)));
      return cells;
    },
    async start({surprisedIds = [], fullStart = true}) {
      const notes = [];
      await chatGuard(async () => {
        mark('preparing the copies');
        for (const td of tokens.values()) notes.push(...await isolateActor(td.actor, td.name));
        if (fullStart) {
          for (const td of tokens.values()) {
            try { await td.actor.longRest({dialog: false, chat: false, newDay: true, advanceTime: false, advanceBastionTurn: false}); }
            catch (err) { const hp = td.actor.system.attributes.hp; await td.actor.update({'system.attributes.hp.value': hp.max, 'system.attributes.hp.temp': 0}); console.warn(`${MODULE_ID} | long rest failed for ${td.name}; restored HP only`, err); }
          }
        }
        mark('creating the combat');
        combat = await env.Combat.create({scene: scene.id, active: true, flags: {[MODULE_ID]: {[FLAG_RUN]: scene.id}}});
        await combat.createEmbeddedDocuments('Combatant', [...tokens.values()].map(td => ({tokenId: td.id, sceneId: scene.id, actorId: td.actorId})));
        for (const id of surprisedIds) await tokens.get(id)?.actor?.toggleStatusEffect('surprised', {active: true});
        mark('rolling initiative');
        await combat.rollInitiative(combat.combatants.map(c => c.id));
        for (const id of surprisedIds) await tokens.get(id)?.actor?.toggleStatusEffect('surprised', {active: false});
        mark('starting the combat');
        await combat.startCombat();
      });
      return {round: combat.round, id: combat.combatant?.tokenId, notes};
    },
    async nextTurn() { mark('the next turn'); await chatGuard(() => combat.nextTurn()); return {round: combat.round, id: combat.combatant?.tokenId}; },
    /** Deletes the sim's combat. Never Combat#endCombat: in V14 that opens an "End Combat?" dialog and waits for an answer. */
    async end() { mark('ending the combat'); if (combat) { const c = combat; combat = null; try { await chatGuard(() => c.delete()); } catch (err) { console.warn(`${MODULE_ID} | could not delete the sim combat (Reset scene… removes it)`, err); } } },
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    async focus(id) {
      const td = tokens.get(id);
      try { const c = center(cellOf(td)); await env.canvas?.animatePan?.({x: c.x, y: c.y, duration: 250}); } catch { /* panning is cosmetic */ }
    },
    async markOut(id, why) {
      out.set(id, why);
      const td = tokens.get(id), c = combat?.combatants.find(x => x.tokenId === id);
      await chatGuard(async () => {
        if (c) await c.update({defeated: true});
        if (why === 'dead') await td.actor.toggleStatusEffect('dead', {active: true, overlay: true});
      });
    },
    async move(id, cells) {
      const td = tokens.get(id);
      const waypoints = cells.map(c => { const p = topLeft(c); return {x: p.x, y: p.y}; });
      const animate = speed() === 'watch';
      try {
        mark('moving');
        const done = await chatGuard(() => td.move(waypoints, {method: 'api', animate, showRuler: false, pan: false}));
        return {completed: done !== false};
      } catch (err) { console.warn(`${MODULE_ID} | move failed`, err); return {completed: false}; }
    },
    async deathSave(id) {
      const a = tokens.get(id).actor;
      mark('a death save');
      const rolls = await chatGuard(() => a.rollDeathSave({agPanel: AG_PANEL}, {configure: false}, {create: false}));
      const death = a.system.attributes.death;
      const r = rolls?.[0];
      const out_ = death.failure >= 3 ? 'dead' : death.success >= 3 ? 'stable' : r?.total >= 10 ? 'success' : 'failure';
      return {total: r?.total ?? 0, outcome: out_, successes: death.success ?? 0, failures: death.failure ?? 0};
    },
    async perform(id, option, targetId) {
      const td = tokens.get(id), tt = tokens.get(targetId);
      const activity = td.actor.items.get(option.itemId)?.system?.activities?.get(option.activityId);
      if (!activity || !tt) return {ok: false, reason: 'The feature or its target is no longer there.'};
      const create = rules.chatCards === true;
      const msg = {create};
      const roll = {agPanel: AG_PANEL};
      const noDialog = {configure: false};
      return chatGuard(async () => {
        // dnd5e takes the target AC from the roll config below, so targeting is only needed for the chat card. Skipping it
        // leaves the GM's own targets alone and keeps targeting helpers from other modules out of the run.
        if (rules.chatCards === true) { mark('targeting'); tt.object?.setTarget?.(true, {releaseOthers: true}); }
        mark(`using ${option.name}`);
        const used = await activity.use({subsequentActions: false, create: {measuredTemplate: false}, ...roll}, noDialog, msg);
        if (!used) return {ok: false, reason: 'It could not be used (out of uses, slots or ammunition?).'};
        const before = hpOf(tt.actor), hpBefore = tt.actor.system.attributes.hp.value;
        const types = rolls => [...new Set(rolls.map(r => r.options?.type).filter(Boolean))];
        const apply = async (rolls, multiplier) => { if (multiplier > 0) await tt.actor.applyDamage(damageList(rolls, env), {multiplier, isDelta: true}); };
        const finish = async (type, details) => {
          await afterDamage(tt);
          const after = tt.actor.system.attributes.hp.value;
          return {ok: true, type, details, targetHp: {before: hpBefore, after}, hpTotalBefore: before};
        };
        if (option.kind === 'heal') {
          const rolls = await activity.rollDamage({...roll}, noDialog, msg);
          if (!rolls?.length) return {ok: false, reason: 'The healing roll returned nothing.'};
          await apply(rolls, 1);
          const r = await finish('heal', {});
          r.details.amount = Math.max(0, r.targetHp.after - r.targetHp.before);
          return r;
        }
        if (option.kind === 'attack') {
          const attack = await activity.rollAttack({target: tt.actor.system.attributes.ac?.value, ...roll}, noDialog, msg);
          const a = attack?.[0];
          if (!a) return {ok: false, reason: 'The attack roll returned nothing.'};
          const ac = tt.actor.system.attributes.ac?.value ?? 10;
          const crit = Boolean(a.isCritical), fumble = Boolean(a.isFumble), hit = crit || (!fumble && a.total >= ac);
          let dmg = 0, dt = [];
          if (hit) {
            const rolls = await activity.rollDamage({isCritical: crit, ...roll}, noDialog, msg);
            if (rolls?.length) { await apply(rolls, 1); dt = types(rolls); }
          }
          const r = await finish('attack', {total: a.total, ac, hit, crit, fumble, damage: 0, damageTypes: dt});
          dmg = Math.max(0, r.hpTotalBefore - hpOf(tt.actor));
          r.details.damage = dmg;
          return r;
        }
        if (option.kind === 'save') {
          const saves = await tt.actor.rollSavingThrow({ability: option.saveAbility, target: option.saveDc, ...roll}, noDialog, {create: false});
          const s = saves?.[0];
          if (!s) return {ok: false, reason: 'The saving throw returned nothing.'};
          const success = s.total >= option.saveDc;
          const mult = success ? (option.onSave === 'half' ? 0.5 : 0) : 1;
          let dt = [];
          if (activity.damage?.parts?.length || option.avg) {
            const rolls = await activity.rollDamage({...roll}, noDialog, msg);
            if (rolls?.length) { await apply(rolls, mult); dt = types(rolls); }
          }
          const r = await finish('save', {ability: option.saveAbility, dc: option.saveDc, total: s.total, success, damage: 0, damageTypes: dt});
          r.details.damage = Math.max(0, r.hpTotalBefore - hpOf(tt.actor));
          return r;
        }
        const rolls = await activity.rollDamage({...roll}, noDialog, msg);
        if (!rolls?.length) return {ok: false, reason: 'The damage roll returned nothing.'};
        await apply(rolls, 1);
        const r = await finish('damage', {damage: 0, damageTypes: types(rolls)});
        r.details.damage = Math.max(0, r.hpTotalBefore - hpOf(tt.actor));
        return r;
      });
    }
  };

  /** A creature that drops to 0 HP and has no death saves is dead: mark it so the tracker and the token show it. */
  async function afterDamage(td) {
    const a = td.actor;
    if (a.system.attributes.hp.value > 0 || a.system.attributes.death) return;
    if (!a.statuses?.has?.('dead')) await a.toggleStatusEffect('dead', {active: true, overlay: true});
    const c = combat?.combatants.find(x => x.tokenId === td.id);
    if (c && !c.defeated) await c.update({defeated: true});
  }
  api.combat = () => combat;
  return api;
}
