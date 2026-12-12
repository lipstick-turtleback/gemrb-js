# GUISTORE mode flags — verification slice (r1920)

Written 2026-12-07 at **r1920** (branch `truthfulness-sweep`). Scope: the four laws that read the
pane's `Inventory` flag — `OpenStoreWindow`'s assignment (`GUISTORE.py:174`), `SetupItems`' own
quote (`:1664–1671`), the two action captions (`:374–405`), and `RedrawStoreShoppingWindow`'s two
sums (`:1215–1234`) — plus the container pricing that those laws depend on in
`core/StoreSession.js`. This closes the three rows r1919 had to leave open (ST-6, ST-8, ST-10).

## Rows

| Id    | Severity | Finding                                                                                                                                                                                                                                                                                                                                                                                                                        | Oracle                                | Status / pin                                     |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------- | ------------------------------------------------ |
| ST-6  | P2       | `inventory` was `svc.inventoryMode ?? bag`; upstream is `GemRB.GetView ("WIN_INV") is not None`. Bag mode impersonated an open inventory window, flipping all four dependent laws.                                                                                                                                                                                                                                             | `GUISTORE.py:174`                     | `fixed r1920` (`r1920-store-mode-flags.test.js`) |
| ST-8  | P2       | The left column never applied `if not Inventory: Price = max(1, GetRealPrice (pc, "sell", …))`, so without an inventory window the visible column quoted the wrong side.                                                                                                                                                                                                                                                       | `GUISTORE.py:1664–1671`               | `fixed r1920`                                    |
| ST-10 | P2       | The two action captions keyed off `bag` and used the BG2 "put in backpack" pair for a bag row on a plain shop. Upstream: 51882/51883 (BG2/EE), 26287/26288 (IWD1/IWD2), empty (others) when `Inventory`; always the plain pair (13703/13704) when not.                                                                                                                                                                         | `GUISTORE.py:374–405`, `:76–78`       | `fixed r1920`                                    |
| ST-11 | P2       | The two sums were `price × qty` always. Upstream counts **1 per selected row** with an inventory window, and otherwise `GetRealPrice("sell") * Purchased` (floored to `Purchased`) on the left and `GetRealPrice("buy")` — `× Purchased` only in bag mode, SHOP_ID worth 1 — on the right. Both sums drive the BUY/SELL enable state and `BuyPressed`'s gold gate, so the error was invisible on the (blanked) label but real. | `GUISTORE.py:1215–1234`, `:1066–1068` | `fixed r1920`                                    |
| ST-12 | P2       | The plain (non-rhstore) sell column never carried `needsIdentification`, so the `if Flags & SHOP_ID: Price = 1` override only worked for a righthand store.                                                                                                                                                                                                                                                                    | `GUISTORE.py:1232–1234`               | `fixed r1920`                                    |
| ST-13 | P1       | `StoreSession.purchasePrice`/`salePrice` returned **0 for a container store**, which no `GetRealPrice` does (`:1747–1801`): every container row was priced 1, the deposit button could never enable, and the two EE flows had to be worked around. Dropped both arms.                                                                                                                                                          | `GUISTORE.py:1747–1801`, `:1227–1231` | `fixed r1920`                                    |
| ST-14 | P1       | **Recorded deviation (kept).** Upstream's `SellPressed` credits `SellSum` _even for a container_ (`:1130–1133`) — with ST-13 that would mint the item's price in gold every time a bag is filled. The row price/label follow upstream; the deposit's payout stays 0. The withdrawal's price (`Purchased`, 1 gp, from the same zero-markup floor) is likewise not charged.                                                      | `GUISTORE.py:1130–1133`, `:189–196`   | `recorded r1920` (deviations in decisions)       |

## Why ST-13 was unavoidable in this round

The bag deposit is a real flow: `gui-inventory.test.js:507` marks a party row in a container store
and expects the SELL button to light. With upstream's sums and the port's `isBag() ? 0` prices the
sum is 0 forever, so the faithful sums would have disabled a working flow. Removing the bag arms
gives the pane a non-zero price (as upstream does) and the button works again — and that is also
what `SetupItems` needs for a container row's own label.

The payout is the one place where following upstream would be an exploit, so `saleQuote` keeps its
`isBag() ? 0` arm with the reason in the code, and the deviation is logged here and in
`decisions.md`.

## What is now pinned

`packages/engine/test/r1920-store-mode-flags.test.js`, 6 tests:

1. A container store without a `WIN_INV` view is **not** inventory mode: plain Buy/Sell captions and
   a live sum label.
2. The two captions per family with an inventory window (`bg2ee` 51882/51883, `iwd`/`iwd2`
   26287/26288, `bg1` empty) and the plain pair without one, bag or not.
3. `SetupItems`' own quote: the token is the sell price without the window and the buy price with it.
4. With an inventory window both sums count one per row: PRICEB blanks and BUY still enables.
5. A container store prices its rows (PRICES shows the buy-side price) and the deposit enables.
6. A SHOP_ID row is worth exactly 1 in SellSum, on the plain path too.

Harness notes: one _distinct item object per backpack slot_ (sharing one object made four rows point
at the same entry, so one click selected four rows and SellSum quadrupled), and an **empty
`getBackpack()` list means zero free slots** — the BUY gate reads `GetSlots(pc, SLOT_INVENTORY)`, so
the free-slot test must pass real slot indices with empty items.
