/**
 * Module socket for Downtime. A player's client cannot write world settings, so a player's request goes to the primary GM's
 * client, which re-checks everything (the sender Foundry names, Player Access, ownership, the rules) and writes. Receipts go
 * back to that player only; the GM's one-way messages (a result is ready) go to the named users only.
 * No Foundry globals. deps: {users (iterable of {id, isGM, active}, with get(id)), currentUser(), isPrimaryGM(), socket: {emit, on?},
 *   handle(action, user, payload) -> Promise<data>, onPush(kind, payload), timeout?, randomId?()}
 */
import {SOCKET} from './constants.mjs';

const ids = list => [...new Set([].concat(list ?? []))].filter(id => typeof id === 'string' && id);
export const activeGmIds = users => [...(users ?? [])].filter(u => u?.id && u.isGM && u.active).map(u => u.id);
function emitTo(socket, msg, recipients) {
  const to = ids(recipients);
  if (!to.length || typeof socket?.emit !== 'function') return false;
  socket.emit(SOCKET, msg, {recipients: to});
  return true;
}

export function createChannel(deps) {
  const pending = new Map();
  const randomId = deps.randomId ?? (() => globalThis.crypto.randomUUID());
  const senderIsGM = senderId => typeof senderId === 'string' && deps.users.get?.(senderId)?.isGM === true;

  /** A player's client: ask the primary GM's client to do `action`. Rejects with a plain message. */
  function ask(action, payload) {
    const me = deps.currentUser();
    if (!me?.id || me.isGM) return Promise.reject(new Error('Only players send requests to the GM.'));
    const gms = activeGmIds(deps.users);
    if (!gms.length) return Promise.reject(new Error('No GM is connected, so this cannot be sent. Nothing was changed.'));
    const requestId = randomId();
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => { pending.delete(requestId); fail(new Error('The GM client did not answer. Nothing was changed.')); }, deps.timeout ?? 15000);
      pending.set(requestId, {ok, fail, timer});
      if (!emitTo(deps.socket, {type: 'ask', requestId, action, payload, userId: me.id}, gms)) { pending.delete(requestId); clearTimeout(timer); fail(new Error('No GM is connected, so this cannot be sent. Nothing was changed.')); }
    });
  }

  /** The GM's client: send a one-way message to some users (never to other players). */
  const push = (kind, payload, recipients) => emitTo(deps.socket, {type: 'push', kind, payload}, recipients);

  async function onSocket(msg, senderId) {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'receipt') {
      const p = senderIsGM(senderId) && msg.userId === deps.currentUser()?.id && pending.get(msg.requestId);
      if (!p) return;
      pending.delete(msg.requestId); clearTimeout(p.timer);
      return msg.ok ? p.ok(msg.data) : p.fail(new Error(msg.message || 'The GM client refused the request.'));
    }
    if (msg.type === 'push') {
      if (senderIsGM(senderId)) deps.onPush?.(msg.kind, msg.payload);
      return;
    }
    if (msg.type !== 'ask' || !deps.currentUser()?.isGM || !deps.isPrimaryGM()) return;
    let ok = false, message = '', data = null;
    try {
      if (typeof senderId !== 'string' || senderId !== msg.userId) throw new Error('Request sender mismatch.');
      const user = deps.users.get(msg.userId);
      if (!user || user.isGM) throw new Error('Unknown requester.');
      data = (await deps.handle(msg.action, {id: user.id, isGM: false, name: user.name}, msg.payload)) ?? null;
      ok = true;
    } catch (e) { message = e?.message || String(e); }
    emitTo(deps.socket, {type: 'receipt', requestId: msg.requestId, userId: msg.userId, ok, message, data}, [msg.userId]);
  }
  return {ask, push, onSocket};
}
