import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compilePackage} from '../scripts/workflows.js';
import {validatePackage} from '../scripts/core.js';
const load=async path=>JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'));
test('Tim-shaped specialist catalog gives descriptive, safe error, not raw generic records error',()=>{
 assert.throws(()=>compilePackage({schema_version:'ag-professions/1',professions:[{id:'PROF-1'}]}),/structured specialist catalog/);
 assert.throws(()=>compilePackage({manifest:{},records:{professions:[]}}),/records=object/);
});
test('oversized archive compatible count 556 passes package size guard when valid',async()=>{
 const base=await load('samples/archie-contract-v02.json');
 const r=base.records[0];
 // Avoid internal refs: make 556 independent draft Materials with explicit Foundry projection.
 const source={manifest:{schema_version:'ag-foundry-import/0.2',package_id:'TEST-556',version:'0.1'},records:Array.from({length:556},(_,i)=>({...r,id:`MAT-TEST-${i+1}`,refs:[],scope:'generic_rules',resource_opportunities:undefined}))};
 assert.deepEqual(validatePackage(compilePackage(source)),[]);
});
test('same macro script with changed registered version requests metadata refresh',async()=>{
 const {checkMacroUpdate}=await import('../scripts/workflows.js');
 assert.equal(checkMacroUpdate({command:'hi()',flag:{lastCommand:'hi()',version:'0.3'}},{command:'hi()',version:'0.4'}).action,'update');
 assert.equal(checkMacroUpdate({command:'hi()',flag:{lastCommand:'hi()',version:'0.4'}},{command:'hi()',version:'0.4'}).action,'unchanged');
 assert.equal(checkMacroUpdate({command:'local()',flag:{lastCommand:'hi()',version:'0.3'}},{command:'next()',version:'0.4'}).action,'conflict');
});
