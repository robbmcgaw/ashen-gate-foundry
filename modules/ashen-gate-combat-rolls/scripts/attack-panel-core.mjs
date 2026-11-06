/* ---- 0.40.0 Combat Rolls panel (0.41.0: option registry kinds, cover in the hit test): the pure rules. No Foundry globals are read at import time; everything that
   touches dnd5e or Foundry is passed in or read lazily, so the logic is testable with plain objects. ----
   The panel replaces dnd5e's two roll dialogs (attack, then damage) by taking the place of the dialog class that dnd5e's
   own rolling pipeline asks to configure the rolls (BasicRoll.buildConfigure -> `dialog.applicationClass.configure`).
   Everything below rebuilds rolls the way dnd5e 6.0.6's RollConfigurationDialog does (module/applications/dice/
   roll-configuration-dialog.mjs `#buildRolls`, `#buildConfig`, `_finalizeRolls`), so a roll made through the panel is the
   same roll dnd5e would have made. */
import {ID} from './constants.mjs';

export const SETTING = Object.freeze({ENABLED: 'attackPanelEnabled', AUTO: 'attackPanelAutoAdvance', MODE: 'attackPanelRollMode', POSITION: 'attackPanelPosition',
  HIDDEN: 'attackPanelHiddenOptions', DICE: 'attackPanelBonusDice', AUTO_MODE: 'attackPanelAutoMode', CAST: 'attackPanelCastStep',
  VISIBILITY: 'targetVisibility', AUTO_REVEAL: 'autoRevealAc', AUTO_CLOSE: 'attackPanelAutoClose', ROLL_CHOICE: 'attackPanelRollChoice', REROLL_OFFER: 'attackPanelRerollOffer', MANEUVER_OFFER: 'attackPanelManeuverOffer'});
export const PANEL_ID = 'ashen-gate-combat-rolls-attack-panel';
/** Fallback for CONFIG.Dice.D20Roll.ADV_MODE (dnd5e 6.0.6 d20-roll.mjs). */
export const ADV = Object.freeze({NORMAL: 0, ADVANTAGE: 1, DISADVANTAGE: -1});
export const PANEL_MIN_WIDTH = 280;
export const PANEL_DEFAULT_WIDTH = 420;

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isObj = v => v !== null && typeof v === 'object';
const plainClone = v => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

/* ---------- position ---------- */
/** A saved panel position kept inside the viewport so its header can always be grabbed. Returns null when nothing usable is saved. */
export function clampPosition(saved, viewport = {}) {
  if (!isObj(saved)) return null;
  const vw = num(viewport.width) ?? 1280, vh = num(viewport.height) ?? 720;
  const left = num(saved.left), top = num(saved.top);
  if (left === null || top === null) return null;
  const width = num(saved.width) === null ? PANEL_DEFAULT_WIDTH : Math.min(Math.max(saved.width, PANEL_MIN_WIDTH), Math.max(PANEL_MIN_WIDTH, vw));
  return {
    left: Math.round(Math.min(Math.max(left, 0), Math.max(0, vw - Math.min(width, 96)))),
    top: Math.round(Math.min(Math.max(top, 0), Math.max(0, vh - 48))),
    width
  };
}
/** Only finite left/top/width are stored. */
export function positionToSave(position) {
  return Object.fromEntries(['left', 'top', 'width'].filter(k => num(position?.[k]) !== null).map(k => [k, Math.round(position[k])]));
}

/* ---------- roll modes ---------- */
/** dnd5e's roll modes for the select: CONFIG.ChatMessage.modes without "ic" (roll-configuration-dialog.mjs `_prepareConfigurationContext`). */
export function rollModeChoices(modes, localize = x => x) {
  return Object.entries(modes ?? {}).filter(([k]) => k !== 'ic').map(([value, m]) => ({value, label: localize(m?.label ?? value)}));
}
/** The roll mode to show: the user's remembered choice when it still exists, else what dnd5e would use. */
export function pickRollMode(remembered, choices, dnd5eDefault) {
  const has = v => typeof v === 'string' && choices.some(c => c.value === v);
  if (has(remembered)) return remembered;
  if (has(dnd5eDefault)) return dnd5eDefault;
  return choices[0]?.value ?? 'public';
}

/* ---------- advantage ---------- */
/** The mode dnd5e's attack dialog pre-selects (d20-configuration-dialog.mjs `_prepareButtonsContext`): advantage or disadvantage only when exactly one is present. */
export function preselectMode(rollConfigs, adv = ADV) {
  let a = false, d = false;
  for (const r of rollConfigs ?? []) {
    const o = r?.options; if (!o) continue;
    if (o.advantageMode === adv.ADVANTAGE) a = true;
    else if (o.advantageMode === adv.DISADVANTAGE) d = true;
    else if (o.advantage && !o.disadvantage) a = true;
    else if (!o.advantage && o.disadvantage) d = true;
  }
  return a && !d ? adv.ADVANTAGE : !a && d ? adv.DISADVANTAGE : adv.NORMAL;
}
/** Why a mode is pre-selected, from the contributions found (names only; empty string when nothing is known). */
export function modeReason(effects, mode, adv = ADV) {
  const names = kind => [...new Set((effects ?? []).filter(e => e.adv === kind).map(e => e.name))];
  const up = names(1), down = names(-1);
  if (mode === adv.ADVANTAGE && up.length) return `Advantage from ${up.join(', ')}.`;
  if (mode === adv.DISADVANTAGE && down.length) return `Disadvantage from ${down.join(', ')}.`;
  if (mode === adv.NORMAL && up.length && down.length) return `Advantage (${up.join(', ')}) and disadvantage (${down.join(', ')}) cancel out.`;
  if (mode !== adv.NORMAL) return 'Set by dnd5e from the character, the item or a held key.';
  return '';
}
/** Applies the panel's choice to one roll config before it is built (dnd5e does this in `_finalizeConfig`). `triple` rides on dnd5e's own `elvenAccuracy`
    roll option: D20Roll#configureModifiers passes it to D20Die#applyFlag and applyAdvantage then adds the modifier `adv2` (three d20, keep the highest).
    It only has meaning with advantage; otherwise it is explicitly off. */
export function applyAdvantageChoice(rollConfig, {mode, triple}, adv = ADV) {
  rollConfig.options ??= {};
  rollConfig.options.advantageMode = mode;
  rollConfig.options.elvenAccuracy = mode === adv.ADVANTAGE && triple === true;
  return rollConfig;
}
/** dnd5e's damage `_finalizeConfig`: the critical flag goes on the process, every roll's options and its roll data. */
export function applyCriticalChoice(process, isCritical) {
  process.isCritical = isCritical === true;
  for (const r of process.rolls ?? []) {
    r.options ??= {};
    r.options.isCritical = process.isCritical;
    r.data ??= {};
    r.data.roll = {...(r.data.roll ?? {}), isCritical: process.isCritical};
  }
  return process;
}

/* ---------- form data stand-in ---------- */
/** The few methods of FormDataExtended that dnd5e's build functions call. */
export class FormValues {
  constructor(entries = {}) { this.map = new Map(Object.entries(entries).filter(([, v]) => v !== undefined && v !== null && v !== '')); }
  get(name) { return this.map.get(name); }
  has(name) { return this.map.has(name); }
  set(name, value) { if (value === undefined || value === null || value === '') this.map.delete(name); else this.map.set(name, value); return this; }
}

/* ---------- rebuilding rolls (dnd5e RollConfigurationDialog `#buildRolls` / `#buildConfig`) ---------- */
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
/**
 * Build the rolls for a process config the way dnd5e's dialog does.
 * @param {object} p
 * @param {object} p.process        The process config dnd5e passed to configure() (not modified, except `rules` which dnd5e's own build functions keep on it).
 * @param {Function} p.RollType     CONFIG.Dice.D20Roll or DamageRoll (`fromConfig`).
 * @param {Function} [p.buildConfig] dialog.options.buildConfig of this roll (the activity's own build function).
 * @param {FormValues} p.form
 * @param {Function} [p.finalize]   Receives a clone of the process before the rolls are built.
 * @param {object} [p.app]          The panel, handed to dnd5e's build hooks where they expect the dialog.
 * @param {object} [p.deps]         clone / merge / Hooks overrides for tests.
 * @returns {object[]}
 */
export function buildRolls({process, RollType, buildConfig, form, finalize, app, deps = {}}) {
  const clone = deps.clone ?? globalThis.foundry?.utils?.deepClone ?? plainClone;
  const merge = deps.merge ?? globalThis.foundry?.utils?.mergeObject ?? ((a, b) => ({...a, ...b}));
  const hooks = deps.Hooks ?? globalThis.Hooks;
  const work = clone(process);
  finalize?.(work);
  const names = process.hookNames ?? [''];
  return (work.rolls ?? []).map((rollConfig, index) => {
    let config = merge({parts: [], data: {}, options: {}}, rollConfig);
    for (const n of names) hooks?.callAll?.(`dnd5e.build${cap(n)}RollConfig`, app, config, form, index);
    // RollConfigurationDialog#_buildConfig, with the damage subclass's damage type first.
    const type = form.get(`roll.${index}.damageType`);
    if (type) config.options.type = type;
    const situational = form.get(`roll.${index}.situational`);
    if (situational && config.situational !== false) { config.parts.push('@situational'); config.data.situational = situational; }
    else { const i = config.parts.indexOf('@situational'); if (i >= 0) config.parts.splice(i, 1); }
    buildConfig?.(process, config, form, index);
    for (const n of names) hooks?.callAll?.(`dnd5e.postBuild${cap(n)}RollConfig`, process, config, index, {app, formData: form});
    return RollType.fromConfig(config, process);
  });
}

/* ---------- hitting ---------- */
/** The kept d20 value and every die of a d20 roll, for display. */
export function d20Summary(roll) {
  const d20 = roll?.d20 ?? roll?.terms?.[0];
  const results = (d20?.results ?? []).map(r => ({value: r.result, kept: r.active !== false && r.discarded !== true}));
  const kept = results.filter(r => r.kept).map(r => r.value);
  const natural = num(d20?.total) ?? (kept.length ? kept[0] : null);
  return {results, natural, count: results.length};
}
/**
 * Whether the attack hits each target. A critical hit always hits (it is a hit by definition); a natural 1 misses; otherwise total >= AC.
 * The 2024 rules say a natural 20 hits and a natural 1 misses; a weapon's wider critical range is dnd5e's own threshold (roll.isCritical).
 */
export function evaluateHit({total, natural, isCritical, isFumble, targets = []}) {
  const rows = targets.map(t => {
    const ac = num(t.ac);
    let hit = null, why = '';
    if (t.cover?.status === 'total') why = 'total cover: it cannot be targeted directly';
    else if (isCritical) { hit = true; why = 'critical hit'; }
    else if (isFumble || natural === 1) { hit = false; why = 'natural 1 misses'; }
    else if (ac !== null && num(total) !== null) { hit = total >= ac; why = hit ? `${total} meets AC ${ac}` : `${total} is under AC ${ac}`; }
    else why = 'AC not known';
    return {name: t.name ?? '', ac, hit, why, token: t.token, actor: t.actor, cover: t.cover};
  });
  const known = rows.filter(r => r.hit !== null);
  let overall = 'unknown';
  if (rows.length && known.length) overall = known.every(r => r.hit) && known.length === rows.length ? 'hit' : known.some(r => r.hit) ? 'mixed' : (known.length === rows.length ? 'miss' : 'unknown');
  return {rows, overall};
}

/* ---------- adjacency (for the 5 foot critical rule) ---------- */
/** True/false when two tokens on a square grid with 5-foot squares are touching (including diagonally), null when that cannot be told. Rects in pixels. */
export function tokensAdjacent(a, b, grid) {
  if (!a || !b || !grid) return null;
  const size = num(grid.size), distance = num(grid.distance);
  if (size === null || size <= 0 || distance === null || distance > 5 || grid.square !== true) return null;
  const parts = [a.x, a.y, a.width, a.height, b.x, b.y, b.width, b.height].map(num);
  if (parts.some(v => v === null)) return null;
  const gapX = Math.max(0, Math.abs((a.x + a.width / 2) - (b.x + b.width / 2)) - (a.width + b.width) / 2);
  const gapY = Math.max(0, Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)) - (a.height + b.height) / 2);
  return Math.max(gapX, gapY) / size < 0.01;
}

/* ---------- critical pre-tick ---------- */
/** Statuses whose 2024 text makes a hit from within 5 feet a critical hit (dnd5e 6.0.6 does not automate this). */
export const AUTO_CRIT_STATUSES = Object.freeze({paralyzed: 'Paralyzed', unconscious: 'Unconscious'});
/**
 * Decide the Critical hit checkbox. Only what is rules-correct is ticked: a critical attack roll, or a single hit target that is Paralyzed or Unconscious
 * while the attacker is known to be within 5 feet. Anything uncertain stays unticked and is said in `hints`.
 * @param {object} p
 * @param {boolean} p.attackCritical  roll.isCritical of the attack (dnd5e's threshold included)
 * @param {boolean|null} p.attackHit  false when the attack missed (a miss is never a crit by condition)
 * @param {{name:string,statuses:Iterable<string>,adjacent:boolean|null,hit:boolean|null}[]} p.targets
 * @param {string} [p.threshold]      text such as "19-20" for the reason
 */
export function critDecision({attackCritical = false, attackHit = null, targets = [], threshold = ''} = {}) {
  const reasons = [], hints = [];
  if (attackCritical) reasons.push(`Critical hit on the attack roll${threshold ? ` (critical range ${threshold})` : ''}.`);
  const flagged = targets.map(t => ({t, hit: [...(t.statuses ?? [])].filter(s => AUTO_CRIT_STATUSES[s])})).filter(x => x.hit.length);
  const single = targets.length === 1;
  for (const {t, hit} of flagged) {
    const label = hit.map(s => AUTO_CRIT_STATUSES[s]).join(' and ');
    if ((attackHit === false || t.hit === false) && !attackCritical) { hints.push(`${t.name} is ${label}, but the attack missed.`); continue; }
    if (t.adjacent === true && single) reasons.push(`${t.name} is ${label} and the attacker is within 5 feet: a hit is a critical hit.`);
    else hints.push(`${t.name} is ${label}. A hit from within 5 feet is a critical hit; tick Critical hit if the attacker is that close.${single ? '' : ' (Several targets: the damage is rolled once.)'}`);
  }
  return {checked: reasons.length > 0, reasons, hints};
}

/* ---------- effects contributing ---------- */
const label = (v) => (typeof v === 'string' ? v : '');
const fmtBonus = v => { const s = String(v ?? '').trim(); if (!s || /^0+$/.test(s)) return ''; return /^[+-]/.test(s) ? s : `+${s}`; };
/** What a roll-mode change says (AdvantageModeField change types, dnd5e 6.0.6 advantage-mode-field.mjs and applied-rules.mjs `toAdvantageCounts`). */
export function describeMode(value, type = 'add') {
  const v = String(value ?? '').trim();
  const t = String(type ?? 'add').replace(/^dnd5e\./, '');
  if (t === 'override') return v === '1' || v === '+1' ? {adv: 1, what: 'Always Advantage'} : v === '-1' ? {adv: -1, what: 'Always Disadvantage'} : null;
  if (t === 'upgrade') return v === '1' || v === '+1' ? {adv: 1, what: 'Advantage, ignoring Disadvantage'} : v === '0' ? {adv: 0, what: 'Cannot have Disadvantage'} : null;
  if (t === 'downgrade') return v === '-1' ? {adv: -1, what: 'Disadvantage, ignoring Advantage'} : v === '0' ? {adv: 0, what: 'Cannot have Advantage'} : null;
  if (v === '=1' || v === '=+1') return {adv: 1, what: 'Always Advantage'};
  if (v === '=-1') return {adv: -1, what: 'Always Disadvantage'};
  if (v === '>=0') return {adv: 0, what: 'Cannot have Disadvantage'};
  if (v === '<=0') return {adv: 0, what: 'Cannot have Advantage'};
  if (v === '1' || v === '+1') return {adv: 1, what: 'Advantage'};
  if (v === '-1') return {adv: -1, what: 'Disadvantage'};
  return null;
}
/** Which of an effect change's keys touch this roll. `kind` is 'attack' or 'damage'; `ctx` has actionType (mwak...) and ability. */
export function changeAppliesTo(key, kind, ctx = {}) {
  const k = String(key ?? '');
  const at = ctx.actionType, ab = ctx.ability;
  if (kind === 'attack') {
    let m = /^system\.rolls\.attack(?:\.(mwak|rwak|msak|rsak))?\.(mode|bonus)$/.exec(k);
    if (m) return (!m[1] || m[1] === at) ? {field: m[2]} : null;
    m = /^system\.abilities\.([a-z]+)\.attack\.roll\.(mode|bonus)$/.exec(k);
    if (m) return m[1] === ab ? {field: m[2]} : null;
    m = /^system\.bonuses\.(mwak|rwak|msak|rsak)\.attack$/.exec(k);
    if (m) return m[1] === at ? {field: 'bonus'} : null;
    m = /^(attack|d20)$/.exec(k);
    return m ? {field: 'rule'} : null;
  }
  let m = /^system\.rolls\.damage(?:\.(mwak|rwak|msak|rsak))?\.bonus$/.exec(k);
  if (m) return (!m[1] || m[1] === at) ? {field: 'bonus'} : null;
  m = /^system\.bonuses\.(mwak|rwak|msak|rsak)\.damage$/.exec(k);
  if (m) return m[1] === at ? {field: 'bonus'} : null;
  return k === 'damage' ? {field: 'rule'} : null;
}
const effectLive = e => e && e.disabled !== true && e.isSuppressed !== true && e.active !== false;
const changeList = e => (Array.isArray(e?.changes) ? e.changes : Array.isArray(e?.system?.changes) ? e.system.changes : []);
const labelOf = (e, fallback = 'Effect') => label(e?.name) || label(e?.label) || fallback;

/** 2024 condition rules that touch attacks, as plain reminders. dnd5e 6.0.6 does not apply them from the status alone, so they are shown as reminders, never as applied. */
export const ATTACKER_REMINDERS = Object.freeze({
  blinded: {adv: -1, what: 'Disadvantage on attack rolls'}, poisoned: {adv: -1, what: 'Disadvantage on attack rolls'},
  prone: {adv: -1, what: 'Disadvantage on attack rolls'}, restrained: {adv: -1, what: 'Disadvantage on attack rolls'},
  frightened: {adv: -1, what: 'Disadvantage on attack rolls while the source of fear is in line of sight'},
  grappled: {adv: -1, what: 'Disadvantage on attack rolls against anyone but the grappler'},
  invisible: {adv: 1, what: 'Advantage on attack rolls'}
});
export const TARGET_REMINDERS = Object.freeze({
  blinded: {adv: 1, what: 'Attacks against it have Advantage'}, paralyzed: {adv: 1, what: 'Attacks against it have Advantage'},
  restrained: {adv: 1, what: 'Attacks against it have Advantage'}, stunned: {adv: 1, what: 'Attacks against it have Advantage'},
  unconscious: {adv: 1, what: 'Attacks against it have Advantage'}, petrified: {adv: 1, what: 'Attacks against it have Advantage'},
  prone: {adv: 0, what: 'Advantage on attacks from within 5 feet, Disadvantage from farther away'},
  invisible: {adv: -1, what: 'Attacks against it have Disadvantage unless the attacker can see it'}
});

/**
 * A best-effort list of what touches this roll. Never complete: it reads active effects, dnd5e's applied rules, a few item and actor fields, and
 * the status-based reminders above. Each row: {name, what, adv (1|0|-1|undefined), source: 'effect'|'item'|'condition'|'feature'|'reminder'}.
 */
export function buildEffects({kind = 'attack', actor, item, activity, actionType, ability, targets = [], statusName = s => s, skipAttacker = [], skipTarget = []} = {}) {
  const out = [];
  const ctx = {actionType, ability};
  const seen = new Set();
  const add = row => { const key = `${row.source}|${row.name}|${row.what}`; if (!row.what || seen.has(key)) return; seen.add(key); out.push(row); };
  const safe = fn => { try { return fn(); } catch { return undefined; } };

  // Active effects (including those transferred from items) with changes to this roll's modification fields.
  const effects = safe(() => [...(actor?.appliedEffects ?? [])]) ?? [];
  for (const e of effects) {
    if (!effectLive(e)) continue;
    for (const c of changeList(e)) {
      const hit = changeAppliesTo(c.key, kind, ctx);
      if (!hit) continue;
      if (hit.field === 'mode') {
        const m = describeMode(c.value, c.type);
        if (m) add({name: labelOf(e), what: m.what, adv: m.adv, source: 'effect'});
      } else if (hit.field === 'bonus') {
        const b = fmtBonus(c.value); if (b) add({name: labelOf(e), what: b, source: 'effect'});
      } else if (hit.field === 'rule') {
        const type = String(c.type ?? '').replace(/^dnd5e\./, '');
        if (type === 'advantage') { const m = describeMode(c.value, 'add'); if (m) add({name: labelOf(e), what: m.what, adv: m.adv, source: 'effect'}); }
        else if (type === 'bonus') { const b = fmtBonus(c.value); if (b) add({name: labelOf(e), what: b, source: 'effect'}); }
      }
    }
  }
  // Fields set directly on the character (class features or the sheet), when they have a value.
  const sys = actor?.system ?? {};
  const field = (path, nameText) => {
    const f = path.split('.').reduce((o, k) => o?.[k], sys); if (!f) return;
    const b = fmtBonus(f.bonus); if (b) add({name: nameText, what: b, source: 'feature'});
  };
  if (kind === 'attack') {
    field('rolls.attack', 'Attack bonus (character)');
    if (actionType) field(`rolls.attack.${actionType}`, 'Attack bonus (character)');
    if (ability) field(`abilities.${ability}.attack.roll`, 'Attack bonus (ability)');
    const red = safe(() => actor?.conditionRollReductions) ?? {};
    for (const [status, n] of Object.entries(red)) if (n) add({name: statusName(status), what: `${n > 0 ? '+' : ''}${n}`, source: 'condition'});
    const flags = actor?.flags?.dnd5e ?? {};
    if (flags.elvenAccuracy) add({name: 'Elven Accuracy', what: 'Third d20 when rolling with Advantage', source: 'feature'});
    if (flags.halflingLucky) add({name: 'Halfling Lucky', what: 'Rerolls a natural 1 once', source: 'feature'});
    const ab = safe(() => activity?.attack?.bonus); const fb = fmtBonus(ab); if (fb) add({name: 'Activity attack bonus', what: fb, source: 'item'});
    const mb = item?.system?.magicAvailable ? fmtBonus(item.system.magicalBonus) : ''; if (mb) add({name: `${item?.name ?? 'Item'} (magical bonus)`, what: mb, source: 'item'});
  } else {
    field('rolls.damage', 'Damage bonus (character)');
    if (actionType) field(`rolls.damage.${actionType}`, 'Damage bonus (character)');
    const db = fmtBonus(item?.system?.damage?.bonus); if (db) add({name: `${item?.name ?? 'Item'} (damage bonus)`, what: db, source: 'item'});
  }
  // Rules attached to the item itself (for example an enchantment). Same shape as the actor's applied rules.
  const itemRules = safe(() => item?.appliedRules);
  if (itemRules && typeof itemRules.get === 'function') {
    const keys = kind === 'attack' ? ['attack:bonus', 'attack:advantage', 'd20:bonus', 'd20:advantage'] : ['damage:bonus'];
    for (const key of keys) for (const c of safe(() => itemRules.get(key)) ?? []) {
      if (!effectLive(c.effect ?? {})) continue;
      if (key.endsWith('advantage')) { const m = describeMode(c.value, 'add'); if (m) add({name: labelOf(c.effect, item?.name ?? 'Item'), what: m.what, adv: m.adv, source: 'item'}); }
      else { const b = fmtBonus(c.value); if (b) add({name: labelOf(c.effect, item?.name ?? 'Item'), what: b, source: 'item'}); }
    }
  }
  // Status reminders (attacks only).
  if (kind === 'attack') {
    const own = safe(() => [...(actor?.statuses ?? [])]) ?? [];
    for (const s of own) if (ATTACKER_REMINDERS[s] && !skipAttacker.includes(s)) add({name: statusName(s), what: ATTACKER_REMINDERS[s].what, adv: undefined, remind: ATTACKER_REMINDERS[s].adv, source: 'reminder'});
    for (const t of targets) for (const s of t.statuses ?? []) if (TARGET_REMINDERS[s] && !skipTarget.includes(s)) add({name: `${t.name || 'Target'}: ${statusName(s)}`, what: TARGET_REMINDERS[s].what, adv: undefined, remind: TARGET_REMINDERS[s].adv, source: 'reminder'});
  }
  return out;
}
export const EFFECT_SOURCE_LABEL = Object.freeze({effect: 'Effect', item: 'Item', condition: 'Condition', feature: 'Character', reminder: 'Rule reminder', target: 'Target', situation: 'Situation'});
/** Rows for display, applied rows first and reminders last. */
export function sortEffects(rows) {
  const order = {effect: 0, item: 1, target: 2, feature: 3, condition: 4, situation: 5, reminder: 6};
  return [...rows].sort((a, b) => (order[a.source] ?? 9) - (order[b.source] ?? 9));
}

/* ---------- option toggle registry ---------- */
const TOGGLES = new Map();
/** Where an option shows. `both` is attack and damage; `result` is the step between them. */
export const TOGGLE_STEPS = Object.freeze(['attack', 'damage', 'result', 'both']);
/** `toggle` is a checkbox that changes the roll; `select` and `note` show fields or lines; `action` shows buttons. */
export const OPTION_KINDS = Object.freeze(['toggle', 'select', 'note', 'action']);
/**
 * Register an option (the contract later options follow: bonus-die chips, cover, once-per-turn riders, versatile grip, rerolls, reminders).
 *   id        unique string
 *   label     text of the checkbox (or the heading of a select, note or action option)
 *   step      'attack' | 'damage' | 'result' | 'both'
 *   kind      optional: 'toggle' (default, needs `apply`), 'select', 'note', 'action'
 *   group     optional: the player's "Panel options" switch that hides it (ctx.hidden lists hidden groups)
 *   order     optional number (default 100): the order options are applied and shown in; lower first
 *   always    optional true: a toggle's `apply` is also called when it is off (with on = false)
 *   detect(ctx)   pure; returns false (not shown), true (shown), or a metadata object (shown; it becomes `option.detail`).
 *                 `{variants: [{key, label, ...}]}` shows one toggle per variant (ids `<id>:<key>`, `option.detail` = the variant).
 *                 ctx = {actor, item, activity, type, targets, step, mode, defaults, crit, allowCritical, adv, form, env, hidden, attack, config}. Detection reads only.
 *   initial(ctx)  optional; boolean or {checked, reason, hints}
 *   apply(ctx, process, on)  pure change of a clone of the process config before rolls are built; called only when on (always: also off)
 *   text(ctx)     optional display text under the checkbox (a hint or reminder); `hint` is the static form
 *   fields(ctx)   optional [{name, label, type: 'select'|'text', options, value, hint}] shown with the option; values live in ctx.form.fields
 *   lines(ctx)    optional [string] shown as a list (notes)
 *   actions(ctx)  optional [{id, label, confirm: {title, body, yes}}]; the button calls run(ctx, id)
 *   run(ctx, actionId)  optional; async work for an action (reaches Foundry through ctx.env only)
 *   remember      optional true: the checked state is kept per user between rolls
 *   activities    optional [activity type]; where it shows: default ['attack']. 0.42.0: healing, save and damage activities (ctx.type 'heal' | 'save' | 'damage') only get
 *                 the options that list their type, so weapon riders (Sneak Attack, Hex, a two-handed grip) never appear on a heal or a Fireball.
 * Returns false (registering nothing) for a duplicate id or a malformed entry. Entries are frozen.
 */
export function registerOptionToggle(def) {
  if (!def || typeof def.id !== 'string' || !def.id || TOGGLES.has(def.id)) return false;
  const kind = def.kind ?? 'toggle';
  if (!OPTION_KINDS.includes(kind) || !TOGGLE_STEPS.includes(def.step) || typeof def.label !== 'string') return false;
  if (kind === 'toggle' && typeof def.apply !== 'function') return false;
  const detect = typeof def.detect === 'function' ? def.detect : typeof def.available === 'function' ? def.available : () => true;
  const activities = Array.isArray(def.activities) && def.activities.length ? [...def.activities] : ['attack'];
  TOGGLES.set(def.id, Object.freeze({initial: () => false, remember: false, ...def, activities, kind, order: Number.isFinite(def.order) ? def.order : 100, detect}));
  return true;
}
export function unregisterOptionToggle(id) { return TOGGLES.delete(id); }
export const getOption = id => TOGGLES.get(id) ?? null;
const warnedOptions = new Set();
/** A failing option logs once per page load and is then simply absent. */
function logOptionOnce(id, err) {
  if (warnedOptions.has(id)) return;
  warnedOptions.add(id);
  try { console.warn(`[${ID}] Panel option "${id}" could not be used and is hidden.`, err ?? ''); } catch { /* no console */ }
}
export function resetOptionLogForTests() { warnedOptions.clear(); }
const safeOption = (id, fn, fallback) => { try { return fn(); } catch (e) { logOptionOnce(id, e); return fallback; } };
/** Options shown for a step, with the metadata detect returned. A throwing detect hides only that option (one console warning). */
export function optionToggles(step, ctx = {}) {
  const hidden = ctx.hidden ? new Set(ctx.hidden) : null;
  const wanted = [...TOGGLES.values()].filter(t => t.step === step || (t.step === 'both' && (step === 'attack' || step === 'damage'))).sort((a, b) => a.order - b.order);
  const out = [];
  for (const t of wanted) {
    if (hidden && t.group && hidden.has(t.group)) continue;
    if (!t.activities.includes(ctx.type ?? 'attack')) continue;
    const r = safeOption(t.id, () => t.detect({...ctx, step}), false);
    if (r === false || r === null || r === undefined) continue;
    if (isObj(r) && Array.isArray(r.variants)) {
      for (const v of r.variants) out.push(Object.freeze({...t, id: `${t.id}:${v.key}`, baseId: t.id, label: label(v.label) || t.label, detail: v}));
      continue;
    }
    out.push(Object.freeze({...t, baseId: t.id, ...(isObj(r) ? {detail: r} : {})}));
  }
  return out;
}
const withOption = (t, ctx) => ({...ctx, option: t});
export function toggleInitial(toggle, ctx) {
  let r; try { r = toggle.initial(withOption(toggle, ctx)); } catch { r = false; }
  if (isObj(r)) return {checked: r.checked === true, reason: label(r.reason), hints: Array.isArray(r.hints) ? r.hints : []};
  return {checked: r === true, reason: '', hints: []};
}
export function toggleText(toggle, ctx) {
  if (typeof toggle.text === 'function') return safeOption(toggle.id, () => label(toggle.text(withOption(toggle, ctx))), '');
  return label(toggle.hint);
}
const list = v => (Array.isArray(v) ? v : v ? [v] : []);
export const optionLines = (t, ctx) => (typeof t.lines === 'function' ? list(safeOption(t.id, () => t.lines(withOption(t, ctx)), [])).map(label).filter(Boolean) : []);
export const optionFields = (t, ctx) => (typeof t.fields === 'function' ? list(safeOption(t.id, () => t.fields(withOption(t, ctx)), [])).filter(f => f && typeof f.name === 'string') : []);
export const optionActions = (t, ctx) => (typeof t.actions === 'function' ? list(safeOption(t.id, () => t.actions(withOption(t, ctx)), [])).filter(a => a && typeof a.id === 'string') : []);
/** Applies every checked toggle of a step to a clone of the process (and, for `always` toggles, the unchecked ones too). A disabled toggle never applies. */
export function applyOptionToggles(step, ctx, process, checked = {}, {skip = []} = {}) {
  for (const t of optionToggles(step, ctx)) {
    if (t.kind !== 'toggle' || skip.includes(t.id) || skip.includes(t.baseId) || t.detail?.disabled === true) continue;
    const on = checked[t.id] === true;
    if (!on && !t.always) continue;
    safeOption(t.id, () => t.apply(withOption(t, ctx), process, on));
  }
  return process;
}

/* The two shipped toggles. */
registerOptionToggle({
  id: 'tripleAdvantage', label: 'Triple advantage', step: 'attack', remember: false,
  hint: 'Elven Accuracy: roll three d20 and keep the highest. Applies only when you roll with Advantage.',
  detect: ctx => ctx.roll?.validD20Roll !== false,
  initial: ctx => ({checked: ctx.defaults?.elvenAccuracy === true, reason: ctx.defaults?.elvenAccuracy === true ? 'This character has Elven Accuracy for this ability.' : ''}),
  apply: (ctx, process, on) => { for (const r of process.rolls ?? []) applyAdvantageChoice(r, {mode: ctx.mode, triple: on}, ctx.adv ?? ADV); }
});
registerOptionToggle({
  id: 'critical', label: 'Critical hit', step: 'damage', remember: false, activities: ['attack', 'save', 'damage', 'heal'],
  hint: 'Doubles the damage dice as dnd5e does for a critical hit. You can always change it.',
  detect: ctx => ctx.allowCritical !== false,
  initial: ctx => critDecision(ctx.crit ?? {}),
  apply: (ctx, process, on) => applyCriticalChoice(process, on)
});

/* ---------- the session state machine ---------- */
/**
 * Panel steps: attack (configure) -> rolling (dnd5e is rolling) -> result -> damage (configure) -> rolled.
 * `afterAttack` says where the panel goes once the attack is rolled; `canDamage` says whether the activity has damage at all.
 */
export function afterAttack({overall = 'unknown', hasDamage = true, auto = true} = {}) {
  if (!hasDamage) return 'result';
  if (auto && (overall === 'hit' || overall === 'mixed')) return 'damage';
  return 'result';
}
const NEXT = {
  attack: {rolled: 'rolling', cancel: 'closed', fallback: 'closed'},
  rolling: {result: 'result', cancel: 'closed'},
  result: {continue: 'damage', cancel: 'closed'},
  damage: {rolled: 'rolled', cancel: 'closed', fallback: 'closed'},
  rolled: {cancel: 'closed'}
};
export function transition(step, event) { return NEXT[step]?.[event] ?? step; }

/** What the result step says, as one sentence for the live region. */
export function resultSentence({total, natural, isCritical, isFumble, rows = [], overall = 'unknown'}) {
  const bits = [`Attack total ${total}`];
  if (isCritical) bits.push('critical hit'); else if (isFumble || natural === 1) bits.push('natural 1');
  if (rows.length) bits.push(rows.map(r => `${r.name || 'Target'}${r.hit === true && r.ac !== null ? ` (AC ${r.ac})` : ''}: ${r.hit === true ? 'hit' : r.hit === false ? 'miss' : 'unknown'}`).join('; '));
  else bits.push('no target selected');
  return `${bits.join(', ')}.`;
}

/** The critical range as text, such as "19-20", or '' for the normal 20. */
export function criticalRangeText(threshold) { const n = num(threshold); return n !== null && n < 20 ? `${n}-20` : ''; }

/** One damage row for display: formula, a type select when dnd5e offers a choice, a label otherwise. */
export function damageRows(rolls, allTypes = {}) {
  return (rolls ?? []).map((roll, index) => {
    const types = Array.isArray(roll.options?.types) ? roll.options.types : [];
    const cfg = allTypes[roll.options?.type] ?? allTypes[types[0]];
    return {
      index, formula: roll.formula ?? '', typeLabel: cfg?.label ?? '', type: roll.options?.type ?? '',
      choices: types.length > 1 ? types.filter(t => allTypes[t]).map(t => ({value: t, label: allTypes[t].label ?? t})) : [],
      situational: roll.data?.situational ?? ''
    };
  });
}
