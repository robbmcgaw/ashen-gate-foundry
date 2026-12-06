// 0.94.0: the player dock layering tests lived here until 0.121.0, when General Manager's own dock was removed (the Dock module has its own).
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
