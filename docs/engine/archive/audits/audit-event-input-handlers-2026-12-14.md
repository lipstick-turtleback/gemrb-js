# Audit — event and input handlers, end to end (2026-12-14)

Scope: the whole input path — the `@grb/sdl` proxy (`SDL_event_union.js`, `SDL_events.js`,
the senders in `index.js`), the web adapters (`platform-web/src/sdl-input.js`,
`sdl-gamepad.js`, `video.js` capture), and every engine consumer of events
(`plugins/SDLVideo/SDLVideo.js`, `SDL20Video.js`, `GamepadControl.js`,
`core/GUI/EventMgr.js`, `WindowManager.js`, `Window.js`, `View.js`, `Control.js`,
`GameControl.js`, `core/KeyMap.js`), plus the host wiring in `apps/game`. Rule 23 is the
yardstick: proxy vs SDL2 semantics (the spec is
[`mechanics/runtime/sdl-compatibility.md`](../../mechanics/runtime/sdl-compatibility.md),
since `_refs_/gemrb-master` ships no SDL), consumer vs GemRB `core/GUI` +
`plugins/SDLVideo` in `_refs_/gemrb-master`. Method: a statement-by-statement diff of
every ported event branch against its `File.cpp:NNNN` cite (looking for a _missing_ call
or a wrong argument), the SDL_Event union field map re-derived from SDL 2.30's
`SDL_events.h`, and four headless probes under `grb-tmp/` that push real `SDL_Event`s
through `createSDL()` → `SDL20VideoDriver` → `EventMgr` → `WindowManager`/`Window` and
print what arrived versus what upstream delivers. Prior rounds already covered parts of
this path (`audit-sdl-proxy-round2-2026-12-12` SWA-13…20,
`audit-sdl-web-adapters-2026-12-12` SWA-1…14, `audit-viewport-input-2026-12-11`
VIN-1/2, `audit-sdl-driver-2026-12-07`); all were read first and nothing here repeats
them. Corpora: no game data was needed — every finding is reproducible headlessly.

## Findings

| id     | severity | subsystem · port location                                                                                                                                                                                            | oracle cite                                                                                                                                                                                                                                                           | finding + evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | proposed fix                                                                                                                                                                                                                                                                                                                                                      |
| ------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INPT-4 | P2       | input (driver) · `packages/engine/src/plugins/SDLVideo/SDLVideo.js:445–447` (`configurePointer`)                                                                                                                     | `plugins/SDLVideo/SDLVideo.cpp:346–349`                                                                                                                                                                                                                               | Upstream's `ConfigurePointer` forwards to `gamepadControl.ConfigurePointer(...)` (GamepadControl.cpp:8–14: `joyPointerSpeed = speed/500`, `joyPointerAccel = accel/100`, the two dead zones). The port only stores `this.pointerConfig = {...}`, and **no code reads `pointerConfig`**, so `GamepadControl` keeps its field defaults (`joyPointerSpeed` 0, `joyPointerAccel` 1.03, `deadZoneL/R` 5000) whatever the config says. `ProcessAxisMotion` multiplies by `GetPointerSpeed()`, so the left stick can never move the cursor. The caller exists — `Interface.setupInputStatics` calls `VideoDriver.configurePointer(...)` (`Interface.js:877–889`, "UE-PI-1: this line was missing, so the pointer speed stayed 0 and the left stick never moved the cursor") — so the earlier fix added the call but not the forwarding, and the two tests that cover it call `gamepadControl.configurePointer` directly (`r1337-sdl-gamepad.test.js:50`, `r1926-sdl-axis-motion.test.js:41`), which is why this stayed green. Probe: `after driver.configurePointer(2500,103,1000,2000): gamepadControl speed=0 accel=1.03 deadL=5000 deadR=5000` (upstream 5 / 1.03 / 1000 / 2000); `held stick 1 s -> cursor motions=[[0,0],[0,0]]`; `setupInputStatics -> gamepadControl speed=0 deadL=5000  <- upstream 5 / 1000`. | `configurePointer(...) { this.gamepadControl.configurePointer(...); }` — the upstream body; `pointerConfig` can go (it has no reader). Pin it through the _driver_, not through GamepadControl.                                                                                                                                                                   |
| INPT-3 | P3       | GUI hit-testing/drag · `packages/engine/src/core/GUI/Window.js:909` (`onMouseDrag`), `ScrollView.js:400` (`onMouseDrag`), fed by `Window.js:702` → `#dispatchMouse` (`Window.js:862`)                                | `core/GUI/Window.cpp:366–382` (`DispatchMouseMotion` → `trackingView->MouseDrag(me)`), `Window.cpp:656–666` (`Window::OnMouseDrag` reads `me.Delta()`), `ScrollView.cpp:392–400`                                                                                      | The port's tracked-drag dispatch hands the _converted `Point`_ as argument 1 and the `MouseEvent` as argument 2 (`#dispatchMouse`: `view[handler]?.(view.convertPointFromWindow(winLocal), event)`), which is the convention `Slider`/`ScrollBar`/`GameControl` use. `Window::OnMouseDrag` and `ScrollView::OnMouseDrag` are ported with the event as argument 1, so on that path they read `Point.deltaX`/`Point.buttonStates` (undefined → `?? 0`). Two visible effects: (a) a window drag **freezes** the moment the motion lands on one of the window's own controls (`Window.js:702` takes the tracked branch instead of the direct `!target` branch that works), and (b) `ScrollView::OnMouseDrag`'s drag-scroll of a window never runs. Probe: `A empty space : origin (100,50) -> (120,70)` (upstream (120,70)) but `B over control : origin (100,50) -> (100,50)  <- upstream (120,90)`; `C args : [{firstIsPoint:true, secondDeltaX:-20, secondDeltaY:-40}]`; `D ScrollView : onMouseDrag(Point)=false onMouseDrag(MouseEvent)=true`.                                                                                                                                                                                                                                                                 | Give both overrides the port's `(point, event)` signature and read the motion from the event, tolerating the one-argument direct call at `Window.js:689` (`const me = event ?? point;` then `me.deltaX`/`me.buttonStates`), so `Window::OnMouseDrag`'s `me.Delta()` and `ScrollView::OnMouseDrag`'s `MouseButtonState` both see upstream's fields on either path. |
| INPT-1 | P3       | input (driver) · `packages/engine/src/plugins/SDLVideo/SDLVideo.js:405` (`processEvent`, `case SDL.SDL_MOUSEMOTION`)                                                                                                 | `plugins/SDLVideo/SDLVideo.cpp:225–229`                                                                                                                                                                                                                               | Upstream's mouse-motion branch first re-syncs the gamepad's virtual cursor: `if (SDL_NumJoysticks() > 0) gamepadControl.SetGamepadPosition(event.motion.x, event.motion.y);`. The port's branch goes straight to `EventMgr.createMouseMotionEvent`, so `gamepadControl.xAxisFloatPos/yAxisFloatPos` never follow the mouse (`setGamepadPosition` exists at `GamepadControl.js:51` and has no other caller, so the divergence survives fixing INPT-4). With a pad attached, a stick nudge then emits cursor motion from (0,0) (or the last stick position) instead of from where the mouse is — the cursor jumps to the top-left corner. Probe: `joystick+mouse : NumJoysticks=1 padOpen=true padPos=(0,0)  <- upstream (30,20)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Call `this.gamepadControl.setGamepadPosition(event.motion.x, event.motion.y)` at the head of the `SDL_MOUSEMOTION` branch when `SDL.SDL_NumJoysticks() > 0`, in upstream's order (before `createMouseMotionEvent`).                                                                                                                                               |
| INPT-2 | P4       | input (event fields) · `packages/engine/src/core/GUI/EventMgr.js:291` (`createKeyEvent` printable test), `EventMgr.js:447` (hotkey flags), `Window.js:511` (window hotkey lookup); driver side `SDLVideo.js:396–397` | `core/GUI/EventMgr.h:89` (`using KeyboardKey = unsigned short;`), `EventMgr.cpp:415–434` (`CreateKeyEvent`, `character = key` when printable), `EventMgr.cpp:205–206` (`flags = e.mod << 16; flags \|= e.keyboard.keycode;`), `plugins/SDLVideo/SDLVideo.cpp:212–217` | C++'s `KeyboardEvent.keycode`/`character` are 16-bit, so every keycode is truncated before any use. The port carries the full `SDL_Keycode`, so scancode-masked keys (numpad 5/0/`.`/operators, Insert, PrintScreen, Pause, NumLock — exactly the ones `TranslateKeycode` does not map) arrive as e.g. `0x4000005d` where upstream has `0x005d`. Consequences proved by probe: `CreateKeyEvent(KP_5): keycode=0x4000005d character=0x0  <- upstream: keycode 0x5d character 0x5d`; with text input on, the port delivers `[[5,"0x4000005d"],[9,"0x0"]]` (a KeyDown _plus_ the TextInput) where upstream swallows the keydown (`SDLVideo.cpp:212–217` returns `GEM_OK` when `character` is set); and a registered hotkey for `']'` (the low byte) does not fire (`hotkey ']' + KP_5 fired=0`, sanity `real ']' fired=1`), because `(e.mod << 16) \| e.keycode` is not upstream's 16-bit mask.                                                                                                                                                                                                                                                                                                                                                                                                                    | Store `keycode`/`character` as `KeyboardKey` values, i.e. `& 0xffff` at `EventMgr.createKeyEvent`, so the printable test, the text-input swallow, the hotkey flags and `Window`'s hotkey map all see upstream's 16-bit key.                                                                                                                                       |

## Reproduce

All probes use the memory guard (rule 22); they need no game data.

```sh
# INPT-1 — the gamepad cursor is never re-synced from the mouse
npm run mem:guard -- --label inpt --limit 4G -- node --max-old-space-size=1024 grb-tmp/inpt-probe.mjs
#   no-joystick    : NumJoysticks=0 padPos=(0,0)
#   joystick+mouse : NumJoysticks=1 padOpen=true padPos=(0,0)  <- upstream (30,20)
#   first nudge    : mouse at (40,30), pad motion=[[0,0],[0,0]]  (the position part is this
#                    row; the zero delta is INPT-4's speed=0)

# INPT-4 — ConfigurePointer stores the settings but never forwards them
npm run mem:guard -- --label inpt4 --limit 4G -- node --max-old-space-size=1024 grb-tmp/inpt-pointer-probe.mjs
#   after driver.configurePointer(2500,103,1000,2000): gamepadControl speed=0 accel=1.03 deadL=5000 deadR=5000
#   held stick 1 s -> cursor motions=[[0,0],[0,0]]
#   setupInputStatics -> gamepadControl speed=0 deadL=5000  <- upstream 5 / 1000

# INPT-2 — KeyboardKey is unsigned short upstream, a full SDL_Keycode in the port
npm run mem:guard -- --label inpt2 --limit 4G -- node --max-old-space-size=1024 grb-tmp/inpt-keycode-probe.mjs
#   CreateKeyEvent(KP_5): keycode=0x4000005d character=0x0   <- upstream 0x5d / 0x5d
#   textinput on, numpad 5 -> [[5,"0x4000005d"],[9,"0x0"]]  <- upstream [[9,...]] only
#   hotkey ']' + KP_5 fired=0                                <- upstream fires
#   hotkey ']' + real ']' fired=1 (sanity)

# INPT-3 — a window drag freezes when the motion reaches one of its controls
npm run mem:guard -- --label inpt3 --limit 4G -- node --max-old-space-size=1024 grb-tmp/inpt-windrag-probe.mjs
#   A empty space  : origin (100,50) -> (120,70)   <- upstream (120,70)
#   B over control : origin (100,50) -> (100,50)   <- upstream (120,90)
#   C args         : [{"firstIsPoint":true,"secondDeltaX":-20,"secondDeltaY":-40}]
#   D ScrollView   : onMouseDrag(Point)=false onMouseDrag(MouseEvent)=true
```

## Verified clean — do not re-audit

- **`SDL_Event` union byte map.** Re-derived every member from SDL 2.30 `SDL_events.h`
  and compared with `SDL_event_union.js`: `window` (windowID 8, event 12, data1 16,
  data2 20), `key` (12 state, 13 repeat, keysym 16/20/24/28), `text` (str32 at 12),
  `motion` (8/12/16/20/24/28/32), `button` (12 which, 16 button, 17 state, 18 clicks,
  20 x, 24 y), `wheel` (16 x, 20 y, 24 direction, 28 preciseX, 32 preciseY, 36/40
  mouseX/Y), `jdevice`/`cdevice` (which 8), `caxis` (8/12/16), `cbutton` (8/12/13),
  `tfinger` (8/16 i64, 24–40 f32, 44 windowID), `mgesture` (16/20/24/28/32),
  `dgesture` (8/16/24/28/32/36), 56-byte union. All offsets and widths match; every
  event-type code, `SDL_WindowEventID`, `KMOD_*`, `SDL_BUTTON`, `SDL_TOUCH_MOUSEID` and
  the scancodes/`SDLK_*` the driver names match SDL 2.30. Union aliasing was exercised
  through `SDL_PollEvent` (a reused event object, `event.key.keysym.mod` read as
  `event.jdevice.which`) — matches C.
- **Senders.** `sendMouseMotion`/`sendMouseButton`/`sendMouseWheel`,
  `sendKeyboardKey`/`sendKeyboardText`/`resetKeyboard`, `sendWindowEvent` dedupe,
  `SDL_GetMouseState`, the 500 ms/32 px click counter, the ≤65535 event queue and its
  once-per-episode refusal were re-read against the SDL reference the file cites and are
  exactly what `packages/sdl/test/r2320-sdl-senders.test.js` pins. Same for the
  touch/finger and controller bookkeeping (`r1696`, `r2321`).
- **`SDL20VideoDriver::ProcessEvent` (SDL20Video.cpp:856–1035) and
  `SDLVideoDriver::ProcessEvent` (SDLVideo.cpp:149–258) are statement-complete** apart
  from INPT-1: numpad re-enable under `KMOD_NUM`, the text-input `character` restamp,
  the wheel `unitIsPixels` heuristic + `KMOD_SHIFT` axis swap, `GUIEnhancements & 8`
  enter/leave, MINIMIZED pause+music / RESTORED, the touch-mouse filter
  (`SDL_TOUCH_MOUSEID`), the middle-click and Ctrl+V clipboard branches, and
  `PollEvents`' `GEM_ERROR` loop. `ProcessControllerEvent`, `ProcessAxisMotion`,
  `getTouchFingers` and `BlocksEvents` match too.
- **`EventMgr::DispatchEvent` (EventMgr.cpp:175–334)** — tap copy-before-call semantics,
  the hotkey lookup running for both key directions, the shared mouse/touch repeat
  counter (including the preserved "first touch near (0,0) counts as a repeat" quirk),
  the controller A/B/LEFTSTICK mirror into the mouse flags, `CaptureMouse(true)` +
  `StopTextInput()` on press and `CaptureMouse(false)` when the last button lifts, the
  touch finger map and the `isScreen` gate all match (INPT-2 is the only field-level
  divergence).
- **`Window::DispatchEvent`/`DispatchKey` (Window.cpp:463–616)** — TextInput to the
  focused view, the ESC-close arm, the controller-button arm at `EventMgr::MousePos()`,
  the MENU-press `ResetActionBar` on an empty or disabled target, and the
  `trackingView == target || TracksMouseDown()` release rule match. INPT-3 is the only
  argument-shape difference.
- **`WindowManager::DispatchEvent`/`NextEventWindow` (WindowManager.cpp:363–474)** —
  modal short-circuit, per-target hit-test at `ScreenPosFromEvent`, hover/tracking
  bookkeeping, the ESC-close-disabled-window arm and the "final release is unconsumed"
  return all match.
- **`View::OnTouch*`/`OnController*` (View.cpp:773–892)** — one-finger touch as the left
  mouse button with the touch modifiers, two-finger wheel, controller A/B/LEFTSTICK →
  mouse, START → TogglePause, GUIDE → StartTextInput, RIGHTSTICK → `SetModState(ALT)`,
  DPad → key events. VIN-1/VIN-2 (fixed in the archive) were not re-opened.
- **Hotkey tables.** `Button::SetHotKey`/`UnregisterHotKey` (Button.cpp:39–47, 690–711),
  `Window::RegisterHotKeyCallback`/`UnRegisterHotKeyCallback` (Window.cpp:629–654),
  `WindowManager::HotKey` + its two registrations (WindowManager.cpp:49–51, 313–332),
  and `EventMgr::RegisterHotKeyCallback`'s `key < ' '` refusal match. (The packing
  _shape_ is upstream's; INPT-2 covers the keycode width that feeds it.)
- **`core/KeyMap.js` vs `KeyMap.cpp:19–133`** — reserved names, RTrim-before-LTrim, the
  `unmappable` skip, the "Ignoring key" path, the `Default` row fallback, `key & 0xff`
  in `resolveKey` and the group test in `resolveName` are identical; `GameControl`'s
  `mod << 20` keymap group and its `sendHotKey(towupper(character))` fallback match
  GameControl.cpp:704–809.
- **`GameControlDefs.js` vs `GameControlDefs.h`** — DF__, SK__, ScreenFlags and
  TargetMode are value-for-value.
- **`sdl-gamepad.js`** — every button/axis index, the `(Sint16)(v*32767)` scaling, the
  trigger button→axis mapping and the "only a changed/zero timestamp is a new state"
  rule match the Emscripten mapping line the file cites.
- **`sdl-input.js`** — DOM button 0–2 only, logical-coordinate mapping through the canvas
  backing size, press-at-the-press-point, ENTER/LEAVE at the crossing point,
  `SDL_ResetKeyboard` + lock-only mod state on blur, wheel accumulation, the held
  Ctrl+V/paste-mirror dance and touch-as-device-1 all match the Emscripten handlers and
  the documented laws in `sdl-compatibility.md`.
- **No silent failure found in this path**: every refusal in these files (queue full,
  unknown touch device/finger, missing seam, refused capture/fullscreen, unknown video
  host hook) goes through `SDL_SetError`/`Log`/the injected log hook.

## Needs owner decision

None.
