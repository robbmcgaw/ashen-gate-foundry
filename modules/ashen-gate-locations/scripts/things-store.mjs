/**
 * Codex > Things storage (0.52.0). New data only; nothing existing is read differently or rewritten.
 *  - GM records: the GM Data Journal's `things` flag (ownership NONE for players). Created on demand like the locations list.
 *  - Player copies: a separate Journal "Codex Things (Player View)" (role `things-view`, players OBSERVER), one page per Thing, bound by the
 *    opaque `thingKey`. The page's `view` flag is the published snapshot only. A Hidden Thing gets an empty, generically named page with
 *    ownership NONE; a "chosen players" Thing names every player explicitly (readers get access, everyone else NONE), so Foundry itself decides who
 *    can read it. Pages of deleted Things are removed.
 */
import {MODULE_ID} from './model.mjs';
import {isGM, assertGM, ownershipFor, players} from './store.mjs';
import {folderIdOrNull} from './ag-folders.mjs';
import {normalizeLayout} from './things-layout.mjs';
import {normalizeThing, thingView, companionView, cleanView, viewHtml, inThingAudience, DEFAULT_UNIDENTIFIED_THING_LABEL} from './things.mjs';

const ROLE_GM = 'gm-data';
const ROLE_THINGS = 'things-view';
const FOLDER_PATH = ['Ashen Gate', 'Locations'];
const levels = () => globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS ?? {INHERIT: -1, NONE: 0, OBSERVER: 2, OWNER: 3};
const htmlFormat = () => globalThis.CONST?.JOURNAL_ENTRY_PAGE_FORMATS?.HTML ?? 1;
const byRole = role => [...game.journal].find(j => j.getFlag(MODULE_ID, 'role') === role) ?? null;
/** The world default label for an Unidentified Thing (GM Setup). Never throws. */
export const unidentifiedThingLabel = () => { try { return String(globalThis.game?.settings?.get(MODULE_ID, 'unidentifiedThingLabel') || '').trim() || DEFAULT_UNIDENTIFIED_THING_LABEL; } catch { return DEFAULT_UNIDENTIFIED_THING_LABEL; } };
const sameOwnership = (current, want) => Object.entries(want).every(([k, v]) => current?.[k] === v);

/** GM: every Thing, full records, sorted by name. */
export function readThings() {
  assertGM();
  const raw = byRole(ROLE_GM)?.getFlag(MODULE_ID, 'things');
  return (Array.isArray(raw) ? raw : []).map(normalizeThing).filter(t => t.id && t.key).sort((a, b) => a.name.localeCompare(b.name));
}

/** GM: replaces the stored list, then rebuilds the player copies. */
export async function writeThings(list) {
  assertGM();
  const things = list.map(normalizeThing).filter(t => t.id && t.key);
  const doc = byRole(ROLE_GM);
  if (doc) { if (JSON.stringify(doc.getFlag(MODULE_ID, 'things') ?? []) !== JSON.stringify(things)) await doc.update({[`flags.${MODULE_ID}.things`]: things}); }
  else await JournalEntry.create({name: 'Locations (GM Data)', folder: await folderIdOrNull('JournalEntry', FOLDER_PATH),
    ownership: {default: levels().NONE}, flags: {[MODULE_ID]: {role: ROLE_GM, things}}});
  await syncThingViews(things);
  return things;
}

/**
 * 0.55.0, GM: the tabs and folders layout, from the GM Data Journal's `thingsLayout` flag (ownership NONE for players, like `things`). Missing or damaged: empty.
 * Players never read this; their copies carry only each Thing's own tab and folder names.
 */
export function readThingsLayout() {
  assertGM();
  return normalizeLayout(byRole(ROLE_GM)?.getFlag(MODULE_ID, 'thingsLayout'));
}
/** GM: saves the layout. Nothing is created while the layout is empty and no GM data exists yet. */
export async function writeThingsLayout(layout) {
  assertGM();
  const next = normalizeLayout(layout), doc = byRole(ROLE_GM);
  if (doc) { if (JSON.stringify(normalizeLayout(doc.getFlag(MODULE_ID, 'thingsLayout'))) !== JSON.stringify(next)) await doc.update({[`flags.${MODULE_ID}.thingsLayout`]: next}); return next; }
  if (!next.tabs.length && !next.folders.length) return next;
  await JournalEntry.create({name: 'Locations (GM Data)', folder: await folderIdOrNull('JournalEntry', FOLDER_PATH),
    ownership: {default: levels().NONE}, flags: {[MODULE_ID]: {role: ROLE_GM, thingsLayout: next}}});
  return next;
}

async function viewJournal() {
  const existing = byRole(ROLE_THINGS);
  if (existing) return existing;
  return JournalEntry.create({name: 'Codex Things (Player View)', folder: await folderIdOrNull('JournalEntry', FOLDER_PATH),
    ownership: {default: levels().OBSERVER}, flags: {[MODULE_ID]: {role: ROLE_THINGS}}});
}

/** The page data for one Thing. Exported for tests. */
export function thingPageData(thing, label = unidentifiedThingLabel()) {
  const view = thingView(thing, {label});
  return {
    name: view?.name ?? 'Unrevealed thing', type: 'text', text: {content: view ? viewHtml(view) : '', format: htmlFormat()},
    ownership: ownershipFor(thing, !!view, levels().INHERIT),
    // A JSON string, not an object: Foundry merges object flags on update, which could keep a field the GM just removed.
    flags: {[MODULE_ID]: {thingKey: thing.key, view: view ? JSON.stringify(view) : ''}}
  };
}

/**
 * 0.54.0: the companion page data for a Thing whose "Everyone else sees it as unidentified" is on, else null. It holds the label and teaser only, under the
 * Thing's own opaque companion key. Ownership is the mirror of the real page: OBSERVER for every player NOT chosen (and as the default, so a player created
 * later is covered), NONE for the chosen players, who read the real card.
 */
export function companionPageData(thing, label = unidentifiedThingLabel()) {
  const view = companionView(thing, {label});
  if (!view) return null;
  const L = levels(), own = {default: L.OBSERVER};
  for (const u of players()) own[u.id] = inThingAudience(thing, u.id) ? L.NONE : L.OBSERVER;
  return {name: view.name, type: 'text', text: {content: viewHtml(view), format: htmlFormat()}, ownership: own,
    flags: {[MODULE_ID]: {companionKey: view.key, view: JSON.stringify(view)}}};
}

export async function syncThingViews(things) {
  assertGM();
  const list = things.map(normalizeThing).filter(t => t.id && t.key);
  // Nothing to build and nothing built before: do not create an empty Journal.
  if (!list.length && !byRole(ROLE_THINGS)) return;
  const journal = await viewJournal();
  const label = unidentifiedThingLabel();
  const pages = new Map();
  for (const p of journal.pages) { const key = p.getFlag(MODULE_ID, 'thingKey'); if (key && !pages.has(key)) pages.set(key, p); }
  const companions = new Map();
  for (const p of journal.pages) { const key = p.getFlag(MODULE_ID, 'companionKey'); if (key && !companions.has(key)) companions.set(key, p); }
  const create = [], update = [], used = new Set();
  for (const t of list) {
    const cdata = companionPageData(t, label);
    if (cdata) {
      const cpage = companions.get(t.companionKey);
      if (!cpage) create.push(cdata);
      else {
        used.add(cpage.id);
        const same = cpage.name === cdata.name && cpage.getFlag(MODULE_ID, 'view') === cdata.flags[MODULE_ID].view && sameOwnership(cpage.ownership, cdata.ownership);
        if (!same) update.push({_id: cpage.id, ...cdata});
      }
    }
    const data = thingPageData(t, label), page = pages.get(t.key);
    if (!page) { create.push(data); continue; }
    used.add(page.id);
    const same = page.name === data.name && page.getFlag(MODULE_ID, 'view') === data.flags[MODULE_ID].view && sameOwnership(page.ownership, data.ownership);
    if (!same) update.push({_id: page.id, ...data});
  }
  const remove = [...journal.pages].filter(p => !used.has(p.id)).map(p => p.id);
  if (create.length) await journal.createEmbeddedDocuments('JournalEntryPage', create);
  if (update.length) await journal.updateEmbeddedDocuments('JournalEntryPage', update);
  if (remove.length) await journal.deleteEmbeddedDocuments('JournalEntryPage', remove);
}

/** The player-safe views this user may observe (revealed ones only; the GM sees every published copy). */
export function readThingViews() {
  const journal = byRole(ROLE_THINGS);
  if (!journal) return [];
  return [...journal.pages]
    .filter(p => isGM() ? !p.getFlag(MODULE_ID, 'companionKey') : p.testUserPermission(game.user, 'OBSERVER'))   // the GM list is the records; a companion is only a player's unidentified card
    .map(p => { try { return JSON.parse(p.getFlag(MODULE_ID, 'view') || 'null'); } catch { return null; } })
    .map(cleanView).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
}
