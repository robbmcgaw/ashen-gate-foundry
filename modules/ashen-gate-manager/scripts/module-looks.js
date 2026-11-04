/**
 * Module looks (ag-appearance/1, 0.111.0): a module with its own optional look declares it in its module.json
 *   "flags": {"ashen-gate": {"appearance": {"contract": "ag-appearance/1", "ownLook": {"id", "label", "description"}}}}
 * and exposes game.modules.get(id).api.appearanceLook = {contract: 'ag-appearance-look/1', isOn(), wants(), setOn(bool)}.
 * Manager lists those looks in My Appearance and calls setOn; the module keeps its own setting, Manager never writes another module's settings.
 * Pure logic over a `game`-shaped object (no Foundry globals), so it is tested with mocks. Nothing here throws: a module that is
 * missing the API or throws is listed as unavailable with a plain reason.
 */
export const LOOK_CONTRACT = 'ag-appearance-look/1';
const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

/** The look a module manifest declares, or null (no declaration, or one without an id and label). */
export function declaredLook(mod) {
  try {
    const look = mod?.flags?.['ashen-gate']?.appearance?.ownLook;
    if (!look || typeof look !== 'object') return null;
    const id = text(look.id, 60), label = text(look.label, 60);
    return id && label ? {id, label, description: text(look.description, 200)} : null;
  } catch { return null; }
}

const unavailable = (base, reason) => ({...base, available: false, on: false, wants: false, reason});

function describeLook(mod, look) {
  const base = {moduleId: mod.id, id: look.id, label: look.label, description: look.description, available: false, on: false, wants: false, reason: ''};
  let handle;
  try { handle = mod.api?.appearanceLook; } catch { handle = null; }
  if (!handle || typeof handle.isOn !== 'function' || typeof handle.wants !== 'function' || typeof handle.setOn !== 'function')
    return unavailable(base, 'This module has not added its look switch yet. Update the module, then reload.');
  try {
    const wants = Boolean(handle.wants()), on = Boolean(handle.isOn());
    // Chosen but not showing: the module yields to a Manager skin (its own rule). The choice is kept and the row stays usable.
    return {...base, available: true, wants, on, reason: wants && !on ? 'Chosen, but not showing while a skin other than Standard is active.' : ''};
  } catch { return unavailable(base, 'This module’s look switch could not be read.'); }
}

/** One row per active module that declares an own look, sorted by label: {moduleId,id,label,description,available,wants,on,reason}. */
export function listModuleLooks(game) {
  const rows = [];
  try {
    for (const mod of [...(game?.modules?.values?.() ?? [])]) {
      if (!mod?.active) continue;
      const look = declaredLook(mod);
      if (look) rows.push(describeLook(mod, look));
    }
  } catch { /* an unreadable module list is an empty list */ }
  return rows.sort((a, b) => a.label.localeCompare(b.label));
}

/** Switch one module's own look for this device. Resolves to the refreshed row; rejects with a plain message (callers show it). */
export async function setModuleLook(game, moduleId, value) {
  const mod = game?.modules?.get?.(moduleId);
  const look = mod?.active ? declaredLook(mod) : null;
  if (!look) throw new Error('That module does not offer its own look.');
  const row = describeLook(mod, look);
  if (!row.available) throw new Error(row.reason);
  try { await mod.api.appearanceLook.setOn(Boolean(value)); }
  catch (error) { throw new Error(`${look.label} could not be changed: ${error?.message ?? 'unknown error'}`); }
  return describeLook(mod, look);
}
