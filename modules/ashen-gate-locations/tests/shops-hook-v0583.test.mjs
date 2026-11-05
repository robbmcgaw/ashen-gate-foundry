/** 0.58.3: the Shops cards redraw when Merchants says a shop changed. Merchants fires `ashen-gate-merchants.shopsChanged` (Utilities 0.49.0 stopped
 *  firing its own). Mocked Foundry; this pins the registration in main.mjs, it does not run the live hook. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const main = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');

test('main.mjs registers the redraw on the Merchants hook and keeps the older Utilities hook', () => {
  const m = main.match(/for \(const hook of \[([^\]]*)\]\) Hooks\.on\(hook, refresh\);/);
  assert.ok(m, 'the shopsChanged hooks are registered with refresh');
  const hooks = [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
  assert.deepEqual(hooks, ['ashen-gate-merchants.shopsChanged', 'ashen-gate-utilities.shopsChanged']);
});
