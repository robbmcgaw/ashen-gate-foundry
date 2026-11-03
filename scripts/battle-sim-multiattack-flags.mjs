// One-off DATA tool for Battle Sim: reads a Manager-import pack (JSON), and for every Multiattack / Extra Attack feature whose
// description is a plain "makes two Bite attacks" sentence, writes the structured flag Battle Sim reads
// (flags.ashen-gate-battle-sim.multiattack) onto the feature. It is how the records get fixed; the module itself never reads
// description text. Anything it cannot read is listed and left alone, to be written by hand.
// Usage: node scripts/battle-sim-multiattack-flags.mjs <pack.json> [--write <out.json>]
import fs from 'node:fs';

const NUM = {a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6};
const plain = html => String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** "The brood mother makes two Bite attacks." -> {options: [[{attack:'Bite', count:2}]]}, or null when it is not that simple. */
export function parseMultiattack(text) {
  const t = plain(text).replace(/\.$/, '');
  const m = /\bmakes?\s+(.*)$/i.exec(t);
  if (!m) return null;
  // "two Greatsword or Heavy Crossbow attacks": each attack is either weapon, in any combination.
  const one = /^(\d+|a|an|one|two|three|four|five|six)\s+([A-Z][\w' -]*?(?:\s+or\s+[A-Z][\w' -]*?)+)\s+attacks?$/.exec(m[1].trim());
  if (one && !/\band\b/i.test(one[2])) {
    const count = Number.isFinite(Number(one[1])) ? Number(one[1]) : NUM[one[1].toLowerCase()];
    return {options: [[{any: one[2].split(/\s+or\s+/i).map(x => x.trim()), count}]]};
  }
  // "two attacks, using Greatclub or Javelin in any combination"
  const combo = /^(\d+|a|an|one|two|three|four|five|six)\s+attacks?,?\s+using\s+(.+?)\s+in any combination$/i.exec(m[1].trim());
  if (combo) {
    const count = Number.isFinite(Number(combo[1])) ? Number(combo[1]) : NUM[combo[1].toLowerCase()];
    const names = combo[2].split(/,\s*(?:and\s+|or\s+)?|\s+(?:or|and)\s+/i).map(x => x.trim()).filter(Boolean);
    if (names.length > 1) return {options: [[{any: names, count}]]};
  }
  const options = [];
  for (const alt of m[1].split(/,?\s+or\s+/i)) {
    const seq = [];
    for (const piece of alt.split(/\s+and\s+|,\s*/i)) {
      const p = /^(\d+|a|an|one|two|three|four|five|six)\s+(.+?)(?:\s+attacks?)?$/i.exec(piece.trim());
      if (!p) return null;
      const count = Number.isFinite(Number(p[1])) ? Number(p[1]) : NUM[p[1].toLowerCase()];
      const attack = p[2].replace(/\s+attacks?$/i, '').trim();
      if (!attack || !count || /\b(attack|damage|spell)s?\b/i.test(attack) && /\bmelee|ranged\b/i.test(attack)) return null;
      seq.push({attack, count});
    }
    if (!seq.length) return null;
    options.push(seq);
  }
  return {options};
}

/** "Dorran regains 8 (1d10 + 3) Hit Points." on a utility activity -> a Heal activity with that formula. Returns the converted names. */
export function addHealActivities(pack) {
  const done = [];
  for (const a of actors(pack)) {
    for (const item of a.items) {
      const m = /regains?\s+\d+\s*\(([^)]+)\)\s+Hit Points/i.exec(plain(item.system?.description?.value));
      if (!m) continue;
      for (const act of Object.values(item.system?.activities ?? {})) {
        if (act.type !== 'utility') continue;
        act.type = 'heal';
        act.healing = {number: null, denomination: null, bonus: '', custom: {enabled: true, formula: m[1].trim()}, types: ['healing']};
        done.push(`${a.name}: ${item.name} -> Heal ${m[1].trim()}`);
      }
    }
  }
  return done;
}

function* actors(o) {
  if (Array.isArray(o)) { for (const v of o) yield* actors(v); return; }
  if (o && typeof o === 'object') { if (['npc', 'character'].includes(o.type) && Array.isArray(o.items)) yield o; for (const v of Object.values(o)) yield* actors(v); }
}

export function addFlags(pack) {
  const done = [], manual = [];
  for (const a of actors(pack)) {
    for (const item of a.items) {
      if (!/^(multiattack|extra attack)/i.test(item.name)) continue;
      if (item.flags?.['ashen-gate-battle-sim']?.multiattack) continue;
      const parsed = parseMultiattack(item.system?.description?.value);
      if (parsed) { (item.flags ??= {})['ashen-gate-battle-sim'] = {...(item.flags['ashen-gate-battle-sim'] ?? {}), multiattack: parsed}; done.push(`${a.name}: ${item.name} -> ${JSON.stringify(parsed.options)}`); }
      else manual.push(`${a.name}: ${item.name}: ${plain(item.system?.description?.value).slice(0, 160)}`);
    }
  }
  return {done, manual};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [file, flag, out] = process.argv.slice(2);
  if (!file) { console.error('Usage: node scripts/battle-sim-multiattack-flags.mjs <pack.json> [--write <out.json>]'); process.exit(2); }
  const pack = JSON.parse(fs.readFileSync(file, 'utf8'));
  const heals = addHealActivities(pack);
  const {done, manual} = addFlags(pack);
  console.log(`${heals.length} utility heals made into Heal activities:\n${heals.join('\n')}\n\n${done.length} written:\n${done.join('\n')}\n\n${manual.length} to write by hand:\n${manual.join('\n')}`);
  if (flag === '--write' && out) { fs.writeFileSync(out, JSON.stringify(pack, null, 2)); console.log(`\nSaved ${out}`); }
}
