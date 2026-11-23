# Message-window HUD law (win12 / win3, CHU + GUI scripts)

The bottom message window (`GUIWxxx` win 12) and its action bar (win 3) are
authored CHU windows sized and repositioned by the ported GUI scripts. This
spec records the laws dug out of GemRB that govern their geometry, drawing,
scrollbar behaviour and background selection — the reason the AR0604 dialog
pane looked "broken" in the browser was a missing application of the display
resize law below, not the CHU/geometry code.

## Window placement and sizing (MessageWindow.py)

- `SetMWSize(size)` picks the authored frame for `WinSizes[size]`, repositions
  the window so its **bottom edge stays fixed** above the action bar, and
  re-clips the text area (`MessageWindow.py:133–174`). A new campaign opens
  SMALL; saved games restore the flag; `OnDialogueChange` expands to LARGE
  and the pre-dialogue size is restored afterwards
  (`MTARestoreSize`, `MessageWindow.py:231,237`).
- `GameState.ControlStatus` defaults to 0 (`Game.h:262`) — no dialog flag at
  boot, so the pane starts SMALL. `GUIWORLD.OnDialogueChange` sets
  `GS_DIALOG` (`GUIWORLD.py:52–53`); `MessageWindow.py:237` maps
  `(GSFlags & GS_DIALOG) != 0` to `GS_LARGEDIALOG` (6) and `SetMWSize` grows
  the window (BG2 demo: 1024×110 → 1024×237, text area 642×223). GS flag
  values: `SMALLDIALOG 0`, `MEDIUMDIALOG 2`, `LARGEDIALOG 6`, `DIALOGMASK 6`,
  `DIALOG 8` (`GUIDefines.py:175–181`).
- Autoresize is per-control and per-window with the upstream bit law
  (`View.h:47–54`, `View.cpp:567–635`): `ResizeTop 1<<0`,
  `ResizeBottom 1<<1`, `ResizeVertical 3`, `ResizeLeft 1<<3`,
  `ResizeRight 1<<4`, `ResizeHorizontal 0x18`, `ResizeAll 0x1B`. Children are
  **not** clamped to the parent — the authored flags alone keep the expand/
  contract buttons and scrollbar glued to the pane's right edge as it grows.

## CHU pack selection (GetWindowPack)

`GUICommon.GetWindowPack` resolves the GUI window name from the **video
driver dimensions** — in the browser that is the stage canvas's client size —
and probes CHU existence (`GUICommon.py:21–71`). EE ladder:
`h≥1500 && GUIW20 → GUIW20; h≥768 && w≥1920 && GUIW19 → GUIW19;
h≥768 && w>1200 && GUIW13 → GUIW13; else GUIW10`; classic games use
`GUIW08`/`GUIW`. The host passes `stage.clientWidth/Height` plus
`gameData.exists(name, IE_CHU_CLASS_ID)` as the probe seam, so a demo disc
lacking `GUIW13/19/20` lawfuly falls to `GUIW10`.

## Message-window background (MWinBG)

`MessageWindow.MWinBG(size, pack)` (`MessageWindow.py:85–122`) picks a MOS:

| size   | `GUIW*` base | non-`GUIW` base |
| ------ | ------------ | --------------- |
| small  | `guiwbtp2`   | `guwbtp2`       |
| medium | `guiwdmb`    | `guwdmb`        |
| large  | `guiwbtp3`   | `guwbtp3`       |

Suffix: `GUIW08 → "8"`, `GUIW10 → "0"`, EE → `"9"`. It probes with
`HasResource(bg, RES_MOS)` (**MOS**, not BAM); after two misses under the
requested pack it recurses to the `GUIW08` art (`IsBG2OrEE` fallback), and it
caches the _sprite height_ via `GetSprite(bg, -1, 0, 0, 1)["h"]` into
`WinSizes[size]` when that size was authored 0 (`MessageWindow.py:120–121`).
`GetSprite` first tries the BAM path — `GetFactoryResourceAs<AnimationFactory>
(resref, IE_BAM_CLASS_ID)` then `AnimationFactory::GetFrame(frame, cycle)`
(`GUIScript.cpp:3519–3565`) — and falls back to `SpriteFromPy` for MOS/BMP;
with `size` requested it returns `{w, h}` only.

**BG2-demo data gap (not an engine bug):** the demo lacks the `GUIW10` MW
backgrounds `guwbtp20`, `guwbtp30`, `guiwdmb0` (verified live via
`gameData.exists`), so on a `GUIW10`-sized pane GemRB itself resolves the
large background to the 800-px `GUWBTP38` art and leaves a transparent right
gutter inside the 1024-px window. The browser's candidate list
`[base+suffix, base+"8", base]` reproduces that outcome. Reference shots of a
full 1024-px stone frame come from a full BG2EE install, which ships the
`GUIW10` art.

## Drawing and clipping

- `View::Draw` clips to the view frame, draws `DrawBackground` + `DrawSelf`,
  then **always** draws subviews (`View.cpp:187`). `DrawBackground` blits the
  solid color and then the `background` sprite at its authored position
  (`View.cpp:204–237`) — there is no window-level `Draw` override that pads
  art beyond its width (gutter stays transparent, as above).
- **Display resize law (the AR0604 bug):** `Video::BlitSprite` intersects the
  destination with `screenClip` (`clippedDrawingRect`, `Video.cpp:54–69`) and
  draws nothing when the result is empty. `SetScreenClip(null)` resets the
  clip to the full `screenSize` (`Video.cpp:148–158`). Upstream the video
  screen _is_ the whole window viewport and GUI resizes follow the viewport
  resize (`Interface.cpp:1094` `ResizeSDLViewport`). Our per-pane host seam
  makes each pane canvas its own `Video` display, so **whenever
  `SetMWSize` grows the pane canvas the host must call `video.resize(w, h)`
  on that pane's video** or the clip keeps the pre-growth height and every
  blit below it (expand/contract buttons, bottom frame row, lower text rows)
  is silently dropped. Regression-pinned in
  `packages/platform-web/test/canvas-video.test.js`
  ("resize() follows a grown display and reopens the full screen clip").
- `ScrollView` wraps its content in a `ContentView`; `addSubviewInFrontOfView`
  on the scroll view delegates to the content view, so controls live under
  `contentView`, not directly in the window's `subViews` — expected, not a
  bug.

## Scrollbar law (ScrollView.cpp)

- `ToggleScrollbar`: a hidden scrollbar keeps `IsVisible()=false` **and**
  frame width 0 (`ScrollView.cpp:154–172`) — a live `w:0` scrollbar is the
  correct hidden state, never overlap.
- `UpdateScrollbars`: show iff content height exceeds the content region
  height and the view accepts events (`ScrollView.cpp:180–201`).
- `SetVScroll`: a cloned scrollbar is repositioned to
  `x = frame.w - w, y = 0, h = frame.h` with `ResizeRight|ResizeTop|ResizeBottom`;
  the authored CHU scrollbar is **not** repositioned
  (`ScrollView.cpp:111–147`).
- `GetContentRegion` shrinks the content area by the visible scrollbar's
  width/height (`ScrollView.cpp:232–258`).
- `ScrollBar::DrawSelf` paints trough/knob from its BAMs (`ScrollBar.cpp:114+`).

## Text area

- Dialogue options are numbered `"{n}. - "` (`TextArea.cpp:44`); option/text
  colors come from `SetColor` per `TA_COLOR_*` type
  (`TextArea.cpp:391–397`, `GUICommon.py` `COLOR_TYPE`). The browser projects
  the engine's styled spans into DOM (glyph law: DOM text, canvas chrome).

## Host seams (platform)

- SV dimensions = host stage client size (GetWindowPack input).
- `getBackgroundSprite` = `cache.peekMosSprite`, `getAnimationFactory` =
  `cache.peekBamFactory` (MWinBG MOS probe + GetSprite BAM path).
- Pane canvas = per-pane `Video` display; the host's `video.resize()` on
  canvas growth is our seam for `ResizeSDLViewport` (see display resize law).
