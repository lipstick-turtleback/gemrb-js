# Audit: Baldur's Gate: Enhanced Edition, how it plays — 2026-12-27

Owner request: keep polishing the mechanics of play and the engine for BG1:EE. The [first audit](audit-bgee-windows-2026-12-27.md) looked at
tables, texts and windows. This one plays.

## Method

- **Every area** (520) with a party that walks about and fights, 300 ticks and more each, checks of health, places and memory on
  (`scripts/soak-area.mjs`, `MOVE=1 FIGHT=1 INVARIANTS=1`).
- **Every store** (135), **item** (1,530, used and worn), **spell** (1,207, cast at a foe) and **creature** (2,253, every stance).
- **Every dialogue** (`scripts/soak-dialogs.mjs`, in three parts). Correction of the same day: the tool saw the first page of each only. They were walked again, see the [audit of Siege of Dragonspear](audit-sod-2026-12-27.md).
- **The animation files** (468 in each game) of BG1:EE and BG2:EE compared with each other, and with the rows that are corrected for BG2:EE.
- **In the browser:** the start of a new game.
- Not covered here: Siege of Dragonspear ([its own audit](audit-sod-2026-12-27.md)), and the campaign played from end to end.

## Findings

| ID            | Sev | What is wrong                                                                                                                                                                                                                                                                                             |
| ------------- | --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PRORAYS-1     | P1  | Lightning Bolt never ends. GemRB's rows 205 and 206 of `gemprjtl.ids` name its own `LIGHTB`, but BG1:EE has a `LIGHTB` too, one that explodes and sends out number 205. So it sent out itself, twice as many each time, to everybody within 3072 pixels.                                                  |
| MUSLOOP-1     | P1  | The game stops with an exception when the music `chants` comes to its end, as in the tutorial. The playlist loops to `a`, its entry is called `A`, and the port, like upstream, compares with case. It then keeps a number that is left from the playlist before, which may lie past the end of the list. |
| BGEE-EQUIP-1  | P3  | A new hero holds no weapon. The end of the creation runs `EquipWeapon()`, which no action table names, and the binding it needs was missing.                                                                                                                                                              |
| AUTOSAVEPIC-1 | P3  | The picture of an auto-save fills only a quarter on a screen with fine pixels. It is cut out with the size of the canvas, but counted in pixels of the frame. Both games.                                                                                                                                 |
| BGEE-ART-1    | P2  | The corrections of creatures, inventory figures, hits and step sounds were only given to BG2:EE. GemRB's tables of both games are the same, and so are the animation files for all 53 corrected rows, but for the planetar. Skeletons were bright yellow here too.                                        |
| BGEE-RATE-1   | P2  | Creatures walk too fast: gnolls, spiders, ogres and people had the speeds of the older games. The animation files name others, as in BG2:EE (WALKRATE-1).                                                                                                                                                 |
| BGEE-DAY-1    | P4  | `<DAYNIGHTALL>` vanished from two lines of dialogue. The words are 24572 to 24576 here (TOKEN-DAY-1).                                                                                                                                                                                                     |

## Looked at and left

- 15 areas have no tile map, and `music/missing.mus` does not exist: so in the game's files.
- `Target for dialog couldn't be found` and `IDS Targeting` come each round from scripts that look for somebody who is not there. GemRB
  writes them too.
- Four creatures have no pictures for some stances (`MTAN` 0xE090, `MGLA` 0xE0F1, `MBRH` 0xE230, `MSA2` 0xE910). The files are not in the game.
  Met with `DEMOSUM1`, `DEMOSUM3`, `BDSHA06C` and `BPICESCL`.
- `Nonexistent random item` in AR4800: the table of the game has a row that names no item.
