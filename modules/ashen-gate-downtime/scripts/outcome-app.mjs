/** The result editor window: the text of a result, the items and the gold attached to it. Draws from outcome-view.mjs; saves through the service. */
import {MODULE_ID} from './constants.mjs';
import {windowSize} from './ag-html.mjs';
import {guardDirty} from './ag-dialogs.mjs';
import {outcomeEditorHtml} from './outcome-view.mjs';
import {searchItems} from './outcome.mjs';
import {readDrop, resolveItemDrop, itemIdOf} from './ag-item-drop.mjs';
import {capture, restore} from './keep-view.mjs';
import {createGmActions} from './gm-actions.mjs';

const Base = globalThis.foundry?.applications?.api?.ApplicationV2 ?? class {};

/** Items a GM can search by name: the world's Items directory. (Compendium items come in by dragging.) */
export const worldItemList = (game = globalThis.game) => [...(game?.items?.contents ?? game?.items ?? [])].map(i => ({uuid: i.uuid, name: i.name, type: i.type, itemId: itemIdOf(i)}));

export const draftFrom = request => {
  const o = request.outcome ?? {items: [], gold: null};
  return {text: request.result ?? '', goldAmount: o.gold ? String(o.gold.amount) : '', goldTo: o.gold?.to ?? 'character', search: '', chargeCost: request.chargeCost !== false,
    items: o.items.map(l => ({uuid: l.uuid, itemId: l.itemId, name: l.name, quantity: l.quantity, include: l.include}))};
};
/** What Save sends: items as references, gold as null or {amount, to}. A bad number is passed on so the service says what is wrong. */
export const payloadFrom = (draft, canFund) => {
  const amt = String(draft.goldAmount ?? '').trim();
  return {text: draft.text, items: draft.items.map(l => ({uuid: l.uuid, itemId: l.itemId || null, name: l.name, quantity: Number(l.quantity), include: l.include})),
    gold: amt === '' || Number(amt) === 0 ? null : {amount: Number(amt), to: canFund ? draft.goldTo : 'character'}, chargeCost: draft.chargeCost !== false};
};

export class OutcomeEditor extends Base {
  static DEFAULT_OPTIONS = {classes: ['ag-app', 'agdt-app', 'agdt-outcome-app'], window: {title: 'Ashen Gate | Downtime result', resizable: true}, position: {width: 560, height: 700}};

  /** deps: {service, request (a GM request view), done(saved: boolean), env, items() -> searchable world items} */
  constructor(deps = {}) {
    super({id: `${MODULE_ID}-outcome-${deps.request.id}`, position: windowSize(OutcomeEditor.DEFAULT_OPTIONS.position)});
    this.service = deps.service; this.request = deps.request; this.env = deps.env ?? globalThis; this.itemsFn = deps.items ?? (() => worldItemList(this.env.game));
    this.finish = deps.done ?? (() => {}); this.draft = draftFrom(deps.request); this.error = ''; this.settled = false;
    this.guard = guardDirty({status: () => this.element?.querySelector?.('.ag-footer__status')});
    this.gm = deps.gm ?? createGmActions({service: this.service, notify: (kind, msg) => this.env.ui?.notifications?.[kind]?.(msg)});
  }
  /** Runs one result-step action (it applies at once, outside the draft) and reads the request again so its state shows. */
  async step(fn) {
    await fn(this.request.id);
    const m = this.service.model();
    this.request = [...m.queue, ...m.toRelease].find(r => r.id === this.request.id) ?? this.request;
    return this.redraw();
  }
  get canFund() { const s = this.service.model().settings; return s.payFund === true && s.fundAvailable === true; }
  context() {
    let decide = false;
    try { decide = this.service.decidesByHand?.(this.request.id) === true; } catch { decide = false; }
    return {request: this.request, draft: this.draft, hits: searchItems(this.itemsFn(), this.draft.search), canFund: this.canFund, error: this.error, dirty: this.guard.dirty, decide};
  }
  async _renderHTML() { return outcomeEditorHtml(this.context()); }
  _replaceHTML(result, content) {
    const snap = capture(content);
    content.innerHTML = result;
    restore(content, snap);
    if (content.dataset?.agdtBound) return;
    if (content.dataset) content.dataset.agdtBound = '1';
    content.addEventListener?.('click', e => this.onClick(e));
    content.addEventListener?.('input', e => this.onBind(e, true));
    content.addEventListener?.('change', e => this.onBind(e, false));
    content.addEventListener?.('dragover', e => { if (e.target?.closest?.('[data-drop]')) e.preventDefault?.(); });
    content.addEventListener?.('drop', e => this.onDrop(e).catch(err => this.fail(err)));
  }
  redraw() { return this.render?.({force: true}); }
  fail(err) { this.error = err?.message ?? String(err); return this.redraw(); }

  onBind(event, typing) {
    const el = event.target?.closest?.('[data-bind]');
    if (!el) return;
    const [kind, idx] = el.dataset.bind.split(':'), d = this.draft;
    if (kind === 'inc') d.items[Number(idx)].include = el.checked;
    else if (kind === 'chargeCost') d.chargeCost = el.checked;
    else if (kind === 'qty') d.items[Number(idx)].quantity = el.value;
    else d[kind] = el.value;
    this.error = '';
    if (kind !== 'search') this.guard.markDirty();
    if (kind === 'search' || (!typing && kind === 'inc')) this.redraw();
  }
  onClick(event) {
    const t = event.target?.closest?.('[data-action]');
    if (!t) return;
    event.preventDefault?.();
    this.dispatch(t.dataset.action, t.dataset).catch(err => this.fail(err));
  }
  addItem(ref) {
    const have = this.draft.items.find(l => l.uuid === ref.uuid);
    if (have) have.quantity = String(Math.min(999, Number(have.quantity) + 1));
    else this.draft.items.push({uuid: ref.uuid, itemId: ref.itemId ?? null, name: ref.name, quantity: 1, include: true});
    this.guard.markDirty(); this.error = '';
    return this.redraw();
  }
  async onDrop(event) {
    if (!event.target?.closest?.('[data-drop]')) return;
    event.preventDefault?.();
    const found = await resolveItemDrop(readDrop(event));
    if (!found.ok) { this.error = found.reason; return this.redraw(); }
    const item = found.items[0];
    if (item.parent) { this.error = 'Drop an item from the Items directory or a compendium, not from a character.'; return this.redraw(); }
    return this.addItem({uuid: item.uuid, itemId: itemIdOf(item), name: item.name});
  }
  async dispatch(action, data) {
    switch (action) {
      case 'item-add': { const hit = this.itemsFn().find(i => i.uuid === data.uuid); return hit ? this.addItem(hit) : undefined; }
      case 'item-remove': this.draft.items.splice(Number(data.index), 1); this.guard.markDirty(); return this.redraw();
      case 'std-craft': return this.step(id => this.gm.craftNow(id));
      case 'std-recipe': return this.step(id => this.gm.giveRecipe(id));
      case 'std-xp': return this.step(id => this.gm.awardXp(id));
      case 'std-decide': return this.step(id => this.gm.decide(id, data.value === 'yes'));
      case 'std-spell': return this.step(id => this.gm.addSpell(id));
      case 'outcome-cancel': return this.close();
      case 'outcome-save': return this.save();
      default: return undefined;
    }
  }
  async save() {
    try {
      await this.service.resolve(this.request.id, payloadFrom(this.draft, this.canFund));
    } catch (err) {
      if (err?.name !== 'DowntimeRefusal') throw err;
      this.error = err.message; return this.redraw();
    }
    this.guard.markClean(); this.settled = true; this.finish(true);
    return super.close ? super.close() : this;
  }
  async close(options) {
    if (!this.settled && !(await this.guard.confirm())) return this;
    if (!this.settled) { this.settled = true; this.finish(false); }
    return super.close ? super.close(options) : this;
  }
}

/** Opens the editor and resolves true when the GM saved, false when they cancelled. */
export const openOutcomeEditor = deps => new Promise(resolve => {
  const editor = new OutcomeEditor({...deps, done: resolve});
  editor.render({force: true});
});
