import {MODULE_ID, DEFAULT_UNIDENTIFIED_LABEL} from './model.mjs';
import {readAll, writeAll, readViews, placeNote, legacyJournalCount, isGM, migrate, presentationOptions, readNotes, writeNotes, readPlayerNotes,
  syncSharedNotes, syncSceneCompanions, readSharedNotes, writeSharedNotes, isSharedNotesPage, players, pinsOf, readStoredRoutes, pinReport, removeManagedPins, readNotesStore,
  readOverlandSecret, writeOverlandSecret} from './store.mjs';
import {createApi} from './api.mjs';
import {playersOfActor} from './who-names.mjs';
import {createNotesService, SOCKET} from './party-notes.mjs';
import {createActiveWatcher} from './active.mjs';
import {createShowService} from './show.mjs';
import {createShareService} from './sharing.mjs';
import {LocationsApp, listContext} from './app.mjs';
import {mountLocationLauncher} from './launcher.js';
import {launcherRoot, mountLauncher} from './ag-launchers.mjs';
import {registerPinLook, refreshPins, DEFAULT_PIN_LOOK, PIN_LOOKS, NAME_SIZE} from './pin-look.mjs';
import {registerPinTravel, travel as travelToPlace, travelCount as placeTravelCount} from './travel-ui.mjs';
import {confirmPlacement} from './pin-verify.mjs';
import {createCanvasDrop} from './canvas-drop.mjs';
import {createOverland, useOverland, overland as travelService} from './overland.mjs';
import {createSceneParty, SCENE_MARKS_SETTING} from './scene-party.mjs';
import {createTravelChannel} from './overland-socket.mjs';
import {chatCardHtml} from './overland-view.mjs';
import {createEmbed, EMBED_MODES, EMBED_CONTRACT} from './embed.mjs';
import {isTestPlayer} from './ag-test-players.mjs';
import {readThings, writeThings, readThingViews, readThingsLayout, writeThingsLayout} from './things-store.mjs';
import {createTargetShow, SHOW_TYPES} from './show-targets.mjs';
import {itemAccess, addItemWithNotice, DEFAULT_UNIDENTIFIED_THING_LABEL} from './things.mjs';
import {createPeopleService, PEOPLE_QUERY, SOURCE_MODULE, rawFlag} from './people-service.mjs';
import {isNpcDefinition} from './people.mjs';
import {askRevealTo} from './people-reveal-dialog.mjs';
import {adoptDock} from './ag-dock-register.mjs';
import {DOCK_ENTRIES} from './dock-entries.mjs';
import {PIN_OPENS, PIN_OPENS_SETTING, PIN_OPENS_DEFAULT, pinOpensMode} from './card-view.mjs';
import {createPinCard} from './pin-card.mjs';
import {mayReadSceneArt} from './card-view.mjs';
import {optionsClass as codexOptionsClass} from './card-options.mjs';
import {describeScene, safeImageSrc} from './scene-match.mjs';
adoptDock(DOCK_ENTRIES); // registers this module's Ashen Gate | Dock entry; does nothing when the Dock is absent

const VERSION = '0.62.0';
/** The Scenes collection's own document first (the one Foundry's Scenes bar views), then fromUuidSync (which can return an index entry or miss a world Scene this client holds). */
function resolveScene(uuid) {
  try { const m = /^Scene\.([A-Za-z0-9]+)$/.exec(String(uuid)); const s = m ? game.scenes?.get(m[1]) : null; if (s?.documentName === 'Scene') return s; } catch { /* try the uuid */ }
  try { const d = fromUuidSync(uuid); return d?.documentName === 'Scene' && typeof d.view === 'function' ? d : null; } catch { return null; }
}
/** 0.57.0: the art of a scene for the location card's banner, read through describeScene (levels first, then the old field). '' when this client cannot read it, or (0.58.1) a player cannot observe it. */
function sceneBannerArt(uuid) {
  const scene = resolveScene(uuid);
  if (!scene || !mayReadSceneArt(scene, game.user)) return '';   // 0.58.1: a player's card never uses a scene their own client cannot observe
  const row = describeScene(scene);
  return safeImageSrc(row.art) ?? row.thumb ?? '';
}
let pinCardInstance = null;
/** 0.57.0: the one location card on this client (created on first use). */
function pinCard() {
  return pinCardInstance ??= createPinCard({
    doc: document, win: window, canvas: () => globalThis.canvas, isGM,
    read: ref => (isGM() ? readAll().find(l => l.pinKey === ref || l.id === ref) : readViews().find(v => v.key === ref || v.id === ref)) ?? null,
    canOpenCodex: () => mayOpen(),
    openCodex: ref => game.modules.get(MODULE_ID).api.openLocation(ref),
    label: () => { try { return game.settings.get(MODULE_ID, 'unidentifiedLabel'); } catch { return ''; } },
    resolveSceneArt: sceneBannerArt,
    travelCount: ref => placeTravelCount(ref), travel: ref => travelToPlace(ref)
  });
}
const pinOpens = () => { try { return pinOpensMode(game.settings.get(MODULE_ID, PIN_OPENS_SETTING)); } catch { return PIN_OPENS_DEFAULT; } };
const playerAccessEnabled = () => game.settings.get(MODULE_ID, 'playerAccessEnabled') === true;
/** Player Access as `user` (default: this client) sees it: the world setting, or ON for a Test player (ag-test-players/1, set in General Manager). */
const playerAccessFor = (user = game.user) => playerAccessEnabled() || isTestPlayer(user, game);
/** 0.53.0: the separate "Players can see Things" switch (default on), as `user` sees it: a Test player always counts as on, like Player Access. */
const thingsEnabled = () => game.settings.get(MODULE_ID, 'thingsForPlayers') !== false;
const thingsFor = (user = game.user) => thingsEnabled() || isTestPlayer(user, game);
/** 0.54.0: the separate "Players can see People" switch (default on), as `user` sees it: a Test player always counts as on. */
const peopleEnabled = () => game.settings.get(MODULE_ID, 'peopleForPlayers') !== false;
const peopleFor = (user = game.user) => peopleEnabled() || isTestPlayer(user, game);
/** May `user` read People? Player Access and the People switch (each ON for a Test player). The GM service re-checks this for every player query. */
const peopleAccess = user => playerAccessFor(user) && peopleFor(user);
let peopleSvc = null;
const mayOpen = () => isGM() || playerAccessFor();
/** Text of a TableResult (V13+ name/description; older text), without markup. */
const resultText = r => String(r?.name || r?.description || r?.text || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
/** 0.20.0: the GM's Roll on a linked RollTable: Foundry's own draw, posted to chat with the table's roll mode. */
const tables = {
  async draw(uuid) {
    let table = null;
    try { table = await fromUuid(uuid); } catch { table = null; }
    if (table?.documentName !== 'RollTable' || typeof table.draw !== 'function') throw new Error('That roll table no longer exists.');
    const draw = await table.draw();
    return {results: (draw?.results ?? []).map(resultText).filter(Boolean)};
  },
  /**
   * F9/F10, GM: Travel's rolls. Foundry's own draw, never posted by Foundry: with `whisper` the results go to the GMs only as a whisper (the encounter
   * check); without it nothing is posted (the weather roll is shown in the draft only).
   */
  async travelDraw(uuid, {whisper = false, title = ''} = {}) {
    if (!game.user?.isGM) throw new Error('Only the GM can do that.');
    let table = null;
    try { table = await fromUuid(uuid); } catch { table = null; }
    if (table?.documentName !== 'RollTable' || typeof table.draw !== 'function') throw new Error('That roll table no longer exists.');
    const draw = await table.draw({displayChat: false});
    const results = (draw?.results ?? []).map(resultText).filter(Boolean);
    if (whisper) {
      const gms = [...game.users].filter(u => u.isGM).map(u => u.id);
      await ChatMessage.create({speaker: {alias: 'Travel'}, whisper: gms,
        content: `<div class="agl-chat-travel"><h4>${escText(title || table.name)}</h4>${results.length ? `<ul>${results.map(r => `<li>${escText(r)}</li>`).join('')}</ul>` : '<p>No result.</p>'}<p><em>Only GMs see this.</em></p></div>`});
    }
    return {results};
  },
  uuidByName: name => (game.tables?.getName?.(name) ?? [...(game.tables ?? [])].find(t => t.name === name))?.uuid ?? ''
};
const escText = v => String(v ?? '').replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const notifyError = err => { console.error(`${MODULE_ID} |`, err); ui.notifications?.error(err?.message ?? String(err)); };

// 1.13.0: compact read-only view for partner modules (embed.mjs).
const embed = createEmbed({mayOpen, readViews, api: () => game.modules.get(MODULE_ID)?.api, notifyError});
// 0.34.0: a partner that draws its own list redraws on Hooks 'ashen-gate-locations.listChanged' (no payload; read api.listModel again). Character Hub 0.73.0+ no longer does: it shows a current-location card (activeLocations, getLocation, childrenOf, resolvedConditions) and an Open Locations… button.
const listChanged = () => { embed.refreshAll(); try { pinCardInstance?.refresh(); } catch (err) { console.warn(`${MODULE_ID} |`, err); } try { Hooks.callAll('ashen-gate-locations.listChanged'); } catch (err) { console.warn(`${MODULE_ID} |`, err); } };
for (const hook of ['createJournalEntryPage', 'updateJournalEntryPage', 'deleteJournalEntryPage', 'updateJournalEntry'])
  Hooks.on(hook, (doc, ...rest) => { if (rest.some(x => x && typeof x === 'object' && x.agBulk === true)) return; if ((doc?.parent ?? doc)?.getFlag?.(MODULE_ID, 'role') !== undefined) listChanged(); });

function attachActorsLauncher(app, html, visible = mayOpen()) {
  return mountLauncher(launcherRoot(app, html), {moduleId: MODULE_ID, label: 'Codex', icon: 'fa-solid fa-book-open',
    onClick: () => game.modules.get(MODULE_ID).api.open(), visible});
}
function applyPlayerAccess(enabled) {
  setTimeout(checkActive, 300);
  listChanged();
  attachActorsLauncher(ui.actors, null, isGM() || enabled || isTestPlayer(game.user, game));
  if (!isGM() && !enabled && !isTestPlayer(game.user, game) && LocationsApp.instance?.rendered) LocationsApp.instance.close().catch(notifyError);
}
// 0.24.0: every client reports when the active set changes (see active.mjs). Re-checked after any Locations journal change.
let activeTimer = null;
const active = createActiveWatcher({read: () => game.modules.get(MODULE_ID)?.api?.activeLocations() ?? [], isGM,
  fire: (name, payload) => Hooks.callAll(name, payload), notify: text => ui.notifications?.info(text)});
const checkActive = () => { clearTimeout(activeTimer); activeTimer = setTimeout(() => { try { active.check(); } catch (err) { console.warn(`${MODULE_ID} |`, err); } }, 150); };
for (const hook of ['createJournalEntryPage', 'updateJournalEntryPage', 'deleteJournalEntryPage', 'updateJournalEntry', 'ashenGate.bulkFinished'])
  Hooks.on(hook, (doc, ...rest) => { if (hook === 'ashenGate.bulkFinished' || (doc?.parent ?? doc)?.getFlag?.(MODULE_ID, 'role') !== undefined) checkActive(); });

// 0.50.0: players read the Travel list from the public Travel setting (opaque keys, masked names). Revealing, hiding or renaming a place changes what an entry shows,
// so the primary GM's client refreshes that copy shortly after the Locations data changes (it writes only when something differs).
let travelPlacesTimer = null;
const refreshTravelPlaces = () => {
  clearTimeout(travelPlacesTimer);
  travelPlacesTimer = setTimeout(() => {
    try { if (game.user?.isGM && (game.users?.activeGM?.isSelf ?? true)) travelService()?.syncPublic?.().catch(() => {}); } catch { /* the Travel tab refreshes it too */ }
  }, 400);
};
for (const hook of ['updateJournalEntry', 'ashenGate.bulkFinished'])
  Hooks.on(hook, (doc) => { if (hook === 'ashenGate.bulkFinished' || doc?.getFlag?.(MODULE_ID, 'role') !== undefined) refreshTravelPlaces(); });

Hooks.once('init', () => {
  game.settings.register(MODULE_ID, 'playerAccessEnabled', {
    name: 'Codex — Player Access',
    hint: 'Show the Codex to players. Players only ever see revealed places and things, and the parts you mark visible.',
    scope: 'world', config: true, type: Boolean, default: true, restricted: true,
    onChange: value => applyPlayerAccess(value === true)
  });
  // 0.53.0: Things for players (GM Setup), independent of Player Access and Travel. Off: players see an explanation on the Things tab and the api refuses their reads.
  game.settings.register(MODULE_ID, 'thingsForPlayers', {
    name: 'Codex — Players can see Things', scope: 'world', config: false, type: Boolean, default: true, restricted: true,
    onChange: () => { listChanged(); const app = LocationsApp.instance; if (app?.rendered) app.render().catch(notifyError); }
  });
  // 0.54.0: People for players (GM Setup), independent of Player Access, Things and Travel. Off: players see an explanation on the People tab and the api refuses their reads.
  game.settings.register(MODULE_ID, 'peopleForPlayers', {
    name: 'Codex — Players can see People', scope: 'world', config: false, type: Boolean, default: true, restricted: true,
    onChange: () => { const app = LocationsApp.instance; if (app?.rendered) app.render().catch(notifyError); }
  });
  // Players ask the active GM's client for the people revealed to them (point to point, V13+); only a GM answers.
  if (globalThis.CONFIG) { CONFIG.queries ??= {}; CONFIG.queries[PEOPLE_QUERY] = (data, options) => peopleSvc ? peopleSvc.handleQuery(data, options) : {ok: false, message: 'People are not ready yet.'}; }
  // 0.53.0: the label an Unidentified Thing shows when it has none of its own. Changing it re-labels the player pages.
  game.settings.register(MODULE_ID, 'unidentifiedThingLabel', {
    name: 'Codex — Unidentified Thing label', scope: 'world', config: false, type: String, default: DEFAULT_UNIDENTIFIED_THING_LABEL, restricted: true,
    onChange: () => { if (isGM() && (game.users?.activeGM?.isSelf ?? true)) writeThings(readThings()).catch(notifyError); }
  });
  // Shown on unidentified pins and pages; edited in GM Setup. Changing one re-labels existing pins.
  const resync = () => { if (isGM() && (game.users?.activeGM?.isSelf ?? true)) writeAll(readAll()).catch(notifyError); };
  game.settings.register(MODULE_ID, 'unidentifiedLabel', {
    name: 'Codex — Unidentified label', scope: 'world', config: false, type: String, default: DEFAULT_UNIDENTIFIED_LABEL, restricted: true, onChange: resync
  });
  game.settings.register(MODULE_ID, 'unknownPinImage', {
    name: 'Codex — Unidentified pin image', scope: 'world', config: false, type: String, default: '', restricted: true, onChange: resync
  });
  // 0.21.0: how this module's Map Notes are drawn on every client. Display only: no Note is rewritten.
  game.settings.register(MODULE_ID, 'pinLook', {
    name: 'Codex — Pin look', scope: 'world', config: false, type: String, default: DEFAULT_PIN_LOOK, restricted: true,
    choices: PIN_LOOKS, onChange: () => refreshPins()
  });
  // 0.22.2: replaced by pinNameMode ('' = not chosen yet, so the old value is read). Kept registered and never rewritten.
  game.settings.register(MODULE_ID, 'pinNameMode', {
    name: 'Codex — Name under the pin', scope: 'world', config: false, type: String, default: '', restricted: true, onChange: () => refreshPins()
  });
  game.settings.register(MODULE_ID, 'pinShowName', {
    name: 'Codex — Show name under the pin (before 0.22.2)', scope: 'world', config: false, type: Boolean, default: false, restricted: true, onChange: () => refreshPins()
  });
  game.settings.register(MODULE_ID, 'pinNameSize', {
    name: 'Codex — Pin name size', scope: 'world', config: false, type: Number, default: NAME_SIZE.default, restricted: true, onChange: () => refreshPins()
  });
  game.settings.register(MODULE_ID, 'pinNameWrap', {
    name: 'Codex — Wrap pin name after (characters)', scope: 'world', config: false, type: Number, default: 0, restricted: true, onChange: () => refreshPins()
  });
  game.settings.register(MODULE_ID, 'pinNameOffset', {
    name: 'Codex — Pin name distance from the pin (pixels)', scope: 'world', config: false, type: Number, default: 0, restricted: true, onChange: () => refreshPins()
  });
  // 0.48.0: Map Pins per pin state. {revealed: {size}, unidentified: {same, look, nameMode, size, nameSize, wrap, nameOffset}, hidden: {...}}, all optional;
  // a missing key follows Revealed, which keeps living in the settings above (never rewritten from here). Display settings; GM write only.
  game.settings.register(MODULE_ID, 'pinStateLooks', {
    name: 'Codex — Map Pins per pin state', scope: 'world', config: false, type: Object, default: {}, restricted: true,
    onChange: () => { refreshPins(); resync(); }
  });
  // 0.23.0: what a player's client does when the GM uses Show to Players. On: the Locations window opens. Off: a notification only.
  game.settings.register(MODULE_ID, 'showOpensWindow', {
    name: 'Codex — Open the window when the GM shows a location', scope: 'world', config: false, type: Boolean, default: true, restricted: true
  });
  // 0.37.0 (public part only since 0.39.0): Travel's day, actions spent, waiting requests and the journal. World settings are readable by every client,
  // so nothing GM-only lives here: the conditions, Mounted and Announce are in the GM Data Journal (store.mjs readOverlandSecret). GM write.
  game.settings.register(MODULE_ID, 'overland', {
    name: 'Codex — Travel state (public part)', scope: 'world', config: false, type: Object, default: {}, restricted: true,
    onChange: () => { const app = LocationsApp.instance; if (app?.rendered && app.tab === 'travel') app.render().catch(notifyError); }
  });
  // 0.39.0: Travel for players (GM Setup). Off: players do not see the Travel tab and the api refuses their calls.
  game.settings.register(MODULE_ID, 'travelForPlayers', {
    name: 'Codex — Travel for players', scope: 'world', config: false, type: Boolean, default: false, restricted: true,
    onChange: () => { const app = LocationsApp.instance; if (app?.rendered) app.render().catch(notifyError); }
  });
  // 0.49.0: apply a place's saved Travel conditions automatically when the day's destination is set or the party moves. Off by default.
  game.settings.register(MODULE_ID, 'travelAutoConditions', {
    name: 'Codex — Apply place conditions automatically', scope: 'world', config: false, type: Boolean, default: false, restricted: true
  });
  // Robb's Q3: activating a Scene linked to a place marks the party there (scene-party.mjs). GM Setup switch, on by default.
  game.settings.register(MODULE_ID, SCENE_MARKS_SETTING, {
    name: 'Codex — Activating a place\'s scene marks the party there', scope: 'world', config: false, type: Boolean, default: true, restricted: true
  });
  // 0.57.0: what double-clicking a pin opens, per user (this browser). Its control is the Codex options window in Configure Settings.
  game.settings.register(MODULE_ID, PIN_OPENS_SETTING, {
    name: 'Codex — Double-clicking a pin opens', hint: 'The location card, or the Codex.', scope: 'client', config: false, type: String, default: PIN_OPENS_DEFAULT, choices: PIN_OPENS
  });
  try {
    game.settings.registerMenu(MODULE_ID, 'options', {name: 'Codex options', label: 'Open options…', hint: 'Double-clicking a pin: the location card or the Codex. Yours alone, remembered on this browser.',
      icon: 'fa-solid fa-sliders', type: codexOptionsClass(VERSION), restricted: false});
  } catch (err) { console.warn(`${MODULE_ID} | Could not register the options menu.`, err); }
  registerPinLook();
  registerPinTravel(); // 0.33.0: right-click > Travel on a pin
  // 0.20.0: the route settings (defaultLegKm, trackerPosition, trackerOpacity) are no longer registered; stored values stay unused.
});

Hooks.once('ready', () => {
  const mod = game.modules.get(MODULE_ID);
  const isPrimaryGM = () => isGM() && (game.users?.activeGM?.isSelf ?? true);
  // Party Notes: players ask the primary GM's client, which checks and writes; with no GM connected they write
  // the shared page of a location they can see (party-notes.mjs).
  const notes = createNotesService({users: game.users, currentUser: () => game.user, isPrimaryGM, playerAccessEnabled: playerAccessFor,
    readAll, readNotes, writeNotes, reconcile: loc => syncSharedNotes([loc]),
    shared: {read: readSharedNotes, write: writeSharedNotes}, socket: game.socket});
  // 1.8.0 "Share with...": players ask the primary GM's client to add players to a location they can see (sharing.mjs).
  const sharing = createShareService({users: game.users, currentUser: () => game.user, isPrimaryGM, playerAccessEnabled: playerAccessFor, readAll, writeAll, socket: game.socket});
  // 0.23.0 "Show to Players": the GM opens a location in the other clients' Locations window (show.mjs).
  const show = createShowService({users: game.users, currentUser: () => game.user, socket: game.socket, readAll,
    getLocation: ref => game.modules.get(MODULE_ID).api.getLocation(ref), mayOpen, autoOpen: () => game.settings.get(MODULE_ID, 'showOpensWindow') !== false,
    open: ref => LocationsApp.showFromGM(ref), notify: text => ui.notifications?.info(text)});
  // 0.55.0 "Show to Players" for Things and People (show-targets.mjs): the receiver opens the card only if its own player view (the one the tab draws) returns it.
  const targetShow = createTargetShow({users: game.users, currentUser: () => game.user, socket: game.socket,
    mayOpen: (user, kind) => (kind === 'thing' ? playerAccessFor(user) && thingsFor(user) : peopleAccess(user)),
    getView: async (kind, ref) => { const a = game.modules.get(MODULE_ID).api;
      return kind === 'thing' ? a.things.mine().find(v => v.key === ref) ?? null : ((await a.people.forPlayer()) ?? []).find(e => e.id === ref) ?? null; },
    autoOpen: () => game.settings.get(MODULE_ID, 'showOpensWindow') !== false, open: (kind, ref) => LocationsApp.showCardFromGM(kind, ref), notify: text => ui.notifications?.info(text)});
  game.socket?.on?.(SOCKET, (msg, senderId) => {
    if (SHOW_TYPES.includes(msg?.type)) { targetShow.onSocket(msg, senderId).catch(err => console.warn(`${MODULE_ID} |`, err)); return; }
    if (msg?.type === 'show-location') { show.onSocket(msg, senderId).catch(err => console.warn(`${MODULE_ID} |`, err)); return; }
    if (typeof msg?.type === 'string' && msg.type.startsWith('travel-')) { travel.onSocket(msg, senderId).catch(err => console.warn(`${MODULE_ID} |`, err)); return; }
    if (typeof msg?.type === 'string' && msg.type.startsWith('share-')) sharing.onSocket(msg, senderId).catch(notifyError);
    else notes.onSocket(msg, senderId).catch(notifyError);
  });
  // 0.37.0: overland travel. Mount items come from Character Hub's public api.companions when it is there (feature-detected); otherwise every item is "on the character".
  const hubCompanions = () => { const hub = game.modules.get('ashen-gate-character-hub'); return hub?.active && typeof hub.api?.companions === 'function' ? hub.api.companions : null; };
  const travelOn = () => game.settings.get(MODULE_ID, 'travelForPlayers') === true;
  // F11: Quest Log's public API (feature-detected) for Scout targets: listVisible() gives each client only the quests it may read.
  const questLog = () => { const m = game.modules.get('ashen-gate-quest-manager'); return m?.active && typeof m.api?.listVisible === 'function' ? m.api : null; };
  const overland = createOverland({
    isGM, playerTravel: travelOn, playerAccess: user => playerAccessFor(user ?? game.user), read: () => game.settings.get(MODULE_ID, 'overland'), write: state => game.settings.set(MODULE_ID, 'overland', state),
    readSecret: () => (isGM() ? readOverlandSecret() : {}), writeSecret: writeOverlandSecret, locations: () => (isGM() ? readAll() : []),
    sendDeclare: (action, opts) => travel.send(action, opts), sendPropose: locId => travel.propose(locId), quests: questLog,
    // F9/F10: GM-only draws (see tables.travelDraw), and Reveal here… through the Codex's own state change (it publishes, as the editor's Reveal does).
    drawTable: (uuid, opts) => tables.travelDraw(uuid, opts),
    reveal: (id, state) => game.modules.get(MODULE_ID).api.setLocationState(id, state),
    userId: () => game.user?.id ?? '', autoConditions: () => game.settings.get(MODULE_ID, 'travelAutoConditions') === true,
    isPlayer: id => { const u = game.users.get(id); return !!u && !u.isGM; },
    userLabel: id => { const u = game.users.get(id); return u ? (u.character?.name || u.name || '') : ''; },
    players: () => [...game.users].filter(u => !u.isGM).map(u => ({id: u.id, name: u.name, character: u.character?.name ?? ''})),
    canSee: (userId, loc) => loc.state === 'revealed' && (loc.audience?.mode !== 'selected' || (loc.audience.userIds ?? []).includes(userId)),
    actors: () => [...(game.actors ?? [])].filter(a => a?.type === 'character' && a.hasPlayerOwner === true),
    mountItems: actor => { const companions = hubCompanions(); if (!companions) return null; const m = companions(actor)?.mount;
      return m ? new Set([...(m.perkItemIds ?? []), ...(m.gearItemIds ?? [])]) : new Set(); },
    // F14: a short card per action (chatCardHtml: action, place as players see it, cost, actions left, the journal card's words); the plain line if there is no card.
    announce: (text, card) => ChatMessage.create({content: card ? chatCardHtml(card, escText) : `<p>${escText(text)}</p>`, speaker: {alias: 'Travel'}})
  });
  useOverland(overland);
  // 0.39.0: a player's Travel request goes to the primary GM's client over the socket (overland-socket.mjs).
  // F15: requests carry their send time on Foundry's server-synced clock, so the GM's client and the player's agree on how old a request is.
  const travel = createTravelChannel({users: game.users, currentUser: () => game.user, isPrimaryGM, service: overland, socket: game.socket,
    now: () => { const t = game.time?.serverTime; return Number.isFinite(t) ? t : Date.now(); }});
  // Moves the old secret keys out of the public setting once, on the primary GM's client (safe to run again).
  if (isPrimaryGM()) overland.migrate().catch(notifyError);
  peopleSvc = createPeopleService({game, moduleId: MODULE_ID, access: peopleAccess});
  mod.api = createApi({
    overland, quests: questLog,
    embed: {contract: EMBED_CONTRACT, modes: [...EMBED_MODES], mount: embed.mount},
    listContext,
    // 0.42.0: which players count as "this character's player" for the Personal badge in a partner's list (GM: its owners; a player: themself if they own it).
    playersOfActor: actorId => playersOfActor(actorId, {users: game.users, actors: game.actors, viewer: game.user}),
    // 0.54.0: Codex People (people-service.mjs, people-api.mjs). The GM's client answers the players' queries.
    showTargets: targetShow,
    people: peopleSvc, openPlayerView: id => LocationsApp.showPerson(id), openRevealTo: id => openRevealDialog(id),
    version: VERSION, isGM, playerAccessEnabled: playerAccessFor, playerAccessSetting: playerAccessEnabled, thingsForPlayers: () => thingsFor(),
    // 0.33.0 Travel: the current user and a way to find a scene by uuid (null when this client does not hold it).
    currentUser: () => game.user,
    // 0.46.0: the Scenes collection's own document first (the one Foundry's Scenes bar views), then fromUuidSync (which can return an index entry or
    // miss a world Scene this client holds).
    resolveScene,
    // 0.36.0: what this client's canvas shows, so Travel can tell "already here" and "still loading" from a real failure.
    sceneState: () => ({viewingId: globalThis.canvas?.scene?.id ?? null, loading: !!globalThis.canvas?.loading, ready: !!globalThis.canvas?.initialized}),
    setPlayerAccess: value => game.settings.set(MODULE_ID, 'playerAccessEnabled', value),
    // 0.52.0: Codex Things (things-api.mjs). The item is resolved on this client; Open Item checks Foundry's own permission on the live document.
    things: {readAll: readThings, writeAll: writeThings, readLayout: readThingsLayout, writeLayout: writeThingsLayout, readViews: readThingViews, playerIds: () => players().map(u => u.id),
      resolveItem: async uuid => { try { return (await fromUuid(uuid)) ?? null; } catch { return null; } },
      canOpen: uuid => itemAccess(uuid, game.user),
      open: async uuid => { const doc = await fromUuid(uuid); if (!doc) return ui.notifications.warn('That item is no longer available.'); return doc.sheet.render(true); }},
    readAll, writeAll, readViews, placeNote, viewOptions: presentationOptions, pinsOf, playerIds: () => players().map(u => u.id),
    sharing: {request: sharing.request}, show: {send: show.send},
    tables, storedRoutes: readStoredRoutes,
    pins: {report: pinReport, remove: removeManagedPins},
    notedIds: () => new Set([...readNotesStore().values()].filter(n => n.text?.trim()).map(n => n.locationId)),
    open: () => LocationsApp.show(),
    openLocation: ref => LocationsApp.show(ref),
    openThing: ref => LocationsApp.showThing(ref),
    notes: {readGM: readNotes, readPlayer: readPlayerNotes, request: notes.request, userId: () => game.user?.id, isActive: notes.isActive, nameOf: notes.nameOf}
  });
  if (isGM() && isPrimaryGM()) {
    // 0.54.0: copies Manager's NPC Codex state to People for every NPC that has none yet. Re-runnable, never changes Manager's flags, never replaces People state.
    peopleSvc.copyFromManager().then(r => {
      if (r.copied) { console.info(`${MODULE_ID} | People: copied ${r.copied} NPC Codex state(s) from General Manager (${r.skippedExisting} already set up, ${r.noManagerState} with nothing to copy)`);
        ui.notifications?.info(`Codex: copied the NPC Codex reveals of ${r.copied} ${r.copied === 1 ? 'person' : 'people'} from General Manager to People. Manager's own copy is untouched.`); }
      if (r.errors.length) console.warn(`${MODULE_ID} | People copy`, r.errors);
    }).catch(notifyError);
  }
  if (isGM()) {
    const legacy = legacyJournalCount();
    if (legacy) console.info(`${MODULE_ID} | ignoring ${legacy} Journal(s) from Locations 0.8.x (test data); delete them when you no longer need them.`);
    // One GM migrates 1.2.x data (pin keys, marker states, Note/page flags). Re-runnable; a no-op once done.
    if (game.users?.activeGM?.isSelf ?? true) migrate().then(r => {
      if (r.records || r.pages || r.notes) console.info(`${MODULE_ID} | migrated ${r.records} location(s), ${r.pages} page(s), ${r.notes} Map Note(s) to 1.3.0 pin keys`);
      // 1.8.0: Regions that were passing conditions keep doing so; tell the GM which.
      if (r.unsettled) console.info(`${MODULE_ID} | 1.8.0: settled "Pass conditions to places inside" on ${r.unsettled} record(s); kept on for: ${r.inheritance.map(x => x.id).join(', ') || 'none'}`);
      if (r.inheritance.length) ui.notifications?.info(`Codex (Places) 1.8.0: Regions now pass their conditions down only when you switch it on. ${r.inheritance.length} Region(s) were already doing so and still do: ${r.inheritance.map(x => x.name).join(', ')}.`, {permanent: true});
    }).then(() => reconcileShared()).catch(notifyError);
  }
  attachActorsLauncher(ui.actors);
  active.check(); // starting set; no event
  console.info(`${MODULE_ID} | ${VERSION} ready`);
});

// Robb's Q3: when the GM activates a Scene linked to one place, that place becomes the Active "party is here" place (the others are cleared). Activation only
// (Scene#view never updates the Scene), the primary GM's client only, and only while the GM Setup switch is on. Travel's "Party is in" is not touched.
const sceneParty = createSceneParty({
  isPrimaryGM: () => isGM() && (game.users?.activeGM?.isSelf ?? true),
  enabled: () => { try { return game.settings.get(MODULE_ID, SCENE_MARKS_SETTING) !== false; } catch { return true; } },
  readAll, writeAll, notify: text => ui.notifications?.warn(text), log: text => console.info(`${MODULE_ID} | ${text}`)
});
Hooks.on('updateScene', (scene, changes) => { sceneParty.onUpdateScene(scene, changes).catch(err => console.warn(`${MODULE_ID} |`, err)); });

// Player-facing viewer in the shared Actors group; GM-only launcher in the Scenes sidebar (Foundry shows that tab to GMs only).
Hooks.on('renderActorDirectory', (app, html) => attachActorsLauncher(app, html));
Hooks.on('renderSceneDirectory', (app, html) => {
  mountLocationLauncher(html ?? app?.element, {isGM: isGM(), onOpen: () => game.modules.get(MODULE_ID).api.open()});
});

// A Map Note for a location opens the Locations window instead of the backing Journal page. Notes
// carry only the opaque pinKey (1.2.x notes a locationId, until the GM's client migrates them).
Hooks.on('activateNote', (note, options) => {
  // 0.20.0: journeys are retired; an old party marker opens nothing (the GM can delete it from the scene).
  if (note?.document?.getFlag?.(MODULE_ID, 'partyMarker') === true) return false;
  let ref = note?.document?.getFlag?.(MODULE_ID, 'pinKey') || note?.document?.getFlag?.(MODULE_ID, 'locationId');
  // 0.28.0: a companion Note opens the generic unidentified entry (its companion key is a view key). The GM, who has no such view, gets the real location.
  const companion = note?.document?.getFlag?.(MODULE_ID, 'companionKey');
  if (!ref && companion) ref = isGM() ? readAll().find(l => l.companionKey === companion)?.pinKey : companion;
  if (!ref) return;
  // 0.57.0: by default a double-click opens the location card; the per-user setting can send it to the Codex as before. The card works without Player Access
  // (it reads only the views Foundry already lets this user open); its Open in Codex… button needs the Codex.
  if (pinOpens() === 'card') {
    try { pinCard().toggle(note, ref); } catch (err) { notifyError(err); }
    return false;
  }
  if (!mayOpen()) { ui.notifications.warn('The Codex is hidden from players right now.'); return false; }
  game.modules.get(MODULE_ID).api.openLocation(ref).catch(notifyError);
  return false;
});
// 0.57.0: the card follows the pin while the board pans or zooms and goes when the scene changes or its Note is deleted.
Hooks.on('canvasPan', () => pinCardInstance?.follow());
Hooks.on('canvasTearDown', () => pinCardInstance?.close('gone'));
Hooks.on('deleteNote', doc => { if (pinCardInstance?.isOpen && pinCardInstance.note?.document?.id === doc?.id) pinCardInstance.close('gone'); });
// 0.28.0: a real Map Note's companion follows it. Only the GM who made the change reacts (so it runs once), only for Notes with our pin key
// (a companion's own update is ignored, so there is no loop), and the sync is idempotent. A companion the GM deletes by hand comes back on the
// next save of any location; delete the location's option instead.
for (const hook of ['createNote', 'updateNote', 'deleteNote']) {
  Hooks.on(hook, (doc, ...rest) => {
    const userId = rest.at(-1);
    if (!isGM() || userId !== game.user?.id || !doc?.getFlag?.(MODULE_ID, 'pinKey')) return;
    syncSceneCompanions(doc.parent).catch(notifyError);
  });
}
// Dragging a location from the GM list onto the canvas places a Map Note there. (The list only offers this for
// locations marked Placeable on a map, unless the GM shows representative-only ones too.)
// 0.36.1: a capture-phase drop on the canvas element does the placing (another module's dropCanvasData handler can no longer swallow it);
// the hook stays as a fallback and the two never place twice. See canvas-drop.mjs.
const canvasDrop = createCanvasDrop({
  isGM, api: () => game.modules.get(MODULE_ID).api, canvas: () => globalThis.canvas,
  notify: {info: t => ui.notifications?.info(t), warn: t => ui.notifications?.warn(t), error: notifyError},
  confirm: a => confirmPlacement({...a, canvas: globalThis.canvas, game, notify: {info: t => ui.notifications?.info(t), warn: t => ui.notifications?.warn(t)}})
});
Hooks.on('dropCanvasData', canvasDrop.onHook);
// The canvas element is recreated, so bind on every canvasReady.
Hooks.on('canvasReady', () => canvasDrop.attach(globalThis.canvas?.app?.view ?? document.getElementById('board')));

// 1.7.0: the primary GM reconciles shared Party Notes on ready (this also creates the shared Journal and copies
// existing notes in) and whenever another user writes a shared page (players saving with no GM connected, or just
// as the GM arrives). Re-runnable; never deletes notes.
async function reconcileShared() {
  const r = await syncSharedNotes();
  if (r.created || r.fromPlayers || r.merged) console.info(`${MODULE_ID} | shared Party Notes: ${r.created} page(s) created, ${r.fromPlayers} taken from players' saves, ${r.merged} merged`);
  if (r.merged) ui.notifications?.info(`Codex: ${r.merged} location(s) had Party Notes changed on both sides; both versions were kept, the older under a divider.`);
  if (r.truncated) ui.notifications?.warn(`Codex: merged Party Notes for ${r.truncated} location(s) hit the length limit; the end of the older text was cut. See the console.`);
}
let reconcileTimer = null;
Hooks.on('updateJournalEntryPage', (page, _changes, _options, userId) => {
  if (_options?.agBulk === true || !isSharedNotesPage(page) || userId === game.user?.id || !isGM() || !(game.users?.activeGM?.isSelf ?? true)) return;
  clearTimeout(reconcileTimer);
  reconcileTimer = setTimeout(() => reconcileShared().catch(notifyError), 500);
});

// Keep an open window current when another client saves. Never clobber a GM's unsaved edits.
let pending = null;
function refresh() {
  clearTimeout(pending);
  pending = setTimeout(() => {
    const app = LocationsApp.instance;
    if (app?.rendered && !app.dirty && mayOpen()) app.render().catch(notifyError);
  }, 100);
}
// 0.20.4: a Manager bulk write (options.agBulk) wakes nothing; one refresh follows ashenGate.bulkFinished.
const isBulk = (...a) => a.some(x => x && typeof x === 'object' && x.agBulk === true);
for (const hook of ['createJournalEntry', 'updateJournalEntry', 'createJournalEntryPage', 'updateJournalEntryPage', 'deleteJournalEntryPage']) {
  Hooks.on(hook, (doc, ...rest) => { if (isBulk(...rest)) return; if ((doc.parent ?? doc).getFlag?.(MODULE_ID, 'role')) refresh(); });
}
Hooks.on('ashenGate.bulkFinished', () => { refresh(); listChanged(); });
// 0.28.0: the shops module says a shop's presentation may have changed; redraw the Shops cards. Merchants owns shops since Utilities 0.49.0
// (0.58.3: the Merchants hook is the one that fires now); Utilities' older hook stays for 0.48.x. Neither fires without its module.
for (const hook of ['ashen-gate-merchants.shopsChanged', 'ashen-gate-utilities.shopsChanged']) Hooks.on(hook, refresh);

// 0.52.0: GM-only "Add to Codex" in an item sheet's header menu (V13+/V14 ApplicationV2 header controls). Feature-detected: if the hook never fires or the
// entry shape differs, nothing else changes; the Things tab (drop an item, Add Thing…) always works.
Hooks.on('getHeaderControlsApplicationV2', (app, controls) => {
  try {
    const doc = app?.document;
    if (!isGM() || doc?.documentName !== 'Item' || !Array.isArray(controls) || !doc.uuid) return;
    if (controls.some(c => c?.action === 'agAddToCodex')) return;
    controls.push({icon: 'fa-solid fa-book-open', label: 'Add to Codex', action: 'agAddToCodex', visible: () => isGM(),
      onClick: () => {
        const api = game.modules.get(MODULE_ID)?.api;
        if (!api?.things) return;
        addItemWithNotice(api.things, doc.uuid, {notify: ui.notifications, open: id => api.openThing(id)}).catch(notifyError);
      }});
  } catch (err) { console.warn(`${MODULE_ID} |`, err); }
});

// 0.54.0: Reveal to… from outside the People tab (an NPC Actor sheet, a macro). GM only; the api re-checks.
async function openRevealDialog(id) {
  const people = game.modules.get(MODULE_ID)?.api?.people;
  if (!people) return null;
  const pick = await askRevealTo({entry: people.get(id), characters: people.characters()});
  if (!pick) return null;
  const result = await people.setRevealMany(id, {fields: pick.fields, mode: pick.mode, characters: pick.characters});
  ui.notifications?.info(result.message);
  const app = LocationsApp.instance;
  if (app?.rendered && app.tab === 'people') app.render().catch(notifyError);
  return result;
}
// GM-only "Reveal in People…" in the header menu of an NPC Actor sheet (feature-detected like Add to Codex; any problem leaves the sheet as it was).
Hooks.on('getHeaderControlsApplicationV2', (app, controls) => {
  try {
    const doc = app?.document;
    if (!isGM() || doc?.documentName !== 'Actor' || !Array.isArray(controls)) return;
    const def = rawFlag(doc, SOURCE_MODULE, 'source')?.definition;
    if (!isNpcDefinition(def) || controls.some(c => c?.action === 'agRevealInPeople')) return;
    controls.push({icon: 'fa-solid fa-address-book', label: 'Reveal in People…', action: 'agRevealInPeople', visible: () => isGM(),
      onClick: () => { openRevealDialog(def.id).catch(notifyError); }});
  } catch (err) { console.warn(`${MODULE_ID} |`, err); }
});
