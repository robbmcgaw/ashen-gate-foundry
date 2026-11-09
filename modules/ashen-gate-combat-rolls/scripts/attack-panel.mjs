/* ---- 0.40.0 Combat Rolls panel (0.41.0: extras wiring; 0.41.1: modes computed from the target and conditions; 0.42.0: healing, save and damage-only activities, history): the window and the dnd5e wiring. ----
   One small ApplicationV2 that takes the place of dnd5e's two roll dialogs for item/activity attacks. It is never opened by us: dnd5e's own
   rolling pipeline (BasicRoll.buildConfigure) asks `dialog.applicationClass.configure(config, dialog, message)` for the rolls, and in the pre-roll hooks
   (`dnd5e.preRollAttackV2`, `dnd5e.preRollDamageV2`) we hand it a class whose `configure` shows the panel instead. dnd5e then evaluates, posts the chat
   message and consumes ammunition exactly as before; we never call Activity#use, so uses and resources are consumed once, by dnd5e, in the use step.
   Fail-soft: any missing API or thrown error falls back to the dialog class dnd5e had chosen, with one console warning. */
import {ID, VERSION, escapeHTML as E} from './constants.mjs';
import {button, tip, focusKey, restoreFocus, refocusSoon, guardKeys} from './ui-parts.mjs';
import {bindRadioGroups} from './ag-html.mjs';
import {infoDialog, confirmDialog, confirmDanger} from './ag-dialogs.mjs';
import {
  SETTING, PANEL_ID, ADV, PANEL_DEFAULT_WIDTH, clampPosition, positionToSave, rollModeChoices, pickRollMode, preselectMode, modeReason,
  applyAdvantageChoice, applyCriticalChoice, FormValues, buildRolls, d20Summary, evaluateHit, tokensAdjacent, critDecision, criticalRangeText,
  buildEffects, sortEffects, EFFECT_SOURCE_LABEL, optionToggles, toggleText, afterAttack, transition, resultSentence, damageRows,
  toggleInitial, optionLines, optionFields, optionActions, applyOptionToggles, getOption
} from './attack-panel-core.mjs';
import {
  OPTION_GROUPS, hiddenGroups, applyCoverToTargets, consumedEffects, usedRiders, keptRoll, REPLACED_REMINDERS, rerollSources, findLucky
} from './panel-extras-core.mjs';
import {
  installExtraHooks, readMarkers, markRiderUsed, resetRider, worldFacts, coverBonuses, consumeEffect, spendInspiration, spendLuckPoint, endGrantEffect
} from './panel-extras.mjs';
import {computeAttackMode, dndFlags, whyLines, grantRows, consumeRequests, MODE_TEXT} from './roll-grants-core.mjs';
import {APPLIED_STATUSES} from './roll-grants-table.mjs';
import {saveText, findCastEntry} from './action-history-core.mjs';
import {recordAction, openHistory, allEntries, entries, showAllEnabled} from './action-history.mjs';
import {listHTML} from './action-history-core.mjs';
import {CAST_WAIT, mayTakeCast, rollFollows, offersRows, sameActivity, controlPatch, assignInto, copyPlain, castVerb, castSummaryLines, bypassReason} from './cast-core.mjs';
import {buildCastModel, patchFacts, CastUnsupported} from './cast-dnd5e.mjs';
import {castBodyHTML} from './cast-view.mjs';
import {normalizeLevel, buildTargetView, reasonChips, isRevealed, rights} from './visibility-core.mjs';
import {averageFormula, averageReason, toHitParts, attackTiles, effectTiles, footerModel, statusLine, AutoCloser, AUTO_CLOSE_MS, rerollBar, normalizeChoice, fmt1} from './surface-core.mjs';
import {rawTargetFacts} from './target-facts.mjs';
import {currentReveals, writeReveal, actionUsed, markActionUsed} from './reveal.mjs';
import {offersFor, requestEffects} from './effects.mjs';
import {createMultiattack} from './multiattack.mjs';
import {footerForRun} from './multiattack-core.mjs';
import {phaseBody, sequenceHTML} from './multiattack-view.mjs';
import {pendingReasons, closeCopy, reopenable, PENDING} from './pending-core.mjs';
import {setReopenProvider, notifyReopenChange, reopenInfo} from './closed-roll.mjs';
import {surfaceHTML, tilesHTML, contextHTML, resultHTML, targetsHTML, damageHTML, foldHTML, rerollBarHTML, historyPopHTML, maneuverHTML} from './surface-view.mjs';
import {maneuverOffer, diceLine, hitOverall, superiorityStatus} from './maneuver-core.mjs';
import {useManeuverItem} from './maneuver-use.mjs';
import {activityKind, rollableConfig, saveInfo, targetNames, rollSummary, entryOutcome, effectSummary, wordsFor} from './activity-kinds-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
let grantWarned = false, grantBridge = null;
let installed = false, warned = false, panel = null, session = null, sessionSeq = 0, positionTimer = null;
/** 0.5.2: the last roll that was closed (memory only, never saved), the answer to a close question in progress, the damage bonus a restarted damage roll carries over, and the panel's last content element. */
let closedRoll = null, confirming = null, carryBonus = null, lastContent = null;
const handled = new WeakSet();

/** One console warning per page load; dnd5e's own dialog runs instead. */
export function warnOnce(message, err) {
  if (warned) return false;
  warned = true;
  console.warn(`[${ID}] ${message} dnd5e's own roll dialogs are used instead.`, err ?? '');
  return true;
}
export function resetForTests() { multi.end(); templateHidden = null; historyWarned = false; grantWarned = false; grantBridge = null; warned = false; installed = false; session = null; panel = null; sessionSeq = 0; rerollSnoozed = false; maneuverSnoozed = false; closedRoll = null; confirming = null; carryBonus = null; lastContent = null; }
export const currentSession = () => session;

/* ---------- settings ---------- */
export const panelEnabled = () => safe(() => game.settings.get(ID, SETTING.ENABLED) !== false, false);
/** 0.2.0: what players may see of a target (a world setting the GM sets; the default shows hit or miss only) and whether the first hit reveals a target's AC. */
export const visibilityLevel = () => safe(() => normalizeLevel(game.settings.get(ID, SETTING.VISIBILITY)), 'hit');
export const autoReveal = () => safe(() => game.settings.get(ID, SETTING.AUTO_REVEAL) !== false, true);
/** Client settings of the one surface: close a few seconds after a roll, the remembered primary button, and whether the reroll offer shows at all. */
export const autoCloseOn = () => safe(() => game.settings.get(ID, SETTING.AUTO_CLOSE) !== false, true);
export const rollChoice = () => safe(() => normalizeChoice(game.settings.get(ID, SETTING.ROLL_CHOICE)), 'both');
/** "Don't ask again" lasts until Foundry reloads: it is kept in memory only, never saved, so the Reroll… offer returns the next time Foundry loads. The permanent switch is the option. */
let rerollSnoozed = false;
export const snoozeReroll = on => { rerollSnoozed = on === true; };
export const rerollSnoozedNow = () => rerollSnoozed;
/** 0.9.0: "Don't ask again" on the maneuver prompt lasts one Foundry session too (memory only). The permanent switch is the option "Offer maneuvers on a hit". */
let maneuverSnoozed = false;
export const snoozeManeuvers = on => { maneuverSnoozed = on === true; };
export const maneuversSnoozedNow = () => maneuverSnoozed;
export const maneuverSetting = () => safe(() => game.settings.get(ID, SETTING.MANEUVER_OFFER) !== false, true);
export const rerollOffer = () => !rerollSnoozed && safe(() => game.settings.get(ID, SETTING.REROLL_OFFER) !== false, true);
let revealBridge = null;
export const setRevealBridge = fn => { revealBridge = typeof fn === 'function' ? fn : null; };
/** 0.3.0 Multiattack: the flow lives in multiattack.mjs; these are the few things it needs from the panel. */
const multi = createMultiattack({
  getSession: () => session, setSession: v => { session = v; }, render: () => panel?.render?.(), showPanel: () => showPanel(), closePanel: () => closePanelQuietly(), warn: (m, e) => warnOnce(m, e),
  isOwner: a => a?.isOwner !== false,
  targetChoices: () => targetChoices(), focusTarget: uuid => safe(() => fromUuidSync(uuid, {strict: false})?.object?.setTarget?.(true, {releaseOthers: true, groupSelection: true}), null)
});
function targetChoices() {
  const list = safe(() => [...game.user.targets].map(t => { const d = t.document ?? t; return {value: d.uuid, label: d.name}; }), []);
  if (list.length) return list;
  return safe(() => canvas.tokens.placeables.filter(t => t.actor && t.document?.actorId !== session?.actor?.id).slice(0, 40).map(t => ({value: t.document.uuid, label: t.name})), []);
}
const closer = new AutoCloser({enabled: () => autoCloseOn(), onClose: () => closeFromTimer()});
/** 0.43.0: the Cast step (per user, default on). Off: dnd5e's own usage window, the rolls still use the panel. */
export const castStepEnabled = () => safe(() => game.settings.get(ID, SETTING.CAST) !== false, true);
export const hiddenOptions = () => safe(() => hiddenGroups(game.settings.get(ID, SETTING.HIDDEN)), []);
/** "Auto-detect advantage and disadvantage" (per user, default on): the target, the attacker's conditions and the situation. dnd5e's own advantage always shows. */
export const autoDetect = () => safe(() => game.settings.get(ID, SETTING.AUTO_MODE) !== false, true);
/** main.mjs hands in the GM request channel: (payload) => Promise. Without it a player's request cannot be sent and the panel says to remove the effect by hand. */
export const setGrantBridge = fn => { grantBridge = typeof fn === 'function' ? fn : null; };
const diceMemory = () => safe(() => game.settings.get(ID, SETTING.DICE) ?? {}, {});
const rememberedMode = () => safe(() => game.settings.get(ID, SETTING.MODE), '');
export function registerAttackPanelSettings() {
  game.settings.register(ID, SETTING.ENABLED, {name: 'Combat Rolls: Use the Combat Rolls panel', scope: 'client', config: false, type: Boolean, default: true});
  game.settings.register(ID, SETTING.VISIBILITY, {name: 'Combat Rolls: what players may see of a target', scope: 'world', config: false, type: String, default: 'hit', onChange: () => panel?.rendered && panel.render().catch(() => {})});
  game.settings.register(ID, SETTING.AUTO_REVEAL, {name: 'Combat Rolls: reveal a target\'s AC to players after the first hit', scope: 'world', config: false, type: Boolean, default: true});
  game.settings.register(ID, SETTING.AUTO_CLOSE, {name: 'Combat Rolls: close the panel a few seconds after a roll', scope: 'client', config: false, type: Boolean, default: true});
  game.settings.register(ID, SETTING.ROLL_CHOICE, {name: 'Combat Rolls: remembered Roll attack choice', scope: 'client', config: false, type: String, default: 'both'});
  game.settings.register(ID, SETTING.REROLL_OFFER, {name: 'Combat Rolls: offer a reroll with Lucky or Heroic Inspiration', scope: 'client', config: false, type: Boolean, default: true});
  game.settings.register(ID, SETTING.MANEUVER_OFFER, {name: 'Combat Rolls: offer maneuvers on a hit (Fighters)', scope: 'client', config: false, type: Boolean, default: true});
  game.settings.register(ID, SETTING.MODE, {name: 'Combat Rolls: Combat Rolls panel roll mode', scope: 'client', config: false, type: String, default: ''});
  game.settings.register(ID, SETTING.POSITION, {name: 'Combat Rolls: Combat Rolls panel position', scope: 'client', config: false, type: Object, default: {}});
  game.settings.register(ID, SETTING.HIDDEN, {name: 'Combat Rolls: Combat Rolls panel options you hide', scope: 'client', config: false, type: Object, default: {}});
  game.settings.register(ID, SETTING.AUTO_MODE, {name: 'Combat Rolls: Auto-detect advantage and disadvantage in the Combat Rolls panel', scope: 'client', config: false, type: Boolean, default: true});
  game.settings.register(ID, SETTING.CAST, {name: 'Combat Rolls: Combat Rolls panel starts with the Cast step', scope: 'client', config: false, type: Boolean, default: true});
  game.settings.register(ID, SETTING.DICE, {name: 'Combat Rolls: Combat Rolls panel remembered bonus dice', scope: 'client', config: false, type: Object, default: {}});
}

/* ---------- install ---------- */
/** What this dnd5e build lacks, as a list of names; empty when everything the panel needs is present. */
export function missingApis() {
  const m = [];
  if (typeof globalThis.Hooks?.on !== 'function') m.push('Hooks');
  if (globalThis.game?.system?.id !== 'dnd5e') m.push('dnd5e system');
  if (typeof globalThis.CONFIG?.Dice?.D20Roll?.fromConfig !== 'function') m.push('CONFIG.Dice.D20Roll');
  if (typeof globalThis.CONFIG?.Dice?.DamageRoll?.fromConfig !== 'function') m.push('CONFIG.Dice.DamageRoll');
  if (!globalThis.CONFIG?.ChatMessage?.modes) m.push('CONFIG.ChatMessage.modes');
  if (!globalThis.foundry?.applications?.api?.ApplicationV2) m.push('ApplicationV2');
  return m;
}
export function installAttackPanel() {
  if (installed) return true;
  const missing = missingApis();
  if (missing.length) { warnOnce(`The Combat Rolls panel needs ${missing.join(', ')}, which this world does not have.`); return false; }
  Hooks.on('dnd5e.preUseActivity', onPreUse);
  Hooks.on('dnd5e.postActivityConsumption', onPostConsume);
  Hooks.on('dnd5e.postUseActivity', onPostUse);
  Hooks.on('dnd5e.preCreateMeasuredTemplate', onPreTemplate);
  Hooks.on('dnd5e.preRollAttackV2', onPreAttack);
  Hooks.on('dnd5e.preRollDamageV2', onPreDamage);
  Hooks.on('dnd5e.postRollAttack', onPostAttack);
  Hooks.on('dnd5e.rollDamageV2', onPostDamage);
  Hooks.on('targetToken', onTargetsChanged);
  try { installExtraHooks(); } catch (e) { warnOnce('Once-per-turn markers could not be set up.', e); }
  installed = true;
  return true;
}

/* ---------- hooks ---------- */
const isAttackActivity = a => a?.type === 'attack' && typeof a.rollDamage === 'function' && a.item && typeof a.getActionType === 'function';
/* 0.42.0: heal, save and damage activities have no attack roll; dnd5e 6.0.6 rolls their healing or damage with Activity#rollDamage (HealActivity#rollDamage and
   SaveActivity#rollDamage only add message data and call the shared one), so the same `dnd5e.preRollDamageV2` hook and dialog class carry them. */
const diceApps = () => globalThis.dnd5e?.applications?.dice ?? {};
/** The dialog class dnd5e chose is its own default (or none), so the panel may stand in for it. A class set by another module is left alone. */
export function mayReplace(dialog, base) {
  if (!base) return false;
  return !dialog.applicationClass || dialog.applicationClass === base;
}
/** A stand-in for dnd5e's dialog class: dnd5e only calls `.configure(config, dialog, message)` and awaits the rolls. */
function adapter(kind, original) {
  return class AttackPanelAdapter { static configure(config, dialog, message) { return configureWith(kind, original, config, dialog, message); } };
}
export function onPreAttack(config, dialog, message) {
  try {
    if (!panelEnabled() || dialog?.configure === false || config?.agPanel) return;
    if (!isAttackActivity(config?.subject)) return;
    const base = diceApps().AttackRollConfigurationDialog;
    if (!mayReplace(dialog, base)) return;
    dialog.applicationClass = adapter('attack', base);
  } catch (e) { warnOnce('The Combat Rolls panel could not take over this attack roll.', e); }
}
export function onPreDamage(config, dialog, message) {
  try {
    if (!panelEnabled() || dialog?.configure === false) return;
    const activity = config?.subject;
    if (!isAttackActivity(activity) && !rollableConfig(config)) return;
    const base = diceApps().DamageRollConfigurationDialog;
    if (!mayReplace(dialog, base)) return;
    // Our own request for the damage step, or a damage roll from the chat card button or a macro.
    if (config.agPanel && !(session && session.id === config.agPanel)) return;
    dialog.applicationClass = adapter('damage', base);
  } catch (e) { warnOnce('The Combat Rolls panel could not take over this damage roll.', e); }
}
export function onPostAttack(rolls, data) {
  try {
    const s = session;
    if (!s || s.kind !== 'attack' || s.step !== 'rolling' || s.activity !== data?.subject) return;
    attackRolled(s, rolls);
  } catch (e) { warnOnce('The Combat Rolls panel could not show the attack result.', e); }
}

/**
 * 0.42.0: dnd5e calls `dnd5e.rollDamageV2(rolls, {subject})` once `Activity#rollDamage` has rolled and posted (module/documents/activity/mixin.mjs). A roll that did not
 * start from an attack in this panel (healing, a save spell, a damage activity, a chat card's Damage button) has nobody awaiting its rolls, so this is what moves the
 * panel to the result. An attack's own damage step finishes through its promise (startDamage), which also runs `finishDamage` once and only once.
 */
export function onPostDamage(rolls, data) {
  try {
    const s = session;
    if (!s || s.kind !== 'damage' || s.step !== 'rolling' || s.posting !== 'damage' || s.damageCall || s.activity !== data?.subject) return;
    finishDamage(s, rolls);
  } catch (e) { warnOnce('The Combat Rolls panel could not show the result.', e); }
}

/** The player picked other targets while the attack step is open: the computed mode follows (unless they chose a mode themselves). */
export function onTargetsChanged() {
  try {
    const s = session;
    if (!s || s.kind !== 'attack' || s.step !== 'attack' || !panel?.rendered) return;
    refreshAttackEffects(s);
    panel.render().catch?.(() => {});
  } catch (e) { logGrantOnce(e); }
}
function logGrantOnce(err) {
  if (grantWarned) return;
  grantWarned = true;
  try { console.warn(`[${ID}] Advantage from the target and conditions could not be worked out; only dnd5e's own advantage is used.`, err ?? ''); } catch { /* no console */ }
}

/* ---------- sessions ---------- */
function actorOf(activity) { return activity.actor ?? activity.item?.actor ?? null; }
function localize(key, fallback) { const v = safe(() => game.i18n.localize(key), key); return v && v !== key ? v : fallback; }
function statusName(s) {
  const c = globalThis.CONFIG?.DND5E?.conditionTypes?.[s] ?? globalThis.CONFIG?.statusEffects?.find?.(x => x.id === s);
  const n = c?.name ?? s;
  return localize(n, String(s).replace(/^./, x => x.toUpperCase()));
}
function currentTargets() {
  return safe(() => [...game.user.targets].map(t => {
    const doc = t.document ?? t, a = t.actor ?? doc.actor;
    return {name: doc.name, ac: a?.statuses?.has('coverTotal') ? null : a?.system?.attributes?.ac?.value ?? null, token: doc.uuid, actor: a?.uuid, statuses: new Set(a?.statuses ?? []),
      effects: safe(() => [...(a?.appliedEffects ?? a?.effects ?? [])], [])};
  }), []);
}
function targetsOf(message) {
  const descs = safe(() => [...(message?.system?.targets ?? [])], []);
  if (!descs.length) return message ? [] : currentTargets();
  return descs.map(d => {
    const tokenDoc = safe(() => fromUuidSync(d.token, {strict: false}), null);
    const a = tokenDoc?.actor ?? safe(() => fromUuidSync(d.actor, {strict: false}), null);
    return {name: d.name ?? tokenDoc?.name ?? '', ac: d.ac ?? null, token: d.token, actor: d.actor, statuses: new Set(a?.statuses ?? [])};
  });
}
function adjacency(message, target) {
  return safe(() => {
    const scene = canvas?.scene; if (!scene) return null;
    const att = scene.tokens.get(message?.speaker?.token); const tar = fromUuidSync(target.token, {strict: false});
    if (!att || !tar || tar.parent !== scene) return null;
    const size = canvas.grid.size;
    const rect = t => ({x: t.x, y: t.y, width: t.width * size, height: t.height * size});
    return tokensAdjacent(rect(att), rect(tar), {size, distance: scene.grid.distance, square: canvas.grid.type === CONST.GRID_TYPES.SQUARE});
  }, null);
}
const hasDamage = activity => Boolean((activity.damage?.parts?.length) || activity.item?.system?.properties?.has?.('amm'));

function newSession(kind, activity, original, config, dialog, message) {
  return {
    id: `agp-${++sessionSeq}`, kind, type: activityKind(activity), hist: null, step: kind === 'attack' ? 'attack' : 'damage', activity, item: activity.item, actor: actorOf(activity),
    original, config, dialog, message, resolveConfigure: null, configured: null, attack: null, damage: null, error: '',
    form: {situational: '', rollMode: '', mode: ADV.NORMAL, triple: false, toggles: {}, touched: {}, selects: {}, fields: {}, damageType: {}, damageSituational: {}},
    reroll: null, usedChips: [], usedRiderKeys: [], consumed: new Set(), ui: {fold: false, menu: false, hist: false, ask: false, source: '', open: {}, note: ''}, chain: false, autoDamage: false, forceCrit: false, revealedKeys: new Set(),
    effects: [], defaults: {}, grants: null, consumedGrants: new Set(), grantNotes: []
  };
}
function holdConfigure(s) {
  s.configured = new Promise(resolve => {
    let done = false;
    // Resolves once; also works after fallbackNow has detached it from the session.
    const fn = rolls => { if (done) return; done = true; if (s.resolveConfigure === fn) s.resolveConfigure = null; resolve(rolls); };
    s.resolveConfigure = fn;
  });
  return s.configured;
}

/** Shared entry for both steps. Always resolves with rolls (possibly none); falls back to dnd5e's class on any failure. */
async function configureWith(kind, original, config, dialog, message) {
  const fall = () => (original ?? CONFIG.Dice.D20Roll.DefaultConfigurationDialog).configure(config, dialog, message);
  if (handled.has(config)) return fall();
  handled.add(config);
  try {
    if (kind === 'damage' && session && config.agPanel === session.id && session.kind === 'attack') return await enterDamage(session, original, config, dialog, message);
    const cast = adoptCast(config.subject);
    cancelPending();
    closer.reset();
    const s = newSession(kind, config.subject, original, config, dialog, message);
    if (carryBonus && carryBonus.activity === config.subject) s.form.damageSituational = {...carryBonus.damageSituational};
    carryBonus = null;
    s.cast = cast;
    if (cast?.hist) { s.hist = cast.hist; s.origin = cast.hist.link?.origin ?? ''; }
    session = s;
    if (kind === 'attack') { if (!multi.link(s, config) && multi.active()) multi.end(); setupAttack(s); } else { setupDamage(s, config, dialog, message); }
    const promise = holdConfigure(s);
    await showPanel();
    if (s.multi && multi.isRollAll(s) && s.step === 'attack') submitAttack(s, {chain: true});
    return await promise;
  } catch (e) {
    warnOnce('The Combat Rolls panel hit an error.', e);
    const stale = session; session = null;
    stale?.resolveConfigure?.([]);
    closePanelQuietly();
    return fall();
  }
}
function cancelPending() {
  const s = session;
  if (s?.resolveConfigure) s.resolveConfigure([]);
  if (s?.castReject) { const r = s.castReject; s.castResolve = s.castReject = null; r(); }
  clearCastTimers(s);
  session = null;
  restoreFromTemplate();
}

/* ---------- cast step (0.43.0) ---------- */
/* Step 1 of the panel. `dnd5e.preUseActivity` hands us the usage config, the dialog config and the message config before dnd5e decides whether to show its own
   usage window. When that window is dnd5e's own ActivityUsageDialog and a window would show, `dialogConfig.applicationClass` becomes a stand-in whose static
   `create(activity, usageConfig, options)` shows the Cast step, merges the choices into the SAME usageConfig and resolves (or rejects, which cancels the use,
   exactly as closing dnd5e's window does). dnd5e then scales, consumes, begins concentration, posts the card and places the template itself, once. The panel
   never calls Activity#use. When the use is an attack, heal or damage activity, dnd5e then starts the roll and the same window carries on. */
const castBase = () => globalThis.dnd5e?.applications?.activity?.ActivityUsageDialog ?? null;
export function onPreUse(activity, usageConfig, dialogConfig, messageConfig) {
  lastCast = null; restoreFromTemplate();
  try {
    if (!panelEnabled() || !castStepEnabled()) return;
    const base = castBase();
    if (!mayTakeCast({activity, usageConfig, dialogConfig, messageConfig, base})) return;
    dialogConfig.applicationClass = castAdapter(base);
  } catch (e) { warnOnce('The Cast step could not take over this use.', e); }
}
function castAdapter(base) {
  return class AttackPanelCastAdapter { static create(activity, config, options) { return castWith(base, activity, config, options ?? {}); } };
}
let lastCast = null;
function clearCastTimers(s) { if (!s?.timers) return; clearTimeout(s.timers.stall); clearTimeout(s.timers.roll); s.timers = {}; }
function refreshCast(s) {
  try { s.model = buildCastModel(s.activity, s.draft, s.options); }
  catch (e) { if (!(e instanceof CastUnsupported)) throw e; s.error = 'Some details could not be read. Use dnd5e\'s dialogs from the window menu.'; }
  return s.model;
}
async function castWith(base, activity, config, options) {
  const fall = () => base.create(activity, config, options);
  let s, promise;
  try {
    if (bypassReason({usageConfig: config})) return fall();
    s = {id: `agp-${++sessionSeq}`, kind: 'cast', type: activity.type, hist: null, step: 'cast', activity, item: activity.item, actor: actorOf(activity), config, options, base,
      draft: copyPlain(config), patch: {}, model: null, error: '', cast: null, timers: {}, effects: [], grantNotes: [], ui: {fold: false, menu: false, hist: false, ask: false, source: '', open: {}, note: ''},
      form: {toggles: {}, touched: {}, selects: {}, fields: {}, damageType: {}, damageSituational: {}}};
    s.model = buildCastModel(activity, s.draft, options);
    if (s.model.empty) return config;
    promise = new Promise((resolve, reject) => { s.castResolve = resolve; s.castReject = reject; });
    cancelPending();
    closer.reset();
    session = s;
    await showPanel();
  } catch (e) {
    if (!(e instanceof CastUnsupported)) warnOnce('The Cast step hit an error.', e);
    if (s && session === s) { session = null; closePanelQuietly(); }
    return fall();
  }
  return promise;
}
/** Cast pressed: the choices go into dnd5e's own usage config, which dnd5e then uses. Nothing is consumed here. */
function castNow(s) {
  if (session !== s || s.step !== 'cast' || !s.castResolve) return;
  const m = s.model;
  const slotCost = s.draft.consume === true || Boolean(s.draft.consume?.spellSlot);
  if (m?.slots && m.slots.noneLeft && slotCost) { s.error = m.slots.noneText; panel?.render(); return; }
  if (m?.concentration?.begin && m.concentration.end && m.concentration.end !== s.draft.concentration?.end) assignInto(s.patch, {concentration: {end: m.concentration.end}});
  assignInto(s.config, s.patch);
  const c = m?.concentration, picked = m?.slots?.options.find(o => o.selected);
  const ended = c?.begin && c.end ? c.existing.find(e => e.value === c.end) : null;
  s.cast = {lines: castSummaryLines({slotLabel: picked?.levelLabel ?? '', scalingValue: m?.scaling?.value ?? null,
    concentration: c?.begin ? (ended ? `Ended concentration on ${ended.label}` : `Concentrating on ${s.item?.name ?? 'this'}`) : '', template: Boolean(m?.creation?.value)})};
  s.cast.entry = {spell: Boolean(s.activity?.isSpell), slot: picked?.levelLabel ?? '', began: c?.begin === true, endedLabel: ended?.label ?? '',
    template: Boolean(m?.creation?.value), costs: (m?.consumption?.rows ?? []).filter(r => r.kind === 'resource' && r.value).map(r => r.label)};
  lastCast = {activity: s.activity, cast: s.cast};
  s.error = ''; s.step = 'using';
  const resolve = s.castResolve; s.castResolve = s.castReject = null;
  s.timers.stall = setTimeout(() => castStalled(s), CAST_WAIT.stall);
  panel?.render();
  resolve(s.config);
}
function castChanged(s, ev) {
  const t = ev.target, name = t?.dataset?.agpCast; if (!name || !s.model) return;
  const patch = controlPatch(name, t.type === 'checkbox' ? t.checked : t.value, patchFacts(s.activity, s.draft, s.model));
  assignInto(s.draft, patch); assignInto(s.patch, patch);
  s.error = '';
  refreshCast(s);
  panel?.render();
}
/** dnd5e took the cost (or there was none): the stall timer is no longer needed. */
export function onPostConsume(activity) {
  try { const s = session; if (s?.kind === 'cast' && s.step === 'using' && sameActivity(s.activity, activity)) clearTimeout(s.timers.stall); } catch (e) { warnOnce('The Cast step could not follow the use.', e); }
}
/** dnd5e finished the use. A roll that follows (attack, heal, damage) adopts this window; otherwise the window shows the finished cast. */
/* 0.44.1: while the player aims a template the window steps aside. dnd5e 6.0.6 `_finalizeUsage` awaits TemplatePlacement.fromActivity, which fires
   `dnd5e.preCreateMeasuredTemplate` before the player is asked to place it and then awaits Foundry's `canvas.regions.placeRegions`; placed, cancelled or failed, it
   returns and `dnd5e.postUseActivity` fires next. So: minimize on the first, restore on the second. Only a window this cast is waiting in, and only if the
   player had not minimized it themselves. The placement itself is dnd5e's, untouched. */
let templateHidden = null;
export function onPreTemplate(activity) {
  try {
    const s = session, p = panel;
    if (!panelEnabled() || !s || s.kind !== 'cast' || s.step !== 'using' || !sameActivity(s.activity, activity) || !p?.rendered || typeof p.minimize !== 'function') return;
    if (!offersRows(s.activity)) { endCast(s); return; } // template-only or utility: nothing will be shown afterwards, so no window waits for it
    if (p.minimized === true) return; // the player's own choice stays
    templateHidden = {panel: p, session: s};
    Promise.resolve(p.minimize()).catch(() => { templateHidden = null; });
  } catch (e) { warnOnce('The Combat Rolls panel could not step aside for the template.', e); templateHidden = null; }
}
/** Brings the window back if (and only if) it was minimized for a template and is still minimized. Safe to call any time. */
function restoreFromTemplate() {
  const h = templateHidden; templateHidden = null;
  if (!h) return;
  try { if (h.panel === panel && h.panel.rendered && h.panel.minimized === true) Promise.resolve(h.panel.maximize()).catch(() => {}); } catch (e) { warnOnce('The Combat Rolls panel could not come back after the template.', e); }
}
export function onPostUse(activity, usageConfig, results) {
  restoreFromTemplate();
  if (panelEnabled()) void multi.startFromUse(activity, usageConfig);
  try { if (panelEnabled() && activity?.activation?.type === 'action' && actorOf(activity)?.isOwner !== false) Promise.resolve(markActionUsed(actorOf(activity))).catch(() => {}); } catch { /* the marker is a convenience */ }
  try { recordCast(activity, results, usageConfig); } catch (e) { logHistoryOnce(e); }
  try {
    const s = session;
    if (!s || s.kind !== 'cast' || s.step !== 'using' || !sameActivity(s.activity, activity)) return;
    clearCastTimers(s);
    s.usedActivity = activity; s.originId = results?.message?.id ?? '';
    if (rollFollows(activity, usageConfig)) s.timers.roll = setTimeout(() => finishCast(s), CAST_WAIT.roll); else finishCast(s);
  } catch (e) { warnOnce('The Cast step could not follow the use.', e); }
}
/** The finished use makes the ONE history entry of this use; the roll that follows fills it in. Never throws. */
/** The concentration line of the History entry, from what dnd5e did: `usageConfig.concentration.begin` after the use (dnd5e begins it and ends `.end`). */
export function concentrationText(entry, usageConfig, itemName) {
  const began = usageConfig?.concentration ? usageConfig.concentration.begin === true : entry?.began === true;
  if (!began) return '';
  return usageConfig?.concentration?.end && entry?.endedLabel ? `Ended concentration on ${entry.endedLabel}` : `Began concentration on ${itemName || 'this'}`;
}
function recordCast(activity, results, usageConfig) {
  const lc = lastCast;
  if (!lc || !lc.cast?.entry || lc.cast.hist || !sameActivity(lc.activity, activity)) return;
  const e = lc.cast.entry, kind = ['attack', 'heal', 'save', 'damage'].includes(activity.type) ? activity.type : 'cast';
  const fake = {id: 'x', activity, item: activity.item, actor: actorOf(activity)};
  lc.cast.hist = {id: `${safe(() => game.user.id, 'u')}-${Date.now().toString(36)}-c${++sessionSeq}`, ts: Date.now(), kind, item: {name: activity.item?.name ?? '', img: activity.item?.img || activity.img || ''},
    actor: fake.actor?.name ?? '', targets: [], attack: null, effect: null, save: saveInfo(activity, a => safe(() => CONFIG.DND5E.abilities[a]?.label, '') || a),
    cast: {slot: e.slot, concentration: concentrationText(e, usageConfig, activity.item?.name), template: e.template, spell: e.spell, costs: e.costs}, link: {origin: results?.message?.id ?? '', activity: activityKey(activity)}};
  recordAction(lc.cast.hist);
  lastCast = null;
}
/** A save spell has no roll of its own after the cast: its damage is rolled from this button (the same as the chat card's Damage button, through this panel). */
const canRollDamage = s => s.kind === 'cast' && s.type === 'save' && Boolean(s.activity?.damage?.parts?.length) && typeof (s.usedActivity ?? s.activity)?.rollDamage === 'function';
/** Rolls the damage of the cast that just finished on the activity as dnd5e left it (scaled); never calls Activity#use. The damage session adopts this window. */
async function rollDamageFromCast(s) {
  if (session !== s || s.step !== 'done' || !canRollDamage(s) || s.rollRequested) return;
  s.rollRequested = true; s.error = '';
  const a = s.usedActivity ?? s.activity;
  try {
    const message = s.originId ? {data: {system: {origin: s.originId}}} : {};
    await a.rollDamage({}, {}, message);
  } catch (e) { warnOnce('The damage roll could not start.', e); if (session === s) { s.rollRequested = false; s.error = 'The damage roll could not start. Use the Damage button on the chat card.'; panel?.render(); } return; }
  if (session === s && s.step === 'done') { s.rollRequested = false; panel?.render(); }
}
function finishCast(s) {
  if (session !== s || s.step !== 'using') return;
  clearCastTimers(s);
  if (!offersRows(s.usedActivity ?? s.activity)) { endCast(s); return; } // nothing to roll or show: the chat card is the result
  s.step = 'done'; panel?.render();
}
/** Ends a cast that has nothing more to offer: no timers, no minimized window left behind, the window closed. */
function endCast(s) { clearCastTimers(s); if (session === s) session = null; s.step = 'closed'; restoreFromTemplate(); closer.reset(); closePanelQuietly(); }
function castStalled(s) { if (session !== s || s.step !== 'using') return; restoreFromTemplate(); s.step = 'stalled'; panel?.render(); }
/** The roll that follows a cast takes this window over; returns the cast summary it carries, or null when no cast of this activity is waiting. */
function adoptCast(activity) {
  const s = session;
  if (!s || s.kind !== 'cast' || !(s.step === 'using' || (s.step === 'done' && s.rollRequested)) || !sameActivity(s.activity, activity)) return null;
  clearCastTimers(s); session = null;
  return s.cast ?? {lines: []};
}
function fallbackCast(s) {
  const resolve = s.castResolve, reject = s.castReject; if (!resolve) return;
  s.castResolve = s.castReject = null; assignInto(s.config, s.patch); session = null; s.step = 'closed';
  closePanelQuietly();
  Promise.resolve().then(() => s.base.create(s.activity, s.config, s.options)).then(resolve, reject);
}

/* ---------- attack step ---------- */
function attackFormValues(s) {
  const f = s.form, o = s.dialog.options ?? {}, v = {'roll.0.situational': f.situational};
  for (const key of ['ability', 'ammunition', 'attackMode', 'mastery']) if (f.selects[key] !== undefined) v[key] = f.selects[key];
  return new FormValues(v);
}
/** What a registry toggle's detect/apply/text see. */
function toggleCtx(s, step) {
  return {actor: s.actor, item: s.item, activity: s.activity, type: s.type ?? 'attack', targets: step === 'attack' ? currentTargets() : (s.attack?.targets ?? currentTargets()), step,
    mode: s.form.mode, adv: ADV, defaults: s.defaults, roll: null, crit: s.crit, allowCritical: s.allowCritical,
    form: s.form, config: s.config, attack: s.attack, rerollState: s.reroll, hidden: hiddenOptions(), memory: diceMemory(), auto: autoDetect(),
    facts: () => (s.facts ??= worldFacts({actor: s.actor, speaker: s.message?.data?.speaker, targets: currentTargets()})), env: envFor(s)};
}
/** What registry entries may ask of the world; every call is made by the panel, once, at the right moment. */
function envFor(s) {
  return {
    markers: () => readMarkers(s.actor), rollData: () => safe(() => s.item.getRollData(), {}), origin: uuid => safe(() => fromUuidSync(uuid, {strict: false}), null),
    resetRider: key => resetRider(s.actor, key).then(() => panel?.render()).catch(e => { s.error = 'The marker could not be cleared.'; warnOnce('Could not clear the Used this turn marker.', e); panel?.render(); })
  };
}
function attackBuild(s, {final = false, raw = false} = {}) {
  const f = s.form;
  const ctx = toggleCtx(s, 'attack');
  return buildRolls({
    process: s.config, RollType: CONFIG.Dice.D20Roll, buildConfig: s.dialog.options?.buildConfig, form: attackFormValues(s), app: panel,
    finalize: raw ? null : work => {
      for (const r of work.rolls ?? []) applyAdvantageChoice(r, {mode: f.mode, triple: false}, ADV);
      applyOptionToggles('attack', ctx, work, f.toggles);
    }
  });
}
function setupAttack(s) {
  const o = s.dialog.options ?? {};
  const f = s.form;
  for (const [key, list] of [['ability', o.abilityOptions], ['ammunition', o.ammunitionOptions], ['attackMode', o.attackModeOptions], ['mastery', o.masteryOptions]]) {
    if (Array.isArray(list) && list.length) f.selects[key] = s.config[key] ?? list[0]?.value;
  }
  f.mode = preselectMode(s.config.rolls, ADV);
  s.dnd = dndFlags(s.config.rolls, ADV);
  const raw = attackBuild(s, {raw: true});
  s.defaults = {elvenAccuracy: raw[0]?.options?.elvenAccuracy === true};
  f.toggles.tripleAdvantage = s.defaults.elvenAccuracy;
  f.rollMode = pickRollMode(rememberedMode(), rollModeChoices(CONFIG.ChatMessage.modes), s.message.rollMode ?? safe(() => CONFIG.Dice.BasicRoll.getMessageMode(), 'public'));
  seedToggles(s, 'attack');
  seedToggles(s, 'damage');
  refreshAttackEffects(s);
}
/** The mode from every source (see roll-grants-core.mjs). It never throws: on a failure only dnd5e's own choice is used and one warning is logged. */
function computeGrants(s) {
  const mode = s.form.selects.attackMode ?? s.config.attackMode;
  const auto = autoDetect();
  const targets = auto ? currentTargets() : [];
  try {
    const facts = auto ? (s.facts = worldFacts({actor: s.actor, speaker: s.message?.data?.speaker, targets})) : {};
    s.grants = computeAttackMode({
      dnd: s.dnd ?? dndFlags(s.config.rolls, ADV), auto, actionType: safe(() => s.activity.getActionType(mode)), facts,
      attacker: {statuses: safe(() => [...(s.actor?.statuses ?? [])], []), effects: safe(() => [...(s.actor?.appliedEffects ?? s.actor?.effects ?? [])], [])},
      targets: targets.map(t => ({key: t.token, name: t.name, actor: t.actor, statuses: t.statuses, effects: t.effects})), range: safe(() => s.item?.system?.range, {})
    });
    if (!s.form.touched.mode) s.form.mode = s.grants.mode;
  } catch (e) {
    logGrantOnce(e);
    s.grants = null;
    if (!s.form.touched.mode) s.form.mode = preselectMode(s.config.rolls, ADV);
  }
  return s.grants;
}
/** Initial checked states of registry toggles that are not seeded elsewhere. */
function seedToggles(s, step) {
  const ctx = toggleCtx(s, step);
  for (const t of optionToggles(step, ctx)) {
    if (t.kind !== 'toggle' || t.id === 'tripleAdvantage' || t.id === 'critical' || s.form.toggles[t.id] !== undefined) continue;
    s.form.toggles[t.id] = toggleInitial(t, ctx).checked;
  }
}
function refreshAttackEffects(s) {
  computeGrants(s);
  const ab = s.form.selects.ability ?? s.config.ability, mode = s.form.selects.attackMode ?? s.config.attackMode;
  s.effects = sortEffects([...buildEffects({kind: 'attack', actor: s.actor, item: s.item, activity: s.activity, actionType: safe(() => s.activity.getActionType(mode)), ability: ab, targets: currentTargets(), statusName, ...skipFor()}), ...(s.grants ? grantRows(s.grants) : [])]);
}
const skipFor = () => (autoDetect() ? {skipAttacker: APPLIED_STATUSES.attacker, skipTarget: APPLIED_STATUSES.target} : hiddenOptions().includes('reminders') ? {} : {skipAttacker: REPLACED_REMINDERS.attacker, skipTarget: REPLACED_REMINDERS.target});
/** `chain`: roll the damage by itself after a hit (the remembered "Roll attack and damage"); `normal`: ignore advantage and disadvantage for this roll. */
function submitAttack(s, {chain, normal = false} = {}) {
  if (s.step !== 'attack') return;
  s.chain = chain === undefined ? rollChoice() === 'both' : chain === true;
  if (normal) { s.form.mode = ADV.NORMAL; s.form.touched.mode = true; }
  s.ui.menu = false; s.ui.note = '';
  refreshAttackEffects(s);
  s.rolledGrants = s.grants;
  const rolls = attackBuild(s, {final: true});
  s.usedChips = consumedEffects(optionToggles('attack', toggleCtx(s, 'attack')), s.form.toggles);
  s.message.rollMode = s.form.rollMode;
  saveRollMode(s.form.rollMode);
  s.step = transition(s.step, 'rolled');
  panel?.render();
  s.resolveConfigure?.(rolls);
}

/* ---------- result step ---------- */
/** Reads the posted attack rolls into the panel's result (also used again after a reroll). Cover on the targets changes the AC the hit test sees, never the roll. */
function setAttackResult(s, rolls, extra = {}, fallbackTargets = null) {
  const roll = rolls?.[0];
  const msg = roll?.parent ?? null;
  const d = d20Summary(roll);
  const found = targetsOf(msg);
  const rawTargets = found.length || !fallbackTargets ? found : fallbackTargets;
  const targets = applyCoverToTargets(rawTargets, coverOverrides(s), coverBonuses());
  const hit = evaluateHit({total: roll?.total, natural: d.natural, isCritical: roll?.isCritical === true, isFumble: roll?.isFumble === true, targets});
  hit.rows.forEach((r, i) => { r.statuses = targets[i]?.statuses ?? new Set(); r.adjacent = adjacency(msg, targets[i] ?? {}); });
  s.attack = {rolls, roll, message: msg, d20: d, hit, targets, total: roll?.total, isCritical: roll?.isCritical === true, isFumble: roll?.isFumble === true, formula: roll?.formula ?? '', rawTargets, ...extra};
}
/** The manual cover choices, keyed by target token. */
function coverOverrides(s) {
  const out = {};
  for (const [k, v] of Object.entries(s.form.fields)) if (k.startsWith('cover:') && v) out[k.slice(6)] = v;
  return out;
}
function attackRolled(s, rolls) {
  setAttackResult(s, rolls);
  s.step = transition('rolling', 'result');
  s.error = '';
  consumeUsedChips(s);
  endGrants(s);
  recordAttack(s);
  revealHits(s);
  const hold = syncManeuver(s);
  const next = hold ? 'result' : afterAttack({overall: s.attack.hit.overall, hasDamage: hasDamage(s.activity), auto: s.chain});
  if (next === 'damage') { s.autoDamage = true; startDamage(s); } else { panel?.render(); afterTerminal(s); }
}
/* ---------- maneuver prompt (0.9.0) ---------- */
/** The prompt's model for a session, or null: a Fighter with maneuvers that this user owns, a hit, the setting on and not muted for this session. Never throws. */
function maneuverModelFor(s) {
  return safe(() => {
    if (!s || s.kind !== 'attack' || s.step !== 'result' || !s.attack || !hitOverall(s.attack.hit.overall)) return null;
    const offer = maneuverOffer({actor: s.actor, owner: s.actor?.isOwner === true, enabled: maneuverSetting(), snoozed: maneuverSnoozed});
    if (!offer || !s.mv || !['open', 'busy', 'used'].includes(s.mv.state)) return null;
    return {offer, state: s.mv.state, name: s.mv.name, error: s.mv.error, dice: diceLine(offer)};
  }, null);
}
/** The prompt's model for drawing: the first draw of a prompt carries `fresh`, so its attention highlight plays once and not on every re-render. */
function freshManeuver(s) {
  const m = maneuverModelFor(s);
  if (m && m.state === 'open' && !s.mv.seen) { s.mv.seen = true; return {...m, fresh: true}; }
  return m;
}
/**
 * Opens the prompt for this hit (once per attack) and says whether the remembered "Roll attack and damage" must wait for the player's choice. It waits only when
 * the prompt is shown with dice left; with none left, or inside "Roll all remaining attacks", the damage goes on as before. A miss, the setting off or a
 * muted session leaves everything exactly as it was.
 */
function syncManeuver(s) {
  try {
    if (!s || s.kind !== 'attack' || !s.attack || !hitOverall(s.attack.hit.overall)) return false;
    const offer = maneuverOffer({actor: s.actor, owner: s.actor?.isOwner === true, enabled: maneuverSetting(), snoozed: maneuverSnoozed});
    if (!offer) return false;
    if (!s.mv) s.mv = {state: 'open'};
    const wait = s.mv.state === 'open' && s.chain && !offer.disabled && !(s.multi && multi.isRollAll(s));
    if (wait) s.mvHold = true;
    return s.mvHold === true && s.mv.state === 'open';
  } catch (e) { warnOnce('The maneuver prompt could not be checked.', e); return false; }
}
/** The player is done with the prompt (a maneuver used, No maneuver, Don't ask again): a held "attack and damage" goes on to the damage. */
/** Re-renders, then puts focus on a control that is still there: the swap's own fallback picks the first input, and after a prompt the player's next step is the primary button. */
async function renderThenFocus(selector) {
  try { await panel?.render(); } catch { /* the window is closing */ }
  const root = lastContent ?? panel?.element;
  safe(() => root?.querySelector?.(selector)?.focus?.({preventScroll: true}), null);
}
function maneuverDone(s) {
  const held = s.mvHold === true; s.mvHold = false;
  if (session !== s) return;
  if (held && s.step === 'result') { s.error = ''; s.autoDamage = true; startDamage(s); } else void renderThenFocus('[data-agp-primary]:not([disabled])');
}
/** Uses one maneuver through dnd5e's own Item use (it spends the Superiority Die and posts its card). Only a click gets here; the panel never uses one by itself. */
async function useManeuver(s, id) {
  if (session !== s || s.mv?.state !== 'open') return false;
  const model = maneuverModelFor(s);
  const pick = model?.offer.options.find(o => o.id === id);
  const item = pick ? s.actor?.items?.get?.(id) : null;
  if (!pick || !item || model.offer.disabled || typeof item.use !== 'function') return false;
  s.mv = {state: 'busy', name: pick.name};
  panel?.render();
  let ok = false, error = '';
  try { ok = Boolean(await useManeuverItem(item)); }
  catch (e) { warnOnce('A maneuver could not be used.', e); error = `${pick.name} could not be used.`; }
  if (session !== s) return ok;   // the player started another roll meanwhile; nothing more to do here
  if (ok) { s.mv = {state: 'used', name: pick.name}; maneuverDone(s); return true; }
  s.mv = {state: 'open', error: error || `dnd5e did not use ${pick.name}; it may have said why. Choose another or continue.`};
  void renderThenFocus('[data-action="agp-mv-use"]:not([disabled]), [data-action="agp-mv-skip"]');
  return false;
}
/** Bardic Inspiration and similar are used up once, after dnd5e has rolled with them. */
function consumeUsedChips(s) {
  for (const id of s.usedChips) {
    if (s.consumed.has(id)) continue;
    s.consumed.add(id);
    Promise.resolve(consumeEffect(s.actor, id)).catch(e => warnOnce('A used bonus die could not be marked as used.', e));
  }
  s.usedChips = [];
}

/**
 * A one-time grant (Guiding Bolt) ends with the attack roll made against its holder, hit or miss (2024 text: "the next attack roll made against it ... has
 * Advantage"). It is asked for once per effect and never fails the roll: a GM or the owner removes it directly, anyone else asks the GM client, and with no GM
 * connected the panel says to remove it by hand. Rerolls come through setAttackResult, not here, and `consumedGrants` is set before anything is awaited.
 */
function endGrants(s) {
  const list = consumeRequests(s.rolledGrants, s.consumedGrants);
  for (const c of list) {
    s.consumedGrants.add(c.effectUuid);
    Promise.resolve(endOne(s, c)).then(note => { if (note) { s.grantNotes.push(note); panel?.render?.(); } }).catch(e => {
      warnOnce('A one-time effect on the target could not be ended.', e);
      s.grantNotes.push(`Remove the ${c.effectName} on ${c.targetName} yourself: it could not be ended automatically.`); panel?.render?.();
    });
  }
}
async function endOne(s, c) {
  const effect = safe(() => fromUuidSync(c.effectUuid, {strict: false}), null);
  const mine = game.user?.isGM === true || effect?.parent?.isOwner === true;
  if (mine && effect) { await endGrantEffect(effect); return `${c.effectName} on ${c.targetName} has ended.`; }
  const gmOn = safe(() => [...game.users].some(u => u.isGM && u.active), false);
  if (!gmOn || !grantBridge) return `Remove the ${c.effectName} on ${c.targetName} yourself (no GM connected).`;
  const messageId = s.attack?.message?.id;
  if (!messageId) return `Remove the ${c.effectName} on ${c.targetName} yourself (the attack message was not found).`;
  try { await grantBridge({messageId, effectUuid: c.effectUuid}); return `${c.effectName} on ${c.targetName} has ended.`; }
  catch (e) { return `The ${c.effectName} on ${c.targetName} was not ended (${e?.message || 'the GM client refused'}). Ask your GM to remove it.`; }
}

/** The first hit on a target shows its AC to players for the rest of the combat. A GM client writes the flag itself; a player's client asks the GM client, which checks the hit. */
function revealHits(s) {
  if (!autoReveal()) return;
  for (const r of s.attack?.hit.rows ?? []) {
    if (r.hit !== true || !r.token || s.revealedKeys.has(r.token)) continue;
    s.revealedKeys.add(r.token);
    const call = isGM() ? writeReveal(r.token) : (revealBridge && s.attack?.message?.id ? revealBridge({messageId: s.attack.message.id, targetUuid: r.token}) : null);
    Promise.resolve(call).catch(e => warnOnce('A target\'s AC could not be revealed.', e));
  }
}
/* ---------- closing (0.2.0) ---------- */
function closeFromTimer() {
  const s = session;
  if (!s || !terminalState(s) || pendingOf(s).length) return; // 0.5.2: a roll with something still to do never closes by itself
  rememberClosed(s);
  session = null; closePanelQuietly(); multi.end();
}
/** Done: close the panel now (the unguarded step; requestClose asks first when something is pending). */
function doneNow() { closer.stop(); const s = session; if (s && s.step !== 'rolling') { rememberClosed(s); session = null; } closePanelQuietly(); multi.end(); }

/* ---------- pending rolls and the close question (0.5.2) ---------- */
/** True while an effect offer of a hit has not been sent to the GM (a player's "Ask the GM to apply"). */
const effectOfferOpen = s => safe(() => {
  if (s.kind !== 'attack' || !s.attack?.message || s.attack.hit.overall === 'miss') return false;
  const asked = s.ui.fx ?? {};
  return offersFor(s.attack.message).some(o => !asked[`${o.targetKey}`]);
}, false);
/** The facts pendingReasons judges, taken from a session. */
export function pendingFacts(s) {
  if (!s) return null;
  return {kind: s.kind, step: s.step, hasDamage: s.kind === 'attack' ? hasDamage(s.activity) : true, overall: s.attack?.hit.overall ?? 'unknown', hasAttack: Boolean(s.attack),
    canRollDamage: s.kind === 'cast' && canRollDamage(s), damageRolled: Array.isArray(s.damageResult) && s.damageResult.length > 0,
    rerollOpen: s.ui?.ask === true && rerollSourcesFor(s).length > 0 && !s.reroll?.done, effectsOpen: effectOfferOpen(s)};
}
/** Why closing this session would lose something (see pending-core.mjs); empty when nothing is pending. Never throws. */
export const pendingOf = s => safe(() => pendingReasons(pendingFacts(s)), []);
/** Keeps a roll that is being closed, in memory, so Reopen last roll can bring it back (pending, or to show its result). */
function rememberClosed(s) {
  try {
    if (!s || s.kind === 'multi' || !reopenable(pendingFacts(s))) return;
    closedRoll = {session: s, pending: pendingOf(s)};
    notifyReopenChange();
  } catch { /* the roll is simply not kept */ }
}
/** The question shown before a pending roll closes. Esc, the window X, Close and Done share one answer while it is open. 'Keep rolling' is the default button. */
function confirmClose(s) {
  if (confirming) return confirming;
  const copy = closeCopy(pendingOf(s), {healing: s.type === 'heal'});
  confirming = (async () => {
    try { return await confirmDanger(copy.body, {title: copy.title, yes: copy.close, no: copy.keep}); } catch { return false; } finally { confirming = null; }
  })();
  return confirming;
}
function returnFocus(opener) {
  const root = lastContent ?? panel?.element;
  if (!root) return;
  const key = opener && root.contains?.(opener) ? focusKey(opener) : null;
  refocusSoon(root, [key, '[data-agp-primary]:not([disabled])', 'form input:not([data-action="agp-mv-dontask"]), form select'], {every: 50, tries: 10});
}
/**
 * Close or Done pressed, Esc, or the window's X: when a roll is pending the player is asked first and 'Keep rolling' leaves everything as it was
 * (focus goes back to the control that was used). Resolves true when the panel was closed.
 */
export async function requestClose(s = session, {via = 'close'} = {}) {
  if (!s || s !== session) { via === 'done' ? doneNow() : cancel(); return true; }
  if (pendingOf(s).length) {
    const opener = globalThis.document?.activeElement ?? null;
    if (!(await confirmClose(s))) { returnFocus(opener); return false; }
    if (session !== s) return true;
  }
  if (via === 'done') doneNow(); else cancel();
  return true;
}
/** Arms or holds the auto-close timer to match what is on screen: it runs only on a finished roll, and waits while a menu, the History or the reroll bar is open. */
export function syncCloser() {
  const s = session;
  if (!s || !terminalState(s)) { closer.stop(); closer.key = ''; return; }
  if (pendingOf(s).length) { closer.stop(); closer.key = ''; return; }
  const hold = s.ui.menu || s.ui.hist || ['open', 'busy'].includes(maneuverModelFor(s)?.state) || (s.ui.ask && rerollSourcesFor(s).length > 0 && !s.reroll?.done) || s.ui.fold || s.reroll?.busy;
  if (hold) closer.pause(); else if (closer.paused) closer.resume();
  closer.start(`${s.id}:${s.step}:${s.attack?.hit.overall ?? ''}:${s.reroll?.source ?? ''}`);
}

/* ---------- reopen last roll (0.5.2) ---------- */
/** What the History window shows about the last closed roll. */
function closedInfo() {
  const c = closedRoll;
  if (!c) return {available: false, pending: false, label: ''};
  const s = c.session, reasons = pendingOf(s), word = s.type === 'heal' ? 'healing' : 'damage';
  const name = s.item?.name ?? (s.type === 'heal' ? 'Healing' : 'Attack');
  const text = reasons.some(r => [PENDING.HIT, PENDING.DAMAGE, PENDING.SAVE].includes(r)) ? `${word} not rolled yet` : reasons.length ? 'still has an offer open' : 'result';
  return {available: true, pending: reasons.length > 0, label: `${name}: ${text}`};
}
/**
 * Brings the last closed roll back. A roll that was still pending comes back at its step (an attack that hit, at Result with Roll damage; a save spell, at its
 * Roll damage button; a damage or healing roll that was set up, as a fresh damage step with the same bonus); a finished one shows its result and stays open
 * until it is closed. Never replaces a roll that is open now. Resolves true when a panel was shown.
 */
export async function reopenClosedRoll() {
  const c = closedRoll;
  if (!c) return false;
  try {
    if (session) { await showPanel(); safe(() => ui.notifications.info('Finish or close the roll that is open first.'), null); return false; }
    const s = c.session;
    closedRoll = null; notifyReopenChange();
    if (s.kind === 'damage' && s.step === 'damage' && typeof s.activity?.rollDamage === 'function') {
      // dnd5e's roll was cancelled with the window; start the same roll again and carry the typed bonus over.
      const cfg = {};
      for (const k of ['ability', 'attackMode', 'ammunition', 'isCritical']) if (s.config?.[k] !== undefined) cfg[k] = s.config[k];
      const origin = originOf(s.damage?.message ?? s.message);
      carryBonus = {activity: s.activity, damageSituational: {...s.form.damageSituational}};
      Promise.resolve(s.activity.rollDamage(cfg, {}, origin ? {data: {system: {origin}}} : {})).catch(e => { carryBonus = null; warnOnce('The damage roll could not be reopened.', e); });
      return true;
    }
    if (s.kind === 'attack' && (s.step === 'damage' || s.step === 'rolling')) { s.step = 'result'; s.damageCall = null; s.posting = null; s.resolveConfigure = null; s.autoDamage = false; }
    if (s.kind === 'cast') s.rollRequested = false;
    s.ui.menu = s.ui.hist = s.ui.ask = false;
    closer.reset(); closer.keep();
    session = s;
    await showPanel();
    return true;
  } catch (e) { warnOnce('The last roll could not be reopened.', e); return false; }
}
setReopenProvider({info: closedInfo, open: reopenClosedRoll});

/* ---------- reroll ---------- */
const rerollSentence = (id, kept, total) => (id === 'lucky' ? `Rolled again with Lucky: ${kept === 'after' ? `the new total ${total} is kept` : `the earlier roll is kept (the new total ${total} was lower)`}.` : `Rerolled with Heroic Inspiration: the new total ${total} is used.`);
/**
 * Rolls the same attack again through dnd5e's own roll classes (not Activity#use or rollAttack, so ammunition is not used again), posts it marked as a reroll,
 * updates the result, and only then spends the source. One reroll per attack; the lock is set before anything is awaited, so a second click does nothing.
 */
async function rerollAttack(s, sourceId) {
  if (session !== s || s.step !== 'result' || !s.attack || s.reroll) return false;
  const label = sourceId === 'lucky' ? 'Lucky' : 'Heroic Inspiration';
  s.reroll = {busy: true, source: sourceId};
  s.error = '';
  panel?.render();
  try {
    const before = s.attack;
    const rolls = attackBuild(s, {final: true});
    for (const r of rolls) await r.evaluate();
    const data = foundry.utils.deepClone(s.message?.data ?? {});
    data.flavor = `${data.flavor ?? `${s.item?.name ?? ''} - Attack Roll`} (Reroll: ${label})`;
    data.flags = {...(data.flags ?? {}), [ID]: {...(data.flags?.[ID] ?? {}), reroll: {source: sourceId, of: before.message?.id ?? null}}};
    const msgConfig = {create: true, rollMode: s.form.rollMode, data};
    await CONFIG.Dice.D20Roll.buildPost(rolls, s.config, msgConfig);
    const after = {total: rolls[0]?.total};
    const keep = keptRoll(sourceId, before, after);
    if (keep === 'after') setAttackResult(s, rolls, {}, before.rawTargets); else s.attack = {...before, otherTotal: after.total};
    let spendError = '';
    try {
      const ok = sourceId === 'lucky' ? await spendLuckPoint(findItem(s, 'lucky')) : await spendInspiration(s.actor);
      if (!ok) spendError = `${label} could not be marked as used. Update your character sheet.`;
    } catch (e) { warnOnce(`${label} could not be marked as used.`, e); spendError = `${label} could not be marked as used. Update your character sheet.`; }
    recordAttack(s, [rollSummary(before.d20, before.total, 'First roll', keep === 'before'), rollSummary(d20Summary(rolls[0]), after.total, 'Reroll', keep === 'after')]);
    s.reroll = {done: true, source: sourceId, sentence: rerollSentence(sourceId, keep, after.total)};
    s.error = spendError;
    revealHits(s);
    if (s.chain && hasDamage(s.activity) && ['hit', 'mixed'].includes(s.attack.hit.overall) && !syncManeuver(s)) { s.autoDamage = true; startDamage(s); return true; }
  } catch (e) {
    warnOnce('The Combat Rolls panel could not reroll the attack.', e);
    s.reroll = null; s.error = 'The reroll could not be made, and nothing was spent.';
  }
  panel?.render();
  return true;
}
function findItem(s, identifier) {
  return safe(() => [...s.actor.items].find(i => (i.system?.identifier || i.identifier) === identifier || String(i.name).toLowerCase() === identifier), null);
}
function originId(s) { return s.attack?.message?.system?.origin?.id ?? s.attack?.message?.id; }
function startDamage(s) {
  if (s.damageCall) return;
  const o = s.attack?.roll?.options ?? {};
  const ammo = o.ammunition ? safe(() => s.actor?.items?.get(o.ammunition), null) : null;
  const crit = critFor(s).checked;
  s.step = 'damage'; s.damage = null;
  const origin = originId(s);
  const call = s.activity.rollDamage(
    {ability: o.ability, ammunition: ammo ?? undefined, attackMode: o.attackMode, isCritical: crit, agPanel: s.id},
    {}, origin ? {data: {system: {origin}}} : {}
  );
  s.damageCall = Promise.resolve(call).then(rolls => finishDamage(s, rolls)).catch(e => {
    warnOnce('The Combat Rolls panel could not roll the damage.', e);
    s.error = 'The damage roll could not start. Use dnd5e\'s damage button on the chat card.'; s.step = 'result'; s.damageCall = null; panel?.render();
  });
  panel?.render();
}
function critFor(s) {
  const a = s.attack;
  const targets = (a?.hit.rows ?? []).map(r => ({name: r.name, statuses: r.statuses ?? [], adjacent: r.adjacent ?? null, hit: r.hit}));
  const threshold = criticalRangeText(safe(() => s.activity.criticalThreshold));
  const fromChat = s.kind === 'damage' && s.config.isCritical === true;
  const d = critDecision({attackCritical: a ? a.isCritical : fromChat, attackHit: a ? (a.hit.overall === 'unknown' ? null : a.hit.overall !== 'miss') : null, targets, threshold});
  if (fromChat && !d.reasons.length) d.reasons.push('dnd5e marked the attack on the chat card as a critical hit.');
  if (s.forceCrit) d.reasons.push('You chose Roll damage as a critical hit.');
  return {...d, checked: d.checked || fromChat || s.forceCrit === true};
}

/* ---------- damage step ---------- */
function setupDamage(s, config, dialog, message) {
  s.damage = {config, dialog, message};
  s.targetNames = safe(() => targetNames(message), []);
  s.form.rollMode = pickRollMode(rememberedMode(), rollModeChoices(CONFIG.ChatMessage.modes), message.rollMode ?? safe(() => CONFIG.Dice.BasicRoll.getMessageMode(), 'public'));
  const crit = critFor(s);
  s.crit = crit; s.form.crit = crit.checked;
  s.allowCritical = config.critical?.allow !== false;
  s.step = 'damage';
  s.effects = sortEffects(buildEffects({kind: 'damage', actor: s.actor, item: s.item, activity: s.activity, actionType: safe(() => s.activity.getActionType(config.attackMode)), ability: config.ability, targets: [], statusName}));
  seedToggles(s, 'damage');
  s.damageRolls = damageBuild(s);
}
async function enterDamage(s, original, config, dialog, message) {
  s.original = original; s.config = config; s.dialog = dialog; s.message = message;
  s.form.damageType = {}; // the situational damage bonus typed on the attack face or the result is kept: it is the one source of truth
  setupDamage(s, config, dialog, message);
  const promise = holdConfigure(s);
  await showPanel();
  // One click rolled the attack and damage (or Roll damage was pressed): carry straight on, unless a choice (a damage type) needs the player first.
  const needsChoice = damageRows(s.damageRolls ?? [], safe(() => foundry.utils.mergeObject(CONFIG.DND5E.damageTypes, CONFIG.DND5E.healingTypes, {inplace: false}), {})).some(r => r.choices.length) || optionToggles('damage', toggleCtx(s, 'damage')).some(t => t.detail?.needsDice && !t.detail.used && s.form.toggles[t.id] && !s.form.fields[`riderDice:${t.detail.key}`]);
  if (s.autoDamage && !needsChoice && s.step === 'damage') submitDamage(s);
  return promise;
}
function damageFormValues(s) {
  const v = {};
  for (const [i, t] of Object.entries(s.form.damageType)) v[`roll.${i}.damageType`] = t;
  for (const [i, t] of Object.entries(s.form.damageSituational)) v[`roll.${i}.situational`] = t;
  return new FormValues(v);
}
function damageBuild(s) {
  return buildRolls({process: s.config, RollType: CONFIG.Dice.DamageRoll, buildConfig: s.dialog.options?.buildConfig, form: damageFormValues(s), app: panel,
    finalize: work => {
      // Extras first (a grip change rebuilds the rolls), the critical flag last so every roll, added ones included, carries it.
      applyOptionToggles('damage', toggleCtx(s, 'damage'), work, s.form.toggles, {skip: ['critical']});
      applyCriticalChoice(work, s.allowCritical !== false && s.form.crit === true);
    }});
}
function submitDamage(s) {
  if (s.step !== 'damage') return;
  const rolls = damageBuild(s);
  s.usedRiderKeys = usedRiders(optionToggles('damage', toggleCtx(s, 'damage')), s.form.toggles);
  s.message.rollMode = s.form.rollMode;
  saveRollMode(s.form.rollMode);
  s.step = 'rolling'; s.posting = 'damage';
  panel?.render();
  s.resolveConfigure?.(rolls);
}
function finishDamage(s, rolls) {
  s.damageCall = null; s.posting = null;
  if (session !== s) return;
  if (rolls?.length) { markUsedRiders(s); s.damageResult = rolls.map(r => ({total: r.total, type: r.options?.type ?? '', formula: r.formula, critical: r.isCritical === true})); s.step = 'rolled'; recordEffect(s); }
  else if (s.step === 'rolling' || s.step === 'damage') s.step = s.attack ? 'result' : 'closed';
  if (s.step === 'closed') closePanelQuietly(); else { panel?.render(); afterTerminal(s); }
}
function markUsedRiders(s) {
  const keys = s.usedRiderKeys ?? []; s.usedRiderKeys = [];
  for (const key of keys) Promise.resolve(markRiderUsed(s.actor, key)).catch(e => warnOnce('The Used this turn marker could not be saved.', e));
}
/* ---------- history (0.42.0) ---------- */
let historyWarned = false;
function logHistoryOnce(err) { if (historyWarned) return; historyWarned = true; try { console.warn(`[${ID}] The history could not record an action; the roll was not affected.`, err ?? ''); } catch { /* no console */ } }
/** The one history entry of this session: created with the first thing that finishes, then updated in place (the damage after the attack, a reroll). */
/** Which activity a use or a roll belongs to, as text (ids only, never shown): actor, item, activity. */
const activityKey = a => [a?.actor?.uuid ?? a?.actor?.id ?? a?.item?.actor?.id ?? '', a?.item?.id ?? '', a?.id ?? ''].join('|');
/** The usage chat message a roll came from (dnd5e passes `data.system.origin` as the message id, or an object with an id). */
const originOf = message => { const o = message?.data?.system?.origin ?? message?.system?.origin; return typeof o === 'string' ? o : o?.id ?? ''; };
/** A cast entry this roll belongs to (same use), copied so the entry keeps its id and is updated in place; null when none can be linked. */
function linkedCast(s) {
  if (s.kind === 'attack') return null; // a new attack is a new action; it only continues a cast it was handed (adoptCast)
  try {
    const found = findCastEntry(allEntries(), {activity: activityKey(s.activity), origin: s.origin || originOf(s.damage?.message ?? s.message), userId: safe(() => game.user.id, '')});
    return found ? {...found, targets: [...found.targets]} : null;
  } catch (e) { logHistoryOnce(e); return null; }
}
function histEntry(s) {
  if (!s.hist) s.hist = linkedCast(s);
  return (s.hist ??= {link: {origin: s.origin || originOf(s.damage?.message ?? s.message), activity: activityKey(s.activity)}, cast: null, id: `${safe(() => game.user.id, 'u')}-${Date.now().toString(36)}-${s.id}`, ts: Date.now(), kind: s.type ?? 'damage', item: {name: s.item?.name ?? '', img: s.item?.img || s.activity?.img || ''},
    actor: s.actor?.name ?? '', targets: [], attack: null, save: saveInfo(s.activity, a => safe(() => CONFIG.DND5E.abilities[a]?.label, '') || a), effect: null});
}
function pushHistory(s) { const h = s.hist; h.kind = h.kind === 'attack' && !h.attack ? 'damage' : h.kind; recordAction(h); }
/** Never lets a history problem touch the roll. `rolls` are the attack rolls to show (two after a reroll). */
function recordAttack(s, rolls = null) {
  try {
    const a = s.attack; if (!a) return;
    const h = histEntry(s);
    h.targets = a.hit.rows.map(r => ({name: r.name || 'Target', hit: r.hit}));
    h.attack = {outcome: entryOutcome(a), rolls: rolls ?? [rollSummary(a.d20, a.total, 'Roll', true)]};
    pushHistory(s);
  } catch (e) { logHistoryOnce(e); }
}
function recordEffect(s) {
  try {
    const h = histEntry(s);
    if (!s.attack) h.targets = (s.targetNames ?? []).map(name => ({name, hit: null}));
    h.effect = effectSummary(s.damageResult, s.type, t => typeInfo(t).label);
    pushHistory(s);
  } catch (e) { logHistoryOnce(e); }
}
const saveRollMode = mode => { try { game.settings.set(ID, SETTING.MODE, mode)?.catch?.(() => {}); } catch { /* the choice is simply not remembered */ } };

/* ---------- the window ---------- */
async function showPanel() {
  restoreFromTemplate();
  const Cls = panelClass();
  if (!panel || panel._destroyed) panel = new Cls({position: initialPosition()});
  await panel.render({force: true});
}
function closePanelQuietly() { closer.stop(); try { const p = panel; if (p) { p.silent = true; p.close({force: true}).catch?.(() => {}); } } catch { /* nothing to close */ } }
function initialPosition() {
  const saved = safe(() => game.settings.get(ID, SETTING.POSITION), {});
  const vp = {width: globalThis.innerWidth ?? 1280, height: globalThis.innerHeight ?? 720};
  return clampPosition(saved, vp) ?? {width: PANEL_DEFAULT_WIDTH, left: Math.max(0, vp.width - PANEL_DEFAULT_WIDTH - 340), top: 96};
}

/**
 * Replaces the window's content with new markup, keeping what the player is doing: the scroll position of the body (also from one step to the next, since it is
 * one surface), and the focused control (found again by its data attributes; the primary button when it is gone). Then re-binds and re-syncs the auto-close timer.
 */
export function swapContent(content, html) {
  const active = globalThis.document?.activeElement;
  const key = active && content.contains?.(active) ? focusKey(active) : null;
  const body = content.querySelector?.('.agp-scroll');
  const scroll = body ? body.scrollTop : 0;
  lastContent = content; armEscape();
  content.innerHTML = html; content.dataset.agpStep = session?.step ?? '';
  guardKeys(content);
  bindPanel(content);
  const nextBody = content.querySelector?.('.agp-scroll'); if (nextBody && scroll) nextBody.scrollTop = scroll;
  if (!restoreFocus(content, key)) content.querySelector?.('[data-agp-primary]:not([disabled]), form input:not([data-action="agp-mv-dontask"]), form select')?.focus?.({preventScroll: true});
  syncCloser();
}

let PanelClass = null;
function panelClass() {
  if (PanelClass) return PanelClass;
  const {ApplicationV2} = foundry.applications.api;
  PanelClass = class AttackDamagePanel extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: PANEL_ID, classes: ['ag-app', 'agp-app'], tag: 'div',
      window: {title: 'Combat Rolls', resizable: false, minimizable: true, controls: [
        {action: 'agpHistory', icon: 'fa-solid fa-clock-rotate-left', label: 'Roll history'},
        {action: 'agpReopen', icon: 'fa-solid fa-rotate-left', label: 'Reopen last roll', visible: () => reopenInfo().available && !session},
        {action: 'agpFallback', icon: 'fa-solid fa-rotate-left', label: 'Use dnd5e\'s dialogs'},
        {action: 'agpHelp', icon: 'fa-solid fa-circle-question', label: 'Help'}
      ]},
      position: {width: PANEL_DEFAULT_WIDTH},
      actions: {agpHistory: () => openHistory(), agpReopen: () => reopenClosedRoll(), agpFallback: () => fallbackNow(), agpHelp: () => infoDialog('Combat Rolls Help', panelHelpHtml())}
    };
    async _renderHTML() { return panelHTML(session); }
    _replaceHTML(html, content) { if (!html) { content.innerHTML = ''; queueMicrotask(() => { if (!session || !panelHTML(session)) closePanelQuietly(); }); return; } swapContent(content, html); }
    _onPosition(position) {
      super._onPosition?.(position);
      clearTimeout(positionTimer);
      positionTimer = setTimeout(() => { try { game.settings.set(ID, SETTING.POSITION, positionToSave(position))?.catch?.(() => {}); } catch { /* not remembered */ } }, 400);
    }
    /** The window's X (and Foundry's own Esc) come here: a pending roll is asked about first; 'Keep rolling' leaves the window open. */
    async close(options = {}) {
      if (!options?.force && !this.silent && session && pendingOf(session).length) {
        const opener = globalThis.document?.activeElement ?? null;
        if (!(await confirmClose(session))) { returnFocus(opener); return this; }
      }
      return super.close(options);
    }
    _onClose(options) {
      super._onClose?.(options);
      if (panel === this) { panel = null; disarmEscape(); }
      closer.reset();
      if (!this.silent) { rememberClosed(session); cancelPending(); }
    }
  };
  return PanelClass;
}

/* ---------- fallback and cancel ---------- */
function fallbackNow() {
  if (session?.kind === 'cast' && session.step === 'cast') { fallbackCast(session); return; }
  const s = session; if (!s?.resolveConfigure || !s.original) return;
  const resolve = s.resolveConfigure; s.resolveConfigure = null; s.step = 'closed'; session = null;
  closePanelQuietly();
  Promise.resolve().then(() => s.original.configure(s.config, s.dialog, s.message)).then(resolve, e => { warnOnce('dnd5e\'s dialog could not open.', e); resolve([]); });
}
/** Discards the panel at once (no question): the guarded paths are requestClose; this is what they end in. */
function cancel() { multi.end(); const s = session; if (!s) { closePanelQuietly(); return; } rememberClosed(s); cancelPending(); closePanelQuietly(); }
function backToResult(s) { const r = s.resolveConfigure; s.step = 'result'; r?.([]); panel?.render(); }

/* ---------- html ---------- */
const stepName = {attack: 'Attack', result: 'Result', damage: 'Damage'};
function stepsHTML(s) {
  // 0.42.0: a roll with no attack (healing, a save spell's damage, a damage activity, or the Damage button of a card) has two steps: configure, then the result.
  // 0.43.0: a use that had something to choose starts with the Cast (or Use) step.
  const rolls = s.kind === 'cast' ? (s.type === 'attack' ? ['attack', 'result', 'damage'] : s.type === 'heal' || s.type === 'damage' ? ['damage', 'rolled'] : ['done'])
    : s.kind === 'attack' ? ['attack', 'result', 'damage'] : ['damage', 'rolled'];
  const order = s.kind === 'cast' || s.cast ? ['cast', ...rolls] : rolls;
  const cur = s.kind === 'cast' ? (s.step === 'done' ? 'done' : 'cast')
    : s.step === 'rolling' ? (s.posting === 'damage' ? 'damage' : 'attack') : s.kind === 'attack' && s.step === 'rolled' ? 'damage' : s.step;
  const verb = castVerb(s.activity).step;
  const name = x => (x === 'cast' ? verb : x === 'done' ? 'Result' : x === 'damage' && s.type !== 'attack' && s.kind !== 'attack' ? wordsFor(s.type).noun : x === 'rolled' ? 'Result' : stepName[x]);
  return `<ol class="agp-steps" aria-label="Steps">${order.map((x, i) => `<li${x === cur ? ' aria-current="step" class="is-current"' : ''}>${i + 1}. ${name(x)}</li>`).join('')}</ol>`;
}
/** What was chosen in the Cast step, kept under the header for the later steps. */
function castLineHTML(s) {
  const lines = s.kind === 'cast' ? [] : (s.cast?.lines ?? []);
  return lines.length ? `<p class="agp-castline"><i class="fa-solid fa-wand-sparkles" aria-hidden="true"></i> ${lines.map(E).join(' · ')}</p>` : '';
}
function iconHTML(s) {
  const src = s.activity?.img || s.item?.img;
  return src && !/mystery-man/.test(src) ? `<img class="agp-icon" src="${E(src)}" alt="" width="40" height="40" data-agp-icon>` : '<span class="agp-icon agp-icon--fallback" aria-hidden="true"><i class="fa-solid fa-hand-fist"></i></span>';
}
function headHTML(s) {
  return `<div class="agp-top"><div class="agp-head">${iconHTML(s)}<h2 class="agp-title">${E(s.item?.name ?? (s.type === 'heal' ? 'Healing' : 'Attack'))}${s.activity?.name && s.activity.name !== s.item?.name ? ` <small>${E(s.activity.name)}</small>` : ''}</h2></div>`
    + `<div class="agp-top-end">`
    + `<button type="button" class="ag-btn ag-btn--icon ag-btn--sm agp-history" data-action="agp-history" aria-label="History" ${tip('History')}><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i></button></div>`
    + `</div>${stepsHTML(s)}`;
}
function selectField(name, label, options, value) {
  return `<label class="ag-field">${E(label)}<select name="${E(name)}">${options.map(o => `<option value="${E(o.value)}"${String(o.value) === String(value) ? ' selected' : ''}>${E(o.label)}</option>`).join('')}</select></label>`;
}
function effectsHTML(s) {
  if (!s.effects.length) return '';
  return `<section class="agp-effects" aria-label="Effects contributing"><h3>Effects contributing</h3><ul class="agp-effect-list">${s.effects.map(e =>
    `<li class="agp-effect agp-effect--${E(e.source)}"><span class="agp-effect-name">${E(e.name)}</span> <span class="ag-badge">${E(EFFECT_SOURCE_LABEL[e.source] ?? 'Effect')}</span> <span class="agp-effect-what">${E(e.what)}</span></li>`).join('')}</ul>`
    + `<p class="ag-field__hint">Best effort. It does not list everything that can change a roll.</p></section>`;
}
/** 0.5.3: advantage and disadvantage sit in view on the attack face (they used to be inside the collapsed Roll options fold), under the situational bonus boxes. */
function quickModeHTML(s) {
  return s.step === 'attack' && s.kind === 'attack' ? `<div class="agp-quick">${modeHTML(s)}</div>` : '';
}
function modeHTML(s) {
  const f = s.form, label = localize;
  const opts = [[ADV.ADVANTAGE, label('DND5E.Advantage', 'Advantage')], [ADV.NORMAL, label('DND5E.Normal', 'Normal')], [ADV.DISADVANTAGE, label('DND5E.Disadvantage', 'Disadvantage')]];
  return `<fieldset class="ag-field agp-mode"><legend>${E(label('DND5E.Advantage', 'Advantage'))} mode</legend><div class="ag-segmented" role="radiogroup" aria-label="Advantage mode">${opts.map(([v, t]) =>
    `<button type="button" role="radio" aria-checked="${f.mode === v}" data-agp-mode="${v}">${E(t)}</button>`).join('')}</div>`
    + `<div class="agp-why" data-agp-why role="status" aria-live="polite">${whyHTML(s)}</div></fieldset>`;
}
/** Why the mode is what it is: one text line per side present, then the result; a mode chosen by hand says so. */
/** 0.5.3: the same rule the chips follow: a player below the "health" level reads "a target condition", never which one. */
function maskedGrants(g) {
  if (!g || isGM() || safe(() => rights({gm: false, level: visibilityLevel()}).cond, false)) return g;
  const mask = x => (x.who === 'target' ? {...x, label: 'a target condition'} : x);
  return {...g, advantage: g.advantage.map(mask), disadvantage: g.disadvantage.map(mask)};
}
function whyHTML(s) {
  const lines = s.grants ? whyLines(maskedGrants(s.grants)) : [];
  if (!lines.length) { const r = modeReason(s.effects, s.form.mode, ADV); if (r) lines.push(r); }
  if (s.form.touched.mode && s.grants && s.form.mode !== s.grants.mode) lines.push(`You chose ${MODE_TEXT[s.form.mode]}; the panel suggested ${MODE_TEXT[s.grants.mode]}.`);
  return lines.map(l => `<p class="ag-field__hint agp-why-line">${E(l)}</p>`).join('');
}
function fieldHTML(f) {
  const v = f.value ?? '';
  const control = f.type === 'select'
    ? `<select name="${E(f.name)}" data-agp-field="${E(f.name)}">${(f.options ?? []).map(o => `<option value="${E(o.value)}"${String(o.value) === String(v) ? ' selected' : ''}>${E(o.label)}</option>`).join('')}</select>`
    : `<input type="text" name="${E(f.name)}" data-agp-field="${E(f.name)}" value="${E(v)}" autocomplete="off">`;
  return `<label class="ag-field">${E(f.label ?? '')}${control}${f.hint ? `<span class="ag-field__hint">${E(f.hint)}</span>` : ''}</label>`;
}
function actionsHTML(t, ctx) {
  const list = optionActions(t, ctx);
  return list.length ? `<div class="agp-actions">${list.map(a => button('agp-run', a.label, {kind: 'ghost sm', attrs: `data-agp-run="${E(t.id)}|${E(a.id)}"${a.tip ? ` aria-label="${E(a.tip)}" ${tip(a.tip)}` : ''}`})).join('')}</div>` : '';
}
function toggleHTML(t, s, ctx = toggleCtx(s, s.step === 'damage' ? 'damage' : 'attack')) {
  const checked = s.form.toggles[t.id] === true;
  const off = t.detail?.disabled === true;
  const hint = t.id === 'critical' ? '' : toggleText(t, ctx);
  const fields = optionFields(t, ctx).map(fieldHTML).join('');
  return `<div class="agp-toggle"><label class="ag-field ag-field--inline"><input type="checkbox" name="toggle:${E(t.id)}" data-agp-toggle="${E(t.id)}"${checked && !off ? ' checked' : ''}${off ? ' disabled' : ''}> ${E(t.label)}</label>${hint ? `<p class="ag-field__hint">${E(hint)}</p>` : ''}${fields}${actionsHTML(t, ctx)}</div>`;
}
/** Everything the registry shows for a step except the Critical hit checkbox (the damage step draws that itself). */
function optionsHTML(s, step) {
  const ctx = toggleCtx(s, step);
  return optionToggles(step, ctx).filter(t => t.id !== 'critical').map(t => {
    if (t.kind === 'toggle') return toggleHTML(t, s, ctx);
    if (t.kind === 'select') return optionFields(t, ctx).map(fieldHTML).join('');
    if (t.kind === 'action') return `${optionLines(t, ctx).map(l => `<p class="agp-line" role="status" aria-live="polite">${E(l)}</p>`).join('')}${actionsHTML(t, ctx)}`;
    return linesHTML(t, ctx);
  }).join('');
}
function linesHTML(t, ctx) {
  const lines = optionLines(t, ctx);
  return lines.length ? `<ul class="agp-lines" data-agp-lines="${E(t.id)}" aria-label="${E(t.label)}">${lines.map(l => `<li>${E(l)}</li>`).join('')}</ul>` : '';
}
function rollModeHTML(s) {
  const choices = rollModeChoices(CONFIG.ChatMessage.modes, x => localize(x, x));
  return selectField('rollMode', localize('DND5E.RollMode', 'Roll Mode'), choices, s.form.rollMode);
}
/** The Situational Bonus field, the same markup on the attack and the damage step. `suffix` names the damage type when a roll has several parts. */
function situationalHTML(name, value, suffix = '', {label = '', placeholder = false} = {}) {
  const text = label || `${localize('DND5E.RollSituationalBonus', 'Situational Bonus')}${suffix ? ` (${suffix})` : ''}`;
  return `<label class="ag-field">${E(text)}<input type="text" name="${E(name)}" value="${E(value)}" inputmode="text" autocomplete="off"${placeholder ? ' placeholder="+1d4 or +2"' : ''}></label>`;
}
/**
 * 0.5.2: the Situational Bonus, always in view (outside the Roll options fold) on every face a player rolls from. The attack face has two boxes, one for the
 * d20 (`situational`) and one for the damage that a combined roll makes right after the hit (`roll.0.situational`, the first damage roll); the result face (an
 * attack-only hit, before Roll damage) and the damage face have the damage one. Both live in the session form, so a re-render keeps them and the fold keeps
 * working from the same values; later damage parts (index 1 and up) stay in the fold.
 */
function bonusHTML(s) {
  const dmgVal = s.form.damageSituational[0] ?? '';
  const dmgLabel = () => {
    const rows = damageRows(s.damageRolls ?? [], safe(() => foundry.utils.mergeObject(CONFIG.DND5E.damageTypes, CONFIG.DND5E.healingTypes, {inplace: false}), {}));
    return `${localize('DND5E.RollSituationalBonus', 'Situational Bonus')}${rows.length > 1 && rows[0].typeLabel ? ` (${rows[0].typeLabel})` : ''}`;
  };
  if (s.step === 'attack' && s.kind === 'attack') {
    if (!hasDamage(s.activity)) return `<div class="agp-bonus">${situationalHTML('situational', s.form.situational, '', {placeholder: true})}</div>`;
    return `<fieldset class="agp-bonus agp-bonus--two"><legend>${E(localize('DND5E.RollSituationalBonus', 'Situational Bonus'))}</legend>`
      + `${situationalHTML('situational', s.form.situational, '', {label: 'Attack roll', placeholder: true})}${situationalHTML('roll.0.situational', dmgVal, '', {label: 'Damage', placeholder: true})}</fieldset>`;
  }
  if (s.step === 'result' && s.kind === 'attack' && hasDamage(s.activity)) return `<div class="agp-bonus">${situationalHTML('roll.0.situational', dmgVal, '', {label: `${localize('DND5E.RollSituationalBonus', 'Situational Bonus')} (damage)`, placeholder: true})}</div>`;
  if (s.step === 'damage') return `<div class="agp-bonus">${situationalHTML('roll.0.situational', dmgVal, '', {label: dmgLabel(), placeholder: true})}</div>`;
  return '';
}
function bannerFor(a) {
  const o = a.hit.overall;
  if (a.isCritical) return {cls: 'crit', icon: 'fa-burst', text: 'CRITICAL HIT'};
  if (a.isFumble || a.d20.natural === 1) return {cls: 'fumble', icon: 'fa-skull', text: 'NATURAL 1: MISS'};
  if (o === 'hit') return {cls: 'hit', icon: 'fa-check', text: 'HIT'};
  if (o === 'miss') return {cls: 'miss', icon: 'fa-xmark', text: 'MISS'};
  if (o === 'mixed') return {cls: 'mixed', icon: 'fa-circle-half-stroke', text: 'HITS SOME TARGETS'};
  return {cls: 'unknown', icon: 'fa-circle-question', text: 'CHECK AGAINST AC'};
}
function grantNotesHTML(s) {
  return (s.grantNotes ?? []).length ? `<ul class="agp-lines agp-grant-notes" role="status" aria-live="polite">${s.grantNotes.map(n => `<li>${E(n)}</li>`).join('')}</ul>` : '';
}
function typeInfo(type) {
  const cfg = CONFIG.DND5E?.damageTypes?.[type] ?? CONFIG.DND5E?.healingTypes?.[type];
  return {label: cfg?.label ?? (type || ''), icon: typeof cfg?.icon === 'string' ? cfg.icon : ''};
}
/* ---------- the one surface (0.2.0) ---------- */
/* Attack, result and damage are one surface that updates in place. Everything a viewer sees of a target passes through buildTargetView (visibility-core.mjs). */
const isGM = () => safe(() => game.user?.isGM === true, false);
const ORD = n => `${n}${[, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;
function kindLine(s) {
  const who = s.actor?.name ?? '';
  const spell = s.item?.type === 'spell';
  const lvl = Number(s.item?.system?.level);
  const what = s.type === 'heal' ? 'Healing' : s.type === 'save' ? 'Saving throw' : s.type === 'damage' ? 'Damage'
    : safe(() => /sak$/.test(s.activity.getActionType(s.form.selects.attackMode ?? s.config?.attackMode)), false) ? 'Spell attack' : 'Weapon attack';
  return [who, spell && lvl > 0 ? `Spell, ${ORD(lvl)} level` : what].filter(Boolean).join(' · ');
}
const COVER_TEXT = {half: 'Half cover', threeQuarters: 'Three-quarters cover', total: 'Total cover'};
const coverText = c => (c && COVER_TEXT[c.status] ? `${COVER_TEXT[c.status]}${c.bonus ? ` (+${c.bonus} AC)` : ''}` : '');
/** The damage rows to preview: from dnd5e's damage config for an attack, from the built rolls for the damage steps. */
const formulaOf = (r, cfg) => safe(() => CONFIG.Dice.DamageRoll.fromConfig({parts: [...(r.parts ?? [])], data: r.data ?? {}, options: {...(r.options ?? {})}}, cfg)?.formula, '') || (r.parts ?? []).join(' + ');
function damagePreview(s) {
  if (s.kind === 'attack' && !s.damageRolls) {
    return safe(() => {
      const o = s.attack?.roll?.options ?? {};
      const cfg = s.activity.getDamageConfig({ability: o.ability ?? s.form.selects.ability ?? s.config.ability, attackMode: o.attackMode ?? s.form.selects.attackMode ?? s.config.attackMode, isCritical: false});
      return (cfg?.rolls ?? []).map(r => ({type: r.options?.type ?? '', formula: formulaOf(r, cfg)})).filter(r => r.formula);
    }, []);
  }
  return (s.damageRolls ?? []).map(r => ({type: r.options?.type ?? '', formula: r.formula ?? ''}));
}
function damageAverage(rows) {
  if (!rows.length) return null;
  let avg = 0, crit = 0;
  for (const r of rows) { const a = averageFormula(r.formula); if (a.avg === null) return {avg: null, critAvg: null, reason: averageReason(r.formula)}; avg += a.avg; crit += a.critAvg; }
  return {avg, critAvg: crit};
}
const typeLabelOf = t => typeInfo(t).label;
/** The targets of this session as raw lists plus the hit rows, per step. */
function rawTargets(s) {
  if (s.attack) return {list: s.attack.targets, rows: s.attack.hit.rows};
  if (s.kind === 'attack' && s.step === 'attack') return {list: applyCoverToTargets(currentTargets(), coverOverrides(s), coverBonuses()), rows: []};
  const descs = s.damage?.message?.data?.system?.targets;
  return {list: descs ? targetsOf({system: {targets: descs}}) : [], rows: []};
}
/** The target cards for the viewer. Raw facts are read here and leave through buildTargetView only. */
function targetCards(s, preview) {
  const {list, rows} = rawTargets(s);
  const level = visibilityLevel(), gm = isGM(), auto = autoReveal(), revealed = currentReveals();
  const parts = preview.avg !== null && preview.rows.length ? preview.rows.map(r => ({value: Math.floor(averageFormula(r.formula).avg ?? 0), type: r.type})) : null;
  const sum = (s.damageResult ?? []).reduce((n, r) => n + (Number(r.total) || 0), 0);
  const save = s.type === 'save' ? [...(s.activity.save?.ability ?? [])][0] : undefined;
  return list.map((t, i) => {
    const row = rows[i];
    const rev = isRevealed({autoReveal: auto, revealed, key: t.token, hitNow: row?.hit === true});
    const raw = rawTargetFacts(t, {statusName, distance: s.facts?.distances?.find(d => d.key === t.token)?.feet, cover: coverText(t.cover), damageParts: parts, saveAbility: save});
    raw.ac = t.ac ?? null;
    const view = buildTargetView(raw, {gm, level, revealed: rev});
    const done = s.step === 'rolled' && sum > 0 && row?.hit !== false;
    const outcome = !row ? null : row.hit === true ? {tone: 'ok', text: `${s.attack.isCritical ? 'Critical hit' : 'Hit'}${done ? ` · ${sum}` : ''}`} : row.hit === false ? {tone: 'danger', text: 'Miss'} : {tone: '', text: 'Compare with AC'};
    return {id: String(i), view, outcome, open: Boolean(s.ui.open[String(i)]), showAcSlot: Boolean(row) || s.step === 'attack'};
  });
}
function contextModel(s, cards) {
  const facts = [];
  const used = actionUsed(s.actor);
  if (used !== null && s.activity?.activation?.type === 'action') facts.push({text: 'Action', dot: used ? 'used' : 'free'});
  const near = cards.map(c => c.view.range).filter(Boolean)[0];
  if (s.kind === 'attack' || s.type === 'attack') {
    const melee = safe(() => /^m/.test(s.activity.getActionType(s.form.selects.attackMode ?? s.config?.attackMode)), false);
    const reach = safe(() => s.item.system.range, {});
    facts.push({text: near ? `${melee ? 'Melee' : 'Ranged'} · ${near}` : reach?.value ? `Range ${reach.value}${reach.units ? ` ${reach.units}` : ' ft'}` : melee ? 'Melee' : 'Ranged'});
  } else if (s.activity?.range?.value) facts.push({text: `Range ${s.activity.range.value} ${s.activity.range.units || 'ft'}`});
  for (const l of s.cast?.lines ?? []) facts.push({text: l});
  // 0.10.0: a Battle Master always sees how many Superiority Dice are left (and their size) while attacking.
  if (s.kind === 'attack') { const sup = superiorityStatus(s.actor); if (sup) facts.push({text: sup.text}); }
  const chips = [];
  const o = s.dialog?.options ?? {};
  const mastery = (o.masteryOptions ?? []).find(x => String(x.value) === String(s.form.selects.mastery));
  if (mastery?.label) chips.push({text: `Mastery: ${mastery.label}`});
  if (s.kind === 'attack') {
    const m = s.form.mode;
    chips.push({badge: true, text: m === ADV.ADVANTAGE ? 'Advantage' : m === ADV.DISADVANTAGE ? 'Disadvantage' : 'Normal roll', tone: m === ADV.ADVANTAGE ? 'ok' : m === ADV.DISADVANTAGE ? 'danger' : ''});
    const g = s.rolledGrants ?? s.grants;
    const reasons = g ? [...g.advantage, ...g.disadvantage].map(x => ({label: x.label, who: x.who})) : [];
    for (const text of reasonChips(reasons, {gm: isGM()}, visibilityLevel())) chips.push({text});
  }
  return {facts, chips};
}
function attackTileModel(s, cards, preview) {
  const formula = s.attack?.formula || safe(() => attackBuild(s)[0]?.formula, '') || '';
  const toHit = toHitParts(formula);
  return attackTiles({toHit, mode: s.attack?.roll?.options?.advantageMode ?? s.form.mode, triple: s.form.toggles.tripleAdvantage === true, critMin: safe(() => s.activity.criticalThreshold, 20),
    damage: preview.avg === null ? (preview.reason ? {avg: null, reason: preview.reason} : null) : {avg: preview.avg, critAvg: preview.critAvg}, targets: cards.map(c => c.view)});
}
function saveModel(s) {
  const info = saveInfo(s.activity, a => safe(() => CONFIG.DND5E.abilities[a]?.label, '') || a);
  return info ? {dc: info.dc, ability: info.abilities.join(' or '), onSave: info.onSave} : null;
}
function resultModel(s) {
  const a = s.attack;
  if (a) {
    const ban = bannerFor(a), mod = Number.isFinite(a.total) && Number.isFinite(a.d20.natural) ? a.total - a.d20.natural : null;
    const notes = [];
    if (a.d20.natural === 20) notes.push('Natural 20');
    if (a.d20.count === 3) notes.push('Three d20 rolled, highest kept');
    if (a.otherTotal !== undefined) notes.push(`Lucky: the other roll totalled ${a.otherTotal}`);
    if (s.reroll?.sentence) notes.push(s.reroll.sentence);
    const ctx = toggleCtx(s, 'result');
    const lines = optionToggles('result', ctx).filter(t => t.kind !== 'toggle').map(t => (t.kind === 'action' || t.kind === 'note' ? optionLines(t, ctx).map(l => `<p class="agp-line">${E(l)}</p>`).join('') : '')).join('');
    return {dice: a.d20.results.map(r => ({value: r.value, kept: r.kept, nat: r.value === 20 || r.value === 1})), math: mod === null ? '' : `${mod < 0 ? '-' : '+'} ${Math.abs(mod)} =`, total: a.total,
      cls: ban.cls, icon: ban.icon, text: ['hit', 'crit'].includes(ban.cls) ? `${ban.text} · ${a.total}` : ban.text, notes,
      extraHtml: `${lines}${grantNotesHTML(s)}${s.error ? `<p class="ag-field__hint is-error" role="alert">${E(s.error)}</p>` : ''}`};
  }
  if (s.step === 'rolled') {
    const parts = s.damageResult ?? [], sum = parts.reduce((n, r) => n + (Number(r.total) || 0), 0), crit = parts.some(r => r.critical), w = wordsFor(s.type);
    return {dice: [], math: '', total: sum, cls: crit ? 'crit' : 'hit', icon: crit ? 'fa-burst' : w.icon, text: crit ? w.critDone : w.done, notes: [], extraHtml: s.error ? `<p class="ag-field__hint is-error" role="alert">${E(s.error)}</p>` : ''};
  }
  return null;
}
function damageModel(s, preview) {
  const w = wordsFor(s.type);
  if (s.step === 'rolled') {
    const rows = (s.damageResult ?? []).map(r => ({type: typeLabelOf(r.type) || w.noun, formula: r.formula, right: `<strong>${E(r.total)}</strong>`}));
    return {title: w.noun, hint: 'Rolled', rows};
  }
  const allTypes = safe(() => foundry.utils.mergeObject(CONFIG.DND5E.damageTypes, CONFIG.DND5E.healingTypes, {inplace: false}), {});
  const built = s.step === 'damage' ? damageRows(s.damageRolls ?? [], allTypes) : [];
  const rows = preview.rows.map((r, i) => {
    const a = averageFormula(r.formula);
    const choice = built[i]?.choices?.length ? `<label class="agp-type">Damage type<select name="roll.${i}.damageType">${built[i].choices.map(c => `<option value="${E(c.value)}"${c.value === built[i].type ? ' selected' : ''}>${E(c.label)}</option>`).join('')}</select></label>` : '';
    return {type: typeLabelOf(r.type) || w.noun, formula: r.formula, right: a.avg === null ? '' : `<span class="agp-math">avg ${E(fmt1(a.avg))}${s.type === 'heal' ? '' : ` · crit ${E(fmt1(a.critAvg))}`}</span>`, typeSelect: choice};
  });
  return {title: s.kind === 'attack' ? 'Damage on a hit' : w.noun, hint: 'Not rolled yet', rows};
}
/** The Roll options fold: the attack form, then the damage extras (a rider such as Sneak Attack, a grip), or the damage form on the damage step. */
function foldBody(s) {
  if (s.step === 'damage') {
    const rows = damageRows(s.damageRolls ?? [], safe(() => foundry.utils.mergeObject(CONFIG.DND5E.damageTypes, CONFIG.DND5E.healingTypes, {inplace: false}), {}));
    const sit = rows.filter(r => r.index > 0).map(r => situationalHTML(`roll.${r.index}.situational`, s.form.damageSituational[r.index] ?? '', r.typeLabel)).join('');
    const crit = s.crit ?? {reasons: [], hints: []};
    const reason = s.form.crit ? (s.form.touched.crit ? 'Ticked by you.' : crit.reasons.join(' ')) : (s.form.touched.crit ? 'Unticked by you.' : '');
    const critHtml = s.allowCritical === false ? '' : `<div class="agp-toggle"><label class="ag-field ag-field--inline"><input type="checkbox" name="toggle:critical" data-agp-toggle="critical"${s.form.crit ? ' checked' : ''}> ${E(localize('DND5E.CriticalHit', 'Critical Hit'))}</label>`
      + `<p class="ag-field__hint" role="status" aria-live="polite" data-agp-crit>${E(reason)}</p>${crit.hints.length ? `<ul class="agp-hints">${crit.hints.map(h => `<li>${E(h)}</li>`).join('')}</ul>` : ''}</div>`;
    return `${sit}${rollModeHTML(s)}${critHtml}${optionsHTML(s, 'damage')}${effectsHTML(s)}`;
  }
  if (s.step === 'attack') {
    const o = s.dialog.options ?? {};
    const abilityOpts = (o.abilityOptions ?? []).length > 1 ? o.abilityOptions : [];
    const fields = [['ability', 'Ability', abilityOpts], ['attackMode', 'Attack mode', o.attackModeOptions ?? []], ['ammunition', 'Ammunition', o.ammunitionOptions ?? []], ['mastery', 'Mastery', o.masteryOptions ?? []]]
      .filter(([, , list]) => list.length).map(([k, l, list]) => selectField(k, l, list.map(x => ({value: x.value, label: x.label})), s.form.selects[k])).join('');
    return `<div class="agp-formula"><span class="agp-label">Attack roll</span><code data-agp-formula>${E(safe(() => attackBuild(s)[0]?.formula, '') || '')}</code></div>${fields}${rollModeHTML(s)}${optionsHTML(s, 'attack')}${damageExtrasHTML(s)}${effectsHTML(s)}`;
  }
  if (s.step === 'result' && hasDamage(s.activity)) return `${damageExtrasHTML(s)}${rollModeHTML(s)}`;
  return '';
}
/** The damage-step options (a rider, a grip, a bonus die) set before a combined roll; their state is kept in the same form and used when the damage is rolled. */
function damageExtrasHTML(s) {
  if (s.kind !== 'attack' || !hasDamage(s.activity)) return '';
  const html = optionsHTML(s, 'damage');
  return html ? `<div class="agp-extras"><span class="agp-lbl">Damage options</span>${html}</div>` : '';
}
/** A player's hit that links effects: one line per effect and target with a button that asks the GM (ids only; the GM confirms). Nothing is written by showing it. */
function effectsAskHTML(s) {
  if (s.kind !== 'attack' || !s.attack?.message || s.attack.hit.overall === 'miss') return '';
  const offers = offersFor(s.attack.message); if (!offers.length) return '';
  const asked = s.ui.fx ?? {};
  return `<section class="agp-fx" aria-label="Effects"><span class="agp-lbl">Effects on a hit</span>${offers.map(o => { const k = `${o.targetKey}`; return `<div class="agp-fxrow"><span>${E(o.effectName)} on ${E(o.targetName)} <span class="agp-hint">${E(o.duration)}</span></span>`
    + (asked[k] ? `<span class="agp-hint" role="status">${E(asked[k])}</span>` : `<button type="button" class="ag-btn ag-btn--sm" data-action="agp-fx-ask" data-agp-fx="${E(k)}">Ask the GM to apply</button>`) + '</div>'; }).join('')}</section>`;
}
/** Who can reroll, as the one bar's sources. */
function rerollSourcesFor(s) {
  if (s.step !== 'result' || !s.attack || !rerollOffer() || hiddenOptions().includes('reroll')) return [];
  const lucky = findLucky(s.actor);
  return rerollSources(toggleCtx(s, 'result')).map(x => ({id: x.id, label: x.id === 'lucky' ? 'Lucky' : 'Inspiration', left: x.id === 'lucky' ? lucky?.left ?? null : 1}));
}
/** A roll that is finished: damage rolled, or an attack that missed or has no damage. */
const finishedRoll = s => Boolean(s) && s.kind !== 'multi' && (s.step === 'rolled' || (s.step === 'result' && (!hasDamage(s.activity) || s.attack?.hit.overall === 'miss')));
/** What may close by itself: a finished roll outside a Multiattack, or a finished Multiattack. Inside one, Continue moves on. */
const terminalState = s => Boolean(s) && (s.kind === 'multi' ? s.run.phase === 'done' : !s.multi && finishedRoll(s));
/** A finished attack of a Multiattack goes back to the sequence by itself while "Roll all remaining attacks" runs. */
function afterTerminal(s) { if (s?.multi && multi.isRollAll(s) && finishedRoll(s) && session === s) queueMicrotask(() => finishMulti(s)); }
function finishMulti(s) {
  if (session !== s) return false;
  const damage = (s.damageResult ?? []).reduce((n, r) => n + (Number(r.total) || 0), 0);
  return multi.finishAttack(s, {outcome: entryOutcome(s.attack), total: s.attack?.total ?? null, damage});
}
function surfaceFooter(s) {
  const a = s.attack, sources = rerollSourcesFor(s);
  const f = footerModel({step: s.step, hasDamage: s.kind === 'attack' ? hasDamage(s.activity) : true, overall: a?.hit.overall ?? 'unknown', choice: rollChoice(), mode: s.form.mode,
    canReroll: sources.length > 0 && !s.ui.ask, attack: s.kind === 'attack', damageWord: s.type === 'heal' ? 'healing' : 'damage'});
  if (s.multi && finishedRoll(s)) { f.primary = {action: 'agp-multi-next', label: multi.left() > 1 ? 'Next attack' : 'Finish Multiattack'}; f.menu = []; }
  f.menuOpen = s.ui.menu === true && f.menu.length > 0;
  let note = '';
  if (s.step === 'attack') note = rollChoice() === 'both' && hasDamage(s.activity) ? 'Last choice: attack and damage.' : '';
  else if (s.step === 'result' && hasDamage(s.activity)) note = a?.hit.overall === 'miss' ? 'Missed: no damage rolled.' : 'Hit: roll damage, or close.';
  const arm = terminalState(s) && !pendingOf(s).length && autoCloseOn() && !closer.kept && !closer.paused;
  const status = s.ui.note || [note, statusLine({step: 'terminal', autoCloseOn: arm, kept: closer.kept})].filter(Boolean).join(' ');
  return {f, status};
}
function surfaceBody(s) {
  const preview = damagePreview(s);
  const avg = damageAverage(preview);
  const p = {rows: preview, avg: avg?.avg ?? null, critAvg: avg?.critAvg ?? null, reason: avg?.reason ?? ''};
  const cards = targetCards(s, p);
  const views = cards.map(c => c.view);
  const tiles = s.kind === 'attack' ? attackTileModel(s, cards, p) : effectTiles({kind: s.type, save: saveModel(s), targets: views, damage: avg?.avg != null ? {avg: p.avg, critAvg: p.critAvg} : (p.reason ? {avg: null, reason: p.reason} : null)});
  const sources = rerollSourcesFor(s);
  const bar = s.ui.ask ? rerollBar({sources, chosen: s.ui.source, dontAsk: false, state: s.reroll ?? {}}) : null;
  const fold = foldBody(s);
  const heading = s.type === 'heal' ? 'Healing' : cards.length > 1 ? 'Targets' : 'Target';
  const inner = `${s.multi ? sequenceHTML(s.multi.run) : ''}${tilesHTML(tiles)}${contextHTML(contextModel(s, cards))}${resultHTML(resultModel(s))}${targetsHTML(cards, heading)}${effectsAskHTML(s)}${maneuverHTML(freshManeuver(s))}${damageHTML(damageModel(s, p))}`
    + bonusHTML(s) + quickModeHTML(s) + (fold ? foldHTML({open: s.ui.fold === true, label: 'Roll options', body: fold}) : '') + rerollBarHTML(bar);
  return inner.trim() ? `<form class="agp-form" id="agp-form" data-agp-form autocomplete="off">${inner}</form>` : '';
}
function historyPop(s) {
  if (!s.ui.hist) return '';
  return historyPopHTML(listHTML(entries().slice(0, 5), {showWho: showAllEnabled()}), 'Open full history…');
}
function surfaceHTMLFor(s) {
  const body = surfaceBody(s);
  if (!body) return ''; // no rows to show: never an empty window
  const { f, status } = surfaceFooter(s);
  return surfaceHTML({step: s.step, head: {img: s.activity?.img || s.item?.img, title: s.item?.name ?? (s.type === 'heal' ? 'Healing' : 'Attack'), line: kindLine(s), gm: isGM(), historyOpen: s.ui.hist === true},
    body, footer: f, status, pop: historyPop(s)});
}

function castDoneHTML(s) {
  const verb = castVerb(s.activity).step, lines = s.cast?.lines ?? [];
  const more = s.type === 'save' ? `<p class="ag-field__hint">The targets roll their saves from the chat card.${canRollDamage(s) ? ' Roll the damage here, or with the card\'s Damage button.' : ''}</p>` : '';
  return `<div class="agp-result"><p class="agp-banner agp-banner--hit" role="status" aria-live="polite"><i class="fa-solid fa-wand-sparkles" aria-hidden="true"></i> ${verb === 'Cast' ? 'CAST' : 'USED'}</p>`
    + (lines.length ? `<ul class="agp-lines">${lines.map(l => `<li>${E(l)}</li>`).join('')}</ul>` : '') + `<p class="ag-field__hint">Posted to chat.</p>${more}${s.error ? `<p class="ag-field__hint is-error" role="alert">${E(s.error)}</p>` : ''}</div>`;
}
function castStalledHTML(s) {
  return `<div class="agp-result"><p class="agp-banner agp-banner--unknown" role="alert"><i class="fa-solid fa-circle-question" aria-hidden="true"></i> NOT FINISHED</p><p class="ag-field__hint">dnd5e did not finish this use. If a notice appeared, it says why (for example, no slot or charge left). Nothing was changed by the panel.</p></div>`;
}
function footerHTML(s) {
  const L = (action, text, attrs = '') => button(action, text, {kind: 'ghost', attrs});
  const P = (action, text, extra = '') => button(action, text, {kind: 'primary', attrs: `data-agp-primary ${extra}`});
  switch (s.step) {
    case 'done': if (canRollDamage(s)) return `<footer class="ag-footer">${L('agp-cancel', 'Close')}<span class="ag-footer__status"></span>${P('agp-roll-damage', 'Roll damage')}</footer>`; return `<footer class="ag-footer"><span class="ag-footer__status"></span>${P('agp-cancel', 'Close')}</footer>`;
    case 'cast': return `<footer class="ag-footer">${L('agp-cancel', 'Cancel')}<span class="ag-footer__status"></span><button type="submit" form="agp-form" class="ag-btn ag-btn--primary" data-agp-primary>${E(castVerb(s.activity).button)}</button></footer>`;
    case 'using': return `<footer class="ag-footer">${L('agp-cancel', 'Close')}<span class="ag-footer__status" role="status">${E(castVerb(s.activity).step === 'Cast' ? 'Casting…' : 'Using…')}</span></footer>`;
    default: return `<footer class="ag-footer"><span class="ag-footer__status"></span>${P('agp-cancel', 'Close')}</footer>`;
  }
}
/** The Multiattack steps: pick an option, then the sequence with a target for each attack. */
function multiHTMLFor(s) {
  const r = s.run, f = footerForRun(r);
  if (r.pending) f.primary = {...f.primary, disabled: true};
  f.menuOpen = s.ui.menu === true && f.menu.length > 0;
  const used = actionUsed(s.actor);
  const ctx = used === null ? '' : contextHTML({facts: [{text: 'Action', dot: used ? 'used' : 'free'}], chips: []});
  const status = s.ui.note || (r.phase === 'pick' ? 'Choose how to spend the action.' : r.phase === 'done' ? (closer.kept ? 'Stays open until you close it.' : autoCloseOn() ? `Closes in ${AUTO_CLOSE_MS / 1000} s.` : '') : r.pending ? 'Waiting for dnd5e…' : 'Ammunition and charges are used per attack.');
  return surfaceHTML({step: 'multi', head: {img: s.activity?.img || s.item?.img, title: s.item?.name ?? 'Multiattack', line: [s.actor?.name, 'Multiattack'].filter(Boolean).join(' · '), gm: isGM(), historyOpen: s.ui.hist === true},
    body: `<form class="agp-form" id="agp-form" data-agp-form autocomplete="off">${ctx}${phaseBody(r, targetChoices())}</form>`, footer: f, status, pop: historyPop(s)});
}
const CAST_STEPS = new Set(['cast', 'using', 'done', 'stalled']);
export function panelHTML(s) {
  if (!s) return ''; // no session: nothing to show, and the window closes instead of staying empty
  if (s.kind === 'multi') return multiHTMLFor(s);
  if (!CAST_STEPS.has(s.step)) return surfaceHTMLFor(s);
  const body = s.step === 'cast' ? castBodyHTML(s.model, s.error) : s.step === 'using' ? `<p class="agp-busy" role="status" aria-busy="true">${E(castVerb(s.activity).step === 'Cast' ? 'Casting…' : 'Using…')}</p>`
    : s.step === 'done' ? castDoneHTML(s) : castStalledHTML(s);
  return `<div class="agp" data-step="${E(s.step)}">${headHTML(s)}${castLineHTML(s)}<div class="agp-scroll">${body}</div>${footerHTML(s)}</div>`;
}
export function panelHelpHtml() {
  return `<p>The panel's first step, <strong>Cast</strong> (or <strong>Use</strong> for an item or feature), replaces dnd5e's usage window when there is something to choose: the spell slot level with the slots you have left, what changes at that level, whether you will start or end concentration, the costs (slots, charges, uses, ammunition, item quantity) and whether a template is placed. Press <em>Cast spell</em> and dnd5e takes the costs once and posts the card; when a cast places a template the window steps aside while you place it and comes back afterwards; a save spell then offers <em>Roll damage</em> on the finished card; the cast is recorded in the History and the damage or healing you roll next fills in the same entry; the same window then carries on to the attack, the damage or the healing. A cantrip or an item with nothing to choose skips this step. Everything shown is what dnd5e works out; <em>Use dnd5e's dialogs</em> in the window menu opens dnd5e's own usage window instead, and <em>Start with the Cast step</em> in the Combat Rolls options turns the step off.</p><p>The Combat Rolls panel replaces dnd5e's attack, damage and healing roll windows when you use an item or activity. Roll the attack, see the result and the targets, then roll the damage in the same window. Healing (such as Cure Wounds) and the damage of save spells and damage-only activities (such as Fireball) open the same panel in two steps: configure, then the result with a big total, the breakdown and the targets. A save spell shows its save DC above; the targets roll their own saves from the chat card.</p>`
    + `<ul><li>The <strong>History</strong> button (clock) in the header opens a popover with your last five actions; <strong>Open full history…</strong> shows the last 25 with the rolls, results, damage or healing and a time. Clear history is at the bottom of that window.</li></ul>`
    + `<ul><li>What you see of a target is up to your GM: hit or miss only, health and conditions, or everything. A target's AC is shown to players once a hit lands on it when the GM has <strong>Auto reveal AC on first hit</strong> on.</li><li>The big button rolls the attack and the damage; its arrow offers <strong>Roll attack only</strong> and <strong>Roll at normal</strong>. The panel closes a few seconds after a roll unless you press <strong>Keep open</strong>.</li>`
    + `<li><strong>Triple advantage</strong> rolls three d20 and keeps the highest, when you roll with Advantage.</li>`
    + `<li><strong>Critical hit</strong> is ticked for a critical attack roll. Other cases (a Paralyzed or Unconscious target within 5 feet) are suggested in a note, and you can always tick it yourself.</li>`
    + `<li><strong>Use dnd5e's dialogs</strong> in the window menu opens dnd5e's own window for this roll. Turn the panel off for good in the Combat Rolls options (Configure Settings, Ashen Gate | Combat Rolls).</li>`
    + `<li><strong>Bonus dice</strong> (Bless, Bane, Bardic Inspiration, Hex and similar) appear only when your character has the effect and dnd5e is not already counting it. Tick one to add its die to the roll. Bardic Inspiration is switched off after you roll with it. If its die size cannot be told, pick it once; it is remembered for the character.</li>`
    + `<li><strong>Cover</strong> on the target (half +2, three-quarters +5) is already in its AC; the result shows it. Pick a different cover per target on the Attack step if the token is wrong. Total cover cannot be targeted. The roll itself does not change.</li>`
    + `<li><strong>Once-per-turn damage</strong> such as Sneak Attack is a tick on the Damage step. After you roll damage with it ticked it shows Used this turn until your next turn in combat, the end of combat, or Reset. Outside combat it stays until Reset or the next combat round.</li>`
    + `<li><strong>Two-handed grip</strong> switches a versatile weapon between its normal and versatile damage.</li>`
    + `<li><strong>Reroll…</strong> opens one bar for Heroic Inspiration (you keep the replacement roll) and Lucky (you keep the higher roll); confirm there. <strong>Don't ask again</strong> hides the offer until Foundry reloads. It posts a second attack roll marked as a reroll and uses no ammunition. Halfling Lucky is already built into the roll.</li>`
    + `<li><strong>Use a maneuver?</strong> A Fighter with maneuvers, on their own character, sees this after an attack hits: one button per maneuver (with <em>on hit</em>, <em>Bonus Action</em> or <em>Action</em>) and how many Superiority Dice are left. A button uses the maneuver through dnd5e, which spends the die and posts its own card, and then the damage goes on. <strong>No maneuver</strong> or <strong>Roll damage</strong> skips it. With no dice left the buttons are disabled and it says so. Reactions such as Parry and Riposte are not listed (they are used on the enemy's turn). Nothing is ever used for you. <strong>Don't ask again</strong> hides it until Foundry reloads; <strong>Offer maneuvers on a hit</strong> in the options is the permanent switch.</li>`
    + `<li><strong>Reminders</strong> are short notes about long range, a hostile creature next to you, Prone and unseen creatures, and weapon mastery. They never change a roll.</li>`
    + `<li>Hide any of these for yourself under Panel options in the Combat Rolls options.</li>`
    + `<li><strong>Situational Bonus</strong> is under the damage: <em>Attack roll</em> goes on the d20, <em>Damage</em> on the damage (also the damage of Roll attack and damage). It is kept for that roll only.</li><li>Esc closes the panel. While a roll is pending (a hit with no damage yet, a set-up damage roll, an open offer) closing asks first; <strong>Keep rolling</strong> is the default. <strong>Reopen last roll</strong> in the History window brings back the last roll you closed.</li></ul>`;
}

/* ---------- binding ---------- */
function updatePreview(content) {
  const s = session; if (!s) return;
  if (s.step === 'attack') {
    refreshAttackEffects(s);
    const f = content.querySelector('[data-agp-formula]'); if (f) f.textContent = safe(() => attackBuild(s)[0]?.formula, '') || '';
    const r = content.querySelector('[data-agp-why]'); if (r) r.innerHTML = whyHTML(s);
    refreshTiles(content, s);
    for (const x of content.querySelectorAll('[data-agp-mode]')) x.setAttribute('aria-checked', String(Number(x.dataset.agpMode) === s.form.mode));
    const ctx = toggleCtx(s, 'attack');
    for (const el of content.querySelectorAll('[data-agp-lines]')) {
      const t = optionToggles('attack', ctx).find(x => x.id === el.dataset.agpLines);
      el.innerHTML = t ? optionLines(t, ctx).map(l => `<li>${E(l)}</li>`).join('') : '';
    }
  } else if (s.step === 'damage') {
    s.damageRolls = safe(() => damageBuild(s), s.damageRolls);
    const rows = content.querySelectorAll('.agp-dr .f'); (s.damageRolls ?? []).forEach((roll, i) => { if (rows[i]) rows[i].textContent = roll.formula; });
    if (rows.length !== (s.damageRolls ?? []).length) panel?.render();
  }
}
/** The tiles and chips depend on the mode, the bonus and the targets: refreshed in place, so typing in a field keeps its caret. */
function refreshTiles(content, s) {
  const tiles = content.querySelector?.('.agp-tiles'), ctx = content.querySelector?.('.agp-ctx');
  if (!tiles && !ctx) return;
  const preview = damagePreview(s), avg = damageAverage(preview), cards = targetCards(s, {rows: preview, avg: avg?.avg ?? null, critAvg: avg?.critAvg ?? null});
  if (tiles) tiles.outerHTML = tilesHTML(attackTileModel(s, cards, {avg: avg?.avg ?? null, critAvg: avg?.critAvg ?? null, reason: avg?.reason ?? ''}));
  if (ctx) ctx.outerHTML = contextHTML(contextModel(s, cards));
}
/** Esc, first press: closes an open menu, the History or the reroll bar and nothing else. True when it closed one. */
function closeOpenMenus(s) {
  if (!(s?.ui?.menu || s?.ui?.hist || s?.ui?.ask)) return false;
  s.ui.menu = s.ui.hist = s.ui.ask = false; panel?.render();
  return true;
}
/**
 * 0.8.2: Foundry closes the topmost window on Esc from its own key handler, wherever focus is, so Esc with a menu open closed the whole panel and dnd5e posted a bare item card.
 * While the panel is open this capture listener sees Esc first: with a menu, the History or the reroll bar open it closes only that and stops the key there.
 * With none open it does nothing, so the next Esc takes the normal path (Foundry's close, which asks first when a roll is pending).
 */
function escapeFirst(ev) {
  if (ev.key !== 'Escape' || ev.defaultPrevented || !session || !panel) return;
  if (closeOpenMenus(session)) { ev.preventDefault?.(); ev.stopPropagation?.(); }
}
let escapeArmed = false;
function armEscape() { if (!escapeArmed && typeof globalThis.addEventListener === 'function') { globalThis.addEventListener('keydown', escapeFirst, true); escapeArmed = true; } }
function disarmEscape() { if (escapeArmed) { globalThis.removeEventListener?.('keydown', escapeFirst, true); escapeArmed = false; } }
function bindPanel(content) {
  const s = session; if (!s) return;
  const img = content.querySelector('[data-agp-icon]');
  img?.addEventListener('error', () => { const f = globalThis.document?.createElement('span'); if (f) { f.className = 'agp-icon agp-icon--fallback'; f.setAttribute('aria-hidden', 'true'); f.innerHTML = '<i class="fa-solid fa-hand-fist"></i>'; img.replaceWith(f); } });
  const form = content.querySelector('[data-agp-form]');
  form?.addEventListener('submit', ev => { ev.preventDefault(); if (s.step === 'cast') castNow(s); else if (s.step === 'attack') submitAttack(s, {}); else if (s.step === 'damage') submitDamage(s); });
  // Esc closes an open menu, the History or the reroll bar first, then the panel.
  content.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    ev.preventDefault();
    ev.stopPropagation?.();   // 0.8.2: Foundry's own Esc handler must not also close the window (it would skip the menu, or ask twice)
    if (!closeOpenMenus(s)) void requestClose(s, {via: 'close'});
  });
  content.addEventListener('click', ev => { if (s.ui?.menu && !ev.target?.closest?.('.agp-split')) { s.ui.menu = false; panel?.render(); } });
  form?.addEventListener('input', ev => {
    const t = ev.target, name = t.name ?? '';
    if (name === 'situational') s.form.situational = t.value;
    else if (/^roll\.(\d+)\.situational$/.test(name)) s.form.damageSituational[name.split('.')[1]] = t.value;
    else if (t.dataset.agpField !== undefined && t.tagName !== 'SELECT') s.form.fields[name] = t.value;
    else return;
    updatePreview(content);
  });
  form?.addEventListener('change', ev => {
    if (s.step === 'cast') { castChanged(s, ev); return; }
    const t = ev.target, name = t.name ?? '';
    if (name === 'rollMode') { s.form.rollMode = t.value; return; }
    if (t.dataset.action === 'agp-reroll-dontask' || t.dataset.action === 'agp-mv-dontask') return;
    if (t.dataset.agpField !== undefined) {
      s.form.fields[name] = t.value;
      if (name.startsWith('die:')) rememberDie(s, name.slice(4), t.value);
      updatePreview(content); if (s.step === 'damage') panel?.render(); return;
    }
    if (['ability', 'attackMode', 'ammunition', 'mastery'].includes(name)) { s.form.selects[name] = t.value; updatePreview(content); return; }
    if (/^roll\.(\d+)\.damageType$/.test(name)) { s.form.damageType[name.split('.')[1]] = t.value; updatePreview(content); return; }
    if (t.dataset.agpToggle) {
      s.form.toggles[t.dataset.agpToggle] = t.checked;
      if (t.dataset.agpToggle === 'critical') { s.form.crit = t.checked; s.form.touched.crit = true; const c = content.querySelector('[data-agp-crit]'); if (c) c.textContent = t.checked ? 'Ticked by you.' : 'Unticked by you.'; }
      updatePreview(content);
      if (t.dataset.agpToggle !== 'critical' && s.step === 'damage') panel?.render();
    }
  });
  for (const b of content.querySelectorAll('[data-agp-mode]')) b.addEventListener('click', () => {
    s.form.mode = Number(b.dataset.agpMode); s.form.touched.mode = true;
    for (const x of content.querySelectorAll('[data-agp-mode]')) x.setAttribute('aria-checked', String(x === b));
    updatePreview(content);
  });
  for (const el of content.querySelectorAll('[data-agp-multi-target]')) el.addEventListener('change', () => { multi.target(el.dataset.agpMultiTarget, el.value); });
  const radios = content.querySelector('[role="radiogroup"]'); if (radios) bindRadioGroups(radios);
  for (const b of content.querySelectorAll('[data-action]')) b.addEventListener('click', () => { runAction2(s, b.dataset.action, b); });
}
const remember = (key, value) => { try { game.settings.set(ID, key, value)?.catch?.(() => {}); } catch { /* not remembered */ } };
/** One click on a button of the panel. Public so the click-count tests can drive the same paths the buttons do. */
export function runAction2(s, a, b = null) {
  const ui = s.ui;
  switch (a) {
    case 'agp-cancel': return requestClose(s, {via: 'close'});
    case 'agp-done': return requestClose(s, {via: 'done'});
    case 'agp-keep': closer.keep(); ui.menu = false; panel?.render(); return;
    case 'agp-back': backToResult(s); return;
    case 'agp-submit': submitDamage(s); return;
    case 'agp-roll-both': remember(SETTING.ROLL_CHOICE, 'both'); submitAttack(s, {chain: true}); return;
    case 'agp-roll-attack': remember(SETTING.ROLL_CHOICE, 'attack'); submitAttack(s, {chain: false}); return;
    case 'agp-roll-normal': submitAttack(s, {normal: true}); return;
    case 'agp-continue': if (s.mv?.state === 'open') s.mv = {state: 'skipped'}; s.mvHold = false; s.error = ''; s.autoDamage = true; ui.menu = false; startDamage(s); return;
    case 'agp-continue-crit': if (s.mv?.state === 'open') s.mv = {state: 'skipped'}; s.mvHold = false; s.error = ''; s.autoDamage = true; s.forceCrit = true; ui.menu = false; startDamage(s); return;
    case 'agp-menu': ui.menu = !ui.menu; panel?.render(); return;
    case 'agp-fold': ui.fold = !ui.fold; panel?.render(); return;
    case 'agp-target': { const id = b?.dataset?.agpTarget; if (id !== undefined) ui.open[id] = !ui.open[id]; panel?.render(); return; }
    case 'agp-history': if (s.kind === 'cast') { openHistory(); return; } ui.hist = !ui.hist; panel?.render(); return;
    case 'agp-history-full': ui.hist = false; panel?.render(); openHistory(); return;
    case 'agp-reroll-open': ui.ask = true; ui.menu = false; panel?.render(); return;
    case 'agp-reroll-no': ui.ask = false; panel?.render(); return;
    case 'agp-reroll-source': ui.source = b?.dataset?.agpSource ?? ui.source; panel?.render(); return;
    case 'agp-reroll-dontask': snoozeReroll(b?.checked === true); ui.ask = false; panel?.render(); return;
    case 'agp-reroll-yes': { const src = ui.source || rerollSourcesFor(s)[0]?.id; ui.ask = false; if (src) return rerollAttack(s, src); panel?.render(); return; }
    case 'agp-mv-use': return useManeuver(s, b?.dataset?.agpMv);
    case 'agp-mv-skip': if (s.mv?.state === 'open') { s.mv = {state: 'skipped'}; maneuverDone(s); } return;
    case 'agp-mv-dontask': snoozeManeuvers(b?.checked === true); if (s.mv?.state === 'open') s.mv = {state: 'skipped'}; maneuverDone(s); return;
    case 'agp-fx-ask': {
      const token = b?.dataset?.agpFx, msg = s.attack?.message; if (!token || !msg?.id) return;
      ui.fx = {...(ui.fx ?? {}), [token]: 'Asking the GM…'}; panel?.render();
      requestEffects({messageId: msg.id, targetToken: token}).then(t => { ui.fx[token] = t; }, err => { ui.fx[token] = err?.message ?? 'The GM could not be asked.'; }).finally(() => panel?.render());
      return;
    }
    case 'agp-multi-pick': multi.pick(b?.dataset?.agpOption); return;
    case 'agp-multi-start': multi.start(); return;
    case 'agp-multi-roll': ui.menu = false; return multi.rollCurrent();
    case 'agp-multi-all': ui.menu = false; return multi.rollAll();
    case 'agp-multi-skip': ui.menu = false; multi.skip(); return;
    case 'agp-multi-next': finishMulti(s); return;
    case 'agp-roll-damage': rollDamageFromCast(s); return;
    case 'agp-run': runAction(s, b?.dataset?.agpRun); return;
    default:
  }
}

function rememberDie(s, id, value) {
  const key = s.actor?.uuid ?? s.actor?.id; if (!key) return;
  const all = diceMemory();
  try { game.settings.set(ID, SETTING.DICE, {...all, [key]: {...(all[key] ?? {}), [id]: value}})?.catch?.(() => {}); } catch { /* not remembered */ }
}
/** A registry action button: confirm when the action asks, then run it. Reaches the world only through the entry's env calls. */
export async function runAction(s, token) {
  const [entryId, actionId, expanded] = String(token).split('|');
  const step = s.step === 'result' ? 'result' : s.step === 'damage' ? 'damage' : 'attack';
  const ctx = toggleCtx(s, step);
  const t = optionToggles(step, ctx).find(x => x.id === (expanded ?? entryId)) ?? optionToggles(step, ctx).find(x => x.id === entryId);
  const a = t && optionActions(t, ctx).find(x => x.id === actionId);
  if (!t || !a || typeof getOption(t.baseId)?.run !== 'function') return false;
  if (a.confirm && !(await confirmDialog(a.confirm.body, {title: a.confirm.title, yes: a.confirm.yes}))) return false;
  try { await t.run({...ctx, option: t}, actionId); } catch (e) { warnOnce('A panel action failed.', e); s.error = 'That did not work.'; panel?.render(); }
  return true;
}

/** Entry points for tests that drive the panel without a DOM. */
export { concentrationText as concentrationTextForTests };
export const __panel = {
  submitAttack: () => submitAttack(session), submitDamage: () => submitDamage(session), startDamage: () => startDamage(session),
  cast: () => castNow(session), rollDamage: () => rollDamageFromCast(session), castChange: ev => castChanged(session, ev), window: () => panel,
  fallbackNow, cancel, backToResult: () => backToResult(session), html: () => panelHTML(session),
  multi, closer, syncCloser, action: (a, el) => runAction2(session, a, el), swapContent, doneNow, endGrants: () => endGrants(session), refresh: () => refreshAttackEffects(session), critFor: () => critFor(session), run: token => runAction(session, token), updatePreview: () => updatePreview({querySelector: () => null, querySelectorAll: () => []})
};
