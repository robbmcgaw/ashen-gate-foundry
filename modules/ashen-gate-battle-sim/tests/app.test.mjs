import test from 'node:test';
import assert from 'node:assert/strict';
import {capture, restore, focusSelector} from '../scripts/keep-view.mjs';
import {windowHtml, logHtml, lineHtml, POST_SUMMARY_LABEL, NO_REPORT_WHY} from '../scripts/view.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';
import {MODULE_ID} from '../scripts/constants.mjs';
import {creature, fakeWorld, setupFor} from './fake-world.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {buildReport} from '../scripts/report.mjs';

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
const {BattleSimApp} = await import('../scripts/app.mjs');

class El {
  constructor(attrs = {}, tag = 'div') { this.attrs = attrs; this.tagName = tag.toUpperCase(); this.scrollTop = 0; this.scrollLeft = 0; this.focused = false; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  focus() { this.focused = true; }
}
function fakeContent() {
  const c = {els: [], focusables: [], dataset: {}, addEventListener() {}, matches: () => false,
    set innerHTML(html) { this._html = html; this.els = [...html.matchAll(/data-keep="([^"]+)"/g)].map(m => new El({'data-keep': m[1]})); this.btn = /data-action="run"/.test(html) ? new El({'data-action': 'run'}, 'button') : null; },
    get innerHTML() { return this._html; },
    querySelectorAll(sel) { return sel === '[data-keep]' ? this.els : []; },
    querySelector(sel) { return this.btn && sel.includes('data-action="run"') ? this.btn : null; },
    contains(el) { return el === this.old; }};
  return c;
}

const baseCtx = (over = {}) => ({version: '0.8.0', tab: 'setup', subtab: 'scene', speed: 'watch', draft: normalizeSetup({}, []), tokens: [], counts: {}, dirty: false, running: false, selectedToken: null,
  run: {status: 'idle', round: 0, events: []}, report: null, scene: {id: 'S', name: '[TEST] Arena', sim: null}, simScenes: [], blocked: '', runBlocked: 'View a sim scene to run.', ...over});

test('scroll positions and focus survive a re-render', () => {
  const content = fakeContent();
  content.innerHTML = '<div data-keep="pane"></div><ol data-keep="log"></ol><button data-action="run">';
  const [pane, log] = content.els;
  pane.scrollTop = 240; log.scrollTop = 900;
  const old = new El({'data-action': 'run'}, 'button'); content.old = old;
  const snap = capture(content, old);
  assert.equal(snap.focus, 'button[data-action="run"]');
  content.innerHTML = '<div data-keep="pane"></div><ol data-keep="log"></ol><button data-action="run">';
  assert.equal(content.els[0].scrollTop, 0, 'a fresh element starts at the top');
  restore(content, snap);
  assert.equal(content.els[0].scrollTop, 240);
  assert.equal(content.els[1].scrollTop, 900);
  assert.equal(content.btn.focused, true);
});

test('the app re-render keeps scroll (replaceHTML path) for a GM', async () => {
  const game = {user: {isGM: true, id: 'u'}, scenes: [], settings: {}, modules: {get: () => ({api: {lastRun: () => null, readSetup: () => ({})}})}, combats: [], users: []};
  const app = new BattleSimApp({}, {env: {game, canvas: {scene: null}}, api: () => ({lastRun: () => null, readSetup: () => ({})})});
  const content = fakeContent();
  const html = await app._renderHTML();
  assert.match(html, /Ashen Gate<\/span> \| Battle Sim/);
  app._replaceHTML(html, content);
  content.els.find(e => e.getAttribute('data-keep') === 'pane').scrollTop = 123;
  app._replaceHTML(await app._renderHTML(), content);
  assert.equal(content.els.find(e => e.getAttribute('data-keep') === 'pane').scrollTop, 123);
});

test('a non-GM cannot construct the window', () => {
  assert.throws(() => new BattleSimApp({}, {env: {game: {user: {isGM: false}}}}), /Only the GM/);
});

test('window: header, three tabs, GM wording, empty states, footer primary on the right', () => {
  const html = windowHtml(baseCtx());
  assert.match(html, /<h1><span class="ag-header__brand">Ashen Gate<\/span> \| Battle Sim<\/h1>/);
  assert.match(html, /class="ag-version">v0\.8\.0/);
  for (const t of ['Setup', 'Run', 'Results']) assert.ok(html.includes(`</i>${t}</button>`) || html.includes(`${t}</button>`));
  assert.match(html, /Make a test copy of this scene…/);
  assert.match(html, /Mark this scene as a sim scene…/);
  assert.match(html, /<footer class="ag-footer">.*Cancel.*Run simulation/s);
  assert.doesNotMatch(html, /\b(alpha|beta|preview|experimental)\b/i);
  assert.match(windowHtml(baseCtx({tab: 'run'})), /Nothing has run yet/);
  assert.match(windowHtml(baseCtx({tab: 'results'})), /No results yet/);
});
test('every clickable is a button or link; icon-only buttons are not used', () => {
  const html = windowHtml(baseCtx({tab: 'run', run: {status: 'running', round: 1, events: []}, running: true}));
  assert.doesNotMatch(html, /<(div|span|li)[^>]*data-action/);
  assert.match(html, /role="radiogroup" aria-label="Speed"/);
  assert.match(html, /data-action="stop"/);
});
test('the running report shows lines with a collapsed Why, and results show the table', async () => {
  const a = creature('a1', '[TEST] Bran', 'a', {i: 0, j: 0}, {hp: 20, maxHp: 20}), b = creature('b1', '[TEST] Goblin', 'b', {i: 0, j: 4}, {hp: 6, maxHp: 6});
  const {events} = await createEngine({world: fakeWorld([a, b], {rolls: Array(20).fill(15)}), setup: setupFor(), speed: () => 'instant'}).run();
  const log = logHtml(events);
  assert.match(log, /\[TEST\] Bran moves \d+ ft/);
  assert.match(log, /<details class="bsim-why"><summary>Why<\/summary>/);
  assert.match(log, /vs AC 12, hit/);
  const html = windowHtml(baseCtx({tab: 'results', report: buildReport(events)}));
  assert.match(html, /Side A wins/);
  assert.ok(html.includes(POST_SUMMARY_LABEL));
  assert.match(html, /<th scope="row">\[TEST\] Bran<\/th>/);
  assert.equal(lineHtml({kind: 'plan', text: 'x'}), '');
});
test('creatures tab: a blocked token shows its reason in words, with no raw ids', () => {
  const ctx = baseCtx({subtab: 'creatures', scene: {id: 'S', name: 'x', sim: {kind: 'copy'}}, tokens: [{id: 'TKN123', name: '[TEST] Bran', actorName: 'Bran', hp: '5/5', ac: 14, speed: 30, disposition: 1, usable: ['Sword'], skipped: [{name: 'Multiattack', reason: 'Not modelled.'}], problem: 'This token is linked to its actor.'}]});
  const html = windowHtml(ctx);
  assert.match(html, /This token is linked to its actor\./);
  assert.match(html, /Multiattack \(Not supported in this version: Not modelled\.\)/);
  assert.doesNotMatch(html.replace(/data-[a-z-]+="[^"]*"|value="[^"]*"/g, ''), /TKN123/);
});

test('rules tab has the flag-write toggle (off by default); run tab discloses other modules; help explains', async () => {
  const rules = windowHtml(baseCtx({subtab: 'rules', scene: {id: 'S', name: 'x', sim: {kind: 'copy'}}}));
  assert.match(rules, /Allow other modules&#39; flag writes on real actors during a run/);
  assert.doesNotMatch(rules, /data-bind="rule:allowFlagWrites" checked/);
  assert.match(windowHtml(baseCtx({tab: 'run'})), /Other installed modules may react to the sim's combat/);
  const { helpHtml } = await import('../scripts/help.mjs');
  assert.match(helpHtml(), /Writes to real actors/);
  assert.doesNotMatch(helpHtml(), /flags\.|system\.resources|ashen-gate-battle-sim|<code>|\b0\.\d+\.\d+/, 'Help has no raw flag keys, data paths or versions');
  const res = windowHtml(baseCtx({tab: 'results', report: {winner: null, rounds: 1, reason: 'x', sides: [], timeline: [], writes: [{verdict: 'flags', text: 'Blocked a flag write on the real actor Quest.'}]}}));
  assert.match(res, /Writes to real actors/); assert.match(res, /Blocked a flag write on the real actor Quest/);
});

test('Instant draws nothing until the end, then once; the other speeds put each line on top of the log', () => {
  const mkApp = speed => {
    const app = new BattleSimApp({}, {env: {game: {user: {isGM: true, id: 'u'}, scenes: [], combats: [], users: []}, canvas: {scene: null}}, api: () => ({lastRun: () => null, readSetup: () => ({})})});
    const log = {innerHTML: '', scrollTop: 0, scrollHeight: 100, clientHeight: 50, inserts: [], insertAdjacentHTML(where, html) { this.inserts.push(where); }, querySelectorAll: () => [], };
    Object.defineProperty(app, 'element', {value: {querySelector: sel => (sel === '.bsim-log' ? log : null), querySelectorAll: () => []}});
    app.tab = 'run'; app.speed = speed;
    return {app, log};
  };
  const turn = {kind: 'turn', actor: {id: 'a', name: '[TEST] Bran', side: 'a'}};
  const inst = mkApp('instant');
  inst.app.onEvent({kind: 'start', sides: [], creatures: []});
  inst.app.onEvent(turn); inst.app.onEvent(turn); inst.app.onEvent({kind: 'round', round: 2});
  assert.equal(inst.log.inserts.length, 0); assert.equal(inst.log.innerHTML, '', 'nothing drawn during the fight, not even at a round start');
  inst.app.onEvent({kind: 'end', winner: null, reason: 'x', stopped: true});
  assert.match(inst.log.innerHTML, /\[TEST\] Bran&#39;s turn/, 'caught up at the end');
  assert.ok(inst.log.innerHTML.indexOf('Stopped') < inst.log.innerHTML.indexOf('Bran'), 'newest first');
  for (const speed of ['10x', '3x', '1x']) {
    const m = mkApp(speed);
    m.app.onEvent(turn);
    assert.deepEqual(m.log.inserts, ['afterbegin'], speed);
  }
});

test('rules tab: the five AI priorities are folds in priority order, each with its switches, all on by default', () => {
  const rules = windowHtml(baseCtx({subtab: 'rules', scene: {id: 'S', name: 'x', sim: {kind: 'copy'}}}));
  for (const k of ['aiSelfHealFlee', 'aiFinishLow', 'aiSkipDying', 'aiStabilize', 'aiHealerSafe', 'aiValueEffects', 'aiRescueSafe', 'aiBreakConcentration']) assert.match(rules, new RegExp(`data-bind="rule:${k}" checked`), k);
  const titles = [...rules.matchAll(/<span class="ag-fold__title">(Priority \d: [A-Za-z]+)<\/span>/g)].map(m => m[1]);
  assert.deepEqual(titles, ['Priority 1: Survive', 'Priority 2: Rescue', 'Priority 3: Heal', 'Priority 4: Stabilize', 'Priority 5: Attack']);
  assert.doesNotMatch(rules, /<details class="ag-fold"[^>]* open/, 'with every switch on its default, every group starts closed');
});

test('0.12.1: disabled buttons say why: Results before a run, and Run when it is blocked (on Setup too)', () => {
  const none = windowHtml(baseCtx({tab: 'results', report: null}));
  assert.ok(none.includes(`role="status">${NO_REPORT_WHY}</span>`));
  assert.match(none, /data-action="post-summary"[^>]*disabled[^>]*data-tooltip=/);
  const blocked = 'View a sim scene to run.';
  const setup = windowHtml(baseCtx({tab: 'setup', runBlocked: blocked, dirty: true}));
  assert.ok(setup.includes(`role="status">Unsaved changes · Run blocked: ${blocked}</span>`));
  assert.match(setup, /Save Changes<\/button>/); assert.doesNotMatch(setup, /Save setup/);
  assert.ok(!windowHtml(baseCtx({tab: 'setup', runBlocked: ''})).includes('Run blocked'));
});
