/**
 * Ashen Gate skin data: Tiles (ag-tiles; the default from 0.117.0 to 0.118.1). A calm canvas with content in separate rounded tiles: hairline borders, soft 16px corners
 * (controls about 10px), soft shadows, teal accent, compact density. Colours follow the Skin Lab ("Tiles / Bento grid"):
 *   surface = the canvas, raised = the tile, sunken = the Lab's surface2 (inputs, tracks).
 * The Lab's tile line (#dcd8cf / #2d2d33) is far below the 3:1 control-edge floor, so `border` here is the stronger edge colour used by controls;
 * the stylesheet draws tile edges with a faint mix of it (--agx-hair). The light canvas is lighter than the Lab's desk so the teal accent keeps 4.5:1 on it.
 * Deviation from the Lab: the light teal is #0f726b (Lab #0f766e) so the accent also reads 4.5:1 on its own soft fill, as every kit tint does.
 * The look itself is styles/skins/tiles.css (scoped to html[data-ag-skin="ag-tiles"]).
 */
export const TILES = Object.freeze({
  id: 'ag-tiles',
  label: 'Ashen Gate — Tiles',
  description: 'A calm canvas with content in rounded tiles, hairline borders, soft shadows and a teal accent',
  note: 'Calm and easy to scan: every block is its own tile.',
  defaultMode: 'dark',
  modes: Object.freeze({
    light: Object.freeze({surface: '#f3f1ec', sunken: '#eeece6', raised: '#ffffff', text: '#1b1a17', muted: '#5c5950', border: '#8a867b',
      accent: '#0f726b', onAccent: '#ffffff', danger: '#b3261e', ok: '#1a6b37', warn: '#8a5300', focus: '#0b5c56'}),
    dark: Object.freeze({surface: '#0e0e10', sunken: '#222226', raised: '#19191c', text: '#f2f0ea', muted: '#aaa69c', border: '#6e6e78',
      accent: '#2dd4bf', onAccent: '#04201c', danger: '#ff8a80', ok: '#6fd08c', warn: '#f0b64a', focus: '#7be8d9'})
  }),
  fonts: Object.freeze([
    Object.freeze({family: 'AG Onest', file: 'onest-latin-wght-normal.woff2', weight: '100 900', style: 'normal', role: 'body'}),
    Object.freeze({family: 'AG Albert Sans', file: 'albert-sans-latin-wght-normal.woff2', weight: '100 900', style: 'normal', role: 'alt'})
  ]),
  scales: Object.freeze({radiusScale: 100, controlRound: 100, borderW: 1, shadowStrength: 60, spaceScale: 100, fontScale: 100, headingScale: 100, lineScale: 100, letterSpacing: 0}),
  stylesheet: 'styles/skins/tiles.css',
  fontSheet: 'styles/skins/tiles-fonts.css'
});
export default TILES;
