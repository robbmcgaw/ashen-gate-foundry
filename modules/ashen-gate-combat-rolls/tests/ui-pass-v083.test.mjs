// 0.8.3 UI pass: window titles, card heading size and the tray's Clear finished state. Reads the source, so it needs no Foundry globals.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('each Combat Rolls window has its own title bar', () => {
  assert.match(read('../scripts/options.mjs'), /window: \{title: 'Combat Rolls Options'/);
  assert.match(read('../scripts/effects-tray.mjs'), /window: \{title: 'Combat Rolls Effects'/);
  assert.match(read('../scripts/action-history.mjs'), /title: 'Combat Rolls History'/);
  assert.match(read('../scripts/attack-panel.mjs'), /title: 'Combat Rolls'/);
});
test('the options and effects card titles use the kit heading size', () => {
  assert.match(read('../styles/combat-rolls.css'), /\.agcr-root \.ag-card > h2 \{[^}]*font-size:var\(--ag-head-lg\)/);
});
test('Clear finished is disabled while no row is finished', () => {
  const src = read('../scripts/effects-tray.mjs');
  assert.match(src, /button\('fx-clear', 'Clear finished', \{kind: 'ghost', disabled: !rows\.some\(r => r\.state !== 'pending'\)\}\)/);
});
test('player Help has no GM section; GM Help does', async () => {
  const {helpHtml} = await import('../scripts/help.mjs');
  const player = helpHtml(), gm = helpHtml({gm: true});
  assert.doesNotMatch(player, /<h3>GM<\/h3>|GM whisper for player rolls|Apply anyway|Show everyone/);
  assert.match(gm, /<h3>GM<\/h3>/); assert.match(gm, /GM whisper for player rolls/);
});
