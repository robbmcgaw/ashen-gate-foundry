/* ---- 0.43.0 The Cast step of the panel: the decisions that need no Foundry (pure; no Foundry globals). ----
   dnd5e 6.0.6 `Activity#use` (module/documents/activity/mixin.mjs) builds the usage config with `_prepareUsageConfig`, fires `dnd5e.preUseActivity`
   (activity, usageConfig, dialogConfig, messageConfig), and when `dialogConfig.configure && activity._requiresConfigurationDialog(usageConfig)` it awaits
   `dialogConfig.applicationClass.create(activity, usageConfig, dialogConfig.options)`. The default class, ActivityUsageDialog, merges the form into
   `usageConfig` in place and resolves; a rejection cancels the use. The panel stands in for that class in the hook: its `create` shows step 1, merges the
   choices into the same `usageConfig` and resolves, so dnd5e itself goes on to scale, consume, begin concentration, post the card and place the template.
   Nothing in this file consumes anything. */

/** Activity types whose dialog is not the plain usage dialog or whose usage is a link to another activity: left to dnd5e. */
export const CAST_LEFT_ALONE = Object.freeze(['cast', 'forward']);
/** Activity types whose `_triggerSubsequentActions` starts a roll straight after the use (attack, heal, damage): the panel then continues into that roll. */
export const ROLL_FOLLOWS = Object.freeze(['attack', 'heal', 'damage']);
/** Activity types the panel's Cast step is for: something to attack, save against, damage or heal. Utility, template-only and every other type go straight to dnd5e (0.6.0). */
export const CAST_PANEL_TYPES = Object.freeze(['attack', 'save', 'damage', 'heal']);
/** Does a finished use give the panel anything to show or roll (an attack, damage or healing roll, or damage for a save)? Template-only spells and utility uses do not: their result is the chat card. */
export function offersRows(activity) {
  const t = activity?.type;
  if (ROLL_FOLLOWS.includes(t)) return true;
  return t === 'save' && Boolean(activity?.damage?.parts?.length);
}
/** How long the panel waits (ms): for dnd5e to take the cost after Cast is pressed, and for the roll that follows a finished use. */
export const CAST_WAIT = Object.freeze({stall: 6000, roll: 2500});

const isObj = v => v !== null && typeof v === 'object';
const isPlain = v => isObj(v) && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
export const getPath = (o, path) => String(path).split('.').reduce((a, k) => (a === null || a === undefined ? undefined : a[k]), o);
export const hasPath = (o, path) => { let a = o; for (const k of String(path).split('.')) { if (!isObj(a) || !(k in a)) return false; a = a[k]; } return true; };

/** Deep copy of plain data (arrays, plain objects, scalars). Anything else, such as an Event, is copied by reference. */
export function copyPlain(v) {
  if (Array.isArray(v)) return v.map(copyPlain);
  if (isPlain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copyPlain(x)]));
  return v;
}
/** In-place merge like `foundry.utils.mergeObject(target, patch)` for our small patches: plain objects merge, arrays and scalars replace. */
export function assignInto(target, patch) {
  for (const [k, v] of Object.entries(patch ?? {})) {
    if (isPlain(v)) { if (!isPlain(target[k])) target[k] = {}; assignInto(target[k], v); } else target[k] = copyPlain(v);
  }
  return target;
}

/** Why the panel must not take over this use, or '' when it may. The Battle Sim calls use with `configure: false` and the agPanel marker: both bypass. */
export function bypassReason({usageConfig, dialogConfig, messageConfig} = {}) {
  if (dialogConfig?.configure === false) return 'the dialog is switched off for this use';
  for (const [name, o] of [['usage', usageConfig], ['dialog', dialogConfig], ['message', messageConfig]]) if (o?.agPanel) return `the ${name} carries the panel marker`;
  if (usageConfig?.cause) return 'the use is caused by another activity';
  return '';
}
/**
 * May the Cast step stand in for dnd5e's usage dialog? `base` is dnd5e's own ActivityUsageDialog: a subclass (Enchant, Summon, Transform, Order) or a class another
 * module chose is left alone, as are cast and forward activities and any use that needs no dialog.
 */
export function mayTakeCast({activity, usageConfig, dialogConfig, messageConfig, base} = {}) {
  if (!activity || !base || !dialogConfig) return false;
  if (bypassReason({usageConfig, dialogConfig, messageConfig})) return false;
  if (!CAST_PANEL_TYPES.includes(activity.type)) return false; // utility, check, summon, enchant, template-only...: dnd5e's own use, no panel, no empty window
  if (CAST_LEFT_ALONE.includes(activity.type) || !activity.item || typeof activity._requiresConfigurationDialog !== 'function') return false;
  if (dialogConfig.applicationClass && dialogConfig.applicationClass !== base) return false;
  return dialogConfig.configure === true || dialogConfig.configure === undefined ? activity._requiresConfigurationDialog(usageConfig) === true : false;
}
/** Does a roll start by itself right after this activity is used (so the panel keeps its window for it)? */
export function rollFollows(activity, usageConfig) { return usageConfig?.subsequentActions !== false && ROLL_FOLLOWS.includes(activity?.type); }
/** The same activity (use() works on a clone of the item with the same ids). */
export function sameActivity(a, b) { return Boolean(a && b && a.id === b.id && a.item?.id === b.item?.id); }

/** Which sections of dnd5e's dialog show: the dialog's `display` option, `{all: true}` by default, the same lookup as `ActivityUsageDialog#_shouldDisplay`. */
export function shouldDisplay(options, section) {
  const display = {all: true, ...(isPlain(options?.display) ? options.display : {})};
  if (hasPath(display, section)) return Boolean(getPath(display, section));
  const [group] = String(section).split('.');
  if (group !== section && group in display) return Boolean(display[group]);
  return display.all ?? true;
}

/** A hint dnd5e wrote as HTML (<em>, <strong>) as plain text. */
export const plainText = s => String(s ?? '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/* ---------- what a control changes ---------- */
const clampInt = (v, min, max) => Math.min(Math.max(Math.trunc(Number(v)), min), max);
/**
 * The change one control makes to the usage config, as `ActivityUsageDialog#_prepareSubmitData` would: a spell slot also sets the scaling (the slot's level
 * minus the spell's level); the scaling value shown to people is increase + 1. `facts` is {slotLevel(key) -> level|undefined, itemLevel, resourceIndexes, resources}.
 * Returns a patch object (possibly empty); the caller applies it to the draft and to the accumulated patch.
 */
export function controlPatch(name, value, facts = {}) {
  switch (name) {
    case 'spell.slot': {
      const key = String(value || facts.currentSlot || '');
      if (!key) return {};
      const level = Number(facts.slotLevel?.(key) ?? 0);
      return {spell: {slot: key}, scaling: Math.max(0, level - Number(facts.itemLevel ?? 0))};
    }
    case 'scalingValue': {
      const n = Number(value);
      if (!Number.isFinite(n)) return {};
      const max = Number.isFinite(facts.max) ? facts.max : Infinity;
      return {scaling: clampInt(n, 1, max) - 1};
    }
    case 'concentration.begin': return {concentration: {begin: value === true}};
    case 'concentration.end': return {concentration: {end: String(value ?? '')}};
    case 'consume.action': return {consume: {action: value === true}};
    case 'consume.spellSlot': return {consume: {spellSlot: value === true}};
    case 'create.measuredTemplate': return {create: {measuredTemplate: value === true}};
    default: {
      const m = /^consume\.resources\.(\d+)$/.exec(name);
      if (!m) return {};
      const index = Number(m[1]), set = new Set(facts.resources ?? []);
      if (value === true) set.add(index); else set.delete(index);
      return {consume: {resources: [...set].sort((a, b) => a - b)}};
    }
  }
}

/* ---------- words ---------- */
/** The concentration notice: what this use does to your concentration, in plain words. `existing` is [{value, label}]. */
export function concentrationNotice({begin, end, existing = [], limit = 0, itemName = 'this', zeroText = '', optionalText = ''}) {
  if (!begin) return {tone: 'info', icon: 'fa-circle-info', title: 'No concentration', text: `${itemName} will not begin concentration this time.`};
  if (end) {
    const hit = existing.find(e => e.value === end);
    if (hit) return {tone: 'warn', icon: 'fa-triangle-exclamation', title: 'Ends your concentration', text: `Using ${itemName} ends your concentration on ${hit.label}.`};
  }
  if (existing.length) {
    const names = existing.map(e => e.label).join(', ');
    return {tone: 'info', icon: 'fa-circle-info', title: 'You are concentrating', text: `You are concentrating on ${names}. ${optionalText || (limit > existing.length ? `You can keep it and also concentrate on ${itemName}, or choose one to end.` : `Choose one to end to use ${itemName}.`)}`};
  }
  if (!limit) return {tone: 'warn', icon: 'fa-triangle-exclamation', title: 'No concentration possible', text: zeroText || 'You cannot maintain concentration on any effect.'};
  return {tone: 'info', icon: 'fa-circle-info', title: 'Begins concentration', text: `You begin concentrating on ${itemName}.`};
}

/** Cast or Use for the button and the step name. Spells cast; features and items are used. */
export function castVerb(activity) {
  if (activity?.isSpell) return {step: 'Cast', button: 'Cast spell'};
  return {step: 'Use', button: activity?.item?.type === 'feat' ? 'Use feature' : 'Use item'};
}

/** A before and after formula pair as one line, such as "Fire damage: 8d6 → 9d6". */
export const changeLine = ({label, from, to}) => `${label}: ${from} → ${to}`;

/**
 * Rows for what changes between two prepared readings of the same activity: each reading is {damage: [{key, text, type}], labels: {duration, range, target}}.
 * Only differences are returned.
 */
export function diffReadings(before, after, names = {duration: 'Duration', range: 'Range', target: 'Targets'}) {
  const rows = [];
  const a = before?.damage ?? [], b = after?.damage ?? [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i]?.text ?? '', y = b[i]?.text ?? '';
    if (x === y) continue;
    const type = (b[i] ?? a[i])?.type ?? '';
    rows.push({label: `${(b[i] ?? a[i])?.noun ?? 'Damage'}${type ? ` (${type})` : ''}`, from: x || 'none', to: y || 'none'});
  }
  for (const key of ['target', 'range', 'duration']) {
    const x = String(before?.labels?.[key] ?? ''), y = String(after?.labels?.[key] ?? '');
    if (x !== y && (x || y)) rows.push({label: names[key], from: x || 'none', to: y || 'none'});
  }
  return rows;
}

/** The summary lines kept after Cast for the later steps and the done state. */
export function castSummaryLines({slotLabel = '', scalingValue = null, concentration = '', template = false} = {}) {
  const lines = [];
  if (slotLabel) lines.push(`Cast at ${slotLabel}`);
  else if (Number.isFinite(scalingValue) && scalingValue > 1) lines.push(`Scaling value ${scalingValue}`);
  if (concentration) lines.push(concentration);
  if (template) lines.push('Measured template to place');
  return lines;
}
