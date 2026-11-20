# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) and
[rounds 894–937 and early core absorption](archive/decisions-rounds-894-937-and-core-absorption.md), [early boot](archive/decisions-early-boot.md) and
[2026-11-17 to 2026-11-18](archive/decisions-2026-11-17-to-18.md) and
[2026-11-19](archive/decisions-2026-11-19.md) preserve the earlier
entries, dates and headings. Append new decisions at the end of this file.
Record the reason and authority for each decision. Put behavioral detail in
[engine specs](specs/) and use [port status](port-status.md) for progress.
When this log grows past ~500–700 lines, archive the older entries verbatim
into `archive/` (owner directive, round 864) — never edit past entries.

## Decisions carried forward

- **Preserve original data and follow GemRB behavior.** The project loads
  original game resources and ports GemRB's engine structure and behavior.
  Cite GemRB for runtime rules and use Near Infinity, WeiDU and IESDP to
  cross-check file layouts. Record disagreements, such as GemRB's signed CRE
  saves and resistances. [Reference sources](reference-sources.md)
- **Keep the direct core portable.** Use plain JavaScript ES modules and
  injected platform services. The direct `@grb/engine` port proceeds in
  dependency waves. The playable sim stays available during the transition
  to the direct engine. [Port roadmap](full-port-roadmap.md) ·
  [Platform interface](platform-interface.md)
- **Keep world raster and UI separate.** Canvas draws original bitmap art
  and world pixels. DOM windows and text, including world-space overhead
  text, project engine state. Existing web DOM IDs are an integration
  contract. [Rendering order](specs/rendering-order.md)
- **Keep game data local.** GPL-2.0-or-later applies to the port. The committed
  GemRB oracle backup and vendored GemRB engine tables are the sanctioned
  free-software exceptions under the repo's data rule. Vendored tables are
  a fallback below original resources and overrides.
  [Upstream GemRB and licenses](../../README.md#upstream-gemrb--our-oracle-and-our-thanks)
- **Verify each behavior headlessly.** Run unit tests with and without the
  BG2 demo data, Biome and the web build before committing. The owner
  deferred Playwright until full code parity so the settled host can be
  tested against the direct runtime. [Repository rules](../../AGENTS.md)

## 2026-11-20 — Draw-move milestone 3: actors draw through CharAnimations and Actor::Draw

The engine now loads and draws actor animations itself. The host's interim actor seam,
`apps/game/sprites.js` (its stand-in for CharAnimations: avatar rows, stance→cycle
heuristics, MPALETTE colouring and frame clocks) and that file's three test files are
deleted. `listAreaRefs` moved to `apps/game/area-list.js`.

- **`CharAnimations.getAnimation`, the loading half** (CharAnimations.cpp:900–1150):
  - per part, `GetAnimResRef` / `GetEquipmentResRef` → `GetFactoryResource` → `GetCycle`;
  - the first load of each palette type copies frame 0's palette and calls `SetupColors`;
  - Once and reversed sequencing per stance, and mirroring of orientations above 8 for the
    mirrored types;
  - the `Anims[stance][orientation]` cache, including the paired storage of
    half-resolution types.
- **`SetupColors` and `DropAnims` ported** (:496–583, :645–648). `SetupColors` covers PST
  colour slots, named palettes (`MBER_BL` etc. through `GameData.getPalette`), the paperdoll
  gradients through `GetPalette16`, and the RGB colour mods.
- **Boot wiring:**
  - CharAnimations gets services: the BAM factory, `GetPalette16` over `MPALETTE` (loaded
    once, `Interface::LoadPalette<16>`), named palettes, the clock and a log.
  - BAM animations run on the engine's injected clock (`AnimationFactory` → `Animation`), as
    upstream reads `GetMilliseconds()`, instead of `Date.now()`.
- **`Actor.draw` is a full port of `Actor::Draw`** (Actor.cpp:8670–8850):
  - under-VVCs, with upstream's dither→BLUE stencil rule for videocells;
  - circle or target reticle;
  - mirror images and blur copies, using the OrientdX/dY and MirrorImageLocation/ZOrder
    tables;
  - shadow, infravision tint, the actor, over-VVCs.

  `Selectable.drawCircle` is ported (Selectable.cpp:32–59) with the ellipse fallback. The
  ground-circle BAMs aren't loaded; the hover blend is a fixed midpoint because
  GlobalColorCycle isn't ported.

- **Bugs fixed:**
  - `Actor.updateDrawingRegion` spread a `Region` (`{...frame.Frame}`), whose x/y/w/h are
    prototype getters, so every drawing region was NaN.
  - The mirror-image passability test now uses the real PathMapFlags values.
- **Host:**
  - Hover sets the engine's `Selectable.Over`, as GemRB's mouse-over does.
  - "Highlight creatures" sets `Over` on every living creature, replacing the host's sprite
    outlines, which GemRB doesn't have.
  - Labels take their head height from `actor.drawingRegion()`.
- **Headless timing is now faithful.** The attack's swing frame and the death hand-off wait on
  the real animations, which advance in `UpdateDrawingState` (called by `DrawMap` every
  frame). The real-disc combat tests now run that per-frame pass (`drawFrame`) as the render
  loop does.

The only interim drawing seam left is terrain (`services.drawTerrain`, milestone 4).

Verified in the browser: AR0601 (party recoloured, with circles, 54 fps) and AR0606
(creatures, the fight: attacks land, HP drops, 59 fps). Pinned by
`charanimations-load.test.js` (loading, caching, Once/reverse, pair storage, missing BAM,
palette copy + paperdoll recolour, DropAnims, DrawCircle), the `boot.test.js` engine
animation check, and the real-disc combat tests.

## 2026-11-20 — Draw-move milestone 4: terrain from the WED/TIS TileMap

The engine now builds and draws the area floor. The host's `composeAreaView` floor bake,
its water-animation recompositor, its door tile-art canvases and the `drawTerrain` seam are
gone. `composeAreaView({ floor: false })` still supplies the host's hit-test records and the
searchmap (with the night lightmap).

- **TISImporter:**
  - `Tis.getTileSprite` ports `GetTile(int)` (:81–85): a 64×64 Paletted8Bit sprite over the
    tile's own palette, with HasColorKey only when the AR1700 green key is found
    (`GetTilePaletted`, :144–200), the PVRZ region on EE (`GetTilePVR`), and one shared blank
    tile past the data.
  - `Tis.getTile` ports `GetTile(indexes, secondary)` (:54–79): a `Tile` of animations that
    pause with the game.
- **WEDImporter:**
  - `getTileMap`/`addOverlay` port `GetTileMap`/`AddOverlay` (:76–190). Each cell becomes a
    Tile with its overlay mask and animation speed. Used overlays load their day and rain
    versions; unused ones stay null. Extended night prefers the `N` tileset and rain the `R`
    one.
  - Deviation: upstream passes `&secondary` (one word) as an index array. Every frame of the
    alternate animation repeats that one tile here, rather than reading past it.
- **`TileMap.drawOverlays`** ports `DrawOverlays` (:143–146), which had been an empty host seam.
- **`Door.toggleTiles`** ports `ToggleTiles` (Door.cpp:103–124): the door's overlay tiles take
  the open or closed slot (`closedIndex` from the WED door entry), the open/close sound plays
  through boot's sound path, and the open flag is stored.
- **Boot:** sync WED/TIS loaders, with PVRZ pages inflated through `compression.inflateSync`.
  `loadAreaTerrain` runs in the area load as `AREImporter::GetMap`/`ChangeMap` do: the `N`
  WED at night for extended-night areas, the TileMap, door tile indices
  (`GetDoorIndices`), `updateDoors`, and the walls. The host no longer installs walls.
- **Bug fixed:** `Video.createSprite` (Video.h:150) was missing as a method, so
  `Light::CreateLight` (VVCs with a light) would throw.
- **Host:**
  - The map size comes from the TileMap (`XCellCount × 64`).
  - "Highlight objects" now starts unticked. It is GemRB's Alt key, and the game's own
    colors.2da makes ALTDOOR magenta, so leaving it on by default filled every door with
    magenta.

Verified in the browser: AR0601 and AR0602 floors match the old bake. A door toggled in the
engine changes the rendered terrain and closing it restores the same pixels.
`drawMap` takes 0.7 ms median for a 1024×724 view on AR0602; the first frame takes 34 ms to
build the tile textures. Water is ported (`TileOverlay.drawOverlay`) but untested in the
browser: the demo areas checked have no water overlays. Pinned by `terrain-tilemap.test.js`
(TIS sprites + key, Tile alternates, GetTileMap masks/null slots/rain, missing base tileset,
night N tileset, DrawOverlays), the door ToggleTiles test and the `createSprite` test.

## 2026-11-20 — Draw-move milestone 5: input through GameControl

The last milestone of the draw-move plan (2026-11-19). The host's click, hover, box-select,
pan, zoom and arrow-key code is gone; it now turns DOM events into GemRB's
`MouseEvent`/`KeyboardEvent` in canvas pixels and calls the ported `GameControl`.

- **GameControl input ported:**
  - `OnMouseOver` (:1298–1347) and the full `UpdateCursor` (:1349–1490): doors before
    regions, containers over regions, the actor's EA picks attack/talk/normal, and the
    target-mode overrides with the GRAY bit.
  - `OnMouseDown`/`OnMouseDrag`/`OnMouseUp` (:1523–1565, 2164–2350), `OnGlobalMouseMove`
    (:1667–1714) and `OnMouseWheelScroll`/`ScaleViewport` (:2454–2489).
  - `OnKeyPress`/`OnKeyRelease` (:704–809, 1153–1189) and `DispatchEvent` (:687–701).
  - `WillDraw` (:406–463): cursor, AlwaysCenter, key/edge scrolling, the selection-rect
    highlight.
  - `ConvertPointFromScreen` (:2916–2927), `GetMainSelectedActor`, `GetTalkInitiator`, and
    `TryToCast(Actor*, const Actor*)` (:1909–1976).
  - `TileMap::GetDoor(Point)`/`GetContainer(Point, type)` (TileMap.cpp:75–81, 175–197).
- **Bugs fixed in the earlier mechanical port:**
  - `PerformSelectedAction`, `UpdateCursor` and `TooltipText` called `Map.getActor(point)`,
    which is the name/index overload; they now use `getActorAt`.
  - `GetFormationPoint` used float points, so a group move generated
    `MoveToPoint([2061.23.1655.7])`. It now uses the truncating `RotatePoint` and integer
    `*= 0.75`, as upstream.
  - `SetScalePercent` called an injected seam instead of `ScaleViewport`.
- **One GameControl in boot:**
  - The wrapper's own dialogue flags and viewport are gone. `DialogueFlags` and the viewport
    `Region` live on the ported control, and `MoveViewportTo` clamps as upstream (64 px
    sideways, 50 px plus the message window below).
  - The extra `containerControl` instance is gone.
  - Boot gains `Interface::EventFlag` and the `HandleEvents` target-mode slice
    (Interface.cpp:792–802), run at the start of the game loop. `EF_RESETTARGET` must be
    deferred: `HandleDoor` raises it before it checks the attack target mode.
- **Host seams kept:**
  - The keymap.ini GUI hotkeys open the interim DOM windows.
  - The Preact action bar's spell and item target clicks target `GetLastActor()`, because
    the GUIScript `SetupCasting` caller is not ported.
  - TAB toggles the overhead names (owner preference).
  - CSS cursors stand in for the BAM cursor sprites.
  - Edge scrolling is ported but off: a browser window edge is not a screen edge, and a
    pointer leaving over the DOM dock would scroll forever.
- **Behaviour changes for players:**
  - Middle drag now pans; right drag no longer does.
  - Right click plays the hovered actor's selection sound, cancels a target mode, or walks.
  - The wheel zooms in GemRB's 5% steps (25–160%).
  - A group walks in formation.
  - Clicking the map closes an open container (`CloseCurrentContainer`).

Verified in the browser on AR0601:

- hover cursors (walk, attack, talk, door/container);
- a click walks the party in formation;
- click-select, Shift-add and box-select;
- the arrow keys scroll and stop on release;
- the wheel zooms to 95% and middle drag pans;
- Space pauses and unpauses;
- clicking a hostile makes all three PCs attack;
- clicking a container walks the fighter there and opens it.

On AR0606, map input was correctly ignored once Kalah's scripted dialog had started.
Pinned by `gamecontrol-input.test.js` (17 tests) and the updated `batch54-gamecontrol` and
`gamecontrol-cursor` pins.

## 2026-11-20 — Action-bar targeting through GemRB.SpellCast / GemRB.UseItem

The last host-side input seam is gone. The Preact action bar used to arm its own
"pending spell/item" state and build `Spell(...)`/`UseItem(...)` actions itself. It now
calls ports of the Python module entry points, in `plugins/GUIScript/GUIScript.js`, which
had been an empty stub:

- `spellCast` ports `GemRB_SpellCast` (GUIScript.cpp:11194–11290).
- `useItem` ports `GemRB_UseItem` (GUIScript.cpp:11347–11427).

How each target type is handled:

- **Self** (Shield, potions): `SetupCasting`/`SetupItemUse` and then `TryToCast(actor, actor)`,
  so it casts at once.
- **None:** `ResetTargetMode` and `ApplySpell`, or `Actor::UseItem`.
- **Creature, dead or area:** arms GameControl's cast target mode with
  `GA_NO_DEAD`, `0` or `GA_POINT | GA_NO_DEAD`.

The next map click resolves the armed mode through the milestone-5 path, `PerformActionOn`
or `PerformSelectedAction` and then `TryToCast`. The bar's armed highlight and Cancel read
and reset that target mode.

Host side (the ActionsWindow.py part):

- A spell button finds its index in the spell info list for its book type after
  reinitialising it, as `SpellCast(pc, -1, 0)` does.
- An item button passes its first quick or backpack slot holding the item, with header 0.

Deviations: the -2 quick-spell slots and the UAW_ALLMAGE `ActionLevel` are not wired, since
the interim bar has neither. A normal `UseItem` slot is the engine's inventory index; the
GUI's `QuerySlot` mapping belongs to the host. The old boot helpers `castSpellCommand` and
`useItemCommand` remain for the Lab panel.

**Bug fixed:** `Core.js` called the PascalCase `GetVisualRange`, `CircleSize2Radius` and
`GetStat` that existed only on test fakes. `WithinAudibleRange` therefore crashed the first
time a hostile's AI ran `Shout`, which happened when a PC cast at it. The helpers now call
the Actor's camelCase methods. A new `core.test.js` check asserts that the real Actor has
them.

Verified in the browser on AR0601:

- Magic Missile: the button shows as armed, the cast cursor (20) appears, and clicking the
  Air Mephit queues `NIDSpecial6` with SPWI112. The spell is spent, and the log shows the
  cast and two hits of 2 damage.
- Shield casts at once on the mage.
- The potion is drunk at once.
- The Protection From Acid scroll arms an item target (slot 19).

Pinned by `guiscript-spellcast.test.js` (7 tests).

## 2026-11-20 — Truthfulness sweep 1: calls to methods nothing defines

A scan compared every method name the engine calls against every method it defines. Calls
to an undefined method either crash, or with `?.()` silently do nothing. Fixed:

- **Opcode context, 62 of 78 hooks unset.** `buildFxOpcodes(fxctx)` in boot supplied 9
  members, while the handlers call 78 through `ctx.x?.()`. Every summon, cast-spell-on-target,
  apply-EFF, sound, display-string, screen-shake, sparkle and panic-flight effect was a
  silent no-op in the real game. Now wired:
  - `summonCreature`: a new port of `Interface::SummonCreature` (Interface.cpp:1691–1828) in
    `core/Interface.js`. It handles the EAM allegiance rules, the SEX_SUMMON mark, the
    party's summoning limit, the XP-budget loop, the AvatarRemovalModifier while the VVC
    plays, and copies the unsummon effect. Ops 67, 127, 151 and 331 use it.
  - `applySpell`/`applySpellPoint`/`applyEffect` (Interface.cpp:3648–3689); the script runtime
    now shares the one `applySpellPoint`.
  - `playSound`, `getString` and `personalDistance`.
  - `displayStringCore` (DS_HEAD), `displayStringName` and `displayConstantStringName`.
  - `setScreenShake` (GlobalTimer) and `sparkle` (Map::Sparkle).
  - `setEventFlag`/`setDictionary` (the Interface event flag and dictionary).
  - `querySlot`/`querySlotEffects`.
  - `panicFlee`: fx_set_panic_state's flight (FXOpcodes.cpp:1891–1911). It deselects the
    target, plays the panic verbal constant, and puts RunAwayFromNoInterrupt (or RunAwayFrom
    on IWD maps, or RandomWalk without a caster) in front of the queue.
- **Still unset, each still a silent no-op:**
  - polymorph stats, find traps (`detectDoors/Containers/TrapRegions`, `resolveStatBonus`),
    set trap (`placeTrap`, `getTrapCount`), project image (`copySelf`) and familiars;
  - wish, `checkCastCondition`, `getNearestOf`/`getNearestEnemyOf`/`getEnemies`/
    `getRandomEnemySeen`, `staticChargeStrike`, `buffetImmune` and `alterAreaAnimations`;
  - the projectile list and cleanup, `runCutScene2`, `setDeathVars` and `playMovie`;
  - the random-string lookups and about a dozen feedback-only `display*` and `play*` hooks.
    These are the next sweep.
- **`OverHeadText` was a PascalCase island:** `SetText`, `GetText`, `Empty`, `IsDisplaying`,
  `Display` and `GetHeightOffset`. Callers that used camelCase either crashed, as
  `Actor.js`'s `overHead.setText` in four places and `GameControl.getOverheadOffset` did, or
  silently skipped, as `GameControl.displayString` and `Inventory`'s depletion text did. The
  class is now camelCase like the rest of the engine. Its `isDisplaying` field is renamed
  `displaying`, so it no longer shadows the method.
- **`Inventory.addSlotItem`'s autoequip** tested `Owner.GetQuickSlot`, which never exists, so
  a disabled weapon quick slot (0xffff) was still autoequipped (Inventory.cpp:643–646). It now
  calls `getQuickSlot`.
- **`Map` never built its `TraversabilityCache`** (Map.cpp:195): `MarkNewFrame` was called on
  an unset service and `getTraversabilityCacheData` returned null. Immediate pathing rebuilt a
  fresh actor snapshot on every request; GemRB keeps one per tick
  (PathFinderScheduler.cpp:93, `Update` only after `MarkNewFrame`). The Map now owns the cache
  and marks a new frame in `UpdateScripts`. The pathing pin now steps a tick before an NPC's
  new stance counts.
- **Wrong event-flag values from milestone 5:** `EF_ACTION` is 8, not 32 (32 is
  EF_SEQUENCER), and `EF_TARGETMODE` is 4096, not 1024 (Interface.h:154–167).
- `CREImporter`'s assignment-in-expression lint error is fixed.

Pinned by `summon-creature.test.js` (allegiance, sex mark, limit, XP budget),
`boot-summon.test.js` (on the demo, op 0x43 on a PC puts a controlled creature on AR0601),
`inventory.test.js` (disabled quick slot), `find-path.test.js` (per-tick snapshot), and the
renamed `overhead-text` pins.

## 2026-11-20 — Truthfulness sweep 2: contingencies, snares, class levels

- **`fx_cast_spell_on_condition` (op 0xe8)** handed its whole condition check to an unset
  `checkCastCondition` hook, so Fire Shield, contingencies, spell triggers and item "cast
  on condition" effects never fired. The handler now ports FXOpcodes.cpp:6513–6704 itself:
  - the 22 `COND_*` cases, over `GetMatchingTrigger(..., TEF_PROCESSED_EFFECTS)`,
    `GetNearestEnemyOf`/`GetNearestOf` and `WithinPersonalRange`;
  - the per-round gate on (Adjusted)Ticks;
  - the half-second same-target marker in Parameter4/5;
  - the fire-shield range check (`GetSpellDistance`), with ContingencyFail feedback;
  - `DirectlyCastSpell(…, no deplete, keep stance)`, with the SpellResRef saved and
    restored;
  - a contingency (Parameter3) returns NOT_APPLIED after it fires.
    A hook could not do this, because the condition decides the effect's return value.
- **`fx_set_area_effect` (op 0xfc, Set Snare)** ported in full (FXOpcodes.cpp:7061–7114):
  - the saved-trap limit (`Map::GetTrapCount`) and the under-attack guard;
  - the IE_SETTRAPS roll, which the bg2 HLA `SPCL9*` traps never fail;
  - a 25% chance that a failure springs the `<res>F` spell on the setter;
  - the trap is cast at the point at the thief's level.
- **Class-level accessors.** `Actor` had only `getMageLevel`, through an injected service.
  `EffectQueue`'s evasion check calls `target.getThiefLevel?.()`, so it always read 0 and
  evasion never applied. The twelve accessors now exist on Actor as
  `GetClassLevel(ISCLASS)` (Actor.h:1010–1021), and boot no longer injects
  `getXLevel` services. A service with that name is still honoured, as a test-injection
  point only. Callers in `Actor.js`, `GSUtils`, `StatTriggerLinks` and `IWDOpcodes` now call
  the actor.
- **`Rest.estimateHealing`** read `caster.services.getAnyActiveCasterLevel`, which no service
  provides, so the healing-on-rest caster-level bonus was always 0. It now calls the actor
  (Game.cpp:2019).
- **`summonCreature`** read `game.GameTime`; the port's field is `gameTime`.

Pinned by the rewritten CastSpellOnCondition and SetTrap cases in `fxopcodes.test.js`
(every-round cast, the contingency removing itself, HP-half holding back, the snare
success path) and the class-level index test in `core.test.js`.

## 2026-11-20 — Truthfulness sweep 3: polymorph, copies, PCStats, the core dictionary

- **`fx_polymorph` (op 0x87)** waited on unset `getPolymorphStats`/`applyPolymorphStats`
  hooks, so druid shapeshifts and Polymorph Other did nothing. It is now ported in full
  (FXOpcodes.cpp:4356–4459):
  - `GameData.getPolymorphStats` reads the polystat.2da stat list once (`PolymorphStats::Get`);
  - the `Actor.polymorphCache` (Actor.h:523) keeps the last form's resref and stats, so a
    repeat form isn't reloaded;
  - `CopyPolymorphStats` resets the stance;
  - Parameter2 copies only the animation ID; 0 copies every stat.
- **`Actor::CopySelf`** (Project Image, Mislead, Simulacrum; op 0xec) was unreachable, since
  the `copySelf` hook was unset. It was also broken:
  - it built the copy with `Object.create(prototype)`, which has no constructor state;
  - it added the copy through `this.area`;
  - it defaulted `effects` to false, where upstream's default is true;
  - it shallow-copied `PCStats`, losing the struct's class.
    It now constructs a real Actor with its own inventory, adds it through `getCurrentArea()`,
    copies the effects, and copies `PCStats` with its class. `Inventory.copyFrom` now takes the
    source actor, as `CopyFrom(const Actor*)` does (Inventory.cpp:99–128); it used to take an
    inventory, so the call from `CopySelf` threw.
- **`PCStatsStruct` was a PascalCase island.** Its callers used camelCase, and
  `GetSlotAndIndex` returns `{slot, headerindex}` while callers read `{idx, headerIndex}`. As a
  result these never ran:
  - quick-item lookups (`GetItemSlotInfo` for header < 0);
  - quick-slot refresh;
  - favourite weapons and spells;
  - kill records (`NotifyKill`).
    Its methods are now camelCase and the callers read the right fields.
- **`Actor.modifyDamage`** set its attacker with `hitter?.isActor?.()`, and nothing defines
  `isActor`. The attacker was therefore always null, and weapon enchantment never reached
  `HandleDamageTypeMods`. It now uses the Type check (`Scriptable::As<Actor>`), as does
  the damage opcode's FistOnly source. That opcode also called a non-existent
  `inventory.fistSlot()`; it now uses `Inventory.getFistSlot()`.
- **One core dictionary.** Boot had a GameControl dictionary and a separate dialog one, and
  the script runtime had none, so ZoomLock, QuitGame and the StoryMode/Nightmare reads were
  no-ops. All three now share the one Map that `core->GetDictionary()` stands for. The
  runtime calls use the Map's `get`/`set`.
- **Added `Movable.getRandomWalkCounter`** (Movable.h:178). Without it, Map's
  return-home pass skipped everyone.
- **Ported `Game.hasSpecialDeathReaction`** (death.2da, Game.cpp:1330–1336). Without it,
  party members never gave a named reaction to a death.

Pinned by the rewritten Polymorph case in `fxopcodes.test.js`, the Project Image case in
`boot-summon.test.js` (on the demo: an illusion with its own inventory), the quick-item
and kill-record tests in `pc-stat-struct.test.js`, and `truthfulness-sweep.test.js`.

## 2026-11-20 — Truthfulness sweep 4: find traps, feedback strings, wish, familiars

More opcode-context hooks that were never set, now ported into the handlers themselves:

- **`fx_find_traps` (op 0x96)** sent its door, container and trap-region scans to unset
  hooks, so Find Traps and Detect Secret Doors only ever dispelled illusions. The scans now
  run in the handler (FXOpcodes.cpp:4878–4931): `TryDetectSecret`, then `DetectTrap` on
  visible doors, containers and info points within half the visual range. The detect-secret
  roll's `dstable` bonus reads `GameData.resolveStatBonus`.
- **Feedback strings.** Eight `display…` hooks are now the upstream HCStrings messages:
  - SequencerDupe, ResResisted, DisabledMageSpells and ContingencyDupe;
  - FamiliarBlock and FamiliarProtagonistOnly;
  - StaticDissipate;
  - SpellFailed + OffhandUsed.
- **`fx_detect_alignment`** now shows the alignment message and the 30-tick colour glow
  (FXOpcodes.cpp:3789–3845). It returns NOT_APPLIED, as upstream; the port returned
  APPLIED.
- **`fx_floattext`:**
  - mode 1 now falls through to mode 2, a random CYNICISM line;
  - modes 3 and default return NOT_APPLIED (FXOpcodes.cpp:8390–8427);
  - mode 3 shows the verbal constant (`DisplayStringCoreVC`).
- **`fx_display_string`'s random lists** read `GetListFrom2DA`. SRC lists are PST-only and no
  SrcMgr is loaded; that is recorded in the handler.
- **`fx_generate_wish` (op 0x137, Wish)** ported (FXOpcodes.cpp:7966–7998): the wishcode.2da
  range scan from a random row, with its unsigned index wrap, then ApplySpell.
- **`GetFamiliar` (FXOpcodes.cpp:5603–5659)** ported for Find Familiar and the ToB upgrade:
  - the familiar is created as EA_FAMILIAR with LastSummoner, placed at the effect point
    and made an NPC;
  - it gets FamiliarBond (half its HP) and the FamiliarMarker (2 on ToB);
  - the summoner gets +half-HP max HP;
  - Resource2 plays once.
- New `fxctx` members: `displayStringCoreVC`, `displayConstantStringNameString`, and
  `evaluateString` (needed by `fx_cast_spell_on_condition`'s TimeOfDay and Died([ANYONE])).

Still unset: projectile list/cleanup, static-charge strike, wing buffet, teleport-to-target
enemies, petrify game-over, the replace-creature death vars, cutscene 2, area-animation
alteration, and the cosmetic sound/VVC hooks.

Pinned in `fxopcodes.test.js`: the FindTraps door/container/region scan, the DetectAlignment
glow and return, FloatText's return and CYNICISM fall-through, the Wish row pick for every
start row, and the GetFamiliar placement and effects.

## 2026-11-20 — Truthfulness sweep 5: teleport to target, static charge, wing buffet

- **`fx_teleport_to_target` (op 0x10e)** read an unset `getEnemies` hook, so it never moved
  anyone. Boot now resolves `GetAllObjects(map, target, [ENEMY], GA_NO_DEAD)` through the
  engine's own matcher, with the `[ENEMY]` object compiled by the script compiler. The
  handler now matches upstream (FXOpcodes.cpp:7519–7543): it picks `RAND(1, count) - 1`
  (it used `Roll`), measures `PersonalDistance` (it used an unset hook) and adds a real
  `SetColorMod(ADD)` (it passed strings).
- **`fx_static_charge`** left the strike to an unset hook. It now ports FXOpcodes.cpp:8458–8512:
  - `Map::GetRandomEnemySeen` picks the target;
  - the EE (0x14d) `<source>B` spell at the EE level;
  - the IWD2 spell at the effect power;
  - otherwise the HoW `DICE_ROLL(0)` electricity damage.
- **`fx_wing_buffet`'s immunity** asked `target.getCircleSize?.()`, which actors don't have, so
  nothing was ever immune. It now asks the animation, by circle size > 5 or the
  `AV_BUFFET_IMMUNITY` flag (FXOpcodes.cpp:6772).

Pinned by `fxopcodes.test.js` (the HoW static-charge strike and re-arm, both buffet
immunities) and `boot-summon.test.js` (on the demo, a PC teleports onto one of AR0601's
hostile mephits).

## 2026-11-20 — Truthfulness sweep 6: death variables, cutscene 2, area animations, projectiles

- **No death variable was ever set.** `Actor.checkOnDeath` and `incrementDeathVariable`
  wrote through `services.updateOrCreateVariable`/`incrementOrCreateVariable`, which no
  service provides. So `SPRITE_IS_DEAD<name>`, the KillVar, the IncKillVar,
  `<name>_KILL_CNT`, `PM_KILLED` and the PST death counters stayed empty, and authored
  `Dead("name")` checks never turned true after a kill.
  - The actor now writes the game's `ieVarsMap` itself, honouring NO_NEW_VARIABLES
    (Actor.cpp:5563–5571).
  - The non-KAPUTZ format fell back to `{}_DEAD`. It is now `Interface::GetDeathVarFormat`:
    `SPRITE_IS_DEAD{}`, or iwd2's `_DEAD{}` (Interface.cpp:168–169,584–586). That is the
    name the `Dead()` trigger reads.
  - The `PM_KILLED` write went through a non-existent `set?.()` and now uses
    UpdateOrCreate.
- **`fx_replace_creature`'s half-dead path** now sets those death variables itself,
  mimicking CheckOnDeath (FXOpcodes.cpp:4948–4956). It used an unset hook.
- **`fx_cutscene2` (op 0x152)** ported (FXOpcodes.cpp:7767–7815): it stores the party's saved
  or plane locations, enters cutscene mode and runs the cut250a (or Resource) script's blocks.
- **`fx_alter_animation` (op 0x153)** ported (FXOpcodes.cpp:8568–8600):
  - matches area animations by the Resource name prefix, within IsVariable of the point on
    the EE opcode;
  - sends a spell-hit projectile;
  - applies the Parameter1 BitOp to the sequence and restarts the animation.
- **`fx_remove_projectile`'s `HandleProjectile`** ported (FXOpcodes.cpp:7472–7485): flying
  projectiles of the type whose radius holds the point are cleaned up, and the list comes
  from `GetListFrom2DA` (clearair).

Pinned by `boot-summon.test.js` (on the demo, a creature dies, the game loop and the
animation step finish the dying, and `SPRITE_IS_DEAD<name>` is 1 with `Dead("name")` true)
and new `fxopcodes.test.js` cases for CutScene2, AlterAnimation and RemoveProjectile.

## 2026-11-20 — Truthfulness sweep 7: entering an area and the day/night tileset

- **`Game.getMap(name, change)`** handed its upstream tail to an unset `enterArea` hook, so
  none of this ran on entering an area. It now calls (Game.cpp:700–704):
  - `area->ChangeMap(IsDay())`;
  - `SetupAmbients`;
  - `ChangeSong(false, true)`;
  - `Infravision`.
- **`Map.changeMap`'s tileset swap** went to an unset `changeMapTileset` service, so
  extended-night areas never changed tiles at dusk or dawn, nor when entered at night by
  travel. Boot's terrain loader is now `changeMapTerrain(map, wed, day, keepDoorState)`, the
  WED/TIS half of AREImporter::ChangeMap (AREImporter.cpp:370–431). It:
  - reads the day or `N` WED;
  - rebuilds the TileMap's overlays;
  - re-reads each door's tile indices and keeps its open state (`SetDoorOpen(oldOpen)`);
  - sets `DayNight`.
    The area load and `changeMapTileset` share it. The night TileProps (searchmap and night
    lightmap) remain the host's composeAreaView.
- **Checked and left as is (inert on BG2 by upstream's own rules):**
  - the critical range and multiplier, and the armor and shield skill penalties: upstream
    reads them from `itemdata.2da`, "needed only for iwd2" (Interface.cpp:2707–2721), and
    falls back to 20/×2 and 0, the port's defaults;
  - "Heal Party on Rest": a config option, off by default.

The demo has no extended-night area, so the tileset swap isn't checked on data. The GetMap
calls are pinned by the rewritten `Game` map test (ChangeMap(IsDay()) on entry).

## 2026-11-20 — Truthfulness sweep 8: casting glows, spell hits, effect sounds

- **`fx_casting_glow` (op 0x8c)** relied on an unset `playCastingGlow` hook, and
  `gameData.castingGlows` was never filled. Every casting glow therefore did nothing, and
  the effect returned APPLIED where upstream returns NOT_APPLIED, so it lingered in the
  queue.
  - The table is now loaded from cgtable.2da on first use (`GameData.initCastingGraphics`,
    the SPLImporter Initializer, SPLImporter.cpp:16–40).
  - The handler ports FXOpcodes.cpp:4561–4605: the glow VVC (or, with Parameter4, the iwd2
    hit) on the caster, offset by `Projectile::GetStartOffset`, at the ProHeights height
    (Dragon for GA_BIGBAD), blended and static, for the effect's duration or 10000. A type
    outside the table becomes a Sparkle copy. The termination sound plays in the last tick.
- **`fx_iwd_visual_spell_hit` (op 0xe9)** ported (FXOpcodes.cpp:8289–8320). It launches
  projectile 0x1001+type at the target as a fake target, or the sheffect index (> 200, with
  Parameter4) at the point. It returned APPLIED; it now returns NOT_APPLIED.
- **`PlayRemoveEffect`** (FXOpcodes.cpp:934–939) is a handler helper. The decrementing
  protections play fx.Resource, or EFF_E02 for the spell-level ones.
- **`fx_unsummon_creature`** plays its vanish VVC at the creature (FXOpcodes.cpp:2907–2912).
- **`fx_remove_item`'s sound** follows Parameter1: DS_ITEM_GONE (default EFF_M02), AMB_D02B
  or Resource2 (FXOpcodes.cpp:3749–3756).

Left as host or feature seams: the party-wipe death window (GUIWORLD DeathWindowPlot) and
movie playback (movies are skipped). Pinned by the new CastingGlow, IWDVisualSpellHit and
PlayRemoveEffect cases in `fxopcodes.test.js`.

## 2026-11-20 — Truthfulness sweep 9: script actions, by how often BG2 scripts use them

Started on `ActionLinks.js`'s 343 "unverified" handlers, ranked by use in the EE's compiled
BCS (`scripts/review-queue.mjs`). Findings:

- **Undeclared `Point`.** `EscapeArea`, `EscapeAreaNoSee` and the like built a `Point` that
  ActionLinks never imported, so the first `EscapeArea` (520 script uses) threw a
  ReferenceError. Biome's `noUndeclaredVariables` is now an error in `biome.json`, with the
  esbuild `__GRB_DEV__` define declared; the repo is clean under it.
- **Field-name slips.** Ten reads used `action.variable0`/`variable1`, which don't exist; the
  union aliases are `variable0Parameter`/`variable1Parameter` (GameScript.h:155–163).
  Affected:
  - **SavePlace (SaveLocation):** its `LOCALSsavedlocation` default never applied, so the
    point was saved under an empty name.
  - **AmbientActivate's primary lookup** (with SetCorpseEnabled, which maps to it).
  - **TakeObjectGoldGlobal**, **ForceRandomEncounter**, **AttachTransitionToDoor** and
    **MoveContainerContents**.
    No other short field names remain.
- **CreateCreature (3285 uses):** verified against `CreateCreatureCore` (GSUtils.cpp:849–931)
  with one fix. At-feet placement used `TrapLaunch` for any sender that has one, doors
  included; upstream uses it only for proximity and trigger regions.
- **Verified with no change:** EscapeArea (with `FindEscapePosition`/`EscapeAreaCore`; the
  point is now a real `Point`, and the invalid check is the exact (-1,-1)), SpellNoDec and
  AmbientActivate's flags.

Pinned in `escape-area.test.js`: the EscapeArea handler end to end, and SavePlace's default
variable.

- **Store/RestorePartyLocation** (Actions.cpp:1525–1558) are verified; their logic already
  matched.
- **`FindOffScreenPoint`** (CreateCreatureOffScreen, 89 uses) had two small divergences:
  - it drew `rand(0, max - 1)`, but upstream's `RAND(0, maxRandExclusive)` is inclusive
    (`uniform_int_distribution`, RNG.h:56);
  - it centred the 640×480 box with `floor`, while the C++ int division truncates.
    Both now match.
- **More of the ranked actions:**
  - **AddXP2DA/AddXPVar (`AddXPCore`, GSUtils.cpp:1050–1078):** the XP-change message is now
    gated on `HasFeedback(FT_MISC)`. The forced divide (AddXPVar) uses `atoi` on the raw
    value as upstream does; the port had stripped a `P_` prefix there.
  - **SetHomeLocation:** copies the point rather than aliasing the action's parameter.
  - **Verified as already matching:** PolymorphCopy, MoveGlobal, SetName (SetApparentName),
    FindTraps, GiveItem, ApplyDamagePercent, ReputationInc and RevealAreaOnMap.

## 2026-11-20 — Truthfulness sweep 10: resrefs compare without case

GemRB's `ResRef` is a `FixedSizeString<8, strnicmp>`, so every resref equality ignores case
and looks at 8 characters. About 26 port sites compared area, spell, item and store resrefs
with `===`/`!==`, while scripts and save data spell them in any case. Among them:

- MoveGlobalsTo's source-area match;
- WorldMap's area-link search;
- an actor's dead-area check;
- GameControl's ChangeMap check;
- Spellbook's CountSpells, memorization and unlearning filters;
- the Store's item lookups;
- Inventory's item merge, find and launcher checks;
- the fist-slot check;
- three script actions (store name, item scans);
- the FXOpcodes slot match.
  These could silently miss on a case difference. A shared `resRefEquals` in `ie_types.js` now
  does the comparison, and every one of those sites uses it.

Also verified in this pass, already matching: FakeEffectExpiryCheck, FillSlot, VerbalConstant
and MoveGlobalsTo (including upstream's own `FindMap` truthiness quirk, kept).

Pinned by `truthfulness-sweep.test.js`: the helper, and CountSpells across cases.

- **Script names too.** `ieVariable` is `FixedSizeString<32, strnicmp>`. These four
  comparisons were case-sensitive:
  - Highlightable's AR1401 "muck" lava-trap hack;
  - the EE item-usability check by script name;
  - CheckOnDeath's TNO gear check;
  - GameControl's PST exit names.
    A shared `variableEquals` in `ie_types.js` now handles them. TileMap's and Map's private
    copies of the comparison reuse it; Map's copy had also ignored the 32-character limit.
- **More verified as already matching:** DestroyGroundPiles, Formation, SetAreaRestFlag, and
  JoinParty with SetBeenInPartyFlags.

## 2026-11-20 — Two bugs from the live AR0601 log

- **"Couldn't find sto 'SW1H01'" / "'FIST'".** `Inventory.countItems` (looking inside bags)
  and `depleteItem` (sparing weapons) tested `querySlotType(item.ItemType)`. That reads the
  _slot_ table at an index equal to the item's _type_. For a long sword (type 20) it returned
  a backpack slot's mask, which allows bags, so every item counted as a bag and its "store"
  was opened. Upstream uses `core->CheckItemType(item, SLOT_BAG/SLOT_WEAPON)`, the item
  type's slot mask (Inventory.cpp:286, 753). Inventory now calls a `checkItemType` service,
  which boot wires to `ItemTypeTable.checkItemType`. Pinned in `inventory.test.js`.
- **"tileset AR0601 references missing PVRZ page A06014294967295".** Page 0xFFFFFFFF marks a
  blank EE tile. Upstream formats the name and misses it through a _silent_
  GetResourceHolder (TISImporter.cpp:118–120), leaving the tile transparent. The
  milestone-4 boot loader warned on it. It now skips that page quietly, like the older
  AreaView loader. Real missing pages still warn.

The log's other lines need no change. The missing CHMB1.2da sound table is loaded non-silently
upstream too (Actor.cpp:8912). The script and "target not found" lines are the game's own
scripts running.

- **The same slot/type mix-up in the script triggers.** StatTriggerLinks' `bagChecker`, used by
  HasItem, PartyHasItem and the like through `HasItemCore`, also did
  `querySlotType(item.ItemType)`. So every script item check opened a "store" for each carried
  item; this was most of the `.sto` noise in the log. It now uses `checkItemType`. Pinned in
  `boot-items.test.js`: on the demo, HasItem finds the potion and a miss opens no STO.

## 2026-11-20 — The action-flag table, and three crashes from the live log

- **Action flags now match upstream.** A new test, `action-flags-parity.test.js`, reads
  GemRB's `GameScript/GSUtils`/`GameScript.cpp` action tables from `_blobs_` and compares
  each action's `AF_*` flags with ours, using the first link that matches. 45 actions
  disagreed. Most were missing `AF_BLOCKING`, `AF_INSTANT`, `AF_DLG_INSTANT` or `AF_SCRIPTLEVEL`;
  a few had flags upstream does not set. All 45 are fixed. Upstream spells one action
  `createvisualeffectobjectSticky` in mixed case; that is harmless, since lookup lowercases. The test is
  skipped when `_blobs_` is absent.
- **"tm.rowIndex is not a function" on a party member's death.** `Game.hasSpecialDeathReaction`
  (Game.cpp:1330–1336) called the inner 2DA API on a `Table`. It now uses
  `Table.queryField(row, column)` with the reacting and dead names; a missing row gives the
  default "0". The test now uses a real `Table` instead of a fake that had the wrong API.
- **"Invalid scripting action: 'runtopoint([0.0])'" on every click.** `CanRun` probed the action
  on every call. Upstream probes once into a function-level `static bool hasRun`
  (GameControl.cpp:290). We cache the result on the GameControl instance, and there is one per
  game. BG2 has no RunToPoint, so the probe fails once, logs once, and the party walks.
- **`IndexSizeError: Failed to construct 'ImageData'` blitting a light.** `createLight` passed
  `{ paletted: true }` as its pixel format instead of `PixelFormat::Paletted8Bit(pal, true, 0)`
  (Light.cpp:63). That stand-in had no `Bpp`, so the web driver took the 1-byte intensity buffer
  for RGBA. Its `createSprite` also fixed the pitch at `w * 4`. Light now builds the real
  PixelFormat, and the driver's pitch is `w * Bpp`: upstream's Sprite2D pitch is the frame width,
  and the surface scales it by bytes per pixel. A short RGBA buffer from any other producer now
  draws with the missing rows transparent and logs one warning, instead of throwing every frame.
  Pinned in `platform-web/test/canvas-video.test.js`, whose ImageData now checks the length the
  way the browser's does.
- **Projectile lights never existed.** `Projectile.setup` asked a boot hook, `createLight`, for its
  `PTF_LIGHT` sprite, and boot wired that hook as `() => null`. The draw side
  (`drawTravel`, `DrawingRegion`) was already ported, so every lit missile drew unlit. Projectile now
  calls `createLight(Size(LightX, LightY), LightZ)` itself (Projectile.cpp:324), and the stub is
  gone. `createLight` falls back to the engine-wide `VideoDriver` when none is injected, as
  upstream does (Light.cpp:64); before, it returned null without one.

## 2026-11-20 — Images as ImageMgr: BMPImporter, palettes, projectile colours

- **No image ever reached GameData.** `GameData.getPalette`, `getAnySprite` and
  `Map.setBackground` all ask a `getImageMgr` service, and boot never set one. Every named
  palette was therefore null. That includes the creature "special palettes" CharAnimations
  reads, such as MBER_BL for the black bear (CharAnimations.cpp, through GameData::GetPalette).
  - The fix: `BMPImporter` is now a real `ImageMgr` (BMPImporter.cpp:16–262), with Import,
    GetSprite2D and GetPalette, built over `decodeBmp`. Boot wires
    `GetResourceHolder<ImageMgr>` as `cache.peekImageMgr`: a fresh importer on each call.
  - Deviation: there is no PNG decoder yet, so only BMP resolves.
  - `GameData.getPalette` used to keep the `-1` return code of a zero-argument `getPalette()`
    as the palette. It now builds `Palette(true)` and calls `GetPalette(256, palette)`
    (GameData.cpp:145–146). Its cache key ignores case.
  - Checked live on EE data: MBER_BL, AR0602LM (8-bit) and AR0602SR (4-bit) give palettes.
    MPALETTE is true-colour, so it gives none, as upstream.
- **Projectile colours and tints did nothing.**
  - `PEF_TINT` called a `staticTint` service nothing set; upstream calls the projectile's own
    `StaticTint(pal32[PALSIZE/2])`, falling back to entry 6 when that is black
    (Projectile.cpp:278–287).
  - `PTF_COLOUR` called a `setupPalette` service nothing set, instead of the projectile's
    own `SetupPalette` (:317–318).
  - `SetupPalette` called a `setupPaperdollColours` service nothing set. It now uses
    `CharAnimations.setupPaperdollColours` over `GetPalette16`.
  - `GetPaletteCopy` returned the frame's own palette, not a copy (:169).
  - `AddTrail` indexed PAL32 with 128 and spaced the gradients 256 apart. `PALSIZE` is 32 (:29).
  - Boot's `getPalette` / `getPalette32` were null stubs. `GetPalette32` is now
    `LoadPalette<32>` over MPALETTE (Interface.cpp:538; gemrb.ini `Palette32`). It shares the
    row loader with Palette16 and is also given to CharAnimations, for PST's COLORCOUNT slots.

## 2026-11-20 — Services nothing set: VEF objects, wall polygons, avatar statics

These come from a scan of every service Projectile calls against what boot provides.

- **GetVEFObject.** It asked a `getVEFObject` service nothing set, so projectile trails
  (`AddTrail`) never spawned. It is now ported (GameData.cpp:259–280): a VEF resource, else a 2DA
  composition, else a lone VVC/BAM. Upstream's GameData _is_ a ResourceManager, so GameData gains
  `exists` and `getResourceStream`, and boot wires them over the sync scheduler. Checked live:
  `SPFIREPI` resolves to a single-object VEF.
- **VEFObject read `game.GameTime`.** Our Game's field is `gameTime`, so every schedule start
  and end was NaN, and UpdateDrawingState skipped or kept entries at random. The old tests stubbed
  the same wrong field.
- **SetupWall.** It asked a `createPolygon` service nothing set and fell back to `{ verts }`.
  That object has no `pointIn`, so a wall-shaped AoE threw on its first hit test (Projectile.cpp:990).
  It now builds `GemPolygon(verts)`, like upstream's `Gem_Polygon newWall` (:1184).
- **CharAnimations::GetAvatarsCount / GetAvatarStruct.** Upstream these are statics over
  the one avatar table (CharAnimations.cpp:219–227). Nothing provided them to the Actor,
  Projectile or Map services. That left four paths dead: CalculateSpeedFromINI, GetNextAnimation,
  Projectile::GetSmokeAnim and Map's bestiary marking. The CharAnimations factory now exposes the
  statics over its AvatarStruct table, and boot hands them to all three.
- **No change for "Couldn't find table 'CEMB1'" / 'CIMB1'.** These come from swings in AR0601.
  `GetSoundFrom2DA` loads the avatar's ResRefBase table non-silently (Actor.cpp:8912), and the BG2
  avatars.2da prefixes CEMB1/CIMB1 have no 2DA. GemRB also logs these. It caches no misses, so it
  logs on every swing; we log once per table.

## 2026-11-20 — More services nothing set: item type data, ClearActions, hiding, IDS symbols

These come from a scan of every `services.X?.()` call in the engine against what boot or a
host defines. About 100 were unset; most are deliberate host seams (audio, GUI, movies). These
were behavior:

- **Item type data** (Interface.cpp:2703–2727, 2866–2922). `ItemTypeTable` now loads
  `itemdata.2da`: armor failure, crit range, crit multiplier and skill penalty, with weapons
  defaulting to 20 / x2. It answers GetArmorFailure, GetShieldFailure, GetArmorPenalty,
  GetShieldPenalty, GetCriticalMultiplier and GetCriticalRange. Before, Inventory's
  CacheWeaponInfo and Actor's spell-failure and skill-penalty code asked unset services. BG2 has
  no itemdata.2da, so its numbers equal the old fallbacks; IWD2-style data now applies.
- **ClearActions** (Scriptable.cpp:441–486) asked unset services for two methods:
  - `ResetAttackProjectile` (Actor.h:711). A swing cut short by ClearActions kept its pending
    attack projectile, which fired on the next frame-8 launch.
  - Clearing the dialog target. It now goes through GameControl's dialog handler.
- **Modal state and anim type.** Scriptable's boredom check now reads `Modal.State` from the
  actor. Movable's ankheg emerge/hide now asks `GetAnims()->GetAnimType()`, so ankhegs emerge.
- **TryToHide** (Actor.cpp:11099–11169):
  - `HideFailed` is ported (:11036–11063). A failed hide now disables the Stealth button for a
    round, so it can no longer be retried at once. 3rd-edition games also get the roll strings.
  - `ref_lightness` is 43 (:53); the port read an unset service and used 0. The light math is
    unsigned upstream: below 43 it wraps. That is kept bit for bit.
- **IDS symbols for actors.**
  - `loadSymbol` was never given to actor services, so the racial kill counter
    `KILL_<RACE>_CNT` (Actor.cpp:5873) never counted. Boot now gives a SymbolMgr view of the IDS
    table: GetValue(int) is IDSImporter's forward scan.
  - `GetVarName` (:5510) is ported over it, for the PST faction/team death variables.

## 2026-11-20 — The Verbal table, banter, roll strings and core->Roll

- **Verbal** (Actor.h:381–438) is a fixed enum upstream. The port read it through about 30
  `services.verbalX` names plus a `services.verbal` table. Boot set only CritHit and CritMiss, so
  these never resolved:
  - death cries, damage grunts, battle cries;
  - the Attack0–4 swing slots and the selection sounds;
  - Hide, Tired, Insult, Compliment and Special.

  `Verbal` is now exported from Actor.js and used everywhere. ActionLinks also hard-coded
  InventoryFull as 110; upstream's value is 68.

- **GetPartyComment / CheckInteract** (Actor.cpp:3661–3741):
  - CheckInteract was an unset service. It is now ported over interact.2da, including PST's
    multi-slot cells.
  - The port tested I_DIALOG as `1`, which is I_INSULT. The interaction types are now the
    Actor.h:160–166 constants.
  - Note: 2DA `*` cells read as the table default (2DAImporter.cpp:110), and so does our Table.
- **Roll strings.** Six `services.displayRollStringName(services.rollN, …)` calls had no
  provider. They cover sneak attack, arterial strike, hide, stealth, the turn-undead check and
  spell disruption. They now call `displaymsg.displayRollStringName(ieStrRef.ROLLn,
LIGHTGREY, …)`, as upstream does. `ID_ClassMask` (Objects.cpp:1326) moved to StatTriggerLinks,
  so the script object filter and IWD2 spell disruption now share one implementation.
- **core->Roll.** Actor, Map and Projectile asked a `services.roll` that boot never set. Each fell
  back to a constant:
  - the dice-count AoE target count (`extensionTargetCount`) was 0, so "affects NdM creatures"
    projectiles affected none;
  - weather was a constant 50;
  - BG1-style weapon breakage never happened;
  - sound-set choices and the WM level mod always used slot 0;
  - light-armour sounds were always the same.

  Each now uses `(services.roll ?? RNG.roll)`. Tests still inject a roll for determinism. The
  service scan missed these because its regex took any `roll(` call for a definition.

## 2026-11-20 — Rest messages, the dictionary, the token map, and DisplayMessage's sink

- **The boot DisplayMessage had no sink.** It was built with only `loadTable` and `getColor`,
  so every engine-side `displaymsg` call went nowhere unless an overhead-text fallback caught
  it. That covers constant strings, roll strings and rest messages. It now has `getString`
  (TLK), `displayMessage` and `displayMarkup` (both to the host's `onDisplayString`), and
  `getPalette16` for speaker colours.
  - Gap: TLKImporter's tag resolution (`<CHARNAME>`, `<PRO_HESHE>`, `<DURATION>`, …) is not
    ported, so tokens show literally. It is the next port item.
- **RestParty's four hooks** are now upstream code (Game.cpp:1920–2010):
  - "Heal Party on Rest" from the dictionary;
  - `Exists("player1d", BCS)`, the PlayerDream test;
  - HealingRest / HealingRestFull through displaymsg;
  - the Rested message, which first sets the HOUR and DURATION tokens.
- **Game had no `getDictionary`.** "Bored Timeout", "infravision" and "PlayMode" always fell
  back to their defaults. Game now reads the same dictionary as the GUI and scripts.
- **One token dictionary.** Boot owns one `Map` (core->GetTokenDictionary) and gives it to the
  script runtime, Game and Actor. Actor's damage and concealment feedback had written TYPE,
  DAMAGER, DAMAGEE and TARGETNAME onto a throwaway `{}`.
- **Parity note:** the BG2 demo's own strings.2da has HEALING_REST at -1. Upstream's
  unhardcoded/bg2 table maps it to 54346, but game data wins in the search path, so the demo
  shows no healing-rest line, as GemRB would.

## 2026-11-20 — TLK tag resolution ported (TLKImporter)

- Until now `<CHARNAME>`, `<PRO_HESHE>`, `<DURATION>` and similar tags in dialog.tlk text
  showed literally. The parsed TLK (`Tlk`) only read raw entries.
- A `TLKImporter` class now mirrors TLKImporter.cpp:24–452:
  - the gender.2da token map;
  - GetActorFromSlot, Gabber, CharName, ClassStrRef, RaceStrRef, GenderStrRef;
  - BuiltinToken: DAYANDMONTH through the Calendar, FIGHTERTYPE, CLASS, RACE, PLAYERn,
    GABBER, CHARNAME, PRO_CLASS, PRO_RACE, MAGESCHOOL, TM;
  - ExternalToken over tokentxt.2da;
  - ResolveTags: `<TOKEN>` lookup, `%d` → `{}`, and dropped `[voice directives]`;
  - GetString(strref, flags): resolves on RESOLVE_TAGS or on entry type bit 4, plus STRREFON
    and the ending-newline trim.
- Boot's core `getString(strref, flags)` now goes through it, including DisplayMessage's.
  Early-boot reads, before the game tables exist, stay raw.
- The token dictionary compares keys without case, like upstream's `CstrHashCI`.
- Deviations: the override TLK (strrefs ≥ 450000 and the BIO strings) and string-sound
  playback are not wired.
- Checked live on BG2 EE: strref 158 reads "FIGHTER, your presence here would be
  appreciated…", and none of the first 12,000 strings keeps an unresolved tag.
- **Found on the way:** SetToken2DA and SetPCStatsTokens wrote `tokenDictionary[name] = …`
  onto the Map, so those tokens were never visible. They also looked cells up in the TLK.
  Upstream stores `StringFromTLK(cell)` / `StringFromTLK(resref)`: the text itself
  (Actions.cpp:7679, 7781).
- **EXTRACOUNT** (Actor.cpp:5725–5743): the death-time decrement of the area's EXTRACOUNT
  variables wrote `area.locals[varname] = …` onto the ieVarsMap. That made a plain property,
  so the ToB challenge scripts' counters never went down. It now uses `locals.set`.

## 2026-11-20 — GameData.getStore returns a Store (user-reported crash)

- **"store2.removeItemByName is not a function" from RemoveStoreItem.** `GameData.getStore`
  cached the raw parsed STO record. Upstream builds a `Store` through
  `sm->GetStore(new Store())` (GameData.cpp:358–376). So every script store helper crashed:
  RemoveStoreItem, AddStoreItem, StoreHasItem, StoreCountItems and StoreGetItemCore (bag
  pulls).
- Boot's `loadStore` seam (the StoreMgr role) now returns a Store built with the existing
  `storeFromRecord`, the STOImporter::GetStore mapping. getStore caches it by ResRef, ignoring
  case. The build lives in the seam, not in GameData, because Store.js → Inventory would make
  an import cycle back into GameData.
- The host's barter session now opens that same cached Store, as Interface::SetCurrentStore →
  gamedata->GetStore does. Before, it built a fresh copy, so script edits to a store never
  showed in the shop.
- Deviation, recorded in GameData.saveStore: upstream SaveStore writes the STO into the cache
  directory and evicts it. With no STO writer wired, the modified Store stays cached in memory,
  which gives the same state for the session.
