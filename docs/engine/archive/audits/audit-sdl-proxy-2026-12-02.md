# SDL proxy audit — 2026-12-02

Goal (owner): the engine's SDL driver (`plugins/SDLVideo/SDL20Video.js`,
`SDLVideo.js`, `SDLSurfaceSprite2D.js`) should be GemRB's SDL20VideoDriver
**unchanged**. Every web-specific difference belongs in `@grb/sdl`, which plays the
part of libSDL2, or in the platform adapters (`platform-web/sdl-video.js`,
`sdl-input.js`). This report is the record (AGENTS.md rule 20). It is written before
the fixes.

Reference for host-seam semantics: SDL2's own Emscripten backend is the closest
real "libSDL2 in a browser". Where the shim needs a browser rule, we use what that
backend does. For example, `SDL_SetWindowTitle` sets the document title,
`SDL_SetWindowGrab` has no confinement, and visibility changes become
SHOWN/HIDDEN events.

## Method

1. Surface check: every `SDL.*` name the engine references (216 names) was resolved
   against a live `createSDL()`. Nothing is missing (probe `grb-tmp/sdl-surface-check.mjs`).
2. Read the shim modules (`index.js`, `SDL_events.js`, `SDL_render.js`) and the web
   adapters against SDL2 2.30 semantics and the GemRB call sites.
3. Listed every "Deviation" / host seam in the engine's SDL driver and asked whether the shim
   could absorb it.

## Findings

| #   | Sev | Where                                                   | Finding                                                                                                                                                                                                                                                                                                                                                                         | Fix                                                                                                                                                                                                                                                                   |
| --- | --- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | P1  | `sdl/index.js` SDL_CaptureMouse; web adapters           | No host hook, so every press logged `SDL_CaptureMouse is not supported` (`EventMgr.cpp:259–274`).                                                                                                                                                                                                                                                                               | Done earlier this session: pointer capture (`canvasMouseCapture`).                                                                                                                                                                                                    |
| S2  | P1  | `platform-web/sdl-input.js` key + paste                 | Ctrl+V never reaches GemRB's own paste (`SDL20Video.cpp:1015–1027`). `SDL_HasClipboardText` is always 0. The keydown handler calls `preventDefault()` on Ctrl+V, which also suppresses the browser `paste` event on Windows/Linux, so paste does nothing there. On macOS, a host stand-in turns Cmd+V into a synthetic `SDL_TEXTINPUT` that upstream never produces (rule 13).  | The shim keeps a clipboard mirror (`SDL_HasClipboardText`/`SDL_GetClipboardText`/`SDL_SetClipboardText`). The host lets the paste happen, fills the mirror, then delivers the held Ctrl+V keydown so the driver's own branch runs. The TEXTINPUT stand-in is deleted. |
| S3  | P2  | `platform-web/sdl-video.js`                             | The refresh rate is sampled asynchronously, but `createDisplay` runs synchronously, so `SDL_GetCurrentDisplayMode` reports 0 at `CreateSDLDisplay` (`SDL20Video.cpp:241–249`). GemRB then logs "Unable to fetch refresh rate" and returns before `SDL_StopTextInput`. `Interface.cpp:1006–1010` falls back to the unscaled scroll speed. Real SDL knows the rate at that point. | Await a bounded rAF sample (falling back to 0 after a timeout) before `createDisplay`.                                                                                                                                                                                |
| S4  | P2  | `sdl/SDL_render.js`, `render/*.js`; `SDL20Video.js:301` | `SDL_HINT_RENDER_SCALE_QUALITY` is stored but ignored: every texture samples NEAREST. The driver passes `this.scaleQuality ?? "0"` instead of `core->config.ScaleQuality` (`SDL20Video.cpp:111`, default `"best"`, `InterfaceConfig.h:110`), because the `core` seam is only installed after the display is created.                                                            | The texture scale mode comes from the hint at creation (SDL_render.c `SDL_GetScaleMode`: 0/nearest → nearest, else linear). Backends honour it. The driver reads `coreConfig().ScaleQuality`. `createSDLVideo` installs the config before `init()`.                   |
| S5  | P2  | `SDL20Video.js` init                                    | `SDL20VideoDriver::Init`'s gamepad block (`SDL20Video.cpp:88–106`) is omitted even though the shim implements every call it makes.                                                                                                                                                                                                                                              | Port it verbatim. With no pads, `SDL_NumJoysticks()` is 0.                                                                                                                                                                                                            |
| S6  | P3  | `sdl/index.js` SDL_ShowCursor                           | The toggle is ignored and the query (`SDL_QUERY`) is unsupported. The browser arrow is hidden by host CSS instead of by GemRB's `SDL_ShowCursor(SDL_DISABLE)` (`SDLVideo.cpp:60`).                                                                                                                                                                                              | `showCursor` host hook (canvas cursor style) plus SDL return semantics.                                                                                                                                                                                               |
| S7  | P3  | `sdl/index.js` SDL_SetWindowTitle                       | The title is stored only. SDL's Emscripten backend sets the document title.                                                                                                                                                                                                                                                                                                     | `setWindowTitle` host hook.                                                                                                                                                                                                                                           |
| S8  | P3  | `sdl/SDL_render.js` SDL_RenderGeometryRaw               | `xy_stride`/`color_stride` are ignored, so a non-packed caller would be misread silently. GemRB passes packed (8, 4).                                                                                                                                                                                                                                                           | Honour the strides for typed-array input.                                                                                                                                                                                                                             |
| S9  | P3  | `platform-web/sdl-video.js` `video.resize`              | A host convenience reaches into driver internals (`screenSize`, `scratchBuffer`) to change the mode after `createDisplay`. Upstream creates the display at the configured size (`Video::CreateDisplay`).                                                                                                                                                                        | `createSDLVideo(canvas, { width, height })` creates the display at the host's mode, and `resize` is deleted.                                                                                                                                                          |

## Verified as matching (no change)

- Event queue bound 65535 and refusal (`SDL_events.c`). Wheel accumulation (`SDL_SendMouseWheel`).
  `SDL_PollEvent` copies into the caller's struct.
- Render state rules: target switch saves/restores the default view; `RenderClear` ignores the clip;
  logical-size letterbox; line method POINTS; `RenderReadPixels` rect in target pixels with skip offsets;
  `CreateTexture` default blend from the alpha format; `RenderCopyEx` refuses rotation (GemRB passes 0).
- `SDL_SetWindowGrab` without confinement: same as SDL2's Emscripten backend (no `SetWindowMouseGrab`).
- `SDL_GetWindowWMInfo` → 0. The KMSDRM soft-fullscreen block (`SDL20Video.cpp:139–165`) stays omitted:
  it is dead on any non-KMSDRM build, and porting it needs `CalculateCustomFullscreen`. It is recorded as the only remaining
  SDL-side omission in the driver.
- Window events: GemRB only acts on ENTER/LEAVE/MINIMIZED/RESTORED. SDL's Emscripten backend never sends
  MINIMIZED/RESTORED (visibility becomes SHOWN/HIDDEN, which GemRB ignores), so not sending them is faithful.

## Out of scope (engine structure, not the SDL proxy)

- `SDLTextureSprite2D.forSprite` adoption of engine-built sprites (`SDLSurfaceSprite2D.js` header).
- `blitVideoBufferScaled` host-requested seam (decisions r1102).

## Round 2 (2026-12-02, same day)

Owner directive: the proxy must supply **all** the input and output the literal driver
needs, quirks included (AGENTS.md rule 23). This pass looked at data shapes and at
capability sources the browser offers but the proxy never wired.

| #   | Sev | Where                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                      | Fix                                                                                                                                                                                                           |
| --- | --- | -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S10 | P1  | `sdl/index.js` SDL_PollEvent                 | The driver reuses one `currentEvent` (`SDLVideo.cpp:50`). `Object.assign` copied only the new member, so earlier members stayed. `(event.button ?? event.motion).which` then read a **stale button** on a motion event. C reads the shared union bytes instead. Upstream also reads `event.jdevice.which` on CONTROLLERDEVICE events, `event.tfinger.pressure` on MULTIGESTURE and `event.key.keysym.sym` on every event, all union aliases. | A byte-exact 56-byte `SDL_Event` union. `SDL_PushEvent` encodes the member for the event type, and `SDL_PollEvent` copies the bytes and exposes every member as a view over them.                             |
| S11 | P2  | `sdl/index.js` SDL_PushEvent                 | No `timestamp` (SDL_PushEvent stamps `SDL_GetTicks()`). `key.state`/`button.state` were never set (SDL_PRESSED/RELEASED).                                                                                                                                                                                                                                                                                                                    | Set by the union encoder from the event type.                                                                                                                                                                 |
| S12 | P2  | `sdl` touch API, `platform-web/sdl-input.js` | Touch had no source. `SDL_GetNumTouchDevices` was 0 and no FINGER*/MULTIGESTURE events were sent. A touch reached GemRB as the browser's compatibility mouse events with `which=0`, so the ported touch path (`SDL20Video.cpp:758–776, 876–916`) and its `SDL_TOUCH_MOUSEID` filter never ran.                                                                                                                                               | SDL_touch.c in the proxy (`sendTouch`/`sendTouchMotion`, finger state, touch→mouse with `SDL_TOUCH_MOUSEID`), SDL_gesture.c's multigesture inside `SDL_PushEvent`, and touch pointer events in the adapter.   |
| S13 | P2  | `sdl` game-controller API, platform-web      | Gamepads had no source. `SDL_NumJoysticks` was always 0, so the ported `Init` block and `ProcessControllerEvent` (`SDL20Video.cpp:88–110, 777–860`) never ran.                                                                                                                                                                                                                                                                               | Proxy joystick table + controller API. A `sdl-gamepad.js` adapter reads the browser Gamepad API ("standard" mapping) at `SDL_PumpEvents` (inside `SDL_PollEvent`), as SDL's Emscripten joystick backend does. |

| S14 | P2 | `SDL20Video.js` FINGER branch, `getTouchFingers` | Exposed by S10's C floats. `fingers[i].x/y/deltaX/deltaY` are `int` in C (`ScreenEvent`, `EventMgr.h:99–100`), so `tfinger.x * screenSize.w` (float × int) is computed in float and **truncated** on assignment (`SDL20Video.cpp:877–880, 767–768`). The port kept the fraction. | `Math.trunc(Math.fround(product))` at those assignments. The float pins (`pressure`, `dTheta`, `dDist`, `preciseY`) now expect C float values. |

After S10, the driver's JS workarounds for union reads went back to upstream's literal
code: `event.key.keysym.sym` (`SDLVideo.cpp:152`), `event.button.which` and
`event.button.button` (`SDL20Video.cpp:992, 1002`). Tests that call `processEvent` directly
build their events with `makeSDLEvent` (the union) instead of plain objects.

Checked, not changed: the WebGL context is opaque, not premultiplied and keeps its drawing
buffer (correct for an SDL window). The blend factor decomposition for NONE/BLEND/ADD/MOD
matches SDL 2.30. The MUL alpha factors (`DST_ALPHA, ONE_MINUS_SRC_ALPHA`) could not be
re-verified without SDL sources in `_blobs_`, so it stays as-is and is flagged for the next
pass that has SDL2's `SDL_render.c` at hand.
