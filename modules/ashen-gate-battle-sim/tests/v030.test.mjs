import test from 'node:test';
import assert from 'node:assert/strict';
import {createFoundryWorld} from '../scripts/foundry-world.mjs';
import {createEngine} from '../scripts/engine.mjs';
import {buildReport, summaryText} from '../scripts/report.mjs';
import {fullReportText, describeOption} from '../scripts/report-text.mjs';
import {windowHtml, runHtml, hpBand, hpBar, bannerHtml} from '../scripts/view.mjs';
import {normalizeSetup} from '../scripts/plan.mjs';
import {creature, fakeWorld, setupFor, sword, bite, multi, breath} from './fake-world.mjs';

globalThis.foundry = globalThis.foundry ?? {applications: {api: {ApplicationV2: class {}}}};

// ---------- death saves, per side ----------
function rig({type = 'character', mode = 'auto', hp = 10, max = 10, death = {success: 0, failure: 0}, damage = 4, crit = false, important = false} = {}) {
  const calls = [];
  const mkActor = (id, t, hpv, extra = {}) => { const a = {id, name: id, type: t, system: {attributes: {hp: {value: hpv, max, temp: 0}, ac: {value: 5}, movement: {speeds: {walk: 30}}, death: {...death}}, abilities: {}, traits: {important}}, items: new Map(), statuses: new Set(), ...extra};
    a.applyDamage = async (d, o) => { const dmg = d.reduce((n, x) => n + x.value, 0) * (o.multiplier ?? 1); a.system.attributes.hp.value = Math.max(0, a.system.attributes.hp.value - dmg); };
    a.calculateDamage = (d, o) => ({amount: d.reduce((n, x) => n + x.value, 0) * (o.multiplier ?? 1)});
    a.toggleStatusEffect = async (s, o) => { calls.push(['status', id, s, o?.active]); if (o?.active === false) a.statuses.delete(s); else a.statuses.add(s); };
    a.update = async u => { calls.push(['update', id, u]); for (const [k, v] of Object.entries(u)) if (k === 'system.attributes.death.failure') a.system.attributes.death.failure = v; };
    return a; };
  const att = mkActor('att', 'npc', 30), vic = mkActor('vic', type, hp);
  const activity = {id: 'a1', async use() { return {ok: true}; }, async rollAttack() { return [{total: 30, isCritical: crit, isFumble: false}]; }, async rollDamage() { return [{total: damage, options: {type: 'slashing'}}]; }, damage: {parts: [1]}};
  att.items.set('i1', {system: {activities: new Map([['a1', activity]])}});
  const td = (id, a) => ({id, name: id, actor: a, x: 0, y: 0, width: 1, height: 1, actorLink: false});
  const scene = {id: 'S', tokens: new Map([['att', td('att', att)], ['vic', td('vic', vic)]]), grid: {distance: 5, getOffset: () => ({i: 0, j: 0}), getTopLeftPoint: () => ({x: 0, y: 0}), getCenterPoint: () => ({x: 0, y: 0})}};
  const world = createFoundryWorld({scene, parts: [{tokenId: 'att', side: 'a', params: {}}, {tokenId: 'vic', side: 'b', deathSaves: mode, params: {}}], rules: {}, env: {CONFIG: {DND5E: {healingTypes: {}}}}});
  const hit = () => world.perform('att', {itemId: 'i1', activityId: 'a1', kind: 'attack', key: 'k', avg: 5}, 'vic');
  const state = async () => (await world.creatures()).find(c => c.id === 'vic');
  return {world, hit, state, calls, vic};
}

test('Automatic: an ordinary NPC dies at 0 HP; a player character falls unconscious and is dying', async () => {
  const npc = rig({type: 'npc', hp: 3, damage: 4}); await npc.hit();
  assert.equal((await npc.state()).state, 'dead');
  assert.ok(npc.calls.some(c => c[0] === 'status' && c[2] === 'dead'));
  const pc = rig({type: 'character', hp: 3, damage: 4}); await pc.hit();
  const s = await pc.state();
  assert.equal(s.state, 'down'); assert.equal(s.deathSaves, true);
  assert.ok(pc.calls.some(c => c[0] === 'status' && c[2] === 'unconscious' && c[3] === true));
  assert.ok(!pc.calls.some(c => c[2] === 'dead'));
});
test('Automatic follows dnd5e important NPCs; Always and Never override the actor type', async () => {
  const boss = rig({type: 'npc', important: true, hp: 3}); await boss.hit();
  assert.equal((await boss.state()).state, 'down');
  const never = rig({type: 'character', mode: 'never', hp: 3}); await never.hit();
  assert.equal((await never.state()).state, 'dead');
  const always = rig({type: 'npc', mode: 'always', hp: 3}); await always.hit();
  const s = await always.state();
  assert.equal(s.state, 'down'); assert.equal(s.deathSaves, true);
});
test('massive damage kills outright: what is left after reaching 0 HP is at least the maximum', async () => {
  const r = rig({hp: 5, max: 10, damage: 15}); await r.hit();   // 15 - 5 = 10 >= 10
  assert.equal((await r.state()).state, 'dead');
  const near = rig({hp: 5, max: 10, damage: 14}); await near.hit();  // 9 left over
  assert.equal((await near.state()).state, 'down');
});
test('damage at 0 HP is a failed death save, two for a critical hit, and at least the maximum kills', async () => {
  const one = rig({hp: 0, death: {success: 1, failure: 0}, damage: 3}); await one.hit();
  assert.equal((await one.state()).death.failure, 1);
  const crit = rig({hp: 0, death: {success: 0, failure: 0}, damage: 3, crit: true}); await crit.hit();
  assert.equal((await crit.state()).death.failure, 2);
  const third = rig({hp: 0, death: {success: 0, failure: 2}, damage: 1}); await third.hit();
  assert.equal((await third.state()).state, 'dead');
  const huge = rig({hp: 0, max: 10, damage: 10}); await huge.hit();
  assert.equal((await huge.state()).state, 'dead');
});
test('three successes make a creature stable (down but no more rolls); three failures dead', async () => {
  const st = rig({hp: 0, death: {success: 3, failure: 1}, damage: 0});
  assert.equal((await st.state()).state, 'stable');
  assert.equal((await rig({hp: 0, death: {success: 0, failure: 3}}).state()).state, 'dead');
});
test('a death save that rolls a natural 20 brings the creature back; the engine skips stable creatures and rolls for dying ones', async () => {
  const hero = creature('a1', 'Hero', 'a', {i: 0, j: 0}, {hp: 0, state: 'down', deathSaves: true});
  const stable = creature('a2', 'Stable', 'a', {i: 3, j: 0}, {hp: 0, state: 'stable', deathSaves: true});
  const foe = creature('b1', 'Foe', 'b', {i: 0, j: 15}, {hp: 500, maxHp: 500, ac: 40});
  const guard = creature('a3', 'Guard', 'a', {i: 6, j: 0}, {hp: 900, maxHp: 900, ac: 40});
  const w = fakeWorld([hero, stable, guard, foe]);
  let saves = [];
  w.deathSave = async id => { saves.push(id); return {total: 20, outcome: 'revived', successes: 0, failures: 0}; };
  const { events } = await createEngine({world: w, setup: setupFor(['a', 'b'], {roundCap: 1}), speed: () => 'instant'}).run();
  assert.deepEqual(saves, ['a1']);
  assert.ok(events.some(e => e.kind === 'deathSave' && e.outcome === 'revived'));
});

// ---------- three sides, banners, panel ----------
test('a three-way fight: everyone not on your side is an enemy, and the last side standing wins', async () => {
  const a = creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 60, maxHp: 60}), b = creature('b1', 'B', 'b', {i: 0, j: 2}, {hp: 3, maxHp: 3}), c = creature('c1', 'C', 'c', {i: 3, j: 0}, {hp: 3, maxHp: 3});
  const w = fakeWorld([a, b, c], {rolls: Array(60).fill(15)});
  const { events, result } = await createEngine({world: w, setup: setupFor(['a', 'b', 'c'], {roundCap: 10}), speed: () => 'instant'}).run();
  assert.equal(result.winner, 'a');
  const r = buildReport(events);
  assert.deepEqual(r.sides.map(s => s.key)[0], 'a', 'the winner banner comes first');
  assert.deepEqual(r.sides.map(s => s.status), ['Winner', 'Defeated', 'Defeated']);
});
test('banner data: standing, damage, kills, rounds survived, first to fall, most damage; draw and fled statuses', async () => {
  const a = creature('a1', '[TEST] Bran', 'a', {i: 0, j: 1}, {hp: 40, maxHp: 40}), b = creature('b1', '[TEST] Goblin', 'b', {i: 0, j: 0}, {hp: 6, maxHp: 6});
  const { events } = await createEngine({world: fakeWorld([a, b], {rolls: Array(30).fill(15)}), setup: setupFor(), speed: () => 'instant'}).run();
  const r = buildReport(events);
  const [win, lose] = r.sides;
  assert.equal(win.status, 'Winner'); assert.equal(lose.status, 'Defeated');
  assert.equal(win.kills, 1); assert.ok(win.dealt >= 6); assert.equal(win.mvp.name, '[TEST] Bran');
  assert.equal(lose.firstFall.name, '[TEST] Goblin'); assert.ok(lose.survived <= r.rounds);
  assert.equal(win.creatures[0].maxHp, 40);
  const html = bannerHtml(win, r);
  assert.match(html, /<span class="ag-badge ag-badge--ok">Winner<\/span>/);
  assert.match(html, /bsim-side--a/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /Most damage<\/dt><dd>\[TEST\] Bran/);
  const cap = createEngine({world: fakeWorld([creature('a1', 'A', 'a', {i: 0, j: 0}, {hp: 900, maxHp: 900, ac: 40}), creature('b1', 'B', 'b', {i: 0, j: 1}, {hp: 900, maxHp: 900, ac: 40})], {rolls: Array(90).fill(2)}), setup: setupFor(['a', 'b'], {roundCap: 2}), speed: () => 'instant'});
  assert.deepEqual(buildReport((await cap.run()).events).sides.map(s => s.status), ['Draw', 'Draw']);
  const text = summaryText(r);
  assert.match(text, /Side A \(Winner\): 1 of 1 standing/);
  assert.match(text, /MVP: \[TEST\] Bran/);
});
test('Results opens with one banner per side, winner first, with text statuses', () => {
  const rep = {winner: 'b', winnerName: 'Ashen', rounds: 3, reason: 'x', stopped: false, skipped: 0, skippedTable: [], writes: [], timeline: [],
    sides: [{key: 'b', name: 'Ashen', status: 'Winner', standing: 1, dealt: 9, taken: 2, kills: 1, survived: 3, firstFall: null, mvp: {name: 'Brood', dealt: 9}, creatures: [{name: 'Brood', hp: 5, maxHp: 10, state: 'up', dealt: 9, taken: 2, hits: 1, misses: 0, crits: 0, healGiven: 0, kills: 1}]},
      {key: 'a', name: 'Party', status: 'Defeated', standing: 0, dealt: 2, taken: 9, kills: 0, survived: 2, firstFall: {name: 'Bran', round: 2}, mvp: null, creatures: [{name: 'Bran', hp: 0, maxHp: 20, state: 'stable', dealt: 2, taken: 9, hits: 1, misses: 1, crits: 0, healGiven: 0, kills: 0}]}]};
  const html = windowHtml({version: '0.8.0', tab: 'results', subtab: 'scene', speed: 'watch', draft: normalizeSetup({}, []), tokens: [], counts: {}, dirty: false, running: false, run: {status: 'finished', round: 3, events: []}, report: rep, scene: null, simScenes: [], blocked: '', runBlocked: ''});
  assert.ok(html.indexOf('aria-label="Ashen, Winner"') < html.indexOf('aria-label="Party, Defeated"'));
  assert.match(html, />Winner<\/span>/); assert.match(html, />Defeated<\/span>/);
  assert.match(html, /Stable/);
  assert.match(html, /Copy full report/); assert.match(html, /Download report/); assert.match(html, /Copy summary/);
});
test('health bars say the state in words: Healthy, Bloodied, Critical, Down, Stable, Dead, Fled', () => {
  assert.deepEqual([hpBand(10, 10), hpBand(5, 10), hpBand(2, 10), hpBand(0, 10)], ['healthy', 'bloodied', 'critical', 'critical']);
  const w = (state, hp = 5) => hpBar({name: 'X', hp, maxHp: 10, tempHp: 3, state});
  assert.match(w('up', 10), />Healthy</); assert.match(w('up', 5), />Bloodied</); assert.match(w('up', 2), />Critical</);
  assert.match(w('down', 0), />Down</); assert.match(w('stable', 0), />Stable</); assert.match(w('dead', 0), />Dead</); assert.match(w('fled'), />Fled</);
  assert.match(w('up', 5), /5\/10 \+3 temp/);
  assert.match(w('up', 5), /aria-valuenow="5"/);
});
test('Run views: grouped by side, state words, conditions and concentration with text, no raw ids, in all three layouts', () => {
  const list = [
    {id: 'rawid1', name: '[TEST] Bran', side: 'a', img: 'bran.webp', hp: 12, maxHp: 20, tempHp: 0, ac: 16, state: 'up', statuses: ['prone', 'concentrating'], initiative: 9},
    {id: 'rawid2', name: '[TEST] Mira', side: 'a', img: '', hp: 0, maxHp: 15, tempHp: 0, ac: 12, state: 'down', statuses: [], initiative: 17, death: {success: 1, failure: 2}},
    {id: 'rawid3', name: '[TEST] Goblin', side: 'b', img: '', hp: 0, maxHp: 7, tempHp: 0, ac: 13, state: 'dead', statuses: [], initiative: 12}];
  const draft = normalizeSetup({sides: [{key: 'a', name: 'Party'}, {key: 'b', name: 'Ashen'}]}, []);
  for (const view of ['ladder', 'armies', 'table']) {
    const html = runHtml({run: {status: 'running', round: 2, events: []}, draft, combatants: list, activeId: 'rawid1', view, speed: '1x', statusInfo: id => ({name: id === 'prone' ? 'Prone' : id, img: 'prone.svg'})});
    assert.ok(html.indexOf('Party') < html.indexOf('Ashen') || view === 'ladder', `${view}: sides in order`);
    for (const w of ['Acting', 'Down', 'Dead', 'Concentrating', 'Prone', 'Death saves: 1 of 3 successes, 2 of 3 failures', 'AC 16', '[TEST] Mira']) assert.ok(html.includes(w), `${view}: ${w}`);
    assert.match(html, view === 'table' ? /Init 17/ : /Initiative 17/);
    assert.doesNotMatch(html, /rawid/);
  }
  const empty = runHtml({run: {status: 'idle', round: 0, events: []}, draft, combatants: [], view: 'ladder'});
  assert.match(empty, /Nothing has run yet/);
});
test('the Sides tab has the disposition table and the death save choice; the Creatures tab can follow a disposition or sit out', () => {
  const draft = normalizeSetup({}, ['t1']);
  const ctx = {version: '0.8.0', tab: 'setup', subtab: 'sides', speed: 'watch', draft, tokens: [], counts: {}, dispCounts: {'-1': 2, 1: 3}, dirty: false, running: false, run: {status: 'idle', round: 0, events: []}, report: null, scene: {id: 'S', name: 'x', sim: {kind: 'copy'}}, simScenes: [], blocked: '', runBlocked: ''};
  const sides = windowHtml(ctx);
  for (const w of ['Token dispositions', 'Hostile', 'Neutral', 'Friendly', 'Secret', 'data-bind="disp:hostile"', 'data-bind="sideDeath:a"', 'Sits out', 'Never: everyone on this side dies at 0 HP']) assert.ok(sides.includes(w), w);
  const creatures = windowHtml({...ctx, subtab: 'creatures', tokens: [{id: 't1', name: '[TEST] Goblin', actorName: 'Goblin', hp: '7/7', ac: 13, speed: 30, disposition: -1, usable: [], skipped: [], problem: '', side: 'b'}]});
  assert.match(creatures, /Follow disposition \(Side B\)/);
  assert.match(creatures, /<option value="out">Sits out<\/option>/);
});

// ---------- full report ----------
test('the full report has every section in order, with Why inline, and nothing cut off', async () => {
  const a = creature('a1', '[TEST] Beast', 'a', {i: 0, j: 1}, {hp: 60, maxHp: 60, options: [bite, sword, multi, breath]});
  const b = creature('b1', '[TEST] Foe', 'b', {i: 0, j: 0}, {hp: 400, maxHp: 400, ac: 12, skipped: [{name: 'Parry', reason: 'Reactions other than opportunity attacks are not used in this version.'}]});
  const setup = {...setupFor(), dispositions: {friendly: 'a', hostile: 'b', neutral: '', secret: ''}, assignments: {}};
  setup.sides[0].deathSaves = 'never'; setup.sides[0].params = {target: 'nearest', stance: 'aggressive', spells: 'conserve', prefer: 'any', healBelow: 35, fleeAt: 0};
  const meta = {date: '2026-11-03', sceneName: '[Sim] [TEST] Arena', foundry: '14.367', dnd5e: '6.0.6', modules: {'ashen-gate-battle-sim': '0.8.0', 'ashen-gate-manager': '0.109.0'}};
  const { events } = await createEngine({world: fakeWorld([a, b], {rolls: Array(400).fill(15)}), setup, speed: () => 'instant', meta}).run();
  const report = buildReport(events);
  const text = fullReportText({events, report});
  const order = ['BATTLE SIM FULL REPORT', 'Date: 2026-11-03', 'Scene: [Sim] [TEST] Arena', 'Foundry: 14.367   dnd5e: 6.0.6', 'ashen-gate-manager 0.109.0', 'SETUP', 'Speed: instant', 'Round limit: 30', 'Never: everyone on this side dies at 0 HP', 'ROSTER', 'Multiattack (', 'Ash Gout: save', 'Skipped:', 'Parry [Not supported in this version]: Reactions', 'RESULTS', 'Side A (', 'Skipped actions', 'FULL RUNNING LOG', '=== Round 1 ===', "-- [TEST] Beast's turn --", 'Why:'];
  let at = -1;
  for (const marker of order) { const i = text.indexOf(marker, at + 1); assert.ok(i > at, `missing or out of order: ${marker}`); at = i; }
  const attackLines = events.filter(e => e.kind === 'attack').length;
  assert.equal((text.match(/ vs AC /g) ?? []).length, attackLines, 'every attack is in the log');
  assert.match(text, /End of round 1: /);
  assert.ok(text.endsWith('\n') || text.length > 500);
  assert.match(describeOption({name: 'Ash Gout', kind: 'save', slot: 'action', saveAbility: 'con', saveDc: 15, onSave: 'half', area: {shape: 'cone', size: 30, origin: 'self'}, avg: 27, range: 0, melee: false}), /area: 30 ft cone, from the creature; average damage 27/);
  assert.match(fullReportText({events, report, truncated: true}), /stored log is shorter than the run/);
});

// ---------- app: copy fallback, download, health bars on copies only ----------
test('Copy full report falls back to a selectable text box when the clipboard refuses; Download saves the same text', async () => {
  const { BattleSimApp } = await import('../scripts/app.mjs');
  const events = [{kind: 'start', sides: [{key: 'a', name: 'A'}], creatures: [], meta: {}}, {kind: 'end', winner: null, reason: 'x', round: 1}];
  const saved = [], shown = [];
  const mk = clip => new BattleSimApp({}, {env: {game: {user: {isGM: true, id: 'u'}, scenes: [], combats: [], users: []}, canvas: {scene: {name: 'Arena', id: 's', tokens: []}}, navigator: {clipboard: clip}, ui: {notifications: {info: m => shown.push(m)}}, foundry: {utils: {saveDataToFile: (...a) => saved.push(a)}}}, api: () => ({lastRun: () => null, readSetup: () => ({})})});
  const ok = mk({writeText: async t => { shown.push(`copied ${t.length}`); }});
  ok.run = {events, status: 'finished', round: 1}; ok.report = buildReport(events);
  await ok.dispatch('copy-full', {});
  assert.ok(shown.some(m => /^copied \d+/.test(m)));
  await ok.dispatch('download-report', {});
  assert.equal(saved[0][1], 'text/plain'); assert.match(saved[0][2], /^battle-sim-report-arena\.txt$/); assert.match(saved[0][0], /^BATTLE SIM FULL REPORT/);
  const refuse = mk({writeText: async () => { throw new Error('denied'); }});
  refuse.run = ok.run; refuse.report = ok.report;
  let dialog = '';
  globalThis.foundry.applications.api.DialogV2 = {prompt: async o => { dialog = o.content; }};
  await refuse.dispatch('copy-full', {});
  assert.match(dialog, /<textarea class="bsim-copybox" readonly/); assert.match(dialog, /BATTLE SIM FULL REPORT/);
});

// ---------- Multiattack data check ----------
import {multiattackProblems} from '../scripts/foundry-world.mjs';
import {checkRoster} from '../scripts/api.mjs';
const featItem = (name, flag, extra = {}) => ({id: name, name, type: 'feat', flags: flag ? {'ashen-gate-battle-sim': {multiattack: flag}} : {}, system: {activities: new Map(), ...extra}});
const actorWith = (name, items) => ({name, items, system: {}});

test('the check names every Multiattack / Extra Attack feature that lacks valid data, by name or identifier, and never guesses', () => {
  const bite = featItem('Bite'), claw = featItem('Claw');
  const ok = actorWith('Good', [bite, claw, featItem('Multiattack', {options: [[{attack: 'Bite', count: 1}, {any: ['claw'], count: 2}]]})]);
  assert.deepEqual(multiattackProblems(ok), []);
  const rows = [
    multiattackProblems(actorWith('A', [bite, featItem('Multiattack')])),
    multiattackProblems(actorWith('B', [bite, featItem('Multi-attack')])),
    multiattackProblems(actorWith('C', [bite, featItem('Extra ATTACK')])),
    multiattackProblems(actorWith('D', [bite, featItem('Whatever', null, {identifier: 'extra-attack'})])),
    multiattackProblems(actorWith('E', [bite, featItem('Multiattack', {options: [[{attack: 'Bite', count: 9}]]})])),
    multiattackProblems(actorWith('F', [bite, featItem('Multiattack', {options: [[{attack: 'Bite', count: 1}, {attack: 'Tail', count: 1}]]})])),
    multiattackProblems(actorWith('G', [featItem('Multiattack', {options: [[{attack: 'Multiattack', count: 1}]]})]))];
  assert.deepEqual(rows.map(r => r.length), [1, 1, 1, 1, 1, 1, 1]);
  assert.match(rows[0][0].problem, /no flags\.ashen-gate-battle-sim\.multiattack data/);
  assert.match(rows[4][0].problem, /not valid/);
  assert.match(rows[5][0].problem, /does not have: Tail/);
  assert.match(rows[6][0].problem, /does not have: Multiattack/, 'a feature cannot name itself');
  assert.deepEqual(multiattackProblems(actorWith('No feature', [bite])), []);
});

test('checkRoster is read-only and accepts a scene, an actor or a list; rows carry the hint', () => {
  const bad = actorWith('Brood', [featItem('Bite'), featItem('Multiattack')]);
  const good = actorWith('Fine', [featItem('Bite')]);
  const scene = {tokens: new Map([['t1', {name: '[TEST] Brood A', actor: bad}], ['t2', {name: 'Fine', actor: good}]])};
  const rows = checkRoster(scene);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].creature, '[TEST] Brood A'); assert.equal(rows[0].feature, 'Multiattack');
  assert.match(rows[0].hint, /Add the flag to the creature's Multiattack item; the format is in Help\./);
  assert.equal(checkRoster([bad, good]).length, 1);
  assert.equal(checkRoster(bad)[0].creature, 'Brood');
  assert.deepEqual(checkRoster(null), []);
});

test('the check shows in Setup, at the top of Results, in both summaries, and the API refuses non-GMs', async () => {
  const ctx = {version: '0.8.0', tab: 'setup', subtab: 'creatures', speed: 'watch', draft: normalizeSetup({}, []), tokens: [], counts: {}, dirty: false, running: false, run: {status: 'idle', round: 0, events: []}, report: null, scene: {id: 'S', name: 'x', sim: {kind: 'copy'}}, simScenes: [], blocked: '', runBlocked: '',
    multiRows: [{creature: '[TEST] Brood', feature: 'Multiattack', problem: 'it has no flags.ashen-gate-battle-sim.multiattack data'}]};
  const html = windowHtml(ctx);
  assert.match(html, /Needs Multiattack data/); assert.match(html, /\[TEST\] Brood: Multiattack, it has no flags/);
  assert.match(html, /Add the flag to the creature&#39;s Multiattack item; the format is in Help\./);
  const start = {kind: 'start', sides: [{key: 'a', name: 'A'}, {key: 'b', name: 'B'}], creatures: [{id: 'x', name: '[TEST] Brood', side: 'a', hp: 5, maxHp: 5, ac: 10, multi: [{feature: 'Multiattack', problem: 'it has no flags.ashen-gate-battle-sim.multiattack data'}], options: [], skipped: []}]};
  const report = buildReport([start, {kind: 'end', winner: null, reason: 'x', round: 1}]);
  assert.deepEqual(report.needsMulti.map(n => n.creature), ['[TEST] Brood']);
  assert.match(windowHtml({...ctx, tab: 'results', report: {...report, timeline: [], writes: []}}), /Needs Multiattack data:<\/strong> \[TEST\] Brood/);
  assert.match(summaryText(report), /Needs Multiattack data: \[TEST\] Brood/);
  assert.match(fullReportText({events: [start, {kind: 'end', winner: null, reason: 'x', round: 1}], report}), /NEEDS MULTIATTACK DATA:\n\s+Multiattack: it has no flags/);
  const { createApi } = await import('../scripts/api.mjs');
  globalThis.game = {user: {isGM: false}};
  assert.throws(() => createApi({open() {}}).checkRoster([]), /Only the GM/);
  delete globalThis.game;
});
