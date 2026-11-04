/* ---- 0.42.0 History of the last 25 actions that went through the Combat Rolls panel (pure rules: no Foundry globals). ----
   An entry is a small, player-safe summary of one action: the attack (d20 faces, total, outcome per target), the damage or healing that followed, and the save
   line of a save spell. It never carries a target's AC (a miss never shows it, and a hit shows only "Hit"), nor any GM data. `normalizeEntry` is the one gate:
   everything read from storage and everything received from another client goes through it, so unknown fields are dropped, strings are capped and numbers
   are finite. Rendering escapes every string. */
import {escapeHTML as E} from './constants.mjs';

export const HISTORY_SETTING = 'actionHistory';
export const HISTORY_SHOW_ALL = 'actionHistoryShowAll';
export const HISTORY_MAX = 25;
export const KINDS = Object.freeze(['attack', 'heal', 'save', 'damage', 'cast']);
export const OUTCOMES = Object.freeze(['crit', 'fumble', 'hit', 'miss', 'mixed', 'unknown']);

const str = (v, max = 80) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '');
const fin = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Only a relative path or an http(s) URL may become an image; anything else (data:, javascript:) is dropped. */
export const safeImg = v => { const s = str(v, 300); return s && !/^[a-z][a-z0-9+.-]*:/i.test(s) ? s : /^https?:\/\//i.test(s) ? s : ''; };

function cleanDice(list) {
  return (Array.isArray(list) ? list : []).slice(0, 6).map(d => ({v: fin(d?.v), kept: d?.kept !== false})).filter(d => d.v !== null);
}
function cleanRolls(list) {
  return (Array.isArray(list) ? list : []).slice(0, 2).map(r => ({
    label: str(r?.label, 24), dice: cleanDice(r?.dice), total: fin(r?.total), kept: r?.kept !== false
  })).filter(r => r.total !== null);
}
/** A safe copy of an entry, or null when it is not one. Unknown fields (an AC, GM notes) are never copied. */
export function normalizeEntry(raw) {
  if (!isObj(raw)) return null;
  const id = str(raw.id, 90), ts = fin(raw.ts), kind = KINDS.includes(raw.kind) ? raw.kind : null;
  if (!id || ts === null || !kind) return null;
  const out = {
    id, ts, kind, by: str(raw.by, 40), byName: str(raw.byName, 60),
    item: {name: str(raw.item?.name, 80) || 'Unnamed', img: safeImg(raw.item?.img)},
    actor: str(raw.actor, 80),
    targets: (Array.isArray(raw.targets) ? raw.targets : []).slice(0, 12).map(t => ({name: str(t?.name, 80) || 'Target', hit: t?.hit === true ? true : t?.hit === false ? false : null})),
    attack: null, save: null, effect: null, cast: null, link: null
  };
  if (isObj(raw.attack)) {
    const rolls = cleanRolls(raw.attack.rolls);
    if (rolls.length) out.attack = {outcome: OUTCOMES.includes(raw.attack.outcome) ? raw.attack.outcome : 'unknown', rolls};
  }
  if (isObj(raw.save)) {
    const dc = fin(raw.save.dc);
    out.save = {dc, abilities: (Array.isArray(raw.save.abilities) ? raw.save.abilities : []).slice(0, 6).map(a => str(a, 30)).filter(Boolean), onSave: ['half', 'none', 'full'].includes(raw.save.onSave) ? raw.save.onSave : ''};
    if (dc === null && !out.save.abilities.length) out.save = null;
  }
  if (isObj(raw.effect)) {
    const total = fin(raw.effect.total);
    if (total !== null) out.effect = {
      kind: raw.effect.kind === 'healing' ? 'healing' : 'damage', total, crit: raw.effect.crit === true,
      parts: (Array.isArray(raw.effect.parts) ? raw.effect.parts : []).slice(0, 8).map(p => ({formula: str(p?.formula, 90), total: fin(p?.total) ?? 0, type: str(p?.type, 40)}))
    };
  }
  if (isObj(raw.cast)) {
    const c = {slot: str(raw.cast.slot, 60), concentration: str(raw.cast.concentration, 100), template: raw.cast.template === true, spell: raw.cast.spell === true,
      costs: (Array.isArray(raw.cast.costs) ? raw.cast.costs : []).slice(0, 6).map(x => str(x, 100)).filter(Boolean)};
    if (c.slot || c.concentration || c.template || c.spell || c.costs.length) out.cast = c;
  }
  // The link to the use this entry belongs to (the usage chat message and the activity); local only, never sent to a GM client.
  if (isObj(raw.link)) { const origin = str(raw.link.origin, 40), activity = str(raw.link.activity, 220); if (origin || activity) out.link = {origin, activity}; }
  return out;
}
/** Stored data -> a clean list, newest first, capped. Anything that is not an array of entries gives an empty list; bad items are skipped. */
export function parseStored(value, max = HISTORY_MAX) {
  if (!Array.isArray(value)) return [];
  const seen = new Set(), out = [];
  for (const raw of value) {
    const e = normalizeEntry(raw);
    if (!e || seen.has(e.id)) continue;
    seen.add(e.id); out.push(e);
  }
  return out.sort((a, b) => b.ts - a.ts).slice(0, max);
}
/** Adds an entry at the top, or replaces the one with the same id in place (a later damage roll updates its card). Never more than `max`. */
export function pushEntry(list, entry, max = HISTORY_MAX) {
  const e = normalizeEntry(entry);
  if (!e) return list;
  const at = list.findIndex(x => x.id === e.id);
  if (at >= 0) { const next = list.slice(); next[at] = e; return next; }
  return [e, ...list].slice(0, max);
}
/** What a non-GM client sends to the GM: the same safe copy, without who it came from (the GM client fills that in from the socket sender). */
export function toPublic(entry) {
  const e = normalizeEntry(entry);
  if (!e) return null;
  const {by, byName, link, ...rest} = e;
  return rest;
}
/**
 * What the GM client does with a received summary. Only a GM client with "Show everyone's rolls to me" on keeps anything, and never from itself; who sent it
 * comes from the socket sender, never from the payload.
 */
export function acceptRemote({payload, sender, self, isGM, enabled}) {
  if (!isGM || enabled !== true || !sender?.id || sender.id === self?.id || sender.isGM === true) return null; // only a player's client sends these
  const e = normalizeEntry({...(isObj(payload) ? payload : {}), by: sender.id, byName: sender.name});
  return e;
}
/**
 * The cast entry (only an entry that a cast made) a later damage or healing roll belongs to: same activity, nothing rolled into it yet, made by this user; the usage chat message id links exactly with no time limit, and
 * the fallback (no message id) only reaches casts from the last 15 minutes (a different message is a different use). Newest first in `list`. Null when no link can be made.
 */
export const LINK_WINDOW_MS = 15 * 60 * 1000;
export function findCastEntry(list, {activity, origin = '', userId = '', now = Date.now(), maxAgeMs = LINK_WINDOW_MS} = {}) {
  if (!activity) return null;
  const mine = list.filter(e => e.cast && e.link?.activity === activity && !e.effect && (!e.by || !userId || e.by === userId));
  if (origin) { const exact = mine.find(e => e.link.origin === origin); if (exact) return exact; } // the exact message link has no time limit
  const recent = mine.filter(e => now - e.ts <= maxAgeMs);
  if (origin) return recent.find(e => !e.link.origin) ?? null;
  return recent[0] ?? null;
}
/** The entries a user sees: the GM with the switch on sees everyone's; otherwise only their own. */
export function visibleEntries(list, {userId, showAll = false} = {}) {
  return showAll ? list : list.filter(e => !e.by || e.by === userId);
}

/* ---------- time ---------- */
export function timeAgo(ts, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 45) return 'Just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} d ago`;
}
const isoTime = ts => { try { return new Date(ts).toISOString(); } catch { return ''; } };
export const clockTime = ts => { try { return new Date(ts).toLocaleString(); } catch { return ''; } };

/* ---------- rendering ---------- */
const OUTCOME = {
  crit: {cls: 'crit', icon: 'fa-burst', text: 'CRITICAL HIT'}, fumble: {cls: 'fumble', icon: 'fa-skull', text: 'NATURAL 1: MISS'}, hit: {cls: 'hit', icon: 'fa-check', text: 'HIT'},
  miss: {cls: 'miss', icon: 'fa-xmark', text: 'MISS'}, mixed: {cls: 'mixed', icon: 'fa-circle-half-stroke', text: 'HITS SOME TARGETS'}, unknown: {cls: 'unknown', icon: 'fa-circle-question', text: 'NO TARGET TO COMPARE'}
};
const ON_SAVE = {half: 'Half damage on a save', none: 'No damage on a save', full: 'Full damage on a save'};
export const castText = c => (c ? [c.slot ? `Cast at ${c.slot}` : c.spell ? 'Cast' : 'Used', c.concentration, ...c.costs, c.template ? 'Template placed' : ''].filter(Boolean).join(' · ') : '');
export const saveText = save => (save ? `Save DC ${save.dc ?? '?'}${save.abilities.length ? ` ${save.abilities.join(' or ')}` : ''}${save.onSave ? ` · ${ON_SAVE[save.onSave]}` : ''}` : '');

function diceHTML(dice) {
  return dice.map(d => (d.kept ? `<span class="agh-die is-kept">${E(d.v)}</span>` : `<span class="agh-die is-dropped"><s>${E(d.v)}</s><span class="ag-sr-only"> (not kept)</span></span>`)).join('');
}
function attackHTML(a, targets) {
  const o = OUTCOME[a.outcome] ?? OUTCOME.unknown;
  const rolls = a.rolls.map(r => `<li class="agh-roll${r.kept ? '' : ' is-other'}">${a.rolls.length > 1 ? `<span class="agp-label">${E(r.label || 'Roll')}${r.kept ? ' (kept)' : ' (not kept)'}</span> ` : ''}<i class="fa-solid fa-dice-d20" aria-hidden="true"></i> ${diceHTML(r.dice)} <span class="agh-total">Total ${E(r.total)}</span></li>`).join('');
  const rows = targets.length ? `<ul class="agh-targets">${targets.map(t => `<li>${E(t.name)}${t.hit === true ? ': Hit' : t.hit === false ? ': Miss' : ''}</li>`).join('')}</ul>` : '';
  return `<p class="agp-banner agp-banner--${o.cls} agh-banner"><i class="fa-solid ${o.icon}" aria-hidden="true"></i> ${E(o.text)}</p><ul class="agh-rolls">${rolls}</ul>${rows}`;
}
function effectHTML(f, hasAttack, targets) {
  const heal = f.kind === 'healing', word = heal ? 'Healing' : 'Damage';
  const parts = f.parts.map(p => `<li>${E(p.formula)}${p.type ? ` ${E(p.type)}` : ''} = ${E(p.total)}</li>`).join('');
  const names = !hasAttack && targets.length ? `<p class="agh-for">${heal ? 'Healing' : 'Targets'}: ${targets.map(t => E(t.name)).join(', ')}</p>` : '';
  return `<div class="agh-effect agh-effect--${heal ? 'heal' : 'damage'}"><p class="agh-effect-total"><i class="fa-solid ${heal ? 'fa-heart-pulse' : 'fa-droplet'}" aria-hidden="true"></i> <span class="agp-label">${word}${f.crit ? ' (critical)' : ''}</span> <span class="agh-big">${E(f.total)}</span></p>${parts ? `<ul class="agh-parts">${parts}</ul>` : ''}${names}</div>`;
}
/** One read-only card. `showWho` adds the player's name (the GM's all-rolls view). */
export function entryHTML(e, {now = Date.now(), showWho = false} = {}) {
  const img = e.item.img ? `<img class="agh-icon" src="${E(e.item.img)}" alt="" width="32" height="32" loading="lazy">` : '<span class="agh-icon agh-icon--fallback" aria-hidden="true"><i class="fa-solid fa-wand-sparkles"></i></span>';
  const who = [e.actor, showWho && e.byName ? `(${e.byName})` : ''].filter(Boolean).join(' ');
  const save = saveText(e.save);
  const cast = castText(e.cast);
  return `<li class="agh-card ag-card agh-card--${E(e.kind)}" data-agh-id="${E(e.id)}"><div class="agh-head">${img}<div class="agh-main"><h3 class="agh-name">${E(e.item.name)}</h3>${who ? `<span class="agh-who">${E(who)}</span>` : ''}</div>`
    + `<time class="agh-time" datetime="${E(isoTime(e.ts))}" title="${E(clockTime(e.ts))}">${E(timeAgo(e.ts, now))}</time></div>`
    + (cast ? `<p class="agh-cast"><i class="fa-solid fa-wand-sparkles" aria-hidden="true"></i> ${E(cast)}</p>` : '')
    + (save ? `<p class="agh-save">${E(save)}</p>` : '')
    + (e.attack ? attackHTML(e.attack, e.targets) : '')
    + (e.effect ? effectHTML(e.effect, Boolean(e.attack), e.targets) : (!e.attack && e.targets.length ? `<p class="agh-for">Targets: ${e.targets.map(t => E(t.name)).join(', ')}</p>` : ''))
    + `</li>`;
}
export function listHTML(entries, opts = {}) {
  if (!entries.length) return `<div class="ag-empty"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i><p class="ag-empty__title">No actions yet</p><p class="ag-empty__text">Casts, attacks, heals and damage spells made in Combat Rolls appear here.</p></div>`;
  return `<ul class="agh-list" aria-label="Recent actions">${entries.map(e => entryHTML(e, opts)).join('')}</ul>`;
}
