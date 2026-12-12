# GUISTORE heal pane — verification slice (r1918)

Written 2026-12-07 at **r1918** (branch `truthfulness-sweep`). Scope: the temple cure pane —
`InitStoreHealWindow` / `UpdateStoreHealWindow` / `GetRealCurePrice` / `BuyHeal` /
`InfoHealWindow` (`GUIScripts/GUISTORE.py:704–800,1734–1746,1838–1904`) plus the shared
`ItemButtonCount` law (`:44–48`) that every store pane reads. This is the first slice of §7.2
item 8's store remainder and the first time any of `GUIScripts/GUISTORE.js` (1,860 lines, **no
verification marker at all** before this round) was read against the oracle.

Method: branch-by-branch read of the Python against the port, then a pin for every law, then the
fixes. The live checks were not run — the pane is driven headlessly through its exported binder
(`bindStoreHealWindow`), which is the same entry the GUIScript facade uses.

## Rows

| Id   | Severity | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Oracle                                                     | Status / pin                                                 |
| ---- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| ST-1 | P2       | The cure list's description was the **SPL's own** `SpellDesc`. Upstream's `GetStoreCure` fills `Description` with `GetSpellDesc` = `speldesc.2da`'s `DESCRIPTION` column — a different string, and a different source (the cure modal, `:1849–1850`, _does_ use the SPL desc, so the two windows disagree on purpose).                                                                                                                                                                                   | `GUISTORE.py:783–785`, `GUIScript.cpp:7800–7807,7839–7840` | `fixed r1918` — `spellDescRef()`; `r1918-store-heal.test.js` |
| ST-2 | P3       | The purchase sound chain dropped its middle arm. Upstream is `storespl.SOUND` (not loaded on IWD2 at all, `:206–209`) → PST `speldesc.SOUND_EFFECT` → the spell's `Completion`. The port loaded `storespl` for every game and fell straight through to `CompletionSound`.                                                                                                                                                                                                                                | `GUISTORE.py:1894–1901`, `:206–209`                        | `fixed r1918` — the three arms, incl. the IWD2 skip          |
| ST-3 | P2       | `ItemButtonCount` is `IsIWD2 () or IsAnyEE ()` → 6 rows, else 4. Five store panes tested `svc.isEE` alone, so **IWD2 lost two rows** in the shopping, identify, steal, heal and rumour windows (and the rumour pane's `+1`).                                                                                                                                                                                                                                                                             | `GUISTORE.py:44–48`                                        | `fixed r1918` — one `itemButtonCount(svc)`, five call sites  |
| ST-4 | P2       | `GetRealCurePrice` fell back to the STO price when `raisdead.2da` was missing **without a log** (rule 12). Upstream dereferences the table unconditionally, i.e. it is a hard failure there; the port keeps the graceful price but must say so.                                                                                                                                                                                                                                                          | `GUISTORE.py:1734–1741`                                    | `fixed r1918` — WARNING naming the price and the cure        |
| ST-5 | P3       | `PositionStoreWinRelativeTo` is missing the IWD2 `win.SetFlags (WF_ALPHA_CHANNEL, OP_OR)` half of its branch (`:152`); the frame maths is right. Untestable without the module-level `storeWindow`, so it is left for the store-placement round rather than half-fixed here.                                                                                                                                                                                                                             | `GUISTORE.py:146–162`                                      | `open`                                                       |
| ST-6 | —        | Two deliberate port corrections, now recorded: (a) Heal is gated on the same dead/non-living test that shades the row, where upstream enables it for any selected row and `BuyHeal` never re-checks — a scroll can put a shaded cure under `Index` and the PC pays for a spell that cannot apply; (b) the scrollbar range is `CuresCount - ItemButtonCount`, where upstream hardcodes `- 4` and therefore offers blank pages on the 6-row windows. Both are behaviour the harness proves; both are kept. | `GUISTORE.py:787–793,740–743,1872–1904`                    | `recorded` (kept; see decisions r1918)                       |

## What is now pinned

`packages/engine/test/r1918-store-heal.test.js`, 8 tests over a real `WindowManager` window, real
`Table` fixtures (`raisdead`, `speldesc`, `storespl`) and a store/session seam:

1. `ItemButtonCount` per family — `bg2` 4, `bg2ee`/`bgee`/`pstee`/`iwd2` 6, witnessed through the
   scrollbar's range (`CuresCount - rows`) and the fifth row's caption.
2. The list description is `speldesc`'s DESCRIPTION, not the SPL's `SpellDesc`.
3. Without `speldesc.2da` the description is INVALID (empty) — and the row tokens still carry the
   last drawn cure (ITEMNAME/ITEMCOST are set per row, as upstream does).
4. `GetRealCurePrice`: `sppr504` → `raisdead` VALUE by `CLASSLEVELSUM`, `sppr712` → 150 % of it,
   everything else the STO price; a dead PC is what makes those rows pressable at all.
5. The missing-`raisdead` fallback logs.
6. The dead/non-living shading, both directions, plus the IWD1/PST exemption, plus the Heal gate.
7. `BuyHeal`: the gold refusal casts and spends nothing; a paid purchase deducts, casts from the
   **store owner** for the non-living spell and from the PC otherwise, and plays the storespl sound.
8. The sound chain: IWD2 → the spell's `Completion`, PST → `speldesc.SOUND_EFFECT`.

## Deferred (recorded, not silently dropped)

- ST-5 above (IWD2 alpha flag on the store bar).
- The PST strref table (`strrefs` re-declared at `GUISTORE.py:88–91`: window ids, 45374/8836/…),
  which the port still hardcodes to the BG2 values; it belongs to the PST:EE milestone with the
  rest of that game's store pack.
- The remaining GUISTORE panes (shopping redraw, steal, identify, donate, rumour, rent) — the next
  store slices.
