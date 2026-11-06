// The Bank service is retired: nothing in Merchants' code, Help, styles or manifest offers it, and the services module is gone.
// Mocked Foundry globals are not needed: these tests read the shipped files and the pure Help text.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync, existsSync} from 'node:fs';
import {helpHtml} from '../scripts/help.mjs';

const root = new URL('../', import.meta.url);
test('no script, style or manifest mentions the Bank, and services.mjs is gone', () => {
  assert.equal(existsSync(new URL('scripts/services.mjs', root)), false);
  for (const f of readdirSync(new URL('scripts/', root))) assert.doesNotMatch(readFileSync(new URL(`scripts/${f}`, root), 'utf8'), /\bbank/i, f);
  for (const f of ['styles/merchants.css', 'module.json']) assert.doesNotMatch(readFileSync(new URL(f, root), 'utf8'), /\bbank/i, f);
});
test('Help offers shops and merchant lists only, for the GM and for players', () => {
  for (const gm of [true, false]) { const h = helpHtml({gm}); assert.doesNotMatch(h, /bank|service/i, `gm=${gm}`); }
});
