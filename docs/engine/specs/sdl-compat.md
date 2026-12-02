# SDL compatibility layer — GemRB's SDL 2 driver on a JS SDL2

Status: drawing and input paths ported and pinned (2026-11-28). Gamepad, touch and the GL branch pending.

## Idea

GemRB draws through `plugins/SDLVideo`, which calls libSDL2. The engine ports that
plugin mechanically (`packages/engine/src/plugins/SDLVideo/`) and receives the SDL2 API
as one injected namespace object (`plugins/SDLVideo/SDL.js`, `setSDL`). The platform
supplies the API: `packages/sdl` (`@grb/sdl`). C++ calls stay as `SDL.SDL_RenderCopyEx(…)`
in the same order with the same arguments, so drawing behaviour comes from the copied
code, not from a hand-written driver.

```
engine Video (core/Video/Video.js)
  └─ SDLVideoDriver  (SDLVideo.cpp)          ← mechanical port
      └─ SDL20VideoDriver (SDL20Video.cpp)    ← mechanical port, OPENGL_BACKEND=None
          └─ SDL API object  (@grb/sdl)       ← platform: SDL_render.c semantics
              ├─ render/webgl.js     (raw WebGL2, browser default)
              ├─ render/pixi.js      (PixiJS v8 WebGL2, opt-in `&sdl=pixi`)
              └─ render/software.js  (CPU, Node + tests — the reference)
```

## Which upstream branch

`OPENGL_BACKEND` defaults to `None` (`CMakeLists.txt:53`), so the port takes every
`#else` of `#if USE_OPENGL_BACKEND`:

- Stencils: scratch buffer cleared, sprite copied, stencil copied with
  `stencilAlphaBlender` (dst alpha ×= 1 − stencil alpha), scratch copied to the target
  (`SDL20Video.cpp:400–432`). Only the alpha channel is a stencil; `Map::DrawStencil`
  dithers into alpha for this reason (`core/Map.cpp:2364`).
- GREY/SEPIA/COLOR_MOD/ALPHA_MOD of paletted sprites: palette reshading in
  `SDLSurfaceSprite2D::PrepareForRendering` (`SDLSurfaceSprite2D.cpp:203–240`). RGBA
  sprites get colour/alpha mod from `SDL_SetTextureColorMod/AlphaMod` only. GREY on
  RGBA sprites therefore does nothing on this path, exactly as in a default GemRB build.
- Brightness/contrast (`SetGamma`) are stored but only the GL shader consumes them.

## SDL semantics the API object must keep (SDL_render.c, SDL 2.0.20+)

| Law                                                                                                                                                     | Where              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `SDL_BLENDMODE_*` decompose to factors: NONE (1,0 / 1,0), BLEND (sa, 1−sa / 1, 1−sa), ADD (sa, 1 / 0, 1), MOD (0, sc / 0, 1), MUL (dc, 1−sa / da, 1−sa) | `SDL_blendmode.js` |
| `SDL_ComposeCustomBlendMode` bit layout (op, src<<4, dst<<8, aop<<16, asrc<<20, adst<<24)                                                               | `SDL_blendmode.js` |
| `SDL_SetRenderTarget(texture)` resets viewport to the texture and drops the clip; back to NULL restores the window view                                 | `SDL_render.js`    |
| `SDL_RenderClear` ignores clip and viewport                                                                                                             | `SDL_render.js`    |
| Lines: Bresenham points; consecutive segments draw their joint once                                                                                     | `SDL_render.js`    |
| `SDL_CreateTextureFromSurface`: ARGB8888 when the surface has alpha or a colour key (key → alpha 0, texture BLEND), else RGB888                         | `SDL_render.js`    |
| `SDL_GetRendererInfo.texture_formats[0]` is ARGB8888 — the DISPLAY buffer format (`SDL20Video.h:38–45`)                                                 | `SDL_render.js`    |
| `SDL_RenderReadPixels` rect is in target pixels, intersected with the viewport                                                                          | `SDL_render.js`    |
| Textures are non-premultiplied RGBA8, nearest sampling; colour/alpha mod multiply the texel                                                             | both backends      |

## Deviations (each recorded in the file header)

- Engine importers build plain `Sprite2D` objects instead of calling `CreateSprite`;
  the driver adopts them through `SDLTextureSprite2D.forSprite` (same pixels, palette,
  colour key and render flags). Font glyph sprites became real `Sprite2D`s with the RGBA
  format they hold (`Font.cpp:128–133` passes a format to `CreateSprite`).
- `SDL_Delay` is a no-op; `SDL_PollEvent` drains the queue the platform fills
  (`@grb/platform-web/sdl-input`).

## Input

Under the SDL driver (the `apps/game` default) the host's own input listeners stand down. `sdl-input.js` turns host
keyboard, mouse, wheel and enter/leave into `SDL_Event`s (logical coordinates, button
auto-capture, unshifted `keysym.sym` plus physical `scancode`, `SDL_TEXTINPUT` after a
printable key while text input is on, key-ups on focus loss). Explicit
`SDL_CaptureMouse` (`EventMgr.cpp:259–274`) maps to Pointer Events capture of the canvas
for the latest press (`canvasMouseCapture`, `platform-web/video.js`); a press already
released by the time the engine polls it needs no capture. `SDLVideoDriver::PollEvents`
runs inside `SwapBuffers` and the ported `ProcessEvent` chain (`SDL20Video.cpp:829–1018`
→ `SDLVideo.cpp:149–258`, `TranslateKeycode`, `BlocksEvents`) dispatches to `EventMgr`;
`WindowManager` routes to CHU windows and `gameWin`'s `GameControl`. Upstream reads
`SDL_GetModState()` when an event is processed, not when it was queued. `core->` state the
driver needs (game control, movie player, AskAndExit, pause, music, config) arrives
through the driver's `core` seam. Live AR0601: click-to-move, HUD buttons and keymap
hotkeys (`j` journal) work through SDL alone. Not ported: `ProcessControllerEvent`,
`ProcessAxisMotion`, touch/gesture branches (no pads or touch devices reported).

SDL behaviour the input path keeps (round r1330):

- Wheel: the host is SDL's web backend (`Emscripten_HandleWheel`): 100 pixels, 3 lines or
  1/80 page make one step, y negated. `sendMouseWheel` is `SDL_SendMouseWheel`
  (SDL_mouse.c, 2.0.18+): per-axis float accumulation reset on a direction flip, whole
  steps in `wheel.x/y`, raw deltas in `preciseX/Y`, an event for every non-zero delta.
  GemRB reads the integer steps (`SDL20Video.cpp:903–925`, incl. its `unitIsPixels` hack).
- Mouse buttons: only DOM buttons 0–2 (`Emscripten_HandleMouseButton` ignores the rest).
- Event queue: bounded at `SDL_MAX_QUEUED_EVENTS` (65535); a full queue refuses the push
  with "Event queue is full", logged once per full episode.
- The clipboard: `SDL_HasClipboardText`/`SDL_GetClipboardText` stay empty — browsers hand
  over clipboard text only inside a `paste` event, which fires after the Ctrl+V keydown
  GemRB reads the clipboard on, so the Ctrl+V / middle-click paste branches stay no-ops.
  Pasting into a text-input-active view works instead the desktop way: the host `paste`
  event becomes one `SDL_TEXTINPUT` (SDL_SendKeyboardText, clamped to 31 bytes) in
  `sdl-input.js`.

- `blitVideoBufferScaled` (host camera zoom, decisions r1102) is a scaled
  `BlitSpriteNativeClipped`.
- `resize` (fluid stage) = `SDL_SetWindowSize` + `SDL_RenderSetLogicalSize` + a new
  scratch buffer.

## The Pixi backend

GemRB's `srcBlender`, `dstBlender`, `oneMinusDstBlender` and `stencilAlphaBlender`
(`SDL20Video.cpp:40–58`) are arbitrary factor pairs. Pixi's named blend modes do not
cover them, but `GlStateSystem.setBlendMode` reads an open `blendModesMap` and applies
an entry with `blendFuncSeparate`/`blendEquationSeparate` (pixi.js
`GlStateSystem.mjs:147–167`). `render/pixi.js` registers each decomposed SDL mode there as
`sdl-<factors>`, so every mode is exact. Each SDL draw is a Pixi `Mesh` with one shader
(texel × vertex colour, non-premultiplied, the SDL GLES2 math); meshes queue per target
and render at SDL's flush points (target switch, texture update/destroy, readback,
clear, present). The clip rect is a shader scissor: fragments outside the clip box are
discarded on `gl_FragCoord`, the same pixel set `glScissor` keeps.

## Backend parity

A browser probe (one SDL op sequence: clears, NONE/BLEND/ADD/MOD fills, a Bresenham line,
a static texture with a composed DST blender and a horizontal flip into a render target,
a scaled vertically-flipped copy with colour/alpha mod under a clip, ADD copy, MOD
points, BLEND raw geometry) reads back the screen and the render target on all three
backends. Result (2026-11-28, Chromium): software, raw WebGL2 and Pixi are byte-identical.
Two rules had to match the GPU first: the software rasterizer uses the top-left fill rule
for triangle edges, and untextured GL draws sample a 1×1 white texture so a render
target's own texture is never on a sampler (WebGL refuses that feedback loop).
The older `pixi-video.js` driver (Pixi display objects, approximate blends) stays as a
separate option.
