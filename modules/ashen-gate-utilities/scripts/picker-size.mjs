/* 0.39.0: the condition picker's remembered size. Pure helpers plus a small store over one client-scoped setting
   (`conditionPickerSize`, {w, h} in CSS pixels, per user on this browser). Nothing saved means the default sizing. */
import {ID} from './core.mjs';

export const PICKER_SIZE_SETTING = 'conditionPickerSize';
export const PICKER_MIN = {w: 160, h: 120};
export const PICKER_MARGIN = 8;
export const PICKER_STEP = 40;

/** A saved value as {w, h} whole pixels, or null when it is missing or not two positive numbers. */
export function normalizeSize(v) {
  const w = Number(v?.w), h = Number(v?.h);
  return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? {w: Math.round(w), h: Math.round(h)} : null;
}
/**
 * Keep a size usable and on screen: never below the minimum (or the button's width), never larger than the viewport
 * minus the margin on each side. A tiny viewport wins over the minimum, so the panel is never bigger than the screen.
 */
export function clampSize(size, {vw = 1024, vh = 768, minW = PICKER_MIN.w} = {}) {
  const s = {w: Number(size?.w), h: Number(size?.h)}; if (!Number.isFinite(s.w) || !Number.isFinite(s.h)) return null;   // a drag past zero clamps up to the minimum
  const maxW = Math.max(1, vw - PICKER_MARGIN * 2), maxH = Math.max(1, vh - PICKER_MARGIN * 2);
  const lo = {w: Math.min(Math.max(minW, PICKER_MIN.w), maxW), h: Math.min(PICKER_MIN.h, maxH)};
  return {w: Math.round(Math.min(maxW, Math.max(lo.w, s.w))), h: Math.round(Math.min(maxH, Math.max(lo.h, s.h)))};
}
/** Resize by arrow keys: dir is 'left' | 'right' | 'up' | 'down'; right/down grow, left/up shrink. Clamped. */
export function stepSize(size, dir, opts, step = PICKER_STEP) {
  const s = normalizeSize(size); if (!s) return null;
  const d = {left: [-step, 0], right: [step, 0], up: [0, -step], down: [0, step]}[dir] ?? [0, 0];
  return clampSize({w: s.w + d[0], h: s.h + d[1]}, opts);
}
/** The store over game.settings. Failures (setting missing, storage blocked) read as "nothing saved" and never throw. */
export const gameSizeStore = {
  get() { try { return normalizeSize(globalThis.game?.settings?.get(ID, PICKER_SIZE_SETTING)); } catch { return null; } },
  set(size) {
    try {
      const p = globalThis.game?.settings?.set(ID, PICKER_SIZE_SETTING, size ? normalizeSize(size) : {});
      p?.catch?.(() => {});
    } catch { /* not saved; the size still applies for this open list */ }
  },
};
