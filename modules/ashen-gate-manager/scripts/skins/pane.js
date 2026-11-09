/**
 * Ashen Gate skin data: Pane (ag-pane), restrained liquid glass: the window frame is a tinted, blurred pane over the Foundry scene, with large soft
 * corners (22px), pill controls, large soft shadows and a violet accent. Surface colours are the TINTS the frame paints; contrast is computed on the
 * tint over the worst scene (pure white behind the dark pane, pure black behind the light one), not on the live blend (tests/v6025-skin-pane.test.mjs).
 * Has a Low effects fallback (html[data-ag-effects="low"]): opaque frame, no blur. The look itself is styles/skins/pane.css.
 */
export const PANE = Object.freeze({
  id: 'ag-pane',
  label: 'Ashen Gate — Pane',
  description: 'Frosted glass over the scene with soft shadows, pill controls and a violet accent',
  note: 'Lets the scene show through. Turn on Low effects if windows feel slow.',
  defaultMode: 'dark',
  modes: Object.freeze({
    light: Object.freeze({surface: '#f1f5fb', sunken: '#e6ecf6', raised: '#fbfcff', text: '#0f1826', muted: '#3c4a62', border: '#6f7e9c',
      accent: '#4a56d6', onAccent: '#ffffff', danger: '#b3261e', ok: '#1a6b37', warn: '#7a4f00', focus: '#3b46c4'}),
    dark: Object.freeze({surface: '#1b2230', sunken: '#141a26', raised: '#232b3c', text: '#f6f8fc', muted: '#bcc6d8', border: '#7d8aa6',
      accent: '#9aa8ff', onAccent: '#10153a', danger: '#ff9a92', ok: '#7fdc9c', warn: '#f0c25a', focus: '#c3ccff'})
  }),
  fonts: Object.freeze([
    Object.freeze({family: 'AG Plus Jakarta Sans', file: 'PlusJakartaSans-Variable.woff2', weight: '200 800', style: 'normal', role: 'body'})
  ]),
  scales: Object.freeze({radiusScale: 100, controlRound: 100, borderW: 1, shadowStrength: 120, spaceScale: 100, fontScale: 100, headingScale: 100, lineScale: 100, letterSpacing: 0}),
  stylesheet: 'styles/skins/pane.css',
  fontSheet: 'styles/skins/pane-fonts.css'
});
export default PANE;
