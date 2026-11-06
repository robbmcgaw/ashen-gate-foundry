## 0.19.0 — 2026-11-06

**The one-time moves from Skill Trees 0.15/0.16 and the Repair buttons are gone.** The world is already on Ashen Gate | Cinders, so none of it is needed, and bad data is fixed in the data rather than by a button.

- Removed: the automatic take-over on the first GM login, Manage's "Take over from Skill Trees" and "Move existing Cinder progress…", their notices, the "Moved from older data" badge, and `api.cinder.migrate()` and `api.adoptLegacy()`.
- Removed: Manage → Check → "Repair…" and `api.cinder.repair()`. Check stays and only reports; it changes nothing and still lists missing or extra bearer items, stale socket/art copies and bearers that are gone.
- Kept: `api.cinder.rehook(actor)`, which Character Hub's level-backup Restore calls to re-link a character from the Cinder records.
- A character with Cinder tree progress that no Cinder holds is still refused a bind, now with "already has progress on this Cinder's tree that no Cinder holds."
- Nothing saved is deleted or rewritten. The old `legacyAdopted` setting is no longer registered (its stored value is just ignored), and Cinder records keep any `migratedFrom` field they already have.
- Tests are mocked Foundry. Check in Forge: GM → Cinders → Manage → Cinders: no "Take over" or "Move existing Cinder progress" notice and no "Moved from older data" badge, and your Cinders, bearers, points and powers are as before; Manage → Check shows the report (or "Every Cinder, bearer and power Item agrees.") with no Repair button; reload as GM and no "took over from Skill Trees" message appears. Bind, Transfer and Unbind still work.

