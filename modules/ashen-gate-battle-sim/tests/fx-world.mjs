/** A mocked Foundry token scene for the effects tests: synthetic [TEST] creatures, effects as plain objects. */
import {createFoundryWorld} from '../scripts/foundry-world.mjs';

export function mkEffect(over = {}) {
  const data = {name: 'Prone', statuses: ['prone'], transfer: false, disabled: false, duration: {value: null, units: 'seconds', expiry: null}, system: {changes: []}, flags: {}, ...over};
  return {...data, toObject: () => structuredClone(data)};
}

export function mkScene({worldRules = {}, immune = [], ac = 12, attackTotal = 18, saveTotal = 5, extraEffects = {}, linkOnSave, riderSaveTotal = 5, escapeDc = null, targetStatuses = [], attackerStatuses = [], gapCells = 1, targetEffects = [], saveEndsFlag, concentrating = null, spellConcentration = false} = {}) {
  const calls = [];
  const effectDocs = new Map();
  const mkActor = (id, hp, extra = {}) => {
    const a = {
      id, name: id, system: {attributes: {hp: {value: hp, max: hp, temp: 0}, ac: {value: ac}, movement: {speeds: {walk: 30}}}, abilities: {}, traits: {ci: {value: new Set(id === 'vic' ? immune : [])}}},
      items: new Map(), effects: [], statuses: new Set(id === 'vic' ? [...targetStatuses, ...(concentrating ? ['concentrating'] : [])] : attackerStatuses),
      async applyDamage(d, o) { const dmg = d.reduce((n, x) => n + x.value, 0) * (o.multiplier ?? 1); a.system.attributes.hp.value = Math.max(0, a.system.attributes.hp.value - dmg); },
      async toggleStatusEffect() {},
      async createEmbeddedDocuments(kind, list) { calls.push(['create', id, kind, list]); for (const d of list) { const doc = {...d, id: `e${a.effects.length + 1}`, delete: async () => { calls.push(['delete', id, d.name]); a.effects = a.effects.filter(x => x !== doc); for (const s of d.statuses ?? []) a.statuses.delete(s); }}; a.effects.push(doc); for (const s of d.statuses ?? []) a.statuses.add(s); } return list; },
      async rollSavingThrow(c) { calls.push(['save', id, c]); return [{total: c.ability === 'str' ? riderSaveTotal : saveTotal}]; },
      ...(id === 'vic' && concentrating ? {async rollConcentration(c) { calls.push(['concentration', c]); return [{total: concentrating.total}]; }, async endConcentration() { calls.push(['endConcentration']); a.statuses.delete('concentrating'); }} : {}),
      ...extra
    };
    return a;
  };
  const attacker = mkActor('att', 30), victim = mkActor('vic', 40);
  const prone = mkEffect();
  const effects = {prone, grapple: mkEffect({name: 'Grappled', statuses: ['grappled'], duration: {value: null, units: 'seconds', expiry: null}}), blind: mkEffect({name: 'Blinded', statuses: ['blinded'], duration: {value: null, units: 'seconds', expiry: 'targetEnd'}}), ...extraEffects};
  const link = (key, onSave) => ({_id: key, ...(onSave === undefined ? {} : {onSave}), getEffect: async () => effects[key]});
  const roll = (total, extra = {}) => [{total, options: {type: 'slashing'}, isCritical: false, isFumble: false, ...extra}];
  const attackAct = {id: 'a1', type: 'attack', activation: {type: 'action'}, effects: [link('prone')], damage: {parts: [1]}, uuid: 'Item.i1.Activity.a1',
    async use() { return {ok: true}; }, async rollAttack(c) { calls.push(['rollAttack', c]); return roll(attackTotal); }, async rollDamage(c) { calls.push(['rollDamage', c]); return roll(4); }, getAppliedEffectChanges: () => ({})};
  const riderAct = {id: 'r1', type: 'save', activation: {type: ''}, effects: [link('prone', false)], save: {ability: new Set(['str']), dc: {value: 14}}, damage: {parts: []}};
  const checkAct = escapeDc ? {id: 'c1', type: 'check', activation: {type: ''}, check: {ability: 'str', associated: new Set(['ath', 'acr']), dc: {formula: String(escapeDc)}}} : null;
  const saveAct = {id: 's1', type: 'save', activation: {type: 'action'}, effects: [link('blind', linkOnSave)], save: {ability: new Set(['dex']), dc: {value: 13}}, damage: {parts: [1], onSave: 'half'}, duration: {concentration: spellConcentration}, uuid: 'Item.i2.Activity.s1',
    async use() { return {ok: true}; }, async rollDamage() { return roll(6); }, getAppliedEffectChanges: () => ({})};
  const mkItem = (id, acts, flags = {}) => ({flags: {'ashen-gate-battle-sim': flags}, getFlag: (m, k) => flags[k], id, name: `[TEST] ${id}`, type: 'feat', uuid: `Item.${id}`, system: {activities: new Map(acts.map(a => [a.id, a]))}, effects: { get: k => effects[k] }});
  attacker.items.set('i1', mkItem('i1', [attackAct, ...(escapeDc ? [checkAct] : [])]));
  attacker.items.set('i2', mkItem('i2', [saveAct], saveEndsFlag === undefined ? {} : {saveEnds: saveEndsFlag}));
  attacker.items.set('i3', mkItem('i3', [{...attackAct, id: 'a3', effects: [link('grapple')]}, ...(checkAct ? [checkAct] : []), riderAct]));
  const tokens = new Map([['att', {id: 'att', name: 'att', actor: attacker, x: 0, y: 0, width: 1, height: 1}], ['vic', {id: 'vic', name: 'vic', actor: victim, x: 100 * gapCells, y: 0, width: 1, height: 1}]]);
  const scene = {id: 'S', tokens: Object.assign(new Map(tokens), {}), grid: {distance: 5, getOffset: p => ({i: Math.floor(p.y / 100), j: Math.floor(p.x / 100)}), getTopLeftPoint: c => ({x: c.j * 100, y: c.i * 100}), getCenterPoint: c => ({x: c.j * 100 + 50, y: c.i * 100 + 50})}};
  const world = createFoundryWorld({scene, parts: [{tokenId: 'att', side: 'a', params: {}}, {tokenId: 'vic', side: 'b', params: {}}], rules: worldRules, env: {CONFIG: {DND5E: {healingTypes: {healing: 1}}}}});
  for (const c of targetEffects) victim.effects.push({...c, getFlag: undefined});
  return {world, calls, attacker, victim, effects};
}
export const atk = (itemId, activityId, kind = 'attack') => ({itemId, activityId, kind, key: `${itemId}.${activityId}`, name: itemId, avg: 4, saveAbility: 'dex', saveDc: 13, onSave: 'half'});
