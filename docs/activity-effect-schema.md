# Activity effect: `effect` on an activity Recipe

Built in Profession Ledger 0.47.0. A `REC-*` recipe with `kind: "activity"` (Artistry, Enchanting) may carry an optional structured `effect`. The Ledger draws the recipe card from it: **Needs**, **Check**, **On completion** (bullets; labelled On success before Ledger 0.49.2), **Lasts** and **Limit** on one line, **Earn**, then the flavour `description` as one italic line, with a family chip in the header. It is **display only**: the GM still decides the outcome at the table and nothing is automated. Manager stores the record's definition whole, so the field round-trips with no Manager change.

```json
"effect": {
  "family": "inspire",
  "check": "Charisma (Performance) against the GM's DC",
  "success": ["Allies gain a small boon", "Hearers feel calm"],
  "lasts": "1 hour",
  "limit": "Once per Long Rest",
  "earn": "The tips cover a Poor lifestyle for the day."
}
```

| Key | Rule |
|---|---|
| `family` | Optional. One of `inspire`, `win_over`, `deceive`, `soothe`, `unsettle` (the five ways art affects people). Shown as a small chip (Inspire, Win over, Deceive, Soothe, Unsettle). |
| `check` | Required. Plain text, 1 to 200 characters. |
| `success` | Required. A list of 1 to 4 plain-text bullets, each 1 to 240 characters. |
| `lasts` | Optional. Plain text, 1 to 80 characters. |
| `limit` | Optional. Plain text, 1 to 80 characters. |
| `earn` | Optional. Plain text, 1 to 200 characters (a coin or reward line). |

All strings are plain text; the Ledger escapes them (HTML tags are refused by the validator). No other keys are allowed inside `effect`.

- **Only on activities.** `effect` on a craft recipe is an error.
- **`effect_note` stays supported.** Records without `effect` render exactly as before. When `effect` exists, the card ignores `effect_note` (keep it in sync for older Ledgers; the chat card and the Complete activity dialog still show `effect_note`, or a one-line version of `effect` when there is no note).
- **`rules_summary`** (when it says something the `description` does not) is the only text left in the card's collapsed Details fold.

Refused by `node scripts/validate-content.mjs` (and the Manager import preview that shares it): an `effect` that is not an object, an unknown key, an unknown `family`, a missing or empty `check`, a `success` that is not a list of 1 to 4 non-empty bullets, any string over its limit, HTML tags, and `effect` on a non-activity recipe. Tests: `scripts/validate-content.test.mjs`.
