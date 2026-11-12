/** Help text for the Help button. The GM sees the setup parts; a player sees only what they can do. */
import {escapeHTML as E} from './core.mjs';

export function helpHtml({gm = false} = {}) {
  const sec = (title, body) => `<h3>${E(title)}</h3>${body}`;
  const list = items => `<ul>${items.filter(Boolean).map(i => `<li>${i}</li>`).join('')}</ul>`;
  const vote = gm
    ? 'With the coin vote on, the party must accept when a player takes coins; you are never voted on.'
    : 'The party may need to agree first.';
  const purse = sec('Purse — the party\'s shared coins', list([
    '<strong>Deposit:</strong> pick a character, choose <em>Deposit</em>, enter the coin and amount, then <em>Deposit coins</em>.',
    `<strong>Take:</strong> pick who gets them, choose <em>Take</em>, enter the coin and amount, then <em>Take coins</em>. ${vote}`,
    `<strong>Change coins:</strong> swaps coins at the standard rates, from a character's coins or the party purse. Pick <em>Change from</em>, <em>Into</em> and <em>How many to get</em>, then <em>Confirm exchange</em>. ${gm ? 'No fee unless you set <em>Coin exchange fee (%)</em> in GM Setup.' : 'No fee unless the GM sets one.'}`,
    gm ? '<strong>GM:</strong> <em>Adjust purse…</em> adds, removes or sets coins directly; <em>Award Gold…</em> pays characters (the same amount each, or split evenly). Undo either one, or a coin Take, in History.' : '',
    gm ? '<strong>Payments:</strong> when another Ashen Gate module (for example Downtime) pays from the purse, the coins and the change are worked out for you and taken in one step. Each payment is one row in History, which you can Undo.' : '',
    gm ? '<strong>Electrum:</strong> used only while <em>Use electrum</em> is on. If you turn it off while the purse still holds some, <em>Convert electrum to silver or gold…</em> appears (undo it in History).' : '',
    'Shops in Ashen Gate | Merchants can pay from the purse while both modules are active.'
  ]));
  const items = sec('Items — the party\'s shared stash', list([
    `<strong>Put in:</strong> <em>Add to stash…</em>, then pick ${gm ? 'any character\'s item, or an item from the Items sidebar (a copy)' : 'an item from your character'}. Or drag an item from a character sheet onto the Items tab.`,
    `<strong>Take:</strong> pick the character in <em>Take into</em>, then <em>Take</em> on the item's row. Or drag the row onto a character sheet. ${gm ? 'With the item vote on, the party must accept when a player takes an item; you are never voted on.' : 'The party may need to agree first.'}`,
    '<strong>Delete…:</strong> removes an item, or some of a stack, for good after you confirm. A container goes with everything inside it. There is no vote, and it is recorded in History. To keep an item, use <em>Take</em>.',
    '<strong>Find:</strong> <em>Search items</em> filters the list; click an item\'s name to open its sheet.'
  ]));
  const history = sec('History — what moved', list([
    'One list, newest first: coins in and out of the purse, coin exchanges, shop purchases and sales, items in and out of the stash, and gold awards.',
    '<strong>Show:</strong> <em>All</em>, <em>Coins</em> or <em>Items</em>.',
    gm ? '<strong>GM:</strong> <em>Undo</em> sits on the rows that can be undone. <em>Clear Coin Log…</em> and <em>Clear Item History…</em> each empty one list, after a confirmation.' : ''
  ]));
  const create = gm ? sec('GM: No stash yet', list([
    'Until the stash exists there is no purse either.',
    '<em>Create Stash</em> (on the Purse and Items tabs) makes the NPC Actor that holds both, named Party. You can rename it.'
  ])) : '';
  const setup = gm ? sec('GM Setup', list([
    '<em>Player Access</em> lets players open the Party Fund.',
    '<em>Purse on for players</em> and <em>Stash on for players</em> show or hide each part for players.',
    'The coin vote and the item vote: whether the party must accept when a player takes coins or an item out. Any other player can deny, and no answer in 60 seconds cancels.',
    '<em>Coin exchange fee (%)</em> and <em>Use electrum</em>.',
    'Nothing changes until <em>Save Changes</em>.'
  ])) : '';
  const moved = gm ? sec('GM: From Utilities', list([
    'The purse and the stash used to be part of Ashen Gate | Utilities. Their settings, the coin log and the stash history were copied here the first time the Party Fund started.',
    '<em>Copy from Utilities…</em> (under <em>Utilities data</em> at the bottom of the Purse tab) runs the copy again. It adds only what is missing and never overwrites.'
  ])) : '';
  const how = sec('How it works', list([
    'The purse is the coins of the stash character, and the stash is its items.',
    'Requests you make (a coin or item move) go only to the GM, and the answer only to you.',
    gm ? 'The stash is an NPC Actor. The Party Fund finds it by its own marker, not its name. While the stash is on for players they get Observer permission on it, so they can read item sheets; their moves are made through your client.' : '',
    gm ? 'Copying from Utilities never changes Utilities\' data or the stash character.' : ''
  ]));
  return `<p><strong>Party Fund</strong> holds the party's shared coins (the purse) and items (the stash).</p>${purse}${items}${history}${create}${setup}${moved}${how}`;
}
