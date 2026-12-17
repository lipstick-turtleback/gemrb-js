# Round 45 — `TRADE-STORES-6` verified and pinned: the row-sum law has one home

**Verdict: already fixed in r2107 (STORE17-F5), never pinned, still open in the ledger.**
The BuySum/SellSum per-row arithmetic lived inside `bindStoreShoppingWindow`'s closure, so
nothing could exercise it headlessly and the ledger row could not be closed with evidence.
It is now `storeRowSubtotal` — one exported function with the oracle's four branches — and
the closure only feeds it.

## Totals

| probe                                                                                                 | points | matched | mismatched |
| ----------------------------------------------------------------------------------------------------- | -----: | ------: | ---------: |
| `r2139-round45-bag-sell-sum.test.js` — the four branches against `GUISTORE.py:1210–1234`              |     11 |      11 |          0 |
| the store-window family re-run (`r1666`, `r1690`, `r1920`, `r2130`, `store-session`, `gui-inventory`) |     56 |      56 |          0 |
| **total**                                                                                             | **67** |  **67** |      **0** |

## The law (oracle, `GUISTORE.py:1210–1234`)

```python
if Inventory: Price = 1                                  # :1216–1219, :1223–1226
else:
    Price = GetRealPrice (pc, "sell", Item, Slot) * Slot['Purchased']   # :1220–1222
    if Price <= 0: Price = Slot['Purchased']
...
Price = GetRealPrice (pc, "buy", Item, Slot)             # :1227–1231
if Bag: Price *= Slot['Purchased']                       # :1226–1227
if Flags & SHOP_ID: Price = 1                            # :1232–1234
```

- `Bag` is `GemRB.GetStore (STORE_BAG)`, the **righthand** store (`:441`) — not the store
  the pane was opened on. Keying the multiplier on the current store being a container is
  what made a multi-unit sale into an open bag pay one unit (STORE17-F5, r2107).
- The `SHOP_ID` → 1 arm is in the **sell** loop only; the BuySum side prices an
  unidentified row like any other. The port's branches match (measured, 11/11).
- The two quotes are the oracle's own names: BuySum takes `GetRealPrice("sell")` and
  SellSum `"buy"`, which is why `StoreSession.purchasePrice` reads `price("sell", …)` and
  `salePrice` reads `price("buy", …)` (`StoreSession.js:324`, `:594`).

## What changed

`packages/engine/src/GUIScripts/GUISTORE.js`:

- new `storeRowSubtotal({ side, qty, inventory, bagOpen, purchasePrice, salePrice,
needsIdentification })` — the four branches above, cited line by line;
- the window's `subtotal` closure now passes `qty` (`selected[side].get(row.entry)`),
  `inventory` (the `WIN_INV` test), `bagOpen: Boolean(getRighthandStore())` and the two
  session quotes into it. No behaviour change: the same arithmetic, one call deeper.

## Why this closes the row

`TRADE-STORES-6`'s claim ("`SellSum`'s `Price *= Purchased` factor is keyed on the left
store being a container instead of the open right-hand `Bag`") described the r2107 defect,
which that round fixed and left unpinned. The row could not be closed honestly without a
pin, because the only place the law lived was a closure no test could reach. With
`storeRowSubtotal` pinned (bag open pays `qty`, bag closed does not, buy side never takes
the multiplier, inventory mode is a row counter, SHOP_ID is 1 on the sell side only), the
row is `fixed r2139` and the ledger moves it to the archive.

## Could not measure

The rendered pane (headless: the assertions are the arithmetic, not the label text — and
`PRICEB` blanks in inventory mode anyway). A live two-window bag sale through the real
`ChangeStoreItem` path (the family tests drive the window with a fake session by design).
`TRADE-STORES-4` — container stores moving no gold — is **not** touched here: it is a
recorded deliberate deviation (r1920, re-verified r2097), still open by decision.
