// 0.8.1 DOM ids in this module's namespace, one Close binding in the options window, and a failing Refuse in the tray reports instead of throwing.
// Mocked Foundry: proves the markup and wiring, not the live Forge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {ID} from '../scripts/constants.mjs';

class FakeApp { constructor(o = {}) { this.options = o; this.rendered = false; } async render() { this.rendered = true; return this; } async close() { this.rendered = false; this.closed = (this.closed ?? 0) + 1; } }
globalThis.HTMLElement = class {};
globalThis.foundry = {applications: {api: {ApplicationV2: FakeApp}}};
const settings = new Map();
globalThis.game = {user: {id: 'gm', isGM: true, active: true}, users: [], settings: {get: (n, k) => settings.get(`${n}.${k}`) }, modules: new Map(), actors: []};
globalThis.ui = {notifications: {info() {}, warn() {}, error() {}}};
globalThis.Hooks = {once() {}, on() {}};

test('window and panel ids belong to Combat Rolls, and no script keeps the Utilities ids', async () => {
  const {PANEL_ID} = await import('../scripts/attack-panel-core.mjs');
  assert.equal(PANEL_ID, `${ID}-attack-panel`);
  const src = readFileSync(new URL('../scripts/action-history.mjs', import.meta.url), 'utf8');
  assert.match(src, /id: `\$\{ID\}-history`/);
  for (const f of readdirSync(new URL('../scripts/', import.meta.url))) {
    assert.doesNotMatch(readFileSync(new URL(`../scripts/${f}`, import.meta.url), 'utf8'), /ashen-gate-utilities-(attack-panel|history)/, f);
  }
});

test('the options window Close button has its own action (Foundry\'s built-in close is not also triggered)', async () => {
  const {optionsHTML, optionsClass} = await import('../scripts/options.mjs');
  const html = optionsHTML();
  assert.match(html, /data-action="agcr-close"/); assert.doesNotMatch(html, /data-action="close"/);
  const win = new (optionsClass())();
  const btn = {dataset: {action: 'agcr-close'}, addEventListener(_e, fn) { this.fn = fn; }};
  win.bind({querySelectorAll: sel => (sel === '[data-action]' ? [btn] : [])});
  btn.fn(); assert.equal(win.closed, 1, 'closed once by our own handler');
});

test('Refuse in the effects tray reports a failure in the footer instead of an unhandled rejection', async () => {
  const E = await import('../scripts/effects.mjs');
  const T = await import('../scripts/effects-tray.mjs');
  const realMark = E.queue.mark;
  E.queue.mark = () => { throw Error('Could not refuse that.'); };
  try {
    const win = new (T.trayClass())();
    const status = {textContent: ''}; win.element = {querySelector: sel => (sel === '.ag-footer__status' ? status : null)};
    const btn = {dataset: {action: 'fx-refuse', row: 'r1'}, addEventListener(_e, fn) { this.fn = fn; }};
    win.bind({querySelectorAll: sel => (sel === '[data-action]' ? [btn] : [])});
    await btn.fn();
    assert.equal(status.textContent, 'Could not refuse that.');
  } finally { E.queue.mark = realMark; }
});
