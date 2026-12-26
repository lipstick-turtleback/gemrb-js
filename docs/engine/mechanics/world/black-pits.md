# The Black Pits

[Executable tests](../../../tests/world/black-pits.test.js) · [The play-through](../../../../tests/integration/black-pits.test.js) · [Starting placement](area-placement.md) · [Specification](../index.md)

BG2:EE's arena campaign (areas `OH8000`–`OH8400`) runs on scripts that use Enhanced Edition rules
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

## The arena, fight by fight

All 19 fights of the campaign (`OHB_101` to `OHB_404`) were played headlessly, each won once by
killing the enemies by hand: every one began, ended and led back to the hub. So did the finale after
fight 404, from the uprising to the return to the main menu, and the five fights that follow the
campaign (`OHB_501` to `OHB_505`), with `OHB_POSTGAME` set by hand. How well the enemies fight was not judged.

- In the finale Dennaton speaks to `[PC]` from a dais about 750 pixels away. Upstream matches `[PC]`
  by sight (`Matching.cpp:96–122`), so the scene never ended. In a cutscene of an Enhanced Edition the
  nearest living party member in the area is addressed (`partyMemberOutOfSight`).
- `OHBCUT30.BCS`, the way back to the hub, runs as `Player1` and raises the party halfway. Upstream's
  `Resurrect` stops a creature's actions (`core/Scriptable/Actor.cpp:5474`), so with a fallen hero
  the ending stopped there. The creature that runs the cutscene keeps its actions here.
- `OHBARE2.BCS` clears the arena with the area-cast spell `OHBRSET` and places Elgia in the same
  response. See [spells cast by an area](../magic/projectiles.md#spells-cast-by-an-area).
- Its fights rely on the order of [area script slots](../scripting/bcs-interpreter.md#the-slots-of-an-area-script).

## Not done

- `OHB_POSTGAME`, which opens the five later fights, is only read by the shipped scripts and dialogues.
  Nothing in them sets it, so the original engine probably does. Here a finished campaign returns to
  the main menu and the five fights cannot be reached.
- `EquipWeapon()` is in no action table of BG2:EE, so the original ignores it too. The script
  `OHBMENAG` is named by the data but not shipped.
