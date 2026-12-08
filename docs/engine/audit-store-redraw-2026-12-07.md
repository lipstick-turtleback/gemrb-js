# GUISTORE shopping/steal redraw — verification slice (r1919)

Written 2026-12-07 at **r1919** (branch `truthfulness-sweep`). Scope: `SetupItems`' label and
price laws (`GUIScripts/GUISTORE.py:1643–1734`), `RedrawStoreShoppingWindow`'s action captions and
close-container button (`:374–405`, `:1264–1276`), and the pane's `Inventory` flag (`:174`) as the
three of them read it. Second store slice after r1918's heal pane.

Two divergences were fixed. Three more were found, **measured**, and deliberately left `open`:
they all hang off the same `Inventory` flag, and touching it alone breaks two pinned EE behaviours
(see "Why the mode flags wait").

## Rows

| Id    | Severity | Finding                                                                                                                                                                                                                                                                                                                                                                                   | Oracle                              | Status / pin                                                      |
| ----- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------- |
| ST-7  | P2       | `SetupItems`' label text had no family dispatch: the shopping redraw printed 28337 whenever `inventory` and 10162 otherwise, and the steal redraw printed 28337 unconditionally. Upstream is `(Inventory or steal) and not IsPST` → IWD1/IWD2 **24890** → BG2/EE **28337** → `steal` shows the item **name** → otherwise empty; a plain shop row falls through to `itemnamecost` (10162). | `GUISTORE.py:1711–1727`, `:76`      | `fixed r1919` — `setupItemsLabel()`; `r1919-store-redraw.test.js` |
| ST-9  | P2       | The close-container button's redraw ran for every game; upstream keeps it inside `GameCheck.IsBG2OrEE ()` (`:1266`). The Init half (`:400–403`) _is_ unconditional, so only the redraw is gated.                                                                                                                                                                                          | `GUISTORE.py:1264–1276`, `:400–403` | `fixed r1919`                                                     |
| ST-6  | P2       | The pane's `Inventory` is `GemRB.GetView ("WIN_INV") is not None` (`:174`); the port reads `svc.inventoryMode ?? bag`, so **bag mode impersonates an open inventory window** and every `Inventory` branch follows the wrong side. The two other sites in the file already use the view form.                                                                                              | `GUISTORE.py:174`                   | `open` — needs ST-8/ST-10 in the same change                      |
| ST-8  | P2       | `SetupItems` re-quotes the left column when there is no inventory window: `if not Inventory: Price = max(1, GetRealPrice (pc, "sell", …))` (`:1669–1671`). The port always quotes the buy price, so with `Inventory` false the label/token disagree with the oracle (the _charge_ is unaffected — `BuyPressed` computes its own price).                                                   | `GUISTORE.py:1664–1671`             | `open`                                                            |
| ST-10 | P2       | The two action captions invert upstream's condition: with an inventory window they are 51882/51883 (BG2/EE), 26287/26288 (IWD1/IWD2) or empty; **without** one they are always plain Buy/Sell (`strrefs`, 13703/13704). The port keys them off `bag`, so a normal shop's bag row shows "put in backpack" and every non-bag shop never does.                                               | `GUISTORE.py:374–405`, `:76–78`     | `open`                                                            |

## Why the mode flags wait (the measurement, not an opinion)

`Inventory` is read by four different laws at once: the two sums (`:1215–1228`), the price labels
(`:1231–1257`), `SetupItems`' price (`:1669–1671`) and the captions (`:374–405`). Turning ST-6 on
alone flips the **sums** formula from `price × qty` to a flat 1 per row, which changes when the
SELL button enables; the port's `saleQuote` returns 0 inside a container store, so a bag deposit
went from enabled to disabled and `gui-inventory.test.js:527` failed with `3 !== 0`. Turning ST-8
on alone changed the left column's label from 10500 to 150 in `gui-inventory.test.js:983`
(`'150' !== '10500'`). Both tests pin real BG2:EE flows, so the mode-flag round must change the
four laws together, with the sums' bag-payout semantics (`SellPressed` credits `SellSum` even for a
container, `:1130–1133`) decided on the way.

That is also why `r1666-wave10-guis2-1-bag.test.js` needed a one-line harness fix: its `svc` carried
`isEE` but no `gameType`, so ST-9's faithful gate (rightly) stopped touching control 50 there. The
harness now names the family it was always modelling.

## What is now pinned

`packages/engine/test/r1919-store-redraw.test.js`, 3 tests over real windows and a store/session
seam:

1. The shopping label per family — plain shop → `10162 (3)` (caption + stock suffix), inventory mode
   → `28337`, `iwd`/`iwd2` → `24890`, PST excluded → `10162`.
2. The steal label — BG2/EE `28337`, IWD `24890`, BG1 (claimed by no tier) the item-name strref,
   with the ITEMNAME token alongside.
3. The close-container button — Init's unconditional `24892`/DISABLED everywhere, and the BG2/EE
   redraw flipping it to LOCKED/empty outside a bag, while BG1 is left untouched.
