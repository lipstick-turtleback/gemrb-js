# AGENTS.md — working rules for this project

Guidance for anyone (human or agent) working in this repo: the idea, the
non-negotiable rules, the tech stack, and where the authoritative docs live.
Keep this file current and short; deeper and evolving material lives under
[`docs/`](docs). **Rule numbers are stable** — code, scripts and docs cite
them (`AGENTS.md rule 22`), so never renumber; append new rules at the end.

## What this project is

**GemRB.js** is a pure-JavaScript behavioral reimplementation of the
[GemRB](https://gemrb.org) Infinity Engine runtime. It loads **original,
unconverted** game data on Node.js and the web with one shared engine core.
GemRB (C++) is the **behavioral oracle**: we port behavior and structure, not
code lines. The intent is **preservation** — original data files outlive every
executable, so a portable engine lets these games run anywhere with nothing but
the player's own files (full statement: [README](README.md#why-this-exists--preservation)).

- **A faithful, portable GemRB mirror.** `packages/engine` mirrors GemRB's
  file names, module structure and method names (`engine/src/core/` ↔ GemRB
  `core/`, `engine/src/plugins/` ↔ `plugins/`), and `packages/formats` does the same for the readers of game files. One canonical home per GemRB
  module — no duplicated implementations, no scattered files. The legacy
  `@grb/sim` and the `@grb/core` package are retired (the `_archive_/` tree
  that held the sim, old web UI and e2e was deleted after `26dbfabf`); see [`core-absorption-audit.md`](https://github.com/lipstick-turtleback/gemrb-js/blob/eb7337ec3/docs/engine/archive/core-absorption-audit.md).
- **BG2:EE and BG1:EE.** (owner directive, 2026-12-23; BG1:EE with Siege of Dragonspear since 2026-12-27) IWD:EE comes after them. IWD2
  is being made playable (owner directive, 2027-01-02). PST:EE is deferred: no round is spent on
  it, and what is ported for it stays working. What is special to one
  game goes in its [profile](packages/engine-docs/mechanics/runtime/per-game-corrections.md), never in shared code. The stock game files with
  their normal **CHU UI and UI scripts** are the parity target for all UI/UX,
  cursor, CHU, window-layout and button-behaviour checks; classic BG2 and the
  demo are compatibility references. The engine stays generic (rule 15).
- **Platform code is a closed, thin layer.** Only video, audio, input,
  filesystem and time are platform-specific, implemented by
  `@gemrb-js/platform-node` / `@gemrb-js/platform-web` and the `@gemrb-js/sdl` proxy against
  the engine's contracts (rules 4, 14, 23).

### Reference sources

All live under `_refs_/` (a sibling of the game-data folder `_blobs_/`) — read-only, local only, never edited or shipped.
Which source governs what: [`reference-sources.md`](packages/engine-docs/reference-sources.md).

| Source                                | Authority on                                                     | Cite as                              |
| ------------------------------------- | ---------------------------------------------------------------- | ------------------------------------ |
| `gemrb-master` (GemRB, C++, GPL-2.0)  | **runtime behavior** — wins every behavior dispute               | `core/Scriptable/Scriptable.cpp:187` |
| `NearInfinity-devel` (Java, LGPL-2.1) | resource structs (`src/org/infinity/resource/…`), opcode classes | `NearInfinity: src/org/infinity/…`   |
| `weidu-devel` (OCaml, GPL-2.0)        | format parsers (`src/cre.ml`, …), BCS/BAF grammars               | `WeiDU: src/cre.ml`                  |
| `iesdp-master` (IESDP mirror)         | opcode and field tables                                          | IESDP page                           |

When sources disagree, **GemRB wins for behavior**; the others inform structure.
Record the contest and the winner in [`decisions.md`](docs/engine/decisions.md)
(example: GemRB's signed `ieByteSigned` saves/resists beat IESDP's unsigned labels).

## Non-negotiable rules

Rules are numbered for citation and the numbers never change. By theme:

| Theme                    | Rules                                      |
| ------------------------ | ------------------------------------------ |
| Porting law              | 1, 3, 4, 5, 10, 11, 12, 13, 14, 15, 23, 26 |
| Packages                 | 28                                         |
| Licensing and data       | 2                                          |
| Docs and records         | 7, 17, 18, 20, 25                          |
| Verification and commits | 8, 9, 16, 24, 27                           |
| Memory safety            | 19, 21, 22                                 |
| Host                     | 6                                          |

1. **GemRB parity is design law.** Every ported behavior cites the upstream
   source (`// DisplayMessage.cpp:151` style comments in code). Where we
   knowingly deviate (no Python GUI, a platform boundary, missing feature
   dictionaries), the deviation and its reason are stated in the same comment.

2. **License hygiene.** GPL-2.0-or-later (behavioral port of a GPL
   engine), except in packages of the owner's own code: they may have a license of their own in `package.json`
   and `LICENSE`, and then hold nothing under the GPL (owner directive, 2026-12-26; `npm run check:license`). Game data never enters git: everything under `_blobs_/**` and `_refs_/**` stays
   local; fixtures are synthetic or from GemRB's redistributable GPL demo. Two
   sanctioned free-software exceptions (README "Upstream GemRB"): the committed
   oracle backup `_refs_/gemrb-master.zip`, and GemRB's own `unhardcoded/`
   tables vendored under `packages/engine/src/data/` (provenance in
   `decisions.md`). Four owner-approved exceptions (2026-12-23, the last 2026-12-24), all under
   descriptive names: the reference screenshots in
   [`tests/pictures/originals/`](tests/pictures/originals/README.md), and pictures of this
   engine in [`gallery/`](gallery/README.md) with small copies of a few on the page's welcome screen, `apps/game/previews/` (owner request, 2026-12-27), and short videos of it in
   [`gallery/videos/`](gallery/videos/README.md), and the expected drawings of the picture check in
   [`tests/pictures/approved/`](tests/pictures/approved/README.md).

3. **No TypeScript compilation.** Plain ES modules + JSDoc types. No build
   step for packages; esbuild is only the web host's bundler.

4. **One self-contained, platform-free engine.** `packages/engine` must not
   import `node:*` or browser APIs. The mirror of GemRB has two packages, `engine` and the
   readers it stands on, `formats`; each upstream file has its module in one of them, never a duplicate. Platform code lives only in
   `@gemrb-js/platform-node` / `@gemrb-js/platform-web` / `@gemrb-js/sdl`, injected through the
   engine's contracts. (`npm run check:purity` enforces this and rule 14.)

5. **Engine is model, host is view.** Hosts render engine state
   (`onDisplayString`, `Scriptable.overHead`, the composited window buffers)
   but never mutate it as a side effect and never decide presentation the
   engine owns.

6. **Host DOM ids are the host's own API.** The active host is `apps/game`
   (`#pick #status #stage #view #empty`, …); evolve its ids freely. The old
   `apps/web` id contract was archived with its e2e suite (round 913); e2e is
   re-pinned against `apps/game` only once the core port reaches parity.

7. **Docs ride the code; status lives in ONE place.** When a subsystem lands
   or a design choice is made: update the ledger in `docs/engine/ledger/` (`port-manifest.json`
   active work + `port-manifest.unverified.json` + `port-manifest.done.json`,
   merged/split by `scripts/manifest-io.mjs`), append a dated entry to
   [`decisions.md`](docs/engine/decisions.md), and regenerate the report
   (`npm run port:report` → [`port-status.md`](docs/engine/port-status.md),
   the single source of truth for progress — never hand-edit it). Other docs
   link to the report instead of carrying status tables. `decisions.md` is
   append-only; once it grows past ~500–700 lines, move older entries
   verbatim into [`docs/engine/archive/`](docs/engine/archive/README.md) and
   list them there.

8. **Verify before every commit** (all green, from repo root). A commit needs the tests of what it
   changed and of everything that uses it: `npm run check:changed`. A merge into `main` and a release need
   all of it (owner directive, 2026-12-26: a change of the upscalers must not run the engine's suites):

   ```sh
   npm run test:changed                # the changed projects and all that use them; says what it skips
                                       # (-- --only: without the users, while you work)
   npm test                            # guarded (rule 22): unit + real BG2:EE checks
                                       # (GRB_TEST_EE=1 by default, GRB_TEST_IWDEE=1 where that game is; npm run test:public needs no game data)
   npm run check:fix && npm run check  # biome + prettier + the repo gates (purity, cites,
                                       # spec bare cites, doc commands, pins, ledger,
                                       # catch/refusal logs, loops, doc links…)
   npm run build:web                   # web bundle builds
   npm run test:demo                   # classic BG2 demo checks only (GRB_TEST_DATA=1), kept
                                       # out of npm test; needs _blobs_/bg2-demo/game, else it
                                       # refuses — run it when the demo is present
   npm run test:data                   # the full suite plus the demo checks
   ```

   `npm run check:all` does the first three in one go, side by side, and first moves the `File.js:NN` cites of
   edited files (`npm run cites:shift`); `npm run check:changed` is the same with `test:changed`. `npm run test:files -- <file>…`
   runs single test files with the same guard, and `npm test` in the folder of a package runs that package.

   - **Every ported piece of GemRB functionality gets a unit test** pinning
     its behavior (owner principle, round 275): a port increment is not done
     until its law is exercised headlessly.
   - **E2E is skipped until full code parity** (owner decision, rounds
     233/275). The archived Playwright suites pinned a host layer that keeps
     changing; a faithful engine change that breaks an old e2e pin is not a
     regression, and engine behavior is never "fixed" to satisfy one.
   - The commit message body ends with a `Totals:` line carrying the test
     counts (`Totals: unit X/Y/Z`; append `e2e A/B` only when e2e actually ran).

9. **npm package installs are pre-approved** by the project owner — prefer
   zero-dep, small, well-known libraries.

10. **Dig once — GemRB findings must be documented.** Anything dug out of the
    oracle (mechanics, z-order/draw rules, stance/animation selection,
    data-layout answers, magic constants) is written **in the same session**
    into the right doc with `File.cpp:NNNN` cites: behavior detail →
    `packages/engine-docs/mechanics/`, porting choices → a dated entry in `decisions.md`.
    Later work cites the docs and must not re-read upstream C++ for questions
    the docs already answer (example:
    [`mechanics/presentation/draw-order.md`](packages/engine-docs/mechanics/presentation/draw-order.md)).

11. **Stay as close to the GemRB sources as possible — no home-grown
    solutions.** (owner directive, 2026-11-19) The engine is too large and too
    interconnected to safely invent mechanisms. When a problem appears, find
    how GemRB solves it (same files, classes, call order, data flow) and port
    _that_ — no workarounds, prediction layers or "smarter" substitutes.
    Cautionary example: an async "prefetch everything a script might touch"
    scan kept missing resources and, made complete, never finished — GemRB
    simply loads lazily and synchronously on first use
    (`ResourceManager::GetResourceStream`, `core/ResourceManager.cpp:166`).
    Where a host constraint truly forces a deviation, keep it at the thinnest
    possible seam and record it in `decisions.md`.

12. **No silent failures — every failure is logged to the dev console.** (owner
    hard rule, 2026-11-21) Every error, refusal, guard early-return,
    `false`/`GEM_ERROR` result and caught exception must emit a log line that
    names what failed and why, with context such as the path, slot or actor.
    Engine code uses `Log`/`logData` (`core/Logging/Logging.js`); hosts use
    `mainLogger.event`; platform adapters use an injected `log` hook. A `catch`
    that only updates UI status or returns a value is a bug. Where GemRB itself
    is silent, add the log as a marked port addition, and fix any silent path
    you find. (Cautionary example: browser saves "did nothing" for days because
    a TypeError, a dropped `CanSave` message and host guards never logged.)

13. **1:1 port first — host conveniences never stand in for engine
    mechanisms.** (owner directive, 2026-11-24) Every "improvement" — crisper
    4K text, styled tooltips, custom hover behaviour, layout tweaks — is added
    **later, by overriding a part of the proven 1:1 port** at a seam, never by
    writing our own version now or letting the host do what upstream's engine
    does.
    - No host stand-in for an upstream mechanism: the tooltip is
      `WindowManager::DrawTooltip` + `Tooltip.cpp`
      (`core/GUI/WindowManager.cpp:531–586`), the cursor is
      `WindowManager::DrawCursor` (`:499–527`), not a `title=` attribute or a
      host-painted arrow. A stand-in hides engine bugs behind host behaviour.
    - Where a platform boundary is genuinely unavoidable (rendering, input,
      filesystem, time), the difference lives in `@gemrb-js/platform-*`, `@gemrb-js/sdl`
      or a one-line host seam — never inside `packages/engine/src/core/**` —
      cited and recorded in `decisions.md` the same session.
    - Port order when a stand-in exists: port upstream's mechanism → make it
      the visible path → **delete the stand-in**. Leaving both is a bug.
    - A deviation that merely convenience-serves a host is rejected; if
      upstream's behavior looks wrong in the harness, the harness is wrong.

14. **The engine knows nothing about the browser.** (owner hard rule,
    2026-11-24) The same engine code must be able to drive a native Vulkan/GL
    host tomorrow, so engine source must not reference, assume, or even
    mention the DOM, `document`/`window`/`navigator`, canvas elements, HTML,
    CSS, element ids, `elementFromPoint`, `title=`/`aria-*` or any other
    browser-only concept — in code or comments (write "the host"). The
    replaceable boundaries are **closed**: **video/drawing, audio, mouse +
    keyboard events, filesystem, time**
    ([`platform-interface.md`](docs/engine/platform-interface.md)), plus the DI
    seams that stand in for `core->` globals. Windowing, layout, fonts,
    tooltips, cursors, hit-testing and text popups are engine logic; hosts
    observe and paint. Engine behavior visible only in a browser is a leak.

15. **Port the generic GemRB engine, not a BG2:EE fork.** Shared engine code
    must stay valid for IWD2:EE and PST:EE. Preserve upstream's generic
    classes, call order and game/feature dispatch; keep per-game differences
    in GemRB's own configuration, data tables, feature checks and
    game-specific script/module seams. Never hard-code BG2:EE layouts,
    resource names or control ids into `core/` or `plugins/`.

16. **Temp files live under `./_tmp_` only — never committed.** (owner
    directive, 2026-11-25) Every throwaway artifact — probe scripts,
    screenshots (`diag-*.png`), exports, dumps, scratch notes — goes under
    `_tmp_/` (gitignored), in a folder per day such as `_tmp_/2026-12-23/`
    (owner directive, 2026-12-23; the folder was `grb-tmp/` until 2026-12-26). `scripts/` and `tools/` hold only permanent
    tooling. Anything in `_tmp_/` can be deleted at any moment (owner directive, 2026-12-25): a script
    that is used a second time, and every draft of a feature, belongs in its tracked place, and nothing tracked may need a file from
    there.

17. **Lessons-learned loop.** (owner directive, 2026-11-25) Before porting or
    UI work, consult [`lessons-learned.md`](docs/engine/verification/lessons-learned.md)
    (recurring error classes + prevention checklist). **Every 10–20 commits**,
    re-audit the commits since the last refresh and append any new recurring
    error family as a generic prevention rule there; per-round detail stays
    in `decisions.md`.

18. **Found-issues ledger — record every verification finding in the session
    it is found.** (owner directive, 2026-11-30) Any discrepancy found while
    verifying ported logic against the oracle gets a row in
    [`found-issues.md`](docs/engine/found-issues.md): UTC timestamp, severity,
    subsystem, port location, oracle cite, finding, and status (`open` /
    `disproven` with the reason / `fixed <round/commit>` with the pinning
    test). Never silently delete a row. Fixed rows move verbatim (newest
    first) to [`found-issues-archive.md`](docs/engine/found-issues-archive.md).
    Old sections of the archive may be cleared in a housekeeping round: its head then links the last full
    version in git (first done 2026-12-23, owner request).
    Verified-clean areas get one line each so later rounds do not re-audit
    them blindly. The ledger is committed with the round that produced it
    (`npm run check:ledger` enforces the shape).

19. **Cap Node memory at 1 GB by default — hunt leaks before raising the
    cap.** (owner directive, 2026-11-30) This port leaks memory often — the
    C++ original hand-managed its memory, and the JS translation keeps
    reintroducing unbounded caches, retained actors/maps and per-tick
    allocations — so assume RSS grows until proven otherwise. Every Node invocation (server, tests,
    parser, build, probe, `_tmp_/` script) runs with
    `--max-old-space-size=1024`. The root `package.json` scripts already carry
    the flag, so plain `npm test` / `npm run dev` / `npm run inspect` are
    capped. The cap may rise to 2–3 GB only for a genuinely expensive one-off
    (a full-data audit, a huge single parse), with the reason recorded in
    `decisions.md` the same session. On an OOM or growing RSS, **assume a leak
    first** and fix the retention; a raised cap that hides a leak is a bug.

20. **ALWAYS save the audit report as a file FIRST, then fix.** (owner hard
    rule, 2026-11-30) When subagents or audits report findings, the
    consolidated report is written to a docs file (e.g.
    `docs/engine/archive/audits/audit-<topic>-<date>.md`) in the same session, BEFORE any
    fix lands. Never fix from an in-chat summary alone. Once every finding is fixed or has a row in the open
    ledger, the report may be removed; git keeps it.

21. **Review every loop and every retention for termination and bounds.**
    (owner directive, 2026-11-30) Code we write or port — engine, plugins,
    hosts, scripts, probes — gets a self-review before it lands:
    - **Unbounded loops:** an exit condition not guaranteed to become true,
      recursion without a bound, iterating a collection that grows inside the
      loop. Each loop must have a provable progress argument; where upstream
      GemRB has its own bound (queue sizes, retry counts, path lengths), port
      that bound and cite it (File.cpp:NNNN), never invent a larger one.
    - **Leaks:** unbounded `Map`/`Array`/cache growth, listeners registered
      repeatedly, closures retaining whole actors/maps, per-tick allocations
      kept across frames, giant strings built in a hot loop. Every retention
      must be explicit and bounded.

    Pin both headlessly: a loop over unbounded or adversarial input gets a
    termination test (edge cases included); a cache gets a test proving its
    bound. (`npm run check:loops` flags unproven loops.)

22. **EVERY test run goes through the memory guard — no exceptions.** (owner
    hard rule, 2026-12-01) A JS heap flag does **not** cap RSS — Buffers, WASM
    memory, native handles and child test workers escape it — so the ceiling
    is enforced at the process-tree level by
    [`packages/test-kit/src/mem-guard.js`](packages/test-kit/src/mem-guard.js) (pinned by
    `packages/test-kit/test/mem-guard.test.js`). Every test command goes through one runner,
    [`packages/test-kit/bin/test.js`](packages/test-kit/bin/test.js), which starts the guard.
    - **Linux:** re-execs through
      `systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0 -p OOMPolicy=kill`.
    - **macOS / no user systemd** (this checkout's default): runs the job as a
      detached process group, sums tree RSS from `ps` (first sample at 60 ms,
      then every 250 ms, tightening to 40 ms past 60% of the ceiling), and on
      breach `SIGKILL`s the group (exit **137**) and says so in one sentence. It is silent otherwise;
      `GRB_MEM_GUARD_LOG=1` adds the ceiling, the peak and the top 5 pids. A refused process snapshot exits
      **70** before launch.
    - **Ceilings:** **4 GB** for the tree on top of the rule-19 1 GB heap per
      process; `--test-concurrency=4` (owner directive, 2026-12-01). **4 GB is
      absolute**: `--limit` above 4 GiB exits 64; the cap can only be lowered
      (`--limit 200M` for a leak repro).
    - **In-process caps** (2026-12-08, after 75 GB then 120 GB runaways), all
      loaded into every test process by the runner: `packages/test-kit/src/env.js` refuses
      to start (exit 70) unless `GRB_MEM_GUARDED=1`, so a bare `node --test`
      cannot run; `packages/test-kit/src/memory-probe.js` kills the process at
      `GRB_TEST_MEM_HARD_MB` (default **1280 MB**); and
      `packages/test-kit/src/assert-bounds.js` bounds failing-assert messages on class
      instances ("a failing assertion is a memory bomb", see
      `lessons-learned.md`). A synchronous spin allocating only typed arrays
      escapes every in-process cap — which is why the wrapper stays mandatory.
    - **Anything else heavy** (full-data audits, soak probes, leak hunts) runs
      guarded too: `npm run mem:guard -- --limit 4G --label <name> -- <command…>`.
      Never `timeout N node …` — killing the wrapper orphans the child (how a
      probe reached 45 GB on 2026-12-01 while every wrapped run stayed green).
    - **Backstop:** `npm run mem:watchdog`
      ([`packages/test-kit/src/mem-watchdog.js`](packages/test-kit/src/mem-watchdog.js)) SIGKILLs any
      Node process on the machine over 4 GB (never its own ancestors); arm it
      in any session that runs Node work. `npm run mem:watchdog:once` for a
      single scan, `--pid PID` to scope it.
    - **Not for the commands of `packages/shadow-finder-training/`** (owner directive, 2026-12-27): this rule and rule 19 were made for
      the port of the engine. The shadow finder's commands are plain `node commands/….js`, without guard or heap limit.
    - `GRB_MEM_GUARD=off` is for a debugged, justified single run only; it
      logs a violation warning and is never how a commit was verified.

23. **The SDL proxy supplies the I/O; the ported driver stays untouched.**
    (owner directive, 2026-12-02) The engine's `plugins/SDLVideo/*` stays a
    literal port of GemRB's SDL driver, and
    [`@gemrb-js/sdl`](packages/sdl/src/index.js) plays libSDL2: it supplies **every
    input and output capability** the driver calls, with SDL's semantics,
    quirks included. Its web side (`@gemrb-js/sdl/web`) feeds it.
    - When the driver and the browser disagree, change the proxy, never the
      driver — no `?.` guards, host branches or "JS-friendly" rewrites.
    - Emulate SDL's data shapes, not just its names: `SDL_Event` is a
      byte-exact C union so `event.key.keysym.sym` aliases exactly as in C.
    - For browser rules, SDL2's Emscripten backend (`SDL_emscripten*.c`) is
      the reference (page title, wheel scaling, touch, gamepad axes).
    - Every capability lands as proxy code + web adapter + headless test;
      `createSDL()` without hooks keeps Node runs working. A capability the
      host lacks fails like SDL would (`SDL_Unsupported`, logged per rule 12).
    - Spec and gap list: [`mechanics/runtime/sdl-compatibility.md`](packages/engine-docs/mechanics/runtime/sdl-compatibility.md).

24. **Commit pending work regularly — never let the working tree pile up.**
    (owner directive, 2026-12-09) Once the rule-8 gates are green, commit
    finished work in coherent slices. Up to **15–20 pending files** is fine;
    **30+ is too many** — stop and commit the green, finished part before the
    next pass. This rule is the standing approval for those checkpoint
    commits (each passes the full gate and ends with its `Totals:` line); it
    does not cover pushing, which still needs the owner's request. (The
    failure it prevents: 108 uncommitted files across fourteen CHU passes,
    2026-12-09.)

25. **One maintained home for rendering and gameplay-mechanics knowledge.**
    (owner directive, 2026-12-12)
    - **Single source of truth.** How the engine renders (draw order, blending, tiles,
      water, shading, pause grey, fog, animation) and how the game plays (combat,
      magic, movement, dialog, stores, progression…) lives in
      [`packages/engine-docs/mechanics/`](packages/engine-docs/mechanics/index.md), one page per topic.
      The former `specs/` pages now live there (2026-12-12); duplicated, stale or
      superseded pages are merged or deleted, never kept side by side. Audits, `decisions.md` and
      `found-issues.md` record history; they link to the mechanics page and never
      restate it.
    - **Keep it current.** Every round that ports, fixes or verifies a mechanic updates
      its mechanics page in the same commit: what upstream does (`File.cpp:NNNN`), what the
      port does, and every known deviation and why. A finding left only in chat or an
      audit is lost (rule 10).
    - **What a package adds is described in its own `docs/` folder**, not here (2026-12-26): [finer pictures](packages/finer-pictures/docs/how-it-works.md), [the web page](apps/game/docs/how-it-works.md).
    - **Saner sources when GemRB falls short.** GemRB remains the behaviour oracle
      (rule 11), but where it is visibly wrong or incomplete for the data (BG2:EE PVRZ
      water, 32-bit pause grey), the owner allows a better-grounded implementation
      checked against the other references: IESDP (`_refs_/iesdp-master`), NearInfinity
      (`_refs_/NearInfinity-devel`) and WeiDU. The deviation must be proven (a test, plus
      a live check where it is visible). It is marked `Port deviation (owner directive …)`
      in code, has a `found-issues.md` row and a `decisions.md` entry, and is described on
      its mechanics page with the sources that justify it.

## Rendering and UI

The target is the ported engine drawing its own GUI, exactly as upstream does:
`WindowManager::DrawWindows` / `DrawMouse` / `DrawCursor` / `DrawTooltip`, CHU
windows, controls and BAM fonts, composited through the video seam (`@gemrb-js/sdl`
→ the host canvas). The engine already draws the cursor and tooltips this way.

- **Engine-drawn:** world raster (WED/TIS/MOS backgrounds, BAM sprites,
  effects, day/night tint), CHU windows, text, cursor, tooltips and
  world-space overhead text (`Scriptable.overHead` ↔ `OverHeadText`).
- **Host chrome (`apps/game`):** a minimal toolbar and status line for
  picking a game folder, loading/saving into browser storage and debug
  selection. It projects engine state only; its native `title=` hints are
  host buttons, never game controls.
- **Harness pages (`apps/game/harness/*`):** small Preact diagnostic pages
  (combat, dialog, inventory, sprites, …) — test tools, not the game UI.
- **Polish** (4K-crisp text, styled tooltips, themes) is layered later by
  overriding parts of the proven 1:1 port at a seam (rule 13), never by
  editing the engine toward it. Any remaining host stand-in is retired in
  rule 13's order.

## Tech stack

- **Runtime:** Node.js **≥ 26** (`.nvmrc`), `node --test`; browsers
  Chromium-first, ESM.
- **Language:** plain JS ES2022 + JSDoc; Biome for lint+format (tabs, double
  quotes — `biome.json`), Prettier for Markdown.
- **Web host:** `apps/game` — plain-canvas, engine-driven. Preact draws its
  harness pages and the page's own dialogs around the game (`.jsx`; so far the
  preparation wizard and the picture viewer), never the game. Bundled by esbuild
  (`npm run build:web` → `apps/game/build/build-page.mjs`); its
  addresses stay the same, or installed pages lose what they keep.
- **Dev server:** `npm run dev` → `apps/game/build/server.mjs` (serves the host at
  `/`, watches + live-reloads; `GRB_DEV_GAME=<root>` mounts game data
  read-only at `/game`).
- **Workspaces:** every folder in `packages/` but `shadow-finder-training`, in `apps/` and `tests/`, and `gallery`. What each may import is in rule 28.

## Repo layout

```
packages/engine          faithful GemRB port (src/core + src/plugins mirror GemRB 1:1) — all live behavior
packages/engine/test     headless unit tests + fixtures (synthetic / GPL-demo-derived)
packages/game-profiles   independent data for per-game corrections, selected through the engine’s games/index.js
packages/formats         readers of game files, ported from GemRB: archives, pictures, sound, texts, tables, items, spells; works without the engine
packages/engine-docs     how the Infinity Engine works, page by page (mechanics/), and the tests that prove each page
packages/finer-pictures  enlarged windows, icons and figures, soft shadows, outlines, over the engine's own drawing
packages/screen-filters  filters over the finished picture, for any canvas; MIT, knows nothing of the engine
packages/sdl             SDL 2 for programs translated to JavaScript, with a canvas, Web Audio and input; zlib, knows nothing of the engine (rule 23)
packages/shadow-finder   finds the shadow painted into an icon, by a network and by rules; MIT, knows nothing of the engine
packages/shadow-finder-training  teaches it, from icons that formats reads; no workspace, so TensorFlow.js is installed only there; _input_/ and _output_/ are gitignored, but for the trained networks
packages/upscalers       enlarges pictures: xBR and two small networks; MIT, knows nothing of the engine
packages/test-kit        runs the tests: memory guard, limits, which tests a change needs, where the games are
packages/host            runs a game on a canvas: menus, windows, loop, drawing; no page of its own
packages/platform-node   Node adapters (filesystem, compression)
packages/platform-web    browser adapters (files, saves, compression, time, movies)
packages/scenarios       prepared moments of a game: parties, places, fights, heroes; for tests, pictures and the debug menu
apps/game                the web page: main.js puts together boot/ chrome/ pictures/ saves/ warmup/ debug/; build/ bundles and serves it; harness/ diagnostic pages
apps/cli                 `grb` inspect CLI
scripts                  permanent tooling: repo gates, ledger + report
tests/pictures           the engine's picture check: 303 set-up moments on a bare page, with the approved pictures (`npm run release:check`); originals/ has screenshots of the original games, the visual target (rule 2)
tests/integration        tests that need several packages at once: the SDL drivers, and the real game on a canvas
tools                    CHU window audit harness (`npm run chu:gallery` / `chu:interact` / `chu:live`)
docs                     the log of the port (decisions, ledgers, plans; archive/ holds audits and old logs) — start at docs/engine/README.md
_tmp_                    throwaway artifacts — gitignored, never committed (rule 16). An underscore means: local files, not part of the code
gallery                  pictures, films and collages of the web page, and the scenes that retake them, a file for each game (`npm run gallery`, `-- --films`)
_blobs_                  local-only game data — never committed (rule 2)
_refs_                   local-only oracle + references (GemRB, NearInfinity, WeiDU, IESDP) — never committed except gemrb-master.zip (rule 2)
```

## Where things stand

Progress lives only in the generated report — never restate it here:

- **Progress:** [`port-status.md`](docs/engine/port-status.md) (generated from
  the ledger in `docs/engine/ledger/` by `npm run port:report`).
- **What is left, and in what order:**
  [`remaining-parts-plan.md`](docs/engine/remaining-parts-plan.md).
- **Where the port goes further than GemRB:** [`beyond-gemrb.md`](docs/engine/beyond-gemrb.md)
  (generated by `npm run port:beyond` from the source markers, the ledger and the tests).
- **Open findings:** [`found-issues.md`](docs/engine/found-issues.md).
- **Per-round history:** [`decisions.md`](docs/engine/decisions.md).

**Selection rule — boot-critical first** (owner pivot; supersedes r377/r404
simple-files-first): each round picks the missing piece that most unblocks
**playing the game from a real folder** (read files → Game/Map load → render
→ input → loop → authored campaign), wires it to the platform proxies and
pins it headlessly. Within a phase, prefer the simplest unblocked leaf so
difficult modules land on ready infrastructure. Rare high-level spells are
still deferred (no-op seams, implementable later); movies and sound output are
**not** — the movie player and the SDL audio seam are ported
(`MoviePlayer.js`, `Interface.cpp:2107–2248`, `apps/game/boot/open-game.js`,
`packages/platform-web/src/movies.js:68`, `Start.js:98–105`).

## Doc map

Start at the [engine doc guide](docs/engine/README.md); it answers "where do I
look for X". The ones to know by heart:

| Doc                                                                                   | Use it for                                                                                                                                            |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`port-status.md`](docs/engine/port-status.md)                                        | progress — the single source of truth (generated)                                                                                                     |
| [`beyond-gemrb.md`](docs/engine/beyond-gemrb.md)                                      | every tested difference from GemRB, corrections and additions (generated)                                                                             |
| [`overview.md`](packages/engine-docs/overview.md)                                     | how the Infinity Engine works; the per-subsystem law is in [`mechanics/`](packages/engine-docs/mechanics/index.md)                                    |
| [`mechanics/index.md`](packages/engine-docs/mechanics/index.md)                       | player-facing BG2 rules in gameplay order — priority, mechanic, where to start; progress lives in `port-status.md`                                    |
| [`full-port-plan.md`](docs/engine/plans/full-port-plan.md)                            | C++→JS porting conventions                                                                                                                            |
| [`platform-interface.md`](docs/engine/platform-interface.md)                          | the closed platform boundary (video/audio/input/fs/time)                                                                                              |
| [`tests/README.md`](packages/engine-docs/test/README.md)                              | the executable spec: which chapter is pinned by which test, and `npm run test:docs:coverage` prints every page with its status (test, example or gap) |
| [`parity-recheck-plan.md`](docs/engine/parity-recheck-plan.md)                        | how to audit code against the oracle                                                                                                                  |
| [`porting-ruleset.md`](docs/engine/verification/porting-ruleset.md)                   | the round procedure: family sweep, pins, records, verification ladder, definition of done (rule 27)                                                   |
| [`lessons-learned.md`](docs/engine/verification/lessons-learned.md)                   | recurring error classes + prevention checklist (rule 17)                                                                                              |
| [`known-issues.md`](docs/engine/verification/known-issues.md)                         | accepted live-boot log lines — check before re-digging a console warning                                                                              |
| [`test-zones.md`](docs/engine/verification/test-zones.md)                             | which area to boot for which live probe (`GRB_DEV_GAME=<root> npm run areas:census` regenerates it)                                                   |
| [`debug-saves.md`](docs/engine/verification/debug-saves.md)                           | 37 prepared party-and-place moments as real saves (`npm run saves -- list`, `?scenario=<id>`), and a save at any moment                               |
| [picture check](tests/pictures/README.md)                                             | 303 set-up moments drawn and compared with the approved pictures before each release: `npm run release:check`; thirteen before a commit               |
| [`gallery/`](gallery/README.md)                                                       | pictures of the engine at its best, retaken from a scene list; add a good one when you see it                                                         |
| [`chu-window-audit-harness.md`](docs/engine/verification/chu-window-audit-harness.md) | render every CHU window to PNG and sweep input over its controls                                                                                      |
| [`decisions.md`](docs/engine/decisions.md) · [archive](docs/engine/archive/README.md) | why each choice was made (append-only)                                                                                                                |
| [`README.md`](README.md)                                                              | what is built, usage, test-data locations, upstream credits                                                                                           |

26. **Numbers take the oracle's type — never a blanket sign.** (owner directive,
    2026-12-15, after two signed/unsigned sweeps) Every signedness and overflow
    defect this port has had came from the same three places; each now has one
    home, stated once in
    [`mechanics/runtime/integer-law.md`](packages/engine-docs/mechanics/runtime/integer-law.md):
    - **Storage holds the bit pattern.** `BaseStats`/`Modified` are `Uint32Array`
      (`statArray`, mirroring `stats_t = ieDword[]`, Actor.h:448–452), so a write
      of `-4` lands as `0xFFFFFFFC` and a consumer's `<= 0` is C++'s unsigned test
      for free. Never keep a stat as a negative JS number.
    - **The cast is written where C++ writes it.** A stored value becomes negative
      only where the oracle says `(int)`/`(signed)` — `signedStat(...)` at that
      line, with the cite. Do **not** convert the whole import to signed: three of
      the five first-round defects were the opposite direction, and `ieStrRef`
      INVALID, bitmask flags and offsets/counts are load-bearing unsigned. A ported
      function whose C++ parameter is signed (`HandleFxBonus(int mod)`) casts at
      entry.
    - **Compound fields go through the shared reader.** `readPoint`/`readSize`/
      `readRegion` carry the DataStream contract; never hand-roll
      `{ x: readWord(), y: readWord() }` and pick the two signs per site.
    - **Overflow is arithmetic, not a guess.** Where C++ computes in `ieDword`
      (products before a `/100`, sums that wrap), use `Math.imul(...) >>> 0` and
      say so. Labels print through `GemRB.GetPlayerStat`'s narrowing rule
      (GUIScript.cpp:6132).
      `npm run check:ie-numbers` (row 31 of the gate table, just before
      `verify-status`) holds the two mechanically visible shapes at ratchets that only
      fall.

27. **Follow the [porting ruleset](docs/engine/verification/porting-ruleset.md)
    for every port, fix, audit and UI change.** (owner directive, 2026-12-15)
    - **Find the whole defect family.** Read the oracle declaration and its
      callers. Trace each caller to the implementation it selects. Fix related
      defects in the same round and record the outcome for every candidate.
      A clean finding requires the method, sample and counts.
    - **Prove the difference.** Choose a case where the old and intended
      behavior differ. Exercise the affected path through its caller and
      assert what the next consumer observes.
    - **Retire the old behavior.** Remove superseded workarounds, helpers and
      stale explanations. Update the mechanics page, decisions, ledger and
      manifest in the same commit.
    - **Verify and commit.** Inspect the output of the full verification
      ladder, including targeted tests, `npm test`, `npm run check:fix`,
      `npm run check`, `npm run build:web` and demo/data suites where present.
      Commit the verified slice with its `Totals:` line.

28. **Packages meet by name, and only along the planned arrows.** (owner directive, 2026-12-26) The project is being split into
    packages that others can use without this game; the [plan](docs/engine/plans/package-split-plan.md) has the borders and the order.
    - A package imports another only by its name (`@gemrb-js/…`), only if its `package.json` declares it, and only along the arrows in
      `MAY_USE` of [`check-borders.mjs`](scripts/check-borders.mjs). Tests declare what they need in `devDependencies`.
    - Move files with `node scripts/move-files.mjs <from> <to>`: it follows imports, links, cites and ledger rows.
    - Where the games are is known to one function, `gameFolder` of `@gemrb-js/test-kit/game-folder`.
