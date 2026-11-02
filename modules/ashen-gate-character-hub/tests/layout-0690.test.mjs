/** 0.69.0: Effects tab layout (the Locations tree it once covered was replaced by the current-location card in 0.73.0; see locations-card-0730.test.mjs). Mocked Foundry: proves markup, options and CSS text, not how the live Hub looks. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {installGlobals, makeActor, users} from './foundry-mock.mjs';
import * as fx from '../scripts/effects.mjs';
import {ashenGateTab} from '../scripts/partners.mjs';
import {toggleSection, collapsedState} from '../scripts/collapse.mjs';
import {fieldKey} from '../scripts/redraw.mjs';

const CSS = fs.readFileSync(new URL('../styles/character-hub.css', import.meta.url), 'utf8');
const rules = css => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({sel: m[1].trim(), body: m[2]}));

function eff(o, parent) {
  const e = {documentName: 'ActiveEffect', id: o.id, name: o.name, img: 'e.svg', disabled: !!o.disabled, origin: null, flags: {}, statuses: new Set(), isTemporary: !!o.temporary,
    isSuppressed: false, duration: {label: o.dur ?? ''}, parent, getDurationParts() { return e.duration.label ? [e.duration.label] : []; }};
  return e;
}
function setup(user = users.owner) {
  installGlobals({user});
  const actor = makeActor({items: [{id: 'amu', name: '[TEST] Amulet of the Devout, +1', type: 'equipment'}]});
  const own = [eff({id: 'a', name: '[TEST] Bless', temporary: true, dur: '1 minute'}, actor), eff({id: 'b', name: '[TEST] Hand'}, actor)];
  const amu = actor.items.get('amu'); amu.documentName = 'Item';
  const fromItem = eff({id: 'r', name: '[TEST] Amulet glow'}, amu);
  actor.effects = new Map(own.map(e => [e.id, e]));
  actor.allApplicableEffects = function* () { yield* own; yield fromItem; };
  return actor;
}
const rowOf = (html, id) => html.match(new RegExp(`<li class="agch-fxrow[^"]*" data-effect-key="[^"]*:${id}">[\\s\\S]*?</li>`))?.[0] ?? '';

test('effect row: one source line, controls on the title row, no head grid', () => {
  const html = fx.effectsTab({actor: setup(), editable: true});
  const row = rowOf(html, 'r');
  assert.ok(row, 'item effect row');
  assert.equal((row.match(/\[TEST\] Amulet of the Devout, \+1/g) ?? []).length, 1, 'the item name appears once');
  assert.doesNotMatch(row, /Comes from/);
  assert.match(row, /\(edit it on the item\)/);
  const title = row.match(/<div class="agch-fxrow__title">[\s\S]*?<\/div>/)[0];
  assert.match(title, /agch-fxrow__name/); assert.match(title, /role="switch"/); assert.match(title, /data-action="effect-edit"/);
  assert.doesNotMatch(row.replace(title, ''), /role="switch"|data-action="effect-edit"/, 'nothing but the meta line is outside the title row');
  assert.doesNotMatch(html, /agch-fxhead/);
  assert.match(html, /Switches apply now/); assert.match(html, /data-action="effect-add"/);
  assert.match(row, /data-tooltip-direction="UP"/, 'tooltips open above the control, away from the help text');
});

test('trash only for effects the character owns; none on item effects; disabled with a reason when not allowed', () => {
  const actor = setup();
  const html = fx.effectsTab({actor, editable: true});
  assert.match(rowOf(html, 'b'), /data-action="effect-delete"/);
  assert.doesNotMatch(rowOf(html, 'r'), /effect-delete/);
  assert.match(rowOf(html, 'r'), /data-action="effect-edit"/, 'edit and the switch stay on item effects');
  const gmHtml = fx.effectsTab({actor: setup(users.gm), editable: true});
  assert.doesNotMatch(rowOf(gmHtml, 'r'), /effect-delete/);
  const ro = fx.effectsTab({actor: setup(users.observer), editable: false});
  assert.doesNotMatch(ro, /effect-delete|effect-edit/);
});

test('three groups are collapsible buttons, empty ones say None., state is remembered and focus identity survives', async () => {
  const actor = setup();
  const html = fx.effectsTab({actor, editable: true});
  for (const key of ['effects:temporary', 'effects:passive', 'effects:inactive']) assert.match(html, new RegExp(`data-action="section-toggle" data-key="${key}" data-ag-always aria-expanded="true"`));
  assert.match(html, /<section[^>]*data-sec="effects:inactive"[\s\S]*?None\./);
  // the toggle flips the DOM in place (no re-render), saves, and the next render reads it back
  const attrs = {'aria-expanded': 'true'}, body = {hidden: false};
  const button = {setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: k => attrs[k], classList: {contains: () => false}};
  const root = {querySelectorAll: sel => (sel.includes('data-sec-body') ? [body] : [button])};
  await toggleSection(root, 'effects:passive');
  assert.equal(attrs['aria-expanded'], 'false'); assert.equal(body.hidden, true); assert.equal(collapsedState()['effects:passive'], true);
  const again = fx.effectsTab({actor, editable: true});
  assert.match(again, /data-key="effects:passive" data-ag-always aria-expanded="false"/);
  assert.match(again, /data-sec-body="effects:passive" hidden/);
  const el = a => ({tagName: 'BUTTON', attributes: Object.entries(a).map(([name, value]) => ({name, value}))});
  assert.equal(fieldKey(el({'data-action': 'section-toggle', 'data-key': 'effects:passive', 'aria-expanded': 'true'})), fieldKey(el({'data-action': 'section-toggle', 'data-key': 'effects:passive', 'aria-expanded': 'false'})), 'same focus key before and after');
});

test('radius guard: no container rule uses the pill radius; the Effects row uses the box radius', () => {
  const pillOk = /(switch|knob|chip|badge|btn|button|hotbtn|prep|rail__tab|idlink|coinchip|cchip|placed|hp__|corb|count|dot|pill)/i;
  const bad = rules(CSS).filter(r => /agch-(fx|loc)/.test(r.sel) && /radius[^;]*(radius-control|999px)/.test(r.body) && !pillOk.test(r.sel));
  assert.deepEqual(bad.map(r => r.sel), [], 'effects and locations containers are not pills');
  const row = rules(CSS).find(r => /^\.agch-app \.agch-fxrow$/.test(r.sel));
  assert.match(row.body, /border-radius: var\(--ag-radius\)/);
  const anyContainer = rules(CSS).filter(r => /\{?/.test(r.body) && /border-radius: *(var\(--ag-radius-control\)|999px)/.test(r.body) && /(__row|__card|__box|__panel|row\b|list)/.test(r.sel) && !pillOk.test(r.sel));
  assert.deepEqual(anyContainer.map(r => r.sel), [], 'no other row / list / panel container has a pill');
});
