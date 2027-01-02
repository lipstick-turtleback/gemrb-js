# Savegame structure (GAM / SAV / WMP) and save/load flow

[Executable tests](../../test/persistence/save-files.test.js) · [GAM header fixture](../../test/persistence/save-files.gam.test.js) · [Global record fixture](../../test/persistence/save-files.variables.test.js) · [Slot-name fixture](../../test/persistence/save-files.slots.test.js)

This page owns the **file formats and the slot machinery**; _when_ a save is allowed, what a
slot is to a player and which state survives a reload are
[`campaign-state.md`](campaign-state.md)'s (rule 25).

Ground truth: `core/SaveGameIterator.cpp` (`DoSaveGame` :387),
`core/Interface.cpp` (`CompressSave` :3893), `plugins/SAVImporter/SAVImporter.cpp`,
`plugins/GAMImporter/GAMImporter.{h,cpp}` — all read verbatim this round.

See [variable records](../scripting/variables.md#crossing-a-save-boundary) for game, area and actor state.

## The load guard is per Interface, not per process (r2114)

`Interface::LoadGame` publishes the new game only to the Interface that ran it
(`Interface.cpp:2612–2614`), so "the session closed mid-load" is a fact about _that_ Interface.
The port tested the **process-wide** `core->GetGame()` holder (`Interface.js` `gameHolder`, one per
process because upstream is one Interface per process), so a second engine booted in the same page
made the first engine's in-flight load throw `Cannot finish loading a save from a closed game
session` (`SAVELOAD24-F3`). A boot closure is one Interface: it now carries its own `interfaceClosed`
flag, refuses on that alone, and exposes a `close()` seam the host calls when it replaces the
engine. The host then re-booted the whole engine on every "Open", which is
the shape that made the process-wide comparison wrong in the first place.

Round 24 measured the round trip itself and found it **clean**: 289 assertions, and a second load
in one engine is identical to the first and to a fresh process' first load (28/28 and 29/29 fields;
exactly `partySize` joins and zero `leaveParty`/`delPC`/`delNPC` per load; 43/43 module-level
values). The owner's "second load breaks and Imoen leaves the party" is therefore **not** a
save/load mechanism in the engine — the honest candidate left is the host boot path above, which
is what `close()` addresses. [Audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round24-saveload-spellbook-travel-morale-2026-12-16.md) ·
[Pins](../../../engine/test/r2114-round24-pins.test.js)

## 1. What a save slot is (BG2)

Every slot path hangs from `PathJoin(config.SavePath, SaveDir())`, where `SaveDir()` is the
game's `SaveDir` token, `save` by default (`core/SaveGameIterator.cpp:175–178,267`); the same
join sits at each of the five sites that touch a slot (`:323,345,553,674`). A written slot
directory is `{index:09d}-{slotname}`, the slotname read from column 0 of the `SAVEGAME` row
`index` (`:345,573–590`), while the reader accepts any `%d - %[^\n\\/]` name (§7), so a
folder the game itself wrote without padding still lists. The port makes the root a single
seam, the `services.savePath` key (`packages/engine/src/core/SaveGameIterator.js:208–247`), so
the rescan, the prune and the writer cannot drift; a bag without that key falls back to the
host root and says so once (rule 12). Pinned by
`packages/engine/test/wave19-s2-save-path.test.js:83,108,133,161` and, for the directory name
below, by [the slot-name fixture](../../test/persistence/save-files.slots.test.js).

`data/save/000000000-Auto-Save/` (BG2:EE slot 0 — `savegame.2da` row 0 is `Auto-Save`):

```
SLOT1.GAM      # Game state: party, NPCs, globals, journal, flags
SLOT1.SAV      # archive: swapped-out area .ARE + store .STO blobs
SLOT1.WMP      # worldmap state (EE games write it inside the SAV)
SLOT1OPT?      # per-slot options (skip)
PORTRT0..5.BMP # party portraits (BMPWriter, true size)
SLOT1.BMP      # area preview (scaled viewport screenshot)
```

Slot metadata (`SaveGame` wrapper: Name/Prefix/Date/SlotName/SaveID) is
derived from the GAM + directory name. The live game never reads these
files except at load / slot listing.

## 2. Save flow (`DoSaveGame`, SaveGameIterator.cpp:387, verbatim)

```
1. for each loaded map (top of stack first):
       core->SwapoutArea(map)      # Map → ARE (full ARE re-serialize:
                                   # actors updated from live Actor state
                                   # incl. embedded CRE via PutActor,
                                   # explored bitmap, container/door/IP
                                   # runtime state) → written to cache dir
2. gamedata->SaveAllStores()        # mutated stores (bought stock) → .STO cache
3. core->WriteWorldMap(wmpPath)     # WorldMap object → .WMP
4. core->CompressSave(path)         # cache .ARE/.STO → slot .SAV (zlib for
                                    # fresh files; .TOT/.TOH last because
                                    # ARE export can update them)
5. core->WriteGame(path)            # Game object → .GAM
6. portraits + preview BMPs via ImageWriter
```

`WriteWorldMap` reads the Interface's current world map and map names
(`Interface.cpp:3845–3882`). A successful `UpdateWorldMap` replaces that
same map before the next save (`:2629–2655`).

Load restores the GAM clock, rosters, journal and globals, then runs
`ResolveItemExpiry` on the GAM inventories. `ChangeMap` loads the saved ARE
and reads its local inventories against the clock at area entry
(`GAMImporter.cpp:198–200`, `Interface.cpp:3234–3239`).

## 3. SAV V1.0 archive

```
"SAV V1.0"(8)
entries until EOF:
  dword fnlen                 # name length incl. NUL
  char[fnlen] name            # e.g. "ar0601.are" (load lowercases)
  dword declen                # decompressed length
  dword complen               # stored length
  byte[complen] data          # zlib stream, even when complen == declen
```

GemRB compresses every fresh file with zlib and copies retained compressed
records from the previous save (`Interface.cpp:3902–3935`,
`plugins/SAVImporter/SAVImporter.cpp:83–122`, `ZLibManager.cpp:76–89`). Both the eager cache
path and the lazy ARE extractor pass their records through the zlib
decoder (`SAVImporter.cpp:44–55`, `SaveGameAREExtractor.cpp:112–118`,
`FileCache.cpp:20–36`). Equal lengths are valid for a zlib stream.

`parseSav` indexes every payload lazily using views of the archive
bytes. The consumer requests the entries it needs by case-insensitive
filename. The codec checks the signature, record bounds, the terminating
NUL, and the inflated size. It rejects duplicate names and directory
paths so consumers can resolve each cache filename unambiguously.
`Interface` owns an empty `SaveGameAREExtractor` even before a save is loaded;
copying its retained areas succeeds without writing entries. Loading a save
replaces it with an extractor for that archive (`Interface.h:370`,
`Interface.cpp:2538`, `SaveGameAREExtractor.cpp:15–17,21–23`). Cache-file creation
resolves filename case, so extracting `ar0602.are` and later writing
`AR0602.are` update the same file (`FileCache.cpp:20–36`, `FileStream.cpp:91–113`).
`serializeSav` compresses entries in caller-supplied order through the
injected compression service. Choosing and ordering cache files belongs
to the save iterator.

### Save-local talk table

The archive can carry a classic `default.toh` plus `default.tot` or a
combined Enhanced Edition `default.toh`. `Interface::LoadGame` opens the
auxiliary strings after extracting the save and switching the game
(`core/Interface.cpp:2600–2616`). `openSaveAux` reads the two entries
through the SAV index and installs the table in the live `TLKImporter`.
Opening an archive without auxiliary strings or starting a new campaign
clears the previous table. Malformed replacements leave the current table
available. Saved-world loading stages the table alongside the GAM and WMP.

Classic TOH starts with `TLK `, stores the entry count at byte 12,
and has a 20-byte header followed by 28-byte entries. The first and last
dwords of an entry are its string reference and absolute TOT offset.
GemRB resolves the first matching entry. Each TOT segment is 524 bytes,
with its 512 text bytes starting at byte 8 and its next pointer at byte 520. The next pointer is an absolute TOT offset or `0xffffffff` at the end.
GemRB caps the final segment at 511 bytes so it has a NUL terminator.
The JS reader also bounds offset reads and rejects loops per string
(`plugins/TLKImporter/TlkOverride.h:19–33`, `TlkOverride.cpp:19–47,56–108,251–285`).

The classic TLK reader uses the auxiliary table for the six biography
slots (62016–62021), references at or above 450000, and reference zero when
it is treated as empty (`plugins/TLKImporter/TLKImporter.cpp:356–372`).
The combined format has version 2 at byte 4 and an entry-table offset at
byte 16. Its 8-byte entries contain a string reference and a string offset
relative to the entry table's start. Each string is NUL-terminated UTF-8
and may override a reference from the original game TLK.
(NearInfinity: `src/org/infinity/resource/to/TohResource.java:60–104,168–186`,
`StringEntry2.java:31–42`. IESDP: `file_formats/ie_formats/toh_v2.htm:34–92`.)

`CreateString` compares to the current text before updating the live table
(`plugins/GUIScript/GUIScript.cpp:5543–5552`, `core/Interface.cpp:1345–1353`).
An update keeps an existing reference or a requested biography slot. Other
requests allocate a custom reference starting at 450000 or one past the last
custom entry (`plugins/TLKImporter/TlkOverride.cpp:111–150,196–248`).
Classic updates encode in the game codepage and limit the payload to 65535
bytes. The codepage conversion yields an empty payload on an unrepresentable
character (`core/Strings/StringConversion.cpp:94–124,144–153`). The classic
writer records the previous and next segment offsets. The
first TOT dword is the head of the free list (`0xffffffff` when empty).
A full 512-byte final chunk is followed by a terminating segment so the
classic reader retains its final byte (`TlkOverride.cpp:56–81,153–203`).

`CompressSave` writes the updated table after the area payloads and uses it in
place of any copy in the running archive (`core/Interface.cpp:3893–3946`).
The port builds a compact snapshot of changed tables, preserving the encoded
bytes and classic metadata of readable entries. Untouched tables are carried
forward as archive payloads. A new EE table uses TOH V2 and an imported table
keeps its format. Starting or loading another campaign replaces the live table.

BG2's authored editor lives under Records → Customize → Biography
(`GUIScripts/GUIREC.py:59–61`, `GUIRECCommon.py:54–109,308–399`). Customize
enables the editor for exportable PCs. Clear selects reserved reference 62015
plus the one-based party slot, and Revert selects 33347. To replace the default
biography, choose Clear before entering the new text. Done creates the text for
a custom reference and writes the reference to the actor's CRE verbal slot
(`plugins/GUIScript/GUIScript.cpp:5571–5588`). The port uses the returned
reference when an imported biography requires allocation. Cancel and Escape
close the editor without writing the draft.

## 4. GAM format

Signatures (`GAMImporter.cpp:26-56`): `GAMEV0.0` GemRB native,
`GAMEV2.0` BG2-SOA, `GAMEV2.1` TOB, `GAMEV1.0` BG1, `GAMEV2.2` IWD2,
`GAMEV1.1` IWD/PST. There is no upgrade step between them: the reader only branches on the
signature (`GAMImporter.cpp:26–60`), and `PutHeader` re-derives the eight bytes from the live
`game->version` (`:765–774`), so a save keeps the version it was opened with. **PCSize**
(party record stride): BG family `0x160`,
PST `0x168`, IWD `0x180`, IWD2 `0x340`; GemRB-native uses the IWD2-style
extended quick-slot layout. That makes `GAMEV0.0` self-inconsistent: `Open` and
`GetStoredFileSize` keep PCSize `0x160` for it (`GAMImporter.cpp:29–31,585–599`)
while `GetActor` and `PutActor` take the extended branch (`:358,887,906`) and
its quick-item limb writes five pairs (`:938`), so a native save with two roster
entries has overlapping records. The port reads it the way `GetActor` does
(`GAMImporter.js` `actorLayout`) but **refuses to write it**: `writableGamVersion` logs an
ERROR and `GetStoredFileSize` answers -1, so `WriteGame` reports "game cannot be saved" instead
of producing a corrupt file (port deviation UE-RES-12, `decisions.md` 2026-12-14).

Classic BG2 header (`GAMImporter.cpp:84–179/765–850`, size `0xb4`):

```
0x00 signature[8]
0x08 GameTimeSeconds d
0x0c WhichFormation w, Formations[5] w
0x18 PartyGold d, NPCAreaViewed w, WeatherBits w
0x20 PCOffset d, PCCount d, party inventory offset/count (unused)
0x30 NPCOffset d, NPCCount d, GlobalOffset d, GlobalCount d
0x40 WorldMapArea r8, CurrentLink d, JournalCount d, JournalOffset d
0x54 Reputation d, LastMasterArea r8, ControlStatus d, Expansion d
0x68 FamiliarsOffset d, SavedLocOffset d, SavedLocCount d
0x74 RealTime d, PPLocOffset d, PPLocCount d
0x80 reserved[52]
```

The EE feature flag interprets the final 52 bytes as zoom percentage
(0x80), random encounter area (0x84), current world map (0x8c), current
campaign (0x94), familiar owner (0x9c), and a 20-byte encounter entrance
name (0xa0). The classic layout leaves those bytes opaque. Zero zoom is
preserved in the codec and becomes 100% when applied to the live game
(`GAMImporter.cpp:146–155,838–846`, NearInfinity:
`src/org/infinity/resource/gam/GamResource.java:358–365`).

`PutHeader` writes game time in whole seconds by dividing by the default
engine ticks per second. `LoadGame` multiplies it back into ticks.
`RealTime` is written directly. See [clock conversions and installation measurements](../runtime/clocks.md#save-and-load). `WorldMapArea` identifies the world map
icon. If no non-PST party record matches `NPCAreaViewed`, the importer
falls back to `STARTARE`: row 0 normally, or `PlayMode * 3` when the table
has exactly nine rows (`GAMImporter.cpp:158–170`). A matching party record
then overrides that fallback and supplies both current and another area
(`GAMImporter.cpp:176–182`).
`ControlStatus` starts at 0x60 and `Expansion` starts at 0x64
(`GAMImporter.cpp:128–135`). The demo's `BALDUR.GAM` has values
0 and 3 respectively.

**Party record (PC/NPC, stride PCSize)** — fields verified:

```
selected w, partyOrder w,
offsetToCRE d, creSize d,          # SliceStream(absolute offset, size) →
creResRef r8                       #   a full standalone CRE blob
orientation d, areaResRef r8, pos Point(4), viewPos Point(4),
modalState w (Actor.h:50),
happiness w, interactCounters 24×dword,
BG2 layout: quick weapons 4+4 w, headers, quickSpells 3×r8,
            quickItems 3+3 w
PST: 5 quick item pairs; GemRB/IWD2: full quickbar (weapons 4+4, spells
     MAX_QSLOTS=9 + bookType bytes, items 3+3, bard songs merged, QSlots)
name ieVariable(32), talkCount d, character statistics and voice set
```

The CRE blob stores stats, inventory, effects, scripts and animation.
The GAM record adds party order, selection, area and position, quick
slots and other party metadata. `JoinParty(actor, JP_SELECT)` restores
selection. `CurrentArea` comes from the matching `NPCAreaViewed` party
record, or from the `STARTARE` fallback when no record matches.

Other blocks (offset+count, all verified):

- **Globals / KAPUTZ**: 84 B records — `name(32)`, skip 8 (type,
  resreftype), `value d`, 40 reserved. `locals[name]=value`. Empty
  global count → load defaults from `var.var` (`LoadInitialValues("GLOBAL")`)
  after item expiry has been resolved. With `HAS_KAPUTZ`, an empty kill-variable
  count likewise loads `KAPUTZ` defaults; otherwise stored records populate
  each map (`GAMImporter.cpp:198–230`). The [record fixture](../../test/persistence/save-files.variables.test.js)
  pins the layout and the offset arithmetic through the writer and the
  reader, including the injected space of the PST dictionary key. Both name
  conversions follow the oracle: globals run `MakeVariable`
  (`includes/ie_types.h:198–211`) — whitespace dropped, 32 **source** bytes
  counted — before the uppercase field, while KAPUTZ names take
  `WriteVariableUC` alone, so they keep no strip and no anomaly
  (`PutKillVars`, `GAMImporter.cpp:728–739`; [name fixture](../../test/persistence/save-files.names.test.js)).
- After variables load, a missing `CHAPTER` is created with the `ieDword`
  value `0xffffffff`, unless `NO_NEW_VARIABLES` is enabled. Existing saved or
  initial values are retained (`GAMImporter.cpp:238–239`).
- **Journal**: 12 B — `strRef d, gameTime d, chapter b, unknown09 b,
section b, group b`. See [journal record interpretations](../scripting/journal.md#twelve-bytes-at-the-save-boundary) for the +11 source marker conflict and timestamp units.
- **Familiars**: BG2 allocates 9 resrefs plus 82 dwords in the familiar
  section (`GAMImporter.cpp:638–646`). When the section offset is zero,
  `familiar.2da` supplies column zero for each of the nine slots, if the table
  exists (`GAMImporter.cpp:262–279`). The optional bestiary is a separate
  feature in GemRB's writer, and upstream reads and writes it asymmetrically:
  the reader takes it straight after the nine resrefs (`:266–288`), while
  `PutFamiliars` writes the `FamiliarsOffset2` dword first (`:1177–1181`), so a
  `Beasts.ini` save round-trips four bytes early. The port reproduces both
  halves (`GAMImporter.js:1154–1162`).
- **SavedLoc / PPLoc**: 12 B `GAMLocationEntry{areaResRef r8, pos Point}`
  — spell _Gate Door_/planar travel markers.
- **Maze**: PST only. The header sizing reserves the fixed
  `MAZE_DATA_SIZE_HARDCODED` = 1720 bytes (`GAMImporter.cpp:621–623`), while
  `PutMaze`/the reader use 64 entries × `MAZE_ENTRY_SIZE` + `MAZE_HEADER_SIZE`
  = 1848 bytes when a live maze exists (`:252–259,1146–1157`). The two figures
  disagree by 128 bytes, so a PST save with a populated maze stores every later
  section 128 bytes after the offset its header names; the port reproduces the
  reserve and the 1848-byte decode.

`parseGam` reads every signature above. `serializeGam` writes the BG, IWD, PST, BG2, ToB and
IWD2 layouts (all of `GetStoredFileSize`'s arms but GemRB's own, see above); `exportGame` builds
each actor record the way `PutActor` does — the extended quick bar for IWD2 (`:887–975`), the
sound folder under `SOUNDFOLDERS` (`:1010–1014`), the sixteen modal-feat dwords plus 130 fill
bytes for IWD2 (`:1015–1022`), and the IWD/IWD2 rule that always stores the name
(`GetMBString(LongStrRef, STRREFOFF)`, `:977–985`). An IWD2 file ends with the single 0 dword
`PutSavedLocations` writes in place of a saved-location table (`:686–697`). IWD2 keeps HoF mode
in the header's `SavedLocOffset` slot on read (`:137–140`), but `PutHeader` only writes that
slot when there are saved locations or for BG2/ToB (`:824–828`), so the writer stores 0 there —
upstream loses HoF mode on save, and the port reproduces it. The reader decodes the same
extended fields (`QuickSpellBookType` `:373`, sound folder and modal feats `:534–550`). Both
pass embedded CRE bytes through. The writer lays out each roster
table before its CREs, then writes globals, journal, familiar data and
saved locations (`GAMImporter.cpp:568–677/1027–1080/1186–1249`). It
regenerates offsets and normalizes unused gaps between sections. The
demo template has 2,000 zero bytes between its NPC table and journal.

### The base name, and what PST puts inside the familiar block

`Interface::GameNameResRef` is **INIConfig with its extension chopped**
(`Interface.cpp:485–489`): `baldur.ini` → `BALDUR`, `torment.ini` → `TORMENT`,
`icewind2.ini` → `ICEWIND2`. It names the base GAM the engine loads
(`Interface.cpp:2546`), the GAM/SAV/BMP a save writes (`:3832`) and the slot prefixes
`SaveGameIterator` builds (`SaveGameIterator.cpp:234–238,339,446`). A game type whose
`INIConfig` is not baldur.ini therefore has a different save base name; hard-coding
`BALDUR` finds nothing (found-issues PST-SAVE-3, fixed r2090 with one
`saveBaseName(iniConfig, override)` helper in `boot.js`).

When the install ships `beasts.ini` (`HAS_BEASTS_INI`, PST), the bestiary rides **inside
the familiar block**: 260 flag bytes after the nine familiar resrefs
(`GAMImporter.cpp:1161–1172`, read back at `:281–288` into `Game.beasts`). A writer that
drops them writes 260 zero bytes and the journal's Beasts page empties on reload
(PST-SAVE-4, fixed r2090 in `exportGame`).

## 5. Area swap-out details (what makes ARE-save nontrivial)

`Interface::SwapoutArea` writes the area back as a **full ARE** while
its WED/TIS references stay in BIFs (areas never rewrite tile data, only
the ARE-record state): actor stubs re-embedded with live CRE
(`PutActor(stream, actor, CRESize, CREOffset, version)` — the same
routine the GAM party records use), explored bitmap (`SaveMapToDisk`
writes it at the header's `ExploredBitmapOffset`; size from
`ExploredBitmapSize`), door open/closed → searchmap/tile state already
live in the ARE door records, container inventory → `items` block,
spawn-point `Method`/`NextSpawn` timers → spawn records, script
variables → `variables` block. **Everything in the ARE-entities spec is
round-trip-critical** — the raw garbage fields (entrance 66 B, reserved
dwords) exist so an unchanged area re-serializes byte-identically.

The ARE writer places embedded CREs before the actor stubs and fills
their absolute offsets and lengths (`AREImporter.cpp:2199–2215`).
Each area local uses an 84-byte record with a 40-byte tail after its
value (`AREImporter.cpp:1577–1584/2319–2328`). Re-entry goes through
`Game.getMap(ref, change)` (`core/Game.js:525–562`): a cached saved ARE is
parsed back into a live `Map`, its locals and door/container state restored,
and any changed resource still resolved through the game installation — the
AR0602 round trip in `packages/engine/test/are-write-real.test.js:83–91` pins a
local and a door's open state surviving `delMap` + reload. (There is no
`bootArea` function in the port; earlier revisions of this page named one.) The real-disc test
loads a rewritten AR0602 from SAV and observes changed actor HP, talk
count, door state and two variables. The live exporter rebuilds actor
and container inventories, door and region flags, and area locals.
Persistent and recruited NPCs go in GAM once. Visited areas absent from
the current session are carried forward from the previous SAV.

Area eviction uses the same writer as a manual save. `Game::DelMap` checks
`CanFree`, purges and writes the area, clears pathfinder references and then
releases the map. See [ownership transitions](../world/area-lookup.md#ownership-transitions) (`Game.cpp:750–826`, `Interface.cpp:3737–3768`). The engine drops
the parsed ARE lookup so `Game::LoadMap` reads the rewritten bytes on re-entry.
The original compressed record is consumed on the first actual map load
(`SAVImporter.cpp:42–49`, `SaveGameAREExtractor.cpp:88–131`). If swapout deletes
the cached ARE for `AF_NOSAVE`, re-entry falls back to the installation.

Dormant projectile traps (skull traps, glyphs, set snares) are ARE state.
`GetSortedTraps`/`PutTraps` (`AREImporter.cpp:2404–2474,2566–2577`) write each
projectile still waiting for its trigger as a 28-byte record: resref, EFFv2
payload offset/size, one-based missile ID, frequency (1 only for `TRAPBOOM`),
duration 1, destination, `EA_EVILCUTOFF` target type and the caster's
zero-based party slot (`0xff` for a non-party caster). Active AoE clouds are
not traps and are not written. Equal-height projectiles insert first in the
map, so the writer reverses the walk to keep the authored order. On load,
`GetTrap` (`AREImporter.cpp:1341–1394`) fetches the projectile by
`ID - 1`, rebuilds its effect queue, restores the PC caster with its thief
level (else its XP level), parks it in `AWAITING_TRIGGER` when the projectile
library is in use and adds it at its destination. A trap record whose effect
payload lies outside the file or is not a whole number of EFFv2 records is
dropped on its own; a trap table outside the file rejects the ARE.

## 6. Port mapping

| GemRB              | GemRB.js, under `packages/engine/src/`                                         |
| ------------------ | ------------------------------------------------------------------------------ |
| SaveGameIterator   | `core/SaveGameIterator.js` enumerates and writes native slots through the VFS  |
| SAVImporter        | `plugins/SAVImporter/SAVImporter.js` indexes and packs SAV records             |
| GAMImporter        | `plugins/GAMImporter/GAMImporter.js` reads and writes the GAM roster and state |
| SwapoutArea        | `core/Interface.js` writes the current ARE to the cache                        |
| WriteGame/PutActor | `core/Interface.js` writes the GAM with CREs from `CREImporter`                |

## 7. Tests

- SAV reader/writer round-trip with synthetic zlib entries, including an
  entry whose compressed length equals its uncompressed length.
- GAM format round-trip covers two synthetic PCs, embedded and external
  NPCs, globals, journal and locations. The demo's `BALDUR.GAM` roster
  round-trips through the same codec. The live demo test restores the
  party after recruitment and after completing the golem quest. Native
  round trips on classic BG2 and EE verify timed party and persistent NPC
  items at the saved hour, absolute deadline retention, and local actor
  and container item rebasing at a later area-entry hour.
- Byte-identity stretch: decode + re-encode a _user-provided_ save
  (never committed — fixture path gitignored) and diff; any diff is a
  bug in a reserved/garbage field.
- Swap-out idempotence: enter area → save → load → save again → SAV
  area payloads for untouched areas byte-identical. Covered with the
  preserved AR0601 record when AR0602 is saved again.
- Version matrix: header table parses all six signature variants from
  synthetic minimal headers.
- Header byte fixture: a hand-built `GAMEV2.1` buffer with every field at the
  offset above parses to those values, the same 52 tail bytes read as the EE
  fields only under the feature, a journal record (`78 56 34 12 …`) parses from
  the `0x4c`/`0x50` pair, and `serializeGam` writes the same literals with the
  familiar block after the header and any journal table.
- Projectile traps: the synthetic ARE round trip carries a trap with an
  EFFv2 payload; `are-write.test.js` writes two dormant traps and an active
  cloud from a live map and restores the traps through `GetTrap`.

## 8. Scripted BG2 autosave

`SaveGame(I:Slot)` is a non-blocking action (`GameScript.cpp:933`).
GemRB captures an optional screenshot and passes `int0` and
`mqs=false` to the numbered save iterator on BG2
(`Actions.cpp:6222–6240`, `unhardcoded/bg2/gemrb.ini:157`). The
iterator resolves the name and quick-save bit from `SAVEGAME.2DA`,
checks whether saving is allowed ([the refusal order is campaign-state.md's](campaign-state.md#when-a-save-is-allowed), `CanSave` `SaveGameIterator.cpp:453–554`), and overwrites the slot with that
number (`SaveGameIterator.cpp:578–630`). The guard covers
cutscenes, dialogue, combat, scattered party members, nearby enemies,
and other save restrictions. Slot 0 is `Auto-Save` on the demo disc.

The demo's AR0602 response requires Imoen in the party and
`AR0602:MoveScreen` equal to zero. It sets that variable to one, runs
`SaveGame(0)`, then calls `MoveViewPoint([3802.2769],4)`. The real-data
opening test verifies one save containing both party members in AR0602.
`Map::MoveToNewArea` also calls slot 0 for whole-party travel before it
queues movement, provided the destination exists and permits saving
(`Map.cpp:273–278`).

The engine calls the mounted host's save handler at the point of the request.
The browser writes the GAM, SAV and preview to its synchronous draft before
resuming the script or transfer and publishes the draft through OPFS afterward.
A manifest revision identifies the set of slots used to create the draft.
The browser keeps the latest published slots if another tab changes the
manifest before publication. An embedded or headless host can install the
same handler for a writable save root.

The numbered iterator uses the table's quicksave bit to select success
feedback. The authored quicksave handler selects slot 1 in SoA and slot 4 in
ToB (`GUISAVE.py:153–164`, `GameCheck.py:64–65`). The demo's `keymap.ini:34`
and GemRB's `unhardcoded/bg2ee/keymap.ini:16` assign Q to this handler through
`unhardcoded/shared/keymap.2da:31`. Boot reads the installation's INI before
trying the bundled resource and routes the mapped key through GameControl
(`Interface.cpp:635–639`, `KeyMap.cpp:11–96,94–128`, `GameControl.cpp:704–816`).

**Which campaign a save belongs to.** A named campaign in the enhanced GAM header
selects its CAMPAIGN.2DA row during load, including the Siege of Dragonspear map.
BG2's two menu choices have no such row. `Game.GameExpansion`
(`bg2/Game.py:127–183`) reads two variables of the start menu, `oldgame`
(`bg2/Start.py:15–31`) and `PlayMode` (`bg2/Start2.py:115–119`), and upgrades the
game to Throne of Bhaal when they do not name Shadows of Amn: other scripts and
dialogues, and Yoshimo and Imoen leave. For direct entry the host forwards the world map hint.
Before listing slots, DevStart calls the BG2 menu's campaign selection and
single-player load mode for games using those scripts. Only an installed
Throne of Bhaal map accepted by HasTOB (GameCheck.py:70–71) selects the
expansion. This keeps stale expansion hints out of BG1:EE and IWD:EE.
The [entry tests](../../../engine/test/r2282-dev-start.test.js) and
[save round trips](../../../scenarios/test/debug-saves.test.js) pin both
decisions (SAVEMODE-1, HOSTGAME-1).
A save that was already upgraded by the older code cannot be told from a real
Throne of Bhaal game and is not repaired.

With `MultipleQuickSaves` enabled, the iterator finds entries of the same
name case-insensitively, sorts their ages, and uses the first zero bit of
the oldest age as the index to prune if it is in range. It then increments
surviving ages from oldest to newest and writes the latest save at the
authored index (`SaveGameIterator.cpp:181–209,342–382,578–630`;
`GUIScript.cpp:4375`). The port uses the last valid vector index for the
countdown and checks eligibility before moving any directories. A failed
write reverses the completed moves. A different numbered slot may share a
numeric index with a quicksave age, so replacement preserves the unrelated
quicksave series.

The browser's `multipleQuickSaves=1` URL parameter enables this option.
Existing browser save payloads keep their OPFS IDs when their slots move.
Quicksaves inherited from a mounted install move in the overlay, while
their original files stay in the installation.

## 9. Named saves in the active engine

`CanSave` follows the order in `SaveGameIterator.cpp:453–554`, and each refusal carries
its own code: cutscene (`InCutSceneMode`, 1), an open store (1), a missing GameControl
(`GEM_ERROR`), dialogue (2), a missing game (`GEM_ERROR`), combat (3), a missing current area
(`GEM_ERROR`), an active area-of-effect projectile (10), the area's `AF_NOSAVE` flag (4), then
the party walked from last to first for actor control (5), same-area membership (6), nearby
enemies (7) and the EE `DisableRest` effect when its second parameter blocks saving (9), and
finally the current action of actors within 15 units of the first living PC for `AF_DIALOG`
(8). The runtime's action table holds those flags. The host can call before a party exists, so
that call returns an error instead of dereferencing a null leader. `InCutSceneMode()` defaults
`checkDialog = true` (`Interface.h:459`, `Interface.cpp:2457–2468`), so the first probe already
covers dialogue in every game and the later explicit `InDialog` probe (`:473`) can no longer
fire. The order and the codes are pinned by
`packages/engine/test/save-writing.test.js:114–158`.

`GetSaveGames` and `GetSaveGame` call `RescanSaveGames` on every access
(`SaveGameIterator.cpp:262–317`). The iterator clears `save_slots`, creates the
save root on first access, collects matching slot directories in sorted order,
and rebuilds each `SaveGame`. `IsSaveGameSlot` requires the preview BMP and,
outside EE, the first world map plus the optional second world map
(`SaveGameIterator.cpp:214–260`). Invalid directory names and missing previews
or second world maps are logged; the port also logs the upstream-silent first
world-map rejection at debug level (rule 12). `IsQuickSaveSlot` supplies the
case-insensitive slot-name/age match used by quicksave pruning
(`SaveGameIterator.cpp:197–209`).

`BuildSaveGame` counts every directory entry whose name begins with `PORTRT`,
case-insensitively (`SaveGameIterator.cpp:319–340`). Slot folders are parsed by
`sscanf("%d - %[^\n\\/]")`, not by requiring the nine-digit writer format: the
number permits surrounding whitespace and a sign, the scanset stops at a
newline, backslash or slash and ignores the remaining suffix, and the displayed
name is truncated to the 254 bytes that fit `char savegameName[255]`
(`SaveGameIterator.h:16`; `SaveGameIterator.cpp:222–239,326–328`).

The picture is the engine's own `GetScreenshotPreview` (`WindowManager.cpp:757–762`), counted in pixels of the frame and not of the canvas, which may be
finer (AUTOSAVEPIC-1; `preview` in `packages/host/src/world-view.js`).

The listed save date comes from the **preview BMP**, not a portrait or the GAM:
`PathJoinExt(Path, Prefix, "bmp")` → `FileModificationTime` → fmt
`"{:%a %Od %b %T %EY}"` (`SaveGameIterator.cpp:113–129`). In fmt's default
classic locale this is an English abbreviated weekday and month, a zero-padded
day and time, and a full year padded to at least four digits, for example
`Wed 01 Jan 12:34:56 2025`. A missing modification time produces `n/a`.
`VFS.fileModificationTime` converts the host's `Date`, epoch milliseconds or
`null` into local `tm` fields (`VFS.cpp:235–287`).

The browser's **Save game** button opens the mounted installation's GUISAVE
window. It shows four rows, including a trailing empty slot. The date combines
the title of the save's own chapter and its game time, on the Load page as well
(`parseChapter` in `SaveGameIterator.js`; upstream takes the running game's chapter
and leaves it off the Load page, SAVECHAPTER-1). A name confirmation opens with
the current preview for a new slot or the old preview and portraits for an
overwrite. The iterator writes the new snapshot and reuses the selected slot's
number. Delete has a separate confirmation and moves the scrollbar back one
row after the slot is removed (`GUISAVE.py:31–151,178–308`).

Confirm closes the name dialog, the save list and the focused Options
window before calling the save writer. Closing Options restores the prior
pause state and enables gameplay input. Cancel closes the save list and
returns to the caller. The browser's direct Save button also restores the
game window's previous input state when the list closes. Its save list
leaves the simulation clock running, with a suspension only during the
actual browser storage transaction (`GUISAVE.py:178–200,311–322`,
`GUICommonWindows.py:130–167`).

That Save button is always in reach, while the game's own menus are closed during a conversation. So it asks `CanSave`
(`SaveGameIterator.cpp:453–554`) before it opens the window, shows the game's message, and names the reason in the
page's status line. Before this, a window opened over a running conversation and number keys typed into the save's
name also picked replies, because `TextArea`'s choices listen to every key (`TextArea.cpp:61–66`).

Save and Quit captures the same game-window preview as a direct save.
`QuitAfterSave` is honoured on **every** close of the save window, Cancel
included: `CloseSaveWindow` closes, then quits and hands over to `Start` when the
flag is set (`GUISAVE.py:311–320`), and only GUIOPT's plain save clears the flag
(`GUIOPT.py:446–447`). `ConfirmedSaveGame` closes the window _before_ it writes
(`:185–193`), so the quit happens first and the write still lands. The port's old
rule — clear the flag on close and quit only after a successful write — was a
deviation that left "save and quit" + Cancel in the game (`SVLW56-3`, r2149).
The browser waits for the storage transaction before navigating.

Three smaller laws from the same lane (round 56, r2149). `GemRB.SaveGame`'s third
argument is the GAM version and upstream applies it under a guard —
`if (Version > 0) game->version = Version` (`GUIScript.cpp:4367–4369`) — so IWD2's
`GUISAVE.py:189` (`sav_version` 22, `versions.h:15`) is passed through while BG2's
and PST's 0 leaves the loaded game's version alone (`SVLW56-4`). The PS:T detail
window's `Edit.Focus ()` is `View_Focus` → `Window::SetFocused`
(`GUIScript.cpp:2353–2365`): a _control_ has no `focus()`, so the port's
`edit?.focus()` threw on every save-row click and the window never opened
(`SVLW56-1`). And an **empty save directory is not an error**: `VFS.h:190`'s
`operator bool` is "has entries", so `SaveGameIterator` returns silently and the
port says why at `DEBUG` (`SVLW56-5`).

The browser captures the world preview at one fifth the canvas dimensions
when the menu opens, before any save controls are drawn. GemRB captures the
game window's buffer and calls `Video::SpriteScaleDown` with the same ratio
(`WindowManager.cpp:734–762`, `Video.cpp:217–265`). The saved BMP is the slot
preview read by the authored **Load game** window. The browser uses a native
single-line input at the authored CHU edit bounds for caret and IME handling.
CHU reads the limit at `0x64`, after the sequence word at `0x42` and the
unused default string (`CHUImporter.cpp:205–255`). The engine owns changes
and Return submission (`TextEdit.cpp:52–66,90–124`).

The Load Game delete confirmation captures the selected slot. On success
it steps the scrollbar back and refreshes the labels, previews, and
Load/Delete actions even when the scrollbar stays at zero
(`GUILOAD.py:180–219`, `Control.cpp:119–132`). The web host waits for
its save-storage transaction before changing the list. If the operation
fails, the confirmation remains open and the row remains available.

The in-game Load confirmation binds Enter to Load and Escape to Cancel
(`GUILOAD.py:107–132`). Native reloads quit the campaign and defer loading
through the engine timer. In the web HUD, both entry points hand the slot
to the host navigation while the old loop is suspended. The active
GUILOAD window controls that suspension, so Cancel returns to the previous
screen and releases the load-specific hold.

The game-over window uses its own recovery entry into GUILOAD
(`GUIWORLD.py:119–152`). The browser keeps the game-over prompt beneath
the list until a save is loaded. Closing the list returns to the prompt.
The selected slot goes directly to navigation because the campaign has
already ended.

Scaling averages through 8-bit gamma lookup tables initialized with rounded
values (`Video.cpp:17–23,243–265`). The two conversions can quantize even a
uniform colour, so BMP round-trip checks compare with the scaled sprite.

The browser mounts an origin-private filesystem overlay over the installation
and selects the save store by the SHA-256 of `chitin.key`. A picked folder, HTTP
mount and browser copy using the same KEY share the store on that origin. The
engine writes synchronously to a draft, including the loose WMP for classic
BG2 or the archived WMP in BG2:EE. After all new files have been written, the
browser commits their manifest together. A failed write preserves the previous
manifest and the base installation. The next session indexes the published
slots before listing or loading them.

Save metadata follows the same persistence boundaries as bytes. Overlay writes
stamp `Date.now()`, the save manifest carries each file's mtime, and moving a
slot preserves it. Moving an installation file into the overlay preserves the
source mtime. Whole-install imports likewise record source mtimes in
`__tree.json`, so offline slots retain the installation's preview date instead
of the OPFS copy time. Older manifests without mtimes fall back to the stored
file's `lastModified`; an explicit missing source mtime stays `null`, so save
files without metadata list as `n/a`.

Both slot windows refresh the manifest on open. When a selected save is
overwritten or deleted, the browser commits against that revision and
rejects the operation if another tab has since changed its slots. Deleting
a slot already present in the mounted installation hides it in the local
overlay.

At engine boot, the in-memory cache resets by default
(`Interface.cpp:305–312`). The reset applies before mounting resources so a
second installation cannot load a cached compressed BIF with the same name
from a previous installation. Loading a slot within the same installation
continues to clear only the save-file extensions (`Interface.cpp:2535`).

### Active engine: campaign load

`GAMImporter.cpp:76–225` loads the header, NPC roster, globals and journal;
`GetActor` (`:459–503`) resolves an embedded CRE or external CRE, restores
position, area, facing, modal spell and talk count, and marks the actor
persistent. It decodes signed happiness, interaction counters, four quick
weapon and three quick item pairs, three quick spells, kill statistics,
favorite resources and the sound set. A missing slot forces its header to
`0xffff`, and a present slot with header `0xffff` enables header zero
(`GAMImporter.cpp:309–318,352–356,423–452,489–551`). Embedded actor names
use the game's TLK encoding. The BG2 and ToB saved and planar locations
and familiar references are installed from the GAM table
(`GAMImporter.cpp:259–301`).

`loadCampaignTemplate` expects an empty party. `loadSavedGame` takes the
slot's GAM and SAV bytes and its loose WMP for classic BG2. BG2:EE reads
the WMP from the archive and falls back to the installation lookup
(`Interface.cpp:2552–2569`). Both entry points prepare resources before
applying the GAM to a fresh engine. The saved loader validates the active
ARE and the auxiliary talk table before publication. The saved party
uses `JoinParty(actor, JP_SELECT)` for selected actors and the matching
`NPCAreaViewed` party order for its starting area
(`GAMImporter.cpp:158–182`). Item expiry runs after clock and roster
restoration (`GAMImporter.cpp:198–200`).
The importer loads journal entries after globals and the chapter default,
then familiar references and saved/planar locations (`GAMImporter.cpp:202–301`).

The SAV resource source uses the memory-backed cache path. The running archive
serves saved STO and WMP resources and allows the host to preview a retained
ARE. `LoadMap` extracts that compressed record to CachePath and takes it out of
the retained registry (`SAVImporter.cpp:42–55`, `SaveGameAREExtractor.cpp:98–131`).
`CompressSave` copies the remaining compressed AREs before writing cached
files. The immutable input bytes stay available when a save overwrites its own
slot (`Interface.cpp:3902–3935`, `SaveGameAREExtractor.cpp:19–60`).
`Game::GetMap` places party members and persistent NPCs on their saved
maps (`Game.cpp:831–847,850–906`). The browser can start a slot with
`?save=<relative slot directory>` from the chosen game installation.
On entry, the party is consolidated and GameControl opens the first selected
PC's area, falling back to slot 1 when nobody is selected. It centers the
viewport through ChangeMap, then applies the saved zoom
(`Interface.cpp:853–876,3571–3592`, `GameControl.cpp:2759–2797`).
At entry the engine applies that zoom to the game control (`Interface.cpp:876`,
`gc->SetScalePercent(GetGame()->zoomLevel)`, between ChangeMap and the game-window
attach; port: `boot.js`'s `runEnterGame`), so a reload keeps the player's zoom and
the next save writes the same value back through `GAMImporter.cpp:837–840`
(`gc->GetScalePercent()`). The control clamps to 25…160 (`GameControl.cpp:2938`),
and a fresh game's default 100 resets a control left zoomed by the previous session.
Pinned on the retail disc by
[`r2135-round39-f2-zoom-roundtrip.test.js`](../../../engine/test/r2135-round39-f2-zoom-roundtrip.test.js)
(save 150 → load → control 150 → save → 150; before the fix the reload answered 100).
A save also carries one `PORTRT<i>.bmp` per party member
(`SaveGameIterator.cpp:428–442`: `Actor::CopyPortrait(true)` → the small portrait's
sprite, written at its true size) plus the area preview under the game's resref
(`:445–447`, the sprite `GemRB.SaveGame(…, preview)` receives — the GUI passes
`gamePreview`, `WindowManager.cpp:756–762`; a caller that passes none gets an empty
file, as upstream does). The load screen reads both back through
`SaveGame.getPortrait`/`getPreview` (`SaveGameIterator.cpp:131–150`).

**Harness rule:** the image importers build their sprites through the video driver
(`BMPImporter.js:260–282` asks `services.videoDriver ?? VideoDriver`), and `VideoDriver`
is installed only by `Interface::InitVideo` (`Interface.cpp:1087`). A headless boot has
none, so `CopyPortrait`/`GetPreview` answer null there — an engine test that expects
portrait or preview bytes must install a `Video` stub with `createSprite` (what the
browser host's driver is), or it measures the harness. That is exactly how
[SL39-F4](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/found-issues-archive.md#2026-12-16t2020z--round-42--sl39-f4-disproven-the-saved-portraits-are-gated-on-the-video-driver-moved-from-the-live-ledger-rule-18)
was mis-read; [`r2136-round42-save-portraits-pins.test.js`](../../../engine/test/r2136-round42-save-portraits-pins.test.js)
pins both halves.
The codec keeps the per-PC `viewPos` for round trips. GemRB stores it in
`ignoredFields` (`GAMImporter.cpp:497,873`).

PST `var.var` consists of 44-byte records: a 40-byte text block and a
little-endian dword (`Interface.cpp:1860–1889`). The standalone decoder retains
all records; `LoadInitialValues` skips the first and filters by scope. GAM
import calls it for an empty global table after resolving item expiry; area
import calls it for an empty local table using the area's resref
(`AREImporter.cpp:1572–1584`).
KAPUTZ table import and its own default-value call remain pending.

### Active engine: loading a second save (reload)

`Interface::LoadGame` is written for a _running_ engine: it clears the token
dictionary (`Interface.cpp:2522`), builds a fresh `Calendar` (`:2524`), deletes
`CachePath` unless `KeepCache` (`:2535`), installs the selected slot's
`SaveGameAREExtractor` (`:2538`), loads the GAM into a **new** `Game` and only
then swaps — `game = std::move(newGame)`, `worldmap = std::move(newWorldmap)`
(`:2613`) — with `ambientManager->Reset()` right before the swap (`:2609–2610`)
and `UpdateActorConfig()` after the new Game exists (`:2588`). Failure leaves the
old game untouched (`goto cleanup`).

The port keeps **one** Game object: boot, `actorServices.game`, `fxctx.game`, the
script runtime and the save manager hold it by reference, so a literal swap would
leave half the engine on a discarded object. The equivalent end state is reached
in place:

- `Game#reset()` (`core/Game.js`) re-runs the constructor body (`#initGame`) after
  `Scriptable#resetScriptableState()`; the field set has one home, so a reset
  cannot drift from construction. `globalID` is kept — it is the process-wide
  handle (`Scriptable.cpp:29`).
- `boot.resetForLoad()` runs LoadGame's prologue over the Interface-owned stores:
  `tokens.clear()`, a fresh calendar, a fresh `SaveGameAREExtractor`, and the
  previous SAV's extracted resource source, which the port itself splices into
  `searchPath` (`boot.js`, one source per load) — upstream purges `CachePath`
  instead.
- Both `loadSavedGame` and `loadCampaignTemplate` call it, so loading twice in one
  engine equals loading once: the roster (campaign NPCs included, once), gold,
  locals and tokens are those of a fresh boot of the same slot, and the reloaded
  game can be saved again.
- The prologue also does what upstream does _around_ the new objects: it saves
  every cached store (`Interface.cpp:2520`, so a shop changed in the outgoing
  session keeps its inventory), deletes the whole cache tree unless `KeepCache`
  (`:2535`, both arms), and — because the port's `Game#reset` stands in for the
  constructor — re-arms the master script the constructor armed
  (`Game.cpp:69–72`) and re-seeds the difficulty from the Interface dictionary
  (`Actor.cpp:1603–1604`). Those four were lost or partial before r2105
  (`R15-1…4`). The four `LoadProgress` steps now report to the loading screen
  (`:2532,2531,2593,2612`). `GAMImporter.importGame`'s empty-game check is kept as
  an invariant that proves the reset happened.
- `Interface::QuitGame`'s `game.reset()` (`:2494`) is the same call but its
  `gameReset` seam stays unsupplied: the host returns to the start screen in
  the same page, and that hand-off is pinned as a live-session one by
  `packages/host/test/hud-entergame.test.js` (`found-issues` row `M1-GAMERESET`,
  narrower: the engine side now exists).

**A load is all-or-none** (r2151, PR57-1). Upstream builds the replacement in a
`unique_ptr` and publishes it only at `Interface.cpp:2612–2613`; `cleanup:`
(`:2623–2625`) logs and leaves the old `game` alive. The port has one Game in place, so the
equivalence is **order**: every read that cannot be poisoned by the outgoing session (GAM
decode, SAV parse, the WMP, the area's presence) happens _before_ `resetForLoad()`, and only
then does the destructive prologue run — the previous SAV source is dropped and the saved
lookups cleared before any cache-mediated read. A truncated GAM, a missing WMP or a missing
area therefore costs the _load_, not the player's party: measured on a slot whose GAM was cut
to 64 bytes, the session keeps its roster, area and purse, the console says
`Unable to load game.`, and the engine still saves afterwards. The `!gam.party.length` refusal
that used to sit in front of the import is gone: upstream imports nothing for an empty `PCs`
(`GAMImporter.cpp:174–189`) and `ConsolidateParty` is a no-op at size 0 (`Game.cpp:308`), so
such a save loads as the NPC roster it carries (PR57-2). Both arms also now report a mid-session
failure to the host: the in-game `HandleFlags` loop carries the same `loadFailed` seam the
pre-game one already had. Pins: `r2151-round57-party-roster.test.js` (both laws, on the retail
disc), plus the reload law's `r2092-reload.test.js` / `r2092-reload-ee.test.js`.

**The load decodes no area** (r2150, LI57-1). `Interface::LoadGame` opens GAM, SAV and WMP and decodes
the _roster_; the active ARE is first read by `Game::ChangeMap` (`Game.cpp:850–857`) when the game control
enters, after `QF_ENTERGAME`. The port had a bare `parseAreEntities(areaBytes, parseAre(...))` at the end
of `loadSavedGame` whose result was thrown away — a pure decode of the saved area (0.7 ms of a 210.6 ms
load on AR0602, ~190 records) that warmed nothing, since the decoder has no cache and the SAV fetch
caches no bytes. It is gone; the `if (!areaBytes) throw` guard above it stays, because the same bytes are
read for real when the map loads. Pinned in `r2150-round57-load-idempotence.test.js` (no statement in
`boot.js` may call `parseAreEntities` and drop the result).

### The load window's door: AbandonGame first (SVL-1)

Upstream's load button never loads. `LoadGamePress` picks the slot's `SaveGame`,
then asks `GUILOAD.py:112–114`'s confirmation, whose Load button is
`AbandonGame` — `GemRB.QuitGame()` followed by
`GemRB.SetTimer(lambda: LoadGamePress(btn), 0, 0)`. `QuitGame` is what tears a
live campaign down (`Interface.cpp:819–838`: music, ambient and music loop,
`game.reset()`, `worldmap.reset()`), and the deferred `LoadGamePress` then finds
no `GC` view and loads inline (`GUILOAD.py:135–151`).

The port derived both the confirmation and the "replaces the session" flag from
one `inGame` probe and preferred `onLoad` whenever that flag was set — so inside
the confirmation branch `abandonGame` was unreachable and every mid-game load ran
inline with the old campaign's music, ambient, game and world map still live
(`SVL-1`, r2104). The law: **the confirmation's Load is always the abandon path**;
`loadReplacesSession` only decides the not-confirmed/no-confirmation arm. Pinned
by `r1665-wave10-guisb8-loadpress.test.js` ("a live campaign load still confirms
and quits first").

The same window's layout has a variable-derived stride (`SVL-2`): the portrait
block is `min(6, MAX_PARTY_SIZE)` cells wide, from the `MaxPartySize` variable
(`GUISAVE.py:76–79,145–146`; `GUILOAD.py:55–56,95–97`; `GameCheck.py:13`), not a
constant 6 — a party cap of 1–5 shifted every row's portraits out of their CHU
cells. **One reader serves all four windows**: `portraitsPerRow(svc)`
(`GameCheck.js`) over `maxPartySize`, which reads the GUI dictionary. The save
page spent round 42's fix reading the _GAM_ variable store, whose answer is 0, and
`Number(0) || 6` then pinned the stride at six; the PST and IWD2 loaders used a
module constant (`SVLW56-2`, r2149 — measured: with `MaxPartySize = 4` the save
page filled six cells per row). The arithmetic itself is `portraitStride(value)`, which
`portraitsPerRow` wraps; bg2's load page takes the value as an option and used to spell its own
`|| 6` copy (`RV59-2`, r2153). And the IWD2 arm resizes **only the portraits**, with `SetSize` (which
keeps the frame's x/y), never the area preview (`GUISAVE.py:80–82`;
`GUIClasses.py:112–116`) — building a `Region(0,0,21,21)` instead collapsed all
30 cells and the previews into a 21×21 stack at the window origin (`SVL-3`).
Pins: the same `r1665` file (SVL-2) and the audit's measured probe (SVL-3).

## Debug save transfer (host tooling, port addition)

The browser host can also take a save **out of the browser**: Debug drawer → World → **Export**
captures the running game with the same `DoSaveGame` (§2) and writes the slot it produced to one
`.zip` on disk, and **Load file…** installs such a `.zip` back into browser save storage and loads
it through the ordinary `?save=<slot>` path. Nothing about the format changes — the archive holds
`save/<index>-<name>/` exactly as §1 describes, so NearInfinity and `unzip` read it directly — but
two host-side rules are worth knowing:

- a capture runs inside a throwaway draft, so the exported slot is never published to OPFS and
  never appears in the load window;
- if `CanSave` (§9) refuses — mid-combat, in dialog, in a cutscene — the export retries once
  through upstream's own `force` parameter (`SaveGameIterator.h:28`) and logs both the refusal and
  the retry, because a diagnostic capture is most useful exactly there. Any other failure is
  final.

Details, the bundle layout and its tests: [`verification/debug-save-transfer.md`](../../../../docs/engine/verification/debug-save-transfer.md).

## Records character export

Records opens GUIREC window 13 with the CHR list and the filename field
focused (`GUIRECCommon.py:431–457`). Editing the name enables Done when
the field contains text and disables it when cleared. Done writes the
selected character, while Cancel and Escape close the window
(`GUIRECCommon.py:459–480`).

BG2:EE writes the CHR and BIO into the profile's characters directory
(`Interface.cpp:3778–3812`). The biography's extension comes from `TypeExt`: `.res` when the
game sets `BIOGRAPHY_RES` (PST), otherwise `.bio` (`ResourceManager.cpp:61`). The writer uses the actor's short display
name in the CHR header, and the importer restores it as both display
names (`CREImporter.cpp:545–547,619–632`). The game's naming binding
populates both names and marks the character exportable
(`GUIScript.cpp:5515–5527`). The stock Records test reads back the CHR
and the edited biography and reopens the list to verify the new entry.

## The GAM's ViewPos and plane table: two arms the writer must respect (r2116)

`PutActor` writes the actor's ViewPos as `Pos − config.Width/2, Pos − config.Height/2` unless
`core->config.UseAsLibrary`, in which case it writes `ac->ignoredFields.viewPos` back unchanged
(`GAMImporter.cpp:872–878`). The port's `writeGame` bag omitted both dimensions, so `exportGame`'s
640×480 default wrote `{2680,1760}` where the oracle writes `{2360,1640}` for `Pos {3000,2000}` at
1280×720 — on **every record of every save** (`SV-1`). The same round restored the reader half: the
record's ViewPos is kept in `ignoredFields.viewPos` so a `UseAsLibrary` re-save round-trips it
(`SV-3`, `:872–873`).

`PutPlaneLocations` runs only `if (PPLocOffset)`, and `PutGame` sets that offset only for BG2/ToB
(`:669–674`) while the header still carries the count (`:834–835`). Writing the table
unconditionally made a BG/IWD/IWD2/PST save 12 bytes per entry longer than upstream's file (`SV-2`);
no reader reaches the table without the offset (`:298`).

Measured clean on a real BG2:EE save created headlessly through the port, 256 of 265 assertions: the
SAV structure (all four corrupt-archive refusals, ARE-retention offsets), the GAM envelope (every
header offset equal to the section it addresses, stride 0x160, every `CREOffset`, `GetStoredFileSize`
== 68,308 bytes on disk), the six layout signatures, the whole PCStats quick block write→read, the
400-byte familiar block and `FamiliarsOffset2`, slot metadata (name, id, folder, prefix, date,
portrait count, preview gate), quicksave/autosave rules, `LoadGame`'s bookkeeping (28/28: `SaveAllStores`
first, `LoadProgress [10,15,20,70]`, token clear, calendar, ambient reset before the swap), the
`SavedExtension` family, the quicksave aging set across five saves, and the STO/ARE/WMP payloads.

Retired premises: there is no `core/SaveGameMgr/` (`SaveGame`'s accessors live in
`SaveGameIterator.cpp:113–172`); `SaveGame::Date` is the preview `.bmp`'s mtime, not the GAM's clock;
a null preview writes a **0-byte** `.bmp` and the slot still lists; and `joinParty` re-orients the
actor to 0, so the writer is innocent of the orientation value.

## What a save writes that the reader restored (r2117)

Three write-side laws that only a re-save shows, each pinned in `r2117-round27-pins.test.js`:

- **One feature table for every CRE writer arm.** Upstream answers `core->HasFeature` from one global
  (`CREImporter.cpp:847,1993–1999,2057–2060`); the port passes it as a service, and the GAM path never
  supplied it, so `exportCreature` fell back to `() => false` and GAM-embedded characters came out
  EE-off: 31 of 810 BG2:EE creatures differed from the ARE/CHR serialization at `0x3B` (the small
  portrait's last character), the IWD `IE_INV_ITEM_MAGICAL ↔ UNDROPPABLE` remap was skipped and
  `FixSaveFlags` took the non-EE arm. `exportGame` now resolves the bag from `game.svc().hasFeature`
  (the same fallback `exportArea` uses) and forwards it to the CRE writer (CRE-27-1).
- **The info point's dialog refs follow `ResRef::IsASCII()`.** `AREImporter.cpp:679–685` gates the
  record's `Dialog`/`EnterWav` on "no byte ≥ 0x80" (`CString.h:301–304`), not on printable ASCII, so a
  control byte is a legal name: 24 PST:EE regions keep their authored dialog, and a save now writes the
  79 `EnterWav` + 77 `Dialog` fields the port used to blank (WT-27-1).
- **A quit leaves no session behind.** `Interface::QuitGame` drops the Game (`Interface.cpp:2496`); the
  port's in-place analogue is `Game#reset`, and the flag pump now supplies the `gameReset` seam that
  was declared and read but never given. Before that, quitting kept the roster and a `No`
  `protagonistMode`, which disables the _next_ session's `EveryoneDead` check — a load after a quit
  inherited a party-invalid state (GO-27-1).

## A reader-side memory must not overrule a writer-side skip (r2118)

`Scriptable::SetScript` deliberately does not hold a script named `NONE`/`None`
(`Scriptable.cpp:133–138`), so `Actor::GetScript(idx, empty=true)` answers `""` for such a slot and
`PutActor` writes eight NULs (`CREImporter.cpp:2276–2280`). The port kept the file's names in
`actor.creScripts` as a stand-in for a missing script runtime and let that fallback restore the
literal name, so a re-save wrote `None` where the oracle writes blanks — 799 of 810 BG2:EE, 375 of 400
BG1:EE and 348 of 400 IWD:EE creatures (CRE-27-2). The fallback still stands in for a _real_ name; it
now filters the skipped one.

## Party slots at game entry

`Game.cpp:307–336` closes gaps before refreshing effects and restoring modal songs.
The port assigns consecutive positions on a stable sorted copy and keeps the original
actor array for refreshes. Duplicate slots retain roster order. Missing or invalid
positions follow numbered ones. The engine logs these repairs. This bounds work by
the number of members even when the upstream loop cannot advance (PR57-3).
