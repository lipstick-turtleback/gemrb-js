# GemRB.js (grb-js)

A pure-JavaScript reimplementation of the [GemRB](https://gemrb.org) Infinity Engine
runtime, capable of loading and playing original Baldur's Gate II data files
(starting with GemRB's own redistributable `demo/` game) without converting them.

See `_plan_/plan.md` for the full architecture specification. This README tracks
what is actually built.

## Status

| Milestone | Area                                                          | Status      |
| --------- | ------------------------------------------------------------- | ----------- |
| M1        | Resource system: KEY, BIF, TLK, 2DA, IDS + Node CLI `inspect` | in progress |
| M2+       | Area rendering, simulation, rules, scripting, GUI             | not started |

## Stack decisions

- Plain JavaScript ES modules + JSDoc types — **no TypeScript compilation**, no transpiling.
- Bun as package manager and test runner (`bun test`), Biome as linter/formatter (`bun run check`).
- Engine core (`packages/core`) has **zero runtime dependencies** and must not import
  `node:*` or browser APIs — everything platform-specific is injected (filesystem,
  compression, clock, …).
- Hosts: Node.js CLI first; browser and Electron/Apple-silicon shells come with M2+.
- License: GPL-2.0-or-later (behavioral port of GemRB, GPL-2.0-or-later). Upstream
  reference checkout is pinned at `_blobs_/gemrb-master` (read-only, never shipped).

## Layout

```
packages/core            dependency-free engine (formats, resources, …)
packages/platform-node   Node filesystem + compression adapters
apps/cli                 inspect/developer CLI
tests/fixtures           synthetic + GPL demo fixtures
docs/                    architecture, compatibility, milestones notes
port-manifest.json       source-to-target porting status (machine-readable)
```

## Usage

```sh
bun install
bun test                       # all unit tests
bun run check                  # biome lint + format
node apps/cli/index.js inspect _blobs_/gemrb-master/demo   # inspect the GemRB demo game data
```

To point it at a real (purchased) BG2 installation, pass its directory — never
commit game data to this repository.
