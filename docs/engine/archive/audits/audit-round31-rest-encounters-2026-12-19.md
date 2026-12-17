# Round 31 audit — party rest, fatigue and rest encounters (REST30)

Read-only lane (no tracked file touched while it ran). Oracle `_refs_/gemrb-master/gemrb` (behaviour
wins, rule 11); real data `_blobs_/Baldur's Gate II Enhanced Edition/` (423 ARE resources in
`chitin.key`, `hour_size` 4500, `hour_sec` 300, `round_size` 90, `defaultTicksPerSec` 15). Written
before the fix landed (rule 20); the lane's probes are throwaway (`grb-tmp/round30/rest/`, rule 16).

## What the lane took as given, and what it re-measured

Read first and not re-filed: `mechanics/world/party-rest.md`, `mechanics/world/rest-encounters.md`,
`audit-round10-progression-rest-2026-12-16.md`, `audit-fatigue-time-2026-12-10.md` and the ledger rows
**R-01, R-02 (fixed), R-03, PRST-1…PRST-6, REST-1, WORLDTIME-REST-1, FAT-1…FAT-3, B-F1**.

Taken as given (the docs name a test that drives each): `CanPartyRest`'s five limbs and their order,
the AREA_OVERRIDE/PST flag reuse, `EveryoneNearPoint`/`AnyEnemyNearPoint`, `CastOnRest`'s selection and
worked trace, `TextDream` (PRST-1/PRST-4), the roster/dead-slot equivalence (REST-1), the item-recharge
vector, the intramural `restmov`/`daymovies` arrays, `ChargeAllItems`' slot arithmetic, the
`intoxcon`/`INTOXCON` census and the pre-rest script walk order.

Re-measured with real data: effect-name → opcode binding, the ARE rest record of all 423 areas, the
full/partial/failed rest cluster on a real boot, detox/fatigue/luck arithmetic against a transcribed
C++ reference, the GUI field-rest path on real `pdialog.2da`, and the inn allowance + mask.

Oracle items the brief listed that **do not exist**: `RestPartyInterrupt` (no action, function or script
anywhere) and any `GUIREST*` script — field rest is `MenuWindow.py:307–333`, inn rest is
`GUISTORE.py:1935–1945`, and the action set is `Rest`/`RestNoSpells`/`RestParty`/`RestPartyEx`/
`RestUntilHealed` (`GameScript.cpp:906–910`, `Actions.cpp:5520–5570`).

## Totals

| probe     | what it drives                                                                                       | assertion points |  matched | mismatched |
| --------- | ---------------------------------------------------------------------------------------------------- | ---------------: | -------: | ---------: |
| p01       | `resolveEffect` for the six rest refs + all 354 `effects.ids` rows                                   |              360 |      360 |          0 |
| p02       | `parseAre`/`parseAreEntities` rest record vs an independent IESDP byte decode (423 AREs × 10 fields) |             4230 |     4230 |          0 |
| p03       | `Game.restParty` full / first-hour / second-hour / all-probes-fail on a real boot                    |               48 |       47 |      **1** |
| p04       | `Actor.rest` detox + `updateFatigue` + fatigue→luck vs a transcribed C++ reference                   |              389 |      389 |          0 |
| p05       | `RunRestScripts`/`RestPress`/`RealRestPress` on real `pdialog.2da`                                   |                7 |        7 |          0 |
| p06       | inn rest allowance + the `Area\|NoRepeats` mask                                                      |                9 |        9 |          0 |
| **total** |                                                                                                      |         **5043** | **5042** |      **1** |

## Findings

| id       | pri    | port location                                                                                                                            | oracle cite                                                  | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | disposition                                                                                                                                                                                                              |
| -------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| REST30-1 | **P3** | `core/DisplayMessage.js` `STRREF_INVALID`, `displayStringRef`, `displayStringNameRef`, `hasStringReference`; `core/Game.js` rest summary | `DisplayMessage.cpp:201–205`; `Game.cpp:1937–1938,1952–1953` | **Demonstrated on a real BG2:EE boot:** the rest healing summary appended a blank line on every rest. `StrRefs.loadTable` stores `queryFieldAsStrRef(i, 0)` — and `Table.queryFieldAsStrRef` is `queryFieldUnsigned` (`TableMgr.h:72–77`) — so BG2:EE's `strings.2da` rows 193/194 (`-1`) arrive as **4294967295**, while the guard compared the signed `-1`. The INVALID guard never fired, `getString` answered `""`, and `displayString("")` appended an empty line. `ieStrRef` is unsigned in C++, so upstream's guard works. R-02's own pin stubbed `SRefs.get` with the constant, so it could not see the data path. | **fixed** — one unsigned law: `STRREF_INVALID = 0xffffffff` and `isInvalidStrRef(v)` (`(v >>> 0) === INVALID`) behind all four guards, so a 2DA cell, a hardcoded constant, a `-1` caller and a stub all read as invalid |
| REST30-2 | —      | `core/Scriptable/Actor.js` detox                                                                                                         | `Actor.cpp:9319–9328`; `:1470–1486`                          | **Disproven.** The suspected partial-rest detox wrap is not a divergence: with `pcf_intoxication` in the reference, 288/288 vectors (CON 1…25 × pool 0/5/9/20/40/100 × hours 1/2/7) are identical, including the wrapped-negative and capped cases.                                                                                                                                                                                                                                                                                                                                                                        | no change; `WORLDTIME-REST-1`/`PRST-6` stay the only open detox rows                                                                                                                                                     |
| REST30-3 | —      | `core/Game.js` repeat passes                                                                                                             | `Game.cpp:1945,1948`                                         | **Disproven as a defect.** Upstream sets the `"Heal Party on Rest"` dictionary value to 99 for the extra passes; the port uses a private `#restHealOnly` flag that `advanceTime` reads. The only oracle reader of that value is `AdvanceTime`'s `healOnly` (`Game.cpp:1438`), which the flag reproduces, and nothing else reads the dictionary mid-rest.                                                                                                                                                                                                                                                                   | kept, recorded on the mechanics page so a later round does not "fix" it                                                                                                                                                  |

## What the lane could not measure

GemRB was not compiled here, so oracle values are transcribed source text — p04's executable reference
checks the port against the reading, not a live binary. The CHU side was not rendered, so REST30-1's
claim is "an empty string reached `displayString`", which the pin now proves instead. The ToB
`25DREAM_SCRIPT_FILE` column is untested with real ToB data (BG2:EE reports expansion 3, so upstream
never selects it), and `Game::RestParty`'s repeat loop was not driven with real content beyond the
message and mask arms.
