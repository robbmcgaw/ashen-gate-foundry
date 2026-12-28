import {ID,VERSION,isPlayerCharacter,overlayCards,overlayControlState,sharedConditionChoices,analyzeConditionChoices,unknownStatusLabel,statusIsToggleable,manualStatusEntries,friendlyStatusError,cleanConditionIcons,conditionIconChange,resolveConditionIcon,isLevelBackup,LEVEL_BACKUP_REFUSAL,SKILL_IDS,escapeHTML as E,createSession,summary,acceptRoll,skipRoll,resolveNow,cancelSession,projectSession,MAX_HISTORY,formatBonus,skillBonus,skillRollMode,tallyHTML,describeTableResult,resolveStatusSources,removeUnknownStatus,removeNativeStatus,isUnlocked,withUnlocked,removalDecision,applyDecision,isController,withController,OVERLAY_OPACITY_DEFAULT,clampOverlayOpacity,overlayBackground,statusEntries,resolveStatusId,conditionGroups,hasStatus,isReadOnlyStatus,READ_ONLY_STATUS_HINT,rollFormSession,normalizeTab,rollPrefill,ROLL_OPEN_MODES} from './core.mjs';
import {launcherRoot,mountLauncher} from './ag-launchers.mjs';
import {confirmDialog,confirmDanger,guardDirty,infoDialog,helpDialog} from './ag-dialogs.mjs';
import {windowSize,subTabs,tabPanelAttrs,bindTablist,bindRadioGroups,fold,bindFolds,linkButton,uiState} from './ag-html.mjs';
import {button,emptyState,rowHTML,rowsHTML,focusKey,restoreFocus,refocusSoon,guardKeys,stopActivationKeys} from './ui-parts.mjs';
import {pickerHTML,bindPicker,closePicker} from './condition-picker.mjs';
import {overlayActors,hasOwnCharacter,effectiveScope,normalizeScope,keepSelection,selfSelection,selfLocked,OVERLAY_DEFAULT_WIDTH,OVERLAY_DEFAULT_HEIGHT} from './overlay-scope.mjs';
import {adoptDock} from './ag-dock-register.mjs';
import {installPartyShim,fundNotice} from './party-shim.mjs';
import {isTestPlayer} from './ag-test-players.mjs';
import {dockEntriesFor} from './dock-entries.mjs';
import {FEATURES_CONTRACT,FEATURES_SETTING,FEATURE_DEFS,createFeatureRegistry,featureEnabled,featureStates,applyFeaturePatch,cleanFeatureMap,isFeatureId} from './features.mjs';
// 0.46.0: the saved Features map is read fresh; a missing setting or key means each feature's default (ON for every feature that existed before).
const savedFeatures=()=>{try{return game.settings.get(ID,FEATURES_SETTING)||{};}catch{return {};}};
// Registers this module's Ashen Gate | Dock entries (only those of features that are on); does nothing when the Dock is absent.
adoptDock(()=>dockEntriesFor(savedFeatures()));

const {ApplicationV2}=foundry.applications.api;
let windowInstance=null;
let overlayInstance=null;
const SOCKET=`module.${ID}`;
let activeRoll=false;
let saving=false;
let sessionQueue=Promise.resolve();
let lastPromptedSession=null;
function queueSession(task){const next=sessionQueue.then(task);sessionQueue=next.catch(()=>{});return next;}
const isGM=()=>Boolean(game.user?.isGM);
/** Player Access as `user` (default: this client) sees it: the world setting, or ON for a Test player (ag-test-players/1, set in General Manager). */
const accessFor=(user=game.user)=>game.settings.get(ID,'playerAccessEnabled')===true||isTestPlayer(user,game);
const permitted=()=>isGM()||accessFor();
const getSession=()=>game.settings.get(ID,'activeSession')||{};
const getHistory=()=>game.settings.get(ID,'history')||[];
const getResult=()=>{const s=game.settings.get(ID,'lastResult');return s?.schema==='ag-utilities-session/0.1'&&s.status==='completed'?s:null;};
const activeSession=()=>{const s=getSession();return s?.schema==='ag-utilities-session/0.1'&&s.status==='active'?s:null;};
const isOwned=(actor,user=game.user)=>Boolean(actor&&!isLevelBackup(actor)&&(user?.isGM||actor.testUserPermission?.(user,'OWNER')));
const allCharacters=()=>[...game.actors].filter(a=>a.type==='character'&&!isLevelBackup(a)).sort((a,b)=>a.name.localeCompare(b.name));
/** An Actor named by id as the target of an action; refuses a level backup copy. */
const targetActor=id=>{const a=game.actors.get(id);if(isLevelBackup(a))throw Error(LEVEL_BACKUP_REFUSAL);return a;};
const permittedActors=()=>allCharacters().filter(a=>isOwned(a));
const ownedIds=()=>permittedActors().map(a=>a.id);
const skillName=k=>game.i18n.localize(CONFIG.DND5E?.skills?.[k]?.label??k);
/** 0.26.1: CONFIG.statusEffects is keyed by id in Foundry V14 (an array in older cores); statusEntries reads both. */
const statusList=()=>statusEntries(globalThis.CONFIG?.statusEffects);
const statusConfig=k=>statusList().find(x=>x.id===k);
const statusName=k=>game.i18n.localize(statusConfig(k)?.name??k);
/** 0.28.3: a status Foundry does not list (a Character Hub mark such as agch-vex) is named after the effect that carries it, never its raw id. */
const statusLabel=(actor,k)=>statusConfig(k)?statusName(k):unknownStatusLabel(actor,k);
const nativeIds=()=>statusList().map(x=>x.id);
/** 0.29.1: the one conditions list the tracker's Apply and the Character Hub's conditions strip both offer: native statuses by name, without read-only ones (Strain chip) and exhaustion (it has levels: the pill beside HP). */
/** 0.38.0: ids this dnd5e build registers itself, so its statuses outrank Foundry core and module ones when the list drops duplicates. */
const systemStatusIds=()=>{const d=globalThis.CONFIG?.DND5E;return [...Object.keys(d?.conditionTypes??{}),...Object.keys(d?.statusEffects??{})];};
const conditionOpts=()=>({label:statusName,registry:globalThis.CONFIG?.statusEffects,icons:conditionIcons(),systemIds:systemStatusIds()});
const conditionChoices=()=>sharedConditionChoices(statusList(),conditionOpts());
/* 0.31.0: custom condition icons: a world setting {statusId: image path}, set only by the GM, shown wherever Utilities lists a condition.
   Only the manager's own lists use them; CONFIG.statusEffects and the token's status icon are left alone. */
const storedIcons=()=>{try{return game.settings.get(ID,'conditionIcons')}catch{return {}}};
const customStatusIds=()=>[...new Set(allCharacters().flatMap(a=>[...(a.statuses??[])]))].filter(id=>!statusConfig(id)&&!isReadOnlyStatus(id));
/** Conditions that exist: the toggleable native ones, plus Custom statuses now on a character. Nothing else can hold an icon. */
const iconableIds=()=>[...manualStatusEntries(statusList()).filter(e=>!isReadOnlyStatus(e.id)&&statusIsToggleable(globalThis.CONFIG?.statusEffects,e.id)).map(e=>e.id),...customStatusIds()];
const conditionIcons=()=>cleanConditionIcons(storedIcons(),iconableIds());
const iconFor=id=>resolveConditionIcon({custom:conditionIcons()[id],status:statusConfig(id)});
const anyLabel=id=>statusConfig(id)?statusName(id):unknownStatusLabel(allCharacters().find(a=>hasStatus(a,id)),id);
async function setConditionIcon(id,path=''){const d=conditionIconChange({user:game.user,icons:storedIcons(),id,path,validIds:iconableIds()});if(!d.ok)throw Error(d.reason);await game.settings.set(ID,'conditionIcons',d.icons);return d.icons;}
const getUnlocks=()=>game.settings.get(ID,'conditionUnlocks')||{};
// 0.23.0: GM Setup "owners manage conditions" (world, default off) and condition controllers {userId:true} (world, GM only).
const ownersManage=()=>game.settings.get(ID,'ownersManageConditions')===true;
const getControllers=()=>game.settings.get(ID,'conditionControllers')||{};
const controlsConditions=(user=game.user)=>Boolean(user&&!user.isGM&&isController(getControllers(),user.id));
/** 0.29.2: the unlock and owners-manage settings no longer decide anything (owners manage their own characters; players manage non-player actors). */
const conditionRules=()=>({nativeIds:nativeIds(),applyIds:conditionChoices().map(c=>c.id),controllers:getControllers(),users:[...game.users]});
/** Party characters this user can see (Limited or better); the GM and condition controllers see all of them. */
const partyCharacters=(user=game.user)=>allCharacters().filter(a=>user?.isGM||controlsConditions(user)||a.testUserPermission?.(user,'LIMITED'));
const canRemove=(actor,id,user=game.user)=>removalDecision({user,actor,statusId:id,...conditionRules()}).ok;
/** Whether `user` may apply some native condition to `actor` (the Apply row shows); each status is re-checked on apply. */
const canApplyTo=(actor,user=game.user)=>statusList().some(x=>applyDecision({user,actor,statusId:x.id,...conditionRules()}).ok);
const error=e=>{console.error(`[${ID}]`,e);ui.notifications?.error(e?.message||String(e));};
const option=(id,title,selected)=>`<option value="${E(id)}" ${id===selected?'selected':''}>${E(title)}</option>`;
const tip=text=>`data-tooltip="${E(text)}" data-tooltip-class="ag-tooltip"`;
/** The module's one button helper (ui-parts.mjs); `icon` is a Font Awesome solid icon name. */
const btn=(action,title,opts={})=>button(action,title,opts);
/** The module's one empty state (ui-parts.mjs): a short title and, optionally, the next step, an icon and one action. */
const empty=(title,text='',opts)=>emptyState(title,text,opts);
/** Manager's player-safe My Appearance window, or null when Manager (or that API) is absent. */
const appearanceOpener=()=>{const m=game.modules.get('ashen-gate-manager');const open=m?.active?m.api?.appearance?.openMyAppearance:null;return typeof open==='function'?open:null;};
const labelSkill=skill=>skillName(skill);
const notice=()=>activeSession()?'Another active interaction is in progress. Resolve or cancel it before starting another.':'';
const sessionKind=s=>s.kind==='group'?'Group Check':'Roll Request';
function sessionHeader(s){const sum=summary(s);return `${sessionKind(s)} · ${s.name} · ${sum.accepted}/${sum.totalSlots} accepted`;} 

/** Active sessions are public-only: the check itself holds nothing secret. Note that every world setting is sent to all clients; the session settings hold nothing secret. */
async function storeSession(s){
 if(!isGM())throw Error('Only a GM can update a check.');
 if(saving)throw Error('Another session update is still saving.');
 saving=true;
 try{
   if(s.status==='active'){await game.settings.set(ID,'activeSession',s);return;}
   // Archive before clearing so a write failure cannot silently lose the concluded record.
   const history=[s,...getHistory().filter(x=>x.id!==s.id)].slice(0,MAX_HISTORY);
   await game.settings.set(ID,'history',history);
   // A finished check stays on screen for everyone until the GM clears it (or starts the next one).
   await game.settings.set(ID,'lastResult',s.status==='completed'?{...s,audit:[],slots:s.slots.map(x=>({...x,proofMessageId:null,userId:null}))}:{});
   await game.settings.set(ID,'activeSession',{});
 } finally {saving=false;}
 if(s.status==='completed'&&s.kind==='group')await postTally(s);
}
/** GM-only chat summary of a finished Group Check. A chat failure never loses the stored result. */
async function postTally(s){
 try{
  await ChatMessage.create({content:tallyHTML(s,{actorName:id=>game.actors.get(id)?.name??'Unavailable Actor',skillLabel:skillName}),whisper:[...game.users].filter(u=>u.isGM).map(u=>u.id),speaker:ChatMessage.getSpeaker?.()??{}});
 }catch(e){console.warn(`[${ID}] Could not post the Group Check tally`,e);ui.notifications?.warn?.(`Utilities could not post the "${s.name}" tally to chat (${e?.message??e}). The result is saved: see Rolls or History.`);}
}
function authorOf(message){return message.author??(typeof message.user==='string'?game.users.get(message.user):message.user);}
function coordinatorIsMe(){return [...game.users].filter(u=>u.active&&u.isGM).sort((a,b)=>a.id.localeCompare(b.id))[0]?.id===game.user.id;}
async function processSubmission(message){
 if(!isGM()||!coordinatorIsMe())return;
 const payload=message.flags?.[ID]?.submission;
 if(!payload||payload.contract!=='ag-utility-roll/0.1')return;
 const author=authorOf(message),actor=game.actors.get(payload.actorId);
 try{
  if(!author||!actor||!isOwned(actor,author))throw Error('Submission author lacks Actor ownership.');
  if(message.id===payload.proofMessageId)throw Error('Submission is not native roll proof.');
  const proof=game.messages.get(payload.proofMessageId);
  if(!proof||authorOf(proof)?.id!==author.id||String(proof.speaker?.actor??'')!==actor.id||!Array.isArray(proof.rolls)||!proof.rolls.length)throw Error('Matching native roll not found.');
  const total=Number(proof.rolls[0].total);
  if(!Number.isFinite(total)||total!==Number(payload.total))throw Error('Native roll does not match submission.');
  await queueSession(async()=>{
   const s=activeSession();if(!s||s.id!==payload.sessionId)throw Error('That check has already ended.');
   // Roll type/skill attestation in the native chat payload requires dnd5e 6.0.6 in-world verification.
   acceptRoll(s,{actorId:actor.id,skill:payload.skill,total,userId:author.id,proofMessageId:proof.id});
   await storeSession(s);
  });
 }catch(e){console.warn(`[${ID}] Rejected roll submission ${message.id}: ${e.message}`);await tellRejected(author,actor,e.message);}
}
/** The submitter (and GMs) see why a roll was not counted, instead of waiting on "awaiting GM acceptance". */
async function tellRejected(author,actor,reason){
 if(!author)return;
 try{await ChatMessage.create({content:`Roll not counted${actor?` for ${E(actor.name)}`:''}: ${E(reason)}`,speaker:ChatMessage.getSpeaker?.()??{},whisper:[...new Set([...[...game.users].filter(u=>u.isGM).map(u=>u.id),author.id])]});}
 catch(e){console.warn(`[${ID}] Could not report the rejected roll`,e);}
}
function actorsCheckboxes(ticked=[]){const a=allCharacters(),on=new Set(ticked);return a.length?`<div class="agu-choices">${a.map(x=>`<label class="ag-field ag-field--inline"><input type="checkbox" name="agu-participant" value="${E(x.id)}" ${on.has(x.id)?'checked':''}> ${E(x.name)}</label>`).join('')}</div>`:'<p class="ag-field__hint">No characters yet. Add at least two characters to start a check.</p>';}
/** 0.26.0: skills as toggle chips (aria-pressed), like the shop's "Item types it buys". */
function skillChoices(ticked=['acr','ath','prc']){return `<div class="ag-chip-group agu-skill-chips" role="group" aria-labelledby="agu-skill-label">${SKILL_IDS.map(s=>`<button type="button" class="ag-chip agu-skill" data-skill="${E(s)}" aria-pressed="${ticked.includes(s)}">${E(skillName(s))}</button>`).join('')}</div>`;}
/** Characters ticked by default: the dnd5e Primary Party, else characters owned by connected players. */
/** The characters a new Start Rolls form ticks: dnd5e Primary Party members if one is set, otherwise characters owned by connected players. */
function partyDefaults(){
 try{
  let party=null;try{party=game.actors?.party??null;}catch{party=null;}
  if(!party){try{party=game.settings.get('dnd5e','primaryParty')?.actor??null;}catch{party=null;}}
  const members=[...(party?.system?.members??[])].map(m=>m?.actor??m).filter(a=>a?.id&&game.actors.get(a.id)&&!isLevelBackup(game.actors.get(a.id)));
  if(members.length)return [...new Set(members.map(a=>a.id))];
  const players=[...game.users].filter(u=>u.active&&!u.isGM);
  return allCharacters().filter(a=>players.some(u=>a.testUserPermission?.(u,'OWNER'))).map(a=>a.id);
 }catch{return [];}
}
/**
 * One start form for both kinds: Group result (a Group Check) or Individual rolls (a Roll Request). 0.26.0: a fold,
 * open while nothing is running or shown; while a check runs it is a one-line hint instead.
 */
function createPanel(app,{idle=true}={}){if(!isGM())return '';
 if(activeSession())return `<p class="ag-field__hint agu-start-hint">${E(notice())}</p>`;
 const pre=app.rollPrefill??null,group=app.rollMode!=='individual',radio=(v,label,hint,on)=>`<label class="ag-field ag-field--inline agu-mode"><input type="radio" name="agu-mode" value="${v}" ${on?'checked':''}><span><strong>${E(label)}</strong><br><small>${E(hint)}</small></span></label>`;
 const body=`<fieldset><legend>Result</legend><div class="agu-choices">${radio('group','Group result','Everyone rolls; the average of the rolls is compared with the DC for one pass or fail.',group)}${radio('individual','Individual rolls','Each character makes one roll of one skill; each result is shown on its own.',!group)}</div></fieldset>
 <label class="ag-field">Title<input id="agu-title" maxlength="120" placeholder="${group?'New Group Check':'New Roll Request'}" value="${E(pre?.title??'')}"></label>
 <fieldset><legend>Participating characters</legend>${actorsCheckboxes(pre?.actorIds??partyDefaults())}</fieldset>
 <div class="ag-field"><span id="agu-skill-label">Skills</span>${skillChoices(pre?.skills)}<p class="ag-field__hint" id="agu-skill-hint">${group?'Characters choose from the picked skills.':'Pick exactly one skill.'}</p></div>
 <div class="agu-compact"><label class="ag-field">DC<input id="agu-dc" type="number" min="0" max="100" value="${pre?(pre.dc===null?'':E(pre.dc)):'15'}"></label><label class="ag-field" data-group-only ${group?'':'hidden'}>Rolls per character<select id="agu-roll-count">${[1,2,3,4,5].map(n=>option(String(n),String(n),'1')).join('')}</select></label></div>
 <p class="ag-field__hint">Leave the DC empty to record rolls without a pass or fail. Players pick advantage or disadvantage when they roll.</p>
 <div class="agu-actions">${btn('start','Start Rolls',{kind:'primary',icon:'fa-dice-d20'})}</div>`;
 const open=app.startOpen??(idle||Boolean(pre));
 return `<div class="agu-start" data-start-rolls>${fold({title:'Start Rolls',open,body})}</div>`;
}
/** GM-only start. Reads the Rolls form; one active slot, so a second start is refused whatever its mode. */
async function startRolls(form){
 if(!isGM())throw Error('GM only.');
 if(activeSession())throw Error('Resolve or cancel the active interaction first.');
 const dcText=String(form.dc??'').trim();
 for(const id of [].concat(form.actors??[]))targetActor(id);
 const session=rollFormSession({...form,dc:dcText===''?null:Number(dcText),id:crypto.randomUUID(),createdBy:game.user.id});
 await queueSession(async()=>{if(activeSession())throw Error('An active interaction already exists.');if(getResult())await game.settings.set(ID,'lastResult',{});await storeSession(session);});
 return session;
}
function slotText(slot,kind){return slot.status==='accepted'?`${slot.total} · ${labelSkill(slot.skill)}`:slot.status==='skipped'?'Skipped':'Waiting';}
const modeLabels={'0':'Normal','1':'Advantage','-1':'Disadvantage'};
const modeHint=m=>m.sources.length?`Preset from ${m.sources.join('; ')}. You can change it.`:'No advantage or disadvantage found on the sheet or effects. You can still choose one.';
const bonusText=(actor,skill)=>formatBonus(skillBonus(actor,skill));
function checkBar(slots){
 const done=slots.filter(x=>x.status!=='pending').length;
 return `<div class="agu-checkbar" role="progressbar" aria-valuemin="0" aria-valuemax="${slots.length}" aria-valuenow="${done}" aria-label="Rolls resolved">${slots.map(x=>`<span class="agu-checkbar-seg ${E(x.status)}"></span>`).join('')}</div>`;
}
/** Slot status → kit badge variant: accepted reads as ok, waiting and skipped stay plain. */
const slotBadge=status=>status==='accepted'?'ag-badge--ok':'';
function verdictOf(s,sm){return s.dc===null?'Recorded':sm.result==='success'?'Success':sm.result==='failure'?'Failure':'No Result';}
function resultView(res){const kind=res.kind;
 const projected=projectSession(res,{userId:game.user.id,isGM:isGM(),ownedActorIds:ownedIds()}),sm=summary(projected);
 const verdict=kind==='group'?verdictOf(res,sm):'Responses';
 const cls=verdict==='Success'?'success':verdict==='Failure'?'failure':'';
 const rows=projected.actors.map(id=>{
  const cells=projected.slots.filter(x=>x.actorId===id).map(sl=>{
   const text=sl.status==='accepted'?(sl.total===null?'Roll hidden':`${labelSkill(sl.skill)} ${sl.total}${kind==='request'&&res.dc!==null?` · ${sl.total>=res.dc?'Success':'Failure'}`:''}`):sl.status==='skipped'?'Skipped':'No roll';
   return `<span class="ag-badge ${slotBadge(sl.status)}">${E(text)}</span>`;
  }).join('');
  return rowHTML({title:E(game.actors.get(id)?.name||'Unavailable Actor'),end:`<span class="agu-contributions">${cells}</span>`,cls:'agu-roll-row'});
 }).join('');
 const avg=kind==='group'&&sm.average!==null?`<div class="agu-result-score"><span class="agu-result-num">${E(sm.average.toFixed(1))}</span><span class="agu-result-vs">average${res.dc===null?'':` vs DC ${E(res.dc)}`}</span></div>`:'';
 return `<section class="agu-card ag-card agu-result ${cls}"><div class="agu-line"><h2>${E(res.name)}</h2><span class="ag-badge">${E(sessionKind(res))} · finished</span></div><div class="agu-verdict">${E(verdict)}</div>${avg}${rows?rowsHTML(rows):''}${isGM()?`<div class="agu-actions">${btn('clear-result','Clear Result',{kind:'ghost'})}</div><p class="ag-field__hint">Everyone sees this result until you clear it or start the next check.</p>`:''}</section>`;
}
function sessionView(session,app){
 const projected=projectSession(session,{userId:game.user.id,isGM:isGM(),ownedActorIds:ownedIds()});
 const sum=summary(projected),pending=projected.slots.filter(x=>x.status==='pending'&&isOwned(game.actors.get(x.actorId)));
 const actorIds=[...new Set(pending.map(x=>x.actorId))];
 const selected=actorIds.includes(app.rollActorId)?app.rollActorId:actorIds[0];
 const selectedActor=game.actors.get(selected);
 const acceptedSkill=new Set(projected.slots.filter(x=>x.actorId===selected&&x.status==='accepted').map(x=>x.skill));
 const skills=session.skills.filter(s=>!acceptedSkill.has(s));
 const headline=session.kind==='group'?'Team progress':'Responses';
 const rows=projected.actors.map(id=>{
  const actor=game.actors.get(id),slots=projected.slots.filter(x=>x.actorId===id);
  const cells=slots.map(s=>`<span class="ag-badge ${slotBadge(s.status)}">${E(slotText(s,session.kind))}</span>`).join('');
  const bonuses=isGM()&&actor&&slots.some(x=>x.status==='pending')?session.skills.map(k=>`${E(skillName(k))} ${E(bonusText(actor,k))}`).join(' · '):'';
  return rowHTML({title:E(actor?.name||'Unavailable Actor'),meta:bonuses,cls:'agu-roll-row',end:`<span class="agu-contributions">${cells}</span>${isGM()&&slots.some(x=>x.status==='pending')?btn('skip','Skip One',{kind:'sm',attrs:`data-actor="${E(id)}" aria-label="Skip one roll for ${E(actor?.name||'this character')}"`}):''}`});
 }).join('');
 const preset=selectedActor&&skills[0]?skillRollMode(selectedActor,skills[0]):{mode:0,sources:[]};
 const skillOptions=skills.map(x=>option(x,`${skillName(x)} (${bonusText(selectedActor,x)})`,x)).join('');
 const rollForm=actorIds.length?`<section class="agu-action-panel"><h3>Your roll is requested</h3><p class="agu-note">${E(session.name)} · ${session.kind==='group'?'Choose one of the allowed skills.':'Roll the requested skill.'}</p><div class="agu-compact"><label class="ag-field">Character<select id="agu-roll-actor">${actorIds.map(id=>option(id,game.actors.get(id)?.name??'Unavailable',selected)).join('')}</select></label><label class="ag-field">Skill (bonus)<select id="agu-roll-skill">${skillOptions}</select></label><label class="ag-field">Roll<select id="agu-roll-mode">${['0','1','-1'].map(m=>option(m,modeLabels[m],String(preset.mode))).join('')}</select></label></div><p class="agu-note" id="agu-mode-hint">${E(modeHint(preset))}</p>${btn('roll','Roll Now',{kind:isGM()?'':'primary',cls:'agu-roll-large',icon:'fa-dice-d20',disabled:!skills.length})}</section>`:'';
 return `<section class="ag-card agu-card"><div class="agu-line"><h2>${E(session.name)}</h2><span class="ag-badge ag-badge--accent">${E(sessionKind(session))}</span></div>
 <p class="agu-note agu-big">${session.kind==='group'?`DC ${E(session.dc??'none')} · ${session.rollsPerActor} per character · unique skills`:`Public ${E(skillName(session.skills[0]))} request · ${session.dc===null?'No DC':`DC ${E(session.dc)}`}`}</p>
 <div class="agu-line agu-big"><strong>${E(headline)}</strong><strong>${sum.accepted+sum.skipped}/${sum.totalSlots} resolved</strong></div>
 ${checkBar(projected.slots)}
 ${isGM()?`<p class="agu-note agu-big">${session.kind==='group'?`Average ${sum.average===null?'—':sum.average.toFixed(1)}`:`${sum.accepted} responses accepted`}</p>`:''}
 ${isGM()?(rows?rowsHTML(rows):'')+rollForm:rollForm+`<p class="agu-note">${sum.pending} ${sum.pending===1?'roll':'rolls'} still pending.</p>`}
 ${isGM()?`<div class="agu-actions agu-session-actions">${btn('cancel','Cancel Session',{kind:'ghost'})}${btn('resolve','End & Record',{kind:'primary'})}</div>`:''}
 </section>`;
}
/** Rolls. 0.26.0: the GM gets sub-tabs Current (the check, its result, Start Rolls) and History (finished checks). */
const ROLLS_SUBS=[{id:'current',label:'Current'},{id:'history',label:'History'}];
function rollsCurrent(app){const active=activeSession(),res=getResult();
 const idle=res?resultView(res):isGM()?empty('No rolls running','Start one with Start Rolls below.',{icon:'fa-dice-d20'}):empty('No roll requested yet','When your GM asks for a roll, it appears here.',{icon:'fa-dice-d20'});
 return (active?sessionView(active,app):idle)+createPanel(app,{idle:!active&&!res});}
function rollsView(app){
 if(!isGM())return rollsCurrent(app);
 const sub=ROLLS_SUBS.some(t=>t.id===app.rollsSub)?app.rollsSub:'current';
 return `${subTabs({group:'agu-rolls',label:'Rolls sections',tabs:ROLLS_SUBS.map(t=>({...t,count:t.id==='history'?getHistory().length:undefined})),selected:sub})}<section ${tabPanelAttrs('agu-rolls',sub)} class="agu-subpanel">${sub==='history'?historyView(app):rollsCurrent(app)}</section>`;}
async function openUuid(uuid){const doc=await fromUuid(uuid);if(!doc?.sheet)throw Error('That document could not be found or has no sheet.');doc.sheet.render(true);}
/** Roll Tables (GM only: 0.26.0 hides the tab from players, who only ever had an empty page). */
function tableView(app){if(!isGM())return '';
 const tables=[...game.tables].sort((a,b)=>a.name.localeCompare(b.name));
 const recipients=[...game.users].filter(u=>!u.isGM).map(u=>`<label class="ag-field ag-field--inline"><input type="checkbox" name="agu-recipient" value="${E(u.id)}">${E(u.name)}</label>`).join('');
 return `<section class="ag-card agu-card"><h2>RollTable Messenger</h2><p class="ag-field__hint">Rolls with Foundry's own RollTable draw; documents are linked in the message.</p>${tables.length?`<label class="ag-field">Foundry RollTable<select id="agu-table">${tables.map(t=>option(t.id,t.name,t.id)).join('')}</select></label>`:'<p class="ag-notice ag-notice--info"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>This world has no RollTables yet. Create one in the Rollable Tables sidebar tab, then it is listed here.</span></p>'}<div class="agu-actions">${btn('table-roll','Roll Privately',{icon:'fa-dice',disabled:!tables.length})}</div><label class="ag-field">Outgoing message<textarea id="agu-table-message" rows="3">${E(app.tableDraft)}</textarea></label><fieldset><legend>Recipients (none = public to all)</legend>${recipients?`<div class="agu-choices">${recipients}</div>`:'<p class="ag-field__hint">No players yet. Players appear here when they join.</p>'}</fieldset><label class="ag-field ag-field--inline"><input type="checkbox" id="agu-table-auto" ${app.tableAuto?'checked':''}>Send drawn results automatically</label><div class="agu-actions">${btn('table-send','Send Message',{kind:'primary',disabled:!app.tableDraft.trim()})}</div></section>${drawPanel(app)}`;
}
function drawPanel(app){const d=app.lastDraw;if(!d?.length)return '';
 return `<section class="ag-card agu-card"><h3>Last draw</h3>${rowsHTML(d.map(r=>r.kind==='document'?rowHTML({lead:r.img?`<img class="ag-row__icon agu-status-icon" src="${E(r.img)}" alt="">`:'',title:E(r.label),end:`<span class="ag-badge">Document</span>${btn('open-uuid','Open',{kind:'sm',attrs:`data-open-uuid="${E(r.uuid)}" aria-label="Open ${E(r.label)}"`})}`}):rowHTML({title:E(r.label)})))}</section>`;}
function conditionIcon(id){return `<img class="agu-status-icon" src="${E(iconFor(id))}" alt="">`;}
/** GM only: one row per condition with its icon, Choose icon… and Reset icon (they change the saved icon now). */
function conditionIconsFold(){
 if(!isGM())return '';
 const choices=conditionChoices(),custom=customStatusIds().map(id=>({id,label:anyLabel(id),img:iconFor(id),custom:Boolean(conditionIcons()[id])})),all=[...choices,...custom],icons=conditionIcons();
 const rows=all.map(x=>{const has=Boolean(icons[x.id]);return `<li class="agu-icon-row"><img class="agu-status-icon" src="${E(x.img)}" alt=""><span class="agu-icon-name">${E(x.label)}${has?' <span class="ag-badge">Custom icon</span>':''}</span>${btn('pick-condition-icon','Choose icon…',{kind:'sm',attrs:`data-status="${E(x.id)}" aria-label="Choose an icon for ${E(x.label)}"`})}${btn('reset-condition-icon','Reset icon',{kind:'ghost sm',disabled:!has,attrs:`data-status="${E(x.id)}" aria-label="Reset the icon of ${E(x.label)}"`})}</li>`;}).join('');
 return fold({key:'condition-icons',title:'Condition icons',count:Object.keys(icons).length?`${Object.keys(icons).length} custom`:undefined,body:`<p class="ag-field__hint"><span class="ag-badge ag-badge--warn agu-now" ${tip('These buttons change the saved icon now; they do not wait for any Save Changes')}><i class="fa-solid fa-bolt" aria-hidden="true"></i> Applies now</span> Pick your own picture for a condition. It shows beside the condition in this window, the overlay and the Character Hub conditions list. Token status icons are not changed.</p><ul class="agu-icon-list">${rows}</ul>`});
}
function statusSourceLine(actor,id){
 const sources=resolveStatusSources(actor,id);
 if(!sources.length)return `<span class="agu-source">No active effect found for this status; it may come from the system or another module.</span>`;
 return sources.map(x=>{
  let origin='';
  if(x.origin){let doc=null;try{doc=fromUuidSync(x.origin);}catch{}
   origin=` · from ${doc?.name?linkButton(doc.name,{data:{openUuid:x.origin}}):E(x.parentName||'unknown source')}`;}
  else if(x.parentName&&!x.onActor)origin=` · from ${E(x.parentName)}`;
  return `<span class="agu-source">Effect: <strong>${E(x.name)}</strong>${origin}${x.onActor?'':' (item effect: Remove disables it)'}${x.disabled?' (disabled)':''}</span>`;
 }).join('');
}
/** GM: who holds condition control, each with Revoke (immediate). A controller sees that they hold it. */
function controllersLine(){
 if(isGM()){const list=[...game.users].filter(u=>!u.isGM&&isController(getControllers(),u.id));
  return `<div class="agu-line agu-controllers"><span>Condition controllers: ${list.length?list.map(u=>`<span class="ag-badge">${E(u.name)}${btn('revoke-controller','Revoke',{kind:'ghost sm',attrs:`data-user="${E(u.id)}" aria-label="Revoke condition control from ${E(u.name)}"`})}</span>`).join(' '):'none'}</span><small class="agu-source">Grant in GM Setup.</small></div>`;}
 return controlsConditions()?`<div class="agu-line agu-controllers"><span class="ag-badge ag-badge--ok" ${tip('The GM lets you also apply and remove native conditions on other players\' characters')}><i class="fa-solid fa-hand-sparkles" aria-hidden="true"></i>Condition controller</span></div>`:'';}
function conditionsView(app){const characters=partyCharacters();const actor=characters.find(a=>a.id===app.actorId)||characters[0];const statuses=actor?[...(actor.statuses||[])]:[],known=conditionChoices();
 // 0.26.1: exactly one option is selected (the last pick, else the first); every option used to carry `selected`, so the list
 // reset to its last entry on each re-render and Apply sent that status instead of the one chosen.
 const pick=known.some(x=>x.id===app.conditionPick)?app.conditionPick:known[0]?.id;
 const showSources=actor&&(isGM()||actor.testUserPermission?.(game.user,'OBSERVER'));
 const roster=characters.map(a=>`<button type="button" data-condition-actor="${E(a.id)}" class="agu-roster-row ${actor?.id===a.id?'active':''}"><span class="agu-who"><span>${E(a.name)}</span></span><span class="agu-roster-status">${[...(a.statuses||[])].map(s=>conditionIcon(s)+`<span>${E(statusLabel(a,s))}</span>`).join('')||'No conditions'}</span></button>`).join('');
 const details=statuses.length?statuses.map(id=>{const unknown=!statusConfig(id);
  return rowHTML({title:`<span class="agu-status-title">${conditionIcon(id)}${E(statusLabel(actor,id))}${unknown?`<span class="ag-badge ag-badge--warn" ${tip('Not a native Foundry status')}>Custom</span>`:''}${isReadOnlyStatus(id)?`<span class="ag-badge" ${tip(READ_ONLY_STATUS_HINT)}><i class="fa-solid fa-lock" aria-hidden="true"></i>Read only</span>`:''}</span>`,meta:isReadOnlyStatus(id)?`${E(READ_ONLY_STATUS_HINT)}.`:unknown&&showSources?statusSourceLine(actor,id):'',end:canRemove(actor,id)?btn('remove-status','Remove',{kind:'sm',attrs:`data-status="${E(id)}" aria-label="Remove ${E(statusLabel(actor,id))} from ${E(actor.name)}"`}):'',cls:'agu-condition-row'});}):[];
 const detailList=details.length?rowsHTML(details):`<p class="ag-field__hint">No conditions on this character right now.</p>`;
 const overlayOn=game.settings.get(ID,'overlayOpen')===true;
 return `<section class="ag-card agu-card"><div class="agu-line"><h2>Party Conditions</h2>${btn('toggle-overlay',overlayOn?'Close Overlay':'Pop Out Overlay',{kind:'sm',icon:'fa-up-right-from-square',attrs:`aria-pressed="${overlayOn}"`})}</div><div class="agu-party-panes"><section><h3>Party Characters</h3>${roster||empty('No characters to show',isGM()?'Create a character to see its conditions here.':'Party characters appear here once your GM shares them with you.')}</section><section><h3>${E(actor?.name||'Select a character')}</h3>${detailList}${actor&&canApplyTo(actor)?`<div class="agu-compact"><label class="ag-field">Native condition<span class="agu-pick">${pickerHTML({id:'agu-condition-status',iconId:'agu-condition-icon',choices:known,pick,label:'Native condition'})}</span></label>${btn('add-status','Apply condition',{kind:'primary'})}</div>`:''}</section></div>${controllersLine()}${conditionIconsFold()}<p class="ag-field__hint">Who may change conditions, Custom and read-only statuses: see Help.</p></section>`;
}
/** Rolls → History (GM): finished and cancelled checks, newest first. */
function historyView(app){if(!isGM())return '';
 const history=getHistory();
 if(!history.length)return empty('No finished checks yet','Group Checks and Roll Requests appear here when they end.',{icon:'fa-clock-rotate-left'});
 return `<div class="ag-toolbar"><span class="ag-toolbar__count">${history.length} ${history.length===1?'check':'checks'}, newest first</span></div>${rowsHTML(history.map(s=>{
  const sm=summary(s),detail=s.slots.map(sl=>`${game.actors.get(sl.actorId)?.name??'Unavailable Actor'}: ${sl.status==='accepted'?`${sl.skill?skillName(sl.skill):'Roll'} ${sl.total}${s.kind==='request'&&s.dc!==null?` (${sl.total>=s.dc?'Success':'Failure'} vs DC ${s.dc})`:''}`:sl.status==='skipped'?'Skipped':'No roll'}`).join(' · ');
  const outcome=s.status==='cancelled'?'Cancelled':sm.result==='no-result'?'No Result':sm.result==='completed'?'Recorded':sm.result==='success'?'Success':'Failure';
  const when=`${new Date(s.closedAt||s.createdAt).toLocaleString()}${s.kind==='group'&&sm.average!==null?` · Average ${sm.average.toFixed(1)}`:''}`;
  return rowHTML({title:E(s.name),meta:`${E(detail)}<br>${E(when)}`,end:`<span class="ag-badge ${outcome==='Success'?'ag-badge--ok':outcome==='Failure'?'ag-badge--danger':''}">${E(sessionKind(s))} · ${E(outcome)}</span>`,cls:'agu-log-row'});
 }),{cls:'agu-roll-history'})}`;
}
/** Help, grouped by tab, steps as lists. A player sees only their own steps; the GM also sees the GM parts. */
function helpHtml(){const gm=isGM(),sec=(title,body)=>`<h3>${title}</h3>${body}`,ul=items=>`<ul>${items.filter(Boolean).map(i=>`<li>${i}</li>`).join('')}</ul>`;
 const rolls=sec('Rolls',gm?ul([
  '<strong>Start a check:</strong> open <em>Start Rolls</em>, choose the <em>Result</em> type, tick the <em>Participating characters</em> and <em>Skills</em>, set the <em>DC</em>, then <em>Start Rolls</em>. An empty DC records rolls without a pass or fail. Players pick advantage or disadvantage when they roll.',
  '<em>Group result</em> (a Group Check): everyone rolls; the average is compared with the DC for one pass or fail.',
  '<em>Individual rolls</em> (a Roll Request): each character makes one roll of one skill; each result is shown.',
  'Only one check runs at a time. It ends when everyone has rolled. <em>End &amp; Record</em> ends it early; <em>Cancel Session</em> drops it; <em>Skip One</em> skips one roll.',
  '<em>History</em> lists finished and cancelled checks, newest first.'
 ]):ul([
  'When the GM asks for a roll, <em>Your roll is requested</em> shows here.',
  'Pick the character, the skill (for a group check, one of the allowed skills) and the roll mode, then <em>Roll Now</em>.'
 ]));
 const tables=gm?sec('Roll Tables',ul([
  'Pick a <em>Foundry RollTable</em>, then <em>Roll Privately</em>. The draw uses Foundry\'s own RollTable.',
  'Edit the <em>Outgoing message</em>, then <em>Send Message</em>. Tick players to whisper it to them only (GMs always see it).',
  'Text, document and compendium results work; documents are linked in the message and open with <em>Open</em>.'
 ])):'';
 const cond=sec('Conditions',ul([
  '<strong>See:</strong> pick a character under <em>Party Characters</em> to list its conditions.',
  '<strong>Apply:</strong> pick a <em>Native condition</em>, then <em>Apply condition</em>. <strong>Remove:</strong> <em>Remove</em> on its row.',
  `<strong>Who may change what:</strong> players change native conditions on their own character and on any monster, NPC or creature (the Character Hub's Target switch reaches tokens). Another player's character is for the GM or a condition controller${gm?'':controlsConditions()?' (you are one)':''}.`,
  '<em>Custom</em> statuses (not listed by Foundry) are traced to the effect that grants them; only the GM can remove them.',
  '<em>Read only</em> statuses, such as the Strain chip, are changed where they come from: Ashen Gate | Cinders or the Character Hub Strain bar.',
  'Automatic duration, exhaustion and concentration management are not part of Utilities.'
 ])+'<p><strong>Overlay</strong></p>'+ul([
  '<em>Pop Out Overlay</em> opens it; <em>Close Overlay</em> closes it. You can apply a condition from it too.',
  'Your own character is listed first. The person/group button switches between only your character and the whole party. It changes what you see, not what you may do.',
  'The background slider fades the overlay for you only. Both are remembered on this browser.'
 ])+'<p><strong>Condition picker</strong></p>'+ul([
  'Conditions show with their icon, under headers (Incapacitating, Movement restricting, Sensory and mental, Debilitating, Buffs and stances, Other). A condition listed twice under the same name and icon shows once.',
  'Open with a click, Enter, Space or Down. Up, Down, Home and End move; Enter or Space choose; Escape closes; typing jumps to a name.',
  'Resize the open list: drag its bottom-right corner, press Shift with an arrow key (Shift and Backspace resets), or use <em>Smaller</em>, <em>Larger</em> and <em>Reset size</em>. It never grows past the screen; your size is remembered on this browser.'
 ])+(gm?'<p><strong>GM</strong></p>'+ul([
  '<em>Condition controllers</em> (granted in GM Setup) may also change other players\' characters. <em>Revoke</em> on the Conditions tab removes it at once, after you confirm.',
  '<em>Condition icons</em>: <em>Choose icon…</em> and <em>Reset icon</em> change a condition\'s picture at once, here, in the overlay and in the Character Hub. Token status icons stay as they are.',
  'Removing a Custom status asks you to confirm first.'
 ]):''));
 const setup=gm?sec('GM Setup',ul([
  '<em>Player Access</em> shows the Utilities launcher to players. Actor ownership is not changed.',
  '<em>Condition controllers</em>: tick the players who may change conditions on every character.',
  '<strong>Features:</strong> switch <em>Group rolls</em>, <em>Roll tables</em> and <em>Conditions</em> on or off. A feature that is off has no tab, no Dock entry and nothing for other modules; its saved settings are kept for when it comes back.',
  'Nothing changes until <em>Save Changes</em>; <em>Cancel</em> discards. A Features change applies after you reload the world.',
  'Skipping a roll, ending or cancelling a check and removing a Custom status ask you to confirm first.',
  'The party stash, the purse and Award Gold are in Ashen Gate | Party Fund.'
 ])):'';
 return `<p><strong>Utilities</strong> holds the party tools for running a session. A request you make (a condition) goes only to the GM, and the answer only to you.</p>${on('groupRolls')?rolls:''}${on('rollTables')?tables:''}${on('conditions')?cond:''}${setup}`;}
/** 0.45.0: the Combat Rolls panel left for its own module. A one-line pointer, shown to the GM only while that module is not active. */
const COMBAT_ROLLS_ID='ashen-gate-combat-rolls';
const combatRollsActive=()=>game.modules?.get?.(COMBAT_ROLLS_ID)?.active===true;
/** 0.49.0: Shops left for their own module; 0.51.0: the party stash, the purse and Award Gold left for Ashen Gate | Party Fund. One line each, shown to the GM only while that module is not active (or too old). */
const MOVED_POINTERS=[['ashen-gate-merchants','Shops are now their own module: Ashen Gate | Merchants.']];
const infoLine=(id,text)=>`<p class="ag-notice ag-notice--info" data-moved-pointer="${id}"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>${E(text)}</span></p>`;
const movedPointers=()=>{const fund=fundNotice(game);return MOVED_POINTERS.filter(([id])=>game.modules?.get?.(id)?.active!==true).map(([id,text])=>infoLine(id,text)).join('')+(fund?infoLine('ashen-gate-party-fund',fund):'');};
const combatRollsPointer=()=>combatRollsActive()?'':`<p class="ag-notice ag-notice--info" data-combat-rolls-pointer><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>Combat Rolls is now its own module: Ashen Gate | Combat Rolls</span></p>`;
/** GM Setup: settings only. Nothing saves until Save Changes in the footer (D4: Player Access too); Cancel discards. */
function setupView(){
 const box=(id,on,label,hint)=>`<div class="agu-setting"><label class="ag-field ag-field--inline"><input id="${id}" type="checkbox" data-setup-field ${on?'checked':''}>${E(label)}</label><p class="ag-field__hint agu-setting__hint">${E(hint)}</p></div>`;
 const cond=on('conditions')?`<h3>Conditions</h3>${conditionControllersField()}`:'';
 return `<section class="ag-card agu-card agu-setup"><h2>GM Setup</h2>${combatRollsPointer()}${movedPointers()}${box('agu-access',game.settings.get(ID,'playerAccessEnabled')===true,'Player Access','Shows the Utilities launcher to players. Native Actor ownership is not changed.')}${featuresSection()}${cond}</section>`;}
/**
 * GM Setup > Features (0.46.0): one switch per feature. Saved with Save Changes like the rest of GM Setup. A change applies after a
 * reload (hooks, the api and the Dock are set up once at start), and switching a feature off never deletes its saved data.
 */
function featuresSection(){
 const rows=featureStates(savedFeatures()).map(f=>{const pending=f.enabled!==on(f.id);
  return `<div class="agu-setting"><label class="ag-field ag-field--inline"><input id="agu-feature-${E(f.id)}" type="checkbox" data-feature="${E(f.id)}" data-setup-field ${f.enabled?'checked':''}>${E(f.label)}</label>${pending?`<span class="ag-badge ag-badge--warn" data-feature-pending="${E(f.id)}">Applies after reload</span>`:''}<p class="ag-field__hint agu-setting__hint">${E(f.description)}</p></div>`;}).join('');
 return `<h3>Features</h3><p class="ag-field__hint agu-setting__hint">Switch parts of Utilities on or off. A change applies after you reload the world. Switching a feature off hides it and removes it from the API other modules read; its saved data stays as it is.</p>${rows}`;
}
/** GM Setup: tick players who may apply and remove native conditions on every character (saved with Save Changes). */
function conditionControllersField(){const players=[...game.users].filter(u=>!u.isGM),ctrl=getControllers();
 return `<div class="agu-setting"><fieldset class="ag-field agu-controller-list"><legend>Condition controllers</legend>${players.length?players.map(u=>`<label class="ag-field ag-field--inline"><input type="checkbox" name="agu-controller" value="${E(u.id)}" data-setup-field ${isController(ctrl,u.id)?'checked':''}>${E(u.name)}</label>`).join(''):'<span class="agu-source">No players in this world.</span>'}</fieldset><p class="ag-field__hint agu-setting__hint">Every player can already change conditions on their own character and on any monster or NPC. Ticked players can also change other players' characters, like you, and nothing else. They need Player Access to open Utilities. Revoke here or in the Conditions tab at any time.</p></div>`;}
/** Window footer, only where there is a draft to save: GM Setup gets Cancel / status / Save Changes. */
function footerHTML(app){
 if(app.tab==='setup'&&isGM())return `<footer class="ag-footer agu-footer">${btn('setup-cancel','Cancel',{kind:'ghost'})}<span class="ag-footer__status" role="status" data-setup-status>${E(app.setupStatus??'')}</span>${btn('save-access','Save Changes',{kind:'primary'})}</footer>`;
 return '';
}
/** The top tabs for this user. 0.26.0: roll History is a sub-tab of Rolls; Roll Tables is GM only, after the shared tabs. */
function windowTabs(){
 return [...(on('groupRolls')?[['rolls','Rolls','fa-dice-d20']]:[]),...(on('conditions')?[['conditions','Conditions','fa-heart-pulse']]:[]),...(isGM()?[...(on('rollTables')?[['tables','Roll Tables','fa-table-list',true]]:[]),['setup','GM Setup','fa-gears',true]]:[])];
}
class UtilitiesApp extends ApplicationV2 {
 static DEFAULT_OPTIONS={id:'ashen-gate-utilities-window',classes:['ag-app','ag-utilities','agu-window'],window:{title:'Ashen Gate | Utilities',resizable:true,minimizable:true},position:{width:900,height:690}};
 // Compact size; Comfortable (General Manager → My Appearance) scales it when the window is created.
 constructor(options={}){super({...options,position:{...windowSize(UtilitiesApp.DEFAULT_OPTIONS.position),...options.position}});this.setupStatus='';this.tab='rolls';this.rollsSub='current';this.rollMode='group';this.actorId='';this.rollActorId='';this.tableDraft='';this.tableAuto=false;this.lastDraw=[];
  // 0.26.0: GM Setup's unsaved edits are guarded (tab switch, close); 
  this.setupGuard=guardDirty({status:()=>this.element?.querySelector?.('[data-setup-status]'),onChange:d=>{this.setupStatus=d?'Unsaved changes':'';}});
  this.ui=uiState(ID);}
 async _renderHTML(){if(!permitted())throw Error('Utilities is hidden for players.');this.tab=normalizeTab(this.tab);
  // 0.26.0: the old History tab is Rolls → History.
  if(this.tab==='history'){this.tab='rolls';this.rollsSub='history';}
  const tabs=windowTabs();
  if(!tabs.some(t=>t[0]===this.tab))this.tab=tabs[0]?.[0]??'';
  const body=this.tab==='rolls'?rollsView(this):this.tab==='tables'&&isGM()?tableView(this):this.tab==='conditions'?conditionsView(this):this.tab==='setup'&&isGM()?setupView():empty(tabs.length?'Nothing to show here':'No Utilities features are on',tabs.length?'':isGM()?'Switch features on in GM Setup, then reload.':'Your GM has not switched any Utilities feature on.');
  const version=game.modules.get(ID)?.version??VERSION;
  const appearance=appearanceOpener()?`<button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-open-appearance ${tip('Open My Appearance: your own skin and size')}><i class="fa-solid fa-palette" aria-hidden="true"></i> My Appearance</button>`:'';
  const tabBar=tabs.map(([id,label,icon,gm])=>`<button type="button" role="tab" id="agu-tab-${id}" data-tab="${id}" aria-controls="agu-main-panel" aria-selected="${this.tab===id}" tabindex="${this.tab===id?0:-1}" class="${[this.tab===id?'active':'',gm?'ag-tab--gm':''].filter(Boolean).join(' ')}"><i class="fa-solid ${icon}" aria-hidden="true"></i>${E(label)}</button>`).join('');
  return `<div class="agu-root"><header class="ag-header agu-header"><div class="ag-header__title"><h1><span class="ag-header__brand">Ashen Gate</span> | Utilities</h1></div><div class="ag-header__meta">${appearance}<span class="ag-version">v${E(version)}</span><button type="button" class="ag-btn ag-btn--ghost ag-btn--sm" data-action="help"><i class="fa-solid fa-circle-question" aria-hidden="true"></i> Help</button></div></header><nav class="ag-tabs ag-tabs--scroll agu-tabs" role="tablist" aria-label="Utility sections">${tabBar}</nav><main class="agu-main" id="agu-main-panel" role="tabpanel" aria-labelledby="agu-tab-${this.tab}">${body}</main>${footerHTML(this)}</div>`;
 }
 // Appearance needs no wiring here: the kit's --ag-* tokens are inherited from the document,
 // which General Manager (when active) keeps in sync with the user's skin.
 _replaceHTML(html,content){
  // 0.26.0: focus and the scroll position survive a re-render (§9.6).
  const active=globalThis.document?.activeElement,key=active&&content.contains?.(active)?focusKey(active):null,scroll=content.querySelector?.('.agu-main')?.scrollTop??0;
  content.innerHTML=html;guardKeys(content);this.bind(content);
  const main=content.querySelector?.('.agu-main');if(main&&scroll)main.scrollTop=scroll;
  restoreFocus(content,key);
 }
 /** A top tab switch: asks first when GM Setup has unsaved edits (they would be lost). */
 async selectTab(tab){if(tab===this.tab)return;if(this.tab==='setup'&&!(await this.setupGuard.confirm()))return;this.tab=tab;this.setupStatus='';await this.render();}
 /** Closing asks first when GM Setup has unsaved edits. */
 async close(options){
  if(!options?.force){
   if(!(await this.setupGuard.confirm()))return this;
  }
  return super.close(options);
 }
 bind(root){
  const nav=root.querySelector('.agu-tabs');
  if(nav){bindTablist(nav);for(const el of nav.querySelectorAll('[data-tab]'))el.addEventListener('click',()=>{this.selectTab(el.dataset.tab).catch(error);});}
  // Sub-tabs (Rolls): one Tab stop, arrow keys; each module handler still runs on click.
  for(const list of root.querySelectorAll('.ag-tabs--sub'))bindTablist(list);
  // Value switches (Change coins action and Whose coins): arrow keys, one Tab stop per group.
  for(const g of root.querySelectorAll('[role="radiogroup"]'))bindRadioGroups(g);
  for(const b of root.querySelectorAll('[id^="agu-rolls-tab-"]'))b.addEventListener('click',()=>{this.rollsSub=b.dataset.tab;this.render().catch(error);});
  const start=root.querySelector('[data-start-rolls] details');
  start?.addEventListener('toggle',()=>{this.startOpen=start.open;});
  closePicker();
  const condPick=root.querySelector('#agu-condition-status');if(condPick)bindPicker(condPick,{choices:conditionChoices(),onChange:id=>{this.conditionPick=id;}});
  bindFolds(root,this.ui);
  for(const r of root.querySelectorAll('input[name="agu-mode"]'))r.addEventListener('change',()=>{this.rollMode=r.value;const group=r.value==='group';
   for(const el of root.querySelectorAll('[data-group-only]'))el.hidden=!group;
   const hint=root.querySelector('#agu-skill-hint');if(hint)hint.textContent=group?'Characters choose from the picked skills.':'Pick exactly one skill.';
   const title=root.querySelector('#agu-title');if(title)title.placeholder=group?'New Group Check':'New Roll Request';
   if(!group)[...root.querySelectorAll('.agu-skill[aria-pressed="true"]')].slice(1).forEach(x=>x.setAttribute('aria-pressed','false'));});
  // Skill chips: toggle; Individual rolls keeps exactly one.
  for(const c of root.querySelectorAll('.agu-skill'))c.addEventListener('click',()=>{const on=c.getAttribute('aria-pressed')==='true',single=this.rollMode==='individual';
   if(single)for(const x of root.querySelectorAll('.agu-skill'))x.setAttribute('aria-pressed','false');
   c.setAttribute('aria-pressed',String(single?true:!on));});
  root.querySelector('[data-open-appearance]')?.addEventListener('click',()=>{const open=appearanceOpener();if(!open)return ui.notifications?.warn('General Manager is not active, so there are no appearance settings to open.');Promise.resolve(open()).catch(error);});
  for(const b of root.querySelectorAll('[data-condition-actor]'))b.addEventListener('click',async()=>{this.actorId=b.dataset.conditionActor;await this.render();});
  root.querySelector('#agu-roll-actor')?.addEventListener('change',e=>{this.rollActorId=e.target.value;this.render().catch(error);});
  root.querySelector('#agu-roll-skill')?.addEventListener('change',e=>{const actor=game.actors.get(root.querySelector('#agu-roll-actor')?.value),m=actor?skillRollMode(actor,e.target.value):{mode:0,sources:[]};const sel=root.querySelector('#agu-roll-mode');if(sel)sel.value=String(m.mode);const hint=root.querySelector('#agu-mode-hint');if(hint)hint.textContent=modeHint(m);});
  for(const b of root.querySelectorAll('[data-open-uuid]'))b.addEventListener('click',ev=>{ev.preventDefault();openUuid(b.dataset.openUuid).catch(error);});
  root.querySelector('#agu-table-message')?.addEventListener('input',e=>{this.tableDraft=e.target.value;const b=root.querySelector('[data-action="table-send"]');if(b)b.disabled=!this.tableDraft.trim();});
  root.querySelector('#agu-table-auto')?.addEventListener('change',e=>{this.tableAuto=e.target.checked;});
  if(this.tab==='setup'&&isGM())this.setupGuard?.watch(root.querySelector('.agu-setup'));
  for(const b of root.querySelectorAll('[data-action]'))b.addEventListener('click',()=>this.handle(b.dataset.action,b,root).catch(error));
 }
 /**
  * Every [data-action] button of the window and the embed. 0.27.1: when the action is done (a dialog it opened
  * confirmed or cancelled, the view re-rendered), focus goes back to the button, or after Take to the nearest Take.
  */
 async handle(action,b,root){if(b.disabled)return;b.disabled=true;const keys=[focusKey(b)];try{
  if(action==='start'){
   const val=q=>root.querySelector(q)?.value,checked=n=>[...root.querySelectorAll(`input[name="${n}"]:checked`)].map(x=>x.value);
   const session=await startRolls({mode:checked('agu-mode')[0]??this.rollMode??'group',title:val('#agu-title'),actors:checked('agu-participant'),skills:[...root.querySelectorAll('.agu-skill[aria-pressed="true"]')].map(x=>x.dataset?.skill??x.value),rollsPerActor:val('#agu-roll-count')??1,dc:val('#agu-dc')??''});
   this.rollPrefill=null;this.startOpen=undefined;ui.notifications.info(`${sessionKind(session)} sent to selected players.`);return;
  }
  if(action==='help'){await helpDialog('Utilities Help',helpHtml(),{root,start:isGM()?['<strong>Rolls</strong>: pick characters and skills, then send a group check or a roll request.','<strong>Conditions</strong>: apply or remove a condition; everyone sees it on the token.','<strong>GM Setup</strong> &rarr; <strong>Features</strong> turns each part on or off.']:undefined});return;}
  if(action==='roll'){await rollFromActor(root);return;}
  if(action==='clear-result'){if(!isGM())throw Error('GM only.');await game.settings.set(ID,'lastResult',{});return;}
  if(action==='skip'||action==='resolve'||action==='cancel'){
   if(!isGM())throw Error('GM only.');const session=activeSession();if(!session)throw Error('No active check.');
   const msg=action==='skip'?`Skip one contribution for ${game.actors.get(b.dataset.actor)?.name||'the character'}?`:action==='resolve'?'End now? All remaining contributions will be marked Skipped and the result saved to History.':'Cancel this interaction and save it in History?';
   if(!await confirmDialog(msg,{title:action==='skip'?'Skip this contribution?':action==='resolve'?'End this check?':'Cancel this interaction?',yes:action==='skip'?'Skip contribution':action==='resolve'?'End and record':'Cancel interaction',no:'Keep going'}))return;
   await queueSession(async()=>{const latest=activeSession();if(!latest||latest.id!==session.id)throw Error('Session has changed.');
    if(action==='skip')skipRoll(latest,{actorId:b.dataset.actor,reason:'GM-confirmed',userId:game.user.id});
    if(action==='resolve')resolveNow(latest,{userId:game.user.id});
    if(action==='cancel')cancelSession(latest,{userId:game.user.id});
    await storeSession(latest);
   });
   return;
  }
  if(action==='table-roll'){
   if(!isGM())throw Error('GM only.');const table=game.tables.get(root.querySelector('#agu-table')?.value);if(!table)throw Error('Choose a native RollTable.');
   if(typeof table.draw!=='function')throw Error('This Foundry version has no RollTable draw.');
   // Foundry's own draw handles formulas, ranges, replacement and drawn-state; we only present the results.
   const drawn=await table.draw({displayChat:false});const results=(drawn?.results||[]).map(describeTableResult);
   if(!results.length)throw Error('The table returned no results. It may be empty or fully drawn without replacement.');
   this.lastDraw=results;
   this.tableDraft=results.map(x=>x.chat).filter(Boolean).join('\n').slice(0,3000);
   if(!this.tableDraft.trim())throw Error('RollTable returned no text.');
   if(this.tableAuto){await sendMessage(this.tableDraft,root);this.tableDraft='';ui.notifications.info('RollTable result sent.');}
   await this.render();return;
  }
  if(action==='table-send'){if(!isGM())throw Error('GM only.');await sendMessage(root.querySelector('#agu-table-message')?.value||'',root);this.tableDraft='';await this.render();return;}
  if(action==='remove-status'){const actor=game.actors.get(this.actorId)||partyCharacters()[0];if(!actor)throw Error('Select a character.');await removeFromUI(actor,b.dataset.status);await this.render();return;}
  if(action==='pick-condition-icon'){if(!isGM())throw Error('GM only.');const id=b.dataset.status,FP=foundry.applications?.apps?.FilePicker?.implementation??globalThis.FilePicker?.implementation??globalThis.FilePicker;
   if(!iconableIds().includes(id))throw Error('That condition no longer exists.');if(!FP)throw Error('The file picker is not available.');
   new FP({type:'image',current:conditionIcons()[id]||'',callback:path=>{setConditionIcon(id,path).then(()=>ui.notifications?.info(`Icon set for ${anyLabel(id)}.`)).catch(error);}}).render(true);return;}
  if(action==='reset-condition-icon'){if(!isGM())throw Error('GM only.');const id=b.dataset.status;await setConditionIcon(id,'');ui.notifications?.info(`${anyLabel(id)} uses its own icon again.`);return;}
  if(action==='add-status'){
   const actor=game.actors.get(this.actorId)||partyCharacters()[0];if(!actor)throw Error('Select a character.');const id=root.querySelector('#agu-condition-status')?.value;this.conditionPick=id;
   if(isReadOnlyStatus(id))throw Error(`${statusName(id)} can't be applied here. ${READ_ONLY_STATUS_HINT}.`);
   try{ui.notifications?.info(await applyCondition(actor.id,id));}finally{await this.render();}
   return;
  }
  if(action==='revoke-controller'){const u=game.users.get(b.dataset.user);if(!await confirmDanger(`Revoke condition control from ${u?.name??'this player'}? They can then only change conditions on their own characters, if you allow that.`,{title:`Revoke condition control from ${u?.name??'this player'}?`,yes:'Revoke control'}))return;await setController(b.dataset.user,false);ui.notifications?.info(`${u?.name??'The player'} is no longer a condition controller.`);return;}
  if(action==='toggle-lock'){await setUnlocked(b.dataset.actor,!isUnlocked(getUnlocks(),b.dataset.actor));return;}
  if(action==='toggle-overlay'){await game.settings.set(ID,'overlayOpen',game.settings.get(ID,'overlayOpen')!==true);await this.render();return;}
  if(action==='setup-cancel'){if(!isGM())throw Error('GM only.');this.setupGuard?.markClean();this.setupStatus='';await this.render();return;}
  if(action==='save-access'){if(!isGM())throw Error('GM only.');await game.settings.set(ID,'playerAccessEnabled',Boolean(root.querySelector('#agu-access')?.checked));const ownBox=root.querySelector('#agu-owner-conditions');if(ownBox&&ownBox.checked!==ownersManage())await setOwnersManage(ownBox.checked);const ctrlBoxes=[...(root.querySelectorAll?.('input[name="agu-controller"]')??[])];if(ctrlBoxes.length)await setControllers(ctrlBoxes.filter(x=>x.checked).map(x=>x.value));const featBoxes=[...(root.querySelectorAll?.('input[data-feature]')??[])],featPatch=Object.fromEntries(featBoxes.filter(x=>isFeatureId(x.dataset.feature)&&x.checked!==featureEnabled(savedFeatures(),x.dataset.feature)).map(x=>[x.dataset.feature,x.checked]));const featChanged=Object.keys(featPatch).length?(await setFeatures(featPatch)).changed:false;this.setupGuard?.markClean();this.setupStatus='Saved';const st=root.querySelector?.('[data-setup-status]');if(st)st.textContent=this.setupStatus;ui.notifications.info(featChanged?'GM Setup saved. Reload the world to apply the feature changes.':'GM Setup saved.');if(featChanged)await this.render();return;}
 }finally{b.disabled=false;refocusSoon(root,keys);}}
}
async function sendMessage(raw,root){if(!isGM())throw Error('GM only.');const content=String(raw).trim();if(!content||content.length>3000)throw Error('Message must be 1–3000 characters.');const selected=[...root.querySelectorAll('input[name="agu-recipient"]:checked')].map(x=>x.value),valid=selected.filter(id=>game.users.get(id)&&!game.users.get(id).isGM);if(valid.length!==selected.length)throw Error('Invalid recipients.');
 await ChatMessage.create({content:`<p>${E(content).replace(/\n/g,'<br>')}</p>`,whisper:valid.length?[...new Set([...valid,...game.users.filter(u=>u.isGM).map(u=>u.id)])]:[],speaker:ChatMessage.getSpeaker()});
}
async function rollFromActor(root){
 if(activeRoll)throw Error('A roll is already in progress.');if(!permitted())throw Error('Player Access hidden.');if(![...game.users].some(u=>u.isGM&&u.active))throw Error('A GM must be connected to receive this roll.');
 const s=activeSession();if(!s)throw Error('No active check.');const actor=game.actors.get(root.querySelector('#agu-roll-actor')?.value),skill=root.querySelector('#agu-roll-skill')?.value;
 if(!isOwned(actor)||!s.actors.includes(actor.id)||!s.skills.includes(skill))throw Error('Ineligible character or skill.');
 if(!s.slots.some(x=>x.actorId===actor.id&&x.status==='pending'))throw Error('No contributions remain for this character.');
 if(s.kind==='group'&&s.slots.some(x=>x.actorId===actor.id&&x.status==='accepted'&&x.skill===skill))throw Error('This character already used that skill.');
 if(typeof actor.rollSkill!=='function')throw Error('Native dnd5e rollSkill is unavailable.');
 activeRoll=true;let proof=null;const observe=msg=>{if(authorOf(msg)?.id===game.user.id&&msg.speaker?.actor===actor.id&&msg.rolls?.length&&!proof)proof=msg;};Hooks.on('createChatMessage',observe);
 try{
  const mode=Number(root.querySelector('#agu-roll-mode')?.value)||0;
  const result=await actor.rollSkill({skill,advantage:mode>0,disadvantage:mode<0});if(result===false||!result)return; // the player closed the dnd5e roll dialog: not an error, nothing to count (0.52.1)
  if(!proof)await new Promise(resolve=>setTimeout(resolve,350));
  if(!proof)throw Error('Native roll appeared without verifiable chat evidence. No contribution was counted.');const total=Number(proof.rolls[0]?.total);if(!Number.isFinite(total))throw Error('Native roll total unavailable.');
  const msg=await ChatMessage.create({content:`Roll submitted: ${E(actor.name)} · ${E(skillName(skill))} · ${E(total)} (awaiting GM verification).`,speaker:ChatMessage.getSpeaker({actor}),whisper:[...new Set([...game.users.filter(u=>u.isGM).map(u=>u.id),game.user.id])],flags:{[ID]:{submission:{contract:'ag-utility-roll/0.1',sessionId:s.id,actorId:actor.id,skill,total,proofMessageId:proof.id}}}});
  if(!msg)throw Error('No submission message created.');ui.notifications.info('Roll submitted; awaiting GM acceptance.');
 }finally{Hooks.off('createChatMessage',observe);activeRoll=false;}
}
/* ---- Conditions: applying and removing go through one gate each. A GM changes directly; anyone else (owners,
   condition controllers) asks the primary GM client over the module socket, and that client re-checks everything. ---- */
async function setUnlocked(actorId,unlocked){
 if(!isGM())throw Error('GM only.');if(typeof unlocked!=='boolean')throw TypeError('Boolean required.');if(!targetActor(actorId))throw Error('Character not found.');
 await game.settings.set(ID,'conditionUnlocks',withUnlocked(getUnlocks(),actorId,unlocked));
}
/** 0.46.0: changes feature switches ({id: boolean}). GM only; unknown ids are ignored; nothing but the one `features` setting is written. */
async function setFeatures(patch){
 if(!isGM())throw Error('GM only.');
 const before=savedFeatures(),next=applyFeaturePatch(before,patch);
 await game.settings.set(ID,FEATURES_SETTING,next);
 return {changed:FEATURE_DEFS.some(d=>featureEnabled(before,d.id)!==featureEnabled(next,d.id)),features:featuresList()};
}
const featuresList=()=>featureStates(savedFeatures()).map(f=>({...f,active:on(f.id)}));
async function setOwnersManage(on){if(!isGM())throw Error('GM only.');if(typeof on!=='boolean')throw TypeError('Boolean required.');await game.settings.set(ID,'ownersManageConditions',on);}
/** A condition controller must be an existing non-GM user. */
const controllerUser=userId=>{const u=game.users.get(userId);if(!u)throw Error('Player not found.');if(u.isGM)throw Error('A GM already controls conditions.');return u;};
async function setController(userId,on){
 if(!isGM())throw Error('GM only.');if(typeof on!=='boolean')throw TypeError('Boolean required.');if(on)controllerUser(userId);
 await game.settings.set(ID,'conditionControllers',withController(getControllers(),userId,on));
}
/** Replaces the whole list (GM Setup Save Changes); every id must be an existing non-GM user. */
async function setControllers(userIds){
 if(!isGM())throw Error('GM only.');if(!Array.isArray(userIds))throw TypeError('List of player ids required.');
 const next={};for(const id of userIds){controllerUser(id);next[id]=true;}
 await game.settings.set(ID,'conditionControllers',next);
}
const controllerList=()=>[...game.users].filter(u=>!u.isGM&&isController(getControllers(),u.id)).map(u=>({id:u.id,name:u.name}));
/** Never claim a removal that didn't happen: a write another module refuses resolves without error, so re-read the Actor. */
const stillThere=(actor,statusId)=>Error(`${statusName(statusId)} is still on ${actor.name}: another effect or module keeps it. Check its source.`);
async function executeRemoval(actor,statusId,user){
 const d=removalDecision({user,actor,statusId,...conditionRules()});if(!d.ok)throw Error(d.reason);
 if(nativeIds().includes(statusId)){try{await removeNativeStatus(actor,statusId);}catch(e){throw Error(friendlyStatusError(e,{label:statusName(statusId),actorName:actor.name,verb:'remove'}));}if(hasStatus(actor,statusId))throw stillThere(actor,statusId);return `Removed ${statusName(statusId)} from ${actor.name}.`;}
 const r=await removeUnknownStatus(actor,statusId);
 if(hasStatus(actor,statusId))throw stillThere(actor,statusId);
 return r.disabled?`Disabled ${r.disabled} item effect(s) and deleted ${r.deleted} on ${actor.name}.`:`Removed "${statusName(statusId)}" from ${actor.name}.`;
}
async function removeCondition(actorId,statusId){
 if(!permitted())throw Error('Utilities access is hidden by the GM.');
 const actor=game.actors.get(actorId),d=removalDecision({user:game.user,actor,statusId,...conditionRules()});if(!d.ok)throw Error(d.reason);
 return isGM()?executeRemoval(actor,statusId,game.user):requestGM('remove-status',{actorId,statusId});
}
/** 0.23.0: apply a native condition. Runs on the GM client (directly, or for a player's request after re-checking). */
async function executeApply(actor,statusId,user){statusId=resolveStatusId(statusId,nativeIds());
 const d=applyDecision({user,actor,statusId,...conditionRules()});if(!d.ok)throw Error(d.reason);
 try{await actor.toggleStatusEffect(statusId,{active:true});}catch(e){throw Error(friendlyStatusError(e,{label:statusName(statusId),actorName:actor.name,verb:'apply'}));}
 if(!hasStatus(actor,statusId))throw Error(`${statusName(statusId)} was not applied to ${actor.name}: Foundry or another module refused it.`);
 return `Applied ${statusName(statusId)} to ${actor.name}.`;
}
async function applyCondition(actorId,statusId){
 if(!permitted())throw Error('Utilities access is hidden by the GM.');statusId=resolveStatusId(statusId,nativeIds());
 const actor=game.actors.get(actorId),d=applyDecision({user:game.user,actor,statusId,...conditionRules()});if(!d.ok)throw Error(d.reason);
 return isGM()?executeApply(actor,statusId,game.user):requestGM('apply-status',{actorId,statusId});
}
/** 0.29.2: whether `userId` (default: you) may apply (or remove) `statusId` on this Actor document, a world character or an unlinked token's Actor. Player Access included. */
function canChangeActor(actor,statusId,apply=true,userId=game.user?.id){const user=game.users.get(userId);if(!user||!actor)return false;if(!user.isGM&&!accessFor(user))return false;statusId=resolveStatusId(statusId,nativeIds());return (apply?applyDecision:removalDecision)({user,actor,statusId,...conditionRules()}).ok;}
async function removeFromUI(actor,statusId){
 if(!actor)throw Error('Character not found.');
 if(isGM()&&!statusConfig(statusId)&&!await confirmDanger(`Remove "${statusName(statusId)}" from ${actor.name}? It is not a native status, so its source effect will be removed.`,{title:'Remove this condition?',yes:'Remove condition'}))return;
 ui.notifications?.info(await removeCondition(actor.id,statusId));
}
/* ---- 0.44.2: every socket message is addressed. Foundry's `recipients` option limits who receives it. Requests go to the
   active GM clients only, a receipt to the requester only, a vote request to the voters, a vote to the GM clients. Receivers also check who sent it. ---- */
const activeGmIds=()=>[...game.users].filter(u=>u.isGM&&u.active).map(u=>u.id);
/** Sends `msg` to `recipients` only; nothing is sent (and false returned) when there is nobody to send it to. */
function emitTo(msg,recipients){const to=[...new Set([].concat(recipients??[]))].filter(x=>typeof x==='string'&&x);if(!to.length||!game.socket?.emit)return false;game.socket.emit(SOCKET,msg,{recipients:to});return true;}
/** A message that only a GM may originate (receipts, vote requests, shop pings): when Foundry names the sender, it must be a GM. */
const fromGM=senderId=>typeof senderId!=='string'||game.users.get(senderId)?.isGM===true;
const pendingRequests=new Map();
function requestGM(type,data,timeout=15000,{timeoutMessage='The GM client did not answer. Nothing was changed.'}={}){
 if(!game.socket?.emit)return Promise.reject(Error('The Utilities socket is unavailable.'));
 if(![...game.users].some(u=>u.isGM&&u.active))return Promise.reject(Error('A GM must be connected.'));
 const requestId=crypto.randomUUID();
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{pendingRequests.delete(requestId);reject(Error(timeoutMessage));},timeout);
  pendingRequests.set(requestId,{resolve,reject,timer});
  emitTo({...data,type,requestId,userId:game.user.id},activeGmIds());
 });
}
/** Live socket tables: a handler is added here only by the feature that owns it (see bindFeatures), so an OFF feature answers nothing. */
const gmHandlers={},pollHandlers={};
const registry=createFeatureRegistry({getRaw:savedFeatures,hooks:globalThis.Hooks,getApi:()=>game.modules?.get?.(ID)?.api??null,socketTables:{gm:gmHandlers,poll:pollHandlers}});
/** Is the feature running now? That is what was installed at the last reload, not what is saved (a change applies after a reload). */
const on=id=>registry.isInstalled(id);
const GM_HANDLER_CODE={
 'remove-status':async(msg,user)=>{if(!user.isGM&&!accessFor(user))throw Error('Utilities is hidden for players.');return executeRemoval(game.actors.get(msg.actorId),String(msg.statusId??''),user);},
 'apply-status':async(msg,user)=>{if(!user.isGM&&!accessFor(user))throw Error('Utilities is hidden for players.');return executeApply(game.actors.get(msg.actorId),String(msg.statusId??''),user);}
};
async function onSocket(msg,senderId){
 if(!msg||typeof msg!=='object')return;
 if(msg.type==='receipt'){
  const p=fromGM(senderId)&&msg.userId===game.user?.id&&pendingRequests.get(msg.requestId);if(!p)return;
  pendingRequests.delete(msg.requestId);clearTimeout(p.timer);msg.ok?p.resolve(msg.message):p.reject(Error(msg.message||'The GM client rejected the request.'));return;
 }
 if(pollHandlers[msg.type]){pollHandlers[msg.type](msg,senderId);return;}
 const handler=gmHandlers[msg.type];if(!handler||!isGM()||!coordinatorIsMe())return;
 let ok=false,message='';
 try{
  // When Foundry supplies the sender's id, it must match the claimed requester.
  if(typeof senderId==='string'&&senderId!==msg.userId)throw Error('Request sender mismatch.');
  const user=game.users.get(msg.userId);if(!user?.active)throw Error('Unknown requester.');
  message=await handler(msg,user);ok=true;
 }catch(e){message=e?.message||String(e);console.warn(`[${ID}] Rejected ${msg.type} from ${msg.userId}: ${message}`);}
 emitTo({type:'receipt',requestId:msg.requestId,userId:msg.userId,ok,message},[msg.userId]);
}

/* ---- Conditions overlay: a per-user pop-out. 0.23.0: a slider fades only its background (0-100 %, saved per user);
   the header, text and buttons stay opaque. ---- */
const overlayOpacity=()=>{try{return clampOverlayOpacity(game.settings.get(ID,'overlayOpacity'));}catch{return OVERLAY_OPACITY_DEFAULT;}};
/** The kit's window colour as the main Foundry page resolves it (a popped-out browser window may not carry the skin). */
const mainSurface=()=>{try{return globalThis.getComputedStyle?.(globalThis.document.documentElement)?.getPropertyValue?.('--ag-surface')?.trim()||undefined;}catch{return undefined;}};
/**
 * 0.26.1: the slider value goes on the window element as an inline background (plus the CSS variable) and its content
 * area is kept clear. Inline, so it wins over core window rules, including those of a window popped out to its own
 * browser window, where the module's variable rule alone did not reach the visible background.
 */
function applyOverlayOpacity(app,value=overlayOpacity()){const v=clampOverlayOpacity(value),el=app?.element;
 el?.style?.setProperty?.('--agu-ov-alpha',`${v}%`);el?.style?.setProperty?.('background',overlayBackground(v,mainSurface()),'important');
 el?.querySelector?.('.window-content')?.style?.setProperty?.('background','transparent','important');
 return v;}
/** The slider's current position (it may be mid-drag, not yet saved), else the saved per-user value. */
const liveOverlayOpacity=app=>{const f=app?.element?.querySelector?.('[data-ov-opacity]');return f?clampOverlayOpacity(f.value):overlayOpacity();};
function overlayFadeHTML(){const tipText='Overlay background opacity (only for you): 0-100 %. Text and the header stay solid.';
 return `<label class="agu-ov-fade" ${tip(tipText)}><i class="fa-solid fa-circle-half-stroke" aria-hidden="true"></i><input type="range" min="0" max="100" step="5" value="${overlayOpacity()}" data-ov-opacity aria-label="${E(tipText)}"></label>`;}
/** 0.38.0: Self / Party for this user and browser (a client setting). Display only: who may see or change what is decided elsewhere. */
const savedScope=()=>{try{return normalizeScope(game.settings.get(ID,'overlayScope'));}catch{return 'party';}};
const overlayScopeNow=()=>effectiveScope(savedScope(),partyCharacters(),game.user);
/** The characters the overlay lists: own first; in Self scope only the user's own. */
const overlayList=()=>overlayActors(partyCharacters(),game.user,savedScope());
function scopeToggleHTML(st){
 if(!st.canScope)return '';const self=st.scope==='self',text=self?'Show the whole party':'Show only my character';
 return `<button type="button" id="agu-ov-scope" class="ag-btn ag-btn--icon ag-btn--sm agu-ov-scope" data-ov-scope aria-pressed="${self}" aria-label="${E(text)}" ${tip(text)}><i class="fa-solid ${self?'fa-user':'fa-users'}" aria-hidden="true"></i></button>`;}
/** 0.30.0: the selected card's actor and the header controls' state (see overlayControlState); Apply also needs the pick to be applicable. */
function overlayState(app){
 const cards=overlayCards(overlayList(),{users:[...game.users]});
 if(app){const shown=cards.map(c=>c.actorId),scope=overlayScopeNow(),kept=selfLocked(scope,game.user)?selfSelection(app.selectedId,shown,game.user?.character?.id):keepSelection(app.selectedId,shown,scope);if(kept!==app.selectedId)app.selectedId=kept;}
 const actor=cards.some(c=>c.actorId===app?.selectedId)?game.actors.get(app.selectedId):null;
 const choices=conditionChoices(),pick=choices.some(x=>x.id===app?.statusPick)?app.statusPick:choices[0]?.id;
 const ctl=overlayControlState({actor,user:game.user,playerAccess:isGM()||accessFor(),controllers:getControllers(),users:[...game.users]});
 let applyOk=false,reason=ctl.reason;
 if(ctl.enabled&&pick){const d=applyDecision({user:game.user,actor,statusId:pick,...conditionRules()});applyOk=d.ok;if(!d.ok)reason=d.reason;}
 return {actor,choices,pick,enabled:ctl.enabled,applyOk,reason,scope:overlayScopeNow(),canScope:hasOwnCharacter(partyCharacters(),game.user),locked:selfLocked(overlayScopeNow(),game.user)};
}
function overlayHTML(app){
 const st=overlayState(app);
 const cards=overlayCards(overlayList(),{users:[...game.users],label:(id,a)=>statusLabel(a,id),isNative:id=>Boolean(statusConfig(id)),canRemove:(a,id)=>canRemove(a,id)});
 const target=st.actor?(st.enabled&&st.applyOk?`Changing conditions for ${st.actor.name}.`:st.reason||`Changing conditions for ${st.actor.name}.`):'Select a character to change its conditions.';
 const head=`<div class="agu-ov-head"><div class="agu-ov-top">${scopeToggleHTML(st)}${overlayFadeHTML()}</div><div class="agu-ov-controls">${pickerHTML({id:'agu-ov-status',iconId:'agu-ov-icon',cls:'agu-ov-status',choices:st.choices,pick:st.pick,label:st.actor?`Condition to apply to ${st.actor.name}`:'Condition to apply',describedBy:'agu-ov-target',disabled:!st.enabled})}${btn('ov-apply','Apply',{kind:'primary sm',disabled:!st.applyOk,attrs:'data-ov-apply aria-describedby="agu-ov-target"'})}</div><p class="ag-field__hint agu-ov-target" id="agu-ov-target" role="status">${E(target)}</p></div>`;
 const only=st.locked&&cards.length===1,card=c=>{const sel=st.actor?.id===c.actorId;
  return `<div class="agu-ov-card${sel?' is-selected':''}"><button type="button" class="agu-ov-pick" data-ov-select data-actor="${E(c.actorId)}" aria-pressed="${sel}"${only?' disabled aria-disabled="true"':''}>${c.img?`<img class="agu-ov-portrait" src="${E(c.img)}" alt="">`:''}<span class="agu-ov-name">${E(c.name)}</span>${sel?'<i class="fa-solid fa-check agu-ov-check" aria-hidden="true"></i>':''}</button>`
  +(c.conditions.length?`<ul class="agu-ov-chips">${c.conditions.map(x=>`<li class="agu-ov-chip">${conditionIcon(x.id)}<span>${E(x.label)}${x.custom?' <small>(Custom)</small>':''}${x.readOnly?` <small ${tip(READ_ONLY_STATUS_HINT)}>(Read only)</small>`:''}</span>${x.removable?`<button type="button" class="agu-ov-x" data-ov-remove data-actor="${E(c.actorId)}" data-status="${E(x.id)}" ${tip(`Remove ${x.label}`)} aria-label="Remove ${E(x.label)} from ${E(c.name)}"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>`:''}</li>`).join('')}</ul>`:'<p class="agu-ov-none">No conditions</p>')+'</div>';};
 return `<div class="agu-overlay">${head}${cards.length?`<div class="agu-ov-cards">${cards.map(card).join('')}</div>`:empty('No characters to show','Party characters appear here once your GM shares them with you.')}</div>`;
}
const savedOverlayPosition=()=>{const p=game.settings.get(ID,'overlayPosition')||{};return Object.fromEntries(['left','top','width','height'].filter(k=>Number.isFinite(p[k])).map(k=>[k,p[k]]));};
let positionTimer=null;
class ConditionsOverlay extends ApplicationV2 {
 static DEFAULT_OPTIONS={id:'ashen-gate-utilities-conditions-overlay',classes:['ag-app','agu-overlay-app'],window:{title:'Party Conditions',resizable:true,minimizable:false},position:{width:OVERLAY_DEFAULT_WIDTH,height:OVERLAY_DEFAULT_HEIGHT}};
 selectedId=null;statusPick=null;
 async _renderHTML(){if(!permitted())throw Error('Utilities is hidden for players.');return overlayHTML(this);}
 /** 0.30.0: click a card to select it, click it again to clear. Only state; nothing is changed on the character. */
 selectCard(id){this.selectedId=this.selectedId===id&&!selfLocked(overlayScopeNow(),game.user)?null:id;return this.render();}
 /** 0.30.0: Apply the picked condition to the selected card through the same checked path as the tracker (applyCondition). Refusals throw. */
 async applySelected(){const actor=game.actors.get(this.selectedId),pick=this.statusPick||conditionChoices()[0]?.id;
  if(!actor)throw Error('Select a character first.');if(!pick)throw Error('Choose a condition first.');
  const message=await applyCondition(actor.id,pick);ui.notifications?.info(message);return message;}
 _replaceHTML(html,content){const active=globalThis.document?.activeElement,key=active&&content.contains?.(active)?focusKey(active):null;
  closePicker();content.innerHTML=html;guardKeys(content);applyOverlayOpacity(this);restoreFocus(content,key);
  const fade=content.querySelector('[data-ov-opacity]');
  for(const b of content.querySelectorAll('[data-ov-select]'))b.addEventListener('click',()=>{this.selectCard(b.dataset.actor).catch(error);});
  const pickEl=content.querySelector('#agu-ov-status');if(pickEl)bindPicker(pickEl,{choices:conditionChoices(),onChange:id=>{this.statusPick=id;this.render().catch(error);}});
  const scopeEl=content.querySelector('#agu-ov-scope');
  if(scopeEl)scopeEl.addEventListener('click',()=>{const next=scopeEl.getAttribute('aria-pressed')==='true'?'party':'self';Promise.resolve(game.settings.set(ID,'overlayScope',next)).then(()=>this.render()).catch(error);});
  const applyEl=content.querySelector('[data-ov-apply]');
  if(applyEl)applyEl.addEventListener('click',()=>{if(applyEl.disabled)return;const key=focusKey(applyEl);applyEl.disabled=true;this.applySelected().catch(error).finally(()=>{this.render().catch(error);refocusSoon(content,[key]);});});
  if(fade){fade.addEventListener('input',()=>applyOverlayOpacity(this,fade.value));fade.addEventListener('change',()=>{game.settings.set(ID,'overlayOpacity',applyOverlayOpacity(this,fade.value))?.catch?.(error);});}
  // 0.27.1: after the remove (and its confirm, confirmed or cancelled) focus goes back to the button while it is still there.
  for(const b of content.querySelectorAll('[data-ov-remove]'))b.addEventListener('click',()=>{const key=focusKey(b);b.disabled=true;removeFromUI(game.actors.get(b.dataset.actor),b.dataset.status).catch(error).finally(()=>{b.disabled=false;refocusSoon(content,[key]);});});
 }
 // 0.26.1: popping out to a browser window (or back) moves the window into another document; apply the value again there.
 _onDetach(from,to){super._onDetach?.(from,to);applyOverlayOpacity(this,liveOverlayOpacity(this));}
 _onAttach(from,to){super._onAttach?.(from,to);applyOverlayOpacity(this,liveOverlayOpacity(this));}
 _onPosition(position){super._onPosition?.(position);clearTimeout(positionTimer);
  positionTimer=setTimeout(()=>{const keep=Object.fromEntries(['left','top','width','height'].filter(k=>Number.isFinite(position?.[k])).map(k=>[k,position[k]]));game.settings.set(ID,'overlayPosition',keep).catch(error);},400);}
 // Closing the window with its own X turns the overlay off for this user; closing it for a permission change does not.
 _onClose(options){super._onClose?.(options);if(overlayInstance===this)overlayInstance=null;if(!this.silentClose&&game.settings.get(ID,'overlayOpen'))game.settings.set(ID,'overlayOpen',false).catch(error);}
}
async function openOverlay(){if(!permitted())throw Error('Utilities access is hidden by the GM.');if(!overlayInstance){const saved=savedOverlayPosition();overlayInstance=new ConditionsOverlay({position:Number.isFinite(saved.width)?saved:{width:windowSize(ConditionsOverlay.DEFAULT_OPTIONS.position).width,...saved}});}await overlayInstance.render({force:true});return overlayInstance;}
async function closeOverlay(){if(!overlayInstance?.rendered)return;overlayInstance.silentClose=true;await overlayInstance.close();}
/** 0.36.0: the real application instance, never the DOM: our own reference, else Foundry's instance registry by window id. */
const liveOverlay=()=>{try{if(overlayInstance?.rendered)return overlayInstance;const r=foundry.applications.instances?.get?.(ConditionsOverlay.DEFAULT_OPTIONS.id);return r instanceof ConditionsOverlay&&r.rendered?r:null;}catch{return null;}};
/** 0.36.0: true while the Conditions overlay window is open for this user; false when closed, hidden from this user or called before ready. Never throws. */
function isOverlayOpen(){try{return permitted()&&!!liveOverlay();}catch{return false;}}
/** 0.36.0: close the overlay if it is open, otherwise open it. Same results and permission rules as openOverlay / closeOverlay. */
async function toggleOverlay(){if(liveOverlay()){await game.settings.set(ID,'overlayOpen',false);await closeOverlay();return false;}if(!permitted())throw Error('Utilities access is hidden by the GM.');await game.settings.set(ID,'overlayOpen',true);return openOverlay();}
/** 0.36.1: the access check comes first, so a refused call changes no setting and no window. */
async function openOverlayAndRemember(){if(!permitted())throw Error('Utilities access is hidden by the GM.');await game.settings.set(ID,'overlayOpen',true);return openOverlay();}
/** 0.36.1: 'overlayOpen && no access' counts as closed. The flag is a per-user (client) setting, so clearing a stale true here only touches the current user and stops it reopening if access returns. */
function dropStaleOverlayFlag(){if(!on('conditions'))return;if(!permitted()&&game.settings.get(ID,'overlayOpen')===true)game.settings.set(ID,'overlayOpen',false).catch(error);}
function syncOverlay(){if(!on('conditions'))return;if(!permitted()){closeOverlay().catch(error);dropStaleOverlayFlag();return;}(game.settings.get(ID,'overlayOpen')===true?openOverlay():closeOverlay()).catch(error);}
function rerenderConditions(){if(windowInstance?.rendered&&!activeRoll)windowInstance.render().catch(error);if(overlayInstance?.rendered)overlayInstance.render().catch(error);}
export const __features=registry;
export const __socket={emitTo,activeGmIds,fromGM,requestGM,pollHandlers,gmHandlers,onSocket:(m,s)=>onSocket(m,s)};
/**
 * 0.13.0, GM only: opens Rolls with the Start Rolls form filled in from {skills, dc?, mode, actorIds?, title?}.
 * Nothing is sent to players until the GM clicks Start Rolls; every field can still be changed.
 */
async function openRolls(request={}){
 if(!isGM())throw Error('GM only.');
 const prefill=rollPrefill(request,{characterIds:allCharacters().map(a=>a.id)});
 if(!windowInstance||!windowInstance.rendered)windowInstance=new UtilitiesApp();
 windowInstance.tab='rolls';windowInstance.rollMode=prefill.mode;windowInstance.rollPrefill=prefill;
 await windowInstance.render({force:true});
 return {app:windowInstance,prefill,busy:Boolean(activeSession())};
}
async function open(){if(!permitted())throw Error('Utilities access is hidden by the GM.');if(!windowInstance||!windowInstance.rendered)windowInstance=new UtilitiesApp();await windowInstance.render({force:true});return windowInstance;}
/** GM only: open Utilities on a named tab (for example 'inventory', the Party Inventory tab). Partners feature-detect api.openTab and api.canOpenTab. Throws for players and for a tab that is off or unknown. */
const tabAvailable=tab=>windowTabs().some(t=>t[0]===tab);
const canOpenTab=tab=>isGM()&&typeof tab==='string'&&tabAvailable(tab);
async function openTab(tab){if(!isGM())throw Error('GM only.');if(typeof tab!=='string'||!tabAvailable(tab))throw Error(`Utilities has no ${String(tab)} tab right now.`);const app=await open();if(app.tab!==tab)await app.selectTab(tab);return app;}
function refreshWindows(){
 if(!permitted()&&!isGM()){
  document.querySelectorAll(`[data-ag-launcher="${ID}"]`).forEach(x=>x.remove());if(windowInstance?.rendered)windowInstance.close({force:true}).catch(error);closeOverlay().catch(error);dropStaleOverlayFlag();
 } else {rerenderConditions();if(on('conditions')&&game.settings.get(ID,'overlayOpen')===true&&!overlayInstance?.rendered)openOverlay().catch(error);}
 addLauncher(ui?.actors,ui?.actors?.element);
}
function incomingSession(){
 const s=activeSession();if(!s||!permitted()||isGM())return;
 if(!s.actors.some(id=>isOwned(game.actors.get(id))))return;
 if(s.id===lastPromptedSession)return;
 lastPromptedSession=s.id;
 ui.notifications?.info(`New ${sessionKind(s)}: ${s.name}. Open Utilities to roll.`);
 if(!windowInstance||!windowInstance.rendered)windowInstance=new UtilitiesApp();
 windowInstance.tab='rolls';
 windowInstance.render({force:true}).catch(error);
}
function sessionChanged(){refreshWindows();if(on('groupRolls'))incomingSession();}
function addLauncher(app,html){
 mountLauncher(launcherRoot(app,html),{moduleId:ID,label:'Utilities',icon:'fa-solid fa-dice-d20',onClick:()=>open(),visible:permitted()&&(isGM()||registry.installedIds().length>0)});
}
Hooks.once('init',()=>{
 // 0.23.0: config:false, so Utilities never appears in Foundry's Configure Settings list (players had an empty entry); set in GM Setup.
 game.settings.register(ID,'playerAccessEnabled',{name:'Utilities: Player Access',hint:'The Utilities player launcher stays hidden until the GM turns Player Access on.',scope:'world',config:false,type:Boolean,default:false,onChange:refreshWindows});
 game.settings.register(ID,'activeSession',{name:'Utilities: Active Interaction',scope:'world',config:false,type:Object,default:{},onChange:sessionChanged});
 game.settings.register(ID,'history',{name:'Utilities: Interaction History',scope:'world',config:false,type:Array,default:[],onChange:refreshWindows});
 game.settings.register(ID,'lastResult',{name:'Utilities: Last Finished Check',scope:'world',config:false,type:Object,default:{},onChange:refreshWindows});
 // Characters whose owners may remove conditions: {actorId:true}. Absent means locked.
 game.settings.register(ID,'conditionIcons',{name:'Utilities: Custom Condition Icons',scope:'world',config:false,type:Object,default:{},onChange:refreshWindows});
 game.settings.register(ID,'conditionUnlocks',{name:'Utilities: Condition Removal Unlocks',scope:'world',config:false,type:Object,default:{},onChange:refreshWindows});
 // 0.23.0: owners apply/remove native conditions on all their characters (default off); condition controllers {userId:true}.
 game.settings.register(ID,'ownersManageConditions',{name:'Utilities: Owners Manage Conditions',scope:'world',config:false,type:Boolean,default:false,onChange:refreshWindows});
 game.settings.register(ID,'conditionControllers',{name:'Utilities: Condition Controllers',scope:'world',config:false,type:Object,default:{},onChange:refreshWindows});
 game.settings.register(ID,'overlayOpacity',{name:'Utilities: Conditions Overlay Background Opacity',scope:'client',config:false,type:Number,default:OVERLAY_OPACITY_DEFAULT});
 game.settings.register(ID,'overlayScope',{name:'Utilities: Conditions Overlay Scope',scope:'client',config:false,type:String,default:'party'});
 game.settings.register(ID,'conditionPickerSize',{name:'Utilities: Condition Picker Size',scope:'client',config:false,type:Object,default:{}});
 game.settings.register(ID,'overlayOpen',{name:'Utilities: Conditions Overlay',scope:'client',config:false,type:Boolean,default:false,onChange:syncOverlay});
 // 0.46.0: the Features map {featureId: boolean}. A missing key means the feature's default (ON for every feature that existed before). config:false; GM Setup > Features is the editor, and writes go through setFeatures (GM only; Foundry also keeps world settings GM-write).
 game.settings.register(ID,FEATURES_SETTING,{name:'Utilities: Features',scope:'world',config:false,type:Object,default:{},onChange:refreshWindows});
 game.settings.register(ID,'overlayPosition',{name:'Utilities: Conditions Overlay Position',scope:'client',config:false,type:Object,default:{}});
});
/** Wires each feature's code to the registry. Nothing here runs for a feature that is OFF: its hooks, api group and socket handlers are never added. */
function bindFeatures(){
 const gmSock=(c,...types)=>types.forEach(t=>c.socket('gm',t,GM_HANDLER_CODE[t]));
 const isBulk=(...a)=>a.some(x=>x&&typeof x==='object'&&x.agBulk===true);
 registry.bind('groupRolls',{install:c=>{
  c.api('rolls',{contract:'ag-utilities-rolls/1',modes:[...ROLL_OPEN_MODES],skills:[...SKILL_IDS],open:openRolls});
  c.hook('createChatMessage',msg=>{void processSubmission(msg).catch(error);});
 }});
 registry.bind('rollTables',{install:()=>{/* a GM-only tab: nothing to hook, no api, no data of its own */}});
 registry.bind('conditions',{install:c=>{
  c.api('conditions',{contract:'ag-utilities-conditions/1',canChangeActor,icons:{get:()=>({...conditionIcons()}),set:setConditionIcon,reset:id=>setConditionIcon(id,'')},isPlayerCharacter:a=>isPlayerCharacter(a,[...game.users]),choices:()=>conditionChoices().map(c=>({...c})),choiceReport:()=>{if(!isGM())throw Error('GM only.');const r=analyzeConditionChoices(statusList(),conditionOpts());return {listed:r.rows,removed:r.removed,similar:r.near};},isUnlocked:actorId=>isUnlocked(getUnlocks(),actorId),setUnlocked,canRemove:(actorId,statusId)=>permitted()&&canRemove(game.actors.get(actorId),statusId),remove:removeCondition,canApply:(actorId,statusId)=>permitted()&&applyDecision({user:game.user,actor:game.actors.get(actorId),statusId:resolveStatusId(statusId,nativeIds()),...conditionRules()}).ok,apply:applyCondition,ownersManage,setOwnersManage,isController:(userId=game.user?.id)=>controlsConditions(game.users.get(userId)),controllers:()=>{if(!isGM())throw Error('GM only.');return controllerList();},setController,openOverlay:openOverlayAndRemember,closeOverlay:()=>game.settings.set(ID,'overlayOpen',false),isOverlayOpen,toggleOverlay});
  gmSock(c,'remove-status','apply-status');
  // 0.31.1: a Manager bulk write (options.agBulk) wakes nothing; one refresh follows ashenGate.bulkFinished.
  for(const ev of ['updateActor','createActiveEffect','updateActiveEffect','deleteActiveEffect'])c.hook(ev,(doc,...rest)=>{if(isBulk(...rest))return;rerenderConditions();});
  c.hook('ashenGate.bulkFinished',()=>{rerenderConditions();});
 }});
}
Hooks.once('ready',()=>{
 const m=game.modules.get(ID);

m.api={version:VERSION,contract:'ag-utilities/0.2-alpha',open,openTab,canOpenTab,playerAccess:{contract:'ag-player-access/1',getState:()=>({contract:'ag-player-access/1',moduleId:ID,audience:'player',playerAccessEnabled:game.settings.get(ID,'playerAccessEnabled'),configurable:true}),setEnabled:async enabled=>{if(!isGM())throw Error('GM only.');if(typeof enabled!=='boolean')throw TypeError('Boolean required.');await game.settings.set(ID,'playerAccessEnabled',enabled);return m.api.playerAccess.getState();}},
  features:{contract:FEATURES_CONTRACT,list:()=>{if(!isGM())throw Error('GM only.');return featuresList();},set:async(id,enabled)=>{if(!isGM())throw Error('GM only.');if(!isFeatureId(id))throw Error(`Unknown feature ${String(id)}.`);if(typeof enabled!=='boolean')throw TypeError('Boolean required.');return setFeatures({[id]:enabled});}}};
 bindFeatures();registry.installAll();
 installPartyShim(m.api);
 game.socket?.on?.(SOCKET,(msg,senderId)=>{void onSocket(msg,senderId).catch(error);});
 Hooks.on('renderActorDirectory',addLauncher);
 Hooks.on('updateUser',refreshWindows);addLauncher(ui?.actors,ui?.actors?.element);
 lastPromptedSession=activeSession()?.id||null;
 syncOverlay();
 console.info(`${ID} ${VERSION} initialized (${registry.installedIds().length} of ${FEATURE_DEFS.length} features on).`);
});
