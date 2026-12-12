> Historical snapshot. See [port status](../port-status.md) for current progress.

# Implementation & testing plan — crucial engine parts first

Companion to (not a copy of) `_plan_/plan.md` (deleted after `26dbfabf`):
that document is the high-level architecture and milestones; this one is
the **execution order driven by the behavior specs in
[`specs/`](../mechanics/index.md)** — what to build, in what order, what to mock, and
how each step is proven. Every step lands with tests and its own commit.

## 0. Where we are

**Current position: round 308 (2026-11-13).** Progress is reported in exactly one
place: **[port-status.md](../port-status.md)** (generated from `port-manifest.json`,
the single source of truth — `npm run port:report`). The strategy for porting
**all** of GemRB is the **[full-port roadmap](full-port-roadmap.md)**: a
mechanical completeness ledger (492 oracle files), structural 1:1 translation in
dependency waves, the working sim kept as behavioral reference until the faithful
core swaps in. The append-only [`decisions.md`](../decisions.md) log carries the
round-by-round history; the [mechanics reference](../mechanics/index.md) carries
player-facing rules; the [parity recheck plan](../parity-recheck-plan.md) drives
the recursive code-vs-oracle audit.

**Strategy (round 205 pivot, round 308 completion contract):** a faithful full
port of the GemRB core — translate behavior + structure with every quirk kept and
cited — behind the strict [platform interface](../platform-interface.md) (round
206). See [full-port-plan.md](../plans/full-port-plan.md) for the C++→JS conventions and
[full-port-roadmap.md](full-port-roadmap.md) for the waves, the per-file loop,
and the finish line (zero unported files in the ledger).

The phase table below (§1) is the original M1–M6 execution order, kept for
historical reference — all ten phases landed; the roadmap's waves supersede it
as the work queue.

Selection principle: **the sim must reach "an actor walks, sees, casts,
dies, and the game can save/load around it" with zero rendering, zero
audio, zero Python GUI.** Everything else is a mock that records calls.

## 1. Phase order

| #   | Deliverable                                                                         | Spec                                                      | Mocks used                                                                           | Proof                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | ARE entity decode (`parseAREEntities`) + entity overlay in the web viewer ✅        | [are-entities.md](../mechanics/resources/are-entities.md) | none (pure decode)                                                                   | golden offsets on AR0601/AR0500; synthetic ARE writer round-trip                                                                          |
| 2   | CRE V1.0/V1.1 codec (stats, items, effects, script slots) ✅                        | [cre-format.md](../mechanics/resources/cre-v1.md)         | none                                                                                 | round-trip on real CREs from demo BIFs; field spot-checks vs IESDP                                                                        |
| 3   | Tick loop + World/Game/Map skeletons, `advanceTicks(n)`, freeze/pause ref-count ✅  | [tick-loop.md](../mechanics/runtime/tick-loop.md)         | renderer (no-op), audio (recorder), GUI (event queue)                                | clock math unit tests; determinism trace (two runs identical)                                                                             |
| 4   | Searchmap + A* + DoStep/ScaleDeltas movement ✅                                     | movement-pathfinding.md                                   | door _state_ kept but door _scripts_ stubbed; bump/backoff = hold + 15-tick re-issue | maze fixtures; golden DoStep traces (BG2 rate-15, sub-pixel, diagonal)                                                                    |
| 5   | BCS subset: parse → slots → staggered TickScripting → action queue with ~30 actions | bcs-interpreter.md                                        | unimplemented triggers/actions = logged stubs with allowlist                         | CI: every trigger/action id in demo BCS files resolves or is allowlisted; scripted scenarios (guard chases intruder) as integration tests |
| 6   | EffectQueue + RefreshEffects + ~25 opcodes; ITM/SPL decode                          | effects.md                                                | remaining opcodes = allowlisted no-ops                                               | golden stat snapshots; delayed-mode transitions; dispel tests                                                                             |
| 7   | Combat & projectiles subset (melee swing, one projectile spell end-to-end)          | effects.md §4 + Projectile facts in overview              | GUI targeting click → direct `CastSpell()` call in harness                           | `Magic Missile` hits scripted dummy: HP change + trace                                                                                    |
| 8   | Dialog: DLG decode → DialogHandler state machine → JS overlay                       | dialog.md                                                 | TextArea → DOM overlay (web) / headless driver (node)                                | scripted conversation changes journal/globals; external-link retarget test                                                                |
| 9   | Save/load: SAV archive, GAM, area swap-out round-trip                               | savegame.md                                               | BMP preview (skip), stores (no-op)                                                   | synthetic Game → save → load → deep-equal; swap-out idempotence                                                                           |
| 10  | Rest-time pass, spawn reactivation, day/night swap                                  | tick-loop.md §spawns, are-entities.md §3.9                | none left                                                                            | scripted rest interrupted by spawn (fixture area)                                                                                         |

Each phase's tests are listed at the bottom of its spec — the specs _are_
the test plans; this table only sequences them.

## 2. Mock table (less-important subsystems)

| Subsystem                 | GemRB has                              | Mock for phases 1–10                                                                                                            |
| ------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Video/OpenGL renderer     | full SDL/OpenGL pipeline               | **none** — headless sim; `apps/web` viewer reads state, never writes it                                                         |
| Audio (OpenAL)            | positional mixer                       | `packages/sim/src/adapters/audio-recorder.js` — collects `{resref, pos, channel}` events, assertible in tests                   |
| GUIScript (Python)        | embedded interpreter + 100s of scripts | JS event bus: `dialog:open`, `gui:button`; the web overlay implements the handful we need; scripts' logic lives in sim, not GUI |
| Movie/AVI, MVE audio      | cutscene players                       | skipped; `PlayMovie` action = allowlogged stub                                                                                  |
| Pathfinding worker thread | async queue                            | sync A* (see movement spec); Web Worker later behind same interface if needed                                                   |
| BMPWriter portraits       | save previews                          | omitted in saves (GAM/SAV carry everything playable)                                                                            |
| Plugins/loader            | runtime dlopen-ish                     | plain ES imports + object-map opcode/action tables                                                                              |
| Steam/cloud, ini config   | platform glue                          | `SaveWriter`/`SaveReader` interfaces; node-fs + memory adapters only                                                            |

The rule that keeps mocks honest: **a mock records and never decides.**
If a mocked subsystem can change sim state, it's not a mock anymore and
must move up the phase table.

## 3. Cross-cutting test strategy

1. **Golden fixtures** (committed, synthetic, generated by repo
   scripts): tiny KEY/BIF wrappers around hand-built ARE/CRE/BCS/SPL
   files — deterministic, reviewable, no game data in git.
2. **Real-disc checks** (run only when `_blobs_/bg2-demo` present,
   `GRB_TEST_DATA=1`): stride/count assertions on AR0601, AR0500,
   real CREs, real BCS compile-whole-file tests.
3. **Differential traces vs GemRB** (phase 5+): run the _same_ scripted
   scenario under a stock GemRB build with `DEBUG` pathfinder/script logs
   (manual, out-of-band), diff tick-by-tick actor positions/decisions.
   We keep expected traces as fixtures; GemRB itself never enters the
   test harness.
4. **Determinism fuzz**: seeded splitmix64 injected everywhere RNG is
   touched; any `Math.random`/`Date.now` in `packages/sim` fails lint —
   same-seed reruns must match byte-for-byte on state dumps.
5. **Property tests** for pure math: ScaleDeltas, A* never crosses
   IMPASSABLE, explored-bitmap round-trip, fx record offsets.

## 4. Definition of "engine core done" (exit criteria for this plan)

A scripted, headless scenario — party enters `AR0601` (Waukeen's
Promenade), an actor runs a real BCS script, walks a path, a hostile
action starts dialog, a spell with a projectile damages and applies an
effect, the game saves, reloads, and the world continues — with **all**
assertions above green on Node 20+ and the web build merely watching the
same state. That is the moment this becomes "an engine capable of
running old classics", and everything after is breadth (opcodes, GUI
coverage, other engines' variants), not architecture.

## 5. Deferred (deliberately)

Still out of scope until the faithful core port proves out: PST/IWD/EE format drift
(BG2:SoA first), a PixiJS/WebGL renderer swap (Canvas2D + DOM suffices), WASM
acceleration (only if A*/effects profiling demands it), multiplayer, and the Python
GUIScript layer (replaced by direct JS — behavioral equivalence only for what scripts
observe). Campaign-depth gaps that remain (casting time/concentration, wild magic,
turn undead/bard song, stealth toggles, rest interrupts, authored encounter areas,
full save compatibility) are tracked in the [gap review](gameplay-gap-review.md),
not deferred here — they are breadth on top of the proven architecture.

_Landed since the original plan:_ stores + services, world-map travel + encounters,
combat depth (criticals, full THAC0/APR/GetDefense, dual-wield, ammo), level-up,
native save/load. These were once "deferred"; they are now core (see §0).
