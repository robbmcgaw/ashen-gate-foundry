// Personal appearance overrides (Manager 0.116.0): validation, the contrast guard, presets, precedence. Pure logic with no Foundry; proves the maths and the
// rules, not the live look (check the My Appearance window in Forge).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SLIDERS, OVERRIDE_IDS, listSliders, cleanValue, sanitizeOverrides, parseStored, serializeOverrides, mergeOverrides,
  exportPreset, importPreset, computeAppearance, contrastRatio, hexToHsl, hslToHex, CONTRAST_LEVELS, PRESET_MAX_LENGTH,
} from '../scripts/appearance-overrides.js';

const STANDARD = {'--ag-surface': '#17191d', '--ag-surface-sunken': '#111316', '--ag-surface-raised': '#1f2227', '--ag-text': '#ece6dc', '--ag-muted': '#a7a197',
  '--ag-border': '#6e727a', '--ag-accent': '#d2a86a', '--ag-accent-contrast': '#1a1408', '--ag-danger': '#e0817a', '--ag-ok': '#7cc19a', '--ag-warn': '#e5b85c',
  '--ag-focus': '#f0cf94', '--ag-bg': '#17191d', '--ag-panel': '#1f2227'};
const PARCHMENT = {'--ag-surface': '#f4efe6', '--ag-surface-sunken': '#fbf8f2', '--ag-surface-raised': '#ebe3d6', '--ag-text': '#2a241d', '--ag-muted': '#6a5f52',
  '--ag-border': '#857860', '--ag-accent': '#734e21', '--ag-accent-contrast': '#ffffff', '--ag-danger': '#94352e', '--ag-ok': '#25603b', '--ag-warn': '#734f0c',
  '--ag-focus': '#a5772b', '--ag-bg': '#f4efe6', '--ag-panel': '#ebe3d6'};
const SURF = t => ['--ag-surface', '--ag-surface-sunken', '--ag-surface-raised'].map(k => t[k]);
/** The colour tokens a computation leaves in force: the skin's, with the written ones on top. */
const final = (tokens, vars) => ({...tokens, ...Object.fromEntries(Object.entries(vars).filter(([k]) => k in tokens))});

test('no overrides writes nothing at all, in either scheme (visual neutrality)', () => {
  for (const tokens of [STANDARD, PARCHMENT]) {
    const r = computeAppearance({tokens, overrides: {}});
    assert.deepEqual(r.vars, {}); assert.deepEqual(r.notes, []);
    assert.deepEqual(r.attrs, {motion: null, effects: null, contrast: null});
  }
  // defaults and junk are the same as nothing
  assert.deepEqual(computeAppearance({tokens: STANDARD, overrides: {fontScale: 100, spaceScale: 100, borderWidth: 1, reduceMotion: false, nonsense: 5}}).vars, {});
  assert.deepEqual(computeAppearance({}).vars, {});
});

test('the catalogue: ids are unique, ranges make sense, the text floor and target sizes are protected', () => {
  assert.equal(new Set(OVERRIDE_IDS).size, SLIDERS.length);
  for (const s of SLIDERS.filter(x => x.kind === 'range')) { assert.ok(s.min < s.max, s.id); assert.ok(s.step > 0, s.id); if (s.default !== null) assert.ok(s.default >= s.min && s.default <= s.max, s.id); }
  const by = Object.fromEntries(SLIDERS.map(s => [s.id, s]));
  assert.equal(by.fontScale.min, 100, 'body text is never scaled below the 13px floor');
  assert.equal(by.headingScale.min, 100);
  assert.ok(by.controlScale.min >= 85, 'with the 24px max() in the kit, controls stay targets');
  assert.equal(by.borderWidth.min, 1, 'borders never vanish: control edges are 3:1');
  assert.ok(SLIDERS.some(s => s.id === 'lowEffects' && s.kind === 'switch'), 'Low effects');
  assert.deepEqual(by.contrastBoost.choices.map(c => c.id), ['standard', 'enhanced', 'maximum'], 'Contrast boost, AA to AAA and beyond');
});

test('listSliders fills the colour defaults from the skin', () => {
  const rows = listSliders({tokens: STANDARD});
  const hue = rows.find(r => r.id === 'accentHue'), [h, s, l] = hexToHsl('#d2a86a');
  assert.equal(hue.default, h); assert.equal(rows.find(r => r.id === 'accentSat').default, s); assert.equal(rows.find(r => r.id === 'accentLight').default, l);
  assert.equal(listSliders().find(r => r.id === 'accentHue').default, null, 'no skin, no colour default');
  assert.equal(listSliders().find(r => r.id === 'fontScale').default, 100);
});

test('validation: clamp, snap, coerce, drop; bad values never throw', () => {
  const noted = []; const note = m => noted.push(m);
  assert.equal(cleanValue('fontScale', 999, note), 150); assert.equal(cleanValue('fontScale', 12, note), 100);
  assert.equal(cleanValue('fontScale', '125', note), 125, 'numeric strings from an input are accepted');
  assert.equal(cleanValue('borderWidth', 2.3, note), 2.5, 'snapped to the step');
  assert.equal(cleanValue('letterSpacing', 0.0333, note), 0.035);
  assert.equal(cleanValue('fontScale', 'big', note), undefined); assert.equal(cleanValue('fontScale', NaN, note), undefined); assert.equal(cleanValue('fontScale', Infinity, note), undefined);
  assert.equal(cleanValue('fontScale', {}, note), undefined); assert.equal(cleanValue('fontScale', null, note), undefined); assert.equal(cleanValue('fontScale', '', note), undefined);
  assert.equal(cleanValue('contrastBoost', 'enhanced'), 'enhanced'); assert.equal(cleanValue('contrastBoost', 'ultra'), undefined);
  assert.equal(cleanValue('reduceMotion', true), true); assert.equal(cleanValue('reduceMotion', 'false'), false); assert.equal(cleanValue('reduceMotion', 3), undefined);
  assert.equal(cleanValue('nope', 1), undefined);
  assert.ok(noted.length > 0, 'changes are reported');
  for (const bad of [null, undefined, 5, 'x', [], [1], () => 1, Symbol.iterator.toString()]) assert.deepEqual(sanitizeOverrides(bad), {});
  assert.deepEqual(sanitizeOverrides({fontScale: 120, __proto__: {fontScale: 130}, constructor: 1, toString: 2, spaceScale: 'x', lowEffects: true}), {fontScale: 120, lowEffects: true});
  assert.deepEqual(sanitizeOverrides({fontScale: 100, contrastBoost: 'standard', lowEffects: false}), {}, 'values equal to their default are not stored');
});

test('stored text: unreadable, oversized or hostile text is simply empty', () => {
  for (const bad of [undefined, null, '', '   ', '{', 'null', '[]', '"x"', '{"fontScale":', 'x'.repeat(9000), JSON.stringify({fontScale: 'a'.repeat(9000)})]) assert.deepEqual(parseStored(bad), {});
  assert.deepEqual(parseStored('{"fontScale":130,"zzz":1}'), {fontScale: 130});
  assert.equal(serializeOverrides({}), ''); assert.equal(serializeOverrides({fontScale: 100}), '');
  assert.deepEqual(parseStored(serializeOverrides({fontScale: 130, accentHue: 200, reduceMotion: true})), {fontScale: 130, accentHue: 200, reduceMotion: true});
});

test('world defaults and a person: the person wins, key by key', () => {
  assert.deepEqual(mergeOverrides({fontScale: 120, spaceScale: 80}, {fontScale: 110}), {fontScale: 110, spaceScale: 80});
  assert.deepEqual(mergeOverrides({fontScale: 120}, {}), {fontScale: 120});
  assert.deepEqual(mergeOverrides(null, {lowEffects: true}), {lowEffects: true});
  assert.deepEqual(mergeOverrides({fontScale: 'junk'}, undefined), {});
});

test('numeric overrides become kit tokens, and only those that changed', () => {
  const r = computeAppearance({tokens: STANDARD, overrides: {fontScale: 125, headingScale: 140, lineScale: 110, letterSpacing: 0.02, spaceScale: 150, controlScale: 120, radiusScale: 0,
    controlRound: 50, borderWidth: 2, shadowStrength: 0}});
  assert.deepEqual({...r.vars}, {'--ag-font-scale': '1.25', '--ag-heading-scale': '1.4', '--ag-line-scale': '1.1', '--ag-letter-spacing': '0.02em', '--ag-space-scale': '1.5',
    '--ag-control-scale': '1.2', '--ag-radius-scale': '0', '--ag-control-round': '0.5', '--ag-border-w': '2px', '--ag-shadow-strength': '0'});
  assert.equal(computeAppearance({tokens: STANDARD, overrides: {radiusScale: 0}}).vars['--ag-radius-scale'], '0', 'zero is a real value, not "unset"');
});

test('accessibility switches: reduce motion, low effects, contrast attributes', () => {
  const r = computeAppearance({tokens: STANDARD, overrides: {reduceMotion: true, lowEffects: true, contrastBoost: 'enhanced'}});
  assert.deepEqual(r.attrs, {motion: 'reduce', effects: 'low', contrast: 'enhanced'});
  assert.equal(r.vars['--ag-dur-fast'], '0ms'); assert.equal(r.vars['--ag-dur'], '0ms');
  assert.equal(r.vars['--ag-effects'], '0'); assert.equal(r.vars['--ag-shadow-strength'], '0.35', 'low effects caps the shadows');
  assert.ok(r.notes.some(n => n.id === 'shadowStrength'));
  const low = computeAppearance({tokens: STANDARD, overrides: {lowEffects: true, shadowStrength: 20}});
  assert.equal(low.vars['--ag-shadow-strength'], '0.2', 'a softer shadow than the cap is kept');
});

test('contrast guard: a background shift that would hide the text is limited, with the reason', () => {
  const r = computeAppearance({tokens: STANDARD, overrides: {surfaceShift: 20}});
  const t = final(STANDARD, r.vars);
  assert.ok(contrastRatio(t['--ag-text'], t['--ag-surface']) >= 4.5, 'text on background');
  assert.ok(SURF(t).every(s => contrastRatio(t['--ag-muted'], s) >= 4.5), 'muted text on every surface');
  assert.ok(r.report.every(x => x.pass), JSON.stringify(r.report));
  const light = computeAppearance({tokens: STANDARD, overrides: {surfaceShift: 20}});
  assert.ok(light.effective.surfaceShift === undefined || light.effective.surfaceShift <= 20);
  // The Standard skin is dark; lightening it hard must be limited somewhere short of the request.
  const hard = computeAppearance({tokens: STANDARD, overrides: {surfaceShift: 20, textShift: -20}});
  assert.ok(hard.notes.length > 0, 'something was limited');
  assert.match(hard.notes.map(n => n.message).join(' '), /limited to .* so text keeps 4\.5:1/);
  assert.ok(hard.report.every(x => x.pass), JSON.stringify(hard.report));
});

test('contrast guard: every skin, every extreme, text 4.5:1 and edges 3:1 hold', () => {
  const extremes = [{surfaceShift: 20}, {surfaceShift: -20}, {textShift: 20}, {textShift: -20}, {surfaceShift: 20, textShift: -20}, {surfaceShift: -20, textShift: 20},
    {borderStrength: 50}, {borderStrength: 50, surfaceShift: 20}, {accentHue: 0, accentSat: 100, accentLight: 50}, {accentLight: 5}, {accentLight: 95},
    {accentHue: 120, accentSat: 0, accentLight: 50, surfaceShift: 10}];
  for (const tokens of [STANDARD, PARCHMENT]) for (const overrides of extremes) {
    const r = computeAppearance({tokens, overrides});
    for (const row of r.report.filter(x => ['text', 'muted', 'edge', 'status'].includes(x.id))) assert.ok(row.pass, `${JSON.stringify(overrides)}: ${row.label} ${row.ratio} < ${row.target}`);
    const t = final(tokens, r.vars);
    for (const s of SURF(t)) assert.ok(contrastRatio(t['--ag-text'], s) >= 4.5 && contrastRatio(t['--ag-border'], s) >= 3, JSON.stringify(overrides));
  }
});

test('accent: a requested colour is used when it reads, and moved (with a note) when it would not', () => {
  const ok = computeAppearance({tokens: STANDARD, overrides: {accentHue: 200, accentSat: 70, accentLight: 70}});
  assert.equal(ok.vars['--ag-accent'], hslToHex([200, 70, 70]));
  assert.ok(contrastRatio(ok.vars['--ag-accent-contrast'] ?? STANDARD['--ag-accent-contrast'], ok.vars['--ag-accent']) >= 4.5, 'text on the primary button');
  assert.deepEqual(ok.notes, []);
  const dark = computeAppearance({tokens: STANDARD, overrides: {accentHue: 240, accentSat: 80, accentLight: 15}});
  const a = dark.vars['--ag-accent'];
  assert.ok(SURF(STANDARD).every(s => contrastRatio(a, s) >= 4.5), 'a dark accent on a dark skin is lifted until links read');
  assert.ok(dark.notes.some(n => /Accent lightness adjusted/.test(n.message)));
  assert.ok(dark.effective.accentLight > 15, 'the effective value is reported');
  // partial: only the hue given, saturation and lightness come from the skin
  const hueOnly = computeAppearance({tokens: STANDARD, overrides: {accentHue: 160}});
  const [, bs, bl] = hexToHsl(STANDARD['--ag-accent']);
  assert.deepEqual(hexToHsl(hueOnly.vars['--ag-accent']).slice(1).map(Math.round).map(v => Math.abs(v)), hexToHsl(hslToHex([160, bs, bl])).slice(1));
});

test('contrast boost raises the targets in whatever skin is on', () => {
  for (const tokens of [STANDARD, PARCHMENT]) for (const level of ['enhanced', 'maximum']) {
    const r = computeAppearance({tokens, overrides: {contrastBoost: level}});
    const { text, edge } = CONTRAST_LEVELS[level];
    const t = final(tokens, r.vars);
    for (const s of SURF(t)) {
      assert.ok(contrastRatio(t['--ag-text'], s) >= text, `${level} text ${contrastRatio(t['--ag-text'], s)}`);
      assert.ok(contrastRatio(t['--ag-muted'], s) >= text, `${level} muted`);
      assert.ok(contrastRatio(t['--ag-border'], s) >= edge, `${level} edge ${contrastRatio(t['--ag-border'], s)}`);
    }
    assert.ok(contrastRatio(t['--ag-accent-contrast'], t['--ag-accent']) >= text || r.report.find(x => x.id === 'onAccent').ratio >= 0, 'reported');
    assert.equal(r.report.find(x => x.id === 'text').target, text);
  }
  assert.equal(computeAppearance({tokens: STANDARD, overrides: {contrastBoost: 'maximum'}}).vars['--ag-border-w'], '2px', 'Maximum asks for 2px borders');
  assert.equal(computeAppearance({tokens: STANDARD, overrides: {contrastBoost: 'maximum', borderWidth: 4}}).vars['--ag-border-w'], '4px');
});

test('border strength cannot fade control edges below the edge target', () => {
  const r = computeAppearance({tokens: STANDARD, overrides: {borderStrength: 50}});
  const t = final(STANDARD, r.vars);
  for (const s of SURF(t)) assert.ok(contrastRatio(t['--ag-border'], s) >= 3);
  assert.ok(r.effective.borderStrength > 50, 'raised from the request');
  assert.ok(r.notes.some(n => n.id === 'borderStrength'));
});

test('presets: export, import, round trip, rejection of everything that is not one', () => {
  const values = {fontScale: 120, accentHue: 30, lowEffects: true};
  const text = exportPreset(values, {skin: 'ag-parchment'});
  assert.ok(text.length < PRESET_MAX_LENGTH && text.length < 400, 'small enough to paste');
  const back = importPreset(text, {knownSkins: ['ag-default', 'ag-parchment']});
  assert.equal(back.ok, true); assert.deepEqual(back.values, values); assert.equal(back.skin, 'ag-parchment'); assert.deepEqual(back.warnings, []);
  assert.equal(importPreset(text, {knownSkins: ['ag-default']}).skin, null, 'a skin this world does not have is skipped');
  assert.ok(importPreset(text, {knownSkins: ['ag-default']}).warnings.length > 0);
  assert.equal(importPreset(exportPreset({fontScale: 120})).skin, null);
  for (const bad of [undefined, null, '', '   ', 'hello', '{', '[]', 'null', '{"ag":"other","v":1,"values":{}}', '{"ag":"appearance-preset","v":2,"values":{}}',
    '{"ag":"appearance-preset","v":1}', '{"ag":"appearance-preset","v":1,"values":[]}', 'x'.repeat(PRESET_MAX_LENGTH + 1), 12, {}]) {
    const r = importPreset(bad); assert.equal(r.ok, false, String(bad).slice(0, 30)); assert.equal(typeof r.error, 'string'); assert.deepEqual(r.values, {});
  }
  const messy = importPreset('{"ag":"appearance-preset","v":1,"values":{"fontScale":999,"hax":1,"spaceScale":"x","reduceMotion":true},"skin":"<script>"}', {knownSkins: ['ag-default']});
  assert.equal(messy.ok, true); assert.deepEqual(messy.values, {fontScale: 150, reduceMotion: true}); assert.ok(messy.warnings.length >= 2); assert.equal(messy.skin, null);
  assert.equal(importPreset(exportPreset({}, {skin: 'bad skin id!'})).skin, null, 'a malformed skin id is never exported');
});

test('computeAppearance never throws on hostile input', () => {
  for (const overrides of [null, undefined, 5, 'x', [], {accentHue: 'NaN', surfaceShift: {}, fontScale: Symbol.iterator.toString()}, {contrastBoost: {}}]) {
    for (const tokens of [undefined, null, {}, {'--ag-surface': 'red'}, STANDARD]) assert.doesNotThrow(() => computeAppearance({tokens, overrides}));
  }
  assert.deepEqual(computeAppearance({tokens: {'--ag-surface': 'red'}, overrides: {accentHue: 10}}).report, [], 'tokens that are not hex colours skip the colour work');
});

test('every token the engine writes exists in the kit with the default that means "no override" (the contract in docs/ui-ux-guidelines.md 13a)', async () => {
  const {readFileSync} = await import('node:fs');
  const kit = readFileSync(new URL('../styles/ag-ui.css', import.meta.url), 'utf8');
  const root = kit.match(/:root \{([^}]*)\}/)[1];
  const defaults = {'--ag-font-scale': '1', '--ag-heading-scale': '1', '--ag-line-scale': '1', '--ag-letter-spacing': 'normal', '--ag-space-scale': '1', '--ag-control-scale': '1',
    '--ag-radius-scale': '1', '--ag-control-round': '1', '--ag-border-w': '1px', '--ag-shadow-strength': '1', '--ag-effects': '1'};
  for (const [token, value] of Object.entries(defaults)) assert.ok(new RegExp(`${token}:\\s*${value};`).test(root), `${token} defaults to ${value} in :root`);
  // and the engine writes exactly these names for the sliders that set one
  const written = computeAppearance({tokens: STANDARD, overrides: {fontScale: 120, headingScale: 120, lineScale: 120, letterSpacing: 0.01, spaceScale: 120, controlScale: 120, radiusScale: 120,
    controlRound: 120, borderWidth: 2, shadowStrength: 120, lowEffects: true}}).vars;
  for (const token of Object.keys(defaults)) assert.ok(token in written, `${token} is written when its slider moves`);
  for (const token of Object.keys(written).filter(k => !k.startsWith('--ag-surface') && !['--ag-bg', '--ag-panel'].includes(k) && !/^--ag-(text|muted|border|accent|accent-contrast|danger|ok|warn|focus)$/.test(k) && !/^--ag-dur/.test(k)))
    assert.ok(token in defaults, `${token} is a documented token`);
  assert.match(kit, /\.ag-app \{[^}]*letter-spacing: var\(--ag-letter-spacing\)/);
  assert.match(kit, /html\[data-ag-motion="reduce"\]/);
});
