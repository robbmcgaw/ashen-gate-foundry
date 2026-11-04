/* ---- 0.41.0 Combat Rolls panel extras: the pure rules. ----
   Every entry below is one `registerOptionToggle` registration (see attack-panel-core.mjs for the contract). Nothing here touches Foundry:
   what an entry needs from the world (tokens, the rider markers, spending a resource, rolling again) arrives in `ctx` (plain data and
   `ctx.env` functions the panel supplies), so each rule is tested with plain objects. Every entry reads the actor and never writes;
   the writes are `ctx.env` calls the panel makes once, after dnd5e has rolled. */
import {ownFlags} from './constants.mjs';
import {registerOptionToggle} from './attack-panel-core.mjs';

const isObj = v => v !== null && typeof v === 'object';
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = v => (typeof v === 'string' ? v : '');
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
const live = e => e && e.disabled !== true && e.isSuppressed !== true && e.active !== false;
const liveEffects = actor => safe(() => [...(actor?.appliedEffects ?? actor?.effects ?? [])], []).filter(live);
const entriesOf = c => (!c ? [] : typeof c.values === 'function' ? [...c.values()] : Array.isArray(c) ? c : isObj(c) ? Object.values(c) : []);
const itemsOf = actor => safe(() => entriesOf(actor?.items), []);
const identifierOf = item => str(item?.system?.identifier) || str(item?.identifier) || norm(item?.name).replace(/ /g, '-');
const nameIs = (name, wanted) => { const n = norm(name); return wanted.some(w => n === w || n.startsWith(`${w} `)); };
const changesOf = e => (Array.isArray(e?.changes) ? e.changes : Array.isArray(e?.system?.changes) ? e.system.changes : []);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** The six "Panel options" switches (client settings): each hides one family of extras for the player who never uses it. */
export const OPTION_GROUPS = Object.freeze([
  {id: 'bonusDice', label: 'Bonus dice', hint: 'Bless, Bane, Bardic Inspiration, Hex and similar dice you can add to a roll.'},
  {id: 'cover', label: 'Cover', hint: 'Cover on the target in the hit test, and a cover choice per target.'},
  {id: 'oncePerTurn', label: 'Once-per-turn damage', hint: 'Sneak Attack and similar extra damage, with a Used this turn marker.'},
  {id: 'versatile', label: 'Versatile grip', hint: 'One-handed or two-handed damage for versatile weapons.'},
  {id: 'reroll', label: 'Rerolls', hint: 'Reroll the attack with Heroic Inspiration or Lucky.'},
  {id: 'reminders', label: 'Reminders', hint: 'Short reminders about range, close combat, prone and unseen creatures, and weapon mastery.'}
]);
/** The groups a player switched off, from the stored object ({group: true}). */
export const hiddenGroups = stored => OPTION_GROUPS.map(g => g.id).filter(id => isObj(stored) && stored[id] === true);

/* =================== 1. bonus dice =================== */
export const DICE = Object.freeze(['d4', 'd6', 'd8', 'd10', 'd12']);
/** 2024 Bardic Inspiration die by bard level. */
export const bardicDie = level => { const n = num(level); return n === null || n < 1 ? null : n >= 15 ? 'd12' : n >= 10 ? 'd10' : n >= 5 ? 'd8' : 'd6'; };
const dieIn = text => { const m = /(?<![a-z0-9])d(4|6|8|10|12)(?![a-z0-9])/i.exec(String(text ?? '')); return m ? `d${m[1]}` : null; };
const validDie = d => (DICE.includes(d) ? d : null);

/**
 * What a bonus die needs. `die` null means "derive it" (never guess). `steps` are the panel steps whose rolls it can join: attack rolls and saves for Bless,
 * an ability check only for Guidance (the panel does not roll checks, so Guidance never shows). `type` makes a damage die a separate damage roll of that type.
 */
export const BONUS_DICE = Object.freeze([
  {id: 'bless', label: 'Bless', names: ['bless', 'blessed'], die: 'd4', sign: 1, steps: ['attack'], note: 'Needs concentration to last; it is not used up by this roll.'},
  {id: 'bane', label: 'Bane', names: ['bane', 'baned'], die: 'd4', sign: -1, steps: ['attack'], note: 'Needs concentration to last; it is not used up by this roll.'},
  {id: 'bardicInspiration', label: 'Bardic Inspiration', names: ['bardic inspiration'], die: null, sign: 1, steps: ['attack'], consumes: true, note: 'Used up when you roll with it.'},
  {id: 'guidance', label: 'Guidance', names: ['guidance'], die: 'd4', sign: 1, steps: ['check'], note: 'For an ability check.'},
  {id: 'hex', label: 'Hex', names: ['hex'], die: 'd6', sign: 1, steps: ['damage'], type: 'necrotic', note: 'Extra damage against the cursed target. Needs concentration to last.'},
  {id: 'huntersMark', label: "Hunter's Mark", names: ["hunter s mark", 'hunters mark'], die: 'd6', sign: 1, steps: ['damage'], type: 'force', note: 'Extra damage against the marked target. Needs concentration to last.'},
  {id: 'divineFavor', label: 'Divine Favor', names: ['divine favor'], die: 'd4', sign: 1, steps: ['damage'], type: 'radiant', note: 'Extra damage on a weapon hit. Needs concentration to last.'}
]);
const BONUS_KEY = {
  attack: /^system\.rolls\.attack(?:\.(?:mwak|rwak|msak|rsak))?\.bonus$|^system\.abilities\.[a-z]+\.attack\.roll\.bonus$|^system\.bonuses\.(?:mwak|rwak|msak|rsak)\.attack$|^(?:attack|d20)$/,
  damage: /^system\.rolls\.damage(?:\.(?:mwak|rwak|msak|rsak))?\.bonus$|^system\.bonuses\.(?:mwak|rwak|msak|rsak)\.damage$|^damage$/
};
/** True when an effect already adds a bonus to this kind of roll through its own changes, so dnd5e counts it and a chip would count it twice. */
export function effectAutomates(effect, kind) {
  return changesOf(effect).some(c => BONUS_KEY[kind]?.test(String(c.key ?? '')) && String(c.value ?? '').trim() !== '' && !/^[+-]?0+$/.test(String(c.value).trim()));
}
/** The live effect or flag that says this actor has the thing, or null. */
export function findBonusSource(actor, row) {
  const flagged = ownFlags(actor).bonusDice?.[row.id];
  const effect = liveEffects(actor).find(e => nameIs(e.name, row.names) || ownFlags(e).bonusDie === row.id) ?? null;
  if (effect) return {effect, flagDie: validDie(ownFlags(effect).die)};
  if (flagged === true || validDie(flagged)) return {effect: null, flagDie: validDie(flagged)};
  return null;
}
/** The die of a source: fixed, from a flag, the name, a change value, the effect's origin bard, else a choice the player made or null. */
export function deriveDie(row, src, ctx = {}) {
  if (row.die) return {die: row.die, how: 'fixed'};
  if (src.flagDie) return {die: src.flagDie, how: 'flag'};
  const e = src.effect;
  const fromName = dieIn(e?.name); if (fromName) return {die: fromName, how: 'name'};
  for (const c of changesOf(e)) { const d = /^\s*\d*d(4|6|8|10|12)\s*$/i.exec(String(c.value ?? '')); if (d) return {die: `d${d[1]}`, how: 'change'}; }
  if (e?.origin && typeof ctx.env?.origin === 'function') {
    const level = safe(() => { const o = ctx.env.origin(e.origin); const a = o?.actor ?? o; return a?.classes?.bard?.system?.levels ?? a?.system?.classes?.bard?.levels ?? null; }, null);
    const d = bardicDie(level); if (d) return {die: d, how: 'bard'};
  }
  const mem = validDie(ctx.form?.fields?.[`die:${row.id}`]) ?? validDie(ctx.memory?.[ctx.actor?.uuid ?? ctx.actor?.id]?.[row.id]);
  if (mem) return {die: mem, how: 'chosen'};
  return {die: null, how: 'unknown'};
}
const dieTerm = (sign, die) => `${sign < 0 ? '-' : ''}1${die}`;
/** The variants for one step. A source whose own changes already add the bonus (dnd5e counts it) gets no chip. */
export function bonusVariants(step, ctx) {
  const actor = ctx.actor; if (!actor) return false;
  const variants = [];
  for (const row of BONUS_DICE) {
    if (!row.steps.includes(step)) continue;
    const src = findBonusSource(actor, row);
    if (!src || (src.effect && effectAutomates(src.effect, step))) continue;
    const d = deriveDie(row, src, ctx);
    const choose = d.how === 'unknown' || d.how === 'chosen';
    const shown = d.die ? `${row.sign < 0 ? '-' : '+'}1${d.die}` : '';
    variants.push({
      key: row.id, row, effectId: src.effect?.id ?? null, die: d.die, how: d.how, sign: row.sign, type: row.type ?? '', consumes: row.consumes === true && Boolean(src.effect),
      label: choose ? 'Bonus die' : `${row.label} ${shown}`, choose,
      text: choose ? `${row.label}: pick the die size. It is remembered for this character.` : `${row.label} adds ${shown.replace(/^\+/, '')}${step === 'damage' ? ` ${row.type} damage` : ' to the attack roll'}. ${row.note}`
    });
  }
  return variants.length ? {variants} : false;
}
/** Adds the die as a term of the first roll (a roll's situational term works the same way), or as its own damage roll when it has its own damage type. */
export function applyBonusDie(ctx, process) {
  const v = ctx.option?.detail; if (!v) return;
  const die = v.die ?? validDie(ctx.form?.fields?.[`die:${v.key}`]);
  if (!die || !process.rolls?.length) return;
  if (v.type) process.rolls.push({parts: [dieTerm(v.sign, die)], data: {}, options: {type: v.type, types: [v.type]}});
  else (process.rolls[0].parts ??= []).push(dieTerm(v.sign, die));
}
const bonusFields = ctx => { const v = ctx.option?.detail; return v?.choose ? [{name: `die:${v.key}`, label: 'Die size', type: 'select', options: DICE.map(d => ({value: d, label: d})), value: v.die ?? ''}] : []; };
for (const [id, step] of [['bonusDiceAttack', 'attack'], ['bonusDiceDamage', 'damage']]) {
  registerOptionToggle({id, label: 'Bonus die', step, group: 'bonusDice', order: 30, detect: ctx => bonusVariants(step, ctx), apply: applyBonusDie,
    text: ctx => ctx.option?.detail?.text, fields: bonusFields});
}
/** The effect ids a roll used up (Bardic Inspiration), for the panel to consume once after dnd5e has rolled. */
export function consumedEffects(toggles, checked) {
  return [...new Set(toggles.filter(t => checked[t.id] === true && t.detail?.consumes && t.detail.effectId).map(t => t.detail.effectId))];
}

/* =================== 2. cover =================== */
export const COVER_BONUS = Object.freeze({half: 2, threeQuarters: 5});
export const COVER_NAME = Object.freeze({none: 'none', half: 'half', threeQuarters: 'three-quarters', total: 'total'});
export const COVER_CHOICES = Object.freeze(['none', 'half', 'threeQuarters']);
/** The cover a token's actor has, as dnd5e 6.0.6 represents it: the statuses coverHalf, coverThreeQuarters and coverTotal. */
export function coverFromStatuses(statuses) {
  const s = new Set(statuses ?? []);
  return s.has('coverTotal') ? 'total' : s.has('coverThreeQuarters') ? 'threeQuarters' : s.has('coverHalf') ? 'half' : 'none';
}
/**
 * The cover for one target. dnd5e already adds a cover status's bonus to the actor's AC (`system.attributes.ac.cover`, actor.mjs `coverBonus`) and the
 * target descriptor stores that AC, with null for total cover. So the AC given here already contains the token's cover; a manual choice replaces it
 * (the token's bonus is taken back out first), and the same cover is never counted twice. The roll itself is never changed.
 */
export function coverInfo({ac, statuses, override = '', bonuses = COVER_BONUS} = {}) {
  const token = coverFromStatuses(statuses);
  const manual = COVER_CHOICES.includes(override);
  const chosen = manual ? override : token;
  const tokenBonus = token === 'total' ? 0 : (bonuses[token] ?? 0);
  const base = num(ac) === null ? null : ac - tokenBonus;
  if (chosen === 'total') {
    return {status: 'total', token, manual, bonus: 0, baseAc: null, effectiveAc: null, warn: 'Total cover: this target cannot be targeted directly.', line: 'Cover: total. This target cannot be targeted directly.'};
  }
  const bonus = chosen === 'none' ? 0 : (bonuses[chosen] ?? 0);
  let line = '';
  if (chosen !== 'none') line = `Cover: ${COVER_NAME[chosen]} (+${bonus} AC${manual ? ', set by you' : ''})`;
  else if (manual && token !== 'none') line = `Cover: none (set by you; the ${COVER_NAME[token]} cover on the token is not counted)`;
  return {status: chosen, token, manual, bonus, baseAc: base, effectiveAc: base === null ? null : base + bonus, warn: '', line};
}
/** Targets with their AC as the hit test should see it, plus the cover details. Targets without a usable AC keep a null AC. */
export function applyCoverToTargets(targets, overrides = {}, bonuses = COVER_BONUS) {
  return (targets ?? []).map(t => {
    const info = coverInfo({ac: t.ac, statuses: t.statuses, override: overrides?.[t.token] ?? '', bonuses});
    return {...t, ac: info.effectiveAc, cover: info};
  });
}
registerOptionToggle({
  id: 'coverOverride', kind: 'select', label: 'Cover', step: 'attack', group: 'cover', order: 40,
  detect: ctx => (ctx.targets?.length ? true : false),
  fields: ctx => (ctx.targets ?? []).flatMap((t, i) => {
    const key = t.token ?? `t${i}`;
    const token = coverFromStatuses(t.statuses);
    if (token === 'total') return [];
    const who = ctx.targets.length > 1 ? ` for ${t.name || 'target'}` : '';
    return [{
      name: `cover:${key}`, label: `Cover${who}`, type: 'select', value: ctx.form?.fields?.[`cover:${key}`] ?? '',
      options: [{value: '', label: token === 'none' ? 'As on the token (none)' : `As on the token (${COVER_NAME[token]})`}, {value: 'none', label: 'None'}, {value: 'half', label: 'Half'}, {value: 'threeQuarters', label: 'Three-quarters'}],
      hint: 'Used for the hit or miss only; the roll does not change.'
    }];
  })
});
registerOptionToggle({
  id: 'coverLine', kind: 'note', label: 'Cover', step: 'result', group: 'cover', order: 40,
  detect: ctx => (ctx.attack?.hit?.rows?.some(r => r.cover?.line) ? true : false),
  lines: ctx => (ctx.attack?.hit?.rows ?? []).filter(r => r.cover?.line).map(r => (ctx.attack.hit.rows.length > 1 ? `${r.name}: ` : '') + r.cover.line)
});

/* =================== 3. once-per-turn riders =================== */
/** The recognised once-per-turn damage features. Small and data-driven; anything else opts in with the flag flags.ashen-gate-combat-rolls.oncePerTurn (or the older flags.ashen-gate-utilities.oncePerTurn, still read) on its item or effect. */
export const RIDERS = Object.freeze([
  {id: 'sneak-attack', label: 'Sneak Attack', identifiers: ['sneak-attack'], names: ['sneak attack']},
  {id: 'colossus-slayer', label: 'Colossus Slayer', identifiers: ['colossus-slayer'], names: ['colossus slayer']},
  {id: 'divine-fury', label: 'Divine Fury', identifiers: ['divine-fury'], names: ['divine fury']}
]);
const DICE_FORMULA = /^[0-9d+\-*/(). ]+$/i;
export const isDiceFormula = f => typeof f === 'string' && DICE_FORMULA.test(f.trim()) && /\d/.test(f);
/** Replaces @a.b.c in a formula from roll data; a dice scale value is read through its `formula`. Returns null when anything stays unresolved. */
export function resolveFormula(formula, rollData = {}) {
  if (typeof formula !== 'string' || !formula.trim()) return null;
  let bad = false;
  const out = formula.replace(/@([a-zA-Z][\w.-]*)/g, (m, path) => {
    const v = path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), rollData);
    const t = isObj(v) ? (typeof v.formula === 'string' ? v.formula : null) : (typeof v === 'string' || typeof v === 'number' ? String(v) : null);
    if (t === null || t === '') { bad = true; return m; }
    return t;
  });
  return bad || !isDiceFormula(out) ? null : out.trim();
}
/** The rider's dice from the feature itself: its flag, else its first damage part (a scale value such as @scale.rogue.sneak-attack is resolved). Null when it cannot be told. */
export function riderDice(item, rollData) {
  const flag = ownFlags(item).oncePerTurn;
  if (isObj(flag) && isDiceFormula(flag.dice)) return flag.dice.trim();
  for (const activity of safe(() => entriesOf(item?.system?.activities), [])) {
    for (const part of entriesOf(activity?.damage?.parts)) {
      const f = safe(() => part.formula, '') || safe(() => part.custom?.formula, '');
      const r = resolveFormula(f, rollData); if (r) return r;
    }
  }
  return null;
}
/** The once-per-turn features the actor has: [{key, label, item}]. */
export function findRiders(actor) {
  const out = new Map();
  for (const item of itemsOf(actor)) {
    const id = identifierOf(item);
    const known = RIDERS.find(r => r.identifiers.includes(id) || nameIs(item.name, r.names));
    const flag = ownFlags(item).oncePerTurn;
    if (known) out.set(known.id, {key: known.id, label: known.label, item});
    else if (flag) out.set(`item-${item.id ?? id}`, {key: `item-${item.id ?? id}`, label: str(flag.label) || str(item.name) || 'Once per turn', item});
  }
  for (const e of liveEffects(actor)) {
    const flag = ownFlags(e).oncePerTurn;
    if (flag) out.set(`effect-${e.id ?? norm(e.name)}`, {key: `effect-${e.id ?? norm(e.name)}`, label: (isObj(flag) && str(flag.label)) || str(e.name) || 'Once per turn', item: e, dice: isObj(flag) && isDiceFormula(flag.dice) ? flag.dice.trim() : null});
  }
  return [...out.values()];
}

/**
 * The used-this-turn state machine. A marker is {combat: id|null, round, turn}. Events:
 *   {type: 'used', combat, round, turn}      the damage roll was made with the rider on
 *   {type: 'turn', combat, mine: boolean}    a combat's turn changed; `mine` is true when the actor's combatant is now up
 *   {type: 'round', combat}                  a combat's round changed
 *   {type: 'end', combat}                    a combat ended or was deleted
 *   {type: 'reset', key}                     the player pressed Reset (key omitted: all)
 * Outside combat a marker stays until Reset or the next combat round or turn. In combat it ends when the actor's next turn begins, or the combat ends.
 */
export function riderMarkers(markers, event, key) {
  const cur = isObj(markers) ? {...markers} : {};
  switch (event?.type) {
    case 'used': cur[key] = {combat: event.combat ?? null, round: num(event.round), turn: num(event.turn)}; return cur;
    case 'reset': if (event.key === undefined) return {}; delete cur[event.key]; return cur;
    case 'turn': return event.mine ? {} : cur;
    case 'round': for (const k of Object.keys(cur)) if (cur[k]?.combat === null) delete cur[k]; return cur;
    case 'end': for (const k of Object.keys(cur)) if (cur[k]?.combat === event.combat || cur[k]?.combat === null) delete cur[k]; return cur;
    default: return cur;
  }
}
/** The event for a changed combat, from what `updateCombat` reports. `changes` is the update; `actorIsCurrent` says whether this actor's combatant is up. */
export function combatEvent(changes, combat, actorIsCurrent) {
  if (!isObj(changes)) return null;
  const turned = 'turn' in changes || 'round' in changes;
  if (!turned) return null;
  if (actorIsCurrent) return {type: 'turn', combat: combat?.id ?? null, mine: true};
  return {type: 'round', combat: combat?.id ?? null};
}
export const riderIsUsed = (markers, key) => isObj(markers) && isObj(markers[key]);
/** The rider's dice as the panel would add them: the player's entry beats the derived dice; null when there are none. */
const riderChosenDice = (ctx, v) => { const typed = String(ctx.form?.fields?.[`riderDice:${v.key}`] ?? '').trim(); return isDiceFormula(typed) ? typed : v.dice; };
registerOptionToggle({
  id: 'oncePerTurn', label: 'Once per turn', step: 'damage', group: 'oncePerTurn', order: 20,
  detect: ctx => {
    const riders = findRiders(ctx.actor); if (!riders.length) return false;
    const markers = safe(() => ctx.env?.markers?.(), {}) ?? {};
    const rollData = safe(() => ctx.env?.rollData?.(ctx.actor), {}) ?? {};
    return {variants: riders.map(r => {
      const dice = r.dice ?? riderDice(r.item, rollData);
      const used = riderIsUsed(markers, r.key);
      return {key: r.key, label: r.label, dice, needsDice: !dice, used, disabled: used};
    })};
  },
  apply: (ctx, process, on) => {
    const v = ctx.option?.detail; if (!on || !v || v.used) return;
    const dice = riderChosenDice(ctx, v);
    if (dice && process.rolls?.length) (process.rolls[0].parts ??= []).push(dice);
  },
  text: ctx => {
    const v = ctx.option?.detail; if (!v) return '';
    if (v.used) return 'Used this turn';
    const dice = riderChosenDice(ctx, v);
    return dice ? `Adds ${dice} to the first damage roll. You decide whether it applies. Once per turn.` : 'The dice could not be read from the feature. Enter them below.';
  },
  fields: ctx => (ctx.option?.detail?.needsDice && !ctx.option.detail.used ? [{name: `riderDice:${ctx.option.detail.key}`, label: 'Dice', type: 'text', value: ctx.form?.fields?.[`riderDice:${ctx.option.detail.key}`] ?? '', hint: 'For example 3d6.'}] : []),
  actions: ctx => (ctx.option?.detail?.used ? [{id: 'reset', label: 'Reset', tip: `Clear the Used this turn marker for ${ctx.option.detail.label}`}] : []),
  run: (ctx, id) => (id === 'reset' ? ctx.env?.resetRider?.(ctx.option.detail.key) : undefined)
});
/** The rider keys a damage roll used, for the panel to mark once the roll is posted. */
export function usedRiders(toggles, checked) {
  return toggles.filter(t => t.baseId === 'oncePerTurn' && checked[t.id] === true && !t.detail?.used).map(t => t.detail.key);
}

/* =================== 4. versatile grip =================== */
export const GRIPS = Object.freeze(['oneHanded', 'twoHanded']);
const gripMode = on => (on ? 'twoHanded' : 'oneHanded');
registerOptionToggle({
  id: 'versatile', label: 'Two-handed grip', step: 'damage', group: 'versatile', order: 10, always: true,
  detect: ctx => {
    const mode = ctx.config?.attackMode;
    const ok = ctx.item?.system?.isVersatile === true && (mode === undefined || GRIPS.includes(mode)) && typeof ctx.activity?.getDamageConfig === 'function';
    return ok ? {from: mode ?? 'oneHanded'} : false;
  },
  initial: ctx => ctx.config?.attackMode === 'twoHanded',
  text: ctx => (ctx.form?.toggles?.[ctx.option?.id] ?? ctx.config?.attackMode === 'twoHanded') ? 'Two-handed: the weapon\'s versatile damage.' : 'One-handed: the weapon\'s normal damage. Tick for the versatile damage.',
  apply: (ctx, process, on) => {
    const mode = gripMode(on);
    if (process.attackMode === mode) return;
    const base = ctx.config ?? process;
    const input = {ability: base.ability, ammunition: base.ammunition, scaling: base.scaling, isCritical: false};
    const fresh = ctx.activity.getDamageConfig({...input, attackMode: mode}).rolls ?? [];
    const own = ctx.activity.getDamageConfig({...input, attackMode: base.attackMode}).rolls ?? [];
    process.rolls = fresh.concat((process.rolls ?? []).slice(own.length));
    process.attackMode = mode;
  }
});

/* =================== 5. rerolls =================== */
/** Whether the actor has Heroic Inspiration (dnd5e 6.0.6 `system.attributes.inspiration`, a boolean). */
export const hasInspiration = actor => actor?.system?.attributes?.inspiration === true;
/** The Lucky feat with a Luck Point left, or null. Needs the feat's uses to be set up, because the point is spent from them. */
export function findLucky(actor) {
  for (const item of itemsOf(actor)) {
    if (identifierOf(item) !== 'lucky' && norm(item.name) !== 'lucky') continue;
    const uses = item.system?.uses; const max = num(Number(uses?.max)); const left = num(uses?.value) ?? (max === null ? null : max - (num(uses?.spent) ?? 0));
    if (max && max > 0 && left !== null && left > 0) return {item, left, max};
  }
  return null;
}
/** The dnd5e behaviour to say rather than offer: Halfling Lucky is already in the roll (the d20 carries a "reroll a 1 once" modifier). */
export const halflingLucky = actor => Boolean(actor?.flags?.dnd5e?.halflingLucky);
export function rerollSources(ctx) {
  if (!ctx.attack || ctx.attack.rolls?.length === 0 || ctx.rerollState?.busy || ctx.rerollState?.done) return [];
  const out = [];
  if (hasInspiration(ctx.actor)) out.push({id: 'inspiration', label: 'Reroll with Heroic Inspiration…', confirm: {title: 'Spend Heroic Inspiration and reroll?', body: 'You must use the replacement roll. Heroic Inspiration is used up.', yes: 'Spend and reroll'}});
  const lucky = findLucky(ctx.actor);
  if (lucky) out.push({id: 'lucky', label: 'Roll again with Lucky…', confirm: {title: 'Spend a Luck Point and roll again?', body: `You keep the higher of the two rolls. ${plural(lucky.left, 'Luck Point', 'Luck Points')} left before this.`, yes: 'Spend and roll'}});
  return out;
}
/** Which roll the panel keeps: Heroic Inspiration always the replacement; Lucky the higher total (the earlier roll on a tie). */
export function keptRoll(sourceId, before, after) {
  if (sourceId === 'lucky') return num(after?.total) !== null && (num(before?.total) === null || after.total > before.total) ? 'after' : 'before';
  return 'after';
}
registerOptionToggle({
  id: 'reroll', kind: 'action', label: 'Reroll', step: 'result', group: 'reroll', order: 50,
  detect: ctx => (rerollSources(ctx).length || ctx.rerollState?.done ? true : false),
  actions: ctx => rerollSources(ctx),
  lines: ctx => (ctx.rerollState?.done ? [ctx.rerollState.sentence] : []),
  run: (ctx, id) => ctx.env?.reroll?.(id)
});
registerOptionToggle({
  id: 'halflingNote', kind: 'note', label: 'Halfling Lucky', step: 'result', group: 'reroll', order: 51,
  detect: ctx => {
    if (!halflingLucky(ctx.actor) || !ctx.attack) return false;
    return ctx.attack.d20?.results?.some(r => r.rerolled) || (ctx.attack.roll?.options?.halflingLucky ? true : false);
  },
  lines: ctx => [ctx.attack?.d20?.results?.some(r => r.rerolled)
    ? 'Halfling Lucky: a natural 1 was rerolled by dnd5e and the new die is used.'
    : 'Halfling Lucky is already part of this roll: dnd5e rerolls a natural 1 once by itself, so there is no button for it.']
});

/* =================== 6. reminders =================== */
/** One-line paraphrases of the 2024 weapon mastery properties (dnd5e's CONFIG.DND5E.weaponMasteries holds only the name and a link). */
export const MASTERY_TEXT = Object.freeze({
  cleave: 'On a melee hit, you can make a second attack roll against another creature within 5 feet of the target (no ability modifier to its damage).',
  graze: 'If you miss with this weapon, the target still takes damage equal to your ability modifier.',
  nick: 'The extra attack of the Light property can be made as part of the Attack action instead of as a Bonus Action.',
  push: 'On a hit against a Large or smaller creature, you can push it up to 10 feet straight away from you.',
  sap: 'On a hit, the target has Disadvantage on its next attack roll before the start of your next turn.',
  slow: 'On a hit, the target\'s Speed drops by 10 feet until the start of your next turn.',
  topple: 'On a hit, the target makes a Constitution save or falls Prone.',
  vex: 'On a hit, you have Advantage on your next attack roll against that target before the end of your next turn.'
});
/** Distance between two token rectangles in feet on a square grid with the usual 5-foot squares (touching tokens are 5), or null when it cannot be told. Rects in pixels. */
export function tokenDistanceFeet(a, b, grid) {
  if (!a || !b || !grid) return null;
  const size = num(grid.size), step = num(grid.distance);
  if (size === null || size <= 0 || step === null || step <= 0 || grid.square !== true) return null;
  if (grid.units && !/^(ft|feet|foot|')$/i.test(String(grid.units).trim())) return null;
  const parts = [a.x, a.y, a.width, a.height, b.x, b.y, b.width, b.height].map(num);
  if (parts.some(v => v === null)) return null;
  const gapX = Math.max(0, Math.abs((a.x + a.width / 2) - (b.x + b.width / 2)) - (a.width + b.width) / 2);
  const gapY = Math.max(0, Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)) - (a.height + b.height) / 2);
  return (Math.round(Math.max(gapX, gapY) / size) + 1) * step;
}
const CANNOT_ACT = ['dead', 'unconscious', 'incapacitated', 'paralyzed', 'stunned', 'petrified', 'sleeping'];
/** Whether a creature that opposes the attacker is within 5 feet and able to act: true/false, null when the attacker's place is not known. disposition: 1 friendly, -1 hostile. */
export function hostileAdjacent(attacker, others, grid) {
  if (!attacker || !grid) return null;
  let unknown = false;
  for (const o of others ?? []) {
    if (!o || o === attacker) continue;
    const opposed = (attacker.disposition === 1 && o.disposition === -1) || (attacker.disposition === -1 && o.disposition === 1);
    if (!opposed || [...(o.statuses ?? [])].some(s => CANNOT_ACT.includes(s))) continue;
    const d = tokenDistanceFeet(attacker, o, grid);
    if (d === null) { unknown = true; continue; }
    if (d <= 5) return true;
  }
  return unknown ? null : false;
}
const isRanged = actionType => actionType === 'rwak' || actionType === 'rsak';
const UNSEEN = ['invisible', 'hiding'];
const STATUS_NAME = {invisible: 'Invisible', hiding: 'Hiding', prone: 'Prone'};
const feet = n => `${Math.round(n)} feet`;
/**
 * The reminders for an attack, as short lines starting "Reminder:". They only say what the 2024 rules ask the player to remember; nothing is applied.
 * ctx.facts is a function returning {attackerStatuses, distances: [{name, feet}], hostileAdjacent}; each fact may be missing (null), and its reminder is then left out.
 */
export function reminderLines(ctx) {
  const lines = [];
  const facts = safe(() => ctx.facts?.() ?? {}, {}) ?? {};
  const actionType = safe(() => ctx.activity?.getActionType?.(ctx.form?.selects?.attackMode ?? ctx.config?.attackMode), undefined);
  const ranged = isRanged(actionType);
  const targets = ctx.targets ?? [];
  const dist = name => facts.distances?.find(d => d.name === name)?.feet ?? null;
  const range = ctx.item?.system?.range ?? {};
  // With automatic detection on (0.41.1) the panel applies long range, a hostile creature within 5 feet, Prone targets and Invisible creatures to the
  // roll itself and lists them in the Why line, so they are not repeated here. `ctx.auto` is set by the panel only when that option is on.
  const applied = ctx.auto === true;
  // Long range.
  if (!applied && ranged && num(range.value) && num(range.long) && range.long > range.value) {
    for (const t of targets) {
      const d = dist(t.name);
      if (d !== null && d > range.value && d <= range.long) lines.push(`Reminder: ${t.name || 'The target'} is about ${feet(d)} away, past normal range (${range.value} feet). An attack at long range has Disadvantage.`);
    }
  }
  // A ranged attack with a creature that opposes you next to you.
  if (!applied && ranged && facts.hostileAdjacent === true) lines.push('Reminder: a hostile creature that can act is within 5 feet of you. A ranged attack roll made there has Disadvantage.');
  // Prone targets.
  for (const t of targets) {
    if (applied || ![...(t.statuses ?? [])].includes('prone')) continue;
    const d = dist(t.name);
    if (ranged) lines.push(`Reminder: ${t.name || 'The target'} is Prone. A ranged attack against it has Disadvantage.`);
    else if (d !== null && d <= 5) lines.push(`Reminder: ${t.name || 'The target'} is Prone and within 5 feet. A melee attack against it has Advantage.`);
    else lines.push(`Reminder: ${t.name || 'The target'} is Prone. An attack from within 5 feet has Advantage; from farther away it has Disadvantage.`);
  }
  // Unseen attacker or target.
  const unseen = applied ? ['hiding'] : UNSEEN;
  const own = [...(facts.attackerStatuses ?? ctx.actor?.statuses ?? [])].filter(s => unseen.includes(s));
  if (own.length) lines.push(`Reminder: you are ${own.map(s => STATUS_NAME[s]).join(' and ')}. If the target cannot see you, your attack has Advantage.`);
  for (const t of targets) {
    const u = [...(t.statuses ?? [])].filter(s => unseen.includes(s));
    if (u.length) lines.push(`Reminder: ${t.name || 'The target'} is ${u.map(s => STATUS_NAME[s]).join(' and ')}. If you cannot see it, your attack has Disadvantage.`);
  }
  // Weapon mastery.
  const options = safe(() => ctx.item?.system?.masteryOptions, null);
  if (Array.isArray(options) && options.length) {
    const chosen = ctx.form?.selects?.mastery ?? ctx.config?.mastery ?? options[0]?.value;
    const opt = options.find(o => o.value === chosen) ?? options[0];
    const text = MASTERY_TEXT[opt?.value];
    if (opt && text) lines.push(`Reminder: you have mastery of this weapon. ${opt.label || opt.value}: ${text}`);
  }
  return lines;
}
registerOptionToggle({
  id: 'reminders', kind: 'note', label: 'Reminders', step: 'attack', group: 'reminders', order: 60,
  detect: ctx => (reminderLines(ctx).length ? true : false),
  lines: reminderLines
});
/** The statuses whose generic rule reminder is replaced by the more specific lines above, when reminders are shown. */
export const REPLACED_REMINDERS = Object.freeze({attacker: ['invisible'], target: ['prone', 'invisible']});
