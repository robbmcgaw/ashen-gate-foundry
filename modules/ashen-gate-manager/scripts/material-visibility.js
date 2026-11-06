/**
 * The Material visibility decision (0.89.0), shared by Release items in use (in-use-release.js). The standalone "Make materials visible
 * to players" button was removed in 0.113.0: Items > Checks > Player access (Release…, kind Items) and Release items in use cover it.
 * Pure logic, so the Node suite covers it.
 *
 *  - Candidates: Manager-bound world Items that are Materials (entity type Material, or a MAT-* id). Nothing else is looked at.
 *  - Changed: approved + `player` visibility, not archived, default ownership exactly None, and not hidden on purpose (the baseline
 *    Manager last set was Observer but the GM lowered the default since). Their `ownership.default` becomes Observer.
 *  - Never lowers anything, never touches a per-user ownership entry, never writes the Material's content. The only other write is
 *    Manager's own bookkeeping flag (the baseline), the same pair every Manager release writes, so a later Sync does not undo the choice
 *    the way it would for a GM who hid the Material on purpose.
 *  - GM only, checked here. Apply re-checks each Item first, so one changed after the preview is skipped; running it again changes nothing.
 */
import {MODULE_ID, BASELINE_FLAG, LEVEL} from './release.js';

export const CHUNK = 50;
export const SKIP_REASONS = Object.freeze({
  draft: 'Not approved (draft or retired)',
  gm: 'GM-only or revealed later (visibility is not player)',
  archived: 'Archived',
  onPurpose: 'Hidden on purpose (you lowered it after Manager made it visible)'
});

/** 'change' | 'visible' | one of the SKIP_REASONS keys, for a Material Item. Higher-than-Observer defaults count as visible. */
export function materialDecision(doc, source, levels = LEVEL) {
  if (source?.status !== 'approved') return 'draft';
  if (source?.visibility !== 'player') return 'gm';
  if (doc?.flags?.[MODULE_ID]?.lifecycle?.archived) return 'archived';
  if ((doc?.ownership?.default ?? levels.NONE) !== levels.NONE) return 'visible';
  const baseline = doc?.flags?.[MODULE_ID]?.[BASELINE_FLAG];
  if (baseline !== undefined && baseline !== null && baseline !== levels.NONE) return 'onPurpose';
  return 'change';
}
/** The update for one Item: default ownership (a per-user entry is never named) plus Manager's baseline flag. */
export const materialUpdate = (doc, levels = LEVEL) => ({_id: doc.id, 'ownership.default': levels.OBSERVER, [`flags.${MODULE_ID}.${BASELINE_FLAG}`]: levels.OBSERVER});
