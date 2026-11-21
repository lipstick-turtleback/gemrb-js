# Spec: savegame structure (GAM / SAV / WMP) and save/load flow

Ground truth: `core/SaveGameIterator.cpp` (`DoSaveGame` :387),
`core/Interface.cpp` (`CompressSave` :3895), `plugins/SAVImporter/SAVImporter.cpp`,
`plugins/GAMImporter/GAMImporter.{h,cpp}` — all read verbatim this round.

## 1. What a save slot is (BG2)

`data/save/game1/` (slot directory):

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

Load mirrors it: read GAM → party/NPCs/journal/globals →
`ChangeMap(CurrentArea)` → swap-in ARE from SAV → spawn actors →
`ResolveItemExpiry()`.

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
records from the previous save (`Interface.cpp:3904–3937`,
`SAVImporter.cpp:83–132`, `ZLibManager.cpp:76–89`). Both the eager cache
path and the lazy ARE extractor pass their records through the zlib
decoder (`SAVImporter.cpp:44–55`, `SaveGameAREExtractor.cpp:112–118`,
`FileCache.cpp:20–36`). Equal lengths are valid for a zlib stream.

`parseSav` indexes every payload lazily using views of the archive
bytes. The consumer requests the entries it needs by case-insensitive
filename. The codec checks the signature, record bounds, the terminating
NUL, and the inflated size. It rejects duplicate names and directory
paths so consumers can resolve each cache filename unambiguously.
`serializeSav` compresses entries in caller-supplied order through the
injected compression service. Choosing and ordering cache files belongs
to the save iterator.

### Save-local talk table

The archive can carry a classic `default.toh` plus `default.tot` or a
combined Enhanced Edition `default.toh`. `Interface::LoadGame` opens the
auxiliary strings after extracting the save and switching the game
(`core/Interface.cpp:2595–2611`). `openSaveAux` reads the two entries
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

## 4. GAM format

Signatures (`GAMImporter.cpp:26-56`): `GAMEV0.0` GemRB native,
`GAMEV2.0` BG2-SOA, `GAMEV2.1` TOB, `GAMEV1.0` BG1, `GAMEV2.2` IWD2,
`GAMEV1.1` IWD/PST. **PCSize** (party record stride): BG family `0x160`,
PST `0x168`, IWD `0x180`, IWD2 `0x340`; GemRB-native uses the IWD2-style
extended quick-slot layout.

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
`RealTime` is written directly. `WorldMapArea` identifies the world map
icon. The party record whose `PartyOrder` matches `NPCAreaViewed` supplies
the active area on load (`GAMImporter.cpp:84–85/176–182/774–775`).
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
selection. `CurrentArea` comes from the PC whose party order matches
`NPCAreaViewed`.

Other blocks (offset+count, all verified):

- **Globals / KAPUTZ**: 84 B records — `name(32)`, skip 8 (type,
  resreftype), `value d`, 40 reserved. `locals[name]=value`. Empty
  count → load defaults from `var.var` (`LoadInitialValues("GLOBAL")`).
- **Journal**: 12 B — `strRef d, gameTime d, chapter b, unknown09 b,
section b, group b`.
- **Familiars**: BG2 allocates 9 resrefs plus 82 dwords in the familiar
  section (`GAMImporter.cpp:637–646`). The optional bestiary is a separate
  feature in GemRB's writer.
- **SavedLoc / PPLoc**: 12 B `GAMLocationEntry{areaResRef r8, pos Point}`
  — spell _Gate Door_/planar travel markers.
- **Maze**: PST only, `MAZE_ENTRY_COUNT × MAZE_ENTRY_SIZE + header`.

`parseGam` and `serializeGam` support the classic BG2 SoA and ToB
signatures. They preserve the opaque quick-slot and statistics blocks
and pass embedded CRE bytes through. The writer lays out each roster
table before its CREs, then writes globals, journal, familiar data and
saved locations (`GAMImporter.cpp:568–677/1026–1080/1186–1249`). It
regenerates offsets and normalizes unused gaps between sections. The
demo template has 2,000 zero bytes between its NPC table and journal.

## 5. Area swap-out details (what makes ARE-save nontrivial)

`Map::SwapOut` (core/Map.cpp) writes the area back as a **full ARE** plus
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
their absolute offsets and lengths (`AREImporter.cpp:2208–2224`).
Each area local uses an 84-byte record with a 40-byte tail after its
value (`AREImporter.cpp:1586–1593/2328–2337`). `bootArea` accepts the
saved ARE payload, restores its variables and talk counts, and resolves
unchanged resources through the game installation. The real-disc test
loads a rewritten AR0602 from SAV and observes changed actor HP, talk
count, door state and two variables. The live exporter rebuilds actor
and container inventories, door and region flags, and area locals.
Persistent and recruited NPCs go in GAM once. Visited areas absent from
the current session are carried forward from the previous SAV.

## 6. Port mapping

| GemRB              | grb-js                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| SaveGameIterator   | `packages/sim/src/save.js` captures the world and packs GAM/SAV; the browser owns slot storage and ZIP import/export |
| SAVImporter        | `packages/core/src/formats/sav.js` (implemented: index, lazy inflate, write via injected compressor)                 |
| GAMImporter        | `packages/core/src/formats/gam.js` reads and writes the classic BG2 envelope and embedded CRE records                |
| SwapoutArea        | `packages/sim/src/save.js` projects live maps onto the ARE writer                                                    |
| WriteGame/PutActor | `packages/sim/src/actor-save.js` projects live actors onto the CRE V1.0 codec                                        |

## 7. Tests

- SAV reader/writer round-trip with synthetic zlib entries, including an
  entry whose compressed length equals its uncompressed length.
- GAM format round-trip covers two synthetic PCs, embedded and external
  NPCs, globals, journal and locations. The demo's `BALDUR.GAM` roster
  round-trips through the same codec. The live demo test restores the
  party after recruitment and after completing the golem quest. Item
  expiry rebasing remains pending.
- Byte-identity stretch: decode + re-encode a _user-provided_ save
  (never committed — fixture path gitignored) and diff; any diff is a
  bug in a reserved/garbage field.
- Swap-out idempotence: enter area → save → load → save again → SAV
  area payloads for untouched areas byte-identical. Covered with the
  preserved AR0601 record when AR0602 is saved again.
- Version matrix: header table parses all six signature variants from
  synthetic minimal headers.

## 8. Scripted BG2 autosave

`SaveGame(I:Slot)` is a non-blocking action (`GameScript.cpp:929`).
GemRB captures an optional screenshot and passes `int0` and
`mqs=false` to the numbered save iterator on BG2
(`Actions.cpp:6194–6212`, `unhardcoded/bg2/gemrb.ini:157`). The
iterator resolves the name and quick-save bit from `SAVEGAME.2DA`,
checks whether saving is allowed, and overwrites the slot with that
number (`SaveGameIterator.cpp:453–547/573–625`). The guard covers
cutscenes, dialogue, combat, scattered party members, nearby enemies,
and other save restrictions. Slot 0 is `Auto-Save` on the demo disc.

The demo's AR0602 response requires Imoen in the party and
`AR0602:MoveScreen` equal to zero. It sets that variable to one, runs
`SaveGame(0)`, then calls `MoveViewPoint([3802.2769],4)`. The real-disc
route checks that the engine issues the request once, with both party
members present and the dialogue closed.

grb-js calls the injected `Game.onSaveGame(slot, game)` synchronously so
a backend can capture the requested state before the action releases.
An async backend can persist the captured state after the action returns.
The browser stores the numbered GAM/SAV pair atomically in IndexedDB
with the SHA-256 of the installation's `chitin.key` as part of the
slot key. **Resume autosave** restores slot 0 and its saved area
before replacing the live session. Saving requires the party in one
area and a session clear of dialogue, cutscenes, travel and combat.
The rest of GemRB's eligibility checks, named saves and preview
screenshots remain pending.

## 9. Browser save files

**Export save** captures the running campaign and downloads a ZIP
containing `BALDUR.GAM`, `BALDUR.SAV` and an installation manifest.
The manifest carries the browser format version and KEY fingerprint.
**Import save** opens that ZIP against the mounted installation,
validates it and stages its active area before replacing the current
world. Import leaves the autosave slot available separately.
The ZIP is a browser container for the native records. Original
engine save-directory import and WMP state are outside this format.

Live snapshots preserve positions, selection, inventory and worn
slots, globals, actor and area locals, journal, door state and
persisted effects. Actor locals use EFF V2 opcode 187
(`CREImporter.cpp:2539–2579`). CRE slot indices use SLOTTYPE row
order after the fist row (`Interface.cpp:2740–2744`,
`CREImporter.cpp:1129/1943–1988`). The writer rejects inventory
overflow against the native backpack slots. Equipped ITM effects
are re-derived for party members on load. Saved effects use GemRB's
persistence filter (`Effect.cpp:150–175`). For simulated delayed
effects the port carries the otherwise unsaved onset duration in
Parameter6. Original actor effect caster IDs, active movement and
action queues, projectiles, explored fog and store changes remain
outside the saved model. GAM clock precision is whole seconds.

### Active engine: campaign load

`GAMImporter.cpp:76–225` loads the header, NPC roster, globals and journal;
`GetActor` (`:459–503`) resolves an embedded CRE or external CRE, restores
position, area, facing, modal spell and talk count, and marks the actor
persistent. It decodes signed happiness, interaction counters, four quick
weapon and three quick item pairs, three quick spells, kill statistics,
favorite resources and the sound set. A missing slot forces its header to
`0xffff`, and a present slot with header `0xffff` enables header zero
(`GAMImporter.cpp:309–318,352–356,423–452,489–532`). Embedded actor names
use the game's TLK encoding. The BG2 and ToB saved and planar locations
and familiar references are installed from the GAM table
(`GAMImporter.cpp:259–301`).

`loadCampaignTemplate` expects an empty party. `loadSavedGame` takes the
slot's GAM and SAV bytes and its loose WMP for classic BG2. BG2:EE reads
the WMP from the archive and falls back to the installation lookup
(`Interface.cpp:2547–2564`). Both entry points prepare resources before
applying the GAM to a fresh engine. The saved loader validates the active
ARE and the auxiliary talk table before publication. The saved party
uses `JoinParty(actor, JP_SELECT)` for selected actors and the matching
`NPCAreaViewed` party order for its starting area
(`GAMImporter.cpp:158–182`). Item expiry runs after clock and roster
restoration (`GAMImporter.cpp:198–200`).

The SAV resource source implements the cache-directory read path in memory.
Its saved ARE, STO and WMP entries take precedence over installation data.
It inflates the requested entry synchronously on lookup
(`SAVImporter.cpp:44–55`, `SaveGameAREExtractor.cpp:98–127`).
`Game::GetMap` places party members and persistent NPCs on their saved
maps (`Game.cpp:828–844,847–902`). The browser can start a slot with
`?save=<relative slot directory>` from the chosen game installation.
On entry, the party is consolidated and GameControl opens the first selected
PC's area, falling back to slot 1 when nobody is selected. It centers the
viewport through ChangeMap, then applies the saved zoom
(`Interface.cpp:853–876,3573–3594`, `GameControl.cpp:2726–2764`).
The codec keeps the per-PC `viewPos` for round trips. GemRB stores it in
`ignoredFields` (`GAMImporter.cpp:497,873`). Saving a live campaign and the
in-game slot menu remain pending.

PST `var.var` still needs correction: `Interface.cpp:1855–1884` reads 44-byte
records and skips the first, whereas the current disconnected parser uses 40.
