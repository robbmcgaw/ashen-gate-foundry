// 0.94.0: the player dock layering (the NPC Codex query tests that lived here went with the NPC Codex in 0.104.0).
// Mocked Foundry and CSS text checks: proves logic and wiring, not the live V14 stacking. Synthetic [TEST] data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = p => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

// 0.104.0: the NPC Codex query handler (and its tests) went with the NPC Codex; players ask Codex's own handler.
test('Manager registers no query handler any more; only Codex (People) does', () => {
  assert.doesNotMatch(read('../scripts/main.js').replace(/\/\/.*$/gm, ''), /CONFIG\.queries/);
  for (const dir of fs.readdirSync(new URL('../../', import.meta.url))) {
    const scripts = new URL(`../../${dir}/scripts/`, import.meta.url);
    if (!fs.existsSync(scripts)) continue;
    for (const f of fs.readdirSync(scripts).filter(f => /\.(m?js)$/.test(f))) {
      const src = fs.readFileSync(new URL(f, scripts), 'utf8');
      const hits = (src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').match(/CONFIG\.queries/g) ?? []).length;
      if (hits) assert.ok(dir !== 'ashen-gate-manager', `${dir}/${f} registers a query handler`);
    }
  }
});

// ---------- dock layering
const css = read('../styles/player-dock.css');
const rule = sel => { const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.[\]()*+?^$|\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); return m?.[1] ?? null; };
const tierOf = () => Number(css.match(/--agm-dock-z:\s*(\d+)/)[1]);

test('dock: a z-index tier above the window counter, below tooltips (9999) and notifications (99999); not absurd', () => {
  const dock = rule('.agm-dock');
  assert.match(dock, /position:\s*fixed/);
  assert.match(dock, /z-index:\s*var\(--agm-dock-z,\s*5000\)/);
  assert.ok(tierOf() > 100 + 1000, 'well above --z-index-window (100) plus a long session of bring-to-front steps');
  assert.ok(tierOf() < 9999, 'under Foundry tooltips (9999)');
  for (const m of css.matchAll(/z-index:\s*(\d+)\b/g)) assert.ok(Number(m[1]) < 9999, `z-index ${m[1]}`);
  assert.doesNotMatch(css, /z-index:\s*(?:\d{5,}|2147\d+)/);
});

test('dock: minimized lowers it back to the old tier so it can be covered', () => {
  const min = rule('.agm-dock[data-minimized="true"]');
  assert.match(min, /z-index:\s*30\b/);
  assert.ok(css.indexOf('.agm-dock[data-minimized="true"] { z-index: 30; }') > css.indexOf('.agm-dock {'));
});

test('dock: Foundry dialogs (class "dialog") sit one step above the dock, only while the dock is drawn', () => {
  const m = css.match(/body\[data-agm-dock-corner\] \.application\.dialog \{\s*z-index:\s*calc\(var\(--agm-dock-z,\s*5000\) \+ 1\) !important;\s*\}/);
  assert.ok(m, 'dialog rule present and scoped to body[data-agm-dock-corner]');
  assert.ok(tierOf() + 1 < 9999);
});

test('dock: never blocks pointer events outside its own box (no full-screen layer, no pointer-events hacks, fixed to a corner)', () => {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of bare.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/(^|,)\s*(body[^,]*\s)?\.agm-dock(\[[^\]]*\])*\s*(,|$)/.test(m[1]) || /#scene-controls/.test(m[1])) continue;
    assert.doesNotMatch(m[2], /pointer-events|inset:\s*0|width:\s*100(vw|%)|height:\s*100(vh|%)/, m[1].trim());
  }
  const dock = rule('.agm-dock');
  assert.doesNotMatch(dock, /pointer-events|inset|width:\s*100|height:\s*100/);
  assert.match(css, /\.agm-dock\[data-corner="top-left"\] \{ top:/);
});

test('dock: layering is CSS only (no polling, no hooks into bringToFront, no wrapped core methods)', () => {
  const js = read('../scripts/player-dock.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(js, /bringToFront|zIndex|setInterval|requestAnimationFrame/);
});

