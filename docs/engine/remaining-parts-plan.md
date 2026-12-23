# Plan for the parts of the GemRB port that are still missing

Written 2026-12-06 at **r1766** (`6cb2a787`, branch `truthfulness-sweep`). This file is a plan, not
a status page. Progress figures live only in the generated [port status](port-status.md)
(AGENTS.md rule 7). Per-round history goes in [decisions](decisions.md), and verification findings go in
[found issues](found-issues.md). The figures below are a **snapshot** taken to size the work. Do not
update them here. Re-run the tools instead.

Related plans: [full-port roadmap](archive/full-port-roadmap.md) (waves and per-file loop),
[remaining port plan](archive/remaining-port-plan.md) (how to pick one slice per round),
[parity re-check plan](parity-recheck-plan.md) (audit method), [boot plan](plans/boot-plan.md) (UI
strategy).

Each numbered entry below narrates one round in the order it ran, so the `Next:` inside an entry names
the slice that round handed on, not work still waiting: the later round that took it up is narrated
further down the file. Paths under `grb-tmp/` are named as they were — the directory is gitignored, so
a probe is not in a fresh checkout.

---

## 1. Starting point (snapshot at r1766)

| Measure                              | Value                                                                                                     | Source                                                                                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Realistic structural coverage        | 91.4 % (130,422 / 142,756 must-port LOC)                                                                  | `port-status.md` "At a glance"                                                                                                                   |
| Remaining structural work            | 12,334 LOC across 50 must-port partial files                                                              | same                                                                                                                                             |
| Not-started files                    | 0                                                                                                         | same                                                                                                                                             |
| Method-name census (class partials)  | **1,305 / 1,305 present, 0 missing** in 22 class-based partials                                           | `npm run port:methods` (run for this plan)                                                                                                       |
| Script / opcode / Python name census | 629 / 426 / 139 / 14 script names · 375 FX / 113 IWD / 25 PST opcodes · 278 / 278 Python names            | [wave 16 report](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-parity-wave16-2026-12-06.md) §7 |
| Open audit rows                      | **0** (wave 16's 45 rows closed in r1766: 36 fixed, 6 recorded, 3 closed without change)                  | `decisions.md` r1766                                                                                                                             |
| Bulk-translated markers              | 224: 223 test-pinned, 1 code-reviewed, 0 unchecked                                                        | `port-status.md` "Verification status"                                                                                                           |
| `verified` markers with no real test | **491** (470 name no test, 21 name a missing test file)                                                   | same                                                                                                                                             |
| Seam-kind partials outside must-port | 16 GUI files (`View`, `Window`, `WindowManager`, `TextArea`, `Font`, `EventMgr`, `GUIScriptInterface`, …) | `port-manifest*.json`, `kind: "seam"`                                                                                                            |
| Deferred game targets                | BG1:EE, IWD:EE, IWD2, PST:EE until BG2:EE is right (AGENTS.md)                                            | wave 16 `W16-S4-02` deferral                                                                                                                     |

Every figure in this table is **r1766's**, kept as the plan's baseline. One caveat on the LOC
figures: they were produced before wave 39 fixed the ledger's line count, which counted the
empty tail after a file's final newline and so overstated every file by one line (492 in all
across the oracle). The live number is the generated [port report](port-status.md) and is deliberately not repeated here: rule 7 keeps progress in one place, and a snapshot that starts tracking the present is no longer a baseline.

### 1.1 What "missing" means now

Every upstream file, class method and registered name already has a counterpart. What remains
falls into five kinds of debt. Each needs a different kind of work:

| Kind                    | What it is                                                                                                      | How we find it                                | Section |
| ----------------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------- |
| **A. Ledger truth**     | `portPercent` is a hand judgement that has drifted away from the code. Notes list "missing" methods that exist. | depth census tool (new), note re-audit        | §3      |
| **B. Behavioral depth** | A body exists but skips branches, game-type dispatch or edge cases that upstream has.                           | branch-by-branch read + mutation-checked pins | §4–§6   |
| **C. Verification**     | 491 `verified` markers have no test that exists, and wave 16 §9 lists modules that were never read in full.     | `verify-status.mjs`, wave-16 §9 list          | §7      |
| **D. Engine-owned GUI** | 16 GUI files are `seam` kind with no assessed percentage. Rules 13/14 say this is engine logic, not host logic. | seam-file assessment                          | §8      |
| **E. Deferred scope**   | Platform driver branches, P3 queue items, then the IWD2:EE and PST:EE milestones (tables, opcode bodies, GUI).  | pending queue, wave-16 deferrals              | §9–§11  |

### 1.2 Evidence that the ledger percentages are stale (why §3 comes first)

These ledger notes were spot-checked against the tree for this plan:

- `core/Scriptable/Actor.cpp` (ledger 95 %) says that `CheckSilenced`, `ConcentrationCheck`,
  `HandleCastingStance`, `CureInvisibility`, `ResetCommentTime`, `WMLevelMod` and
  `wildSurgeMods`/`WSTC` are "not ported yet". All of them exist: for example `checkSilenced()` at
  `packages/engine/src/core/Scriptable/Actor.js:2215` and `concentrationCheck()` at `:2221`.
- `core/Interface.h` (ledger 44 %) lists `GetRumour`, `CanUseItemType`, `GetListFrom2DA`,
  `SanitizeItem`, `ResolveRandomItem` and autopause as unported. All of them resolve in the engine,
  and the §3.3 move has since put every definition in `core/Interface.js` (`getRumour` `:1221`,
  `canUseItemType` `:1017`, `sanitizeItem` `:2858`), with `boot.js` keeping only the injection wiring.
- `core/Game.cpp` (ledger 81 %) says "banter/weather later stages", but `Game.js:153–159` carries
  the `Game.cpp:73–74` weather particle system, and banter is pinned by `game-banter.test.js`.
- PST `Overlay`, which the ledger lists as missing, is ported at `PSTOpcodes.js:669`.
- `port-status.md` printed "Round **1617** · 2026-11-29" in its header after r1766; the generator now
  takes the round from the decision log (`latestRound()` in `scripts/port-status.mjs`), so the header
  follows the log instead of the hand-kept `meta.round` and cannot stall that way again.

Conclusion: the 12,334 remaining LOC cannot be trusted to size the work. Re-baseline first, then
plan rounds against the measured figure.

---

## 2. Rules that govern every item in this plan

Each item below follows these rules. They come from AGENTS.md and are repeated here so a round can
be run from this file alone:

1. **Port, do not invent** (rules 11, 13). Read the upstream body, its declaration and one real
   caller, then port that call order. Do not use host stand-ins for upstream mechanisms.
2. **Cite** every ported branch as `File.cpp:NNN` (rule 1). Record any deviation in
   `decisions.md` in the same round (rule 13).
3. **Generic engine** (rule 15). Put per-game behaviour behind `HasFeature`/GFFlags, data tables
   or game-type checks. Never hard-code BG2:EE ids into `core/` or `plugins/`.
4. **No silent failures** (rule 12). Every refusal, guard return and caught error logs a line
   through `Log`.
5. **Bounded loops and memory** (rule 21). Every loop has a progress argument, and every cache has
   a bound and a test that proves the bound.
6. **Test-pin every law** (rule 8). A port increment is not done until a headless unit test
   exercises it. Prefer tests that kill mutants (the r1595/r1598/r1610 pattern: mutate a branch and
   check that the pin fails).
7. **Report first, then fix** (rule 20). Write audit findings to a report file before fixing
   them. Every discrepancy gets a `found-issues.md` row (rule 18).
8. **Dig once** (rule 10). Write new oracle findings into `docs/engine/mechanics/` in the same round.
9. **Gate** (rules 8, 19, 22): `npm test` (guarded), `npm run check:fix && npm run check`,
   `npm run build:web`. Finish with `npm run port:report`. The commit body ends with
   `Totals: unit X/Y/Z`. Never call `node --test` directly, and always keep the 1 GB heap cap and the
   4 GB tree cap.
10. **Lessons loop** (rule 17). Read [lessons learned](verification/lessons-learned.md) before each phase, and
    refresh it every 10–20 commits.

### 2.1 Definition of done for a file

A partial file moves to `ported` and then `verified` in the ledger only when **all** of these hold:

- **Names:** the `port:methods` census shows 100 % for the file, including statics, overloads and
  inline header bodies.
- **Depth:** the depth census (§3.1) flags no function in the file. Each flagged function is either
  deepened or annotated with a reviewed reason (for example "upstream body is debug-only", "host
  seam per platform-interface.md").
- **Branches:** every `if`/`switch` arm and game-type check in the upstream body has a counterpart
  or a cited, recorded omission.
- **Tests:** every public law has a named test that exists. No `verified` marker in the file is
  unsupported.
- **Wiring:** every injected service the file calls is supplied at boot. The check is
  `scripts/report-unsupplied-services.mjs` (r1326), which must report nothing new for the file.
- **Records:** the ledger note describes the file as it is now. The `portPercent` comes from the
  census, not from memory.

---

## 3. Phase 0 — re-baseline the ledger (do this first; ~3–5 rounds)

Goal: replace hand-judged `portPercent` values with measured depth, so later phases are sized and
ordered on facts.

### 3.1 Build a function-body depth census — `scripts/port-depth.mjs`

Permanent tooling with its own `scripts/port-depth.test.js` (rule 8):

1. **Upstream side.** For each must-port `.cpp`, find every function definition and its line span.
   That covers member functions, free functions, statics and lambdas assigned to tables. Record the
   name, `File.cpp:a–b`, body LOC (excluding comments and blank lines), the number of branch points
   (`if`, `else if`, `case`, `?:`, `&&`/`||` in conditions) and the game-type checks
   (`HasFeature(GFFlags::…)`, `core->HasFeature`, `GameType`, `IsIWD2`, `pstflags`, …).
2. **Port side.** Resolve each upstream name to its JS body with the same resolver
   `port-methods.mjs` uses (target file, relocated sibling, documented fold), in **two passes**
   (`planResolutions`, r1774): every row is resolved by name/fold/relocation first and those
   definitions are reserved, then the remainder may fall back to a cite match, which never takes a
   definition another row owns by name (D-3: `Map::DrawMap` had been measured against a 7-LOC helper).
   For opcode plugins,
   resolve through the `EffectDesc` table: upstream `EffectDesc("Name", fx_fn, …)` →
   `buildFxOpcodes`/`buildIwdOpcodes`/`buildPstOpcodes` entry `"Name"` → JS handler function. Count
   the same metrics on the JS body, plus `File.cpp:` cites that fall inside the upstream span.
3. **Flags per function:**
   - `SHALLOW`: JS branch points are under 60 % of upstream's, or JS body LOC is under 40 % of
     upstream's, when upstream has 10 or more LOC.
   - `FEATURE-DROP`: upstream has a `HasFeature`/game-type check whose flag name never appears in
     the JS body.
   - `UNCITED`: the JS body cites no line inside the upstream span.
   - `STUB`: the body only logs, returns a constant, or contains `TODO`/`not implemented`.
     **Correction (r1770):** this clause's original example — `IWDOpcodes.js:1792–1793`
     `OV_BOUNCE`/`OV_BOUNCE2` "TODO: blur / invisibility" — is upstream's _own_ `TODO`
     (`IWDOpcodes.cpp:2266–2268`), copied faithfully, so it is upstream's debt and not a stub.
     The rule now needs the port to _collapse_ upstream work to fire: a `TODO`/`FIXME` marker the
     upstream body also carries, a `TODO(unverified)` deviation record, and a thin body that matches
     a thin upstream body are all exempt (see `docs/engine/archive/audits/audit-actor-flags-2026-12-06.md` §3).
     3a. **Known bias — the branch count is unfair to idiomatic JS (MS-1, r1952).** An upstream
     `for` loop with an `if` inside costs two branch points; the faithful port of the same scan
     (`arr.find(cb)`, `indexOf`, `some`) puts the comparison in a callback and scores **0**. Measured on
     `core/Game.cpp`: five such rows (`FindPlayer`, `InStore`, `InParty`, `FindMap`, `EveryoneStopped`)
     carry 30 of the file's 117 missing depth points — a quarter of the deficit, from bodies that are
     exactly right. Counting the callback's own branches was considered and rejected: it would also score
     every `.map(x => cond ? a : b)` and inflate one-expression bodies. So a low depth is a **question to
     read**, never a verdict, and a depth is only meaningful next to the file's own body-LOC ceiling
     (`depth ÷ (body LOC ÷ file LOC)`).

4. **Output:** `scripts/port-depth.mjs` prints the per-file table today (`npm run check:depth`);
   a round may still drop a scan under `grb-tmp/`, but that directory is gitignored, so the
   durable form is the generated section in `port-status.md`, written by `port-status.mjs` like
   the other generated sections. Compute `depthPercent` = Σ(min(1, JS branches / upstream branches) ×
   upstream LOC) / file LOC. Store it in the manifest next to the hand `portPercent`, then replace
   `portPercent` with it.
5. **Bounds** (rule 21): use a linear scan with a brace-depth counter that clamps at end of file. Do
   not use a regex backtracking parser. Add unit tests for unterminated braces, macros that expand
   to braces, string and char literals that contain braces, and raw strings.

The metric is a heuristic. It ranks files and functions for reading; it does not prove parity.
Every `SHALLOW` flag is cleared by a human/agent read, never by changing the threshold.

### 3.2 Re-audit the 50 must-port partial notes

For each file listed in §4–§6, rewrite the ledger `notes` so they only name work that is actually
missing. Use the depth census and a grep for each name the note claims is missing. Mark stale
claims with the round that disproved them. Then run `npm run port:report`, which also fixes the
stale "Round 1617" header.

### 3.3 Check for one canonical home

Interface-hub helpers that resolve only in `boot.js`/`index.js` (§1.2) are checked against AGENTS.md
"one canonical home per GemRB module". If a helper ports `Interface.cpp` behaviour, move it into
`core/Interface.js` and keep only the injection wiring in `boot.js`. Record the move in
`decisions.md`.

### 3.4 Phase 0 exit criteria

- `port-depth.mjs` lands with tests and runs in `npm run check` — drift report-only, an
  **unresolved row fatal** (r1929: the report went clean, so §14's "make it a hard failure"
  promise is live; a fold or an upstream null-handler placeholder is an answer, not a gap).
- Every partial file has a measured `depthPercent`, and its ledger note lists only real gaps.
- `port-status.md` is regenerated, and the new realistic figure replaces the 91.4 % snapshot.
- This plan's §4–§6 batch order is re-sorted by measured remaining depth. Change the order in this
  file. Do not copy the numbers into it.

---

## 4. Phase 1 — BG2:EE-live core depth (highest player impact; ~15–25 rounds) — **CLOSED r1821**

Every row below (1.1–1.14) is done, each closed with a whole-file census, its residual rows read, its
cites checked against the oracle and a pin for whatever moved. Two lessons the phase produced are now
part of the instrument rather than habits: the census can reach a **relocated** law (r1820, `citeScans`)
and it can ask **where a cite points** (r1821, `--cite-outside`, ledger CIT-1). The last two closures —
`EffectQueue.cpp` (0 flags, 96.6 % of its reachable depth) and `GameControl.cpp` (0 flags, 98.9 %) — are
the template: a file is not done at "0 flags" but at "every row read, every flag explained, every real
gap pinned". Next phase: §6.

Order (re-sorted after the r1767 depth census, plan §3.4): the same three impact tiers as before —
files the boot → play loop runs every frame, then files reached by common actions, then rare paths —
but **inside each tier the rows are ordered by measured remaining depth** (upstream LOC whose function
bodies the port does not yet mirror; the **live** figures live in [port status](port-status.md) "Measured depth"
and never in this file). Inside a file, take the census's `SHALLOW`/`FEATURE-DROP`/`STUB` functions in
caller order: callees first, so each pin runs against ported callees.

Two order changes the measurement forced. Both are questions to settle by reading, not by the number:

- `GameScript.cpp` moved from the last tier to the first: the ledger says only the debug dumps remain,
  but the census finds the JS carrying a fraction of upstream's branch shape, and §7.2 already lists
  the module among those no wave has read in full. The ledger note is the claim under test.
- `Interface.cpp` moved from sixth to second: it is the largest remaining hub after `Actor.cpp`, and
  §3.2's re-audit showed its old note's "unported helper" list was stale, so the file had never been
  ranked on real remaining work.

| #                                  | File (oracle → port)                                | Ledger remaining (snapshot) | Known open slices to confirm with the census                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Test home / fixture                                                                       |
| ---------------------------------- | --------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| **Every frame (boot → play loop)** |                                                     |                             |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |                                                                                           |
| 1.1                                | `core/Scriptable/Actor.cpp` + `.h` → `Actor.js`     | 595 + 357                   | **Done r1815** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-actor-2026-12-06.md)): name map 0 unresolved; 40 census flags read to 8 (depth 60.7 → 60.9 %), every one a structural fold, an overload pairing or a verified-clean row. Three real defects: **AC-1** the iwd2 `isclassnames` swap never reached `IsClassFromName` (r1812), **AC-2** the `pcf_stat_wis/dex/con` second halves — 3ed save deltas, the 2ed `luckbon` luck bonus and the con hp re-derivation (r1814), **AC-3** the census counting a range cite by its start only, which had made 20 of 32 `UNCITED` flags false (r1813, `citeCoversSpan`). Pins: `r1812-actor-iwd2-classnames`, `r1813-actor-pcf-stat-bonus`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | per-cluster `rNNNN-actor-*.test.js`, mutation-checked                                     |
| 1.2                                | `core/Interface.h` / `.cpp` → `Interface.js`        | 423 + 43                    | **First slice r1816** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-interface-2026-12-07.md)): the ctor is the boot sequence (section map in the audit, every section verified against its port home); `LoadGemRBINI` folds into `loadGemRBFeatures`+`loadGemRBINIScalars`, `SanitizeItem` into `Inventory.js`, `Roll` into `RNG.js`; `LoadGame`/`AbilityTables` documented folds. 27 flags/3 unresolved → **12/0**, depth 46 → 46.1 %. **AC-4**: 402 bare `:NNN` cites — 251 named by the new `port-depth --fix-bare-cites` (span-proven), 11 stale ones corrected, 11 added. Remaining inch: `InitAudio`'s SOUNDS_INI/RESDATA_INI/HAS_SONGLIST branches = Phase 3 audio work.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `interface-*.test.js`                                                                     |
| 1.3                                | `core/GameScript/GameScript.cpp` + `.h`             | 216 + 117                   | **Done r1773** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gamescript-2026-12-06.md)): the 14 "unresolved" rows were the port's setup-family fold into `ScriptTables.js` factories (now `FOLDED` entries naming each); `printFunction` ported and every setup diagnostic formats through it (truncation at the paren, `fmt`'s `:*^len`); the silent override-trigger drop now logs. `CleanupIEScript` has no JS equivalent (per-instance tables, GC). Depth 19.1 → 17.9 % because folded rows stop counting as covered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `script-tables.test.js`                                                                   |
| 1.4                                | `core/Map.cpp` + `.h` → `Map.js`                    | 352 + 207                   | **Done r1817** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-map-2026-12-06.md)): r1774's slice plus **M-1/M-2** — the two "debug raster" rows were host seams, now engine code: `DrawDebugOverlay` (palettes + block loop + selection waypoints, upstream's SIDEWALL-index/16-entry-material/254-stop quirks pinned) and `DrawWallPolygons` (disabled/live/cover-anims colours, `WF_BASELINE` line). **M-3** the census now reads a cite list that names its file once. 27 flags/0 unresolved/56.3 % → **10/0/59.2 %**, the survivors all measurement artifacts (overload merges, compact bodies); `Spawns::Get` folded (no global singleton). Pins: `r1817-map-debug-rasters.test.js`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `map-*.test.js`; AR0602/AR0400 from [test zones](verification/test-zones.md)              |
| 1.5                                | `core/Game.cpp` + `.h` → `Game.js`                  | 498 + 61                    | **Done r1819** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-game-2026-12-06.md)): r1775's slice plus the accessor census (21 flags → **10/0**, depth 51.2 → 52.4 %) and the `AdvanceTime` pins (`r1819-game-advancetime.test.js`: hour bucket, heal-only suppression, regeneration vs con rate, fatigue timers, tileset movie, familiar move). Two readings recorded so they are not re-opened: `healOnly` is upstream's dictionary 99 (the port keeps it in a `#restHealOnly` flag because the `getDictionary` seam has no writer), and the transition movie table is named for the state it _leaves_. **GM-1 disproven** (`getPC(onlyAlive)` indexes the array; the r1694 pin was right). Banter is pinned in `game-banter.test.js`, the rest/dream chain in `r1594-game-rest-cluster.test.js`; the PST maze stays deferred to §11.                                                                                                                                                                                                                                                                                                                           | `game-banter.test.js`, `r1819-game-advancetime.test.js` (the planned `game-time.test.js`) |
| **Common actions**                 |                                                     |                             |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |                                                                                           |
| 1.6                                | `core/EffectQueue.cpp` + `.h` → `OpcodeRegistry.js` | 126 + 50                    | **Done r1820** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-effectqueue-2026-12-06.md) §6): r1776's slice plus the whole-file revisit — **0 flags, 0 unresolved, 1 folded**; depth 52.8 → **58.3 %**, and the file's _ceiling_ measured at **60.4 %** (only 1522 of its **2 520** lines are body LOC), i.e. 96.6 % of the reachable depth. Two census defects fixed with tests: the cite search could not reach a relocated module (9 rows mis-paired) and a cite-proven overload merge was still called an artifact. One cite corrected (`CountEffects` 2211–2234 → `326–335,2211–2227` — the old span covered `GetEffectOrder`), 10 missing twin-span doc cites filled, D-4b closed for this file. The residual rows are `AddEffect`'s dispatch (asserts + the factored `applyAndKeep`), `Cleanup`, `CheckProbability` and the one-line ref wrappers, each read branch by branch. "Plugin-specific helpers later stages".                                                                                                                                                                                                                                     | `effectqueue.test.js`, new `r1820-effectqueue-ref-overloads.test.js`                      |
| 1.7                                | `core/GUI/GameControl.cpp` + `.h`                   | 59 + 104                    | **Done r1821** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gamecontrol-2026-12-06.md) §5): **0 flags / 0 unresolved / 1 folded**; depth 65.8 % against the file's **66.5 % body-LOC ceiling** (98.9 % of reachable). The seven flags were documentation, not artifacts: four draw-path spans cited a _different_ body (`DrawFormation` `:155–170` → `:241–247`, the Movable reticle `:382–388` → `:397–404`, `DrawTargetReticles` `:390–413` → `:625–649`, `DrawTrackingArrows` `:424–440` → `:557–574`), `HandleDoor` ran two lines past its brace, and three functions carried **two** `/** */` blocks from an annotation pass that prepended instead of merging (new `lessons-learned.md` rule). One real gap: `OnMouseOver`'s `PulsateBorder` was a `services.pulsateBorder` hook `boot` wired to `null`, so the portrait-button pulse never ran — now engine code (`pulsatePortraitBorder` + the `PORTWIN`/`GetControl` lookup, seam deleted, `r1821-gamecontrol-pulsate-border.test.js`, mutation-checked). New instrument: `port-depth --cite-outside` (report-only), which found the class; repo-wide it reports 369 cites in 26 files (ledger CIT-1). | `gamecontrol-*.test.js`, new `r1821-gamecontrol-pulsate-border.test.js`                   |

| 1.8 | `core/Projectile.cpp` + `.h` → `Projectile.js` | 135 + 92 | **Done r1778** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-projectile-2026-12-06.md)): 71 rows, 0 unresolved, 64.8 % depth; the 8 flags read — 2 are documented overload merges (`SetTarget`, `LineTarget`), 1 was the census's constructor mis-pairing (**D-1**, fixed: class-aware pairing, 9 rows re-paired, 6 depths up), 5 were cite-off-by-N (fixed). `SpawnChild`/`SecondaryTarget`/`Payload`/`GetNextExplosionState` read line-for-line against their spans; no gap found. | `projectile-*.test.js` |
| 1.9 | `core/Inventory.cpp` + `.h` → `core/Inventory.js` | 716 + 160 | **Done r1779** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-inventory-2026-12-06.md), equip cluster r1769): 91 rows, 0 unresolved, 64.8 % depth; 16 flags → 4 recorded artifacts; twelve cite rows fixed and **D-5** (a template expression was masked as literal text) fixed in the census, which moved Inventory 64.5→64.8 and three other files up. `WhyCantEquip`'s two-handed/shield exclusion (IWD2 parity-bit offhand), the three cursed-item sites, `SLOT_EFFECT_*` and the magic-weapon slot priority read clean. | `inventory.test.js`, [`mechanics/items/item-icons-and-trade.md`](mechanics/items/item-icons-and-trade.md) |
| 1.10 | `core/GameData.cpp` + `.h` → `GameData.js` | 335 + 114 | **Done r1780** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gamedata-2026-12-06.md)): 51 rows, 0 unresolved, 61.3 %; 4 flags → 2 documented seam folds (`loadEffect`, `getSpecialSpells`), 2 cite ranges fixed. `LoadCreature` (37→39 LOC), `GetMonkBonus` (25→28), `ReadSpellProtTable`/`GetSpellProt` (`IWDIDSEntry`) and `GetItemUse` (`ItemUseType`) all present and read. | `gamedata.test.js` |
| 1.11 | `core/Spellbook.cpp` + `.h` | 93 + 38 | **Done r1781** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-spellbook-2026-12-06.md)): 59 rows, 0 unresolved, 64.8 %; 14 flags → 4 artifacts. One real gap (**S-1**): `RemoveSpell(id,type)` swept memorization by the parsed id instead of the matched resref and never cleared `spellinfo` — fixed with 3 pins. Merged overload spans now all cited; `DepleteSpell`'s unused overload deferral unchanged. | `r1781-spellbook-remove-by-id.test.js` |
| **Rare paths / host-facing** | | | | |
| 1.12 | `core/PathFinder.cpp` + `.h` | 155 + 91 | **Done r1782** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-pathfinder-2026-12-06.md)): 33 rows, **0 unresolved**, 46.2 → 46.7 %, 12 flags → 1 (documented overload merge). Three name-only rows recorded as `FOLDED` (`MakeCircleOffsetTable`→`circleSpans`, `StepCost`→`fixedDistance`, `IsNoOpaqueBlockerOnTheLine`→inline in `isVisibleLOS`), the missing radius-0 branch mirrored (PF-1), seven cite spans fixed. `LogDebugPathfinder` was done in r1770; the worker-thread loop is §9. | `pathfinder-*.test.js` |
| 1.13 | Small Scriptable family | 51+8 · 50+10 · 78+30 · 42+6 · 33+10 · 26+5 | **Done r1783** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-scriptable-family-2026-12-06.md)): six files, 159 rows, 0 unresolved, flags 35 → 5 artifacts, 45 cite lines fixed. Two real debug gaps: `MoveTag` + its scheduler traces (helper + 2 ported, **MV-1 open**: 17 sites listed) and `SetLastTrigger`'s TRIGGERS line + id guard (**S-2 fixed**, `ScriptDebugLog` moved to a leaf module to break an import cycle). Depths: Movable 60.8→60.9, Scriptable 61.1→61.6. | existing per-class tests |
| 1.14 | `core/TileMap.cpp` + `.h`, `core/Video/Video.cpp` + `.h` | 29+29 · 14+32 | **Done r1784** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-tilemap-video-2026-12-06.md)): the predicted outcome — every row scores full branch credit (TileMap 26/26, Video 27/27), the residual 53.7 % / 44.5 % is comments, declarations and driver-owned forwarding. Both ledger records flipped `partial` → `ported` with the reason recorded; the depth set drops 28 → 26 partial `.cpp`. Fourteen flags read, all artifacts (overload spans; a release-only `assert`; two empty GREY/SEPIA stubs). | existing |

**Post-close census sweep (r2044–r2051).** Phase 1 is closed but the census keeps re-measuring, so
the files it still flags were re-read in flag order: `TextContainer` (r2044), `TextArea` (r2045),
`Window` (r2046), `IWDOpcodes` (r2047), `View` (r2048), `Interface` (r2049), `FXOpcodes` +
`PSTOpcodes` (r2050), and `Game`/`Map`/`Actor`/`Inventory` (r2051) and the thirteen small files
(r2052). **All 66 flags have now been read**: 60 are the port's structure or a recorded deviation,
four are instrument artefacts (**D-1**, **LB-2**, **LB-4**, **LB-5**), one was the open `IF-1` —
**closed in r2053**, when display creation moved into the engine and `WindowTitle` became the window
title — and one was a real doc defect — `TextArea`'s joint `DidFocus / DidUnFocus` block wrote its
second range as a bare `+ 589–594`, which the cite parser does not read. The sweep also fixed two
instrument lies on the way (**LB-4** forwarded-shim cites, **LB-5** opcode helper/factory-argument
bodies) and corrected one previous round's fold (**VIEW-1**). The sweep's one real gap (**IF-1**)
closed in r2053: boot now calls the driver's display seam, so `LoadGemRBINI`'s `WindowTitle` reaches
the window. The census is therefore **read out**: from here an item is real work only when a new
file lands, a test fails or the ledger's `pending` queue names one. The per-row read is in
[`found-issues.md`](found-issues.md).

---

## 5. Phase 2 — FXOpcodes depth (largest single block; ~20–30 rounds) — **CLOSED r1810**

`:plugins/FXOpcodes/FXOpcodes.cpp` has **8 677** LOC and **334** `EffectDesc` rows, **333 of them bound**
to a JS body. The matrix is committed:
[`audit-fxopcodes-depth-2026-12-06.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-fxopcodes-depth-2026-12-06.md).

- §5.1 step 1 (r1788): **320/334** rows resolve to a BG2:EE `effects.ids` number (GemRB's vendored
  `bg2ee` table); **274** are used by shipped BG2:EE data (2,867 ITM + 1,648 SPL + 559 EFF walked
  through `chitin.key`, 0 parse failures).
- §5.2 exit criterion: **274/274 used rows name a test** (0 used-but-unpinned, matrix §4). **24**
  BG2:EE-resolved rows still name no test (all `use=0`, so none is a data-reachable gap); the matrix's
  `299/320` arithmetic says 21 and its own table says 24 — the table is the record. The 14 names
  BG2:EE never resolves are listed at the end of matrix §4 and belong to the IWD2/PST phases.
- The flagged list is down to **8 rows / 10 flag instances**, all read and all artifacts of
  indirection (r1786, matrix §2.1). The 76 `UNCITED` rows were cite hygiene, closed r1787 (§2.2). Two read `UNCITED` again —
  `CurrentHPModifier` and `Bounce:School`, whose only cite is the comment line above the body
  (`handlers.js:5677`, `:1413`); the census's in-body rule cannot see those, and both laws are complete.
- Rounds r1788–r1810 pinned the 274 rows in 20 batches and found **six** engine defects on the way:
  FX-10, FX-13, FX-14, FX-15, FX-16, FX-17 (`found-issues-archive.md`, all fixed with their pins).

### 5.1 Method

1. **Build the opcode matrix** with `node scripts/port-depth.mjs plugins/FXOpcodes/FXOpcodes.cpp`
   (an opcode plugin is detected from its `EffectDesc` table, so one command produces the
   Name → fx_fn → JS-handler matrix). Each row is: EffectDesc name,
   upstream `fx_*` span, JS handler, opcode number, the `effects.ids` symbol in BG2:EE data
   (resolved or not), the flags (`EFFECT_NO_ACTOR`, `EFFECT_SPECIAL_UNDO`, …), the census flags
   from §3.1 and the pinning test. Write it to `docs/engine/archive/audits/audit-fxopcodes-depth-<date>.md` before
   fixing anything (rule 20).
2. **Order:**
   1. Opcodes that BG2:EE's `effects.ids` resolves **and** that appear in BG2:EE SPL/ITM/EFF data.
      Usage is counted by a one-off script of the round's own — a `grb-tmp/` file, gitignored,
      so no later reader inherits it — over two committed inputs: BG2:EE `effects.ids` and its
      SPL/ITM/EFF records, streamed with `docs/tests/indexed-bg2ee.js`. Permanent tooling is not
      the answer here; `scripts/review-queue.mjs` is the same idea for action handlers.
   2. Opcodes BG2:EE resolves but its data does not use.
   3. Opcodes only other games resolve. These go after §10/§11 unless they are shared helpers.
3. **Families** (one or two per round, so fixtures can be shared): stat modifiers and the
   `HandleMainStatBonus` 3ED rule · resistances and saves · state setters and cures · damage, DoT and
   `HandlePercentageDamage` · summoning, unsummoning and `CreateUnsummonEffect` · protections
   (opcode, projectile, school, sectype, level) · movement, teleport and `MoveToArea` ·
   visual (VVC, colour, glow, `HackColorEffects`) · item and spell manipulation (create, remove,
   recharge, disable) · script and AI (`SetAIScript`, `ChangeName`, variables) · area and global
   (time stop, day/night, weather, screen effects) · `EFFECT_NO_ACTOR` handlers.
4. **For each handler:** read the upstream body, its `EffectQueue` helper calls and the
   `Parameter1`/`Parameter2`/`IsVariable` branches. Port the missing branches, including
   `GameType`/`HasFeature` forks (`FEATURE-DROP` flags). Pin each branch with one test: apply → stat
   or state outcome → expiry or undo. Pin the `FX_APPLIED` / `FX_NOT_APPLIED` / `FX_PERMANENT` /
   `FX_ABORT` return values too, because they drive queue lifetime (`EffectQueue.cpp:1228`).
5. **Live check per family:** cast a representative authored spell or item on the BG2:EE disc
   (`GRB_TEST_EE=1`) and assert its observable outcome, as r1340 did for combat.

### 5.2 Exit criteria

Every BG2:EE-resolved FX opcode has no census flag, or a recorded reason. The opcode matrix is
committed, and every row names an existing test.
**Post-close read, r2050.** The opcode matrix was re-censused: `FXOpcodes.cpp` carried **9 flags over 334 rows**
(`SHALLOW=6 · FEATURE-DROP=1 · UNCITED=2`)
(48.3 %) and every one is a **look-up artefact**, not missing behaviour — two factory rows keep their law in
the `pre` function they are handed, one handler's `RULES_3ED` arm is a named helper, one's `IWD_MAP_DIMENSIONS`
choice is boot's `panicFlee` seam, and four are faithful compressions. Two of those were the instrument's
fault and are fixed (**LB-5**): the opcode census path never filled `helperText` (the r1954 fix covered only
the regular path), and a factory row now also reads the bodies of the identifiers its factory call receives
(`parseHandlerExpr` gained `args`). Engine-wide FEATURE-DROP went 8 → 5 with nothing increasing; the one
remaining opcode FEATURE-DROP is the boot seam, recorded rather than taught to the scanner. The same pass
re-derived `PSTOpcodes.js`'s **19 stale handler spans** (GUI-5 drift), so that plugin is now **clean** —
and with `PSTOpcodes` clean, the three opcode plugins are flag-free except FXOpcodes' nine flags and
`IWDOpcodes`' single `SHALLOW` row — `ChillTouchPanic`, a faithful compression (`IWDOpcodes.cpp:496–515`
→ `IWDOpcodes.js:209–215`, every branch present), which the census's LOC ratio flags, not the behaviour.

---

## 6. Phase 3 — the rest of the must-port partials — **CLOSED r1826**

Row 1 (`core/System/VFS.cpp` + `.h`) is **CLOSED r1822** — see
[`audit-vfs-2026-12-06.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-vfs-2026-12-06.md): the pure surface is ported and pinned, the OS
surface is the injected filesystem seam, and the two remaining flags (CFBundle `BundlePath`, native
mmap) have recorded platform-boundary reasons.

Row 2 (`plugins/TLKImporter/TlkOverride.cpp`) is **CLOSED r1823** — see
[`audit-tlkoverride-2026-12-06.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-tlkoverride-2026-12-06.md): the segment free list is
**not** ported; compaction is the recorded deviation (an override lives in memory and the TOT is
rewritten compact on save, with `INVALID_OFFSET` as the free-list head), the allocator and the two
cache-file helpers are folded with reasons, and the three `SHALLOW` rows are answered as denser
representations of the same law.

Row 3 (`plugins/TTFImporter/TTFFont.cpp` + `TTFFontManager.cpp`) is **CLOSED r1824** — see
[`audit-ttf-2026-12-06.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ttf-2026-12-06.md): the face seam's contract is now written down
(`FT_LOAD_DEFAULT|FT_LOAD_TARGET_MONO` + `FT_RENDER_MODE_NORMAL`, pixels-not-26.6 kerning, the iconv
step done once at the TLK boundary), the missing-glyph alias and kerning truncation are fixed and
pinned, and three stale folds that made the manager read 0 % are gone (0 → 32.8 %).

Row 4 (`plugins/SDLVideo/SDLVideo.cpp` + `SDL20Video.cpp`) is **CLOSED r1826** — see
[`audit-sdl-drivers-2026-12-06.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-sdl-drivers-2026-12-06.md). The r1825 slice fixed 16 wrong
cites and ported the soft-fullscreen arithmetic; r1826 finished the law (the KMSDRM probe now runs
through a proxy `SDL_GetWindowWMInfo` host hook) and found the two measurement faults that had made
five faithful rows read `SHALLOW`: a preprocessor directive counted as a branch, and build options
counted as platform facts. Both files now report **0 flags, 0 unresolved, 0 stray cites**:
`SDLVideo.cpp` 59.4 % of a 63.9 % body-LOC ceiling, `SDL20Video.cpp` 47.9 % of 50.2 %.

| File                                                                          | Ledger remaining | Work                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ~~`core/System/VFS.cpp` + `.h`~~ **CLOSED r1822**                             | 350 + 87         | Done: 30.8 % at the close (26.7 % after the r1826 honest baseline), 0 unresolved, 1 folded, **3 flags at the r1826 baseline, each a recorded boundary** (CFBundle `BundlePath`; the native mmap pair `readonly_mmap`; `DirectoryIterator`'s OS surface) — [audit-vfs-2026-12-06.md](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-vfs-2026-12-06.md). mmap pair stays the recorded r1288 deviation; OS surface is the injected filesystem seam. |
| ~~`plugins/TLKImporter/TlkOverride.cpp`~~ **CLOSED r1823**                    | 10               | Done: compaction recorded as the deviation ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-tlkoverride-2026-12-06.md)) — no in-place allocator, the compact writer replaces `ClaimFreeSegment`/`ReleaseSegment`, boot opens the save pair for `GetAuxHdr`/`GetAuxTlk`; 0 unresolved, 3 `SHALLOW` rows answered.                                                                                                                          |
| ~~`plugins/TTFImporter/TTFFont.cpp` + `TTFFontManager.cpp`~~ **CLOSED r1824** | 50 + 42          | Done: 22.4 % of a 37.2 % body-LOC ceiling and 32.8 % of 49.4 % — the remainder is FreeType/iconv. Seam contract documented, kerning truncation + missing-glyph alias pinned, stale Import/Close/GetFont folds deleted ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ttf-2026-12-06.md)).                                                                                                                                               |
| ~~`plugins/SDLVideo/SDLVideo.cpp` + `SDL20Video.cpp`~~ **CLOSED r1826**       | 50 + 112         | Done: 59.4 % / 47.9 % of their 63.9 % / 50.2 % ceilings, 0 flags. The KMSDRM probe is ported behind a proxy `getWindowWMInfo` hook; `BUILD_DEFINES` and directive-blanking fixed the census ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-sdl-drivers-2026-12-06.md)). Rule 23 held throughout: the proxy changed, never the driver's semantics.                                                                                       |

---

## 7. Phase 4 — verification debt (runs alongside Phases 1–3; ~8–12 rounds)

### 7.1 The 491 unsupported `verified` markers — **CLOSED r1851 (0 left)**

1. Group the markers by file using the table `verify-status.mjs` generates. The biggest groups are
   in `CharAnimations.js`, `CharGen.js`, `FogRenderer.js`, `Game.js`, `EffectQueue.js` and
   `GUIScripts/*`.
2. Handle each marker in one of three ways:
   - **pin** it: write or name the test that exercises the law, and put the test's file name in the
     marker;
   - **downgrade** it to `reviewed against upstream` with the review cite; or
   - **reopen** it as `unverified` and add a `found-issues.md` row if the review fails.

   **Progress r1828 (first batch, 49 markers).** The evidence rule: a marker clears only when a test
   _names the symbol and asserts its branch_ — a mention in a comment or an import list does not count.
   Cleared by re-pointing: VFS 9 (`batch49-vfs.test.js`), TlkOverride 7 (`tlk-override.test.js`),
   EffectQueue 3 (`effectqueue.test.js`, `effectqueue-resist.test.js`), PathFinder 4, TileProps 8,
   GameScript 10. Cleared by writing the pin: EffectQueue's evasion feedback (4 tests), PathFinder's
   `ScaleDeltas`/`NormalizeDeltas`/child-blocked/`AdjustPositionX`/`AdjustPositionY` (7), TileProps'
   `QueryMaterial`/`RebindPropPtr` (2). Verified **241 → 290**, unsupported **470 → 421**. Rows MK-1…MK-5.

   **Progress r1829 (second batch, 38 markers).** Re-pointed: FogRenderer 7 (`fog-vertices.test.js` /
   `fog-bam.test.js`), Inventory 8 (seven suites — the marker names the one that pins it), Container 7
   (`batch65-container.test.js` …), Movable 7 (`movable.test.js` / `movable-verify.test.js`). Pinned by
   new tests: `DrawVPBorders` (6, `r1829-fog-borders.test.js`) and the eight ScriptLinks triggers
   (`r1829-scriptlinks-triggers.test.js`). MK-7 is the lesson: `actionLinks` and `triggerLinks` share
   names, so an action test looked like a trigger pin — handlers must be looked up in the table the
   marker documents. Verified **290 → 328**, unsupported **421 → 383**.

   **Progress r1830 (StatTriggerLinks slice, family 1 — counts).** The file's 108 markers are per-trigger
   bodies, not a batch: read each family against Triggers.cpp, pin what holds. `r1830-count-triggers.test.js`
   (5) pins the LT/GT compares, both `*mylevel` count sources + non-actor gate (Triggers.cpp:2416–2479), the
   party-size subtraction (:2481–2500), the `partylevelvs*` alias identities and the morale trio. 11 markers
   named. MK-10 also records the second fake-pin class: a test that _emits_ a trigger does not pin its
   handler. Verified **328 → 339**, unsupported **383 → 372**.

   **Progress r1831 (StatTriggerLinks slice, family 2 — aliases).** Alias rows carry an identity law, so
   `r1831-alias-triggers.test.js` (5) asserts `handlers[alias] === handlers[canonical]` for 17 alias
   spellings and pins the three canonical laws that had nothing behind them: ModalState (ieWord mask,
   sender-vs-target), CalledByName (case fold, `variable0Parameter` priority) and AreaStartsWith (whole-ref
   equality with the `ar30` default — upstream's own quirk, pinned as a non-match for "AR3000"). 20 markers
   named. Verified **339 → 359**, unsupported **372 → 352**.

   **Progress r1832 (StatTriggerLinks slice, family 3 — stat comparisons).** `r1832-statcompare-triggers.test.js`
   (5) pins both operand orders of `ClassLevel`/`LevelInClass` (Triggers.cpp:2698–2787), Internal's index
   bound + signed read (:3145–3188), UnselectableVariable's non-actor acceptance, MovementRate's immobile→0
   collapse (:4341–4384) and the unsigned CombatCounter compare (:3292–3305) — 17 markers. MK-13 also
   re-pointed 14 markers whose pin existed in `stat-trigger-links-verify.test.js` but was invisible to a
   name search; the probe now requires a `handlers.<key>(` call. Verified **359 → 390**, unsupported
   **352 → 321**.

   **Progress r1833 (StatTriggerLinks slice, family 4 — state flags).** `r1833-actorstate-triggers.test.js`
   (9) pins IsFacingSavedRotation, OriginalClass, StoryModeOn, IsInGuardianMantle, AreaRestDisabled, the
   FallenPaladin/Ranger pair (sender, not target), IsPlayerNumber's 1-based slot, PCCanSeePoint and
   IsCreatureAreaFlag; three spell spellings (`havespellres`, `haveknownspell`, `haveknownspellres`) named
   `stat-trigger-links.test.js`, which already exercises the shared handlers. 13 markers. Verified
   **390 → 403**, unsupported **321 → 308**.

   **Progress r1834 (StatTriggerLinks slice, family 5 — events).** `r1834-event-triggers.test.js` (5)
   records the dispatch: TargetUnreachable, Clicked/OpenFailed, TrapTriggered/TurnedBy, the four
   `spellcast*` rows with their forwarded `int0`, and SecretDoorDetected. Writing it found **ST-1 (P1)**:
   `door.isOpen() === trigger.int0Parameter` can never be true in JS (`true === 1` fails), while upstream
   compares `bool == int` (Triggers.cpp:4847) — the trigger was dead in both states. Fixed + pinned; the
   sweep for other `isOpen()` comparisons found none. 10 markers. Verified **403 → 413**, unsupported
   **308 → 298**.

   **Progress r1835 (StatTriggerLinks slice, family 6 — areas and counters).** `r1835-area-counter-triggers.test.js`
   (7) pins AreaCheckObject, CurrentAreaIs, AreaCheckAllegiance, the two counter trios (PC(0)'s kills, the
   target-named LOCALS variable), OwnsFloaterMessage, CheckDoorFlags and the EE weapon TODOs. `CurrentAreaIs`
   gave **ST-2 (P3)**: the port formatted int0 sign-aware where upstream's `ResRef::Format` sees an ieDword
   (`-1` → `AR4294967295` → truncated `AR429496`); fixed with `>>> 0`, pin asserts both cases. 12 markers.
   Verified **413 → 425**, unsupported **298 → 286**. The remainder in the file is 11 markers.

   **Progress r1836 (StatTriggerLinks slice, family 7 — help/events).** `r1836-help-misc-triggers.test.js`
   (6) pins Help and HelpEX (the compared pair is the resolved object and _its_ LastHelp actor; helptype 4
   uses GetActiveClass), AttackedBy/AssaltedBy (forwarded int0, no self-mark), AnyPCSeesEnemy's descending
   scan, IsAnimationID's 16-bit mask and ButtonDisabled's BARDSONG remap + 14 hole. 6 markers. Verified
   **425 → 431**, unsupported **286 → 280**. Five remain in the file: hasitemcategory, canturn,
   canequipranged, currentammo (Inventory/slot stubs) and ini.

   **Progress r1837 (StatTriggerLinks closed).** `r1837-item-turn-triggers.test.js` (5) pins
   HasItemCategory (slot walk + EQUIPPED filter + free ordering), CanTurn (undead-or-fallen-paladin gate
   before the level difference), CanEquipRanged, CurrentAmmo (missile-slot chain) and INI (streamless
   answer). **The file has no bare marker left** — 108 → 0 over seven rounds, 8 new pin files, one P1
   (ST-1) and one disproven finding (ST-2). Verified **431 → 436**, unsupported **280 → 275**.

   **Progress r1838 (Video.js closed).** All 37 markers re-pointed in one pass: `batch52-video.test.js`
   already calls the drawing wrappers (all seven), the window-title/grab/text/gamma/refresh forwards,
   buffers, clips and fullscreen; three live elsewhere (`setFullscreenMode`, `blitGameSpriteWithPalette`,
   `drawRect`). The probe now asks "does a test call `.method(`", which is what a class marker needs.
   Video.js has **0 bare markers**. Verified **436 → 473**, unsupported **275 → 238**.

   **Progress r1839 (Interface.js closed).** Thirty markers re-pointed with no code change — every law was
   already pinned by `interface-itemtype.test.js`, `interface-small-laws.test.js`,
   `interface-music-sound.test.js`, `interface-lists.test.js`, `gui-cursor.test.js`,
   `interface-handleflags.test.js` or `save-pipeline.test.js` (`compressSave`). Two format fixes: the
   `InitItemTypes` ctor marker had lost its suite, and `GetMessageTextArea`'s suite moved onto the
   `unit-tested` line. Interface.js has **0 bare markers**. Verified **473 → 503**, unsupported **238 → 208**.

   **Progress r1840 (Actor.js closed).** Twenty-four markers re-pointed with no code change: `actor-verify.test.js`
   carries most (including the `applyClab` test at `:428`, which walks real clab tables through
   `applyClabEntry`/`applyClabInternal`), plus `actor-saves`, `actor-pcf`, `r1584-actor-calculatespeed`,
   `gui-partyreform`, `invalid-spell-target`, `actor-constants` and `fx-play-vvc`. Probe correction: match on
   the doc-block head, lower-cased (the prose says `WeaponSlotMatchesHand`, the function is
   `weaponSlotMatchesHand`). Actor.js has **0 bare markers**. Verified **503 → 527**, unsupported **208 → 184**.

   **Progress r1841 (Projectile.js closed).** Twenty-two markers re-pointed, no code change: the two
   dedicated suites already call and assert the laws — `projectile-verify.test.js` (the kernel: `update`,
   `getTarget`, `setTarget`, the in-radius test, the trail/impact split, the `Effect.clone()` copy) and
   `projectile-cluster.test.js` (cast, spread, the missing child projectile, `float→int` truncation);
   `batch18-projectile.test.js` pins the re-plan on target/caster movement. Projectile.js has **0 bare
   markers**. Verified **527 → 549**, unsupported **184 → 162**.

   **Progress r1842 (GSUtils.js closed).** Twenty-one markers re-pointed, no code change:
   `gsutils-cores.test.js` carries fourteen (`HandleBitMod`, `StoreCountItems`, `GetEntryPoint`,
   `NumItemsCore`, both `*FromScriptable`, both spell-level counters, `ObjectCopy`, `ParamCopy`/`ParamCopyNoOverride`,
   `GetVVCEffect`'s duration-vs-playOnce branch, `StoreGetItemCore`, `GetItemContainer`),
   `move-item.test.js` carries `MoveItemCore` and `GetItemDistance`'s cache release, `move-nearer.test.js`
   `MNT.FinalDistance`, `batch82-cast-end.test.js` the `MIC` codes, `spell-distance.test.js`
   `GetSpellDistance`, `r1538-action-addstoreitem.test.js` `CreateItemCore`, and
   `r1674-wave10-lowbatch2.test.js` `getPolygon2DA`/`islandPolygonCache` (per-GameData cache, index 10
   refused). GSUtils.js has **0 bare markers**. Verified **549 → 570**, unsupported **162 → 141**.

   **Progress r1843 (Map.js closed).** Eighteen markers re-pointed, no code change: `map-verify.test.js`
   (entrances/spawns counts and lookups, `randomWalk`, `dump`), `map-accessors.test.js` (`drawPortal`,
   `getNextActor`, `setAmbients`/`setupAmbients`/`setBackground`/`setTileMapProps`,
   `wallsIntersectingRegion`), `map-reverb.test.js` (`getTraversabilityCacheData`), `map-music.test.js`
   (`playAreaSong`), `fx-play-vvc.test.js` (`updateVVCells`), and `batch68-traversability.test.js` for
   `updateTraversabilityCache` — the r1668 scheduler suite stubs that method, so it could not serve as the
   receipt. Map.js has **0 bare markers**. Verified **570 → 588**, unsupported **141 → 123**.

   **Progress r1844 (TraversabilityCache.js closed).** Sixteen markers: seven re-pointed to
   `batch68-traversability.test.js` (the grid laws), and nine that only `update()` reached got a real pin —
   new `r1844-traversability-state.test.js` (9 tests) covers `CachedActorsState`
   (`addCachedActorState` + the null log, `clearOldPosition`, `markNewPosition`/`updateSelf`,
   `updateNewState`, `clear`, `erase`, `emplaceBack`, `getCellStateFromFlags`, the flag setters). Law
   recorded: `CELL_STATES[alive*(bumpable+1)]` — dead is token 0 whatever the bumpability.
   TraversabilityCache.js has **0 bare markers**. Verified **588 → 604**, unsupported **123 → 107**.

   **Progress r1845 (StatTriggerLinks' table comments).** The r1837 close missed sixteen markers because
   its probe only read doc blocks: StatTriggerLinks annotates its handler table with `//` comments, and
   those sixteen (AnimState, AreaFlag, Frame, OnScreen, CalendarDay/GT/LT, Summoned, InMyGroup, Vacant,
   IsRotation, IsFacingObject, IsExtendedNight, IsWeather, IsCreatureHiddenInShadows,
   IsPathCriticalObject, HasDLC, Delay) were still bare. Fifteen were already asserted by
   `stat-trigger-links-verify.test.js`; `HasDLC` (a constant 1, Triggers.cpp:4319–4322) had no pin and
   now has one. The probe walks the raw file text, comment styles included. Verified **604 → 620**,
   unsupported **107 → 91**.

   **Progress r1846 (Door.js closed).** Fifteen markers re-pointed, no code change: fourteen to
   `door-verify.test.js` (the `DoorTrigger` trio, the ctor, open/locked, cursor, secret detection,
   `updateDoor`, `blockedOpen`, the trigger-area pair, `impedeBlocks`, `dump`) and `tryBashLock` to
   `batch67-door.test.js`, because the base `Highlightable` pin cannot witness Door's extra
   `DOOR_BROKEN` write. Door.js has **0 bare markers**. Verified **620 → 635**, unsupported **91 → 76**.

   **Progress r1847 (DialogLinks.js closed).** Twelve markers: eleven re-pointed to
   `dialog-links.test.js`, which exercises them through the script engine by BCS name
   (`NullDialog("pc")`, the four party-dialog aliases, `NearbyDialog`/`NearbyDialogue`, `InteractingWith`,
   `LastPersonTalkedTo`, both talk-count spellings). `CharName` had no pin — only IDS-table mentions — so
   the suite gained a test for its byte round-trip (decode via `stringFromTLK`, case-sensitive, no trim,
   non-actor target 0). DialogLinks.js has **0 bare markers**. Verified **635 → 647**, unsupported **76 → 64**.

   **Progress r1848 (GameData.js closed).** Ten markers: eight re-pointed (`gamedata-cores.test.js` for
   `isBlobSaveItem`/`readItemTable`/`readRandomItems`/`resolveRandomItem`/`resolveStatBonus`,
   `gamedata.test.js` for the factory trio), and two that no test had ever executed — `GetCreature`
   (every suite hit was a stub of the seam, so its two WARNING refusals were unverified) and
   `UpgradeRandomItem` (the IWD `lmrvvvvv` tier walk, unreachable from a BG2:EE fixture). New
   `r1848-gamedata-creature-upgrade.test.js` (4 tests) pins both; `upgradeRandomItem` is exported as a
   test seam. GameData.js has **0 bare markers**. Verified **647 → 657**, unsupported **64 → 54**.

   **Progress r1849 (Highlightable + TileMap + SaveGameIterator closed).** Eighteen markers.
   Highlightable's six name `batch63-highlightable.test.js`, TileMap's six
   `batch288-tilemap-finish.test.js`. SaveGameIterator: `#rescanSaveGames`/`getSaveGames`/
   `#buildSaveGame` are reached through `save-writing.test.js`'s create/renumber suites, but
   `formatSaveDate`, `isSaveGameSlot` and `isQuickSaveSlot` are module-private and had no receipt —
   exported as test seams, with new `r1849-savegame-slot-date.test.js` (5 tests) covering the date format,
   all four slot-rejection branches with their log levels, and the case-insensitive quick-save match.
   All three files have **0 bare markers**. Verified **657 → 675**, unsupported **54 → 36**.

   **Progress r1850 (ActionLinks + ScriptFlags + CharGen closed).** Fourteen markers, all re-points:
   `action-links-bit-verify.test.js` (the five variable-bit actions), `game-script.test.js` (the five
   `ScriptFlags` constants, asserted by value) and `boot-chargen.test.js` (the four ability-rolling laws).
   All three files have **0 bare markers**. Verified **675 → 689**, unsupported **36 → 22**.

   **Progress r1851 (§7.1 CLOSED).** The last 22 markers, thirteen files. Twenty-one were already pinned
   (`inventory-slot-borders`, `charanimations-palette-verify` ×3, `batch35-displaymessage`,
   `r1518-gam-pst-maze`, `script-tables`, `boot` for `SetGlobalTint`, `interface-gemrbini`, `rng`,
   `info-point` ×3, `movable-verify`, `scriptable`, `streams` ×2, `fxopcodes`, `itm-decode` ×3); only
   `SetGlobalRandom` had no receipt — its two limbs (dice `Roll(int0,int1,int2)` vs
   `(randomNumValue % max) + int0`) are now pinned in `r1336-gamescript-links-census.test.js`.
   **Unsupported markers 22 → 0.** The §7.1 ledger is empty: verified **711**, unsupported **0** (from
   241/470 at r1828 — 470 false records, not 470 missing laws).

3. ~~Fix the 21 markers that name a missing test file first.~~ **DONE r1827**: 15 named a test plus a
   trailing note or a second file (the checker joined the whole parentheses onto the test directory),
   3 named prose instead of a test (`actor-verify.test.js`, `batch65-container.test.js`,
   `batch63-highlightable.test.js` now), and 3 named a renamed file (`gamecontrol-selection.test.js`,
   `game-banter.test.js`). `countMarkers` extracts the paths, so verified went **220 → 241** and the
   unsupported count **491 → 470** — false records, not missing work, exactly as predicted.
4. ~~**Ratchet:** have `verify-status.mjs --strict` fail `npm run check` when the unsupported count
   rises above a committed baseline.~~ **DONE r1827**: `npm run check` now ends with
   `verify-status --strict`, comparing against [`verification-baseline.json`](verification-baseline.json)
   (a loss of pins or a rise in unsupported markers fails; an improvement prints the
   `--update-baseline` command so a round ratchets deliberately).

### 7.2 Modules never read in full (wave 16 §9)

Read each module below branch by branch against the oracle, write the slice report first (rule 20),
then fix and pin with mutation-checked tests. Order by player impact:

1. ~~`Matching.js` (528 lines) is the object-selection law behind every script target. It is the
   highest-value read.~~ **DONE r1852** ([audit](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-matching-2026-12-06.md)): 15 rows, 1 divergence
   (MA-1, the silent unloaded-area guard in the global-ID branch — fixed with a WARNING + pin), 0 open.
   The two easy-to-invert laws were re-derived from the oracle and confirmed: a summon keeps
   `EA > GOODCUTOFF` / `< EVILCUTOFF`, an enemy-of-type keeps `EA > EVILCUTOFF` / `< GOODCUTOFF`.
2. `GSUtils.js`: about 60 `*Core` bodies and about 6,600 lines of action/trigger plumbing.
   **Progress r1853 (first sweep).** The file was 2,462 lines / 66 exports then (2 532 lines today, so
   re-run the symbol scan before quoting an export count); 58 exports are named by a
   suite and **8 never were** — found by a symbol scan, not by `verify-status` (their markers use the
   `— verified:` spelling, which the counter does not parse). Read + pinned: `playSequenceCore` (the
   AWAKE↔EMERGE swap, the animation fallback, the PST non-blocking branch, the wait duration),
   `ambientActivateCore` (area animation + every frame, the `sound_portal` manager fallback),
   `interruptSpellcasting` (both message arms, the unsigned state gate, the `invalidTarget` polarity) and
   `moveNearerToPoint` (all three outcomes). Two findings: **GS-1** the missing `FreeSpell` on the
   aborted-cast path (rule-21 retention) and **GS-2** a false "pinned by" claim. Deferred to r1854:
   `findOffScreenPoint`, `scriptTravelPending`, `moveActorWithTravelEffect`, `beginDialog` — **all four
   closed r1854** (`r1854-gsutils-travel-dialog.test.js`, 5 tests): the 640×480 centred box and its two
   fallbacks, the pending-prepare seam with the same-area direct move, and `beginDialog`'s six refusal
   arms. **§7.2 item 2's first sweep is done — 8/8 exports carry a naming suite.**
3. `Actor.js`: about 250 methods outside the stat/damage core (overlaps §4 item 1.2, so do them in
   the same rounds).
   **Progress r1856 (first slice).** 340 methods, 331 named by a suite, **9 not**: `getDisarmingTrap`,
   `resetAttackProjectile`, `getShamanLevel`, `forceOverrideAction`, `changeSorcererType`,
   `createDerivedStatsIWD2`, `initStatsOnLoad`, `setFeat`, `dumpMaxValues` — all read and pinned
   (`r1856-actor-unmentioned.test.js`, 8 tests). One finding (**A-1**): `forceOverrideAction`'s null-action
   guard was silent; now a rule-12 WARNING. Verified **720 → 729**.
4. `CharAnimations.js` (2,598) and `GameControl.js` (2,833) past their entry points.
   **Progress r1858 (prose markers + CharAnimations' last two unnamed).** The tracker's grammar missed a
   fourth marker spelling (`— verified r1332.`): 130 claims sat outside the reported population, and
   `port-status.md` therefore read "unchecked 0" over a sixth of the port. The spelling is now its own
   `prose` bucket, reported and pinned (`scripts/verify-status-core.test.js`); 128 remain to re-pin or
   re-word, file by file (`docs/engine/archive/audits/audit-prose-markers-2026-12-06.md`). Two of them were also the only
   ones no test named — `addLRSuffix2`, `addMMR2Suffix` — read against `:2246–2309`/`:2512–2583` and
   pinned (`r1858-charanimations-suffix2.test.js`, 12 tests); `copy8` is a closure inside the already
   verified `setupPaperdollColours`. **r1859/r1860:** `CharAnimations.js` and `GUI/GameControl.js` are
   fully re-pinned (0 prose claims each); GameControl needed seven fresh pins because five methods were
   reached only through `onMouseUp`/`updateCursor`. **r1861:** `Projectile.js` is done too (five fresh pins:
   `AddTrail`'s tint/palette paths, the three pop-cycle arms, the per-segment line blit, the child loop).
   Verified 810 of 811. **r1862:** 41 of Actor's 55 re-pinned with a receiver-filtered scan (actor-shaped
   receiver + Actor imported + a titled test); the last **14** need pins (`AddAnimation`,
   `CreateDerivedStats`, `DisplayStringOrVerbalConstant`, `DropItem`, `Gemrb2IWD2Qslot`, `GetActionButtonRow`,
   `GetArmorSound`, `GetItemSlotInfo`, `PlayCritDamageAnimation`, `ReinitQuickSlots`, `SetMCFlag`,
   `TouchAttack`, `TryToHideIWD2`, `UnlockPalette`). **r1863:** seven of those fourteen are pinned, so
   verified is 858 of 859; the last seven are `AddAnimation`, `CreateDerivedStats`, `GetActionButtonRow`,
   `GetItemSlotInfo`, `ReinitQuickSlots`, `TouchAttack`, `TryToHideIWD2`. **r1864:** three more pinned and
   a real divergence fixed (A-2, `getItemSlotInfo` never released the cached Item); verified 861 of 862,
   the last four are `CreateDerivedStats`, `ReinitQuickSlots`, `TouchAttack`, `TryToHideIWD2`.
   **r1865:** `TouchAttack` and `TryToHideIWD2` pinned and clean; verified 863 of 864, two left
   (`CreateDerivedStats`, `ReinitQuickSlots`).
   **DONE (r1857–r1866).** The "verified rNNNN" prose sweep closed this item and the population gap
   behind it: 130 doc-blocks carried a verification claim the report could not see (r1858 added the
   `prose` bucket to `verify-status-core.mjs` + a pin), then every one of them was re-pinned file by
   file after reading its oracle body — `CharAnimations` 31 (r1858/r1859), `GameControl` 31 (r1860),
   `Projectile` 11 (r1861), `Actor` 55 (r1862–r1866). 18 methods had **no test behind the claim** and
   now have one; one **real divergence** came out of it (A-2, `getItemSlotInfo` never released its
   `Item`). Final state: **prose claims 0, verified 865 of 866**. Details:
   [`audit-prose-markers-2026-12-06.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-prose-markers-2026-12-06.md).
   Still open _beyond_ this item: the two files' bodies past their entry points (item 4's original
   scope) and §7.2 items 5–8.
5. `ScriptedAnimation.js` (711), which no wave has read. **DONE (r1867–r1870).**
   **Progress r1867 (first slice).** `prepareAnimation` (`:54–76`) and `incrementPhase` (`:553–560`) read
   and pinned — both clean (`r1867-scriptedanimation-unmentioned.test.js`, 8 tests); the first, second and
   third slices of the file are still to read (`updatePhase`, `updateDrawingState`, `draw`'s tint chain,
   `loadAnimationFactory`). Note recorded there: the file carries **no marker at all**, so it sits outside
   every tier of the report — see [`audit-scriptedanimation-2026-12-06.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-scriptedanimation-2026-12-06.md).
   **r1868 (second slice):** `updatePhase` (`:434–505`), `updateDrawingState` (`:550–568`) and `draw`
   (`:586–649`) read and pinned — all clean (`r1868-scriptedanimation-bodies.test.js`, 20 tests). Still to
   read: `loadVVC`'s parser, the sound helpers and the palette helpers.
   **r1869 (third slice):** `loadAnimationFactory` (`:80–180`) read and pinned — clean
   (`r1869-scriptedanimation-factory.test.js`, 11 tests); the cycle-type table, the five/nine folds and
   the `Once`-after-move order are now laws.
   **r1870 (fourth slice, closes the item):** `loadVVC` (`:191–307`), `updateSound`/`stopSound`
   (`:518–551`) and the palette helpers (`:349–383`, `:704–731`) read and pinned
   (`r1870-scriptedanimation-vvc.test.js`, 23 tests). Two findings — **SA-3** (`config.loop` was the raw
   mask bit, not a `bool`) and **SA-4** (two rule-12-silent guards) — fixed; eight stale oracle cites
   corrected. Every method of the file is now read and carries a pin: **12 markers, verified 871 → 879**.
6. `Projectile.js` (2,358), which overlaps §4 item 1.8.
   **Progress r1871 (first slice).** `Setup` (`:215–338`) and `DoStep` (`:681–792`) — the two biggest
   bodies and the only ones with no direct pin — read against the oracle and pinned
   (`r1871-projectile-travel.test.js`, 26 tests). One finding (**PR-1**): upstream's `assert(Speed)` was
   inherited as a silent division by zero; now it logs once and holds the state. Still to read in the file:
   `payload`/`secondaryTarget`/`processEffects`, `spawnChild`/`spawnChildren`/`spawnFragment`'s remaining
   limbs, `getTarget`, `setupWall`, `checkTrigger`'s neighbours (`calculateTargetFlag` and `moveTo` are
   pinned but unmarked), and the small accessors.
   **r1872 (second slice):** `payload` (`:411–493`), `failedIDS` (`:388–410`), `setGradient`,
   `applyDefault`, `isWaitingForTrigger` and `cleanup` read and pinned
   (`r1872-projectile-payload.test.js`, 22 tests). One finding (**PR-2**, `setGradient` was not a byte
   write). Remaining in the file: `secondaryTarget`/`processEffects`/`getTarget` (marked but never read in
   this sweep), `spawnChild`/`spawnChildren`, `setupWall`, `addTrail`, the draw family, and the accessors
   that still carry no marker (`setCaster`, `getName`, `getType`, `pointInRadius`, `inCone`, …).
   **r1873 (third slice):** `getTarget`, `processEffects`, `secondaryTarget` and `spawnChild` read — all
   clean, and the cluster pins' claims hold. `r1873-projectile-targets.test.js` closes the branches they
   left alone (the wall pass, the SPCCOLDL fan, the APF_FILL spot replay, the missing-default refusal).
7. 78 of the 82 GUIScript bodies. Read them per window family: HUD and portraits → inventory →
   records/level-up/dual-class → spellbook → store → journal/map → options → chargen. Use
   `npm run chu:interact` from the [CHU audit harness](verification/chu-window-audit-harness.md) as the live
   check.
   **r1874 (HUD/portraits, first slice).** `PortraitWindow.js` read: `SetupDamageInfo`, the label/border
   helpers, `MinimizePortraits` and `portraitFlagText` are faithful (the EE HP label is the one recorded
   deviation). **PW-1**: `GetPortraitButtons`' generation path (`PortraitWindow.py:104–181`) was missing —
   `MAX_PARTY_SIZE` is `GemRB.GetVar("MaxPartySize")` (GameCheck.py:13), not a constant, so the path is
   reachable — now ported, with `mode` ("horizontal" from PartyReform) and 9 tests. Next in this family:
   `SetupPortraitButton`/`OpenPortraitWindow`/`UpdatePortraitWindow`/`SnapPortraitWindow` and
   `GUICommonWindows.js`.
   **r1875 (portraits, second slice):** the effect-glyph grouping and `SnapPortraitWindow` read.
   **PW-2**: upstream opens the label with a newline on the first full row, so an exact-multiple effect
   count draws one row lower — the port dropped that row. Fixed as `portraitStateText` +
   `r1875-portrait-states.test.js` (11 tests). `SetupPortraitButton` and `SnapPortraitWindow` are clean.
   **r1876 (portraits, third slice):** `OpenPortraitWindow`'s branches read and pinned
   (`r1876-portrait-branches.test.js`, 6 tests). **PW-3**: the `WF_BORDERLESS|IE_GUI_VIEW_IGNORE_EVENTS`
   flags (`:263`) were never applied — now they are.
   **r1877 (portraits, fourth slice — family CLOSED):** `UpdatePortraitWindow`'s visibility and border laws
   read and pinned (`r1877-portrait-visibility.test.js`, 5 tests) — the four hide rules including the
   `WINHEAL` temple escape, and the `SelectionChangeHandler` vs `GameIsPCSelected` split. **PW-4**: the port
   lit a yellow `FRAME_PC_TARGET` border for the current target, which nothing in GemRB ever enables —
   removed.
   **r1879 (`GUICommonWindows.js` top-window lifecycle):** `closeTopWindow`, `topWindowClosed`,
   `defaultWinPos`, `createTopWinLoader` and `setTopWindow` read against `GUICommonWindows.py:130–268` —
   all faithful, no finding. `r1879-topwindow-lifecycle.test.js` (11 tests) adds what the wide
   `gui-common-windows` pin left alone: `SetTopWindow` as its own law (same-window no-op, previous closes
   before the alias, `SetSelectionChangeHandler`'s first-selected single-select, the preserved selection
   last, `null` closing the current top window), the `setFlags→initer→selectionHandler→SetTopWindow` order
   plus the `OnFocus` re-arm, the pause capture of a _replacing_ pausing window (the previous window
   restores the pause before the new one queries it), the IWD2 `MsgSys` swap, the `IsGameGUIHidden` gate on
   both halves, the unfocused `CloseTopWindow`, and the `SnapPortraitWindow` prerequisites (PST/IWD2, the
   `GE_SNAP_PORTWIN` bit gating snapping only, the `<=800` screen). Also checked: `HasFocus` is a
   per-`GetView` snapshot (`GUIScript.cpp:13529`), so the port's live `hasFocus()` read is equivalent, and
   `Window` is a `ScrollView`, so `removeSubview` correctly forwards to `contentView`
   (`ScrollView.cpp:278–280`, port `ScrollView.js:283–285`).
   **r1880 (`updateAnimation` + the marker sweep):** `UpdateAnimation` (`GUICommonWindows.py:31–65`) read
   and pinned (`r1880-updateanim.test.js`, 7 tests) — it had no pin at all. **GA-1**: `disguise` was read
   with `svc.getVar("APPEARANCE")`, the **GUI dictionary**, while upstream's `GemRB.GetGameVar` is the
   **game-global** store (`GUIScript.cpp:4053–4065` vs `:4175–4182`) and the writers are `SetGlobal`
   calls — so the PST dustman/zombie branch could never fire. Fixed; two rule-12 logs added for the silent
   table refusals, and `selectionChanged` plus the eleven already-pinned neighbours now carry markers.
   **r1881 (`GUICommonWindows.js` tail — file CLOSED):** the last five bodies read —
   `GetActorPortrait` (:23–29), `OpenInventoryWindowClick` (:288–291), `OpenWaitForDiscWindow`
   (:365–379), `ToggleAlwaysRun` (:388–389), `OpenPSTDeathWindow` (:392–407) — plus the shared
   `ReturnToStart` helper, all faithful. The two silent `GetActorPortrait` refusals now log (rule 12).
   `r1881-guicommonwindows-tail.test.js` (8 tests): the `0x%02X` Pdolls key with the low-byte mask, the
   insert-disc label + close-on-second-call, select-then-open, the PST-only death window with its
   `48155`/`1403` strings and `EndCredits()` press, and both `ReturnToStart` paths. Every export this file
   can pin now carries a marker (24 in the file). Next in item 7: the inventory family
   (`InventoryCommon.js`, `GUIINV`, `GUIPR`/`GUIMG`).
   **r1882 (inventory, first slice — `updateInventorySlot`):** the slot law read against
   `InventoryCommon.py:1074–1152`. Two game-family arms were missing, both invisible on BG2:EE:
   **INV-1** the GemRB-demo empty-slot hints (82/83 vs the stock 12013/12011, `:1092–1097`) and
   **INV-2** the IWD2 magical-icon branch (`:1145–1152`) — `IE_GUI_BUTTON_HORIZONTAL` set for a magical
   item with `SetItemIcon(…, "STORTIN3")`, cleared otherwise. INV-2 was unportable at the caller because
   `setItemIcon` itself lacked the `bam3ResRef` seventh argument (`GUIScript.cpp:6513`, stacked at
   `:6585–6588`); both are ported now. `r1882-inventory-icons.test.js` (7 tests) pins the hints per family
   and the icon/flag arms, both directions.
   **r1883 (inventory, second slice — `updateSlot`):** the slot law read against `InventoryCommon.py:753–865`.
   Two more game-family/interaction arms were missing: **INV-3** the occupied-slot sprite backgrounds
   (`:821–826` — PST's `IVSLOT`, IWD2's quiver `STONSLOT` cycle `3 + (id - 15)` for control ids 15/16/17) and
   **INV-4** the empty slot's `OnDoublePress(OpenItemAmountWindow)` (`:849–851`). Both ported;
   `r1883-inventory-slots.test.js` (9 tests) pins them plus the four states. The PST-only `SlotMap` remap
   (`:760–791`) was recorded in the doc block as the one unported arm and landed in r2028 (PST's page).
   **r1884 (inventory, third slice — `onDragItem`):** read against `InventoryCommon.py:80–159`.
   **INV-7**: the armour-in-combat refusal is per family (`:91–104` — 62024 BG2/EE, 24169 BGEE, 68554 PSTEE,
   and no refusal at all for a family without a ref); the port blocked every game with the BG2 string.
   **INV-6**: the PST disguise block's `if` arm (DUSTROBE in slot 2 → APPEARANCE 2 + a selection-handler
   repaint, `:140–145`) was missing; only the `elif` survived. Both fixed and pinned
   (`r1884-dragitem-laws.test.js`, 7 tests; the disguise arm extracted as `applyDisguiseAfterDrop` so it is
   testable without a live drop). **INV-5 (OPEN)**: the container branch is upstream a store session
   (`EnterStore`/`IsValidStoreItem`/`ChangeStoreItem`/`LeaveStore`) but the port calls the host-era
   `putItemInBag` (commit 1c79ab80).
   **r1885 (inventory, fourth slice — INV-5 fixed):** `putItemInBag` rewritten as upstream's store session
   (`DropDraggedItem` → `EnterStore` → `IsValidStoreItem` → `ChangeStoreItem(Sell)`/refusal →
   `LeaveStore`, `InventoryCommon.py:124–139`) driven through the ported `PY_BINDINGS` — the hand-rolled
   outcome replay is gone. Two oracle facts recorded: a bag refusal collapses to `None` so the
   `SHOP_FULL` family switch is unreachable (a full bag always shows 9375), and the deposit **aborts the
   rest of the handler** upstream because `GetSlotItem(0,0)` answers `None` once the cursor empties — the
   port reproduces the abort with a log. `r1885-bag-deposit.test.js` (5 tests, real `Store`/`StoreSession`).
   **r1886 (inventory, fifth slice — the tail handlers):** read against `InventoryCommon.py:45–62` and
   `:161–171`, `:230–235`. **INV-8**: `onDropItemToPC`'s party gate (`:164–165`) lived only in the host hook
   `boot.js:5509`, so the engine function could hand an item to a non-member; the gate (plus the `:168` MsgSys
   clear and `:171` drop) now lives in the engine function and the hook delegates to it. **INV-9**: the PST
   pickup sound arm (`:57–58`) was missing (lands as the documented sound-seam DEBUG line naming the resolved
   `DescIcon`) and two `if (!x) return` guards were silent (rule 12). Three markers added
   (`onDropItemToPC`, `onDragItemGround`, `mouseLeaveSlot`); `r1886-inventory-closed.test.js` (8 tests).
   Two read-as-written facts recorded: `GemRB_GetContainerItem` (`GUIScript.cpp:6815–6848`) does **not**
   null-check `ci`, so a container hole must be modelled as out-of-range, and `GemRB.DragItem`'s third
   argument is the pickup sound resref (`GUIScript.cpp:9351–9355`), not a dropped parameter.
   **r1887 (inventory, sixth slice — the item-info window):** `DisplayItem`/`UpdateItemDisplay`/
   `OpenItemInfoWindow`/`CycleDisplayItem` (`InventoryCommon.py:369–569,571–583`) read line by line against
   `openItemInfoWindow`; audit in [audit-inventory-iteminfo-2026-12-07.md](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-inventory-iteminfo-2026-12-07.md).
   Seven fixed: **INV-10** the seven caption strrefs are per family (PST/demo/BG2 — the port hardcoded BG2's),
   **INV-11** the BG2/EE `SetColor(ColorWhitish, TA_COLOR_INITIALS)` on the description, **INV-12** PST's
   description cycling (buttons 13/14 + `GEM_LEFT`/`GEM_RIGHT` + `cycleDisplayItem`), **INV-13** `drink`
   hoisted before the chain with PST's `CONVERSABLE` promotion, **INV-14** the container caption's
   `IsIWD2() or IsHOW()`, **INV-18** `ConsumeItem`'s `UseItem(pc, slot, 0, 5)` (the port dropped the header and
   `force`), **INV-19** `ItemPress` closing **after** the action (the container arm never closed at all).
   Three left open, two of them closed in **r1888**: **INV-16** (P2) `getItemDescription` now ports
   `GetItemDescription` (`:243–274`) with its three IWD2 table walks — `aligstan` (alignment/stance),
   racetext/racedata (races, with the `0x7FFFFFFF → 0x80000000` signed fixup) and classes/clastext (base
   classes plus the kit-exception inner loop) — and **INV-17** the PST four-capital prefix recolouring
   (`re.sub` semantics ⇒ a global replace; `$` under `MULTILINE` ends the match at the first line end, so
   only the prefixed LINE is wrapped). One port detail worth keeping: the item's `UsabilityBitmask` must be
   read `>>> 0`, because `| 0` makes 0x80000000 negative and silently skips the `> 0` gate.
   `r1888-item-description.test.js` (10 tests, synthetic 2DA fixtures), verified 925 → 926.
   **r1889 (inventory, eighth slice — the split dialog):** `OpenItemAmountWindow`/`DragItemAmount`/
   `DecreaseStackAmount`/`IncreaseStackAmount`/`ItemAmountWindowClosed` (`:171–214,664–748`) and
   `OnDragItem`'s entry (`:83–85`). **INV-20 (P2)**: `OnDragItem` must return while `ItemAmountWindow` is
   open — the split dialog's controls share the slot buttons — and the port had no module global at all;
   `itemAmountWindow`/`usedSlot`/`stackAmount` now exist with the guard and its close hook. **INV-21**:
   `WF_ALPHA_CHANNEL`, the `OnClose` reset, the emergency drop's single-slot `UpdateSlot` redraw (not a
   whole-page refresh) and `DragItemAmount` as its own function. `r1889-amount-window.test.js` (6 tests).
   `onDragItem`'s monk refusal (61355 + cleared `ResRef`) is pinned there; its cursed-berserk drop
   (`:155–158`) stayed unpinned until r1892 (below), which is what finally let the marker land.
   **r1890 (inventory, ninth slice — the tail):** `ReadItemWindow`/`GetPSTPersonalizedRef`
   (`:897–926`), `AbilitiesItemWindow` (`:1032–1071`) and `SetEncumbranceLabels` (`:1154–1194`).
   **INV-22 (P2)**: every PST branch of the scroll read was missing (50394/50395/4250 plus the
   `GetPSTPersonalizedRef` 35645/35629 pair and the `GetString(ref, 2)` sound flag); **INV-23 (P2)**: the
   72xxx/48806 refs are gated on `HasTOB()`, not on the BG2 family; **INV-25 (P2)**: the abilities buttons
   are a radio group bound to the GUI dictionary (`RADIOBUTTON` + `SetVarAssoc("Ability", i)` + the opening
   `SetVar`), which the port had replaced with a local `selected`; **INV-24/26**: the `GUIBTBUT` frame is
   BG2-only and an empty header clears its icon; **INV-27**: the encumbrance ratio is divided with no guard
   upstream, so the port holds `ratio = 0` and logs instead of letting `NaN` pick a branch.
   `r1890-inventory-tail.test.js` (8 tests), verified 927 → 931.
   **r1891 (inventory, tenth slice — INV-15 closed):** `TryAutoIdentification` (`:594–651`) rewritten as
   upstream's three IWD2 rolls — knowledge arcana, then alchemy for potions (item type 9), then bardic
   lore, each printing its pair of 39259–39264 messages when `EnableRollFeedback` is set, with the caller
   passing `feedback = True` as `OpenItemInfoWindow` does (`:581`). `GetAbilityBonus` (`GUICommon.py:95–97`)
   came with it. One contest recorded: the feedback strings' placeholders are old-style `%d` (the upstream
   comment claims its tokenizer rewrote them to `{}`), so `formatRollFeedback` substitutes both forms in
   argument order. `r1891-identify-feedback.test.js` (9 tests), verified 931 → 932.
   **r1892 (inventory, eleventh slice — the cursed-berserk drop pinned):** the trailing
   law (`InventoryCommon.py:155–158`) runs headlessly end to end now: `r1892-berserk-drop.test.js`
   drives the real `onDragItem` → `DropDraggedItem` chain so the taken slot fails the
   deposit, the swap arm unequips the old item onto the cursor, the retry succeeds and the
   equip state turns `STATE_BERSERK` on — then the law's third deposit is observed at `-3`
   (inventory, never the equippable slots). Negatives: no berserk state leaves the swapped
   item dragged; a berserk state with no live drag drops nothing extra; and a state read
   that answers BERSERK _before_ the deposit does not fire the law. `onDragItem` now carries
   a `verified` marker naming its four tests, verified 932 → 933.
   **r1893 (inventory, twelfth slice — GUIINV closes item 7):** `bg2/GUIINV.py` read line by line.
   Two gaps fixed: **INV-28 (P2)** `PaperDoll.StanceAnim` did not exist, so `GetActorPaperDoll`'s
   demo arm (`PaperDoll.py:80–83`) was missing and no pack could name a demo doll — the suffix now
   lives in PaperDoll.js (`setStanceAnim`) and GUIINV installs `"G11"` on import as the pack does;
   **INV-29 (P3)** `RefreshInventoryWindow` now re-sets the hp tooltips 17184/17378 (`:170`,`:176`)
   as well as Init doing it (`:77`,`:81`). Read-as-written trap recorded: only the demo and IWD2
   arms append `StanceAnim`, `GetActorPaperDoll0` never does, so the BG2 assignment is inert and
   appending it would break every BG2 doll. `r1893-guiinv-refresh.test.js` (10 tests) also pins the
   refresh's label set, the BASE-stat swatches, the dead/unselectable shadings, the ground pile's
   states and handlers, the scrollbar clamp and Init's alias/`ItemButton`/`TopIndex` bindings.
   Three window handlers plus `getActorPaperDoll` gained markers; verified 933 → 937.
   **Item 7 (InventoryCommon + GUIINV) is closed.** Next: §8 item 2, the GUI header declarations.
8. `DisplayMessage.getSpeakerColor`, the `LevelUp`/`DualClass` laws, the `CREImporter` write path
   for each version, and the `Map.js` debug rasters.
   **r1894 (`GetLevelUpNews`).** `LevelUp.js` carried **no marker at all**, so the whole file sat
   outside every tier of the report; the level-up news law (`LevelUp.py:319–440`) is now read and
   pinned (`r1894-levelup-news.test.js`, 10 tests) — the 5259/5261 header pair, prof/skill lines, the
   five saves with their non-contiguous refs (5282 breath, 5292 spell), THAC0, the two spell blocks
   with the LEVEL token, backstab, lay on hands, hp (any change, up or down) and lore. **No
   divergence**; one structure note recorded (upstream compares the class **id**, the port round-trips
   `clastext.CLASSID`). Also confirmed already done, not missing: the `Map.js` debug rasters
   (`drawDebugOverlay`, `:2095`), and — from §8 item 2 — `TextArea.h`'s five declarations (`InsertText`
   is commented out upstream), `Control.h`'s `QueryText` default, `GUIFactory`'s nonexistent
   `DestroyWindow`, and `GetScriptGroupFromObject` (absent from the oracle too).
   **r1895 (`ReactivateBaseClass`'s priest half).** r1689 covered the prof hi-bits, the
   better-of THAC0/saves and the mage slots; this round pinned the priest branch
   (`LevelUp.py:580–601`, `r1895-levelup-reactivate.test.js`, 5 tests) — the name-indexed table,
   CLERICSPELL over DRUIDSPELL, the per-level class-flag request, a mage base class never touching
   the priest seams, and the rule-12 log when the re-learn seams are missing. No divergence;
   `core/LevelUp.js reactivateBaseClass` now carries a marker naming both suites (verified 938 → 939).
   **r1896 (`GetNewSpells`).** The spell scan (`LevelUp.py:603–665`) read and pinned
   (`r1896-levelup-newspells.test.js`, 7 tests): the mage→cleric→druid branch order with the
   `HaveCleric` gate, the specialist +1 only on levels that already grant a slot, the class flags
   the later re-learn pass needs, the empty-name sentinel, and a missing table logging and moving
   on. No divergence; `getNewSpells` exported and marked (verified 939 → 940). Remaining in
   `LevelUp.js`: `SaveNewSpells`, `HideSkills`/`RedrawSkills` and `OpenLevelUpWindow`'s body.
   **r1897 (`SaveNewSpells`).** The Done press's spell commit (`LevelUp.py:667–701`) read and
   pinned (`r1897-levelup-savespells.test.js`, 7 tests): wizard slots first and only on a positive
   delta, the early return before the priest half, the per-level `GetMemorizableSpellsCount(…, 0)`
   gate (bonus spells never unlock a level), one re-learn pass per divine class flag, and the
   missing-spellbook WARNING. No divergence; `saveNewSpells` exported and marked (verified 940 → 941).
   Remaining in `LevelUp.js`: `HideSkills`/`RedrawSkills` and `OpenLevelUpWindow`'s body.
   **r1898 (`HideSkills`/`RedrawSkills`).** Both were closures inside `openLevelUpWindow` and
   therefore unreachable; hoisted to module functions (`hideSkills`, `redrawSkillsWindow`) like
   upstream's and pinned (`r1898-levelup-skills.test.js`, 6 tests): the row-indexed label/button
   blanks, a pack with fewer controls not throwing, the all-three-budgets-spent Done gate, the HLA
   disable, and the one recorded deviation (**LV-1**: upstream only ever disables control 126, so a
   cancelled HLA window leaves it stuck; the port re-enables when the budget returns). Verified
   941 → 943. Remaining in `LevelUp.js`: `OpenLevelUpWindow`'s body.
   **r1899 (`DumpUnusableItems`, DI-1).** `DualClass.py:126–147` was missing from the port
   entirely — neither `DualClass.js` nor `core/DualClass.js` dumped the gear the new class cannot
   use, so it stayed equipped after a switch. Ported and wired into `dcMainDonePress` (`:238`).
   **r1900 closed the pins**: the blocker was the fixture asking one slot-type law two different
   questions — the usability test (equipment slot ⇒ unusable ⇒ answer 0) and `DropDraggedItem(-3)`'s
   own inventory check (answer `SLOT.INVENTORY` or the drop is refused). A fake answering 0 to both
   made a correct implementation fail. All six arms pass now, the `-2` ground fallback included, and
   the marker rose from `reviewed` to `verified` (943 → 944).
   **r1901 (`CanDualInto`).** The dual-class target gate (`DualClass.py:402–434`) was another
   closure over the module globals; it is now `canDualIntoClass(index, state)` with
   `canDualInto(index, pc, svc)` as the flow wrapper, pinned by `r1901-dualclass-caninto.test.js`
   (8 tests): the dualclas matrix first, the alignmnt matrix through the aligns conversion
   (`"-1"` ⇒ refuse), the six `abdcdsrq` minimums with `<` (not `≤`), `MIN_WIS` ⇒ `IE_WIS`, and a
   missing abdcdsrq row skipping the minimums. No divergence; verified 944 → 945.
   **r1924 (the rent pane + the store join — ST-5 closed).** `InitStoreRentWindow`/
   `UpdateStoreRentWindow`/`RentRoom`/`RentConfirm` (`GUISTORE.py:890–963,1935–1994`) with
   four findings: **RT-1** the `RentIndex` seed (`None or 0` always picks tier 0, and the
   `SetVarAssoc` loop's SET mirroring then leaves the **last** truthy-price tier — the port
   seeded the first available tier after the loop); **RT-2** `if not ok` disables a
   zero-priced room too; **RT-3** PST's rent ids + its own room texts; **RT-4** BG1's
   `GUISTROC` room sprites. **ST-5** closed: `PositionStoreWinRelativeTo` now does IWD2's
   `WF_ALPHA_CHANNEL` overlap and creates the zero-size Escape button (:146–162), reading
   `GetView("WIN_STORE")` like upstream so it is pinnable. Pinned by
   `r1924-store-rent.test.js` (10 tests) and `r1924-store-placement.test.js` (4 tests).
   Slice report: [`audit-store-rent-2026-12-07.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-store-rent-2026-12-07.md).
   **§7.2 item 8 (the store family) is complete for BG2:EE**; what remains there is
   **RS-6** (`SetFlags` SET-vs-OR in `Console.js`/`MessageWindow.js`) and **ST-20**
   (`Button::SetSprites`' IWD row sprites, needs the IWD CHU pack), both deferred with rows.
   **r1923 (the rumour/drinks pane).** `InitStoreRumourWindow`/`UpdateStoreRumourWindow`/
   `GulpDrink` (`GUISTORE.py:806–886,1906–1930`) had no pins and five flattened family
   branches. Fixed: the tavern-quality BAM is BG1/BG2-EE only (`:826–831`); the five classic
   price labels are **deleted**, not hidden, unless IWD2/BG1 fills them (`:820–823`); PST's
   title/gold remap + `DeleteControl(16)` (`:806–817`); the IWD2 offset-40 rows with their own
   price labels and BG1's name/price pair (`:851–885`); and `SetFlags(AUTOSCROLL)` now SETs the
   TextArea flag word at all three GUISTORE sites (`View_SetFlags` defaults to SET,
   `GUIScript.cpp:2290–2310`). The drink-list scrollbar is a documented deviation (**RS-3**):
   the shipped BG2:EE `GUISTORE.CHU` window 8 was dumped and control 5 — the id upstream asks
   for — is a drink row, the authored scrollbar being control 7. Pinned by
   `r1923-store-rumour.test.js` (11 tests). Slice report:
   [`audit-store-rumour-2026-12-07.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-store-rumour-2026-12-07.md). Next store slices:
   the rent pane, then placement (ST-5), with **RS-6** (the same `SetFlags` law in `Console.js`
   and `MessageWindow.js`) still open.
   **r1922 (the donate pane).** Read `InitStoreDonateWindow`/`UpdateStoreDonateWindow`/
   `DonateGold` (`GUISTORE.py:634–698,1802–1835`) and the `IncreaseReputation` law it calls
   (`GUIScript.cpp:4845–4860`): the clamp, the repmod rows 8/4, the `donarumr` chance with its
   100 cap, the good/bad feedback pair and the temple rumour table are all faithful. **DT-1**
   fixed: the +/− handlers parsed the field with `Number(text)`, so an empty entry gave `NaN` and
   "+" wrote `NaN` into the field where upstream's `QueryInteger` reads 0. Pinned by
   `r1922-store-donate.test.js` (5 tests). Next store slices: rumour/drinks, then rent and the
   placement branch (ST-5).
   **r1921 (the identify pane + the title law).** `UpdateStoreCommon`'s title
   (`GUISTORE.py:969–988`) is now one `storeTitleText()` — upper case everywhere **except
   IWD2**, which passes the raw StrRef (`:973–977`) — applied at all seven title sites (the
   shopping and steal panes had no upper case at all). The identify rows' caption ids follow
   the family (`:1405–1412`: 0x1000000c / 0x1000000d / 0x10000009), and the cure pane turned out
   to have its own triple (`:753–755`: 0x10000008 on PST) — the two binders had shared one
   expression. A container's identify pane now shows the bag's name (`:978–985`) and the name
   label uses `pc.getName()` instead of the non-existent `pc.Name`. Pinned by
   `r1921-store-identify.test.js` (5 tests). Two findings recorded and deferred: the IWD row
   sprites (`SetSprites`, needs the IWD CHU pack) and upstream charging for a refused identify.
   Next store slices: donate, rumour, then rent + placement (ST-5).
   **r1920 (the mode-flag round — ST-6/ST-8/ST-10 closed).** All four laws that read
   `Inventory` changed together: the flag is now the `WIN_INV` view (`:174`), the left column
   re-quotes the sell price without a window (`:1669–1671`), the two captions follow
   `Inventory` + family (`:374–405`), and the two sums use upstream's formulas — 1 per row in
   inventory mode, `sell×Purchased` (floored) / `buy` (×Purchased in bags, SHOP_ID 1) otherwise
   (`:1215–1234`), which also fixed a missing `needsIdentification` on the plain sell path.
   `StoreSession.purchasePrice`/`salePrice` lost their `isBag() ? 0` arms (ST-13 — no
   `GetRealPrice` has a bag arm), which is what lets a container's rows price and its deposit
   enable. The container's **payout** stays 0: upstream's `SellPressed` credits `SellSum` even
   for a bag (`:1130–1133`), i.e. filling a bag mints gold — recorded as the kept deviation
   ST-14. Pinned by `r1920-store-mode-flags.test.js` (6 tests). Next store slices:
   identify/donate/rumour, then rent and the placement branch (ST-5).
   **r1919 (the shopping/steal redraw).** `SetupItems`' label law (`GUISTORE.py:1711–1727`) and
   the BG2/EE-only close-container redraw (`:1264–1276`) fixed: one `setupItemsLabel()` now feeds
   both panes with the IWD 24890 tier, the `steal → item name` arm and the PST exclusion. Three
   more divergences were found and are **open** because they are one job: the pane's `Inventory`
   flag (`:174`), the left column's no-window sell quote (`:1669–1671`) and the two action captions
   (`:374–405`) all read that flag, and flipping it alone broke two pinned BG2:EE flows
   (`gui-inventory.test.js:527`, `:983`). Pinned by `r1919-store-redraw.test.js` (3 tests).
   Next store slice: that mode-flag round (sums + labels + quote + captions together, with the
   container payout decision), then identify/donate/rumour/rent.
   **r1918 (GUISTORE's heal pane — the store family opens).** `GUISTORE.js` (1,860 lines) had
   **no marker at all**; the temple cure pane was read first: `InitStoreHealWindow`/
   `UpdateStoreHealWindow`/`GetRealCurePrice`/`BuyHeal`/`InfoHealWindow`
   (`GUISTORE.py:704–800,1734–1746,1838–1904`) plus the shared `ItemButtonCount` law (`:44–48`).
   Four fixed (**ST-1** the list description is `speldesc.2da`'s DESCRIPTION, not the SPL's;
   **ST-2** the sound chain's IWD2 skip and PST arm; **ST-3** `IsIWD2 () or IsAnyEE ()` → 6 rows,
   which IWD2 was losing in all five panes; **ST-4** the silent `raisdead` fallback) and one left
   open (**ST-5** the IWD2 `WF_ALPHA_CHANNEL` half of the placement branch). Pinned by
   `r1918-store-heal.test.js` (8 tests). Verified stays 966 (no marker yet). Next store slice:
   the shopping redraw, then steal/identify/donate/rumour/rent.
   **r1917 (`ReactivateBaseClass`'s proficiency restore).** The six-line block behind
   `LevelUp.py:529–550` (BG2/EE offset 8 vs 0, the BG1 stat shift, effect vs base write) was
   ported correctly but unpinned — r1895's harness had an empty `weapprof`. New pin,
   `r1917-levelup-reactivate-profs.test.js` (4 tests). No divergence; verified 966.
   **r1916 (`OpenLevelUpWindow`'s game-family branches).** `levelUpChrome(svc)` now decides the
   info button, the title delete, the news area (110 vs **42**) and the BG1/IWD1 AC/HP labels in one
   place; the non-EE branch writes the stat overview and the three BG1/IWD1 labels are wired with
   their tooltips. Pinned by `r1916-levelup-chrome.test.js` (4 tests over seven game types).
   Found-issues row `fixed r1916`. Verified 965 → 966.
   **r1915 (`RedrawSkills`'s HLA button — a port-only re-enable removed).** Upstream only ever
   disables control 126 (`LevelUp.py:302–307`); `LevelUpHLAPress` zeroes the count so that redraw
   retires the button for good. The port re-enabled it when the budget returned, which would allow
   stacked HLA picks. Removed, re-pinned, deviation comment replaced by the law. Found-issues row
   `fixed r1915`.
   **r1914 (the last two dual-class flow closures).** `dcProfsDonePressIn` and
   `openSkillsWindowIn` hoisted; pinned by `r1914-dualclass-skillswindow.test.js` (6 tests): the
   two-shape setup call, the zero-points close-and-return gate, Back 24/Done 25/text 22, the
   dictionary-reading redraw callback, and the profs Done's order (limb → skills → main Done →
   close unassigned). The dual-class chain now has no un-marked handler left. Verified 963 → 965.
   **r1913 (`DCMainDonePress`'s tail — the record refresh, fixed).** `:240`'s
   `GUIREC.UpdateActorDescription(GetView("WIN_TOP"))` was missing; the tail is now
   `dcMainDonePressIn(state, deps)` and pins the whole order (profs → skills → switch → priest
   grant → dump → refresh → close) plus the refusal path, which reports `false` so the flow stays
   alive. Found-issues row `fixed r1913`. Verified 962 → 963.
   **r1912 (`DualClassWindow` — the Back button, fixed).** Only `SetText` is BG2/EE-conditional
   upstream (`:85–91`); the port had gated the whole button, leaving BG1/IWD/PST with no Back.
   Fixed and pinned (`r1912-dualclass-mainwindow.test.js`, 5 tests) along with the rest of the
   entry window (five buttons, portrait flags/fallback, labels, `dualclas` column order, gray
   modal). Found-issues row `fixed r1912`. Verified 961 → 962.
   **r1911 (the three small sub-window handlers).** `dcProfsCancelPressIn`, `dcSkillsBackPressIn`,
   `dcSkillsDonePressIn` hoisted and pinned (`r1911-dualclass-subs.test.js`, 5 tests) — the laws are
   call order and omission (cancel nullifies nothing; Done only closes). Their oracle cites were
   drifted (543–551/598–605/607–612 → 545–554/610–618/620–625) and are corrected. Verified
   958 → 961.
   **r1910 (`DCMainCancelPress`).** Hoisted to `dcMainCancelPressIn` and pinned
   (`r1910-dualclass-cancel.test.js`, 4 tests): the 3→2→1 walk with one back per step, the step-1
   immediate close, and the rule-21 case — an injected back that never advances stops after two
   iterations and logs instead of spinning. Verified 957 → 958.
   **r1909 (`SkillPointsLeft` is published).** `setupSkillsWindow` now writes the dictionary
   copy at upstream's three sites (`:66`, `:296`, `:389`/`:409–411`); `GUICG6` reads it instead of
   its own three manual writes, and `DualClass`'s `:569` gate and `:604` redraw read it too. Pinned
   in `gui-chargen-skills.test.js` with a callback that writes nothing. Found-issues row
   `fixed r1909`. Verified 956 → 957.
   **r1908 (`SetupProfsWindow`'s two parameters — the r1907 finding, fixed).** `scroll` and
   `profTableOffset` now exist after `classid` and are honoured (`:73`, `:86–160`); the three
   callers branch as upstream (`DualClass.py:462–471` `IsBG2OrEE`, `LevelUp.py:247–250`
   `IsBG2() or IsAnyEE()`, bg2/GUICG9 defaults). `r1908-profs-offset.test.js` (4 tests) pins the
   offset math over real `Table` fixtures, the scrollbar gate, and the caller branches — including
   that `IsBG2OrEE` is `["bg2","bg2ee"]`, not "any EE". Verified 955 → 956.
   **r1907 (`DCOpenProfsWindow`).** The merged skills-press/open-profs handler is split back
   into upstream's two functions (`dcMainSkillsPressIn`, `dcOpenProfsWindowIn`) and pinned
   (`r1907-dualclass-profswindow.test.js`, 6 tests): button off + step 3 before the load, the
   `:461` re-read of `NewClassId`, the exact `SetupProfsWindow` arguments, Done 76 / Cancel 77
   wiring, the end-of-open redraw, and the missing-window path. **Found (open, next round):**
   `setupProfsWindow` lacks upstream's `scroll`/`profTableOffset` parameters and hardcodes
   offset 8, while the non-EE callers pass `False, 0` (`DualClass.py:469–471`, `LevelUp.py:250`).
   Verified 953 → 955.
   **r1906 (`DCMainClassPress`/`DCClassBackPress`).** The class window's build is pinned
   (`r1906-dualclass-classwindow.test.js`, 6 tests): the six `LOWER` labels with the injected
   `CanDualInto` verdict per button, click→index, Done 11973/Return + Back 15416/Escape, text
   area 10949, `DCClass` reset to -1 per open; Back closes and re-modals without resetting.
   No divergence; verified 951 → 953.
   **r1905 (`DCClassSelect`/`DCClassDonePress`).** Both hoisted (`dcClassSelectIn`,
   `dcClassDonePressIn`) and pinned (`r1905-dualclass-class.test.js`, 6 tests): the select/toggle
   law incl. the untouched text area on toggle-off, and Done's store-and-advance. One documented
   deviation (a logged refusal when no class is picked) moved ahead of the window mutations;
   found-issues row `documented deviation r1905`. Verified 949 → 951.
   **r1904 (`DCMainBackPress` — a port-only guard removed).** The step-3→2 branch used to
   disable the main Done button; upstream (`DualClass.py:261–287`) never does, so the line was a
   port-only guard (archive row 78 had it as a "fix"). Removed, hoisted to
   `dcMainBackPressIn(state, { removeSpells })` and pinned by `r1904-dualclass-back.test.js`
   (5 tests). Found-issues row `fixed r1904`. Verified 948 → 949.
   **r1903 (`DCProfsDonePress`'s spell limb).** `DualClass.py:511–534` hoisted to
   `dualClassSpellPicks` and pinned (`r1903-dualclass-spells.test.js`, 6 tests): the mage
   picker at level 1/diff 1/kit 0 plus the row-0 wizard count, and the priest limb's `break`
   — the first non-`"*"` of (cleric, druid) decides, so a non-castable cleric table hides the
   druid one, while a lone druid table resolves through `GetPriestSpellTable`. No divergence;
   verified 947 → 948.
   **r1902 (the dual-class sub-windows' Done gates).** `DCProfsRedraw`/`DCSkillsRedraw`
   (`DualClass.py:491–503`, `:598–608`) hoisted to `dcProfsRedrawWindow`/`dcSkillsRedrawWindow` and
   pinned (`r1902-dualclass-redraw.test.js`, 4 tests). The law is the asymmetry: proficiencies need
   an **exactly** zero budget (`== 0`, an over-spend stays locked), skills unlock at `<= 0` (an
   over-spend still lets the player out). No divergence; verified 945 → 947.
   **Progress r1855 (`getSpeakerColor`).** Read + pinned; one **P2** finding (**DM-1**): the too-dark
   workaround mutated the cached `Color` instead of a copy (`auto pal16 = GetPalette16(...)` copies the
   `ColorPal`, Interface.h:400), so one dark speaker permanently brightened that major colour for every
   later user. Fixed with a `new Color(...)` copy; 5 tests. Verified **719 → 720**. Remaining in item 8:
   the `LevelUp`/`DualClass` laws, the `CREImporter` write path, the `Map.js` debug rasters.

**§7.2 item 8 is CLOSED (r1960).** Its last line listed three slices; all three are now dispositioned:

1. **`LevelUp`/`DualClass` laws** — read and pinned across r1894–r1917 (`gui-levelup.test.js`,
   `gui-dualclass.test.js` and nineteen `r189x`/`r19xx` pin files, plus `r1641-levelup-hp`), with
   `levelUpChrome(svc)` (GUIScripts/LevelUp.js:180) carrying the game-family branches.
2. **`CREImporter` write path** — closed **by measurement** this round: BG2:EE's `Creature.bif` holds
   **3205 CRE entries and all 3205 are `CRE V1.0`** — re-measured 2026-12-14 by walking
   `chitin.key` type `0x03f1` through every BIFF (the whole install holds 4,735 CREs across 14
   BIFFs, also all `CRE V1.0`), which is exactly what
   `putActor`/`serializeCre` writes and what `ee-real-data.test.js` re-checks byte-for-byte. Versions
   V1.2 (PST) and V2.2 (IWD2) are written since EE-RES-1 and r2189; the writer refuses V9.0 and V0.0
   with a logged `UnsupportedFormatError` naming the version it cannot write (rule 12).
3. **`Map.js` debug rasters** — already confirmed present, not missing (r1894).

### 7.3 Exit criteria — **CLOSED r1960**

The unsupported-marker count is 0, or every remaining marker is a recorded host-seam exception.
Each module in §7.2 has a slice report and its rows are closed.

**Closed r1960.** `verify-status`: 966 mechanical ports — **unchecked 0**, reviewed 1, verified 965,
unsupported markers 0. Every §7.2 module either has its slice report or is explicitly dispositioned
above. Phases 0–6 are therefore complete for BG2:EE, and Phase 7 (§10) is unblocked. **Post-close
read, r2049 (`core/Interface.cpp`).** The census still carried 12 flags over 10 of the file's 166
rows, so the file was read even though its phases are closed. Nine rows are the port's **structure**
(law split into named, cited functions: `TimeStruct.readGameTimeTable`, the six `initAudio*` steps,
`RNG.roll`, `Inventory.sanitizeItem`, `loadGemRBFeatures`/`loadGemRBINIScalars`, and the `ReadItem`
fill overload); the always-present overload and forwarder rows are the documented instrument
artefacts. One real gap, **IF-1** in [`found-issues.md`](found-issues.md) — gemrb.ini's `[resources] WindowTitle` (the last unread key of `LoadGemRBINI`, `Interface.cpp:1545–1555`) fills
`config.GameName`, which only `VideoDriver->CreateDisplay` consumes, and the port never called its
own display seam in production because the host created the canvas. **Closed in r2053** in rule 13's
order: boot calls the display seam with `config.GameName`, the adapters route the title to
`SetWindowTitle`, and the read is live. The read also found the census's forwarding blind spot
(**LB-4**, fixed this round): a one-line shim's body was followed to the callee — right for depth —
but the cite naming the upstream function lives on the shim, so every faithful delegation read as
UNCITED; the shim's doc block now counts when it covers the row's span, and the engine-wide UNCITED
count went 9 → 7 with the 49 SHALLOW rows unchanged.

---

## 8. Phase 5 — the engine owns the GUI (seam-kind partials; ~10–15 rounds)

Rules 13 and 14 say windowing, layout, fonts, tooltips and cursors are **engine** logic. The 16
`kind: "seam"` GUI partials, 9 of them with `portPercent: null`, are therefore real port work and
not host work.

1. **Assess them — measured at r1772** (`npm run port:depth -- --all --seams`, reports in
   `grb-tmp/port-depth-seams/`). The census now selects `kind: "seam"` records whose ledger status
   still claims work (`partial`/`verified`/`ported`); `done` hub wiring and `not-started` records
   are skipped. Nineteen GUI `.cpp` records measured, 12.9–64.9 % depth — every one of them is
   engine-side behaviour, none is pure host wiring:

   | port file                              | depth  | fns | flagged | unresolved |
   | -------------------------------------- | ------ | --- | ------- | ---------- |
   | `core/GUI/TextSystem/Font.js`          | 64.9 % | 19  | 4       | 0          |
   | `core/GUI/MapControl.js`               | 60.9 % | 18  | 3       | 0          |
   | `core/GUI/WorldMapControl.js`          | 60.9 % | 13  | 7       | 0          |
   | `core/GUI/Button.js`                   | 57.5 % | 37  | 7       | 0          |
   | `core/GUI/WindowManager.js`            | 54.3 % | 30  | 5       | 1          |
   | `core/GUI/EventMgr.js`                 | 52.7 % | 26  | 13      | 0          |
   | `core/GUI/Window.js`                   | 51 %   | 47  | 12      | 1          |
   | `core/GUI/GUIScriptInterface.js`       | 48.9 % | 7   | 2       | 0          |
   | `core/GUI/ScrollBar.js`                | 46.8 % | 17  | 4       | 0          |
   | `core/GUI/TextArea.js`                 | 46.2 % | 48  | 17      | 2          |
   | `core/GUI/ScrollView.js`               | 46.1 % | 30  | 13      | 0          |
   | `core/GUI/Control.js`                  | 43.3 % | 31  | 17      | 0          |
   | `core/GUI/Slider.js`                   | 42.8 % | 10  | 4       | 0          |
   | `core/GUI/View.js`                     | 41.7 % | 79  | 35      | 1          |
   | `core/GUI/Progressbar.js`              | 39.6 % | 7   | 4       | 0          |
   | `core/GUI/Console.js`                  | 39 %   | 10  | 7       | 0          |
   | `core/GUI/TextSystem/TextContainer.js` | 35.3 % | 58  | 37      | 1          |
   | `core/GUI/GUIFactory.js`               | 26.9 % | 1   | 0       | 0          |
   | `core/GUI/GUIAnimation.js`             | 12.9 % | 10  | 6       | 1          |

   Seam depth stays **informational** (not written to the ledger): these records pin behaviour at
   the host boundary, so a thin body may be a delegation. The `unresolved` column is now **0 on
   every row** (r1930): all seven rows were folds — `ScreenPosFromEvent`, the Window dispatch pair,
   `View::DragOp::DragOp`, `SpanSelector::KeyEvent` and the two `EraseContent` overloads — registered
   in `FOLDED` and listed in [`audit-gui-seams-2026-12-07.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gui-seams-2026-12-07.md) §6.
   `port-depth --check` therefore measures seam records too and fails on a seam gap, while seam depth
   itself stays report-only. Two reading rules from the audit:
   - **Delegation rows are false SHALLOW.** `TextContainer.appendText` (1 line) forwards to
     `appendTextStyled` (the real 20-line body); the census pairs it against `AppendText` at
     `TextContainer.cpp:654` and flags it.
   - **Sibling-class name collisions mis-pair a row.** `Content::LayoutForPointInRegion`
     (`TextContainer.cpp:19–22`, 4 lines) and `ContentContainer::LayoutForPointInRegion`
     (`:81–223`, 111 lines) share one JS file; the census resolved the JS _Content_ body against
     the _ContentContainer_ upstream body and reported "111 upstream LOC / 1 JS LOC". Recorded as
     finding `D-1` in [`found-issues.md`](found-issues.md); until the resolver is class-aware,
     treat a GUI SHALLOW row as a question, not a verdict.
   - Real signal that survives both caveats: `GUIAnimation` (12.9 %), `GUIFactory` (26.9 %) and
     `TextContainer`'s layout family are genuinely thin, and `TextArea`/`View`/`Window` carry
     1–2 unresolved upstream rows each.

   The `.h` half of each pair is measured with `--headers`; `Control.h`, `TextArea.h` and
   `Font.h` were the §8 item-2 note targets and are verified at item 2 below. The three
   files this rule left as "real signal" were measured at r1925 and are **larger** than
   their upstream `.cpp` (`GUIAnimation.js` 212 vs 84, `GUIFactory.js` 70 vs 25,
   `TextContainer.js` 1109 vs 1010), i.e. the same resolution artefact as `D-1`, not thin
   ports — see [`audit-gui-seams-2026-12-07.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gui-seams-2026-12-07.md).

2. **Known gaps from the notes — verified and CLOSED at r1925.** Each name was checked
   against the oracle and the port ([`audit-gui-seams-2026-12-07.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gui-seams-2026-12-07.md)):
   `TextArea.h`'s `SetFont`/`ClearText`/`MarkDialogStart`/`TextHeight` and the
   `SelectOption` pair are faithfully ported; **`InsertText` is commented out upstream**
   (`TextArea.h:144`) and **`SetSelectable` has a declaration but no definition or caller**
   (`:160`) — both are dead declarations, nothing to port. `GetScriptGroupFromObject` and
   `GUIFactory::DestroyWindow` **do not exist anywhere in the oracle** (the only
   `DestroyWindow` is `SDL_DestroyWindow`, `SDL20Video.cpp:85`). `ScriptingClass()` is an
   already-documented Python-proxy deviation. `EventMgr`'s view-side controller
   consumption (`View.h:150–152`, `View.cpp:793–801`, the `EventMgr.cpp:76–148` mappings)
   and `Control.h:157`'s `QueryText` default are ported, and the `Font.h` declarations are
   all present with the atlas drawing through the video seam.
3. **Retire stand-ins** in rule 13's order (port → make visible → delete) — **verified done at
   r1925**. No host code assigns a `title` to an engine-drawn control: the remaining
   `.title` writes in `apps/game` are host chrome only (`page-chrome.js` status line, `main.js:1490`
   save, `:2186` imported copy, `:338` shader options, `log-console.js:224`). The cursor is
   engine-drawn (`main.js:1794–1799`; the host only hides the native pointer,
   `style.css` `#view`). Re-check this whenever `apps/game` gains a control.
4. **Exit criteria:** every GUI file meets §2.1; `apps/game` draws CHU windows, tooltips and
   the cursor only through the video seam; and **no `title=` or other host hint sits on a
   control the engine draws** (the r1925 formulation — the earlier literal `grep -r
"title=" apps/game` could never pass, because the host titles its own chrome).
   **GUI flag tail read r1943** ([report](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gui-shallow-2026-12-07.md)): all 19 remaining
   SHALLOW/OVERLOAD/STUB rows have a verdict; one real defect — `ScrollBar::AxisPosFromValue`
   returned a number instead of a Point and `ScrollDelta` read Control `flags` where upstream
   reads `State` (GUI-14, fixed and pinned, including a horizontal-bar axis test). §8 item 4's
   per-file pass is therefore **complete**: 0 UNCITED, every flag read.
   **GUI UNCITED closed at r1942**: the last eight rows (`Button`, `Console`, `Progressbar`,
   `ScrollBar`, `Slider`, `Font`) were six constructor cites, one drifted span and one real fix —
   `Slider::OnMouseUp` repaints only when the knob leaves another state, where the port had
   called the always-dirtying `onMouseCancel()` (GUI-13, pinned in `gui-controls.test.js`).
   **GUI seam UNCITED: 128 → 0.**
   **Window.cpp read clean r1941**: 0 UNCITED, 2 documented SHALLOW; `PerformAction`/`SupportsAction`
   and `DispatchMouseUp` are registered folds (the first two had been mis-relocated onto
   `Control.js` by name), and `SetFocused` now cites both of its spans. GUI UNCITED 12 → 8.
   **GUIAnimation.cpp read clean r1940**: 0 flagged rows; fourteen drifted spans corrected, and the
   round's lesson is that a cite _wider_ than its body is invisible to every mechanical check — the
   census only asks whether a cite contains the span, never whether it is tight. GUI UNCITED
   16 → 12.
   **WindowManager.cpp read clean r1939**: 0 flagged rows; the stack direction (`windows[0]` is
   the topmost, `MakeWindow` push_back's) and the four bookkeeping laws are pinned by
   `r1939-windowmanager-core.test.js`, and `ModalWindow`'s empty-list guard is marked as a port
   addition. GUI UNCITED 21 → 16.
   **TextArea.cpp read clean r1938**: 0 UNCITED; the option-index law (`TextArea.cpp:160–169`,
   `subViews` back-to-front because of `AddSubviewInFrontOfView`) is now asserted in
   `gui-spanselector.test.js`, and six drifted/grouped doc blocks were split per body. GUI
   UNCITED 26 → 21.
   **ScrollView.cpp read clean r1937**: 0 flagged rows left; its `ResizeToSubviews` quirk (the
   content takes the hull's _width/height_, so a lone far subview grows nothing) is pinned by
   `r1937-scrollview-content.test.js`, and three drifted doc spans plus a dead doc block were
   fixed. GUI UNCITED 32 → 26.
   **TextContainer.cpp read clean r1936**: its fifteen UNCITED bodies were read against the oracle
   and every one is faithful (the read is in [`found-issues.md`](found-issues.md)); the citations were
   the defect — seven pointed at the pre-r1932 revision and four lived only in a class comment, which
   the census cannot credit to a body. Each body now carries its own full `TextContainer.cpp:NNNN`
   cite. GUI UNCITED 47 → 32.
   **View.cpp read r1935**: 24 UNCITED → 0, and one real gap fixed — `ResizeSubviews` was missing
   upstream's trailing `MarkDirty()` (`View.cpp:601`), which is the only repaint request on the
   direct-frame path `ContentContainer::SizeChanged` takes. The autoresize flag law (a single side
   only moves; both sides stretch) is pinned by `r1935-view-resize.test.js` (finding GUI-6). GUI
   UNCITED 71 → 47.
   **EventMgr.cpp read clean r1934**: its eleven UNCITED factory/monitor rows are faithful (the
   read is in [`found-issues.md`](found-issues.md)), and the event-union convention is now
   documented in `EventMgr.js`; two drifted inline cites fixed. GUI UNCITED 82 → 71.
   **Control.cpp read clean r1933**: its ten UNCITED rows were eight false alarms — the port cites
   related pairs with one joint doc block, and the census attributed a doc block only to the
   definition it precedes (`sharedDocsFor`, finding LB-3). The instrument fix cuts the GUI seam
   set's UNCITED rows 128 → 82, and `Control.cpp` is the first GUI file with zero flagged rows.
   **Cite drift swept r1932** ([report](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gui-cites-2026-12-07.md)): the GUI ports cite an
   older upstream revision, so 41 doc-block spans were provably shifted and are fixed
   (`TextContainer.js` 21 worst; `--strict-names` 1018 → 994); the rest are settled per body
   while re-reading (finding GUI-5).
   **Per-file reads: started r1931.** `core/GUI/View.cpp`'s six flagged rows were read
   ([§7](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-gui-seams-2026-12-07.md)): two real gaps fixed (`IsDisabledCursor`'s missing
   `DebugMode::VIEWS` arm, `RemoveSubview`'s `superView` guard), four artefacts pinned by
   `r1931-view-gui-rows.test.js`.
   **TextContainer.cpp read r2044**: its five census flags (`ImageSpan::DrawContentsInRegions`,
   both `RemoveContent` overloads, `DeleteContentsInRect`, `AppendText`, `DrawContents`) are all
   faithful bodies — four are overload-pair or "the JS does more" artefacts, and
   `DeleteContentsInRect`'s SHALLOW score is the adding-a-guard case — pinned by
   `r2044-textcontainer-gui-rows.test.js` (12). The read also settled **26 drifted cite ranges**
   (GUI-5): the port had been written against an older revision of the file, so spans like
   `RemoveContent`'s `378–382` are now `396–399` and `DrawContents`'s `702–729` is now `734–760`;
   `--cite-outside` for the file went 7 → **0**. One wrong doc claim fell out of it (**GUI-7**,
   `found-issues.md`): the `LayoutInFrameAtPoint` guard said "upstream asserts a font", which
   upstream never does.
   **TextArea.cpp read r2045**: its single census flag (`SpanSelector::OnMouseUp`, `:187–202`,
   SHALLOW) is a false alarm with a real edge — upstream derives the option index by walking
   `subViews.rbegin()` (`:193–197`) while `TextAtIndex` walks the same reverse iterator
   (`:160–169`), so the two cancel and a click still selects the span it landed on; the port indexes
   `spans` forward everywhere, which is the same behaviour and a simpler invariant. Pinned by
   `r2045-textarea-gui-rows.test.js` (13), including "the last span selects the last span" so a
   later one-sided reversal cannot slip in. The file's 17 drifted cite ranges were re-derived from
   the oracle the same way (`UpdateState` `539–570` → `541–570`, `AppendText` `446–515` → `446–510`,
   `SetSelectOptions` `687–714` → `680–715`, …) plus two inline ones; `--cite-outside` keeps listing
   five, all of them class-level doc blocks that legitimately cite a function outside the row the
   census attributed them to (`102–115` = KeyEvent+OnKeyPress, `245–265` = DrawSelf+SetSpeakerPicture,
   `:326` a line inside `UpdateScrollview`).
   **Window.cpp read r2046**: both census flags are documented folds, not gaps. `TrySetFocus`
   (`:293–314`) is the port's `setFocused` + `#changeFocus`, whose three guards are upstream's three
   exits (same target, cannot lock, cannot unlock); `RegisterHotKeyCallback` (`:629–644`) scores
   SHALLOW because upstream's find-then-erase before `HotKeys[key] = cb` is redundant against a
   `std::map` — the port's `set` is the same law, and the `key < ' '` refusal is pinned. Pinned by
   `r2046-window-gui-rows.test.js` (9). The read also re-derived **15 drifted cite ranges**
   (`Close` `27–46` → `31–52`, `DidDraw` `191–213` → `181–210`, `DispatchEvent` `489–611` →
   `485–616`, `UseScaleBuffer` `718–736` → `718–735`, …), turning the file's doc-block mismatches
   from 15 to 0; `--cite-outside` still lists 16 cross-function cites inside `DispatchEvent`'s and
   `onMouseLeave`'s doc blocks (the same documented instrument limit). `ScrollView.cpp` and
   `Control.cpp` census clean, so the seam set's remaining work is the cite sweeps of the files not
   yet read plus the tooltip/cursor stand-in retirements. The autoresize flag law this paragraph used to
   list as remaining is pinned (`r1935-view-resize.test.js`, finding GUI-6, archived).
   **View.cpp's frame law corrected r2048** (**VIEW-1**, `found-issues.md`): r1931/r1935 had accepted the
   port's one-method `setFrame` fold as faithful, but upstream runs `SetFrame` as two steps with their own
   early returns (`View.cpp:604–632`) — the fold never called `OriginChanged` (`:618`, a virtual with no
   overrides anywhere) and marked an **unchanged** view dirty, where upstream returns at `:612`/`:623`
   before touching `dirty`. The three methods now mirror the two steps, the raw-size comparison (`:623`,
   which is why a permanently-negative request re-fires `SizeChanged` upstream) is preserved, and the whole
   law is pinned by `r2048-view-setframe.test.js` (9). The census's STUB flag on `SetFrameSize` went with
   the fix (43.0 → 44.2 %); the file's remaining four flags are the read artefacts above, and its six
   `--cite-outside` hits are paired doc blocks naming two upstream functions (the r2044 limit).

---

## 9. Phase 6 — platform drivers and P3 queue items (~6–10 rounds; some are profiling-gated)

### 9.1 SDL driver surface (rule 23; spec in [`mechanics/runtime/sdl-compatibility.md`](mechanics/runtime/sdl-compatibility.md)) — **CLOSED r1926**

Verified item by item ([`audit-sdl-driver-2026-12-07.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-sdl-driver-2026-12-07.md)):

- `SDL20Video.cpp`: `ProcessControllerEvent` (`:780–860` → `SDL20Video.js:792`, pinned by
  `r1337`), the touch/gesture branches and `GetTouchFingers` (`:758–776,862–930` →
  `:868+`, pinned by `r1338`), gamepad init (`:100–107` → `:314`) and the KMSDRM
  soft-fullscreen probe (`:150–166` → `:353`) are all ported.
- The GL branch is deliberately absent: the default build passes `OPENGL_BACKEND=None`
  (`CMakeLists.txt:53`), so `GLSLProgram.cpp` never compiles; likewise `SDL12Video.cpp`
  belongs to the non-SDL2 backend. Five headers have no `.cpp` at all (`OpenGLEnv.h`,
  `SDL12GamepadMappings.h`, `SDLPixelIterator.h`, `SDLSpriteRendererRLE.h`,
  `SDLSurfaceDrawing.h`), so their metadata-only records are the whole port.
- `SDLVideo.cpp`'s `ProcessAxisMotion` (`:273–341` → `SDLVideo.js:251–326`) was ported but
  **unpinned**; `r1926-sdl-axis-motion.test.js` now covers the cursor law, the screen clamp,
  the four scroll-key transitions and the dead-zone asymmetry that dispatches a zero-delta
  motion event for a resting stick (`SDLVideo.cpp:281–282` + `GamepadControl.cpp:36–43`).

Each capability still needs proxy code in `@grb/sdl`, a web adapter in
`@grb/platform-web/sdl-*` and a headless test; a capability the host truly lacks fails as
`SDL_Unsupported`, with a log line.

### 9.2 Pending-queue P3 items (`port-manifest.json → pending`) — **verified r1927**

| Item                                       | Status / plan                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Area script pass dependencies              | **Verified r1927**: `Actor::CheckOnDeath`/`DestroySelf` (`Actor.cpp:5783–5920`) are ported (`Actor.js:5682`, `:6186`) and pinned by `r1553-actor-checkondeath.test.js`; `Map::UpdateScripts` (`Map.cpp:424–646`) is `Map.js:865` and drives `checkOnDeath` at `:929`. INI spawns stay PST/IWD-only (§10/§11).                                                                                                                                                                          |
| PathFinderScheduler worker-thread loop     | Port only if profiling shows a frame-time problem (unchanged). If it does, use a Worker in `@grb/platform-*` behind the existing scheduler seam and record it in `decisions.md`.                                                                                                                                                                                                                                                                                                       |
| VVC rotated/sequenced subset (P0 residual) | **Verified r1927**: no upstream construct carries that name. The VEF/VVC phase machine — `P_ONSET`/`P_HOLD`/`P_RELEASE`, `SetPhase` (`ScriptedAnimation.cpp:314–326`), `UpdatePhase` (`:435–516`) — is ported in `ScriptedAnimation.js:53,301,506`.                                                                                                                                                                                                                                    |
| Remaining preservation parsers             | **Re-measured this wave**: of the parsers this row used to list, INI, MVE, WBM, OGG, PVRZ, TTF, MUS and WAV are ported (`INIImporter`, `MVEPlayer`, `MoviePlayer`, `OGGReader`, `PVRZImporter`, `TTFImporter`, `MUSImporter`, `WAVReader`); only **BIO, SRC and CHR** are still unported, each to land with its first consumer. Movies and sound are ported (AGENTS.md's selection rule), so nothing here stays deferred on their account; ACM renaming waits for the audio milestone. |

**LB-1 (r1928)** — the generated report now carries a **Method presence (measured)**
table beside the hand `portPercent` (`scripts/port-methods.mjs` exports `censusMethods()`;
`port-status.mjs` renders it): 1259/1259 upstream methods present, 0 missing across the 20
class-based partial files, against hand values of 68–99 %. The census counts _names_, so it
proves nothing is absent — the hand percentages stay the fidelity assessment until each file
is re-read against its notes.

**LB-1 file 2 (r1946):** `core/Scriptable/Highlightable.cpp` 87 → 99 after all twelve bodies
were re-read (one rule-12 fix: the autopause seam's absence is logged now, GUI-16), with
`r1946-highlightable-traps.test.js` pinning `SetTrapDetected` and `VisibleTrap`. 2/20 files
re-baselined.

**LB-1 file 19 (r1959, COMPLETE):** `core/Scriptable/Actor.cpp` 95 → 99 — 376 rows, 15 folds, 91.1 % of its
ceiling. Its five flags are AC-1 (the ctor's dead `currentGameType` gate) and four of the **pairing**
class (**MS-3**): a body split into a thin entry plus a named helper reads SHALLOW because the census
pairs one JS definition per row. Fixed on the way: the two `0x4000` armour/shield literals are
`IE_INV_ITEM.MAGICAL` now (AC-2). **LB-1 is complete — 20/20 files at the schema ceiling of 99.**

**LB-1 files 15–18 (r1958):** a batch re-baseline of `core/EffectQueue.cpp` (95 → 99, 102 rows, 96.6 % of
its ceiling), `core/Scriptable/Scriptable.cpp` (97 → 99, 65 rows, 97.8 %), `core/GUI/GameControl.cpp`
(98 → 99, 96 rows, 98.9 %) and `core/Scriptable/Movable.cpp` (95 → 99, 30 rows, 97.5 %) — all four at
**0 flags / 0 unresolved** after their Phase-1 audits. `Movable`'s last flag was documentation (the
`SetOrientation` overload merge, now cited at both bodies). 18/20 files re-baselined; only `Actor.cpp`
remains.

**LB-1 files 13–14 (r1956–r1957):** `core/Spellbook.cpp` 92 → 99 (59 rows, 98.2 % of its ceiling) and
`core/Projectile.cpp` 94 → 99 (71 rows, **99.2 %** of its ceiling, 11 missing points total — the closest
to complete in the census). One flag each, both read and both benign (a lazy-generate + mask count; a
documented `SetTarget` overload merge). 14/20 files re-baselined.

**LB-1 file 12 (r1955):** `core/GameScript.cpp` 91 → 99. Its 18.2 % depth — the lowest in the census,
and the row §4 singled out — is structural, not missing work: **14 of 36 rows are documented folds**
carrying 43 % of the file's upstream LOC into `ScriptTables.js`/`GameScript.js`, and the missing depth
is 11 points in total. **MS-2** records the bias (a folded row feeds the denominator, never the
numerator) beside MS-1. 12/20 files re-baselined.

**LB-1 file 11 (r1954):** `core/Map.cpp` 90 → 99 (156 rows). Four flags were artifacts; the fifth was
the instrument's — **FD-1**: `UpdateScripts` asks a named helper (`#isThirdEdition`) that names
`RULES_3ED`, and the census only read the caller. It now follows one level of helpers, bounded, with a
test. Chasing the two other FEATURE-DROPs repo-wide found **AC-1**: `CFGCache.currentGameType` is a
declared-but-never-used gate (the port re-derives the actor tables per boot instead) — the comment now
says so. 11/20 files re-baselined.

**LB-1 file 10 (r1953):** `core/PathFinder.cpp` 85 → 99 — 0 flags, no doc work needed, so the round
spent itself on the claim r1782 left untested: `FindPath` (43.7 of the file's 57.7 missing depth
points) read statement by statement. No defect; the A* timeout bound (25 iterations / 15 000 ms,
`:429–442`), the float32 heuristic and the deliberate `hypotf`-vs-`sqrtf` split were verified and the
last is now written at the body. `HEURISTIC_WEIGHT` and `STEP_RADIUS` are named constants. 10/20 files
re-baselined.

**LB-1 file 9 (r1952):** `core/Game.cpp` 81 → 99 (108 rows, 1641 body LOC, 0 unresolved). All six flags
are the r1819 audit's artifacts, re-read; the round's finding is about the instrument instead — **MS-1**:
an upstream `for`+`if` scan costs two branch points while its faithful `arr.find(cb)` spelling scores
zero, and five such rows carry 30 of this file's 117 missing depth points. The bias is now in
`port-depth.mjs`'s header and in §3.1. 9/20 files re-baselined.

**LB-1 file 8 (r1951):** `core/Scriptable/Door.cpp` 80 → 99 and the first file at **0 flags / 100.0 %
of its ceiling** (54.2 % of 54.2 %). Two flags were documentation (a missing ctor cite; an honest
`StatePolygon` overload merge), one was **DR-1** — `BlockedOpen`'s `?.` on `getActorsInRect` silently
found no actors to flag for a jump, so a closing door would crush them with no trace. 8/20 files
re-baselined.

**LB-1 files 6–7 (r1950):** the TTFImporter pair (`TTFFont.cpp`, `TTFFontManager.cpp`) 75 → 99. No
new finding; the round settled what the two lowest depths in the census actually measure — the
FreeType boundary, not missing behaviour — and that is now written into both ledger notes. 7/20 files
re-baselined.

**LB-1 file 5 (r1949):** `core/GameData.cpp` 70 → 99, from `audit-gamedata-2026-12-06.md` plus a
fresh read of the two flags it leaves (the documented `loadEffect` and `getSpecialSpells` folds) and
of `SaveStore`, which produced **GD-1** — a host without the `forgetStore` seam kept serving the
pre-save parsed store, silently. 5/20 files re-baselined.

**LB-1 file 4 (r1948):** `core/Inventory.cpp` 68 → 99. This is the file LB-1 named as its clearest
case, and it needed no new read: `audit-inventory-2026-12-06.md` had already covered all rows
(0 unresolved, 4 artifacts), and today's four census flags are those same four. 4/20 files
re-baselined.

**LB-1 file 3 (r1947):** `core/Scriptable/InfoPoint.cpp` 90 → 99 after all twelve bodies were
re-read (two shape fixes: the magic `targetMode === 5` is now `TargetMode.Pick`, and
`TriggerTrap` follows upstream's literal `if/else if/return false` tail — IP-1/IP-2), plus a
direct `triggerTrap` pin in `info-point.test.js`. The depth census for the file is now
**0 flagged** (was 1 SHALLOW), depth 51.2 → 52.9 % (98 % of the file's 54.0 % ceiling). 3/20
files re-baselined.

**LB-4 fixed (r1945):** the method census's twenty files now opt in explicitly
(`methodsCensus: true`, a durable ledger field), so `core/Scriptable/Container.cpp` could move
to **`ported` / 100 %** without leaving the measured population — the report's method table
stays at 20 files / 1259 methods / 0 missing, pinned by `scripts/port-methods.test.js`. Remaining
LB-1 work: the other nineteen files' per-file re-read (Container's is the model).

**LB-1 progress (r1944):** the first file is re-baselined — `core/Scriptable/Container.cpp`
82 → 99 after all thirteen bodies were re-read against the oracle (two doc defects fixed
on the way). 100 is unreachable while the record is `partial`: the schema forbids it and the
method/verify censuses only select `partial` files, so the remaining work is **LB-4** (teach
the censuses to keep finished files measured), then the other nineteen files.

**Carried forward as LB-1** ([`found-issues.md`](found-issues.md)): the ledger's hand
`portPercent` lags the evidence in its own notes — the method census is 1259/1259 present,
0 missing, against 68–99 % hand values. The next ledger work is a per-file re-baseline from
the notes + named tests ([`audit-ledger-baseline-2026-12-07.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-ledger-baseline-2026-12-07.md)).

## 10. Phase 7 — IWD2:EE milestone (starts after BG2:EE exits Phases 0–5)

**Deferred (owner directive, 2026-12-23):** no round is spent here until BG2:EE is complete
(AGENTS.md, "BG2:EE only, until it is right").

1. **Engine tables — DONE r1961.** `unhardcoded/iwd2` (474 files, 546 KB of source) is vendored as
   `data/unhardcoded/iwd2.js` and `UNHARDCODED_BY_TYPE` carries the `iwd2` key, so a mount receives it
   plus `shared` (`Interface.cpp:393–402`). The same round vendored `override/iwd2`'s three 3ED tables
   (`efftext`, `skillrac`, `drmtxt2`) and allowlisted its 781 KB `41parena.bcs` out — decision and
   reversal noted in `decisions.md` (r1961); `unhardcoded.test.js` pins both halves, so the 474-file
   count, the tables' presence and the script's absence cannot drift. **The set is also the one the boot
   reads since r2054** (`loadGemRBINI`'s per-game-type lookup, `r2054-gemrb-ini-per-gametype.test.js`), so
   IWD2's own `[resources]` — `3EdRules`, `MinWidth`, `WindowTitle`, the step time — reach an IWD2 boot
   instead of BG2's (GFF-1). This closes the `W16-S4-02` deferral for IWD2. **Next: item 2**, the ARE/CRE feature branches (`IWD2_SCRIPTNAME`,
   `FORCE_AREA_SCRIPT`, the IWD2 CRE version, `RULES_3ED`), which need only synthetic fixtures.
2. **ARE/CRE feature branches.** — **ARE half DONE r1962**, CRE half open.
   Ported and pinned on synthetic fixtures (`r1962-iwd2-are-branches.test.js`, 8 cases, each with its
   BG2:EE counterpart showing the branch is not taken): the InfoPoint `IWD2_SCRIPTNAME` layout (two
   scalars + a 26-byte skip, `AREImporter.cpp:592–600`, writer `:2150–2153`), `FORCE_AREA_SCRIPT`
   (`:1499–1505`), the `IWD2_SCRIPTNAME` name override (`:1131–1136`) and the `RULES_3ED` actor block
   (`:1137–1161` — MC flags, `EA_EVILCUTOFF`, the difficulty margin, the ar6104 `Troll_11` hack). The
   `RULES_3ED` pin found and fixed `SC-1` (`found-issues.md`): a nameless CRE carried `undefined` as its
   script name. The IWD2 CRE version `V2_2` followed (done, r2188/r2189). **Split r1963** into three sub-items, because
   the design work showed the layout cannot be ported blind:
   - **2a — the layout spec (DONE r1963).** [`mechanics/resources/cre-v2-2.md`](mechanics/resources/cre-v2-2.md) carries the whole
     record: the dispatch table (`CREImporter.cpp:461,479–489,874–906`), the fixed part byte by byte
     (60 → 944) with GemRB's read order _and_ NearInfinity's offset table side by side
     (`CreResource.java:1200–1420`), the 63-dword spell-page table and the section sizes, and the
     BG-only branches V2.2 must not inherit (rule 15). The same round derived `Actor.creVersion` from
     the stored signature (`creVersionFromSignature`, pinned by
     `r1963-cre-version-signature.test.js`) so a future V2.2 body can never be written back with the
     BG2 layout.
   - **2b — the reader (DONE r2188, 2026-12-19; layout settled 2026-12-13).** `parseCre` decodes
     `CRE V2.2` through `parseIwd2Body` and `importCreature` applies it, as the spec's §6 describes
     (`r2188-cre-v2-2-reader.test.js`). The two-byte
     disagreement this item used to wait on is closed: the spec's §4 sums GemRB's own reads
     (`CREImporter.cpp:1599–1602`, `core/Scriptable/Actor.h:351–352`) and lands EA at **892**, the
     global/local ids at 904/906 and the scripting name at 908, matching NearInfinity — so no IWD2
     sample is needed to fix the layout. **An IWD2:EE install is still what item 3's live checks and
     item 6's exit criteria need.**
   - **2c — the writer (DONE r2189).** `PutActorIWD2`/`PutHeader` V2.2 and the `CHR V2.2` header (the
     spec's §7, `r2189-cre-v2-2-writer.test.js`).

3. **IWDOpcodes depth** (1,687 LOC left) — **coverage verified complete r1963b; depth only.**
   Measured line-aware against `IWDOpcodes.cpp:162–311`: 113 registered = 113 active upstream rows (the
   114th, `PreventAISlowDown`, is commented out upstream), no duplicates, and **all 370 names in IWD2's
   `effects.ids` resolve** across the FX/IWD/PST tables the boot installs. `IWD-1` in
   [`found-issues.md`](found-issues.md) records the wrong first measurement (a single-line regex) and how
   it was disproven. Two notes: the `OV_BOUNCE`/`OV_BOUNCE2` "TODO arms" (`IWDOpcodes.js:1792–1793`) are
   _upstream's own_ comments and already faithful, so they are not work; and ordering is by **body
   depth** (the `port-depth` census), not by absent names.
   **Cite debt settled (r2047):** the census read `SHALLOW=1 UNCITED=63`; all 63 were documentation, not
   behaviour — 55 doc blocks carried a span from an older oracle revision and the 8 IWD2 skill modifiers
   shared a `skillHandler` factory citing `:1149–1247` where the real handlers are `:1943–2006`. Spans were
   re-derived from the census `name → span` map (83 rewrites, 15 new per-handler doc lines, the eight skill
   handlers written out 1:1), so the plugin now reads `SHALLOW=1 UNCITED=0` with **two** honest
   `--cite-outside` hits, both citing file-scope statics declared above their handler (`:2903` FATIGUE,
   `:1460–1464` effsof resrefs). The one SHALLOW row (`ChillTouchPanic`, `:496–515`) is a compression that
   carries more branch points than upstream (4 vs 3) and trips only the LOC ratio — a false flag, recorded
   in [found-issues](found-issues.md) IWD-2/IWD-3. Nothing was left to port in this item: the remaining
   `50.8 %` depth is the IWD2-specific bodies themselves reading shorter than C++, not missing branches.
4. **3ED rules — DONE, measured r1965.** Every item of this list is already in the port:
   `gs.feats` (`GUIScript.js:3797` `CheckFeatCondition` plus the `Feats` callback binding in
   `boot.js:6017`), `SetLevelBAB` and `GetIWD2BoonBonus` (`Actor.js:729,740`), the IWD2 skill stats,
   and the `Actor.cpp` `third` branches. The measurement, so the claim is checkable: `Actor.cpp`
   carries a `third` branch in **53 functions**; a script mapped each to the port's method of the same
   name and looked for a `third` test within its body — 51 matched directly, and the two that did not
   (`pcf_level_*`'s 3ED callbacks and the `IE_SUBRACE` clause of the creator comparison) were read by
   hand and are ported (`Actor.js:382,3644`). No gap was found, so this item is closed rather than
   re-ported.
5. **GUIScripts:** port `GUIScripts/iwd2/*` window by window — **42 authored files, 0 ported before
   r1965**. The seam they need is now in place instead of being improvised per file: GemRB puts the
   generic `GUIScripts/` dir on `sys.path` and inserts the game's own dir _before_ it, aliasing
   `how`→`iwd` and `bg2ee`/`bgee`→`bg2` (`GUIScript.cpp:13231–13237`); the port mirrors that as
   `GUI_SCRIPT_GAME_DIR` + `GAME_SCRIPT_MODULES` + `resolveGuiScriptModule` in `boot.js`, with the
   engine's own dispatch (`runGUIScript`, the keymap probe, `guiScriptEngine.loadScript/runFunction`)
   passing the mount's `gameType`. `iwd2/QuitGame` is the first window on it (12 lines upstream: a
   hand-off to the shared death window, where bg2's same-named script quits and picks DemoEnd/Start);
   `iwd2/Game` is the second (r1966: protagonist mode 2 where bg2 passes 1, `SetSaveDir` before the
   pane, `GameExpansion` straight to 3). `SetSaveDir` is shared code and landed with it
   (`GUICommon.py:723–729`). `iwd2/Songs` is the third (r1967: the MUSIC song-list window — a
   `GUIMOVIE` text area fed straight from the table, `Play` → `LoadMusicPL` of the row's column 0,
   `Credits` → `PlayMovie("CREDITS")`). `iwd2/Start` is the fourth and the one that matters most
   (r1969): IWD2 has no campaign chooser, so `Start.py` (195 lines) _is_ the main menu — the intro
   movies once, the IWD2 default action bar before a game starts, the night artwork from 18:00 to
   06:00, the quicksave scan, and New Game → `SPParty` (not bg2's SoA/ToB choice). `iwd2/SPParty` is
   the fifth (r1970): six radio rows over `party.ini`'s `Party N` tags, a `Descr1–8` description pane,
   and Done → `SPParty2` (or `SPPartyFormation` for the first, pre-made entry) after
   `LoadGame(None, 22)`. `iwd2/Options` is the sixth (r1971): GUIOPT 13 with the keyboard-mappings
   button, the only page that disables the `STARTWIN` alias while it is up, plus the two GUIOPT
   openers it needed (`openMovieWindow` — upstream duplicates GUIMOVIE there, the port keeps one
   canonical home — and `openHotkeyOptionsWindow`, which upstream itself leaves as a printed TODO).
   `iwd2/SPParty2` is the seventh (r1972), which needed the first slice of the **IWD2 level-up core**:
   `IDLUCommon.LearnFeatInnates` and the four helpers under it (`SetSpell`, `MakeSpellCount`,
   `LearnExtraFeats`, `SetSpellFocus`), plus the shared `GUICommon.GetAbilityBonus` they call.
   `iwd2/LoadScreen` is the eighth (r1973) — the load screen the party flow exits through, ported as
   its own overlay because three laws differ from the shared bg2 file: `SetLoadScreen` fills the
   picture from `areaload`, the skull is `GTRBPSK2`, and the hint is appended into `MsgSys` before the
   window pauses the game. `iwd2/Name` is the ninth (r1974) — the chargen name page and the only one in
   that family with no `CharOverview` dependency. **9 of 42 ported.**
   **`iwd2/CharOverview` landed in r1975** — the shared chargen frame (steps, persistent buttons,
   description, geometry, navigation), which unblocks the fifteen windows that import it. Its Bio
   button's handler lives in `CharGen9` and is a named gap until that window lands. What remains for
   item 5: **`iwd2/GUIREC.py`** (1495 lines — blocks `SPPartyFormation` and the record panes),
   `CharGen9`, the chargen step windows themselves (now unblocked), and the message/journal/inventory
   overlays. **r1976 closed the rest of IDLUCommon's chargen half** (`LEVELS`, `AddResistances`,
   `GetRace`, `SetupSavingThrows`) — the four things `CharGen9.NextPress` calls — and **r1977 ported that
   page itself** (`iwd2/CharGen9.js`: the full finalisation sequence plus the GUICG 51 bio editor), so the
   chargen family now ends where upstream ends: `SPPartyFormation`. **r1978 added the eight step pages
   between them** (`CharGen.py` … `CharGen8.py`), so the whole iwd2 chargen flow now exists end to end.
   **r1979 started `GUIREC`** (1495 lines, in slices): slice 1 is the window-free core — `Exportable`,
   `GetECL`, `GetNextLevelExp`, the `GetBonusSpells` matrix, `HasClassFeatures`, `GetFavoredClass`,
   `DisplayFavouredEnemy`/`DisplaySavingThrows` and the `[p]` text builders; **slice 2** (r1980) is
   `InitRecordsWindow` (the window's furniture, against the upstream-named `Control_*`/`View_*` bindings)
   and `DisplayMisc`; **slice 3** (r1981) is `UpdateRecordsWindow` + `DisplayCommon` — the frame (name,
   portrait, AC/HP, level-up gate, the six scores and bonuses, the shared text area, the page dispatch).
   **slice 4** (r1982) is `DisplayGeneral` (267–480) — levels/ECL/favoured class, xp and the multiclass
   penalty, states, modal feats, race/alignment, saves, class features, favoured enemies, the bonus-spell
   matrix, the resistances and damage reduction. **slice 5** (r1983) is `DisplayWeapons` (669–808) — the
   `CascadeToHit` attack chain (five per attack, three for an unarmed monk, rapid shot rotating the extra
   attack to the max base), `ToHitOfHand`, `WeaponOfHand` (name, damage opcodes, potential, critical range)
   and the page itself: the AC components, the four AC modifiers, arcane spell failure and the saving
   throws. **slice 6** (r1984) is `DisplaySkills` (809–852) — the shared `PrintStatTable` over
   `skillsta`/`featreq` and `skills`/`feats`: the three skill-row shapes (trained `value (base)`,
   untrained-and-unspent bare `value`, zero hidden) and the feat rows, sorted by name. **slice 7**
   (r1985) is the help pane — `CloseHelpWindow`, `OpenHelpWindow` (window 57, the eleven `topics`
   rows), `UpdateHelpWindow` (the topic's description table and the scrollbar's `START_ROW`, negative
   meaning "count from the end") and `RefreshHelpWindow` (the visible slice, `*` cells locked out,
   the description from the topic's `DESC_COL`). **slice 8** (r1986) is the level-up frame —
   `CloseLUWindow` and `OpenLevelUpWindow` (window 54: Next, the eleven class buttons with their
   `LOWER`-resolved titles and current levels, the monk/paladin order lock-outs, the class help
   text, Cancel) plus `LUClassPress`, with `LevelDiff` computed from the **fighter row** of
   `xplevel.2da` exactly as upstream does (`:1182–1186`). **slice 9** (r1987) is the kit step —
   `HandleSpecFlagExclusion` (the paladin/monk order favourites and the `SPECF_*OFF` flags),
   `OpenLUKitWindow` + `LUKitPress` (window 6: the class's own kit rows, the rest locked) and the head
   of `LUNextPress` (close, publish `LevelDiff`, apply a just-picked kit, the per-four-levels ability
   point). **slice 10** (r1988) is `FinishLevelUp` (`:1430–1491`) — saves, hit points at the target
   level, the per-level racial spell resistance, a new class's `clssrsmd` resistances, the BAB delta and
   the class level write, then the record repaint; it is also the entry point the ability/enemy windows
   will call. **GUIREC itself is complete**; what remains of the level-up chain are the
   `iwd2/Abilities.py` and `iwd2/Enemy.py` windows. **r1989 ported `iwd2/Abilities.py`** — the
   ability-point window in both modes (GUICG:4 in chargen with the ABCLASRQ/ABRACERQ/ABRACEAD limits,
   GUIREC:7 on a level-up up to the 25 cap), and `LUNextPress` now opens it when a point is due.
   **r1990 ported `iwd2/Enemy.py`** — the racial-enemy picker (GUICG:15 in chargen, GUIREC:16 on a
   level-up: eleven rows over the class's `haterace` table, the already-picked races locked, the
   level-up's fifth-ranger-level gate, `GenerateHateLists`' nine slots written into the
   `IE_HATEDRACE`/`IE_HATEDRACE2…` stats), and `Abilities.NextPress` now opens it.
   **r1991 ported `iwd2/Skills.py`** — the skill-point window in both modes (GUICG:6 with ten rows,
   GUIREC:55 with nine): the `skillpts`/INT/floor/×4/`racskill`/`IE_UNUSED_SKILLPTS` pool arithmetic
   in upstream's order, the `maxSkill = Level + 3` cap compared against `ActPoint × Cost`, the
   sixteen-entry `StatLowerLimit` floor array, and the race-bonus column at `NextPress`. `Enemy.NextPress`
   now opens it and the "Skills" script name is registered for IWD2.
   **r1992 ported `iwd2/Feats.py`** — the feat window (GUICG:55 / GUIREC:56: ten or nine rows, five star
   buttons per row over `GUIPFC`, the `featlvl`/`featclas`/race-`FEATBONUS` pool, the monk's free improved
   evasion at level 9, Toughness' three hit points per level) plus upstream's seven custom `Check_*`
   requirement callbacks, which `GemRB.CheckFeatCondition` resolves by name — and which exposed a seam
   bug: the `feats` proxy looked the module up in the flat table only, so IWD2's callbacks could never
   resolve (FA-8, fixed).
   **r1993 ported `iwd2/Spells.py`** — the chain's last step before `FinishLevelUp`, and a dispatcher
   rather than a window: chargen's domain-slot wipe (`UnsetupSpellLevels`), the per-`SPLTYPE`
   `RemoveKnownSpells` sweep, `IDLUCommon.LearnAnySpells` (the mage/priest columns, the `sppr103` hack,
   the druid's `mxdrdshp` shapes, the cleric's domain book), then either `CharGen7`, the record sheet's
   `FinishLevelUp`, or `LUSpellSelection.OpenSpellsWindow` with the class' spellbook. That walk exposed
   the overloaded third argument of `LearnPriestSpells` and the three `LearnPriestSpell` forms (FA-9,
   fixed), plus `GetIWD2Spells`, `GetLearnableDomainSpells` and `UnsetupSpellLevels` in `Spellbook.js`.
   **r1994–r1995 finished the chain's last mile**: `GetMageSpells` hands IWD2 to `GetIWD2Spells` outright
   (`Spellbook.py:522–523`), and `LUSpellSelection.OpenSpellsWindow` grew the IWD2 limb it had been
   deferring — `GUIREC:8` with thirty buttons, the record sheet's own control ids, the level-up class row
   as the `listspll` index, no `EnhanceGUI` furniture, and the book type on the learn call (two port bugs
   found and fixed on the way: FA-10, FA-11).
   **r1996 ported `iwd2/SPPartyFormation.py`** — where the chargen chain ends: the six slots of the party
   about to be made (two controls per slot, both bound to `Slot`), the portrait-gated Done, the exit
   confirmation (GUISP:7) and its two tails, the review sheet (GUISP:8) that reuses
   `GUIREC.DisplayGeneral`/`DisplaySkills`, and the `EnterGame` tail that queues `EquipWeapon()` for a party
   made here. **27 of 42 iwd2 scripts ported**; what remains is the inventory/spell/journal/world
   overlays and the small chargen pages (`Class`, `Gender`, `Race`, `SubRaces`, `Alignment`,
   `Appearance`, `Autodetect`, `ImportFile`, `CSound`, `GUILOAD`).
   **r1997 took the first three of those pages** — `Gender` (GUICG1, two independent radio pairs bound to
   one `Gender` dictionary value, Done gated on a pick, `IE_SEX` written on the way out), `Race` (GUICG2,
   seven buttons filled from `RACETEXT` where the bound value is the `ID` column and not the row index,
   and the subrace branch that closes the window and hands to `SubRaces`) and `Alignment` (GUICG3, nine
   buttons whose live set is the class row of `ALIGNMNT`, `Alignment` bound 1-based and turned back into
   the `IE_ALIGNMENT` value through `ALIGNS` column 3). **30 of 42 iwd2 scripts ported**.
   **r1998 added `SubRaces`** — what `Race` hands over to: `PURE_RACE` is a row _name_, not a flag, and
   the three subrace buttons read racetext rows named `{PURE}_{SUBRACE<n>}`; an absent subrace keeps its
   button in place, emptied and disabled with `NO_IMAGE`, so the page draws the same layout for every
   race. **31 of 42 iwd2 scripts ported**.
   **r1999 added `Class`** — the class/kit page the "Class" step opens: two passes over the same
   GUICG:2 buttons, the first filling base classes from `clsrcreq` (labelled from `ClassText.LOWER`,
   bound to their 1-based row index) and the second rewriting them with the picked class's kit rows
   (`CLASS` == the class's `CLASSID`); Done stays shut while a kit is still owed, and `NextPress`
   resolves a kit back to its base class index for `BaseClass`. **32 of 42 iwd2 scripts ported**.
   **r2000 added `Appearance`** — the colour page: it seeds the paperdoll from the portrait already
   chosen (`GUIPortraitCommon.FindPortraitTableRowName`, ported next to `FindPortraitRow`), installs the
   IWD2 `G11` stance at OnLoad rather than at import (the port loads every GUI module at boot), and
   stores the seven colour stats only on Done. The colour helpers themselves were moved to their upstream
   home, `PaperDoll.js` (`ColorStatsFromPortrait`, `ColorStatsFromEETables` were sitting in `GUICG13.js`).
   **33 of 42 iwd2 scripts ported**.
   **r2001 added `ImportFile`** — the overview's Import button: the frame stays up with three buttons
   disabled behind the GUICG:20 `.CHR` list, a selection creates the file into the chargen slot with
   `CreatePlayer(name, slot | 0x8000, 1)` and mirrors its portraits into the tokens, and only then does
   Done unlock (it flags `ImportedChar` and hands to `CharGen7`; Cancel returns to the `NextScript`
   token). **34 of 42 iwd2 scripts ported**.
   **r2002 added `CSound`** — the voice-set page: the `CHR_SOUNDS` listing is the list's content but
   `CHARSND.2DA`'s **row order** is the preview order, the default entry is the gender's first set (0 or
   21), selecting an entry _is_ Play (`SelectSound` calls `PlayPress`), and the preview cursor wraps at
   the table's size. **35 of 42 iwd2 scripts ported**.
   **r2003 added `GUILOAD`** — the load window over the fixed `mpsave` directory: five rows redrawn from
   `GetSaveGames()` (screenshot, slot name, game date, save date, six 21×21 portraits), each row's index
   carried in its own button `value` rather than closed over, the delete confirmation in GUILOAD 1
   carrying only that offset, and `GetQuickLoadSlot`'s "id 1, or the second entry in the expansions".
   **r2004 added `Autodetect` (both games)** — not a page but a boot mechanism: `AutodetectCommon`
   builds the upper-cased file dictionary from `GamePath` + `GamePath/data`, `CheckFiles` asks that
   dictionary first and falls back to `HasResource(name, type, Silent=True)`, each game's module adds
   a weighted hint (`bg2` 5 files → 90, `iwd2` 8 files → 100), and `GUIScript::Autodetect` keeps the
   heaviest. `GameType=auto` now runs it instead of guessing from `engine.lua`. The listing is the
   `os.listdir` seam (`VFS.js` `listDirectory`), because `DirExists("")` is false and the game path is
   usually the mount root.
   **r2005 added IWD2's `GUIWORLD`** — its own copy of the world overlay, which upstream keeps as a
   separate module rather than a branch: the pack places the continue button
   (`WINDOW_BOTTOM|WINDOW_HCENTER`) instead of the shared file's move-under-the-message-pane, there is
   no demo strref, no `NO_TOOLTIP` flag and no MSGWIN focus hand-off, `DialogStarted` refreshes the
   pane's control status after setting `GS_DIALOG`, no death movie plays, and the death reason travels
   in `QuitGame1` because IWD2 alone defines `DeathWindowPlot` (strref 32848) — the name `Actor.cpp:5746–5749`
   and `FXOpcodes.cpp:1507–1509, 4346–4349` call on every game. `CloseContinueWindow`/`QuitPress`/`LoadPress`
   are imported from the shared module (identical bodies).
   **r2006 added IWD2's `GUIJRNL`** — the chapter diary, 102 lines against bg2's 279: no section
   radios, no sort toggle, no user-note editor and no `WIN_JRNL` alias, and its date stamp publishes
   `GAMEDAY` where bg2's publishes `GAMEDAYS`. The title is the composed `[color=FFFF00]` + strref
   16202+chapter, the pane is cleared and repainted once per entry (upstream calls `SetText` _inside_
   the loop), and the two arrows clamp at 0 and at `GetGameVar("chapter")`. **39 of 42 iwd2 scripts
   ported**; left are `GUISPL`, `GUIINV` and `MessageWindow`.
   **r2007 started `MessageWindow`, slice 1 of 2** — IWD2's file is not a variant of bg2's: it
   _loads the whole bottom HUD itself_ (the options pane that also carries the small message area,
   the portrait pane above it, and a hidden window with the large area) instead of taking a pane the
   host built, and `UpdateControlStatus` then **swaps the two text areas between the windows** when a
   dialogue starts rather than resizing one pane. Slice 1 ports `OnLoad` (three loads at
   `WINDOW_BOTTOM|WINDOW_HCENTER`, every alias — `OPTWIN`/`MSGWIN`/`MsgSys`/`MTA_SM`/`ACTWIN`/
   `MSGWINLG`/`MTA_LG` — the cheat field's removal, the scrollbar's resize flags and the portrait
   pane's frame shift) and the flag half of `UpdateControlStatus` (dialog → the large window shows and
   enables, otherwise it hides; the same-size early return). **Slice 2 — the swap itself — is
   deliberately parked and logs its own gap**: reparenting needs `View_AddSubview`'s scripting-id
   half, where upstream _replaces_ the view's ref with the new id while the port registers a second
   ref that the engine refuses (`Alias Control 1 refused: id already taken in that group`; a
   one-off probe showed it and is not in the tree — the fixed primitive is pinned by
   `packages/engine/test/r2009-view-addsubview-id.test.js`).
   **r2008 closed slice 2** by fixing the primitive instead of working around it: `View_AddSubview`
   now takes upstream's optional third argument and, when it is given, **replaces** the view's
   scripting ref with the new id (GUIScript.cpp:1009–1085's net effect, without the stale twin the
   port cannot use). With that in place the HUD's own body is complete — the swap of the two text
   areas (`:113–122`), the inventory `MsgSys` overlay (`:86–99`) and the portrait-button tail
   (`:124–138`) are ported and pinned. What remains is **wiring, not porting**: the host still builds
   the bottom HUD through the shared binder, so `GAME_SCRIPT_MODULES.iwd2.MessageWindow` stays unset
   (an engine-side `OnLoad` caller is the next slice; the pin asserts the registry is still shared, so
   flipping it is a deliberate act).
   **r2010 started `GUIINV`, slice 1 of ~4** — IWD2's inventory is 268 lines against bg2's file and
   begins with a correction table: its five ground slots are authored transposed with one outlier
   (`68→68, 69→70, 70→72, 71→69, 72→71, 81→81`, `iwd2/GUIINV.py:29–31`, the real order stored in the
   CHU's Cycle field). Slice 1 ports that table with a `horizontalSlot(id)` lookup, the IWD2 paperdoll
   stance (`PaperDoll.StanceAnim = "G11"`, `:23` — applied by a call because the port imports every
   GUI module before a game type exists), `ChangeWeaponPressed` (`:132–137`, including upstream's `-1`
   header argument) and the quick-slot law (`:150–162`): publish the actor's slot into `Equipped`, bind
   the four radios 109–112 to it, then paint exactly the equipped one selected. Next slices: the
   ground-slot scrollbar and items, the colour pickers, and `RefreshInventoryWindow`.
   **r2011 re-ordered that list after reading the call graph**, because `RefreshInventoryWindow`
   (`iwd2/GUIINV.py:172–265`) is not the leaf it looks like: its ground-slot loop gives each button
   `InventoryCommon.OpenGroundItemInfoWindow` on right-press and
   `InventoryCommon.OpenGroundItemAmountWindow` on shift/double press (`:247–250`), and of that trio
   only the _amount_ window is ported (`openItemAmountWindow`, `InventoryCommon.js:601`). The info
   window is `DisplayItem` (`InventoryCommon.py:369–381`) and that is `UpdateItemDisplay`
   (`:383–470`), the whole item-description window — a shared bg2/iwd2 seam that has to land before
   the inventory refresh can be called complete. New order for the remaining slices: **(3) the
   item-description window** (`DisplayItem` + `UpdateItemDisplay`, shared), **(4) `InitInventoryWindow`**
   (`:32–130`: ground handlers, the four colour pickers, the paperdoll/portrait buttons, the slot loop
   and the four radio sprites), **(5) `RefreshInventoryWindow`** over (3) and (4). Slice 1's helpers are
   already in place for (4) — `horizontalSlot` and `applyInventoryStance` were ported with it.
   **r2012 measured slice (3) wrongly; r2013 corrected it (FA-12, `found-issues.md`).** The
   "missing" table was a grep artefact: searching for `export function <Name>` cannot see the port's
   private helpers. In fact `ItemPress` (`InventoryCommon.js:885`), the `ConsumeItem` body
   (`:963`), `dialogItemWindow` (`:1222`), `openAbilitiesWindow` (`:1232`, upstream
   `AbilitiesItemWindow`) and `openErrorWindow` (`:1211`) are all present, and `OpenItemWindow` needs
   no wrapper — `PY_BINDINGS.EnterStore` is called where upstream calls `GemRB.EnterStore` (`:498`).
   So slice (3) is **one step after all** — and r2014 found that step is already taken: the whole
   window exists once, as `openItemInfoWindow(svc, button, ground)` (`InventoryCommon.js:894`, header
   citing `InventoryCommon.py:376–553, 571–603`), which folds upstream's `DisplayItem` +
   `UpdateItemDisplay` pair into one function named after the other entry point (FA-13). What is left
   for IWD2 is a **coverage read, not a port**: the description icon must be skipped on IWD1/IWD2
   (`:439–446`), the container button says 24891 there and 44002 on BG2/EE (`:512–517`), and spell
   learning is gated by `IE_LEVELMAGE` rather than by class name (`:502–508`). The rule the
   round leaves behind, for every later dependency census: search for the _behaviour_ (the call, the
   comment, the binding), not for the export keyword.
   **r2016 finished `GUIINV`** — the window itself (`initInventoryWindow`, `refreshInventoryWindow`,
   the four colour pickers, the ground slots and their scrollbar, the radio sprites) plus the two
   seams it reads that nobody had published (FA-15 `GetEquippedQuickSlot`'s `NoTrans`, FA-16
   `IDLUCommon.GetRace`'s facade spelling) and the IWD2 paperdoll arm. **r2017–r2018 finished
   `GUISPL`** — the book model (`BookNames`, `GetActiveSpellBooks`, `GetBookType`,
   `GetMemorizedSpellsCount`, the two list wrappers, `UpdateSpellBooksRow`) and every window
   (`Init`/`New`/`Update`, the cycle, `SelectedNewPlayer`, the info and remove pages, and the three
   memorisation transactions), registered in `GAME_SCRIPT_MODULES.iwd2` so the
   `Spellbook GUISPL ToggleSpellBookWindow` keymap row (`unhardcoded/shared.js:754`) resolves. Pinning
   the update found FA-17: `Control_SetVarAssoc`'s range is unsigned (`GUIScript.cpp:1858–1860`), so
   `GUISPL.py:241`'s `known_cnt - 8` wraps to `0xfffffffb` and keeps the scroll position instead of
   collapsing it to 0. **r2019 wired `MessageWindow`** — the last unwired IWD2 script. Its body
   (`OnLoad`'s three loads and every alias, the two-text-area swap, the inventory `MsgSys` overlay and
   the portrait tail) had landed in r2007–r2008, but `iwd2/Game.js` imported the _shared_ module and
   the registry left `GAME_SCRIPT_MODULES.iwd2.MessageWindow` unset, so an IWD2 boot asked for GUIW
   window 12 (bg2's host-mounted pane) and never built its own HUD. `iwd2/Game.py`'s
   `import MessageWindow` resolves inside the game's dir first (`GUIScript.cpp:13231–13237`), so
   `iwd2/Game.js` now calls the sibling module and the registry names it — which is also what
   `Interface.cpp:752`'s `UpdateControlStatus` resolves (FA-18, `found-issues.md`).
   **42 of 42 iwd2 scripts ported and wired.** The `openItemInfoWindow` coverage read above is
   **closed with evidence, not code**: all three IWD2 branches are present and pinned by
   `r1887-item-info-window.test.js`'s INV-14 (24891 for IWD2/HoW, 44002 for BG2/EE), INV-16 (the
   description icon skipped on IWD1/IWD2) and INV-17 (`IE_LEVELMAGE` instead of the class name) — 13/13
   green. What is left for the IWD2 item overall is the live-boot exit criteria, which need an IWD2 install; `CRE V2.2` is read and written since r2188/r2189.

6. **Exit criteria:** IWD2:EE boots to its start area, runs chargen and saves and loads with no new
   rule-12 errors. All IWD opcodes meet the §5.2 criteria.

## 11. Phase 8 — PST:EE milestone (after IWD2:EE)

1. **Vendored r2020.** `unhardcoded/pst` is now `data/unhardcoded/pst.js` (304 files, 527 KB of source:
   164 `.pro`, 64 `.2da`, 43 `.spl`, 19 `.vvc`, 4 `.ids`, 3 `.chu`, 2 `.bmp` and one each of
   `.bcs`/`.cre`/`.ini`/`.eff`/`.mos`) and `UNHARDCODED_BY_TYPE` carries the `pst` key, so a pst mount
   receives it plus `shared` (Interface.cpp:393–402). The directory's 305th entry is a `source/`
   subdirectory, not a resource — the vendorer now skips non-file entries and logs the skip (LB-3,
   `found-issues.md`). Decision and provenance: `decisions.md` (r2020). The `override/pst`
   pack this item used to call unvendored is now in the tree: seven files, 13 135 B of payload
   (`ar1200.ini` 112 B, `cannon.mve` 100 B, `drmtxt2.2da` 0 B, `efftext.2da` 12 B, `rndtreas.2da`
   1 834 B, `spwi506.spl` 298 B, `wmmos1.mos` 10 779 B) as `data/override/pst.js`, keyed in
   `OVERRIDE_BY_TYPE` (`game-sources.js:250`) and pinned by `pst-override.test.js`. **A PST boot
   reads this set's `gemrb.ini` since r2054** (`PSTStateFlags = 1` now turns on `PST_STATE_FLAGS`), the
   same per-game-type lookup IWD2 got (GFF-1).
2. **BESTIARY — verified r2021, no work left.** The block is in the port and pinned:
   `BESTIARY_SIZE` 260 (`Game.js:75`, `Game.h:35,236`), the gate (`Interface.js` `getBeastsIni`,
   Interface.h:465–468), the read (`GAMImporter.js:1130–1137`, GAMImporter.cpp:281–287) and the write
   with the PST early-return shape (`GAMImporter.js:1354–1361`, PutFamiliars :1163–1186). `gam.test.js`
   already pins the round trip and — importantly — the fact that upstream's own reader starts four
   bytes early (`gam.test.js:341–367`), so a "fix" there would be a divergence. Only _native-save byte
   fidelity against a real PST save_ still needs the install; the reader/writer law is settled.
3. **All four present — verified r2021.** `REVERSE_DOOR` inverts the WED's `baseClosed`
   (`AREImporter.cpp:911–915`) at `boot.js:4729`; the PST maze is the full stack — `Game.h:138–193`'s
   layouts (`Game.js:117–120`), the GAM packer (`GAMImporter.js:85–120`, 26-byte file records vs the
   28-byte in-memory stride), the bindings (`GUIScript.js:3637–3750`: GetMazeEntry/GetMazeHeader/
   SetMazeData/SetMazeEntry/SetupMaze) with `r1720`'s pin for the ME_* law and the wall mirroring,
   and `r1518`'s for the GAM packing; INI spawns are `Map.js:3092` behind `GFFlags::SPAWN_INI`; and
   `AUTOMAP_INI` is the header dword at `boot.js:1619` / `AreaView.js:99`. No gap found, so nothing
   was re-ported — the round's evidence is the code cites plus the two existing pin files.
4. PSTOpcodes depth (541 LOC left). `fx_hostile_image` logs "not implemented" on purpose, because
   upstream does the same (`PSTOpcodes.cpp:1170–1174`). Keep that line.
5. **Ported: `pst/QuitGame.py` (r2021), `pst/Clock.py` (r2022), `pst/PortraitWindow.py` (r2023), `pst/GUIWORLD.py` + `pst/MessageWindow.py` (r2024) and `pst/Game.py` (r2025) and `pst/Start.py` (r2026) and `pst/Maze.py` + `maze_defs.py` (r2027) and `pst/GUIINV.py` (r2028) and `pst/LoadScreen.py` + `pst/Autodetect.py` (r2029) and `pst/GUIMA.py` (r2030) and `pst/GUILOAD.py` (r2031) and `pst/GUIMG.py` (r2032) and `pst/GUIPR.py` (r2033) and `pst/GUISAVE.py` (r2034) and `pst/GUIJRNL.py` (r2035) and `pst/NewLife.py` (r2036) and `pst/FloatMenuWindow.py` (r2037), `pst/GUIOPT.py` (r2038) and `pst/GUIREC.py` (r2039–r2043), **21 of 21 — the PST GUI pack is complete.** PST's endgame is its own script, not the shared
   one and not bg2's: `QuitGame1`/`QuitGame2` each play their movie when _set_ (a set 0 plays the
   empty entry), `QuitGame3` picks between the local `DeathWindowEnd` (window 25, the reason strref in
   label 0x0fffffff, Done 17237, GAMEWIN disabled) and the credits-and-quit tail. It is also the first
   entry of a new `GAME_SCRIPT_MODULES.pst` overlay, so PST windows now resolve per GameType like
   IWD2's. `Clock` is the second: PST's dial is the WMTIME animation with an _unpause_ on press and
   three `CLOCK_*` tokens over a 12-hour game day (7200-second days, 300-second hours, 5-second
   minutes), not the shared file's CGEAR/CDIAL ring — same function names, different law, which is
   exactly what the per-game overlay is for. `PortraitWindow` is the third: GUIWORLD:1 with six
   `portrait`-bound slots, a `FILLBAR` HP bar per slot that is either the clipped ratio picture or the
   `"hp / max"` text (one `Health Bar Settings` bit), and the two-portrait state animation (still held a
   random 500–10000 ms, then one time in thirty the animated partner). It cost three bindings the port had
   not exported (`SetAnimation`'s sprite-list form, `GetSprite`, `GameControlLocateActor`) plus `roll` on the
   facade — FA-19. `GUIWORLD` and `MessageWindow` are the fourth and fifth and land together because
   upstream makes them a module cycle: PST's HUD loads windows 0/2/7 itself (replacing, not OR-ing, the
   message area's flag word; painting the party's gold into label 0x10000003 under a dialog flag) and the
   overlay owns the MSGWIN Continue/End button (strrefs 28082/34602/34603, `DialogOption` → `DialogChoose`)
   plus the thirteen-button formation picker in pack window 27. They needed `GameGetFormation` and
   `GameGetPartyGold` as real exports — FA-20. `Game.py` is the sixth: `EnterGame` (party size,
   protagonist mode 0, then PST's own HUD) and `CheckKarachUpgrade`, the Dak'kon blade upgrade that
   needed the `Game` dispatch to stop dropping its three arguments — PC-1. `Start` is the seventh: the
   three-movie intro chain, the single START window 0 (New Life / Resume / Quit + Escape), the fixed
   640×30 version label on `FONTDLG` and `Main.mus`, plus the grey-shadowed modal quit window 3. It also
   uncovered PC-2 — `CreateLabel` takes a font _resref_ and the C binding resolves it, so the port's every
   version label had been created font-less. `Maze` is the eighth (with `maze_defs.py`): the 4/6/8 ×
   5/12/20 modron generator over the engine's 64-entry maze block, the `easymaze` 2da path, and the
   per-area exit rewiring — its three unbounded upstream loops are the round's one port addition (MB-1).
   `GUIINV` is the ninth, and the first PST pane whose law reaches outside its own file: the sheet is built
   from `avslots.2da`, so `UpdateInventoryWindow` installs the character's row as `InventoryCommon.SlotMap`
   (`:147–148`) and the `SlotMap` arm of `UpdateSlot` had to land with it (`InventoryCommon.py:760–791`,
   `:816–818`, `:841–845`) — a mapped display slot, an inaccessible `-1` row that shows nothing at all, and
   the default weapon displayed (and not draggable) in the first quick-weapon button. Its two wire-level
   quirks are preserved deliberately: the 0-based `ItemButton` var (the shared hover handlers subtract one,
   `InventoryCommon.py:219`) and the single mutated border-colour dict. Three upstream raises became logged
   refusals (PST-1), and the ground pile reuses the shared `bindItemSlotActions`.
   `LoadScreen` and `Autodetect` are the tenth and eleventh and both small but genuinely different: PST's
   load screen has **no `loadhint` table at all** (its picture is the game's `STR_LOADMOS` mosaic or one of
   three families by screen kind — twenty `GUILSnn`, ten `GUISGnn`, one `GUIDS10` — and the skull goes
   `GSKULOFF`→`GSKULON` when the bar ends, then a 500 ms close), and its `Autodetect` probes six files for a
   priority-100 hint. Porting the load screen flushed **LS-1**: IWD2's page stored the MOS resref as a
   `View` background instead of resolving it through `SpriteFromPy`, so the draw would hand a string to the
   video driver.
   `GUIMA` is the twelfth and the second PST law to spill into a shared module: `GUIMACommon` reads the
   game's own `GUIMA` module for `WorldMapControl`, so the port's static bg2 import made a PST travel click
   dead (**MA-1**, now one slot in `GUIMACommon` that both variants write). The page itself is GUIMA:3, with
   the authored note editor linked to the map and reparented under it, the Add-Note button switching the
   map to SET_NOTE, and the travel pane GUIWMAP:0 under `WIN_PSTWMAP` with one brown colour for all three
   entry states.
   `GUILOAD` is the thirteenth, the second frame that cannot reuse the shared file: PST's pack authors
   cancel 46, load 14–17, delete 18–21, previews 1–4, portraits from 22 and scrollbar 13, and each row
   button carries its row in the `LoadIdx` dictionary variable instead of its own value — which is why the
   confirmation window carries nothing and the delete handler re-reads `TopIndex + LoadIdx` (`:130`). The
   page opens on its last full page and binds the bar's maximum to _that_ index (`:61–66`) while the delete
   path re-binds the real `max(0, len - 4)` (`:135`) — the asymmetry and the bind-without-write behaviour
   of `SetVarAssoc` are both pinned rather than tidied up.
   `GUIMG` is the fourteenth and the clearest case of "same file name, different law": the shared
   `GUIMG.py` is BG2's 837-line sorcerer/contingency book, PST's is the plain 12-memorized / 20-known grid
   (arrows 0/1, memorized 2–13 with the `Memorized` binding and a filled border, known 14–33 carrying their
   book index as the button value) whose info window is GUIMG:4 and whose unmemorize confirmation is
   GUIMG:6. Its empty-book walk restarts at 0 (`:103–104`), so an empty page blanks every button.
   `GUIPR` is the fifteenth and the priest twin of `GUIMG`, but not a copy: its level ceiling is 5, its
   known buttons take their `SetValue` in the _draw_ rather than the init, every memorized slot re-installs
   its border on each redraw, and the page carries the `AdjustWindowVisibility` /
   `CantUseSpellbookWindow(pc, True)` gate the mage page has commented out upstream.
   `GUISAVE` is the sixteenth and the load page's twin with one extra row: the list opens on
   `max(0, len - 4 + 1)` ("one more for the 'new game'"), so the row past the last save is the "Empty"
   slot that starts a save. Both windows are toggles (`OpenSaveWindow`/`OpenSaveDetailWindow` close what
   they find), the delete question _hides_ the page and takes the focus instead of shadowing it (GUISAVE 3,
   no `ShowModal`), and `CloseSaveWindow` re-enters the page to close it before quitting to `Start`
   (`QuitAfterSave`) or handing over to `GUIOPT.OpenOptionsWindow`.
   `GUIJRNL` is the seventeenth and has almost nothing in common with the shared journal: PST has no
   chapters, sections or user entries, so its quests and beasts are recomputed from `quests.ini` /
   `beasts.ini` on every open. Two traps are pinned: the ending suffix is `chr(ord('A') + e)`, so the first
   suffixed ending is **B**, and a check block with zero checks counts as satisfied (a quest with no
   `completeChecks` is "completed" with description "0"). The bestiary's picture button is not authored at
   all (`CreateButton(8, 19, 19, 281, 441)`), and the log walks 250 indices regardless of the journal's
   length, relying on `GetJournalEntry` answering None.
   `NewLife` is the eighteenth and is PST's whole character generation and level-up page, one script
   behind GUICG 0: chargen seeds every stat to 9 with a 21-point pool; a level-up opens only for TNO
   (`IE_SPECIFIC == 2`) and takes the level difference as the pool, with the 25 stat ceiling. The six
   stats start at 9 (`StatLowerLimit`) and the STR row is the ladder — 18/xx walks (0, 30, 60, 90, 99, 100) on the same +/- presses and rolls 18/100 into 19, and the description formats `strmod` /
   `strmodex` into the TLK row (the STR 16 case prints one number). AC and HP are previews computed by
   the page itself (10 − (DEX − 14); 20 + (CON − 9)·2, plus (CON − 14) above 14), and Accept writes
   `hpinit`'s HP (CON row) into MAXHITPOINTS and HITPOINTS + 100 before `FillPlayerInfo(1)` /
   `EnterGame`. A spent pool asks first (GUICG 1), Cancel asks always and disables itself on the
   level-up form.
   `FloatMenuWindow` is the nineteenth and is PST's right-click wheel (GUIWORLD 3): one module with
   seven modes over five slot buttons — SINGLE (map/journal/inventory/records/spell book), GROUP
   (defend/talk/attack/stop/search, Guard repainting slot 0 in weapons mode), WEAPONS (quick slots 10+i),
   ITEMS (21+i), SPELLS and ABILITIES (the memorized list paged by ⬅/➡ with the ⬅/➡ hotkeys global) and
   DIALOG (an empty wheel). Opening pauses the game and installs a selection handler; **closing is the
   action** — OnClose restores the handler, unpauses, and uses the selected item, equips the weapon or
   casts the spell. It reads `Spellbook.GetUsableMemorizedSpells` (now canonical in `Spellbook.js`) and
   `GUICommon.SetButtonAnchor`/`UsingTouchInput` (also new); the records press is a logged refusal until
   GUIREC lands.
   `GUIOPT` is the twentieth: the "peacock tail" main window (`GamePause(1,1)` then `SaveConfig`, the
   whitespace-squished Load Game label, the GemRB-options button sized off the Audio frame) plus the
   video/audio/gameplay/feedback/autopause modals, the load/quit questions (Quit's Save is disabled without
   a live `GC` view; leaving the game hands `Start` the next launch) and the two data pages — the key map
   (GUIKEYS 0, a literal `key_list` of 60-row pages with section headers) and the movie list (GUIMOVIE 0
   over `MOVIDESC`, black shadow, play-by-row-name). Audio Cancel restores a snapshot of the seven volume /
   processing variables; the gamma sliders re-apply `brightness/5, contrast/20` as they move. The shared
   `GUIOPTControls.js` gained the three helpers PST's pages need from upstream's file — `OptHelpText`
   (aliasing `OPTHELP` and keeping its strref as the control's value), `OptBuddyLabel` (PST paints the buddy
   with `GPERBU10` and sets its text) and `HasMouseOver`.
   `GUIREC` is the twenty-first and the last PST script; it lands in two slices because it is 1300
   lines under one name. **Slice 1 (r2039)** is the record sheet itself: the four window globals and the
   level-up module state (`:43–55`), `InitRecordsWindow`/`UpdateRecordsWindow` (`:59–243`) with its
   nine hotspots, the help handlers (`:249–364`), `GetCharacterHeader` (`:366–422`), PST’s own
   `GetNextLevelExp` (`:425–435` — past level 20 it extrapolates `LVL21PLS.XPGAP`, where the shared
   helper answers 0) and the 160-line `GetStatOverview` (`:438–598`). Four laws worth naming: TNO’s
   header reads the level/XP pair of his _current_ class while everyone else halves a multiclassed XP,
   the race row is `SPECIES - 1` with the two original-save repairs (Vhailor 50, Morte 44), the
   alignment frame is `(3 * align // 16 + align % 16) - 4`, and `18/xx` prints `%02d` of a mod-100 extra
   with a red label whenever the modified stat differs from the base. The overview block is
   `GUIRECCommon`’s `TypeSetStats` with `recolor=True`, so its rows are a data description rather than
   layout — including its two odd arms: a 's' row’s value is a _stat id_ (base vs modified
   from the actor, not a number to print), and an all-zero block emits the PST “none” strref 41275.
   **Slice 2 (r2040)** is the two top windows: the information page (`:600–707`) with its party-share
   percentages (truncated like Python's `//`), the strongest-kill row that answers the PST “none” strref
   41275 when nothing was killed, the `SetCurrentDateTokens(stat, True)` + strref-41277 pair, the
   favourites (a `-1` cell is an empty label, not “STR:-1”), and the eight labels it repaints white on
   every open; plus the biography (`:708–740`), whose text is the `bios.2da` `BIO` cell of the PC’s
   `SPECIFIC` row. Both are toggles with a biography-on-top rule: closing the information page first
   closes the biography, and closing the biography re-shows the information page’s grey shadow. It also
   flushed **FA-21**: the facade had no `GetPCStats` at all, so the page’s performance dict was
   unreachable (the binding now also accepts the actor handle the port’s scripts carry instead of upstream’s party slot).
   **Slice 3a (r2041)** is the level-up arithmetic the window needs, all of it pinned headlessly:
   `GetNewTNOSaves` (`:1184–1217`, the best save of _all three_ class tables, each read at its own
   level and skipped past 21), `IsNewMaxTNOLevel` (`:1220–1224`, the levels that are genuinely new
   ground measured against `max(Level - LevelDiff)`), `GetSingleClassHP` (`:1226–1251`, the `hpclass`
   → per-class table roll clamped at level 20, with TNO's flat 1 HP on repeat levels),
   `GetConHPBonus` (`:1253–1269`, warrior/other columns and the floored halves of a pair),
   `GetThac0` (`:1271–1279`, clamped at 60) and `GainedWeapProfs` (`:1281–1297`, `charprof` by level
   row and avatar-name column) plus `RedrawSkills` (`:881–888`, Done unlocks only on an empty
   “pool” — and an _unset_ `SkillPointsLeft` is `None`, which keeps it locked). `Level`/`LevelDiff`
   became arrays, as upstream's `LUCommon` answers a list per class. The round also recorded **GR-2**:
   `GainedWeapProfs` compares the _lowercased_ `PrimClass` with “FIGHTER”, so GemRB never grants TNO
   proficiency points at all; mirrored on purpose and pinned. **Slice 3b, part 1 (r2042)** is the accept
   half: `AcceptLevelUp` (`:741–783`) — the five `GetNewTNOSaves` writes, both HP pools, the
   chosen-weapon proficiency against `FREESLOTS`, the class level through `namelessOneClass` +
   `LEVEL_STATS` (`IE_LEVEL` when the class has no row, else `IE_LEVEL2`…), `skills.save()`,
   `saveNewSpells`, the window close and the hand-off to the skill window with the new
   characteristic points — and `HandleSpecializationBonuses` (`:785–879`): the bumpStat/grantFirstBonus
   pair, the `GLOBAL("Specialist")` 1–9 matrix and the `FloatMessage(<globalID>, ref + 1000000)`
   messages through `executeString`. Both write through a new `setGlobal` host facade (the runtime's
   `variables.setVariable` with the LOCALS/MYAREA sender the scripts carry). **Slice 3b, part 2 (r2043)**
   is `OpenLevelUpWindow` (`:890–1183`): GUIREC:4 with Accept, the avatar/class/AC labels, the five
   saves, both HP pools and the overview text (proficiency points, TNO's characteristic points and
   specialist text, the save/HP/CON/THAC0 lines, the new-spell lines, the thief-skill budget,
   Dak'kon's lore and blade). It needed the two `LUCommon` helpers the port had skipped —
   `GetNextLevels` (`:27–59`, TNO's three XP pools vs everyone's XP/N) and `GetLevelDiff` (`:61–78`,
   the dual-swap stat order) — both added to `GUIScripts/LUCommon.js`. Upstream's level-count loop
   (`while XP >= GetNextLevelExp(...)`) gets a proven progress bound (the threshold must rise) since
   a flat `LVL21PLS` XPGAP would spin forever. `pst/GUIREC` is registered in the
   `GAME_SCRIPT_MODULES.pst` overlay and `pst/FloatMenuWindow.js`'s records press now opens it.

## 12. Phase 9 (optional) — BG1/BGEE/IWD packs

The 50 deferred GUIScripts files (bg1 24, iwd 9, demo 15, test 2 — counted in the checkout), and
the BG1 chargen packs. The `unhardcoded` sets this phase used to carry are vendored and keyed now —
`bg1` 163, `bgee` 183, `iwd` 387 and `how` 390 files, each in `data/unhardcoded/` and named in
`UNHARDCODED_BY_TYPE`. The owner schedules this phase. It is not part of the current sequencing.

---

## 13. Sequencing summary

| Order | Phase                   | Runs alongside     | Gate to leave the phase                                   | Rough size   |
| ----- | ----------------------- | ------------------ | --------------------------------------------------------- | ------------ |
| 0     | Ledger re-baseline (§3) | —                  | measured `depthPercent` for every partial; notes are true | 3–5 rounds   |
| 1     | BG2:EE core depth (§4)  | Phase 4            | §2.1 for every listed file; live BG2:EE loop is clean     | 15–25 rounds |
| 2     | FXOpcodes depth (§5)    | Phase 4            | BG2:EE-resolved opcodes are flag-free; matrix committed   | 20–30 rounds |
| 3     | Small partials (§6)     | Phase 2            | §2.1, or reclassified with a cite                         | 4–6 rounds   |
| 4     | Verification debt (§7)  | Phases 1–3         | 0 unsupported markers; §7.2 slice reports closed          | 8–12 rounds  |
| 5     | Engine-owned GUI (§8)   | after Phase 1      | GUI files meet §2.1; no DOM stand-ins                     | 10–15 rounds |
| 6     | Drivers + P3 queue (§9) | any time after 0   | per item                                                  | 6–10 rounds  |
| 7     | IWD2:EE (§10)           | after BG2:EE exits | IWD2:EE boots, runs chargen, saves and loads              | milestone    |
| 8     | PST:EE (§11)            | after IWD2:EE      | PST:EE boots, plays, saves and loads                      | milestone    |

Phases 0–4 and 6 are **closed**, phase 5 (§8) is not — its tail still lists work. Where each
closure is recorded: in the heading for phases 1–3 (§4 r1821, §5 r1810, §6 r1826), in §7.1 and §7.3 for
phase 4 (r1851, r1960), in §9.1/§9.2 for phase 6 (r1926, r1927), and in §3.4's exit criteria for phase 0
(met at r1929, which is why that heading carries no marker). For those six the "gate to leave the phase"
column records how a phase was closed, not work in front of a reader. The IWD2:EE and PST:EE milestones
(§10–§11) are the phases still open.

Round sizes are guesses from recent rounds (r1595–r1766 averaged one cluster or one batch of
audit rows per round). Phase 0 replaces them with measured figures.

### 13.1 Audit cadence

Run one six-slice parity wave (the wave-16 method) after every **two** phase exits, and always
before a phase is declared done. Each wave's §6 "verified clean" list is the input that tells the
next wave what to skip.

---

## 14. Risks and how to contain them

| Risk                                                                            | Containment                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The depth heuristic is gamed: bodies are padded to pass the ratio               | The census ranks reading; it never closes an item alone. A flag clears only with a branch-level cite and a pin that kills mutants.                                                                                                                                                      |
| Deeper opcode or Actor bodies break pins that encoded the old shallow behaviour | Treat a broken pin as a parity question. Re-read the oracle; if upstream agrees with the new code, re-pin and record it. Never weaken the port to keep an old pin green.                                                                                                                |
| IWD2/PST branches leak into BG2:EE behaviour (rule 15)                          | Every new branch sits behind `HasFeature`/`GameType`. Add a BG2:EE regression pin per family showing that the branch is not taken.                                                                                                                                                      |
| Memory regressions from larger bodies, more vendored tables and caches          | Rule 21 review on every round, the guarded test runs, and an armed `npm run mem:watchdog` in every session that runs Node work. The vendored packs are static module data imported once at boot (`game-sources.js:22–44`), so their cost is a bundle-size question, not a per-read one. |
| Stale ledger again                                                              | `port-depth.mjs` runs in `npm run check`. A note that names a "missing" method the census finds is reported; an unresolved row is a hard failure since r1929 (drift stays report-only).                                                                                                 |
| No IWD2/PST data to check against                                               | Use synthetic fixtures for structure, then ask the owner for retail installs before the milestone live checks. Never commit game data (rule 2).                                                                                                                                         |

---

## 15. First concrete steps (and where they stand)

1. **Round A (done, r1767):** `scripts/port-depth.mjs` + `scripts/port-depth.test.js` (§3.1); the first
   run covered `Actor.cpp`, `Inventory.cpp` and `FXOpcodes.cpp`, output under `grb-tmp/port-depth/`.
2. **Round B (done, r1768 + r1772):** the tool covers every must-port partial and the opcode plugins;
   the GUI seams were measured in r1772 (`--all --seams`, 19 records, 12.9–64.9 % — §8 step 1); `depthPercent`
   is ledger data with one producer (`port-depth.mjs`, called by `port-ledger.mjs`) and a generated report
   section; the 50 notes were re-audited and seven stale claims corrected with the disproving round;
   §3.3's canonical-home check came back clean (boot.js only injects).
3. **Round C (done, r1769):** §4–§6 re-sorted by measured depth (this file); the first slice started in
   the re-sorted order's _content_ (the Inventory equip/slot cluster, now 1.9) because its fixtures
   already exist and the flags the census reports there are exactly the equip/slot law this file names;
   recorded as a scheduling exception in `decisions.md`.
4. **Rounds C+ (as they were planned then):** work §4's rows top down — write the slice report first
   (rule 20), then deepen and pin; a `SHALLOW`/`FEATURE-DROP`/`STUB` row is the entry point and the read
   decides the item. §4 closed at r1821; item 5 is what the next round actually did first, and item 6
   is what the read-out era did after the phases closed.
5. **Round D (r1929) — the instrument was lying, so it was fixed first.** Re-running the census before
   trusting its numbers showed four "unresolved" rows that were all tool errors, not missing ports
   (**LB-2**, `found-issues.md`): `PrintAction` is a `static` formatter the method census cannot see
   (`GameScript.cpp:2175–2178`, folded at `GameScript.js:618–627`) and the three opcode plugins keep a
   null-handler placeholder row for the opcodes they do not handle (`PSTOpcodes.cpp:79`,
   `IWDOpcodes.cpp:280`, `FXOpcodes.cpp:780`). With `isUnresolved()` as the single definition, the
   report is clean (0 across the 26 must-port partials) and `--check` now fails on a real gap. The
   LB-1 percentage re-baseline is the next unit and has an honest instrument to read against.

6. **The read-out era (r2053–r2055): what a read row pays off.** With the census read out and the
   phases closed, the sweep's rows still produced three rounds of real work — each time because a
   _ported mechanism had no caller, and a shortcut had taken its place_:
   - **r2053 — IF-1.** `Video.createDisplay` was ported and pinned but nothing called it in
     production, so `LoadGemRBINI`'s `WindowTitle` was inert and every host built its own canvas.
     Boot is now the caller (`Interface.cpp:457–465`), and the adapters route the title to
     `SetWindowTitle`.
   - **r2054 — GFF-1.** `loadGemRBINI` still picked its table with a `bg2ee ? … : bg2` ternary, so
     an IWD2 or PST boot parsed **BG2's** `[resources]` — every feature flag, step time, fist stat,
     cursor resref — and its own `3EdRules` / `PSTStateFlags` branches could never fire.
   - **r2055 — GFF-2.** `Interface::LoadEncoding` was ported, but boot froze a `bg2ee`-only
     `gameEncoding` string and the TLK cache guessed the charset from the file path; bgee/iwdee/
     pstee text decoded as windows-1252, and `EUCKR` (GemRB's Korean table) had no decoder label,
     so it threw.
     - **r2056 — GFF-3.** Same family, third home: boot answered six `GameCheck.py` questions
       inline (`isAnyEE: gameType === "bg2ee"` at three sites and in the GUIScripts façade,
       `isBG1`, the BIO strref's `IsBG2OrEE`, one `IsIWD2`). `IsAnyEE` is bg2ee **or bgee or
       pstee**, so bgee/pstee read `false` everywhere; every site now asks the ported module.
       - **r2057 — GFF-4.** The last literal family test (`auxOptions.combined = gameType ===
"bg2ee"`) turned out to be a port-side reading of the **EE save** format — the oracle has no
         combined aux table at all (`TlkOverride.cpp:23–30`, `TLKImporter.cpp:359–372`) — so it now
         reads the same `hf(GFFlags.HAS_EE_EFFECTS)` the GAM/SAV writer uses, and a scan test keeps
         `boot.js` free of `gameType === "…"`.
         The pattern is the one to keep hunting: **a law with two homes**. `port-depth`'s FEATURE-DROP
         flag is where it shows up, and a `grep` for a literal `GameType`/`gameType` comparison against
         `IsAnyEE`/`GetFeature`/the game's own table is how to find the next one.
7. **r2059 — the classic gate finally run, and the fourth "two homes" home.** `npm run test:data` had
   not been run during the whole read-out era; rule 8 wants it before a final commit, and it caught
   what the EE-default suite structurally cannot: the classic demo's latin-1 text. r2055's one-encoding
   law gave a classic install the `ISO-8859-1` label (`StringConversion.h:13–18`), but the **writer** in
   `StringConversion.js` still knew only the literal `"windows-1252"` spelling while the **reader**
   decoded through `TextDecoder` — so a biography's `œ`/`—` were written as `S`/`\x14` and only a real
   save/reload could see it. Both sides now ask `canonicalDecoderLabel()` (WHATWG canonical name), an
   unknown label still falls through to the existing logged projection, and the `ENCY` pin in
   `r2055-text-encoding-law.test.js` round-trips through all three spellings of that charset. Two more
   rows of the same family showed up around it — a pin asserting a pre-unification `Font` shape, and a
   pin asserting a Thieving self-click the oracle contradicts (`GameControl.cpp:2353–2355`, `:2585`) —
   plus a load-sensitive `mem-guard` fixture (`143` instead of `137` under four workers). All four are
   `fixed r2059` rows in `found-issues.md`. **Read the two gates as one law**: a behaviour that only
   shows up under classic data (an encoding, a demo-only resource, a latin-1 string) is invisible to
   `npm test`, so the classic gate belongs in the round that changes a string/text path, not only
   before a final commit.
8. **r2060 — the census row was a tool artefact, the seam under it was a real bug.** The last four
   `FEATURE-DROP` rows all point at `Interface.cpp`, and the first (`SanitizeItem`) is an instrument
   artefact: the law is fully ported in `core/Inventory.js:143–187`, but `core/Interface.js:2884` is a
   bare-call wrapper (`inventorySanitizeItem(item, svc);`) and `port-depth`'s `followForwarder` only
   follows a `return name(...)` body, so the census measured the wrapper and read every feature branch
   as missing (**UAL-1**, `open`; fixing it means resolving an import alias across scanned files and
   moving the census baseline). Following the seam instead found the round's real defect — and it is
   the same family as item 6/7, one level down: **`core->config.UseAsLibrary` is a `bool` upstream, and
   the port delivered it as a function on `fxServices`, as nothing on three other bags, and as a
   `false` default inside each consumer.** A function object is truthy, so `FXOpcodes`' two value
   readers (`Protection:Spell2`, `State:HoldNoIcon`) always took the library-mode arm — a same-resref
   protection could never `FX_ABORT` — while every library-mode skip (`SanitizeCharges`,
   `readItem`'s IWD gold roll, `ResolveRandomItem`, `Map::InitActors`) was dead. The fix is one shape
   from one place (`Boolean(config.UseAsLibrary)` on each bag), a scan pin that no `useAsLibrary(`
   call form survives under `packages/engine/src`, and handler pins in both modes.
   **The transferable rule:** when a `FEATURE-DROP` row says a flag is missing, first check the
   **shape** of the flag on the bags the reader can see — a truthy function where a `bool` belongs
   reads as "feature always on" to some consumers and "always off" to the rest, and neither shows up
   in a single-bag unit test.
9. **r2061 — measure the opcode surface, do not trust the note.** The `opcodes-iwd2` pending item has
   claimed registration parity since r1514, and the failure it guards is silent: the queue resolves a
   handler by the name `effects.ids` gives the opcode, so a body ported (even pinned) but never wrapped
   into an `EffectDesc` does nothing at all (r1650 W10-OPC-5, `PSTOpcodes` exported but unregistered).
   `test/r2061-opcode-surface.test.js` now holds three invariants: the plugin counts match the oracles'
   live `effectnames[]` rows (375 / 113 / 25, 513 distinct names in one registry), no `function fx_*(`
   in the IWD/PST modules lacks its `wrap(...)`, and a real BG2:EE boot resolves **354/354** of the
   install's own `effects.ids` symbols. **The transferable rule:** a "registered/closed" claim in a
   pending note is only a claim until a test walks the _game's_ table — the registry and the install's
   IDS are two different files, and only the pair proves the effect can run.
10. **r2062 — a seam supplied to one consumer is not supplied to all of them.** r2060 was a seam _shape_
    bug; the systematic follow-up (parse every `ctx.<name>` the three opcode plugins read against what
    boot puts on the effect context) found **three** seams nothing supplied: `playMovie`
    (`FXOpcodes.cpp:4983`, opcode 0x98 dead in every game), `setMoveViewPort` (PST `MoveView`,
    `PSTOpcodes.cpp:1108–1116`) and `getStringBlock` (`fx_display_string`'s IsVariable voice path,
    `FXOpcodes.cpp:4525–4536`). Each was invisible because the handler reads it with `?.()` — the port's
    way of tolerating a seam a _test_ does not supply, which is exactly what hides a _production_ miss.
    `test/r2062-fxctx-seams.test.js` now holds the class: every `ctx.<name>` read must appear in boot's
    supplies (`fxctx.NAME =`, the `fxctx`/`fxServices` literals, the copied-key list) or in the plugin
    builder's own defaults, and the failure names the offending `file: ctx.name`. Verified in both
    directions (removing a supplier makes it fail). **The rule:** when adding a seam, grep the whole boot
    for the name; one consumer receiving it says nothing about the others.
11. **r2063 — a seam wrapping a process static must wrap the static itself.** The r2062 hunt moved out
    one bag: every `.services.<name>` read in `packages/engine/src` was checked against what any bag or
    `svc()` literal supplies. Most of the names with no supplier are legitimate (host seams such as
    `savePath`/`movieBuffer`, `?? fallback` chains, the documented `honourCoverAnims` deviation), but one
    was a dead law: `Map::IsVisible`/`IsExplored` (`Map.cpp:2711–2719`) and `MapControl::DrawSelf`
    (`MapControl.cpp:151`) read the process static `GameControl::DebugFlags` through
    `this.services.getDebugFlags?.()`, which nothing supplied — so the debug fog views
    (`DEBUG_SHOW_FOG_INVISIBLE` 0x1000, `_UNEXPLORED` 0x0800) could never be turned on, even though the
    static is ported and seeded from the INI's `GCDebug` (`Interface.cpp:325`). Fixed with a live
    `getDebugFlags: () => GameControl.DebugFlags` on `mapServices` and a real-data pin
    (`r2063-debug-flags.test.js`). **The rule:** when a ported law needs a global, supply the global
    itself (live) rather than a captured copy behind an optional call — `x?.() ?? 0` on an option or a
    debug static reads like tolerance and behaves like a law that is permanently off.
12. **r2064 — two gate-honesty items, both from reading rather than a failing test.** (a) The GFFlag
    loader's names differ from the vendored inis' spellings for two flags (`HasBeastsIni` vs
    `HasBeastsINI`, `HasPartyIni` vs `HasPartyINI`) and work only because the INI tag keeps a
    case-insensitive key map — the bridge had no pin, so a tidy-up of either side would silently clear
    `HAS_BEASTS_INI`/`HAS_PARTY_INI`. `r2064-flag-name-case.test.js` now pins the loop in both spellings
    plus the real `bg2ee/gemrb.ini` values. (b) The verification baseline is ratcheted 965 → **969
    verified / 0 unsupported**, so `verify-status --strict` fails a lost pin instead of printing advice;
    that file may only rise unless a round lowers it deliberately with a reason in `decisions.md`.
13. **r2065 — a symbol census is not a binding census.** r1336 pinned the _registry_ (every
    upstream `GameScript.cpp` link name resolves to an engine link); nothing pinned what the
    _shipped_ IDs actually bind to. The two answer different questions, because
    `FindLink` (`GameScript.cpp:1285–1297`) matches when the **link** name starts with the
    IDS symbol name up to its `(` — a registered link can still never bind a row whose symbol
    is longer than it. On stock BG2:EE the whole action setup compiles down to **four**
    diagnostics and nothing else: `37 followpath`, `override 93 leaveareaname`,
    `override 399 applyspellpointres` (twice — the row lives in `Action.IDS` _and_ the
    override table). All four are **upstream parity, not port gaps**: the oracle registers
    `leavearea` (`GameScript.cpp:779`) but no `leaveareaname`, and no `followpath` or
    `applyspellpointres` link exists at all, so upstream's own prefix compare fails and it
    prints the same `Couldn't assign function to {}` (`:1443,1498,1550`). The round's
    deliverable is `test/r2065-script-bindings-census.test.js`: a real-data boot that pins
    (a) ratchet floors on the bound dispatch arrays (395 actions / 244 triggers, arrays
    472/269 slots), (b) the exact four-row unbound allow-list with that reason on the row,
    and (c) _zero_ collision / synonym / "too high" lines on stock data — the three silent
    wrong-bind shapes (`:1402,1463,1518`, `:1441,1495,1547`, `:1395,1456,1511`).
    The first cut of that test captured only `warning`/`error`, and the clause was therefore
    vacuous for the synonym half (`CheckSynonym` logs at `message`) — and it hid the one live
    deviation on the data: `Action.IDS` carries `RestParty()` _then_
    `RestPartyEx(I:Gold*,I:HPBonus*,I:DisableMovie*)` at id 230, so the port's first-wins walk
    hits the `restpartyex` branch and replaces the classic handler (`ScriptTables.js`), which is
    the recorded GE-1 override — one `message` line, and `rt.actions[230]` really is the Ex
    handler object. The test now keeps all three levels and pins both halves.
    **The rule:** pin the law at the data it runs on, not only at the table it came from —
    a registered handler that the game's own IDS can never reach is a dead port, and only a
    boot over the real tables tells the two apart. And check the _capture level_ of a log-based
    pin before trusting a zero count: an assertion that no `message`-level line appeared, over a
    logger that never received `message`, passes for the wrong reason.
14. **r2066 — the GUI-script facade was measured in the wrong direction.** `FA-22` (r2040) claimed the
    `iwd2/` GUI scripts call capitalised Python names (`svc.GetVar`, `svc.GetString`, …) that no facade
    defines. The census disproves it: `guiScriptSvc()` (`boot.js:6161`) is followed by
    `installPythonBindings(svc)` (`GUIScript.js:4597`), which installs **every** `GemRBMethods[]` row
    (`GUIScript.cpp:12810–13136`), and a live boot answers `GetVar`, `GetString`, `SetVar`, `LoadTable`,
    `Control_SetText`, `GameGetSelectedPCSingle`, `GetPCStats`, `GetMultiClassPenalty` and
    `GetCombatDetails` as functions. The failure is the opposite direction, and 3× larger: **70 names
    (254 code sites) are read off the facade and are `undefined` on it.** 20 are misspellings of an
    installed upstream binding (`setGlobal`/`SetGlobal`, `getGameVar`/`GetGameVar`, `useItem`/`UseItem`,
    `restParty`/`RestParty`, `loadSymbol`/`LoadSymbol`, …); the other 50 are Python _module helpers_ the
    port flattened onto `svc` and never wrote — `getPC` (40 sites; `def GetPC()` is `GUISTORE.py:990`, a
    module function, not a binding), `getFont` (34), `optionsWin`, `portraitWin`, `actionsWin`,
    `refresh`, … Report: [`audit-svc-names-r2066.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-svc-names-r2066.md) (r20); pin:
    `r2066-svc-names.test.js`, a shrink-only allowlist over a live boot's facade. Both hiding mechanisms
    are the same one: a script test's `svc` fake authors exactly the names the module reads.
    The round also caught its own instrument: the first scan read raw text and counted 74, four of them
    only ever named in doc comments (`selectAll`, `readTextFile`, `openBag`, `cantUseSpellbook`).
    **The rule:** a "the fake supplies it, so the code runs" layer must be pinned against the _real_
    object, not the fake — and a text scan of code must strip comments before it counts.
15. **r2067 — the first `FA-23` slice, and the clock that always read midnight.** The census's size-1
    ratio hid a user-visible defect: `svc.getGameTime` was **not on the GUI facade at all** (the camel
    name is the _effect_ seam's, a different bag), so every `svc.getGameTime?.() ?? 0` read answered
    **0** — the BG2 and PST dials' hour were stuck at 0 and the journal title always printed
    `0 days, hour 0`. Four call sites (`Clock.js` ×2, `GUIJRNL.js`, `pst/Clock.js`) now call the
    upstream `GetGameTime` binding (`GUIScript.cpp:4775–4781`), and the ten test fakes that stand in for
    the facade author the same upstream key — which is what makes the fix visible in `gui-hud` and
    `gui-journal` (their assertions changed from "hour 0" to the real hour/day). Two laws behind it:
    the binding divides with `??` where the port's seam used `|| 15` (upstream has no guard, so the
    binding is the faithful one), and the _effect_ seam keeps `getGameTime`
    (`r1456`/`r1516`/`r1517`) — renaming those three fakes broke them, which is how the two objects
    were told apart. Pinned by `r2067-svc-getgametime.test.js` (live clock, live re-read,
    `svc.getGameTime === undefined`). Census 70 → 69 names, 254 → 250 sites.
    **The rule:** an "optional call with `?? default`" on a facade name is the quietest failure shape in
    the port — a misspelling answers a plausible number instead of throwing, so a name census (not a
    smoke test) is what finds it, and each fix must land the pin against the real facade.
16. **r2068 — `FA-23` slice 2, and the binding that had no store.** `setGlobal`/`getGameVar` (24 sites)
    became `SetGlobal`/`GetGameVar`, and the rename immediately paid for itself: `SetGlobal`
    (`GUIScript.cpp:4111–4152`) resolved its store as `gs.getGame?.()?.variables ?? gs.variables`, and
    **neither exists in the port** — the store lives on the runtime (`ScriptVariables`, `GSUtils.js:2148`,
    the peer of upstream's `GSUtils.cpp:1753–1795`). So every GUI `GemRB.SetGlobal` was the logged
    refusal `SetGlobal: no variable store`: the APPEARANCE disguise pair, PST's Specialist and the
    tutorial flag wrote nothing (`FA-24`, fixed in the same round by exposing `variables` on the
    facade). The rename is behaviour-safe on real data because `ieVarsMap` folds keys to upper case
    exactly like upstream's `CstrHashCI` (`ie_types.h:108`) — which is also what makes the pin
    (`r2068-svc-globals.test.js`: write then read under three spellings) meaningful.
    Two structural lessons: (a) a **module-internal option bag** keeps its camel keys (`GUISAVE`'s
    `bindSaveWindow`/`saveTime` bags at `GUISAVE.js:113,136,272`) — renaming those broke `r1661`, which
    is how the boundary between "facade name" and "module contract" got drawn; and (b) the host's own
    facade bag (`apps/game/gui-window.js`) is a **second home** for the same interface — it answered
    `getGameVar` but not the upstream name, so the HUD journal broke until the bag supplied
    `GetGameVar` (and the previously missing `SetGlobal`). Census 69 → **67 names / 231 sites**.
17. **r2069 — `FA-23` slice 3: the bindings nothing was calling.** Seven names moved: the journal trio
    (`GetJournalSize`/`GetJournalEntry`/`SetJournalEntry`), `SetMapnote`, `RevealArea`,
    `SetMouseScrollSpeed` and `UpdateTooltipDelay` (14 sites). Four of them had **no** camel seam on
    the facade, so every old `svc.setMapnote?.()` / `svc.revealArea?.()` was the `?.`-no-op shape again;
    the journal trio was 1:1 because both sides call the same three helpers
    (`plugins/GUIScript/GUIScript.js:2096/2079/2106`). Pin: `r2069-svc-bindings.test.js` — facade
    membership, the map bindings' _named_ refusals on a menu boot (`SetMapnote: no map`,
    `RevealArea: no map`, rule 12), an empty journal reading 0, and both GUIOPT setters callable.
    **One name was deliberately left un-renamed: `createMovement`.** It has a facade-visible binding,
    but the host drives travel through its own `windowServices` bag, and pointing the module at
    `svc.CreateMovement` made the _engine_ binding run instead of the host seam — the GUIW10 travel
    test lost its `prepareArea` request (`gui-guima.test.js:1383`). Which bag the GUI scripts receive
    is a host-seam design question, not a rename, so it keeps its allowlist row until that round.
    **The rule:** a census name is not automatically a facade read — 5 of the 60 remaining rows are
    local-bag contracts (`leaveStore` on the store bag, `refresh`/`portraitWin` on window bags), and a
    rename that ignores which object owns the name trades a no-op for a wrong-law.
18. **r2070 — `FA-23` slice 4: one facade for the GUI scripts, and a rest refusal that finally spoke.**
    Eight more names moved to the upstream spelling (12 sites): `GetCombatDetails`, `GetPlayerPortrait`,
    `SetEquippedQuickSlot`, `UseItem`, `LoadSymbol`, `PrepareSpontaneousCast`, `RunRestScripts`,
    `RestParty` (now positional, `MenuWindow.py:319`). The slice's real finding is **structural**:
    `apps/game` bound the GUI scripts to a hand-written camelCase bag, so every upstream-spelled read
    was `undefined` on the _player's_ path while the census stayed green — **FA-25**. The
    module-facing bag is now `{ ...eng.guiScriptSvc(), ...hostSeams }`; the hooks bag stays host-only
    (the facade's `playMovie`/`runGUIScript` route back into those hooks: `playGameMovie` → hook →
    `playMovie` → … until the stack overflowed). Second finding — **FA-26**: `RestParty.ErrorMsg`
    returned `Game.canPartyRest`'s `strings.2da` row name instead of a StrRef, so a refused rest drew no
    text; the row → StrRef law moved out of boot into the binding (one canonical home, rule 4), with
    `GUIScript.cpp:11611–11617`'s MayNotRest fallback logged. Pins: `r2070-svc-actor-bindings.test.js`
    (REST-1…5, PORTRAIT-1/2) + the shrunk census allowlist (60 → 52 names / 205 sites) + the HUD test's
    "matching script owns the rest" and "refusal reaches the stock message pane" assertions.
    **Two names still wait, and both are the same design question** `createMovement` raised in r2069:
    `createMovement` and `leaveStore` are read by the _host_ bag on purpose (`windowServices`), so they
    get their own round on host-vs-engine seam ownership, not a rename.
19. **r2071 — `FA-23` slice 5: `getPC`, the store's shopper, and the seed it was missing.** 42 sites, the
    biggest single name in the census. Upstream defines `GetPC()` once (`GUISTORE.py:990–1008`) and every
    other module calls `GemRB.GameGetSelectedPCSingle()` directly (`GUIRECCommon.py:57,123…`,
    `InventoryCommon.py:35,48,70…`, `bg2/GUIINV.py:108,130`, `PaperDoll.py:331`). The port had flattened
    all 42 onto a facade-level `svc.getPC` that exists nowhere — so the **store panes had no shopper at
    all** (FA-27): `undefined` reached `getSlotItem`, the buy/sell/steal handlers and `GulpDrink`, and the
    r1702 port of the change law (`storePC()`) only ran on the two paths that called it. Fixed by routing
    the 17 store reads through `storePC(svc).pc` and the other 25 to `svc.GameGetSelectedPCSingle()`.
    Two re-seated laws, both found by tests rather than by reading: `openStoreWindow` now clears
    `PreviousPC` (a shopper left over from the _previous_ store fired the reset inside `GulpDrink`'s own
    `GetPC` call, zeroing `TopIndex` between "read the row" and "charge for the row" — the tavern test
    caught it charging the wrong drink), and `Store::IsItemAvailable` accepts `services.GameGetSelectedPCSingle`
    ahead of its camel fallbacks (`Store.cpp:59`; GUI callers hand in the facade). Pin:
    `r2071-svc-getpc.test.js` — a _source-shape_ scan (no `svc.getPC`/`services.getPC` reads anywhere in
    `GUIScripts/`) plus the two `GUISTORE` laws; mutation-checked by re-introducing one call site.
    **Lesson:** a ported helper that nothing calls is not a ported law — `grep` the helper's name across
    the module before believing the behaviour is live.
20. **r2072 — `FA-23` slice 6: `getFont`, and the one name that has no upstream binding.** 34 sites, and
    the first census name that cannot simply be renamed: `core->GetFont` is C++-internal
    (GUIScript.cpp:2005,2015,2069,2563) and every binding that takes a font ResRef resolves it itself,
    because upstream's scripts hand over the _name_ (`Button.SetFont("NUMBER")` → `Control_SetFont`;
    `Window.CreateLabel(…,"NUMBER",…)` → `CreateSubView` → `CreateView`, GUIClasses.py:154–158,352–355).
    The port's label helper (`createButtonLabel`, the `Button.CreateLabel` port) needs the resolved Font,
    so `svc.getFont(...)` — read 34 times, defined nowhere — passed `undefined` to the text painter at
    every one of them. Decision: **`getFont` is a declared port addition** on the GUI-script facade
    (wrapping `Interface::GetFont`, Interface.cpp:1665–1672, over the fonts.2da map, logged on a miss),
    and the five sites that _do_ correspond to an upstream `Button.SetFont(...)` moved to the real
    binding: `Container.py:156,165,183`, `PortraitWindow.py:185`, `InventoryCommon.py:1075`. Pin:
    `r2072-svc-font.test.js` — FONT-1/2 on a real EE boot (a resolved Font with metrics; an unknown ref
    is a logged miss), FONT-3 asserts `GetFont` is _not_ in `GemRBMethods[]`, so the deviation stays
    visible instead of pretending to be a binding. **The rule:** when the census shows a name with no
    upstream counterpart, the answer is either a _ported mechanism_ (the helper's real home) or a
    _declared deviation with a cite_ — never a quiet `?.()` no-op, which is what 34 `undefined` fonts were.
21. **r2073 — `FA-23` slice 7: half of `PlaySound` was missing.** `GemRB.PlaySound` is one binding with
    two arms (`GUIScript.cpp:3715–3790`): an int is a defsound.2da row → `PlayDefaultSound(index, channel)`
    (`:3746–3750`, channel default GUI at `:3743`, name→channel via `GetChannelByName` at `:3747–3749`);
    anything else is a ResRef through the ScreenAction preset (`:3754–3773`). The port implemented the
    ResRef arm under `playSound` and invented `svc.playDefaultSound` for the index arm — read at five
    sites, defined nowhere, so `DEF_IDENTIFY`/`DEF_STOLEN`/`DEF_SOLD`/`DEF_DRUNK` were silent (FA-29).
    Fixed on the facade as the whole law, with the five sites on `svc.PlaySound`. The arm split is the
    same failure shape as r2071's `getPC`: **one upstream binding, two port names, one of them imaginary.**
    Check the binding's own argument parsing (`PyArg_ParseTuple`) before assuming a name maps to one arm.
    Pin: `r2073-svc-playsound.test.js` (int → `PlayDefaultSound(30, GUI)`, channel name resolution,
    ResRef → host seam, and a source scan for the dead name).
22. **r2074 — `FA-23` slice 8: `canLevelUp`, one bool law in three invented shapes.** Upstream has no
    `GemRB.CanLevelUp`: it is the script-layer `LUCommon.CanLevelUp(actor)` (`LUCommon.py:80–128`),
    returning a **bool**, and three GUI scripts read it (`GUIREC.py:108`, `PortraitWindow.py:338`,
    `pst/GUIREC.py:125–129`) — in the port as `Boolean(fn(pc))`, as a `capability()` probe tolerating
    `{can}`, and as `fn(pc)?.can`. The name was `undefined`, so the portrait's level-up icon never lit
    and PST's records page never enabled Level Up (FA-30). Fixed by exposing `canLevelUp(actor) → bool`
    on the facade over the already-ported `core/LevelUp.js` (demo/IWD2/PST arms included) and
    normalising the three sites. **The pattern to look for next:** when several call sites disagree
    about a value's _shape_, the law is probably missing altogether — the divergence is the symptom.
    Pin: `r2074-svc-canlevelup.test.js` (bool not object, XP threshold decides, missing actor is false).
23. **r2075 — `FA-23` slice 9: `GetCombatDetails` under three names, and the two callers that read the
    camel one.** The binding is installed (`GUIScript.cpp:12089–12178`) and the port spelled it
    `svc.GetCombatDetails`, `svc.getCombatDetails` (removed r2070) and `svc.combatDetails`. The three
    surviving sites are upstream's three uses — the records sheet (`GUIREC.py:257` → `GUIREC.js:788`),
    the dual-wield offhand row (`GUIREC.py:429` → `GUIREC.js:583`) and `GetACStyleBonus`
    (`GUICommon.py:783` → `GUICommon.js:218`, `Style % 1000` / `// 1000` against `stylbonu.2da`). On a
    real boot the offhand line silently fell back to the main-hand total and the weapon-style AC bonus
    was always `0` — upstream's dead-actor arm (FA-31). Renaming exposed the census's own drift too: the
    site totals had been carried forward as decrements, and a recount at `HEAD` read 123 where the
    r2074 row said 121, so the report now quotes measured numbers only (`audit-svc-names-r2066.md`).
    Pin: `r2075-svc-getcombatdetails.test.js`. **Pattern for the next slice:** a name that appears in
    _both_ a capitalised and a camel spelling is not two names — check which one upstream installs
    before writing anything new (`combatDetails`, `getFont`'s neighbours, and `getWindow` are the
    remaining candidates of that shape).
24. **r2076 — `FA-23` slice 10: nineteen token writes behind an `?.`.** Token writes are
    `GemRB.SetToken(name, value)` (`GUIScript.cpp:3909–3922`) — there is no `GetTokenDictionary`
    binding, so the four scripts that reached for `svc.getTokenDictionary?.()` wrote nothing on a
    real boot: the records sheet's `CLASS`/`LEVEL`/`EXPERIENCE`/`NEXTLEVEL` header
    (`GUIREC.py:291,316–323,346–354,364–390`), the priest `SPELLLEVEL` (`GUIRECCommon.py:577`), the
    HLA counter (`bg2/LUHLASelection.py:181`) and the spell picker's `number`/`SPELLLEVEL`
    (`LUSpellSelection.py:372,476`) — every tokenised string painted raw (FA-32). The seam also
    stringified `null` into `"null"` where upstream's `Py_None` arm erases (`:3915–3917`); both
    facade bags now share one `setTokenSeam`. Pin: `r2076-svc-settoken.test.js`. **Known divergence
    left for a later slice:** `GUICommon.setCurrentDateTokens`/`setGamedaysAndHourToken` still write
    through `game.services.getTokenDictionary()` (the engine's own `core->GetTokenDictionary`), and
    `Clock.js:66` calls `svc.setGamedaysAndHourToken?.()` — a host-bag name no facade defines, so the
    clock tooltip's date tokens never refresh. Folding the two into `svc.SetToken` and pointing
    `Clock.js` at the ported `GUICommon` function is the natural next round.
25. **r2077 — `FA-23` slice 11: the clock's date law lived in the host.** `Clock.py:48–51` imports
    `GUICommon` and calls `SetGamedaysAndHourToken()`; the port called `svc.setGamedaysAndHourToken?.()`,
    so the law sat in `apps/game/gui-window.js` and no headless boot ever refreshed the tokens — and
    the host version also ran an unrelated party-date `setCurrentDateTokens(pc.PCStats, …)` write as a
    side effect of a clock refresh. Both GUICommon helpers now take the facade (`GetGameTime()` in
    seconds, `SetToken`, `getString`) with a logged refusal (rule 12), `Clock.js` imports the ported
    function, and the host seam plus its bag entry are gone (rule 13). The invented `svc.time`
    disappears with it. Pin: `r2077-clock-date-tokens.test.js`. Census **46 → 44 names / 116 → 113
    sites**; FA-23 is 26/70. **Next:** the 48 `svc.setToken` + 16 `svc.getToken` camel reads are the
    same FA-23 shape-1 sweep and are purely mechanical — one round can move all 64 to the binding
    spellings, which also lets `GUICommon.setSaveDir`/`setToken` callers stop mixing the two.
26. **r2078 — the 79 camel token readings move onto the binding.** The GUI scripts spelled the token
    pair five ways on five receivers (`svc.setToken` 48, `services.setToken` 11, `svc.gs.setToken` 3,
    `svcInner.setToken` 1, `svc.getToken` 16) while upstream only has
    `GemRB.SetToken`/`GemRB.GetToken` (`GUIScript.cpp:3909–3922,4023–4034`), plus one string-keyed
    dispatch (`call(svc, "setToken", …)`, `iwd2/SPPartyFormation.js:204`). A live probe proved
    `gs.setToken` writes the same `Interface` dictionary, so this round is rule-11 consistency, **not**
    a behaviour fix — recorded as verified-clean in `found-issues.md`. The lesson for the census: an
    "unbound name" metric cannot see a camel seam that resolves, which is exactly how FA-32 hid.
    Pin: `r2078-svc-token-spellings.test.js`. Census unchanged at **44 names / 113 sites**.
    **Next:** shape-1 leftovers that _are_ still on the census — `getBackpack` (4 sites, the store's
    slot list), `getBackgroundSprite` (4, `TextScreen`/`MessageWindow`), then the `MessageWindow`
    window-global family (`optionsWin`/`portraitWin`/`actionsWin`/`helpControl`/`pack`/`onPaneChange`
    = 32 sites), which needs `GUIScripts/CommonWindow.py`'s module globals ported as one shared home.
27. **r2079 — `FA-23` slice 12: `getBackpack` did not exist, and its callers disagreed.** The store,
    identify and steal windows read `svc.getBackpack()` (4 sites) — `undefined` on a real boot, so a
    `TypeError` on every store refresh (FA-34). The law is
    `GemRB.GetSlots(pc, SLOT_INVENTORY[, flag])` (`GUIScript.cpp:8993–9050`): filled for the party
    column (`GUISTORE.py:451,524,616`), `-1` for the bag button's room (`:1239`). The binding also
    gained GET_ACTOR_GLOBAL's id law. **The discovery worth carrying forward — FA-35, `open`:**
    `GetSlots` answers slot-table ROWS, and upstream's `GetSlotItem` _translates_ row→id through
    `core->QuerySlot` unless `translated` is set (`GUIScript.cpp:8851`); the port's seam never
    translates (it always behaves as `translated=1`), and real BG2:EE data differs for essentially
    every row (row 0 → id 10). r2079 translates explicitly at the four store sites; the seam and the
    remaining callers need their own round — first decide per site which space it speaks. Pin:
    `r2079-svc-getslots.test.js`. Census **44 → 43 names / 113 → 109 sites**; FA-23 is 27/70.
28. **r2080 — `FA-35` closed: the two index spaces, and the dict `GetSlotItem` never had.** The facade
    seam now delegates to the engine's `GUIScript.js` `getSlotItem` (`GUIScript.cpp:8837–8880`), so the
    row→id translation (`:8851`), GET_ACTOR_GLOBAL's id law and the `translated` flag live in their
    GemRB home instead of being re-decided per call site; the three script sites keep the space they
    actually speak (`GUICommonWindows.js:150` passes a row, `iwd2/GUIREC.js:1358` passes a translated
    id, `:1343` a row from `GetEquippedAmmunition`). Two traps paid for on the way: **(a)** the seam
    must be a _method_, because `installPythonBindings`' `callAlias` does `fn.apply(svc, args)` — a
    `(gs, …)`-shaped arrow silently read the global id as the facade (the same `this` trap the
    `setToken` seam already documents); **(b)** the dict was the raw `CREItem`, missing
    `Usages0–2`/`Header`/`LauncherSlot` (`:8862–8872`, `FA-36`), which the iwd2 ammo line reads.
    Census **unchanged 43 names / 109 sites** — a _bound_ name carrying the wrong law is invisible to
    a name census, the limit `FA-22` named. Pin: `r2080-svc-getslotitem.test.js` (4 cases, real
    BG2:EE data, asserts row ≠ id).
29. **r2081 — the message pane's background, and three seams that answered nothing.** `MWinBG`
    reads two _bindings_ (`MessageWindow.py:108,117–118`): `HasResource(bg, RES_MOS)` and
    `GetSprite(bg, -1, 0, 0, 1)["h"]`. The port read an invented `svc.getBackgroundSprite`, which no
    facade defines — `setMWSize` threw a `TypeError` the moment the pane changed size. Following the
    chain out of the scripts found four more defects in the same binding: `getSprite` knew only BAMs
    (no `SpriteFromPy` fallback, no `size` argument, `palidx` a logged no-op — `GUIScript.cpp:3519–
3563`), the facade had **no** camel `getSprite` seam for `PY_BINDINGS.GetSprite` to resolve (so
    every `GemRB.GetSprite` call logged "no seam" and did nothing), no `getPalette16` seam for the
    gradient table (`Interface.h:400`), and `Sprite2D.copy` shared its `PixelFormat` so a recoloured
    copy rewrote the **cached** sprite in place (`Sprite2D.cpp:45–49,100–112`). TextScreen's two
    picture sites are the same law's other half (`SetBackground`/`SetPicture` → `SpriteFromPy`,
    `GUIScript.cpp:2252–2263,3380–3395`) and now use the ported `spriteFromPy`/`viewSetBackground`.
    Census **43 → 42 names / 109 → 105 sites**; FA-37…FA-41. Pin:
    `r2081-messagewindow-background.test.js` (6 cases on real BG2:EE data, incl. a source-palette
    snapshot proving the copy did not recolour the cache).
30. **r2082 — the window globals are view aliases.** Six names (`optionsWin`, `portraitWin`,
    `actionsWin`, `helpControl`, `pack`, `onPaneChange`; 33 sites) that upstream spells as
    `GemRB.GetView(...)`. `MessageWindow.py` creates the side panes itself (`:44–63`) and thereafter
    reads them by alias (`:81–82` ToggleMenuWindow, `:144–152` the action-bar clock,
    `:222–225` the init minimize), comparing **window ids**, not objects; `GUIOPTControls.py` finds
    its help textarea the same way (`:36,88,159`) because `OptHelpText` aliases it (`:139`) — a
    registration the port skipped by passing the raw control id, so `GUIOPT.js`'s six pages never
    had an `OPTHELP` to read. The panes now arrive as `bindMessageWindow`'s third argument (the
    port's stand-in for the windows upstream _creates_, `onPaneChange` included) and every runtime
    read is `svc.GetView(...)`; `pack` became `getWindowPack()`. Census **42 → 36 names / 105 → 72
    sites**; FA-42/FA-43. Pin: `r2082-window-alias-globals.test.js` — WIN-1 (OPTWIN minimize drives
    the ACTWIN clock through the alias, then GS_PORTRAITPANE minimizes PORTWIN on init), WIN-2
    (ToggleMenuWindow), WIN-3 (OPTHELP registration + the buddy-label click writing through it).
31. **r2084 — the version label, and the upstream name that does not exist.** `GemRB.Version` is
    read by all eight scripts that show the engine version, but the module registers only
    `GEMRB_VERSION` (`GUIScript.cpp:13204`, value `"GemRB v" VERSION_GEMRB` from
    `InterfaceConfig.h:18–20`), so upstream raises `AttributeError` there and the labels stay empty
    (on PST the rest of `OnLoad` never runs at all). The port's invented `svc.version` is replaced by
    the constant that exists — `VERSION_GEMRB`/`GEMRB_VERSION` in `core/InterfaceConfig.js` (the
    canonical home, `InterfaceConfig.h:18–20`), published on the GUI facade — and the eight sites
    read it. Deviation recorded (`FA-45`, decisions.md): the label fills. Census **36 → 35 names /
    72 → 64 sites**. Pin: `r2084-gemrb-version.test.js`.
32. **r2085 — the inventory repaint is a host seam, not a facade member.** The seven `svc.refresh`
    calls in `InventoryCommon.js` had no upstream counterpart at all: `GemRB` owns no `Refresh`, and
    the HUD refreshes through `EF_*` flags (`Interface::HandleEvents`, `Interface.cpp:716–805`) plus
    `DrawWindows` each frame, so `InventoryCommon.py`'s drop handlers end in a bare `return`. The
    interim CHU layer cannot see a frame, so the repaint became a module-level host seam —
    `setInventoryRefreshHandler`, registered once by `apps/game` and by the GUIINV harness, the same
    shape as `GUICommonWindows`' `setSelectionChangeHandler` — with a one-time warning when nobody
    installed one. Census **35 → 34 names / 64 → 57 sites**; FA-46. Pin:
    `r2085-inventory-refresh-handler.test.js` (REFRESH-1..4, incl. a throwing `refresh` getter that
    proves the drop path never reads the old name).
33. **r2086 — the campaign exit is the engine's pair, and the host reload stood in front of it.**
    Upstream inlines the same two calls at every campaign exit — `GemRB.QuitGame ()` then
    `GemRB.SetNextScript ("Start")` (`GUIOPT.py:475–476`, `GUISAVE.py:315–317`,
    `GUIWORLD.py:144–147`). `QuitGame` assigns `QuitFlag = QF_QUITGAME` (`GUIScript.cpp:377–381`);
    the next `HandleFlags` closes every window, runs `Interface::QuitGame(exit=false)` and detaches
    the game control, and the same pass consumes `QF_CHANGESCRIPT` to load and run `Start`
    (`Interface.cpp:821–838`, `:889–893`) — the campaign chooser, i.e. the player is back at the
    start screen inside this process. The port's `returnToStart` helper instead consulted an
    invented `svc.returnToStart`, which `apps/game` filled with a page reload, so the pair never ran
    and the host owned a decision the engine already makes (rule 13). The helper is now the pair,
    unconditionally, with the rule-12 refusal kept for a facade that lacks it; the host's
    `returnToStart`/`onQuitGame` members are gone. Census **34 → 33 names / 57 → 55 sites**; FA-47.
    Pins: `r2086-exit-pair.test.js` (EXIT-1..4 — the order, `QuitPress`, the logged refusal, and a
    source guard that no host re-adds either member), `r1881-guicommonwindows-tail.test.js`
    (rewritten: a throwing `returnToStart` getter proves the seam is never read).
34. **r2087 — `vars`: a dictionary bag the facade never had, and the binding law it hid.** The three
    `svc.vars` reads in `GUIINV.js` are upstream `GemRB.SetVar ("TopIndex", 0)` (`bg2/GUIINV.py:100`),
    `GemRB.GetVar ("TopIndex")` (`:115`) and `:195`. The bag only existed because the host passed
    `vars: eng.dictionary`, which meant the real binding was never exercised — and it was wrong:
    `guiScriptSvc().setVar` wrote the dictionary and stopped. `GemRB_SetVar` ends with
    `UpdateActorConfig ()` (`GUIScript.cpp:3971–3978`, upstream's own comment: "this is a hack to
    update the settings deeper in the core"), so a control's `SetVar` of **Effect Text Level**,
    **Difficulty Level** or the sound frequencies had to move the cached `CFGCache` values at once —
    the port only did that for GUIOPT's slider seam (`setGameplayOption`) and at `LoadGame`
    (`Interface.cpp:2583`). A second facade object (`boot.js` `guiScript`) already carried the
    faithful `getVar`/`setVar`; the script-facing `guiScriptSvc()` now matches it (`Py_NoneAsInt`
    round-trip `GUIScript.cpp:3924`, `Number(value)|0` coercion, the `UpdateActorConfig` call, and the
    `Difficulty Level` write into `Game::difficulty` that the cache getter reads). Census
    **33 → 32 names / 55 → 52 sites**; FA-48, FA-49. Pins: `r2087-svc-setvar-law.test.js`
    (SETVAR-1 the cache follows `SetVar`, SETVAR-2 the difficulty trio, SETVAR-3 the None round-trip,
    SETVAR-4 no `vars` bag on a real facade); `r1893-guiinv-refresh.test.js`'s fake now throws on
    `vars`, so the three sites cannot drift back.
35. **r2088 — `getWindow`: the view registry, not a bag on the script facade.** Upstream reaches the
    page it repaints through `GemRB.GetView`: `Window = GemRB.GetView ("WIN_INV")`
    (`InventoryCommon.py:756`), `MapWindow = GemRB.GetView ("WIN_MAP")` (`pst/GUIMA.py:112`) and
    `UpdateInventoryWindow (btn.Window)` (`pst/GUIINV.py:259`). The port read `svc.getWindow`, which
    only ever resolved because `apps/game` mapped the name to `getScriptingView("WIN_INV", 0)` — the
    same value by luck, so the HUD path worked and any path running boot's own facade would have
    thrown. All three read the alias directly now; the PST auto-equip keeps the control's own window
    and logs when a control has none (rule 12). The PST family has no census sites left. Census
    **32 → 31 names / 52 → 49 sites**; FA-50. Pins: `r1883-inventory-slots`, `r1893-guiinv-refresh`
    and `r2028-pst-guiinv` now alias their fake window the way `GUIINV.py:27` does and expose
    `getWindow` as a throwing getter, so the name cannot come back. Lesson recorded in
    `lessons-learned.md`: a test fake that authors the name under test cannot see this class of bug —
    a throwing getter can.
36. **r2089 — `getActorById`: the surname was a workaround for a wrong binding.** `GUISTORE.js`'s
    temple cures looked the store owner up themselves (`svc.getActorById(session.store.StoreOwnerID)`)
    because the binding table carried `ApplySpell: "applySpell"` — a bare alias to the _engine_ face,
    whose order is `(ref, target, caster, level)`. Upstream's binding is
    `GemRB.ApplySpell (globalID, resref[, casterID])` (`GUIScript.cpp:11282–11320`): the target and
    the optional caster are ids resolved through GET_ACTOR_GLOBAL, with the caster chain
    `casterID < 1000 → FindPC`, else the current area's actor, then the game's, then the target itself
    (`:11310–11318`). Five scripts called the alias in upstream's order — `bg2/Game.py:40,46`,
    `GUICommon.py:197`, `LUHLASelection`, the temple cures — so each passed an actor object where a
    resref belonged: a silent no-cast, or (in the engine face) a resref of `[object Object]`. Fixed at
    the binding, not at the callers: it now speaks upstream's signature and resolves ids or live
    actors; the five sites call it in upstream order; the host's own `applySpell`/`getActorById`
    store-bag members are deleted. Census **31 → 30 names / 49 → 48 sites**; FA-51. Pins:
    `r2089-applyspell-binding.test.js` (APPLY-1 the order and caster default, APPLY-2 `FindPC`,
    APPLY-3 the area→game→target chain, APPLY-4 the two logged refusals, APPLY-5 that the
    engine-face order is gone), `r1918-store-heal.test.js` re-pinned on `casterID`.
37. **r2090 — `classTables` and the `GetString` flag word: two arguments the seams were losing.**
    The three `svc.classTables` sites handed a `{Classes, ClassText, KitList, …}` bag to `GUICommon`'s
    lookup helpers. Upstream keeps those tables in `CommonTables`' module globals
    (`CommonTables.py:41–54`), loaded once by `CommonTables.Load()` (the port's boot calls it,
    `boot.js:7010`), and `resolveTables` already falls back to them — so the faithful fix is deleting
    the arguments. No host supplied the bag, which is why the sites never failed: the helpers'
    `?? getCommonTables()` limb was doing the work and the read was pure noise.
    The second finding is the same shape in the binding table: `GemRB.GetString (Strref[, Flags])`
    parses `"O|i"` with `flags = 0` and calls `core->GetString(strref, STRING_FLAGS(flags))`; that flag
    word is what lets `Interface::GetString` apply the dictionary's "Strref On" and the
    ALL_STRINGS_TAGGED feature, and `STRREFOFF` is what suppresses the first (Interface.cpp:1354–1374).
    The facade's seam took only the strref, so `options` arrived `undefined` and a game without
    ALL_STRINGS_TAGGED computed `flags | undefined` — NaN, i.e. "Strref On" silently lost. It now
    takes upstream's optional flags with `STRING_FLAGS.NONE` as the default.
    Census **30 → 29 names / 48 → 45 sites**; FA-52, FA-53. Pin: `r2090-gui-seam-args.test.js`
    (GETSTRING-1 the binding forwards the flag word, GETSTRING-2 a source guard that the facade never
    passes `undefined` again, CLASSTABLES-1/2 the helpers resolving CommonTables' own globals).
38. **r2091 — three upstream module calls the census saw as facade members.**
    `closeTopWindow` (2 sites), `getAnimationFactory` (2) and `openInventoryWindow` (1) were reads of a
    facade that defines none of them. All three are Python **module** calls, not `GemRB.*` bindings, so
    there was never a name to bind:
    `MenuWindow.py:93,308` is `GUICommonWindows.CloseTopWindow` (`GUICommonWindows.py:130–136`) — the
    port already exports it, so Rest and Esc call the module function (the MenuWindow↔GUICommonWindows
    cycle is upstream's own `import GUICommonWindows`), and the old `svc.closeTopWindow?.()` made the
    miss silent on a real boot (rule 12).
    `PortraitWindow.py:69` is `hpBar.SetBAM("GUIHITPT", band, 0)`: the severity band is the **cycle**,
    and `Button.SetBAM` is `SetPicture(GetSprite(resref, pal, cycle, frame))` (`GUIClasses.py:343–344`),
    so the port's `setBAM` helper is the law — the invented `getAnimationFactory(...).getFrame(band, 0)`
    had the arguments in the wrong slots. `LUProfsSelection.py:365` is
    `Star.SetSprites("GUIPFC", 0,0,0,0,0)`, i.e. `Button_SetSprites` (`GUIScript.cpp:2386–2419`), called
    unconditionally on every redraw; the pre-check disappears with it (the binding logs its own
    missing-BAM error).
    The fifth site cannot be a static import: `GUICommonWindows.py:288–291`'s `import GUIINV` resolves
    through `sys.path`, where the game's own directory wins (`GUIScript.cpp:13231–13237`) — a shared module
    importing `./GUIINV.js` would pin PST and IWD2 to BG2's window. The click therefore dispatches
    `RunFunction("GUIINV", "OpenInventoryWindow")` (`Interface.cpp:1959–1967`), the port's own
    resolution of the same order, and the host's `hudServices.openInventoryWindow` seam is deleted
    (rule 13).
    Census **29 → 26 names / 45 → 39 sites**; FA-54, FA-55, FA-56. Pins:
    `r1881-guicommonwindows-tail.test.js` (throwing getter + the dispatch pair),
    `r1876-portrait-branches.test.js` (GUIHITPT as cycle = band, and Rest closing an aliased `WIN_TOP`),
    `r1908-profs-offset.test.js` (one GUIPFC frame into all four button states),
    `gui-hud.test.js` (the right-click dispatches the module call on a real BG2:EE boot).
39. **r2092 — `openLoadWindow`: a host dialog standing in for `SetNextScript`.**
    `GUIOPT.py:453–455` (`LoadGamePress`) and `GUIWORLD.py:149–152` (`LoadPress`, the death window's
    Load button) are two-line bodies that only hand the next GUI script over: the options page sets
    `GUILOAD`, the death window quits the dead session _then_ sets it. The port read an invented
    `svc.openLoadWindow` first and used the script hand-off only as a fallback, so on the web host both
    buttons opened the host's list without raising QF_CHANGESCRIPT (`Interface::SetNextScript`,
    `Interface.cpp:4238–4242`) — and the death window `return`ed before `QuitGame`, leaving the dead
    session running under the load list. Both bodies now run upstream's pair, and the host's own HUD
    toolbar member of the same name (its Load button) is untouched: it is a host API, not a script
    seam. Census **26 → 25 names / 39 → 35 sites**; FA-57. Pins: `gui-deathwindow.test.js` (QuitGame
    then GUILOAD, in order, with a throwing getter proving `openLoadWindow` is unread),
    `gui-options.test.js` (the Load button sets the next script).
40. **r2093 — `inventoryMode` and `storeExists`: the bag that could never open.**
    Two store-mode questions, both with an upstream answer already in the tree. `inventoryMode` was a
    pure override — upstream is `Inventory = GemRB.GetView ("WIN_INV") is not None`
    (`GUISTORE.py:174`), which the port already had as the `??` fallback — so the name is deleted and
    the view is the mode; the two fixtures that had been _authoring_ `svc.inventoryMode` now answer the
    alias lookup, which is what a boot does.
    `storeExists` is the interesting one: upstream's container test is `Item['Function'] &
ITM_F_CONTAINER` (`:1148`, `:1694`), and that word is computed **inside** `GemRB.GetItem` — a
    SLOT_BAG item type _and_ an existing `.sto` (`GUIScript.cpp:9193–9202`). No facade defines
    `storeExists`, so `canOpenBag` was always false: no bag could be opened from the shop pane.
    Wiring the port's canonical `itemFunction` (`InventoryCommon.js`) exposed a second defect — the law
    asked `gamedata->Exists` with `item.ItemResRef`, but an engine Item carries its own resref as
    `Name` (`Item.js:195`; `ItemResRef` is the slot field), so CAN_STUFF had never been set for a real
    item and the old pin only passed because its fake authored `ItemResRef`. `itemFunction` now takes
    upstream's resref (default: the Item's own `Name`).
    Census **25 → 23 names / 35 → 30 sites**; FA-58. Pins: `r1920-store-mode-flags.test.js` (a refused
    bag row is DISABLED without a `.sto` and UNPRESSED with one), `r1666-wave10-guis2-1-bag.test.js`,
    `gui-item-description.test.js`, `gui-inventory.test.js` (real BG2:EE BAG06 opens from the shop).

41. **r2094 — `gameControl`: the control is a view, not a facade bag.**
    Upstream's game control is aliased into the scripting group `"GC"`
    (`Interface::StartGameControl`, `Interface.cpp:701–710`) and pinned once as a module global —
    `GameControl = GUIClasses.GView(ID=0, SCRIPT_GROUP="GC")` (`GUICommon.py:770`). Two sites read it:
    `Container.py:128` (`ContainerWindow.SetEventProxy (GUICommon.GameControl)`) and
    `GUICommonWindows.py:319` (`GameControl.GetTargetMode()`). The port had invented `svc.gameControl`
    as a facade bag, so both fell through to `??` fallbacks: the loot window had **no** event proxy
    (a proxied view is what forwards keys/clicks to the control — `View.cpp:673–684` — so the party
    could not be walked or acted with while looting), and an armed spell/item press on a portrait
    selected that PC instead of casting on them. `GUICommon.js` now exports `gameControlView()` =
    `getScriptingView("GC", 0)` — the module global, resolved per call the way Python resolves the
    attribute — the container assigns it, and the portrait press asks the bound
    `gameControlGetTargetMode` (`GUIScript.cpp:3231–3241`), logging an ERROR and defaulting to
    `TARGET_MODE_NONE` when a host omits it (rule 12).
    Census **23 → 22 names / 30 → 28 sites**; FA-59. Pins: `gui-container.test.js` (the proxy is a real
    `View` aliased through `viewAddAlias`, so the assertion cannot pass on two nulls),
    `gui-common-windows.test.js` (each portrait button under each target mode).

42. **r2095 — `inCombat` and `getRaceRowName`: two laws answered by members nobody defines.**
    `InventoryCommon.py:92` is `GemRB.EvaluateString ("ActuallyInCombat()", True)`; the port asked an
    invented `svc.inCombat`, which the web host happened to stand in for — so armour could be swapped
    mid-fight on every other boot. `GUICommonWindows.py:68` is `GUICommon.GetRaceRowName (actor)`, a
    module call the port had flattened onto the facade, so IWD2 race titles resolved through the empty
    row. Both sites now ask the canonical law (`EvaluateString`, `GUICommon.getRaceRowName`), the host
    stand-in is deleted (rule 13), and each fake harness asserts the exact trigger text so a drifted
    call fails instead of passing on a name it authored itself.
    Census **22 → 20 names / 28 → 26 sites**; FA-60. Pins: `r1884-dragitem-laws.test.js`,
    `gui-inventory.test.js`, `r1889-amount-window.test.js`, `gui-common-windows.test.js`.

43. **r2096 — `updateJournalNote`: the extension whose binding landed on the other facade object.**
    The journal's note editing is a documented port extension (upstream's own Python leaves it as a
    TODO, `GUIJRNL.py:220–222`). The engine half was ported and pinned, and `boot.js` exposed it — on
    the host-facing `guiScript` object, not on `guiScriptSvc()` that the scripts read. So editing a note
    hit the handler's `!undefined` refusal branch: an error line, the editor never closed, the edit
    lost. The binding now sits on the facade with the same TLK override seam.
    Census **20 → 19 names / 26 → 25 sites**; FA-61. Pin: `gui-journal.test.js` (the whole edit flow,
    plus the override-table contract in its fakes).

44. **r2097 — `executeStringForActor`: an action routed into the trigger evaluator.**
    `InventoryCommon.py:960–968` talks to an item with `GemRB.ExecuteString (…, pc)` — the second
    argument is the sender, not a slot. The port invented `svc.executeStringForActor(pc, text)`, and
    the host's stand-ins for it and `executeString` both called `eng.evaluateString(sender, text)`,
    i.e. the trigger parser, so every script action sent through the host's window services executed
    nothing (the item dialog never started). The site now calls the facade's `ExecuteString(text, pc)`,
    and both host members are deleted (rule 13).
    Census **19 → 18 names / 25 → 24 sites**; FA-62. Pins: `gui-item-description.test.js` (exact text
    plus the PC as sender), `r1887-item-info-window.test.js`.

45. **r2098 — `canDualClass`: the records page's Dual Class button was never pressable.**
    `GUIREC.py:101` calls `GUICommon.CanDualClass (pc)`; the port asked an invented facade member, so
    the button was always DISABLED. `GUICommon.js` owns the module function again, delegating to the one
    copy of the rule in `core/DualClass.js` and memoising the actor table set per game data (a
    `WeakMap`, so nothing on the boot path is rebuilt per repaint).
    Census **18 → 17 names / 24 → 23 sites**; FA-63. Pins: `gui-records.test.js` (real BG2:EE boot, the
    stats raised to the table minimums, the button state asserted), `r1652-wave10-effects.test.js`.

46. **r2099 — `gears`: a function parameter flattened onto the facade.**
    `SetupMenuWindowControls (Window, Gears = None, CloseWindowCallback = None)` (`MenuWindow.py:81`) —
    the port read `svc.gears ?? true`, so every caller behaved like `Gears = 1`: PST's option pane grew
    the clock and rest-id block that upstream's `pst/MessageWindow.py:74` (which passes nothing) never
    creates. The parameter is back, the two MessageWindow call sites pass `true` as upstream does, and
    the fixture's throwing getter keeps the member from coming back.
    Census **17 → 16 names / 23 → 22 sites**; FA-64. Pin: `gui-hud.test.js`.

47. **r2100 — `tables`: the IWD2 race lookup read a member nobody defined.**
    `IDLUCommon.GetRace` (`iwd2/IDLUCommon.py:41–46`) reads the `CommonTables.Races` module global; the
    port fell back to `tables ?? svc.tables ?? null` and nothing binds `svc.tables`, so callers that
    passed no table set resolved `null` — the paperdoll's race row and the module's own saving-throw path
    among them. The default is the port's `getCommonTables()` again, and the pin proves both directions.
    Census **16 → 15 names / 22 → 21 sites**; FA-65. Pin: `r1976-idlu-saves-resists.test.js`.

48. **r2101 — the store family: a host transaction bag where upstream has module globals.**
    `GUISTORE.py` keeps `Store`/`Bag`/`inventory_slots` as module globals and `OpenStoreWindow()` takes
    no arguments (`:166–260`); the port threaded a host `session` bag through seven pane binders, chose
    the pane from a host `tab`, and stood in for `LeaveStore`/`GUIINV.OpenInventoryWindow` with invented
    members. The session is bound as the module global where the engine creates it, the panes read it,
    and `CloseStoreWindow` runs upstream's body — including the `GemRB.LeaveStore ()` whose absence left
    the _previous_ store current for the next visit.
    Census **15 → 10 names / 21 → 13 sites**; FA-66. Pins: the store suites (see the audit report) and
    `gui-inventory.test.js`'s real BG2:EE merchant/bag flows.

49. **r2102 — `pressQuickWeapon`: an ActionsWindow module function that lived in the plugin layer.**
    `ActionQWeaponPressed (which, reset = True)` is module level in `ActionsWindow.py:549–567`; the port
    kept the law in `plugins/GUIScript/GUIScript.js` and reached it through a boot host service plus a
    host member, and the copy had drifted: it recomputed the current set from
    `inventory.getEquippedSlot()` + `QuickWeaponSlots.indexOf` instead of `GemRB.GetEquippedQuickSlot
(pc, 1)` (`:552`), it ignored the IWD2 `reset` clamp (`:554–556`), and its magic-slot test compared
    inventory slots instead of upstream's `qs == 38` slot-table row (`:558–559`). `ActionsWindow.js` owns
    `actionQWeaponPressed(svc, pc, which, reset = true)` again (module level, binding surface passed in —
    pins without a CHU window), the magic row comes from the game's slot table (rule 15; identical on
    BG2), and the plugin function plus both host seams are deleted (rule 13). Two supporting parity
    fixes: boot's `GameControlSetTargetMode` now implements `GUIScript.cpp:3205–3221` exactly (mode bits
    into `targetTypes`, optional filter argument) and the facade carries `displaymsg`
    (`core->GetDisplayMessage()`), without which a bag-bound `svc.SetEquippedQuickSlot (pc, …)` threw on
    the curse-refusal print. Census **10 → 9 names / 13 → 11 sites**; FA-67. Pins: `quickslot.test.js`
    (real BG2 demo data: refusal + HC string, equip, attack arm with the exact filter word, next press
    clears) and `r1652-wave10-guisc.test.js` (the keymap's `ActionQWeapon2Pressed` still equips set 2,
    now through the real binding).

50. **r2103 — `createMovement`: the GUI asked for a camelCase name while the binding was dead.**
    `GUIMACommon.MoveToNewArea` calls `GemRB.CreateMovement (…)` (`GUIMACommon.py:34`); the port read
    `svc.createMovement`, which no facade carries. The host's map page is bound with `windowServices`,
    whose stand-in member called `eng.createMovement` — so the authored click worked and the defect hid —
    but boot's `RunFunction("GUIMA", "OpenTravelWindow", d)` hands the module the plain facade, so that
    pane refused every destination. The binding behind the real name was itself broken: it read
    `gs.game?.currentArea`, the area-name **string** (`Game.js:230`), instead of `Game::GetCurrentArea()`,
    so it always answered `scriptError(…, "no map")`. The law is one module-level function in
    `plugins/GUIScript` now (feature-selected travel mode, the asynchronous `prepareArea` platform seam
    with every refusal logged), bound as `CreateMovement`; boot's helper delegates and the host member is
    deleted. Census **9 → 8 names / 11 → 9 sites**; FA-68. Pins: `gui-guima.test.js` (binding-name harness,
    no-seam log, promise branch) plus its real BG2:EE GUIWMAP travel case.

51. **r2104 — `displayOverview`: a module function the script had already imported, reached as a facade member.**
    `CharGen6.py:97` ends in `return DisplayOverview ()`, the `CharGenCommon` module function; the port
    imported it and still asked `svc.displayOverview(6)`, and `onLoad` authored that member by spreading a
    stub. Any bag without the invented name (the engine facade included) got `undefined` from the chargen
    step, and the host's random-hero flow used the stub to suppress the overview — a host convenience where
    the engine seam belongs (rule 13). The body calls the imported function now, and the picks/rebuild half
    is its own export (`resetCharGenSkillPicks`), which the host's random generator calls directly. Census
    **8 → 7 names / 9 → 8 sites**; FA-69. Pins: `gui-chargen-skills-overview.test.js` (the step observed
    through the window `DisplayOverview` loads and the `Step` var it publishes),
    `gui-chargen-overview.test.js` (the overview itself, real CHU).

52. **r2105 — `getIniText` / `gamePath`: `core->` values kept off the facade.**
    `GUIOPTExtra.PrepareINIKeyList` reads `GamePath + "/gem-" + iniFile` (`GUIOPTExtra.py:110–113`) and the
    Console control joins its history file onto `core->config.GamePath` (`Console.cpp:142,152`). The port
    left both on host bags: `getIniText` on the boot API plus an `apps/game` `windowServices` member, and
    `gamePath` forwarded by `consoleServices()` from an `svc` member nothing defined. They are `core->`
    values, so `boot.js` now has one `readIniText` function bound on the facade (engine stream first, then
    the mounted install) shared with the boot API, and `gamePath` is `config.GamePath` (the empty mount root
    — the platform filesystem is already rooted at the install). The host member is deleted. Census
    **7 → 5 names / 8 → 6 sites**; FA-70. Pin: `r2066-svc-names.test.js`'s console/ini case on real BG2:EE
    data.

53. **r2106 — `Spellbook_GetKnownSpells` / `loadReplacesSession`: two invented bag members, one screen each.**
    `iwd2/CharOverview.py:235–240` imports the `Spellbook` module and calls `Spellbook.GetKnownSpells`; the
    port asked `svc.Spellbook_GetKnownSpells`, so the IWD2 overview's eight spell-book blocks were always
    empty. It calls the engine's `getKnownSpells` (`GUIScripts/Spellbook.js`, the `Spellbook.py:75–91` port)
    now. GUILOAD's "load replaces the session" is upstream's `GemRB.GetView ("GC")` (`GUILOAD.py:133–137`);
    the port took a host boolean that `apps/game` passed as `true` even from the main menu, so the pending
    load state ran where no `GC` exists. `openLoadWindow` derives it from the view itself. Census
    **5 → 3 names / 6 → 4 sites**; FA-71, FA-72. Pins: `r1975-iwd2-charoverview.test.js`,
    `r2003-iwd2-guiload.test.js`, `r2031-pst-guiload.test.js`, `gui-options.test.js`.

54. **r2107 — `openService`: the store's tab dispatch was a closure published onto the bag.**
    GUISTORE's footer tabs are `Open<X>Window ()` module functions (`GUISTORE.py:68–104`); the port had that
    law but as a closure inside `openStoreWindow` which it then assigned onto the service bag
    (`svc.openService = openService`) for the footer binder, leaking it onto the host's shared
    `windowServices` for the rest of the session. `openStoreService(tab, svc)` and `changeStoreView` are
    module level now, over the module's `storeTab`/`storeWindow` globals as upstream has them; the footer
    calls the module function with its own bag, `openStoreWindow` starts through it, and nothing writes to
    the bag. Census **3 → 2 names / 4 → 2 sites**; FA-73. Pins: `gui-inventory.test.js` (the steal tab opens
    `GUISTORE:6` through the real dispatch) plus the store suites.

55. **r2108 — the console's evaluator and the portrait magnifier: the sweep's last two names, and an empty census.**
    `Console.Exec` is upstream `eval (cmd, globals(), locals0)` (`Console.py:97`) writing into a redirected
    `sys.stdout` (`:85–96`); the port read an evaluator off the bag that nothing supplied, so every console
    line was dropped. `GUIScripts/Console.js` owns `evaluateConsoleCommand (cmd, scope, write)` (one function
    built from the line, the `consoleScope` shorthands as parameters, a new `print`, the value returned) and
    `exec` prefers a host evaluator of the same shape — the escape hatch for a browser CSP that refuses
    `new Function`. The BG2:EE portrait magnifier (a marked port addition; GemRB wires no such control)
    called `svc.toggleRevealDetails`, implemented on `GameControl`; the facade exposes it now, logging when
    the control lacks it. Census **2 → 0 names / 2 → 0 sites** — `UNBOUND` is `[]` and the test fails on the
    first new name. FA-74, FA-75. Pins: `gui-console-window.test.js`, `r2066-svc-names.test.js`.

56. **r2109 — the host bags shadowed the facade: a census, four deletions, and the journal six that are not forwards.**
    `windowServices`/`hudServices` are `{ ...eng.guiScriptSvc (), ...host }` (`apps/game/gui-window.js`, `boot.js`
    ~5943/6618), so a host member named like a facade binding or a `PY_BINDINGS` entry _replaces_ the engine's law
    for every script bound with that bag — the r2097 `executeString` defect shape, one layer out. A new static
    census (`apps/game/host-facade-shadow.test.js`, 177 lines, parses the three sources with a brace/quote scanner)
    found **32 such names** against a 101-member facade and 285 `PY_BINDINGS`. Four were pure forwards to the very
    call the facade already makes and are deleted: `gamePreview` (`manager.getScreenshotPreview (eng.video)`),
    `updateVolume` (`eng.guiScriptSvc().updateVolume`), `getSaveGames` (`eng.getSaveGames ()`), `setGUIFlags`
    (`eng.game.setControlStatus`). The other 28 — the four `guiHooks.windowServices?.X` injection points
    (`loadWindow`, `gs`, `playSound`, `saveConfig`) and the members built on services the engine cannot own
    (filesystem reload, screen mode, the journal editor's window refresh, the EE-only magnifier) — stay, listed in
    the test's shrink-only `SHADOWED` allowlist, and each needs a body read before it can leave (FA-76).
    **The trap:** the census first treated the journal six (`GetJournalSize`, `GetJournalEntry`, `SetJournalEntry`,
    `updateJournalNote`, with `GetGameVar`/`SetGlobal` beside them) as redundant and deleted them, which broke
    `hud-entergame.test.js:816` — the editor stores its entry through `SetJournalEntry` and the host member is what
    repaints the page (`bg2/GUIJRNL.py:118–122`, `:179–260` against the module façade, not `guiScriptSvc ()`). They
    are restored and recorded as FA-77 (`disproven`); a name is not a forward until its body says so. Pins:
    `apps/game/host-facade-shadow.test.js` (the census fails on any new overlap), `hud-entergame.test.js`,
    `save-window.test.js`.

57. **r2110 — ten bindings read the area resref as the map.**
    Removing r2109's journal/map host members exposed what they had been covering. `Game::CurrentArea` is
    the area **resref** (`Game.h:266`); upstream's `GET_MAP ()` is `GetCurrentArea ()` — the `Map`. Ten
    bindings read `gs.game?.currentArea` as if it were the map (findInfoPoint, SetGlobal's MYAREA sender,
    RevealArea, ExploreArea, StealFailed's owner lookup, SetMapDoor, SetMapnote, SetMapAnimation,
    ApplySpell's caster, LoadRighthandStore), so under a real game each failed its `?.` guard and refused;
    only `apps/game`'s inline `RevealArea`/`SetMapnote` copies did the work, which is the host stand-in
    rule 13 forbids. They call `getCurrentArea ()` now, and the two unit suites that had pinned the wrong
    accessor keep `currentArea` a string in their fakes and expose `getCurrentArea ()`. The failing
    assertion that proved it: `hud-entergame.test.js`'s BG2:EE map-note editor (`0 !== 1` — the note never
    reached the ARE), green after the fix (FA-78).
    Two more defects fell out of the same read. `SetJournalEntry` had no `core->UpdateString` allocator
    (`GUIScript.cpp:5104–5108`), so a bag whose member was the binding dropped every note the journal
    editor stores — masked by the host member until r2109 removed it (FA-79; the binding threads the
    facade's `createString`, `:5525–5534`). `LoadRighthandStore` ignored its own argument and read a
    `TextScreen` off the resref string (`:6677–6692`); it loads the store it is asked for and saves the
    replaced one through `gameData.saveStore` (FA-80).
    Hardening in the same round: the facade's `game` member was a **snapshot** taken when the literal was
    built (the shorthand `game,`), so a facade constructed before `StartGame`/`LoadGame` pinned `null` for
    all 55 `gs.game` reads; it is a getter over `gameRef` now, like `getGame ()`. Host bag: eight
    duplicates deleted (RevealArea, SetMapnote, GetGameVar, SetGlobal, GetJournalSize, GetJournalEntry,
    SetJournalEntry, updateJournalNote); the shadow census's `SHADOWED` list is 32 → **24**, with
    `gs`/`game` deliberately kept there (the same literal is the `guiHooks.windowServices` hook bag, which
    is not spread over the facade). Pins: `r2110-journal-binding.test.js` (new, three cases),
    `r1720-python-bindings-gui.test.js`, `r2089-applyspell-binding.test.js` APPLY-3, `hud-entergame.test.js`.

58. **r2111 — the shadow queue empties: nineteen more host duplicates, and a harness that bound the hook bag.**
    The rest of r2109's census queue was the camelCase seam family on both bags: `canLevelUp, createString,
displayString, gamePause, gameSwapPCs, getFont, getGUIFlags, getOption, getScrollbarTemplate, getSpell,
getSystemVariable, getVar, playSound, setFullScreen, setOption, setTimedEvent, setToken, setVar,
toggleRevealDetails` — **19 members, each one a second copy of a facade binding** (mostly `<eng.x>` or
    `eng.guiScript.<x>` forwards, a few (`getGUIFlags`, `getSpell`, `getOption`) byte-identical to the facade's
    body). All deleted; the two dead host locals that fed them (`gamePause`, `getSystemVariable`) went with them.
    The census's `SHADOWED` list is **24 → 5**: `gs`, `game` (the same literal is `guiHooks.windowServices`, which
    is not spread over the facade), `loadWindow` and `saveConfig` (the facade's own injection points) and
    `loadGame` (the browser reload boundary). The engine-facing consequence is the point of the round: a
    GUI script that read `svc.getVar(...)`/`svc.setVar(...)`/`svc.canLevelUp(...)` off the _host_ member now
    reads the engine's binding, so the host no longer carries a second law for vars, options, sounds, screen
    mode or level-up.
    One test fell out of it and it is the round's lesson: `gui-dualclass.test.js` bound
    `eng.guiHooks.windowServices` — the raw hook bag — as if it were the bag the scripts get, which is
    `{ ...eng.guiScriptSvc (), ...hostWindowServices }` (`gui-window.js:641`, `:614`). It only worked while the
    host duplicated those bindings; with the forward gone, `svc.getVar` was `undefined` and the chain's modal
    focus check failed (`5 !== 7`). The test builds the production bag now (FA-81). Pins:
    `apps/game/host-facade-shadow.test.js` (5-name allowlist), `gui-dualclass.test.js`, `hud-entergame.test.js`,
    `save-window.test.js`.

59. **r2112 — verification round: a clean boot, a green classic gate, and the lessons refresh (r2102–r2111).**
    No engine change; the round exists to prove the previous three and to pay rule 17's debt.
    (a) A BG2:EE boot probe (`grb-tmp/r2112-boot-warnings.mjs`, not in the tree) printed **61 log
    lines at campaign load, of which exactly four are script-table setup diagnostics** — the four
    are pinned verbatim in `packages/engine/test/ee-real-data.test.js:519–524` and explained in
    `r2065-script-bindings-census.test.js`, while the 61-line total is a boot observation a reader
    can reprint only by booting BG2:EE through `npm run dev` and counting `mainLogger` lines. The
    four are `Couldn't assign function to action: 37 followpath`, `… override action: 93 leaveareaname`, `… 399 applyspellpointres` ×2 — and every one is
    upstream's own: `Actions.cpp` binds none of the three and `SetupOverrideActions` emits the same text
    (`GameScript.cpp:1610–1615`). All four are filed in the ledger (FA-82a, `found-issues-archive.md`), so the ledger is
    accurate. (b) The classic gate (`npm run test:data`) is **8294 passed, 0 failed, 0 skipped** — the
    r2109–r2111 binding work holds on classic BG2 data, not only on EE (FA-82b). (c) `lessons-learned.md`
    gained its "Round refresh (r2102–r2111)" with the three generic families those rounds produced: the
    accessor-name-is-not-its-type trap (`currentArea` resref vs `getCurrentArea ()` Map, with the test rule
    that a fake keeps the field's real type), the one-literal-two-roles trap (a bag that is both the scripts'
    spread source and the engine's hook bag, so a "duplicate" may be the only supplier in the other role),
    and the census-parser rule (teach it `get/set`, assert a floor on what it matched). Probe output stays in
    `grb-tmp/`; the pins are the four test files named in items 57–58 plus the classic gate.

60. **r2113 — the live CHU audit was binding the hook bag; the PLT/alias noise is upstream's (FA-83, FA-84).**
    `npm run chu:live` — the audit that opens the real panels through the ported scripts, renders them and
    clicks every control — exited 1 with `inventory FAILED: svc.getFont is not a function`: the tool bound
    `engine.guiHooks.windowServices` (the **hook** bag) as the script bag, exactly r2111's FA-81 shape one
    layer out. It had been green because the host duplicated 24 facade bindings; the moment r2111 deleted the
    camelCase `getFont` forward, the one panel that draws the paperdoll and the encumbrance numbers dropped
    out of the audit silently. The tool builds `{ ...engine.guiScriptSvc (), ...engine.guiHooks.windowServices }`
    now (its own comment says which bag is which), and the census test grew a second case that **scans
    `tools/*.mjs`** for the direct assignment — mutation-checked: restoring the old line fails the test with
    the message naming the tool (FA-83). All seven panels audit with `EXIT=0`: inventory 75 controls/18
    clicked, records 45/39, journal 13/13, mage 53/53, priest 51/51, map 6/6, options 12/6 — the first time
    the inventory panel has been inside that sweep.
    The same run prints 101 warning/error lines; two families were unknown to `known-issues.md` and are now
    recorded there with evidence (FA-84): the four `PLT plt:<ref> … Invalid PLT header` lines are **data**
    (BG2:EE's `data/PaperDol.bif` stores the `pdolls.2da` PLTs as `BAMCV1` streams, and `BAMCV1` is
    decompressed only by `BAMImporter` — `PLTImporter` has no compressed branch either upstream; this
    install's own `GemRB.log` shows its VFS not resolving the refs at all), and the two alias lines are the
    rule-12 face of `ScriptEngine`'s duplicate-ref refusal, which upstream performs silently. Nothing was
    fixed because nothing diverges: `Button_SetPLT` takes the paperdoll-BAM branch in both engines
    (`GUIScript.cpp:3474–3479`). The remaining 95 lines were already accepted entries (`Bad signature`,
    `KeyMap: Ignoring key a`, the scrollbar template, the search-path misses).

61. **r2114 — the rule-12 census: 145 catches, one silent EACCES (FA-85).**
    Rule 12 ("no silent failures") had no instrument, only discipline. This round built one: a census
    that walks every non-test `.js` under `packages/engine/src`, `apps/game`, `packages/platform-node` and
    `packages/platform-web`, strips comments (so a comment saying "rule 12" cannot satisfy it), matches each
    `catch` body's braces quote-aware, and asks whether the body logs, refuses or rethrows — `Log`/`logData`/
    `logTo`, an injected `log`/`logger` hook, `scriptError`, `warnOnce`, `console.*`, a `throw`, or one of the
    documented forwarding helpers. **145 blocks, 140 report, 5 are deliberate** (the formatter that cannot log
    through itself, the decoder-label fallback whose caller reports once, `Interface`'s `failed()` forward, and
    the host's own log-console storage pair) — a shrink-only allowlist keyed by `path#ordinal` so a line shift
    does not churn it while an inserted catch does.
    One real defect fell out: the Node adapter's `userProfilePath ()` caught _every_ `statSync` failure and
    answered `false`, so an `EACCES`/`EIO` on `~/Documents` read exactly like "no such folder" — the VFS fell
    through to the next candidate in silence and the EE `characters/`/`portraits/`/`sounds/`/`override/` folders
    vanished from the save path (`VFS.cpp:523–560`). The catch names the folder and the errno at debug level now.
    Pins: `r2114-rule12-catches.test.js` (non-vacuity floor `> 100` catches, the shrink-only allowlist, and the
    stale-entry check that fails when a fixed block is still listed) — mutation-checked by silencing a
    `GameData` log, which fails the test, and restoring it, which passes. FA-85.

62. **r2115 — rule 14 to zero warnings, and rule 21 gets a census (FA-86).**
    Two hard rules had no instrument. Rule 14's checker (`scripts/engine-purity.mjs`) had carried the same two
    warnings since r2108 — `boot.js`'s `PlaySound` comment said "the browser has no SDL mixer" and `Console.js`'s
    evaluator doc said "a browser CSP that refuses `new Function`" — both ported _by this sweep_, which is the
    point: the checker works, and the prose slips back in when the round is busy. Both now say "the host" and the
    checker reports **0 errors, 0 host-vocabulary warnings in 505 engine files**. Rule 21's loop census:
    `r2115-bounded-loops.test.js` finds every `while (true)` / `for (;;)` with a block body (comment-stripped,
    quote-aware brace matching, `path#ordinal` keys) and fails on one whose body never leaves. The port has
    **19**, and all 19 escape through a data condition — a `readLine` at EOF, an index past the end, the
    `MAX_ACTIONS_PER_TICK` budget (`Scriptable.ProcessActions`), the one-shot PVRZ decompress retry — so the
    shrink-only allowlist is **empty**. The test says what it cannot prove (that the escape is _reachable_) so the
    next reader knows a flag is a question, not a verdict; non-vacuity floor 15; mutation-checked by adding a
    scratch `while (true) { i++; }` file, which fails it.

63. **r2116 — the known-issues contract becomes a test (FA-87).**
    [`known-issues.md`](verification/known-issues.md) opens by promising that "if a log line matches an entry here, it is
    accepted" — which made the whole file a hand-maintained exemption list with nothing checking it. This round
    turned the promise into an instrument, the same move r2114/r2115 made for rules 12 and 14. A real BG2:EE
    campaign-template boot prints **61 log lines, 25 of them warning/error**; 24 matched an accepted family and the
    25th was the accepted _audio_ line's unlisted twin — `Core: No Video Driver Available (headless harness).`, the
    other half of the r1625 headless pair — so the doc gained a row and the test would have caught the gap.
    `r2116-known-log-lines.test.js` boots the install, rebuilds each message through the logger's
    `(owner, "{}", message)` contract, and asserts three things a looser check could miss: every warning/error
    matches an accepted family (**nothing new is ignored**), every family still appears (**a fixed code path drops
    its row instead of lingering in the doc**), and each family's text is still present in `known-issues.md`
    (**the doc and the code cannot drift apart**). Mutation-checked by adding a `Core r2116 mutation line` warning
    to boot, which fails the test naming that line; restored byte-identical afterwards.

64. **r2117 — license hygiene gets a checker (FA-88).**
    Rule 2 says "GPL-2.0-or-later everywhere", and nothing checked it. The census found **83 source files
    with no identifier at all** — the archived trees, the vendored GemRB tables under
    `packages/engine/src/data/`, `apps/cli/index.js`, and 60-odd engine tests — plus **21 whose identifier was
    glued to the tail of a prose line** (the last sentence of a port note running straight into
    `SPDX-License-Identifier: …`), the trace of a tool that appended the line without a leading newline. The
    cause of the first half is `port-files.mjs`: it seeds the identifier when it _creates_ a mirror (`:105`)
    and preserves one that exists (`:190`), but it never repairs a file that has none, so anything authored by
    hand stayed headerless forever. All 104 are fixed (identifier inserted, glued lines split back into prose
    and header), and `scripts/check-license-headers.mjs` now enforces the rule inside `npm run check`: every
    `.js`/`.mjs` outside the data/vendor/throwaway trees — `_archive_/` included, since it is committed GPL
    code — must carry `GPL-2.0-or-later` in its first 120 lines, with a 1 900-file non-vacuity floor and **no
    allowlist**. Where the line sits is deliberately free (first line, after a shebang, after the generated
    GemRB metadata block, or inside a port note): 52 files keep it in their port note and reordering them would
    churn more than it proves. Pinned by `check-license-headers.test.js` — eight cases covering every accepted
    placement plus missing, truncated, wrong-license, glued, skip-tree and broken-walk — and mutation-checked by
    dropping a headerless module into `packages/engine/src`, which fails `npm run check` naming that file.

65. **r2118 — rule 8 gets a floor: no engine module with a body is unloaded (FA-89).**
    Rule 8 ("every ported piece gets a unit test") had no instrument either. `scripts/check-test-pins.mjs` builds
    the import graph from every `*.test.js` in the repository — **1 213 files** — and asks, per engine module,
    whether the suite loads it: **452 of 505** are reached, and the remaining **53 are exactly the 53 comment-only
    counterparts** the ledger creates for a `replaced`/`seam` disposition or a moved target (`core/Callback.js` for
    `std::function`, `plugins/FXOpcodes/FXOpcodes.js` whose body lives in `handlers.js`). So
    `reached + counterpart = modules`, with no third bucket, and the exemption is measured — a module is exempt
    only when a comment-and-blank stripper leaves its body empty, never because it is merely unimported.
    The guard states its own limit in the header: loading is not asserting, since a test that boots `Game.js`
    transitively loads 300 modules without pinning each. It is the floor that was missing — a module nothing
    imports cannot be exercised by any assertion at all — and it closes the hole rule 8 shipped with. Non-vacuity
    floors (500 modules / 1 100 tests / 440 reached), a throwing walk for a missing engine tree, and no allowlist;
    mutation-checked by dropping a three-line `__mutation-unpinned.js` into `packages/engine/src/core`, which fails
    the guard naming the file and its size. Two known blind spots are written down rather than hidden: a module
    loaded through a computed `import(path)` is invisible to a static graph (none is today), and a specifier
    quoted inside a trailing comment could add a phantom edge.

66. **r2119 — the found-issues ledger gets a guard, and four stale rows fall out (FA-23 closed, ST-6/ST-8/ST-10).**
    Rule 18 ("record every finding, move fixed rows to the archive") had no instrument, and the ledger showed what
    that costs: **FA-23 stayed `open` for eleven rounds after its fix landed** — the svc-facade census closed at
    r2108 when `r2066-svc-names.test.js` emptied its `UNBOUND` allowlist, so the file still told a reader that 43 of
    70 facade names were broken — and **ST-10, ST-6 and ST-8 each carried an `open` row beside their own `fixed
r1920` row**, the same Id asserting two opposite things in one file.
    `scripts/check-found-issues.mjs` now runs in `npm run check` and fails three bookkeeping faults: one Id both
    open and resolved in the live file, an Id still open while the archive records its fix, and an Id resolved twice
    with different dispositions. The status is read from the **last** cell, not the sixth, because findings quote
    code containing `|` (`Flags & SF_HOSTILE || …`) and a positional split lies about the columns; vocabulary is
    deliberately unchecked (statuses carry prose such as "`open` (blocked: needs IWD2 data)"), with the counts
    printed so a shrinking corpus stays visible. Cleaning up took the live file from 315 rows to **306** (12 open,
    245 fixed) and the archive from 123 to **130**, FA-23's section moving wholesale with its fix record.
    Pinned by `check-found-issues.test.js` (8 cases, including the pipe-in-a-cell regression) and mutation-checked by
    re-opening ST-10 in the real ledger, which fails the guard naming the Id. Next target: the **245 `fixed` rows
    still in the live file** — rule 18 wants them archived, and now that the guard exists the move can be done
    section by section without fear of losing a record.

67. **r2120 — RS-6: `SetFlags` is SET, not OR (the last store-sweep leftover).**
    `GemRB_View_SetFlags` parses `"OI|i"` into `BitOp Operation = BitOp::SET`
    (`GUIScript.cpp:2290–2297`) and its own doc block says "the bit operation to use, defaults to SET"
    (`:2280`), so upstream's `SetFlags (IE_GUI_TEXTAREA_AUTOSCROLL)` **replaces** the authored CHU flag word.
    Two port sites passed `BitOp.OR` instead — `Console.js`'s output area (`Console.py:29`) and
    `MessageWindow.js`'s pane (`MessageWindow.py:28–29`) — so a CHU record that authored another text-area bit
    kept it, and Console.py's area could end up editable or non-scrolling depending on the record.
    Both are SET now. The pin is honest about what it can reach: `r2120-setflags-set-law.test.js` drives the real
    `bindMessageWindow` with a view-shaped double and asserts the op and mask it hands the area; for the console
    the call sits behind the window factory and a full control tree — faking that tree would pin the fake, so the
    test reads the call from the source and says so, while the _semantics_ it depends on are pinned behaviourally
    on the message pane. Mutation-checked both ways: flipping either site back to `BitOp.OR` fails the pin.
    RS-6 was the last open row of the r1923 store sweep, so that whole section moved to the archive with it.

68. **r2121 — ST-21: the identify charge is the GUI's aggregate total, not a per-item debit.**
    Upstream splits the law in two, and the port had both halves on the wrong side. `ChangeStoreItem (pc, slot,
SHOP_ID)` reaches `StoreActionFlags::ID`, whose only work is `si->Flags |= IE_INV_ITEM_IDENTIFIED;
res = ASI_SUCCESS` (`GUIScript.cpp:7541–7552`) — **no gold**. The money is `IdentifyPressed`'s: it computes
    `EndGold = GameGetPartyGold() - Store['IDPrice'] * len(toID)` before the loop, refuses only when that total is
    negative, and assigns the absolute total **inside** the loop (`GemRB.GameSetPartyGold (EndGold)`,
    `GUISTORE.py:1471,1481`). So the debit is `IDPrice × selected`, not `IDPrice × succeeded`, and a refused
    transfer is still paid for. The port debited per item inside `StoreSession.identify` (with its own gold gate)
    and the GUI skipped failed slots, which made a failing transfer free.
    `StoreSession.identify` now mirrors the C++ arm exactly (mark, no gold, no price gate) and `identifyPressed`
    assigns `svc.game.partyGold = endGold` at the end of every loop iteration, logging an ERROR if there is no game
    to charge. Pinned by `r2121-identify-charge-law.test.js`: a fixture session moves no gold for one item or for
    several, and the GUI's assignment is read from the source because the closure needs the CHU window tree — the
    test says so rather than faking it. Mutation-checked both ways (re-adding the session debit, dropping the
    assignment) → 3/3 red. The pre-existing `store-session.test.js` assertion that pinned the per-item debit was
    rewritten to the new law and its title no longer claims identify charges gold.

69. **r2122 — FM-1: the action bar reads the one spell list (and casts what it decodes).**
    The action bar carried a private `getUsableMemorizedSpells` that diverged three ways: `NonHostile` was hard-wired
    to 0 instead of `!(Flags & SF_HOSTILE) && !ContainsDamageOpcode()` (`GUIScript.cpp:8379`); the index was the raw
    `spellinfo` position instead of the `+ 1000 * (1 << BookType)` encoding `SpellPressed` decodes
    (`Spellbook.py:310`, `ActionsWindow.py:1142–1144`); and its lookup matched `(type, level, resref)` while
    `GetSpelldataIndex` uses `FindSpellInfo`'s per-type offset (`Spellbook.cpp:1006–1023`). With a gap in the vector
    the three agreed by accident only while every row sat at its level's first slot — so a memorized spell could cast
    the wrong index.
    The private copy and its `spellDataIndex` scan are gone; the painter reads the canonical list and maps the Python
    keys in one place (`toActionBarSpell`), and `spellPressed(encoded)` performs upstream's decode
    (`Type = Spell // 1000; Spell = Spell % 1000`), with the spontaneous-cast path re-encoding its returned index.
    Pinned by `r2122-actionbar-spellindex.test.js`, which builds the gap the law is about: a real `Spellbook` whose
    `spellinfo` has a priest row between two mage rows, so the raw slot (2) and the per-type index (1) differ and the
    encoded `1001` decodes to 1; plus the two-part `NonHostile` test and a source check that no second spell-list law
    or bare `spellPressed(pc, spell.type, …)` call survives. Mutation-checked by dropping the offset or the
    `NonHostile` expression (2 of 3 red). The real BG2:EE action bar still casts through `gui-spellbar.test.js`
    (5/5), which is the check that the refactor did not just move the bug.

70. **r2123 — GUI-15 fixed, and the rule-17 refresh (r2112–r2122).**
    `ContainsView` answered correctly only by accident: the port had neither of the oracle's leading tests, so a null
    view was refused by the recursion bottoming out rather than by `View.cpp:536–538`, and asking about a direct child
    descended into it instead of matching at `:545–547`. Both are in place and pinned behaviourally — the test's child
    double throws if it is ever descended into, so the fast path is observable rather than assumed.
    The round also carried rule 17's refresh for the eleven commits since r2112, and the families are all **meta**: a
    probe that "repairs" what it cannot parse destroys the thing it measures (the 600-byte window that made fourteen
    headers look truncated and the repair that clobbered 121 files); a test can pin the bug (`store-session.test.js`
    asserting the per-item identify debit that ST-21 called a divergence); an instrument needs a non-vacuity floor, a
    stated limit and a mutation check, or it is decoration (the test-floor guard's first version reported 0 of 505
    modules loaded); and a source assertion must match the statement, not the formatting (biome's import merge broke
    one in the gate). The refresh also records the sharpest one from this round itself: **a pin that passes against the
    pre-fix code pins nothing** — r2123's first `containsView` test did exactly that, so the check is now "revert the
    fix and watch the new pin go red", written into the file as the only meaningful version of it.

71. **r2124 — UAL-1: the depth census follows a wrapper into the module that owns the law.**
    The census reported `Interface::SanitizeItem` as dropping `MAGICBIT`/`NO_UNDROPPABLE`/`PST_STATE_FLAGS` because it
    measured `Interface.js`'s one-line wrapper (`loc: 1`) instead of the law in `Inventory.js` — `followForwarder` only
    followed a body that was exactly `return name(...)`, and only within the same file. Both gaps are closed: a body
    that is **one call**, with or without `return` (the mutating-wrapper shape), and a callee that lives in another
    module through an `as` alias — `resolveCallee` maps `inventorySanitizeItem` back to `sanitizeItem` in
    `Inventory.js` and returns **that module's scan**, since the depth read has to slice its masked text. `core/Logging/`
    is refused by path: following a wrapper into `log()` would score the logging library's depth as the row's.
    Measured effect, and it is remarkably contained: `Interface::SanitizeItem` 1 → 36 LOC and `core/Interface.cpp`
    49.7% → **50.9%**, with no other file moving. Pinned by four new cases in `scripts/port-depth.test.js` (the import
    map incl. aliases and namespaces, the alias hop, both refusals, and `followForwarder` binding the row to Inventory's
    body) and mutation-checked by disabling the import hop and restoring the `return`-only form (2 red).
    One deliberate handoff: `port-manifest.json` needs `npm run port:ledger` to record 50.9, and this round does not own
    that file. `port-depth --check` reports the drift as report-only, so the gate stays green and the next round that
    holds the manifest refreshes it.

72. **r2125 — the classic gate is green, and LB-1 closes on measurement (FA-90).**
    Rule 8 wants `npm run test:data` before a final commit once the EE data is confirmed working; the last run was
    r2112, thirteen commits ago, and those rounds touched the spell bar, the store's identify charge, `ContainsView`
    and the census itself. Re-run: **8 339 passed, 0 failed, 0 skipped** (r2112: 8 294) in 137 s with a **3.43 GiB**
    tree peak against the 4 GiB ceiling — every classic BG2 check still passes on the demo data, so the sweep has not
    regressed the classic path.
    The round also settles **LB-1**, which claimed the hand percentages beside the method census "run 68–99 %" with no
    evidence behind them. That premise is superseded: the ledger now carries the hand `portPercent` **and** the measured
    `depthPercent`, `port-depth --check` fails on drift, and the report prints the measured table (the r1928
    mitigation). Checked across the 25 partial files that carry both: this row's example, `core/Inventory.cpp`, reads
    **99**, not 68; `Container.cpp` was the one genuine correction (82 → 99, r1944); and 24 of the 25 have
    `portPercent ≥ depthPercent`, which is the intended direction — completeness is a claim ahead of body depth.
    The single exception is a real invariant violation and is now its own row: **FA-90**, `IWDOpcodes.cpp` at 50.0
    against a measured 50.8, whose census backs the measurement (all 113 rows resolve, no stubs). The fix is
    `portPercent: 50 → 51` on the next ledger run, left open because this round does not own `port-manifest.json`.

73. **r2154 — ST-20 was never blocked, and its premise was wrong twice.**
    `found-issues.md` had carried "IWD1/IWD2 identify rows get `SetSprites ("GUISTMSC", 0,1,2,0,3)`; `Button` has no
    `SetSprites` port yet, so this waits for the IWD CHU sprite pack" since the store panes were read. Both halves are
    false: `SetSprites` is not a `Button` method upstream at all — it is the `Button_SetSprites` binding, and the port has
    had `setSprites` (`plugins/GUIScript/GUIScript.js:1460`) since the GUI-script work, with two live callers
    (`iwd2/GUIINV.js:260`, `GUIOPTControls.js:73`) — and the oracle span was the _price label_, while the law sits in the
    `for i in range (ItemButtonCount)` loop at `GUISTORE.py:503–508`. What actually blocked the row was imaginary: the
    sprite **data** needs an IWD install, the **law** does not.
    `bindStoreIdentifyWindow` now calls `setSprites(svc.gs, button, "GUISTMSC", 0, 1, 2, 0, 3)` between the `Index`
    VarAssoc and `SetupBorders` — upstream's order (`:505` → `:507–508` → `:510`) — and the pane's one pin file gained
    both directions: an IWD/HOW/IWD2 loop with a fixture `gameData` that hands back distinguishable frames (proves the
    call, its five frame/cycle arguments and the per-family row count) and a BG2/bg2ee/bgee/PST/pstee loop proving no
    frame is ever requested. Mutation-checked by deletion (1 red) and restore (7 green).
    **The transferable rule:** a row that says "waits for <data>" deserves one grep before it is believed. Here the
    claimed missing port was a _binding_, not a method, so a `Button.h`/`Button.cpp` grep found nothing and the row
    read as blocked for eleven rounds; grepping the _name the note used_ (`SetSprites`) across the whole tree found two
    live callers in a second. And the same read corrected the cite: a `:499–500` span that pointed at the price label
    while the loop that carries the law is four lines further down.
74. **r2155 — rule 12 stops being a reading habit and gets an instrument (SF-1, SF-2).** Rule 12 ("no silent failures") was the last hard owner rule with no mechanical check: it was kept by whoever remembered to care. The sweep that closed that gap walked **every `catch` in the user-facing trees** — `packages/engine/src`, the three platform packages and `apps/game`, 561 files — and found **145 catch bodies**, of which **two** were silent in the rule's own sense and **four** were the reporter itself. Both silent ones are fixed: `apps/game/main.js`'s game-copy path painted "copy failed" in the status bar and told the console nothing (a storage-full or permission failure left no diagnostic anywhere), and `apps/game/lab.js`'s action runner did the same for every failed debug action while also being unable to distinguish an aborted run from a broken one. `scripts/check-catch-logs.mjs` now enforces the rule in `npm run check`: a catch body must **log** (any callee whose name carries a log/warn/error/fail/report word, or a call on such a receiver — `logger.once?.`, `mainLogger.event`, `this.log?.`), **rethrow**, or carry a **`rule 12: exempt`** comment saying why it cannot report. The marker must say `exempt` because the first version read `rule 12:` and exempted the guard's own fix comment; the suite pins that, along with comment/string masking, nested braces, the status-bar-only shape and the rethrow shape. The guard is a _floor_, not a proof of good messages — the header says so, the same way `check-found-issues` checks bookkeeping rather than truth.
75. **r2156 — the refusal half of rule 12, and eleven refusals GemRB reports silently (SF-3, SF-4).** `check-catch-logs` (item 74) covers caught exceptions; `return GEM_ERROR` is the other half of "every failure is logged", and it took a second instrument: `scripts/check-refusal-logs.mjs`, 37 sites in 494 engine files, reviewed by reading once. The first rule was function-level ("the function logs somewhere") and the mutation check exposed it as decoration — deleting the `OpenArchive: cannot open` line still passed because a sibling branch logged — so the shipped rule is the **innermost block** that holds the return, or a `rule 12: exempt` marker on the function; measured on the tree at 37 sites, 1 exempt, 0 unlogged. It found eleven upstream-silent refusals, all fixed as marked port additions: `SaveGameAREExtractor.copyRetainedAREs`/`extractByEntry` (three — the restore-an-area path) and `BIFImporter.openArchive`/`readBIF` (seven — an unopenable archive, five different ways). Two behavioural pins were added beside the log lines (`batch31-savegameareextractor.test.js`, `bif.test.js`), because a log nobody can observe is not a pin.
76. **r2157 — rule 21's loop half: 20 `while (true)`/`for (;;)` loops read, all sound, all now annotated (SF-5).** Rule 21 has two halves; the memory half has `mem-guard`, the loop half had nothing. The tree holds exactly **20** unbounded-looking loops — `while (true)`/`for (;;)`, count taken by grep and confirmed by the guard — and this round read every one: no `break`-less body, no index that fails to advance, no cap that can be exceeded. The arguments are ordinary and worth writing down once each: stream EOF (`Interface.streamText`, `ParseBCS`, `StatTriggerLinks`' ini trigger, `2DAImporter` ×2, `OGGReader.nextPacket`), an index that advances (`VFS.makeDirectory`, `IniSpawn`'s token walk, `Map.getNextTrap`/`getNextActor`/animation queue, `FXOpcodes`' row walk, `WorldMap`'s 1000-step name sweep), a shrinking rectangle (`TextContainer`'s exclusion trim), a draining list (`DeleteContentsInRect`), an explicit cap (`Scriptable.ProcessActions`' `MAX_ACTIONS_PER_TICK`), a threshold that must rise (`pst/GUIREC`'s level walk, which already stops with a warning on a flat table), a two-pass inflate (`PVRZImporter`), Bresenham's step (`SDL_render`), and upstream's own `goto retry` phase walk (`ScriptedAnimation.updatePhase`). `scripts/check-loop-bounds.mjs` now requires the `bound:` line inside a two-line window above each loop, so the next one arrives reviewed; the window is tight on purpose so a function doc comment cannot stand in.
77. **r2158 — the report's last P0 "remaining" claim, measured (DOC-4), and the rule-17 refresh (Lesson 50).** The P0 row still said _"Remaining: VVC rotated/sequenced subset details (vvc-full, P3) and frame-timing polish."_ Both halves are stale: `vvc-full` was removed from the queue at r1514 as already-complete, and the two bodies the sentence points at were re-read here against the oracle — `Draw` (`ScriptedAnimation.cpp:588–649`) matches line for line (every transparency/sequence/mirror flag, the by-value tint multiply, the stencil-mask clear, the light blit) and `UpdatePhase` (`:434–516`) matches the timing machine (the `1000/FrameRate` arithmetic with its truncations, LIGHTSPOT, the forever-`Duration` shift, the `goto retry` walk, the HOLD duration, FREEZE, the HOLD fade), with **6 `Draw` + 11 `UpdatePhase` cases** already pinning them in `r1868-scriptedanimation-bodies.test.js` plus `r1870-scriptedanimation-vvc.test.js`. The fix is a manifest-owned sentence, so it is recorded as **DOC-4** with the replacement text, the same handoff as FA-90. The round also did the rule-17 refresh for r2149–r2157: **Lesson 50** — a guard is only as good as the mutation that proves it (the marker that exempted its own fix, the function-level rule that hid a branch-level defect, the three-line window that let a function's doc comment answer for the loop, and "waits for data" as a claim about a _name_).
78. **r2159 — the specs are checked against the oracle, and 21 of their cites were unresolvable (DOC-5).** Rule 10 makes `docs/engine/mechanics/` the law ("later work cites the docs and must not re-read upstream C++ for questions the docs already answer"), which only holds if a spec's cite can be opened. `check-oracle-cites` deliberately skips `docs/` — the decision log and audit reports must record history as it stood — so nothing was checking the one doc tree read as instructions. `scripts/check-spec-cites.mjs` now does: **2 630 cites in 55 spec files**, resolving each against the vendored oracle by basename (any same-named candidate may satisfy the span, because `GUIJRNL.py` exists in two GUIScripts dirs) and requiring a named directory to match as a path suffix. It found **21**, in two shapes worth naming: a path remembered rather than looked up (`core/Game/Game.cpp`, `core/View.cpp`, `Scriptable/Actions.cpp`, `plugins/CreImporter/…`, and `misc/Globals.h` for constants that live in `core/Interface.cpp:908–909`), and a span overrunning its file by a few lines (`GUIAnimation.cpp:14–95` in 84, `Tooltip.cpp:109–130` in 128, `SAVImporter.cpp:83–132` in 128). Every replacement span was re-read in the oracle first — `CheckPartyBanter` really does close at 2543, and `Game::GetMap` starts at 677. The guard is in `npm run check`; its tree test fails if fewer than 2 500 cites parse, so a broken regex cannot report clean.
79. **r2160 — the ledger gets shorter: 78 all-fixed sections archived, and a three-way id collision settled.** Rule 18 wants the open file short ("so the open file stays short"), and r2119 named the next target — the fixed rows still in the live file — once the guard existed to make the move safe. Done here: **78 sections that contain no `open` row (1 203 lines) moved verbatim to `found-issues-archive.md`**, taking the live file from 320 sections / 5 055 lines to **242 / 3 889** while the guard stayed green (live 153 rows: 6 open, 119 fixed; archive 291). Moving them exposed what the live file could not: **three findings had shared the id `ST-2`** — the Actor stat-index row, the store heal-sound row and the `currentareais` row that was disproven — and once two of them sat in the archive the guard's "resolved twice with different dispositions" rule fired. The two that no other doc cites by id were renumbered **ST-22** and **ST-23**, each row carrying the note; `ST-2` stays with `currentareais`, which the plan and `decisions.md` name. The guard's floors moved with the file (200/90 → 145/270) and its test now reads them from the guard instead of hard-coding, so the next migration cannot silently re-open the question.
80. **r2161 — the movies get a spec: ported, pinned, and until now undocumented (DOC-6).** Measuring spec coverage against the oracle's 60 largest must-port `.cpp` files left seven uncited — and the movie subsystem was the only one of them that is fully ported: `MoviePlayer`, `MVEPlayer` + its three decoders, `BIKPlayer` + its seven helpers, 3 000+ lines whose law lived only in the source. AGENTS.md parks movies ("Skipped for now"), which is exactly how a subsystem ends up ported but undocumented. The read against the oracle found **no divergence** — the `MoviePlayer` member law, the blocking `Play` loop (centred video buffer, the 50-row `DISPLAY_ALPHA` subtitle buffer, `DecodeFrame`→`Stop()`, the `SwapBuffers` gate, the subview teardown), `Interface::PlayMovie` (the `mvesnd.2da` override, the music/ambient/speech shutdown, the **three** subtitle variable spellings, `IESubtitles`' palette row, `sound_override`, the cutscene flag restored only if it was not already set, the borderless modal window, `vars.Set`+`SaveConfig`) and both codec families — and the port already refuses upstream's `frameWait == 0` hang as a marked rule-21 addition. [`mechanics/presentation/movies.md`](mechanics/presentation/movies.md) now carries that law, deliberately scoped so codec bitstream internals stay in their own cite-headed files. The new spec's cites went through the r2159 guard, which caught two off-by-one spans (a blank line for the sound override, and a header cite that started one line late) before they landed.
81. **r2162 — a default is behaviour, so the settings struct gets a law and a guard (DOC-7, DOC-8).** `struct CoreSettings` is the aggregate every later subsystem reads — `MaxPartySize` is the party limit the player sees, `CheatFlag` gates the debug keys, `GUIEnhancements` picks the UI variant, `PathfinderThreadsCount` sizes the worker pool — and its **54 defaults are what holds whenever the user's `gemrb.cfg` is silent**, so a drifted constant would be a silent behaviour change. It had no spec and no check. Both now exist: `scripts/check-config-defaults.mjs` parses the oracle's struct (`core/InterfaceConfig.h:37–117`) and the port's constructor (`core/InterfaceConfig.js`) and compares them field by field — **54 oracle fields, 66 in the port, 0 missing, 0 mismatched**, one documented exception (`GemRBPath`, whose upstream default is `GemDataPath()`, i.e. derived from the executable's own location and therefore a host value here) and twelve port-only host/wrapper fields; it exits 0, logs a skip when the oracle checkout is absent, and sits in `npm run check` (alias `check:config`), mutation-checked by dropping the port's `MaxPartySize` to 5 (fails naming the field) and restoring it. [`mechanics/runtime/configuration.md`](mechanics/runtime/configuration.md) writes down the law the guard cannot see: the CFG reader (`#`/blank skip, split on the **first** `=` only, trim), the platform search order, the three consuming lambdas that erase every key they take, and each clamp — `MaxPartySize` to `[1, 10]`, a negative thread count meaning "detect" via `Clamp(hardwareThreads - 1, 2, 8)`, the `immediate`/`queued` whitelist, the `CDn` candidates constructed from `GamePath`, and the `chitin.key` parent probe that lets a config with no `GamePath` still boot. Writing the spec exposed the round's real finding: **nine bare `:NNNN` cites in the port pointed at the wrong lines** (the clamp cited `:175` for `:179`, the demo fallback `:270` for `:272`, `LoadFromStream` `41–70` for `42–73`, …), invisible to `check-oracle-cites` because it requires a `File.cpp:` prefix; all nine plus fourteen spans in the new spec were re-read in the oracle and corrected (DOC-8).
82. **r2163 — a bare `:NNNN` cite is half a citation: 76 spans re-read, and a ratchet so the rest cannot grow (DOC-9, DOC-10).** DOC-8 found nine bare spans pointing at the wrong lines in `core/InterfaceConfig.js`, and it was a sample, not an accident: measured across the tree, **6 726 bare spans in 505 engine files** carry a citation that `check-oracle-cites` cannot resolve because it requires a `File.cpp:` prefix. A quarter of the citation record was unchecked. `scripts/check-bare-cites.mjs` now attributes each span to an oracle file named where a reader can see it (the same comment run, the module header, the last name before it), requires it to fit in one candidate and to miss the blank lines, and prints the **136** remaining suspects in 52 files. It ships as a ratchet — `--check` fails if the count rises above 136 or if a scan sees fewer than 6 000 spans, mutation-checked by appending a scratch cite past `Store.cpp`'s EOF (137, exit 1) and restoring it. The fix half is `GUIScripts/iwd2/Abilities.js`, re-read span by span: **all 76 were wrong**, and the drift ran both ways inside one file — `+4` through `calcLimits`, `+2…+3` through `rollPress`, `0` then `−1…−4` through `openAbilitiesWindow`, `−13` through `rightPress`, `+1` through `leftPress`, and four headers quoting bodies that end fourteen lines late (`RightPress (149–189)` for `162–187`). That shape — a remembered snapshot, not a constant offset — is why each span was matched by content and why the next family has to be read too; the audit and the backlog list are in [`audit-bare-cites-2026-12-08.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/audits/audit-bare-cites-2026-12-08.md).
83. **r2164 — the second iwd2 family: 74 more bare spans, and the one the instrument cannot judge (DOC-11).** `GUIScripts/iwd2/Enemy.js` was the audit's next-largest family. Re-read span by span against `GUIScripts/iwd2/Enemy.py` (166 lines): all 74 were off, and in the opposite direction from `Abilities.js` — `DisplayRaces` **+2**, the whole of `OpenEnemyWindow` **−3**, the scrollbar trio **−1…−4**, the globals quoted `:19–26` for `15–23`, "nine racial-enemy slots" pointing at a function header (`:25–26`) instead of `22–23`, "the last one never generated" at `:111` instead of `129`, and three headers starting late. One span named the wrong _file_: `MODAL_SHADOW_GRAY` was cited `GUIDefines.py:120` and lives at `218` — a line that is not blank, so the gate passes it and only a reader catches it; that is the instrument's stated limit, now written into the audit report next to the row. Ratchet lowered 136 → **126** in the same commit, as the discovery procedure requires.
84. **r2165 — the audio plugin's cites drift in both directions; 87 spans re-read (DOC-12).** `plugins/SDLAudio/SDLAudio.js` was the audit's second-largest family, and its shape is new: the drift switches sign at the class boundary. `SDLSoundSourceHandle::Enqueue`/`Feed` cited one line **early** (`Mix_VolumeChunk` `:107` for `:108`, `ChannelManager::Request` `:113` for `:114`, `SDL_ConvertAudio` `:239` for `:238`), while `SDLAudioBackend` cited one line **late** (`audioRate` `:328` for `:326`, `Housekeeping` `:350` for `:348`, `Mix_QuickLoad_RAW` `:396` for `:395`). The header's four class-layout ranges were all shifted as well (`SDLSoundBufferHandle` `17–31` for `19–33`, `SDLSoundStreamSourceHandle` `72–94` for `71–92`, `MixCallbackState` `96–104` for `94–101`, `SDLAudioBackend` `106–131` for `103–129`), and two prose notes carried the same numbers into the file header. All 87 re-read against `SDLAudio.cpp` (437 lines) plus `SDLAudio.h` (132 lines); `check-oracle-cites` still resolves the nine named spans. Ratchet 126 → **112**.
85. **r2166 — the movie plugin: 32 spans, two block shifts and a whole-function offset (DOC-13).** `plugins/MVEPlayer/MVEPlayer.js` cited `InitializeVideo` **+4**, `ProcessChunk` **−2**, and `UpdateVideoMode`/`UpdatePalette` off by a _function_ — `readExact(6)` at `:322–325` for `298–301`, the `UpdatePalette` header `333–344` for `309–344`, the colour shifts `:359`–`:362` for `335–338` — 32 spans, all re-read in `MVEPlayer.cpp` (448 lines). The round also checked the one place the guard could mislead: the member-init block cites `MVEPlayer.h:30–44`, not the constructor, and is right where it is. Ratchet 112 → **103**.
86. **r2167 — the audio core: 82 spans, a class-relative off-by-one and a file that was half right (DOC-14).** Four files in one family. `AudioBackend.js` counted each class from `class` where the oracle counts from `class … public:`, so every member was one line late (`STREAM_QUEUE_MIN_SIZE` `:15` for `17`, `AudioBufferFormat` `17–31` for `19–33`, `SoundSourceHandle` `40–57` for `42–59`), with two- and three-line shifts elsewhere — the "one offset per file" hypothesis died here for good. `Ambient.js` was **structural** rather than drifted: the class is `Ambient.h:23–60` (fields `48–59`), the flag macros `16–21` for `13–17`, the getters off by four — and yet its `Ambient.cpp` halves (`GetTotalGain`, `GetTotalInterval`, `GetTotalPitch`) were correct, so a blanket rewrite would have broken them. `PlaybackConfig.h` needed the same class-line correction, and `SpatialMonitor.js`'s three call-site spans were right but **anonymous** (`(:3080)` meaning `Map.cpp:3080`), which is the one defect class the guard cannot flag at all: naming them dropped the span total itself. Ratchet 103 → **89**.
87. **r2168 — the tick loop's own arithmetic, and two more core modules (DOC-15).** `core/Interface.js` cited `Interface.cpp`'s `Main` one line early throughout — `time = GetMilliseconds()` at `:1053` for `1052`, `oneTick` `:1055`, `GameLoop()` `:1058`, `AdvanceTime` `:1061`, `lastGameUpdate = time` `:1062` — and those comments carry the _behavioural_ argument the port uses to justify its tick gate (which clock sample decides a tick, S1-18/r1740), so anyone checking it was reading the wrong side of every line; the same round fixed `InitAudio`'s monitor store (`:1146`→`1149`), the resource-data log (`:1126`→`1129`) and `worldmap = std::move(new_worldmap)` (`:2650`→`2648`). `core/BucketPriorityQueue.js` had the header field block six lines early and `Clear()` four lines early; `GUIScripts/pst/GUIJRNL.js` was correct on the quest page and drifted by sixteen lines on the beast page (`desc0` `284`→`268`, `imageKnown` `286`→`271`, `beastcount` `317`→`300`, the day count `359–365`→`349–351`). Each of the three was re-read whole rather than patched at its three flagged rows. Ratchet 89 → **76**.
88. **r2169 — `Actor.js` had two wrong cites, and the gate had two of its own (DOC-16).** Re-reading `core/Scriptable/Actor.js` produced two real findings (`hitby` `Actor.cpp:4502`→`4501`, `InternalFlags |= IF_ACTIVE` `:4538`→`4539`) and four false suspects the _instrument_ created: `BARE` capped spans at four digits, so `(:11494–11497)` was read as `:1149` — meaning any cite into a file longer than 9 999 lines (`Actor.cpp` is 11 904) was truncated and then "verified" against the wrong line — and `fmt::format("0x{:4X}", …)` parsed as the cite `:4`. Both fixed (`\d{1,5}` plus a `(?![A-Za-z0-9])` boundary) and pinned by two new tests; seven "cites" disappeared with them, so the span total moved 6 723 → 6 716 and the ratchet 76 → **68**. A guard that mis-reads its own population is the failure mode this whole sweep exists to catch, so the fix is recorded as a finding, not a refactor.
89. **r2170 — `boot.js` names its sources, and seven of the seventeen were wrong (DOC-17).** Earlier rounds filed `boot.js` under "attribution noise" and moved on; that was the wrong call, because a bare span whose file is _never named_ cannot be checked by anyone — the noise is the defect. Naming all seventeen found seven wrong cites (`LoadEncoding` `1608–1612`→`1609–1613`, `GetDictionary` `2012–2015`→`2010–2013`, `GetAudioDrv` `1316–1319`→`1319–1322`, `GetResRefFrom2DA` `:2628`→`Interface.cpp:4108`, `GetAudioPlayback().Play` `:498`→`1329`, `GameGetFirstSelectedPC` `5603–5613`→`GUIScript.cpp:5940`, and the "GemRB.cfg has priority" note `:2338`→`2341–2345`), two **port-self references** that looked like oracle cites (`Actor.js:11447`, `Interface.js:4517`), two more instances of the `:1053` tick-sample error r2168 fixed in `Interface.js` (`:1054`, `1060`→`1062`), and a declaration/assignment conflation (`Interface.h:317, :1519`). Ratchet 68 → **52**, and the span total drops with it (6 716 → 6 699) because seventeen bare spans became checkable named ones.
90. **r2171 — the iwd2 spell pages: right head, drifted tail (DOC-18).** `iwd2/Spells.js` (13) is the cleanest demonstration of the family pattern in the whole sweep: `SetupSpellsWindow` matches `Spells.py` line for line down to `:34` and then drifts by two, so the domain `RemoveKnownSpells` sits at `:50` (cited `48`), `LearnAnySpells` at `:51`, `BOOKTYPE` `:54`, `SetNextScript("CharGen7")` `:58` (cited `61` — the drift flips sign inside one function), the level-up hand-off `59–61` (cited `63`) and the `GetPlayerStat` level read `:68` (cited `70`). Because the port was written against a revision whose priest-spell comment block was two lines shorter, the _head_ of every span is where the reader's eye lands, and it was right — which is exactly why a spot check passes and a line-by-line re-read does not. `GUISPL.js` (3) is off by one to three (`SetState(DISABLED)` `:119` for `121`, `GetView("WIN_SPL")` `:302` for `303`, the Cancel button `13727` `:341` for `338`), `Feats.js` (2) by one (`CheckFeatCondition` return `:75`, the plus button's `SetActionInterval` `:297`). Twenty spans re-derived, eight flagged; the two header ranges were recomputed from the `def` lines rather than from the drift. Ratchet 52 → **44**, backlog 33 → 29 files, and the remaining tail is 28 files of one or two rows each behind `core/GUI/GameControl.js` (3, the other session's file — left alone by design).
91. **r2172 — the pst GUI pages: one rebuilt whole, one a stale header, one a two-row survivor (DOC-19).** `pst/Maze.js` was off on **every** one of its 161 spans, by one to three lines, with the offset changing inside single functions (`LoadMazeFrom2da` starts one early and ends three early; `CreateMaze` has the right start, a two-line-short end and a two-line internal drift that deepens to three), so no arithmetic could repair it — the file was re-derived from the oracle and 158 spans corrected in one pass. `pst/NewLife.js` was the inverse: a correct body with a stale header whose first range ran past a 380-line file (`:354–412`) and whose Accept span stopped before `EnterGame`. `pst/FloatMenuWindow.js` hid two rows for eight rounds because `16–21` is in range and lands on the import list, not on the control ids it describes — the guard cannot see a cite that resolves to the wrong thing, which is now the third recorded face of that limit. Ratchet 44 → **39**, backlog 29 → 26 files.
92. **r2173 — five iwd2 chargen pages, and two pointer files whose pointer could not be read (DOC-20).** `iwd2/CharGen5.js` and `CharGen7.js` are three-line re-exports whose only content is a note that the next page consumes the variable, cited as `CharGen9.NextPress :183` / `:201` — a **bare** span, resolved against the 11-line `CharGen5.py`, so it overran and the reader was sent to the wrong file; naming `CharGen9.py:181`/`:197` fixed both. `CharGen3.py` (18 lines) was cited `9–19` with every body cite one line late; `Name.py` matched to `:16` and then fell one behind for the whole control wiring block; `SPPartyFormation.py` had four stale pointer cites (`:18` for the window `:17`, the constants as `:37,41` and `:20,26,30,35`, `mpsave` at `:125` cited `:62`, `Slot` at `:51` cited `:68`). The pass also found `CharGen9.js` and `CharOverview.js` drifting one to five lines across whole blocks — queued as their own rounds instead of half-fixed. Ratchet 39 → **34**, backlog 26 → 24 files.
93. **r2174 — `iwd2/CharGen9.js`: one flagged row, 65 wrong spans (DOC-21).** The guard flagged a single blank landing (`:190`), but re-reading the file found the drift throughout, growing from one line to five and back: the globals `15–19` for `16–20`, `OnLoad` `21–28` for `22–27`, the four bio functions each one early, `BioPress`'s five control blocks three early (revert `:97–99` for `94–96`, … `ShowModal` `:121` for `118`) and `NextPress`'s starting-gold block **five** early (`dice` `:190` for `185`, `Roll` `:200` for `195`) with the reputation block three early and the tail two. 65 spans corrected; the file resolves completely. The lesson recorded in the audit report: a clean guard row means "nothing landed on a blank line", never "the numbers are right" — only the content re-read settles a file. Ratchet 34 → **33**, backlog 24 → 23 files.
94. **r2175 — `iwd2/CharOverview.js`, the shared frame behind every chargen page (DOC-22).** One flagged row, 41 spans corrected. Because every other chargen page calls this module, its one-to-three-line drift was inherited by all of them: the description half of `UpdateOverview` ran one early throughout, the class block three early (`:161–165` for `166–169`), the ability block three early (`:174–182` for `177–186`) and the skills/feats block three early at both ends (`:185–248` for `188–252`). Its globals were cited `18–28`, a range that starts in the **import list** (`22–28` is the state), and the three field comments at the file's tail pointed at `import IDLUCommon`, the `GUIDefines` import and `from ie_stats` while describing the frame window, the text pane and the persistent-button table — the resolves-but-wrong class. The tail drifted the other way (`StartOver`'s buttons two late, `CreatePlayer` `:265` for `266`, `import CharGen9` `:258` for `259`). Ratchet 33 → **32**, backlog 23 → 22 files.
