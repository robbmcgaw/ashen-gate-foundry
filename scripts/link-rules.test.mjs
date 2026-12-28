import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { exportsOf, linkProblems } from './link-rules.mjs';

const dir = path.resolve('/fx');
const files = {
  [path.join(dir, 'lib.mjs')]: 'export const a = 1;\nexport const g = [1, 2], h = { k: "x, y" },\n  i = `t,${1}`;\nexport async function b() {}\nexport class C {}\nconst d = 1, e = 2;\nexport { d, e as f };\nexport default function () {}\n// export const commented = 1;',
  [path.join(dir, 'all.mjs')]: "export * from './lib.mjs';",
};
const read = f => files[f] ?? null;
const problems = src => linkProblems(path.join(dir, 'main.mjs'), src, read);

test('collects the names a module exports', () => {
  assert.deepEqual([...exportsOf(files[path.join(dir, 'lib.mjs')])].sort(), ['C', 'a', 'b', 'd', 'default', 'f', 'g', 'h', 'i']);
  assert.equal(exportsOf(files[path.join(dir, 'all.mjs')]), null);
});

test('accepts imports that resolve, and ignores bare and absolute specifiers', () => {
  assert.deepEqual(problems("import def, { a, b as bee } from './lib.mjs';\nimport * as ns from './lib.mjs';\nimport { anything } from './all.mjs';\nimport './lib.mjs';\nexport { f } from './lib.mjs';\nconst m = await import('./lib.mjs');\nimport x from 'foundry';\nimport y from '/modules/x.js';"), []);
});

test('flags a missing file, a missing named export and a missing default', () => {
  assert.deepEqual(problems("import { a } from './gone.mjs';"), ["./gone.mjs does not resolve to a file"]);
  assert.deepEqual(problems("import { a, nope, f as g } from './lib.mjs';"), ['./lib.mjs has no export "nope"']);
  assert.deepEqual(problems("export { zzz } from './lib.mjs';\nconst m = await import('./gone.mjs');"), ['./lib.mjs has no export "zzz"', './gone.mjs does not resolve to a file']);
  files[path.join(dir, 'nodef.mjs')] = 'export const q = 1;';
  assert.deepEqual(problems("import q, { q as r } from './nodef.mjs';"), ['./nodef.mjs has no export "default"']);
});

test('ignores imports inside comments', () => {
  assert.deepEqual(problems("// import { a } from './gone.mjs';\n/* import './gone.mjs' */"), []);
});
