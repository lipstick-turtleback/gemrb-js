# Pause — what freezes and what keeps running

[Executable tests](../../test/runtime/pause.test.js) · [What a paused frame still does](../../test/runtime/pause.freeze.test.js) · [Specification](../index.md) · [Tick loop](tick-loop.md) · [Clocks](clocks.md) · [Rendering](../presentation/rendering.md)

The soft pause is a single bit, `DF_FREEZE_SCRIPTS` (`GameControlDefs.h:12`), held in
`GameControl::DialogueFlags`. A new GameControl starts **paused**
(`GameControl.h:77`). Each game tick, `Interface::GameLoop` copies the bit into
`update_scripts = !(flags & DF_FREEZE_SCRIPTS)` (`Interface.cpp:1897–1903`).
`Interface::IsFreezed()` returns `!update_scripts` (`:1892–1895`) and is the
query the rest of the engine uses. Dialogs without pause bits, `TextScreen`,
`PauseGame` and autopause set the same bit (audit table:
[`audit-pause-2026-12-12.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pause-2026-12-12.md)).

## Entering and leaving

- `SetPause(state, flags)` (`Interface.cpp:4049–4072`). Without `PF_FORCED` it is
  refused in cutscene mode **and in a dialog**: it calls `InCutSceneMode()`, whose
  `checkDialog` defaults to true (`Interface.h:459`). A real change flips the bit. Unless `PF_QUIET`, it
  shows `HCStrings::Paused` / `Unpaused` in red, and when pausing it also sets the
  ONSCREEN_TEXT display text with time 0, which unpausing removes at once (PST).
- `TogglePause` (`:4042–4049`) is the space key (`GameControl.cpp:782–784`), the
  controller START button (`View.cpp:854–857`) and the clock dial
  (`Clock.py:20`, `GamePause(2, 0)`). All of them are unforced, so they do nothing
  in a cutscene or dialog. Autopause is refused there too.
- `Autopause` (`:4076–4110`) does a quiet `SetPause`, then shows
  `ApUnusable + flag` in red and may centre on the target.
- `PauseGame` (`Actions.cpp:6568–6579`) ORs the bit directly, bypassing the
  cutscene refusal, shows `ScriptPaused`, and gives the sender a 1-tick wait.
- `TextScreen` (`Actions.cpp:3701–3703`) does a quiet pause.
- **Dialog end unpauses.** `EndDialog` clears every dialogue flag with
  `SetDialogueFlags(0, SET)` (`DialogHandler.cpp:172`), so a pause the player
  set before the dialog is gone afterwards. Cutscene mode never touches the bit
  (`Interface.cpp:2440–2454`).
- **GUI scripts.** A top window opened with `pause=True` (inventory, journal,
  records, mage/priest books, options) saves `GamePause(3, 1)`, forces a quiet
  pause and restores the saved state on close (`GUICommonWindows.py:149,198–199`).
  The map windows don't pause, and map travel unpauses (`GUIMA.py:26,56`). A store
  pauses unless it was opened over the inventory (`GUISTORE.py:139,211–213`). Text
  screens and the death window pause (`TextScreen.py:38`, `GUIWORLD.py:123`). Closing
  the load screen unpauses with the visible "Unpaused" message
  (`bg2/LoadScreen.py:70`, `GamePause(0, 0)`), because a new GameControl starts paused. Port deviation (LOADPAUSE-1): not while a
  text screen is open. The first scripts run in the half second before the window closes, and in Candlekeep one opens the
  text of the first chapter. Upstream then lets the game run behind the text (`closeSoon`, `GUIScripts/LoadScreen.js`).
- **Autopause reasons** (`Interface.h:172–184`) fire from `Actor.cpp`
  (UNUSABLE, ATTACKED, HIT, WOUNDED, DEAD, NOTARGET, ENDROUND),
  `Scriptable.cpp:878` (SPELLCAST), `Highlightable.cpp:266` (TRAP) and
  `Map::HandleAutopauseForVisible` (ENEMY, `Map.cpp:1686–1697`). ENEMY pauses only
  when no hostile was visible on the previous frame (`hostilesVisible`), and only
  once per actor (`IF_TRIGGER_AP`).

## Frozen while paused

- **Game time and scripts.** `GSUpdate(false)` calls `GlobalTimer::Freeze`
  (`GlobalTimer.cpp:17–31,108–120`). When the [viewport interval](clocks.md#two-time-checks-per-frame) elapses, pan, shake, fades and `Game::RealTime` can still advance.
  No `AdvanceTime`, fog, effects, projectiles, area/actor scripts, banter or
  boredom. `Map::UpdateScripts` returns right after the first `ProcessActions`
  (`Map.cpp:472`).
- **Every `gameAnimation`** (`Animation.cpp:55–124`). While frozen, `NextFrame`
  holds `time = lastTime` and sets `paused`. On the first unfrozen call it moves
  `starttime` forward by the gap (`:90–95`), so playback resumes on the same frame
  with no skip. `LastFrame` keeps `starttime = lastTime`. The flag is set on actor
  stances (`CharAnimations.cpp`), area animations (`AreaAnimation.cpp:76`), VVCs
  (`ScriptedAnimation.cpp`), animated tiles (`TISImporter.cpp`), projectile
  sprites (`Projectile.cpp`) and GUI button animations made with
  `A_ANI_GAMEANIM`, such as the clock's `CGEAR`/`CPEN` (`Clock.py:17,26`). Other
  GUI animations keep running.
- **Projectiles** do not step (`Projectile.cpp:1318–1321`), even when `Update` is
  called outside the timer.
- **Particles** update only when `GameTime` has moved since the last draw
  (`Map.cpp:1112`). **Weather** is drawn without updating (`Map.cpp:1134–1135`).
- **Overhead text** runs on GameTime (`OverHeadText.cpp:140–165`), so it stays on
  screen for the whole pause.
- **ONSCREEN_TEXT** does not count down (`GameControl.cpp:611–620`).
- **AlwaysCenter** does not follow the selected actor (`GameControl.cpp:419–426`).
- **Footsteps** are not played (`Actor.cpp:8004`). A trap click does not trigger
  (`GameControl.cpp:2140`). The party-overflow screen does not open
  (`Game.cpp:1528`).

## Changed while paused

- **EE grey.** With `HasEEEffects` (bg2ee/bgee/iwdee `gemrb.ini`), the pause greys
  the world like a timestop (`Map.cpp:911–914`). The tile overlays (`:945–946`),
  area animations, piles and scripted animations get `BlitFlags::GREY`. **Actors do
  not**: they grey only through `Game::TimeStoppedFor` (`:1038–1042`), which is a real
  Time Stop, never the pause.
  How the grey is applied to 8-bit and 32-bit sprites, and the port's deviation for
  32-bit EE tiles, is in [mechanics/presentation/rendering.md](../presentation/rendering.md#grey-and-sepia-pause-time-stop-dreams).
- **Selection circles** are always drawn (`Actor.cpp:8552–8570`), and the
  last-actor green arrow is hidden (`GameControl.cpp:596–601`).
- **Cutscene input.** `BlocksEvents` lets events through during a cutscene while
  the game is paused (`SDLVideo.cpp:136–139`), so the IWD exit text screen works.

## Not paused (upstream runs these on wall-clock ms)

- `CharAnimations::PulseRGBModifiers` (`CharAnimations.cpp:2868–2905`): palette
  colour pulses (glow effects) keep pulsing.
- The VVC start delay (`ScriptedAnimation.cpp:442–456`).
- Projectile travel steps on wall-clock ms (`Projectile.cpp:744–754`). A projectile
  in flight therefore catches up all at once on resume. This is upstream behaviour.
- Walk-sound spacing and the talk-circle timer (`Actor.cpp:4722`, `:7933`).
- The global GUI colour cycle (`Interface.cpp:1062`), the cursor, tooltips and
  every non-game GUI animation.

## Port notes

- `core->IsFreezed()` has one engine-wide value: `Interface.js` `isFreezed`,
  installed into `Animation` through `setAnimationFreezeProbe`, the same way the
  engine clock is installed through `setAnimationClock`. An `Animation` may still
  take its own `isFreezed` option (tests). Before the first `GameLoop`,
  `update_scripts` is false (`Interface.h:344`), so game animations are frozen,
  just as they are upstream before a game starts.

The [executable test](../../test/runtime/pause.test.js) pins that law from the
outside: a frozen `gameAnimation` holds its frame and latches `paused`, the resume
call shifts `starttime` by the whole gap so a 700 ms pause costs zero skipped
frames, `LastFrame` keeps `starttime = lastTime`, a non-game animation ignores the
freeze, and `isFreezed()` is `!update_scripts` — with `GameLoop` deriving it from
`DF_FREEZE_SCRIPTS`. The `ONSCREEN_TEXT` countdown (above) is pinned by
`packages/engine/test/gamecontrol-drawself.test.js`; the stance, area-animation
and VVC freezes ride the same `Animation`, so that test covers them by
construction. Not headlessly pinnable here: `CharAnimations::PulseRGBModifiers`,
the VVC start delay and the wall-clock projectile step are wall-clock readers
with no injected clock seam.

The `Freeze` side — the one branch a paused frame always takes — is pinned
separately in [the freeze test](../../test/runtime/pause.freeze.test.js):
`GlobalTimer.freeze()` steps an in-flight pan, runs the fade step and increments
`Game::RealTime`, while fog, effects, projectiles, `UpdateScripts`, banter and
boredom stay untouched; an early return inside the viewport interval
(`advance < 1000 / ticksPerSec`) increments nothing and leaves `startTime` alone.
