# Audit — `core/Game.cpp` (plan §4 item 1.5, first slice)

Round r1775. Census: `Game.js` **51.2 %** depth, 108 functions, 0 unresolved, 26 → 24 flagged after the
folds below (`npm run port:depth -- core/Game.cpp`). Oracle: `_blobs_/gemrb-master/gemrb/core/Game.cpp`
(2622 LOC).

## 1. Rows that are not in `Game.js` at all (now folded)

Five rows were reported unresolved or `SHALLOW`-by-delegation although the law is ported elsewhere.
Each is now a `FOLDED` entry naming its home, so the number stops pretending the work is missing:

| upstream                                           | home in the port                                                                          |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `CastOnRest` (`:2027–2134`, 87 LOC)                | `castOnRest`, `core/Rest.js:30`                                                           |
| `CastOnRestHealingAmount` (`:2014–2024`)           | `estimateHealing`, `core/Rest.js:17`                                                      |
| `HealingResource` / `Injured` (`:44–45`, `:56–60`) | the `{caster, ref, amount, count}` / `{actor, needed}` records `Rest.js` builds and sorts |
| `AddJournalEntry` (`:1029–1098`, 56 LOC)           | `Journal.addJournalEntry` + `#notify`, `core/Journal.js:73`                               |

`Rest.js` carries the rule-21 progress bound for the HealAll arm (the cast seam may not spend the
memorized copy) and logs when it stops; both were already pinned by `r1596-rest-castonrest.test.js`.

## 2. One real structural divergence — the restmov tables

Upstream builds **three** eight-entry arrays at construction (`Game.cpp:86–97`): `restmovies` (col 0),
`daymovies` (col 1), `nightmovies` (col 2), every slot pre-filled with `"********"`. The port built
only `restmovies`, and `getDayNightMovie`/`getRestMovie` re-queried the `restmov` 2DA on every call.

Fixed in this round:

- the constructor now builds all three arrays, defaults `"********"`, bounded to the rows the table has
  (a marked port decision: upstream loops 8 rows unconditionally, which on a short table would write
  the importer's `*` placeholder into the remaining slots);
- `getDayNightMovie` reads `nightmovies`/`daymovies` — the day → nightmovies inversion
  (`Game.cpp:1508–1510`) unchanged;
- `getRestMovie` delegates the area-dependent case to `getDream(map)` exactly as upstream does
  (`Game.cpp:1980–1986`: `if (dream == 0 || dream > 7) movie = GetDream(area); else
movie = &restmovies[dream];`), instead of re-deriving the row from the table;
- `getDream`'s fallback is `"********"`, matching the array's own default.

On real data the _selected_ movie is identical; what changed is where the law lives and what a game
without `restmov.2da` (or with a short one) answers. Pins: `r1775-restmov-arrays.test.js` (4 tests,
including a getter-reads-the-array check that a table re-query would fail).

## 3. A suspicion the oracle disproved — `GetPC`'s `onlyAlive`

`GetPC` (`:222–237`, 13 LOC → 3) looked like a compaction: "return the slot-th _living_ party
member". The first version of this round's change implemented that and was wrong. Upstream decrements
its counter on **every** pass:

```cpp
for (const auto& pc : PCs) {
    if (IsAlive(pc) && !slot) return pc;
    --slot;
}
```

so a dead member still consumes its slot, and the answer is `pcs[slot]` when that member is alive,
null otherwise — exactly what the port already did. Reverted, documented in the method's comment (the
trap is now written down where the code is), and pinned by `r1775-getpc-alive-slot.test.js` (3 tests).
`GetPartySize` (`:510–523`) _does_ count only the living and is faithful (`filter(isAlive)`).

## 4. The remaining flags, read

| row                                                                                                                                                                                                                                                                                                  | disposition                                                                                                                                   |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `CanPartyRest` `:1744–1846` (75/24 → 45/26)                                                                                                                                                                                                                                                          | **complete**: more JS branches than upstream; UNCITED because the cites sit on the helper calls.                                              |
| `dump` `:2385–2411`                                                                                                                                                                                                                                                                                  | developer dump; JS is the port's richer form (24 LOC vs 20) and one branch instead of three because the sections are a loop.                  |
| `GetPC`, `DelPC`, `DelNPC`, `GetGlobalActorByGlobalID`, `GetPartySize`, `GetNPC`, `FindPC`, `FindNPC`, `InStore`, `InParty`, `IsAlive`, `SetPartySize`, `SetMasterArea`, `SetProtagonistMode`, `IsTimestopActive`, `AddMap`, `TimeStoppedFor`, `GetActorByGlobalID`, `GetMap`, `GetSelectedPCSingle` | **accessor cluster**, 1–13 upstream LOC each, compact (`find`/`filter`/`switch` forms). The one non-obvious member (`GetPC`) is pinned above. |
| `AddJournalEntry` `:1100–1103` (OVERLOAD)                                                                                                                                                                                                                                                            | the loaded-entry overload → `appendLoadedEntry` (`Journal.js:129`).                                                                           |

## 5. What remains for item 1.5

The plan's note also names **dream/interruption**, **banter timing** (already pinned by
`game-banter.test.js` + `r1569`), and **`AdvanceTime` door/tileset/movie triggers** — `advanceTime`
(`Game.js:926`) was read against `Game.cpp:1429–1512` this round and matches section by section
(weather bit, clock update, expiry, day/night song, con/heal + regeneration, auto-lock doors, familiar
teleport, fatigue timers, `ChangeMap` + the daylight movie). Remaining: `Game::Update`'s state-override
branches and reputation/XP edge cases, in a later slice.

Pins: `r1775-restmov-arrays.test.js`, `r1775-getpc-alive-slot.test.js`.

## 6. r1818 — the small accessors are a compact-body cluster, and GM-1 is disproven

The r1775 slice left `Game.cpp`'s census at 51.2 %. Re-running it after the r1813–r1817 tooling fixes gives
**52.4 % · 21 flags · 0 unresolved**, and the whole flag list is the roster accessors:

| row                                                                                                                                                           | verdict                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GetPC`, `DelPC`, `DelNPC`, `GetGlobalActorByGlobalID`, `GetPartySize` (SHALLOW)                                                                              | **faithful, compact** — the C++ spends 11–13 lines on bounds checks and loops the port writes in 1–4 lines with the same law (`getPC`'s `onlyAlive` keeps the raw slot, `delPC` keeps the selection pass, `delNPC` has none) |
| `GetPC` specifically                                                                                                                                          | **GM-1 is disproven** — see below                                                                                                                                                                                            |
| `FindPC` ×1, `FindNPC` ×2, `GetMap`, `GetSelectedPCSingle` (OVERLOAD)                                                                                         | name/overload pairings, one JS body each                                                                                                                                                                                     |
| `DelNPC`, `IsTimestopActive`, `SetProtagonistMode`, `AddMap`, `InStore`, `InParty`, `GetActorByGlobalID`, `GetNPC`, `SetPartySize`, `SetMasterArea` (UNCITED) | cite hygiene — trailing `// Game.cpp:NNN` comments sat outside the scanned body or were missing entirely; docs added, plus six bare cites named by `port-depth --fix-bare-cites`                                             |

### 6.1 GM-1, proposed and disproven in the same round

Reading `getPC` against `Game.cpp:222–237` looks like a bug at first: the port returns null when the _indexed_ PC
is dead, while upstream appears to "walk to the next living PC". It does not. `--slot` sits **outside** the
`IsAlive` test (`:233`), so the slot is the array position: a dead occupant consumes its own slot and the walk
runs off the end (unsigned underflow upstream, a negative counter here) — null either way. The port was already
on the oracle, and `r1694-truthfulness-highs.test.js` pins exactly this ("DISPROVEN: getPC(onlyAlive) indexes the
array, the dead consume a slot"). The proposed fix was reverted the moment that pin failed; the doc comment now
carries the reading so the next round does not re-open it. Found-issues row: **GM-1 disproven**.

Census after the cite pass: **10 flags / 0 unresolved / 6 folded / depth 52.4 %** — the ten are the SHALLOW and
OVERLOAD rows above. Item 1.5's remaining subjects (from r1775) are the rest/dream chain, banter timing, the
`AdvanceTime` door/tileset/movie triggers and the PST maze (§11 deferral); none of them is a census flag, so they
are the next round's reading order rather than this one's.

## 7. r1819 — AdvanceTime pinned, banter re-confirmed, item 1.5 closes

`advanceTime` (`Game.cpp:1429–1513`) was read section by section in r1818 and **matched the oracle**: the hour
bucket and the `GameTime` update, the `healOnly` suppression, the weather/clock/item-expiry block, the day/night
song (`IsDay(before) != IsDay(after)`), the `add >= hour_size` pass (comment reset, regeneration via the
`State:Regenerating` effect or the constitution rate, `AutoLockDoors`, the familiar move in `AT_DAYNIGHT` areas),
the fatigue timers under `!fatigue`, and the `ChangeMap(IsDay())` tileset swap with its transition movie. Two
details are worth writing down because they read as bugs and are not:

- **`healOnly`** is upstream's `GetDictionary().Get("Heal Party on Rest", 0) == 99` (`:1436`), a value `RestParty`
  writes into the shared dictionary around its repeat loop (`:1942`, `:1947`). The port's `getDictionary` service
  is a getter seam with no writer, so `RestParty` sets a private `#restHealOnly` flag and `advanceTime` consults
  both. Nothing else reads that key, so the two forms are equivalent; the deviation is now stated at the flag.
- **The transition movie's table is named for the state it leaves**: `IsDay()` false selects `daymovies`
  (`:1507–1511`), i.e. entering night plays the _day_ clip. A test written the intuitive way round fails, and did.

New pins (`r1819-game-advancetime.test.js`, six tests): hour-bucket gating, heal-only suppression, regeneration
vs constitution-rate healing, the fatigue timers, the tileset movie (real change only, and never for a scripted
change), and the familiar move gated on `AT_DAYNIGHT`.

Banter was already pinned (round 936, `game-banter.test.js`): `CheckBored`'s threshold/reset, `CheckAreaComment`'s
600-tick and 16 % gates, and `CheckPartyBanter`'s block flag/time, combat, `size < 2`, `banttimg` frequency and
probability, the originator's map and the exportable-target filter — so the plan's `game-banter.test.js` /
`game-time.test.js` deliverable for this item is met. The rest/dream chain has its own pins
(`r1594-game-rest-cluster.test.js`). The PST maze stays deferred to §11 by the plan.

**Item 1.5 closes**: census 10 flags / 0 unresolved / depth 52.4 %, every flag a compact-body or overload
artifact; `AdvanceTime`, banter and the rest chain each carry their pins.
