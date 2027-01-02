# ARE area files and their entity records

[Record layout fixtures](../../test/resources/are-entities.test.js) · [Installed-data census](../../test/resources/are-entities.records.test.js) · [The shipped-ARE record census](../../test/resources/are-entities.census.test.js) · [Shop stock](../../test/resources/are-entities.shop.test.js) · [Specification](../index.md) · [Doors](../world/doors.md) · [Fog of war](../world/fog-of-war.md)

Ground truth: `plugins/AREImporter/AREImporter.cpp` (GemRB master). The header
offsets and every record field below are pinned byte-exactly by
[the fixture test](../../test/resources/are-entities.test.js), which writes
each field at the offset this page documents. The strides are re-measured on the
stock **BG2:EE** install (423 areas, all `AREAV1.0`) by
[the census test](../../test/resources/are-entities.records.test.js): a
section's declared extent (offset + count × stride) must land exactly on the next
non-empty section's offset, or on EOF.

## 1. File-level layout

`AREAV1.0` (BG2) or `AREAV9.1` (IWD2, 4-byte coords, extra header).
The header is a fixed preamble plus a **section offset table**; every
section is a fixed-stride array addressed as `offset + idx * stride`.
See the [current reader and writer](../../../engine/src/plugins/AREImporter/AREFormat.js) for the preamble, offset table, entity decoding and serialization.

Preamble (V1.0): signature(8), `WEDResRef`(8), `LastSave`(4) at 0x10,
`AreaFlags`(4) at 0x14, then a seek to the absolute offset **0x48** — the BG1
area-connection fields in between (0x18–0x47, 48 bytes) are skipped, not 0x48
bytes (`AREImporter.cpp:280`). At 0x48: `AreaType` word (`MapEnv`: Out/Day/
Night… — **day/night area swap** appends `N` to the WED resref,
`AREImporter::ChangeMap`), weather words (`WRain/WSnow/WFog/WLightning/
WUnknown`, 2 each, 0x4a–0x53), then the offset table
(`AREImporter.cpp:314–336`), whose **widths alternate**, so the pairs are not
interchangeable:

| Off  | Field                                            | Width |
| ---- | ------------------------------------------------ | ----- |
| 0x54 | `ActorStubOffset`                                | u32   |
| 0x58 | `ActorCount`                                     | u16   |
| 0x5a | `InfoPointsCount`                                | u16   |
| 0x5c | `InfoPointsOffset`                               | u32   |
| 0x60 | `SpawnOffset`                                    | u32   |
| 0x64 | `SpawnCount`                                     | u32   |
| 0x68 | `EntrancesOffset`                                | u32   |
| 0x6c | `EntrancesCount`                                 | u32   |
| 0x70 | `ContainersOffset`                               | u32   |
| 0x74 | `ContainersCount`                                | u16   |
| 0x76 | `ItemsCount`                                     | u16   |
| 0x78 | `ItemsOffset`                                    | u32   |
| 0x7c | `VerticesOffset`                                 | u32   |
| 0x80 | `VerticesCount`                                  | u16   |
| 0x82 | `AmbiCount`                                      | u16   |
| 0x84 | `AmbiOffset`                                     | u32   |
| 0x88 | `VariablesOffset`                                | u32   |
| 0x8c | `VariablesCount`                                 | u32   |
| 0x90 | tiled-object flags (read, unused)                | u32   |
| 0x94 | area `Script`                                    | R8    |
| 0x9c | `ExploredBitmapSize`                             | u32   |
| 0xa0 | `ExploredBitmapOffset`                           | u32   |
| 0xa4 | `DoorsCount`                                     | u32   |
| 0xa8 | `DoorsOffset`                                    | u32   |
| 0xac | `AnimCount`                                      | u32   |
| 0xb0 | `AnimOffset`                                     | u32   |
| 0xb4 | `TileCount`                                      | u32   |
| 0xb8 | `TileOffset`                                     | u32   |
| 0xbc | `SongHeader`                                     | u32   |
| 0xc0 | `RestHeader`                                     | u32   |
| 0xc4 | `NoteOffset` (one extra dword before it for PST) | u32   |
| 0xc8 | `NoteCount`                                      | u32   |
| 0xcc | `TrapOffset`                                     | u32   |
| 0xd0 | `TrapCount`                                      | u32   |
| 0xd4 | `Dream1`                                         | R8    |
| 0xdc | `Dream2`                                         | R8    |

56 reserved bytes close the header, so the **first section starts at 0x11c
(284)** — confirmed on all 423 stock BG2:EE areas, where the earliest non-empty
section begins exactly there.

When any actor embeds a CRE, the blob region starts right after the
explored bitmap (`EmbeddedCreOffset = ExploredBitmapOffset +
ExploredBitmapSize`, `AREImporter.cpp:337`); `creOffset` values inside
stubs address that region **absolutely in the file** — see §3.1.
The `SongHeader` block is **144 B on disk**: `SongList` = **10 dwords**
(`MAX_RESCOUNT`, `core/Map.h:122`), then day `{Ambient1, Ambient2, Volume}`
and night `{Ambient1, Ambient2, Volume}` (80 B), the **reverb** dword the
importer reads next (`AREImporter.cpp:1509–1513`; 0 means
`EFX_PROFILE_REVERB_INVALID`), and 60 filler bytes the writer always emits
(`PutMapAmbients`, `AREImporter.cpp:2511–2525` reserves
`SongList.size() * 4 + 0x68`). Stock AR0600 shows the span exactly:
`songHeader` 3892 → `restHeader` 4036.

The explored bitmap uses one bit per 32×32 fog cell. The ARE writer
preserves the explored bytes. See [fog and exploration](../world/fog-of-war.md)
for mask dimensions and loading rules.

## 2. Verified record strides (BG2 V1.0)

| Section        | Stride       |  Adjacency hits | Notes                                                                                                                |
| -------------- | ------------ | --------------: | -------------------------------------------------------------------------------------------------------------------- |
| Actor stub     | **272 B**    |             337 | GemRB sequential-read length is exactly 272 — the earlier "272 vs 280" open question is **resolved: 272**            |
| InfoPoint      | 196 = `0xC4` |             384 | explicit stride in `GetInfoPoint`                                                                                    |
| Entrance       | 104 B        |             351 | name(32) + pos(4) + face word(2) + 66 B garbage                                                                      |
| Container      | 192 = `0xC0` |             287 | explicit stride in `GetContainer`                                                                                    |
| Door           | 200 = `0xC8` |             156 | `GetDoor` sequential read (`AREImporter.cpp:793–984`), see §3.10                                                     |
| Spawn point    | 200 = `0xC8` |              54 | explicit stride in `GetSpawnPoint`                                                                                   |
| Ground item    | 20 = `0x14`  |             276 | `ReadItem` (Interface.cpp:3231)                                                                                      |
| Vertex         | 4 B          |             396 | 2× i16, shared vertex pool                                                                                           |
| Ambient        | 212 B        |             414 | `GetAmbient` read length                                                                                             |
| Area animation | 76 B         |             236 | `GetAreaAnimation` read length (`AREImporter.cpp:1175–1214`)                                                         |
| Automap note   | 52 B         |       105 (EOF) | `GetAutomapNotes` (BG2 path): pt+strref+2×w+skip40 — always the last section, so it is confirmed by ending at EOF    |
| Rest header    | 228 = `0xE4` | 105 + 318 (EOF) | 32-byte label, 140 modeled bytes and 56-byte tail. See [rest encounters](../world/rest-encounters.md#are-v1-record). |
| Variables      | 84 B         |               1 | name(32) + 8 (type, resreftype) + dword value + 40 reserved (`AREImporter.cpp:1577–1584/2319–2328`)                  |
| Song header    | 144 = `0x90` |             423 | §1: 10 dwords + day + night + reverb + 60 filler                                                                     |
| Tile object    | 104 = `0x68` |               0 | reader stride; **no stock BG2:EE area has one**, so only the fixture pins it                                         |
| Trap           | 28 = `0x1C`  |               0 | `GetTrap` (`AREImporter.cpp:1341–1376`); also absent from stock BG2:EE                                               |

The **adjacency hits** column is the number of stock BG2:EE areas (of 423) in
which that section's `offset + count × stride` lands exactly on the next
non-empty section's offset; `(EOF)` marks the areas where the section is last and
its extent ends exactly at the file end. Every count above is asserted by the
census test, so a wrong stride fails on thousands of records rather than on one
fixture. Two records (tile object, trap) appear in no stock BG2:EE area: their
strides come from the reader alone and are pinned by the synthetic fixture.

The tile object is the one record whose reader and writer disagree upstream:
`PutTiles` (`AREImporter.cpp:2484–2499`) writes `openCount` and `closedCount` as
dwords with a zero dword in each tile-index slot, i.e. 108 = `0x6C` bytes, four
more than `GetTile` consumes (`:1397–1423`). The port mirrors the asymmetry on
purpose — reader `0x68` (`AREFormat.js:947`), writer `0x6C`
(`AREFormat.js:1412–1420`) — and the writer half is pinned by
`packages/engine/test/are-write.test.js:347`. Consequence: a tile record written
by GemRB reads back four bytes short per record, so only its count survives a
round-trip.

`ReadRegion(bbox, asPoints=true)` converts max-coords → `x,y,w,h`
(`w -= x; h -= y`, `core/Streams/DataStream.cpp:99`). All polygons reference
the shared vertex pool: `VerticesOffset + firstVertex * 4`.

## 3. Entity records

### 3.1 Actor stub (272 B, `GetActor` AREImporter.cpp:1032)

Sequential read (BG2): name `ieVariable`(32), pos(4), destination(4),
flags dword, `spawned` word, `maybeStar` byte, `difficultyMargin` byte
(BG2 padding / iwd2 align), skip 4 (anim), `orientation` dword,
`removalTime` dword, `maxDistance` word (hunting range), skip 2 (follow
range), `schedule` dword (appearance bits), `talkCount` dword,
dialog resref(8), scripts in **file order** `[OVERRIDE, GENERAL, CLASS,
RACE, DEFAULT, SPECIFICS, SCR_AREA?]`… careful: the read order is
`OVERRIDE, GENERAL, CLASS, RACE, DEFAULT, SPECIFICS, CRE-resref` — the
7th resref is the **CRE file**, then `creOffset`(4), `creSize`(4), then
altName(32) + skip 96. (For V9.1: SCR_AREA resref + skip 120.)
That seventh script goes to slot 1 of the creature (`AREImporter.cpp:1081–1089`). In IWD2 it is the one that keeps hidden groups waiting
until a global calls them, so it must be set on loading and written on saving (AREASCRIPT-1).

Embedded CRE rule: `embedded = creOffset != 0 && !(flags & AF_CRE_NOT_LOADED)`
→ `SliceStream(str, creOffset, creSize, true)` slices `creOffset` as an
**absolute offset in the ARE file** (`core/Streams/SlicedStream.cpp:82`;
`startpos` is absolute in the parent, the 4th arg is `preservepos`).
The original `AR0601` and `AR0500` templates keep bit 0 set on every
actor observed. In that form, `creResRef` loads from BIF/override.
Saved AREs can embed the live CRE records.

The active boot cache now slices embedded CREs at their absolute ARE offsets,
prepares their dependencies and passes the decoded creature to the same
`importCreature` implementation. The area mount uses that record rather than
substituting an external CRE. A synthetic serialized ARE with an embedded
corpse and deliberately missing external resource pins the full cache path.
`AF_NAME_OVERRIDE` (8): use
stub name as script name. Post-load overrides applied to the CRE actor:
pos, destination/home, `maxWalkDistance`, `Spawned`, `appearance=schedule`,
script slots 0–7 (`SetScript`), dialog, orientation, `TalkCount`,
`Timers.removalTime`; finally `RefreshEffects()` (`Map::InitActors`
then adds via `map->AddActor(act, false)`).

The active importer now applies destination/home, walk radius, spawned state,
schedule, name override, facing, talk count and removal time before refreshing
effects (`AREImporter.cpp:1114–1171`). A nonempty `NONE` script ref must reach
`SetScript` to clear a CRE script slot; skipping it incorrectly kept the old
script active. IWD2-specific flag/difficulty handling remains outside this BG2
slice.

ARE flag bits (BG2): bit0 `AF_CRE_NOT_LOADED`, bit3 `AF_NAME_OVERRIDE`;
IWD2 adds `AF_SEEN_PARTY/AF_INVULNERABLE/AF_ENABLED`.

When an actor stub supplies `embeddedCre` bytes to the ARE writer,
the writer clears `AF_CRE_NOT_LOADED` and computes the new absolute
offset and size. It lays out the CREs before the stubs, as in
`AREImporter.cpp:2199–2215`.

### 3.2 InfoPoint (`GetInfoPoint` :536, stride 0xC4)

name(32), type word, bbox region(8, asPoints), vertexCount word,
firstVertex dword, triggerValue dword, cursor dword, destination ResRef(8),
entrance `ieVariable`(32), flags dword, overhead strref, trapDetectDiff,
trapRemDiff, trapped, trapDetected (4× word), trap launchPoint(4),
key ResRef(8), script ResRef(8); then **BG2**: walk-to point(4) + skip 36.
then the `GFFlags::INFOPOINT_DIALOGS` tail — wav resref, talkPos, dialogName
strref, dialog resref — in the **last 24 bytes** of the record
(`AREImporter.cpp:594–603`, `:676–685`). Which games take it is GemRB's own
dispatch: `HasInfopointDialogs = 1` in the `bg2ee` profile, so a BG2:EE record is
the full 196 B, while classic BG2 (`= 0`) reads only the first 172 and the stride
skips the remaining 24. Polygon: `vertexCount ≤ 1` → approx bbox
`(usePoint.x-7, usePoint.y-5, 16×12)`; `== 2` is treated as corrupt
(error/fatal); otherwise read N vertices and compute the real bbox.
`cursor == IE_CURSOR_DOOR(21)` is remapped to `IE_CURSOR_PASS`.
The `type` word is the `ScriptableType` (`core/Scriptable/Scriptable.h:106–114`):
1 `ST_PROXIMITY` (trap region), 2 `ST_TRIGGER` (info/trap region), 3
`ST_TRAVEL` (travel trigger) — `InfoPoint::dump` labels them "Trap Region",
"InfoPoint Region" and "Travel Region" (`InfoPoint.cpp:213–256`). There is no
`IE_INFOPOINT_*` constant upstream. Flags include `INFO_DOOR` (door-linked —
`Door::UpdateDoor` toggles it so the cursor changes when the door opens).

**Runtime lock and dump law (verified 2026-11-26):** `TryBashLock` and
`TryPickLock` are intentional empty overrides (`InfoPoint.h:32–33`): regions
have no lock and these calls must neither inspect nor mutate the actor.
`InfoPoint::dump` (`InfoPoint.cpp:213–256`) selects InfoPoint/Trap/Travel/
Unsupported headings, formats every `Point` as `(x, y)`
(`Region.h:259–262`), prints `TrapDetected` numerically and `Trapped` as
Yes/No, then the type-specific payload, script/key/dialog and deactivated/
active flags. `packages/engine/test/info-point.test.js` pins each branch and
the exact Point output.

### 3.3 Container (`GetContainer` — `AREImporter.cpp:694`, stride 0xC0)

name(32), pos(4), type word, lockDiff word, flags dword, trapDetect/
trapRem/trapped/trapDetected (4× word), launchPoint(4), bbox(8 asPoints),
itemIndex dword, itemCount dword, **trap script ResRef(8)**, firstVertex
dword, vertexCount word + unknown word (trigger range), skip 32 (owner
scriptname), key ResRef(8), skip 4 (break difficulty), openFail strref,
14 reserved dwords. Items: `ItemsOffset + itemIndex*0x14` — `ReadItem` =
resref(8) + expired word + charges[3] + flags dword. Vertices like IP.
**Ground pile = type 4**, zero vertices, invalid bbox → the 16×12 box.
Flags (docs/en/Engine/Containers.txt): 1=locked, 8=script not removed on
trigger, 0x20=disabled (polygon active, container inaccessible). The shipped
witness is BG2:EE `AR0706`: five containers whose `itemCount` runs 2+2+1+1+1
and whose `itemIndex` values tile its seven-entry table exactly once
([shop stock test](../../test/resources/are-entities.shop.test.js)).

### 3.4 Spawn point (`GetSpawnPoint` — `AREImporter.cpp:987`, stride 0xC8)

name(32), pos(4), CRE resrefs ×10 (80), creatureCount word, difficulty
word, spawningFrequency word (`0 → 1`!), method word (`SPF_NOSPAWN`/
`SPF_WAIT`/`SPF_BGT`…), `sduration` dword (despawn time), `rwdist`
word (hunting walk), `owdist` word (follow), `Maximum` word, `Enabled`
word, `appearance` dword, DayChance word, NightChance word, 14 reserved
dwords. Runtime normalization, activation, and re-arming are specified in
[area spawn points](../world/area-spawns.md).

### 3.5 Entrance (`AREImporter.cpp:1558`, 104 B)

name(32), pos(4), face word, 66 B of garbage (preserved for save round-trip
as `IgnoredGarbage` — we must **store raw bytes** to re-save saves that
match the original).

### 3.6 Ambient (`AREImporter.cpp:1216`, 212 B)

name 32 raw, origin(4), radius word, pad 2, pitchVariance dword,
gainVariance word, gain word, sound resrefs ×10 (80), soundCount word,
pad 2, interval dword (×1000 ms), intervalVariance dword (×1000 ms),
appearance dword (schedule/day-night bits), flags dword, skip 64.
Audio mock keeps these as data + logs playback.

### 3.7 Area animation (`AREImporter.cpp:1175`, 76 B)

name(32), pos(4), appearance dword, BAM resref(8), sequence word, frame
word, **flags dword** (0x34; `ReadEnum` of a `uint32_t` enum), **height i16**
(0x38; `ieWordSigned`, `ANI_PRI_*` priority bands), transparency word,
startFrameRange word, startchance byte (0x3e), skipcycle byte (0x3f) — the read
order is startchance _then_ skipcycle, the struct declares them the other way
round — palette ResRef(8), a dword that upstream calls unknown and that is the
size of a [film](../presentation/map-rendering.md#films-areafilm-1). Record-relative offsets:
flags 52, height 56, transparency 58, startFrameRange 60.

**The live order is not the file order, and it is not stable across loads.**
`GetAreaAnimation` hands each record to `Map::AddAnimation` as it reads it
(`AREImporter.cpp:1217`), and that insert is an ordering pass (`Map.cpp:1570–1580`):
scan from the front, stop at the first element whose `GetHeight()` is _not_ smaller,
insert there. A height already in the list therefore lands **before** its equals, so a
run of equal heights comes out reversed with respect to the file, and a shipped ARE that
is not height-sorted (AR0602: 30 records starting with twelve `BUBBLES2`) is re-sorted on
load. `GetHeight()` is the record's `height` except for a `Background` record
(`0x100`), which answers `ANI_PRI_BACKGROUND` = -9999 (`AreaAnimation.h:18`,
`AreaAnimation.cpp:124–127`) — one bucket ahead of every real height, negatives included.
`PutAnimations` writes the live order back (`:2282–2314`), so the next load reverses those
runs again: the order **flips every load and back every second one** (period 2), which is
upstream's own behaviour, not a save bug (round 43 measured 14/14 against a transcription
of the loop over three real cycles —
[audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-round43-area-animation-order-2026-12-16.md), pin
`r2137-round43-area-animation-order.test.js`). `UseAsLibrary` skips the pass entirely
(`Map.cpp:1570`, `push_back`).

### 3.8 Automap notes (`AREImporter.cpp:1253`, 52 B)

point(4), strref, location word, color word, 40 B reserved (BG2 editable
builtin notes). PST:EE uses this record too. Classic PST has a 532-byte one
(two point dwords, 500 bytes of text, a readonly dword, five unknown dwords) and an extra
header dword before `NoteOffset`: [map notes](../world/exploration.md#map-notes-and-the-area-map).

### 3.9 Rest header

Use the [228-byte rest record](../world/rest-encounters.md#are-v1-record) at the offset stored at 0xC0 in V1.0. The pointer includes the label. The [encounter algorithm](../world/rest-encounters.md#encounter-decision-and-state-transitions) chooses the timing and placement rules by game feature.

### 3.10 Door (`GetDoor` — `AREImporter.cpp:793`, stride `0xC8` = 200)

BG2 V1.0 field table (offsets are record-relative; `AREImporter.cpp:793–984`):

| Off     | Field                                                                                      | Notes                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0       | longName `ieVariable` 32 B                                                                 | → `Door->scriptName` via `SetName`/`MakeVariable` (`ie_types.h:198–211`): whitespace stripped, ≤ 32 B, **case preserved**                                                                                                                                                                                                                                                                                                        |
| 32      | shortName ResRef 8 B                                                                       | → `Door->name`                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 40      | flags u32                                                                                  | `DOOR_OPEN 1, LOCKED 2, RESET 4, DETECTABLE 8, BROKEN 16, CANTCLOSE 32, LINKED 64, SECRET 128, FOUND 256, TRANSPARENT 512, KEY 1024, SLIDE 2048` (`Door.h:24–34`); **outdoor area forces TRANSPARENT** (`AREImporter.cpp:836`)                                                                                                                                                                                                   |
| 44/48   | openFirstVertex u32 / openVerticesCount u16                                                | open polygon → shared vertex pool (world coords)                                                                                                                                                                                                                                                                                                                                                                                 |
| 50/52   | closedVerticesCount u16 / closedFirstVertex u32                                            | closed polygon, same pool                                                                                                                                                                                                                                                                                                                                                                                                        |
| 56–70   | openedBBox 4×i16                                                                           | second corner **absolute** (not relative)                                                                                                                                                                                                                                                                                                                                                                                        |
| 64–78   | closedBBox 4×i16                                                                           | same                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 72–84   | openFirstImpeded u32, openImpededCount u16, closedImpededCount u16, closedFirstImpeded u32 | **SearchmapPoint cell indices** into the vertex pool (`:926–939`)                                                                                                                                                                                                                                                                                                                                                                |
| 84/86   | hp / ac u16                                                                                | `Door->Health/AC`                                                                                                                                                                                                                                                                                                                                                                                                                |
| 88/96   | open/close sound ResRef 8 B                                                                |                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 104     | cursor u32                                                                                 |                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 108–114 | trapDetect, trapRemoval, trapped, trapDetected u16                                         | detect/remove difficulties and the two trap flags — not coordinates                                                                                                                                                                                                                                                                                                                                                              |
| 116     | launch point i16 ×2                                                                        | `:838` (trap fires from here with the door's script)                                                                                                                                                                                                                                                                                                                                                                             |
| 120     | keyResRef 8 B                                                                              |                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 128     | script ResRef 8 B                                                                          | stored; door scripts unticked in our port (deviation)                                                                                                                                                                                                                                                                                                                                                                            |
| 136     | discovery difficulty u32                                                                   | → `Door->discoveryDifficulty`                                                                                                                                                                                                                                                                                                                                                                                                    |
| 140     | **lock removal difficulty u32**                                                            | → `Door->LockDifficulty` (`:981`) — the `TryBashLock`/`TryPickLock` gate                                                                                                                                                                                                                                                                                                                                                         |
| 144/148 | toOpen[0], toOpen[1] POINT                                                                 | where the door opens **to** (actors get moved there); `Door::GetClosestApproach` picks the nearer by plain hypot (`Door.cpp:352–361`)                                                                                                                                                                                                                                                                                            |
| 152     | openStrRef u32                                                                             | `0 → 0xffffffff` rewrite for non-library areas (`:977`) → `Door::openFailureText`                                                                                                                                                                                                                                                                                                                                                |
| 156     | LinkedInfo: **32 B `ieVariable` on BG2**, 24 B on PST/IWD2                                 | linked InfoPoint **by name**; the IP gets `INFO_DOOR` so its cursor opens only when the door opens — decoded to `Door::linkedInfo` and **linked** (`Door::UpdateDoor`, `Door.cpp:91–98`; `mechanics/world/doors.md` §2). The 24-byte form applies when `AutomapINI` is set or the file is V9.1 (`AREImporter.cpp:865–881`); BG2 and BG2:EE both leave `AutomapINI = 0` (`unhardcoded/bg2/` and `unhardcoded/bg2ee/gemrb.ini:80`) |
| 188     | name strref u32                                                                            | `Door->nameStrRef` — at **180** in the 24-byte linkedInfo variant                                                                                                                                                                                                                                                                                                                                                                |
| 192     | dialog ResRef 8 B                                                                          | `:983`; at **184** in the 24-byte variant. The AUTOMAP_INI path then seeks 8 more bytes, which is what keeps the stride at 200 for both layouts                                                                                                                                                                                                                                                                                  |

Door **state** (open/closed tile sets) lives in WED door entries, not the ARE
record — the record adds traps/key/sounds/lock and the `toOpen` waypoints.
The searchmap repaint runs the real
`Door::UpdateDoor` law (`Door.cpp:65–101`): ARE boot re-applies the WED state with
`door.setDoorOpen(Boolean(door.isOpen()), false, 0)` (`AREImporter.js:718`,
`AREImporter.cpp:417–419`; `addTrigger` is the fourth parameter and defaults to
true), which runs `Door.updateDoor` → `Door.impedeBlocks` (`Door.js:449–459`) →
`TileProps.paintSearchMap(point, (querySearchMap(point) & 207) | pmdflags)`.
`207` is NOTDOOR (ACTOR|AREAMASK), so the actor stamps survive the repaint;
`pmdflags` is `DOOR_IMPASSABLE` (32) for a TRANSPARENT door and
`DOOR_OPAQUE|DOOR_IMPASSABLE` (48) otherwise. The other cell set gets
`IMPASSABLE` (0), and the linked InfoPoint is flagged `INFO_DOOR` (2048).
Values pinned in `packages/engine/test/door-verify.test.js:76–139`. Full law:
`mechanics/world/doors.md`.

Demo census: the classic BG2 demo's AR0700 is an outdoor area and ships 8 doors
— every one carries TRANSPARENT (512) because the _area_ is outdoor (`AT_OUTDOOR`
sets `doorFlags |= DOOR_TRANSPARENT`, `AREImporter.cpp:836`), not because of any
door bit. All have `toOpen[0] === toOpen[1]` (`openBBox` read twice,
`AREImporter.cpp:865–881`), hp 0, and `Door0708` is the only one at 578
(512|64|2 = TRANSPARENT|LINKED|LOCKED, lock difficulty 60) — the bash/lock test
target; the other six are 576 (512|64) and `Door0709` is 512. Each carries a
`Tran070N` `linkedInfo` that names an InfoPoint record; the case need not match
(`TRAN0702` links `Tran0702`).

Stock BG2:EE ships a **different** AR0700 and the demo numbers must not be
carried across: 10 doors, `Door0708` at 576 with lock difficulty 60 (LOCKED is
not set), an extra `Door0710` at 512, and `Dooroh63` at 514 with lock difficulty
100 and the only `openFailureText` different from `0xffffffff` (23169). Both
censuses are pinned by the tests below, so a re-pack that renumbers doors fails
loudly instead of silently changing this paragraph.

The GemRB-demo fixture `ar0100.are` ships one door ("Swirldoor", flags 512,
`closedBBox` 350,150,10×10, `toOpen` 533,360, `openFailureText` 0xffffffff,
`openSound` SPELL_02, closed impede cells non-empty); it is read straight from
the repository fixture, so that row is checked in every run. Model + BashDoor
law: `mechanics/scripting/bcs-interpreter.md` §13; open/close state machine:
`mechanics/world/doors.md`.

## 4. Port mapping (GemRB.js)

[AREFormat.js](../../../engine/src/plugins/AREImporter/AREFormat.js) exposes parseAre for the header, parseAreEntities for section records, actorCreBytes for embedded creatures and serializeAre for writing. The [area importer](../../../engine/src/plugins/AREImporter/AREImporter.js) connects entity data to [Map](../../../engine/src/core/Map.js). Offsets are recomputed on write. The serializer preserves selected raw fields, with explicit exceptions including the rest label and extension. Compare [writer tests](../../../engine/test/are-write.test.js) and [real-data checks](../../../engine/test/are-write-real.test.js).

The page's own numbers are pinned by
[the fixture test](../../test/resources/are-entities.test.js) — the header
field table, the per-record field offsets, the stride of every decoded section,
the door's two linkedInfo layouts and the info-point bbox branches — and by
[the installed-data census](../../test/resources/are-entities.records.test.js) —
the shipped `ar0100.are` door row, the 423 areas, the 0x11c first-section rule,
the stride adjacency counts, BG2:EE's own 10-door AR0700 (which differs from the
demo's, above) and, behind `GRB_TEST_DATA=1`, the demo's 8-door AR0700 census.

## 5. Known open questions (track in issue notes, not blockers)

- 66 B entrance garbage + 40 B note reserved + 56 B spawn reserved: keep
  raw; original saves byte-identical.
- V9.1 (IWD2) variants only when IWD2 support starts — all our specs are
  V1.0/BG2.

## 4. Runtime automap notes + cursor

Pinned by `batch299-map-cursor-notes.test.js`. The loaded automap notes live in
`Map.mapnotes`; `AddMapNote(point, note)` (`Map.cpp:277–282`) replaces any
**editable** note at the point then appends the note anchored there (`Pos`),
while `RemoveMapNote(point)` (`Map.cpp:284–292`) drops only the first editable
note — readonly notes survive. `GetCursor(p)` (`Map.cpp:1072–1084`) returns
`IE_CURSOR_INVALID` for unexplored points, else blocked/walk/travel from the
searchmap `PASSABLE|TRAVEL` bits.
