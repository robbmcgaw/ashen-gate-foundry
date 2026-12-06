/** The Battle Sim window (ApplicationV2): Setup, Run and Results. GM only. */
import {MODULE_ID, VERSION, SPEEDS, DEFAULT_SPEED, VIEWS, DEFAULT_VIEW} from './constants.mjs';
import {assertGM, simFlag, SimRefusal, runBlockedReason} from './guards.mjs';
import {normalizeSetup, normalizeParams, sideOf, OUT} from './plan.mjs';
import {normalizeObjective, withKind, objectiveProblems} from './objectives.mjs';
import {groupOfRule, groupFoldKey} from './priorities.mjs';
import {windowHtml, lineHtml, planHtml, logHtml} from './view.mjs';
import {headHtml, bodyHtml} from './run-view.mjs';
import {runModel} from './run-model.mjs';
import {readActions, multiattackProblems} from './foundry-world.mjs';
import {summaryText, buildReport} from './report.mjs';
import {fullReportText} from './report-text.mjs';
import {windowSize, uiState, bindTablist, bindRadioGroups, bindFolds} from './ag-html.mjs';
import {confirmDialog, confirmDanger, choiceDialog, formDialog, infoDialog, helpDialog, guardDirty, esc} from './ag-dialogs.mjs';
import {capture, restore} from './keep-view.mjs';
import {helpHtml} from './help.mjs';
import {decideSkin, readManagerSkin, readUseDefault, applySkinAttribute, watchManagerSkin, USE_DEFAULT_SETTING} from './skin.mjs';

const Base = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const list = c => (c?.values ? [...c.values()] : c?.contents ? [...c.contents] : Array.isArray(c) ? c : []);

export class BattleSimApp extends Base {
  static DEFAULT_OPTIONS = {id: 'ashen-gate-battle-sim', classes: ['ag-app', 'bsim-app'], window: {title: 'Ashen Gate | Battle Sim', resizable: true}, position: {width: 1000, height: 720}};

  constructor(options = {}, deps = {}) {
    super({...options, position: {...windowSize(BattleSimApp.DEFAULT_OPTIONS.position), ...(options.position ?? {})}});
    this.env = deps.env ?? globalThis;
    this.api = deps.api ?? (() => this.env.game.modules.get(MODULE_ID).api);
    assertGM(this.env.game);
    this.ui = uiState(MODULE_ID, {userId: this.env.game?.user?.id});
    this.tab = 'setup';
    this.subtab = this.ui.get('subtab', 'scene', ['scene', 'sides', 'creatures', 'rules', 'appearance']);
    this.speed = this.ui.get('speed', DEFAULT_SPEED, SPEEDS);
    this.view = this.ui.get('view', DEFAULT_VIEW, VIEWS);
    this.logOpen = this.ui.get('logOpen', true, [true, false]);
    this.drafts = new Map();
    this.selectedToken = null;
    this.run = {status: 'idle', round: 0, events: []};
    this.report = null;
    this.engine = null;
    this.guard = guardDirty({status: () => this.element?.querySelector?.('.ag-footer__status'), message: 'Your Setup changes have not been saved.'});
    this.loadedFor = null;
    this.combatants = [];
    this.activeId = null;
    this.unwatchSkin = null;
    this.statsFor = -1; this.stats = new Map();
  }

  // ---------- look ----------
  /** Whether the Battle Ledger look shows now, and why (Manager's skin and this client's setting). */
  skinDecision() {
    return decideSkin({managerSkin: readManagerSkin(this.env.document), useDefault: readUseDefault(this.env.game)});
  }
  /** Sets or removes data-bsim-skin on the window root. Presentation only. */
  applySkin() { return applySkinAttribute(this.element, this.skinDecision()); }
  /** Re-evaluates when General Manager changes its skin (it writes <html data-ag-skin>). */
  watchSkin() {
    if (this.unwatchSkin) return;
    this.unwatchSkin = watchManagerSkin(this.env.document, () => { this.applySkin(); if (this.tab === 'setup' && this.subtab === 'appearance') this.redraw(); });
  }
  /** Re-applies the look after the choice changed elsewhere (Manager's My Appearance). */
  refreshLook() {
    this.applySkin();
    return this.tab === 'setup' && this.subtab === 'appearance' ? this.redraw() : undefined;
  }
  async setUseDefault(on) {
    await this.env.game.settings.set(MODULE_ID, USE_DEFAULT_SETTING, Boolean(on));
    this.applySkin();
    return this.redraw();
  }
  /** Per-creature damage, damage taken and knockouts so far, worked out from the events with the same code as the report. */
  liveStats() {
    const n = this.run.events.length;
    if (this.statsFor !== n) {
      this.statsFor = n; this.stats = new Map();
      try { for (const s of buildReport(this.run.events)?.sides ?? []) for (const x of s.creatures) this.stats.set(x.id, x); } catch { /* shown as zeros */ }
    }
    return this.stats;
  }

  // ---------- context ----------
  scene() { return this.env.canvas?.scene ?? null; }

  draftFor(scene) {
    if (!scene) return null;
    let d = this.drafts.get(scene.id);
    const ids = list(scene.tokens).map(t => t.id);
    if (!d) {
      const saved = normalizeSetup(this.api().readSetup(scene), ids);
      d = {draft: structuredClone(saved), saved: JSON.stringify(saved)};
      this.drafts.set(scene.id, d);
    }
    return d;
  }

  tokenRows(scene) {
    return list(scene?.tokens).map(t => {
      let usable = [], skipped = [];
      try { if (t.actor) { const a = readActions(t.actor); usable = [...new Set(a.options.filter(o => o.affordable !== false).map(o => o.name))]; skipped = a.skipped; } } catch { /* shown as no actions */ }
      const hp = t.actor?.system?.attributes?.hp;
      return {
        id: t.id, name: t.name, actorName: t.actor?.name ?? '', hp: hp ? `${hp.value}/${hp.max}` : '-', ac: t.actor?.system?.attributes?.ac?.value ?? '-',
        speed: t.actor?.system?.attributes?.movement?.speeds?.walk ?? '-', disposition: t.disposition, usable, skipped,
        problem: t.actorLink === true ? 'This token is linked to its actor, so the sim would change the real actor. Turn off Link Actor Data in the token settings, or delete it and use Add creature….'
          : !t.actor ? 'This token has no actor.' : ''
      };
    });
  }

  /** The last report belongs to the scene it ran on; load it when the viewed scene changes (never during a run). */
  syncScene(scene) {
    if (!scene || this.loadedFor === scene.id || this.run.status === 'running' || this.run.status === 'paused') return;
    this.loadedFor = scene.id;
    this.report = null; this.run = {status: 'idle', round: 0, events: []};
    try { const last = this.api().lastRun(scene); if (last) { this.report = last.report; this.run.events = last.events ?? []; this.run.status = 'finished'; } } catch { /* no stored report */ }
  }

  context() {
    const scene = this.scene();
    this.syncScene(scene);
    const d = scene ? this.draftFor(scene) : null;
    const flag = simFlag(scene);
    const tokens = this.tokenRows(scene);
    const draft = d?.draft ?? normalizeSetup({}, []);
    const counts = {}, dispCounts = {};
    for (const r of tokens) {
      r.side = sideOf(draft, r);
      if (r.side) counts[r.side] = (counts[r.side] ?? 0) + 1;
      dispCounts[r.disposition] = (dispCounts[r.disposition] ?? 0) + 1;
    }
    const source = flag?.sourceSceneId ? this.env.game.scenes?.get?.(flag.sourceSceneId) : null;
    const dirty = d ? JSON.stringify(d.draft) !== d.saved : false;
    const running = this.run.status === 'running' || this.run.status === 'paused';
    return {
      version: VERSION, tab: this.tab, subtab: this.subtab, speed: this.speed, draft, tokens, counts, dispCounts, dirty, running,
      multiRows: list(scene?.tokens).filter(t => t.actor).flatMap(t => multiattackProblems(t.actor).map(m => ({creature: t.name, ...m}))),
      combatants: this.combatants, activeId: this.activeId, view: this.view, logOpen: this.logOpen, statusInfo: id => this.statusInfo(id), stats: this.liveStats(),
      skin: this.skinDecision(), useDefaultLook: readUseDefault(this.env.game), managerPresent: this.env.game.modules?.get?.('ashen-gate-manager')?.active === true,
      selectedToken: this.selectedToken, run: this.run, report: this.report,
      scene: scene ? {id: scene.id, name: scene.name, sim: flag, sourceName: source?.name ?? ''} : null,
      simScenes: list(this.env.game.scenes).filter(s => simFlag(s)).map(s => ({id: s.id, name: s.name, kind: simFlag(s).kind, viewed: s.id === scene?.id})),
      objectiveProblems: objectiveProblems(draft, tokens.map(r => ({id: r.id, name: r.name, side: r.side}))),
      blocked: scene && flag ? runBlockedReason(scene, {game: this.env.game}) : '',
      runBlocked: scene ? (flag ? runBlockedReason(scene, {game: this.env.game}) : 'View a sim scene to run.') : 'View a sim scene to run.'
    };
  }

  // ---------- rendering ----------
  async _renderHTML() {
    try { return windowHtml(this.context()); } catch (err) {
      console.error(`${MODULE_ID} | render failed`, err);
      return `<div class="ag-window"><div class="ag-notice ag-notice--danger" role="alert"><span>Battle Sim could not be drawn: ${esc(err?.message ?? err)}</span></div><button type="button" class="ag-btn" data-action="retry">Retry</button></div>`;
    }
  }
  _replaceHTML(result, content) {
    const snap = capture(content);
    content.innerHTML = result;
    restore(content, snap);
    this.afterRender(content);
  }
  afterRender(content) {
    this.applySkin();
    this.watchSkin();
    bindTablist(content);
    bindRadioGroups(content);
    bindFolds(content, this.ui);
    if (!content.dataset) return;
    if (content.dataset.bsimBound) return;
    content.dataset.bsimBound = '1';
    content.addEventListener('click', e => this.onClick(e));
    content.addEventListener('change', e => this.onChange(e));
  }
  redraw() { return this.render?.({force: true}); }

  // ---------- events ----------
  onClick(event) {
    const t = event.target?.closest?.('[data-action], [role="tab"]');
    if (!t) return;
    if (t.getAttribute('role') === 'tab') {
      const id = t.dataset.tab;
      if (t.closest('.bsim-tabs')) this.tab = id; else { this.subtab = id; this.ui.set('subtab', id); }
      return this.redraw();
    }
    event.preventDefault?.();
    this.dispatch(t.dataset.action, t.dataset).catch(err => this.fail(err));
  }
  /** Shows what was changed in the copies (ended concentration and the like). */
  tell(notes) { if (notes?.length) this.env.ui?.notifications?.info(notes.join('\n'), {permanent: true}); }
  fail(err) {
    if (err instanceof SimRefusal) this.env.ui?.notifications?.warn(err.message, {permanent: err.message.length > 140});
    else { console.error(`${MODULE_ID} |`, err); this.env.ui?.notifications?.error(err?.message ?? String(err)); }
    this.redraw();
  }
  touch() {
    const d = this.draftFor(this.scene());
    if (!d) return;
    if (JSON.stringify(d.draft) !== d.saved) this.guard.markDirty(); else this.guard.markClean();
  }
  onChange(event) {
    const el = event.target;
    const bind = el?.dataset?.bind;
    if (!bind) return;
    if (bind === 'look:useDefault') { this.setUseDefault(el.checked).catch(err => this.fail(err)); return; }
    const scene = this.scene();
    const d = this.draftFor(scene)?.draft;
    if (!d) return;
    const [kind, ...rest] = bind.split(':');
    const val = el.type === 'checkbox' ? el.checked : el.value;
    if (kind === 'side') {
      // '' follows the token's disposition, 'out' sits out, otherwise a side key. Parameter overrides are kept.
      const keep = d.assignments[rest[0]]?.override ?? null;
      if (!val && !keep) delete d.assignments[rest[0]]; else d.assignments[rest[0]] = {side: val, override: keep};
    } else if (kind === 'disp') { if (kind && rest[0] in d.dispositions) d.dispositions[rest[0]] = val === OUT ? '' : val; }
    else if (kind === 'sideName') { const s = d.sides.find(x => x.key === rest[0]); if (s) s.name = String(val).trim().slice(0, 40) || s.name; }
    else if (kind === 'sideDeath') { const s = d.sides.find(x => x.key === rest[0]); if (s) s.deathSaves = val; }
    else if (kind === 'sideSurprised') { const s = d.sides.find(x => x.key === rest[0]); if (s) s.surprised = Boolean(val); }
    else if (kind === 'sideObj') {
      const s = d.sides.find(x => x.key === rest[0]), f = rest[1];
      if (s) {
        if (f === 'kind') s.objective = withKind(s.objective, val);
        else if (f === 'ai') s.objective = {...s.objective, ai: Boolean(val)};
        else if (['radius', 'rounds', 'count'].includes(f)) { if (val !== '') s.objective = normalizeObjective({...s.objective, [f]: val}); }
        else s.objective = normalizeObjective({...s.objective, [f]: val});
      }
    }
    else if (kind === 'sideParam') { const s = d.sides.find(x => x.key === rest[0]); if (s) s.params = normalizeParams({...s.params, [rest[1]]: val}); }
    else if (kind === 'override') {
      const a = (d.assignments[rest[0]] ??= {side: '', override: null});
      const o = {...(a.override ?? {})};
      if (val === '' || val === undefined) delete o[rest[1]]; else o[rest[1]] = val;
      const full = normalizeParams(o);
      a.override = Object.keys(o).length ? Object.fromEntries(Object.keys(o).map(k => [k, full[k]])) : null;
      if (!a.override && !a.side) delete d.assignments[rest[0]];
    } else if (kind === 'rule') {
      const name = rest[0];
      // Changing a switch inside a priority group keeps that group open, even if it is back on its defaults.
      const group = groupOfRule(name);
      if (group) this.ui.set(`fold:${groupFoldKey(group)}`, true);
      d.rules[name] = name === 'roundCap' ? Math.max(1, Math.min(200, Math.round(Number(val)) || d.rules.roundCap)) : ['allyWeight', 'allyMargin', 'rescueHorizon', 'legendaryMinPct'].includes(name) ? (val === '' ? d.rules[name] : Number(val)) : el.type === 'checkbox' ? Boolean(val) : val;
    }
    this.touch();
    this.redraw();
  }

  async dispatch(action, data) {
    const scene = this.scene(), api = this.api();
    const g = this.env.game;
    switch (action) {
      case 'help': return helpDialog('Battle Sim help', helpHtml(), {root: this.element});
      case 'retry': return this.redraw();
      case 'select-token': this.selectedToken = data.token; return this.redraw();
      case 'speed': return this.setSpeed(data.speed);
      case 'view': return this.setView(data.view);
      case 'toggle-log': return this.toggleLog();
      case 'pause': this.engine?.pause(); return;
      case 'resume': this.engine?.resume(); return;
      case 'step': this.engine?.step(); return;
      case 'stop': this.engine?.stop(); return;
      case 'view-scene': { const s = g.scenes.get(data.scene); await s?.view(); return this.redraw(); }
      case 'make-copy': {
        if (!(await confirmDialog(`${scene.name} stays exactly as it is. The copy is hidden from players and holds unlinked copies of its tokens.`, {title: `Make a test copy of ${scene.name}?`, yes: 'Make test copy'}))) return;
        const { scene: copy, skippedTokens, notes } = await api.makeTestCopy(scene);
        this.tell(notes);
        await copy.view();
        if (skippedTokens) this.env.ui?.notifications?.warn(`${skippedTokens} ${skippedTokens === 1 ? 'token' : 'tokens'} without an actor ${skippedTokens === 1 ? 'was' : 'were'} not copied.`);
        this.env.ui?.notifications?.info(`Made ${copy.name}.`);
        this.subtab = 'creatures';
        return this.redraw();
      }
      case 'mark-scene':
        if (!(await confirmDialog('Its tokens stay where they are and become the baseline. You can unmark it later.', {title: `Mark ${scene.name} as a sim scene?`, yes: 'Mark scene'}))) return;
        this.tell((await api.markScene(scene)).notes); return this.redraw();
      case 'unmark-scene':
        if (!(await confirmDanger('The scene and its tokens stay; it stops being a sim scene and its saved setup is removed.', {title: `Unmark ${scene.name}?`, yes: 'Unmark scene'}))) return;
        await api.unmarkScene(scene); this.drafts.delete(scene.id); return this.redraw();
      case 'discard-copy':
        if (!(await confirmDanger('The test scene, its tokens, combat and sim chat are deleted. The original scene is not touched.', {title: `Discard ${scene.name}?`, yes: 'Discard test scene'}))) return;
        this.drafts.delete(scene.id); await api.discardCopy(scene); return this.redraw();
      case 'save-baseline':
        if (!(await confirmDialog('The tokens now on this scene become the starting point that Reset scene… brings back.', {title: `Save the baseline of ${scene.name}?`, yes: 'Save baseline'}))) return;
        await api.saveBaseline(scene); this.env.ui?.notifications?.info('Baseline saved.'); return this.redraw();
      case 'reset-scene':
        if (!(await confirmDanger('All tokens, the sim combat and sim chat are deleted, and the tokens from the saved baseline come back with fresh health and resources.', {title: `Reset ${scene.name}?`, yes: 'Reset scene'}))) return;
        this.tell((await api.resetScene(scene)).notes); this.run = {status: 'idle', round: 0, events: []}; return this.redraw();
      case 'add-creature': {
        const actors = list(g.actors).filter(a => ['character', 'npc'].includes(a.type)).sort((a, b) => a.name.localeCompare(b.name));
        if (!actors.length) throw new SimRefusal('There are no actors to add.', 'no-actors');
        const r = await formDialog('Add creature', [{name: 'actor', label: 'Actor', type: 'select', options: actors.map(a => ({value: a.id, label: a.name}))}, {name: 'count', label: 'How many', type: 'number', value: 1}], {ok: 'Add creature'});
        if (!r) return;
        this.tell((await api.addCreature(scene, g.actors.get(r.actor), Math.min(20, Math.max(1, Number(r.count) || 1)))).notes);
        return this.redraw();
      }
      case 'add-side': { const d = this.draftFor(scene).draft; if (d.sides.length < 4) { d.sides.push(normalizeSetup({sides: [...d.sides, {}]}).sides[d.sides.length]); this.touch(); } return this.redraw(); }
      case 'remove-side': {
        const d = this.draftFor(scene).draft;
        if (d.sides.length > 2) {
          const gone = d.sides.pop();
          for (const [id, a] of Object.entries(d.assignments)) if (a.side === gone.key) { if (a.override) a.side = ''; else delete d.assignments[id]; }
          for (const k of Object.keys(d.dispositions)) if (d.dispositions[k] === gone.key) d.dispositions[k] = '';
          this.touch();
        }
        return this.redraw();
      }
      case 'save-setup': return this.saveSetup();
      case 'cancel-setup': {
        const d = this.draftFor(scene);
        if (d && JSON.stringify(d.draft) !== d.saved && !(await this.guard.confirm())) return;
        if (d) { d.draft = structuredClone(JSON.parse(d.saved)); }
        this.guard.markClean(); return this.redraw();
      }
      case 'run': return this.start();
      case 'post-summary': {
        if (!(await confirmDialog('Only GMs will see it.', {title: 'Post the summary to chat?', yes: 'Post summary'}))) return;
        await api.postSummary(this.report); this.env.ui?.notifications?.info('Summary posted to the GMs.'); return;
      }
      case 'copy-summary': return this.copyText(summaryText(this.report), 'Summary');
      case 'copy-full': return this.copyText(this.fullText(), 'Full report');
      case 'download-report': return this.download();
      default: return;
    }
  }

  /** The full report as one string (Setup snapshot, roster, results, whole log). */
  fullText() { return fullReportText({events: this.run.events, report: this.report, truncated: this.run.events.length >= 6000}); }

  /** Copies text; when the browser refuses, shows it in a selectable box so nothing is lost. */
  async copyText(text, label) {
    try {
      await this.env.navigator.clipboard.writeText(text);
      this.env.ui?.notifications?.info(`${label} copied (${text.length.toLocaleString()} characters).`);
    } catch {
      await infoDialog(`${label}`, `<p>The browser did not allow copying. Select the text below and copy it.</p><textarea class="bsim-copybox" readonly rows="18" aria-label="${esc(label)}">${esc(text)}</textarea>`);
    }
  }
  async download() {
    const text = this.fullText();
    const scene = this.scene()?.name ?? 'scene';
    const name = `battle-sim-report-${scene.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'scene'}.txt`;
    const save = this.env.foundry?.utils?.saveDataToFile ?? globalThis.foundry?.utils?.saveDataToFile;
    if (typeof save !== 'function') return this.copyText(text, 'Full report');
    save(text, 'text/plain', name);
  }

  async saveSetup() {
    const scene = this.scene(), d = this.draftFor(scene);
    if (!d) return;
    const clean = normalizeSetup(d.draft, list(scene.tokens).map(t => t.id));
    await this.api().saveSetup(scene, clean);
    d.draft = structuredClone(clean); d.saved = JSON.stringify(clean);
    this.guard.markClean();
    this.env.ui?.notifications?.info('Setup saved.');
    return this.redraw();
  }

  // ---------- running ----------
  async start() {
    const scene = this.scene(), d = this.draftFor(scene);
    if (!scene || !d) throw new SimRefusal('View a sim scene first.', 'no-scene');
    if (JSON.stringify(d.draft) !== d.saved) {
      const pick = await choiceDialog('Run with unsaved changes?', '<p>Your Setup changes have not been saved.</p>', [{action: 'save', label: 'Save and run', default: true}], {cancel: 'Keep editing'});
      if (pick !== 'save') return;
      await this.saveSetup();
    }
    const setup = normalizeSetup(d.draft, list(scene.tokens).map(t => t.id));
    this.run = {status: 'running', round: 0, events: []};
    this.report = null; this.statsFor = -1;
    this.combatants = []; this.activeId = null;
    this.tab = 'run';
    await this.redraw();
    try {
      const {engine, done} = await this.api().run({scene, setup, speed: () => this.speed, onEvent: ev => this.onEvent(ev), onState: s => this.onState(s), onSnapshot: s => this.onSnapshot(s)});
      this.engine = engine;
      done.then(res => { this.report = res.report; this.run.status = 'finished'; this.engine = null; this.tab = 'results'; this.redraw(); }).catch(err => this.fail(err));
    } catch (err) {
      this.run.status = 'idle';
      this.tab = 'setup'; this.subtab = err?.code === 'setup' ? 'sides' : 'scene';
      this.fail(err);
    }
  }
  onState(s) {
    const was = this.run.status;
    this.run.round = s.round;
    if (s.status !== was && s.status !== 'finished') { this.run.status = s.status; this.redraw(); return; }
    if (this.speed !== 'instant') this.refreshLive(['head']);
  }
  /** Name and icon for a condition id, from Foundry's status effects. */
  statusInfo(id) {
    const se = this.env.CONFIG?.statusEffects;
    const e = Array.isArray(se) ? se.find(x => x.id === id) : se?.[id];
    const name = e?.name ?? e?.label ?? id;
    return {name: this.env.game.i18n?.localize?.(name) ?? name, img: e?.img ?? e?.icon ?? ''};
  }
  /** Live data for the Run views: kept as the latest snapshot and drawn straight away, or once at the end on Instant. */
  onSnapshot({creatures, activeId}) {
    this.combatants = creatures.map(c => ({id: c.id, name: c.name, side: c.side, img: c.img, hp: c.hp, maxHp: c.maxHp, tempHp: c.tempHp, ac: c.ac, state: c.state, statuses: c.statuses, initiative: c.initiative, death: c.deathSaves ? c.death : null}));
    this.activeId = activeId;
    if (this.speed !== 'instant') this.refreshLive();
  }

  // ---------- the Run screen's live regions ----------
  /** What the Run views are drawn from (the same object feeds all three). */
  runContext() {
    const scene = this.scene();
    return {run: this.run, draft: (scene ? this.draftFor(scene)?.draft : null) ?? normalizeSetup({}, []), combatants: this.combatants, activeId: this.activeId,
      statusInfo: id => this.statusInfo(id), stats: this.liveStats(), speed: this.speed, view: this.view, logOpen: this.logOpen};
  }
  runRoot() { return this.tab === 'run' ? this.element?.querySelector?.('.bsim-runroot') ?? null : null; }
  /** Redraws the head and the body of the Run screen in place, keeping every scroll position and the focused control. Never touches the sim. */
  refreshLive(regions = ['head', 'body']) {
    const root = this.runRoot();
    if (!root) return;
    const c = this.runContext(), m = runModel(c);
    const snap = capture(root);
    for (const r of regions) {
      const el = root.querySelector(`[data-live="${r}"]`);
      if (el) el.innerHTML = r === 'head' ? headHtml(m) : bodyHtml(m, c);
    }
    restore(root, snap);
  }
  /** Moves the checked state of a segmented control in place, so the focused button keeps focus. */
  syncSegment(action, key, value) {
    for (const b of this.element?.querySelectorAll?.(`[data-action="${action}"]`) ?? []) {
      const on = b.getAttribute(`data-${key}`) === value;
      b.setAttribute('aria-checked', String(on)); b.setAttribute('tabindex', on ? '0' : '-1');
      b.classList?.toggle?.('active', on);
    }
  }
  /** Switches the layout. Nothing about the running sim changes; only the drawing. */
  setView(v) {
    if (!VIEWS.includes(v) || v === this.view) return;
    this.view = v; this.ui.set('view', v);
    this.syncSegment('view', 'view', v);
    const root = this.runRoot();
    if (root?.setAttribute) root.setAttribute('data-bsim-view', v);
    this.refreshLive(['body']);
  }
  /** Changes the pace. It applies to the very next action; leaving Instant brings the screen up to date. */
  setSpeed(s) {
    if (!SPEEDS.includes(s) || s === this.speed) return;
    const was = this.speed;
    this.speed = s; this.ui.set('speed', s);
    this.syncSegment('speed', 'speed', s);
    if (was === 'instant') this.flushAll();
  }
  toggleLog() {
    this.logOpen = !this.logOpen; this.ui.set('logOpen', this.logOpen);
    const body = this.element?.querySelector?.('.bsim-logbody'), b = this.element?.querySelector?.('[data-action="toggle-log"]');
    if (body) body.hidden = !this.logOpen;
    if (b) { b.setAttribute('aria-expanded', String(this.logOpen)); b.textContent = this.logOpen ? 'Hide log' : 'Show log'; }
  }
  /** Rewrites the whole running log from the event list, newest first (Instant, and leaving Instant). */
  flushLog() {
    const log = this.tab === 'run' ? this.element?.querySelector?.('.bsim-log') : null;
    if (!log) return;
    log.innerHTML = logHtml(this.run.events, {newestFirst: true});
    log.scrollTop = 0;
  }
  flushAll() { this.flushLog(); this.refreshLive(); }
  onEvent(ev) {
    this.run.events.push(ev);
    if (this.tab !== 'run') return;
    const log = this.element?.querySelector?.('.bsim-log');
    if (!log) return this.redraw();
    // Instant: no per-action drawing. Everything is drawn once when the fight ends.
    if (this.speed === 'instant') { if (ev.kind === 'end') this.flushAll(); return; }
    if (ev.kind === 'plan') {
      const turn = log.querySelectorAll('[data-turn]')[0];
      if (turn && !turn.querySelector('.bsim-why')) turn.insertAdjacentHTML('beforeend', planHtml(ev.text));
    } else {
      const html = lineHtml(ev);
      if (html) {
        // Newest first: a line goes on top. A reader who has scrolled down keeps their place.
        const before = log.scrollHeight, top = log.scrollTop;
        log.insertAdjacentHTML('afterbegin', html);
        if (top > 0) log.scrollTop = top + (log.scrollHeight - before);
      }
    }
    this.refreshLive();
  }

  async close(options = {}) {
    if (this.engine && (this.run.status === 'running' || this.run.status === 'paused')) {
      if (!(await confirmDanger('Closing the window stops the simulation. The report so far is kept.', {title: 'Stop the simulation?', yes: 'Stop and close'}))) return this;
      this.engine.stop();
    }
    if (!(await this.guard.confirm())) return this;
    this.unwatchSkin?.(); this.unwatchSkin = null;
    return super.close(options);
  }
}
