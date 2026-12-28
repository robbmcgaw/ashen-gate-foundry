import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Reads every module stylesheet as text. A skin or module window that sets a touch size token on a stronger selector than the kit's
// (pointer: coarse) block would cancel the 44px minimum on a phone; this fails unless the touch block beats the rule.
const MODULES = new URL('../../modules/', import.meta.url);
const TOKENS = ['--ag-control-h', '--ag-control-h-sm', '--ag-icon-btn', '--ag-row-h'];
const KIT = path.join(MODULES.pathname.replace(/^\/(\w:)/, '$1'), 'ashen-gate-manager/styles/ag-ui.css');

function cssFiles(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, {withFileTypes: true})) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'tests') out.push(...cssFiles(p)); }
    else if (e.name.endsWith('.css')) out.push(p);
  }
  return out;
}

// Flat list of {selector, body, coarse}. Walks nested at-rules; coarse is true inside @media (pointer: coarse).
function rules(text, coarse = false, out = []) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  while (i < src.length) {
    const open = src.indexOf('{', i);
    if (open < 0) break;
    let depth = 1, j = open + 1;
    while (j < src.length && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
    const head = src.slice(i, open).trim().replace(/^[;}\s]+/, '');
    const body = src.slice(open + 1, j - 1);
    if (head.startsWith('@')) { if (/^@(media|container|supports|layer)/.test(head)) rules(body, coarse || /pointer:\s*coarse/.test(head), out); }
    else out.push({selector: head.replace(/\s+/g, ' '), body, coarse});
    i = j;
  }
  return out;
}
const setsToken = (body, t) => new RegExp(`(?:^|[;{\\s])${t}\\s*:`).test(body);
// html-level: the selector is only :root / html with attribute filters, so the kit's !important on :root beats it
const htmlLevel = sel => sel.split(',').every(s => /^(:root|html)(\[[^\]]*\]|:not\([^)]*\))*$/.test(s.trim()));

const files = cssFiles(MODULES.pathname.replace(/^\/(\w:)/, '$1'));
const kitRules = rules(fs.readFileSync(KIT, 'utf8'));
const touch = kitRules.filter(r => r.coarse);

test('the kit touch block marks each size token !important, so a skin on html[data-ag-skin] cannot cancel it', () => {
  assert.ok(touch.length, 'coarse rules found');
  for (const t of TOKENS) {
    const decl = touch.map(r => r.body.match(new RegExp(`${t}\\s*:([^;]*);`))).find(Boolean);
    assert.ok(decl, `${t} set in the touch block`);
    assert.match(decl[1], /!important\s*$/, `${t} is !important in the touch block`);
  }
});

test('the scanner finds the skins and the two module windows (guards against the test going blind)', () => {
  const setters = files.flatMap(f => rules(fs.readFileSync(f, 'utf8')).filter(r => !r.coarse && TOKENS.some(t => setsToken(r.body, t))).map(r => ({f, r})));
  const skins = setters.filter(({f}) => f.includes('skins'));
  assert.ok(skins.length >= 12, `skin rules found: ${skins.length}`);
  assert.ok(setters.some(({r}) => r.selector.includes('data-bsim-skin')), 'Battle Sim ledger rule');
  assert.ok(setters.some(({r}) => r.selector.includes('data-agch-density')), 'Character Hub density rule');
});

test('every stylesheet that sets a touch size token is beaten by the touch block on a coarse pointer', () => {
  const problems = [];
  for (const f of files) {
    if (f === KIT) continue;
    const rs = rules(fs.readFileSync(f, 'utf8'));
    for (const r of rs.filter(x => !x.coarse)) {
      for (const t of TOKENS.filter(t => setsToken(r.body, t))) {
        if (/!important/.test(r.body.match(new RegExp(`${t}\\s*:([^;}]*)`))[1])) continue;
        if (htmlLevel(r.selector)) continue; // beaten by the kit's !important on :root
        const repeated = rs.some(x => x.coarse && x.selector === r.selector && setsToken(x.body, t));
        if (!repeated) problems.push(`${path.basename(f)}: "${r.selector}" sets ${t} with no matching (pointer: coarse) rule`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test('a coarse override in a module window never goes below the 44px touch minimum', () => {
  for (const f of files) {
    if (f === KIT) continue;
    for (const r of rules(fs.readFileSync(f, 'utf8')).filter(x => x.coarse)) {
      for (const t of TOKENS.filter(t => setsToken(r.body, t))) {
        const v = r.body.match(new RegExp(`${t}\\s*:([^;}]*)`))[1];
        assert.match(v, /44px|48px/, `${path.basename(f)} ${r.selector} ${t}: ${v}`);
      }
    }
  }
});
