/**
 * What the Camp view shows, worked out from the model the window already uses (model.mjs). Pure: no Foundry globals, no DOM.
 * Nothing here is stored: it is a view of the period, the viewer's characters, their requests and the places in config.camp.places.
 *
 * input: {model, cfg, drafts, ui: {pick: {actorId, n}|null}}
 */
import {resolvePlaces} from './camp-places.mjs';
import {draftsOf} from './plan.mjs';
import {countLabel} from './rules.mjs';

const cap = s => `${s[0].toUpperCase()}${s.slice(1)}`;

/** One chip per day for one character: what holds that day and how it stands, in words. */
export function chipsFor(character, drafts, {gm, unit}) {
  const mine = draftsOf(character, drafts);
  return character.slots.map(s => {
    const base = {n: s.n, actorId: character.actorId, dayLabel: `${cap(unit)} ${s.n}`};
    const draft = mine.find(d => s.n >= d.start && s.n < d.start + d.span);
    if (s.request) {
      const r = s.request;
      return {...base, key: r.resultReady ? 'done' : r.status, name: r.name, status: r.statusLabel, requestId: r.id};
    }
    if (draft) return {...base, key: 'draft', name: draft.name, status: 'Planned, not sent'};
    return {...base, key: 'free', name: '', status: gm ? 'Free' : 'Free. Choose where'};
  });
}

/** Days planned: those held by a live request or a planned entry, over all the days the viewer's characters have. */
export function planned(characters, drafts) {
  let used = 0, total = 0;
  for (const ch of characters) {
    const mine = draftsOf(ch, drafts), covered = new Set(mine.flatMap(d => Array.from({length: d.span}, (_, i) => d.start + i)));
    total += ch.total;
    used += ch.slots.filter(s => s.request || covered.has(s.n)).length;
  }
  return {used, total};
}

/** The words under a place's name. A player sees their own characters' state; the GM sees what waits on them. */
export function placeStatus(activityId, {model, drafts}) {
  if (model.role === 'gm') {
    const pending = model.queue.filter(r => r.activityId === activityId && r.status === 'pending').length;
    const toResolve = model.queue.filter(r => r.activityId === activityId && r.status === 'approved').length;
    return pending ? `${pending} waiting` : toResolve ? `${toResolve} to resolve` : 'Nothing waiting';
  }
  const reqs = model.characters.flatMap(c => c.requests).filter(r => r.activityId === activityId && (r.status === 'pending' || r.status === 'approved' || r.status === 'resolved'));
  const planned = drafts.filter(d => d.activityId === activityId);
  if (reqs.some(r => r.resultReady)) return 'Result ready';
  if (reqs.some(r => r.status === 'pending')) return 'Waiting for GM';
  if (reqs.length) return 'Approved';
  if (planned.length) return 'Planned, not sent';
  return 'Free to plan';
}

export function campView({model, cfg, drafts = []}) {
  const gm = model.role === 'gm', period = model.period;
  const camp = cfg.camp;
  const offered = period ? model.offered : [];
  const places = resolvePlaces(offered, camp.places).map(p => ({...p, status: placeStatus(p.id, {model, drafts})}));
  const chars = period ? model.characters.map(ch => {
    const p = planned([ch], drafts);
    return {actorId: ch.actorId, name: ch.name, status: ch.status, chips: chipsFor(ch, drafts, {gm, unit: model.unit}),
      summary: `${p.used} of ${p.total} ${p.total === 1 ? model.unit : `${model.unit}s`} ${gm ? 'taken' : 'planned'} · ${ch.statusWord ?? ch.status}`};
  }) : [];
  const plan = planned(period ? model.characters : [], drafts);
  const waiting = gm ? model.queue.filter(r => r.status === 'pending').length : 0;
  const state = !period ? 'quiet' : (!gm && !model.characters.length) ? 'no-character' : 'ready';
  return {
    role: model.role, gm, unit: model.unit, state, period, surface: camp.surface, image: camp.image, focal: {x: camp.focalX, y: camp.focalY},
    places, characters: chars, planned: plan, waiting, party: model.party ?? [], gathered: !period && model.lobby?.campOpen === true, draftCount: drafts.length, campOpen: period?.campOpen === true, lobbyOpen: model.lobby?.campOpen === true, unreleased: gm ? model.unreleased : 0, toResolve: gm ? model.queue.filter(r => r.status === 'approved').length : 0,
    plannedText: `${plan.used} of ${plan.total} ${plan.total === 1 ? model.unit : `${model.unit}s`} planned`,
    waitingText: `${waiting} ${waiting === 1 ? 'request is' : 'requests are'} waiting for you`,
    periodBadge: period ? `${period.typeLabel} · ${period.lengthLabel}` : '',
    countLabel,
  };
}
