/**
 * 0.57.0: the per-user "Codex options" window (reached from Configure Settings > Ashen Gate | Codex). Holds the client setting
 * "Double-clicking a pin opens" (the location card, or the Codex). It is the user's own choice, remembered on this browser, applies at once and
 * needs no Player Access: it shows nobody else's data.
 */
import {MODULE_ID, esc} from './model.mjs';
import {PIN_OPENS, PIN_OPENS_SETTING, pinOpensMode} from './card-view.mjs';

/** The window's inner HTML for the current choice. Pure. */
export function optionsHtml(mode, version = '') {
  const current = pinOpensMode(mode);
  const opts = Object.entries(PIN_OPENS).map(([v, label]) => `<option value="${esc(v)}"${v === current ? ' selected' : ''}>${esc(label)}</option>`).join('');
  return `<div class="ag-window agl-options"><header class="ag-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Codex</h1></div><div class="ag-header__meta">${version ? `<span class="ag-version">v${esc(version)}</span>` : ''}</div></header>`
    + `<div class="ag-scroll"><section class="ag-card" aria-label="Codex options"><h2>Map pins <span class="ag-badge ag-badge--warn">Applies now</span></h2>`
    + `<div class="ag-field"><label for="agl-pin-opens">Double-clicking a pin opens</label><select id="agl-pin-opens" data-setting="${esc(PIN_OPENS_SETTING)}">${opts}</select>`
    + `<p class="ag-field__hint">The location card is a small summary beside the pin, with only what has been revealed to you. Open in Codex… on the card opens the full entry. This choice is yours alone and is remembered on this browser.</p></div>`
    + `</section></div><footer class="ag-footer"><span class="ag-footer__status"></span><button type="button" class="ag-btn" data-action="close">Close</button></footer></div>`;
}

let OptionsClass = null;
/** The window class, built on first use so importing this file needs no Foundry globals. */
export function optionsClass(version = '') {
  if (OptionsClass) return OptionsClass;
  const {ApplicationV2} = globalThis.foundry.applications.api;
  OptionsClass = class CodexOptions extends ApplicationV2 {
    static DEFAULT_OPTIONS = {id: `${MODULE_ID}-options`, classes: ['ag-app', 'agl-app'], tag: 'div', window: {title: 'Ashen Gate | Codex', resizable: false, minimizable: false}, position: {width: 440, height: 'auto'}};
    async _renderHTML() { return optionsHtml(globalThis.game.settings.get(MODULE_ID, PIN_OPENS_SETTING), version); }
    _replaceHTML(html, content) {
      content.innerHTML = html;
      content.querySelector('select[data-setting]')?.addEventListener('change', e => {
        Promise.resolve(globalThis.game.settings.set(MODULE_ID, PIN_OPENS_SETTING, pinOpensMode(e.target.value)))
          .catch(err => { console.error(`${MODULE_ID} |`, err); globalThis.ui?.notifications?.error(err?.message ?? String(err)); });
      });
      content.querySelector('[data-action="close"]')?.addEventListener('click', () => this.close());
    }
  };
  return OptionsClass;
}
