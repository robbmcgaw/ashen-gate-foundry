/**
 * GM sections of an NPC's Details (0.74.4). Imported creatures keep one long biography (`system.details.biography.value`) that dnd5e's Details tab shows to
 * everyone who can view it, with GM text at the end under headings like "Read Aloud — GM", "GM Tactics and Notes" and "GM Loot — Rare Salvage". The NPC
 * sheet's Notes tab (GM only) shows those three sections, read from, in order of precedence:
 *   1. the flag flags.ashen-gate-character-hub.gmSections = {readAloud: string, notes: string[], loot: string[]} (plain text; a future import may set it), else
 *   2. the biography itself, parsed by those headings (nothing is written by reading).
 * The GM can move them out of Details for one creature (one actor.update): the sections go to the flag and their HTML (heading and blocks) to the flag
 * gmSectionsBackup = {html}, everything else in the biography stays byte for byte; "Restore to Details…" appends the backup HTML to the end of the biography.
 * Everything here is GM-only and checked again in each function. Text is shown as plain text (plainText), never as HTML.
 */
import {MODULE_ID} from './constants.mjs';
import {plainText} from './cards.mjs';
import {confirmDialog} from './ag-dialogs.mjs';

export const SECTIONS_FLAG = 'gmSections', BACKUP_FLAG = 'gmSectionsBackup', BIO_PATH = 'system.details.biography.value';
const refuse = error => ({ok: false, error});
const isGM = () => globalThis.game?.user?.isGM === true;
const BLOCK = /^(h[1-6]|p|ul|ol|table|blockquote|div|section|pre|hr|figure|details)$/i;
/** Heading text → which GM section it starts. Em dash, en dash, hyphen and colon after the key words are all fine. */
export const SECTION_START = [['readAloud', /^\s*read[\s-]*aloud\b/i], ['notes', /^\s*gm\s+tactics\b/i], ['loot', /^\s*gm\s+loot\b/i]];
export const sectionOfHeading = text => SECTION_START.find(([, re]) => re.test(String(text ?? '')))?.[0] ?? null;

/** Splits HTML into top-level blocks [{html, tag, text}]. Tags of the same name nest (a div in a div); anything between blocks is kept as its own block. */
export function splitBlocks(html) {
  const src = String(html ?? ''), out = [], open = /<([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/y;
  let i = 0, loose = '';
  const flush = () => { if (loose) { out.push({html: loose, tag: '', text: plainText(loose)}); loose = ''; } };
  while (i < src.length) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { loose += src.slice(i); break; }
    loose += src.slice(i, lt);
    open.lastIndex = lt;
    const m = open.exec(src);
    if (!m || !BLOCK.test(m[1])) { loose += src[lt]; i = lt + 1; continue; }
    const tag = m[1].toLowerCase();
    let end = lt + m[0].length;
    if (!m[2] && !/^(hr)$/i.test(tag)) {
      const re = new RegExp(`<(/?)${tag}\\b[^>]*?(/?)>`, 'gi');
      re.lastIndex = end;
      let depth = 1, mm;
      while ((mm = re.exec(src))) {
        if (mm[1]) depth--; else if (!mm[2]) depth++;
        end = re.lastIndex;
        if (!depth) break;
      }
      if (depth) end = src.length;   // an unclosed block runs to the end
    }
    flush();
    const block = src.slice(lt, end);
    out.push({html: block, tag, text: plainText(block)});
    i = end;
  }
  flush();
  return out;
}
const isHeading = b => /^h[1-6]$/.test(b.tag);
const blank = b => !b.text.trim();
const isMarker = b => !blank(b) && (isHeading(b) || (b.tag === 'p' && b.text.length < 80)) && sectionOfHeading(b.text) !== null;

/**
 * Finds the three sections in a biography. Returns {sections: {readAloud, notes[], loot[]}, found: heading keys, removed: the removed HTML, rest: the
 * biography without those headings and their blocks}. A section runs from its heading to the next heading (any level) or the next GM heading.
 */
export function parseGmSections(html) {
  const blocks = splitBlocks(html), sections = {readAloud: '', notes: [], loot: []}, drop = new Set(), found = [];
  for (let i = 0; i < blocks.length; i++) {
    if (!isMarker(blocks[i])) continue;
    const key = sectionOfHeading(blocks[i].text);
    drop.add(i); if (!found.includes(key)) found.push(key);
    const texts = [];
    for (let j = i + 1; j < blocks.length && !isHeading(blocks[j]) && !isMarker(blocks[j]); j++) { drop.add(j); if (!blank(blocks[j])) texts.push(blocks[j].text.trim()); }
    if (key === 'readAloud') sections.readAloud = [sections.readAloud, ...texts].filter(Boolean).join('\n\n'); else sections[key].push(...texts);
  }
  return {sections, found, removed: blocks.filter((b, i) => drop.has(i)).map(b => b.html).join('\n'), rest: blocks.filter((b, i) => !drop.has(i)).map(b => b.html).join('')};
}
export const hasContent = s => !!(s && (String(s.readAloud ?? '').trim() || (s.notes ?? []).length || (s.loot ?? []).length));
const clean = v => ({readAloud: typeof v?.readAloud === 'string' ? v.readAloud : '', notes: Array.isArray(v?.notes) ? v.notes.filter(x => typeof x === 'string' && x.trim()) : [], loot: Array.isArray(v?.loot) ? v.loot.filter(x => typeof x === 'string' && x.trim()) : []});

const bioOf = actor => { const v = actor?._source?.system?.details?.biography?.value ?? actor?.system?.details?.biography?.value; return typeof v === 'string' ? v : ''; };
const flagOf = (actor, key) => actor?.flags?.[MODULE_ID]?.[key];
/**
 * What the Notes tab shows (GM only; empty for anyone else): {sections, source: 'flag' | 'details' | 'none', inDetails: the sections still sitting in Details,
 * canMove, moved (in the flag and gone from Details), canRestore}.
 */
export function gmSectionsOf(actor, user = globalThis.game?.user) {
  const none = {sections: clean(), source: 'none', inDetails: false, canMove: false, moved: false, canRestore: false};
  if (user?.isGM !== true) return none;
  const flag = clean(flagOf(actor, SECTIONS_FLAG)), parsed = parseGmSections(bioOf(actor)), inDetails = parsed.found.length > 0;
  const backup = flagOf(actor, BACKUP_FLAG);
  const source = hasContent(flag) ? 'flag' : inDetails ? 'details' : 'none';
  return {sections: source === 'flag' ? flag : source === 'details' ? clean(parsed.sections) : clean(), source, inDetails, canMove: inDetails,
    moved: hasContent(flag) && !inDetails, canRestore: typeof backup?.html === 'string' && backup.html.trim() !== ''};
}

const short = t => { const s = String(t).replace(/\s+/g, ' ').trim(); return s.length > 90 ? `${s.slice(0, 89)}…` : s; };
/** The lines the confirmation shows: what moves. */
export function movePreview(actor) {
  const {sections} = parseGmSections(bioOf(actor)), lines = [];
  if (sections.readAloud) lines.push(`Read aloud: ${short(sections.readAloud)}`);
  if (sections.notes.length) lines.push(`GM tactics and notes: ${sections.notes.length} block${sections.notes.length === 1 ? '' : 's'}, starting "${short(sections.notes[0])}"`);
  if (sections.loot.length) lines.push(`GM loot: ${sections.loot.length} block${sections.loot.length === 1 ? '' : 's'}, starting "${short(sections.loot[0])}"`);
  return lines;
}
/** Moves the sections out of Details for this creature (one update). Nothing found: no change. `ask` is replaceable for tests. */
export async function moveGmSections(actor, ask = confirmDialog) {
  if (!isGM()) return refuse('Only a GM can move GM sections.');
  const html = bioOf(actor), p = parseGmSections(html);
  if (!p.found.length) return {ok: true, result: null, notice: hasContent(clean(flagOf(actor, SECTIONS_FLAG))) ? 'Already moved: the GM sections are in the GM notes and not in Details.' : 'No GM sections found in Details.'};
  const yes = await ask(`These move from ${actor.name}'s Details to the GM notes (only you see them in the NPC sheet):\n\n${movePreview(actor).join('\n')}\n\nEverything else in Details stays as it is. The moved text is kept, and Restore to Details… puts it back at the end of Details.`, {title: 'Move GM sections out of Details?', yes: 'Move to GM notes'});
  if (!yes) return {ok: true, result: null};
  const old = clean(flagOf(actor, SECTIONS_FLAG)), s = p.sections;
  const merged = {readAloud: old.readAloud || s.readAloud, notes: old.notes.length ? old.notes : s.notes, loot: old.loot.length ? old.loot : s.loot};
  const prior = flagOf(actor, BACKUP_FLAG)?.html;
  try {
    await actor.update({[BIO_PATH]: p.rest, [`flags.${MODULE_ID}.${SECTIONS_FLAG}`]: merged, [`flags.${MODULE_ID}.${BACKUP_FLAG}`]: {html: [prior, p.removed].filter(Boolean).join('\n')}});
    return {ok: true, result: merged};
  } catch (err) { return refuse(`Could not move the GM sections: ${err?.message ?? err}`); }
}
/** Puts the moved HTML back at the end of Details and drops the flags. */
export async function restoreGmSections(actor, ask = confirmDialog) {
  if (!isGM()) return refuse('Only a GM can restore GM sections.');
  const backup = flagOf(actor, BACKUP_FLAG)?.html;
  if (typeof backup !== 'string' || !backup.trim()) return refuse('There is nothing to restore.');
  const yes = await ask(`The moved sections go back to the end of ${actor.name}'s Details, where every player who can read the biography sees them.`, {title: 'Restore to Details?', yes: 'Restore to Details'});
  if (!yes) return {ok: true, result: null};
  try {
    await actor.update({[BIO_PATH]: `${bioOf(actor)}\n${backup}`, [`flags.${MODULE_ID}.-=${SECTIONS_FLAG}`]: null, [`flags.${MODULE_ID}.-=${BACKUP_FLAG}`]: null});
    return {ok: true, result: true};
  } catch (err) { return refuse(`Could not restore the GM sections: ${err?.message ?? err}`); }
}
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
/** Posts the read-aloud text to chat as a public card (GM only). */
export async function postReadAloud(actor) {
  if (!isGM()) return refuse('Only a GM can post read-aloud text.');
  const text = gmSectionsOf(actor).sections.readAloud.trim();
  if (!text) return refuse('There is no read-aloud text.');
  const Chat = globalThis.ChatMessage;
  if (typeof Chat?.create !== 'function') return refuse('Chat is not available.');
  const content = `<div class="agnpc-readaloud-card"><blockquote>${text.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')}</blockquote></div>`;
  try { return {ok: true, result: await Chat.create({content, speaker: {alias: actor.name}})}; } catch (err) { return refuse(`Could not post to chat: ${err?.message ?? err}`); }
}
