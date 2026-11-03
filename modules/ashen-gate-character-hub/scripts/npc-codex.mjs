/**
 * Codex links on the NPC sheet (0.74.0), GM only. A creature is a Codex person when General Manager imported it from an NPC record:
 * flags['ashen-gate-manager'].source.definition has entity_type "NPC" and an id (else a source id that starts with NPC-).
 *
 * Two optional providers with the same calls (Codex 0.54.0 moved the NPC Codex from General Manager; contract ag-codex-people/1), tried in order,
 * both feature-detected, neither required: game.modules.get('ashen-gate-locations').api.people, then game.modules.get('ashen-gate-manager').api.codex:
 *   openPlayerView(npcId)                      opens the Codex at that person
 *   revealTo(npcId, {party: true, preset: 'basics'})   shows the party the basics
 * A missing or failing provider hides the buttons or reports a notice; it never breaks the sheet.
 */
import {btn} from './buttons.mjs';
import {confirmDialog} from './ag-dialogs.mjs';

const MANAGER = 'ashen-gate-manager', CODEX = 'ashen-gate-locations';
const refuse = error => ({ok: false, error});
const activeApi = id => { try { const m = globalThis.game?.modules?.get?.(id); return m?.active === false ? null : m?.api ?? null; } catch { return null; } };

/** The Codex id of this creature (e.g. NPC-…), or '' when it is not a Codex person. */
export function codexNpcId(actor) {
  const src = actor?.flags?.[MANAGER]?.source;
  const def = src?.definition;
  if (def && typeof def === 'object' && def.entity_type === 'NPC' && typeof def.id === 'string') return def.id;
  return typeof src?.sourceId === 'string' && src.sourceId.startsWith('NPC-') ? src.sourceId : '';
}
/** What the available providers can do: {open, reveal} as functions of the id, or null for each missing one. */
export function codexLinks() {
  const providers = [activeApi(CODEX)?.people, activeApi(MANAGER)?.codex];
  const open = providers.find(p => typeof p?.openPlayerView === 'function');
  const reveal = providers.find(p => typeof p?.revealTo === 'function');
  return {open: open ? id => open.openPlayerView(id) : null, reveal: reveal ? id => reveal.revealTo(id, {party: true, preset: 'basics'}) : null};
}
/** True when the GM should see the links for this creature. */
export function codexAvailable(actor, user = globalThis.game?.user) {
  if (user?.isGM !== true || !codexNpcId(actor)) return false;
  const l = codexLinks();
  return !!(l.open || l.reveal);
}
/** The two buttons, or ''. */
export function codexLinksHtml(actor) {
  if (!codexAvailable(actor)) return '';
  const l = codexLinks();
  return `<span class="agnpc-codex" role="group" aria-label="Codex">${l.open ? btn('npc-codex-open', 'Open in Codex', {kind: 'ghost', extra: 'ag-btn--sm', icon: 'fa-solid fa-address-book', always: true, title: 'Open this person in the Codex'}) : ''}${l.reveal ? btn('npc-codex-reveal', 'Reveal basics…', {kind: 'ghost', extra: 'ag-btn--sm', icon: 'fa-solid fa-eye', title: 'Show the party this person\'s name, role and appearance in the Codex'}) : ''}</span>`;
}
async function guarded(actor, pick, what) {
  const user = globalThis.game?.user;
  if (user?.isGM !== true) return refuse('Only a GM can use the Codex links.');
  const id = codexNpcId(actor);
  if (!id) return refuse(`${actor?.name ?? 'This creature'} isn't a Codex person.`);
  const fn = codexLinks()[pick];
  if (!fn) return refuse('Codex is not available.');
  try { return {ok: true, result: await fn(id)}; } catch (err) { return refuse(`Could not ${what}: ${err?.message ?? err}`); }
}
export const openInCodex = actor => guarded(actor, 'open', 'open the Codex');
/** Reveals the basics to the party after asking (players see it at once). `ask` is replaceable for tests. */
export async function revealBasics(actor, ask = confirmDialog) {
  if (globalThis.game?.user?.isGM !== true) return refuse('Only a GM can use the Codex links.');
  if (!codexNpcId(actor) || !codexLinks().reveal) return refuse('Codex is not available.');
  const yes = await ask(`The party sees ${actor.name}'s name, role and appearance in the Codex.`, {title: `Reveal ${actor.name}?`, yes: 'Reveal basics'});
  if (!yes) return {ok: true, result: null};
  return guarded(actor, 'reveal', 'reveal the basics');
}
