# Audit — load idempotence: what accretes, doubles or changes when the same save is loaded again (round 57 lane)

Read-only audit of `Interface::LoadGame` (`core/Interface.cpp:2507–2620`) against the port's
`loadSavedGame` (`boot.js`), driven on the BG2:EE install. Lane artefacts live in
`grb-tmp/round57/load-idempotence/` (14 probes, their logs and raw JSON).

The family this lane hunts is round 39's **SL39-F1**: an area creature's effect queue re-grown by its
item-effect count on every load, so the saved ARE grew +1 848 B per cycle (diagnosed round 40, fixed
r2134 by the owner's bounded-saves deviation). Its **siblings** are anything else that accretes,
duplicates, is memoised or is left stale across a load, and anything that does not come back the same
on the second and third load. The load law itself was swept by round 39
([field completeness](audit-round39-saveload-field-completeness-2026-12-16.md)) and is recorded in
[`mechanics/persistence/save-files.md`](../../mechanics/persistence/save-files.md).

## Fixture, method, guard

**The retail slot is still absent.** `_blobs_/'Baldur's Gate II Enhanced Edition'/save` exists and is
empty (0 entries) — round 39's situation is unchanged, so no retail save could be measured. Every
number below uses the fixture the project's own SL39-F1 pin uses
(`r2134-round40-slot-effects-bounded-saves.test.js`): the shipped BG2:EE campaign (`BALDUR.GAM` +
`WORLDMAP.WMP`, symlinked read-only into a temp root), a created PC (`createPartyMember`) placed in
**AR0602** (36 live actors, 42 containers, 21 doors, 30 area animations, 820 effects), purse 4 242,
then `saveGame("S0")`.

| shape                                  | question                                               |
| -------------------------------------- | ------------------------------------------------------ |
| A — load, load, load (no save between) | is a load of the same slot idempotent?                 |
| B — load → save × 3 cycles             | SL39-F1's shape, generalised to every saved byte       |
| C — fresh engine per cycle             | is a cycle difference a cycle difference, not residue? |

All Node runs under `GRB_MEM_GUARDED=1 node --max-old-space-size=1024` (rule 22), never `timeout`.

## Totals

| probe     | surface                                                 |     points |    matched |       mismatched |
| --------- | ------------------------------------------------------- | ---------: | ---------: | ---------------: |
| A         | triple load, in-engine state signature (278 leaves × 3) |        834 |        834 |                0 |
| A         | per-load module state (3 loads × 33)                    |         99 |         99 |                0 |
| B         | cycle graph load1↔load2 (2 250 leaves)                  |      2 250 |      2 249 | 1 (bounded memo) |
| B         | cycle graph load2↔load3 (2 250 leaves)                  |      2 250 |      2 250 |                0 |
| C         | all-stats sweep (36 actors × 256 × 2 arrays × 2 pairs)  |     36 864 |     36 862 |       2 (LI57-4) |
| D         | saved bytes (3 files + 2 SAV entries)                   |         26 |         16 |      10 (LI57-3) |
| E         | campaign-load-after-save vs fresh (35 names)            |         35 |         35 |                0 |
| F         | hotkey re-registration                                  |          2 |          1 |       1 (LI57-5) |
| G         | carried-gold lane (14 loads)                            |         14 |          5 |       9 (LI57-2) |
| **total** |                                                         | **42 374** | **42 351** |           **23** |

Arithmetic: 834+99+2 250+2 250+36 864+26+35+2+14 = 42 374; 834+99+2 249+2 250+36 862+16+35+1+5 = 42 351;
42 351 + 23 = 42 374 ✓. The 23 mismatches are LI57-3 (10), LI57-2 (9), LI57-4 (2), LI57-5 (1) and one
bounded memo entry (`tables` 83 → 84, a table read the first cycle).

## Findings

### LI57-1 (P5) — the load decodes the saved ARE and throws the result away

- **Port:** `boot.js:8395–8401` — `parseAreEntities(areaBytes, parseAre(...), { hasFeature })`, value unused.
- **Oracle:** `Interface::LoadGame` (`Interface.cpp:2507–2620`) decodes **no area**. Its Game-dependent
  step is `UpdateActorConfig()` (`:2583`); the first ARE read is `gc->ChangeMap` (`:870–873`) →
  `Game::LoadMap` (`Game.cpp:847–854`).
- **Difference:** a full, pure decode per load, discarded. `parseAreEntities`
  (`plugins/AREImporter/AREFormat.js:312`) is side-effect free (two calls deep-equal, `memoSizes()`
  unchanged) and `source.getResource` (`plugins/SAVImporter/SAVImporter.js:153–157`) caches nothing, so
  the statement warms nothing either.
- **Measured** (25 iterations after 3 warm-ups): **0.708 ms** for the saved `ar0602.are` (93 830 B) —
  32 actors, 21 doors, 42 containers, 38 info points, 30 animations, 25 ambients, 1 406 vertices —
  0.811 ms for the shipped `AR0602.ARE`, 0.629 ms for AR0700, 0.053 ms for AR0600. A full load of the
  fixture is **210.6 ms**, so the dead decode is **0.34 %** of it plus ~190 records of garbage. The same
  ARE is decoded again, with its 32 embedded CREs, by `loadArea` (`boot.js:1909–1924`) on entry.
- **Fix:** delete the statement, keep the `if (!areaBytes) throw` guard above it, and say why the load
  does not decode there.

### LI57-2 (P3) — a restored party member's carried gold moves into the purse on a load

- **Port:** `core/Scriptable/Actor.js:11587–11596` (`pcf_gold`); the firing caller was **not isolated**.
- **Oracle:** `pcf_gold` (`Actor.cpp:1277–1287`) is a `post_change_functions` entry for `IE_GOLD`, i.e.
  it fires from `SetBase(IE_GOLD, …)`. `GAMImporter`/`CREImporter::GetActor` write
  `BaseStats[IE_GOLD]` directly, so a plain restore does not donate.
- **Difference:** a save holding 4 242 party gold + 100 carried by the protagonist loads as 4 342 + 0.
- **Measured:** 3 runs → purse 4 392/4 332/4 382 with actor gold 0; 3 loads of one slot → 4 342 each
  (the purse is re-seeded from the GAM, so it does not compound); 4 runs with a wrapper on
  `setBase`/`addGold` → 4 242 with the gold kept. It fires in 9 of 9 uninstrumented runs and 0 of 4
  instrumented ones, i.e. it is **load-timing dependent** — itself evidence that two code orders run
  the same load.
- **Status:** recorded as a deviation candidate; isolating the caller without perturbing the async
  order is the next step, so no fix lands from this lane.

### LI57-3 (P5, not a defect — recorded) — the saved ARE is never byte-stable, and it is period 2

- **Port/oracle:** `Map::AddAnimation` (`Map.cpp:1588–1598`) inserts before the first element whose
  height is not smaller, so an equal-height run reverses on every load, and the writer re-emits the
  live order (`AREImporter.cpp:2282–2314`). Already recorded in `decisions.md` (2026-12-16, round 43).
- **Measured:** `ar0602.are` is 93 830 B in all four saves; the byte-range diff is 126 / 113 / 109
  ranges, of which **108** are the 30 area-animation records at `animationOffset = 90 970` (12
  `BUBBLES2` at height 5 move as a block, two `FLAME2S` swap, `AM0602AB`/`AC` swap). Order verified
  period 2: b1 == b3, b2 differs, s0 == b2. The SAV's sha alternates with it; its size wobbles ±1 B
  (zlib stream length).
- **Verdict:** matches the oracle. Recorded so the churn is never mistaken for SL39-F1-style growth —
  **no ARE/GAM size growth in the 3-cycle window**.

### LI57-4 (P4, upstream's own quirk — recorded) — restored creatures' body colours are re-rolled per load

- **Port:** `plugins/CREImporter/CREImporter.js:124–135` (`setupColor`, `RAND`), applied at `:505–510`.
- **Oracle:** `CREImporter.cpp:849–858` — the identical re-roll on every `GetActor`, and the writer
  stores the low byte, so the value is re-seeded each cycle.
- **Measured:** stat 210 (`IE_MAJOR_COLOR`) of the Shadow Thief differed between load 1 and 2 in one
  run (`0xE8F12A68 → 0x13142D13`) and not in a second (the RNG picked the same gradient); in the saved
  ARE the drift is 14 colour bytes (2 actors), then 5, then 1, all inside CRE offsets 44–49.
- **Verdict:** oracle-faithful and bounded — the only player-visible per-load difference found
  (paperdoll/sprite colour).

### LI57-5 (P4) — `registerInterfaceHotKeys` appends a callback per call

- **Port:** `boot.js:8849–8860` → `core/GUI/EventMgr.js:396–406` (`hotKeys.set(flags, []) … push(cb)`).
- **Oracle:** `Interface.cpp:665–671` registers Ctrl+Space **once, from the constructor**;
  `EventMgr::RegisterHotKeyCallback` (`EventMgr.cpp:328–339`) appends with no duplicate check either.
- **Difference:** none in the mechanism, but the port turned a constructor-private registration into a
  **public seam the host calls on every attach**, so two attaches bind Ctrl+Space twice.
- **Measured:** one `EventMgr`, two calls → callbacks 1 then 2, both calls returning `true`. No engine
  call site registers per load; `resetForLoad` correctly leaves the host-owned `EventMgr` alone.
- **Fix:** pin the registration to the instance it was made on — a repeat is a no-op, a different
  instance takes the callback over (that is what "one static EventMgr" means here).

## Examined and measured clean

- **`resetForLoad` matches the oracle prologue step for step** (`boot.js:8442–8474` vs
  `Interface.cpp:2513–2533`): `SaveAllStores` :2513, `CloseAux` :2514, `tokens.clear()` :2515,
  `calendar` :2517, `DelTree(CachePath)` :2530 on both arms, `saveGameAREExtractor` :2533. Port
  additions: `dropSaveSource()` and, on the save arm, `clearSavedResourceLookups()` + `stores.clear()`.
- **Game bookkeeping:** `maps.length` 1 on every load, `timerCount()` 0, party 2 (`HERO`, `Imoen`),
  `npcs` 21, roster order identical (36/36), locals/chapter identical, journal 1 → 1 in the fixture
  that writes one.
- **Per-actor:** 36 actors × 256 `BaseStats` + 256 `Modified` → 36 864 points, 2 mismatched (LI57-4).
  XP, `IE_LEVEL*`, HP, `InParty`, `Selected`, `AreaName`, `Pos`, `fxqueue` length (820), memorised and
  known spells, every item's charges — identical on loads 1/2/3 and after every cycle.
- **Entities:** 36 actors, 42 containers with their item lists, 21 doors with open flags, 30
  animations, 0 projectiles. No container stocked twice, no door re-closed, no animation duplicated.
- **Memos are bounded and do not follow a load:** `{tables 83, parsed 183–184, areas 1, …}`. Exactly
  one "Saved resources" source in `searchPath` on every load. A campaign load after a save load equals
  a fresh campaign load (35/35 names). GAM 66 948 B byte-stable from cycle 1.

## Could not measure

No retail save exists (the slot is empty), so every number rests on a self-authored one-slot AR0602
fixture. Everything needing a `WindowManager`/video was not driven — CHU windows, `viewAddAlias`/
`ScriptEngine` registry growth, `GUICommonWindows` globals, portrait/HUD handlers, the PST/GUISAVE
module singletons. Ambient and music stacking were read, not heard (no audio driver). No C++ was built
or run here, so oracle values are transcribed source. LI57-2's firing caller is not isolated. Behaviour
past three cycles was not measured, and one byte at CRE offset 575 differs on the first save→load only.
