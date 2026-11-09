// Quest overlay selects ONLY the already-sanitized per-viewer public projections.
// It never reads source definitions, GM progress Journals, or resolver bindings.
const CANONICAL=/^(QUEST|ORDER|CONTRACT)-[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
export function validTrackedId(id){return typeof id==='string'&&CANONICAL.test(id);}
export function trackingState(raw){
 const input=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
 const ids=[...new Set((Array.isArray(input.ids)?input.ids:[]).filter(validTrackedId))].slice(0,100);
 return {ids,visible:input.visible===true};
}
export function selectTrackedViews(visibleViews,ids){
 const wanted=new Set(trackingState({ids}).ids);
 return (Array.isArray(visibleViews)?visibleViews:[]).filter(v=>v&&validTrackedId(v.id)&&wanted.has(v.id)&&v.status!=='Hidden'&&Array.isArray(v.objectives))
 .map(v=>({id:v.id,name:v.name,status:v.status,objectives:v.objectives.map(o=>({key:o.key,goal:o.goal,complete:o.complete===true,failed:o.failed===true}))}));
}
// 0.14.0 Overlay layout, per user (User flag `overlay`): where it was dragged to and its background opacity.
// 100 = opaque background, 0 = no background; text and the header stay opaque either way.
export function clampOpacity(v){if(v===null||v===undefined||v==='')return 100;const n=Math.round(Number(v));return Number.isFinite(n)?Math.min(100,Math.max(0,n)):100;}
export function overlayState(raw){
 const input=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw:{};
 const out={opacity:clampOpacity(input.opacity)};
 if(Number.isFinite(input.left)&&Number.isFinite(input.top)){out.left=Math.round(input.left);out.top=Math.round(input.top);}
 // 0.34.0: quests whose objectives this user folded away in the overlay (kept once set, even empty, so a save replaces the old list).
 if(Array.isArray(input.collapsed))out.collapsed=[...new Set(input.collapsed.filter(validTrackedId))].slice(0,100);
 return out;
}
/** Keeps a box of `size` fully on a screen of `screen` (both {width,height}); a box bigger than the screen sits at 0. */
export function clampPosition({left,top},size,screen){
 const fit=(v,box,max)=>Math.max(0,Math.min(Math.max(0,(Number(max)||0)-(Number(box)||0)),Math.round(Number(v)||0)));
 return {left:fit(left,size?.width,screen?.width),top:fit(top,size?.height,screen?.height)};
}

/**
 * 0.30.0 A quest revealed to this player pops the tracker (not the Quest Log). `views` are this player's own visible views
 * (already permission-filtered), `ids` their tracked ids. Returns {show, track, ids}:
 *   - show:false  nothing for the tracker to show (the quest is not visible, or it has no revealed objective and the player
 *     tracks nothing else visible): the caller only notifies.
 *   - track:false the player already tracks something visible: their choice is left alone and the tracker shows it.
 *   - track:true  the player tracks nothing visible, so the revealed quest is added to their tracked ids (ids = the new list).
 */
export function planRevealTracker(views,ids,revealedId){
 const list=Array.isArray(views)?views:[],current=trackingState({ids}).ids;
 const revealed=list.find(v=>v&&v.id===revealedId&&validTrackedId(v.id)&&v.status!=='Hidden');
 if(!revealed)return {show:false,track:false,ids:current};
 if(selectTrackedViews(list,current).length)return {show:true,track:false,ids:current};
 if(!Array.isArray(revealed.objectives)||!revealed.objectives.length)return {show:false,track:false,ids:current};
 return {show:true,track:true,ids:trackingState({ids:[...current,revealed.id]}).ids};
}
