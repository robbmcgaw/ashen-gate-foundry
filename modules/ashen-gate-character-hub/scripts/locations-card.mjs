/**
 * Ashen Gate → Locations (0.73.0): the party's current location as one card, plus a button that opens Locations' own window.
 * The Hub no longer draws Locations' list (0.63.0 to 0.73.0). Everything shown is read through Locations' public API, which already
 * gives this user only what they may see: `activeLocations()` (the places marked Active), `getLocation(key)` (the player view: an
 * unidentified place has only its label and teaser, a hidden one is never returned) and `childrenOf(key)` (Places Here). Nothing is stored.
 */
import {esc} from './constants.mjs';
import {btn} from './buttons.mjs';
import {linkButton} from './ag-html.mjs';

export const LOCATIONS_ID = 'ashen-gate-locations';
const para = s => esc(s).replace(/\r?\n/g, '<br>');
const open = (name, ref) => linkButton(name, {data: {action: 'partner-open', partner: LOCATIONS_ID, ref, agAlways: true}});

/** The one button: opens Locations' own window (api.open, which checks Player Access again). Disabled with a short reason when it cannot. */
export const openLocationsButton = (reason = '') => `<div class="agch-loc-open">${btn('partner-open', 'Open Locations…', {kind: 'primary', icon: 'fa-solid fa-map-location-dot', data: {partner: LOCATIONS_ID}, always: true, disabled: !!reason})}${reason ? `<p class="agch-muted agch-hint">${esc(reason)}</p>` : ''}</div>`;

/** One place's card. `view` is the player view (or, for the GM, the published part of the record). Null when there is nothing safe to show. */
function cardHtml(row, api, gm) {
  let view = null;
  try { view = api.getLocation?.(gm ? (row.id ?? row.key) : row.key) ?? null; } catch { view = null; }
  if (!view) return '';
  const pub = gm ? (view.published ?? {}) : view;
  const unidentified = (gm ? view.state : pub.state) === 'unidentified';
  const name = gm ? (unidentified ? (pub.unidentifiedLabel || row.name) : (pub.name || row.name)) : (view.name || row.name);
  const ref = unidentified ? (view.pinKey ?? view.key ?? row.key) : (view.id ?? row.id ?? row.key);
  const teaser = pub.teaser ? `<p>${para(pub.teaser)}</p>` : '';
  if (unidentified) return `<article class="agch-loccard" data-state="unidentified"><h4 class="agch-loccard__name">${open(name, ref)} <span class="ag-badge">Unidentified</span></h4>${teaser}</article>`;
  const shown = !gm || pub.show?.description !== false;
  const desc = shown && pub.description ? `<p>${para(pub.description)}</p>` : '';
  const conds = !gm && Array.isArray(view.conditions) && view.conditions.length
    ? `<h5>Conditions</h5><ul class="agch-plist">${view.conditions.map(c => `<li><strong>${esc(c.label)}</strong>${c.text ? `: ${esc(c.text)}` : ''}</li>`).join('')}</ul>` : '';
  let kids = [];
  try { kids = (api.childrenOf?.(gm ? (view.id ?? row.id) : row.key) ?? []).map(c => ({name: c.name, ref: c.id ?? c.key})).filter(c => c.name && c.ref); } catch { kids = []; }
  const here = kids.length ? `<h5>Places Here</h5><ul class="agch-plist">${kids.map(c => `<li>${open(c.name, c.ref)}</li>`).join('')}</ul>` : '';
  return `<article class="agch-loccard" data-state="revealed"><h4 class="agch-loccard__name">${open(name, ref)} <span class="ag-badge ag-badge--ok">Here now</span></h4>${desc}${conds}${here}</article>`;
}

/**
 * The panel body: a card for each place the party is in (usually one), or a short empty state, then the Open Locations… button.
 * Throws when Locations refuses (Player Access off), so the Hub words it like its other panels and drops the tab for a player.
 */
export function locationsSummary(actor, api) {
  const gm = globalThis.game?.user?.isGM === true;
  if (typeof api.activeLocations !== 'function') return `<p class="agch-muted">Open Locations to see where the party is.</p>${openLocationsButton()}`;
  const cards = (api.activeLocations() ?? []).map(r => cardHtml(r, api, gm)).filter(Boolean);
  const body = cards.length ? cards.join('') : '<div class="ag-empty"><p class="ag-empty__title">No current location</p><p class="ag-empty__text">Your GM has not marked where the party is yet.</p></div>';
  return body + openLocationsButton();
}

/** What the panel shows when Locations is not active: the same button, disabled, with the reason. */
export const missingHtml = () => `<p class="agch-muted">Not installed or not active.</p>${openLocationsButton('Locations is not active in this world.')}`;
