// 0.47.0: with the Shops feature OFF the merchant-token double-click wrapper and Token HUD hook are never installed.
// Mocked Foundry: logic, not the live canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ID} from '../scripts/core.mjs';
const handlers={once:new Map()};const hookLog=[];const settings=new Map();
globalThis.HTMLElement=class {};
globalThis.foundry={applications:{api:{ApplicationV2:class{constructor(){this.rendered=false;}async render(){this.rendered=true;return this;}async close(){this.rendered=false;}}}}};
const gm={id:'gm',name:'GM',isGM:true,active:true};const users=[gm];users.get=id=>users.find(u=>u.id===id);
globalThis.game={user:gm,users,settings:{register:(n,k,o)=>settings.set(`${n}.${k}`,{value:o.default}),get:(n,k)=>settings.get(`${n}.${k}`)?.value,set:async(n,k,v)=>{settings.set(`${n}.${k}`,{value:v});}},
 modules:new Map([[ID,{id:ID,api:{},active:true}]]),actors:Object.assign([],{get:()=>null}),tables:[],messages:new Map(),socket:{emit(){},on(){}},i18n:{localize:k=>k}};
globalThis.ui={actors:null,notifications:{info(){},error(){},warn(){}}};
globalThis.Hooks={once:(k,fn)=>handlers.once.set(k,fn),on:(k)=>{hookLog.push(k);return hookLog.length;},off(){}};
class FakeToken{_onClickLeft2(){return 'foundry';}}
const before=FakeToken.prototype._onClickLeft2;
globalThis.CONFIG={DND5E:{skills:{}},statusEffects:[],Token:{objectClass:FakeToken}};
const M=await import('../scripts/main.mjs');
handlers.once.get('init')();
settings.set(`${ID}.features`,{value:{shops:false}});
handlers.once.get('ready')();
test('Shops off: no wrapper, no HUD hook, no api group',()=>{
 assert.equal(FakeToken.prototype._onClickLeft2,before);assert.equal(new FakeToken()._onClickLeft2(),'foundry');
 assert.ok(!hookLog.includes('renderTokenHUD'));assert.equal(game.modules.get(ID).api.shops,undefined);assert.equal(M.__features.isInstalled('shops'),false);
});
test('switching Shops off at runtime removes the wrapper again (uninstall)',()=>{
 settings.set(`${ID}.features`,{value:{}});M.__features.install('shops');
 assert.equal(FakeToken.prototype._onClickLeft2.__agMerchantWrapper,true);
 M.__features.uninstall('shops');
 assert.equal(FakeToken.prototype._onClickLeft2,before);assert.equal(game.modules.get(ID).api.shops,undefined);
});
