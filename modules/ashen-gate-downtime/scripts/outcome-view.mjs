/** HTML for the result editor (write a result, attach items and gold). Pure: a context in, a string out, kit classes only. */
import {esc} from './ag-dialogs.mjs';
import {btn} from './view.mjs';

const field = (label, control, hint = '') => `<label class="ag-field"><span>${esc(label)}</span>${control}${hint ? `<span class="ag-field__hint">${esc(hint)}</span>` : ''}</label>`;

/**
 * c: {request: {name, actorName}, draft: {text, goldAmount, goldTo, items: [{uuid, name, quantity, include}], search}, hits: [{uuid, name, type}],
 *     canFund, error, dirty}
 */
/** The result step of a standard activity: Craft now (Ledger), Give recipe and Award XP (Research), Add spell to sheet (Scribing). */
export function standardStepHtml(r, {decide = false} = {}) {
  const a = r.actions ?? {}, rows = [];
  const done = text => `<span class="ag-badge ag-badge--ok">${esc(text)}</span>`;
  if (r.recipeId) rows.push(`<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">Craft ${esc(r.what)}</span><span class="ag-row__meta">The Profession Ledger uses the materials, makes the item and offers its XP.</span></span>
    <span class="ag-row__end">${a.crafted ? done(a.crafted) : btn('std-craft', 'Craft now…', {kind: 'sm', aria: `Craft ${r.what} for ${r.actorName}`})}</span></li>`);
  if (r.professionId) {
    const passed = r.check?.success === true;
    const decided = decide && typeof r.check?.success === 'boolean';
    const meta = decide ? (decided ? r.check.text ?? '' : 'No check to roll: the Profession Ledger names none for this profession. You decide: success or not.')
      : !r.check ? 'Set the DC with Adjust… first.' : r.check.total === null ? `${r.check.text}. A recipe can be given once the check succeeds.` : r.check.text;
    const choose = decide && !a.recipe ? `<span class="ag-segmented" role="group" aria-label="${esc(`Result of the ${r.profession} research`)}">${btn('std-decide', 'Mark as success', {kind: 'sm', data: {value: 'yes'}, aria: `Mark the ${r.profession} research of ${r.actorName} as a success`}).replace('<button ', `<button aria-pressed="${r.check?.success === true}" `)}${btn('std-decide', 'Mark as not a success', {kind: 'sm', data: {value: 'no'}, aria: `Mark the ${r.profession} research of ${r.actorName} as not a success`}).replace('<button ', `<button aria-pressed="${r.check?.success === false}" `)}</span>` : '';
    rows.push(`<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(r.profession)} research</span><span class="ag-row__meta">${esc(meta)}</span></span>
      <span class="ag-row__end">${choose}${a.recipe ? done(`Given: ${a.recipe}`) : btn('std-recipe', 'Give recipe…', {kind: 'sm', disabled: !passed, aria: `Give a ${r.profession} recipe to ${r.actorName}`})}${a.xp ? done(`${a.xp} XP awarded`) : btn('std-xp', 'Award XP…', {kind: 'sm', aria: `Award ${r.profession} XP to ${r.actorName}`})}</span></li>`);
  }
  if (r.spellUuid) {
    const ok = r.useScroll || r.check?.success === true;
    const meta = r.useScroll ? 'From a scroll: no check. The scroll is used up.' : r.check ? r.check.text : 'Set the DC with Adjust… first.';
    rows.push(`<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">Scribe ${esc(r.spell)}</span><span class="ag-row__meta">${esc(meta)}</span></span>
      <span class="ag-row__end">${a.spell && r.useScroll && !a.scroll ? done('Added to the sheet') + btn('std-spell', 'Use up the scroll…', {kind: 'sm', aria: `Use up the spell scroll of ${r.spell} for ${r.actorName}`})
        : a.spell ? done(a.scroll ? 'Added, scroll used' : 'Added to the sheet') : btn('std-spell', 'Add spell to sheet…', {kind: 'sm', disabled: !ok, aria: `Add ${r.spell} to ${r.actorName}`})}</span></li>`);
  }
  if (!rows.length) return '';
  return `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Activity</h3><span class="ag-badge">Applies now</span></div><ul class="ag-rows">${rows.join('')}</ul></div>`;
}

/** "Charge the cost": on unless the GM unticks it (a failed Scribing check still spends the gold, Robb Q3). Only when there is a cost to take. */
export function costHtml(r, d) {
  if (!(typeof r.gold === 'number' && r.gold > 0) || r.pay === 'gm') return '';
  const who = r.pay === 'party_stash' ? 'the party fund' : r.actorName;
  const failed = r.check && r.check.success === false;
  const hint = `${r.gold} gp from ${who}, taken when you release results.${failed ? ' The check did not succeed: the gold is still spent unless you untick this.' : ''} Untick to let it go.`;
  return `<div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Cost</h3></div>
    <label class="ag-field agdt-check"><span><input type="checkbox" data-bind="chargeCost"${d.chargeCost !== false ? ' checked' : ''}> Charge the cost</span><span class="ag-field__hint">${esc(hint)}</span></label></div>`;
}

export function outcomeEditorHtml(c) {
  const d = c.draft, r = c.request;
  const rows = d.items.map((l, i) => `<li class="ag-row"><span class="ag-row__main"><label class="agdt-check"><input type="checkbox" data-bind="inc:${i}"${l.include ? ' checked' : ''} aria-label="${esc(`Give ${l.name}`)}"> <span class="ag-row__title">${esc(l.name)}</span></label>
      <span class="ag-row__meta">${l.include ? 'Added to the character when you release results.' : 'Left out. Tick it to give it.'}</span></span>
      <span class="ag-row__end"><label class="ag-field agdt-qty"><span class="ag-sr-only">Quantity of ${esc(l.name)}</span><input type="number" min="1" max="999" step="1" data-bind="qty:${i}" value="${esc(l.quantity)}"></label>${btn('item-remove', 'Remove', {kind: 'sm', data: {index: i}, aria: `Remove ${l.name}`})}</span></li>`).join('');
  const hits = d.search.trim() ? (c.hits.length ? `<ul class="ag-rows" aria-label="Matching items">${c.hits.map(h => `<li class="ag-row"><span class="ag-row__main"><span class="ag-row__title">${esc(h.name)}</span><span class="ag-row__meta">${esc(h.type ?? '')}</span></span><span class="ag-row__end">${btn('item-add', 'Add', {kind: 'sm', data: {uuid: h.uuid}, aria: `Add ${h.name}`})}</span></li>`).join('')}</ul>` : '<p class="ag-field__hint" role="status">No item in this world matches. Drag one from a compendium instead.</p>') : '';
  return `<div class="ag-window agdt-outcome"><div class="ag-scroll agdt-pane" data-keep="outcome">
    <p class="ag-eyebrow">${esc(r.actorName)}</p><h2 class="ag-section__title">${esc(r.name)}</h2>
    ${standardStepHtml(r, {decide: c.decide === true})}
    ${field('What happens', `<textarea rows="4" maxlength="2000" data-bind="text">${esc(d.text)}</textarea>`, 'Only you see this until you release results.')}
    ${costHtml(r, d)}
    <div class="ag-card"><div class="ag-card__head"><h3 class="ag-card__title">Gold</h3></div>
      <div class="ag-form-grid">${field('Gold to pay (gp)', `<input type="number" min="0" max="1000000" step="1" data-bind="goldAmount" value="${esc(d.goldAmount)}">`, 'Leave empty for none. Paid when you release results.')}
      ${c.canFund ? field('Pay it to', `<select data-bind="goldTo"><option value="character"${d.goldTo === 'character' ? ' selected' : ''}>The character</option><option value="fund"${d.goldTo === 'fund' ? ' selected' : ''}>The party fund</option></select>`) : ''}</div></div>
    <div class="ag-card" data-drop="items"><div class="ag-card__head"><h3 class="ag-card__title">Items</h3></div>
      <p class="ag-field__hint">Drag an item here from the Items directory or a compendium, or search this world's items. Items are added to the character's inventory when you release results. Untick one to leave it out.</p>
      ${field('Search items', `<input type="search" data-bind="search" value="${esc(d.search)}" placeholder="Item name">`)}
      ${hits}
      ${rows ? `<ul class="ag-rows">${rows}</ul>` : '<p class="ag-field__hint">No items attached.</p>'}</div>
    <div id="agdt-outcome-err" role="alert">${c.error ? `<p class="ag-notice ag-notice--danger"><span>${esc(c.error)}</span></p>` : ''}</div></div>
    <footer class="ag-footer">${btn('outcome-cancel', 'Cancel')}<span class="ag-footer__status" role="status">${c.dirty ? 'Unsaved changes' : ''}</span>${btn('outcome-save', 'Save result', {kind: 'primary'})}</footer></div>`;
}
