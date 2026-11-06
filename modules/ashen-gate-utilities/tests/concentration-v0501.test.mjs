// 0.50.1: Concentrating comes off through dnd5e's Actor#endConcentration. Foundry's toggleStatusEffect only finds an effect
// with the status's fixed id; the effect dnd5e makes when a spell is cast has a random one (live dnd5e 6.0.6), so the toggle
// changed nothing and Utilities said "still on". Mocked Foundry: proves the logic, not the live window.
import test from 'node:test';
import assert from 'node:assert/strict';
import {removeNativeStatus,hasStatus} from '../scripts/core.mjs';

function actor({effects=['VReg3clKplfKWk62'],end=true}={}){
 const live=new Set(effects),a={name:'[TEST] Cleric',calls:[],statuses:new Set()};
 const sync=()=>{a.statuses=new Set(live.size?['concentrating']:[]);};sync();
 a.toggleStatusEffect=async(id,o)=>{a.calls.push(['toggle',id,o]);if(live.has('dnd5econcentrati')&&o.active===false){live.delete('dnd5econcentrati');sync();return false;}return o.active===false?undefined:true;};
 if(end)a.endConcentration=async()=>{a.calls.push(['end']);for(const id of [...live])if(id!=='dnd5econcentrati')live.delete(id);sync();return [];};
 a.live=live;return a;
}

test('the generic toggle leaves a spell\'s concentration on; removeNativeStatus ends it',async()=>{
 const a=actor();await a.toggleStatusEffect('concentrating',{active:false});assert.equal(hasStatus(a,'concentrating'),true);
 const b=actor();const ran=await removeNativeStatus(b,'concentrating');
 assert.equal(hasStatus(b,'concentrating'),false);assert.deepEqual(ran,['endConcentration']);assert.deepEqual(b.calls,[['end']]);
});
test('two stacked concentration effects end together',async()=>{
 const a=actor({effects:['AAA','BBB']});await removeNativeStatus(a,'concentrating');assert.equal(hasStatus(a,'concentrating'),false);
});
test('a status-only Concentrating (the fixed id) beside a spell\'s: endConcentration then the toggle',async()=>{
 const a=actor({effects:['AAA','dnd5econcentrati']});
 assert.deepEqual(await removeNativeStatus(a,'concentrating'),['endConcentration','toggleStatusEffect']);
 assert.equal(hasStatus(a,'concentrating'),false);
});
test('without endConcentration, and for every other status, the toggle is used as before',async()=>{
 const a=actor({effects:['dnd5econcentrati'],end:false});assert.deepEqual(await removeNativeStatus(a,'concentrating'),['toggleStatusEffect']);
 const p={statuses:new Set(['prone']),calls:[],endConcentration:async()=>{throw Error('not for prone');},toggleStatusEffect:async(id,o)=>{p.calls.push([id,o]);p.statuses.delete(id);}};
 assert.deepEqual(await removeNativeStatus(p,'prone'),['toggleStatusEffect']);assert.deepEqual(p.calls,[['prone',{active:false}]]);
});
test('what nothing can end stays on the Actor, so the caller\'s re-read reports it',async()=>{
 const a=actor({effects:[]});a.endConcentration=async()=>[]; // kept by something dnd5e does not count (e.g. concentration limit 0)
 a.statuses=new Set(['concentrating']);await removeNativeStatus(a,'concentrating');assert.equal(hasStatus(a,'concentrating'),true);
});
