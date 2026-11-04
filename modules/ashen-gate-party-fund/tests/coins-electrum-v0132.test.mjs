// 0.13.2 Use electrum (default off). Off leaves ep out of every coin choice and display, except a balance that still holds ep, which keeps
// a dimmed line and a GM-only, value-exact conversion with Undo. The purse still stores ep. Pure rules; the Foundry side is in purse-flow.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID,COINS,coinChoices,shownCoins,strandedElectrum,coinValueCp,planElectrumConvert,convertPreview,convertEntry,planConvertUndo,planCoinMove,planPurseAdjust} from '../scripts/core.mjs';

// ---- Pure rules ----
test('coin choices and shown coins: ep only while electrum is on or a balance still holds some',()=>{
 assert.deepEqual(coinChoices(true),['cp','sp','ep','gp','pp']);assert.deepEqual(coinChoices(false),['cp','sp','gp','pp']);
 assert.deepEqual(shownCoins({cp:0,sp:0,ep:0,gp:1,pp:0},false),['cp','sp','gp','pp']);
 assert.deepEqual(shownCoins({cp:0,sp:0,ep:2,gp:1,pp:0},false),COINS,'ep > 0 is never hidden');
 assert.deepEqual(shownCoins({ep:0},true),COINS);
 assert.equal(strandedElectrum({ep:2},false),true);assert.equal(strandedElectrum({ep:2},true),false);assert.equal(strandedElectrum({ep:0},false),false);
 assert.deepEqual(COINS,['cp','sp','ep','gp','pp'],'the stored coin list is unchanged');
});
test('conversion keeps value exactly for every amount, to silver and to gold',()=>{
 for(let ep=1;ep<=250;ep++)for(const to of ['sp','gp']){
  const coins={cp:3,sp:7,ep,gp:11,pp:2},p=planElectrumConvert({to,coins});
  assert.equal(coinValueCp(p.after),coinValueCp(coins));assert.equal(p.after.ep,0);assert.equal(p.valueCp,ep*50);
  assert.equal(p.addSp*10+p.addGp*100,ep*50);assert.equal(p.after.cp,3);assert.equal(p.after.pp,2);
  if(to==='sp')assert.deepEqual([p.addSp,p.addGp],[ep*5,0]);else assert.deepEqual([p.addGp,p.addSp],[Math.floor(ep/2),(ep%2)*5]);
 }
 assert.throws(()=>planElectrumConvert({to:'sp',coins:{ep:0}}),/no electrum/);
 assert.throws(()=>planElectrumConvert({to:'pp',coins:{ep:2}}),/silver \(sp\) or gold \(gp\)/);
 assert.throws(()=>planElectrumConvert({to:'gp',coins:{ep:1.5}}),/no electrum/);
});
test('conversion preview is exact and labelled',()=>{
 const p=planElectrumConvert({to:'gp',coins:{cp:0,sp:2,ep:3,gp:10,pp:0}});
 assert.deepEqual(convertPreview(p),['Convert 3 ep → 1 gp + 5 sp.','Electrum: 3 → 0 ep','Gold: 10 → 11 gp','Silver: 2 → 7 sp',
  'Value kept exactly: 150 cp (1 ep = 5 sp = 50 cp). Total purse value 1170 cp before and after.']);
 assert.deepEqual(convertPreview(planElectrumConvert({to:'sp',coins:{cp:0,sp:0,ep:4,gp:0,pp:0}})).slice(0,3),['Convert 4 ep → 20 sp.','Electrum: 4 → 0 ep','Silver: 0 → 20 sp']);
});
test('conversion undo: puts ep back, refused if the added coins have left the purse',()=>{
 const e=convertEntry({plan:planElectrumConvert({to:'gp',coins:{cp:0,sp:0,ep:3,gp:0,pp:0}}),user:{id:'gm',name:'GM'}});
 assert.deepEqual([e.kind,e.amount,e.addGp,e.addSp,e.approval],['purse-convert',3,1,5,'gm']);
 assert.deepEqual(planConvertUndo(e,{cp:0,sp:5,ep:0,gp:1,pp:0}).next,{ep:3,sp:0,gp:0});
 assert.match(planConvertUndo(e,{cp:0,sp:4,ep:0,gp:1,pp:0}).reason,/4 sp, fewer than the 5 sp/);
 assert.match(planConvertUndo(e,{cp:0,sp:5,ep:0,gp:0,pp:0}).reason,/0 gp, fewer than the 1 gp/);
 assert.throws(()=>planConvertUndo({...e,undone:true},{}),/already undone/);
});
test('with electrum off, coin moves and adjustments never produce ep',()=>{
 assert.throws(()=>planCoinMove({kind:'deposit',coin:'ep',amount:1,actorHas:5,purseHas:0,electrum:false}),/Electrum is turned off/);
 assert.throws(()=>planPurseAdjust({op:'add',coin:'ep',amount:1,purseHas:0,electrum:false}),/Electrum is turned off/);
 assert.equal(planCoinMove({kind:'deposit',coin:'ep',amount:1,actorHas:5,purseHas:0,electrum:true}).purseAfter,1);
});
