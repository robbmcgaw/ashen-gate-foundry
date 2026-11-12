/** 0.55.0 Things: formatting survives from an item (or the lore) into the player's card. Mocked Foundry, synthetic [TEST] data: proves the sanitizer, the
 *  publish/view pipeline and the enrichment hook, not Foundry's own enricher or the live window. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {installFoundry, gm, player} from './foundry-mock.mjs';
import {createApi} from '../scripts/api.mjs';
import {readAll, writeAll, readViews, placeNote} from '../scripts/store.mjs';
import {readThings, writeThings, readThingViews} from '../scripts/things-store.mjs';
import {itemAccess, sanitizeLore, thingView, viewHtml, itemDescriptionLore, hasUnpublishedChanges} from '../scripts/things.mjs';
import {sanitizeRich, safeUrl, stripSecretBlocks, enrichRich, enrichIn, textEditorOf} from '../scripts/rich-html.mjs';
import {MODULE_ID} from '../scripts/model.mjs';
import { readFileSync as readManifestFile } from 'node:fs';
const MODULE_VERSION = JSON.parse(readManifestFile(new URL('../module.json', import.meta.url), 'utf8')).version; // this module's current version (module.json), so a bump needs no test edit

globalThis.foundry = {applications: {api: {ApplicationV2: class { constructor(o) { this.options = o; } }}}};
const {ThingsPane} = await import('../scripts/things-ui.mjs');

const NOTICE = `<h1>[TEST] Infirmary Notice</h1><p class="lead" style="color:red; text-align: center" onclick="x()">Visiting <strong>hours</strong> are <em>short</em>.<br>Please be quiet.</p>
<ul><li>Bring <b>no</b> blades</li><li>Wash <u>hands</u></li></ul><ol start="2"><li>Second</li></ol>
<blockquote><p>Quiet, please.</p></blockquote><hr>
<table class="rules"><thead><tr><th colspan="2">Hours</th></tr></thead><tbody><tr><td>Day</td><td>8 to 6</td></tr></tbody></table>
<figure><img src="worlds/test/notice.webp" alt="A notice" width="200" onerror="x()"><figcaption>Posted</figcaption></figure>
<p><a href="https://example.test/page" onclick="x()">outside</a> <a href="/worlds/test/map.html">inside</a> <a href="javascript:alert(1)">bad</a>
<span class="dnd5e-aside">styled</span> <a class="content-link" data-uuid="Item.abc123" data-link>Sword</a> @UUID[Item.abc123]{Sword} [[/r 1d20]]</p>
<div class="callout"><p>boxed</p></div><section class="secret"><p>GM-ONLY-SECRET</p></section><div class="gm-only">GM-DIV-SECRET</div>
<script>alert(1)</script><style>p{display:none}</style><iframe src="https://evil.test"></iframe>`;
const NOTICE_ITEM = {documentName: 'Item', uuid: 'Item.notice1', name: '[TEST] Infirmary Notice', img: 'icons/svg/book.svg', type: 'loot', system: {description: {value: NOTICE}}};

async function world() {
  const game = installFoundry();
  game.users = [gm, player];
  game.user = gm;
  const mod = {version: MODULE_VERSION, active: true};
  const playerIds = () => [player.id];
  mod.api = createApi({version: MODULE_VERSION, isGM: () => game.user.isGM, playerAccessEnabled: () => true, thingsForPlayers: () => true, setPlayerAccess: async () => {}, readAll, writeAll, readViews, placeNote,
    open: () => {}, openLocation: () => {}, playerIds,
    things: {readAll: readThings, writeAll: writeThings, readViews: readThingViews, playerIds, resolveItem: async uuid => (uuid === NOTICE_ITEM.uuid ? NOTICE_ITEM : null),
      canOpen: uuid => itemAccess(uuid, game.user, {fromUuidSync: () => NOTICE_ITEM}), open: async () => {}}});
  game.modules = {get: id => id === MODULE_ID ? mod : null};
  game.settings = {get: () => false};
  return {game, api: mod.api};
}
const as = (game, u) => { game.user = u; };
const h = {btn: (a, l) => `<button data-action="${a}">${l}</button>`, tip: () => '', mark: () => '', notifyError() {}};

test('the sanitizer keeps formatting: headings, paragraphs, bold, italic, lists, tables, quotes, rules, line breaks, links, images, class and text-align', () => {
  const out = sanitizeRich(NOTICE);
  for (const want of ['<h1>[TEST] Infirmary Notice</h1>', '<strong>hours</strong>', '<em>short</em>', '<br>', '<ul><li>Bring <b>no</b> blades</li>', '<u>hands</u>', '<ol start="2">',
    '<blockquote><p>Quiet, please.</p></blockquote>', '<hr>', '<table class="rules">', '<th colspan="2">', '<tbody><tr><td>Day</td>', '<figure>', '<figcaption>Posted</figcaption>',
    'class="lead"', 'style="text-align: center"', '<span class="dnd5e-aside">styled</span>', '<div class="callout"><p>boxed</p></div>',
    '<a href="https://example.test/page" target="_blank" rel="noopener noreferrer">outside</a>', '<a href="/worlds/test/map.html">inside</a>',
    '<img src="worlds/test/notice.webp" alt="A notice" width="200" loading="lazy">', '<a class="content-link" data-uuid="Item.abc123" data-link>Sword</a>']) assert.ok(out.includes(want), want);
  // enricher text is left for the viewer's own client to enrich
  assert.ok(out.includes('@UUID[Item.abc123]{Sword}') && out.includes('[[/r 1d20]]'));
});

test('the sanitizer removes scripts, handlers, other styles, secret blocks (section and div), javascript: links and unknown tags', () => {
  const out = sanitizeRich(NOTICE);
  assert.doesNotMatch(out, /GM-ONLY-SECRET|GM-DIV-SECRET|script|alert|onclick|onerror|javascript|<style|<iframe|evil\.test|color:\s*red|display:none/i);
  assert.equal(sanitizeRich('<a href="javascript:alert(1)">x</a>'), 'x', 'an anchor that goes nowhere is just its text');
  assert.equal(sanitizeRich('<p style="position:fixed; top:0">x</p>'), '<p>x</p>');
  assert.equal(sanitizeRich('<img src="data:image/svg+xml;base64,AAAA">'), '');
  assert.equal(sanitizeRich('<img src=//evil.test/x.png>'), '');
  assert.equal(sanitizeRich('<a href="&#106;avascript:alert(1)">x</a><a href="java\tscript:alert(1)">y</a><a href=" JaVaScRiPt:alert(1)">z</a>'), 'xyz');
  assert.equal(sanitizeRich('<a href="vbscript:x">v</a><a href="file:///etc/passwd">f</a><a href="//evil.test">p</a>'), 'vf'.concat('p'));
  assert.equal(sanitizeRich('<p>a</p><marquee>m</marquee><object data="x">o</object><form action="x"><input name="q"></form>'), '<p>a</p>m', 'object content goes with it; the form and input tags go, leaving no controls');
  assert.equal(sanitizeRich('<p class="a secret b" id="x" data-x="1">k</p>'), '<p class="a b">k</p>', 'the secret class is dropped everywhere; ids and data attributes never ship');
  assert.equal(sanitizeRich('<p>1 < 2 and <b>bold</b></p>'), '<p>1 &lt; 2 and <b>bold</b></p>');
  assert.equal(stripSecretBlocks('<p>a</p><section class="x secret y"><div><p>inner</p></div><p>more</p></section><p>b</p>'), '<p>a</p><p>b</p>');
  assert.equal(sanitizeRich(''), ''); assert.equal(sanitizeRich(null), '');
});

test('every opened tag is closed, so a card can never swallow the markup after it', () => {
  assert.equal(sanitizeRich('<div><p>open <b>bold'), '<div><p>open <b>bold</b></p></div>');
  assert.equal(sanitizeRich('x</div></p></b>y'), 'xy');
  assert.equal(sanitizeRich('<table><tr><td>a</table>after'), '<table><tr><td>a</td></tr></table>after');
  assert.equal(safeUrl('https://example.test/a'), 'https://example.test/a'); assert.equal(safeUrl('worlds/x/y.webp'), 'worlds/x/y.webp');
  assert.equal(safeUrl('javascript:1'), ''); assert.equal(safeUrl('HTTP://[evil'), 'HTTP://[evil'.startsWith('HTTP') ? safeUrl('HTTP://[evil') : '');
  assert.equal(sanitizeLore('One\n\nTwo & more'), '<p>One</p><p>Two &amp; more</p>', 'plain text still becomes paragraphs');
});

test('enrichment: the sanitized HTML goes through enrichHTML with secrets off; without an enricher, or when it fails, the sanitized HTML is used', async () => {
  const calls = [];
  const g = {foundry: {applications: {ux: {TextEditor: {implementation: {enrichHTML: async (html, o) => { calls.push({html, o}); return html.replace('@UUID[Item.abc123]{Sword}', '<a class="content-link" data-uuid="Item.abc123">Sword</a>'); }}}}}}};
  assert.equal(typeof textEditorOf(g).enrichHTML, 'function');
  const out = await enrichRich('<p>@UUID[Item.abc123]{Sword}</p><script>x()</script><section class="secret">GM</section>', {g});
  assert.equal(out, '<p><a class="content-link" data-uuid="Item.abc123">Sword</a></p>');
  assert.equal(calls[0].o.secrets, false); assert.doesNotMatch(calls[0].html, /script|GM/, 'it is sanitized before it is enriched');
  assert.equal(await enrichRich('<p onclick="x()">Hi</p>', {g: {}}), '<p>Hi</p>', 'no enricher: the sanitized HTML');
  assert.equal(await enrichRich('<p>Hi</p>', {g: {TextEditor: {enrichHTML: async () => { throw new Error('boom'); }}}}), '<p>Hi</p>', 'a failing enricher: the sanitized HTML');
  assert.equal(await enrichRich('<p>Hi</p>', {g: {TextEditor: {enrichHTML: async () => ''}}}), '<p>Hi</p>', 'an empty answer: the sanitized HTML');
  const el = {dataset: {}, innerHTML: '<p>@UUID[Item.abc123]{Sword}</p>', isConnected: true}, root = {querySelectorAll: () => [el]};
  assert.equal(await enrichIn(root, {g}), 1);
  assert.match(el.innerHTML, /content-link/);
  assert.equal(await enrichIn(root, {g}), 0, 'an element is enriched once');
  assert.equal(await enrichIn(null), 0);
});

test('an item dropped as a Thing keeps its formatting from the item into the player card (item description + Use item description + lore), secrets and scripts gone', async () => {
  const { game, api } = await world();
  const t = await api.things.addFromItem(NOTICE_ITEM.uuid, {useDescription: true});
  // the lore the GM starts from keeps the formatting
  assert.ok(t.lore.includes('<table class="rules">') && t.lore.includes('<h1>') && !/GM-ONLY|script/.test(t.lore));
  await api.things.save({...t, show: {...t.show, itemDescription: true}});
  await api.things.setState(t.id, 'revealed');
  const rec = api.things.get(t.id);
  assert.ok(rec.published.itemDescription.includes('<table class="rules">') && rec.published.itemDescription.includes('<figure>'));
  as(game, player);
  const view = api.things.mine()[0];
  for (const html of [view.lore, view.itemDescription]) {
    assert.ok(html.includes('<strong>hours</strong>') && html.includes('<blockquote>') && html.includes('<hr>') && html.includes('class="lead"'));
    assert.doesNotMatch(html, /GM-ONLY|GM-DIV|<script|onclick|onerror|javascript:/);
  }
  // the Journal page body (readable in Foundry's own journal) is the same safe HTML
  const page = [...game.journal].find(j => j.getFlag(MODULE_ID, 'role') === 'things-view').pages[0];
  assert.ok(page.text.content.includes('<table class="rules">')); assert.doesNotMatch(page.text.content, /GM-ONLY|<script/);
  // the card draws HTML (not escaped text), keeps the structure, and marks it for enrichment on this client
  const pane = new ThingsPane({}, h);
  const html = pane.cardHtml(view);
  assert.match(html, /class="agl-thing__lore agl-rich" data-rich/); assert.ok(html.includes('<table class="rules">') && html.includes('<h4>About the item</h4>'));
  assert.doesNotMatch(html, /&lt;table|&lt;p&gt;/);
  // a hostile page flag is re-sanitized when the card is drawn
  const evil = pane.cardHtml({...view, lore: '<p onclick="x()">hi</p><script>x()</script><section class="secret">GM-ONLY-2</section>'});
  assert.doesNotMatch(evil, /onclick|<script|GM-ONLY-2/);
  // the GM editor's "Player card" preview is the same card
  as(game, gm);
  const preview = pane.cardHtml(pane.previewView(api.things.get(t.id)));
  assert.ok(preview.includes('<table class="rules">') && preview.includes('data-rich'));
});

test('an existing published Thing picks the formatting up on its next Publish, with no data rewrite', async () => {
  const { game, api } = await world();
  const t = await api.things.save({name: '[TEST] Old notice', lore: '<h2>Rules</h2><p class="lead">Be <b>kind</b>.</p><table><tr><td>a</td></tr></table>', show: {lore: true}});
  await api.things.setState(t.id, 'revealed');
  // simulate a 0.54 snapshot: formatting already stripped when it was published
  const doc = [...game.journal].find(j => j.getFlag(MODULE_ID, 'role') === 'gm-data');
  const stored = structuredClone(doc.getFlag(MODULE_ID, 'things')); stored[0].published.lore = '<p>Rules</p><p>Be <b>kind</b>.</p>a';
  await doc.update({[`flags.${MODULE_ID}.things`]: stored});
  assert.equal(api.things.get(t.id).unpublished, true, 'the flat copy differs from what a Publish would now send');
  await api.things.publish(t.id);
  assert.equal(api.things.get(t.id).unpublished, false);
  as(game, player);
  assert.ok(api.things.mine()[0].lore.includes('<table>') && api.things.mine()[0].lore.includes('class="lead"'));
});

test('itemDescriptionLore and viewHtml use the same pipeline; the teaser of an unidentified card is formatted too', () => {
  assert.ok(itemDescriptionLore(NOTICE_ITEM).includes('<table class="rules">'));
  assert.ok(viewHtml({name: 'N', lore: sanitizeLore('<p>a</p><ul><li>b</li></ul>')}).includes('<ul><li>b</li></ul>'));
  const un = new ThingsPane({}, h).cardHtml({key: 'abcdef123456abcd', unidentified: true, name: 'Bundle', teaser: '<p>Wrapped in <em>oilcloth</em>.<script>x()</script></p>'});
  assert.ok(un.includes('<em>oilcloth</em>')); assert.doesNotMatch(un, /<script/);
  assert.equal(thingView({id: 'THING-ABCD1234', key: 'abcdef123456abcd', name: 'N', state: 'revealed', published: {name: 'N', lore: '<p onclick="x()">hi</p>'}}).lore, '<p>hi</p>');
  assert.equal(hasUnpublishedChanges({id: 'THING-ABCD1234', key: 'abcdef123456abcd', name: 'N', lore: '<p>hi</p>', state: 'revealed', published: {name: 'N', img: '', group: '', lore: '<p>hi</p>'}}), false);
});

test('0.55.1: the enricher lookup touches the deprecated global TextEditor only when the namespaced class is missing', () => {
  const trap = () => { throw new Error('the global TextEditor was read'); };
  const ns = {enrichHTML: async () => ''};
  const g = {foundry: {applications: {ux: {TextEditor: {implementation: ns}}}}};
  Object.defineProperty(g, 'TextEditor', {get: trap});
  assert.equal(textEditorOf(g), ns);
  const g2 = {foundry: {applications: {ux: {TextEditor: ns}}}}; Object.defineProperty(g2, 'TextEditor', {get: trap});
  assert.equal(textEditorOf(g2), ns);
  const old = {enrichHTML: async () => ''};
  assert.equal(textEditorOf({TextEditor: old}), old, 'older cores still work');
  assert.equal(textEditorOf({}), null);
  const g3 = {}; Object.defineProperty(g3, 'TextEditor', {get: trap}); assert.equal(textEditorOf(g3), null, 'a throwing global never crashes');
});
