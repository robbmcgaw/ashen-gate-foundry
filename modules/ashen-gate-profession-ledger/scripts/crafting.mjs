/** Ashen Gate Profession Ledger crafting core (0.9.0).
 * Plans and executes a craft against real Actor inventories. No Foundry globals are read
 * here; callers pass Actors, the recipe and the result Item data, so the rules are testable.
 */
import {norm,inventory,quantity,outputQuantityOf} from './core.mjs';
import {ACCESS_LEVELS,progressOf} from './progression.mjs';

export const LEDGER_SCOPE='ashen-gate-profession-ledger';
/** Material visibility a player is never shown, even when a party member holds the Item. */
const SECRET_VISIBILITY=new Set(['gm','reveal_gated']);
export const playerSafeItem=item=>!SECRET_VISIBILITY.has(item?.sourceVisibility);

/** Canonical tiers are lowercase ("apprentice"); the progression table uses "Apprentice". */
export function tierLevel(tier){
  const key=Object.keys(ACCESS_LEVELS).find(k=>norm(k)===norm(tier));
  return key?ACCESS_LEVELS[key]:null;
}
export const tierLabel=tier=>{const key=Object.keys(ACCESS_LEVELS).find(k=>norm(k)===norm(tier));return key??(tier?String(tier):'');};

/** Material Items an Actor holds that can be used as ingredients. */
export function materialStock(actor,{playerView=false}={}){
  return inventory(actor).filter(i=>i.qty>0&&(!i.category||i.category==='Material')&&(!i.sourceId||i.sourceId.startsWith('MAT-'))&&(!playerView||playerSafeItem(i)));
}
/**
 * A `stockOf` for planCraft that reads each Actor's Items once. A window that plans many recipes in one pass (the character's
 * recipe list) makes one of these for that pass and drops it afterwards, so the snapshot cannot outlive the render it was taken for.
 */
export function memoStock({playerView=false}={}){
  const seen=new Map();
  return actor=>{let list=seen.get(actor);if(!list){list=materialStock(actor,{playerView}).map(i=>({...i,normName:norm(i.name)}));seen.set(actor,list);}return list;};
}
/** Does an Item count toward this ingredient? Built once per ingredient: the name to look for is worked out on first use, not per Item. */
function ingredientMatcher(ing,materialDefs){
  let ready=false,want=false,expected='';
  return item=>{
    if(ing.materialId&&item.sourceId)return item.sourceId===ing.materialId;
    if(item.sourceId)return false;
    // Untagged legacy Items only match by the ingredient's (or catalog) display name, never by an ID.
    if(!ready){const raw=(ing.name&&ing.name!==ing.materialId?ing.name:null)??materialDefs.find(m=>m.id===ing.materialId)?.name;ready=true;want=Boolean(raw);expected=norm(raw);}
    return want&&(item.normName??norm(item.name))===expected;
  };
}

/**
 * Who has what for a recipe. The crafter's own Items are used first, then other party members'.
 * `contributors` lists the other Actors whose Items may be requested. Never mutates anything.
 */
export function planCraft(recipe,crafter,contributors=[],{materialDefs=[],playerView=false,nameOf=ing=>ing.name,stockOf=null}={}){
  const actors=[crafter,...contributors.filter(a=>a&&a.id!==crafter?.id)];
  const stockFor=stockOf??(actor=>materialStock(actor,{playerView}));
  const stock=actors.flatMap(actor=>stockFor(actor).map(i=>({...i,actor,left:i.qty})));
  const requirements=[],allocations=[];
  for(const ing of recipe?.ingredients??[]){
    let needed=ing.quantity;
    const hits=stock.filter(ingredientMatcher(ing,materialDefs));
    const own=hits.filter(s=>s.actor.id===crafter.id).reduce((n,s)=>n+s.left,0);
    const party=hits.reduce((n,s)=>n+s.left,0);
    for(const s of hits){
      if(!needed)break;
      const take=Math.min(needed,s.left);if(take<1)continue;
      allocations.push({materialId:ing.materialId??null,name:nameOf(ing)||s.name,quantity:take,actorId:s.actor.id,actorName:s.actor.name,itemId:s.id,own:s.actor.id===crafter.id});
      s.left-=take;needed-=take;
    }
    requirements.push({materialId:ing.materialId??null,name:nameOf(ing)||hits[0]?.name||'',required:ing.quantity,own,party,missing:needed});
  }
  const missing=requirements.filter(r=>r.missing>0);
  const foreign=allocations.filter(a=>!a.own);
  return {requirements,allocations,missing,foreign,ready:Boolean(recipe?.hasStructuredIngredients)&&!missing.length,ownReady:Boolean(recipe?.hasStructuredIngredients)&&!missing.length&&!foreign.length};
}

/** Everything that must be true before a craft is attempted, as a list of plain-language reasons.
 * 0.29.0: `label` is the word the recipe's profession uses for a recipe, in lower case (display only; default "recipe"). */
export function craftBlockers({recipe,crafter,knownIds,result,label='recipe'}){
  const out=[];
  if(!recipe)return [`This ${label} is not available to you.`];
  if(!knownIds.includes(recipe.id))out.push(`${crafter?.name??'This character'} has not learned this ${label}.`);
  // 0.28.0: an activity (kind "activity") needs no ingredients and makes no item; known recipe and level rules are the same.
  if(recipe.kind!=='activity'){
    if(!recipe.hasStructuredIngredients)out.push(`This ${label} has no ingredient list yet. Ask your GM.`);
    if(!result)out.push(`The item this ${label} makes is not in this world yet. Ask your GM to import it with General Manager.`);
  }
  const need=tierLevel(recipe.tier),progress=recipe.professionId?progressOf(crafter,recipe.professionId):null;
  // Only tracked progress is enforced; a character without Ledger XP is not assumed to be under-levelled.
  if(need&&progress&&progress.level<need)out.push(`Needs ${tierLabel(recipe.tier)} (profession level ${need}); ${crafter.name} is level ${progress.level}.`);
  return out;
}


/* ---- Craft fee (0.48.0) ------------------------------------------------------------------------
 * A recipe's `additional_gp` is paid by the crafter from their own Actor currency (system.currency), in the same
 * transaction as the materials: checked before anything is written, restored if any later write fails. */
const STANDARD_CP={pp:1000,gp:100,ep:50,sp:10,cp:1};
const COIN_ORDER=['pp','gp','ep','sp','cp'];
/** Value of each coin in copper, from dnd5e's own `CONFIG.DND5E.currencies` conversion chain when it is usable, else the standard rates. */
export function coinValues(config=globalThis.CONFIG?.DND5E?.currencies){
  const out={...STANDARD_CP};
  if(!config||typeof config!=='object')return out;
  const seen={};
  const valueOf=(key,depth=0)=>{
    if(key in seen)return seen[key];
    const conv=config[key]?.conversion;
    if(!conv?.into||!(Number(conv.each)>0)||depth>8||!(conv.into in config))return key==='cp'?1:null;
    const base=valueOf(conv.into,depth+1);
    return seen[key]=base==null?null:base*Number(conv.each);
  };
  seen.cp=1;
  const derived={};
  for(const key of Object.keys(config)){const v=valueOf(key);if(Number.isFinite(v)&&v>0)derived[key]=v;}
  // Trust the config only if it describes the five coins; otherwise keep the standard table.
  return COIN_ORDER.every(k=>derived[k])?{...out,...derived}:out;
}
/** The gp fee as a whole number of copper, or null for none / unusable. */
export function feeInCopper(gp,values=coinValues()){
  const n=Number(gp);if(!Number.isFinite(n)||n<=0)return null;
  const cp=Math.round(n*values.gp);return cp>0?cp:null;
}
const coinsOf=currency=>Object.fromEntries(COIN_ORDER.map(k=>[k,Math.max(0,Math.floor(Number(currency?.[k])||0))]));
const wealthOf=(coins,values)=>COIN_ORDER.reduce((n,k)=>n+coins[k]*values[k],0);
/** "12 gp 3 sp" for plain messages. */
export function coinText(currency){
  const coins=coinsOf(currency),parts=COIN_ORDER.filter(k=>coins[k]>0).map(k=>`${coins[k]} ${k}`);
  return parts.length?parts.join(' '):'no coins';
}
/**
 * Plan a payment without writing. Spends gp first, then ep, sp, cp, then pp, never more than the fee from any one coin type;
 * if a remainder is left, one coin of the smallest sufficient type is broken and the change is given back in smaller coins.
 * Returns {ok:true, cost, before, after} or {ok:false, cost, before, short}. `before`/`after` are whole-coin objects.
 */
export function planFee(currency,gp,values=coinValues()){
  const cost=feeInCopper(gp,values);
  const before=coinsOf(currency);
  if(!cost)return {ok:true,cost:0,before,after:{...before},none:true};
  const wealth=wealthOf(before,values);
  if(wealth<cost)return {ok:false,cost,before,short:cost-wealth};
  const after={...before};let left=cost;
  for(const k of ['gp','ep','sp','cp','pp']){
    const take=Math.min(after[k],Math.floor(left/values[k]));
    after[k]-=take;left-=take*values[k];
  }
  if(left>0){
    const coin=COIN_ORDER.filter(k=>after[k]>0&&values[k]>left).sort((a,b)=>values[a]-values[b])[0];
    after[coin]-=1;
    let change=values[coin]-left;
    for(const k of ['pp','gp','sp','cp']){
      if(values[k]>=values[coin])continue;
      const give=Math.floor(change/values[k]);after[k]+=give;change-=give*values[k];
    }
  }
  return {ok:true,cost,before,after};
}
/** A plain-language reason the crafter cannot pay, or '' when they can (or there is no fee). Never writes. */
export function feeBlocker(crafter,gp,{label='recipe',values=coinValues()}={}){
  if(!feeInCopper(gp,values))return '';
  const plan=planFee(crafter?.system?.currency,gp,values);
  return plan.ok?'':`${crafter?.name??'This character'} can’t pay the ${gp} gp fee (has ${coinText(crafter?.system?.currency)}). Nothing was used.`;
}
const currencyUpdate=coins=>Object.fromEntries(COIN_ORDER.map(k=>[`system.currency.${k}`,coins[k]]));

/** Group allocations into one consumption row per (Actor, Item). */
function consumptionRows(allocations){
  const rows=new Map();
  for(const a of allocations){
    const key=`${a.actorId}:${a.itemId}`;
    if(!rows.has(key))rows.set(key,{...a,quantity:0});
    rows.get(key).quantity+=a.quantity;
  }
  return [...rows.values()];
}

/** Item data for the crafted result, copied from the world `ITEM-*` definition. */
export function resultItemData(worldItem,{recipeId,resultId}){
  const data=typeof worldItem?.toObject==='function'?worldItem.toObject():structuredClone(worldItem??{});
  for(const key of ['_id','id','folder','sort','ownership','_stats','uuid'])delete data[key];
  data.system={...(data.system??{}),quantity:1};
  data.flags={...(data.flags??{}),[LEDGER_SCOPE]:{...(data.flags?.[LEDGER_SCOPE]??{}),entityType:'Item',sourceId:resultId,craftedFrom:recipeId}};
  return data;
}
/** Manager 0.26.0+ core link on the world `ITEM-*` definition (read-only here), or null. */
export const coreLinkOf=worldItem=>worldItem?.flags?.['ashen-gate-manager']?.coreLink??null;
/**
 * 0.17.0: the crafted result as a fresh copy of the linked 2024 core item. Keeps the Ashen Gate name,
 * the Manager source flags (AG id, coreLink) and the Ledger flags, so stacking and recipes still find it.
 */
export function coreResultData(worldItem,coreItem,{recipeId,resultId}){
  const world=typeof worldItem?.toObject==='function'?worldItem.toObject():structuredClone(worldItem??{});
  const data=typeof coreItem?.toObject==='function'?coreItem.toObject():structuredClone(coreItem??{});
  for(const key of ['_id','id','folder','sort','ownership','_stats','uuid'])delete data[key];
  data.name=world.name??data.name;
  data.system={...(data.system??{}),quantity:1};
  data.flags={...(data.flags??{}),'ashen-gate-manager':structuredClone(world.flags?.['ashen-gate-manager']??{}),
    [LEDGER_SCOPE]:{...(world.flags?.[LEDGER_SCOPE]??{}),entityType:'Item',sourceId:resultId,craftedFrom:recipeId,coreItem:true}};
  return data;
}
/**
 * Which item a craft awards: the linked core item when `awardCore` is on and it can be loaded and stacked,
 * else today's world item. `loadCore(uuid)` is Foundry's fromUuid (injectable for tests). Never throws.
 */
export async function craftResultData(worldItem,{recipeId,resultId,awardCore=true,loadCore}){
  const fallback=note=>({data:resultItemData(worldItem,{recipeId,resultId}),core:false,note});
  const link=coreLinkOf(worldItem);
  if(!awardCore||!link?.uuid)return fallback(awardCore?'':'core awards are off');
  let core=null;
  try{core=await loadCore(link.uuid);}catch{core=null;}
  if(!core)return fallback(`linked core item ${link.name??link.uuid} is missing`);
  const raw=typeof core.toObject==='function'?core.toObject():core;
  if(raw.system?.quantity===undefined)return fallback(`core item ${raw.name} cannot stack`);
  return {data:coreResultData(worldItem,raw,{recipeId,resultId}),core:true,note:''};
}
const heldResult=(actor,resultId)=>Array.from(actor?.items??[]).find(i=>{
  const src=i.flags?.['ashen-gate-manager']?.source?.sourceId??i.flags?.[LEDGER_SCOPE]?.sourceId;
  return src===resultId;
});

/**
 * Every craft and enchantment that uses up materials on this client runs one at a time, and each reads the
 * quantities when its turn comes. Two crafts on the GM client that draw on the same character's materials (two players using a
 * third character's stock) can no longer both read the same amount and both succeed: the second finds too little and is refused.
 */
let materialQueue=Promise.resolve();
export const queueMaterials=run=>{const next=materialQueue.then(run);materialQueue=next.catch(()=>{});return next;};
/**
 * Consume verified ingredients, then produce the result. Every step is checked first;
 * if any write fails, earlier writes are reversed so no Items are lost or duplicated.
 * `canWrite(actor)` is the caller's ownership check (OWNER, or the GM acting for approved owners).
 */
export function executeCraft(args){return queueMaterials(()=>craftNow(args));}
async function craftNow({crafter,recipe,allocations,resultData,resultId,actorOf,canWrite,feeGp=0,coinConfig}){
  if(!crafter||!recipe)throw Error('Choose a character and a recipe');
  if(!canWrite(crafter))throw Error(`You need to own ${crafter.name} to craft with them`);
  const rows=consumptionRows(allocations);
  // Verify everything before writing anything.
  const steps=rows.map(row=>{
    const actor=actorOf(row.actorId);
    if(!actor)throw Error(`${row.actorName} is no longer in this world`);
    if(!canWrite(actor))throw Error(`Permission to use ${row.actorName}'s materials was not granted`);
    const item=actor.items?.get?.(row.itemId)??Array.from(actor.items??[]).find(i=>i.id===row.itemId);
    if(!item)throw Error(`${row.actorName} no longer has ${row.name}`);
    const have=quantity(item);
    if(have<row.quantity)throw Error(`${row.actorName} has only ${have} × ${row.name} (needs ${row.quantity})`);
    return {actor,item,row,have,snapshot:typeof item.toObject==='function'?item.toObject():structuredClone({...item})};
  });
  const total=ing=>rows.filter(r=>ing.materialId?r.materialId===ing.materialId:norm(r.name)===norm(ing.name)).reduce((n,r)=>n+r.quantity,0);
  if(!recipe.ingredients?.length)throw Error(`${recipe.name} has no ingredient list`);
  for(const ing of recipe.ingredients)if(total(ing)<ing.quantity)throw Error(`Not enough materials for ${recipe.name}`);
  if(!resultData)throw Error('The item this recipe makes is not in this world yet');
  // 0.48.0: the fee is checked with the materials, before any write.
  const values=coinValues(coinConfig);
  const feePlan=feeInCopper(feeGp,values)?planFee(crafter.system?.currency,feeGp,values):null;
  if(feePlan&&!feePlan.ok)throw Error(feeBlocker(crafter,feeGp,{values}));
  // 0.48.4: one craft makes `output_quantity` items (default 1) as one stack; materials and the fee are charged once.
  const made=outputQuantityOf({output_quantity:recipe.outputQuantity});
  let paid=null;
  const done=[];
  const rollback=async()=>{
    if(paid){
      try{await crafter.update(currencyUpdate(paid.before));}
      catch(err){console.error(`[${LEDGER_SCOPE}] Craft rollback failed for ${crafter.name}: currency`,err);}
    }
    for(const step of done.reverse()){
      try{
        if(step.deleted)await step.actor.createEmbeddedDocuments('Item',[step.snapshot],{keepId:true});
        else await step.actor.updateEmbeddedDocuments('Item',[{_id:step.item.id,'system.quantity':step.have}]);
      }catch(err){console.error(`[${LEDGER_SCOPE}] Craft rollback failed for ${step.row.actorName}: ${step.row.name}`,err);}
    }
  };
  try{
    for(const step of steps){
      const left=step.have-step.row.quantity;
      if(left>0)await step.actor.updateEmbeddedDocuments('Item',[{_id:step.item.id,'system.quantity':left}]);
      else await step.actor.deleteEmbeddedDocuments('Item',[step.item.id]);
      done.push({...step,deleted:left<=0});
    }
    if(feePlan){
      await crafter.update(currencyUpdate(feePlan.after));
      paid={before:feePlan.before,after:feePlan.after};
    }
    const existing=heldResult(crafter,resultId);
    let created;
    if(existing){
      await crafter.updateEmbeddedDocuments('Item',[{_id:existing.id,'system.quantity':quantity(existing)+made}]);
      created=existing;
    }else{
      const out=await crafter.createEmbeddedDocuments('Item',[{...resultData,system:{...(resultData.system??{}),quantity:made}}]);
      if(!out?.length)throw Error('Foundry did not create the crafted item');
      created=out[0];
    }
    return {created,made,fee:feePlan?feeGp:0,consumed:rows.map(r=>({actorId:r.actorId,actorName:r.actorName,name:r.name,quantity:r.quantity}))};
  }catch(err){
    await rollback();
    throw Error(`Crafting ${recipe.name} was cancelled and materials were restored: ${err.message}`);
  }
}

/**
 * 0.38.0: use up the ingredients of a GM-applied enchantment (nothing is produced). Same verification and rollback as executeCraft:
 * every row is checked before anything is written, and if a write fails the earlier writes are reversed. The caller (the GM
 * client, when the GM presses Done) has already re-planned the allocations from the crafter's current inventory.
 */
export function executeConsume(args){return queueMaterials(()=>consumeNow(args));}
async function consumeNow({crafter,recipe,allocations,actorOf,canWrite}){
  if(!crafter||!recipe)throw Error('Choose a character and a recipe');
  if(!canWrite(crafter))throw Error(`You need to own ${crafter.name} to use their materials`);
  const rows=consumptionRows(allocations);
  if(!rows.length||!recipe.ingredients?.length)throw Error(`${recipe.name} has no ingredient list`);
  const steps=rows.map(row=>{
    const actor=actorOf(row.actorId);
    if(!actor)throw Error(`${row.actorName} is no longer in this world`);
    if(!canWrite(actor))throw Error(`Permission to use ${row.actorName}'s materials was not granted`);
    const item=actor.items?.get?.(row.itemId)??Array.from(actor.items??[]).find(i=>i.id===row.itemId);
    if(!item)throw Error(`${row.actorName} no longer has ${row.name}`);
    const have=quantity(item);
    if(have<row.quantity)throw Error(`${row.actorName} has only ${have} × ${row.name} (needs ${row.quantity})`);
    return {actor,item,row,have,snapshot:typeof item.toObject==='function'?item.toObject():structuredClone({...item})};
  });
  const total=ing=>rows.filter(r=>ing.materialId?r.materialId===ing.materialId:norm(r.name)===norm(ing.name)).reduce((n,r)=>n+r.quantity,0);
  for(const ing of recipe.ingredients)if(total(ing)<ing.quantity)throw Error(`Not enough materials for ${recipe.name}`);
  const done=[];
  const rollback=async()=>{
    for(const step of done.reverse()){
      try{
        if(step.deleted)await step.actor.createEmbeddedDocuments('Item',[step.snapshot],{keepId:true});
        else await step.actor.updateEmbeddedDocuments('Item',[{_id:step.item.id,'system.quantity':step.have}]);
      }catch(err){console.error(`[${LEDGER_SCOPE}] Enchanting rollback failed for ${step.row.actorName}: ${step.row.name}`,err);}
    }
  };
  try{
    for(const step of steps){
      const left=step.have-step.row.quantity;
      if(left>0)await step.actor.updateEmbeddedDocuments('Item',[{_id:step.item.id,'system.quantity':left}]);
      else await step.actor.deleteEmbeddedDocuments('Item',[step.item.id]);
      done.push({...step,deleted:left<=0});
    }
    return {consumed:rows.map(r=>({actorId:r.actorId,actorName:r.actorName,name:r.name,quantity:r.quantity}))};
  }catch(err){
    await rollback();
    throw Error(`${recipe.name} was cancelled and materials were restored: ${err.message}`);
  }
}

/**
 * Collects owner consent for foreign materials. Transport-agnostic: `send(message)` delivers to
 * other clients, `deliver(message)` is fed every incoming message. Any decline or timeout cancels.
 */
export class ConsentBroker{
  constructor({send,newId,timeoutMs=120000,setTimer=setTimeout,clearTimer=clearTimeout}){
    Object.assign(this,{send,newId,timeoutMs,setTimer,clearTimer});
    this.pending=new Map();
  }
  /** requests: [{actorId,actorName,approverIds:[userId],rows:[{name,quantity}]}]; resolves {approved,declinedBy?}. */
  ask({requestId,requester,crafterName,recipeName,requests}){
    if(!requests.length)return Promise.resolve({approved:true});
    return new Promise(resolve=>{
      const waiting=new Map(requests.map(r=>[this.newId(),r]));
      const finish=result=>{
        if(!this.pending.has(requestId))return;
        this.clearTimer(entry.timer);this.pending.delete(requestId);
        this.send({type:'consent-closed',requestId,approved:result.approved,reason:result.reason??null});
        resolve(result);
      };
      const entry={waiting,finish,timer:this.setTimer(()=>finish({approved:false,reason:'No answer in time'}),this.timeoutMs)};
      this.pending.set(requestId,entry);
      for(const [consentId,r] of waiting)this.send({type:'consent-request',requestId,consentId,toUserIds:r.approverIds,
        requesterName:requester,crafterName,recipeName,actorId:r.actorId,actorName:r.actorName,rows:r.rows});
    });
  }
  /** An answer counts only from a user it was addressed to. */
  deliver(message,senderId=message?.userId){
    if(message?.type!=='consent-response')return false;
    const entry=this.pending.get(message.requestId);const request=entry?.waiting.get(message.consentId);
    if(!request||!request.approverIds.includes(senderId))return false;
    if(message.approved!==true){entry.finish({approved:false,declinedBy:request.actorName,reason:`${request.actorName}'s owner declined`});return true;}
    entry.waiting.delete(message.consentId);
    if(!entry.waiting.size)entry.finish({approved:true});
    return true;
  }
}
