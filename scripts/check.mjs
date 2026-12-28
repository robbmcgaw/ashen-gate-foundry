// Checks every module (or the ones named on the command line):
//   - module.json is valid and its manifest/download URLs match its id and version
//   - CHANGELOG.md starts with this version, and any hard-coded VERSION/BUILD_VERSION constant matches it
//   - a module stylesheet's relative url(...) files exist, and a font folder carries its OFL licence text
//   - every runtime script parses, and its relative imports resolve to a file that exports each named import (scripts/link-rules.mjs)
//   - styles/ag-ui.css is listed first and identical in every module; shared helpers (ag-launchers.mjs,
//     ag-dialogs.mjs, ag-html.mjs, ag-item-drop.mjs) are identical wherever they ship; so are the shared pure rules
//     (ag-rules-conditions/contracts/multiattack.mjs and tests/ag-rules.test.mjs), which must also mention no Foundry global
//   - the UI drift lint (scripts/ui-lint.mjs): every rule at zero, except the STRICT_EXCEPTIONS it lists
//   - the module's automated tests pass
//   - the shared kit helper tests (scripts/kit-tests, mocked DOM) pass
//   - (full run only) the playtest data pack loads, ids are unique and references resolve
//   - a module that declares flags.ashen-gate.appearance.ownLook documents it (scripts/appearance-rules.mjs)
//   - the suite is pre-release: every module version is 0.x; no module.json relationship asks for an Ashen Gate module
//     at 1.x or above; no runtime script compares a Locations version (partners feature-detect its API instead)
// Usage: node scripts/check.mjs [module-id ...]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { runUiLint } from './ui-lint.mjs';
import { locationsVersionCompare, relationshipProblems } from './version-rules.mjs';
import { ownLookProblems } from './appearance-rules.mjs';
import { linkProblems } from './link-rules.mjs';

const RAW_URL = 'https://raw.githubusercontent.com/robbmcgaw/ashen-gate-foundry';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const modulesDir = path.join(root, 'modules');
const wanted = process.argv.slice(2);
const ids = fs.readdirSync(modulesDir).filter(id => !wanted.length || wanted.includes(id)).sort();

const failures = [];
const fail = (id, msg) => failures.push(`${id}: ${msg}`);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

for (const id of ids) {
  const dir = path.join(modulesDir, id);
  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(dir, 'module.json'), 'utf8'));
  } catch (err) {
    fail(id, `module.json unreadable: ${err.message}`);
    continue;
  }
  const v = manifest.version;
  if (manifest.id !== id) fail(id, `module.json id "${manifest.id}" does not match folder name`);
  if (!/^\d+\.\d+\.\d+$/.test(v ?? '')) fail(id, `version "${v}" is not x.y.z`);
  // Pre-release suite: 0.x only. Locations was renumbered 1.18.0 -> 0.18.0; Release publishes any untagged version, so a
  // lower number is fine there (Forge just won't offer it as an update: reinstall from the manifest URL).
  if (!/^0\./.test(v ?? '')) fail(id, `version "${v}" must stay 0.x (the suite is pre-release; see CLAUDE.md Versioning)`);
  // Foundry enforces relationships: a 1.x minimum on another Ashen Gate module would stop this one enabling beside it.
  for (const problem of relationshipProblems(manifest)) fail(id, problem);
  // A module that declares an optional look of its own (flags.ashen-gate.appearance.ownLook) must document it in its README.
  {
    let readme = '';
    try { readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8'); } catch { /* reported by ownLookProblems when a look is declared */ }
    for (const problem of ownLookProblems(manifest, readme)) fail(id, problem);
  }
  const expected = {
    manifest: `${RAW_URL}/main/modules/${id}/module.json`,
    download: `${RAW_URL}/releases/${id}-v${v}/${id}.zip`,
  };
  for (const [key, url] of Object.entries(expected)) {
    if (manifest[key] !== url) fail(id, `${key} should be ${url}`);
  }
  if ((manifest.styles ?? [])[0] !== 'styles/ag-ui.css') fail(id, 'module.json styles must list styles/ag-ui.css first (shared UI kit)');
  const kitVersion = fs.existsSync(path.join(dir, 'styles/ag-ui.css')) ? fs.readFileSync(path.join(dir, 'styles/ag-ui.css'), 'utf8').match(/^\/\* ag-ui kit (\S+) \*\//)?.[1] : null;
  if (!kitVersion) fail(id, 'styles/ag-ui.css must start with its "/* ag-ui kit x.y.z */" line');
  for (const file of [...(manifest.esmodules ?? []), ...(manifest.styles ?? [])]) {
    if (!fs.existsSync(path.join(dir, file))) fail(id, `module.json lists missing file ${file}`);
  }

  // A module stylesheet that loads a file (a font) points at one that ships; fonts ship with their licence text beside them.
  for (const file of manifest.styles ?? []) {
    const css = path.join(dir, file);
    if (!fs.existsSync(css)) continue;
    for (const [, ref] of fs.readFileSync(css, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/url\(\s*["']?(?!data:|https?:|\/)([^"')\s]+)["']?\s*\)/g)) {
      const target = path.join(path.dirname(css), ref.split(/[?#]/)[0]);
      if (!fs.existsSync(target)) fail(id, `${file} refers to ${ref}, which is not in the module`);
      else if (/\.woff2?$/.test(target) && !fs.readdirSync(path.dirname(target)).some(n => /^OFL.*\.txt$/i.test(n))) fail(id, `${path.relative(dir, path.dirname(target))} ships a font without its OFL licence text`);
    }
  }

  // The release notes are the top CHANGELOG section, so it must describe this version.
  const changelog = path.join(dir, 'CHANGELOG.md');
  const top = fs.existsSync(changelog) ? fs.readFileSync(changelog, 'utf8').match(/^## +(\S+)/m)?.[1] : null;
  if (top !== v) fail(id, `CHANGELOG.md must start with a "## ${v}" section (found ${top ? `"## ${top}"` : 'none'})`);

  // Legacy macros are Foundry macro bodies (top-level return/await), not modules, so skip them.
  const runtime = walk(dir).filter(f => /\.(m?js)$/.test(f) && !f.includes(`${path.sep}macros${path.sep}`));
  for (const file of runtime) {
    const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (r.status !== 0) fail(id, `syntax error in ${path.relative(dir, file)}\n${r.stderr}`);
  }

  // Every relative import resolves to a file and every named import is an export of it (else Foundry fails to load the module).
  for (const file of runtime) for (const problem of linkProblems(file, fs.readFileSync(file, 'utf8'))) fail(id, `${path.relative(dir, file)}: ${problem}`);

  // A hard-coded VERSION / BUILD_VERSION constant (shown in headers and logs) must match module.json.
  for (const file of runtime.filter(f => !/[\\/](tests?|vendor)[\\/]/.test(f))) {
    for (const [, name, found] of fs.readFileSync(file, 'utf8').matchAll(/\bconst\s+((?:BUILD_)?VERSION)\s*=\s*['"](\d+\.\d+\.\d+)['"]/g)) {
      if (found !== v) fail(id, `${path.relative(dir, file)}: ${name} is '${found}' but module.json says ${v}`);
    }
  }

  // Locations went from 1.18.0 to 0.18.0, so a numeric compare against it is wrong now: feature-detect its API.
  for (const file of runtime.filter(f => !/[\\/](tests?|vendor)[\\/]/.test(f))) {
    fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
      if (locationsVersionCompare(line)) fail(id, `${path.relative(dir, file)}:${i + 1} compares a Locations version; detect the API function instead:\n    ${line.trim()}`);
    });
  }

  const testDir = ['tests', 'test'].map(d => path.join(dir, d)).find(d => fs.existsSync(d));
  const testFiles = testDir ? fs.readdirSync(testDir).filter(f => /\.test\.m?js$/.test(f)).map(f => path.join(testDir, f)) : [];
  if (testFiles.length) {
    const r = spawnSync(process.execPath, ['--test', ...testFiles], { cwd: dir, encoding: 'utf8' });
    const summary = (r.stdout.match(/^# (pass|fail) \d+$/gm) ?? []).join(', ');
    console.log(`${id} ${v} (kit ${kitVersion}): ${summary}`);
    if (r.status !== 0) fail(id, `tests failed\n${r.stdout.split('\n').filter(l => /^not ok/.test(l)).join('\n')}`);
  } else {
    console.log(`${id} ${v} (kit ${kitVersion}): no automated tests`);
  }
}

// Shared kit helpers (ag-html.mjs, ag-dialogs.mjs; kit 2.2) against a mocked DOM. Every module carries the kit, so always run.
{
  const kitTests = fs.readdirSync(path.join(root, 'scripts/kit-tests')).filter(f => f.endsWith('.test.mjs')).map(f => path.join(root, 'scripts/kit-tests', f));
  const k = spawnSync(process.execPath, ['--test', ...kitTests], { cwd: root, encoding: 'utf8' });
  console.log(`kit helpers: ${(k.stdout.match(/^# (pass|fail) \d+$/gm) ?? []).join(', ')}`);
  if (k.status !== 0) fail('kit-tests', `tests failed\n${k.stdout.split('\n').filter(x => /^not ok/.test(x)).join('\n')}`);
}

// The synthetic playtest data (scripts/build-test-pack.mjs -> test-fixtures/playtest) loads in every module that reads it.
if (!wanted.length) {
  const r = spawnSync(process.execPath, ['--test', path.join(root, 'scripts/playtest-pack.test.mjs')], { cwd: root, encoding: 'utf8' });
  console.log(`playtest data: ${(r.stdout.match(/^# (pass|fail) \d+$/gm) ?? []).join(', ')}`);
  if (r.status !== 0) fail('playtest-pack', `tests failed\n${r.stdout.split('\n').filter(l => /^not ok/.test(l)).join('\n')}`);
  // scripts/validate-content.mjs (authored content through the real validators) keeps working.
  const c = spawnSync(process.execPath, ['--test', path.join(root, 'scripts/validate-content.test.mjs')], { cwd: root, encoding: 'utf8' });
  console.log(`content validator: ${(c.stdout.match(/^# (pass|fail) \d+$/gm) ?? []).join(', ')}`);
  if (c.status !== 0) fail('validate-content', `tests failed\n${c.stdout.split('\n').filter(l => /^not ok/.test(l)).join('\n')}`);
  const vr = spawnSync(process.execPath, ['--test', path.join(root, 'scripts/version-rules.test.mjs')], { cwd: root, encoding: 'utf8' });
  console.log(`version rules: ${(vr.stdout.match(/^# (pass|fail) \d+$/gm) ?? []).join(', ')}`);
  if (vr.status !== 0) fail('version-rules', `tests failed\n${vr.stdout.split('\n').filter(x => /^not ok/.test(x)).join('\n')}`);
  const ar = spawnSync(process.execPath, ['--test', path.join(root, 'scripts/appearance-rules.test.mjs')], { cwd: root, encoding: 'utf8' });
  console.log(`appearance rules: ${(ar.stdout.match(/^# (pass|fail) \d+$/gm) ?? []).join(', ')}`);
  if (ar.status !== 0) fail('appearance-rules', `tests failed\n${ar.stdout.split('\n').filter(x => /^not ok/.test(x)).join('\n')}`);
  const lr = spawnSync(process.execPath, ['--test', path.join(root, 'scripts/link-rules.test.mjs')], { cwd: root, encoding: 'utf8' });
  console.log(`link rules: ${(lr.stdout.match(/^# (pass|fail) \d+$/gm) ?? []).join(', ')}`);
  if (lr.status !== 0) fail('link-rules', `tests failed\n${lr.stdout.split('\n').filter(x => /^not ok/.test(x)).join('\n')}`);
  const l = spawnSync(process.execPath, ['--test', path.join(root, 'scripts/ui-lint.test.mjs')], { cwd: root, encoding: 'utf8' });
  console.log(`ui lint rules: ${(l.stdout.match(/^# (pass|fail) \d+$/gm) ?? []).join(', ')}`);
  if (l.status !== 0) fail('ui-lint', `tests failed\n${l.stdout.split('\n').filter(x => /^not ok/.test(x)).join('\n')}`);
}

// Shared files are copied into modules and must not drift: the Actors launcher helper
// (player-facing modules), the UI kit stylesheet (every module), the dialog helper, the HTML helper and the
// item-drop helper (modules that accept item drops) and the folder helper (modules that create world documents).
for (const shared of ['ag-launchers.mjs', 'ag-ui.css', 'ag-dialogs.mjs', 'ag-html.mjs', 'ag-item-drop.mjs', 'ag-folders.mjs', 'ag-test-players.mjs', 'ag-dock-register.mjs',
  'ag-rules-conditions.mjs', 'ag-rules-contracts.mjs', 'ag-rules-multiattack.mjs', 'ag-rules.test.mjs']) {
  const copies = fs.readdirSync(modulesDir).sort()
    .flatMap(id => walk(path.join(modulesDir, id)).filter(f => path.basename(f) === shared));
  if (new Set(copies.map(f => fs.readFileSync(f, 'utf8'))).size > 1) {
    fail(shared, `copies differ; keep them identical:\n  ${copies.map(f => path.relative(root, f)).join('\n  ')}`);
  }
}

// A module that carries the shared rules carries all of them (Battle Sim and Combat Rolls today), so a half copy cannot slip in.
for (const id of ids) {
  const scripts = path.join(modulesDir, id, 'scripts'), tests = path.join(modulesDir, id, 'tests');
  const have = [['ag-rules-conditions.mjs', scripts], ['ag-rules-contracts.mjs', scripts], ['ag-rules-multiattack.mjs', scripts], ['ag-rules.test.mjs', tests]].filter(([f, d]) => fs.existsSync(path.join(d, f))).map(([f]) => f);
  if (have.length && have.length < 4) fail(id, `carries only ${have.join(', ')} of the shared rules files; ship all of ag-rules-conditions/contracts/multiattack.mjs and tests/ag-rules.test.mjs`);
}

// Purity: the shared rules files (ag-rules-*.mjs) hold pure logic only. They must not mention a Foundry global; the
// Foundry side stays in each module's own glue.
const FOUNDRY_GLOBALS = [/\bgame\./, /\bcanvas\b/, /\bHooks\b/, /\bfoundry\./, /\bglobalThis\b/, /\bui\./];
for (const id of ids) {
  const scripts = path.join(modulesDir, id, 'scripts');
  if (!fs.existsSync(scripts)) continue;
  for (const f of fs.readdirSync(scripts).filter(n => /^ag-rules-.*\.mjs$/.test(n))) {
    fs.readFileSync(path.join(scripts, f), 'utf8').split('\n').forEach((line, i) => {
      const hit = FOUNDRY_GLOBALS.find(re => re.test(line));
      if (hit) fail(`${id}/${f}`, `line ${i + 1} mentions a Foundry global (${hit.source}); shared rules files must stay pure`);
    });
  }
}

// UI drift lint (every rule strict; per-module exceptions in scripts/ui-lint.mjs).
const lint = await runUiLint(wanted);
for (const note of lint.notes) console.log(`ui lint note: ${note}`);
for (const problem of lint.failures) fail('ui-lint', problem);
console.log(`ui lint: ${lint.failures.length ? `${lint.failures.length} problem(s)` : 'ok'}`);

if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log('\nAll checks passed.');
