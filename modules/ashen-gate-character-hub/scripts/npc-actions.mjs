/**
 * NPC sheet actions (0.74.0). Each one checks who is asking again at the click (hiding a button is only a courtesy) and resolves to {ok, result | error}.
 * Owners (a follower given to a player) may change hit points, use and recharge features; everything about the boss band (Legendary Resistance and Actions,
 * the lair) and the GM notes is GM-only and refused for anyone else here, in the data layer.
 */
import {MODULE_ID, num} from './constants.mjs';
import {canEdit, adjustHp, setHp} from './actions.mjs';
import {parseHpInput, NOTES_FLAG, NOTES_MAX} from './npc-data.mjs';
import {renderBeside} from './popout.mjs';

const refuse = error => ({ok: false, error});
const done = (result = null) => ({ok: true, result});
const isGM = () => globalThis.game?.user?.isGM === true;
const gmOnly = what => refuse(`Only a GM can ${what}.`);
const notOwner = actor => refuse(`You don't own ${actor?.name ?? 'this creature'}, so you can't change it.`);

async function run(what, fn) {
  try { return done(await fn()); } catch (err) {
    console.error(`${MODULE_ID} | npc`, what, err);
    return refuse(`Could not ${what}: ${err?.message ?? err}`);
  }
}

// ---------- Hit points ----------

/** The HP adjust box: -N damage, +N healing, N sets hit points (never above the maximum). */
export async function applyHpText(actor, raw) {
  if (!canEdit(actor)) return notOwner(actor);
  const p = parseHpInput(raw);
  if (!p.ok) return p;
  if (p.kind === 'damage') return adjustHp(actor, -p.amount);
  if (p.kind === 'heal') return adjustHp(actor, p.amount);
  const hp = actor.system?.attributes?.hp ?? {}, max = num(hp.effectiveMax, num(hp.max) + num(hp.tempmax));
  return setHp(actor, 'value', max > 0 ? Math.min(p.amount, max) : p.amount);
}
export const setTempHp = (actor, raw) => setHp(actor, 'temp', raw);

// ---------- Boss band (GM) ----------

const res = (actor, key) => actor?.system?.resources?.[key] ?? {};
/** Spends (n > 0) or restores (n < 0) Legendary Resistance. dnd5e keeps `spent`; the remaining count is derived from it. */
export async function changeLegres(actor, n) {
  if (!isGM()) return gmOnly('change Legendary Resistance');
  const r = res(actor, 'legres'), max = num(r.max), spent = num(r.spent), delta = Math.trunc(num(n));
  if (!max) return refuse(`${actor.name} has no Legendary Resistance.`);
  if (delta > 0 && spent + delta > max) return refuse('No Legendary Resistance left.');
  if (delta < 0 && spent + delta < 0) return refuse('Legendary Resistance is already full.');
  return run('change Legendary Resistance', () => actor.update({'system.resources.legres.spent': spent + delta}));
}
/** Spends N legendary actions (the cost of one action). */
export async function spendLegact(actor, n) {
  if (!isGM()) return gmOnly('spend legendary actions');
  const r = res(actor, 'legact'), max = num(r.max), spent = num(r.spent), cost = Math.max(1, Math.trunc(num(n, 1)));
  if (!max) return refuse(`${actor.name} has no legendary actions.`);
  if (spent + cost > max) return refuse(`Only ${Math.max(0, max - spent)} legendary action${max - spent === 1 ? '' : 's'} left.`);
  return run('spend legendary actions', () => actor.update({'system.resources.legact.spent': spent + cost}));
}
/** Refresh at the start of the creature's turn: all legendary actions back. */
export async function refreshLegact(actor) {
  if (!isGM()) return gmOnly('refresh legendary actions');
  if (!num(res(actor, 'legact').max)) return refuse(`${actor.name} has no legendary actions.`);
  return run('refresh legendary actions', () => actor.update({'system.resources.legact.spent': 0}));
}
/** Sets how many legendary action points it has this turn (1, 2 or 3) and refreshes them. Writes dnd5e's stored max; nothing is automated. */
export async function setLegactPoints(actor, n) {
  if (!isGM()) return gmOnly('set legendary action points');
  const v = Math.trunc(num(n, NaN));
  if (!Number.isFinite(v) || v < 1 || v > 9) return refuse('Pick 1 to 9 legendary action points.');
  return run('set legendary action points', () => actor.update({'system.resources.legact.max': v, 'system.resources.legact.spent': 0}));
}
const LAIR_FIELDS = new Set(['inside', 'value']);
/** `inside` = In its lair (dnd5e "Inside Lair"); `value` = Has a lair (dnd5e "Has Lair"). */
export async function setLair(actor, field, on) {
  if (!isGM()) return gmOnly('change the lair');
  if (!LAIR_FIELDS.has(field)) return refuse(`Unknown lair field ${field}.`);
  return run('change the lair', () => actor.update({[`system.resources.lair.${field}`]: on === true}));
}

// ---------- Recharge ----------

function ownItem(actor, id) {
  if (!canEdit(actor)) return {error: notOwner(actor)};
  const item = actor?.items?.get?.(id);
  return item ? {item} : {error: refuse('That feature is no longer on this creature.')};
}
/** Rolls dnd5e's recharge test (1d6 against the feature's recharge range). Already charged: nothing to roll. */
export async function rollRecharge(actor, id) {
  const {item, error} = ownItem(actor, id); if (error) return error;
  const uses = item.system?.uses;
  if (!(uses?.recovery ?? []).some?.(r => r?.period === 'recharge')) return refuse(`${item.name} doesn't recharge.`);
  if (!num(uses.spent)) return refuse(`${item.name} is already charged.`);
  const roll = uses.rollRecharge ?? item.rollRecharge;
  if (typeof roll !== 'function') return refuse('This version of dnd5e has no recharge roll for that. Open the item.');
  return run(`roll recharge for ${item.name}`, () => roll.call(typeof uses.rollRecharge === 'function' ? uses : item));
}
/** Sets a recharge feature charged (spent 0) or spent (spent = max) without rolling. */
export async function setCharged(actor, id, charged) {
  const {item, error} = ownItem(actor, id); if (error) return error;
  const uses = item.system?.uses;
  if (!(uses?.recovery ?? []).some?.(r => r?.period === 'recharge')) return refuse(`${item.name} doesn't recharge.`);
  const max = Math.max(1, num(uses.max, 1));
  return run(`change ${item.name}`, () => item.update({'system.uses.spent': charged === true ? 0 : max}));
}

// ---------- GM notes ----------

export function readNotes(actor, user = globalThis.game?.user) {
  if (user?.isGM !== true) return '';
  const v = actor?.flags?.[MODULE_ID]?.[NOTES_FLAG];
  return typeof v === 'string' ? v : '';
}
/** Saves the GM notes (a module flag on the Actor; plain text). */
export async function saveNotes(actor, text) {
  if (!isGM()) return gmOnly('write GM notes');
  const value = String(text ?? '').replace(/\r\n?/g, '\n');
  if (value.length > NOTES_MAX) return refuse(`GM notes can be ${NOTES_MAX.toLocaleString('en-US')} characters at most.`);
  return run('save the GM notes', () => actor.update({[`flags.${MODULE_ID}.${NOTES_FLAG}`]: value}));
}

// ---------- Windows ----------

/** dnd5e's own NPC sheet class (the standard sheet for this creature). */
export const nativeNpcSheetClass = () => globalThis.dnd5e?.applications?.actor?.NPCActorSheet ?? null;
export async function openNativeNpcSheet(actor) {
  const Cls = nativeNpcSheetClass();
  if (!Cls) return refuse('The dnd5e NPC sheet was not found (is the dnd5e system active?).');
  if (!isGM() && !actor?.testUserPermission?.(globalThis.game?.user, 'LIMITED')) return refuse(`You can't view ${actor?.name ?? 'this creature'}.`);
  return run('open the native sheet', async () => {
    let app = null;
    for (const a of globalThis.foundry?.applications?.instances?.values?.() ?? []) if (a instanceof Cls && a.document === actor) app = a;
    app ??= new Cls({document: actor});
    await app.render({force: true});
    app.bringToFront?.();
    return app;
  });
}
/** The prototype token's settings (right-click on the token facts, or the button). */
export async function openTokenConfig(actor, sheet = null) {
  if (!canEdit(actor)) return notOwner(actor);
  const token = actor?.token ?? actor?.prototypeToken, tsheet = token?.sheet;
  if (!tsheet) return refuse('This creature has no token settings to open.');
  return run('open the token settings', () => renderBeside(sheet, tsheet));
}
