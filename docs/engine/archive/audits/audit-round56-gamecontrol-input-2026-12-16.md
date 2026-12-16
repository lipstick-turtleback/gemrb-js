# Audit — the game control's mouse law: routing, selection, drag boxes, modes (round 56 lane)

Read-only audit of `core/GameControl.cpp` and its input path against `core/GameControl.js`, driven
through the port's real `EventMgr`/`WindowManager` on the BG2:EE install. Lane artefacts live in
`grb-tmp/round56/gamecontrol-input/` (`p01`–`p06`, `oracle.mjs`, `lib.mjs` and their logs).

Two earlier lanes already covered the adjacent surfaces and are treated as recorded: the tooltip and
cursor lane (`grb-tmp/round32/tooltip-cursor/`) and the keyboard lane
(`grb-tmp/round32/keys-input/`, whose finding `KEY30-3` — the key-repeat counter — is this lane's
sibling).

## Totals

| probe     | surface                                                                                                                                               | points  | matched | mismatched |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------- | ---------- |
| p01       | event routing: `NextEventWindow`, modal, disabled, tracking, hover                                                                                    | 40      | 40      | 0          |
| p02       | the click law: `OnMouseUp`/`OnMouseDown`/`PerformSelectedAction` over 20 scenarios + formation placement                                              | 207     | 207     | 0          |
| p03       | drag-select: the box, its `WillDraw` set, every per-stat filter including `STATE_SLEEP`                                                               | 35      | 35      | 0          |
| p04       | the digit keys (`0`, `-`, `=`, `7`, `8`, `9`) for party sizes 1–6, `InitFormation`, ESC and right-release cancels, target-mode cursors 18/12/20/16/40 | 122     | 122     | 0          |
| p05       | the double-click timer (`<= 250 ms`, 5 px), `Cursor()`/`IsDisabledCursor()`, `repeats == 2` end to end                                                | 38      | 36      | 2          |
| p06       | portrait clicks (`SelectActor(n, 2)`) plus CTRL/SHIFT/ALT on both buttons, no-selection and dead-member states                                        | 28      | 28      | 0          |
| **total** |                                                                                                                                                       | **470** | **468** | **2**      |

Arithmetic: 40+207+35+122+38+28 = 470; 40+207+35+122+36+28 = 468; 468+2 = 470 ✓. The two mismatches
are one finding (GCI56-1), and they are the only ones in the lane.

## Finding

### GCI56-1 (P4) — the mouse double-click counter is not an `unsigned char`, so `repeats` never wraps

- **Port:** `core/GUI/EventMgr.js:504` — `this.mouseRepeatCount++` (field at `:235`).
- **Oracle:** `core/GUI/EventMgr.cpp:252` — `static unsigned char repeatCount = 0;`, incremented at
  `:265` and stored into `se.repeats` at `:276`.
- **Divergence:** the port's counter grows without bound, so the 256th press inside `DCDelay` at the
  same point yields `e.repeats = 256` where upstream stores `0` (and 257 vs 1).
- **Measured** (p05, block B): `got "256" want "0"`, `got "257" want "1"`; the first 255 presses
  agree. `repeats == 2` — the value every click consumer tests — is identical on both sides for any
  reachable input.
- **Reach:** none from shipped content — 256 presses inside 250 ms at one pixel is not producible, and
  even then both sides fail `repeats == 2`, so no click law changes. Recorded because it is the
  untouched twin of `KEY30-3` (`r2122`), which fixed exactly this in the keyboard branch.
- **Fix:** the same store the keyboard branch uses — `this.mouseRepeatCount = (this.mouseRepeatCount + 1) & 0xff`.

## Verified clean, measured rather than assumed

The routing chain (`NextEventWindow`, modal/disabled/tracking/hover, 40 points); the full
`OnMouseUp`/`OnMouseDown`/`PerformSelectedAction` trace over 20 live scenarios plus per-member
formation placement (207); the drag box and its `WillDraw` set with every per-stat filter including
`STATE_SLEEP` (35); the party-selection digit keys for party sizes 1–6, `InitFormation`, the ESC and
right-release cancels and the five target-mode cursor indices (122); the double-click window's
`<= 250 ms` and 5-px boundaries, `Cursor()`/`IsDisabledCursor()` and `repeats == 2` end to end (36 of
38 — the two misses are GCI56-1); the portrait click's `SelectActor(n, 2)` and the CTRL/SHIFT/ALT
behaviour on both buttons, including the no-selection and dead-member states (28).

## Could not measure

The real HUD `PORTWIN` sprite install (the alias is created by the GUI script, not by the CHU); the
host's DOM-to-`event.mod` bridge; a live container window; real area transitions; the PST and float-menu
arms. No GemRB binary exists on this machine, so the oracle side is a transcription with a
`File.cpp:NNNN` cite per function.

## Fix landed (round 56)

`EventMgr.js`'s mouse branch masks the counter with `& 0xff`, the keyboard branch's own store, pinned
by `packages/engine/test/r2149-round56-saveload-window.test.js` ("the mouse double-click counter is an
unsigned char"): 257 presses 1 ms apart at one point yield `1, 2, 3, … 255, 0, 1`.
