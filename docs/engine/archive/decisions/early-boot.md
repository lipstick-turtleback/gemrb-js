# Decision log — early boot

## 2026-11-17 — rendering group absorbed; Palette + RLE dual ports reconciled

The rendering decoders moved into their GemRB Importer plugins on the **canonical
engine Palette** (`core/Palette.js`, Color-array per `Palette.h`): BMP→`BMPImporter`,
BAM→`BAMImporter`, MOS→`MOSImporter`, TIS→`TISImporter`, PAL→`PLTImporter`,
paperdoll→`core/Paperdoll.js`. The sim-era `core/formats/palette.js` (rgba-buffer
Palette) and `core/formats/rle.js` were **deleted** — their logic reconciled into
the engine: `Palette` gained `fromBGRA`/`fromBGR`/`fromBGRX`/`fromRGBA` byte-loaders
(GemRB reads palette bytes into Colors then CopyColors, BAMImporter.cpp:107–121),
`applyPalette` (the Video-driver blit expansion), and `rgbaBytes`/`get` raster
accessors; RLE uses the faithful `core/Video/RLE.js` (`decodeRLEData(p,{w,h},ck)`).
The TIS AR1700 green-screen fixup now mutates `palette.colors` instead of a flat
rgba buffer. Verified byte-identical palette output vs the old core implementation;
the bam/bmp/mos/tis/pal/paperdoll real-disc tests stay green. `composeAreaView`
(core world/area.js) + host re-pointed to the engine plugins. Gate 2198/2198 (the
core rle.test duplicate removed; engine batch23-rle covers RLE). BinaryReader/errors
still imported from core transitionally; DataStream transport conversion follows.

## 2026-11-17 — primitives + software-raster helpers absorbed; core down to 3 files

- **errors**: `BinaryFormatError`/`UnsupportedFormatError` moved into
  `engine/core/errors.js` (the `includes/errors.h` home, alongside GEM codes;
  documented port additions over GemRB's GEM_ERROR returns). 31 consumers + 19 tests
  re-pointed (3203c90b).
- **software-raster helpers**: `RgbaCanvas` → `engine/core/Video/RgbaCanvas.js`,
  `composeAreaView` → `engine/core/Video/AreaView.js`, `keyAreaNames`/`loadableAreas`
  → `engine/core/Video/AreaCensus.js`. These are portable area-floor composition /
  census helpers used by the hosts (game/cli/harness); core `world/` + `render/`
  deleted. Browser travel probe PASS (AR0602 renders 32 sprites + floor, travels).

`@grb/core` is now **3 files**: `binary/reader.js` (the invented `BinaryReader`),
`binary/writer.js` (`ByteWriter`), `index.js`. Final step: retire `BinaryReader`/
`ByteWriter` by converting the remaining plugin transport onto the faithful
`DataStream`/`MemoryStream`, then delete `@grb/core`.

## 2026-11-17 — @grb/core deleted; engine self-contained (consolidation milestone)

The core→engine absorption completed: every decoder, primitive, and the software-
raster helpers now live in their GemRB homes inside `packages/engine`. The
`BinaryReader`/`ByteWriter` stream utilities moved to `engine/core/Streams/`
(transitional — the faithful `DataStream`/`MemoryStream` is the GemRB home; converting
plugins off `BinaryReader` is the remaining refinement). The 36 transitional core
tests + helpers + fixtures relocated to `engine/test/`. The **`@grb/core` package was
deleted**, its deps removed from engine/platform-node/platform-web/cli, workspaces
updated, `npm install` clean. AGENTS.md rule 4 now states "one self-contained,
platform-free engine" (do not reintroduce a separate core package). The engine is
independent and portable, mirroring GemRB's core/ + plugins/ tree; only canvas
drawing/sound/mouse+keyboard/fs remain platform-dependent (web UI target). Gate
2195/2195 (GRB_TEST_DATA), check + build:web clean, browser travel probe PASS.

## 2026-11-17 — boot worldmap loading (Interface::LoadGame WMP) + WMP direction fix

Studied GemRB's boot/start-game process (Interface::Main loop, LoadGame:2507 —
GAM import → UpdateActorConfig → WMP worldmap → SAV unpack → swap → OpenAux). The
engine's loadCampaignTemplate loaded the GAM but **not the WMP worldmap**, so
game.services.getWorldMap was undefined and world-map travel marking failed.

- **Fixed a real decode bug**: parseWmp used DIRECTIONS=8, but GemRB WMPDirection
  has count=4 (NORTH/WEST/SOUTH/EAST, WorldMap.h:27–34); 8 misaligned multi-area
  entries. Now 4 (test AREA_SIZE 272→240).
- **buildWorldMapArray** (WMPImporter) mirrors GetWorldMapArray/GetWorldMap/
  GetAreaEntry/GetAreaLink (WMPImporter.cpp:64–182), constructing WorldMapArray/
  WorldMap/WMPAreaEntry/WMPAreaLink from parseWmp. MOS/BAM map raster deferred to
  the world-map UI.
- **boot.loadCampaignTemplate** now loads worldmap.wmp (config.worldMap ?? "worldmap")
  and wires game.services.getWorldMap = FindAndSetCurrentMap(area) → GetWorldMap(idx)
  (Interface.cpp:1292–1302). Demo: 26 entries / 141 links; findNearestEntry(AR0602)
  → AR0500. Pinned by a boot.test demo-disc test. Gate 2196/2196.

Remaining boot gaps vs GemRB LoadGame/EnterGame: Calendar setup, UpdateActorConfig,
OpenAux save-dialog strings, full character generation (provisional fighter still).

## 2026-11-17 — UpdateActorConfig ported (boot difficulty config)

GemRB LoadGame calls UpdateActorConfig (Interface.cpp:2583 → Actor.cpp:1570–1633)
to refresh the static CFGCache from the config dictionary. The engine had the
seams (Actor.svc().difficultyLuckMod at RefreshEffects IE_LUCK, difficultySaveMod
in saves, difficultyDamageMod in Damage) but they were hardcoded 0/unpopulated.

Ported: `Difficulty` enum (Actor.h:101–109), static `CFGCache` (Actor.cpp:95–116),
and `updateActorConfig` — the difficulty slider (+1), Nightmare/HOFMode → Insane,
Story Mode → Easy + OHSMODE1/2 party spells, clamp Easy..Insane, and the difflvls.2da
mod trio (0=damage, 2=luck, 3=save). Sound/feedback fields cached for the deferred
audio layer. Actor.svc() now reads CFGCache; boot.loadCampaignTemplate calls
updateActorConfig with game/gameData/applySpell + a Difficulty-Level dictionary
bridge. Pinned by actor-config.test.js (5 tests). Gate 2201/2201.

## 2026-11-17 — verified parity: demo "newgame" cutscene targets absent CSJon

The runtime error `[Script] Failed to find CutSceneID target!` is **GemRB parity, not
a bug**. AR0602's area script calls StartCutScene("newgame"); EvaluateAllBlocks
(GameScript.cpp:1936–1992) resolves the first action's objects[1] as the cutscene
runner — `CSJon` (Irenicus). The demo AR0602 ships 31 actors (CSThief1 ×6, Rielev,
Ulene, Cania, Elyme, DuegarClanChief, Malaaq, Jaheira, Minsc, Imoen) but **no CSJon**
(demo has only helljon.CRE/helljon2.cre). getScriptableFromObject (Matching.cpp:348–391,
ported line-by-line) finds nothing and both GemRB (GameScript.cpp:1970) and the engine
log the identical ERROR. On a full install CSJon is present and the cutscene plays.
No code change warranted — suppressing it would deviate from GemRB.

## 2026-11-17 — BCS dual port reconciled (ParseBCS is the single parser)

GemRB has one BCS parser (core/GameScript/ParseBCS.cpp). The engine had two: the
faithful `ParseBCS.js` (runtime, used by GameScript/ScriptTables) and the sim-era
`BCS.js`/`parseBcs` (boot dependency scan + tests). Reconciled:

- **boot dependency scan** now uses `ParseBCS.readScript` (actionID/string0Parameter
  instead of parseBcs id/str0). Browser travel probe PASS — prefetch identical.
- **BCS.js retired from the engine** → `test/helpers/ParseBcsReference.js`, a
  test-only differential oracle preserving the parse-bcs.test real-disc cross-check
  (ParseBCS vs the independent decoder on 300+ scripts). Not part of the engine surface.
- `bcs.test.js` migrated to ParseBCS (faithful 7-field object layout: the "special 17"
  is objectFilters[0], OR flag is trigger.flags&16); redundant `bcs-real-disc.test.js`
  removed (parse-bcs.test:267 covers every demo script). Barrel BCS.js exports removed.
  Gate 2199/2199.

## 2026-11-17 — logging dual port analyzed (semantic nuance; reconciliation deferred)

The engine has two logging implementations: the faithful `Logging.js`+`Logger.js`
(Logging.cpp/Logger.cpp 1:1, used by Scriptable) and the self-contained sim-era
`MainLogger.js` facade (createLogger/mainLogger, used by boot + Resources + host).
**Key nuance:** they use OPPOSITE threshold directions. Faithful Logging.js keeps
GemRB's `msg.level >= LL` main gate (Logging.cpp:77–83; higher LogLevel = chattier,
FATAL=0..DEBUG=5), while MainLogger normalized to `level <= _level` (show warning
and more-severe — sane console behavior). MainLogger also adds `once()` dedup +
sink/env injection (documented port additions). Reconciling them is not a mechanical
merge: it must preserve the host's expected severity semantics while consolidating
onto the faithful Logger/LogWriter classes. Deferred for careful semantic handling;
BCS dual port reconciled this round (24fa2fba).

## 2026-11-17 — MoveNearerTo Point-overload crash fix + engine flow logging

**Crash fix:** `ToggleDoor` (Actions.cpp:2648) and `RemoveTrap` pass the closest-
approach **Point** to MoveNearerTo, which has a Point overload (GSUtils.cpp:1650) —
but the engine routed them to the Scriptable overload (`target.getCurrentArea()` on
a Point → TypeError). Both now call the faithful `moveNearerToPoint`.

**Engine flow logging** (owner request: clear logs of what happens + warnings for
any missed resource). The host-owned `mainLogger` (createLogger, LOG_LEVEL levels)
is injected through the engine `logger` seam; the host sets the level via
`?grbLog=<level>` (default MESSAGE). Added:

- Boot milestones (logger.message): game sources opened (resource count), boot
  tables loaded, campaign GAM loaded (NPC/party/global counts), worldmap loaded
  (areas/links), area parsed (actors/doors/containers/regions/spawn counts).
- Missing-resource warnings (deduped): TLK missing text strref (skips INVALID),
  2DA missing stats table (respects the silent flag, skips empty refs). Host
  warnMissing already covers BAM/sprite/animation gaps.
- Host event logs now inline JSON (script-action/combat/world/dialog) instead of
  collapsed `{…}`/`Array(n)`; `[render] sprites ready N/M` milestone.
  Browser-verified: boot flow + missing-table warnings (BACKSTAB/DIFFLVLS/VCDETAIL —
  demo lacks them; DIFFLVLS absence explains difficulty mods = 0) render clearly.

## 2026-11-17 — fix colorless party sprites (CRE colors → IE_COLORS stat range)

Party NPCs rendered as gray/brown paperdolls. Root cause: GemRB stores the 7 body
color bytes in the **IE_COLORS stat range** (CREImporter.cpp:1042–1046 reads them
into BaseStats[IE_COLORS+i]; Actor.cpp:7068 setColors slices that range), but the
engine's importCreature never copied parsed.colors into those stats, and the host
read a non-existent `actor.colors` field. Fix: importCreature now sets
base[IE_COLORS+i] = parsed.colors[i] (preserving IE_COLORCOUNT which shares the hair
slot, per upstream); the host reads BaseStats.slice(IE_COLORS, IE_COLORS+7) for the
paperdoll palette. Verified: IMOEN colors [25,61,45,13,23,22,0]; browser screenshot
shows Imoen/Minsc/Jaheira/fighter in their proper colors. (SetupColor/randcolr.2da
random-color remap remains a refinement for creatures storing random-color indices.)
Also moved the host `j` JSON-log helper to module scope (prefetchActorFrames used it
outside boot() → "j is not defined" boot failure).
