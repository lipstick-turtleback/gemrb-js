# Test-zone catalogue — which area to boot for what

Owner directive: pick the zone by the thing under test. The BG2:EE rows
are **measured from the shipped BG2:EE data** with [`scripts/area-census.mjs`](../../../scripts/area-census.mjs)
(`GRB_DEV_GAME="<game root>" npm run areas:census`), so the numbers can be re-derived instead of
remembered — the script takes the folder by flag or environment variable and exits 2 with
nothing else, so the bare `npm run areas:census` in this file's earlier revision could not be run
at all (the PLANPROBE-1 family). Re-run it after a
data change or when adding a zone; correct this table, not a chat message.

To see every area of a game with its scripts running, `npm run areas:tour -- "<game folder>"` writes a picture of each and
a report of what its log says; name areas after the folder to visit only those. With `--talk` the party also talks to everybody it meets. It needs about 1 GB and an hour a game.

For a check that also needs a certain party, items or story state, start from a
[debug save](debug-saves.md).

## Icewind Dale: Enhanced Edition

The local root is `_blobs_/Icewind Dale Enhanced Edition`. Open the directory
containing `chitin.key` and `engine.lua`, alongside `data/` and `lang/`. The
English dialog table is `lang/en_US/dialog.tlk`.

A read-only resource check on 2026-12-11 selected `gameType: "iwdee"` in
`createGameSources`. It indexed 37,683 resources across 168 available
archives, parsed `AR1000.ARE` and `START.CHU`, and read the 41,288-entry
English dialog table as UTF-8. This covers the resource pipeline. Campaign
boot and playthrough verification remain open. Debug-party area boots were checked on
2026-12-11; see the zone list below.

A separate headless check loaded `PLAT01.ITM` from the local archives.
Placing it in an actor's armor slot selected the plate sound family
and balanced the item cache across eight repeated lookups.

### Every zone of IWD:EE draws (2026-12-30)

`chitin.key` indexes **173 ARE resources** and every one of them now loads _and_ composites a
floor: `GRB_TEST_IWDEE=1 npm run test:files -- packages/engine/test/iwdee-zones.test.js`
(ARE + WED + entity sections, then `composeAreaView`'s floor, its size and that something is
painted on it) and `npm run zones:audit -- --game "Icewind Dale Enhanced Edition"` for the same
verdict outside the tests. The whole set is measured from the shipped data, never a list:

```sh
npm run areas:census -- --game "Icewind Dale Enhanced Edition" --all   # what a zone holds
npm run zones:audit  -- --game "Icewind Dale Enhanced Edition"         # does it load and draw
```

Re-measured with the night question on 2026-12-31 (log and JSON kept under `_tmp_/2026-12-31/`):

```
173 zones of 173 indexed — 173 load and draw, 0 did not
night: 173/173 zones keep the right floor at night (0 with art of their own, 173 without)
```

`--night` composes each zone's floor twice, at hour 12 and hour 0, and compares the two
(`sameSurface`): a zone whose night differs must have its own `{wed}N`, and IWD:EE ships none.

### Every zone's scripts compile (2026-12-31)

The other half of "does the game work" is the scripts a zone names — its ARE script, every actor's
override, class, race, general, specifics and default scripts, its doors and its info points.
`npm run zones:scripts -- --game "Icewind Dale Enhanced Edition"` compiles all of them through the
engine's own BCS reader and reports:

```
173 zones in …Icewind Dale Enhanced Edition: 173 name only scripts that compile, 0 did not
21 scripts compile to no block (placeholders)
```

The 21 placeholders are shipped files with no block (Beamdog stubs such as `EFTROLG` and
`EEPEQUL`), listed by zone and slot so a reader can tell them from a parser refusal. The exit
status is 1 when any named script fails to compile, so this is a gate as much as a report.

### One picture of every floor (`zones:sheet`, 2026-12-31)

A table says a floor drew; a picture says it drew right. `npm run zones:sheet` composites every
zone the same way and shrinks each floor into one cell of a grid, writing PNG plus a `.txt` legend
naming the zone in each cell (orders from the install's KEY, nothing hardcoded, any game):

```sh
npm run zones:sheet -- --game "Icewind Dale Enhanced Edition" --out _tmp_/iwdee-zones.png --cols 10 --cell 160
```

IWD:EE on 2026-12-31: **173/173 floors into 10×18 cells (1618×2914)** — Easthaven's snow, the
Kuldahar tree, the Vale's barrows, Dragon's Eye's cavern rings, Dorn's Deep's halls and the
Wyrm's Tooth glacier all in one glance. A zone whose floor fails leaves its cell in the empty
colour and is named in the legend and in the log (rule 12), and the exit status is 1. The grid
maths and the shrink are pinned headlessly by
[`packages/zone-check/test/sheet.test.js`](../../../packages/zone-check/test/sheet.test.js)
(four tests, no game data).

IWD:EE is a **single-tilemap game**: it ships 173 WEDs and not one whose name ends in `N`, so no
area carries `EXTENDED_NIGHT` (0x40) and the `{wed}N` swap is never taken. Every day/night area
therefore draws its day floor at night, which the test pins for all of them.

| area   | actors / doors / chests / regions | type bits                    | good for                                      |
| ------ | --------------------------------- | ---------------------------- | --------------------------------------------- |
| AR2100 | 16 / 12 / 0 / 20                  | outdoor                      | Kuldahar; `SpawnIni`, and the chapter screen  |
| AR1000 | 23 / 14 / 0 / 24                  | outdoor + daynight + weather | Easthaven; the largest outdoor set            |
| AR3501 | 64 / 7 / 9 / 24                   | dungeon                      | the Vale of Shadows; traps and secret doors   |
| AR3600 | 1 / 0 / 0 / 5                     | outdoor + daynight + weather | snow exterior, own music (MX3600)             |
| AR2103 | 1 / 0 / 1 / 1                     | interior                     | the Kuldahar smithy; a store in a small room  |
| AR1008 | 2 / 0 / 3 / 1                     | interior                     | the Easthaven inn; talk, a bar and containers |
| AR4005 | 104 / 16 / 21 / 46                | dungeon                      | the Severed Hand; crowds in a dungeon         |
| AR9714 | 178 / 32 / 59 / 48                | dungeon                      | Dragon's Eye; the biggest set in the game     |
| AR9800 | 65 / 1 / 16 / 27                  | dungeon                      | many containers, few doors                    |
| AR9200 | 90 / 1 / 8 / 16                   | outdoor + daynight + weather | a crowded exterior                            |
| AR9801 | 64 / 0 / 11 / 12                  | interior                     | a crowded interior                            |
| AR1102 | 0 / 0 / 0 / 14                    | dungeon                      | regions only; the trap and trigger set        |
| AR6005 | 30 / 1 / 25 / 19                  | interior                     | many containers indoors                       |

### Every script IWD:EE names compiles (2026-12-30)

Drawing a zone is half of it: an area whose own script is a broken file, or a door whose script the
install does not have, draws perfectly and then does nothing when the player walks through it. GemRB
reads a script lazily on first use (`GameScript::CacheScript`, `GameScript.cpp:1816–1857`), so a
missing file stays silent until the moment it would have run.

`npm run zones:coverage -- --game "<install>"` counts the effects, actions, triggers and object filters that the files of a
game use, and names those the engine does not do.

`npm run zones:scripts -- --game "<install>"` asks the question up front for **every script name a
zone mentions** — the area's own script, every door, region, container and info point, and each
actor's six ARE stub slots and five CRE slots — through the game's own `ScriptRuntime`, which is the
same call that fills the script cache at run time. Pinned for IWD:EE by
`GRB_TEST_IWDEE=1 npm run test:files -- packages/engine/test/iwdee-scripts.test.js`.

| install | zones | different scripts | response blocks | no file answers | empty placeholders |
| ------- | ----: | ----------------: | --------------: | --------------: | -----------------: |
| IWD:EE  |   173 |               963 |          10,319 |               0 |                 21 |
| BG2:EE  |   423 |             2,061 |          23,766 |             106 |                 20 |
| BG1:EE  |   520 |               908 |          11,567 |             330 |                  5 |

Two kinds of answer are **not** defects, and the sweep says them apart:

- **Empty placeholders.** Six-byte `.BCS` files a game ships on purpose (IWD:EE has thirteen of
  them: `EFTROLG`, `SHVGARDN`, `KEDNCRM0`, …). The test accepts only a file of eight bytes or less
  that compiles to no block; anything bigger is a mis-read and fails.
- **Names no file answers, in BG1:EE and BG2:EE.** Those two games write the area's own resref into
  the ARE header's script field (`AR0002` names `AR0002`), and ship no `.BCS` by that name for most
  of them; BG2:EE also carries stray literal values in a few entity slots (`OH6500`'s eighth
  container names `"0"`). GemRB resolves these the same way the port does — one logged "Script file
  not found" and a no-op — so they are game data, not a port defect. IWD:EE, which names only files
  it ships, is the first install where the answer is zero.

`ACF_MISSING_OBJECT` / `TF_MISSING_OBJECT` are not findings either: the parser sets them when the
object line was empty (`ParseBCS.cpp:138`, `:267`) and they mean `[ANYONE]` — "someone did this" —
which has the same signature as no object but is not the same thing (`GameScript.h:71`, `:83`).
IWD:EE's hundred trap scripts that carry the flag run perfectly.

### Testable IWD:EE zones (2026-12-11)

Live debug-party boots pass for the areas below. Each one loads, renders and runs its area
script. Serve the install with `GRB_DEV_GAME=<IWD:EE root> npm run dev -- 8095` — the dev server takes
the port as its first argument (`apps/game/build/server.mjs`) and there is no launch entry in the tree —
then open `http://127.0.0.1:8095/?game=/game&debug=1&area=<AREA>`. Since r2275 the install boots
as `iwdee` (page title "Icewind Dale EE"); the list below was first checked as `bg2ee`. Details:
[IWD:EE UI and area audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-iwdee-ui-areas-2026-12-11.md).

| area   | actors / doors / containers / regions | use it for                                                    |
| ------ | ------------------------------------- | ------------------------------------------------------------- |
| AR1016 | 0 / 0 / 2 / 1                         | small interior, containers; the debug store screenshot        |
| AR2102 | 1 / 0 / 0 / 1                         | small interior with one actor                                 |
| AR6001 | 0 / 0 / 0 / 10                        | cave, many regions, own music (MX6001)                        |
| AR1105 | cutscene on entry                     | cutscene start (`StartCutScene`, Poquelin), `DestroySelf`     |
| AR3600 | 1 / 0 / 0 / 5                         | snow exterior, own music (MX3600)                             |
| AR9105 | 1 / 2 / 1 / 1                         | doors and containers; `CHMB2` selection-sound table probe     |
| AR1001 | 2 / 0 / 0 / 8                         | Easthaven-style interior, own music (MX1001)                  |
| AR5302 | 4 / 0 / 3 / 5                         | several actors, `MoveToSavedLocationN` on entry               |
| AR2100 | 16 / 12 / 0 / 20                      | ships `AR2100.ini` (`SpawnIni`); chapter text screen on entry |

AR1016, AR2102, AR9105 and AR5302 store `-1` in every song slot; AR1105 stores `-1` for day and
night but index 40 (`B4.mus`, BATTLE4) in its three battle slots. With continuation active — the
port's IWD:EE composition sets `HasContinuation = 1`
([`iwdee-patch.js:198`](../../../packages/engine/src/data/unhardcoded/iwdee-patch.js)) — the `-1`
slots fall through `Map.cpp:2245`'s `bc1Idx = 19`, and IWD:EE's `songlist.2da` row 19 is
`MX5000.mus`: that is the MX5000 fallback the boots play, not a per-area song. In a debug boot
they log `Couldn't find area ''`: no master area has been entered yet (IWE-3, disproven).

For archive and KEY inspection from the repository root:

```sh
npm run inspect -- "_blobs_/Icewind Dale Enhanced Edition"
```

The inspector checks for `dialog.tlk` at the root. The localized file is
available at the path above.

Detection selects `gameType: "iwdee"` from `engine.lua`'s `engine_mode = 2`
(r2275); explicit probes may still pass it. The guarded `npm test` and `npm run test:data` commands still select
their established BG2 datasets. IWD:EE uses the first game's rules and data.
IWD2 tests for third-edition rules require IWD2 data or headless fixtures.

## Baldur's Gate: Enhanced Edition

The local root is `_blobs_/Baldur's Gate Enhanced Edition` (`engine.lua`
`engine_mode = 0`, English `lang/en_US/dialog.tlk` with 34,000 entries). Since
r2276 it boots as GemRB's own `bgee` profile (page title "Baldur's Gate 1 EE").
Siege of Dragonspear is read from `dlc/sod-dlc.zip`: start it with `?game=/game&hero=random&campaign=sod`, or preview
one of its areas, such as BD0120, BD2100 or BD4300.

### Testable BG:EE zones (2026-12-11)

Serve with `GRB_DEV_GAME=<BG:EE root> npm run dev -- 8096` and open
`http://127.0.0.1:8096/?game=/game&debug=1&area=<AREA>`. Details:
[BG:EE boot audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-bgee-boot-2026-12-11.md).

| Area   | Actors / doors / containers / regions | Use it for                                                 |
| ------ | ------------------------------------- | ---------------------------------------------------------- |
| AR2600 | 42 / 6 / 5 / 17                       | Candlekeep — the campaign start, a dense friendly crowd    |
| AR0700 | 90 / 12 / 13 / 32                     | Baldur's Gate centre — busiest city block, many doors      |
| AR4800 | 29 / 9 / 7 / 62                       | Nashkel — many regions (travel and info triggers)          |
| AR2301 | 17 / 0 / 2 / 3                        | Friendly Arm Inn interior — script-created NPC (Dorn)      |
| AR1900 | 20 / 0 / 29 / 7                       | bandit camp — hostile actors with `RNDTRE` random treasure |
| AR0602 | 2 / 0 / 0 / 1                         | tiny interior with no area script                          |

## Booting a BG2:EE zone

```sh
GRB_DEV_GAME="/path/to/Baldur's Gate II Enhanced Edition" npm run dev
# http://127.0.0.1:8080/?game=/game&area=<AREA>&debug=1
```

| Param          | Effect                                                                            |
| -------------- | --------------------------------------------------------------------------------- |
| `?game=/game`  | read the mounted game folder (the only source of real data)                       |
| `?area=AR0706` | jump straight to the zone (needs `debug=1`, else the campaign start area is used) |
| `?debug=1`     | synthetic party (FIGHTER/MAGE/CLERIC) + area jump — no chargen, no campaign       |
| `?hero=random` | random authored hero through the ported chargen instead of the debug party        |
| `?nofog`       | show unexplored cells (see the map while probing layout/objects)                  |
| `?save=<slot>` | load a browser save instead of a fresh area                                       |

## Which zone for which test

| Test type                                                                       | Zone                                                                     | Why this one (measured)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dialogue, trading, highlighting of interactive objects** (owner choice)       | **`AR0706`**                                                             | A shop interior: 5 containers, 1 info point, 2 actor stubs (`Storekeep`, `Arnolinus`) and no doors — the census row `AR0706｜0｜0｜0｜5｜1｜2｜interior`. Talk → shop → loot, all in one small room. Not a cutscene area (`screenFlags = 0`), so the cursor and the hover/reveal highlight work. <br>**Verified flow (r1690):** click Perter → `shop05.dlg`→ "Let me see what you have in stock" → End button →`StartStore("shop05")`→`SHOP05.STO`pane: BUY/SELL move gold, items and stock; DONE closes and unpauses (pin:`packages/engine/test/r1690-store-focus-keeps-selection.test.js`). |
| UI pages, hotkeys, action bar, party AI, inventory/journal/records/spells       | `AR0601`                                                                 | No opening dialogue, so `NOT_DLG` views stay enabled (`DialogHandler.cpp:112,166`; `Interface.cpp:1854–1858`) and their hotkeys work (`Button.cpp:718–727`). 0 doors, 1 chest, 6 info points — nothing else in the way.                                                                                                                                                                                                                                                                                                                                                                       |
| Dialogue (conversation law: reply/continue, side-column greying) without a shop | `AR0604`                                                                 | The area opens with the authored conversation; pages being blocked there is the law, not a bug.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Highlighting **doors** and door outlines, secret-door flags                     | `AR0602` (21 doors, 7 traps, 42 chests) or `AR0300` (22 doors, 11 traps) | `AR0706` has no doors at all, so door-specific probes need one of these. `AR0602` is a **cutscene** area — the HUD is hidden and the GameControl ignores input there, so use it for _drawing_ probes only. `AR0300` is a normal outdoor area: doors + traps + 79 actors.                                                                                                                                                                                                                                                                                                                      |
| Traps (detect/disarm, red outlines at all times)                                | `AR0300` (11 traps) › `AR0602` (7) › `AR0406` (5) / `AR1000` (5)         | Trap count is the door-trap + info-point-trap flag census.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Combat with many participants, morale, projectile spam                          | `AR0400` (98 actors) › `AR0500` (80) / `AR0300` (79)                     | Densest outdoor areas; all three are `outdoor｜daynight｜weather｜city｜ext-night`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Day/night tint, weather, extended-night tileset swap                            | `AR0700` / `AR0300` / `AR0400` / `AR0500`                                | `AREA_TYPE` carries `DAYNIGHT｜WEATHER｜EXTENDED_NIGHT`, so `GetGlobalTint` and `Map::ChangeMap`'s tileset/lightmap swap (`Map.cpp:3440–3459`) have something to act on. `AR0511` is `city` only — a control case.                                                                                                                                                                                                                                                                                                                                                                            |
| Cutscene scripting, `HIDE_CUT` views, `setCutSceneMode`                         | `AR0602`                                                                 | The authored opening cutscene runs here; nothing else should be checked in it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Kits/records/level-up and other page-only flows                                 | `AR0601`                                                                 | As above — the only zone where pages are guaranteed reachable.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Container loot / quick-loot / ground piles                                      | `AR0706` (5 chests) › `AR0603` (22) / `AR0700` (30)                      | Piles are created at runtime (`Map.GetPile`), so loot one of these chests or kill an actor to make a pile.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

Rule of thumb (unchanged from the old live-test map): if a probe presses page hotkeys (`i`, `j`,
`m`, `r`) or clicks menu controls and nothing happens, the probe is in a dialogue or cutscene
area — move it to `AR0601` before suspecting the hotkey chain.

## Measured census (`GRB_DEV_GAME="<game root>" npm run areas:census`)

`doors` / `chests` = authored ARE entries; `secret` = `DOOR_SECRET`; `traps` = door trap bit +
info-point trap bit; `infopts` = info points (all kinds); `actors` = actor stubs in the ARE;
`type` = `AREA_TYPE` bits (`AREFormat.js:54–64`).

| area       | doors | secret | traps | chests | infopts | actors | type                                        |
| ---------- | ----: | -----: | ----: | -----: | ------: | -----: | ------------------------------------------- |
| AR0601     |     0 |      0 |     0 |      1 |       6 |      9 | dungeon                                     |
| AR0602     |    21 |      0 |     7 |     42 |      38 |     32 | dungeon                                     |
| AR0603     |     8 |      0 |     3 |     22 |      35 |     39 | dungeon                                     |
| AR0605     |     0 |      0 |     0 |      5 |       3 |      7 | dungeon                                     |
| AR0606     |     0 |      0 |     0 |      0 |       2 |      5 | dungeon                                     |
| AR0700     |    10 |      0 |     1 |     30 |      42 |     46 | outdoor｜daynight｜city｜ext-night          |
| AR0701     |     2 |      0 |     1 |      1 |       8 |     30 | dungeon                                     |
| AR0702     |     0 |      0 |     0 |     12 |       3 |      8 | interior                                    |
| AR0703     |     0 |      0 |     0 |      2 |       1 |      3 | interior                                    |
| AR0704     |     1 |      0 |     0 |      8 |       1 |      9 | interior                                    |
| AR0705     |     0 |      0 |     0 |     12 |       5 |      6 | dungeon                                     |
| **AR0706** |     0 |      0 |     0 |      5 |       1 |      2 | interior                                    |
| AR0707     |     0 |      0 |     0 |      3 |       1 |      1 | interior                                    |
| AR0708     |     0 |      0 |     0 |      5 |       1 |      0 | interior                                    |
| AR0709     |     1 |      0 |     0 |      9 |       2 |     11 | interior                                    |
| AR0300     |    22 |      0 |    11 |     16 |      58 |     79 | outdoor｜daynight｜weather｜city｜ext-night |
| AR0301     |     4 |      0 |     0 |      8 |       2 |      8 | interior                                    |
| AR0400     |    11 |      0 |     3 |     22 |      38 |     98 | outdoor｜daynight｜weather｜city｜ext-night |
| AR0401     |     0 |      0 |     0 |      4 |       1 |      1 | interior                                    |
| AR0406     |    26 |      0 |     5 |     14 |       9 |     52 | interior                                    |
| AR0500     |    21 |      0 |     4 |      8 |      46 |     80 | outdoor｜daynight｜weather｜city｜ext-night |
| AR0511     |     4 |      0 |     0 |      7 |       4 |      3 | city                                        |
| AR0800     |    13 |      0 |     2 |      0 |      24 |     14 | outdoor｜daynight｜weather｜city｜ext-night |
| AR0801     |     5 |      0 |     1 |      5 |      23 |      0 | dungeon                                     |
| AR1000     |    14 |      0 |     5 |      0 |      17 |     62 | outdoor｜daynight｜weather｜city｜ext-night |
| AR1300     |    10 |      0 |     0 |      0 |      10 |     21 | outdoor｜daynight｜weather                  |
| AR2010     |     1 |      0 |     0 |      0 |       1 |      8 | interior                                    |
| AR2600     |     2 |      0 |     1 |      1 |       4 |     33 | outdoor｜daynight｜weather｜forest          |

`--actors` adds a `dlg-actors` column (CREs carrying a dialogue resref); it is the slow pass
because it parses every spawned CRE.

Re-measured 2026-12-14 against the installed sets: all 28 rows above match
`GRB_DEV_GAME="<game root>" npm run areas:census`
cell for cell, as do the six BG:EE and the nine IWD:EE zone rows — those two tables print
actors / doors / containers / regions, which are the census's `actors` / `doors` / `chests` /
`infopts`, so compare them in that order. AR1105's cell is the cutscene note rather than a
count; its census is 0 doors, 0 chests, 6 info points, 6 actors.

`packages/engine-docs/test/resources/are-entities.census.test.js` pins that promise: it reads the AREs
straight out of each install's `chitin.key` (no boot) and counts them by the definitions
above — three BG2:EE rows, the BG:EE `AR2600` row and the IWD:EE rows, in the tables'
own actors / doors / containers / regions order — and pins the song-slot paragraph below
(word for word: the four silent sheets and AR1105's three 40s).

## What a zone cannot show

- **`AR0706` has no doors and one info point** — good for chests/merchants, useless for door
  outlines or trap probes. Use `AR0300`/`AR0602` for those.
- **`AR0602` is in cutscene mode** (`screenFlags = Cutscene`, `GameControl` ignores input): good
  for drawing (the reveal-details outlines still paint), not for hover/cursor tests.
- **Hover highlighting needs an explored, visible cell** (`Map::GetCursor` bails out with
  `IE_CURSOR_INVALID` otherwise), so hover probes belong in a normally lit area (`AR0706`,
  `AR0301`), not on unexplored ground.
- **`AR0601` has a single container and no doors**, so it proves state changes (flags, bindings)
  but has nothing to outline.
