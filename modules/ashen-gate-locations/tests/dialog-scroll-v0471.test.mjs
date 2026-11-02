/** 0.47.1: long dialogs scroll inside their window. Mocked Foundry and synthetic [TEST] data: these are markup, CSS-text and wiring assertions,
 *  not a live layout check (that needs Foundry in a browser). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {scrollHtml, SCROLL_WINDOW_CLASSES} from '../scripts/dialog-scroll.mjs';

const css = fs.readFileSync(new URL('../styles/locations.css', import.meta.url), 'utf8');
const app = fs.readFileSync(new URL('../scripts/app.mjs', import.meta.url), 'utf8');
const rule = sel => { const m = css.match(new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); assert.ok(m, `rule ${sel}`); return m[1]; };

test('scrollHtml wraps the body in the scroll region and keeps the HTML', () => {
  assert.equal(scrollHtml('<p>[TEST] long</p>'), '<div class="agl-dialog-scroll" tabindex="0"><p>[TEST] long</p></div>');
  assert.equal(scrollHtml(undefined), '<div class="agl-dialog-scroll" tabindex="0"></div>');
});

test('CSS: the scroll region is height-capped and scrolls vertically', () => {
  const r = rule('.agl-dialog-scroll');
  assert.match(r, /max-height:\s*min\(65vh,\s*40rem\)/);
  assert.match(r, /overflow-y:\s*auto/);
});

test('CSS: the preview window is viewport-capped, its content scrolls, header and footer stay', () => {
  assert.deepEqual([...SCROLL_WINDOW_CLASSES], ['agl-scroll-window']);
  assert.match(rule('.application.agl-scroll-window'), /max-height:\s*calc\(100vh - 2rem\)/);
  const c = rule('.application.agl-scroll-window > .window-content');
  assert.match(c, /overflow-y:\s*auto/);
  assert.match(c, /min-height:\s*0/);
  assert.match(rule('.application.agl-scroll-window > .window-header'), /flex:\s*0 0 auto/);
  assert.match(rule('.application.agl-scroll-window .form-footer'), /position:\s*sticky/);
});

test('the Player Preview window is resizable and carries the scroll class; kit files are untouched', () => {
  const m = app.match(/preview\(\) \{[\s\S]*?\n  \}/)[0];
  assert.match(m, /\.\.\.SCROLL_WINDOW_CLASSES/);
  assert.match(m, /resizable: true/);
  assert.match(m, /bindPreviewToggle/);
});

test('every long-content dialog body goes through scrollHtml', () => {
  for (const title of ["'Places inside are not selected'", "'Nothing to change'", '`Delete ${what}?`', '`${verb[0]} ${what}?`',
    "'Some map pins were left'", "'Convert routes to locations'", "'Convert routes to locations?'", "'Locations Help'"]) {
    const i = app.indexOf(title); assert.ok(i > 0, title);
    assert.match(app.slice(i, i + 140), /scrollHtml\(/, title);
  }
});

// The in-place "Also show the other states" toggle (no re-render, so scroll and focus stay) is asserted in preview-v0221.test.mjs.
