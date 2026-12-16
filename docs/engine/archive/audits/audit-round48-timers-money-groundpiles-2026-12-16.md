# Round 48 audit — script timers, party money, ground piles

Three read-only lanes, each driving the port's real exports against an independent
transcription of the GemRB sources (`_refs_/gemrb-master/gemrb`, the behaviour oracle,
rule 11) with real BG2:EE/BG1:EE data. Nothing tracked was modified by a lane; probes
and their full logs stayed under `grb-tmp/round48/` (rule 16). The one fix this report
authorises is the money family (`MONEY48-2…6`), which lands in the same commit as this
file (rule 20: the report exists first).

Lane map: `timers` → script timers and the game clock; `gold` → the purse and every flow
that moves it; `ground` → ground piles.

## Totals

| lane      | probe   | subject                                                                                  |        points |       matched |            mismatched |
| --------- | ------- | ---------------------------------------------------------------------------------------- | ------------: | ------------: | --------------------: |
| timers    | probe-a | `scriptTimers` map law (add/replace/expire/remove/consume)                               |         1 634 |         1 634 |                     0 |
| timers    | probe-b | the six global-deadline triggers                                                         |           349 |           349 |                     0 |
| timers    | probe-c | `GameTime` advance rate vs `GlobalTimer::AdvanceTime`                                    |            55 |            49 |          6 (`GT48-1`) |
| timers    | probe-d | `Timer.h` frame deque                                                                    |            37 |            37 |                     0 |
| timers    | probe-f | GAM round trip (no timer block)                                                          |            32 |            32 |                     0 |
| timers    | probe-g | `GetGameTime` fallbacks                                                                  |             7 |             7 |                     0 |
| gold      | probe1  | single-op grid over the purse and its readers                                            |        21 566 |        19 865 | 1 701 (`MONEY48-2/3`) |
| gold      | probe2  | `getRealPrice` / `StoreSession.price` / `storeRowSubtotal`                               |     2 163 594 |     2 163 594 |                     0 |
| gold      | probe3  | `GameGetPartyGold` after a real `parseGam`                                               |            55 |            51 |       4 (`MONEY48-3`) |
| gold      | probe4  | container-store payout                                                                   |           205 |           193 |      12 (`MONEY48-1`) |
| gold      | probe6  | buy/sell deltas, `GetStoreItem.Price`                                                    |         2 392 |         2 392 |                     0 |
| gold      | probe7  | `pcf_gold` through a real stat array                                                     |           280 |           273 |       7 (`MONEY48-4`) |
| ground    | 21 rows | 943 AREs (3 426 containers, 71 piles, 5 872 items), 16 areas' save sections, AR0605 live |       119 336 |       119 305 |     31 (`GP48-1/2/3`) |
| **total** |         |                                                                                          | **2 309 542** | **2 307 781** |             **1 761** |

The ten findings below account for all 1 761 mismatched points.

## Findings

Ranked by what a player can actually reach.

### MONEY48-1 · P4 · a container store pays nothing for an item stuffed into it

- **Port** `core/StoreSession.js:607` — `saleQuote`: `if (this.store.isBag()) return 0;`
- **Oracle** `GUIScripts/GUISTORE.py:1227–1231` (`SellSum += GetRealPrice (pc, "buy", Item, Slot)`)
  and `:1131` (`GemRB.GameSetPartyGold (GemRB.GameGetPartyGold ()+SellSum)`) carry **no** bag arm.
- **Measured** probe4·C: 12/12 sampled container stores diverge, all `oracle=1 port=0`
  (`BAG01`, `BAG02`, `BAG02B…E`, type 5); 47 of 172 shipped stores are container stores.
- **Disposition** the port documents the cut (`StoreSession.js:600–606`, recorded r1920): upstream
  _pays_ the buy price for filling a gem bag, i.e. a money printer. This is a rule-25 deviation
  with the reason stated in code, and the divergence is an exploit, not a mechanic —
  **kept**, recorded here and in the ledger.

### MONEY48-2 · P3 · the purse is stored in two representations; the trigger family compares the wrong one

- **Port** `core/GameScript/StatTriggerLinks.js:1993/1998/2003` compare
  `(game.partyGold ?? 0) === t.int0Parameter >>> 0`, while the writers disagree:
  `plugins/GUIScript/GUIScript.js:3549` stores `gold | 0` (int32), `GUIScript.js:1366`, `:1393` and
  `core/GameScript/ActionLinks.js:6540` store a raw `+=`, and `StoreSession.js:622`,
  `ActionLinks.js:344`, `GAMImporter.js:1020` store the pattern (`>>> 0`, `readDword()`).
- **Oracle** `core/Game.h:257` `ieDword PartyGold = 0;` — one type, the bit pattern is the data;
  `Triggers.cpp:3044/3049/3054` compare `PartyGold` with `(ieDword) parameters->int0Parameter`
  and `Triggers.cpp:4206` copies the ieDword into a script variable.
- **Measured** probe1: of 1 533 single-op-grid mismatches, 470 are `PartyGoldLT`, 478 `PartyGoldGT`,
  114 `PartyGold`, 105 `SystemVariable`; representative point `GameSetPartyGold(-5)` →
  oracle `PartyGold(4294967291)=1`, port `0`; oracle `SystemVariable=4294967291`, port `-5`.
- **Latent**: crossing 2^31 needs ≈ 87 000 max-value sales (largest single sale credit 24 750 gp,
  largest purchase 1 237 500 gp; the only 1e9-price ITM, `GODBOW`, is carried by 0 of 4 953
  shipped resources).
- **Fix shape** every writer states the pattern (`>>> 0`); the field is the `Uint32Array`
  bit pattern the integer law prescribes, not a plain JS number.

### MONEY48-3 · P3 · `GameGetPartyGold` returns the raw field; C++ narrows it with `int Gold =`

- **Port** `plugins/GUIScript/GUIScript.js:1750` — `return gs.game?.partyGold ?? 0;`
- **Oracle** `GUIScript.cpp:4881` `int Gold = game->PartyGold;`
- **Measured** probe1: 117 `GameGetPartyGold` and 117 `goldLabel` mismatches in the single-op grid,
  plus 24 + 24 in the actor family (`addDirect(4294967291)` → oracle `0`, port `4294967291`);
  probe3·C: after a real `parseGam`, 4 of 11 patterns differ (`2147483648` → oracle `-2147483648`).
- **The inverse of MONEY48-2**: this reader must narrow, the triggers must not.
- **Fix shape** `| 0` at the binding, and route every `GUIScripts/` gold read through it — the
  oracle's own GUI code has **no** other access path (20 sites, all `GemRB.GameGetPartyGold ()`).

### MONEY48-4 · P3 · `Game.addGold` takes an un-cast parameter and clamps in float

- **Port** `core/Game.js:349–351` — `this.partyGold = Math.max(0, (this.partyGold | 0) + add);`
- **Oracle** `core/Game.cpp:1414–1426` — `void Game::AddGold(int add)`:
  `PartyGold = std::max(0, signed(PartyGold) + add)`, an int32 sum, clamped at 0, stored as ieDword.
- **Measured** 20/112 bit-pattern mismatches through `Game.addGold`, 7/280 through the real
  `pcf_gold` (`Actor.js:11553` hands it a `Uint32Array` read).
- **Fix shape** narrow `add` at entry, wrap the sum, clamp, store the pattern.

### MONEY48-5 · P5 · `DestroyPartyGold` omits the `int gold =` narrowing

- **Port** `core/GameScript/ActionLinks.js:941` — `let gold = game.partyGold;`
- **Oracle** `core/GameScript/Actions.cpp:2899–2906` — `int gold = core->GetGame()->PartyGold;`
  then a **signed** compare against `parameters->int0Parameter`.
- **Measured** with a ≥ 2^31 purse the port subtracts where C++ adds. Latent (same 2^31 bound).

### MONEY48-6 · P5 · `GemRB.getstoreitem` omits the `int price` narrowing

- **Port** `plugins/GUIScript/GUIScript.js:4145–4146`.
- **Oracle** `GUIScript.cpp:7707` — `int price = store->GetRealPrice(...)`, product in `int`.
- **Measured** 88/88 real stock rows agree, so it is latent only.

### GP48-1 · P4 · a runtime-created pile is saved with a heap-composed name

- **Port** `plugins/AREImporter/AREImporter.js:702` — `c.OriginalName || c.getScriptName()`
- **Oracle** `plugins/AREImporter/AREImporter.cpp:2069` `PutContainers` — `GetOriginalName()` alone.
- **Measured** probe 2c: a pile that `Map::GetPile` created at runtime and a player then dropped
  into is saved with `"heap_77.79"` in the 32-byte name field where GemRB writes 32 zero bytes;
  dropping any item outside an existing pile reaches it on the next save.
- **Fix shape** write the original name only, and let an empty name stay empty.

### GP48-2 · P3 (latent on data, reachable at runtime) · `MoveVisibleGroundPiles` has no `slot != -1` guard

- **Port** `core/Map.js:3164` drops the oracle's `assert(slot != -1)` (`Map.cpp:3170`).
  `Container::CountItems` counts by resref while `FindItem(resref, 0, skip)` also skips
  `IE_INV_ITEM_UNDROPPABLE`, so an undroppable duplicate makes `getSlotItem(-1)` `undefined` and the
  next line throws `TypeError: Cannot read properties of undefined (reading 'Usages')` out of
  `moveVisibleGroundPiles` into `ConsolidateLoot`.
- **Measured** `countItems=2`, `findItem(… ,1) = -1`, then the throw. No shipped pile reaches it
  (0 of 29 BG2:EE and 3 of 42 BG1:EE duplicate pairs, all droppable).
- **Fix shape** replace the drop with the oracle's own fatal guard spelled as a rule-12 log.

### GP48-3 · P5 · the entity-level `serializeAre` path re-emits two derived fields

- **Port** `plugins/AREImporter/AREFormat.js:1297`/`:1308` re-emit a container's stored
  `firstIndex` and an item's resref case.
- **Oracle** `AREImporter.cpp:2096–2099` recomputes `firstIndex` (0 for an outline-less container)
  and `:2043` writes resrefs with `WriteResRefUC` (upper case).
- **Measured** 29 section diffs over 25 areas on the `serializeAre(parsedEntities)` path, while the
  real save path `putArea` = `serializeAre(exportArea(map))` is 49/49 sections byte-identical —
  the debug/export path only.

### GT48-1 · P4 · the game clock keeps a sub-tick remainder the oracle discards

- **Port** `core/GlobalTimer.js:255` keeps the remainder; **oracle** `core/GlobalTimer.cpp:189`
  resets `startTime = thisTime`.
- **Measured** `GameTime` advances 6 vs 8 times over 20 × 29 ms frames and 7 vs 9 over 40 × 16 ms,
  so `StartTimer(x, 10)` expires in ≈ 10.6 s in the port against ≈ 13.8 s in the oracle.
- **Disposition** this is the deviation already recorded in
  `docs/engine/archive/decisions/2026-11-17-to-18.md:1002` (authored with the owner): the port
  keeps a fractional clock so that `RealTime` and the game clock do not drift on modern frame
  times. Kept, not re-litigated here.

### GT48-2 · P5 (latent) · `getGameTime` falls back to `0` without a log

- **Port** `core/Scriptable/Scriptable.js:365–367`: with neither `services.game` nor
  `scriptRuntime.variables.game`, `getGameTime()` answers `0` silently, so `TimerActive` stays true
  forever and `TimerExpired` never fires (rule 12). The live boot always supplies it
  (`boot.js:5460`, `AREImporter.js:241`).
- **Fix shape** one rule-12 log naming the missing service.

## Disproven premises

- **`core/Timer.cpp` does not exist**, and `Timer.h` is a header-only **wall-clock** class
  (`Timer.h`'s frame deque), unrelated to script timers.
- **None of `Game::StartTimer`, `Game::ExpireTimers`, `Game::RemoveTimer`, `Game::TimerActive`,
  `Game::GetTimerRemaining` exist**; `ExpireTimers`, `RemoveTimer` and `GetTimerRemaining` exist
  nowhere in GemRB. The real store is `Scriptable.h:248 std::map<ieDword,ieDword> scriptTimers`,
  driven by `Scriptable.cpp:1654–1686`, read by `Triggers.cpp` (`TimerActive`/`TimerExpired`) and
  written by `Actions.cpp` (`StartTimer`/`SetGlobalTimer`/`RealSetGlobalTimer`).
- **Of the four GUIScript timer bindings only `GemRB.SetTimer` exists** (`GUIScript.cpp:12362`), and
  it builds a _frame_ timer, not a script timer.
- **`SetPartyGold`/`GetPartyGold` are GUIScript bindings, not `Game.cpp` functions**;
  `Store::AcceptSale`/`AcceptPurchase`, `Game::GetProtagonist`, `AddPartyGold`, `SplitPartyGold` and
  any `GUIREC.py` gold token do not exist. There is **no** PST/`GameType` gold branch: the per-PC
  path is the `IE_GOLD` stat folded by `pcf_gold` for every game type.
- **There is no ground-pile API**: `AddGroundItem`, `GetGroundItem`, `GroundItemCount`,
  `RemoveGroundItem`, `DrawGroundItem`, a `GroundPile` type and any `GroundItem*` trigger have zero
  hits in the whole tree. A ground pile is a plain `Container` with
  `containerType == IE_CONTAINER_PILE (4)`; the real API is
  `Map::{GetPile, AddItemToLocation, AddContainer, ConsolidateContainers, MoveVisibleGroundPiles,
GetNextPile}` + `TileMap::{GetContainer, GetContainerByPosition, CleanupContainer}` +
  `Container::{AddItem, RemoveItem, RefreshGroundIcons, Draw, GetCursor}`.
- **There is no merge-on-add and no expanded-item flag**: merging lives in `Map::MergePiles` (a
  move-time operation), the item entry is `ResRef, Expired, Usages[3], Flags` masked `& 0xF` on
  write, a pile record embeds no CRE, and a pile has **no tooltip** — the cursor is its only
  name-bearing surface (`GameControl::TooltipText` is actor-only).

## Verified clean, with counts

- **Script timers** (1 634 + 349 + 37 points): the id space is unbounded (`std::map`, 506 distinct
  keys in shipped scripts), add-replaces, both predicates wrap unsigned, a timer is consumed once,
  the exact-"now" boundary, id `0`/`0xFFFFFFFF` folding, the `Math.imul` product masked at
  `setVariable`, the six global-deadline triggers, and the `Timer.h` frame deque.
- **Save/load of timers** (32 points): the GAM has **no** timer block, so numeric script timers are
  lost on load in both — while `GameTime` is stored as whole seconds and rewinds by up to 14 ticks,
  reviving an expired _variable_ deadline. Parity confirmed, not a defect.
- **Shop arithmetic** (2 163 684 points): `getRealPrice` 2 160 000/2 160 000 (Python `//` is
  `Math.floor` — correct), `StoreSession.price` 3 594/3 594, `storeRowSubtotal` 2 304/2 304,
  `GetStoreItem.Price` 88/88, buy delta 113/113, sell delta 80/80, GAM gold round trip 44/44
  byte-exact. The `Math.imul` question applies one layer up at `GUIScript.cpp:7707` (`MONEY48-6`).
- **Ground piles** (117 456 read-path comparisons over 943 AREs): signed `ReadPoint`, the unsigned
  `ReadSize` fold, field widths and `RTrim`'s strlen boundary — 921 of BG2:EE's name fields really
  do carry garbage after the NUL and both implementations zero it. Also `GetPile` 40/40,
  add/remove/`ItemCount`/ground-icons 32/32, `MoveVisibleGroundPiles` + `MergePiles` 5/5,
  `ConsolidateContainers` 2/2, `SelectObject` 18/18, `Container::GetCursor` 6/6, `PickUpItem` 7/7,
  `DropItem` 1/1, `GiveItem` → `MoveItemCore` 5/5.

## Could not measure

- No C++ binary is built here: every oracle value is transcribed source text, and the lanes caught
  and discarded their own transcription slips (a vacuous `NaN == NaN` pass, a wrong GAM gold offset
  — the port was right at 24 — and three ground-record slips).
- **Scripted reachability**: this install's `chitin.key` exposes no compiled-script payload with
  content (type 1027 holds two entries named `BGEE`/`SCHEMA`; the 3 680 type-1028 entries are MOS
  images), so trigger reachability is a token census, not a driven script.
- No renderer, no live input, no browser: the CHU half of the shop, inventory and container windows
  is argued from the Python call sites, not observed.
- The CRE `IE_GOLD` census (the PST per-PC purse) and a real savegame carrying a ≥ 2^31 purse.

## Round-49 addendum (same day)

`GP48-1`, `GP48-2` and `GT48-2` are fixed as described above, pinned by
`r2143-round49-ground-piles-and-timers.test.js` (the name field, a real
`AreaMap.moveVisibleGroundPiles` with an undroppable duplicate, and a bare `Scriptable`).

**`GP48-3` is disproven.** Reading the oracle's signature settles it: `PutContainers(stream, map,
ieDword VertIndex)` receives the starting index as a _parameter_ (`AREImporter.cpp:2061`, called with
`0` at `:2605`) and its running index advances only over the outlines `PutVertices` already wrote —
one function, one loop. The port splits the same work in two: `exportArea` builds the vertex pool and
passes the recomputed index (`at(slice)`), and the raw encoder writes what it is given. So
`firstIndex` and the item resref are **inputs** at that seam, and the only production caller supplies
the recomputed, upper-cased values — measured: 49/49 save sections byte-identical on shipped areas.
The drift the lane saw needs a decode→encode of the _decoded_ entity records, a shape no production
path builds (upstream's writer would rename and re-index it too). Correcting the encoder broke the ARE
round-trip pins, which is what disproved the row; `MONEY48-1` stays a recorded deviation on purpose.
