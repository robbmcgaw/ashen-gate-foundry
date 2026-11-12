/**
 * The Foundry side of the standard activities: what the Profession Ledger and dnd5e say about one character, and the actions on the
 * result step. Everything is read from `game` at call time and feature-detected, so Downtime works the same without the Ledger or the
 * spells compendium (the activity then takes free text, as before). Never throws for a partner's problem on the result step: each action
 * resolves {ok, message} in plain words. The rules (what fits, the DC, the default XP, which check) are in standard.mjs.
 */
import {fittingRecipes, maxCastLevel, learnableSpells, scrollFor, scrollUse, groupByLevel} from './standard.mjs';

export const LEDGER_ID = 'ashen-gate-profession-ledger';
/** The D&D 2024 (SRD 5.2) spells compendium that ships with dnd5e: the first id found wins. */
export const SPELL_PACK_IDS = Object.freeze(['dnd5e.spells24', 'dnd5e.spells2024']);
const MANAGER = 'ashen-gate-manager';
const errText = err => String(err?.message ?? err ?? 'Unknown problem.');

export function createSources({game = globalThis.game, env = globalThis} = {}) {
  const ledger = () => { const m = game?.modules?.get?.(LEDGER_ID); return m?.active === true && m.api ? m.api : null; };
  const actorOf = id => { const a = game?.actors?.get?.(id); if (!a) throw new Error('The character was not found.'); return a; };

  /**
   * Recipe facts through the Ledger's public recipeInfo (Ledger 0.51.0): [{id, name, professionId, profession, tier, effort, kind}], under the
   * Ledger's own visibility rules (playerView: what the character's player may see, so a draft or GM-only recipe never reaches a player).
   * null when the Ledger is older and has no recipeInfo: Downtime never reads another module's records itself.
   */
  function recipeInfo(actor, ids, opts) {
    const L = ledger();
    if (typeof L?.recipeInfo !== 'function') return null;
    const list = L.recipeInfo(actor, ids, opts);
    return Array.isArray(list) ? list.filter(r => r && typeof r.id === 'string').map(r => ({id: r.id, name: String(r.name ?? ''), professionId: r.professionId ?? null, tier: r.tier ?? null, effort: r.effort ?? null, kind: r.kind ?? 'craft'})) : [];
  }

  function spellPack() {
    for (const id of SPELL_PACK_IDS) { const p = game?.packs?.get?.(id); if (p) return p; }
    return [...(game?.packs ?? [])].find(p => p?.metadata?.packageName === 'dnd5e' && p.documentName === 'Item' && /spells.*(24|2024)/i.test(String(p.metadata?.name ?? ''))) ?? null;
  }
  /** Extension point: Ashen Gate custom spells (world spell Items Manager imported as a Spell source). There are none yet. */
  const customSpells = () => (game?.items?.contents ?? []).filter(i => i?.type === 'spell' && i.flags?.[MANAGER]?.source?.entityType === 'Spell')
    .map(i => ({uuid: i.uuid, name: i.name, level: Number(i.system?.level), identifier: i.system?.identifier ?? null}));
  async function allSpells() {
    const pack = spellPack();
    if (!pack) return null;
    const index = await pack.getIndex({fields: ['system.level', 'system.identifier']});
    const list = [...index].filter(e => !e.type || e.type === 'spell').map(e => ({uuid: e.uuid ?? `Compendium.${pack.collection}.Item.${e._id}`, name: e.name, level: Number(e.system?.level), identifier: e.system?.identifier ?? null}));
    return [...list, ...customSpells()];
  }
  /** The spell list of each class the character has, from dnd5e's spell lists registry: a Set of spell uuids and identifiers per class. null = no registry. */
  function classLists(actor) {
    const reg = env.dnd5e?.registry?.spellLists;
    if (typeof reg?.forType !== 'function') return null;
    return Object.keys(actor.classes ?? {}).map(id => { const l = reg.forType('class', id); return new Set([...(l?.uuids ?? []), ...(l?.identifiers ?? [])]); });
  }
  const ownedSpells = actor => [...(actor.items ?? [])].filter(i => i.type === 'spell').map(i => ({name: i.name, sourceUuid: i._stats?.compendiumSource ?? i.flags?.core?.sourceId ?? null, identifier: i.system?.identifier ?? null}));
  const castUuids = i => { const acts = i.system?.activities; const list = acts ? [...(acts.values?.() ?? acts)] : []; return list.filter(a => a?.type === 'cast' && a.spell?.uuid).map(a => a.spell.uuid); };
  const inventory = actor => [...(actor.items ?? [])].map(i => ({id: i.id, name: i.name, type: i.type, subtype: i.system?.type?.value ?? null, quantity: Number(i.system?.quantity ?? 1), castUuids: castUuids(i)}));

  /** What a character can pick for one standard activity kind. ctx: {cfg, period: {type, length}, run}. */
  async function options(kind, actorId, {cfg, period, run, playerView = false}) {
    const actor = actorOf(actorId), L = ledger();
    if (kind === 'crafting') {
      if (!L) return {kind, mode: 'free', note: 'The Profession Ledger is not active, so you describe what you are making.'};
      const info = recipeInfo(actor, null, {playerView: playerView === true});
      if (!info) return {kind, mode: 'free', note: 'Update the Profession Ledger to pick a known recipe here. For now you describe what you are making.'};
      const known = info.filter(r => r.kind !== 'activity');
      return {kind, mode: 'ledger', recipes: fittingRecipes(known, {cfg, period, run}), knownCount: known.length};
    }
    if (kind === 'research') {
      if (typeof L?.getProfessions !== 'function') return {kind, mode: 'free', note: 'The Profession Ledger is not active, so you describe what you look into.'};
      const professions = (L.getProfessions(actor) ?? []).map(p => ({professionId: p.professionId, name: p.name, xp: p.xp, tier: p.tier, level: p.level}));
      return {kind, mode: 'ledger', professions};
    }
    if (kind === 'scribing') {
      const spells = await allSpells();
      if (!spells) return {kind, mode: 'free', note: 'The D&D 2024 spells compendium was not found, so you name the spell and its level.'};
      const lists = classLists(actor);
      if (!lists) return {kind, mode: 'free', note: 'dnd5e\'s spell lists could not be read, so you name the spell and its level.'};
      const inv = inventory(actor);
      const list = learnableSpells({spells, lists, maxLevel: maxCastLevel(actor.system?.spells), owned: ownedSpells(actor), run, slotsPerLevel: cfg.scribing.slotsPerLevel})
        .map(s => ({...s, scrollId: scrollFor(inv, s)?.id ?? null}));
      return {kind, mode: 'compendium', spells: list, groups: groupByLevel(list).map(g => ({level: g.level, label: g.label}))};
    }
    return null;
  }

  // ---------- checks (on the roller's client) ----------
  const label = o => (o.kind === 'skill' ? env.CONFIG?.DND5E?.skills?.[o.key]?.label : env.dnd5e?.documents?.Trait?.keyLabel?.(o.key, {trait: 'tool'})) ?? o.key;
  function checkFor(request) {
    if (request.check?.kind === 'scribing') return {options: [{kind: 'skill', key: 'arc', label: label({kind: 'skill', key: 'arc'})}], selected: 0};
    // The Ledger's own choice for the profession (its public professionCheck, Ledger 0.50.0): never a copy of its settings.
    // A stored request carries inputs.professionId; a request view (what the window and the camp hand in) carries professionId.
    const L = ledger(), actor = game?.actors?.get?.(request.actorId), profId = request.inputs?.professionId ?? request.professionId;
    let plan = null;
    try { plan = typeof L?.professionCheck === 'function' && actor && profId ? L.professionCheck(actor, profId) : null; } catch { plan = null; }
    if (!plan?.options?.length) return {options: [], selected: 0};
    return {options: plan.options.map(o => ({kind: o.kind, key: o.key, label: label(o)})), selected: Number.isSafeInteger(plan.selected) ? plan.selected : 0};
  }
  /** Rolls through dnd5e with the DC as the target, so the chat card shows the roll and whether it succeeded. Resolves the total, or null when cancelled. */
  async function rollCheck(actorId, option, dc) {
    const actor = actorOf(actorId);
    let out;
    if (option.kind === 'skill' && typeof actor.rollSkill === 'function') out = await actor.rollSkill({skill: option.key, target: dc});
    else if (option.kind === 'tool' && typeof actor.rollToolCheck === 'function') out = await actor.rollToolCheck({tool: option.key, target: dc});
    else throw new Error('dnd5e cannot roll that check here.');
    const roll = Array.isArray(out) ? out[0] : out, total = Number(roll?.total);
    return Number.isFinite(total) ? Math.round(total) : null;
  }

  // ---------- result step (GM) ----------
  async function craft(actorId, recipeId) {
    try {
      const L = ledger();
      if (typeof L?.craft !== 'function') return {ok: false, message: 'The Profession Ledger is not active, so nothing was crafted.'};
      const res = await L.craft(actorOf(actorId), recipeId, {confirm: true});
      if (!res) return {ok: false, cancelled: true, message: 'Crafting was cancelled. Nothing was used.'};
      return {ok: res.ok !== false, message: String(res.message ?? 'Crafted.')};
    } catch (err) { return {ok: false, message: errText(err)}; }
  }
  /** Every recipe of a profession the GM may give (GM client; the Ledger lists all of them for the GM). null with an older Ledger. */
  const professionRecipes = (professionId, actorId) => {
    const list = recipeInfo(actorOf(actorId), null, {professionId});
    return list ? list.filter(r => r.professionId === professionId).sort((a, b) => a.name.localeCompare(b.name)) : null;
  };
  /** Gives the recipe through the Ledger's GM grantRecipe (Ledger 0.50.0): straight into the character's known recipes, no recipe Item. */
  async function giveRecipe(actorId, recipeId) {
    try {
      const L = ledger(), actor = actorOf(actorId);
      if (typeof L?.grantRecipe !== 'function') return {ok: false, message: 'Update the Profession Ledger (0.50.0 or later) to give recipes from Downtime.'};
      const res = await L.grantRecipe(actor, recipeId);
      if (res?.already) return {ok: false, message: String(res.message ?? 'Already known.')};
      return {ok: res?.ok !== false, message: String(res?.message ?? 'Given.')};
    } catch (err) { return {ok: false, message: errText(err)}; }
  }
  async function awardXp(actorId, professionId, amount) {
    try {
      const L = ledger();
      if (typeof L?.awardProfessionXP !== 'function') return {ok: false, message: 'The Profession Ledger is not active, so no XP was awarded.'};
      await L.awardProfessionXP(actorOf(actorId), professionId, amount);
      return {ok: true, message: `${amount} XP awarded.`};
    } catch (err) { return {ok: false, message: errText(err)}; }
  }
  async function addSpell(actorId, spellUuid) {
    try {
      const actor = actorOf(actorId), src = await (env.fromUuid ?? globalThis.fromUuid)?.(spellUuid);
      if (!src) return {ok: false, message: 'That spell could not be found any more.'};
      const data = src.toObject();
      delete data._id;
      data._stats = {...(data._stats ?? {}), compendiumSource: spellUuid};
      await actor.createEmbeddedDocuments('Item', [data]);
      return {ok: true, message: `${src.name} was added to ${actor.name}.`};
    } catch (err) { return {ok: false, message: errText(err)}; }
  }
  /** Whether the scroll a request names is still in the character's inventory (it can be used or sold between the plan and the result). */
  async function hasScroll(actorId, scrollId) {
    try {
      const actor = actorOf(actorId), item = actor.items?.get?.(scrollId);
      if (!item || !(Number(item.system?.quantity ?? 1) > 0)) return {ok: false, message: `The spell scroll is no longer in ${actor.name}'s inventory, so the spell was not added.`};
      return {ok: true, message: ''};
    } catch (err) { return {ok: false, message: errText(err)}; }
  }
  async function useScroll(actorId, scrollId) {
    try {
      const actor = actorOf(actorId), item = actor.items?.get?.(scrollId);
      if (!item) return {ok: false, message: 'The scroll is no longer in the inventory.'};
      const step = scrollUse({id: item.id, quantity: Number(item.system?.quantity ?? 1)});
      if (step.update) await actor.updateEmbeddedDocuments('Item', [step.update]); else await actor.deleteEmbeddedDocuments('Item', [step.delete]);
      return {ok: true, message: `${item.name} was used up.`};
    } catch (err) { return {ok: false, message: errText(err)}; }
  }

  return {options, checkFor, rollCheck, craft, professionRecipes, giveRecipe, awardXp, addSpell, hasScroll, useScroll, ledgerActive: () => ledger() !== null};
}
