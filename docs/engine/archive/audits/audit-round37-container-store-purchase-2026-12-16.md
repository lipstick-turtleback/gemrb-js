# Round 37 — the container-store purchase arm (`STORE17-F2`, re-read and closed)

**Date:** 2026-12-16 · **Method:** the open ledger row `STORE17-F2` demanded a re-read of
`GUISTORE.py`/`GUIScript.cpp` before a line changed (rules 11/26). This round did that re-read,
measured the shipped data it acts on, and found that **half of the row's premise is wrong** and
the other half is a real, self-invented arm.

## What the oracle does

| step                                                                        | oracle                                                                                                   | line                             |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------- |
| a bag is opened as the _current_ store                                      | `GemRB.EnterStore(slot_item["ItemResRef"])`                                                              | `InventoryCommon.py:126`, `:957` |
| that happens **with the inventory window open**                             | `Inventory = GemRB.GetView("WIN_INV") is not None`                                                       | `GUISTORE.py:174`                |
| so the left (stock) button is **not** the priced buy                        | `if Inventory: Button.OnPress(ToBackpackPressed) else: Button.OnPress(BuyPressed)`                       | `GUISTORE.py:373–383`            |
| `ToBackpackPressed` moves stock with **no price and no gold gate**          | `GemRB.ChangeStoreItem(pc, i-1, SHOP_BUY)` — the return value is dropped                                 | `GUISTORE.py:1054–1064`          |
| `BuyPressed` (the priced path) is the _shop_ button                         | `Price = GetRealPrice(pc,"sell",…)*Purchased; if Price<=0: Price=Purchased` … `GameSetPartyGold(-Price)` | `GUISTORE.py:1066–1087`          |
| one transfer function for every store type                                  | `ChangeStoreItem` has no container arm; it calls `actor->inventory.AddStoreItem(si, BuySell)`            | `GUIScript.cpp:7493–7533`        |
| a refused transfer is reported by the **remainder**                         | `if (si->PurchasedAmount) { res = ASI_FAILED; break; }`                                                  | `GUIScript.cpp:7506–7512`        |
| `AddStoreItem` breaks on any non-success and decrements **after** a success | `ret = AddSlotItem(temp,…); if (ret != ASI_SUCCESS) { delete temp; break; } … item->AmountInStock--`     | `Inventory.cpp:685–708`          |

## Shipped data (BG2:EE, local install, 172 STO resources)

`grb-tmp/round37/p01-sto-census.mjs` — enumerates the KEY index through the engine's own
`createGameSources` seam and parses every STO with `parseSto`:

| `Store::Type`              | stores | `sellMarkup` values | examples                  |
| -------------------------- | -----: | ------------------- | ------------------------- |
| 0 `Store`                  |     80 | 99…250              | `OHBCONCO`, `OHBSDWM`     |
| 5 `IWD2Cont` (**the bag**) | **47** | **0** (all)         | `BAG01`, `BAG02`…`BAG02E` |
| 2 `Inn`                    |     23 | 100…150             | `BERNARD`, `BDBART01`     |
| 3 `Temple`                 |     20 | 107…160             | `BHELM`, `DAWNMAS`        |
| 1 `Tavern`                 |      2 | 150, 155            | `GORCH`, `OHNBARKE`       |

Every container store in the game is a **bag** (`type 5`, `buyMarkup = sellMarkup = 0`,
capacity 5 or 100), and a bag is only ever opened in inventory mode. So:

- **`STORE17-F2`'s pricing premise is disproven.** "Buying out of a container store is priced at
  0 (free items)" is exactly what upstream does: the bag's left button is `ToBackpackPressed`,
  which never prices a row and never touches gold (`GUISTORE.py:1054–1064`). The port's
  `{ ok: true, cost: 0 }` for a bag is **correct**, and `gui-inventory.test.js:145–152` pins it.
- **The residual is real.** `StoreSession#takeFromBag` (`StoreSession.js:377–392`) is a second,
  invented home for the transfer: it makes the CREItem itself, calls `addSlotItem` **once**,
  decrements `AmountInStock` even when the add did not succeed, and on `ASI.PARTIAL` pushes a
  brand-new one-unit `STOItem` as a "remainder". Upstream has no such thing — `AddStoreItem`
  breaks out, leaves `PurchasedAmount` set, and `ChangeStoreItem` therefore leaves the row
  **untouched**. The port already owns the faithful copy of that loop twice
  (`Inventory.js:990–1012` `addStoreItem`, `StoreSession.js:366–374` `#addStoreItem`), so the
  invented arm is a third law for one mechanism (rules 11/13).

## Differential (before the fix)

`grb-tmp/round37/p02-bag-partial.mjs` — the port's `buy()` on a bag store against a
transcription of `AddStoreItem` + `ChangeStoreItem`, both over the same row. **14 assertion
points, 9 matched, 5 mismatched**, all in the merge case:

| probe case                                                | port                                  | oracle                                |
| --------------------------------------------------------- | ------------------------------------- | ------------------------------------- |
| partial merge, 2-unit row: result                         | `ok: true`                            | `FAILED` (`PurchasedAmount` left set) |
| partial merge, 2-unit row: the row's count                | `1`                                   | `2` (untouched)                       |
| partial merge, 2-unit row: rows in the bag                | `2` (the row + an invented remainder) | `1`                                   |
| partial merge, 5-unit row: result                         | `ok: true`                            | `FAILED`                              |
| 40-arrow stack, merge takes 25: units the bag still holds | **15** (the remainder row says `1`)   | **40** (the row is not decremented)   |

The clean paths matched: a successful take is free and removes the row when it was the last unit,
and `qty 2` over a 2-unit row empties it — 9 of 14 points.

## Fix shape

Delete `#takeFromBag` and route the bag's take through the one `ChangeStoreItem` home the port
already has (`StoreSession#changeStoreItem(pc, slot, SHOP_BUY)`), which uses
`pc.inventory.addStoreItem` (`Inventory.js` `addStoreItem` = `Inventory.cpp:685–708`). Pricing
stays on the shop arm only, because that is where upstream prices (`BuyPressed`); the container
arm stays free (`ToBackpackPressed`). `buy()` keeps its stock clamp (`SetPurchasedAmount`'s
`GUIScript.cpp:7372–7375`) and its gold check placement (check → transfer → charge).

**Pins.** A bag take is free and row-removing; a bag take over a stack whose merge only partly
succeeds reports failure and leaves the row's count exactly as it was (no invented remainder);
`qty n` moves `n` units through the one `AddStoreItem` loop. Each pin must fail with the old
`#takeFromBag` restored.

**Not measured.** A live bag window in a browser (headless: the engine side only, so the claim is
about `buy()`/`ChangeStoreItem`, not about pixels or a click); the
`IS_DROP`/`OverrideSound` playback `GUIScript.cpp:7527–7531` performs after a successful buy
(the port's shared `changeStoreItem` comment still claims the audio seam is missing — a claim
round 17 called out and this round did **not** settle); the `rhstore` two-window arm (unchanged,
`transferBetweenStores`); IWD:EE/PST:EE container stores (no such install parsed here).
