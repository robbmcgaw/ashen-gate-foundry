/**
 * HTML for the NPC sheet (0.74.0). Built from the live Actor on every render by the pure functions below; `ctx.access` (npcAccess) decides
 * what is drawn, and the sheet's handlers check again. GM-only parts (boss band, Codex links, Notes tab) are left out of the HTML for everyone else.
 */
import {esc, signed, MODULE_ID} from './constants.mjs';
import {btn} from './buttons.mjs';
import {hpBarHtml} from './character.mjs';
import {abilitiesData, skillsData, defensesData} from './data.mjs';
import {defensesBox} from './views.mjs';
import {sectionHtml, sectionKey} from './collapse.mjs';
import {cardList, COLUMNS as C} from './cards.mjs';
import {spellsData} from './items.mjs';
import {effectsTab} from './effects.mjs';
import {conditionsStripHtml} from './conditions.mjs';
import {configAttrs} from './configure.mjs';
import {appearanceHtml, popOutBtn, panelId} from './views.mjs';
import {toggleButton, bodyAttrs} from './collapse.mjs';
import {codexLinksHtml} from './npc-codex.mjs';
import {readNotes} from './npc-actions.mjs';
import {gmSectionsOf} from './npc-gm-sections.mjs';
import {npcHeader, actionGroups, traitRows, multiattackHint, bossData, hasSpells, sensesAndLanguages, tokenInfo, identityOf, crText, HP_HINT} from './npc-data.mjs';
import {NOTES_MAX} from './npc-data.mjs';
import {configureBtn} from './character.mjs';

const empty = (title, text = '') => `<div class="ag-empty"><p class="ag-empty__title">${esc(title)}</p>${text ? `<p class="ag-empty__text">${esc(text)}</p>` : ''}</div>`;

// ---------- Header ----------

const tile = (label, value, {title = '', attrs = ''} = {}) => `<div class="agch-tile"${title ? ` data-tooltip="${esc(title)}"` : ''}${attrs}><span class="agch-tile__label">${esc(label)}</span>${value}</div>`;

/** The "⋯" menu: Configure… (owners) and Open native sheet. */
function moreMenu(ctx) {
  const open = ctx.sheet?.menu === 'more', items = [ctx.access.editable ? configureBtn(false) : '', btn('open-native', 'Open native sheet', {kind: 'ghost', extra: 'agch-menu__btn', icon: 'fa-solid fa-file-lines', always: true, title: 'Open the standard dnd5e NPC sheet'})].filter(Boolean);
  const names = ctx.access.editable ? 'Configure, Open native sheet' : 'Open native sheet';
  return `<span class="agch-lookwrap"><button type="button" class="ag-btn ag-btn--ghost ag-btn--icon agch-morebtn" data-action="more-menu" data-ag-always aria-haspopup="true" aria-expanded="${open}" aria-label="${esc(`More: ${names}`)}" data-tooltip="${esc(`More: ${names}`)}"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i></button>${open ? `<div class="agch-menu agch-moremenu" role="group" aria-label="More">${items.join('')}</div>` : ''}</span>`;
}
export function headerHtml(ctx) {
  const {actor, access} = ctx, version = globalThis.game?.modules?.get?.(MODULE_ID)?.version ?? '';
  const cr = access.limited ? '' : `<span class="ag-badge agch-head__level">CR ${esc(crText(actor.system?.details?.cr))}</span>`;
  const ident = access.limited ? '' : `<p class="agch-head__ident">${esc(npcHeader(actor).identity)}</p>`;
  return `<header class="ag-header agch-head agnpc-head"><div class="agch-head__who"><div class="agch-head__line"><h1 class="agch-head__name"${actor.name.length > 24 ? ` data-tooltip="${esc(actor.name)}"` : ''}>${esc(actor.name)}</h1>${cr}</div>${ident}</div>
    <div class="ag-header__actions">${access.limited ? '' : `<span class="agch-head__tools">${appearanceHtml(ctx.sheet)}${popOutBtn(ctx.sheet)}${codexLinksHtml(actor)}</span>${moreMenu(ctx)}`}
    <span class="ag-header__meta agch-head__meta"><span class="ag-version">v${esc(version)}</span>${btn('help', 'Help', {kind: 'ghost', extra: 'ag-btn--sm', icon: 'fa-solid fa-circle-question', always: true})}</span></div></header>`;
}

/** Portrait, hit points with the click-to-adjust box, and AC / Initiative / Speed / Proficiency. */
export function vitalsHtml(ctx) {
  const {actor, access} = ctx, h = npcHeader(actor), off = !access.editable, rc = off ? '' : ' (right-click to configure)', cfg = (k, key) => off ? '' : configAttrs(k, key);
  const img = `<img class="agnpc-portrait" src="${esc(actor.img)}" alt="">`;
  const portrait = access.editable ? `<button type="button" class="agnpc-portrait__btn" data-action="npc-art" aria-label="Change portrait…" data-tooltip="Change portrait…">${img}</button>` : img;
  const adjust = off ? '' : `<div class="agch-hp__row agnpc-hp__adjust" role="group" aria-label="Adjust hit points">
      <label class="agnpc-field"><span>Adjust HP</span><input type="text" inputmode="text" autocomplete="off" class="agch-hp__amount agnpc-hp__amount" data-npc-hp placeholder="-5, +5, 20" aria-describedby="${panelId(ctx.sheet)}-hphint"></label>
      ${btn('npc-hp-apply', 'Apply', {kind: 'sm', icon: 'fa-solid fa-check', title: HP_HINT})}
      <label class="agnpc-field"><span>Temp HP</span><input type="number" min="0" step="1" class="agch-hp__amount" data-edit="npc-temp" value="${h.hp.temp}" aria-label="Temporary hit points"></label>
      <span class="agch-muted agnpc-hint" id="${panelId(ctx.sheet)}-hphint">${esc(HP_HINT)}</span></div>`;
  const init = btn('roll-initiative', signed(h.init), {extra: 'agch-tile__roll', title: `Roll initiative${rc}`, aria: `Roll initiative ${signed(h.init)}`, disabled: off});
  const walk = h.walk, more = h.speeds.filter(s => s.key !== 'walk').map(s => `${esc(s.label)} ${s.value}`).concat(h.hover ? ['Hover'] : []).join(', ');
  return `<section class="agnpc-vitals" aria-label="Vitals">${portrait}
    <div class="agch-hp agnpc-hp" role="group" aria-label="Hit points">${hpBarHtml(h.hp, off)}${adjust}</div>
    <div class="agch-tiles agch-tiles--4 agnpc-tiles">
      ${tile('AC', `<span class="agch-tile__value">${h.ac}</span>`, {title: `Armor Class${rc}`, attrs: cfg('armorClass')})}
      ${tile('Initiative', init, {attrs: cfg('initiative')})}
      ${tile('Speed', `<span class="agch-tile__value">${walk ? `${walk.value} ${esc(walk.units)}` : '—'}</span>${more ? `<span class="agch-tile__more">${more}</span>` : ''}`, {title: `Speed${rc}`, attrs: cfg('movement')})}
      ${tile('Proficiency', `<span class="agch-tile__value">${signed(h.prof)}</span>`, {title: 'Proficiency bonus'})}
    </div></section>`;
}

// ---------- Rows ----------

const SAVE_COL = {key: 'save', label: 'Save'};
const ACTION_COLS = [C.toHit, SAVE_COL, C.damage, C.range, C.uses];
const SPELL_COLS = [C.castTime, C.range, C.damage, C.uses];
const useBtn = (row, ctx) => {
  if (!row.usable) return '';
  if (row.blocked) return `<button type="button" class="ag-btn ag-btn--sm agch-use" data-action="item-use" data-id="${esc(row.id)}" aria-disabled="true" aria-label="${esc(`Use ${row.name}: ${row.blocked}`)}" data-tooltip="${esc(row.blocked)}"><i class="fa-solid fa-dice-d20" aria-hidden="true"></i><span>Use</span></button>`;
  return btn('item-use', 'Use', {kind: 'sm', extra: 'agch-use', icon: 'fa-solid fa-dice-d20', data: {id: row.id}, title: `Use ${row.name}`});
};
/** Recharge: a state badge (text, not colour only), Roll recharge while spent, and a switch between charged and spent. */
export function rechargeHtml(row) {
  const r = row.recharge;
  if (!r) return '';
  const state = r.charged ? 'Charged' : 'Spent';
  const roll = r.charged ? '' : btn('npc-recharge-roll', 'Roll', {kind: 'sm', icon: 'fa-solid fa-dice', data: {id: row.id}, title: `Roll recharge for ${row.name} (${r.label})`, aria: `Roll recharge for ${row.name}`});
  const flip = r.charged ? `Mark ${row.name} spent` : `Mark ${row.name} charged`;
  const set = btn('npc-recharge-set', '', {kind: 'ghost', extra: 'ag-btn--sm ag-btn--icon', icon: r.charged ? 'fa-solid fa-battery-empty' : 'fa-solid fa-battery-full', data: {id: row.id, charged: r.charged ? '0' : '1'}, title: flip, aria: flip});
  return `<span class="agnpc-recharge" role="group" aria-label="${esc(`${row.name}: ${r.label}, ${state.toLowerCase()}`)}"><span class="ag-badge ${r.charged ? 'ag-badge--ok' : 'ag-badge--warn'}" data-tooltip="${esc(r.label)}">${state}</span>${roll}${set}</span>`;
}
const HEAD_ROW = /<li class="agch-card__headrow"[\s\S]*?<\/li>/;
/** Hub item rows (cards.mjs). A list with no fact columns has no header row (nothing to label). */
export const rowList = (rows, columns, opts) => { const html = cardList(rows, columns, opts); return columns.length ? html : html.replace(HEAD_ROW, ''); };
function listHtml(rows, columns, ctx, key) {
  const edit = ctx.access.editable;
  return rowList(rows, columns, {listKey: key, expanded: ctx.sheet?.expanded, card: r => ({
    iconUse: edit && !r.blocked,
    badges: `${r.cost ? `<span class="ag-badge" data-tooltip="Costs ${r.cost} of its legendary actions">Costs ${r.cost}</span>` : ''}${r.blocked ? '<span class="ag-badge ag-badge--warn">Needs its lair</span>' : ''}`,
    controls: edit ? `${rechargeHtml(r)}${useBtn(r, ctx)}` : (r.recharge ? `<span class="ag-badge">${r.recharge.charged ? 'Charged' : 'Spent'}</span>` : '')})});
}

// ---------- Boss band (GM) ----------

const pips = (value, max, label) => `<span class="ag-pips" role="img" aria-label="${esc(`${label}: ${value} of ${max} left`)}">${Array.from({length: Math.min(max, 12)}, (_, i) => `<i class="${i < value ? 'is-on' : ''}"></i>`).join('')}</span>`;
export function bossHtml(ctx) {
  const b = bossData(ctx.actor);
  if (!ctx.access.gm || !b) return '';
  const {legres, legact, lair} = b, name = ctx.actor.name;
  const res = legres.max ? `<div class="agnpc-boss__group" role="group" aria-label="Legendary Resistance"><span class="agnpc-boss__label">Legendary Resistance</span>${pips(legres.value, legres.max, 'Legendary Resistance')}<b>${legres.value} / ${legres.max}</b>
    ${btn('npc-legres', 'Spend 1', {kind: 'sm', data: {step: '1'}, disabled: legres.value < 1, title: `${name} uses a Legendary Resistance`})}${btn('npc-legres', 'Restore 1', {kind: 'ghost', extra: 'ag-btn--sm', data: {step: '-1'}, disabled: legres.value >= legres.max, title: 'Give one back'})}</div>` : '';
  const act = `<div class="agnpc-boss__group" role="group" aria-label="Legendary Actions"><span class="agnpc-boss__label">Legendary Actions</span>${legact.max ? `${pips(legact.value, legact.max, 'Legendary Actions')}<b>${legact.value} / ${legact.max}</b>` : '<b>0</b>'}
    ${b.costs.map(n => btn('npc-legact', `Spend ${n}`, {kind: 'sm', data: {cost: String(n)}, disabled: legact.value < n || !legact.max, title: `An action that costs ${n}`})).join('')}
    ${btn('npc-legact-refresh', 'Refresh', {kind: 'ghost', extra: 'ag-btn--sm', icon: 'fa-solid fa-rotate', disabled: !legact.max || legact.spent === 0, title: 'Start of its turn: all legendary actions back'})}
    <span class="agnpc-boss__quick" role="group" aria-label="Legendary points this turn"><span class="agch-muted">Points this turn</span><span class="ag-chip-group">${b.quick.map(n => `<button type="button" class="ag-chip" data-action="npc-legact-points" data-points="${n}" aria-pressed="${legact.base === n}" data-tooltip="Set its legendary points to ${n} and refresh. Sets the number only; you apply the rule.">${n}</button>`).join('')}</span></span></div>`;
  const lairBox = `<div class="agnpc-boss__group" role="group" aria-label="Lair"><label class="agnpc-switch"><input type="checkbox" data-edit="npc-lair" data-field="inside"${lair.inside ? ' checked' : ''}> <span>In its lair</span></label>
    <label class="agnpc-switch agch-muted"><input type="checkbox" data-edit="npc-lair" data-field="value"${lair.has ? ' checked' : ''}> <span>Has a lair</span></label>
    ${lair.inside && !lair.has ? '<span class="agch-muted agnpc-hint">dnd5e adds the lair bonus only when it also has a lair.</span>' : ''}</div>`;
  return `<section class="ag-card agnpc-boss" aria-label="Boss tracker"><h3 class="agch-heading">Boss tracker <span class="ag-badge">GM</span></h3>${res}${act}${lairBox}</section>`;
}

// ---------- Tabs ----------

export function actionsTab(ctx) {
  const {actor} = ctx, groups = actionGroups(actor), hint = multiattackHint(actor);
  const multi = hint ? `<p class="agnpc-multi"><i class="fa-solid fa-swords" aria-hidden="true"></i> <strong>${esc(hint.name)}.</strong> ${esc(hint.text || 'See the feature.')}</p>` : '';
  const sections = groups.map(g => sectionHtml(sectionKey('npc', 'actions', g.key), `${esc(g.label)} <span class="ag-badge">${g.items.length}</span>`,
    `${g.key === 'lair' && g.items.some(r => r.blocked) ? '<p class="agch-muted agnpc-hint">Lair actions are off. Tick In its lair to use them.</p>' : ''}${listHtml(g.items, ACTION_COLS, ctx, `npc-${g.key}`)}`)).join('');
  return `${bossHtml(ctx)}${multi}${sections || empty('No actions yet.', 'Add features with an activity in the native sheet and they appear here.')}`;
}
export function traitsTab(ctx) {
  const rows = traitRows(ctx.actor);
  const body = rows.length ? rowList(rows, [], {listKey: 'npc-traits', expanded: ctx.sheet?.expanded, card: () => ({})}) : empty('No passive traits.');
  return sectionHtml(sectionKey('npc', 'traits', 'list'), `Traits <span class="ag-badge">${rows.length}</span>`, body);
}
export function spellsTab(ctx) {
  const d = spellsData(ctx.actor);
  const levels = d.levels.map(l => sectionHtml(sectionKey('npc', 'spells', l.level), `${esc(l.label)}${l.slots ? ` <span class="ag-badge">${l.slots.value} / ${l.slots.max} slots</span>` : ''}`,
    l.spells.length ? listHtml(l.spells.map(s => ({...s, group: 'spell'})), SPELL_COLS, ctx, `npc-spell-${l.level}`) : '<p class="agch-muted">No spells at this level.</p>')).join('');
  return `${levels || empty('No spells.')}<p class="agch-muted agch-hint">Preparing and casting with slots follow dnd5e. Use ⋯ &gt; Open native sheet for the full spell list.</p>`;
}
export const effectsPane = ctx => effectsTab({actor: ctx.actor, editable: ctx.access.editable});

const kv = rows => `<dl class="agnpc-kv">${rows.map(([k, v, a = '']) => `<dt>${esc(k)}</dt><dd${a}>${v}</dd>`).join('')}</dl>`;
export function infoTab(ctx) {
  const {actor, access} = ctx, off = !access.editable, h = npcHeader(actor), id = identityOf(actor), sl = sensesAndLanguages(actor), cfg = (k, key) => off ? '' : configAttrs(k, key);
  const abil = abilitiesData(actor).map(a => `<tr${cfg('ability', a.key)}><th scope="row">${esc(a.label)}</th><td>${a.value}</td>
    <td>${btn('roll-check', signed(a.mod), {kind: 'sm', data: {ability: a.key}, disabled: off, title: `Roll ${a.label} check${off ? '' : ' (right-click to configure)'}`, aria: `Roll ${a.label} check ${signed(a.mod)}`})}</td>
    <td>${btn('roll-save', signed(a.save), {kind: 'sm', data: {ability: a.key}, disabled: off, title: `Roll ${a.label} saving throw`, aria: `Roll ${a.label} saving throw ${signed(a.save)}`})}${a.saveProficient ? ' <span class="ag-badge">Proficient</span>' : ''}</td></tr>`).join('');
  const skills = skillsData(actor).filter(s => s.prof > 0).map(s => `<li${cfg('skill', s.key)}>${btn('roll-skill', `${s.label} ${signed(s.total)}`, {kind: 'sm', data: {skill: s.key}, disabled: off, title: `Roll ${s.label} (${s.profLabel})`, aria: `Roll ${s.label} ${signed(s.total)}, ${s.profLabel}`})}</li>`).join('');
  const t = tokenInfo(actor);
  const token = t ? `${kv([['Size on the map', esc(t.size)], ['Disposition', esc(t.disposition || '—')], ['Linked', t.linked ? 'Yes' : 'No']])}${access.editable ? btn('npc-token', 'Configure token…', {kind: 'ghost', extra: 'ag-btn--sm', icon: 'fa-solid fa-circle-dot', title: 'Open the token settings (or right-click the facts above)'}) : ''}` : '';
  const sec = (k, title, body) => sectionHtml(sectionKey('npc', 'info', k), title, body);
  return `<div class="agch-overview agnpc-info"><div class="agch-overview__col">
    ${sec('abilities', 'Abilities', `<div class="agnpc-tablewrap" role="region" tabindex="0" aria-label="Abilities table"><table class="ag-table agnpc-abilities"><thead><tr><th scope="col">Ability</th><th scope="col">Score</th><th scope="col">Check</th><th scope="col">Save</th></tr></thead><tbody>${abil}</tbody></table></div>`)}
    ${skills ? sec('skills', 'Skills', `<ul class="agnpc-skills">${skills}</ul>`) : ''}</div>
    <div class="agch-overview__col">
    ${sec('details', 'Details', kv([['Challenge', `CR ${esc(h.cr)} (${h.xp.toLocaleString('en-US')} XP)`], ['Proficiency bonus', esc(signed(h.prof))], ['Size', esc(id.size || '—')], ['Type', esc(id.kind || '—')], ['Alignment', esc(id.alignment || '—')]]))}
    ${sec('senses', 'Senses &amp; Languages', kv([['Senses', esc(sl.senses.join(', ') || 'None'), cfg('senses')], ['Languages', esc(sl.languages.join(', ') || 'None'), cfg('trait', 'languages')]]))}
    ${defensesBox(actor, off)}
    ${t ? sec('token', 'Token', `<div${access.editable ? ' data-token-config' : ''}>${token}</div>`) : ''}</div></div>
    ${off ? '' : '<p class="agch-muted agnpc-foot">Right-click an ability, skill, AC, speed, initiative or hit points to open dnd5e\'s own settings for it.</p>'}`;
}

/**
 * The Defenses strip (0.74.4): resistances, immunities, vulnerabilities, damage modifiers and condition immunities in one compact block under the tiles,
 * on every tab. Same builder as the Overview's Defenses (data.mjs defensesData): dnd5e's labels, damage-type icons and bypass wording. Empty groups are
 * left out and no defenses means no strip. The heading folds it to one line (remembered per user). Owners and the GM can right-click a group for dnd5e's settings.
 */
export const DEFENSE_SHORT = {dr: 'Resist', di: 'Immune', dv: 'Vulnerable', dm: 'Modifier', ci: 'Condition immune'};
export function defenseStripHtml(ctx) {
  const groups = defensesData(ctx.actor), off = !ctx.access.editable;
  if (!groups.length) return '';
  const key = sectionKey('npc', 'defstrip');
  const rows = groups.map(g => `<div class="agnpc-defs__group" role="group" aria-label="${esc(g.label)}"${off ? '' : configAttrs('trait', g.key)}><span class="agnpc-defs__label" data-tooltip="${esc(g.label)}">${esc(DEFENSE_SHORT[g.key] ?? g.label)}</span><ul class="agch-def__list">${g.items.map(i => `<li class="agch-def__item">${i.icon ? `<img class="agch-def__icon" src="${esc(i.icon)}" alt="" aria-hidden="true">` : ''}<span class="agch-def__name">${esc(i.label)}</span>${i.bypass.map(b => ` <span class="agch-muted agch-def__bypass">(${esc(b)})</span>`).join('')}</li>`).join('')}</ul></div>`).join('');
  return `<section class="agnpc-defs" data-sec="${esc(key)}" aria-label="Defenses"><h3 class="agnpc-defs__head">${toggleButton(key, 'Defenses')}</h3><div class="agnpc-defs__body"${bodyAttrs(key)}>${rows}</div></section>`;
}

const paras = list => list.map(t => `<p class="agnpc-gmtext">${esc(t)}</p>`).join('');
/** The GM sections (read aloud, tactics and notes, loot) from npc-gm-sections.mjs, each left out when empty, and the move / restore buttons. GM only (the tab is). */
export function gmSectionsHtml(ctx) {
  const g = gmSectionsOf(ctx.actor), {readAloud, notes, loot} = g.sections;
  const aloud = readAloud ? `<section class="agnpc-readaloud" aria-label="Read aloud"><h3 class="agch-heading">Read aloud ${btn('npc-readaloud', 'Post to chat', {kind: 'ghost', extra: 'ag-btn--sm', icon: 'fa-solid fa-message', title: 'Post this text to chat for everyone'})}</h3><blockquote class="agnpc-readaloud__text">${readAloud.split(/\n{2,}/).map(t => `<p>${esc(t)}</p>`).join('')}</blockquote></section>` : '';
  const sec = (title, list) => list.length ? `<section class="agnpc-gmsec"><h3 class="agch-heading">${title}</h3>${paras(list)}</section>` : '';
  const tools = g.canMove ? btn('npc-gm-move', 'Move GM sections out of Details…', {kind: 'ghost', extra: 'ag-btn--sm', icon: 'fa-solid fa-arrow-right-from-bracket', title: 'These sections are still in the Details everyone can read'})
    : g.moved ? '<span class="ag-badge">Already moved</span>' : '';
  const restore = g.canRestore ? btn('npc-gm-restore', 'Restore to Details…', {kind: 'ghost', extra: 'ag-btn--sm', icon: 'fa-solid fa-rotate-left', title: 'Put the moved sections back at the end of Details'}) : '';
  return `${aloud}${sec('GM tactics and notes', notes)}${sec('GM loot', loot)}${tools || restore ? `<div class="agnpc-gmtools">${g.canMove ? '<span class="agch-muted agnpc-hint">Some of these are still in Details, which players can read.</span>' : ''}${tools}${restore}</div>` : ''}`;
}
/** GM notes: the GM sections above, then My notes: a draft kept on the sheet, saved with Save Changes. Plain text. */
export function notesTab(ctx) {
  const saved = readNotes(ctx.actor), draft = ctx.sheet?.notesDraft, text = draft ?? saved, dirty = draft !== null && draft !== undefined && draft !== saved;
  return `${gmSectionsHtml(ctx)}<form class="agnpc-notes" data-npc-notes-form onsubmit="return false"><label class="ag-field agnpc-notes__field"><span>My notes</span>
    <textarea class="agnpc-notes__text" data-npc-notes maxlength="${NOTES_MAX}" rows="10" placeholder="Tactics, secrets, what it wants.">${esc(text)}</textarea></label>
    <p class="agch-muted agnpc-hint">Only you see these notes in the Hub, but Foundry cannot hide actor data from its owners. Put real secrets in the Codex or a GM-only Journal.</p>
    <footer class="ag-footer">${btn('npc-notes-cancel', 'Cancel', {kind: 'ghost', always: true})}<span class="ag-footer__status" role="status"${dirty ? ' data-ag-dirty="true"' : ''}>${dirty ? 'Unsaved changes' : ''}</span>${btn('npc-notes-save', 'Save Changes', {kind: 'primary', always: true})}</footer></form>`;
}

/** The tabs this user gets: the same ones every time for a role. Spells only for a creature that has spells. */
export function npcTabs(ctx) {
  return [
    {id: 'actions', label: 'Actions', icon: 'fa-solid fa-hand-fist', render: actionsTab},
    {id: 'traits', label: 'Traits', icon: 'fa-solid fa-star', render: traitsTab},
    ...(hasSpells(ctx.actor) ? [{id: 'spells', label: 'Spells', icon: 'fa-solid fa-wand-sparkles', render: spellsTab}] : []),
    {id: 'effects', label: 'Effects', icon: 'fa-solid fa-bolt', render: effectsPane},
    {id: 'info', label: 'Info', icon: 'fa-solid fa-circle-info', render: infoTab},
    ...(ctx.access.gm ? [{id: 'notes', label: 'Notes', icon: 'fa-solid fa-note-sticky', render: notesTab, gmOnly: true}] : [])
  ];
}
export function railHtml(tabs, active, sheet) {
  const controls = panelId(sheet);
  return `<div class="agch-railcol"><nav class="ag-siderail agch-rail" role="tablist" aria-orientation="vertical" aria-label="NPC sections">${tabs.map(t => {
    const on = t.id === active;
    return `<button type="button" role="tab" id="${controls}-tab-${t.id}" data-action="npc-tab" data-tab="${t.id}" data-ag-always aria-selected="${on}" aria-controls="${controls}" tabindex="${on ? 0 : -1}" class="agch-rail__tab${on ? ' active' : ''}${t.gmOnly ? ' ag-tab--gm' : ''}" aria-label="${esc(t.gmOnly ? `${t.label} (GM only)` : t.label)}" data-tooltip="${esc(t.label)}"><i class="${t.icon}" aria-hidden="true"></i><span class="agch-rail__label">${esc(t.label)}</span></button>`;
  }).join('')}</nav></div>`;
}

export function shellHtml(ctx) {
  const {actor, access} = ctx, top = headerHtml(ctx);
  if (access.limited) return `<div class="agch-root agch-root--limited agnpc-root">${top}<section class="agch-hero ag-card"><img class="agch-portrait" src="${esc(actor.img)}" alt=""><div class="agch-ident__text"><p class="agch-sub">You have limited access to this creature.</p></div></section></div>`;
  const tabs = npcTabs(ctx), current = tabs.find(t => t.id === ctx.tab) ?? tabs[0];
  const notice = access.editable ? '' : '<p class="ag-notice ag-notice--info agch-notice" role="note"><i class="fa-solid fa-eye" aria-hidden="true"></i> View only: you can look but not change or roll for this creature.</p>';
  const conds = conditionsStripHtml({actor, editable: access.editable, sheet: ctx.sheet});
  return `<div class="agch-root agnpc-root">${top}${vitalsHtml(ctx)}${defenseStripHtml(ctx)}<div class="agch-split agnpc-split">
    <section class="agch-pane"><h2 class="agch-pane__title"><i class="${current.icon}" aria-hidden="true"></i> ${esc(current.label)}</h2>${notice}
    <div class="agch-body" id="${panelId(ctx.sheet)}" role="tabpanel" aria-labelledby="${panelId(ctx.sheet)}-tab-${current.id}">${current.render(ctx)}</div></section>${railHtml(tabs, current.id, ctx.sheet)}</div>
    ${conds ? `<div class="agch-hotbars">${conds}</div>` : ''}</div>`;
}
export function errorHtml(err) {
  return `<div class="agch-root"><div class="ag-card agch-error" role="alert"><h3>The NPC sheet could not be drawn</h3><p>${esc(err?.message ?? String(err))}</p>
    <p class="agch-muted">The creature is unchanged. Retry, or use the native sheet. The error is also in the browser console (F12).</p>${btn('retry', 'Retry', {kind: 'primary', icon: 'fa-solid fa-rotate', always: true})} ${btn('open-native', 'Open native sheet', {icon: 'fa-solid fa-file-lines', always: true})}</div></div>`;
}
