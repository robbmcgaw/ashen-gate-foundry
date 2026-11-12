import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTable, presented} from './fake-world.mjs';
import {recipeSpan, fittingRecipes, longestRun, researchSpan, scribingDC, defaultXp, maxCastLevel, learnableSpells, groupByLevel, scrollFor, scrollUse, effortKey} from '../scripts/standard.mjs';
import {costOf} from '../scripts/rules.mjs';
import {flushLockedPlan, toRequest} from '../scripts/plan.mjs';
import {createSources} from '../scripts/sources.mjs';
import {createCampSync} from '../scripts/camp-sync.mjs';

const tick = () => new Promise(r => setTimeout(r, 5));
const cfg = {unit: 'day', intervals: {short: 1, long: 2}, scribing: {slotsPerLevel: 1, goldPerLevel: 50}};

// ---------- pure rules ----------
test('a recipe effort maps to slots like a period; Extended only fits an Extended period, for its whole length', () => {
  assert.equal(recipeSpan('Short', cfg, {type: 'long', length: 2}), 1);
  assert.equal(recipeSpan('long', cfg, {type: 'long', length: 2}), 2);
  assert.equal(recipeSpan('extended', cfg, {type: 'long', length: 2}), null);
  assert.equal(recipeSpan('extended', cfg, {type: 'extended', length: 7}), 7);
  assert.equal(recipeSpan('weird', cfg, {type: 'long', length: 2}), null);
  assert.equal(effortKey(' LONG '), 'long');
  assert.equal(longestRun([1, 2, 4, 5, 6]), 3);
  const recipes = [{id: 'REC-B', name: '[TEST] Bolt', effort: 'long'}, {id: 'REC-A', name: '[TEST] Arrow', effort: 'short'}, {id: 'REC-C', name: '[TEST] Cart', effort: 'extended'}, {id: 'REC-D', name: '[TEST] Odd', effort: null}];
  assert.deepEqual(fittingRecipes(recipes, {cfg, period: {type: 'long', length: 2}, run: 1}).map(r => r.id), ['REC-A']);
  assert.deepEqual(fittingRecipes(recipes, {cfg, period: {type: 'long', length: 2}, run: 2}).map(r => [r.id, r.span]), [['REC-A', 1], ['REC-B', 2]]);
  assert.deepEqual(fittingRecipes(recipes, {cfg, period: {type: 'extended', length: 7}, run: 7}).map(r => r.id), ['REC-A', 'REC-B', 'REC-C']);
  assert.deepEqual(fittingRecipes(recipes, {cfg, period: {type: 'extended', length: 7}, run: 6}).map(r => r.id), ['REC-A', 'REC-B']);
});

test('research takes the Long count; scribing DC and the default XP follow Robb\'s numbers', () => {
  assert.equal(researchSpan({intervals: {short: 1, long: 3}}), 3);
  assert.deepEqual([1, 2, 3, 9].map(scribingDC), [10, 12, 14, 26]);
  assert.equal(scribingDC(0), null);
  assert.deepEqual(['Apprentice', 'Journeyman', 'expert', 'Artisan', 'Master', 'Unknown', undefined].map(defaultXp), [1, 2, 3, 4, 5, 1, 1]);
});

test('learnable spells: on a class list, castable level, not known, fits the time; grouped by level; cantrips left out', () => {
  const spells = [
    {uuid: 'C.s.1', name: '[TEST] Spark', level: 0}, {uuid: 'C.s.2', name: '[TEST] Ward', level: 1}, {uuid: 'C.s.3', name: '[TEST] Blaze', level: 3},
    {uuid: 'C.s.4', name: '[TEST] Mend', level: 1}, {uuid: 'C.s.5', name: '[TEST] Storm', level: 2, identifier: 'storm'}, {uuid: 'C.s.6', name: '[TEST] Other', level: 1},
  ];
  const lists = [new Set(['C.s.1', 'C.s.2', 'C.s.3', 'C.s.4', 'storm'])];
  assert.equal(maxCastLevel({spell1: {max: 4}, spell2: {max: 2}, spell3: {max: 0}}), 2);
  assert.equal(maxCastLevel({spell1: {max: 0}, pact: {max: 2, level: 3}}), 3);
  const out = learnableSpells({spells, lists, maxLevel: 2, owned: [{name: '[TEST] mend', sourceUuid: null}], run: 7, slotsPerLevel: 1});
  assert.deepEqual(out.map(s => s.name), ['[TEST] Ward', '[TEST] Storm']);
  assert.deepEqual(learnableSpells({spells, lists, maxLevel: 3, owned: [{sourceUuid: 'C.s.2', name: 'x'}], run: 2, slotsPerLevel: 1}).map(s => s.name), ['[TEST] Mend', '[TEST] Storm']);
  assert.deepEqual(groupByLevel(out).map(g => [g.label, g.spells.length]), [['Level 1', 1], ['Level 2', 1]]);
});

test('a scroll of the spell is found by its Cast activity or its name; using it lowers the quantity or deletes it', () => {
  const items = [{id: 'i1', name: 'Rope', type: 'loot'}, {id: 'i2', name: 'Spell Scroll: [TEST] Ward', type: 'consumable', subtype: 'scroll', quantity: 2}, {id: 'i3', name: 'Odd scroll', type: 'consumable', subtype: 'scroll', castUuids: ['C.s.3']}];
  assert.equal(scrollFor(items, {uuid: 'C.s.2', name: '[TEST] Ward'}).id, 'i2');
  assert.equal(scrollFor(items, {uuid: 'C.s.3', name: '[TEST] Blaze'}).id, 'i3');
  assert.equal(scrollFor(items, {uuid: 'C.s.9', name: '[TEST] Nope'}), null);
  assert.deepEqual(scrollUse({id: 'i2', quantity: 2}), {update: {_id: 'i2', 'system.quantity': 1}});
  assert.deepEqual(scrollUse({id: 'i3', quantity: 1}), {delete: 'i3'});
});

test('costOf without a partner keeps the free-text rules; with one it takes only what the choices say', () => {
  const crafting = {id: 'A', kind: 'crafting', gold: null};
  assert.equal(costOf(crafting, {what: '[TEST] Rope', effort: 'long', details: ''}, cfg).inputs.what, '[TEST] Rope');
  assert.equal(costOf(crafting, {what: '[TEST] Rope', effort: 'long', details: ''}, cfg, {kind: 'crafting', mode: 'free'}).span, 2);
  const ctx = {kind: 'crafting', mode: 'ledger', recipes: [{id: 'REC-ROPE', name: '[TEST] Rope', effort: 'short', span: 1}]};
  const c = costOf(crafting, {recipeId: 'REC-ROPE', what: 'ignored', effort: 'extended', details: 'n', evil: 1}, cfg, ctx);
  assert.deepEqual(c, {span: 1, gold: null, inputs: {details: 'n', what: '[TEST] Rope', recipeId: 'REC-ROPE'}, effort: 'short'});
  assert.match(costOf(crafting, {recipeId: 'REC-NOPE'}, cfg, ctx).error, /recipe your character knows/);
  assert.deepEqual(toRequest('A1', {activityId: 'A', start: 1, span: 1, recipeId: 'REC-ROPE'}).recipeId, 'REC-ROPE');
});

// ---------- the table, with a mocked Ledger and dnd5e ----------
function mockSources() {
  const calls = [];
  const s = {
    calls, rollTotal: 15, craftResult: {ok: true, message: '[TEST] Mira crafted Rope.'},
    recipes: [{id: 'REC-ROPE', name: '[TEST] Rope', effort: 'short', span: 1}, {id: 'REC-CART', name: '[TEST] Cart', effort: 'long', span: 7}],
    professions: [{professionId: 'PROF-ALCHEMY', name: '[TEST] Alchemy', xp: 12, tier: 'Journeyman', level: 4}],
    spells: [{uuid: 'C.s.2', name: '[TEST] Ward', level: 1, scrollId: null}, {uuid: 'C.s.3', name: '[TEST] Blaze', level: 3, scrollId: 'SCROLL1'}],
    async options(kind, actorId, opts) {
      calls.push(['options', kind, actorId, opts.run]);
      if (kind === 'crafting') return {kind, mode: 'ledger', recipes: s.recipes.filter(r => r.span <= opts.run), knownCount: 2};
      if (kind === 'research') return {kind, mode: 'ledger', professions: s.professions};
      return {kind, mode: 'compendium', spells: s.spells};
    },
    checkFor: r => (r.check?.kind === 'scribing' ? {options: [{kind: 'skill', key: 'arc', label: 'Arcana'}], selected: 0} : {options: [{kind: 'tool', key: 'alchemist', label: 'Alchemist'}], selected: 0}),
    async rollCheck(actorId, option, dc) { calls.push(['roll', actorId, option.key, dc]); return s.rollTotal; },
    async craft(actorId, recipeId) { calls.push(['craft', actorId, recipeId]); return s.craftResult; },
    professionRecipes: id => (id === 'PROF-ALCHEMY' ? [{id: 'REC-ELIXIR', name: '[TEST] Elixir', tier: 'Apprentice'}] : []),
    async giveRecipe(actorId, recipeId) { calls.push(['give', actorId, recipeId]); return {ok: true, message: 'Given.'}; },
    async awardXp(actorId, profId, amount) { calls.push(['xp', actorId, profId, amount]); return {ok: true, message: `${amount} XP awarded.`}; },
    async addSpell(actorId, uuid) { calls.push(['spell', actorId, uuid]); return {ok: true, message: 'Added.'}; },
    async useScroll(actorId, id) { calls.push(['scroll', actorId, id]); return {ok: true, message: 'Used.'}; },
  };
  return s;
}
const setup = async () => { const sources = mockSources(); const t = await presented(makeTable({sources})); return {t, sources}; };
const reqOf = (t, id) => t.gm.service.model().queue.find(r => r.id === id) ?? t.gm.service.model().toRelease.find(r => r.id === id);

test('crafting: the player picks a known recipe that fits; the effort comes from the recipe and nothing stray is stored', async () => {
  const {t, settings = t.settings} = await setup();
  const o = await t.p1.service.options('A1', 'DT-ACT-CRAFTING');
  assert.deepEqual(o.recipes.map(r => r.id), ['REC-ROPE', 'REC-CART']);
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 1, recipeId: 'REC-ROPE', effort: 'extended', what: '[TEST] hacked', span: 5, details: 'n'});
  const stored = Object.values(settings.state.periods)[0].requests[r.id];
  assert.deepEqual([stored.span, stored.effort, stored.inputs], [1, 'short', {details: 'n', what: '[TEST] Rope', recipeId: 'REC-ROPE'}]);
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 2, recipeId: 'REC-SECRET'}), /recipe your character knows/);
  // Only 6 days left in a row: the 7-day cart no longer fits.
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 2, recipeId: 'REC-CART'}), /recipe your character knows/);
  await assert.rejects(t.p2.service.options('A1', 'DT-ACT-CRAFTING'), /character you own/);
});

test('crafting result step: Craft now runs the Ledger once and reports its outcome; a player is refused', async () => {
  const {t, sources} = await setup();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 1, recipeId: 'REC-ROPE'});
  await t.gm.service.approve(r.id, {});
  await assert.rejects(t.p1.service.craftNow(r.id), /Only the GM/);
  sources.craftResult = {ok: false, message: 'Missing 2 × [TEST] Hemp'};
  assert.deepEqual(await t.gm.service.craftNow(r.id), {ok: false, message: 'Missing 2 × [TEST] Hemp'});
  assert.equal(reqOf(t, r.id).actions.crafted, undefined, 'a failed craft can be tried again');
  sources.craftResult = {ok: true, message: '[TEST] Mira crafted Rope.'};
  assert.equal((await t.gm.service.craftNow(r.id)).ok, true);
  assert.equal(reqOf(t, r.id).actions.crafted, '[TEST] Mira crafted Rope.');
  await assert.rejects(t.gm.service.craftNow(r.id), /already been crafted/);
  assert.deepEqual(sources.calls.filter(c => c[0] === 'craft'), [['craft', 'A1', 'REC-ROPE'], ['craft', 'A1', 'REC-ROPE']]);
});

test('research: XP and tier are recorded from the Ledger, the GM must set a DC, the roll is recorded once', async () => {
  const {t, sources} = await setup();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-RESEARCH', start: 1, professionId: 'PROF-ALCHEMY', details: '[TEST] old texts'});
  const stored = Object.values(t.settings.state.periods)[0].requests[r.id];
  assert.deepEqual([stored.span, stored.inputs], [7, {details: '[TEST] old texts', professionId: 'PROF-ALCHEMY', profession: '[TEST] Alchemy', xp: 12, tier: 'Journeyman'}]);
  const view = reqOf(t, r.id);
  assert.deepEqual([view.profession, view.tier, view.xp, view.needsCheck], ['[TEST] Alchemy', 'Journeyman', 12, 'research']);
  await assert.rejects(t.gm.service.approve(r.id, {}), /Set the DC/);
  await assert.rejects(t.gm.service.approve(r.id, {dc: 0}), /DC as a whole number/);
  await assert.rejects(t.p1.service.roll(r.id), /no check to roll yet/);
  await t.gm.service.approve(r.id, {dc: 14});
  assert.equal(t.p1.service.model().characters[0].requests[0].check.canRoll, true);
  const done = await t.p1.service.roll(r.id);
  assert.deepEqual([done.check.total, done.check.success], [15, true]);
  assert.deepEqual(sources.calls.find(c => c[0] === 'roll'), ['roll', 'A1', 'alchemist', 14]);
  await assert.rejects(t.p1.service.roll(r.id), /already been rolled/);
  await assert.rejects(t.p1.service.perform('roll', {id: 'p1', isGM: false}, {requestId: r.id, total: 20}), /already been rolled/);
  await assert.rejects(t.p1.service.allowReroll(r.id), /Only the GM/);
  await t.gm.service.allowReroll(r.id);
  sources.rollTotal = 9;
  assert.equal((await t.p1.service.roll(r.id)).check.success, false);
  assert.equal(reqOf(t, r.id).check.text, 'DC 14: rolled 9, not a success');
  await assert.rejects(t.p2.service.perform('roll', {id: 'p2', isGM: false}, {requestId: r.id, total: 30}), /character you own/);
});

test('research result step: Give recipe needs a success, Award XP works either way and calls the Ledger', async () => {
  const {t, sources} = await setup();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-RESEARCH', start: 1, professionId: 'PROF-ALCHEMY'});
  await t.gm.service.approve(r.id, {dc: 18});
  await t.p1.service.roll(r.id); // 15 < 18
  await assert.rejects(t.gm.service.giveRecipe(r.id, 'REC-ELIXIR'), /check succeeded/);
  assert.equal((await t.gm.service.awardXp(r.id, 2)).ok, true);
  assert.deepEqual(sources.calls.find(c => c[0] === 'xp'), ['xp', 'A1', 'PROF-ALCHEMY', 2]);
  await assert.rejects(t.gm.service.awardXp(r.id, 2), /already been awarded/);
  await assert.rejects(t.p1.service.awardXp(r.id, 2), /Only the GM/);
  await t.gm.service.allowReroll(r.id);
  sources.rollTotal = 20;
  await t.p1.service.roll(r.id);
  assert.deepEqual((await t.gm.service.recipeChoices(r.id)).map(x => x.id), ['REC-ELIXIR']);
  await assert.rejects(t.gm.service.giveRecipe(r.id, 'REC-OTHER'), /recipe of this profession/);
  assert.equal((await t.gm.service.giveRecipe(r.id, 'REC-ELIXIR')).ok, true);
  assert.equal(reqOf(t, r.id).actions.recipe, '[TEST] Elixir');
  await assert.rejects(t.gm.service.awardXp(r.id, 0), /already been awarded/);
});

test('scribing: a learnable spell sets time and gold, the DC defaults by level, and a scroll means no check', async () => {
  const {t, sources} = await setup();
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.3', useScroll: false});
  assert.deepEqual([r.span, r.gold, r.spell, r.level], [3, 150, '[TEST] Blaze', 3]);
  await t.gm.service.approve(r.id, {});
  assert.equal(reqOf(t, r.id).check.dc, 14);
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 4, spellUuid: 'C.s.2', useScroll: true}), /no spell scroll/);
  // N4: the same spell cannot be asked for twice by one character in a downtime; another character can.
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-SCRIBING', start: 4, spellUuid: 'C.s.3', useScroll: true}), /Choose a spell/);
  assert.deepEqual((await t.p1.service.options('A1', 'DT-ACT-SCRIBING')).spells.map(x => x.uuid), ['C.s.2']);
  const s = await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-SCRIBING', start: 1, spellUuid: 'C.s.3', useScroll: true});
  await t.gm.service.approve(s.id, {});
  assert.equal(reqOf(t, s.id).check, null, 'no check with a scroll');
  await assert.rejects(t.gm.service.addSpell(r.id), /successful check/);
  assert.equal((await t.gm.service.addSpell(s.id)).ok, true);
  assert.deepEqual(sources.calls.filter(c => c[0] === 'spell' || c[0] === 'scroll'), [['spell', 'A2', 'C.s.3'], ['scroll', 'A2', 'SCROLL1']]);
  assert.deepEqual(reqOf(t, s.id).actions, {spell: true, scroll: true});
  await assert.rejects(t.gm.service.addSpell(s.id), /already been added/);
  await t.p1.service.roll(r.id);
  assert.equal(sources.calls.find(c => c[0] === 'roll')[2], 'arc');
  assert.equal((await t.gm.service.addSpell(r.id)).ok, true);
});

test('older free-text requests still read fine and the standard kinds fall back to free text without a partner', async () => {
  const t = await presented(makeTable());
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 1, what: '[TEST] Rope', effort: 'short'});
  const research = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-RESEARCH', start: 2, span: 1, details: '[TEST] rumours'});
  await t.gm.service.approve(research.id, {});
  const v = reqOf(t, r.id);
  assert.deepEqual([v.what, v.recipeId, v.check, v.needsCheck], ['[TEST] Rope', null, null, null]);
  assert.equal(reqOf(t, research.id).status, 'approved');
  assert.deepEqual(await t.p1.service.options('A1', 'DT-ACT-CRAFTING'), {kind: 'crafting', mode: 'free', note: ''});
});

// ---------- done picking ----------
test('Mark as done picking: GM only, the plan held by the player is sent as a normal request, then the plan is locked', async () => {
  const t = await presented(makeTable());
  await assert.rejects(t.p1.service.lockCharacter('A1'), /Only the GM/);
  const plan = {drafts: [{activityId: 'DT-ACT-WORKING', actorId: 'A1', name: 'Working', start: 1, span: 2, details: '[TEST] guild'}], actorId: 'A1'};
  await t.gm.service.lockCharacter('A1');
  await tick();
  const lock = t.p1.pushes.find(p => p.kind === 'lock').payload;
  assert.deepEqual(lock.actorId, 'A1');
  assert.equal(typeof lock.token, 'string');
  assert.equal(t.gm.service.model().characters.find(c => c.actorId === 'A1').locked, true);
  // N5: during the grace a new request without the lock's token is refused; a wrong token too.
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 5, span: 1}), /locked/);
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 5, span: 1, finalToken: 'guess'}), /locked/);
  const out = await flushLockedPlan(t.p1.service, plan, 'A1', lock.token);
  assert.deepEqual([out.sent, out.failed, plan.drafts.length], [1, [], 0]);
  const sent = t.gm.service.model().queue[0];
  assert.deepEqual([sent.status, sent.start, sent.span, sent.details, sent.actorId], ['pending', 1, 2, '[TEST] guild', 'A1'], 'the same request a player Submit makes');
  assert.equal(Object.values(t.settings.state.periods)[0].requests[sent.id].userId, 'p1');
  // After the grace the player can change nothing more; the GM still can.
  Object.values(t.settings.state.periods)[0].participants.find(p => p.actorId === 'A1').finalUntil = 0;
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 3, span: 1}), /locked/);
  await assert.rejects(t.p1.service.cancel(sent.id), /locked/);
  await assert.rejects(t.p1.service.charge('A1', 1, {source: '[TEST] module'}), /locked/);
  await t.gm.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 3, span: 1});
  await t.gm.service.approve(sent.id, {});
  // Another character of another player is not affected.
  await t.p2.service.request({actorId: 'A2', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  await assert.rejects(t.p1.service.unlockCharacter('A1'), /Only the GM/);
  await t.gm.service.unlockCharacter('A1');
  assert.equal(t.p1.service.model().characters[0].locked, false);
  await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 4, span: 1});
});

test('an empty plan just locks; the lock ends with the period and older periods read as unlocked', async () => {
  const t = await presented(makeTable());
  const plan = {drafts: [], actorId: 'A1'};
  await t.gm.service.lockCharacter('A1');
  assert.deepEqual(await flushLockedPlan(t.p1.service, plan, 'A1'), {sent: 0, failed: []});
  assert.equal(t.gm.service.model().queue.length, 0);
  assert.equal(t.p2.service.model().characters[0].locked, false);
  await t.gm.service.closePeriod();
  await t.gm.service.createPeriod({type: 'short', activities: ['DT-ACT-WORKING'], participants: ['A1']});
  assert.equal(t.gm.service.model().characters[0].locked, false);
});

// ---------- the log ----------
test('Clear log: GM only, empties the log and leaves the period and requests alone', async () => {
  const t = await presented(makeTable());
  const r = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1});
  assert.ok(t.gm.service.model().log.length > 0);
  const before = structuredClone(Object.values(t.settings.state.periods)[0].requests);
  await assert.rejects(t.p1.service.clearLog(), /Only the GM/);
  assert.ok(t.gm.service.model().log.length > 0);
  await t.gm.service.clearLog();
  assert.deepEqual(t.gm.service.model().log, []);
  assert.deepEqual(Object.values(t.settings.state.periods)[0].requests, before);
  assert.equal(t.gm.service.model().period.status, 'presented');
  assert.equal(t.gm.service.model().queue[0].id, r.id);
});

// ---------- bring everyone to camp ----------
test('Bring everyone to camp opens the quiet camp for every player without a period; a player is refused', async () => {
  const t = makeTable();
  await t.gm.service.seedLibrary();
  await assert.rejects(t.p1.service.bringToCamp(), /Only the GM/);
  await assert.rejects(t.gm.service.perform('bringToCamp', {id: 'p1', isGM: false}, {}), /Unknown action/);
  assert.equal(await t.gm.service.bringToCamp(), true);
  await tick();
  const push = t.p1.pushes.find(p => p.kind === 'camp');
  assert.deepEqual([push.payload.open, push.payload.periodId], [true, 'lobby']);
  assert.ok(t.p2.pushes.some(p => p.kind === 'camp'));
  assert.deepEqual(t.settings.state.periods, {}, 'no period is created');
  assert.equal(t.p1.service.model().period, null);
  assert.equal(t.p1.service.model().lobby.campOpen, true);
  // The player's screen follows it.
  const overlay = {isOpen: false, opened: 0, open() { this.isOpen = true; this.opened++; }, hide() { this.isOpen = false; }};
  const sync = createCampSync({service: t.p1.service, overlay, canShow: () => true});
  assert.equal(sync.sync(), 'opened');
  await t.gm.service.setCampOpen(false);
  assert.equal(t.p1.service.model().lobby.campOpen, false);
  assert.equal(sync.sync(), 'closed');
});

// ---------- the Foundry adapter, mocked ----------
test('sources: Ledger recipes come from the Ledger\'s recipeInfo (never another module\'s flags), the scroll is used up, the check follows the Ledger mapping', async () => {
  const items = [];
  const actor = {id: 'A1', name: '[TEST] Mira', hasPlayerOwner: true, classes: {wizard: {}}, system: {spells: {spell1: {max: 2}}, tools: {}},
    items: Object.assign([{id: 'S1', name: 'Spell Scroll: [TEST] Ward', type: 'consumable', system: {type: {value: 'scroll'}, quantity: 2}}], {get(id) { return this.find(i => i.id === id); }}),
    updates: [], deletes: [], created: [],
    async updateEmbeddedDocuments(_t, list) { this.updates.push(...list); }, async deleteEmbeddedDocuments(_t, list) { this.deletes.push(...list); }, async createEmbeddedDocuments(_t, list) { this.created.push(...list); return list; }};
  const recipeDoc = (id, name, effort, kind = 'craft') => ({name, uuid: `Item.${id}`, flags: {'ashen-gate-manager': {source: {entityType: 'Recipe', sourceId: id, status: 'approved', definition: {name, effort, profession_id: 'PROF-ALCHEMY', kind}}}}, toObject: () => ({name, _id: 'x', system: {quantity: 3}})});
  items.push(recipeDoc('REC-ROPE', '[TEST] Rope', 'Short'), recipeDoc('REC-SONG', '[TEST] Song', 'short', 'activity'), recipeDoc('REC-CART', '[TEST] Cart', 'long'));
  const granted = [], asked = [];
  // The Ledger answers recipeInfo; the world Items above carry Manager flags that Downtime must never read itself.
  const facts = [{id: 'REC-ROPE', name: '[TEST] Rope', professionId: 'PROF-ALCHEMY', profession: '[TEST] Alchemy', tier: 'apprentice', effort: 'Short', kind: 'craft'},
    {id: 'REC-SONG', name: '[TEST] Song', professionId: 'PROF-ALCHEMY', tier: null, effort: 'short', kind: 'activity'}, {id: 'REC-CART', name: '[TEST] Cart', professionId: 'PROF-ALCHEMY', tier: 'expert', effort: 'long', kind: 'craft'},
    {id: 'REC-NAIL', name: '[TEST] Nail', professionId: 'PROF-SMITH', tier: null, effort: 'short', kind: 'craft'}];
  const ledgerApi = {getKnownRecipes: () => { throw new Error('not used: recipeInfo reads the known recipes'); }, getProfessions: () => [], awardProfessionXP: async () => ({}), craft: async () => { throw new Error('[TEST] Ledger refused'); },
    recipeInfo: (a, ids, opts = {}) => { asked.push([a.id, ids, {...opts}]); return facts.filter(f => (opts.professionId ? f.professionId === opts.professionId : f.id !== 'REC-NAIL')).map(f => ({...f, secret: 'x'})); },
    professionCheck: (a, prof) => (a?.id === 'A1' && prof === 'PROF-ALCHEMY' ? {options: [{kind: 'tool', key: 'herb'}, {kind: 'skill', key: 'arc'}], selected: 1} : null),
    grantRecipe: async (a, id) => { if (granted.includes(id)) return {ok: true, already: true, message: `${a.name} already knows it.`}; granted.push(id); return {ok: true, already: false, message: `${a.name} learned it.`}; }};
  const game = {modules: new Map([['ashen-gate-profession-ledger', {active: true, api: ledgerApi}]]), actors: new Map([['A1', actor]]), items: {contents: items},
    settings: {get: () => ({tools: {alchemy: 'herb'}})}, packs: []};
  const env = {dnd5e: {registry: {spellLists: {forType: (type, id) => (id === 'wizard' ? {uuids: new Set(['C.s.2'])} : null)}}}, CONFIG: {DND5E: {skills: {arc: {label: 'Arcana'}}}}};
  const src = createSources({game, env});
  const o = await src.options('crafting', 'A1', {cfg, period: {type: 'long', length: 2}, run: 1});
  assert.deepEqual(o.recipes.map(r => [r.id, r.effort, r.span]), [['REC-ROPE', 'short', 1]], 'activities and recipes that do not fit are left out');
  assert.deepEqual(Object.keys(o.recipes[0]).sort(), ['effort', 'id', 'kind', 'name', 'professionId', 'span', 'tier'], 'only the fields Downtime uses');
  assert.deepEqual(asked.at(-1), ['A1', null, {playerView: false}]);
  await src.options('crafting', 'A1', {cfg, period: {type: 'long', length: 2}, run: 1, playerView: true});
  assert.deepEqual(asked.at(-1), ['A1', null, {playerView: true}], 'a player\'s choices are asked for as that player sees them');
  assert.deepEqual(src.professionRecipes('PROF-ALCHEMY', 'A1').map(r => r.id), ['REC-CART', 'REC-ROPE', 'REC-SONG']);
  assert.deepEqual(asked.at(-1), ['A1', null, {professionId: 'PROF-ALCHEMY'}]);
  assert.equal((await src.options('scribing', 'A1', {cfg, period: {type: 'long', length: 2}, run: 2})).mode, 'free', 'no spells compendium: free text');
  assert.deepEqual(await src.craft('A1', 'REC-ROPE'), {ok: false, message: '[TEST] Ledger refused'}, 'never throws');
  assert.deepEqual(await src.useScroll('A1', 'S1'), {ok: true, message: 'Spell Scroll: [TEST] Ward was used up.'});
  assert.deepEqual(actor.updates, [{_id: 'S1', 'system.quantity': 1}]);
  actor.items[0].system.quantity = 1;
  await src.useScroll('A1', 'S1');
  assert.deepEqual(actor.deletes, ['S1']);
  const plan = src.checkFor({actorId: 'A1', profession: '[TEST] Alchemy', inputs: {professionId: 'PROF-ALCHEMY'}, check: {kind: 'research'}});
  assert.deepEqual(plan.options.map(x => x.key), ['herb', 'arc'], 'the Ledger\'s own professionCheck');
  assert.equal(plan.selected, 1);
  assert.deepEqual(src.checkFor({actorId: 'A1', inputs: {professionId: 'PROF-NONE'}, check: {kind: 'research'}}), {options: [], selected: 0}, 'no check named: the GM decides');
  assert.equal(src.checkFor({actorId: 'A1', check: {kind: 'scribing'}}).options[0].label, 'Arcana');
  assert.deepEqual(await src.giveRecipe('A1', 'REC-CART'), {ok: true, message: '[TEST] Mira learned it.'}, 'through the Ledger\'s grantRecipe');
  assert.equal((await src.giveRecipe('A1', 'REC-CART')).ok, false, 'already known');
  assert.deepEqual(actor.created, [], 'no recipe Item is made');
  delete ledgerApi.professionCheck; delete ledgerApi.grantRecipe; delete ledgerApi.recipeInfo;
  const older = await src.options('crafting', 'A1', {cfg, period: {type: 'long', length: 2}, run: 1});
  assert.deepEqual([older.mode, /Update the Profession Ledger/.test(older.note)], ['free', true], 'older Ledger: free text, the Manager flags on the Items are not read');
  assert.equal(src.professionRecipes('PROF-ALCHEMY', 'A1'), null);
  assert.deepEqual(src.checkFor({actorId: 'A1', inputs: {professionId: 'PROF-ALCHEMY'}, check: {kind: 'research'}}).options, [], 'older Ledger: no check');
  assert.match((await src.giveRecipe('A1', 'REC-ROPE')).message, /Update the Profession Ledger/);
  game.modules = new Map();
  assert.equal((await src.options('research', 'A1', {cfg, period: {type: 'long', length: 2}, run: 2})).mode, 'free', 'no Ledger: free text');
  assert.equal((await src.awardXp('A1', 'PROF-ALCHEMY', 1)).ok, false);
});

// ---------- N3: recipes through the Ledger's public recipeInfo, as the asking player may see them ----------
test('N3: a player\'s Crafting choices never carry a draft or GM-only recipe; the GM\'s own form may; the GM client re-checks the pick', async () => {
  const actor = {id: 'A1', name: '[TEST] Mira', items: [], system: {}};
  // A Ledger that applies its own rule: playerView hides drafts and GM-only recipes.
  const all = [{id: 'REC-TEST-ROPE', name: '[TEST] Rope', professionId: 'PROF-TEST', effort: 'short', kind: 'craft', hidden: false},
    {id: 'REC-TEST-DRAFT', name: '[TEST] Draft Brew', professionId: 'PROF-TEST', effort: 'short', kind: 'craft', hidden: true}];
  const ledger = {getProfessions: () => [], recipeInfo: (a, ids, {playerView = false} = {}) => all.filter(r => !playerView || !r.hidden).map(({hidden, ...r}) => r)};
  const game = {modules: new Map([['ashen-gate-profession-ledger', {active: true, api: ledger}]]), actors: new Map([['A1', actor], ['A2', {...actor, id: 'A2'}]]), items: {contents: []}, packs: []};
  const t = await presented(makeTable({sources: createSources({game, env: {}})}));
  const mine = await t.p1.service.options('A1', 'DT-ACT-CRAFTING');
  assert.deepEqual(mine.recipes.map(r => r.id), ['REC-TEST-ROPE']);
  assert.ok(!JSON.stringify(mine).includes('Draft Brew'), 'the draft never reaches the player');
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 1, recipeId: 'REC-TEST-DRAFT'}), /recipe your character knows/);
  assert.deepEqual((await t.gm.service.options('A1', 'DT-ACT-CRAFTING')).recipes.map(r => r.id), ['REC-TEST-DRAFT', 'REC-TEST-ROPE'], 'the GM planning for a character sees what the GM may see');
  const gmReq = await t.gm.service.request({actorId: 'A1', activityId: 'DT-ACT-CRAFTING', start: 1, recipeId: 'REC-TEST-DRAFT'});
  assert.equal(gmReq.status, 'approved');
});

test('N5: the lock token is new for each lock, gone after Unlock, never sent to other players, and a token from before an Unlock no longer works', async () => {
  const t = await presented(makeTable());
  await t.gm.service.lockCharacter('A1');
  await tick();
  const first = t.p1.pushes.filter(p => p.kind === 'lock').at(-1).payload.token;
  assert.equal(t.p2.pushes.some(p => p.kind === 'lock'), false);
  assert.ok(!JSON.stringify(t.p2.service.model()).includes(first), 'not in another player\'s model');
  assert.ok(!JSON.stringify(t.p1.service.model()).includes(first), 'not in the owner\'s model either');
  await t.gm.service.unlockCharacter('A1');
  const part = () => Object.values(t.settings.state.periods)[0].participants.find(p => p.actorId === 'A1');
  assert.equal(part().finalToken, undefined);
  await t.gm.service.lockCharacter('A1');
  await tick();
  const second = t.p1.pushes.filter(p => p.kind === 'lock').at(-1).payload.token;
  assert.notEqual(second, first);
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1, finalToken: first}), /locked/);
  const ok = await t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 1, span: 1, finalToken: second});
  assert.equal(Object.values(t.settings.state.periods)[0].requests[ok.id].inputs.finalToken, undefined, 'the token is never stored on the request');
  // A lock saved before tokens existed (finalUntil, no finalToken) lets nothing new through.
  delete part().finalToken;
  await assert.rejects(t.p1.service.request({actorId: 'A1', activityId: 'DT-ACT-WORKING', start: 2, span: 1, finalToken: second}), /locked/);
});
