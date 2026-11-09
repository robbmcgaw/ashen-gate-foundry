// Help text by role: players see only their own steps, the GM also gets shop building and setup. Pure text, no Foundry globals.
import test from 'node:test';
import assert from 'node:assert/strict';
import {helpHtml} from '../scripts/help.mjs';

const text = h => h.replace(/<[^>]+>/g, ' ');

test('player Help never mentions GM Setup or GM-only tools', () => {
  const h = text(helpHtml({gm: false}));
  assert.doesNotMatch(h, /GM Setup|GM:|Present…|Stop showing|Token HUD|Maintenance|Link merchant actors|Restock|GM notes|Hidden items|Import JSON/);
  for (const s of ['Buy…', 'Confirm purchase', 'Sell item', 'Look inside', 'Open shop']) assert.ok(h.includes(s), s);
});

test('GM Help keeps shop building, setup and how it works last', () => {
  const h = helpHtml({gm: true});
  for (const s of ['New shop', 'Present…', 'Stop showing', 'Link merchant actors…', 'Share…', 'GM Setup']) assert.ok(h.includes(s), s);
  assert.ok(h.lastIndexOf('<h3>') === h.indexOf('<h3>How it works</h3>'), 'How it works is the last section');
  assert.doesNotMatch(h, /\b\d+\.\d+\.\d+\b|\b(New|Beta|Alpha)\b(?! (shop|merchant list))/);
});
