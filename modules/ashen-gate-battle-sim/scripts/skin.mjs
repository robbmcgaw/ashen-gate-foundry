/**
 * The Battle Ledger look: when it shows, and why. Presentation only; nothing here touches Actors, scenes or sim data.
 *
 * The window root gets data-bsim-skin="ledger" (styles/battle-sim-skin.css styles only that). It is set when BOTH
 *   1. General Manager's appearance controller is not applying a structural or colour skin of its own: <html data-ag-skin>
 *      is absent (Manager not installed or not yet applied) or equals "ag-default" (Standard, Manager's default skin again since 0.118.2; its retired ids resolve to it), and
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

/** The contract id of the handle General Manager's My Appearance > Module looks reads from game.modules.get(id).api.appearanceLook. */
export const LOOK_CONTRACT = 'ag-appearance-look/1';

/**
 * The Battle Ledger look as a Module looks handle (ag-appearance/1; declared in module.json flags.ashen-gate.appearance.ownLook).
 * It only reads and writes this module's own per-device setting "Use the default look" and never touches General Manager, so it
 * works the same when Manager is absent (nothing lists it then, and the Setup checkbox keeps working).
 *   wants()  the person chose the Battle Ledger look (Use the default look is off)
 *   isOn()   the look is actually showing (wanted, and Manager is absent or on its default skin)
 *   setOn(b) turns the choice on or off for this device; onChange() then lets an open window redraw
 */
export function createAppearanceLook({game, document: doc = globalThis.document, onChange} = {}) {
  return Object.freeze({
    contract: LOOK_CONTRACT,
    isOn: () => decideSkin({managerSkin: readManagerSkin(doc), useDefault: readUseDefault(game)}).skin === SKIN,
    wants: () => !readUseDefault(game),
    async setOn(on) {
      await game.settings.set(MODULE_ID, USE_DEFAULT_SETTING, !on);
      try { await onChange?.(); } catch (err) { console.warn(`${MODULE_ID} | could not refresh the open window`, err); }
    }
  });
}
