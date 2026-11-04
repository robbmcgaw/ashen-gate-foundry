/* ---- 0.5.2 The last closed roll: a small hand-off between the panel and the History window. ----
   The panel keeps the session it just closed in memory (never saved) and registers how to describe it and how to reopen it here; the History window
   only asks. Nothing in this file touches Foundry. */
let provider = null;
const listeners = new Set();
export const setReopenProvider = p => { provider = p && typeof p.info === 'function' && typeof p.open === 'function' ? p : null; };
/** {available, pending, label} for the last closed roll; never throws. */
export function reopenInfo() {
  try { return provider?.info() ?? {available: false, pending: false, label: ''}; } catch { return {available: false, pending: false, label: ''}; }
}
/** Reopens the last closed roll; resolves true when a panel was shown. */
export async function reopenLast() {
  try { return provider ? await provider.open() : false; } catch { return false; }
}
export const onReopenChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
export function notifyReopenChange() { for (const fn of listeners) { try { fn(); } catch { /* a stale window */ } } }
export function resetClosedRollForTests() { provider = null; listeners.clear(); }
