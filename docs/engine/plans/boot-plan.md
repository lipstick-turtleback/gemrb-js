# Boot plan — make the game actually start

Date: 2026-11-16 · **Owner pivot:** stop polishing the ledger for its own sake and get
the game **bootable** — read all files from a real game folder, render the map/UI, take
mouse input, and start gameplay. This supersedes the old full-port roadmap as the active
priority (the mechanical copy continues, but **ordered by what boot needs**).

> **Correction, 2026-11-17, superseded r2281.** At the time of writing the active host
> started a debug sandbox, not the authored campaign. Since r2281 the default entry is
> the engine's own start flow: `apps/game/chargen-screen.js:53–69` runs the armed `Start`
> (`Interface.cpp:408`) whenever no dev URL parameter is present, and
> `apps/game/boot-entry.js:21` sets `pregame` only when there is no `?save=`, `?debug=1`,
> `?hero=random` or `?chargen=0`. The dev parameters still arm the `DevStart` chain in
> its place (`apps/game/main.js:1022–1036`). The authoritative implementation checklist
> for the original opening and the separate debug-party mode is
> [authored-start-plan.md](authored-start-plan.md). The historical round-936
> summary below describes the sandbox entry and does not establish current campaign
> playability.

## What "bootable" means here

A new host drives the **ported engine** (`@grb/engine`) against a real game install:

1. Pick/mount a game root (folder) → the resource pipeline indexes `chitin.key` + BIFs +
   override/data (`createGameSources`, already ported at
   `packages/engine/src/core/Resources/game-sources.js:296`).
2. The engine reads resources through **platform proxies** (the strict
   [platform interface](../platform-interface.md)): filesystem, compression, video, input,
   time, ui — and audio, which was a **no-op seam** when this list was written and is a real
   device now (§"Explicitly skipped" records when that changed).
3. Load a saved game (GAM) or start a new one, load the starting area, spawn the party.
4. Render the area floor (ARE→WED→TIS) + actors (BAM) through the video proxy; draw UI.
5. Run the tick loop (time proxy) and route mouse/keyboard (input proxy) into the engine.

## Explicitly skipped for now (owner)

> **Status, 2026-12-14 — the first two bullets have shipped.** Movies play: the host builds
> `makeMoviePlayer` from `createWebMovieFactory` (`apps/game/main.js:246`, wired at
> `:553–558`) over the engine's `BIKPlayer`/`MVEPlayer` plugins. Sound and music play through
> the ported `SDLAudio` plugin (`packages/engine/src/plugins/SDLAudio`) and the web device
> (`createSDLAudio`, `apps/game/main.js:236`, `:558`), with the music loop pausing at
> `:907–908`. [Decisions](../decisions.md) already records the same correction for
> [authored-start-plan](authored-start-plan.md), which carried the identical stale sentence.
> The directive below stays as the reason the seams were kept — the audio seam is still the
> only device-agnostic path — not as the current state. The third bullet is still the rule.

- **Movies** — _was_ skipped entirely (superseded above).
- **Sounds/music** — _was_ a no-op proxy seam; it is now `SDLAudio` + the web device (the
  seam stays, and a device can still be a no-op: `NullSound`).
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
  └ PlatformServices proxies    ← fs/compression/video/audio/input/time/ui
      └ @grb/engine (ported)    ← GameData/Game/Map/Actor… sync, platform-free
          └ @grb/engine parsers ← KEY/BIF/2DA/CRE/ITM/SPL/ARE/WED/TIS/BAM…
```

`packages/engine/src/boot.js` assembles the proxies + resource cache + `GameData`/`Game`
by injection (no platform imports in the engine). The old web host (`apps/web`) and its e2e
suite were deleted in 2026-12-12 (`decisions.md`); the live host is `apps/game`, built
around the engine, not the sim walk-demo.

## Phases (ordered by boot dependency)

1. **Read files** — resource cache + `GameData` services (tables first, then
   item/spell/creature/store/effect importers building engine objects from parsed data).
2. **Game/Map boot** — load GAM or new game, load the starting area, spawn actors.
3. **Render** — video proxy draws area floor + actors + map; UI overlay seam.
4. **Input** — browser mouse/keyboard → engine game control.
5. **Boot loop** — time-driven tick + present; verify a headless boot reads a real folder.
6. **Sound** — landed after the phase list was written: `SDLAudio` over the web device,
   and movies are wired too (`createWebMovieFactory`); the no-op seam survives as
   `NullSound` for a device without audio.

Each phase lands with a headless check (reads real demo data when `GRB_TEST_DATA=1`),
then the gate. Progress is recorded in the split ledger + decisions log as before.

## Status at round 936 (history) — playable dungeon sandbox + zone loader + mechanical-port verification sweep: combat, AI, dialog, party, spells, equipping, items, scrolls, loot, animation, depth sort, projectile art, fog of war, area animations

The game **boots, plays, and fights** from a real folder in the browser (`apps/game`, served
by `scripts/server.mjs` at `/`, `?game=/game` auto-loads the mounted demo). Working
end-to-end, each verified in headless Chromium (a scratch probe that lived in
`scripts/`, since removed — rule 16 keeps throwaway probes in `grb-tmp/`, so it is
not part of the tree) + pinned
headlessly where it is engine behavior (`boot.test.js`, `boot-combat.test.js`):

- **Read files** — `bootEngine` indexes `chitin.key` (31k resources), prefetch+peek cache
  (tables/IDS/PRO/CRE/ITM/ARE), `GameData` sync services; ITM/CRE/ARE importers build engine
  objects; TLK string cache for feedback.
- **Game/Map boot** — starting area from `startare.2da` (**AR0602**, not hardcoded), actors
  placed, searchmap wired for pathfinding; gametime.2da clock; GlobalTimer tick order.
- **Render** — GemRB-style **viewport** (camera origin + zoom, culled to the visible region,
  per-frame clear + sprite-bitmap cleanup); area floor + **31/31 BAM sprites** via the
  avatar-law stance→cycle path (stance-aware: death/corpse poses re-decode); doors/
  containers/info-point outlines; HP bars over selected/hit actors.
- **Party** — `createPartyMember` spawns a fighter/mage/cleric at the start position,
  `game.joinParty` rosters them; fighter starts with SW1H01; multi-select (click /
  shift-click / box-drag) + group movement (ring spread).
- **Combat** — click a hostile → the selected PCs attack via the faithful command path
  (`NIDSpecial3` = the gemact Attack override, GameControl.cpp:1803): action queue →
  AttackCore (walk into range) → PerformAttack (APR/initiative/THAC0 vs AC under
  ReverseToHit) → attack projectile → fx_damage → death (Die → CheckOnDeath → STATE_DEAD).
  Combat log panel (roll logs via the TLK-backed feedback seams).
- **Authored AI** — CRE/ARE BCS scripts load and run: creatures see the party, equip
  their CRE weapons (items + combat stats imported: AC/THAC0/APR/saves/resists/profs),
  and attack uncommanded; the AR0602 area script executes the opening dungeon beats.
  Script-less creatures fell back to the interim retaliate-AI, since retired (no such
  symbol remains in `packages/engine/src`).
- **Actor animation** — stance BAM cycles play over time (walk loops, attack/death
  once-plays hold last frame); the frame rate is the animation's own `animfps.2da` row,
  `ANI_DEFAULT_FRAMERATE` when the table or row is missing (`Interface.cpp:4244–4257`,
  `Animation.h:19`), with faithful cycle/once rules.
- **Depth-sorted painter pass** — actors + projectiles merged by feet Pos.y
  (back-to-front occlusion); projectiles render their real BAM art (SPMAGMIS etc.).
- **Fog of war** — explored/visible masks (Map.updateFog) render via FogRenderer:
  unexplored black, shrouded half-black, visible clear; the dungeon reveals on explore.
- **Area animations** — AR0602 scenery (water bubbles, torch flames, portal) loads
  height-ordered and renders its BAM cycles in the painter pass.
- **Loot loop** — dying creatures drop droppable gear + gold into ground piles
  (sanitizeItem/GetPile/DropItemAtLocation wired); host pile markers + click-to-loot.
- **Zone loader** — toolbar dropdown lists every game area (358 demo); selecting one
  reloads into it (?area=); picked folders persist via IndexedDB.
- **Item use** — potions drink and scrolls cast (resistance + cast-spell via
  ForceSpellRES); UseItem → projectile → effects → ChargeItem breaks the spent item;
  host item bar with scroll target mode; the string/resref action-parameter union
  and the vendored gemact fallback (ForceSpellRES) ported.
- **Equipping** — armor protects (leather AC 8 via the op-0 natural-cap branch), weapon
  equipping effects apply; AddSlotItem→EquipItem→AddSlotEffects wired, Actor::SetMap
  first-area init ported; unequip removes slot effects.
- **Spellcasting** — the Spell action chain casts through projectiles: Magic Missile
  (hostile, damage + memorization depletion) and Bless (party area buff) verified;
  spellbook + rule-derived slots (MXSPLWIZ/MXSPLPRS); host spell bar + click-to-cast.
  Touch spells (Cure Light Wounds) work too — the r924 "pathfinder edge" was a
  PersonalDistance overload bug (one circle vs both), fixed in r925.
- **Rule-derived party** — createPartyMember builds PCs from the charbase.cre template +
  the ported chargen laws (InitActorTables class system, LUCommon saves/THAC0/lore/HP,
  CharGenEnd gold/APR/XP, class abilities, starting kit); TLK creature names resolve.
- **Dialog** — click a friendly/neutral creature or party member → TryToTalk
  (NIDSpecial1) → the ported DialogHandler runs the DLG tree; a DOM panel shows lines
  and trigger-filtered options; choices execute transition actions + journal entries;
  continue/end windows close the talk. BG2 parity: time flows during dialog
  (ForceDialogPause=0). PARTY1 protagonist dialog is story-gated (globals).
- **Doors** — really open/close: tile-art repaint (`isOpen !== art.closed`) + searchmap
  collision (`DOOR_IMPASSABLE`), so closed doors block and open doors let you walk through.
- **Containers** — minimal loot panel: view items, take into a party member's inventory.
- **Test harnesses** — standalone diagnostic pages under `apps/game/harness/`:
  `charbuilder`, `chu`, `combat`, `dialog`, `icons`, `inventory`, `shader`, `sound`,
  `sprites` (Preact for the game-data ones, plain canvas for `chu` and `shader`) for
  mechanics/asset checks.

## UI strategy (owner decision, round 919)

> **Status, 2026-12-14 — history.** The "later" half below has happened, so this section
> records why the interim harness stayed small, not what the UI is. The law today is
> `decisions.md` § "The engine draws its own GUI": world raster, CHU windows, BAM fonts, the
> cursor and tooltips come from the ported `WindowManager`
> (`packages/engine/src/core/GUI/WindowManager.js`) and the authored CHU pack
> (`packages/engine/src/plugins/CHUImporter/CHUImporter.js`) through the video seam
> ([platform interface](../platform-interface.md) ·
> [SDL compatibility](../mechanics/runtime/sdl-compatibility.md)). The host boots that GUI
> in `apps/game/gui-window.js:173` (`prepareHudWindowManager`, which attaches `GameControl`
> as a `gameWin` subview) and `:385` (`openHudCanvas`); dialogue
> (`apps/game/main.js:930`) and container loot (`:1276–1278`, `:1288`) are engine-drawn windows, not DOM
> panels. What survives of the round-919 DOM UI is host chrome that only projects engine
> state (toolbar, status line, debug log) plus the harness pages listed above, which are
> test tools.

**For now: a super-minimal HTML/CSS/Preact temp UI** — just enough to test game
mechanics/logic (loot panel, status line, selection). It is a _test harness_, not the final
look; keep it as small and easy as possible. **Later: port the real game UI** — its logic,
look (CHU/BAM windows, controls, BAM fonts) and GUI scripts. The assets (`GUIINV`/`GUIMG`/…)
and much of the GUI logic (`WindowManager`, `CHUImporter`, controls, fonts) are already
present/ported, so that is a dedicated future milestone, not a blocker now. This relaxes the
old "chrome → DOM" law: DOM is the _interim_ harness; the faithful end-state is the real GUI.

## Since round 936 (summary; numbers live in port-status.md)

- **Saved campaigns boot**: native classic and EE slots load (GAM roster, SAV
  areas/stores/WMP, save-local TOH/TOT, EE header, startup camera) from the URL or
  the authored **Load** menu (GUILOAD over `SaveGameIterator`).
- **Real GUI started**: authored CHU windows render and take input through the engine
  GUI (Button/Label/TextArea/ScrollBar/Window, focus, hotkeys, wheel). Records
  Information, Biography viewing and editing, and the Load and Save menus are wired.
- **Input parity**: mouse scroll speed derived as `Interface::Main` does; wheel deltas
  scaled per `View::MouseWheelScroll`.
- **BG2EE boot**: clab tables load lazily, as in GemRB; BG2EE's empty
  `gemtrig.ids` shadows the shared overrides. The remaining AR0701 log lines
  are data gaps that GemRB also reports.

## Coverage quality

Read the numbers in [port-status.md](../port-status.md) — this section carries
none, because a copy of a generated number is the one number nobody regenerates
(rule 7). The judgement that has not changed since round 976: structural coverage
is high and every partial file is assessed, while proof is the weak spot. Every
mechanical port carries a verification tier — `unchecked`, `reviewed` or
`verified` — and [port-status.md](../port-status.md) prints how many sit in each,
so this page does not restate the tally; "verified" there means _pinned by a
headless unit test_ — not observed in a running game — and the GUI seam files
still have no assessed port percentage. "Has a body" is not "works": prefer
verification and live use over new transcription.

## Next moves (ordered; the ids were the ledger's `pending` queue at the time)

> **Note, 2026-12-14.** None of the five ids below is in the live ledger: today's
> [found-issues.md](../found-issues.md) carries row ids such as `AUTODET-1` and `DOOR-2`,
> and no row carries a `pending` status any more. Read the list as the order this page
> set for the boot work, not as the current queue — the ledger is the queue.

1. **`verify-unchecked-live` (P1)**: review and test the unchecked ports that BG2
   actually runs. StatTriggerLinks, the Actor CLAB path, GetSpellDistance's cache
   release, GameData's resource-access laws, DataStream's write/endian laws,
   VFS's constants/host-path seams, TlkOverride's lifecycle/accessor laws, and
   FXOpcodes' explicit unknown handler are now pinned (r1263–r1285); continue
   with native mmap and the remaining GSUtils seams.
   Leave IWDOpcodes for last.
2. **`save-writing` (P1)**: audit the remaining edition-specific save state
   (ARE projectile traps landed in round 991).
3. **`authored-bg2-gui` (P1)**: GUIOPT (scroll speed and other options), then
   Records actions. Assess the GUI seam files.
4. **`interface-hub-slices` (P1)**: the BG2-relevant pieces of `Interface.cpp`, the
   largest remaining file (rumours, tokens, item-type checks, WriteGame).
5. **`gsutils-gamescript-h` (P1)**: GSUtils.cpp/GameScript.h residue, ported by
   what BG2 scripts use.
6. **Render fidelity** (carried over): faithful frame timing, PRO orientation
   cycles, area-animation flags, VVC layers, fog borders, wall occlusion (see
   [draw order](../mechanics/presentation/draw-order.md), once named `rendering-order.md`).
7. **Make target modes visible**: `GameControl` is View-derived here, so the
   `Interface.cpp:878–882` attach happens (`gui-window.js` adds it as a gameWin
   subview) and pointer hover, press and drag already reach the WindowManager
   chain (window-level mousemove tap + the preview overlays' captured press/move
   dispatch; `DrawCursor` draws the mode cursor, `mechanics/characters/thieving.md`). The World
   Map travel pane (`GUIWMAP:0`) now rides the engine chain: the map page's
   control 1 opens it (`GUIMA.py:69–70, 176–182`) and travel runs
   `GUIMACommon.MoveToNewArea` through the boot `createMovement` port of
   `GemRB.CreateMovement` (`GUIScript.cpp:2773–2789` — the binding, not
   `Map.cpp`; the Thieving button already rides `setupControls`' action row —
   `ActionsWindow.py:1245–1250, 1260–1320`).

## Archive

The previous web UI (`apps/web`), its e2e suite, the legacy `@grb/sim` and the old plan docs
were deleted on 2026-12-12 (owner directive; `decisions.md` records the deletion commit).
There is no `_archive_/` to read: the surviving packages are `@grb/engine`, `@grb/sdl`,
`@grb/platform-web` and `@grb/platform-node`, plus `@grb/cli` and the `apps/game` host — they
are the foundation the host wires up.
