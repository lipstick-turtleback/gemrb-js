# Boot plan — make the game actually start

Date: 2026-11-16 · **Owner pivot:** stop polishing the ledger for its own sake and get
the game **bootable** — read all files from a real game folder, render the map/UI, take
mouse input, and start gameplay. This supersedes the old full-port roadmap as the active
priority (the mechanical copy continues, but **ordered by what boot needs**).

## What "bootable" means here

A new host drives the **ported engine** (`@grb/engine`) against a real game install:

1. Pick/mount a game root (folder) → the resource pipeline indexes `chitin.key` + BIFs +
   override/data (`createGameSources`, already ported in `@grb/core`).
2. The engine reads resources through **platform proxies** (the strict
   [platform interface](platform-interface.md)): filesystem, compression, video, input,
   time, ui — and a **no-op audio proxy** for now.
3. Load a saved game (GAM) or start a new one, load the starting area, spawn the party.
4. Render the area floor (ARE→WED→TIS) + actors (BAM) through the video proxy; draw UI.
5. Run the tick loop (time proxy) and route mouse/keyboard (input proxy) into the engine.

## Explicitly skipped for now (owner)

- **Movies** — skipped entirely.
- **Sounds/music** — a no-op proxy seam now; must be implementable later (do not remove
  the seam).
- **Rare / high-level spells and non-essential gameplay** — defer; prioritize the boot
  path and common gameplay.

## The central wiring problem: sync engine, async files

GemRB is synchronous (C++ blocking reads); the ported subsystems keep that shape
(`GameData.loadTable/getItem/...` are sync). Browser/Node file reads are async. The bridge
is a **prefetch + peek cache**: the host `await`s resources into a cache, and the engine's
sync importers `peek` it. Boot pre-fetches the critical path; the host pre-fetches more
before the engine asks. (Same pattern as the sim's `createTableLoader`.)

## Architecture (unchanged law)

```
new host (apps/game)            ← swaps per device; owns DOM/canvas/fs
  └ PlatformServices proxies    ← fs/compression/video/audio(no-op)/input/time/ui
      └ @grb/engine (ported)    ← GameData/Game/Map/Actor… sync, platform-free
          └ @grb/core parsers   ← KEY/BIF/2DA/CRE/ITM/SPL/ARE/WED/TIS/BAM…
```

`packages/engine/src/boot.js` assembles the proxies + resource cache + `GameData`/`Game`
by injection (no platform imports in the engine). The old `apps/web` UI is archived as
reference; the new host is built fresh around the engine, not the sim walk-demo.

## Phases (ordered by boot dependency)

1. **Read files** — resource cache + `GameData` services (tables first, then
   item/spell/creature/store/effect importers building engine objects from parsed data).
2. **Game/Map boot** — load GAM or new game, load the starting area, spawn actors.
3. **Render** — video proxy draws area floor + actors + map; UI overlay seam.
4. **Input** — browser mouse/keyboard → engine game control.
5. **Boot loop** — time-driven tick + present; verify a headless boot reads a real folder.
6. **Sound** — fill the audio proxy (later); movies stay skipped.

Each phase lands with a headless check (reads real demo data when `GRB_TEST_DATA=1`),
then the gate. Progress is recorded in the split ledger + decisions log as before.

## Archive

The previous web UI (`apps/web`), its e2e suite, and the old plan docs are archived under
`_archive_/` as reference examples (owner directive). The engine/core/sim packages and the
platform adapters stay — they are the foundation the new host wires up.
