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
4. core->CompressSave(path)         # cache .ARE/.STO → slot .SAV (AREs
                                    # compressed, others stored raw; .TOT/.TOH
                                    # last — ARE save updates them)
5. core->WriteGame(path)            # Game object → .GAM
6. portraits + preview BMPs via ImageWriter
```

Load mirrors it: read GAM → party/NPCs/journal/globals →
`ChangeMap(CurrentArea)` → swap-in ARE from SAV → spawn actors →
`ResolveItemExpiry()`.

## 3. SAV V1.0 archive (verified — trivially portable)

```
"SAV V1.0"(8)
entries until EOF:
  dword fnlen                 # name length incl. NUL
  char[fnlen] name            # e.g. "ar0601.are" (load lowercases)
  dword declen                # decompressed length
  dword complen               # stored length
  byte[complen] data          # zlib stream when compressed (ARE/STO),
                              # verbatim bytes otherwise (complen==declen)
```

Load streams entries one at a time; **.ARE entries are only registered**
(`registerLocation(name, position)`) and sliced lazily when the map is
actually entered — the whole save is never inflated up front. Port with
`node:zlib`/`DecompressionStream` (verify zlib vs raw-deflate header
against a real save early).

## 4. GAM format

Signatures (`GAMImporter.cpp:26-56`): `GAMEV0.0` GemRB native,
`GAMEV2.0` BG2-SOA, `GAMEV2.1` TOB, `GAMEV1.0` BG1, `GAMEV2.2` IWD2,
`GAMEV1.1` IWD/PST. **PCSize** (party record stride): BG family `0x160`,
PST `0x168`, IWD `0x180`, IWD2 `0x340`; GemRB-native uses the IWD2-style
extended quick-slot layout.

Header (`LoadGame` :84, order verified):

```
GameTime dword
WhichFormation word + formations[3] word
PartyGold dword | NPCAreaViewed word | WeatherBits word
PCOffset d, PCCount d, [BG2: 8B skip], NPCOffset d, NPCCount d,
GlobalOffset d, GlobalCount d, CurrentLink d,
JournalCount d, JournalOffset d,
BG2 branch: MazeOffset d, Reputation d, KillVarsOffset/Count d,
            FamiliarsOffset d, 64B skip, …
TOB/other branch: Reputation d, ControlStatus d, Expansion d,
            FamiliarsOffset d, SavedLocOffset/Count d
RealTime d, PPLocOffset/Count d, [EE: zoomLevel], [FamiliarOwner]
```
(GemRB's per-version `if` soup is the original header's version drift —
port as one versioned table, not branches.)

**Party record (PC/NPC, stride PCSize)** — fields verified:

```
selected w, partyOrder w,
offsetToCRE d, creSize d,          # SliceStream(absolute offset, size) →
creResRef r8                       #   a full standalone CRE blob
orientation d, areaResRef r8, pos Point(4), viewPos Point(4),
modalState d (Modal.ids),
happiness w, interactCounters 4×dword,
BG2 layout: quick weapons 4+4 w, headers, quickSpells 3×r8,
            quickItems 3+3 w, QSlots …
PST: 5 quick item pairs; GemRB/IWD2: full quickbar (weapons 4+4, spells
     MAX_QSLOTS=9 + bookType bytes, items 3+3, bard songs merged, QSlots)
name ieVariable(32), talkCount d
```
The **CRE blob is the actor's complete state** (stats, inventory,
effects, script slots, animation…) — GAM only stores the envelope; CRE
V1.0 decode (the next big port after ARE entities) is the hard
dependency of save/load. `JoinParty(actor, JP_SELECT)`,
`CurrentArea = area of PC where InParty-1 == NPCAreaViewed`.

Other blocks (offset+count, all verified):

- **Globals / KAPUTZ**: 84 B records — `name(32)`, skip 8 (type,
  resreftype), `value d`, 40 reserved. `locals[name]=value`. Empty
  count → load defaults from `var.var` (`LoadInitialValues("GLOBAL")`).
- **Journal**: 12 B — `strRef d, gameTime d, chapter b, unknown09 b,
  section b, group b`.
- **Familiars**: 9× resref (BG2). **Beasts**: bestiary byte array
  (beasts.2da sized).
- **SavedLoc / PPLoc**: 12 B `GAMLocationEntry{areaResRef r8, pos Point}`
  — spell _Gate Door_/planar travel markers.
- **Maze**: PST only, `MAZE_ENTRY_COUNT × MAZE_ENTRY_SIZE + header`.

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

## 6. Port mapping

| GemRB              | grb-js                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SaveGameIterator   | `packages/sim/src/save.js` (orchestrates; fs-free: takes a `SaveWriter` interface — `node:fs` adapter outside sim, `IndexedDB`/File API adapter in web) |
| SAVImporter        | `packages/core/src/formats/sav.js` (read/lazy-slice; write via injected compressor)                                                                     |
| GAMImporter        | `packages/core/src/formats/gam.js` (decode) + writer in the same file (round-trip is the test)                                                          |
| SwapoutArea        | `packages/sim/src/area-swap.js` (ARE entities writer — same module as the ARE-entities spec's test-writer)                                              |
| WriteGame/PutActor | depends on CRE V1.0 codec (`packages/core/src/formats/cre.js`)                                                                                          |

## 7. Tests

- SAV reader/writer round-trip with synthetic entries (zlib + raw mix).
- GAM round-trip: build a `Game` fixture (2 PCs with synthetic CREs from
  our CRE writer, globals, journal) → write → read → deep-equal
  **excluding** known GemRB normalization (item expiry rebase).
- Byte-identity stretch: decode + re-encode a _user-provided_ save
  (never committed — fixture path gitignored) and diff; any diff is a
  bug in a reserved/garbage field.
- Swap-out idempotence: enter area → save → load → save again → SAV
  entries for untouched areas byte-identical.
- Version matrix: header table parses all six signature variants from
  synthetic minimal headers.
