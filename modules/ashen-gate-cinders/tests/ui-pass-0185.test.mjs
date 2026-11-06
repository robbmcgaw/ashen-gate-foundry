// 0.18.5 UI pass: the button that opens the New Cinder dialog says so. Reads the template, so it needs no Foundry globals.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const hbs = fs.readFileSync(new URL('../templates/cinders.hbs', import.meta.url), 'utf8');
test('New Cinder… ends with an ellipsis (it opens a dialog)', () => {
  assert.match(hbs, /data-act="cinder-new"[^>]*><i class="fa-solid fa-plus" aria-hidden="true"><\/i> New Cinder…<\/button>/);
});
