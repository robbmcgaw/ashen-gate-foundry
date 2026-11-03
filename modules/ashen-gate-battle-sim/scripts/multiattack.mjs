/**
 * Multiattack data: the public flag `flags.ashen-gate-battle-sim.multiattack` on a Multiattack or Extra Attack feature.
 *   {"options": [ [entry, entry, ...], ... ]}   each inner list is one way to spend the action, in order
 *   entry = {"attack": "Bite", "count": 2}                        two Bite attacks
 *         | {"any": ["Greatsword", "Heavy Crossbow"], "count": 2}  two attacks, each either weapon, in any combination
 *         | {"any": "*", "count": 2}                              two attacks with any of the creature's own attacks
 * `attack` and `any` name other attack features on the same creature (case does not matter). count is 1 to 6.
 * Pure functions, no Foundry dependency.
 */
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

/** Every way to pick `count` attacks from `opts` in any combination, pure choices first, capped. [[{option, count}], ...] */
export function combinations(opts, count, cap = MAX_ENTRY_ALTERNATIVES) {
  const out = [];
  const seen = new Set();
  const add = counts => {
    const sig = counts.join(',');
    if (seen.has(sig) || out.length >= cap) return;
    seen.add(sig);
    out.push(counts.map((n, i) => ({option: opts[i], count: n})).filter(x => x.count > 0));
  };
  opts.forEach((_, i) => add(opts.map((__, j) => (i === j ? count : 0))));
  const walk = (i, left, counts) => {
    if (out.length >= cap) return;
    if (i === opts.length - 1) { add([...counts, left]); return; }
    for (let n = left; n >= 0; n--) walk(i + 1, left - n, [...counts, n]);
  };
  walk(0, count, []);
  return out;
}

/**
 * Turns the flag into variants for the AI. `singles` are the creature's usable single-target attack options.
 * Returns {variants: [[{option, count}]], missing: [names]}; a variant with an unknown attack is dropped.
 */
export function expandMultiattack(flag, singles) {
  const find = name => singles.find(o => o.name.toLowerCase() === name.trim().toLowerCase());
  const variants = [], missing = [];
  const seen = new Set();
  for (const seq of flag.options) {
    let parts = [[]];
    let ok = true;
    for (const entry of seq) {
      let alts;
      if ('attack' in entry) {
        const o = find(entry.attack);
        if (!o) { missing.push(entry.attack); ok = false; break; }
        alts = [[{option: o, count: entry.count}]];
      } else {
        const pool = entry.any === '*' ? [...singles].sort((a, b) => (b.avg ?? 0) - (a.avg ?? 0)).slice(0, 6) : entry.any.map(find).filter(Boolean);
        const gone = entry.any === '*' ? [] : entry.any.filter(n => !find(n));
        missing.push(...gone);
        if (!pool.length) { ok = false; break; }
        alts = combinations([...new Set(pool)], entry.count);
      }
      parts = parts.flatMap(p => alts.map(a => [...p, ...a])).slice(0, MAX_VARIANTS);
    }
    if (!ok) continue;
    for (const p of parts) {
      const sig = p.map(c => `${c.option.key}x${c.count}`).join('+');
      if (seen.has(sig) || variants.length >= MAX_VARIANTS) continue;
      seen.add(sig);
      variants.push(p);
    }
  }
  return {variants, missing: [...new Set(missing)]};
}
