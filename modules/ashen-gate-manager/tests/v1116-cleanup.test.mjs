import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {compilePackage} from '../scripts/workflows.js';
import {validatePackage} from '../scripts/core.js';
const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('the downloadable template example is a valid ag-foundry-import/0.2 package', () => {
  const m = read('../scripts/main.js').match(/const sample=(\{manifest:\{schema_version:'([^']+)'[\s\S]*?\});\n    downloadJson\('ag-template-example/);
  assert.ok(m, 'template sample found');
  assert.equal(m[2], 'ag-foundry-import/0.2');
  assert.deepEqual(validatePackage(compilePackage(eval(`(${m[1]})`))), []);
});

test('the unused macro loader, its folder and the unreferenced samples are gone', () => {
  for (const p of ['../scripts/macros.js', '../macros', '../samples/demo-package-update.json', '../samples/template-package.json', '../samples/AG_Manager_FolderLinks_v0.6.0_Test.json'])
    assert.equal(fs.existsSync(new URL(p, import.meta.url)), false, p);
});

test('package.json carries no version of its own (module.json is the version)', () => {
  assert.equal('version' in JSON.parse(read('../package.json')), false);
});
