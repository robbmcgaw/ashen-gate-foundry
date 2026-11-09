# Skin contract (ag-appearance/1, phase 2/3)

Set, in picker order: **Standard (default, again since Manager 0.118.2)**, Tiles, Pane, Hairline, Chrome 98, Slab, Broadsheet. Retired skins (Parchment, High Contrast, Moss Plum) keep their saved ids, which fall back to Standard. Every skin has a light AND a dark mode. Rules below are enforced by `modules/ashen-gate-manager/tests/skins-contract.test.mjs`, which runs over every skin in the registry, so a skin that breaks them fails there.

**Base skin (Standard, `ag-default`).** One skin may be the kit's own look: `base: true`, `stylesheet: null`, `fonts: []`, `fontSheet: null`. It still has both modes with all 12 colour roles and passes the same contrast checks; it reshapes nothing, and every My Appearance slider and switch works on it because the kit's base CSS reads the personal scale tokens itself (kit 2.6.0). Standard's dark mode is the original warm gold on charcoal; its light mode is the old Parchment palette.

**Who edits what.** A skin builder adds ONLY: `scripts/skins/<name>.js`, `styles/skins/<name>.css`, `styles/skins/<name>-fonts.css`, `styles/skins/fonts/<name>/*` and, optionally, `tests/skin-<name>.test.mjs`. Do not edit `appearance.js`, `scripts/skins/index.js`, the contract test, version files, README or CHANGELOG: the integrator registers the skin and does the release bookkeeping once.

## 1. Skin data file (`scripts/skins/<name>.js`)

`export default` one frozen object. Reference: `scripts/skins/tiles.js`.

| field | rule |
| --- | --- |
| `id` | `ag-<name>`, one id per skin (NOT one per mode). Permanent. |
| `label` | `Ashen Gate — <Name>` (em dash). |
| `description` | One line, what it looks like. No status words (Alpha, Beta, New, Preview). |
| `note` | One short sentence for the picker: what it suits ("Calm tiles, easy on the eyes"). No status words. |
| `defaultMode` | `'light'` or `'dark'`. Used only when a person's setting is "Match system" and the browser cannot say. |
| `modes` | `{light:{...}, dark:{...}}`, each with all 12 colour roles below. All `#rrggbb`. |
| `fonts` | Array of `{family, file, weight, style, role}`: every font file the skin ships (`family` starts `AG `, `file` relative to `styles/skins/fonts/<name>/`, `role` `body`/`display`/`alt`/`mono`). `[]` if none. |
| `scales` | Percent values like My Appearance, the starting point the stylesheet draws: `{radiusScale, controlRound, borderW (px), shadowStrength, spaceScale, fontScale, headingScale, lineScale, letterSpacing (em)}`. Informational: the stylesheet bakes these numbers in and multiplies by the personal scale tokens, so a person's slider at 100% is "the skin as drawn". My Appearance shows them as the skin's own values. |
| `stylesheet` | `styles/skins/<name>.css`. |
| `fontSheet` | `styles/skins/<name>-fonts.css`, or `null` when `fonts` is empty. |

Colour roles (`modes.<mode>.*` -> kit token): `surface` -> `--ag-surface`, `sunken` -> `--ag-surface-sunken`, `raised` -> `--ag-surface-raised`, `text` -> `--ag-text`, `muted` -> `--ag-muted`, `border` -> `--ag-border`, `accent` -> `--ag-accent`, `onAccent` -> `--ag-accent-contrast`, `danger`, `ok`, `warn`, `focus`. (`--ag-bg`/`--ag-panel` follow surface/raised.) Derive the kit's third surface from the Lab's `surface2`; the Lab's `desk` is the canvas behind the window and is not a token (use it inside the stylesheet only through the skin's own `--agx-*` tokens if needed).

## 2. Light, dark and "Match system"

My Appearance > Skin has a per-device setting **Light / Dark / Match system** (default Match system). The engine resolves the mode (system preference via `prefers-color-scheme`, else `defaultMode`) and writes `html[data-ag-skin="<id>"]` and `html[data-ag-scheme="light|dark"]` (the effective mode), plus the 12 token values for that mode. A stylesheet never reads `prefers-color-scheme`; mode-specific rules use `html[data-ag-skin="<id>"][data-ag-scheme="dark"]` (or `"light"`). Colours that differ by mode should come from the tokens, so most rules need no mode selector.

## 3. Contrast (enforced)

Per mode, against each of surface, sunken, raised: text, muted, accent, danger, ok, warn at 4.5:1 or more; focus at 3:1; control edge (`--ag-text` 22% over `--ag-border`) at 3:1; `onAccent` on `accent` 4.5:1; the soft-fill ink check for accent, ok, warn, danger (tone 16% over raised; ink = tone 80% over text) at 4.5:1. A skin whose surfaces are tints (Pane) is checked on the tint over the worst scene. The personal Contrast boost (Boosted / Maximum) replaces the old High Contrast skin and works on every skin: no skin should defeat it (see section 5).

## 4. Stylesheet rules

- Header comment: skin id, the look in two lines, fonts, deviations from the Skin Lab.
- Every selector begins `html[data-ag-skin="<id>"]` (or `:where(html[data-ag-skin="<id>"])`), including inside `@media`. Nothing else.
- Colours only from `--ag-*` tokens or `color-mix()` of them. No hex/rgb() colour literals except neutral black/white in shadows (`rgb(0 0 0 / .2)`).
- No `@import`, `@keyframes`, `animation`, `url()`, `http(s):`. `transition` is allowed using `var(--ag-dur-fast)` / `var(--ag-dur)` (so Reduce motion works) or a skin duration multiplied into it; never longer than 320ms.
- Define both size sets: `html[data-ag-skin="<id>"]:not([data-ag-size="comfortable"])` and `html[data-ag-skin="<id>"][data-ag-size="comfortable"]`, each setting `--ag-text-xs..xl`, `--ag-space-1..6`, `--ag-control-h`, `--ag-control-h-sm`, `--ag-row-h`. Comfortable is Compact scaled the kit's way (text +1px, spacing x1.3, control and row heights x1.2). Multiply by `--ag-font-scale`, `--ag-space-scale`, `--ag-control-scale`; radii by `--ag-radius-scale` / `--ag-control-round`; borders use `--ag-border-w`; shadows `--ag-shadow-strength`. Personal sliders must keep working.
- Set `--ag-font-body`, `--ag-font-display`, `--ag-radius`, `--ag-radius-sm/-lg/-window/-control/-field`, `--ag-shadow`, `--ag-shadow-sm`. Skin-private tokens use the `--agx-` prefix.
- Effects: anything decorative that costs paint (blur, glow, gradients, backdrop-filter, shadows) is wrapped in `var(--ag-effects, 1)` or has a `html[data-ag-skin="<id>"][data-ag-effects="low"]` rule that turns it off (Pane must have one; all skins should). Motion: `html[...][data-ag-motion="reduce"]` removes transforms and transitions.
- Contrast boost: under `data-ag-contrast="enhanced|maximum"` the personal engine strengthens text and border colours; do not paint text or edges with colours that are not tokens, so the boost reaches them.
- Never hide, resize or reorder interactive content. Targets stay at least 24px. Do not rely on colour alone.
- Keep the closing comment listing the kit parts the skin leaves alone.

## 5. Fonts

- SIL OFL (or equivalent), latin subset, `woff2`, variable weights where possible. Prefer fontsource packages (`npm_config_cache=/dev/shm/npm-cache`). Licence next to the files as `OFL.txt` (or `OFL-<family>.txt` when two licences).
- `@font-face` lives ONLY in `styles/skins/<name>-fonts.css`: `font-display: swap`, relative `url("fonts/<name>/<file>.woff2")`, family names `AG <Family>`, one rule per `fonts[]` entry.
- The stylesheet names the family first in `--ag-font-body` / `--ag-font-display`, then a safe fallback stack. Chrome 98's body uses Trebuchet MS/system; its Pixelify Sans is display only.
- Manager loads the font sheet only while that skin is effective (a second `<link>`), never for other skins.
- Budget: the whole `styles/skins/fonts` tree stays under about 2.5 MB; one skin about 600 KB. `scripts/check.mjs` requires a licence text beside every font.

## 6. Tests

`skins-contract.test.mjs` (integrator-owned) checks sections 1 to 5 for every registered skin, including contrast in both modes, scoping, size sets, forbidden constructs, font files and licences. A builder may add `tests/skin-<name>.test.mjs` for look-specific assertions (for example "Pane has a low-effects rule"). Mocked controller and CSS text only: tests prove data and CSS rules, not Foundry rendering.

## 7. Verification

Screenshot with Playwright against a static harness (`/dev/shm/harness/build.mjs`, `shoot.mjs`): kit CSS + skin sheet + font sheet + tokens, light and dark, Compact and Comfortable, 1200 and 420px. Look at them. Screenshots prove CSS; the live check is Robb choosing the skin in My Appearance on The Forge.
