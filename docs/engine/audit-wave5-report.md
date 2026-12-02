# Audit wave 5 report — CRE/save-load/worldmap/audio + missing-parts sweeps (2026-11-30)

Eight parallel subagent audits against the GemRB oracle (`_blobs_/gemrb-master/gemrb/`),
**Total findings across the 8 audits: ~52.**
run after wave 4. Raw per-audit reports: `grb-tmp/audit-{cre,saveload,worldmap,audio2,missing-map,missing-scriptable,missing-vvc-links,missing-guiscripts}.md` (gitignored).
Written BEFORE fixes per AGENTS.md rule 21. Fixed-in-round status is marked per finding.

## audit-cre.md

# CRE audit — CREImporter.js vs GemRB oracle (truthfulness-sweep)

Date: 2026-12 (session 4d274b98). Branch `truthfulness-sweep`.
Scope: `packages/engine/src/plugins/CREImporter/CREImporter.js` (1343 lines) vs
`_blobs_/gemrb-master/gemrb/plugins/CREImporter/CREImporter.cpp` (2793 lines) +
`CREImporter.h`, plus the CRE-facing Actor load path
(`core/Scriptable/Actor.js`) vs `core/Scriptable/Actor.cpp/.h`, and the stream/
spellbook/inventory seams the importer calls (`core/Streams/*`, `core/Spellbook.js`,
`core/Inventory.js`, `core/Interface.js:readItem`, `plugins/EFFImporter/EFFImporter.js`
sizes/decode only).

Method: function-by-function read of both sides; every field offset/type re-derived
from the C++ read order (GetActor :813–932, GetActorBG :1286–1399, ReadInventory
:1088–1145, ReadSpellbook :1147–1207, GetSpellMemorization :739–759, SetupColor
:761–800, ReadDialog :802–810, ReadChrHeader :619–700, SeekCreHeader :702–709,
Import :438–476; writers: GetStoredFileSize :1817–1939, PutInventory :1941–2009,
PutHeader :2011–2279, PutActorBG :2297–2312, PutKnownSpells :2433–2451,
PutSpellPages :2453–2483, PutMemorizedSpells :2485–2501, PutEffects :2503–2539,
PutVariables :2541–2583, PutActor :2625–2786, WriteChrHeader :503–617).
C++ semantics re-checked: `ieDword` reads wrap via `>>> 0` (DataStream.js readDword),
`ieWord & 0xffff`, `ieWordSigned`/`ieByteSigned` sign-extend at source width
(`(v<<16)>>16`, `(v<<24)>>24`), `Math.trunc` for C++ integer division, `strnicmp`
case-insensitive `ResRef`/`ieVariable` compares (ie_types.h:103–104) matched by
`toUpperCase()===` / `resRefEquals`, `ReadResRef` = `ReadRTrimString(8)` with NUL-cut

- rtrim of `"\n\t\r "` and **no case change** (DataStream.h:36, String.h:89–98) matched
  by `decodeFixed`.

Note on the task's "Actor.cpp SetCreature / Actor::Actor CRE ctor": no such symbols
exist in this oracle revision (`grep SetCreature` → only GameScript::SetCreatureAreaFlag).
The CRE→Actor mapping lives entirely in `CREImporter::GetActor`/`GetActorBG`, which is
what `importCreature` ports; `Actor::Actor()` (Actor.cpp:261) + `InitStatsOnLoad`
(Actor.cpp:6177, ported as `Actor.initStatsOnLoad`, Actor.js:7316, separately verified r1332)
are the only Actor.cpp pieces on the load path.

(verified-clean / disproven-suspect lists live in the raw report)

- **Header/field byte order & widths, parseCre** (CREImporter.js:995–1160) vs
  GetActor :813–885 + GetActorBG :1286–1399: offsets 0x08 strrefs … 0x2d4 fixed block
  all match one-to-one (long/short strref dword, flags/xpValue/xp/gold/state dwords,
  hp word-signed + `STATE_DEAD` when `hp<=0 && (ieDwordSigned)xpValue<0` :840–845,
  maxHp word, animId dword, 7 color bytes, TotSCEFF byte, 2 portraits, reputation/
  hideInShadows bytes, 0x46 discarded + 0x48→`AC.SetNatural` signed :1291–1295,
  4 AC mod words signed, THAC0 byte-signed → `ToHit.SetBase` raw :1299–1300,
  APR byte-signed ×2, >10 → −11, cast ieByte :1301–1305 (port :207–211, `&0xff` =
  C++ `(ieByte)` wrap), 5 saves + 11 resists byte-signed, 9 skills unsigned + luck
  signed, **21 proficiency bytes** where the 21st lands on `IE_UNDEADLEVEL`
  (ie_stats.js: IE_PROFICIENCYBASTARDSWORD=89, IE_UNDEADLEVEL=109=89+20 — verified),
  tracking byte, 32 reserved (0x84), 100 strrefs (Verbal enum count=100, Actor.h:382–436 +
  EnumIndex.h EnumArray zero-init = port `new Array(100).fill(0)`, Actor.js:1377),
  levels/sexByte/abilities/morale…, skip 0x243, KIT dword with word-swap
  `((x&0xffff)<<16)|((x&0xffff0000)>>16)` = port `swapKitWords` with `>>>16`,
  5 script resrefs, EA/GENERAL/RACE/CLASS/SPECIFIC/SEX, 5 special-case bytes,
  alignment, global/local id words (Actor.h:351–352 `ieWord`), 32-byte script name,
  11-dword section table, dialog resref at 0x2cc. All widths/signs verified.
- **Section reads** (parseCre :1165–1200): known 12 B (resref+word+word, GetKnownSpell
  :721–730), pages 16 B (level/number/number2/type/memoIndex/memoCount, GetSpellMemorization
  :739–759 — port sets `SlotCountWithBonus = SlotCount`, ignoring Number2, exactly like
  :755–756), memorized 12 B (resref+flags dword, :711–719), item slots 40 words
  (80 B, no count), items 20 B (resref + expired + 3 usages words + flags dword),
  effects stride 48/264 by TotSCEFF (CRE_EFFECT_V1_SIZE/V2_SIZE, EFFImporter.js:23–24;
  GetEffect :1222–1232). Sections seeked by stored offset, empty sections not read —
  port preserves that (layout sort + `size===0` skip) ✓.
- **importCreature mapping** (:143–410): abilities/identity → BaseStats, MC_FLAGS/
  XPVALUE/XP/GOLD/STATE_ID, HP/MAXHP/LEVEL/2/3/MORALE/MORALEBREAK/HATEDRACE/
  MORALERECOVERYTIME, creVersion, ignoredFields {IgnoredGender, saveGlobalID,
  savelocalID, origScriptName} (:191–197; Actor.h:351–362), ANIMATION_ID, colors
  `t |= t<<8; t |= t<<16` after SetupColor (:203–209 = :849–858), reputation,
  AC mods, THAC0, APR fold, saves/resists/skills/proficiencies/turnUndead/tracking
  stat tables (:210–250), StrRefs 0xffffffff↔−1 normalized (write path `>>>0`
  restores 0xffffffff, exportCreature :601–604), VISUALRANGE=28 (Scriptable.cpp:34)/
  DIALOGRANGE=15 (voodooconst.h:48), portraits EE 'S'-rewrite / non-EE "NONE" defaults
  (:293–302 = :872–885, case-insensitive NONE via strnicmp ✓), dialog NONE reset
  (:307 = :802–810 modulo CRE-05 below), scriptName/creScripts, ReadScript×5 into
  SCR slots {0,4,5,6,7} (Scriptable.h:33–40 ✓) with `InParty!=0` ai flag (:316–324 =
  :732–737, :1008–1012), saved effects appended via `fxqueue.addEffect` in file order
  (:334–341 = ReadEffects :1209–1220; EffectQueue.addEffect push_back = AddEffect
  EffectQueue.cpp:405–413; `getNextSavedEffect` filters `persistent()` = :2186–2196 ✓),
  inventory slot count 39 = 38+1 fist (:346 = :1089–1090), eqslot ieWordSigned +
  eqheader (:352–355 = :1104–1113; V2_2 `/=2` N/A), item index bounds `>= ItemsCount`
  with ERROR log (:364–371 = :1116–1122), `QuerySlot(i+1)` fist skip (:382 = :1127),
  eqslot==−1 → `SetEquipped(0, header)` + `EquipBestWeapon(EQUIP_MELEE)` i

## audit-saveload.md

# Save/Load round-trip audit — grb-js engine port vs GemRB oracle

Date: 2026-12 (truthfulness-sweep). Auditor: save/load audit session.
Scope: `packages/engine/src/plugins/GAMImporter/GAMImporter.js`, `plugins/SAVImporter/SAVImporter.js`, `core/SaveGameAREExtractor.js`, `core/SaveGame.js`, `core/SaveGameMgr.js`, `core/SaveGameIterator.js` (doSaveGame/canSave), `core/Interface.js` (writeGame/compressSave/writeWorldMap/swapoutArea/handleFlags), `core/Game.js` (save/load-relevant methods), `core/Streams/*` (read/write laws), `boot.js` save/load seams.
Oracle: `_blobs_/gemrb-master/gemrb/plugins/GAMImporter/GAMImporter.cpp`, `plugins/SAVImporter/SAVImporter.cpp`, `core/SaveGameAREExtractor.cpp`, `core/Game.cpp/.h`, `core/Interface.cpp`, `core/SaveGameIterator.cpp`, `core/Streams/DataStream.*`, `includes/ie_types.h`, `core/Strings/CString.h`.
Method: field-by-field read+write comparison, plus headless probes (`grb-tmp/audit-probe*.mjs`) and the existing unit/real-data suites (`gam.test.js`, `gam-write.test.js`, `sav.test.js`, `save-pipeline*.test.js`, `save-writing.test.js`, `batch30/31`, `r1518-gam-pst-maze.test.js`, `journal.test.js` — 58 pass / 1 skip; `save-pipeline-real.test.js` 7/7 with `GRB_TEST_EE=1 GRB_TEST_DATA=1` on BG2 demo + BG2:EE).

No repo files were modified.

---

(verified-clean / disproven-suspect lists live in the raw report)

### SL-1 — PST saves always fail to serialize (exportGame builds a BG2-sized quick-slot block)

- Severity: **medium** (PST not the primary target, but `putGame` explicitly admits PST, so the failure is reachable)
- Port: `packages/engine/src/plugins/GAMImporter/GAMImporter.js:274–275` (`exportGame` actorRecord hardcodes 3 quick-item slots/headers) → `writeActors`/`writeOpaque` at `:1043` expects `layout.nameOffset - 0x2a = 0x9e = 158` bytes for PST but receives 150 → throws.
- Oracle: `GAMImporter.cpp:425–433` (PST reads 5 item slots/headers), `:944–957` (`PutActor` writes all `MAX_QUICKITEMSLOT=5` for PST/GemRB).
- Verified by probe: serializing a PST record with the exact quickData shape `exportGame` produces throws `Invalid GAM block length 150, expected 158`.
- Divergence: any PST save through `putGame`/`writeGame` throws instead of writing; PST actor quick-item slots 4–5 are dropped.
- Suggested fix: pass the version into `exportGame` (services already carry it) and emit `itemSlots = version === PST ? 5 : 3` slots/headers in actorRecord; mirror in the no-quickData padding path (already parameterized via `layout.itemSlots`).

### SL-2 — Bestiary block (BESTIARY_SIZE=260, GetBeastsINI) not ported in GAMImporter

- Severity: **medium for PST, clean for BG2:EE** (BG2:EE ships no `beast.ini`, so oracle `GetBeastsINI()` is null and both sides skip the block)
- Port: `GAMImporter.js:775` (PST `familiarOffset` read but never consumed as bestiary), `:872–885` (non-PST reads one 400-byte familiar table, no beasts), `serializeGam` writes a full 400-byte familiar section for PST too. `core/Game.js:159` has `beasts[260]` and `Interface.js:687–692` has `GetBeastsINI`, but the GAM plugin never reads/writes them.
- Oracle: `GAMImporter.cpp:119` (PST FamiliarsOffset = bestiary), `:282–287` (load: `str->Read(newGame->beasts.data(), BESTIARY_SIZE)` when `GetBeastsINI() && FamiliarsOffset`), `:646–647` (size accounting), `:1161–1169` (`PutFamiliars`: PST writes exactly 260 bestiary bytes and returns; non-PST writes 9 resrefs + dword + 260 beasts + 64 fill). `Game.h:35` `BESTIARY_SIZE 260`.
- Divergence: (a) PST reserialize writes 400 bytes where oracle writes 260 → every following section offset shifts by 140; (b) `game.beasts` is never loaded or saved.
- Note: for non-PST games with beast.ini present, upstream itself is internally inconsistent (load reads beasts at F+72, write puts them at F+76 after the FamiliarsOffset2 dword, and GetStoredFileSize reserves 660 vs 400 written) — if ported, mirror one side deliberately and record the contest in `docs/engine/decisions.md`.
- Suggested fix: gate on `services.getBeastsIni?.()`; PST: read/write 260 bytes at FamiliarsOffset into `game.beasts`; non-PST: append beasts after the familiar dword (oracle write order) and size the section accordingly.

### SL-3 — `importSavedGame` clobbers `AnotherArea` unconditionally

- Severity: **low-medium** (wrong `Game.anotherArea` state after load)
- Port: `GAMImporter.js:242–248` — `game.anotherArea = currentArea` always runs (currentArea = viewed-PC area or STARTARE).
- Oracle: `GAMImporter.cpp:126–127` sets `AnotherArea = LastMasterArea` (non-PST; PST reads it twice from the file, `:119–120`), and `:171–175` overwrites `AnotherArea = CurrentArea` **only** when `version != PST && (ieWord)(actor->InParty-1) == NPCAreaViewed`.
- Divergence: BG2 with no matching NPCAreaViewed → port sets AnotherArea=STARTARE area, oracle keeps LastMasterArea; PST → port overwrites the file's AnotherArea with STARTARE, oracle keeps the file value.
- Suggested fix: in `importSavedGame`, set `anotherArea = currentArea` only when the viewed-PC override fired (i.e., `resolveSavedGameArea` found a party match) and never for PST.

### SL-4 — `putGame` refuses BG/IWD/IWD2/GemRB versions that oracle supports

- Severity: **low** (never triggers for the BG2:EE target; blocks saving non-BG2 games)
- Port: `GAMImporter.js:381–390` returns -1 unless version is BG2/TOB/PST; `serializeGam` also detects PST by the signature string `"GAMEV1.1"`, conflating IWD/BG with PST.
- Oracle: `GAMImporter.cpp:581–605` `GetStoredFileSize` switch covers IWD/BG/BG2/TOB/GemRB/IWD2/PST (only the `default:` returns -1), so `PutGame` writes all of them.
- Related: `exportGame` would also mis-size IWD statistics (built 124 bytes vs stride 0x180-0xe4=156 → `writeOpaque` throw).
- Suggested fix: either port the remaining header/actor layouts, or keep the gate but key PST detection on `gamVersion`/services rather than the signature string, and document the intentional refusal in a code comment.

### SL-5 — boot `writeGame` seam drops `conf

## audit-worldmap.md

# Audit: World map + travel vs GemRB oracle

- Date: 2026-12-… (session 4d274b98 handoff, branch truthfulness-sweep)
- Scope: `packages/engine/src/core/WorldMap.js`, `core/GUI/WorldMapControl.js`,
  `plugins/WMPImporter/WMPImporter.js`, `core/GameScript/TravelLinks.js`,
  `core/GameScript/ActionLinks.js` (travel actions), `core/Game.js` +
  `core/Map.js` + `core/GameScript/GSUtils.js` travel/worldmap methods (needed
  to close the call chain). Oracle: `_blobs_/gemrb-master/gemrb/core/WorldMap.cpp`,
  `core/GUI/WorldMapControl.cpp`, `plugins/WMPImporter/WMPImporter.cpp`,
  `core/GameScript/Actions.cpp`, `core/GameScript/GSUtils.cpp`, `core/Game.cpp`,
  `core/Map.cpp`, `plugins/GUIScript/GUIScript.cpp:2849–2929`, `core/Interface.cpp:1292–1306`,
  `core/EffectQueue.cpp:774–880,2277–2305`, `includes/ie_types.h:104`.
- Method: function-by-function diff. No repo files modified.

(verified-clean / disproven-suspect lists live in the raw report)

### D1 — low — `WorldMap.getEncounterLink` drops the FLEXIBLE_WMAP fallback for the walk start

- Port: `packages/engine/src/core/WorldMap.js:390` `getEncounterLink`:
  `let { index: i } = this.getAreaIndex(areaName);` — `getAreaIndex` (line 273) only matches
  AreaName/AreaResRef (the const-overload law). The guard then also calls
  `this.getArea(areaName)`, so a flexible-only match still logs "No such area" and
  returns `{link: null}` because `area_entries[n]` is undefined.
- Oracle: `WorldMap::GetEncounterLink` (WorldMap.cpp:361–366) is **non-const** and
  calls the non-const `GetArea(areaName, i)` (WorldMap.cpp:171–203), which includes
  the FLEXIBLE_WMAP rounded-name pass (`areaID > curID && areaID - curID < 100`).
- Impact: FLEXIBLE_WMAP games only (globals.h:90 comment "iwd"); a target area that
  matches only via rounding (e.g. ar4101 → ar4100) travels fine upstream but the port
  reports no-link/Distance -1. BG2:EE unaffected. Note `getDistance` is intentionally
  NOT affected: oracle `GetDistance` is const → const `GetArea` (no flexible), and the
  port's `getAreaIndex` matches that exactly.
- Fix: give `getEncounterLink` an index-returning variant of the full (flexible-aware)
  `getArea`; do not change `getAreaIndex` (GetDistance depends on its non-flexible law).

### D2 — low (theoretical, unsigned wrap) — `DistanceScale * 4` lacks the mod-2^32 wrap

- Port: `WorldMap.js:345` `calculateDistances`: `mydistance += al.DistanceScale * 4;`
  `readDword` returns `>>> 0` (unsigned, matching ieDword), but JS
  `*` does not wrap mod 2^32.
- Oracle: WorldMap.cpp:296–297 `unsigned int mydistance = (unsigned int) Distances[i]; mydistance += al.DistanceScale * 4;` — wraps mod 2^32.
- Same gap in `WorldMapControl.js:192,205` `getDestinationArea`:
  `dict.Distance = worldmap.getDistance(...) - Math.trunc((link.DistanceScale * 4) / 2);`
  vs oracle GUIScript.cpp:2905/2920 `wal->DistanceScale * 4 / 2` (unsigned wrap, then
  integer division).
- Impact: only for DistanceScale ≥ 2^30 (corrupt/absurd WMP data; real files are
  single/double digit). The stored/compare side is fine (`Distances[...] >>> 0`).
- Fix: `mydistance = (mydistance + al.DistanceScale * 4) >>> 0;` and
  `Math.trunc(((link.DistanceScale * 4) >>> 0) / 2)`.

(verified-clean / disproven-suspect lists live in the raw report)

- **WMPImporter.js parse/merge** — header `WMAPV1.0` + count + offset; map entry
  stride 184 with exact field order (ResRef, W, H, MapNumber, StrRef, unk1, unk2,
  areaCount, areaOffset, linkOffset, linkCount, icon ResRef, Flags, 124-byte
  endGarbage); area entry stride 240 (8+8+32+4+4+4+4+4+4+8+4×(idx,count)+128) with
  status applied **after** IconSeq (oracle comment WorldMap.cpp… WMPImporter.cpp:144–147);
  link stride 216 (4+32+4+4+5×8+4+128), 4 directions in enum order N,W,S,E
  (WorldMap.h:27–34), 5 encounter resrefs (WorldMap.h:93); absolute seeks from
  GEM_STREAM_START; two-file merge appends file2's maps after file1's, matching
  `GetWorldMapArray` (WMPImporter.cpp:64–85). `putWorldMap`/`putMap` write layout,
  184/240/216 strides, `WriteResRefUC` only for area/link resrefs (PutAreas/PutLinks)
  vs plain `WriteResRef` for map/icon/loadscreen — port matches per-field.
- **buildWorldMapArray** — field mapping 1:1; `WMPDirection.count` loop bounds.
- **WorldMap.js** — SetAreaStatus (clears MapIcon), GetCaption/GetTooltip caching,
  GetMapIcon frame law (accessible→0, visited→4, both→1, neither→2; cycle<5 →
  SingleFrame + frame 0; IconSeq == -1 → null; error log), GetAreaStatus KNOW_WORLD
  (only when !saving), SetAreaEntry/SetAreaLink bounds (port `throw` ≡ oracle
  `error()` fatal), InsertAreaLink global index shifting, GetArea 3-phase search
  (case-insensitive — oracle `ResRef = FixedSizeString<8, strnicmp>`,
  includes/ie_types.h:104 — matches port's toLowerCase compare; atoi(slice(2)) ≡
  `parseInt(…,10)` for these inputs), FindNearestEntry (slice(2,6) ≡ `sscanf %4d`;
  1000-boundary stop; padStart(4) ≡ `%04d`), CalculateDistances BFS (updateReachable
  - updateVisibility first; NONE → 0; invalid area → log + -1; `Distances`/`GotHereFrom`
    init -1; unsigned distance compare via `>>> 0`; seen_entry first-link-only; corrupt
    link-range log + break), WhoseLinkAmI, GetLink, GetEncounterLink path walk
    (reverse order, `EncounterChance > RAND(0,99)`, lastpath on no-encounter),
    SetEncounterArea (status SET V|A|Visited, IconSeq -1, midpoint `Math.trunc` ≡ C++
    int division, back-link lookup, half DistanceScale, 2 links/dir at idx,
    encounterArea = entries.length), ClearEncounterArea (unsigned sentinel guard ≡
    size_t -1; splice NORTH index/count), GetDistance, UpdateAreaVisibility,
    SetAreaStatus, UpdateReachableAreas (worlde.2da rows, reverse iteration, globals),
    WorldMapArray/FindAndSetCurrentMap.
- **WorldMapControl.js** — ctor (GetAreaAlias → AreaResRef, CalculateDistances NONE,
  ValueChange action with `getValue() & 0xff` ≡ `static_cast<uint8_t>`), WillDraw,
  DrawSelf (MapToScreen, VISIBLE filter, blit flag law: Flags==0 → AUTOMAP_INI ? NONE
  : C

## audit-audio2.md

# Audio subsystem parity audit (round: truthfulness-sweep, audit-audio2)

Scope: ACM decode (`packages/engine/src/plugins/ACMReader/ACMReader.js`, which folds
`decoder.js`/`unpacker.js`), `plugins/WAVReader/WAVReader.js`, `plugins/OGGReader`
(stub), `core/SoundMgr.js`, `core/Audio/*` (Playback, AudioBackend, BufferCache,
PlaybackConfig, AudioSettings, SpatialMonitor, Ambient, AmbientMgr, MusicLoop),
`core/MusicMgr.js`, and the `boot.js` AudioBackend contract seams
(playSound/occlusion/pitch/volume/loadSound/createStreamable).
Oracle: `_blobs_/gemrb-master/gemrb/plugins/ACMReader/{ACMReader,decoder,unpacker}.cpp`,
`plugins/WAVReader/WAVReader.cpp`, `plugins/OGGReader/OGGReader.cpp`,
`core/SoundMgr.{h,cpp}`, `core/Audio/*.cpp/.h`, `core/LRUCache.h`,
`plugins/SDLAudio/{SDLAudio,ChannelManager}.cpp/.h`, `core/MusicMgr.h`,
`core/Interface.cpp:957–980`, `includes/globals.h:158`.
Method: function-by-function on decode math (bit order, SPARSE/GROUPED tables,
block headers, inverse-subband history, int16 wraps) and the play/stop/queue law.
No repo files were modified.

Note on scope text: the oracle ACMReader contains **no IMA ADPCM** — Interplay ACM
here is subband-coded only (`unpacker.cpp`/`decoder.cpp`); there was nothing IMA to
compare. `core/Audio/Audio.js`/`SoundMgr play-queue` do not exist in this GemRB
revision; the equivalents are `core/Audio/Playback.{h,cpp}` + `AudioBackend.h` +
`plugins/SDLAudio`, audited below.

(verified-clean / disproven-suspect lists live in the raw report)

### A1 — boot.js `soundDurationMs` violates the integer-truncation length law (low)

- Port: `packages/engine/src/boot.js:2153` (ACM: `Math.round((sampleCount / channels / sampleRate) * 1000)`),
  `boot.js:2158–2170` (WAV: `Math.round((dataSize / byteRate) * 1000)`, `byteRate = rate*channels*(bits/8)`).
- Oracle: `core/SoundMgr.h:29–35` `GetLengthMs = ((samples / channels) * 1000) / sampleRate`
  with C++ integer truncation at each step; WAV `samples = data_hdr.length` (>>1 iff 16-bit)
  (`plugins/WAVReader/WAVReader.cpp:172–176`).
- Divergence: port rounds at the end and divides in a different order; e.g.
  samples=1000, ch=2, rate=22050 → oracle trunc 22 ms, port round 23 ms. This length
  feeds `PlaybackHandle.length` / `PlaySpeech` return (`Playback.cpp:177`) and thus
  DS_WAIT voice waits. (The engine's own `core/SoundMgr.js:41–44` `getLengthMs` is
  correct — `Math.floor(Math.floor(samples/channels)*1000/sampleRate)` — but boot's
  `loadSoundResource` (`boot.js:2653–2664`) bypasses it and uses `soundDurationMs`.)
  Also the WAV branch reads rate/channels/bits at hardcoded offsets 22/24/34 instead
  of walking chunks like `WAVReader.cpp:131–168` (the port's own `parseWavHeader`
  does walk chunks) — misreads WAVs whose fmt chunk is not at offset 12.
- Suggested fix: in `soundDurationMs` use
  `Math.trunc((Math.trunc(sampleCount / channels) * 1000) / sampleRate)` for ACM, and
  for WAV reuse `parseWavHeader` (samples = dataLength>>1 iff 16-bit) then the same
  trunc law.

### A2 — boot.js `loadSound` hardcodes `disposable: () => false`, inverting LRU eviction (low)

- Port: `packages/engine/src/boot.js:1622`.
- Oracle: `BufferCache.h:23–27` predicate = `entry.handle->Disposable()`;
  `core/LRUCache.h:143–158` evict() erases the front-most entry whose predicate is
  true, else the back; SDLAudio's `Disposable()` returns true while the chunk is
  playing on an assigned channel (`plugins/SDLAudio/SDLAudio.cpp:44–58`).
- Divergence: with the predicate permanently false, `AudioBufferCache.#evict`
  (`core/Audio/BufferCache.js:60–68`, itself a faithful port of LRUCache.h) always
  evicts the **back** (most-recently-inserted) entry instead of the LRU/free one.
  Correctness-safe (the host source holds its own bytes at enqueue), but cache policy
  diverges from upstream and can evict a buffer loaded moments ago.
- Suggested fix: track per-buffer play state (mirror
  `SDLSoundBufferHandle.assignedChannels` + `Mix_Playing`/`Mix_GetChunk`) and return it
  from `disposable()`.

### A3 — `stopLooping()` is a hard stop, not the 1 s fade-out (medium-low)

- Port: `packages/engine/src/boot.js:1687–1689` — `stopLooping() { this.stop(); }`.
- Oracle: `plugins/SDLAudio/SDLAudio.cpp:172–179` — `StopLooping` =
  `Mix_FadeOutChannel(channel, 1000)` (keeps playing, fading) and releases the
  channel only if `!reserved`.
- Divergence: looping sounds cut instantly instead of fading over 1000 ms; the
  reserved-source distinction is lost. Audible on `PlaybackHandle.stopLooping()`
  callers (e.g. looping weapon/ambient swings).
- Suggested fix: host-side gain ramp to 0 over 1000 ms then stop, and keep the
  `persistent` (reserved) flag semantics.

### A4 — SDLAudio spatial pan/distance law (`SetChannelPosition`) has no port counterpart (medium)

- Port: `boot.js:1631–1680` `createPlaybackSource` stores `position` but never
  computes pan/distance; `playSound` is called with `{volume, loop, name}` only
  (`boot.js:1649–1656`). The `pan` opt exists in the contract
  (`core/Resources/contracts.js:96`) but is never passed.
- Oracle: `plugins/SDLAudio/SDLAudio.cpp:24–37` — `angle = int16(AngleFromPoints(listener,pos)*180/π + 90)`
  (+180 if hardware has ≤2 channels), `distance = min(255*Distance(p1,p2)/muteDistance, 255)`,
  `Mix_SetPosition(channel, angle, distance)`; re-applied on `ConfigChannel`/`SetPosition`/
  listener moves (`:152–158`, `:396–405`).
- Divergence: stereo panning and distance attenuation are dropped; only occlusion
  muting (SpatialMonitor) remains. On the web host, Web Audio could map angle→
  StereoPannerNode and distance→gain.
- Suggested fix: port `SetChannelPosition` into the boot seam (angle/distance math
  above) and pass `pan`/distance gain through `playSound` opts.

### A5 — MaxChannels / reserved-channel allocation law not mirrored (low-medium)

- Port: `boot.js:1635–1697` — every `createPlaybackSource` yields a source; the
  `persistent` flag is stored but nothing limits or reserves channels; Web Audio
  sour

## audit-missing-map.md

# Audit: missing/unported functionality — core/Map.js + core/FogRenderer.js vs GemRB oracle

- Date: 2026-11-30T17:05:52Z (UTC)
- Repo: /Users/ruslan/_GitHub_/grb-js, branch `truthfulness-sweep`
- Port under audit: `packages/engine/src/core/Map.js` (3276 lines), `packages/engine/src/core/FogRenderer.js` (575 lines), `packages/engine/src/core/MapReverb.js`
- Oracle: `_blobs_/gemrb-master/gemrb/core/Map.cpp` (3517), `Map.h` (646), `FogRenderer.cpp` (429), `FogRenderer.h`, `MapReverb.cpp`, `PathFinder.h/.cpp`
- Method: enumerated every `Map::`/`FogRenderer::`/`Map::MapReverb::` definition in the oracle .cpp files plus all Map.h public/inline methods, then mechanically diffed against the JS port (camelCase def-or-call match). Every hit was then read against the oracle body. All `NOT-PORTED`/`TODO`/`FIXME`/stub markers in both files were individually verified.
- No repo files were modified.

## Verdict

**No high- or medium-severity gaps for the BG2:EE target.** All 138 `Map::` methods defined in Map.cpp have a JS counterpart in Map.js (mechanical diff: 0 missing); all Map.h public/inline accessors are present; FogRenderer.cpp contributes 14 methods + ctor, all present with body-level parity; `Map::MapReverb` (nested class) is fully ported in MapReverb.js. The three flagged markers in Map.js are all faithful: two are verbatim upstream TODOs, one is a feature-gated non-port (see M1). Remaining findings are low-severity (dev-only debug raster, PST/IWD-gated spawn.ini) plus informational observations.

(verified-clean / disproven-suspect lists live in the raw report)

| ID  | Severity                                                   | Port location                                                                                                          | Oracle cite                                                                                               | Missing behavior                                                                                                                                                                                                                                                                                                                                                                                                                                         | Port sketch                                                                                                                                                                                                                       |
| --- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | low (gated; zero for BG2:EE, real for future PST/IWD/IWD2) | Map.js:2808–2822 (`loadIniSpawn`)                                                                                      | Map.cpp:2809–2817; sole caller gated on `GFFlags::SPAWN_INI` at Game.cpp:894 (mirrored Game.js:1841–1843) | Parsing the area-specific `spawn.ini` into `map.INISpawn` is not ported; the method only calls an optional `services.loadIniSpawn` host seam and logs once (rule 12). `core/IniSpawn.js` exists but is not wired here.                                                                                                                                                                                                                                   | When SPAWN_INI games are targeted: `loadIniSpawn() { this.INISpawn ??= new IniSpawn(...); this.INISpawn.loadIni(areaResRef) }` — IniSpawn.js already has the INI parser shape (`checkSpawn` is called from drawMap, Map.js:2091). |
| M2  | low (developer-only)                                       | Map.js:1985–1998 (`drawDebugOverlay`), Map.js:2501–2513 (`drawWallPolygons`)                                           | Map.cpp:1464–1599, Map.cpp:1203–1235                                                                      | The debug raster bodies (searchmap/materialmap/heightmap/lightmap blits, wall-polygon debug draw, door/container/info-point debug outlines) are not in the engine; both delegate to host seams `services.drawDebugOverlay` / `services.drawWallPolygons` that are **not implemented anywhere** (boot.js / apps/game: no definition) — engine logs once per rule 12. Only reachable under `DEBUG_SHOW_*` flags (Map.h:229–245), never set in normal play. | Either implement via the video seam (`vd.drawRect`/`vd.drawPolygon`/`vd.blitSprite`, all host-backed in Video.js:549/404/485) or wire host seams; gate at the call site already matches Map.cpp:1155–1157 and :1178–1180.         |
| M3  | info (edge-case divergence, not a missing function)        | Map.js:1412–1426 (`changeMap`)                                                                                         | Map.cpp:3449–3468; AREImporter.cpp:1481                                                                   | Port sets `this.DayNight = dayOrNight` unconditionally and returns true even if the tileset seam fails; oracle sets `DayNight` inside AREImporter::ChangeMap on success and only in the night-fallback branch of Map::ChangeMap. Divergence only when the _day_ tileset/lightmap swap fails on an AT_EXTENDED_NIGHT area (seam = `changeMapTileset` → `changeMapTerrain`, boot.js:3763).                                                                 | Align by having the seam own the `DayNight` assignment (as AREImporter.cpp:1481 does) and only set it in the fallback branch, mirroring Map.cpp:3460–3463.                                                                        |
| M4  | info (equivalent in practice)                              | Map.js:2061/2297/2299 (`drawMap`, `oldGameTime`)                                                                       | Map.cpp:927 (`static ieDword oldGameTime`), :1130, :1175                                                  | Oracle's `oldGameTime` is a function-static shared across maps; the port keeps it per-map. Since exactly one map is drawn per frame, the sparkle-update gate (`gametime > oldGameTime`) behaves identically.                                                                                                                                                                                                                                             | None needed; noted so the difference is not re-audited.                                                                                                                                                                           |
| M5  | info (sanctioned skip + rule-12 nit)                       | Map.js:2896–2942 (`playAreaSong`), Map.js:~937–941 (InfoPoint enter sound), Map.js:1489–1493 (`updateFogSoundEffects`) | Map.cpp:2222–2281, :637–640, :3112–3114                                                                   | Audio is a skipped seam per the boot plan; `musicMgr?.`/`playSound?.`/`updateSoundEffects?.` no-op **silently** when the seam is absent (no rule-12 log line on these specific paths).                                                                                                                                                                                                                                                                   | Add a one-time rule-12 log when the audio seams are missing, or wire a no-op musicMgr in boot.js so the paths stay exercised.                                                                                                     |
| M6  | info (recorded deviation, already in decisions.md)         | Map.js:1159–1174 (`addActor`)                                                                                          | Map.cpp:1742–1753                                                                                         | Port calls `actor.setSpeed(false)` on init where upstream does not (speed derives in Actor::SetAnimationID, Actor.cpp:432); comment says it is the headless stand-in for animation-less actors.                                                                                                                                                                                                                                                          | Already recorded; no action.                                                                                                                                                                                                      |

(verified-clean / disproven-suspect lists live in the raw report)

- `Map.js:2719` `// TODO: handle WB_FOG …` in `getWeather` — **verbatim upstream TODO** (Map.cpp:3310); port body matches Map.cpp:3300–3313 exactly (rain → lightning|rain, snow, else WB_NORMAL). Verified complete.
- `Map.js:2366` `BlitFlags.STENCIL_DITHER; // TODO: make dithering configurable` in `setDrawingStencilForScriptable` — **verbatim upstream TODO** (Map.cpp:1368); the AlwaysDither / DitherSprites / selected / container flag ladder matches Map.cpp:1366–1391. Verified complete.
- `Map.js:2803` `NOT-PORTED-BUT-OK` `loadIniSpawn` — see M1; the gate (SPAWN_INI = "pst, iwd, iwd2") makes it unreachable on BG2:EE, so "BUT-OK" is correct for the current target.
- `Map.js:439` "upstream FIXME" on the spellcast type split — matches Map.cpp:3475–3479 FIXME; ver

## audit-missing-scriptable.md

# Audit: missing/unported functionality — Scriptable.js / Movable.js / Highlightable.js

Date: 2026-12 (branch `truthfulness-sweep`). Read-only audit; no repo files modified.

**Scope:** `packages/engine/src/core/Scriptable/{Scriptable.js, Movable.js, Highlightable.js}`
(remaining surface; traps/doors/containers/infopoints audited earlier), plus the directly
adjacent `OverHeadText.js` (overHead is a Scriptable member, `Scriptable.h:292`) and
`Selectable.js` (the class between Scriptable and Movable).

**Oracle:** `_blobs_/gemrb-master/gemrb/core/Scriptable/{Scriptable,Movable,Highlightable,OverHeadText,Selectable}.{h,cpp}`.

**Method:** enumerated every public/protected method declaration in the three oracle headers
and every `Class::method` definition in the three .cpp files (51 Scriptable + 27 Movable +
10 Highlightable definitions), mapped each to the port, then read both sides of the in-scope
focus areas (overHead text, dialog, script slots, visible/hidden, position, stance/animation
ID, personal space, movement regulators, DoStep remainder, path nodes, blocked checks) and
grepped the port for `NOT PORTED|TODO|FIXME|stub|unimplemented|silent no-op|not implemented|XXX|HACK`
— **zero stub markers exist in scope** (the only two matches are historical comments about
removed round-650/659 duplicate stubs, Scriptable.js:1867 and Movable.js:810).

---

(verified-clean / disproven-suspect lists live in the raw report)

| ID  | Severity                               | Port location                                                                     | Oracle cite                                                                                                                                                                             | What's missing                                                                                                                                                                                                                                                                                                 | Suggested port sketch                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | low                                    | `Scriptable.js:923–930` (`auraPolluted`)                                          | `Scriptable.cpp:1626–1642`, esp. `:1634–1637`                                                                                                                                           | When `IE_AURACLEANSING` clears the aura cooldown, upstream also emits the feedback message: `if (core->HasFeedback(FT_STATES)) displaymsg->DisplayConstantStringName(HCStrings::AuraCleansed, GUIColors::WHITE, this);`. The port clears `AuraCooldown` and returns false silently.                            | In the `IE_AURACLEANSING` branch add: `const { hasFeedback, displaymsg } = this.svc(); if (hasFeedback(FT.STATES)) displaymsg?.displayConstantStringName(HCStrings.AuraCleansed, GUIColors.WHITE, this);` — `FT` (DisplayMessage.js:40 `STATES: 8`), `HCStrings.AuraCleansed` (strrefs.js:168) and `GUIColors` are already imported in Scriptable.js; `hasFeedback`/`displaymsg` already exist as svc seams (Scriptable.js:344,352). Feedback-only; core boolean law already matches. |
| F2  | low (repo rule 12, not an oracle gap)  | `Movable.js:446–448` (`randomWalk`), `Movable.js:764–771` (`moveTo`)              | upstream has no guard — `Movable.cpp:855–928` dereferences `area` unconditionally; `:932–941` likewise                                                                                  | The port's null-area early returns / `area?.` optional chaining are silent (no log line), violating the "no silent failures" rule. Upstream would crash, so behavior parity is fine — only the missing log is at issue.                                                                                        | Add `Log(LogLevel.WARNING, "Movable", "RandomWalk/MoveTo: no current area for " + this.getScriptName())` on the null-area paths, matching the existing logged guards in `bumpBack` (Movable.js:727–737).                                                                                                                                                                                                                                                                              |
| F3  | info (accepted deviation, record only) | no direct port; removal path is `Map.js:375–388` (`deleteActor` → `actor.stop()`) | `Scriptable.cpp:60–66` (`~Scriptable`: `if (CurrentAction) ReleaseCurrentAction(); ClearActions(4);`)                                                                                   | JS has no destructor. `Map.deleteActor` calls `stop()` = `ClearActions(0)` instead of the destructor's `ClearActions(4)`; differences: skipFlags 4 skips `ResetAttackProjectile`, and `stop()` additionally runs `Interrupt()`. Immaterial — a deleted actor never ticks again and GC replaces the destructor. | None needed; recorded here so the destructor is not re-dug.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| F4  | info (not a gap)                       | absent from port — correct                                                        | `Scriptable.h:331` declares `void SetFloatingText(char*);` but **no definition exists anywhere in the gemrb tree** (grep over `_blobs_/gemrb-master/gemrb/` finds only the header line) | Dead upstream declaration; the port rightly omits it.                                                                                                                                                                                                                                                          | None.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| F5  | info (doc rot)                         | `Scriptable.js:12–17` header comment                                              | —                                                                                                                                                                                       | The comment says "The spell-cast pipeline (CanCast/SpellCast/CastSpell*End/CreateProjectile/wild surges) remains pending", but all of it is implemented (Scriptable.js:962–1820) and verified below.                                                                                                           | Refresh the comment on the next touch of the file; no behavior impact.                                                                                                                                                                                                                                                                                                                                                                                                                |

No high/medium severity gaps found. No stub markers exist in scope; every enumerated oracle
method has a ported counterpart, and the spot-checked bodies match the oracle branch-for-branch
(details in the verified list).

---

(verified-clean / disproven-suspect lists live in the raw report)

### Scriptable (oracle `Scriptable.cpp` 51 definitions + header inlines → `Scriptable.js`)

- Ctor/globalID/VOODOO_VISUAL_RANGE — Scriptable.cpp:36–57, :34 → Scriptable.js:275–334, 1868 (`globalActorCounter` starts 10000, overflow error, per-type InternalFlags init, ResetCastingState+ClearTriggers+oncreation trigger). ✔
- `GetLocal` :73–81 → `getLocal` :371 ✔ · `SetScriptName`/`GetScriptName` :83–93 → :377–382 ✔ ·
  `SetDialog` :95–100 → :385–390 (empty-resref guard) ✔ · `GetCurrentArea` :102–106 → :392 ✔ ·
  `SetMap` :108–115 → :397–403 (invalid-map error) ✔ · `SetScript` :120–138 → :405–429
  (running→dead vs dispose, NONE inert unless library mode, ai only at AI_SCRIPT_LEVEL,
  running slot survives until the Update sweep) ✔ · `SetSpellResRef` :140–143 → :431 ✔ ·
  `DrawingRegion` :145–148 → :435 ✔ · `ImmediateEvent` :150–153 → :439 ✔ · `IsPC` :155–159 → :444 ✔
- `Update` :161–185 → :450–467 (Ticks/AdjustedTicks/AuraCooldown/UnselectableTimer block incl.
  SetCircleSize+SelectActor+EF_PORTRAIT, then TickScripting, ProcessActions, InterruptCasting=false) ✔
- `TickScripting` :187–274 → :484–530 incl. the stagger `Ticks%16 != globalID%16`, REALLYDIED gate,
  FORCEUPDATE, 4-corner explored check, off-screen neutral-AI gate, charmed throttling,
  TriggerCountdown=5/--, ExecuteScript(MAX_SCRIPTS) ✔
- `ExecuteScript` :276–36

## audit-missing-vvc-links.md

# Audit: missing/unported VVC/VEF visual effects + projectile visuals + GameScript link remainder

- Date: 2026-11-30 (UTC)
- Branch: `truthfulness-sweep`
- Method: enumerate oracle classes/functions in scope, diff against port per method, census the link tables by name, grep port for NOT-PORTED/TODO/stub markers, spot-check behavior at line level.
- Oracle: `_blobs_/gemrb-master/gemrb/…`

## Oracle shape note (important for scoping)

This GemRB checkout has **no `plugins/VVCImporter/` or `plugins/VEFImporter/`** and **no `core/Video/SpriteCover*`** (find returns nothing). In this version:

- VVC files are parsed by the **core** class `ScriptedAnimation` (`core/ScriptedAnimation.cpp:192` ctor from `DataStream`); `IE_VVC_CLASS_ID` is only registered in `core/ResourceManager.cpp:56`.
- VEF files are parsed by `core/VEFObject.cpp:229 LoadVEF`; 2DA compositions by `Load2DA` (:178).
- So the correct port homes are `packages/engine/src/core/ScriptedAnimation.js` and `core/VEFObject.js` — both exist. No missing importer plugins.

(verified-clean / disproven-suspect lists live in the raw report)

**No verified missing functionality in scope.** Every oracle method in the scoped classes has a port counterpart, and every link-table name (426 triggers / 629 actions / 139 objects / 14 IDS) resolves in the port. The only "stub" handlers are upstream's own stubs, ported verbatim with oracle cites (listed below as info, not gaps).

### Info-level observations (not port gaps)

| ID  | Severity | Port location                                                                                                                     | Oracle cite                                                      | Observation                                                                                                                                                                                                                                                                                                          |
| --- | -------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I-1 | info     | `packages/engine/src/core/GameScript/ActionLinks.js:809,811,814,816,5403,6775,6915,6923,7490–7492,7542–7544`, `ScriptLinks.js:41` | `Actions.cpp:7884–7890,7947–7952` (unbound), `:866–870`, `:1957` | 14 actions bound to `() => {}` — all are upstream-unbound or upstream-TODO (SetCutSceneBreakable/MoveToCampaign log "not implemented yet" exactly like upstream). Documented in comments.                                                                                                                            |
| I-2 | info     | `StatTriggerLinks.js:2884–2916`                                                                                                   | `Triggers.cpp:4620–4624,4648–4652,4730–4734,4740–4763`           | `assign`/`eval` return 0, `cutscenebroken`/`weaponeffectivevs`/`weaponcandamage` log+fail — verbatim upstream EE TODOs.                                                                                                                                                                                              |
| I-3 | info     | `ScriptLinks.js:69,71`                                                                                                            | `GameScript.cpp:150,418`                                         | `false`/`said` → `False` (always 0) — matches upstream table.                                                                                                                                                                                                                                                        |
| I-4 | low      | `core/Projectile.js:1279`                                                                                                         | `Projectile.cpp` DoStep                                          | `slowDownFactor = 2` marked "empirical, upstream TODO kept" — kept verbatim per rule 11.                                                                                                                                                                                                                             |
| I-5 | low      | `core/Projectile.js:1387`                                                                                                         | —                                                                | upstream dereferences a missing palette; JS logs instead of crashing (JS-safety deviation, marked `TODO(unverified)`).                                                                                                                                                                                               |
| I-6 | low      | `core/GameScript/ScriptTables.js`                                                                                                 | `GameScript.cpp:1328–1331` (`printFunction`)                     | debug-only warning formatter not ported; collision/synonym _logging_ is ported (`ScriptTables.js:107–158`), only the pretty `printFunction` string building is absent. No runtime behavior difference.                                                                                                               |
| I-7 | info     | `core/GameScript/GameScript.js:124,174`                                                                                           | `GameScript.cpp:2319,2360,2384,2399`                             | `TODO(unverified)`: Canary::AssertCanary and Action::dump refcount have no JS analogue (GC) — debug-only.                                                                                                                                                                                                            |
| I-8 | info     | `core/GameScript/ScriptTables.js:5` header says "Readiness: 91% (partial)"                                                        | —                                                                | stale metadata: the file implements all of `InitializeIEScript` (`GameScript.cpp:1736–1801`) incl. `InitializeObjectIDS`/`InitializeDialogObjectIDS` (via `readObjectLayouts`, `ScriptTables.js:215–268`), overrides (`applyOverrides`), flags (`applyFlags`), saved triggers. Only I-6's debug formatter is absent. |

(verified-clean / disproven-suspect lists live in the raw report)

### VVC runtime — `core/ScriptedAnimation.js` (702 lines) vs `core/ScriptedAnimation.cpp/.h` (746/180)

All 27 oracle methods present and spot-checked line-level:
`prepareAnimation` (:182 ↔ cpp:54), `loadAnimationFactory` (:204 ↔ :83), `loadVVC` (:414 ↔ ctor :192–308 — signature, field order, seq1/2/3 fixup, sound fill, BAM load, TranslucentShadows all match), `setPhase`/`setSound`/`playOnce`/`getCurrentFrame`/`getSequenceDuration`/`setDelay`/`setDefaultDuration`/`setOrientation` (:295–348 ↔ :314–433), `updatePhase` (:497 ↔ :435–517 incl. the `goto retry` loop, LIGHTSPOT light creation, Duration, FREEZE fade), `incrementPhase`/`updateDrawingState` (:563–579 ↔ :553–586), `draw` (:581 ↔ :588–650 — twin, Transparency blit flags, ShaderTint, HEIGHT/NOCOVER, MIRRORX/Y, light), `drawingRegion` (:350 ↔ :651–671), `setPos`/`setEffectOwned`/`setBlend`/`setFade`/`detachTwin` (:379–412 ↔ :673–739), `stopSound`/`updateSound` (:628–655 ↔ :518–551), `getPaletteCopy`/`setFullPalette`(×2)/`setPalette`/`alterPalette` (:657–700 ↔ :349–383,704–731). No NOT-PORTED/TODO markers.

- `core/GameData.js:1546 getScriptedAnimation` ↔ `GameData.cpp:239–257` (VVC else BAM factory w/ doublehint); `GameData.js:1601 getVEFObject` ↔ `GameData.cpp:259–280` (VEF → 2DA → VVC/BAM). Both wired in `boot.js:2251–2253`.

### VEF runtime — `core/VEFObject.js` (269) vs `core/VEFObject.cpp/.h` (290/81)

All 14 methods: `init`, `addEntry`, `createCell`, `createObject`, `createObjectFromEntry`, `updateDrawingState` (:153 ↔ :122–158, incl. `ended → return true` semantics), `draw` (:183 ↔ :160–177), `load2DA` (:199 ↔ :178–202, same column map 0/1 offset, 2 res, 3 delay, 4 duration), `readEntry` (:217 ↔ :204–227), `loadVEF` (:230 ↔ :229–261), `getSingleObjectUptr`/`getSingleObject` (:250–268 ↔ :263–282). `VEFTypes` enum ↔ `VEFObject.h:23`. No markers.

### Scriptable/Actor/Map VVC integration

- `core/Scriptable/Actor.js`: `overrideVVC`, `addVVCell` (:4775 ↔ Actor.cpp:9280), `removeVVCells` (:8725 ↔ :9257), `hasVVCCell`/`getVVCCells`/`findOverlay` (:6972–5978 ↔ :9241–9278), `vvcSort` (:183 ↔ :9246), `updateVvcCells` (:10016 ↔ :8568–8596), VVC draw pass in actor draw (:5847–5856 ↔ :8712–8723), effect-owned deactivation (:3507 ↔ :2743). Unit-tested (r1550-actor-vvc-cluster).
- `core/Map.js`: `addVVCell` (:1869 ↔ Map.cpp:2525), `hasVVCCel

## audit-missing-guiscripts.md

# Audit: missing/unported functionality in GUIScripts port vs GemRB oracle

- Repo: grb-js, branch `truthfulness-sweep` (read-only audit; no repo files modified)
- Scope: `packages/engine/src/GUIScripts/*.js` (except GUISTORE, audited separately) + `packages/engine/src/core/GUI/GUIScriptInterface.js` (+ `plugins/GUIScript/GUIScript.js` seam usage)
- Oracle: `_blobs_/gemrb-master/gemrb/GUIScripts/*.py` (shared) and `GUIScripts/bg2/*.py` (bg2ee shares bg2's pack in GemRB master), `plugins/GUIScript/GUIScript.cpp`, `core/GUI/GUIScriptInterface.{h,cpp}`
- Method: per-module Python `def` list diffed against JS identifiers (case-insensitive), then every hit manually verified by reading both sides; stub scan for empty/log-only JS function bodies; numeric-law spot checks (XP thresholds, memorizable counts, stack amounts, slot rules, ability bonuses).
- Note: the JS port intentionally renames/folds Python functions into closures (e.g. `OpenKitInfoWindow` closures in GUIREC.js:118, `BackPress/NextPress` closures in GUICG6.js:84-103). "Absent by name" entries below were all manually checked — folded/covered ones are listed under Verified-complete, not as gaps.

(verified-clean / disproven-suspect lists live in the raw report)

| ID  | Severity | Port location                                                                                                                                         | Oracle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | What's missing                                                                                                                                                                                                                                                      | Suggested port                                                                                                                                                                                                                                                               |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | HIGH     | `packages/engine/src/GUIScripts/GUIMG.js:10-12,113-115` (header admits "Pending, not stubbed")                                                        | `GUIScripts/GUIMG.py:420-839` (LoadCondition, OpenSequencerWindow, UpdateSpellList, BuildSpellList, ContTypePressed, ContingencyOk/Cancel/HelpSpell, DeleteSpell1-3, ContingencyHelpCondition/Target, LoadExclusions, LevelIncrease/Decrease, OpenContingenciesWindow) + EE contingencies button `GUIMG.py:61-78`                                                                                                                                                                                    | The entire BG2:EE spell-sequencer / contingency / spell-list-exclusion half of the mage book, and the EE contingencies button (reads `CountEffects("CastSpellOnCondition" + "Sequencer:Store")`, GUIMG.py:61-78). Core BG2:EE mage feature absent.                  | Port GUIMG.py:420-839 into GUIMG.js (sequencer windows GUIREC/GUIMG winpack ids per py), wire button per :61-78 via `countEffects`.                                                                                                                                          |
| G2  | HIGH     | `packages/engine/src/GUIScripts/ActionsWindow.js:185-244` (handlers map), `:951-1006` (refresh rows)                                                  | `ActionsWindow.py:299-360` + `:1641` (SetupWeaponSets, SelectWeaponSet, SelectWeaponSetAbility, SetOffHandButton; row UAW_WEAPONSETS at :537-538, entered from ActionQWeaponRightPressed :569-589); `ActionsWindow.py:360-382` (SetupSkillSelection, SetupButtonChoices, SaveActionButton; row UAW_CONFIGUREBAR :539-540)                                                                                                                                                                            | BG2's 4 weapon-set buttons (with offhand + launcher-slot right-press) and the action-bar customization row ("SettingButtons", `SetupQuickSlot` persistence) are not implemented; JS refresh only handles STANDARD/SPELLS/INNATES/QSPELLS/QWEAPONS/QITEMS/EQUIPMENT. | Port SetupWeaponSets/SelectWeaponSet(Ability)/SetOffHandButton and SetupSkillSelection/SetupButtonChoices/SaveActionButton + the UAW_WEAPONSETS/UAW_CONFIGUREBAR rows in `refresh()`.                                                                                        |
| G3  | HIGH     | `packages/engine/src/GUIScripts/LUSpellSelection.js:275-292` (done handler learns spells only; no "memoriz" anywhere in file)                         | `LUSpellSelection.py:386-420` (MemorizePress + MemoBook), `:246-260` (SpellsDonePress memorizes via `GemRB.MemorizeSpell` when MemoBook nonzero), chargen memo fallback :289-296                                                                                                                                                                                                                                                                                                                     | Level-up/chargen spell memorization: the memo-toggle button and the `MemorizeSpell` loop on Done are missing — spells get learned but never memorized through this window.                                                                                          | Port MemorizePress/MemoBook and the memorize loop in the done handler (LUSpellSelection.py:246-305). HasSpecialistSpell (:637-663) is already folded into `canPickSchool` (LUSpellSelection.js:166-175); ExtraSpellButtons (:683-691) folded into `BUTTON_COUNT = 25` (:29). |
| G4  | MEDIUM   | `ActionsWindow.js:185-244`                                                                                                                            | `ActionsWindow.py:726-747` (ActionMelee/RangePressed, ActionShapeChangePressed), `:748-782` (SelectBardSong, ActionBardSongRight/Pressed), `:811-1252` (right-press variants for Search/Stealth/Turn/Taming/Wilderness/UseItem/Cast/Thieving, QSpec/QSong right-press), `:1035-1177` (TypeSpell/SpellShift/SpellRightPressed), `:1216-1227` (ActionClear/Restore, EmptiedButtonRightPress), `:911` (StartBarConfiguration), `:677` (SetActionIconWorkaround), rows ALLMAGE/BOOK/2DASPELLS `:503-535` | Right-click sub-behaviors of the standard bar (bard-song picker, melee/range toggle, shape change, clear/restore customized bar, spell-type shift rows). Left-press equivalents mostly exist (BardSongPressed:238, SearchPressed:241, TurnPressed:207…).            | Port the right-press handlers and the remaining UAW rows; several are thin wrappers over existing `modal()/target()/setActionLevel()`.                                                                                                                                       |
| G5  | MEDIUM   | `packages/engine/src/GUIScripts/PaperDoll.js:99-178` (`openPaperDollWindow` only `setPlt`s the doll), `:247-254` (`updatePaperDoll` = animation only) | `PaperDoll.py:338-~400` (SetupEquipment: WP<size><anim>INV/OIN PLT overlays for weapon/shield/helmet), called from `bg2/GUIINV.py:158` (guarded by pdolls SIZE + anim_id 0x8000/0x9000/0x6404)                                                                                                                                                                                                                                                                                                       | Paperdoll equipment overlays (weapon/shield/helmet drawn on the doll) never ported; `Window_SetupEquipmentIcons` exists only as the action-bar row (ActionsWindow.js:875-877).                                                                                      | Port PaperDoll.SetupEquipment and call it from GUIINV refresh (bg2/GUIINV.py:158) using `setPlt` with the WP*INV/OIN resrefs.                                                                                                                                                |
| G6  | MEDIUM   | `packages/engine/src/GUIScripts/DualClass.js` (no match for dump/unusable)                                                                            | `DualClass.py:126-150` (DumpUnusableItems), called at `:238` on dual-class completion                                                                                                                                                                                                                                                                                                                                                                                                                | When dual-classing, items the new class can't use (`CanUseItemType` per slot type) should be drag-moved to free inventory slots / ground. Not ported — items stay equipped-usable-incorrectly.                                                                      | Port DumpUnusableItems into DualClass.js's done path via `getSlots`/`getSlotType`/`canUseItemType`/`dragItem`/`dropDraggedItem(pc,-3)` → ground fallback.                                                                                                                    |
| G7  | MEDIUM   | `packages/engine/src/GUIScripts/Inv                                                                                                                   |
