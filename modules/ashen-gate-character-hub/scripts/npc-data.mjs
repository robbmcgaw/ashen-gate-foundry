/**
 * NPC sheet data (0.74.0): read-only view models for dnd5e 6.0.6 NPC Actors, built from the live Actor on every render. Nothing here is stored;
 * the Actor and its Items stay the only source of truth, and the Hub works out no rules of its own.
 *
 * dnd5e fields read (checked against dnd5e 6.0.6, NPCData / CreatureTemplate):
 *   system.attributes.hp {value, temp, max, tempmax, effectiveMax}, .ac.value, .movement, .prof, .init.total
 *   system.details {cr, xp.value, alignment, type {value, subtype, swarm, custom}}, system.traits {size, di, dr, dv, dm, ci, languages}
 *   system.resources.legres / legact {max, spent, value (derived)}, system.resources.lair {value: "has a lair", inside: "inside its lair", initiative}
 *   Items: system.uses {max, spent, value, recovery[{period, formula}]}, activities[].activation {type, value}, activities[].save
 */
import {dnd5eConfig, labelOf, num} from './constants.mjs';
import {itemRow, activitiesOf} from './items.mjs';
import {plainText} from './cards.mjs';
import {headerData} from './data.mjs';
import {canEdit} from './actions.mjs';

const str = v => (v === null || v === undefined ? '' : String(v)).trim();
const titleCase = k => String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase());

// ---------- Who is looking ----------

/**
 * What this user is to this NPC: {gm, owner, editable, observer, limited}. A GM is always an owner. An owner who is not a GM is a "follower" owner
 * (a companion given to a player): same sheet, minus the GM-only parts. An observer sees the sheet and changes nothing; a limited user only sees the portrait and name.
 */
export function npcAccess(actor, user = globalThis.game?.user) {
  const gm = user?.isGM === true;
  const owner = canEdit(actor, user);
  const limited = !gm && !owner && actor?.limited === true;
  return {gm, owner, editable: owner, limited, observer: !owner && !limited};
}

// ---------- HP adjust text ----------

export const HP_HINT = 'Type -5 for damage, +5 for healing, or 20 to set hit points.';
/**
 * Reads the HP adjust box: "-N" damage, "+N" healing, "N" sets hit points. Spaces and the typographic minus are accepted.
 * Returns {ok: true, kind: 'damage' | 'heal' | 'set', amount} or {ok: false, error}.
 */
export function parseHpInput(raw) {
  const text = String(raw ?? '').replace(/[−–—]/g, '-').replace(/\s+/g, '');
  if (!text) return {ok: false, error: `Type an amount first. ${HP_HINT}`};
  const m = /^([+-])?(\d{1,6})$/.exec(text);
  if (!m) return {ok: false, error: `"${String(raw).trim().slice(0, 20)}" isn't an amount. ${HP_HINT}`};
  const amount = Number(m[2]);
  if (m[1] && amount === 0) return {ok: false, error: 'Enter an amount above 0.'};
  return {ok: true, kind: m[1] === '-' ? 'damage' : m[1] === '+' ? 'heal' : 'set', amount};
}

// ---------- Header ----------

/** 0.125 → "1/8", 0.5 → "1/2"; whole numbers as they are; null → "—". */
export function crText(cr) {
  if (cr === null || cr === undefined || cr === '') return '—';
  const n = Number(cr);
  if (!Number.isFinite(n)) return '—';
  const frac = {0.125: '1/8', 0.25: '1/4', 0.5: '1/2'}[n];
  return frac ?? String(n);
}
/** "Medium Humanoid (Elf), Neutral Evil" pieces from dnd5e's config; unknown keys fall back to a readable form of the key. */
export function identityOf(actor) {
  const cfg = dnd5eConfig(), d = actor?.system?.details ?? {}, t = d.type ?? {};
  const size = labelOf(cfg.actorSizes?.[actor?.system?.traits?.size]) || '';
  let kind = str(t.custom) || labelOf(cfg.creatureTypes?.[t.value]) || (t.value ? titleCase(t.value) : '');
  if (kind && t.swarm) kind = `Swarm of ${labelOf(cfg.actorSizes?.[t.swarm]) || titleCase(t.swarm)} ${kind}`;
  if (kind && str(t.subtype)) kind = `${kind} (${str(t.subtype)})`;
  return {size, kind, alignment: str(d.alignment)};
}
/** The header line: "Medium Humanoid, Neutral Evil · CR 5 · 1,800 XP". */
export function identityLine(actor) {
  const {size, kind, alignment} = identityOf(actor), d = actor?.system?.details ?? {};
  const xp = num(d.xp?.value, NaN);
  const who = [[size, kind].filter(Boolean).join(' '), alignment].filter(Boolean).join(', ');
  return [who, d.cr === undefined ? '' : `CR ${crText(d.cr)}`, Number.isFinite(xp) && d.cr !== null ? `${xp.toLocaleString('en-US')} XP` : ''].filter(Boolean).join(' · ');
}
/** Everything the header shows (the Hub's headerData plus the NPC identity). */
export function npcHeader(actor) {
  const h = headerData(actor);
  return {...h, identity: identityLine(actor), cr: crText(actor?.system?.details?.cr), xp: num(actor?.system?.details?.xp?.value), init: num(actor?.system?.attributes?.init?.total ?? actor?.system?.attributes?.init?.mod)};
}

// ---------- Rows ----------

export const GROUPS = [
  {key: 'action', label: 'Actions', activation: ['action']},
  {key: 'bonus', label: 'Bonus Actions', activation: ['bonus']},
  {key: 'reaction', label: 'Reactions', activation: ['reaction']},
  {key: 'legendary', label: 'Legendary Actions', activation: ['legendary']},
  {key: 'lair', label: 'Lair Actions', activation: ['lair']},
  {key: 'traits', label: 'Traits', activation: null}   // usable features with another activation (special, none, minutes ...)
];
const ACTIVATION_GROUP = Object.fromEntries(GROUPS.filter(g => g.activation).flatMap(g => g.activation.map(a => [a, g.key])));

/** The first activity's activation type ('action', 'bonus', 'reaction', 'legendary', 'lair' ...), or ''. */
export const activationOf = item => activitiesOf(item).find(a => a?.activation?.type)?.activation?.type ?? '';
/** The cost of a legendary action in actions (the activity's activation value; 1 when it has none). */
export function legendaryCost(item) {
  const a = activitiesOf(item).find(x => x?.activation?.type === 'legendary');
  return a ? Math.max(1, Math.trunc(num(a.activation.value, 1)) || 1) : 1;
}
const abilityAbbr = key => titleCase(dnd5eConfig().abilities?.[key]?.abbreviation ?? key);
/** "DC 15 Dex" from the first activity that asks for a saving throw (dnd5e's prepared DC), else dnd5e's own save label. */
export function saveText(item) {
  for (const a of activitiesOf(item)) {
    const s = a?.save;
    if (!s) continue;
    const abilities = s.ability instanceof Set ? [...s.ability] : Array.isArray(s.ability) ? s.ability : s.ability ? [s.ability] : [];
    const dc = s.dc?.value ?? s.dc?.formula;
    if (abilities.length && dc !== undefined && dc !== null && dc !== '') return `DC ${dc} ${abilities.map(abilityAbbr).join('/')}`;
    if (str(a.labels?.save)) return str(a.labels.save);
  }
  return str(item?.labels?.save);
}

/**
 * Recharge state of an Item whose dnd5e recovery is a "recharge" profile, or null. `charged` = a use is left (dnd5e: uses.spent < uses.max);
 * `min` is the lowest d6 result that recharges it (the profile's formula, 6 by default).
 */
export function rechargeOf(item) {
  const uses = item?.system?.uses, rec = (Array.isArray(uses?.recovery) ? uses.recovery : [...(uses?.recovery ?? [])]).find(r => r?.period === 'recharge');
  if (!uses || !rec) return null;
  const max = Math.max(1, Math.trunc(num(uses.max, 1)) || 1), spent = Math.max(0, num(uses.spent)), value = num(uses.value, max - spent);
  const min = Math.min(6, Math.max(2, parseInt(rec.formula, 10) || 6));
  return {min, max, value, charged: value > 0, label: min >= 6 ? 'Recharge 6' : `Recharge ${min}–6`};
}

const isMultiattack = item => /^multiattack\b/i.test(str(item?.name));
const ROW_TYPES = new Set(['weapon', 'feat', 'consumable', 'equipment', 'tool', 'loot', 'container', 'spell']);

/** One list row: the Hub's item row plus the NPC facts (save DC, legendary cost, recharge) and the group it belongs in. */
export function npcRow(item) {
  const row = itemRow(item), activation = activationOf(item), recharge = rechargeOf(item);
  const group = row.usable ? (ACTIVATION_GROUP[activation] ?? 'traits') : 'passive';
  const facts = {...row.facts, save: saveText(item), recovery: recharge ? recharge.label : row.facts.recovery};
  return {...row, facts, activation, group, recharge, cost: group === 'legendary' ? legendaryCost(item) : null};
}
const bySortThenName = (a, b) => (num(a.sort) - num(b.sort)) || String(a.name).localeCompare(String(b.name));
const rowsOf = actor => [...(actor?.items ?? [])].filter(i => ROW_TYPES.has(i.type) && i.type !== 'spell').sort(bySortThenName).map(npcRow);

/** The Multiattack hint: the Multiattack feature's name and the first lines of its text, or null. */
export function multiattackHint(actor) {
  const item = [...(actor?.items ?? [])].find(isMultiattack);
  if (!item) return null;
  const text = plainText(item.system?.description?.value).replace(/\s*\n\s*/g, ' ').trim();
  return {id: item.id, name: item.name, text: text.length > 400 ? `${text.slice(0, 399).trimEnd()}…` : text};
}

/**
 * The Actions tab's groups, in stat-block order: only groups that have rows. Lair rows carry `blocked` (a short reason) while the creature is not in its lair.
 * A usable Multiattack stays a row; one with nothing to use is the hint line only.
 */
export function actionGroups(actor) {
  const lairOn = lairState(actor).inside, rows = rowsOf(actor);
  return GROUPS.map(g => ({key: g.key, label: g.label, items: rows.filter(r => r.group === g.key && !(isMultiattack({name: r.name}) && !r.usable))
    .map(r => ({...r, blocked: g.key === 'lair' && !lairOn ? 'Tick In its lair to use lair actions.' : ''}))})).filter(g => g.items.length);
}
/** Passive features (nothing to use) for the Traits tab. */
export function traitRows(actor) {
  return rowsOf(actor).filter(r => r.group === 'passive' && r.type === 'feat' && !isMultiattack({name: r.name}));
}
/** Spells on the NPC, by level (the Hub's spellsData), or null when it has none. */
export function hasSpells(actor) {
  if ([...(actor?.items ?? [])].some(i => i.type === 'spell')) return true;
  const slots = actor?.system?.spells ?? {};
  return Object.values(slots).some(s => num(s?.max) > 0);
}

// ---------- Boss resources ----------

export function lairState(actor) {
  const l = actor?.system?.resources?.lair ?? {};
  return {has: l.value === true, inside: l.inside === true};
}
const counter = r => ({max: Math.max(0, Math.trunc(num(r?.max))), spent: Math.max(0, Math.trunc(num(r?.spent))), value: Math.max(0, Math.trunc(num(r?.value, num(r?.max) - num(r?.spent))))});
/** Base (stored) maximum of a counter: dnd5e adds 1 in the lair to the prepared max, and the quick-set chips write the stored one. */
const baseMax = (actor, key) => Math.max(0, Math.trunc(num(actor?._source?.system?.resources?.[key]?.max, num(actor?.system?.resources?.[key]?.max))));

/**
 * Legendary Resistance, Legendary Actions and Lair for the boss band, or null when the NPC has none of them.
 * `costs` are the distinct action costs of its legendary actions (always including 1) for the Spend buttons.
 */
export function bossData(actor) {
  const r = actor?.system?.resources;
  if (!r) return null;
  const legres = counter(r.legres), legact = counter(r.legact), lair = lairState(actor);
  const rows = rowsOf(actor), lairRows = rows.filter(x => x.group === 'lair'), legRows = rows.filter(x => x.group === 'legendary');
  if (!legres.max && !legact.max && !lair.has && !lairRows.length && !legRows.length) return null;
  const costs = [...new Set([1, ...legRows.map(x => x.cost)])].sort((a, b) => a - b).slice(0, 4);
  return {legres, legact: {...legact, base: baseMax(actor, 'legact')}, lair: {...lair, rows: lairRows.length}, costs, quick: [1, 2, 3]};
}

// ---------- Info ----------

const keysOf = v => v instanceof Set ? [...v] : Array.isArray(v) ? v : [];
const labelIn = (map, key) => { for (const [k, v] of Object.entries(map ?? {})) { if (k === key) return labelOf(v); if (v && typeof v === 'object' && v.children) { const f = labelIn(v.children, key); if (f) return f; } } return ''; };
const traitList = (trait, map) => [...keysOf(trait?.value).map(k => labelIn(map, k) || titleCase(k)), ...str(trait?.custom).split(';').map(x => x.trim()).filter(Boolean)];

/** Damage resistances, immunities, vulnerabilities and condition immunities as label lists (dnd5e's own trait data). */
export function defensesData(actor) {
  const cfg = dnd5eConfig(), t = actor?.system?.traits ?? {};
  return [['Damage Resistances', traitList(t.dr, cfg.damageTypes)], ['Damage Immunities', traitList(t.di, cfg.damageTypes)], ['Damage Vulnerabilities', traitList(t.dv, cfg.damageTypes)],
    ['Condition Immunities', traitList(t.ci, cfg.conditionTypes)]].map(([label, list]) => ({label, list}));
}
export function sensesAndLanguages(actor) {
  const cfg = dnd5eConfig(), sys = actor?.system ?? {}, senses = sys.attributes?.senses ?? {}, ranges = senses.ranges ?? senses, units = senses.units ?? 'ft';
  const list = Object.keys(cfg.senses ?? {darkvision: 1, blindsight: 1, tremorsense: 1, truesight: 1}).filter(k => num(ranges[k]) > 0)
    .map(k => `${labelOf(cfg.senses?.[k]) || titleCase(k)} ${num(ranges[k])} ${units}`);
  if (senses.special) list.push(String(senses.special));
  const passive = num(sys.skills?.prc?.passive, NaN);
  if (Number.isFinite(passive)) list.push(`Passive Perception ${passive}`);
  return {senses: list, languages: traitList(sys.traits?.languages, cfg.languages)};
}
/** The prototype token facts shown on the Info tab: size, disposition, linked. */
export function tokenInfo(actor) {
  const t = actor?.prototypeToken;
  if (!t) return null;
  const disp = globalThis.CONST?.TOKEN_DISPOSITIONS ?? {HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1, SECRET: -2};
  const name = Object.entries(disp).find(([, v]) => v === t.disposition)?.[0];
  return {size: `${num(t.width, 1)} × ${num(t.height, 1)}`, disposition: name ? titleCase(name.toLowerCase()) : '', linked: t.actorLink === true};
}

// ---------- GM notes ----------

export const NOTES_FLAG = 'gmNotes';
export const NOTES_MAX = 20000;
