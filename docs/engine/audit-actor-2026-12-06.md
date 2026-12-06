# Actor.cpp depth audit — plan §4 item 1.1 (opened r1811)

Oracle: `_blobs_/gemrb-master/gemrb/core/Scriptable/Actor.cpp` + `.h`
Port: `packages/engine/src/core/Scriptable/Actor.js`

This is the Phase-1 item 1.1 audit (plan §4): the largest remaining hub and the file the boot →
play loop touches every frame. Method is the plan's: the depth census ranks, then every flagged row
is read branch-by-branch against the oracle, real gaps are fixed with mutation-checked pins, and
artifacts are recorded as such (census flags are questions, never verdicts).

## 1. Census (r1811, `scripts/port-depth.mjs core/Scriptable/Actor.cpp`)

Upstream 11,905 LOC · 376 functions · **depth 60.7 %** · 40 flagged · 1 unresolved · 13 folded.

Flags: 2 `FEATURE-DROP`, 6 `SHALLOW`, 32 `UNCITED`, 3 `OVERLOAD`, 1 `SHALLOW FEATURE-DROP`.
Re-run with:

```sh
node scripts/port-depth.mjs core/Scriptable/Actor.cpp --json --out grb-tmp/actor-audit/
```

## 2. The unresolved row, resolved by reading: `GetClabIWD2` is a fold

The census reports `GetClabIWD2` (`Actor.cpp:687–712`, 18 LOC) as the only function with no JS body
and no documented fold. Reading both sides, it **is** folded into `applyKit` (`Actor.js:5231–5236`)
and behaves identically:

- `GetClabIWD2` starts with `GetIWD2KitIndex(kit, baseclass, true)`, which already selects by _bit_
  membership (`kit & aKit`) and returns that entry's row — and the port's `getIWD2KitIndex`
  (`CharGen.js:400–432`) is the same loop.
- Upstream's second loop then re-derives the `clabs` index from the same bit match; the port reverses
  the row through `indices.indexOf(row)`. Because `indices`, `ids` and `clabs` are pushed together from
  one `kitlist` pass (`CharGen.js:365–390`), the two indices are the same kidx.
- `!kit || !kitMatchesClass` → pure-class `clab`: upstream takes `class2kits[baseclass].clab`; the port
  gets `indexOf(-1) === -1` → `clabs[-1] === undefined` → `?? entry.clab`. Same value.
- An empty kit clab stays empty on both sides (upstream's `assert` is release-only).

Recorded here as **FOLDED** (`GetClabIWD2` → inline in `applyKit`) so the next census run can clear the
unresolved row; no code change is needed.

## 3. The flagged rows, ranked for reading

The census table, verbatim:

| OVERLOAD | `GetArmorSkillPenalty` | `Actor.cpp:11380–11427` | 39 / 11 | 1 / 0 / 1 |
| UNCITED | `ChunkActor` | `Actor.cpp:4241–4280` | 28 / 2 | 35 / 13 / 0 |
| SHALLOW | `OverrideVVC` | `Actor.cpp:1289–1322` | 25 / 6 | 7 / 11 / 1 |
| SHALLOW | `UpdateDrawingState` | `Actor.cpp:8568–8604` | 25 / 7 | 4 / 2 / 1 |
| UNCITED | `pcf_reputation` | `Actor.cpp:905–931` | 22 / 9 | 17 / 16 / 0 |
| UNCITED | `CheckConfusionOverride` | `Actor.cpp:3969–3995` | 21 / 4 | 17 / 4 / 0 |
| FEATURE-DROP (GameType) | `Actor` | `Actor.cpp:261–290` | 18 / 1 | 156 / 48 / 7 |
| SHALLOW | `GetSoundFolder` | `Actor.cpp:9217–9239` | 18 / 3 | 7 / 12 / 1 |
| UNCITED | `UseExit` | `Actor.cpp:10840–10859` | 17 / 4 | 8 / 6 / 0 |
| UNCITED | `pcf_sanctuary` | `Actor.cpp:1367–1382` | 13 / 4 | 9 / 4 / 0 |
| UNCITED | `SetName` | `Actor.cpp:332–345` | 11 / 2 | 17 / 10 / 0 |
| SHALLOW UNCITED | `pcf_stat_wis` | `Actor.cpp:1216–1230` | 11 / 2 | 1 / 0 / 0 |
| UNCITED | `pcf_intoxication` | `Actor.cpp:1471–1486` | 11 / 1 | 11 / 2 / 0 |
| UNCITED | `pcf_stat_con` | `Actor.cpp:1241–1251` | 8 / 2 | 1 / 0 / 0 |
| UNCITED | `pcf_shieldglobe` | `Actor.cpp:1385–1394` | 7 / 2 | 7 / 4 / 0 |
| UNCITED | `pcf_minorglobe` | `Actor.cpp:1397–1406` | 7 / 2 | 7 / 4 / 0 |
| UNCITED | `pcf_grease` | `Actor.cpp:1409–1418` | 7 / 2 | 7 / 4 / 0 |
| UNCITED | `pcf_web` | `Actor.cpp:1422–1431` | 7 / 2 | 7 / 4 / 0 |
| UNCITED | `pcf_bounce` | `Actor.cpp:1434–1443` | 7 / 2 | 7 / 4 / 0 |
| UNCITED | `WalkTo` | `Actor.cpp:8314–8323` | 7 / 2 | 5 / 2 / 0 |
| UNCITED | `InvalidSpellTarget` | `Actor.cpp:11263–11279` | 7 / 3 | 11 / 8 / 0 |
| UNCITED | `pcf_entangle` | `Actor.cpp:1353–1361` | 6 / 2 | 2 / 2 / 0 |
| UNCITED | `Heal` | `Actor.cpp:8162–8170` | 6 / 1 | 2 / 1 / 0 |
| UNCITED | `SetSpellState` | `Actor.cpp:10348–10356` | 6 / 2 | 6 / 2 / 0 |
| UNCITED | `pcf_stat_dex` | `Actor.cpp:1232–1239` | 5 / 1 | 1 / 0 / 0 |
| UNCITED | `IsClassFromName` | `Actor.cpp:1561–1568` | 5 / 1 | 1 / 0 / 0 |
| UNCITED | `HasSpellState` | `Actor.cpp:10359–10366` | 5 / 2 | 4 / 1 / 0 |
| UNCITED | `AddPortraitIcon` | `Actor.cpp:2607–2613` | 4 / 1 | 1 / 1 / 0 |
| OVERLOAD | `GetVerbalConstant` | `Actor.cpp:3553–3560` | 4 / 1 | 11 / 8 / 1 |
| UNCITED | `DoStep` | `Actor.cpp:6681–6687` | 4 / 1 | 1 / 1 / 0 |
| UNCITED | `pcf_dbutton` | `Actor.cpp:1463–1468` | 3 / 1 | 1 / 2 / 0 |
| UNCITED | `DropItem` | `Actor.cpp:5944–5949` | 3 / 1 | 3 / 1 / 0 |
| OVERLOAD | `InvalidSpellTarget` | `Actor.cpp:11256–11261` | 3 / 2 | 11 / 8 / 1 |
| UNCITED | `AddProjectileImmunity` | `Actor.cpp:10461–10465` | 2 / 0 | 1 / 0 / 0 |
| UNCITED | `pcf_stat_str` | `Actor.cpp:1206–1209` | 1 / 0 | 1 / 0 / 0 |
| UNCITED | `pcf_stat_int` | `Actor.cpp:1211–1214` | 1 / 0 | 1 / 0 / 0 |
| UNCITED | `pcf_stat_cha` | `Actor.cpp:1253–1256` | 1 / 0 | 1 / 0 / 0 |
| UNCITED | `IncrementOrCreateVariable` | `Actor.cpp:5568–5571` | 1 / 0 | 5 / 2 / 0 |
| UNCITED | `DrawingRegion` | `Actor.cpp:8665–8668` | 1 / 0 | 1 / 2 / 0 |

### 3.1 Substance first (real branch gaps)

| #   | row                      | why it is first                                                                                                                                                                                                                                                                                          |
| --- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | `InitActorTables`        | 522 upstream LOC vs 105 JS LOC and **eight** feature flags (PST_STATE_FLAGS, NO_NEW_VARIABLES, RULES_3ED, REVERSE_TOHIT, CHECK_ABILITIES, SOUNDS_INI, SOUNDFOLDERS, pstflags) that never appear in the JS body. The class-system half is ported (`CharGen.js`); the tables half needs a row-by-row read. |
| A2  | `ChunkActor`             | 28 upstream LOC vs 2 JS LOC and **no cite at all** — the chunky-death path.                                                                                                                                                                                                                              |
| A3  | `OverrideVVC`            | 25 / 6, SHALLOW — the VVC override chain.                                                                                                                                                                                                                                                                |
| A4  | `UpdateDrawingState`     | 25 / 7, SHALLOW — per-frame draw-state selection.                                                                                                                                                                                                                                                        |
| A5  | `GetSoundFolder`         | 18 / 3, SHALLOW — SOUNDFOLDERS/SOUNDS_INI dispatch.                                                                                                                                                                                                                                                      |
| A6  | `pcf_reputation`         | 22 / 9, UNCITED — the reputation PCF, which moves stats between actor and game.                                                                                                                                                                                                                          |
| A7  | `CheckConfusionOverride` | 21 / 4, UNCITED — the confusion-trigger override.                                                                                                                                                                                                                                                        |
| A8  | `Actor` ctor             | `FEATURE-DROP (GameType)` — the game-type branch in the constructor.                                                                                                                                                                                                                                     |
| A9  | `GetArmorSkillPenalty`   | `OVERLOAD` — check the merged overload argument order.                                                                                                                                                                                                                                                   |

### 3.2 Cite hygiene (`UNCITED`, 32 rows)

Mostly one-liners (`pcf_stat_*`, tiny getters). They are cite work, not behaviour work: each body
names its upstream span. Same shape as the FXOpcodes `UNCITED` wave (r1787), which found no behaviour
change behind the flags.

## 4. A1 `InitActorTables` — the split, section by section (r1812)

The 522 vs 105 LOC gap is mostly a **structural split**, not a behaviour gap: the port distributes the
one upstream function across the module that owns each table. Verified section map:

| oracle span  | section                                                                                                                                                               | port home                                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `:1656–1685` | `UpdateActorConfig`, `pstflags`/`nocreate`/`third`/`iwd2class`, the iwd2 `isclassnames` swap, `CFGCache.stateInvisible`, `ReverseToHit`, `checkAbilities`, `IWDSound` | `boot.js` (`hf(GFFlags.…)` at every consumer), `Actor.js` (`stateInvisible`, `checkAbilities`, `IWDSound`), `CharGen.js` (`classNamesFor`, r1812)             |
| `:1687–1770` | `clskills` pass: `classcount`, `noProfPenalty`, `turnLevelOffset`, `bookTypes`, `castingStat`, `iwd2SPLTypes`, `class2kits`, the 13 `isclass` bit sets                | `CharGen.js` `buildClass2Kits` + the `isclass` pass (`:60–115`), verified line-for-line incl. `strnicmp("CLABMO")` case-insensitivity and `-ZERO_SKILL_THAC0` |
| `:1772–1781` | ability maxima + `maximum_values[IE_ARMORCLASS]` 20/199                                                                                                               | `boot.js` `applyMaximumValues(...)` (`Actor.cpp:1772–1781` cite in place)                                                                                     |
| `:1783–1830` | `damage.2da` (`MAIN`/`SPARKS`/`GRADIENT`/`BLEND`)                                                                                                                     | `boot.js` `applyDamageTable`                                                                                                                                  |
| `:1832–1860` | `overlay.2da`                                                                                                                                                         | `Actor.js` (overlay table)                                                                                                                                    |
| `:1862–1880` | `csound.2da` only when `!SOUNDFOLDERS`                                                                                                                                | `boot.js`                                                                                                                                                     |
| `:1882–1920` | `qslots`/`qslot2` → `GUIBTDefaults`                                                                                                                                   | `Actor.js`                                                                                                                                                    |
| `:1922–1960` | `mdfeats`/`featreq`, iwd2 `classes.2da` TOHIT tables                                                                                                                  | `boot.js`                                                                                                                                                     |
| `:1962–2110` | `xpcap`/`classes`/`clastext` class system, `numwslot`                                                                                                                 | `CharGen.js` `initActorTables`                                                                                                                                |
| `:2112–2305` | `kitlist` → `class2kits`, `GetIWD2KitIndex`, `GetClab` helpers                                                                                                        | `CharGen.js` `buildClass2Kits`, `getIWD2KitIndex`, `getClabForKitRow`                                                                                         |

### 4.1 Finding AC-1 (fixed r1812): the `isclassnames` swap never reached the resolver

`InitActorTables` rewrites two entries of the global `isclassnames` under iwd2 — `ISTHIEF` → `"ROGUE"`,
`ISMAGE` → `"WIZARD"` (`:1664–1668`) — and `IsClassFromName` (`:1561–1568`) reads that mutated table.
The port's `isClassFromName` always indexed the frozen BG2 list, so an iwd2 `classes.2da` row named
`ROGUE`/`WIZARD` resolved to `-1`, its `levelStats` slot and `classesiwd2` entry stayed empty, and the
IWD2 TOHIT/BAB lookup for those two classes would silently miss. Fixed with `classNamesFor(iwd2class)`
in `CharGen.js` (the swapped copy is used where the resolver is called, which is only inside
`initActorTables`); pinned both ways in `r1812-actor-iwd2-classnames.test.js` — the second test asserts
the pre-fix miss, so the swap is the thing under test rather than an accident.

## 5. Status

- r1811: audit opened, census captured, `GetClabIWD2` folded. No code change.
- r1812: A1 section map verified; **AC-1** found and fixed (iwd2 class-name swap) with its pin.
- Next: continue A1 with `checkAbilities`/`IWDSound`/`qslotTranslation` consumers, then A2 `ChunkActor`.
