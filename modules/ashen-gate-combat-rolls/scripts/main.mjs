/**
 * Ashen Gate | Combat Rolls. The Combat Rolls panel (cast, attack, damage, healing, save-spell damage) and its History, moved out of
 * Ashen Gate | Utilities unchanged. The panel is hook-driven; this file wires the settings, the module socket and the public api.
 * Independent module: it needs only dnd5e; the Dock, Battle Sim and General Manager are optional and feature-detected.
 */
import {ID, VERSION} from './constants.mjs';
import {registerAttackPanelSettings, installAttackPanel, setGrantBridge, setRevealBridge} from './attack-panel.mjs';
import {executeRevealAc, installRevealHooks} from './reveal.mjs';
import {executeConsumeGrant} from './panel-extras.mjs';
import {registerEffectsSettings, setEffectsBridge, installEffectsHooks, executeApplyEffects, requestEffects} from './effects.mjs';
import {openTray} from './effects-tray.mjs';
import {registerSaveEndsSettings, setSaveEndsBridge, installSaveEndsHooks, executeEndRequest} from './save-ends.mjs';
import {END_REQUEST} from './save-ends-core.mjs';
import {REQUEST as APPLY_EFFECTS} from './effects-core.mjs';
import {reopenLast} from './closed-roll.mjs';
import {registerHistorySettings, setHistoryPublisher, receiveRemote, openHistory} from './action-history.mjs';
import {openOptions, optionsClass} from './options.mjs';
import {registerGmWhisperSettings, whisperPlayerRoll} from './gm-whisper.mjs';
import {registerTurnLineSettings, installTurnLineHooks} from './turn-line.mjs';
import {adoptDock} from './ag-dock-register.mjs';
import {createRequestLimiter, socketMessageFits} from './write-guard-core.mjs';
import {DOCK_ENTRIES} from './dock-entries.mjs';
adoptDock(DOCK_ENTRIES); // registers this module's Ashen Gate | Dock entry; does nothing when the Dock is absent

const SOCKET = `module.${ID}`;
const error = e => { console.error(`[${ID}]`, e); globalThis.ui?.notifications?.error?.(e?.message || String(e)); };
const isGM = () => Boolean(game.user?.isGM);

/* ---- Every socket message is addressed (copied from Utilities 0.44.2). Foundry's `recipients` option limits who receives it. Requests go to the
   active GM clients only, a receipt to the requester only. Receivers also check who sent it. ---- */
const activeGmIds = () => [...game.users].filter(u => u.isGM && u.active).map(u => u.id);
/** Sends `msg` to `recipients` only; nothing is sent (and false returned) when there is nobody to send it to. */
function emitTo(msg, recipients) {
  const to = [...new Set([].concat(recipients ?? []))].filter(x => typeof x === 'string' && x);
  if (!to.length || !game.socket?.emit) return false;
  game.socket.emit(SOCKET, msg, {recipients: to});
  return true;
}
/** A message that only a GM may originate (receipts): Foundry must name the sender, and it must be a GM. */
const fromGM = senderId => typeof senderId === 'string' && game.users.get(senderId)?.isGM === true;
/** One active GM client handles each request: the one with the lowest user id. */
function coordinatorIsMe() { return [...game.users].filter(u => u.active && u.isGM).sort((a, b) => a.id.localeCompare(b.id))[0]?.id === game.user.id; }
const pendingRequests = new Map();
function requestGM(type, data, timeout = 15000, {timeoutMessage = 'The GM client did not answer. Nothing was changed.'} = {}) {
  if (!game.socket?.emit) return Promise.reject(Error('The Combat Rolls socket is unavailable.'));
  if (![...game.users].some(u => u.isGM && u.active)) return Promise.reject(Error('A GM must be connected.'));
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pendingRequests.delete(requestId); reject(Error(timeoutMessage)); }, timeout);
    pendingRequests.set(requestId, {resolve, reject, timer});
    emitTo({...data, type, requestId, userId: game.user.id}, activeGmIds());
  });
}
const gmHandlers = {
  /** A player's attack ended a one-time effect (Guiding Bolt) on a creature they do not own; the checks are in verifyConsume. */
  'consume-grant': async (msg, user) => executeConsumeGrant(msg, user),
  /** A player's hit revealed a target's AC (the Auto reveal option); the GM client checks the hit in the attack message and sets the flag on the combat. */
  'reveal-ac': async (msg, user) => executeRevealAc(msg, user),
  /** A player's hit asks the GM to apply the attack's linked effects: ids only; the GM client re-derives the plan and lists it (or applies it when the GM turned on auto-apply). */
  [APPLY_EFFECTS]: async (msg, user) => executeApplyEffects(msg, user),
  /** A player's successful save-ends roll: the GM client re-reads the save message, the effect and the Item, then removes the effect after a confirmation (or at once with auto-apply on). */
  [END_REQUEST]: async (msg, user) => executeEndRequest(msg, user)
};
/* 0.10.2: a GM client answers a few requests per player in a short window and ignores any oversized message, so no client can flood the GM (or,
   through the GM's writes, the server). */
const requestLimiter = createRequestLimiter();
export const resetRequestLimiterForTests = () => requestLimiter.reset();
async function onSocket(msg, senderId) {
  if (!msg || typeof msg !== 'object') return;
  if (!socketMessageFits(msg)) { console.warn(`[${ID}] Ignored an oversized or malformed socket message${typeof senderId === 'string' ? ` from ${senderId}` : ''}.`); return; }
  if (msg.type === 'receipt') {
    const p = fromGM(senderId) && msg.userId === game.user?.id && pendingRequests.get(msg.requestId); if (!p) return;
    pendingRequests.delete(msg.requestId); clearTimeout(p.timer); msg.ok ? p.resolve(msg.message) : p.reject(Error(msg.message || 'The GM client rejected the request.')); return;
  }
  /** A player's finished action summary for a GM's history; kept only by a GM client with the switch on. No receipt: nothing is changed in the world. */
  if (msg.type === 'history-entry') {
    if (isGM() && typeof senderId === 'string' && requestLimiter.allow(`history|${senderId}`)) {
      receiveRemote(msg, senderId);
      // 0.6.0: one GM client (the coordinator) turns the same summary into a one-line whisper to GMs when the world setting is on.
      const sender = game.users.get(senderId);
      if (coordinatorIsMe() && sender) whisperPlayerRoll(msg, {id: sender.id, name: sender.name, isGM: sender.isGM === true});
    }
    return;
  }
  const handler = gmHandlers[msg.type]; if (!handler || !isGM() || !coordinatorIsMe()) return;
  let ok = false, message = '';
  try {
    // Foundry must name the sender (as Cinders requires), and it must be the claimed requester.
    if (typeof senderId !== 'string' || !senderId) throw Error('Request sender unknown.');
    if (!requestLimiter.allow(senderId)) throw Error('Too many requests at once. Wait a few seconds and try again.');
    if (senderId !== msg.userId) throw Error('Request sender mismatch.');
    const user = game.users.get(msg.userId); if (!user?.active) throw Error('Unknown requester.');
    message = await handler(msg, user); ok = true;
  } catch (e) { message = e?.message || String(e); console.warn(`[${ID}] Rejected ${msg.type} from ${msg.userId}: ${message}`); }
  emitTo({type: 'receipt', requestId: msg.requestId, userId: msg.userId, ok, message}, [msg.userId]);
}
export const __socket = {emitTo, activeGmIds, fromGM, requestGM, onSocket: (m, s) => onSocket(m, s)};

Hooks.once('init', () => {
  registerAttackPanelSettings(); registerHistorySettings(); registerEffectsSettings(); registerSaveEndsSettings(); registerGmWhisperSettings(); registerTurnLineSettings();
  // The options are client settings the panel reads; their form is the options window, reached from Configure Settings.
  try {
    game.settings.registerMenu(ID, 'options', {name: 'Combat Rolls options', label: 'Open options…', hint: 'The Combat Rolls panel and history switches. They are yours alone and are remembered on this browser.', icon: 'fa-solid fa-sliders', type: optionsClass(), restricted: false});
  } catch (e) { console.warn(`[${ID}] Could not register the options menu.`, e); }
});

Hooks.once('ready', () => {
  // The Combat Rolls panel; fail-soft, logs one warning and leaves dnd5e's dialogs alone if dnd5e lacks what it needs.
  try { setGrantBridge(data => requestGM('consume-grant', data)); setRevealBridge(data => requestGM('reveal-ac', data)); installRevealHooks(); setHistoryPublisher((entry, gmIds) => emitTo({type: 'history-entry', entry}, gmIds)); installAttackPanel(); }
  catch (e) { console.warn(`[${ID}] Could not set up the Combat Rolls panel; dnd5e's own roll dialogs are used.`, e); }
  try { setEffectsBridge({requestGM, isCoordinator: coordinatorIsMe, openTray, warn: m => console.warn(`[${ID}] ${m}`)}); installEffectsHooks(); setSaveEndsBridge({requestGM, warn: m => console.warn(`[${ID}] ${m}`)}); installSaveEndsHooks(); }
  catch (e) { console.warn(`[${ID}] Could not set up Effects to apply.`, e); }
  try { installTurnLineHooks({isCoordinator: coordinatorIsMe, warn: m => console.warn(`[${ID}] ${m}`)}); }
  catch (e) { console.warn(`[${ID}] Could not set up the GM turn line.`, e); }
  const m = game.modules.get(ID);
  // No Player Access contract: the panel has no launcher window to gate. It is hook-driven and History is each client's own.
  m.api = {version: VERSION, contract: 'ag-combat-rolls/0.1', open: openHistory, openHistory, reopenLast, openOptions, requestEffects, openEffects: openTray};
  game.socket?.on?.(SOCKET, (msg, senderId) => { void onSocket(msg, senderId).catch(error); });
  console.info(`${ID} ${VERSION} initialized.`);
});
