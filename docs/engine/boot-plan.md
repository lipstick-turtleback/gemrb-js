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

## Current status (round 919) — playable dungeon sandbox

The game **boots and plays** from a real folder in the browser (`apps/game`, served by
`scripts/server.mjs` at `/`, `?game=/game` auto-loads the mounted demo). Working end-to-end,
each verified in headless Chromium + pinned headlessly where it is engine behavior:

- **Read files** — `bootEngine` indexes `chitin.key` (31k resources), prefetch+peek cache,
  `GameData` sync services; ITM/CRE/ARE importers build engine objects.
- **Game/Map boot** — starting area from `startare.2da` (**AR0602**, not hardcoded), actors
  placed, searchmap wired for pathfinding.
- **Render** — GemRB-style **viewport** (camera origin + zoom, culled to the visible region,
  per-frame clear + sprite-bitmap cleanup); area floor + **31/31 BAM sprites** via the
  avatar-law stance→cycle path; doors/containers/info-point outlines.
- **Party** — `createPartyMember` spawns a fighter/mage/cleric at the start position;
  multi-select (click / shift-click / box-drag) + group movement (ring spread).
- **Doors** — really open/close: tile-art repaint (`isOpen !== art.closed`) + searchmap
  collision (`DOOR_IMPASSABLE`), so closed doors block and open doors let you walk through.
- **Containers** — minimal loot panel: view items, take into a party member's inventory.

## UI strategy (owner decision, round 919)

**For now: a super-minimal HTML/CSS/Preact temp UI** — just enough to test game
mechanics/logic (loot panel, status line, selection). It is a _test harness_, not the final
look; keep it as small and easy as possible. **Later: port the real game UI** — its logic,
look (CHU/BAM windows, controls, BAM fonts) and GUI scripts. The assets (`GUIINV`/`GUIMG`/…)
and much of the GUI logic (`WindowManager`, `CHUImporter`, controls, fonts) are already
present/ported, so that is a dedicated future milestone, not a blocker now. This relaxes the
old "chrome → DOM" law: DOM is the _interim_ harness; the faithful end-state is the real GUI.

## Next moves (ordered)

1. **Combat / interaction loop** — attack targets, the hit chain (already ported) wired to
   input; creature AI/scripts running; damage/death feedback.
2. **Full party** — char-gen or GAM load: rules-derived PCs, starting inventory/spells, TLK
   names (replace the hand-set demo party).
3. **Real GUI milestone** — CHU/BAM window render pipeline (see UI strategy above).
4. **Render fidelity** — depth-sorted entity pass, area animations, fog of war, wall occlusion
   (the `rendering-order.md` stack).
5. **Remaining importers** — Spell/Store/Effect engine objects + item ability/equipping
   effects; then the **audio proxy** (movies stay skipped).

## Archive

The previous web UI (`apps/web`), its e2e suite, and the old plan docs are archived under
`_archive_/` as reference examples (owner directive). The engine/core/sim packages and the
platform adapters stay — they are the foundation the new host wires up.
