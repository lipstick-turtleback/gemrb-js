# Audit: host input paths and the legacy video drivers (2026-12-12, r2324)

Scope: how `apps/game` gets mouse and keyboard input into the engine, and the two browser
video drivers kept beside the SDL driver (`?video=canvas`, `?video=pixi`). Follows the
[platform-portability audit](audit-platform-portability-2026-12-12.md) (r2323) and the two SDL
rounds ([r2320](audit-sdl-web-adapters-2026-12-12.md), [r2321](audit-sdl-proxy-round2-2026-12-12.md)).
Rules: 13 (delete a stand-in once upstream's mechanism is the visible path), 23 (the SDL proxy
supplies every input), 11.

Upstream reference: GemRB has one input path. `Interface::Init` gives the video driver the
one `EventMgr` (`Interface.cpp:1086–1092`, `Video::SetEventMgr`, `Video.cpp:166–171`), and
every mouse, key and text event, from the first start-menu frame on, arrives through
`SDLVideoDriver::PollEvents` → `ProcessEvent` in `SwapBuffers`.

## Findings

| id    | sev | where                                                                                                                                                                    | reference                                                           | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                     | fix plan                                                                                                                                                                                                                             |
| ----- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| HIN-1 | P1  | `apps/game/chargen-screen.js`, `apps/game/main.js` boot                                                                                                                  | `Interface.cpp:1086–1092`, `SDL20Video.cpp` PollEvents/ProcessEvent | The pre-game phase (start menu, campaign menus, character generation) never used SDL input. `createSDLInput` and `setEventMgr` ran only after the HUD opened; until then `chargen-screen.js` turned DOM events into engine events itself (its own button map, wheel scaling, `keyEventFromDom`, a hand-made text event). So no SDL double-click counts, key repeat, modifiers by keycode, lock keys, window focus or text-input on/off in menus or chargen. | Create the SDL input adapter and set the driver's `EventMgr` once, before the pre-game loop, as upstream does at Init; the HUD reuses it. Delete the pre-game DOM listeners.                                                         |
| HIN-2 | P2  | `apps/game/main.js` (canvas listeners guarded by `if (sdlInput) return`), `platform-web/src/{canvas-video,pixi-video,video-driver-seams}.js`, `apps/game/harness/chu.js` | rule 13                                                             | `?video=canvas` and `?video=pixi` keep a second, host-written input path in `main.js` (mouse, wheel, keys, text, Escape and quick-save special cases; about 300 lines) and two video drivers that re-implement what the ported SDL driver does. The SDL driver is the default and the parity target; the others are stand-ins kept "for comparison", and the CHU harness page still draws through the canvas driver.                                        | Retire both drivers and their tests, the host input fallback, the `?video=` switch and the "fall back to the canvas driver" path (a failed video driver is a boot failure, logged). Move the CHU harness page onto `createSDLVideo`. |
| HIN-3 | P3  | `platform-web/src/sdl-input.js`                                                                                                                                          | — (SWA-9 remainder)                                                 | `logical()` and `norm()` each read the canvas rect, and modifier masks are still built in more than one place.                                                                                                                                                                                                                                                                                                                                              | One rect helper, one modifier helper.                                                                                                                                                                                                |
| HIN-4 | P3  | first click after a page load                                                                                                                                            | `SDL_emscriptenevents.c` (mousedown on the canvas)                  | In the Claude browser pane the first click after load produced `pointerup` and `mouseenter` but no `mousedown`, so nothing pressed. Suspected pane focus behaviour, not ours.                                                                                                                                                                                                                                                                               | Re-check in a normal Chrome tab; fix only if it reproduces there.                                                                                                                                                                    |

## Kept as is

- `keyEventFromDom` / `modifiersFromDom` (`platform-web/src/input.js`) stay only while a host
  screen outside the engine needs them; after HIN-1/2 nothing in `apps/game` should, and the
  module goes with them if so.
- `pixi.js` stays a dependency: `@grb/sdl`'s opt-in PixiJS renderer (`&sdl=pixi`) is a
  renderer under the SDL API, not a separate driver.

## Resolution (r2324)

- **HIN-1 fixed.** `main.js` creates the one `createSDLInput` and calls
  `video.setEventMgr(preparedHud.events)` before `runCharGenScreen`; `chargen-screen.js` has no
  input listeners. Verified live on BG2:EE: intro movie skipped by key, main menu → Shadows of
  Amn → Single Player → New Game → character generation all by SDL mouse input, and Escape on
  the start window quits as `bg2/Start.py:160–163` binds it (`ExitButton.MakeEscape()`).
  Pinned by `apps/game/host-input-law.test.js` (HIN-1, HIN-1/2).
- **HIN-2 fixed.** `canvas-video.js`, `pixi-video.js`, `video-driver-seams.js`, `input.js` and
  their tests are deleted, with the `?video=` switch, the canvas fallback and about 300 lines of
  host input in `main.js`. TrueType rastering moved to `platform-web/src/font-face.js`. The CHU
  harness page now creates an SDL display (`?width=&height=`, default 1024×768) and reads input
  through `createSDLInput` (verified live: GUIOPT window 13 renders, no errors). The shader
  overlay's Pixi exclusion went too: SDL's Pixi renderer preserves its drawing buffer
  (`packages/sdl/src/render/pixi.js:73`).
- **HIN-3 fixed.** `sdl-input.js` reads the canvas rect once (`normalized`, from which `logical`
  derives) and every mouse report goes through one `track()` (modifiers, then motion).
- **HIN-4 disproven.** A first click with no prior hover, replayed as the DOM sequence a real
  click produces (`mouseenter`, `mousedown`, `mouseup`), opens Options on a fresh load. The pane's
  own click had delivered no `mousedown` at all; the page code is not involved.
