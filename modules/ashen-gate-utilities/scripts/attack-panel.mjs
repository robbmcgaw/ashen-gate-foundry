/* ---- 0.40.0 Attack and Damage panel: the window and the dnd5e wiring. ----
   One small ApplicationV2 that takes the place of dnd5e's two roll dialogs for item/activity attacks. It is never opened by us: dnd5e's own
   rolling pipeline (BasicRoll.buildConfigure) asks `dialog.applicationClass.configure(config, dialog, message)` for the rolls, and in the pre-roll hooks
   (`dnd5e.preRollAttackV2`, `dnd5e.preRollDamageV2`) we hand it a class whose `configure` shows the panel instead. dnd5e then evaluates, posts the chat
   message and consumes ammunition exactly as before; we never call Activity#use, so uses and resources are consumed once, by dnd5e, in the use step.
   Fail-soft: any missing API or thrown error falls back to the dialog class dnd5e had chosen, with one console warning. */
import {ID, VERSION, escapeHTML as E} from './core.mjs';
import {button, tip, focusKey, restoreFocus, guardKeys} from './ui-parts.mjs';
import {bindRadioGroups} from './ag-html.mjs';
import {infoDialog} from './ag-dialogs.mjs';
import {
  SETTING, PANEL_ID, ADV, PANEL_DEFAULT_WIDTH, clampPosition, positionToSave, rollModeChoices, pickRollMode, preselectMode, modeReason,
  applyAdvantageChoice, applyCriticalChoice, FormValues, buildRolls, d20Summary, evaluateHit, tokensAdjacent, critDecision, criticalRangeText,
  buildEffects, sortEffects, EFFECT_SOURCE_LABEL, optionToggles, toggleText, afterAttack, transition, resultSentence, damageRows
} from './attack-panel-core.mjs';

const safe = (fn, fallback) => { try { return fn(); } catch { return fallback; } };
let installed = false, warned = false, panel = null, session = null, sessionSeq = 0, positionTimer = null;
const handled = new WeakSet();

/** One console warning per page load; dnd5e's own dialog runs instead. */
export function warnOnce(message, err) {
  if (warned) return false;
  warned = true;
  console.warn(`[${ID}] ${message} dnd5e's own roll dialogs are used instead.`, err ?? '');
  return true;
}
export function resetForTests() { warned = false; installed = false; session = null; panel = null; sessionSeq = 0; }
export const currentSession = () => session;

/* ---------- settings ---------- */
export const panelEnabled = () => safe(() => game.settings.get(ID, SETTING.ENABLED) !== false, false);
export const autoAdvance = () => safe(() => game.settings.get(ID, SETTING.AUTO) !== false, true);
const rememberedMode = () => safe(() => game.settings.get(ID, SETTING.MODE), '');
export function registerAttackPanelSettings() {
  game.settings.register(ID, SETTING.ENABLED, {name: 'Utilities: Use the Attack and Damage panel', scope: 'client', config: false, type: Boolean, default: true});
  game.settings.register(ID, SETTING.AUTO, {name: 'Utilities: Attack and Damage panel auto-advance', scope: 'client', config: false, type: Boolean, default: true, onChange: () => panel?.rendered && panel.render().catch(() => {})});
  game.settings.register(ID, SETTING.MODE, {name: 'Utilities: Attack and Damage panel roll mode', scope: 'client', config: false, type: String, default: ''});
  game.settings.register(ID, SETTING.POSITION, {name: 'Utilities: Attack and Damage panel position', scope: 'client', config: false, type: Object, default: {}});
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
  if (missing.length) { warnOnce(`The Attack and Damage panel needs ${missing.join(', ')}, which this world does not have.`); return false; }
  Hooks.on('dnd5e.preRollAttackV2', onPreAttack);
  Hooks.on('dnd5e.preRollDamageV2', onPreDamage);
  Hooks.on('dnd5e.postRollAttack', onPostAttack);
  installed = true;
  return true;
}

/* ---------- hooks ---------- */
const isAttackActivity = a => a?.type === 'attack' && typeof a.rollDamage === 'function' && a.item && typeof a.getActionType === 'function';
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
  } catch (e) { warnOnce('The Attack and Damage panel could not take over this attack roll.', e); }
}
export function onPreDamage(config, dialog, message) {
  try {
    if (!panelEnabled() || dialog?.configure === false) return;
    const activity = config?.subject;
    if (!isAttackActivity(activity)) return;
    const base = diceApps().DamageRollConfigurationDialog;
    if (!mayReplace(dialog, base)) return;
    // Our own request for the damage step, or a damage roll from the chat card button or a macro.
    if (config.agPanel && !(session && session.id === config.agPanel)) return;
    dialog.applicationClass = adapter('damage', base);
  } catch (e) { warnOnce('The Attack and Damage panel could not take over this damage roll.', e); }
}
export function onPostAttack(rolls, data) {
  try {
    const s = session;
    if (!s || s.kind !== 'attack' || s.step !== 'rolling' || s.activity !== data?.subject) return;
    attackRolled(s, rolls);
  } catch (e) { warnOnce('The Attack and Damage panel could not show the attack result.', e); }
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
    return {name: doc.name, ac: a?.statuses?.has('coverTotal') ? null : a?.system?.attributes?.ac?.value ?? null, token: doc.uuid, actor: a?.uuid, statuses: new Set(a?.statuses ?? [])};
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
    id: `agp-${++sessionSeq}`, kind, step: kind === 'attack' ? 'attack' : 'damage', activity, item: activity.item, actor: actorOf(activity),
    original, config, dialog, message, resolveConfigure: null, configured: null, attack: null, damage: null, error: '',
    form: {situational: '', rollMode: '', mode: ADV.NORMAL, triple: false, toggles: {}, touched: {}, selects: {}, damageType: {}, damageSituational: {}},
    effects: [], defaults: {}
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
    cancelPending();
    const s = newSession(kind, config.subject, original, config, dialog, message);
    session = s;
    if (kind === 'attack') { setupAttack(s); } else { setupDamage(s, config, dialog, message); }
    const promise = holdConfigure(s);
    await showPanel();
    return await promise;
  } catch (e) {
    warnOnce('The Attack and Damage panel hit an error.', e);
    const stale = session; session = null;
    stale?.resolveConfigure?.([]);
    closePanelQuietly();
    return fall();
  }
}
function cancelPending() { const s = session; if (s?.resolveConfigure) s.resolveConfigure([]); session = null; }

/* ---------- attack step ---------- */
function attackFormValues(s) {
  const f = s.form, o = s.dialog.options ?? {}, v = {'roll.0.situational': f.situational};
  for (const key of ['ability', 'ammunition', 'attackMode', 'mastery']) if (f.selects[key] !== undefined) v[key] = f.selects[key];
  return new FormValues(v);
}
/** What a registry toggle's detect/apply/text see. */
function toggleCtx(s, step) {
  return {actor: s.actor, item: s.item, activity: s.activity, targets: step === 'attack' ? currentTargets() : (s.attack?.targets ?? currentTargets()), step,
    mode: s.form.mode, adv: ADV, defaults: s.defaults, roll: null, crit: s.crit, allowCritical: s.allowCritical};
}
function attackBuild(s, {final = false, raw = false} = {}) {
  const f = s.form;
  const ctx = toggleCtx(s, 'attack');
  return buildRolls({
    process: s.config, RollType: CONFIG.Dice.D20Roll, buildConfig: s.dialog.options?.buildConfig, form: attackFormValues(s), app: panel,
    finalize: raw ? null : work => {
      for (const r of work.rolls ?? []) applyAdvantageChoice(r, {mode: f.mode, triple: false}, ADV);
      for (const t of optionToggles('attack', ctx)) if (f.toggles[t.id] === true) t.apply(ctx, work, true);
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
  const raw = attackBuild(s, {raw: true});
  s.defaults = {elvenAccuracy: raw[0]?.options?.elvenAccuracy === true};
  f.toggles.tripleAdvantage = s.defaults.elvenAccuracy;
  f.rollMode = pickRollMode(rememberedMode(), rollModeChoices(CONFIG.ChatMessage.modes), s.message.rollMode ?? safe(() => CONFIG.Dice.BasicRoll.getMessageMode(), 'public'));
  refreshAttackEffects(s);
}
function refreshAttackEffects(s) {
  const ab = s.form.selects.ability ?? s.config.ability, mode = s.form.selects.attackMode ?? s.config.attackMode;
  s.effects = sortEffects(buildEffects({kind: 'attack', actor: s.actor, item: s.item, activity: s.activity, actionType: safe(() => s.activity.getActionType(mode)), ability: ab, targets: currentTargets(), statusName}));
}
function submitAttack(s) {
  const rolls = attackBuild(s, {final: true});
  s.message.rollMode = s.form.rollMode;
  saveRollMode(s.form.rollMode);
  s.step = transition(s.step, 'rolled');
  panel?.render();
  s.resolveConfigure?.(rolls);
}

/* ---------- result step ---------- */
function attackRolled(s, rolls) {
  const roll = rolls?.[0];
  const msg = roll?.parent ?? null;
  const d = d20Summary(roll);
  const targets = targetsOf(msg);
  const hit = evaluateHit({total: roll?.total, natural: d.natural, isCritical: roll?.isCritical === true, isFumble: roll?.isFumble === true, targets});
  hit.rows.forEach((r, i) => { r.statuses = targets[i]?.statuses ?? new Set(); r.adjacent = adjacency(msg, targets[i] ?? {}); });
  s.attack = {rolls, roll, message: msg, d20: d, hit, targets, total: roll?.total, isCritical: roll?.isCritical === true, isFumble: roll?.isFumble === true, formula: roll?.formula ?? ''};
  s.step = transition('rolling', 'result');
  s.error = '';
  const next = afterAttack({overall: hit.overall, hasDamage: hasDamage(s.activity), auto: autoAdvance()});
  if (next === 'damage') startDamage(s); else panel?.render();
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
    warnOnce('The Attack and Damage panel could not roll the damage.', e);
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
  return {...d, checked: d.checked || fromChat};
}

/* ---------- damage step ---------- */
function setupDamage(s, config, dialog, message) {
  s.damage = {config, dialog, message};
  s.form.rollMode = pickRollMode(rememberedMode(), rollModeChoices(CONFIG.ChatMessage.modes), message.rollMode ?? safe(() => CONFIG.Dice.BasicRoll.getMessageMode(), 'public'));
  const crit = critFor(s);
  s.crit = crit; s.form.crit = crit.checked;
  s.allowCritical = config.critical?.allow !== false;
  s.step = 'damage';
  s.effects = sortEffects(buildEffects({kind: 'damage', actor: s.actor, item: s.item, activity: s.activity, actionType: safe(() => s.activity.getActionType(config.attackMode)), ability: config.ability, targets: [], statusName}));
  s.damageRolls = damageBuild(s);
}
async function enterDamage(s, original, config, dialog, message) {
  s.original = original; s.config = config; s.dialog = dialog; s.message = message;
  s.form.damageType = {}; s.form.damageSituational = {};
  setupDamage(s, config, dialog, message);
  const promise = holdConfigure(s);
  await showPanel();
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
      applyCriticalChoice(work, s.allowCritical !== false && s.form.crit === true);
      const ctx = toggleCtx(s, 'damage');
      for (const t of optionToggles('damage', ctx)) if (t.id !== 'critical' && s.form.toggles[t.id] === true) t.apply(ctx, work, true);
    }});
}
function submitDamage(s) {
  const rolls = damageBuild(s);
  s.message.rollMode = s.form.rollMode;
  saveRollMode(s.form.rollMode);
  s.step = 'rolling'; s.posting = 'damage';
  panel?.render();
  s.resolveConfigure?.(rolls);
}
function finishDamage(s, rolls) {
  s.damageCall = null; s.posting = null;
  if (session !== s) return;
  if (rolls?.length) { s.damageResult = rolls.map(r => ({total: r.total, type: r.options?.type ?? '', formula: r.formula, critical: r.isCritical === true})); s.step = 'rolled'; }
  else if (s.step === 'rolling' || s.step === 'damage') s.step = s.attack ? 'result' : 'closed';
  if (s.step === 'closed') closePanelQuietly(); else panel?.render();
}
const saveRollMode = mode => { try { game.settings.set(ID, SETTING.MODE, mode)?.catch?.(() => {}); } catch { /* the choice is simply not remembered */ } };

/* ---------- the window ---------- */
async function showPanel() {
  const Cls = panelClass();
  if (!panel || panel._destroyed) panel = new Cls({position: initialPosition()});
  await panel.render({force: true});
}
function closePanelQuietly() { try { const p = panel; if (p) { p.silent = true; p.close({force: true}).catch?.(() => {}); } } catch { /* nothing to close */ } }
function initialPosition() {
  const saved = safe(() => game.settings.get(ID, SETTING.POSITION), {});
  const vp = {width: globalThis.innerWidth ?? 1280, height: globalThis.innerHeight ?? 720};
  return clampPosition(saved, vp) ?? {width: PANEL_DEFAULT_WIDTH, left: Math.max(0, vp.width - PANEL_DEFAULT_WIDTH - 340), top: 96};
}

let PanelClass = null;
function panelClass() {
  if (PanelClass) return PanelClass;
  const {ApplicationV2} = foundry.applications.api;
  PanelClass = class AttackDamagePanel extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: PANEL_ID, classes: ['ag-app', 'agp-app'], tag: 'div',
      window: {title: 'Attack and Damage', resizable: false, minimizable: true, controls: [
        {action: 'agpFallback', icon: 'fa-solid fa-rotate-left', label: 'Use dnd5e\'s dialogs'},
        {action: 'agpHelp', icon: 'fa-solid fa-circle-question', label: 'Help'}
      ]},
      position: {width: PANEL_DEFAULT_WIDTH},
      actions: {agpFallback: () => fallbackNow(), agpHelp: () => infoDialog('Attack and Damage Help', panelHelpHtml())}
    };
    async _renderHTML() { return panelHTML(session); }
    _replaceHTML(html, content) {
      const active = globalThis.document?.activeElement;
      const key = active && content.contains?.(active) ? focusKey(active) : null;
      const body = content.querySelector?.('.agp-scroll');
      const scroll = body && content.dataset.agpStep === session?.step ? body.scrollTop : 0;
      content.innerHTML = html; content.dataset.agpStep = session?.step ?? '';
      guardKeys(content);
      bindPanel(content);
      const nextBody = content.querySelector?.('.agp-scroll'); if (nextBody && scroll) nextBody.scrollTop = scroll;
      if (!restoreFocus(content, key)) content.querySelector?.('[data-agp-primary], form input, form select')?.focus?.({preventScroll: true});
    }
    _onPosition(position) {
      super._onPosition?.(position);
      clearTimeout(positionTimer);
      positionTimer = setTimeout(() => { try { game.settings.set(ID, SETTING.POSITION, positionToSave(position))?.catch?.(() => {}); } catch { /* not remembered */ } }, 400);
    }
    _onClose(options) {
      super._onClose?.(options);
      if (panel === this) panel = null;
      if (!this.silent) cancelPending();
    }
  };
  return PanelClass;
}

/* ---------- fallback and cancel ---------- */
function fallbackNow() {
  const s = session; if (!s?.resolveConfigure || !s.original) return;
  const resolve = s.resolveConfigure; s.resolveConfigure = null; s.step = 'closed'; session = null;
  closePanelQuietly();
  Promise.resolve().then(() => s.original.configure(s.config, s.dialog, s.message)).then(resolve, e => { warnOnce('dnd5e\'s dialog could not open.', e); resolve([]); });
}
function cancel() { const s = session; if (!s) { closePanelQuietly(); return; } cancelPending(); closePanelQuietly(); }
function backToResult(s) { const r = s.resolveConfigure; s.step = 'result'; r?.([]); panel?.render(); }

/* ---------- html ---------- */
const stepName = {attack: 'Attack', result: 'Result', damage: 'Damage'};
function stepsHTML(s) {
  const order = s.kind === 'attack' ? ['attack', 'result', 'damage'] : ['damage'];
  const cur = s.step === 'rolling' ? (s.posting === 'damage' ? 'damage' : 'attack') : s.step === 'rolled' ? 'damage' : s.step;
  return `<ol class="agp-steps" aria-label="Steps">${order.map((x, i) => `<li${x === cur ? ' aria-current="step" class="is-current"' : ''}>${i + 1}. ${stepName[x]}</li>`).join('')}</ol>`;
}
function headHTML(s) {
  const auto = autoAdvance();
  return `<div class="agp-top"><h2 class="agp-title">${E(s.item?.name ?? 'Attack')}${s.activity?.name && s.activity.name !== s.item?.name ? ` <small>${E(s.activity.name)}</small>` : ''}</h2>`
    + (s.kind === 'attack' ? `<button type="button" class="ag-chip agp-auto" data-agp-auto aria-pressed="${auto}" ${tip('Move to damage by itself when the attack hits')}>Auto-advance</button>` : '')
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
function modeHTML(s) {
  const f = s.form, label = localize;
  const opts = [[ADV.ADVANTAGE, label('DND5E.Advantage', 'Advantage')], [ADV.NORMAL, label('DND5E.Normal', 'Normal')], [ADV.DISADVANTAGE, label('DND5E.Disadvantage', 'Disadvantage')]];
  return `<fieldset class="ag-field agp-mode"><legend>${E(label('DND5E.Advantage', 'Advantage'))} mode</legend><div class="ag-segmented" role="radiogroup" aria-label="Advantage mode">${opts.map(([v, t]) =>
    `<button type="button" role="radio" aria-checked="${f.mode === v}" data-agp-mode="${v}">${E(t)}</button>`).join('')}</div>`
    + `<p class="ag-field__hint" data-agp-reason role="status">${E(modeReason(s.effects, f.mode, ADV))}</p></fieldset>`;
}
function toggleHTML(t, s) {
  const checked = s.form.toggles[t.id] === true;
  const hint = t.id === 'critical' ? '' : toggleText(t, toggleCtx(s, s.step === 'damage' ? 'damage' : 'attack'));
  return `<div class="agp-toggle"><label class="ag-field ag-field--inline"><input type="checkbox" name="toggle:${E(t.id)}" data-agp-toggle="${E(t.id)}"${checked ? ' checked' : ''}> ${E(t.label)}</label>${hint ? `<p class="ag-field__hint">${E(hint)}</p>` : ''}</div>`;
}
function rollModeHTML(s) {
  const choices = rollModeChoices(CONFIG.ChatMessage.modes, x => localize(x, x));
  return selectField('rollMode', localize('DND5E.RollMode', 'Roll Mode'), choices, s.form.rollMode);
}
function attackBodyHTML(s) {
  const o = s.dialog.options ?? {};
  const preview = safe(() => attackBuild(s)[0]?.formula, '') || '';
  const abilityOpts = (o.abilityOptions ?? []).length > 1 ? o.abilityOptions : [];
  const fields = [['ability', 'Ability', abilityOpts], ['attackMode', 'Attack mode', o.attackModeOptions ?? []], ['ammunition', 'Ammunition', o.ammunitionOptions ?? []], ['mastery', 'Mastery', o.masteryOptions ?? []]]
    .filter(([, , list]) => list.length).map(([k, l, list]) => selectField(k, l, list.map(x => ({value: x.value, label: x.label})), s.form.selects[k])).join('');
  const toggles = optionToggles('attack', toggleCtx(s, 'attack')).map(t => toggleHTML(t, s)).join('');
  return `<form class="agp-form" id="agp-form" data-agp-form autocomplete="off"><div class="agp-formula"><span class="agp-label">Attack roll</span><code data-agp-formula>${E(preview)}</code></div>`
    + `${fields}<label class="ag-field">${E(localize('DND5E.RollSituationalBonus', 'Situational Bonus'))}<input type="text" name="situational" value="${E(s.form.situational)}" inputmode="text"></label>`
    + `${rollModeHTML(s)}${modeHTML(s)}${toggles}</form>${effectsHTML(s)}`;
}
function targetRowHTML(r) {
  const badge = r.hit === true ? '<span class="ag-badge ag-badge--ok"><i class="fa-solid fa-check" aria-hidden="true"></i> Hit</span>'
    : r.hit === false ? '<span class="ag-badge ag-badge--danger"><i class="fa-solid fa-xmark" aria-hidden="true"></i> Miss</span>' : '<span class="ag-badge">Check AC</span>';
  return `<li class="ag-row"><div class="ag-row__main"><span class="ag-row__title">${E(r.name || 'Target')}</span><span class="ag-row__meta">${r.ac !== null ? `AC ${E(r.ac)}` : 'AC not known'}${r.why ? ` · ${E(r.why)}` : ''}</span></div><div class="ag-row__end">${badge}</div></li>`;
}
function resultBodyHTML(s) {
  const a = s.attack; if (!a) return '<p>No attack result.</p>';
  const dice = a.d20.results.map(r => r.kept ? `<strong>${E(r.value)}</strong>` : `<s>${E(r.value)}</s> <span class="ag-sr-only">(not kept)</span>`).join(', ');
  const notes = [];
  if (a.isCritical) notes.push('Critical hit');
  if (a.d20.natural === 20) notes.push('Natural 20');
  if (a.isFumble || a.d20.natural === 1) notes.push('Natural 1');
  if (a.d20.count === 3) notes.push('Three d20 rolled, highest kept');
  const overall = a.hit.overall;
  const head = overall === 'miss' ? '<span class="ag-badge ag-badge--danger"><i class="fa-solid fa-xmark" aria-hidden="true"></i> Miss</span>'
    : overall === 'hit' ? '<span class="ag-badge ag-badge--ok"><i class="fa-solid fa-check" aria-hidden="true"></i> Hit</span>' : overall === 'mixed' ? '<span class="ag-badge ag-badge--warn">Hits some targets</span>' : '<span class="ag-badge">Check against AC</span>';
  const sentence = resultSentence({total: a.total, natural: a.d20.natural, isCritical: a.isCritical, isFumble: a.isFumble, rows: a.hit.rows, overall});
  return `<div class="agp-result"><p class="agp-total"><span class="agp-label">Total</span> <span class="agp-big">${E(a.total)}</span> ${head}</p>`
    + `<p class="agp-dice"><span class="agp-label">d20</span> ${dice}${a.formula ? ` <code>${E(a.formula)}</code>` : ''}</p>`
    + (notes.length ? `<ul class="agp-notes">${notes.map(n => `<li>${E(n)}</li>`).join('')}</ul>` : '')
    + (a.hit.rows.length ? `<ul class="ag-rows">${a.hit.rows.map(targetRowHTML).join('')}</ul>` : '<p class="ag-field__hint">No target is selected, so compare the total with the target\'s AC.</p>')
    + `<p class="ag-sr-only" role="status" aria-live="polite" data-agp-live>${E(sentence)}</p>${s.error ? `<p class="ag-field__hint is-error" role="alert">${E(s.error)}</p>` : ''}</div>`;
}
function damageBodyHTML(s) {
  const allTypes = safe(() => foundry.utils.mergeObject(CONFIG.DND5E.damageTypes, CONFIG.DND5E.healingTypes, {inplace: false}), {});
  const rolls = s.damageRolls ?? [];
  const rows = damageRows(rolls, allTypes);
  const summary = s.attack ? `<p class="agp-summary">Attack ${E(s.attack.total)}: ${s.attack.hit.overall === 'hit' ? 'hit' : s.attack.hit.overall === 'miss' ? 'miss' : s.attack.hit.overall === 'mixed' ? 'hits some targets' : 'not compared with AC'}${s.attack.isCritical ? ', critical hit' : ''}.</p>` : '';
  const rowsHtml = rows.map(r => `<li class="agp-drow"><div class="agp-formula"><code>${E(r.formula)}</code> ${r.choices.length
    ? `<label class="agp-type">Damage type<select name="roll.${r.index}.damageType">${r.choices.map(c => `<option value="${E(c.value)}"${c.value === r.type ? ' selected' : ''}>${E(c.label)}</option>`).join('')}</select></label>`
    : `<span class="agp-label">${E(r.typeLabel || localize('DND5E.Formula', 'Formula'))}</span>`}</div>`
    + `<label class="ag-field">${E(localize('DND5E.RollSituationalBonus', 'Situational Bonus'))}${rows.length > 1 && r.typeLabel ? ` (${E(r.typeLabel)})` : ''}<input type="text" name="roll.${r.index}.situational" value="${E(s.form.damageSituational[r.index] ?? '')}"></label></li>`).join('');
  const crit = s.crit ?? {reasons: [], hints: []};
  const reason = s.form.crit ? (s.form.touched.crit ? 'Ticked by you.' : crit.reasons.join(' ')) : (s.form.touched.crit ? 'Unticked by you.' : '');
  const critHtml = s.allowCritical === false ? '' : `<div class="agp-toggle"><label class="ag-field ag-field--inline"><input type="checkbox" name="toggle:critical" data-agp-toggle="critical"${s.form.crit ? ' checked' : ''}> ${E(localize('DND5E.CriticalHit', 'Critical Hit'))}</label>`
    + `<p class="ag-field__hint" role="status" aria-live="polite" data-agp-crit>${E(reason)}</p>${crit.hints.length ? `<ul class="agp-hints">${crit.hints.map(h => `<li>${E(h)}</li>`).join('')}</ul>` : ''}</div>`;
  const registry = optionToggles('damage', toggleCtx(s, 'damage')).filter(t => t.id !== 'critical').map(t => toggleHTML(t, s)).join('');
  return `${summary}<form class="agp-form" id="agp-form" data-agp-form autocomplete="off"><ul class="agp-drows">${rowsHtml || '<li>No damage formula.</li>'}</ul>${rollModeHTML(s)}${critHtml}${registry}</form>${effectsHTML(s)}${s.error ? `<p class="ag-field__hint is-error" role="alert">${E(s.error)}</p>` : ''}`;
}
function rolledBodyHTML(s) {
  const list = (s.damageResult ?? []).map(r => `<li class="ag-row"><div class="ag-row__main"><span class="ag-row__title">${E(r.total)} ${E(r.type ? (CONFIG.DND5E?.damageTypes?.[r.type]?.label ?? CONFIG.DND5E?.healingTypes?.[r.type]?.label ?? r.type) : '')}</span><span class="ag-row__meta">${E(r.formula)}${r.critical ? ' · critical hit' : ''}</span></div></li>`).join('');
  return `<div class="agp-result"><p class="ag-sr-only" role="status" aria-live="polite">Damage rolled and posted to chat.</p><h3>Damage rolled</h3><ul class="ag-rows">${list}</ul></div>`;
}
function footerHTML(s) {
  const L = (action, text, attrs = '') => button(action, text, {kind: 'ghost', attrs});
  const P = (action, text, extra = '') => button(action, text, {kind: 'primary', attrs: `data-agp-primary ${extra}`});
  switch (s.step) {
    case 'attack': return `<footer class="ag-footer">${L('agp-cancel', 'Cancel')}<span class="ag-footer__status"></span><button type="submit" form="agp-form" class="ag-btn ag-btn--primary" data-agp-primary>Roll attack</button></footer>`;
    case 'rolling': return `<footer class="ag-footer">${L('agp-cancel', 'Close')}<span class="ag-footer__status" role="status">Rolling…</span></footer>`;
    case 'result': {
      const a = s.attack, dmg = hasDamage(s.activity);
      if (!dmg) return `<footer class="ag-footer"><span class="ag-footer__status"></span>${P('agp-cancel', 'Close')}</footer>`;
      if (a?.hit.overall === 'miss') return `<footer class="ag-footer">${L('agp-continue', 'Roll damage anyway')}<span class="ag-footer__status"></span>${P('agp-cancel', 'Close')}</footer>`;
      return `<footer class="ag-footer">${L('agp-cancel', 'Close')}<span class="ag-footer__status"></span>${P('agp-continue', 'Continue to damage')}</footer>`;
    }
    case 'damage': return `<footer class="ag-footer">${s.attack ? L('agp-back', 'Back to result') : L('agp-cancel', 'Cancel')}<span class="ag-footer__status"></span><button type="submit" form="agp-form" class="ag-btn ag-btn--primary" data-agp-primary>Roll damage</button></footer>`;
    default: return `<footer class="ag-footer"><span class="ag-footer__status"></span>${P('agp-cancel', 'Close')}</footer>`;
  }
}
export function panelHTML(s) {
  if (!s) return '<div class="agp"><p>No roll.</p></div>';
  const body = s.step === 'attack' ? attackBodyHTML(s) : s.step === 'result' ? resultBodyHTML(s) : s.step === 'damage' ? damageBodyHTML(s)
    : s.step === 'rolled' ? rolledBodyHTML(s) : `<p class="agp-busy" role="status" aria-busy="true">Rolling…</p>`;
  return `<div class="agp" data-step="${E(s.step)}">${headHTML(s)}<div class="agp-scroll">${body}</div>${footerHTML(s)}</div>`;
}
export function panelHelpHtml() {
  return `<p>The Attack and Damage panel replaces dnd5e's attack and damage roll windows when you use an item or activity. Roll the attack, see the result and the targets, then roll the damage in the same window.</p>`
    + `<ul><li><strong>Auto-advance</strong> moves to damage by itself when the attack hits a target (kept for you on this browser). Off, the panel waits on the result with Continue to damage.</li>`
    + `<li><strong>Triple advantage</strong> rolls three d20 and keeps the highest, when you roll with Advantage.</li>`
    + `<li><strong>Critical hit</strong> is ticked for a critical attack roll. Other cases (a Paralyzed or Unconscious target within 5 feet) are suggested in a note, and you can always tick it yourself.</li>`
    + `<li><strong>Use dnd5e's dialogs</strong> in the window menu opens dnd5e's own window for this roll. Turn the panel off for good in Utilities, Rolls, Attack and Damage panel.</li>`
    + `<li>Esc closes the panel without rolling.</li></ul>`;
}

/* ---------- binding ---------- */
function updatePreview(content) {
  const s = session; if (!s) return;
  if (s.step === 'attack') {
    refreshAttackEffects(s);
    const f = content.querySelector('[data-agp-formula]'); if (f) f.textContent = safe(() => attackBuild(s)[0]?.formula, '') || '';
    const r = content.querySelector('[data-agp-reason]'); if (r) r.textContent = modeReason(s.effects, s.form.mode, ADV);
  } else if (s.step === 'damage') {
    s.damageRolls = safe(() => damageBuild(s), s.damageRolls);
    const rows = content.querySelectorAll('.agp-drow code'); (s.damageRolls ?? []).forEach((roll, i) => { if (rows[i]) rows[i].textContent = roll.formula; });
  }
}
function bindPanel(content) {
  const s = session; if (!s) return;
  content.querySelector('[data-agp-auto]')?.addEventListener('click', ev => {
    const next = !(ev.currentTarget.getAttribute('aria-pressed') === 'true');
    ev.currentTarget.setAttribute('aria-pressed', String(next));
    try { game.settings.set(ID, SETTING.AUTO, next)?.catch?.(() => {}); } catch { /* not remembered */ }
  });
  const form = content.querySelector('[data-agp-form]');
  form?.addEventListener('submit', ev => { ev.preventDefault(); if (s.step === 'attack') submitAttack(s); else if (s.step === 'damage') submitDamage(s); });
  form?.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.preventDefault(); cancel(); } });
  content.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !ev.defaultPrevented) { ev.preventDefault(); cancel(); } });
  form?.addEventListener('input', ev => {
    const t = ev.target, name = t.name ?? '';
    if (name === 'situational') s.form.situational = t.value;
    else if (/^roll\.(\d+)\.situational$/.test(name)) s.form.damageSituational[name.split('.')[1]] = t.value;
    else return;
    updatePreview(content);
  });
  form?.addEventListener('change', ev => {
    const t = ev.target, name = t.name ?? '';
    if (name === 'rollMode') { s.form.rollMode = t.value; return; }
    if (['ability', 'attackMode', 'ammunition', 'mastery'].includes(name)) { s.form.selects[name] = t.value; updatePreview(content); return; }
    if (/^roll\.(\d+)\.damageType$/.test(name)) { s.form.damageType[name.split('.')[1]] = t.value; updatePreview(content); return; }
    if (t.dataset.agpToggle) {
      s.form.toggles[t.dataset.agpToggle] = t.checked;
      if (t.dataset.agpToggle === 'critical') { s.form.crit = t.checked; s.form.touched.crit = true; const c = content.querySelector('[data-agp-crit]'); if (c) c.textContent = t.checked ? 'Ticked by you.' : 'Unticked by you.'; }
      updatePreview(content);
    }
  });
  for (const b of content.querySelectorAll('[data-agp-mode]')) b.addEventListener('click', () => {
    s.form.mode = Number(b.dataset.agpMode);
    for (const x of content.querySelectorAll('[data-agp-mode]')) x.setAttribute('aria-checked', String(x === b));
    updatePreview(content);
  });
  const radios = content.querySelector('[role="radiogroup"]'); if (radios) bindRadioGroups(radios);
  for (const b of content.querySelectorAll('[data-action]')) b.addEventListener('click', () => {
    const a = b.dataset.action;
    if (a === 'agp-cancel') cancel();
    else if (a === 'agp-back') backToResult(s);
    else if (a === 'agp-continue') { s.error = ''; startDamage(s); }
  });
}

/** Entry points for tests that drive the panel without a DOM. */
export const __panel = {
  submitAttack: () => submitAttack(session), submitDamage: () => submitDamage(session), startDamage: () => startDamage(session),
  fallbackNow, cancel, backToResult: () => backToResult(session), html: () => panelHTML(session),
  critFor: () => critFor(session), updatePreview: () => updatePreview({querySelector: () => null, querySelectorAll: () => []})
};
