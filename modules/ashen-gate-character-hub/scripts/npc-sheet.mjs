/**
 * The Ashen Gate NPC Sheet (0.74.0): an alternative ActorSheetV2 for dnd5e 6.0.6 NPC Actors, built like the Character Hub: it draws the live Actor,
 * every change goes through the Actor / Item and dnd5e's own rolling, item-use and configuration windows, and it stores nothing of its own except the
 * GM notes (a module flag). Registered for `npc` only and never as the default; pick it from the sheet menu on an Actor.
 */
import {MODULE_ID, NPC_SHEET_LABEL, hubTitle} from './constants.mjs';
import {windowSize, bindTablist} from './ag-html.mjs';
import {confirmDanger} from './ag-dialogs.mjs';
import * as act from './actions.mjs';
import * as items from './item-actions.mjs';
import * as fx from './effects.mjs';
import * as conds from './conditions.mjs';
import * as look from './look.mjs';
import {toggleSection} from './collapse.mjs';
import {openConfig} from './configure.mjs';
import {changeArt} from './art.mjs';
import {togglePopOut, isPoppedOut, hostWindows, releaseHosting} from './popout.mjs';
import {placePopovers} from './popover.mjs';
import {captureScroll, restoreScroll, captureFocus, restoreFocus, focusFirstIn, fieldKey} from './redraw.mjs';
import {syncEscape, unbindEscape} from './escape.mjs';
import {configureAsk, primaryActivation, report} from './sheet.mjs';
import {showNpcHelp} from './npc-help.mjs';
import {shellHtml, errorHtml} from './npc-views.mjs';
import {npcAccess, activationOf, lairState} from './npc-data.mjs';
import * as npc from './npc-actions.mjs';
import * as codex from './npc-codex.mjs';
import * as shop from './npc-shop.mjs';
import * as gms from './npc-gm-sections.mjs';
import {readNotes} from './npc-actions.mjs';

export const NPC_TITLE = 'Ashen Gate | NPC Sheet';
export const npcTitle = name => hubTitle(name).replace('Ashen Gate | Character Hub', NPC_TITLE);
export const NPC_SIZE = {width: 980, height: 800};
const refuse = error => ({ok: false, error});
let NpcSheet = null;

/** Registers the sheet for 'npc' Actors only. makeDefault:false: the GM (or an owner) picks it per Actor from the sheet menu. */
export function registerNpcSheet(env = globalThis) {
  const Base = env.foundry?.applications?.sheets?.ActorSheetV2;
  const Config = env.foundry?.applications?.apps?.DocumentSheetConfig;
  if (!Base || !Config?.registerSheet) { console.error(`${MODULE_ID} | ActorSheetV2 / DocumentSheetConfig not found; the NPC sheet is not registered.`); return null; }
  NpcSheet = createNpcSheetClass(Base);
  Config.registerSheet(env.Actor, MODULE_ID, NpcSheet, {types: ['npc'], makeDefault: false, label: NPC_SHEET_LABEL});
  return NpcSheet;
}
const openNpcs = actor => { const out = []; for (const app of globalThis.foundry?.applications?.instances?.values?.() ?? []) if (NpcSheet && app instanceof NpcSheet && app.document === actor && app.rendered) out.push(app); return out; };
/** Redraws every open NPC sheet (a world setting changed what they show). */
export function renderAllNpcSheets() { for (const app of globalThis.foundry?.applications?.instances?.values?.() ?? []) if (NpcSheet && app instanceof NpcSheet && app.rendered) app.render(); }
const pending = new Map();
/** One redraw per burst of changes to a creature's Items or effects (the Actor itself redraws its sheet). */
export function scheduleNpcRender(actor, delay = 50) {
  if (!actor) return;
  clearTimeout(pending.get(actor));
  pending.set(actor, setTimeout(() => { pending.delete(actor); for (const app of openNpcs(actor)) app.render(); }, delay));
}
const actorOf = doc => { for (let d = doc, i = 0; d && i < 3; d = d.parent, i++) if (d.documentName === 'Actor') return d; return null; };
export function installNpcHooks(Hooks = globalThis.Hooks) {
  if (!Hooks) return;
  const isBulk = (...a) => a.some(x => x && typeof x === 'object' && x.agBulk === true);
  for (const hook of ['createItem', 'updateItem', 'deleteItem', 'createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) {
    Hooks.on(hook, (doc, ...rest) => { if (!isBulk(...rest)) scheduleNpcRender(actorOf(doc)); });
  }
}

const toggleMenu = (s, key) => { s.menu = key && s.menu !== key ? key : null; return s.render(); };
const closeMenu = s => { if (s.menu) { s.menu = null; s.render(); } };
const condDone = (s, r) => { if (r?.ok) { if (r.notice) globalThis.ui?.notifications?.info?.(r.notice); s.render(); } return r; };
/** The notes box has unsaved text; leaving asks first (Keep editing is the default). */
export const notesDirty = s => s.notesDraft !== null && s.notesDraft !== undefined && s.notesDraft !== readNotes(s.document);
export async function leaveNotes(s, ask = confirmDanger) {
  if (!notesDirty(s)) return true;
  const yes = await ask('Your GM notes have not been saved.', {title: 'Discard unsaved changes?', yes: 'Discard changes', no: 'Keep editing'});
  if (yes) s.notesDraft = null;
  return !!yes;
}

/** Click handlers by data-action: (sheet, target, event). */
export const NPC_ACTIONS = {
  'npc-tab': async (s, t) => { if (t.dataset.tab !== s.tab && !(await leaveNotes(s))) return null; s.tab = t.dataset.tab; s.menu = null; return s.render(); },
  'section-toggle': (s, t) => toggleSection(s.element ?? t.closest?.('.agch-root'), t.dataset.key),
  'item-more': (s, t) => {
    const key = t.dataset.key, open = !s.expanded.has(key);
    if (open) s.expanded.add(key); else s.expanded.delete(key);
    const detail = t.closest?.('.agch-card')?.querySelector?.('.agch-card__detail');
    if (detail) detail.hidden = !open;
    t.setAttribute?.('aria-expanded', String(open));
    if ('textContent' in t) t.textContent = open ? 'Less' : 'More';
    return {ok: true, result: open};
  },
  'item-use': (s, t, e) => {
    const item = s.document.items?.get?.(t.dataset.id);
    if (item && activationOf(item) === 'lair' && !lairState(s.document).inside) return refuse('Lair actions are off. Tick In its lair to use them.');
    return items.useItem(s.document, t.dataset.id, e, t);
  },
  'item-sheet': (s, t) => items.openItemSheet(s.document, t.dataset.id, s),
  'npc-hp-apply': async (s, t) => {
    const input = s.element?.querySelector?.('[data-npc-hp]') ?? t.closest?.('.agch-hp')?.querySelector?.('[data-npc-hp]');
    const r = await npc.applyHpText(s.document, input?.value ?? '');
    if (r.ok) { if (input) { input.value = ''; input.defaultValue = ''; } s.render(); }
    return r;
  },
  'npc-legres': async (s, t) => { const r = await npc.changeLegres(s.document, Number(t.dataset.step)); if (r.ok) s.render(); return r; },
  'npc-legact': async (s, t) => { const r = await npc.spendLegact(s.document, Number(t.dataset.cost)); if (r.ok) s.render(); return r; },
  'npc-legact-refresh': async s => { const r = await npc.refreshLegact(s.document); if (r.ok) s.render(); return r; },
  'npc-legact-points': async (s, t) => { const r = await npc.setLegactPoints(s.document, Number(t.dataset.points)); if (r.ok) s.render(); return r; },
  'npc-recharge-roll': async (s, t) => { const r = await npc.rollRecharge(s.document, t.dataset.id); if (r.ok) s.render(); return r; },
  'npc-recharge-set': async (s, t) => { const r = await npc.setCharged(s.document, t.dataset.id, t.dataset.charged === '1'); if (r.ok) s.render(); return r; },
  'npc-codex-open': s => codex.openInCodex(s.document),
  'npc-shop-edit': s => shop.editShop(s.document),
  'npc-shop-open': s => shop.openShop(s.document),
  'npc-codex-reveal': s => codex.revealBasics(s.document),
  'npc-art': (s, t) => {
    if (!s.npcContext.access.editable) return null;
    const pos = s.position ? {top: (s.position.top ?? 0) + 40, left: (s.position.left ?? 0) + 10} : null;
    return changeArt(s.document, 'portrait', {position: pos, hub: s});
  },
  'npc-token': s => npc.openTokenConfig(s.document, s),
  'npc-readaloud': s => gms.postReadAloud(s.document),
  'npc-notes-save': async s => {
    const box = s.element?.querySelector?.('[data-npc-notes]'), text = box ? box.value : (s.notesDraft ?? readNotes(s.document));
    const r = await npc.saveNotes(s.document, text);
    if (r.ok) { s.notesDraft = null; s.render(); }
    return r;
  },
  'npc-notes-cancel': async s => { if (!(await leaveNotes(s))) return null; s.notesDraft = null; return s.render(); },
  // Effects and conditions: the data layers (effects.mjs, conditions.mjs) check who may, again.
  'effect-toggle': async (s, t) => { const r = await fx.toggleEffect(s.document, t.dataset.id, {parentId: t.dataset.parent}); if (r.ok) s.render(); return r; },
  'effect-edit': (s, t) => fx.editEffect(s.document, t.dataset.id, {parentId: t.dataset.parent}),
  'effect-add': async s => { const r = await fx.addEffect(s.document); if (r.ok) s.render(); return r; },
  'effect-delete': async (s, t) => { const r = await fx.deleteEffect(s.document, t.dataset.id, {parentId: t.dataset.parent}); if (r.ok && r.result) s.render(); return r; },
  'cond-mode': (s, t) => { s.condMode = conds.cleanMode(t.dataset.mode); return s.render(); },
  'cond-apply': async (s, t) => { const pick = t.closest?.('.agch-conds')?.querySelector?.('[data-edit="cond-pick"]')?.value ?? s.condPick; s.condPick = pick || ''; return condDone(s, await conds.applyCondition(s.document, s.condMode, s.condPick)); },
  'cond-quick': async (s, t) => condDone(s, await conds.applyCondition(s.document, s.condMode, t.dataset.status)),
  'cond-remove': async (s, t) => condDone(s, await conds.removeCondition(s.document, t.dataset.uuid, t.dataset.status)),
  'roll-initiative': (s, t, e) => act.rollInitiative(s.document, e),
  'roll-check': (s, t, e) => act.rollAbilityCheck(s.document, t.dataset.ability, e),
  'roll-save': (s, t, e) => act.rollSavingThrow(s.document, t.dataset.ability, e),
  'roll-skill': (s, t, e) => act.rollSkill(s.document, t.dataset.skill, e),
  // Header
  'more-menu': s => toggleMenu(s, 'more'),
  'look-menu': s => toggleMenu(s, 'look'),
  'menu-close': s => toggleMenu(s, null),
  'look-skin': async (s, t) => { const r = await look.setManagerSkin(t.dataset.value); if (r.ok) s.render(); return r; },
  'look-size': async (s, t) => { const r = await look.setManagerSize(t.dataset.value); if (r.ok) s.render(); return r; },
  'look-set': async (s, t) => { const r = await look.setUserLook(t.dataset.field, t.dataset.value); if (r.ok) { look.applyLook(s.element); s.render(); } return r; },
  'look-more': s => { s.menu = null; s.render(); return look.managerAppearance()?.openMyAppearance?.(); },
  'pop-out': s => { s.menu = null; return togglePopOut(s); },
  'open-native': s => { closeMenu(s); return npc.openNativeNpcSheet(s.document); },
  'configure-trait': (s, t) => openConfig(s.document, 'trait', t.dataset.trait, s),
  'configure': s => { closeMenu(s); return configureAsk(s); },
  'help': () => showNpcHelp(),
  'retry': s => s.render({force: true})
};
/** Change handlers by data-edit: (sheet, input). */
export const NPC_EDITS = {
  'npc-temp': async (s, i) => { const r = await npc.setTempHp(s.document, i.value); if (!r.ok) s.render(); return r; },
  'npc-lair': async (s, i) => { const r = await npc.setLair(s.document, i.dataset.field, i.checked === true); if (!r.ok) s.render(); return r; },
  'cond-pick': (s, i) => { s.condPick = i.value || ''; return null; }
};

/** Builds the class on top of Foundry's ActorSheetV2 (passed in so tests can supply a stand-in). */
export function createNpcSheetClass(Base) {
  return class AshenGateNpcSheet extends Base {
    static DEFAULT_OPTIONS = {classes: ['ag-app', 'agch-app', 'agnpc-app'], position: {...NPC_SIZE}, window: {resizable: true}, form: {submitOnChange: false, closeOnSubmit: false}};
    static LABEL = NPC_SHEET_LABEL;
    get title() { return npcTitle(this.document?.name); }
    constructor(options = {}) {
      super({...options, position: {...windowSize(NPC_SIZE), ...options.position}});
      this.tab = 'actions'; this.menu = null; this.condMode = 'self'; this.condPick = ''; this.expanded = new Set(); this.notesDraft = null;
      this._scroll = {}; this._html = null; this._shown = null; this._pop = null; this._opener = null; this._actionKey = null; this._bound = null;
    }
    /** Who is looking and what they may do (npcAccess), plus Foundry's own editable flag. */
    get npcContext() {
      const actor = this.document, access = npcAccess(actor);
      if (this.isEditable === false) access.editable = false;
      return {actor, sheet: this, access, tab: this.tab};
    }
    async _renderHTML() {
      try { return shellHtml(this.npcContext); } catch (err) { console.error(`${MODULE_ID} | NPC sheet render failed`, err); return errorHtml(err); }
    }
    _replaceHTML(result, content) {
      const fresh = this._bound !== content;
      if (fresh) this._bindContent(content);
      const view = this.tab, same = !fresh;
      if (same && this._html === result && this._shown === view) { /* nothing changed: the screen, scroll and focus stay as they are */ } else {
        if (same && this._shown) this._scroll[this._shown] = captureScroll(content);
        const focus = same ? captureFocus(content) : null, before = this._pop ?? null, now = this.menu;
        this._html = null;
        content.innerHTML = result;
        restoreScroll(content, this._scroll[view]);
        placePopovers(content);
        for (const list of content.querySelectorAll?.('.agch-rail') ?? []) bindTablist(list);
        const pop = now && now !== before ? content.querySelector?.('.agch-menu') : null;
        if (pop) { this._opener = this._actionKey ?? focus?.key ?? null; focusFirstIn(pop); }
        else if (!restoreFocus(content, focus) && before && !now && this._opener) restoreFocus(content, {key: this._opener});
        this._pop = now; this._html = result; this._shown = view;
      }
      this._actionKey = null;
      syncEscape(this);
      try { const bar = this.window?.title; if (bar && bar.textContent !== this.title) bar.textContent = this.title; } catch { /* courtesy */ }
      if (isPoppedOut(this)) try { const a = globalThis.game?.modules?.get('ashen-gate-manager')?.api?.appearance; if (look.isAppearanceContract(a?.contract)) a.applyTo?.(content); } catch { /* courtesy */ }
      look.applyLook(this.element);
    }
    _bindContent(content) {
      this._bound = content;
      content.addEventListener?.('change', ev => this._onChange(ev));
      content.addEventListener?.('input', ev => {
        if (ev.target?.matches?.('[data-npc-notes]')) this._onNotesInput(ev.target);
      });
      content.addEventListener?.('contextmenu', ev => this._onContextMenu(ev));
      content.addEventListener?.('click', ev => this._onOutsideClick(ev));
      content.addEventListener?.('dblclick', ev => { if (ev.target?.closest?.('[data-hp-bar]')) this._focusHp(ev); });
      content.addEventListener?.('keydown', ev => {
        if (ev.key === 'Enter' && ev.target?.matches?.('[data-npc-hp]')) { ev.preventDefault(); this.dispatch('npc-hp-apply', ev.target, ev); return; }
        if ((ev.key === 'Enter' || ev.key === ' ') && ev.target?.matches?.('[data-hp-bar]')) { this._focusHp(ev); return; }
        if (ev.key === 'Enter' && ev.target?.matches?.('[data-edit="npc-temp"]')) { ev.preventDefault(); ev.target.blur?.(); return; }
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key) && ev.target?.matches?.('.ag-segmented > [role="radio"]')) return;
      });
      content.addEventListener?.('submit', ev => ev.preventDefault());
    }
    /** Double-click or Enter on the HP bar puts the cursor in the adjust box. */
    _focusHp(event) {
      const input = this.element?.querySelector?.('[data-npc-hp]');
      if (!input) return null;
      event.preventDefault?.();
      input.focus?.();
      return input;
    }
    _onNotesInput(box) {
      this.notesDraft = box.value;
      const status = box.closest?.('form')?.querySelector?.('.ag-footer__status');
      if (!status) return;
      if (notesDirty(this)) { status.textContent = 'Unsaved changes'; status.dataset.agDirty = 'true'; }
      else { status.textContent = ''; delete status.dataset.agDirty; }
    }
    _toggleDisabled(disabled) {
      super._toggleDisabled?.(disabled);
      this.element?.querySelectorAll?.('[data-ag-always]').forEach(el => { el.disabled = false; });
    }
    async _onClickAction(event, target) { return this.dispatch(target.dataset.action, target, event); }
    async dispatch(action, target, event) {
      const handler = NPC_ACTIONS[action];
      if (!handler) return null;
      if (!primaryActivation(event, this._ctxAt)) return null;
      try { this._actionKey = target?.attributes ? fieldKey(target) : null; } catch { this._actionKey = null; }
      try { return report(await hostWindows(this, () => handler(this, target, event))); } catch (err) {
        console.error(`${MODULE_ID} | ${action}`, err);
        return report({ok: false, error: err?.message ?? String(err)});
      }
    }
    async _onChange(event) {
      const input = event.target?.closest?.('[data-edit]') ?? event.target, key = input?.dataset?.edit;
      if (!key || !NPC_EDITS[key]) return null;
      event.stopPropagation?.();
      try { return report(await NPC_EDITS[key](this, input)); } catch (err) { return report({ok: false, error: err?.message ?? String(err)}); }
    }
    /** Right-click: a stat marked data-config opens dnd5e's own settings; a list row opens its item sheet; the token facts open the token settings. */
    _onContextMenu(event) {
      this._ctxAt = Date.now();
      const cfg = event.target?.closest?.('[data-config]');
      if (cfg) { event.preventDefault(); event.stopPropagation(); return openConfig(this.document, cfg.dataset.config, cfg.dataset.configKey ?? null, this).then(report); }
      const tok = event.target?.closest?.('[data-token-config]');
      if (tok) { event.preventDefault(); event.stopPropagation(); return npc.openTokenConfig(this.document, this).then(report); }
      const row = event.target?.closest?.('li[data-item-id]');
      if (row && row.closest?.('.agch-body')) { event.preventDefault(); event.stopPropagation(); return items.openItemSheet(this.document, row.dataset.itemId, this).then(report); }
      return null;
    }
    _onOutsideClick(event) {
      if (!this.menu) return null;
      const t = event.target;
      if (t?.closest?.('.agch-menu, [data-action="more-menu"], [data-action="look-menu"]')) return null;
      this.menu = null;
      return this.render();
    }
    async close(options = {}) {
      if (options?.force !== true && !(await leaveNotes(this))) return this;
      return super.close?.(options);
    }
    _onClose(options) {
      releaseHosting(this); unbindEscape(this);
      this._scroll = {}; this._html = null; this._shown = null; this._pop = null; this._opener = null; this.menu = null; this.notesDraft = null; this.expanded = new Set();
      return super._onClose?.(options);
    }
    _onDetach(from, to) { unbindEscape(this); this._html = null; super._onDetach?.(from, to); this.render(); }
    _onAttach(from, to) { unbindEscape(this); this._html = null; super._onAttach?.(from, to); this.render(); }
  };
}
