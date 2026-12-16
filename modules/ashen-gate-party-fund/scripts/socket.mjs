/**
 * The module socket: every message is addressed (Foundry's `recipients` option), requests go to the active GM clients only,
 * a receipt to the requester only, a vote request to the voters, a vote to the GM clients, and receivers check who sent it.
 * Also the party consent vote (taking coins out of the purse) and its prompt window.
 */
import {ID, recordVote, pollOutcome, escapeHTML as E} from './core.mjs';
import {button, guardKeys} from './ui-parts.mjs';
import {windowSize} from './ag-html.mjs';

export const SOCKET = `module.${ID}`;
const warn = (...a) => console.warn(`[${ID}]`, ...a);

export const activeGmIds = () => [...game.users].filter(u => u.isGM && u.active).map(u => u.id);
/** Sends `msg` to `recipients` only; nothing is sent (and false returned) when there is nobody to send it to. */
export function emitTo(msg, recipients) {
  const to = [...new Set([].concat(recipients ?? []))].filter(x => typeof x === 'string' && x);
  if (!to.length || !game.socket?.emit) return false;
  game.socket.emit(SOCKET, msg, {recipients: to});
  return true;
}
/** A message that only a GM may originate (receipts, vote requests, shop pings): when Foundry names the sender, it must be a GM. */
export const fromGM = senderId => typeof senderId !== 'string' || game.users.get(senderId)?.isGM === true;
export const isGM = () => Boolean(game.user?.isGM);
/**
 * The one GM client that answers requests: Foundry's `game.users.activeGM` (a full GM before an Assistant GM, then by id), the same
 * client Downtime and the Profession Ledger use, so every purse write lands in one queue. When Foundry doesn't offer it, the same rule.
 */
export const primaryGM = () => {
  const users = game.users;
  if (users?.activeGM !== undefined) return users.activeGM ?? null;
  return [...(users ?? [])].filter(u => u.active && u.isGM).sort((a, b) => (Number(b.role) || 0) - (Number(a.role) || 0) || a.id.localeCompare(b.id))[0] ?? null;
};
export function coordinatorIsMe() { const gm = primaryGM(); return Boolean(gm && game.user && (gm.isSelf === true || gm.id === game.user.id)); }

export const pendingRequests = new Map();
/** The GM client may still finish after the player stops waiting, so a timeout never claims nothing happened. */
export const REQUEST_SLOW = 'The GM client did not answer in time, so the result is not known yet: it may still go through. Check the purse, the stash and History before you try again.';
export function requestGM(type, data, timeout = 15000, {timeoutMessage = REQUEST_SLOW} = {}) {
  if (!game.socket?.emit) return Promise.reject(Error('The Party Fund socket is unavailable.'));
  if (![...game.users].some(u => u.isGM && u.active)) return Promise.reject(Error('A GM must be connected.'));
  const requestId = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pendingRequests.delete(requestId); reject(Error(timeoutMessage)); }, timeout);
    pendingRequests.set(requestId, {resolve, reject, timer});
    emitTo({...data, type, requestId, userId: game.user.id}, activeGmIds());
  });
}

/** Live socket tables: a handler is added here when the module starts (and not at all while it is dormant), so an inactive module answers nothing. */
export const gmHandlers = {}, pollHandlers = {};
export async function onSocket(msg, senderId) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'receipt') {
    const p = fromGM(senderId) && msg.userId === game.user?.id && pendingRequests.get(msg.requestId);
    if (!p) return;
    pendingRequests.delete(msg.requestId); clearTimeout(p.timer);
    msg.ok ? p.resolve(msg.message) : p.reject(Error(msg.message || 'The GM client rejected the request.'));
    return;
  }
  if (pollHandlers[msg.type]) { pollHandlers[msg.type](msg, senderId); return; }
  const handler = gmHandlers[msg.type];
  if (!handler || !isGM() || !coordinatorIsMe()) return;
  let ok = false, message = '';
  try {
    // When Foundry supplies the sender's id, it must match the claimed requester.
    if (typeof senderId === 'string' && senderId !== msg.userId) throw Error('Request sender mismatch.');
    const user = game.users.get(msg.userId);
    if (!user?.active) throw Error('Unknown requester.');
    message = await handler(msg, user);
    ok = true;
  } catch (e) { message = e?.message || String(e); warn(`Rejected ${msg.type} from ${msg.userId}: ${message}`); }
  emitTo({type: 'receipt', requestId: msg.requestId, userId: msg.userId, ok, message}, [msg.userId]);
}

/* ---- The party vote. Asks the party; resolves 'approved', 'denied' or 'expired'. Any deny, or the deadline, cancels. ---- */
const polls = new Map();
export function runConsent(poll, info) {
  const now = pollOutcome(poll);
  if (now !== 'pending') return Promise.resolve(now);
  return new Promise(resolve => {
    let timer = null;
    const settle = outcome => {
      if (!polls.has(poll.id)) return;
      polls.delete(poll.id); clearTimeout(timer);
      emitTo({type: 'vote-closed', pollId: poll.id, outcome}, poll.voters);
      resolve(outcome);
    };
    timer = setTimeout(() => settle('expired'), Math.max(0, poll.expiresAt - Date.now()));
    polls.set(poll.id, {poll, settle});
    emitTo({type: 'vote-request', pollId: poll.id, voters: poll.voters, expiresAt: poll.expiresAt, ...info}, poll.voters);
  });
}
export function receiveVote(msg, senderId) {
  const entry = polls.get(msg.pollId);
  if (!entry) return;
  try {
    if (typeof senderId === 'string' && senderId !== msg.userId) throw Error('Vote sender mismatch.');
    recordVote(entry.poll, {userId: msg.userId, vote: msg.vote});
    const outcome = pollOutcome(entry.poll);
    if (outcome !== 'pending') entry.settle(outcome);
  } catch (e) { warn(`Ignored vote from ${msg.userId}: ${e.message}`); }
}
/** The prompt's title and buttons name what is being approved: coins out of the purse, or an item out of the stash. */
export const votePromptText = request => (request?.purpose === 'items'
  ? {title: 'Stash: approve take-out?', deny: 'Deny take-out', allow: 'Allow take-out'}
  : {title: 'Party purse: approve take-out?', deny: 'Deny take-out', allow: 'Allow take-out'});
const contentsNote = n => (Number(n) > 0 ? ` (with ${n} ${Number(n) === 1 ? 'item' : 'items'} inside)` : '');
const secondsLeft = r => Math.max(0, Math.round((Number(r.expiresAt) - Date.now()) / 1000));

const votePrompts = new Map();
let PromptClass = null;
/** The prompt window class, made on first use so this file loads without Foundry. */
function promptClass() {
  if (PromptClass) return PromptClass;
  const {ApplicationV2} = foundry.applications.api;
  PromptClass = class VotePrompt extends ApplicationV2 {
    static DEFAULT_OPTIONS = {classes: ['ag-app', 'ag-party-fund', 'agpf-vote-app'], window: {title: 'Party purse: approve take-out?', minimizable: false}, position: {width: 380, height: 'auto'}};
    constructor(request) {
      super({id: `${ID}-vote-${request.pollId}`, window: {title: votePromptText(request).title}, position: windowSize(VotePrompt.DEFAULT_OPTIONS.position)});
      this.request = request;
    }
    async _renderHTML() {
      const r = this.request, t = votePromptText(r), secs = `<span data-vote-seconds>${E(secondsLeft(r))}</span>`;
      const items = r.purpose === 'items';
      const ask = `<p><strong>${E(r.requester)}</strong> wants to take <strong>${E(r.item)}</strong>${items && Number(r.quantity) > 1 ? ` (×${E(r.quantity)})` : ''}${items ? E(contentsNote(r.contents)) : ''} from the ${items ? 'stash' : 'party purse'} for <strong>${E(r.actor)}</strong>.</p><p class="agpf-note" aria-live="off">If anyone denies, or not everyone answers in ${secs} seconds, the ${items ? 'item stays in the stash' : 'coins stay in the purse'}.</p>`;
      return `<div class="agpf-vote">${ask}<div class="agpf-vote-actions">${button('vote-deny', t.deny)}${button('vote-accept', t.allow, {kind: 'primary'})}</div></div>`;
    }
    _replaceHTML(html, content) {
      content.innerHTML = html; guardKeys(content);
      for (const b of content.querySelectorAll('[data-action^="vote-"]')) b.addEventListener('click', () => { this.answer(b.dataset.action === 'vote-accept' ? 'accept' : 'deny'); });
      // The countdown ticks in place (no re-render, so focus stays on the button).
      clearInterval(this.ticker);
      const left = content.querySelector?.('[data-vote-seconds]');
      if (left && typeof setInterval === 'function') {
        this.ticker = setInterval(() => { left.textContent = String(secondsLeft(this.request)); if (secondsLeft(this.request) <= 0) clearInterval(this.ticker); }, 1000);
        this.ticker?.unref?.();
      }
    }
    _onClose(options) { clearInterval(this.ticker); super._onClose?.(options); }
    answer(vote) { emitTo({type: 'vote', pollId: this.request.pollId, userId: game.user.id, vote}, activeGmIds()); votePrompts.delete(this.request.pollId); this.close().catch(e => console.error(e)); }
  };
  return PromptClass;
}
export function showVotePrompt(request) {
  if (votePrompts.has(request.pollId)) return;
  const app = new (promptClass())(request);
  votePrompts.set(request.pollId, app);
  app.render({force: true}).catch(e => console.error(e));
}
export function closeVotePrompt(pollId) {
  const app = votePrompts.get(pollId); votePrompts.delete(pollId);
  if (app?.rendered) app.close().catch(e => console.error(e));
}
/** Handlers for the poll messages every client receives. The poll itself is run by the coordinating GM client. */
export const POLL_HANDLER_CODE = {
  'vote-request': (msg, senderId) => { if (fromGM(senderId) && Array.isArray(msg.voters) && msg.voters.includes(game.user?.id)) showVotePrompt(msg); },
  'vote-closed': (msg, senderId) => { if (fromGM(senderId)) closeVotePrompt(msg.pollId); },
  'vote': (msg, senderId) => { if (isGM() && coordinatorIsMe()) receiveVote(msg, senderId); }
};
