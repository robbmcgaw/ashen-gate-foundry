/* ---- 0.7.0 The GM's turn line: the rules half (pure; no Foundry globals). ----
   At the start of an NPC's turn the GM gets a short whispered card from the creature's combat data (ag-combat-data/1, flags.ashen-gate-battle-sim read as
   plain properties by the shared rules): which recharge or limited-use abilities are ready and when to hold them (useHint), who it would rather target
   (targeting, with the healer rule), and which spells it opens with or avoids (spellPrefs). It is a reminder: nothing is rolled, targeted or written
   until the GM clicks "Target it", and that only sets the GM's own targets. Invalid data is listed as "Ignored: ..." and never repaired. */
import {useHintFor, useHintHold, useHintText, useHintProblems, targetingFor, targetingProblems, rankTargets, spellPrefsFor, spellPrefsProblems, spellPrefsView, isSpellcastingFeat, spellOpenerCategory} from './ag-rules-contracts.mjs';

/** World setting key: post the GM turn line at the start of an NPC's turn (default on). */
export const TURN_LINES = 'turnLines';
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };
const arr = c => (c?.values ? [...c.values()] : Array.isArray(c) ? c : []);
const hasProp = (item, p) => { const s = item?.system?.properties; return Boolean(s?.has ? s.has(p) : Array.isArray(s) && s.includes(p)); };

/** "Recharge 5–6" for a recharge on 5, "Recharge 6" for 6, '' when the Item does not recharge. */
export function rechargeText(item) {
  const r = arr(item?.system?.uses?.recovery).find(x => x?.period === 'recharge');
  if (!r) return '';
  const n = num(r.formula) ?? 6;
  return n >= 6 ? 'Recharge 6' : `Recharge ${n}–6`;
}
/** {value, max} of an Item's uses; null where dnd5e gives none. */
export function usesOf(item) {
  const u = item?.system?.uses, max = num(u?.max);
  if (!u || max === null || max <= 0) return null;
  const value = num(u.value) ?? Math.max(0, max - (num(u.spent) ?? 0));
  return {value, max};
}
const TARGET_LABEL = {nearest: 'nearest', lowestHp: 'lowest HP', lowestHpPct: 'lowest HP%', lowestAc: 'lowest AC', highestAc: 'highest AC', concentrating: 'concentrating', notRestrained: 'not restrained', marked: 'marked', lastAttacker: 'last attacker'};
export const selectorLabel = s => (s.by === 'class' ? s.any.join(' or ') : TARGET_LABEL[s.by] ?? s.by);

/** Lines for the Items that carry a valid useHint, in the order the Items come. */
export function hintLines({items, hpPct = 100, round = 1, autoRecharge = true}) {
  const out = [];
  for (const item of items ?? []) {
    const hint = useHintFor(item); if (!hint) continue;
    const u = usesOf(item), recharge = rechargeText(item);
    if (u && u.value <= 0) { out.push({kind: 'hint', text: recharge && !autoRecharge ? `${item.name}: ${recharge} not rolled (dnd5e's Auto recharge is off; roll it from the sheet)` : `${item.name}: uncharged${recharge ? ` (${recharge})` : ''}`}); continue; }
    const hold = useHintHold(hint, {hpPct, round, targets: null});
    out.push({kind: 'hint', text: `${item.name}: ready${u && u.max > 1 ? ` (${u.value} of ${u.max} left)` : ''}, ${hold ?? useHintText(hint)}`});
  }
  return out;
}

/** The targeting line and the suggested target. `candidates` as rankTargets takes them (with a token id as `id`); `previousId` is the GM's last "Target it". */
export function targetLine({actor, candidates, previousId = null}) {
  const t = targetingFor(actor); if (!t) return null;
  const prefers = `Prefers ${t.order.map(selectorLabel).join(', then ')}.`;
  const r = rankTargets(t, candidates, {previousId});
  if (!r.pick) return {kind: 'target', text: `${prefers} No legal target in view.`, tokenId: null};
  return {kind: 'target', text: `${prefers} Suggests: ${r.pick.name} (${r.reason}).`, tokenId: r.pick.id};
}

/**
 * The caster's spells that belong to an opener category (shared rule: control = a save whose linked effect applies a condition, attack = attack/damage, buff =
 * utility/enchant/heal, summon = summon), in item order, leaving out the avoided ones. Read from each spell's dnd5e activities; never throws on odd data.
 */
export function openerSpells(spells, category, avoid = []) {
  const skip = new Set(avoid.map(n => String(n).trim().toLowerCase()));
  const out = [];
  for (const sp of spells ?? []) {
    try {
      if (skip.has(String(sp.name).trim().toLowerCase())) continue;
      const effects = arr(sp.effects);
      const hit = arr(sp.system?.activities).some(a => spellOpenerCategory({
        type: a?.type,
        appliesCondition: arr(a?.effects).some(l => arr(effects.find(e => e?.id === (l?._id ?? l?.id))?.statuses).length > 0),
        hasDamage: arr(a?.damage?.parts).length > 0,
        affects: a?.target?.affects?.type ?? ''
      }) === category);
      if (hit) out.push(sp.name);
    } catch { /* odd data names nothing */ }
  }
  return out;
}

/**
 * The creature that last damaged this one, from the chat log: the newest dnd5e damage message (message type "damage") created since `since` (a timestamp, the
 * combat's creation) whose recorded targets (system.targets) include this creature and which was not rolled by this creature itself. dnd5e records those
 * targets from the roller's targets when the damage is rolled, so this is who the damage was aimed at, not proof it was applied. A message of healing rolls
 * does not count. Returns {token, actor} (the speaker's ids) or null when no such message is known: never a guess.
 * `me`: {tokens: [token id or uuid], actors: [actor id or uuid]}.
 */
export function lastAttackerOf(messages, {me, since}) {
  if (!Number.isFinite(since)) return null;
  const mine = new Set([...(me?.tokens ?? []), ...(me?.actors ?? [])].filter(Boolean));
  if (!mine.size) return null;
  const healing = new Set(['healing', 'temphp']);
  const isHealing = rolls => rolls.length > 0 && rolls.every(r => { const t = r?.options?.types ?? (r?.options?.type ? [r.options.type] : []); const l = arr(t); return l.length > 0 && l.every(x => healing.has(x)); });
  const list = [...arr(messages)].filter(m => m && m.type === 'damage' && Number.isFinite(Number(m.timestamp)) && Number(m.timestamp) >= since).sort((a, b) => Number(b.timestamp) - Number(a.timestamp));
  for (const m of list) {
    const rolls = arr(m.rolls);
    if (!rolls.length || isHealing(rolls)) continue;
    if (!arr(m.system?.targets).some(d => mine.has(d?.token) || mine.has(d?.actor))) continue;
    const sp = m.speaker ?? {};
    if (mine.has(sp.token) || mine.has(sp.actor)) continue;
    if (!sp.token && !sp.actor) continue;
    return {token: sp.token ?? null, actor: sp.actor ?? null};
  }
  return null;
}

/** The spell line from a valid spellPrefs on the Spellcasting feat. */
export function spellLine({items, hpPct = 100, round = 1, concentrating = false}) {
  const list = arr(items), spells = list.filter(i => i?.type === 'spell'), names = spells.map(s => s.name);
  const feat = list.find(i => isSpellcastingFeat(i) && spellPrefsFor(i, {spellNames: names}));
  if (!feat) return null;
  const prefs = spellPrefsFor(feat, {spellNames: names}), view = spellPrefsView(prefs, {round, hpPct, concentrating});
  const byName = new Map(spells.map(s => [String(s.name).trim().toLowerCase(), s]));
  const parts = [];
  if (view.openerNow) {
    const names = openerSpells(spells, view.openerNow, prefs.avoid ?? []);
    parts.push(`open with ${view.openerNow}${names.length ? ` (${names.join(', ')})` : ''}`);
  }
  const now = view.preferNow.map(n => byName.get(n)).filter(Boolean).map(s => { const u = usesOf(s); return `${s.name}${u ? (u.value > 0 ? ` (${u.value} of ${u.max} left)` : ' (none left)') : ''}`; });
  if (now.length) parts.push(`prefers ${now.join(', ')}`);
  if (prefs.avoid?.length) parts.push(`avoids ${prefs.avoid.join(', ')}`);
  if (view.keepConcentration) parts.push('is concentrating and will not start another concentration spell');
  return parts.length ? {kind: 'spells', text: `${parts[0][0].toUpperCase()}${parts[0].slice(1)}${parts.length > 1 ? `; ${parts.slice(1).join('; ')}` : ''}.`} : null;
}

/** "Ignored: ..." lines for flags that are present but invalid (never used, never repaired). */
export function problemLines({actor, items}) {
  const list = arr(items), names = list.filter(i => i?.type === 'spell').map(i => i.name), out = [];
  for (const p of targetingProblems(actor)) out.push({kind: 'problem', text: `Ignored: ${p}`});
  for (const item of list) for (const p of [...useHintProblems(item), ...spellPrefsProblems(item, {spellNames: names})]) out.push({kind: 'problem', text: `Ignored on ${item.name}: ${p}`});
  return out;
}

/**
 * Everything the card says for one NPC turn: [{kind: 'hint'|'target'|'spells'|'problem', text, tokenId?}]. Empty when the creature has no combat data,
 * so an unflagged creature gets no card at all.
 */
export function buildTurnLines({actor, items, candidates = [], hpPct = 100, round = 1, concentrating = false, autoRecharge = true, previousId = null}) {
  const lines = [...hintLines({items, hpPct, round, autoRecharge})];
  const t = targetLine({actor, candidates, previousId}); if (t) lines.push(t);
  const s = spellLine({items, hpPct, round, concentrating}); if (s) lines.push(s);
  lines.push(...problemLines({actor, items}));
  return lines;
}

/** The whispered card (GM only). `esc` is the module's escapeHTML. A target line has a "Target it" button naming the token id only. */
export function turnCardHTML({name, lines}, esc) {
  if (!lines?.length) return '';
  const row = l => `<li>${esc(l.text)}${l.kind === 'target' && l.tokenId ? ` <button type="button" data-agcr-target="${esc(l.tokenId)}">Target it</button>` : ''}</li>`;
  return `<div class="agcr-turn-card"><p><strong>${esc(name)}</strong>: this turn</p><ul>${lines.map(row).join('')}</ul></div>`;
}
