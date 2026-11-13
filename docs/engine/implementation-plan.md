# Implementation & testing plan — crucial engine parts first

Companion to (not a copy of) [`_plan_/plan.md`](../../_plan_/plan.md):
that document is the high-level architecture and milestones; this one is
the **execution order driven by the behavior specs in
[`specs/`](./specs/)** — what to build, in what order, what to mock, and
how each step is proven. Every step lands with tests and its own commit.

## 0. Where we are

**Current position: round 291 (2026-11-13).** The full round-by-round history is the
append-only [`decisions.md`](./decisions.md) log; this section is only the living
summary. The player-facing rules and coverage are in the
[mechanics reference](mechanics/index.md); the systematic code-vs-oracle audit is the
[parity recheck plan](./parity-recheck-plan.md); the feature-gap view is the
[gap review](./gameplay-gap-review.md).

**Strategy (round 205 pivot):** a faithful full port of the GemRB core — translate
behavior + structure with every quirk kept and cited — behind the strict
[platform interface](./platform-interface.md) (round 206), rather than selective
feature polishing. See [full-port-plan.md](./full-port-plan.md) for the C++→JS
conventions and the subsystem map.

### Done (milestone level)

- **Formats & resources (M1):** every gameplay format parses byte-exact with synthetic
  - real-disc tests; the preservation parser sweep added VVC/CHU/EFF-V2/FNT/VEF/VAR/WFX
    (rounds 202–204). Coverage table: [format-coverage.md](./format-coverage.md).
- **Rendering & movement (M2):** ARE→WED→TIS→MOS floor, depth-sorted BAM sprites,
  day/night tint, fog, door art; A* + `DoStep` with pixel-exact goal test and LOS.
- **Simulation (M3, strong):** tick loop, staggered BCS scripting, the faithful combat
  hit chain (THAC0/APR/GetDefense/LuckyRoll/saves/resists, typed damage, dual-wield +
  proficiency, ranged ammo, projectiles), ~50+ opcodes with full timing/refresh, the
  spell-protection/immunity family (ops 101/201/204/205/206/223/226/259) and the full
  magic-resistance check. The authored opening dungeon plays end-to-end.
- **Dialog & journal (M4):** DLG state machine, recruitment, quest journal, banter timer.
- **GUI (M5, in progress):** frosted-glass Preact shell, window manager v2, party/action
  docks, game log, spellbook/map/journal, HUD; creature/script/dialog harnesses.
- **Persistence (M6, core):** native GAM/SAV round-trip, browser autosave/resume,
  quicksave (F2/F3), ZIP export/import; stores, world-map travel, level-up, rest.
- **Correctness:** constant-table audit vs the oracle found + fixed the `FX_RESISTANCE`
  inversion (round 227); verified tables recorded in
  [correctness-audit.md](./correctness-audit.md).

### Next (faithful-port priority order)

Per [full-port-plan.md](./full-port-plan.md): (1) core tick/update order
(`Interface`→`Game::Update`→`Map::Update`→`Scriptable::Update`→`EffectQueue::Refresh`)
— **pass 1 done round 233**: 11 laws landed (queue Y-order, display cleanup,
current-area-only, eviction guard, JUSTDIED, countdown arm, charmed throttle,
SUMMONDISABLE, travel exemption, mid-pass skip) + the manifest normalized;
(2) EffectQueue full timing/refresh/stacking/dispel; (3) `Actor::RefreshEffects` stat
rebuild ordering; (4) GameScript action/trigger census; (5) Inventory/Spellbook/
Projectile quirk passes; (6) animation/rendering faithful port. The
[parity recheck plan](./parity-recheck-plan.md) drives the recursive verification of
each, and the [gap review](./gameplay-gap-review.md) tracks campaign-depth gaps
(casting time/concentration, condition setters, turn undead/bard song, stealth, full
save compatibility).

Selection principle: **the sim must reach "an actor walks, sees, casts,
dies, and the game can save/load around it" with zero rendering, zero
audio, zero Python GUI.** Everything else is a mock that records calls.

## 1. Phase order

| #   | Deliverable                                                                         | Spec                                         | Mocks used                                                                           | Proof                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | ARE entity decode (`parseAREEntities`) + entity overlay in the web viewer ✅        | [are-entities.md](./specs/are-entities.md)   | none (pure decode)                                                                   | golden offsets on AR0601/AR0500; synthetic ARE writer round-trip                                                                          |
| 2   | CRE V1.0/V1.1 codec (stats, items, effects, script slots) ✅                        | [cre-format.md](./specs/cre-format.md)       | none                                                                                 | round-trip on real CREs from demo BIFs; field spot-checks vs IESDP                                                                        |
| 3   | Tick loop + World/Game/Map skeletons, `advanceTicks(n)`, freeze/pause ref-count ✅  | [tick-loop.md](./specs/tick-loop.md)         | renderer (no-op), audio (recorder), GUI (event queue)                                | clock math unit tests; determinism trace (two runs identical)                                                                             |
| 4   | Searchmap + A* + DoStep/ScaleDeltas movement ✅                                     | movement-pathfinding.md                      | door _state_ kept but door _scripts_ stubbed; bump/backoff = hold + 15-tick re-issue | maze fixtures; golden DoStep traces (BG2 rate-15, sub-pixel, diagonal)                                                                    |
| 5   | BCS subset: parse → slots → staggered TickScripting → action queue with ~30 actions | bcs-interpreter.md                           | unimplemented triggers/actions = logged stubs with allowlist                         | CI: every trigger/action id in demo BCS files resolves or is allowlisted; scripted scenarios (guard chases intruder) as integration tests |
| 6   | EffectQueue + RefreshEffects + ~25 opcodes; ITM/SPL decode                          | effects.md                                   | remaining opcodes = allowlisted no-ops                                               | golden stat snapshots; delayed-mode transitions; dispel tests                                                                             |
| 7   | Combat & projectiles subset (melee swing, one projectile spell end-to-end)          | effects.md §4 + Projectile facts in overview | GUI targeting click → direct `CastSpell()` call in harness                           | `Magic Missile` hits scripted dummy: HP change + trace                                                                                    |
| 8   | Dialog: DLG decode → DialogHandler state machine → JS overlay                       | dialog.md                                    | TextArea → DOM overlay (web) / headless driver (node)                                | scripted conversation changes journal/globals; external-link retarget test                                                                |
| 9   | Save/load: SAV archive, GAM, area swap-out round-trip                               | savegame.md                                  | BMP preview (skip), stores (no-op)                                                   | synthetic Game → save → load → deep-equal; swap-out idempotence                                                                           |
| 10  | Rest-time pass, spawn reactivation, day/night swap                                  | tick-loop.md §spawns, are-entities.md §3.9   | none left                                                                            | scripted rest interrupted by spawn (fixture area)                                                                                         |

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
full save compatibility) are tracked in the [gap review](./gameplay-gap-review.md),
not deferred here — they are breadth on top of the proven architecture.

_Landed since the original plan:_ stores + services, world-map travel + encounters,
combat depth (criticals, full THAC0/APR/GetDefense, dual-wield, ammo), level-up,
native save/load. These were once "deferred"; they are now core (see §0).
