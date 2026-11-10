/**
 * F4: the quiet notice on the GM's screen when a player's request arrives. Pure: the clock, the timer and the toast are injected.
 * The first request shows at once ("[TEST] Mira asked to do Crafting."); more within the next few seconds are gathered into one
 * notice when that window ends ("3 new requests."), so a player submitting a whole plan gives one or two notices, not ten.
 */
export const NOTICE_WINDOW_MS = 5000;

export function createArrivalNotice({notify, now = () => Date.now(), schedule = (fn, ms) => setTimeout(fn, ms), windowMs = NOTICE_WINDOW_MS} = {}) {
  let until = 0, held = [], timer = false;
  const line = a => `${a.actorName} ${a.pending === false ? 'will do' : 'asked to do'} ${a.activityName}.`;
  function flush() {
    timer = false;
    if (!held.length) return;
    notify(held.length === 1 ? line(held[0]) : `${held.length} new requests.`);
    held = [];
    until = now() + windowMs;
    timer = true; schedule(flush, windowMs);
  }
  return function arrived(a) {
    if (now() >= until && !timer) {
      notify(line(a));
      until = now() + windowMs;
      timer = true; schedule(flush, windowMs);
      return;
    }
    held.push(a);
  };
}
