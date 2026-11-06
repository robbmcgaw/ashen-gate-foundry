// Slab (ag-slab) and Chrome 98 (ag-chrome-98): skin data in both modes, contrast (the skin's own accent and every accent the My Appearance
// engine offers), stylesheet scoping and rules, fonts, kit coverage. Mocked data and CSS text only; not live Foundry rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync, statSync} from 'node:fs';
import {SLAB} from '../scripts/skins/slab.js';
import {CHROME_98} from '../scripts/skins/chrome-98.js';
import {computeAppearance, contrastRatio} from '../scripts/appearance-overrides.js';
import {kitBlocks, checkSkinCoverage} from '../../../scripts/ui-lint.mjs';

const SKINS = [[SLAB, 'slab'], [CHROME_98, 'chrome-98']];
const ROLE = {surface: '--ag-surface', sunken: '--ag-surface-sunken', raised: '--ag-surface-raised', text: '--ag-text', muted: '--ag-muted', border: '--ag-border',
  accent: '--ag-accent', onAccent: '--ag-accent-contrast', danger: '--ag-danger', ok: '--ag-ok', warn: '--ag-warn', focus: '--ag-focus'};
const tokensOf = mode => Object.fromEntries(Object.entries(ROLE).map(([r, k]) => [k, mode[r]]));
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
const lum = c => { const [r, g, b] = c.map(lin); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
const mix = (a, b, p) => a.map((v, i) => v * p + b[i] * (1 - p));
const read = rel => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');

for (const [skin, name] of SKINS) {
  test(`${skin.id}: skin data shape`, () => {
    assert.match(skin.id, /^ag-[a-z0-9-]+$/);
    assert.match(skin.label, /^Ashen Gate — \S/);
    assert.ok(skin.description.length > 10);
    assert.doesNotMatch(skin.description, /alpha|beta|preview|\bnew\b/i);
    assert.ok(['dark', 'light'].includes(skin.defaultMode));
    assert.deepEqual(Object.keys(skin.modes).sort(), ['dark', 'light']);
    for (const mode of Object.values(skin.modes)) {
      assert.deepEqual(Object.keys(mode).sort(), Object.keys(ROLE).sort());
      for (const v of Object.values(mode)) assert.match(v, /^#[0-9a-f]{6}$/i);
    }
    assert.ok(skin.fonts.length >= 1 && skin.fonts.length <= 2);
    for (const f of skin.fonts) { assert.match(f.family, /^AG /); assert.match(f.file, /\.woff2$/); }
    for (const k of ['radiusScale', 'controlRound', 'borderW', 'shadowStrength', 'spaceScale', 'fontScale', 'headingScale', 'lineScale', 'letterSpacing']) assert.equal(typeof skin.scales[k], 'number', k);
    assert.equal(skin.scales.radiusScale, 0);
    assert.equal(skin.stylesheet, `styles/skins/${name}.css`);
  });
  test(`${skin.id}: light mode is light and dark mode is dark`, () => {
    assert.ok(lum(rgb(skin.modes.light.surface)) > .35);
    assert.ok(lum(rgb(skin.modes.dark.surface)) < .1);
  });
  for (const m of ['light', 'dark']) {
    test(`${skin.id} ${m}: contrast promises (text 4.5, edges and focus 3, accent button, soft-fill ink)`, () => {
      const t = skin.modes[m], c = k => rgb(t[k]), bad = [];
      for (const bg of ['surface', 'sunken', 'raised']) {
        for (const fg of ['text', 'muted', 'accent', 'danger', 'ok', 'warn']) if (ratio(c(fg), c(bg)) < 4.5) bad.push(`${fg}/${bg}`);
        if (ratio(c('focus'), c(bg)) < 3) bad.push(`focus/${bg}`);
        if (ratio(mix(c('text'), c('border'), .22), c(bg)) < 3) bad.push(`control edge/${bg}`);
        if (ratio(c('border'), c(bg)) < 3) bad.push(`border/${bg}`);
      }
      if (ratio(c('onAccent'), c('accent')) < 4.5) bad.push('on accent');
      for (const tone of ['accent', 'ok', 'warn', 'danger']) {
        if (ratio(mix(c(tone), c('text'), .8), mix(c(tone), c('raised'), .16)) < 4.5) bad.push(`${tone} ink on soft`);
      }
      // Chrome 98 Dark draws its title bar and selected rows as the accent mixed 45% into the sunken colour, with the text colour on it.
      if (skin.id === 'ag-chrome-98' && m === 'dark' && ratio(mix(c('accent'), c('sunken'), .45), c('text')) < 4.5) bad.push('title bar text');
      assert.deepEqual(bad, []);
    });
    test(`${skin.id} ${m}: every accent the engine offers stays readable or is refused with a note`, () => {
      const tokens = tokensOf(skin.modes[m]);
      let checked = 0;
      for (let hue = 0; hue < 360; hue += 30) for (const sat of [10, 60, 100]) for (const light of [10, 35, 50, 70, 90]) {
        const r = computeAppearance({tokens, overrides: {accentHue: hue, accentSat: sat, accentLight: light}});
        for (const row of r.report) {
          if (row.id === 'accent' || row.id === 'onAccent') assert.ok(row.pass || r.notes.some(n => n.id === 'accent'), `${hue}/${sat}/${light} ${row.id} ${row.ratio}`);
        }
        checked++;
      }
      assert.equal(checked, 12 * 3 * 5);
      const base = computeAppearance({tokens, overrides: {}});
      assert.ok(base.report.every(row => row.pass), JSON.stringify(base.report.filter(r => !r.pass)));
      assert.ok(contrastRatio(tokens['--ag-text'], tokens['--ag-surface']) >= 4.5);
    });
  }
  test(`${skin.id}: stylesheet is scoped, token-only and has both size sets`, () => {
    const css = read(skin.stylesheet), body = strip(css);
    assert.match(css, new RegExp(`html\\[data-ag-skin="${skin.id}"\\]`));
    assert.doesNotMatch(body, /@font-face|@import|@keyframes|animation\s*:|url\(|https?:/);
    assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b/, 'no hex colours: tokens only');
    for (const m of body.matchAll(/([^{}]+)\{/g)) for (const sel of m[1].trim().split(/,(?![^(]*\))/)) {
      assert.ok(/^(:where\()?html\[data-ag-skin="/.test(sel.trim()) && sel.includes(`"${skin.id}"`), sel);
    }
    assert.match(body, /\[data-ag-size="comfortable"\]\s*\{[^}]*--ag-control-h/);
    assert.match(body, /:not\(\[data-ag-size="comfortable"\]\)\s*\{[^}]*--ag-control-h/);
    for (const n of ['--ag-font-body', '--ag-font-display', '--ag-radius', '--ag-shadow', '--ag-space-3', '--ag-text-xs', '--ag-row-h', '--ag-control-h-sm']) assert.ok(body.includes(n), n);
    for (const n of ['--ag-font-scale', '--ag-space-scale', '--ag-control-scale', '--ag-border-w']) assert.ok(body.includes(n), `${n} keeps the slider working`);
  });
  test(`${skin.id}: type never below the kit's 13px floor, square corners, controls at least 24px`, () => {
    const body = strip(read(skin.stylesheet));
    for (const m of body.matchAll(/--ag-text-(?:xs|sm|md|lg|xl):\s*calc\(([\d.]+)px/g)) assert.ok(Number(m[1]) >= 13, m[0]);
    for (const m of body.matchAll(/--ag-control-h(?:-sm)?:\s*max\((\d+)px/g)) assert.ok(Number(m[1]) >= 24, m[0]);
    for (const k of ['sm', 'lg', 'window', 'control', 'field']) assert.match(body, new RegExp(`--ag-radius-${k}:\\s*0px`));
  });
  test(`${skin.id}: names every kit part, so the lint's coverage rule passes`, () => {
    const kitCss = read('styles/ag-ui.css');
    assert.deepEqual(checkSkinCoverage(kitCss, {[skin.stylesheet]: read(skin.stylesheet)}), []);
    assert.ok(kitBlocks(kitCss).size > 40);
  });
  test(`${skin.id}: font sheet, files, licences and size budget`, () => {
    const sheetPath = `styles/skins/${name}-fonts.css`;
    assert.equal(skin.fontSheet, sheetPath);
    const sheet = strip(read(sheetPath));
    assert.doesNotMatch(sheet.replace(/@font-face\s*\{[^}]*\}/g, ''), /\S/, 'only @font-face rules');
    const faces = [...sheet.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(m => m[1]);
    assert.equal(faces.length, skin.fonts.length);
    let bytes = 0;
    for (const face of faces) {
      assert.match(face, /font-display:\s*swap/);
      const fam = face.match(/font-family:\s*"([^"]+)"/)[1];
      assert.ok(skin.fonts.some(f => f.family === fam), fam);
      const url = face.match(/url\("([^"]+)"\)\s*format\("woff2"\)/)[1];
      assert.match(url, /^fonts\/[a-z0-9-]+\/[a-z0-9-]+\.woff2$/);
      const file = `styles/skins/${url}`;
      assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);
      bytes += statSync(new URL(`../${file}`, import.meta.url)).size;
    }
    assert.ok(bytes < 1.2 * 1024 * 1024, `fonts ${bytes} bytes`);
    const dir = new URL(`../styles/skins/fonts/${name}/`, import.meta.url);
    assert.ok(readFileSync(new URL(name === 'slab' ? 'OFL-bricolage-grotesque.txt' : 'OFL.txt', dir), 'utf8').includes('SIL OPEN FONT LICENSE'));
    for (const f of skin.fonts) assert.ok(skin.stylesheet && read(skin.stylesheet).includes(f.family), `stack names ${f.family}`);
  });
}
test('Slab: hard offset shadows with no blur, 3px edges, press-down guarded for reduced motion', () => {
  const body = strip(read('styles/skins/slab.css'));
  assert.match(body, /--agx-edge:\s*max\(3px, var\(--ag-border-w\)\)/);
  assert.match(body, /--ag-shadow-sm:\s*var\(--agx-off\) var\(--agx-off\) 0 var\(--agx-shc\)/);
  assert.match(body, /--agx-off:\s*calc\(4px \* var\(--ag-shadow-strength\)\)/);
  assert.match(body, /:active:not\(:disabled\)\s*\{[^}]*translate\(/);
  assert.match(body, /:not\(\[data-ag-motion="reduce"\]\)[^{]*\{[^}]*transition/);
  assert.match(body, /text-transform:\s*uppercase/);
  assert.match(body, /\.window-header\s*\{[^}]*background-color:\s*var\(--ag-accent\)/);
});
test('Chrome 98: no motion, bevels from inset shadows, compact density 0.85, title bar', () => {
  const body = strip(read('styles/skins/chrome-98.css'));
  assert.match(body, /--ag-dur:\s*0ms/);
  assert.match(body, /--ag-dur-fast:\s*0ms/);
  assert.doesNotMatch(body, /transition\s*:/);
  assert.match(body, /--agx-raised:\s*inset/);
  assert.match(body, /--agx-pressed:\s*inset/);
  assert.match(body, /--agx-sunken:\s*inset/);
  assert.match(body, /--ag-space-3:\s*calc\(8px/);
  assert.match(body, /\.window-header\s*\{[^}]*background-color:\s*var\(--agx-bar\)/);
  assert.equal(CHROME_98.scales.spaceScale, 85);
});
