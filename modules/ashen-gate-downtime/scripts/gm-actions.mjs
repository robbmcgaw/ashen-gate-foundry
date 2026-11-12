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
import {scribingDC, defaultXp} from './standard.mjs';
import {confirmDialog, confirmDanger, formDialog} from './ag-dialogs.mjs';

const num = v => (v === '' || v === null || v === undefined ? null : Number(v));
const isRefusal = err => err?.name === 'DowntimeRefusal';

export function createGmActions({service, notify = () => {}, openOutcome = null}) {
  const find = id => { const m = service.model(); return [...m.queue, ...m.toRelease].find(r => r.id === id); };

  /** "[TEST] Mira has 10 gp." for the Approve… dialog; empty when it cannot be read (the GM decides who pays, or no coins to read). */
  const payerNote = id => { try { return service.payerNote?.(id) ?? ''; } catch { return ''; } };

  async function approve(id, adjusting = false) {
    const r = find(id);
    if (!r) return false;
    const unit = service.model().unit;
    const holds = await Promise.resolve(payerNote(id)).catch(() => '');
    // Research whose profession has no check in the Ledger (or an older Ledger): no DC to set, the GM decides the result (Robb Q6).
    const byHand = r.needsCheck === 'research' && !(service.checkChoices?.(id)?.options?.length > 0);
    // N4: the scroll this Scribing request uses is gone: offer to scribe with an Arcana check instead (the GM's choice; nothing changes unticked).
    const gone = r.useScroll ? await Promise.resolve(service.scrollGone?.(id)).catch(() => false) === true : false;
    let error = '';
    for (;;) {
      const dcDefault = r.check?.dc ?? (r.needsCheck === 'scribing' ? scribingDC(r.level) : '');
      const dcField = r.needsCheck && !(adjusting && r.status === 'pending') && !byHand ? [{name: 'dc', label: r.needsCheck === 'scribing' ? 'Arcana check DC' : 'Check DC', type: 'number', value: dcDefault,
        hint: r.needsCheck === 'scribing' ? '10 + 2 for each spell level above 1st. Change it if you like.' : `${r.profession}${r.tier ? ` (${r.tier}, ${r.xp ?? 0} XP when asked)` : ''}. Required: set the DC for this research.`}] : [];
      const scrollFields = gone ? [
        {name: 'scribeCheck', label: 'Scribe with a check instead', type: 'checkbox', checked: false, hint: `The spell scroll of ${r.spell} is no longer in ${r.actorName}'s inventory. Tick to scribe it with an Arcana check instead (same time and gold).`},
        {name: 'dc', label: 'Arcana check DC', type: 'number', value: scribingDC(r.level), hint: 'Used only when you scribe with a check instead. 10 + 2 for each spell level above 1st.'},
      ] : [];
      const v = await formDialog(`${adjusting ? 'Adjust' : 'Approve'} ${r.name} for ${r.actorName}?`, [
        ...scrollFields,
        ...dcField,
        {name: 'start', label: `First ${unit}`, type: 'number', value: r.start, hint: byHand ? 'No check: you decide the result. The Profession Ledger names no check for this profession, so there is nothing to roll. Choose Success or Not success in Write result….' : ''},
        {name: 'span', label: `${unit}s it takes`, type: 'number', value: r.span, hint: error || (r.effort === 'extended' || r.level === 0 ? 'The player proposed this. Set the time you allow.' : '')},
        {name: 'gold', label: 'Gold cost', type: 'number', value: r.gold ?? '', hint: [r.gold === null ? 'No cost is set. Leave empty for none.' : '', 'Taken when you release the result.', holds ?? ''].filter(Boolean).join(' ')},
        {name: 'pay_source', label: 'Who pays', type: 'select', value: r.pay, options: PAY_SOURCES.map(k => ({value: k, label: PAY_LABELS[k]}))},
        {name: 'reply', label: 'Note to the player', type: 'textarea', value: r.reply},
        {name: 'gm_note', label: 'Your private note', type: 'textarea', value: r.gmNote ?? ''},
      ], {ok: adjusting ? 'Save changes' : 'Approve request'});
      if (!v) return false;
      const toCheck = gone && v.scribeCheck !== undefined && v.scribeCheck !== false;
      const adj = {start: Number(v.start), span: Number(v.span), gold: num(v.gold), pay_source: v.pay_source, reply: v.reply ?? '', gm_note: v.gm_note ?? '', ...(dcField.length || toCheck ? {dc: num(v.dc)} : {}), ...(toCheck ? {useScroll: false} : {})};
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

  /** Says plainly, per request and per line, what was not given or taken. Nothing is hidden: a failed line stays outstanding until it is settled. */
  function reportDelivery(report) {
    for (const rep of report ?? []) {
      for (const l of rep.lines.filter(x => !x.ok)) {
        notify('warn', l.kind === 'cost'
          ? `${rep.actorName}: the cost (${l.label}) was not taken. ${l.reason} The result is released anyway. Use Settle outstanding… to try again, or Waive the cost….`
          : `${rep.actorName}: ${l.label} was not given. ${l.reason} It stays outstanding; use Settle outstanding… to try again.`);
      }
      for (const l of rep.lines.filter(x => x.warning)) notify('warn', `${rep.actorName}: ${l.label}. ${l.warning}`);
    }
  }

  async function release() {
    const m = service.model(), n = m.unreleased;
    if (!n) return false;
    const gifts = m.toRelease.filter(r => r.outcome && (r.outcome.items.some(i => i.include) || r.outcome.gold)).length;
    const costs = (await Promise.resolve(service.costPreview?.()).catch(() => null)) ?? [];
    const costLine = c => `${c.amount} gp from ${c.payer} (${c.name})${c.short ? `: ${c.from === 'party_stash' ? 'the party fund has' : 'has'} ${c.holds}, not enough. It is released anyway and the cost stays outstanding` : ''}`;
    const text = `Each player sees their own result in a pop-up. Nothing is announced to the table.${gifts ? ` Items and gold attached to ${gifts === 1 ? 'one result' : `${gifts} results`} are added to the characters now.` : ''}${costs.length ? ` Costs taken now: ${costs.map(costLine).join('; ')}.` : ''}`;
    if (!(await confirmDialog(text, {title: `Release ${n} ${n === 1 ? 'result' : 'results'}?`, yes: 'Release results'}))) return false;
    await service.release();
    notify('info', `Released ${countLabel(n, 'result')}.`);
    reportDelivery(await service.lastDelivery());
    return true;
  }

  /** Settle outstanding…: tries again for items and gold that did not arrive and costs not taken. Never gives or takes anything twice. */
  async function deliver() {
    const n = service.model().outstanding;
    if (!n) return false;
    if (!(await confirmDialog('Items and gold that did not reach the characters are given, and costs that were not taken are taken. Nothing is given or taken twice.', {title: `Settle ${n} ${n === 1 ? 'result' : 'results'}?`, yes: 'Settle outstanding'}))) return false;
    const report = await service.deliver();
    reportDelivery(report);
    if (report.every(r => r.complete)) notify('info', 'Everything outstanding is settled.');
    return true;
  }
  /** Waive the cost…: a released result's cost that could not be taken is let go (labelled confirmation). */
  async function waive(id) {
    const r = service.model().unsettled?.find(x => x.id === id);
    if (!r?.cost?.due) return false;
    if (!(await confirmDanger(`${r.cost.text}. It will not be taken, now or later. The Log records it.`, {title: `Waive the cost of ${r.name} for ${r.actorName}?`, yes: 'Waive the cost'}))) return false;
    await service.waiveCost(id);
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

  // ---------- checks (the owner or the GM) ----------
  const anyRequest = id => { const m = service.model(); return [...m.queue, ...m.toRelease, ...m.characters.flatMap(c => c.requests)].find(r => r.id === id); };
  /** Roll…: picks the check when the Ledger offers several, then rolls through dnd5e with the DC as the target. */
  async function roll(id) {
    const r = anyRequest(id);
    if (!r?.check) return false;
    const plan = service.checkChoices(id);
    if (!plan.options.length) { notify('warn', 'The Profession Ledger names no check for this profession. The GM decides the result.'); return false; }
    const text = `${r.actorName} rolls against DC ${r.check.dc}. The chat card shows the roll and whether it succeeded. One roll per request.`;
    let choice = plan.selected;
    if (plan.options.length > 1) {
      const v = await formDialog(`Roll the check for ${r.name}?`, [{name: 'choice', label: 'Check', type: 'select', value: String(plan.selected), hint: text,
        options: plan.options.map((o, i) => ({value: String(i), label: `${o.label}${o.kind === 'tool' ? ' (tool)' : ''}`}))}], {ok: 'Roll the check'});
      if (!v) return false;
      choice = Number(v.choice);
    } else if (!(await confirmDialog(text, {title: `Roll ${plan.options[choice].label} for ${r.name}?`, yes: `Roll ${plan.options[choice].label}`}))) return false;
    const done = await service.roll(id, {choice});
    if (!done) return false;
    notify('info', `${r.actorName}: ${done.check?.text ?? 'rolled'}.`);
    return true;
  }
  async function reroll(id) {
    const r = find(id);
    if (!r) return false;
    if (!(await confirmDialog(`${r.actorName} may roll the check of ${r.name} once more. The new roll replaces the old one.`, {title: 'Allow a re-roll?', yes: 'Allow a re-roll'}))) return false;
    await service.allowReroll(id);
    return true;
  }

  // ---------- done picking ----------
  const charName = actorId => service.model().characters.find(c => c.actorId === actorId)?.name ?? 'this character';
  async function lock(actorId) {
    const name = charName(actorId);
    if (!(await confirmDialog(`What ${name}'s player has planned and not sent is sent to you now (if they are online), and they can no longer add, change, cancel or send activities in this downtime. You can still change everything, and Unlock… reopens it.`, {title: `Mark ${name} as done picking?`, yes: 'Mark as done picking'}))) return false;
    await service.lockCharacter(actorId);
    return true;
  }
  async function unlock(actorId) {
    const name = charName(actorId);
    if (!(await confirmDialog(`${name}'s player can plan, change and send activities again.`, {title: `Unlock ${name}'s plan?`, yes: 'Unlock plan'}))) return false;
    await service.unlockCharacter(actorId);
    return true;
  }
  async function clearLog() {
    if (!(await confirmDanger('Every entry of the Downtime log is removed. Downtimes, requests, plans and results are not touched.', {title: 'Clear the Downtime log?', yes: 'Clear log'}))) return false;
    await service.clearLog();
    return true;
  }
  async function bringToCamp() {
    await service.bringToCamp();
    notify('info', 'The camp opens on every player\'s screen.');
    return true;
  }

  // ---------- the result step of the standard activities ----------
  const report = out => { notify(out?.ok ? 'info' : 'warn', out?.message ?? 'Nothing happened.'); return out?.ok === true; };
  async function craftNow(id) {
    try { return report(await service.craftNow(id)); } catch (err) { if (!isRefusal(err)) throw err; notify('warn', err.message); return false; }
  }
  async function giveRecipe(id) {
    const r = find(id);
    if (!r) return false;
    let list;
    try { list = await service.recipeChoices(id); } catch (err) { if (!isRefusal(err)) throw err; notify('warn', err.message); return false; }
    if (!list.length) { notify('warn', `No recipe of ${r.profession} is in this world.`); return false; }
    const v = await formDialog(`Give a recipe to ${r.actorName}?`, [{name: 'recipeId', label: `${r.profession} recipe`, type: 'select', value: list[0].id, options: list.map(x => ({value: x.id, label: `${x.name}${x.tier ? ` (${x.tier})` : ''}`}))}], {ok: 'Give recipe'});
    if (!v) return false;
    try { return report(await service.giveRecipe(id, v.recipeId)); } catch (err) { if (!isRefusal(err)) throw err; notify('warn', err.message); return false; }
  }
  async function awardXp(id) {
    const r = find(id);
    if (!r) return false;
    const v = await formDialog(`Award ${r.profession} XP to ${r.actorName}?`, [{name: 'amount', label: 'XP', type: 'number', value: defaultXp(r.tier), hint: `1 for an Apprentice, plus 1 for each tier beyond (${r.tier || 'Apprentice'}: ${defaultXp(r.tier)}). Awarded through the Profession Ledger.`}], {ok: 'Award XP'});
    if (!v) return false;
    try { return report(await service.awardXp(id, Number(v.amount))); } catch (err) { if (!isRefusal(err)) throw err; notify('warn', err.message); return false; }
  }
  /** Success / Not success by hand, for Research with no check to roll. Applies at once. */
  async function decide(id, success) {
    try { await service.decideCheck(id, success); notify('info', success ? 'Marked as a success. Give recipe… is open.' : 'Marked as not a success.'); return true; }
    catch (err) { if (!isRefusal(err)) throw err; notify('warn', err.message); return false; }
  }
  async function addSpell(id) {
    const r = find(id);
    if (!r) return false;
    const scrollOnly = r.useScroll && r.actions?.spell === true && r.actions?.scroll !== true;
    const text = scrollOnly ? `${r.spell} is already on ${r.actorName}'s sheet. The spell scroll is used up now.` : `${r.spell} is copied onto ${r.actorName}'s sheet; the player chooses whether it is prepared.${r.useScroll ? ' The spell scroll is used up.' : ''}`;
    const title = scrollOnly ? `Use up the spell scroll of ${r.spell}?` : `Add ${r.spell} to ${r.actorName}?`;
    if (!(await confirmDialog(text, {title, yes: scrollOnly ? 'Use up scroll' : r.useScroll ? 'Add spell and use scroll' : 'Add spell'}))) return false;
    try { return report(await service.addSpell(id)); } catch (err) { if (!isRefusal(err)) throw err; notify('warn', err.message); return false; }
  }

  return {approve, reject, resolve, release, deliver, waive, present, closeCamp, end, roll, reroll, lock, unlock, clearLog, bringToCamp, craftNow, giveRecipe, awardXp, addSpell, decide};
}
