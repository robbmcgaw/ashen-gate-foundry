/**
 * The Downtime service: every read and change goes through here, and every GM method refuses a non-GM first (assertGM),
 * so a player who bypasses the window is stopped in the data layer. A player's own actions (request, cancel, announce)
 * travel to the primary GM's client, which writes. No Foundry globals: the world is injected.
 *
 * deps: {
 *   user() -> {id, isGM, name}, settings: {get(key), set(key, value) -> Promise}, now(),
 *   actorInfo(id) -> {name, img}|null, isOwner(userId, actorId), ownerIds(actorId) -> [non-GM user ids],
 *   candidates() -> [{id, name, img}] (characters a player owns), playerAccessFor(userId) -> boolean,
 *   channel: {ask(action, payload), push(kind, payload, recipients)}, postChat(html, alias) -> Promise,
 *   gifts (optional, GM client): {findItem(line), giveItem(actorId, line, grantKey) -> {already}, payCharacter(actorId, gp), fund: {available(), pay(gp, reason)}},
 *   playerIds() -> [non-GM user ids] (optional: who is told when the camp opens or closes; defaults to the owners of the characters in the downtime)
 * }
 */
import {assertGM, refuse, DowntimeRefusal} from './guards.mjs';
import {CONTRACT, SETTING_STATE, SETTING_LIBRARY, SETTING_CONFIG, PAY_LABELS} from './constants.mjs';
import {normalizeConfig, configProblems, budgetOf, countLabel} from './rules.mjs';
import * as ops from './ops.mjs';
import {validateActivity, normalizeActivity, planImport, applyPlan} from './source.mjs';
import {STARTER_ACTIVITIES} from './starter.mjs';
import {buildModel, requestView} from './model.mjs';
import {deliverRequest, outstanding as hasOutstanding} from './outcome.mjs';

const plain = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const clone = v => (v === undefined ? undefined : structuredClone(v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export function createService(deps) {
  const me = () => deps.user();
  const gm = () => me()?.isGM === true;
  const registered = new Map();
  const listeners = new Set();
  let queue = Promise.resolve();
  const serial = fn => { const run = queue.then(fn); queue = run.catch(() => {}); return run; };

  // ---------- reading ----------
  const config = () => normalizeConfig(clone(deps.settings.get(SETTING_CONFIG)));
  const storedLibrary = () => { const raw = clone(deps.settings.get(SETTING_LIBRARY)); return plain(raw) && plain(raw.activities) ? raw : {seeded: false, activities: {}}; };
  const readState = () => ops.readState(clone(deps.settings.get(SETTING_STATE)));
  /** Valid stored records plus the ones other modules registered this session. A stored record that fails validation is left out. */
  function library() {
    const out = {};
    for (const [id, rec] of Object.entries(storedLibrary().activities)) if (!validateActivity(rec).length && rec.id === id) out[id] = rec;
    for (const [id, rec] of registered) out[id] = {...rec, registered: true};
    return out;
  }
  const libraryProblems = () => Object.entries(storedLibrary().activities).flatMap(([id, rec]) => validateActivity(rec).concat(rec?.id === id ? [] : [`${id}: the stored id does not match its key.`]));
  const fundAvailable = () => deps.gifts?.fund?.available?.() === true;
  const fundName = () => deps.gifts?.fund?.name?.() ?? null;
  const env = (cfg = config()) => ({cfg, library: library(), actorName: id => deps.actorInfo(id)?.name ?? null, now: deps.now, fundAvailable});
  const viewDeps = (user = me()) => ({state: readState(), cfg: config(), library: library(), user: {id: user.id, isGM: user.isGM === true}, isOwner: deps.isOwner, actorInfo: deps.actorInfo, fundAvailable, fundName});

  /** Runs `fn(state, env)` on a copy of the state and saves it, one at a time. Nothing is saved when fn throws. */
  const mutate = fn => serial(async () => {
    const state = readState();
    const out = fn(state, env());
    state.rev += 1;
    await deps.settings.set(SETTING_STATE, state);
    return out;
  });

  // ---------- GM only ----------
  /** GM methods always return a promise; a non-GM gets a rejection before anything is read or written. */
  const guard = fn => async (...args) => { assertGM(me()); return fn(...args); };

  const gmConfig = guard(() => config());
  const saveConfig = guard(patch => serial(async () => {
    if (!plain(patch)) refuse('Settings must be an object.');
    const cur = config();
    const next = {...cur, ...patch, intervals: {...cur.intervals, ...(patch.intervals ?? {})}, scribing: {...cur.scribing, ...(patch.scribing ?? {})}, outcomes: {...cur.outcomes, ...(patch.outcomes ?? {})}, camp: {...cur.camp, ...(patch.camp ?? {})}};
    const problems = configProblems(next);
    if (problems.length) refuse(problems[0]);
    await deps.settings.set(SETTING_CONFIG, next);
    return next;
  }));

  /** Adds the four generic starter activities the first time a GM opens Downtime. A deleted starter does not come back. */
  const seedLibrary = guard(() => serial(async () => {
    const lib = storedLibrary();
    if (lib.seeded) return false;
    for (const rec of STARTER_ACTIVITIES) if (!lib.activities[rec.id]) lib.activities[rec.id] = normalizeActivity(rec);
    lib.seeded = true;
    await deps.settings.set(SETTING_LIBRARY, lib);
    return true;
  }));

  const saveActivity = guard(rec => serial(async () => {
    const problems = validateActivity(rec);
    if (problems.length) refuse(problems[0]);
    if (registered.has(rec.id)) refuse('Another module registered that activity; it cannot be edited here.');
    const lib = storedLibrary();
    lib.activities[rec.id] = normalizeActivity(rec);
    await deps.settings.set(SETTING_LIBRARY, lib);
    return lib.activities[rec.id];
  }));

  const deleteActivity = guard(id => serial(async () => {
    const lib = storedLibrary();
    if (!lib.activities[id]) refuse('That activity does not exist.');
    const state = readState();
    const used = Object.values(state.periods).some(p => p.activities.includes(id) || Object.values(p.requests).some(r => r.activityId === id));
    if (used) refuse('That activity is part of a downtime, so it cannot be deleted.');
    delete lib.activities[id];
    await deps.settings.set(SETTING_LIBRARY, lib);
    return true;
  }));

  const previewImport = guard(data => planImport(data, storedLibrary().activities));
  const applyImport = guard(data => serial(async () => {
    const lib = storedLibrary();
    const plan = planImport(data, lib.activities);
    if (!plan.ok) refuse(plan.errors[0]);
    for (const r of plan.records) if (registered.has(r.id)) refuse(`${r.id}: another module registered that activity.`);
    lib.activities = applyPlan(plan, lib.activities);
    await deps.settings.set(SETTING_LIBRARY, lib);
    return plan.items;
  }));

  const createPeriod = guard(input => mutate((s, e) => ops.createPeriod(s, input, e)).then(p => clone(p)));
  const updatePeriod = guard(patch => mutate((s, e) => ops.updatePeriod(s, patch, e)).then(p => clone(p)));
  /** Everyone who may see the camp: every player with access (not only the characters in this downtime), so a late joiner is covered too. */
  const campAudience = () => {
    const p = ops.activePeriod(readState());
    const ids = typeof deps.playerIds === 'function' ? deps.playerIds() : (p?.participants ?? []).flatMap(x => deps.ownerIds(x.actorId));
    return [...new Set(ids)].filter(id => deps.playerAccessFor(id));
  };
  const pushCamp = (open, p) => deps.channel.push('camp', {open, seq: Number.isSafeInteger(p?.campSeq) ? p.campSeq : 0, periodId: p?.id ?? '', label: p?.label ?? ''}, campAudience());
  /**
   * GM only: present the downtime (first press) and, when a campsite picture is set and the GM did not turn it off, open the camp on every
   * screen. Pressing it again on a presented downtime brings the camp back up for players who left it. opts.openCamp overrides the GM Setup tick.
   */
  const presentPeriod = guard(async (opts = {}) => {
    const cur = ops.activePeriod(readState());
    const wantCamp = (plain(opts) && typeof opts.openCamp === 'boolean' ? opts.openCamp : config().camp.autoOpen) && Boolean(config().camp.image);
    if (cur?.status === 'presented' && !wantCamp) refuse('This downtime has already been presented.');
    let p = cur;
    if (!cur || cur.status === 'setup') {
      p = await mutate((s, e) => ops.presentPeriod(s, e));
      const owners = [...new Set(p.participants.flatMap(x => deps.ownerIds(x.actorId)))];
      deps.channel.push('presented', {label: p.label}, owners);
    }
    if (wantCamp) p = await setCampOpenNow(true);
    return clone(p);
  });
  const setCampOpenNow = async open => {
    const p = await mutate((s, e) => ops.setCampOpen(s, open, e));
    if (p) pushCamp(open, p);
    return p;
  };
  /** GM only: open or close the camp for the table. Players are told at once over the socket; the flag is what a reload or a late joiner reads. */
  const setCampOpen = guard(open => setCampOpenNow(open).then(p => (p ? p.campOpen : false)));
  const closePeriod = guard(async () => {
    const was = ops.activePeriod(readState())?.campOpen === true;
    const p = await mutate((s, e) => ops.closePeriod(s, e));
    if (was) pushCamp(false, p);
    return clone(p);
  });
  const approve = guard((id, adj) => mutate((s, e) => ops.approveRequest(s, id, adj, e)).then(r => clone(r)));
  const adjust = guard((id, adj) => mutate((s, e) => ops.adjustRequest(s, id, adj, e)).then(r => clone(r)));
  const reject = guard((id, adj) => mutate((s, e) => ops.rejectRequest(s, id, adj, e)).then(r => clone(r)));
  const resolve = guard(async (id, input) => {
    const r = await mutate((s, e) => ops.resolveRequest(s, id, input, e));
    const e = env();
    for (const fn of [...listeners]) { try { fn({requestId: r.id, periodId: r.periodId, actorId: r.actorId, activityId: r.activityId, status: r.status}); } catch (err) { console.warn('ashen-gate-downtime | onResolved listener failed', err); } }
    return requestView(r, {...viewDeps(), library: e.library});
  });
  // ---------- delivering items and gold ----------
  let dq = Promise.resolve(), lastReport = [];
  const queued = fn => { const run = dq.then(fn); dq = run.catch(() => {}); return run; };
  const freshRequest = id => ops.findRequest(readState(), id).request;
  /** Gives what is outstanding on the given released requests, one request at a time and one line at a time. Safe to repeat. */
  const deliverIds = ids => queued(async () => {
    const reports = [];
    for (const id of ids) {
      let r;
      try { r = freshRequest(id); } catch { continue; }
      if (!(r.status === 'resolved' && r.result.released && hasOutstanding(r.result))) continue;
      const rep = await deliverRequest({
        request: r, gifts: deps.gifts, payFund: config().outcomes.payFund, reason: `Downtime: ${library()[r.activityId]?.name ?? 'an activity'} for ${deps.actorInfo(r.actorId)?.name ?? 'a character'}`,
        actorExists: () => deps.actorInfo(r.actorId) !== null,
        mark: patch => mutate(s => ops.markDelivered(s, id, patch)),
      });
      rep.actorName = deps.actorInfo(r.actorId)?.name ?? 'A character';
      reports.push(rep);
      await announceGifts(r, rep);
    }
    return reports;
  });
  /** One chat line, whispered to the GM and the owners, saying what was just given. */
  async function announceGifts(r, rep) {
    const done = rep.lines.filter(l => l.ok && !l.already);
    if (!done.length) return;
    const html = `<div class="agdt-gift"><h3>${esc(rep.actorName)}: ${esc(library()[r.activityId]?.name ?? 'Downtime')}</h3><p>Received: ${esc(done.map(l => l.label).join(', '))}.</p></div>`;
    try { await deps.postChat(html, rep.actorName, {whisper: [...new Set([me().id, ...deps.ownerIds(r.actorId)])]}); }
    catch (err) { console.warn('ashen-gate-downtime | could not post the gift line', err); }
  }
  const pushResult = r => {
    const v = requestView(r, {...viewDeps(), user: {id: '', isGM: false}});
    deps.channel.push('result', {requestId: r.id, actorName: v.actorName, name: v.name, range: v.range, text: r.result.text, gold: r.gold, pay: v.payLabel, reply: r.reply, outcome: v.outcome}, deps.ownerIds(r.actorId));
  };
  /**
   * Releases results, gives the attached items and gold to the characters, and opens the pop-up on each affected player's screen (one message per
   * owner, never to other players). Releasing is safe to repeat: a released result is skipped and a line already given is never given twice.
   * The plain per-line report of what was and was not given is in lastDelivery().
   */
  const release = guard(async ids => {
    const released = await mutate((s, e) => ops.releaseResults(s, ids, e));
    lastReport = await deliverIds(released.map(r => r.id));
    for (const r of released) pushResult(freshRequest(r.id));
    return released.map(r => r.id);
  });
  /** GM only: try again to give what is outstanding on released results (all of them, or the given request ids). */
  const deliver = guard(async ids => {
    const all = Object.values(readState().periods).flatMap(p => Object.values(p.requests)).filter(r => r.status === 'resolved' && r.result.released && hasOutstanding(r.result)).map(r => r.id);
    const want = Array.isArray(ids) ? ids.filter(id => all.includes(id)) : all;
    lastReport = await deliverIds(want);
    for (const rep of lastReport) if (rep.lines.some(l => l.ok && !l.already)) pushResult(freshRequest(rep.requestId));
    return lastReport.map(r => structuredClone(r));
  });
  const listRequests = guard(() => buildModel(viewDeps()).queue);

  // ---------- players (and the GM) ----------
  function accessOrRefuse(user) {
    if (!user.isGM && !deps.playerAccessFor(user.id)) refuse('The GM has hidden this Ashen Gate player interface.');
  }
  function ownsOrRefuse(user, actorId) {
    if (typeof actorId !== 'string' || deps.actorInfo(actorId) === null) refuse('That character no longer exists.');
    if (!user.isGM && !deps.isOwner(user.id, actorId)) refuse('You can only do this for a character you own.');
  }
  const requestInput = raw => {
    if (!plain(raw)) refuse('Choose an activity first.');
    const {actorId, activityId, start, span, details, spell, level, what, effort} = raw;
    return {actorId, activityId, start, span, details, spell, level, what, effort};
  };
  /** The action as the GM's client runs it, for a user already identified by Foundry (the socket sender, or the local GM). */
  async function perform(action, user, payload) {
    accessOrRefuse(user);
    if (action === 'request') {
      const input = requestInput(payload);
      ownsOrRefuse(user, input.actorId);
      const r = await mutate((s, e) => ops.submitRequest(s, input, {userId: user.id, isGM: user.isGM === true}, e));
      return requestView(r, {...viewDeps(user), library: library()});
    }
    if (action === 'cancel') {
      const found = (() => { try { return ops.findRequest(readState(), payload?.requestId); } catch { return null; } })();
      if (!found) refuse('That request no longer exists.');
      ownsOrRefuse(user, found.request.actorId);
      await mutate((s, e) => ops.cancelRequest(s, payload.requestId, e));
      return {ok: true};
    }
    if (action === 'announce') {
      const found = (() => { try { return ops.findRequest(readState(), payload?.requestId); } catch { return null; } })();
      if (!found) refuse('That request no longer exists.');
      if (user.isGM || !deps.isOwner(user.id, found.request.actorId)) refuse('Only the player can announce their own result.');
      const r = await mutate(s => ops.markAnnounced(s, payload.requestId));
      return announcement(r);
    }
    if (action === 'charge') {
      ownsOrRefuse(user, payload?.actorId);
      const r = await mutate((s, e) => ops.chargeSlots(s, plain(payload) ? payload : {}, {userId: user.id}, e));
      return requestView(r, {...viewDeps(user), library: library()});
    }
    return refuse('Unknown action.');
  }
  /** What the table sees when a player announces. Built from the stored result, never from text the client sends. */
  function announcement(r) {
    const lib = library(), v = requestView(r, {...viewDeps(), library: lib, user: {id: '', isGM: false}});
    return {actorName: v.actorName, name: v.name, range: v.range, text: r.result.text};
  }

  const route = async (action, payload) => {
    const user = me();
    if (user.isGM) return perform(action, user, payload);
    accessOrRefuse(user);
    return deps.channel.ask(action, payload);
  };
  const request = async input => route('request', requestInput(input));
  const cancel = requestId => route('cancel', {requestId});
  const announce = async requestId => {
    const user = me();
    if (user.isGM) refuse('Only the player can announce their own result.');
    const a = await route('announce', {requestId});
    const html = `<div class="agdt-announce"><h3>${esc(a.actorName)}: ${esc(a.name)}</h3><p>${esc(a.text).replace(/\n/g, '<br>')}</p></div>`;
    await deps.postChat(html, a.actorName);
    return a;
  };
  const charge = (actor, amount, {source, reason} = {}) => route('charge', {actorId: typeof actor === 'string' ? actor : actor?.id, amount, source, reason});

  // ---------- read API ----------
  const model = () => buildModel(viewDeps());
  /** The period as this viewer may see it: null when there is none, or while the GM is still setting it up (players). */
  function getPeriod() {
    const p = model().period;
    return p ? {id: p.id, label: p.label, type: p.type, unit: p.unit, length: p.length, status: 'open', phase: p.status, carryOver: p.carryOver, maxActivities: p.maxActivities, activities: [...p.activityIds]} : null;
  }
  function getBudget(actor) {
    const actorId = typeof actor === 'string' ? actor : actor?.id;
    const user = me(), state = readState(), p = ops.activePeriod(state);
    if (!p || (p.status !== 'presented' && !user.isGM)) return null;
    if (!user.isGM && !deps.isOwner(user.id, actorId)) refuse('You can only see the time of a character you own.');
    if (!p.participants.some(x => x.actorId === actorId)) return null;
    return {...budgetOf(p, actorId), unit: p.unit};
  }
  function registerActivity(def) {
    const problems = validateActivity(def);
    if (problems.length) refuse(problems[0]);
    if (storedLibrary().activities[def.id]) refuse(`${def.id} is already in the library.`);
    registered.set(def.id, normalizeActivity(def));
    return () => registered.delete(def.id);
  }
  function onResolved(fn) {
    if (typeof fn !== 'function') refuse('onResolved needs a function.');
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return {
    perform, model, config, library, libraryProblems, getPeriod, getBudget, registerActivity, onResolved,
    request, cancel, announce, charge,
    gmConfig, saveConfig, seedLibrary, saveActivity, deleteActivity, previewImport, applyImport,
    createPeriod, updatePeriod, presentPeriod, setCampOpen, closePeriod, approve, adjust, reject, resolve, release, deliver, lastDelivery: guard(async () => structuredClone(lastReport)), listRequests,
    candidates: () => deps.candidates(), labels: {pay: PAY_LABELS}, contract: CONTRACT, countLabel,
  };
}
export {DowntimeRefusal};
