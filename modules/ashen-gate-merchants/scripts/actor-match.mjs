/**
 * 0.3.0: the shop editor's smart guess for "Merchant actors (tokens)" (GM only; pure: nothing here reads Foundry or saves anything).
 * It ranks world Actors by how well their name (or prototype token name) matches the shop's merchant name, then the shop's name,
 * and puts first an Actor whose General Manager id is one of the shop's merchant NPC ids. It only suggests: the GM links with one click.
 * Same idea as Locations' "Suggest matches" for scenes, written here so Merchants needs nothing from Locations.
 */

/** Words that say nothing about WHO the merchant is. */
export const STOP_WORDS = new Set(['the', 'of', 'a', 'an', 'and', 'in', 'at', 'to', 'for', 'shop', 'store', 'stall', 'counter', 'workshop', 'merchant',
  'trader', 'goods', 'wares', 'emporium', 'npc', 'copy', 'test']);
/** A suggestion needs at least this score. */
export const THRESHOLD = 0.6;
/** At most this many Actors are suggested. */
export const MAX_SUGGESTED = 3;
/** Field weights: a perfect match on that field earns this. The shop name only backs a weaker guess. */
export const WEIGHTS = {merchant: 1, token: 0.95, shop: 0.75};

/** Lower-case, accent-free text. */
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
/** Words of a label: case, accents, punctuation and possessives folded; stop words and 1-letter words dropped. */
export function tokens(text) {
  return fold(String(text ?? '').replace(/['’]s\b/g, '')).split(/[^a-z0-9]+/).filter(t => t.length > 1 && !STOP_WORDS.has(t));
}
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length || !b.length) return a.length || b.length;
  let prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** One wanted word against one word of the Actor's name: 1 exact, 0.85 prefix (3+ letters), up to 0.85 for a near miss on long words. */
export function wordScore(want, have) {
  if (want === have) return 1;
  if (want.length >= 3 && have.startsWith(want)) return 0.85;
  if (have.length >= 3 && want.startsWith(have)) return 0.85;
  if (want.length >= 5 && have.length >= 5) { const s = 1 - levenshtein(want, have) / Math.max(want.length, have.length); if (s >= 0.78) return +(0.85 * s).toFixed(3); }
  return 0;
}
/**
 * 0..1: how well the Actor's name words cover the wanted words, both ways. "Jedri" for "Jedri" is 1; "Jedri" for "Jedri Coppervane" is
 * high (the merchant's first name); an Actor called "Guard" for "Jedri" is 0.
 */
export function nameScore(wantText, haveText) {
  const want = tokens(wantText), have = tokens(haveText);
  if (!want.length || !have.length) return 0;
  const best = w => Math.max(...have.map(h => wordScore(w, h)));
  const back = h => Math.max(...want.map(w => wordScore(w, h)));
  const cover = want.reduce((s, w) => s + best(w), 0) / want.length;
  const fit = have.reduce((s, h) => s + back(h), 0) / have.length;
  if (!cover && !fit) return 0;
  return +Math.max(cover, fit, (cover + fit) / 2).toFixed(3) * (cover && fit ? 1 : 0.9);
}

/** One Actor as a plain row: {uuid, name, tokenName, type, sourceId, playerOwned}. */
export function describeActor(a) {
  const src = a?.flags?.['ashen-gate-manager']?.source?.sourceId;
  return {uuid: String(a?.uuid ?? ''), name: String(a?.name ?? ''), tokenName: String(a?.prototypeToken?.name ?? ''), type: String(a?.type ?? ''),
    sourceId: typeof src === 'string' ? src : '', playerOwned: a?.hasPlayerOwner === true};
}

/**
 * Score one Actor row for a shop {merchantName, shopName, npcIds}. Returns {score, reason} (score 0 for no match).
 * A General Manager id on the shop's NPC list scores 1 ("its record names this NPC") before any name.
 */
export function scoreActor(shop, row) {
  if (row.sourceId && (shop.npcIds ?? []).includes(row.sourceId)) return {score: 1.1, reason: 'the shop\'s record names this NPC'};
  const raw = {
    merchant: nameScore(shop.merchantName, row.name),
    token: row.tokenName && row.tokenName !== row.name ? nameScore(shop.merchantName, row.tokenName) : 0,
    shop: nameScore(shop.shopName, row.name),
  };
  const [field, value] = Object.entries(raw).map(([k, v]) => [k, v * WEIGHTS[k]]).sort((a, b) => b[1] - a[1])[0];
  if (value <= 0) return {score: 0, reason: ''};
  const npc = row.type === 'npc' ? 0.03 : 0;
  const reason = {merchant: 'name matches the merchant', token: 'token name matches the merchant', shop: 'name matches the shop'}[field];
  return {score: +Math.min(1, value + npc).toFixed(3), reason};
}

/**
 * Rank Actors for a shop. `rows` from describeActor; `skip` holds uuids already linked here or running another shop.
 * Player characters are never suggested. Best first; ties by name. Returns [{row, score, reason}].
 */
export function suggestActors(shop, rows, {skip = new Set(), max = MAX_SUGGESTED, threshold = THRESHOLD} = {}) {
  const out = [];
  for (const row of rows ?? []) {
    if (!row?.uuid || row.playerOwned || skip.has(row.uuid)) continue;
    const s = scoreActor(shop, row);
    if (s.score >= threshold) out.push({row, ...s});
  }
  out.sort((a, b) => b.score - a.score || a.row.name.localeCompare(b.row.name, undefined, {numeric: true, sensitivity: 'base'}));
  return out.slice(0, max);
}
