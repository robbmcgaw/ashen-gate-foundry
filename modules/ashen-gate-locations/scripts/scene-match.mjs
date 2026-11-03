/**
 * 0.47.0: the scene picker's pure logic (GM only; nothing here reads Foundry or saves anything).
 * describeScene() turns a Scene document into a plain row; sorting, grouping, searching and "Suggest matches" work on those rows.
 * Suggest matches ranks scenes by how well their name, background art file name, navigation name and folder path match a location's name.
 * It only ranks: it never links anything, never browses the Assets folder or any file listing.
 */

/** Words that say nothing about WHICH place a scene is (ignored when matching). */
export const STOP_WORDS = new Set(['map', 'maps', 'scene', 'scenes', 'the', 'of', 'a', 'an', 'and', 'in', 'at', 'to', 'for', 'copy', 'img', 'image', 'bg', 'background', 'final', 'v1', 'v2', 'battlemap']);
/** Field weights, the score a perfect match on that field earns. Folder alone stays under the threshold (it only backs up another field). */
export const WEIGHTS = {name: 1, art: 0.95, nav: 0.9, folder: 0.5};
/** A scene must score at least this to be Suggested. */
export const THRESHOLD = 0.55;
/** At most this many scenes are marked Suggested. */
export const MAX_SUGGESTED = 3;
/** A field counts as "matching" (and is named in the reason) from this raw similarity. */
export const FIELD_MATCH = 0.6;
const AGREE_BONUS = 0.08, REGION_BONUS = 0.05;

/** Lower-case, accent-free text. */
export const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

/** File name of a path or URL without folders, query or extension; percent-escapes decoded when valid. */
export function baseName(path) {
  let s = String(path ?? '').split(/[?#]/)[0].split(/[\\/]/).pop() ?? '';
  try { s = decodeURIComponent(s); } catch { /* keep as is */ }
  return s.replace(/\.[A-Za-z0-9]{2,5}$/, '');
}

/** Words of a label: camelCase, underscores, dashes, dots and punctuation split; accents and case folded; stop words and 1-letter words dropped. */
export function tokens(text, {keepStops = false} = {}) {
  const spaced = String(text ?? '').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  return fold(spaced).split(/[^a-z0-9]+/).filter(t => t.length > 1 && (keepStops || !STOP_WORDS.has(t)));
}

/** Levenshtein distance. */
export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({length: b.length + 1}, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}
/** 0..1, 1 = identical. */
export const similarity = (a, b) => { const m = Math.max(a.length, b.length); return m ? 1 - levenshtein(a, b) / m : 1; };

/** How well one wanted word matches one word of a field: 1 exact, 0.85 prefix, up to 0.85 for a near miss (long words only), else 0. */
export function tokenScore(want, have) {
  if (want === have) return 1;
  if (want.length >= 3 && have.startsWith(want)) return 0.85;
  if (have.length >= 4 && want.startsWith(have)) return 0.85;
  if (want.length >= 5 && have.length >= 5) { const s = similarity(want, have); if (s >= 0.78) return +(0.85 * s).toFixed(3); }
  return 0;
}

/**
 * 0..1: how well `field` text matches the wanted words. The same words in the same order is 1; the wanted words at the start of a longer
 * label is at least 0.95; otherwise the mean best word match, lightly reduced when the field has many extra words.
 */
export function fieldScore(wantTokens, fieldText) {
  const have = tokens(fieldText);
  if (!wantTokens.length || !have.length) return 0;
  if (wantTokens.length === have.length && wantTokens.every((t, i) => t === have[i])) return 1;
  if (wantTokens.length <= have.length && wantTokens.every((t, i) => t === have[i])) return 0.95;
  let sum = 0, matched = 0;
  for (const w of wantTokens) {
    const best = Math.max(...have.map(h => tokenScore(w, h)));
    sum += best; if (best > 0) matched++;
  }
  if (!matched) return 0;
  const precision = Math.min(matched, have.length) / have.length;
  return +((sum / wantTokens.length) * (0.8 + 0.2 * precision)).toFixed(3);
}

const REASONS = {name: 'name matches', art: 'art file matches', nav: 'navigation name matches', folder: 'folder matches'};

/** Score one scene row for a location {name, region?, type?}. Returns {score, reasons: string[]} (score 0 when nothing matches). */
export function scoreScene(loc, row) {
  const want = tokens(loc?.name);
  if (!want.length) return {score: 0, reasons: []};
  const raw = {
    name: fieldScore(want, row.name),
    art: fieldScore(want, row.artName ?? baseName(row.art)),
    nav: row.navName && row.navName !== row.name ? fieldScore(want, row.navName) : 0,
    folder: fieldScore(want, row.folderPath),
  };
  const weighted = Object.entries(raw).map(([k, v]) => [k, v * WEIGHTS[k]]);
  const best = Math.max(...weighted.map(w => w[1]));
  if (best <= 0) return {score: 0, reasons: []};
  const agreeing = Object.entries(raw).filter(([, v]) => v >= FIELD_MATCH).length;
  let score = best + AGREE_BONUS * Math.min(2, Math.max(0, agreeing - 1));
  const regionWords = tokens(loc.region);
  if (best >= 0.4 && regionWords.length && fieldScore(regionWords, row.folderPath) >= 0.95) score += REGION_BONUS;
  const reasons = Object.keys(raw).filter(k => raw[k] >= FIELD_MATCH).map(k => REASONS[k]);
  return {score: +Math.min(1, score).toFixed(3), reasons};
}

/**
 * Rank `rows` for the location. Returns {suggested: [{row, score, reasons}], none: boolean}. Best first; ties by name.
 * Scenes already linked to this location are never suggested. Nothing is linked here.
 */
export function suggestScenes(loc, rows, {max = MAX_SUGGESTED, threshold = THRESHOLD} = {}) {
  const scored = [];
  for (const row of rows ?? []) {
    if (row.linkedHere) continue;
    const s = scoreScene(loc, row);
    if (s.score >= threshold && s.reasons.length) scored.push({row, ...s});
  }
  scored.sort((a, b) => b.score - a.score || String(a.row.name).localeCompare(String(b.row.name), undefined, {numeric: true, sensitivity: 'base'}));
  const suggested = scored.slice(0, max);
  return {suggested, none: suggested.length === 0};
}

// ---------- reading a Scene ----------

/** Folder names from the top folder down to the scene's own folder. Guards against loops. */
export function folderPathOf(scene) {
  const names = [];
  let f = scene?.folder, guard = 0;
  while (f && typeof f === 'object' && guard++ < 12) { if (f.name) names.unshift(String(f.name)); f = f.folder; }
  return names;
}

/** A path or URL that is safe to hand to an <img>: a local path, or a Forge asset URL. Anything else (other hosts, data:, javascript:, protocol-relative, ..) is null. */
export function safeImageSrc(src) {
  const s = String(src ?? '').trim();
  if (!s || s.length > 500 || /[\u0000-\u001f"'<>`\\]/.test(s) || s.includes('..')) return null;
  if (!/\.(webp|png|jpe?g|avif|gif)(\?[\w=&.%-]*)?$/i.test(s)) return null;
  if (s.startsWith('//')) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return /^https:\/\/assets\.forge-vtt\.com\/[^\s]+$/i.test(s) ? s : null;
  return s;
}

/** The art file a scene uses: its background image (Foundry 14 keeps it on the scene or on its first level). */
export function sceneArt(scene) {
  const first = scene?.levels?.contents?.[0] ?? (Array.isArray(scene?.levels) ? scene.levels[0] : null);
  const str = v => (typeof v === 'string' && v ? v : '');
  // 0.55.1: Foundry 14 deprecates Scene#background (reading it logs a warning), so the first level is read first and the legacy field only when the scene has no levels.
  let src = '';
  if (first) {
    const tex = first.textures;
    src = str(first.background?.src) || str(tex?.background?.src) || str(tex?.src) || str(Array.isArray(tex) ? tex[0]?.src : '');
  } else {
    try { src = str(scene?.background?.src); } catch { src = ''; }
  }
  return src || str(scene?.img);
}

/** A plain row for the picker. `linkedHere` / `elsewhere` come from the locations' saved sceneUuids (see markLinks). */
export function describeScene(scene) {
  const path = folderPathOf(scene);
  const art = sceneArt(scene);
  const thumb = safeImageSrc(scene?.thumb) ?? safeImageSrc(art);
  return {uuid: String(scene?.uuid ?? ''), name: String(scene?.name ?? 'Unnamed scene'), navName: String(scene?.navName ?? ''), folderPath: path.join(' / '),
    folderKey: path.join('/'), art, artName: baseName(art), thumb, linkedHere: false, elsewhere: []};
}

/** Adds the link markers. `locations` are GM location records; `thisId` is the open location (its saved record may be missing for a new one). `linked` is the draft's current sceneUuids. */
export function markLinks(rows, {locations = [], thisId = null, linked = []} = {}) {
  const here = new Set(linked);
  const by = new Map();
  for (const l of locations) {
    if (!l || l.id === thisId) continue;
    for (const u of l.sceneUuids ?? []) { if (!by.has(u)) by.set(u, []); by.get(u).push(String(l.name ?? 'Unnamed location')); }
  }
  return rows.map(r => ({...r, linkedHere: here.has(r.uuid), elsewhere: by.get(r.uuid) ?? []}));
}

// ---------- sort, group, search ----------

const cmp = (a, b) => String(a).localeCompare(String(b), undefined, {numeric: true, sensitivity: 'base'});
export const SORTS = {az: 'A to Z', za: 'Z to A'};
export const GROUPS = {folder: 'Folder', none: 'None'};

/** A new array sorted by scene name (A to Z or Z to A), ties by folder path. */
export function sortScenes(rows, sort = 'az') {
  const dir = sort === 'za' ? -1 : 1;
  return [...rows].sort((a, b) => dir * cmp(a.name, b.name) || cmp(a.folderPath, b.folderPath));
}

/** Search text -> words (accent and case insensitive). A scene matches when every word is found in its name, folder path, art file name or navigation name. */
export function filterScenes(rows, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [...rows];
  return rows.filter(r => {
    const hay = fold(`${r.name} ${r.folderPath} ${r.artName} ${r.navName}`);
    return words.every(w => hay.includes(w));
  });
}

/**
 * Groups for display: [{key, label, rows}]. 'folder': one group per folder path (nested path as the label, A to Z, "No folder" last);
 * 'none': a single group with no label. Rows keep their order inside a group.
 */
export function groupScenes(rows, group = 'folder') {
  if (group !== 'folder') return rows.length ? [{key: '', label: '', rows: [...rows]}] : [];
  const map = new Map();
  for (const r of rows) { const k = r.folderKey; if (!map.has(k)) map.set(k, {key: k, label: r.folderPath || 'No folder', rows: []}); map.get(k).rows.push(r); }
  return [...map.values()].sort((a, b) => (a.key === '') - (b.key === '') || cmp(a.label, b.label));
}

/** Everything the picker shows, in one call. Pure. `suggest` true runs Suggest matches for `loc`. */
export function pickerModel(rows, {query = '', sort = 'az', group = 'folder', suggest = false, loc = null} = {}) {
  const shown = sortScenes(filterScenes(rows, query), sort);
  let suggested = [], none = false;
  if (suggest) { const s = suggestScenes(loc, shown); suggested = s.suggested; none = s.none; }
  const top = new Set(suggested.map(s => s.row.uuid));
  return {total: rows.length, count: shown.length, suggested, none, groups: groupScenes(shown.filter(r => !top.has(r.uuid)), group)};
}
