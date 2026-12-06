import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {snapPoint, tidyPolyline, suggestDoors, coveredBy, buildWalls, wallData, segmentsCross} from '../scripts/walls.mjs';
import {mapSource, isVideo, analysisPlan, gridInfo, sceneRect, addWallsTool, existingSegments, autoWallIds, TOOL_NAME} from '../scripts/scene.mjs';
import {sanitizeOptions} from '../scripts/detect.mjs';

const MODULE_VERSION = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8')).version;

test('snapPoint snaps to the grid step from the origin, or rounds when off', () => {
  assert.deepEqual(snapPoint([137, 262], {step: 50, origin: [0, 0]}), [150, 250]);
  assert.deepEqual(snapPoint([137, 262], {step: 50, origin: [10, 10]}), [160, 260]);
  assert.deepEqual(snapPoint([137.04, 262.96], {step: 0}), [137, 263]);
});

test('tidyPolyline drops repeats and straight-through points', () => {
  assert.deepEqual(tidyPolyline([[0, 0], [0, 0], [50, 0], [100, 0], [100, 50]]), [[0, 0], [100, 0], [100, 50]]);
  // A doubling back is a real corner, not straight-through.
  assert.deepEqual(tidyPolyline([[0, 0], [100, 0], [50, 0]]), [[0, 0], [100, 0], [50, 0]]);
});

test('segmentsCross ignores touching ends', () => {
  assert.equal(segmentsCross([0, 0], [10, 10], [0, 10], [10, 0]), true);
  assert.equal(segmentsCross([0, 0], [10, 0], [10, 0], [10, 10]), false);
});

test('suggestDoors finds a one-square gap in a straight wall, not a corner or a wide opening', () => {
  const wall = [{a: [0, 0], b: [200, 0]}, {a: [300, 0], b: [500, 0]}];
  const doors = suggestDoors(wall, 100);
  assert.equal(doors.length, 1);
  assert.deepEqual([doors[0].a, doors[0].b], [[200, 0], [300, 0]]);
  // Three squares wide: not a door.
  assert.equal(suggestDoors([{a: [0, 0], b: [200, 0]}, {a: [500, 0], b: [700, 0]}], 100).length, 0);
  // Ends that are a square apart but the walls turn away (an L corner seen across): not a door.
  assert.equal(suggestDoors([{a: [0, 0], b: [200, 0]}, {a: [300, 100], b: [300, 300]}], 100).length, 0);
  // A gap already closed by a wall through it: not a door.
  assert.equal(suggestDoors([...wall, {a: [200, 0], b: [300, 0]}], 100).length, 0);
});

test('coveredBy spots a segment lying on an existing wall', () => {
  const existing = [{a: [0, 0], b: [1000, 0]}];
  assert.equal(coveredBy({a: [100, 5], b: [400, -5]}, existing, 20), true);
  assert.equal(coveredBy({a: [100, 0], b: [100, 300]}, existing, 20), false);
});

test('buildWalls skips walls already there and counts them', () => {
  const lines = [{points: [[0, 0], [100, 0], [100, 100]], closed: false, freeEnds: 2}];
  const opts = sanitizeOptions({snap: 'off', minLength: 0, doors: false});
  const out = buildWalls(lines, {placement: {x: 0, y: 0, scale: 1}, grid: {size: 100}, options: opts, existing: [{a: [0, 0], b: [100, 0]}]});
  assert.equal(out.walls.length, 1);
  assert.equal(out.skipped, 1);
  const all = buildWalls(lines, {placement: {x: 0, y: 0, scale: 1}, grid: {size: 100}, options: {...opts, skipExisting: false}, existing: [{a: [0, 0], b: [100, 0]}]});
  assert.equal(all.walls.length, 2);
});

test('buildWalls drops short loose bits but keeps short runs joined at both ends', () => {
  const opts = sanitizeOptions({snap: 'off', minLength: 0.5, doors: false});
  const t = {placement: {x: 0, y: 0, scale: 1}, grid: {size: 100}, options: opts};
  assert.equal(buildWalls([{points: [[0, 0], [30, 0]], freeEnds: 1}], t).walls.length, 0);
  assert.equal(buildWalls([{points: [[0, 0], [30, 0]], freeEnds: 0}], t).walls.length, 1);
});

test('buildWalls places image points on the scene with offset and per-axis scale', () => {
  const opts = sanitizeOptions({snap: 'off', minLength: 0, doors: false});
  const out = buildWalls([{points: [[10, 10], [20, 10]], freeEnds: 0}], {placement: {x: 500, y: 300, scale: 2, scaleY: 3}, grid: {size: 100}, options: opts});
  assert.deepEqual(out.walls[0], {a: [520, 330], b: [540, 330], door: false});
});

test('wallData flags every wall with the batch and sets doors and the level', () => {
  const d = wallData([{a: [0, 0], b: [100, 0], door: false}, {a: [100, 0], b: [200, 0], door: true}], {moduleId: 'm', batch: 'B1', doorType: 1, levelId: 'L2'});
  assert.deepEqual(d[0], {c: [0, 0, 100, 0], door: 0, flags: {m: {batch: 'B1'}}, levels: ['L2']});
  assert.equal(d[1].door, 1);
  assert.ok(!('levels' in wallData([{a: [0, 0], b: [1, 1]}], {moduleId: 'm', batch: 'B'})[0]));
});

test('mapSource reads the viewed level, then the first, then the old scene field', () => {
  const l1 = {id: 'a', background: {src: 'maps/a.webp'}}, l2 = {id: 'b', background: {src: 'maps/b.webp', offsetX: 10, offsetY: -5}};
  const scene = {levels: {contents: [l1, l2]}, firstLevel: l1, initialLevel: l1};
  assert.deepEqual(mapSource(scene, l2), {src: 'maps/b.webp', offsetX: 10, offsetY: -5, levelId: 'b', multiLevel: true});
  assert.equal(mapSource(scene, null).src, 'maps/a.webp');
  const one = {levels: {contents: [{id: 'x', background: {src: 'maps/x.png'}}]}};
  assert.deepEqual(mapSource(one, null), {src: 'maps/x.png', offsetX: 0, offsetY: 0, levelId: null, multiLevel: false});
  assert.equal(mapSource({background: {src: 'old.jpg'}}).src, 'old.jpg');
  assert.equal(mapSource({levels: {contents: [{id: 'x', background: {src: ''}}]}}), null);
  assert.equal(mapSource(null), null);
});

test('isVideo spots video backgrounds', () => {
  assert.equal(isVideo('maps/a.webm'), true);
  assert.equal(isVideo('maps/a.webp'), false);
});

test('analysisPlan scales to the wanted detail and never above the image', () => {
  // 4000 px image on a 4000 px scene, 100 px squares, 16 px per square wanted: read at 640 px.
  const p = analysisPlan({image: {width: 4000, height: 3000}, rect: {x: 250, y: 200, width: 4000, height: 3000}, gridSize: 100, detail: 16});
  assert.equal(p.width, 640);
  assert.equal(p.height, 480);
  assert.ok(Math.abs(p.gridPx - 16) < 0.01);
  assert.deepEqual([p.placement.x, p.placement.y], [250, 200]);
  assert.equal(p.placement.scale, 6.25);
  // Small image (50 px per square): asking for more detail than it has reads it at full size.
  const s = analysisPlan({image: {width: 1000, height: 1000}, rect: {x: 0, y: 0, width: 2000, height: 2000}, gridSize: 100, detail: 80});
  assert.equal(s.width, 1000);
  // A huge image is capped.
  const big = analysisPlan({image: {width: 20000, height: 20000}, rect: {x: 0, y: 0, width: 20000, height: 20000}, gridSize: 100, detail: 40, maxPixels: 1_000_000});
  assert.ok(big.width * big.height <= 1_000_000);
});

test('gridInfo: square grids snap from the grid corner, hex grids are marked', () => {
  assert.deepEqual(gridInfo({grid: {size: 140, type: 1}}, {getTopLeftPoint: () => ({x: 280, y: 140})}, {x: 300, y: 150}), {size: 140, hex: false, origin: [280, 140]});
  assert.equal(gridInfo({grid: {size: 100, type: 2}}, {}, {x: 0, y: 0}).hex, true);
  assert.deepEqual(sceneRect({sceneRect: {x: 1, y: 2, width: 3, height: 4}}), {x: 1, y: 2, width: 3, height: 4});
  assert.deepEqual(sceneRect({sceneX: 5, sceneY: 6, sceneWidth: 7, sceneHeight: 8}), {x: 5, y: 6, width: 7, height: 8});
});

test('addWallsTool adds one GM button to the V14 Walls tools, and nothing for players', () => {
  let opened = 0;
  const controls = {walls: {tools: {select: {name: 'select'}, walls: {name: 'walls'}}}};
  assert.equal(addWallsTool(controls, {isGM: false, onOpen: () => opened++}), false);
  assert.equal(addWallsTool(controls, {isGM: true, onOpen: () => opened++}), true);
  const tool = controls.walls.tools[TOOL_NAME];
  assert.equal(tool.button, true);
  assert.equal(tool.order, 2);
  tool.onChange();
  assert.equal(opened, 1);
  assert.equal(addWallsTool(controls, {isGM: true, onOpen: () => {}}), false, 'never added twice');
  const legacy = [{name: 'walls', tools: []}];
  assert.equal(addWallsTool(legacy, {isGM: true, onOpen: () => {}}), true);
  assert.equal(legacy[0].tools[0].name, TOOL_NAME);
});

test('existingSegments and autoWallIds read scene walls', () => {
  const walls = [{id: 'w1', c: [0, 0, 100, 0], flags: {}}, {id: 'w2', c: [0, 0, 0, 100], flags: {m: {batch: 'B'}}}, {id: 'w3', c: [1, 1, 2, 2], flags: {m: {batch: 'C'}}}];
  assert.deepEqual(existingSegments(walls)[0], {a: [0, 0], b: [100, 0]});
  assert.deepEqual(autoWallIds(walls, 'm'), ['w2', 'w3']);
  assert.deepEqual(autoWallIds(walls, 'm', 'C'), ['w3']);
});

test('module.json download URL names its version', () => {
  const m = JSON.parse(fs.readFileSync(new URL('../module.json', import.meta.url), 'utf8'));
  assert.ok(m.download.endsWith(`ashen-gate-auto-walls-v${MODULE_VERSION}/ashen-gate-auto-walls.zip`));
});

import {squareUp} from '../scripts/walls.mjs';

test('squareUp makes nearly level and upright walls exact, corners included', () => {
  const ring = squareUp([[0, 0], [100, 2], [101, 100], [-1, 99], [0, 0]], {closed: true});
  assert.equal(ring[0][1], ring[1][1], 'top is level');
  assert.equal(ring[1][0], ring[2][0], 'right is upright');
  assert.equal(ring[2][1], ring[3][1], 'bottom is level');
  assert.equal(ring[3][0], ring[0][0], 'left is upright (wraps round)');
  assert.deepEqual(ring[4], ring[0]);
  // A real diagonal is left alone.
  assert.deepEqual(squareUp([[0, 0], [100, 100]]), [[0, 0], [100, 100]]);
});

test('a wall lying along a longer one is dropped', () => {
  const opts = sanitizeOptions({snap: 'off', minLength: 0, doors: false});
  const t = {placement: {x: 0, y: 0, scale: 1}, grid: {size: 100}, options: opts};
  const out = buildWalls([{points: [[0, 0], [0, 500]], freeEnds: 0}, {points: [[0, 200], [0, 300]], freeEnds: 0}], t);
  assert.equal(out.walls.length, 1);
});
