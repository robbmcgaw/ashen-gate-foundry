/** The Downtime window (ApplicationV2). Draws from view.mjs; every change goes through the service, which does the permission checks. */
import {MODULE_ID, VERSION} from './constants.mjs';
import {windowSize, bindTablist, bindRadioGroups, bindFileButtons, fileButton, uiState, generateId, idSlug} from './ag-html.mjs';
import {confirmDialog, confirmDanger, formDialog, infoDialog, helpDialog, checklistDialog, guardDirty, esc} from './ag-dialogs.mjs';
import {windowHtml, tabsFor, popupHtml, resultsWindowHtml} from './view.mjs';
import {checkPlanEntry, createPlanStore, submitDrafts, planCostFor, optionsFor, toRequest} from './plan.mjs';
import {extendedValue} from './rules.mjs';
import {PERIOD_TYPES, INTERVAL_TYPES, PAY_SOURCES, PAY_LABELS, KINDS, KIND_LABELS} from './constants.mjs';
import {capture, restore} from './keep-view.mjs';
import {helpHtml} from './help.mjs';
import {isVideoPath, videoNote} from './camp-media.mjs';
import {createGmActions} from './gm-actions.mjs';

const Base = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};
const filePickerClass = () => globalThis.foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker?.implementation ?? globalThis.FilePicker ?? null;
const str = v => (v === null || v === undefined ? '' : String(v));
const num = v => (v === '' || v === null || v === undefined ? null : Number(v));

/** A new permanent activity id, DT-ACT-<NAME>, unique among the ids in use. */
export const newActivityId = (name, taken) => generateId('DT', `ACT ${idSlug(name) || 'ACTIVITY'}`, taken);
const blankForm = () => ({activityId: '', start: '', span: '', details: '', spell: '', level: '', what: '', effort: '', recipeId: '', professionId: '', spellUuid: '', useScroll: false});
const blankPeriod = cfg => ({type: 'short', extendedDays: '', label: '', maxActivities: str(cfg.maxActivities), carryOver: cfg.carryOver, activities: null, participants: null});
const setupFrom = (cfg, access) => ({
  intervals: Object.fromEntries(INTERVAL_TYPES.map(t => [t, str(cfg.intervals[t])])), unit: cfg.unit, requireApproval: cfg.requireApproval, carryOver: cfg.carryOver, maxActivities: str(cfg.maxActivities),
  scribing: {slotsPerLevel: str(cfg.scribing.slotsPerLevel), goldPerLevel: str(cfg.scribing.goldPerLevel)},
  outcomes: {payFund: cfg.outcomes.payFund},
  camp: {image: cfg.camp.image, poster: cfg.camp.poster, focalX: str(cfg.camp.focalX), focalY: str(cfg.camp.focalY), surface: cfg.camp.surface, autoOpen: cfg.camp.autoOpen}, playerAccess: access,
});
const setupPatch = d => ({
  intervals: Object.fromEntries(INTERVAL_TYPES.map(t => [t, num(d.intervals[t])])), unit: d.unit, requireApproval: d.requireApproval, carryOver: d.carryOver, maxActivities: num(d.maxActivities),
  scribing: {slotsPerLevel: num(d.scribing.slotsPerLevel), goldPerLevel: num(d.scribing.goldPerLevel)},
  outcomes: {payFund: d.outcomes.payFund},
  camp: {image: d.camp.image, poster: d.camp.poster, focalX: num(d.camp.focalX), focalY: num(d.camp.focalY), surface: d.camp.surface, autoOpen: d.camp.autoOpen},
});

export class DowntimeApp extends Base {
  static DEFAULT_OPTIONS = {id: MODULE_ID, classes: ['ag-app', 'agdt-app'], window: {title: 'Ashen Gate | Downtime', resizable: true}, position: {width: 900, height: 700}};

  /** deps: {service, env (game, ui, defaults to globals), access: {get(), set(bool)}} */
  constructor(options = {}, deps = {}) {
    super({...options, position: {...windowSize(DowntimeApp.DEFAULT_OPTIONS.position), ...(options.position ?? {})}});
    this.env = deps.env ?? globalThis;
    this.service = deps.service;
    this.access = deps.access ?? {get: () => true, set: async () => {}};
    this.ui = uiState(MODULE_ID, {userId: this.env.game?.user?.id});
    this.isGM = this.env.game?.user?.isGM === true;
    this.tab = 'downtime';
    this.subtab = this.ui.get('setup-tab', 'periods', ['periods', 'scribing', 'camp', 'access']);
    this.openCamp = deps.openCamp ?? (async () => {});
    this.plan = deps.plan ?? createPlanStore(); // shared with the Camp view when both are open
    this.planForm = blankForm();
    this.planError = '';
    this.gmPlanFor = null; // F3: the character the GM is adding an activity for (Downtime tab)
    this.periodDraft = null;
    this.periodError = '';
    this.setupDraft = null;
    this.setupErrors = [];
    this.videoBytes = new Map(); // file size per chosen video, read once (GM Setup note)
    this.openOutcome = deps.openOutcome ?? null;
    this.gm = createGmActions({service: this.service, notify: (kind, msg) => this.notify(kind, msg), openOutcome: this.openOutcome});
    this.guard = guardDirty({status: () => this.element?.querySelector?.('.ag-footer__status'), message: 'Your changes have not been saved.'});
  }

  // ---------- context ----------
  get drafts() { return this.plan.drafts; }
  set drafts(list) { this.plan.drafts = list; }
  get actorId() { return this.plan.actorId; }
  set actorId(id) { this.plan.actorId = id; }
  get cfg() { return this.service.config(); }
  isDirty() {
    if (this.tab === 'downtime' && this.isGM) return Boolean(this.gmPlanFor) && Object.entries(this.planForm).some(([k, v]) => k !== 'start' && v !== '' && v !== false && v !== null);
    if (this.tab === 'downtime') return this.drafts.length > 0;
    if (this.tab === 'setup' && this.setupDraft) return JSON.stringify(this.setupDraft) !== this.setupBaseline;
    if (this.tab === 'period' && this.periodDraft && !this.service.model().period) return JSON.stringify(this.periodDraft) !== this.periodBaseline;
    return false;
  }
  ensureDrafts(model) {
    if (!this.setupDraft) { this.setupDraft = setupFrom(this.cfg, this.access.get()); this.setupBaseline = JSON.stringify(this.setupDraft); }
    if (!this.periodDraft) this.periodDraft = blankPeriod(this.cfg);
    const d = this.periodDraft;
    if (d.activities === null) d.activities = model.activities.filter(a => a.visibility === 'players').map(a => a.id);
    if (d.participants === null) d.participants = this.isGM ? this.service.candidates().map(a => a.id) : [];
    this.periodBaseline ??= JSON.stringify(d);
  }
  context() {
    const model = this.service.model();
    this.ensureDrafts(model);
    const ch = model.characters.find(x => x.actorId === this.actorId) ?? model.characters[0] ?? null;
    if (ch) this.actorId = ch.actorId;
    const act = model.offered.find(a => a.id === this.planForm.activityId);
    const {planCost, planLevelInvalid} = planCostFor(act, this.planForm, this.cfg);
    const planning = this.isGM ? Boolean(this.gmPlanFor) : true;
    const stdOptions = planning && this.tab === 'downtime' && ch ? optionsFor(this.plan, this.service, {rev: model.rev, actorId: ch.actorId, activity: act}, () => this.redraw()) : null;
    const dirty = this.isDirty();
    dirty ? this.guard.markDirty() : this.guard.markClean();
    return {
      afford: (actorId, gold, pay) => this.service.affordability?.(actorId, gold, pay) ?? null,
      version: VERSION, model, tab: this.tab, subtab: this.subtab, actorId: this.actorId, form: this.planForm, drafts: this.isGM ? [] : this.drafts, gmPlanFor: this.gmPlanFor, planError: this.planError, planCost, planLevelInvalid, stdOptions,
      periodDraft: this.periodDraft, periodError: this.periodError, setupDraft: this.setupDraft, setupErrors: this.setupErrors, settings: this.cfg, dirty,
      library: model.activities, candidates: this.isGM ? this.service.candidates() : [], libraryProblems: this.isGM ? this.service.libraryProblems() : [],
      unreleased: model.unreleased, mediaNote: this.safeMediaNote(),
      fileButton: this.isGM ? fileButton({label: 'Import file…', accept: '.json,application/json', icon: 'fa-solid fa-file-import'}) : '',
    };
  }

  /** The GM Setup note about the chosen video. The size is read once per file (a HEAD request); when it cannot be, the note says so. */
  /** The note is only advice: if it cannot be worked out, the window still draws without it. */
  safeMediaNote() { try { return this.mediaNote(); } catch (err) { console.error(`${MODULE_ID} | video note failed`, err); return null; } }
  mediaNote() {
    const path = this.setupDraft?.camp?.image;
    if (!this.isGM || this.tab !== 'setup' || typeof path !== 'string' || !isVideoPath(path)) return null;
    if (!this.videoBytes.has(path)) { this.videoBytes.set(path, null); this.probeSize(path); }
    return videoNote({image: path, bytes: this.videoBytes.get(path)});
  }
  async probeSize(path) {
    try {
      const f = this.env.fetch ?? globalThis.fetch;
      const res = await f?.(path, {method: 'HEAD'});
      const n = Number(res?.headers?.get?.('content-length'));
      if (res?.ok && Number.isFinite(n) && n > 0) { this.videoBytes.set(path, n); this.redraw(); }
    } catch { /* the note then says the size could not be read */ }
  }

  // ---------- rendering ----------
  async _renderHTML() {
    try { return windowHtml(this.context()); } catch (err) {
      console.error(`${MODULE_ID} | render failed`, err);
      return `<div class="ag-window"><div class="ag-notice ag-notice--danger" role="alert"><span>Downtime could not be drawn: ${esc(err?.message ?? err)}</span></div><button type="button" class="ag-btn" data-action="retry">Retry</button></div>`;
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
    bindFileButtons(content, files => this.importFile(files[0]).catch(err => this.fail(err)));
    if (!content.dataset || content.dataset.agdtBound) return;
    content.dataset.agdtBound = '1';
    content.addEventListener('click', e => this.onClick(e));
    content.addEventListener('change', e => this.onBind(e));
    content.addEventListener('input', e => this.onBind(e, true));
  }
  redraw() { return this.render?.({force: true}); }
  notify(kind, msg) { this.env.ui?.notifications?.[kind]?.(msg); }
  fail(err) {
    this.notify(err?.name === 'DowntimeRefusal' ? 'warn' : 'error', err?.message ?? String(err));
    if (err?.name !== 'DowntimeRefusal') console.error(`${MODULE_ID} |`, err);
    this.redraw();
  }

  async close(options) {
    if (!(await this.guard.confirm())) return this;
    return super.close ? super.close(options) : this;
  }

  // ---------- events ----------
  onClick(event) {
    const t = event.target?.closest?.('[data-action], [role="tab"]');
    if (!t) return;
    if (t.getAttribute('role') === 'tab') {
      const id = t.dataset.tab;
      if (t.closest('.agdt-tabs')) return this.switchTab(id).catch(err => this.fail(err));
      this.subtab = id; this.ui.set('setup-tab', id);
      return this.redraw();
    }
    event.preventDefault?.();
    this.dispatch(t.dataset.action, t.dataset).catch(err => this.fail(err));
  }

  async switchTab(id) {
    if (id === this.tab) return;
    if (!tabsFor(this.service.model().role).some(t => t.id === id)) return;
    if (!(await this.guard.confirm())) return;
    this.discardDrafts();
    this.tab = id;
    this.redraw();
  }
  discardDrafts() {
    this.drafts = []; this.planError = ''; this.planForm = blankForm(); this.gmPlanFor = null;
    this.setupDraft = null; this.setupErrors = []; this.periodDraft = null; this.periodBaseline = undefined; this.periodError = '';
  }

  /** Typed values are kept in drafts so a redraw (even one caused by another player) never loses them. */
  onBind(event, typing = false) {
    const el = event.target?.closest?.('[data-bind]');
    if (!el) return;
    const bind = el.dataset.bind, value = el.type === 'checkbox' ? el.checked : el.value;
    if (this.tab === 'setup' && this.setupDraft) {
      const [a, b] = bind.split(':');
      if (b) this.setupDraft[a][b] = value; else this.setupDraft[a] = value;
      if (!typing && bind === 'unit') this.redraw();
      this.guard.markDirty();
      return;
    }
    if (bind.startsWith('p:')) {
      const d = this.periodDraft, key = bind.slice(2);
      if (key === 'act' || key === 'char') {
        const field = key === 'act' ? 'activities' : 'participants';
        d[field] = d[field].filter(x => x !== el.value);
        if (el.checked) d[field].push(el.value);
      } else d[key] = value;
      this.guard.markDirty();
      if (key === 'extendedDays') this.redraw();
      return;
    }
    if (bind === 'actorId') { this.actorId = value; this.planForm = blankForm(); this.planError = ''; return this.redraw(); }
    this.planForm[bind] = value;
    this.planError = '';
    if (typing ? bind === 'level' : ['activityId', 'level', 'spell', 'effort', 'recipeId', 'professionId', 'spellUuid', 'useScroll'].includes(bind)) this.redraw(); // typing a level refreshes the time and gold line at once (focus and caret are kept by keep-view)
  }

  async dispatch(action, data) {
    const s = this.service;
    switch (action) {
      case 'retry': return this.redraw();
      case 'open-camp': return this.openCamp();
      case 'help': return helpDialog('Downtime help', helpHtml(), {root: this.element});
      // ----- player plan -----
      case 'plan-add': return this.planAdd();
      case 'plan-remove': this.drafts.splice(Number(data.index), 1); return this.redraw();
      case 'plan-cancel': if (await this.guard.confirm()) { this.discardDrafts(); this.redraw(); } return;
      case 'plan-submit': return this.planSubmit();
      case 'request-cancel': {
        if (!(await confirmDialog('The GM will not see this request any more.', {title: 'Cancel this request?', yes: 'Cancel request', no: 'Keep request'}))) return;
        await s.cancel(data.id); return this.redraw();
      }
      case 'announce': await s.announce(data.id); this.notify('info', 'Announced to the table.'); return this.redraw();
      // ----- GM: plan for a character (F3) -----
      case 'gm-plan': return this.gmPlanOpen(data.id);
      case 'gm-plan-cancel': if (await this.guard.confirm()) { this.planForm = blankForm(); this.planError = ''; this.gmPlanFor = null; this.guard.markClean(); this.redraw(); } return;
      case 'gm-plan-add': return this.gmPlanAdd();
      // ----- GM: period -----
      case 'period-type': this.periodDraft.type = data.type; return this.redraw();
      case 'period-reset': if (await this.guard.confirm()) { this.periodDraft = null; this.periodBaseline = undefined; this.redraw(); } return;
      case 'period-create': return this.periodCreate();
      case 'period-present': await this.gm.present(); return this.redraw();
      case 'camp-close': await this.gm.closeCamp(); return this.redraw();
      case 'period-close': await this.gm.end(); return this.redraw();
      case 'period-activities': return this.periodActivities();
      case 'period-limits': return this.periodLimits();
      // ----- GM: requests -----
      case 'req-approve': await this.gm.approve(data.id, false); return this.redraw();
      case 'req-adjust': await this.gm.approve(data.id, true); return this.redraw();
      case 'req-reject': await this.gm.reject(data.id); return this.redraw();
      case 'req-resolve': await this.gm.resolve(data.id); return this.redraw();
      case 'req-roll': await this.gm.roll(data.id); return this.redraw();
      case 'req-reroll': await this.gm.reroll(data.id); return this.redraw();
      // N7: the result step on the row (the same GM actions as in Write result…)
      case 'req-craft': await this.gm.craftNow(data.id); return this.redraw();
      case 'req-recipe': await this.gm.giveRecipe(data.id); return this.redraw();
      case 'req-xp': await this.gm.awardXp(data.id); return this.redraw();
      case 'req-spell': await this.gm.addSpell(data.id); return this.redraw();
      case 'char-lock': await this.gm.lock(data.id); return this.redraw();
      case 'char-unlock': await this.gm.unlock(data.id); return this.redraw();
      case 'log-clear': await this.gm.clearLog(); return this.redraw();
      case 'release': await this.gm.release(); return this.redraw();
      case 'deliver': await this.gm.deliver(); return this.redraw();
      case 'cost-waive': await this.gm.waive(data.id); return this.redraw();
      // ----- GM: activities -----
      case 'activity-new': return this.activityForm(null);
      case 'activity-edit': return this.activityForm(data.id);
      case 'activity-delete': return this.activityDelete(data.id);
      // ----- GM: setup -----
      case 'choose-image': return this.chooseImage('imagevideo', 'image');
      case 'choose-poster': return this.chooseImage('image', 'poster');
      case 'setup-cancel': if (await this.guard.confirm()) { this.discardDrafts(); this.redraw(); } return;
      case 'setup-save': return this.setupSave();
      default: return undefined;
    }
  }

  // ---------- player ----------
  planAdd() {
    const m = this.service.model(), ch = m.characters.find(x => x.actorId === this.actorId);
    if (!ch) return;
    const form = {...this.planForm, start: this.planForm.start || String(ch.slots.find(s => !s.request && !this.drafts.some(d => s.n >= d.start && s.n < d.start + d.span))?.n ?? '')};
    const act = m.offered.find(a => a.id === form.activityId);
    const ctx = optionsFor(this.plan, this.service, {rev: m.rev, actorId: ch.actorId, activity: act}, () => this.redraw());
    const r = checkPlanEntry({character: ch, offered: m.offered, drafts: this.drafts, form, settings: m.settings, max: m.period.maxActivities, ctx});
    if (!r.ok) { this.planError = r.error; return this.redraw(); }
    this.drafts.push(r.entry);
    this.planForm = {...blankForm(), activityId: this.planForm.activityId};
    this.planError = '';
    return this.redraw();
  }
  async planSubmit() {
    const {failed} = await submitDrafts(this.service, this.actorId, this.drafts);
    if (failed.length) { this.planError = failed.join(' '); this.notify('warn', 'Some activities could not be sent. They are still in your plan.'); }
    else this.notify('info', 'Sent to the GM.');
    return this.redraw();
  }

  // ---------- GM: plan for a character (F3) ----------
  async gmPlanOpen(actorId) {
    if (this.gmPlanFor && this.gmPlanFor !== actorId && !(await this.guard.confirm())) return undefined;
    this.gmPlanFor = actorId; this.actorId = actorId; this.planForm = blankForm(); this.planError = '';
    await this.redraw();
    try { this.element?.querySelector?.('#agdt-gm-plan-h')?.focus?.({preventScroll: true}); } catch { /* focus stays */ }
    return undefined;
  }
  /** Adds the activity as the GM: the same checks as a player's plan (no lock for the GM), then the request, approved at once. */
  async gmPlanAdd() {
    const m = this.service.model(), ch = m.characters.find(x => x.actorId === this.gmPlanFor);
    if (!ch) return undefined;
    const form = {...this.planForm, start: this.planForm.start || String(ch.slots.find(s => !s.request)?.n ?? '')};
    const act = m.offered.find(a => a.id === form.activityId);
    const ctx = optionsFor(this.plan, this.service, {rev: m.rev, actorId: ch.actorId, activity: act}, () => this.redraw());
    const r = checkPlanEntry({character: ch, offered: m.offered, drafts: [], form, settings: m.settings, max: m.period.maxActivities, ctx, gm: true});
    if (!r.ok) { this.planError = r.error; return this.redraw(); }
    try { await this.service.request(toRequest(ch.actorId, r.entry)); }
    catch (err) { if (err?.name !== 'DowntimeRefusal') throw err; this.planError = err.message; return this.redraw(); }
    this.notify('info', `Added ${r.entry.name} for ${ch.name}. It is approved.`);
    this.planForm = blankForm(); this.planError = ''; this.gmPlanFor = null;
    this.guard.markClean();
    return this.redraw();
  }

  // ---------- GM: period ----------
  async periodCreate() {
    const d = this.periodDraft;
    try {
      await this.service.createPeriod({type: d.type, extendedDays: d.type === 'extended' ? extendedValue(d.extendedDays) : undefined, label: d.label, activities: d.activities, participants: d.participants, carryOver: d.carryOver, maxActivities: num(d.maxActivities)});
      this.periodDraft = null; this.periodBaseline = undefined; this.periodError = '';
    } catch (err) { if (err.name !== 'DowntimeRefusal') throw err; this.periodError = err.message; }
    return this.redraw();
  }
  async periodActivities() {
    const m = this.service.model();
    const picked = await checklistDialog('Change activities', 'Choose what players can pick in this downtime.', m.activities.map(a => ({key: a.id, label: a.name, checked: m.period.activityIds.includes(a.id)})), {ok: 'Save activities'});
    if (!picked) return;
    await this.service.updatePeriod({activities: picked});
    return this.redraw();
  }
  async periodLimits() {
    const p = this.service.model().period;
    const v = await formDialog('Change limits', [
      {name: 'maxActivities', label: 'Most activities each', type: 'number', value: p.maxActivities ?? '', hint: 'Leave empty for no limit.'},
      {name: 'carryOver', label: 'Keep unspent time for the next downtime', type: 'checkbox', checked: p.carryOver},
    ], {ok: 'Save limits'});
    if (!v) return;
    await this.service.updatePeriod({maxActivities: num(v.maxActivities), carryOver: v.carryOver !== undefined});
    return this.redraw();
  }

  // ---------- GM: activities ----------
  async activityForm(id) {
    const cur = id ? this.service.library()[id] : null;
    if (id && !cur) return;
    let v = cur ? {...cur, requires_approval: cur.requires_approval === null ? 'inherit' : String(cur.requires_approval)} : {name: '', category: '', summary: '', description: '', kind: 'custom', slots: '', gold: '', pay_source: 'gm', requires_approval: 'inherit', visibility: 'players'};
    let error = '';
    for (;;) {
      const r = await formDialog(cur ? `Edit ${cur.name}` : 'New activity', [
        {name: 'name', label: 'Name', value: v.name, hint: error},
        {name: 'category', label: 'Group', value: v.category},
        {name: 'summary', label: 'Short description', value: v.summary},
        {name: 'description', label: 'Description', type: 'textarea', value: v.description},
        {name: 'kind', label: 'Kind', type: 'select', value: v.kind, options: KINDS.map(k => ({value: k, label: KIND_LABELS[k]})), hint: 'Scribing takes its time and gold from GM Setup.'},
        {name: 'slots', label: `${this.cfg.unit}s it takes`, type: 'number', value: v.slots ?? '', hint: 'Leave empty to let the player choose.'},
        {name: 'gold', label: 'Gold cost', type: 'number', value: v.gold ?? '', hint: 'Leave empty to decide when you approve.'},
        {name: 'pay_source', label: 'Who pays', type: 'select', value: v.pay_source, options: PAY_SOURCES.map(k => ({value: k, label: PAY_LABELS[k]}))},
        {name: 'requires_approval', label: 'GM approval', type: 'select', value: v.requires_approval, options: [{value: 'inherit', label: 'Follow the GM Setup choice'}, {value: 'true', label: 'Always ask me'}, {value: 'false', label: 'Not needed (only if GM Setup allows)'}]},
        {name: 'visibility', label: 'Who sees it', type: 'select', value: v.visibility, options: [{value: 'players', label: 'Players'}, {value: 'gm', label: 'GM only'}]},
      ], {ok: cur ? 'Save activity' : 'Create activity'});
      if (!r) return;
      const taken = Object.keys(this.service.library());
      const rec = {
        id: cur ? cur.id : newActivityId(r.name, taken), status: cur?.status ?? 'draft', name: r.name ?? '', summary: r.summary ?? '', description: r.description ?? '', category: r.category ?? '',
        kind: r.kind, slots: num(r.slots), gold: num(r.gold), pay_source: r.pay_source, requires_approval: r.requires_approval === 'inherit' ? null : r.requires_approval === 'true',
        outcome_text: cur?.outcome_text ?? '', visibility: r.visibility, adapter: cur?.adapter ?? null,
      };
      v = {...rec, requires_approval: r.requires_approval, slots: r.slots, gold: r.gold};
      try { await this.service.saveActivity(rec); break; } catch (err) { if (err.name !== 'DowntimeRefusal') throw err; error = err.message; }
    }
    return this.redraw();
  }
  async activityDelete(id) {
    const a = this.service.library()[id];
    if (!a) return;
    if (!(await confirmDanger('It is removed from the library. An activity used by a downtime cannot be deleted.', {title: `Delete ${a.name}?`, yes: 'Delete activity'}))) return;
    await this.service.deleteActivity(id);
    return this.redraw();
  }
  async importFile(file) {
    let data;
    try { data = JSON.parse(await file.text()); } catch { await infoDialog('Import activities', 'That file is not valid JSON, so nothing was imported.'); return; }
    const plan = await this.service.previewImport(data);
    if (!plan.ok) { await infoDialog('Import activities', `<p>Nothing was imported. Fix the file and try again:</p><ul>${plan.errors.slice(0, 12).map(e => `<li>${esc(e)}</li>`).join('')}</ul>`); return; }
    const add = plan.items.filter(i => i.action === 'add').length, upd = plan.items.filter(i => i.action === 'update').length, same = plan.items.filter(i => i.action === 'same').length;
    if (!(await confirmDialog(`${add} new, ${upd} replaced (your edits to those are overwritten), ${same} unchanged. Downtimes and requests are not touched.`, {title: `Import ${plan.items.length} ${plan.items.length === 1 ? 'activity' : 'activities'}?`, yes: 'Import activities'}))) return;
    await this.service.applyImport(data);
    this.notify('info', 'Activities imported.');
    return this.redraw();
  }

  // ---------- GM: setup ----------
  async chooseImage(type = 'imagevideo', field = 'image') {
    const FP = filePickerClass();
    if (!FP) { this.notify('warn', 'The file picker is not available here. Type the path instead.'); return; }
    const picker = new FP({type, current: this.setupDraft.camp[field], callback: path => { this.setupDraft.camp[field] = path; this.guard.markDirty(); this.redraw(); }});
    return picker.browse?.();
  }
  async setupSave() {
    const d = this.setupDraft;
    try {
      await this.service.saveConfig(setupPatch(d));
      if (d.playerAccess !== this.access.get()) await this.access.set(d.playerAccess);
      this.setupDraft = null; this.setupErrors = [];
      this.guard.markClean();
      this.notify('info', 'Settings saved.');
    } catch (err) { if (err.name !== 'DowntimeRefusal') throw err; this.setupErrors = [err.message]; }
    return this.redraw();
  }
}

/** The small window a player sees when the GM releases a result. */
export class ResultPopup extends Base {
  static DEFAULT_OPTIONS = {classes: ['ag-app', 'agdt-app', 'agdt-popup-app'], window: {title: 'Ashen Gate | Downtime result', resizable: true}, position: {width: 380, height: 340}};
  constructor(payload, deps = {}) {
    super({id: `${MODULE_ID}-result-${payload.requestId}`, position: windowSize(ResultPopup.DEFAULT_OPTIONS.position)});
    this.payload = payload;
    this.service = deps.service;
    this.env = deps.env ?? globalThis;
    this.announced = false;
  }
  async _renderHTML() { return popupHtml(this.payload); }
  _replaceHTML(result, content) {
    const snap = capture(content);
    content.innerHTML = result;
    restore(content, snap);
    if (this.announced) this.markAnnounced(content);
    if (content.dataset?.agdtBound) return;
    if (content.dataset) content.dataset.agdtBound = '1';
    content.addEventListener?.('click', e => this.onClick(e, content));
  }
  markAnnounced(content) {
    const b = content.querySelector?.('[data-action="announce"]');
    if (b) b.disabled = true;
    const s = content.querySelector?.('[data-announce-status]');
    if (s) s.textContent = 'Announced to the table.';
  }
  async onClick(event, content) {
    const t = event.target?.closest?.('[data-action]');
    if (!t) return;
    event.preventDefault?.();
    if (t.dataset.action === 'close') return this.close?.();
    if (t.dataset.action === 'announce') {
      try { await this.service.announce(this.payload.requestId); this.announced = true; this.markAnnounced(content); }
      catch (err) { this.env.ui?.notifications?.warn?.(err.message); }
    }
  }
}

/**
 * F1: "Ashen Gate | Downtime results": one window at login listing the results released while this player was away. Closing it marks
 * them seen (deps.seen, on the player's own User document). Each row can be announced; the rows are read again from the service on every draw.
 */
export class ResultsWindow extends Base {
  static DEFAULT_OPTIONS = {id: `${MODULE_ID}-results`, classes: ['ag-app', 'agdt-app', 'agdt-popup-app'], window: {title: 'Ashen Gate | Downtime results', resizable: true}, position: {width: 480, height: 520}};
  /** deps: {service, ids: [request ids], seen: {add(ids)}, env} */
  constructor(deps = {}) {
    super({id: `${MODULE_ID}-results`, position: windowSize(ResultsWindow.DEFAULT_OPTIONS.position)});
    this.service = deps.service; this.ids = [...(deps.ids ?? [])]; this.seen = deps.seen ?? null; this.env = deps.env ?? globalThis;
  }
  rows() { const all = this.service.model().results; return this.ids.map(id => all.find(r => r.id === id)).filter(Boolean); }
  async _renderHTML() { return resultsWindowHtml(this.rows()); }
  _replaceHTML(result, content) {
    const snap = capture(content);
    content.innerHTML = result;
    restore(content, snap);
    if (content.dataset?.agdtBound) return;
    if (content.dataset) content.dataset.agdtBound = '1';
    content.addEventListener?.('click', e => this.onClick(e));
  }
  async onClick(event) {
    const t = event.target?.closest?.('[data-action]');
    if (!t) return undefined;
    event.preventDefault?.();
    if (t.dataset.action === 'close') return this.close();
    if (t.dataset.action === 'announce') {
      try { await this.service.announce(t.dataset.id); this.env.ui?.notifications?.info?.('Announced to the table.'); }
      catch (err) { this.env.ui?.notifications?.warn?.(err.message); }
      return this.render?.({force: true});
    }
    return undefined;
  }
  async close(options) {
    this.seen?.add(this.ids);
    return super.close ? super.close(options) : this;
  }
}
