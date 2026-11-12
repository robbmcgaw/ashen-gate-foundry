/** A fake table for the service: one GM client and player clients sharing one set of world settings and one socket bus. Synthetic [TEST] data only. */
import {createService} from '../scripts/service.mjs';
import {createChannel} from '../scripts/channel.mjs';

class Users extends Map { [Symbol.iterator]() { return this.values(); } }
export const gmUser = {id: 'gm1', isGM: true, active: true, name: '[TEST] GM'};
export const userP1 = {id: 'p1', isGM: false, active: true, name: '[TEST] Player One'};
export const userP2 = {id: 'p2', isGM: false, active: true, name: '[TEST] Player Two'};
export const gmUser2 = {id: 'gm2', isGM: true, active: true, name: '[TEST] Second GM'};
export const ACTORS = {
  A1: {id: 'A1', name: '[TEST] Mira', img: 'm.webp', type: 'character', owners: ['p1']},
  A2: {id: 'A2', name: '[TEST] Bram', img: 'b.webp', type: 'character', owners: ['p2']},
  A3: {id: 'A3', name: '[TEST] Pip', img: 'p.webp', type: 'character', owners: ['p1']},
};

/**
 * secondGM: a second, non-primary GM client (gm2). A user whose `active` is false gets no socket messages, like Foundry.
 * wallet(user): the read-only wallet each client gets (the affordability hint), or none.
 */
export function makeTable({access = true, testPlayers = [], gifts = null, sources = null, secondGM = false, wallet = null} = {}) {
  const settings = {state: {}, library: {}, config: {}};
  const users = new Users([gmUser, userP1, userP2, ...(secondGM ? [gmUser2] : [])].map(u => [u.id, {...u}]));
  const chat = [];
  const clients = new Map();
  let clock = 1000;
  function client(user) {
    const pushes = [];
    // Foundry names the sender; receipts and pushes come from the GM, asks from the player.
    const socket = {emit(event, msg, {recipients} = {}) {
      void Promise.resolve().then(async () => { for (const id of recipients ?? []) if (users.get(id)?.active !== false) await clients.get(id)?.channel.onSocket(structuredClone(msg), user.id); });
    }};
    const isPrimaryGM = () => user.isGM && user.id === [...users].find(u => u.isGM && u.active)?.id;
    const channel = createChannel({users, currentUser: () => user, isPrimaryGM, socket, handle: (action, who, payload) => c.service.perform(action, who, payload), onPush: (kind, payload) => pushes.push({kind, payload}), timeout: 200, randomId: (() => { let n = 0; return () => `${user.id}-${++n}`; })()});
    const service = createService({
      user: () => user, now: () => ++clock, isPrimaryGM, primaryGMName: () => [...users].find(u => u.isGM && u.active)?.name ?? null,
      settings: {get: key => settings[key], set: async (key, value) => { settings[key] = structuredClone(value); }},
      actorInfo: id => (ACTORS[id] ? {name: ACTORS[id].name, img: ACTORS[id].img} : null),
      isOwner: (userId, actorId) => userId === 'gm1' || (ACTORS[actorId]?.owners ?? []).includes(userId),
      playerIds: () => ['p1', 'p2'],
      ownerIds: actorId => ACTORS[actorId]?.owners ?? [],
      candidates: () => Object.values(ACTORS).map(a => ({id: a.id, name: a.name, img: a.img})),
      playerAccessFor: userId => (userId === 'gm1' ? true : access || testPlayers.includes(userId)),
      gifts: user.isGM ? gifts : null,
      ...(sources ? {sources} : {}),
      ...(wallet ? {wallet: wallet(user)} : {}),
      onRequest: info => c.notices.push(info),
      channel, postChat: async (html, alias, opts = {}) => { chat.push({html, alias, by: user.id, whisper: opts.whisper ?? null}); },
    });
    const c = {user, channel, service, pushes, notices: []};
    clients.set(user.id, c);
    return c;
  }
  const out = {settings, users, chat, gm: client(users.get('gm1')), p1: client(users.get('p1')), p2: client(users.get('p2')), clients};
  if (secondGM) out.gm2 = client(users.get('gm2'));
  return out;
}

/** GM sets up and presents a downtime with the starter activities, for Mira and Bram. */
export async function presented(t, over = {}) {
  await t.gm.service.seedLibrary();
  await t.gm.service.saveConfig({intervals: {long: 7}}); // the suites below use a 7-slot Long period
  await t.gm.service.createPeriod({type: 'long', activities: ['DT-ACT-CRAFTING', 'DT-ACT-RESEARCH', 'DT-ACT-SCRIBING', 'DT-ACT-WORKING'], participants: ['A1', 'A2'], ...over});
  await t.gm.service.presentPeriod();
  return t;
}
