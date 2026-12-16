# Audit — party roster persistence and reconstruction (round 57 lane)

Read-only audit of how a GAM's party/NPC records become the live roster, and of every path that can
silently drop a party member. Lane artefacts live in `grb-tmp/round57/party-roster/` (10 probes, 5
runners, 2 surveys, raw JSON).

The subject is the owner's report: _"first game load works well, but the second game load has something
broken and Imoen leaves the party — something is not initialised correctly or initialised twice."_ An
earlier round already disproved the mechanical paths that _delete_ a member on a load
([boot order](../../mechanics/runtime/boot-order.md), r2115 census: 18 call sites, only three
definitions, the two load-reachable ones gated off on retail BG2:EE). This lane asks the other half:
what does a load do to the roster when it does **not** finish, or when two loads are asked for.

## Method and data

No C++ binary was buildable here (no SDL2/Python toolchain in the checkout), so the oracle side is a
model transcribed line by line from the C++, with the source line written next to every step
(`GAMImporter.cpp:460`, `Game.cpp:446`, `:497–500`, `:304–318`, `Interface.cpp:2507–2620`). The port
side is **executed** through the real path — `setupLoadGame` → `QF_LOADGAME` → `handleFlags` →
`loadSavedGame` → `GAMImporter.importSavedGame` → `joinParty`/`addNPC` → `QF_ENTERGAME` →
`runEnterGame` → `consolidateParty` — booted headlessly on the BG2:EE install with the save filesystem
over an in-memory OPFS (nothing is written into `_blobs_`).

The retail slot is **still empty**, so the real-data GAM is one the port itself wrote from a real game
(hero + Imoen, Minsc, Jaheira, Yoshimo, Aerie joined out of `BALDUR`), proven faithful to its records by
a byte-identical re-envelope control: `parseGam` → `serializeGam` reproduces all **67 212 bytes**
(`sha256 549fbecd53af…`). Every adversarial variant is that file with one 16-bit field changed.

All Node runs: `GRB_MEM_GUARDED=1 node --max-old-space-size=1024 …` (rule 22), never `timeout`.

## Totals

| probe                          | runs                 |               points |       matched |  mismatched |
| ------------------------------ | -------------------- | -------------------: | ------------: | ----------: |
| three loads of one slot        | 3 loads + snapshot   |                   16 |            16 |           0 |
| adversarial GAM matrix         | 8 loads + 2 modelled |                   10 |             7 | 2 (+1 void) |
| `ConsolidateParty` termination | 7 shapes             |                    7 | 4 (+3 shared) |           0 |
| failures + duplicate names     | 4 loads + 2 lookups  |                    6 |             4 |           2 |
| shared external CRE            | 2 loads × 3          |                    6 |             6 |           0 |
| script-name round trip         | 2                    |                    2 |             2 |           0 |
| dead party member              | save + load          |                    3 |             3 |           0 |
| last member leaves             | 1 call               |                    1 | 1 (oracle UB) |           0 |
| two loads in flight            | control + race       |                    3 |             1 |           2 |
| **total**                      |                      | **54 (1 void → 53)** |        **47** |       **6** |

All six mismatches are accounted for: PR57-1 ×1, PR57-2 ×2, PR57-4 ×1, PR57-7 ×2.

## Findings

### PR57-1 (P1) — a load that fails after the reset destroys the running game and leaves an empty roster

- **Port:** `boot.js:8440–8468` (`resetForLoad`, `game.reset()` at `:8456`), called _first_ at `:8308`
  (campaign arm) and `:8363` (save arm); `core/Game.js`'s `reset`/`this.pcs = []`, `this.npcs = []`.
- **Oracle:** `Interface::LoadGame` (`Interface.cpp:2507–2620`) fills `std::unique_ptr<Game> newGame`
  and publishes it only at `game = std::move(newGame)` (`:2607–2608`); the `cleanup:` label at
  `:2618–2620` logs and returns with the old `game` still alive. A failed load is all-or-none.
- **Difference:** the port mutates the live game before it knows the load can complete. `handleFlags`
  catches the rejection (`core/Interface.js:3934–3957`), logs and calls `loadFailed?.(err)` — but only
  the **pre-game** loop supplies that seam (`boot.js` `loadFailed: guiHooks.entryFailed`); the in-game
  loop (`updateGameLoop`) passes `game`, `loadGame`, `quitGame`, `closeAllWindows`, `enterGame`,
  `resetTimer`, `guiscript` and nothing else. So a load started from the in-game load window is only
  logged, and the host keeps drawing an engine with no party and no area.
- **Measured** (last 64 bytes of the GAM chopped): `reachedEnterGame=false`, **`pcs=0`, `npcs=0`,
  `maps=0`, `currentArea=""`**. The `BROKEN` and `emptyParty` variants are identical.
- **Why it is the owner's symptom:** any load failure — truncated or odd GAM, missing WMP, missing
  area, a bad party record — costs the player the whole party instead of returning them to their game.
  "Initialised twice and never finishes" is this shape.

### PR57-2 (P3) — an invented refusal: a save with no PC records is rejected where the oracle loads it

- **Port:** `boot.js:8365` `if (!gam.party.length) throw new Error("Saved game has no party");`
- **Oracle:** no such check. `GAMImporter.cpp:174–189` loops `for (i = 0; i < PCCount; i++)` and imports
  nothing when `PCCount == 0`; `ConsolidateParty` on an empty `PCs` is a no-op (`Game.cpp:305`
  `int max = (int) PCs.size();` → 0). Grepping `core/Interface.cpp` and
  `plugins/GAMImporter/GAMImporter.cpp` for `no party`/`PCCount == 0` finds nothing.
- **Measured** (`emptyParty`, `party=[]`): oracle model `pcs ""`, `npcs 17`, loads; port
  `reachedEnterGame=false`, `pcs=0`, `npcs=0` — refused, and (through PR57-1) the running game is
  already gone.
- **Note:** the port's own comment beside it says the slot validation was removed because
  `ConsolidateParty` repairs the numbering on EnterGame (R15-5, r2105). The empty-party check survived
  that round.

### PR57-3 (P3) — `ConsolidateParty` has no progress clause: duplicate or zero `InParty` spins forever

- **Port:** `core/Game.js:1889`; **oracle:** `Game.cpp:306`.
- **Measured:** both sides run 226 M / 314 M / 298 M iterations in 4 s on a roster with a duplicate or
  zero `InParty`. Faithful to the oracle — recorded because a **mod-written save with two records
  claiming one slot hangs the load** in both engines, and the port is where it can be bounded.

### PR57-4 (P4) — the saved area is resolved from the raw record, not the joined actor's `InParty`

- **Port:** `plugins/GAMImporter/GAMImporter.js:251,270` — `gam.party.find((record) => record.partyOrder === gam.npcAreaViewed)`.
- **Oracle:** `GAMImporter.cpp:179`, after `JoinParty`:
  `if (newGame->version != GAMVersion::PST && static_cast<ieWord>(actor->InParty - 1) == newGame->NPCAreaViewed) { newGame->CurrentArea = actor->AreaName; }` —
  and `JoinParty` (`Game.cpp:498–500`) rewrites `InParty = size + 1` when the record's slot was 0, so
  the comparison uses the **post-join** value.
- **Measured** (`viewedFfff`: `party[0].partyOrder = 0xffff`, its `area = "AR0601"`, header
  `npcAreaViewed = 0xffff`): port `currentArea = AR0601`; oracle model → `AR0602` (`STARTARE`'s row).

### PR57-5 (P5) — `importGame`'s "fresh game" guard is the only double-import barrier, and it is a port addition

- **Port:** `GAMImporter.js:131–132`. **Oracle:** none — upstream cannot double-import because
  `LoadGame` builds a new `Game`. The guard is a good addition; recorded so no later round "cleans" it.

### PR57-6 (P5) — `AddNPC` never de-dupes by name, so a PC and an NPC can both be "Imoen"

- **Port:** `core/Game.js` `addNPC`; **oracle:** `Game::AddNPC` (`Game.cpp:446`) — identical, no
  duplicate check. Faithful; the risk is script-level (`FindPC`/`GetActorByGlobalID` by name).

### PR57-7 (P2) — two loads in flight: the requested slot is not the slot you get, and the failure is silent

- **Port:** `boot.js:6896` `loadGame: pumpLoadGame` — `GemRB.LoadGame` is wired to the **immediate**
  loader, not to the queue; both loaders call `resetForLoad()` first on the same in-place `Game`, and
  nothing carries a per-load token (`requireActiveLoad` checks only that the session is open).
- **Oracle:** `GemRB.LoadGame` is `core->SetupLoadGame(save, …)` only (`GUIScript.cpp:324–331`) — it
  records `gameToLoad` and raises `QF_LOADGAME` (`Interface.cpp:2500–2504`); `HandleFlags` consumes it
  once (`:845–851`). A second request before the frame **replaces** the queued holder: last request
  wins, deterministically, and two loads cannot interleave because `LoadGame` is synchronous.
- **Measured** (slot A = hero+Imoen+Jaheira, slot B = the same + Minsc):
  `loadGame(A); loadGame(B)` → `A: fulfilled`, `B: rejected ("Campaign template requires a fresh
game")`, and the final roster is **slot A** (`npcs 20`) where slot B was asked for. The rejection is
  only a rejected promise inside the binding: no user-visible error, no load screen.
- **Consequence:** a double-fired load (double-clicked button, a script calling `GemRB.LoadGame`
  twice, a host retry) leaves the player in the first slot — a valid game with the older, smaller
  party. That reads exactly as "the second load is broken and a companion left the party".

### PR57-8 (P4) — the host holds `const party = eng.game.pcs`, which every load replaces

- **Port:** `apps/game/main.js:961`; **oracle:** `Game.cpp` semantics — a load swaps the Game, so any
  cached array is stale by definition. The host's copy keeps pointing at the pre-load array.

## Matched and worth knowing

Three loads of one slot are identical (`1c58cb4ae9136e7e`, 6 PCs, 17 NPCs, 0 stale actors). A gap in
party order, order 7, zero order, a record in both arrays, a party of 7, a dead PC and a shared
external CRE all match the oracle model. The hero's `"FIGHTER"` → `"None"` script name matches
`PutActorBG` (`CREImporter.cpp:2310`). `ConsolidateParty`'s seven shapes match. A dead member round-
trips. The "last member leaves" call matches the oracle's own undefined behaviour.

## Could not measure

No C++ binary (the oracle side is a line-by-line model). No player save (`_blobs_/**/save` is empty), so
the GAM is one the port wrote, re-envelope-exact. The GUILOAD window and the page-reload host flow were
not driven; no video/portrait rendering; classic BG2, IWD2 and PST were not measured; per-load RSS was
not sampled.
