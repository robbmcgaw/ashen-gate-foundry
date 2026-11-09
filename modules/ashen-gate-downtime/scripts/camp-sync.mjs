/**
 * Keeps this screen's camp in step with the GM's: when the GM opens the camp (Present to players, or Present again) it appears here; when the
 * GM closes it for everyone (or ends the downtime) it goes away. A player's own Esc or Leave camp hides it on this screen only, and it stays
 * hidden until the GM opens it again (a new "seq"). Reads the period through the service, so a reload or a late joiner sees an open camp.
 * No Foundry globals: the overlay, the access check and notifications are injected.
 *
 * deps: {service, overlay: {isOpen, open(), hide({restoreFocus, byUser}), onLeave}, canShow() -> boolean, notify(kind, message)}
 */
export function createCampSync(deps) {
  let known = null; // {id, seq, open} as last seen
  let dismissed = null; // {id, seq}: the opening this viewer left
  /** The opening to follow: the presented downtime's camp, else the quiet camp the GM brought everyone to ("lobby"). */
  const periodOf = () => {
    try {
      const m = deps.service.model(), p = m.period;
      if (p && p.status === 'presented') return p;
      return {id: 'lobby', campSeq: m.lobby?.campSeq ?? 0, campOpen: m.lobby?.campOpen === true};
    } catch { return null; }
  };
  deps.overlay.onLeave = () => { if (known?.open) dismissed = {id: known.id, seq: known.seq}; };

  /** hint: the socket payload {open, seq, periodId}. The settings and the push can arrive in either order, so the newer of the two wins. */
  function sync(hint = null) {
    const p = periodOf();
    let state = {id: p?.id ?? '', seq: p?.campSeq ?? 0, open: p?.campOpen === true};
    if (hint && typeof hint.open === 'boolean') {
      const hseq = Number.isSafeInteger(hint.seq) ? hint.seq : 0, hid = typeof hint.periodId === 'string' ? hint.periodId : state.id;
      if (hint.open && (hid !== state.id || hseq >= state.seq)) state = {id: hid, seq: hseq, open: true};
      else if (!hint.open && hid === state.id && hseq >= state.seq) state = {...state, open: false};
    }
    const was = known;
    known = state;
    if (state.open) {
      if (!deps.canShow()) return 'blocked';
      const left = dismissed && dismissed.id === state.id && state.seq <= dismissed.seq;
      if (left || deps.overlay.isOpen) return left ? 'left' : 'shown';
      Promise.resolve(deps.overlay.open()).catch(err => deps.notify?.('warn', err?.message ?? String(err)));
      return 'opened';
    }
    if (was?.open && deps.overlay.isOpen) {
      deps.overlay.hide({restoreFocus: false, byUser: false});
      deps.notify?.('info', 'The camp was closed for everyone.');
      return 'closed';
    }
    return 'quiet';
  }
  return {sync, get known() { return known; }};
}
