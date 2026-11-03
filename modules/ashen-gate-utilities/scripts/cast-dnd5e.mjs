/* ---- 0.43.0 The Cast step: what dnd5e 6.0.6 offers for one use, read from the live activity (needs dnd5e globals; fail-soft). ----
   Each section mirrors a part of ActivityUsageDialog (module/applications/activity/activity-usage-dialog.mjs): scaling (spell slot choice or scaling value),
   concentration, consumption and creation. Wording comes from dnd5e's own language keys, costs from `ConsumptionTargetData#getConsumptionLabels`, the damage
   and healing at a level from `Activity#getDamageConfig` on `Item#scaledClone`, and range, target and duration from the clone's prepared `labels`.
   Anything unexpected throws CastUnsupported and the panel hands the use to dnd5e's own dialog; nothing is repaired. */
import {getPath, shouldDisplay, plainText, concentrationNotice, diffReadings} from './cast-core.mjs';

export class CastUnsupported extends Error {}
const bad = why => { throw new CastUnsupported(why); };
const safe = (fn, fb) => { try { return fn(); } catch { return fb; } };

/** A dnd5e language string; `fallback` when the key is missing. */
export function loc(key, fallback, data) {
  let v = key;
  try { v = data && typeof game.i18n.format === 'function' ? game.i18n.format(key, data) : game.i18n.localize(key); } catch { v = key; }
  return v && v !== key ? v : fallback;
}
const levelName = level => loc(`DND5E.SpellLevel${level}`, CONFIG.DND5E?.spellLevels?.[level] ?? `Level ${level}`);

/* ---------- scaling: the spell slot choice or the scaling value ---------- */
function slotSection(activity, draft, show) {
  const item = activity.item, actor = item.actor, spells = actor?.system?.spells;
  if (!activity.requiresSpellSlot || draft.scaling === false || !show('scaling')) return null;
  if (!spells || typeof spells !== 'object') bad('no spell slots');
  const minimumLevel = item.system.level ?? 1;
  const maximumLevel = Object.values(spells).reduce((max, d) => (d.max ? Math.max(max, d.level) : max), 0);
  const method = CONFIG.DND5E?.spellcasting?.[item.system.method];
  const consumeSlot = draft.consume === true || Boolean(draft.consume?.spellSlot);
  let value = (spells[draft.spell?.slot]?.value || !consumeSlot) ? draft.spell?.slot : null;
  const options = [];
  for (const [key, slot] of Object.entries(spells)) {
    if (!slot.max || slot.level < minimumLevel || slot.level > maximumLevel || !slot.type) continue;
    if (method?.exclusive?.spells && item.system.method !== slot.type) continue;
    const model = CONFIG.DND5E?.spellcasting?.[slot.type];
    if (model?.exclusive?.slots && item.system.method !== slot.type) continue;
    const name = model?.isSingleLevel ? slot.level : slot.label;
    const type = String(slot.type);
    const label = loc(`DND5E.SpellLevel${type.charAt(0).toUpperCase()}${type.slice(1)}`, `${name ?? levelName(slot.level)} (${slot.value} left)`, {level: name, n: slot.value});
    const disabled = slot.value === 0 && consumeSlot;
    if (!disabled && !value) value = key;
    options.push({value: key, label, disabled, level: slot.level, remaining: slot.value, max: slot.max, type, levelLabel: type === 'spell' ? levelName(slot.level) : `${levelName(slot.level)} (${loc(model?.label ?? '', model?.label ?? type)})`});
  }
  for (const o of options) o.selected = o.value === value;
  return {
    name: 'spell.slot', label: loc('DND5E.SpellCastUpcast', 'Cast at Level'), value, options,
    noneLeft: !options.some(o => !o.disabled),
    noneText: loc('DND5E.SpellCastNoSlotsLeft', `You have no available spell slots with which to cast ${item.name}!`, {name: item.name}),
    remaining: options.map(o => `${o.levelLabel}: ${o.remaining} of ${o.max}`).join(' · ')
  };
}
function scalingSection(activity, draft, show) {
  if (activity.requiresSpellSlot || draft.scaling === false || !show('scaling')) return null;
  const scale = activity.consumption?.scaling;
  if (!scale?.allowed) return null;
  let max = Infinity;
  if (scale.max) {
    const simplify = globalThis.dnd5e?.utils?.simplifyBonus;
    const rollData = safe(() => activity.getRollData({deterministic: true}), {});
    max = typeof simplify === 'function' ? simplify(scale.max, rollData) : Number(scale.max);
    if (!Number.isFinite(max) && max !== Infinity) bad('scaling maximum unreadable');
  }
  if (!(max > 1)) return null;
  return {name: 'scalingValue', label: loc('DND5E.ScalingValue', 'Scaling Value'), value: Math.min(Math.max((draft.scaling ?? 0) + 1, 1), max), max, showRange: Number.isFinite(max)};
}

/* ---------- concentration ---------- */
function concentrationSection(activity, draft, show) {
  const item = activity.item, actor = item.actor;
  if (!activity.requiresConcentration || safe(() => game.settings.get('dnd5e', 'disableConcentration'), false) || !show('concentration')) return null;
  const begin = draft.concentration?.begin === true;
  const effects = [...(actor?.concentration?.effects ?? [])];
  const existing = effects.map(effect => {
    const src = safe(() => effect.getFlag('dnd5e', 'item'), null);
    return {value: effect.id, label: src?.data?.name ?? safe(() => actor.items.get(src?.id)?.name, null) ?? loc('DND5E.CONCENTRATION.NoSource', 'Concentration with no source')};
  });
  const limit = Number(actor?.system?.attributes?.concentration?.limit ?? 0);
  const optional = existing.length < limit;
  // A select without a blank option submits its first choice, as dnd5e's own form does; show and use what is shown.
  const end = draft.concentration?.end || (begin && existing.length && !optional ? existing[0].value : '');
  const section = {begin, beginLabel: loc('DND5E.Concentration', 'Concentration'), existing, limit, optional, end, endLabel: loc('DND5E.CONCENTRATION.Action.End', 'End concentration on'), endOptions: [], notes: []};
  if (begin && existing.length) {
    section.endOptions = optional ? [{value: '', label: 'Keep all'}, ...existing] : existing;
    section.notes.push(loc(`DND5E.CONCENTRATION.Limit.${optional ? 'Optional' : 'Hard'}`, ''));
  }
  section.notice = concentrationNotice({begin, end, existing, limit, itemName: item.name, zeroText: loc('DND5E.CONCENTRATION.Limit.Zero', ''), optionalText: ''});
  return section;
}

/* ---------- consumption ---------- */
function consumptionSection(activity, draft, show) {
  const item = activity.item, actor = item.actor, rows = [], notes = [];
  const activationConfig = CONFIG.DND5E?.activityActivationTypes?.[activity.activation?.type];
  if (activationConfig?.consume && show('consume.action')) {
    const {property} = activationConfig.consume;
    const contains = (activity.consumption?.targets ?? []).find(t => t.type === 'attribute' && t.target === `${property}.value`);
    const current = getPath(actor?.system, property);
    if (current && !contains) {
      const value = draft.consume !== false && draft.consume?.action !== false;
      const cost = activity.activation?.value ?? 1;
      const type = loc(activationConfig.label ?? '', activationConfig.label ?? 'action');
      rows.push({name: 'consume.action', kind: 'action', value, warn: current.value < cost && value,
        label: loc('DND5E.CONSUMPTION.Type.Action.Prompt', `Spend ${type}`, {type}),
        hint: plainText(loc('DND5E.CONSUMPTION.Type.Action.PromptHint', `${current.value} available, costs ${cost}`, {available: current.value, cost}))});
    }
  }
  if (activity.requiresSpellSlot && activity.consumption?.spellSlot && show('consume.spellSlot') && !draft.cause) {
    rows.push({name: 'consume.spellSlot', kind: 'slot', value: Boolean(draft.consume?.spellSlot), warn: false, label: loc('DND5E.SpellCastConsume', 'Consume Spell Slot?'), hint: ''});
  }
  if (show('consume.resources')) {
    const consume = getPath(draft, 'consume.resources'), isArray = Array.isArray(consume);
    for (const [index, target] of [...(activity.consumption?.targets ?? [])].entries()) {
      if (target.hasZeroCost(draft)) continue;
      const value = (isArray && consume.includes(index)) || (!isArray && consume !== false && draft.consume !== false);
      const labels = target.getConsumptionLabels(draft, {consumed: value});
      const label = plainText(labels?.label) || plainText(loc(CONFIG.DND5E?.activityConsumptionTypes?.[target.type]?.label ?? '', ''));
      if (!label) bad('a cost has no label');
      rows.push({name: `consume.resources.${index}`, kind: 'resource', index, value, label, hint: plainText(labels?.hint), warn: value ? Boolean(labels?.warn) : false});
      for (const n of labels?.notes ?? []) if (n?.message) notes.push({type: n.type === 'warn' ? 'warn' : 'info', text: plainText(n.message)});
    }
  }
  return {rows, notes};
}

/* ---------- creation ---------- */
function creationSection(activity, draft, show) {
  if (draft.create === false || !activity.target?.template?.type || !show('create.measuredTemplate')) return null;
  const shape = activity.target.template.label;
  return {name: 'create.measuredTemplate', value: draft.create?.measuredTemplate === true, label: loc('DND5E.TARGET.Action.PlaceTemplate', 'Place Measured Template'), shape: typeof shape === 'string' ? plainText(shape) : ''};
}

/* ---------- what changes at a level ---------- */
const readingCache = new WeakMap();
/** What dnd5e prepares for this activity at a scaling increase: the damage or healing formulas, and the range, target and duration labels. Cached per activity. */
export function readAt(activity, increase) {
  let byLevel = readingCache.get(activity); if (!byLevel) readingCache.set(activity, byLevel = new Map());
  if (byLevel.has(increase)) return byLevel.get(increase);
  const item = activity.item;
  if (typeof item?.scaledClone !== 'function') bad('items cannot be scaled here');
  const clone = item.scaledClone(increase), a = clone?.system?.activities?.get(activity.id);
  if (!a) bad('scaled clone has no such activity');
  const damage = [];
  if (typeof a.getDamageConfig === 'function') {
    const cfg = a.getDamageConfig();
    for (const roll of cfg?.rolls ?? []) {
      const parts = Array.isArray(roll.parts) ? roll.parts.join(' + ') : String(roll.formula ?? '');
      let text = parts;
      if (/@/.test(parts)) text = safe(() => globalThis.Roll.replaceFormulaData(parts, roll.data ?? {}, {missing: '0'}), parts);
      const type = roll.options?.type ?? roll.options?.types?.[0] ?? '';
      const cfgT = CONFIG.DND5E?.damageTypes?.[type] ?? CONFIG.DND5E?.healingTypes?.[type];
      damage.push({text, noun: a.type === 'heal' ? 'Healing' : 'Damage', type: loc(cfgT?.label ?? '', cfgT?.label ?? type)});
    }
  }
  const labels = {duration: a.labels?.duration, range: a.labels?.range, target: a.labels?.target};
  const out = {damage, labels};
  byLevel.set(increase, out);
  return out;
}
/** The rows that change from the base level to `increase`, or {rows: [], undetermined: true} when dnd5e's numbers could not be read. */
export function upcastPreview(activity, increase) {
  if (!(increase > 0)) return null;
  try { return {steps: increase, rows: diffReadings(readAt(activity, 0), readAt(activity, increase)), undetermined: false}; }
  catch { return {steps: increase, rows: [], undetermined: true}; }
}

/**
 * Everything the Cast step shows for the usage config `draft`. Throws CastUnsupported when dnd5e's data is not what this expects. `empty` is true when
 * there is nothing to choose, notice or place, so step 1 is skipped.
 */
export function buildCastModel(activity, draft, options = {}) {
  if (!activity?.item) bad('no item');
  const show = section => shouldDisplay(options, section);
  const slots = slotSection(activity, draft, show);
  const scaling = scalingSection(activity, draft, show);
  const concentration = concentrationSection(activity, draft, show);
  const consumption = consumptionSection(activity, draft, show);
  const creation = creationSection(activity, draft, show);
  const upcast = slots || scaling ? upcastPreview(activity, typeof draft.scaling === 'number' ? draft.scaling : 0) : null;
  const empty = !slots && !scaling && !concentration && !consumption.rows.length && !creation;
  return {slots, scaling, upcast, concentration, consumption, creation, empty, isSpell: Boolean(activity.isSpell)};
}

/** Facts for `controlPatch`. */
export function patchFacts(activity, draft, model) {
  const spells = activity.item?.actor?.system?.spells ?? {};
  return {
    currentSlot: draft.spell?.slot, itemLevel: activity.item?.system?.level ?? 0, slotLevel: key => spells[key]?.level,
    max: model?.scaling?.max, resources: (model?.consumption?.rows ?? []).filter(r => r.kind === 'resource' && r.value).map(r => r.index)
  };
}
