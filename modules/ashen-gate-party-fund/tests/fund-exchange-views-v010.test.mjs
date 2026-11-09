// Change coins (the standard rates, the fee setting, electrum, gates, the GM client, the log, whispered cards, a repeated request), the
// pure entries and cards, the Party Fund tab markup, what players may read of the log, and the embed for partner modules.
// Mocked Foundry globals: proves the logic and the markup, not the live Foundry UI or layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID,exchangeQuote,coinExchangeEntry,exchangeLine,fundLogEntry,tradeCardHTML,purseEntry} from '../scripts/core.mjs';

test('Party Fund entries: the exchange entry, its line and card; the log keeps coin rows only; deposit/take cards',()=>{
 const q=exchangeQuote({hold:{cp:300,gp:1},from:'cp',to:'gp',receive:2,feePercent:10});
 const e=coinExchangeEntry({id:'x1',quote:q,payFrom:'actor',payer:{id:'k',name:'[TEST] Kestrel'},user:{id:'alice',name:'Alice'},realTime:1});
 assert.deepEqual([e.kind,e.serviceId,e.serviceName,e.give,e.fee,e.total,e.receive,e.fromAfter,e.toAfter],['coin-exchange',null,'Party Fund',200,20,220,2,80,3]);
 assert.equal(exchangeLine(e),"Alice changed 220 cp into 2 gp (fee 20 cp), [TEST] Kestrel's coins");
 const card=tradeCardHTML(e);assert.match(card,/Coins changed \(Party Fund\)/);assert.match(card,/Gave:<\/strong> <span class="agpf-coin-chips">[\s\S]*?220[\s\S]*?cp/);assert.match(card,/Fee:<\/strong> [\s\S]*?20[\s\S]*?\(included above\)/);
 assert.doesNotMatch(card,/\bk\b|alice/,'names only, no ids');
 const dep=purseEntry({id:'p1',kind:'purse-deposit',approval:'not-required',plan:{kind:'deposit',coin:'gp',amount:3,actorBefore:5,actorAfter:2,purseBefore:1,purseAfter:4},user:{id:'alice',name:'Alice'},actor:{id:'k',name:'[TEST] Kestrel'}});
 const dc=tradeCardHTML(dep);assert.match(dc,/Coins put in the party purse/);assert.match(dc,/Put in:<\/strong> <span class="agpf-coin-chips">[\s\S]*?3[\s\S]*?gp/);assert.match(dc,/Party purse now:<\/strong> [\s\S]*?4[\s\S]*?gp/);
 assert.match(tradeCardHTML({...dep,kind:'purse-take'}),/Coins taken from the party purse[\s\S]*Took:<\/strong> <span class="agpf-coin-chips">/);
 const kinds=[{kind:'purse-deposit'},{kind:'purse-take'},{kind:'purse-adjust'},{kind:'purse-convert'},{kind:'coin-exchange'},{kind:'bank-exchange'},{kind:'shop-purchase',payFrom:'purse'},{kind:'shop-purchase',payFrom:'actor'},{kind:'shop-sale',payTo:'purse'},{kind:'shop-sale',payTo:'actor'},{kind:'deposit'},{kind:'gold-award'}];
 assert.deepEqual(kinds.map(fundLogEntry),[true,true,true,true,true,true,true,false,true,false,false,false]);
});

test('a coin exchange an older Bank service logged still reads in the log; nothing offers or names a Bank any more', async () => {
  const old = {id: 'b1', kind: 'bank-exchange', serviceId: 'SVC-OLD', serviceName: '[TEST] Counting House', payFrom: 'actor', payerName: '[TEST] Kestrel', userName: 'Alice', from: 'sp', to: 'gp', fee: 2, total: 22, receive: 2};
  assert.equal(exchangeLine(old), "Alice changed 22 sp into 2 gp at [TEST] Counting House (fee 2 sp), [TEST] Kestrel's coins");
  assert.equal(fundLogEntry(old), true, 'the old row stays in the Party Fund log');
  const {readFileSync, readdirSync} = await import('node:fs');
  const dir = new URL('../scripts/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const code = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/'bank-exchange'/g, '').replace(/fa-piggy-bank/g, '');
    assert.doesNotMatch(code, /bank/i, f);
  }
});

// ---- A small world ----
const handlers={once:new Map(),on:new Map()};const settings=new Map();const sent=[];const updates=[];const chat=[];let socketFn=null;
globalThis.HTMLElement=class {};
globalThis.foundry={utils:{randomID:()=>'abcdefghijklmnop'},applications:{api:{ApplicationV2:class{constructor(o){this.options=o;this.rendered=false;}async render(){this.rendered=true;return this;}async close(){this.rendered=false;}}}}};
const gm={id:'gm',name:'GM',isGM:true,active:true},alice={id:'alice',name:'Alice',isGM:false,active:true},bob={id:'bob',name:'Bob',isGM:false,active:true};
const mkActor=(id,name,owner,flags,currency)=>{const a={id,name,type:owner?'character':'npc',documentName:'Actor',statuses:new Set(),flags,system:{currency:{...currency}},items:{get:()=>null,size:0},
 testUserPermission:(u)=>u.isGM||u.id===owner,update:async d=>{updates.push({id,d});for(const [k,v] of Object.entries(d)){const c=k.match(/^system\.currency\.(\w+)$/);if(c)a.system.currency[c[1]]=v;}}};return a;};
const LEGACY='ashen-gate-utilities';
const stash=mkActor('stash','Party',null,{[LEGACY]:{partyStash:true}},{cp:500,sp:0,ep:0,gp:50,pp:0});
const kestrel=mkActor('kestrel','[TEST] Kestrel','alice',{},{cp:245,sp:4,ep:3,gp:7,pp:0}),wren=mkActor('wren','[TEST] Wren','bob',{},{cp:0,sp:0,ep:0,gp:20,pp:0});
const users=[gm,alice,bob];users.get=id=>users.find(u=>u.id===id);
const actors=[stash,kestrel,wren];actors.get=id=>actors.find(a=>a.id===id);
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OBSERVER:2}};
globalThis.ChatMessage={create:async d=>{chat.push(d);return d;},getSpeaker:()=>({})};
globalThis.game={user:gm,users,actors,time:{worldTime:0},modules:new Map([[ID,{id:ID,active:true}]]),messages:new Map(),i18n:{localize:x=>x},
 settings:{register:(ns,key,o)=>settings.set(`${ns}.${key}`,{value:o.default,onChange:o.onChange}),get:(ns,key)=>settings.get(`${ns}.${key}`)?.value,set:async(ns,key,v)=>{const x=settings.get(`${ns}.${key}`);x.value=v;x.onChange?.(v);}},
 socket:{emit:(ch,msg)=>sent.push(msg),on:(ch,fn)=>{socketFn=fn;}}};
globalThis.CONFIG={Item:{typeLabels:{}}};globalThis.ui={notifications:{info:()=>{},warn:()=>{},error:()=>{}}};
globalThis.Hooks={once:(k,fn)=>handlers.once.set(k,fn),on:(k,fn)=>handlers.on.set(k,fn),off:()=>{},callAll:()=>{}};
await import('../scripts/main.mjs');
const fundMod=await import('../scripts/party-fund.mjs');
handlers.once.get('init')();handlers.once.get('ready')();
const api=game.modules.get(ID).api;
await game.settings.set(ID,'playerAccessEnabled',true);await api.purse.setEnabled(true);await api.purse.setVoteRequired(true);
const set=(k,v)=>game.settings.set(ID,k,v);
const as=async(user,fn)=>{const was=game.user;game.user=user;try{return await fn();}finally{game.user=was;}};
const log=()=>game.settings.get(ID,'fundLog');
/** A player's request through the socket: the player asks, the GM client carries it out, the receipt comes back. */
async function viaGM(user,call,type,exec){
 sent.length=0;const p=as(user,call);p.catch(()=>{});await new Promise(r=>setTimeout(r,0));
 const msg=sent.find(m=>m.type===type);if(!msg)return p;
 let ok=false,message='';try{message=await as(gm,()=>exec(msg,user));ok=true;}catch(e){message=e.message;}
 await as(user,()=>socketFn({type:'receipt',requestId:msg.requestId,userId:user.id,ok,message}));
 return p;
}
const exchange=(user,req)=>viaGM(user,()=>api.purse.exchange(req),'fund-exchange',fundMod.executeExchange);

test('Change coins: a player\'s own coins through the GM client, one update, the log, a whispered card; no fee by default',async()=>{
 updates.length=0;chat.length=0;const before=log().length;
 const q=await as(alice,()=>api.purse.quoteExchange({payFrom:'actor',actorId:'kestrel',from:'cp',to:'gp',receive:2}));
 assert.deepEqual([q.ok,q.give,q.fee,q.total],[true,200,0,200]);
 const msg=await exchange(alice,{payFrom:'actor',actorId:'kestrel',from:'cp',to:'gp',receive:2});
 assert.equal(msg,'Changed 200 cp into 2 gp for [TEST] Kestrel.');
 assert.deepEqual(kestrel.system.currency,{cp:45,sp:4,ep:3,gp:9,pp:0},'ep left alone');
 assert.deepEqual(updates,[{id:'kestrel',d:{'system.currency.cp':45,'system.currency.gp':9}}]);
 const e=log().at(-1);assert.equal(log().length,before+1);
 assert.deepEqual([e.kind,e.payFrom,e.userName,e.payerName,e.total,e.receive],['coin-exchange','actor','Alice','[TEST] Kestrel',200,2]);
 await new Promise(r=>setTimeout(r,0));
 const card=chat.at(-1);assert.deepEqual(card.whisper,['alice','gm']);assert.match(card.content,/Coins changed \(Party Fund\)/);
});
test('Change coins: the fee, the purse with no vote, electrum off, someone else\'s coins, gates and a repeated request',async()=>{
 await set('exchangeFeePercent',10);sent.length=0;
 kestrel.system.currency={cp:0,sp:30,ep:0,gp:0,pp:0};
 const q=await as(alice,()=>api.purse.quoteExchange({payFrom:'actor',actorId:'kestrel',from:'sp',to:'gp',receive:2}));
 assert.deepEqual([q.give,q.fee,q.total],[20,2,22]);
 await exchange(alice,{payFrom:'actor',actorId:'kestrel',from:'sp',to:'gp',receive:2});assert.deepEqual([kestrel.system.currency.sp,kestrel.system.currency.gp],[8,2]);
 const purse=structuredClone(stash.system.currency);
 await exchange(alice,{payFrom:'purse',from:'gp',to:'sp',receive:10});
 assert.deepEqual([stash.system.currency.gp,stash.system.currency.sp],[purse.gp-2,purse.sp+10],'1 gp + 10 % fee rounded up to 1 gp');
 assert.equal(sent.some(m=>m.type==='vote-request'),false,'nothing leaves the party: no vote');
 assert.equal(log().at(-1).payFrom,'purse');
 await set('exchangeFeePercent',0);
 await as(alice,()=>assert.equal(api.purse.quoteExchange({payFrom:'actor',actorId:'kestrel',from:'ep',to:'sp',receive:5}).reason,'Electrum is turned off in GM Setup.'));
 await as(alice,()=>assert.equal(api.purse.quoteExchange({payFrom:'actor',actorId:'wren',from:'gp',to:'sp',receive:10}).reason,'You can only change the coins of a character you own.'));
 await assert.rejects(()=>fundMod.executeExchange({requestId:'f1',payFrom:'actor',actorId:'wren',from:'gp',to:'sp',receive:10},alice),/character you own\. No coins changed\./);
 await assert.rejects(()=>fundMod.executeExchange({requestId:'f2',payFrom:'actor',actorId:'kestrel',from:'gp',to:'sp',receive:25},alice),/Ask for a multiple of 10 sp/);
 await assert.rejects(()=>fundMod.executeExchange({requestId:'f2',payFrom:'actor',actorId:'kestrel',from:'gp',to:'sp',receive:10},alice),/already handled/);
 await api.purse.setEnabled(false);
 await as(alice,()=>assert.throws(()=>api.purse.quoteExchange({payFrom:'actor',actorId:'kestrel',from:'gp',to:'sp',receive:10}),/Party Fund off/));
 await assert.rejects(()=>fundMod.executeExchange({requestId:'f3',payFrom:'actor',actorId:'kestrel',from:'gp',to:'sp',receive:10},alice),/Party Fund off/,'refused on the GM client too');
 await api.purse.setEnabled(true);await set('playerAccessEnabled',false);
 await assert.rejects(()=>fundMod.executeExchange({requestId:'f4',payFrom:'actor',actorId:'kestrel',from:'gp',to:'sp',receive:10},alice),/hidden for players/);
 await set('playerAccessEnabled',true);
 await set('exchangeFeePercent',99);assert.equal(fundMod.fundFee(),0,'a stored fee out of range reads as no fee');await set('exchangeFeePercent',0);
});
test('deposit and take post the card to the player and the GM; a player\'s log hides other players\' own-coin exchanges and character totals',async()=>{
 kestrel.system.currency.gp=5;chat.length=0;await api.purse.setVoteRequired(false);
 await as(gm,()=>socketFn({type:'purse-deposit',requestId:'d1',userId:'alice',actorId:'kestrel',coin:'gp',amount:2},'alice'));
 await new Promise(r=>setTimeout(r,0));
 const c=chat.find(m=>/Coins put in the party purse/.test(m.content));assert.ok(c);assert.deepEqual(c.whisper,['alice','gm']);
 await as(gm,()=>socketFn({type:'purse-take',requestId:'t1',userId:'alice',actorId:'kestrel',coin:'gp',amount:1},'alice'));
 await new Promise(r=>setTimeout(r,0));
 const t=chat.find(m=>/Coins taken from the party purse/.test(m.content));assert.ok(t);assert.deepEqual(t.whisper,['alice','gm']);
 wren.system.currency.gp=20;await exchange(bob,{payFrom:'actor',actorId:'wren',from:'gp',to:'sp',receive:10});
 const forAlice=await as(alice,()=>api.purse.log());
 assert.equal(forAlice.some(h=>h.kind==='coin-exchange'&&h.userId==='bob'),false);assert.equal(forAlice.some(h=>h.kind==='coin-exchange'&&h.userId==='alice'),true);
 const purse=forAlice.filter(h=>h.kind?.startsWith('purse-'));assert.ok(purse.length>=2);assert.ok(purse.every(h=>h.actorBefore===null&&h.actorAfter===null&&h.undo.length===0));
 assert.equal((await as(gm,()=>api.purse.log())).some(h=>h.kind==='coin-exchange'&&h.userId==='bob'),true,'the GM reads all of it');
 await api.purse.setVoteRequired(true);
});
test('the log is refused to players while the Party Fund is off for them',async()=>{
 await api.purse.setEnabled(false);
 await as(alice,()=>assert.throws(()=>api.purse.log(),/Party Fund off/));await as(alice,()=>assert.throws(()=>api.purse.totals(),/Party Fund off/));
 assert.ok((await as(gm,()=>api.purse.log())).length>0);await api.purse.setEnabled(true);
});
test('Party Fund tab markup: purse with Deposit / Take, Change coins with preview, and the coin log',async()=>{
 const app=await as(alice,()=>api.open());
 app.tab='fund';app.fundAction='deposit';app.fund={payFrom:'actor',actorId:'kestrel',from:'gp',to:'sp',receive:'10'};kestrel.system.currency.gp=3;
 const deposit=await as(alice,()=>app._renderHTML());
 assert.match(deposit,/<label class="ag-field ag-field--inline agpf-fund-who">Character<select id="agpf-purse-actor">/);
 assert.match(deposit,/data-action="purse-deposit"/);assert.doesNotMatch(deposit,/data-action="fund-exchange"/);
 assert.doesNotMatch(deposit,/data-tab="setup"/,'a player has no GM Setup');
 app.fundAction='exchange';const html=await as(alice,()=>app._renderHTML());
 assert.doesNotMatch(html,/data-action="purse-deposit"|id="agpf-fund-whose"/,'no second character picker');
 assert.match(html,/<div class="ag-segmented" role="radiogroup" aria-labelledby="agpf-fund-whose-label"><button type="button" role="radio" data-fund-whose="actor:kestrel" aria-checked="true">\[TEST\] Kestrel&#39;s coins<\/button><button type="button" role="radio" data-fund-whose="purse" aria-checked="false">Party purse<\/button>/);
 assert.match(html,/class="ag-btn ag-btn--primary" data-action="fund-exchange"/);
 assert.doesNotMatch(html.match(/id="agpf-fund-from"[\s\S]*?<\/select>/)[0],/value="ep"/,'no electrum while it is off');
 assert.match(html,/You give<\/dt><dd>1 gp<\/dd><dt>You get<\/dt><dd>10 sp<\/dd>/);assert.match(html,/No fee\./);
 assert.doesNotMatch(html,/agpf-fund-log|Alice changed/,'the coin log is in the History tab now');
 app.tab='history';const hist=await as(alice,()=>app._renderHTML());
 assert.match(hist,/Alice changed 200 cp into 2 gp/);
 assert.doesNotMatch(hist,/Bob changed/,'another player\'s own coins are not in the log');
 assert.doesNotMatch(hist,/data-action="purse-undo"|data-action="fund-log-clear"|data-action="stash-history-clear"/,'GM tools are not shown to players');
 assert.doesNotMatch(html,/data-action="purse-adjust"|data-action="gold-award"/,'GM tools are not shown to players');
 const gmHtml=await as(gm,()=>{app.tab='fund';return app._renderHTML();});
 assert.match(gmHtml,/data-action="purse-adjust"/);assert.match(gmHtml,/data-action="gold-award"/);assert.match(gmHtml,/data-tab="setup"[^>]*class="[^"]*ag-tab--gm/);
 const gmHist=await as(gm,()=>{app.tab='history';return app._renderHTML();});
 assert.match(gmHist,/data-action="fund-log-clear"/);assert.match(gmHist,/data-action="stash-history-clear"/);
 app.tab='fund';
});
test('GM Setup is GM-only and saves with the footer; the electrum switch is this module\'s own, whatever Utilities offers', async () => {
 const app=await as(gm,()=>api.open());app.tab='setup';
 const html=await as(gm,()=>app._renderHTML());
 assert.match(html,/id="agpf-access" type="checkbox" data-setup-field checked>Player Access/);
 assert.match(html,/id="agpf-electrum" type="checkbox" data-setup-field >Use electrum/);assert.doesNotMatch(html,/id="agpf-electrum"[^>]*disabled/);
 game.modules.set('ashen-gate-utilities',{active:true,api:{currency:{electrumEnabled:()=>true}}});
 const other=await as(gm,()=>app._renderHTML());
 assert.match(other,/id="agpf-electrum" type="checkbox" data-setup-field >Use electrum/,'Utilities\' switch (a deprecated shim) is not followed');assert.doesNotMatch(other,/Follows Ashen Gate/);
 assert.match(other,/<h3>Purse<\/h3>[\s\S]*<h3>Stash<\/h3>[\s\S]*<h3>Coins<\/h3>/,'Purse, Stash and Coins settings');
 game.modules.delete('ashen-gate-utilities');
 app.tab='fund';
});

// ---- The embed (Character Hub's Inventory → Party stash) ----
const fakeEl=()=>{const ls={};return {innerHTML:'',isConnected:true,classList:{add(){},remove(){}},contains:()=>true,addEventListener:(t,fn)=>{ls[t]=fn;},querySelector:()=>null,ls};};
const tick=()=>new Promise(r=>setTimeout(r,5));
test('embed: modes, bad arguments, the GM and a player, gated by Player Access and the Party Fund switch, and only purse actions run',async()=>{
 assert.deepEqual(api.embed.modes,['fund','stash']);
 assert.throws(()=>api.embed.mount(null,{}),/DOM element/);assert.throws(()=>api.embed.mount(fakeEl(),{mode:'bank'}),/Unknown embed mode/);
 const el=fakeEl();game.user=gm;const view=api.embed.mount(el,{actorId:'kestrel'});await tick();
 assert.match(el.innerHTML,/class="agpf-purse"/);assert.match(el.innerHTML,/data-action="purse-adjust"/);assert.match(el.innerHTML,/<option value="kestrel" selected>/);view.unmount();assert.equal(el.innerHTML,'');
 game.user=alice;const pe=fakeEl();const pv=api.embed.mount(pe,{actorId:'kestrel'});await tick();
 assert.match(pe.innerHTML,/data-action="purse-deposit"/);assert.doesNotMatch(pe.innerHTML,/purse-adjust/);pv.unmount();
 game.user=gm;await api.purse.setEnabled(false);const off=fakeEl();game.user=alice;const ov=api.embed.mount(off,{});await tick();
 assert.match(off.innerHTML,/The Party Fund is off/);assert.doesNotMatch(off.innerHTML,/data-action/);ov.unmount();
 game.user=gm;await set('playerAccessEnabled',false);game.user=alice;const hid=fakeEl();const hv=api.embed.mount(hid,{});await tick();assert.match(hid.innerHTML,/hidden by the GM/);hv.unmount();
 game.user=gm;await set('playerAccessEnabled',true);await api.purse.setEnabled(true);
});
test('embed: a player Deposit from it is gated in the action and goes to the GM client like the window\'s',async()=>{
 game.user=alice;const el=fakeEl();const root=el;
 el.querySelector=sel=>({'#agpf-purse-actor':{value:'kestrel'},'#agpf-purse-coin':{value:'gp'},'#agpf-purse-amount':{value:'1'}})[sel]??null;
 el.contains=()=>true;const v=api.embed.mount(el,{actorId:'kestrel'});await tick();
 sent.length=0;
 el.ls.click({target:{closest:()=>({dataset:{action:'purse-deposit'}})},stopPropagation(){}});await tick();
 const req=sent.find(m=>m.type==='purse-deposit');assert.deepEqual([req.actorId,req.coin,req.amount,req.userId],['kestrel','gp',1,'alice']);
 sent.length=0;el.ls.click({target:{closest:()=>({dataset:{action:'fund-log-clear'}})},stopPropagation(){}});await tick();assert.equal(sent.length,0,'window-only actions are ignored');
 v.unmount();game.user=gm;
});
