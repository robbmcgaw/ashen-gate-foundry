/** Ashen Gate | Utilities 0.2.0-alpha pure session rules. No Foundry globals. */
import {statusSource, dedupeConditionRows, nearDuplicateRows} from './condition-kinds.mjs';
export const ID = 'ashen-gate-utilities';
export const VERSION = '0.51.1';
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

