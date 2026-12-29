# SDL compatibility layer — GemRB's SDL 2 driver on a JS SDL2

[Executable tests](../../test/runtime/sdl-compatibility.test.js) · [Boot order](boot-order.md) · [Platform interface](../../../../docs/engine/platform-interface.md) · [Specification](../index.md)

Status: **law, verified against `_refs_/gemrb-master/gemrb`**. What the port implements is
not restated here ([port files](../../../../docs/engine/port-files.md)); § Input names the event branches the
ported driver does not have, and the senders that are there follow `SDL_mouse.c` /
`SDL_keyboard.c` (2026-12-12, r2320).

## Idea

GemRB draws through `plugins/SDLVideo`, which calls libSDL2. The engine ports that
plugin mechanically (`packages/engine/src/plugins/SDLVideo/`) and receives the SDL2 API
as one injected namespace object (`plugins/SDLVideo/SDL.js`, `setSDL`). The platform
supplies the API: `packages/sdl` (`@gemrb-js/sdl`). C++ calls stay as `SDL.SDL_RenderCopyEx(…)`
in the same order with the same arguments, so drawing behaviour comes from the copied
code, not from a hand-written driver.

```
engine Video (core/Video/Video.js)
  └─ SDLVideoDriver  (SDLVideo.cpp)          ← mechanical port
      └─ SDL20VideoDriver (SDL20Video.cpp)    ← mechanical port, OPENGL_BACKEND=None
          └─ SDL API object  (@gemrb-js/sdl)       ← platform: SDL_render.c semantics
              ├─ render/webgl.js     (raw WebGL2, browser default)
              ├─ render/pixi.js      (PixiJS v8 WebGL2, opt-in `&sdl=pixi`)
              └─ render/software.js  (CPU, Node + tests — the reference)
```

## Which upstream branch

`OPENGL_BACKEND` defaults to `None`: `SET(OPENGL_BACKEND "None" CACHE STRING …)` sits in
the build's top-level `CMakeLists.txt:53`, one level above the `gemrb/` root this page
cites from (`../CMakeLists.txt:53` = `_refs_/gemrb-master/CMakeLists.txt:53`; the value
is validated by `../cmake/Helpers.cmake:287–299`). Everything under `gemrb/` only _tests_ it
(`CMakeLists.txt:29–31` for the shader bundle, `plugins/SDLVideo/CMakeLists.txt:15–30`
for the GL sources). So the default build compiles the `#else` of every
`#if USE_OPENGL_BACKEND`, and that is the branch this port mirrors:

- Stencils: scratch buffer cleared, sprite copied, stencil copied with
  `stencilAlphaBlender` (dst alpha ×= 1 − stencil alpha), scratch copied to the target
  (`SDL20Video.cpp:402–433`). Only the alpha channel is a stencil; `Map::DrawStencil`
  dithers into alpha for this reason (`core/Map.cpp:2357`).
- GREY/SEPIA/COLOR_MOD/ALPHA_MOD of paletted sprites: palette reshading in
  `SDLSurfaceSprite2D::PrepareForRendering` (`SDLSurfaceSprite2D.cpp:200–237`). RGBA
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
  (`@gemrb-js/sdl/web`).

## Input

The editable text container sends its screen bounds before starting input on
focus, keypress and text entry (`TextContainer.cpp:830–837,865–866,945–946`).
The SDL driver converts both corners with the window target active and then
restores the previous target. A resize reprojects the rectangle
(`SDL20Video.cpp:988–992,1069–1085`). The proxy passes window coordinates to
the video hook. The web adapter can place the IME when the canvas has an
EditContext. Without one, text entry still works with platform positioning.

Under the SDL driver (the `apps/game` default) the host's own input listeners stand down. `web/input.js` turns host
keyboard, mouse, wheel and enter/leave into `SDL_Event`s (logical coordinates, button
auto-capture, unshifted `keysym.sym` plus physical `scancode`, `SDL_TEXTINPUT` after a
printable key while text input is on, key-ups on focus loss). Explicit
`SDL_CaptureMouse` (`EventMgr.cpp:259–274`) maps to Pointer Events capture of the canvas
for the latest press (`canvasMouseCapture`, `web/canvas.js`); a press already
released by the time the engine polls it needs no capture. `SDLVideoDriver::PollEvents`
runs inside `SwapBuffers` and the ported `ProcessEvent` chain (`SDL20Video.cpp:864–1061`
→ `SDLVideo.cpp:143–274`, `TranslateKeycode`, `BlocksEvents`) dispatches to `EventMgr`;
`WindowManager` routes to CHU windows and `gameWin`'s `GameControl`. Upstream reads
`SDL_GetModState()` when an event is processed, not when it was queued. `core->` state the
driver needs (game control, movie player, AskAndExit, pause, music, config) arrives
through the driver's `core` seam. Live AR0601: click-to-move, HUD buttons and keymap
hotkeys (`j` journal) work through SDL alone. `ProcessControllerEvent`
(`SDL20Video.cpp:788–862`), `ProcessAxisMotion` (`SDLVideo.cpp:276–344`) and the
touch/gesture branches are ported and pinned headlessly (`r1337-sdl-gamepad`,
`r1926-sdl-axis-motion`, `r1338-sdl-touch`); no pad or touch device has been tried live.

The pad's virtual cursor is the driver's own state, not SDL's, and two laws keep it
alive (INPT-1/INPT-4, [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-event-input-handlers-2026-12-14.md)):
`ConfigurePointer` (`SDLVideo.cpp:348–351`) forwards straight to
`gamepadControl.ConfigurePointer` (`GamepadControl.cpp:7–13` — speed = value /
`JOY_SPEED_MOD` 500, accel = value / 100, both dead zones), the driver keeps no copy of
its own; and every `SDL_MOUSEMOTION` first re-syncs that cursor with
`gamepadControl.SetGamepadPosition(x, y)` while `SDL_NumJoysticks() > 0`
(`SDLVideo.cpp:227–231`). Without the forwarding `GetPointerSpeed()` stays 0 and the left
stick never moves the cursor; without the re-sync the first stick nudge jumps the pointer
to wherever the pad last left it. `Interface::SetupInputStatics` is the caller
(`Interface.cpp:326`, `GamepadPointerSpeed`/`…Accel`/`…LDeadZone`/`…RDeadZone`). Pinned by
`r1337-sdl-gamepad` and `r1926-sdl-axis-motion`.

Key events narrow to GemRB's `KeyboardKey` = `unsigned short` (`EventMgr.h:90`, `:118`) at
both places C++ does the conversion: `EventMgr::CreateKeyEvent` (`EventMgr.cpp:416–435`)
and the driver's `SDL_GetKeyFromScancode` character restamp (`SDLVideo.cpp:219`).
`SDL_Keycode`'s scancode-masked values therefore arrive as their low 16 bits
(`SDLK_KP_5` 1073741917 → 93): the printable test (`key >= ' ' && key < GEM_LEFT`), the
text-input swallow (`SDLVideo.cpp:214–219`) and the `(mod << 16) | keycode` hotkey table
(`EventMgr.cpp:205–206`) see what upstream sees. Held to 16 bits anywhere else (e.g. the
full `SDL_Keycode` in a hotkey registration) and the key silently stops matching. Pin:
`gui-eventmgr`, `sdl20-input` (INPT-2).

SDL behaviour the input path keeps (round r1330):

- Wheel: the host is SDL's web backend (`Emscripten_HandleWheel`): 100 pixels, 3 lines or
  1/80 page make one step, y negated. `sendMouseWheel` is `SDL_SendMouseWheel`
  (SDL_mouse.c, 2.0.18+): per-axis float accumulation reset on a direction flip, whole
  steps in `wheel.x/y`, raw deltas in `preciseX/Y`, an event for every non-zero delta.
  GemRB reads the integer steps (`SDL20Video.cpp:911–933`, incl. its `unitIsPixels` hack).
- `SDL_Event` is a byte-exact C union (`SDL_event_union.js`, SDL 2.30, 56 bytes).
  `SDL_PushEvent` encodes the type's member, stamps `SDL_GetTicks()` and sets the press
  `state`. `SDL_PollEvent` turns the caller's event into views over one buffer, so union
  aliases read as in C (`event.jdevice.which`, `event.key.keysym.sym` on any event) and a
  reused event never keeps stale members. Floats are C floats. `makeSDLEvent()` builds one
  for tests (a module export of `SDL_event_union.js`, not a member of the `createSDL()`
  object).
- Touch: FINGERUP reports the finger's last position (`SDL_SendTouch`: `finger->x/y`) and
  finger events carry the window id (r2321).
- Touch: the adapter feeds touch pointers as SDL touch device 1 (`Emscripten_HandleTouch`:
  pointer id = finger, coordinates normalized to the canvas, pressure 1) and cancels the
  browser's compatibility mouse events. The proxy runs SDL_touch.c: finger state for
  `SDL_GetNumTouchFingers`/`SDL_GetTouchFinger`, a mouse for the first finger with
  `which = SDL_TOUCH_MOUSEID` (`SDL_HINT_TOUCH_MOUSE_EVENTS`, default on), unchanged
  motion dropped. It also runs SDL_gesture.c's multigesture inside `SDL_PushEvent`.
- Game controllers: `web/gamepad.js` reads the Gamepad API inside `SDL_PumpEvents` (which
  `SDL_PollEvent` runs) while the joystick subsystem is up. Every pad is a game controller:
  SDL2 for Emscripten has one mapping, the `default,Standard Gamepad,…` line under
  `#ifdef SDL_JOYSTICK_EMSCRIPTEN` (`SDL_gamecontrollerdb.h`), which
  `SDL_PrivateGetControllerMapping` uses for any joystick without its own, so
  `SDL_GameControllerName` is "Standard Gamepad". Axes are `(Sint16)(v * 32767)`, the
  triggers map button→axis (0/32767), and the buttons follow the standard layout. A pad
  state is read when its timestamp changed or is 0. Devices appear only after the browser
  exposes them (first button press). CONTROLLERDEVICEADDED carries the device index and
  REMOVED the instance id. `SDL_GameControllerInit` announces controllers already attached.
  A removal first recenters an opened controller (`RecenterGameController`: button-ups,
  non-zero axes to 0), then REMOVED goes out for any removed joystick while the
  game-controller subsystem is up. Axis and button events go to opened controllers only;
  `SDL_GameControllerGetButton/GetAxis` read the last values sent (r2321). Pinned by
  `packages/sdl/test/web-gamepad.test.js:97–121`: a pad that reports **no** mapping
  (`mapping: ""`) still opens as a game controller, `SDL_GameControllerName` answers
  `"Standard Gamepad"` (`EMSCRIPTEN_DEFAULT_MAPPING_NAME`,
  `packages/sdl/src/web/gamepad.js:45`), and button 1 becomes
  `SDL_CONTROLLER_BUTTON_B`. The header itself is Emscripten's, not this tree's; the adapter
  cites the one mapping line rather than shipping it.
- Subsystems (r2321, `SDL.c`): reference counted per flag (`SDL_SubsystemRefCount`,
  saturating at 255), in SDL's init order (EVENTS, TIMER, VIDEO, AUDIO, JOYSTICK,
  GAMECONTROLLER) and quit order. VIDEO, AUDIO and JOYSTICK imply EVENTS; GAMECONTROLLER
  implies JOYSTICK. `SDL_WasInit` answers per flag (0 asks about everything). A real video
  init starts text input; a real audio quit closes every open device; a real joystick quit
  forgets the devices (the pad pump enumerates them again on the next init).
- One SDL per page (r2321): `apps/game` creates one `createSDL()` with its logger.
  `createSDLAudio({ SDL })` and `createSDLVideo(canvas, { SDL })` attach to it, the video
  side through `setVideoHost()` (canvas, backend, refresh rate, fullscreen, capture, cursor,
  title, event pump). GemRB links one libSDL2, so audio and video share one tick base, one
  subsystem table and one error string.
- Mouse buttons: only DOM buttons 0–2 (`Emscripten_HandleMouseButton` ignores the rest).
- Senders (r2320, [audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-sdl-web-adapters-2026-12-12.md)): the adapter calls the
  functions a video backend calls and the proxy keeps SDL's bookkeeping.
  `sendMouseMotion` is `SDL_PrivateSendMouseMotion` (absolute): `xrel/yrel` against the last
  position (0 on the first), a motion that does not move the mouse is dropped, `state` is
  SDL's button mask. `sendMouseButton` is `SDL_PrivateSendMouseButton`: a redundant state is
  dropped, `clicks` counts presses within `SDL_MOUSE_DOUBLE_CLICK_TIME` (500 ms) and
  `_RADIUS` (32 px), capped at 255, and x/y are SDL's stored mouse position (the adapter
  sends a motion to the press point first). `SDL_GetMouseState` reads that state. Wheel
  events carry `mouseX/mouseY` (the stored position) and `windowID`.
- Keyboard: `sendKeyboardKey(state, scancode, sym, mod)` keeps `SDL_GetKeyboardState`
  (512 scancodes); repeat is a press of a key already down, a release of a key that is not
  down and scancode 0 are dropped. The backend syncs `mod` from the host per event, with
  left/right bits from which modifier keys are held. `resetKeyboard` (`SDL_ResetKeyboard`,
  window blur) releases every held key and clears its modifier bit; lock bits stay.
- Text: `sendKeyboardText` is `SDL_SendKeyboardText`: posted only while text input is on,
  dropped when the first byte is a control character, split into 31-byte pieces on UTF-8
  boundaries. The adapter types one code point per keydown (astral characters included),
  except Ctrl or Cmd shortcuts; Ctrl+Alt (AltGr) types. `SDL_InitSubSystem(SDL_INIT_VIDEO)`
  starts text input as `SDL_VideoInit` does; GemRB stops it in `CreateSDLDisplay` once the
  refresh rate is known (`SDL20Video.cpp`, port :423).
- Window events: `sendWindowEvent` drops ENTER/LEAVE when `SDL_WINDOW_MOUSE_FOCUS` already
  matches and FOCUS_GAINED/LOST when `SDL_WINDOW_INPUT_FOCUS` does. The adapter listens to
  `mouseenter`/`mouseleave` (motion to the crossing point first, `Emscripten_HandleMouseFocus`)
  and window `focus`/`blur` (`Emscripten_HandleFocus`: blur resets the keyboard, then
  FOCUS_LOST). Events carry the window id (`SDL_GetWindowID`, first window 1).
- Errors: one `SDL_GetError` string per process, as in SDL. An instance created without
  `log` installs a `console.error` hook rather than clearing the hook (rule 12).
- Event queue: bounded at `SDL_MAX_QUEUED_EVENTS` (65535); a full queue refuses the push
  with "Event queue is full", logged once per full episode.
- The clipboard: `@gemrb-js/sdl` keeps a mirror of the system clipboard that the host feeds
  from `paste`/`copy`/`cut` events (`setClipboardMirror`). A browser hands clipboard text
  over only in the `paste` event that follows the Ctrl+V keydown, while GemRB reads
  `SDL_GetClipboardText` on that keydown (`SDL20Video.cpp:1041–1050`). So `web/input.js`
  holds the Ctrl+V `SDL_KEYDOWN` until its paste event has filled the mirror (or the
  task ends without one) and then delivers it, and the driver's own paste branch runs
  as on desktop SDL. No synthetic `SDL_TEXTINPUT` is made. GemRB tests only `KMOD_CTRL`, but
  a Mac browser fires paste for Cmd+V and never for Ctrl+V. So on macOS, Cmd+V is
  delivered as that same Ctrl+V keydown (GUI bits replaced by `KMOD_LCTRL`, also in
  `SDL_GetModState`). Nothing else is remapped.
- `SDL_ShowCursor` drives a host hook (the canvas cursor style). `SDL_SetWindowTitle` sets
  the page title, as SDL's Emscripten backend does.
- Pixels are converted a 32-bit word at a time when both layouts have whole-byte channels, and through a table of
  colors when the picture has a palette (PIXELWORDS-1); any other layout goes channel by channel. The bytes are equal.
- A texture gets the byte order of its surface when textures can have it (`ARGB8888`, `ABGR8888`, `RGB888`), as in SDL
  (`SDL_CreateTextureFromSurface`), so new pixels need no conversion (TEXFORMAT-1). A river that is a film took 60 ms of each second without it, 6 with it.
- `SDL_HINT_RENDER_SCALE_QUALITY` picks each texture's scale mode at creation
  (`SDL_GetScaleMode`: unset/0/nearest → nearest, 1/linear, 2/best → linear). GemRB
  sets it from `core->config.ScaleQuality` (default `best`), so `createSDLVideo`
  installs the config before `Init`.
- The display is created at the host's video mode (`createSDLVideo` `width`/`height`),
  with the refresh rate measured from `requestAnimationFrame` beforehand (bounded, 0 if
  rAF stalls). A hidden page waits until it is visible before sampling: at 0 Hz GemRB's
  `CreateSDLDisplay` returns before its `SDL_StopTextInput` (`SDL20Video.cpp:248–256`), and
  text input would stay on (r2321, SWA-20). Where no rate can be measured, the driver is told 60 Hz (LETTERKEYS-1).

- `blitVideoBufferScaled` (host camera zoom, decisions r1102) is a scaled
  `BlitSpriteNativeClipped`.

## Proxy surface and its gaps

Rule 23 asks the proxy for **every capability the ported driver calls**, and
that is checkable instead of asserted: `packages/engine-docs/test/runtime/sdl-compatibility.test.js`
scans `plugins/SDLVideo` + `plugins/SDLAudio` (16 files today) for `SDL.SDL_x(` and
`SDL.SDL_X` and finds 95 calls and 82 constants on a bare `createSDL()` object — none
missing. Those counts are measurements, not a contract: the test asserts the closure
(every name the driver uses is present) and only floor-checks the size. Existence is the law here; each function's SDL semantics are pinned
by the proxy's own suite under `packages/sdl/test`.

**One family of SDL2's API is not supplied**: the `SDL_GL_*` set — only the
`SDL_WINDOW_OPENGL` flag exists. That matches the branch the port mirrors — the
`#else` of `USE_OPENGL_BACKEND` (§ _Which upstream branch_) — so the ported paths never
ask, and nothing in `plugins/SDLVideo` reads an `SDL_GL_*` name.

**`SDL_Quit` is supplied** (since 2026-12-14): it is `SDL_QuitSubSystem` over
the whole init set, innermost first (`SDL.c`), and the instance's refcount table
(`packages/sdl/src/index.js:226–239`, a `Uint8Array(32)` indexed by the flag's most
significant bit and saturating at 255) makes it idempotent and re-openable. GemRB's driver never calls it, so it is a host
convenience rather than a driver need; `packages/sdl/test/sdl-quit.test.js`
pins the contract.

**Two host hooks are optional, and absence is a refusal rather than a silent
no-op.** `SDL_SetWindowFullscreen` without `host.setFullscreen`, and
`SDL_CaptureMouse` without `host.captureMouse`, return `-1` and set
`SDL_GetError()` to `"<name> is not supported"` (`SDL_Unsupported`,
`packages/sdl/src/SDL_error.js:42–43`, used at `packages/sdl/src/index.js:597`
and `:600`). Both are harmless in the driver as written: `SDL_SetWindowFullscreen`
is only acted on when it returns `GEM_OK` (`SDL20Video.cpp:1158–1167`), and the
`SDL_CaptureMouse` return is ignored outright (`:1197`), so a refused capture
simply leaves the canvas uncaptured. The `SDL_CaptureMouse` message is pinned by
`packages/sdl/test/r1345-sdl-error-paths.test.js:110`.

The same test pins the headless contract behind "`createSDL()` without hooks
keeps Node runs working": no host, no logger, no video, no audio → `SDL_GetError()`
empty, `SDL_WasInit(0) == 0`, `SDL_NumJoysticks() == 0`, an empty clipboard,
`SDL_CreateWindow` refuses with "Video subsystem has not been initialized"
until `SDL_Init(SDL_INIT_VIDEO)` — after which the dummy driver hands out a
window and a software renderer whose clear/present are no-ops — and a pushed
`SDL_Event` round-trips through `SDL_PollEvent` with its union aliases intact
(`event.jdevice.which` reads the same bytes as a key event's modifiers).

## The Pixi backend

GemRB's `srcBlender`, `dstBlender`, `oneMinusDstBlender` and `stencilAlphaBlender`
(`SDL20Video.cpp:42–60`) are arbitrary factor pairs. Pixi's named blend modes do not
cover them, but `GlStateSystem.setBlendMode` reads an open `blendModesMap` and applies
an entry with `blendFuncSeparate`/`blendEquationSeparate`; `render/pixi.js:10–12` states
that contract and `render/pixi.js:95` registers each decomposed SDL mode in
`blendModesMap` as `sdl-<factors>`, so every mode is exact. Each SDL draw is a Pixi `Mesh` with one shader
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
The older `pixi-video.js` and `canvas-video.js` drivers (approximate blends, their own host
input path) were retired in r2324; the SDL driver is the only one
([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-host-input-drivers-2026-12-12.md)).

## Pixel density

`createSDL({ density: 2 })` gives the window and its render targets two real pixels for every one the
driver asks for, as a high-DPI window does in SDL. Sizes, the viewport, the clip rectangle and the
pointer stay in the driver's units; the WebGL backend multiplies them. A texture may have a dense
twin (`setDensePixels`), which is drawn instead of the plain pixels and survives
`SDL_ConvertSurfaceFormat`. Reading pixels back averages them to the driver's size, so save pictures
keep theirs. At density 1 nothing changes.

A copy at its own size is exact at every density: the four real pixels of a game pixel are equal, whatever scale
mode the texture has. Only a scaled copy, as in a zoomed world, is smoothed (DENSEBLUR-1).

`setPixelDensity` changes it in the middle of a game. Render targets are made anew with the picture they
held, and every texture that has a dense twin is filled again: with the twin when the density is above 1 and
the twin's own `shown` agrees, else with the plain pixels. Letters follow **Sharp text and lines** that way,
while enlarged pictures show from the first upload at a density above 1 on: with `once`, `setDensePixels`
lets go of the twin when the texture has it, and the density no longer changes that texture. `presented` counts the pictures shown, so that a
filter does not work on the same one twice.

`SDL_SetTextureShade` is another host seam: a texture that is drawn grey or brown, by the shader, in all three
backends. The driver uses it for the grey of a pause
([rendering.md](../presentation/rendering.md#grey-and-sepia-pause-time-stop-dreams)).

The software and Pixi backends have density 1 only. Pinned
by `packages/sdl/test/density.test.js`, `web-font-face.test.js` and `web-input.test.js`.

## Audio (r1698)

`plugins/SDLAudio` calls SDL2 and SDL_mixer as upstream does. `@gemrb-js/sdl` keeps these
SDL_mixer 2.x semantics (`SDL_mixer.js`), and the driver relies on each of them:

| Law                                                                                                                                           | Source            | Why GemRB depends on it                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------- |
| `Mix_PlayChannel(-1)` scans `reserved..num_channels` for a channel that is not playing; none → "No free channels available", -1 (no stealing) | mixer.c           | `Enqueue` logs `Error playing channel!` and drops the sound (SDLAudio.cpp:114–117)                            |
| Playing on a busy channel calls the finished callback for the old chunk first                                                                 | mixer.c           | `ChannelManager::finishedCallback` erases the old owner before the `emplace` (ChannelManager.cpp:44–49,61–65) |
| A finished channel loses its effects (`_Mix_remove_all_effects`)                                                                              | mixer.c           | `Enqueue` re-applies `Mix_SetPosition` via `ConfigChannel` after every play                                   |
| `Mix_SetPosition` stereo: the far ear is attenuated by quadrant, the distance is scaled by `(255 − d)/255`, and L/R are swapped past 180°     | effect_position.c | GemRB's "+180° when the hardware reports 2 channels" (SDLAudio.cpp:29–30)                                     |
| `Mix_RegisterEffect` hands an effect a copy of the channel before its volume; on `MIX_CHANNEL_POST` it gets the finished mix                  | mixer.c           | the echo of an area ([Echo](../presentation/audio.md#echo-of-the-place-echo-1)); upstream does not use it     |
| `Mix_FadeOutChannel` ramps the channel volume on `SDL_GetTicks`, halts at the end and restores `fade_volume_reset`                            | mixer.c           | `StopLooping` (SDLAudio.cpp:170–177)                                                                          |
| A `Mix_HookMusic` hook runs in every callback, before the channels; `Mix_PauseMusic`/`Mix_HaltMusic` only touch SDL_mixer's own music player  | mixer.c, music.c  | the music `RingBuffer` drain (SDLAudio.cpp:303–317)                                                           |
| `checkchunkintegral` trims `alen` to whole frames and refuses an empty chunk                                                                  | mixer.c           | `LoadSound`'s `len * len_ratio` resize (SDLAudio.cpp:397–401)                                                 |
| Integer mixing uses `ADJUST_VOLUME` (`s * v / 128`, truncating) and clamps                                                                    | SDL_mixer.c       | chunk × channel volumes (SDLAudio.cpp:107, 156)                                                               |

Host limits (recorded in the driver header and in decisions.md r1698):

- `Feed` cannot block in `SDL_Delay(5)`, because the mixer callback runs on the same JS
  thread. The rest of the chunk is parked and `MusicLoop.tick` resumes it.
- There are no destructors, so `Stop`/`Mix_FreeChunk` on the last `Holder` are not modelled.
- `SDL_ConvertAudio` resamples linearly. SDL 2.30 uses a windowed-sinc filter.
- The host output belongs to the device that opened it last; another device's close or
  pause leaves it alone (`close_audio_device` touches only its own device, r2321).
- One script processor at a time: a reopen detaches the previous one first, and a refused
  `createScriptProcessor` fails the open with a logged reason (r2320).
- The browser device runs at 22050 Hz (SDLAudio's rate). At other rates, SDLAudio's
  `length * cvt.len_ratio` stream resize can leave a fractional frame (SDLAudio.cpp:242).
