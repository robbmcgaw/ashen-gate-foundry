/**
 * The Dock's own Setup window (ApplicationV2, GM only): kit header (`Ashen Gate | Dock`, version, Help, Maintenance…), then the Setup form
 * (setup-form.js) with its pinned footer. The form lives as long as the window, so a re-render keeps the draft, the scroll position and the
 * focused control. Closing with unsaved changes asks first.
 */
import { make } from './dock-core.js';
import { MODULE_ID, VERSION } from './config.js';
import { createSetupForm } from './setup-form.js';
import { HELP_HTML } from './help.js';
import { infoDialog } from './ag-dialogs.mjs';

const label = (doc, tag, attrs, value) => { const el = make(doc, tag, attrs); el.textContent = value; return el; };

/** The window chrome around a Setup form: returns {root, form}. Separate from Foundry so it can be tested with a mocked DOM. */
export function createSetupShell(doc, { game, state, fromUuid, notify, onMaintenance, onHelp, tab, onDirty, onCancel, askDiscard, banner = '', resetPosition }) {
  const form = createSetupForm(doc, { game, state, fromUuid, notify, tab, onDirty, onCancel, askDiscard, resetPosition });
  const helpBtn = make(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--ghost ag-btn--sm', 'data-agm-act': 'help' }, [make(doc, 'i', { class: 'fa-solid fa-circle-question', 'aria-hidden': 'true' })]);
  helpBtn.append(label(doc, 'span', {}, ' Help'));
  const maintBtn = make(doc, 'button', { type: 'button', class: 'ag-btn ag-btn--ghost ag-btn--sm', 'data-agm-act': 'maintenance' }, [make(doc, 'i', { class: 'fa-solid fa-screwdriver-wrench', 'aria-hidden': 'true' })]);
  maintBtn.append(label(doc, 'span', {}, ' Maintenance…'));
  helpBtn.addEventListener('click', () => onHelp());
  maintBtn.addEventListener('click', () => onMaintenance());
  const title = make(doc, 'h1', {}, [label(doc, 'span', { class: 'ag-header__brand' }, 'Ashen Gate')]);
  title.append(label(doc, 'span', {}, ' | Dock'));
  const header = make(doc, 'header', { class: 'ag-header' }, [
    make(doc, 'div', { class: 'ag-header__title' }, [title]),
    make(doc, 'div', { class: 'ag-header__meta' }, [label(doc, 'span', { class: 'ag-version' }, `v${VERSION}`), maintBtn, helpBtn])
  ]);
  const kids = [header];
  if (banner) kids.push(make(doc, 'p', { class: 'ag-notice ag-notice--warn', role: 'status', 'data-agm-banner': '' }, [make(doc, 'i', { class: 'fa-solid fa-triangle-exclamation', 'aria-hidden': 'true' }), label(doc, 'span', {}, ` ${banner}`)]));
  kids.push(form.root);
  const root = make(doc, 'div', { class: 'ag-window agm-setup-shell', 'data-agm-setup-shell': '' }, kids);
  return { root, form };
}

let WindowClass = null;
/** Builds (once) the ApplicationV2 subclass. Needs Foundry's `foundry.applications.api.ApplicationV2`; returns null without it. */
export function getSetupWindowClass(api = globalThis.foundry?.applications?.api) {
  if (WindowClass) return WindowClass;
  const Base = api?.ApplicationV2;
  if (!Base) return null;
  WindowClass = class DockSetupWindow extends Base {
    static DEFAULT_OPTIONS = { id: 'agm-dock-setup', classes: ['ag-app', 'agm-setup-app'], tag: 'div', window: { title: 'Ashen Gate | Dock', resizable: true, icon: 'fa-solid fa-grip' }, position: { width: 680, height: 760 } };
    #shell = null;
    constructor(options = {}) { super(options); this.deps = options.deps; this.startTab = options.tab ?? 'player'; }
    get form() { return this.#shell?.form ?? null; }
    async _renderHTML() {
      if (!this.#shell) {
        const d = this.deps;
        this.#shell = createSetupShell(d.doc ?? document, {
          ...d, tab: this.startTab, onCancel: () => this.close(),
          onHelp: () => infoDialog('Dock help', HELP_HTML), onMaintenance: () => d.openMaintenance?.()
        });
      }
      return this.#shell.root;
    }
    _replaceHTML(result, content) { if (!content.contains(result)) content.append(result); }
    async close(options) {
      if (this.#shell && !(await this.#shell.form.confirmLeave())) return this;
      this.#shell?.form.destroy();
      this.#shell = null;
      return super.close(options);
    }
  };
  return WindowClass;
}

export { MODULE_ID };
