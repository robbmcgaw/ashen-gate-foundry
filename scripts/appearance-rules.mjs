// Own-look rule (docs/ui-ux-guidelines.md section 13.3, ag-appearance/1). A module that declares an optional look of its own in module.json
//   "flags": {"ashen-gate": {"appearance": {"contract": "ag-appearance/1", "ownLook": {"id", "label", "description"}}}}
// must say so where people and tools look: its README documents the look and names `api.appearanceLook` and General Manager's
// My Appearance > Module looks. Used by check.mjs. (The skin-exception lint for the look's CSS file is a later stage.)

export const OWN_LOOK_CONTRACT = 'ag-appearance/1';

/** The declared ownLook object of a manifest, or undefined when the module declares none. */
export function ownLookOf(manifest) {
  return manifest?.flags?.['ashen-gate']?.appearance?.ownLook;
}

/** Problems with a module that declares ownLook. Empty when it declares none. */
export function ownLookProblems(manifest, readme = '') {
  const look = ownLookOf(manifest);
  if (look === undefined) return [];
  const out = [];
  const where = 'module.json flags.ashen-gate.appearance';
  if (!look || typeof look !== 'object' || Array.isArray(look)) return [`${where}.ownLook must be an object with id, label and description`];
  for (const key of ['id', 'label', 'description']) {
    if (typeof look[key] !== 'string' || !look[key].trim()) out.push(`${where}.ownLook.${key} must be a non-empty string`);
  }
  if (typeof look.id === 'string' && !/^[a-z][a-z0-9-]{0,59}$/.test(look.id)) out.push(`${where}.ownLook.id "${look.id}" must be lower-case letters, digits and hyphens`);
  const contract = manifest.flags['ashen-gate'].appearance.contract;
  if (contract !== OWN_LOOK_CONTRACT) out.push(`${where}.contract must be "${OWN_LOOK_CONTRACT}" (found ${JSON.stringify(contract)})`);
  if (!/appearanceLook/.test(readme)) out.push('declares ownLook but README.md does not document api.appearanceLook (isOn, wants, setOn)');
  if (!/Module looks/.test(readme)) out.push('declares ownLook but README.md does not mention General Manager > My Appearance > Module looks');
  return out;
}
