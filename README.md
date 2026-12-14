# GemRB.js (grb-js)

A pure-JavaScript reimplementation of the [GemRB](https://gemrb.org) Infinity Engine
runtime, capable of loading and playing original Baldur's Gate II data files
(starting with GemRB's own redistributable `demo/` game) without converting them.

[Engine specification](docs/engine/mechanics/index.md) · [Documentation guide](docs/README.md) · [Run the engine](#usage) · [Screenshots](#the-real-game-running)

## The real game, running

Not a mock-up, and not a re-drawn UI: each frame below is grb-js loading an
**unmodified BG2:EE installation** and drawing the game itself — the stock CHU windows,
the game's BAM fonts, the engine's own combat and its own message log, composited
through the video seam. The host only presents the frame; nothing in it is host chrome.

| Combat, loot and a lock pick                                                                                                                                                                                                                                                                                                            | A round, paused                                                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![Combat, loot and a lock pick](docs/media/screenshots/bg2ee-combat-loot.webp)                                                                                                                                                                                                                                                          | ![A paused melee round against an otyugh](docs/media/screenshots/bg2ee-paused-melee.webp)                                                                                                                                                                         |
| Attack rolls, damage and death resolved by the ported rules, a dropped item picked up, a lock opened — narrated line by line in the ported message window ([attack resolution](docs/engine/mechanics/combat/attack-resolution.md) · [message window and action bar](docs/engine/mechanics/interface/message-window-and-action-bar.md)). | The game holds mid-round ([pause](docs/engine/mechanics/runtime/pause.md)): one log carries both sides — the party's attack rolls against the otyugh and the otyugh's against them. The outlines are the Alt-key highlight: doors in magenta, containers in teal. |

| Item description                                                                                                                                                                                                                | Character record                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![The item window for Varscona +2](docs/media/screenshots/bg2ee-item-description.webp)                                                                                                                                          | ![Imoen's Record sheet, THIEF / MAGE](docs/media/screenshots/bg2ee-record-sheet.webp)                                                             |
| The name and description are the game's own `dialog.tlk` strings; the statistics block is read from the item's ITM resource — THAC0 +2, 1d8+2 damage plus 1 cold, speed factor 3, long-sword proficiency, 6 Strength, weight 3. | The CRE's derived values, live: dual-class levels 8 and 7 with their experience thresholds, THAC0 16, lore, reputation and the thief-skill table. |

_Captured from the project owner's own BG2:EE installation. The frames are published
here as documentation of the port; the game files they were rendered from never enter
this repository ([AGENTS.md rule 2](AGENTS.md))._

## Which games — every modern edition, not just the classics

GemRB, the engine this project ports, targets the classic releases. Its documented game
types are `bg1`, `bg2`, `how`, `iwd`, `iwd2` and `pst`. The two Baldur's Gate Enhanced
Editions are marked _experimental_ (`bgee`, `bg2ee`), and there is **no game type at all
for Icewind Dale: Enhanced Edition or Planescape: Torment: Enhanced Edition**
(`GemRB.cfg.sample.in:20–31` in the pinned checkout). `IsPSTEE()` is a name check with no
profile behind it.

grb-js aims to run **all of the modern Enhanced Editions** alongside the classics, from the
data the stores sell today: BG:EE, BG2:EE, IWD:EE and PST:EE. Where GemRB has no profile for
an edition, the port adds one as a recorded extension built on GemRB's own mechanisms
(AGENTS.md rule 11) and verified against real game data. IWD:EE was the first (r2275). PST:EE
boots as the second (`pstee`), with its open gaps tracked in
[`found-issues.md`](docs/engine/found-issues.md). Progress for each game is in [`port-status.md`](docs/engine/port-status.md).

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

For example: if you already own one of these games on PC or Mac, you should be able to play it
on an iPad, in the browser, from the files you already have, instead of buying it a second time
from an app store. The same goes for any other tablet, phone or computer with a modern browser.
That is the aim. Whether a particular device works today depends on what its browser lets a
page read, so check [`port-status.md`](docs/engine/port-status.md) for what is verified.

### Why not just keep the C++ alive? — preservation is a promise to maintain, not to archive

Because the game has to outlive the people who currently understand it. GemRB is a
twenty-year volunteer reimplementation — ~172k lines of C++ in `core` + `plugins`, 47
plugins — and it is the only reason this project is possible at all. But the pool of people
who can read that C++ and hold the Infinity Engine's behavior in their heads together is
small, aging, and shrinking; the pool who can read plain ES modules with JSDoc types is
enormous and renewed every year. Preserving a game for the next generation means handing it
to whoever is around in 2045, not to whoever is around now.

That hand-over is what the C++ cannot do, and the reason is its verification model, not its
syntax. Its tests are opt-in (`USE_TESTS`, default **off**), date from 2023, and cover
pathfinding, strings, the VFS, the format parsers and an audio ring buffer — nothing for
actors, combat, effects, scripting or the GUI; the CI's real end-to-end check is booting the
demo game, which immediately quits. What carried the project instead was the original games
in the hands of players who had them memorized, comparing frame by frame. That worked, and
it is a genuine achievement — but it is _people_, and knowledge that only lives in people
retires with them. A newcomer inheriting that tree has no way to change behavior and know
they did not break a dozen areas: there is no red test to point at, only the memory of
someone who has since moved on.

So the rewrite is not only "old tech → new tech". It is **engine + its law, in a form the
next maintainer can pick up without the current ones**: every ported behavior pinned
headlessly (AGENTS.md rule 8) — 2,321 test files today — every test run capped by a memory
guard, and the things humans forget (cite freshness, refusal logs, loop bounds) checked
mechanically in `npm run check`. A test suite is the part of a maintainer's judgment that
survives them. That, more than performance or tooling, is what "modern" means here.

The same clock is running on the oracle itself. GemRB is a _derived_ reading of the original;
the ground truth is the game's own executables on the hardware and operating systems of 2000, in
front of someone who remembers how it felt — and none of those three survive indefinitely either.
A re-release is no substitute: where classic and EE disagree, EE cannot say what the original
did. So a question the original settles is written down in the same session, as a literal in a
test and a line in a spec, because the chance to ask again is a one-time resource. The tests are
not only how the next maintainer inherits the engine — they are the only part of the oracle that
keeps.

Findings, counts and citations: [GemRB test-suite audit](docs/engine/archive/audits/gemrb-test-suite-audit.md).

See [`AGENTS.md`](AGENTS.md) for the working rules (parity law, verify chain,
rendering and UI, doc map). This README tracks what is actually built.

## A comprehensive Infinity Engine reference

Our second goal is to build the **most comprehensive public specification of the
Infinity Engine** in the same repository as the working engine. The
[Markdown specification](docs/engine/mechanics/index.md) covers the original Baldur’s Gate,
Baldur’s Gate II, Icewind Dale, their expansions and the Enhanced Editions. We want
someone starting from an empty project in any language to be able to read a resource,
reproduce a game mechanic and verify the result independently.

Start with [game profiles](docs/engine/mechanics/runtime/game-profiles.md) to see how editions
differ, [resource archives](docs/engine/mechanics/resources/resource-archives.md) to find the
bytes behind a name, or [attack resolution](docs/engine/mechanics/combat/attack-resolution.md)
to follow a roll through the combat rules. Chapters combine file layouts, algorithms,
worked examples and expected outcomes. JavaScript examples make individual rules runnable.

The reference is a work in progress. We trace GemRB first, cross-check IESDP, NearInfinity
and WeiDU, then compare the results with original game data where available. The
[evidence policy](docs/engine/reference-sources.md) explains how to read those claims.
[Proposed rules](docs/engine/mechanics/proposals.md) identify gaps that need independent
evidence. The [reconstruction plan](docs/engine/plans/specification-plan.md) defines what
each subsystem must document and demonstrate.

## Status

**Porting progress lives in one place: [port-status.md](docs/engine/port-status.md)**
(generated from `port-manifest.json`, the single source of truth — regenerate with
`npm run port:report`). The plan for porting **all** of GemRB — mechanical
completeness ledger, 1:1 translation waves, verification ladder — is the
[full-port roadmap](docs/engine/archive/full-port-roadmap.md).

The engine boots the original BG2 demo, plays the authored opening dungeon
(rescue Imoen, the Waste Golem quest, the keyed Jail Portal), fights, casts, trades,
levels up, travels the world map, and saves/restores a campaign — all from original
bytes. Behavior is ported from the GemRB C++ oracle with `File.cpp:NNNN` cites; the
per-round history lives in [`docs/engine/decisions.md`](docs/engine/decisions.md) and
the per-subsystem laws in [`docs/engine/mechanics/`](docs/engine/mechanics/index.md).

For the player-facing rules and current coverage in gameplay order, see the
[BG2 gameplay mechanics reference](docs/engine/mechanics/index.md). For the systematic
code-vs-oracle audit, see the [parity recheck plan](docs/engine/parity-recheck-plan.md).

### Engine status

Use the [documentation guide](docs/README.md) to find current priorities,
per-file readiness, implementation rules, and historical evidence.
See [port status](docs/engine/port-status.md) for the generated report.

## Stack decisions

- Plain JavaScript ES modules + JSDoc types — **no TypeScript compilation**, no
  transpiling. Biome for lint+format, Prettier for Markdown (`npm run check`); esbuild
  is the only bundler (devDep, web host only — the engine stays bundler-agnostic ESM).
- The engine (`packages/engine`) mirrors GemRB's `core/` and `plugins/` file by file and
  must not import `node:*` or browser APIs — everything platform-specific is injected
  through the `@grb/sdl` proxy and the `@grb/platform-node` / `@grb/platform-web`
  adapters (see [platform-interface](docs/engine/platform-interface.md)).
- The engine is the model; hosts are the view. The engine draws its own GUI (CHU
  windows, BAM fonts, cursor, tooltips) through the video seam; hosts only present it.
- Behavior specs live in [`docs/engine/`](docs/engine), grounded in verified GemRB
  source; the [engine guide](docs/engine/README.md) points at the current plans.
- License: GPL-2.0-or-later (behavioral port of GemRB). Reference checkouts are pinned
  under `_refs_/` (read-only, never shipped): **GemRB** (behavioral oracle),
  **NearInfinity** (file-format structs + opcode classes), **WeiDU** (format parsers +
  script grammars), and the **IESDP** mirror (`_refs_/iesdp-master`). See
  [reference-sources](docs/engine/reference-sources.md) for which source governs which
  subsystem and how disagreements are resolved.

## Layout

```
packages/engine          the GemRB port: src/core + src/plugins mirror GemRB 1:1; test/ holds unit tests + fixtures
packages/sdl             @grb/sdl — the libSDL2 stand-in the ported SDL driver talks to
packages/platform-node   Node adapters (filesystem, compression)
packages/platform-web    browser adapters (File System Access, CompressionStream, SDL video/audio/input feeds)
apps/game                browser host: engine-driven canvas + minimal chrome; harness/ diagnostic pages
apps/cli                 `grb` inspect CLI
scripts                  test/memory guards, repo gates, ledger + status report, build, dev server
tools                    CHU window audit harness (gallery, interaction sweep, live)
docs                     engine docs: specs, mechanics, audits, decision log
port-manifest*.json      the completeness ledger (active / unverified / done), merged by scripts/manifest-io.mjs
```

## Usage

```sh
npm install
npm test                          # failures and a one-line summary
npm run test:verbose              # per-test results, diagnostics, and totals
GRB_TEST_DATA=1 npm test          # + real BG2-demo-disc checks
npm run check                     # biome + prettier + the repo gates
npm run build:web                 # web bundle
npm run inspect -- _refs_/gemrb-master/demo
npm run dev                       # browser host → http://127.0.0.1:8080/ (esbuild watch + serve)
```

### Isolated rendering harnesses

Start `npm run dev` with `GRB_DEV_GAME` pointing to your game folder. Open
`/harness/chu.html?game=/game&pack=GUIREC&window=2` on the dev server to
render a single CHU window without loading a campaign or area. The page lists
its control IDs and accepts JSON keyed by those IDs. For example:

```json
{
  "0x10000002": { "text": "Strength", "font": "NORMAL" },
  "0x1000002f": { "text": "18/50" },
  "45": { "text": "Saving throws\nSpell: 13" }
}
```

Fixtures can set `visible`, `disabled`, or a button's numeric `state`.
Use `bam` with `cycle` and `frame` for a still, `animation` with `cycle`
for a moving BAM, and `item` or `spell` for a resource icon. For selectable
dialogue text, try GUIW10 window 12 with
`{"1":{"text":"Test line","options":["Continue","Leave"]}}`. The separate
`dialog.html` harness follows DLG state links and shows conditions and actions
without executing them. The CHU page also links to the sprite, icon, and sound
harnesses.

The **GUI debug geometry** checkbox is available on the CHU page and in the
game's **Debug → World → Overlays** panel. Use `?debugGeometry=1` to enable
it for a page load or `?debugGeometry=0` to turn it off.

`npm run dev` bundles on every change (esbuild watch), serves `apps/game` only — the
repo, `_blobs_` and `_refs_` stay out of reach — and reloads via esbuild's `/esbuild` SSE
endpoint. Game data never crosses HTTP: the page reads your picked folder through the
File System Access API. Open it in Chrome/Edge, click **Open game folder…**, and select
an extracted game root (e.g. `_blobs_/bg2-demo/game`). To point it at a real
(purchased) BG2 installation, pass its directory — never commit game data.

Use **Save game** to open the game's slot list. Choose the empty row to name
a new save, or choose an existing row to overwrite or delete it. **Load game**
also lists **Auto-Save** after a script or party travel creates it. The browser
keeps the slots for each installation in the current site's storage,
including when you switch to a browser copy of the same game.

Press **Q** during play to quicksave with the default keymap. A mounted
`keymap.ini` can remap the shortcut. To retain older quicksaves, add
`multipleQuickSaves=1` to the browser URL. Older entries appear in **Load game**.

BG2 opens the campaign menu. Choose **Single Player → Load Game** to restore
a save. Use `chargen=0` to boot the provisional party for diagnostics.

To start a native BG2 save directly, append `?save=save/<slot-directory>` to
the browser URL before opening the game folder. With the dev server's game
mount, use `?game=/game&save=save/<slot-directory>`. The slot path is relative
to the mounted root and contains `baldur.gam` and `baldur.sav`, plus
`worldmap.wmp` for classic BG2.

## Test data locations

- `_refs_/gemrb-master/demo` — GemRB's redistributable demo game (GPL fixtures are
  copied from here into `packages/engine/test/fixtures/gemrb-demo/`).
- `_blobs_/bg2-demo/game` — canonical BG2 demo data root (chitin.key, dialog.tlk,
  `data/*.bif`, `override/`). Build it from the original ISO with
  [`scripts/extract-bg2-demo.sh`](scripts/extract-bg2-demo.sh). Keep game data out of Git.
  Its tests are not part of `npm test`: they skip unless `GRB_TEST_DATA=1`, and
  `npm run test:demo` runs just them (it refuses when the folder is absent).
- `_blobs_/Baldur's Gate II Enhanced Edition` — local BG2:EE data for the
  real-data checks in `npm test`.
- `_blobs_/Icewind Dale Enhanced Edition` — local Icewind Dale: Enhanced Edition
  data for read-only resource checks. Use the
  [IWD:EE test-data notes](docs/engine/verification/test-zones.md#icewind-dale-enhanced-edition)
  for the verified scope and game type.
- `_blobs_/Baldur's Gate Enhanced Edition` — local Baldur's Gate: Enhanced Edition
  data (boots as `bgee`; Siege of Dragonspear stays zipped in `dlc/`). See the
  [BG:EE test-data notes](docs/engine/verification/test-zones.md#baldurs-gate-enhanced-edition).

Commercial game data is **local only and gitignored**. The redistributable
GemRB fixtures and engine-source backup are described in this README.

## Upstream GemRB — our oracle, and our thanks

This project is a behavioral port of [GemRB](https://gemrb.org), the free
(open-source, GPL-2.0-or-later) Infinity Engine runtime. Every mechanic in these
packages was first read out of GemRB's C++ and re-expressed in JavaScript; when we hit
a question about how the engine _actually_ behaves, GemRB's source is the answer.

To keep that oracle durable, the exact upstream checkout we port from is committed at
[`_refs_/gemrb-master.zip`](_refs_/gemrb-master.zip) — GitHub archive of `gemrb/gemrb`
at commit `cf82209b9b668ffb3ff888dc64080214044cc304` (master, 2026-11-05). Extract it to
`_refs_/gemrb-master/` (the path all `File.cpp:NNNN` citations resolve against); the
extracted tree stays untracked, the zip is the source of truth. GemRB's own
GPL-2.0-or-later license (in `COPYING` inside the archive) also covers any vendored
GemRB asset — e.g. `gemrb/unhardcoded/` engine configuration tables, which are part of
GemRB's own distribution, not of the game install; those may be vendored into
`packages/engine/src/data/` with a provenance note in
[`docs/engine/decisions.md`](docs/engine/decisions.md).

We owe this project's existence to the GemRB team and contributors — a couple of
decades of patient reverse engineering of the Infinity Engine, documented in the open,
plus the IESDP community behind [the file-format documentation](https://gemrb.org/iesdp/)
this port leans on every day (mirrored at `_refs_/iesdp-master`). Thank you — this
port exists because you made the originals free.

GemRB is actively maintained (v0.9.5 shipped on 2026-03-23), and it remains the behaviour
authority here. Supporting the Enhanced Editions it has no profile for (IWD:EE, PST:EE) is
the one place this port goes beyond it, by stated design. See
[Which games](#which-games--every-modern-edition-not-just-the-classics).
