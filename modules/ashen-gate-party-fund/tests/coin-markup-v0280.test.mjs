// 0.28.0: each coin is one line: icon, full name, amount, no CP/SP/GP/PP abbreviation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {coinBoxHTML,coinStripHTML} from '../scripts/core.mjs';

test('one coin entry reads icon + full name + number, with no abbreviation, and names its icon',()=>{
 const box=coinBoxHTML('cp',124);
 assert.equal(box,'<div class="agpf-coin agpf-coin--cp" data-coin="cp" role="group" aria-label="Copper: 124"><span class="agpf-coin__icon" role="img" aria-label="Copper coin">C</span><span class="agpf-coin__label">Copper</span><strong class="agpf-coin__value">124</strong></div>');
 assert.doesNotMatch(box,/<abbr|>cp<|\bCP\b/);
 assert.match(coinBoxHTML('ep',2,{off:true,note:'electrum is off'}),/aria-label="Electrum: 2 \(electrum is off\)"/);
});

test('coin strip: copper, silver, gold, platinum; electrum only when on (or still held)',()=>{
 const off=coinStripHTML({cp:124,sp:5,ep:0,gp:12,pp:3},false);
 assert.deepEqual([...off.matchAll(/class="agpf-coin__label">([^<]+)</g)].map(m=>m[1]),['Copper','Silver','Gold','Platinum']);
 assert.doesNotMatch(off,/\b(CP|SP|EP|GP|PP|cp|sp|ep|gp|pp)</);
 const on=coinStripHTML({cp:0,sp:0,ep:0,gp:0,pp:0},true);
 assert.deepEqual([...on.matchAll(/class="agpf-coin__label">([^<]+)</g)].map(m=>m[1]),['Copper','Silver','Electrum','Gold','Platinum']);
 for(const n of ['Copper','Silver','Electrum','Gold','Platinum'])assert.match(on,new RegExp(`role="img" aria-label="${n} coin"`));
});

