// Help text by role: players see only their own steps, the GM also gets setup and GM-only tools. Pure text, no Foundry globals.
import test from 'node:test';
import assert from 'node:assert/strict';
import {helpHtml} from '../scripts/help.mjs';

const text = h => h.replace(/<[^>]+>/g, ' ');

test('player Help never mentions GM Setup or GM-only tools', () => {
  const h = text(helpHtml({gm: false}));
  assert.doesNotMatch(h, /GM Setup|GM:|Adjust purse|Award Gold|Create Stash|Clear Coin Log|Clear Item History|Copy from Utilities|Observer|Items sidebar/);
  for (const s of ['Deposit coins', 'Take coins', 'Confirm exchange', 'Add to stash…', 'Take into', 'Delete…']) assert.ok(h.includes(s), s);
});

test('GM Help keeps the GM tools, setup and how it works last', () => {
  const h = helpHtml({gm: true});
  for (const s of ['Adjust purse…', 'Award Gold…', 'Create Stash', 'Clear Coin Log…', 'GM Setup', 'Copy from Utilities…']) assert.ok(h.includes(s), s);
  assert.ok(h.lastIndexOf('<h3>') === h.indexOf('<h3>How it works</h3>'), 'How it works is the last section');
  assert.doesNotMatch(h, /\b\d+\.\d+\.\d+\b|\b(New|Beta|Alpha)\b/);
});
