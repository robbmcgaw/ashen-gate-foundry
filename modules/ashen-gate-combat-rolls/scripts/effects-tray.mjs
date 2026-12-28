/* ---- 0.4.0 The "Effects to apply" tray: a GM-only window listing the proposals of effects-core.mjs. One row per effect and target: the target, the effect, its
   duration, the immunity result and Why. Apply and Refuse on every row; an immune row is skipped and only a GM can Apply anyway. Scroll and focus survive every update. ---- */
import {ID, VERSION, escapeHTML as E} from './constants.mjs';
import {button, tip, focusKey, restoreFocus, guardKeys, rowHTML, rowsHTML, emptyState} from './ui-parts.mjs';
import {windowSize} from './ag-html.mjs';
import {infoDialog} from './ag-dialogs.mjs';
import {queue, trayAction, autoApplyOn, isGM} from './effects.mjs';

const STATE_TEXT = {applied: 'Applied', dismissed: 'Refused', skipped: 'Skipped'};
/** One row's markup (pure). */
export function rowMarkup(r, gm = true) {
  const done = r.state !== 'pending';
  const badge = r.immune ? `<span class="ag-badge ag-badge--warn">${E(r.reason)}</span>` : r.partial ? `<span class="ag-badge ag-badge--warn">${E(r.summary)}</span>` : done ? `<span class="ag-badge">${E(STATE_TEXT[r.state] ?? r.state)}</span>` : '';
  const meta = [`${E(r.duration)}`, `Why: ${E(r.why)}`, r.immune ? 'Skipped.' : '', r.saveEndsProblem ? `Needs data: ${E(r.saveEndsProblem)}` : '', r.note && !done ? E(r.note) : '', done && r.note ? E(r.note) : ''].filter(Boolean).join(' · ');
  const id = `data-row="${E(r.id)}"`;
  let end = badge;
  if (!done && gm) {
    if (r.apply) end += button('fx-apply', 'Apply', {kind: 'primary sm', attrs: id});
    else if (r.immune) end += button('fx-override', 'Apply anyway', {kind: 'sm', attrs: `${id} ${tip('Overrides the immunity. Only a GM can.')}`});
    end += button('fx-refuse', 'Refuse', {kind: 'ghost sm', attrs: id});
  }
  return rowHTML({title: `${E(r.targetName)}: ${E(r.effectName)}`, meta, end, cls: done ? 'is-done' : '', attrs: `data-agcr-row="${E(r.id)}"`});
}
/** The window's content (pure). */
export function trayHTML(rows, {auto = false, gm = true} = {}) {
  const list = rows.length ? rowsHTML(rows.map(r => rowMarkup(r, gm))) : emptyState('No effects to apply', 'When an attack hits or a target fails a save, the effects it links to appear here.', {icon: 'fa-bolt'});
  const n = rows.filter(r => r.state === 'pending' && r.apply).length;
  return `<div class="ag-window agcr-root"><header class="ag-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Combat Rolls</h1></div><div class="ag-header__meta"><span class="ag-version">v${E(VERSION)}</span>${button('fx-help', 'Help', {kind: 'ghost sm', ic: 'fa-circle-question'})}</div></header>`
    + `<div class="ag-scroll agcr-body"><section class="ag-card" aria-label="Effects to apply"><h2>Effects to apply</h2><p class="ag-field__hint">${auto ? 'Automatic apply is on: rows that pass every check are applied without asking. The rest wait here.' : 'Nothing is applied until you press Apply.'}</p>${list}</section></div>`
    + `<footer class="ag-footer">${button('fx-clear', 'Clear finished', {kind: 'ghost', disabled: !rows.some(r => r.state !== 'pending')})}<span class="ag-footer__status" role="status"></span>${button('fx-all', n ? `Apply all (${n})` : 'Apply all', {kind: 'primary', disabled: !n || !gm})}</footer></div>`;
}

/**
 * "Apply all" (pure apart from `act`): tries every pending row that can be applied and says what happened. Rows that cannot be applied from here
 * (immune, or waiting on a decision) are skipped and stay in the tray; a row whose apply throws stays pending with its note and counts as failed.
 */
export async function applyAllRows(pending, act = trayAction) {
  const todo = pending.filter(r => r.apply), skipped = pending.length - todo.length;
  let applied = 0, failed = 0;
  for (const r of todo) { try { await act('apply', r.id); applied++; } catch { failed++; /* the row keeps its note */ } }
  if (!applied && !skipped && !failed) return 'Nothing to apply.';
  return [`Applied ${applied}.`, skipped ? `Skipped ${skipped} (needs your decision).` : '', failed ? `Failed ${failed} (see the note on the row).` : ''].filter(Boolean).join(' ');
}

let Cls = null, instance = null;
export function trayClass() {
  if (Cls) return Cls;
  const {ApplicationV2} = globalThis.foundry.applications.api;
  Cls = class EffectsTray extends ApplicationV2 {
    static DEFAULT_OPTIONS = {id: `${ID}-effects`, classes: ['ag-app', 'agcr-app'], tag: 'div', window: {title: 'Combat Rolls Effects', resizable: true, minimizable: true}, position: {width: 560, height: 420}};
    constructor(options = {}) { super({...options, position: {...windowSize(EffectsTray.DEFAULT_OPTIONS.position), ...(options.position ?? {})}}); }
    async _renderHTML() { return trayHTML(queue.list(), {auto: autoApplyOn(), gm: isGM()}); }
    _replaceHTML(html, content) {
      const active = globalThis.document?.activeElement;
      const key = active && content.contains?.(active) ? focusKey(active) : null;
      const body = content.querySelector?.('.agcr-body'), top = body ? body.scrollTop : 0;
      content.innerHTML = html; guardKeys(content); this.bind(content);
      const next = content.querySelector?.('.agcr-body'); if (next && top) next.scrollTop = top;
      if (key) restoreFocus(content, key);
    }
    say(text) { const s = this.element?.querySelector?.('.ag-footer__status'); if (s) s.textContent = text; }
    async run(action, id) {
      try { const note = await trayAction(action, id); await this.render(); this.say(typeof note === 'string' ? note : ''); }
      catch (e) { await this.render(); this.say(e?.message ?? String(e)); }
    }
    bind(root) {
      for (const b of root.querySelectorAll?.('[data-action]') ?? []) b.addEventListener('click', async () => {
        const a = b.dataset.action, id = b.dataset.row;
        if (a === 'fx-apply') await this.run('apply', id);
        else if (a === 'fx-override') await this.run('override', id);
        else if (a === 'fx-refuse') await this.run('dismiss', id);
        else if (a === 'fx-all') { const note = await applyAllRows(queue.pending()); await this.render(); this.say(note); }
        else if (a === 'fx-clear') { queue.clearDone(); if (queue.list().length) await this.render(); else await this.close(); }
        else if (a === 'fx-help') infoDialog('Combat Rolls Help', '<h3>Effects to apply</h3><ul><li>Each row is one effect on one target, proposed after a hit or a failed save.</li><li><em>Apply</em> creates the effect; <em>Refuse</em> drops it.</li><li>An immune target is skipped; <em>Apply anyway</em> overrides that.</li><li><em>Apply effects automatically from Combat Rolls</em> in the options skips this step for rows that pass every check.</li></ul>');
      });
    }
    _onClose(o) { super._onClose?.(o); if (instance === this) instance = null; }
  };
  return Cls;
}
/** Opens (or refreshes) the tray. GM clients only. */
export async function openTray() {
  if (!isGM()) return null;
  const C = trayClass();
  if (!instance || instance._destroyed) instance = new C();
  await instance.render({force: true});
  return instance;
}
