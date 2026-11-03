/**
 * People from the Hub (0.73.3; was "NPC Codex" since 0.31.0): a menu item in the header's "⋯" menu that opens the Codex on its
 * People tab. Codex (ashen-gate-locations) owns People, so `api.people` is detected FIRST (availability `playersCanSee()`,
 * open `openPlayerView()`). Only when Codex has no People does the Hub fall back to General Manager's older `api.codex`
 * (`playerAccessEnabled()`, `openPlayerView()`), which Manager keeps as a forwarder. The GM always gets the entry; players
 * only while People are on for them. With neither module the entry is not shown. The Hub stores no People data.
 */
import {btn} from './buttons.mjs';

const PEOPLE_MODULE = 'ashen-gate-locations', MANAGER_MODULE = 'ashen-gate-manager';
const refuse = error => ({ok: false, error});
const mod = id => { const m = globalThis.game?.modules?.get?.(id); return m?.active ? m : null; };
/** Codex's api.people when Codex is active and can open People, else null. */
export function peopleApi() {
  const p = mod(PEOPLE_MODULE)?.api?.people;
  return p && typeof p === 'object' && typeof p.openPlayerView === 'function' ? p : null;
}
/** Manager's api.codex (old Manager, or its forwarder to People) when active and able to open the view, else null. */
export function managerCodexApi() {
  const c = mod(MANAGER_MODULE)?.api?.codex;
  return typeof c?.openPlayerView === 'function' ? c : null;
}
/** Which provider answers: 'people' (Codex), 'manager' (fallback) or null. People wins whenever it is present. */
export function peopleProvider() { return peopleApi() ? 'people' : managerCodexApi() ? 'manager' : null; }
/** Kept for callers of the old name: the API object that will be used. */
export const codexApi = () => peopleApi() ?? managerCodexApi();
/** May this user open People from the Hub? GM: whenever a provider exists; players: while that provider shares People. */
export function codexAvailable(user = globalThis.game?.user) {
  const provider = peopleProvider();
  if (!provider) return false;
  if (user?.isGM === true) return true;
  try {
    return provider === 'people' ? peopleApi().playersCanSee?.() === true : managerCodexApi().playerAccessEnabled?.() === true;
  } catch { return false; }
}
/** The People item of the header's "⋯" menu: `menu` gives it the menu look. Not shown when unavailable. */
export function codexBtn({menu = false} = {}) {
  return codexAvailable() ? btn('codex-open', 'Open People…', {kind: 'ghost', ...(menu ? {extra: 'agch-menu__btn'} : {}), icon: 'fa-solid fa-address-book', always: true, title: 'Open People in Codex: the NPCs your GM has revealed to you'}) : '';
}
/** Opens People (Codex first, Manager's forwarder second). Checked again here, and again by the module that opens it. */
export async function openCodex() {
  if (!codexAvailable()) return refuse(codexApi() ? 'The GM hasn\'t shared People with players.' : 'People is not available: Codex is not active in this world.');
  try {
    const api = peopleApi() ?? managerCodexApi();
    return {ok: true, result: await api.openPlayerView()};
  } catch (err) { return refuse(`People: ${err?.message ?? err}`); }
}
