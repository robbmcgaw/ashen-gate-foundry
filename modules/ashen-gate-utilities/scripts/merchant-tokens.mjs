/* ---- 0.47.0: merchant tokens. A shop or service can be linked to a world Actor (record.merchantActorUuids, a list since 0.48.0; set in the shop editor).
   A player double-clicking that Actor's token opens the shop, but only while the shop is shown to them; otherwise they get one short
   notice. The GM keeps the Actor sheet on double-click and gets an "Open shop" button on the Token HUD instead.
   The link lives on the shop record only. The player never reads that record: they read the Player View (the shops shown to
   them, which carry the Actor uuid) and a small index page of linked Actor uuids (no shop id, name or state), both written by the GM.
   Intercepting the double-click: Token#_onClickLeft2 is wrapped once, feature-detected, falls through to the original for anything
   that is not a linked merchant seen by a player, never throws, and is removed again when the Shops feature is off. ---- */
import {baseActorUuid,merchantActorUuidOf,merchantActorUuidsOf} from './core.mjs';
import {readAll} from './shops.mjs';
import {servicesAll} from './services.mjs';
import {shopsOn,accessFor,merchantIndex,forMe,openShop,tradeCtx} from './shop-buy.mjs';

export const CLOSED_NOTICE='The shop is closed.';
export const NOTICE_THROTTLE_MS=3000;
const isGM=()=>Boolean(globalThis.game?.user?.isGM);
const notify=(kind,msg)=>{try{globalThis.ui?.notifications?.[kind]?.(msg);}catch{/* no notifications yet */}};
const warn=what=>e=>console.warn(`[ashen-gate-utilities] ${what}: ${e?.message??e}`);

let lastNotice=-Infinity;
export const resetNoticeThrottle=()=>{lastNotice=-Infinity;};
/** "The shop is closed." at most once per NOTICE_THROTTLE_MS. Returns whether it was shown. */
export function noticeClosed(now=Date.now()){
 if(now-lastNotice<NOTICE_THROTTLE_MS)return false;
 lastNotice=now;notify('info',CLOSED_NOTICE);return true;
}

/** The GM's record (shop or known service) linked to this token's Actor, or null. Pure lookup on the GM's data. */
export function linkedRecord(actor){
 try{
  const uuid=baseActorUuid(actor);if(!uuid)return null;
  return [...readAll(),...servicesAll().filter(s=>s.known)].find(r=>merchantActorUuidsOf(r).includes(uuid))??null;
 }catch{return null;}
}

/**
 * A player's double-click on a token. Returns true when it was handled (the token's own double-click is then skipped), false to
 * let the original run. Not handled: the GM, a token with no Actor, an Actor with no merchant link, Shops or Player Access off.
 */
export function handleTokenDoubleClick(token){
 try{
  const uuid=merchantUuidForPlayer(token);if(!uuid)return false;
  const view=forMe().find(v=>merchantActorUuidsOf(v).includes(uuid));
  if(!view){noticeClosed();return true;}
  openShop(view.id,{presentedOnly:true}).catch(e=>notify('warn',e?.message??CLOSED_NOTICE));
  return true;
 }catch(e){warn('Merchant token')(e);return false;}
}

/** The merchant Actor uuid of a token a player may double-click for a shop, or '' (the GM, Shops or Player Access off, no Actor, no link). */
export function merchantUuidForPlayer(token){
 try{
  if(isGM())return '';
  if(!shopsOn()||!accessFor())return '';
  const uuid=baseActorUuid(token?.actor);if(!uuid)return '';
  return merchantIndex().has(uuid)?uuid:'';
 }catch{return '';}
}

/**
 * Wraps `<Token class>.prototype._onClickLeft2` and `_canView` once. `tokenClass` defaults to CONFIG.Token.objectClass (V13/V14). Returns
 * {installed, reason?, uninstall()}. Missing class or method: nothing is wrapped and the reason says why. The wrapper calls
 * the original for everything it does not handle and for any error of its own.
 *
 * 0.48.1, two things Foundry 14 does that the first version missed (found in a live test):
 *  - Foundry only lets a user double-click a token when `Token#_canView` says so, and that needs the LIMITED permission on the Actor. Imported merchant
 *    NPCs are not shared with players, so the double-click never reached `_onClickLeft2`. `_canView` now also says yes for a token a player may
 *    open a shop from (the same test the double-click uses); it never says no where Foundry says yes.
 *  - Each token binds its click callbacks to the functions it had when it was drawn, and the scene on screen at load is drawn before Utilities'
 *    ready hook installs the wrapper. Tokens already on the canvas are re-pointed at the wrapped functions (and back on uninstall).
 */
export function installTokenWrapper({tokenClass=globalThis.CONFIG?.Token?.objectClass,handle=handleTokenDoubleClick,mayView=token=>Boolean(merchantUuidForPlayer(token)),placeables=()=>globalThis.canvas?.tokens?.placeables??[]}={}){
 const proto=tokenClass?.prototype;
 if(!proto||typeof proto._onClickLeft2!=='function')return {installed:false,reason:'This Foundry version has no Token double-click to hook.',uninstall(){}};
 if(proto._onClickLeft2.__agMerchantWrapper)return {installed:false,reason:'Already installed.',uninstall(){}};
 const original=proto._onClickLeft2,own=Object.prototype.hasOwnProperty.call(proto,'_onClickLeft2'),state={active:true};
 function agMerchantClickLeft2(...args){
  let handled=false;
  if(state.active){try{handled=handle(this)===true;}catch{handled=false;}}
  return handled?undefined:original.apply(this,args);
 }
 agMerchantClickLeft2.__agMerchantWrapper=true;
 try{Object.defineProperty(proto,'_onClickLeft2',{value:agMerchantClickLeft2,writable:true,configurable:true,enumerable:false});}
 catch(e){return {installed:false,reason:`Could not wrap the Token double-click: ${e?.message??e}`,uninstall(){}};}
 // _canView: optional (a Foundry without it simply keeps its own rule).
 const originalView=proto._canView,ownView=Object.prototype.hasOwnProperty.call(proto,'_canView');
 let viewWrapper=null;
 if(typeof originalView==='function'){
  viewWrapper=function agMerchantCanView(...args){
   const allowed=originalView.apply(this,args);
   if(allowed||!state.active)return allowed;
   try{return Boolean(this?.layer?.active)&&mayView(this)===true;}catch{return allowed;}
  };
  viewWrapper.__agMerchantWrapper=true;
  try{Object.defineProperty(proto,'_canView',{value:viewWrapper,writable:true,configurable:true,enumerable:false});}catch{viewWrapper=null;}
 }
 // Tokens already drawn hold the old functions: point their interaction manager at the wrapped ones.
 const rebindAll=(clickFrom,clickTo,viewFrom,viewTo)=>{
  try{
   for(const t of placeables()){
    const m=t?.mouseInteractionManager;if(!m)continue;
    if(m.callbacks&&m.callbacks.clickLeft2===clickFrom)m.callbacks.clickLeft2=clickTo;
    if(viewFrom&&m.permissions&&m.permissions.clickLeft2===viewFrom)m.permissions.clickLeft2=viewTo;
   }
  }catch{/* no canvas yet */}
 };
 rebindAll(original,agMerchantClickLeft2,viewWrapper?originalView:null,viewWrapper);
 return {installed:true,uninstall(){
  state.active=false;// if another module wrapped after us, we stay in the chain but do nothing
  if(proto._onClickLeft2===agMerchantClickLeft2){
   if(own)Object.defineProperty(proto,'_onClickLeft2',{value:original,writable:true,configurable:true,enumerable:false});else delete proto._onClickLeft2;
   rebindAll(agMerchantClickLeft2,original,null,null);
  }
  if(viewWrapper&&proto._canView===viewWrapper){
   if(ownView)Object.defineProperty(proto,'_canView',{value:originalView,writable:true,configurable:true,enumerable:false});else delete proto._canView;
   rebindAll(null,null,viewWrapper,originalView);
  }
 }};
}

/** GM: open the linked shop as the players see it, or (when it is not shown) the Shops tab with a plain note. */
export async function openLinkedShopAsGM(record){
 if(!isGM())throw Error('GM only.');
 if(!record)return null;
 if(record.presented)return openShop(record.id);
 notify('info',`${record.name} is not shown to players. Present it in the Shops tab to open it.`);
 return tradeCtx().openTab?.('shops');
}

/** Token HUD (GM only): an "Open shop" button for a token whose Actor is linked. Never throws; adds nothing for other tokens. */
export function addHudButton(hud,html,{doc=globalThis.document}={}){
 try{
  if(!isGM()||!doc)return null;
  const el=html instanceof globalThis.HTMLElement||typeof html?.querySelector==='function'?html:html?.[0]??hud?.element;
  const token=hud?.object??hud?.document?.object;
  const record=linkedRecord(token?.actor);
  if(!el||!record||el.querySelector?.('[data-agu-merchant-open]'))return null;
  const b=doc.createElement('button');
  b.setAttribute('type','button');b.setAttribute('class','control-icon');b.setAttribute('data-agu-merchant-open','1');
  b.setAttribute('aria-label','Open shop');b.setAttribute('data-tooltip','Open shop');
  b.innerHTML='<i class="fa-solid fa-store" aria-hidden="true"></i>';
  b.addEventListener('click',ev=>{ev?.preventDefault?.();ev?.stopPropagation?.();openLinkedShopAsGM(record).catch(e=>notify('error',e?.message??String(e)));});
  (el.querySelector?.('.col.right')??el).append(b);
  return b;
 }catch(e){warn('Token HUD button')(e);return null;}
}

let wrapper=null;
/** The Shops feature's install: the HUD hook (tracked by the registry) and the double-click wrapper. */
export function installMerchantTokens(hook){
 hook('renderTokenHUD',(hud,html)=>{addHudButton(hud,html);});
 wrapper=installTokenWrapper();
 if(!wrapper.installed)console.info(`[ashen-gate-utilities] Merchant tokens: double-click not hooked (${wrapper.reason})`);
 return wrapper;
}
export function uninstallMerchantTokens(){wrapper?.uninstall();wrapper=null;}
export const merchantTokenStatus=()=>({installed:wrapper?.installed===true,reason:wrapper?wrapper.reason??null:'Shops is off.'});
export {merchantActorUuidOf};
