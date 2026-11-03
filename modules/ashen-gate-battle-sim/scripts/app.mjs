/** The Battle Sim window (ApplicationV2): Setup, Run and Results. GM only. */
import {MODULE_ID, VERSION, SPEEDS} from './constants.mjs';
import {assertGM, simFlag, SimRefusal, runBlockedReason} from './guards.mjs';
import {normalizeSetup, normalizeParams, sideForDisposition} from './plan.mjs';
import {windowHtml, lineHtml, planHtml, statusLabel, logHtml} from './view.mjs';
import {readActions} from './foundry-world.mjs';
import {summaryText} from './report.mjs';
import {windowSize, uiState, bindTablist, bindRadioGroups} from './ag-html.mjs';
import {confirmDialog, confirmDanger, choiceDialog, formDialog, infoDialog, guardDirty, esc} from './ag-dialogs.mjs';
import {capture, restore} from './keep-view.mjs';
import {helpHtml} from './help.mjs';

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
    this.subtab = this.ui.get('subtab', 'scene', ['scene', 'sides', 'creatures', 'rules']);
    this.speed = this.ui.get('speed', 'watch', SPEEDS);
    this.drafts = new Map();
    this.selectedToken = null;
    this.run = {status: 'idle', round: 0, events: []};
    this.report = null;
    this.engine = null;
    this.guard = guardDirty({status: () => this.element?.querySelector?.('.ag-footer__status'), message: 'Your Setup changes have not been saved.'});
    this.loadedFor = null;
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
        speed: t.actor?.system?.attributes?.movement?.walk ?? '-', disposition: t.disposition, usable, skipped,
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
    const counts = {};
    for (const a of Object.values(draft.assignments)) counts[a.side] = (counts[a.side] ?? 0) + 1;
    const source = flag?.sourceSceneId ? this.env.game.scenes?.get?.(flag.sourceSceneId) : null;
    const dirty = d ? JSON.stringify(d.draft) !== d.saved : false;
    const running = this.run.status === 'running' || this.run.status === 'paused';
    return {
      version: VERSION, tab: this.tab, subtab: this.subtab, speed: this.speed, draft, tokens, counts, dirty, running,
      selectedToken: this.selectedToken, run: this.run, report: this.report,
      scene: scene ? {id: scene.id, name: scene.name, sim: flag, sourceName: source?.name ?? ''} : null,
      simScenes: list(this.env.game.scenes).filter(s => simFlag(s)).map(s => ({id: s.id, name: s.name, kind: simFlag(s).kind, viewed: s.id === scene?.id})),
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
    bindTablist(content);
    bindRadioGroups(content);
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
    const scene = this.scene();
    const d = this.draftFor(scene)?.draft;
    if (!d) return;
    const [kind, ...rest] = bind.split(':');
    const val = el.type === 'checkbox' ? el.checked : el.value;
    if (kind === 'side') {
      if (!val) delete d.assignments[rest[0]]; else d.assignments[rest[0]] = {side: val, override: d.assignments[rest[0]]?.override ?? null};
    } else if (kind === 'sideName') { const s = d.sides.find(x => x.key === rest[0]); if (s) s.name = String(val).trim().slice(0, 40) || s.name; }
    else if (kind === 'sideParam') { const s = d.sides.find(x => x.key === rest[0]); if (s) s.params = normalizeParams({...s.params, [rest[1]]: val}); }
    else if (kind === 'override') {
      const a = d.assignments[rest[0]];
      if (a) {
        const o = {...(a.override ?? {})};
        if (val === '' || val === undefined) delete o[rest[1]]; else o[rest[1]] = val;
        const full = normalizeParams(o);
        a.override = Object.keys(o).length ? Object.fromEntries(Object.keys(o).map(k => [k, full[k]])) : null;
      }
    } else if (kind === 'rule') {
      const name = rest[0];
      d.rules[name] = name === 'roundCap' ? Math.max(1, Math.min(200, Math.round(Number(val)) || d.rules.roundCap)) : ['allyWeight', 'allyMargin'].includes(name) ? (val === '' ? d.rules[name] : Number(val)) : el.type === 'checkbox' ? Boolean(val) : val;
    }
    this.touch();
    this.redraw();
  }

  async dispatch(action, data) {
    const scene = this.scene(), api = this.api();
    const g = this.env.game;
    switch (action) {
      case 'help': return infoDialog('Battle Sim help', helpHtml());
      case 'retry': return this.redraw();
      case 'select-token': this.selectedToken = data.token; return this.redraw();
      case 'speed': this.speed = SPEEDS.includes(data.speed) ? data.speed : this.speed; this.ui.set('speed', this.speed); return this.redraw();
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
      case 'assign-disposition': {
        const d = this.draftFor(scene).draft;
        for (const t of list(scene.tokens)) { const side = sideForDisposition(t.disposition, d.sides); if (side && t.actor) d.assignments[t.id] = {side, override: d.assignments[t.id]?.override ?? null}; }
        this.touch(); return this.redraw();
      }
      case 'add-side': { const d = this.draftFor(scene).draft; if (d.sides.length < 4) { d.sides.push(normalizeSetup({sides: [...d.sides, {}]}).sides[d.sides.length]); this.touch(); } return this.redraw(); }
      case 'remove-side': {
        const d = this.draftFor(scene).draft;
        if (d.sides.length > 2) { const gone = d.sides.pop(); for (const [id, a] of Object.entries(d.assignments)) if (a.side === gone.key) delete d.assignments[id]; this.touch(); }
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
      case 'copy-summary':
        try { await this.env.navigator?.clipboard?.writeText(summaryText(this.report)); this.env.ui?.notifications?.info('Summary copied.'); } catch { this.env.ui?.notifications?.warn('The browser did not allow copying.'); }
        return;
      default: return;
    }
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
    this.report = null;
    this.tab = 'run';
    await this.redraw();
    try {
      const {engine, done} = await this.api().run({scene, setup, speed: () => this.speed, onEvent: ev => this.onEvent(ev), onState: s => this.onState(s)});
      this.engine = engine;
      done.then(res => { this.report = res.report; this.run.status = 'finished'; this.engine = null; this.tab = 'results'; this.redraw(); }).catch(err => this.fail(err));
    } catch (err) {
      this.run.status = 'idle';
      this.tab = 'setup'; this.subtab = 'scene';
      this.fail(err);
    }
  }
  onState(s) {
    const was = this.run.status;
    this.run.round = s.round;
    if (s.status !== was && s.status !== 'finished') { this.run.status = s.status; this.redraw(); }
    this.setText('[data-round]', s.round ? `Round ${s.round}` : '');
  }
  setText(sel, text) { const el = this.element?.querySelector?.(sel); if (el) el.textContent = text; }
  /** Rewrites the whole running report from the event list (used by Instant, which redraws once per round). */
  flushLog() {
    const log = this.tab === 'run' ? this.element?.querySelector?.('.bsim-log') : null;
    if (!log) return;
    log.innerHTML = logHtml(this.run.events);
    log.scrollTop = log.scrollHeight;
  }
  onEvent(ev) {
    this.run.events.push(ev);
    const log = this.tab === 'run' ? this.element?.querySelector?.('.bsim-log') : null;
    if (this.tab === 'run' && !log) return this.redraw();
    if (!log) return;
    // Instant: no per-action drawing. The report catches up at the start of each round and at the end.
    if (this.speed === 'instant') {
      if (ev.kind === 'round' || ev.kind === 'end') { this.flushLog(); this.setText('[data-status]', statusLabel(this.run.status)); }
      return;
    }
    const near = log.scrollHeight - log.scrollTop - log.clientHeight < 48;
    if (ev.kind === 'plan') {
      const turns = log.querySelectorAll('[data-turn]');
      const last = turns[turns.length - 1];
      if (last && !last.querySelector('.bsim-why')) last.insertAdjacentHTML('beforeend', planHtml(ev.text));
    } else {
      const html = lineHtml(ev);
      if (html) log.insertAdjacentHTML('beforeend', html);
    }
    if (near) log.scrollTop = log.scrollHeight;
    this.setText('[data-status]', statusLabel(this.run.status));
  }

  async close(options = {}) {
    if (this.engine && (this.run.status === 'running' || this.run.status === 'paused')) {
      if (!(await confirmDanger('Closing the window stops the simulation. The report so far is kept.', {title: 'Stop the simulation?', yes: 'Stop and close'}))) return this;
      this.engine.stop();
    }
    if (!(await this.guard.confirm())) return this;
    return super.close(options);
  }
}
