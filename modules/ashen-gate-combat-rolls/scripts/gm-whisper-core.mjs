/* ---- 0.6.0 GM whisper for player rolls: the rules half (pure; no Foundry globals). ----
   A player's client already sends each finished panel summary to the GM client(s) (the History socket message). The coordinating GM client turns it into one
   short line for a whisper to GMs. The line is built only from the sanitised summary (`normalizeEntry`): names, hit or miss, a damage or healing total and
   a save DC, which the GM sees anyway. A summary never carries an AC, a condition or any GM data, and this file never reads one. */
import {normalizeEntry} from './action-history-core.mjs';

/** World setting key: whisper a one-line summary of each player roll to the GMs (default on). */
export const GM_WHISPER = 'gmWhisperPlayerRolls';
/** Quiet time (ms) after the last update of one action before its line is posted, so "Roll attack and damage" is one line. */
export const WHISPER_DELAY = 1200;
/** No more than this many lines per sender in WHISPER_WINDOW ms: a client cannot flood the GM's chat. */
export const WHISPER_BURST = 12;
export const WHISPER_WINDOW = 10000;

const dmgKinds = new Set(['damage', 'healing']);
const join = names => names.join(', ');

/** What an entry has resolved so far, as a small comparable record: used to post only what is new. */
export function resolvedState(entry) {
  const e = normalizeEntry(entry);
  if (!e) return {attack: '', effect: ''};
  const hits = e.targets.map(t => (t.hit === true ? 'h' : t.hit === false ? 'm' : '?')).join('');
  const attack = e.attack ? `${e.attack.outcome}|${hits}|${e.attack.rolls.map(r => `${r.kept ? '*' : ''}${r.total}`).join(',')}` : '';
  const effect = e.effect ? `${e.effect.kind}|${e.effect.total}|${e.effect.crit ? 'c' : ''}` : '';
  return {attack, effect};
}

const attackClause = (e, rerolled) => {
  const a = e.attack, crit = a.outcome === 'crit', fumble = a.outcome === 'fumble';
  const tail = rerolled ? ' (rerolled)' : '';
  if (!e.targets.length) return `: attack roll ${a.rolls.find(r => r.kept)?.total ?? a.rolls[0].total}${crit ? ' (critical)' : fumble ? ' (natural 1)' : ''}${tail}`;
  const word = t => (t.hit === true ? (crit ? 'critical hit' : 'hit') : t.hit === false ? (fumble ? 'miss (natural 1)' : 'miss') : 'rolled');
  if (e.targets.length === 1) return ` vs ${e.targets[0].name}: ${word(e.targets[0])}${tail}`;
  return ` vs ${e.targets.map(t => `${t.name}: ${word(t)}`).join(', ')}${tail}`;
};
const effectClause = (e, sep) => {
  const f = e.effect;
  if (!f) return '';
  return `${sep}${f.kind === 'healing' ? `healed ${f.total}` : `${f.total} damage${f.crit ? ' (critical)' : ''}`}`;
};
const effectOnly = (e) => {
  const f = e.effect, names = e.targets.length ? ` ${f.kind === 'healing' ? 'on' : 'vs'} ${join(e.targets.map(t => t.name))}` : '';
  return `${names}:${effectClause(e, ' ')}`;
};

/**
 * The line to whisper for the entry, given what was already posted for it (`posted` from a previous call, or null), and the new `posted` state. `line` is ''
 * when there is nothing new or nothing resolved. `byName` is the player's user name, used when the entry carries no actor.
 */
export function whisperPlan(entry, {byName = '', posted = null} = {}) {
  const e = normalizeEntry(entry);
  const none = {line: '', posted: posted ?? {attack: '', effect: ''}};
  if (!e || (!e.attack && !e.effect)) return none;
  const now = resolvedState(e), prev = posted ?? {attack: '', effect: ''};
  const newAttack = Boolean(e.attack) && now.attack !== prev.attack, newEffect = Boolean(e.effect) && now.effect !== prev.effect;
  if (!newAttack && !newEffect) return none;
  const who = e.actor || e.byName || byName || 'A player', item = e.item.name;
  let body;
  if (newAttack) body = attackClause(e, Boolean(prev.attack)) + effectClause(e, ', ');
  else body = effectOnly(e);
  if (!newAttack && !e.targets.length) body = `:${effectClause(e, ' ')}`;
  return {line: `${who}: ${item}${body}`.replace(/\s+/g, ' ').trim(), posted: now};
}

/** The HTML of the whispered chat message: the line, escaped. */
export const whisperHTML = (line, esc) => `<p class="agcr-gmline">${esc(line)}</p>`;

/** A sender's recent line times, trimmed to the window; true when one more line is allowed. Mutates and returns via `times`. */
export function allowLine(times, now, {burst = WHISPER_BURST, window = WHISPER_WINDOW} = {}) {
  while (times.length && now - times[0] > window) times.shift();
  if (times.length >= burst) return false;
  times.push(now); return true;
}
