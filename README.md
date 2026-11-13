# GemRB.js (grb-js)

A pure-JavaScript reimplementation of the [GemRB](https://gemrb.org) Infinity Engine
runtime, capable of loading and playing original Baldur's Gate II data files
(starting with GemRB's own redistributable `demo/` game) without converting them.

## Why this exists — preservation

Games like Baldur's Gate II are legendary, but the _software that runs them_ is
mortal: 25-year-old executables rot on modern operating systems, 32-bit support
quietly disappears, old DRM dies with its activation servers, and native builds get
abandoned one platform at a time. The game _content_, in contrast, is immortal — the
original data files (`chitin.key`, the `data/` BIF archives, `dialog.tlk`, every
sprite and script) are platform-independent bytes that read exactly the same in 2001
and in 2031.

So this project reimplements the **engine**, not the game, and loads the original
data untouched. The goal: anyone, on any device with a browser or Node.js, points the
engine at their **original, unmodified game files** and plays — no conversion, no
patches, no platform-specific binaries, nothing to re-buy or lose when a store
closes. Classic gems keep running on modern hardware, indefinitely; we can show our
kids — and theirs — what they missed, and just press Play.

See [`AGENTS.md`](AGENTS.md) for the working rules (parity law, verify chain,
rendering-layer split, links), and [`_plan_/plan.md`](_plan_/plan.md) for the original
architecture specification. This README tracks what is actually built.

## Status

**Porting progress lives in one place: [port-status.md](docs/engine/port-status.md)**
(generated from `port-manifest.json`, the single source of truth — regenerate with
`npm run port:report`). The plan for porting **all** of GemRB — mechanical
completeness ledger, 1:1 translation waves, verification ladder — is the
[full-port roadmap](docs/engine/full-port-roadmap.md).

The engine boots the original BG2 demo, plays the authored opening dungeon
(rescue Imoen, the Waste Golem quest, the keyed Jail Portal), fights, casts, trades,
levels up, travels the world map, and saves/restores a campaign — all from original
bytes. Behavior is ported from the GemRB C++ oracle with `File.cpp:NNNN` cites; the
per-round history lives in [`docs/engine/decisions.md`](docs/engine/decisions.md) and
the per-subsystem laws in [`docs/engine/specs/`](docs/engine/specs/).

For the player-facing rules and current coverage in gameplay order, see the
[BG2 gameplay mechanics reference](docs/engine/mechanics/index.md). For the systematic
code-vs-oracle audit, see the [parity recheck plan](docs/engine/parity-recheck-plan.md).

### Milestones (original architecture plan — all landed)

| Milestone | Deliverable                                                                            | Status               |
| --------- | -------------------------------------------------------------------------------------- | -------------------- |
| M1        | Resource system: KEY, BIF, TLK, BAM/MOS/TIS/PAL, IDS, 2DA, WED + Node CLI `inspect`    | done                 |
| M2        | Area rendering (ARE→WED→TIS→MOS floor viewer) + Searchmap/A*/`DoStep` walk sim         | done                 |
| M3        | Simulation: tick loop, scripted actors (BCS runner, triggers, actions), combat, spells | in progress (strong) |
| M4        | Dialog sessions + quest journal (engine-side)                                          | done (core)          |
| M5        | GUI layer: Preact overlay windows, display strings, world text popups                  | in progress          |
| M6        | Save/load: native GAM/SAV, browser autosave/resume, ZIP export/import                  | done (core)          |

### Subsystem coverage (capability snapshot of the current sim — not porting progress; canonical progress: [port-status.md](docs/engine/port-status.md))

| Domain              | What works                                                                                                                                                                                                                                                               | Spec                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Resources & formats | KEY/BIF/TLK/2DA/IDS + every gameplay format byte-exact (ARE/WED/TIS/MOS/BAM/PAL/CRE/ITM/SPL/EFF/DLG/BCS/STO/WMP/PRO/GAM/SAV/ACM/VVC/CHU/…); XOR encryption; GemRB oracle fixtures                                                                                        | [format-coverage](docs/engine/format-coverage.md)                                                                                       |
| Rendering           | ARE→WED→TIS→MOS floor, searchmap depth-sorted sprites, day/night tint, fog, door art swap, ground allegiance ellipses; canvas world + DOM overlay split                                                                                                                  | [rendering-order](docs/engine/specs/rendering-order.md)                                                                                 |
| Avatars & animation | vendored `unhardcoded/` tables, `avatars.2da` lookup + stance suffix laws, BAM V1 FLT cycles, orientation enum, paperdoll palettes, horizontal reflection                                                                                                                | [actor-animations](docs/engine/specs/actor-animations.md) · [avatar-animation](docs/engine/specs/avatar-animation.md)                   |
| Movement            | A* + `DoStep`/`ScaleDeltas`, pixel-exact goal test, line-of-sight (`PF_SIGHT`), same-cell stop law, formations                                                                                                                                                           | [movement-pathfinding](docs/engine/specs/movement-pathfinding.md)                                                                       |
| Scripts             | BCS parse → slots → staggered ticks → action queue; triggers/actions census-driven; timers (game + RealTime), variable scopes, action overrides, cutscene runner                                                                                                         | [bcs-interpreter](docs/engine/specs/bcs-interpreter.md)                                                                                 |
| Combat              | THAC0/APR/GetDefense/LuckyRoll/saves/resists hit chain, typed damage + per-type AC, weapon dice + STR rows, dual-wield + proficiency, ranged ammo, projectiles, sleep-on-fists, auto-hit, party AI auto-engage                                                           | [stat-mods](docs/engine/specs/stat-mods.md) · [saving-throws](docs/engine/specs/saving-throws.md)                                       |
| Effects & spells    | EffectQueue timing modes/refresh/expiry; ~100 opcodes (live census in port-status) (stat mods, regen, poison, conditions + cures, invisibility, mirror image/stoneskin, sanctuary, spell turning, globes, spell shield/trap, level immunity); memorize→cast→deplete→rest | [effects](docs/engine/specs/effects.md) · [equipment-effects](docs/engine/specs/equipment-effects.md)                                   |
| Entities            | ARE actors/doors/containers/regions boot; door open/close state machine + bash/pick/disarm; ground containers + random treasure; entrance placement; live area transfer                                                                                                  | [are-entities](docs/engine/specs/are-entities.md) · [doors](docs/engine/specs/doors.md) · [containers](docs/engine/specs/containers.md) |
| Inventory & trade   | stack model, slot-matrix equip law, real item icons, paperdoll + chest windows, stores (buy/sell/identify/drinks/rooms/cures/donations), reputation prices                                                                                                               | [inventory](docs/engine/specs/inventory.md)                                                                                             |
| Dialog & journal    | DLG state machine, recruitment, quest journal, banter/area-comment timer (fidelity port; demo ships no banter tables)                                                                                                                                                    | [dialog](docs/engine/specs/dialog.md) · [banter](docs/engine/specs/banter.md)                                                           |
| Progression         | chargen (BG2 GUIScript numbers), XP awards + XPLEVEL level-up, thieving skills, reputation                                                                                                                                                                               | [mechanics/progression](docs/engine/mechanics/progression.md)                                                                           |
| World & travel      | WMP world-map codec + window, travel-time advancement, random encounters/ambush                                                                                                                                                                                          | [mechanics/exploration](docs/engine/mechanics/exploration.md)                                                                           |
| Persistence         | native GAM/SAV round-trip, browser autosave/resume, quicksave (F2/F3), ZIP export/import                                                                                                                                                                                 | [savegame](docs/engine/specs/savegame.md)                                                                                               |
| Web host            | frosted-glass Preact shell, window manager v2 (drag/resize/minimize/persist), party/action docks, game log, spellbook/map/journal, HUD, creature/script/dialog harnesses                                                                                                 | [ui-overhaul](docs/web/ui-overhaul.md) · [hud-parity](docs/web/hud-parity.md)                                                           |

**Known gaps** (campaign-depth, not architecture) are tracked in the canonical
pending queue: `port-manifest.json → pending`, rendered in
[port-status.md](docs/engine/port-status.md). Detailed analysis lives in the
[gameplay gap review](docs/engine/gameplay-gap-review.md) and
[mechanics coverage](docs/engine/mechanics/coverage.md).

## Stack decisions

- Plain JavaScript ES modules + JSDoc types — **no TypeScript compilation**, no
  transpiling. Biome for lint+format (`npm run check`); esbuild is the only bundler
  (devDep, web host only — the core stays bundler-agnostic ESM).
- Engine core (`packages/core`) has **zero runtime dependencies** and must not import
  `node:*` or browser APIs — everything platform-specific is injected via the
  `@grb/platform-node` / `@grb/platform-web` adapters (see
  [platform-interface](docs/engine/platform-interface.md)).
- `packages/sim` is the model; hosts are the view. The sim never touches DOM/canvas.
- Behavior specs live in [`docs/engine/`](docs/engine/), grounded in verified GemRB
  source; [implementation-plan](docs/engine/implementation-plan.md) sequences what gets
  ported next and what stays mocked.
- License: GPL-2.0-or-later (behavioral port of GemRB). Reference checkouts are pinned
  under `_blobs_/` (read-only, never shipped): **GemRB** (behavioral oracle),
  **NearInfinity** (file-format structs + opcode classes), **WeiDU** (format parsers +
  script grammars), and the **IESDP** mirror (`_blobs_/iesdp-master`). See
  [reference-sources](docs/engine/reference-sources.md) for which source governs which
  subsystem and how disagreements are resolved.

## Layout

```
packages/core            dependency-free formats/resource pipeline (KEY BIF TLK BAM MOS TIS PAL IDS 2DA WED …)
packages/sim             simulation: world, actors, scripts (BCS), actions/triggers, movement, dialog, journal, spells
packages/platform-node   Node adapters (filesystem, compression)
packages/platform-web    browser adapters (File System Access, CompressionStream)
apps/cli                 inspect CLI
apps/web                 browser host: canvas viewer + Preact overlay windows + walk-sim harness
apps/web/ui              Preact components (window chrome, message window, world popups)
e2e                      Playwright specs against the viewer
scripts                  demo extraction + web dev server + one-off probes
tests/fixtures           synthetic fixtures + GPL demo-derived fixtures
port-manifest.json       single source of truth: completeness ledger + behavioral entries + pending queue
```

## Usage

```sh
npm install
npm test                          # unit tests (node --test)
GRB_TEST_DATA=1 npm test          # + real BG2-demo-disc checks
npm run check                     # biome lint + format
npm run build:web                 # web bundle
npx playwright test               # e2e — deferred: run on demand, not per commit
                                  # (npm run test:e2e:smoke = 9-test subset)
node apps/cli/index.js inspect _blobs_/gemrb-master/demo
npm run dev                       # browser host → http://127.0.0.1:8080/ (esbuild watch + serve)
```

`npm run dev` bundles on every change (esbuild watch), serves `apps/web` only — the
repo and `_blobs_` stay out of reach — and reloads via esbuild's `/esbuild` SSE
endpoint. Game data never crosses HTTP: the page reads your picked folder through the
File System Access API. Open it in Chrome/Edge, click **Open game folder…**, and select
an extracted game root (e.g. `_blobs_/bg2-demo/game`). To point it at a real
(purchased) BG2 installation, pass its directory — never commit game data.

## Test data locations

- `_blobs_/gemrb-master/demo` — GemRB's redistributable demo game (GPL fixtures are
  copied from here into `packages/core/test/fixtures/gemrb-demo/`).
- `_blobs_/bg2-demo/game` — canonical BG2 demo data root (chitin.key, dialog.tlk,
  `data/*.bif`, `override/`). Build it from the original ISO with
  [`scripts/extract-bg2-demo.sh`](scripts/extract-bg2-demo.sh); provenance and layout
  rationale in [`docs/bg2-demo-data.md`](docs/bg2-demo-data.md). Its bytes stay out of
  git.
- Everything above is commercial or extractable data and is **local only, never
  committed**. One exception: the GemRB source backup below — free software, not game
  data.

## Upstream GemRB — our oracle, and our thanks

This project is a behavioral port of [GemRB](https://gemrb.org), the free
(open-source, GPL-2.0-or-later) Infinity Engine runtime. Every mechanic in these
packages was first read out of GemRB's C++ and re-expressed in JavaScript; when we hit
a question about how the engine _actually_ behaves, GemRB's source is the answer.

To keep that oracle durable, the exact upstream checkout we port from is committed at
[`_blobs_/gemrb-master.zip`](_blobs_/gemrb-master.zip) — GitHub archive of `gemrb/gemrb`
at commit `cf82209b9b668ffb3ff888dc64080214044cc304` (master, 2026-11-05). Extract it to
`_blobs_/gemrb-master/` (the path all `File.cpp:NNNN` citations resolve against); the
extracted tree stays untracked, the zip is the source of truth. GemRB's own
GPL-2.0-or-later license (in `COPYING` inside the archive) also covers any vendored
GemRB asset — e.g. `gemrb/unhardcoded/` engine configuration tables, which are part of
GemRB's own distribution, not of the game install; those may be vendored into
`packages/core/src/data/` with a provenance note in
[`docs/engine/decisions.md`](docs/engine/decisions.md).

We owe this project's existence to the GemRB team and contributors — a couple of
decades of patient reverse engineering of the Infinity Engine, documented in the open,
plus the IESDP community behind [the file-format documentation](https://gemrb.org/iesdp/)
this port leans on every day (mirrored at `_blobs_/iesdp-master`). Thank you — this
port exists because you made the originals free.
