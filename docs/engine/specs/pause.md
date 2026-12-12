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
  refused in cutscene mode **and in a dialog**: it calls `InCutSceneMode()`, whose
  `checkDialog` defaults to true (`Interface.h:457`). A real change flips the bit. Unless `PF_QUIET`, it
  shows `HCStrings::Paused` / `Unpaused` in red, and when pausing it also sets the
  ONSCREEN_TEXT display text with time 0, which unpausing removes at once (PST).
- `TogglePause` (`:4042–4049`) is the space key (`GameControl.cpp:779–781`), the
  controller START button (`View.cpp:854–857`) and the clock dial
  (`Clock.py:20`, `GamePause(2, 0)`). All of them are unforced, so they do nothing
  in a cutscene or dialog. Autopause is refused there too.
- `Autopause` (`:4076–4110`) does a quiet `SetPause`, then shows
  `ApUnusable + flag` in red and may centre on the target.
- `PauseGame` (`Actions.cpp:6540–6551`) ORs the bit directly, bypassing the
  cutscene refusal, shows `ScriptPaused`, and gives the sender a 1-tick wait.
- `TextScreen` (`Actions.cpp:3698–3700`) does a quiet pause.
- **Dialog end unpauses.** `EndDialog` clears every dialogue flag with
  `SetDialogueFlags(0, SET)` (`DialogHandler.cpp:172`), so a pause the player
  set before the dialog is gone afterwards. Cutscene mode never touches the bit
  (`Interface.cpp:2435–2449`).
- **GUI scripts.** A top window opened with `pause=True` (inventory, journal,
  records, mage/priest books, options) saves `GamePause(3, 1)`, forces a quiet
  pause and restores the saved state on close (`GUICommonWindows.py:149,198–199`).
  The map windows don't pause, and map travel unpauses (`GUIMA.py:26,56`). A store
  pauses unless it was opened over the inventory (`GUISTORE.py:139,211–213`). Text
  screens and the death window pause (`TextScreen.py:38`, `GUIWORLD.py:123`). Closing
  the load screen unpauses with the visible "Unpaused" message
  (`bg2/LoadScreen.py:70`, `GamePause(0, 0)`), because a new GameControl starts paused.
- **Autopause reasons** (`Interface.h:170–182`) fire from `Actor.cpp`
  (UNUSABLE, ATTACKED, HIT, WOUNDED, DEAD, NOTARGET, ENDROUND),
  `Scriptable.cpp:875` (SPELLCAST), `Highlightable.cpp:266` (TRAP) and
  `Map::HandleAutopauseForVisible` (ENEMY, `Map.cpp:1704–1715`). ENEMY pauses only
  when no hostile was visible on the previous frame (`hostilesVisible`), and only
  once per actor (`IF_TRIGGER_AP`).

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
- **Overhead text** runs on GameTime (`OverHeadText.cpp:140–165`), so it stays on
  screen for the whole pause.
- **ONSCREEN_TEXT** does not count down (`GameControl.cpp:611–620`).
- **AlwaysCenter** does not follow the selected actor (`GameControl.cpp:419–426`).
- **Footsteps** are not played (`Actor.cpp:7964`). A trap click does not trigger
  (`GameControl.cpp:2107`). The party-overflow screen does not open
  (`Game.cpp:1524`).

## Changed while paused

- **EE grey.** With `HasEEEffects` (bg2ee/bgee/iwdee `gemrb.ini`), the pause greys
  the world like a timestop (`Map.cpp:929–932`). The tile overlays (`:963–964`),
  area animations, piles and scripted animations get `BlitFlags::GREY`. **Actors do
  not**: they grey only through `Game::TimeStoppedFor` (`:1056–1060`), which is a real
  Time Stop, never the pause.
  - **Only paletted sprites turn grey in the default build.** With `OPENGL_BACKEND=None`
    (`CMakeLists.txt:53`, the build this port mirrors), GREY is applied by
    `SDLSurfaceSprite2D::ShadePalette` (`SDLSurfaceSprite2D.cpp:180–181`). For 32-bit
    sprites `PrepareForRendering` returns `NONE` (`:202–210`), and the non-GL
    `RenderCopyShaded` (`SDL20Video.cpp:565–587`) never reads GREY; only the GL shader's
    `u_greyMode` (`:478–485`) greys them. The EE TIS tiles are 32-bit PVRZ, so on BG2:EE
    the floor stays in colour while 8-bit BAM area animations (and any floor they carry
    in their own frames) turn grey. The colour key (index 0) is never shaded (`:167`).
    Live check of AR0300 on 2026-12-12: the tiles are `Bpp 4` and the area animations
    are `Bpp 1`.
- **Selection circles** are always drawn (`Actor.cpp:8511–8530`), and the
  last-actor green arrow is hidden (`GameControl.cpp:596–601`).
- **Cutscene input.** `BlocksEvents` lets events through during a cutscene while
  the game is paused (`SDLVideo.cpp:136–139`), so the IWD exit text screen works.

## Not paused (upstream runs these on wall-clock ms)

- `CharAnimations::PulseRGBModifiers` (`CharAnimations.cpp:2723–2760`): palette
  colour pulses (glow effects) keep pulsing.
- The VVC start delay (`ScriptedAnimation.cpp:443–457`).
- Projectile travel steps on wall-clock ms (`Projectile.cpp:744–754`). A projectile
  in flight therefore catches up all at once on resume. This is upstream behaviour.
- Walk-sound spacing and the talk-circle timer (`Actor.cpp:4684`, `:7893`).
- The global GUI colour cycle (`Interface.cpp:1061`), the cursor, tooltips and
  every non-game GUI animation.

## Port notes

- `core->IsFreezed()` has one engine-wide value: `Interface.js` `isFreezed`,
  installed into `Animation` through `setAnimationFreezeProbe`, the same way the
  engine clock is installed through `setAnimationClock`. An `Animation` may still
  take its own `isFreezed` option (tests). Before the first `GameLoop`,
  `update_scripts` is false (`Interface.h:342`), so game animations are frozen,
  just as they are upstream before a game starts.
