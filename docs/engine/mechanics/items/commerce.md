# 6. Merchants, inns, and temples

[Gameplay index](../index.md) · [Executable tests](../../../tests/items/commerce.test.js)

## Stores, stock, and eligibility

A STO record identifies the service type, action flags, the store's
markups and depreciation, purchased categories, stock and charges,
and service lists. In GemRB the item and store flags can forbid
sale, theft, or transfer. Critical items and stolen items have
special restrictions, and stores can limit which categories they
buy. `core/Store.cpp:84–142`,
`plugins/STOImporter/STOImporter.cpp` (`GetStore`).
[STO codec](../../../../packages/engine/src/plugins/STOImporter/STOImporter.js)

StartStore enters the shop through the script action
(`core/GameScript/Actions.cpp:5428–5437`). Trace the [store model](../../../../packages/engine/src/core/Store.js),
[session](../../../../packages/engine/src/core/StoreSession.js) and [store tests](../../../../packages/engine/test/store.test.js)
separately from the window. A displayed quote is not evidence that a transfer succeeded.

## Buy and sell prices

| Term         | GemRB rule                                                                                                                                                                                                                   | GemRB.js coverage                                                                                                                                                                                                                                                                                                               |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Price basis  | Start with ITM base price. For stackable items multiply by units in the slot. Otherwise, for charged items, multiply by current uses and divide by max charge with integer truncation.                                       | The price helpers accept stack and charge inputs. Browser calls supply only a subset of that metadata, so charge and stack parity is incomplete.                                                                                                                                                                                |
| Player buys  | Start from STO SellMarkup. Apply Charisma adjustment, then the reputation percentage from `repmodst` unless the store opts out. Round the adjusted percentage before applying it to the item price.                          | Applies SellMarkup, the charisma adjustment and the reputation modifier, with 100% fallback (`core/StorePricing.js` — `p.chrBonus` at `:36` is the CHA term). The combined percentage rounds once, as upstream does.                                                                                                            |
| Player sells | Start from STO BuyMarkup. When store stock contributes a depreciation count, subtract that count times Depreciation and floor the modifier at 20%. Gems, rings, and amulets are exempt from the count.                       | Counts the store's own stock of that resref (`core/StoreSession.js:205`), depreciates per unit held with the 20% floor, exempts the jewelry categories and refuses categories the store does not purchase (`core/Store.js:208–238`, `core/StoreSession.js:246`); see [the chapter test](../../../tests/items/commerce.test.js). |
| Mercantile   | A `FEAT_MERCANTILE_BACKGROUND` character shifts the modifier by five points in the party's favour: +5 when the party sells, −5 when it buys, applied to the markup before depreciation and before the reputation percentage. | `p.mercantile` applies the same ±5, keyed on the bartering PC (`core/StorePricing.js:24–25`, `core/StoreSession.js:225`).                                                                                                                                                                                                       |
| Final price  | Multiply price basis by adjusted percent and truncate. An item with positive base value costs at least 1 gp.                                                                                                                 | The helpers implement the positive-value floor.                                                                                                                                                                                                                                                                                 |

For example, a 100 gp uncharged item at 150% SellMarkup and 90%
reputation adjustment costs 135 gp with zero Charisma adjustment.
At 60% BuyMarkup, 10 percentage points of depreciation, and two
counted items already in stock, GemRB pays 40 gp for a third.
`GUIScripts/GUISTORE.py:1747–1800`.
The [chapter test](../../../tests/items/commerce.test.js) pins both vectors as literal numbers,
plus the stock count, the jewelry exemption, the mercantile shift and the identification gate.

Compare the preview, selected quantity, transferred units, stock change and
gold delta separately. The [store UI](../../../../packages/engine/src/GUIScripts/GUISTORE.js)
distinguishes merchant and bag transfers. Check the [pricing function](../../../../packages/engine/src/core/StorePricing.js)
before applying any quantity multiplier a second time.

### Which side a row quotes, and which entries a stock has

Two presentation laws sit on top of the arithmetic and both were wrong until r2090
(found-issues TRADE-STORES-1/2/3):

- **The row's GP label is the charge, not the payout.** `SetupItems` starts from
  `Price = max(1, GetRealPrice(pc, "buy", …))` — the store _buying_ from the party —
  and overrides it with the `"sell"` price (the store selling, i.e. what the till
  charges) **only when the inventory window is closed** (`GUISTORE.py:1671`,
  `:1682–1683`). With `WIN_INV` open the right column carries no cost at all, so the
  visible figure is always the left column's. The port had both arms swapped: a BG2:EE
  merchant quoted 30 gp for a scroll it charged 135 gp.
- **A stock has exactly two views, and both are `GetRealStockSize()` +
  `GetItem(idx, true)`.** A PST `InfiniteSupply > 0` entry holds a _trigger strref_
  whose text `DialogMgr::GetCondition` compiles and the runtime evaluates against
  `game->GetSelectedPCSingle(false)` (`Store.cpp:44–63`); a false condition removes the
  row from the count, so every pane row, the scrollbar range and the index `buy`/`steal`
  resolve must come from that filtered view (`Store.cpp:65–77`, `:162–180`). The store
  the shop session uses is the one `gameData.getStore()` built, so that seam — not the
  session's own fallback — is where the condition services have to be wired.

The price arithmetic itself was measured and is exact: 11 760 comparisons of
`StoreSession.price()` against a line-for-line transcription of `GUISTORE.py:1747–1800`
(three shipped stores × buy/sell × four Charisma values × three reputations ×
mercantile on/off) gave 0 mismatches, including the 20 % depreciation floor, the
jewellery exemption and the 1 gp bump.

## Gold: every transaction writes an absolute total, and none of them speaks

`GUISTORE.py` never calls `AddGold`. Each transaction writes the **absolute** party total
through `GemRB.GameSetPartyGold`: the purchase at `:1084`, the sale sum at `:1131`, the
identify charge at `:1483`, the temple donation at `:1822`, the healing price at `:1883`, the
drink at `:1925`, the cure at `:1939`. `GameSetPartyGold`'s default arm is a bare assignment,
`game->PartyGold = Gold` (`GUIScript.cpp:4900–4913`), and `PartyGold` is an `ieDword`
(`Game.h:257`) — so the write wraps like C++ and never clamps. Only the function's optional
`flag` arm calls `Game::AddGold`, which is the one that clamps at zero **and floats
`GotGold`/`LostGold`** (`Game.cpp:1414–1426`). Consequence a player sees: a shop transaction is
silent in the message window. Buy a sword, sell a gem, rent a room — no gold line appears, and
the remaining gold is the arithmetic result, never "clamped to what you had". The port used
`addGold` at six store paths until r2097 and printed a gold float on every one of them
(`TRADE-STORES-5`); `StoreSession#setPartyGold` is now the port's `GameSetPartyGold` arm
(public since r2107, when all three remaining `addGold` sites moved onto it — `STORE17-F1`).
The port's `GUISTORE.js` scripts reach it through the session, so one function owns the law.

**The purse has one representation: the ieDword bit pattern.** `PartyGold` is a `Uint32Array`-shaped
number everywhere it is stored — `Game#addGold` narrows its `int add` at entry, sums in int32, clamps
at 0 and stores `>>> 0` (`Game.cpp:1414–1426`), the two container-transfer arms are plain ieDword
sums (`GUIScript.cpp:6973`, `:6997`), `DestroyPartyGold` reads the **signed** value into
`int gold` (`Actions.cpp:2901`) while `TakePartyGold` keeps the unsigned one (`:2910`), and the rest
of the action family goes through `AddGold`. Narrowing happens only where C++ writes the cast, and
it happens on the way **out** of the bindings: `GameGetPartyGold` returns `int Gold =
game->PartyGold` (`GUIScript.cpp:4881`), so every label, compare and debit in the GUI pages prints
the signed value. That is why `GUIScripts/**` must reach the purse **only** through
`gameGetPartyGold`/`gameSetPartyGold`: a page reading `game.partyGold` directly is a second law with
the opposite sign. Before r2142 the port had both spellings live — a `gold | 0` writer, three raw
`+=` writers and a raw reader — so a purse above 2^31 answered `PartyGold(…)`, `PartyGoldGT/LT` and
`SystemVariable(SYSV_PARTYGOLD)` against the wrong pattern (round-48 `MONEY48-2/3`, latent: the
largest shipped sale credits 24 750 gp and the only 10^9-price item is carried by no shipped
resource). Pinned by `r2142-round48-party-gold.test.js`, whose last case fails the day a GUI page
touches the field again.

A party member's carried gold (`BaseStats[IE_GOLD]`) is not a second purse. `pcf_gold`
(`Actor.cpp:1277–1287`, a GemRB-only rule) moves it into `PartyGold` whenever the post-change
function runs for a party member, and `RefreshEffects(first, …)` runs every post-change function
on the actor's first pass (`Actor.cpp:2858–2864`). A save holding 4 242 party gold plus 100
carried therefore loads as 4 342 plus 0, upstream and here (LI57-2 disproven, pinned in
`actor-pcfs.test.js`). `UseAsLibrary` disables the donation.

The **container deposit** shares the shop arm's vanish rule (`GUIScript.cpp:7588–7593`): the
item leaves the inventory, and only `!Expired && (Flags & RESELLABLE)` puts it into the store —
"well, it shouldn't be sold at all, but if it is here it will vanish!!!". The selected bit is
cleared only inside that guard. The port's bag arm added unconditionally until r2097
(`TRADE-STORES-7`); pinned by `r2097-store-gold.test.js`.

**An item put into a bag earns nothing, here and upstream.** A container opens only from the
inventory: none of the 106 stores that BG2:EE's dialogues start is a `BAG*`, and no script names one. In that mode
the right button is `ToBagPressed` (`GUISTORE.py:394, 1101–1111`), which moves no gold. `SellPressed`
would pay the item's price, but a container never reaches it (TRADE-STORES-4, disproven r2205).

**The row sums are one function** (`storeRowSubtotal`, `GUIScripts/GUISTORE.js`, pinned by
`r2139-round45-bag-sell-sum.test.js`) — `GUISTORE.py:1210–1234` in four branches: with an
inventory window open both sums count **1 per selected row**; otherwise the left side is
`GetRealPrice("sell") * Purchased` floored to `Purchased`, the right side `GetRealPrice("buy")`
multiplied by `Purchased` **only while `Bag = GemRB.GetStore(STORE_BAG)`**
(`GUISTORE.py:441`, `:1226–1227`) — the _righthand_ bag, never the pane the store opened on —
and a row flagged `SHOP_ID` on the sell side is worth exactly 1. The port's
`getRighthandStore()` is that mirror; keying the multiplier on `session.store.isBag()` was
`TRADE-STORES-6` (fixed r2107 as `STORE17-F5`, pinned r2139), so an ordinary container that is
merely open no longer inflates the quoted sale and a multi-unit sale into an open bag pays
every unit.

Three store laws landed with the same round and are pinned by `r2107-round17-pins.test.js` and
`store-session.test.js`:

- **Identify is unconditional.** `ChangeStoreItem(…, ID)` marks the item and answers
  `ASI_SUCCESS` with no test for an already-identified item and none for the store's `ID` flag
  (`GUIScript.cpp:7541–7552`); that flag only enables the footer button (`:7098–7099`). The port
  had both extra refusals, so a scripted identify answered differently from its binding
  (`STORE17-F4`).
- **A purchase plays the item's DROP sound.** `:7527–7531` copies the resref before the transfer
  frees the item, then `OverrideSound(…, IS_DROP)` + `PlaySpeech(…, GUI)`. It was skipped under a
  comment claiming the audio seam was missing (`STORE17-F3`).
- **`GemRB.GetStore` publishes four service rates** — `Depreciation`, `SellMarkup`, `BuyMarkup`,
  `StealFailure` (`GUIScript.cpp:7170–7173`; `STORE17-F9`).

**A container's take is a free transfer, and it uses the shop's transfer code.** A bag is opened
with `GemRB.EnterStore`, while the inventory window is up, so `Inventory` is true
(`GUISTORE.py:174`) and the left button is `ToBackpackPressed` rather than `BuyPressed`
(`:373–383`): `ChangeStoreItem(pc, i, SHOP_BUY)` per selected row, no `GetRealPrice`, no gold
write, and the result dropped (`:1054–1064`). `ChangeStoreItem` itself has no container arm
(`GUIScript.cpp:7493–7533`) — it calls `Inventory::AddStoreItem`, whose loop breaks on any
non-success (`Inventory.cpp:685–708`) — so the refusal signal is a leftover `PurchasedAmount`
(`:7506–7512`) and the stock byte is decremented only after a success. The port had invented a
third law for the container: its own `addSlotItem` call that decremented the stock even when the
add failed and pushed a fresh one-unit "remainder" after `ASI_PARTIAL`. Both arms now go through
`StoreSession#changeStoreItem`, so a partially merged stack leaves the row exactly as it was (a
40-arrow stack whose merge takes 25 keeps all 40 in the bag, upstream's own duplication quirk)
and reports the refusal (`STORE17-F2`, r2130; pinned by `r2130-round37-bag-purchase-pins.test.js`).
The free price is **not** the defect the row's first half claimed: bags are the only container
stores the game ships (47 of BG2:EE's 172 `STO`s, all `BAG*`, `sellMarkup = buyMarkup = 0`), and a
bag is only ever opened in that inventory mode.

**The right-hand store is one variable.** `static Store* rhstore` (`GUIScript.cpp:100`) is set by
`LoadRighthandStore` (`:6677–6690`), saved and cleared by `CloseRighthandStore` (`:6705–6710`, its `gamedata->SaveStore(rhstore)`
at `:6707`), and the scripts read the same object through `GemRB.GetStore(STORE_BAG)`
(`GUISTORE.py:36`, `:441`). The port kept a copy in the GUI script beside the binding module's own,
so a bag loaded by one was invisible to the other and closing never saved it; round 38 (r2131,
`STORE17-F10`) deleted the script's copy and exported the binding module's three functions. The
binding assigns `rhstore = newrhstore` even when the new store fails to load (`GUIScript.cpp:6688`);
the consolidated binding had kept the old, already-saved store instead, fixed in r2152 (`RV58-1`),
which also logs the miss (rule 12).

`STORE17-F8`'s bag-deposit predicate is closed by `ST26-1` (r2116), described below.

## Identification, theft, and drinks

- **Identify.** The debit is aggregate, not per item: `IdentifyPressed`
  computes `EndGold = partyGold − IDPrice × len(toID)` once, refuses when
  that total is negative, and inside the loop assigns that same absolute
  total, so a slot whose transfer refuses is still paid for. It sets each
  identified flag and fills the description box from the identified
  name and description. The port charges the same way
  (`GUIScripts/GUISTORE.js:1572`) and exposes the service gated in the
  UI. Passive Lore and spell-based identification are separate systems.
  `GUIScripts/GUISTORE.py:1455–1486`.
- **Donate.** The field starts at "0". A digit typed before that lone zero replaces it (port deviation
  DONATE-ZERO-1): upstream keeps the zero, so 500 becomes 5000.
- **Steal.** GemRB compares Pick Pockets strictly against
  `1d100 + store StealFailure`. Success moves the stock as stolen
  goods, and failure dispatches `StealFailed` and closes the store.
  The browser merchant's Steal service opens the authored stock and
  backpack window. Select the thief's portrait, choose a stock item,
  and press Steal. Creature
  pickpocketing is [covered separately](../characters/thieving.md#pickpocket--actionscpp46474789-pickpockets-action).
  `GUIScripts/GUISTORE.py:1584–1600`.
- **Drinks.** GemRB refuses when intoxication is already over 80,
  charges the listed price, adds the drink strength to intoxication,
  and uses that strength for a rumour check. The port does the same:
  `pc.setBase(IE_INTOXICATION, intox + strength)` and `GemRB.GetRumour`
  with the tavern's `Rumours` ref (`GUIScripts/GUISTORE.js`, fixed r2208).
  `GUIScripts/GUISTORE.py:1906–1933`.

## The item details window

Right-clicking a store row opens InfoWindow (`GUISTORE.py:1521–1582`), which reads the
`GemRB.GetItem` dict: the identified or plain name and description by the slot's IDENTIFIED flag
(`:1565–1570`). The control ids differ per family (`:1527–1541`): BG2/EE names through `0x10000000`,
PST through `0x0fffffff` and IWD/BG1 through `0x10000007`, with the other label blanked; PST's text
area, Done and description icon are 4, 3 and 6, everyone else's 5, 4 and 7. Only BG1, BG2/EE and PST
show the description icon (cycle 1 in PST, 2 elsewhere), IWD1 sets `TOOLFONT` on the text, and
BG2/EE and IWD2 delete the empty button 9. The port follows each branch since r2169 (STORE-INFO-1);
it had used BG2's ids for every game.

## Rooms and rest

Inn confirmation reads column zero of restheal.2da at RentIndex. It requests [party rest](../world/party-rest.md#entry-points) with checks 18, dream 1 and the selected HP allowance. That enables the gathering check and prevents repeats. The area interruption check is omitted (`GUIScripts/GUISTORE.py:1935–1945`).

For room selection and affordability see the [room controls](../../../../packages/engine/test/gui-store-rent.test.js).
Confirmation debits gold before RestParty (`GUISTORE.py:1935–1939`), and upstream keeps it when the
rest is refused, so a scattered party pays for no night. The port gives the price back with the
refusal (RENT-REFUND-1, rule 25). The store closes if a cutscene starts. [Rent confirmation tests](../../../../packages/engine/test/r1924-store-rent.test.js).

## Where the store windows sit, and who is on the bar beside them

- **Placement.** `StoreWindowPlacement` (`GUISTORE.py:97–102`) centres the page and moves it to the
  top when the screen is too short, below 600 px, or below 934 px on IWD2.
  `PositionStoreWinRelativeTo` (`:146–162`) then puts the service bar under the page.
- **EE pages (port deviation, STORE-FIT-1).** The BG:EE and BG2:EE page is 598 px high and its bar
  112 px. Centred on a 768 px screen, the bar ends 27 px below it and cuts off Done. Upstream has the
  same fault. The port applies upstream's own rule with these sizes: below
  (710 − 598) × 2 + 598 = 822 px the page is top-aligned, which is how the packs author it.
- **Page and bar are centred together (port deviation, owner directive, STORE-CENTRE-1).** Once the
  bar exists, `centreStorePair` moves the page so that the pair is in the middle: 29 px above and
  below on a 768 px screen. Upstream centres the page alone and hangs the bar under it.
- **A bag opens over the inventory (STORE-BAG-OPEN-1, STORE-BAG-DONE-1).** `OpenStoreWindow` asks
  once whether the inventory is up (`GUISTORE.py:174`) and keeps the answer: the bag's page takes the
  inventory's place, so the window is gone afterwards. The answer decides the two captions ("To
  Backpack", "To Container") and sends Done back to the inventory (`:134–137`). The port asked again
  at closing. Before that, it took the open inventory for the bag's page and showed no page at all.
- **Pop-ups.** The amount, error and rent-confirmation windows use the default centred placement
  (`:1311`, `:1975`, `:1997`), not the page's.
- **The stray scrollbar (port deviation, STORE-BAR-1).** The EE buy and steal pages author the
  backpack button (44 and 37) one pixel past the page's edge. When the zero-size Escape button is added,
  `ResizeToSubviews` (`ScrollView.cpp:39–68`) measures 599 px of content in a 598 px window and shows
  a scrollbar. The port cuts the button to the page.
- **Portraits.** A shop opened from the world shows the whole party, so members can take turns. Only
  a bag opened from the inventory narrows the bar to the selected member
  (`PortraitWindow.py:389–391`), and only while the inventory window still exists: the bag's page
  replaces it, so in play the whole party stays listed. Dead members are listed only beside the temple's cure page
  (`:392–394`). Both rules ask `GemRB.GetView` whether a window is open, so the host's `getView`
  answers with the registered window and nothing else (HUD-VIEW-1).

## Temple cures and donations

Temple cures usually charge the listed price for an SPL resource.
GemRB prices Raise Dead from the selected actor's class level sum
using `raisdead.2da` and charges 150% of that for Resurrection.
It uses the store owner as caster for cures targeting the dead.
BG2:EE's Raise Dead tests its target's GENERAL stat for DEAD (`splprot.2da` rows 103 and 113), which
`Actor::Die` sets, so it does nothing for a living target.
The [cure tests](../../../../packages/engine/test/r1918-store-heal.test.js) cover the
missing-table fallback, affordability and caster selection.
GemRB's donation flow charges the amount and rolls for a rumour with
`min(donarumr.RUMORRATE × donation, 100)`. The current reputation
row in `reputati.2da` supplies the threshold (column 8) and the
increase (column 4) — and that is what the port does:
`increaseReputation` reads `reputati` column 8 as the donation threshold and
adds column 4 (`GUIScripts/GUISTORE.js:1893`); the rumour roll is the
donation handler's own `min(donarumr.RUMORRATE × donation, 100)`
(`:1955–1956`). `GUIScripts/GUISTORE.py:1734–1745,1802–1836,1872–1904`,
`plugins/GUIScript/GUIScript.cpp:4845–4861`,
`core/GameData.cpp:672–685`.
[Reputation scale and script rules](../characters/progression.md#reputation)

## A container store answers the whole acceptability mask (r2116)

`GemRB.IsValidStoreItem` calls `Store::AcceptableItemType` for **every** store type
(`GUIScript.cpp:7248`), and that function's PC-side gates are themselves conditional on
`Type < StoreType::BG2Cont` (`Store.cpp:107`) — which is why a container needs no special arm. The
port gave a bag `Sell` alone, so a bag's stock row lost the **ID** bit (the identify rule
`SHOP_ID ⇒ 1 gp` never fired there), the **Steal** bit (`canSteal` was always false) and the **Buy**
bit (`STORE17-F8` / `ST26-1`). A full bag is not `None` either: `:7263–7265` answers
`(ret | Capacity) & ~Sell`, so the caller still sees `Capacity`.

Measured clean in the same round, over **1,333,749** assertions: the price chain
(`getRealPrice` + `FindStoreItem` + `GetCharismaBonus` + the `repmodst` row) on 7 real stores × 437
rows × 2 modes × 8 reputations × CHA 1..25 — 112,882/112,883 (the one exception is `ST26-2`, below);
the stack/charge basis 976,170/976,170 over every stock row of all 172 BG2:EE stores plus BG1:EE,
IWD:EE and PST:EE; the STO import 45,128 + 40,370 by byte decode (version arms V1.0 and V1.1 — V9.0
has no data here); the STO write round trip 67,031 with 172/172 stores re-parsing identically; and
the eligibility law 26,160 cells.

Recorded, not defects: `ST26-2` (the port re-picks the highest-CHA member per quote where
`GUISTORE.py:424–431` picks `BestCharmer` once when the window opens — a 600 gp difference on one
row after a mid-shopping charisma change), and `ST26-3` (the STO `Expired` word is parsed but read by
neither engine). `ST26-4` (depositing into a container pays 0 gp) is upstream's own result:
see `TRADE-STORES-4` above.

Two premises worth retiring: `Store::Init`/`GetBuyPrice`/`GetSellPrice`/`BuyItem`/`SellItem`/
`StealItem` exist in **neither** tree, and the whole price law lives in `GUISTORE.py`, not
`Store.cpp`; there is no `MaxBuyable`/`MaxSellable` either — the caps are `Capacity`,
`AmountInStock`, `InfiniteSupply` and party gold. BG2:EE's `repmodst.2da` is one row of 20
columns, one per reputation point 1–20, with `Default 1000`: 1000% at reputation 1–2, 200% at 3,
falling through 100% at 10–15 to 70% at 20. The default only answers reputation 0, whose column
`0 // 10 - 1` is −1. No reachable game reputation gets there, because `SetReputation` clamps to
10–200 (Game.cpp:1391–1403). A harness that skips chargen does get there, though: party
reputation then stays at the first member's `IE_REPUTATION` (Game.cpp:471), and every quote
comes out ten times too high (CH69-1).

## Rumours and stealing, as the pages use them

- **Rumours.** A drink's strength, or a donation times `donarumr`'s factor, is the percent chance of a
  line (`GUISTORE.py:1820–1821,1927`). `Interface::GetRumour` (`Interface.cpp:3551–3571`) picks a random
  eligible state of the store's dialog. The boot binds that lookup to the scripts as `rumourOf`; without
  it no drink ever bought a line (STORE-RUMOUR-1).
- **Who steals.** An item can be marked only when the chosen character has a pickpocket skill
  (`GUIScript.cpp:7249–7251`). The Steal page follows the portraits (`GUISTORE.py:632`), like every other
  shop page (STEAL-PC-1).
- **What is stolen.** The marked item. Upstream's `StealPressed` passes the button's row, so after a
  scroll it takes another one (**port deviation**, rule 25, STEAL-SCROLL-1).
