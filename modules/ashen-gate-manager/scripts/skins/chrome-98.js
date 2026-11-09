/**
 * Ashen Gate skin data: Chrome 98 (ag-chrome-98), a nostalgic desktop look. Colour roles for both modes, the fonts it asks for and the
 * scales it starts from. The look itself is styles/skins/chrome-98.css (scoped to html[data-ag-skin="ag-chrome-98"]).
 * Light is the classic grey with a navy title bar (accent). Dark keeps the Lab's charcoal-blue greys; its accent is a light periwinkle so
 * accent text reaches 4.5:1, and the title bar is drawn from that accent mixed into the sunken colour.
 */
export const CHROME_98 = Object.freeze({
  id: 'ag-chrome-98',
  label: 'Ashen Gate — Chrome 98',
  description: 'Grey bevelled panels, a coloured title bar, raised buttons and sunken fields',
  note: 'Old-desktop bevels: it is obvious what you can click.',
  defaultMode: 'light',
  modes: Object.freeze({
    light: Object.freeze({surface: '#c0c0c0', sunken: '#ffffff', raised: '#dfdfdf', text: '#000000', muted: '#404040', border: '#404040',
      accent: '#000080', onAccent: '#ffffff', danger: '#a00000', ok: '#004d00', warn: '#6e4000', focus: '#000080'}),
    dark: Object.freeze({surface: '#2d2d35', sunken: '#17171c', raised: '#353540', text: '#ececf0', muted: '#b4b4c0', border: '#8a8a99',
      accent: '#a9b7ff', onAccent: '#0a0f33', danger: '#ffa093', ok: '#86e0a0', warn: '#ffc857', focus: '#ffe600'})
  }),
  fonts: Object.freeze([
    Object.freeze({family: 'AG Pixelify Sans', file: 'pixelify-sans.woff2', weight: '400 700', style: 'normal', role: 'display'})
  ]),
  scales: Object.freeze({radiusScale: 0, controlRound: 0, borderW: 1, shadowStrength: 100, spaceScale: 85, fontScale: 100, headingScale: 100, lineScale: 100, letterSpacing: 0}),
  stylesheet: 'styles/skins/chrome-98.css',
  fontSheet: 'styles/skins/chrome-98-fonts.css'
});
export default CHROME_98;
