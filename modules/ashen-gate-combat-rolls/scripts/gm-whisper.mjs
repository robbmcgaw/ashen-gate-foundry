/* ---- 0.6.0 GM whisper for player rolls (Foundry half). ----
   Runs on the coordinating GM client only (main.mjs decides). The player's client sends nothing new: this reads the History summary it already sends to
   GM clients. The whisper is created by the GM client, so the player never sees a message about it. A GM's own rolls are never sent, so never whispered. */
import {guardedWrite} from './write-guard.mjs';
import {ID, escapeHTML} from './constants.mjs';
import {normalizeEntry} from './action-history-core.mjs';
import {GM_WHISPER, WHISPER_DELAY, whisperPlan, whisperHTML, allowLine} from './gm-whisper-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
const state = new Map(); // `${senderId}|${entryId}` -> {posted, timer, entry, byName}
const times = new Map(); // senderId -> [ms]
export const resetGmWhisperForTests = () => { for (const v of state.values()) clearTimeout(v.timer); state.clear(); times.clear(); };
export const gmWhisperOn = () => safe(() => game.settings.get(ID, GM_WHISPER) !== false, true);

export function registerGmWhisperSettings() {
  game.settings.register(ID, GM_WHISPER, {name: 'Combat Rolls: GM whisper for player rolls', scope: 'world', config: false, type: Boolean, default: true});
}
const gmIds = () => safe(() => [...game.users].filter(u => u.isGM).map(u => u.id), []);

async function post(key) {
  const slot = state.get(key); if (!slot) return;
  slot.timer = null;
  if (!gmWhisperOn()) return;
  const plan = whisperPlan(slot.entry, {byName: slot.byName, posted: slot.posted});
  if (!plan.line) return;
  const sender = key.split('|')[0], list = times.get(sender) ?? []; times.set(sender, list);
  if (!allowLine(list, Date.now())) return;
  slot.posted = plan.posted;
  const whisper = gmIds(); if (!whisper.length) return;
  try { await guardedWrite('GM whisper', () => ChatMessage.create({content: whisperHTML(plan.line, escapeHTML), whisper, flags: {[ID]: {gmWhisper: true}}})); }
  catch (e) { try { console.warn(`[${ID}] The GM whisper could not be posted.`, e); } catch { /* no console */ } }
}
/**
 * A player's finished-action summary reached this GM client. Returns true when it was accepted for a whisper. `sender` is {id, name, isGM} from the socket,
 * never from the payload; a GM sender, an unknown sender, a bad summary and a switched-off setting give false and nothing happens.
 */
export function whisperPlayerRoll(msg, sender, {delay = WHISPER_DELAY} = {}) {
  try {
    if (!gmWhisperOn() || !sender?.id || sender.isGM === true || safe(() => game.user?.isGM, false) !== true) return false;
    const entry = normalizeEntry({...(msg && typeof msg.entry === 'object' ? msg.entry : {}), by: sender.id, byName: sender.name});
    if (!entry || (!entry.attack && !entry.effect)) return false;
    const key = `${sender.id}|${entry.id}`, slot = state.get(key) ?? {posted: null};
    clearTimeout(slot.timer);
    Object.assign(slot, {entry, byName: sender.name ?? ''});
    slot.timer = setTimeout(() => { void post(key); }, delay); slot.timer?.unref?.();
    state.set(key, slot);
    if (state.size > 60) { const oldest = state.keys().next().value; clearTimeout(state.get(oldest)?.timer); state.delete(oldest); }
    return true;
  } catch (e) { safe(() => console.warn(`[${ID}] A player roll could not be whispered.`, e), null); return false; }
}
