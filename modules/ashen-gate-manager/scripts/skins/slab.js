/**
 * Ashen Gate skin data: Slab (ag-slab), neo-brutalism. Colour roles for both modes, the fonts it asks for and the scales it starts from.
 * The look itself is styles/skins/slab.css (scoped to html[data-ag-skin="ag-slab"]). Role names map to the kit tokens:
 * surface -> --ag-surface, sunken -> --ag-surface-sunken, raised -> --ag-surface-raised, onAccent -> --ag-accent-contrast, and so on.
 * The orange of the Skin Lab is darkened in Light so accent text reaches 4.5:1 on every surface; Dark keeps the Lab orange.
 */
export const SLAB = Object.freeze({
  id: 'ag-slab',
  label: 'Ashen Gate — Slab',
  description: 'Flat bold colour, thick black borders, hard offset shadows and square corners',
  note: 'Loud and clear: thick edges and big targets, easy to read across a table.',
  defaultMode: 'dark',
  modes: Object.freeze({
    light: Object.freeze({surface: '#fff7e8', sunken: '#fffdf7', raised: '#ffe8c2', text: '#111111', muted: '#4a3f33', border: '#111111',
      accent: '#a23300', onAccent: '#ffffff', danger: '#ac241d', ok: '#1a6832', warn: '#7a4a00', focus: '#0038e0'}),
    dark: Object.freeze({surface: '#241d17', sunken: '#1a1410', raised: '#33291f', text: '#fdf3e3', muted: '#d2c3aa', border: '#f5e9d4',
      accent: '#ff8952', onAccent: '#1a0d00', danger: '#ff9a8c', ok: '#86e0a0', warn: '#ffc857', focus: '#ffe600'})
  }),
  fonts: Object.freeze([
    Object.freeze({family: 'AG Bricolage Grotesque', file: 'bricolage-grotesque.woff2', weight: '200 800', style: 'normal', role: 'body'}),
    Object.freeze({family: 'AG Dela Gothic One', file: 'dela-gothic-one.woff2', weight: '400', style: 'normal', role: 'display'})
  ]),
  // Starting values of the personal scales (percent, like My Appearance): the stylesheet draws these numbers itself.
  scales: Object.freeze({radiusScale: 0, controlRound: 0, borderW: 3, shadowStrength: 100, spaceScale: 100, fontScale: 100, headingScale: 100, lineScale: 100, letterSpacing: 0}),
  stylesheet: 'styles/skins/slab.css',
  fontSheet: 'styles/skins/slab-fonts.css'
});
export default SLAB;
