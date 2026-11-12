/** Ashen Gate | Downtime: entry point. Wires Foundry into the pure service (service.mjs). */
import {MODULE_ID, VERSION, SETTING_STATE, SETTING_LIBRARY, SETTING_CONFIG, SOCKET} from './constants.mjs';
import {PLAYER_ACCESS_SETTING, playerAccessAllowed, assertPlayerAccess} from './player-access.mjs';
import {isTestPlayer} from './ag-test-players.mjs';
import {createService} from './service.mjs';
import {createChannel} from './channel.mjs';
import {createApi} from './api.mjs';
import {createCampSync} from './camp-sync.mjs';
import {createGifts, createWallet} from './gifts.mjs';
import {createSources} from './sources.mjs';
import {mountDowntimeLauncher} from './launcher.mjs';
import {registerWithDock, DOCK_MODULE_ID} from './dock-entry.mjs';
import {createArrivalNotice} from './notice.mjs';
import {createUserSeenStore, seenKey, waitingResults} from './seen.mjs';

let service = null, app = null, camp = null, campSync = null;
let planStore = null, seen = null;
/** F1 / item 4: which released results this player has seen, on their own User document (0.6.0's per-browser list is merged in once). */
const seenStore = () => (seen ??= createUserSeenStore({user: game.user, legacy: {storage: (() => { try { return globalThis.localStorage; } catch { return null; } })(), key: seenKey(game.world?.id, game.user?.id)}}));
const popups = new Map();
const OWNER = 'OWNER';

const isOwner = (userId, actorId) => {
  const actor = game.actors?.get(actorId), user = game.users?.get(userId);
  return Boolean(actor && user && actor.testUserPermission(user, OWNER));
};
const playerAccessFor = userId => {
  const user = game.users?.get(userId);
  return Boolean(user?.isGM || game.settings.get(MODULE_ID, PLAYER_ACCESS_SETTING) !== false || isTestPlayer(user, game));
};
const notify = (message, kind = 'info') => globalThis.ui?.notifications?.[kind]?.(message);

const sharedPlan = async () => { planStore ??= (await import('./plan.mjs')).createPlanStore(); return planStore; };

/** The result editor (text, items, gold). Loaded when the GM first writes a result. */
async function openOutcome(request) {
  const {openOutcomeEditor} = await import('./outcome-app.mjs');
  return openOutcomeEditor({service, request, env: globalThis});
}

async function getCamp() {
  if (!camp) {
    const {CampOverlay} = await import('./camp-overlay.mjs');
    camp = new CampOverlay({service, plan: await sharedPlan(), openWindow: open, openOutcome, env: globalThis});
  }
  return camp;
}

/** Opens the Camp view (a full-screen layer, not a window). Anyone with access can open it; the GM always can. */
async function openCamp() {
  assertPlayerAccess(game, MODULE_ID);
  return (await getCamp()).open();
}

/**
 * Brings this screen's camp in step with the GM's (open, closed, brought back). `hint` is the socket push. Nothing is loaded until the GM
 * has opened a camp (or this client already has one), so a world that never uses the camp pays nothing.
 */
async function syncCamp(hint = null) {
  if (!service) return;
  try {
    const m = service.model();
    const wanted = m.period?.campOpen === true || m.lobby?.campOpen === true || hint?.open === true;
    if (!campSync && !wanted) return;
    if (!campSync) campSync = createCampSync({service, overlay: await getCamp(), canShow: () => game.user?.isGM === true || playerAccessAllowed(game, MODULE_ID), notify});
    campSync.sync(hint);
  } catch (err) { console.warn(`${MODULE_ID} | could not sync the camp`, err); }
}

async function open() {
  assertPlayerAccess(game, MODULE_ID);
  const {DowntimeApp} = await import('./app.mjs');
  if (!app || app._state === -1 || !app.rendered) {
    app = new DowntimeApp({}, {
      service, plan: await sharedPlan(), openCamp, openOutcome,
      access: {get: () => game.settings.get(MODULE_ID, PLAYER_ACCESS_SETTING) !== false, set: enabled => game.modules.get(MODULE_ID).api.playerAccess.setEnabled(enabled)},
    });
  }
  await app.render({force: true});
  return app;
}

async function showResult(payload) {
  if (!playerAccessAllowed(game, MODULE_ID) || !payload || typeof payload.requestId !== 'string') return;
  const {ResultPopup} = await import('./app.mjs');
  popups.get(payload.requestId)?.close?.();
  const popup = new ResultPopup(payload, {service});
  popups.set(payload.requestId, popup);
  seenStore().add(payload.requestId); // seen live: not listed again at the next login
  await popup.render({force: true});
}

/** F1: at login, one "Downtime results" window with the results released while this player was away (never one pop-up each). */
async function showWaitingResults() {
  if (!service || game.user?.isGM) return;
  await seenStore().migrate().catch(err => console.warn(`${MODULE_ID} | could not move the seen results`, err));
  const list = waitingResults({model: service.model(), seen: seenStore(), allowed: playerAccessAllowed(game, MODULE_ID)});
  if (!list.length) return;
  const {ResultsWindow} = await import('./app.mjs');
  await new ResultsWindow({service, ids: list.map(r => r.id), seen: seenStore()}).render({force: true});
}

/** The GM marked one of this player's characters as done picking: send what this client still had planned for it, then show the lock. */
async function onLocked(payload) {
  const {flushLockedPlan} = await import('./plan.mjs');
  const {sent, failed} = await flushLockedPlan(service, await sharedPlan(), payload.actorId, typeof payload.token === 'string' ? payload.token : null);
  const name = payload.name || 'Your character';
  notify(`The GM marked ${name} as done picking.${sent ? ` ${sent === 1 ? 'One planned activity was' : `${sent} planned activities were`} sent to the GM.` : ''}${failed.length ? ` Not sent: ${failed.join(' ')}` : ''}`, failed.length ? 'warn' : 'info');
  redraw();
}

function redraw() {
  camp?.refresh();
  if (app?.rendered) app.redraw();
  syncCamp();
}

Hooks.once('init', () => {
  game.settings.register(MODULE_ID, PLAYER_ACCESS_SETTING, {name: 'Downtime | Player Access', hint: 'Show Downtime to players. Change it in Downtime > GM Setup > Access.', scope: 'world', config: false, type: Boolean, default: true, restricted: true,
    onChange: () => { const d = globalThis.ui?.actors; if (d?.element) mountDowntimeLauncher(d, d.element, {visible: playerAccessAllowed(game, MODULE_ID), onOpen: open}); if (!game.user?.isGM && !playerAccessAllowed(game, MODULE_ID)) { app?.close?.(); camp?.hide?.({byUser: false}); } } });
  for (const key of [SETTING_STATE, SETTING_LIBRARY, SETTING_CONFIG]) {
    game.settings.register(MODULE_ID, key, {name: `Downtime | ${key}`, scope: 'world', config: false, type: Object, default: {}, restricted: true, onChange: redraw});
  }
  Hooks.on('renderActorDirectory', (directory, html) => mountDowntimeLauncher(directory, html, {visible: playerAccessAllowed(game, MODULE_ID), onOpen: () => open().catch(err => notify(err.message, 'warn'))}));
  Hooks.on('ag-dock.ready', dockApi => registerWithDock({dockApi, open, openCamp, onError: err => notify(err?.message ?? String(err), 'warn')}));
  Hooks.on('closeApplicationV2', closed => { if (closed === app) app = null; });
});

Hooks.once('ready', () => {
  const mod = game.modules.get(MODULE_ID);
  if (!mod) return;
  const isPrimaryGM = () => game.user?.isGM === true && (game.users?.activeGM?.isSelf ?? true);
  const channel = createChannel({
    users: game.users, currentUser: () => game.user, isPrimaryGM, socket: game.socket,
    handle: (action, user, payload) => service.perform(action, user, payload),
    onPush: (kind, payload) => {
      if (kind === 'result') showResult(payload).catch(err => console.warn(`${MODULE_ID} |`, err));
      if (kind === 'camp') syncCamp(payload);
      if (kind === 'presented' && playerAccessAllowed(game, MODULE_ID)) notify(`${payload?.label ?? 'Downtime'} has begun. Open Downtime from the Actors sidebar.`);
      if (kind === 'lock' && typeof payload?.actorId === 'string') onLocked(payload).catch(err => console.warn(`${MODULE_ID} |`, err));
      if (kind === 'unlock') { notify('The GM reopened your downtime plan.'); redraw(); }
    },
  });
  game.socket?.on?.(SOCKET, (msg, senderId) => { channel.onSocket(msg, senderId).catch(err => console.warn(`${MODULE_ID} |`, err)); });
  service = createService({
    user: () => game.user, now: () => Date.now(), isPrimaryGM, primaryGMName: () => game.users?.activeGM?.name ?? null,
    settings: {get: key => game.settings.get(MODULE_ID, key), set: (key, value) => game.settings.set(MODULE_ID, key, value)},
    actorInfo: id => { const a = game.actors?.get(id); return a ? {name: a.name, img: a.img, token: a.prototypeToken?.texture?.src ?? ''} : null; },
    isOwner, playerAccessFor,
    playerIds: () => [...game.users].filter(u => !u.isGM).map(u => u.id),
    ownerIds: actorId => [...game.users].filter(u => !u.isGM && isOwner(u.id, actorId)).map(u => u.id),
    candidates: () => [...game.actors].filter(a => a.type === 'character' && [...game.users].some(u => !u.isGM && isOwner(u.id, a.id))).map(a => ({id: a.id, name: a.name, img: a.img})).sort((a, b) => a.name.localeCompare(b.name)),
    channel,
    onRequest: createArrivalNotice({notify: message => notify(message)}),
    gifts: createGifts({game}),
    wallet: createWallet({game}),
    sources: createSources({game}),
    postChat: (html, alias, opts = {}) => ChatMessage.create({content: html, speaker: {alias}, ...(Array.isArray(opts.whisper) && opts.whisper.length ? {whisper: opts.whisper} : {})}),
  });
  mod.api = createApi({service, open, openCamp, game});
  if (game.user.isGM && isPrimaryGM()) service.seedLibrary().catch(err => console.warn(`${MODULE_ID} | could not add the starter activities`, err));
  const d = globalThis.ui?.actors;
  if (d?.element) mountDowntimeLauncher(d, d.element, {visible: playerAccessAllowed(game, MODULE_ID), onOpen: () => open().catch(err => notify(err.message, 'warn'))});
  // The Dock may have announced itself before this hook ran; registering twice just replaces the entry.
  const dock = game.modules.get(DOCK_MODULE_ID);
  if (dock?.active) registerWithDock({dockApi: dock.api, open, openCamp, onError: err => notify(err?.message ?? String(err), 'warn')});
  syncCamp(); // a reload or a late joiner sees a camp the GM left open
  showWaitingResults().catch(err => console.warn(`${MODULE_ID} | could not show the waiting results`, err));
  console.info(`${MODULE_ID} | ${VERSION} ready`);
});
