# GemRB's own test suite — what it covers, and how upstream kept itself honest

Recorded 2026-12-08 (r2175). The question this answers: **can we lean on the oracle's
tests?** No — and the reason is structural, not a judgement on the people who wrote it.
Read this before treating a green upstream test as coverage of our port. Per rule 10 the
dig is done once: cite this page instead of re-reading the CMake wiring and counting
`TEST(` macros again.

All paths are relative to `_blobs_/gemrb-master` unless stated otherwise.

## 1. Credit first

GemRB is a twenty-year volunteer reimplementation of a closed engine, with 47 plugins and
~172k lines in `gemrb/core` + `gemrb/plugins`, maintained without a publisher, a budget or
a QA department. That it runs BG2, IWD2 and PST at all is an achievement of a kind that
few hobby projects reach. The suite described below is a late addition to that record, not
an omission to be sneered at: writing 7k lines of tests around a codebase whose behaviour
is defined by a game you cannot ship is genuinely hard, and they did it anyway, on their
own time.

Everything here is recorded for one purpose: to know what safety net we inherit, and what
we have to build instead.

## 2. What exists

The suite is **opt-in**: `OPTION(USE_TESTS "Enable building and running of tests" OFF)` in
`CMakeLists.txt:64`. `CMakeLists.txt:122–128` finds GoogleTest and enables CTest only when
it is on, and CONTRIBUTING.md:152 states the consequence plainly — "_`make test` will run
the core test suite if you built with googletest installed_". A default build never
compiles or runs a single test.

Two target kinds, both registered with `ADD_TEST`:

| Target                                                          | Files                   | Registration                                            |
| --------------------------------------------------------------- | ----------------------- | ------------------------------------------------------- |
| `Test_gemrb_core`                                               | `gemrb/tests/core/**`   | `gemrb/CMakeLists.txt:201–243`                          |
| `Test_<Plugin>` (6 plugins: 2DA, IDS, INI, BMP, PVRZ, SDLAudio) | `gemrb/tests/<Plugin>/` | `cmake/Helpers.cmake:504–541` (`ADD_GEMRB_PLUGIN_TEST`) |

Size: **20 test sources + 3 headers, 7,430 lines, 233 case declarations** (164 `TEST`,
31 `TEST_F`, 38 `TEST_P` over 10 `INSTANTIATE_TEST_SUITE_P`) against **172,471 lines** of
`gemrb/core` + `gemrb/plugins` — about **4%**, and that ratio is measured today, not across
the project's life.

| Test file                                                             | Cases | What it pins                                                      |
| --------------------------------------------------------------------- | ----- | ----------------------------------------------------------------- |
| `core/Test_PathFinder.cpp`                                            | 95    | terrain pathfinding over ASCII search maps (`SearchMapBuilder.h`) |
| `core/Strings/Test_String.cpp`                                        | 21    | `String`                                                          |
| `core/Test_Movement.cpp`                                              | 20    | movement/orientation                                              |
| `core/System/Test_VFS.cpp`                                            | 19    | VFS, encoding, case folding                                       |
| `2DAImporter/Test_2DAImporter.cpp`                                    | 12    | 2DA parsing                                                       |
| `core/Streams/Test_DataStream.cpp`                                    | 11    | data streams, encrypted streams                                   |
| `INIImporter`, `IDSImporter`, `PVRZImporter`, `BMPImporter`           | 23    | the four parsers                                                  |
| `core/Test_BucketPriorityQueue.cpp`                                   | 8     | the A\* bucket queue                                              |
| `core/Test_Palette.cpp`, `Test_Map.cpp`, `Test_Orient.cpp`            | 10    | colour + map basics                                               |
| `core/Strings/{Test_CString,Test_StringView,Test_UTF8Comparison}.cpp` | 8     | string primitives                                                 |
| `SDLAudio/Test_RingBuffer.cpp`                                        | 4     | audio ring buffer                                                 |
| `core/Test_SaveGame.cpp`, `Test_MurmurHash.cpp`                       | 2     | save/load, hashing                                                |

**What it does not touch:** `Actor`, combat (`GameControl`, `Actor::GetDefense`), the effect
queue and `FXOpcodes`, script execution (`GameScript`/`Actions`/`Triggers`), `Game`, `Area`,
`WindowManager`, CHU/controls, fonts, tooltips, cursors — i.e. every subsystem that carries
the game's behaviour, and every subsystem this port spends its rounds on.

Two rough edges worth knowing before trusting a green run:

- `core/Test_SaveGame.cpp:6` is wrapped in
  `#if defined(USE_OPENGL_BACKEND) || (!defined(__APPLE__) && !defined(WIN32))` under a
  `// FIXME: remove once fixed, this is excluding non-linux build bots` — the save test is
  compiled out precisely where the video driver differs, which is where a port most often
  drifts.
- `core/LiveGameFixture.h` does boot a headless `Interface` on the GPL demo
  (`-c ../../tester.cfg`, `demo/tester.cfg`), which is the most valuable piece of
  infrastructure upstream has: a real engine with real data and no display. It is used by
  exactly one test file (`core/Test_Map.cpp` via `TestGameMap.h`).

**When it arrived.** Every file under `gemrb/tests` carries an
`SPDX-FileCopyrightText` year of 2023 (9), 2024 (6), 2025 (1) or 2026 (7). In `gemrb/core`,
174 of 308 sources/headers still carry **2003**. The suite is a ~2023-onward retrofit onto a
codebase that had been shipping for two decades without one — the clearest possible evidence
that it is not what carried the project.

## 3. How the engine was kept honest instead

Their answer to "how do we know it's right" was not tests. It was the original games, in
the hands of people who had played them for years. CONTRIBUTING.md says so as the _first_
suggested task for a new contributor (:37) — "_try playing a game with GemRB and make note
of any bugs, annoyances or missing features … then report and fix them_" — and names the
method in their own words (:78): "_Some of the biggest progress has been made when power
users tested features in great detail, comparing the original with GemRB behaviour._"

| Mechanism                                                                                                                                                                                                       | Where it lives                                               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **The original binaries are the oracle** — correctness is a side-by-side play session, not an assertion                                                                                                         | CONTRIBUTING.md:37, :78; bug tracker + milestones            |
| **Plugin seams** — 47 shared objects behind the abstract `Plugin` vtable, so a format change cannot break a sibling format                                                                                      | `gemrb/plugins/*`, `core/Plugin.cpp`                         |
| **Data-driven behaviour** — tables in `unhardcoded/`, 2DA overrides in the demo; many "rule fixes" are data edits observable in-game immediately                                                                | `gemrb/unhardcoded/`, `demo/override/*.2da`                  |
| **Scripts are user-editable and hot-reloadable** — Python GUI pages and BCS; a generation of mods doubles as an edge-case corpus                                                                                | `gemrb/GUIScripts/`, `demo/override/*.bcs`                   |
| **Compiler as the net** — warnings are errors unless `DISABLE_WERROR` is set (`CMakeLists.txt:66`), plus `SANITIZE` for ASan/TSan/MSan/UBSan (`CMakeLists.txt:56`) and valgrind helpers with a suppression file | `admin/run.valgrind`, CONTRIBUTING.md:138–145                |
| **Bisect-friendly history** — "_Each commit should compile and run_" (:170), descriptive messages, reformat churn hidden from `git blame`                                                                       | CONTRIBUTING.md "Version tracking", `.git-blame-ignore-revs` |
| **CI builds and boots** — CircleCI configures `-DUSE_TESTS=ON` and runs `make test`; AppVeyor runs `ctest` and then a real boot of the minimal game                                                             | `.circleci/config.yml`, `.appveyor.yml` (`GameType=test`)    |
| **Debt carried in the open** — 382 `FIXME`/`TODO`/`XXX` markers across `core` + `plugins`, plus the tracker                                                                                                     | `gemrb/core`, `gemrb/plugins`                                |

That last CI step is worth reading in full, because it is the project's real end-to-end
test: `gemrb/tests/minimal` + `GameType=test`, whose `GUIScripts/test/Start.py` `OnLoad()`
is exactly `GemRB.Quit()`. "It boots, it finds its data, it does not crash" — then the human
step begins.

## 4. What that model costs, and why it was still right for them

Stated without blame, because the trade was rational for their constraints:

- **Correctness is only observable through a person.** A regression has no red test; it has a
  player noticing, months later, that a spell's projectile is one frame off.
- **Regressions are found at the speed of volunteers.** GemRB bugs that live for years are
  not negligence — they are what "no automated net, part-time hands" produces.
- **The suite is invisible to most builders** (opt-in) and partly excluded per platform, so
  even the coverage that exists is not enforced everywhere.
- **Docs drift with no machine checking them**: CONTRIBUTING.md:142 still points at
  `testing/python.supp`, a path the tree no longer has.
- **But**: for a reimplementation of a game you already own, with hundreds of players willing
  to compare frame by frame, the original binaries are an _excellent_ oracle — richer than any
  unit test could be. Their model fit their situation. It is not a mistake; it is a model that
  depends on a resource.

## 5. What it means for grb-js — succession, not performance

The project exists to preserve a game whose data files are immortal and whose executables are
not. That promise only holds if the engine can be maintained by people who are **not** the
current maintainers: the number of developers who can read 172k lines of C++ and re-derive
Infinity Engine behavior in their heads is small, aging and shrinking, while the number who can
read plain ES modules with JSDoc is large and renewed every year. Preservation for the next
generation is therefore a hand-over problem before it is a technology problem.

GemRB's model leans on the one resource that cannot be handed over: a twenty-year pool of people
who know how the game is _supposed_ to feel, and will spend an evening proving it. A port that
inherits the C++ — and its bug surface — without that crowd inherits the risk with no detection
mechanism, and the successor who changes a spell's timing has no way to learn what else moved. A
test suite is the part of a maintainer's judgment that survives them; that is the whole argument
for the rewrite being test-first rather than merely JavaScript.

So the safety net has to be built in, and that is a design decision, not a jab:

- **Every ported behaviour gets a headless pin** (rule 8) — the unit suite is the law, not
  the e2e/mock layer (rule 8's e2e deferral), and not the oracle's leftovers.
- **A green upstream test says nothing about us.** `Test_PathFinder` passing in C++ tells us
  nothing about `packages/engine/src/core/PathFinder.js`; only our own test does. Passing the
  same input through both implementations is the strong version, and where we can, we do it.
- **Mechanical gates for the things humans forget**: cite freshness
  (`check-oracle-cites.mjs`, `check-spec-cites.mjs`), refusal/loop/gate guards, the memory
  guard (rule 22) — the automated equivalent of "someone will notice".
- **Credit, don't sneer.** GemRB is the oracle and the reason this project is possible at
  all. Recording their maintenance model is how we avoid repeating its limits, not a verdict
  on the volunteers who got us the C++ to port.

## 6. The oracle itself is a depleting asset

The succession argument applies one step further back, and there it is sharper. Our ground truth
is **not** GemRB: GemRB is a derived reading of it. The ground truth is the original executables
running on the hardware and operating systems of their era, in front of a player who remembers
what the result is supposed to look like. Every part of that is expiring at once — 32-bit
support, period GPUs and software renderers, the OSes that will still boot a 1998–2001 binary,
and, the part no archive fixes, the people who can still tell "that feels wrong" from "that is a
bug".

A modern re-release is not a substitute either: BG2:EE changed behaviour on purpose, so where
classic and EE disagree, EE cannot settle what the original did.

The sources therefore stack into three tiers with very different lifetimes:

| Tier  | What it is                                                                        | Lifetime                     | Failure mode                                                                                                        |
| ----- | --------------------------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **1** | the original binaries on period hardware/OS, plus a player who remembers the feel | expiring, unrecoverable      | once gone, a question about the original's behaviour is **unanswerable**                                            |
| **2** | GemRB's C++ (`_blobs_/gemrb-master`, pinned)                                      | durable, readable, greppable | it is a _derived_ reading: right where it agrees with tier 1, wrong where it does not — and it cannot tell us which |
| **3** | our specs (`docs/engine/mechanics/`) + headless pins (`packages/engine/test/`)    | durable, machine-checked     | only as good as what was captured from tiers 1 and 2                                                                |

Three obligations follow, and they are the practical core of this page:

1. **A question settled by tier 1 is recorded the same session, as tier 3.** The observed value
   becomes a literal in a pin, the observation a line in the spec, the bytes a fixture when they
   can be had. A re-ask is not guaranteed: an hour on someone's period machine is a one-time
   resource, not a phone call we can always make.
2. **Prefer the observed value to the derived formula** where they differ. A formula can be
   re-read out of tier 2 forever; "the original dealt 14 at THAC0 8, AC 2, on this seed" can only
   be captured while the box still runs.
3. **Say which tier an answer came from.** A spec line settled by playing the original and one
   settled by reading GemRB are different evidence, and the next reader needs to know which they
   hold — the same discipline as the "verified-clean" convention in
   [`found-issues.md`](../../found-issues.md), applied to sources rather than to subsystems.

Stated plainly about this checkout: it holds a real **BG2:EE** install and the GPL demo, but no
classic 2000-era binary and no period hardware — so tier 1 cannot be consulted here at all, and
EE, being a re-release, cannot settle a classic question. Our real-data contact is EE's own files
driven through our engine (`npm test` runs the EE checks by default) and the demo
(`npm run test:data`). Tier 1 survives in the repo only as _recorded_ evidence — IESDP, community
reports, the original data bytes — plus the memories §3 describes. That is exactly why the pins
are the artifact: they are the part of the oracle that keeps.

## 7. Reproduce

```sh
cd _blobs_/gemrb-master
grep -rhoE '\bTEST(_F|_P)?\(' gemrb/tests --include='*.cpp' | sort | uniq -c   # 164/31/38
find gemrb/tests -name '*.cpp' -o -name '*.h' | xargs wc -l | tail -1          # 7430
find gemrb/core gemrb/plugins -name '*.cpp' -o -name '*.h' | xargs wc -l | tail -1  # 172471
find gemrb/core \( -name '*.cpp' -o -name '*.h' \) | wc -l                     # 308
grep -rl 'SPDX-FileCopyrightText: 2003' gemrb/core | wc -l                     # 174
grep -rhoE 'SPDX-FileCopyrightText: [0-9]{4}' gemrb/tests --include='*.cpp' --include='*.h'
grep -rioE '(FIXME|TODO|XXX)\b' gemrb/core gemrb/plugins --include='*.cpp' --include='*.h' | wc -l  # 382
```
