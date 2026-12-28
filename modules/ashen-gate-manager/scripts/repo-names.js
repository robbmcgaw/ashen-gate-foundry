/**
 * The campaign repository's names (0.120.0), shared by Pull and Back up content. Pure: no network, setting or document.
 * Kept out of pack-paths.js and pack-pull.js, which name no repository of their own.
 */
/** The campaign repository's GitLab name (2026-11-09 to 2026-11-27) and its GitHub home. A setting saved with the GitLab name reads as the GitHub one. */
export const OLD_GITLAB_PROJECT = 'ashen-gate-group/ashen-gate-supplement';
export const CAMPAIGN_REPO = 'robbmcgaw/ashen-gate-supplement';
export const migrateRepo = repo => (String(repo ?? '').trim() === OLD_GITLAB_PROJECT ? CAMPAIGN_REPO : String(repo ?? ''));
