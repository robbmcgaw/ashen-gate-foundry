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
  if(isGM())return false;
  if(!shopsOn()||!accessFor())return false;
  const uuid=baseActorUuid(token?.actor);if(!uuid)return false;
  if(!merchantIndex().has(uuid))return false;
  const view=forMe().find(v=>merchantActorUuidsOf(v).includes(uuid));
  if(!view){noticeClosed();return true;}
  openShop(view.id,{presentedOnly:true}).catch(e=>notify('warn',e?.message??CLOSED_NOTICE));
  return true;
 }catch(e){warn('Merchant token')(e);return false;}
}

/**
 * Wraps `<Token class>.prototype._onClickLeft2` once. `tokenClass` defaults to CONFIG.Token.objectClass (V13/V14). Returns
 * {installed, reason?, uninstall()}. Missing class or method: nothing is wrapped and the reason says why. The wrapper calls
 * the original for everything it does not handle and for any error of its own.
 */
export function installTokenWrapper({tokenClass=globalThis.CONFIG?.Token?.objectClass,handle=handleTokenDoubleClick}={}){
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
 return {installed:true,uninstall(){
  state.active=false;// if another module wrapped after us, we stay in the chain but do nothing
  if(proto._onClickLeft2!==agMerchantClickLeft2)return;
  if(own)Object.defineProperty(proto,'_onClickLeft2',{value:original,writable:true,configurable:true,enumerable:false});else delete proto._onClickLeft2;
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
