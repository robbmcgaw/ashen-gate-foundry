/**
 * The NPC sheet's Shop tab (0.78.0), GM only: the shop an NPC runs in Ashen Gate | Merchants (the Actor is one of the shop's
 * Merchant actors (tokens)). Feature-detected, never required: game.modules.get('ashen-gate-merchants').api.shops with
 *   forActor(actor) -> shop record with `summary` (display text) | null      (Merchants 0.4.0, GM only)
 *   edit(id)        opens the Merchants window on that shop's editor        (Merchants 0.4.0, GM only)
 *   open(id)        opens the shop as players see it (while it is shown)
 * A missing or failing Merchants hides the tab or reports a notice; it never breaks the sheet.
 */
import {esc} from './constants.mjs';
import {btn} from './buttons.mjs';

const MERCHANTS = 'ashen-gate-merchants';
const refuse = error => ({ok: false, error});
const shopsApi = () => { try { const m = globalThis.game?.modules?.get?.(MERCHANTS); return m?.active === false ? null : m?.api?.shops ?? null; } catch { return null; } };

/** The shop this NPC runs, or null (not a GM, no Merchants, not a merchant, or Merchants failed). */
export function shopOf(actor, user = globalThis.game?.user) {
  if (user?.isGM !== true || !actor) return null;
  const api = shopsApi();
  if (typeof api?.forActor !== 'function') return null;
  try { const s = api.forActor(actor); return s && typeof s === 'object' && s.id ? s : null; } catch { return null; }
}

const fact = (label, value) => value ? `<div class="agnpc-shop__fact"><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>` : '';

/** The Shop tab body. */
export function shopTab(ctx) {
  const s = shopOf(ctx.actor);
  if (!s) return '<div class="ag-empty"><p class="ag-empty__title">No shop</p><p class="ag-empty__text">This creature no longer runs a shop in Merchants.</p></div>';
  const sum = s.summary ?? {}, api = shopsApi(), lines = Array.isArray(sum.lines) ? sum.lines : [];
  const shown = sum.shown && sum.shown !== 'Not shown to players';
  const actions = [
    typeof api?.edit === 'function' ? btn('npc-shop-edit', 'Edit shop…', {icon: 'fa-solid fa-pen', always: true, title: 'Open this shop in Merchants to change it'}) : '',
    shown && typeof api?.open === 'function' ? btn('npc-shop-open', 'Open shop', {icon: 'fa-solid fa-store', always: true, title: 'Open the shop as players see it'}) : ''
  ].join('');
  const rows = lines.map(l => `<tr><th scope="row">${esc(l.name)}</th><td>${esc(l.price)}</td><td>${esc(l.stock)}</td><td>${l.hidden ? '<span class="ag-badge">Hidden</span>' : ''}</td></tr>`).join('');
  const table = lines.length
    ? `<div class="agnpc-tablewrap" role="region" tabindex="0" aria-label="Items for sale"><table class="ag-table agnpc-shop__items"><thead><tr><th scope="col">Item</th><th scope="col">Price each</th><th scope="col">Stock</th><th scope="col"><span class="ag-sr-only">Hidden from players</span></th></tr></thead><tbody>${rows}</tbody></table></div>`
    : '<p class="agch-muted">Nothing for sale yet.</p>';
  return `<section class="agnpc-shop" aria-label="Shop">
    <header class="agnpc-shop__head"><h3>${esc(s.name)}</h3><span class="ag-badge${shown ? ' ag-badge--ok' : ''}">${esc(sum.shown ?? '')}</span></header>
    ${s.flavour ? `<p>${esc(s.flavour)}</p>` : ''}
    <dl class="agnpc-shop__facts">${fact('Merchant', s.merchant?.name)}${fact('Place', sum.place)}${fact("Merchant's coins", sum.cash)}${fact('Selling to the shop', sum.buys)}${fact('Items', String(lines.length))}</dl>
    ${actions ? `<div class="ag-btn-group agnpc-shop__actions">${actions}</div>` : ''}
    ${table}
  </section>`;
}

async function call(actor, pick, what) {
  if (globalThis.game?.user?.isGM !== true) return refuse('Only a GM can use the Shop tab.');
  const s = shopOf(actor), fn = shopsApi()?.[pick];
  if (!s) return refuse(`${actor?.name ?? 'This creature'} doesn't run a shop.`);
  if (typeof fn !== 'function') return refuse('Merchants is not available.');
  try { return {ok: true, result: await fn(s.id)}; } catch (err) { return refuse(`Could not ${what}: ${err?.message ?? err}`); }
}
export const editShop = actor => call(actor, 'edit', 'open the shop editor');
export const openShop = actor => call(actor, 'open', 'open the shop');
