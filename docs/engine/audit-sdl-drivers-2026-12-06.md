# Audit — `plugins/SDLVideo/SDLVideo.cpp` + `SDL20Video.cpp` (plan §6 row 4, first slice)

Round r1825. Census: `SDLVideo.js` **58.2 %** of a **67.3 % body-LOC ceiling** (336 of 499 lines are
bodies) — 86.5 % of reachable; `SDL20Video.js` **43.5 %** of a **61.9 % ceiling** (694 of 1122) —
70.3 % of reachable. Both files: **0 unresolved**, **0 UNCITED**, **0 `--cite-outside` strays**.
Remaining flags: 1 + 4 `SHALLOW`. Oracle: `_blobs_/gemrb-master/gemrb/plugins/SDLVideo/`.

Rule 23 governs this row: the driver is a literal port of GemRB's SDL driver and the proxy
(`@grb/sdl`) plays libSDL2, so nothing here changes driver behaviour to suit a host — the two gaps
that needed code were the driver's own missing half, and the cites were simply wrong.

## 1. Sixteen cites named the wrong body

`port-depth --cite-outside` found 16 cites in these two files that overlap no part of the body they
belong to. They were not random: the port had copied a block of line numbers from an older revision,
so whole families were shifted by a constant.

| family                                                                                                             | cited                                            | actual                                                                                          |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `SDLVideo.cpp` render/pointer helpers (`ConfigurePointer`, `CurrentRenderClip`, `DrawEllipseImp`, `DrawCircleImp`) | 333–336, 370–374, 380–384, 386–390               | **346–349, 384–388, 394–398, 400–404** (+13/+14)                                                |
| `SDLVideo.cpp` `BlitSpriteClipped`                                                                                 | 392–480 (and an inner `:395–404` about clipping) | **406–483**; the inner reference was to the wrong function entirely and now names the same span |
| `SDL20Video.cpp` buffer accessors (`ScratchBuffer`, `CurrentRenderBuffer`, `CurrentStencilBuffer`)                 | 331–335, 337–341, 343–347                        | **326–330, 332–336, 338–342** (−5)                                                              |
| `SDL20Video.cpp` input/state family (`StopTextInput` … `CaptureMouse`)                                             | 1020–1098                                        | **1037–1115** (+17)                                                                             |

`check-oracle-cites` could not see this: every cited line _exists_ in the file, it just belongs to a
neighbouring function. That is the CIT-1 ledger row's whole point, and this is its first plugin
tranche.

## 2. `CalculateCustomFullscreen` and the branch it feeds were missing

`SDL20Video.cpp:259–277` computes the KMSDRM soft-fullscreen size (keep the screen height, derive the
width from the display's aspect, bump an odd width to even), and `SetFullscreenMode`
(`:1078–1104`) uses it when valid. The port had neither: a comment said "no custom fullscreen size",
and the probe that would call it is unreachable because the SDL proxy's `SDL_GetWindowWMInfo` never
reports KMSDRM.

The probe stays unreachable — that is the proxy's faithful behaviour, and rule 23 says the proxy is
what we change if it ever matters. But the arithmetic and the branch are the driver's own law and cost
nothing: both are now ported (`calculateCustomFullscreen`, `customFullscreenSize`, the
`SetFullscreenMode` else-branch with `SDL_SetWindowSize`), so a host that does report KMSDRM gets
upstream's behaviour, and the desktop-fullscreen path is unchanged when no custom size is set.
`customFullscreenSize` is a `Size` (invalid until computed, `Size::IsInvalid` is non-positive —
`Region.h:133`), the division truncates like C (`Math.trunc`), and the odd bump is upstream's.

Pinned by `r1825-sdl20-fullscreen.test.js` (5): 1920×1080 → 1366 (odd bump), 1280×1024 → 960 (no
bump), the `>=` screen guard (a smaller display leaves the size invalid; an equal one yields the
screen), the non-zero ratio guard, the resize sequence of both branches, and the host-refusal case
(no `setFullscreen` capability → `false`, state unchanged). Mutation-checked three ways: dropping the
odd bump, changing `>=` to `>`, and dropping the `SDL_SetWindowSize` call each fail a test.

## 3. Two rows that live elsewhere, one that cannot be built

- `SetSurfacePalette` (`SDLVideo.cpp:486–498`) **is ported** — exported from
  `SDLSurfaceSprite2D.js`, beside its only caller (`SDLSurfaceSprite2D.cpp:246`). Folded.
- `SetWindowIcon` (`SDL20Video.cpp:20–36`, `#ifdef BAKE_ICON`) **cannot be built here**: the icon
  array is generated at configure time from `gemrb.png`, an asset this port does not carry, and the
  host owns the window/page icon. Folded. (BAKE_ICON is _on_ for upstream's default Linux build —
  `cmake/Helpers.cmake:601` — so the block is real, not dead; only the asset is missing.)

## 4. What is left on this row

Five `SHALLOW` rows, all rule-23 territory (a body that is large upstream and small here because the
proxy does the work):

| row                                     | up      | js     | note                                                                                                          |
| --------------------------------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------------- |
| `CreateSDLDisplay` `:114–257`           | 98 / 22 | 47 / 7 | window + renderer + logical size; the proxy owns window creation, so the branch count lives in `packages/sdl` |
| `RenderCopyShaded` `:460–588`           | 92 / 21 | 18 / 5 | the OPENGL_BACKEND branch is not built (CMakeLists.txt:53); the port's shaded copy is the SDL surface path    |
| `SwapBuffers` `:293–324`                | 24 / 2  | 7 / 0  | `SDL_RenderPresent` + the pending-flip bookkeeping                                                            |
| `DrawRawGeometry` `:613–649`            | 25 / 4  | 17 / 1 | raw-triangle path, gated by `CanDrawRawGeometry`                                                              |
| `CreateSprite` (`SDLVideo.cpp:351–366`) | 11 / 2  | 7 / 1  | surface → paletted sprite                                                                                     |

The next slice walks these five against the oracle and against `packages/sdl`'s semantics, exactly as
this one walked the cites and the fullscreen law. No behaviour was changed to fit a host this round.
