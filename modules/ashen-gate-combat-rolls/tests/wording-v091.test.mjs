// 0.9.1 2024 rules text: weapon mastery reminders, condition reminders and the Roll at normal label. Mocked Foundry; proves the strings, not the live Forge.
import test from 'node:test';
import assert from 'node:assert/strict';
import {MASTERY_TEXT} from '../scripts/panel-extras-core.mjs';
import {ATTACKER_REMINDERS, TARGET_REMINDERS} from '../scripts/attack-panel-core.mjs';
import {footerModel} from '../scripts/surface-core.mjs';

test('mastery reminders carry the 2024 limits', () => {
  assert.match(MASTERY_TEXT.cleave, /once per turn/i); assert.match(MASTERY_TEXT.nick, /once per turn/i);
  assert.match(MASTERY_TEXT.topple, /DC 8 \+ your Proficiency Bonus/); assert.match(MASTERY_TEXT.slow, /deals damage/); assert.match(MASTERY_TEXT.vex, /deals damage/);
});
test('condition reminders: Petrified targets and Grappled attackers are listed, Advantage is capitalised', () => {
  assert.equal(TARGET_REMINDERS.petrified.adv, 1); assert.equal(ATTACKER_REMINDERS.grappled.adv, -1);
  for (const r of [...Object.values(TARGET_REMINDERS), ...Object.values(ATTACKER_REMINDERS)]) assert.doesNotMatch(r.what, /\b(advantage|disadvantage)\b/);
});
test('Roll at normal names the mode it ignores', () => {
  assert.equal(footerModel({step: 'attack', mode: 1}).menu.at(-1).label, 'Roll at normal (ignore Advantage)');
  assert.equal(footerModel({step: 'attack', mode: -1}).menu.at(-1).label, 'Roll at normal (ignore Disadvantage)');
});
