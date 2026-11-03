// Bounty Board markup (0.33.0). No Foundry globals. Players get cards grouped by tag; the GM gets the list of postings, the
// order controls and the posting editor. Buttons start with a verb, icon-only buttons carry aria-label and a tooltip, and every
// state is a word (never colour alone).
import {cleanText as E} from './core.mjs';
import {safeButton,options,emptyState} from './gm-panels.mjs';
import {fold} from './ag-html.mjs';
import {groupByTag,matchesCard,kindLabel,UNTAGGED} from './board.mjs';
import {POSTING_LIMITS} from './board-posting.mjs';

export const EMPTY_TITLE = 'No postings right now.';
const icon = (i, extra = '') => `<i class="fa-solid ${E(i)}${extra}" aria-hidden="true"></i>`;
const tip = t => ` data-tooltip="${E(t)}" data-tooltip-class="ag-tooltip"`;
const STATUS_BADGE = {Open: ['ag-badge', 'fa-circle-dot'], Accepted: ['ag-badge ag-badge--accent', 'fa-handshake'], Completed: ['ag-badge ag-badge--ok', 'fa-circle-check'], Failed: ['ag-badge ag-badge--danger', 'fa-circle-xmark']};
export const stateBadge = status => { const [cls, ic] = STATUS_BADGE[status] ?? STATUS_BADGE.Open; return `<span class="${cls}">${icon(ic)}${E(status)}</span>`; };
const tagBadges = tags => (tags ?? []).map(t => `<span class="ag-badge">${icon('fa-tag')}${E(t)}</span>`).join('');
const fact = (label, value, ic) => value ? `<span class="agb-card__fact">${icon(ic)}<span class="agb-card__label">${E(label)}:</span> ${E(value)}</span>` : '';

/** One posting card for a player. `card` is a playerCard() object: the pitch is already clean HTML, everything else is escaped here. */
export function cardHtml(card) {
  const id = E(card.questId);
  const actions = [
    card.status === 'Open' ? safeButton('Accept posting', 'board-accept', {id: `agb-accept-${card.questId}`, kind: 'primary', sm: true, icon: 'fa-handshake', data: {id: card.questId}, title: 'Add this to your tracked quests'}) : '',
    card.canOpen ? safeButton('Open quest', 'board-open', {id: `agb-open-${card.questId}`, sm: true, icon: 'fa-book-open', data: {id: card.questId}, title: 'Read this quest in your Quest Log'}) : '',
  ].join('');
  const hint = card.status === 'Accepted' && !card.canOpen ? '<p class="ag-field__hint">Accepted. The details appear in your Quest Log once your GM shares them.</p>' : '';
  return `<article class="ag-card agb-card" aria-labelledby="agb-t-${id}" data-qid="${id}">
 <header class="ag-card__head"><h4 class="ag-card__title" id="agb-t-${id}">${E(card.title)}</h4><span class="agb-card__badges">${stateBadge(card.status)}<span class="ag-badge">${E(kindLabel(card.kind))}</span></span></header>
 <div class="agb-card__facts">${fact('Posted by', card.poster, 'fa-user-tie')}${fact('Difficulty', card.difficulty, 'fa-gauge')}${fact('Expires', card.expiry, 'fa-hourglass-half')}</div>
 ${card.pitch ? `<div class="agb-card__pitch agq-prose">${card.pitch}</div>` : ''}
 ${card.reward ? `<p class="agb-card__reward">${icon('fa-gift')}<strong>Reward:</strong> ${E(card.reward)}</p>` : ''}
 ${card.tags.length ? `<div class="agb-card__tags" aria-label="Tags">${tagBadges(card.tags)}</div>` : ''}${hint}
 ${actions ? `<div class="ag-card__actions">${actions}</div>` : ''}</article>`;
}

export function cardGroups(cards, {search = ''} = {}) {
  const shown = cards.filter(c => matchesCard(c, search));
  if (!cards.length) return emptyState(EMPTY_TITLE, 'Check back after your GM posts work.', {iconName: 'fa-thumbtack'});
  if (!shown.length) return emptyState('Nothing matches', 'Try a different search.', {iconName: 'fa-magnifying-glass'});
  return groupByTag(shown).map(g => fold({key: `board-tag:${g.key}`, title: g.label, count: g.cards.length, open: true, body: `<div class="agb-cards">${g.cards.map(cardHtml).join('')}</div>`})).join('');
}

/** The player's Bounty Board tab. */
export function playerBoard(cards, {search = ''} = {}) {
  const shown = cards.filter(c => matchesCard(c, search)).length;
  return `<div class="ag-toolbar agq-toolbar"><label class="ag-search">${icon('fa-magnifying-glass')}<input type="search" id="agb-search" placeholder="Search postings" aria-label="Search postings" value="${E(search)}"></label>
 <span class="ag-toolbar__count" id="agb-count">${shown} ${shown === 1 ? 'posting' : 'postings'}</span></div>
 <div class="agb-scroll ag-scroll ag-pad" data-ag-scroll="board:player"><div id="agb-cards">${cardGroups(cards, {search})}</div></div>`;
}

/* ---- GM ---- */
export const GM_STATES = Object.freeze(['Open', 'Accepted', 'Completed', 'Failed']);
const gmStatus = p => p.state !== 'Open' ? p.state : p.acceptedBy.length ? 'Accepted' : 'Open';
export function filterPostings(list, {search = '', tag = 'all', state = 'all'} = {}) {
  const q = String(search).trim().toLowerCase();
  return list.filter(p => (tag === 'all' || (tag === UNTAGGED ? !p.posting.tags.length : p.posting.tags.includes(tag))) && (state === 'all' || gmStatus(p) === state)
    && (!q || [p.name, p.posting.title, p.posting.poster, p.posting.reward, ...p.posting.tags, ...p.acceptedBy.map(a => a.name)].some(t => t && String(t).toLowerCase().includes(q))));
}
export const tagChoices = list => [...new Set(list.flatMap(p => p.posting.tags))].sort((a, b) => a.localeCompare(b));

function gmRow(p, i, total, {selected, order}) {
  const id = E(p.questId), title = p.posting.title || p.name, status = gmStatus(p);
  const who = p.acceptedBy.length ? `Accepted by ${p.acceptedBy.map(a => E(a.name)).join(', ')}` : 'No one has accepted yet';
  const move = (dir, label, ic, off) => safeButton(`${label}: ${title}`, `board-move-${dir}`, {id: `agb-${dir}-${p.questId}`, sm: true, kind: 'ghost', iconOnly: true, icon: ic, disabled: off, data: {id: p.questId}, title: `${label}: changes the order players see`});
  return `<div class="ag-row agb-row${selected ? ' is-selected' : ''}" data-qid="${id}">
 <button type="button" id="agb-sel-${id}" class="agb-row__main" data-action="board-select" data-id="${id}"${selected ? ' aria-current="true"' : ''}${tip('Edit this posting')}>
 <span class="ag-row__title">${E(title)}</span><span class="agb-row__meta">${stateBadge(status)}<span class="ag-badge">${E(kindLabel(p.kind))}</span>${p.playerVisible ? '' : `<span class="ag-badge ag-badge--warn">${icon('fa-eye-slash')}Quest hidden: card only</span>`}${tagBadges(p.posting.tags)}</span>
 <span class="ag-field__hint">${who}</span></button>
 <span class="ag-row__end">${order ? move('up', 'Move up', 'fa-arrow-up', i === 0) + move('down', 'Move down', 'fa-arrow-down', i === total - 1) : ''}${safeButton(`Unpin ${title}`, 'board-unpin', {id: `agb-unpin-${p.questId}`, sm: true, kind: 'ghost', iconOnly: true, icon: 'fa-thumbtack-slash', data: {id: p.questId}, title: 'Take this posting off the board; its text is kept'})}</span></div>`;
}

export function postingEditor(p, {knownTags = [], dirty = false} = {}) {
  if (!p) return emptyState('No posting selected', 'Pick a posting to edit what players see on its card.', {iconName: 'fa-pen-to-square'});
  const f = p.posting, id = E(p.questId), card = p.card;
  const hiddenNote = !p.playerVisible ? `<p class="ag-notice ag-notice--warn">${icon('fa-eye-slash')} Players see only this card. The quest itself stays hidden until you reveal it. ${safeButton('Reveal to players', 'reveal-to-players', {sm: true, icon: 'fa-eye', data: {id: p.questId}})}</p>` : '';
  const ph = (v, fallback) => E(v || fallback || '');
  const L = POSTING_LIMITS;
  return `<header class="agq-edit__head"><h2 class="agq-detail__title">Edit posting</h2><span class="ag-badge ag-badge--warn agq-dirty-badge" id="agb-dirty"${dirty ? '' : ' hidden'}>${icon('fa-pen')}Unsaved changes</span></header>
 <form class="agb-form" id="agb-form" data-id="${id}" autocomplete="off" novalidate><p class="ag-field__hint">${E(p.name)}. Leave a field empty to use the quest's own text where there is one.</p>${hiddenNote}
 <div class="ag-form-grid"><label class="ag-field ag-field--wide">Board title<input id="agb-title" maxlength="${L.title}" value="${E(f.title)}" placeholder="${ph(p.name)}"></label>
 <label class="ag-field ag-field--wide">Pitch<textarea id="agb-pitch" rows="4" maxlength="${L.pitch}">${E(f.pitch)}</textarea><span class="ag-field__hint">A short teaser. A blank line starts a new paragraph; **bold** and *italic* work.${p.playerVisible ? ' Empty uses the quest\'s public description.' : ' Empty shows no pitch while the quest is hidden.'}</span></label>
 <label class="ag-field">Posted by<input id="agb-poster" maxlength="${L.poster}" value="${E(f.poster)}" placeholder="A person or faction"></label>
 <label class="ag-field">Difficulty or level<input id="agb-difficulty" maxlength="${L.difficulty}" value="${E(f.difficulty)}" placeholder="For example: Levels 3 to 4"></label>
 <label class="ag-field ag-field--wide">Reward summary<input id="agb-reward" maxlength="${L.reward}" value="${E(f.reward)}" placeholder="${ph('', card?.reward) || 'Shown reward items, if any'}"><span class="ag-field__hint">Empty shows the item rewards you have set to Shown, if any. Your private outcome notes are never used.</span></label>
 <label class="ag-field ag-field--wide">Tags<input id="agb-tags" list="agb-taglist" value="${E(f.tags.join(', '))}" placeholder="Hunt, Delivery, Crafting"><datalist id="agb-taglist">${knownTags.map(t => `<option value="${E(t)}"></option>`).join('')}</datalist><span class="ag-field__hint">Separate with commas, up to ${L.tags}. Players see the card under its first tag. Tags you use are remembered.</span></label>
 <label class="ag-field ag-field--wide">Expiry note<input id="agb-expiry" maxlength="${L.expiry}" value="${E(f.expiry)}" placeholder="For example: Until the festival"><span class="ag-field__hint">Text only. Nothing is removed automatically; unpin it yourself.</span></label></div></form>
 <footer class="ag-footer agq-savebar${dirty ? ' is-dirty' : ''}">${safeButton('Cancel', 'board-cancel', {kind: 'ghost'})}<span class="ag-footer__status" role="status" data-board-status>${dirty ? 'Unsaved changes' : 'No unsaved changes'}</span>${safeButton('Save posting', 'board-save', {kind: 'primary'})}</footer>`;
}

export function gmList(list, selectedId, filters) {
  const shown = filterPostings(list, filters);
  if (!list.length) return emptyState(EMPTY_TITLE, 'Post a quest, order or contract from the Quests tab with Post to board.', {iconName: 'fa-thumbtack'});
  if (!shown.length) return emptyState('Nothing matches', 'Change the search or filters to see more postings.', {iconName: 'fa-magnifying-glass'});
  // The order buttons move a posting among ALL postings, so they are only offered while the list is unfiltered.
  const whole = shown.length === list.length;
  return `<div class="ag-rows agb-rows">${shown.map((p, i) => gmRow(p, i, shown.length, {selected: p.questId === selectedId, order: whole})).join('')}</div>`;
}

/** The GM's Bounty Board tab: filters, the posting list beside the editor. */
export function gmBoard(list, {selectedId = null, filters = {}, knownTags = [], dirty = false} = {}) {
  const f = {search: '', tag: 'all', state: 'all', ...filters}, selected = list.find(p => p.questId === selectedId) ?? null;
  const shown = filterPostings(list, f).length;
  return `<div class="agq-pane"><div class="ag-toolbar agq-toolbar"><label class="ag-search">${icon('fa-magnifying-glass')}<input type="search" id="agb-search" placeholder="Search postings" aria-label="Search postings" value="${E(f.search)}"></label>
 <div class="ag-toolbar__filters"><select id="agb-filter-tag" aria-label="Tag">${options([['all', 'All tags'], ...tagChoices(list).map(t => [t, t]), [UNTAGGED, 'No tag']], f.tag)}</select>
 <select id="agb-filter-state" aria-label="State">${options([['all', 'All states'], ...GM_STATES.map(s => [s, s])], f.state)}</select></div>
 <span class="ag-toolbar__count" id="agb-count">${shown} of ${list.length} ${list.length === 1 ? 'posting' : 'postings'}</span></div>
 <p class="ag-sr-only" role="status" id="agb-live"></p>
 <div class="ag-split agq-split" data-ag-scroll="split:board"><aside class="ag-split__list agq-list" aria-label="Postings" data-ag-scroll="board-list"><div id="agb-list">${gmList(list, selectedId, f)}</div></aside>
 <section class="ag-split__detail agq-edit${dirty ? ' is-dirty' : ''}" data-ag-scroll="board-edit:${E(selectedId ?? 'none')}">${postingEditor(selected, {knownTags, dirty})}</section></div></div>`;
}
