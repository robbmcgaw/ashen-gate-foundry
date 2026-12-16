/**
 * The Combat Rolls options window: the per-user switches the panel reads (client settings, remembered on this browser). The same
 * checkboxes and wording as the Combat Rolls card that used to sit in the Utilities Rolls tab; each change applies at once.
 * Opened from Configure Settings, Ashen Gate | Combat Rolls, and from api.openOptions(). A client setting is the user's own, so
 * the window needs no Player Access: it is not a place that shows anyone else's data.
 */
import {ID, VERSION, escapeHTML as E} from './constants.mjs';
import {SETTING} from './attack-panel-core.mjs';
import {VISIBILITY_LEVELS, normalizeLevel} from './visibility-core.mjs';
import {OPTION_GROUPS, hiddenGroups} from './panel-extras-core.mjs';
import {HISTORY_SHOW_ALL} from './action-history-core.mjs';
import {openHistory} from './action-history.mjs';
import {button, tip, focusKey, restoreFocus, guardKeys} from './ui-parts.mjs';
import {windowSize} from './ag-html.mjs';
import {infoDialog,helpDialog} from './ag-dialogs.mjs';
import {helpHtml} from './help.mjs';
import {AUTO_APPLY} from './effects-core.mjs';
import {FAIL_AUTO} from './save-ends-core.mjs';
import {GM_WHISPER} from './gm-whisper-core.mjs';
import {TURN_LINES} from './turn-line-core.mjs';

const get = key => globalThis.game.settings.get(ID, key);
const isGM = () => globalThis.game?.user?.isGM === true;
const fail = e => { console.error(`[${ID}]`, e); globalThis.ui?.notifications?.error?.(e?.message || String(e)); };

/** One checkbox that saves at once, with its hint. */
const box = (key, checked, text, hint) => `<div class="agcr-setting"><label class="ag-field ag-field--inline"><input type="checkbox" data-agp-setting="${E(key)}" ${checked ? 'checked' : ''}>${E(text)}</label><p class="ag-field__hint agcr-setting__hint">${E(hint)}</p></div>`;

/** The GM-only block: what players may see of a target (three levels) and the auto reveal option. World settings; only a GM client renders and saves them. */
function targetVisibilityHTML() {
  const level = normalizeLevel(get(SETTING.VISIBILITY));
  const opts = VISIBILITY_LEVELS.map(l => `<option value="${E(l.value)}"${l.value === level ? ' selected' : ''}>${E(l.label)}</option>`).join('');
  const hint = VISIBILITY_LEVELS.find(l => l.value === level)?.hint ?? '';
  return `<fieldset class="agcr-panel-options"><legend>What players see of a target <span class="ag-gm-flag">GM</span></legend><div class="agcr-setting"><label class="ag-field">Players may see<select data-agp-world="${E(SETTING.VISIBILITY)}">${opts}</select></label><p class="ag-field__hint agcr-setting__hint">${E(hint)} The GM always sees everything. This is a world setting for the whole table.</p></div>`
    + box(SETTING.AUTO_REVEAL, get(SETTING.AUTO_REVEAL) !== false, 'Auto reveal AC on first hit', 'On: once a hit lands on a target, its AC is shown to players for that target for the rest of the combat. Only the fact that it was revealed is stored, never the number.').replace('data-agp-setting', 'data-agp-world-box')
    + '</fieldset>';
}

/** The options form (pure; reads settings through game.settings). */
export function optionsHTML() {
  const gm = isGM(), hidden = hiddenGroups(get(SETTING.HIDDEN));
  const group = `<fieldset class="agcr-panel-options"><legend>Panel options</legend>${OPTION_GROUPS.map(g => `<div class="agcr-setting"><label class="ag-field ag-field--inline"><input type="checkbox" data-agp-option="${E(g.id)}" ${hidden.includes(g.id) ? '' : 'checked'}>Show ${E(g.label.toLowerCase())}</label><p class="ag-field__hint agcr-setting__hint">${E(g.hint)}</p></div>`).join('')}</fieldset>`;
  return `<div class="ag-window agcr-root"><header class="ag-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Combat Rolls</h1></div><div class="ag-header__meta"><span class="ag-version">v${E(VERSION)}</span><button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-action="help"><i class="fa-solid fa-circle-question" aria-hidden="true"></i> Help</button></div></header>`
    + `<div class="ag-scroll agcr-body"><section class="ag-card" aria-label="Combat Rolls options"><h2>Options <span class="ag-badge ag-badge--warn" ${tip('These settings apply to you now and are remembered on this browser')}><i class="fa-solid fa-bolt" aria-hidden="true"></i> Applies now</span></h2>`
    + box(SETTING.ENABLED, get(SETTING.ENABLED) !== false, 'Use the Combat Rolls panel', 'One window for casting or using, an attack and then its damage, for healing, and for the damage of save spells, instead of dnd5e\'s roll windows. Off: dnd5e\'s own windows, as before.')
    + box(SETTING.CAST, get(SETTING.CAST) !== false, 'Start with the Cast step', 'On: when you cast a spell or use an item that has something to choose (spell slot level, concentration, costs, a template), the panel\'s first step shows it before the attack, damage or healing. Off: dnd5e\'s own usage window for that, as before.')
    + box(SETTING.AUTO_CLOSE, get(SETTING.AUTO_CLOSE) !== false, 'Close the panel a few seconds after a roll', 'On: when a roll is finished the panel closes by itself after about 4 seconds. The Keep open button stops that for that roll. Off: it stays until you press Done.')
    + box(SETTING.REROLL_OFFER, get(SETTING.REROLL_OFFER) !== false, 'Offer a reroll with Lucky or Heroic Inspiration', 'On: after an attack, a Reroll… button appears when you have a way to reroll. This is the permanent switch. The bar\'s Don\'t ask again box only hides the offer until Foundry reloads.')
    + box(SETTING.MANEUVER_OFFER, get(SETTING.MANEUVER_OFFER) !== false, 'Offer maneuvers on a hit', 'On: after an attack hits, a Fighter with maneuvers sees Use a maneuver? with the maneuvers and the Superiority Dice left. Using one is always your own click; nothing is spent by itself. Off: no prompt. The prompt\'s Don\'t ask again box only hides it until Foundry reloads.')
    + box(SETTING.AUTO_MODE, get(SETTING.AUTO_MODE) !== false, 'Auto-detect Advantage and Disadvantage', 'On: the panel pre-selects Advantage, Normal or Disadvantage from the target (Guiding Bolt, Faerie Fire, conditions), your own conditions, long range and a hostile creature next to you, and says why. You can always change it. Off: only dnd5e\'s own choice is used. Guiding Bolt\'s effect is also ended after your attack.')
    + (gm ? box(HISTORY_SHOW_ALL, get(HISTORY_SHOW_ALL) === true, 'Show everyone\'s rolls to me', 'On: your history also lists the attacks, healing and damage your players roll in the panel (each player\'s client sends the finished summary to GM clients only, never an AC, and only while this is on). Off: your history has your own rolls only.') : '')
    + (gm ? targetVisibilityHTML() : '')
    + (gm ? `<fieldset class="agcr-panel-options"><legend>Player rolls <span class="ag-gm-flag">GM</span></legend>${box(GM_WHISPER, get(GM_WHISPER) !== false, 'GM whisper for player rolls', 'On (default): when a player attacks, casts, heals or rolls damage through the panel, GMs get a one-line whisper such as "Aria: Longsword vs Ash Goblin: hit, 9 damage" when the roll resolves. It shows only names, hit or miss and the totals, never an AC. Your own rolls are never whispered. This is a world setting for the whole table.').replace('data-agp-setting', 'data-agp-world-box')}</fieldset>` : '')
  + (gm ? `<fieldset class="agcr-panel-options"><legend>NPC turns <span class="ag-gm-flag">GM</span></legend>${box(TURN_LINES, get(TURN_LINES) !== false, 'GM turn line for NPCs', 'On (default): at the start of an NPC\'s turn, a creature that has combat data (a recharge or limited-use hint, a targeting order, spell preferences) whispers you one short card: which abilities are ready, who it would rather target with a Target it button, and which spells it opens with or avoids. It only reminds: nothing is rolled or changed, and Target it sets your own targets. Creatures without combat data get no card. This is a world setting for the whole table.').replace('data-agp-setting', 'data-agp-world-box')}</fieldset>` : '')
  + (gm ? `<fieldset class="agcr-panel-options"><legend>Effects to apply <span class="ag-gm-flag">GM</span></legend>${box(AUTO_APPLY, get(AUTO_APPLY) === true, 'Apply effects automatically from Combat Rolls', 'Off (default): after a hit or a failed save you confirm each effect in the Effects to apply tray. On: effects that pass every check (no immunity, valid data) are applied without asking. Immune and doubtful rows still wait for you. This is a world setting for the whole table.').replace('data-agp-setting', 'data-agp-world-box')}${box(FAIL_AUTO, get(FAIL_AUTO) === true, 'Fail automatically without asking', 'Off (default): when a Paralyzed, Stunned, Unconscious or Petrified creature rolls a Strength or Dexterity save, the roll step says it automatically fails and asks. On: it fails at once with a chat line. A roll is never dropped without one.').replace('data-agp-setting', 'data-agp-world-box')}</fieldset>` : '')
    + group
    + `</section></div><footer class="ag-footer">${button('agp-history', 'Open history…', {kind: 'ghost', ic: 'fa-clock-rotate-left'})}<span class="ag-footer__status"></span>${button('agcr-close', 'Close')}</footer></div>`;
}

let OptionsClass = null;
let instance = null;
/** The window class, built on first use so importing this file needs no Foundry globals. */
export function optionsClass() {
  if (OptionsClass) return OptionsClass;
  const {ApplicationV2} = globalThis.foundry.applications.api;
  OptionsClass = class CombatRollsOptions extends ApplicationV2 {
    static DEFAULT_OPTIONS = {id: `${ID}-options`, classes: ['ag-app', 'agcr-app'], tag: 'div', window: {title: 'Combat Rolls Options', resizable: true, minimizable: true}, position: {width: 520, height: 600}};
    constructor(options = {}) { super({...options, position: {...windowSize(CombatRollsOptions.DEFAULT_OPTIONS.position), ...(options.position ?? {})}}); }
    async _renderHTML() { return optionsHTML(); }
    _replaceHTML(html, content) {
      const active = globalThis.document?.activeElement;
      const key = active && content.contains?.(active) ? focusKey(active) : null;
      const body = content.querySelector?.('.agcr-body'), top = body ? body.scrollTop : 0;
      content.innerHTML = html;
      guardKeys(content); this.bind(content);
      const next = content.querySelector?.('.agcr-body'); if (next && top) next.scrollTop = top;
      if (key) restoreFocus(content, key);
    }
    bind(root) {
      for (const c of root.querySelectorAll?.('[data-agp-option]') ?? []) c.addEventListener('change', () => {
        const next = {...(get(SETTING.HIDDEN) ?? {})};
        if (c.checked) delete next[c.dataset.agpOption]; else next[c.dataset.agpOption] = true;
        Promise.resolve(globalThis.game.settings.set(ID, SETTING.HIDDEN, next)).catch(fail);
      });
      // World settings: shown to a GM only and refused for anyone else here (Foundry's own permission is the second lock).
      for (const c of root.querySelectorAll?.('[data-agp-world]') ?? []) c.addEventListener('change', () => {
        if (!isGM()) return;
        Promise.resolve(globalThis.game.settings.set(ID, c.dataset.agpWorld, c.value)).then(() => this.render()).catch(fail);
      });
      for (const c of root.querySelectorAll?.('[data-agp-world-box]') ?? []) c.addEventListener('change', () => {
        if (!isGM()) return;
        Promise.resolve(globalThis.game.settings.set(ID, c.dataset.agpWorldBox, c.checked)).catch(fail);
      });
      for (const c of root.querySelectorAll?.('[data-agp-setting]') ?? []) c.addEventListener('change', () => {
        Promise.resolve(globalThis.game.settings.set(ID, c.dataset.agpSetting, c.checked)).catch(fail);
      });
      for (const b of root.querySelectorAll?.('[data-action]') ?? []) b.addEventListener('click', () => {
        const a = b.dataset.action;
        if (a === 'help') helpDialog('Combat Rolls Help', helpHtml({gm: isGM()}), {root}).catch?.(fail);
        else if (a === 'agp-history') openHistory().catch?.(fail);
        else if (a === 'agcr-close') this.close();
      });
    }
    _onClose(options) { super._onClose?.(options); if (instance === this) instance = null; }
  };
  return OptionsClass;
}
/** Opens (or brings forward) the options window. */
export async function openOptions() {
  const Cls = optionsClass();
  if (!instance || instance._destroyed) instance = new Cls();
  await instance.render({force: true});
  return instance;
}
