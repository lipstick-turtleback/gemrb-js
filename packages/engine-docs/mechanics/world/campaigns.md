# Campaigns beside the game's own

[Resource search](../resources/resource-search.md#expansions-in-an-archive-addon-1) · [The Black Pits](black-pits.md) · [Saves](../persistence/save-files.md) · [Executable tests](../../test/world/campaigns.test.js)

**Port addition (rule 25; CAMPAIGN-1).** GemRB reads the name of the campaign from a save (`Game.h:275`) and has an action
`MoveToCampaign` that only logs (`Actions.cpp:7905–7909`). It cannot start Siege of Dragonspear. This page says what the data ask for
and what the port does. The source is the data of BG1:EE with its expansion; the original was not watched.

## The table

`CAMPAIGN.2DA` has a row for each campaign that is not the game's own. BG1:EE has one, `SOD`, which comes with the expansion. BG2:EE has no
such table, and the game's own campaign has no row. The columns name:

- **other tables:** while the campaign is played, whoever asks for `STARTARE`, `STARTPOS`, `STRTGOLD`, `PDIALOG`, `INTERDIA`, `MASTAREA`,
  `NPCLEVEL`, `XPCAP`, `REPUTATI` and so on gets the campaign's table. No other code asks which campaign runs. A name is cut to the eight letters
  that a file has: `SODREPUTATI` is `SODREPUT.2DA`;
- **`WORLDSCRIPT`** the master script (`BDBALDUR`), **`WORLDMAP`** the map (`BGMAP`), **`INTRO_MOVIE`** the film (`SODCIN01`), and
  **`NAME`** the text of the button (44685).

## In the port

- `core/Campaign.js` reads a row. `boot.js` `enterCampaign` takes its tables, its script and its map, and puts the game's own back when it is left.
- **From the main menu:** a button starts it, in the place of the credits, which move one step down. The windows of BG1:EE were made
  without the expansion and have no button for it. The film is shown once, then comes the menu of a campaign, without a tutorial.
- **A new hero** starts in BD0120 with 64,000 experience (`START_XP`) and the equipment of `BDSTWEAP`. A `*` there is no item.
- **`MoveToCampaign`** takes a running game over: script, map and tables change, and the party goes to where a new one would begin (CAMPAIGN-2). An unknown name is logged, and the action ends in any case, or the cutscene would wait for ever.
- **A save** names its campaign, and loading it enters that campaign. All campaigns share one list of saves. The original keeps
  the expansion's in a folder of their own, `sodsave`.
- `?hero=random&campaign=sod` starts it without the menus.

## The passage from the first game

With the expansion, the script of AR0125 waits for Sarevok's death. It saves, and starts the scene `BDSODTRN`, which

1. sets `EndOfBG1` to 2 and `SOD_fromimport` to 1, copies what lies on the ground to BD0120, wakes the dead and lets 72,000 ticks pass;
2. shows the films `ENDMOVIE`, `ENDCRDIT` and `SODCIN01`, [one after the other](../presentation/movies.md);
3. calls `MoveToCampaign("SoD")`. No script moves the party, so the action does.

In BD0120 Imoen leaves the party, and her things go into a chest, which later stands in the palace BD0103. There most companions leave, and the
party's bags go into `PlayerChest00`, whose content follows from camp to camp. Both are work of [`TakeCreatureItems` and
`MoveContainerContents`](containers.md#chests-that-take-takeitems-1). Pinned by `tests/integration/sod-passage.test.js`.

## The tutorial (TUTORIAL-1)

`STARTARE.2DA` names its area in the row `START_AREA_TUTORIAL`: TU0015 in BG1:EE, AR0015 in BG2:EE. IWD:EE names TU0015 too but has
no such area, so the menu offers the tutorial only where the file of the area is there (`GameCheck.js` `hasTutorial`). BG1:EE has the
button on its title page, BG2:EE under Single Player.

## Not done

- `d_sdd117`, which the opening names, is not in the data.
- The campaign was not played to its end. All its areas and dialogues were [walked](../../../../docs/engine/archive/audits/audit-sod-2026-12-27.md).
