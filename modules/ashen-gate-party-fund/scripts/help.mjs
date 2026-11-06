/** Help text for the Help button. The GM sees the setup parts; a player sees only what they can do. */
import {escapeHTML as E} from './core.mjs';

export function helpHtml({gm = false} = {}) {
  const sec = (title, body) => `<h3>${E(title)}</h3>${body}`;
  const fund = sec('Party Fund', `<p>The <em>Party Fund</em> is the party's shared purse (copper to platinum${gm ? '; electrum only while <em>Use electrum</em> is on' : ''}). The purse is the coins of the party stash character, which stays in Ashen Gate | Utilities. Pick a character, then <em>Deposit</em> coins from it, <em>Take</em> coins out${gm ? '' : ' (taking out uses the party vote when the GM has it on for coins)'}, or <em>Change coins</em> at the standard rates (${gm ? 'no fee unless you set one in GM Setup' : 'no fee unless the GM sets one'}). The <em>Log</em> lists who moved how much, and when.${gm ? ' You can also Adjust the purse directly, and Undo adjustments and takes in the Log.' : ''}</p>`);
  const stash = gm ? sec('No purse yet', '<p>Until the party stash exists there is no purse. <em>Open Utilities…</em> (shown when Utilities is up to date) opens Ashen Gate | Utilities on Party Inventory, where you create the stash; the purse then appears here.</p>') : '';
  const setup = gm ? sec('GM Setup', '<p>Player Access, whether players see the Party Fund, the coin vote, electrum and the exchange fee. Nothing changes until Save Changes.</p>') : '';
  const moved = gm ? sec('From Utilities', '<p>The Party Fund used to be part of Ashen Gate | Utilities. Its settings and the coin log are copied here the first time the Party Fund starts after Utilities was updated; the copy never changes Utilities\' data. <em>Utilities data</em> at the bottom of the Party Fund tab runs the same copy again: it adds only what is missing and never overwrites. Shops that pay from the purse are in Ashen Gate | Merchants, which uses this purse when both are active.</p>') : '';
  return `<p><strong>Party Fund</strong> holds the party\'s shared purse. Requests you make (a coin move) are sent only to the GM, and the answer only to you.</p>${fund}${stash}${setup}${moved}`;
}
