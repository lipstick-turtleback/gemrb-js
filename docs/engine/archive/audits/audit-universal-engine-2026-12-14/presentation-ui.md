# Presentation and UI — supporting report, universal-engine review 2026-12-14

## Scope and method

Read first, in this order: `AGENTS.md` (rules 1, 5, 10–15, 21–25),
`docs/engine/mechanics/presentation/{rendering,draw-order,map-rendering,lighting,animation-stances,avatar-selection,movies,audio}.md`,
`docs/engine/mechanics/interface/{window-drawing,control-drawing,fonts,interaction,message-window-and-action-bar}.md`,
`docs/engine/mechanics/runtime/sdl-compatibility.md`, `docs/engine/platform-interface.md`,
`docs/engine/found-issues.md`, `docs/engine/archive/audits/audit-viewport-input-2026-12-11.md`.

Then the port, side by side with the oracle (`_blobs_/gemrb-master/gemrb/`), in this order:
the CHU draw chain (`WindowManager.js` / `Window.js` / `View.js` whole-file read against
`WindowManager.cpp` / `Window.cpp` / `View.cpp`), `Control/Button/Label/TextArea/TextEdit/
ScrollBar/ScrollView/Slider/Progressbar/Console/Tooltip/EventMgr/GUIAnimation`, the text
stack (`TextSystem/Font.js`, `TextSystem/TextContainer.js` sampled), `TileOverlay.js`,
`FogRenderer.js`, `Map.js` draw entry, `Animation.js`, `Driver/GameControl.js` coordinate and
zoom paths, `MoviePlayer.js` + `Interface.playMovie`, the movie plugins, `plugins/SDLVideo/*`
(`SDLVideo.js`, `SDL20Video.js`, `GamepadControl.js`, `SDLSurfaceSprite2D.js` sampled), and
`@grb/sdl` (`SDL_event_union.js`, `SDL_render.js`, `SDL_surface.js`, `render/webgl.js` sampled)
plus the web adapters (`platform-web/src/sdl-input.js`, `sdl-video.js`, `video.js`).

Cheap probes only: `grep`/`sed`/`node -e` line-ratio and method-coverage census; one gate run
(`scripts/check-refusal-logs.mjs`, 37 sites / 0 unlogged). No `npm test`, no build, no data
run — five reviewers share the box. Every finding below was read in the port _and_ the oracle.

Ratios port-lines/upstream-lines for the sampled files (a stub detector, not a verdict):
`WindowManager 1.34, Window 1.30, View 1.10, Button 1.22, TextArea 1.14, ScrollView 1.01,
Font 1.05, TextContainer 1.10, TileMap 0.98, Map 1.01, FogRenderer 1.34, Animation 1.29,
MoviePlayer 3.72 (JS comments), SDL20Video 1.04, SDLSurfaceSprite2D 1.67,
GameControl 1.02`. `CharAnimations 0.86` was checked for missing members: every
`CharAnimations::` method of the oracle exists in the port (suffix ladder, palettes,
`PulseRGBModifiers`, `DropAnims`), so the ratio is style, not omission.

## Findings

| id      | severity | subsystem - port location                                            | oracle cite                                                                    | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | evidence                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------- | -------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UE-PI-1 | P2       | input · `core/Interface.js:866–875` (`setupInputStatics`)            | `core/Interface.cpp:326` (`VideoDriver->ConfigurePointer`)                     | The gamepad pointer is never configured: no code calls `configurePointer`, so `joyPointerSpeed` stays `0` and the left stick moves the cursor 0 px. Config `GamepadPointerSpeed/Accel/*DeadZone` are inert.                                                                                                                                                                                                                                                                                                      | `Interface.cpp:322–326` has five statements; the port ports four (`:322` touch probe, `:323` DCDelay, `:324` ActionRepeatDelay, `:325` DebugFlags) and stops. grep for `configurePointer` in `packages/engine/src` finds only the definition (`Video.js:351`, `SDLVideo.js:444`, `GamepadControl.js:38`) and tests. Defaults: `GamepadControl.js:22` `joyPointerSpeed = 0` vs `InterfaceConfig.js:96` `GamepadPointerSpeed = 10` → `10/500 = 0.02`. |
| UE-PI-2 | P2       | presentation · `apps/game/main.js:1372, 1777–1785` (host)            | `core/GUI/WindowManager.cpp:694–705`; no upstream analogue for a non-modal dim | The host paints a full-screen `rgba(0,0,0,136)` rect over the world whenever _any_ top window or modal is open. Upstream darkens only for a window whose CHU sets `ModalShadow` (HALFTRANS 0x80, engine-owned), so a modal is dimmed twice (≈77 % black instead of 50 %) and a non-modal CHU window (inventory, records, journal) now dims a world upstream leaves at full brightness. Not in `decisions.md`.                                                                                                    | Engine path already present and correct: `WindowManager.js:419–423` ≡ `WindowManager.cpp:696–703`. Host: `isWorldInputBlocked = hudTopOpen()                                                                                                                                                                                                                                                                                                        |     | hudModal()` (`main.js:1372`), `hasModal: () => Boolean(manager.modalWindow())` (`gui-window.js:817`) — the modal case provably double-dims. |
| UE-PI-3 | P3       | input · `plugins/SDLVideo/SDLVideo.js:239`                           | `plugins/SDLVideo/SDLVideo.cpp:41–55` (PollEvents `:42–55`)                    | `pollEvents` re-stamps `gamepadControl.lastAxisMovementTime` on every polled event. Upstream stamps it only inside `ProcessAxisMotion`. The axis-motion delta therefore becomes "time since the last SDL event" instead of "time since the last sample": pad cursor/scroll speed collapses toward 0 while any event stream is flowing, and is starved by mouse/keyboard traffic. The code comment cites `:52`, which is a blank line upstream.                                                                   | Port `:238–242`: `while (…SDL_PollEvent(currentEvent)) { this.gamepadControl.lastAxisMovementTime = this.getMilliseconds(); ret = this.processEvent(currentEvent); }`; oracle `:44–54` has the bare loop, and `grep lastAxisMovementTime` upstream finds only `SDLVideo.cpp:277–278` (inside `ProcessAxisMotion`). `r1926-sdl-axis-motion.test.js` exercises `processAxisMotion` only, so nothing pins the reset.                                   |
| UE-PI-4 | P3       | movies · `platform-web/src/video.js:96–131`, `apps/game/main.js:500` | `core/MoviePlayer.cpp:41–94`, `plugins/VLCPlayer/VLCPlayer.cpp:28`             | The only shipped host replaces the ported play loop instead of feeding it: `BrowserMoviePlayer.play()` overrides `MoviePlayer::Play` entirely (no pushed movie buffer, no 50-row subtitle strip, no `MoviePlayerControls` install, no `timerWait`), and its factory only ever asks for `movies/<ref>.wbm`. The ported `VLCPlayer`/`MoviePlayer.play` path is unreachable (no host supplies the libVLC backend), and `.mve`/`.bik` refs (every classic install, and the demo) cannot play at all on the web host. | `main.js:500 makeMoviePlayer: createWebMovieFactory(...)`; `video.js:134–140` builds the path `movies/<ref>.wbm`; `video.js:101–125` overrides `play`. `VLCPlayer.js:200–203` refuses with "no libVLC media backend supplied" when nothing installs one; grep finds no host installer of `libvlc_media_new_path`. Rule 13's "leaving both is a bug" applies: the engine mechanism exists but is not the visible path.                               |
| UE-PI-5 | P4       | docs · `mechanics/runtime/sdl-compatibility.md:87–88`                | `plugins/SDLVideo/SDL20Video.cpp:780–863`, `SDLVideo.cpp:274–342`              | The page says "Not ported: `ProcessControllerEvent`, `ProcessAxisMotion`, touch/gesture branches (no pads or touch devices reported)". All three are ported and two are pinned. A reviewer following the page (rule 10) skips exactly the code paths UE-PI-1/UE-PI-3 live in.                                                                                                                                                                                                                                    | `SDL20Video.js:792–890` (`processControllerEvent`, incl. the d-pad soft keyboard), `SDLVideo.js:245–300` (`processAxisMotion`), `SDL20Video.js:912–958` (`SDL_FINGERDOWN/UP/MOTION`, `SDL_MULTIGESTURE`), `getTouchFingers` at `:875–888`; pins: `r1926-sdl-axis-motion.test.js`, `r1337-sdl-gamepad.test.js`.                                                                                                                                      |
| UE-PI-6 | P4       | SDL proxy · `packages/sdl/src/SDL_render.js:424–427, 631`            | SDL 2 `SDL_render.c`: `SDL_RenderSetClipRect`, `SDL_RenderCopyF`               | Two SDL laws are not emulated. (a) A NULL `dstrect` must centre the _unscaled_ texture in the viewport; the port substitutes the whole viewport (a stretch). (b) A clip rect with `w == 0 \|\| h == 0` disables clipping in SDL (`is_clip_rect_enabled = (rect->w && rect->h)`); the port keeps it as an empty intersection and draws nothing.                                                                                                                                                                   | `const d = dstrect ?? view;` (`:631`); `renderer.view.clip = rect ? {…} : null` (`:426`); `pixelClip()` `:130–140`. Not reachable from today's driver (every `SDL_RenderCopy*` call site passes an explicit rect: `SDL20Video.cpp:223, 416, 431, 587`), so this is latent — but rule 23 makes the proxy, not the driver, the place where SDL quirks must be right for the next caller.                                                              |
| UE-PI-7 | P4       | GUI · `core/GUI/Slider.js:85`                                        | `core/GUI/Slider.cpp:56–81`                                                    | `setPositionFromPoint` guards the upstream division by `KnobStep` (`if (!this.knobStepsCount \|\| !this.knobStep) return;`) and returns with **no log**, so a CHU slider authored with a zero step is a dead knob with no diagnostic (rule 12).                                                                                                                                                                                                                                                                  | Port `:83–86`; the oracle divides by `KnobStep` unconditionally (`:72`), i.e. the guard is a port addition and must therefore log. `scripts/check-refusal-logs.mjs` only covers `return GEM_ERROR` (37 sites), so the gate cannot see it.                                                                                                                                                                                                           |

### UE-PI-1 - the gamepad pointer is never configured (`Interface.cpp:326` dropped)

**Upstream.** `Interface::Setup` runs five statements after `InitVideo`
(`core/Interface.cpp:322–326`):

```
EventMgr::TouchInputEnabled = config.TouchInput < 0 ? VideoDriver->TouchInputEnabled() : config.TouchInput;
EventMgr::DCDelay = config.DoubleClickDelay;
Control::ActionRepeatDelay = config.ActionRepeatDelay;
GameControl::DebugFlags = config.DebugFlags;
VideoDriver->ConfigurePointer(config.GamepadPointerSpeed, config.GamepadPointerAccel,
                              config.GamepadLDeadZone, config.GamepadRDeadZone);
```

`ConfigurePointer` reaches `GamepadControl::ConfigurePointer` (`GamepadControl.cpp:7–13`; port `GamepadControl.js:38–43`), which
turns the integer config into the runtime form: `speed/500`, `accel/100`, two dead zones.

**Port.** `setupInputStatics` (`core/Interface.js:866–875`) ports the first four statements, each
with its cite, and stops. Nothing else calls `configurePointer` anywhere in
`packages/engine/src` or `apps/game` (grep: definitions in `Video.js:351`, `SDLVideo.js:444`,
`GamepadControl.js:38`, call sites only in tests).

**Impact.** `GamepadControl` keeps its constructor values: `joyPointerSpeed = 0`
(`GamepadControl.js:22`), `joyPointerAccel = 1.03`, `deadZoneL/R = 5000`
(`:20–21`). The accel and dead zones happen to equal the config defaults
(`InterfaceConfig.js:95–99`: 103, 5000, 5000), so the visible defect is exactly one number:
`ProcessAxisMotion`'s `xDelta = |v|^accel · sign · dt · 0 = 0` (`SDLVideo.cpp:283–285` ≡
`SDLVideo.js:258–267`). A connected controller therefore cannot move the cursor at all, and the
`GamepadPointerSpeed`/`GamepadPointerAccel` config knobs do nothing. This is a ported feature
whose inputs never arrive — the "no stubs behind 'ported' claims" class, not a cosmetic gap.
It also compounds UE-PI-3: even a speed-corrected path would be rescaling its clock.

**Suggested fix.** Add the fifth statement to `setupInputStatics` — `VideoDriver?.configurePointer?.(
config.GamepadPointerSpeed ?? 10, config.GamepadPointerAccel ?? 103, config.GamepadLDeadZone ?? 5000,
config.GamepadRDeadZone ?? 5000)` — with the `// Interface.cpp:326` cite, and call it from the same
place `setupInputStatics` is called.

**Pinning test.** `packages/engine/test/r1927-sdl-configure-pointer.test.js`: build a stub Video
driver that records `configurePointer`, run `setupInputStatics({GamepadPointerSpeed: 2500,
GamepadPointerAccel: 103, GamepadLDeadZone: 1000, GamepadRDeadZone: 2000, …})`, assert the four
arguments in `Interface.cpp:326` order, then feed it into a real `SDL20VideoDriver` +
`GamepadControl` and assert `processAxisMotion` moves the cursor by `|v|^1.03 · dt · 5` pixels.
Mutant: deleting the call must fail the second half.

### UE-PI-2 - the host dims the world under every top window, and twice under a modal

**Upstream.** The only world dim in the engine is the modal shadow: `WindowManager::DrawWindows`
draws `DrawRect(screen, ColorBlack, true, frame_flags)` with `HALFTRANS` when the modal window's
`ModalShadow` is `Gray` (`core/GUI/WindowManager.cpp:694–703`), and the modal's own buffer goes on
top. Nothing dims the world for a non-modal CHU window; a window with `AlphaChannel` and no modal
shadow leaves the world untouched.

**Port.** The engine side is faithful — `WindowManager.js:419–423` is line-for-line
`WindowManager.cpp:696–703`. The **host** then adds a second, independent dimmer in
`apps/game/main.js`:

```js
const isWorldInputBlocked = () => hudTopOpen() || hudModal();          // :1372
…
if (isWorldInputBlocked()) {                                          // :1777
    // "#0008" input-block darkening (UpdateRenderTarget: BLENDED → source-over).
    gameVideo.drawRect(new Region(0, 0, canvas.width, canvas.height),
                       { r: 0, g: 0, b: 0, a: 136 }, true, BlitFlags.BLENDED);  // :1779–1784
}
```

`hudModal()` is `Boolean(manager.modalWindow())` (`apps/game/gui-window.js:817`), i.e. exactly the
window the engine has already shadowed.

**Impact.** Two visible deviations. (1) A modal window is dimmed twice — engine 128/255 then host
136/255 leaves 0.498 · 0.467 ≈ 23 % of the world's brightness where upstream leaves 50 %: every
BG2:EE modal (options, save/load, store confirmation) is markedly darker than the oracle. (2) A
non-modal top window (inventory, records, journal, mage book) dims the world by 53 % where the
engine and GemRB do not dim at all. Both are presentation the engine owns (rule 5) decided by the
host (rule 13), and neither is recorded in `decisions.md`, which makes them invisible to the next
reviewer. The `#0008` reference in the comment does not exist anywhere in the oracle
(`grep -i 'dim|darken' Interface.cpp WindowManager.cpp Window.cpp` → no hits; no 0x88/136 rect).

**Suggested fix.** Delete the host rect and let the engine's modal shadow be the only dim. If a
BG2:EE-specific dimming is genuinely wanted for full-screen panels, it belongs to the CHU window's
`ModalShadow` field (data), not to a host check — set the flag on those windows and record the
deviation in `decisions.md` with a screenshot from the retail game.

**Pinning test.** `apps/game/host-input-law.test.js`-style: drive `drawWorld` with a spy video and a
manager that reports `hasTopWindow() === true`, `hasModal() === false`, and assert **zero** full-screen
`drawRect` calls; then `hasModal() === true` and assert exactly one (the engine's, coming from
`drawWindows`). Today the first half records 1 and the second 2.

**Open question I could not settle**: whether retail BG2:EE itself dims the world behind the
inventory. I have no capture of the retail game here, so the "should be no dim" half of (2) rests on
GemRB's behavior (the oracle) alone; the double-dim in (1) is provable from this tree regardless.

### UE-PI-3 - `pollEvents` re-stamps the axis-motion clock on every event

**Upstream.** `SDLVideoDriver::PollEvents` (`plugins/SDLVideo/SDLVideo.cpp:44–55`) calls
`ProcessAxisMotion()` once when `SDL_NumJoysticks() > 0`, then drains the queue with a bare
`while (ret != GEM_ERROR && SDL_PollEvent(&currentEvent)) ret = ProcessEvent(currentEvent);`. The
only writer of `gamepadControl.lastAxisMovementTime` is `ProcessAxisMotion` itself
(`:277–278`): it _computes and re-stamps_ the delta once per poll.

**Port.** `plugins/SDLVideo/SDLVideo.js:236–242` keeps the loop but stamps first on every
iteration:

```js
while (ret !== GEM_ERROR && SDL.SDL_PollEvent(currentEvent)) {
  this.gamepadControl.lastAxisMovementTime = this.getMilliseconds(); // :52
  ret = this.processEvent(currentEvent);
}
```

The trailing `// :52` points at a blank line in the oracle's `PollEvents`.

**Impact.** `processAxisMotion` computes `deltaTime = currentTime - lastAxisMovementTime`
(`:249–251`). With the extra stamp, that interval is "time since the last polled event", not "time
since the last sample". A held stick emits `SDL_CONTROLLERAXISMOTION` continuously and any mouse or
keyboard traffic does too, so on a real session the delta collapses to a few milliseconds and the
stick moves the cursor at a small fraction of `GamepadPointerSpeed` — irregularly, and completely
starved while the player also uses mouse or keyboard. Upstream's value is the frame interval.
The line is unpinned (`r1926-sdl-axis-motion.test.js` calls `processAxisMotion` directly and never
`pollEvents`) and unrecorded in `decisions.md`.

**Suggested fix.** Delete the line. If the intent was to stop the huge first-frame delta
(`lastAxisMovementTime` starts at 0, so the very first `ProcessAxisMotion` sees the whole uptime), do
it upstream's way — that jump exists in GemRB too and is clamped to the screen — or make it a marked
`Port deviation` with a `decisions.md` entry and a test; do not leave an uncited behaviour change in
the "literal port" driver (rule 23).

**Pinning test.** Extend `r1926-sdl-axis-motion.test.js`: push two `SDL_CONTROLLERAXISMOTION` events
at t=100 and t=110 into a fake `SDL_PollEvent`, call `pollEvents()`, then advance the clock to 500
and call `pollEvents()` again with no events; assert the dispatched `MouseMove` used `dt = 400 ms`
(upstream) rather than `dt = 390 ms` (identical) **and** that a run with events arriving every frame
still dispatches the full-frame delta — the assertion that fails today is that the second
`processAxisMotion` sees `500 - 110 = 390`, not `500 - 500 = 0`, only if the stamp is removed; write
it as "the stamp inside the loop does not exist" (spy on the setter) plus the numeric delta.

### UE-PI-4 - the web host replaces the ported play loop, and classic movies have no path

**Upstream.** `MoviePlayer::Play` (`core/MoviePlayer.cpp:41–94`) is engine logic, not decode
plumbing: it installs `MoviePlayerControls` in front of the movie window (`:44–45`), centres and
creates the movie buffer (`:50–55`), builds the 50-row subtitle buffer (`:57–63`), focuses the
window, then loops `PushDrawingBuffer(vb)` → `DecodeFrame(vb)` → optional subtitle strip →
`SwapBuffers(0)` (`:69–91`), removing the controls on the way out (`:93`). Only `DecodeFrame` is
format-specific; for `.wbm` that is `VLCPlayer`, which asks a libVLC-shaped backend for the frames
(`VLCPlayer.cpp:31–37`, the plane callbacks).

**Port.** The engine half is complete and documented (`MoviePlayer.play` installs the controls,
reads `services.video.drawingBuffer`/`subtitleBuffer`, `stop()` resets the fade). But the shipped
host never uses it: `apps/game/main.js:500` passes `createWebMovieFactory(...)`, which returns a
`BrowserMoviePlayer extends MoviePlayer` whose `play()` (`platform-web/src/video.js:101–125`) sets
`isPlaying`, hands off to an `HTMLVideoElement`, and resolves when it ends. No buffer is pushed, no
subtitle strip is drawn, no `MoviePlayerControls` is installed, no `timerWait` runs. And the factory
only builds `movies/<ref>.wbm` (`video.js:134–140`), so a ref that is really `.mve`/`.bik` (all of
classic BG2/IWD/BG1, the demo, and PST) cannot open.

**Impact.** (a) The engine's `.mve`/`.bik` route (`createMoviePlayer` → `MOVIE_PLAYER_PLUGINS`,
`MVEPlayer`/`BIKPlayer`) and the ported `.wbm` route (`VLCPlayer`) are both dead in the only host —
so the movie _mechanism_ the docs describe as ported is not the visible path (rule 13). (b) A
classic-data session on the web has no cutscenes at all, which is a real regression class for the
"universal engine" rule 15 target even though BG2:EE is first. (c) Subtitles and the
key/mouse skip law come from the element's own events instead of `MoviePlayerControls`
(`MoviePlayer.cpp:128–141`), so "`s` toggles subtitles, any other key stops" is not the engine's.
`movies.md §5` states the split honestly ("the codec seam, not a drawing surface"), which is why
this is P3 rather than P1 — but the split is at the wrong place: the seam upstream has is
`DecodeFrame`, not `Play`.

**Suggested fix.** Supply the libVLC-shaped backend over `HTMLVideoElement` (a `requestVideoFrame`
/ rAF loop that copies the decoded frame into the `lock` planes, `libvlc_video_set_callbacks`
semantics), so `VLCPlayer.decodeFrame` + `MoviePlayer.play` become the visible `.wbm` path and the
subtitle strip and controls come back. Keep `BrowserMoviePlayer` only if it is then used as a
_backend_, not as a player. If the loop stays host-side, record it as a deviation in
`decisions.md` and in `movies.md` with the reason, and say plainly that classic-data movies do not
play.

**Pinning test.** `docs/tests/presentation/movies.seams.test.js` already pins the two halves; add a
host-level assertion that `makeMoviePlayer` for a `.wbm` ref returns a player whose `play()` pushes
at least one video buffer through the injected video seam and installs a controls subview on the
window (a spy `win.addSubviewInFrontOfView`), and that a `.mve` ref is resolved through
`createMoviePlayer` rather than a fixed `movies/<ref>.wbm` path.

### UE-PI-5 - `sdl-compatibility.md` lists three ported mechanisms as "not ported"

`mechanics/runtime/sdl-compatibility.md:87–88` reads "Not ported: `ProcessControllerEvent`,
`ProcessAxisMotion`, touch/gesture branches (no pads or touch devices reported)."

Reality: `SDL20Video.js:792–890` ports `ProcessControllerEvent` (device add/remove, axis routing to
`GamepadControl`, the d-pad soft keyboard, `SDL_GameControllerOpen`); `SDLVideo.js:245–300` ports
`ProcessAxisMotion`; `SDL20Video.js:912–958` ports `SDL_FINGERDOWN`/`UP`/`MOTION` and
`SDL_MULTIGESTURE`, with `getTouchFingers` at `:875–888`. Two of them are pinned
(`r1926-sdl-axis-motion.test.js`, `r1337-sdl-gamepad.test.js`), and the page's own §"SDL behaviour
the input path keeps" describes the gamepad and touch adapter work in detail — so the sentence
contradicts the rest of the same page.

**Impact.** Rule 10 says later work must cite the docs instead of re-reading the C++; a page that
says "not ported" makes a reviewer skip the two areas where I found UE-PI-1 and UE-PI-3. The page is also
the spec for rule 23's proxy work.

**Fix.** Replace the sentence with what is actually missing (nothing in the driver's event branches;
the gap is the _configuration_ wiring, UE-PI-1) and add the two pins to its §Input list. Record the
correction in `found-issues.md` as a doc row.

### UE-PI-6 - two SDL rect laws the proxy does not keep

`packages/sdl/src/SDL_render.js`.

(a) `SDL_RenderCopy`/`RenderCopyEx` with a NULL `dstrect`. SDL 2's `SDL_RenderCopyF` centres the
**unscaled** texture in the current viewport (`real_dstrect.x = viewport.w/2 - texture->w/2`,
`y` likewise, `w = texture->w`, `h = texture->h`). The port does `const d = dstrect ?? view`
(`:631`) — a full-viewport stretch. Nothing in the ported driver hits it today (all four
`SDL_RenderCopy*` call sites pass an explicit rect: `SDL20Video.cpp:223, 416, 431, 587`), so the
defect is latent; but the proxy is the layer that must keep SDL's quirks for the next caller
(rule 23), and GemRB's own `RenderCopyShaded` takes a `const SDL_Rect*` that a future patch may
legitimately leave NULL.

(b) `SDL_RenderSetClipRect` with a zero-area rect. SDL stores the rect and sets
`is_clip_rect_enabled = (rect->w && rect->h)` — a zero-width or zero-height clip **disables**
clipping. The port stores it unconditionally (`:426`) and `pixelClip()` (`:130–140`) intersects the
viewport with it, so the same input draws **nothing**. Every prior `setScreenClip` path in the
engine (`Video::SetScreenClip`, `View::Draw`) filters invalid regions first, which is why no test
has caught it; a single malformed `Region` reaching `SDL_RenderSetClipRect` turns a window blank
instead of unclipped.

**Fix.** Centre the texture for a NULL dstrect; ignore a clip whose `w` or `h` is 0. Both are
three-line changes with SDL's own comment as the cite.

**Pinning test.** `packages/sdl/test/` (or the existing render-geometry suite): a 10×6 texture into
a 100×100 viewport with `dstrect = null` must land at (45, 47); `SDL_RenderSetClipRect({w: 0})` then
`SDL_RenderFillRect` over the whole target must fill it, and `SDL_RenderIsClipEnabled` must answer 0.

### UE-PI-7 - a silent division guard the refusal gate cannot see

`Slider::SetPosition(const Point&)` (`core/GUI/Slider.cpp:56–81`) divides by `KnobStep`
(`:72` `int befst = xmx / KnobStep;`) with no guard — a CHU slider authored with step 0 is a
SIGFPE upstream. `core/GUI/Slider.js:85` guards it (`if (!this.knobStepsCount || !this.knobStep)
return;`) and says nothing. Rule 12 requires every guard early-return to log; the comment
("An empty step range leaves the knob at its authored starting position") documents the behaviour
to a reader but leaves the player and the next debugger with a dead control and no line in the dev
console. `scripts/check-refusal-logs.mjs` only audits `return GEM_ERROR` (37 sites, 0 unlogged), so
the gate cannot see this class.

**Fix.** `Log(LogLevel.WARNING, "GUI", "Slider {}: knobStep=0, refusing the position move
(Slider.cpp:72 divides by it)", this.controlId)` before the return. Consider widening
`check-refusal-logs.mjs` to guard-shaped early returns in `core/GUI/**`.

**Pinning test.** A `Slider` with `knobStepsCount = 0` receives `onMouseDown` at (50,50); assert no
throw **and** that the log captured one WARNING naming the control.

## Verified clean

Read in full against the oracle, no deviation found:

- **`WindowManager::DrawWindows`** (`WindowManager.js:319–452` ≡ `WindowManager.cpp:624–731`):
  HUD clear, the empty-stack bail, the game-window branch with the zoom scale buffer, the
  `FadeColor` rect inside the visible branch, back-to-front loop, the front-only occlusion test with
  the `AlphaChannel|Invisible` and `NeedsDraw` conditions, the two `drawFrame` arms, the modal shadow
  - `BlitVideoBuffer(BLENDED)`, `DrawWindowFrame`, the `+5`/`+10` debug outsets and the trailing
    `SetScreenClip(nullptr)`. The one deviation (`windows.length === 0 && !gameWindowDrawnExternally`,
    `:353–354`) is marked and recorded.
- **`DrawMouse` / `DrawCursor` / `DrawTooltip`** (`:463–482`, `:492–527`, `:631–700` ≡
  `WindowManager.cpp:476–586`): the `MOUSE_NONE`/`MOUSE_NO_CURSOR`/`MOUSE_NO_TOOLTIPS` gates, the
  `gameWin->View::Cursor()` priority chain (the `View.prototype.cursor.call` trick is the right
  reading of `:503`), the disabled-cursor GREY blit, the delayed-text reset/sound law — including
  the inherited `Clamp(pos.y, halfW, …)` quirk at `:580`, kept with a comment. No host-painted arrow
  or `title=` stand-in anywhere.
- **`DrawWindowFrame` / `WinFrameEdge`** (`:601–630`, `:558–600`): the three width arms (no suffix
  below 800), one-probe refusal, cached misses, the four edge positions and `frame_flags`.
- **`View::Draw`** (`View.js:887–935` ≡ `View.cpp:237–308`): all eleven steps in order, including
  `needsDraw` computed _before_ `WillDraw`, `DrawSubviews` unconditional, `dirty = false` after
  `DidDraw`, the `DebugMode::VIEWS` overlay and the clip restore. The six point conversions and both
  round-trip identities match the table in `window-drawing.md`; **WPC-1 has landed**
  (`View.js:656–659` — the `convertPointFromWindow` root branch is the identity, `FromScreen` keeps
  the root term at `:692–694`) and so has **VIN-1**
  (`GameControl.js:470–475` `convertPointFromScreen` with the `scale === 100` arm, and the unscaled
  edge-scroll conversion at `:1768`); **VIN-2**'s screen-space event coordinates are preserved: the
  handlers get `(view-local point, screen event)` via `View.#mouseArgs`, and `onTouchGesture` /
  `onControllerAxis` convert only the local copy (`:322`, `:336`).
- **`Window`** composition: `willDraw` buffer origin, the disabled-window overlay drawn buffer-local
  and shrunk to the scale buffer, `blitVideoBufferFully` on the scale-buffer pop, and the
  `hitTest`/`subviewAt` conversion direction (`Window.js:606, 630, 864–868` ≡ `Window.cpp:326–338,
515, 541–545`).
- **Fonts** — `Font::StringSize` law by law (`Font.js:397–489` ≡ `Font.cpp:569–665`):
  `WILL_WRAP`/`APPEND_TO_LINE` macro expansion, the `forceBreak` arm with its `wordW <= stop->w`
  condition, cumulative `spaceW`, the `\n` vs `\r` split, the `stop->h` break, the
  `eos && stop->w && wordW < stop->w` extra max, the trailing `(w==0 && wordW==0) || !newline`
  space add and `numChars--` under `forceBreak`. 16-bit `ieWord` wrap kept (`& 0xffff`).
  `Label` (`SetText`/`SetAlignment` single-line/no-calc arms/`LOWER_LABEL_TEXT`) and
  `Tooltip`/`TooltipBackground` (unroll animation, curl-less fallback, the recorded BG2:EE curl-gap
  deviation) match.
- **`TextArea`** `appendText` (`TextArea.js:562–612` ≡ `TextArea.cpp:446–510`): the 100-line
  `ClearHistory` trim deferred 500 ms, the `[`-markup branch, the cap-span branch incl. the
  `h > LineHeight` three-pixel gutter and the whitespace prefix, `updateScrollview` **before** the
  `AutoScroll` bottom scroll. `SetSpeakerPicture`, `UpdateTextFrame`, `SetScrollbar` and
  `ScrollView::ContentView::WillDraw` match `window-drawing.md`'s cites.
- **`Button`** `drawSelf`/`drawLabel` (`Button.js:368–470` ≡ `Button.cpp:107–245`): state→image
  table, `SHADE_BASE`, the pressed push offset, the centred picture with the HORIZONTAL overlay arm
  and the `Picture->Frame.origin + r.origin` quirk, the animation `BlendBlack`→`ONE_MINUS_DST`
  choice, borders with the pulse mix, and the two upstream `FIXME`s kept.
- **`EventMgr.dispatchEvent`** (`EventMgr.js:428–543` ≡ `EventMgr.cpp:227–330`): repeat counters and
  the 250 ms `DCDelay` radius test, `CaptureMouse` on press/`StopTextInput`, the
  `AllMouseMask`/touch bookkeeping, and the non-screen `StopTextInput`.
- **`Progressbar`** (linear vs animated, `unsigned` product wrap, knob blits at `Point()`),
  **`Slider`** value mapping (`short` `aftst` wrap, `usigned` dict write), **`Console`** (history
  `CircularBuffer`, 1-based span values, ALT-executes), **`Animation.NextFrame`** (freeze/pause
  compensation, `1000/fps` truncation, whole-frame skip, `Once` end, `uint16` wrap).
- **`TileOverlay`** classic path (`drawOverlay` re-advances `GetAnimation(0)` in the BG1 arm exactly
  as `TileOverlay.cpp:89–92`), and the EE water branch is the recorded WATER-1 deviation with its
  pixels pinned.
- **`FogRenderer`** (`drawFog` queue coalescing, the three-flag `DrawExploredCell` /
  `TRANSPARENT_FOG` `DrawVisibleCell`, `OPAQUE_FOG`/`TRANSPARENT_FOG` values, `drawVPBorders`,
  geometry smoothing) matches `FogRenderer.cpp:46–400`.
- **Lighting/tint**: `Game::GetGlobalTint` hour windows and the rain exception (`Game.js:1367–1393`
  ≡ `Game.cpp:2197–2224`), `applyGlobalTint`'s `ShaderTint`-vs-overwrite fold (`:1628–1639` ≡
  `:2227–2239`), `Game::Infravision` (`:1898–1925` ≡ `:2156–2188`) **and its only consumer**, the
  actor draw's `HasBodyHeat && PartyHasInfravision && !IsDay && AT_OUTDOOR && !AF_DREAM` red (white
  under `RULES_3ED`) tint (`Actor.js:6369–6381` ≡ `Actor.cpp:8801–8813`).
- **`MoviePlayer`** timer law (`timerWait` strict `>`, subtract-per-interval, sleep remainder,
  re-stamp), `Stop`'s `FadeColor.a = 0`, the `frameWait <= 0` refusal, `MoviePlayerControls`
  install/remove, and `Interface.playMovie`'s `IsStar` refusal + `mvesnd` override/sound_override
  columns (`Interface.js:4132–4160` ≡ `Interface.cpp:2109–2127`).
- **SDL proxy shapes**: `SDL_Event` as a 56-byte C union with per-member views over one buffer
  (`SDL_event_union.js`), the renderer's viewport/scale/clip → target-pixel math and the
  `SDL_SetRenderTarget` view reset (`SDL_render.js:78–151, 390–427`), blend-mode factor
  decomposition and the GLES2 blend funcs (`render/webgl.js:58–100`), surface colour-key/palette/
  `ConvertSurfaceFormat` key→alpha law (`SDL_surface.js:100–213`), and the wheel sender's
  per-axis accumulation (`index.js`, `docs` §"SDL behaviour the input path keeps").
- **No DOM/node leakage** in the engine files read (`core/GUI/**`, `core/Video/**`,
  `plugins/SDLVideo/**`): every browser concept sits in `platform-web/*` or `apps/game/*`, and the
  one host-named seam inside the engine (`GamepadControl.lastAxisMovementTime`, UE-PI-3) is my finding,
  not a purity break.

## Unverified / needs data

- **UE-PI-2's "BG2:EE does not dim" half.** Code-provable: the engine's only dim is the modal shadow,
  and the host's rect fires for non-modal windows too. Not provable here: what the retail client
  does behind the inventory. Settle with a screenshot of BG2:EE with the inventory open, or a
  GemRB windowed run — I have neither on this box.
- **PST:EE.** `_blobs_/` holds BG:EE, BG2:EE and IWD:EE only — no PST install. So the PST-only
  paths in scope (`AT_PST_DAYNIGHT` tint, `GFFlags::ONSCREEN_TEXT` overhead tooltips and the
  `overHead` lift in `DrawMouse`, `PSTOpcodes`, the PST offscreen glyph clip) are ported but
  unexercised on real data. A PST:EE data run would settle them; until then I would not call them
  verified.
- **Touch end-to-end.** `sdl-input.js` (pointer → SDL touch device 1) and
  `SDL20Video.js:912–958` exist and are unit-pinned, but no touch device is available, so the
  full path (`FingerDown` → `EventMgr.mousePos` → `GameControl.onTouchDown` → HP strip) is
  unverified. A synthetic three-event sequence through `createSDLInput` + a stub canvas would close
  most of it headlessly.
- **Gamepad end-to-end.** No controller here; UE-PI-1/UE-PI-3 are code-provable but the "cursor does not
  move" claim is derived arithmetic (`0.02 × |v|^1.03 × dt`), not a run.
- **UE-PI-6(b) reachability.** I could not construct a path that hands a zero-area `Region` to
  `SDL_RenderSetClipRect` today (every caller filters first). A run with a deliberately 0-height
  CHU control (or a direct proxy call) settles whether SDL's "no clip" answer ever matters.
- **EE water / 32-bit pause grey (WATER-1, GREY-1).** Documented deviations with pixel tests; I did
  not re-derive the AR0300 census (374 cells) or re-run the paused-area comparison.
- **`CharAnimations` stance and cycle selection** — sampled, not audited: method coverage is
  complete and `findAvatarRow` (`Avatars.js:333–343`) is exactly `CharAnimations.cpp:632–639`
  (descending scan for the last `AnimID <= id`, the `ONE_BYTE_ANIMID` mask included), but the
  suffix ladder (`AddMHRSuffix`/`AddLR3Suffix`/`AddSixSuffix`) and `GetAnimType` were not
  re-derived line by line. `docs/engine/mechanics/presentation/animation-stances.md` claims a
  verified pin; a reviewer should read that page's table against `CharAnimations.js` directly.
- **`Interface` message window / action bar** (`Interface.js`, `message-window-and-action-bar.md`)
  and `Map.js`'s interleaved painter pass (`draw-order.md`) were treated as verified by their
  audits; I did not re-derive them.

## Recommended fix order

1. **UE-PI-1** (P2) — one statement, kills a whole "ported" feature's inertness (controller cursor),
   and the config keys currently lie. Cheapest real win.
2. **UE-PI-2** (P2) — one host rect to delete; restores the engine's modal shadow as the only dim, and
   removes a doubled shadow on every modal. Decide the retail-EE question at the same time.
3. **UE-PI-3** (P3) — one line to delete; must land with UE-PI-1 or the gamepad path stays mis-timed.
4. **UE-PI-4** (P3) — the real work (VLC backend over `HTMLVideoElement`, or a recorded deviation +
   an honest "classic movies do not play" line). Needs an owner decision first.
5. **UE-PI-5** (P4) — the doc sentence that caused 1–3 to be skipped; fix it with the same commit as
   UE-PI-1/UE-PI-3 and add a `found-issues.md` row.
6. **UE-PI-6** (P4) — two SDL laws in the proxy, with four-line tests; do it before the next renderer
   change.
7. **UE-PI-7** (P4) — one log line; optionally widen the refusal gate.
