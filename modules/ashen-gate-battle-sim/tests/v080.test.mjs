// Battle Sim 0.8.0: the Battle Ledger look. Mocked, logic only: these tests prove when the attribute is set, what the CSS file
// contains and that the new markup carries words with every icon; they do not prove how the look renders in Foundry.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {decideSkin, skinStatusText, registerSkinSetting, readUseDefault, readManagerSkin, applySkinAttribute, watchManagerSkin, SKIN, USE_DEFAULT_SETTING, MANAGER_DEFAULT_SKIN} from '../scripts/skin.mjs';
import {windowHtml, scoreHtml, sideScores, objectiveRows, verdictHtml, ledgersHtml, matchMvp, combatantsListHtml, setupHtml} from '../scripts/view.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';
import {MODULE_ID, VERSION} from '../scripts/constants.mjs';
import {creature, fakeWorld, setupFor} from './fake-world.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {buildReport} from '../scripts/report.mjs';

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
const {BattleSimApp} = await import('../scripts/app.mjs');

const css = fs.readFileSync(fileURLToPath(new URL('../styles/battle-sim-skin.css', import.meta.url)), 'utf8');
const SCOPE = '.bsim-app[data-bsim-skin="ledger"]';

/* ---------- 1. When the attribute is set: four combinations, plus Manager's own skins ---------- */
test('the skin shows only when Manager is absent or on its default skin AND the setting is off', () => {
  const cases = [
    {managerSkin: '', useDefault: false, skin: SKIN, reason: 'on'},
    {managerSkin: MANAGER_DEFAULT_SKIN, useDefault: false, skin: SKIN, reason: 'on'},
    {managerSkin: '', useDefault: true, skin: null, reason: 'setting'},
    {managerSkin: MANAGER_DEFAULT_SKIN, useDefault: true, skin: null, reason: 'setting'}
  ];
  for (const c of cases) assert.deepEqual(decideSkin(c), {skin: c.skin, reason: c.reason}, JSON.stringify(c));
  for (const m of ['ag-stone-tablet', 'ag-daylight', 'ag-high-contrast', 'anything-else']) {
    assert.deepEqual(decideSkin({managerSkin: m, useDefault: false}), {skin: null, reason: 'manager'}, 'the skin yields to Manager\'s own skin');
    assert.deepEqual(decideSkin({managerSkin: m, useDefault: true}), {skin: null, reason: 'manager'});
  }
  assert.deepEqual(decideSkin(), {skin: SKIN, reason: 'on'}, 'no input at all: the look is on');
});

function appWith({managerSkin, useDefault, settings = true}) {
  const doc = {documentElement: {dataset: managerSkin === undefined ? {} : {agSkin: managerSkin}}};
  const game = {user: {isGM: true, id: 'u'}, scenes: [], combats: [], users: [], modules: {get: () => null}, settings: settings ? {get: (ns, k) => (ns === MODULE_ID && k === USE_DEFAULT_SETTING ? useDefault : undefined), set: async (ns, k, v) => { useDefault = v; }, register() {}} : undefined};
  const app = new BattleSimApp({}, {env: {game, canvas: {scene: null}, document: doc}, api: () => ({lastRun: () => null, readSetup: () => ({})})});
  app.element = {dataset: {}};
  return {app, doc, get useDefault() { return useDefault; }};
}
test('the window sets and removes data-bsim-skin by those rules', async () => {
  const on = appWith({managerSkin: undefined, useDefault: false}); on.app.applySkin();
  assert.equal(on.app.element.dataset.bsimSkin, 'ledger');
  const dflt = appWith({managerSkin: 'ag-default', useDefault: false}); dflt.app.applySkin();
  assert.equal(dflt.app.element.dataset.bsimSkin, 'ledger');
  const off = appWith({managerSkin: undefined, useDefault: true}); off.app.element.dataset.bsimSkin = 'ledger'; off.app.applySkin();
  assert.equal('bsimSkin' in off.app.element.dataset, false, 'the attribute is removed, not left empty');
  const other = appWith({managerSkin: 'ag-iron-ember', useDefault: false}); other.app.applySkin();
  assert.equal('bsimSkin' in other.app.element.dataset, false);
  // Checking the box applies now and is kept by the client setting.
  const w = appWith({managerSkin: 'ag-default', useDefault: false}); w.app.redraw = async () => {}; w.app.applySkin();
  await w.app.setUseDefault(true);
  assert.equal(w.useDefault, true); assert.equal('bsimSkin' in w.app.element.dataset, false);
  await w.app.setUseDefault(false);
  assert.equal(w.app.element.dataset.bsimSkin, 'ledger');
  // Nothing breaks without a settings store or a document.
  const bare = appWith({managerSkin: undefined, useDefault: false, settings: false}); bare.app.applySkin();
  assert.equal(bare.app.element.dataset.bsimSkin, 'ledger', 'an unreadable setting counts as off');
  assert.doesNotThrow(() => applySkinAttribute(null, {skin: SKIN}));
  assert.equal(readManagerSkin(undefined), '');
});
test('a change of Manager\'s skin re-evaluates the look (the attribute is the contract; no Manager needed)', () => {
  const doc = {documentElement: {dataset: {agSkin: 'ag-default'}}};
  let fire, stopped = false;
  class FakeObserver { constructor(cb) { fire = cb; } observe(el, opts) { this.opts = opts; assert.deepEqual(opts, {attributes: true, attributeFilter: ['data-ag-skin']}); } disconnect() { stopped = true; } }
  const seen = [];
  const stop = watchManagerSkin(doc, v => seen.push(v), FakeObserver);
  fire(); assert.deepEqual(seen, [], 'no change, no call');
  doc.documentElement.dataset.agSkin = 'ag-stone-tablet'; fire();
  doc.documentElement.dataset.agSkin = 'ag-stone-tablet'; fire();
  delete doc.documentElement.dataset.agSkin; fire();
  assert.deepEqual(seen, ['ag-stone-tablet', '']);
  stop(); assert.equal(stopped, true);
  assert.equal(typeof watchManagerSkin(null, () => {}), 'function', 'without a DOM it does nothing');
});

/* ---------- 2. The setting ---------- */
test('the setting is per client and defaults to off, so the Battle Ledger look shows', () => {
  const reg = [];
  registerSkinSetting({settings: {register: (ns, k, o) => reg.push([ns, k, o])}});
  assert.equal(reg.length, 1);
  const [ns, key, o] = reg[0];
  assert.equal(ns, 'ashen-gate-battle-sim'); assert.equal(key, 'useDefaultLook');
  assert.equal(o.scope, 'client'); assert.equal(o.type, Boolean); assert.equal(o.default, false); assert.equal(o.name, 'Use the default look');
  assert.equal(readUseDefault({settings: {get: () => { throw new Error('unregistered'); }}}), false);
  assert.equal(VERSION, '0.8.0');
});

/* ---------- 3. The stylesheet ---------- */
/** Splits a selector list at the commas that are not inside parentheses. */
function splitTop(sel) { const out = []; let d = 0, cur = ''; for (const ch of sel) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; }
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, '');
/** Selector lists of every style rule, including the ones inside @media and @container; at-rule heads are skipped. */
function ruleSelectors(text) {
  const out = []; const src = stripComments(text); let i = 0, head = '';
  const stack = [];
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') {
      const h = head.trim(); head = '';
      if (h.startsWith('@')) { stack.push(h.startsWith('@font-face') ? 'rule' : 'at'); if (/^@keyframes/.test(h)) out.push({bad: h}); } else { stack.push('rule'); out.push({selector: h}); }
    } else if (ch === '}') { stack.pop(); head = ''; }
    else if (ch === ';' && stack.at(-1) === 'rule') { /* declaration */ }
    else if (stack.at(-1) !== 'rule') head += ch;
  }
  return out;
}
test('every rule in the skin file starts with the scope attribute selector', () => {
  const rules = ruleSelectors(css);
  assert.ok(rules.length > 100, `parsed ${rules.length} rules`);
  assert.deepEqual(rules.filter(r => r.bad), [], 'no @keyframes');
  for (const {selector} of rules) {
    for (const one of splitTop(selector)) assert.ok(one.trim().startsWith(SCOPE), `not scoped: ${one.trim().slice(0, 100)}`);
  }
});
test('the skin file writes colour only in --bsim-* token declarations, and loads nothing', () => {
  const body = stripComments(css);
  const decls = [...body.matchAll(/(?:^|[{;])\s*([a-z-]+)\s*:\s*((?:[^;{}"']|"[^"]*"|'[^']*')+)/gim)];
  let tokenLines = 0;
  for (const [, prop, value] of decls) {
    const colour = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(/i.test(value) || /^\s*(?:white|black|red|green|blue|gray|grey|orange|yellow|purple|brown|silver|gold)\s*$/i.test(value);
    if (colour) { assert.ok(prop.startsWith('--bsim-'), `${prop}: ${value.slice(0, 60)}`); tokenLines++; }
  }
  assert.ok(tokenLines > 60, 'the tokens exist');
  assert.doesNotMatch(body, /url\((?!["']?(?:data:image\/svg|fonts\/[\w.-]+\.woff2["']?\)))/, 'nothing external is loaded: data: SVG masks and the module\'s own fonts only');
  assert.doesNotMatch(body, /@import/);
  assert.doesNotMatch(body, /animation\s*:|@keyframes/, 'no decorative animation at all; the width transition is inside prefers-reduced-motion: no-preference');
  assert.match(css, /prefers-reduced-motion: no-preference\)\{\s*\.bsim-app\[data-bsim-skin="ledger"\] \.bsim-tile__bar>i/);
});
test('tokens are defined only under the attribute, and light and dark define the same names', () => {
  const blocks = [...css.matchAll(/(^|\n)((?:@media[^{]*\{\s*)?\.bsim-app\[data-bsim-skin="ledger"\][^{]*)\{([^}]*)\}/g)];
  const names = body => new Set([...body.matchAll(/(--bsim-(?!m-)[a-z0-9-]+)\s*:/g)].map(m => m[1]));
  const color = new Set([...css.matchAll(/--bsim-([a-z0-9-]+):#/g)].map(m => `--bsim-${m[1]}`));
  const dark = blocks.filter(b => /theme-dark|:not\(\.theme-light\)/.test(b[2])).map(b => names(b[3]));
  assert.equal(dark.length, 2, 'a .theme-dark block and a prefers-color-scheme fallback');
  for (const d of dark) for (const n of color) assert.ok(d.has(n) || n === '--bsim-r', `dark is missing ${n}`);
  assert.doesNotMatch(stripComments(css).split(SCOPE)[0], /--bsim-/, 'no token before the first scoped rule');
});

/* WCAG contrast of the token pairs, light and dark. */
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = c => { const [r, g, b] = c.map(v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(hex(a)), lum(hex(b))].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const mix = (a, b, p) => '#' + hex(a).map((v, i) => Math.round((v * p + hex(b)[i] * (1 - p)) * 255).toString(16).padStart(2, '0')).join('');
function tokenSet(which) {
  const blocks = [...css.matchAll(/\{\s*((?:\s*--bsim-[a-z0-9-]+:[^;]+;)+)\s*\}/g)].map(m => m[1]);
  const pick = txt => Object.fromEntries([...txt.matchAll(/--bsim-([a-z0-9-]+):(#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));
  const light = pick(css.match(new RegExp(`${SCOPE.replace(/[[\]".-]/g, '\\$&')}\\{\\n([\\s\\S]*?)--bsim-m-`))[1]);
  const dk = pick(css.match(/\.theme-dark\{\n([\s\S]*?)\}/)[1]);
  return which === 'dark' ? dk : light;
}
for (const which of ['light', 'dark']) {
  test(`${which}: body text reaches 4.5:1 and borders and focus reach 3:1`, () => {
    const t = tokenSet(which);
    assert.ok(t.bg && t.panel && t.a, 'tokens parsed');
    const text = [['text', 'bg'], ['text', 'panel'], ['text', 'panel2'], ['muted', 'bg'], ['muted', 'panel'], ['muted', 'panel2'], ['accent-ink', 'panel'], ['accent-ink', 'bg'], ['accent-on', 'accent'], ['strong-on', 'strong'],
      ...['ok', 'warn', 'bad'].flatMap(k => [[`${k}-ink`, 'panel'], [`${k}-ink`, 'panel2'], [`${k}-ink`, 'bg']]),
      ...['a', 'b', 'c', 'd'].flatMap(k => [[`${k}-on`, k], [`${k}-ink`, 'panel'], [`${k}-ink`, 'panel2'], [`${k}-ink`, 'bg']])];
    for (const [fg, bg] of text) assert.ok(ratio(t[fg], t[bg]) >= 4.5, `${which} ${fg} on ${bg}: ${ratio(t[fg], t[bg]).toFixed(2)}`);
    // Tinted fills: the side ink on its banner tint (13%), the active row (12% accent) and the soft kit fills (16%).
    for (const k of ['a', 'b', 'c', 'd']) assert.ok(ratio(t[`${k}-ink`], mix(t[k], t.panel, .13)) >= 4.5, `${which} ${k}-ink on its banner`);
    assert.ok(ratio(t.text, mix(t.accent, t.panel, .12)) >= 4.5 && ratio(t.muted, mix(t.accent, t.panel, .12)) >= 4.5, 'active row');
    for (const k of ['ok', 'warn', 'bad']) assert.ok(ratio(t[`${k}-ink`], mix(t[k], t.panel, .16)) >= 4.5, `${which} ${k}-ink on its soft fill`);
    for (const [fg, bg] of [['line', 'bg'], ['line', 'panel'], ['line', 'panel2'], ['focus', 'bg'], ['focus', 'panel']]) assert.ok(ratio(t[fg], t[bg]) >= 3, `${which} ${fg} on ${bg}: ${ratio(t[fg], t[bg]).toFixed(2)}`);
    for (const k of ['a', 'b', 'c', 'd']) assert.ok(ratio(t[k], t.panel) >= 3 || k === 'd', `${which} side ${k} edge on panel`);
  });
}

/* ---------- 4. Markup: words with every glyph, the default look still there ---------- */
async function finishedFight() {
  const a = creature('a1', '[TEST] Bran', 'a', {i: 0, j: 0}, {hp: 20, maxHp: 20}), b = creature('b1', '[TEST] Goblin', 'b', {i: 0, j: 4}, {hp: 6, maxHp: 6});
  const {events} = await createEngine({world: fakeWorld([a, b], {rolls: Array(20).fill(15)}), setup: setupFor(), speed: () => 'instant'}).run();
  return {events, report: buildReport(events)};
}
const ctx = (over = {}) => ({version: VERSION, tab: 'run', subtab: 'scene', speed: 'watch', draft: normalizeSetup({}, []), tokens: [], counts: {}, dirty: false, running: false, selectedToken: null,
  run: {status: 'idle', round: 0, events: []}, report: null, scene: {id: 'S', name: '[TEST] Arena', sim: {kind: 'copy'}}, simScenes: [], blocked: '', runBlocked: '', combatants: [], skin: {skin: SKIN, reason: 'on'}, ...over});

test('Run: round shield, a tile per side with standing, damage and team HP, and an objective row with an icon and a word', () => {
  const draft = normalizeSetup({sides: [{key: 'a', name: 'Party'}, {key: 'b', name: 'Raiders', objective: {kind: 'holdout', rounds: 3}}]}, []);
  const combatants = [{id: 'x1', name: '[TEST] Vael', side: 'a', hp: 20, maxHp: 30, state: 'up'}, {id: 'x2', name: '[TEST] Mirren', side: 'a', hp: 0, maxHp: 10, state: 'down'}, {id: 'y1', name: '[TEST] Brute', side: 'b', hp: 0, maxHp: 40, state: 'dead'}];
  const stats = new Map([['x1', {dealt: 12, taken: 4, kills: 1}], ['x2', {dealt: 3, taken: 10, kills: 0}]]);
  const events = [{kind: 'objective', phase: 'start', side: 'b', sideName: 'Raiders', text: 'Hold out for 3 rounds.'}, {kind: 'objective', phase: 'round', round: 2, side: 'b', sideName: 'Raiders', text: 'Round 2 of 3, 0 standing.'}];
  const html = scoreHtml({draft, run: {status: 'running', round: 2, events}, combatants, stats});
  assert.match(html, /aria-label="Round 2 of 30"/); assert.match(html, />02<small> \/ 30</);
  assert.match(html, /1 of 2 standing · 15 damage/); assert.match(html, /Team HP 20\/40/); assert.match(html, /0 of 1 standing · 0 damage/);
  assert.match(html, /bsim-tile bsim-side--b is-out/, 'a side with nobody standing is marked, with its text');
  assert.match(html, /data-crest="shield"/); assert.match(html, /data-crest="sword"/);
  assert.match(html, /Raiders<\/b><span>Hold out\. Round 2 of 3, 0 standing\./);
  assert.match(html, /<span class="bsim-obj__state is-prog"><span class="bsim-ic" data-ic="prog" aria-hidden="true"><\/span>In progress<\/span>/);
  assert.doesNotMatch(html, /Party<\/b>/, 'the default objective is not listed');
  const done = objectiveRows({sides: draft.sides, events: [...events, {kind: 'end', objective: {side: 'b', kind: 'holdout', result: 'lost'}}], finished: true});
  assert.deepEqual(done.map(o => [o.state, o.word]), [['failed', 'Failed']]);
  assert.deepEqual(objectiveRows({sides: draft.sides, events: [{kind: 'end', objective: {side: 'a', kind: 'protect', result: 'won'}}], finished: true}).map(o => o.word), ['Not achieved']);
  assert.equal(sideScores({sides: [{key: 'a', name: 'A'}], combatants: []})[0].max, 0);
  const win = windowHtml(ctx({draft, combatants, run: {status: 'running', round: 2, events}, running: true, stats}));
  assert.match(win, /<div class="bsim-score bsim-skin-only" data-score>/);
  assert.match(win, /Nothing has run yet|bsim-log/, 'the default look is still drawn');
  assert.match(win, /AC -/, 'the Combatants panel still has its AC line');
});

test('Combatants: every status keeps its word and gains an icon; stats and a round medallion are skin-only', () => {
  const sides = [{key: 'a', name: 'Party'}];
  const list = [{id: 'x1', name: '[TEST] Vael', side: 'a', img: '', hp: 5, maxHp: 20, state: 'up', statuses: []}, {id: 'x2', name: '[TEST] Mirren', side: 'a', hp: 0, maxHp: 10, state: 'dead', statuses: []}];
  const html = combatantsListHtml({list, sides, activeId: 'x1', stats: new Map([['x1', {dealt: 9, taken: 2, kills: 1}]])});
  assert.match(html, /data-ic="act" aria-hidden="true"><\/span>Acting/); assert.match(html, /data-ic="dead" aria-hidden="true"><\/span>Dead/);
  assert.match(html, /bsim-thumb" aria-hidden="true"><span class="bsim-skin-only">VA<\/span>/, 'initials come from the name without its [TEST] tag');
  assert.match(html, /<span class="bsim-stat__v">9<\/span><span class="bsim-stat__k">Dmg<\/span>/);
  assert.match(html, /Bloodied|Critical/); assert.match(html, /5\/20/); assert.match(html, /bsim-combatant is-out/);
  assert.doesNotMatch(combatantsListHtml({list, sides}), /bsim-cstats/, 'no stats when none are given');
});

test('Results: verdict with Match MVP (damage only), banners winner first, a stat table with every column, words with every glyph', async () => {
  const {report} = await finishedFight();
  const mvp = matchMvp(report);
  const most = report.sides.flatMap(s => s.creatures).sort((p, q) => q.dealt - p.dealt || q.kills - p.kills)[0];
  assert.equal(mvp.id, most.id); assert.ok(mvp.dealt > 0);
  const v = verdictHtml(report);
  assert.match(v, /data-ic="crown"/); assert.match(v, /<em>Side A<\/em> wins/); assert.match(v, new RegExp(`Match MVP: <b>${mvp.name.replace(/[[\]]/g, '\\$&')} \\(${mvp.sideName}\\)</b>, ${mvp.dealt} damage`));
  assert.match(v, /bsim-side--a/);
  // Damage only: a creature with more kills but less damage is not the MVP.
  const fake = {sides: [{key: 'a', name: 'A', creatures: [{id: '1', name: 'Killer', dealt: 5, kills: 3}, {id: '2', name: 'Hitter', dealt: 9, kills: 0}]}]};
  assert.equal(matchMvp(fake).name, 'Hitter');
  assert.equal(matchMvp({sides: [{key: 'a', name: 'A', creatures: [{id: '1', name: 'Nobody', dealt: 0, kills: 0}]}]}), null);
  assert.match(verdictHtml({...report, sides: report.sides.map(s => ({...s, creatures: s.creatures.map(x => ({...x, dealt: 0}))}))}), /Nobody dealt damage/);
  const ledger = ledgersHtml(report);
  assert.match(ledger, /data-rank="1"[\s\S]*?Side A[\s\S]*?data-rank="2"/, 'the winner is first');
  assert.match(ledger, /data-ic="crown" aria-hidden="true"><\/span>Winner/); assert.match(ledger, /data-ic="dead" aria-hidden="true"><\/span>Defeated/);
  for (const col of ['Rank', 'Creature', 'Status', 'Hit points', 'Dmg', 'Taken', 'Hit/Miss', 'Crit', 'Heal', 'KO']) assert.match(ledger, new RegExp(`role="columnheader"[^>]*>${col === 'Rank' ? '#' : col.replace('/', '\\/')}<`), col);
  assert.match(ledger, /role="table" aria-label="Side A stats"/);
  assert.match(ledger, /bsim-mvp-tag"><span class="bsim-ic" data-ic="laurel" aria-hidden="true"><\/span>MVP/);
  assert.match(ledger, /\d+\/\d+/, 'HP numbers'); assert.match(ledger, /aria-valuetext="\d+ of \d+ hit points, (?:Healthy|Bloodied|Critical|Dead)"/);
  assert.match(ledger, /data-label="Hit\/Miss">\d+\/\d+</);
  const full = windowHtml(ctx({tab: 'results', report}));
  assert.match(full, /<div class="bsim-kit-only"><p class="ag-notice/, 'the default look keeps its result notice, banners and tables');
  assert.match(full, /<th scope="row">\[TEST\] Bran<\/th>/); assert.match(full, /Post summary to chat \(GM only\)…/);
});

test('Setup: an Appearance sub-tab with the setting, an Applies now badge and a status line; it works without a sim scene', () => {
  for (const [skin, managerPresent, text] of [[{skin: SKIN, reason: 'on'}, false, /Showing the Battle Ledger look\. General Manager is not applying a skin\./], [{skin: SKIN, reason: 'on'}, true, /General Manager is on its default skin\./],
    [{skin: null, reason: 'setting'}, true, /Showing the default look, because Use the default look is on\./], [{skin: null, reason: 'manager'}, true, /because General Manager is applying a different skin\. The Battle Ledger look returns/]]) {
    const html = windowHtml(ctx({tab: 'setup', subtab: 'appearance', scene: null, skin, managerPresent, useDefaultLook: skin.reason === 'setting'}));
    assert.match(html, /role="tab"[^>]*>Appearance</); assert.match(html, /Applies now/);
    assert.match(html, /<input type="checkbox" data-bind="look:useDefault"( checked)?> Use the default look/);
    assert.match(html, text);
    assert.equal(/data-bind="look:useDefault" checked/.test(html), skin.reason === 'setting');
  }
  assert.match(skinStatusText(null), /default look/);
  assert.doesNotMatch(setupHtml(ctx({subtab: 'appearance'})), /Ashen Gate \| Battle Sim/, 'a pane, not a second window');
});

test('the Run score updates in place (no full redraw) and the stats are the report\'s own', async () => {
  const {events} = await finishedFight();
  const w = appWith({managerSkin: undefined, useDefault: false});
  const el = {innerHTML: ''}; w.app.tab = 'run'; w.app.element = {dataset: {}, querySelector: s => (s === '[data-score]' ? el : null)};
  w.app.scene = () => ({id: 'S', tokens: []}); w.app.draftFor = () => ({draft: normalizeSetup({}, []), saved: ''});
  w.app.run = {status: 'running', round: 3, events}; w.app.combatants = [];
  w.app.updateScore();
  assert.match(el.innerHTML, /aria-label="Round 3 of 30"/);
  const stats = w.app.liveStats();
  const direct = buildReport(events).sides.flatMap(s => s.creatures);
  for (const x of direct) assert.equal(stats.get(x.id).dealt, x.dealt);
  assert.equal(w.app.liveStats(), stats, 'the same events give the same object (cached)');
});

test('the vendored fonts: three Latin subsets of EB Garamond and Lato, each with its licence text beside it, all referenced', () => {
  const dir = new URL('../styles/fonts/', import.meta.url);
  const files = fs.readdirSync(dir).sort();
  assert.deepEqual(files, ['EBGaramond-500-latin.woff2', 'Lato-400-latin.woff2', 'Lato-700-latin.woff2', 'OFL-EBGaramond.txt', 'OFL-Lato.txt']);
  for (const f of files.filter(x => x.endsWith('.woff2'))) {
    const size = fs.statSync(new URL(f, dir)).size;
    assert.ok(size > 5000 && size < 40000, `${f} is ${size} bytes`);
    assert.equal(fs.readFileSync(new URL(f, dir)).subarray(0, 4).toString('latin1'), 'wOF2');
    assert.ok(css.includes(`url("fonts/${f}")`), `${f} is used by an @font-face`);
  }
  for (const f of files.filter(x => x.endsWith('.txt'))) assert.match(fs.readFileSync(new URL(f, dir), 'utf8'), /SIL OPEN FONT LICENSE Version 1\.1/);
  const faces = [...stripComments(css).matchAll(/@font-face\{([^}]*)\}/g)].map(m => m[1]);
  assert.equal(faces.length, 3);
  for (const f of faces) assert.match(f, /font-family:"AG Ledger (?:Display|Body)"[\s\S]*font-display:swap/);
  assert.match(css, /--bsim-font-display:"AG Ledger Display","EB Garamond",[^;]*serif;/); assert.match(css, /--bsim-font-body:"AG Ledger Body",Lato,[^;]*sans-serif;/);
});
test('the look has no type or tone selector in the UI: one look, one setting', () => {
  const html = windowHtml(ctx({tab: 'setup', subtab: 'appearance', scene: null}));
  assert.doesNotMatch(html, /Type pairing|Tone|data-bind="look:(?!useDefault)/);
});
