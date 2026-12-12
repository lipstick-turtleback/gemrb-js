# Spec: ARE area files and their entity records

Ground truth: `plugins/AREImporter/AREImporter.cpp` (GemRB master) plus
strides **measured against real BG2 data** (`AR0601`, `AR0500` from the demo
install). Status: verified this round by reading the importer end-to-end.

## 1. File-level layout

`AREAV1.0` (BG2) or `AREAV9.1` (IWD2, 4-byte coords, extra header).
The header is a fixed preamble plus a **section offset table**; every
section is a fixed-stride array addressed as `offset + idx * stride`.
Our `packages/core/src/formats/are.js` already decodes the preamble +
offsets; entity decoding is the next port.

Preamble (V1.0): signature(8), `WEDResRef`(8), `LastSave`(4),
`AreaFlags`(4), 0x48 bytes of BG1 link fields (skipped), `AreaType`
(`MapEnv`: Out/Day/Night… — **day/night area swap** appends `N` to the WED
resref, `AREImporter::ChangeMap`), weather words (`WRain/WSnow/WFog/
WLightning/WUnknown`, 2 each), then the offset table:
`ActorStubOffset`,
`ActorCount`, `InfoPointsOffset/Count`, `SpawnOffset/Count`,
`EntrancesOffset/Count`, `ContainersOffset/Count`, `ItemsOffset/Count`,
`VerticesOffset/Count`, `AmbiOffset/Count`, `VariablesOffset/Count`,
(tiled-object flags — skipped), area `Script` resref,
`ExploredBitmapSize/Offset`, `DoorsOffset/Count`, `AnimOffset/Count`,
`TileOffset/Count`, `SongHeader`, `RestHeader`, `NoteOffset/Count`,
`TrapOffset/Count`, `Dream1/Dream2` resrefs, 56 reserved bytes.
When any actor embeds a CRE, the blob region starts right after the
explored bitmap (`EmbeddedCreOffset = ExploredBitmapOffset +
ExploredBitmapSize`, `AREImporter.cpp:346`); `creOffset` values inside
stubs address that region **absolutely in the file** — see §3.1.
The `SongHeader` block is 80 B: `SongList` = **10 dwords** (`MAX_RESCOUNT`,
`core/Map.h:122`), then day `{Ambient1, Ambient2, Volume}` and night
`{Ambient1, Ambient2, Volume}`.

The explored bitmap uses one bit per 32×32 fog cell. The ARE writer
preserves the explored bytes. See [fog and exploration](../world/fog-of-war.md)
for mask dimensions and loading rules.

## 2. Verified record strides (BG2 V1.0)

| Section        | Stride       | Notes                                                                                                     |
| -------------- | ------------ | --------------------------------------------------------------------------------------------------------- |
| Actor stub     | **272 B**    | GemRB sequential-read length is exactly 272 — the earlier "272 vs 280" open question is **resolved: 272** |
| InfoPoint      | 196 = `0xC4` | explicit stride in `GetInfoPoint`                                                                         |
| Entrance       | 104 B        | name(32) + pos(4) + face word(2) + 66 B garbage                                                           |
| Container      | 192 = `0xC0` | explicit stride in `GetContainer`                                                                         |
| Door           | 200 = `0xC8` | `GetDoor` sequential read (`:802–993`), see §3.10                                                         |
| Spawn point    | 200 = `0xC8` | explicit stride in `GetSpawnPoint`                                                                        |
| Ground item    | 20 = `0x14`  | `ReadItem` (Interface.cpp:3229)                                                                           |
| Vertex         | 4 B          | 2× i16, shared vertex pool                                                                                |
| Ambient        | 212 B        | `GetAmbient` read length                                                                                  |
| Area animation | 76 B         | `GetAreaAnimation` read length                                                                            |
| Automap note   | 52 B         | `GetAutomapNotes` (BG2 path): pt+strref+2×w+skip40                                                        |
| Rest header    | 196 B        | strref×10 + cre×10 + words (see §4)                                                                       |
| Variables      | 84 B         | name(32) + 8 (type, resreftype) + dword value + 40 reserved (`AREImporter.cpp:1586–1593/2328–2337`)       |

`ReadRegion(bbox, asPoints=true)` converts max-coords → `x,y,w,h`
(`w -= x; h -= y`, `core/Streams/DataStream.cpp:99`). All polygons reference
the shared vertex pool: `VerticesOffset + firstVertex * 4`.

## 3. Entity records

### 3.1 Actor stub (272 B, `GetActor` AREImporter.cpp:1041)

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
effects (`AREImporter.cpp:1123–1180`). A nonempty `NONE` script ref must reach
`SetScript` to clear a CRE script slot; skipping it incorrectly kept the old
script active. IWD2-specific flag/difficulty handling remains outside this BG2
slice.

ARE flag bits (BG2): bit0 `AF_CRE_NOT_LOADED`, bit3 `AF_NAME_OVERRIDE`;
IWD2 adds `AF_SEEN_PARTY/AF_INVULNERABLE/AF_ENABLED`.

When an actor stub supplies `embeddedCre` bytes to the ARE writer,
the writer clears `AF_CRE_NOT_LOADED` and computes the new absolute
offset and size. It lays out the CREs before the stubs, as in
`AREImporter.cpp:2208–2224`.

### 3.2 InfoPoint (`GetInfoPoint` :545, stride 0xC4)

name(32), type word, bbox region(8, asPoints), vertexCount word,
firstVertex dword, triggerValue dword, cursor dword, destination ResRef(8),
entrance `ieVariable`(32), flags dword, overhead strref, trapDetectDiff,
trapRemDiff, trapped, trapDetected (4× word), trap launchPoint(4),
key ResRef(8), script ResRef(8); then **BG2**: walk-to point(4) + skip 36.
(PST additionally: wav, talkPos, dialogName, dialog resref — `INFOPOINT_
DIALOGS` games only.) Polygon: `vertexCount ≤ 1` → approx bbox
`(usePoint.x-7, usePoint.y-5, 16×12)`; `== 2` is treated as corrupt
(error/fatal); otherwise read N vertices and compute the real bbox.
`cursor == IE_CURSOR_DOOR(21)` is remapped to `IE_CURSOR_PASS`.
Types: 1 entrance, 2 container?, 3 info (overhead text on hover),
4 exit… (`IE_INFOPOINT_*`); flags include `INFO_DOOR` (door-linked —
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

### 3.3 Container (`GetContainer` :703, stride 0xC0)

name(32), pos(4), type word, lockDiff word, flags dword, trapDetect/
trapRem/trapped/trapDetected (4× word), launchPoint(4), bbox(8 asPoints),
itemIndex dword, itemCount dword, **trap script ResRef(8)**, firstVertex
dword, vertexCount word + unknown word (trigger range), skip 32 (owner
scriptname), key ResRef(8), skip 4 (break difficulty), openFail strref,
14 reserved dwords. Items: `ItemsOffset + itemIndex*0x14` — `ReadItem` =
resref(8) + expired word + charges[3] + flags dword. Vertices like IP.
**Ground pile = type 4**, zero vertices, invalid bbox → the 16×12 box.
Flags (docs/en/Engine/Containers.txt): 1=locked, 8=script not removed on
trigger, 0x20=disabled (polygon active, container inaccessible).

### 3.4 Spawn point (`GetSpawnPoint` :996, stride 0xC8)

name(32), pos(4), CRE resrefs ×10 (80), creatureCount word, difficulty
word, spawningFrequency word (`0 → 1`!), method word (`SPF_NOSPAWN`/
`SPF_WAIT`/`SPF_BGT`…), `sduration` dword (despawn time), `rwdist`
word (hunting walk), `owdist` word (follow), `Maximum` word, `Enabled`
word, `appearance` dword, DayChance word, NightChance word, 14 reserved
dwords. Runtime normalization, activation, and re-arming are specified in
[area spawn points](../world/area-spawns.md).

### 3.5 Entrance (:1567, 104 B)

name(32), pos(4), face word, 66 B of garbage (preserved for save round-trip
as `IgnoredGarbage` — we must **store raw bytes** to re-save saves that
match the original).

### 3.6 Ambient (:1225, 212 B)

name 32 raw, origin(4), radius word, pad 2, pitchVariance dword,
gainVariance word, gain word, sound resrefs ×10 (80), soundCount word,
pad 2, interval dword (×1000 ms), intervalVariance dword (×1000 ms),
appearance dword (schedule/day-night bits), flags dword, skip 64.
Audio mock keeps these as data + logs playback.

### 3.7 Area animation (:1184, 76 B)

name(32), pos(4), appearance dword, BAM resref(8), sequence word, frame
word, flags word, height byte (`ANI_PRI_*`), transparency word,
startFrameRange word, startchance byte, skipcycle byte, palette ResRef(8),
unknown dword.

### 3.8 Automap notes (:1262, 52 B)

point(4), strref, location word, color word, 40 B reserved (BG2 editable
builtin notes).

### 3.9 Rest header (:522, 196 B)

Strref×10 (40), CreResRef×10 (80), CreatureNum word, Difficulty word,
Duration dword, RandomWalkDistance word, FollowDistance word, Maximum word,
Enabled word, DayChance word, NightChance word, 14 reserved dwords.
Used by `Map::CheckRestInterruptsAndPassTime` (Map.cpp:2944): on rest, roll
day/night chance, spawn CREs until `sum(difficulty) ≥ partyLevel *
RestHeader.Difficulty`, advance time in hour-chunks.

### 3.10 Door (`GetDoor` :802, stride `0xC8` = 200)

BG2 V1.0 field table (offsets are record-relative; `AREImporter.cpp:802–993`):

| Off     | Field                                           | Notes                                                                                                                                                                                                                                  |
| ------- | ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0       | longName `ieVariable` 32 B                      | → `Door->scriptName` via `SetName`/`MakeVariable` (`ie_types.h:198–209`): whitespace stripped, ≤ 32 B, **case preserved**                                                                                                              |
| 32      | shortName ResRef 8 B                            | → `Door->name`                                                                                                                                                                                                                         |
| 40      | flags u32                                       | `DOOR_OPEN 1, LOCKED 2, RESET 4, DETECTABLE 8, BROKEN 16, CANTCLOSE 32, LINKED 64, SECRET 128, FOUND 256, TRANSPARENT 512, KEY 1024, SLIDE 2048` (`Door.h:24–35`); **outdoor area forces TRANSPARENT** (`:846`)                        |
| 44/48   | openFirstVertex u32 / openVerticesCount u16     | open polygon → shared vertex pool (world coords)                                                                                                                                                                                       |
| 50/52   | closedVerticesCount u16 / closedFirstVertex u32 | closed polygon, same pool                                                                                                                                                                                                              |
| 56–70   | openedBBox 4×i16                                | second corner **absolute** (not relative)                                                                                                                                                                                              |
| 64–78   | closedBBox 4×i16                                | same                                                                                                                                                                                                                                   |
| 72–82   | open/closed impeded first+count                 | **SearchmapPoint cell indices** into the vertex pool (`:941–955`)                                                                                                                                                                      |
| 84/86   | hp / ac u16                                     | `Door->Health/AC`                                                                                                                                                                                                                      |
| 88/96   | open/close sound ResRef 8 B                     |                                                                                                                                                                                                                                        |
| 104     | cursor u32                                      |                                                                                                                                                                                                                                        |
| 108–114 | trap x/y, search x/y u16                        |                                                                                                                                                                                                                                        |
| 116     | launch point i16 ×2                             | `:847` (trap fires from here with the door's script)                                                                                                                                                                                   |
| 120     | keyResRef 8 B                                   |                                                                                                                                                                                                                                        |
| 128     | script ResRef 8 B                               | stored; door scripts unticked in our port (deviation)                                                                                                                                                                                  |
| 136     | discovery difficulty u32                        | → `Door->discoveryDifficulty`                                                                                                                                                                                                          |
| 140     | **lock removal difficulty u32**                 | → `Door->LockDifficulty` (`:990`) — the `TryBashLock`/`TryPickLock` gate                                                                                                                                                               |
| 144/148 | toOpen[0], toOpen[1] POINT                      | where the door opens **to** (actors get moved there); `Door::GetClosestApproach` picks the nearer by plain hypot (`Door.cpp:352–361`)                                                                                                  |
| 152     | openStrRef u32                                  | `0 → 0xffffffff` rewrite for non-library areas (`:986`) → `Door::openFailureText`                                                                                                                                                      |
| 156     | LinkedInfo 24 B                                 | linked InfoPoint **by name**; the IP gets `INFO_DOOR` so its cursor opens only when the door opens — decoded to `Door::linkedInfo` and **linked since round 70** (`Door::UpdateDoor`, `Door.cpp:91–98`; `mechanics/world/doors.md` §2) |
| 180     | name strref u32                                 | `Door->nameStrRef`                                                                                                                                                                                                                     |
| 184     | dialog ResRef 8 B                               | `:992`                                                                                                                                                                                                                                 |

Door **state** (open/closed tile sets) lives in WED door entries, not the ARE
record — the record adds traps/key/sounds/lock and the `toOpen` waypoints.
Since round 70 the searchmap repaint runs the real
`Door::UpdateDoor` law (`Door.cpp:65–101`): ARE boot calls
`door.setDoorOpen(false, { addTrigger: true })` (`AREImporter.cpp:424–428`
equivalent), which paints `closedImpeded` cells through
`searchmap.paintDoor(x, y, TRANSPARENT ? 32 : 48)`
(`DOOR_IMPASSABLE` / `DOOR_OPAQUE|DOOR_IMPASSABLE`), clears the
`openImpeded` cells to `0`, and flags the linked InfoPoint `INFO_DOOR`
(2048). Full law: `mechanics/world/doors.md`.

Demo census: AR0700 (outdoor) ships 8 doors — all TRANSPARENT, all `toOpen[0]
=== toOpen[1]`, hp 0, `Door0708`/`DOOR0710` flags 578 (512|64|2, lock 60) is
the bash/lock test target; the GemRB-demo fixture `ar0100.are` ships one door
("Swirldoor", flags 512, `closedBBox` 350,150,10×10, `toOpen` 533,360,
`openFailureText` 0xffffffff, `openSound` SPELL_02, closed impede cells
non-empty). All 8 AR0700 doors carry a `Tran070N` `linkedInfo` matching an
InfoPoint name exactly. Model + BashDoor law: `mechanics/scripting/bcs-interpreter.md` §13;
open/close state machine: `mechanics/world/doors.md`.

## 4. Port mapping (grb-js)

- decode: **implemented** — `packages/core/src/formats/are.js`
  `parseAreEntities(bytes, are)` returns typed arrays per section (raw
  `Uint8Array` garbage fields preserved verbatim for save round-trip — the
  whole point of the stride table above); `actorCreBytes` does the embedded
  slice.
- entity objects land in `packages/sim/src/map.js` (InfoPoint/Container/
  Spawn with the runtime fields GemRB computes: bbox fixes, poly lookup).
- encode: **implemented** — `packages/core/src/formats/are-writer.js`
  `serializeAre(input)` writes a byte-layout-faithful V1.0 ARE (offsets
  recomputed, raw garbage preserved, per-section stride asserts); the
  savegame ARE-exporter will reuse it.
- tests: golden checks against the GemRB-demo `ar0100.are` plus real-disc
  `AR0601`/`AR0500` stride/reference spot checks (`GRB_TEST_DATA=1`), and
  writer round-trip tests (synthetic hand-built ARE covering every section,
  and the real `ar0100` through serialize → re-decode → strict deep-equal).

## 5. Known open questions (track in issue notes, not blockers)

- 66 B entrance garbage + 40 B note reserved + 56 B spawn reserved: keep
  raw; original saves byte-identical.
- V9.1 (IWD2) variants only when IWD2 support starts — all our specs are
  V1.0/BG2.

## 4. Runtime automap notes + cursor (round 676, Batch 299)

Pinned by `batch299-map-cursor-notes.test.js`. The loaded automap notes live in
`Map.mapnotes`; `AddMapNote(point, note)` (`Map.cpp:277–282`) replaces any
**editable** note at the point then appends the note anchored there (`Pos`),
while `RemoveMapNote(point)` (`Map.cpp:284–292`) drops only the first editable
note — readonly notes survive. `GetCursor(p)` (`Map.cpp:1090–1102`) returns
`IE_CURSOR_INVALID` for unexplored points, else blocked/walk/travel from the
searchmap `PASSABLE|TRAVEL` bits.
