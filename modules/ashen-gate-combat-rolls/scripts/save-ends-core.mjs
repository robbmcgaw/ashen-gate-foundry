/* ---- 0.5.0 Save-ends prompts and automatic-failure notices: the rules half. ----
   Pure: no Foundry or dnd5e globals. Uses the shared rules (ag-rules-*.mjs, unedited): saveEndsFor / saveEndsProblems (invalid data is ignored and reported, never
   repaired), effectDue (never on the turn an effect was applied), saveOutcome and autoFailSave. */
import {effectDue, saveOutcome, autoFailSave} from './ag-rules-conditions.mjs';
import {saveEndsFor, saveEndsProblems, CONTRACT_NAMESPACE} from './ag-rules-contracts.mjs';

/** World setting key: skip the "Automatically fails" question (default off). */
export const FAIL_AUTO = 'failAutomatically';
/** Socket request: a player's successful save-ends roll, naming ids only (the save's chat message and the effect). */
export const END_REQUEST = 'end-save-effect';

const cap = s => String(s ?? '').replace(/^./, c => c.toUpperCase());
export const ABILITY_NAMES = Object.freeze({str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma'});

/** The id of the Item's effect an applied effect was copied from (`_stats.duplicateSource`), else the effect's own id (dnd5e keeps the id when it copies). */
export function sourceEffectId(effect) {
  const dup = effect?._stats?.duplicateSource;
  const m = typeof dup === 'string' ? /ActiveEffect\.([^.]+)$/.exec(dup) : null;
  return m ? m[1] : (effect?.id ?? effect?._id ?? '');
}

/**
 * The end-of-turn save prompts due when `endedActorId`'s turn ends. `effects` are plain snapshots of the effects on one creature:
 * [{id, name, statuses, item (snapshot with flags and effects, no getFlag), sourceEffect, start: {round, actingId}|null}]. `bearerId` is the creature carrying them and
 * `bearerState` 'up' when it can act. Returns {prompts: [{effectId, name, ability, dc, text}], problems: [text]}: effects whose data is invalid are listed in problems and skipped.
 */
export function savePrompts({effects, endedActorId, bearerId, round, bearerState = 'up'}) {
  const prompts = [], problems = [];
  for (const e of effects ?? []) {
    const flag = e.item?.flags?.[CONTRACT_NAMESPACE]?.saveEnds;
    if (flag === undefined || flag === null) continue;
    const entry = saveEndsFor(e.item, e.sourceEffect);
    if (!entry) { const p = saveEndsProblems(e.item)[0]; if (p) problems.push(`${e.name}: ${p}`); continue; }
    const fx = {edge: null, rounds: null, round: e.start?.round ?? null, actingId: e.start?.actingId ?? null, sourceId: null, sourceName: '', statuses: e.statuses ?? [], saveEnds: {ability: entry.ability, dc: entry.dc}};
    const due = effectDue({fx, event: 'turnEnd', actorId: endedActorId, bearerId, round, bearerState});
    if (due?.save) prompts.push({effectId: e.id, name: e.name, ability: due.save.ability, dc: due.save.dc, text: promptText(due.save.ability, due.save.dc, e.name)});
  }
  return {prompts, problems};
}
export const promptText = (ability, dc, name) => `Roll ${ABILITY_NAMES[ability] ?? ability} save DC ${dc} to end ${name}?`;
/** Who sees the prompt on this client: the GM for a creature no active player owns, otherwise its owners. Never both. */
export const promptHere = ({isGM, isOwner, activeNonGmOwner}) => isOwner === true && (isGM ? !activeNonGmOwner : true);

/** Did the end-of-turn save succeed? `rolled` is the total, or null when no roll happened (an automatic failure or a refused roll: a failure). */
export function endSaveResult({total, dc, statuses, ability}) {
  const auto = autoFailSave({statuses: [...(statuses ?? [])]}, ability);
  return saveOutcome({total: total ?? -Infinity, dc, auto: auto ?? (total === null || total === undefined ? 'no roll' : null)});
}

/**
 * The GM client's check of a player's "my save ended it" request {messageId, effectUuid}: the save message was rolled by the requester for the effect's bearer, the
 * ability and DC are the Item's valid save-ends entry (never the request's), the roll made the DC, and the creature does not fail that save automatically.
 * deps: {getMessage(id), resolveEffect(uuid) -> {effect, item, sourceEffect, bearer, statuses}}. Returns {effect, entry}.
 */
export async function verifyEndRequest(msg, user, deps) {
  const id = typeof msg?.messageId === 'string' ? msg.messageId : '', uuid = typeof msg?.effectUuid === 'string' ? msg.effectUuid : '';
  if (!id || !uuid) throw Error('Malformed request.');
  const message = await deps.getMessage(id);
  if (!message) throw Error('That saving throw was not found.');
  if (user?.isGM !== true && (message.author?.id ?? message.user?.id) !== user?.id) throw Error('That saving throw was not rolled by the requester.');
  if (message.type !== 'save' || !(message.rolls?.length)) throw Error('That message is not a saving throw.');
  const found = await deps.resolveEffect(uuid);
  if (!found?.effect) throw Error('The effect was not found.');
  const entry = saveEndsFor(found.item, found.sourceEffect);
  if (!entry) throw Error('That effect has no valid save-ends data.');
  if ((message.system?.ability ?? '') !== entry.ability) throw Error(`That was not a ${ABILITY_NAMES[entry.ability]} saving throw.`);
  if (message.speaker?.actor && found.bearerId && message.speaker.actor !== found.bearerId) throw Error('That saving throw was rolled by another creature.');
  const r = endSaveResult({total: message.rolls[0].total, dc: entry.dc, statuses: found.statuses, ability: entry.ability});
  if (!r.success) throw Error('That saving throw did not meet the DC.');
  return {effect: found.effect, entry};
}

/* ---------- automatic failure ---------- */
const STATUS_NAMES = {paralyzed: 'Paralyzed', stunned: 'Stunned', unconscious: 'Unconscious', petrified: 'Petrified'};
/** The notice for a Strength or Dexterity save by a creature with these statuses: {status, text} or null. Death saves and other abilities never get one. */
export function autoFailNotice({statuses, ability, saveType = 'ability'}) {
  if (saveType === 'death') return null;
  const status = autoFailSave({statuses: [...(statuses ?? [])]}, ability);
  return status ? {status, text: `Automatically fails (${STATUS_NAMES[status] ?? cap(status)})`} : null;
}
/** What to do when the notice applies: 'ask' (the default) or 'fail' (the GM turned on Fail automatically without asking). The roll is never dropped without a chat line. */
export const autoFailMode = fail => (fail === true ? 'fail' : 'ask');
/** The chat card's text for an automatic failure. */
export const autoFailLine = (name, ability, status) => `${name} automatically fails the ${ABILITY_NAMES[ability] ?? ability} saving throw (${STATUS_NAMES[status] ?? cap(status)}).`;
