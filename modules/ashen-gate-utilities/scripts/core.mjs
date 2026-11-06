/** Ashen Gate | Utilities 0.2.0-alpha pure session rules. No Foundry globals. */
import {statusSource, dedupeConditionRows, nearDuplicateRows} from './condition-kinds.mjs';
export const ID = 'ashen-gate-utilities';
export const VERSION = '0.50.1';
/** The Party Stash character Actor's default name (0.34.0; was the legacy name). The Actor is found by its flag, never by name. */
export const DEFAULT_STASH_NAME = 'Party', LEGACY_STASH_NAME = 'Ashen Gate | Party Stash';
export const SKILL_IDS = Object.freeze(['acr','ani','arc','ath','dec','his','ins','itm','inv','med','nat','prc','prf','per','rel','slt','ste','sur']);
export const ABILITY_IDS = Object.freeze(['str','dex','con','int','wis','cha']);
export const MAX_PARTICIPANTS = 24;
export const MAX_CONTRIBUTIONS = 5;
export const MAX_HISTORY = 30;
export const escapeHTML = x => String(x ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const unique = items => [...new Set(items)];
export const finished = slot => slot.status === 'accepted' || slot.status === 'skipped';
export function createSession({id,kind='group',name,actors,skills,rollsPerActor=1,dc=null,visibility='public',successText='',failureText='',createdBy,createdAt=Date.now()}) {
  if(!['group','request'].includes(kind))throw Error('Unknown interaction type.');
  const actorIds=unique(actors??[]).filter(s=>typeof s==='string'&&s.length>0);
  const allowed=unique(skills??[]).filter(s=>SKILL_IDS.includes(s)||ABILITY_IDS.includes(s));
  if(actorIds.length<1||actorIds.length>MAX_PARTICIPANTS)throw Error('Choose 1 to 24 characters.');
  if(allowed.length<1)throw Error('Select at least one permitted skill or ability.');
  if(!Number.isInteger(rollsPerActor)||rollsPerActor<1||rollsPerActor>MAX_CONTRIBUTIONS)throw Error('Invalid contribution count.');
  if(kind==='request'&&rollsPerActor!==1)throw Error('Roll Requests have one contribution per participant.');
  if(kind==='group'&&allowed.length<rollsPerActor)throw Error('The number of permitted skills must meet the contribution count.');
  if(dc!==null&&(!Number.isFinite(Number(dc))||Number(dc)<0||Number(dc)>100))throw Error('DC must be between 0 and 100.');
  if(!['public','private','blind'].includes(visibility))throw Error('Unknown visibility.');
  if(!id||!createdBy)throw Error('Missing session identity.');
  const slots=actorIds.flatMap(actorId=>Array.from({length:rollsPerActor},(_,index)=>({actorId,index,status:'pending',skill:null,total:null,userId:null,proofMessageId:null})));
  return {schema:'ag-utilities-session/0.1',id:String(id),kind,name:String(name||'Untitled Check').slice(0,120),actors:actorIds,skills:allowed,rollsPerActor,dc:dc===null?null:Number(dc),visibility,successText:String(successText).slice(0,1000),failureText:String(failureText).slice(0,1000),createdAt,createdBy,status:'active',slots,audit:[],closedAt:null};
}
export function summary(session) {
  const accepted=session.slots.filter(x=>x.status==='accepted');
  const skipped=session.slots.filter(x=>x.status==='skipped').length;
  const total=accepted.reduce((sum,x)=>sum+x.total,0);
  const average=accepted.length?total/accepted.length:null;
  const complete=session.slots.every(finished);
  const result=!complete?'pending':accepted.length===0?'no-result':session.kind==='request'?'completed':session.dc===null?'completed':average>=session.dc?'success':'failure';
  return {accepted:accepted.length,skipped,pending:session.slots.length-accepted.length-skipped,totalSlots:session.slots.length,average,result};
}
export function acceptRoll(session,{actorId,skill,total,userId,proofMessageId,at=Date.now()}) {
  if(session.status!=='active')throw Error('This interaction is closed.');
  if(!session.actors.includes(actorId))throw Error('Actor is not participating.');
  if(!session.skills.includes(skill))throw Error('Skill is not permitted.');
  if(!Number.isFinite(total)||total<-100||total>1000)throw Error('Roll total is invalid.');
  if(!userId||!proofMessageId)throw Error('Native roll evidence is required.');
  if(session.slots.some(s=>s.proofMessageId===proofMessageId))throw Error('Roll message was already used.');
  const own=session.slots.filter(s=>s.actorId===actorId);
  if(session.kind==='group'&&own.some(s=>s.status==='accepted'&&s.skill===skill))throw Error('A character cannot repeat a skill in one Group Check.');
  const slot=own.find(s=>s.status==='pending');
  if(!slot)throw Error('No pending contributions remain for this character.');
  slot.status='accepted';slot.skill=skill;slot.total=total;slot.userId=userId;slot.proofMessageId=proofMessageId;
  session.audit.push({type:'roll',actorId,slot:slot.index,skill,total,userId,proofMessageId,at});
  if(summary(session).pending===0){session.status='completed';session.closedAt=at;}
  return session;
}
export function skipRoll(session,{actorId,reason='',userId,at=Date.now()}) {
  if(session.status!=='active')throw Error('This interaction is closed.');
  const slot=session.slots.find(s=>s.actorId===actorId&&s.status==='pending');
  if(!slot)throw Error('No pending contributions to skip.');
  slot.status='skipped';
  session.audit.push({type:'skip',actorId,slot:slot.index,reason:String(reason).slice(0,240),userId,at});
  if(summary(session).pending===0){session.status='completed';session.closedAt=at;}
  return session;
}
/** GM early completion: account for every unfilled slot explicitly, never silently discard rolls. */
export function resolveNow(session,{userId,reason='GM ended early',at=Date.now()}){
  if(session.status!=='active')throw Error('Only an active check can be ended.');
  if(!userId)throw Error('GM identity is required.');
  const pending=session.slots.filter(slot=>slot.status==='pending');
  for(const slot of pending){
    slot.status='skipped';
    session.audit.push({type:'skip',actorId:slot.actorId,slot:slot.index,userId,reason:String(reason).slice(0,240),at});
  }
  session.status='completed';session.closedAt=at;
  session.audit.push({type:'resolve-now',userId,at,pendingClosed:pending.length});
  return session;
}
export function voidRoll(session,{actorId,slotIndex,reason,userId,at=Date.now()}){
  if(!String(reason??'').trim())throw Error('Provide an audit reason.');
  const slot=session.slots.find(s=>s.actorId===actorId&&s.index===slotIndex&&s.status==='accepted');
  if(!slot)throw Error('Accepted contribution not found.');
  const prior={...slot};
  Object.assign(slot,{status:'pending',skill:null,total:null,userId:null,proofMessageId:null});
  session.status='active';session.closedAt=null;
  session.audit.push({type:'void',actorId,slot:slotIndex,prior,reason:String(reason).slice(0,240),userId,at});
  return session;
}
export function cancelSession(session,{userId,at=Date.now()}){
  if(session.status!=='active')throw Error('Only active sessions may be cancelled.');
  session.status='cancelled';session.closedAt=at;session.audit.push({type:'cancel',userId,at});return session;
}
/** Player presentation projection: no private roll totals for unrelated players. */
export function projectSession(session,{userId,isGM=false,ownedActorIds=[]}={}){
  const own=new Set(ownedActorIds);
  return {...session,successText:session.status==='completed'?session.successText:'',failureText:session.status==='completed'?session.failureText:'',
    audit:isGM?session.audit:[],slots:session.slots.map(s=>{
      const visible=isGM||session.kind==='group'||session.visibility==='public'||(session.visibility==='private'&&s.userId===userId);
      if(visible)return {...s,proofMessageId:isGM?s.proofMessageId:null};
      return {...s,total:null,skill:null,userId:null,proofMessageId:null};
    })};
}

/* ---- v0.3.0: Group Check bonus/advantage, tally, RollTable draw results, unknown statuses ---- */
export const formatBonus = n => Number.isFinite(n) ? (n >= 0 ? `+${n}` : `−${Math.abs(n)}`) : '—';
/** Skill check modifier as prepared by dnd5e (`system.skills.<id>.total`), or null if unavailable. */
export function skillBonus(actor, skill) {
  const total = Number(actor?.system?.skills?.[skill]?.total);
  return Number.isFinite(total) ? total : null;
}
const isOn = v => !['', '0', 'false', 'null', 'undefined'].includes(String(v ?? '').trim().toLowerCase());
const activeEffects = actor => {
  const list = typeof actor?.allApplicableEffects === 'function' ? [...actor.allApplicableEffects()] : [...(actor?.effects ?? [])];
  return list.filter(e => e && !e.disabled && !e.isSuppressed);
};
/**
 * Advantage/disadvantage a skill check starts with.
 * dnd5e already folds sheet settings and Active Effects into the prepared `roll.mode` of the skill and
 * its ability check (1 advantage, -1 disadvantage), so those are read first. Midi-QOL style effect flags
 * are also honoured when present. Advantage and disadvantage cancel, as they do at the table.
 * Returns {mode: -1|0|1, sources: string[]}; the player can still override the preset.
 */
export function skillRollMode(actor, skill) {
  const sys = actor?.system, sk = sys?.skills?.[skill], ability = sk?.ability;
  const adv = [], dis = [];
  const note = (mode, label) => { if (mode > 0) adv.push(label); else if (mode < 0) dis.push(label); };
  note(Math.sign(Number(sk?.roll?.mode) || 0), 'skill setting');
  if (ability) note(Math.sign(Number(sys?.abilities?.[ability]?.check?.roll?.mode) || 0), `${String(ability).toUpperCase()} check setting`);
  const dnd5eKeys = [`system.skills.${skill}.roll.mode`, ability ? `system.abilities.${ability}.check.roll.mode` : null].filter(Boolean);
  const midi = new RegExp(`^flags\\.midi-qol\\.(advantage|disadvantage)\\.(all|skill\\.(all|${skill})${ability ? `|ability\\.check\\.(all|${ability})` : ''})$`);
  for (const effect of activeEffects(actor)) {
    for (const change of effect.changes ?? []) {
      const key = String(change.key ?? '');
      const m = midi.exec(key);
      if (m && isOn(change.value)) note(m[1] === 'advantage' ? 1 : -1, effect.name ?? effect.label ?? 'effect');
      else if (dnd5eKeys.includes(key)) {
        // Already counted via the prepared value above; just name the effect that set it.
        const v = Math.sign(Number(change.value) || 0), list = v > 0 ? adv : v < 0 ? dis : null;
        if (list && list.length) list[list.length - 1] += ` (${effect.name ?? effect.label ?? 'effect'})`;
      }
    }
  }
  const mode = adv.length && dis.length ? 0 : adv.length ? 1 : dis.length ? -1 : 0;
  return {mode, sources: [...adv.map(s => `Advantage: ${s}`), ...dis.map(s => `Disadvantage: ${s}`)]};
}

/** Chat-ready tally of a finished Group Check (GM whisper). `names(actorId)` and `skillLabel(skillId)` are supplied by the caller. */
export function tallyHTML(session, {actorName = id => id, skillLabel = id => id} = {}) {
  const sum = summary(session), E = escapeHTML;
  const verdict = session.dc === null ? 'Recorded' : sum.result === 'success' ? 'Success' : sum.result === 'failure' ? 'Failure' : 'No result';
  const rows = session.actors.map(id => {
    const mine = session.slots.filter(s => s.actorId === id);
    const parts = mine.map(s => s.status === 'accepted' ? `${E(skillLabel(s.skill))} <strong>${E(s.total)}</strong>` : s.status === 'skipped' ? '<em>skipped</em>' : '<em>no roll</em>');
    return `<li><strong>${E(actorName(id))}</strong>: ${parts.join(' · ')}</li>`;
  }).join('');
  const avg = sum.average === null ? '—' : sum.average.toFixed(1);
  return `<div class="ag-utilities-tally"><h3>${E(session.name)} — ${E(verdict)}</h3><p>Average <strong>${E(avg)}</strong>${session.dc === null ? '' : ` vs DC <strong>${E(session.dc)}</strong>`} · ${sum.accepted} roll(s) counted, ${sum.skipped} skipped</p><ul>${rows}</ul></div>`;
}

const stripTags = html => String(html ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
/**
 * Describes one drawn TableResult. Document and compendium results carry a UUID (`documentUuid` in V13+);
 * those are returned as links so chat can enrich them.
 */
export function describeTableResult(result) {
  const uuid = result?.documentUuid ?? result?.documentUri ?? null;
  const name = String(result?.name ?? '').trim();
  const text = stripTags(result?.description ?? result?.text ?? '');
  if (typeof uuid === 'string' && uuid) {
    const label = name || text || uuid;
    return {kind: 'document', uuid, label, chat: `@UUID[${uuid}]{${label.replace(/[{}\[\]]/g, '')}}`, img: result?.img ?? null};
  }
  const body = [name, text].filter(Boolean).join(': ');
  return {kind: 'text', uuid: null, label: body, chat: body, img: null};
}

/**
 * Effects on an Actor that put `statusId` on `actor.statuses`, for statuses the module does not know.
 * Each entry says where the effect lives so the GM can see its source and remove it.
 */
export function resolveStatusSources(actor, statusId) {
  const out = [];
  const all = typeof actor?.allApplicableEffects === 'function' ? [...actor.allApplicableEffects()] : [...(actor?.effects ?? [])];
  for (const effect of all) {
    const st = effect?.statuses;
    const has = st instanceof Set ? st.has(statusId) : Array.isArray(st) ? st.includes(statusId) : false;
    if (!has && effect?.getFlag?.('core', 'statusId') !== statusId) continue;
    const parent = effect.parent;
    out.push({effect, effectId: effect.id, name: effect.name ?? effect.label ?? statusId, origin: typeof effect.origin === 'string' ? effect.origin : null,
      onActor: !parent || parent === actor || parent.documentName === 'Actor', parentName: parent?.name ?? null, disabled: Boolean(effect.disabled)});
  }
  return out;
}
/**
 * 0.50.1: take a native status off an Actor. Concentration is the one status dnd5e does not keep as a plain status effect: the
 * effect it creates when a spell is cast has a random id, while Foundry's Actor#toggleStatusEffect only looks for the status's
 * fixed id, so toggling "Concentrating" off finds nothing and changes nothing. dnd5e ends it with Actor#endConcentration (every
 * concentration effect and the effects it keeps going), which is also what the token HUD does. Concentration goes through that
 * first when the Actor has it, and then, like every other status, through Foundry's toggle if the status is still there.
 * The caller re-reads the Actor afterwards (never claim a removal that did not happen). Returns what ran.
 */
export async function removeNativeStatus(actor, statusId) {
  const ran = [];
  if (statusId === 'concentrating' && typeof actor?.endConcentration === 'function' && hasStatus(actor, statusId)) {
    await actor.endConcentration();
    ran.push('endConcentration');
  }
  if (hasStatus(actor, statusId) || !ran.length) {
    await actor.toggleStatusEffect(statusId, {active: false});
    ran.push('toggleStatusEffect');
  }
  return ran;
}
/** Remove a status the module does not know: delete effects on the Actor, disable ones inherited from an Item. */
export async function removeUnknownStatus(actor, statusId) {
  const sources = resolveStatusSources(actor, statusId);
  if (!sources.length) throw Error(`No active effect on ${actor?.name ?? 'this character'} provides "${statusId}". It may come from the system or another module; remove it in that source.`);
  const own = sources.filter(s => s.onActor), inherited = sources.filter(s => !s.onActor);
  if (own.length) await actor.deleteEmbeddedDocuments('ActiveEffect', own.map(s => s.effectId));
  for (const s of inherited) await s.effect.update({disabled: true});
  return {deleted: own.length, disabled: inherited.length, sources};
}

/* ---- v0.4.0: shared conditions view, per-character removal locks, overlay ---- */
export const hasStatus = (actor, id) => { const st = actor?.statuses; return st instanceof Set ? st.has(id) : Array.isArray(st) ? st.includes(id) : false; };
/**
 * 0.22.1: statuses another module keeps on its own, shown but never applied or removed here (feature-detected by id
 * prefix, nothing is imported). `ag-strain-<band>` is the Cinders Strain chip: it follows the character's Strain.
 */
export const READ_ONLY_STATUS_PREFIXES = Object.freeze(['ag-strain-']);
export const isReadOnlyStatus = id => typeof id === 'string' && READ_ONLY_STATUS_PREFIXES.some(p => id.startsWith(p));
export const READ_ONLY_STATUS_HINT = 'Changed in Ashen Gate | Cinders or the Character Hub Strain bar';
/**
 * 0.26.1: the native status list from CONFIG.statusEffects in either shape. Foundry V14 (dnd5e 6) keys it by id
 * ({[id]: config}), which is also what Actor#toggleStatusEffect looks up; older cores use an array of {id, ...}.
 * Returns [{...config, id}], each id once, in registry order; the record key is the id.
 */
export function statusEntries(registry) {
  const pairs = Array.isArray(registry) ? registry.map(e => [e?.id, e])
    : registry instanceof Map ? [...registry.entries()]
    : registry && typeof registry === 'object' ? Object.entries(registry) : [];
  const seen = new Set(), out = [];
  for (const [id, e] of pairs) {
    if (typeof id !== 'string' || !id || seen.has(id) || !e || typeof e !== 'object') continue;
    seen.add(id); out.push({...e, id});
  }
  return out;
}
/** 0.29.2: the name of the effect on `actor` that carries `statusId`, else the id itself. */
export const unknownStatusLabel = (actor, statusId) => {
  const e = [...(actor?.effects ?? [])].find(x => (x?.statuses instanceof Set ? x.statuses.has(statusId) : Array.isArray(x?.statuses) && x.statuses.includes(statusId)) && typeof x.name === 'string' && x.name);
  return e ? e.name : statusId;
};
/**
 * 0.31.0: whether Actor#toggleStatusEffect(id) can find `id` in the registry. Foundry V14 looks the id up as a KEY of
 * CONFIG.statusEffects (older cores search an array by `id`), so an id that is only a group name, an alias or a typo throws
 * "Invalid status ID". Only these ids may ever be offered to a toggle.
 */
export function statusIsToggleable(registry, id) {
  if (typeof id !== 'string' || !id) return false;
  if (Array.isArray(registry)) return registry.some(e => e?.id === id);
  if (registry instanceof Map) return Boolean(registry.get(id)) && typeof registry.get(id) === 'object';
  return Boolean(registry) && typeof registry === 'object' && Object.hasOwn(registry, id) && Boolean(registry[id]) && typeof registry[id] === 'object';
}
/**
 * 0.31.0: the statuses that make no sense to toggle by hand: dnd5e's automatic effects (`hud: false`, e.g. encumbrance), and
 * a group name such as "cover" (dnd5e puts Half, Three-Quarters and Total Cover in the exclusive group "cover"; each is its own
 * status). Returns the entries that remain.
 */
export function manualStatusEntries(entries) {
  const groups = new Set(entries.map(e => e.exclusiveGroup).filter(g => typeof g === 'string' && g));
  return entries.filter(e => e.hud !== false && !groups.has(e.id));
}
/** 0.31.0: the exclusive-group names of the registry mapped to the statuses in them: {cover: ['coverHalf', ...]} (ordered by `order`). */
export function statusGroups(entries) {
  const out = {};
  for (const e of [...entries].sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))) if (typeof e.exclusiveGroup === 'string' && e.exclusiveGroup) (out[e.exclusiveGroup] ??= []).push(e.id);
  return out;
}
/** Generic picture when a condition has neither a custom nor its own icon (a Foundry core icon). */
export const CONDITION_ICON_FALLBACK = 'icons/svg/aura.svg';
const ICON_PATH = /\.(png|jpe?g|webp|svg|gif|avif)(\?[^\s]*)?$/i;
/** 0.31.0: an image path as stored: a trimmed string of up to 300 characters ending in an image extension, relative or https; else ''. */
export function cleanIconPath(v) {
  if (typeof v !== 'string') return '';
  const t = v.trim();
  if (!t || t.length > 300 || /[\u0000-\u001f<>"'`\\]/.test(t) || t.startsWith('//') || (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^https:\/\//i.test(t))) return '';
  return ICON_PATH.test(t) ? t : '';
}
/** 0.31.0: the saved custom icons {id: path} reduced to ids that exist (`validIds`) with a valid path; anything else is ignored. */
export function cleanConditionIcons(raw, validIds = []) {
  const ok = new Set(validIds), out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, path] of Object.entries(raw)) { const p = cleanIconPath(path); if (p && ok.has(id)) out[id] = p; }
  return out;
}
/** 0.31.0: the icon shown for a condition: custom > the status's own image > the generic one. `status` is the registry entry or null. */
export function resolveConditionIcon({custom = '', status = null} = {}) {
  return cleanIconPath(custom) || cleanIconPath(status?.img ?? status?.icon) || CONDITION_ICON_FALLBACK;
}
/**
 * 0.31.0: who may set or reset a custom icon, and the new map. GM only (checked here, in the write, not just by hiding buttons).
 * `path` '' resets. A condition that does not exist, or a path that is not an image, is refused and nothing changes.
 */
export function conditionIconChange({user, icons = {}, id, path = '', validIds = []} = {}) {
  if (!user?.isGM) return {ok: false, reason: 'Only the GM can change condition icons.'};
  if (typeof id !== 'string' || !validIds.includes(id)) return {ok: false, reason: 'That condition does not exist.'};
  const next = {...cleanConditionIcons(icons, validIds)};
  if (path === '' || path === null || path === undefined) { delete next[id]; return {ok: true, icons: next, reset: true}; }
  const p = cleanIconPath(path);
  if (!p) return {ok: false, reason: 'Choose an image file (png, jpg, webp, svg, gif or avif).'};
  next[id] = p;
  return {ok: true, icons: next, reset: false};
}
/**
 * 0.31.0: one friendly line for a failed condition change, never a raw Foundry error, stack or id.
 * "Couldn't apply Half Cover to Quest: Foundry doesn't recognise that condition."
 */
export function friendlyStatusError(err, {label = 'that condition', actorName = 'the character', verb = 'apply'} = {}) {
  const prep = verb === 'apply' ? 'to' : 'from', raw = String(err?.message ?? err ?? '');
  const head = `Couldn't ${verb} ${label} ${prep} ${actorName}`;
  if (/invalid status id/i.test(raw)) return `${head}: Foundry doesn't recognise that condition.`;
  const clean = raw.split('\n')[0].replace(/\s*["'][^"']*["']/g, '').replace(/\s+/g, ' ').trim();
  return clean && clean.length <= 140 ? `${head}: ${clean.replace(/[.\s]+$/, '')}.` : `${head}.`;
}
/**
 * 0.29.2: the shared conditions list, from `statusEntries(...)` rows: not read-only, not exhaustion, with a label and an image,
 * sorted by label. [{id, label, img}]
 * 0.31.0: only statuses a toggle can find (`registry`, when given), never an automatic effect or a group name (manualStatusEntries),
 * and `img` follows the icon chain: `icons[id]` (the GM's custom icon) > the status's own image > the generic one.
 */
export function analyzeConditionChoices(entries, {label = e => e.name ?? e.id, registry = null, icons = {}, systemIds = []} = {}) {
  const rows = manualStatusEntries(entries).filter(e => !isReadOnlyStatus(e.id) && (registry === null || statusIsToggleable(registry, e.id)))
    .map(e => ({id: e.id, label: String(label(e.id) ?? e.id), img: cleanIconPath(e.img ?? e.icon), source: statusSource(e.id, {systemIds}), exclusiveGroup: e.exclusiveGroup, riders: Array.isArray(e.statuses) ? e.statuses : [], entry: e}));
  const {kept, removed} = dedupeConditionRows(rows);
  const choices = kept.map(r => ({id: r.id, label: r.label, img: resolveConditionIcon({custom: icons[r.id], status: r.entry}), custom: Boolean(cleanIconPath(icons[r.id]))}))
    .sort((a, b) => a.label.localeCompare(b.label));
  return {choices, removed, near: nearDuplicateRows(kept), rows: kept.map(({id, label, source}) => ({id, label, source}))};
}
/**
 * 0.38.0: duplicates are left out of the list (display only; nothing is deleted): one row per status id, and rows with the
 * same label and a similar icon are one condition, keeping dnd5e system > Foundry core > other. Rows whose exclusive group or
 * riders differ are kept. See condition-kinds.mjs.
 */
export function sharedConditionChoices(entries, opts = {}) { return analyzeConditionChoices(entries, opts).choices; }
/** Older core / pre-dnd5e-6 status ids and the dnd5e id they mean; used only when the given id is not native here. */
export const STATUS_ALIASES = Object.freeze({blind: 'blinded', charm: 'charmed', deaf: 'deafened', fear: 'frightened', grapple: 'grappled', incapacitate: 'incapacitated', paralysis: 'paralyzed', petrify: 'petrified', poison: 'poisoned', restrain: 'restrained', stun: 'stunned', sleep: 'sleeping', fly: 'flying', burrow: 'burrowing', hover: 'hovering'});
/** `id` when it is native, else its alias when that is native, else `id` unchanged (and refused as unknown later). */
export const resolveStatusId = (id, nativeIds = []) => typeof id === 'string' && !nativeIds.includes(id) && nativeIds.includes(STATUS_ALIASES[id]) ? STATUS_ALIASES[id] : id;
/** Removal is locked unless the GM unlocked the character. `unlocks` is the world setting {actorId: true}. */
/**
 * 0.22.2: Character Hub level backups ("<Name> - level X", flag `ashen-gate-character-hub.levelBackup`) are copies,
 * not party members: never listed, never a target for rolls, gold, the purse, the stash or shops. Read by flag only
 * (nothing is imported from the Hub); false when the Hub or the flag is absent.
 */
export const isLevelBackup = actor => Boolean(actor?.flags?.['ashen-gate-character-hub']?.levelBackup);
export const LEVEL_BACKUP_REFUSAL = 'That is a level backup copy, not a playable character.';
export const isUnlocked = (unlocks, actorId) => unlocks?.[actorId] === true;
export function withUnlocked(unlocks, actorId, unlocked) {
  if (typeof actorId !== 'string' || !actorId) throw Error('Character id required.');
  const next = {...(unlocks ?? {})};
  if (unlocked) next[actorId] = true; else delete next[actorId];
  return next;
}
/**
 * 0.23.0 condition controllers: players the GM lets apply and remove native conditions on every character, like the GM
 * (conditions only). World setting {userId: true}; absent means not a controller. GMs are never stored.
 */
export const isController = (controllers, userId) => typeof userId === 'string' && controllers?.[userId] === true;
export function withController(controllers, userId, on) {
  if (typeof userId !== 'string' || !userId) throw Error('Player id required.');
  const next = {...(controllers ?? {})};
  if (on) next[userId] = true; else delete next[userId];
  return next;
}
/**
 * 0.29.2: a player character is a Character actor a player (not the GM) owns or has as their assigned character. Without a
 * `users` list every Character actor counts as one (the careful reading).
 */
export function isPlayerCharacter(actor, users) {
  if (actor?.type !== 'character') return false;
  if (!Array.isArray(users)) return true;
  return users.some(u => u && !u.isGM && (actor.testUserPermission?.(u, 'OWNER') === true || (u.character?.id !== undefined && u.character.id === actor.id)));
}
/**
 * Who `user` is for conditions on `actor` (0.29.2): 'gm' (anyone), 'controller' (a player the GM designated: also other
 * players' characters), 'owner' (their own character) or 'player' (any actor that is not a player character: monsters,
 * NPCs, creatures, linked or not), else '' with the reason. Another player's character is the GM's (or a controller's).
 * The old per-character unlock and "owners manage" switches no longer decide anything: owners always manage their own.
 */
export function conditionRole({user, actor, controllers = {}, users} = {}) {
  if (!user) return {role: '', reason: 'Unknown user.'};
  if (!actor) return {role: '', reason: 'Character not found.'};
  if (isLevelBackup(actor)) return {role: '', reason: LEVEL_BACKUP_REFUSAL};
  if (user.isGM) return {role: 'gm', reason: ''};
  if (isController(controllers, user.id)) return {role: 'controller', reason: ''};
  if (actor.testUserPermission?.(user, 'OWNER') === true) return {role: 'owner', reason: ''};
  if (!isPlayerCharacter(actor, users)) return {role: 'player', reason: ''};
  return {role: '', reason: `${actor.name} is another player's character: only the GM can change its conditions.`};
}
/**
 * Whether `user` may remove `statusId` from `actor`. The GM always may. A condition controller may remove native
 * statuses on any character. An owner may remove native statuses when the GM let owners manage conditions (GM Setup)
 * or unlocked the character. Custom statuses are removed by deleting or disabling their source effect, which stays a
 * GM decision. Read-only statuses (isReadOnlyStatus, e.g. the Cinders Strain chip) are refused for everyone, the GM included.
 */
export function removalDecision({user, actor, statusId, nativeIds = [], controllers = {}, users}) {
  if (!user) return {ok: false, reason: 'Unknown user.'};
  if (!actor) return {ok: false, reason: 'Character not found.'};
  if (!hasStatus(actor, statusId)) return {ok: false, reason: `${actor.name} does not have that condition.`};
  if (isReadOnlyStatus(statusId)) return {ok: false, reason: `The Strain chip follows ${actor.name}'s Strain and can't be removed here. Change Strain in Ashen Gate | Cinders (or the Character Hub Strain bar).`};
  const r = conditionRole({user, actor, controllers, users});
  if (!r.role) return {ok: false, reason: r.reason};
  if (r.role === 'gm') return {ok: true, reason: ''};
  if (!nativeIds.includes(statusId)) return {ok: false, reason: 'Custom statuses can only be removed by the GM.'};
  return {ok: true, reason: ''};
}
/** 0.23.0: whether `user` may apply native `statusId` to `actor`. Same people as removal; never a Custom or read-only status. */
export function applyDecision({user, actor, statusId, nativeIds = [], applyIds = null, controllers = {}, users}) {
  if (!user) return {ok: false, reason: 'Unknown user.'};
  if (!actor) return {ok: false, reason: 'Character not found.'};
  if (isReadOnlyStatus(statusId)) return {ok: false, reason: `The Strain chip follows ${actor.name}'s Strain and can't be applied here. Change Strain in Ashen Gate | Cinders (or the Character Hub Strain bar).`};
  if (typeof statusId !== 'string' || !(applyIds ?? nativeIds).includes(statusId)) return {ok: false, reason: 'Unknown native status.'};
  const r = conditionRole({user, actor, controllers, users});
  if (!r.role) return {ok: false, reason: r.reason};
  if (hasStatus(actor, statusId)) return {ok: false, reason: `${actor.name} already has that condition.`};
  return {ok: true, reason: ''};
}
/** 0.23.0 overlay see-through: background opacity 0-100 % (per user); text, buttons and the header stay opaque. */
export const OVERLAY_OPACITY_DEFAULT = 25;
export const clampOverlayOpacity = v => { const n = Math.round(Number(v)); return v === null || v === '' || v === undefined || !Number.isFinite(n) ? OVERLAY_OPACITY_DEFAULT : Math.min(100, Math.max(0, n)); };
/** 0.26.1: the overlay window background as an inline value, so no core or pop-out window rule can override it. */
export const overlayBackground = (v, surface = '#17191d') => `color-mix(in srgb, var(--ag-surface, ${surface}) ${clampOverlayOpacity(v)}%, transparent)`;
/** Overlay model: one group per character that has a condition, in the given order. */
export function conditionGroups(actors, {label = id => id, isNative = () => true, canRemove = () => false} = {}) {
  return actors.map(actor => ({actorId: actor.id, name: actor.name, conditions: [...(actor.statuses ?? [])].map(id => ({id, label: label(id, actor), custom: !isNative(id), readOnly: isReadOnlyStatus(id), removable: !isReadOnlyStatus(id) && Boolean(canRemove(actor, id))}))}))
    .filter(g => g.conditions.length);
}

/**
 * 0.30.0 overlay cards: one card per player character, conditions or not (plus any other character that has a condition,
 * as before). Each card: {actorId, name, img, conditions:[{id, label, custom, readOnly, removable}]}, in the given order.
 */
export function overlayCards(actors, {users, label = id => id, isNative = () => true, canRemove = () => false} = {}) {
  return actors.filter(a => a && ((a.statuses?.size ?? a.statuses?.length ?? 0) > 0 || isPlayerCharacter(a, users)))
    .map(actor => ({actorId: actor.id, name: actor.name, img: typeof actor.img === 'string' ? actor.img : '',
      conditions: [...(actor.statuses ?? [])].map(id => ({id, label: label(id, actor), custom: !isNative(id), readOnly: isReadOnlyStatus(id), removable: !isReadOnlyStatus(id) && Boolean(canRemove(actor, id))}))}));
}
export const OVERLAY_OTHER_PC_REASON = "Only the GM or a condition controller can change another player's conditions.";
/**
 * 0.30.0: the overlay header controls for the selected card. `enabled` says whether this user may change conditions on
 * `actor` at all (the same conditionRole the tracker, Apply and Remove use); `reason` is shown beside the disabled controls.
 * It only shapes the UI: Apply and Remove still go through applyDecision / removalDecision on every call.
 */
export function overlayControlState({actor, user, playerAccess = true, controllers = {}, users} = {}) {
  if (!actor) return {enabled: false, reason: 'Select a character to change its conditions.'};
  if (!user) return {enabled: false, reason: 'Unknown user.'};
  if (!user.isGM && playerAccess !== true) return {enabled: false, reason: 'Utilities access is hidden by the GM.'};
  const r = conditionRole({user, actor, controllers, users});
  if (r.role) return {enabled: true, reason: ''};
  return {enabled: false, reason: isPlayerCharacter(actor, users) && !isLevelBackup(actor) ? OVERLAY_OTHER_PC_REASON : r.reason};
}

/* ---- v0.5.0: party stash rows and the take-out consent poll ---- */
const num = v => { const n = Number(v); return Number.isFinite(n) ? n : null; };
/** Display row for one stash Item. Weight and value are per item, as dnd5e stores them. */
export function stashRow(item, {typeLabel = t => t, electrum = true} = {}) {
  const sys = item?.system ?? {};
  const w = sys.weight !== null && typeof sys.weight === 'object' ? sys.weight : {value: sys.weight, units: ''};
  const weight = num(w.value), price = sys.price !== null && typeof sys.price === 'object' ? sys.price : {value: sys.price, denomination: 'gp'};
  const value = num(price.value);
  return {id: item?.id, uuid: item?.uuid ?? null, img: typeof item?.img === 'string' ? item.img : null, name: String(item?.name ?? 'Unnamed Item'),
    quantity: num(sys.quantity) ?? 1, weight: weight ? `${weight} ${w.units || 'lb'}` : '—', value: value ? priceText(value, price.denomination || 'gp', electrum) : '—',
    type: item?.type ?? 'item', typeLabel: typeLabel(item?.type ?? 'item')};
}
/** 0.13.2: an ep price is shown in gp, sp or cp (same value) while electrum is off; the item itself is not changed. */
export function priceText(value, denomination = 'gp', electrum = true) {
  if (denomination !== 'ep' || electrum) return `${value} ${denomination}`;
  const cp = Math.round(value * 50 * 1e6) / 1e6;
  return cp % 100 === 0 ? `${cp / 100} gp` : cp % 10 === 0 ? `${cp / 10} sp` : `${cp} cp`;
}
export const CONSENT_TIMEOUT_MS = 60000;
/** Who must approve a take-out: every other active, non-GM user. */
export const consentVoters = (users, requesterId) => [...(users ?? [])].filter(u => u?.active && !u.isGM && u.id !== requesterId).map(u => u.id);
export function createPoll({id, requesterId, voters, now = Date.now(), timeoutMs = CONSENT_TIMEOUT_MS}) {
  if (!id || !requesterId) throw Error('Missing request identity.');
  return {id: String(id), requesterId, voters: [...new Set(voters ?? [])].filter(v => v !== requesterId), votes: {}, expiresAt: now + timeoutMs};
}
/** Records one voter's answer. A deny is final; only listed voters may vote. */
export function recordVote(poll, {userId, vote}) {
  if (!poll.voters.includes(userId)) throw Error('You were not asked to approve this request.');
  if (!['accept', 'deny'].includes(vote)) throw Error('Vote must be accept or deny.');
  if (poll.votes[userId] !== 'deny') poll.votes[userId] = vote;
  return poll;
}
/** 'denied' as soon as anyone denies, 'approved' when every voter accepted (or there are none), 'expired' at the deadline. */
export function pollOutcome(poll, now = Date.now()) {
  const votes = poll.voters.map(id => poll.votes[id]);
  if (votes.includes('deny')) return 'denied';
  if (votes.every(v => v === 'accept')) return 'approved';
  return now >= poll.expiresAt ? 'expired' : 'pending';
}

/* ---- v0.6.0: stash history log ---- */
export const STASH_HISTORY_CAP = 500;
/** How a stash move was approved. `gm` = the GM moved it; `not-required` = no vote was needed. */
export const HISTORY_APPROVALS = ['accepted', 'denied', 'timed-out', 'not-required', 'gm'];
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : null);
/** One history record. `moved` is false for a denied or timed-out take-out (the item stayed). */
export function historyEntry({id, kind, approval, user, actor, item, worldTime = null, realTime = Date.now()} = {}) {
  if (!['deposit', 'withdraw', 'delete'].includes(kind)) throw new TypeError('History kind must be deposit or withdraw (or delete).');
  if (!HISTORY_APPROVALS.includes(approval)) throw new TypeError('Unknown history approval.');
  const row = item ?? {};
  return {id: String(id ?? `h${realTime}`), kind, approval, moved: approval !== 'denied' && approval !== 'timed-out',
    userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', actorId: str(actor?.id), actorName: str(actor?.name),
    itemName: str(row.name) ?? 'Unnamed Item', itemUuid: str(row.uuid, 400), img: str(row.img, 400), quantity: num(row.quantity) ?? 1,
    ...(num(row.contents) > 0 ? {contents: num(row.contents)} : {}),
    ...(kind === 'delete' && num(row.left) > 0 ? {left: num(row.left)} : {}),
    worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/** 0.13.1: " (with 3 items inside)" for a container entry; '' for anything else, including entries from before 0.13.1. */
export const contentsNote = n => (num(n) > 0 ? ` (with ${n} ${n === 1 ? 'item' : 'items'} inside)` : '');
/* ---- 0.13.1: a container moves with everything inside it ---- */
/**
 * The item followed by everything inside it, nested containers included, parents before children. dnd5e keeps a
 * container's contents as separate Items on the same Actor (or in the world) whose `system.container` is the
 * container's id; `items` is that collection. A cycle or a repeated id is visited once.
 */
export function containedItems(item, items) {
  const all = [...(items ?? [])], out = [item], seen = new Set([item?.id]);
  for (let i = 0; i < out.length; i++) {
    for (const c of all) if (c?.system?.container === out[i].id && !seen.has(c.id)) { seen.add(c.id); out.push(c); }
  }
  return out;
}
/**
 * Creation data for moving `item` and its contents: every copy gets a fresh `_id` (create with `keepId`) and each
 * `system.container` points at the new id of its copied container. The moved item itself leaves any container it was
 * in on the source. Everything else in the data is kept as is. `strip` lists top-level keys to drop (e.g. `folder`).
 */
export function moveBundle(item, items, {randomId, strip = []} = {}) {
  if (typeof randomId !== 'function') throw new TypeError('moveBundle needs randomId.');
  const docs = containedItems(item, items), ids = new Map(docs.map(d => [d.id, randomId()]));
  const data = docs.map((d, i) => {
    const o = d.toObject();
    for (const k of strip) delete o[k];
    o._id = ids.get(d.id);
    if (i > 0) o.system = {...(o.system ?? {}), container: ids.get(d.system.container)};
    else if (o.system?.container) o.system = {...o.system, container: null};
    return o;
  });
  return {sourceIds: docs.map(d => d.id), data, contents: docs.length - 1};
}
/**
 * 0.29.0: what a stash Delete removes. `requested` is a whole number of the stack, or undefined / 'all' for everything.
 * A container (one that holds items) is deleted whole, with what it holds; a stack of ordinary items can lose part.
 * Returns {ok, remove, whole, left} or {ok: false, reason}.
 */
export function planStashDelete({quantity, requested, contents = 0, name = 'that item'} = {}) {
  const have = num(quantity) ?? 1;
  if (requested === undefined || requested === null || requested === '' || requested === 'all') return {ok: true, remove: have, whole: true, left: 0};
  const n = Number(requested);
  if (!Number.isInteger(n) || n < 1) return {ok: false, reason: 'Enter a whole number of 1 or more.'};
  if (n > have) return {ok: false, reason: `The stash holds only ${have} of ${name}.`};
  if (n === have) return {ok: true, remove: have, whole: true, left: 0};
  if (contents > 0) return {ok: false, reason: `${name} holds other items, so it can only be deleted whole.`};
  return {ok: true, remove: n, whole: false, left: have - n};
}
/** Newest last; the oldest entries are trimmed once the cap is passed. Never mutates the input. */
export function appendHistory(list, entry, cap = STASH_HISTORY_CAP) {
  const next = [...(Array.isArray(list) ? list : []), entry];
  return next.length > cap ? next.slice(next.length - cap) : next;
}
/** Short label for the History panel. */
export function approvalLabel(entry) {
  return {accepted: 'Party accepted', denied: 'Party denied', 'timed-out': 'No answer in time', 'not-required': 'No vote needed', gm: 'GM'}[entry?.approval] ?? '';
}

/* ---- v0.8.0: GM gold awards (dnd5e system.currency.gp), logged in stash history with Undo ---- */
export const GOLD_MAX = 1000000;
/** The actor's gp as dnd5e stores it, or null when the dnd5e currency path is missing. */
export function readGp(actor) {
  const cur = actor?.system?.currency;
  if (!cur || typeof cur !== 'object') return null;
  if (cur.gp === undefined || cur.gp === null || cur.gp === '') return 0;
  const n = Number(cur.gp);
  return Number.isFinite(n) ? n : null;
}
/**
 * What each recipient gets. mode 'each': everyone gets `amount`. mode 'split': `amount` is shared evenly in
 * whole gp; the remainder is not paid to anyone (it stays with the GM) and is returned so it can be shown.
 * recipients: [{id, name, held}] with `held` (or the 0.8 name `gp`) read fresh from the actor for the chosen coin.
 * v0.10.0: `coin` picks the dnd5e denomination (cp/sp/ep/gp/pp, default gp); nothing is converted.
 * v0.13.2: `electrum: false` (GM Setup "Use electrum" off) refuses ep.
 */
export function planGoldAward({amount, mode = 'each', recipients, coin = 'gp', electrum = true} = {}) {
  const amt = Number(amount);
  if (!COINS.includes(coin)) throw Error(`Coin must be one of ${COINS.join(', ')}.`);
  if (coin === 'ep' && !electrum) throw Error(ELECTRUM_OFF);
  if (!Number.isInteger(amt) || amt < 1 || amt > GOLD_MAX) throw Error(`${coin === 'gp' ? 'Gold' : COIN_LABELS[coin]} must be a whole number from 1 to ${GOLD_MAX}.`);
  if (!['each', 'split'].includes(mode)) throw Error('Mode must be "each" or "split".');
  const list = [...new Map((recipients ?? []).filter(r => r?.id).map(r => [r.id, {...r, held: r.held ?? r.gp}])).values()];
  if (!list.length) throw Error('Choose at least one character.');
  for (const r of list) if (!Number.isFinite(r.held)) throw Error(`${r.name ?? r.id} has no dnd5e ${coinWord(coin)} (system.currency.${coin}).`);
  const share = mode === 'each' ? amt : Math.floor(amt / list.length);
  if (share < 1) throw Error(`${amt} ${coin} cannot be split between ${list.length} characters in whole ${coin}.`);
  const remainder = mode === 'each' ? 0 : amt - share * list.length;
  return {amount: amt, mode, coin, share, remainder, total: share * list.length,
    recipients: list.map(r => ({actorId: r.id, actorName: String(r.name ?? ''), before: r.held, added: share, after: r.held + share}))};
}
/** History record of a gold award. Lives in the stash history list next to deposits/withdrawals. */
export function goldAwardEntry({id, plan, reason = '', isPublic = false, user, worldTime = null, realTime = Date.now()} = {}) {
  if (!plan?.recipients?.length) throw new TypeError('A gold award needs recipients.');
  return {id: String(id ?? `g${realTime}`), kind: 'gold-award', approval: 'gm', moved: true,
    userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', amount: plan.amount, mode: plan.mode, coin: COINS.includes(plan.coin) ? plan.coin : 'gp', share: plan.share, remainder: plan.remainder,
    reason: String(reason ?? '').trim().slice(0, 240), public: Boolean(isPublic),
    recipients: plan.recipients.map(r => ({actorId: r.actorId, actorName: str(r.actorName) ?? '', before: r.before, added: r.added, after: r.after, undone: false})),
    undo: [], worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/**
 * Undo decision per recipient. Only recipients not already undone are considered; each is reversed only if
 * the character still holds at least the coins that were added. `gpOf(actorId, coin)` returns the current amount
 * of the award's coin (gp for entries from before 0.10.0) or null when missing.
 */
export function planGoldUndo(entry, gpOf) {
  if (entry?.kind !== 'gold-award') throw Error('That history entry is not a gold award.');
  const open = (entry.recipients ?? []).filter(r => !r.undone), coin = entryCoin(entry);
  if (!open.length) throw Error(`This ${coin === 'gp' ? 'gold' : 'coin'} award was already undone.`);
  return open.map(r => {
    const gp = gpOf(r.actorId, coin);
    if (gp === undefined) return {...r, ok: false, reason: `${r.actorName} no longer exists.`};
    if (gp === null) return {...r, ok: false, reason: `${r.actorName} has no dnd5e ${coinWord(coin)} (system.currency.${coin}).`};
    if (gp < r.added) return {...r, ok: false, reason: `${r.actorName} has ${gp} ${coin}, fewer than the ${r.added} ${coin} awarded.`};
    return {...r, ok: true, reason: '', now: gp, next: gp - r.added};
  });
}
/** New entry with the reversed recipients marked; never mutates the input. */
export function applyGoldUndo(entry, results, {user, realTime = Date.now()} = {}) {
  const done = new Set(results.filter(r => r.ok).map(r => r.actorId));
  return {...entry, recipients: entry.recipients.map(r => done.has(r.actorId) ? {...r, undone: true} : r),
    undo: [...(entry.undo ?? []), {userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', realTime,
      results: results.map(r => ({actorId: r.actorId, actorName: r.actorName, ok: r.ok, reason: r.reason, removed: r.ok ? r.added : 0}))}]};
}
/** Short chat card for an award (GM whisper, or public if the GM ticked it). */
export function goldCardHTML(entry) {
  const E = escapeHTML, c = entryCoin(entry), how = entry.mode === 'split' ? `${E(entry.amount)} ${c} split evenly` : `${E(entry.share)} ${c} each`;
  const rows = entry.recipients.map(r => `<li><strong>${E(r.actorName)}</strong>: +${E(r.added)} ${c}</li>`).join('');
  return `<div class="ag-utilities-gold"><h3>${c === 'gp' ? 'Gold' : 'Coins'} awarded: ${how}</h3>${entry.reason ? `<p>${E(entry.reason)}</p>` : ''}<ul>${rows}</ul>${entry.remainder ? `<p>${E(entry.remainder)} ${c} left over was not handed out.</p>` : ''}</div>`;
}

/* ---- v0.9.0: one Rolls tab for Group Checks and Roll Requests ---- */
/** Start-form modes. 'group' tallies against the DC (a Group Check); 'individual' collects each roll (a Roll Request). */
export const ROLL_MODES = Object.freeze({group: 'group', individual: 'request'});
/** Window tab ids from before 0.9.0 ('checks', 'rolls') both open the single Rolls tab. */
export const normalizeTab = tab => (tab === 'checks' || tab === 'rolls' || !tab) ? 'rolls' : String(tab);
/**
 * Builds the session the Rolls start form asks for. Individual rolls take exactly one skill and one roll
 * per character, as Roll Requests always have; Group result keeps the Group Check rules in createSession.
 */
export function rollFormSession({mode = 'group', title = '', actors, skills, rollsPerActor = 1, dc = null, id, createdBy, createdAt} = {}) {
  const kind = ROLL_MODES[mode];
  if (!kind) throw Error('Choose Group result or Individual rolls.');
  const picked = unique(skills ?? []).filter(Boolean);
  if (kind === 'request' && picked.length !== 1) throw Error('Individual rolls ask for one skill: tick exactly one.');
  const name = String(title ?? '').trim() || (kind === 'group' ? 'New Group Check' : 'New Roll Request');
  return createSession({id, kind, name, actors, skills: picked, rollsPerActor: kind === 'group' ? Number(rollsPerActor) : 1, dc, visibility: 'public', createdBy, createdAt});
}

/* ---- coins: dnd5e system.currency, read by Award Gold (the party purse itself is Ashen Gate | Party Fund's since 0.49.0) ---- */
/** dnd5e currency keys, lowest to highest. Shown as five separate counters; nothing is ever converted. */
export const COINS = Object.freeze(['cp', 'sp', 'ep', 'gp', 'pp']);
export const COIN_LABELS = Object.freeze({cp: 'Copper', sp: 'Silver', ep: 'Electrum', gp: 'Gold', pp: 'Platinum'});
const coinWord = coin => (coin === 'gp' ? 'gold' : String(COIN_LABELS[coin] ?? coin).toLowerCase());
/** Coin of a history entry; gold awards from before 0.10.0 have none and were gp. */
export const entryCoin = entry => (COINS.includes(entry?.coin) ? entry.coin : 'gp');
/** One coin as dnd5e stores it (blank counts as 0), or null when the dnd5e currency path is missing. */
export function readCoin(actor, coin) {
  if (!COINS.includes(coin)) return null;
  const cur = actor?.system?.currency;
  if (!cur || typeof cur !== 'object') return null;
  const v = cur[coin];
  if (v === undefined || v === null || v === '') return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
/** All five coins, or null when the actor has no dnd5e currency. */
export function readCoins(actor) {
  if (!actor?.system?.currency || typeof actor.system.currency !== 'object') return null;
  return Object.fromEntries(COINS.map(c => [c, readCoin(actor, c) ?? 0]));
}
/* ---- 0.13.2: GM Setup "Use electrum" (world setting, default off). Off: ep is left out of every coin choice and
   coin display, except a balance that still holds ep, which keeps a dimmed ep line until the GM converts it.
   The purse still stores ep (dnd5e system.currency.ep); nothing is ever converted without the GM confirming. ---- */
export const ELECTRUM_OFF = 'Electrum is turned off in Utilities GM Setup.';
export const CP_VALUE = Object.freeze({cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000});
/** Total value of a coin set in copper. */
export const coinValueCp = coins => COINS.reduce((n, c) => n + (Number(coins?.[c]) || 0) * CP_VALUE[c], 0);
/** Coins offered in a choice (Award Gold, Deposit/Take, Adjust): no ep while electrum is off. */
export const coinChoices = (electrum = true) => (electrum ? [...COINS] : COINS.filter(c => c !== 'ep'));
/** True when a balance still holds ep although electrum is off: show the dimmed ep line, never hide the money. */
export const strandedElectrum = (coins, electrum = true) => !electrum && Number(coins?.ep) > 0;
/** Coin counters to show for a balance. */
export const shownCoins = (coins, electrum = true) => (electrum || strandedElectrum(coins, electrum) ? [...COINS] : coinChoices(false));

/* Coin chips ("12 gp") for item values in the stash; the same markup the Party Fund and Merchants use. */
/*
 * 0.24.0: the shared coin markup. Every place that shows coins (shop and merchant purses, the party purse,
 * prices, previews and chat cards) uses these, so styles/utilities.css gives every coin the same icon, metal glow and
 * centred text. Electrum appears only where the caller shows it (shownCoins: while Use electrum is on, or dimmed
 * while a purse still holds some).
 */
const coinIcon = coin => `<span class="agu-coin__icon" aria-hidden="true">${escapeHTML(String(coin).slice(0, 1).toUpperCase())}</span>`;
/** One inline coin chip ("12 gp"), same icon and glow as the boxes. */
export const coinChipHTML = (coin, n) => `<span class="agu-coin-chip agu-coin--${escapeHTML(coin)}" data-coin="${escapeHTML(coin)}">${coinIcon(coin)}<span>${escapeHTML(n)} ${escapeHTML(coin)}</span></span>`;
/** An amount text ("1 gp 5 sp", from shopPriceText or coinsText) as coin chips; any other words stay as escaped text. */
export function coinChipsHTML(text) {
  const parts = String(text ?? '').split(/\b(\d+(?:\.\d+)?\s(?:cp|sp|ep|gp|pp))\b/);
  const out = parts.map((p, i) => { if (i % 2) { const [n, c] = p.split(/\s/); return coinChipHTML(c, n); } return escapeHTML(p); }).join('');
  return parts.length > 1 ? `<span class="agu-coin-chips">${out}</span>` : out;
}

export const ROLL_OPEN_MODES = Object.freeze(['group', 'individual']);
/**
 * 0.13.0: normalises an api.rolls.open() request into Start Rolls form values. Nothing is started.
 * Unknown skills and characters are dropped; Individual rolls keep the first skill only.
 * dc: undefined → the form's default 15, null/'' → no DC. actorIds: undefined → the party default.
 */
export function rollPrefill({skills, dc, mode = 'group', actorIds, title = ''} = {}, {characterIds = []} = {}) {
  if (!ROLL_OPEN_MODES.includes(mode)) throw Error("mode must be 'group' or 'individual'.");
  let picked = [...new Set((Array.isArray(skills) ? skills : [skills]).map(String))].filter(s => SKILL_IDS.includes(s));
  if (!picked.length) throw Error(`Choose at least one skill (${SKILL_IDS.join(', ')}).`);
  if (mode === 'individual') picked = picked.slice(0, 1);
  let dcValue = 15;
  if (dc === null || dc === '') dcValue = null;
  else if (dc !== undefined) {
    dcValue = Number(dc);
    if (!Number.isInteger(dcValue) || dcValue < 0 || dcValue > 100) throw Error('DC must be a whole number from 0 to 100.');
  }
  const known = new Set(characterIds);
  const actors = actorIds === undefined || actorIds === null ? null : [...new Set([].concat(actorIds).map(String))].filter(id => known.has(id));
  return {mode, skills: picked, dc: dcValue, actorIds: actors, title: String(title ?? '').slice(0, 120)};
}

