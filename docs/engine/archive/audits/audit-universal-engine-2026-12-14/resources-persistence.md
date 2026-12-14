# Resources and persistence — supporting report, universal-engine review 2026-12-14

## Scope and method

Read-only review of the resource layer, the binary parsers and the save/load path, against
`_blobs_/gemrb-master/gemrb` as behavioural oracle.

Docs read first (claims), then the code, then the oracle for every suspected divergence:
`mechanics/resources/{resource-search,resource-archives,2da-format,ids-symbols,talk-tables,
ini-format,bitmap-resources,spl-format,cre-v1,cre-v2-2,are-entities,game-data-tables}.md`,
`mechanics/persistence/{save-files,campaign-state}.md`,
`mechanics/runtime/{boot-order,configuration}.md`, `filesystem-audit.md`,
`platform-interface.md`, plus `found-issues.md`/`found-issues-archive.md`/`decisions.md` greps
for the rows each finding touches.

Code read in full or in the relevant half: `core/ResourceManager.js`, `core/Cache.js`,
`core/LRUCache.js`, `core/ResourceSource.js`, `core/Streams/{FileCache,FileStream,PosixFile,
SlicedStream,MemoryStream}.js`, `core/System/VFS.js`, `core/GameData.js` (caches, tables,
item/spell/effect/store), `core/SaveGame{,Mgr,Iterator,AREExtractor}.js`, `core/VarFile.js`,
`core/Interface.js` (search path, CompressSave/SwapoutArea/WriteGame/WriteCharacter),
`plugins/{KEYImporter,BIFImporter,DirectoryImporter,SAVImporter,GAMImporter,CREImporter,
AREImporter/AREFormat,TLKImporter,TISImporter,PVRZImporter,MOSImporter,2DAImporter,IDSImporter,
INIImporter}`, `core/Resources/game-sources.js`, `packages/platform-node/src/filesystem.js`,
`boot.js` (search-path wiring, resource cache, save orchestration, LoadGame).

Oracle sources read for those: `core/ResourceManager.cpp`, `core/GameData.{cpp,h}`,
`core/Interface.cpp` (200-430, 2507-2625, 3739-3960, 3790-3820),
`core/SaveGameAREExtractor.cpp`, `core/Streams/{DataStream,FileCache}.cpp`,
`core/System/VFS.cpp`, `plugins/{KEYImporter,BIFImporter,DirectoryImporter,SAVImporter,
GAMImporter,CREImporter,TLKImporter,TISImporter,2DAImporter,INIImporter}/*.cpp`,
`includes/{versions.h,ie_types.h}`, `core/Strings/CString.h`.

Sampling: the boot-critical and commonly-played paths were checked end to end (search-path
construction, KEY/BIF open + read, 2DA/IDS/INI/TLK decode, GAM/ARE/SAV read and write,
platform fs seams). Rare content (WED overlays, BIK/MVE video, PST maze internals) only
through their version dispatch. No suites were run (constraint); one `node --input-type=module`
probe of the game-type tables was used and is quoted below.

## Findings

| id       | severity | subsystem - port location                                                                                                                              | oracle cite                                                                                                        | finding                                                                                                                                                                                                                                                                           | evidence                                                                                                                                                                                                        |
| -------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UE-RES-1 | P1       | save · `plugins/GAMImporter/GAMImporter.js:405-416`, `:1262-1270`                                                                                      | `plugins/GAMImporter/GAMImporter.cpp:579-600`, `:1186-1250`, `:655-658`, `:702-708`                                | The GAM writer refuses IWD, IWD2 and GemRB layouts; `Game::version` for IWD:EE is `IWD` and for IWD2:EE is `IWD2`, so those two targets cannot save at all                                                                                                                        | guard reads `version !== BG && !== BG2 && !== TOB && !== PST → -1`; upstream `GetStoredFileSize` has explicit `IWD` (0x180), `IWD2` (0x340) and `GemRB` arms and `PutGame` writes IWD2's HOFMode/trailing dword |
| UE-RES-2 | P2       | character export · `core/Interface.js:4882`                                                                                                            | `core/Interface.cpp:3805-3812` + `core/ResourceManager.cpp:61`                                                     | The biography sidecar extension is hard-coded `.bio`; `BIOGRAPHY_RES` (PST:EE) must select `.res`, so an exported PST:EE character's biography file gets a name the game never reads                                                                                              | port calls `typeExt(IE_BIO_CLASS_ID, false)`; upstream `TypeExt` returns `res` when `HasFeature(BIOGRAPHY_RES)`                                                                                                 |
| UE-RES-3 | P2       | boot/game type · `core/Resources/game-sources.js:162-189`, `:203-266`                                                                                  | `core/Interface.cpp:347-360`, `:388-402` (+ GemRB `GameType` names `pstee`/`iwd2ee`, `GUIScripts/GameCheck.py:49`) | `detectGameType` maps every `engine.lua` `engine_mode` other than 0/1/2 to `bg2ee` with no log, and neither vendored table has a `pstee`/`iwd2ee` key: a PST:EE or IWD2:EE install silently boots on BG2:EE's override + unhardcoded sets                                         | `return mode === 2 ? "iwdee" : "bg2ee";`; `Object.keys(OVERRIDE_BY_TYPE)` = bg2ee,bg2,bg1,bgee,iwdee,iwd2,iwd,how,pst (probe); no log on the fallback                                                           |
| UE-RES-4 | P3       | GameData caches · `core/GameData.js:474`, `:887-891`                                                                                                   | `core/GameData.h:237,240` (`ResRefMap` = case-insensitive), `includes/ie_types.h:104`                              | `tables` and `EffectCache` are keyed by the caller's raw spelling in a case-sensitive JS `Map`, so one resource under two spellings becomes two entries (double parse, doubled retention, per-spelling `decRef`)                                                                  | port `this.tables.set(tableRef, tm)` / `this.EffectCache.set(resname, fx)`; ItemCache/SpellCache/PaletteCache/stores are correctly normalised, which shows the intent                                           |
| UE-RES-5 | P3       | cache policy · `core/Streams/FileCache.js:30-36`, `:78-85`                                                                                             | `core/Streams/FileCache.cpp:20-43` (disk spill, no budget)                                                         | The in-memory `CachePath` budget is 1 GiB — the same figure as the rule-19 heap cap — and an entry larger than the budget is deliberately kept, so inflated-BIF caching alone can exhaust the process' own limit                                                                  | `CACHE_BYTE_BUDGET = 1024*1024*1024`; `evictCacheBytes` stops at `size > 1` and the newest entry is never evicted                                                                                               |
| UE-RES-6 | P3       | parser docs · `plugins/TLKImporter/TLKImporter.js:52-55`                                                                                               | `plugins/TLKImporter/TLKImporter.cpp:288-344`, `:411-414`                                                          | The file header says tag resolution (`[CHARNAME]`, `<PLAYER1>`) is "deliberately not implemented here yet; raw strings are returned", but `resolveTags`/`builtinToken` are fully implemented and called from `getString` — a stale claim on a `Readiness: 100% (verified)` module | comment at :52-55 vs `resolveTags` at :399-470 and `if (flags & SF.RESOLVE_TAGS                                                                                                                                 |     | type & 4)`in`getString` |
| UE-RES-7 | P3       | ledger honesty · `plugins/CREImporter/CREImporter.js:7`, `:1332-1352`; `plugins/GAMImporter/GAMImporter.js:7`; `docs/engine/filesystem-audit.md:16-20` | `plugins/CREImporter/CREImporter.cpp:452-471`, `565-600`                                                           | Generated metadata and the filesystem audit claim blanket 100 %/"no missed rows" for plugins that decode one of five CRE versions and write four of six GAM versions; the ledger has no open row for either gap, so `port-status.md` reads more complete than the code            | `parseCre` refuses `CRE V1.2/V2.2/V9.0`; `putGame` refuses `GAMVersion.IWD/IWD2/GemRB`; `cre-v2-2.md` says "spec only", nothing in the manifest says so                                                         |
| UE-RES-8 | P3       | save (PST) · `plugins/AREImporter/AREFormat.js:1103-1117`, `:800-812`                                                                                  | `plugins/AREImporter/AREImporter.cpp:1796`, `:2376-2399`                                                           | A PST area's map notes are dropped on save (532-byte `AUTOMAP_INI` record unported); tracked as known issue W15-17, still a data-loss arm in the live save path                                                                                                                   | `if (writeAutomapIni && e.notes.length) { log WARNING; e = {...e, notes: []} }`                                                                                                                                 |

### UE-RES-1 - GAM writer refuses the IWD and IWD2 layouts, so IWD:EE / IWD2:EE cannot save

Upstream: `GAMImporter::GetStoredFileSize` (GAMImporter.cpp:568-677) switches on `game->version`
and has explicit arms for `IWD` (`PCSize = 0x180`, :580-583), `GemRB` (:587), `IWD2`
(`PCSize = 0x340`, :591-594) and `PST` (:595). `PutGame` (:1186-1250) then dispatches the same
way: `PutPCs`/`PutNPCs` take the `0x340` IWD2 stride, `PutSavedLocations` writes IWD2's single
zero dword at the end of the file (:702-708, "if the field is missing, original engine cannot
load this saved game"), and `PutHeader` writes `SavedLocOffset = game->HOFMode` for IWD2
(:655-658, :816-830). GemRB even pins this in `tests/core/Test_SaveGame.cpp:119`
(`LoadGame(save, iwd2 ? GAMVersion::IWD2 : GAMVersion::GemRB)`).

Port: both the sizer and the writer bail out for everything except BG/BG2/TOB/PST
(`GAMImporter.js:405-416`, `:1262-1270`). The doc comment above `putGame` justifies this with
"refused exactly where upstream's `GetStoredFileSize` answers `default: return -1` (:600)" —
:600 is indeed the `default:` arm, but IWD and IWD2 never reach it.

Impact: `Interface::WriteGame` (Interface.cpp:3821-3845) treats a non-positive size as
"Internal error, game cannot be saved", so `DoSaveGame` aborts at the GAM step
(`core/SaveGameIterator.js:691`) after the ARE/SAV work, and the player sees `CantSave`
(`HCStrings.CantSave`) in every IWD:EE / IWD2:EE session. BG2:EE and BG/BG2/ToB/PST are
unaffected.

A second trigger hits BG2 too: `Game.version` is only re-assigned when `saveAsOriginal` is
truthy (`GAMImporter.js:137-143`) and the config default is `SaveAsOriginal = 1`
(`InterfaceConfig.js:123`). Set `SaveAsOriginal=0` — the option GemRB documents as "write a
GemRB-native save" — and a BG2:EE game keeps `GAMVersion.GemRB` (`Game.js:235`), which this
writer also refuses, so the port cannot write the one format that option exists to request
(upstream writes `GAMEV0.0`). Any boot path that creates a `Game` without `importGame` would
inherit the same `GemRB` default. Note also the interaction: IWD2:EE and classic IWD cannot
_load_ a CRE
(`CREImporter.js:1332-1352` accepts `CRE V1.0` only; V2.2/V9.0 are spec-only per
`cre-v2-2.md`), so the writer gap is the second of two IWD-family blockers, not the first —
but it is the one that is not in the ledger or `decisions.md`.

Suggested fix: port the two size arms (IWD 0x180, IWD2 0x340, GemRB 0x160) and the IWD2
`SavedLocOffset = HOFMode` + trailing-dword branch of `PutSavedLocations`/`PutHeader`; keep the
refusal only for a version with no arm. Record the deviation in `decisions.md` if it is staged.

Pinning test idea: build a `GAMEV2.2` game with two actors, `iamulti`-sized stats, a HOFMode
value and one saved location; assert `gamStoredFileSize` equals the serialized length, the
trailing dword is present, `SavedLocOffset === HOFMode`, and the file reloads through
`parseGam` with the same party, globals and `RealTime`.

### UE-RES-2 - Exported biography uses `.bio` even when the game wants `.res`

Upstream: `Interface::WriteCharacter` writes the sidecar through `TypeExt(IE_BIO_CLASS_ID)`
(Interface.cpp:3805-3812) and `TypeExt` resolves that class id from
`core->HasFeature(GFFlags::BIOGRAPHY_RES) ? "res" : "bio"` (ResourceManager.cpp:61). PST:EE sets
`BiographyIsRes`, i.e. `biography.res`, and that is the file the game reads back.

Port: only call site passes `false` — `typeExt(SClassID.IE_BIO_CLASS_ID, false)`
(Interface.js:4882) — so the writer always emits `<name>.bio`. The `typeExt` helper _does_
implement the swap (`ResourceSource.js:83-85`), so this is a call-site bug, not a missing
feature. The reading side is fine (`core/Resources/resource-types.js:30-33` maps both `res`
and `bio` to `IE_BIO_CLASS_ID`).

Impact: PST:EE character export silently loses the biography (the CHR itself is written
correctly), and the reader's `.bio` fallback would then pick up a stale/absent file. Other
games are unaffected because `BIOGRAPHY_RES` is false there.

Suggested fix: `typeExt(SClassID.IE_BIO_CLASS_ID, hasFeature?.(GFFlags.BIOGRAPHY_RES))`
(`hasFeature` is already in scope in that function for `NO_BIOGRAPHY` two lines above).

Pinning test idea: call `writeCharacter` twice with a `hasFeature` stub, once with
`BIOGRAPHY_RES` and once without, over a temp `characters/` directory, and assert the created
file names are `<name>.res` and `<name>.bio`.

### UE-RES-3 - PST:EE / IWD2:EE installs fall through to `bg2ee` with no log

Upstream: the game-type-specific sets are mounted from
`PathJoin(GemRBOverridePath, "override", GameType)` and
`PathJoin(GemRBUnhardcodedPath, "unhardcoded", GameType)` (Interface.cpp:347-360, :388-402).
For a type with no such directory, `ResourceManager::AddSource` logs
`Invalid path given: ... (GemRB Override)` (ResourceManager.cpp:75-79) — a diagnosable mount
failure. GemRB's type vocabulary includes `pstee` (`GUIScripts/GameCheck.py:49`); its shipped
directories are only bg1/bg2/bg2ee/bgee/how/iwd/iwd2/pst/shared.

Port: `detectGameType` (game-sources.js:162-189) returns bgee for `engine_mode 0`, iwdee for
`2`, and **bg2ee for every other value**, with no log line; the `mountUnhardcoded` /
`initializeSearchPath` seams only mount a set when `vendored.<set>` is non-null
(`Interface.js:2561-2620`, `:2643-2655`), so a type without a key mounts _nothing_ and says
nothing. Probe run:
`override keys: bg2ee,bg2, bg1,bgee,iwdee,iwd2,iwd,how,pst` — there is no `pstee` (and no
`iwd2ee`) row in either table.

Impact: a PST:EE (or IWD2:EE) install handed to `createGameSources` without an explicit
`gameType` boots with BG2:EE's `gemrb.ini`, override set (`itemtype.2da`, `efftext.2da`, …) and
unhardcoded tables. That is the BG2-only-assumption class the project forbids (rule 15), and it
is silent (rule 12).

Unverified part: the actual `engine_mode` values in PST:EE and IWD2:EE `engine.lua`. I have
BG:EE (0), BG2:EE (1) and IWD:EE (2) locally — all three confirm the comment the file itself
carries ("0 = BGEE, 1 = BG2EE, 2 = IWDEE"); there is no PST:EE/IWD2:EE install under `_blobs_`.

Suggested fix: map the remaining documented modes (or, better, resolve the EE variant from the
`engine_name` string that is already parsed one function above), and log a WARNING whenever a
GameType has no vendored override/unhardcoded set — the same "mount failed" signal upstream
emits.

Pinning test idea: a synthetic `engine.lua` with `engine_mode = 3` must either resolve to a
PST profile or produce exactly one WARNING naming the unmapped mode; a second test asserts that
no `bg2ee` table (`itemtype.2da` from `override/bg2ee`) is reachable through the search path.

### UE-RES-4 - `tables` and `EffectCache` are case-sensitive Maps

Upstream keeps `ResRefMap<AutoTable> tables` and `ResRefMap<std::unique_ptr<Effect>>
EffectCache` (GameData.h:237,240). `ResRef` is `FixedSizeString<8, strnicmp>` (ie_types.h:104)
and `ResRefMap` hashes with `CstrHashCI`, so `LoadTable("SPELL")` and `LoadTable("spell")` are
one entry.

Port: `loadTable` stores under the caller's string (`GameData.js:474`) and `getEffect` under the
caller's string (`:887-891`); only `ItemCache`/`SpellCache` (`resRefCacheKey`), `PaletteCache`
and `stores` are normalised. Effect `/ tables` callers do vary case (GUIScript and 2DA-driven
lookups), so the same resource can be parsed twice and retained twice, and a `freeItem`-style
`decRef` never evicts the other spelling.

Impact today: duplicated objects and wasted memory, not wrong answers (effects are cloned per
use, tables are read-only). Severity kept at P3/P4 for that reason; it is a two-line fix
(`String(resname).toUpperCase()` keys) and would remove a silent cache-growth path.

Pinning test idea: `getEffect("x")` then `getEffect("X")` must return clones of one cached
entry — count the loader calls through the `loadEffect` seam and assert 1.

### UE-RES-5 - The in-memory CachePath budget equals the process heap cap

Upstream spills inflated archives to real files under `config.CachePath`
(FileCache.cpp:20-43) and lets the OS absorb them; `Interface` empties the directory on boot
unless `KeepCache` (Interface.cpp:305-312). The port's deviation — an in-memory map — is
documented in `FileCache.js`, and the eviction loop terminates (deletes a key each pass, keeps
one entry). The problem is the _number_: `CACHE_BYTE_BUDGET = 1 GiB` (`:36`) is exactly the
rule-19 `--max-old-space-size=1024`, and `evictCacheBytes` (`:78-85`) never evicts the newest
entry even when that single entry is over budget. Two inflated 300-400 MB archives plus engine
state is therefore enough to OOM a build that follows its own memory rule.

Impact: classic installs with compressed BIFs (and the demo's ~304 MB inflated data BIF, cited
in the file's own comment) can push RSS past the cap; BG2:EE's uncompressed BIFs keep the map
small, so this is a classic/PST-side risk. Not a correctness bug.

Suggested fix: budget a fraction of the heap (e.g. 256-384 MB) or count only `CachePath`
entries the engine can re-derive, and log a WARNING when the budget is exceeded with one
oversized entry instead of keeping it silently.

Pinning test idea: populate the cache directory with several synthetic buffers and assert both
that eviction keeps `cacheByteCount() <= budget` whenever it can, and that the over-budget
single-entry case logs.

### UE-RES-6 - Stale "not implemented" header on a fully implemented TLK importer

`TLKImporter.js:52-55` states that tag resolution is "a dialog-layer feature and deliberately
not implemented here yet; raw strings are returned". The same file implements `builtinToken`
(:317-359), `externalToken` (:361-388), `resolveTags` (:399-470) and applies them in `getString`
exactly as `TLKImporter::GetString` does (`TLKImporter.cpp:411-414`), including gendered
`gender.2da` entries, `<DAYANDMONTH>`, `%d → {}` and `[...]` voice-directive stripping. The
comment is the only thing that is wrong.

Impact: a later reviewer or agent reading the header concludes a covered behaviour is missing
(the opposite of the usual direction of this defect, and equally misleading in a
`Readiness: 100% (verified)` file).

Suggested fix: replace the paragraph with a pointer to `resolveTags` and to
`mechanics/resources/talk-tables.md`.

### UE-RES-7 - "100 % (verified)" per-file metadata overstates partial importers

`CREImporter.js:7` says `Readiness: 100% (verified)` for a plugin whose `parseCre` accepts only
`CRE V1.0` and refuses `CRE V1.2` (PST), `V2.2` (IWD2), `V9.0` (IWD) and `V0.0`
(`:1332-1352`), against an upstream signature table that knows all five
(CREImporter.cpp:452-471) and dispatches per version (`SetupSlotCounts`, `GetActorIWD2`
:1463-1681). `GAMImporter.js:7` does the same for a writer that covers four of six layouts
(UE-RES-1). `docs/engine/filesystem-audit.md:16-20` then reports "plugins 70/70 ported, 0 missed",
which is a _file-name_ join (the doc's own method paragraph says so) but is easy to read as
behavioural coverage.

The digging itself is honest — `cre-v2-2.md` opens with "**Status: spec only — the reader is not
ported yet**" and `parseCre` throws a named `UnsupportedFormatError` with a log — so this is a
reporting/ledger defect, not a hidden stub. Nothing in `port-manifest*.json` carries an open row
for either gap.

Impact: `port-status.md` and the per-file headers overstate completeness for the IWD family and
PST; a reviewer who trusts the header stops looking.

Suggested fix: let the generated metadata carry a per-importer "versions read / versions
written" line (or downgrade these two files' readiness), and add ledger rows for the CRE V1.2/
V2.2/V9.0 readers and the IWD/IWD2 GAM writer.

### UE-RES-8 - PST map notes are dropped on save (tracked as W15-17)

`AREFormat.js:1103-1117` refuses to write `AUTOMAP_INI` notes and logs
"{} PST automap note(s) not written — the 532-byte AUTOMAP_INI record is not ported yet"; the
reader refuses them symmetrically (`:800-812`). Upstream writes the 532-byte record
(AREImporter.cpp:1796, :2376-2399). This is already closed in the ledger as a PST:EE known
issue with a loud refusal (`found-issues-archive.md:7065`, `known-issues.md`), so it is listed
here only because it is still a save-path data loss and the review brief asks for them:
entering an area, adding notes, saving and reloading loses every note in PST.

Severity P3/P4 (PST-only, documented, logged). Fix is the one the archive row names: the
532-byte record plus the SmallMap frame and `autonote.ini`.

## Verified clean

- **ResourceManager** (`core/ResourceManager.js`) is line-for-line faithful: the two `Exists`
  overloads with their different diagnostics, `GetResourceStream`, and `GetResource`'s
  descriptor-outer / source-inner loop with the preferred-type prepend and
  `PrintPossibleFiles`-shaped miss line all match `ResourceManager.cpp:120-229`, including the
  `RM_REPLACE_SAME_SOURCE` "drop when no description matches" quirk (:90-97).
- **Search path order** (`Interface.js:2561-2620`) matches `Interface.cpp:328-425` row by row:
  Cache (empty allowed), ModPath, `override/<type>`, `override/shared`, the two
  `AddGameOverrides` passes (portraits/scripts/override cached, movies/sounds plain, i18n only
  under GamePath, profile folder from `engine.lua` with the
  "Infinity Engine - Enhanced Edition" fallback), Data, `data/Data`, `CD<i>/data`, chitin.key,
  the language-BIF merge, `unhardcoded/<type>` + `shared`, CustomFonts last.
- **KEY/BIF**: signature check, the `fseek(archiveOffset + 12*i)` name-read pattern, the `\.`/`:`
  normalisation, first-locator-wins dedupe (`emplace`), the bcs==bs `& 0xffff` synonym in
  `GetResource`, the locator masks (14-bit files, `& 0xfc000` tiles), `AddCBF`, `FindBIF` order
  and `MergeBifsFromPath`'s `data/` prefix compare all match `KEYImporter.cpp:16-262`.
  BIFC/BIF V1.0 inflation refuses zero-progress chunks and size mismatches with logs (rule 21
  satisfied), and `ReadBIF`'s EOF path logs before `GEM_ERROR`.
- **Directory sources** (`plugins/DirectoryImporter`) match `DirectoryImporter.cpp:15-125`,
  including the duplicate-name ERROR in `Refresh`, cached-set semantics (no decoder call on
  `hasResource`), and the `CachePathImporter` standing in for `CachePath` with
  `RM_USE_EMPTY_SOURCE`.
- **2DA** (`2DAImporter.js`) matches `2DAImporter.cpp` in detail: authored-case column and row
  names with case-insensitive lookup, `Explode(line,' ',max(1,n-1))` with the trailing empty
  pop, `#`/`/` comments tested on the raw first char, `QueryField`'s `*`/out-of-range → default,
  `FindTableValue`'s `valid_signednumber`/`stricmp` split, and the bad-signature warning-only
  path. `CheckEncrypted` is applied at the byte layer for 2DA/IDS only, as upstream
  (`game-sources.js:109` vs `2DAImporter.cpp:21`, `IDSImporter.cpp:15`).
- **INI** (`INIImporter.js`) reproduces `INIImporter.cpp:12-58` including the empty-section
  drop-and-warn quirk, `[`-without-`]`, `AddLine`'s key/value trims, atoi/atof/bool semantics
  and the case-insensitive `StringMap`.
- **TLK** entry decode, `OVERRIDE_START` guard, `BIO_START..BIO_END` routing to the save table,
  `type & 1` text / `type & 4` tag / `type & 2` sound arms, `STRREFON`, and the
  `hasEndingNewline` rtrim match `TLKImporter.cpp:76-424`. Gendered `gender.2da` tokens resolve
  as upstream. The EE `default.toh`-only combined override and classic toh+tot pair are both
  handled (`TlkOverride.js`, `openSaveAux` in `boot.js:5845-5880`).
- **IDS** first-wins forward scans, backward `FindString`, `GetHighestValue` seeding from the
  last pair, and prototype extraction match `IDSImporter.cpp:36-115`.
- **ARE** header parse (`AREFormat.js:200-290`) is right, including PST's `AUTOMAP_INI` extra
  dword, V9.1's `OrigAreaDifficulty` + 16-byte shift and the `0x48` link-field seek. Entity
  strides (272/196/200/104/192/20/212/84/52/0xc8/76/0x6c) match `AREImporter.cpp` and the
  `are-entities.md` measurements.
- **TIS** is faithful, including the "headerless BIF tile entry" path and the EE PVRZ
  `TilesSectionLen == 0xc` dispatch, with the headerless inference marked as a port inference
  (`TISImporter.js:325-387` vs `TISImporter.cpp:31-49`).
- **PVRZ blocks** (`PvrzBlockReader.decode`) validate block bounds, refuse a missing
  `mos%04d` page with a named error and keep the last page across frames, matching
  `BAMImporter.cpp:177-231` / `MOSImporter.cpp:47-110`.
- **SAV** read/write matches `SAVImporter.cpp`: `SAV V1.0`, `fnlen` with its NUL, declen/complen,
  the `0xcdcdcdcd` placeholder patched after deflate, ARE records retained and registered by the
  extractor, `ares.blb` copied compressed when overriding the running save
  (`Interface.cpp:3904-3937`, `SaveGameAREExtractor.cpp:16-127`). The extractor closes the
  per-call `GetSave()` stream.
- **Save orchestration**: `doSaveGame` (`SaveGameIterator.js:672-703`) runs swap-out →
  SaveAllStores → world map (into CachePath for EE) → CompressSave → WriteGame → portraits and
  preview, propagating each failure with a named log. PruneQuickSave's ordering (before
  `CanSave`), the `.tot`/`.toh`-last two-pass write and the `GetStoredFileSize`/`PutGame` gate
  match `SaveGameIterator.cpp:342-382,584-590,387-431` and `Interface.cpp:3821-3845,3895-3948`.
- **GAM body layout** (BG/BG2/ToB/PST) is unusually faithful, down to upstream's own
  inconsistencies (GemRB 0x160 stride with extended quick-item writes,
  `FamiliarsOffset2`/bestiary asymmetry, PST's 1720-vs-1848 maze reserve, PST formation fill).
  `exportGame`/`serializeGam` preserve the opaque 52-byte header tail when the EE header is off.
- **VarFile** (44-byte records, non-multiple-of-44 refusal) matches `Interface.cpp:1869-1883`
  plus the `LoadInitialValues` skip of the first record.
- **SaveGame/SaveGameIterator slot machinery** (root from `SaveDir()`, `%09d-%name`, rescan,
  prune-to-backup, portrait count, `PORTRT*`/prefix preview, date from the BMP mtime) matches
  `SaveGameIterator.cpp:175-340`.
- **Platform adapter** (`packages/platform-node/src/filesystem.js`): case-insensitive resolve
  over cached listings with invalidation on every write/rename/unlink, directory-is-not-a-file
  refusal, missing-parent refusal, `EEXIST` counted as success with a warning, absolute host
  paths for the EE profile folder, and read-only folders failing with a logged `false`. No
  FileHandle is held between reads, so the BIF-per-resource open pattern cannot exhaust fds.
- **GameData item/spell/effect/palette/store paths** (RCCache refcounts with a case-insensitive
  key, clone-on-return for effects, `SaveStore` write + `forgetStore` seam + eviction,
  `SaveAllStores`' draining loop) match `GameData.cpp:108-410`.
- **boot memos**: every parsed-resource map goes through `remember`/`memo` with a 256/512 cap
  and logs an eviction; `scaledGuiArt` is a WeakSet. No unbounded Map was found in the
  resource cache, and the area/store invalidation hooks exist
  (`boot.js:2004-2031`, `:7795`, `:2239`).
- **Compressed BIF cache** (`FileCache.js`) case-folds its keys like `FileExists`/`ResolveCase`,
  resets its byte counter on clear (the W15-06 class), and never evicts the entry just written.

## Unverified / needs data

1. **PST:EE / IWD2:EE `engine_mode` values.** UE-RES-3's impact depends on them. Settling run:
   `grep -m1 engine_mode` on a retail PST:EE and IWD2:EE `engine.lua`
   (`_blobs_` has BG:EE/BG2:EE/IWD:EE only). If they are 3/4, the silent `bg2ee` fallback is
   live today; if PST:EE ships `engine_name = "Planescape: Torment - Enhanced Edition"` with
   `engine_mode = 3`, the fix is a one-line map.
2. **Whether any host passes an explicit `gameType` for PST:EE/IWD2:EE.** `apps/game` reads
   `eng.gameType` but I found no host-side table that sets it per installed game; the picker
   path was out of scope. Settling run: boot `apps/game` against a PST:EE folder with no
   `gameType` in the config and read the first "search path:" debug line.
3. **BG2:EE save → load → re-save byte fidelity for untouched ARE payloads.** The docs claim
   idempotence for untouched areas and a "byte-identity stretch" against a user save; I did not
   run it (no fixture, and the suites are off-limits this round). Settling run:
   `GRB_TEST_EE=1 node --test packages/engine/test/save-pipeline-real.test.js` plus the
   `ar-write-real` diff, on a copy of a real slot.
4. **Whether the 1 GiB cache budget is ever approached in a real session** (UE-RES-5). Settling
   run: boot classic BG2 (demo) and log `cacheByteCount()` after entering three large areas.
5. **`GameData.getStore` for a store present only in the SAV.** The "Saved resources" source is
   spliced right behind "Cache" (`boot.js:8129-8140`), which looks right, and `stores.clear()`
   runs on load — but I did not observe a mutated store surviving a save/load cycle. Settling
   run: buy an item, save, reload, re-open the store and compare stock.
6. **`initializeSearchPath`'s missing post-autodetect `RM_REPLACE_SAME_SOURCE` re-mount**
   (Interface.cpp:414-420). Harmless as long as `detectGameType` always returns a concrete type
   before the path is built — it does today — so it is latent, not a live divergence. Would
   become real if "auto" were ever passed through.

## Recommended fix order

1. **UE-RES-1** - port the IWD/IWD2 (and GemRB) GAM size/write arms; it is the difference between
   "IWD:EE/IWD2:EE can save" and "cannot", and the comment's oracle cite is wrong today.
2. **UE-RES-3** - stop mapping unknown `engine_mode` to `bg2ee`; add the missing type keys and log
   an unmounted type-specific set. Cheapest possible insurance for the two non-BG2 EE targets.
3. **UE-RES-2** - pass `BIOGRAPHY_RES` to the biography `typeExt` call (one line, PST:EE data).
4. **UE-RES-4** - normalise the `tables`/`EffectCache` keys (two lines, removes a silent
   duplicate-cache path).
5. **UE-RES-7** - add ledger rows for the CRE V1.2/V2.2/V9.0 readers and the IWD/IWD2 GAM writer,
   and stop the generated headers from claiming 100 % for partial importers.
6. **UE-RES-6** - fix the stale TLK header comment.
7. **UE-RES-5** - lower the cache budget below the heap cap or make the over-budget single entry
   log.
8. **UE-RES-8** - the PST `AUTOMAP_INI` note record, when PST:EE work resumes (already tracked).
