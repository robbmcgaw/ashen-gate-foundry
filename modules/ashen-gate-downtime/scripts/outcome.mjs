/**
 * What a resolved request can hand out besides text: items and gold. Pure: no Foundry globals. The stored shape (on request.result):
 *   items: [{key, uuid, itemId, name, quantity, include, given, error}]   references only (a world or compendium uuid and the name), never item data
 *   gold:  null | {amount, to: 'character' | 'fund'}      goldGiven: boolean
 * The GM edits all of it until results are released; nothing reaches an Actor before that. Delivery is idempotent: a line that is `given`
 * is never given again, and a line the GM unticked (include false) is never given.
 */
import {LIMITS} from './constants.mjs';
import {costDue, costRecord, payerText} from './cost.mjs';

const plain = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const wholeIn = (v, lo, hi) => Number.isSafeInteger(v) && v >= lo && v <= hi;
const ID_RE = /^[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+$/;
const BAD = /[<>"\u0000-\u001f]/;
export const GOLD_TARGETS = Object.freeze(['character', 'fund']);

/** The outcome stored on a result, with defaults for anything missing (an older request has none). Never throws. */
export function outcomeOf(result) {
  const items = (Array.isArray(result?.items) ? result.items : []).filter(plain).map((l, i) => ({
    key: typeof l.key === 'string' && l.key ? l.key : `I${i + 1}`, uuid: String(l.uuid ?? ''), itemId: typeof l.itemId === 'string' && l.itemId ? l.itemId : null,
    name: String(l.name ?? ''), quantity: wholeIn(l.quantity, 1, LIMITS.maxItemQuantity) ? l.quantity : 1, include: l.include !== false, given: l.given === true, error: typeof l.error === 'string' ? l.error : '',
  }));
  const g = plain(result?.gold) && wholeIn(result.gold.amount, 1, LIMITS.maxGold) && GOLD_TARGETS.includes(result.gold.to) ? {amount: result.gold.amount, to: result.gold.to} : null;
  return {items, gold: g, goldGiven: g !== null && result?.goldGiven === true, goldError: typeof result?.goldError === 'string' ? result.goldError : ''};
}

/** Problems with an outcome the GM is saving, as plain sentences. ctx: {payFund, fundAvailable}. Empty array = fine. */
export function outcomeProblems({items, gold}, ctx = {}) {
  const e = [];
  if (items !== undefined) {
    if (!Array.isArray(items)) return ['Items must be a list.'];
    if (items.length > LIMITS.maxOutcomeItems) e.push(`Attach up to ${LIMITS.maxOutcomeItems} items.`);
    const seen = new Set();
    for (const l of items) {
      if (!plain(l)) { e.push('Each item needs a reference.'); continue; }
      if (typeof l.uuid !== 'string' || !l.uuid || l.uuid.length > 300 || BAD.test(l.uuid)) e.push('An item has no usable reference. Pick it again.');
      else if (seen.has(l.uuid)) e.push(`${l.name || 'An item'} is listed twice. Raise its quantity instead.`);
      else seen.add(l.uuid);
      if (typeof l.name !== 'string' || !l.name.trim() || l.name.length > 120 || BAD.test(l.name)) e.push('An item needs a plain name (up to 120 characters).');
      if (l.itemId !== undefined && l.itemId !== null && l.itemId !== '' && !(typeof l.itemId === 'string' && ID_RE.test(l.itemId))) e.push(`${l.name || 'An item'} has a malformed id.`);
      if (!wholeIn(l.quantity, 1, LIMITS.maxItemQuantity)) e.push(`${l.name || 'An item'}: quantity must be a whole number from 1 to ${LIMITS.maxItemQuantity}.`);
      if (l.include !== undefined && typeof l.include !== 'boolean') e.push(`${l.name || 'An item'}: include must be on or off.`);
    }
  }
  if (gold !== undefined && gold !== null) {
    if (!plain(gold) || !wholeIn(gold.amount, 1, LIMITS.maxGold)) e.push(`Gold must be a whole number of gp from 1 to ${LIMITS.maxGold}, or empty.`);
    else if (!GOLD_TARGETS.includes(gold.to)) e.push('Choose where the gold goes: the character or the party fund.');
    else if (gold.to === 'fund' && ctx.payFund !== true) e.push('Paying into the party fund is off. Turn on "Pay gold into the party fund" in GM Setup, or pay the character.');
    else if (gold.to === 'fund' && ctx.fundAvailable !== true) e.push('The party fund needs Ashen Gate | Party Fund to be active. Pay the character instead.');
  }
  return e;
}

/** The stored lines for a new outcome: nothing is given yet. Keys of lines already on the result are kept, so a line keeps its name when edited. */
export function buildOutcome(input, previous) {
  const prev = outcomeOf(previous);
  const keyFor = uuid => prev.items.find(l => l.uuid === uuid)?.key;
  let n = prev.items.length;
  const used = new Set();
  const next = k => { let key = k; while (!key || used.has(key)) key = `I${++n}`; used.add(key); return key; };
  const items = input.items === undefined ? prev.items : input.items.map(l => ({
    key: next(keyFor(l.uuid)), uuid: l.uuid, itemId: l.itemId ? l.itemId : null, name: l.name.trim(), quantity: l.quantity, include: l.include !== false, given: false, error: '',
  }));
  const gold = input.gold === undefined ? prev.gold : (input.gold ? {amount: input.gold.amount, to: input.gold.to} : null);
  return {items, gold, goldGiven: false, goldError: ''};
}

/** True while a released request still has something to settle: an item or gold not given, or a cost not taken. */
export const requestOutstanding = r => outstanding(r.result) || costDue(r);

/** True while something the GM chose for a released result has not reached the character. */
export function outstanding(result) {
  const o = outcomeOf(result);
  return o.items.some(l => l.include && !l.given) || (o.gold !== null && !o.goldGiven);
}

export const goldText = g => (g ? `${g.amount} gp${g.to === 'fund' ? ' to the party fund' : ''}` : '');
export const itemText = l => `${l.name}${l.quantity > 1 ? ` x${l.quantity}` : ''}`;

/** What the viewer may see of an outcome. A player sees only what actually arrived, once released; the GM sees every line and its state. */
export function outcomeView(result, {gm, released}) {
  const o = outcomeOf(result);
  if (gm) {
    return {
      items: o.items.map(l => ({key: l.key, uuid: l.uuid, itemId: l.itemId, name: l.name, quantity: l.quantity, include: l.include, given: l.given, error: l.error,
        state: !l.include ? 'Left out' : l.given ? 'Given' : l.error ? `Not given: ${l.error}` : released ? 'Waiting to be given' : 'Given when released'})),
      gold: o.gold, goldGiven: o.goldGiven, goldError: o.goldError,
      goldState: !o.gold ? '' : o.goldGiven ? 'Paid' : o.goldError ? `Not paid: ${o.goldError}` : released ? 'Waiting to be paid' : 'Paid when released',
      goldText: goldText(o.gold),
    };
  }
  if (!released) return {items: [], gold: null, goldGiven: false, goldText: ''};
  const gold = o.gold && o.goldGiven ? o.gold : null;
  return {items: o.items.filter(l => l.include && l.given).map(l => ({name: l.name, quantity: l.quantity})), gold, goldGiven: gold !== null, goldText: goldText(gold)};
}

/** Case-insensitive name search over a list of {id, uuid, name, type}, best matches first (starts-with, then contains). Never throws. */
export function searchItems(list, query, {limit = 20} = {}) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const hits = [];
  for (const it of Array.isArray(list) ? list : []) {
    const name = String(it?.name ?? '');
    const at = name.toLowerCase().indexOf(q);
    if (at >= 0 && it?.uuid) hits.push({it, at});
  }
  hits.sort((a, b) => (a.at === 0 ? 0 : 1) - (b.at === 0 ? 0 : 1) || a.it.name.localeCompare(b.it.name));
  return hits.slice(0, limit).map(h => h.it);
}

/**
 * Gives what is outstanding on one released request. Idempotent and per line: each item is added in one step and marked given right
 * after, so a failure leaves the other lines as they are and the report says exactly what did and did not happen.
 * ctx: {request, actorExists(), actorName, gifts: {findItem(line), giveItem(actorId, line, grantKey)->{already}, payCharacter(actorId, amount), charge(actorId, gp, from, reason)->{paid, warning?}, fund: {available(), pay(amount, reason)}},
 *       payFund (GM Setup), mark(patch) -> Promise (saves; patch {kind:'item', key, ok, error} | {kind:'gold', ok, error})}
 * Returns {requestId, lines: [{kind, label, ok, already, reason}], complete}.
 */
export async function deliverRequest(ctx) {
  const r = ctx.request, o = outcomeOf(r.result), lines = [];
  const note = async (patch, line) => { lines.push(line); try { await ctx.mark(patch); } catch (err) { line.warning = `It was ${patch.ok ? 'done' : 'attempted'} but Downtime could not save that (${err?.message ?? err}).${(patch.kind === 'gold' || patch.kind === 'cost') && patch.ok ? ` Check ${patch.kind === 'cost' ? 'who paid' : 'the character'} before trying again, or the gold would be ${patch.kind === 'cost' ? 'taken' : 'paid'} twice.` : ''}`; } };
  const fail = (kind, label, err) => ({kind, label, ok: false, already: false, reason: String(err?.message ?? err ?? 'Unknown problem.')});
  const hasActor = ctx.actorExists();
  // The cost first (materials are bought before the work), once: a cost taken is marked at once and never taken again.
  if (costDue(r)) {
    const c = costRecord(r.result), label = `${c.amount} gp from ${payerText(c.from, ctx.actorName ?? null)}`;
    try {
      if (c.from === 'character' && !hasActor) throw new Error('The character no longer exists.');
      if (!ctx.gifts?.charge) throw new Error('Taking gold is not available here.');
      const out = await ctx.gifts.charge(r.actorId, c.amount, c.from, ctx.reason ?? 'Downtime');
      const line = {kind: 'cost', label, ok: true, already: false, reason: '', paid: out?.paid ?? ''};
      if (out?.warning) line.warning = out.warning;
      await note({kind: 'cost', ok: true, error: '', paid: out?.paid ?? ''}, line);
    } catch (err) {
      const f = fail('cost', label, err);
      await note({kind: 'cost', ok: false, error: f.reason}, f);
    }
  }
  for (const l of o.items) {
    if (!l.include || l.given) continue;
    const label = itemText(l);
    if (!hasActor) { await note({kind: 'item', key: l.key, ok: false, error: 'The character no longer exists.'}, fail('item', label, 'The character no longer exists.')); continue; }
    try {
      if (!ctx.gifts?.giveItem) throw new Error('Giving items is not available here.');
      const found = await ctx.gifts.findItem(l);
      if (!found?.ok) throw new Error(found?.reason || `${l.name} could not be found.`);
      const res = await ctx.gifts.giveItem(r.actorId, l, `${r.id}:${l.key}`);
      await note({kind: 'item', key: l.key, ok: true, error: ''}, {kind: 'item', label, ok: true, already: res?.already === true, reason: ''});
    } catch (err) {
      const f = fail('item', label, err);
      await note({kind: 'item', key: l.key, ok: false, error: f.reason}, f);
    }
  }
  if (o.gold && !o.goldGiven) {
    const label = goldText(o.gold);
    try {
      if (!hasActor) throw new Error('The character no longer exists.');
      if (o.gold.to === 'fund') {
        if (ctx.payFund !== true) throw new Error('Paying into the party fund is off in GM Setup.');
        if (ctx.gifts?.fund?.available?.() !== true) throw new Error('Ashen Gate | Party Fund is not active, so the party fund is not available.');
        await ctx.gifts.fund.pay(o.gold.amount, ctx.reason ?? 'Downtime');
      } else {
        if (!ctx.gifts?.payCharacter) throw new Error('Paying gold is not available here.');
        await ctx.gifts.payCharacter(r.actorId, o.gold.amount);
      }
      await note({kind: 'gold', ok: true, error: ''}, {kind: 'gold', label, ok: true, already: false, reason: ''});
    } catch (err) {
      const f = fail('gold', label, err);
      await note({kind: 'gold', ok: false, error: f.reason}, f);
    }
  }
  return {requestId: r.id, lines, complete: lines.every(x => x.ok)};
}
