# Phase 5 (§8) verification — the named GUI-seam gaps and the stand-ins (r1925)

Scope: `remaining-parts-plan.md` §8 items 2 and 3 as written at r1772. The point of this
round is to check each _named_ gap against the oracle before porting anything: a stale gap
list sends later rounds to re-do finished work, which is exactly what §2.1's definition of
done is supposed to prevent. Every verdict below is a grep/read against
`_blobs_/gemrb-master/gemrb/` and the port, cited in place.

## 1. Item 2 — "known gaps from the notes"

| Named gap                                                   | Oracle                                                                                                                                                                                                                      | Port                                                                                                                                      | Verdict                                                                                                     |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `TextArea.h` `SetFont(newFont, which)`                      | `TextArea.h:134`; body `TextArea.cpp:408–417` — `which` picks the caps font (`finit`) vs the text font (`ftext`) and then resets the parser's two font/colour pairs                                                         | `TextArea.js:388–392` `setFont(newFont, which = 0)`; `resetMarkupAttributes()` right after                                                | faithful                                                                                                    |
| `TextArea.h` `ClearText`                                    | `TextArea.h:139`; `TextArea.cpp:729–750`                                                                                                                                                                                    | `TextArea.js:340–376`                                                                                                                     | faithful                                                                                                    |
| `TextArea.h` `MarkDialogStart`                              | `TextArea.h:166` (+ `ClearDialogStart` inline `dialogScrollTarget = -1`)                                                                                                                                                    | `TextArea.js:378–382`, `:383`                                                                                                             | faithful                                                                                                    |
| `TextArea.h` `TextHeight`                                   | private helper, `TextArea.h:209`                                                                                                                                                                                            | `TextArea.js:517–522`                                                                                                                     | faithful (returns the options' height when the selector is up)                                              |
| `TextArea.h` `InsertText`                                   | **commented out** at `TextArea.h:144` — no definition anywhere                                                                                                                                                              | absent                                                                                                                                    | **stale gap** (dead declaration upstream; nothing to port)                                                  |
| `TextArea.h` `SetSelectable(bool)`                          | declared `TextArea.h:160`, but **no definition and no caller** in the whole oracle (`grep -rn "SetSelectable" gemrb/` → the declaration only)                                                                               | absent                                                                                                                                    | **stale gap** (dead declaration; a port would invent behaviour)                                             |
| `SelectOption` pair type                                    | `TextArea.h:21 using SelectOption = std::pair<int, String>`; options installed by `SetSelectOptions` (`TextArea.cpp:687–714`), read back by `QueryText` (`:623–635`)                                                        | `TextArea.js:640–681` `setSelectOptions(opts, numbered)` over `{value, text}`; `queryText()` `:315–322`                                   | faithful                                                                                                    |
| `GUIScriptInterface` `ControlScriptingRef.ScriptingClass()` | Python-proxy class id, only meaningful for the C++ Python binding                                                                                                                                                           | deliberately absent, **documented** at `GUIScriptInterface.js:19,35,46`                                                                   | deviation, already recorded                                                                                 |
| `GUIScriptInterface` `GetScriptGroupFromObject`             | **does not exist** in the oracle (`grep -rn "GetScriptGroupFromObject" gemrb/` → nothing; `ScriptGroup` appears nowhere)                                                                                                    | absent                                                                                                                                    | **stale gap**                                                                                               |
| `GUIFactory` `DestroyWindow` path                           | **does not exist** in the oracle — the only `DestroyWindow` is `SDL_DestroyWindow` (`SDL20Video.cpp:85`)                                                                                                                    | absent                                                                                                                                    | **stale gap**                                                                                               |
| `EventMgr` view-side controller consumption                 | `View.h:150–152` (`OnControllerAxis`/`OnControllerButtonDown`/`Up`), `View.cpp:793–801` (`ControllerButtonDown/Up` → `HandleEvent1`); `EventMgr.cpp:76–148` (button/axis → mouse/key mapping), `:498–520` (event factories) | `View.js:293–300` (`controllerAxis`/`controllerButtonDown`/`Up` with the superview chain); `EventMgr.js:48–100,142–190,345–352`           | faithful                                                                                                    |
| `EventMgr` controller state                                 | `EventMgr.cpp:54,170–173` `ControllerButtonState`                                                                                                                                                                           | `EventMgr.js:126,142–143`                                                                                                                 | faithful                                                                                                    |
| `Control.h` `QueryText` default                             | inline `return String()` (`Control.h:157`)                                                                                                                                                                                  | `Control.js:293–295`                                                                                                                      | faithful                                                                                                    |
| `Font` / `Font.h` declarations                              | `Font.h:149–196` — `FindGlyph`, `CreateGlyphIndex`, `CreateGlyphForCharSprite`, `CreateAliasForChar`, `GetGlyph`, `GetKerningOffset`, `StringSize`, `StringSizeWidth`, `RenderText`, `RenderLine`, `Print`                  | `Font.js:308,315,336,344,355,366,373,395,557,497,662` (glyph atlas per page, `ensureSheets`/`draw` over the video seam at `:227,234,255`) | faithful — the r1762 atlas change is reflected: sheets are drawn through the video seam, not a host surface |

So **§8 item 2 is closed**: four of the thirteen named gaps were stale (three did not exist
upstream at all, one was a dead declaration), one is an already-documented deviation, and
the rest are ported and were only assumed missing.

## 2. Item 3 — the stand-ins

Rule 13's order (port → make visible → delete) is already complete for the two names the
AGENTS.md gives:

- **Native `title=` tooltip on CHU buttons**: no host code assigns `title` to an
  engine-drawn control. The remaining `.title` writes in `apps/game` are host chrome and
  host state only — `main.js:348` (status bar's truncated text), `:1565` (save button),
  `:2493` (the imported-copy button), `:335`/`harness/shader.js:74` (shader option values)
  and `log-console.js:224` (log entry text). The engine's tooltip is
  `WindowManager::DrawTooltip` over `Tooltip`/`TooltipBackground`, drawn through the video
  seam.
- **Host DOM cursor**: `main.js:1762–1767` states the engine draws the cursor
  (`WindowManager::DrawMouse` → `DrawCursor`) and the host only hides the native pointer
  (`style.css:589 cursor: none` on the game canvas); there is no host-side cursor painter
  left.

## 3. Item 4 — the exit criterion needed one word

`grep -r "title=" apps/game` cannot be the criterion: `apps/game` legitimately titles its
own chrome (Open/Save/Zoom/Shader…). The criterion is now "**no `title=` (or other host
hint) on a control the engine draws**", which is what the grep above establishes. The rest
of §8's exit criteria (every GUI file meets §2.1, the CHU windows/tooltips/cursor go out
only through the video seam) stay as written.

## 4. The three "genuinely thin" files are not thin either

Item 1's reading rules left three files as real signal — `GUIAnimation` (12.9 %),
`GUIFactory` (26.9 %) and `TextContainer`'s layout family (35.3 %). Measured by size, all
three port files are **larger** than their upstream `.cpp`:

| file                          | port LOC | oracle LOC |
| ----------------------------- | -------- | ---------- |
| `core/GUI/GUIAnimation.js`    | 212      | 84         |
| `core/GUI/GUIFactory.js`      | 70       | 25         |
| `TextSystem/TextContainer.js` | 1109     | 1010       |

`GUIFactory` is a one-function record (the census's own table says `fns 1`), and
`GUIAnimation`'s 10 functions are all present with bodies. The low percentages are the same
resolution artefact as `D-1`: a JS class body measured against a different upstream class,
or a delegation, not a thin port. So §8 item 1 needs no follow-up slices on those names
either — what remains in §8 is genuinely item 3's standing rule (re-check `apps/game` when
it gains a control) and the per-file §2.1 checks that the rest of the port runs.

## 5. What this changes

Nothing in the engine: the round is a verification pass, and its product is the corrected
plan + a `verified-clean` record so no later round re-ports a method that does not exist,
and so no round chases a census row that a line count refutes.

## 6. Addendum (r1930) — the seven "unresolved" rows were documented folds

The §8 table above carried an `unresolved` column with 1–2 rows on five GUI files. A fresh
`npm run port:depth -- --all --seams` (output `grb-tmp/port-depth-1930/`) names them, and
each one is a body the port keeps **inside** another function, not a missing port:

| upstream                                              | where the port keeps it                                                                                                                                                                                           | verdict |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `WindowManager.cpp:351–358` `ScreenPosFromEvent`      | the controller-mask branch of `nextEventWindows` — controller events hit-test at `mousePos()`, others at `event.pos` (`WindowManager.js:267–277`)                                                                 | fold    |
| `Window.cpp:361–386` `DispatchMouseMotion`            | inline in `Window.dispatchEvent`'s MouseMove arm: leave/enter, drag radius + buttonState, drag-op start, `hoverView` last (`Window.js:677–701`)                                                                   | fold    |
| `Window.cpp:388–401` `DispatchMouseDown`              | inline in the MouseDown arm: Focus (GEM_MB_ACTION outside `IgnoreEvents`), TrySetFocus, MouseDown, `trackingView`/`dragOrigin` (`Window.js:651–667`)                                                              | fold    |
| `View.cpp:20–28` `View::DragOp::DragOp`               | the `DragOp` class — constructor fields plus the `~DragOp` law in `dispose()` (`View.js:70–81`)                                                                                                                   | fold    |
| `TextArea.cpp:102–105` `SpanSelector::KeyEvent`       | the event monitor `SpanSelector.setup` registers — reads `event.character`, then `onKeyPress` (`TextArea.js:126–137`)                                                                                             | fold    |
| `TextContainer.cpp:421–432,434–441` `EraseContent` ×2 | `eraseContentAt` / `eraseContentRange` — parent cleared, layout row dropped, layoutPoint reset, `ContentRemoved`, then the splice; the range form walks with the shrinking end index (`TextContainer.js:491–508`) | fold    |

All seven are registered in `scripts/port-resolve.mjs` `FOLDED`, so the seam set is now
**0 unresolved across all 45 measured files**. Two cite fixes came out of the same pass:
`TextContainer.js:490,501` cited `:401–412`/`:414–421`, which is `RemoveContent`'s span — the
`EraseContent` bodies are at `:421–432`/`:434–441`.

That closes §8 item 1's residual column: the low seam percentages are resolution artefacts
(§4) or delegation, and no seam file hides an upstream function any more. The gate now says
so: `port-depth --check` measures seam records too and fails on an unresolved row there
(their depth stays informational — a thin seam body may be a delegation, but a _missing_
one is a missing port, and rules 13/14 call windowing/layout/font/cursor code engine work).

## 7. First per-file read (r1931) — `core/GUI/View.cpp`

§8 item 4 asks for the per-file §2.1 reads. They start where the census ranks highest:
`View.cpp` (79 functions, 35 flagged, the base class every control inherits). This round read
the six rows the census flags as STUB or SHALLOW — the ones that could be a thin body rather
than a resolution artefact — against the oracle:

| row                                     | verdict                                                                                                                                                                                                                                                                                      |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IsDisabledCursor` (`View.cpp:145–151`) | **gap, fixed.** The port returned `false` unconditionally with a note saying the port "has no DebugMode switch" — stale: `Debug.js` carries the `DebugModes` word and `inDebugMode`. Under `DebugMode::VIEWS` upstream answers `IsDisabled()`, and `WindowManager.js:516` consumes the hint. |
| `RemoveSubview` (`View.cpp:431–456`)    | **gap, fixed.** Upstream refuses a view whose `superView` is not this view _before_ scanning the list; the port went straight to `indexOf`, so a stale pointer could unlink a child. The refusal and the (upstream-assert-only) list mismatch are now logged (rule 12).                      |
| `SetFrameSize` (`View.cpp:621–632`)     | artefact — a delegation to `setFrame`, which does the whole law: `max(0, …)` clamp, `oldSize == s` early return, `ResizeSubviews(oldSize)` then `SizeChanged(oldSize)`. Pinned rather than changed.                                                                                          |
| `Draw` (`View.cpp:237–308`)             | artefact — the port's `draw` carries the same steps **and** the `DebugMode::VIEWS` overlay (`#drawViewDebugOverlay`, added r1680 after it was found missing). The lower LOC is the C++ overlay's `fmt::format`/font plumbing.                                                                |
| `DrawBackground` (`View.cpp:204–235`)   | documented deviation — the port always clips with the drawing frame; upstream has an `rgn` overload for partial repaints. The `BlitFlags::NONE` choice is commented at the blit.                                                                                                             |
| `ContainsView` (`View.cpp:534–553`)     | artefact — recursive both ways, `null` refused. Pinned.                                                                                                                                                                                                                                      |

Pinned by `packages/engine/test/r1931-view-gui-rows.test.js` (6 tests): the VIEWS arm and its
restore, the window-forwarded hint, the cross-parent and stale-pointer refusals, the unlink +
`RemovedFromView` + ancestor `SubviewRemoved` walk, the `SetFrameSize` clamp/order, and
`ContainsView`.

Honest scope: this read cleared the six flagged rows. The other 73 rows of `View.cpp` are
unflagged by both measures but **not** branch-level read, so the ledger record
(`partial` / `portPercent: null`) stays as it is — the census flags rank reading, they never
close a file (§2.1).
