# Audit — pause / unpause behaviour (2026-12-12, r2330)

Scope: every place GemRB reads or changes the soft pause (`DF_FREEZE_SCRIPTS` /
`Interface::IsFreezed`) and what the pause changes: scripts, time, animations,
palettes, projectiles, input and HUD feedback. Each site was compared with the
port. The behaviour law is in [`specs/pause.md`](specs/pause.md).

## Oracle sites and port status

| #   | Oracle site                                                | What pause does                                                                                                 | Port                                                                                | Status    |
| --- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------- |
| 1   | `Interface.cpp:4051–4074` SetPause                         | flips the flag; refused in cutscenes unless PF_FORCED; Paused/Unpaused in red; PST display text (time 0)        | `core/Interface.js` `setPause`                                                      | clean     |
| 2   | `Interface.cpp:4042–4049` TogglePause                      | toggle; Off with no GameControl                                                                                 | `core/Interface.js` `togglePause`                                                   | clean     |
| 3   | `Interface.cpp:4076–4110` Autopause                        | quiet pause + the autopause string, optional centring                                                           | `boot.js` `autopauseImpl`                                                           | clean     |
| 4   | `Interface.cpp:1892–1911` GameLoop / `:1887` IsFreezed     | `update_scripts = !(flags & DF_FREEZE_SCRIPTS)`; frozen → `GlobalTimer::Freeze`                                 | `core/Interface.js` `gameLoop` / `isFreezed` / `gsUpdate`                           | clean     |
| 5   | `GlobalTimer.cpp:5–29` Freeze                              | only the viewport scroll and `RealTime` advance                                                                 | `core/GlobalTimer.js` `freeze`                                                      | clean     |
| 6   | **`Animation.cpp:55–124`** LastFrame / NextFrame           | a `gameAnimation` holds its frame while frozen, and on resume shifts `starttime` by the gap (no skipped frames) | `core/Animation.js` — `isFreezed` **defaults to never frozen, nothing installs it** | **PAU-1** |
| 7   | `Projectile.cpp:1315–1318` Update                          | a frozen projectile does not step                                                                               | `core/Projectile.js:1571` reads `services.isFreezed` — **boot never supplies it**   | **PAU-2** |
| 8   | `View.cpp:854–857` controller START                        | `core->TogglePause()`                                                                                           | `View.js:355` calls `manager.services.togglePause` — **the host manager lacks it**  | **PAU-3** |
| 9   | `GameControl.cpp:779–781` space key                        | soft pause toggle                                                                                               | `GameControl.js:1822` → boot `togglePause`                                          | clean     |
| 10  | `Clock.py:20` pause dial                                   | `GemRB.GamePause(2, 0)` — unforced toggle                                                                       | `GUIScripts/Clock.js:30`                                                            | clean     |
| 11  | `Map.cpp:929–932` DrawMap                                  | EE only (`HasEEEffects`): pause greys the world like a timestop (overlays, area anims, actors, scripted anims)  | `core/Map.js:2287–2294`                                                             | clean     |
| 12  | `Map.cpp:1130` particles                                   | sparks update only when GameTime advanced → frozen on pause                                                     | `core/Map.js:2463`                                                                  | clean     |
| 13  | `Map.cpp:1152–1153` weather                                | `DrawWeather(viewport, update)` — rain/snow stop moving                                                         | `core/Map.js:2482–2483`                                                             | clean     |
| 14  | `Map.cpp:472` UpdateScripts                                | stop after ProcessActions                                                                                       | `core/Map.js:840`                                                                   | clean     |
| 15  | `GameControl.cpp:419–426` AlwaysCenter                     | the spotlight follow runs only unpaused                                                                         | `GameControl.js:2917`                                                               | clean     |
| 16  | `GameControl.cpp:596–601` last-actor arrow                 | hidden while paused                                                                                             | `GameControl.js:862`                                                                | clean     |
| 17  | `GameControl.cpp:611–620` ONSCREEN_TEXT                    | display text does not count down while paused                                                                   | `GameControl.js:886`                                                                | clean     |
| 18  | `GameControl.cpp:2107` trap click                          | no click trigger while paused                                                                                   | `GameControl.js:1187`                                                               | clean     |
| 19  | `Actor.cpp:8505–8530` ShouldDrawCircle                     | circles always drawn on pause                                                                                   | `Actor.js:9971`                                                                     | clean     |
| 20  | `Actor.cpp:7964` walk sounds                               | no footsteps in dialog or pause                                                                                 | `Actor.js:10435`                                                                    | clean     |
| 21  | `Game.cpp:1524` PartyOverflow                              | never while paused                                                                                              | `Game.js:591`                                                                       | clean     |
| 22  | `DialogHandler.cpp:115–127`                                | a dialog without pause bits freezes scripts                                                                     | `DialogHandler.js:155`                                                              | clean     |
| 23  | `Actions.cpp:3698–3700` TextScreen, `:6540–6551` PauseGame | quiet pause; PauseGame sets the flag, ScriptPaused in red, waits 1                                              | `ActionLinks.js:6221`, `:5541`                                                      | clean     |
| 24  | `SDLVideo.cpp:126–140` BlocksEvents                        | a pause inside a cutscene lets events through                                                                   | `SDLVideo.js:198`                                                                   | clean     |
| 25  | `SDL20Video.cpp:968–975` minimise                          | touch hosts pause on minimise                                                                                   | `SDL20Video.js:1008`                                                                | clean     |
| 26  | `CharAnimations.cpp:2723` PulseRGBModifiers                | **not** paused — colour pulses run on wall-clock ms                                                             | `CharAnimations.js` (wall clock)                                                    | clean     |
| 27  | `ScriptedAnimation.cpp:443–451` VVC start delay            | **not** paused — the delay counts wall-clock ms                                                                 | `ScriptedAnimation.js`                                                              | clean     |
| 28  | host menu action `pause` (`apps/game/main.js:1388`)        | no upstream counterpart; upstream's only pause controls are rows 9, 10 and 8, all unforced                      | toggles with `{ forced: true }`, bypassing the cutscene refusal (row 1)             | **PAU-4** |

## Findings

- **PAU-1 (P1, animation).** `Animation` takes `isFreezed` only as a constructor
  option, and no caller passes one, so `core->IsFreezed()` is always false. During
  a pause every `gameAnimation` keeps playing: actor stances, area animations,
  animated tiles (water), VVCs, projectile sprites and the clock's `CGEAR`/`CPEN`
  (`Clock.py:17,26`, `A_ANI_GAMEANIM`). The resume gap correction
  (`Animation.cpp:94–99`) never runs. Fix: `Animation` reads one engine-wide freeze
  probe, the same way it reads its clock (`setAnimationClock`), and `Interface`
  installs `isFreezed` into it.
- **PAU-2 (P3, projectile).** `projectileServices` has no `isFreezed`, so the
  `Projectile.cpp:1315` gate is inert. It matters for `Update` calls outside the
  global timer, such as `Projectile.cpp:194` (an inserted projectile), `:1446`
  (children) and `:1660`. Fix: pass `isFreezed` to the projectile services.
- **PAU-3 (P3, input).** The host `WindowManager` services have no `togglePause`,
  so the controller START button (`View.cpp:854–857`) does nothing and logs nothing
  (rule 12). Fix: expose `togglePause` from boot through `Interface.togglePause`
  and add it to the manager services.
- **PAU-4 (P3, host).** The host `pause` menu action forces the pause
  (`PF_FORCED`), so it pauses inside a cutscene. Upstream refuses that for every
  player control (`Interface.cpp:4055`). Fix: use the same unforced toggle.
