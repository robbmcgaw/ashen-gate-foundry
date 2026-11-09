/**
 * Ashen Gate skin data: Hairline (ag-hairline), quiet dark SaaS in the manner of Linear and Vercel: 8px corners (controls 6px), 1px rings and rules
 * instead of heavy borders, a restrained indigo accent, density 0.9, 13.5px text. Dark is the default mode; Light is the same look on white.
 * Colours follow the Skin Lab ("Hairline"); the Lab's faint line is far below the 3:1 control-edge floor, so `border` is the stronger edge colour
 * used by controls and the stylesheet draws rules with a faint mix of it (--agx-hair).
 * Deviation from the Lab: the light indigo is #5656cb (Lab #5b5bd6) so the accent also reads 4.5:1 on its own soft fill, as every kit tint does.
 * The look itself is styles/skins/hairline.css (scoped to html[data-ag-skin="ag-hairline"]).
 */
export const HAIRLINE = Object.freeze({
  id: 'ag-hairline',
  label: 'Ashen Gate — Hairline',
  description: 'Quiet and precise: one-pixel rules, small corners, no heavy borders and an indigo accent',
  note: 'Dense and calm, at its best in dark.',
  defaultMode: 'dark',
  modes: Object.freeze({
    light: Object.freeze({surface: '#ffffff', sunken: '#f6f6f8', raised: '#fbfbfc', text: '#17181b', muted: '#5a5c66', border: '#868892',
      accent: '#5656cb', onAccent: '#ffffff', danger: '#b3261e', ok: '#1a6b37', warn: '#8a5300', focus: '#4a4ac0'}),
    dark: Object.freeze({surface: '#101113', sunken: '#08080a', raised: '#17181b', text: '#ededf0', muted: '#9b9ca5', border: '#6a6b75',
      accent: '#8c8dff', onAccent: '#0c0c2e', danger: '#ff8a80', ok: '#6fd08c', warn: '#f0b64a', focus: '#b4b5ff'})
  }),
  fonts: Object.freeze([
    Object.freeze({family: 'AG Geist', file: 'geist-latin-wght-normal.woff2', weight: '100 900', style: 'normal', role: 'body'}),
    Object.freeze({family: 'AG Public Sans', file: 'public-sans-latin-wght-normal.woff2', weight: '100 900', style: 'normal', role: 'alt'})
  ]),
  scales: Object.freeze({radiusScale: 100, controlRound: 100, borderW: 1, shadowStrength: 100, spaceScale: 90, fontScale: 100, headingScale: 100, lineScale: 100, letterSpacing: 0}),
  stylesheet: 'styles/skins/hairline.css',
  fontSheet: 'styles/skins/hairline-fonts.css'
});
export default HAIRLINE;
