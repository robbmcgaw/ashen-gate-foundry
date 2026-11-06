# Skin contract (ag-appearance/1, structural skins)

Rules every new skin follows, so skins built in parallel merge cleanly. Source of truth in code: `modules/ashen-gate-manager/scripts/appearance.js` (registry, `syncSkinStylesheet`) and `modules/ashen-gate-manager/styles/skins/`. Reference skin: Moss Plum (`ag-moss-plum`).

## 1. What a skin is

A skin is a registry entry plus one stylesheet, optionally one font sheet. It reshapes kit classes (`.ag-*`) only. It never adds settings, never ships module-specific rules, never touches state.

Registry entry (an object in `SKINS`, built with `skinTokens({...})`):

| field | rule |
| --- | --- |
| `id` | `ag-<name>`, lowercase, hyphenated. Permanent; never renamed or reused. |
| `label` | `Ashen Gate — <Name>` (em dash, as the existing four). |
| `description` | One short line, no status words (no Alpha/Beta/New). |
| `scheme` | `'dark'` or `'light'`. Checked against the tokens by tests. |
| `stylesheet` | `styles/skins/<name>.css` (module-relative). |
| `fonts` | Optional: `styles/skins/<name>-fonts.css`. Only when the skin ships web fonts. |
| `tokens` | All 12 colour roles through `skinTokens`: surface, sunken, raised, text, muted, border, accent, onAccent, danger, ok, warn, focus. All `#rrggbb`. |

Add your entry at the END of `SKINS`, one entry per block, so parallel branches merge with trivial conflicts. Do not reorder existing entries. Do not edit another skin's entry.

## 2. Contrast (enforced by tests)

Against each of surface, sunken and raised: text, muted, accent, danger, ok, warn at 4.5:1 or more; focus at 3:1; control edge (`--ag-text` 22% over `--ag-border`) at 3:1; `onAccent` on `accent` 4.5:1; the soft-fill ink check for accent, ok, warn, danger (tone 16% over raised, ink = tone 80% over text) at 4.5:1. Same maths as `tests/v6016-look-book-skins.test.mjs`.

## 3. Stylesheet rules

- File header comment: skin id, what it does, which fonts.
- Every selector begins `html[data-ag-skin="<id>"]` (or `:where(html[data-ag-skin="<id>"])` for zero-specificity generic rules). Nothing else, including inside `@media`.
- Colours only from `--ag-*` tokens or `color-mix()` of them. No hex literals except inside the registry.
- No `@import`, `@keyframes`, `animation`, `url()`, `http(s):` in the skin stylesheet. Use `transition` sparingly and wrap it so `html[data-ag-motion="reduce"]` turns it off.
- Define both size sets: `html[data-ag-skin="<id>"]:not([data-ag-size="comfortable"])` and `html[data-ag-skin="<id>"][data-ag-size="comfortable"]`, each setting `--ag-text-xs..xl`, `--ag-space-1..6`, `--ag-control-h`, `--ag-control-h-sm`, `--ag-row-h`. Comfortable is Compact scaled the kit's way (text +1px, spacing x1.3, control and row heights x1.2). Always multiply by the personal-appearance scale tokens (`--ag-font-scale`, `--ag-space-scale`, `--ag-control-scale`, `--ag-radius-scale`, `--ag-shadow-strength`, `--ag-control-round`, `--ag-border-w`) so My Appearance sliders keep working.
- Set `--ag-font-body` and `--ag-font-display`, `--ag-radius*`, `--ag-shadow*`. Skin-private tokens use the `--agx-` prefix.
- Keep the Moss Plum closing comment: list the kit parts the skin leaves alone.
- Must stay legible at the Maximum contrast setting (`data-ag-contrast`) and with `data-ag-effects="low"` (no shadows or gradients are essential to meaning). Colour is never the only signal.
- Do not hide, resize or reorder interactive content. Targets stay at least 24px.

## 4. Fonts

- Only fonts under the SIL OFL (or equivalent open licence), latin subset, `woff2`, at most two families and four files per skin.
- Files: `styles/skins/fonts/<name>/<file>.woff2`; licence text next to them as `OFL.txt` (or the family's own licence name).
- `@font-face` lives ONLY in `styles/skins/<name>-fonts.css`, with `font-display: swap`, relative URLs (`url("fonts/<name>/x.woff2")`), and family names prefixed `AG ` (for example `AG Lexend`) so they never shadow an installed font.
- The skin stylesheet names the family in `--ag-font-body` / `--ag-font-display` with a safe fallback stack after it.
- Manager loads the font sheet only while that skin is effective (second `<link>`, removed for any other skin), the same way as the skin sheet.
- Budget: all fonts of one skin together under 1.2 MB.
- Battle Sim's own look (`styles/battle-sim-skin.css`) is a separate, documented exception and is not a precedent.

## 5. Tests each skin adds

In `modules/ashen-gate-manager/tests/` a new file `v<next>-skin-<name>.test.mjs` (own file, so branches do not collide) reusing the helpers pattern of `v6016-look-book-skins.test.mjs`:

1. Registry: id, label pattern, scheme, structural true, 4 swatches, font flag.
2. Tokens valid hex and contrast (section 2).
3. Stylesheet: ships, every selector scoped to its own id, forbidden constructs absent, both size sets define the control tokens.
4. Fonts (if any): font sheet exists, only `@font-face`, relative `woff2` urls that exist on disk, licence file present, size budget.
5. Fallback: unknown stored id still resolves to Standard (existing behaviour, do not regress).

The existing registry tests (`v6016`, `v200`, `v540`) no longer pin the exact skin list: they require the four original skins first, in order, and check every registered skin, so adding a skin needs no edit to them. Do not edit them. Tests use mocked controller and CSS text, so they prove the data and the CSS rules, not how it renders in Foundry.

## 6. Release bookkeeping (integrator does this once, not each builder)

Manager version bump, `module.json` version and `download` URL, CHANGELOG entry, README skins list, `node scripts/check.mjs ashen-gate-manager` and the whole-repo `node scripts/check.mjs`. Builders leave those files alone, except for the files named in sections 1 to 5.

## 7. Verification

Screenshot each skin with Playwright against a static harness that loads `modules/ashen-gate-manager/styles/ag-ui.css`, the skin sheet and the font sheet, sets `<html data-ag-skin data-ag-scheme>` and the token values, and renders a page of kit components (header, tabs, buttons, form fields, cards, rows, table, chips, notice, empty state) at Compact and Comfortable. Screenshots prove CSS, not Foundry; the live check is Robb choosing the skin in My Appearance on The Forge.
