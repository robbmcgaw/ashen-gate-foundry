/**
 * 0.79.2: the Hub and NPC sheets are ActorSheetV2 forms drawn with innerHTML, so a <form> in any view's markup is dropped
 * by the browser (and its CSS never applies). Views use <div role="group"> instead. Static check over every script.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const dir = new URL('../scripts/', import.meta.url);
const code = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('no script writes a <form> element into its markup', () => {
  const found = [];
  for (const f of readdirSync(dir).filter(n => /\.m?js$/.test(n))) {
    if (/<form[\s>]/i.test(code(readFileSync(new URL(f, dir), 'utf8')))) found.push(f);
  }
  assert.deepEqual(found, []);
});
