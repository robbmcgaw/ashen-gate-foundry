/**
 * GM sections of an NPC (0.74.4), read-only, from the creature's own record. Every Manager-imported Actor keeps its whole pack record in
 * flags['ashen-gate-manager'].source.definition (Sync keeps it current). The Notes tab (GM only) shows from it, in this order:
 *   read_aloud (string; readAloud also accepted), gm_notes (string[] or string; gmNotes also accepted), and the loot field (gm_loot, loot or salvage; string[] or string).
 * Plain text, shown escaped, paragraphs on blank lines. Nothing is parsed out of Details and nothing is written: fixing the wording is done in the content pack.
 * Feature-detected: a missing definition or field is simply absent. Non-GM users get empty sections here, in the data layer.
 */
const refuse = error => ({ok: false, error});
const isGM = () => globalThis.game?.user?.isGM === true;
const MANAGER = 'ashen-gate-manager';
const text = v => (typeof v === 'string' ? v : '').replace(/\r\n?/g, '\n').trim();
const list = v => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\n{2,}/) : []).map(text).filter(Boolean);
const pick = (def, keys) => { for (const k of keys) if (def?.[k] !== undefined && def[k] !== null) return def[k]; return undefined; };
export const LOOT_KEYS = ['gm_loot', 'loot', 'salvage'];

/** {readAloud: string, notes: string[], loot: string[], any} for a GM; all empty for anyone else or without a record. */
export function gmSectionsOf(actor, user = globalThis.game?.user) {
  const none = {readAloud: '', notes: [], loot: [], any: false};
  if (user?.isGM !== true) return none;
  let def = null;
  try { def = actor?.flags?.[MANAGER]?.source?.definition ?? null; } catch { def = null; }
  if (!def || typeof def !== 'object') return none;
  const out = {readAloud: text(pick(def, ['read_aloud', 'readAloud'])), notes: list(pick(def, ['gm_notes', 'gmNotes'])), loot: list(pick(def, LOOT_KEYS))};
  return {...out, any: !!(out.readAloud || out.notes.length || out.loot.length)};
}
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
/** Posts the read-aloud text to chat as a public card (GM only). */
export async function postReadAloud(actor) {
  if (!isGM()) return refuse('Only a GM can post read-aloud text.');
  const t = gmSectionsOf(actor).readAloud;
  if (!t) return refuse('There is no read-aloud text.');
  const Chat = globalThis.ChatMessage;
  if (typeof Chat?.create !== 'function') return refuse('Chat is not available.');
  const content = `<div class="agnpc-readaloud-card"><blockquote>${t.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</blockquote></div>`;
  try { return {ok: true, result: await Chat.create({content, speaker: {alias: actor.name}})}; } catch (err) { return refuse(`Could not post to chat: ${err?.message ?? err}`); }
}
