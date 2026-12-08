# Phase 6 §9.1 — the SDL driver surface audit (r1926)

Scope: `remaining-parts-plan.md` §9.1's list — `SDL20Video.cpp`'s
`ProcessControllerEvent`, the touch/gesture branches, `GetTouchFingers`, gamepad init, the
KMSDRM soft-fullscreen probe and the GL branch, plus `SDLVideo.cpp`'s
`ProcessAxisMotion`. Rule 23 governs the shape: `packages/engine/src/plugins/SDLVideo/*`
stays a literal port and `@grb/sdl` plays libSDL2.

## 1. Verdicts

| §9.1 item                                            | Oracle                                                   | Port                                                  | Verdict                                                                                                          |
| ---------------------------------------------------- | -------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `ProcessControllerEvent`                             | `SDL20Video.cpp:780–860`                                 | `SDL20Video.js:792` ("ported r1337"), wired at `:895` | ported, pinned by `r1337-sdl-gamepad.test.js`                                                                    |
| touch + gesture branches (`FINGER*`, `MULTIGESTURE`) | `SDL20Video.cpp:862–930`                                 | `SDL20Video.js:868+` ("ported r1338")                 | ported, pinned by `r1338-sdl-touch.test.js`                                                                      |
| `GetTouchFingers`                                    | `SDL20Video.cpp:758–776`                                 | `SDL20Video.js:868` ("ported r1338")                  | ported, pinned                                                                                                   |
| gamepad init                                         | `SDL20Video.cpp:100–107` (`SDL_GameControllerOpen` loop) | `SDL20Video.js:314`                                   | ported                                                                                                           |
| KMSDRM soft fullscreen                               | `SDL20Video.cpp:150–166`                                 | `SDL20Video.js:353`                                   | ported (canvas hosts skip the probe exactly as upstream's non-KMSDRM path does)                                  |
| GL branch (`OPENGL_BACKEND`)                         | `SDL20Video.cpp:71,119,135,…` under `USE_OPENGL_BACKEND` | excluded                                              | deliberate: the default build passes `OPENGL_BACKEND=None` (`CMakeLists.txt:53`), so those blocks do not compile |
| `ProcessAxisMotion`                                  | `SDLVideo.cpp:273–341`                                   | `SDLVideo.js:247–322`                                 | ported — but **unpinned** before this round; now pinned by `r1926-sdl-axis-motion.test.js`                       |

## 2. The files that are still stubs, and why that is correct

`plugins/SDLVideo` holds six `.cpp` files upstream. `CMakeLists.txt:9–53` compiles
`SDL20Video.cpp` when `SDL_BACKEND=SDL2` (the default) and `SDL12Video.cpp` when it is not;
`GLSLProgram.cpp` joins `SDL20Video.cpp` **only** when `OPENGL_BACKEND != None`. So
`SDL12Video.cpp` (717 lines) and `GLSLProgram.cpp` (350 lines) are not part of the build
this port mirrors, and their `Readiness: replaced` ledger records are accurate. Five headers
have no `.cpp` at all — `OpenGLEnv.h`, `SDL12GamepadMappings.h`, `SDLPixelIterator.h`,
`SDLSpriteRendererRLE.h`, `SDLSurfaceDrawing.h` — so a metadata-only JS file is the whole
port for them; `SDLPixelIterator.js` (58 lines) is the one inflated beyond that because the
inline iterator is real code.

## 3. What the new pin found

`ProcessAxisMotion`'s dead-zone arithmetic is asymmetric:

```
xAxisLSign = (xAxisLValue > deadZoneL) - (xAxisLValue < deadZoneL)   // SDLVideo.cpp:281–282
```

`HandleAxisEvent` stores **0** for a stick inside its dead zone
(`GamepadControl.cpp:36–43`), so for a resting stick the expression is `0 - 1 = -1`: the
motion branch runs, computes `|0|^accel = 0`, and dispatches a **zero-delta motion event at
the current pointer position** on every tick. That is upstream behavior, not a port bug, and
the pin asserts it explicitly (`r1926: a resting stick still emits a zero-delta motion
event`) so a future "fix" cannot silently change the engine's event stream. It also means
tests that only look at key events must filter the interleaved motion events.

## 4. Result

§9.1 is closed: every capability it names is either ported and pinned or deliberately out of
the default build, with the one real gap (the axis law had no pin) now covered by six tests.
The P3 queue in §9.2 is a separate list and is untouched by this round.
