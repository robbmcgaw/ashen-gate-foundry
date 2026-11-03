/** 0.55.1: sceneArt reads the V14 level first and touches the deprecated Scene#background only when a scene has no levels. Mocked scenes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneArt} from '../scripts/scene-match.mjs';

const trapped = extra => { const s = {...extra}; Object.defineProperty(s, 'background', {get() { throw new Error('Scene#background was read'); }}); return s; };
test('with levels, the first level supplies the art and Scene#background is never read', () => {
  assert.equal(sceneArt(trapped({levels: {contents: [{background: {src: 'maps/level.webp'}}]}})), 'maps/level.webp');
  assert.equal(sceneArt(trapped({levels: [{background: {src: ''}, textures: {background: {src: 'maps/tex.webp'}}}]})), 'maps/tex.webp');
  assert.equal(sceneArt(trapped({levels: [{textures: [{src: 'maps/list.webp'}]}]})), 'maps/list.webp');
  assert.equal(sceneArt(trapped({levels: [{}], img: 'maps/img.webp'})), 'maps/img.webp');
});
test('without levels, the legacy background is used; a throwing or odd scene gives an empty string', () => {
  assert.equal(sceneArt({background: {src: 'maps/old.webp'}}), 'maps/old.webp');
  assert.equal(sceneArt({levels: {contents: []}, background: {src: 'maps/old2.webp'}}), 'maps/old2.webp');
  assert.equal(sceneArt(trapped({})), '');
  assert.equal(sceneArt(null), ''); assert.equal(sceneArt({background: {src: 5}, img: 'maps/i.webp'}), 'maps/i.webp');
});
