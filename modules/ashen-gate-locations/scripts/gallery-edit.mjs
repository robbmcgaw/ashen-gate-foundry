/**
 * 0.58.0: editing helpers for a location's gallery (the GM editor). Pure: each takes the list and returns a new list or a result, never touching the input.
 * Entries are {path, caption, visible}; the path is the identity (unique within a gallery).
 */
import {GALLERY_MAX, normalizeGallery, safePath, reorder} from './model.mjs';

/** Adds an image by path. Returns {list, added, reason}: reason is 'unsafe' (not a usable path), 'duplicate' or 'full' when nothing was added. */
export function galleryAdd(list, path, caption = '') {
  const cur = normalizeGallery(list), p = safePath(path);
  if (!p) return {list: cur, added: false, reason: 'unsafe'};
  if (cur.some(g => g.path === p)) return {list: cur, added: false, reason: 'duplicate'};
  if (cur.length >= GALLERY_MAX) return {list: cur, added: false, reason: 'full'};
  return {list: normalizeGallery([...cur, {path: p, caption, visible: true}]), added: true, reason: ''};
}
export const galleryRemove = (list, path) => normalizeGallery(list).filter(g => g.path !== path);
/** Moves one entry up (-1) or down (+1); the ends and unknown paths leave the list as it was. */
export const galleryMove = (list, path, by) => reorder(normalizeGallery(list), g => g.path, path, {by});
/** Changes the caption and/or visibility of one entry. */
export const galleryUpdate = (list, path, patch) => normalizeGallery(normalizeGallery(list).map(g => g.path === path ? {...g, ...(patch && typeof patch === 'object' ? patch : {})} : g));
export const GALLERY_ADD_MESSAGES = Object.freeze({unsafe: 'That file path cannot be used.', duplicate: 'That image is already in the gallery.', full: `A gallery holds up to ${GALLERY_MAX} images.`});
