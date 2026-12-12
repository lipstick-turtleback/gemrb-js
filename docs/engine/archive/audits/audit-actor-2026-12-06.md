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

## 5. r1813 — the census was over-reporting: range cites counted by their start only

Before reading further rows, the flag list itself had to be trusted. `ChunkActor` was flagged `UNCITED`
while its doc block says `/** ChunkActor (Actor.cpp:4240–4280) */` — the port cited the whole upstream
block, and the block starts one line above the function's signature (a `// NOTE:` comment). The tool
extracted only the _first_ number of a range, so the cite scored as "outside" the span.

Fixed in [`scripts/port-depth.mjs`](../../../../scripts/port-depth.mjs): `extractCites` keeps `endLine` for
`File.cpp:1234–1250`, and `citeCoversSpan` is an **overlap** test instead of a start-containment test.
Pinned in `scripts/port-depth.test.js` ("a range cite that overlaps a span counts even when its start is
above it"), including the wrong-direction cases (a range entirely above or below the span, another file,
single-line cites).

Effect on this file: **40 flags → 20**, and every cleared row was a false `UNCITED` — including
`pcf_reputation`, `CheckConfusionOverride`, `pcf_sanctuary`, `pcf_intoxication`, `SetName`, `WalkTo`,
`Heal`, `DropItem` and the whole `pcf_*globe`/`pcf_entangle` family. Two rows also moved _into_
`unresolved` as a consequence of the pairing change, which exposed a naming regression from r1812
(`isClassFromName` had been renamed `isClassFromNameIn`); restoring the upstream name fixed it
(`CharGen.js`, still two-argument: `isClassFromName(name, names = ISCLASS_NAMES)`).

## 6. r1814 — AC-2: the ability-score PCFs carried a second half that was never ported

With the false `UNCITED` noise gone, three rows stood out for a real reason: `pcf_stat_wis`,
`pcf_stat_dex` and `pcf_stat_con` each reported **1 JS line against 5–11 upstream lines**. Reading the
oracle confirms the census was right this time:

| oracle       | law the port was missing                                                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `:1216–1222` | `pcf_stat_wis`: on 3ed (`third`) the will save moves by the wisdom-modifier delta (`GetAbilityBonus(WIS, new) - GetAbilityBonus(WIS, old)` into `Modified[IE_SAVEWILL]`) |
| `:1224–1230` | otherwise `luckbon.2da`: `Modified[IE_LUCK] += luckbon[new][0] - luckbon[old][0]` (the +1 at 15, 18 and 25)                                                              |
| `:1232–1239` | `pcf_stat_dex`: the 3ed reflex save moves by the dex-modifier delta                                                                                                      |
| `:1241–1248` | `pcf_stat_con`: `if (!Timers.checkHP) pcf_hitpoint(actor, 0, BaseStats[IE_HITPOINTS])` — a con change re-derives hp                                                      |
| `:1249–1251` | and the 3ed fortitude save moves by the con-modifier delta                                                                                                               |

The port's versions only called `pcf_stat` (the base-stat clamp), so on 3ed games a stat change never
moved the save it governs, and on 2ed games the wisdom luck bonus never applied at all — a
player-facing BG2 rule. Implemented in `Actor.js` exactly as above (`actor.third` is the port of
Actor.cpp's file-static `third`, `Scriptable.js:285`), with `pcf_stat_con` honouring the same
`Timers.checkHP` gate as upstream — including the subtlety that a _fresh_ actor sits at `checkHP = 2`
where `pcf_hitpoint` returns at `:1147`, i.e. a con change only moves hp once the timer has settled.

Pinned in `r1813-actor-pcf-stat-bonus.test.js`: 3ed will/reflex/fortitude deltas, the 2ed `luckbon`
delta, a missing `luckbon.2da` as a no-op, the hp re-derivation, and the `checkHP` suppression.

Census after both rounds: **8 flags, 0 UNCITED, depth 60.9 %** (from 40 flags / 60.7 %).

## 7. Status

- r1811: audit opened, census captured, `GetClabIWD2` folded. No code change.
- r1812: A1 section map verified; **AC-1** found and fixed (iwd2 class-name swap) with its pin.
- r1813: census range-cite accounting fixed (40 → 20 flags); `isClassFromName` restored to its
  upstream name; cite hygiene on `useExit`, `SetSpellState`, `HasSpellState`, `AddProjectileImmunity`,
  `drawingRegion`, `incrementOrCreateVariable`.
- r1814: **AC-2** found and fixed (the ability-score PCF second halves) with its pin. Verified clean
  while reading: A2 `ChunkActor`/`chunkActor`, `CanGetChunked`, A3 `OverrideVVC`, A4
  `UpdateDrawingState` — all faithful (line/flag counting, not behaviour, drove those flags).
- r1815: A5–A9 read and closed; three small fidelity edits (below), no behaviour change.

## 8. A5–A9 (r1815) — verdicts, with the two overload merges

| row                         | oracle         | verdict                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A5 `GetSoundFolder`         | `:9217–9239`   | **faithful** — the four branches (SOUNDFOLDERS on/off × full/path) match and are already pinned in `batch62-actor.test.js`. One fidelity edit: the join used a hardcoded `"/"`; it now uses `PathDelimiterW` (`System/VFS.js:22`, the port's model of `VFS.h:54`), so the cite is exact and a Windows host would not need an edit                                                                                           |
| A6 `pcf_reputation`         | `:905–931`     | **faithful** — the cut-off (`10 × REPUTATION_FALL_CUT_OFF`), ranger/paladin match, the `fallen.2da` kit exception and both hood removals are present. Only difference: upstream caches the cut-off in a function-static; the port recomputes it per call, which cannot differ after load                                                                                                                                    |
| A7 `CheckConfusionOverride` | `:3968–3994`   | **faithful** — the `RAND(1,3)` action table, the `HAS_EE_EFFECTS` branch and `forceOverrideAction`. The DEBUG line upstream prints (`:3991`) was missing; added                                                                                                                                                                                                                                                             |
| A8 ctor `GameType` drop     | `:261–290`     | **structural fold** — the census flags the ctor for `CFGCache.currentGameType != core->config.GameType → InitActorTables()`, a lazy once-per-game-type init. The port initialises the tables at boot and injects them as actor services (A1's map), so no actor body reads a game type. The rest of the ctor (`HATEDRACE2..+6 = 0xff`, `RollSaves`, `spellStates.resize`, path-try reset) is ported at `Actor.js:1337–1441` |
| A9 `GetArmorSkillPenalty`   | `:11380–11427` | **faithful, OVERLOAD artifact** — the flag pairs the 1-arg JS wrapper (1 line) with the ref overload (39 lines); the body is `getArmorSkillPenaltyParts` and matches line for line (third-only, proficiency gate, magical −1 on both armour and shield, `HasFeat(ShieldProf)`, negated total)                                                                                                                               |

Two more `OVERLOAD` rows closed the same way: `GetVerbalConstant` (`:3553–3560` + the range overload at
`:3562`) and `InvalidSpellTarget` (`:11256–11261` + the spell overload at `:11263`) are each one merged JS
function that dispatches on its arguments — verified against both bodies. The verbal bound now reads
`Verbal.count` (the port's `count: 100`, `Actor.h:437`) instead of a literal `100`.

**With that, every flagged row on this file is either fixed, verified clean, or a documented structural
fold.** Census: 8 flags / 0 `UNCITED` / depth 60.9 %, and the only `unresolved` row is `GetClabIWD2`
(folded, §2). The Phase-1 item 1.1 audit is closed; the remaining Phase-1 items are 1.2 `Interface`,
1.4 `Map`, 1.5 `Game`, 1.6 `EffectQueue`, 1.7 `GameControl`.
