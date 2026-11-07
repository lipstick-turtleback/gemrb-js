# GemRB.js (grb-js)

A pure-JavaScript reimplementation of the [GemRB](https://gemrb.org) Infinity Engine
runtime, capable of loading and playing original Baldur's Gate II data files
(starting with GemRB's own redistributable `demo/` game) without converting them.

See [`AGENTS.md`](AGENTS.md) for the working rules (parity law, verify chain,
rendering-layer split, links), and `_plan_/plan.md` for the full architecture
specification. This README tracks what is actually built.

## Status

| Milestone | Area                                                                                                    | Status      |
| --------- | ------------------------------------------------------------------------------------------------------- | ----------- |
| M1        | Resource system: KEY, BIF, TLK, BAM/MOS/TIS/PAL, IDS, 2DA, WED + Node CLI `inspect`                     | done        |
| M2        | Area rendering (ARE→WED→TIS→MOS floor viewer) + Searchmap/A*/`DoStep` walk sim                          | done        |
| M3        | Simulation: tick loop, scripted actors (BCS runner, triggers, actions), combat pass, spells             | in progress |
| M4        | Dialog sessions + quest journal (engine-side)                                                           | done (core) |
| M5        | GUI layer: Preact overlay windows, display strings, world text popups                                   | in progress |
| M3        | Effect queue: timing modes, expiry, per-tick re-apply, damage law (opcodes grow with stats)             | in progress |
| M3        | Projectiles: `.PRO` decode, projectile registry, cast-through-projectile flight (extensions land later) | in progress |
| —         | Saves/loads, containers/inventory                                                                       | not started |

Recent (M5): the Preact overlay layer landed — message/log window, journal
window, and world-space speech bubbles all live in `apps/web/ui/` under a
reusable chrome frame that is mouse-draggable by its title bar and
mouse-resizable by edge handles, with per-window geometry persisted. Script
`DisplayString*` actions route by GemRB's `DS_*` flags; `Scriptable.overHead`
is engine state projected through the camera transform to DOM bubbles.

Recent (diagnostics): the engine is a flight recorder — variable writes,
area switches, dialog open/close, walk/attack orders, combat, world ticks,
and every resource hit/miss/recovered-breakage are logged synchronously on
GemRB's severity levels with an `[Owner]` taxonomy (`Logger.h:33–38`,
`Logging.cpp:40`); the viewer's `#loglevel` dropdown (also `?grbLog=debug`
or `grbLogger` in DevTools) filters the stream live.

Recent (viewer): ARE/CRE actors draw their real body BAMs — animated at
GemRB's 15 fps `Animation::NextFrame` clock (ported literally, pinned by
tests) with idle/walk stance-block cycles per compass orientation — with TLK
long-name labels above each sprite. Body resolution follows a three-step
ladder — avatars.2da floor lookup (GemRB's path, `CharAnimations.cpp:616–637`)
→ probed BG2-demo body map → `AM`+4-hex-animID actor anims — so every AR0602
creature with art in the demo bundle draws (the demo ships no humanoid art;
those stay warned dots). Canvas z-order law: art → debug grid
dots → sprites (painter-sorted by feet-row `Pos.y`, like GemRB) → markers →
system text; HUD DOM above all. New view toggles (`#follow` free-scroll,
`#grid` passable-cell dots with room-scale fade, `#hl-*` per-type highlight
filters); default boot area is AR0602. The full upstream draw/z-order stack
is documented in [`docs/engine/specs/rendering-order.md`](docs/engine/specs/rendering-order.md).

Recent (animation): BAM V1 cycle indices now resolve through the **FLT**
(Frame Lookup Table) exactly like GemRB's `CacheFLT`/`GetCycle`
(`BAMImporter.cpp:233`, `AnimationFactory.cpp:36`) — previously cycles indexed
the physical frame array and creatures drew each other's art. Stance→cycle
selection follows the ONE_FILE block law (`CharAnimations.cpp:1242/:1281`)
with a probed layout ladder for the demo (no avatars.2da — deviation): 16-,
9-, 8-orientation families + single-loop bodies, facing folded
`ReduceToHalf`-style; standing creatures gliding on walk art is GemRB law
(READY/WALK share a block). A background-free creature sheet harness
(`apps/web/anim-harness.html`, e2e-tested; `?creatures=ALL` sweeps the whole
bundle) proves every block × orientation decodes real art. The full law is in
[`docs/engine/specs/actor-animations.md`](docs/engine/specs/actor-animations.md).

See [`docs/engine/decisions.md`](docs/engine/decisions.md) for the dated log
of design decisions and [`docs/engine/implementation-plan.md`](docs/engine/implementation-plan.md) §0
for the current position in the execution order.

## Stack decisions

- Plain JavaScript ES modules + JSDoc types — **no TypeScript compilation**, no transpiling.
- **Node.js first**: `npm install` + `node --test` run everything; Bun is deferred (may return
  if we later pick Electrobun). Biome as linter/formatter (`npm run check`), esbuild as the
  only bundler (devDep, for the web host only — the core stays bundler-agnostic ESM).
- Engine core (`packages/core`) has **zero runtime dependencies** and must not import
  `node:*` or browser APIs — everything platform-specific is injected (filesystem,
  compression, clock, …).
- Engine behavior specs (tick loop, scripts, effects, movement, dialog, saves)
  live in [`docs/engine/`](docs/engine/) — grounded in verified GemRB source
  behavior; [`docs/engine/implementation-plan.md`](docs/engine/implementation-plan.md)
  sequences what gets ported next and what stays mocked until it matters.
- Hosts: Node.js CLI first; browser and Electron/Apple-silicon shells come with M2+.
- License: GPL-2.0-or-later (behavioral port of GemRB, GPL-2.0-or-later). Upstream
  reference checkout is pinned at `_blobs_/gemrb-master` (read-only, never shipped).

## Layout

```
packages/core            dependency-free engine (formats, resources, …)
packages/platform-node   Node filesystem + compression adapters
packages/platform-web    browser adapters (File System Access API, CompressionStream)
apps/cli                 inspect/developer CLI
apps/web                 browser host: area floor viewer (pan/zoom; esbuild-bundled)
scripts/                 data extraction (BG2 demo ISO) + web dev server
tests/fixtures           synthetic + GPL demo fixtures
docs/                    architecture, compatibility, milestones notes
port-manifest.json       source-to-target porting status (machine-readable)
```

## Usage

```sh
npm install
npm test                       # all unit tests (node --test)
npm run check                  # biome lint + format
node apps/cli/index.js inspect _blobs_/gemrb-master/demo   # inspect the GemRB demo game data
npm run dev                    # browser host → http://127.0.0.1:8080/ (esbuild watch + serve)
```

`npm run build:web` produces a single `apps/web/dist/main.js` bundle; `npm run dev`
bundles the same way on every change (esbuild watch), serves `apps/web` only — the
repo and `_blobs_` stay out of reach — and reloads the browser via esbuild's
`/esbuild` SSE endpoint. Game data never crosses HTTP: the page reads your picked
folder through the File System Access API. Open it in
Chrome/Edge, click **Open game folder…**, and select an extracted game root —
the same one `scripts/extract-bg2-demo.sh` publishes (e.g. `_blobs_/bg2-demo/game`).
Areas are listed from `mastarea.2da`; floor tiles compose via the same
ARE→WED→TIS pipeline as the CLI.

To point it at a real (purchased) BG2 installation, pass its directory — never
commit game data to this repository.

## Test data locations (local only, never committed)

- `_blobs_/gemrb-master/demo` — GemRB's redistributable demo game (GPL fixtures
  are copied from here into `packages/core/test/fixtures/gemrb-demo/`).
- `_blobs_/bg2-demo/game` — canonical BG2 demo data root (chitin.key,
  dialog.tlk, `data/*.bif`, `override/`) used to exercise the loaders against
  shipped data. Build it from the original ISO with
  [`scripts/extract-bg2-demo.sh`](scripts/extract-bg2-demo.sh); the ISO
  source and layout rationale are documented in
  [`docs/bg2-demo-data.md`](docs/bg2-demo-data.md). Its bytes must stay out
  of git.
