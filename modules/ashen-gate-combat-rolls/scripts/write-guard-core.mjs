/* ---- 0.10.2 Write guard and socket limits (pure rules; no Foundry). ----
   A game crashed (the Forge server restarted over and over) during a player's weapon attack, with this module handling the roll. The cause could not be
   confirmed without the server log. These limits make sure that whatever went wrong, THIS module can never be the source of a flood:
   - every world write the module makes (actor, item, effect, combat, chat message) passes through one budget per client. Past the budget the module
     stops writing for a cool-down and says so once; rolls themselves are dnd5e's and are never blocked.
   - a GM client answers at most a few requests per player in a short window, and refuses any socket message that is too large.
   Normal play stays far below every limit: one attack writes at most a handful of documents. */

export const WRITE_LIMIT = 30;          // writes allowed in WRITE_WINDOW_MS
export const WRITE_WINDOW_MS = 10000;
export const WRITE_COOLDOWN_MS = 60000; // writes refused for this long once the budget is spent
export const REQUEST_LIMIT = 12;        // GM-handled requests per sender in REQUEST_WINDOW_MS
export const REQUEST_WINDOW_MS = 10000;
export const MAX_SOCKET_CHARS = 8000;   // a socket message whose JSON is longer than this is refused

/**
 * A rolling budget. `allow()` is true while fewer than `limit` calls were allowed in the last `windowMs`; the call that would go past it trips the guard,
 * which then refuses everything for `cooldownMs`. `onTrip()` runs once per trip. `now` is injectable for tests.
 */
export function createBudget({limit = WRITE_LIMIT, windowMs = WRITE_WINDOW_MS, cooldownMs = WRITE_COOLDOWN_MS, now = () => Date.now(), onTrip = () => {}} = {}) {
  const times = [];
  let blockedUntil = -Infinity;
  return {
    allow() {
      const t = now();
      if (t < blockedUntil) return false;
      while (times.length && t - times[0] >= windowMs) times.shift();
      if (times.length >= limit) { blockedUntil = t + cooldownMs; times.length = 0; try { onTrip(); } catch { /* a notice never breaks the guard */ } return false; }
      times.push(t);
      return true;
    },
    blocked: () => now() < blockedUntil,
    reset() { times.length = 0; blockedUntil = -Infinity; }
  };
}

/** Per-sender request limits: `allow(senderId)` gives each sender its own rolling window (no cool-down: a refused request is simply answered "busy"). */
export function createRequestLimiter({limit = REQUEST_LIMIT, windowMs = REQUEST_WINDOW_MS, now = () => Date.now()} = {}) {
  const bySender = new Map();
  return {
    allow(senderId) {
      const key = String(senderId ?? ''), t = now();
      const list = bySender.get(key) ?? [];
      while (list.length && t - list[0] >= windowMs) list.shift();
      if (list.length >= limit) { bySender.set(key, list); return false; }
      list.push(t); bySender.set(key, list);
      if (bySender.size > 100) bySender.delete(bySender.keys().next().value);
      return true;
    },
    reset() { bySender.clear(); }
  };
}

/** True when a socket message is a plain object whose JSON fits in `max` characters. Anything that cannot be turned into JSON is refused. */
export function socketMessageFits(msg, max = MAX_SOCKET_CHARS) {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return false;
  try { const s = JSON.stringify(msg); return typeof s === 'string' && s.length <= max; } catch { return false; }
}
