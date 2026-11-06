/**
 * Ashen Gate skin data: Broadsheet (ag-broadsheet), editorial print: serif display headings, square corners, thin and double ink rules, tracked small-caps
 * labels, ruled table rows, no shadows. Warm paper (light) or ink-black (dark), burnt-orange accent. The Lab's light orange (#cf4a12) fails 4.5:1 as text,
 * so Light uses a deeper #a53a0e (the kit also needs the accent to read on its own 16% tint). The look itself is styles/skins/broadsheet.css.
 */
export const BROADSHEET = Object.freeze({
  id: 'ag-broadsheet',
  label: 'Ashen Gate — Broadsheet',
  description: 'Editorial print: serif headings, ruled lines, square corners and a burnt-orange accent',
  note: 'Suits journals and long descriptions: big headings, no boxes.',
  defaultMode: 'light',
  modes: Object.freeze({
    light: Object.freeze({surface: '#fbf8ef', sunken: '#fffefb', raised: '#f6f1e4', text: '#141414', muted: '#4f4a40', border: '#7a7365',
      accent: '#a53a0e', onAccent: '#ffffff', danger: '#a8281f', ok: '#1a6b37', warn: '#7a4f00', focus: '#9a3208'}),
    dark: Object.freeze({surface: '#131312', sunken: '#0b0b0a', raised: '#1d1d1b', text: '#f2f0e9', muted: '#aaa89f', border: '#8a877c',
      accent: '#ff7d45', onAccent: '#1a0c04', danger: '#ff8f84', ok: '#7bd896', warn: '#f0c25a', focus: '#ffb088'})
  }),
  fonts: Object.freeze([
    Object.freeze({family: 'AG Instrument Serif', file: 'InstrumentSerif-Regular.woff2', weight: '400', style: 'normal', role: 'display'}),
    Object.freeze({family: 'AG Instrument Serif', file: 'InstrumentSerif-Italic.woff2', weight: '400', style: 'italic', role: 'display'}),
    Object.freeze({family: 'AG Instrument Sans', file: 'InstrumentSans-Variable.woff2', weight: '400 700', style: 'normal', role: 'body'})
  ]),
  scales: Object.freeze({radiusScale: 0, controlRound: 0, borderW: 1, shadowStrength: 40, spaceScale: 100, fontScale: 107, headingScale: 100, lineScale: 100, letterSpacing: 0}),
  stylesheet: 'styles/skins/broadsheet.css',
  fontSheet: 'styles/skins/broadsheet-fonts.css'
});
export default BROADSHEET;
