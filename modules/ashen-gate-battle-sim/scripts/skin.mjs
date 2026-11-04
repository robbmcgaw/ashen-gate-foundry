/**
 * The Battle Ledger look: when it shows, and why. Presentation only; nothing here touches Actors, scenes or sim data.
 *
 * The window root gets data-bsim-skin="ledger" (styles/battle-sim-skin.css styles only that). It is set when BOTH
 *   1. General Manager's appearance controller is not applying a structural or colour skin of its own: <html data-ag-skin>
 *      is absent (Manager not installed or not yet applied) or equals "ag-default", and
 *   2. this client's setting "Use the default look" is off.
 * Otherwise the window keeps the shared kit look, which is also the fallback when this file or Manager is missing.
 */
import {MODULE_ID} from './constants.mjs';

export const SKIN = 'ledger';
export const USE_DEFAULT_SETTING = 'useDefaultLook';
/** The id General Manager writes to <html data-ag-skin> for its standard skin. */
export const MANAGER_DEFAULT_SKIN = 'ag-default';

/** The skin id Manager has written to <html>, or '' when there is none. */
export function readManagerSkin(doc) {
  const v = doc?.documentElement?.dataset?.agSkin;
  return typeof v === 'string' ? v.trim() : '';
}

/** Pure decision: {skin: 'ledger' | null, reason: 'on' | 'setting' | 'manager'}. Manager's own skin wins over the setting. */
export function decideSkin({managerSkin = '', useDefault = false} = {}) {
  const m = String(managerSkin ?? '').trim();
  if (m && m !== MANAGER_DEFAULT_SKIN) return {skin: null, reason: 'manager'};
  if (useDefault === true) return {skin: null, reason: 'setting'};
  return {skin: SKIN, reason: 'on'};
}

/** The sentence under the checkbox: what is showing, and why. */
export function skinStatusText(decision, {managerPresent = false} = {}) {
  const d = decision ?? {skin: null, reason: 'setting'};
  if (d.reason === 'manager') return 'Showing the default look, because General Manager is applying a different skin. The Battle Ledger look returns when Manager is set back to its default skin.';
  if (d.reason === 'setting') return 'Showing the default look, because Use the default look is on.';
  return `Showing the Battle Ledger look. ${managerPresent ? 'General Manager is on its default skin.' : 'General Manager is not applying a skin.'}`;
}

/** Registers the per-client setting. The module is GM-only, so this device's GM is the only reader. */
export function registerSkinSetting(game) {
  game?.settings?.register?.(MODULE_ID, USE_DEFAULT_SETTING, {name: 'Use the default look', hint: 'Show Battle Sim in the standard Ashen Gate look instead of the Battle Ledger look.', scope: 'client', config: false, type: Boolean, default: false});
}
/** False (Battle Ledger on) whenever the setting is missing or unreadable. */
export function readUseDefault(game) {
  try { return game?.settings?.get?.(MODULE_ID, USE_DEFAULT_SETTING) === true; } catch { return false; }
}

/** Sets or removes the attribute on a window root element. Returns the decision. */
export function applySkinAttribute(el, decision) {
  if (!el?.dataset) return decision;
  if (decision?.skin) el.dataset.bsimSkin = decision.skin; else delete el.dataset.bsimSkin;
  return decision;
}

/**
 * Calls onChange when Manager writes a different <html data-ag-skin> (Manager emits no event of its own for this, so the
 * attribute is the contract). Returns a function that stops watching; does nothing without a DOM.
 */
export function watchManagerSkin(doc, onChange, Observer = globalThis.MutationObserver) {
  if (!doc?.documentElement || typeof Observer !== 'function') return () => {};
  let last = readManagerSkin(doc);
  const mo = new Observer(() => { const now = readManagerSkin(doc); if (now !== last) { last = now; onChange(now); } });
  mo.observe(doc.documentElement, {attributes: true, attributeFilter: ['data-ag-skin']});
  return () => mo.disconnect();
}
