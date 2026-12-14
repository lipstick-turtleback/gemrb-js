# Audit — save/load persistence, game profiles and the per-edition data tables (2026-12-14)

Scope: `core/SaveGame*.js` (SaveGame, SaveGameMgr, SaveGameIterator, SaveGameAREExtractor),
`plugins/SAVImporter`, `plugins/GAMImporter`, `core/GameData.js`, `core/Journal.js`,
`core/Calendar.js`, `core/IniSpawn.js`, `core/InterfaceConfig.js` + the `[resources]` half of
`LoadGemRBINI`, `core/versions.js`, `core/globals.js` `GFFlags`, and
`packages/engine/src/data/{unhardcoded,override}/*` with the profile composition in
`data/unhardcoded/{index,iwdee,pstee}.js` / `core/Resources/game-sources.js`. Every port file was
read against the pinned oracle (`_refs_/gemrb-master`); every claim below was produced by a probe
in `grb-tmp/` (all Node runs through `scripts/mem-guard.mjs`, rule 22). Corpora: all four installs
in `_blobs_/` (measured resource counts: BG2:EE 62 574, BG:EE 37 342, IWD:EE 37 683, PST:EE 14 586
KEY resources), the five GAM files those installs ship, the 78 spawn INIs they ship
(PST:EE 56, IWD:EE 22, BG2:EE 0, BG:EE 0), and the vendored `unhardcoded/` + `override/` sets
regenerated from the oracle checkout. Not re-reported: GAM-1/2/3, GD-1, GDT-1, TBL-1, TBLR-1…4,
PSTEE-7/13/17/19, the CHU/resource censuses, and the NUL-stale-bytes resref round-trip family.

No P0–P2 defect was found in this area. Two real divergences are below; the rest of the scope is
listed under **Verified clean** so later rounds do not re-dig it.

## Findings

| id     | severity | subsystem · port location                                                           | oracle cite                                      | finding + evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | proposed fix                                                                                                                                                                       |
| ------ | -------- | ----------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SAVE-1 | P3       | persistence · `packages/engine/src/core/SaveGameIterator.js:393` (`createSaveGame`) | `SaveGameIterator.cpp:627–634`; `GUISAVE.py:180` | The port's invented `validSlotName` guard (`/[/\\\p{Cc}]/u`) refuses a slot name containing `\` or a control character (a pasted multi-line name reaches it as a `\n`) with a bare `return GEM_ERROR` — **no log line and no user message**, and the caller (`GUISAVE.js:309–315`) has already closed the dialog, so Save does nothing at all (rule 12's own cautionary example). The sibling path in the same file logs the same refusal (`:296–299`, "No usable save name for slot {}"), and `createSaveGame`'s own doc comment (`:385–390`) claims "the only port addition left is the `validSlotName` refusal, **which is logged**". Upstream has no such guard: its only refusal is an empty `StringView` (`:629–631`) and the GUI already replaces `/` with `\|` (`GUISAVE.py:180`, ported at `GUISAVE.js:312`), so a `\` name is written (and then makes an unlistable folder — the refusal is the safer behaviour, the silence is the defect). Probe output: legal name → `result=0 logLines=7 messages=1 written=["custom/save/000000007-Chapter One"]`; `A\B` → `result=GEM_ERROR logLines=0 messages=0 written=[]`; `A\u0007B` → same. | Log `ERROR` with the slot name and the offending character before returning, as the `createSaveGameAtIndex` twin does (and as the doc comment promises).                           |
| SAVE-2 | P4       | persistence · `packages/engine/src/core/IniSpawn.js:228` (`parsePointDef`)          | `IniSpawn.cpp:141–150`                           | The port's regex allows whitespace between the spawn point's second number and the `:` (`\s*(?::…)?`), which `sscanf("[%d%*[,.]%d:%d]")` does not: the literal `:` fails against the space, so upstream's first scan returns **2** conversions and its fallback `"[%d%*[,.]%d]"` also returns 2, leaving `orient` at −1 (`SelectSpawnPoint` then uses `Orientation2` or `Roll(1,16,-1)`, `IniSpawn.cpp:196–204`). The port takes the trailing number as the orientation. Evidence — a compiled sscanf check (`grb-tmp/scanf-point.c`) prints `[10,20 : 5]  first=2 (10,20,-1)  fallback=2 (10,20)` while the port prints `"[10,20 : 5]" point=(10,20) orient=5 hasOrient=true`; the two agree on every other shape (`[2369.492]`, `[423.3230:0]`, `[10,20:5]`, `[10,20 ]`, and both reject `[ 10 , 20 : 5 ]`). Reachability measured 0/78: none of PST:EE's 56 or IWD:EE's 22 shipped spawn INIs has whitespace before the `:` (BG2:EE/BG:EE ship none).                                                                                                                                                                                          | Require the `:` to follow the second number's digits (drop the `\s*` before the optional orientation group) so a 2-field match leaves `orient` at −1, exactly the sscanf fallback. |

## Needs owner decision (no fix recommended)

- **Load-time cache sweep.** Upstream's `LoadGame` deletes the whole `CachePath`
  (`Interface.cpp:2530`, `if (!config.KeepCache) DelTree(config.CachePath, true)`); the port
  deletes only cache entries whose extension is a _saved_ extension
  (`boot.js:8133–8135`), so inflated BIF data and any non-saved-extension cache file survive a
  load. Nothing observable follows from it in the four installs (every game-visible stale entry
  is `.are`/`.sto`/`.tot`/`.toh`, all dropped by `savedExtension`), and keeping the inflated BIFs
  is the deliberate in-memory-cache deviation recorded at `core/Streams/FileCache.js:10–18,88–92`. The
  _load-time_ half of that deviation is not stated in `decisions.md`, which is the only reason
  this is listed. Decide whether to record it or to clear the directory on load.

## Reproduce

```sh
# SAVE-1 — silent slot-name refusal (rule 12)
npm run mem:guard -- --label slot-silence --limit 4G -- \
  node --max-old-space-size=1024 grb-tmp/slot-name-silence.mjs

# SAVE-2 — sscanf vs the port's regex on the same six point definitions
cc -O0 -o grb-tmp/scanf-point grb-tmp/scanf-point.c && ./grb-tmp/scanf-point
npm run mem:guard -- --label port-point --limit 4G -- \
  node --max-old-space-size=1024 grb-tmp/port-point.mjs

# Verified-clean evidence (all read-only, each bounded)
npm run mem:guard -- --label gam-rt    --limit 4G -- node --max-old-space-size=1024 grb-tmp/gam-roundtrip.mjs "_blobs_/Baldur's Gate II Enhanced Edition"
npm run mem:guard -- --label gam-diff  --limit 4G -- node --max-old-space-size=1024 grb-tmp/gam-diff.mjs "_blobs_/Baldur's Gate II Enhanced Edition"
npm run mem:guard -- --label vendor    --limit 4G -- node --max-old-space-size=1024 scripts/vendor-unhardcoded.mjs "" grb-tmp/gen          && diff -r grb-tmp/gen packages/engine/src/data/unhardcoded
npm run mem:guard -- --label vendor2   --limit 4G -- node --max-old-space-size=1024 scripts/vendor-override.mjs   "" grb-tmp/gen-ov        && diff -r grb-tmp/gen-ov packages/engine/src/data/override
npm run mem:guard -- --label inispawn  --limit 4G -- node --max-old-space-size=1024 grb-tmp/inispawn-census.mjs "_blobs_/Planescape Torment Enhanced Edition"
npm run mem:guard -- --label inispawn2 --limit 4G -- node --max-old-space-size=1024 grb-tmp/inispawn-census.mjs "_blobs_/Icewind Dale Enhanced Edition"
```

Guarded test subsets that pin these files (all green this round): the five
`docs/tests/persistence/*.test.js` (16/16, peak tree RSS 296 MiB), `gam-write`, `gam`,
`batch30-savegame`, `batch31-savegameareextractor`, `ue-res-1-gam-iwd-write`,
`wave19-s2-gam-bg-write`, `r1518-gam-pst-maze`, `batch24-inispawn` (74 pass / 1 skipped of 75),
and `unhardcoded`, `interface-gemrbini`, `pstee-profile`, `r2275-iwdee-profile` (28/28).

## Verified clean — do not re-audit

- **GAM round-trip on every GAM the installs ship.** `serializeGam(parseGam(bytes))` reproduced
  each file up to the fields upstream itself does not save: BG2:EE `BALDUR` (GAMEV2.0) 10 324 →
  8 324 bytes, BG:EE `BALDUR` (GAMEV1.1) 14 852 → 12 852, IWD:EE `BALDUR` 2 580 → 580, PST:EE
  `BALDUR` 6 716 → 5 116, PST:EE `TORMENT` (GAMEV1.1) 2 180 → 180. Every difference is the
  never-saved 100 × 20-byte party-inventory block the shipped templates carry at their
  `PCOffset` (the raw files hold `invOffset=7924, invCount=100`); `PutHeader` writes that pair as
  eight zero bytes (`GAMImporter.cpp:793–794`) and `GetStoredFileSize` never sizes it
  (`:578–600`), so the port's shorter output _is_ upstream's output. Beyond those offsets the
  only differing bytes are the familiar block landing 2 000 bytes earlier, with the same nine
  resrefs (`FAMPSD FAMFER FAMIMP …`) and the same `FamiliarsOffset2` = end of file. Actor records,
  globals, journal, saved/planar locations and the EE header suffix round-trip byte-exactly.
- **Vendored per-edition tables are fresh and complete.** Regenerating both sets from the pinned
  checkout is a no-op: `diff -r` shows only the three hand-written port modules
  (`iwdee.js`, `iwdee-patch.js`, `pstee.js`), and `override/` is byte-identical. Key-for-key, all
  nine `unhardcoded` sets match the oracle directories exactly (bg1 163, bg2 102, bg2ee 89, bgee
  183, how 390, iwd 387, iwd2 474, pst 304, shared 110 = 2 102 files); all nine `override` sets
  match except upstream's `bg1/CMakeLists.txt` (build file) and the documented r1961
  `iwd2/41parena.bcs` allowlist — `override/pst`'s seven files **are** vendored now
  (`data/override/pst.js`), so the r2020 exclusion no longer applies.
- **`InterfaceConfig` keys and defaults.** Extracted all 58 `CONFIG_*` keys from
  `InterfaceConfig.cpp:161–358` and all `config*()` keys from `InterfaceConfig.js:190–284`: no
  key missing, none invented (upstream reads `PluginsPath` twice). `CoreSettings`'s 60 defaults
  are identical to `InterfaceConfig.h:37–117` field for field, including `MaxPartySize = 6`,
  `SaveAsOriginal = 1`, `GUIEnhancements = 23`, `CaseSensitive = true`, `LogColor = -1`,
  `TouchInput = -1`, `PathfinderThreadsCount = -1`.
- **`LoadGemRBINI` coverage.** All 91 `game_flags` names are present in `Interface.js`'s list in
  upstream's order (`Interface.cpp:1402–1494`), and every `GFFlags` numeric value equals its
  enum position in `includes/globals.h:37–131` (92 entries incl. the `COUNT` sentinel). Every
  `[resources]` scalar is read with upstream's default: FistStat/IE_CLASS, StepTime 566,
  TextScreenSpeed 100, MaximumAbility 25, MaxFXOpcode 999999, MinWidth 800, MinHeight 600,
  TooltipMargin 10, GroundCircleBAM1..3 with the `/N` scale, and the PST `VOODOO_VISUAL_RANGE =
34` applied _after_ the flags — the order `Interface.cpp:1584–1603` requires.
- **`GameData` table names.** All 28 `LoadTable("…")` names in `GameData.cpp` exist in
  `GameData.js`; the 8 additional names it reads (`cgtable`, `classes`, `clastext`, `clskills`,
  `dmginfo`, `polystat`, `randitem`, `spawngrp`) are each upstream tables read from another class
  (`SPLImporter.cpp:19`, `Actor.cpp:1898/1973/1679`, `Interface.cpp:939/3192`, `Map.cpp:61`,
  `FXOpcodes.cpp:4360`) — not invented data.
- **GAM version dispatch.** `resolveGamVersion` is identical to `GAMImporter.cpp:29–65`, including
  the `GAMEV1.1` split (HAS_KAPUTZ → PST, SOUNDFOLDERS → IWD, else BG) and the fact that
  `GAMEV2.0` never means PST — so PST:EE's 6 716-byte BG2-layout `BALDUR.GAM` is read as BG2 by
  both engines, and its `TORMENT.GAM` (GAMEV1.1) resolves to PST through `HasKaputz` — the flag
  PST:EE inherits from `pst/gemrb.ini:106` in the port's documented `pstee` composition (upstream
  ships no `unhardcoded/pstee`, so it cannot boot PST:EE at all). `signatureOf`
  reproduces `PutHeader`'s `signature[5]/[7]` arithmetic (`:767–773`) for all seven versions.
- **Journal and Calendar.** `Journal.js` matches `Game.cpp:1009–1127` line for line, including the
  `Solved && group` fall-through that deletes the group _and_ appends, the `UnderType` byte cast,
  the CHAPTER global read only without `NO_NEW_VARIABLES`, and the markup/sound feedback;
  `Calendar.js` matches `Calendar.cpp:12–57` including the `days[i] != 1` month quirk and the
  `daysInYear == 0` guard.
- **Slot machinery.** `parseGameDate` (incl. the BG1 `-2100`/`CHAPTER0` limb), `isSaveGameSlot`,
  `isQuickSaveSlot`, `buildSaveGame`'s `PORTRT` count, `getHole`, `pruneQuickSave`,
  `createSavePath`, `createSaveGame(index)`, `deleteSaveGame` and `doSaveGame` were compared
  statement by statement with `SaveGameIterator.cpp:42–151,183–382,387–448,551–714`; the
  matcher regex `[^\n\\/]` and `%d - ` whitespace tolerance match the sscanf format
  (`SaveGameIterator.h:16`), and the two marked deviations (backup-then-delete prune, no
  out-of-bounds shift read) are recorded in place. `savegame.2da` slot 0 = `Auto-Save` and the
  two quicksave rows are pinned by the persistence tests.
- **SAV / retained-ARE path.** `parseSav` + `createAREExtractor` match `SAVImporter.cpp:19–78`
  (fnlen, lowercase, `pos == length-4` `.are` test, `position` = the declen dword, archive
  order); `SaveGameAREExtractor` matches `.cpp:16–148` (`relativeLocation` bookkeeping,
  4 096-byte copy loop, `updateSaveGame` rebase, `ares.blb` through CachePath). The port's extra
  validations (printable names, duplicate entries, `complen == 0`, inflated-size check) are all
  marked port deviations, and because duplicates are refused, upstream's `emplace`-vs-`set`
  difference in `registerLocation` (`.cpp:142–148`) cannot be observed.
- **`IniSpawn` over real data.** All 78 shipped spawn INIs parse with **zero** exceptions and
  zero `IniSpawn` ERROR/WARNING lines: PST:EE 56 INIs / 1 004 critter entries, IWD:EE 22 / 401.
  The `interval < 15 → 15` floor, the nine `ai_*` keys, the `spec`/%hhu partial-match branch
  (including `Spec.fill(255)` only on the script-name path), the four `death_*`/`auto_buddy`
  flags, the three `area_diff_*` defaults-true flags, `time_of_day`'s 24-char bit clear,
  `spec_var`'s `{:.6}` context + `begin()+8` name, and every `CritterEntry`/`SpawnEntry` default
  were checked against `IniSpawn.cpp:141–553` and `IniSpawn.h:33–97`; `spawnGroup`'s unsigned
  `lastSpawndate + interval >= gameTime` early-out and its per-critter `lastSpawndate` stamp
  match `:787–814`.
- **`SaveGameMgr`/`SaveGame` data shapes** are 1:1 (`SaveGameMgr.h:12–18`, `SaveGame.h:19–72`),
  with `GetPortrait`'s `index > PortraitCount` quirk kept verbatim.
