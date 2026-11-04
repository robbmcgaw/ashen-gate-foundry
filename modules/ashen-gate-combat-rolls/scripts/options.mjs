/**
 * The Combat Rolls options window: the per-user switches the panel reads (client settings, remembered on this browser). The same
 * checkboxes and wording as the Combat Rolls card that used to sit in the Utilities Rolls tab; each change applies at once.
 * Opened from Configure Settings, Ashen Gate | Combat Rolls, and from api.openOptions(). A client setting is the user's own, so
 * the window needs no Player Access: it is not a place that shows anyone else's data.
 */
import {ID, VERSION, escapeHTML as E} from './constants.mjs';
import {SETTING} from './attack-panel-core.mjs';
import {OPTION_GROUPS, hiddenGroups} from './panel-extras-core.mjs';
import {HISTORY_SHOW_ALL} from './action-history-core.mjs';
import {openHistory} from './action-history.mjs';
import {button, tip, focusKey, restoreFocus, guardKeys} from './ui-parts.mjs';
import {windowSize} from './ag-html.mjs';
import {infoDialog} from './ag-dialogs.mjs';
import {helpHtml} from './help.mjs';

const get = key => globalThis.game.settings.get(ID, key);
const isGM = () => globalThis.game?.user?.isGM === true;
const fail = e => { console.error(`[${ID}]`, e); globalThis.ui?.notifications?.error?.(e?.message || String(e)); };

/** One checkbox that saves at once, with its hint. */
const box = (key, checked, text, hint) => `<div class="agcr-setting"><label class="ag-field ag-field--inline"><input type="checkbox" data-agp-setting="${E(key)}" ${checked ? 'checked' : ''}>${E(text)}</label><p class="ag-field__hint agcr-setting__hint">${E(hint)}</p></div>`;

/** The options form (pure; reads settings through game.settings). */
export function optionsHTML() {
  const gm = isGM(), hidden = hiddenGroups(get(SETTING.HIDDEN));
  const group = `<fieldset class="agcr-panel-options"><legend>Panel options</legend>${OPTION_GROUPS.map(g => `<div class="agcr-setting"><label class="ag-field ag-field--inline"><input type="checkbox" data-agp-option="${E(g.id)}" ${hidden.includes(g.id) ? '' : 'checked'}>Show ${E(g.label.toLowerCase())}</label><p class="ag-field__hint agcr-setting__hint">${E(g.hint)}</p></div>`).join('')}</fieldset>`;
  return `<div class="ag-window agcr-root"><header class="ag-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Combat Rolls</h1></div><div class="ag-header__meta"><span class="ag-version">v${E(VERSION)}</span><button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-action="help"><i class="fa-solid fa-circle-question" aria-hidden="true"></i> Help</button></div></header>`
    + `<div class="ag-scroll agcr-body"><section class="ag-card" aria-label="Combat Rolls options"><h2>Options <span class="ag-badge ag-badge--warn" ${tip('These settings apply to you now and are remembered on this browser')}><i class="fa-solid fa-bolt" aria-hidden="true"></i> Applies now</span></h2>`
    + box(SETTING.ENABLED, get(SETTING.ENABLED) !== false, 'Use the Combat Rolls panel', 'One window for casting or using, an attack and then its damage, for healing, and for the damage of save spells, instead of dnd5e\'s roll windows. Off: dnd5e\'s own windows, as before.')
    + box(SETTING.CAST, get(SETTING.CAST) !== false, 'Start with the Cast step', 'On: when you cast a spell or use an item that has something to choose (spell slot level, concentration, costs, a template), the panel\'s first step shows it before the attack, damage or healing. Off: dnd5e\'s own usage window for that, as before.')
    + box(SETTING.AUTO, get(SETTING.AUTO) !== false, 'Auto-advance to damage on a hit', 'On: after an attack that hits a target, the panel moves on to damage by itself. Off: it waits on the result with Continue to damage.')
    + box(SETTING.AUTO_MODE, get(SETTING.AUTO_MODE) !== false, 'Auto-detect advantage and disadvantage', 'On: the panel pre-selects Advantage, Normal or Disadvantage from the target (Guiding Bolt, Faerie Fire, conditions), your own conditions, long range and a hostile creature next to you, and says why. You can always change it. Off: only dnd5e\'s own choice is used. Guiding Bolt\'s effect is also ended after your attack.')
    + (gm ? box(HISTORY_SHOW_ALL, get(HISTORY_SHOW_ALL) === true, 'Show everyone\'s rolls to me', 'On: your history also lists the attacks, healing and damage your players roll in the panel (each player\'s client sends the finished summary to GM clients only, never an AC, and only while this is on). Off: your history has your own rolls only.') : '')
    + (gm ? box(SETTING.SHOW_AC_MISS, get(SETTING.SHOW_AC_MISS) === true, 'Show AC on misses (GM only)', 'On: your own result rows also show the target\'s AC after a miss. Players never see it. Off: AC is shown after a hit only.') : '')
    + group
    + `</section></div><footer class="ag-footer">${button('agp-history', 'Open history…', {kind: 'ghost', ic: 'fa-clock-rotate-left'})}<span class="ag-footer__status"></span>${button('close', 'Close')}</footer></div>`;
}

let OptionsClass = null;
let instance = null;
/** The window class, built on first use so importing this file needs no Foundry globals. */
export function optionsClass() {
  if (OptionsClass) return OptionsClass;
  const {ApplicationV2} = globalThis.foundry.applications.api;
  OptionsClass = class CombatRollsOptions extends ApplicationV2 {
    static DEFAULT_OPTIONS = {id: `${ID}-options`, classes: ['ag-app', 'agcr-app'], tag: 'div', window: {title: 'Ashen Gate | Combat Rolls', resizable: true, minimizable: true}, position: {width: 520, height: 600}};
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
      for (const c of root.querySelectorAll?.('[data-agp-setting]') ?? []) c.addEventListener('change', () => {
        Promise.resolve(globalThis.game.settings.set(ID, c.dataset.agpSetting, c.checked)).catch(fail);
      });
      for (const b of root.querySelectorAll?.('[data-action]') ?? []) b.addEventListener('click', () => {
        const a = b.dataset.action;
        if (a === 'help') infoDialog('Combat Rolls Help', helpHtml()).catch?.(fail);
        else if (a === 'agp-history') openHistory().catch?.(fail);
        else if (a === 'close') this.close();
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
