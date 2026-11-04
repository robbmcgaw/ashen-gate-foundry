/** Ashen Gate | Utilities 0.2.0-alpha pure session rules. No Foundry globals. */
import {statusSource, dedupeConditionRows, nearDuplicateRows} from './condition-kinds.mjs';
export const ID = 'ashen-gate-utilities';
export const VERSION = '0.48.1';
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

/* ---- v0.10.0: party purse (dnd5e system.currency on the stash Actor), coin moves, GM adjust, Undo ---- */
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
const wholeAmount = (amount, {min = 1} = {}) => {
  const n = Number(amount);
  if (amount === '' || amount === null || !Number.isInteger(n) || n < min || n > GOLD_MAX) throw Error(`Amount must be a whole number from ${min} to ${GOLD_MAX}.`);
  return n;
};
const checkCoin = (coin, electrum = true) => { if (!COINS.includes(coin)) throw Error(`Coin must be one of ${COINS.join(', ')}.`); if (coin === 'ep' && !electrum) throw Error(ELECTRUM_OFF); return coin; };
/**
 * A character ↔ purse move. 'deposit' takes coins from the character into the purse; 'take' the reverse.
 * Never more than the giver holds, so neither side can go negative. `actorHas`/`purseHas` are the current amounts.
 */
export function planCoinMove({kind, coin, amount, actorHas, purseHas, actorName = 'The character', electrum = true} = {}) {
  if (!['deposit', 'take'].includes(kind)) throw Error('Move must be deposit or take.');
  checkCoin(coin, electrum);const amt = wholeAmount(amount);
  if (!Number.isFinite(actorHas)) throw Error(`${actorName} has no dnd5e ${coinWord(coin)} (system.currency.${coin}).`);
  if (!Number.isFinite(purseHas)) throw Error(`The party purse has no dnd5e currency (system.currency.${coin}).`);
  if (kind === 'deposit' && actorHas < amt) throw Error(`${actorName} has ${actorHas} ${coin}, fewer than ${amt} ${coin}.`);
  if (kind === 'take' && purseHas < amt) throw Error(`The party purse has ${purseHas} ${coin}, fewer than ${amt} ${coin}.`);
  const sign = kind === 'deposit' ? 1 : -1;
  return {kind, coin, amount: amt, actorBefore: actorHas, actorAfter: actorHas - sign * amt, purseBefore: purseHas, purseAfter: purseHas + sign * amt};
}
/** GM purse change: 'add', 'remove' (never below 0) or 'set' (0 allowed). */
export function planPurseAdjust({op, coin, amount, purseHas, electrum = true} = {}) {
  if (!['add', 'remove', 'set'].includes(op)) throw Error('Adjust must be add, remove or set.');
  checkCoin(coin, electrum);const amt = wholeAmount(amount, {min: op === 'set' ? 0 : 1});
  if (!Number.isFinite(purseHas)) throw Error(`The party purse has no dnd5e currency (system.currency.${coin}).`);
  if (op === 'remove' && purseHas < amt) throw Error(`The party purse has ${purseHas} ${coin}, fewer than ${amt} ${coin}.`);
  const after = op === 'add' ? purseHas + amt : op === 'remove' ? purseHas - amt : amt;
  if (after === purseHas) throw Error(`The party purse already has ${purseHas} ${coin}.`);
  return {op, coin, amount: amt, purseBefore: purseHas, purseAfter: after};
}
export const PURSE_KINDS = Object.freeze(['purse-deposit', 'purse-take', 'purse-adjust']);
/** History record for the purse. `plan` comes from planCoinMove or planPurseAdjust. A denied/timed-out take has moved: false. */
export function purseEntry({id, kind, approval, plan, user, actor = null, reason = '', worldTime = null, realTime = Date.now()} = {}) {
  if (!PURSE_KINDS.includes(kind)) throw new TypeError('Unknown purse history kind.');
  if (!HISTORY_APPROVALS.includes(approval)) throw new TypeError('Unknown history approval.');
  if (!plan || !COINS.includes(plan.coin)) throw new TypeError('A purse entry needs a coin plan.');
  return {id: String(id ?? `p${realTime}`), kind, approval, moved: approval !== 'denied' && approval !== 'timed-out',
    userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', actorId: str(actor?.id), actorName: str(actor?.name),
    coin: plan.coin, amount: plan.amount, op: kind === 'purse-adjust' ? plan.op : null,
    purseBefore: num(plan.purseBefore), purseAfter: num(plan.purseAfter), actorBefore: num(plan.actorBefore ?? null), actorAfter: num(plan.actorAfter ?? null),
    reason: String(reason ?? '').trim().slice(0, 240), undone: false, undo: [], worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/** Whether the GM can still try Undo on this entry: GM adjustments and completed takes, once. */
export const purseUndoable = h => (h?.kind === 'purse-adjust' || (h?.kind === 'purse-take' && h.moved === true)) && !h.undone && Number.isFinite(h.purseAfter) && Number.isFinite(h.purseBefore);
/**
 * Undo decision, same refusal rules as gold awards: nothing goes negative and nothing is undone twice.
 * Adjust: put the purse back by the same difference (refused if those coins have since left the purse).
 * Take: move the coins from the character back to the purse (refused if the character no longer holds them).
 * `purseHas` / `actorHas` are current amounts (`undefined` = missing document, null = no dnd5e currency).
 */
export function planPurseUndo(entry, {purseHas, actorHas} = {}) {
  if (!PURSE_KINDS.includes(entry?.kind)) throw Error('That history entry is not a purse change.');
  if (entry.undone) throw Error('This purse change was already undone.');
  if (!purseUndoable(entry)) throw Error(entry.kind === 'purse-deposit' ? 'Deposits are not undone here; the player can take the coins back.' : 'This purse change cannot be undone.');
  const c = entry.coin, refuse = reason => ({ok: false, reason});
  if (purseHas === undefined) return refuse('The party stash no longer exists.');
  if (!Number.isFinite(purseHas)) return refuse(`The party purse has no dnd5e currency (system.currency.${c}).`);
  if (entry.kind === 'purse-adjust') {
    const delta = entry.purseAfter - entry.purseBefore, next = purseHas - delta;
    if (next < 0) return refuse(`The party purse has ${purseHas} ${c}, fewer than the ${delta} ${c} added.`);
    return {ok: true, reason: '', purseNext: next, change: -delta};
  }
  if (actorHas === undefined) return refuse(`${entry.actorName ?? 'The character'} no longer exists.`);
  if (!Number.isFinite(actorHas)) return refuse(`${entry.actorName} has no dnd5e ${coinWord(c)} (system.currency.${c}).`);
  if (actorHas < entry.amount) return refuse(`${entry.actorName} has ${actorHas} ${c}, fewer than the ${entry.amount} ${c} taken.`);
  return {ok: true, reason: '', purseNext: purseHas + entry.amount, actorNext: actorHas - entry.amount, change: entry.amount};
}
/** New entry with the undo attempt recorded (and marked undone when it worked); never mutates the input. */
export function applyPurseUndo(entry, result, {user, realTime = Date.now()} = {}) {
  return {...entry, undone: entry.undone || result.ok === true,
    undo: [...(entry.undo ?? []), {userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', realTime, ok: result.ok === true, reason: String(result.reason ?? '')}]};
}
/** History line for a purse entry. */
export function purseLine(h) {
  const amt = `${h.amount} ${h.coin}`, who = `${h.userName}${h.actorName ? ` (${h.actorName})` : ''}`;
  if (h.kind === 'purse-deposit') return `${who} put ${amt} in the party purse`;
  if (h.kind === 'purse-take') return h.moved ? `${who} took ${amt} from the party purse` : `${who} tried to take ${amt} from the party purse`;
  return h.op === 'set' ? `${h.userName} set the party purse ${h.coin} to ${h.amount}` : `${h.userName} ${h.op === 'add' ? 'added' : 'removed'} ${amt} ${h.op === 'add' ? 'to' : 'from'} the party purse`;
}

/* ---- 0.13.2: GM Setup "Use electrum" (world setting, default off). Off: ep is left out of every coin choice and
   coin display, except a balance that still holds ep, which keeps a dimmed ep line until the GM converts it.
   The purse still stores ep (dnd5e system.currency.ep); nothing is ever converted without the GM confirming. ---- */
export const ELECTRUM_OFF = 'Electrum is turned off in Utilities GM Setup.';
export const EP_IN_SP = 5, EP_IN_CP = 50;
export const CP_VALUE = Object.freeze({cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000});
/** Total value of a coin set in copper. */
export const coinValueCp = coins => COINS.reduce((n, c) => n + (Number(coins?.[c]) || 0) * CP_VALUE[c], 0);
/** Coins offered in a choice (Award Gold, Deposit/Take, Adjust): no ep while electrum is off. */
export const coinChoices = (electrum = true) => (electrum ? [...COINS] : COINS.filter(c => c !== 'ep'));
/** True when a balance still holds ep although electrum is off: show the dimmed ep line, never hide the money. */
export const strandedElectrum = (coins, electrum = true) => !electrum && Number(coins?.ep) > 0;
/** Coin counters to show for a balance. */
export const shownCoins = (coins, electrum = true) => (electrum || strandedElectrum(coins, electrum) ? [...COINS] : coinChoices(false));
/**
 * GM conversion of all the purse's electrum. to 'sp': each ep → 5 sp. to 'gp': each pair of ep → 1 gp and an odd
 * one → 5 sp. Value is kept exactly (1 ep = 5 sp = 50 cp); `coins` is the purse as readCoins gives it.
 */
export function planElectrumConvert({to, coins} = {}) {
  if (!['sp', 'gp'].includes(to)) throw Error('Convert electrum to silver (sp) or gold (gp).');
  if (!coins || typeof coins !== 'object') throw Error('The party purse has no dnd5e currency (system.currency).');
  const before = Object.fromEntries(COINS.map(c => [c, Number(coins[c]) || 0])), ep = before.ep;
  if (!Number.isInteger(ep) || ep < 1) throw Error('The party purse holds no electrum to convert.');
  const addGp = to === 'gp' ? Math.floor(ep / 2) : 0, addSp = to === 'gp' ? (ep % 2) * EP_IN_SP : ep * EP_IN_SP;
  const after = {...before, ep: 0, sp: before.sp + addSp, gp: before.gp + addGp};
  if (coinValueCp(before) !== coinValueCp(after)) throw Error('That conversion would change the purse value; nothing was changed.');
  return {to, ep, addSp, addGp, valueCp: ep * EP_IN_CP, before, after};
}
const gotText = (gp, sp) => [gp ? `${gp} gp` : '', sp ? `${sp} sp` : ''].filter(Boolean).join(' + ');
/** Confirmation preview lines for a conversion plan. */
export function convertPreview(plan) {
  const {before: b, after: a} = plan;
  return [`Convert ${plan.ep} ep → ${gotText(plan.addGp, plan.addSp)}.`, `Electrum: ${b.ep} → ${a.ep} ep`,
    ...(plan.addGp ? [`Gold: ${b.gp} → ${a.gp} gp`] : []), ...(plan.addSp ? [`Silver: ${b.sp} → ${a.sp} sp`] : []),
    `Value kept exactly: ${plan.valueCp} cp (1 ep = 5 sp = 50 cp). Total purse value ${coinValueCp(b)} cp before and after.`];
}
/** History record of a conversion; lives in the stash history next to the other purse rows. */
export function convertEntry({id, plan, user, reason = '', worldTime = null, realTime = Date.now()} = {}) {
  if (!plan?.ep) throw new TypeError('A conversion entry needs a conversion plan.');
  return {id: String(id ?? `x${realTime}`), kind: 'purse-convert', approval: 'gm', moved: true, userId: str(user?.id), userName: str(user?.name) ?? 'Unknown',
    coin: 'ep', amount: plan.ep, to: plan.to, addSp: plan.addSp, addGp: plan.addGp, valueCp: plan.valueCp, before: {...plan.before}, after: {...plan.after},
    reason: str(reason, 300) ?? '', worldTime: num(worldTime), realTime, undone: false, undo: []};
}
export const convertLine = h => `${h.userName} converted ${h.amount} ep to ${gotText(h.addGp, h.addSp)} in the party purse (value kept: ${h.valueCp} cp)`;
/** Undo puts the ep back and removes the coins it added; refused if those coins have since left the purse. */
export function planConvertUndo(entry, coins) {
  if (entry?.kind !== 'purse-convert') throw Error('That history entry is not an electrum conversion.');
  if (entry.undone) throw Error('This conversion was already undone.');
  if (coins === undefined) return {ok: false, reason: 'The party stash no longer exists.'};
  if (!coins) return {ok: false, reason: 'The party purse has no dnd5e currency (system.currency).'};
  if (coins.gp < entry.addGp) return {ok: false, reason: `The party purse has ${coins.gp} gp, fewer than the ${entry.addGp} gp the conversion added.`};
  if (coins.sp < entry.addSp) return {ok: false, reason: `The party purse has ${coins.sp} sp, fewer than the ${entry.addSp} sp the conversion added.`};
  return {ok: true, reason: '', next: {ep: coins.ep + entry.amount, sp: coins.sp - entry.addSp, gp: coins.gp - entry.addGp}};
}
export function applyConvertUndo(entry, result, {user, realTime = Date.now()} = {}) {
  const attempt = {userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', realTime, ok: result.ok, reason: result.reason ?? ''};
  return {...entry, undone: entry.undone || result.ok, undo: [...(entry.undo ?? []), attempt]};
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

/* ---- 0.15.0: shops. Pure rules for the coming Shopping feature (no UI, nothing saved yet). All money is whole copper.
   While electrum is off, ep is never spent, counted, shown or given; ep a balance already holds is left alone. Change is
   never given in ep. Selling to a shop follows design §7c (S1–S9). ---- */
export const SHOP_ID_PREFIXES = Object.freeze(['SHOP', 'SVC', 'MLIST']);
export const SHOP_SCHEMA = 'ag-utilities-shop/1', SERVICE_SCHEMA = 'ag-utilities-service/1';
export const LINE_FLAVOUR_MAX = 300, SHOP_FLAVOUR_MAX = 1000, MERCHANT_NAME_MAX = 120;
export const NOT_WHOLE_CP = "That price isn't a whole number of copper.";
export const NO_CHANGE = "The merchant can't make change for this. Pay with the other purse, or ask the GM.";
export const SHOP_REFUSALS = Object.freeze({notOpen: 'This shop is not open for you.', changed: 'The shop changed. Look again.',
  soldOut: 'Sold out. Nothing was charged.', quantity: 'Choose a whole number of 1 or more.'});
/** Coins change is given in, largest first. Never ep. */
export const CHANGE_COINS = Object.freeze(['pp', 'gp', 'sp', 'cp']);
const refuse = (reason, extra = {}) => ({ok: false, reason, ...extra});
const byValueDesc = list => [...list].sort((a, b) => CP_VALUE[b] - CP_VALUE[a]);
/** Whole, non-negative counts for `list` (missing, blank, negative or broken counts read as 0). */
const coinSet = (coins, list) => Object.fromEntries(list.map(c => { const n = Math.floor(Number(coins?.[c])); return [c, Number.isFinite(n) && n > 0 ? n : 0]; }));

/** `SHOP-COPPER-KETTLE` from "The Copper Kettle"; `-2`, `-3`… while the id is taken or retired. */
export function shopIdFromName(name, taken = [], prefix = 'SHOP', retired = []) {
  if (!SHOP_ID_PREFIXES.includes(prefix)) throw new TypeError(`Id prefix must be one of ${SHOP_ID_PREFIXES.join(', ')}.`);
  let slug = String(name ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  slug = slug.replace(/^THE-(?=.)/, '');
  if (slug.length > 60) slug = slug.slice(0, 60).replace(/-[^-]*$/, '') || slug.slice(0, 60);
  const base = `${prefix}-${slug || 'NEW'}`, used = new Set([...(taken ?? []), ...(retired ?? [])].map(String));
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}-${n}`)) return `${base}-${n}`;
}
/** Prefix + upper-case letters, digits and single hyphens. */
export const validId = (id, prefix) => typeof id === 'string' && new RegExp(`^${prefix}(-[A-Z0-9]+)+$`).test(id);

/** `{value, denomination}` → whole copper (1 ep = 50 cp). Throws when it isn't whole copper or is below 0. */
export function priceToCp({value, denomination = 'gp'} = {}) {
  if (!COINS.includes(denomination)) throw Error(`Coin must be one of ${COINS.join(', ')}.`);
  const v = Number(value);
  if (value === '' || value === null || !Number.isFinite(v) || v < 0) throw Error('A price must be a number from 0.');
  const cp = v * CP_VALUE[denomination], whole = Math.round(cp);
  if (Math.abs(cp - whole) > 1e-6) throw Error(NOT_WHOLE_CP);
  return whole;
}
/** "15 sp" when it divides, else mixed from the price coin down ("1 gp 5 sp"). ep is shown as sp while electrum is off. */
export function shopPriceText(cp, coin = 'gp', {electrum = false} = {}) {
  let c = COINS.includes(coin) ? coin : 'gp';
  if (c === 'ep' && !electrum) c = 'sp';
  const n = Math.max(0, Math.round(Number(cp) || 0));
  if (n % CP_VALUE[c] === 0) return `${n / CP_VALUE[c]} ${c}`;
  const parts = [], lead = Math.floor(n / CP_VALUE[c]);
  if (lead) parts.push(`${lead} ${c}`);
  let rest = n - lead * CP_VALUE[c];
  for (const d of ['sp', 'cp']) if (CP_VALUE[d] < CP_VALUE[c]) { const k = Math.floor(rest / CP_VALUE[d]); if (k) parts.push(`${k} ${d}`); rest -= k * CP_VALUE[d]; }
  return parts.join(' ');
}
/** "2 gp 5 sp", largest coin first; "nothing" for none. */
export const coinsText = coins => byValueDesc(COINS).filter(c => Number(coins?.[c]) > 0).map(c => `${coins[c]} ${c}`).join(' ') || 'nothing';
/*
 * 0.24.0: the shared coin markup. Every place that shows coins (shop and merchant purses, the party purse, the Bank,
 * prices, previews and chat cards) uses these, so styles/utilities.css gives every coin the same icon, metal glow and
 * centred text. Electrum appears only where the caller shows it (shownCoins: while Use electrum is on, or dimmed
 * while a purse still holds some).
 */
const coinIcon = coin => `<span class="agu-coin__icon" aria-hidden="true">${escapeHTML(String(coin).slice(0, 1).toUpperCase())}</span>`;
/**
 * One coin entry, on one line: the coin's icon, its name, the amount ("Copper 124"). 0.28.0: no abbreviation; the icon
 * is named (role img) so the coin is never told by its colour alone. `off`: electrum held while electrum is off.
 */
export function coinBoxHTML(coin, value, {off = false, note = ''} = {}) {
  const E = escapeHTML, label = COIN_LABELS[coin] ?? coin, n = value ?? 0;
  return `<div class="agu-coin agu-coin--${E(coin)}${off ? ' agu-coin--off' : ''}" data-coin="${E(coin)}" role="group" aria-label="${E(label)}: ${E(n)}${note ? ` (${E(note)})` : ''}"><span class="agu-coin__icon" role="img" aria-label="${E(label)} coin">${E(String(coin).slice(0, 1).toUpperCase())}</span><span class="agu-coin__label">${E(label)}</span><strong class="agu-coin__value">${E(n)}</strong></div>`;
}
/** A row of coin boxes for a purse (the coins shownCoins lists; electrum dimmed while it is off but still held). */
export function coinStripHTML(coins, electrum = false) {
  const stranded = strandedElectrum(coins, electrum);
  return `<div class="agu-coins">${shownCoins(coins, electrum).map(c => coinBoxHTML(c, coins?.[c] ?? 0, {off: c === 'ep' && stranded, note: c === 'ep' && stranded ? 'electrum is off' : ''})).join('')}</div>`;
}
/** One inline coin chip ("12 gp"), same icon and glow as the boxes. */
export const coinChipHTML = (coin, n) => `<span class="agu-coin-chip agu-coin--${escapeHTML(coin)}" data-coin="${escapeHTML(coin)}">${coinIcon(coin)}<span>${escapeHTML(n)} ${escapeHTML(coin)}</span></span>`;
/** An amount text ("1 gp 5 sp", from shopPriceText or coinsText) as coin chips; any other words stay as escaped text. */
export function coinChipsHTML(text) {
  const parts = String(text ?? '').split(/\b(\d+(?:\.\d+)?\s(?:cp|sp|ep|gp|pp))\b/);
  const out = parts.map((p, i) => { if (i % 2) { const [n, c] = p.split(/\s/); return coinChipHTML(c, n); } return escapeHTML(p); }).join('');
  return parts.length > 1 ? `<span class="agu-coin-chips">${out}</span>` : out;
}
/**
 * `amountCp` in coins, largest first, from `coins` (default pp, gp, sp, cp). `till` limits what is available
 * (null = unlimited). Returns the coins, or null when the till can't make the amount exactly.
 */
export function coinsForAmount(amountCp, {till = null, coins = CHANGE_COINS} = {}) {
  const out = {};let left = amountCp;
  if (!Number.isInteger(left) || left < 0) return null;
  for (const c of byValueDesc(coins)) {
    const n = Math.min(till ? coinSet(till, [c])[c] : Infinity, Math.floor(left / CP_VALUE[c]));
    out[c] = n; left -= n * CP_VALUE[c];
  }
  return left === 0 ? out : null;
}

const optWhole = (v, msg) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0) throw Error(msg);
  return n;
};
const STOCK_MSG = 'Stock must be a whole number from 0, or blank for unlimited.';
/** One shop line as stored. Prices come as `priceCp` or `price: {value, denomination}`; cost as `costCp` or `cost`. */
export function normalizeLine(raw = {}, {randomId} = {}) {
  const lineId = typeof raw.lineId === 'string' && raw.lineId ? raw.lineId : typeof randomId === 'function' ? `ln_${randomId()}` : null;
  if (!lineId) throw new TypeError('A shop line needs a lineId.');
  const priceCp = raw.priceCp !== undefined && raw.priceCp !== null ? Number(raw.priceCp) : raw.price ? priceToCp(raw.price) : 0;
  if (!Number.isInteger(priceCp) || priceCp < 0) throw Error(NOT_WHOLE_CP);
  const costCp = raw.costCp !== undefined && raw.costCp !== null ? Number(raw.costCp) : raw.cost ? priceToCp(raw.cost) : null;
  if (costCp !== null && (!Number.isInteger(costCp) || costCp < 0)) throw Error(NOT_WHOLE_CP);
  const flavour = String(raw.flavour ?? '').trim();
  if (flavour.length > LINE_FLAVOUR_MAX) throw Error(`Item flavour text can be up to ${LINE_FLAVOUR_MAX} characters.`);
  const stock = optWhole(raw.stock, STOCK_MSG), start = raw.stockStart === undefined ? stock : optWhole(raw.stockStart, STOCK_MSG);
  const coin = COINS.includes(raw.priceCoin) ? raw.priceCoin : COINS.includes(raw.price?.denomination) ? raw.price.denomination : 'gp';
  return {lineId, itemId: str(raw.itemId) || null, itemUuid: str(raw.itemUuid, 400) || null, priceCp, priceCoin: coin, flavour, stock, stockStart: start,
    hidden: raw.hidden === true, costCp, sort: Number.isFinite(Number(raw.sort)) ? Number(raw.sort) : 0, ...(raw.soldIn === true ? {soldIn: true} : {}),
    ...(typeof raw.importKey === 'string' && raw.importKey ? {importKey: raw.importKey.slice(0, 420)} : {}),
    ...(raw.item && typeof raw.item === 'object' ? {item: raw.item} : {}), ...(Array.isArray(raw.contents) ? {contents: raw.contents} : {})};
}
/** A shop purse: null = none (unlimited cash), else whole coins ≥ 0. ep is refused while electrum is off. */
export function normalizePurse(coins, {electrum = false} = {}) {
  if (coins === null || coins === undefined) return null;
  if (typeof coins !== 'object') throw Error('Shop coins must be whole numbers from 0.');
  if (!electrum && (Number(coins.ep) || 0) !== 0) throw Error(ELECTRUM_OFF);
  return Object.fromEntries(coinChoices(electrum).map(c => {
    const v = coins[c] === undefined || coins[c] === '' || coins[c] === null ? 0 : Number(coins[c]);
    if (!Number.isInteger(v) || v < 0 || v > GOLD_MAX) throw Error('Shop coins must be whole numbers from 0.');
    return [c, v];
  }));
}
export const SHOP_BUYS_DEFAULT = Object.freeze({enabled: false, percent: 50, types: Object.freeze([])});
const normalizePresented = p => (p && (p.mode === 'all' || p.mode === 'users')
  ? {mode: p.mode, userIds: p.mode === 'users' ? [...new Set((p.userIds ?? []).filter(u => typeof u === 'string' && u))] : [], since: num(p.since), by: str(p.by)} : null);
/**
 * 0.24.0: the Actor a merchant's name and art were taken from, kept only as a reference note ({uuid, id, name}); the
 * name and art fields stay the source of truth, so a deleted Actor never breaks the shop. null when there is none.
 */
export const merchantActorRef = a => {
  if (!a || typeof a !== 'object') return null;
  const uuid = str(a.uuid, 400) || null, id = str(a.id, 100) || null;
  return uuid || id ? {uuid, id, name: str(a.name, MERCHANT_NAME_MAX) ?? ''} : null;
};
/**
 * 0.47.0 merchant tokens: the world Actor ('Actor.<id>') whose token opens this shop or service. Lives on the shop record only (Utilities owns
 * shop state), never as a flag on the Actor, and never in the import file or the export (a world uuid is not canonical). A missing field
 * means no link. A bad value is refused with a plain message; nothing is guessed.
 */
export const MERCHANT_ACTOR_UUID_RE = /^Actor\.[A-Za-z0-9]{1,64}$/;
export const merchantActorUuidOf = v => {
  if (v === undefined || v === null || v === '') return null;
  const s = typeof v === 'string' ? v.trim() : '';
  if (!MERCHANT_ACTOR_UUID_RE.test(s)) throw Error('The merchant token Actor must be an Actor from the Actors sidebar.');
  return s;
};
/** The shop or service (other than `exceptId`) already linked to this Actor, or null. */
/**
 * 0.48.0: a shop or service can be fronted by several Actors, so the link is a list, `merchantActorUuids`. The 0.47.0 single field
 * `merchantActorUuid` is still read as a one-item list (no migration); every new write stores the list and drops the single field.
 * This reader never throws and returns the valid world uuids, no repeats, list first.
 */
export const merchantActorUuidsOf = r => {
  const out = [];
  for (const u of [...(Array.isArray(r?.merchantActorUuids) ? r.merchantActorUuids : []), r?.merchantActorUuid]) if (typeof u === 'string' && MERCHANT_ACTOR_UUID_RE.test(u) && !out.includes(u)) out.push(u);
  return out;
};
/** The checked list for storing: every entry a world Actor uuid (a bad one is refused plainly), no repeats; the old single field is folded in. */
export const merchantActorListOf = raw => {
  if (raw?.merchantActorUuids !== undefined && raw.merchantActorUuids !== null && !Array.isArray(raw.merchantActorUuids)) throw Error('The merchant token Actors must be a list of Actors from the Actors sidebar.');
  const out = [];
  for (const u of [...(raw?.merchantActorUuids ?? []), raw?.merchantActorUuid]) { const v = merchantActorUuidOf(u); if (v && !out.includes(v)) out.push(v); }
  return out;
};
/** The shop or service (other than `exceptId`) already linked to this Actor, or null. */
export const merchantLinkOwner = (records, uuid, exceptId = null) => (uuid ? (records ?? []).find(r => r && r.id !== exceptId && merchantActorUuidsOf(r).includes(uuid)) ?? null : null);
/**
 * 0.48.0: the canonical NPC ids (NPC-*) of the people who run a shop or service, from the pack record's own structured data: every
 * `related` ref whose target_id starts with NPC-, in order, no repeats. Kept on the record as `merchantNpcIds`; never read from a name.
 * Used only by "Link merchant actors…". [] when there are none; a malformed NPC- id is refused with a plain message.
 */
export const NPC_ID_RE = /^NPC(-[A-Z0-9]+)+$/;
export const merchantNpcIdOf = v => {
  if (v === undefined || v === null || v === '') return null;
  const s = typeof v === 'string' ? v.trim() : '';
  if (!NPC_ID_RE.test(s)) throw Error('The merchant NPC id must be an NPC-* id in upper case.');
  return s;
};
export const merchantNpcIdListOf = v => {
  if (v !== undefined && v !== null && !Array.isArray(v)) throw Error('The merchant NPC ids must be a list.');
  const out = [];
  for (const x of v ?? []) { const id = merchantNpcIdOf(x); if (id && !out.includes(id)) out.push(id); }
  return out;
};
/** The merchant NPC ids a pack record names in its refs ({relation:'related', target_id:'NPC-…'}). Other relations and ids are ignored. */
export const npcIdsFromRefs = refs => merchantNpcIdListOf((Array.isArray(refs) ? refs : []).filter(r => r?.relation === 'related' && typeof r.target_id === 'string' && r.target_id.startsWith('NPC-')).map(r => r.target_id));
/**
 * 0.48.0: the plan for "Link merchant actors…". For every shop or service, the world Actors it should be fronted by that it does not have
 * yet, from structured data only: (a) the Actor reference note the editor keeps (merchant.actor.uuid) when it is a world Actor that still
 * exists, (b) every merchantNpcIds entry matched to the world Actors carrying that General Manager source id. Nothing is guessed from a name.
 * Linking only ever adds: Actors a shop already has stay. `records` are shops and known services; `actorByUuid(uuid)` gives a world Actor or
 * null; `actorsByNpcId(id)` the world Actors with that source id. Never writes. A row exists for each record with something to add or say:
 * {id, kind, name, merchantName, status: 'ready' | 'skipped' | 'unmatched', actors: [{uuid, name, source: 'editor' | 'npc-id'}], notes: [], reason}.
 * 'ready' has at least one Actor to add (notes name any others left out and why); 'skipped' had candidates but every one was refused;
 * 'unmatched' had none. One Actor, one shop: an Actor another shop already has, or that two shops in this plan resolve to, is left out of both.
 */
export function planMerchantLinks(records, {actorByUuid = () => null, actorsByNpcId = () => []} = {}) {
  const all = (records ?? []).filter(r => r && typeof r.id === 'string'), owner = new Map();
  for (const r of all) for (const u of merchantActorUuidsOf(r)) if (!owner.has(u)) owner.set(u, r);
  const rows = [];
  for (const r of all) {
    const have = merchantActorUuidsOf(r), cands = [], notes = [];
    const add = (a, source) => { if (a && !have.includes(a.uuid) && !cands.some(c => c.uuid === a.uuid)) cands.push({uuid: a.uuid, name: a.name ?? '', source}); };
    const noteRaw = typeof r.merchant?.actor?.uuid === 'string' ? r.merchant.actor.uuid : '';
    let noteMissing = '';
    if (noteRaw) {
      if (!MERCHANT_ACTOR_UUID_RE.test(noteRaw)) noteMissing = 'The Actor saved in the shop editor is not a world Actor.';
      else { const a = actorByUuid(noteRaw); if (a) add(a, 'editor'); else noteMissing = 'The Actor saved in the shop editor is not in this world.'; }
    }
    const ids = merchantNpcIdListOf(r.merchantNpcIds ?? []), missing = [];
    let ambiguous = false;
    for (const id of ids) {
      const hit = [...(actorsByNpcId(id) ?? [])].filter(x => x && MERCHANT_ACTOR_UUID_RE.test(String(x.uuid)));
      if (hit.length > 1) { ambiguous = true; notes.push(`More than one Actor in this world has the NPC id ${id}; none was used.`); continue; }
      if (!hit.length) { missing.push(id); continue; }
      add(hit[0], 'npc-id');
    }
    const row = {id: r.id, kind: r.kind === 'service' ? 'service' : 'shop', name: r.name ?? '', merchantName: r.merchant?.name ?? '', status: 'unmatched', actors: cands, notes, reason: ''};
    if (cands.length) { for (const id of missing) notes.push(`NPC ${id} is not in this world.`); rows.push(row); continue; }
    if (have.length) continue; // already fronted, nothing to add
    row.reason = ambiguous ? notes.join(' ') : ids.length ? (ids.length === 1 ? 'NPC not in this world.' : 'None of its NPCs are in this world.') : noteMissing || 'No NPC id on this shop.';
    if (ambiguous) { row.status = 'skipped'; row.notes = []; }
    rows.push(row);
  }
  const wanted = new Map();
  for (const row of rows) for (const a of row.actors) wanted.set(a.uuid, [...(wanted.get(a.uuid) ?? []), row]);
  for (const row of rows) {
    if (!row.actors.length) continue;
    const keep = [];
    for (const a of row.actors) {
      const held = owner.get(a.uuid), rivals = (wanted.get(a.uuid) ?? []).filter(x => x !== row);
      if (held && held.id !== row.id) row.notes.push(`${a.name || 'That Actor'} already runs ${held.name}.`);
      else if (rivals.length) row.notes.push(`${a.name || 'That Actor'} is also the match for ${rivals.map(x => x.name).join(', ')}. One Actor can run one shop.`);
      else keep.push(a);
    }
    row.actors = keep;
    row.status = keep.length ? 'ready' : 'skipped';
    if (!keep.length) row.reason = row.notes.join(' ');
  }
  return {rows, linked: all.filter(r => merchantActorUuidsOf(r).length && !rows.some(x => x.id === r.id)).length};
}
/** Throws a plain message when another shop or service already uses this Actor. One Actor, one shop. */
export function assertMerchantLinkFree(records, record) {
  for (const u of merchantActorUuidsOf(record)) {
    const owner = merchantLinkOwner(records, u, record?.id);
    if (owner) throw Error(`That Actor already runs ${owner.name}. One Actor can be linked to one shop. Clear the other link first.`);
  }
}
/**
 * The world Actor uuid a token stands for: a linked token's Actor, or an unlinked token's base (world) Actor. null when there is none
 * (no Actor, or a token whose base Actor is gone), so such a token is never treated as a merchant.
 */
export function baseActorUuid(actor) {
  try {
    if (!actor) return null;
    const base = actor.isToken ? (actor.baseActor ?? null) : actor;
    const uuid = base?.uuid ?? (actor.isToken && actor.token?.actorId ? `Actor.${actor.token.actorId}` : null);
    return typeof uuid === 'string' && MERCHANT_ACTOR_UUID_RE.test(uuid) ? uuid : null;
  } catch { return null; }
}
const textField = (v, max, label) => { const s = String(v ?? '').trim(); if (s.length > max) throw Error(`${label} can be up to ${max} characters.`); return s; };
const shared = (raw, prefix, label) => {
  if (!validId(raw.id, prefix)) throw Error(`${label} id must be ${prefix}- and upper-case letters, digits and single hyphens.`);
  const name = textField(raw.name, MERCHANT_NAME_MAX, `${label} name`);
  if (!name) throw Error(`A ${label.toLowerCase()} needs a name.`);
  const actor = merchantActorRef(raw.merchant?.actor), settlement = textField(raw.settlement, MERCHANT_NAME_MAX, 'Settlement'), links = merchantActorListOf(raw), npcIds = merchantNpcIdListOf(raw.merchantNpcIds);
  return {id: raw.id, name, merchant: {name: textField(raw.merchant?.name, MERCHANT_NAME_MAX, 'Merchant name'), img: str(raw.merchant?.img, 400) ?? '', ...(actor ? {actor} : {})},
    flavour: textField(raw.flavour, SHOP_FLAVOUR_MAX, 'Flavour text'), locationId: str(raw.locationId)?.trim() || null, ...(settlement ? {settlement} : {}), ...(links.length ? {merchantActorUuids: links} : {}), ...(npcIds.length ? {merchantNpcIds: npcIds} : {}), gmNotes: String(raw.gmNotes ?? ''),
    presented: normalizePresented(raw.presented), rev: Number.isInteger(raw.rev) && raw.rev >= 0 ? raw.rev : 0,
    createdAt: num(raw.createdAt) ?? 0, updatedAt: num(raw.updatedAt) ?? 0, updatedBy: str(raw.updatedBy)};
};
/** A full shop record as stored (GM data). Throws on anything it can't keep safely; never drops money. */
export function normalizeShop(raw = {}, {electrum = false} = {}) {
  const base = shared(raw, 'SHOP', 'Shop'), purse = normalizePurse(raw.purse, {electrum});
  const purseStart = raw.purseStart === undefined ? (purse ? {...purse} : null) : normalizePurse(raw.purseStart, {electrum});
  const b = raw.buys ?? {}, percent = b.percent === undefined ? 50 : Number(b.percent);
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) throw Error('Buy percent must be a whole number from 1 to 100.');
  const lines = (Array.isArray(raw.lines) ? raw.lines : []).map(l => normalizeLine(l)), ids = new Set();
  for (const l of lines) { if (ids.has(l.lineId)) throw Error(`Two lines share the id ${l.lineId}.`); ids.add(l.lineId); }
  return {schema: SHOP_SCHEMA, ...base, purse, purseStart, showPurse: raw.showPurse !== false,
    buys: {enabled: b.enabled === true, percent, types: [...new Set((Array.isArray(b.types) ? b.types : []).filter(t => typeof t === 'string' && t))]}, lines};
}

/* Services: one registry entry per type. Only the Bank for now. */
export const BANK_DEPRECATED = 'Bank services are deprecated (exchange only): players change coins in Party Inventory → Party Fund. A Bank still imports and works.';
export const SERVICE_TYPES = Object.freeze({
  // 0.25.0: deprecated. Players change coins in Party Inventory → Party Fund; a Bank keeps importing and working (exchange only).
  bank: Object.freeze({id: 'bank', label: 'Bank', defaults: () => ({feePercent: 0}), deprecated: BANK_DEPRECATED,
    checkSettings(s = {}) {
      const fee = s.feePercent === undefined ? 0 : Number(s.feePercent);
      if (!Number.isInteger(fee) || fee < 0 || fee > 50) throw Error('The bank fee must be a whole number from 0 to 50.');
      return {feePercent: fee};
    }})
});
/** A service record as stored. An unknown type is kept untouched (a later Utilities may know it). */
export function normalizeService(raw = {}) {
  const base = shared(raw, 'SVC', 'Service'), type = String(raw.service?.type ?? ''), known = SERVICE_TYPES[type];
  const settings = known ? known.checkSettings({...known.defaults(), ...(raw.service?.settings ?? {})}) : (raw.service?.settings ?? {});
  return {schema: SERVICE_SCHEMA, kind: 'service', ...base, service: {type, settings}, known: !!known};
}

/**
 * The payment for `totalCp` from `hold` (the payer's coins). Price coin first, then smaller coins, then the smallest
 * larger coin that covers what is left. Change comes from the till (shop purse + the coins just handed over), largest
 * first, never ep; `shopPurse: null` = unlimited change. If the till can't make change, an exact payment (largest first)
 * is tried. `exact` = no change needed. `pay`/`back` are the net coins per coin (none goes out and straight back); `after`/`shopAfter` list only the
 * coins in play, so ep held while electrum is off is left out and stays as it is. Nothing goes below 0 on either side.
 */
export function planShopPayment({hold, totalCp, priceCoin = 'gp', shopPurse = null, electrum = false} = {}) {
  if (!hold || typeof hold !== 'object') return refuse("Those coins can't be read (no dnd5e currency).");
  if (!Number.isInteger(totalCp) || totalCp < 0) return refuse(NOT_WHOLE_CP);
  const use = coinChoices(electrum), have = coinSet(hold, use), till0 = shopPurse ? coinSet(shopPurse, use) : null;
  const start = use.includes(priceCoin) ? priceCoin : priceCoin === 'ep' ? 'sp' : null;
  if (!start) throw new TypeError(`Coin must be one of ${COINS.join(', ')}.`);
  const haveCp = coinValueCp(have);
  if (haveCp < totalCp) return refuse(`Not enough coins: ${shopPriceText(totalCp, start, {electrum})} needed, ${shopPriceText(haveCp, 'gp', {electrum})} held.`);
  let given = Object.fromEntries(use.map(c => [c, 0])), rem = totalCp;
  for (const c of byValueDesc(use.filter(c => CP_VALUE[c] <= CP_VALUE[start]))) {
    const n = Math.min(have[c], Math.floor(rem / CP_VALUE[c])); given[c] += n; rem -= n * CP_VALUE[c];
  }
  while (rem > 0) {
    const left = use.filter(c => have[c] > given[c]), cover = left.filter(c => CP_VALUE[c] >= rem);
    if (cover.length) { const c = cover.sort((a, b) => CP_VALUE[a] - CP_VALUE[b])[0]; given[c] += 1; rem -= CP_VALUE[c]; continue; }
    const c = byValueDesc(left)[0], n = Math.min(have[c] - given[c], Math.floor(rem / CP_VALUE[c]));
    given[c] += n; rem -= n * CP_VALUE[c];
  }
  let back = coinsForAmount(-rem, {till: till0 && Object.fromEntries(CHANGE_COINS.map(c => [c, till0[c] + given[c]]))}), exact = rem === 0;
  if (!back) {
    const ex = coinsForAmount(totalCp, {till: have, coins: use});
    if (!ex) return refuse(NO_CHANGE, {noChange: true});
    given = ex; back = {}; exact = true;
  }
  const net = Object.fromEntries(use.map(c => [c, (back[c] ?? 0) - given[c]]));
  const pay = Object.fromEntries(use.map(c => [c, Math.max(0, -net[c])])), backNet = Object.fromEntries(use.map(c => [c, Math.max(0, net[c])]));
  return {ok: true, exact, totalCp, pay, back: backNet, after: Object.fromEntries(use.map(c => [c, have[c] + net[c]])),
    shopAfter: till0 ? Object.fromEntries(use.map(c => [c, till0[c] - net[c]])) : null};
}

/** Whether the shop is presented to this user right now. A merchant list never counts. */
export const presentedTo = (shop, userId) => !!shop?.presented && (shop.presented.mode === 'all' || (shop.presented.userIds ?? []).includes(userId));
/** Design §7 "Who may buy" 2–4 on the GM's own record. Player Access, ownership and the vote are checked by the caller. */
export function checkPurchase({shop, lineId, quantity, rev, userId} = {}) {
  if (!presentedTo(shop, userId)) return refuse(SHOP_REFUSALS.notOpen);
  const line = (shop.lines ?? []).find(l => l.lineId === lineId);
  if (!line || line.hidden || rev !== (shop.rev ?? 0)) return refuse(SHOP_REFUSALS.changed);
  if (line.stock === 0) return refuse(SHOP_REFUSALS.soldOut, {soldOut: true});
  const q = Number(quantity);
  if (quantity === '' || quantity === null || !Number.isInteger(q) || q < 1) return refuse(SHOP_REFUSALS.quantity);
  if (line.stock !== null && line.stock !== undefined && q > line.stock) return refuse(`Only ${line.stock} left. Nothing was charged.`);
  return {ok: true, line, quantity: q, totalCp: line.priceCp * q, stockAfter: line.stock === null || line.stock === undefined ? null : line.stock - q};
}

/**
 * Bank (§7b): the player asks to receive `receive` of `to` and pays in `from` at the standard rates, exactly.
 * The fee (0–50 %) is in the from coin, rounded up, on top. `hold` is the chosen actor's coins.
 */
export function bankQuote({hold, from, to, receive, feePercent = 0, electrum = false} = {}) {
  const use = coinChoices(electrum);
  for (const c of [from, to]) if (!use.includes(c)) return refuse(c === 'ep' ? ELECTRUM_OFF : `Choose a coin: ${use.join(', ')}.`);
  if (from === to) return refuse('Choose two different coins.');
  const r = Number(receive);
  if (receive === '' || receive === null || !Number.isInteger(r) || r < 1 || r > GOLD_MAX) return refuse('Ask for a whole number of coins, 1 or more.');
  const fee = Number(feePercent);
  if (!Number.isInteger(fee) || fee < 0 || fee > 50) return refuse('The bank fee must be a whole number from 0 to 50.');
  const value = r * CP_VALUE[to];
  if (value % CP_VALUE[from]) { const g = (a, b) => (b ? g(b, a % b) : a); return refuse(`Ask for a multiple of ${CP_VALUE[from] / g(CP_VALUE[from], CP_VALUE[to])} ${to}`); }
  if (!hold || typeof hold !== 'object') return refuse("Those coins can't be read (no dnd5e currency).");
  const give = value / CP_VALUE[from], feeCoins = Math.floor((give * fee + 99) / 100), total = give + feeCoins, h = coinSet(hold, [from, to]);
  if (h[from] < total) return refuse(`Not enough ${coinWord(from)}: ${h[from]} ${from} held, ${total} ${from} needed.`);
  return {ok: true, from, to, give, fee: feeCoins, total, receive: r, fromBefore: h[from], fromAfter: h[from] - total, toBefore: h[to], toAfter: h[to] + r};
}

/** Removes `<section class="secret">…</section>` blocks from item HTML. */
export const stripSecrets = html => String(html ?? '').replace(/<section\b[^>]*\bclass\s*=\s*["'][^"']*\bsecret\b[^"']*["'][^>]*>[\s\S]*?<\/section>/gi, '');
/** The place players see: the revealed linked location, else (no link at all) the settlement the GM typed. */
const shownPlace = (rec, locationName) => locationName || (!rec.locationId && rec.settlement ? rec.settlement : null);
const projectBase = (rec, locationName, place = shownPlace(rec, locationName), placeKey = '') => ({id: rec.id, name: rec.name, merchant: {name: rec.merchant?.name ?? '', img: rec.merchant?.img ?? ''},
  flavour: rec.flavour ?? '', ...(place ? {location: {name: String(place)}} : {}),
  // 0.35.0: the linked place's player-facing key (its map-pin key in Locations, never its LOC id), only while its name is shown too
  // (revealed to everyone), so Locations can list the shop on that place's card.
  ...(locationName && placeKey ? {placeKey: String(placeKey)} : {}), ...(merchantActorUuidsOf(rec).length ? {merchantActorUuids: merchantActorUuidsOf(rec)} : {}), rev: rec.rev ?? 0});
const TIP_DROP = ['container', 'identifier'];
/**
 * 0.24.0: the item data a player's tooltip and item sheet are built from, for one shown line. Only what the shop
 * shows: name and description as the player sees them (unidentified ones only), secret sections removed, the price
 * set to the shop's price, and no flags, effects, ids, ownership, folder or stats. Never the cost or GM notes (those
 * are on the line, not the item).
 */
export function playerTipItem(line, {electrum = false} = {}) {
  const it = line?.item ?? {}, sys = structuredClone(it.system ?? {}), unid = sys.identified === false;
  for (const k of TIP_DROP) delete sys[k];
  const desc = unid ? sys.unidentified?.description : sys.description?.value;
  sys.description = {value: stripSecrets(desc), chat: unid ? '' : stripSecrets(sys.description?.chat)};
  if (unid) sys.unidentified = {name: shopLineName(line), description: stripSecrets(sys.unidentified?.description)};
  const coin = line?.priceCoin === 'ep' && !electrum ? 'sp' : COINS.includes(line?.priceCoin) ? line.priceCoin : 'gp';
  sys.price = {value: Number(((Number(line?.priceCp) || 0) / perPurchase(line) / CP_VALUE[coin]).toFixed(4)), denomination: coin};
  return {name: shopLineName(line), type: String(it.type ?? 'loot'), img: typeof it.img === 'string' ? it.img : '', system: sys};
}
/** 0.24.0: lines grouped by their category (item type label), groups A–Z, lines in their own order: [{category, lines}]. */
export function groupByCategory(lines, categoryOf = l => l.type) {
  const groups = new Map();
  for (const l of lines ?? []) { const c = String(categoryOf(l) || 'Other'); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(l); }
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([category, list]) => ({category, lines: list}));
}
/**
 * The player view of a shop (§5). Never contains hidden lines, costCp, gmNotes, itemId, itemUuid, item snapshots
 * (each line's `tip` is the trimmed copy from playerTipItem), purseStart, presented, the merchant's Actor or sales; `purse` only when the shop has one and showPurse is on. `locationName` only when
 * Locations says it is revealed (the caller decides). `typeLabel` turns a dnd5e item type into its label.
 */
export function projectShop(shop, {electrum = false, locationName = null, placeKey = '', typeLabel = t => t} = {}) {
  const lines = [...(shop?.lines ?? [])].filter(l => !l.hidden).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).map(l => {
    const it = l.item ?? {}, sys = it.system ?? {}, unid = sys.identified === false;
    return {lineId: l.lineId, name: String((unid && sys.unidentified?.name) || it.name || 'Unnamed Item'), img: typeof it.img === 'string' ? it.img : '',
      type: typeLabel(it.type ?? 'item'), per: Number(sys.quantity) > 0 ? Number(sys.quantity) : 1, priceCp: l.priceCp,
      priceCoin: l.priceCoin === 'ep' && !electrum ? 'sp' : l.priceCoin ?? 'gp', priceText: shopPriceText(l.priceCp, l.priceCoin, {electrum}), flavour: l.flavour ?? '', stock: l.stock ?? null, soldOut: l.stock === 0,
      description: stripSecrets(unid ? sys.unidentified?.description : sys.description?.value), tip: playerTipItem(l, {electrum})};
  });
  const purse = shop?.purse && shop.showPurse !== false ? coinSet(shop.purse, coinChoices(electrum)) : null;
  // 0.19.0: what the shop buys (§7c). `purse` says only whether the merchant's coins are shown, hidden or unlimited.
  const b = shop?.buys, buys = b?.enabled === true ? {percent: Number.isInteger(b.percent) ? b.percent : SELL_DEFAULTS.percent,
    types: Array.isArray(b.types) && b.types.length ? SELL_DEFAULTS.types.filter(t => b.types.includes(t)) : [...SELL_DEFAULTS.types],
    purse: !shop.purse ? 'none' : shop.showPurse !== false ? 'shown' : 'hidden'} : null;
  return {...projectBase(shop, locationName, undefined, placeKey), lines, purse, buys};
}
/** The player view of a service; null for a type this version doesn't know. */
export function projectService(service, {locationName = null, placeKey = ''} = {}) {
  const type = SERVICE_TYPES[service?.service?.type];
  if (!type) return null;
  return {...projectBase(service, locationName, undefined, placeKey), kind: 'service', service: {type: type.id, label: type.label, settings: type.checkSettings(service.service.settings ?? {})}};
}

/* Selling to a shop (§7c). The S1–S9 decisions live in SELL_DEFAULTS so a change of mind is one place. */
export const SELL_DEFAULTS = Object.freeze({
  /** S1 */ shopBuysByDefault: false, percent: 50,
  /** S2: physical types a shop may buy (containers never, S7); the per-shop `buys.types` narrows this. */
  types: Object.freeze(['weapon', 'equipment', 'consumable', 'tool', 'loot']), minValueCp: 1, noSaleFlag: 'noSale',
  /** S5: no party vote when coins come in. S6: a new line is added hidden. S8: not from the party stash. */
  vote: false, newLineHidden: true, fromStash: false
});
export const SELL_REFUSALS = Object.freeze({notBuying: "This shop doesn't buy items.", notOwned: 'You can only sell items from a character you own.',
  container: "Containers can't be sold. Empty it and sell the items separately.", equipped: 'Unequip it first.',
  type: "This shop doesn't buy that kind of item.", noSale: "That item can't be sold.", noValue: 'That item has no value to this shop.',
  cantAfford: "Sorry, the vendor can't afford that."});
/** The item's own dnd5e price per unit in copper (may be a fraction of a copper), or 0. */
const unitPriceCp = item => {
  const pr = item?.system?.price, p = pr !== null && typeof pr === 'object' ? pr : {value: pr, denomination: 'gp'};
  const v = Number(p.value), d = COINS.includes(p.denomination) ? p.denomination : 'gp';
  return Number.isFinite(v) && v > 0 ? v * CP_VALUE[d] : 0;
};
/** S3: percent × the item's own price × quantity, rounded down to whole copper. */
export const sellValueCp = (item, percent = SELL_DEFAULTS.percent, quantity = 1) => Math.max(0, Math.floor(unitPriceCp(item) * quantity * percent / 100 + 1e-9));
/**
 * S1, S2, S7, S8 on fresh item data (an Item or its toObject()). `actorOwned`: the seller owns the character holding it
 * (and it is not the party stash). Pay-out is checked separately by planShopPayout.
 */
export function checkSell({shop, item, actorOwned, quantity, userId, rev} = {}) {
  if (!presentedTo(shop, userId)) return refuse(SHOP_REFUSALS.notOpen);
  if (rev !== undefined && rev !== (shop.rev ?? 0)) return refuse(SHOP_REFUSALS.changed);
  if (shop.buys?.enabled !== true) return refuse(SELL_REFUSALS.notBuying);
  if (actorOwned !== true) return refuse(SELL_REFUSALS.notOwned);
  if (item?.type === 'container') return refuse(SELL_REFUSALS.container);
  const narrowed = Array.isArray(shop.buys.types) && shop.buys.types.length ? shop.buys.types : null;
  if (!SELL_DEFAULTS.types.includes(item?.type) || (narrowed && !narrowed.includes(item.type))) return refuse(SELL_REFUSALS.type);
  if (item?.flags?.[ID]?.[SELL_DEFAULTS.noSaleFlag] === true) return refuse(SELL_REFUSALS.noSale);
  const sys = item.system ?? {};
  if (sys.equipped === true || sys.attuned === true || sys.attunement === 2) return refuse(SELL_REFUSALS.equipped);
  const have = Number(sys.quantity) > 0 ? Math.floor(Number(sys.quantity)) : 1, q = Number(quantity);
  if (quantity === '' || quantity === null || !Number.isInteger(q) || q < 1 || q > have) return refuse(`Choose a whole number from 1 to ${have}.`);
  const percent = Number.isInteger(shop.buys.percent) ? shop.buys.percent : SELL_DEFAULTS.percent, valueCp = sellValueCp(item, percent, q);
  if (unitPriceCp(item) <= 0 || valueCp < SELL_DEFAULTS.minValueCp) return refuse(SELL_REFUSALS.noValue);
  return {ok: true, quantity: q, percent, valueCp};
}
/**
 * S4: what the shop pays, largest coins first (never ep). `shopPurse: null` = unlimited money. Refused with the plain
 * vendor message when the purse holds too little or can't make the exact amount; the amount is named only when the
 * merchant's coins are shown. `gmReason` always has the detail, for the GM's whisper.
 */
export function planShopPayout({amountCp, shopPurse = null, showPurse = true, electrum = false} = {}) {
  if (!Number.isInteger(amountCp) || amountCp < 0) return refuse(NOT_WHOLE_CP);
  const pay = coinsForAmount(amountCp, {till: shopPurse});
  if (!shopPurse) return {ok: true, pay, shopAfter: null};
  const use = coinChoices(electrum), purse = coinSet(shopPurse, use), text = shopPriceText(amountCp, 'gp', {electrum});
  if (!pay) {
    const short = coinValueCp(coinSet(shopPurse, CHANGE_COINS)) < amountCp;
    return refuse(showPurse ? `Sorry, the vendor can't afford that (${text}).` : SELL_REFUSALS.cantAfford,
      {cantAfford: true, gmReason: short ? `The shop purse holds less than ${text}.` : `The shop purse can't pay exactly ${text}.`});
  }
  return {ok: true, pay, shopAfter: Object.fromEntries(use.map(c => [c, purse[c] - (pay[c] ?? 0)]))};
}
/**
 * S6: where a sold item goes. A line with the same itemId (or, with no id on either side, the same name and type)
 * that sells one at a time gets its stock raised (unlimited stays unlimited); otherwise a new hidden line at the
 * item's own price, with `item` as its snapshot (quantity 1).
 */
export function sellStockChange(shop, item, quantity = 1, {randomId} = {}) {
  const itemId = str(item?.flags?.['ashen-gate-manager']?.source?.sourceId) || null;
  const line = (shop?.lines ?? []).find(l => {
    if (Number(l.item?.system?.quantity ?? 1) !== 1) return false;
    return itemId ? l.itemId === itemId : !l.itemId && l.item?.name === item?.name && l.item?.type === item?.type;
  });
  if (line) return {kind: 'raise', lineId: line.lineId, stockBefore: line.stock ?? null, stockAfter: line.stock === null || line.stock === undefined ? null : line.stock + quantity};
  const coin = COINS.includes(item?.system?.price?.denomination) ? item.system.price.denomination : 'gp';
  const copy = snapshot(item);delete copy._id;
  copy.system = {...(copy.system ?? {}), quantity: 1, equipped: false, attuned: false, container: null};
  return {kind: 'add', line: normalizeLine({itemId, itemUuid: null, priceCp: Math.floor(unitPriceCp(item) + 1e-9), priceCoin: coin === 'ep' ? 'sp' : coin,
    stock: quantity, hidden: SELL_DEFAULTS.newLineHidden, soldIn: true, sort: Math.max(0, ...(shop?.lines ?? []).map(l => Number(l.sort) || 0)) + 10, item: copy}, {randomId})};
}

/* History (stash History and the sales log), same style as purseEntry / purseLine. */
export const SHOP_HISTORY_KINDS = Object.freeze(['shop-purchase', 'shop-sale', 'bank-exchange']);
const payFromOk = p => { if (!['purse', 'actor'].includes(p)) throw new TypeError("payFrom must be 'purse' or 'actor'."); return p; };
const coinCopy = c => (c && typeof c === 'object' ? Object.fromEntries(COINS.filter(k => k in c).map(k => [k, num(c[k]) ?? 0])) : null);
/** A purchase. `plan` from planShopPayment; `coinsBefore`/`shopPurseBefore` are what it was planned from. */
export function shopPurchaseEntry({id, shop, line, itemName, quantity = 1, payFrom, payer, actor, user, approval = 'not-required', plan, coinsBefore, shopPurseBefore = null,
  createdItemIds = [], electrum = false, worldTime = null, realTime = Date.now()} = {}) {
  if (!HISTORY_APPROVALS.includes(approval)) throw new TypeError('Unknown history approval.');
  if (!plan?.ok) throw new TypeError('A purchase entry needs a payment plan.');
  return {id: String(id ?? `s${realTime}`), kind: 'shop-purchase', shopId: str(shop?.id), shopName: str(shop?.name) ?? 'Shop', lineId: str(line?.lineId),
    itemName: str(itemName) ?? 'Unnamed Item', quantity, totalCp: plan.totalCp, totalText: shopPriceText(plan.totalCp, line?.priceCoin, {electrum}),
    payFrom: payFromOk(payFrom), payerId: str(payer?.id), payerName: str(payer?.name), actorId: str(actor?.id), actorName: str(actor?.name),
    userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', approval, exact: plan.exact === true, pay: coinCopy(plan.pay), back: coinCopy(plan.back),
    coinsBefore: coinCopy(coinsBefore), coinsAfter: coinCopy(plan.after), shopPurseBefore: coinCopy(shopPurseBefore), shopPurseAfter: coinCopy(plan.shopAfter),
    createdItemIds: (createdItemIds ?? []).filter(x => typeof x === 'string'), worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/** A sale to a shop. `check` from checkSell, `payout` from planShopPayout, `stock` from sellStockChange. */
export function shopSaleEntry({id, shop, itemName, check, payout, stock = null, payTo, receiver, actor, user, coinsBefore = null, shopPurseBefore = null,
  electrum = false, worldTime = null, realTime = Date.now()} = {}) {
  if (!check?.ok || !payout?.ok) throw new TypeError('A sale entry needs a sell check and a payout.');
  return {id: String(id ?? `s${realTime}`), kind: 'shop-sale', shopId: str(shop?.id), shopName: str(shop?.name) ?? 'Shop', itemName: str(itemName) ?? 'Unnamed Item',
    quantity: check.quantity, percent: check.percent, totalCp: check.valueCp, totalText: shopPriceText(check.valueCp, 'gp', {electrum}),
    payTo: payFromOk(payTo), receiverId: str(receiver?.id), receiverName: str(receiver?.name), actorId: str(actor?.id), actorName: str(actor?.name),
    userId: str(user?.id), userName: str(user?.name) ?? 'Unknown', approval: 'not-required', pay: coinCopy(payout.pay),
    coinsBefore: coinCopy(coinsBefore), shopPurseBefore: coinCopy(shopPurseBefore), shopPurseAfter: coinCopy(payout.shopAfter),
    stock: stock ? (stock.kind === 'raise' ? {kind: 'raise', lineId: stock.lineId, before: stock.stockBefore, after: stock.stockAfter} : {kind: 'add', lineId: stock.line?.lineId}) : null,
    worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/** A bank exchange. `quote` from bankQuote. */
export function bankExchangeEntry({id, service, quote, payFrom, payer, user, worldTime = null, realTime = Date.now()} = {}) {
  if (!quote?.ok) throw new TypeError('A bank entry needs a quote.');
  return {id: String(id ?? `b${realTime}`), kind: 'bank-exchange', serviceId: str(service?.id), serviceName: str(service?.name) ?? 'Bank',
    payFrom: payFromOk(payFrom), payerId: str(payer?.id), payerName: str(payer?.name), userId: str(user?.id), userName: str(user?.name) ?? 'Unknown',
    from: quote.from, to: quote.to, give: quote.give, fee: quote.fee, total: quote.total, receive: quote.receive,
    fromBefore: quote.fromBefore, fromAfter: quote.fromAfter, toBefore: quote.toBefore, toAfter: quote.toAfter, worldTime: num(worldTime), realTime: num(realTime) ?? Date.now()};
}
/**
 * 0.25.0 Party Fund: a coin exchange (no service). `quote` from bankQuote with the Party Fund fee. Same fields as a bank
 * exchange, so the History and the chat card read alike; `serviceId` is null.
 */
export const COIN_EXCHANGE = 'coin-exchange';
export function coinExchangeEntry({id, quote, payFrom, payer, user, worldTime = null, realTime = Date.now()} = {}) {
  if (!quote?.ok) throw new TypeError('An exchange entry needs a quote.');
  return {...bankExchangeEntry({id: id ?? `x${realTime}`, service: {id: null, name: 'Party Fund'}, quote, payFrom, payer, user, worldTime, realTime}), kind: COIN_EXCHANGE};
}
/** "Alice changed 200 cp into 2 gp (Party Fund), Kestrel's coins". */
export const exchangeLine = h => `${h.userName} changed ${h.total} ${h.from} into ${h.receive} ${h.to}${h.kind === COIN_EXCHANGE ? '' : ` at ${h.serviceName}`}${h.fee ? ` (fee ${h.fee} ${h.from})` : ''}, ${h.payFrom === 'purse' ? 'party purse' : `${h.payerName ?? 'their own'}'s coins`}`;
/**
 * 0.25.0: what the Party Fund log lists from stash History: coins in and out of the purse (deposits, takes, GM
 * adjustments, electrum conversions), coin exchanges (Party Fund and banks), and shop purchases and sales paid with the
 * party purse.
 */
export function fundLogEntry(h) {
  const k = h?.kind;
  if (PURSE_KINDS.includes(k) || k === 'purse-convert' || k === COIN_EXCHANGE || k === 'bank-exchange') return true;
  return (k === 'shop-purchase' && h.payFrom === 'purse') || (k === 'shop-sale' && h.payTo === 'purse');
}
/** History line for a shop entry. */
export function shopLine(h) {
  const purse = h.payFrom === 'purse', own = `${h.payerName ?? 'their own'}'s coins`;
  if (h.kind === 'shop-purchase') {
    const who = `${h.userName}${h.actorName ? ` (${h.actorName})` : ''}`;
    return `${who} bought ${h.itemName}${h.quantity > 1 ? ` ×${h.quantity}` : ''} at ${h.shopName} for ${h.totalText}, paid from ${purse ? 'the party purse' : own}`;
  }
  if (h.kind === 'shop-sale') {
    const who = `${h.userName}${h.actorName ? ` (${h.actorName})` : ''}`;
    return `${who} sold ${h.itemName}${h.quantity > 1 ? ` ×${h.quantity}` : ''} to ${h.shopName} for ${h.totalText}, paid into ${h.payTo === 'purse' ? 'the party purse' : `${h.receiverName ?? 'their own'}'s coins`}`;
  }
  if (h.kind === 'bank-exchange' || h.kind === COIN_EXCHANGE) return exchangeLine(h);
  return '';
}

/**
 * 0.22.0: the chat card for a purchase, a sale or a bank exchange (an entry from shopPurchaseEntry, shopSaleEntry or
 * bankExchangeEntry), whispered to the player who made it and the GM. Names and the total as the shop shows it, no ids.
 */
export function tradeCardHTML(h) {
  const E = escapeHTML, purse = h?.payFrom === 'purse' || h?.payTo === 'purse';
  const li = (k, v) => `<li><strong>${E(k)}:</strong> ${E(v)}</li>`, money = (k, v, after = '') => `<li><strong>${E(k)}:</strong> ${coinChipsHTML(v)}${E(after)}</li>`;
  if (h?.kind === 'bank-exchange' || h?.kind === COIN_EXCHANGE) {
    return `<div class="ag-utilities-trade"><h3>${h.kind === COIN_EXCHANGE ? 'Coins changed (Party Fund)' : `Coins changed at ${E(h.serviceName)}`}</h3><ul>${li('Who', h.userName)}${li('Character', purse ? 'Party purse' : h.payerName ?? 'Unknown')}
${money('Gave', `${h.total} ${h.from}`)}${money('Got', `${h.receive} ${h.to}`)}${h.fee ? money('Fee', `${h.fee} ${h.from}`, ' (included above)') : ''}</ul></div>`;
  }
  // 0.25.0: Party Fund deposit or take (a purseEntry that moved).
  if (h?.kind === 'purse-deposit' || h?.kind === 'purse-take') {
    const dep = h.kind === 'purse-deposit';
    return `<div class="ag-utilities-trade"><h3>${dep ? 'Coins put in the party purse' : 'Coins taken from the party purse'}</h3><ul>${li('Who', h.userName)}${li('Character', h.actorName ?? 'Unknown')}
${money(dep ? 'Put in' : 'Took', `${h.amount} ${h.coin}`)}${Number.isFinite(h.purseAfter) ? money('Party purse now', `${h.purseAfter} ${h.coin}`) : ''}</ul></div>`;
  }
  const sale = h?.kind === 'shop-sale', item = `${h?.itemName ?? 'Unnamed Item'} ×${h?.quantity ?? 1}`;
  const paid = sale ? li('Paid into', purse ? 'the party purse' : `${h.receiverName ?? 'their own'}'s coins`) : li('Paid from', purse ? 'the party purse' : `${h.payerName ?? 'their own'}'s coins`);
  return `<div class="ag-utilities-trade"><h3>${sale ? 'Sold to' : 'Bought at'} ${E(h?.shopName)}</h3><ul>${li(sale ? 'Seller' : 'Buyer', h?.userName)}${li('Character', h?.actorName ?? 'Unknown')}
${li(sale ? 'Sold' : 'Bought', item)}${money('Total', h?.totalText)}${paid}</ul></div>`;
}

/* ---- 0.17.0: the GM's Shops tab. Pure helpers for the shop list, the editor, drops and the shop purse. ---- */
export const SHOPS_CONTRACT = 'ag-utilities-shops/1';
/**
 * 0.35.0: the ids of a place and (optionally) every place inside it. `locations` maps id -> {parentLocationId}. A loop in the
 * tree ends; an id Locations does not know still matches itself.
 */
export function placeIdSet(locationId, locations = new Map(), includeChildren = false) {
  const id = String(locationId ?? '').trim();
  const out = new Set(id ? [id] : []);
  if (!id || !includeChildren) return out;
  for (let grew = true; grew;) {
    grew = false;
    for (const [lid, l] of locations) if (!out.has(lid) && out.has(String(l?.parentLocationId ?? '').trim())) { out.add(lid); grew = true; }
  }
  return out;
}
/**
 * 0.35.0, api.shops.atPlace: shops and known services whose linked place is in `ids`, as small GM rows
 * [{id, name, merchant, kind: 'shop' | 'service', presented: boolean, mode: 'all' | 'users' | null, count}] by name.
 * Never the stock, coins or GM notes. A service of a type this version does not know is left out (it cannot be shown).
 */
export function shopsAtPlaces(records, ids) {
  return (records ?? []).filter(r => r?.locationId && ids.has(r.locationId) && (r.kind !== 'service' || r.known !== false))
    .map(r => ({id: r.id, name: String(r.name ?? ''), merchant: String(r.merchant?.name ?? ''), kind: r.kind === 'service' ? 'service' : 'shop', presented: Boolean(r.presented),
      mode: r.presented ? (r.presented.mode === 'users' ? 'users' : 'all') : null, count: r.presented?.mode === 'users' ? (r.presented.userIds ?? []).length : 0}))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
export const SHOP_SORTS = Object.freeze(['location', 'name', 'merchant', 'updated']);
/** Physical item types a shop may buy (design §7c S2); containers are never bought. */
export const SHOP_BUY_TYPES = Object.freeze(['weapon', 'equipment', 'consumable', 'tool', 'loot']);
export const SHOP_LOG_CAP = 200;
export const NO_LOCATION = 'No location';
/**
 * 0.24.0: whether a Locations record is a settlement. In this order: Locations' own answer (`isSettlement`, when its
 * API has one), then the documented marks on the record: `settlement: true`, or `kind` / `locationType` "settlement",
 * then its Type text naming a settlement as a whole word (Settlement, City, Town, Village, Hamlet; any case).
 */
export const SETTLEMENT_WORDS = Object.freeze(['settlement', 'city', 'town', 'village', 'hamlet']);
const SETTLEMENT_RE = new RegExp(`\\b(?:${SETTLEMENT_WORDS.join('|')})\\b`, 'i');
export function isSettlementLocation(loc, {api = null} = {}) {
  if (!loc || typeof loc !== 'object') return false;
  if (typeof api?.isSettlement === 'function') { try { const r = api.isSettlement(loc); if (typeof r === 'boolean') return r; } catch { /* fall back to the record */ } }
  if (loc.settlement === true) return true;
  if ([loc.kind, loc.locationType].some(k => String(k ?? '').toLowerCase() === 'settlement')) return true;
  return SETTLEMENT_RE.test(String(loc.type ?? ''));
}
/**
 * Where a shop is, for the list: `place` is the linked location's name, `city` its settlement (0.24.0: the nearest of
 * the location and its parents that is a settlement), else the top of its Locations tree (the location itself when it
 * has no parent). `locations` maps id → {name, parentLocationId, type}. An id Locations doesn't know is shown as the id;
 * no link reads the settlement the GM typed (`settlement`), else "No location".
 */
export const MISSING_PLACE = 'Missing: a place that no longer exists';
export const UNKNOWN_PLACE = 'Place name unavailable';
export function shopPlace(shop, locations = new Map(), {isSettlement = isSettlementLocation} = {}) {
  const id = shop?.locationId;
  if (!id) { const typed = String(shop?.settlement ?? '').trim(); return {place: typed, city: typed || NO_LOCATION}; }
  const loc = locations.get(id);
  // A place Locations no longer has reads as missing, never as its id; with no places listed at all (Locations off) the name is just unavailable.
  if (!loc) { const gone = locations.size ? MISSING_PLACE : UNKNOWN_PLACE; return {place: gone, city: gone}; }
  let top = loc, town = isSettlement(loc) ? loc : null;
  for (const seen = new Set([id]); top.parentLocationId && locations.has(top.parentLocationId) && !seen.has(top.parentLocationId);) {
    seen.add(top.parentLocationId);top = locations.get(top.parentLocationId);
    if (!town && isSettlement(top)) town = top;
  }
  return {place: String(loc.name ?? '').trim() || MISSING_PLACE, city: String((town ?? top).name ?? '').trim() || MISSING_PLACE};
}
const lineName = l => String(l?.item?.name ?? '');
/** Search: name, merchant, place, item names and id, any case. */
export function shopMatches(shop, search, locations, opts = {}) {
  const q = String(search ?? '').trim().toLowerCase();
  if (!q) return true;
  const {place, city} = shopPlace(shop, locations, opts);
  return [shop.name, shop.merchant?.name, place, city === NO_LOCATION ? '' : city, shop.id, ...(shop.lines ?? []).map(lineName)].some(t => String(t ?? '').toLowerCase().includes(q));
}
const byText = (a, b) => String(a ?? '').localeCompare(String(b ?? ''));
/**
 * Filters and sorts shops. `location` (default) sorts by settlement (shopPlace's `city`), then place, then name, "No
 * location" last; `updated` is newest first. Returns [{group, shops}]: one group per settlement for `location`, a single group otherwise.
 */
export function listShops(shops, {search = '', sort = 'location', locations = new Map(), isSettlement = isSettlementLocation} = {}) {
  const how = SHOP_SORTS.includes(sort) ? sort : 'location';
  const at = new Map((shops ?? []).map(s => [s.id, shopPlace(s, locations, {isSettlement})]));
  const list = (shops ?? []).filter(s => shopMatches(s, search, locations, {isSettlement}));
  const cmp = {
    name: (a, b) => byText(a.name, b.name) || byText(a.id, b.id),
    merchant: (a, b) => byText(a.merchant?.name, b.merchant?.name) || byText(a.name, b.name),
    updated: (a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0) || byText(a.name, b.name),
    location: (a, b) => {const x = at.get(a.id), y = at.get(b.id), nx = x.city === NO_LOCATION, ny = y.city === NO_LOCATION;
      return (nx - ny) || byText(x.city, y.city) || byText(x.place, y.place) || byText(a.name, b.name);}
  }[how];
  list.sort(cmp);
  if (how !== 'location') return list.length ? [{group: null, shops: list}] : [];
  const groups = new Map();
  for (const s of list) { const g = at.get(s.id).city; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(s); }
  return [...groups].map(([group, list]) => ({group, shops: list}));
}
/** "AB" from "[TEST] Ada Brin"; "?" when there are no letters. */
export const initials = name => (String(name ?? '').replace(/\[[^\]]*\]/g, ' ').match(/\p{L}[\p{L}'’-]*/gu) ?? []).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
/** The permanent id General Manager gives an item (`flags.ashen-gate-manager.source.sourceId`), else null. */
export const itemSourceId = data => { const id = data?.flags?.['ashen-gate-manager']?.source?.sourceId; return typeof id === 'string' && id ? id : null; };
const SNAPSHOT_STRIP = ['folder', 'ownership', 'sort', '_stats'];
const snapshot = data => { const o = structuredClone(data ?? {}); for (const k of SNAPSHOT_STRIP) delete o[k]; return o; };
/** dnd5e `system.price` in whole copper (ep = 50 cp); a price that isn't whole copper rounds to the nearest copper. */
export function itemPriceCp(data) {
  const p = data?.system?.price, v = Number(p?.value), d = COINS.includes(p?.denomination) ? p.denomination : 'gp';
  return Number.isFinite(v) && v > 0 ? Math.round(v * CP_VALUE[d]) : 0;
}
/**
 * A new shop line from an item's data (`toObject()`) and its contents' data (containers). The shop keeps a copy:
 * the source is never changed. The price starts at the item's own price, shown in its own coin (ep shows as sp
 * while electrum is off). Stock starts unlimited.
 */
export function lineFromItem(data, contents = [], {randomId, uuid = null, electrum = false, sort = 0} = {}) {
  if (typeof randomId !== 'function') throw new TypeError('lineFromItem needs randomId.');
  const d = data?.system?.price?.denomination, coin = COINS.includes(d) ? (d === 'ep' && !electrum ? 'sp' : d) : 'gp';
  return normalizeLine({lineId: `ln_${randomId()}`, itemId: itemSourceId(data), itemUuid: uuid, priceCp: itemPriceCp(data), priceCoin: coin,
    stock: null, hidden: false, costCp: null, sort, item: snapshot(data), contents: contents.map(snapshot)});
}
/** The same item is already a line here: same permanent id, same source uuid, or (no id) the same name and type. */
export function lineRepeats(lines, line) {
  const it = line?.item ?? {};
  return (lines ?? []).some(l => l !== line && ((line.itemId && l.itemId === line.itemId) || (line.itemUuid && l.itemUuid === line.itemUuid)
    || (!line.itemId && !l.itemId && l.item?.name === it.name && l.item?.type === it.type)));
}
/** A copy of a shop under a new id: lines (stock as it is) and the purse are kept, live state is not. */
export function duplicateShop(shop, {taken = [], retired = [], now = Date.now(), userId = null} = {}) {
  const name = `${shop.name} (copy)`.slice(0, MERCHANT_NAME_MAX);
  const {merchantActorUuid, merchantActorUuids, merchantNpcIds, ...rest} = structuredClone(shop); // one Actor, one shop: a copy starts unlinked, and has no NPC ids of its own
  return {...rest, id: shopIdFromName(name, taken, 'SHOP', retired), name, presented: null, rev: 0, createdAt: now, updatedAt: now, updatedBy: userId};
}
/** Stock back to where it started; `lineIds` limits it to those lines. Unlimited stays unlimited. */
export function restockLines(lines, lineIds = null) {
  const only = lineIds ? new Set([].concat(lineIds)) : null;
  return (lines ?? []).map(l => (!only || only.has(l.lineId)) && l.stockStart !== undefined ? {...l, stock: l.stockStart} : l);
}
/** GM change to a shop purse: 'add', 'remove' (never below 0) or 'set'. Returns the coins before and after. */
export function planShopPurseAdjust({purse, op, coin, amount, electrum = false} = {}) {
  if (!purse) throw Error('This shop has no coin purse. Turn on "This shop has its own coin purse" first.');
  if (!['add', 'remove', 'set'].includes(op)) throw Error('Adjust must be add, remove or set.');
  checkCoin(coin, electrum);const amt = wholeAmount(amount, {min: op === 'set' ? 0 : 1});
  const has = Number(purse[coin]) || 0;
  if (op === 'remove' && has < amt) throw Error(`The shop purse has ${has} ${coin}, fewer than ${amt} ${coin}.`);
  const after = op === 'add' ? has + amt : op === 'remove' ? has - amt : amt;
  if (after === has) throw Error(`The shop purse already has ${has} ${coin}.`);
  if (after > GOLD_MAX) throw Error('Shop coins must be whole numbers from 0.');
  return {op, coin, amount: amt, before: {...purse}, after: {...purse, [coin]: after}};
}
/** Shop log entry (GM data, on the shop's own page): purse changes now; sales from a later version. */
export function shopLogEntry({id, kind, shopId, before = null, after = null, reason = '', user, realTime = Date.now(), ...rest} = {}) {
  return {id, kind, shopId, before, after, reason: String(reason ?? '').trim().slice(0, 300), userId: user?.id ?? null, userName: user?.name ?? 'Unknown', realTime, ...rest};
}

/* ---- 0.18.0: presenting shops and buying (design §5–7). Pure helpers; the GM client carries the purchase out. ---- */
/** The name players see for a line: the unidentified name while dnd5e `identified` is false. */
export const shopLineName = line => { const it = line?.item ?? {}, sys = it.system ?? {}; return String((sys.identified === false && sys.unidentified?.name) || it.name || 'Unnamed Item'); };
/** Items one line sells per purchase (the snapshot's own quantity). */
export const perPurchase = line => (Number(line?.item?.system?.quantity) > 0 ? Number(line.item.system.quantity) : 1);
/** How many items a purchase of `quantity` hands over: a container counts once per purchase, anything else stacks. */
export const purchaseCount = (line, quantity) => ((line?.contents ?? []).length ? quantity : perPurchase(line) * quantity);
/**
 * Creation data for a purchase of `quantity` from `line` (create with `keepId`). Every copy gets a fresh `_id`; a
 * container comes once per purchase with its contents linked to the new ids; anything else is one item whose quantity
 * is per purchase × quantity. The snapshot in the line is never changed.
 */
export function purchaseItemData(line, quantity, {randomId} = {}) {
  if (typeof randomId !== 'function') throw new TypeError('purchaseItemData needs randomId.');
  const contents = Array.isArray(line?.contents) ? line.contents : [], per = perPurchase(line), out = [];
  for (let n = 0; n < (contents.length ? quantity : 1); n++) {
    const top = structuredClone(line?.item ?? {}), ids = new Map(), topId = randomId();
    if (top._id) ids.set(top._id, topId);
    const kids = contents.map(c => { const o = structuredClone(c), id = randomId(); if (o._id) ids.set(o._id, id); o._id = id; return o; });
    top._id = topId;
    top.system = {...(top.system ?? {}), container: null, quantity: contents.length ? per : per * quantity};
    for (const k of kids) k.system = {...(k.system ?? {}), container: ids.get(k.system?.container) ?? topId};
    out.push(top, ...kids);
  }
  return out;
}
const SHOP_NOTHING = 'Nothing was charged.';
/** A refusal always ends "Nothing was charged." */
export const nothingCharged = text => { const t = String(text ?? '').trim(); return /Nothing was charged/.test(t) ? t : `${t}${/[.!?]$/.test(t) ? '' : '.'} ${SHOP_NOTHING}`.trim(); };
/** "2 Rope added to [TEST] Kestrel. Paid 2 gp, change 5 sp." */
export function purchaseText({count, name, receiverName, plan, payFrom}) {
  const back = Object.values(plan?.back ?? {}).some(n => n > 0) ? coinsText(plan.back) : '';
  return `${count} ${name} added to ${receiverName}. Paid ${coinsText(plan?.pay)}${payFrom === 'purse' ? ' from the party purse' : ''}${back ? `, change ${back}` : ''}.`;
}
/** Page ownership for a presented shop's Player View page: Observer for those it is shown to, None for every other player. */
export function presentedOwnership(presented, playerIds = [], {NONE = 0, OBSERVER = 2} = {}) {
  const all = presented?.mode === 'all', own = {default: all ? OBSERVER : NONE};
  for (const id of playerIds) own[id] = all || (presented?.mode === 'users' && (presented.userIds ?? []).includes(id)) ? OBSERVER : NONE;
  return own;
}
/**
 * The plan a player sees before confirming, worked out from the player view (`view` from projectShop) and the payer's
 * coins. The GM client checks everything again on its own records. `purse: null` in the view = unlimited change here.
 */
export function quotePurchase({view, lineId, quantity, rev, hold, electrum = false} = {}) {
  const line = (view?.lines ?? []).find(l => l.lineId === lineId);
  if (!view) return refuse(SHOP_REFUSALS.notOpen);
  if (!line || (rev !== undefined && rev !== view.rev)) return refuse(SHOP_REFUSALS.changed);
  if (line.soldOut || line.stock === 0) return refuse(SHOP_REFUSALS.soldOut, {soldOut: true});
  const q = Number(quantity);
  if (quantity === '' || quantity === null || !Number.isInteger(q) || q < 1) return refuse(SHOP_REFUSALS.quantity);
  if (line.stock !== null && line.stock !== undefined && q > line.stock) return refuse(`Only ${line.stock} left. Nothing was charged.`);
  const totalCp = line.priceCp * q, plan = planShopPayment({hold, totalCp, priceCoin: line.priceCoin ?? 'gp', shopPurse: view.purse ?? null, electrum});
  if (!plan.ok) return plan;
  return {...plan, line, quantity: q, count: line.per * q, totalText: shopPriceText(totalCp, line.priceCoin ?? 'gp', {electrum})};
}

/* ---- 0.19.0: selling to a shop (design §7c, brief 4). Pure helpers; the GM client carries the sale out. ---- */
/** dnd5e item types listed in the Sell view at all (physical items and containers, so a container shows why it can't be sold). */
export const SELL_LISTED_TYPES = Object.freeze([...SELL_DEFAULTS.types, 'container']);
/** A shop-shaped record from the player view, so checkSell runs the same rules on the player's client. */
const shopFromView = view => ({presented: {mode: 'all', userIds: []}, rev: view?.rev ?? 0,
  buys: view?.buys ? {enabled: true, percent: view.buys.percent, types: view.buys.types ?? []} : {enabled: false}});
/** How many of an item the character holds (1 when dnd5e has no quantity). */
export const heldQuantity = item => (Number(item?.system?.quantity) > 0 ? Math.floor(Number(item.system.quantity)) : 1);
/**
 * The Sell view rows for one character (`items`: the character's items as data). Only physical items and containers are
 * listed; each says whether this shop buys it (`ok`) or why not (`reason`), and what the shop pays for one (`eachCp`).
 */
export function sellRows(view, items, {electrum = false} = {}) {
  const shop = shopFromView(view);
  return [...(items ?? [])].filter(i => SELL_LISTED_TYPES.includes(i?.type)).map(item => {
    // Checked for the whole stack, so a stack of cheap things worth under 1 cp each can still be sold.
    const n = heldQuantity(item), c = checkSell({shop, item, actorOwned: true, quantity: n, userId: 'player'});
    const eachCp = c.ok ? sellValueCp(item, c.percent, 1) : 0, text = cp => shopPriceText(cp, 'gp', {electrum});
    return {id: item._id ?? item.id, name: String(item.name ?? 'Unnamed Item'), img: typeof item.img === 'string' ? item.img : '', quantity: n,
      ok: c.ok, reason: c.ok ? '' : c.reason, eachCp, priceText: !c.ok ? '' : eachCp > 0 ? `Shop pays ${text(eachCp)} each` : `Shop pays ${text(c.valueCp)} for all ${n}`};
  }).sort((a, b) => (b.ok - a.ok) || a.name.localeCompare(b.name));
}
/** Coins after receiving `pay` (only the coins in play; ep never comes in). */
export const coinsPlus = (hold, pay, electrum = false) => { const use = coinChoices(electrum), h = coinSet(hold, use); return Object.fromEntries(use.map(c => [c, h[c] + (Number(pay?.[c]) || 0)])); };
/**
 * The sale a seller sees before confirming, from the player view. The merchant's coins are checked here only when they
 * are shown; the GM client checks everything again on its own records. `hold`: the receiver's coins.
 */
export function quoteSale({view, item, quantity, rev, hold, electrum = false} = {}) {
  if (!view) return refuse(SHOP_REFUSALS.notOpen);
  if (!view.buys) return refuse(SELL_REFUSALS.notBuying);
  const c = checkSell({shop: shopFromView(view), item, actorOwned: true, quantity, userId: 'player', rev});
  if (!c.ok) return c;
  const payout = view.buys.purse === 'shown' ? planShopPayout({amountCp: c.valueCp, shopPurse: view.purse ?? {}, showPurse: true, electrum}) : planShopPayout({amountCp: c.valueCp, electrum});
  if (!payout.ok) return payout;
  if (!hold || typeof hold !== 'object') return refuse("Those coins can't be read (no dnd5e currency).");
  return {ok: true, quantity: c.quantity, percent: c.percent, valueCp: c.valueCp, totalText: shopPriceText(c.valueCp, 'gp', {electrum}), pay: payout.pay,
    paidFrom: view.buys.purse === 'none' ? 'unlimited' : 'purse', shopAfter: view.buys.purse === 'shown' ? payout.shopAfter : null,
    before: coinsPlus(hold, {}, electrum), after: coinsPlus(hold, payout.pay, electrum)};
}
/** "Sold 3 [TEST] Arrows to [TEST] The Copper Kettle for 7 cp, paid to [TEST] Kestrel." */
export const saleText = ({quantity, name, shopName, totalText, payTo, receiverName}) =>
  `Sold ${quantity > 1 ? `${quantity} ` : ''}${name} to ${shopName} for ${totalText}, paid to ${payTo === 'purse' ? 'the party purse' : receiverName}.`;


/* ---- 0.20.0: merchant lists and services (design §3, §7b, brief 5). Pure helpers; storage and the GM client live in
   merchant-lists.mjs and services.mjs. ---- */
export const MLIST_NAME_MAX = 120;
/**
 * 0.25.0: who a merchant list is shared with. `hidden` (nobody), `party` (every player, also those who log in later) or
 * `users` (chosen players). A stored list from 0.20–0.23 has only `visible`: true reads as `party`, anything else as
 * `hidden`. `users` with nobody chosen is `hidden`.
 */
export const MLIST_AUDIENCES = Object.freeze(['hidden', 'party', 'users']);
export function normalizeAudience(raw, legacyVisible = false) {
  const mode = MLIST_AUDIENCES.includes(raw?.mode) ? raw.mode : legacyVisible === true ? 'party' : 'hidden';
  const userIds = mode === 'users' ? [...new Set((Array.isArray(raw?.userIds) ? raw.userIds : []).filter(u => typeof u === 'string' && u))] : [];
  return mode === 'users' && !userIds.length ? {mode: 'hidden', userIds: []} : {mode, userIds};
}
/** A merchant list as stored (GM data): `shopIds` holds SHOP-* and SVC-* ids in the order players see them. `visible` is kept for older readers. */
export function normalizeMerchantList(raw = {}) {
  if (!validId(raw.id, 'MLIST')) throw Error('Merchant list id must be MLIST- and upper-case letters, digits and single hyphens.');
  const name = textField(raw.name, MLIST_NAME_MAX, 'Merchant list name');
  if (!name) throw Error('A merchant list needs a name.');
  const ids = [...new Set((Array.isArray(raw.shopIds) ? raw.shopIds : []).filter(x => validId(x, 'SHOP') || validId(x, 'SVC')))];
  const audience = normalizeAudience(raw.audience, raw.visible);
  return {id: raw.id, name, locationId: str(raw.locationId)?.trim() || null, shopIds: ids, audience, visible: audience.mode !== 'hidden',
    createdAt: num(raw.createdAt) ?? 0, updatedAt: num(raw.updatedAt) ?? 0, updatedBy: str(raw.updatedBy)};
}
/** 0.25.0 migration check: a stored list written before `audience` (or with one that doesn't read back the same). */
export const listNeedsMigration = raw => { try { const n = normalizeMerchantList(raw); return JSON.stringify(raw?.audience) !== JSON.stringify(n.audience) || raw?.visible !== n.visible; } catch { return false; } };
/**
 * Stored lists with `audience` written (re-runnable: a list already migrated comes back unchanged). A list that can't
 * be read is kept exactly as it is, never dropped.
 */
export const migrateMerchantLists = lists => (Array.isArray(lists) ? lists : []).map(l => (listNeedsMigration(l) ? normalizeMerchantList(l) : l));
/** The presentation that opens a shop to a list's audience; null for a hidden list. */
export const audiencePresented = a => (a?.mode === 'party' ? {mode: 'all', userIds: []} : a?.mode === 'users' && a.userIds?.length ? {mode: 'users', userIds: [...a.userIds]} : null);
/** Whether the shop's presentation already reaches the list's whole audience (the entry reads as Open). */
export function presentedCovers(presented, audience) {
  if (!presented || !audiencePresented(audience)) return false;
  if (presented.mode === 'all') return true;
  return audience.mode === 'users' && audience.userIds.every(u => (presented.userIds ?? []).includes(u));
}
/**
 * 0.26.0: does a store's presentation reach players outside a list's audience? (Closing it from the list then closes
 * it for them too, so the GM is asked first.) A whole-party list covers everyone; a hidden list covers no one.
 */
export function presentedBeyond(presented, audience) {
  if (!presented) return false;
  if (audience?.mode === 'party') return false;
  if (audience?.mode !== 'users') return true;
  if (presented.mode === 'all') return true;
  return (presented.userIds ?? []).some(u => !(audience.userIds ?? []).includes(u));
}
/**
 * Opening an entry from a list adds the list's audience to whoever the shop is already shown to; it never takes
 * anyone away. `all` stays `all`. Returns {mode, userIds} for present(); null for a hidden list.
 */
export function mergePresented(current, audience) {
  const want = audiencePresented(audience);
  if (!want) return null;
  if (want.mode === 'all' || current?.mode === 'all') return {mode: 'all', userIds: []};
  return {mode: 'users', userIds: [...new Set([...(current?.mode === 'users' ? current.userIds ?? [] : []), ...want.userIds])]};
}
/** "Hidden", "Whole party" or "2 players: Alice, Bob" (names from `userName(id)`). */
export function audienceText(a, userName = id => id) {
  if (a?.mode === 'party') return 'Whole party';
  if (a?.mode === 'users' && a.userIds?.length) return `${a.userIds.length} ${a.userIds.length === 1 ? 'player' : 'players'}: ${a.userIds.map(userName).join(', ')}`;
  return 'Hidden';
}
/**
 * The player view of a shown merchant list: its name, the city only once revealed (the caller decides), and the player
 * projection of each entry in order. `project(id)` returns a shop or service projection, or null to leave it out
 * (missing, or a service type this version doesn't know).
 */
export function projectMerchantList(list, {project = () => null, locationName = null} = {}) {
  const entries = (list?.shopIds ?? []).map(id => project(id)).filter(v => v?.id);
  return {id: list.id, name: list.name, ...(locationName ? {location: {name: String(locationName)}} : {}), entries};
}
/** "Bank", "3 items" or "1 item": what a list row says about an entry. */
export const entrySummary = view => (view?.kind === 'service' ? String(view.service?.label ?? 'Service') : `${(view?.lines ?? []).length} ${(view?.lines ?? []).length === 1 ? 'item' : 'items'}`);
/** "Changed 200 cp into 2 gp for [TEST] Kestrel." (fee named when there is one). */
export const bankText = (q, whoseName) => `Changed ${q.total} ${q.from} into ${q.receive} ${q.to}${q.fee ? ` (fee ${q.fee} ${q.from})` : ''} for ${whoseName}.`;

/* ---- 0.21.0: import and export of shops, services and merchant lists (design §8, brief 6). Pure: the caller resolves
   the items lines name and writes the records. Import writes definitions only: `presented` is always null, lists come
   in hidden, and an update never touches stock left, the shop purse now, who it is shown to or the sales log. ---- */
export const IMPORT_FORMAT = 'ag-foundry-import/0.2';
export const SHOP_IMPORT_TYPES = Object.freeze(['Shop', 'Service', 'MerchantList']);
const IMPORT_PREFIX = {Shop: 'SHOP', Service: 'SVC', MerchantList: 'MLIST'};
const BLOCKED_STATUS = ['superseded', 'retired'];
/** The shop, service and merchant list records in a package (or a plain list of records), and how many others it holds. */
export function shopImportRecords(input) {
  const pkg = Array.isArray(input) ? {records: input} : input;
  if (!pkg || typeof pkg !== 'object' || !Array.isArray(pkg.records)) throw Error('Not an import file: expected {"manifest": …, "records": [...]}.');
  const format = pkg.manifest?.schema_version ?? pkg.format;
  if (format !== undefined && format !== IMPORT_FORMAT) throw Error(`This file is ${JSON.stringify(format)}; Utilities reads ${IMPORT_FORMAT}.`);
  const records = pkg.records.filter(r => SHOP_IMPORT_TYPES.includes(r?.entity_type));
  return {records, ignored: pkg.records.length - records.length};
}
/** Where a line's item comes from: `id:ITEM-…` (permanent id) and/or `uuid:…`. */
export const importItemKeys = line => [typeof line?.item_id === 'string' && line.item_id ? `id:${line.item_id}` : null,
  typeof line?.item_uuid === 'string' && line.item_uuid ? `uuid:${line.item_uuid}` : null].filter(Boolean);
/** Every item reference the records' lines name, for the caller to look up. */
export const importItemRefs = records => [...new Set((records ?? []).filter(r => r?.entity_type === 'Shop')
  .flatMap(r => (Array.isArray(r.shop?.lines) ? r.shop.lines : []).flatMap(importItemKeys)))];

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const optText = (v, where) => { if (v === undefined || v === null) return undefined; if (typeof v !== 'string') throw Error(`${where} must be text.`); return v; };
const optBool = (v, where) => { if (v === undefined) return undefined; if (typeof v !== 'boolean') throw Error(`${where} must be true or false.`); return v; };
/** `{value, denomination}` → whole copper. ep only while electrum is on. */
function importPrice(p, where, electrum) {
  if (!isObj(p)) throw Error(`${where} must be {"value": …, "denomination": "gp"}.`);
  if (p.denomination === 'ep' && !electrum) throw Error(`${where}: ep is refused while Use electrum is off.`);
  if (!['cp', 'sp', 'gp', 'pp', ...(electrum ? ['ep'] : [])].includes(p.denomination)) throw Error(`${where}: denomination must be cp, sp, gp or pp.`);
  if (typeof p.value !== 'number') throw Error(`${where}: value must be a number.`);
  try { return priceToCp(p); } catch (e) { throw Error(`${where}: ${e.message}`); }
}
/** A file line checked (nothing resolved yet): its keys and the fields it sets. Throws naming the line. */
function importLine(raw, n, electrum) {
  const where = `line ${n}`;
  if (!isObj(raw)) throw Error(`${where} must be an object.`);
  for (const k of ['item_id', 'item_uuid']) if (raw[k] !== undefined && (typeof raw[k] !== 'string' || !raw[k].trim())) throw Error(`${where}: ${k} must be text.`);
  const keys = importItemKeys(raw);
  if (!keys.length) throw Error(`${where} needs item_id or item_uuid.`);
  const out = {keys, itemId: raw.item_id ?? null, ref: raw.item_id ?? raw.item_uuid};
  if (raw.price !== undefined) { out.priceCp = importPrice(raw.price, `${where} price`, electrum); out.priceCoin = raw.price.denomination; }
  if (raw.cost !== undefined) out.costCp = importPrice(raw.cost, `${where} cost`, electrum);
  if (raw.stock !== undefined && raw.stock !== null && (!Number.isInteger(raw.stock) || raw.stock < 0)) throw Error(`${where}: stock must be a whole number from 0 (leave it out for unlimited).`);
  out.stock = raw.stock ?? null;
  const flavour = optText(raw.flavour, `${where} flavour`);
  if (flavour !== undefined && flavour.trim().length > LINE_FLAVOUR_MAX) throw Error(`${where}: flavour can be up to ${LINE_FLAVOUR_MAX} characters.`);
  out.flavour = flavour?.trim() ?? '';
  out.hidden = optBool(raw.hidden, `${where} hidden`) === true;
  return out;
}
/** Import with Update: the file's related NPC refs replace the stored ids; a file with none leaves them as they are. */
const refreshNpcIds = (refs, old) => { const ids = npcIdsFromRefs(refs); return ids.length ? ids : old; };
const merchantOf = (block, old) => ({name: block.merchant_name ?? old?.name ?? '', img: block.merchant_img ?? old?.img ?? '', ...(old?.actor ? {actor: old.actor} : {})});
const locationOf = (rec, block) => block.location_id ?? (Array.isArray(rec.refs) ? rec.refs.find(r => r?.relation === 'located_at' && typeof r.target_id === 'string')?.target_id : undefined) ?? null;
/** The shared text fields of a Shop or Service block, checked. */
function importShared(rec, block) {
  for (const k of ['merchant_name', 'merchant_img', 'flavour', 'location_id', 'gm_notes']) optText(block[k], `${k}`);
  if (block.location_id !== undefined && block.location_id !== null && !/^LOC(-[A-Z0-9]+)+$/.test(block.location_id)) throw Error('location_id must be a LOC-* id.');
}
/** A shop's buys block: {enabled, percent 1–100, types}. */
function importBuys(b) {
  if (!isObj(b)) throw Error('buys must be {"enabled": true, "percent": 50, "types": [...]}.');
  const enabled = optBool(b.enabled, 'buys.enabled') ?? false, percent = b.percent ?? 50;
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) throw Error('buys.percent must be a whole number from 1 to 100.');
  if (b.types !== undefined && !Array.isArray(b.types)) throw Error('buys.types must be a list of item types.');
  const bad = (b.types ?? []).filter(t => !SHOP_BUY_TYPES.includes(t));
  if (bad.length) throw Error(`buys.types: ${bad.join(', ')} is not one of ${SHOP_BUY_TYPES.join(', ')}.`);
  return {enabled, percent, types: [...new Set(b.types ?? [])]};
}
/** A file line made into a shop line from its resolved item; null when the item isn't found. */
function lineFromImport(l, items, {randomId, electrum, sort, importKey}) {
  const found = l.keys.map(k => items.get(k)).find(Boolean);
  if (!found) return null;
  const base = lineFromItem(found.data, found.contents ?? [], {randomId, uuid: found.uuid ?? null, electrum, sort});
  return normalizeLine({...base, itemId: l.itemId ?? base.itemId, ...(l.priceCp !== undefined ? {priceCp: l.priceCp, priceCoin: l.priceCoin} : {}),
    costCp: l.costCp ?? null, stock: l.stock, stockStart: l.stock, flavour: l.flavour, hidden: l.hidden, importKey});
}
/** Lines key their source so an update can find them again: `id:ITEM-X`, and `#2`, `#3`… for the same item twice. */
const keyLines = lines => { const seen = new Map(); return lines.map(l => { const k = l.keys[0], n = (seen.get(k) ?? 0) + 1; seen.set(k, n); return {...l, importKey: n > 1 ? `${k}#${n}` : k}; }); };
/**
 * Update: the file's lines replace the lines an import made, matched by importKey (or, for a line the GM added by hand
 * with the same item id or uuid, that line). A matched line keeps its lineId and its stock left (unless the file
 * switches it between limited and unlimited). Lines the GM added (and lines bought from players) stay, after the file's.
 */
function mergeLines(oldLines, fresh, unresolved) {
  const pool = [...(oldLines ?? [])], take = pred => { const i = pool.findIndex(pred); return i < 0 ? null : pool.splice(i, 1)[0]; };
  const out = [];
  for (const {line, keys, importKey} of fresh) {
    let old = take(o => o.importKey === importKey);
    if (!old && line) old = take(o => !o.importKey && ((line.itemId && o.itemId === line.itemId) || keys.some(k => k === `uuid:${o.itemUuid}`)));
    if (!line) { if (old) out.push(old); continue; }
    const keepStock = old && old.stock !== null && old.stock !== undefined && line.stockStart !== null;
    out.push(old ? {...line, lineId: old.lineId, stock: keepStock ? old.stock : line.stock} : line);
  }
  for (const o of pool) if (!o.importKey || unresolved.has(o.importKey)) out.push(o);
  return out;
}
/**
 * The plan for importing `records`: per record {id, type, name, result: 'created' | 'updated' | 'kept' | 'skipped',
 * reason?, lines?: {imported, skipped: [{ref, reason}]}, notes: []} and the records to write. `items` maps a key from
 * importItemKeys to {data (Item toObject()), contents, uuid}. mode 'create' keeps an existing id as it is; 'update'
 * replaces name, merchant, flavour and lines (service: settings; list: name and entries). Nothing is written here.
 */
export function planShopImport(records, {mode = 'create', shops = [], services = [], lists = [], retiredIds = [], items = new Map(), electrum = false,
  randomId, now = 0, userId = null} = {}) {
  if (!['create', 'update'].includes(mode)) throw Error('Import mode must be "create" or "update".');
  if (typeof randomId !== 'function') throw new TypeError('planShopImport needs randomId.');
  const byId = {Shop: new Map(shops.map(s => [s.id, s])), Service: new Map(services.map(s => [s.id, s])), MerchantList: new Map(lists.map(l => [l.id, l]))};
  const retired = new Set(retiredIds), seen = new Set(), results = [], writes = {shops: [], services: [], lists: []};
  const inImport = new Set((records ?? []).filter(r => SHOP_IMPORT_TYPES.includes(r?.entity_type) && typeof r.id === 'string').map(r => r.id));
  const stamp = {updatedAt: now, updatedBy: userId};
  for (const [i, rec] of (records ?? []).entries()) {
    const type = rec?.entity_type, id = typeof rec?.id === 'string' ? rec.id : `records[${i}]`;
    const row = {id, type, name: typeof rec?.name === 'string' ? rec.name : '', result: 'skipped', notes: []};
    results.push(row);
    try {
      if (!SHOP_IMPORT_TYPES.includes(type)) throw Error('Not a Shop, Service or MerchantList record.');
      if (!validId(rec.id, IMPORT_PREFIX[type])) throw Error(`id must be ${IMPORT_PREFIX[type]}- and upper-case letters, digits and single hyphens.`);
      if (seen.has(id)) throw Error('Duplicate id in this import.');
      seen.add(id);
      if (BLOCKED_STATUS.includes(rec.status)) throw Error(`Status ${rec.status}: not imported.`);
      if (retired.has(id)) throw Error('This id belonged to something deleted; ids are never reused.');
      const name = textField(rec.name, type === 'MerchantList' ? MLIST_NAME_MAX : MERCHANT_NAME_MAX, 'name');
      if (!name) throw Error('name is required.');
      const old = byId[type].get(id) ?? null;
      if (type === 'Shop') {
        const b = rec.shop;
        if (!isObj(b)) throw Error('shop block is required.');
        importShared(rec, b);
        if (!b.merchant_name?.trim()) throw Error('shop.merchant_name is required.');
        if (!Array.isArray(b.lines)) throw Error('shop.lines must be a list.');
        const parsed = keyLines(b.lines.map((l, n) => importLine(l, n + 1, electrum)));
        const purse = b.purse === undefined ? null : (() => { try { return normalizePurse(b.purse, {electrum}); } catch (e) { throw Error(`shop.purse: ${e.message}`); } })();
        const showPurse = optBool(b.show_purse, 'shop.show_purse');
        const buys = b.buys === undefined ? undefined : importBuys(b.buys);
        let sort = 0;
        const fresh = parsed.map(l => ({line: lineFromImport(l, items, {randomId, electrum, sort: sort += 10, importKey: l.importKey}), keys: l.keys, importKey: l.importKey, ref: l.ref}));
        const missing = fresh.filter(f => !f.line);
        row.lines = {imported: fresh.length - missing.length, skipped: missing.map(f => ({ref: f.ref, reason: 'Item not found in this world.'}))};
        if (old && mode === 'create') { row.result = 'kept'; row.reason = 'Already in this world; kept as it is.'; delete row.lines; continue; }
        if (old) {
          if (missing.length) row.lines.skipped = missing.map(f => ({ref: f.ref, reason: 'Item not found in this world; the line is kept as it was.'}));
          const lines = mergeLines(old.lines, fresh, new Set(missing.map(f => f.importKey)));
          const next = normalizeShop({...old, name, merchant: merchantOf(b, old.merchant), flavour: b.flavour ?? old.flavour, merchantNpcIds: refreshNpcIds(rec.refs, old.merchantNpcIds), lines, rev: (Number(old.rev) || 0) + 1, ...stamp}, {electrum});
          writes.shops.push(next); row.result = 'updated'; row.name = name; continue;
        }
        const shop = normalizeShop({id, name, merchant: merchantOf(b), flavour: b.flavour ?? '', locationId: locationOf(rec, b), merchantNpcIds: npcIdsFromRefs(rec.refs), gmNotes: b.gm_notes ?? '',
          purse, purseStart: purse ? {...purse} : null, showPurse: showPurse ?? true, buys: buys ?? SHOP_BUYS_DEFAULT, lines: fresh.map(f => f.line).filter(Boolean),
          presented: null, rev: 0, createdAt: now, ...stamp}, {electrum});
        writes.shops.push(shop); row.result = 'created'; row.name = name;
      } else if (type === 'Service') {
        const b = rec.service;
        if (!isObj(b)) throw Error('service block is required.');
        importShared(rec, b);
        const kind = SERVICE_TYPES[b.type];
        if (!kind) throw Error(b.type ? `Unknown service type: ${b.type}.` : 'service.type is required.');
        if (kind.deprecated) row.notes.push(kind.deprecated);
        if (b.settings !== undefined && !isObj(b.settings)) throw Error('service.settings must be an object.');
        const given = Object.fromEntries(Object.entries(b.settings ?? {}).map(([k, v]) => [k.replace(/_([a-z])/g, (m, c) => c.toUpperCase()), v]));
        if (old && mode === 'create') { row.result = 'kept'; row.reason = 'Already in this world; kept as it is.'; continue; }
        if (old) {
          if (old.service?.type !== b.type) throw Error(`The service type can't change on import (${old.service?.type} → ${b.type}).`);
          const settings = kind.checkSettings({...old.service.settings, ...given});
          const {known, ...next} = normalizeService({...old, name, merchant: merchantOf(b, old.merchant), flavour: b.flavour ?? old.flavour, merchantNpcIds: refreshNpcIds(rec.refs, old.merchantNpcIds), service: {type: b.type, settings}, rev: (Number(old.rev) || 0) + 1, ...stamp});
          writes.services.push(next); row.result = 'updated'; row.name = name; continue;
        }
        const {known, ...svc} = normalizeService({id, kind: 'service', name, merchant: merchantOf(b), flavour: b.flavour ?? '', locationId: locationOf(rec, b), merchantNpcIds: npcIdsFromRefs(rec.refs), gmNotes: b.gm_notes ?? '',
          service: {type: b.type, settings: kind.checkSettings({...kind.defaults(), ...given})}, presented: null, rev: 0, createdAt: now, ...stamp});
        writes.services.push(svc); row.result = 'created'; row.name = name;
      } else {
        const b = rec.merchant_list;
        if (!isObj(b)) throw Error('merchant_list block is required.');
        optText(b.location_id, 'merchant_list.location_id');
        if (b.location_id !== undefined && b.location_id !== null && !/^LOC(-[A-Z0-9]+)+$/.test(b.location_id)) throw Error('merchant_list.location_id must be a LOC-* id.');
        if (!Array.isArray(b.shop_ids)) throw Error('merchant_list.shop_ids must be a list.');
        const bad = b.shop_ids.filter(x => !validId(x, 'SHOP') && !validId(x, 'SVC'));
        if (bad.length) throw Error(`merchant_list.shop_ids: ${bad.length} ${bad.length === 1 ? 'entry is' : 'entries are'} not a SHOP-* or SVC-* id.`);
        const absent = [...new Set(b.shop_ids)].filter(x => !inImport.has(x) && !byId.Shop.has(x) && !byId.Service.has(x)).length;
        if (absent) row.notes.push(`${absent} ${absent === 1 ? 'entry is' : 'entries are'} not in this world or this file; the list shows ${absent === 1 ? 'it' : 'them'} as missing.`);
        if (old && mode === 'create') { row.result = 'kept'; row.reason = 'Already in this world; kept as it is.'; continue; }
        if (old) { writes.lists.push(normalizeMerchantList({...old, name, shopIds: b.shop_ids, ...stamp})); row.result = 'updated'; row.name = name; continue; }
        writes.lists.push(normalizeMerchantList({id, name, locationId: b.location_id ?? null, shopIds: b.shop_ids, visible: false, createdAt: now, ...stamp}));
        row.result = 'created'; row.name = name;
      }
    } catch (e) { row.result = 'skipped'; row.reason = e.message; delete row.lines; }
  }
  return {results, writes};
}

/** The price as a whole number in one coin: its own coin when it divides, else the largest coin that does. */
export function exportPrice(cp, coin = 'gp') {
  const n = Math.max(0, Math.round(Number(cp) || 0));
  const c = [coin, 'pp', 'gp', 'sp', 'cp'].find(x => CP_VALUE[x] && n % CP_VALUE[x] === 0);
  return {value: n / CP_VALUE[c], denomination: c};
}
/** A shop's refs as exported: its place (located_at) and, since 0.48.0, its merchant NPC (related, NPC-*), so a re-import keeps both. */
const exportRefs = s => {
  const refs = [...(s.locationId ? [{relation: 'located_at', target_id: s.locationId, mode: 'optional'}] : []), ...(s.merchantNpcIds ?? []).map(id => ({relation: 'related', target_id: id, mode: 'optional'}))];
  return refs.length ? {refs} : {};
};
const snake = o => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`), v]));
const envelope = (id, type, name, extra) => ({id, entity_type: type, status: 'draft', version: '1.0.0', name, visibility: 'gm', refs: [],
  provenance: {sources: ['ashen-gate-utilities export']}, ...extra});
/**
 * Shops, services and merchant lists as an ag-foundry-import/0.2 package that importShops reads back. Definitions only:
 * each line's starting stock, the starting cash as `purse`; never who it is shown to, stock sold, sales or the purse now.
 * A line with no item id or uuid can't be found again, so it is left out and named in `notes`.
 */
export function exportShopsPackage({shops = [], services = [], lists = []} = {}, {packageId = 'AG-UTILITIES-SHOPS-EXPORT'} = {}) {
  const notes = [], records = [];
  for (const s of shops) {
    const lines = [];
    for (const l of s.lines ?? []) {
      const ref = l.itemId ? {item_id: l.itemId} : l.itemUuid ? {item_uuid: l.itemUuid} : null;
      if (!ref) { notes.push(`${s.name}: ${l.item?.name ?? l.lineId} has no item id or uuid, so it was left out.`); continue; }
      lines.push({...ref, price: exportPrice(l.priceCp, l.priceCoin), ...(l.stockStart !== null && l.stockStart !== undefined ? {stock: l.stockStart} : {}),
        ...(l.flavour ? {flavour: l.flavour} : {}), ...(l.costCp !== null && l.costCp !== undefined ? {cost: exportPrice(l.costCp, l.priceCoin)} : {}), ...(l.hidden ? {hidden: true} : {})});
    }
    records.push(envelope(s.id, 'Shop', s.name, {...exportRefs(s),
      shop: {merchant_name: s.merchant?.name ?? '', ...(s.merchant?.img ? {merchant_img: s.merchant.img} : {}), ...(s.flavour ? {flavour: s.flavour} : {}),
        ...(s.locationId ? {location_id: s.locationId} : {}), ...(s.gmNotes ? {gm_notes: s.gmNotes} : {}), ...(s.purseStart ?? s.purse ? {purse: {...(s.purseStart ?? s.purse)}} : {}),
        show_purse: s.showPurse !== false, ...(s.buys?.enabled ? {buys: {enabled: true, percent: s.buys.percent, ...(s.buys.types?.length ? {types: [...s.buys.types]} : {})}} : {}), lines}}));
  }
  for (const s of services) records.push(envelope(s.id, 'Service', s.name, {...exportRefs(s),
    service: {type: s.service?.type, ...(s.merchant?.name ? {merchant_name: s.merchant.name} : {}), ...(s.merchant?.img ? {merchant_img: s.merchant.img} : {}),
      ...(s.flavour ? {flavour: s.flavour} : {}), ...(s.locationId ? {location_id: s.locationId} : {}), ...(s.gmNotes ? {gm_notes: s.gmNotes} : {}), settings: snake(s.service?.settings)}}));
  for (const l of lists) records.push(envelope(l.id, 'MerchantList', l.name, {merchant_list: {...(l.locationId ? {location_id: l.locationId} : {}), shop_ids: [...l.shopIds]}}));
  return {package: {manifest: {schema_version: IMPORT_FORMAT, package_id: packageId, version: '1.0.0'}, records}, notes};
}
