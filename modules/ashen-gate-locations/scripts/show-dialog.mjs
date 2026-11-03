/**
 * 0.55.0 "Show to Players" window for Things and People: who gets the card opened on their screen. One select (everyone, or the chosen players/characters)
 * and a tick list. Pure helpers plus one wrapper around the kit's form dialog; nothing here sends anything.
 */
import {formDialog} from './ag-dialogs.mjs';

const label = p => `${p.name}${p.character ? ` (${p.character})` : ''}${p.active === false ? ' (offline)' : ''}`;
/**
 * kind 'thing': options Everyone who can see it / Chosen players, ticks = players [{id, name, character?, active}].
 * kind 'person': options Whole party / Chosen characters, ticks = characters [{id, name, owners?, present?}].
 * Resolves {mode: 'everyone' | 'selected' (things) or 'party' | 'characters' (people), ids: [..]} or null when cancelled or nothing is chosen where it must be.
 */
export async function askShowTo({kind = 'thing', name = 'this', players = [], characters = [], warn = null} = {}) {
  const thing = kind === 'thing';
  const ticks = thing ? players.map(p => ({value: p.id, label: label(p), checked: false}))
    : characters.map(c => ({value: c.id, label: `${c.name}${c.owners?.length ? ` (${c.owners.join(', ')})` : ''}${c.present === false ? ' (offline)' : ''}`, checked: false}));
  const r = await formDialog(`Show ${name} to players`, [
    {name: 'mode', label: 'Show to', type: 'select', value: thing ? 'everyone' : 'party',
      options: thing ? [{value: 'everyone', label: 'Everyone who can see it'}, {value: 'selected', label: 'Chosen players'}]
        : [{value: 'party', label: 'Whole party'}, {value: 'characters', label: 'Chosen characters'}],
      hint: thing ? "Opens this Thing in the Codex window of each connected player who can see it. A player who isn't connected sees it next time they open the Codex."
        : "Reveals the basics (name, portrait and the public details) to the party or the chosen characters, then opens this person in their Codex window. GM-only details are never shared. A player who isn't connected sees it next time they open the Codex."},
    {name: 'ids', label: thing ? 'Chosen players' : 'Chosen characters', type: 'checklist', options: ticks,
      hint: ticks.length ? `Used when ${thing ? 'Chosen players' : 'Chosen characters'} is picked. Tick one for a single ${thing ? 'player' : 'character'}.` : `There are no ${thing ? 'player accounts' : 'player characters'} yet.`}
  ], {ok: 'Show to Players'});
  if (!r) return null;
  const chosen = thing ? r.mode === 'selected' : r.mode === 'characters';
  const ids = chosen ? (Array.isArray(r.ids) ? r.ids : []) : [];
  if (chosen && !ids.length) { warn?.(thing ? 'Tick at least one player, or choose Everyone who can see it.' : 'Tick at least one character, or choose Whole party.'); return null; }
  return {mode: thing ? (chosen ? 'selected' : 'everyone') : (chosen ? 'characters' : 'party'), ids};
}

/** What to tell the GM after a show: "Shown to 2 players." plus who was not reached and why. */
export function showSummary(r, noun = 'player') {
  const n = r?.sent ?? 0, bits = [];
  const count = (list, text) => { const k = list?.length ?? 0; if (k) bits.push(`${k} ${text}`); };
  count(r?.offline, 'offline (they see it when they next open the Codex)');
  count(r?.outside, "can't see it (not in its audience)");
  count(r?.blocked, 'have this tab turned off');
  const head = n ? `Shown to ${n} ${noun}${n === 1 ? '' : 's'}.` : `No ${noun}s were reached.`;
  return bits.length ? `${head} Not reached: ${bits.join('; ')}.` : head;
}
