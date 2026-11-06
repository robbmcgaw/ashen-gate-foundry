// 0.9.2 maneuver timing tags. Mocked Foundry; proves the table and the markup, not the live Forge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {timingOf, costOf, maneuverOffer, MANEUVER_TIMING, TIMING} from '../scripts/maneuver-core.mjs';
import {maneuverHTML} from '../scripts/surface-view.mjs';

const BATTLE_MASTER_2024 = ['Ambush', 'Bait and Switch', "Commander's Strike", 'Commanding Presence', 'Disarming Attack', 'Distracting Strike', 'Evasive Footwork', 'Feinting Attack',
  'Goading Attack', 'Grappling Strike', 'Lunging Attack', 'Maneuvering Attack', 'Menacing Attack', 'Parry', 'Precision Attack', 'Pushing Attack', 'Rally', 'Riposte', 'Sweeping Attack',
  'Tactical Assessment', 'Trip Attack'];
const feat = (id, name, act = 'special') => ({id, name, type: 'feat', system: {type: {value: 'class', subtype: 'maneuver'}, activities: {contents: [{activation: {type: act}}]}}});
const actor = items => ({type: 'character', isOwner: true, items: Object.assign([...items], {get: id => items.find(i => i.id === id)})});
const withFighter = ms => { const a = actor([{id: 'f', type: 'class', name: 'Fighter', system: {identifier: 'fighter'}}, ...ms]); return a; };

test('every 2024 Battle Master maneuver has a timing entry, and none is the neutral tag', () => {
  for (const n of BATTLE_MASTER_2024) { assert.ok(n in MANEUVER_TIMING, `${n} missing`); assert.notEqual(timingOf(n), TIMING.other, n); }
  assert.deepEqual(Object.keys(MANEUVER_TIMING).sort(), [...BATTLE_MASTER_2024].sort(), 'no stray entries');
});
test('classification', () => {
  const on = ['Disarming Attack', 'Distracting Strike', 'Goading Attack', 'Grappling Strike', 'Maneuvering Attack', 'Menacing Attack', 'Pushing Attack', 'Sweeping Attack', 'Trip Attack'];
  for (const n of on) assert.equal(timingOf(n), 'On hit', n);
  for (const n of ['Precision Attack', 'Lunging Attack', 'Feinting Attack']) assert.equal(timingOf(n), 'Before the hit', n);
  assert.equal(timingOf("Commander's Strike"), 'Instead of an attack'); assert.equal(timingOf('Commander’s Strike'), 'Instead of an attack', 'curly apostrophe');
  assert.equal(timingOf('Maneuver: Precision Attack'), 'Before the hit'); assert.equal(timingOf('trip attack'), 'On hit');
});
test('unknown or missing names get the neutral tag, never On hit', () => {
  for (const n of ['Homebrew Slash', '', null, undefined, 'Trip']) assert.equal(timingOf(n), 'Maneuver');
});
test('cost comes from the Item activation, with the 2024 Bonus Actions as a fallback', () => {
  assert.equal(costOf(feat('a', 'X', 'bonus'), 'X'), 'Bonus Action'); assert.equal(costOf(feat('a', 'X', 'special'), 'Feinting Attack'), 'Bonus Action');
  assert.equal(costOf(feat('a', 'Trip Attack'), 'Trip Attack'), '');
});
test('offer: On hit first, the rest grouped as also, Reactions left out, unknown is neutral', () => {
  const o = maneuverOffer({actor: withFighter([feat('1', 'Trip Attack'), feat('2', 'Precision Attack'), feat('3', "Commander's Strike"), feat('4', 'Parry', 'reaction'), feat('5', 'Homebrew Slash'), feat('6', 'Rally'), feat('7', 'Menacing Attack')]), owner: true});
  assert.deepEqual(o.options.map(x => [x.name, x.tag, x.group]), [['Menacing Attack', 'On hit', 'hit'], ['Trip Attack', 'On hit', 'hit'], ['Precision Attack', 'Before the hit', 'also'], ["Commander's Strike", 'Instead of an attack', 'also'], ['Rally', 'Bonus Action', 'also'], ['Homebrew Slash', 'Maneuver', 'also']]);
  assert.deepEqual(o.reactions, ['Parry']);
});
test('a reaction by activation is still a Reaction even when unknown', () => {
  const o = maneuverOffer({actor: withFighter([feat('1', 'Trip Attack'), feat('2', 'Homebrew Block', 'reaction')]), owner: true});
  assert.deepEqual(o.reactions, ['Homebrew Block']);
});
test('markup: On hit row with No maneuver, labelled Also available row, tags are text', () => {
  const o = maneuverOffer({actor: withFighter([feat('1', 'Trip Attack'), feat('2', 'Precision Attack'), feat('3', 'Feinting Attack')]), owner: true});
  const h = maneuverHTML({offer: o, state: 'open'});
  assert.match(h, /Use Trip Attack <span class="agp-mv-tag">On hit<\/span>/);
  assert.match(h, /Use Precision Attack <span class="agp-mv-tag">Before the hit<\/span>/);
  assert.match(h, /Use Feinting Attack <span class="agp-mv-tag">Before the hit · Bonus Action<\/span>/);
  assert.ok(h.indexOf('No maneuver') < h.indexOf('Also available') && h.indexOf('Also available') < h.indexOf('Use Precision Attack'));
  assert.ok(h.indexOf('Use Trip Attack') < h.indexOf('No maneuver'));
  assert.match(h, /role="group" aria-labelledby="agp-mv-also"/);
  assert.doesNotMatch(maneuverHTML({offer: maneuverOffer({actor: withFighter([feat('1', 'Trip Attack')]), owner: true}), state: 'open'}), /Also available/, 'no empty second row');
  assert.match(maneuverHTML({offer: {...o, disabled: true, reason: 'x'}, state: 'open'}).match(/Use Precision[^>]*>/) ? maneuverHTML({offer: {...o, disabled: true, reason: 'x'}, state: 'open'}) : '', /disabled/);
});

test('real Robb fighter items: Maneuver Options and Combat Superiority are never listed; Precision Attack (reaction in the data) is Before the hit', () => {
  const mk = (id, name, identifier, type, act) => ({id, name, type: 'feat', system: {identifier, type: type ?? {value: 'class', subtype: ''}, activities: {contents: act ? [{activation: {type: act}}] : []}}});
  const items = [
    mk('cs', 'Combat Superiority', 'combat-superiority'),
    mk('mo', 'Maneuver Options', 'maneuver-options', {value: 'class', subtype: 'maneuver'}),
    mk('rip', 'Maneuver: Riposte', 'maneuver-riposte', {value: 'class', subtype: 'maneuver'}, 'reaction'),
    mk('pre', 'Maneuver: Precision Attack', 'maneuver-precision-attack', {value: 'class', subtype: 'maneuver'}, 'reaction'),
    mk('trip', 'Maneuver: Trip Attack', 'maneuver-trip-attack', {value: 'class', subtype: 'maneuver'}, 'special')
  ];
  const o = maneuverOffer({actor: withFighter(items), owner: true});
  assert.deepEqual(o.options.map(x => [x.name, x.tag]), [['Trip Attack', 'On hit'], ['Precision Attack', 'Before the hit']]);
  assert.deepEqual(o.reactions, ['Riposte']);
  assert.ok(![...o.options.map(x => x.name), ...o.reactions].some(n => /Maneuver Options|Combat Superiority/.test(n)));
});
