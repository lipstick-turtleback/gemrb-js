# The Black Pits

[Executable tests](../../../tests/world/black-pits.test.js) · [The play-through](../../../../apps/game/black-pits.test.js) · [Starting placement](area-placement.md) · [Specification](../index.md)

BG2:EE's arena campaign (areas `OH8000`–`OH8300`) runs on scripts that use Enhanced Edition rules
GemRB does not have. Upstream does not start it (`Start.py:60`). Every rule here is a port deviation
or extension (owner directive 2026-12-23, AGENTS.md rule 25). Its ground is the shipped scripts,
which cannot finish without it. No run of the original game was observed.

`?hero=random&campaign=blackpits` starts it. The test plays it from the shipped files: the tavern,
a lost brawl, the capture, a won and a lost arena fight.

## Who has to fall

Upstream always sets `ProtagonistMode` to `Yes` (`Game.py:22`), so the hero's death ends the game.
Here `EnterGame` chooses the team rule: the game ends when all six are down. `inBlackPits`
(`GUIScripts/GameCheck.js`) decides it from the game itself, so it also holds for a loaded game.

- `OH8000`, the tavern, is the exception. Its script carries a beaten party off and raises it, so a
  wipe there does not end the game (`Game.defeatIsScripted`).
- In the arena `OHBDEF01.BCS` ends the game with `GameOver(103098)` (action 366). Its number is the
  text of the death window. A wipe the engine notices itself still shows the usual text, 16498.
- Escape does not close the death window, in any campaign. Upstream closes every window on Escape
  (`Window.cpp:679–682`), which left a dead party with nothing to click.

## The raise

The party carries opcode 295 (`IE_DISABLECHUNKING`, spell `SPBP001`) and is raised by a healing
effect of 100 percent (opcode 17). Upstream's opcode 17 never revives. In an Enhanced Edition, a
percentage heal of 100 or more now revives a dead creature with opcode 295. This is inferred: the
mass raise in the same scene (`SPPR729`) reaches only creatures of specific 69, not the party.

## After a fight

- `AreaCheckAllegiance` counts the living only. Upstream counts corpses (`Triggers.cpp:4868`), and
  `OHBVIC01.BCS` would never see a victory. All its users in BG2:EE ask who is left.
- Dennaton's closing talk is opened with `Player1` alone, before the raise. When the hero is dead
  and the team rule holds, the first living member in the area answers (`standInForFallenHero`).
- The view follows a party that has left the shown area even when nobody is selected. Upstream
  needs a selection (`Interface.cpp:1903`), and a raised party has none.
- Voghiln greets the party once. The script remembers it in the creature's own variables; see
  [creature variables](../scripting/variables.md#a-creatures-own-variables-across-saves).

## Not done

`SetCutSceneBreakable`, `EquipWeapon()`, `FollowPath`, `ContinueGame` and `WaitForVoiceChannel` have
no handler, and `OHBMENAG` is named by the data but not shipped. The scenes played to the end
without them. Only the first arena fight was played.
