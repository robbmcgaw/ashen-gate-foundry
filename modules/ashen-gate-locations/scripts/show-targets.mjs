/**
 * 0.55.0 "Show to players" for Things and People, the same one-click action Places has (show.mjs): the GM opens a card in the Codex window of the players
 * they choose (everyone who may see it, or chosen players, including one player). It reuses the module socket and writes nothing itself: the caller
 * (api.things.show / api.people.show) reveals what needs revealing first, and every GM-only check lives there.
 *
 * Wire messages carry only the opaque Thing key (never a THING id, name or content) or the person's id (which a player already holds in their own list):
 *   {type: 'show-thing',  ref: <thing key>, userId: <sender>}
 *   {type: 'show-person', ref: <person id>,  userId: <sender>}
 * sent with {recipients: [user ids]}. Both ends check (a client can emit by hand):
 *  - sender: only a GM sends; recipients are limited to connected users who may read that tab (Player Access and the tab's switch, or a Test player) and,
 *    for a Thing, are in its audience; offline, outside-the-audience and blocked users are reported, never sent to;
 *  - receiver: the server-supplied sender id belongs to an active GM, the ref looks right, this client may read the tab, and the module's own player view
 *    (the same one the tab draws) returns that card; otherwise nothing opens and nothing is shown. A repeat within a second is ignored.
 */
import {PIN_KEY} from './model.mjs';
import {SOCKET} from './party-notes.mjs';
import {inThingAudience} from './things.mjs';

export const SHOW_THING = 'show-thing';
export const SHOW_PERSON = 'show-person';
export const SHOW_TYPES = Object.freeze([SHOW_THING, SHOW_PERSON]);
export const RATE_MS = 1000;
const PERSON_REF = /^[A-Za-z0-9_.-]{1,100}$/;

/**
 * deps: {users (iterable, with get(id)), currentUser(), socket?: {emit}, mayOpen(user, kind) -> boolean (kind 'thing' | 'person'; called for the receiver and, on the
 *        sender, for each target), getView(kind, ref) -> view | null | Promise (the player view API; may throw), autoOpen(), open(kind, ref) -> Promise<boolean>,
 *        notify(text), now?(), wait?(ms)}
 */
export function createTargetShow(deps) {
  const now = deps.now ?? Date.now;
  const wait = deps.wait ?? (ms => new Promise(r => setTimeout(r, ms)));
  const last = new Map();
  const allUsers = () => [...deps.users].filter(u => u?.id);

  /**
   * Who a show reaches: {to: [user ids], offline: [ids], outside: [ids] (not in the audience), blocked: [ids] (the tab is off for them), skipped: [ids] (not a player)}.
   * mode 'everyone': every connected user who may see it (other GMs included, as Places does). mode 'selected': the chosen user ids only.
   */
  function plan(kind, {mode = 'everyone', userIds = [], audience = null} = {}) {
    const me = deps.currentUser();
    if (!me?.isGM) throw new Error('Only the GM can show a card to players.');
    const byId = new Map(allUsers().map(u => [u.id, u]));
    let pool;
    if (mode === 'selected') {
      const ids = [...new Set((Array.isArray(userIds) ? userIds : []).filter(x => typeof x === 'string'))].slice(0, 100);
      if (!ids.length) throw new Error('Choose at least one player.');
      pool = ids.map(id => byId.get(id) ?? {id, unknown: true});
    } else pool = allUsers().filter(u => u.id !== me.id);
    const out = {to: [], offline: [], outside: [], blocked: [], skipped: []};
    for (const u of pool) {
      if (u.unknown || u.id === me.id || (mode === 'selected' && u.isGM)) { out.skipped.push(u.id); continue; }
      if (!u.active) { out.offline.push(u.id); continue; }
      if (!u.isGM && audience && !audience(u)) { out.outside.push(u.id); continue; }
      if (!u.isGM && !deps.mayOpen(u, kind)) { out.blocked.push(u.id); continue; }
      out.to.push(u.id);
    }
    return out;
  }
  function emit(type, ref, to) {
    const me = deps.currentUser();
    if (to.length) {
      if (!deps.socket?.emit) throw new Error('The Codex socket is unavailable.');
      deps.socket.emit(SOCKET, {type, ref, userId: me.id}, {recipients: to});
    }
  }
  const summary = (p, to) => ({sent: to.filter(id => !byIsGm(id)).length, recipients: to.length, offline: p.offline, outside: p.outside, blocked: p.blocked, skipped: p.skipped});
  const byIsGm = id => !!allUsers().find(u => u.id === id)?.isGM;

  /** GM: shows a Thing (record with key, state, audience). Hidden Things are refused here (api.things.show reveals first). */
  function sendThing(thing, {mode = 'everyone', userIds = []} = {}) {
    if (!thing || thing.state === 'hidden' || !thing.published || !PIN_KEY.test(thing.key ?? '')) throw new Error('This thing is hidden. Reveal it before showing it.');
    const p = plan('thing', {mode, userIds, audience: u => inThingAudience(thing, u.id)});
    emit(SHOW_THING, thing.key, p.to);
    return summary(p, p.to);
  }
  /** GM: opens a person the caller has just revealed on the screens of `userIds` (players with Player Access and People on, connected). */
  function sendPerson(id, userIds = []) {
    if (typeof id !== 'string' || !PERSON_REF.test(id)) throw new Error('No person found with that reference.');
    if (!deps.currentUser()?.isGM) throw new Error('Only the GM can show a card to players.');
    if (!userIds.length) return {sent: 0, recipients: 0, offline: [], outside: [], blocked: [], skipped: []};
    const p = plan('person', {mode: 'selected', userIds, audience: null});
    emit(SHOW_PERSON, id, p.to);
    return summary(p, p.to);
  }

  /** Every client: handles a show message. Returns true when the message was ours. Never throws to the caller for a refusal. */
  async function onSocket(msg, senderId) {
    if (!msg || typeof msg !== 'object' || !SHOW_TYPES.includes(msg.type)) return false;
    const kind = msg.type === SHOW_THING ? 'thing' : 'person';
    const me = deps.currentUser();
    const sender = typeof senderId === 'string' ? deps.users.get(senderId) : null;
    if (!sender?.isGM || !sender.active) return true;                     // players cannot broadcast
    if (msg.userId !== undefined && msg.userId !== senderId) return true;
    if (!me || me.id === senderId) return true;
    if (typeof msg.ref !== 'string' || !(kind === 'thing' ? PIN_KEY.test(msg.ref) : PERSON_REF.test(msg.ref))) return true;
    if (!me.isGM && !deps.mayOpen(me, kind)) return true;
    const t = now(), k = `${kind}:${msg.ref}`;
    if (t - (last.get(k) ?? -Infinity) < RATE_MS) return true;
    last.set(k, t);
    let view = null;
    for (let i = 0; i < 2 && !view; i++) {
      try { view = await deps.getView(kind, msg.ref); } catch { view = null; }
      if (!view && i === 0) await wait(600);                              // the player copy may still be arriving
    }
    if (!view) return true;                                               // not visible to this user: open nothing, say nothing
    const name = view.name ?? '';
    if (deps.autoOpen()) {
      let opened = false;
      try { opened = await deps.open(kind, msg.ref); } catch { opened = false; }
      if (!opened && name) deps.notify(`The GM is showing ${name}.`);
    } else if (name) deps.notify(`The GM is showing ${name}.`);
    return true;
  }
  return {plan, sendThing, sendPerson, onSocket};
}

