# AGENTS.md — working rules for this project

Guidance for anyone (human or agent) working in this repo. It states the idea,
the non-negotiable rules, the tech stack, and where the authoritative docs
live. Keep this file current; deeper and evolving material lives under
[`docs/`](docs/).

## What this project is

**grb-js** is a pure-JavaScript behavioral reimplementation of the
[GemRB](https://gemrb.org) Infinity Engine runtime: it loads **original,
unconverted** Baldur's Gate II data (BG2:SoA first) on Node.js and the web,
with one shared engine core. GemRB (C++) is the **behavioral oracle** — we
port behavior and structure, not code lines. The web build is the primary
surface today; the end state is an engine portable to other hosts.

**Active target — a faithful, portable GemRB mirror.** `packages/engine` mirrors
the C++ GemRB sources **as closely as possible**: original file names, module
structure, and method/function names (`engine/src/core/` ↔ GemRB `core/`,
`engine/src/plugins/` ↔ GemRB `plugins/`). **No duplicated implementations and no
scattered files** — one canonical home per GemRB module. The legacy `@grb/sim`
behavioral port is archived (`_archive_/sim`, hints-only); its leftover decoders
were absorbed into the engine and the **`@grb/core` package deleted** — the engine
is now self-contained (see
[`docs/engine/core-absorption-audit.md`](docs/engine/core-absorption-audit.md)).
The **only** permitted platform-dependent code is the end-user interface layer —
canvas drawing (video), sound emission (audio), mouse/keyboard events (input), and
filesystem read/write — implemented by `@grb/platform-node` / `@grb/platform-web`
against the engine's contracts, targeting the web UI for now. Everything else stays
platform-free inside the engine.

**Default target and sequencing — BG2:EE first.** Make the original **BG2:EE**
game files work perfectly with their **normal CHU UI and UI scripts**. That stock
BG2:EE UI is the required target for all UI/UX, cursor, CHU, window-layout and
button-behaviour checks; classic BG2 and demo packs are compatibility references,
not the visual parity target. After BG2:EE is complete, add **IWD2:EE** and
**PST:EE** support in that order. Keep the engine generic and game-neutral: mirror
GemRB's game-type/feature branches and inject game data and configuration, but
never hard-code BG2:EE layouts, resource names, control ids or behaviour into
shared engine modules.

The intent is **preservation**: original game data files are platform-agnostic
and will outlive every executable, while engine binaries rot. Reimplementing
the engine once, portably, means these legendary games run on any platform
without problems for the foreseeable future — needing nothing but the
player's original data files. (Full mission statement: README "Why this
exists".)

- **Behavioral oracle:** `_blobs_/gemrb-master` (GemRB, C++, GPL-2.0) — read-only,
  never edited, never shipped. Cite it as paths relative to its `gemrb/` dir
  (e.g. `core/Scriptable/Scriptable.cpp:187`). The authority on _runtime behavior_.
- **Structure references** (read-only, never shipped) — authorities on _file
  formats / data layouts_, used to cross-check the engine plugin parsers:
  - `_blobs_/NearInfinity-devel` (NearInfinity, Java, LGPL-2.1): per-resource
    struct definitions under `src/org/infinity/resource/{are,cre,itm,spl,sto,…}`
    and per-opcode classes under `…/resource/effects/OpcodeNNN.java`; correctness
    checkers under `…/check/`. Cite as `NearInfinity: src/org/infinity/…`.
  - `_blobs_/weidu-devel` (WeiDU, OCaml, GPL-2.0): format parsers (`src/cre.ml`,
    `src/itm.ml`, …) and BCS/BCS-script grammars (`src/bcsparser.mly`,
    `src/bafparser.mly`). Cite as `WeiDU: src/cre.ml`.
- IESDP reference mirror: `_blobs_/iesdp-master` (opcode/field tables; read-only,
  local only — moved out of `docs/refs/` so the docs tree ships no third-party bytes).
- When sources disagree, **GemRB wins for behavior**, NearInfinity/WeiDU/IESDP
  inform structure; record the contest and the winner in `docs/engine/decisions.md`
  (e.g. the signed saves/resists block: GemRB `ieByteSigned` beat IESDP's unsigned
  labels). See [`docs/engine/reference-sources.md`](docs/engine/reference-sources.md).

## Non-negotiable rules

1. **GemRB parity is design law.** Every ported behavior cites the upstream
   source (`// DisplayMessage.cpp:151` style comments in code). Where we
   knowingly deviate (no Python GUI, web-native conveniences, missing feature
   dictionaries), the deviation and its reason are stated in the same comment.
2. **License hygiene.** GPL-2.0-or-later everywhere (behavioral port of a GPL
   engine). Game data must never enter git: everything under `_blobs_/**`
   stays local only; fixtures are synthetic or from GemRB's redistributable
   GPL demo. Two sanctioned exceptions, both free-software bytes (see README
   "Upstream GemRB"): the committed oracle backup `_blobs_/gemrb-master.zip`,
   and GemRB's own `unhardcoded/` engine tables vendored under
   `packages/engine/src/data/` (provenance noted in `docs/engine/decisions.md`).
3. **No TypeScript compilation.** Plain ES modules + JSDoc types. No build
   step for packages; esbuild is only the web host's bundler.
4. **One self-contained, platform-free engine.** `packages/engine` is the faithful
   GemRB mirror and must not import `node:*` or browser APIs. The former
   `@grb/core` package has been **deleted** — every decoder/primitive now lives in
   its GemRB home inside the engine (audit:
   [`core-absorption-audit.md`](docs/engine/core-absorption-audit.md)). Do not
   reintroduce a separate core package or duplicate an engine module. The only
   platform-specific code lives in `@grb/platform-node` / `@grb/platform-web`
   (canvas drawing, sound emission, mouse/keyboard, filesystem read/write, time),
   injected into the engine through its contracts.
5. **Engine is model, host is view.** `packages/engine` never touches DOM/canvas
   and never decides presentation; hosts render engine state (`onDisplayString`
   seam, `Scriptable.overHead`, …) but never mutate it as a side effect. (The
   legacy `packages/sim` is archived to `_archive_/sim` as hints-only — owner
   directive; all live behavior is the GemRB port in `packages/engine`.)
6. **Host DOM ids are the host's own API.** The old web-UI/e2e id contract
   (`#pick #areas #ents #walk …`) was archived with `apps/web` + `e2e` into
   `_archive_/` (owner directive, round 913). The active host is `apps/game`
   (`#pick #status #stage #view #empty`); evolve its ids freely and re-pin e2e
   against it only once the core port reaches parity.
7. **Docs ride the code; status lives in ONE place.** When a subsystem lands or
   a design choice is made: update the split ledger (`port-manifest.json` active
   work + `port-manifest.unverified.json` + `port-manifest.done.json`, merged/split
   by `scripts/manifest-io.mjs` — file status, `pending` queue), append a dated entry to
   [`docs/engine/decisions.md`](docs/engine/decisions.md) (never rewrite history
   there; it is append-only, but archive older entries verbatim into
   [`docs/engine/archive/`](docs/engine/archive/README.md) once the log grows past
   ~500–700 lines), and regenerate the report (`npm run port:report` →
   [`docs/engine/port-status.md`](docs/engine/port-status.md), the single
   source of truth for progress — never hand-edit it). Other docs link to the
   report; they do not carry their own status tables.
8. **Verify before every commit** (all green, from repo root):

   ```sh
   npm test                          # ALWAYS via the memory guard (rule 22):
                                     # unit + real BG2:EE checks (EE is the DEFAULT
                                     # real-data target: scripts/test-env.mjs sets
                                     # GRB_TEST_EE=1 unless overridden; GRB_TEST_EE=0
                                     # runs unit-only). --test-concurrency=4 (owner
                                     # directive, 2026-12-01) under a 4 GB tree ceiling.
   npm run test:data                 # + classic BG2 demo checks (GRB_TEST_DATA=1) —
                                     # NOT default: run only when EE data is confirmed
                                     # working and before a final commit
   npm run check:fix && npm run check # biome lint+format
   npm run build:web                 # web bundle builds
   ```

   **E2E is SKIPPED until full code parity is achieved** (owner decision,
   round 233; reaffirmed round 275): the Playwright suites
   (`npm run test:e2e[:smoke]`) pin the current host/mock layer, which is
   expected to change repeatedly on the road to real GemRB parity — so they
   are NOT part of the per-commit gate. **Newly ported engine code is
   expected to break existing e2e assertions** (a faithful behavior change
   invalidates the old host-layer pin); that is not a regression to chase and
   must not block a port commit. Do not run e2e to validate parity work, and
   do not "fix" engine behavior to satisfy a stale e2e pin. The validation
   gate is the **unit suite** (headless sim): when engine behavior lands, pin
   it with unit tests, not e2e assertions. E2E is revisited only once the core
   port reaches parity, to re-pin the settled host layer. **Every ported piece
   of GemRB functionality gets a unit test** pinning its behavior (owner
   principle, round 275) — a port increment is not done until its law is
   exercised headlessly.

   The commit message body ends with a `Totals:` line carrying the test
   counts (`Totals: unit X/Y/Z`; append `e2e A/B` only when e2e was actually
   run).

9. **npm package installs are pre-approved** by the project owner — install
   what is needed; prefer zero-dep and small, well-known libraries.
10. **Dig once — GemRB findings must be documented.** Anything dug out of the
    `gemrb-master` checkout (mechanics, z-order/draw rules, stance/animation
    selection, data-layout answers, magic constants) is written **in the same
    session** into the right doc with `File.cpp:NNNN` cites: behavior detail
    → `docs/engine/specs/`, porting choices → dated entry in
    `docs/engine/decisions.md`. The checkout exists for first-time digging;
    later work cites the docs and must not re-read upstream C++ for questions
    the docs already answer (example: [`docs/engine/specs/rendering-order.md`](docs/engine/specs/rendering-order.md)).

11. **Stay as close to the GemRB sources as possible — no home-grown solutions.**
    (owner directive, 2026-11-19) The engine is too large and too interconnected to
    safely invent our own mechanisms: an original scheme cannot foresee every deep,
    related problem it will create later. When a problem appears, first find how GemRB
    solves it (the same files, classes, call order and data flow) and port _that_. Do
    not design workarounds, prediction layers or "smarter" substitutes for upstream
    behavior. Cautionary example: an async "prefetch everything a script might touch"
    scan (round of 2026-11-19) kept missing resources and, when made complete, never
    finished, because GemRB simply loads every resource lazily and synchronously on
    first use (`ResourceManager::GetResourceStream`, `core/ResourceManager.cpp:166`).
    The fix is to mirror that read path, not to make the guess smarter. Where a host
    constraint truly forces a deviation, keep it at the thinnest possible seam and
    record it in `docs/engine/decisions.md`.

12. **No silent failures — every failure is logged to the dev console.** (owner hard
    rule, 2026-11-21) Every error, refusal, guard early-return, `false`/`GEM_ERROR`
    result and caught exception must emit a log line that names what failed and why,
    with context such as the path, slot or actor. Engine code uses `Log`/`logData`
    (`core/Logging/Logging.js`). Hosts use `mainLogger.event` and platform adapters
    use an injected `log` hook. A `catch` that only updates UI status or returns
    a value is a bug. Where GemRB itself is silent, add the log as a marked port
    addition. Fix any silent path you find while working. Cautionary example: browser
    saves "did nothing" for days because a TypeError, a dropped `CanSave` message and
    host guards never reached the console.

13. **1:1 port first — host conveniences never stand in for engine mechanisms.**
    (owner directive, 2026-11-24) The target of `packages/engine` is a faithful 1:1
    port of GemRB with as few differences as possible. Every "improvement" — crisper
    4K text, a styled or external tooltip, custom hover behaviour, layout tweaks — is
    added **later, by overriding a part of the proven 1:1 port** at a seam, not by
    writing our own version now and not by letting the host do instead of the engine
    what upstream does. So:
    - No host stand-in for an upstream mechanism. A native `title=` attribute is not
      our tooltip — `WindowManager::DrawMouse`/`DrawTooltip`
      (`core/GUI/WindowManager.cpp:476–497, 531–586`) plus `Tooltip`/`TooltipBackground`
      (`core/GUI/Tooltip.cpp`) are; a host DOM cursor painter is not our cursor —
      `WindowManager::DrawCursor` (`:499–527`) is. A stand-in hides engine bugs behind
      host behaviour and forks the law the engine is supposed to own.
    - Where a platform boundary is genuinely unavoidable (rendering, control/input,
      filesystem, time), the difference lives in `@grb/platform-*` or in a one-line host
      seam, never inside `packages/engine/src/core/**` — and it is cited (`File.cpp:NN`)
      and recorded in `docs/engine/decisions.md` the same session.
    - Port order when a stand-in already exists: port upstream's mechanism → make it the
      visible path → **delete the stand-in**. Leaving both in place is a bug.
    - A deviation that merely convenience's a host (rather than being forced by a
      platform boundary) is rejected; if upstream's behavior looks wrong in the harness,
      the harness is the thing that is wrong.

14. **The engine knows nothing about the browser.** (owner hard rule, 2026-11-24)
    `packages/engine` is universal, standalone JS: the same code must be able to drive a
    native Vulkan/GL host tomorrow. Therefore the engine source must not reference,
    assume, or even mention the DOM, `document`/`window`/`navigator`, canvas elements,
    HTML, CSS, element ids, `elementFromPoint`, `title=`/`aria-*` or any other
    browser-only concept — neither in code nor in comments (write "the host", not "the
    DOM"). The set of externally replaceable boundaries is **closed** and defined by the
    GemRB platform classes the engine mirrors:
    **video/drawing, audio, mouse + keyboard events, filesystem, time** (see
    [`docs/engine/platform-interface.md`](docs/engine/platform-interface.md)), plus the
    DI seams that stand in for `core->` globals. Everything else — windowing, layout,
    fonts, tooltips, cursors, hit-testing, text popups — is engine logic that receives
    those contracts and returns state; hosts observe and paint. If a piece of engine
    behavior can only be seen in a browser, that is a leak to fix, not a host detail.

15. **Port the generic GemRB engine, not a BG2:EE fork.** BG2:EE with its stock
    CHU UI/scripts is the first completeness target, but shared engine code must remain valid for later
    IWD2:EE and PST:EE support. Preserve upstream's generic classes, call order and
    game/feature dispatch; keep per-game differences in GemRB's own configuration,
    data tables, feature checks and game-specific script/module seams. A special case
    that belongs to one game's CHU pack stays out of `core/` and `plugins/`; a BG2:EE
    workaround must not silently become the behaviour of every Infinity Engine game.

## Rendering layer split — pixels vs DOM

> **Read this section as describing the _interim_ host, not the target.** (owner
> directive, 2026-11-24; see rule 13) The target is the ported engine drawing its own
> GUI — `WindowManager::DrawWindows`/`DrawMouse`/`DrawCursor`/`DrawTooltip`, CHU windows,
> BAM fonts — through the video platform seam, exactly as upstream does. The DOM layer
> below may **project engine state only**; it must never stand in for a mechanism that
> exists upstream, and every such stand-in is deleted once its upstream mechanism lands.
> Two live examples to retire: the native `title=` hint on CHUI buttons (upstream's hint
> is `WindowManager.cpp:531–586` + `Tooltip.cpp`, drawn centered on the pointer with
> `WindowManager.cpp:492–495` hiding the cursor while it is up) and the host's DOM cursor
> canvas (upstream's cursor is `WindowManager.cpp:499–527`).

The rule that decides where any _interim_ visual belongs:

> **Glyphs and UI chrome → DOM. Bitmap art and world raster → canvas.**

- **Canvas (world raster)** — everything the original engine drew from asset
  bytes: area backgrounds (WED/TIS→MOS), actor/item sprites (BAM animation,
  searchmap depth sorting), spell effects/overlays, day/night tint.
- **DOM (Preact overlay above the canvas)** — all windows and all text:
  message/log window, journal, dialog panel, stats/inventory/spells/combat
  windows, tooltips, **and world-space text popups** (overhead speech bubbles,
  damage floats, trap/label/status popups anchored by the world→screen
  transform) plus debug controls. Window chrome is mouse-draggable and
  mouse-resizable, position persisted per window.
- **Why this is parity, not deviation:** GemRB itself separates
  `core/World`+viewport rasterization from `core/GUI`/`WindowManager` — the
  message window, journal, dialog and tooltips were never world pixels. The
  DOM layer is our GUI layer; it gets crisp fonts, hit-testing, a11y and CSS
  animation for free, while the canvas stays 1:1 faithful to the original's
  pixel output. (The separation is of _subsystems_, not of "chrome is ours to
  design": the `core/GUI` side is ported and owns the look.)
- World popups are still **engine state** projected by the view (e.g.
  `Scriptable.overHead` mirrors `OverHeadText`), so Node/headless parity is
  preserved: the DOM is a projection, never a source of truth.

**UI implementation strategy (owner, round 919):** the host currently uses a _minimal
HTML/CSS/Preact temp UI_ purely as a **test harness for game mechanics/logic** — keep it as
small and easy as possible. The faithful end-state is to **port the real game UI** (its
logic, look — CHU/BAM windows, controls, BAM fonts — and GUI scripts); the assets
(`GUIINV`/`GUIMG`/…) and much of the GUI logic (`WindowManager`, `CHUImporter`, controls,
fonts) are already present/ported, so that is a dedicated future milestone. DOM chrome is
therefore the _interim_, not the final look, and it shrinks per rule 13's order: port the
upstream mechanism → make it the visible path → delete the DOM stand-in. Later polish
(4K-crisp text, styled tooltips, themes) is layered by **overriding** parts of that
proven 1:1 port at a seam, never by editing the engine toward the polish. See
[`boot-plan.md`](docs/engine/boot-plan.md) § "UI strategy" and § "Next moves".

## Tech stack

- Runtime: Node.js **≥ 26 (current LTS)** (`node --test`), browser
  (Chromium-first, ESM). `.nvmrc` pins the line.
- Language: plain JS ES2022 + JSDoc; Biome for lint+format (tabs, double
  quotes — see `biome.json`).
- Web host: **`apps/game`** — a plain-canvas, engine-driven boot host (no
  component framework). The old Preact UI (`apps/web` + `apps/web/ui`) is
  archived in `_archive_/web-ui` as reference. No component framework in
  packages — hosts only.
- Bundling: esbuild for `apps/game` (`npm run build:web` → `scripts/build-web.mjs`);
  `npm run dev` runs `scripts/server.mjs` (serves the host at `/`, watches +
  live-reloads; `GRB_DEV_GAME=<root>` mounts game data read-only at `/game`).
- E2E: archived with the old web UI (`_archive_/e2e`, `_archive_/playwright.config.js`);
  re-pin against `apps/game` once the core port reaches parity.
- Workspaces: `packages/*` (`@grb/engine`, `@grb/platform-node`,
  `@grb/platform-web`) + `apps/cli`. `apps/game` is intentionally not a workspace
  — it is an esbuild bundle. The legacy `@grb/sim` is archived to `_archive_/sim`
  (hints-only, out of the gate); all live behavior is the GemRB port in `@grb/engine`.

## Doc map

Use the [BG2 gameplay mechanics index](docs/engine/mechanics/index.md) to find player-facing rules, port coverage, and links to the subsystem specs.

| Path                                                                                 | Purpose                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`_plan_/plan.md`](_plan_/plan.md)                                                   | original high-level architecture + milestones (spec)                                                                                                                                                                                                                                                                                                                                                   |
| [`README.md`](README.md)                                                             | what is actually built; status table; usage                                                                                                                                                                                                                                                                                                                                                            |
| [`docs/engine/overview.md`](docs/engine/overview.md)                                 | how the Infinity Engine works (behavioral model)                                                                                                                                                                                                                                                                                                                                                       |
| [`docs/engine/reference-sources.md`](docs/engine/reference-sources.md)               | GemRB/NearInfinity/WeiDU/IESDP — which source governs which subsystem                                                                                                                                                                                                                                                                                                                                  |
| [`docs/engine/full-port-plan.md`](docs/engine/full-port-plan.md)                     | faithful full GemRB-core port: C++→JS conventions + subsystem map                                                                                                                                                                                                                                                                                                                                      |
| [`docs/engine/boot-plan.md`](docs/engine/boot-plan.md)                               | **ACTIVE plan — make the game bootable**: wire engine to platform proxies, read files/render/input/loop; movies/sounds skipped                                                                                                                                                                                                                                                                         |
| [`docs/engine/full-port-roadmap.md`](docs/engine/full-port-roadmap.md)               | (superseded as priority) the plan to port ALL of GemRB: completeness contract, waves, per-file loop                                                                                                                                                                                                                                                                                                    |
| [`docs/engine/port-status.md`](docs/engine/port-status.md)                           | **single source of truth for progress** (generated; `npm run port:report`)                                                                                                                                                                                                                                                                                                                             |
| [`docs/engine/platform-interface.md`](docs/engine/platform-interface.md)             | strict portability layer (video/audio/input/time/fs) — swap per device                                                                                                                                                                                                                                                                                                                                 |
| [`docs/engine/correctness-audit.md`](docs/engine/correctness-audit.md)               | constant-table audit vs GemRB (found FX_RESISTANCE inversion; verified tables)                                                                                                                                                                                                                                                                                                                         |
| [`docs/engine/core-absorption-audit.md`](docs/engine/core-absorption-audit.md)       | **core→engine consolidation status**: done / partial / missing / dual-ports-to-reconcile                                                                                                                                                                                                                                                                                                               |
| [`docs/engine/README.md`](docs/engine/README.md)                                     | engine doc guide — themed index to status, specs, mechanics, platform, history                                                                                                                                                                                                                                                                                                                         |
| [`docs/engine/parity-recheck-plan.md`](docs/engine/parity-recheck-plan.md)           | recursive code-vs-GemRB parity re-audit: method, module map, pass checklist                                                                                                                                                                                                                                                                                                                            |
| [`docs/engine/mechanics/index.md`](docs/engine/mechanics/index.md)                   | player-facing BG2 rules in gameplay order, with port-coverage links                                                                                                                                                                                                                                                                                                                                    |
| [`docs/engine/test-zones.md`](docs/engine/test-zones.md)                             | **test-zone catalogue — check before any live probe**: which area to boot for which kind of test, with the measured door/chest/trap/actor census. `AR0706` = dialogue/trading/highlighting interactive objects, `AR0601` = UI pages/hotkeys/chargen, `AR0604` = dialogue law, `AR0300`/`AR0602` = doors+traps, `AR0400` = combat density, `AR0700` = day/night. Regenerate with `npm run areas:census` |
| [`docs/engine/testing-areas.md`](docs/engine/testing-areas.md)                       | short pointer to the catalogue above (kept for older links)                                                                                                                                                                                                                                                                                                                                            |
| [`docs/engine/lessons-learned.md`](docs/engine/lessons-learned.md)                   | recurring error classes + generic prevention checklist (rule 17): consult before porting/UI work; refresh every 10–20 commits                                                                                                                                                                                                                                                                          |
| [`docs/engine/known-issues.md`](docs/engine/known-issues.md)                         | **accepted live-boot log lines** (audited vs oracle + real data): check here before re-digging a console warning; `grb` CLI probes included                                                                                                                                                                                                                                                            |
| [`docs/engine/chu-window-audit-harness.md`](docs/engine/chu-window-audit-harness.md) | **`npm run chu:gallery` / `npm run chu:interact`** — renders every authored CHU window record to PNG (per window + per-pack contact sheet + geometry manifest) and sweeps input over every control: the window look/logic audit tool                                                                                                                                                                   |
| [`docs/engine/specs/`](docs/engine/specs/)                                           | per-subsystem behavior specs (the law for each port), indexed in overview.md                                                                                                                                                                                                                                                                                                                           |
| [`docs/engine/decisions.md`](docs/engine/decisions.md)                               | dated log of design decisions (append-only; archived past ~500–700 lines)                                                                                                                                                                                                                                                                                                                              |
| [`docs/engine/archive/`](docs/engine/archive/README.md)                              | historical plans/audits + decision-log archives (through 373, 374–573, 574–823)                                                                                                                                                                                                                                                                                                                        |
| [`docs/bg2-demo-data.md`](docs/bg2-demo-data.md)                                     | BG2 demo data provenance + extraction                                                                                                                                                                                                                                                                                                                                                                  |
| `_blobs_/iesdp-master`                                                               | IESDP mirror (read-only, local only)                                                                                                                                                                                                                                                                                                                                                                   |
| [`port-manifest.json`](port-manifest.json) + `.unverified.json` / `.done.json`       | **single source of truth**, split by attention (active / ported-unverified / done+host-seams); merged by `scripts/manifest-io.mjs`                                                                                                                                                                                                                                                                     |

## Repo layout

```
packages/engine          faithful GemRB core port (core/ + plugins/ mirror GemRB 1:1) — all live behavior
packages/platform-node   Node adapters (filesystem, compression)
packages/platform-web    browser adapters (File System Access, CompressionStream)
apps/cli                 inspect CLI
apps/game                browser boot host: engine-driven canvas viewport + click-to-select/move
scripts                  demo extraction + build-web.mjs + server.mjs (dev server) — permanent tooling only
grb-tmp                  throwaway artifacts (probes, screenshots, exports, dumps) — gitignored, never committed (rule 16)
tests/fixtures           synthetic fixtures + GPL demo-derived fixtures
_archive_                archived reference (old apps/web UI, e2e, old server, legacy sim) — committed hints, excluded from build/lint/test
```

## Current focus

**Active priority — make the game bootable** (owner pivot, see
[`boot-plan.md`](docs/engine/boot-plan.md)): wire the ported engine to the platform
proxies so it reads all files from a real game folder, renders map/UI, takes mouse
input, and starts gameplay. The faithful mechanical copy of GemRB continues, but is
now **ordered by what boot needs** (the old
[`full-port-roadmap.md`](docs/engine/full-port-roadmap.md) is superseded as the
priority). Skipped for now: movies, sounds (no-op proxy seam, implementable later),
and rare/high-level spells. The engine stays platform-free behind the strict
[platform interface](docs/engine/platform-interface.md); `packages/engine/src/boot.js`
assembles the proxies + resource cache + GameData/Game by injection. The old web UI
(`apps/web`) + e2e are archived in `_archive_/` (owner directive, round 913); the active
host is `apps/game`, served by `scripts/server.mjs`, rendering a GemRB-style viewport
(camera origin + zoom, culled to the visible region) with click-to-select/move.

**Selection rule — boot-critical first (owner pivot; supersedes r377/r404
simple-files-first):** each round picks the missing piece that most unblocks
**booting the game** (read files → Game/Map load → render → input → loop), wiring it
to the platform proxies and pinning it headlessly. Within a boot phase, prefer the
simplest unblocked leaf so difficult modules land on ready infrastructure. This runs
as a closed loop — pick → port/wire → test → record in the ledger → regenerate the
report → pick again — until the game boots and plays from a real folder.

Where we are right now lives in the generated report, not in this file:

- **Progress (single source of truth):** [`port-status.md`](docs/engine/port-status.md)
  — generated from [`port-manifest.json`](port-manifest.json) via `npm run port:report`.
- **The plan to 100%:** [`full-port-roadmap.md`](docs/engine/full-port-roadmap.md)
  (waves, per-file loop, verification ladder); conventions in
  [`full-port-plan.md`](docs/engine/full-port-plan.md).
- **Code-vs-oracle parity audit:** [`parity-recheck-plan.md`](docs/engine/parity-recheck-plan.md)
  (recursive subsystem → module → function → branch recheck against GemRB).
- **Gap analysis (historical detail, not status):** [archive/gameplay-gap-review.md](docs/engine/archive/gameplay-gap-review.md).
- **Per-subsystem laws:** [`specs/`](docs/engine/specs/); **per-round history:**
  [`decisions.md`](docs/engine/decisions.md) (append-only).

Recent thrusts (detail in the docs above): the combat hit chain is faithful
(THAC0/APR/GetDefense/LuckyRoll/saves/resists, typed damage, dual-wield, projectiles);
the effect queue carries ~50+ opcodes with full timing/refresh; the script engine runs
the authored opening dungeon end-to-end; stores, world-map travel, level-up, and
native GAM/SAV save/load work on the demo. The combat re-census is complete —
weapon-style AC and chunky-death were both dug **dead** on BG2 (no code writes the
proficiency-style stats; `STATE_EXPLODING` has zero consumers), so there is nothing to
port there.

16. **Temp files live under `./grb-tmp` only — never committed.** (owner directive,
    2026-11-25) Every throwaway artifact — repro/probe scripts, screenshots
    (`diag-*.png`), exports, dumps, scratch notes — is written under
    [`grb-tmp/`](grb-tmp/) (already gitignored) and never enters git. `scripts/`
    holds only permanent tooling; if a probe earns a lasting home, promote it
    deliberately, otherwise it stays in `grb-tmp/`. Delete stale `grb-tmp/` items
    when they stop mattering instead of committing them.

17. **Lessons-learned loop — check the file, refresh the rules.** (owner directive,
    2026-11-25) Before starting any porting/UI work, consult
    [`docs/engine/lessons-learned.md`](docs/engine/lessons-learned.md): it carries the
    recurring error classes (dropped seam arguments, one-clock, pack/id collisions,
    async-settle probes, authored geometry, silent refusals) and the generic prevention
    checklist. **Every 10–20 commits**, re-audit the commits since the last refresh and
    append any new recurring error family as a generic prevention rule there — generic
    rules only; per-round detail stays in `decisions.md`.

18. **Found-issues ledger — record every verification finding in the session it is
    found.** (owner directive, 2026-11-30) Any discrepancy found while verifying ported
    game logic against the GemRB oracle (parity audits, spot-checks, live probes) gets a
    row in [`docs/engine/found-issues.md`](docs/engine/found-issues.md) — timestamp
    (UTC), severity, subsystem, port location, oracle cite, the finding, and a fix
    status (`open` / `disproven` / `fixed <round/commit>` with the pinning test). A
    finding re-checked against the oracle and found wrong is marked `disproven` with
    the reason, never silently deleted. When a row is fixed, move it verbatim (newest
    first) to [`docs/engine/found-issues-archive.md`](docs/engine/found-issues-archive.md)
    so the open file stays short. Verified-clean areas are recorded too (one line each)
    so later rounds do not re-audit them blindly. The ledger is committed with the
    round that produced the findings.

19. **Cap Node memory at 1 GB by default — hunt leaks before raising the cap.**
    (owner directive, 2026-11-30) Porting 20-year-old C++ into Node invites OOMs and
    leaks, so every Node invocation that starts a server, test run, parser, build or
    probe runs with a hard heap cap of 1 GB by default:
    `node --max-old-space-size=1024 …` (or `NODE_OPTIONS=--max-old-space-size=1024 npm test`,
    `npm run dev`, the `grb` CLI, scripts under `scripts/` and throwaway probes under
    `grb-tmp/` alike). The root `package.json` scripts already carry the flag on every
    `node` invocation, so plain `npm test` / `npm run dev` / `npm run inspect` are capped
    out of the box (`node --test` children inherit it); to raise the cap for one run,
    invoke the underlying command directly with a bigger `--max-old-space-size`.
    The cap may be raised to 2–3 GB only for a genuinely expensive,
    one-off operation (a full-data audit, a huge single parse) that demonstrably needs
    it — and the reason is recorded in `docs/engine/decisions.md` in the same session.
    When an OOM or growing RSS appears, **assume a memory leak first**: find and fix
    the retention (unbounded caches/arrays, missing eviction, event-listener or
    callback accumulation, retained closures) instead of bumping the limit. A raised
    cap that hides a leak is a bug, not a fix.

20. **ALWAYS save the audit report as a file FIRST, then fix.** (owner hard rule,
    2026-11-30) When subagents/audits report findings, the consolidated report is written
    to a docs file (e.g. `docs/engine/audit-waveN-report.md`) in the SAME session, BEFORE
    any fixes land. Findings are never fixed from an in-chat summary alone — the report
    file is the record.

21. **Always review generated/ported code for infinite loops and OOM leaks.**
    (owner directive, 2026-11-30) Every piece of code we write or port — engine,
    plugins, hosts, scripts, `grb-tmp/` probes — gets a self-review pass before it
    lands for two failure classes the 20-year-old C++ never had to worry about in
    JS form:
    - **Unbounded loops:** a `while`/`for` whose exit condition is not guaranteed to
      become true (index never advances, counter wraps, condition variable unchanged),
      recursion without a depth/termination bound, iterating a collection that grows
      inside the loop, `do…while` on a condition that can't flip. Each loop must have
      a provable progress argument; where upstream GemRB has its own bound (queue
      sizes, retry counts, path lengths), port that bound and cite it
      (`File.cpp:NNNN`), never invent a larger one.
    - **Memory leaks / OOM:** unbounded `Map`/`Array`/cache growth without eviction
      or a size cap, listeners/callbacks registered repeatedly without removal,
      closures retaining whole actors/maps, per-tick allocations kept alive across
      frames, giant strings built by concatenation in a hot loop. The C++ original
      managed memory by hand; the JS port must make every retention explicit and
      bounded.

    Fix both at the source, and pin them headlessly per rule 8: any loop over
    unbounded or adversarial input gets a unit test proving termination (edge-case
    inputs included), and anything that caches gets a test proving the bound holds.
    Run everything under the rule-19 1 GB heap cap **and** the rule-22 memory guard
    so a leak fails loudly instead of growing silently.

22. **EVERY test run goes through the memory guard — no exceptions.** (owner hard
    rule, 2026-12-01) **This port leaks memory often** — a 20-year-old C++ engine
    hand-managed its memory, and the JS translation keeps reintroducing unbounded
    caches, retained actors/maps and per-tick allocations. Assume RSS grows until
    proven otherwise, and never trust a bare `node --test`: a JS heap flag alone does
    **not** cap RSS — Buffers, WASM memory, native handles and child test workers all
    escape `--max-old-space-size`, so a leaky round can swap a machine to death before
    anything throws. Therefore the ceiling is enforced at the **process-tree / cgroup**
    level, by [`scripts/mem-guard.mjs`](scripts/mem-guard.mjs)
    (pinned by [`scripts/mem-guard.test.js`](scripts/mem-guard.test.js)):

    ```sh
    npm test            # already guarded — do not call node --test directly
    npm run test:data   # inherits the guard
    npm run test:verbose
    ```

    - **Linux:** the guard re-execs through `systemd-run --user --scope
-p MemoryMax=4G -p MemorySwapMax=0 -p OOMPolicy=kill`, so the kernel kills the
      whole tree on breach.
    - **macOS / hosts without a user systemd manager** (this checkout's default: no
      `systemd-run`, no cgroups): the guard spawns the run as a detached process
      group and samples `ps -A -o pid=,ppid=,pgid=,rss=`, summing the tree every 250 ms;
      on breach it logs tree RSS + the top 5 pids and `SIGKILL`s the whole group,
      exiting **137**. If the host refuses the process snapshot, the guard exits
      **70** before launching the job. A failed runtime snapshot triggers cleanup.
      Leak fixtures must have their own bounded allocation and lifetime so they
      terminate even if supervision fails.
    - Ceilings (owner directive): **4 GB** for the test tree (`--limit 4G`, the
      memory-guard equivalent of `MemoryMax=4G`) on top of the rule-19 **1 GB** Node
      heap per process. Both stay; neither replaces the other.
    - `--test-concurrency=4` is the suite's setting (owner directive, 2026-12-01);
      the guard is what makes parallel workers safe to run.
    - **4 GB is absolute — the tools refuse more.** `--limit` above 4 GiB exits 64
      with a rule-22 refusal: no run, probe or "just this once" may raise it. The cap
      can only be lowered (`--limit 200M` for a leak repro).
    - **Backstop for everything the guard did not start:** `npm run mem:watchdog`
      ([`scripts/mem-watchdog.mjs`](scripts/mem-watchdog.mjs)) walks every Node process
      on the machine, SIGKILLs any over 4 GB and logs pid + command; it never touches
      its own ancestors. Arm it in any session that runs Node work, and use
      `npm run mem:watchdog:once` for a single CI scan. Use `--pid PID` when only a
      known process is in scope. This is what catches an
      orphaned test worker or a raw `node -e …` — the exact shape of the 2026-12-01
      incident, where a probe process reached **45 GB** while every wrapped run stayed
      green.
    - Anything else heavy (full-data audits, soak probes, `grb-tmp/` leak hunts) runs
      guarded too: `npm run mem:guard -- --limit 4G --label <name> -- <command…>`.
      Never `timeout N node …` — killing the wrapper orphans the child, which is how
      the 45 GB runaway survived; use the guard, whose tree kill covers the children.
    - **Never** call `node --test`, a soak script or a parser directly to "get it
      done"; and `GRB_MEM_GUARD=off` is for a debugged, justified single run only —
      it logs a violation warning naming the command (rule 12), it is never the way
      a commit's verification was produced.
    - **In-process caps (round of 2026-12-08, after 75 GB then 120 GB in one night).**
      The wrapper alone is not enough because it can be bypassed; three caps now live
      _inside_ the process too, all loaded by `npm test`'s `--import` flags:
      `scripts/test-env.mjs` **refuses to start** (exit 70, with the guarded command in
      the message) unless `GRB_MEM_GUARDED=1` — set only by `scripts/mem-guard.mjs`, so
      a bare `node --test` can no longer run at all; `scripts/test-memory-probe.mjs`
      samples `process.memoryUsage.rss()` every 100 ms and kills the process (exit 137)
      at an in-process ceiling (`GRB_TEST_MEM_HARD_MB`, default **1280 MB**); and
      `scripts/test-assert-bounds.mjs` bounds the _message_ of a failing equality assert
      when an operand is a class instance — that was the actual leak (see
      [`lessons-learned.md`](docs/engine/lessons-learned.md), "a failing assertion is a
      memory bomb"): one stale pin grew the process past 1.2 GiB in <250 ms by
      inspecting a cyclic `Control` graph. What no in-process cap can cover: a
      **synchronous** spin that allocates only external memory (typed arrays — V8 has no
      cap for it; `--external-memory-accounted-in-global-limit` and `--max-heap-size`
      were both measured ineffective). That one is why the wrapper stays mandatory, and
      why its sampler now starts at 60 ms and switches to 40 ms once the tree passes 60%
      of the ceiling.

23. **The SDL proxy supplies the I/O; the ported driver stays untouched.** (owner
    directive, 2026-12-02) GemRB reaches the outside world through libSDL2, and nobody
    knows every quirk of how its driver code depends on SDL. So the engine's
    `plugins/SDLVideo/*` stays a literal port of GemRB's SDL driver, and
    [`@grb/sdl`](packages/sdl/src/index.js) plays libSDL2: it supplies **every input and
    output capability** the driver calls, with SDL's own semantics, quirks included.
    The web adapters (`@grb/platform-web/sdl-*`) feed it from browser APIs.
    - When the driver and the browser disagree, change the proxy, never the driver. Do
      not add `?.` guards, host branches or "JS-friendly" rewrites to the driver to
      dodge a missing SDL behaviour. Make the proxy behave like SDL instead.
    - Emulate SDL's data shapes, not just its function names. Example: `SDL_Event` is a
      C union, and upstream reads `event.jdevice.which` on controller events and
      `event.key.keysym.sym` on every event. The proxy fills the caller's event as a
      byte-exact union so those reads alias exactly as in C.
    - When the proxy needs a browser rule, SDL2's own Emscripten backend
      (`SDL_emscripten*.c`) is the reference: page title, wheel scaling, touch
      registration, gamepad axes.
    - Every capability lands as proxy code plus a web adapter plus a headless test. The
      software backend and `createSDL()` without hooks keep Node runs working. A
      capability the host truly lacks fails like an SDL driver without it
      (`SDL_Unsupported`, logged per rule 12).
    - Spec and gap list: [`specs/sdl-compat.md`](docs/engine/specs/sdl-compat.md). Audit
      record: [`audit-sdl-proxy-2026-12-02.md`](docs/engine/audit-sdl-proxy-2026-12-02.md).

24. **Commit pending work regularly — never let the working tree pile up.** (owner
    directive, 2026-12-09) Long multi-pass sessions must not accumulate uncommitted
    changes: once the gates (rule 8) are green, commit finished work in coherent slices.
    Up to **15–20 pending files** is fine; **30+ is too many** — stop and commit the
    green, finished part before starting the next pass. This rule is the standing
    approval for those checkpoint commits (each still passes the full rule-8 gate and ends
    with its `Totals:` line); it does not cover pushing, which still needs the owner's
    request. A session that ends with a large uncommitted diff (the 2026-12-09 example:
    108 files across fourteen CHU passes) is the failure this rule exists to prevent.
