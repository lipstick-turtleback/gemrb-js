# GUISTORE rumour/drinks pane audit — r1923 (2026-12-07)

Slice: `InitStoreRumourWindow` / `UpdateStoreRumourWindow` / `GulpDrink`
(`GUISTORE.py:806–886`, `:1906–1930`) against
`packages/engine/src/GUIScripts/GUISTORE.js` (`bindStoreRumourWindow`).

This pane had **no** test file before this round; the audit therefore also had to
establish the authored geometry it depends on.

## 1. The authored window (measured, not assumed)

`GUISTORE.CHU` window 8 (the `rumour` id, `GUISTORE.py:74`) dumped through the port's
own `CHUImporter` from the shipped BG2:EE installation
(`grb-tmp/rumour-chu.mjs`, one guarded run):

| control           | type      | geometry | note                                                          |
| ----------------- | --------- | -------- | ------------------------------------------------------------- |
| 0–6               | Button    | 300×45   | seven drink rows (`ItemButtonCount` 6 + 1, `:851–854`)        |
| 143               | Button    | 0×0      | unused placeholder                                            |
| **7**             | ScrollBar | 16×392   | `GUISCRCW` — the **drink list's** scrollbar                   |
| 0x1000000e–f      | Label     | —        | pane captions                                                 |
| **12**            | Button    | 127×93   | `GUICTRL` — the tavern-quality image                          |
| **13**            | TextArea  | 297×296  | `GulpDrink`'s text area (`:1909`)                             |
| 14                | ScrollBar | 16×296   | the text area's scrollbar                                     |
| **11**            | TextArea  | 155×93   | the pane's caption area on BG2 (`:825–829`)                   |
| 0x10000005–9      | Label     | —        | the five classic price labels, deleted on BG2/EE (`:820–823`) |
| 0x10000010        | Label     | —        | window title area                                             |
| **0x10000011/12** | Label     | —        | `STOTITLE` / `STOGOLD` (`:817`)                               |

So `control 5` — the id upstream's scroll-bar block asks for (`:833`) — is the
sixth drink row on BG2:EE, while the authored scrollbar sits immediately after the
rows (control 7 = `ItemButtonCount + 1`).

## 2. Findings

| Id   | Severity | Port location                           | Oracle                                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                               | Status             |
| ---- | -------- | --------------------------------------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| RS-1 | P3       | tavern-quality image                    | `GUISTORE.py:826–831`                  | `TVRNQUL%d` is loaded on **BG1 and BG2/EE only**; the port loaded it for every game, so IWD2/PST asked for a BAM they do not ship (a silent `Button_SetSprites` failure each time the pane opened). Now gated, with the missing-control case logged.                                                                                                                                                                  | `fixed r1923`      |
| RS-2 | P2       | the five classic price labels           | `GUISTORE.py:820–823`                  | Upstream **deletes** 0x10000005–9 unless IWD2/BG1 fills them; the port hid them for _every_ game — and `GUIClasses.deleteControl` has existed since the identify round, so the old "no DeleteControl binding to port" comment was stale. BG1 lost the price column it is supposed to show.                                                                                                                            | `fixed r1923`      |
| RS-3 | P2       | drink-list scrollbar id + range         | `GUISTORE.py:833–844`                  | Upstream arms control **5** with a `StoreDrinkCount - 5` range. On BG2:EE control 5 is a drink row and the authored scrollbar is control 7 (table above), so the port keeps the authored control and a range matching the visible rows. **Documented deviation** (not a bug fix to be reverted): the upstream line is a classic-CHU leftover.                                                                         | deviation (see §3) |
| RS-4 | P2       | `SetFlags(IE_GUI_TEXTAREA_AUTOSCROLL)`  | `GUISTORE.py:489–490, 1806, 1910`      | Python's `SetFlags` defaults to `BitOp::SET` (`GUIScript.cpp:2290–2310`), i.e. it **replaces** the TextArea flag word. The port or-ed `AutoScroll` in at all three GUISTORE sites (identify, donate, rumour), so a text area that carried other flags kept them. All three now SET.                                                                                                                                   | `fixed r1923`      |
| RS-5 | P2       | row drawing + PST aliases               | `GUISTORE.py:806–817`, `:851–885`      | Five family branches were flattened into the BG2 shape: PST's `STOTITLE`/`STOGOLD` remap (0x1000000a/0x1000000b) and `DeleteControl(16)`; the "rumors" caption going to control **13** on IWD2/PST rather than 11; the IWD2 row offset **40** plus its extra row; IWD2's per-row price labels (0x10000000+29+i) and plain drink name; BG1's own name/price pair (labels 0x10000005+i). Each is now ported and pinned. | `fixed r1923`      |
| RS-6 | P4       | `Console.js:99`, `MessageWindow.js:162` | `Console.py:29`, `MessageWindow.py:32` | The same `SetFlags` SET-vs-OR law appears in two other modules that still or the flag in. Both are init-time calls on a text area taken from the CHU, so the effect depends on the authored flag word; recorded and **not** changed in this slice.                                                                                                                                                                    | `open`             |

## 3. Deviations kept

**RS-3** — the drink list's scrollbar. The port reads control `ItemButtonCount + 1`
(the authored scrollbar on every pack that authors the rows in order) instead of
upstream's hardcoded 5, and gives it `DrinksCount - rows` positions instead of
`DrinksCount - 5`. Reason: on BG2:EE upstream's control 5 is a _drink row_; binding
the variable range to it leaves the authored scrollbar dead (the pane cannot scroll)
and adds a stray variable binding to a button. This is the classic-CHU id surviving
into the EE CHU, so the port follows the CHU, not the id. Recorded in
`decisions.md` (2026-12-07).

## 4. Verified faithful (no change)

- rows = `ItemButtonCount + 1` (`:851–854`) and the scrollbar un-hidden because it is
  "falsely linked to a TextArea" (`:833–835`);
- `GulpDrink`'s order: `SetFlags(AUTOSCROLL)` → intoxication gate on the **base** stat
  with `> 80` and the 10832 refusal (`:1910–1916`) → price check → pay → `+Strength`
  → `GetRumour(Strength, Store['TavernRumour'])` → `DS_DRUNK` → redraw
  (`:1918–1931`); the refusal path spends nothing;
- `UpdateStoreCommon`'s title/gold write (`:969–988`) through the one `storeTitleText`
  helper (IWD2 raw, everything else upper case);
- the empty row clears its text and disables itself (`:876–885`).

## 5. Pins

`packages/engine/test/r1923-store-rumour.test.js` — 11 tests: the seven-row layout and
the authored scrollbar range, the deleted price labels, the quality-BAM family gate,
IWD2's offset-40 rows and price labels, BG1's kept price column, PST's alias remap +
control-16 deletion + control-13 caption, the intoxication refusal, the purchase,
the unaffordable refusal, the SET flag word and the empty-row disable.

Guard: `npm run mem:guard -- --limit 4G --label r1923 -- node --test …`.

## 6. Still open in GUISTORE

Rent pane (`InitStoreRentWindow`/`UpdateStoreRentWindow`/`RentConfirm`,
`GUISTORE.py:890–960`, `:1933–1960`), the placement branch **ST-5** (IWD2
`WF_ALPHA_CHANNEL` in `positionStoreWinRelativeTo`), **ST-20** (`Button::SetSprites` /
the IWD row sprites) and **RS-6** above.
