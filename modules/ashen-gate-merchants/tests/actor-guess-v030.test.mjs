import test from 'node:test';
import assert from 'node:assert/strict';
import {tokens,nameScore,scoreActor,suggestActors,describeActor,THRESHOLD} from '../scripts/actor-match.mjs';
// 0.3.0: the shop editor's smart guess for Merchant actors (tokens). Pure; synthetic names only.
const row=(uuid,name,extra={})=>({uuid,name,tokenName:'',type:'npc',sourceId:'',playerOwned:false,...extra});
const shop={merchantName:'[TEST] Jedri',shopName:'[TEST] Jedri\'s Workshop Counter',npcIds:[]};

test('words: stop words, possessives and [TEST] dropped; accents folded', () => {
  assert.deepEqual(tokens('[TEST] Jedri\'s Workshop Counter'),['jedri']);
  assert.deepEqual(tokens('Élodie Brásk'),['elodie','brask']);
});

test('name scores: exact, first name of a longer name, a near spelling, and nothing', () => {
  assert.equal(nameScore('Jedri','[TEST] Jedri'),1);
  assert.ok(nameScore('Jedri','Jedri Coppervane')>=THRESHOLD);
  assert.ok(nameScore('Coppervane','Copervane')>=THRESHOLD,'a typo still matches');
  assert.equal(nameScore('Jedri','Town Guard'),0);
  assert.equal(nameScore('','Jedri'),0);
});

test('suggestions: best first, no player characters, nothing already linked or running another shop, at most three', () => {
  const rows=[row('Actor.a','[TEST] Jedri'),row('Actor.b','[TEST] Guard'),row('Actor.c','[TEST] Jedri',{playerOwned:true,type:'character'}),
    row('Actor.d','[TEST] Jedri Coppervane'),row('Actor.e','[TEST] Mira',{tokenName:'[TEST] Jedri'}),row('Actor.f','[TEST] Jedri the Elder')];
  const s=suggestActors(shop,rows);
  assert.equal(s.length,3);
  assert.equal(s[0].row.uuid,'Actor.a');assert.equal(s[0].reason,'name matches the merchant');
  assert.ok(!s.some(x=>x.row.uuid==='Actor.b'||x.row.uuid==='Actor.c'));
  assert.deepEqual(suggestActors(shop,rows,{skip:new Set(['Actor.a','Actor.d','Actor.f'])}).map(x=>[x.row.uuid,x.reason]),[['Actor.e','token name matches the merchant']]);
});

test('the shop record\'s NPC id outranks any name; the shop name backs up an empty merchant name', () => {
  const rows=[row('Actor.a','[TEST] Jedri'),row('Actor.z','[TEST] Someone Else',{sourceId:'NPC-TEST-JEDRI'})];
  const s=suggestActors({...shop,npcIds:['NPC-TEST-JEDRI']},rows);
  assert.equal(s[0].row.uuid,'Actor.z');assert.equal(s[0].reason,'the shop\'s record names this NPC');
  assert.equal(scoreActor({merchantName:'',shopName:'[TEST] Jedri\'s Workshop Counter',npcIds:[]},row('Actor.a','[TEST] Jedri')).reason,'name matches the shop');
  assert.deepEqual(suggestActors({merchantName:'',shopName:'',npcIds:[]},rows),[]);
});

test('describeActor reads only plain fields', () => {
  assert.deepEqual(describeActor({uuid:'Actor.q',name:'[TEST] Q',type:'npc',hasPlayerOwner:false,prototypeToken:{name:'[TEST] Q2'},flags:{'ashen-gate-manager':{source:{sourceId:'NPC-TEST-Q'}}}}),
    {uuid:'Actor.q',name:'[TEST] Q',tokenName:'[TEST] Q2',type:'npc',sourceId:'NPC-TEST-Q',playerOwned:false});
});
