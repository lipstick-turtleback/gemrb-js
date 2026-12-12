# Pause — what freezes and what keeps running

The soft pause is a single bit, `DF_FREEZE_SCRIPTS` (`GameControlDefs.h:12`), held in
`GameControl::DialogueFlags`. A new GameControl starts **paused**
(`GameControl.h:76`). Each game tick, `Interface::GameLoop` copies the bit into
`update_scripts = !(flags & DF_FREEZE_SCRIPTS)` (`Interface.cpp:1892–1898`).
`Interface::IsFreezed()` returns `!update_scripts` (`:1887–1890`) and is the
query the rest of the engine uses. Dialogs without pause bits, `TextScreen`,
`PauseGame` and autopause set the same bit (audit table:
[`audit-pause-2026-12-12.md`](../audit-pause-2026-12-12.md)).

## Entering and leaving

- `SetPause(state, flags)` (`Interface.cpp:4051–4074`). Without `PF_FORCED` it is
  refused in cutscene mode. A real change flips the bit. Unless `PF_QUIET`, it
  shows `HCStrings::Paused` / `Unpaused` in red, and when pausing it also sets the
  ONSCREEN_TEXT display text with time 0, which unpausing removes at once (PST).
- `TogglePause` (`:4042–4049`) is the space key (`GameControl.cpp:779–781`), the
  controller START button (`View.cpp:854–857`) and the clock dial
  (`Clock.py:20`, `GamePause(2, 0)`). All of them are unforced, so they do nothing
  in a cutscene.
- `Autopause` (`:4076–4110`) does a quiet `SetPause`, then shows
  `ApUnusable + flag` in red and may centre on the target.
- `PauseGame` (`Actions.cpp:6540–6551`) ORs the bit directly, bypassing the
  cutscene refusal, shows `ScriptPaused`, and gives the sender a 1-tick wait.
- `TextScreen` (`Actions.cpp:3698–3700`) does a quiet pause.

## Frozen while paused

- **Game time and scripts.** `GSUpdate(false)` calls `GlobalTimer::Freeze`
  (`GlobalTimer.cpp:5–29`). Only the viewport scroll and `Game::RealTime` advance.
  No `AdvanceTime`, fog, effects, projectiles, area/actor scripts, banter or
  boredom. `Map::UpdateScripts` returns right after the first `ProcessActions`
  (`Map.cpp:472`).
- **Every `gameAnimation`** (`Animation.cpp:55–124`). While frozen, `NextFrame`
  holds `time = lastTime` and sets `paused`. On the first unfrozen call it moves
  `starttime` forward by the gap (`:94–99`), so playback resumes on the same frame
  with no skip. `LastFrame` keeps `starttime = lastTime`. The flag is set on actor
  stances (`CharAnimations.cpp`), area animations (`AreaAnimation.cpp:64`), VVCs
  (`ScriptedAnimation.cpp`), animated tiles (`TISImporter.cpp`), projectile
  sprites (`Projectile.cpp`) and GUI button animations made with
  `A_ANI_GAMEANIM`, such as the clock's `CGEAR`/`CPEN` (`Clock.py:17,26`). Other
  GUI animations keep running.
- **Projectiles** do not step (`Projectile.cpp:1315–1318`), even when `Update` is
  called outside the timer.
- **Particles** update only when `GameTime` has moved since the last draw
  (`Map.cpp:1130`). **Weather** is drawn without updating (`Map.cpp:1152–1153`).
- **ONSCREEN_TEXT** does not count down (`GameControl.cpp:611–620`).
- **AlwaysCenter** does not follow the selected actor (`GameControl.cpp:419–426`).
- **Footsteps** are not played (`Actor.cpp:7964`). A trap click does not trigger
  (`GameControl.cpp:2107`). The party-overflow screen does not open
  (`Game.cpp:1524`).

## Changed while paused

- **EE grey.** With `HasEEEffects` (bg2ee/bgee/iwdee `gemrb.ini`), the pause greys
  the world like a timestop (`Map.cpp:929–932`): overlays, area animations, actors
  and scripted animations get `BlitFlags::GREY`.
- **Selection circles** are always drawn (`Actor.cpp:8511–8530`), and the
  last-actor green arrow is hidden (`GameControl.cpp:596–601`).
- **Cutscene input.** `BlocksEvents` lets events through during a cutscene while
  the game is paused (`SDLVideo.cpp:136–139`), so the IWD exit text screen works.

## Not paused (upstream runs these on wall-clock ms)

- `CharAnimations::PulseRGBModifiers` (`CharAnimations.cpp:2723–2760`): palette
  colour pulses (glow effects) keep pulsing.
- The VVC start delay (`ScriptedAnimation.cpp:443–457`).
- The global GUI colour cycle (`Interface.cpp:1061`), the cursor, tooltips and
  every non-game GUI animation.

## Port notes

- `core->IsFreezed()` has one engine-wide value: `Interface.js` `isFreezed`,
  installed into `Animation` through `setAnimationFreezeProbe`, the same way the
  engine clock is installed through `setAnimationClock`. An `Animation` may still
  take its own `isFreezed` option (tests). Before the first `GameLoop`,
  `update_scripts` is false (`Interface.h:342`), so game animations are frozen,
  just as they are upstream before a game starts.
