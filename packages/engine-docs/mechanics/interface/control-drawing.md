# GUI control draw laws — Button, ScrollBar, GUIAnimation

[Executable tests](../../test/interface/control-drawing.test.js) · [Picture clipping](../../test/interface/control-drawing.clipping.test.js) · [Button art through the real video seam](../../test/interface/control-drawing.btnpic.test.js) · [Stock BG2:EE options windows](../../test/interface/control-drawing.bg2ee.test.js) · [The control census](../../test/interface/control-drawing.census.test.js) · [The minimap draw](../../test/interface/control-drawing.minimap.test.js) · [Window drawing](window-drawing.md) · [Fonts](fonts.md)

Behavioral law for the engine-drawn CHU controls that paint themselves via
`Video` (the r1018 slice of the pivot; see
[window-drawing.md](window-drawing.md) for the `View::Draw` chain they plug
into). Ported r1018; pinned by `packages/engine/test/gui-button-draw.test.js`.

## The control census — twelve constants, seven CHU arms, nine self-drawing classes

Three lists get confused with each other, and the page only ever treated part of one:

- The engine names **twelve** `ControlType` constants (`core/GUI/Control.h:13–24`, mirrored
  name-for-name in `core/GUI/Control.js`). Eleven are real; `IE_GUI_INVALID` (255) is the
  not-a-control value.
- The CHU importer builds **seven** of them — `CHUImporter.cpp:439–462`: `IE_GUI_BUTTON`,
  `IE_GUI_PROGRESSBAR`, `IE_GUI_SLIDER`, `IE_GUI_EDIT`, `IE_GUI_TEXTAREA`, `IE_GUI_LABEL`,
  `IE_GUI_SCROLLBAR`. Anything else in a CHU reaches the `default:` arm and is reported as
  `Log(ERROR, "CHUImporter", "Control Not Supported")` (`:461`); `IE_GUI_WORLDMAP` (8),
  `IE_GUI_MAP` (9), `IE_GUI_CONSOLE` (10) and `IE_GUI_VIEW` (254) are never authored in a CHU,
  they are created in code (the world map window, the minimap window, the console, the
  scrollbar proxies). The port's importer keeps the same seven arms in the same order
  (`packages/engine/src/plugins/CHUImporter/CHUImporter.js:133–226`, the type table at
  `:57–65`, `IE_GUI_EDIT` spelled `CHU_CONTROL.TEXTEDIT`).
- **Nine** classes override `DrawSelf`: Button, Label, Progressbar, ScrollBar, Slider, TextArea,
  MapControl, WorldMapControl and GameControl. `TextEdit` has none at all — its text is a
  `TextContainer` subview (`TextEdit.cpp:16–33`) — and `Console` is a `TextEdit` subclass
  (`Console.h:32`), so it has none either.

| `ControlType`        | value | CHU arm | class             | `DrawSelf`                   | law on                                                            |
| -------------------- | ----: | :-----: | ----------------- | ---------------------------- | ----------------------------------------------------------------- |
| `IE_GUI_BUTTON`      |     0 |   yes   | `Button`          | `Button.cpp:107–241`         | this page                                                         |
| `IE_GUI_PROGRESSBAR` |     1 |   yes   | `Progressbar`     | `Progressbar.cpp:33–65`      | this page                                                         |
| `IE_GUI_SLIDER`      |     2 |   yes   | `Slider`          | `Slider.cpp:22–36`           | this page                                                         |
| `IE_GUI_EDIT`        |     3 |   yes   | `TextEdit`        | none                         | this page                                                         |
| `IE_GUI_TEXTAREA`    |     5 |   yes   | `TextArea`        | `TextArea.cpp:253–258`       | [window drawing](window-drawing.md#textarea--scrollview)          |
| `IE_GUI_LABEL`       |     6 |   yes   | `Label`           | `Label.cpp:25–33`            | this page                                                         |
| `IE_GUI_SCROLLBAR`   |     7 |   yes   | `ScrollBar`       | `ScrollBar.cpp:114–157`      | this page                                                         |
| `IE_GUI_WORLDMAP`    |     8 |   no    | `WorldMapControl` | `WorldMapControl.cpp:69–162` | [world map](../world/worldmap.md)                                 |
| `IE_GUI_MAP`         |     9 |   no    | `MapControl`      | `MapControl.cpp:139–197`     | this page, below                                                  |
| `IE_GUI_CONSOLE`     |    10 |   no    | `Console`         | none (`TextEdit` subclass)   | [TextEdit](#the-other-controls-label-progressbar-slider-textedit) |
| `IE_GUI_VIEW`        |   254 |   no    | `ScrollView`      | none                         | [window drawing](window-drawing.md)                               |
| `IE_GUI_INVALID`     |   255 |   no    | —                 | —                            | —                                                                 |

All three lists are compared with the port's in
[the census test](../../test/interface/control-drawing.census.test.js), which also draws
the minimap below through a recording video seam: a dropped importer arm, a changed
`ControlType` value or a lost `drawSelf` fails there rather than in a screenshot.

## GUIAnimation (core/GUI/GUIAnimation.cpp:9–82, GUIAnimation.h:17–123)

- **`Next(time)`**: if `HasEnded() === false`, `current = GenerateNext(time)`;
  return `current`. Once ended, the animation is frozen — the class never
  advances again (`GUIAnimation.h:37–43`).
- **`isPlaying()` = `!hasEnded()`** — upstream's `explicit operator bool`
  (`.h:32–35`), which JS cannot overload, so the port names it `isPlaying`.
- **`ColorCycle`** (cpp:9–27): step table `[6,4,2,0,2,4,6,8]`;
  `advanceTime(t)` sets `step = steps[(t >> speed) & 7]` on `tick_t`, which is
  `unsigned long` (`includes/globals.h:160`) — 64-bit on the LP64 hosts, 32-bit on
  Win64. The port divides as a full 64-bit unsigned (r1680; the old 32-bit `>>>`
  was a false claim about `GetMilliseconds()`), and the width is invisible in the
  step either way: `& 7` keeps bits 7–9 and 2³² shifted by 7 is a multiple of 8,
  so a 32-bit wrap cannot change them. The same arithmetic reproduces C++'s
  unsigned wrap for the negative `time − timeOffset` argument ColorAnimation
  passes (`GUIAnimation.cpp:50–54`).
  `Blend(c1, c2)` mixes
  `(c1.ch * step + c2.ch * (8 - step)) >> 3` per RGB and keeps **`a = c1.a`**
  — not a constant, not the average. Upstream advances the global instance once
  per frame in `Interface::UpdateAnimations` (Interface.cpp:1062); the shared
  engine loop owns that wiring.
- **`PointAnimation`** (cpp:29–48): `endtime = begintime + duration`; the ctor
  calls `Next(begintime)`. `GenerateNext` interpolates
  `p.x = trunc(deltax * (t − begintime) / deltaT)` and returns `begin + p`
  while `t < endtime`, else returns `end` — so `HasEnded` (current equals end)
  converges.
- **`ColorAnimation`** (cpp:50–59): the **no-arg instance is the ended default**
  (begin=end=current=black-transparent) — that is why Button may tint with it
  unconditionally: zero alpha is the no-op. The parameterized ctor copies both
  colors, forces `begin.a = end.a = 0xff`, sets a 7-speed cycle (`cycle(7)`, GUIAnimation.h:109)
  and seeds `timeOffset = (floor(now / 128)) & 7` — again over the full clock in
  the port's 64-bit arithmetic, never a uint32 truncation (`tick_t time = GetMilliseconds()` at
  GUIAnimation.h:115, the `>> 7` seed at `:116`). `GenerateNext(t)` runs
  `cycle.advanceTime(t − timeOffset)` then **`blend(end, begin)` — reversed**:
  at full step 8 the blend returns `end`, which is what `HasEnded` compares
  against. `repeat` makes `HasEnded` false forever (infinite pulsing).
- **`SpriteAnimation`** (cpp:61–82): wraps a BAM `Animation` (null → assert);
  `HasEnded` follows `anim.endReached`; `GenerateNext` keeps the previous
  frame when `nextFrame()` yields null; `isActive()` delegates. Its `flags`
  (blend mode) and current frame feed `Button::DrawSelf`'s animation block.
- **`globalColorCycle`** — one process-wide cycle at speed 7; also consumed by
  GameControl/Selectable pulses (Button.cpp:234, GameControl.cpp:319/401,
  Selectable.cpp:45).

## Button::DrawSelf (Button.cpp:107–241)

In order (`bf` = blit flags for the base image):

1. Disabled: if `core->HasFeature(GREY_DISABLED_CONTROLS)` → `bf |= GREY`,
   else `sepiaPic = true` (cpp:112–118). The port injects the feature through
   `window.manager.services.hasFeature`.
2. Base image unless `NO_IMAGE`: state→image map — PRESSED and FAKEDISABLED-
   pressed variants; SELECTED→Selected, DISABLED/FAKEDISABLED→Disabled, else
   Unpressed. `SHADE_BASE` adds `HALFTRANS`. **Hotspot** at
   `(drawFrame.x, drawFrame.y)`: `Video::BlitSprite` subtracts the image's own
   `Frame.origin` before the copy (`Video.cpp:178–181`), so a sprite authored at
   (2,1) starts two pixels left and one up from the frame origin.
3. `state === PRESSED` → `drawFrame.x/y += pushOffset` (authored 2,2) — every
   later stage (label, borders, picture) sinks with it.
4. `PICTURE` + single `picture`: center **on drawFrame**:
   `picPos = (drawFrame.w/2 − picture.Frame.w/2 + drawFrame.x, …h…)` (trunc).
   - `HORIZONTAL`: `picPos += picture.Frame` origin; `overlayHeight =
trunc(picture.Frame.h * (1 − clipping))` clamped to `[0, picture.Frame.h]`
     (cpp:162–167 — the _picture's_ height, not the button's); `buttonHeight = picture.Frame.h −
overlayHeight`; if `overlayHeight > 0` tint the **full** picture via
     `BlitGameSprite(picture, picPos, COLOR_MOD, overlayAnim.current)`; then
     blit only the bottom `buttonHeight` rows via a **clip rect** at
     `picPos` **without** adding `Frame.origin` (cpp:158–181 asymmetry — the
     vertical path below does add it).

   - vertical: `r.w = trunc(picture.Frame.w * clipping)`; `sepiaPic` → `bf |=
SEPIA`; the blit argument is `(picture.Frame.x + r.x, picture.Frame.y + r.y)`
     clipped to `r`, which `BlitSprite` re-subtracts, landing the picture at `r`'s
     own origin.
     The clipping geometry is pinned in
     [the picture-clipping test](../../test/interface/control-drawing.clipping.test.js):
     a 40×20 picture with `Clipping = 0.25` on a 100×60 button shows `buttonHeight = 5`
     rows (not 0 — `overlayHeight` must use the _picture's_ 20 px, not the button's 60),
     the horizontal clip starts at `picPos` **without** `Frame.origin`, and the vertical
     path keeps the unshifted `picPos` as the clip while adding `Frame.origin` only to the
     blit position. The same file pins the disabled-button pair: no
     `GREY_DISABLED_CONTROLS` → `SEPIA` on the picture, feature on → the shared `bf`
     carries `GREY` and no sepia.
5. BAM `animation` (from `SetAnimation`): center **on `this.frame`** (not
   drawFrame): `xOffs = trunc(frame.w/2 − animPicture.Frame.w/2)`;
   `r = (drawFrame.x + xOffs, drawFrame.y + yOffs, trunc(animPicture.Frame.w *
clipping), animPicture.Frame.h)`; blend flag `ONE_MINUS_DST` when the
   animation requests black blending, else `BLENDED`; `CENTER_PICTURES` adds
   the frame's own offsets. A null current frame is a logged error (rule 12),
   not a crash.
6. `pictureList` (only when `PICTURE` and non-empty): `CENTER_PICTURES` →
   `(frame.w/2, frame.h/2)` offsets; `BG1_PAPERDOLL` → `(0,0)`; default centers
   on the **first** picture, folding that picture's `Frame.origin` into the
   shared `offset`; `HORIZONTAL` stacks with `HALFTRANS`, else NONE. Every blit
   passes the **same point**, `drawFrame.origin + offset` (cpp:200–222) — and that
   point is a **hotspot**, because `Video::BlitSprite` subtracts the sprite's own
   `Frame.origin` before the copy (`Video.cpp:178–181`). The consequence is the
   law BTNPIC-1 got wrong: the first picture's origin moves the whole group (it
   is inside `offset`), while a later picture's origin at (3,3) displaces **only
   that picture** three pixels up and left of the shared hotspot. `packages/engine/test/gui-button-draw.test.js`'s
   pictureList case pins the shared _blit argument_; the pixels are pinned by
   [the button-picture test](../../test/interface/control-drawing.btnpic.test.js),
   whose three-origin list separates the two readings. "The later pictures do not
   add their own `Frame.origin`" is true of the _argument_ and false of the
   placement.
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

### Pictures larger than their button (ICONHALF-1)

`Button::SetPicture` divides the picture width by the button width and rounds up to a whole number
(`Button.cpp:598–614`), so a picture one pixel too wide comes out at half size. That hit 382 of the 1,518 item icons of
BG2:EE in the 52-pixel slots of bags, shops and loot, and 326 in the action bar: a fist of 58x51 was drawn 29x25.

**Port deviation (rule 25).** The original scales by any ratio. In its screenshots icons 55, 58 and 62 pixels wide
all come out 49 wide in the 54-pixel action button, and icons of 28 to 32 stay as they are.

- `Video.spriteFit` shrinks a sprite until it fits, keeping its proportions. Each new pixel is the average of the area it
  covers, in linear light and weighted by opacity. The last result is kept with its sprite.
- `Button.setPicture` uses it to fit any picture to the button's width: portraits and save pictures too.
- `GUIScript.fitItemIcon` leaves an item icon the original's room, 5 pixels less than the button on both sides. The height
  counts as well, because 452 icons are taller than the slot. No screenshot shows the bags, so their slots take the margin
  measured in the action bar.

### Green edges on scaled icons

Upstream's scaler works on whole blocks of pixels. A keyed palette entry
keeps its RGB values when the iterator sets its alpha to zero
(`Pixels.cpp:170–184`). GemRB averages each channel independently
in the gamma conversion tables (`Video.cpp:217–268`). A block containing both
transparent green and visible artwork therefore produces a partly opaque
green edge. Item flags play no role.

On BG2:EE, `GUIW10` window 8, control 0 is 52 pixels wide. The ordinary
Battle Axe (`AX1H01`) uses a 56×44 `IAX1H01` frame with green at key 0.
Before the fix, scaling it to 28×22 gave pixel (22, 0) RGBA
(21, 225, 21, 135). Counting nonzero-alpha pixels whose green exceeds both
red and blue by more than 25 gave zero before scaling and 88 afterward.

**Port deviation (owner directive 2026-12-15, ICON-SCALE-1).** IESDP
`bam_v1.htm` (palette) specifies full transparency at index 0 and NearInfinity
`BamV1Decoder.java:810–821` clears the transparent entry. To honor the actual
color key without changing palette reads, `Video.spriteGetPixelSum` weights
linear RGB by each sample's alpha and divides by total alpha. A block with
zero coverage yields transparent black. The original gamma tables and output
alpha calculation stay intact. The same scaled frame now has zero green
pixels by that measure. Verified with six ordinary axes rendered through
the SDL driver in the stock loot window and covered by
`video-sprite-scale-down.test.js`.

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
  0 when `max <= min`; `SliderPxRange` = **`frame.h − thumb.h − down.h − up.h`
  with no clamp** (`ScrollBar.cpp:37–40`) — a bar shorter than its chrome has a
  _negative_ range, and `AxisPosFromValue` then parks the thumb at 0 because the
  constructor's range `(0, SliderPxRange())` fails the `max <= min` test. The
  only clamp is inside `ScrollTo` (`Clamp<double>(p.y, 0, pxRange)`, `:63–64`),
  which yields the _lower_ bound when `hi < lo`; a zero range is upstream's 0/0
  (NaN → `value_t`), so the port commits to `min` and logs it (r1680).
  `ScrollTo` always offsets **y** — the `// FIXME: horizontal broken` sits on
  `ScrollTo` itself (`:60`), and the two `// FIXME: doesn't respect
SLIDER_HORIZONTAL` comments are `:144` (draw) and `:162` (press) — and
  `ScrollDelta` adds `thumb.h` when scrolling down (`:53–56`).

## The other controls: Label, Progressbar, Slider, TextEdit

Everything a control paints reaches the driver through the seams above; these four
were verified in the same pass and are pinned by
[`control-drawing.test.js`](../../test/interface/control-drawing.test.js), which
records the video seam's blits rather than the canvas: the Progressbar
`Count = val * size.w / 100` product and its `Point()` knob loop, the Slider's
knob-only draw plus the `View::SetBackground` hand-off, the TextEdit's single-line
`TextContainer` margin, and `Button::DrawLabel`'s flag-vs-align asymmetry.

- **A label without a colour** — 51 labels of BG2:EE use the font `NORMAL` without the colour flag,
  the six ability names of the record sheet among them. That font has two layers, and without
  colours its black body shows with a white fringe. Port deviation (owner directive, LABEL-BG-1):
  an Enhanced Edition prints them in the light grey of `STONESML`, as the files mean the labels beside them to look.
- **Label::DrawSelf** (`Label.cpp:25–33`): nothing without a font or text; with
  `UseColor` it prints `PrintColors(textColor, bgColor)`, otherwise with `null`
  colors (the plain white pass). Both colours start as `Color()` = `{0,0,0,0}`
  (`Label.h:56`, `Font.h:83–86`), so a label recoloured with only a foreground prints
  over a transparent background (LBL64-1). A script colour dict reaches `SetColor`
  through `ColorFromPy` (`PythonConversions.cpp:16–39`), which makes a dict without
  `a` opaque (0xff), reads a missing channel as 0 and wraps out-of-range values as
  `unsigned char`. Ported scripts build such colours with `colorFromPy({r, g, b})`
  (`plugins/GUIScript/PythonConversions.js`), never a three-argument `Color`, whose
  alpha would be 0 (COL65-1). The ctor centres it
  (`CENTER|MIDDLE`, `Label.cpp:19–21`, plus `IgnoreEvents`) and `SetAlignment`
  (`:52–65`) derives the auto flags from the frame height against
  `font.LineHeight`: `frame.h <= LineHeight` (or no font) → `IE_FONT_SINGLE_LINE`;
  `frame.h < 2 × LineHeight` → `IE_FONT_NO_CALC`, the metric-skipping case the
  `Print` law above turns into "use `rgn.h`".
- **Progressbar::DrawSelf** (`Progressbar.cpp:33–65`): at `value == 100` with
  knobs and a backdrop it blits the backdrop at the draw-frame origin and stops.
  The linear (PST/IWD) bar computes `Count = value * BackGround2.Frame.size.w /
100` as an unsigned product, fills from `drawFrame.origin + KnobPos` clipped to
  `Count × size.h`, then blits the cap at `drawFrame.origin + CapPos` with
  `x += Count − cap.Frame.w` and **no clip**. The animated (BG2) bar computes
  `Count = value * KnobStepsCount / 100` and blits `PBarAnim.GetFrame(i)` for each
  step at `Point()` — the screen origin, not the control frame (upstream verbatim;
  the loading-screen bars are authored for it). A missing filling sprite or cap is
  logged and the pass returns (port addition, rule 12).
- **Slider::DrawSelf** (`Slider.cpp:22–36`): only the state's knob sprite —
  `Knob` or `GrabbedKnob`, chosen by `State` — at `drawFrame.origin + KnobPos`,
  then `x += Pos * KnobStep`, with no clip. `KnobStep` is a signed 16-bit field
  (`Slider.h:43,64`), and `SetImg(Background)` is _not_ drawn here: it forwards to
  `View::SetBackground` (`:93–109`), so the track is the view background blit.
- **TextEdit** has no `DrawSelf` at all (`TextEdit.cpp:16–33`). It owns one
  `TextContainer` subview (added in front) with `MIDDLE|LEFT|SINGLE_LINE` and
  white-on-black, and the CHU caret point becomes that container's margin
  (`SetMargin(top = p.y, right = p.x)`, mirrored to bottom/left). Its background
  MOS is another `View::SetBackground` hand-off (`:126–138`), so the chrome is
  the view's background blit and the text is the container's own draw.
  **Port deviation (rule 25; EDITMID-1):** `MIDDLE` has no effect on a container, so upstream's text stands at the
  top edge of the field. `centreLine` sets the top margin to half of what the line leaves free, when the font or
  the height changes. A field with a caret point of its own, or with room for three lines, keeps upstream's way.

- **The steps of a slider in BG2:EE** are spread over the painted bar. The files give the steps of older, narrower art: full volume
  stood at 57% of the bar, and the highest feedback level lay beyond its end. Port deviation (rule 25; SLIDERSPAN-1),
  `sliderStep` in `ChuMeasures.js`.
- **A click on a slider** moves the middle of the knob to the nearest step. Port deviation (rule 25; SLIDERNEAR-1): `Slider.cpp:75`
  adds the width of a step to an index and so never takes the step on the right.
- **The Sound page of BG2:EE** has the button "Character Sounds" below its sliders. The file puts it on the first line of the
  description (SOUNDPAGE-1, `sound` in [the profile of the game](../runtime/per-game-corrections.md)).

## MapControl::DrawSelf — the minimap (MapControl.cpp:139–197)

The minimap window's control is a `MapControl` (`IE_GUI_MAP`, created in code, never from a
CHU — see the census above). `WillDraw` (`:100–120`) refreshes the area and centres the small
map: `mosRgn = origin + (frame.w/2 − mos.w/2, frame.h/2 − mos.h/2)`, or the control's own
rectangle when the area has no `SmallMap`. `DrawSelf` then paints, in this order:

1. `DrawRect(rgn, ColorBlack, filled)` over the whole draw frame, then nothing more without an
   area (`:141–145`);
2. the `SmallMap` MOS at `mosRgn.origin` (`:147–149`);
3. `DrawFog(mosRgn)` unless `GameControl::DebugFlags & DEBUG_SHOW_FOG_UNEXPLORED`
   (`:151–152`). The fog law is `DrawFog` (`:45–68`): a mos cell maps to
   `trunc(px * map.w / mosRgn.w), trunc(py * map.h / mosRgn.h)` and an unexplored cell
   contributes one black point. The port accumulates those points into one `drawPoints` call
   instead of a `std::vector<BasePoint>` — a documented perf deviation, same pixels;
4. the game viewport as a `ColorGreen` outline, scaled into `mosRgn` and offset by its origin
   (`GetViewport`, `:122–136`);
5. one **6×4** ellipse per party member the map has, centred on
   `convertPointFromGame(actor.Pos)` — `ColorGreen` when `actor.Selected`, else
   `ColorGreenDark` — and the loop is `while (i--)` (`:157–168`), so the party is painted
   back to front;
6. when `GetValue() != NO_NOTES` (`:172–196`), one marker per visible note: a `GetFrame(0,
note.color)` BAM centred on the point (`pos − (Frame.w/2, Frame.h/2)`), else a **12×10**
   ellipse in the note's own colour. A note is skipped when its cell is unexplored, unless the
   game has `PST_STATE_FLAGS` and the note is player-authored (`:177–182`).

The party ellipse is the one a reader is most likely to get wrong: it is a `DrawEllipse`, not a
blit, so a BG2 minimap with no `MAPFLAGS` art still shows the party; and the order is reverse
because of `while (i--)`. Both, the two ellipse sizes and the whole call order, are pinned in
[the minimap test](../../test/interface/control-drawing.minimap.test.js) against a recording
video seam (a 100×80 frame, a 60×40 MOS at (30,40), two PCs and two notes).

## DI seams (no globals, rule 11)

| GemRB global                               | JS seam                                                                                                                                                                  |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `core->HasFeature(GREY_DISABLED_CONTROLS)` | `window.manager.services.hasFeature` (Button.cpp:113)                                                                                                                    |
| `GetGame()->GetGameTime()` draw clock      | `window.manager.services.getMilliseconds` (Button DidDraw)                                                                                                               |
| `gamedata->GetTextFont()` label fallback   | engine-injected `services.getButtonFont` (boot wires `Interface.getButtonFont`, `boot/gui-script-services.js:912`) via `CHUImporter.GetButton` (CHUImporter.cpp:250,278) |
| `core->GetGUIFPS()` cycle advance          | `Interface.update`'s game-state step → `globalColorCycle.advanceTime` (`Interface.js:5020` ≡ Interface.cpp:1062)                                                         |

## Window anchors — `Window::SetPosition` (Window.cpp:262–282)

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

HUD window anchors (GUIScript `SetWindowPos` rows, not host layout): OptionsWin
`Left|Vmid` (MessageWindow.py:52/54), PortraitWin `Right|Vmid`
(PortraitWindow.py:254). Event-space counterpart: dispatch `pos`
is screen-absolute; `Window::DispatchEvent`/`hitTest` convert once
(Window.cpp:518).

## Options-window laws the control wiring follows (r2102)

Three statements of `InitOptionsWindow`/`OpenQuitMsgWindow` are about the **window stack**, not a
control, and each was missing (found by the round-12 audit, all fixed):

- `Container.CloseContainerWindow()` is the **first** statement of `InitOptionsWindow`
  (`GUIScripts/GUIOPT.py:35`). Opening Options over a non-modal loot window closes the chest first;
  without it the chest stayed open, `MSGWIN`/`ACTWIN` stayed hidden and the close sound never played
  (**GUIOPT-1**). `GUIScripts/pst/GUIOPT.js` already had the call.
- `OpenQuitMsgWindow` returns early while the module-level `QuitMsgWindow` is set
  (`GUIOPT.py:483–484`). Without the guard, Options → _Quit Game_ followed by the AskAndExit hotkey
  stacked a second confirmation on the first (**GUIOPT-2**); `CloseQuitMsgWindow` clears the handle
  so the next request still opens (`:517–525`).
- `OptRadio`'s first argument is the press **action**, not a help strref: the three `BitsPerPixel`
  radios pass `DisplayHelpBPP` (which writes 17205 into `OPTHELP`) with `focusedText = 17205` and
  `defaultText = 18038` (`GUIOPT.py:153–155,180–182`; `GUIOPTControls.py:51,64`). Passing only the
  texts left a chosen depth showing the generic page help (**GUIOPT-3**).

## Gameplay Options controls — GUIOPT window 8

The ids below are the _script's_ contract — upstream hard-codes them in the shared
`GUIOPT.py:292–329` — while the strrefs resolve per game. Measured on the retail BG2:EE
`lang/en_US/dialog.tlk` through the port's `TLKImporter.getStringSync` (wave 11): 17143
"tooltip delay", 18017 "This slider controls the delay before a tooltip appears over …", 18042
"This panel controls various user-interface features …". Another game resolves different text for
the same ids; do not read a BG2:EE string into a BG1 or IWD pack.

`OpenGameplayOptionsWindow` authors help control 40 (strref 18042), Done 7 and
Cancel 20, then binds the controls below (`GUIScripts/GUIOPT.py:292–329`). The
shared helpers are `OptSlider`, `OptCheckbox`, `OptButton` and `OptBuddyLabel`
(`GUIScripts/GUIOPTControls.py:31–107`).

| Slider | Buddy label | Tooltip strref | Help strref | Dictionary variable     | Factor |
| ------ | ----------- | -------------- | ----------- | ----------------------- | ------ |
| 1      | 21          | 17143          | 18017       | `Tooltips`              | 10     |
| 2      | 22          | 17144          | 18018       | `Mouse Scroll Speed`    | 5      |
| 3      | 23          | 17145          | 18019       | `Keyboard Scroll Speed` | 5      |
| 12     | 24          | 13911          | 18020       | `Difficulty Level`      | 1      |

- `SetVarAssoc(variable, factor)` makes the dictionary value the slider's own
  units: step = `trunc(value / factor)`, clamped to the authored knob range;
  moving the knob writes `position * factor` immediately. The port keeps
  `Slider::SetPosition`/`UpdateState` and the nearest-step pointer law
  (`core/GUI/Slider.cpp:38–90,111–156`). Thus the default `Tooltips=50` opens at
  step 5 and one step right writes 60.
- Every slider's buddy label inherits its tooltip and a Click action that shows
  the help strref in control 40. Tooltips and Mouse Scroll Speed also run their
  authored live-update callbacks (`GUIOPT.py:332–338`); the engine consumers
  read the updated dictionary value rather than a cached startup copy.
- `Nightmare Mode == 1` disables slider 12 (`GUIOPT.py:310–313`).

| Checkbox | Buddy label | Tooltip strref | Help strref | Dictionary bit       |
| -------- | ----------- | -------------- | ----------- | -------------------- |
| 14       | 25          | 13697          | 18021       | `Always Dither`      |
| 19       | 27          | 17182          | 18023       | `Gore`               |
| 42       | 44          | 11795          | 11797       | `Infravision`        |
| 47       | 46          | 20618          | 20619       | `Weather`            |
| 50       | 48          | 2241           | 2242        | `Heal Party on Rest` |

`OptCheckbox` sets `IE_GUI_BUTTON_CHECKBOX`, uses BG2/EE `ROUNDBUT` frames
`0,0,1,2,3`, binds the dictionary bit, and installs the help callback
(`GUIOPTControls.py:69–99`). A press XORs bit 0 and refreshes SELECTED versus
UNPRESSED; the buddy label carries the same tooltip and help Click action.
Defaults are `Always Dither=0`, `Gore=0`, `Infravision=0`, `Weather=1`, and
`Heal Party on Rest=0` (`packages/engine/src/data/unhardcoded/shared.js`). The
same dictionary is what `Interface.saveConfig` writes back
(`Interface.js:1871` ≡ `Interface.cpp:2389–2430`); the host only supplies the
filesystem.

Button 51 is authored for BG2/EE with strref 816 ("Assign Keys") and a real
Click action (`GUIOPT.py:326–327`). Upstream's target only prints a TODO and
returns (`GUIOPT.py:528–531`), so the port keeps the button enabled and logs
that same missing-window warning instead of leaving it disabled or inventing a
hotkey editor.

Pins: `packages/engine/test/gui-options.test.js` covers the synthetic window,
classic demo and stock BG2:EE packs. Live AR0601 verification drags slider 1
from step 5 to 6 (`Tooltips=60`), toggles Gore/Infravision/Weather and their
visible states, checks inherited tooltips/help text, clicks Assign Keys, and
records no page errors.

## Character Sounds controls — GUIOPT window 12

On the parent Audio Options window, the Ambient and Music sliders refresh the
running sources through UpdateVolume after writing the new setting
(`GUIOPT.py:208–238`, `GUIScript.cpp:7981–7993`). SFX, Voices, and Movie use the
stored values when preparing playback (`AudioSettings.cpp:113–118,181–191,210–218`).

Audio Options button 13 is authored with strref 17778 and opens window 12
modally (`GUIScripts/GUIOPT.py:208–230,242–282`). The child owns help control 16
(strref 18041), Done 24 and Cancel 25. Both child buttons only close the child;
Audio Options Done/Cancel then close the parent and call `TrySavingConfiguration`
(`GUIOPT.py:204–206`).

| Checkbox | Buddy label | Tooltip strref | Help strref | Dictionary variable |
| -------- | ----------- | -------------- | ----------- | ------------------- |
| 5        | 20          | 17138          | 18015       | `Subtitles`         |
| 6        | 18          | 17139          | 18013       | `Attack Sounds`     |
| 7        | 19          | 17140          | 18014       | `Footsteps`         |

The defaults are `Subtitles=0`, `Attack Sounds=1` and `Footsteps=1`
(`packages/engine/src/data/unhardcoded/shared.js:344–372`). Each checkbox uses
the shared BG2 `ROUNDBUT` binding, XORs its own bit and refreshes its visible
state. Writes also refresh `CFGCache`, matching `GemRB.SetVar`'s mandatory
`UpdateActorConfig` call (`plugins/GUIScript/GUIScript.cpp:3972–3975`), so Attack
Sounds and Footsteps affect `Actor.cpp:1587–1588` consumers immediately.

| Radio group                | Control ids | Buddy label | Values (Always/Seldom/Never) | Click help |
| -------------------------- | ----------- | ----------- | ---------------------------- | ---------- |
| Command Sounds Frequency   | 8, 9, 10    | 21          | 3, 2, 1                      | 18016      |
| Selection Sounds Frequency | 58, 59, 60  | 57          | 3, 2, 1                      | 11352      |

**Port deviation (RADIO-1).** `GUIOPT.CHU` gives these radio buttons the unlit frame for "selected",
and `OptRadio` (`GUIOPTControls.py:51–66`) sets no frames for BG2, so the chosen line never lit. The
port gives them the checkbox's `ROUNDBUT` frames `0,0,1,2,3` (`:79–80`).

Both variables default to 2. `OptRadio` carries the group value and custom help
action; `PreselectRadioGroup`'s visible selected/unpressed law is applied after
all three controls exist (`GUIOPT.py:113–125,257–274`). The radio buddy labels
have no focused text in this upstream call, so their BG2 Click clears the help
area (`GUIOPTControls.py:143–168`; `None` clears text at
`GUIScript.cpp:1340–1345`).

Pins: `packages/engine/test/gui-options.test.js` covers the synthetic parent,
child, both real-data packs, dictionary writes, `CFGCache`, help clearing and
the parent/child save boundary. Live stock BG2:EE AR0601 verification opens the
window from Audio Options, clicks every checkbox and both radio groups, checks
help text and selected states, then closes child and parent with no page errors.

## Clearing a caption

GUIScript.cpp lines 1345–1348 turn None into empty text. Labels, text edits and text areas accept the same clear request as buttons. This matters when GUIMG.py lines 815–830 empty the remaining contingency rows before redrawing. See gui-textarea-api.test.js and r1627-guimg-sequencer.test.js.

Control_SetFont resolves NUMBER through the nested guiScript services used by the sequencer. The outer facade shares the same resolver (GUIScript.cpp lines 2552–2572, r2072-svc-font.test.js).

When a word cannot fit beside another span, the remainder is reserved and the same word gets a fresh line (TextContainer.cpp lines 165–181). A full line that cannot advance still stops. Two consecutive empty lines bound repeated exclusions (r1715-textcontainer-exclusion.test.js).

The editable biography in GUIREC 23 draws its caret and text with the transparent default background from TextArea.h line 197. The HUD test draws before closing and reopening the editor.
