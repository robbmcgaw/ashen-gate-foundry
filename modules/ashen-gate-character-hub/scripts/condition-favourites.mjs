/**
 * Favourite conditions (0.76.0): the quick buttons in the NPC sheet's Conditions section are a fixed list the GM chooses,
 * the same for everyone, in Hub GM Setup. They replace the per-browser "recent conditions" buttons.
 *
 * Stored in the world setting `favouriteConditions` as an ordered array of status ids. Unset means the default list
 * (a UI default only: Prone, Poisoned, Frightened, Grappled, Restrained, Stunned); a saved empty list means no quick buttons.
 * Reading never throws and never trusts the stored value: ids that are not among the conditions the sheet can apply
 * (`choices`, the sheet's own list from conditions.mjs) are ignored, duplicates drop, and the list is capped at MAX_FAVOURITES.
 * Only the GM can change it (checked here, in the write, not only by hiding the card). Nothing here grants a player an
 * action: a button still goes through applyCondition, which applies the usual permission rules.
 */
import {MODULE_ID, esc} from './constants.mjs';
import {btn} from './buttons.mjs';

export const SETTING = 'favouriteConditions';
export const MAX_FAVOURITES = 6;
export const DEFAULT_FAVOURITES = Object.freeze(['prone', 'poisoned', 'frightened', 'grappled', 'restrained', 'stunned']);
/** The old per-browser key (0.45.2 to 0.75.2). Never read, written or migrated: whatever is stored under it is left alone. */
export const RETIRED_RECENT_KEY = 'recentConditions';

const refuse = error => ({ok: false, error});
const isGM = (user = globalThis.game?.user) => user?.isGM === true;

/** ids → unique strings that are in `valid` (a Set, or null to skip that check), at most MAX_FAVOURITES, order kept. */
export function cleanFavourites(ids, valid = null, cap = MAX_FAVOURITES) {
  const out = [];
  for (const id of Array.isArray(ids) ? ids : []) {
    if (typeof id !== 'string' || out.includes(id) || (valid && !valid.has(id))) continue;
    out.push(id);
    if (out.length >= cap) break;
  }
  return out;
}

/** The stored ids as saved (cleaned of junk, not capped or checked against the live conditions). Unreadable or unset → the default. */
export function storedFavourites() {
  let raw = null;
  try { raw = globalThis.game?.settings?.get?.(MODULE_ID, SETTING); } catch { raw = null; }
  return Array.isArray(raw) ? cleanFavourites(raw, null, Infinity) : [...DEFAULT_FAVOURITES];   // not capped here: a stale id must not take a slot from a real one
}

/** The default list restricted to conditions that exist in `choices`. */
export const defaultFavourites = choices => cleanFavourites(DEFAULT_FAVOURITES, new Set((choices ?? []).map(c => c.id)));

/** The favourite buttons to draw: the stored order, each resolved against `choices` ([{id, label, img}]); unknown ids are ignored. */
export function favouriteConditions(choices) {
  const byId = new Map((choices ?? []).map(c => [c.id, c]));
  return cleanFavourites(storedFavourites(), new Set(byId.keys())).map(id => byId.get(id));
}

/**
 * GM only. `ids` must be an array of at most MAX_FAVOURITES distinct ids that are all in `choices`; anything else is refused
 * and nothing is written.
 */
export async function setFavourites(ids, choices, user = globalThis.game?.user) {
  if (!isGM(user)) return refuse('Only the GM can change the favourite conditions.');
  if (!Array.isArray(ids)) return refuse('Favourite conditions need a list.');
  if (new Set(ids).size !== ids.length) return refuse('A condition can be a favourite only once.');
  if (ids.length > MAX_FAVOURITES) return refuse(`Pick at most ${MAX_FAVOURITES} favourite conditions.`);
  const valid = new Set((choices ?? []).map(c => c.id));
  const bad = ids.find(id => typeof id !== 'string' || !valid.has(id));
  if (bad !== undefined) return refuse('Pick favourites from the conditions list.');
  await globalThis.game.settings.set(MODULE_ID, SETTING, [...ids]);
  return {ok: true, result: [...ids]};
}

/** GM only: back to the default list (the ones that exist). */
export const resetFavourites = (choices, user = globalThis.game?.user) => setFavourites(defaultFavourites(choices), choices, user);

/** The world setting, default included. `onChange` redraws the open sheets. */
export function registerFavouriteSettings(settings = globalThis.game?.settings, onChange = () => {}) {
  settings?.register?.(MODULE_ID, SETTING, {name: 'Character Hub: favourite conditions', hint: 'The quick condition buttons on the NPC sheet. Change them in GM Setup.', scope: 'world', config: false, type: Array, default: [...DEFAULT_FAVOURITES], onChange});
}

/**
 * The pre-0.76.0 per-browser "recent conditions" list is no longer used. This does nothing on purpose and is safe to run
 * any number of times: it reads and writes no setting, so whatever a browser still holds under the old key stays as it was.
 */
export function retireRecentConditions() {
  return {ok: true, key: RETIRED_RECENT_KEY, changed: false};
}

/* ---- GM Setup draft (held on the open Hub window, so a redraw keeps it) ---- */
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
/** The list shown in the card: the draft while one is open, else what is saved. */
export const workingFavourites = (sheet, choices) => cleanFavourites(Array.isArray(sheet?.favDraft) ? sheet.favDraft : storedFavourites(), new Set((choices ?? []).map(c => c.id)));
export const favouritesDirty = (sheet, choices) => Array.isArray(sheet?.favDraft) && !same(workingFavourites(sheet, choices), cleanFavourites(storedFavourites(), new Set((choices ?? []).map(c => c.id))));
export const clearFavouritesDraft = sheet => { if (sheet) sheet.favDraft = null; };
/** Edits the draft: op is 'add' | 'remove' | 'up' | 'down' | 'reset'. Returns the new draft (an array). */
export function editFavouritesDraft(sheet, choices, op, id = '') {
  const list = workingFavourites(sheet, choices), valid = new Set((choices ?? []).map(c => c.id)), i = list.indexOf(id);
  if (op === 'add' && valid.has(id) && i < 0 && list.length < MAX_FAVOURITES) list.push(id);
  else if (op === 'remove' && i >= 0) list.splice(i, 1);
  else if (op === 'up' && i > 0) [list[i - 1], list[i]] = [list[i], list[i - 1]];
  else if (op === 'down' && i >= 0 && i < list.length - 1) [list[i + 1], list[i]] = [list[i], list[i + 1]];
  else if (op === 'reset') list.splice(0, list.length, ...defaultFavourites(choices));
  sheet.favDraft = list;
  return list;
}

/** GM Setup card: ordered list with Move up / Move down / Remove, an Add select, Reset to default, and the Cancel / Save Changes footer. */
export function favouritesCard(sheet, choices, {key = '', head = '', bodyAttrs = ''} = {}) {
  const byId = new Map((choices ?? []).map(c => [c.id, c])), list = workingFavourites(sheet, choices), dirty = favouritesDirty(sheet, choices);
  const full = list.length >= MAX_FAVOURITES, rest = (choices ?? []).filter(c => !list.includes(c.id));
  const rows = list.map((id, n) => {
    const c = byId.get(id), l = esc(c.label);
    const b = (action, icon, text, off) => `<button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-action="${action}" data-status="${esc(id)}" data-tooltip="${esc(text)}" aria-label="${esc(text)}"${off ? ' disabled' : ''}><i class="fa-solid ${icon}" aria-hidden="true"></i></button>`;
    return `<li class="agch-favs__row">${c.img ? `<img src="${esc(c.img)}" alt="" width="20" height="20">` : ''}<span class="agch-favs__name">${l}</span>
      ${b('fav-up', 'fa-arrow-up', `Move ${c.label} up`, n === 0)}${b('fav-down', 'fa-arrow-down', `Move ${c.label} down`, n === list.length - 1)}${b('fav-remove', 'fa-xmark', `Remove ${c.label}`, false)}</li>`;
  }).join('');
  const add = `<label class="agch-cbox__pick"><span>Add a condition</span><select data-edit="fav-add" aria-label="Add a favourite condition"${full || !rest.length ? ' disabled' : ''}><option value="">${full ? `Up to ${MAX_FAVOURITES} favourites` : 'Choose a condition…'}</option>${rest.map(c => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join('')}</select></label>`;
  return `<section class="ag-card agch-favs" data-favs><h3 class="agch-sec__head">${head}</h3><div${bodyAttrs}>
    <p class="agch-muted">The quick buttons at the bottom of the NPC sheet's Conditions section: one click puts the condition on Self or on your targets, the same for every player and the GM. Pick up to ${MAX_FAVOURITES}, in the order you want. The drop-down keeps every other condition. Changes apply when you press Save Changes.</p>
    <ol class="agch-favs__list" aria-label="Favourite conditions">${rows || '<li class="agch-muted agch-favs__empty">No favourites: the NPC sheet shows no quick buttons.</li>'}</ol>
    <div class="agch-favs__tools">${add}${btn('fav-reset', 'Reset to default', {kind: 'sm', title: 'Prone, Poisoned, Frightened, Grappled, Restrained and Stunned (the ones this world has)', always: true})}<span class="ag-badge">${list.length} of ${MAX_FAVOURITES}</span></div>
    <footer class="ag-footer">${btn('fav-cancel', 'Cancel', {kind: 'ghost', always: true})}<span class="ag-footer__status" data-fav-status role="status" aria-live="polite"${dirty ? ' data-ag-dirty="true"' : ''}>${dirty ? 'Unsaved changes' : ''}</span>${btn('fav-save', 'Save Changes', {kind: 'primary', always: true})}</footer></div></section>`;
}
