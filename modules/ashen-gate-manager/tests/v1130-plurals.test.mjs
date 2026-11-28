import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {plural} from '../scripts/labels.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');

test('plural() prints the count with the right noun', () => {
  assert.equal(plural(1, 'record'), '1 record');
  assert.equal(plural(0, 'record'), '0 records');
  assert.equal(plural(2, 'Actor'), '2 Actors');
  assert.equal(plural(3, 'shop, service or merchant list', 'shops, services or merchant lists'), '3 shops, services or merchant lists');
});

test('no player-visible text uses "word(s)": counts are pluralised properly', () => {
  const files = fs.readdirSync(path.join(root, 'scripts')).filter(f => /\.m?js$/.test(f)).map(f => `scripts/${f}`).concat('templates/manager.hbs');
  const hits = [];
  for (const f of files) {
    read(f).split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      const code = line.replace(/\/\*.*?\*\//g, '');
      if (/[a-z]{3,}\((s|es)\)/.test(code.replace(/\b(Boolean|String|activeStale|folderChain|str)\(s\)/g, ''))) hits.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(hits.filter(h => !/^scripts\/(item-effects|sync)\.js:/.test(h)), []);
});

test('every count helper the template uses is registered at init', () => {
  const hbs = read('templates/manager.hbs');
  const main = read('scripts/main.js');
  for (const helper of new Set([...hbs.matchAll(/\{\{(agPlural|agNoun) /g)].map(m => m[1]))) {
    assert.match(main, new RegExp(`registerHelper\\?\\.\\('${helper}'`), helper);
  }
});
