/**
 * Ashen Gate General Manager: personal appearance overrides (ag-appearance/1 additions, Manager 0.116.0).
 *
 * Pure functions, no Foundry globals. A skin (appearance.js) gives base colour tokens; a person's overrides (sliders, accent colour,
 * contrast boost...) are validated here, run through a contrast guard, and turned into CSS variables for <html>. The kit
 * (styles/ag-ui.css 2.6.0) reads the scale variables; with no override nothing is written and every window looks as it did.
 *
 * Nothing here throws on bad input: an unknown key is dropped, a number is clamped and snapped, a wrong type is ignored.
 */

// ---------------------------------------------------------------------------------------------------------------------------------
// Colour maths (WCAG 2.x relative luminance)
// ---------------------------------------------------------------------------------------------------------------------------------
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const HEX = /^#[0-9a-f]{6}$/i;
export const hexToRgb = h => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
export const rgbToHex = a => '#' + a.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const luminance = hex => { const [r, g, b] = hexToRgb(hex).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
export const contrastRatio = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const mixHex = (a, b, t) => { const A = hexToRgb(a), B = hexToRgb(b); return rgbToHex(A.map((v, i) => v + (B[i] - v) * t)); };
export function hexToHsl(hex) {
  const [r, g, b] = hexToRgb(hex).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0, s = 0; const l = (mx + mn) / 2;
  if (d) { s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  return [Math.round(h) % 360, Math.round(s * 100), Math.round(l * 100)];
}
export function hslToHex([h, s, l]) {
  s = clamp(s, 0, 100) / 100; l = clamp(l, 0, 100) / 100; h = ((h % 360) + 360) % 360;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex([f(0), f(8), f(4)].map(v => v * 255));
}
const shiftL = (hex, delta) => { if (!delta) return hex; const [h, s, l] = hexToHsl(hex); return hslToHex([h, s, clamp(l + delta, 0, 100)]); };
/** Moves `fg` toward black or white (whichever the background is far from) until it reaches `target` against `bg`; unchanged when it already does. */
function ensure(fg, bg, target) {
  if (contrastRatio(fg, bg) >= target) return fg;
  const to = luminance(bg) > .4 ? '#000000' : '#ffffff';
  for (let x = .04; x <= 1.0001; x += .04) { const c = mixHex(fg, to, x); if (contrastRatio(c, bg) >= target) return c; }
  return to;
}
const ensureAll = (fg, bgs, target) => { let c = fg; for (let pass = 0; pass < 3; pass++) for (const bg of bgs) c = ensure(c, bg, target); return c; };
const minRatio = (fg, bgs) => Math.min(...bgs.map(bg => contrastRatio(fg, bg)));
const floor1 = n => Math.floor(n * 10) / 10;

// ---------------------------------------------------------------------------------------------------------------------------------
// The catalogue
// ---------------------------------------------------------------------------------------------------------------------------------
export const OVERRIDES_CONTRACT = 'ag-appearance/1';
export const PRESET_VERSION = 1;
export const CONTRAST_LEVELS = Object.freeze({
  standard: Object.freeze({id: 'standard', label: 'Standard (AA)', text: 4.5, edge: 3, minBorder: 1, hint: 'Text 4.5:1, control edges 3:1, as every skin is built.'}),
  enhanced: Object.freeze({id: 'enhanced', label: 'Boosted (AAA text)', text: 7, edge: 4.5, minBorder: 1, hint: 'Text 7:1 and control edges 4.5:1.'}),
  maximum: Object.freeze({id: 'maximum', label: 'Maximum', text: 12, edge: 7, minBorder: 2, hint: 'Text 12:1, control edges 7:1 and borders at least 2px.'}),
});
export const CONTRAST_IDS = Object.freeze(Object.keys(CONTRAST_LEVELS));
export const SLIDER_GROUPS = Object.freeze([
  Object.freeze({id: 'colours', label: 'Colours'}),
  Object.freeze({id: 'type', label: 'Type & size'}),
  Object.freeze({id: 'spacing', label: 'Spacing & shape'}),
  Object.freeze({id: 'accessibility', label: 'Accessibility'}),
]);
const num = (id, group, label, min, max, step, unit, def, hint) => Object.freeze({id, group, kind: 'range', label, min, max, step, unit, default: def, hint});
/**
 * Every personal setting. `kind` is range (a number), choice (one of `choices`) or switch (boolean). A range whose default is null has no
 * fixed default: it starts from the skin (the colour sliders), and listSliders({tokens}) fills it in for the skin being shown.
 */
export const SLIDERS = Object.freeze([
  num('accentHue', 'colours', 'Accent hue', 0, 359, 1, '°', null, 'The colour of buttons, links and highlights.'),
  num('accentSat', 'colours', 'Accent saturation', 0, 100, 1, '%', null),
  num('accentLight', 'colours', 'Accent lightness', 5, 95, 1, '%', null, 'Kept light or dark enough to read.'),
  num('surfaceShift', 'colours', 'Background lightness', -20, 20, 1, 'pts', 0, 'Lighter or darker windows and panels.'),
  num('textShift', 'colours', 'Text lightness', -20, 20, 1, 'pts', 0, 'Lighter or darker text.'),
  num('fontScale', 'type', 'Text size', 100, 150, 1, '%', 100, 'Text never goes below the 13px floor.'),
  num('headingScale', 'type', 'Heading size', 100, 160, 1, '%', 100),
  num('lineScale', 'type', 'Line height', 90, 140, 1, '%', 100),
  num('letterSpacing', 'type', 'Letter spacing', 0, .12, .005, 'em', 0),
  num('spaceScale', 'spacing', 'Padding and gaps', 50, 200, 1, '%', 100),
  num('controlScale', 'spacing', 'Control height', 85, 150, 1, '%', 100, 'Buttons and fields never go below 24px.'),
  num('radiusScale', 'spacing', 'Corner radius', 0, 200, 1, '%', 100),
  num('controlRound', 'spacing', 'Control corners', 0, 200, 1, '%', 100, '100% is how the skin draws them; 0% is square.'),
  num('borderWidth', 'spacing', 'Border width', 1, 4, .5, 'px', 1),
  num('borderStrength', 'spacing', 'Border strength', 50, 100, 1, '%', 100, 'Kept strong enough to see control edges.'),
  num('shadowStrength', 'spacing', 'Shadow strength', 0, 200, 1, '%', 100),
  Object.freeze({id: 'contrastBoost', group: 'accessibility', kind: 'choice', label: 'Contrast boost', default: 'standard', choices: CONTRAST_IDS.map(id => ({id, label: CONTRAST_LEVELS[id].label, hint: CONTRAST_LEVELS[id].hint})),
    hint: 'Raises the contrast of text and control edges in whatever skin you use.'}),
  Object.freeze({id: 'reduceMotion', group: 'accessibility', kind: 'switch', label: 'Reduce motion', default: false, hint: 'Turns off transitions in Ashen Gate windows. Your system setting is respected either way.'}),
  Object.freeze({id: 'lowEffects', group: 'accessibility', kind: 'switch', label: 'Low effects', default: false, hint: 'Turns off backdrop blur and glow, and softens shadows. Helps slower computers.'}),
]);
const BY_ID = Object.freeze(Object.fromEntries(SLIDERS.map(s => [s.id, s])));
export const OVERRIDE_IDS = Object.freeze(SLIDERS.map(s => s.id));
const decimals = step => (String(step).split('.')[1] ?? '').length;

/** [{id, group, kind, label, min, max, step, unit, default, hint, choices?}] for a settings screen; colour defaults come from `tokens` (a skin's base tokens). */
export function listSliders({tokens} = {}) {
  const acc = tokens?.['--ag-accent'] && HEX.test(tokens['--ag-accent']) ? hexToHsl(tokens['--ag-accent']) : null;
  return SLIDERS.map(s => {
    const out = {...s};
    if (s.default === null && acc) out.default = s.id === 'accentHue' ? acc[0] : s.id === 'accentSat' ? acc[1] : acc[2];
    return out;
  });
}

// ---------------------------------------------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------------------------------------------
/** One value for one id: the clean value, or undefined to drop it. `note` collects what was changed. */
export function cleanValue(id, value, note = () => {}) {
  const def = BY_ID[id];
  if (!def) return undefined;
  if (def.kind === 'range') {
    const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    if (typeof n !== 'number' || !Number.isFinite(n)) { note(`${def.label}: not a number, ignored`); return undefined; }
    const snapped = Math.round(clamp(n, def.min, def.max) / def.step) * def.step;
    const out = Number(clamp(snapped, def.min, def.max).toFixed(decimals(def.step)));
    if (out !== n) note(`${def.label}: ${n} became ${out}`);
    return out;
  }
  if (def.kind === 'choice') {
    if (def.choices.some(c => c.id === value)) return value;
    note(`${def.label}: unknown choice, ignored`); return undefined;
  }
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 'false') return value === 'true';
  note(`${def.label}: must be on or off, ignored`); return undefined;
}
/** A plain object of known ids with clean values. A value equal to a fixed default is dropped (unset and default are the same thing). */
export function sanitizeOverrides(raw, note = () => {}) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw)) {
    if (!Object.hasOwn(BY_ID, id)) { note(`${id}: unknown setting, ignored`); continue; }
    if (value === null || value === undefined) continue;
    const v = cleanValue(id, value, note);
    if (v === undefined) continue;
    if (BY_ID[id].default !== null && v === BY_ID[id].default) continue;
    out[id] = v;
  }
  return out;
}
/** Settings are stored as a JSON string. Anything unreadable is an empty set of overrides. */
export function parseStored(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 8000) return {};
  try { return sanitizeOverrides(JSON.parse(text)); } catch { return {}; }
}
export const serializeOverrides = overrides => { const clean = sanitizeOverrides(overrides); return Object.keys(clean).length ? JSON.stringify(clean) : ''; };
/** The world's defaults with the person's own values on top, key by key. */
export const mergeOverrides = (world, user) => sanitizeOverrides({...sanitizeOverrides(world), ...sanitizeOverrides(user)});

// ---------------------------------------------------------------------------------------------------------------------------------
// Presets (a short JSON string a player can copy and paste)
// ---------------------------------------------------------------------------------------------------------------------------------
export const PRESET_MAX_LENGTH = 4000;
export function exportPreset(overrides, {skin} = {}) {
  const preset = {ag: 'appearance-preset', v: PRESET_VERSION};
  if (typeof skin === 'string' && /^[a-z0-9-]{1,40}$/.test(skin)) preset.skin = skin;
  preset.values = sanitizeOverrides(overrides);
  return JSON.stringify(preset);
}
/** {ok, values, skin, warnings, error}. Never throws. Unknown settings are skipped with a warning; numbers are clamped. */
export function importPreset(text, {knownSkins = null} = {}) {
  const warnings = [];
  const fail = error => ({ok: false, values: {}, skin: null, warnings, error});
  if (typeof text !== 'string' || !text.trim()) return fail('Paste a preset first.');
  if (text.length > PRESET_MAX_LENGTH) return fail('That preset is too long to be one of ours.');
  let data;
  try { data = JSON.parse(text); } catch { return fail('That is not a preset. Copy one with Copy preset.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.ag !== 'appearance-preset') return fail('That is not an Ashen Gate appearance preset.');
  if (data.v !== PRESET_VERSION) return fail('That preset comes from a different version and cannot be read.');
  if (!data.values || typeof data.values !== 'object' || Array.isArray(data.values)) return fail('That preset has no settings in it.');
  const values = sanitizeOverrides(data.values, w => warnings.push(w));
  let skin = null;
  if (typeof data.skin === 'string') {
    if (!knownSkins || knownSkins.includes(data.skin)) skin = data.skin; else warnings.push('The skin in this preset is not available here, so your skin was kept.');
  }
  return {ok: true, values, skin, warnings, error: null};
}

// ---------------------------------------------------------------------------------------------------------------------------------
// The guard and the variables
// ---------------------------------------------------------------------------------------------------------------------------------
const SURFACES = ['--ag-surface', '--ag-surface-sunken', '--ag-surface-raised'];
const TONES = ['--ag-danger', '--ag-ok', '--ag-warn'];
export const DEFAULT_FOR = id => BY_ID[id]?.default;

/**
 * computeAppearance({tokens, overrides}) -> {vars, attrs, effective, notes, report}
 *  tokens     the skin's base colour tokens (hex).
 *  overrides  a person's (merged) overrides; validated again here.
 *  vars       CSS custom properties to write on <html>: colour tokens that changed, and the scale tokens that are not at their default.
 *             Empty when there is nothing to override.
 *  attrs      data-ag-* attributes to set (null removes): motion, effects, contrast.
 *  effective  the values actually used after the guard (a requested value that was limited shows its limited value).
 *  notes      [{id, message}] one per clamp ("Background lightness limited to 6 so text keeps 4.5:1 contrast.").
 *  report     [{id, label, ratio, target, pass}] the contrast readout of the colours in use.
 *  colours    {accent, onAccent, surface, text, border} as hex, for a readout (null when the skin gives no colours).
 */
export function computeAppearance({tokens, overrides = {}} = {}) {
  const o = sanitizeOverrides(overrides);
  const base = {};
  for (const [k, v] of Object.entries(tokens ?? {})) if (typeof v === 'string' && HEX.test(v)) base[k] = v.toLowerCase();
  const level = CONTRAST_LEVELS[o.contrastBoost] ?? CONTRAST_LEVELS.standard;
  const notes = [], vars = {}, effective = {...o};
  const note = (id, message) => notes.push({id, message});
  const haveColours = SURFACES.concat(['--ag-text', '--ag-muted', '--ag-border', '--ag-accent']).every(k => base[k]);
  const attrs = {motion: o.reduceMotion ? 'reduce' : null, effects: o.lowEffects ? 'low' : null, contrast: level.id === 'standard' ? null : level.id};

  // ---- numeric scales (nothing is written for a value at its default) ----
  const put = (name, value) => { vars[name] = String(value); };
  if (o.fontScale) put('--ag-font-scale', +(o.fontScale / 100).toFixed(4));
  if (o.headingScale) put('--ag-heading-scale', +(o.headingScale / 100).toFixed(4));
  if (o.lineScale) put('--ag-line-scale', +(o.lineScale / 100).toFixed(4));
  if (o.letterSpacing) put('--ag-letter-spacing', `${o.letterSpacing}em`);
  if (o.spaceScale) put('--ag-space-scale', +(o.spaceScale / 100).toFixed(4));
  if (o.controlScale) put('--ag-control-scale', +(o.controlScale / 100).toFixed(4));
  if (o.radiusScale !== undefined) put('--ag-radius-scale', +(o.radiusScale / 100).toFixed(4));
  if (o.controlRound !== undefined) put('--ag-control-round', +(o.controlRound / 100).toFixed(4));
  let borderW = o.borderWidth ?? 1;
  if (borderW < level.minBorder) { borderW = level.minBorder; effective.borderWidth = borderW; note('borderWidth', `Border width raised to ${borderW}px by the contrast boost.`); }
  if (borderW !== 1) put('--ag-border-w', `${borderW}px`);
  let shadow = o.shadowStrength ?? 100;
  if (o.lowEffects) { const capped = Math.min(shadow, 35); if (capped !== shadow) { shadow = capped; effective.shadowStrength = capped; note('shadowStrength', 'Shadows are softened while Low effects is on.'); } }
  if (shadow !== 100) put('--ag-shadow-strength', +(shadow / 100).toFixed(4));
  if (o.lowEffects) put('--ag-effects', 0);
  if (o.reduceMotion) { put('--ag-dur-fast', '0ms'); put('--ag-dur', '0ms'); }

  // ---- colours ----
  let report = [], colours = null;
  if (haveColours) {
    const text = level.text, edge = level.edge;
    const pal = {...base};
    const surfaceTokens = SURFACES.filter(k => base[k]);
    const palette = (sShift, tShift) => {
      const p = {...base};
      for (const k of surfaceTokens) p[k] = shiftL(base[k], sShift);
      p['--ag-text'] = shiftL(base['--ag-text'], tShift);
      p['--ag-muted'] = shiftL(base['--ag-muted'], tShift);
      return p;
    };
    const textOk = p => minRatio(p['--ag-text'], surfaceTokens.map(k => p[k])) >= text && minRatio(p['--ag-muted'], surfaceTokens.map(k => p[k])) >= text;
    // Walk a requested shift back toward 0 until the text pair is readable.
    const limit = (req, test) => { const sign = Math.sign(req); for (let k = Math.abs(req); k > 0; k--) if (test(sign * k)) return sign * k; return 0; };
    const sReq = o.surfaceShift ?? 0, tReq = o.textShift ?? 0;
    const sEff = sReq && !textOk(palette(0, 0)) ? 0 : limit(sReq, s => textOk(palette(s, tReq)) || (!textOk(palette(0, 0)) && true));
    const tEff = limit(tReq, t => textOk(palette(sEff, t)) || !textOk(palette(sEff, 0)));
    if (sEff !== sReq) { effective.surfaceShift = sEff; if (!sEff) delete effective.surfaceShift; note('surfaceShift', `Background lightness limited to ${sEff} so text keeps ${text}:1 contrast.`); }
    if (tEff !== tReq) { effective.textShift = tEff; if (!tEff) delete effective.textShift; note('textShift', `Text lightness limited to ${tEff} so text keeps ${text}:1 contrast.`); }
    Object.assign(pal, palette(sEff, tEff));
    const surf = () => surfaceTokens.map(k => pal[k]);

    // text and muted text reach the target (a no-op in the shipped skins at Standard; this is what Contrast boost does to a skin)
    const t0 = pal['--ag-text'], m0 = pal['--ag-muted'];
    pal['--ag-text'] = ensureAll(pal['--ag-text'], surf(), text);
    pal['--ag-muted'] = ensureAll(pal['--ag-muted'], surf(), text);
    if (level.id !== 'standard' && (pal['--ag-text'] !== t0 || pal['--ag-muted'] !== m0)) note('contrast', `Text colours were adjusted to reach ${text}:1 contrast.`);

    // accent: requested hue/saturation/lightness, kept readable as text on every surface and carrying readable text on a primary button
    const accBase = base['--ag-accent'] ?? '#888888';
    const [bh, bs, bl] = hexToHsl(accBase);
    const accRequested = o.accentHue !== undefined || o.accentSat !== undefined || o.accentLight !== undefined;
    const want = [o.accentHue ?? bh, o.accentSat ?? bs, o.accentLight ?? bl];
    const onChoices = [base['--ag-accent-contrast'], '#000000', '#ffffff'].filter(Boolean);
    const bestOn = a => onChoices.map(c => [c, contrastRatio(c, a)]).sort((x, y) => y[1] - x[1])[0];
    const accOk = a => minRatio(a, surf()) >= text && bestOn(a)[1] >= text && contrastRatio(mixHex(a, pal['--ag-text'], .8), mixHex(pal['--ag-surface-raised'], a, .16)) >= text;
    let acc = accRequested ? hslToHex(want) : accBase;
    if (!accOk(acc)) {
      let found = null;
      for (let d = 0; d <= 100 && !found; d++) for (const sign of d ? [1, -1] : [1]) {
        const c = hslToHex([want[0], want[1], clamp(want[2] + sign * d, 0, 100)]);
        if (accOk(c)) { found = c; break; }
      }
      if (found) {
        if (accRequested) { const l = hexToHsl(found)[2]; effective.accentLight = l; note('accentLight', `Accent lightness adjusted to ${l}% so links and buttons stay readable (${text}:1).`); }
        acc = found;
      } else if (accRequested) note('accent', `This accent cannot reach ${text}:1 on these backgrounds; try another background lightness.`);
      else if (level.id !== 'standard') { /* the skin's own accent: leave it, the report shows it */ }
    }
    pal['--ag-accent'] = acc;
    const on = bestOn(acc);
    pal['--ag-accent-contrast'] = (base['--ag-accent-contrast'] && contrastRatio(base['--ag-accent-contrast'], acc) >= text) ? base['--ag-accent-contrast'] : on[0];

    // control edges
    const edgeOf = b => minRatio(b, surf());
    const baseBorder = base['--ag-border'];
    let strength = o.borderStrength ?? 100, border = baseBorder;
    const mixBorder = s => mixHex(pal['--ag-surface'], baseBorder, s / 100);
    let eff = strength;
    for (; eff <= 100; eff++) { if (edgeOf(mixBorder(eff)) >= edge) break; }
    if (eff > 100) {
      eff = 100;
      border = ensureAll(baseBorder, surf(), edge);
      if (level.id !== 'standard' || sEff) note('border', `Border colour was strengthened to keep control edges at ${edge}:1.`);
    } else border = eff === 100 ? baseBorder : mixBorder(eff);
    if (eff !== strength && eff < 100) { effective.borderStrength = eff; note('borderStrength', `Border strength raised to ${eff}% so control edges stay ${edge}:1.`); }
    else if (eff !== strength) { effective.borderStrength = 100; note('borderStrength', `Border strength raised to 100% so control edges stay ${edge}:1.`); }
    pal['--ag-border'] = border;

    // status tones and the focus ring
    // A tone is used as text on the surfaces and, as its kit "ink" (80% tone, 20% text), on its own 16% soft fill.
    const inkOn = (tone, ink = mixHex(tone, pal['--ag-text'], .8)) => contrastRatio(ink, mixHex(pal['--ag-surface-raised'], tone, .16));
    const toneOk = (tone, t) => minRatio(tone, surf()) >= t && inkOn(tone) >= t;
    const toneFix = (tone, t) => { if (toneOk(tone, t)) return tone; const to = luminance(pal['--ag-surface']) > .4 ? '#000000' : '#ffffff'; for (let x = .04; x <= 1.0001; x += .04) { const c = mixHex(tone, to, x); if (toneOk(c, t)) return c; } return to; };
    const toneBg = t => [...surf(), mixHex(pal['--ag-surface-raised'], t, .16)];
    for (const k of TONES) if (base[k]) pal[k] = toneFix(base[k], Math.max(text, 4.5));
    if (base['--ag-focus']) pal['--ag-focus'] = ensureAll(base['--ag-focus'], surf(), Math.max(3, edge));
    if (pal['--ag-surface']) { pal['--ag-bg'] = pal['--ag-surface']; pal['--ag-panel'] = pal['--ag-surface-raised']; }

    for (const [k, v] of Object.entries(pal)) if (k in base ? base[k] !== v : base[k] === undefined && false) vars[k] = v;
    for (const k of ['--ag-bg', '--ag-panel']) if (base[k] && pal[k] !== base[k]) vars[k] = pal[k];

    colours = {accent: pal['--ag-accent'], onAccent: pal['--ag-accent-contrast'], surface: pal['--ag-surface'], text: pal['--ag-text'], border: pal['--ag-border']};
    // readout of the colours that are in use
    const tone = Math.min(...TONES.filter(k => pal[k]).map(k => Math.min(minRatio(pal[k], surf()), inkOn(pal[k]))));
    report = [
      {id: 'text', label: 'Text on background', ratio: minRatio(pal['--ag-text'], surf()), target: text},
      {id: 'muted', label: 'Secondary text', ratio: minRatio(pal['--ag-muted'], surf()), target: text},
      {id: 'accent', label: 'Links and accent text', ratio: minRatio(pal['--ag-accent'], surf()), target: text},
      {id: 'onAccent', label: 'Text on primary buttons', ratio: contrastRatio(pal['--ag-accent-contrast'], pal['--ag-accent']), target: text},
      {id: 'edge', label: 'Control edges', ratio: edgeOf(pal['--ag-border']), target: edge},
      {id: 'status', label: 'Status colours', ratio: tone, target: Math.max(text, 4.5)},
      {id: 'focus', label: 'Focus ring', ratio: base['--ag-focus'] ? minRatio(pal['--ag-focus'], surf()) : edgeOf(pal['--ag-border']), target: Math.max(3, edge)},
    ].map(r => ({...r, ratio: floor1(r.ratio), pass: r.ratio >= r.target}));
  }
  return {vars, attrs, effective, notes, report, colours, level: level.id};
}
