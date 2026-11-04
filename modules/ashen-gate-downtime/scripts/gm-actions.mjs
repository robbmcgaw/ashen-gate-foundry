/**
 * The GM's request and presenting actions, one set used by the Downtime window and by the Camp view so both ask the same questions, run the
 * same service methods and apply the same rules (the rules live in ops.mjs / service.mjs, nothing is decided here). Each action resolves true
 * when something changed, false when the GM cancelled. Refusals from the service (DowntimeRefusal) are shown inside the form when there is
 * one and rethrown otherwise. The GM check is the service's: a non-GM is refused there whatever button was pressed.
 *
 * deps: {service, notify(kind, message), openOutcome(request) -> Promise<boolean> (the result editor; without it the text-only form is used)}
 */
import {PAY_SOURCES, PAY_LABELS} from './constants.mjs';
import {countLabel} from './rules.mjs';
import {confirmDialog, confirmDanger, formDialog} from './ag-dialogs.mjs';

const num = v => (v === '' || v === null || v === undefined ? null : Number(v));
const isRefusal = err => err?.name === 'DowntimeRefusal';

export function createGmActions({service, notify = () => {}, openOutcome = null}) {
  const find = id => { const m = service.model(); return [...m.queue, ...m.toRelease].find(r => r.id === id); };

  async function approve(id, adjusting = false) {
    const r = find(id);
    if (!r) return false;
    const unit = service.model().unit;
    let error = '';
    for (;;) {
      const v = await formDialog(`${adjusting ? 'Adjust' : 'Approve'} ${r.name} for ${r.actorName}?`, [
        {name: 'start', label: `First ${unit}`, type: 'number', value: r.start},
        {name: 'span', label: `${unit}s it takes`, type: 'number', value: r.span, hint: error || (r.effort === 'extended' || r.level === 0 ? 'The player proposed this. Set the time you allow.' : '')},
        {name: 'gold', label: 'Gold cost', type: 'number', value: r.gold ?? '', hint: r.gold === null ? 'No cost is set. Leave empty for none.' : ''},
        {name: 'pay_source', label: 'Who pays', type: 'select', value: r.pay, options: PAY_SOURCES.map(k => ({value: k, label: PAY_LABELS[k]}))},
        {name: 'reply', label: 'Note to the player', type: 'textarea', value: r.reply},
        {name: 'gm_note', label: 'Your private note', type: 'textarea', value: r.gmNote ?? ''},
      ], {ok: adjusting ? 'Save changes' : 'Approve request'});
      if (!v) return false;
      const adj = {start: Number(v.start), span: Number(v.span), gold: num(v.gold), pay_source: v.pay_source, reply: v.reply ?? '', gm_note: v.gm_note ?? ''};
      try { await (adjusting ? service.adjust(id, adj) : service.approve(id, adj)); return true; }
      catch (err) { if (!isRefusal(err)) throw err; error = err.message; }
    }
  }

  async function reject(id) {
    const r = find(id);
    if (!r) return false;
    const v = await formDialog(`Decline ${r.name} for ${r.actorName}?`, [
      {name: 'reply', label: 'Note to the player', type: 'textarea', value: r.reply, hint: 'The player sees this.'},
      {name: 'gm_note', label: 'Your private note', type: 'textarea', value: r.gmNote ?? ''},
    ], {ok: 'Decline request'});
    if (!v) return false;
    await service.reject(id, {reply: v.reply ?? '', gm_note: v.gm_note ?? ''});
    return true;
  }

  async function resolve(id) {
    const r = find(id);
    if (!r) return false;
    if (openOutcome) return openOutcome(r);
    let text = typeof r.result === 'string' ? r.result : '', error = '';
    for (;;) {
      const v = await formDialog(`Result: ${r.name} for ${r.actorName}`, [{name: 'text', label: 'What happens', type: 'textarea', value: text, hint: error || 'Only you see this until you release results.'}], {ok: 'Save result'});
      if (!v) return false;
      text = v.text ?? '';
      try { await service.resolve(id, {text}); return true; } catch (err) { if (!isRefusal(err)) throw err; error = err.message; }
    }
  }

  /** Says plainly, per request and per line, what was not given. Nothing is hidden: a failed line stays outstanding until it is given or left out. */
  function reportDelivery(report) {
    for (const rep of report ?? []) {
      for (const l of rep.lines.filter(x => !x.ok)) notify('warn', `${rep.actorName}: ${l.label} was not given. ${l.reason} It stays outstanding; use Give outstanding items… to try again.`);
      for (const l of rep.lines.filter(x => x.warning)) notify('warn', `${rep.actorName}: ${l.label}. ${l.warning}`);
    }
  }

  async function release() {
    const m = service.model(), n = m.unreleased;
    if (!n) return false;
    const gifts = m.toRelease.filter(r => r.outcome && (r.outcome.items.some(i => i.include) || r.outcome.gold)).length;
    const text = `Each player sees their own result in a pop-up. Nothing is announced to the table.${gifts ? ` Items and gold attached to ${gifts === 1 ? 'one result' : `${gifts} results`} are added to the characters now.` : ''}`;
    if (!(await confirmDialog(text, {title: `Release ${n} ${n === 1 ? 'result' : 'results'}?`, yes: 'Release results'}))) return false;
    await service.release();
    notify('info', `Released ${countLabel(n, 'result')}.`);
    reportDelivery(await service.lastDelivery());
    return true;
  }

  /** Tries again for items and gold that did not arrive. Safe to repeat: what was given is never given twice. */
  async function deliver() {
    if (!service.model().outstanding) return false;
    const report = await service.deliver();
    reportDelivery(report);
    if (report.every(r => r.complete)) notify('info', 'Everything outstanding was given.');
    return true;
  }

  /** "Present to players…": first press presents; later presses bring the camp back for players who left it. The tick follows GM Setup. */
  async function present() {
    const m = service.model(), p = m.period, cfg = service.config();
    if (!p) return false;
    const hasPicture = Boolean(cfg.camp.image), again = p.status === 'presented';
    const title = again ? 'Show the camp to players again?' : `Present ${p.label}?`;
    const text = again ? 'The camp opens again on every screen, including for players who left it.' : `Players will see ${p.label} and can start choosing activities.`;
    const ok = again ? 'Show the camp' : 'Present downtime';
    if (!hasPicture) {
      if (again) { notify('warn', 'Choose a campsite picture in GM Setup > Camp first. Without one the camp does not open by itself.'); return false; }
      if (!(await confirmDialog(text, {title, yes: ok}))) return false;
      await service.presentPeriod({openCamp: false});
      return true;
    }
    const v = await formDialog(title, [{name: 'openCamp', label: 'Also open the camp on every screen', type: 'checkbox', checked: again ? true : cfg.camp.autoOpen, hint: text}], {ok});
    if (!v || (again && v.openCamp === undefined)) return false;
    await service.presentPeriod({openCamp: v.openCamp !== undefined});
    return true;
  }

  async function closeCamp() {
    if (!(await confirmDanger('The camp closes on every screen, including players who are still in it. The downtime goes on, and you can show the camp again with Present to players.', {title: 'Close the camp for everyone?', yes: 'Close camp for everyone'}))) return false;
    await service.setCampOpen(false);
    return true;
  }

  async function end() {
    const m = service.model(), waiting = m.queue.filter(r => r.status === 'pending').length;
    const text = `${waiting ? `${waiting} ${waiting === 1 ? 'request is' : 'requests are'} still waiting and will be cancelled. ` : ''}${m.period.carryOver ? 'Unspent time is kept for the next downtime.' : 'Unspent time is lost.'}`;
    if (!(await confirmDanger(text, {title: `End ${m.period.label}?`, yes: 'End downtime'}))) return false;
    await service.closePeriod();
    return true;
  }

  return {approve, reject, resolve, release, deliver, present, closeCamp, end};
}
