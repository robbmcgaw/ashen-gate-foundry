/* ---- 0.2.0 The one-surface panel: the pure rules (no Foundry globals). ----
   Hit chance and damage averages for the at-a-glance tiles, the split primary button and its menu for each state, the auto-close timer and the
   Lucky / Inspiration bar. The window code (attack-panel.mjs) only feeds these plain data and draws what they return. */

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/* ---------- formulas ---------- */
const TERM = /([+-]?)\s*(\d*)d(\d+)(?:[a-z]+\d*)?|([+-]?)\s*(\d+(?:\.\d+)?)(?![\d.]*d)/gi;
/**
 * The average of a dice formula such as "2d8 + 4" and of the same formula on a critical hit (the dice doubled, the flat parts once, as the 2024 rules and
 * dnd5e's critical option do). Terms it cannot read (a deterministic term, a function) make both null, so a tile shows a dash instead of a wrong number.
 */
/** Whole-number sums and products such as "2+1" or "2*3" (no brackets); null for anything else, a negative or a fraction. */
function evalInts(expr) {
  const sums = String(expr).split('+').map(part => part.split('*').map(x => Number(x.trim())));
  if (sums.some(p => p.some(x => !Number.isInteger(x)))) return null;
  const total = sums.reduce((n, p) => n + p.reduce((a, b) => a * b, 1), 0);
  return Number.isInteger(total) && total >= 0 ? total : null;
}
/**
 * dnd5e writes some terms with brackets: a scale value that was filled in leaves "(1)d8", a count may be "(2+1)d6", and a bonus can be a bracketed group.
 * Brackets that hold only whole numbers are worked out, and a bracketed group of dice terms with a plus (or nothing) in front loses its brackets. Anything
 * else is left as it is and the average is not shown.
 */
export function normalizeFormula(formula) {
  let t = String(formula ?? '').replace(/\s+/g, ' ').trim(), prev;
  do {
    prev = t;
    t = t.replace(/\(\s*(\d+(?:\s*[+*]\s*\d+)*)\s*\)/g, (m, expr) => { const v = evalInts(expr); return v === null ? m : String(v); });
    t = t.replace(/(^|\+\s*)\(\s*([^()]*\d*d\d[^()]*?)\s*\)(?![\dd(*\/a-z])/gi, (m, lead, inner) => `${lead}${inner}`);
  } while (t !== prev);
  return t;
}
/** Why an average cannot be worked out, in a few plain words ('' when it can). The tile says "Average not shown: <reason>". */
export function averageReason(formula) {
  const text = normalizeFormula(formula);
  if (!text) return 'there is no formula';
  if (averageFormula(text).avg !== null) return '';
  const at = /@[\w.]+/.exec(text);
  if (at) return `${at[0]} has no value yet`;
  if (/[a-z]+\s*\(/i.test(text.replace(/\d*d\d+[a-z]*\d*/gi, ''))) return 'the formula uses a function';
  if (/[*\/]/.test(text)) return 'the formula multiplies or divides';
  if (/[(){}]/.test(text)) return 'the formula has a bracket it cannot read';
  return 'the formula has a term it cannot read';
}
export function averageFormula(formula) {
  const text = normalizeFormula(formula);
  if (!text || /[@a-ce-z(){}\[\],*\/]/i.test(text.replace(/\d*d\d+[a-z]*\d*/gi, ''))) return {avg: null, critAvg: null};
  let avg = 0, dice = 0, matched = 0;
  const rest = text.replace(TERM, (m, s1, n, die, s2, flat) => {
    matched++;
    if (die !== undefined) { const sign = s1 === '-' ? -1 : 1, count = n === '' ? 1 : Number(n); avg += sign * count * (Number(die) + 1) / 2; dice += sign * count * (Number(die) + 1) / 2; }
    else avg += (s2 === '-' ? -1 : 1) * Number(flat);
    return '';
  });
  if (!matched || rest.replace(/[\s+]/g, '')) return {avg: null, critAvg: null};
  return {avg, critAvg: avg + dice};
}
/** The roll's formula after the leading d20 term: the modifier shown on the To hit tile and its flat part used for the hit chance. */
export function toHitParts(formula) {
  const text = normalizeFormula(formula);
  const m = /^\d*d20[a-z]*\d*(?:\s*(.*))?$/i.exec(text);
  const rest = (m ? m[1] ?? '' : text).trim();
  if (!rest) return {flat: 0, extra: 0, text: '+0'};
  let flat = 0, extra = 0, ok = true;
  rest.replace(TERM, (all, s1, n, die, s2, f) => {
    if (die !== undefined) extra += (s1 === '-' ? -1 : 1) * (n === '' ? 1 : Number(n)) * (Number(die) + 1) / 2;
    else flat += (s2 === '-' ? -1 : 1) * Number(f);
    return '';
  });
  if (/[@a-ce-z(){}]/i.test(rest.replace(/\d*d\d+[a-z]*\d*/gi, ''))) ok = false;
  const clean = rest.replace(/\s*([+-])\s*/g, ' $1 ').trim().replace(/^([+-]) /, '$1');
  return {flat: ok ? flat : null, extra: ok ? extra : 0, text: /^[+-]/.test(clean) ? clean : `+${clean}`};
}

/* ---------- hit chance ---------- */
export const MODE = Object.freeze({NORMAL: 0, ADVANTAGE: 1, DISADVANTAGE: -1});
/**
 * The chance an attack hits a target with `ac`. A natural 20 (or a wider critical range) always hits and a natural 1 always misses; the chance with
 * advantage, disadvantage and Elven Accuracy follows from the single-die chance. Returns {hit, crit} as fractions, or null when the numbers are unknown.
 */
export function hitChance({ac, flat, extra = 0, mode = MODE.NORMAL, triple = false, critMin = 20} = {}) {
  const a = num(ac), f = num(flat);
  if (a === null || f === null) return null;
  const critSingle = Math.min(1, Math.max(0.05, (21 - (num(critMin) ?? 20)) / 20));
  const need = a - f - extra;
  const base = Math.min(0.95, Math.max(critSingle, (21 - need) / 20));
  const comb = p => (mode === MODE.ADVANTAGE ? (triple ? 1 - (1 - p) ** 3 : 1 - (1 - p) ** 2) : mode === MODE.DISADVANTAGE ? p * p : p);
  return {hit: comb(base), crit: comb(critSingle)};
}
/** Expected damage per attack: ordinary hits average `avg`, critical hits `critAvg`; a miss does nothing. */
export function expectedDamage({chance, avg, critAvg}) {
  if (!chance || num(avg) === null) return null;
  const c = num(critAvg) ?? avg;
  return (chance.hit - chance.crit) * avg + chance.crit * c;
}
export const pct = p => `${Math.round(p * 100)}%`;
export const fmt1 = n => (Number.isInteger(n) ? String(n) : (Math.round(n * 10) / 10).toFixed(1));

/* ---------- tiles ---------- */
const range = (values, f = x => String(x)) => { const v = values.filter(x => x !== null && x !== undefined); if (!v.length) return null; const lo = Math.min(...v), hi = Math.max(...v); return lo === hi ? f(lo) : `${f(lo)}-${f(hi)}`; };
/**
 * The summary tiles of an attack, from the sanitized targets only (a hidden AC is not here, so the tile can only say it is hidden).
 * @param {object} p {toHit:{text,flat,extra}, mode, triple, critMin, damage:{avg,critAvg}, targets: view targets}
 */
export function attackTiles({toHit, mode, triple, critMin, damage, targets = []}) {
  const modeWord = mode === MODE.ADVANTAGE ? 'advantage' : mode === MODE.DISADVANTAGE ? 'disadvantage' : 'normal';
  const known = targets.filter(t => t.ac !== null);
  const hidden = targets.length > 0 && known.length === 0;
  const chances = known.map(t => hitChance({ac: t.ac, flat: toHit.flat, extra: toHit.extra, mode, triple, critMin}));
  const hits = chances.filter(Boolean);
  const first = hits[0] ?? null;
  const exp = hits.length === 1 && damage ? expectedDamage({chance: first, avg: damage.avg, critAvg: damage.critAvg}) : null;
  const acText = known.length ? range(known.map(t => t.ac)) : '-';
  const tiles = [
    {id: 'tohit', label: 'To hit', value: toHit.text, sub: `d20 ${toHit.text.replace(/^([+-])/, '$1 ')} · ${modeWord}`},
    {id: 'ac', label: 'Target AC', value: acText, sub: !targets.length ? 'No target' : hidden ? 'Hidden by the GM' : targets.length > 1 ? `${targets.length} targets` : (targets[0].cover || 'no cover'), hidden: hidden || !targets.length},
    {id: 'chance', label: 'Hit chance', value: hits.length ? range(hits.map(c => Math.round(c.hit * 100)), x => `${x}%`) : '-', sub: hits.length ? modeWord : (targets.length ? 'Hidden by the GM' : 'No target'), hidden: !hits.length}
  ];
  if (damage && damage.avg !== null) tiles.push(exp !== null
    ? {id: 'damage', label: 'Expected damage', value: fmt1(exp), sub: `avg ${fmt1(damage.avg)} on a hit`}
    : {id: 'damage', label: 'Average damage', value: fmt1(damage.avg), sub: `crit ${fmt1(damage.critAvg ?? damage.avg)}`});
  else tiles.push({id: 'damage', label: 'Average damage', value: '-', sub: damage?.reason ? `Average not shown: ${damage.reason}` : 'not worked out', hidden: true});
  return tiles;
}
/** Tiles for healing, save and damage-only activities. */
export function effectTiles({kind, save, targets = [], damage}) {
  const tiles = [];
  if (save?.dc !== null && save?.dc !== undefined) tiles.push({id: 'dc', label: 'Save DC', value: String(save.dc), sub: [save.ability, save.onSave === 'half' ? 'half on save' : save.onSave === 'none' ? 'none on save' : ''].filter(Boolean).join(' · ')});
  tiles.push({id: 'targets', label: 'Targets', value: String(targets.length), sub: targets.length ? '' : 'none selected'});
  const word = kind === 'heal' ? 'Average healing' : 'Average damage';
  tiles.push(damage && damage.avg !== null ? {id: 'damage', label: word, value: fmt1(damage.avg), sub: kind === 'heal' ? '' : `crit ${fmt1(damage.critAvg ?? damage.avg)}`} : {id: 'damage', label: word, value: '-', sub: damage?.reason ? `Average not shown: ${damage.reason}` : 'not worked out', hidden: true});
  return tiles;
}

/* ---------- the footer: one split primary button ---------- */
export const ROLL_CHOICES = Object.freeze(['both', 'attack']);
export const normalizeChoice = v => (ROLL_CHOICES.includes(v) ? v : 'both');
const item = (action, label) => ({action, label});
/**
 * The primary action, its menu and the left button for a state of the one surface.
 * `rolled` says the damage was already rolled; `canReroll` that a Reroll… offer is available now.
 */
export function footerModel({step, hasDamage = true, overall = 'unknown', choice = 'both', mode = MODE.NORMAL, rolled = false, canReroll = false, attack = true, damageWord = 'damage', closing = false} = {}) {
  const word = damageWord === 'healing' ? 'healing' : 'damage';
  const Word = word === 'healing' ? 'Roll healing' : 'Roll damage';
  const reroll = canReroll ? item('agp-reroll-open', 'Reroll…') : null;
  const done = item('agp-done', 'Done'), keep = item('agp-keep', 'Keep open');
  switch (step) {
    case 'attack': {
      const both = hasDamage && normalizeChoice(choice) === 'both';
      const menu = [];
      if (hasDamage) menu.push(both ? item('agp-roll-attack', 'Roll attack only') : item('agp-roll-both', 'Roll attack and damage'));
      if (mode !== MODE.NORMAL) menu.push(item('agp-roll-normal', `Roll at normal (ignore ${mode === MODE.ADVANTAGE ? 'Advantage' : 'Disadvantage'})`));
      return {left: item('agp-cancel', 'Cancel'), primary: item(both ? 'agp-roll-both' : 'agp-roll-attack', both ? 'Roll attack and damage' : 'Roll attack'), menu, submit: false};
    }
    case 'rolling': return {left: item('agp-cancel', 'Close'), primary: {...item('agp-none', 'Rolling…'), disabled: true}, menu: []};
    case 'result': {
      if (!hasDamage || rolled) return {left: reroll ?? keep, primary: done, menu: reroll ? [keep] : []};
      if (overall === 'miss') return {left: reroll ?? keep, primary: done, menu: [item('agp-continue', `${Word} anyway`), ...(reroll ? [keep] : [])]};
      return {left: reroll ?? item('agp-cancel', 'Close'), primary: item('agp-continue', Word), menu: [item('agp-continue-crit', `${Word} as a critical hit`), done]};
    }
    case 'damage': return {left: attack ? item('agp-back', 'Back') : item('agp-cancel', 'Cancel'), primary: item('agp-submit', Word), menu: [], submit: true};
    case 'rolled': return {left: keep, primary: done, menu: [keep]};
    default: return {left: null, primary: done, menu: []};
  }
}
/** The status line under the surface: what happens next, in a few words. */
export function statusLine({step, autoCloseOn = false, seconds = 4, kept = false, note = ''} = {}) {
  if (note) return note;
  if (kept) return 'Stays open until you close it.';
  if (autoCloseOn && (step === 'rolled' || step === 'terminal')) return `Closes in ${seconds} s.`;
  return '';
}

/* ---------- auto close ---------- */
export const AUTO_CLOSE_MS = 4000;
/**
 * Closes the panel a few seconds after a roll. start(key) arms one timer per state (the same key does nothing twice), keep() stops it for good until the next
 * roll, pause()/resume() hold it while something needs an answer (the reroll bar, a menu). Timers are injected so tests run without waiting.
 */
export class AutoCloser {
  constructor({delay = AUTO_CLOSE_MS, set = (f, ms) => setTimeout(f, ms), clear = id => clearTimeout(id), onClose = () => {}, enabled = () => true} = {}) {
    Object.assign(this, {delay, set, clear, onClose, enabled, timer: null, key: '', kept: false, paused: false});
  }
  get armed() { return this.timer !== null; }
  start(key) {
    if (!this.enabled() || this.kept) return false;
    if (this.key === key && (this.timer !== null || this.fired)) return false;
    this.stop(); this.key = key; this.fired = false;
    if (this.paused) return true;
    this.timer = this.set(() => { this.timer = null; this.fired = true; this.onClose(); }, this.delay);
    return true;
  }
  stop() { if (this.timer !== null) this.clear(this.timer); this.timer = null; }
  keep() { this.stop(); this.kept = true; }
  pause() { this.paused = true; this.stop(); }
  resume() { if (!this.paused) return; this.paused = false; if (this.key && !this.kept && !this.fired && this.enabled()) this.timer = this.set(() => { this.timer = null; this.fired = true; this.onClose(); }, this.delay); }
  /** A new roll: forget the previous state. */
  reset() { this.stop(); this.key = ''; this.kept = false; this.paused = false; this.fired = false; }
}

/* ---------- Lucky and Inspiration, one bar ---------- */
/**
 * The inline reroll bar. `sources` are {id, label, left?}; `chosen` the selected id. Returns null when there is nothing to offer or the player turned the
 * offer off (`dontAsk`).
 */
export function rerollBar({sources = [], chosen = '', dontAsk = false, state = {}} = {}) {
  if (dontAsk || !sources.length || state.busy || state.done) return null;
  const pick = sources.find(s => s.id === chosen) ?? sources[0];
  const hint = pick.id === 'lucky' ? 'Lucky: the higher roll is kept.' : 'Heroic Inspiration: you keep the new roll.';
  return {sources: sources.map(s => ({id: s.id, label: s.label, left: s.left ?? null, selected: s.id === pick.id})), chosen: pick.id, hint, confirm: `Reroll with ${pick.id === 'lucky' ? 'Lucky' : 'Inspiration'}`};
}
