# 6. Merchants, inns, and temples

[Gameplay index](index.md)

## Stores, stock, and eligibility

A STO record identifies the service type, action flags, the store's
markups and depreciation, purchased categories, stock and charges,
and service lists. In GemRB the item and store flags can forbid
sale, theft, or transfer. Critical items and stolen items have
special restrictions, and stores can limit which categories they
buy. `core/Store.cpp:84–153`,
`plugins/STOImporter/STOImporter.cpp` (`GetStore`).
[STO codec](../../../packages/engine/src/plugins/STOImporter/STOImporter.js)

grb-js opens a merchant through `StartStore` or the developer panel.
Buying checks stock and available gold, subtracts the payment, and
adds an item stack to the protagonist's inventory. Finite stock
drops by one sale unit. Selling removes items and credits the
same gold pool. The current merchant tracks stock and resale
depreciation within the open session. It does not fully enforce
GemRB's trade restrictions or carry session changes across reopen
or reload. `core/GameScript/Actions.cpp:5428–5437`.
[Store model](../../../_archive_/sim/src/store.js) ·
[Store tests](../../../_archive_/sim/test/store.test.js)

## Buy and sell prices

| Term         | GemRB rule                                                                                                                                                                                             | grb-js coverage                                                                                                                                                                                                      |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Price basis  | Start with ITM base price. For stackable items multiply by units in the slot. Otherwise, for charged items, multiply by current uses and divide by max charge with integer truncation.                 | The price helpers accept stack and charge inputs. Browser calls supply only a subset of that metadata, so charge and stack parity is incomplete.                                                                     |
| Player buys  | Start from STO SellMarkup. Apply Charisma adjustment, then the reputation percentage from `repmodst` unless the store opts out. Round the adjusted percentage before applying it to the item price.    | Applies SellMarkup, the charisma adjustment and the reputation modifier, with 100% fallback (`core/StorePricing.js` — `p.chrBonus` at `:36` is the CHA term). The combined percentage rounds once, as upstream does. |
| Player sells | Start from STO BuyMarkup. When store stock contributes a depreciation count, subtract that count times Depreciation and floor the modifier at 20%. Gems, rings, and amulets are exempt from the count. | Tracks units previously sold to the open session. The helper can exempt the same item categories when supplied. Existing stock and sellable category rules are incomplete.                                           |
| Final price  | Multiply price basis by adjusted percent and truncate. An item with positive base value costs at least 1 gp.                                                                                           | The helpers implement the positive-value floor.                                                                                                                                                                      |

For example, a 100 gp uncharged item at 150% SellMarkup and 90%
reputation adjustment costs 135 gp with zero Charisma adjustment.
At 60% BuyMarkup, 10 percentage points of depreciation, and two
counted items already in stock, GemRB pays 40 gp for a third.
`GUIScripts/GUISTORE.py:1747–1800`.

Audit the price shown in the browser and the amount transferred
as separate values. The selling preview passes the stack's usage
count into the price helper and multiplies by stack count again.
The sell handler currently passes the stack cap without the usage
count. This can show a different total from the actual gold
change when selling a multi-unit stack.
[Merchant preview and transaction dispatch](../../../_archive_/web-ui/main.js#L638)

## Identification, theft, and drinks

- **Identify.** GemRB charges the STO identification price per selected
  eligible item and sets its identified flag. The port exposes a
  per-item service gated in the UI, checks the purse, and sets the
  same flag. Passive Lore and spell-based identification are separate
  systems. `GUIScripts/GUISTORE.py:1455–1486`.
- **Steal.** GemRB compares Pick Pockets strictly against
  `1d100 + store StealFailure`. Success moves the stock as stolen
  goods, and failure dispatches `StealFailed` and closes the store.
  The browser merchant's Steal service opens the authored stock and
  backpack window. Select the thief's portrait, choose a stock item,
  and press Steal. Creature
  pickpocketing is [covered separately](../specs/thieving.md#pickpocket--actionscpp46474790-pickpockets-action).
  `GUIScripts/GUISTORE.py:1584–1600`.
- **Drinks.** GemRB refuses when intoxication is already over 80,
  charges the listed price, adds the drink strength to intoxication,
  and uses that strength for a rumour check. The port does the same:
  `pc.setBase(IE_INTOXICATION, intox + strength)` and `GemRB.GetRumour`
  with the tavern's `Rumours` ref (`GUIScripts/GUISTORE.js`, fixed r2208).
  `GUIScripts/GUISTORE.py:1910–1932`.

## Rooms and rest

GemRB prices rooms by tier and looks up healing in `restheal.2da`
before calling `RestParty`, which starts with an eight-hour rest
period. Rest checks depend on how the rest was
initiated. They can require control of the party, gathering in the
same place, no nearby enemies, or an area that permits rest. Camping
can be interrupted by authored encounters and pass only part of
the intended time. Rest heals living party members and familiars
according to its HP parameter. Full rest resets fatigue and
intoxication and recharges spells and eligible items. Partial rest
can restore a smaller pool without clearing fatigue.
`GUIScripts/GUISTORE.py:1935–1963`,
`core/Game.cpp:1744–1812,1849–1948`,
`core/Scriptable/Actor.cpp:9315–9346`.

The browser offers STO room tiers peasant, merchant, noble, and royal
according to the room flags and prices. Its current service restores
the party to full HP and clears the internal death flag for any
offered tier. It does not pass campaign time, apply room-specific
healing, or recharge spells and items. The developer rest control
is a separate test convenience. Camping, ambushes, fatigue, dreams,
and full resurrection behavior remain open.
[Inn implementation](../../../_archive_/sim/src/store.js#L127)

## Temple cures and donations

Temple cures usually charge the listed price for an SPL resource.
GemRB prices Raise Dead from the selected actor's class level sum
using `raisdead.2da` and charges 150% of that for Resurrection.
It uses the store owner as caster for cures targeting the dead.
The browser charges the listed STO price and applies the resource
to the protagonist through its instant cast path.
GemRB's donation flow charges the amount and rolls for a rumour with
`min(donarumr.RUMORRATE × donation, 100)`. The current reputation
row in `reputati.2da` supplies the threshold (column 8) and the
increase (column 4) — and that is what the port does:
`increaseReputation` reads `repmod` row 8 as the donation threshold, adds
`reputati` row 4, then rolls the rumour with
`min(donarumr.RUMORRATE × donation, 100)` (`GUIScripts/GUISTORE.js:1661–1667`). `GUIScripts/GUISTORE.py:1734–1745,1802–1836,1872–1904`,
`plugins/GUIScript/GUIScript.cpp:4845–4861`,
`core/GameData.cpp:672–685`.
[Reputation scale and script rules](progression.md#reputation)
