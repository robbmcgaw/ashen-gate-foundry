# Ashen Gate | Merchants

Module ID `ashen-gate-merchants` · Foundry V14 · dnd5e. Shops and merchant lists you present to the party, buying and selling, merchant tokens that open their shop on a double-click, the GM's shop log and a shop importer. It moved out of Ashen Gate | Utilities in 0.1.0 with its behaviour unchanged. It works on its own; **Ashen Gate | Party Fund** (a shop paying from, or into, the party purse), Codex (places), General Manager (appearance, shop import), the Dock and the Character Hub are optional and feature-detected.

Open it from the **Dock** (Merchants) or `game.modules.get('ashen-gate-merchants').api.open()`. The GM always sees it; players see it once **GM Setup → Player Access** and **Shops on for players** are on and a shop is shown to them. Players also open a shown shop by double-clicking its merchant token.

**Sidebar folders.** Shop journals file under **Ashen Gate / Shops**.

## Coming from Ashen Gate | Utilities

Everything Shops saved inside Utilities (up to 0.48.1) is read safely and copied once under Merchants' own id; **Utilities' data is never changed or deleted**.

- **What is copied:** the GM Data journal's shops (with their sales logs), merchant lists and retired ids, and the settings *Player Access*, *Shops on for players*, *Party vote on shop purchases* (only if you had saved one; otherwise it keeps following the Party Fund's coin vote) and *Use electrum*. The players' view journal is rebuilt, not copied. Shop-purchase and coin-exchange entries that Utilities wrote to its stash History belong to the Party Fund and are copied by that module.
- **When:** the first time Merchants starts in a world that still holds Utilities' shop journal, once Utilities has been updated to 0.49.0 (which no longer runs shops). While Utilities 0.48.x still runs Shops, Merchants stays quiet (no token double-click, no Token HUD button, no Dock entry, no shops api, no `api.open`) and the GM sees one notice to update Utilities, so a shop never opens twice.
- **Again:** **Shops → Maintenance → Utilities data → Copy from Utilities…** previews and runs the same copy. The section shows only while Utilities still holds shop data to copy; in a world without any it is not shown and only **Link merchant actors…** is available. It adds only records Merchants does not have (matched by permanent id) and never overwrites one. Nothing is ever copied back.
- **Electrum:** while the Party Fund is active Merchants follows its *Use electrum* switch (the Party Fund owns the switch since 0.3.0; the two never disagree); otherwise, while an older Utilities (up to 0.50.x, or its deprecated forwarding shim) offers one, it follows that; with neither, Merchants uses its own saved setting. Nothing is copied and no saved value changes.

## Party Fund

A shop can be paid from, and pay into, the party purse while **Ashen Gate | Party Fund** is active. Merchants asks it through its trade api (`purse.trade`, contract `ag-party-fund-trade/1`): the purse, whether players may use it, its coin vote, a queue so two changes never read the same total, and the fund log. Without the Party Fund no purse is offered, characters pay with their own coins, and everything else works unchanged. *Party must accept when a player spends the party purse* follows the Party Fund's coin vote until you save a value of your own in GM Setup.

## Shops (GM)

**Merchants → Shops**. The GM has three sub-tabs, **Shops**, **Merchant lists** and **Maintenance** (Link merchant actors…, and Copy from Utilities… while Utilities still holds shop data). An editor opens in place of its list (no sub-tabs while it is open; **All shops** / **All merchant lists** goes back, asking first when there are unsaved changes).

- **Shops:** every saved shop, grouped by settlement (the nearest settlement at or above the shop's place in Codex, else the top of its tree, else the settlement typed on the shop; "No location" last), or sorted by name, merchant or recently changed. Search matches the shop name, merchant, place, item names and id. Each shop is one line (0.32.0): picture, name and who it is shown to, then items (30rem wide window), merchant (38rem), place (46rem) and cash (56rem), with **Edit** and **Present…** (or **Open** and **Stop showing**) pinned at the end (labels from 72rem, icons below). The chevron opens, in place, the full name and every fact (merchant, place, items, cash, shown to). Import JSON… and Export sit together;
- **Shop editor** (tabs **Details**, **Items**, **Coins & buying**, one footer): **Duplicate** (a copy with the same items and coins, not shown to anyone) and Present… / Stop showing are in the editor's head under an **Applies now** badge, as are Restock (Items) and the merchant's coin buttons: they change the saved shop at once. Details holds name, **Settlement**, merchant name and art (initials when empty), flavour text (players will see it), GM notes.
  - **Settlement:** with Codex active, a list of its settlements only. A location counts as a settlement when Codex's API says so (`isSettlement(record)`, when it has one), else when its record has `settlement: true` or `kind` / `locationType` `"settlement"`, else when its **Type** names one as a whole word: Settlement, City, Town, Village or Hamlet (any case). A shop already linked to a place that isn't one keeps it, marked "(not a settlement)". Without Codex it is a text field (saved on the shop as `settlement`; players see it).
  - **Merchant from an Actor:** **Choose Actor…** (an Actor from the Actors sidebar), or drop an Actor (an NPC from the Actors sidebar or a compendium) on the merchant drop zone (or the items drop zone) to fill the merchant name and portrait (its token art when the portrait is Foundry's default). Both stay editable by hand. The Actor's uuid, id and name are kept only as a note (`merchant.actor`), so deleting the Actor changes nothing; **Clear** forgets it and empties the name and art. Players never get the note.
  - Items are listed by category (item type). Hover an item's picture or name for its dnd5e tooltip; click to open it (read only: the shop's own copy).
  - **Items for sale:** **Add item…** (from the Items sidebar, one of its folders, or an Actor's inventory) or drop items from a character sheet, the Items sidebar, a compendium or a folder. A container comes with what is inside it. The shop keeps its own copy; the source item is never changed. Price starts at the item's own price (whole copper; an ep price shows in sp while *Use electrum* is off). Stock blank = unlimited. Hidden items and cost are GM only. Flavour and cost sit on a second line under each item. **Restock** puts stock back to where it started.
  - **Merchant's coins** (off by default; off = unlimited cash): **Add / Remove / Set…** (never below 0, with a reason, logged), **Restock cash** (back to the starting cash), *Show merchant's coins to players* (on by default).
  - **Buys from players** (off by default, 50 %, item types): saved now, used when selling to a shop arrives.
  - **Save Changes** saves; **Cancel** discards. **Delete shop** (Danger zone) asks first and is refused while the shop is shown to players.

Shops are stored in a Journal **Merchants Shops (GM Data)** with no player permission (one page per shop), found by its flag, so renaming it is safe. Don't edit its pages by hand.

API, GM only (`GM only.` for anyone else; the presenting and buying calls are below): `api.shops` (`ag-merchants-shops/1`): `list({search, sort})`, `atPlace(locationId, {includeChildren})`, `get(id)`, `create(data)`, `save(record)`, `duplicate(id)`, `delete(id, {confirm: true})`, `addItems(id, uuids | dropData)` → `{added, skipped}`, `restock(id, lineIds?)`, `adjustPurse(id, {op, coin, amount, reason, asStart})`, `setPurse(id, coins | null)`, `restockCash(id)`, `log(id)`.

## Shops: presenting and buying

- **Shops here in Codex.** `api.shops.atPlace(locationId, {includeChildren: false})` (GM only) lists the shops linked to a place, and with `includeChildren` the places inside it: `[{id, name, merchant, kind: 'shop', presented: boolean, mode: 'all' | 'users' | null, count}]` by name (no stock, coins or notes). Ashen Gate | Codex uses it for its **Shops here** section, and `forMe()` views carry `placeKey` (the linked place's map-pin key in Codex, never its LOC id) only while that place is revealed to everyone, so a player's Codex card can list the shops shown to them. Merchants also fires the hook `ashen-gate-merchants.shopsChanged` when a shop's presentation may have changed.
- **Present…** (a shop row or the editor): *All players* (players who log in later too) or *Chosen players* (ticked, with their characters). **Stop showing** ends it; **Open** shows the shop as players see it. A shop shown to players can't be deleted.
- Players it is shown to get the shop in its own window (and in Shops → **Open shops**): merchant, place (only once revealed in Codex), flavour, two coin rows (**Paying as** the chosen character with every coin, zeros included; then the **Party purse** the same way while Ashen Gate | Party Fund is active; never folded), and the wares with stock and price. Wares are cards grouped by category; hover a ware's picture or name for the item's dnd5e tooltip, click to open it read only. Both come from a trimmed copy in the player view (the name and description players may see, the shop's price; no flags, effects, cost or GM notes). The Sell list, the Buy and Sell previews and the party stash show the same tooltips (a character's or the stash's own Item).
- Coins: every coin box and amount (purses, prices, previews, chat cards) has its coin's icon and a glow in its metal's colour; electrum shows only while *Use electrum* is on (or dimmed while a purse still holds some). Hidden items, cost, GM notes and other players' presentations never reach them.
- **Buy…**: how many, which of your characters gets it, and who pays (the party purse or one of your characters' coins). Review shows the total, what you pay, the change and what is left; **Confirm purchase** buys. A refusal says why and ends "Nothing was charged."
- The GM client checks every purchase again and carries it out all or nothing: the items arrive first, then one coin update, then the shop's stock and coins. If a step fails the earlier ones are put back; if putting back fails, the GM gets a whisper saying exactly what to fix. Two players buying the last one: the second gets "Sold out. Nothing was charged."
- Paying from the party purse asks the party first when *Party must accept when a player spends the party purse* is on (a 60-second vote of the other connected players; the GM is never asked). Purse purchases are listed in the Party Fund log; every sale is in the shop's own log.
- If the merchant can't make change, the buyer pays the exact amount when their coins allow it; otherwise it is refused and the GM gets a whisper with **Top up shop purse**.
- **GM Setup → Shopping**: *Shops on for players* (off by default) and *Party must accept when a player spends the party purse* (follows the coin vote until you save GM Setup). They save with Save Changes.
- Storage: a Journal **Merchants Shops (Player View)**, one page per presented shop, rebuilt by the GM client; each page is readable only by the players the shop is shown to. Don't edit it by hand.
- API (`api.shops`, added): GM only `present(id, {mode: 'all' | 'users', userIds})`, `stopShowing(id)`, `presented()`; player or GM `open(id?)`, `forMe()`, `quote({shopId, lineId, quantity, actorId, payFrom: 'purse' | 'actor', payerId?, rev})`, `buy({...same})` → the receipt text. Players are refused with `Merchants is hidden for players.`, `The GM has turned shops off.` or `This shop is not open for you.`

## Selling to a shop

- A shop sells to players only. To let it buy too, turn on **Buys from players** in the shop editor (percent of the item's price, default 50 %, and optionally which item types). Only a shop shown to the player buys; a merchant list never does.
- In the shop window a **Buy / Sell** switch appears. **Sell** lists the chosen character's items: what the shop buys, with "Shop pays 2 gp 5 sp each", then greyed items with the reason (containers: "Containers can't be sold. Empty it and sell the items separately."; equipped or attuned: "Unequip it first."; wrong type, *Not for sale*, no value). **Coins go to**: the character or the party purse (no vote: coins only come in).
- **Sell…** (or drag an item from your own character sheet onto the shop window): how many (stacks), then the sale: item, the merchant pays, paid from the merchant's coins or the merchant (unlimited), where the coins go and the coins before → after. **Sell item** sells; Cancel does nothing.
- Price: percent × the item's own price × how many, rounded down to whole copper. The merchant pays in the largest coins it holds (never ep); with no coin purse it has unlimited money. If it can't pay, the player sees "Sorry, the vendor can't afford that." (with the amount only while the merchant's coins are shown) and the GM gets a whisper with **Top up shop purse**.
- The item goes into the shop: the same item already on sale (one per purchase) gets its stock raised (unlimited stays unlimited); otherwise a new **hidden** line at the item's own price, marked **Bought from players** in the editor for you to show or remove.
- All or nothing on the GM client, in the same queue as purchases: the shop's coins, stock and log first, then the coins to the seller, then the item is taken last. A failure puts the earlier steps back (the GM gets a whisper if that fails too). Sales into the party purse are listed in the Party Fund log; every sale is in the shop's own log.
- An open shop editor follows sales and purchases on that shop (new lines, stock you haven't edited, the merchant's coins), so Save Changes never drops an item a player just sold.
- API (`api.shops`, added): `quoteSell({shopId, itemId, actorId, quantity, payTo: 'actor' | 'purse', rev})` and `sell({...same})` → the receipt text (player or GM).

## Merchant lists

- **Shops → Merchant lists** (GM): one card per list, for a settlement, a faction, a guild or any group of merchants. **New merchant list** / **Edit** open a small editor: name, settlement (optional, Codex active only; Codex's settlements, as in the shop editor), and the shops on it (**Add to list**, move up or down, take off). Save Changes / Cancel. A saved list's editor also has **Share…** and a Danger zone with **Delete list…**. **Delete** asks first; the shops stay. Since 0.26.0 the card is a summary (shared with, "n of m open", Share…, Open all, Close all…, Edit, Delete…) with its entries in a **Stores** fold.
- **Shared with** (0.25.0): *Hidden* (new lists), *Whole party* (also players who log in later) or chosen players. **Share…** on the card picks one.
- **Open / Closed** switch on each entry (0.25.0): Open presents that shop to the list's players (the same Present as the shop's own button, adding them to whoever already sees it), so they can buy and sell. Closed stops showing it to every player. **Open all** / **Close all…** do every entry at once (an entry that can't be opened, such as a missing record, is skipped and named). Opening needs the list shared first. The card shows "2 of 5 open". **Close all…** asks first ("Close n stores for every player?") and names stores that are also shown to players outside the list (presented on their own or on another shared list); switching one such store to Closed asks the same.
- Players: Shops → **Merchant list** shows each list shared with them (settlement name only once revealed in Codex) with name, merchant, place and "3 items". An **Open** entry has **Open shop**; a **Closed** one has **Look inside**, read only: Buy and Sell are off with "Ask the GM to open this". With nothing shared: "Your GM hasn't shared a merchant list."
- Browsing a list never lets anyone buy or sell, also in the API and on the GM client: only an Open (presented) entry does.
- Stored on the GM Data journal's lists page (`audience: {mode: 'hidden' | 'party' | 'users', userIds}`; `visible` is kept for older readers). A shared list is one page in the Player View journal readable by its players only, holding only the player view of its entries (no hidden items, cost, GM notes).
- Saved data (0.25.0): on load the GM client writes `audience` on lists saved before it (*Show to players* on → whole party, off → hidden). It runs again safely and writes nothing once done.
- API (`api.shops.merchants`, GM only): `list()`, `get(id)`, `save(list)` (no id: a new `MLIST-*` list; `audience` optional, else it keeps who it is shared with), `setAudience(id, {mode, userIds})`, `setVisible(id, bool)` (true = whole party, false = hidden), `entries(id)` → `[{id, name, kind, open, presented, canOpen, reason}]`, `setOpen(id, entryId, bool)`, `setAllOpen(id, bool)` → `{changed, skipped}`, `delete(id, {confirm: true})`; player or GM `api.shops.browse()` → the lists shared with you.

## Services (retired)

- Merchants has no services. Players change coins with **Change coins** in the **Party Fund** module. A service record an older world still holds is not read or changed here and is never deleted; it is no longer shown to players, so they simply see Party Fund's Change coins. `api.shops.services` and the *New service* button are gone. A merchant list that still names a service id shows it as "Missing"; take it off the list in the list editor.
- Import JSON and General Manager skip a `Service` record with "Services are retired" and import the rest of the file. A merchant list's `shop_ids` may still contain an `SVC-*` id (it reads as missing); new lists should name `SHOP-*` ids only.
- Copy from Utilities no longer copies service pages; they stay in Utilities' data.

## Chat cards for purchases, sales, exchanges and the purse

- Each purchase, sale or Party Fund exchange, and each purse deposit or take posts a card in chat, whispered to the player who made it and to the GM (never public): who, which character, the item ×quantity (or the coins given and got, with any fee), the total as the shop shows it, and the shop name.
- The card is posted after the change is done. If chat fails, the purchase, sale or exchange still stands; Merchants only writes a warning to the console.

## Merchant tokens (0.47.0; Link merchant actors… 0.48.0)

Put a shop on a scene as an NPC token. In the shop editor, **Details → Merchant actors (tokens)** (0.48.0: one or several Actors, see below): **Choose Actor…** or drop an Actor to add it, the **x** on its chip to remove it. An Actor's portrait can be copied into Merchant art with **Use portrait as art**; it is never copied without that click. One Actor can be linked to one shop: a second link is refused with a plain message, and **Duplicate** starts the copy unlinked.

- **Players:** double-click the token. While the shop is shown to you, its window opens (the same player view as the Dock and Shops tab: no hidden lines, cost or GM notes). While it is not shown to you, nothing opens, not even the Actor sheet, and you see one short notice, "The shop is closed." (at most once every 3 seconds). A player can also open shown shops from the Dock or the Shops tab as before. Double-click is the player's way in; there is no other token control for players.
- **GM:** double-click still opens the Actor sheet. Select the token and use the **Open shop** button on the Token HUD (shown only for a linked token). If the shop is not shown to players, the button opens the Shops tab with a note instead.
- **Stopping a shop while its window is open:** the window stays open and turns into "This shop is closed now. It opens again when your GM shows it to you." (existing behaviour for any shop); nothing can be bought from it. The token then says "The shop is closed." on the next double-click.
- **Where the link lives:** on the shop record only (`merchantActorUuids`, world Actor uuids; the single `merchantActorUuid` of 0.47.0 is still read), never on the Actor. A world uuid is not canonical, so it is **not** part of the import schema and **Export leaves it out**; **Import with Update** never clears it. The shops list marks a linked shop "Merchant token linked". Players see only which Actors have a merchant token (uuids, in the Player View journal), never shop names or contents.
- With *Shops on for players* off, the token does nothing special for players. The double-click is hooked by wrapping `Token#_onClickLeft2` once when the world is ready; anything that is not a linked merchant seen by a player falls through to Foundry's own handler. `api.shops.merchantTokens.status()` says whether the hook is installed.

### Several Actors per shop, and Link merchant actors… (0.48.0)

**Several Actors.** A shop can be fronted by more than one Actor (for example Marit Oakes and Ewan Teal at one stall); a double-click on any of their tokens opens the same shop. In the editor, **Details → Merchant actors (tokens)** lists the Actors as chips: **Choose Actor…** or drop an Actor to add one, the **x** on a chip removes it, **Remove all** clears the list. One Actor can belong to at most one shop (adding it to a second shop is refused with the shop's name); one shop can have as many Actors as you like. Stored on the shop record as `merchantActorUuids` (a list of world Actor uuids). A 0.47.0 shop that has the single `merchantActorUuid` is read as a one-item list with no migration; the next save writes the list and drops the single field. The Token HUD button, the players' index page and the "Merchant token linked" mark all use the list.

**Shops → Maintenance → Link merchant actors…** (GM) gives each shop the Actors that front it, in one go. It uses structured data only, never a name:

1. **The Actor saved in the shop editor** (`merchant.actor`, the reference note kept since 0.24.0 when you set the merchant from an Actor): used when it is a world Actor (`Actor.<id>`) that still exists.
2. **Every merchant NPC id of the shop** (`merchantNpcIds`, from the pack record's `related` refs, below), each matched to the world Actors whose General Manager source id equals it: `flags['ashen-gate-manager'].source.sourceId` (read as a plain property; Manager need not be active).

You always get a **preview** first: each shop with its merchant, every Actor it would get and which source it came from, and why anything is left out ("No NPC id on this shop", "NPC not in this world", an NPC id two Actors share). Tick or untick rows, then **Link n**; only ticked rows change. It only ever **adds** Actors: a shop that already has links keeps them, and a shop that already has all its Actors is not listed. An Actor that already runs another shop, or that two shops in the preview both resolve to, is left out of every shop involved and the reason is shown. Running it again changes nothing new. A shop whose merchant is a group or has no name is linked only through those two structured sources. The players' list of merchant tokens is updated when links change. The same call is `api.shops.merchantTokens.autoLink({apply, ids})` (GM only; without `apply: true` it only previews).

**Merchant NPC ids from the pack.** A Shop record may carry several `refs: [{"relation": "related", "target_id": "NPC-…"}]`. Merchants keeps every `related` ref whose id starts `NPC-`, in order, on the shop as `merchantNpcIds`. Import creates them; **Import with Update** replaces them with the file's list; a file that has none never clears them; Export writes each back as a `related` ref; Duplicate starts without them. (A shop that already exists is only refreshed by Import with Update, the General Manager "update existing" choice.) A malformed `NPC-` id skips the record with a plain message, and the content validator rejects a Shop `related` ref that is not an `NPC-*` id.

## Shops: import and export

- **Shops → Import JSON** (GM): pick an `ag-foundry-import/0.2` file. It reads the `Shop` and `MerchantList` records (a `Service` record is skipped) (field rules: `docs/shop-schema.md` in the repo) and shows a preview first: each record with **Create**, **Update**, **Kept** or **Skipped** and the reason, and any item lines it couldn't find. **Update shops that already exist** (off by default) switches between keeping and updating existing ids. **Import N** imports; **Cancel** writes nothing.
- Items: each line names an Item by its permanent id (`item_id`, the id General Manager gives it), or by `item_uuid` (a compendium Item). Import the file's Items first with General Manager. A line whose item isn't found is skipped and reported; the rest of the shop imports.
- Existing id, Update off: kept as it is. Update on: name, merchant, flavour and items come from the file (a list: its name and entries). Stock left, items you added by hand, items bought from players, the merchant's coins now, the linked location, GM notes, who it is shown to, the sales log and whether a list is shown all stay.
- New records: `purse` is the starting cash (left out: unlimited cash); merchant lists start hidden; nothing is shown to players. A deleted id is never reused (refused). Prices in ep are refused while *Use electrum* is off.
- **Export** writes every shop and merchant list as one file that Import JSON reads back (definitions only: starting stock and starting cash, never stock left, sales or who it is shown to).
- API (`api.shops`, added, GM only): `importShops(records | package, {mode: 'create' | 'update'})` → `[{id, type, name, result: 'created' | 'updated' | 'kept' | 'skipped', reason?, lines?: {imported, skipped: [{ref, reason}]}, notes}]`, `previewImport(...same)` (nothing written), `exportShops(ids?)` → the package.

## GM Setup

*Player Access*, *Shops on for players* (off by default), *Party must accept when a player spends the party purse*, and *Use electrum* (follows the Party Fund while it is active). Nothing changes until Save Changes; Cancel discards.


## Public API

`game.modules.get('ashen-gate-merchants').api` (contract `ag-merchants/0.1`): `open`, `playerAccess` (`ag-player-access/1`) and `shops` (`ag-merchants-shops/1`: everything described above, with `merchants`, and `merchantTokens` (`ag-merchants-merchant-tokens/1`: `status`, `autoLink`)). The shape is the one Ashen Gate | Utilities offered as `api.shops` up to 0.48.1, so a partner reads `merchants.api.shops` first and `utilities.api.shops` second (Codex's *Shops here*, General Manager's shop import). The hook `ashen-gate-merchants.shopsChanged` replaces `ashen-gate-utilities.shopsChanged`.

## Install

Foundry or The Forge: **Add-on Modules → Install Module → Manifest URL**, paste

`https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/raw/main/modules/ashen-gate-merchants/module.json`

and Install, then enable it in the world. Updates arrive through Check for Updates / Forge's update button. Every version from 2026-11-09 on is also kept on the [`releases` branch](https://gitlab.com/ashen-gate-group/ashen-gate-foundry/-/tree/releases) (folder `ashen-gate-merchants-v<version>`). Change history is in [CHANGELOG.md](CHANGELOG.md).

## Test players

General Manager (0.98.0+) can list "Test players" (GM Setup > General). A Test player sees Merchants and its shops as if Player Access were on (*Shops on for players* still applies). Reads only the world setting `ashen-gate-manager.testPlayers` through this module's own copy of `ag-test-players.mjs`; it grants no GM power. Contract (`ag-test-players/1`): [docs/test-players.md](../../docs/test-players.md).

## Socket messages

Channel `module.ashen-gate-merchants`. Every emit passes `recipients` (`emitTo` in `socket.mjs`; an empty list sends nothing). Requests (`shop-buy`, `shop-sell`): active GM user ids. `receipt`: the requesting user only. `vote-request` and `vote-closed`: the poll's voters. `vote`: active GM ids. `shop-presented`: the chosen players (all non-GM users for "all"), carrying no shop id or name. Receivers check who sent a message: a receipt, a vote request or a presented ping must come from a GM, a request must come from the user it names, a vote from the voter.
