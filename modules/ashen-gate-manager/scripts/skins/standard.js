/**
 * Ashen Gate skin data: Standard (ag-default), the default again since 0.118.2. Warm gold on charcoal: the shared kit's own look, exactly as
 * it was before 0.117.0 (the same colours the kit keeps as its no-Manager fallback). It has no stylesheet and no fonts of its own: the
 * kit's base CSS is the look, and it follows every My Appearance slider and switch by itself (kit 2.6.0 scale tokens).
 * Standard was dark only; its light mode is the old Parchment palette (light parchment with ink and bronze), its warm partner.
 * One deliberate difference from the old Standard: dark danger is #e1827b (was #e0817a, one step lighter) so it reads 4.5:1 on its own soft
 * fill, the floor every skin meets (it was 4.47).
 * The id is the original one, so a world or a person that chose Standard before 0.117.0 gets it back unchanged.
 */
export const STANDARD = Object.freeze({
  id: 'ag-default',
  label: 'Ashen Gate — Standard',
  description: 'Warm gold on charcoal, the original Ashen Gate look; light mode is parchment with ink and bronze',
  note: 'The default. The kit\'s own look, with every slider and switch.',
  defaultMode: 'dark',
  base: true,
  modes: Object.freeze({
    light: Object.freeze({surface: '#f4efe6', sunken: '#fbf8f2', raised: '#ebe3d6', text: '#2a241d', muted: '#6a5f52', border: '#857860',
      accent: '#734e21', onAccent: '#ffffff', danger: '#94352e', ok: '#25603b', warn: '#734f0c', focus: '#a5772b'}),
    dark: Object.freeze({surface: '#17191d', sunken: '#111316', raised: '#1f2227', text: '#ece6dc', muted: '#a7a197', border: '#6e727a',
      accent: '#d2a86a', onAccent: '#1a1408', danger: '#e1827b', ok: '#7cc19a', warn: '#e5b85c', focus: '#f0cf94'})
  }),
  fonts: Object.freeze([]),
  scales: Object.freeze({radiusScale: 100, controlRound: 100, borderW: 1, shadowStrength: 100, spaceScale: 100, fontScale: 100, headingScale: 100, lineScale: 100, letterSpacing: 0}),
  stylesheet: null,
  fontSheet: null
});
export default STANDARD;
