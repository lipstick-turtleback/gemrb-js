# GUISTORE identify pane + the shared title law — verification slice (r1921)

Written 2026-12-07 at **r1921** (branch `truthfulness-sweep`). Scope:
`UpdateStoreCommon`'s title and name arms (`GUISTORE.py:969–988`), `InitStoreIdentifyWindow`'s alias
map and row ids (`:470–516`), `RedrawStoreIdentifyWindow` (`:1385–1450`), `IdentifyPressed`
(`:1455–1487`) and `InfoIdentifyWindow` (`:1488–1496`). Third store slice after the heal pane
(r1918) and the mode flags (r1919–r1920).

## Rows

| Id    | Severity | Finding                                                                                                                                                                                                                                                                                                                                                 | Oracle                  | Status / pin                                   |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | ---------------------------------------------- |
| ST-15 | P2       | `UpdateStoreCommon`'s title is the store name **upper-cased**, except on IWD2, where upstream passes the raw StrRef to `SetText` ("Targos' store … wouldn't fit as uppercase either", `:973–977`). The port upper-cased everywhere, and the shopping and steal panes did not upper-case at all. One `storeTitleText()` now feeds all seven title sites. | `GUISTORE.py:969–988`   | `fixed r1921` (`r1921-store-identify.test.js`) |
| ST-16 | P2       | The identify rows' caption ids move with the family (`:1405–1412`): 0x1000000c normally, 0x1000000d on IWD2 (`grrr`), 0x10000009 on PST. The port always used 0x1000000c, so on IWD2/PST every row wrote its caption to a control that does not exist while the real one stayed blank.                                                                  | `GUISTORE.py:1405–1412` | `fixed r1921`                                  |
| ST-17 | P2       | The cure pane has its own triple (`:753–755`): +1 on IWD2 and **0x10000008** on PST (not the identify pane's 0x10000009). Found while fixing ST-16 because both binders shared one expression; now each pane carries its own base.                                                                                                                      | `GUISTORE.py:753–755`   | `fixed r1921` (r1918's fixtures follow it)     |
| ST-18 | P2       | `UpdateStoreCommon`'s name arm (`:978–985`) shows the **bag's** name while a container is open. The identify pane always passed `null`, so it showed the PC's name in a container store.                                                                                                                                                                | `GUISTORE.py:978–985`   | `fixed r1921`                                  |
| ST-19 | P2       | The name label read `pc.Name`, which the actor record does not carry — it resolved to an empty label for the plain inventory pane. `GetPlayerName (pc, 0)` is `pc.getName()`, the accessor every other pane already uses.                                                                                                                               | `GUISTORE.py:983–984`   | `fixed r1921`                                  |
| ST-20 | P3       | IWD1/IWD2 identify rows get `SetSprites ("GUISTMSC", 0,1,2,0,3)` at Init (`:499–500`). The port's `Button` has no `SetSprites` at all (the item art goes through `setItemIcon`), so this waits for the IWD CHU sprite pack + the `Button::SetSprites` port.                                                                                             | `GUISTORE.py:499–500`   | `open` (deferred with the IWD packs)           |
| ST-21 | P3       | `IdentifyPressed` charges `IDPrice × len(toID)` **before** the per-item `ChangeStoreItem` (`:1458–1462`, `:1483`), so a refused identify is still paid for. The port charges per successful item (`StoreSession.identify`). Only reachable when a transfer fails, which the pre-filter makes unlikely — recorded, not chased.                           | `GUISTORE.py:1458–1483` | `open` (recorded)                              |

## Notes

- `InfoIdentifyWindow` reads `GetVar("Index")` and deliberately **omits** `TopIndex` (`:1488–1496`)
  — that is upstream's own bug, and the port's comment already records it. Right-pressing a row
  cannot set `Index` (only a primary click toggles a radio button, `Button.cpp:501–505`), so the
  port passes the button's value there; that deviation is intentional and older than this round.
- `SelectID` toggles `IE_INV_ITEM.SELECTED` in the port where upstream calls
  `ChangeStoreItem (…, SHOP_ID|SHOP_SELECT)` (`:1027–1031`); the toggle semantics match
  `ChangeSelectedStoreItem` (`GUIScript.cpp:7445–7446`). The identify press itself only sets
  IDENTIFIED (`:7544–7550`), so the SELECTED bit is left alone — the next `UnselectNoRedraw`
  clears it.

## What is now pinned

`packages/engine/test/r1921-store-identify.test.js`, 5 tests over a real `GUISTORE:4` window:

1. The title per family — `name100` → `NAME100` on BG2/BG2:EE/IWD1/PST, plain `name100` on IWD2, and
   nothing when `StoreName == -1`.
2. The caption ids per family (0x1000000c / 0x1000000d / 0x10000009).
3. The name label — a container shows the bag's name, a shop shows the shopper's.
4. An unidentified row is pressable and quotes `IDPrice`; marking it sets `SELECTED`, fills the
   aggregate `IDPrice × 1` and enables Identify; the press identifies the item, appends the
   identified name and description, and the redraw kills the row and zeroes the price.
5. The gold refusal — nothing identified, nothing appended, no gold moved.
