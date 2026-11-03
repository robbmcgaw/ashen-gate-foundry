// Bounty Board posting data (0.33.0). No Foundry globals, no imports: core.mjs validates a quest's state through this file.
// A posting lives in the quest's campaign state as `state.board` (a GM-only record). Missing = the quest is not on the board.
//   state.board = {v:1, pinned:boolean, order:integer, title, pitch, poster, reward, difficulty, expiry, tags:[text]}
// Every text field is optional; an empty one falls back to a default taken from the quest when the card is built.
export const BOARD_VERSION = 1;
export const POSTING_LIMITS = Object.freeze({title: 120, pitch: 1000, poster: 120, reward: 300, difficulty: 80, expiry: 120, tag: 30, tags: 6, knownTags: 40});
export const POSTING_TEXT_FIELDS = Object.freeze(['title', 'pitch', 'poster', 'reward', 'difficulty', 'expiry']);
const FIELDS = Object.freeze([...POSTING_TEXT_FIELDS, 'tags', 'order']);
const STORED_KEYS = Object.freeze(['v', 'pinned', ...FIELDS]);
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const oneLine = s => String(s).replace(/\s+/g, ' ').trim();

/** Tags from the editor's comma-separated field (or a list): trimmed, one line, de-duplicated ignoring case. */
export function parseTags(value) {
  const raw = Array.isArray(value) ? value : String(value ?? '').split(/[,;\n]/);
  const out = [];
  for (const t of raw) {
    if (typeof t !== 'string') throw new Error('Tags must be text.');
    const tag = oneLine(t);
    if (!tag) continue;
    if (tag.length > POSTING_LIMITS.tag) throw new Error(`A tag can be at most ${POSTING_LIMITS.tag} characters.`);
    if (!out.some(x => x.toLowerCase() === tag.toLowerCase())) out.push(tag);
  }
  if (out.length > POSTING_LIMITS.tags) throw new Error(`A posting can have at most ${POSTING_LIMITS.tags} tags.`);
  return out;
}

/**
 * Checks and cleans the fields of a posting. Only the fields present in `input` come back, so a partial update leaves
 * the others alone; an empty string clears a field (the default applies). Unknown fields are refused.
 */
export function normalizePosting(input) {
  if (!isObj(input)) throw new Error('A posting must be an object.');
  const extra = Object.keys(input).filter(k => !FIELDS.includes(k));
  if (extra.length) throw new Error(`Unknown posting field ${extra.map(k => JSON.stringify(k)).join(', ')} (allowed: ${FIELDS.join(', ')}).`);
  const out = {};
  for (const key of POSTING_TEXT_FIELDS) {
    if (!(key in input) || input[key] === undefined) continue;
    if (typeof input[key] !== 'string') throw new Error(`Posting ${key} must be text.`);
    // The pitch keeps its line breaks (a blank line starts a new paragraph); every other field is one line.
    const text = key === 'pitch' ? input[key].replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : oneLine(input[key]);
    if (text.length > POSTING_LIMITS[key]) throw new Error(`Posting ${key} can be at most ${POSTING_LIMITS[key]} characters.`);
    out[key] = text;
  }
  if ('tags' in input && input.tags !== undefined) out.tags = parseTags(input.tags);
  if ('order' in input && input.order !== undefined) {
    if (!Number.isInteger(input.order) || input.order < 0 || input.order > 9999) throw new Error('Posting order must be a whole number from 0 to 9999.');
    out.order = input.order;
  }
  return out;
}

/** The editable fields of a stored block (without its version and pinned flag). */
export function postingFields(board) {
  const {v, pinned, ...fields} = isObj(board) ? board : {};
  return fields;
}

/** The stored block: fills every field, keeps nothing unknown. */
export function storedBoard({pinned, order, ...fields}) {
  const base = {title: '', pitch: '', poster: '', reward: '', difficulty: '', expiry: '', tags: [], order: 0};
  return {v: BOARD_VERSION, pinned: pinned === true, ...base, ...normalizePosting({...fields, order})};
}

/** state.board, when present, must be this shape (called from validState). */
export function validBoard(board) {
  if (!isObj(board) || board.v !== BOARD_VERSION) throw new Error('Invalid Bounty Board posting: unknown format.');
  const extra = Object.keys(board).filter(k => !STORED_KEYS.includes(k));
  if (extra.length) throw new Error(`Invalid Bounty Board posting: unknown field ${extra.map(k => JSON.stringify(k)).join(', ')}.`);
  if (typeof board.pinned !== 'boolean') throw new Error('Invalid Bounty Board posting: pinned must be true or false.');
  const {v, pinned, ...fields} = board;
  normalizePosting(fields);
  return true;
}

/** Tags the GM has used, remembered for the editor's suggestions: existing first, new ones added, no duplicates, capped. */
export function mergeKnownTags(known, added) {
  const out = (Array.isArray(known) ? known : []).filter(t => typeof t === 'string' && t.trim());
  for (const t of added ?? []) if (!out.some(x => x.toLowerCase() === t.toLowerCase())) out.push(t);
  return out.slice(-POSTING_LIMITS.knownTags);
}

const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
/**
 * The pitch as safe HTML. Plain text only goes in: it is escaped first, then **bold** and *italic* become tags, a blank line
 * starts a paragraph and a single line break stays a break. No attribute, link or other tag can come out.
 */
export function renderPitch(text) {
  const clean = String(text ?? '').replace(/\r\n?/g, '\n').trim();
  if (!clean) return '';
  return clean.split(/\n{2,}/).map(par => `<p>${esc(par).replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>').replace(/\*([^*\n]+?)\*/g, '<em>$1</em>').replace(/\n/g, '<br>')}</p>`).join('');
}
