/** Help text for the Help button. The GM sees the shop-building parts; a player sees only what they can do. */
import {escapeHTML as E} from './core.mjs';

export function helpHtml({gm = false} = {}) {
  const sec = (title, body) => `<h3>${E(title)}</h3>${body}`;
  const list = items => `<ul>${items.filter(Boolean).map(i => `<li>${i}</li>`).join('')}</ul>`;
  const fund = 'while Ashen Gate | Party Fund is active';
  const buy = sec('Buy', list([
    `<strong>Open a shop:</strong> ${gm ? 'while a shop is shown, <em>Open</em> on its row shows it as players see it' : 'a shop your GM shows you opens in its own window. You can also open it from <em>Open shops</em> with <em>Open shop</em>, or double-click the merchant\'s token while the shop is shown to you'}.`,
    '<strong>Buy:</strong> pick your character in <em>Paying as</em>, then <em>Buy…</em> on an item. Set <em>How many</em>, <em>Goes to</em> and <em>Pay with</em>, then <em>Review purchase</em> and <em>Confirm purchase</em>.',
    `<strong>Party purse:</strong> you can pay with the party purse ${fund}. ${gm ? 'With the shop vote on, the party must accept when a player spends it; you are never asked.' : 'The party may need to agree first.'} Without it, characters pay with their own coins.`
  ]));
  const sell = sec('Sell', list([
    'Only shops that buy from players have <em>Sell</em>. Pick <em>Sell</em>, then where the money goes in <em>Coins go to</em>.',
    '<em>Sell…</em> on an item, or drag the item from your character sheet onto the shop window. Check the sale, then <em>Sell item</em>.',
    'The shop pays a share of the item\'s price. Items it won\'t buy are listed under <em>This shop won\'t buy</em>, with the reason.'
  ]));
  const playerLists = sec('Merchant lists', list([
    'The lists your GM shares with you.',
    '<em>Open</em> stores: <em>Open shop</em> to buy and sell. <em>Closed</em> stores: <em>Look inside</em> to look only.'
  ]));
  if (!gm) return `<p><strong>Merchants</strong> holds the shops your GM shows you.</p>${buy}${sell}${playerLists}${sec('How it works', list(['Requests you make (a purchase or a sale) go only to the GM, and the answer only to you.']))}`;

  const shops = sec('GM: Shops', list([
    '<strong>Create:</strong> <em>New shop</em>, or <em>Import JSON…</em> to bring shops in from a file (with <em>Update shops that already exist</em>, items you added by hand, stock left, coins and who sees it stay; imported merchant lists start hidden). <em>Export</em> saves them to a file.',
    '<strong>Find:</strong> search and <em>Sort</em>. Each shop is one line; the chevron shows every detail.',
    '<strong>Present…:</strong> shows a shop to all players or chosen ones. They can buy (and sell) until you click <em>Stop showing</em>. <em>Open</em> shows it as players see it.'
  ]));
  const editor = sec('GM: Edit a shop', list([
    'The editor has <em>Details</em>, <em>Items</em> and <em>Coins &amp; buying</em>. Nothing is kept until <em>Save Changes</em>, except buttons marked <em>Applies now</em>, which change the saved shop at once.',
    '<strong>Details:</strong> shop name, settlement, merchant name and art (<em>Choose Actor…</em> or drop an NPC to use its name and portrait), flavour text players see, and GM notes only you see. <em>Delete shop…</em> is at the bottom.',
    '<strong>Merchant actors (tokens):</strong> link the Actors whose tokens open this shop with <em>Choose Actor…</em> or by dropping them; the x on a chip unlinks one. <em>Suggested</em> offers up to three Actors whose name or record matches; <em>Link</em> adds one (<em>Save Changes</em> keeps it). One Actor can run one shop.',
    '<strong>Tokens:</strong> a player who double-clicks a linked token opens the shop while it is shown to them, otherwise they see "The shop is closed." Your double-click still opens the Actor sheet; use <em>Open shop</em> on the Token HUD.',
    '<strong>Items:</strong> <em>Add item…</em>, or drop items from a character sheet, the Items sidebar, a compendium or a folder (a container brings what is inside; the source item is not changed). Set <em>Price each</em>, <em>Stock</em> (blank is unlimited) and <em>Hidden</em>. Hidden items and cost never reach players. <em>Restock…</em> puts stock back where it started.',
    '<strong>Coins &amp; buying:</strong> <em>This shop has its own coin purse</em> (off: unlimited cash), <em>Add / Remove / Set…</em>, <em>Restock cash</em> and <em>Show merchant\'s coins to players</em>. If the merchant can\'t make change, the purchase is refused and you get a <em>Top up shop purse</em> button in chat.',
    '<strong>Buying from players:</strong> <em>This shop buys items from players</em>, what it <em>Pays (% of the item\'s price)</em> and the <em>Item types it buys</em> (none picked: every type; containers are never bought).'
  ]));
  const lists = sec('GM: Merchant lists', list([
    'Group the shops of a settlement or any group with <em>New merchant list</em>. Add shops with <em>Add to list</em>; players see them in this order.',
    '<em>Share…</em> with the whole party, chosen players or nobody. Players can browse a shared list.',
    'Switch each store <em>Open</em> (shown to the list\'s players, so they can buy, sell or use it) or <em>Closed</em> (stops showing it to every player), or use <em>Open all</em> / <em>Close all…</em>.',
    '<em>Delete list…</em> removes the list; its shops are not changed.'
  ]));
  const maint = sec('GM: Maintenance', list([
    '<em>Link merchant actors…</em> links each shop to the Actors that front it, using only what the data says: the Actor saved in the shop editor, or the NPCs the shop\'s record names. You see a preview; untick any row, then <em>Link</em>. It only adds, so links you made stay; anything unmatched is listed with the reason.',
    '<em>Copy from Utilities…</em> (under <em>Utilities data</em>, shown only while Ashen Gate | Utilities still holds shop data) copies its shops, merchant lists and shop logs again. It adds only what is missing and never overwrites.'
  ]));
  const setup = sec('GM Setup', list([
    '<em>Player Access</em> lets players open Merchants.',
    '<em>Shops on for players</em> gives players a Shops tab with the shops you present.',
    `<em>Party must accept when a player spends the party purse</em>: any other player can deny, and no answer in 60 seconds cancels. It works only ${fund}.`,
    '<em>Use electrum</em> follows the Party Fund\'s switch while it is active.',
    'Nothing changes until <em>Save Changes</em>.'
  ]));
  const how = sec('How it works', list([
    'Requests players make (a purchase or a sale) go only to you, and the answer only to them.',
    'Shops used to be part of Ashen Gate | Utilities. Shops, lists, shop logs and settings were copied here the first time Merchants started; the copy never changes Utilities\' data.'
  ]));
  return `<p><strong>Merchants</strong> holds the shops you present to the party.</p>${shops}${editor}${lists}${buy}${sell}${maint}${setup}${how}`;
}
