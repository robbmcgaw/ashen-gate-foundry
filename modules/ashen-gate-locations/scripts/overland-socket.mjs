/**
 * Travel requests over the module socket (0.39.0). A player's client cannot write the world setting, so declare() asks the primary GM's
 * client, which re-checks everything (sender, Travel for players, one request per user) and writes. The receipt carries only ok / a message.
 * deps: {users (iterable with get(id)), currentUser(), isPrimaryGM(), service (createOverland), socket: {emit}, timeout?, randomId?(), now?() -> ms}
 *
 * F15: a request carries its id, the time it was sent (`sentAt`, deps.now(): the server-synced clock in Foundry) and the player's timeout (`ttl`).
 * The GM's client applies it only while the player is still waiting: it refuses a request that arrives too late, re-checks the deadline right
 * before it writes, and ignores an id it has already handled. So when the player's client gives up with "Nothing was changed", nothing was.
 * A message from an older client (no `sentAt`) is handled as before.
 */
import {SOCKET} from './party-notes.mjs';
import {activeGmIds, emitTo, senderIsGM, senderIs} from './socket-send.mjs';

export const TIMEOUT = 15000;
/** The GM's client stops accepting this long before the player's timeout, so its write lands while the player still waits. */
export const marginOf = ttl => Math.min(2000, Math.floor(ttl / 5));
const TTL_MAX = 60000, SEEN_MAX = 200;
export const TOO_LATE = 'The request reached the GM too late. Nothing was changed; ask again.';

/** When the GM's client must have written a request by (ms on deps.now()'s clock), or null for a message without a send time. */
export function deadlineOf(msg) {
  if (!Number.isFinite(msg?.sentAt)) return null;
  const ttl = Math.min(TTL_MAX, Math.max(0, Number.isFinite(msg.ttl) ? msg.ttl : TIMEOUT));
  return msg.sentAt + ttl - marginOf(ttl);
}

export function createTravelChannel(deps) {
  const pending = new Map(), seen = new Set();
  const now = () => { try { return Number(deps.now?.() ?? Date.now()); } catch { return Date.now(); } };
  /** A player's client: ask the GM's client to add a waiting request. F11: `opts.target` is the Scout's opaque "Looking for" key. Rejects with a plain message. */
  const send = (action, opts = {}) => ask({type: 'travel-declare', action, ...(typeof opts?.target === 'string' && opts.target ? {target: opts.target} : {})}, 'Only players can ask for an action.');
  /** 0.49.0, the Pathfinder's client: propose the day's destination (a LOC id) for the GM to confirm. */
  const propose = locId => ask({type: 'travel-propose', locId}, 'Only players can propose a destination.');
  function ask(payload, notPlayer) {
    const me = deps.currentUser();
    if (!me?.id || me.isGM) return Promise.reject(new Error(notPlayer));
    const gms = activeGmIds(deps.users);
    if (!gms.length) return Promise.reject(new Error('No GM is connected, so the request cannot be sent.'));
    if (!deps.socket?.emit) return Promise.reject(new Error('The Locations socket is unavailable.'));
    const requestId = deps.randomId?.() ?? globalThis.crypto.randomUUID();
    const ttl = deps.timeout ?? TIMEOUT;
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => { pending.delete(requestId); fail(new Error('The GM client did not answer. Nothing was changed.')); }, ttl);
      pending.set(requestId, {ok, fail, timer});
      // 0.55.2: to the connected GM clients only.
      if (!emitTo(deps.socket, SOCKET, {...payload, requestId, userId: me.id, sentAt: now(), ttl}, gms)) { pending.delete(requestId); clearTimeout(timer); fail(new Error('No GM is connected, so the request cannot be sent.')); }
    });
  }
  /** Every client: receipts for its own requests. The primary GM's client: requests. */
  async function onSocket(msg, senderId) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'travel-receipt') {
      const p = senderIsGM(deps.users, senderId) && msg.userId === deps.currentUser()?.id && pending.get(msg.requestId);
      if (!p) return;
      pending.delete(msg.requestId); clearTimeout(p.timer);
      return msg.ok ? p.ok() : p.fail(new Error(msg.message || 'The GM client refused the request.'));
    }
    if ((msg.type !== 'travel-declare' && msg.type !== 'travel-propose') || !deps.currentUser()?.isGM || !deps.isPrimaryGM()) return;
    // F15: one answer per request id. A repeated message (a replay, or the same request delivered twice) changes nothing and gets no second receipt.
    // Only a message whose sender Foundry vouches for is remembered, so nobody can use up another player's ids.
    const rid = typeof msg.requestId === 'string' ? msg.requestId.slice(0, 64) : '';
    if (rid && senderIs(senderId, msg.userId)) {
      if (seen.has(`${msg.userId}:${rid}`)) return;
      seen.add(`${msg.userId}:${rid}`); if (seen.size > SEEN_MAX) seen.delete(seen.values().next().value);
    }
    let ok = false, message = '';
    try {
      if (!senderIs(senderId, msg.userId)) throw new Error('Request sender mismatch.');
      const user = deps.users.get(msg.userId);
      if (!user?.active || user.isGM) throw new Error('Unknown requester.');
      const deadline = deadlineOf(msg);
      if (deadline !== null && now() > deadline) throw new Error(TOO_LATE);
      const who = {id: user.id, name: user.name, isGM: user.isGM === true};
      // The service re-checks the deadline right before it writes (it may have waited behind other Travel writes).
      const opts = {requestId: rid, ...(deadline !== null ? {deadline, now} : {})};
      if (msg.type === 'travel-propose') await deps.service.receivePropose(who, msg.locId, opts);
      else await deps.service.receiveDeclare(who, msg.action, {...opts, ...(typeof msg.target === 'string' ? {target: msg.target} : {})});
      ok = true;
    } catch (e) {
      message = e?.message || String(e);
      console.warn(`${SOCKET} | refused Travel request from ${msg.userId}: ${message}`);
    }
    // 0.55.2: the receipt goes to the requester only.
    emitTo(deps.socket, SOCKET, {type: 'travel-receipt', requestId: msg.requestId, userId: msg.userId, ok, message}, [msg.userId]);
  }
  return {send, propose, onSocket};
}
