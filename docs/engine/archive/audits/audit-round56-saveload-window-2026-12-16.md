# Audit — the save and load windows (GUISAVE / GUILOAD) and what they show (round 56 lane)

Read-only audit of `GUISAVE.py` / `GUILOAD.py` and their PST/IWD2 variants against
`GUISAVE.js` / `GUILOAD.js`, driven on the real BG2:EE and PST:EE installs through the port's own
exports. Lane artefacts (probes, logs, `oracle.mjs`, `harness.mjs`) live in
`grb-tmp/round56/saveload-window/`.

Earlier rounds' save/load work is treated as recorded: round 39's field audit
([`audit-round39-saveload-field-completeness-2026-12-16.md`](audit-round39-saveload-field-completeness-2026-12-16.md))
and round 42's portrait fix. §7 says which of their items this lane re-measured.

## Totals

| probe                                                  | surface                                                                                                                | points   | matched  | mismatched |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | -------- | -------- | ---------- |
| P1 `p2-slotmodel`                                      | slot discovery: naming, ids, order, dates, game time, chapter                                                          | 37       | 37       | 0          |
| P2 `p3-savegrid`                                       | GUISAVE list page: 4 rows, states, name/date/preview/portrait cells, 0/1/4/9 saves, scrolled, deleted under the cursor | 320      | 320      | 0          |
| P3 `p4-loadgrid`                                       | GUILOAD list page: 4 rows, `LoadIdx`, enable law, delete, quick-load slot, empty list                                  | 338      | 338      | 0          |
| P4 `p5-confirm`                                        | save name field: default text, maxLength, overwrite confirm, already-exists refusal, empty name, escape                | 34       | 34       | 0          |
| P5 `p6-savewrite`                                      | what a save writes vs what the window shows                                                                            | 27       | 27       | 0          |
| P6 `p7-pst`                                            | PST:EE variants                                                                                                        | 431      | 428      | 3          |
| P8 `p9-maxparty`                                       | `MaxPartySize = 4` portrait stride on the real CHU                                                                     | 11       | 7        | 4          |
| **real-data total**                                    |                                                                                                                        | **1198** | **1191** | **7**      |
| P7 `p8-iwd2` (synthetic window; no IWD2 install ships) | the IWD2 arms of both windows                                                                                          | 471      | 471      | 0          |

Arithmetic: 37+320+338+34+27+431+11 = 1198; 37+320+338+34+27+428+7 = 1191; 1191+7 = 1198 ✓. The seven
mismatches are SVLW56-1 (3, PST) and SVLW56-2 (4, `MaxPartySize = 4`); every other real-data probe is
clean. The 471 synthetic points are reported apart: they measure the module's law over an authored-id
stub, not a shipped CHU.

The window was driven through the **port's real exports** on real data: `bootEngine` over the
install, the real `GUISAVE`/`GUILOAD` CHUs from `chitin.key`, the real `dialog.tlk`, the real
`savegame.2da` from `unhardcoded/<game>/`, and real slot folders written to the scratch game root the
way `SaveGameIterator::CreateSavePath` builds them (`{:09d}-{name}`, `BALDUR.gam`, `BALDUR.bmp`,
`PORTRTn.bmp`). Portraits/previews were compared by the BMP header width read from disk, never by the
port's importer. The oracle side is a transcription in which every function carries its
`File.cpp:NNNN` / `File.py:NNNN`; no port code is imported there.

## Findings

### SVLW56-1 (P2) — every PST:EE save-row click threw a `TypeError`, so the save page never opened

- **Port:** `GUIScripts/pst/GUISAVE.js:404` — `edit?.focus()`.
- **Oracle:** `pst/GUISAVE.py:244` — `Edit.Focus()`, i.e. `View_Focus`
  (`GUIScript.cpp:2352–2364`) → `Window::SetFocused`.
- **Divergence:** a _control_ has no `focus()` in this port (only `Window.focus()`,
  `Window.js:432`); the `?.` on `edit` cannot save it because `edit` exists and its `focus` is
  `undefined`, so the call throws.
- **Measured** (`p7-pst.log:39–41`): `MISMATCH 1 save: clicking a save row raises nothing:
oracle=0 port=1` — and the same for the 4-save and 9-save scenarios. `openSaveDetailWindow` never
  returns a window, so the name field never appears.
- **Reach:** PST:EE only, on every attempt to save from the PST save screen. The existing pin
  (`r2034-pst-guisave.test.js:120,146`) passes because its stub defines `focus()` on the control, so
  it never proved the seam.
- **Fix:** `if (edit) win.setFocused(edit)`.

### SVLW56-2 (P3) — the save page's portrait stride read a GAM global, not the `MaxPartySize` variable

- **Port:** `GUIScripts/GUISAVE.js:134` —
  `Math.min(6, Number(getGameVar?.("MaxPartySize") ?? 6) || 6)`.
- **Oracle:** `GUISAVE.py:76–79` — `for j in range(min(6, MAX_PARTY_SIZE))` over
  `ctrl_offset[2] + i*min(6, MAX_PARTY_SIZE) + j`, where `MAX_PARTY_SIZE` is
  `GemRB.GetVar ("MaxPartySize")` (`GameCheck.py:13`, published at `Interface.cpp:316`) — the **GUI
  dictionary**.
- **Divergence:** `getGameVar` reads the GAM variable store, which answers `0` for `MaxPartySize`,
  and `Number(0) || 6` then pins the stride at six whatever the configured party size.
  `GUILOAD.js:57,302` is correct, so the two windows disagree with each other as well as with the
  oracle.
- **Measured** (`p9-maxparty.log`, a boot with `MaxPartySize: 4`):
  ```
  filled: 40,41,42,43,44,45
  dictionary MaxPartySize: 4  getGameVar: 0
  MISMATCH portrait cells filled by row 0: oracle="[40,41,42,43]" port="[40,41,42,43,44,45]"
  ```
  4 of 11 points. With a cap of 4 the window draws six portraits per row and row 1's portraits land
  on row 0's cells 44/45.
- **Reach:** not at the shipped default (6); reachable with any configuration where `MaxPartySize` is
  1–5 or 7–10 (the config clamp is 1–10). Same shape, unmeasured, at `pst/GUILOAD.js:65` and
  `iwd2/GUILOAD.js:65`, where the stride is a module constant.
- **Fix:** one helper — `portraitsPerRow(svc)` = `min(6, maxPartySize(svc))` — read from the GUI
  dictionary by all four windows.

### SVLW56-3 (P5) — `QuitAfterSave` was consumed on any close, so Cancel did not quit to Start

- **Port:** `GUISAVE.js:264–269` cleared `QuitAfterSave` in the `Closed` handler and quit only after a
  successful save.
- **Oracle:** `GUISAVE.py:308–317` — `CloseSaveWindow` closes, then
  `if GemRB.GetVar ("QuitAfterSave"): QuitGame(); SetNextScript ("Start")`; the flag is cleared only by
  `GUIOPT.py:446–447`'s plain save. `ConfirmedSaveGame` (`:185–193`) closes the window **before** it
  writes, so upstream quits and then saves, and a Cancel quits too.
- **Measured:** code-level only — the quit-to-Start transition ends the process (§6). The mechanics
  page stated the port's rule as the law.
- **Fix:** quit from the `Closed` handler when the flag is set (the port already closes before
  `onSave`, so the order matches), and keep the "did not save" warning for the failure case.

### SVLW56-4 (P5) — `savVersion` was declared for IWD2 and never used

- **Port:** `GUISAVE.js:39,46,60` declare `savVersion` (IWD2 = 22, `versions.h:15`); the write path
  called `svc.saveGame(slot, name, preview)` and nothing read it.
- **Oracle:** `GUISAVE.py:186` → `GemRB_SaveGame` (`GUIScript.cpp:4349–4351`):
  `if (Version > 0) game->version = static_cast<GAMVersion>(Version);` — the guard is upstream's, so a
  zero `sav_version` (BG2/BG2:EE/PST) leaves the game's own version alone.
- **Measured:** the dead field is visible in the tree; the consequence (a GAM header version) is not
  measurable — no IWD2 installation ships.
- **Fix:** `if (layout.savVersion > 0 && svc.game) svc.game.version = layout.savVersion;` before the
  write, mirroring the guard.

### SVLW56-5 (P5) — an empty save directory logged an `ERROR` line upstream never prints

- **Port:** `core/SaveGameIterator.js:233–238` logged `ERROR`.
- **Oracle:** `VFS.cpp` / `VFS.h:179` — an empty directory is simply "not valid": `if (!dir) return
false`, silent. The port takes the same early return, so the slot list is identical.
- **Measured:** every boot before the first fixture write printed the line once per rescan; the list
  matched the oracle's (empty, all rows disabled).
- **Reach:** every player — a fresh install and the state after deleting the last save.
- **Fix:** `DEBUG`, reworded ("the save game directory is empty"), which keeps rule 12's "say why"
  without calling a normal state an error.

## Verified clean, measured

- **The slot model — 37/37.** Folder naming `{:09d}-{name}` and the id inside it; the first named save
  on a fresh root is `000000007-<name>` (the C++ loop's first probe is the base path,
  `SaveGameIterator.cpp:556,683`); `Quick-Save`/`Auto-Save`/`Final-Save` and the ToB rows from
  `unhardcoded/bg2ee/savegame.2da` and its `qsave` bit; newest-first mtime sort; `FormatDate` value by
  value; `ParseGameDate` day/hour arithmetic with singular/plural and the "and" joiner, and the zero
  case.
- **The GUISAVE grid — 320/320.** Four rows; Save enabled for `ActPos <= len(Games)` (the row after
  the last save stays pressable and creates a new save), Delete only for `ActPos < len(Games)`; the
  trailing row shows `Empty` (15304) with an empty date and rows past it `""`; preview and six portrait
  cells carry the BMP widths from disk; the window opens at `max(0, len-4+1)` (0/1/4/9 saves → top
  0/0/1/6); a slot removed under the cursor re-binds `TopIndex` one up over the shrunk range
  (`GUISAVE.py:276–278`).
- **The GUILOAD grid — 338/338.** Four rows, no `Empty` row; `LoadIdx` and the row `value` agree;
  Delete/DeleteConfirm delete the slot at `TopIndex + btn.Value` and re-bind the scrollbar; Cancel
  closes without deleting; the quick-load slot resolves through `savegame.2da`'s `qsave` row (1, 4
  under ToB) and `Auto-Save` to 0; zero saves → empty, all rows disabled.
- **The save name field — 34/34.** Default text is the slot's `GetName()` for an existing slot, empty
  for a new one; the shipped `TextEdit` carries `maxLength 100` and the port takes the limit from the
  CHU; the confirm dialog's strings (15306/15588/13727); `slotNameRefusal` rejects exactly what
  `SaveGameIterator.cpp` rejects; empty names are refused; Escape closes the detail window.
- **What a save writes — 27/27.** With the video driver `copyPortrait(true)` yields a sprite, so
  `PORTRT0.bmp` **is** written at the member's own width (54); the folder holds exactly
  `{BALDUR.bmp, BALDUR.gam, BALDUR.sav, PORTRT0.bmp}` and no `worldmap.wmp`; with no preview the window
  shows none and `BALDUR.bmp` is written 0-byte, upstream's own arm (`SaveGameIterator.cpp:444–447`);
  two quicksaves age correctly through the real keymap path.
- **PST:EE variants — 428/431** (the three mismatches are SVLW56-1): the PST control table, string
  refs, 4 rows, the `Empty` row, the delete prompt and the Save enable law all matched.
- **IWD2 arms — 471/471** over a synthetic window: five rows, the save page's portrait block at 25 vs
  the dialog's 40, ids 55/60/23/22/3/7/8, `TopIndex = max(0, len-5+1)`/`max(0, len-5)`, 21×21 cells,
  the `mpsave` token.

## Round-39 / round-42 items, re-measured

- Round 39's F4 ("saved slots carry no `PORTRTn.bmp`") is **disproven: the fix holds** — with the
  video driver the slot carries `PORTRT0.bmp` at the member's own width.
- Round 39's "no preview → 0-byte `BALDUR.bmp`" holds and matches `SaveGameIterator.cpp:444–447`.
- Round 42's `SVL-2` (r2104) stride law **held on the load side only** → SVLW56-2.
- Round 42's `SVL-3` size half is measured (21×21); its origin half was read, not pixel-measured.
- Round 39's F1/F2/F3 are save-_content_ matters outside this surface.

## Could not measure

No IWD2 installation ships (the 471 points are a synthetic-window measurement); no game-authored save
exists (`<install>/save` is empty), so every fixture is probe-written; no GemRB binary, so the oracle
side is a transcription; the quit-to-Start transition ends the process (SVLW56-3's behaviour half is a
code comparison); keystroke-by-keystroke typing into the name field (the truncation was read from the
CHU and `TextEdit.js`); rendered pixels (modal shadow, tinting, focus rings, CAPS buttons) — the lane
drives the control tree, not the raster; and the `BALDUR.gam`/`BALDUR.sav` field law, which was round
39's subject.

## Fixes landed (round 56)

SVLW56-1…5 are all fixed in the following commit, pinned by
`packages/engine/test/r2149-round56-saveload-window.test.js`: the PST focus seam, `portraitsPerRow`
on all four windows, `QuitAfterSave` honoured on every close, `savVersion` threaded with upstream's
`> 0` guard, and the empty-directory line at `DEBUG`. The laws are recorded on
[`persistence/save-files.md`](../../mechanics/persistence/save-files.md).
