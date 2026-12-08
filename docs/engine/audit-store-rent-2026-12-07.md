# GUISTORE rent pane + store placement audit — r1924 (2026-12-07)

Slice: `InitStoreRentWindow` / `UpdateStoreRentWindow` / `RentRoom` / `RentConfirm`
(`GUISTORE.py:890–963`, `:1965–1994`, `:1935–1963`) and
`PositionStoreWinRelativeTo` (`:146–162`, the open **ST-5**) against
`packages/engine/src/GUIScripts/GUISTORE.js`.

## 1. Room selection: what upstream actually does

The pane's default room is not "the first available tier" (what the port assumed).
Three upstream facts combine:

1. `GemRB.GetStore()` exposes `StoreRoomPrices` as a four-tuple whose **unavailable**
   entries are `None` (`GUIScript.cpp:7129–7141`: `if (store->AvailableRooms & bit) …
else Py_None`).
2. The seed test is `ok = Store['StoreRoomPrices'][i] or 0; if ok >= 0` (`:906–910`),
   so `None → 0 → 0 >= 0` and the seed **always** lands on tier 0, available or not.
3. Every available tier then runs `Button.SetVarAssoc("RentIndex", i)` (`:919–921`,
   `:932–934`). A button's `GetDictOp()` is `SET` (`Button.cpp:564–572`), and
   `BindDictVariable` mirrors the control value into the dictionary
   (`Control.cpp:179–200`, `GUIScript.cpp:1871–1882`) — so the loop ends with
   `RentIndex` = the **last** tier that has a truthy price.

The port seeded the _first_ available tier after the loop, so a store selling four
rooms opened on the cheapest. Fixed (RT-1) and pinned.

The same `if not ok` also disables rooms whose price is **0** (0 is falsy in Python),
not only the `None` ones; the port enabled every non-negative price (RT-2).

## 2. Findings

| Id   | Severity | Port location                 | Oracle                                                          | Finding                                                                                                                                                                                                                                                                | Status        |
| ---- | -------- | ----------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| RT-1 | P2       | `bindStoreRentWindow` seeding | `GUISTORE.py:906–913` + `GUIScript.cpp:7129–7141`, `:1871–1882` | The seed is evaluated before the bindings and `None or 0` makes it always pick tier 0; the bindings then leave `RentIndex` on the **last** truthy-price tier. The port picked the first available tier after the loop, opening the pane on a different room.           | `fixed r1924` |
| RT-2 | P3       | room enable law               | `GUISTORE.py:919–921`, `:932–934`                               | `if not ok` disables a room with a **zero** price as well as an unavailable one; the port tested `price < 0`/`null` only.                                                                                                                                              | `fixed r1924` |
| RT-3 | P3       | PST ids and room texts        | `GUISTORE.py:893–901`, `:72–73`, `:85–86`                       | PST remaps `RENTBTN` 8 / `RENTTA` 9 / `STOTITLE` 0x1000000a / `STOGOLD` 0x1000000b / `RENTLBL` 0x1000000c, and has its own room name/description tuples. The port used the BG2 ids and BG2's English texts on every game.                                              | `fixed r1924` |
| RT-4 | P3       | BG1 room-label sprites        | `GUISTORE.py:928–931`                                           | BG1 calls `SetSprites("GUISTROC", 0, 1, 2, 0, 3)` on each room radio; the port never did.                                                                                                                                                                              | `fixed r1924` |
| ST-5 | P3       | `positionStoreWinRelativeTo`  | `GUISTORE.py:146–162`                                           | Two halves were missing: IWD2's `SetFlags(WF_ALPHA_CHANNEL, OP_OR)` on the joining window, and the zero-size Escape button (`CreateButton(99, 0, 0, 0, 0)` + `MakeEscape`) that makes Esc close the joined pane. The port's "no CreateButton port yet" note was stale. | `fixed r1924` |

## 3. Deviations kept (all logged, all narrow)

- **RT-2 guard** in `RentRoom`: upstream reads `StoreRoomPrices[RentIndex] or 0`, so a
  scripted unavailable index opens the confirm modal at 0 gold and rests the party for
  free. The port refuses with a log. Unreachable through the pane's own controls, which
  is why it is only a backstop.
- **RT-3 guard**: upstream's `RestParty` is synchronous, so its confirm button cannot be
  pressed twice; the port's rest seam returns a promise, so control 0 is disabled before
  the payment.
- **RT-4 redraw**: on a `RestParty` error upstream shows the error over a stale gold
  label; the port redraws the pane first (the stay is already paid at that point).

## 4. Verified faithful (no change)

- `RentRoom`'s affordability gate and its `roomtoocostly` (11051) error (`:1971–1974`);
- the confirm modal: `rest` (17199) default, `cancel` (13727) escape, textarea 3 with
  `confirmrest` (15358) (`:1976–1994`);
- the payment order — `GameSetPartyGold(Gold - price)` **before** `RestParty`
  (`:1937–1943`) — so a refused rest still costs the stay;
- `restheal` row read and the `RentParty(18, 1, healFor)` arguments (`:1940–1943`);
- `restedfor` (16476) with the `HP` token, `RentIndex = None`, the room re-enabled
  (`:1956–1962`);
- the cutscene arm closing the store (`:1953–1955`);
- `UpdateStoreRentWindow`'s party-portrait disable and title/gold write (`:937–948`).

## 5. Pins

- `packages/engine/test/r1924-store-rent.test.js` (10 tests): the seed law, the
  zero/None disable law, the no-rooms quirk, PST's ids + tables, BG1's sprites, the
  affordability refusal, the confirm modal, the purchase + rest + HP token, the refused
  rest, the cutscene close.
- `packages/engine/test/r1924-store-placement.test.js` (4 tests): the below-the-bar snap,
  IWD2's overlap + `WF_ALPHA_CHANNEL`, the Escape button, and the no-store no-op.
- `packages/engine/test/gui-inventory.test.js`'s BG2:EE inn pin was re-aimed: BERNARD
  offers rooms 0 and 1 (prices 1 and 6), so the pane now opens on room 1 with its price
  quoted — the old `"1"` expectation was pinning the pre-RT-1 behaviour.

## 6. Still open in GUISTORE

**RS-6** (the `SetFlags` SET-vs-OR law in `Console.js` / `MessageWindow.js`) and
**ST-20** (`Button::SetSprites` / the IWD identify row sprites). With the rent pane and
the placement branch done, the store family (§7.2 item 8) is complete for BG2:EE; the
next phase moves to §8 (Phase 5 GUI seams).
