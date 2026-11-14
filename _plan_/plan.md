# GemRB.js — Technical Porting Plan

Architecture specification · C++ → pure JavaScript · Original Baldur's Gate II compatibility · Node.js + Browser

> **Historical spec.** This is the original high-level architecture + milestone
> plan, kept as the design reference. It is not the living status: for what is
> actually built see [port status](../docs/engine/port-status.md), for execution order
> see the [full-port roadmap](../docs/engine/full-port-roadmap.md), and for the
> code-vs-oracle audit see [parity-recheck-plan.md](../docs/engine/parity-recheck-plan.md).

## 1. Executive decision

Build GemRB.js, a pure-JavaScript reimplementation of GemRB's runtime, capable of loading and playing the original Baldur's Gate II: Shadows of Amn and eventually Throne of Bhaal without converting the game files.

The new engine should share 100% of its game simulation and file-format code between Node.js and browsers. Only filesystem access, rendering surfaces, audio output, and operating-system integration should vary.

I recommend:

- JavaScript ES modules + JSDoc as the default; TypeScript is allowed only where it genuinely helps (host/app shells with typed IPC boundaries), kept minimal — basic types only, no generics-heavy type gymnastics. Engine core stays plain JS + JSDoc.
- Zero mandatory third-party runtime dependencies in the engine core.
- Canvas2D first, WebGL2 later, using a renderer abstraction from day one.
- Browser-first: the engine must run in the browser; Node.js is the development and test runtime. Desktop is deferred and will later wrap the same web build with minimal engine changes (Electrobun is the current candidate — decide when the web build works, not before).
- GemRB as the behavioral oracle, not a codebase to translate mechanically.
- Original BG2 only for the initial release, postponing BG1, IWD, PST, and Enhanced Edition compatibility.

GemRB's existing engine initialization, resource system, game scripting, and actor logic are tightly interconnected. In particular, `Interface.cpp` initializes resource sources, plugins, video, game settings, and GUI scripting, while `Actor.cpp` contains substantial rules-related behavior. These dependencies make a literal C++ class-by-class translation risky.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+1



Target architecture

One engine, two hosts

Node.js / Desktop

Native filesystem, desktop shell

Browser

File System Access, OPFS

Shared pure-JavaScript engine

Resource manager

Binary format parsers

World & entities

BG2 rules / effects

BCS script VM

Dialogue engine

Game simulation

Save / load

Original BG2 game data

CHITIN.KEY · BIF · TLK · ARE · CRE · BAM · BCS · DLG

## 2. Scope and compatibility contract

A successful port must preserve more than the ability to parse Infinity Engine formats.

| Requirement               | Initial target            | Full target                      |
| ------------------------- | ------------------------- | -------------------------------- |
| Original BG2 installation | Read-only access          | Full game support                |
| Original binary resources | Lossless decoding         | Read/write where needed          |
| World rendering           | Accurate static maps      | Animations, lighting, fog        |
| Characters                | Load/display CRE          | Full AD&D 2e rules               |
| Scripting                 | Parse BCS                 | Execute BG2 actions/triggers     |
| Dialogues                 | Parse DLG                 | Full dialogue state machine      |
| Game interface            | Minimal functional UI     | BG2-compatible GUI               |
| Save games                | Internal snapshots        | Compatible GAM/SAV serialization |
| Browser                   | Load selected game folder | Full playable game               |
| Desktop                   | Node CLI viewer           | Packaged application             |

Explicit exclusions for version 1.0: Enhanced Edition formats, multiplayer, other Infinity Engine games, and comprehensive mod compatibility.

There is an important distinction between supporting original BG2 data and producing byte-for-byte identical execution to BioWare's original executable. The goal is functional game compatibility, with GemRB's documented behavior as the primary reference.

## 3. Concrete GemRB C++ → JS module mapping

The following mapping uses GemRB's existing `gemrb/core/`, `gemrb/plugins/`, and GUI scripting organization. Some targets consolidate several C++ classes; the JS file names are proposed rather than existing files.

### 3.1 Core engine and resources

| GemRB source            | Proposed JS module             | Responsibility                            |
| ----------------------- | ------------------------------ | ----------------------------------------- |
| `core/Interface.cpp`    | `core/engine.js`               | Engine lifecycle and service coordination |
| `core/GameData.cpp`     | `resources/game-data.js`       | Resource lookup and caching               |
| `core/ResourceSource.*` | `resources/resource-source.js` | Unified resource source interface         |
| `core/PluginMgr.*`      | `core/registry.js`             | Static loader and service registration    |
| `core/Game.cpp`         | `world/game.js`                | Campaign state                            |
| `core/Map.cpp`          | `world/area.js`                | Loaded area state                         |
| `core/TileMap.*`        | `world/tile-map.js`            | Tile and area geometry                    |
| `core/GlobalTimer.*`    | `simulation/clock.js`          | Game ticks and scheduling                 |
| `core/RNG.*`            | `simulation/rng.js`            | Deterministic random generator            |
| `core/Streams/*`        | `binary/reader.js`             | Binary stream primitives                  |

The first refactoring should break `Interface.cpp` into small services rather than recreate its global singleton architecture.

### 3.2 Binary resource importers

Map the relevant format importers under `gemrb/plugins/` to the following JS files. The exact plugin directory and source-file names should be verified against a pinned upstream commit before generating per-file porting tasks.

| GemRB importer family | JS target                          | Priority |
| --------------------- | ---------------------------------- | -------- |
| KEY importer          | `formats/key.js`                   | P0       |
| BIF importer          | `formats/bif.js`                   | P0       |
| TLK / string importer | `formats/tlk.js`                   | P0       |
| 2DA / table importer  | `formats/2da.js`                   | P0       |
| IDS / symbol importer | `formats/ids.js`                   | P0       |
| BAM importer          | `formats/bam.js`                   | P1       |
| MOS importer          | `formats/mos.js`                   | P1       |
| TIS importer          | `formats/tis.js`                   | P1       |
| WED importer          | `formats/wed.js`                   | P1       |
| ARE importer          | `formats/are.js`                   | P1       |
| CRE importer          | `formats/cre.js`                   | P2       |
| ITM importer          | `formats/itm.js`                   | P2       |
| SPL importer          | `formats/spl.js`                   | P2       |
| EFF importer          | `formats/eff.js`                   | P2       |
| DLG importer          | `formats/dlg.js`                   | P3       |
| BCS importer          | `formats/bcs.js`                   | P3       |
| GAM / SAV importers   | `formats/gam.js`, `formats/sav.js` | P4       |

Additional resource formats, including visual effects, animation definitions, audio, and interface resources, should be added as their dependent milestones require them.

### 3.3 Simulation, scripts, and UI

| GemRB source                   | Proposed JS module                 |
| ------------------------------ | ---------------------------------- |
| `core/Scriptable/Actor.cpp`    | `entities/actor.js` plus `rules/*` |
| `core/Scriptable/Container.*`  | `entities/container.js`            |
| `core/GameScript/GameScript.*` | `scripting/vm.js`                  |
| `core/GameScript/GSUtils.*`    | `scripting/context.js`             |
| GameScript actions             | `scripting/actions/*`              |
| GameScript triggers            | `scripting/triggers/*`             |
| `core/EffectQueue.*`           | `rules/effect-queue.js`            |
| `core/DialogHandler.*`         | `dialogue/dialogue-engine.js`      |
| `core/GUI/GameControl.*`       | `input/game-controller.js`         |
| `core/GUI/WindowManager.*`     | `ui/window-manager.js`             |
| `core/Video/*`                 | `render/*`                         |
| Audio interfaces and drivers   | `audio/*`                          |

The scripting system deserves its own workstream. GemRB's `GSUtils.cpp` alone contains thousands of lines handling script execution helpers, object selection, visibility, creature creation, visual effects, and other interactions.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub



### 3.4 Python GUI scripting: a hidden major dependency

GemRB also uses Python GUI scripts. Its build documentation lists Python as a required dependency, and `Interface.cpp` explicitly initializes the GUI script engine.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+1



A pure-JS port cannot simply remove Python and expect the original GUI to function.

I recommend translating the BG2-specific GUI scripts into JavaScript, backed by a compatibility API that reproduces the GemRB GUI functions they call.

This is a separate migration from porting the C++ engine.

## 4. Repository structure

Use a monorepo with a dependency-free engine core and separate host applications.

```
gemrb-js/
├── packages/
│   ├── core/
│   │   └── src/
│   │       ├── binary/
│   │       ├── formats/
│   │       ├── resources/
│   │       ├── entities/
│   │       ├── world/
│   │       ├── simulation/
│   │       ├── scripting/
│   │       │   ├── actions/
│   │       │   └── triggers/
│   │       ├── dialogue/
│   │       ├── rules/
│   │       ├── saves/
│   │       └── engine.js
│   │
│   ├── renderer/
│   │   └── src/
│   │       ├── canvas2d/
│   │       ├── webgl2/
│   │       ├── scene.js
│   │       └── sprites.js
│   │
│   ├── audio/
│   │   └── src/
│   │       ├── decoder.js
│   │       └── mixer.js
│   │
│   ├── platform-node/
│   │   └── src/
│   │       ├── filesystem.js
│   │       ├── compression.js
│   │       └── storage.js
│   │
│   └── platform-browser/
│       └── src/
│           ├── filesystem.js
│           ├── compression.js
│           └── storage.js
│
├── apps/
│   ├── cli/
│   ├── desktop/
│   └── web/
│
├── tests/
│   ├── fixtures/
│   ├── unit/
│   ├── integration/
│   ├── differential/
│   └── visual/
│
├── tools/
│   ├── extract-fixtures.js
│   ├── inspect-resources.js
│   ├── compare-traces.js
│   └── generate-coverage.js
│
├── reference/
│   └── gemrb/            # Pinned upstream reference
│
└── docs/
    ├── architecture.md
    ├── compatibility.md
    └── milestones.md
```

The `reference/gemrb` directory should be a Git submodule or separately checked-out repository. It is not part of the shipped JS runtime.

## 5. Module dependency graph

Dependencies flow downward. Simulation must not import browser, renderer, or Node-specific modules.

The engine coordinator receives its dependencies through construction, not global imports.

```
export class Engine {
  constructor({
    filesystem,
    compression,
    storage,
    renderer,
    audio,
    clock,
    rng
  }) {
    this.filesystem = filesystem;
    this.compression = compression;
    this.storage = storage;
    this.renderer = renderer;
    this.audio = audio;
    this.clock = clock;
    this.rng = rng;
  }

  async initialize(gamePath) {
    // Load resource index and configuration.
  }

  tick() {
    // Advance exactly one simulation tick.
  }

  render() {
    // Submit a renderable scene.
  }
}
```

For portability, `Engine` must not directly use `fs`, `process`, `window`, `document`, or `navigator`.

## 6. Runtime dependencies and platform adapters

### Dependency policy

| Component             | Node.js                     | Browser                            |
| --------------------- | --------------------------- | ---------------------------------- |
| Binary parsing        | DataView                    | DataView                           |
| Filesystem            | `node:fs/promises`          | File API / directory handles       |
| Random file reads     | FileHandle positional reads | Blob.slice / File.slice            |
| Decompression         | `node:zlib`                 | DecompressionStream or JS fallback |
| Rendering             | Browser-based desktop shell | Canvas2D / WebGL2                  |
| Audio output          | Desktop shell Web Audio     | Web Audio                          |
| Save storage          | Filesystem                  | OPFS / IndexedDB                   |
| Game timing           | Injected clock              | Injected clock                     |
| Background processing | Worker threads              | Web Workers                        |
| UI                    | JS GUI layer                | Same JS GUI layer                  |

Pure JavaScript here means no C++, native addon, or WebAssembly engine module. It does not prohibit using built-in Node APIs or browser APIs at the platform boundary.

A complication is that browser support for directory access and compression is not identical across Safari, Chrome, and Firefox. The browser adapter should therefore support two import strategies: a persistent directory handle where supported, and a user-selected collection of files as a fallback.

For BG2, avoid reading every BIF archive into memory. Support random access from the beginning.

### Resource loading API

```
/**
 * @typedef {Object} RandomAccessFile
 * @property {number} size
 * @property {(offset: number, length: number)
 *   => Promise<Uint8Array>} read
 * @property {() => Promise<void>} close
 */

/**
 * @typedef {Object} GameFilesystem
 * @property {(path: string)
 *   => Promise<RandomAccessFile>} open
 * @property {(path: string)
 *   => Promise<boolean>} exists
 * @property {(path: string)
 *   => Promise<string[]>} list
 */
```

This lets the same KEY/BIF parser work against a native file handle, browser `File`, or in-memory fixture.

The resource manager should additionally handle case-insensitive lookup, resource override precedence, archive indexing, decompression, and bounded caching. Original BG2 installations frequently contain filenames and directory layouts that require compatibility-aware path resolution.

## 7. Implementation workstreams

### Workstream A — Binary formats and resource system

First implementation priority

Goal: Open an original BG2 installation and resolve every resource through `CHITIN.KEY`.

Build in this order:

1. Binary reader with little-endian integers, fixed-length strings, offsets, and bounds checking.
2. KEY parser and archive index.
3. BIF parser and compressed archive handling where applicable.
4. Override directory resolution.
5. TLK string resolution, including legacy text encoding.
6. 2DA and IDS table parsers.
7. Resource registry and bounded cache.

The KEY index references resources inside BIF archives; the loader must preserve the distinction between archive identifiers and individual resource locators. Resource identifiers are not arbitrary filesystem paths.

First executable result

```
node apps/cli/index.js inspect /Games/BG2

# Expected shape of output:
Game: Baldur's Gate II
KEY: valid
BIF archives: [count]
Resources indexed: [count]
Dialog strings: [count]
Missing archives: [count]
```

The counts must come from the user's actual installation, not hardcoded assumptions.

Acceptance gate: Compare resource names, type identifiers, offsets, lengths, and resolved bytes against GemRB or a separate trusted Infinity Engine inspector. No rendering is needed yet.

### Workstream B — Graphics and world viewer

Goal: Render a BG2 area with correct backgrounds, sprites, and camera behavior.

Implement the formats in dependency order:

1. Palette and bitmap decoding, including BAM sprite frames.
2. MOS image assembly and TIS tile decoding.
3. WED tile overlays, door states, and area geometry.
4. ARE entity placement and area metadata.
5. Animation sequences, layering, and camera movement.
6. Lighting, fog of war, and visual effects.

Start with Canvas2D. Cache decoded images and use dirty-region or visible-region rendering where appropriate. Don't build a sophisticated WebGPU renderer before the game logic works.

Acceptance gate: Load an original BG2 area, pan and zoom, render animated actors, and compare screenshots against a reference rendering at fixed resolution.

### Workstream C — World simulation and entities

Goal: Move a controllable character through a BG2 area.

Port:

- Actor state and statistics.
- Area object collections.
- Movement and collision.
- Pathfinding and path occupancy.
- Selection and command queues.
- Doors, containers, triggers, and area transitions.
- Deterministic simulation ticks.

The engine should maintain a strict distinction between simulation coordinates and screen coordinates.

Use integer or fixed-point behavior where the original engine's calculations require it. JavaScript `Number` is sufficient for most game logic, but C++ signedness, overflow, integer division, and bitwise behavior must be reproduced deliberately.

Acceptance gate: A selected character can walk to a destination, navigate obstacles, open doors, and trigger area transitions.

### Workstream D — AD&D 2e rules and combat

Goal: Reproduce BG2 character and combat mechanics.

Break the original actor implementation into independent rule modules:

```
rules/
├── stats.js
├── classes.js
├── experience.js
├── inventory.js
├── equipment.js
├── attacks.js
├── damage.js
├── saving-throws.js
├── spellcasting.js
├── effect-queue.js
├── effect-opcodes/
├── status-effects.js
└── death.js
```

Effects are particularly important. Many BG2 mechanics are implemented through effect opcodes, durations, stacking rules, immunities, and derived statistics. Merely loading `SPL` and `EFF` files will not produce working spells.

Acceptance gate: Deterministic test encounters match expected hit rolls, damage, saving throws, effects, and expiration timing.

### Workstream E — BCS scripting and DLG dialogues

Goal: Execute BG2 campaign logic.

Implement BCS as a data-driven interpreter rather than translating scripts into JavaScript source code.

```
BCS binary
    ↓
Decoded script structures
    ↓
Conditions / triggers
    ↓
Object resolution
    ↓
Action dispatch
    ↓
World state mutations
```

Build trigger and action registries with explicit handlers. The registry should distinguish implemented, partially implemented, and unsupported operations.

For dialogue, implement DLG states, conditions, response options, transitions, actions, journal updates, and global-variable changes.

Acceptance gate: A scripted NPC initiates dialogue, presents correct responses, changes global state, and performs the appropriate follow-up actions.

### Workstream F — GUI migration

Goal: Replace GemRB's Python-driven GUI with JS.

Implement a compatibility facade for the original GUI operations, but don't recreate a Python interpreter.

Port the BG2 GUI behavior screen by screen: main menu, character creation, party management, inventory, spellbook, journal, map, dialogue, and save/load.

The BG2 UI assets can remain in their original formats. This workstream must also handle GUI resource formats and coordinate/layout behavior, not just Python-to-JS function translation.

Acceptance gate: Complete the BG2 character creation and game-start sequence using the new JS UI.

### Workstream G — Save/load and packaging

Goal: Preserve gameplay progress across both hosts.

Start with an internal JSON or structured binary snapshot format for development. Once simulation behavior stabilizes, implement original BG2-compatible save serialization.

Keep internal snapshots and Infinity Engine save files as distinct formats. A convenient internal save format is not a substitute for compatible `.GAM`, `.SAV`, and related resource serialization.

Browser packaging comes first — a game that runs in the browser from a directory-picked game folder is the milestone. Desktop packaging (Electrobun or similar thin webview wrapper) is explored only afterwards, and must be achievable without engine changes; keep platform APIs behind the adapter boundary so this stays cheap.

## 8. Test strategy — the most important part of the project

I would treat this as a differential port, with the existing C++ GemRB acting as a reference implementation.

GemRB already includes a small test suite and supports Google Test in its build configuration. Its development history also includes numerous fixes to scripting, effects, rendering, and compatibility.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+1



### Five testing layers

| Layer                     | What to verify                   | Mechanism              |
| ------------------------- | -------------------------------- | ---------------------- |
| 1. Binary correctness     | Exact resource parsing           | Golden fixtures        |
| 2. Format compatibility   | Parsed fields match reference    | Differential tests     |
| 3. Simulation correctness | Same actions and world changes   | Deterministic traces   |
| 4. Rendering correctness  | Pixel/layout similarity          | Screenshot comparisons |
| 5. Game compatibility     | Quests, dialogues, combat, saves | Automated playthroughs |

### A. Golden binary fixtures

For each file format, generate small, versioned fixtures with expected decoded values.

For example:

```
tests/fixtures/
├── key/
│   ├── minimal.key
│   └── expected.json
├── bif/
├── tlk/
├── bam/
├── are/
└── cre/
```

Use synthetic or appropriately licensed test data for public CI. Keep fixtures extracted from your commercial BG2 installation private.

Every parser should test truncated files, invalid offsets, malformed counts, oversized allocations, unsupported versions, and unknown resource types.

### B. Differential testing

Create a small C++ reference harness around GemRB where feasible, exposing selected operations as JSON.

For example, both engines receive the same creature and test conditions.

GemRB C++

Reference implementation

```
{
  "hp": 42,
  "ac": 3,
  "attackRoll": 17
}
```

GemRB.js

Candidate implementation

```
{
  "hp": 42,
  "ac": 3,
  "attackRoll": 17
}
```

Normalize nondeterministic fields before comparing. Use seeded randomness and explicit simulation ticks. A C++ reference harness will require some engineering because many GemRB functions depend on initialized global game state.

### C. Deterministic simulation traces

Record operations and state changes:

```
{
  "tick": 120,
  "event": "attack",
  "actor": 1001,
  "target": 1002,
  "roll": 17,
  "damage": 6,
  "targetHp": 24
}
```

Compare state transitions rather than requiring identical internal function calls. This allows the JS architecture to differ from the C++ architecture while preserving observable behavior.

### D. Visual regression testing

For each important area, use fixed camera coordinates, animation frame, and palette configuration.

Measure pixel differences, but also inspect differences visually. Fonts, color conversion, alpha blending, and platform rendering can produce harmless pixel variation.

### E. Campaign integration testing

Build a small automated scenario runner that can:

- Load a saved game.
- Select an actor.
- Move to coordinates.
- Interact with an object.
- Execute dialogue choices.
- Advance simulation ticks.
- Assert global variables, inventory, HP, and area transitions.

The first campaign scenario should target the opening area of Shadows of Amn.

## 9. Milestones and estimated effort

These are engineering estimates, not predictions based on a measured GemRB code inventory. They assume one experienced developer using AI coding agents, an available original BG2 installation, and a working C++ reference build.

Implementation roadmap

Illustrative elapsed weeks

M0 · Reference harness

W0–2

Pin upstream, establish fixtures and build

M1 · Resource explorer

W2–6

KEY, BIF, TLK, 2DA, IDS

M2 · Area renderer

W6–14

Tiles, sprites, camera, animation

M3 · World simulation

W14–24

Movement, actors, area interactions

M4 · Rules and scripting

W24–42

Combat, effects, BCS, DLG

M5 · GUI and campaign

W42–58

Character creation, campaign progression

M6 · Save and polish

W58–72

Save compatibility, regression, packaging

### Delivery gates

| Milestone | Deliverable                                | Estimated effort |
| --------- | ------------------------------------------ | ---------------- |
| M0        | C++ reference build, fixture extractor, CI | 1–2 weeks        |
| M1        | CLI resource explorer                      | 3–4 weeks        |
| M2        | Visual BG2 area explorer                   | 6–8 weeks        |
| M3        | Walkable interactive world                 | 8–10 weeks       |
| M4        | Core combat, scripting, dialogues          | 14–18 weeks      |
| M5        | BG2 UI and campaign integration            | 12–16 weeks      |
| M6        | Saves, browser compatibility, polish       | 10–14 weeks      |

The schedule totals approximately 14–18 months of focused full-time development for a substantial playable implementation, with a high risk of overruns. Full campaign completion and comprehensive mod compatibility may require considerably longer.

AI agents can accelerate mechanical format-porting and test generation, but complex rules, scripting semantics, and compatibility bugs are likely to dominate the later phases.

## 10. Risk register

| Risk                           | Severity | Mitigation                                      |
| ------------------------------ | -------- | ----------------------------------------------- |
| Complex BG2 script semantics   | High     | Trace-based differential tests                  |
| Effect opcode compatibility    | High     | Port opcode families incrementally              |
| Python GUI migration           | High     | BG2-only JS GUI facade                          |
| Browser memory pressure        | High     | Random-access BIF loading and LRU caches        |
| Browser filesystem differences | Medium   | Multiple import adapters                        |
| Legacy text encoding           | Medium   | Encoding-specific tests                         |
| JavaScript integer behavior    | Medium   | Explicit 32-bit conversions                     |
| Performance                    | Medium   | Profile before optimizing; workers where needed |
| Original game-data licensing   | High     | Never bundle commercial BG2 assets              |
| GemRB GPL obligations          | High     | Preserve attribution and comply with GPL        |

GemRB's repository identifies GPL-2.0 licensing, while individual source files include SPDX notices such as `GPL-2.0-or-later`. The port should retain the applicable notices and be distributed under compatible terms.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub+1



## 11. AI-agent development workflow

For your local LLM coding setup, I would use a specification-driven, test-first workflow, rather than asking an agent to translate entire directories.

Each task should be a small, independently verifiable unit:

```
TASK: Port KEY resource index parser

SOURCE:
  GemRB KEY importer at pinned commit

TARGET:
  packages/core/src/formats/key.js

REQUIREMENTS:
  - JavaScript ES modules
  - JSDoc public interfaces
  - No runtime dependencies
  - No Node/browser-specific imports
  - Validate all binary offsets
  - Preserve original resource IDs
  - Handle malformed input

TESTS:
  - Synthetic fixtures
  - Original BG2 private fixtures
  - Differential reference outputs
  - Truncated and malformed files

DONE WHEN:
  - All tests pass
  - Public API documented
  - No unrelated files changed
  - Compatibility notes updated
```

Use separate roles for source analysis, implementation, and validation. The validation agent should not simply trust tests written by the implementation agent.

I would also maintain three machine-readable progress artifacts:

- `port-manifest.json` — source-to-target mapping, port status, source commit, and dependencies.
- `compatibility.json` — implemented file versions, script actions, triggers, and effect opcodes.
- `milestones.md` — accepted deliverables, blockers, and next tasks.

### Dependency-aware task execution

Parallelize independent parsers only after the shared binary reader API is stable.

Avoid simultaneously porting multiple systems that depend on an unsettled resource-manager interface. That creates integration churn and consumes agent tokens without producing reliable progress.

## 12. First two weeks: exact execution plan

Initial sprint checklist

0 / 9 completed

Pin a specific GemRB commit and create source inventory

Day 1

Build original GemRB and verify BG2 launches

Day 2

Create Node.js workspace, JSDoc conventions, and CI

Day 3

Implement binary reader with malformed-file tests

Days 4–5

Implement KEY parser and differential fixtures

Days 6–7

Implement BIF archive reader and random-access adapter

Days 8–9

Implement resource resolution and override precedence

Days 10–11

Implement TLK reader and CLI inspection output

Days 12–13

Run Node/browser resource compatibility smoke tests

Day 14

&#x20;Copy checklist

## 13. Recommended release strategy

I would avoid treating "complete BG2 compatibility" as the first public release.

Instead, publish three meaningful versions:

## 0.1

GemRB.js Explorer

Opens original BG2 game data in Node.js and browsers. Inspects resources, renders maps, displays sprites, and resolves game text.

This is the first useful standalone product.

## 0.5

GemRB.js Interactive

Walkable areas, NPC interactions, dialogues, inventory, basic combat, and scripted events.

This is the first playable technical preview.

## 1.0

GemRB.js BG2

Original Shadows of Amn campaign playable from start to finish, with stable saving, a functional GUI, and Node/browser parity. Throne of Bhaal can follow as a separately validated compatibility milestone.

## Final architectural recommendations

The most consequential decisions are to keep the core dependency-free, make binary parsing independently testable, avoid a direct translation of C++ ownership patterns, and establish differential testing before porting the rules engine.

The first milestone I would actually fund is GemRB.js Explorer. It validates the hardest early assumptions—original asset loading, browser filesystem access, decoding, and rendering—without requiring the entire AD&D rules engine.

It also gives you a useful JavaScript application even if the complete BG2 engine takes substantially longer than expected.

For implementation references, use the [GemRB source repository](https://github.com/gemrb/gemrb?utm_source=chatgpt.com) and the Infinity Engine file-format documentation linked from its README. Pin an exact commit before generating source mappings or automated translation tasks, because the repository continues to evolve.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://github.com\&sz=32)

GitHub
