/** 0.48.0 Map Pins per pin state + Unidentified pin size. Mocked Foundry; synthetic [TEST] data. Logic and markup only, not the live canvas. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {readPinLook, applyPinLook, pinState, normalizeStateLooks, stateSizes} from '../scripts/pin-look.mjs';
import {MODULE_ID, normalizeLocation, pinPresentation, effectivePin, inheritedPin, notePatch, playerView, publishable} from '../scripts/model.mjs';

const loc = (o = {}) => ({id: 'LOC-TEST-1', pinKey: 'PIN-aaaaaaaa', name: '[TEST] Place', state: 'revealed', parentLocationId: '', ...o});
const base = {};
const gfx = () => ({visible: true});
function note({flags = {}, view = '', text = 'Name'} = {}) {
  const f = {[MODULE_ID]: {pinKey: 'PIN-aaaaaaaa', ...flags}};
  return {hover: false, controlled: false, isPreview: false, layer: {}, controlIcon: {bg: gfx(), border: gfx(), icon: {}},
    tooltip: {visible: false, style: {strokeThickness: 4, fontSize: 32}, position: {set() {}}},
    document: {text, fontSize: 32, textAnchor: 1, page: view ? {getFlag: (s, k) => (k === 'view' ? view : undefined)} : undefined, get label() { return this.text; }, getFlag: (s, k) => f[s]?.[k]}};
}

test('no pinStateLooks: readPinLook is exactly the old shape', () => {
  assert.deepEqual(readPinLook(k => ({pinLook: 'image'})[k]), {look: 'image', nameMode: 'hover', showName: false, nameSize: 14, wrap: 0, nameOffset: 0});
  assert.deepEqual(readPinLook(k => ({pinStateLooks: {unidentified: {same: true, look: 'image'}}})[k]).byState, undefined);
});

test('per-state looks fall through to Revealed key by key', () => {
  const s = {pinLook: 'framed', pinNameSize: 20, pinStateLooks: {unidentified: {same: false, look: 'image'}, hidden: {same: true, look: 'image'}}};
  const r = readPinLook(k => s[k]);
  assert.equal(r.byState.unidentified.look, 'image');
  assert.equal(r.byState.unidentified.nameSize, 20);
  assert.equal(r.byState.unidentified.ownName, false);
  assert.equal(r.byState.hidden.look, 'framed');
});

test('applyPinLook uses the settings of the pin state', () => {
  const opts = readPinLook(k => ({pinStateLooks: {hidden: {same: false, look: 'image'}}})[k]);
  const hidden = note({flags: {pin: {state: 'hidden'}}}); applyPinLook(hidden, opts);
  assert.equal(hidden.controlIcon.bg.visible, false);
  const rev = note(); applyPinLook(rev, opts);
  assert.equal(rev.controlIcon.bg.visible, true);
  assert.equal(pinState(rev), 'revealed');
  assert.equal(pinState(hidden), 'hidden');
  assert.equal(pinState(note({view: JSON.stringify({state: 'unidentified'})})), 'unidentified');
  assert.equal(pinState(note({flags: {companionKey: 'PIN-bbbbbbbb'}})), 'unidentified');
});

test('an unidentified Name setting of its own beats the always-shown label', () => {
  const view = JSON.stringify({state: 'unidentified'});
  const own = readPinLook(k => ({pinStateLooks: {unidentified: {same: false, nameMode: 'hover'}}})[k]);
  const n = note({view}); applyPinLook(n, own); assert.equal(n.tooltip.visible, false);
  const same = readPinLook(() => undefined);
  const m = note({view}); applyPinLook(m, same); assert.equal(m.tooltip.visible, true);
});

test('normalizeStateLooks clamps and drops junk; stateSizes ignores followers', () => {
  const n = normalizeStateLooks({revealed: {size: 9999}, unidentified: {same: false, size: 64, look: 'x', nameSize: 2, wrap: 'a'}, hidden: {size: 80}});
  assert.equal(n.revealed.size, 256);
  assert.deepEqual(n.unidentified, {same: false, size: 64, nameSize: 8});
  assert.equal(n.hidden.same, true);
  assert.deepEqual(stateSizes({revealed: {size: 60}, unidentified: {same: false, size: 64}, hidden: {size: 80}}), {revealed: 60, unidentified: 64, hidden: 0});
  assert.deepEqual(normalizeStateLooks(null).revealed, {});
});

test('size resolution: revealed, unidentified and hidden chains', () => {
  const pinSizes = {revealed: 60, unidentified: 70, hidden: 80};
  const P = (o, all) => pinPresentation(loc(o), {pinSizes, all});
  assert.equal(P({}).size, 60);
  assert.equal(P({pin: {size: 50}}).size, 50);
  assert.equal(P({state: 'unidentified'}).size, 70);
  assert.equal(P({state: 'unidentified', pin: {size: 50}}).size, 70);           // world Unidentified beats a plain own size
  assert.equal(P({state: 'unidentified', pin: {size: 50, unidentifiedSize: 40}}).size, 40);
  assert.equal(P({state: 'hidden', pin: {size: 50}}).size, 50);
  assert.equal(P({state: 'hidden'}).size, 80);
  assert.equal(P({archived: true}).size, 80);
  assert.equal(pinPresentation(loc({state: 'hidden'}), {pinSizes: {revealed: 60}}).size, 60);
  assert.equal(pinPresentation(loc({state: 'unidentified'})).size, 48);
  const parent = loc({id: 'LOC-TEST-2', pinKey: 'PIN-cccccccc', childPin: {size: 30, unidentifiedSize: 31}});
  const child = {parentLocationId: 'LOC-TEST-2'};
  assert.equal(P({...child, state: 'unidentified'}, [parent]).size, 31);
  assert.equal(P({...child, state: 'hidden'}, [parent]).size, 30);
  assert.equal(P({...child}, [parent]).size, 30);
  assert.equal(inheritedPin('LOC-TEST-2', [parent]).from.unidentifiedSize, 'LOC-TEST-2');
});

test('pinPresentation carries the state; effectivePin reports unidentifiedSize and its source', () => {
  assert.equal(pinPresentation(loc({state: 'hidden'})).state, 'hidden');
  assert.equal(pinPresentation(loc({state: 'unidentified'})).state, 'unidentified');
  assert.equal(pinPresentation(loc()).state, 'revealed');
  const e = effectivePin(loc(), [], '', {revealed: 60, unidentified: 70});
  assert.equal(e.size, 60); assert.equal(e.unidentifiedSize, 70); assert.equal(e.from.unidentifiedSize, 'world');
  assert.equal(effectivePin(loc({pin: {unidentifiedSize: 33}})).from.unidentifiedSize, 'own');
  assert.equal(effectivePin(loc({pin: {size: 50}})).unidentifiedSize, 50);
});

test('notePatch writes the state only when not revealed, and a hand-set size still wins', () => {
  const pres = pinPresentation(loc({state: 'hidden'}), {pinSizes: {hidden: 80}});
  const p = notePatch({flags: {[MODULE_ID]: {pinKey: 'PIN-aaaaaaaa', pin: {src: 'icons/svg/mystery-man.svg', size: 48}}}, texture: {src: 'icons/svg/mystery-man.svg'}, iconSize: 48, text: ''}, 'PIN-aaaaaaaa', pres);
  assert.equal(p.flags[MODULE_ID].pin.state, 'hidden'); assert.equal(p.iconSize, 80);
  const hand = notePatch({flags: {[MODULE_ID]: {pinKey: 'PIN-aaaaaaaa', pin: {src: 'icons/svg/mystery-man.svg', size: 48}}}, texture: {src: 'icons/svg/mystery-man.svg'}, iconSize: 99, text: ''}, 'PIN-aaaaaaaa', pres);
  assert.equal(hand.iconSize, undefined);
  const back = notePatch({flags: {[MODULE_ID]: {pinKey: 'PIN-aaaaaaaa', pin: {src: 'icons/svg/castle.svg', size: 80, state: 'hidden'}}}, texture: {src: 'icons/svg/castle.svg'}, iconSize: 80, text: 'x'}, 'PIN-aaaaaaaa', pinPresentation(loc({name: 'x'})));
  assert.equal(back.flags[MODULE_ID].pin.state, 'revealed');
  const none = notePatch({flags: {[MODULE_ID]: {pinKey: 'PIN-aaaaaaaa', pin: {src: 'icons/svg/castle.svg', size: 48}}}, texture: {src: 'icons/svg/castle.svg'}, iconSize: 48, text: '[TEST] Place'}, 'PIN-aaaaaaaa', pinPresentation(loc({name: '[TEST] Place'})));
  assert.equal(none, null);
});

test('pin.unidentifiedSize is range-checked, round-trips, and never reaches a player view', () => {
  assert.equal(normalizeLocation(loc({pin: {unidentifiedSize: 9999}})).pin.unidentifiedSize, 0);
  assert.equal(normalizeLocation(loc()).pin.unidentifiedSize, 0);
  const l = normalizeLocation(loc({pin: {unidentifiedSize: 77}, childPin: {unidentifiedSize: 66}}));
  assert.equal(l.published.pin.unidentifiedSize, 77);                   // stored GM-side with the rest of the pin, like pin.size
  assert.equal(l.childPin.unidentifiedSize, 66);
  assert.equal(publishable(l).childPin, undefined);
  for (const state of ['revealed', 'unidentified']) {
    const json = JSON.stringify(playerView({...l, state}, [l]));
    assert.ok(!/unidentifiedSize|childPin|"pin"|"size"/.test(json), json);
  }
});

test('GM Setup: Map Pins has three state tabs, saves pinStateLooks, and main registers it', () => {
  const app = fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8');
  for (const t of ['Revealed', 'Unidentified', 'Hidden (GM view)', 'Same as Revealed']) assert.ok(app.includes(t), t);
  assert.match(app, /set\(MODULE_ID, 'pinStateLooks'/);
  assert.match(app, /set\(MODULE_ID, 'pinLook'/);
  assert.match(app, /agl-pin-unsize/); assert.match(app, /agl-childPin-unsize/);
  const main = fs.readFileSync(new URL('../scripts/main.mjs', import.meta.url), 'utf8');
  assert.match(main, /register\(MODULE_ID, 'pinStateLooks',[^]*?scope: 'world'[^]*?default: \{\}, restricted: true/);
});
