/**
 * Embeddable Party Fund views for partner modules (Character Hub's Inventory): `fund` is the purse with its Character / Coin /
 * Amount / Deposit / Take form, `stash` is the Items tab (search, Take into, Add to stash…, the item table, the drop zone).
 * Every action goes through the same entry points as the window (depositCoins, takeCoins, adjustPurseDialog, depositItem,
 * withdrawItem, deleteItem), so the same gates apply: the GM always; players need Player Access and the purse or the stash on for
 * players; taking coins or items out keeps the party vote.
 */
import {ID} from './core.mjs';
import {fundActor, fundEnabled, fundGate, purseStrip, takers, depositCoins, takeCoins, adjustPurseDialog, convertElectrumDialog, noPurse} from './fund.mjs';
import {accessFor, stashActor} from './state.mjs';
import {isGM} from './socket.mjs';
import {emptyState, stopActivationKeys} from './ui-parts.mjs';
import {stashBody} from './stash-view.mjs';
import {runStashAction, stashListDrop} from './stash.mjs';
import {readDrop} from './ag-item-drop.mjs';

export const EMBED_MODES = ['fund', 'stash'];
const EMBED_ACTIONS = new Set(['purse-deposit', 'purse-take', 'purse-adjust', 'purse-convert', 'stash-take', 'stash-delete', 'stash-add', 'create-stash']);
const embeds = new Set();
const error = e => { console.error(`[${ID}]`, e); globalThis.ui?.notifications?.error?.(e?.message || String(e)); };

/** HTML for one embed: a refusal note when this user may not see it, else the purse card with its move form or the stash list. */
export function embedHTML(state) {
  if (!isGM() && !accessFor()) return emptyState(state.mode === 'stash' ? 'Stash unavailable' : 'Party Fund unavailable', 'Party Fund is hidden by the GM for now.');
  if (state.mode === 'stash') return stashBody(state);
  if (!isGM() && !fundEnabled()) return fundActor() ? emptyState('The Party Fund is off', 'Your GM has turned the Party Fund off for now.') : noPurse();
  if (!fundActor()) return noPurse();
  const list = takers(), target = list.some(a => a.id === state.takeActorId) ? state.takeActorId : list[0]?.id;
  return purseStrip(state, list, target);
}
const notify = p => p.then(msg => { if (msg) ui.notifications?.info(msg); }, error);

/** api.embed.mount(element, {actorId, mode:'fund'|'stash'}) → {unmount, refresh}. */
export function mountEmbed(element, {actorId = '', mode = 'fund'} = {}) {
  if (!element || typeof element.addEventListener !== 'function') throw TypeError('mount needs a DOM element.');
  if (!EMBED_MODES.includes(mode)) throw Error(`Unknown embed mode "${mode}". Supported: ${EMBED_MODES.join(', ')}.`);
  const ctrl = {mode, takeActorId: String(actorId || ''), purseCoin: 'gp', purseAmount: '', filter: '', mounted: true};
  const abort = new AbortController(), on = (el, ev, fn) => el.addEventListener(ev, fn, {signal: abort.signal});
  element.classList?.add('ag-party-fund', 'agpf-embed');
  ctrl.render = async () => {
    if (!ctrl.mounted) return;
    if (element.isConnected === false) { ctrl.unmount(); return; }
    const search = element.querySelector?.('#agpf-stash-search'), focus = search && search === globalThis.document?.activeElement ? search.selectionStart : null;
    element.innerHTML = `<div class="agpf-embed__body">${embedHTML(ctrl)}</div>`;
    if (focus !== null) { const q = element.querySelector?.('#agpf-stash-search'); q?.focus?.(); q?.setSelectionRange?.(focus, focus); }
  };
  ctrl.unmount = () => { if (!ctrl.mounted) return; ctrl.mounted = false; abort.abort(); embeds.delete(ctrl); element.innerHTML = ''; element.classList?.remove('ag-party-fund', 'agpf-embed'); };
  // One set of delegated listeners on the caller's element, so re-rendering the inside never re-binds.
  on(element, 'click', ev => {
    const b = ev.target?.closest?.('[data-action]');
    if (b) {
      if (!element.contains(b) || !EMBED_ACTIONS.has(b.dataset.action)) return;
      ev.stopPropagation();
      runAction(ctrl, b.dataset.action, b, element).catch(error);
      return;
    }
    const open = ev.target?.closest?.('[data-open-item]');
    if (open) { const item = stashActor()?.items.get(open.dataset.openItem); if (!item?.sheet) return error(Error('That item could not be opened.')); item.sheet.render(true); }
  });
  // Space/Enter on the embed's controls press them; they never reach Foundry's pause keybinding.
  on(element, 'keydown', ev => { stopActivationKeys(element, ev); });
  on(element, 'keyup', ev => { stopActivationKeys(element, ev); });
  on(element, 'input', ev => {
    if (ev.target?.id === 'agpf-purse-amount') ctrl.purseAmount = ev.target.value;
    else if (ev.target?.id === 'agpf-stash-search') { ctrl.filter = ev.target.value; ctrl.render().catch(error); }
  });
  on(element, 'change', ev => {
    const t = ev.target; ev.stopPropagation();
    if (t?.id === 'agpf-purse-actor') { ctrl.takeActorId = t.value; ctrl.render().catch(error); }
    else if (t?.id === 'agpf-purse-coin') { ctrl.purseCoin = t.value; ctrl.render().catch(error); }
    else if (t?.id === 'agpf-stash-target') ctrl.takeActorId = t.value;
  });
  if (mode === 'stash') {
    on(element, 'dragstart', ev => { const row = ev.target?.closest?.('[data-stash-item]'); if (row) ev.dataTransfer?.setData('text/plain', JSON.stringify({type: 'Item', uuid: row.dataset.uuid})); });
    on(element, 'dragover', ev => { ev.preventDefault(); element.classList?.add('agpf-drop-over'); });
    on(element, 'dragleave', ev => { if (!element.contains(ev.relatedTarget)) element.classList?.remove('agpf-drop-over'); });
    on(element, 'drop', ev => { ev.preventDefault(); ev.stopPropagation(); element.classList?.remove('agpf-drop-over'); stashListDrop(readDrop(ev)).catch(error); });
  }
  embeds.add(ctrl);
  ctrl.render().catch(error);
  return {unmount: ctrl.unmount, refresh: () => ctrl.render()};
}
async function runAction(ctrl, action, b, root) {
  if (await runStashAction(ctrl, action, b, root)) return;
  if (action === 'purse-deposit' || action === 'purse-take') {
    const args = {actorId: root.querySelector('#agpf-purse-actor')?.value, coin: root.querySelector('#agpf-purse-coin')?.value, amount: Number(root.querySelector('#agpf-purse-amount')?.value)};
    fundGate(game.user);
    await notify((action === 'purse-deposit' ? depositCoins : takeCoins)(args));
  } else if (action === 'purse-adjust') await adjustPurseDialog();
  else if (action === 'purse-convert') await convertElectrumDialog();
  await ctrl.render();
}
export const refreshEmbeds = () => { for (const e of [...embeds]) e.render().catch(error); };
