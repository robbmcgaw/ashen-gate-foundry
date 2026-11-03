/**
 * 0.55.2: every module socket message is addressed. Foundry's `recipients` option limits who receives a message, so a request goes to the
 * active GM clients only and a receipt to the requester only; other players' clients never see it. Receivers also check who sent it.
 * No Foundry globals: `users` is the world's user collection (iterable, with get(id)), `socket` is {emit}.
 */

/** Ids of the connected GM users. */
export const activeGmIds = users => [...(users ?? [])].filter(u => u?.id && u.isGM && u.active).map(u => u.id);

/** Sends `msg` to `recipients` (user ids) only. Sends nothing, and returns false, when there is nobody to send it to or no socket. */
export function emitTo(socket, event, msg, recipients) {
  const to = [...new Set([].concat(recipients ?? []))].filter(id => typeof id === 'string' && id);
  if (!to.length || typeof socket?.emit !== 'function') return false;
  socket.emit(event, msg, {recipients: to});
  return true;
}

/** True when Foundry named the sender and that user is a GM (only a GM client sends receipts). */
export const senderIsGM = (users, senderId) => typeof senderId === 'string' && users?.get?.(senderId)?.isGM === true;

/** True when Foundry named the sender and it is the user the message claims to come from (requests). */
export const senderIs = (senderId, claimedId) => typeof senderId === 'string' && senderId === claimedId;
