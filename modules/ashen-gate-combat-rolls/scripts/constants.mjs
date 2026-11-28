/** Ashen Gate | Combat Rolls: module id, version and the few shared constants the panel files import. */
export const ID = 'ashen-gate-combat-rolls';
export const VERSION = '0.10.1';
/** The namespace the panel's content flags lived under before it became its own module. Content (effects, items) still carries them. */
export const LEGACY_ID = 'ashen-gate-utilities';
export const escapeHTML = x => String(x ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));

/**
 * The module flags on a document, read from both namespaces so content written for the panel while it was part of Utilities
 * (`flags.ashen-gate-utilities.grantsAttack`, `.oncePerTurn`, `.bonusDie`, `.bonusDice`) keeps working. Top-level keys in this
 * module's own namespace win. Read only: nothing is migrated or rewritten.
 */
export const ownFlags = doc => {
  const flags = doc?.flags;
  const legacy = flags?.[LEGACY_ID], own = flags?.[ID];
  const obj = v => (v && typeof v === 'object' ? v : null);
  if (!obj(legacy)) return obj(own) ?? {};
  if (!obj(own)) return legacy;
  return {...legacy, ...own};
};
