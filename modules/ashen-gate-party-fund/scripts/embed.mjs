/**
 * An embeddable Party Fund for partner modules (Character Hub's Inventory → Party stash): the purse with its Character / Coin /
 * Amount / Deposit / Take form. Every action goes through the same entry points as the window (depositCoins, takeCoins,
 * adjustPurseDialog), so the same gates apply: the GM always; players need Player Access and the Party Fund on for players;
 * taking coins out keeps the party vote.
 */
import {ID} from './core.mjs';
import {fundActor, fundEnabled, fundGate, purseStrip, takers, depositCoins, takeCoins, adjustPurseDialog, convertElectrumDialog, openUtilities, openUtilitiesAction} from './fund.mjs';
import {accessFor} from './state.mjs';
import {isGM} from './socket.mjs';
import {emptyState, stopActivationKeys} from './ui-parts.mjs';

export const EMBED_MODES = ['fund'];
const EMBED_ACTIONS = new Set(['purse-deposit', 'purse-take', 'purse-adjust', 'purse-convert', 'open-utilities']);
const embeds = new Set();
const error = e => { console.error(`[${ID}]`, e); globalThis.ui?.notifications?.error?.(e?.message || String(e)); };

/** HTML for one embed: a refusal note when this user may not see the purse, else the purse card with its move form. */
export function embedHTML(state) {
  if (!isGM() && !accessFor()) return emptyState('Party Fund unavailable', 'Party Fund is hidden by the GM for now.');
  if (!isGM() && !fundEnabled()) return fundActor() ? emptyState('The Party Fund is off', 'Your GM has turned the Party Fund off for now.') : emptyState('No party purse yet', 'Your GM has not set up a party purse yet.');
  if (!fundActor()) return emptyState('No party purse yet', isGM() ? 'Create the party stash in Ashen Gate | Utilities first.' : 'Your GM has not set up a party purse yet.', {action: isGM() ? openUtilitiesAction() : ''});
  const list = takers(), target = list.some(a => a.id === state.takeActorId) ? state.takeActorId : list[0]?.id;
  return purseStrip(state, list, target);
}
const notify = p => p.then(msg => { if (msg) ui.notifications?.info(msg); }, error);

/** api.embed.mount(element, {actorId, mode:'fund'}) → {unmount, refresh}. */
export function mountEmbed(element, {actorId = '', mode = 'fund'} = {}) {
  if (!element || typeof element.addEventListener !== 'function') throw TypeError('mount needs a DOM element.');
  if (!EMBED_MODES.includes(mode)) throw Error(`Unknown embed mode "${mode}". Supported: ${EMBED_MODES.join(', ')}.`);
  const ctrl = {takeActorId: String(actorId || ''), purseCoin: 'gp', purseAmount: '', mounted: true};
  const abort = new AbortController(), on = (el, ev, fn) => el.addEventListener(ev, fn, {signal: abort.signal});
  element.classList?.add('ag-party-fund', 'agpf-embed');
  ctrl.render = async () => {
    if (!ctrl.mounted) return;
    if (element.isConnected === false) { ctrl.unmount(); return; }
    element.innerHTML = `<div class="agpf-embed__body">${embedHTML(ctrl)}</div>`;
  };
  ctrl.unmount = () => { if (!ctrl.mounted) return; ctrl.mounted = false; abort.abort(); embeds.delete(ctrl); element.innerHTML = ''; element.classList?.remove('ag-party-fund', 'agpf-embed'); };
  // One set of delegated listeners on the caller's element, so re-rendering the inside never re-binds.
  on(element, 'click', ev => {
    const b = ev.target?.closest?.('[data-action]');
    if (!b || !element.contains(b) || !EMBED_ACTIONS.has(b.dataset.action)) return;
    ev.stopPropagation();
    runAction(ctrl, b.dataset.action, element).catch(error);
  });
  // Space/Enter on the embed's controls press them; they never reach Foundry's pause keybinding.
  on(element, 'keydown', ev => { stopActivationKeys(element, ev); });
  on(element, 'keyup', ev => { stopActivationKeys(element, ev); });
  on(element, 'input', ev => { if (ev.target?.id === 'agpf-purse-amount') ctrl.purseAmount = ev.target.value; });
  on(element, 'change', ev => {
    const t = ev.target; ev.stopPropagation();
    if (t?.id === 'agpf-purse-actor') { ctrl.takeActorId = t.value; ctrl.render().catch(error); }
    else if (t?.id === 'agpf-purse-coin') { ctrl.purseCoin = t.value; ctrl.render().catch(error); }
  });
  embeds.add(ctrl);
  ctrl.render().catch(error);
  return {unmount: ctrl.unmount, refresh: () => ctrl.render()};
}
async function runAction(ctrl, action, root) {
  if (action === 'purse-deposit' || action === 'purse-take') {
    const args = {actorId: root.querySelector('#agpf-purse-actor')?.value, coin: root.querySelector('#agpf-purse-coin')?.value, amount: Number(root.querySelector('#agpf-purse-amount')?.value)};
    fundGate(game.user);
    await notify((action === 'purse-deposit' ? depositCoins : takeCoins)(args));
  } else if (action === 'purse-adjust') await adjustPurseDialog();
  else if (action === 'purse-convert') await convertElectrumDialog();
  else if (action === 'open-utilities') { await openUtilities(); return; }
  await ctrl.render();
}
export const refreshEmbeds = () => { for (const e of [...embeds]) e.render().catch(error); };
