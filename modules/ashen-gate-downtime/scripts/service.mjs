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
 *   sources (optional, sources.mjs): the Profession Ledger and dnd5e for the standard activities; without it they take free text
 *   wallet (optional, any client, read-only): {coins(actorId) -> coins|null, party() -> coins|null}, for the affordability hint while planning
 *   onRequest({requestId, actorName, activityName, pending}) (optional, GM client): a player's request was just written (F4 notice).
 *   isPrimaryGM() (optional, default true): whether this client is the GM client that writes. Only one GM writes Downtime (Robb, Q10):
 *     a second GM's changes are refused with a plain sentence, never routed. primaryGMName() names the GM who writes.
 * }
 */
import {assertGM, refuse, DowntimeRefusal} from './guards.mjs';
import {CONTRACT, SETTING_STATE, SETTING_LIBRARY, SETTING_CONFIG, PAY_LABELS} from './constants.mjs';
import {normalizeConfig, configProblems, budgetOf, countLabel, slotMap, capacityOf, participant, liveRequests} from './rules.mjs';
import {longestRun} from './standard.mjs';
import * as ops from './ops.mjs';
import {validateActivity, normalizeActivity, planImport, applyPlan} from './source.mjs';
import {STARTER_ACTIVITIES} from './starter.mjs';
import {buildModel, requestView} from './model.mjs';
import {deliverRequest, requestOutstanding} from './outcome.mjs';
import {gpToCp, payerText, valueCp, cpText} from './cost.mjs';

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
  const viewDeps = (user = me()) => ({state: readState(), cfg: config(), library: library(), user: {id: user.id, isGM: user.isGM === true}, isOwner: deps.isOwner, actorInfo: deps.actorInfo, fundAvailable, fundName, candidates: () => { try { return deps.candidates?.() ?? []; } catch { return []; } }});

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
  /** Only one GM client writes (the primary GM, Foundry's active GM). Another GM is refused before anything changes. */
  const primaryOrRefuse = () => {
    if (!gm() || typeof deps.isPrimaryGM !== 'function' || deps.isPrimaryGM() !== false) return;
    const name = deps.primaryGMName?.();
    refuse(`${name ? `${name} is` : 'Another GM is'} running Downtime, and only one GM can change it. Ask them, or wait until they leave. Nothing was changed.`);
  };
  /** GM methods that change anything: the GM check, then the one-writer check. */
  const write = fn => guard((...args) => { primaryOrRefuse(); return fn(...args); });

  const gmConfig = guard(() => config());
  const saveConfig = write(patch => serial(async () => {
    if (!plain(patch)) refuse('Settings must be an object.');
    const cur = config();
    const next = {...cur, ...patch, intervals: {...cur.intervals, ...(patch.intervals ?? {})}, scribing: {...cur.scribing, ...(patch.scribing ?? {})}, outcomes: {...cur.outcomes, ...(patch.outcomes ?? {})}, camp: {...cur.camp, ...(patch.camp ?? {})}};
    const problems = configProblems(next);
    if (problems.length) refuse(problems[0]);
    await deps.settings.set(SETTING_CONFIG, next);
    return next;
  }));

  /** Adds the four generic starter activities the first time a GM opens Downtime. A deleted starter does not come back. */
  const seedLibrary = write(() => serial(async () => {
    const lib = storedLibrary();
    if (lib.seeded) return false;
    for (const rec of STARTER_ACTIVITIES) if (!lib.activities[rec.id]) lib.activities[rec.id] = normalizeActivity(rec);
    lib.seeded = true;
    await deps.settings.set(SETTING_LIBRARY, lib);
    return true;
  }));

  const saveActivity = write(rec => serial(async () => {
    const problems = validateActivity(rec);
    if (problems.length) refuse(problems[0]);
    if (registered.has(rec.id)) refuse('Another module registered that activity; it cannot be edited here.');
    const lib = storedLibrary();
    lib.activities[rec.id] = normalizeActivity(rec);
    await deps.settings.set(SETTING_LIBRARY, lib);
    return lib.activities[rec.id];
  }));

  const deleteActivity = write(id => serial(async () => {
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
  const applyImport = write(data => serial(async () => {
    const lib = storedLibrary();
    const plan = planImport(data, lib.activities);
    if (!plan.ok) refuse(plan.errors[0]);
    for (const r of plan.records) if (registered.has(r.id)) refuse(`${r.id}: another module registered that activity.`);
    lib.activities = applyPlan(plan, lib.activities);
    await deps.settings.set(SETTING_LIBRARY, lib);
    return plan.items;
  }));

  const createPeriod = write(input => mutate((s, e) => ops.createPeriod(s, input, e)).then(p => clone(p)));
  const updatePeriod = write(patch => mutate((s, e) => ops.updatePeriod(s, patch, e)).then(p => clone(p)));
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
  const presentPeriod = write(async (opts = {}) => {
    const cur = ops.activePeriod(readState());
    const wantCamp = (plain(opts) && typeof opts.openCamp === 'boolean' ? opts.openCamp : config().camp.autoOpen) && Boolean(config().camp.image);
    if (cur?.status === 'presented' && !wantCamp) refuse('This downtime has already been presented.');
    let p = cur;
    if (readState().camp.open) await mutate(s => ops.setLobbyCamp(s, false)); // the downtime's own camp takes over from the quiet one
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
  const setCampOpen = write(async open => {
    if (open === false && readState().camp.open) await setLobbyNow(false);
    const p = ops.activePeriod(readState());
    if (open === false && !p) return false;
    return setCampOpenNow(open).then(x => (x ? x.campOpen : false));
  });
  const setLobbyNow = async open => {
    const camp = await mutate(s => ops.setLobbyCamp(s, open));
    deps.channel.push('camp', {open, seq: camp.seq, periodId: 'lobby', label: ''}, campAudience());
    return camp;
  };
  /** GM only: opens the quiet camp on every player's screen without a presented downtime. No period is created or presented. */
  const bringToCamp = write(() => setLobbyNow(true).then(c => c.open));
  const closePeriod = write(async () => {
    const was = ops.activePeriod(readState())?.campOpen === true;
    const p = await mutate((s, e) => ops.closePeriod(s, e));
    if (was) pushCamp(false, p);
    return clone(p);
  });
  /** True when the Ledger names a check for this Research request on this client (so it can be rolled). */
  const rollable = r => {
    try { return (deps.sources?.checkFor?.({actorId: r.actorId, inputs: r.inputs, professionId: r.inputs?.professionId, check: {kind: 'research'}})?.options?.length ?? 0) > 0; } catch { return false; }
  };
  /** Approve/Adjust: Research with nothing to roll and no DC typed is decided by hand. The caller cannot set this itself. */
  const withManual = (id, adj) => {
    const {manualCheck, ...rest} = plain(adj) ? adj : {};
    void manualCheck;
    let r = null;
    try { r = freshRequest(id); } catch { return rest; }
    return ops.checkKind(r) === 'research' && !rollable(r) ? {...rest, manualCheck: true} : rest;
  };
  const approve = write((id, adj) => mutate((s, e) => ops.approveRequest(s, id, withManual(id, adj), e)).then(r => clone(r)));
  const adjust = write((id, adj) => mutate((s, e) => ops.adjustRequest(s, id, withManual(id, adj), e)).then(r => clone(r)));
  /**
   * GM: true when a Scribing request that uses the character's scroll can no longer find it (N4), so Approve…/Adjust… can offer
   * Scribe with a check instead. False when it is there, the spell is already on the sheet, or it cannot be told.
   */
  const scrollGone = guard(async id => {
    const r = freshRequest(id);
    if (!(r.inputs?.useScroll === true && r.inputs.scrollId) || r.actions?.spell || typeof deps.sources?.hasScroll !== 'function') return false;
    try { return (await deps.sources.hasScroll(r.actorId, r.inputs.scrollId))?.ok === false; } catch { return false; }
  });
  /** GM: whether this request's check is decided by hand (Research with no check to roll, decided or not yet). */
  const decidesByHand = id => {
    let r = null;
    try { r = freshRequest(id); } catch { return false; }
    if (ops.checkKind(r) !== 'research' || !gm()) return false;
    return r.check?.manual === true || ((r.check?.total ?? null) === null && !rollable(r));
  };
  /** GM only: Success / Not success by hand for Research with no check to roll. */
  const decideCheck = write((id, success) => mutate((s, e) => ops.decideCheck(s, id, {success, allowed: decidesByHand(id)}, e)).then(r => clone(r)));
  const reject = write((id, adj) => mutate((s, e) => ops.rejectRequest(s, id, adj, e)).then(r => clone(r)));
  const allowReroll = write(id => mutate(s => ops.allowReroll(s, id)).then(r => clone(r)));

  // ---------- done picking (GM) ----------
  /**
   * GM only: marks a character as done picking. Their plan locks for the rest of the period, and the owners' clients are told to send the
   * plan they hold (it lives only there) for the GM to answer, exactly as if the player had pressed Submit to GM. An empty plan just locks.
   */
  const lockCharacter = write(async actorId => {
    const token = typeof deps.randomId === 'function' ? deps.randomId() : globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
    const p = await mutate((s, e) => ops.setLock(s, actorId, true, e, {token}));
    // N5: only the owners' clients get the token; what they send with it is the plan they held, nothing new.
    deps.channel.push('lock', {actorId, periodId: p.id, name: deps.actorInfo(actorId)?.name ?? '', token}, deps.ownerIds(actorId));
    return true;
  });
  const unlockCharacter = write(async actorId => {
    const p = await mutate((s, e) => ops.setLock(s, actorId, false, e));
    deps.channel.push('unlock', {actorId, periodId: p.id}, deps.ownerIds(actorId));
    return true;
  });
  /** GM only: empties the Downtime log. Periods, requests, plans, locks and results are untouched. */
  const clearLog = write(() => mutate(s => ops.clearLog(s)));

  // ---------- the standard activities' result step (GM) ----------
  const resultRequest = id => {
    const r = freshRequest(id);
    if (!(r.status === 'approved' || (r.status === 'resolved' && !r.result.released))) refuse('That result has already been released.');
    return r;
  };
  const noSources = {ok: false, message: 'This needs the partner module, which is not available here.'};
  const act = async (id, run, mark) => {
    const out = await run();
    if (out?.ok) await mutate(s => ops.markAction(s, id, mark(out)));
    return out;
  };
  /** Runs the Ledger's craft for the request's recipe (its dialog, materials, item and XP are the Ledger's). Resolves {ok, message}. */
  const craftNow = write(id => queued(async () => {
    const r = resultRequest(id);
    if (!r.inputs?.recipeId) refuse('This request has no recipe to craft.');
    if (r.actions?.crafted) refuse('This has already been crafted.');
    if (!deps.sources?.craft) return noSources;
    return act(id, () => deps.sources.craft(r.actorId, r.inputs.recipeId), out => ({crafted: out.message}));
  }));
  const OLD_LEDGER = 'Update the Profession Ledger (0.51.0 or later) to give recipes from Downtime.';
  /** Every recipe of the request's profession, through the Ledger's recipeInfo. An older Ledger is refused with the plain reason. */
  const professionRecipes = r => {
    if (!deps.sources?.professionRecipes) return [];
    const list = deps.sources.professionRecipes(r.inputs.professionId, r.actorId);
    if (list === null) refuse(OLD_LEDGER);
    return list ?? [];
  };
  const recipeChoices = guard(async id => {
    const r = resultRequest(id);
    if (!r.inputs?.professionId) refuse('This request has no profession.');
    return professionRecipes(r);
  });
  const giveRecipe = write((id, recipeId) => queued(async () => {
    const r = resultRequest(id);
    if (!r.inputs?.professionId) refuse('This request has no profession.');
    if (r.check?.success !== true) refuse('A recipe can only be given when the check succeeded.');
    if (r.actions?.recipe) refuse('A recipe has already been given for this request.');
    if (!deps.sources?.giveRecipe) return noSources;
    const pick = professionRecipes(r).find(x => x.id === recipeId);
    if (!pick) refuse('Choose a recipe of this profession.');
    return act(id, () => deps.sources.giveRecipe(r.actorId, recipeId), () => ({recipe: pick.name}));
  }));
  const awardXp = write((id, amount) => queued(async () => {
    const r = resultRequest(id);
    if (!r.inputs?.professionId) refuse('This request has no profession.');
    if (r.actions?.xp) refuse('XP has already been awarded for this request.');
    if (!(Number.isSafeInteger(amount) && amount >= 1 && amount <= 100)) refuse('Award a whole number of XP from 1 to 100.');
    if (!deps.sources?.awardXp) return noSources;
    return act(id, () => deps.sources.awardXp(r.actorId, r.inputs.professionId, amount), () => ({xp: amount}));
  }));
  /**
   * Adds the scribed spell to the character (after a success, or from a scroll) and uses up the scroll when one was used. With a scroll, the
   * scroll must still be in the inventory before the spell is added; if the spell went on but the scroll could not be used up, pressing again
   * only uses up the scroll.
   */
  const addSpell = write(id => queued(async () => {
    const r = resultRequest(id);
    if (!r.inputs?.spellUuid) refuse('This request has no spell to add.');
    const scroll = r.inputs.useScroll === true && Boolean(r.inputs.scrollId);
    if (!(r.inputs.useScroll === true || r.check?.success === true)) refuse('The spell can only be added after a successful check, or from a scroll.');
    if (r.actions?.spell && !(scroll && !r.actions?.scroll)) refuse('The spell has already been added.');
    if (!deps.sources?.addSpell) return noSources;
    if (scroll && !r.actions?.spell && typeof deps.sources.hasScroll === 'function') {
      const here = await deps.sources.hasScroll(r.actorId, r.inputs.scrollId);
      if (!here?.ok) return {ok: false, message: here?.message || 'The spell scroll is no longer in the inventory, so the spell was not added.'};
    }
    const added = r.actions?.spell ? {ok: true, message: ''} : await act(id, () => deps.sources.addSpell(r.actorId, r.inputs.spellUuid), () => ({spell: true}));
    if (!added.ok || !scroll) return added;
    const used = await act(id, () => deps.sources.useScroll(r.actorId, r.inputs.scrollId), () => ({scroll: true}));
    return {ok: used.ok, message: [added.message, used.message].filter(Boolean).join(' ')};
  }));
  const resolve = write(async (id, input) => {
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
      if (!(r.status === 'resolved' && r.result.released && requestOutstanding(r))) continue;
      const rep = await deliverRequest({
        request: r, gifts: deps.gifts, payFund: config().outcomes.payFund, reason: `Downtime: ${library()[r.activityId]?.name ?? 'an activity'} for ${deps.actorInfo(r.actorId)?.name ?? 'a character'}`,
        actorExists: () => deps.actorInfo(r.actorId) !== null, actorName: deps.actorInfo(r.actorId)?.name ?? null,
        mark: patch => mutate((s, e) => ops.markDelivered(s, id, patch, e)),
      });
      rep.actorName = deps.actorInfo(r.actorId)?.name ?? 'A character';
      reports.push(rep);
      await announceGifts(r, rep);
    }
    return reports;
  });
  /** One chat line, whispered to the GM and the owners, saying what was just given. */
  async function announceGifts(r, rep) {
    const done = rep.lines.filter(l => l.ok && !l.already && l.kind !== 'cost'), paid = rep.lines.filter(l => l.ok && l.kind === 'cost');
    if (!done.length && !paid.length) return;
    const html = `<div class="agdt-gift"><h3>${esc(rep.actorName)}: ${esc(library()[r.activityId]?.name ?? 'Downtime')}</h3>${paid.length ? `<p>Paid: ${esc(paid.map(l => `${l.label}${l.paid ? ` (${l.paid})` : ''}`).join(', '))}.</p>` : ''}${done.length ? `<p>Received: ${esc(done.map(l => l.label).join(', '))}.</p>` : ''}</div>`;
    try { await deps.postChat(html, rep.actorName, {whisper: [...new Set([me().id, ...deps.ownerIds(r.actorId)])]}); }
    catch (err) { console.warn('ashen-gate-downtime | could not post the gift line', err); }
  }
  const pushResult = r => {
    const v = requestView(r, {...viewDeps(), user: {id: '', isGM: false}});
    deps.channel.push('result', {requestId: r.id, actorName: v.actorName, name: v.name, range: v.range, text: r.result.text, gold: r.gold, pay: v.payLabel, reply: r.reply, outcome: v.outcome, costText: v.cost?.text ?? ''}, deps.ownerIds(r.actorId));
  };
  /**
   * Releases results, gives the attached items and gold to the characters, and opens the pop-up on each affected player's screen (one message per
   * owner, never to other players). Releasing is safe to repeat: a released result is skipped and a line already given is never given twice.
   * The plain per-line report of what was and was not given is in lastDelivery().
   */
  const release = write(async ids => {
    const released = await mutate((s, e) => ops.releaseResults(s, ids, e));
    lastReport = await deliverIds(released.map(r => r.id));
    for (const r of released) pushResult(freshRequest(r.id));
    return released.map(r => r.id);
  });
  /** GM only: try again to give what is outstanding on released results (all of them, or the given request ids). */
  const deliver = write(async ids => {
    const all = Object.values(readState().periods).flatMap(p => Object.values(p.requests)).filter(r => r.status === 'resolved' && r.result.released && requestOutstanding(r)).map(r => r.id);
    const want = Array.isArray(ids) ? ids.filter(id => all.includes(id)) : all;
    lastReport = await deliverIds(want);
    for (const rep of lastReport) if (rep.lines.some(l => l.ok && !l.already)) pushResult(freshRequest(rep.requestId));
    return lastReport.map(r => structuredClone(r));
  });
  const listRequests = guard(() => buildModel(viewDeps()).queue);
  /** GM only: lets a released result's cost go (it could not be taken and will not be). */
  const waiveCost = write(id => mutate((s, e) => ops.waiveCost(s, id, e)).then(r => clone(r)));
  /** What the payer holds, in words, for the Approve… and Release results dialogs: {cp, text} or null when it cannot be read. */
  const payerFunds = (actorId, from) => {
    try { return deps.gifts?.funds?.(actorId, from) ?? null; } catch { return null; }
  };
  /**
   * GM only: the costs a release would take now, for the confirmation: [{requestId, actorName, name, amount, from, payer, short, holds}].
   * `short` warns that the payer cannot afford it (the release still goes ahead; the cost stays outstanding).
   */
  const costPreview = guard(ids => {
    const list = Object.values(readState().periods).flatMap(p => Object.values(p.requests))
      .filter(r => r.status === 'resolved' && !r.result.released && (!Array.isArray(ids) || ids.includes(r.id)));
    return list.map(r => {
      const amount = typeof r.gold === 'number' && r.gold > 0 ? r.gold : 0;
      if (!amount || r.pay_source === 'gm' || r.result.chargeCost === false) return null;
      const actorName = deps.actorInfo(r.actorId)?.name ?? 'A character', funds = payerFunds(r.actorId, r.pay_source);
      return {requestId: r.id, actorName, name: library()[r.activityId]?.name ?? 'Activity', amount, from: r.pay_source, payer: payerText(r.pay_source, actorName),
        short: funds ? funds.cp < gpToCp(amount) : false, holds: funds ? funds.text : null};
    }).filter(Boolean);
  });
  /** GM only: what the payer of a request holds, for Approve… ("[TEST] Mira has 10 gp"). null when it cannot be read. */
  const payerNote = guard((id, from = null) => {
    const r = freshRequest(id), who = from ?? r.pay_source;
    if (who === 'gm') return null;
    const funds = payerFunds(r.actorId, who);
    if (!funds) return null;
    return `${who === 'party_stash' ? 'The party fund has' : `${deps.actorInfo(r.actorId)?.name ?? 'The character'} has`} ${funds.text}.`;
  });

  /**
   * Whether the payer can afford an activity's gold, for the plan form and the camp card (never blocks anything): {text, short} or null when
   * there is no gold, the GM decides who pays, or what the payer holds cannot be read on this client. Read-only (deps.wallet).
   */
  function affordability(actorId, gold, from) {
    if (!(typeof gold === 'number' && Number.isFinite(gold) && gold > 0) || !['character', 'party_stash'].includes(from) || !deps.wallet) return null;
    let coins = null;
    try { coins = from === 'party_stash' ? deps.wallet.party?.() : deps.wallet.coins?.(actorId); } catch { coins = null; }
    if (!coins) return null;
    const have = valueCp(coins), short = have < gpToCp(gold);
    const who = from === 'party_stash' ? 'The party fund has' : gm() ? `${deps.actorInfo(actorId)?.name ?? 'The character'} has` : 'You have';
    return {short, text: `${who} ${cpText(have)}${short ? ': the GM may let the cost wait' : ''}`};
  }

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
    const {actorId, activityId, start, span, details, spell, level, what, effort, recipeId, professionId, spellUuid, useScroll, finalToken} = raw;
    return {actorId, activityId, start, span, details, spell, level, what, effort, recipeId, professionId, spellUuid, useScroll, finalToken: typeof finalToken === 'string' && finalToken.length <= 80 ? finalToken : null};
  };
  const STANDARD = ['crafting', 'research', 'scribing'];
  /**
   * What a character can pick for a standard activity, worked out on the GM's client from the partners (or free text). `user` is who asks:
   * for a player the partners answer as for that player (the Ledger's playerView), so a draft or GM-only recipe never reaches them.
   * N4: a spell this character already asked to scribe in this downtime (a live request) is left out, so it cannot be asked for twice. A
   * request whose check did not succeed does not count: the character can try that spell again.
   */
  async function optionsFor(actorId, activity, period, {ignoreId = null, user = me()} = {}) {
    if (!STANDARD.includes(activity?.kind)) return null;
    if (!deps.sources?.options) return {kind: activity.kind, mode: 'free', note: ''};
    const taken = slotMap(period, actorId, ignoreId), free = Array.from({length: capacityOf(period, actorId)}, (_, i) => i + 1).filter(n => !taken.has(n));
    try {
      const out = (await deps.sources.options(activity.kind, actorId, {cfg: config(), period: {type: period.type, length: period.length}, run: longestRun(free), playerView: user?.isGM !== true})) ?? {kind: activity.kind, mode: 'free', note: ''};
      if (out.mode === 'compendium' && Array.isArray(out.spells)) {
        const asked = new Set(liveRequests(period, actorId).filter(r => r.id !== ignoreId && r.inputs?.spellUuid && r.check?.success !== false).map(r => r.inputs.spellUuid));
        if (asked.size) {
          const spells = out.spells.filter(sp => !asked.has(sp.uuid));
          return {...out, spells, groups: Array.isArray(out.groups) ? out.groups.filter(g => spells.some(sp => sp.level === g.level)) : out.groups, requestedCount: asked.size};
        }
      }
      return out;
    } catch (err) {
      console.warn('ashen-gate-downtime | could not read the options', err);
      return {kind: activity.kind, mode: 'free', note: `The choices could not be read (${err?.message ?? err}), so this takes free text.`};
    }
  }
  const findOrRefuse = id => { try { return ops.findRequest(readState(), id); } catch { return refuse('That request no longer exists.'); } };
  /** The action as the GM's client runs it, for a user already identified by Foundry (the socket sender, or the local GM). */
  async function perform(action, user, payload) {
    accessOrRefuse(user);
    if (action === 'request') {
      const input = requestInput(payload);
      ownsOrRefuse(user, input.actorId);
      const p = ops.activePeriod(readState()), activity = library()[input.activityId];
      const options = p && participant(p, input.actorId) ? await optionsFor(input.actorId, activity, p, {user}) : null;
      const r = await mutate((s, e) => ops.submitRequest(s, input, {userId: user.id, isGM: user.isGM === true}, {...e, options}));
      // F4: a player's request arriving on the GM client that writes is announced quietly to that GM only (never the GM's own).
      if (!user.isGM) { try { deps.onRequest?.({requestId: r.id, actorName: deps.actorInfo(r.actorId)?.name ?? 'A character', activityName: activity?.name ?? 'an activity', pending: r.status === 'pending'}); } catch { /* the notice is optional */ } }
      return requestView(r, {...viewDeps(user), library: library()});
    }
    if (action === 'cancel') {
      const found = (() => { try { return ops.findRequest(readState(), payload?.requestId); } catch { return null; } })();
      if (!found) refuse('That request no longer exists.');
      ownsOrRefuse(user, found.request.actorId);
      await mutate((s, e) => ops.cancelRequest(s, payload.requestId, e, {isGM: user.isGM === true}));
      return {ok: true};
    }
    if (action === 'options') {
      const actorId = payload?.actorId;
      ownsOrRefuse(user, actorId);
      const p = ops.activePeriod(readState()), activity = library()[payload?.activityId];
      if (!p || (!user.isGM && p.status !== 'presented')) refuse('There is no open downtime period.');
      if (!participant(p, actorId)) refuse('That character is not part of this downtime.');
      if (!activity || !p.activities.includes(activity.id) || (!user.isGM && activity.visibility === 'gm')) refuse('That activity is not available in this downtime.');
      return optionsFor(actorId, activity, p, {user});
    }
    if (action === 'roll') {
      const found = findOrRefuse(payload?.requestId);
      ownsOrRefuse(user, found.request.actorId);
      const r = await mutate((s, e) => ops.recordRoll(s, payload.requestId, {total: payload?.total, userId: user.id}, e));
      return requestView(r, {...viewDeps(user), library: library()});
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
    if (user.isGM) { if (action !== 'options') primaryOrRefuse(); return perform(action, user, payload); }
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
  /** The choices for a standard activity (recipes, professions or spells), from the GM's client. */
  const options = (actorId, activityId) => route('options', {actorId, activityId});
  /**
   * Rolls the request's check through dnd5e on this client (the owner or the GM), with the DC as the target, and records the total.
   * `choice` is the index of the check to roll when the Ledger offers several. Resolves the request view, or null when the roll was cancelled.
   */
  async function roll(requestId, {choice = null} = {}) {
    const user = me(), m = model();
    if (user.isGM) primaryOrRefuse();
    const r = [...m.queue, ...m.characters.flatMap(c => c.requests)].find(x => x.id === requestId);
    if (!r) refuse('That request no longer exists.');
    if (!r.check || r.status !== 'approved') refuse('This request has no check to roll yet.');
    if (r.check.manual) refuse('There is no check to roll: the GM decides the result.');
    if (!r.check.canRoll) refuse('This check has already been rolled. The GM can allow a re-roll.');
    if (!user.isGM && !deps.isOwner(user.id, r.actorId)) refuse('You can only do this for a character you own.');
    if (!deps.sources?.rollCheck) refuse('Rolling is not available here.');
    const plan = deps.sources.checkFor(r);
    const option = plan.options[Number.isSafeInteger(choice) ? choice : plan.selected];
    if (!option) refuse('The Profession Ledger names no check for this profession. The GM decides the result.');
    const total = await deps.sources.rollCheck(r.actorId, option, r.check.dc);
    if (total === null) return null;
    return route('roll', {requestId, total});
  }
  const checkChoices = requestId => {
    const m = model(), r = [...m.queue, ...m.characters.flatMap(c => c.requests)].find(x => x.id === requestId);
    return r && deps.sources?.checkFor ? deps.sources.checkFor(r) : {options: [], selected: 0};
  };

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
    request, cancel, announce, charge, options, roll, checkChoices, affordability, standardAvailable: () => typeof deps.sources?.options === 'function',
    /** True when this client may change Downtime: a player (through the GM), or the GM client that writes. */
    canWrite: () => !gm() || typeof deps.isPrimaryGM !== 'function' || deps.isPrimaryGM() !== false,
    lockCharacter, unlockCharacter, clearLog, bringToCamp, allowReroll, scrollGone, craftNow, recipeChoices, giveRecipe, awardXp, addSpell,
    gmConfig, saveConfig, seedLibrary, saveActivity, deleteActivity, previewImport, applyImport,
    createPeriod, updatePeriod, presentPeriod, setCampOpen, closePeriod, approve, adjust, reject, resolve, release, deliver, waiveCost, costPreview, payerNote, decideCheck, decidesByHand, lastDelivery: guard(async () => structuredClone(lastReport)), listRequests,
    candidates: () => deps.candidates(), labels: {pay: PAY_LABELS}, contract: CONTRACT, countLabel,
  };
}
export {DowntimeRefusal};
