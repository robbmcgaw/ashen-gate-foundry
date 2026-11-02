/**
 * 0.47.1: module-local helpers so a dialog with long content scrolls inside its window (the Close/Cancel/action buttons stay in view).
 * The shared kit dialog helpers (ag-dialogs.mjs) are unchanged; this wraps the HTML they are given.
 * Styles: .agl-dialog-scroll and .agl-scroll-window in styles/locations.css.
 */
/** Wraps dialog body HTML in a region that is capped to the viewport and scrolls on its own. */
export const scrollHtml = html => `<div class="agl-dialog-scroll" tabindex="0">${html ?? ''}</div>`;
/** Extra window classes for a custom DialogV2 whose whole body should scroll between the header and the pinned footer. */
export const SCROLL_WINDOW_CLASSES = Object.freeze(['agl-scroll-window']);
