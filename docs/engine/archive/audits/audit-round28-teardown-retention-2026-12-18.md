# Round 28, second lane — the teardown's roots (CACHE28)

Fourth lane of round 28, audited read-only against `_refs_/gemrb-master/gemrb` before any fix landed
(rule 20). Scope: the memory lifetime of one real BG2:EE boot through the port's own teardown — "after
`destroyInterface()`, what is still reachable, and which oracle law ends that lifetime?"

Lane report (probes, heap-snapshot reader, every measurement): `grb-tmp/round28/teardown-retention/REPORT.md`
(throwaway, rule 16). This page is the durable record.

## Method

- Real data: `_blobs_/Baldur's Gate II Enhanced Edition/`, `bootEngine` in the shape of
  `r2116-known-log-lines.test.js`, `loadCampaignTemplate()` then `cache.prefetchArea` + `getMap` for
  1 / 3 / 6 areas. Every run under `GRB_MEM_GUARDED=1 node --max-old-space-size=1024 --expose-gc`.
- The teardown under test is the port's own sequence, by hand (there was no host-callable one — see
  CACHE28-6): `cache.dispose()` → `cache.attachGameData(null)` → `destroyInterface()` →
  `ScriptEngine.GUIDict.clear()` → `setGuiDictionary(new Map())`.
- Attribution is a heap snapshot (`v8.writeHeapSnapshot`, 115–117 MB, parsed by a streaming reader —
  `JSON.parse` needs > 1 GB) **and then a lever**: change one store through public API, measure again.
  A snapshot claim without a lever was not accepted.
- Two traps defeated first: a live `Map` handle in the harness frame holds ~69 MB of ArrayBuffers on
  its own (so the boot runs in a function whose frame is gone, with `WeakRef`s only), and a suspended
  async frame is not a retention (proven by re-running the teardown inside a bare timer turn and by a
  4 000-frame stack scrub: identical bytes).

## (a) Totals

|                       |                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| scope                 | memory lifetime of one real BG2:EE boot through the port's teardown, against `_refs_/gemrb-master/gemrb`   |
| boot configurations   | 3 (campaign + 1 area / 3 areas / 6 areas); the 3-area case is the reference                                |
| probe runs            | 19 probe files, 25 successful runs, ~35 boots of the real install                                          |
| heap snapshots parsed | 5                                                                                                          |
| **assertion points**  | **34**                                                                                                     |
| **matched**           | **32**                                                                                                     |
| **mismatched**        | **2** (both CACHE28-7: `destroyInterface()` was not `~Interface` for the script registry / GUI dictionary) |
| findings              | 8 (1 × P2, 5 × P3, 2 × P4)                                                                                 |

## (b) The answer

After the port's teardown, ~193 MB (68.7 MB JS heap + 124.9 MB ArrayBuffers on a campaign + 3-area
BG2:EE boot) was **one connected graph**: `Game` → `Game.maps` (WED/TIS tilesets, searchmaps, area
actors) + `GameData` (tables, palettes, item/spell caches, `factory`) + `script`/`gameControl`/
`fxServices`. It was **not** reachable from any Interface member — the Interface stores were correctly
null (`getGame()`, `getGameControl()`, `getWindowManager()`; `timerCount()` 0). It was pinned by two
module-level roots that each held 100 % of the graph, so a single-lever bisection freed exactly 0 bytes
and looked like "no leak":

1. `plugins/ITMImporter/ITMImporter.js` `proficiencyLoader` — the **caller's `loadTable` closure**,
   created inside `bootEngine`, so the slot's scope chain _is_ the boot activation record.
2. `boot.js` `activeResourceCache` — the cache object's own closures (`hasFeature`,
   `bamFactoryResolver`, `prefetchTable`) capture the same boot frame; `dispose()` emptied the memo
   maps but no closure, and the reference was dropped only by the **next** `bootEngine`.

A third, smaller pin — `PVRZImporter.js` `pvrzPageSource`, set from `game-sources.js` — held the boot's
scheduler (3.8 MB heap). With all three cleared the floor was **+5.2 MB heap / +0.1 MB AB** over the
35.2 MB module baseline, i.e. module code, not a boot leak. Round 27's hypothesis ("the next lane is
the Map/Game teardown itself") is therefore **false**: `destroyInterface()` does implement
`~Interface`'s member resets and `QuitGame` does drop the game half; the graph survived because
_closures created by the boot were stored in module-level slots that no teardown cleared_.

## (c) Findings and dispositions

| id        | prio   | port location                                                                                                    | oracle cite                                                                                                                                                     | finding                                                                                                                                                                                                                                                                                             | disposition                                                                                                                                                                                                            |
| --------- | ------ | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CACHE28-1 | **P2** | `plugins/ITMImporter/ITMImporter.js:84` (`let proficiencyLoader`), assigned `:89`                                | `plugins/ITMImporter/ITMImporter.cpp:20–27` (`profs`/`zzmap` + `Cleanup()`), `:363` `PLUGIN_CLEANUP`, run from `core/PluginMgr.cpp:51–67` via `GemRB.cpp:51–59` | the importer stored the caller's `loadTable` closure in a module static to tell whether its `proftype` rows were still valid; that closure pins the whole boot activation record. `PluginMgr.registerCleanup`/`runCleanup` existed with **no registrations and no callers**.                        | **fixed** — the module registers a `PluginMgr` cleanup that drops both tables, and `destroyInterface()` runs `PluginMgr.Get().runCleanup()` (the `GemRB.cpp:59` call, moved to teardown because a JS host never exits) |
| CACHE28-2 | P3     | `boot.js:1642` (`let activeResourceCache`), `dispose()` `:2049–2076`                                             | no upstream analogue: the caches are `GameData` members (`core/GameData.h:235–239`) freed by `gamedata.reset()` in `~Interface` (`core/Interface.cpp:695`)      | the cache object is a port-only store whose methods are closures over the boot scope; `dispose()` cleared the memo maps but could not empty a closure, and the slot was released only at the next boot — so a second boot paid two full graphs at peak                                              | **fixed** — `eng.dispose()` drops the slot (`boot.js`), measured below                                                                                                                                                 |
| CACHE28-3 | P4     | `core/Interface.js` `destroyInterface()`                                                                         | `core/Interface.cpp:695` `gamedata.reset();`; `core/GameData.h:267`; `~GameData` `core/GameData.cpp:38–46`                                                      | there is no canonical GameData store (`getGameData`/`setGameData` exist nowhere), so `~Interface`'s `gamedata.reset()` has no target: the port keeps GameData only inside the boot frame and `eng.gameData`, and the factory was cleared by the _cache's_ `dispose()`, not by GameData's destructor | **open** (P4, re-scoped) — the retention is gone (measured), the law is still not ported: `~GameData` needs a store to reset                                                                                           |
| CACHE28-4 | P3     | `core/GUI/GUIScriptInterface.js:77` (`labelFeatureProvider`), set from `Interface.js` `setWindowManager`         | `core/GUI/Label.cpp:39,61` read `core->HasFeature`; member `core/Interface.h:289`, destroyed at `core/Interface.cpp:682`                                        | the module-level closure over the host's WindowManager survived `destroyInterface()` (`getWindowManager()` answered `null` while the closure kept the object alive): a synthetic 64.0 MB payload proved the store-cleared/lifetime-kept shape                                                       | **fixed** — `destroyInterface()` calls `setLabelFeatureProvider(null)`                                                                                                                                                 |
| CACHE28-5 | P3     | `plugins/PVRZImporter/PVRZImporter.js:311` (`let pvrzPageSource`), set from `core/Resources/game-sources.js:419` | `plugins/PVRZImporter/PVRZImporter.cpp:12` — the importer keeps no reference to the resource manager                                                            | the DI seam stored the boot's whole `scheduler` and nothing ever cleared it (3.8 MB heap, plus the scheduler's own reach)                                                                                                                                                                           | **fixed** — `destroyInterface()` calls `setPvrzPageSource(null)`                                                                                                                                                       |
| CACHE28-6 | P3     | `boot.js` engine handle (no `dispose`); `index.js` exported no teardown                                          | `~Interface` (`core/Interface.cpp:676–699`); `GemRB.cpp:51–59`                                                                                                  | there was no host-callable teardown at all: a host opening a second game could only re-boot, so the previous graph was released _during_ the next boot and the peak was two graphs (158.7 MB heap + 246.7 MB AB live across a 6-area re-boot)                                                       | **fixed** — `eng.dispose()` (idempotent) runs the cache dispose and `destroyInterface()`                                                                                                                               |
| CACHE28-7 | P4     | `core/Interface.js` `destroyInterface()`                                                                         | `~View` `core/GUI/View.cpp:35–37` → `ClearScriptingRefs()` `:920–930`; windows destroyed at `core/Interface.cpp:682`                                            | after `destroyInterface()` alone `ScriptEngine.GUIDict.size` was 1 and `getGuiDictionary()` was still the previous boot's map, although the function's own doc claimed it "returns every store to its constructed state"                                                                            | **fixed** — the dictionary is a fresh map and `GUIDict` is cleared                                                                                                                                                     |
| CACHE28-8 | P4     | `boot.js` comment, round-27 ledger row                                                                           | `core/Factory.h:29` `std::vector<object_t> fobjects;` (methods `:24`, `:26`)                                                                                    | the cite said `Factory.h:31`, which is the class's closing `};` and blank line; the same string was copied into the round-27 row                                                                                                                                                                    | **fixed** — `Factory.h:24,29` in the code, the pin, both ledger rows and the round-27 audit                                                                                                                            |

## (d) The verification measurement

Probe `grb-tmp/round28/teardown-retention/p20-dispose-residual.mjs` (r2118, on the fixed tree): boot
the campaign + `AR0601, AR0602, AR0700`, call `eng.dispose()`, drop the handle, force GC.

```
after boot + areas                  heap 172.2 MB   ab 242.4 MB
after eng.dispose() (handle held)   heap 144.7 MB   ab 173.6 MB
baseline (modules loaded)           heap  37.0 MB   ab   0.1 MB
after dropping the handle           heap  41.2 MB   ab   0.2 MB
residual above baseline: heap 4.2 MB, ab 0.1 MB
eng.game collectable: true
```

So the three roots are gone through the public API, `Game` is collectable, and what is left is the
module floor the lane measured (+5.2 MB / +0.1 MB with its own manual levers). `destroyInterface()`
alone is not enough — `activeResourceCache` belongs to `boot.js`, which is why the teardown is one
`dispose()` on the handle rather than a second engine-side law.
