/**
 * GM gold awards (moved here from Ashen Gate | Utilities 0.50.x with their behaviour unchanged): one update per character to its
 * dnd5e `system.currency.<coin>`, a chat card, and an entry in the stash history with Undo. GM only, in the data layer.
 */
import {ID, COINS, COIN_LABELS, ELECTRUM_OFF, isLevelBackup, readCoin, coinChoices} from './core.mjs';
import {planGoldAward, goldAwardEntry, planGoldUndo, applyGoldUndo, goldCardHTML, entryCoin} from './stash-core.mjs';
import {isGM, targetActor} from './state.mjs';
import {electrumOn} from './electrum.mjs';
import {queueHistory, rawStashHistory, appendStashEntry} from './stash.mjs';
import {formDialog, confirmDialog} from './ag-dialogs.mjs';

const allCharacters = () => [...game.actors].filter(a => a.type === 'character' && !isLevelBackup(a)).sort((a, b) => a.name.localeCompare(b.name));
/** dnd5e Primary Party members if one is set, otherwise characters owned by connected players. */
export function goldDefaults() {
  let party = null;
  try { party = game.actors?.party ?? null; } catch { party = null; }
  if (!party) { try { party = game.settings.get('dnd5e', 'primaryParty')?.actor ?? null; } catch { party = null; } }
  const members = [...(party?.system?.members ?? [])].map(m => m?.actor ?? m).filter(a => a?.id && game.actors.get(a.id) && !isLevelBackup(game.actors.get(a.id)));
  if (members.length) return {source: 'party', partyName: party.name ?? 'Primary Party', actorIds: [...new Set(members.map(a => a.id))]};
  const players = [...game.users].filter(u => u.active && !u.isGM);
  return {source: 'players', partyName: null, actorIds: allCharacters().filter(a => players.some(u => a.testUserPermission?.(u, 'OWNER'))).map(a => a.id)};
}
const gmWhisper = () => [...game.users].filter(u => u.isGM).map(u => u.id);
function coinOrThrow(actor, coin = 'gp') {
  const held = readCoin(actor, coin);
  if (held === null) throw Error(`${actor.name} has no dnd5e ${coin === 'gp' ? 'gold' : COIN_LABELS[coin].toLowerCase()} (system.currency.${coin}); the Party Fund cannot award ${coin === 'gp' ? 'gold' : 'coins'} here.`);
  return held;
}
/** API: award gold. mode 'each' (default) or 'split' (whole coins; any remainder is not handed out). */
export async function awardGold({amount, mode = 'each', actorIds, reason = '', public: isPublic = false, coin = 'gp'} = {}) {
  if (coin === 'ep' && !electrumOn()) throw Error(ELECTRUM_OFF);
  if (!isGM()) throw Error('GM only.');
  return queueHistory(async () => {
    const actors = [...new Set(actorIds ?? [])].map(id => { const a = targetActor(id); if (!a) throw Error(`Character ${id} was not found.`); return a; });
    const plan = planGoldAward({amount, mode, coin, recipients: actors.map(a => ({id: a.id, name: a.name, held: coinOrThrow(a, coin)}))});
    const paid = [], failed = [];
    for (const r of plan.recipients) {
      try { await game.actors.get(r.actorId).update({[`system.currency.${plan.coin}`]: r.after}); paid.push(r); }
      catch (e) { failed.push({actorName: r.actorName, reason: e?.message ?? String(e)}); }
    }
    if (!paid.length) throw Error(`No gold was awarded: ${failed.map(f => `${f.actorName}: ${f.reason}`).join('; ')}`);
    const entry = goldAwardEntry({id: crypto.randomUUID(), plan: {...plan, recipients: paid}, reason, isPublic, user: game.user, worldTime: game.time?.worldTime ?? null, realTime: Date.now()});
    await appendStashEntry(entry);
    try { await ChatMessage.create({content: goldCardHTML(entry), whisper: isPublic ? [] : gmWhisper(), speaker: ChatMessage.getSpeaker?.() ?? {}}); }
    catch (e) { console.warn(`[${ID}] Could not post the gold award card`, e); ui.notifications?.warn?.(`Gold was awarded but the chat card failed (${e?.message ?? e}). See the History.`); }
    return {entry: structuredClone(entry), failed};
  });
}
/** API: undo a gold award from the history. Reverses only characters that still hold the awarded coins; never twice. */
export async function undoGoldAward(entryId) {
  if (!isGM()) throw Error('GM only.');
  return queueHistory(async () => {
    const entry = rawStashHistory().find(h => h?.id === entryId);
    if (!entry) throw Error('That gold award is no longer in the history.');
    const coin = entryCoin(entry), results = planGoldUndo(entry, id => { const a = game.actors.get(id); return a ? readCoin(a, coin) : undefined; });
    for (const r of results.filter(x => x.ok)) {
      try { await game.actors.get(r.actorId).update({[`system.currency.${coin}`]: r.next}); }
      catch (e) { r.ok = false; r.reason = `${r.actorName}: ${e?.message ?? e}`; }
    }
    const next = applyGoldUndo(entry, results, {user: game.user, realTime: Date.now()});
    await game.settings.set(ID, 'stashHistory', rawStashHistory().map(h => h?.id === entryId ? next : h));
    return results.map(r => ({actorId: r.actorId, actorName: r.actorName, ok: r.ok, reason: r.reason, removed: r.ok ? r.added : 0, coin}));
  });
}
/** GM dialog: form, then a labelled confirmation that shows each share and any remainder. */
export async function awardGoldDialog() {
  if (!isGM()) throw Error('GM only.');
  const def = goldDefaults(), ids = new Set(def.actorIds);
  const pool = [...new Map([...allCharacters(), ...def.actorIds.map(id => game.actors.get(id))].filter(Boolean).map(a => [a.id, a])).values()].sort((a, b) => a.name.localeCompare(b.name));
  if (!pool.length) throw Error('There are no characters to award gold to.');
  const form = await formDialog('Award Gold', [
    {name: 'amount', label: 'Amount', type: 'number', value: ''},
    {name: 'coin', label: 'Coin', type: 'select', value: 'gp', options: coinChoices(electrumOn()).map(c => ({value: c, label: `${COIN_LABELS[c]} (${c})`}))},
    {name: 'mode', label: 'How', type: 'select', value: 'each', options: [{value: 'each', label: 'Each character gets this amount'}, {value: 'split', label: 'Split this amount evenly'}], hint: 'Split pays whole coins only; any remainder is not handed out (it stays with you) and is shown before you confirm.'},
    {name: 'reason', label: 'Reason (optional)', type: 'text', value: ''},
    {name: 'recipients', label: 'Characters', type: 'checklist', options: pool.map(a => ({value: a.id, label: a.name, checked: ids.has(a.id)})), hint: def.source === 'party' ? `Ticked: members of ${def.partyName}.` : 'Ticked: characters owned by connected players (no dnd5e Primary Party is set).'},
    {name: 'public', label: 'Also show the chat card to players', type: 'checkbox', value: '1'}
  ], {ok: 'Review Award'});
  if (!form) return null;
  const actorIds = [].concat(form.recipients ?? []), isPublic = [].concat(form.public ?? []).length > 0, amount = Number(form.amount), mode = form.mode === 'split' ? 'split' : 'each', coin = COINS.includes(form.coin) ? form.coin : 'gp';
  const plan = planGoldAward({amount, mode, coin, electrum: electrumOn(), recipients: actorIds.map(id => { const a = game.actors.get(id); return {id, name: a?.name ?? id, held: a ? coinOrThrow(a, coin) : NaN}; })});
  const lines = [mode === 'split' ? `Split ${plan.amount} ${coin} evenly: ${plan.share} ${coin} each.` : `${plan.share} ${coin} to each character.`, ...plan.recipients.map(r => `${r.actorName}: ${r.before} → ${r.after} ${coin}`)];
  if (plan.remainder) lines.push(`${plan.remainder} ${coin} left over will NOT be handed out; it stays with you.`);
  lines.push(isPublic ? 'The chat card will be public.' : 'The chat card will be whispered to the GM only.');
  if (!await confirmDialog(lines.join('\n'), {title: 'Award gold?', yes: `Award ${plan.total} ${coin}`})) return null;
  const out = await awardGold({amount, mode, actorIds, reason: form.reason ?? '', public: isPublic, coin});
  ui.notifications?.info(`Awarded ${out.entry.recipients.reduce((n, r) => n + r.added, 0)} ${coin}.${out.failed.length ? ` Not paid: ${out.failed.map(f => `${f.actorName} (${f.reason})`).join(', ')}.` : ''}`);
  return out;
}
