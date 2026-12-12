# Actor flag slice — read report (2026-12-06, r1770)

Plan item: [remaining-parts-plan.md](../../remaining-parts-plan.md) §4 item 1.1 (the re-sorted first row),
entered through the depth census's flags on `Actor.cpp` (376 functions, measured depth 61.2 %). The
census flagged ten rows; this report closes all ten, one either fixed or explained. What remains for
the file is _depth_ (branch-level reading of the big bodies), which the §4 loop takes cluster by
cluster. No row here changes behavior except the pathfinder traces (I-4).

## 1. The flags, one by one

| Flag                      | Function                                                  | What the read found                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Outcome                          |
| ------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| `FEATURE-DROP (pstflags)` | `GetSavingThrow` `Actor.cpp:3279–3399`                    | The PST branch is ported: `if (this.pst_flags && fx && resRefEquals(fx.SourceRef, "spin101") && fx.Opcode !== 45) ret -= checkVariable(null, "Morte_Taunt", "GLOBAL")` (`Actor.js:3180–3186`, upstream `:3296–3300`). The flag was "dropped" only because the port spells the field `pst_flags`.                                                                                                                                                                                                                                                                                                 | false positive — tool fixed      |
| `FEATURE-DROP (pstflags)` | `ShouldModifyMorale` `:11820–11833`                       | Both limbs are there: PST `EA != EA_PC` (`Actor.js:1706`) and the HoF rule `EA == EA_PC && !(SPECF_DRIVEN)` (`:1707`, upstream `:11826–11829`). Same spelling artifact.                                                                                                                                                                                                                                                                                                                                                                                                                          | false positive — tool fixed      |
| `FEATURE-DROP`            | `Actor` ctor `:261–290`                                   | Upstream's only `GameType` use is the once-per-game-type guard around `InitActorTables` (`:270–275`). The port initializes the tables once at boot (`boot.js:3545`), which is the same "once per game" law for a one-shot module boot.                                                                                                                                                                                                                                                                                                                                                           | faithful by structure — recorded |
| `SHALLOW FEATURE-DROP`    | `InitActorTables` `:1654–2305`                            | The flags the census could not find in `core/CharGen.js`'s `initActorTables` are ported where they are consumed, not where the tables are built: `REVERSE_TOHIT` → `boot.js:3657` → `applyMaximumValues` (`Actor.js:635–639`, upstream `:1678`), `CHECK_ABILITIES` → `CFGCache.checkAbilities` (`Actor.js:1329`, upstream `:1674`), `SOUNDS_INI` → `IWDSound` (`Actor.js:7193`, upstream `:1675`). The table _content_ (classes/clastext/xpcap + the vendored 2DAs) is what remains, and the census's `SHALLOW` is the vendored-table deviation (rule 2 exception) rather than a skipped branch. | explained — recorded             |
| `STUB`                    | `PlayHitSound` `:4790–4905`                               | The stub word is upstream's own `// TODO: RE and unhardcode, especially the "armor" mapping` (`Actor.cpp:4873`), copied verbatim into `Actor.js`. Upstream's debt, not a missing body.                                                                                                                                                                                                                                                                                                                                                                                                           | false positive — tool fixed      |
| `STUB`                    | `ChunkActor` `:4241–4280`                                 | Same: upstream's `// TODO: play chunky animation / particles #128` (`Actor.cpp:4248`); AGENTS.md already records that `STATE_EXPLODING` has no consumers on BG2.                                                                                                                                                                                                                                                                                                                                                                                                                                 | false positive — tool fixed      |
| `SHALLOW`                 | `UpdateDrawingState` `:8568–8604`                         | The port splits the body: the VVC loop (disabled-overlay skip, static-position rule, end-of-life removal, release phase) is `updateVvcCells()` (`Actor.js:10350–10381`), and `updateDrawingState()` (`:10382`) is the `AdvanceAnimations` + `UpdateDrawingRegion` tail the census measured.                                                                                                                                                                                                                                                                                                      | split — recorded                 |
| `SHALLOW`                 | `OverrideVVC` `:1289–1322`, `GetSoundFolder` `:9217–9239` | The JS carries _more_ branches than upstream (11 vs 6, 12 vs 3): table-driven overrides and soundset fallbacks. Nothing skipped.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | refactor — clear                 |
| `SHALLOW`                 | `NewPath` `:8293–8311`                                    | Real gap: the two `LogDebugPathfinder` traces were missing, and they are most of upstream's LOC. Now ported (see §2).                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | fixed                            |
| `OVERLOAD`                | `GetWeaponSlot` `:1257–1261`                              | Already closed in r1769 (the JS twin is `getWeaponSlotFromQuick`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | tool fix, r1769                  |

## 2. What this round ported: the pathfinder debug channel

`LogDebugPathfinder(owner, message, …)` (`PathFinder.h:31–38`) is upstream's DEBUG line gated on
`DebugMode::PATHFINDER`, "shared by the pathfinder and its scheduler, so neither spams a plain debug
build with per-request output". The port had no such channel — which is also why `PathFinder.cpp`
read `SHALLOW` on `NewPath`.

- `PathFinder.js` gains `logDebugPathfinder(owner, message, ...args)`, gated on `inDebugMode(DebugMode.PATHFINDER)`
  (both already existed in `core/Debug.js`).
- `Actor::NewPath`'s two lines are ported with upstream's argument order and fields: the PATH-TRIES
  ABANDON line (`:8299–8303`: script name, position, saved destination, tries, max, action id) and the
  re-path line (`:8306–8309`: … minDist, requestedDist, tries, movement state). `savedDest` exists
  because upstream's `WalkTo` takes its first argument by reference — the trace and the walk share one
  value.
- `FindPath`'s three lines: the entry tuple (`:299–302`), `"{} can't fit in destination"` (`:329–332`)
  and `"Pathing failed for {}"` (`:605–607`).

Pins: `packages/engine/test/r1770-pathfinder-debug-log.test.js` (5 tests) — the gate is silent without
the bit and speaks with it, both `NewPath` branches carry the right fields in the right order, the
no-op branch logs nothing, and `FindPath`'s can't-fit line appears once. Mutation-checked: dropping
the `inDebugMode` guard fails 2 of the 5.

## 3. Tool corrections this slice earned

The census's `STUB`/`FEATURE-DROP` rules were over-reporting, and each correction is now pinned in
`scripts/port-depth.test.js` (33 tests):

1. **Flag spelling.** A flag is matched exactly, then modulo case and underscores, because the port
   writes `pst_flags`/`gameType` for upstream's `pstflags`/`GameType`.
2. **Upstream's own TODOs.** A `TODO`/`FIXME`/`Implement this` marker copied from the upstream body is
   upstream's debt — this cleared `PlayHitSound`, `ChunkActor`, `HandleEvents` (which quotes
   `Interface.cpp:770`'s FIXME) and the IWD `OV_BOUNCE`/`OV_BOUNCE2` arms.
3. **`TODO(unverified)`.** The port's own record of a deliberate bounded deviation (rule 21) is a
   reviewed note, not a missing body — it cleared `CalculateRandomWalkPoint`.
4. **Thin bodies.** When neither side has a `return` or an assignment, the port is a faithful thin
   body (`LogDebugPathfinder` itself is one gated log call on both sides).

The plan's §3.1 quoted `IWDOpcodes.js:1792–1793` `OV_BOUNCE`/`OV_BOUNCE2` as its live `STUB` example;
that TODO is upstream's (`IWDOpcodes.cpp:2266–2268`), so the example is corrected there.

## 4. What is left in the file

Measured depth 61.2 % over 11,905 upstream LOC — the largest remaining block in the port (§4 item 1.1).
The census's biggest gaps are the giant table/shape functions (`InitActorTables`, the stat chains) and
the `SHALLOW` clusters named in the plan: soundset/verbal constants, modal states, comment timing,
`WMLevelMod` handling. Those are §4 reading rounds, not flag rows.
