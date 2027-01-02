# GUI draw chain — View / Window / WindowManager

[Executable tests](../../test/interface/window-drawing.test.js) · [Conversion table](../../test/interface/window-drawing.convert.test.js) · [Fade and frame order](../../test/interface/window-drawing.fade.test.js) · [TextContainer clip law](../../test/interface/window-drawing.textcontainer.test.js) · [Disabled-window overlay](../../test/interface/window-drawing.overlay.test.js) · [Stock BG2:EE window packs](../../test/interface/window-drawing.bg2ee.test.js) · [The window frame and its missing edges](../../test/interface/window-drawing.frame-edges.test.js) · [Control drawing](control-drawing.md) · [Fonts](fonts.md)

Behavioral law for the engine-drawn GUI layer (the CHU/BAM UI path). Ported
r1017 and extended through r1063; pinned by
`packages/engine/test/gui-draw.test.js`, `gui-control-window.test.js`,
`gui-windowmanager.test.js`, `gui-windowframe.test.js` and `gui-textedit.test.js`.

`Video::CreateDisplay` copies the requested size, calls the driver's display
constructor, and resets the screen clip only on success. `SetScreenClip` resets
to the full screen for null, intersects a supplied clip with the screen by
default, or copies it directly when `toScreen` is false (`Video.cpp:39–52,
148–158`). The copied size and clip do not follow later changes to the caller's
objects. Video initialization fails if the driver cannot initialize
(`Interface.cpp:1084–1093`).
The video driver's fullscreen flag changes only after a successful platform
transition (`SDL20Video.cpp:1122–1180`) — with one exception: the custom-size branch
(`:1169–1179`) never checks `SDL_SetWindowFullscreen`/`SDL_SetWindowSize` and sets
`fullscreen = set` regardless, so a failed size change there still flips the flag.
In a browser Escape leaves the full screen, and in this game it closes windows. So the page locks the key
while its **Full screen** button is in force (`setCanvasFullscreen`, `packages/sdl/src/web/canvas.js`): a press
goes to the game, and holding it leaves (FSESC-1). Chrome and Edge allow that on https and localhost. In
Safari and Firefox, and after F11, Escape still leaves at once.

## View::Draw (View.cpp:237–308)

The chain per draw, in order:

1. `Invisible` flag set → **return** without touching anything (`dirty` stays
   true — the frame must draw once it becomes visible again).
2. `clip = video.screenClip`; `drawFrame = drawingFrame()`;
   `intersect = clip.intersect(drawFrame)`; invalid size → **return** (clip
   untouched, `dirty` stays).
3. `video.setScreenClip(intersect)`.
4. `InvalidateDirtySubviewRegions()` (:250) — a subview with pending dirty
   regions dirties this view before the draw decision is taken.
5. `needsDraw = this.needsDraw()` = `dirty || isAnimated()` (:252) — computed
   **before** `WillDraw`. The order matters because `WillDraw` changes what
   `NeedsDraw()` would report: `Button::WillDraw` converts an ended animation
   into the static `Picture` and drops the animation (`Button.cpp:85–93`, with
   `SetPicture`'s `MarkDirty` at `:82`). The pass therefore decides on the
   pre-`WillDraw` state, and `dirty = false` at the end of the _same_ draw (:269)
   means a mark made inside `WillDraw` never retroactively triggers this frame's
   `DrawSelf` — only the next pass sees it (pinned in the executable tests).
6. `WillDraw(drawFrame, intersect)`.
7. If `needsDraw`: `InvalidateSubviews(invalidationRegion())` (:257), then
   `DrawBackground` (fill `backgroundColor` rect, then blit `background` sprite
   at the view's frame origin + `sprite.Frame`), then
   `DrawSelf(drawFrame, intersect)`.
8. `DrawSubviews` — **always**, even when the parent is clean (View.cpp:262–263
   comment: a child may be dirty).
9. If `needsDraw`: `DrawAfterSubviews` — only overlays drawn on top of the
   finished subtree (View.cpp:264–267).
10. `DidDraw` (:268) — the only unconditional hook besides `WillDraw`; its job
    is restoring what `WillDraw` changed.
11. `dirty = false` (:269); the `DebugMode::VIEWS` overlay (:271–304); restore
    `video.setScreenClip(clip)` (:307).

`drawingFrame()` = `Region(convertPointToWindow(Point()), size)`
(View.cpp:194–197). Under the coordinate law below this is window-buffer-local,
so `Window` needs no override.

## The erase law — a repaint rebuilds the window layer

A window's back buffer is **persistent** (`Window.cpp:139–148`): between repaints
it keeps what was drawn, and the only thing that erases it is step 7's
`DrawBackground` (View.cpp:204–235) — an opaque `backgroundColor` fill if one is
set, then `BlitSprite(background, dp)` for the art. `Video::BlitSprite` always ORs
`BlitFlags::BLENDED` (Video.cpp:201), so the art **source-over**s the previous
frame instead of replacing it. With opaque art that is a full erase; with
translucent art it is not.

That matters for the shipped data: the BG2:EE panes are 32-bit MOS **V2** art
(PVRZ pages, `MOSImporter.cpp:47–110`) and their interiors are translucent — the
message pane's `guwbtp39` reports alpha **202** (79 %) over its whole text
region, the frame edges 255. So upstream's erase removes 79 % of the previous
frame per repaint and leaves 21 %, 4 %, 1 % … of it: scrolled or dialog text
keeps a fading copy of the **last 3–4 frames**, which reads as "semi-transparent
previous frames" (reported from a live BG2:EE boot, 2026-12-15).

- **What upstream does:** nothing else clears a window. `GameWindow` is the only
  place that worries about it, and only for the _invisible_ case — "something
  must get drawn or else we get smearing" (`WindowManager.cpp:649–655`).
- **What the port does instead (deviation, owner directive 2026-12-15):**
  `Window.drawBackground` clears the pushed drawing target — `scaleBuffer` when
  `WillDraw` pushed one, else `backBuffer` (`Window.cpp:170–179`) — with
  `VideoBuffer::Clear` (Video.h:42–43, upstream's own API) before the art is
  blitted. A repaint is therefore a **layer rebuild**: the layer is built fresh
  and then drawn normally by step 7–9, and `DISPLAY_ALPHA` windows
  (`Window.h:61,139`) stay see-through in their transparent parts instead of
  accumulating whatever was drawn there earlier.
- **Monitored:** moving `Window::DrawBackground` without keeping the clear
  re-opens the trail; the law is pinned by
  [`gui-window-erase.test.js`](../../../../tests/integration/sdl/gui-window-erase.test.js)
  (a repaint equals a cold build of the same window, pixel for pixel; measured on
  the real pane: 0 differing pixels after, 103 823 before, max |Δ| 46 = the
  21 % residue of a 238-white glyph).

## Window-local drawing and screen-space events

`ConvertPointToSuper/FromSuper` are plain `±frame.origin` (View.cpp:310–318).
`ToWindow` (View.cpp:320–327) walks the superView chain to a null superView
**without adding the Window root's origin**: a Window's drawing space is
window-local, exactly as upstream. The screen position is applied at composition
by `backBuffer->SetOrigin(frame.origin)` (`Window::WillDraw`,
Window.cpp:170–179). `ToScreen/FromScreen` (View.cpp:338–356) use the same chain
but include the root conversion, which is what makes them the intended bridge
between window-local and screen-absolute coordinates.

The six functions differ only in their root term, and that is the whole law:

| function                 | cite               | reads        | writes       | null superView              |
| ------------------------ | ------------------ | ------------ | ------------ | --------------------------- |
| `ConvertPointToSuper`    | `View.cpp:310–313` | view-local   | parent-local | `p + Origin()`              |
| `ConvertPointFromSuper`  | `:315–318`         | parent-local | view-local   | `p − Origin()`              |
| `ConvertPointToWindow`   | `:320–327`         | view-local   | window-local | `p` (identity, `:326`)      |
| `ConvertPointFromWindow` | `:329–336`         | window-local | view-local   | `p` (identity, `:335`)      |
| `ConvertPointToScreen`   | `:338–346`         | view-local   | screen       | `p + Origin()` (`:341–345`) |
| `ConvertPointFromScreen` | `:348–356`         | screen       | view-local   | `p − Origin()` (`:351–355`) |

For a view `v` under window root `R`, `ToWindow` adds every frame origin on the
path **except** `R`'s, `ToScreen` adds every one including it, and the two
`From` functions subtract the same sums. Two consequences are checkable without
reference to the port's code: `ToScreen(p) − ToWindow(p)` equals
`R.frame.origin` at every depth, and `FromScreen(ToScreen(p)) = p` while
`FromWindow(ToWindow(p))` must also be `p` — upstream's round trip, and the one
the aliasing below breaks. The root branch is not a corner case: it is the
recursion's base, so it runs on every conversion of every view in a window, not
only when something converts a window directly. Both identities, and the whole
table at three levels (root → child → grandchild), are pinned in
[the conversion test](../../test/interface/window-drawing.convert.test.js)
with literals derived from the cites above.

**`ConvertPointFromWindow` is the identity at the root in both engines**
(`View.cpp:335` returns `p` unchanged; the recursion is
`superView->ConvertPointFromWindow(ConvertPointFromSuper(p))`, `:331–336`). The
port matches it: the root branch returns `new Point(p.x, p.y)`, so `FromWindow`
reads a **window-local** point and `FromWindow(ToWindow(p)) = p` holds at every
depth. That branch is the recursion's base, not a corner case, so it runs on
every conversion — which is why the call sites must agree on the direction.
Upstream converts once, at the hit test: `HIT_TEST` is
`w->HitTest(w->ConvertPointFromScreen(...))` (`WindowManager.cpp:360–361`) and
`Window::HitTest` takes a window-local point, converting only for its controls
(`ctrl->ConvertPointFromWindow(p)`, `Window.cpp:329–341`). The port does the same:
`WindowManager` converts before `win.hitTest` (`WindowManager.js:290`, and the
hover refresh at `:762`); `Window`'s own target selection (`:615`, `:639`) and
`#dispatchMouse` (`:873`, `:877`) use `convertPointFromScreen`; and the three
handler-point adapters (`View.js:269`, `:322`, `:336`) convert `event.pos` once
per view. `Window`'s `SubviewAt` calls mirror `:515` and `:548`.

This was **WPC-1**, an open port bug until 2026-12-14: the root branch ended the
chain with `convertPointFromSuper(p)` — the `FromScreen` body — so `FromWindow`
was aliased to `FromScreen`, `hitTest` silently took screen coordinates and
`FromWindow(ToWindow(p))` lost the window's frame origin. The
[r1022 decision](../../../../docs/engine/archive/decisions/rounds-1038-1100.md#2026-11-23--window-back-buffers--eventmgr-tap-law-hud-composites-above-the-world-r1022)
had already superseded the r1017 "screen-absolute convert terminus" interim it
came from (`rounds-1038-1100.md:207–219`; r1022's own prose calls that interim an
r1019 one at `:480`). The dispatch result never changed — `FromWindow(FromScreen(s))`
and the manager-side conversion sum to the same offsets — which is why
[the conversion test](../../test/interface/window-drawing.convert.test.js)
pins a screen press landing on a third-level control at `(3, 4)` as well as the
six-function table and both round-trip identities.

Consequences pinned by tests: drawing clips/frames are window-buffer-local;
`Window.contentRegion()` and control `frame`s stay authored window-local (CHU
space). Event positions remain screen-absolute until `Window` converts them.

## Event-space law — convert exactly once, inside Window

`EventMgr` → `WindowManager::DispatchEvent` keep `event.pos` screen-absolute
all the way to `Window::DispatchEvent`, mirroring Window.cpp:518. The port
converts once with `convertPointFromScreen` at the Window (`WindowManager` before
`hitTest`, `Window` before `subviewAt`/`#dispatchMouse`), exactly as `HIT_TEST`
does. `subviewAt` receives window-local coordinates, then handlers receive
**view-local** coordinates via `view.convertPointFromWindow(winLocal)` (controls'
`OnMouseDown(point)` etc. take view-local points; the superView mouse-up bubbling
re-converts per view). Drag origin (`dragOrigin`) is stored screen; capture
release reconverts screen→local so a dragged control gets the pressed-space
point.

### A null hit is retargeted to the window — for both halves of a click

`Window::DispatchEvent`'s `default` arm retargets a **null** hit to the window
itself before the per-event dispatch (`Window.cpp:585–587`), and only
`MouseMove`/`MouseScroll` have their own retargets (`:561–580`). Everything else —
press, release, touch — therefore reaches `DispatchMouseDown`/`DispatchMouseUp`
(`:398–401`, `:406–422`) with a non-null target. Three consequences are
load-bearing:

- **A proxied window sees both halves.** `View::MouseUp` runs the `HandleEvent`
  macro, which forwards straight to `eventProxy->OnMouseUp` when a proxy is
  installed (`View.cpp:664–684`); `View::SetEventProxy` resolves proxy chains at
  set time (`:67–74`). 36 `window.setEventProxy(...)` installs in `GUIScripts/`
  (the inventory description pane, the load/save lists, the journal, the
  kit/class/race pages, the IWD2 record sheets) rely on the window forwarding
  _both_ the press and the release to their scroll bar or text area.
- **`trackingView == target` can hold for a window.** A press that hit no control
  tracks the window (`:398`), so the release's first arm
  (`if (trackingView == target || trackingView->TracksMouseDown())`,
  `:410–412`) fires `Window::MouseUp` rather than falling through.
- **The disabled-absorb branch is about the _hit_.** `:585–588` returns early only
  when the retargeted target is a real disabled view; a window release is never
  absorbed by it. The port models this as `upTarget !== this && upTarget.isDisabled()`.

The port passes the retargeted `upTarget = target ?? this` to all four uses
(the disabled test, `AcceptsDragOperation`, the tracking compare and the final
`MouseUp`) — passing the raw null instead was **GUI-1**, and it broke the proxy
half silently, because a proxy that never hears a release looks exactly like one
the player is still holding.

`EventMgr` updates the shared cursor position before invoking event taps
(`EventMgr.cpp:279–282,308–323`). `DrawMouse` and the hover refresh after
reordering read that same position, including while a window owns pointer
capture (`WindowManager.cpp:230–235,478–496`). A tracked controller release
dispatches while the tracking window is still set, and then clears it
(`WindowManager.cpp:430–436`).

## Window / WindowManager composition

- `Window::DrawAfterSubviews` (Window.cpp:158–168): disabled window →
  `DrawRect(Region(Point(), Dimensions()), ColorBlack, true, HALFTRANS|BLENDED)`
  over the finished subtree — buffer-local, and the scaled size when
  `scaleBuffer` exists (:162–164). Buffer-local is observable: the rect starts at
  the buffer's (0,0), not at the window's frame origin, which `WillDraw` already
  consumed with `backBuffer->SetOrigin` (:170–173). Both facts are pixels in
  [the overlay test](../../test/interface/window-drawing.overlay.test.js):
  a 20×10 window turns rows 0–9 of columns 0–19 to 50 % black on a white buffer,
  and an 8×6 `scaleBuffer` shrinks that to 8×6.
- `WindowManager::DrawWindows` (WindowManager.cpp:624–731): the HUD buffer is
  cleared (:627) and an empty stack returns before anything at all (:629–631);
  then the game window (`GAME_WIN`, visible only — `fadeColor` applies as a
  full-screen BLENDED rect when it draws) or, when it is hidden, its cleared
  buffer pushed so the screen does not smear (:650–656); then the back-to-front
  loop over `windows` (the JS array is front-first, `:663`), skipping (a) the
  modal, which is drawn later, and (b) windows the **front** window fully covers
  — the comment at `:676` says the check is deliberately front-only ("could be
  covered by another window too"), and it also requires the front window to be
  opaque (`AlphaChannel|Invisible` clear, `:677`) and the covered window to still
  need a draw. `HUDLock`/`PushDrawingBuffer(HUDBuf)` (:694) then takes the modal
  shadow rect (:696–703) and the modal's own buffer blitted `BLENDED` (:704–705).
- `DrawWindowFrame` (WindowManager.cpp:588–617), called from `DrawWindows` when
  `drawFrame` is set (:708–710). The window buffers have no room for the frame and it
  applies once per frame regardless of how many windows ask, so it is drawn on the
  **current (HUD) buffer above every window** after the clip is dropped. `drawFrame` is
  decided while walking the stack: a modal that is not `Borderless` sets it (:670), and
  so does any other visible non-borderless window smaller than the screen in either axis
  (:686–689) — a window as big as the screen needs no frame. The edges come from
  `WinFrameEdge` (:764–803), whose name has **three** width arms, not two: `STON` + `08` for
  800 ≤ w < 1024, `STON` + `10` for w ≥ 1024, and **no width suffix at all below 800** — a
  640-wide screen asks for `STONL`/`STONR`/`STONT`/`STONB`. Each name is loaded as an `ImageMgr`
  resource and cached per manager _including misses_ (`winframes`, WindowManager.h:83; the
  `emplace` is outside the `if (im)`, `:792–800`), so a pack without frame art is probed once.
  "If one fails, they all do" (:598–601): `DrawWindowFrame` asks for the **left** edge first and
  returns before requesting the other three, so a missing border pack costs one probe, not four
  and never a half-drawn frame. BG2:EE ships no STON frame edge at all (classic has
  `STON08L`…`STON10R`), so on the stock EE install this is the normal path: upstream skips the
  frame silently and the port logs one
  `Window frame edge '<ref>' unavailable` WARNING per ref (rule 12, cached) — an **accepted**
  line, recorded as such in `verification/known-issues.md`; do not "fix" it into silence.
  The ladder, the one-probe refusal and the four edge positions are pinned in
  [the frame-edge test](../../test/interface/window-drawing.frame-edges.test.js).
  Layout:
  `v_margin = (screen.h − left.Frame.h) / 2`, `h_margin = (screen.w − left.w − right.w −
top.w) / 2`; left `(h_margin, v_margin)`, right `(screen.w − right.w − h_margin,
v_margin)`, top `(h_margin + left.w, v_margin)`, bottom `(h_margin + left.w,
screen.h − bottom.Frame.h − v_margin)`. `frame_flags` is `HALFTRANS` when the modal
  window's shadow is `ModalShadow::Gray` (:700–703) and reaches all four edges.
- That shadow is the only darkening drawn over the world. The web host once painted its own
  alpha-136 black rect whenever a top or modal window was open, doubling the shadow under
  modals and dimming the world under non-modal windows; it was deleted in r2170 (UE-PI-2).

## ContentContainer / TextContainer (TextContainer.cpp)

`WillDraw` (293–313): narrow the incoming clip by the content margins —
if `clip.x - drawFrame.x < margin.left` push `clip.x` to `drawFrame.x +
margin.left` and shrink `w` by the push; on the right the gap is
`(drawFrame.x + drawFrame.w) - (clip.x + clip.w)`, and when it is smaller than
`margin.right` the code adds the shortfall to `w` (`sc.w += margin.right - diff`,
`:313`) — the clip grows there rather than shrinking; then `clip.y +=
margin.top`, `clip.h -= margin.top + margin.bottom`; `SetScreenClip(clip)`. `DidDraw` restores the incoming clip.
`DrawSelf` walks layout lines from `drawFrame.origin + margin` and prints
**one run per colored segment** (colored spans are separate print calls —
each with its own `PrintColors`, plain runs pass `null` colors). Layout
(`UpdateLayout`/lines[]) splits text at line boundaries using
`font.stringSize(text, metrics)` and reads `metrics.numChars` back after the
call (the Font.cpp:656 carry-over law).

## TextArea / ScrollView

- `TextArea::DrawSelf` blits `speakerPic` at the draw-frame origin
  (TextArea.cpp:253–258); `UpdateTextFrame` puts the text container at
  `pic.w + 5` and shrinks its width (292–302).
- `SetSpeakerPicture` (after the `DIALOGUE_SCROLLS` early return at `:262–266`)
  stores the nullable holder and calls `UpdateTextFrame` (`:269–274`); the width
  comes from canonical `Sprite2D.Frame.w + 5`, not a lowercase `frame` alias
  (TextArea.cpp:306; Sprite2D.h:85).
  `DialogHandler::DialogChoose` invokes it for every actor target, including
  `CopyPortrait(1) == null`, so a missing portrait clears the prior one
  (DialogHandler.cpp:444–451; Actor.cpp:6518–6525).
- `TextArea::SetScrollbar` (TextArea.cpp:660–686) assumes the scrollbar's
  frame origin is **authored in window space** (sibling of the area on the
  window): it enlarges the area to enclose both (`RegionEnclosingRegions`),
  folds the gaps into margins (`MINIMUM_H_MARGIN = 3` on both h-margins),
  then `ConvertPointFromWindow(sbFrameOrigin)` into the resized area before
  reparenting into the scrollview.
- `ScrollView::ContentView::WillDraw` (ScrollView.cpp:70–89, `DidDraw` at 86–89) clips to the
  parent's `ContentRegion` translated through `convertPointToWindow`,
  intersected with the incoming clip; invalid → return (keeping View::Draw's
  clip); `DidDraw` restores the incoming clip param, not the current clip.

## The portrait pane (`GUIW*.CHU` window 1)

The party pane is authored twice over, and the two packs differ — the numbers
belong to **different windows of different packs** (both pinned by the BG2:EE
test):

- **Load screens under a fade (FADE-LOAD-1).** `LoadProgress` draws and swaps in the middle of an area
  load, between two frames. This host draws the world itself, so then there is no world and no active
  buffer. The fade is skipped there; the screen behind the windows is black already. Drawing it
  failed, and the error stopped the area load.
- **Port deviation (owner directive 2026-12-23):** party reform, its confirmation and the death window
  are centred on the screen; upstream puts them at the bottom. Panels pinned to an edge, and the
  container window that stands in for the message window, keep their place (WIN-CENTRE-1).
- **The reform window closes when nobody can be removed** (`PartyReform.py:61–62`): a member that
  carries `MC_EXPORTABLE` is locked in the slot instead of being offered for removal
  (`:45–47`), and when every slot is like that the window closes at once. Every PC created at
  chargen carries the flag (`CharGenEnd.py:95–97`), and IWD:EE ships no joinable companion, so an
  IWD:EE party of created characters never keeps the window: it is shown only for an overflow of more
  than six members. Measured 2026-12-30 (REFORMPARTY-1): the window loads with its seven slots and is
  gone before the first frame is drawn.
- The EE ladder base **`GUIW10`** (and its `GUIW13`/`GUIW19` siblings; `GUIW20` is
  the 2× sheet) carries window 1 as an 80 px pane with six 64×90 `GUIRSP10`
  portrait slots (`x = 11`, `y = 14 + 92·n` in `GUIW10`; `x = 10` in 13/19),
  the AI control (6, `GUILS10` cycle 10), Select All (7, `GUILS10` cycle 13), the
  pane-hide strip (8, `GUIPNL10` at the top edge), and the EE-only Highlight (9,
  `GUILS10` cycle 11) and pane-scale (10, `GUILS10` cycle 14) buttons at
  `y = 570…719`.
- The classic base **`GUIW`** is a different pane: six `GUIRSPOR` slots with
  61×91 / 71×91 frames at `y = 10 + 92·n`, controls 6 and 7 both on `GUILS10`
  cycle 13, and the strip as `GUIPNLC` cycle 1 — **no** controls 9/10.

Per portrait, the port draws, in order: the small portrait (`CopyPortrait(1)`),
`SetupDamageInfo`'s blood overlay clipped at the HP ratio with the 0x70→0xf7 red band
(`PortraitWindow.py:25–84`, `Button.cpp:159–172,669–677`; grey 64,64,64 when dead; the pulse shows
its first colour from the first frame, where it used to flash black at each wound, PORTRAIT-FLASH-1;
new colours are taken at once, where upstream takes them only when the clip falls, so a hero raised from the dead
stayed grey, RAISEDGREY-1; Icewind Dale II has no blood band, so there the grey is taken off on its own, RAISEDGREY-2),
the status-flag label (control `199 + pcID`, STATES2 glyphs 154/155/255 padded with
238 on BG2/EE), and — on the EE family, a port addition — the `hp/maxhp` label
(control `99 + pcID`) in the severity-band colour. GemRB itself creates that label for
IWD1/IWD2 only; the EEs print it on every portrait, with EE's standard UI font
because `fonts.2da` ships no `NUMFONT` row, in a Label that carries `UseColor` so the
band colour prints (`Label.cpp:25–33`). On IWD1/IWD2 the text is upstream's
`Button.CreateTextArea(99 + i, x, y, w, 10, "NUMFONT")`, a TextArea subview of the
portrait with a `ColorBlackish` background, recoloured through `SetColor(color,
TA_COLOR_NORMAL)` (`PortraitWindow.py:83,230–236`). Before r2158 both paths used a Label
without `UseColor`, so the band colour never drew (char19-F3). See the 2026-12-02 decision
([`2026-11-30-to-12-03.md` "BG2:EE portrait pane"](../../../../docs/engine/archive/decisions/2026-11-30-to-12-03.md#2026-12-02--bg2ee-portrait-pane-authored-ai-art-and-the-ee-hp-label)).

The green selection frame is `FRAME_PC_SELECTED` (slot 0), the yellow target frame
`FRAME_PC_TARGET` (slot 1), both enabled per refresh (`PortraitWindow.py:16–17,379–382`):
`GameIsPCSelected(pcID)` marks every selected PC, and only while a top window's
`SelectionChangeHandler` owns the selection is it narrowed to
`GameGetSelectedPCSingle()`. Framing on the single selection alone lights one portrait
in a multi-selection (r1701).

Do not repoint the AI control at `GUIBTACT` on EE: upstream's `SetSprites` fix is for
the classic pack, and on EE it replaces the authored padlock icon with a 35×54
classic sprite inside a 71×48 frame.

## Deviations (this port)

1. Window buffers are created lazily through the injected Video contract rather
   than a global driver; the HUD, modal, and window buffer stack follows
   `WindowManager::DrawWindows` and the host remains responsible for presenting
   the completed frame. The game window's zoom scale buffer is ported (`Window.useScaleBuffer`, `WindowManager.cpp:635–643`).
2. `WindowManager.fadeColor` is upstream's `FadeColor` member, driven by `GlobalTimer`'s fade
   steps. Upstream draws it inside the visible-game-window branch, straight after
   `gameWin->Draw()` and **below every CHU window** (`WindowManager.cpp:647–649`); the port keeps
   that position, and additionally applies the fade when the host composites the world itself
   (`WindowManager.js:392–399` — a marked port addition, since the fade must cover the host
   raster too). Order and flags are pinned by
   [the fade test](../../test/interface/window-drawing.fade.test.js).
3. The two debug overlays are ported and headless: `DebugMode::VIEWS`
   (`View.cpp:271–304` — blue outside a window, red while the view still needs a draw, green
   otherwise, on the view's **drawing frame**, not its authored frame) and
   `DebugMode::WINDOWS`, which comes in two flavours that move in **opposite directions**:
   `Window::DidDraw` insets the _view_ outlines by 5 (hover, blue) and 10 (tracking, red)
   around a white focus outline (`Window.cpp:188–203`), while `DrawWindows` outsets the
   _window_ outlines by +5 (tracking, red) and +10 (hover, white)
   (`WindowManager.cpp:712–725`). [The debug-overlay test](../../test/interface/window-drawing.debug.test.js)
   pins the view-level pair and the VIEWS colour set as pixels; the manager-level outset pair
   is pinned with a rect recorder in `packages/engine/test/r1680-wave10-uicore.test.js`, so a
   mis-signed inset cannot pass both.
4. TextContainer layout keeps a JS `lines[] + segments[]` model instead of
   upstream's `LayoutRegion` canvas; TextEdit and the editable caret/cursor path
   are ported (r1024).
5. `View.convertPointFromWindow` used to read its argument as screen-space (the
   root applied the window frame, where `View.cpp:335` returns `p` unchanged),
   with `WindowManager` handing `Window.hitTest`/`dispatchEvent` the raw event
   position instead of converting once as `HIT_TEST` does
   (`WindowManager.cpp:360–361`). That was **WPC-1**, a bug against the r1022
   decision fixed on 2026-12-14 together with the eleven call sites that relied
   on the other direction; both round-trip identities and the dispatch result are
   pinned by [the conversion test](../../test/interface/window-drawing.convert.test.js)
   and the two-level assertion in [the chapter test](../../test/interface/window-drawing.test.js).

## Window-pack layout: the 28-byte record and the 36-byte name variant

A `CHUI V1` pack is a 20-byte header (signature `CHUIV1  `, panel count, control-table
offset, panel offset), then the panel records, then the control table of
`(recordOffset, recordLength)` pairs, then the control records
(`IESDP: file_formats/ie_formats/chu_v1.htm`). GemRB reads each panel at
`WEOffset + 0x1c * c` (`CHUImporter.cpp:392–412`) and then, per requested window, walks its
`controlsCount` entries from `CTOffset + (firstControl + i) * 8` (`:422–436`).

That 28-byte stride is not the only one in shipped data. A record may begin with an **8-byte
window name** and grow to 36 bytes, and the size is recoverable from the file itself:
`(controlsOffset − windowsOffset) / panelCount`, clamped ≥36 → 36 else 28 (NearInfinity
`ChuResource.initData`), with `Window.read` skipping the name exactly when the panel size is 36.
The retail BG2:EE install carries one such pack — `WORLD.CHU`, whose window table runs from
offset 20 to the control table at 272 over 7 windows = 36 bytes each — and its windows are
named `Left`, `Right`, `Top`, `Mage`, `Priest`, `Fighter`, `Default` (54 controls); the other
34 packs in the install are the 28-byte form. The port is stricter than NearInfinity by one
step: it takes 36 only when the gap is _exactly_ `count × 36`, otherwise 28, which is why a
corrupt gap of 40 bytes per window cannot silently shift every record.

The port derives the stride this way instead of hardcoding 0x1c: reading `WORLD` as 28 bytes
garbles all seven windows and walks the control table off the end of the file (round 1511). For
a 28-byte pack the result is byte-identical to GemRB, so this is a documented structure-level
deviation rather than a behavioural one — recorded in the 2026-11-28 decision
([`2026-11-28-to-29.md`, round 1511](../../../../docs/engine/archive/decisions/2026-11-28-to-29.md#round-1511--one-shipped-window-pack-uses-36-byte-panel-records-derive-the-stride-from-the-header)). Both packs
are pinned: the derivation from synthetic header gaps in
[the executable test](../../test/interface/window-drawing.test.js), and the retail census
(35 packs: 34 × 28 bytes, `WORLD` = 36) in
[the BG2:EE one](../../test/interface/window-drawing.bg2ee.test.js).

## The chapter screen's own layout (IWD:EE, 2026-12-30)

Each game's `GUICHAP` is its own set of pages, and IWD:EE's are the chapter paintings
`GUICHP0B…GUICHP8B` — window `N` is chapter `N`, four controls each:

| control | role                                                     | rect (window 1) |
| ------- | -------------------------------------------------------- | --------------- |
| 0       | `DONE` button                                            | 518,688 232×44  |
| 2       | the narration `TextArea`                                 | 28,158 345×398  |
| 3       | `REPLAY` button                                          | 276,688 233×44  |
| 4       | the caption plaque, a **button** whose own text is empty | 174,29 690×70   |

BG2's window instead gives the caption a **label** at the scripting ref `0x10000000`, which is what
`TextScreen.py:113–116` asks for; IWD:EE has no such label, so the plaque stayed blank and the
chapter's text never reached the screen. Two port deviations fix that, both keyed to the data and
recorded in the [ledger](../../../../docs/engine/found-issues.md) as `CHAPTERBODY-1`:

- the caption goes to control 4 when the label is absent (`TextScreen.js`, the plaque's own
  `textStrRef` is 0);
- the table row is the `DEFAULT` row when the table has one, because IWD:EE keeps **one table per
  chapter** (`chptxt1.2da` is a single `DEFAULT` row: caption strref `16203` "Chapter One", narration
  `14453`) and the chapter picks the table, not a row — `AR2100.BCS` issues `TextScreen("chptxt1",1)`
  on entering Kuldahar. Upstream's `Row = Chapter` (`TextScreen.py:126`) reads row 2 of a one-row
  table and draws nothing.

Pinned by [the text-screen test](../../../../packages/engine/test/gui-textscreen.test.js) ("IWD:EE's one-row chptxt table
shows its caption and narration") and drawn as the `iwdee-chapter-one` picture.

## Frames are whole pixels (FRACFRAME-1)

`Region` holds ints upstream, so a script's `SetPos` cannot place a control at y 575.4. The port's numbers can.
There a button was drawn, but `Button::HitTest` asked its picture about a pixel in the wrong row, found it
transparent and let the click through. `View` now cuts every frame to whole pixels, as the C++ types do. Pinned by
`r1460-guioptextra.test.js`.

## Option tint

The selector attaches an optional tint to each option container before selecting
a row (`TextArea.cpp:154–160,718–724`). At print time the container multiplies
each foreground channel, including alpha, by its tint channel and divides by 255
with integer truncation. The background and original span colors stay intact
(`TextContainer.cpp:34–37,253–259,690–694`).
