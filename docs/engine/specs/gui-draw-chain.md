# GUI draw chain — View / Window / WindowManager

Behavioral law for the engine-drawn GUI layer (the CHU/BAM UI path, not the
retiring DOM layer). Ported r1017; pinned by
`packages/engine/test/gui-draw.test.js`, `gui-control-window.test.js` and
`gui-windowmanager.test.js`.

## View::Draw (View.cpp:237–273)

The chain per draw, in order:

1. `Invisible` flag set → **return** without touching anything (`dirty` stays
   true — the frame must draw once it becomes visible again).
2. `clip = video.screenClip`; `drawFrame = drawingFrame()`;
   `intersect = clip.intersect(drawFrame)`; invalid size → **return** (clip
   untouched, `dirty` stays).
3. `video.setScreenClip(intersect)`.
4. `needsDraw = this.needsDraw()` — computed **before** `WillDraw` (a control
   that marks itself dirty inside `WillDraw` is not drawn until the next pass).
5. `WillDraw(drawFrame, intersect)`.
6. If `needsDraw`: `DrawBackground` (fill `backgroundColor` rect, then blit
   `background` sprite at `frame + sprite.Frame`), then
   `DrawSelf(drawFrame, intersect)`.
7. `DrawSubviews` — **always**, even when the parent is clean (View.cpp:264
   comment: a child may be dirty).
8. If `needsDraw`: `DrawAfterSubviews` — only overlays drawn on top of the
   finished subtree (View.cpp:265). `DidDraw` is the only unconditional step
   (View.cpp:267) — its job is restoring what `WillDraw` changed.
9. `dirty = false`; restore `video.setScreenClip(clip)`.

`drawingFrame()` = `Region(convertPointToWindow(Point()), size)` (View.cpp
~306). Under the terminus rule below this is already screen-absolute, so
`Window` needs no override.

## Convert-chain terminus — screen-absolute (deviation)

`ConvertPointToSuper/FromSuper` are plain `±frame.origin` (View.cpp:309+).
`ToWindow/FromWindow` and `ToScreen/FromScreen` (View.cpp:338–356, aliased in
JS — upstream's only difference is virtuality) walk the superView chain to a
null superView. **Upstream** ends that chain at the window and strips the
window origin later via `backBuffer->SetOrigin(frame.origin)` at composite
(`Window::WillDraw`, Window.cpp:170–177), so its "window space" is window-local.
This port draws directly on screen with no back buffers, so **the root view's
frame origin joins the chain**: `ToWindow/FromWindow/ToScreen/FromScreen`
speak screen-absolute coordinates both directions, and a root view's
`convertPointToWindow(Point())` is its own `frame.origin`.

Consequences pinned by tests: drawing clips/frames are screen-absolute;
`Window.contentRegion()` and control `frame`s stay authored window-local (CHU
space) — crossing into that space uses `convertPointFromWindow`.

## Event-space law — convert exactly once, inside Window

`EventMgr` → `WindowManager::DispatchEvent` keep `event.pos` screen-absolute
all the way to `Window::DispatchEvent`, which mirrors Window.cpp:515
(`SubviewAt(ConvertPointFromScreen(screenPos))`): one conversion to
window-local for the inside-test and `subviewAt`, then handlers get
**view-local** coordinates via `view.convertPointFromWindow(screenPos)`
(controls' `OnMouseDown(point)` etc. take view-local points; the superView
mouse-up bubbling re-converts per view). `WindowManager::nextEventWindows`
calls `win.hitTest(event.pos)` with the raw screen point — `Window::hitTest`
does the same single conversion. Drag origin (`dragOrigin`) is stored screen;
capture release reconverts screen→local so a dragged control gets the
pressed-space point. The pre-origin-strip in the WM that preceded this law
double-subtracted the window origin once the terminus became screen-absolute.

## Window / WindowManager composition

- `Window::DrawAfterSubviews` (Window.cpp:158–168): disabled window →
  `DrawRect(frame, ColorBlack, true, HALFTRANS|BLENDED)` over the subtree.
- `WindowManager::DrawWindows` (WindowManager.cpp:624–712): back-to-front
  loop (JS `windows` array is front-first), skipping (a) the modal and (b)
  windows occluded by an opaque window later in the loop; then the game
  window (`GAME_WIN`, visible only — `fadeColor` applies as a full-screen
  BLENDED rect when it draws); then modal shadow rect, then the modal on top.
- `DrawWindowFrame` (WindowManager.cpp:588–618), called from `DrawWindows` when
  `drawFrame` is set (:708–710). The window buffers have no room for the frame and it
  applies once per frame regardless of how many windows ask, so it is drawn on the
  **current (HUD) buffer above every window** after the clip is dropped. `drawFrame` is
  decided while walking the stack: a modal that is not `Borderless` sets it (:670), and
  so does any other visible non-borderless window smaller than the screen in either axis
  (:686–689) — a window as big as the screen needs no frame. The edges come from
  `WinFrameEdge` (:764–802): `STON` + `08` (800 ≤ w < 1024) or `10` (w ≥ 1024) +
  `L`/`R`/`T`/`B`, loaded as `ImageMgr` resources and cached per manager (`winframes`,
  WindowManager.h:83, misses included); "if one fails, they all do" (:600–601). Layout:
  `v_margin = (screen.h − left.Frame.h) / 2`, `h_margin = (screen.w − left.w − right.w −
top.w) / 2`; left `(h_margin, v_margin)`, right `(screen.w − right.w − h_margin,
v_margin)`, top `(h_margin + left.w, v_margin)`, bottom `(h_margin + left.w,
screen.h − bottom.Frame.h − v_margin)`. `frame_flags` is `HALFTRANS` when the modal
  window's shadow is `ModalShadow::Gray` (:700–703) and reaches all four edges.

## ContentContainer / TextContainer (TextContainer.cpp)

`WillDraw` (293–313): narrow the incoming clip by the content margins —
if `clip.x - drawFrame.x < margin.left` push `clip.x` to `drawFrame.x +
margin.left` and shrink `w` by the push; the right margin shrinks `w` too;
`clip.y += margin.top`, `clip.h -= margin.top + margin.bottom`;
`SetScreenClip(clip)`. `DidDraw` restores the incoming clip.
`DrawSelf` walks layout lines from `drawFrame.origin + margin` and prints
**one run per colored segment** (colored spans are separate print calls —
each with its own `PrintColors`, plain runs pass `null` colors). Layout
(`UpdateLayout`/lines[]) splits text at line boundaries using
`font.stringSize(text, metrics)` and reads `metrics.numChars` back after the
call (the Font.cpp:654 carry-over law).

## TextArea / ScrollView

- `TextArea::DrawSelf` blits `speakerPic` at the draw-frame origin
  (TextArea.cpp:245–250); `UpdateTextFrame` puts the text container at
  `pic.w + 5` and shrinks its width (292–302).
- `TextArea::SetScrollbar` (TextArea.cpp:652–678) assumes the scrollbar's
  frame origin is **authored in window space** (sibling of the area on the
  window): it enlarges the area to enclose both (`RegionEnclosingRegions`),
  folds the gaps into margins (`MINIMUM_H_MARGIN = 3` on both h-margins),
  then `ConvertPointFromWindow(sbFrameOrigin)` into the resized area before
  reparenting into the scrollview.
- `ScrollView::ContentView::WillDraw` (ScrollView.cpp:72–91) clips to the
  parent's `ContentRegion` translated through `convertPointToWindow`,
  intersected with the incoming clip; invalid → return (keeping View::Draw's
  clip); `DidDraw` restores the incoming clip param, not the current clip.

## Deviations (this port)

1. Direct-to-screen drawing: no HUDBuf / modal back buffers / scale buffer —
   the host clears and repaints the full frame; the root-origin fold into the
   convert chain replaces `backBuffer->SetOrigin` (see terminus section).
2. `DrawWindowFrame` "WINF*" edges unported (tracked flag inert).
3. `WindowManager.fadeColor` is a simple field (full FadeColor system not
   ported). Debug VIEWS/WINDOWS rect overlays omitted.
4. TextContainer layout keeps a JS `lines[] + segments[]` model instead of
   upstream's `LayoutRegion` canvas; the editable caret/cursor path waits for
   the TextEdit port.
