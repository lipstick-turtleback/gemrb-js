# GUI control draw laws — Button, ScrollBar, GUIAnimation

Behavioral law for the engine-drawn CHU controls that paint themselves via
`Video` (the r1018 slice of the pivot; see
[gui-draw-chain.md](gui-draw-chain.md) for the `View::Draw` chain they plug
into). Ported r1018; pinned by `packages/engine/test/gui-button-draw.test.js`.

## GUIAnimation (GUIAnimation.cpp:14–95, .h:26–158)

- **`Next(time)`**: if `HasEnded() === false`, `current = GenerateNext(time)`;
  return `current`. Once ended, the animation is frozen — the class never
  advances again (`GUIAnimation.h:36–41`).
- **`isPlaying()` = `!hasEnded()`** (.h:38).
- **`ColorCycle`** (cpp:14–33): step table `[6,4,2,0,2,4,6,8]`;
  `advanceTime(t)` sets `step = steps[(t >>> speed) & 7]` — **`>>>` because the
  upstream shift is on unsigned `tick_t`** (matters for the negative
  `time - timeOffset` argument ColorAnimation passes). `Blend(c1, c2)` mixes
  `(c1.ch * step + c2.ch * (8 - step)) >> 3` per RGB and keeps **`a = c1.a`**
  — not a constant, not the average. Upstream advances the global instance once
  per frame in `Interface::UpdateAnimations` (Interface.cpp:1061); the shared
  engine loop owns that wiring.
- **`PointAnimation`** (cpp:36–57): `endtime = begintime + duration`; the ctor
  calls `Next(begintime)`. `GenerateNext` interpolates
  `p.x = trunc(deltax * (t − begintime) / deltaT)` and returns `begin + p`
  while `t < endtime`, else returns `end` — so `HasEnded` (current equals end)
  converges.
- **`ColorAnimation`** (cpp:59–69): the **no-arg instance is the ended default**
  (begin=end=current=black-transparent) — that is why Button may tint with it
  unconditionally: zero alpha is the no-op. The parameterized ctor copies both
  colors, forces `begin.a = end.a = 0xff`, sets a 7-bit-speed cycle and seeds
  `timeOffset = (now >>> 7) & 7`. `GenerateNext(t)` runs
  `cycle.advanceTime(t − timeOffset)` then **`blend(end, begin)` — reversed**:
  at full step 8 the blend returns `end`, which is what `HasEnded` compares
  against. `repeat` makes `HasEnded` false forever (infinite pulsing).
- **`SpriteAnimation`** (cpp:72–95): wraps a BAM `Animation` (null → assert);
  `HasEnded` follows `anim.endReached`; `GenerateNext` keeps the previous
  frame when `nextFrame()` yields null; `isActive()` delegates. Its `flags`
  (blend mode) and current frame feed `Button::DrawSelf`'s animation block.
- **`globalColorCycle`** — one process-wide cycle at speed 7; also consumed by
  GameControl/Selectable pulses (Button.cpp:234, GameControl.cpp:319/401,
  Selectable.cpp:45).

## Button::DrawSelf (Button.cpp:107–240)

In order (`bf` = blit flags for the base image):

1. Disabled: if `core->HasFeature(GREY_DISABLED_CONTROLS)` → `bf |= GREY`,
   else `sepiaPic = true` (cpp:113–121). The port injects the feature through
   `window.manager.services.hasFeature`.
2. Base image unless `NO_IMAGE`: state→image map — PRESSED and FAKEDISABLED-
   pressed variants; SELECTED→Selected, DISABLED/FAKEDISABLED→Disabled, else
   Unpressed. `SHADE_BASE` adds `HALFTRANS`. Blit at `(drawFrame.x, drawFrame.y)`.
3. `state === PRESSED` → `drawFrame.x/y += pushOffset` (authored 2,2) — every
   later stage (label, borders, picture) sinks with it.
4. `PICTURE` + single `picture`: center **on drawFrame**:
   `picPos = (drawFrame.w/2 − picture.Frame.w/2 + drawFrame.x, …h…)` (trunc).
   - `HORIZONTAL`: `picPos += picture.Frame` origin; `overlayHeight =
trunc(frame.h * (1 − clipping))` clamped; `buttonHeight = picture.Frame.h −
overlayHeight`; if `overlayHeight > 0` tint the **full** picture via
     `BlitGameSprite(picture, picPos, COLOR_MOD, overlayAnim.current)`; then
     blit only the bottom `buttonHeight` rows via a **clip rect** at
     `picPos` **without** adding `Frame.origin` (cpp:150–190 asymmetry — the
     vertical path below does add it).
   - vertical: `r.w = trunc(picture.Frame.w * clipping)`; `sepiaPic` → `bf |=
SEPIA`; blit at `(picture.Frame.x + r.x, picture.Frame.y + r.y)` clipped
     to `r`.
5. BAM `animation` (from `SetAnimation`): center **on `this.frame`** (not
   drawFrame): `xOffs = trunc(frame.w/2 − animPicture.Frame.w/2)`;
   `r = (drawFrame.x + xOffs, drawFrame.y + yOffs, trunc(animPicture.Frame.w *
clipping), animPicture.Frame.h)`; blend flag `ONE_MINUS_DST` when the
   animation requests black blending, else `BLENDED`; `CENTER_PICTURES` adds
   the frame's own offsets. A null current frame is a logged error (rule 12),
   not a crash.
6. `pictureList` (only when `PICTURE` and non-empty): `CENTER_PICTURES` →
   `(frame.w/2, frame.h/2)` offsets; `BG1_PAPERDOLL` → `(0,0)`; default centers
   on the **first** picture; `HORIZONTAL` stacks with `HALFTRANS`, else NONE;
   each blit at `drawFrame + offset + picture.Frame` origin.
7. `DrawLabel(video, drawFrame)` — before the borders (label under the frame).
8. Borders 0..2 unless `NO_IMAGE`: skip `!enabled`; rect =
   `(drawFrame.x + rect.x, drawFrame.y + rect.y, rect.w, rect.h)`.
   `pulseBorder && !border.filled` → color =
   `globalColorCycle.blend(ColorWhite, border.color)` (cpp:234 — **white is
   c1**), BLENDED; plain fill otherwise.

`WillDraw` (cpp:85–93): an ended `animation` is converted to a static
`picture` (its last frame) + `PerformAction(ACTION_ENDED)`.
`DidDraw` (cpp:77–83): advance `overlayAnim` (if playing) and `animation` with
the game clock — the port reads `services.getMilliseconds()`.
`IsAnimated` (cpp:338–349): animation active, overlay playing, or pulsating —
drives the redraw loop. `IsOpaque` (cpp:350–367): fully opaque picture
(`hasTransparency() === false`) with an image, or an opaque current animation
frame.

## Button::DrawLabel (Button.cpp:243–312)

- No text → return. Missing font → log once and return (port addition, rule 12;
  upstream asserts).
- Alignment: horizontal LEFT → LEFT, else RIGHT → RIGHT, else CENTER; vertical
  TOP → TOP, else BOTTOM → BOTTOM, else MIDDLE.
- Region copy of `drawFrame`. Anchor branches, upstream **asymmetry**:
  - `PICTURE | ANCHOR` both set: if the LEFT bit is set in **flags** (not
    align): `r.x += anchor.x; r.w -= anchor.x`; else if align is RIGHT: `r.w -=
anchor.x`. Vertically: align TOP → `r.y += anchor.y; r.h -= anchor.y`, else
    align BOTTOM → `r.h -= anchor.y`.
  - `ANCHOR` only: x/y += anchor, w/h −= anchor.
- Else: `font->stringSize` into metrics; **single line && any alignment flag
  set** → `r.expandAllSides(−5)` (shrinks inward by 5 px on each side).
- Disabled text dims: `c.ch = trunc(c.ch * 0.66)` per channel on uint8
  (truncation is the law). Print with `PrintColors(textColor, textBGColor)`.

## ScrollBar::DrawSelf (ScrollBar.cpp:114–157)

- Up button: frame `UP_PRESS` ? UpPressed : UpUnpressed at `(drawFrame.x,
drawFrame.y)`.
- `maxy = drawFrame.y + drawFrame.h − DownUnpressed.h`; `stepy = Trough.h`;
  `domy = frame.h − DownUnpressed.h` (upstream unsigned int — the JS port keeps
  it signed deliberately, it only ever goes negative on absurd geometry).
- Only when `maxy > upMy + doMy` (enough room):
  - trough tiling from `drawFrame.y + upMy` up to `maxy` stepping `stepy`; x =
    `Frame.x + ((frame.w − Trough.w − 1)/2 + drawFrame.x)` — note upstream
    mixes **frame.w** with drawFrame.x; blit each tile clipped to the shared
    rect `(drawFrame.x, drawFrame.y + upMy, drawFrame.w, domy − upMy)`. A
    nonzero `stepy` without a trough sprite logs and breaks (rule 12).
  - slider: x offset `trunc((frame.w − slider.w − 1)/2)`, y =
    `upMy + AxisPosFromValue()`; blit at `slider.Frame.origin + p` with
    **no clip rect** (upstream passes NULL).
- Down button: `DOWN_PRESS` ? DownPressed : DownUnpressed at
  `(drawFrame.x, maxy)`.
- `AxisPosFromValue` = `round((SliderPxRange() / (max − min)) * value)`,
  0 when `max <= min`; `SliderPxRange` = `max(0, frame.h − up.h − down.h −
thumb.h)`. `ScrollTo` always offsets **y** ("FIXME: horizontal broken",
  cpp:166) and `ScrollDelta` adds `thumb.h` when scrolling down.

## DI seams (no globals, rule 11)

| GemRB global                               | JS seam                                                                                      |
| ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `core->HasFeature(GREY_DISABLED_CONTROLS)` | `window.manager.services.hasFeature` (Button.cpp:100)                                        |
| `GetGame()->GetGameTime()` draw clock      | `window.manager.services.getMilliseconds` (Button DidDraw)                                   |
| `gamedata->GetTextFont()` label fallback   | host-injected `services.getButtonFont` via `CHUImporter.GetButton` (CHUImporter.cpp:250,278) |
| `core->GetGUIFPS()` cycle advance          | host frame loop → `globalColorCycle.advanceTime` (Interface.cpp:1061)                        |

## Window anchors — `Window::SetPosition` (Window.cpp:262–280)

`WindowPosition` (Window.h:38–44 = `WINDOW_*`, GUIDefines.py:155–160):
`Top 1, Bottom 2, Vmid 3, Left 4, Right 8, Hmid 12`. Law:

1. Start from `Region(Point(), frame.size)` — CHU-authored x/y are ignored;
   `WindowManager::LoadWindow` (cpp:87) always calls `SetPosition(pos)` after
   loading.
2. `(pos & Hmid) == Hmid` → `x = screen.w/2 − w/2` (**pair checked first**;
   4|8==12 so Left|Right lands here); else `pos & Right` → `x = screen.w − w`.
3. `(pos & Vmid) == Vmid` → `y = screen.h/2 − h/2`; else `pos & Bottom` →
   `y = screen.h − h`. Halves are integer (`Math.trunc`).
4. `screen` is the manager's `screen` Region (WindowManager.h:141
   `ScreenSize()`), seeded at ctor (cpp:53) and re-synced from the live video
   size at every `drawWindows` top.

Host HUD anchors: OptionsWin `Left|Vmid` (MessageWindow.py:52/54), PortraitWin
`Right|Vmid` (PortraitWindow.py:255). Event-space counterpart: dispatch `pos`
is screen-absolute; `Window::DispatchEvent`/`hitTest` convert once
(Window.cpp:515).
