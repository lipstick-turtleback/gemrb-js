# Round 38 — the two righthand-store homes (`STORE17-F10`)

**Date:** 2026-12-16 · **Method:** the open row `STORE17-F10` said two module-level statics can
disagree about whether a bag is open. This round drove both of them against the oracle's single
`rhstore` and measured the four places they diverge.

## The oracle: one static, and closing it saves

| step                                   | oracle                                                                                                           | line                                         |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| the static                             | `static Store* rhstore = nullptr;`                                                                               | `GUIScript.cpp:100`                          |
| load                                   | `newrhstore = gamedata->GetStore(resref)`; if a different one was open, `SaveStore(old)`; `rhstore = newrhstore` | `:6677–6690`                                 |
| close                                  | `gamedata->SaveStore(rhstore); rhstore = nullptr;`                                                               | `:6705–6710`                                 |
| the GUI scripts read the same object   | `Bag = GemRB.GetStore(STORE_BAG)` (`STORE_BAG = 1`, `GUISTORE.py:36`, `:441`)                                    | `GUISTORE.py:441`                            |
| and open/close it through the bindings | `GemRB.LoadRighthandStore(Slot['ItemResRef'])` / `GemRB.CloseRighthandStore()`                                   | `GUISTORE.py:1154`, `:1166`, `:120`, `:1003` |

One variable, one save point, and the script layer sees it through a _getter_ — there is no second
copy to fall out of step.

## The port: two copies

- `plugins/GUIScript/GUIScript.js:2870` — `let rhStore`, read by the bindings that take a
  righthand store (`GetStoreItem`, `SetPurchasedAmount`, `ChangeStoreItem`, `IsValidStoreItem`)
  and written by `LoadRighthandStore`/`CloseRighthandStore`.
- `GUIScripts/GUISTORE.js:75` — `let rhstore`, written by that module's own
  `loadRighthandStore` (called from `OpenBag`, `:741`) and read by `getRighthandStore()`, which
  feeds `subtotal`'s `Purchased` multiplier (`:819–825`), `transact` (`:855`) and the container
  button gates (`:728`, `:735`).

## Differential (before the fix)

`grb-tmp/round38/p01-rhstore.mjs` — both layers against one `gameData` stub that records
`saveStore` calls. **4 assertion points, 0 matched, 4 mismatched:**

| point                                                                          | port                                                                                             | oracle                          |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ | ------------------------------- |
| a bag loaded through `GemRB.LoadRighthandStore` is visible to the script layer | `null`                                                                                           | `BAG06`                         |
| a bag loaded by the script is the store the bindings close                     | `null` saved                                                                                     | `BAG01` saved                   |
| `CloseRighthandStore` saves the open bag before unloading (`:6705–6710`)       | saves nothing (`["BAG01"]` is the leftover from the previous point)                              | `["BAG02"]`                     |
| the script's close clears the engine-level store                               | left open — `SetPurchasedAmount(type 1)` reaches the item lookup and logs "store item not found" | refuses with "no current store" |

The third point is a defect the row did **not** name: the port's `CloseRighthandStore` binding
never saved the bag at all, so a bag's contents changed in the shop pane were dropped on close.
The first two are the row's own shape — a `.js` module's private variable is not a second home for
an engine static, it is a second store.

## Fix shape

Keep the binding module's variable as the only one, export the three functions
(`loadRighthandStore`, `closeRighthandStore`, `getRighthandStore`) from it, have the binding table
entries delegate to them, and have `GUISTORE.js`'s three helpers delegate to the same functions
instead of holding their own variable. `closeRighthandStore` gains the `SaveStore` call
(`:6707`) — the binding's own doc comment already named the function it did not port.

**Pins.** The four measured points, plus "the script's load is the store the bindings read"
(`SetPurchasedAmount(type 1)` finds the row) and "a second load saves the first". With the old
two-variable code restored, every assertion that crosses the module boundary must fail.

**Not measured.** A rendered bag pane (headless, engine-side only); whether the _shipped_ UI ever
reaches a binding with `rh = 1` outside `GUISTORE` (the eight `GetStoreItem`/`ChangeStoreItem`
righthand reads in the port are all in `GUISTORE.js`, which drives the script-side store, so the
live tail of the first two points is the save and the cross-layer close, not a wrong row);
IWD2:EE/PST:EE container views.
