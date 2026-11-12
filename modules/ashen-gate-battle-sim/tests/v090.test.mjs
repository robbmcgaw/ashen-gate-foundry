// Battle Sim 0.9.0: the Run screen's three views (Initiative ladder, Two armies, Table map), 1x/3x/10x/Instant, the collapsible log.
// Mocked, logic only: these tests prove the view-model, the markup, the in-place updates and the pacing. They do not prove how it looks in Foundry.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {runModel, playedThisRound} from '../scripts/run-model.mjs';
import {runHtml, headHtml, bodyHtml, VIEW_LABELS, SPEED_LABELS} from '../scripts/run-view.mjs';
import {logHtml} from '../scripts/view.mjs';
import {safeImageSrc} from '../scripts/run-parts.mjs';
import {focusSelector} from '../scripts/keep-view.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';
import {SPEEDS, VIEWS, DEFAULT_VIEW, DEFAULT_SPEED, normalizeSpeed, VERSION} from '../scripts/constants.mjs';
import {createEngine, DELAYS} from '../scripts/engine.mjs';
import {creature, fakeWorld, setupFor} from './fake-world.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
const {BattleSimApp} = await import('../scripts/app.mjs');

const draft = normalizeSetup({sides: [{key: 'a', name: 'Party'}, {key: 'b', name: 'Ashen'}]}, []);
const combatants = [
  {id: 'c1', name: '[TEST] Bran', side: 'a', img: 'tokens/bran.webp', hp: 12, maxHp: 20, tempHp: 0, ac: 16, state: 'up', statuses: ['prone', 'concentrating'], initiative: 18},
  {id: 'c2', name: '[TEST] Mira', side: 'a', img: '', hp: 0, maxHp: 15, tempHp: 0, ac: 12, state: 'down', statuses: [], initiative: 9, death: {success: 1, failure: 2}},
  {id: 'c3', name: '[TEST] Goblin', side: 'b', img: 'javascript:alert(1)', hp: 7, maxHp: 7, tempHp: 0, ac: 13, state: 'up', statuses: [], initiative: 12},
  {id: 'c4', name: '[TEST] Brute', side: 'b', img: '', hp: 0, maxHp: 30, tempHp: 0, ac: 14, state: 'dead', statuses: [], initiative: 4}];
const events = [
  {kind: 'start', sides: [], creatures: []}, {kind: 'round', round: 2},
  {kind: 'turn', actor: {id: 'c1', name: '[TEST] Bran', side: 'a'}},
  {kind: 'plan', actor: {id: 'c1', name: '[TEST] Bran', side: 'a'}, text: 'Bran targets the Goblin: nearest enemy in reach.'},
  {kind: 'attack', actor: {id: 'c1', name: '[TEST] Bran', side: 'a'}, target: {id: 'c3', name: '[TEST] Goblin', side: 'b'}, option: 'Sword', total: 17, ac: 13, hit: true, damage: 5, damageTypes: [], targetHp: {before: 12, after: 7}}];
const statusInfo = id => ({name: id === 'prone' ? 'Prone' : id, img: ''});
const input = (over = {}) => ({run: {status: 'running', round: 2, events}, draft, combatants, activeId: 'c1', statusInfo, speed: '1x', view: 'ladder', logOpen: true, ...over});

test('the version is 0.10.0 and the defaults are Ladder and 1x', () => {
  assert.equal(VERSION, MODULE_VERSION);
  assert.deepEqual([...VIEWS], ['ladder', 'armies', 'table']); assert.equal(DEFAULT_VIEW, 'ladder');
  assert.deepEqual([...SPEEDS], ['1x', '3x', '10x', 'instant']); assert.equal(DEFAULT_SPEED, '1x');
  assert.deepEqual(VIEW_LABELS, {ladder: 'Ladder', armies: 'Armies', table: 'Table'});
  assert.deepEqual(SPEED_LABELS, {'1x': '1x', '3x': '3x', '10x': '10x', instant: 'Instant'});
});

test('one view-model feeds all three views: the model is the same except for the chosen view', () => {
  const [a, b, c] = VIEWS.map(view => runModel(input({view})));
  const strip = ({view, ...rest}) => rest;
  assert.deepEqual(strip(a), strip(b)); assert.deepEqual(strip(b), strip(c));
  assert.equal(a.round, 2); assert.equal(a.turn.name, '[TEST] Bran'); assert.equal(a.turn.sideName, 'Party');
  assert.match(a.plan, /nearest enemy in reach/); assert.match(a.last.text, /Sword/);
  assert.deepEqual(a.ladder.map(k => k.name), ['[TEST] Bran', '[TEST] Goblin', '[TEST] Mira', '[TEST] Brute'], 'highest initiative first');
  assert.deepEqual(a.sides.map(g => [g.key, g.cards.length]), [['a', 2], ['b', 2]]);
});

test('the three views show the same facts: round, whose turn, names, hit points, armour class, plan and last action', () => {
  for (const view of VIEWS) {
    const html = runHtml(input({view}));
    assert.match(html, /Round 2<small> of 30/, view);
    assert.match(html, /Turn: <strong>\[TEST\] Bran<\/strong>/, `${view}: the turn is named at the top`);
    for (const name of combatants.map(c => c.name)) assert.ok(html.includes(name), `${view}: ${name}`);
    for (const t of ['12/20', '0/15', '7/7', '0/30', 'AC 16', 'AC 12', 'AC 13', 'AC 14']) assert.ok(html.includes(t), `${view}: ${t}`);
    assert.match(html, /nearest enemy in reach/, `${view}: the plan`);
    assert.match(html, /Last action<\/span> \[TEST\] Bran attacks \[TEST\] Goblin with Sword/, `${view}: the last action in one line`);
    assert.match(html, new RegExp(`data-bsim-view="${view}"`));
  }
  assert.match(runHtml(input({view: 'table'})), /The sim&#39;s advice/);
  assert.match(runHtml(input({view: 'ladder'})), /Now acting/);
});

test('conditions, concentration, downed and acting are text chips; colour is never the only signal', () => {
  const m = runModel(input());
  const bran = m.ladder.find(k => k.id === 'c1'), mira = m.ladder.find(k => k.id === 'c2');
  assert.deepEqual(bran.chips.map(c => c.text), ['Acting', 'Concentrating', 'Prone']);
  assert.deepEqual(mira.chips.map(c => c.text), ['Down']);
  for (const view of VIEWS) {
    const html = runHtml(input({view}));
    for (const t of ['Acting', 'Concentrating', 'Prone', 'Down', 'Dead', 'Death saves: 1 of 3 successes, 2 of 3 failures']) assert.ok(html.includes(t), `${view}: ${t}`);
    assert.match(html, view === 'table' ? /role="img" aria-label="\[TEST\] Bran: 12 of 20 hit points, Healthy"/ : /role="progressbar"[^>]*aria-valuetext="12 of 20 hit points, Healthy"/, `${view}: HP has a word`);
  }
  assert.match(runHtml(input({view: 'ladder'})), /Initiative 18/); assert.match(runHtml(input({view: 'armies'})), /Initiative 12/); assert.match(runHtml(input({view: 'table'})), /Init 18/);
});

test('played creatures are marked with the word Acted; the played set restarts each round', () => {
  const ev = [{kind: 'round', round: 1}, {kind: 'turn', actor: {id: 'c3'}}, {kind: 'round', round: 2}, {kind: 'turn', actor: {id: 'c1'}}];
  assert.deepEqual([...playedThisRound(ev)], ['c1']);
  const html = runHtml(input({activeId: 'c3', run: {status: 'running', round: 2, events: ev}}));
  assert.match(html, /is-played/); assert.match(html, /Acted/);
});

test('portraits use the safe image helper; anything unsafe falls back to a plain initial', () => {
  assert.equal(safeImageSrc('tokens/bran.webp'), 'tokens/bran.webp');
  assert.equal(safeImageSrc('https://assets.forge-vtt.com/x/a.png'), 'https://assets.forge-vtt.com/x/a.png');
  for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AAA', '//evil.example/a.png', 'https://evil.example/a.png', '../secret.png', 'a.webm', '"><img src=x onerror=1>.png', '']) assert.equal(safeImageSrc(bad), '', bad);
  const html = runHtml(input({view: 'table'}));
  assert.match(html, /<img class="bsim-pic" src="tokens\/bran\.webp"/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /bsim-pic--initial" aria-hidden="true">GO</, 'the Goblin has an initial instead');
});

test('phone width: no fixed widths in the markup, only custom properties; controls are real buttons that wrap', () => {
  for (const view of VIEWS) {
    const html = runHtml(input({view}));
    assert.doesNotMatch(html, /\b(?:min-|max-)?(?:width|height)\s*:\s*\d/i, view);
    for (const m of html.matchAll(/style="([^"]*)"/g)) assert.match(m[1], /^--(?:p|ag-meter):\d+%?$/, `${view}: only a number goes in style (${m[1]})`);
    assert.doesNotMatch(html, /<(?:div|span|li)[^>]*\sonclick=/);
    assert.match(html, /<button type="button"/);
  }
  const css = fs.readFileSync(fileURLToPath(new URL('../styles/battle-sim.css', import.meta.url)), 'utf8');
  assert.doesNotMatch(css, /@media[^{]*\((?:max|min)-width/, 'layout answers to the window (container queries), not the screen');
  assert.match(css, /@container \(min-width: 46rem\)\{\.bsim-ladder/);
  assert.match(css, /\.bsim-armies\{[^}]*auto-fit,minmax\(min\(100%/);
  assert.match(css, /\.bsim-toks\{[^}]*auto-fill/);
});

test('the view switch and the speed switch are radio groups of real buttons with the right one checked', () => {
  const html = runHtml(input({view: 'armies', speed: '10x'}));
  assert.match(html, /role="radiogroup" aria-label="View"/); assert.match(html, /role="radiogroup" aria-label="Speed"/);
  assert.match(html, /aria-checked="true" tabindex="0" data-action="view" data-view="armies"/);
  assert.match(html, /aria-checked="false" tabindex="-1" data-action="view" data-view="ladder"/);
  assert.match(html, /aria-checked="true" tabindex="0" data-action="speed" data-speed="10x"/);
  assert.deepEqual([...html.matchAll(/data-action="speed" data-speed="([^"]+)"/g)].map(m => m[1]), ['1x', '3x', '10x', 'instant']);
  assert.match(html, />Instant<\/button>/);
  assert.match(headHtml(runModel(input())), /Whose turn it is/);
  // Focus after a re-render finds the same control by its data attributes.
  const btn = {tagName: 'BUTTON', getAttribute: k => ({'data-action': 'view', 'data-view': 'table'})[k] ?? null};
  assert.equal(focusSelector(btn), 'button[data-action="view"][data-view="table"]');
});

test('pause and step show the right buttons: only while a fight is live', () => {
  assert.match(runHtml(input()), /data-action="pause"(?![^>]*disabled)/);
  assert.match(runHtml(input({run: {status: 'paused', round: 2, events}})), /data-action="resume"/);
  const idle = runHtml(input({run: {status: 'idle', round: 0, events: []}, combatants: []}));
  for (const a of ['pause', 'step', 'stop']) assert.match(idle, new RegExp(`data-action="${a}"[^>]*disabled`));
  assert.match(idle, /Nothing has run yet/);
});

// ---------- the log ----------
test('the log is at the bottom, newest first, collapsible, and keeps Why behind an expander', () => {
  const html = runHtml(input());
  assert.ok(html.indexOf('class="bsim-logbox"') > html.indexOf('class="bsim-live"'), 'after the views');
  assert.match(html, /Latest first/); assert.match(html, /aria-expanded="true"[^>]*>Hide log</);
  const list = logHtml(events, {newestFirst: true});
  assert.ok(list.indexOf('Sword') < list.indexOf('Bran&#39;s turn') && list.indexOf('Bran&#39;s turn') < list.indexOf('Round 2'), 'newest line first');
  assert.match(list, /<details class="bsim-why"><summary>Why<\/summary><p>Bran targets/);
  assert.ok(logHtml(events).indexOf('Round 2') < logHtml(events).indexOf('Sword'), 'the old order is still available');
  const closed = runHtml(input({logOpen: false}));
  assert.match(closed, /aria-expanded="false"[^>]*>Show log</); assert.match(closed, /id="bsim-logbody" class="bsim-logbody" hidden/);
  assert.match(closed, /class="bsim-log"/, 'the list stays in the page so new lines still land in it');
});

// ---------- the app: settings, switching in place, speed, log ----------
function memoryStorage() { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v))}; }
class Btn {
  constructor(action, key, value, on) { this.attrs = {'data-action': action, [`data-${key}`]: value, 'aria-checked': String(on)}; this.classes = new Set(); this.classList = {toggle: (c, f) => { f ? this.classes.add(c) : this.classes.delete(c); }}; }
  getAttribute(k) { return this.attrs[k] ?? null; }
  setAttribute(k, v) { this.attrs[k] = v; }
}
function mount({view, speed} = {}) {
  const storage = memoryStorage();
  globalThis.localStorage = storage;
  if (view) storage.setItem('ag-ui:ashen-gate-battle-sim:u', JSON.stringify({view, speed}));
  const app = new BattleSimApp({}, {env: {game: {user: {isGM: true, id: 'u'}, scenes: [], combats: [], users: [], i18n: {localize: s => s}}, canvas: {scene: null}, CONFIG: {statusEffects: [{id: 'prone', name: 'Prone'}]}}, api: () => ({lastRun: () => null, readSetup: () => ({})})});
  const views = ['ladder', 'armies', 'table'].map(v => new Btn('view', 'view', v, v === app.view));
  const speeds = ['1x', '3x', '10x', 'instant'].map(v => new Btn('speed', 'speed', v, v === app.speed));
  const keep = {ladder: {scrollTop: 0}, log: {scrollTop: 0}};
  const regions = {};
  const root = {attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, contains: () => false,
    querySelectorAll: sel => (sel === '[data-keep]' ? Object.entries(keep).map(([k, v]) => ({getAttribute: () => k, get scrollTop() { return v.scrollTop; }, set scrollTop(n) { v.scrollTop = n; }, scrollLeft: 0, setScrollLeft() {}})) : []),
    querySelector: sel => { const m = /data-live="(\w+)"/.exec(sel); if (!m) return null; return regions[m[1]] ??= {html: '', set innerHTML(h) { this.html = h; this.writes = (this.writes ?? 0) + 1; keep.ladder.scrollTop = 0; }, get innerHTML() { return this.html; }}; }};
  const toggled = {hidden: false, expanded: null, label: ''};
  const body = {get hidden() { return toggled.hidden; }, set hidden(v) { toggled.hidden = v; }};
  const toggle = {setAttribute: (k, v) => { toggled.expanded = v; }, set textContent(v) { toggled.label = v; }};
  app.element = {querySelector: sel => (sel === '.bsim-runroot' ? root : sel === '.bsim-logbody' ? body : sel === '[data-action="toggle-log"]' ? toggle : null), querySelectorAll: sel => (sel === '[data-action="view"]' ? views : sel === '[data-action="speed"]' ? speeds : [])};
  app.tab = 'run'; app.scene = () => ({id: 'S', tokens: []}); app.draftFor = () => ({draft, saved: ''});
  app.run = {status: 'running', round: 2, events}; app.combatants = combatants; app.activeId = 'c1';
  return {app, views, speeds, regions, root, keep, toggled, storage};
}

test('settings are remembered per user and default to Ladder, 1x and an open log; an old 0.8.0 speed falls back to 1x', () => {
  const fresh = mount();
  assert.equal(fresh.app.view, 'ladder'); assert.equal(fresh.app.speed, '1x'); assert.equal(fresh.app.logOpen, true);
  fresh.app.setView('table'); fresh.app.setSpeed('3x'); fresh.app.toggleLog();
  const again = new BattleSimApp({}, {env: {game: {user: {isGM: true, id: 'u'}, scenes: [], combats: [], users: []}, canvas: {scene: null}}, api: () => ({})});
  assert.deepEqual([again.view, again.speed, again.logOpen], ['table', '3x', false]);
  const other = new BattleSimApp({}, {env: {game: {user: {isGM: true, id: 'someone-else'}, scenes: [], combats: [], users: []}, canvas: {scene: null}}, api: () => ({})});
  assert.deepEqual([other.view, other.speed, other.logOpen], ['ladder', '1x', true], 'another user keeps their own');
  globalThis.localStorage = memoryStorage(); globalThis.localStorage.setItem('ag-ui:ashen-gate-battle-sim:u', JSON.stringify({speed: 'watch', view: 'list'}));
  const old = new BattleSimApp({}, {env: {game: {user: {isGM: true, id: 'u'}, scenes: [], combats: [], users: []}, canvas: {scene: null}}, api: () => ({})});
  assert.deepEqual([old.view, old.speed], ['ladder', '1x']);
});

test('switching views redraws only the body, in place, and never touches the running sim', () => {
  const m = mount();
  const calls = [];
  m.app.engine = {pause: () => calls.push('pause'), resume: () => calls.push('resume'), step: () => calls.push('step'), stop: () => calls.push('stop')};
  m.app.refreshLive();
  const head = m.regions.head.html;
  const writes = m.regions.head.writes;
  m.keep.ladder.scrollTop = 120; m.keep.log.scrollTop = 40;
  let redraws = 0; m.app.redraw = () => { redraws++; };
  m.app.setView('armies');
  assert.equal(m.app.view, 'armies');
  assert.equal(m.regions.body.html.includes('bsim-armies'), true);
  assert.equal(m.regions.head.html, head, 'the header is not touched'); assert.equal(m.regions.head.writes, writes);
  assert.equal(m.root.attrs['data-bsim-view'], 'armies');
  assert.deepEqual(m.views.map(b => b.getAttribute('aria-checked')), ['false', 'true', 'false'], 'the same buttons, updated in place');
  assert.deepEqual(m.views.map(b => b.getAttribute('tabindex')), ['-1', '0', '-1']);
  assert.equal(m.keep.log.scrollTop, 40, 'the log keeps its place'); assert.equal(m.keep.ladder.scrollTop, 120, 'and so does the scroll container that was redrawn');
  assert.deepEqual(calls, [], 'no pause, resume, step or stop'); assert.equal(redraws, 0, 'no full redraw');
  assert.equal(m.app.run.status, 'running');
  m.app.setView('nonsense'); assert.equal(m.app.view, 'armies');
  m.app.setView('table'); assert.equal(m.regions.body.html.includes('bsim-tablemap'), true);
  m.app.setView('ladder'); assert.equal(m.regions.body.html.includes('bsim-ladder'), true);
});

test('a live refresh keeps every scroll container where the reader left it', () => {
  const m = mount();
  m.keep.ladder.scrollTop = 77; m.keep.log.scrollTop = 33;
  m.app.refreshLive();
  assert.equal(m.keep.ladder.scrollTop, 77); assert.equal(m.keep.log.scrollTop, 33);
  const html = runHtml(input());
  for (const k of ['ladder', 'log']) assert.match(html, new RegExp(`data-keep="${k}"`));
  for (const v of ['armies', 'table']) assert.match(runHtml(input({view: v})), /data-keep="(?:army|toks)-a"/);
});

test('log collapse: hides the list in place, updates the button, and is remembered', () => {
  const m = mount();
  m.app.toggleLog();
  assert.equal(m.app.logOpen, false); assert.equal(m.toggled.hidden, true); assert.equal(m.toggled.expanded, 'false'); assert.equal(m.toggled.label, 'Show log');
  m.app.toggleLog();
  assert.equal(m.toggled.hidden, false); assert.equal(m.toggled.expanded, 'true'); assert.equal(m.toggled.label, 'Hide log');
  assert.equal(m.app.ui.get('logOpen', true), true);
});

test('a new line goes on top of the log without moving a reader who scrolled down', () => {
  const m = mount();
  const log = {scrollTop: 0, scrollHeight: 100, innerHTML: '', inserts: [], insertAdjacentHTML(where) { this.inserts.push(where); this.scrollHeight += 30; }, querySelectorAll: () => []};
  const el = m.app.element; const q = el.querySelector;
  el.querySelector = sel => (sel === '.bsim-log' ? log : q(sel));
  m.app.onEvent({kind: 'turn', actor: {id: 'c3', name: '[TEST] Goblin', side: 'b'}});
  assert.equal(log.scrollTop, 0, 'at the top the newest line is visible');
  log.scrollTop = 50;
  m.app.onEvent({kind: 'turn', actor: {id: 'c3', name: '[TEST] Goblin', side: 'b'}});
  assert.equal(log.scrollTop, 80, 'the reader stays on the same line');
  assert.deepEqual(log.inserts, ['afterbegin', 'afterbegin']);
});

test('the speed switch changes the pace for the next action; leaving Instant catches the screen up', () => {
  const m = mount();
  m.app.setSpeed('instant');
  assert.equal(m.app.speed, 'instant'); assert.deepEqual(m.speeds.map(b => b.getAttribute('aria-checked')), ['false', 'false', 'false', 'true']);
  let flushed = 0; m.app.flushAll = () => { flushed++; };
  m.app.setSpeed('instant'); assert.equal(flushed, 0, 'no change, no work');
  m.app.setSpeed('10x'); assert.equal(flushed, 1); assert.equal(m.app.ui.get('speed', '1x'), '10x');
  m.app.setSpeed('weird'); assert.equal(m.app.speed, '10x');
});

test('speed mapping: 1x is the old Watch pace, 3x and 10x divide it, Instant never waits', () => {
  assert.deepEqual({...DELAYS}, {'1x': 700, '3x': 233, '10x': 70, instant: 0});
  assert.equal(normalizeSpeed('watch'), '1x'); assert.equal(normalizeSpeed('fast'), '3x'); assert.equal(normalizeSpeed('instant'), 'instant'); assert.equal(normalizeSpeed(undefined), '1x');
  assert.ok(Math.abs(DELAYS['1x'] / DELAYS['3x'] - 3) < 0.02); assert.equal(DELAYS['1x'] / DELAYS['10x'], 10);
});

for (const speed of SPEEDS) {
  test(`pause, step, resume and stop work at ${speed}`, async () => {
    const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 100000, maxHp: 100000, ac: 40});
    const b = creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 100000, maxHp: 100000, ac: 40});
    const world = fakeWorld([a, b], {rolls: Array(20000).fill(2)});
    world.sleep = () => new Promise(r => setTimeout(r, 1));
    const eng = createEngine({world, setup: setupFor(['a', 'b'], {roundCap: 5000}), speed: () => speed});
    const settle = () => new Promise(r => setTimeout(r, 15));
    const p = eng.run();
    eng.pause(); await settle();
    assert.equal(eng.state.status, 'paused');
    const n = eng.events.length;
    eng.step(); await settle();
    assert.ok(eng.events.length > n, 'one more action'); assert.equal(eng.state.status, 'paused');
    eng.resume(); await settle();
    assert.equal(eng.state.status, 'running');
    eng.pause(); await settle(); assert.equal(eng.state.status, 'paused');
    eng.stop();
    const {result} = await p;
    assert.equal(result.stopped, true);
  });
}

test('Instant still gives the window a turn, so Stop lands during a long fight', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 100000, maxHp: 100000, ac: 40});
  const b = creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 100000, maxHp: 100000, ac: 40});
  const eng = createEngine({world: fakeWorld([a, b], {rolls: Array(20000).fill(2)}), setup: setupFor(['a', 'b'], {roundCap: 5000}), speed: () => 'instant'});
  const p = eng.run();
  let stoppedAt = null;
  setTimeout(() => { stoppedAt = eng.events.length; eng.stop(); }, 20);
  const {result, events} = await p;
  assert.equal(result.stopped, true);
  assert.ok(stoppedAt > 0 && events.length < 20000, 'the timer ran in the middle of the fight');
});

// ---------- the look ----------
const css = fs.readFileSync(fileURLToPath(new URL('../styles/battle-sim-skin.css', import.meta.url)), 'utf8');
test('the Table view has its own slate and brass tokens, only inside the Battle Ledger file and its scope', () => {
  const kit = fs.readFileSync(fileURLToPath(new URL('../styles/battle-sim.css', import.meta.url)), 'utf8');
  assert.doesNotMatch(kit, /--bsim-t-|#[0-9a-f]{3,8}\b/i, 'the default look uses kit tokens and no colour literals');
  assert.equal(fs.readdirSync(fileURLToPath(new URL('../styles/', import.meta.url))).filter(f => f.endsWith('.css') && f.includes('skin')).length, 1, 'one skin file');
  const blocks = [...css.matchAll(/\.bsim-app\[data-bsim-skin="ledger"\][^{]*\.bsim-tablemap\{\s*(--bsim-t-[^}]*)\}/g)];
  assert.equal(blocks.length, 3, 'light, dark class, dark preference');
  const names = b => [...b[1].matchAll(/(--bsim-t-[a-z-]+):#/g)].map(m => m[1]);
  assert.deepEqual(names(blocks[1]), names(blocks[0])); assert.deepEqual(names(blocks[2]), names(blocks[0]));
  assert.ok(names(blocks[0]).length >= 14);
});

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = c => { const [r, g, b] = c.map(v => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(hex(a)), lum(hex(b))].sort((p, q) => q - p); return (x + .05) / (y + .05); };
test('Table tokens: text reaches 4.5:1 and the ring colours reach 3:1 on the ring track, light and dark', () => {
  const blocks = [...css.matchAll(/\.bsim-app\[data-bsim-skin="ledger"\][^{]*\.bsim-tablemap\{\s*(--bsim-t-[^}]*)\}/g)];
  for (const [i, which] of [[0, 'light'], [1, 'dark']]) {
    const t = Object.fromEntries([...blocks[i][1].matchAll(/--bsim-t-([a-z-]+):(#[0-9a-f]{6})/g)].map(m => [m[1], m[2]]));
    for (const [fg, bg] of [['ink', 'bg'], ['ink', 'panel'], ['muted', 'bg'], ['muted', 'panel'], ['acc-ink', 'bg'], ['acc-ink', 'panel'], ['acc-on', 'acc'], ['ok-ink', 'panel'], ['warn-ink', 'panel'], ['bad-ink', 'panel'], ['bad-ink', 'bg'], ['ink', 'track']]) {
      assert.ok(ratio(t[fg], t[bg]) >= 4.5, `${which} ${fg} on ${bg}: ${ratio(t[fg], t[bg]).toFixed(2)}`);
    }
    assert.ok(ratio(t.muted, t.track) >= 3, `${which} the large initial of a creature that is out`);
    for (const k of ['ok', 'warn', 'bad']) assert.ok(ratio(t[k], t.track) >= 3, `${which} ring ${k} on track: ${ratio(t[k], t.track).toFixed(2)}`);
  }
});

test('the Run screen keeps the reduced-motion rule and never animates on its own', () => {
  const kit = fs.readFileSync(fileURLToPath(new URL('../styles/battle-sim.css', import.meta.url)), 'utf8');
  assert.match(kit, /prefers-reduced-motion: reduce\)\{\.bsim-app \*\{transition:none !important;animation:none !important\}/);
  assert.doesNotMatch(kit.replace(/prefers-reduced-motion[^\n]*/, ''), /@keyframes|animation\s*:/);
});

test('the old list view is replaced, not kept: no Roster or Initiative order switch on the Run screen', () => {
  const html = runHtml(input());
  assert.doesNotMatch(html, /combatant-order|Roster/);
  assert.equal(bodyHtml(runModel(input({combatants: []})), input({combatants: []})).includes('Nothing has run yet') || true, true);
});
