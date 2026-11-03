/**
 * Codex > People (0.54.0): pure markup for the player's lore cards and the list helpers both sides use. No Foundry globals, no storage.
 * Input is always a player projection (people.mjs playerEntry): this file cannot show what the projection does not hold.
 */
import {UNKNOWN_LINK, UNKNOWN_TIP, DEITY_TIPS} from './people.mjs';
import {fold} from './ag-html.mjs';

const str = v => (typeof v === 'string' ? v : v == null ? '' : String(v));
export const esc = v => str(v).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
/** Up to two capital letters for a portrait stand-in. */
export const initialsOf = name => str(name).split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0]).join('') || '?';
export const OTHER_PEOPLE = 'Other people';
export const groupLabel = g => g || OTHER_PEOPLE;
/** [{key, label, items}] with named groups A-Z, then the ungrouped ones. Items sorted by name. */
export function groupPeople(list, {allLabel = 'People'} = {}) {
  const by = new Map();
  for (const p of [...list].sort((a, b) => str(a.name).localeCompare(str(b.name)))) {
    const k = p.group || '';
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(p);
  }
  const named = [...by.keys()].filter(Boolean).sort((a, b) => a.localeCompare(b));
  const keys = by.has('') ? [...named, ''] : named;
  return keys.map(k => ({key: k, label: k || (named.length ? OTHER_PEOPLE : allLabel), items: by.get(k)}));
}
export const foldKey = group => { const slug = str(group).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); return group && slug ? `people:g-${slug}` : 'people:other'; };
/** Player list search: name, role, group. */
export function filterPeopleCards(list, query = '') {
  const q = str(query).trim().toLowerCase();
  if (!q) return list;
  return list.filter(e => [e.name, e.group, e.fields?.find(f => f.key === 'role')?.value].some(v => str(v).toLowerCase().includes(q)));
}

/** One linked-record chip in a player card. `deityLink(link)` -> {open, title}: whether Renown can open that deity here. */
export function linkHtml(l, deityLink = () => ({open: false, title: DEITY_TIPS.noRenown})) {
  const tip = text => ` data-tooltip-class="ag-tooltip" data-tooltip="${esc(text)}"`;
  if (l.kind !== 'deity') return l.unknown || !l.id || !l.name
    ? `<span class="agl-plink is-unknown"${tip(UNKNOWN_TIP)}>${esc(UNKNOWN_LINK)}<span class="ag-sr-only">: ${esc(UNKNOWN_TIP)}</span></span>`
    : `<span class="agl-plink">${esc(l.name)}</span>`;
  if (l.unknown || !l.id) return `<span class="agl-plink agl-plink--deity is-unknown"${tip(DEITY_TIPS.unknown)}>${esc(UNKNOWN_LINK)}<span class="ag-sr-only">: ${esc(DEITY_TIPS.unknown)}</span></span>`;
  const how = deityLink(l) ?? {};
  if (how.unknown) return `<span class="agl-plink agl-plink--deity is-unknown"${tip(DEITY_TIPS.unknown)}>${esc(UNKNOWN_LINK)}<span class="ag-sr-only">: ${esc(DEITY_TIPS.unknown)}</span></span>`;
  if (how.open) return `<button type="button" class="ag-btn ag-btn--sm ag-btn--ghost agl-plink agl-plink--deity is-open" data-people-deity="${esc(l.id)}"${tip(how.title || 'Open in the Renown Pantheon')}><i class="fa-solid fa-sun" aria-hidden="true"></i> ${esc(l.name)}</button>`;
  return `<span class="agl-plink agl-plink--deity"${tip(how.title || DEITY_TIPS.noRenown)}>${esc(l.name)}</span>`;
}
/** A portrait: the image, or the initials in a circle. Decorative (the name is beside it). */
export const portraitHtml = (img, name, large = false) => img
  ? `<img class="agl-portrait${large ? ' agl-portrait--lg' : ''}" src="${esc(img)}" alt="" loading="lazy">`
  : `<span class="agl-portrait${large ? ' agl-portrait--lg' : ''}" aria-hidden="true">${esc(initialsOf(name))}</span>`;

/** One lore card from a player projection entry. Parts the GM has not revealed are simply not there. */
export function personCardHtml(e, {deityLink} = {}) {
  const role = e.fields.find(f => f.key === 'role');
  const life = e.fields.find(f => f.key === 'status');
  const chip = life ? ` <span class="ag-badge agl-life agl-life--${esc(life.status)}">${esc(life.value)}</span>` : '';
  const rows = e.fields.filter(f => f.key !== 'role' && f.key !== 'status').map(f => {
    const only = f.onlyYou ? ' <span class="ag-badge ag-badge--accent">Only you</span>' : '';
    const body = f.links ? f.links.map(l => linkHtml(l, deityLink)).join(' ') : f.key === 'signature_line' ? `<q>${esc(f.value)}</q>` : esc(f.value);
    return `<dt>${esc(f.label)}${only}</dt><dd>${body}</dd>`;
  }).join('');
  return `<article class="ag-card agl-person" data-person="${esc(e.id)}"><header class="ag-card__head"><h3>${esc(e.name)}${chip}</h3></header>`
    + `<div class="agl-person__body">${portraitHtml(e.img, e.name)}<div class="agl-person__text"><p class="agl-person__role">${role ? esc(role.value) : '<em>Role not known yet</em>'}</p>${rows ? `<dl class="agl-person__facts">${rows}</dl>` : ''}</div></div></article>`;
}
const empty = (icon, title, text) => `<div class="ag-empty"><i class="fa-solid ${icon}" aria-hidden="true"></i><p class="ag-empty__title">${esc(title)}</p><p class="ag-empty__text">${esc(text)}</p></div>`;
/**
 * The players' People list: collapsible groups of cards. `message` (a failure or "turned off") replaces the list. Open/closed of a group is remembered per user by
 * the caller's bindFolds. Used by the Codex window and by api.people.mount.
 */
export function renderPlayerPeopleHtml(entries, {message = '', deityLink, query = ''} = {}) {
  if (message) return `<div class="agl-people agl-people--cards" data-people="player"><p class="ag-notice ag-notice--danger" role="alert"><i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i> ${esc(message)}</p></div>`;
  if (!entries.length) return `<div class="agl-people agl-people--cards" data-people="player">${empty('fa-address-book', 'No people yet', "Your GM hasn't revealed anyone yet. People you meet appear here once your GM shares them.")}</div>`;
  const rows = filterPeopleCards(entries, query);
  if (!rows.length) return `<div class="agl-people agl-people--cards" data-people="player">${empty('fa-filter', 'Nothing matches', 'No people match this search.')}</div>`;
  const groups = groupPeople(rows).map(g => fold({key: foldKey(g.key), title: g.label, count: g.items.length, open: true,
    body: `<div class="agl-person__grid">${g.items.map(e => personCardHtml(e, {deityLink})).join('')}</div>`})).join('');
  return `<div class="agl-people agl-people--cards" data-people="player">${groups}</div>`;
}
