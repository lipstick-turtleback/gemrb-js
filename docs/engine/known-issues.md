# Known & accepted issues — live-boot log lines

Every warning/error seen in a real BG2:EE boot (e.g. into AR0602's new-game
cutscene), audited against the GemRB oracle and the real game data
(`_blobs_/Baldur's Gate II Enhanced Edition`). **If a log line matches an entry
here, it is accepted — do not re-dig it.** Each entry names the log line, where it
comes from, why it is correct/expected (with `File.cpp:NNNN` cites), and how it
was verified against the data. Full session detail: the r1353 entry in
[`decisions.md`](decisions.md).

Verify any resource claim against a real install with the `grb` CLI
(`apps/cli/index.js`):

```sh
grb find  "<game>" "^rndmag"                 # key census: which resrefs exist
grb ids   "<game>" action --grep equipweapon  # dump an IDS table, filtered
grb res   "<game>" newgame.bcs                # raw resource dump
grb grep  "<game>" RNDMAG03 --ext 2da         # search contents of text resources
grb 2da   "<game>" rndmagic --grep RNDMAG      # parse a 2DA, filtered rows
```

## Script engine

| Log line                                                                                       | Verdict                      | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Invalid scripting action: 'equipweapon()'`                                                    | accepted, upstream-identical | BG2:EE `action.ids` (453 entries) and `gemact.ids` (6 overrides) contain no `EquipWeapon(` — verified via key. `ParseText.cpp:507–518` resolves actions only through those two tables, and `GUIScripts/bg2/CharGenEnd.py:136` calls `ExecuteString("EquipWeapon()")` regardless, so upstream logs the same error on EE data. Our handler in `ActionLinks.js` serves games whose IDS define it.                                                                                                                                                                                                                                                                |
| `Failed to find CutSceneID target in cutscene "newgame"`                                       | accepted, upstream-identical | `GameScript.cpp:1971`. NEWGAME.bcs's 4 blocks target `CSJon` by name (not yet spawned when the cutscene starts) and PLAYER2/3/4 (object.ids 22–24) with a 1-PC party. Reproduced headlessly: those objects resolve to null, while PLAYER1 (21) and Myself (1) resolve correctly.                                                                                                                                                                                                                                                                                                                                                                              |
| `SetCutSceneBreakable is not implemented yet!`                                                 | accepted, upstream-identical | `Actions.cpp:866–870` is an unimplemented stub upstream too (logs the same ERROR, TODO for EE).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `MoveItemCore: no <item> found in inventory or carried bags` (×12 during the opening cutscene) | accepted, expected           | `TAKEITEMLISTPARTYNUM` runs against a fresh party's empty inventory; upstream logs the same (`GSUtils.cpp` MoveItemCore).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `DEACTIVATE(O:OBJECT*): target Object: Malaaq not found (sender AR0601)`                       | accepted, upstream-identical | AR0601.bcs issues `DEACTIVATE("Malaaq")`, a **name** object resolved through `Matching.cpp:143–215` → `Map::GetActor(ieVariable)` (`Map.cpp:1969–1985`), which compares `GetScriptName()` case-insensitively (`ieVariable`). The area has 9 actors and every one of their CREs stores `None` in the 0x280 script-name field (probed via `bootEngine` + `prefetchArea("AR0601")`); MALAAQ.bcs exists but no actor in AR0601 carries the name, so upstream's `SetScript` target is null and `DEACTIVATE` does nothing silently. The line itself is the rule-12 port addition that reports unmatched action targets, so it names a real no-op rather than a bug. |
| `RunFunction: Console.OnLoad not available`                                                    | accepted, interim-host gap   | The console window's GUI script isn't wired in the interim host UI; logged per rule 12. Not upstream noise.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Missing resources / tables (all absent from BG2:EE data — verified via key census)

Upstream logs the same "Couldn't find" (`ResourceManager.cpp:180`) and falls back:

- `Couldn't find PRO 'SPCONEFI'` — only referenced as gemprjtl.ids entry 25; no such PRO in EE.
- `Couldn't find table 'ANIMFPS' / 'MDFEATS' / 'FEATREQ' / 'VCREMAP' / 'SKILLSTA' / 'ITEMDATA' / 'CLABMA01'` — classic/ToB tables EE doesn't ship.
- `Couldn't find IDS 'DLGINST'` — classic-only; EE uses `dlginst` handling via the EE path (`InitializeIEScript`, GameScript.cpp:1786–1790 checks existence first).
- `Couldn't find BCS 'KBARCH01'` / `Script file "KBARCH01" not found` — referenced by an AR0602 actor, absent from EE data.
- `Nonexistent random item (bad table entry) detected: RNDMAG03` — verbatim upstream `Interface.cpp:3427`; an AR0602 CRE references random table RNDMAG03, which doesn't exist in EE (only RNDMAGIC.2da / RNDMAG01.bcs).

## Parser signature warnings

| Log line                                                                                                                                                                                                                                    | Verdict                      | Why                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `Bad signature (SONGLIST)! Complaining, but not ignoring...` (also CLASTEXT, KITLIST, NUMWSLOT, CLSWPBON, SKILLDEX, WEAPPROF, INTMOD, BACKSTAB, CLSRCREQ, K_T_HL, ALIGNMNT, ABRACERQ, ABCLASRQ, ABRACEAD, ABCLSMOD, SAVEROG, HPCLASS, MSIR) | accepted, upstream-identical | `2DAImporter.cpp:27` warns for any file whose first line isn't `2DA Vx.y` and continues — these files just have their own signatures. |

## GUI chrome

| Log line                                                       | Verdict                      | Why                                                                                                                                                                                                                                       |
| -------------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Couldn't create animationfactory for knob: COADBAR`           | accepted, upstream-identical | `CHUImporter.cpp:160–162`. GUILS.chu references `COADBAR`; the classic demo ships COADBAR.bam, BG2:EE ships only `COADBAR_.bam` (verified: `grb find <game> ^coadbar`).                                                                   |
| `Window frame edge 'STONL' / 'STON10L' unavailable`            | accepted, by design          | BG2:EE ships no STON frame-edge MOS at all (classic has STON08L…STON10R.mos). Upstream silently skips the frame when the edge is null (`WindowManager.cpp:600–601`); our warning is the deliberate rule-12 port addition, cached per ref. |
| `Unable to add scrollbars: missing default scrollbar template` | accepted, upstream-identical | `ScrollView.cpp:118` — upstream's own FIXME calls it a non-issue for the console window.                                                                                                                                                  |

## Platform / host

| Log line                                            | Verdict                      | Why                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SDL: SDL_GetColorKey: surface has no color key`    | **fixed (r1353)**            | Routine SDL query answered -1 (`SDL_video.c`); the engine issues it per sprite blit (`SDLPixelIterator.h:30`) and ignores the return. The rule-12 log hook no longer fires for the no-key branch — `SDL_GetColorKey` now sets the error string via silent `setLastError` (`packages/sdl/src/SDL_error.js`); genuine failures still log. Pinned in `packages/sdl/test/r1345-sdl-error-paths.test.js`. |
| `Unable to fetch refresh rate.`                     | accepted, environment        | Headless/VM display has no refresh rate; SDL would do the same.                                                                                                                                                                                                                                                                                                                                      |
| `KeyMap: Ignoring key a`                            | accepted, upstream-identical | `KeyMap.cpp:70`.                                                                                                                                                                                                                                                                                                                                                                                     |
| `UpdateMasterScript: worldmap pair 'WORLDMAP' + ''` | accepted, benign             | One-time port-addition warning before the host selects WORLDM25/BALDUR25 for EE (`apps/game/main.js` sets it from `?saveWorldMap=`).                                                                                                                                                                                                                                                                 |
| `The AudioContext was not allowed to start...`      | accepted, browser policy     | Autoplay requires a user gesture; music starts after the first click/keypress.                                                                                                                                                                                                                                                                                                                       |

## If a NEW log line appears

1. Grep this file and [`decisions.md`](decisions.md) for the message.
2. Check the oracle: `grep -rn "<message>" _blobs_/gemrb-master/gemrb/` — if upstream
   logs it too, it's accepted; record it here.
3. Check the data: `grb find/grep/ids/res/2da <game> ...` (above) — if the resource is
   genuinely absent from the game, the "couldn't find" is data-true, not a port bug.
4. Only if neither holds, dig: reproduce headlessly (`bootEngine` + `NodeFilesystem`
   against `_blobs_/Baldur's Gate II Enhanced Edition`, see
   `packages/engine/test/save-pipeline-real.test.js` for the boot pattern), then fix
   and pin with a unit test (rule 8).
