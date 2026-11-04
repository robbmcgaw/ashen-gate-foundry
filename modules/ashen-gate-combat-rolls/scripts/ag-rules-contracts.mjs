/**
 * The Ashen Gate combat data contract (ag-combat-data/1): validators for the two public flags on Items, saveEnds and
 * multiattack. Pure and read-only: they report problems and never repair anything. Shared file: Battle Sim and Utilities carry
 * byte-identical copies (scripts/check.mjs compares them and fails if this file mentions a Foundry global).
 *
 * Multiattack data: the public flag `flags.ashen-gate-battle-sim.multiattack` on a Multiattack or Extra Attack feature.
 *   {"options": [ [entry, entry, ...], ... ]}   each inner list is one way to spend the action, in order
 *   entry = {"attack": "Bite", "count": 2}                        two Bite attacks
 *         | {"any": ["Greatsword", "Heavy Crossbow"], "count": 2}  two attacks, each either weapon, in any combination
 *         | {"any": "*", "count": 2}                              two attacks with any of the creature's own attacks
 * `attack` and `any` name other attack features on the same creature (case does not matter). count is 1 to 6.
 */
export const RULES_REVISION = 1;
/** Flag scope of the contract. Readers use item.flags[CONTRACT_NAMESPACE] directly where the module may not be active. */
export const CONTRACT_NAMESPACE = 'ashen-gate-battle-sim';
export const MAX_ENTRY_ALTERNATIVES = 32;
export const MAX_VARIANTS = 64;

const nameOk = n => typeof n === 'string' && n.trim().length > 0;
export function validEntry(c) {
  if (!c || !Number.isInteger(c.count) || c.count < 1 || c.count > 6) return false;
  if ('attack' in c) return nameOk(c.attack);
  return c.any === '*' || (Array.isArray(c.any) && c.any.length > 0 && c.any.every(nameOk));
}
export function validMultiattack(flag) {
  return Boolean(flag) && Array.isArray(flag.options) && flag.options.length > 0 && flag.options.every(seq => Array.isArray(seq) && seq.length > 0 && seq.every(validEntry));
}


const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
const flagValue = x => (Array.isArray(x) ? x : x?.getFlag?.(CONTRACT_NAMESPACE, 'saveEnds') ?? x?.flags?.[CONTRACT_NAMESPACE]?.saveEnds);

/**
 * Problems with the save-ends data on an Item (public contract `flags.ashen-gate-battle-sim.saveEnds`): a list of strings, empty
 * when the data is valid or absent. Accepts the Item or the flag value. When the Item has effects, each entry must name one of them.
 * Read-only; it never repairs anything.
 */
export function saveEndsProblems(itemOrFlag) {
  const flag = flagValue(itemOrFlag);
  if (flag === undefined || flag === null) return [];
  if (!Array.isArray(flag) || !flag.length) return ['saveEnds must be a non-empty list'];
  const effs = itemOrFlag?.effects, known = effs && (effs.values || Array.isArray(effs)) ? new Set((effs.values ? [...effs.values()] : Array.isArray(effs) ? effs : []).map(e => e._id ?? e.id)) : null;
  const out = [];
  flag.forEach((e, i) => {
    const at = `saveEnds[${i}]`;
    if (!e || typeof e !== 'object') { out.push(`${at} must be an object`); return; }
    if (typeof e.effect !== 'string' || !e.effect) out.push(`${at}.effect must be the _id of an effect on the Item`);
    else if (known && !known.has(e.effect)) out.push(`${at}.effect names an effect the Item does not have`);
    if (!ABILITIES.includes(e.ability)) out.push(`${at}.ability must be one of ${ABILITIES.join(', ')}`);
    if (!(typeof e.dc === 'number' && Number.isFinite(e.dc) && e.dc >= 1 && e.dc <= 40)) out.push(`${at}.dc must be a number from 1 to 40`);
    if (e.timing !== 'turnEnd') out.push(`${at}.timing must be "turnEnd"`);
  });
  const ids = flag.map(e => e?.effect).filter(Boolean);
  if (new Set(ids).size !== ids.length) out.push('saveEnds names the same effect twice');
  return out;
}
export const validSaveEnds = itemOrFlag => saveEndsProblems(itemOrFlag).length === 0;
/** The valid save-ends entry for an effect id on an Item, or null (invalid data is never used). */
export function saveEndsFor(item, effectId) {
  if (!validSaveEnds(item)) return null;
  const f = flagValue(item);
  return f?.find(e => e.effect === effectId) ?? null;
}
