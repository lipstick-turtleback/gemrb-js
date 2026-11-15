# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md) preserves the
original entries, dates and headings. Append new decisions at the end of this
file. Record the reason and authority for each decision. Put behavioral detail
in [engine specs](specs/) and use [port status](port-status.md) for progress.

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

## 2026-11-14 — round 374: authored rest encounters and elapsed time

- Mounted the decoded ARE rest header in the direct area model. BG2
  probes the selected CRE once per attempted hour after a single chance
  roll. Missing resources advance time one hour. A valid resource
  triggers the encounter message and the shared authored creature
  placement path, including spawn-group budget rules. IWD advances one
  hour before its probe and uses its separate attempt count and Heart
  of Fury bonus (`Map.cpp:2943–3005`).
- Added direct time advancement for the rest pass and the global timer.
  Hour boundaries update weather, clock, item expiry and music. Hour
  skips apply regeneration and familiar relocation. Scripted time changes
  can preserve fatigue. Door closing, tileset transitions and full party
  rest orchestration remain open. Comment rescheduling and encounter
  presentation use injected services
  (`Game.cpp:1429–1513`, `Actor.cpp:3158–3171,8161–8170`).

## 2026-11-14 — round 375: party rest and recovery

- Ported party rest eligibility, interrupted and full recovery,
  heal-only repeat passes and rest triggers. Rest checks report the
  original string key or strref. JS skips missing roster slots while
  retaining GemRB's indexing. Dream playback, healing-spell selection
  and spellbook operations use injected interfaces
  (`Game.cpp:1743–2010`, `Map.cpp:1659–1682`).
- Kept the interrupted-rest spell mask as executed upstream. The
  wildcard passed by Actor::Rest excludes every book. Partial rest still
  reduces intoxication and restores item charges. Full rest recharges
  the spellbook through its interface
  (`Actor.cpp:9290–9349`, `Spellbook.cpp:815–835`).
- Registered the five direct rest script actions. RestPartyEx uses the
  unsigned gold subtraction and the fee-controlled inn dream
  (`Actions.cpp:5520–5570`).

## 2026-11-14 — round 376: rest completion; file index and merged header counterparts

- Completed the party-rest presentation chain: CastOnRest spell selection
  (group heal-all first, then strongest single-target healing, then
  round-robin utility; splspec flags/amount/limit with the caster-level
  bonus cap), rest dreams (player1d cutscene priority, drmtxt2
  chapter/chance gates and the reputation power grant, restmov.2da with
  ARE dream overrides) and the healed-message Protection:String window
  (strref 14022, one round, instant/limited) plus the opcode's Parameter2
  clear (`Game.cpp:1705–1741,1956–1989,2014–2134`,
  `FXOpcodes.cpp:7332–7336`). Cast delivery, dream scripts and movie
  playback stay injected until the direct casting/presentation pipelines
  land. AdvanceTime still defers door closing and map transitions.
- The file-index pass landed in the same commit: every oracle source has a
  ledger entry with readiness (`portPercent`), wave and purpose;
  `npm run port:files` renders [port-files.md](port-files.md) and
  synchronizes a compact generated header (upstream link, purpose,
  readiness, wave) into each counterpart. Stale status docs moved to
  [archive/](archive/README.md).
- **Merged `.h.js` counterparts into their `.js` modules** (owner
  decision): JS has no separate declaration files, so `X.cpp` + `X.h`
  share `X.js`; the mirror convention strips both extensions. Standalone
  headers keep a plain `X.js` (or their recorded target);
  C++-infrastructure headers carry their language-equivalence note as the
  purpose. Removed all 290 comment-only `.h.js` placeholders; the ledger
  still tracks every `.h` source individually.

## 2026-11-14 — round 377: breadth-first small-file pass (Batch 1)

- **Strategy pivot (owner decision):** prioritize importing the smallest,
  simplest files first — plain data records, registries and utilities with
  little logic — so the difficult modules (Actor, Game, Map, Spellbook) land on
  a complete, ready substrate instead of stubs. Target: lift must-port file
  coverage from ~45% toward 50–60% by count before resuming the deep behavioral
  ports. Work proceeds in small coherent batches, each ported 1:1 with unit
  pins and ledger updates; the sim stays the behavioral reference.
- **Batch 1 landed (11 sources → 7 modules, all `verified`):**
  `System/swab` (byte-pair swap + endianness probe), `TypeID`, `PolymorphCache`,
  `Scriptable/TileObject`, `FactoryObject` + `Factory` (resource registry,
  case-insensitive ResRef match), `ResourceDesc` (type descriptor + Create
  dispatch). 16 headless pins in
  [batch1-foundations.test.js](../../packages/engine/test/batch1-foundations.test.js).
  Conventions kept: camelCase methods, plain-string ResRef, `_create` private
  field to avoid the Create() method collision, GC in place of free().
- **Wild-surge case '3' deferred, dig preserved:** the in-flight case-3 edits
  were reverted (they would have stuck FORCESURGE=7 with no loop driver). The
  exact upstream law — the reroll chaining, the (-1,-1) targetpos quirk, the
  WMLevelMod save/restore, and the correction that CastSpellPoint _does_ call
  CheckWildSurge — is documented in
  [wild-surge.md](specs/wild-surge.md) so the port need not re-dig.

## 2026-11-14 — round 378: breadth-first Batch 2 — manager/loader contracts

- Ported the abstract loader contracts that extend the round-318 ResourceMgr
  pattern, all `verified` with 8 contract pins
  ([batch2-managers.test.js](../../packages/engine/test/batch2-managers.test.js)):
  `Plugin` (empty plugin root), `DialogMgr` (DLG), `SaveGameMgr` (GAM),
  `MapMgr` (ARE day/night), `SymbolMgr` (IDS), `ProjectileMgr` (PRO). The
  concrete decode paths already live in @grb/core; these express the
  engine-facing loader contract the big modules consume.
- Conventions: abstract methods throw until a concrete importer overrides
  them; SymbolMgr's two C++ GetValue overloads collapse to one
  `getValue(key)` dispatching on argument type. JS default args bind to the
  concrete override (not the abstract base as in C++), so SaveGameMgr's
  `GAMVersion::GemRB` default is documented as a contract value the concrete
  loader re-declares. ImporterBase stays in ResourceMgr.js; Plugin.h's
  stream-management limb (Open/Import/DecompressStream) is deferred until the
  engine stream/cache layer integrates.
- Must-port file coverage crosses 50% by count (161/321).

## 2026-11-14 — round 379: breadth-first Batch 3 — I/O contracts + SRC tables

- Ported the abstract I/O plugin contracts and the SRC weighted-string tables,
  all `verified` with 11 pins
  ([batch3-io-src.test.js](../../packages/engine/test/batch3-io-src.test.js)):
  `Compressor`, `ArchiveImporter`, `ImageWriter`, `MusicMgr` (abstract Plugin
  subclasses), `ImageFactory` (FactoryObject tagging IE_BMP_CLASS_ID), and
  `SrcMgr`/`SrcVector`.
- SrcMgr faithfulness notes: the constructor fills the pair array backwards
  (`while (size--)`), so it is **reversed relative to stream order** — kept
  verbatim because RandomRef's cumulative walk depends on it. RandomRef keeps
  the uniform-weight fast path and the before-add `choice <= sum` break.
  Deviation: the global gamedata resource stream is injected via
  `services.getResourceStream` (platform-injection convention); RandomRef uses
  the global RAND exactly upstream.
- Deferred to a dedicated strings batch: CString.h (325 loc), StringView.h
  (168), StringMap (130+43), UTF8Comparison (108) — template machinery that
  collapses to JS string/Map idioms and deserves its own focused pass.

## 2026-11-14 — round 380: breadth-first Batch 4 — image-manager chain

- Ported the image-plugin base classes and the Resource alias, all `verified`
  with 7 pins ([batch4-image-mgr.test.js](../../packages/engine/test/batch4-image-mgr.test.js)):
  `Resource` (= ImporterBase alias; ResRefMap/ResourceHolder collapse to a
  case-insensitive Map / GC), `ImageMgr` (abstract GetSprite2D, GetPalette
  default -1, GetImageFactory wrapping the decoded sprite), `PalettedImageMgr`
  (false-color GetSprite2D(type, paletteIndex[8])), `FontManager` (GetFont;
  static ID "FontMgr" — upstream spelling kept).
- All dependencies were already in place (TypeID, ImageFactory, Size,
  ImporterBase), so the chain ports cleanly. The concrete decode paths stay in
  @grb/core; these are the engine-facing image-plugin contracts.

## 2026-11-14 — round 381: breadth-first Batch 5 — strings + source contracts

- Ported the case-insensitive string map, UTF-8 comparison, and the resource
  source / sound contracts, all `verified` with 15 pins
  ([batch5-strings-source.test.js](../../packages/engine/test/batch5-strings-source.test.js)):
  `ResourceSource` (+ the `TypeExt` class-ID→extension table from
  ResourceManager.cpp:17, BIOGRAPHY_RES feature injected as a boolean),
  `SoundMgr` (GetLengthMs integer-division duration), `StringMap`
  (case-insensitive; HeterogeneousStringKey collapses to JS strings), and
  `UTF8_stricmp`.
- UTF8_stricmp keeps the upstream getCodepoint **OR-mask quirk** verbatim
  (0x3F | continuation collapses every 2-byte sequence to 0xDFBF, so distinct
  2-byte codepoints compare equal) — pinned explicitly. Deviation: the
  en_US.UTF-8 locale tolower becomes JS toLowerCase with a valid-range guard
  (invalid codepoints pass through, as std::tolower does for non-letters); the
  WIN32 always-false stub is not ported.
- The heavy fixed-width string types (CString.h 325 loc, StringView.h 168) are
  deferred to a dedicated strings round; StringMap here implements the
  case-insensitive behavior directly rather than riding CstrHashCI.

## 2026-11-14 — round 382: breadth-first Batch 6 — string foundation

- Ported the core string types and file-filter predicates, all `verified` with
  13 pins ([batch6-cstring-view.test.js](../../packages/engine/test/batch6-cstring-view.test.js)):
  `CString` (stricmp/strnicmp with null-terminated semantics, the CstrHash /
  CstrEq / CstrLess case-insensitive functors, and FixedSizeString — the type
  ResRef `<8, strnicmp>` and ieVariable `<32, strnicmp>` ride upstream),
  `StringView` (data+begin+len view; erase truncates the view, not the buffer),
  and `FileFilters` (ExtFilter / EndsWithFilter; the Predicate base is the
  round-311 `replaced` JS-function idiom).
- Deviations: C++ size_t hash arithmetic is 64-bit; JS bitwise ops are 32-bit,
  so cstrHash keeps a uint32 (hash bucketing only, never behavior). The
  FixedSizeString template parameters <LEN, CMP> become constructor arguments.
  std::tolower (C locale) is ASCII A-Z lowering.
- This completes the string foundation begun in Batch 5 (StringMap,
  UTF8_stricmp). Remaining string files (StringConversion, Iconv) are
  encoding-conversion / platform glue, deferred.

## 2026-11-14 — round 383: breadth-first Batch 7 — timer, TLK contract, keymap

- Ported three service classes, all `verified` with 13 pins
  ([batch7-timer-keymap.test.js](../../packages/engine/test/batch7-timer-keymap.test.js)):
  `Timer` (repeats=-1 forever / >0 countdown / 0 one-shot; SetInterval shifts
  the fire date by the delta), `StringMgr` (the TLK string-manager contract +
  StringBlock + STRING_FLAGS), and `KeyMap` (INI keymap parse with the
  reserved/unmappable/multi-char skips, registration by key char and name,
  group-gated ResolveKey/ResolveName).
- Deviations: Timer's GetMilliseconds (globals.h:161) is platform time,
  injected (default Date.now). KeyMap's gamedata table load, INI stream and
  GUI script engine are injected via services (loadTable / getIniLines /
  runFunction); the MESSAGE Log calls are presentation. ResolveKey keeps the
  upstream low-byte-only FIXME.
- Note: the GemRB Logging subsystem is already behaviorally ported in
  @grb/core/logging.js (the sim's logger); its engine-tree structural
  counterpart and the animation cluster remain for later waves.

## 2026-11-14 — round 384: breadth-first Batch 8 — Logging structural counterpart

- Ported the engine-tree Logging subsystem (the structural counterpart of the
  behavioral port already in @grb/core/logging.js), all `verified` with 13 pins
  ([batch8-logging.test.js](../../packages/engine/test/batch8-logging.test.js)):
  `Logger` (LogLevel/LogMessage/LogWriter/Logger), the global `Logging` API,
  and the `Stdio` stream writer. Must-port coverage crosses 60% (196/321).
- Deviations: GemRB's background logging thread (mutex + condition variable)
  collapses to synchronous queue processing (identical observable dispatch).
  LOG_FMT terminal styling becomes a plain descriptor / simplified SGR codes
  (presentation). FILE* becomes an injected sink (the engine imports no
  node:*); ConsoleWinLogMsg's GUI TextArea is an injected console sink;
  error()'s exit(1) becomes a throw.
- **Parity contest — the main log-level gate direction.** Upstream
  `Logging.cpp:80` gates the main logger with `msg.level >= LL`, while the
  console-window gate in the same file (`Logging.cpp:40`) uses the opposite
  `msg.level <= CWLL`. The @grb/core behavioral port normalized both to `<=`
  (the conventional "threshold = max chattiness" reading). **Winner: upstream
  verbatim** — per the GemRB-wins / keep-quirks law, the engine keeps `>=` for
  the main gate (and `<=` for the console gate, both exactly as written); the
  inconsistency is pinned by a test and noted here rather than silently
  normalized. The @grb/core `<=` remains that layer's documented deviation.

## 2026-11-14 — round 385: wave-6 animation foundation (Batch 9)

- Started the wave-6 animation cluster, the core sprite types the rendering
  modules ride: `Animation` (fps-driven frame playback) and `AnimationFactory`
  (BAM cycle store), `verified` with 14 pins
  ([batch9-animation.test.js](../../packages/engine/test/batch9-animation.test.js)).
  NextFrame advances by whole frame deltas (slow renders skip frames), Once
  clamps at the last frame, looping wraps, GetSyncedNextFrame locks a slave to
  a master's phase, MirrorAnimation flips Frame/renderFlags/animArea.
- `Sprite2D.h` is `partial`: the BlitFlags enum and the engine data shape
  (Frame region, renderFlags, copy) are ported; the pixel iterators,
  LockSprite/GetPixel, palette and format conversion are host raster
  (platform-web canvas), tracked there.
- Deviations: GetMilliseconds (platform time), core->IsFreezed (pause) and
  core->GetAnimationFPS (animfps.2da) are injected. The upstream `starttime==0`
  "unset" sentinel is kept verbatim (it conflates with time-zero — tests use a
  non-zero baseline). The MESSAGE "inactive" Log calls are presentation.

## 2026-11-14 — round 386: wave-6 tile + area animation (Batch 10)

- Continued the animation cluster: `Tile` (dual-animation map tile with the
  tileIndex slot-0 fallback) and `AreaAnimation` (BAM-backed area animation),
  `verified` with 12 pins
  ([batch10-tile-areaanim.test.js](../../packages/engine/test/batch10-tile-areaanim.test.js)).
  AreaAnimation ports InitAnimation (per-cycle pieces, AllCycles, Mirror),
  Schedule (appearance bits via Core.schedule), GetHeight (Background →
  ANI_PRI_BACKGROUND), DrawingRegion, Update (Sync master/first) and Draw.
- Deviations: gamedata (GetFactoryResourceAs/GetPalette), the global time
  struct and the VideoDriver are injected; Draw dispatches to the injected
  blit seam (the raster is the host's). The flags/animFlags C++ union becomes
  one `flags` field. Added Palette.copy() (the implicit C++ copy ctor) for the
  AreaAnimation copy.
- **Upstream quirk kept:** AreaAnimation operator= copies `animation` then
  InitAnimation's non-AllCycles branch push_backs without clearing, so a copy
  appends a piece (1 copied + 1 appended) — pinned verbatim.

## 2026-11-14 — round 387: wave-6 tile overlay + sprite atlas (Batch 11)

- Continued the rendering cluster: `TileOverlay` (the 64px tile grid drawn over
  an area, with om-mask overlay layers) and `SpriteSheet` (a sprite atlas),
  `verified` with 10 pins
  ([batch11-tileoverlay-spritesheet.test.js](../../packages/engine/test/batch11-tileoverlay-spritesheet.test.js)).
  TileOverlay ports the visible-tile range, the BG1-vs-layered-water overlay
  blending (HALFTRANS + slot-1 mask vs terrain blend) and the global tint;
  SpriteSheet ports MapSheetSegment (clip to sheet, cache once, null region).
- Deviations: the VideoDriver (BlitGameSprite/BlitSprite), Game global tint and
  core->HasFeature are injected; the raster is the host's. SpriteSheet's
  template KeyType becomes a JS Map key.
- VEFObject (needs ScriptedAnimation) and ProjectileServer (needs Projectile)
  are deferred until those classes land; Light's pixel math gets a dedicated
  round with careful ellipse-ordering tests.

## 2026-11-14 — round 388: wave-6 light sprite (Batch 12)

- Ported `Light` (CreateLight), `verified` with 6 pins
  ([batch12-light.test.js](../../packages/engine/test/batch12-light.test.js)):
  the radial 8-bit intensity buffer (Pythagorean falloff over the four ellipse
  quadrants), the light palette (index 0 black, 1..255 white with alpha=index),
  the radii origin offset, and the injected CreateSprite seam.
- **Input constraint kept verbatim:** CreateLight assumes PlotEllipse's 4-point
  quadrant groups (q1.y == q2.y). Square sizes delegate to PlotCircle, which
  yields 8-octant groups the quadrant loop does not handle (upstream asserts) —
  lights are rectangular in practice. Confirmed the upstream PlotCircle has the
  same 8-octant format (the engine port is faithful); tests use rectangular
  lights and pin the bright center, falloff, symmetry and intensity scaling.
- Deviations: VideoDriver.CreateSprite injected; PixelFormat is a host raster
  descriptor; the light palette is module-cached.

## 2026-11-14 — round 389: plugin registry (Batch 13)

- Ported `PluginMgr` (the singleton plugin/resource/driver registry),
  `verified` with 9 pins
  ([batch13-pluginmgr.test.js](../../packages/engine/test/batch13-pluginmgr.test.js)):
  plugin registration with duplicate rejection, ResourceDesc lists keyed by
  TypeID, initializer/cleanup lifecycle hooks, and driver lookup.
- **Parity detail kept:** GetDriver's fallback uses std::map::begin() — the
  lexicographically-first driver name, not insertion order — reproduced by
  sorting the JS Map keys (pinned by a test registering "zeta" before "alpha").
- Deviations: the MakePluginHolder/GetImporter C++ template helpers collapse to
  getPlugin calls (no static_pointer_cast); PluginHolder is GC.
- The easy small-file vein is now exhausted (coverage 65%); remaining work is
  medium/large subsystems (ScriptedAnimation 926 loc, Projectile 2715 loc) and
  the partial behavioral files, ported in focused stages.

## 2026-11-14 — round 390: ScriptedAnimation stage 1 (Batch 14)

- Began the wave-6 `ScriptedAnimation` (VVC visual effect) port — the class
  that unblocks VEFObject. Stage 1 (`partial`, ~50%) ports the data shape, the
  phase/VVC flag constants, the CycleType table, LoadAnimationFactory (BAM
  cycle expansion into the 3-phase × 16-orientation grid, PST twins, the
  onset→hold fallback), PrepareAnimation, the configuration setters
  (SetPhase/SetSound/PlayOnce/SetDelay/SetDefaultDuration/SetOrientation/
  SetBlend/SetFade/SetPos/SetEffectOwned), GetCurrentFrame,
  GetSequenceDuration, DrawingRegion and DetachTwin — `verified` behavior with
  11 pins ([batch14-scriptedanimation.test.js](../../packages/engine/test/batch14-scriptedanimation.test.js)).
- Stage 2 (deferred): the VVC stream constructor, Draw / UpdateDrawingState /
  UpdatePhase (need the Game), the sound methods (need PlaybackHandle) and the
  palette methods (need gamedata/GetPalette16). StopSound is a no-op stub until
  the sound layer lands.
- This round marks the shift from the breadth-first small-file pass (which
  reached 65%) to focused staged ports of the larger subsystems.

## 2026-11-14 — round 391: ScriptedAnimation stage 2 (Batch 15)

- Advanced `ScriptedAnimation` to ~80% (`partial`): added the VVC V1.0 parser
  (loadVVC — signature check, field parsing, the 1-indexed sequence fixups,
  sound fallback, BAM expansion via PrepareAnimation), the UpdatePhase timing
  machine (the upstream `goto retry` loop as a for-loop, delay/lightspot/
  duration handling, timestop, freeze-fade), IncrementPhase,
  UpdateDrawingState, Draw (the full transparency-flag → BlitFlags mapping +
  ShaderTint, injected video driver) and a real StopSound — 9 more pins
  ([batch15-scriptedanimation2.test.js](../../packages/engine/test/batch15-scriptedanimation2.test.js)).
- The twin now inherits the injected services (game/videoDriver/time/factory).
- Stage 3 (deferred): UpdateSound (needs the audio playback/settings/spatial
  layer) and the palette methods (need gamedata/GetPalette16/
  SetupGlobalRGBModification). UpdateSound is a no-op stub until then.
- The starttime==0 "unset" sentinel quirks (Animation and ScriptedAnimation)
  are kept verbatim; tests use advancing non-zero clocks.

## 2026-11-14 — round 392: ScriptedAnimation complete (Batch 16)

- Completed `ScriptedAnimation` (`verified`): added UpdateSound (injected audio
  playback/settings/spatial — the audio layer is a host seam), GetPaletteCopy,
  SetPalette (gradient slot), SetFullPalette (ResRef + name/index overloads)
  and AlterPalette — 8 more pins
  ([batch16-scriptedanimation3.test.js](../../packages/engine/test/batch16-scriptedanimation3.test.js)).
  Added Sprite2D.getPalette and the VVC constructor's TranslucentShadows
  dictionary read (injected). ScriptedAnimation now fully unblocks VEFObject.
- Ported the palette-modification slice into its upstream home
  `CharAnimations.js` (`partial`, ~3%): applyMod (the static/pulsing
  TINT/BRIGHTEN/ADD branches) and SetupGlobalRGBModification. Kept the
  dynamic-BRIGHTEN quirk verbatim (r uses `+` while g/b use `*`,
  CharAnimations.cpp:2825–2833). The full creature-animation selection class
  is a later wave.

## 2026-11-14 — round 393: VEFObject (Batch 17)

- Ported `VEFObject` (the composite video effect), `verified` with 11 pins
  ([batch17-vefobject.test.js](<../../packages/engine/test/batch17-vefobject.test.js>)):
  the single-VVC wrap, AddEntry timing math, the 2DA table loader and the
  binary VEF V1.0 loader (ReadEntry), the lazy CreateObjectFromEntry
  fallthrough chain (2DA → VEF → BAM/VVC), UpdateDrawingState cycle gating,
  Draw dispatch, and GetSingleObject/GetSingleObjectUptr. Unblocked by the
  completed ScriptedAnimation.
- Deviations: gamedata (GetScriptedAnimation/Exists/GetResourceStream/
  LoadTable), the Game (GameTime) and core->Time (defaultTicksPerSec) are
  injected. The 2DA loader uses the Table's data columns (the first 2DA
  column is the row name, per the engine Table convention).

## 2026-11-14 — round 394: Projectile stage 1 (Batch 18)

- Began the wave-6 `Projectile` port (the core combat projectile, 2715 loc
  upstream) — stage 1 (`partial`, ~25%): the enums/flags (ProHeights,
  ProjectileState, PSF/PEF/PTF), ConeShape (+SetupCone), TravelData,
  ProjectileExtension, the full .pro data shape, and the simple accessors /
  target geometry (SetCaster, GetHeight, SetupZPos, PointInRadius, InCone,
  FailedIDS, SetGradient, StaticTint, Cleanup) — 13 pins
  ([batch18-projectile.test.js](../../packages/engine/test/batch18-projectile.test.js)).
- Stage 2 (deferred): Setup/Update/MoveTo/NextTarget (path), Draw, Payload,
  EndTravel, CreateAnimations, GetStartOffset, SetupWall. The ProjectileServer,
  Map (area) and game services are injected. GA_BIGBAD (Actor.h:157) is a local
  constant pending the Actor GA flag set.

## 2026-11-14 — round 395: Particles (Batch 19)

- Ported `Particles` (the spark/particle system for snow/rain/explosions/
  fountains), `verified` with 10 pins
  ([batch19-particles.test.js](../../packages/engine/test/batch19-particles.test.js)):
  the phase/type/path/spawn enums, AddNew slot allocation, AddParticles
  spawning, the per-path Update physics (30 FPS gate, fall/rain/flit/expl/
  fount), Draw (point/line/circle/bitmap), and the sprklclr.2da spark colors.
- Deviations: Game (GameTime/ApplyGlobalTint), VideoDriver, gamedata
  (sprklclr) and GetMilliseconds injected; the fragment CharAnimations is
  injected via setBitmap. The dice Roll(3,5,bonus) is expanded inline
  (3×RAND(1,5)+bonus); IE_ANI_CAST (CharAnimations.h:33) is a local constant.
  AddNew copies the Point by value (JS object-identity avoided).

## 2026-11-14 — round 396: LRUCache (Batch 20)

- Ported `LRUCache` (the generic linked-list LRU cache), `verified` with 6
  pins ([batch20-lrucache.test.js](../../packages/engine/test/batch20-lrucache.test.js)):
  SetAt/Lookup, capacity eviction (front oldest, evictionNotice), Touch
  recency, Remove, and the eviction predicate.
- Deviations: the C++ template <T, PRED> becomes a value-accepting setAt + an
  injected predicate (default always evictable); the pointer-linked QueueItem
  becomes object references. The upstream SetAt evicts before checking key
  existence (kept verbatim).

## 2026-11-14 — round 397: OccupancyBitmap (Batch 21)

- Ported `OccupancyBitmap` (the three-level hierarchical occupancy bitmap),
  `verified` with 8 pins
  ([batch21-occupancybitmap.test.js](../../packages/engine/test/batch21-occupancybitmap.test.js)):
  Set/Test/Reset, Clear/ClearRange, and NextSetFrom across l1-word, l2-word and
  l3 boundaries (exercising the de Bruijn CountTrailingZeros).
- Deviations: the C++ template <SLOTS> becomes a constructor argument; uint64_t
  words become BigInt (masked to 64 bits); CountTrailingZeros uses the upstream
  de Bruijn fallback (hardware intrinsics are platform-specific). Upstream
  guards the header with _MSC_VER; the behavior is ported regardless.

## 2026-11-14 — round 398: MapReverb (Batch 22)

- Ported `MapReverb` (Map::MapReverb — the area EAX reverb profile loader),
  `verified` with 6 pins
  ([batch22-mapreverb.test.js](../../packages/engine/test/batch22-mapreverb.test.js)):
  the 26 EFX_REVERB presets, reverbID=0 disable, name→preset selection + decay
  override, the area-type fallback (outside/dungeon/default), and obtainProfile
  (area resref → profile index from reverbs.2da).
- Deviations: gamedata.LoadTable injected; the nested Map::MapReverb becomes a
  standalone class; the macro preset tables become numeric arrays. The audio
  rendering of the properties is the host's (OpenAL/EFX seam). The 2DA loader
  uses data columns (the first 2DA column is the row name).

## 2026-11-14 — round 399: Video/RLE decoders (Batch 23)

- Ported the standalone RLE decoders (`partial`, ~50%): DecodeRLEData (literal
  pixels + colorKey runs, clamped to the buffer) and FindRLEPos (skip to a
  pixel coordinate in the compressed stream) — 7 pins
  ([batch23-rle.test.js](../../packages/engine/test/batch23-rle.test.js)). These
  are the BAM/MOS sprite-decode foundation.
- The RLEIterator (RLE-aware pixel navigation) depends on the PixelIterator
  base (Video/Pixels.h) and lands with that port.
- Deviations: uint8_t* pointers become Uint8Array + index; FindRLEPos returns
  the byte index (the upstream pointer position).

## 2026-11-14 — round 400: IniSpawn data structures (Batch 24)

- Began the wave-5 `IniSpawn` port (INI-driven area spawning) — stage 1
  (`partial`): the CritterEntry (spawn resources, IDS qualifiers, script
  overrides, spawn-point selection), SpawnEntry (critter group + interval) and
  VariableSpec (name/value condition) data shapes — 4 pins
  ([batch24-inispawn.test.js](../../packages/engine/test/batch24-inispawn.test.js)).
- Stage 2 (deferred): the IniSpawn class methods (ReadCreature, SpawnCreature,
  InitialSpawn, ExitSpawn, CheckSpawn, spawn-point selection) which need the
  Map/DataFileMgr/Actor services.

## 2026-11-14 — round 401: IniSpawn stage 2 (Batch 25)

- Advanced `IniSpawn`: added the IniSpawn class shape, GetDiffMode (keyword →
  DiffMode mapping), ParsePointDef ("[x,y:orient]" / "[x,y]" parser) and
  VarHasContext (the "::" context separator) — 3 more pins
  ([batch24-inispawn.test.js](../../packages/engine/test/batch24-inispawn.test.js)).
  The CF_* critter flags are exported.
- Stage 3 (deferred): the spawn pipeline (ReadCreature, SpawnCreature,
  InitialSpawn, ExitSpawn, CheckSpawn, SelectSpawnPoint) which needs the
  Map/DataFileMgr/Actor services and the game variable helpers.

## 2026-11-14 — round 402: IniSpawn stage 3 — SelectSpawnPoint (Batch 26)

- Ported `SelectSpawnPoint` (IniSpawn.cpp:152–208): the 'e' preset no-op, the
  SAFEST_POINT invisible-point search, 'r' random / 'i' indexed / 's' single
  selection, the orientation fallback chain, and the save-point/save-facing
  variable writes — 5 more pins. The map visibility test and game variable
  helpers (checkVariable/setVariable/setPointVariable) are injected.
- **Format detail:** spawn_point definitions use period separators
  (`[x.y:orient]`) so Explode's default comma delimiter splits points without
  breaking the x,y pair (ParsePointDef accepts both `[,.]`).
- Stage 4 (deferred): ReadCreature/ReadSpawnEntry (INI parsing) and the spawn
  pipeline (SpawnCreature/InitialSpawn/ExitSpawn/CheckSpawn).

## 2026-11-14 — round 403: IniSpawn stage 4 — INI-read pipeline (Batch 27)

- Ported the IniSpawn INI-read pipeline: ReadCreature (the full critter section
  parse — time-of-day schedule bits, detail level, spec_var context, quantities,
  cre_file list, spec numeric/name, AI stats, script overrides, death counters
  and flags), ReadSpawnEntry (interval lower bound + critter list),
  PrepareSpawnPoints (point_select mode + spawn-point flags) and AssignScripts
  — 8 more pins ([batch24-inispawn.test.js](../../packages/engine/test/batch24-inispawn.test.js)).
  The DataFileMgr is injected (find/getKeyAsInt/getKeyAsString/getKeyAsBool).
- Expanded the CF_* flag set to the full IniSpawn.h table; DC_GOOD..DC_MURDER
  death-counter indices. The spec parse keeps the numeric "[a.b.c]" vs name
  (CF_CHECK_NAME, Spec filled 255) distinction.
- Remaining: the spawn execution (SpawnCreature/SpawnGroup/InitialSpawn/
  ExitSpawn/CheckSpawn) and the nameless-respawn logic, which need the
  Map/Actor creature-creation services.

## 2026-11-14 — round 404: IniSpawn spawn scheduling + lock/trap infra (Batch 28)

- Completed the IniSpawn spawn scheduling: SpawnGroup (interval + Schedule
  gating, SpawnCount loop, CF_HOLD_POINT point reuse), InitialSpawn (enter
  spawn + LOCALS variables + party relocation), ExitSpawn, CheckSpawn — 5 more
  pins ([batch24-inispawn.test.js](../../packages/engine/test/batch24-inispawn.test.js)).
  SpawnCreature (creature creation) is injected; the nameless-respawn logic
  remains. IniSpawn is now ~95% (header) / ~55% (cpp).
- Also landed (external tool, this tree): the lock/trap infrastructure —
  Actor.luckyRoll (Actor.cpp:10866–10920, the LR_CRITICAL/DAMAGELUCK/NEGATIVE
  luck rules), GSUtils storeHasItemCore/hasItemCore/removeStoreItem
  (GSUtils.cpp:217–408, bag recursion), GameData.getXPBonus
  (GameData.cpp:1019–1038) — pinned by lock-trap-infra.test.js (15 tests).
- The owner codified the simple-files-first selection rule in AGENTS.md
  (r377/r404): pick the simplest unblocked leaf, finish partial stubs before
  new large files, as a closed pick→port→test→record→regenerate loop.

## 2026-11-14 — round 405: StringConversion (Batch 29)

- Ported `StringConversion` (encoding conversion between game byte encodings
  and JS strings), `verified` with 9 pins
  ([batch29-stringconversion.test.js](../../packages/engine/test/batch29-stringconversion.test.js)):
  EncodingStruct, the decode direction (UTF-8/ASCII/ISO-8859-1/TLK widechar),
  MBStringFromString (UTF-8 encode + null truncation), and the reverse
  direction (UTF-8 TextEncoder, latin1 fallback, injected encoder for other
  charsets).
- Deviations: GemRB uses iconv to/from UTF-16; JS strings are already UTF-16,
  so decode is TextDecoder(encoding) and UTF-8 encode is TextEncoder. Non-UTF-8
  encode is injected (the platform adapter owns iconv-equivalent tables); the
  core->TLKEncoding global is injected. TextDecoder has no ASCII label →
  windows-1252 (its superset).

## 2026-11-14 — round 406: SaveGame data shape (Batch 30)

- Ported the `SaveGame` data shape (`partial`): the save-slot fields, inline
  getters, constructor and lazy GetGameDate — 4 pins
  ([batch30-savegame.test.js](../../packages/engine/test/batch30-savegame.test.js)).
- Deviations: the portrait-bmp modification time + date formatting and the
  ResourceManager source registration are injected (the host owns the
  filesystem); Name is already a JS string (StringFromUtf8 collapse).
- Stage 2 (deferred): the resource accessors (GetPortrait/GetPreview/GetGame/
  GetWmap/GetSave) in SaveGameIterator.cpp, which need the ResourceManager.
- PluginLoader.h was surveyed and skipped: it is pure dlopen/Win32 dynamic-
  library glue (ESM imports replace it in JS) — a host seam, not engine behavior.

## 2026-11-14 — round 407: SaveGameAREExtractor (Batch 31)

- Ported `SaveGameAREExtractor` (SAV archive ARE extraction), `verified` with
  6 pins ([batch31-savegameareextractor.test.js](../../packages/engine/test/batch31-savegameareextractor.test.js)):
  the location registry (registerLocation/isRunningSaveGame/updateSaveGame
  rebase), copyRetainedAREs (the SAV entry format: nameLength + name + ".are\0"
  - declen + complen + compressed data, with offset tracking), extractARE/
    extractByEntry and createCacheBlob.
- Added DataStream.writeDword/writeString (the write side of the scalar/string
  API). WriteString writes the string bytes without a terminator (a ResRef's
  end is its strlen); the ".are" extension literal carries its own null.
- Deviations: SaveGame.GetSave, CacheCompressedStream and cache-file creation
  are injected (host owns fs/cache); the ResRefMap becomes a Map (insertion
  order vs the unspecified unordered_map hash order).

## 2026-11-14 — round 408: InterfaceConfig CoreSettings (Batch 32)

- Ported the `InterfaceConfig` data shapes (`partial`): CoreSettings (the
  engine configuration — paths, video/audio, input, gameplay knobs — with the
  upstream defaults), CoreInitializationException and MAX_CD — 5 pins
  ([batch32-interfaceconfig.test.js](../../packages/engine/test/batch32-interfaceconfig.test.js)).
- Deviations: variables_t / InterfaceConfig are StringMap aliases (the C++
  template aliases collapse); CaseSensitive defaults to the non-WIN32 value
  (true); GemRBPath (GemDataPath()) is host-resolved.
- Stage 2 (deferred): the loaders (LoadFromArgs/LoadFromDictionary/LoadFromCFG)
  and SanityCheck in InterfaceConfig.cpp.

## 2026-11-14 — round 409: InterfaceConfig LoadFromDictionary (Batch 33)

- Ported `LoadFromDictionary` (InterfaceConfig.cpp:154–360) — the config-key →
  CoreSettings mapping: CONFIG_INT/STRING/PATH helpers, the MaxPartySize [1,10]
  clamp, GamePath guessing from chitin.key, pathfinder thread auto-detect +
  65535 clamp + main-thread-mode validation, ModPath/CD1..CD6 path lists, and
  the remaining-keys → vars fallthrough — 5 more pins. Added the missed
  CheatFlag field. The filesystem helpers (fileExists/pathJoin/resolveFilePath/
  detectPathfinderThreadsCount) and path-list separator are injected.
- Kept the upstream quirk: ModPath/CD keys use Get (no erase) so they also fall
  through into vars.
- Remaining: LoadFromArgs, LoadFromCFG, SanityCheck.

## 2026-11-14 — round 410: InterfaceConfig complete (Batch 34)

- Completed `InterfaceConfig` (`verified`): LoadFromStream (key=value CFG parse,
  # comments, split on first =), LoadFromCFG (injected reader, throws

  CoreInitializationException when missing), LoadFromArgs (-c/-q/-f/--color/path
  CLI parsing + default-CFG merge) and SanityCheck (version match) — 5 more
  pins. LoadDefaultCFG (platform path search) is injected.
- Fixed CONFIG_INT to cast to the field's type (bool fields become bool, matching
  INT(atoi(...))). Kept the quirk: AbsoluteGemRBPath is set by LoadFromArgs but
  not mapped by LoadFromDictionary, so it falls through into vars.

## 2026-11-14 — round 411: DisplayMessage stage 1 (Batch 35)

- Began `DisplayMessage` (the console/overhead message dispatcher) — stage 1
  (`partial`): GUIColors (27 colors), the markup format strings, GetAllColors/
  GetColorName/GetColor (colors.2da), GetSpeakerColor (the speaker's major
  color with the too-dark clamp), and the display dispatch — 6 pins
  ([batch35-displaymessage.test.js](../../packages/engine/test/batch35-displaymessage.test.js)).
- Deviations: the GUI sink (TextArea/Label), GetPalette16/GetString/GetColor and
  gamedata.LoadTable are injected (the host renders to DOM/canvas per the
  rendering-layer split). GetSpeakerColor returns {name, color} (C++ out-param).
- Stage 2 (deferred): the StrRefs HCStrings table (PST personalized strings)
  and the DisplayConstantString* family.

## 2026-11-14 — round 412: DisplayMessage stage 2 — StrRefs (Batch 36)

- Ported the DisplayMessage StrRefs (the HCStrings verbal-constant table):
  LoadTable (strings.2da + the PST flags column), Get (the PST personalized
  string logic — flags=-1 extraRefs for TNO/Annah, flags 1/2 PC-offset via
  IE_SPECIFIC), GetStringReference/HasStringReference, and the
  DisplayConstantString* family (Value/Name/NameValue/Action/NameString) plus
  the full DisplayStringName (empty-name fallback) — 5 more pins.
- The core->GetString sink is injected; the markup uses the stage-1 format
  helpers. Remaining: DisplayMsgAtLocation/DisplayMsgCentered/
  DisplayRollStringName and the STRING_FLAGS handling.

## 2026-11-14 — round 413: DisplayMessage complete (Batch 37)

- Completed `DisplayMessage` (`verified`): DisplayMsgAtLocation (feedback gate +
  ONSCREEN_TEXT overhead vs console), DisplayMsgCentered (SetDisplayText vs
  console), DisplayRollStringName (EnableRollFeedback gate, fmt::format collapse
  to sequential {} substitution) and EnableRollFeedback — 3 more pins. The
  STRING_FLAGS enum (already in StringMgr) is threaded through getString.
- The full message dispatcher is now ported: GUIColors, markup formats, color/
  speaker lookup, StrRefs HCStrings table, the DisplayConstantString family and
  the location/centered/roll dispatch. GUI sink + core services injected.

## 2026-11-14 — round 414: SaveGame complete (Batch 38)

- Completed `SaveGame` (`verified`): the resource accessors GetPortrait
  (PORTRT{n} bounds + ImageMgr sprite), GetPreview, GetGame/GetSave/GetWmap
  (ResourceManager streams via SClassID IE_GAM/SAV/WMP_CLASS_ID) — 2 more pins.
  The ResourceManager (getResourceHolder/getResourceStream) and WorldMapName
  are injected.

## 2026-11-14 — round 415: IniSpawn complete (Batch 39)

- Completed `IniSpawn` (`verified`): SpawnCreature (the full creature-creation
  path — specvar/DiffCore gate, visibility + area-difficulty gates, script-name
  vs object-count quantity check, creature factory, AI-stat overrides, position/
  orientation, appearance flags + death counters, the seven script slots and
  dialog) and the nameless-respawn logic (SetNamelessDeath/SetNamelessDeathParty/
  RespawnNameless with the PST finale fatal branch) — 5 more pins.
- Added the APP_* appearance flags (Actor.h:200–211) and SCR_* script slots
  (Scriptable.h:33–40). The Map/Actor/game/variable services are injected.
- The full INI-driven area spawn system is now ported.

## 2026-11-14 — round 416: RLE complete — RLEIterator (Batch 40)

- Completed `Video/RLE` (`verified`): the RLEIterator (RLE-aware pixel
  navigation) with the PixelIterator base fields (pos/size/xdir/ydir/pixel)
  inlined and dataPos as a byte index — 4 more pins (position init, forward
  advance + row wrap, colorKey-run traversal, clone). The Direction enum
  (Reverse=-1/Forward=1) is exported.
- **Quirk kept verbatim:** leftward advance over literal pixels infinite-loops
  upstream too (`--pixelsToAdvance` moves away from 0 when negative and
  transQueue is 0); the test exercises forward navigation only.

## 2026-11-14 — round 417: ProjectileServer (Batch 41)

- Ported `ProjectileServer` (the projectile type registry), `verified` with 7
  pins ([batch41-projectileserver.test.js](../../packages/engine/test/batch41-projectileserver.test.js)):
  the gemprjtl/projectl IDS symbol loading (gemrb built-ins override game/mod
  projectiles), areapro.2da explosion resources (254-row cap), PrepareSymbols/
  AddSymbols (MAX_PROJ_IDX 0x1fff guard), GetExplosion (star/empty handling),
  and the lazy PRO-load dispatch with the hardcoded explosion field fill
  (Spread/VVCRes+PAF_VVC/Secondary/SoundRes/AreaSound/APFlags).
- Deviations: core->LoadSymbol, gamedata.LoadTable/GetResourceStream, the
  ProjectileMgr factory and Projectile factory/copy are injected (the concrete
  PRO importer is a plugin); unique_ptr ownership collapses to JS references.

## 2026-11-14 — round 418: Strings/String helpers (Batch 42)

- Ported the `Strings/String.h` helpers (`verified`): FindFirstOf/
  FindFirstNotOf/FindLastNotOf (the reverse-iterator logic translated to
  indices), the RTrim/LTrim/TrimString family, Explode, SubStr, ASCII case
  fold, Count and AsRanges (consecutive-range formatting) — 7 pins
  ([batch42-string.test.js](../../packages/engine/test/batch42-string.test.js)).
- Deviations: String is std::u16string upstream → native JS string; trim
  returns a new string (immutable); npos becomes -1.
- **Quirk kept:** Explode skips leading whitespace per element but keeps
  middle-element trailing whitespace (only the final element is rtrimmed).

## 2026-11-14 — round 419: Sprite2D.cpp methods (Batch 43)

- Advanced `Sprite2D` (`partial`): GetIterator (the MIRRORX/MIRRORY direction
  flip), GetPixel (bounds + iterator advance), HasTransparency (colorkey/alpha
  mask), IsPixelTransparent and LockSprite — 5 pins
  ([batch43-sprite2d.test.js](../../packages/engine/test/batch43-sprite2d.test.js)).
- The concrete pixel iterator is injected via format.makeIterator (the host
  raster seam); the engine-facing behavior (transparency hit-testing, mirror
  flags) is ported.

## 2026-11-14 — round 420: EnumIndex (Batch 44)

- Ported `EnumIndex.h` (`verified`): the enum helper templates collapse to JS —
  enumIndex (clamp to [0, count]), formatAs (identity for numeric enums),
  EnumIterator (a [begin, end) range iterator with distance) and EnumArray (a
  fixed-size array keyed by enum value, with keyIterator) — 4 pins
  ([batch44-enumindex.test.js](../../packages/engine/test/batch44-enumindex.test.js)).
- The C++ SFINAE / under_t machinery has no JS runtime equivalent (numeric
  enums); the template <ENUM, BEGIN, END> becomes constructor args.

## 2026-11-14 — round 421: host-glue reclassification (Batch 45)

- Reclassified three host-glue files `port` → `replaced` (roadmap §0 disposition,
  each with a reason + an exercised boundary contract):
  - `Strings/Iconv.h` — the NetBSD/Sun iconv const-correctness wrappers; replaced
    by TextDecoder/TextEncoder in Strings/StringConversion.js (contract exercised
    by batch29-stringconversion.test.js).
  - `PluginLoader.h` / `PluginLoader.cpp` — dlopen/GetProcAddress/dlclose dynamic-
    library loading; replaced by ES module imports. The PluginDesc/Register
    contract is the ported PluginMgr.register (batch13-pluginmgr.test.js).
- These have no JS runtime equivalent (the platform adapter owns module loading
  and charset conversion); keeping them as `port` would misstate the finish line.

## 2026-11-14 — round 422: ScriptEngine registry (Batch 46)

- Ported the `ScriptEngine` scripting-reference registry (`ScriptEngine.cpp`
  verified, `.h` partial): Register/UnregisterScriptingRef (group + id, duplicate
  rejection), GetScriptingGroup/GetScriptingRef (case-insensitive groups),
  ScriptingRef/ScriptingRefCast, and the RunFunction dispatch — 5 pins
  ([batch46-scriptengine.test.js](../../packages/engine/test/batch46-scriptengine.test.js)).
- Deviations: ScriptingGroup_t is a case-insensitive FixedSizeString → group
  keys lowercased; RunFunction (the Python call) is injected via services. The
  Parameter type-erasure wrapper and the Python interpreter are the host
  scripting seam.

## 2026-11-14 — round 423: MoviePlayer state machine (Batch 47)

- Ported `MoviePlayer` (`partial`): the playback state machine — subtitle
  toggling (SetSubtitles/EnableSubtitles/SubtitlesEnabled), Stop (fade reset),
  the frame timer (timer_start/timer_wait with frameskip accounting), the Play
  decode loop, and MoviePlayerControls key handling ('s' toggles subtitles,
  other keys stop) — 5 pins
  ([batch47-movieplayer.test.js](../../packages/engine/test/batch47-movieplayer.test.js)).
- Deviations: get_current_time is injected (services.getMicroseconds); the
  timer sleep is injected (headless no-op); the blocking Play loop's window/
  buffer management, DecodeFrame (codec) and SubtitleSet rendering are the host
  video seam.

## 2026-11-14 — round 424: CharAnimations.h constants (Batch 48)

- Advanced `CharAnimations.h` (`partial`, stage 2): the AV avatar-table column
  indices, MAX_ANIMS, the AnimCode file-layout codes (ONE_FILE/FOUR_FILES/
  FRAGMENT/NINE_FRAMES/...), PSTCode, armor/weapon/ranged type enums,
  AV_NO_BODY_HEAT/AV_BUFFET_IMMUNITY flags, PaletteType and AvatarStruct
  (one avatars.2da row) — 5 pins
  ([batch48-charanimations.test.js](../../packages/engine/test/batch48-charanimations.test.js)).
- MAX_ANIMS is already exported from Movable.js (same value 19) — the duplicate
  export was dropped. The animation-selection class methods are a later stage.

## 2026-11-14 — round 425: VFS path helpers (Batch 49)

- Ported the `VFS` path-manipulation slice (`partial`): PathDelimiter/
  PathListSeparator (POSIX), PathAppend, PathJoin, PathJoinExt, FixPath
  (collapse consecutive delimiters + drop trailing), ExtractFileFromPath and
  ResolveFilePath (~ expansion with injected home) — 5 pins
  ([batch49-vfs.test.js](../../packages/engine/test/batch49-vfs.test.js)).
- Deviations: path_t → JS string (helpers return new strings); ResolveCase is a
  host no-op. The filesystem operations (FileExists/DirExists/
  FileModificationTime/MakeDirectory/DelTree/HomePath/DirectoryIterator) are the
  platform seam — the @grb/platform-* adapters own them.

## 2026-11-14 — round 426: Video/Pixels data shapes (Batch 50)

- Began `Video/Pixels` (`partial`, stage 1): PixelFormat (the pixel-format
  descriptor — loss/shift/mask fields, Bpp/Depth, ColorKey/HasColorKey/RLE,
  palette) with the Paletted8Bit/RLE8Bit/ARGB32Bit static factories, and
  Pixel24Bit (the little-endian 3-byte pixel with uint32 round-trip) — 4 pins
  ([batch50-pixels.test.js](../../packages/engine/test/batch50-pixels.test.js)).
- Deviations: Holder<Palette> → a palette reference; the C++ multi-constructor
  overloads collapse to a bpp+masks constructor + the static factories.
- Later stages: IPixelIterator/PixelIterator (raster iteration), the RGBBlender
  functors and RGBBlendingPipeline (the host raster seam).

## 2026-11-14 — round 427: Video/Pixels PixelIterator (Batch 51)

- Advanced `Video/Pixels` (stage 2): the PixelIterator raster navigation —
  position init by direction, Advance (row-wrap + pitch arithmetic), Channel
  ((pixel & mask) >> shift), Position and Clone — 3 more pins. The template
  <PIXEL> collapses to a bytes-per-pixel argument; the void* pixel becomes a
  byte index (dataPos).
- Remaining: RGBBlender functors, RGBBlendingPipeline, PixelFormatIterator
  (the host raster seam).

## 2026-11-14 — round 428: Video buffer management (Batch 52)

- Ported the `Video` buffer-management slice (`partial`): BufferFormat
  (DISPLAY/RGBPAL8/RGB555/RGBA8888/YV12), the drawing-buffer stack
  (CreateBuffer/DestroyBuffer/PushDrawingBuffer/PopDrawingBuffer — can't pop the
  last), SetStencilBuffer, and ClippedDrawingRect (screen ∩ buffer ∩ clip, with
  the safe zero-size fallback) — 5 pins
  ([batch52-video.test.js](../../packages/engine/test/batch52-video.test.js)).
- Deviations: NewVideoBuffer is injected; the VideoBufferPtr shared_ptr/deque
  collapses to JS array references. The drawing primitives (DrawRectImp/
  DrawLineImp/...), SwapBuffers and display creation are abstract — the host
  video plugin (platform-web canvas) implements them.

## 2026-11-14 — round 429: FogRenderer data shapes (Batch 53)

- Ported the `FogRenderer` data shapes + coordinate/mask logic (`partial`):
  FogMapData, FogPoint (32px fog cells, fromPoint division + add), the
  FogDirection compass bitmask (N/W/S/E + diagonals), BAM_FLAGS (per-direction
  mirror), OPAQUE_FOG/TRANSPARENT_FOG, ConvertFogPointToScreen and IsUncovered
  (mask getAt) — 5 pins
  ([batch53-fogrenderer.test.js](../../packages/engine/test/batch53-fogrenderer.test.js)).
- Deviations: the Bitmap mask is injected (getAt); EnumArray<Direction, T>
  becomes a plain array indexed by the Direction value. The fog drawing
  (DrawFog/DrawExploredCell/DrawVisibleCell/vertices/smoothing) is the host
  raster seam.

## 2026-11-14 — round 430: GameControl state (Batch 54)

- Ported the `GameControl` state slice (`partial`; GameControlDefs.h verified):
  the DF_* dialogue flags, SK_* scroll bits, ScreenFlags/TargetMode enums,
  SCROLL_* direction bits, the control state (zoom/spell-targeting/mouse), and
  the flag accessors SetTargetMode/SetScreenFlags/SetDialogueFlags/InDialog/
  SetDisplayText — 6 pins
  ([batch54-gamecontrol.test.js](../../packages/engine/test/batch54-gamecontrol.test.js)).
- Deviations: EnumBitset<ScreenFlags> becomes a numeric bitmask; the View base
  (window/cursor) is host-side; SetTargetMode's cursor update is injected. The
  input handling, viewport scrolling, formation drawing and targeting actions
  are the host GUI seam.

## 2026-11-14 — round 431: Pixels PixelFormatIterator (Batch 55)

- Advanced `Video/Pixels` (stage 3): the PixelFormatIterator — InitImp (RLE vs
  plain pixel-iterator dispatch with the reverse-direction start offset),
  ReadRGBA (the mask/shift/loss channel expansion + paletted colorkey
  transparency), WriteRGBA (paletted write unsupported upstream), Advance and
  Position — 3 more pins.
- The channel expansion `(v << loss) + (v >> (8 - 2*loss))` is kept verbatim
  (JS >>> for the unsigned shift). The RGBBlender functors/pipeline remain the
  host raster seam.

## 2026-11-14 — round 432: VFS.cpp reclassified as seam (Batch 56)

- Reclassified `System/VFS.cpp` `port` → `seam`: it is the filesystem
  implementation (opendir/readdir, DirExists/FileExists/FileModificationTime,
  MakeDirectory/DelTree, HomePath/UserProfilePath/GemDataPath/BinaryPath, mmap,
  DirectoryIterator, ResolveCase). These are owned by the @grb/platform-node /
  @grb/platform-web filesystem adapters (packages/platform-node/src/
  filesystem.js), which exercise the boundary contract. The pure path helpers
  (PathAppend/PathJoin/FixPath/ExtractFileFromPath/ResolveFilePath) are already
  ported in System/VFS.js (tracked under VFS.h).
- With this, the only remaining `not-started` port files are the PSTOpcodes and
  IWDOpcodes plugin handlers (IWD/PST-specific effect opcodes).

## 2026-11-14 — round 433: PSTOpcodes stage 1 (Batch 57)

- Began `PSTOpcodes` (`partial`, stage 1): the PST-specific effect opcodes
  fx_bless (0x82), fx_curse (0xcb), fx_embalm (0xce) + buildPstOpcodes
  registration — 5 pins
  ([batch57-pstopcodes.test.js](../../packages/engine/test/batch57-pstopcodes.test.js)).
  They ride the Actor state/stat engine (stateGet/stateSet, STAT_ADD/SUB,
  BASE_ADD) + ToHit/AC HandleFxBonus, following the FXOpcodes handler pattern
  (ctx captured for global reads, 3-arg dispatch kept).
- Kept the non-cumulative state gates (Bless/Curse/Embalm return NOT_APPLIED if
  the state bit is already set) and the embalm healing roll (CasterLevel*2 with
  Parameter2, else Roll(1,6,1)). The remaining ~27 PST handlers land in later
  slices.

## 2026-11-14 — round 434: IWDOpcodes stage 1 (Batch 58)

- Began `IWDOpcodes` (`partial`, stage 1): fx_draw_upon_holy_might (0x84),
  fx_ironskins (0xda, both the ironskins and iwd2-stoneskins branches with the
  CasterLevel*10 cap at 150), fx_cold_damage (0xea), fx_crushing_damage (0xed) +
  buildIwdOpcodes registration — 5 pins
  ([batch58-iwdopcodes.test.js](../../packages/engine/test/batch58-iwdopcodes.test.js)).
  They ride the Actor setSpellState/stat/damage engine, following the FXOpcodes
  handler pattern.
- **Milestone: every `port`-kind file is now started** (zero not-started port
  files). The remaining work is deepening the partial stubs (the opcode-handler
  slices, CharAnimations/Projectile/Actor methods, etc.) to full parity.

## 2026-11-14 — round 435: Sprite2D complete (Batch 59)

- Completed `Sprite2D` (`verified`): SetPalette (non-RLE copies the palette —
  shared palettes are an SDL2 bottleneck; RLE references it), SetColorKey, and
  ConvertFormatTo (the RLE → paletted decode via DecodeRLEData) plus the
  UpdatePalette/UpdateColorKey virtual no-ops — 3 more pins.
- The full sprite is now ported: BlitFlags, data shape, copy, iterator/pixel/
  transparency accessors, lock, and the palette/colorkey/format methods. The
  concrete pixel iterator remains injected via format.makeIterator.

## 2026-11-14 — round 436: Pixels complete — shaders/blenders (Batch 60)

- Completed `Video/Pixels` (`verified`): the shader functions (ShaderTint/
  Greyscale/Sepia/Blend/Additive with the DIV255 fast-division macro), the
  RGBBlender functors (OneMinusSrcA/TintDst/SrcRGBA with the masked-alpha
  adjustment), the SHADER enum and the RGBBlendingPipeline (shader + blender
  composition with the tint shift) — 5 more pins.
- The full pixel layer is now ported: format descriptors, iterators, RGBA
  read/write, and the blending pipeline. The uint8 overflow in ShaderAdditive
  is masked to match the C++ wrap.

## 2026-11-14 — round 437: PSTOpcodes stage 2 (Batch 61)

- Advanced `PSTOpcodes` (stage 2): fx_iron_fist (0xd0, default 3/6 or the packed
  Parameter1 hit/damage bonuses), fx_set_status (0xba, set/cure × permanent/
  timed state branches), fx_move_view (0xcd, viewport scroll via injected
  timer), fx_stop_all_action (0xcf, time stop via injected game) — 3 more pins.
- The game/timer services (getCurrentArea/setMoveViewPort/timeStop) arrive via
  ctx, keeping the 3-arg dispatch faithful.

## 2026-11-14 — round 438: IWDOpcodes stage 2 (Batch 62)

- Advanced `IWDOpcodes` (stage 2): fx_vampiric_touch (0xf1, damage the donor and
  heal the receiver by the returned damage, with the owner/target swap by
  Parameter2), fx_chill_touch (0xec, cold damage + undead panic), and
  fx_chill_touch_panic (0xec iwd2, helpless|stunned vs panic, permanent→base
  state, ENHANCED_EFFECTS portrait icon) — 3 more pins.
- The panic call is optional (target.panic?.) pending the Actor panic port;
  hasFeature arrives via ctx.

## 2026-11-14 — round 439: MoviePlayer complete — SubtitleSet (Batch 63)

- Completed `MoviePlayer` (`verified`): the SubtitleSet base class
  (RenderInBuffer — clear + render the subtitle at/after NextSubtitleFrame with
  center|middle font alignment) and the IE_FONT_ALIGN_CENTER/MIDDLE flags — 1
  more pin. The font/buffer are the host raster seam; subclasses provide frames.
- The full movie player is now ported: state machine, subtitle toggling, frame
  timer, Play loop, key controls, SubtitleSet. The DecodeFrame codec and
  VideoBuffer rendering remain the host video seam.

## 2026-11-14 — round 440: ScriptEngine complete — Parameter (Batch 64)

- Completed `ScriptEngine.h` (`verified`): the Parameter type-erasure wrapper
  collapses to a JS value holder (value/type/isNull/swap/copy — JS is
  dynamically typed), plus the Init/LoadScript/ExecString host-seam delegates
  and the RunFunction params overload — 3 more pins.
- The full scripting-reference registry + parameter layer is now ported; the
  Python interpreter itself remains the host scripting seam (injected).

## 2026-11-14 — round 441: Projectile stage 2 (Batch 65)

- Advanced `Projectile` (stage 2): CalculateExplosionCount (mage/cleric level
  via the caster, fallback max(1, ExplosionCount)), GetTravelPos/GetShadowPos
  (animation frame index accessors), SetFrames, and the PAF projectile-area
  flag enum (VISIBLE/INANIMATE/TRIGGER/.../LEV_MAGE/LEV_CLERIC/CONE/DELAY) — 2
  more pins.
- The area/actor services (getActorByGlobalID/getMageLevel/getClericLevel) are
  injected. Setup/Update/MoveTo/Draw/Payload remain later stages.

## 2026-11-14 — round 442: CharAnimations class accessors (Batch 66)

- Advanced `CharAnimations`: the avatar-row accessors (GetAnimationID/
  CircleSize/PaletteType/AnimType/Size/BloodColor/Flags/WalkSound/
  WalkSoundCount/MaybeOverrideStance with the ~0u no-row sentinel) and
  SetArmourLevel (PST ghost forces level 0), SetRangedType (clamp 0–2),
  SetWeaponType (the TWENTYTWO prefix-exists check) — 4 more pins.
- The gamedata.Exists check is injected; DropAnims is a host-raster stub. The
  animation loading / palette setup / drawing remain later stages.

## 2026-11-14 — round 443: GameControl methods (Batch 67)

- Advanced `GameControl`: SetTracker (trackerID/distance), ClearMouseState,
  GameMousePos (viewport.origin + ConvertPointFromScreen), Viewport,
  ToggleAlwaysRun (dictionary write), SetCutSceneMode (Cutscene screen-flag
  set/clear + cursor feedback) — 3 more pins. The constructor now takes injected
  services (convertPointFromScreen/setDictionary/setCursorFeedback).
- The input handling, viewport scrolling, formation drawing and targeting
  actions remain the host GUI seam.

## 2026-11-14 — round 444: Video display/clip/fullscreen methods (Batch 68)

- Advanced `Video`: CreateDisplay (bpp/screenSize + driver-display seam +
  fullscreen), SetScreenClip (screen-size default, intersect vs replace),
  ToggleFullscreenMode/SetFullscreenMode/GetFullscreenMode, SetEventMgr,
  DestroyBuffers — 3 more pins. The driver display / fullscreen / drawing
  primitives remain the host video seam (injected).

## 2026-11-14 — round 445: PSTOpcodes stage 3 (Batch 69)

- Advanced `PSTOpcodes` (stage 3): fx_retreat_from (0x6e, backs-away one-shot vs
  walk/run with IF_RUNNING, default distance 100) and fx_transfer_hp (0xc0,
  blood-bridge HP swap for Parameter2=2 and the donor→receiver transfer capped
  by the receiver's missing HP, variable-level drain) — 2 more pins.
- The getCasterObject service arrives via ctx; runAwayFrom/newBase ride the
  Movable/Actor engine; setRunFlags is optional pending the Actor port.

## 2026-11-14 — round 446: IWDOpcodes stage 3 (Batch 70)

- Advanced `IWDOpcodes` (stage 3): HandleSaveBoni (the iwd2 fortitude/reflex/
  will + 2ed breath/spell save bonus via the HandleBonus reverse-tohit helper)
  and fx_recitation (0xf9, good/bad spell-state + extstate + ToHit/save boni) /
  fx_recitation_bad (0xfa) — 2 more pins.
- HandleBonus is reimplemented locally (it is private to the FXOpcodes slice);
  the reverse-tohit feature arrives via ctx.hasFeature.

## 2026-11-14 — round 447: FogRenderer DrawFog (Batch 71)

- Advanced `FogRenderer`: DrawFog — the fog cell iteration with horizontal
  coalescing of unexplored (opaque) and shrouded (transparent) cells, the
  start/end clamp to the fog size, and the p0 screen origin — 3 more pins.
- The cell drawing (FillFog/DrawVisibleCell/DrawExploredCell/DrawVPBorders) is
  the host raster seam (stubs); the iteration/coalescing logic is engine behavior.

## 2026-11-14 — round 448: Projectile stage 3 (Batch 72)

- Advanced `Projectile` (stage 3): IsStillIntact, HasBeenHitRecently (the
  line/wall hit-recency threshold with the half-delay for lines), NextTarget
  (the travel-path replan with the NO_TRAVEL/LINE branches and GL_REBOUND/
  GL_PASS flags), and SetTarget (Point + global-ID overloads, fake target,
  missing-target expiry) — 3 more pins.
- The area.getLinePath/getActorByGlobalID services are injected; the
  PEF_CONTINUE range projection and line-source reorientation are deferred.

## 2026-11-14 — round 449: CharAnimations part counts + colors (Batch 73)

- Advanced `CharAnimations`: GetActorPartCount (the animation-type part counts —
  dragon 9 / wyvern 4 / ankheg 2 / PST-ghost star-prefix scan), GetTotalPartCount
  (the weapon/equipment offsets), and SetColors (all 8 palette types) — 4 more
  pins. SetupColors is a host-palette stub; the animation loading / drawing
  remain later stages.

## 2026-11-14 — round 450: IWDOpcodes stage 4 (Batch 74)

- Advanced `IWDOpcodes` (stage 4): fx_remove_effects (0xfe, the equipped/limited/
  all timing branches via fxqueue.RemoveAllEffects) and fx_fade_rgb (0xe8, the
  ADD color-mod with the speed from Parameter2's high byte and Color.fromBGRA)
  — 2 more pins.

## 2026-11-14 — round 451: PSTOpcodes stage 4 (Batch 75)

- Advanced `PSTOpcodes` (stage 4): fx_flash_screen (0xc2, the window-manager
  fade color from Parameter1's little-endian bytes + SetFadeFromColor(2)) and
  fx_special_effect (0xc4, the ADDER/BALL/RDEAD projectile-spell cast with the
  spell-resref save/restore) — 2 more pins. The window-manager/timer and
  directlyCastSpell services are injected.

## 2026-11-14 — round 452: GameControl actor/overhead accessors (Batch 76)

- Advanced `GameControl`: CurrentArea (injected), GetLastActor (the area lookup
  by lastActorID), GetOverheadOffset (the actor's overhead height offset), and
  IsAnimated/IsDisabled — 2 more pins. The input handling, viewport scrolling,
  formation drawing and targeting actions remain the host GUI seam.

## 2026-11-14 — round 453: Projectile travel state machine (Batch 77)

- Advanced `Projectile` (stage 4): EndTravel (trigger vs exploding vs expired)
  and GetNextTravelState (the DELAY countdown, travelling→HIT payload, freeze,
  fade tint decrement, extension→endTravel), plus the PEF_DELAY flag and the
  StopSound/UpdateSound/ApplyDefault/Payload stubs — 3 more pins.
- The sound/payload/default-spell are host/later-stage seams; the travel state
  machine is engine behavior.

## 2026-11-14 — round 454: Video color flags + pixel sum (Batch 78)

- Advanced `Video`: ApplyFlagsForColor (the HALFTRANS→128 / COLOR_MOD→MOD flag
  handling with the handled-flag clearing) and SpriteGetPixelSum (the
  gamma-correct averaged downscale over a ratio block, with identity gamma
  tables the driver overrides) — 2 more pins.
- The drawing primitives / SwapBuffers / display driver remain the host video
  seam.

## 2026-11-14 — round 455: IWDOpcodes lich_touch (Batch 79)

- Advanced `IWDOpcodes` (stage 5): fx_lich_touch (0xfb, undead immunity, the
  DICE_ROLL cold damage, and the conversion to a hold-creature effect with
  PrepareDuration) — 1 more pin. The roll/resolveEffect/getGameTime services
  arrive via ctx.

## 2026-11-14 — round 456: PSTOpcodes prayer (Batch 80)

- Advanced `PSTOpcodes` (stage 5): fx_prayer (0xcc, the alignment-based
  bless/curse applied to all actors in range — the running type toggle that
  flips on each evil actor, kept verbatim) and fx_hostile_image (0xd1, the
  upstream not-implemented stub) — 2 more pins. The createEffect/applyEffect
  services arrive via ctx.

## 2026-11-14 — round 457: CharAnimations color mods (Batch 81)

- Advanced `CharAnimations`: CheckColorMod (expire the finished global/per-part
  color mods, mark the change flags, clear lockPalette), the GlobalColorMod/
  ColorMods/change/lockPalette state, and the StancePrefix/CyclePrefix/
  CycleOffset tables — 3 more pins. The animation loading / palette setup /
  drawing remain later stages.

## 2026-11-14 — round 458: IWDOpcodes blinding_orb (Batch 82)

- Advanced `IWDOpcodes` (stage 6): fx_blinding_orb (0xfc, undead double damage,
  the EE-fortitude vs spell saving throw, half damage on save, and the
  conversion to a blind effect with a 1d6 duration) — 1 more pin. The
  getSavingThrow/resolveEffect/roll/getGameTime services arrive via ctx/target.

## 2026-11-14 — round 459: PSTOpcodes jumble_curse (Batch 83)

- Advanced `PSTOpcodes` (stage 6): fx_jumble_curse (0xd3, the dead-state gate,
  the every-75th-refresh hiccup with the PST_HICCUP strref fallback, and the
  dead-magic / 100% mage/priest/innate spell-failure stats) — 1 more pin. The
  getGame/getString services arrive via ctx.

## 2026-11-14 — round 460: PSTOpcodes speak_with_dead + detect_evil (Batch 84)

- Advanced `PSTOpcodes` (stage 7): fx_speak_with_dead (0xd4, the dead-state gate
  and the duration countdown that clears the Speak_with_Dead global at 1) and
  fx_detect_evil (0xd2, the 50+25/level duration fix capped at 300, and the
  periodic Color:BriefRGB pulse in range via AffectAllInRange) — 2 more pins.
  The setVariable/convertTiming/affectAllInRange services arrive via ctx.

## 2026-11-14 — round 461: Projectile CalculateTargetFlag (Batch 85)

- Advanced `Projectile` (stage 5): CalculateTargetFlag — the GA target-selection
  mask (NO_DEAD/NO_UNSCHEDULED base, the NO_WALL/INANIMATE/ENEMY/PARTY/TARGET
  branches, APF_INVERT_TARGET, and the neutral-caster "everyone an enemy"
  special case) — 2 more pins. Reused the existing GA enum from ie_stats.js
  (added PAF_NO_WALL); the area.getScriptableByGlobalID service is injected.

## 2026-11-14 — round 462: IWDOpcodes ac_vs_damage_type (Batch 86)

- Advanced `IWDOpcodes` (stage 7): fx_ac_vs_damage_type_modifier_iwd2 (0x00,
  the discrete AC-by-damage-type branches — generic HandleFxBonus, armor/
  deflection/shield bonuses, and the crushing/piercing/slashing/missile stat
  mods via HandleBonus) — 1 more pin.

## 2026-11-14 — round 463: Projectile CheckTrigger (Batch 87)

- Advanced `Projectile` (stage 6): CheckTrigger — the radius overlap check
  (walls use the wall polygon PointIn, others the actor list), the
  AWAITING_TRIGGER→EXPLODING transition with the wall/extension delay, the
  DELAYED explosion revoke, and the TRIGGER_D animation-frame-30 gate — 2 more
  pins. Added PAF_TRIGGER_D; area.getAllActorsInRadius is injected.

## 2026-11-14 — round 464: PSTOpcodes play_bam_blended (Batch 88)

- Advanced `PSTOpcodes` (stage 8): fx_play_bam_blended (0xbb, the blended BAM
  VVC — SetBlend, the palette tint via SetRGBMod, play-once vs default
  duration, and the area-VVC vs target-attach with the twin detach) and the
  SetRGBMod static-tint helper — 1 more pin. The getScriptedAnimation service
  arrives via ctx.

## 2026-11-14 — round 465: PSTOpcodes play_bam_not_blended (Batch 89)

- Advanced `PSTOpcodes` (stage 9): fx_play_bam_not_blended (0xbc-0xbf, the
  non-blended BAM VVC — per-pixel/per-surface transparency modes, the
  foreground/background/both Z/Y offset modes, play-once vs duration, and the
  sticky-target vs area-VVC attach with random placement) — 1 more pin
  (registered for PlayBAM2-5). The randWord service arrives via ctx.

## 2026-11-14 — round 466: PSTOpcodes change_background + multiple_vvc (Batch 90)

- Advanced `PSTOpcodes` (stage 10): fx_change_background (0xc7, the gemrb-specific
  map background swap) and fx_multiple_vvc (0xc5, the gemrb-specific VEF overlay
  attach) — 2 more pins. The getVEFObject service and the game's current-area
  accessor arrive via ctx. Only the complex overlay/tint_screen remain.

## 2026-11-14 — round 467: IWDOpcodes summoning (Batch 91)

- Advanced `IWDOpcodes` (stage 8): fx_animate_dead (0xf3, the ADEAD/ADEADL 2da
  summon with the no-target/no-area gates) and fx_summon_monster2 (0xf6, the
  11-entry summon_monster 2da with the out-of-range reset) — 2 more pins. The
  getResRefFrom2DA/createUnsummonEffect/summonCreature services arrive via ctx.

## 2026-11-14 — round 468: IWDOpcodes more summoning (Batch 92)

- Advanced `IWDOpcodes` (stage 9): fx_iwd_monster_summoning (0xf0, the 13-entry
  iwd_monster 2da) and fx_summon_shadow_monster (0xf8, the 3-entry shadow
  monster 2da) — 1 more pin. Both reuse the summonCreature service via ctx.

## 2026-11-14 — round 469: IWDOpcodes burning_blood (Batch 93)

- Advanced `IWDOpcodes` (stage 10): fx_burning_blood (0xf7 iwd, the fire/ice
  blood damage + berserk check) and fx_burning_blood2 (0xf7 how/iwd2, the
  round-tick timing + Parameter1 counter + dice damage) — 2 more pins. The
  roundSec service arrives via ctx.

## 2026-11-14 — round 470: IWDOpcodes salamander_aura (Batch 94)

- Advanced `IWDOpcodes` (stage 11): fx_salamander_aura (0xff, the periodic
  fire/ice/electric/acid area damage aura — round-tick timing, the 20-foot
  personal-distance filter, 100%-resistance immunity, and the Damage opcode
  applied to each victim) — 1 more pin. The createEffect/applyEffect services
  arrive via ctx; personalDistance is reused from Core.

## 2026-11-14 — round 471: IWDOpcodes gaze/aura (Batch 95)

- Advanced `IWDOpcodes` (stage 12): fx_umberhulk_gaze (0x100, the confusion gaze
  with the golem/umber-hulk/minotaur/blind immunity checks and the
  confusion+spell-protection effect pair) and fx_zombielord_aura (0x101, the
  eye-of-the-mind dispel ABORT branch and the fear aura) — 2 more pins. The
  checkIWDTargeting/createEffectCopy services arrive via ctx.

## 2026-11-14 — round 472: IWDOpcodes seven eyes (Batch 96)

- Advanced `IWDOpcodes` (stage 13): fx_avatar_removal (0x104, the avatar-removal
  base stat + UseAsLibrary resave gate), fx_remove_seven_eyes (0x113, removes
  all 7 eye spells + clears the ext-state), and the 7 eye handlers
  (0x10c-0x112, uniform set-spell-state/set-ext-bit/learn-spell via an
  eyeHandler factory) — 9 more pins. Added BASE_SET + LS_MEMO; the
  useAsLibrary service arrives via ctx.

## 2026-11-14 — round 473: IWDOpcodes skill modifiers (Batch 97)

- Advanced `IWDOpcodes` (stage 14): the 8 IWD2 skill modifiers (0x12a-0x131 —
  use-magic-device/animal-empathy/bluff/concentration/diplomacy/intimidate/
  search/spellcraft), all uniform STAT_MOD→NewStat via a skillHandler factory
  — 8 more pins. Added the STAT_MOD macro.

## 2026-11-14 — round 474: IWDOpcodes status effects (Batch 98)

- Advanced `IWDOpcodes` (stage 15): fx_suppress_hp (0x11a, the NOHPINFO spell
  state + NO_HP ext-state), fx_hopelessness (0x400, blood-rage immunity +
  helpless state + portrait icon), fx_nausea (0x404, the once-only helpless
  effect + helpless/sleep states), and fx_enfeeblement (0x405, the -15 STR
  drain) — 4 more pins.

## 2026-11-14 — round 475: IWDOpcodes shields (Batch 99)

- Advanced `IWDOpcodes` (stage 16): fx_fireshield (0x406, fire/ice overlay +
  the CastSpellOnCondition hit payload), fx_death_ward (0x407), fx_barkskin
  (0x415, the level-scaled 3/4/5 AC bonus + EE gradient), and
  fx_free_action_iwd2 (0x418, the EE color-mod) — 4 more pins. Imported OV.

## 2026-11-14 — round 476: IWDOpcodes holy power (Batch 100)

- Advanced `IWDOpcodes` (stage 17): fx_holy_power (0x408, the +4 damage bonus +
  EE color-mod), fx_righteous_wrath (0x409, the allied/same-alignment spell
  states + EE color-mod), and fx_slippery_mind (0x445, the charm dispel) — 3
  more pins.

## 2026-11-14 — round 477: IWDOpcodes bane/smite (Batch 101)

- Advanced `IWDOpcodes` (stage 18): fx_bane (0x452, the bless-reverse to-hit/
  morale penalty + bless dispel), fx_lower_resistance (0x451, the four
  magic-resistance drain modes with the 50-cap), and fx_smite_evil (0x446, the
  paladin CHR to-hit + level damage bonus) — 3 more pins.

## 2026-11-14 — round 478: IWDOpcodes bleeding (Batch 102)

- Advanced `IWDOpcodes` (stage 19): fx_unconsciousness (0x419, the helpless/
  sleep states + NOAWAKE spell state) and fx_bleeding_wounds (0x416, the
  per-round/per-second/1-hp-per-N-seconds poison damage modes with the tick
  gate) — 2 more pins. Added the defaultTicksPerSec service.

## 2026-11-14 — round 479: Projectile Update state machine (Batch 103)

- Advanced `Projectile` (stage 7): MoveTo (the origin/pos/destination setup with
  the casting-glow offset skipped for iterators), UpdateChildren (prune expired
  children), and Update (the per-tick state machine — NEW→TRAVELLING, freeze/
  timestop gates, target re-path, and the travel/trigger/explosion/burning-down
  branches) — 3 more pins. Setup/DoStep/GetNextExplosionState/GetStartOffset are
  later-stage stubs; isFreezed/getGame arrive via ctx.

## 2026-11-14 — round 480: CharAnimations GetAnimation (Batch 104)

- Advanced `CharAnimations`: GetAnimation — the PST stance substitution
  (stand/ghost/animation_2/3), the cycle-sequencing autoSwitchOnEnd logic
  (sleep/die→twitch, attack→ready, emerge→awake), the TWO_PIECE hide case, and
  the twitch lastFrameOnly gate — 3 more pins. Added the Stance enum and fixed
  AvatarStruct.StanceOverride to identity (upstream CharAnimations.cpp:81
  initializes StanceOverride[j]=j; the prior fill(0) was a porting bug). The
  animation resource loading remains the host raster seam.

## 2026-11-14 — round 481: GameControl hover/scale (Batch 105)

- Advanced `GameControl`: SetLastActor (the over-state toggle on the old/new
  actor), IsOverLastActor (viewport-offset hit test), GetHoverObject (last
  actor or overMe), SetDialogueFlags, SetDisplayText, ToggleAlwaysRun, and
  Get/SetScalePercent (the 25-160 clamp and zoom-level math) — 7 more pins.
  The setIgnoreEvents/setDictionary/scaleViewport services arrive via services.

## 2026-11-14 — round 482: resource importers triage (Batch 106)

- Owner decision: of the 16 not-started parser/importer files, port the small
  data parsers into `packages/core` and seam the native-media ones.
- Reclassified to `seam` (browser handles natively, no JS codec/rasterizer port):
  OGGReader (decodeAudioData), TTFImporter/Freetype/TTFFont/TTFFontManager (CSS
  fonts), MUSImporter (host synth) — 10 files.
- Ported `INIImporter` → `packages/core/src/formats/ini.js` (KeyValueGroup +
  IniFile, the empty-section drop quirk kept verbatim, atoi/atof/bool GetAs
  semantics) — 8 pins.
- Ported `WAVReader` header → `packages/core/src/formats/wav.js` (RIFF/fmt/data
  parse, fact-chunk skip, PCM-only; the RawPCMReader sample loops are a host
  audio seam) — 3 pins.
- PVRZImporter remains for a later round. The engine behavioral core (port-kind)
  still has 0 not-started; parity work continues on the partial stubs.

## 2026-11-14 — round 483: PVRZImporter (Batch 107)

- Ported `PVRZImporter` → `packages/core/src/formats/pvrz.js`: the PVRv3 header
  parse (LE/BE signature, DXT1/DXT5 format, h-before-w dimensions, the
  depth/faces/surfaces/mipmaps==1 checks, metadata skip) and the DXT1/DXT5
  block decode to ARGB32 (RGB565 palette extraction, the 2/3-1/3 color
  interpolation, DXT1 1-bit alpha, DXT5 8-value alpha block, and the 4x4
  GetBlockPixelMask for sub-region reads) — 6 pins. The zlib DecompressStream
  path is injected (`inflate`). This completes the 6 small data-parser ports;
  all 16 former not-started importers are now ported (6) or seamed (10).

## 2026-11-14 — round 484: IWDOpcodes protection/faith (Batch 108)

- Advanced `IWDOpcodes` (stage 20): fx_cutscene (0x121, the GEM_ACTIVE game
  local), fx_protection_from_evil (0x401, +2 saves/deflection), and
  fx_armor_of_faith (0x403, the 12-stat all-type damage resistance with the
  Parameter1→1 default) — 3 more pins. The getGame service arrives via ctx.

## 2026-11-14 — round 485: Projectile explosion sequencing (Batch 109)

- Advanced `Projectile` (stage 8): GetNextExplosionState — the explosion-delay
  countdown (with the line-scorcher throttled LineTarget), the explosion-count
  decrement, the EXPLODING→EXPLODING_AGAIN phase transition, the wall
  burning-down on duration expiry, and the delay re-arm — 3 more pins.
  LineTarget/SpawnFragments/SpawnChildren/InitExplodingPhase1 are later-stage
  stubs; getGameTime/playAreaSound arrive via ctx.

## 2026-11-14 — round 486: Spellbook core (Batch 110)

- Found `Spellbook.js` was a bare 8-line stub (wave-1 gap). Ported the core:
  the CREKnownSpell/CREMemorizedSpell/CRESpellMemorization data structures, the
  HS_DEPLETE/LS_*/LSR_* constants and spell-type enums, the spells[type][level]
  page bookkeeping (AddSpellMemorization gap-fill, GetSpellMemorization
  get-or-create), and KnowSpell/HaveSpell/CountSpells/MemorizeSpell/
  UnmemorizeSpell/DepleteSpell/DepleteLevel/RemoveSpell with the sorcerer
  depletion and innate slot handling — 10 pins.
- The spellid→type lookup (GetType/alltypes), ORDERED_KNOWN_SPELLS name
  ordering, and LearnSpell/BonusSpells remain later stages.

## 2026-11-14 — round 487: Spellbook learning/slots (Batch 111)

- Advanced `Spellbook`: LearnSpell (the non-IWD2 spelltypes mapping + the IWD2
  single-bit clsmsk / injected FindSpellType path with the idempotent
  already-known memo), BonusSpells (the mxsplwis-style per-level slot boni that
  don't unlock new levels), ClearBonus, and Set/GetMemorizableSpellsCount (the
  base/bonus slot delta preservation) — 3 more pins. The getBonusSpells/
  findSpellType services arrive via services.

## 2026-11-14 — round 488: Spellbook spellid lookup (Batch 112)

- Advanced `Spellbook`: the GetType spellid→book-type mapping (the non-IWD2
  sections table and the IWD2 divine/arcane multi-book alltypes lookup) and the
  spellid-based KnowSpell/HaveSpell/RemoveSpell overloads (with the resref
  numeric-suffix atoi match and sorcerer depletion) — 3 more pins. Added the
  IWD2 spell-type enum constants.

## 2026-11-14 — round 489: Spellbook spellinfo (Batch 113)

- Advanced `Spellbook`: the SpellExtHeader structure and the spellinfo list —
  ClearSpellInfo, FindSpellInfo, AddSpellInfo (the ext-header RequiredLevel
  selection + duplicate count), GenerateSpellInfo (from non-depleted memorized
  spells), and GetSpellInfo/GetSpellInfoSize (the type-mask iteration) — 3 more
  pins. The getSpell service arrives via services.

## 2026-11-14 — round 490: Spellbook CopyFrom (Batch 114)

- Advanced `Spellbook`: CopyFrom (the simulacrum spellbook clone with the
  SpecialSpell.NoClone exclusion and sorcerer-flag copy) and SetCustomSpellInfo
  (the custom-data path and the known-spells fallback that skips the spell
  itself) — 2 more pins. The getSpecialSpell service arrives via services.

## 2026-11-14 — round 491: EffectQueue query family (Batch 115)

- Advanced `EffectQueue`: the remaining Has* query family —
  HasEffectWithResource/Power/Source (ref-resolving wrappers),
  HasOpcodeWithPower (the >= power match), HasSource, HasOpcodeWithSource (with
  the sourceFx self-skip), HasHostileEffects (SF_HOSTILE), and
  HasAnyDispellableEffect (FX_CAN_DISPEL) — plus CreateUnsummonEffect (the
  INSTANT_LIMITED gate, DELAY_PERMANENT retarget, SPGFLSH1 default resource,
  and ABSOLUTE duration unprepare) — 5 more pins.

## 2026-11-14 — round 492: EffectQueue dispel/area (Batch 116)

- Advanced `EffectQueue`: RollDispelChance (the 50% base with +5%/-10% per
  level differential and the 1%/100% roll clamps), DispelEffects (the
  FX_CAN_DISPEL filter + dispeller self-skip), and AffectAllInRange (the
  range/IDS/line-of-sight actor iteration with the except skip) — 3 more pins.
  Reused withinRange/matchIds; the roll service arrives via svc.

## 2026-11-14 — round 493: Game selection/XP (Batch 117)

- Advanced `Game`: GetSelectedPCSingle (the alive filter), OnlyNPCsSelected
  (the IE_SEX < SEX_BOTH PC check), AnyPCInCombat (the combat-counter gate),
  SetReputation (the 0-200 clamp + PC base sync), GetXPFromCR (the moncrate.2da
  average-level lookup with the halving tweak), and ShareXP (the SX_DIVIDE/
  SX_CR resolution + dead-PC skip) — 6 more pins. Added the selected/
  selectedSingle/crtable fields and MAX_CRLEVEL; reused the existing SX enum.

## 2026-11-14 — round 494: Map queries (Batch 118)

- Advanced `AreaMap`: GetSize, HasActor, CountSummons (the ValidTarget + IE_SEX
  filter), GetProjectileCount, IsProjectileUnique, MapNoteAtPoint (the radius
  search), MarkVisited (the AREA_VISITED_VAR global), and GetActorByResource
  (the script-name prefix match) — 5 more pins. Added the projectiles/mapnotes
  fields.

## 2026-11-14 — round 495: Actor getters (Batch 119)

- Advanced `Actor`: GetHighestLevel (the max of the three warrior levels),
  GetSubRace (the IWD2 race/subrace mangling), GetCGGender (the illusionary
  puppet-master gender lookup), and GetSkillStat (the IWD2 skill→stat table) —
  4 more pins. The class/kit/caster-level table getters remain later stages.

## 2026-11-14 — round 496: Actor caster levels (Batch 120)

- Advanced `Actor`: GetBaseCasterLevel (the priest cleric→druid→paladin→ranger→
  shaman and wizard mage→sorcerer→bard resolution with the average-level
  fallback), CastingLevelBonus (the cleric/mage/innate bonus arms), and
  GetCasterLevel (base + bonus) — 3 more pins. The class-level accessors arrive
  via services; imported IE_SPL from Spell.js.

## 2026-11-14 — round 497: Actor armor/spell-failure + SS-constant fix (Batch 121)

- Advanced `Actor`: GetStars (the PROFS_MASK + STYLE_STAR_MAX cap),
  GetArmorWeightClass (the IWD2 armor-penalty bands), and GetSpellFailure (the
  domination/deaf maluses + the ArmoredArcana-feat armor reduction) — 3 pins.
- **Bug fix:** the IWD opcode handlers referenced spell-state constants as
  `PI.SS_*`, but those live in `OpcodeParams`, not `PI` (they were `undefined`,
  silently disabling the spell-state guards). Switched all 35 IWDOpcodes
  references and the Actor spell-failure checks to `OpcodeParams.SS_*` and
  corrected the test assertions; the guards now actually fire.

## 2026-11-14 — round 498: Game party management (Batch 122)

- Advanced `Game`: DelPC (the slot removal + deselect), ReversePCs (the party-
  order inversion), SwapPCs (the InParty slot swap via FindPlayer),
  SelectPCSingle, and MovePCs (the whole-party area transfer) — 5 more pins.

## 2026-11-14 — round 499: Map area queries (Batch 123)

- Advanced `AreaMap`: GetActorsInRect (the ValidTarget + point-inside/over
  filter) and GetAllActorsInRadius (the within-range + ValidTarget + GA_NO_LOS
  line-of-sight iteration) — 2 more pins. Imported withinRange from Core.

## 2026-11-14 — round 500: EffectQueue saved effects (Batch 124)

- Advanced `EffectQueue`: GetSavedEffectsCount and GetNextSavedEffect (the
  Persistent(gameTime) filter for save-game serialization, iterator-style
  scan) and GetEffectOrder (the 1-based live-effect position of a given
  effect) — 3 more pins.

## 2026-11-14 — round 501: Actor elevation/script/dialog (Batch 125)

- Advanced `Actor`: GetElevation (the area height lookup), GetScript (the
  none/empty/skipNone handling), and GetDialog (the evil-EA and NOINT-busy
  gates) — 3 more pins.

## 2026-11-14 — round 502: Actor attacks per round (Batch 126)

- Advanced `Actor`: GetNumberOfAttacks — the IWD2 base-APR + dual-wield offhand
  - disease slow/contagion penalties + haste bonus, and the non-IWD2 base +
    monk fist bonus — 1 more pin. Actor crosses 50%.

## 2026-11-14 — round 503: Game join/leave party (Batch 127)

- Advanced `Game`: JoinParty (the explore flag, JP_INITPOS/JP_JOIN/JP_SELECT
  arms, NPC-roster removal, InParty assignment) and LeaveParty (the deselect,
  slot removal, InParty renumbering, and move to the NPC roster) — 2 more
  pins. Added the JP_* flag constants; the kit/portrait/quickslot refreshes
  arrive via optional actor/service hooks.

## 2026-11-14 — round 504: Actor ability AC bonuses (Batch 128)

- Advanced `Actor`: GetDexterityAC (the non-IWD2 dex-table bonus and the IWD2
  ability bonus with the 8-spell-failure armor cap + blindness negation) and
  GetWisdomAC (the monk wisdom bonus, negated by armor) — 2 more pins.

## 2026-11-14 — round 505: Map scriptables/edge queries (Batch 129)

- Advanced `AreaMap`: GetScriptablesInRect (the feet→pixels expanded rect over
  doors/containers/infopoints BBoxes) and WhichEdge (the travel-region
  world-map edge via the diagonal split) — 2 more pins. Imported Region/
  feet2Pixels/WMPDirection.

## 2026-11-14 — round 506: Actor to-hit ability bonus (Batch 130)

- Advanced `Actor`: GetTHAbilityBonus — the strength bonus (IWD2 ability vs
  BG strength table), the melee weapon-finesse dex/str non-cumulative pick, the
  ranged dex-only arm, and the IWD2 modal-feat (expertise/powerattack) penalty
  with the sign flip — 1 more pin. Added the WEAPON_* style/usage flag
  constants.

## 2026-11-14 — round 507: Actor to-hit roll (Batch 131)

- Advanced `Actor`: GetToHit — the dual-wield hand bonus, ability/armor/shield
  boni, the melee/fist/ranged style stat, the +4-vs-ranged-target and
  melee-penalty and racial-enemy and vs-creature effect arms, the close-quarter
  ranged penalty, the ReverseToHit sign flip, and the rapid-shot full-BAB
  attack — 1 more pin. Added WEAPON_FIST/WEAPON_LEFTHAND and imported
  withinPersonalRange.

## 2026-11-14 — round 508: Actor melee/racial bonuses (Batch 132)

- Advanced `Actor`: MeleePenalty (the monk exemption + unarmed -4) and
  GetRacialEnemyBonus (the BG +4 and the IWD2 (ranger-level+4)/5 with the
  seven-slot secondary hated-race progression) — 2 more pins. These fill the
  target-relative arms GetToHit calls.

## 2026-11-14 — round 509: Actor armor skill penalty (Batch 133)

- Advanced `Actor`: GetArmorSkillPenalty — the IWD2 armor check penalty with
  the weight-class proficiency exemption, the magical-armor -1 reduction, and
  the shield penalty with ShieldProf exemption — 1 more pin. Completes the
  armor-penalty arm GetToHit calls. Actor crosses 60%.

## 2026-11-14 — round 510: Map enemy visibility (Batch 134)

- Advanced `AreaMap`: AnyPCSeesEnemy (the visible + scheduled evil-EA scan) and
  GetRandomEnemySeen (the group-based random visible-enemy pick with the
  GA_NO_HIDDEN/NO_DEAD/NO_UNSCHEDULED/NO_SELF radius query) — 2 more pins. The
  getGroup service arrives via services.

## 2026-11-14 — round 511: Game rest dream (Batch 135)

- Advanced `Game`: GetDream — the day/night area dream selection with the
  area-type (forest/city/dungeon) restmovies fallback — 1 more pin. Added the
  restmovies field.

## 2026-11-14 — round 512: Actor encumbrance/armor failure (Batch 136)

- Advanced `Actor`: GetMaxEncumbrance (the strength-table weight limit with the
  encmod kit percent and StrongBack +50%), GetEncumbranceFactor (the 1/2/
  can't-move load bands), and GetArmorFailure/GetTotalArmorFailure (the IWD2
  armor+shield spell-failure sum) — 4 more pins.

## 2026-11-14 — round 513: Map ground piles (Batch 137)

- Advanced `AreaMap`: GetPile (the heap_<x>.<y> pile container lookup with the
  search-square-centered create + bounding box) and AddItemToLocation (the
  item drop into the pile) — 2 more pins. The addContainer service arrives via
  services.

## 2026-11-14 — round 514: EffectQueue param ops (Batch 138)

- Advanced `EffectQueue`: DecreaseParam1OfEffect (the live-effect Parameter1
  decrement with clamp-to-zero) — 1 more pin; added test coverage for the
  already-ported BonusForParam2. EffectQueue crosses 80%.

## 2026-11-14 — round 515: Game journal delegation (Batch 139)

- Advanced `Game`: the journal facade — AddJournalEntry/GetJournalCount/
  FindJournalEntry/GetJournalEntry/DeleteJournalEntry/DeleteJournalGroup
  delegating to the already-ported Journal — 6 more pins.

## 2026-11-14 — round 516: Actor kit/class/race names (Batch 140)

- Advanced `Actor`: GetKitName (the class/kit table bit-match), GetClassName,
  and GetRaceName (the race-ID lookup) — 3 more pins. The class2kits/raceID2Name
  tables arrive via services (loaded from kits.2da/races.2da by the host).

## 2026-11-14 — round 517: Map height/lighting (Batch 141)

- Advanced `AreaMap`: GetHeight (the search-map elevation), GetLighting (the
  lightmap color), and GetLightLevel (the weighted perceived brightness with
  the global-tint darkening) — 3 more pins. The tileProps queryElevation/
  queryLighting arrive via the tileProps seam.

## 2026-11-14 — round 518: EffectQueue IWD targeting (Batch 142)

- Advanced `EffectQueue`: CheckIWDTargeting — the full spell-prot IDS targeting
  switch (EA relation/allies/enemies, daytime wrap, area type, moral alignment,
  two-rows recursion, source/circle/spellstate/summoned/chapter/evasion, the
  watery-animation special case, and the stat-row fake2real mapping with the
  subrace/alignment masks) — 1 more pin. Added the STITypes enum; getSpellProt
  arrives via services, reusing diffCore/eaRelation.

## 2026-11-14 — round 519: Actor verbal constants (Batch 143)

- Advanced `Actor`: GetVerbalConstant — the single-index StrRefs lookup and the
  random-range pick that stops at the first INVALID strref — 1 more pin. Added
  the StrRefs array (Verbal.count=100).

## 2026-11-14 — round 520: Game global tint (Batch 144)

- Advanced `Game`: GetGlobalTint — the dream-area tint, the outdoor/PST
  day-night hour bands (night <2/>22, dusk >20/<4), and the weather-rain
  no-tint arm — 1 more pin. Added the DreamTint/NightTint/DuskTint colors and
  AF_DREAM/AT_PST_DAYNIGHT/WB_RAIN constants.

## 2026-11-14 — round 521: Actor sound folder (Batch 145)

- Advanced `Actor`: GetSoundFolder — the TLK sound-set name with the IWD2
  SOUNDFOLDERS folder prefix (full vs partial) and the override-set arm — 1
  more pin. stringFromTLK arrives via services.

## 2026-11-14 — round 522: EffectQueue color hack (Batch 146)

- Advanced `EffectQueue`: HackColorEffects — the off-hand shield-slot gradient
  remap (0x10 → 0x20) for color effects — 1 more pin.

## 2026-11-14 — round 523: Actor anims accessor (Batch 147)

- Advanced `Actor`: GetAnims (the CharAnimations instance accessor) and the
  anims field (host-set on load) — 1 more pin.

## 2026-11-14 — round 524: Map actor-query test coverage (Batch 148)

- Pinned the already-ported `AreaMap` GetActorCount (any vs mustSave),
  GetActorByGlobalID, and GetActorByScriptName with unit tests — the
  mustSave filter (InParty + IF.FROMGAME) and the zero-id/miss arms are now
  exercised headlessly. No new behavior; coverage only.

## 2026-11-14 — round 525: Game plane locations (Batch 149)

- Advanced `Game`: GetPlaneLocationCount and GetPlaneLocationEntry (the
  planepositions array that grows on demand up to the party size) — 2 more
  pins. Added the planepositions field.

## 2026-11-14 — round 526: documentation housekeeping + realistic coverage (Batch 150)

- Port status now reports a REALISTIC LOC-weighted coverage, not just the
  file-count headline: full files + each partial's assessed portPercent.
  Current: 54.7% done (70,495 / 128,862 must-port LOC), with 34 unassessed
  partials (46,361 LOC) bounding the true figure to 54.7–90.7%. Added a
  prioritized remaining-work queue ordered by remaining LOC
  (loc × (1 − portPercent/100)) to scripts/port-status.mjs. Assessing the
  unassessed partials is the top priority to tighten the estimate.
- Housekeeping: moved decisions-through-round-373.md (8,250 lines of early
  history) into docs/engine/archive/ and updated the 3 referencing docs.
  Completed the overview.md spec index (17 specs were unlisted: casting-time/
  window, spell-cast/disruption/protection, spellbook-learning, wild-surge,
  modal/condition states, feats, weapon-immunity, resurrection, area-spawns,
  fog-exploration, game-area-lookup, script-object-matching, journal).
  Repointed stale implementation-plan links to the roadmap/archive; refreshed
  the AGENTS.md doc map to the themed hubs (engine README, mechanics index,
  archive). No behavior change; docs + report only.

## 2026-11-14 — round 527: Highlightable thieving mechanics (Batch 151)

- Ported `Highlightable`: DetectTrap (search skill vs trap difficulty, BG halved
  roll + IWD2 ×7), TryBashLock (strength/bend-bars vs lock DC), TryPickLock
  (open-lock skill, difficulty-100 always-fail), TryUnlock (key check across the
  party), TryDisarm (disarm skill vs trap DC, failed disarm triggers the trap) —
  5 more pins. Assessed the previously-unmeasured Highlightable.cpp at 85%
  (only DrawOutline rendering remains host-side), tightening the realistic
  coverage estimate.

## 2026-11-14 — round 528: InfoPoint Reset + assessment (Batch 152)

- Ported `InfoPoint.Reset` (re-evaluates the use-point feature flag; upstream
  clears a static one-time-init latch, the engine keeps the choice per instance
  so reset recomputes it) — 1 more pin. Assessed the previously-unmeasured
  InfoPoint.cpp at 90% (only the debug dump remains host-side), tightening the
  realistic coverage estimate.

## 2026-11-14 — round 529: TileProps elevation/lighting channels (Batch 153)

- Ported `TileProps`: QueryTileProp/QueryElevation (greyscale heightmap → -7..+7),
  QueryLighting (lightmap index via palette, greyscale fallback), SetTileProp,
  GetSize, and the per-channel elevation/lighting/material storage — 5 more
  pins. These back Map.getHeight/getLighting. Assessed the previously-unmeasured
  TileProps.cpp at 70% (CopyFrom/MakeEmpty/OwningTileProps image plumbing remains).

## 2026-11-14 — round 530: Container class (Batch 154)

- Ported the `Container` class (was an 8-line stub): lock flags (CONT_LOCKED/
  RESET/DISABLED), AddItem/RemoveItem with ground-pile icon refresh, GetCursor
  (disabled/pick/locked arms), CanDetectTrap, and the TryPickLock/TryBashLock/
  TryUnlock overrides that unlock on success — 6 more pins. Fixed the ledger
  target (was unset) and assessed Container.cpp at 80% (Draw/RefreshGroundIcons
  rendering host-side).

## 2026-11-14 — round 531: TileMap registries/position lookups (Batch 155)

- Ported `TileMap`: AddContainer/AddDoor (registry push), GetMapSize (64px per
  cell), GetDoorByPosition (either toOpen point), GetContainerByPosition (type
  filter + empty-pile skip), CleanupContainer (remove emptied ground pile) — 6
  more pins. Assessed the previously-unmeasured TileMap.cpp at 65% (overlay/tile
  rendering + AutoLockDoors/UpdateDoors remain).

## 2026-11-14 — round 532: Door class (Batch 156)

- Ported the `Door` class (was an 8-line stub): DOOR_* flags, IsOpen/SetDoorOpen
  (REVERSE_DOOR inversion), SetDoorLocked, Visible (secret/found/hidden),
  TryDetectSecret, GetCursor, HitTest, CanDetectTrap/TrapResets, and the
  TryBashLock (marks broken)/TryPickLock/TryUnlock (pst keeps key) overrides —
  9 more pins. Fixed the unset ledger target; assessed Door.cpp at 70%
  (tile-overlay/wall-polygon rendering + impeded blocks host-side).

## 2026-11-14 — round 533: TraversabilityCache class (Batch 157)

- Ported the `TraversabilityCache` class wrapper: ValidateTraversabilityCacheSize
  (+1 dumpster cell), Update (once-per-frame latch, rebuilds the token snapshot),
  resetFrame, getCell (out-of-range reads hit the dumpster) — 4 more pins. The
  upstream incremental CachedActorsState diff is a performance optimization; the
  engine rebuilds the equivalent snapshot. Assessed TraversabilityCache.cpp at 60%.

## 2026-11-14 — round 534: Movable assessment correction (Batch 158)

- Re-audited `Movable`: the five methods a public-name diff flagged as missing
  (AdvancePastReachedStep, TrimStaleLeadingSteps, FindBumpSpot, IsOutOfTheWayOf,
  BumpBack) are all already ported as private (#) methods. Movable is essentially
  complete; corrected the ledger from unmeasured to 95%. Assessment-only round —
  no behavior change. Lesson: compare private methods too when auditing.

## 2026-11-14 — round 535: Scriptable trigger broadcast + casting-state reset (Batch 159)

- Ported `Scriptable.SendTriggerToAll` (Scriptable.cpp:914–927): broadcasts a
  TriggerEntry to all actors within 15ft (GA_NO_DEAD | GA_NO_UNSCHEDULED |
  extraFlags), all doors/containers/infopoints in the 15ft rect, and the area
  itself — the sender is included (upstream NOTE). Upstream passes TriggerEntry
  by value, so each recipient gets an independent copy (flag edits never leak
  across scriptables) — 3 more pins.
- Fixed `ResetCastingState` to the upstream law (Scriptable.cpp:930–939): the
  port initialized SpellHeader to 0, but the constructor's ResetCastingState
  sets the -1 "no header" sentinel that CastSpell*End check; it also invalidates
  LastTargetPos, clears LastSpellTarget and memsets the caster's wildSurgeMods.
  InterruptCasting is NOT touched here (Update() clears it, Scriptable.cpp:184)
  — 2 more pins. Added the `WildSurgeSpellMods` struct + WSTC vocabulary to
  Actor (Actor.h:225–236,524), zero-initialized — 1 more pin.
- Assessed the previously-unmeasured Scriptable.cpp at 47% and Scriptable.h at
  95%: the remaining ~880 LOC are the spell-cast pipeline (CanCast/SpellCast/
  CastSpell*End/DirectlyCast*/CreateProjectile/ModifyProjectile/
  DisplaySpellCastMessage/SpellcraftCheck/CheckWildSurge/HandleHardcodedSurge),
  which needs Spell/Projectile services. SetFloatingText is a dead declaration
  upstream (no definition anywhere) — nothing to port. Refreshed the stale
  meta.round (308 → 535) so the report header matches the decision log.

## 2026-11-14 — round 536: GSUtils GetHPPercent + assessment (Batch 160)

- Ported `GetHPPercent` (GSUtils.cpp:121–136): current HP as integer percent of
  max — non-actor / maxHP<1 / currentHP<1 all yield 0, no clamp above 100,
  C++ int truncation. Reads BASE hitpoints (GetBase, not GetStat) and wraps
  both reads signed (`| 0`, the Actor.js:1426 convention) because upstream
  assigns the unsigned stat store into `int` — 1 more pin (matching.test.js).
- Assessed the previously-unmeasured GSUtils.cpp at 37% and GSUtils.h at 40%:
  the global table/flag/IDS-layout declarations are ported via ScriptTables.js
  (link tables, actionflags/triggerflags, BcsCache, object IDS layout,
  NoCreate/HasKaputz); ~28 of 69 function declarations have faithful
  counterparts. DisplayStringCore/VC is a documented host presentation seam
  (GameScript.js:82). Remaining: spell/item resolution cores, CreateCreature/
  Polymorph/Attack/MoveItem cores, GetNearestOf/GetNearestEnemyOf (both fully
  unblocked — CanSee/GetGroup/Targets/Distance all ported; note the upstream
  quirk that both whoseeswho arms call the same CanSee direction), LoadSrc/
  FreeSrc, MIC/MNT/ENEMY_SEES vocabularies.

## 2026-11-14 — round 537: GSUtils GetNearestOf/GetNearestEnemyOf (Batch 161)

- Ported `GetNearestOf` and `GetNearestEnemyOf` (GSUtils.cpp:1930–2003) plus
  the ENEMY_SEES_ORIGIN/ORIGIN_SEES_ENEMY vocabulary (GSUtils.h:23–25):
  mustSave actor scan, origin skipped, distance-sorted Targets pick. Enemy-of
  classifies by GetGroup — PC origins hunt EA >= EVILCUTOFF, enemy origins hunt
  EA <= GOODCUTOFF, neutral origins have no enemies; GA_NO_DEAD|NO_UNSCHEDULED
  gate both the visibility checks and AddTarget. Upstream quirk kept and
  pinned: BOTH whoseeswho arms call CanSee in the same direction (candidate
  sees origin) — ORIGIN_SEES_ENEMY never swaps sender/target — 7 more pins.
- GSUtils.cpp assessed 37% → 40%, GSUtils.h 40% → 42%.

## 2026-11-14 — round 538: GSUtils GetReaction/GetHappiness (Batch 162)

- Ported `GetReaction` (GSUtils.cpp:69–98): base 10 + rmodrep (PC targets use
  the party reputation ×10, others their own IE_REPUTATION, column clamped)
  - rmodchr, minus the 3ed ranger racial-enemy penalty. Upstream quirk kept
    and pinned: `Clamp<int>(0, CHR-1, 24)` has value/lower swapped
    (globals.h:263 = max(lower, min(n, upper))), so the charisma index is
    max(CHR-1, 0) with NO upper clamp at 24 — CHR 26 reads column 25.
- Ported `GetHappiness` (GSUtils.cpp:100–120): happy.2da lookup at
  (reputation/10-1, alignment-1) with the 10..200 reputation clamp, unset
  alignment → neutral, non-actors → 0, ieWordSigned (16-bit) field read —
  6 more pins. GSUtils.cpp 40% → 42%, GSUtils.h 42% → 44%.

## 2026-11-14 — round 539: GameData small table lookups + assessment (Batch 163)

- Ported eight GameData table lookups (GameData.cpp:466–552,1003–1046):
  GetRacialTHAC0Bonus (racethac, missing-table latch), HasInfravision
  (racedata HASINFRA bit 0), GetSpellAbilityDie (clssplab, d6 default,
  class >= rowCount → row 0; GetActiveClass via services with the non-dual
  Actor.cpp:11657–11660 fallback), GetTrapSaveBonus (3ed gate), GetTrapLimit
  (kit/class-name rows, 6 default — NOT the EE table's 0), GetSummoningLimit
  (sex switch, row 1000 → table default), GetDifficultyMod (difflvls, latch),
  GetVBData (vcdetail; upstream's assert degrades to 0 like GetMiscRule) —
  8 more pins.
- Assessed the previously-unmeasured GameData.cpp at 50% and GameData.h at
  58%: the cache/table/store slice plus the small lookups are ported; the
  remainder is LoadCreature + animation/sprite/factory (host presentation)
  and the itemsnd/colors/areaalias/spellprot/itemuse/fist/monk readers.

## 2026-11-14 — round 540: Inventory equip-state queries + assessment (Batch 164)

- Ported seven Inventory leaves (Inventory.cpp): FistsEquipped (:1546),
  MagicSlotEquipped (:1551), the private GetItemPointer (:66, JS returns a
  {creItem,item} pair instead of an out-param), GetShieldItemType (:1674) /
  GetArmorItemType (:1690) (0xffff when absent), GetEquipExclusion (:1896),
  ProvidesCriticalAversion (:2123 — TOGGLE_CRITS xor isHelmet: a plain helmet
  averts crits, a toggle helmet disables aversion), FindStealableItem (:2095 —
  random start, odd→up/even→down walk, slot-flag bit 1, wielded/shield
  exclusion, ITM_STEALING mask :2094). New svc seams: roll/querySlotFlags/
  querySlot with deterministic defaults. Upstream FreeItem calls are RCCache
  plumbing — the engine cache owns item lifetime (same convention as the
  storage slice) — 5 more test groups.
- Assessed the previously-unmeasured Inventory.cpp at 54% and Inventory.h at
  57%: the storage slice plus these queries are ported; the remainder is the
  equip/weapon-animation family (EquipItem/WhyCantEquip/CacheWeaponInfo/
  GetUsedWeapon/FindRanged*/DropItemAtLocation/GetEquipmentInfo/…).

## 2026-11-15 — round 541: PathFinder line queries + assessment (Batch 165)

- Ported the structural line-query family: GetBlockedInLine/GetBlockedInLineTile
  (PathFinder.cpp:796–814 → AccumulateAlongTheLine :766–795) and IsLineWalkable
  (:837–849), and refactored IsWalkableTo to compose them (:851–867) — the
  accumulation was previously fused into isWalkableTo. Behavior preserved
  (full suite green): the occupied() callback stands in for
  LineActorBlockingData, the size<=2 RadiusFixupTable fast path folds into
  getBlockedInRadiusTile's radius-0 case, and the DOOR_OPAQUE→SIDEWALL final
  fixup is redundant with the per-tile fixup but kept for parity — 6 more
  pins. IsLineWalkable law: SIDEWALL|DOOR_IMPASSABLE kill the line first
  (ignoring actors must not ignore walls), then PASSABLE | (blocking ?
  UNMARKED : ACTOR) must intersect.
- Assessed the previously-unmeasured PathFinder.cpp at 85% and PathFinder.h
  at 80%: the remainder is the ActorSearchMapData worker-snapshot overload
  (TraversabilityCache rebuilds the equivalent snapshot, r533) and the
  LogDebugPathfinder debug helper.

## 2026-11-15 — round 542: GSUtils spell/item resolution (Batch 166)

- Ported ResolveSpellName (both overloads, GSUtils.cpp:151–177),
  ResolveSpellNumber (:178–194) and ResolveItemName (:195–204) — the
  Spell[RES] action polymorphism and its inverse, unblocking the Scriptable
  spell-cast pipeline's spellID resolution. Laws pinned: the numeric overload
  folds type>4 to SPIT while the action overload FAILS; the prefix match is
  case-insensitive (ResRef = FixedSizeString<8, strnicmp>, ie_types.h:104);
  and the upstream strtoul base-0 quirk — leading-zero tails parse as OCTAL
  (SPIN042 → 3034, SPWI010 → 2008, SPWI008 → 0xffffffff because octal stops
  at 8). Existence checks use silent getSpell/getItem (same truth value as
  gamedata->Exists, RCCache-cached) — 4 more pins. GSUtils.cpp 42% → 44%,
  GSUtils.h 44% → 46%.

## 2026-11-15 — round 543: DisplaySpellCastMessage + Interface.h assessment (Batch 167)

- Ported `Scriptable.DisplaySpellCastMessage` (Scriptable.cpp:881–912), the
  first leaf of the spell-cast pipeline: FT_CASTING-gated "Casts spell :
  target" feedback, actors only, target resolved in the caster's area first
  then party-wide, innate spells skip the "Casts " prefix (upstream comment:
  the originals erroneously left the space in). Added the FeedbackType (FT)
  vocabulary to DisplayMessage.js (Interface.h:243–253) and the
  hasFeedback/getString/displaymsg service seams to Scriptable (feedback off
  unless the host enables it) — 4 more pins. Scriptable.cpp 47% → 50%.
- Assessed the previously-unmeasured Interface.h at 35%: the central hub's
  behavioral declarations are distributed across the engine modules and its
  host seams (GUI/audio/video, main loop, fonts/cursors) stay host-side; the
  remainder is the table-helper family (Get*Bonus/ResolveStatBonus, slot
  queries, CanUseItemType, GetRumour, GetListFrom2DA, item sanitizing) and
  the QF_/AUTOPAUSE/STAT_CON_/SLOT_EFFECT_ vocabularies.

## 2026-11-15 — round 544: SpellcraftCheck + SetText bug fix (Batch 168)

- Ported `Scriptable.SpellcraftCheck` (Scriptable.cpp:1182–1215), the IWD2
  spell-identification mechanic: 3ed + enemy-caster gates, neighbours within
  the caster's visual range (GA_NO_DEAD|NO_ENEMY|NO_SELF|NO_UNSCHEDULED, the
  casting scriptable as checker), neutrals and unskilled detectives skipped,
  d20 + Spellcraft + int mod vs spell level + 15, first success announces
  ".:Casts spell:." overhead and logs the ROLL15 roll string, then breaks.
  GetSkill rides the actor seam (Highlightable convention) until skillstats
  lands; getSpell/roll seams added — 5 more pins. Scriptable.cpp 50% → 52%.
- Fixed a latent API bug the new pins exposed: OverHeadText's method is
  `SetText` (OverHeadText.cpp:25), but DisplayMessage.displayString's
  overhead fallback, DisplayMsgAtLocation's ONSCREEN_TEXT arm and
  PSTOpcodes fx_jumble_curse all called lowercase `setText` — a TypeError
  waiting on those paths. Corrected all three call sites and the three test
  mocks that had pinned the wrong name.

## 2026-11-15 — round 545: CanCast + silence/concentration gates (Batch 169)

- Ported `Scriptable.CanCast` (Scriptable.cpp:1099–1180) with its two Actor
  gates: `CheckSilenced` (Actor.cpp:4215–4221 — STATE_SILENCED minus
  SubvocalCasting feat / SS_VOCALIZE spell state) and `ConcentrationCheck`
  (Actor.cpp:11582–11619 — IWD2 d20 + Concentration + CombatCasting(+4) vs
  15 + spell level when an enemy is within 5ft; SPECF_DRIVEN auto-pass;
  ROLL3/4/5 feedback). Two upstream quirks kept and pinned: the area
  dead-magic arm reads InternalFlags while AF_DEADMAGIC is only ever set on
  AreaFlags (Game.cpp:1809 reads the right field), so it never fires; and
  the miscast chance defaults to 1000, so spell types other than
  priest/wizard/innate always fail the roll. getSpecialSpell seam added;
  silence escape via speldesc Silence special or SF_IGNORES_SILENCE — 10
  more pins. Scriptable.cpp 52% → 57%.

## 2026-11-15 — round 546: Actor casting helpers (Batch 170)

- Ported the Actor helpers the CastSpell/SpellCast chain needs:
  HandleCastingStance (Actor.cpp:4201–4213 — depleting cast of an unknown
  spell aborts in BG2, IWD2 casts anyway; the gate ignores `instant`, which
  only skips the CAST stance), CureInvisibility (Actor.cpp:10922–10947 —
  ForceVisible via the actor's fxqueue, BecameVisible trigger when the state
  clears, improved-invisibility Parameter2 1→2 downgrade; PST reads
  STATE_PST_INVIS via the stateInvisible CFGCache seam, Actor.cpp:111,1666),
  ResetCommentTime (Actor.cpp:11359–11368 — boredom timer re-arm, party
  nextBored reset when no timeout) and the WMLevelMod field (Actor.h:500) —
  5 more pins. The wild-surge chain (CheckWildSurge/HandleHardcodedSurge)
  and SpellCast itself remain the next cast-pipeline slices.

## 2026-11-15 — round 547: Scriptable SpellCast (Batch 171)

- Ported `Scriptable.SpellCast` (Scriptable.cpp:1346–1423), the common
  cast-start: level/header resolution (GetCasterLevel →
  GetHeaderIndexFromLevel), casting-time math (CastingSpeedModifier param2=2
  caps below 10, else mental speed subtracted, clamped 0..10; duration =
  time × round_size / 10, instant → 0), the casting glow (skipped for
  avatar removal/instant) and casting-feature block applied to the actor
  target or the caster, one-shot ForceSurge cleanup, WMLevelMod reset,
  ResetCommentTime and EF_ACTION — 6 more pins. Scriptable.cpp 57% → 62%.
- Integration decisions: queue creation arrives via a `makeEffectQueue`
  service seam (the same injection pattern as Actor.fxqueue) — importing
  EffectQueue into Scriptable closes a top-level-extends import cycle
  (Scriptable→EffectQueue→Actor/GSUtils→Movable→Scriptable) that breaks
  class initialization; without a factory the glow/cfb application degrades
  to timing-only. Spell.js's GetEffectBlock/AddCastingGlow now accept both
  the upstream-cased owner API (GetGlobalID/GetOrientation, their existing
  mocks) and the engine's camelCase actors — two-line dual-API fix.

## 2026-11-15 — round 548: CreateProjectile/ModifyProjectile (Batch 172)

- Ported `Scriptable.CreateProjectile` (Scriptable.cpp:797–879) and
  `ModifyProjectile` (:696–795): the spell-copy projectile launch with wild
  surge replication (num_castings) and PST Enoll Eva duplication (cap 2),
  hostile/break-sanctuary CureSanctuary, trap TrapLaunch origins, wall
  uniqueness discard (triggers still fire after the loop), SeeSpellCast +
  DisplaySpellCastMessage + combat autopause; and the surge payload surgery
  (SETTYPE/ADDTYPE/RANDOMIZE target changes with refetch, saving throw
  bonus, projectile swap, speed factor floored at 1) — 16 more pins.
  Supporting ports: Map.AddProjectile (height-sorted, three overloads
  collapsed) + Map.SeeSpellCast (the >=3000/<2000 trigger-split FIXME quirk
  kept), Actor.CureSanctuary, Spell.clone() (the copy-ctor stand-in the
  surge mutations need). Scriptable.cpp 62% → 70%.
- Spell-number resolution (resolveSpellName/resolveSpellNameFromNumber/
  resolveSpellNumber) moved from GSUtils.js to Spell.js (GSUtils re-exports)
  — the cast pipeline needs it without importing GSUtils, which closes a
  top-level-extends cycle via Movable. Spell.js getProjectile/
  getCastingDistance now accept both upstream-cased and engine camelCase
  owner/projectile APIs (same dual-API pattern as r547). WSTC/PEF_WALL/
  AUTOPAUSE_SPELLCAST are local cited constants in Scriptable.js for the
  same cycle reason.

## 2026-11-15 — round 549: CastSpellPointEnd/CastSpellEnd (Batch 173)

- Ported `CastSpellPointEnd` and `CastSpellEnd` (Scriptable.cpp:941–1097)
  with the shared #finishCast tail: conjure stance, level fallback (non-actor
  default 1), header/target validity gates, PCStats favourite registration,
  completion sound (host seam), CreateProjectile, the spellcast trigger
  broadcast by spell type + spellcastonme/LastSpellOnMe on the target,
  LastTrigger save/restore (bg2 otygrate.bcs), ResetCastingState — 9 more
  pins. Supporting ports: Map.GetScriptable(Point) (actors first, then
  doors/containers/infopoints) and GetSpellDistance (moved to Spell.js like
  the other spell resolution helpers). Scriptable.cpp 70% → 78%.
- Upstream quirk found and pinned: GetSpellDistance's special-value test
  `dist > 0xff000000` never fires for GetCastingDistance's TARGET_DEAD
  sentinel 0x7fffffff (it's smaller), so with the default zero target it
  returns 0 — CastSpellEnd's `fake` flag is therefore always false. Kept
  as-is (parity law). Also fixed a port slip caught by the pins: ST_DOOR is
  4, not the hardcoded 5 first written in GetSpellDistance's TrapLaunch arm.

## 2026-11-15 — round 550: wild surge chain + CastSpell wrappers — cast pipeline complete (Batch 174)

- Ported the last ~300 LOC of the Scriptable spell-cast pipeline:
  CheckWildSurge (Scriptable.cpp:1425–1493 — 5% + surgemod d100, chaos
  shield avert/decrement, wildmag.2da lookup, spell swap or hardcoded case),
  HandleHardcodedSurge (:1495–1598 — all nine cases: mod-setting 0/1/2/4/5/
  6/8, random known spell 7, extra spell '+', and the case-3 recursive
  reroll with forcesurge=7 + WMLevelMod save/restore), CastSpell/
  CastSpellPoint (:1264–1344 — stance/deplete gate, aura cooldown, CanCast,
  surge, SpellCast, spellcraft + invisibility break with the self-target
  exemption) and DirectlyCastSpell/DirectlyCastSpellPoint (:1219–1262 —
  instant shortcuts with target save/restore) — 13 more pins. The P1
  pending item "wild surge case 3 recursive reroll" is now closed.
  Scriptable.cpp 78% → 97%, Scriptable.h 95% → 98%.
- Two port bugs caught by the pins and fixed: DirectlyCast* must COPY
  LastTargetPos (upstream Point value semantics — the cast invalidates the
  live object), and getSpellDistance guards a partial gameData seam.
- Upstream quirk found and pinned: case 3's targetpos branch is inverted
  (`if (LastTargetPos.IsInvalid()) targetpos = LastTargetPos`), so
  ground-target rerolls (no LastSpellTarget) get an invalid point and cast
  nothing; actor-target rerolls work. Kept as-is (parity law).

## 2026-11-15 — round 551: object selector wiring + Objects.cpp assessment (Batch 175)

- Wired 75 object selectors into objectLinks (ScriptLinks.js), all thin
  wrappers over the already-ported Matching helpers: the ten-member
  Nearest/NearestDoor/NearestAllyOf/NearestEnemyOf/FarthestEnemyOf/
  NearestEnemyOfType/NearestMyGroupOfType families, Farthest,
  NearestEnemySummoned, plus the three "eigth" iwd/bg2 typo aliases — 5 more
  test groups. The table is sorted alphabetically because FindLink matches
  by prefix (GameScript.cpp:1284–1298): a name must precede its extensions
  or "Nearest" would resolve to "nearestenemyof".
- Upstream quirk kept and pinned: the fourth/fifth/eighth
  "nearestmygroupoftype" rows map to NearestEnemyOfType, not MyGroupOfType
  (GameScript.cpp:1111,1121,1131 copy-paste); the other ordinals use the
  real helper. Also pinned: XthNearestOf picks the i-th target FIRST then
  validates via AddTarget (so NearestAllyOf on an enemy-first list returns
  empty rather than skipping to the ally).
- Assessed Objects.cpp at 35%: the selector families + IDS comparators are
  ported; the remainder is the stored-object selectors (LastTrigger/
  LastSeenBy/GroupOf/MyTarget/…), Protagonist/NearestPC/Familiar, Player/
  PartySlot fills, the StrongestOf/BestAC/MostDamagedOf ranking family and
  the IDS object-field functions.

## 2026-11-15 — round 552: stored-object selectors (Batch 176)

- Wired the 18 stored-object selectors (Objects.cpp:156–458) into
  objectLinks: the standard pattern (first actor operand or the actor
  sender → StoredObjects global ID resolved in its area) factored into
  storedSelector/storedSelectorAny helpers, plus the special shapes —
  LastTrigger (operand's LastTrigger wins, else sender's), LastMarkedObject
  (any-type sender fallback), LastSeenBy (iwd2 ST_PROXIMITY fallback),
  GroupOf (same-IE_SPECIFIC map scan, enemies included), LastTargetedBy
  (delegates to the ported GetMyTarget) — 3 more test groups. Objects.cpp
  35% → 48%; objectLinks now carries 93 selectors + myself.

## 2026-11-15 — round 553: party ranking selectors (Batch 177)

- Wired the seven party ranking selectors (Objects.cpp:633–793) into
  objectLinks via a partyRankSelector(metric, better, maleOnly) helper:
  StrongestOf/StrongestOfMale (HP), WeakestOf (HP), BestAC/WorstAC
  (AC.GetTotal), MostDamagedOf/LeastDamagedOf (maxHP − baseHP). All keep the
  upstream "silly restriction": only party members in the sender's area
  count — 1 more test group. objectLinks now 100 selectors + myself.
- Upstream bug kept and pinned: LeastDamagedOf compares `besthp < hp`
  (Objects.cpp:784), selecting the MOST damaged — identical to
  MostDamagedOf. Kept as-is (parity law). Objects.cpp 48% → 56%.

## 2026-11-15 — round 554: Player/PartySlot fills + NearestPC + Nothing (Batch 178)

- Wired the 30 PlayerN/PlayerNFill/PartySlotN selectors (Objects.cpp:460–
  631) via the PlayerX helper: PlayerN indexes the portrait array
  (GetPC(slot,false)), Fill/PartySlot look up by 1-based party ID (FindPC) —
  the engine's findRosterActor already dispatches numeric selectors to
  InParty. Plus Nothing (clears) and NearestPC (nearest living PC in the
  sender's area, never self) — 1 more test group. objectLinks now 132
  selectors + myself. Objects.cpp 56% → 68%.

## 2026-11-15 — round 555: IDS targeting functions (Batch 179)

- Ported ID_Alignment (Objects.cpp:1204–1216, both alignment nibbles) and
  ID_Class (:1251–1319, the idclass helper with the BG2/IWD2 *_ALL class
  group tables — BG2 fighter_all=fighter+monk, cleric_all=cleric only;
  IWD2 fighter_all=fighter+paladin+ranger, cleric_all=cleric+druid), wired
  the align/alignmen/alignmnt aliases, class, and ea→idAllegiance into
  idsLinks (StatTriggerLinks.js hosts the functions, ScriptLinks.js the
  table) — 4 more test groups. Class levels ride the actor service seams;
  the iwd2 switch reads actor.third. Objects.cpp 68% → 74%.
- ID_ClassMask deferred: GetClassMask needs the classesiwd2 runtime init
  (the IWD2 class-system port), so it stays pending rather than returning
  a wrong mask.

## 2026-11-15 — round 556: map-scan selectors (Batch 180)

- Wired SelectedCharacter (IsSelected), Familiar (EA == EA_FAMILIAR) and
  FamiliarSummoner (FamiliarMarker effect holder) via a mapScanSelector
  helper — every mustSave actor in the sender's area matching a predicate,
  distance-sorted (Objects.cpp:1144–1192) — 1 more test group. objectLinks
  now 135 selectors + myself. Objects.cpp 74% → 78%.
- Protagonist/Gabber deferred: both read the GameControl dialog handler's
  speaker (gc->dialoghandler->GetSpeaker()), and the engine GameControl has
  no dialog-handler property yet (the DialogHandler is service-injected);
  they land with that seam. ID_ClassMask still awaits the IWD2 class init.

## 2026-11-15 — round 557: Protagonist/Gabber + dialog-handler seam (Batch 181)

- Added the GameControl.dialogHandler seam (host-injected DialogHandler) and
  ported the last two object selectors: Gabber (Objects.cpp:146–154, the
  current dialog speaker) and Protagonist (:99–144 — without CHARNAMEISGABBER
  the first PC; with it the dialog speaker, else the 3ed selected-PC-with-
  lowest-party-ID or the non-3ed nearest-party fallback). The upstream
  static HasFeature latch is read live (the flag is constant per game) — 1
  more test group. objectLinks now 137 selectors + myself — every Objects.cpp
  selector is wired. Objects.cpp 78% → 82%; only ID_ClassMask remains (IWD2
  class init).

## 2026-11-15 — round 558: GameScript flag vocabularies + GameScript.h assessment (Batch 182)

- Ported the remaining GameScript.h flag vocabularies to ScriptFlags.js:
  EscapeArea (None/Destroy/DestroyNoSee), MSO (iwd2 MarkSpellAndObject),
  DM (pst delta.ids), AC (AttackCore), SC (SpellCore), RunAway — exported
  and value-pinned (1 more test). These back the EscapeArea/Attack/Spell/
  RunAway action cores as they land.
- Assessed GameScript.h at 40%: the flags, compiled record shapes (ParseBCS
  plain objects), link structs/typedefs and the GameScript core
  (Update/ExecuteAction/CacheScript/bcsCache, GenerateAction/Trigger) are
  ported; Canary is a C++ memory guard (N/A in JS); the ~700 opcode static
  declarations mirror the Actions/Triggers/Objects definitions and carry no
  standalone behavior — they count as covered proportionally as those
  handlers land (Objects 82%, Triggers/Actions partial).

## 2026-11-15 — round 559: GameScript.cpp assessment (Batch 183)

- Assessed GameScript.cpp at 90% — a verification audit, no behavior change.
  The whole script pipeline is ported and faithful: the IDS/link setup
  (FindLink/Setup*/InitializeObjectIDS in ScriptTables.js), the GameScript
  instance lifecycle (Update/EvaluateAllBlocks/CacheScript), execution
  (ExecuteAction with the ActionOverride/sleep/dead exceptions,
  ExecuteString/EvaluateString), evaluation (Condition::Evaluate OR-block +
  EFFICIENT_OR semantics, Trigger::Evaluate TF_NEGATE, ResponseSet/Response
  weighted execution — all verified line-by-line against upstream), record
  parsing + Object::isNull (ParseBCS.js) and text generation (ParseText.js).
  The OR-block/empty-condition laws were already pinned in game-script.test.js.
  Remaining 10%: the Trigger/Action debug dumps and CleanupIEScript
  (host/debug, no runtime behavior).

## 2026-11-15 — round 560: Reaction/Happiness/IDS trigger batch (Batch 184)

- Ported 13 triggers (Triggers.cpp:40–238): the Reaction/ReactionGT/
  ReactionLT family (GetReaction on the resolved object, marks reaction),
  Happiness/HappinessGT/HappinessLT (GetHappiness at party reputation, no
  mark), Alignment (ID_Alignment, marks), Class (ID_Class *_ALL groups,
  marks), ClassEx (ID_Class, no mark), Faction/Team (plain stat equality,
  no mark) and SubRace (the weird subrace | race<<16 packing) — 4 more test
  groups. gameData reaches the handlers via Game.services.gameData (the
  established host seam).
- Provisional Triggers.cpp assessment at 30%: ~120 of 378 handlers wired
  (the major stat/state/time/count/game-state families); the remainder is
  the long tail of object-specific triggers and GT/LT variants.

## 2026-11-15 — round 561: item-trigger family (Batch 185)

- Ported the item-trigger family (Triggers.cpp:890–1276, ~24 handlers):
  NumItems/GT/LT (NumItemsCore), NumItemsParty/GT/LT (party stack sum with
  bags), TotalItemCnt/Exclude/GT/LT (all-items minus a resref), Contains
  (container inventory), StoreHasItem, HasItem/HasItemType (the itemflag.ids
  negate branch), ItemIsIdentified (the Nothing→LastTalkedToBy filter
  exception), HasItemSlot, HasItemTypeSlot, HasItemEquipped/Real (backpack/
  magic-slot/weapon-slot inspection), Acquired, PartyHasItem/Identified and
  InventoryFull — 4 more test groups. Added NumItemsCore plus inventoryOf/
  itemGameData/bagChecker helpers; the item cores reuse the ported
  HasItemCore/StoreHasItemCore, with bag recursion via the inventory's
  querySlotType slotmatrix seam and a null-loader gameData adapter that
  degrades to the primary hasItem check. Triggers.cpp 30% → 38%.

## 2026-11-15 — round 562: spell/death/surge/damage triggers (Batch 186)

- Ported 18 triggers: BreakingPoint (happiness < -300), NumDead/GT/LT (the
  KAPUTZ variable or the SPRITE_IS_DEAD{}/_DEAD{} death-var format by feature),
  SummoningLimit/GT/LT (map.CountSummons), HasInnateAbility/HaveSpell/
  HaveAnySpells/HaveSpellParty/KnowSpell (spellbook; the numeric path resolves
  via resolveSpellNameFromNumber), DamageTaken/GT/LT and HPLost/GT/LT — 3 more
  test groups. Added Actor.LastDamage (Actor.h:520, set in the damage path per
  Actor.cpp:4499) for DamageTaken. Triggers.cpp 38% → 44%.
- Two upstream quirks kept and pinned: HaveSpell returns false when
  int0==0 && LastMarkedSpell==0 EVEN IF a resref is given (the guard precedes
  the resref branch); HaveAnySpells calls HaveSpell("") which the ResRef
  overload matches only against empty-resref spells, so it is 0 for a normal
  spellbook. Also fixed the test trig() helper to default resref0/1Parameter
  to "" (undefined !== "" had masked the numeric paths).

## 2026-11-15 — round 563: BitCheck/Global* combination triggers (Batch 187)

- Ported the variable-combination trigger family (Triggers.cpp:507–622) into
  VariableLinks.js: BitCheck (+ the "globalband" alias, GameScript.cpp:160),
  BitCheckExact, BitGlobal (HandleBitMod via setBits), GlobalOrGlobal,
  GlobalAndGlobal, GlobalBAndGlobal, GlobalBAndGlobalExact, GlobalBitGlobal,
  TriggerSetGlobal and Xor — 3 more test groups. The upstream `valid` out-flag
  maps to the engine's null-scope veto (checkVariable returns null when the
  variable is absent), consistent with the ported Global family. g/glt/ggt
  were already wired (the earlier census miscounted them by function name).
  Triggers.cpp 44% → 47%.

## 2026-11-15 — round 564: HPPercent/CheckSkill/RandomNum/Level/interaction triggers (Batch 188)

- Ported 17 triggers: HPPercent/GT/LT (GetHPPercent, marks hpgt), CheckSkill/
  GT/LT (GetSkill ids=true via the actor seam — skillstats pending, absent →
  -1 → 0), RandomNum/GT/LT (the per-tick randomNumValue), OpenState (door
  IsOpen / container IsLocked), IsLocked, Level/GT/LT (GetXPLevel(true)) and
  NumTimesInteracted/GT/LT (PCStats.Interact, MAX_INTERACT guard) — 3 more
  test groups. Added Highlightable.isLocked (base false) and Door.isLocked
  (Flags & DOOR_LOCKED) per Highlightable.h:25/Door.h:108. Triggers.cpp
  47% → 52%.
- Upstream formula quirk pinned: OpenState's `!X == !int0` reduces to
  `X == int0`, so for containers (X=IsLocked) OpenState(1) means LOCKED, not
  open — counterintuitive but kept. ClassLevel/LevelInClass deferred (need
  GetLevelInClass → the IWD2 class system, same blocker as ID_ClassMask).

## 2026-11-15 — round 565: state/actor-status triggers (Batch 189)

- Ported 13 triggers: IsTeamBitOn (sender or object's IE_TEAM bit), InPartySlot
  (game.GetPC + MatchActor), IsAClown (object is an actor), IsGabber (the
  dialog speaker via gameControl.dialogHandler.isSpeaker), IsActive (actor
  schedule / container CONT_DISABLED / infopoint TRAP_DEACTIVATED|INFO_DOOR;
  the ambient-source fallback is a host seam), InTrap (IF_INTRAP), School
  (IE_KIT == 0x20<<int0), ObjectActionListEmpty/ActionListEmpty, CheckSpellState
  (spellStates bit, >255 veto), StateCheck/NotStateCheck (IE_STATE_ID, marks
  statecheck) and ExtendedStateCheck (IE_EXTSTATE_ID) — 3 more test groups.
  Triggers.cpp 52% → 56%. OnIsland deferred (GetPolygon2DA polygon system).

## 2026-11-15 — round 566: location/visibility triggers (Batch 190)

- Ported 9 triggers: PersonalSpaceDistance (WithinPersonalRange), AtLocation
  (strict Pos equality), NearLocation (point/coordinate forms, personal
  distance for PST modrons), Trigger (MatchTrigger trigger_trigger),
  CreatureHidden (avatarremoval or not IF_VISIBLE), BecameVisible, IsOverMe
  (proximity trap + GetAllObjects actor scan, manual LastTrigger since not in
  svtriobj), InLine (the <30-degree collinearity angle test) and
  NearSavedLocation (saved pos / HomeLocation / point variable, PST
  non-isometric range bug kept) — 3 more test groups. Triggers.cpp 56% → 59%.

## 2026-11-15 — round 567: party count/gold/level triggers (Batch 191)

- Ported 22 party triggers: PartyCount EQ/LT/GT (+ the numinparty* original
  link names), PartyCountAlive EQ/LT/GT, LevelParty EQ/LT/GT (average alive
  level), PartyGold EQ/LT/GT, CheckPartyLevel (total >= int0),
  CheckPartyAverageLevel, EntirePartyOnMap/AnyPCOnMap, InActiveArea,
  PartyRested and BeenInParty (MC_BEENINPARTY) — 3 more test groups.
  Triggers.cpp 59% → 63%.
- Upstream bug kept and pinned: CheckPartyAverageLevel's switch returns 1 for
  EQUALS/LESS_THAN/GREATER_THAN whether or not the comparison matches (both
  the match and break paths return 1); only other DiffMode values return 0.

## 2026-11-15 — round 568: spell-effect counter triggers (Batch 192)

- Ported 20 spell-effect counter triggers: HasBounceEffects/HasImmunityEffects
  (IE_BOUNCE/IE_IMMUNITY), NumMirrorImages EQ/GT/LT (signed IE_MIRRORIMAGES),
  BouncingSpellLevel/ImmuneToSpellLevel (the plain + decrementing opcode
  pairs), NumBouncingSpellLevel/NumImmuneToSpellLevel EQ/GT/LT (via a shared
  spellLevelCountCore — the plain opcode means infinite 0xFFFFFFFF, the
  decrementing one carries Parameter1), TimeStopCounter EQ/GT/LT
  (RemainingTimestop), TimeStopObject (game.timestopper) and
  NumTrappingSpellLevel EQ/GT/LT (SpellTrap Parameter1) — 3 more test groups.
  Triggers.cpp 63% → 67%.

## 2026-11-15 — round 569: marked-spell/object + proficiency + combat triggers (Batch 193)

- Ported 12 triggers: SetLastMarkedObject, SetSpellTarget (iwd2; Nothing
  invalidates the target), ForceMarkedSpell/IsMarkedSpell (objects.
  LastMarkedSpell), LastMarkedObject (MatchActor on objects.LastMarked),
  Proficiency EQ/GT/LT (GetProficiency & 7), ExtraProficiency EQ/GT/LT
  (signed IE_FREESLOTS, PST) and ActuallyInCombat (anyPCInCombat) — 2 more
  test groups. Added Actor.getProficiency (Actor.cpp:2896–2918, the BG1+BG2
  dual-style lookup). Triggers.cpp 67% → 70%. IsSpellTargetValid and
  SetMarkedSpell_Trigger deferred (need InvalidSpellTarget / the SetMarkedSpell
  action).

## 2026-11-15 — round 570: weapon/combat triggers (Batch 194)

- Ported 9 weapon triggers (with aliases): OutOfAmmo (+ the haveusableweapon
  BG2EE synonym), HaveUsableWeaponEquipped, HasWeaponEquipped (+ the
  hasweaponequiped upstream typo alias) — all via the fist-slot test (a bow
  out of ammo swaps to fist); IsWeaponRanged (GetEquipped() < 0), InWeaponRange
  (max of both hands' range via the getWeapon/getWeaponRange seams),
  ChargeCount (item Usages[int0] vs int1 by the int2 DiffMode) and Sequence
  (area-animation cycle when available, else actor stance) — 2 more test
  groups. Triggers.cpp 70% → 73%. CurrentAmmo/PCInStore/OnScreen deferred
  (QuerySlotEffects/FindSlot/current-store/viewport host seams).

## 2026-11-15 — round 571: Actions.cpp assessment + stat-change actions (Batch 195)

- Assessed Actions.cpp at 26% (~134 of 511 handlers wired): the movement/
  orientation, DisplayString/PlaySound, dialog, journal, travel and variable
  families were already ported; the remainder is creature creation, area
  flags/rest, familiar, fade/teleport, MoveGlobal* and object manipulation.
- Ported 18 stat-change actions (Actions.cpp:211–540) into ActionLinks.js via
  the existing statTarget helper: ChangeEnemyAlly (+changeallegiance alias),
  ChangeGeneral/Race/Class/Specifics/Gender/Alignment, SetFaction
  (+changefaction), SetTeam (+changeteam), SetHP, SetTeamBit (set/clear bits),
  ChangeStat (OverrideStatsIDS + optional additive), ChangeStatGlobal (value
  from a variable), SetHPPercent (percent-of-current vs of-max) and AddHP —
  3 more test groups. Reused Actor.newBase/MOD_TYPE and overrideStatsIDS.

## 2026-11-15 — round 572: FXOpcodes.cpp assessment + 2 opcodes (Batch 196)

- Assessed FXOpcodes.cpp at 16% (61 of 377 registered opcodes in handlers.js):
  the main-ability/resistance/save/skill/state/cure/icon families are ported;
  the remainder is the combat/damage/heal core, summoning/creation, the
  decrementing protection overlays and the misc long tail. IWDOpcodes (99%)
  and PSTOpcodes (80%) are tracked as separate manifest files.
- Ported 2 simple opcodes: Protection:Projectile (IE_IMMUNITY |= IMM_PROJECTILE,
  FXOpcodes.cpp:3317) and SetAIScript (SetScript(Resource, Parameter2) with the
  spin101-litany Resource fallback, FXOpcodes.cpp:3306) — 2 more test groups.

## 2026-11-15 — round 573: Interface.cpp assessment (Batch 197)

- Assessed Interface.cpp at 30% — a verification audit, no behavior change.
  The behavioral implementations are distributed across engine modules
  (HasFeature/GFFlags, the ApplySpell/ApplyEffect cast pipeline,
  ReadDamageTypeTable in GameData, GetDeathVarFormat, the token dictionary,
  TLK seams, game/world-map accessors). The bulk of the file is host seams by
  design (rule 5 — sim is model, host is view): the main loop, GUI/
  WindowManager, audio/video drivers, fonts/palettes/cursors/tooltips and the
  save/load UI. The genuinely unported behavioral remainder is the table
  helpers: Get*Bonus/ResolveStatBonus (which need the AbilityTables .dat
  loader, Interface.cpp:75 — a separate future leaf), the slot queries,
  CanUseItemType/CheckItemType, GetRumour, GetListFrom2DA and item resolution.
  Consistent with Interface.h at 35% (r526). With this, every oracle source
  file in the ledger carries an assessment.

## 2026-11-15 — round 574: AbilityTables loader + Get*Bonus (Batch 198)

- Ported the AbilityTables bonus-table loader and the seven Get*Bonus methods
  into GameData (Interface.cpp:75–163, 3955–4041): ReadAbilityTable (the 2DA →
  column-major ieWordSigned array with the row-name offset hack), the lazy
  getAbilityTables (strmod/strmodex/intmod/hpconbon/dexmod/chrmodst/lorebon/
  wisxpbon, with the RULES_3ED exclusions), and GetStrengthBonus (the 18/
  strmodex extension), GetIntelligenceBonus, GetDexterityBonus,
  GetConstitutionBonus (3ed value/2-5 + STAT_CON_HP_REGEN→0), GetCharismaBonus,
  GetLoreBonus, GetWisdomBonus (optional wisxpbon) — 4 more test groups with
  synthetic 2DA tables. These ride the existing Actor service seams
  (getStrengthBonus/getDexterityBonus/getArmorFailure etc.), so wiring them is
  a host concern. Interface.cpp 30% → 33%, GameData.cpp 50% → 52%.

## 2026-11-15 — round 575: MaximumHPModifier opcode (Batch 199)

- Ported fx_maximum_hp_modifier (op 0x12, FXOpcodes.cpp:1645–1716): the six
  Parameter2 types (0/3 add, 1/4 set, 2/5 multiply max HP; 3/4/5 skip the
  current-HP bonus), the base-vs-modified split on INSTANT_PERMANENT, the
  once-only current-HP grant latched in IsVariable bit 0, and the dead/
  petrified/frozen/acid/flame + zero-HP vetoes. Added the BASE_SET/BASE_MUL/
  STAT_MUL macros (EffectQueue.h:91–107). 2 more test groups. FXOpcodes.cpp
  16% → 17%.
- Test pins: INSTANT_PERMANENT=1 vs INSTANT_LIMITED=0 (the non-permanent arm);
  type-1's current-HP add clamps to the new max via pcf_hitpoint (the helm of
  balduran case the upstream comment notes).

## 2026-11-15 — round 576: cure opcode family (Batch 200)

- Ported 7 cure opcodes: Cure:Berserk (0x04), Cure:Blind (0x4b),
  Cure:Infravision (0x40), Cure:Poison (0x0b, the three-step state cure +
  effect + portrait-icon removal), Cure:Disease (0x4f — the disease bit is
  really STATE_DEACTIVATED so it removes the effect directly, and it also
  cures feeblemind), Cure:Confusion (0xf2 — param2 gates the confused/rigid
  icon removal) and Cure:Defrost (0x0e — revives a frozen target to 1 HP) —
  4 more test groups. FXOpcodes.cpp 17% → 19% (69/377 opcodes).
- Test harness note: the buildFxOpcodes wrap captures ctx at build time, so
  the resolveEffect seam must be wired when building the descriptors, not
  passed at call time.

## 2026-11-15 — round 577: State:Infravision/State:Confused setters (Batch 201)

- Ported the two clean State setters that pair with the r576 cures:
  State:Infravision (0x3f, base-vs-modified on INSTANT_PERMANENT) and
  State:Confused (0x80 — the bloodrage veto, DELAY_PERMANENT base state, and
  the ENHANCED_EFFECTS-only confused portrait icon) — 2 more test groups.
  FXOpcodes.cpp 19% → 20% (71/377 opcodes). The Poisoned/Diseased/Blind/
  Berserk setters are deferred — they are damage-over-time / AC-ToHit-feat
  handlers needing HandlePercentageDamage, GetAdjustedTime and the AC bonus
  infrastructure.

## 2026-11-15 — round 578: simple stat-modifier opcodes (Batch 202)

- Ported 5 stat-modifier opcodes: VisualRangeModifier (0x42, STAT_MOD),
  SexModifier (0x47 — param2 sets directly, else the male/female toggle with
  the IE_SEX_CHANGED once-only latch), AIIdentifierModifier (0x48 — the
  Parameter2→EA/General/Race/Class/Specific/Sex/Alignment stat switch, base vs
  modified), MoraleModifier (0x17 — berserk veto, FIXED_MORALE_OPCODE sets
  base 10, else ShouldModifyMorale-gated STAT_MOD) and DamageBonusModifier
  (0x49 — BG2 flat STAT_MOD; the IWD2_SCRIPTNAME branch routes to
  fx_damage_bonus_modifier2 where only type 0 has a stat, typed boni apply at
  damage time) — 4 more test groups. FXOpcodes.cpp 20% → 21% (76/377).

## 2026-11-15 — round 579: combat/misc stat modifiers (Batch 203)

- Ported 6 more stat-modifier opcodes: AttackSpeedModifier (0xbe,
  IE_PHYSICALSPEED), MissileHitModifier (0x11e, IE_MISSILEHITBONUS),
  MissileDamageModifier (0x120, IE_MISSILEDAMAGE) — all STAT_MOD; and
  DisableChunk (0x127), CanUseAnyItem (0x12e), AlwaysBackstab (0x12f) — all
  STAT_SET from Parameter2 — 2 more test groups. FXOpcodes.cpp 21% → 22%
  (82/377). ChaosShieldModifier deferred (needs SetOverlay, a host seam);
  CriticalHitModifier deferred (IsCriticalEffectEligible + weaponInfo);
  AttacksPerRoundModifier deferred (the clamp/shift APR encoding).

## 2026-11-15 — round 580: AttacksPerRoundModifier + Cure:Sleep (Batch 204)

- Ported fx_attacks_per_round_modifier (op 0x01, FXOpcodes.cpp:1039): the APR
  encoding (non-percent values clamp to [-10,10], double, fold back by 11;
  percent bypasses the encoding) then BASE_MOD_VAR/STAT_MOD_VAR on
  IE_NUMBEROFATTACKS. Also fx_cure_sleep_state (op 0x02 Cure:Sleep/Awaken,
  FXOpcodes.cpp:1064): base state cure + State:Sleep effect + SLEEP portrait
  icon removal + the GET_UP stance — 2 more test groups. FXOpcodes.cpp
  22% → 23% (84/377).
- Test pins: IE_NUMBEROFATTACKS clamps to MAXIMUM_VALUES[8]=10 and is
  interpreted signed (the APR stat stores half-attacks); the percent path was
  verified with base 100 / value 5 → 5 (encoding would give 10).

## 2026-11-15 — round 581: state/cure/protection/fist opcodes (Batch 205)

- Ported 5 opcodes: Cure:Invisible (0x2f — the nondetection + game
  state-override guards, PST_STATE_FLAGS uses STATE_PST_INVIS else
  STATE_INVISIBLE|STATE_INVIS2, removes the State:Invisible effect),
  Protection:Turn (0x129, IE_NOTURNABLE), NoCircleState (0x11f, IE_NOCIRCLE),
  FistHitModifier (0x120, IE_FISTHIT) and FistDamageModifier (0x121,
  IE_FISTDAMAGE) — 2 more test groups. FXOpcodes.cpp 23% → 24% (89/377).

## 2026-11-15 — round 582: DoT infrastructure (Batch 206)

- Ported the damage-over-time infrastructure that unblocks the Poisoned/
  Diseased opcodes: Actor.getAdjustedTime (Actor.cpp:11699 — haste mode 0/1
  halves the interval, slow doubles it, haste mode 2 walk-speed has no effect;
  checked indirectly via the fxqueue since the haste/slow effect may be later
  in the queue) and HandlePercentageDamage (FXOpcodes.cpp:958 — on first apply
  of a percent DoT, spreads the total % of max HP across the remaining
  one-second intervals by rewriting Parameter1 to the per-tick amount) — 2 more
  test groups. FXOpcodes.cpp 24% → 25%, Actor.cpp 68% → 69%. The full
  Poisoned/Diseased handlers (CountEffects/GetEffectOrder + the RPD timing
  switch + the slow-state fallthrough) land next on this infrastructure.

## 2026-11-15 — round 583: State:Slowed + State:Diseased DoT (Batch 207)

- Built on the r582 DoT infrastructure: fx_set_slowed_state (op 0x28,
  FXOpcodes.cpp:2247 — free-action/aegis veto, haste cured instead, already-
  slowed no-op, else halve APR + movement rate and -2 mental speed) and
  fx_set_diseased_state (op 0x4e, FXOpcodes.cpp:3151 — the full RPD disease
  switch: seconds/percent/points timed damage via getAdjustedTime, the
  STR/DEX/CON/INT/WIS/CHA stat drains, contagion→slow fallthrough with the 3ed
  AC/ToHit/damage/save drains, mold touch dice damage, the dead/petrified/
  frozen veto, effect stacking guard, and the SS_DISEASED spell state) — 2 more
  test groups. Added the game/time ctx seams and the DAMAGE import.
  FXOpcodes.cpp 25% → 27% (91/377).

## 2026-11-15 — round 584: State:Poisoned DoT (Batch 208)

- Ported fx_set_poisoned_state (op 0x19, FXOpcodes.cpp:1921), the sibling of
  Diseased: the dead veto, the Eye of Venom seven-eyes prelude (eyeOfVenom
  helper mirroring eyeOfFortitude), the CountEffects+GetEffectOrder stacking
  guard, the poisoned state + portrait icon, the RPD_PERCENT Parameter5
  total/per-tick bookkeeping, and the RPD switch (rounds/turns/seconds/percent/
  points timed damage, snakebite paralysis via IE_HELD/SS_HELD/STATE_HELPLESS,
  RPD_7, default) with the per-second damage cap — 1 more test group.
  RPD_ENVENOM rides an applyEnvenomConstitution seam (CreateEffectCopy/
  ApplyEffect pending); the snakebite display string rides a host seam.
  FXOpcodes.cpp 27% → 28% (92/377).

## 2026-11-15 — round 585: State:Hasted + State:Regenerating (Batch 209)

- Ported fx_set_hasted_state (op 0x10, FXOpcodes.cpp:1548, also State:Haste2):
  cures slow + its icon, base/modifies the haste state, doubles movement rate
  (PERCENT 200), and cramps the three haste types into IE_IMPROVEDHASTE with
  the improved>normal>weak>none priority (weak = -1 so SCS's >0 check fails).
  And fx_set_regenerating_state (op 0x62, FXOpcodes.cpp:3478): the RPD regen
  switch (turns→rounds→seconds timing written explicitly to avoid a lint
  fallthrough, percent/points), the Parameter5 next-heal latch, the iwd2
  ENHANCED_EFFECTS rounds override, and the first-apply/checkHP==2 anti
  cheat-heal guard — 2 more test groups. FXOpcodes.cpp 28% → 30% (95/377).

## 2026-11-15 — round 586: State:Blind + State:Invisible (Batch 210)

- Ported fx_set_blind_state (op 0x4a, FXOpcodes.cpp:3056): the eye-of-fortitude
  abort, the PST power-word-blind and EE duration rolls, the -4 (BG2 reverse)
  / -2 (iwd2) AC+ToHit HandleFxBonus penalty skipped by the BlindFight feat,
  and the iwd2 50% concealment miss chance. And fx_set_invisible_state
  (op 0x14, FXOpcodes.cpp:1736): normal/improved/weak invisibility (PST bit,
  the improved-invisibility CreateEffectCopy seam, iwd2 main-state for weak),
  the EE hardcoded save bonuses, and the translucent fade Parameter3/4
  bookkeeping — 2 more test groups. Added the Feat import. FXOpcodes.cpp
  30% → 32% (97/377).
- Test pins: the non-permanent AC penalty lands on the generic bonus (read via
  AC.GetTotal, not natural); STAT_ADD(IE_ETHEREALNESS, 50<<8) clamps to
  MAXIMUM_VALUES[202]=255 (faithful upstream clamp).

## 2026-11-15 — round 587: Backstab/CastingLevel/SpellDuration + RPD_ENVENOM (Batch 211)

- Discovered the engine already ports createEffect/createEffectCopy/applyEffect
  (EffectQueue.js), so wired the previously-deferred RPD_ENVENOM branch to the
  real createEffectCopy("ConstitutionModifier") + applyEffect (the constitution
  drain applied directly, not queued). Ported 3 more modifiers: BackstabModifier
  (0x107 — the INSTANT_PERMANENT→AFTER_BONUSES timing rewrite kept as upstream),
  CastingLevelModifier (0xbf — resource key → percentual STAT_MUL else STAT_SET,
  mage/cleric), SpellDurationModifier (0x63 — mage/priest/bard-song) — 2 more
  test groups. FXOpcodes.cpp 32% → 34% — crossed 100 registered opcodes.

## 2026-11-15 — round 588: State:Sleep + ApplyEffectCopy (Batch 212)

- Ported Actor.applyEffectCopy (Actor.cpp:11622 — clone under a new opcode with
  probability/level/save/resistance reset to NO_RESIST_CAN_DISPEL, then direct
  apply; the global core->ApplyEffect immunity wrapper is approximated by the
  queue's direct apply since these copies are self-targeted) and the
  InterruptCasting field. Ported fx_set_unconscious_state (op 0x27 State:Sleep,
  FXOpcodes.cpp:2205): bloodrage + iwd2 elven immunity, the sleep/stand-up
  AnimationStateChange stance effects (the animation opcode lands later, so
  resolveEffect degrades to a no-op), the HELPLESS|SLEEP state, the no-awaken/
  prone spell states and the sleep icon. Wired the improved-invisibility branch
  to the real createEffectCopy + applyEffect — 2 more test groups.
  FXOpcodes.cpp 34% → 35% (101/377), Actor.cpp 69% → 70%.

## 2026-11-15 — round 589: AnimationStateChange + Cure:Panic (Batch 213)

- Ported fx_animation_stance (op 0x8a AnimationStateChange, FXOpcodes.cpp:4508
  — living-only setStance) and fx_cure_panic_state (op 0xa1, base state cure +
  State:Panic effect removal). AnimationStateChange unblocks the State:Sleep
  sleep/stand-up stance effects end-to-end (verified by an integration test
  wiring getOpcodeDesc into the fxqueue so applyEffect dispatches) — 2 more
  test groups. FXOpcodes.cpp 35% → 36% (103/377).

## 2026-11-15 — round 590: wire AddBonusSpells into RefreshEffects (Batch 214)

- Closed the P1 spellbook-slot-model gap: the slot model (SlotCount/
  SlotCountWithBonus) and BonusSpells/ClearBonus were already ported and tested,
  but AddBonusSpells was an unfilled service seam. Wired it: refreshEffects now
  calls spellbook.clearBonus() in the cleanup head (Actor.cpp:2675) and the
  addBonusSpells seam defaults to Actor.applyBonusSpells (Actor.cpp:2721–2738 —
  the BG2 cleric/druid WIS priest bonus; the IWD2 per-class casting-stat path
  rides an addBonusSpellsIWD2 seam pending the class system) at the tail
  (Actor.cpp:2873). Verified idempotent across refreshes (clear then re-apply,
  no accumulation) — 2 more test groups. Actor.cpp 70% → 71%. Removed
  spellbook-slot-model from the pending queue.

## 2026-11-15 — round 591: pcf_morale panic/recovery PCF (Batch 215)

- Ported pcf_morale (Actor.cpp:827–862) and pcf_morale_break (864–868), wired
  into registerDefaultPCFs (IE_MORALE/IE_MORALEBREAK): negative morale clamps to
  0, low morale (<= break, break != 0) triggers Panic unless suppressed by an
  ACF_OVERRIDE current action, cutscene, the game state-override flag+time, or
  first run (oldValue 0); rising morale recovers panic (only if genuinely just
  recovered) and clears actions; otherwise morale clamps to 20; SetCircleSize
  rides a seam. Added the Actor.panic seam (the RunAway forced-flee AI). This
  lands the morale half of the state-override-limbs P2 item — 5 new tests.
  Actor.cpp 71% → 72%. The charm/dire-charm OverrideActions gate (Actor.cpp:4004)
  remains (overrideActions is a host seam).

## 2026-11-15 — round 592: OverrideActions forced-action AI (Batch 216)

- Completed the state-override-limbs P2 item: ported OverrideActions
  (Actor.cpp:3998–4035) with CheckCharmOverride (3938 — domination/dire charm
  Parameter2 modes force AttackReevaluate), CheckConfusionOverride (3968 — the
  random Attack/RandomWalk/NoAction per round), ForceOverrideAction (3929 —
  generateAction + stop + addAction), the berserk and feeblemind arms, and the
  state-override flag+time suppression gate. Wired as the default for the
  services.overrideActions seam (Scriptable.update). Added Timers.
  lastOverrideCheck. Made getAdjustedTime/checkCharmOverride defensive against
  partial fxqueue mocks (optional method calls) — 5 new tests. Actor.cpp
  72% → 73%. Removed state-override-limbs from pending.

## 2026-11-15 — round 593: spell-protection opcode family (Batch 217)

- Ported the spell-protection family: Protection:School (0xcc, IMM_SCHOOL +
  spelltrap overlay), Protection:SecondaryType (0xcd, IMM_SECTYPE), Protection:
  Spell (0xce — Resource != SourceRef grants IMM_RESOURCE, else first-apply
  ABORTs the incoming spell), Protection:SchoolDec (0xdf) and Protection:
  SecondaryTypeDec (0xe0 — the Parameter1 < 1 remove-effect guard, the latter
  uses the bounce overlay). Added Actor.setOverlay (Actor.cpp:10340 — sets the
  IE_SANCTUARY overlay bit through the PCF) and the OV import; PlayRemoveEffect
  rides a playRemoveEffect seam — 3 more test groups. FXOpcodes.cpp 36% → 38%
  (108/377), Actor.cpp 73% → 74%.
- Faithful clamp pinned: IE_IMMUNITY clamps to MAXIMUM_VALUES[203]=255 (verified
  against the upstream table), so the high decrementing-protection bits
  (SCHOOL_DEC=0x800) clamp away — the tests assert the overlay, not the bit.

## 2026-11-15 — round 594: bounce spell-protection family (Batch 218)

- Ported the bounce family (9 opcodes): Bounce:Opcode/SpellLevel/School/
  SecondaryType/Spell (the non-decrementing BNC_* bits on IE_BOUNCE via
  STAT_BIT_OR_PCF = NewStat MOD_BITOR, with the BOUNCE2 portrait icon) and
  Bounce:SpellLevelDec/SchoolDec/SecondaryTypeDec/SpellDec (the Parameter1 < 1
  remove-effect guard; SpellLevelDec also vetoes dead targets and uses the
  BOUNCE icon). Added the BNC import and the STAT_BIT_OR_PCF helper — 2 more
  test groups. FXOpcodes.cpp 38% → 41% (117/377).

## 2026-11-15 — round 595: level drain + offhand/right hit modifiers (Batch 219)

- Ported fx_leveldrain_modifier (op 0xd8, FXOpcodes.cpp:6199 — the dead veto,
  max-HP reduction capped at maxhp-1 via mod*4, IE_LEVELDRAIN add, the five
  save bonuses, the to-hit mod/2 estimate, the six thieving-skill 20*mod drains,
  lore, the LEVELDRAIN icon, and the first-apply current-HP drop),
  fx_cure_leveldrain (op 0xe0, restoration removes the drain effects), and the
  OffhandHitModifier/RightHitModifier (0x131/0x132, IE_HITBONUSLEFT/RIGHT
  STAT_MOD) — 2 more test groups. FXOpcodes.cpp 41% → 43% (121/377).

## 2026-11-15 — round 596: ToHit/MovementRate/CastingSpeed modifiers (Batch 220)

- Ported fx_to_hit_modifier (op 0x133, FXOpcodes.cpp:2551 — additive via
  ToHit.HandleFxBonus, absolute/percent set the base when permanent else the
  fx-bonus delta; SPECIAL_UNDO flag), fx_movement_modifier (op 0x7e,
  FXOpcodes.cpp:4088 — free-action/aegis veto, cutscene no-op, the bg1
  BREAKABLE_WEAPONS rate fixups 9/10→8 & 11/30→15, the EE mode-5 multiplicative
  stacking percentage, and the HASTED icon on increase), and
  fx_castingspeed_modifier (op 0xbd, IE_MENTALSPEED STAT_MOD) — 3 more test
  groups. FXOpcodes.cpp 43% → 45% (124/377).

## 2026-11-15 — round 597: MinimumHP/SetTraps/ToHitBonus modifiers (Batch 221)

- Ported 3 more simple STAT_MOD modifiers: MinimumHPModifier (op 0xd0,
  IE_MINHITPOINTS), SetTrapsModifier (op 0x115, IE_SETTRAPS), ToHitBonusModifier
  (op 0x116, IE_HITBONUS, SPECIAL_UNDO) — 1 more test group. FXOpcodes.cpp
  45% → 46% (127/377). RemoveCurse/MassRaiseDead deferred (need the unported
  Inventory.UnEquipItem / Actor.Resurrect infrastructure). A transient
  GRB_TEST_DATA failure did not reproduce across two consecutive clean runs.

## 2026-11-15 — round 598: UnEquipItem + RemoveCurse (Batch 222)

- Ported Inventory.unEquipItem (Inventory.cpp:1071–1088 — the undroppable veto
  unless NO_DROP_CAN_MOVE, the cursed-equipped-slot veto unless removecurse,
  ClearCurrentStanceAnims via a seam, and clearing the EQUIPPED flag) and
  fx_remove_curse (op 0x1a, FXOpcodes.cpp:2029 — the PST Parameter2==1
  JumbleCurse branch, and the inventory loop that unequips cursed equipped
  items, moves them to the backpack, and drops them on failure; removes the
  ApplyEffectCurse effects). DropItem rides a seam (unported). 2 more test
  groups. FXOpcodes.cpp 46% → 47% (128/377).

## 2026-11-15 — round 599: Resurrect + MassRaiseDead (Batch 223)

- Ported Actor.resurrect (Actor.cpp:5455–5508 — the dead-state guard, keep
  IF_FROMGAME + set ACTIVE/VISIBLE, clear the dead bit, reset GENERAL to
  humanoid + state + avatarremoval, reset deadArea, optional reposition,
  morale 10, revive at 1 HP, stop + EMERGE stance, and the death-variable
  readjust: KAPUTZ decrement under APP_DEATHVAR else the SPRITE_IS_DEAD/_DEAD
  local zeroed) and the deadArea field. Ported the FXOpcodes Resurrect helper
  (resurrectCore — move to the caster's area via moveBetweenAreasCore then
  revive) and fx_mass_raise_dead (op 0x130, NO_ACTOR, revives the whole party)
  — 3 more test groups. FXOpcodes.cpp 47% → 48% (129/377), Actor.cpp 74% → 75%.

## 2026-11-15 — round 600: Cure:Death + Death opcodes (Batch 224)

- Ported fx_cure_dead_state (op 0x20 Cure:Death, EFFECT_TAMING — raise dead /
  resurrection via resurrectCore, only when the target is dead) and fx_death
  (op 0x0d Death/Death2/Death3, FXOpcodes.cpp:1418 — the eye-of-the-spirit
  abort, the iwd2 death-ward guard on Death2, the full Parameter2 damage-type
  switch with the flame/petrified/frozen states + GORE audio seams, the
  disable-chunking bit clear, the non-cold frozen/petrified cure, morale 10,
  the cutscene XP suppression, and Damage(0)+Die(killer,giveXP); the party-wipe
  DeathWindowPlot rides an onEveryoneDead seam). Aligned Actor.die to the
  upstream (killer, grantXP) signature — 2 more test groups. FXOpcodes.cpp
  48% → 50% (133/377).

## 2026-11-15 — round 601: power-word + alignment opcodes (Batch 225)

- Ported fx_power_word_kill (op 0xd1 — eye-of-the-spirit abort, the stat-below-
  limit kill, default 60 HP, gemrb any-stat extension), fx_kill_creature_type
  (op 0x37 — IDS match converts the effect into a normal Death), fx_power_word_
  sleep (op 0xd9 — stat-below-limit sleep translated into a State:Sleep effect
  with the round-based duration), fx_alignment_invert (op 0x38 — the compressed
  GNE/LNC alignment lookup tables for both/good-evil/lawful-chaotic switching)
  and fx_alignment_change (op 0x39) — 4 more test groups. FXOpcodes.cpp
  50% → 52% (138/377).

## 2026-11-15 — round 602: PowerWordStun + charm opcodes (Batch 226)

- Ported fx_power_word_stun (op 0xd2 — stat-below-limit stun, default 90, the
  1dx/2dx/3dx duration scaling translated to State:Stun) and fx_set_charmed_state
  (op 0x05 State:Charmed / ControlCreature, FXOpcodes.cpp:1141 — the bloodrage/
  prot-from-evil/general vetoes, eye-of-the-mind abort, newest-charm suppression,
  the caster-enemy/player-charmed latches in DiceThrown/DiceSides, and the full
  Parameter2 switch: charmed/dire-charm/domination/thrall EA modes with the
  display-string seams). NO_LEVEL_CHECK flag on State:Charmed — 2 more test
  groups. FXOpcodes.cpp 52% → 54% (141/377).
- Charm EA law pinned: a non-party target charmed by a GOOD caster becomes
  EA_CHARMED, but charmed by an ENEMY caster stays EA_ENEMY; party members become
  EA_CHARMEDPC/EA_CHARMED by caster allegiance.

## 2026-11-15 — round 603: imprisonment opcodes (Batch 227)

- Ported fx_imprisonment (op 0xd3, FXOpcodes.cpp:6020 — the (fake) familiar
  IsVariable special-casing: 1 removes the actor, 2 kills + neutralizes,
  3 neutralizes, else clears the game familiar block + removes; then avatar
  removal, the PRISON icon, SendDiedTrigger, stop, and LeaveParty for party
  members) and fx_freedom (op 0xd4 Cure:Imprisonment — removes the imprisonment
  and maze effects). Added the Actor.sendDiedTrigger seam (the neighbour
  notification + ally morale hit is a later slice) — 2 more test groups.
  FXOpcodes.cpp 54% → 55% (143/377).

## 2026-11-15 — round 604: Maze opcode (Batch 228)

- Ported fx_maze (op 0xd5, FXOpcodes.cpp:6059 — the combat-only Parameter2
  version gated on combatCounter, the INT-based duration via
  GameData.getIntelligenceBonus columns 3/4 + LuckyRoll LR_NEGATIVE, the
  DELAY_PERMANENT→INSTANT_LIMITED fix for bg2 spwi813, the cutscene no-op, and
  avatar removal + MAZE icon + stop). Added the gameData ctx seam and the LR
  import — 1 more test group. FXOpcodes.cpp 55% → 56% (144/377).

## 2026-11-15 — round 605: avatar removal + cures + damage luck (Batch 229)

- Ported 7 opcodes: ACVsDamageTypeModifier2 (IWD alias of the per-type AC
  handler), AvatarRemovalModifier (0x13b STAT_SET), Cure:Intoxication (0xa4,
  removes the IntoxicationModifier effects + zeroes the base stat),
  Cure:Sanctuary (0xa0, clears IE_SANCTUARY + the Overlay:Sanctuary effects),
  Cure:CasterHold (0xa3, removes PauseTarget + setWait 0), DamageLuckModifier
  (0xfa STAT_MOD), and Cure:Petrification (0x2b — base state cure plus the iwd2
  auto-join of exportable non-party actors: joinParty, EA_PC, the DEFAULT/
  DPLAYER2 script slots, and the PETRIFIED icon removal) — 3 more test groups.
  FXOpcodes.cpp 56% → 58% (151/377).

## 2026-11-15 — round 606: non-cumulative buff opcodes (Batch 230)

- Ported the four non-cumulative buffs: AidNonCumulative (0x81 — the Parameter1
  d8 temp-HP roll, max-HP + first-apply current-HP add, the five save bonuses,
  to-hit + damage bonus), BlessNonCumulative (0x82 — removes Bane on first
  apply, to-hit/damage/morale), ChantNonCumulative (0x83 — luck), and
  HolyNonCumulative (0x84 — STR/CON/DEX). Each guards against re-application via
  its STATE_* bit; the EE portrait icon + color mod ride seams — 3 more test
  groups. FXOpcodes.cpp 58% → 60% (155/377).

## 2026-11-15 — round 607: luck/XP/gold/reputation modifiers (Batch 231)

- Ported 7 modifiers: LuckCumulative (0x85, SS_LUCK + luck + damage-luck),
  ExperienceModifier (0x68, BASE_MOD XP), ExploreModifier (0x126),
  AuraCleansingModifier (0xbc), MoraleBreakModifier (0x6a, permanent doesn't
  stick), GoldModifier (0x69 — non-party gold stat vs the party gold on the game
  object with the additive/absolute/percent modes and the FIXED_MORALE_OPCODE
  sign flip), and ReputationModifier (0x6c — individual reputation or the EE
  party-reputation modes with the 100 lower limit) — 2 more test groups.
  FXOpcodes.cpp 60% → 62% (162/377). IE_EXPLORE clamps to 1 (boolean flag).

## 2026-11-15 — round 608: melee/strength/berserk/misc modifiers (Batch 232)

- Ported 10 modifiers: MeleeHitModifier (0x11c), MeleeDamageModifier (0x11d),
  StrengthBonusModifier (0x60, exceptional strength base/modified),
  CheckForBerserkModifier (0xf5), BerserkStage1Modifier (0xf6),
  BerserkStage2Modifier (0xf7, also sets STATE_BERSERK), DontJumpModifier
  (0xb8), OffscreenAIModifier (0x125, also activates), ExistanceDelayModifier
  (0x126, upstream IE_EXISTANCEDELAY typo kept), NPCBump (0x12c) — 1 more test
  group. FXOpcodes.cpp 62% → 65% (172/377).

## 2026-11-15 — round 609: generic/level/surge/concealment/miscast (Batch 233)

- Ported 10 opcodes: the four generic effects (EnchantmentBonus,
  MinimumBaseStats, SpellFocus, SpellResistance — handled elsewhere, just
  stick), LevelModifier (0x61), ForceSurgeModifier (0x118, absolute set),
  WildSurgeModifier (0x119), TurnLevelModifier (0x121), SetConcealment (0x123,
  melee low-byte / ranged high-byte on IE_ETHEREALNESS), and MiscastMagicModifier
  (0x3c — the mage/priest/innate spell-failure + dead-magic modes with the gemrb
  set-value extensions 6/7/8; the upstream fallthroughs written explicitly) —
  2 more test groups. FXOpcodes.cpp 65% → 68% (182/377).

## 2026-11-15 — round 610: wizard/priest spell-slot bonuses (Batch 234)

- Ported fx_bonus_wizard_spells (op 0x2a WizardSpellSlotsModifier,
  FXOpcodes.cpp:2291) and fx_bonus_priest_spells (op 0x40
  PriestSpellSlotsModifier, FXOpcodes.cpp:2755): Parameter2 0 doubles memorizable
  slots up to Parameter1, the HoW 0x200 mode (wizard doubles at Parameter1;
  priest adds Parameter1 and returns early — the upstream asymmetry kept), and
  the level-bitfield mode adding Parameter1 slots per set level, all via
  Spellbook.setMemorizableSpellsCount(bonus=true) — 2 more test groups.
  FXOpcodes.cpp 68% → 69% (184/377).

## 2026-11-15 — round 611: scripting/identify/title/blur/set-stat (Batch 235)

- Ported 7 opcodes: ScriptingState (0x11a, indices <= 100), IgnoreDialogPause
  (0xc2), Identify (0x95, party identify mode + EF_IDENTIFY event seam),
  TitleModifier (0x120, TITLE1/TITLE2), State:Blur (0x41, death veto + PST
  non-stacking renewal), Stat:SetStat (0x124, the EE stat translation: 400 →
  encumbrance, 387+ → damage-bonus-type via DamageBonusModifier2, the 256-386
  gap rejected), and State:Helpless (alias of the unconscious setter) — 2 more
  test groups. FXOpcodes.cpp 69% → 71% (191/377).

## 2026-11-15 — round 612: overlay opcodes (Batch 236)

- Ported the six overlay opcodes: Overlay:Sanctuary (0x99, SS_SANCTUARY
  non-stacking + IE_SANCTUARY, the locked-palette presentation rides a seam
  gated by ENHANCED_EFFECTS), Overlay:Entangle (0x9a), Overlay:MinorGlobe
  (0x9b, globe bit 0), Overlay:ShieldGlobe (0x9c), Overlay:Web (0x9d, web +
  held + helpless), Overlay:Grease (0x9e). The globes veto dead targets; the
  entangle/grease/web veto free action/aegis. Added the STAT_SET_PCF helper —
  2 more test groups. FXOpcodes.cpp 71% → 73% (197/377).

## 2026-11-15 — round 613: mirror image / stoneskin / color opcodes (Batch 237)

- Ported MirrorImageModifier (0x9f, dead/zero veto, PST mirror state, the
  reflection/mirror-image spell states, IE_MIRRORIMAGES), StoneSkinModifier
  (0xd7, zero/dead veto, the EE dice-roll + stoneskin/ironskin spell states,
  IE_STONESKINS + icon, the gradient rides a seam), and the 8 color opcodes
  (Color:SetPalette/SetRGB/SetRGBGlobal/PulseRGB/PulseRGBGlobal/BriefRGB/
  DarkenRGB/GlowRGB — SetColorMod/SetColor presentation seams with the
  HackColorEffects off-hand gradient fixup; BriefRGB is instant) — 3 more test
  groups. Crossed 200 registered opcodes and 3000 unit tests. FXOpcodes.cpp
  73% → 76% (207/377).

## 2026-11-15 — round 614: remove/dispel opcodes (Batch 238)

- Ported EffectQueue.removeLevelEffects (EffectQueue.cpp:1603 — dispel by power
  level with school/secondary-type matching, the dispellable filter, and the
  remove-first one-resource mode; the mschool/msectype feedback rides a seam)
  and 6 opcodes: RemoveEffect (0x151, by resource / by param special case / by
  opcode), RemoveImmunity (0x10a, Protection:Spell by resource), DispelSchool
  (0xdc), DispelSecondaryType (0xdd), DispelSchoolOne (0xe5), and
  DispelSecondaryTypeOne (0xe6) — 2 more test groups. FXOpcodes.cpp 76% → 78%
  (213/377).

## 2026-11-15 — round 615: protection opcodes (Batch 239)

- Ported 7 protection opcodes: Protection:SpellLevel (0x66, minor-globe bit per
  level <= 9 + IMM_LEVEL), Protection:SpellLevelDec (0xc8, decrementing, the
  Parameter1 < 1 remove guard + BOUNCE2 icon + spelltrap overlay),
  Protection:Backstab (0x124, IE_DISABLEBACKSTAB + EXTSTATE_NO_BACKSTAB +
  SS_NOBACKSTAB across bg2/how/iwd2), Protection:Tracking (0x134),
  Protection:Animation/Creature (generic), and Protection:Opcode2 (IMM_OPCODE)
  — 1 more test group. FXOpcodes.cpp 78% → 80% (220/377). The high immunity bits
  (IMM.LEVEL_DEC=0x400) clamp away under IE_IMMUNITY's 255 max (faithful).

## 2026-11-15 — round 616: chantbad/chaosshield/forcevisible/luck/misc (Batch 240)

- Ported 9 opcodes: ChantBadNonCumulative (0x89, luck sub), ChaosShieldModifier
  (0x12b, chaos shield stat + CSHIELD icon + bounce overlay), ForceVisible
  (0x88, cure invisibility + remove State:Invisible param 0/2 + the mislead
  puppet fix), LuckNonCumulative (0x86), FreeAction (0xa3, removes
  MovementRateModifier2), Icon:Remove (0xf0), and the generics
  CriticalMissModifier/IgnoreReputationBreakingPoint plus Cure:Invisible2
  (alias) — 2 more test groups. FXOpcodes.cpp 80% → 82% (229/377).

## 2026-11-15 — round 617: variable/spell-remove/timeless opcodes (Batch 241)

- Ported ModifyGlobalVariable (0x109, game.locals set/increment with the IWD
  empty-resource RETURN_TO_LONELYWOOD hack), ModifyLocalVariable (0x135,
  target.locals), Spell:Remove (0x93, the 8-char-resource onlyknown quirk +
  the mode 1/2 deplete loops), and TimelessState (0x136, IE_DISABLETIMESTOP) —
  2 more test groups. Spell:Learn deferred (needs the full Actor.LearnSpell
  chance-to-learn roll). FXOpcodes.cpp 82% → 84% (233/377).

## 2026-11-15 — round 618: Actor.LearnSpell + Spell:Learn (Batch 242)

- Ported Actor.learnSpell (Actor.cpp:6405–6476 — the known-spell short-circuit,
  innate auto-memo, the LS_STATS chance-to-learn roll with the specialist-mage
  ±15 school adjustment vs the intelligence bonus, the book-mask lookup, the
  learn display + XP reward via shareXP; the IWD2 kit/book-mask lookups and the
  presentation ride seams) and fx_learn_spell (op 0x92 Spell:Learn, Parameter1
  XOR LS_STATS) — 2 more test groups. FXOpcodes.cpp 84% → 85% (234/377).

## 2026-11-15 — round 619: presentation opcodes (Batch 243)

- Ported 6 presentation opcodes riding host seams (rule 5): PlaySound (0xac,
  dead veto + spatial sound), DisplayString (0x8b, dead veto + the
  protection-from-display-string guard + the src/2da random-text seams),
  ScreenShake (0x10d, the shake vector by mode 0/1/2), Sparkle (0x29, map
  sparkle), PlayVisualEffect (0xd6, dead veto + Protection:Animation suppression
  - VVC playback), VisualSpellHit (0x8d, the shtable VVC) — 2 more test groups.
    FXOpcodes.cpp 85% → 87% (240/377).

## 2026-11-15 — round 620: Spell:Cast / Spell:CastPoint (Batch 244)

- Ported fx_cast_spell (op 0x92, FXOpcodes.cpp:4741 — the dead-owner veto, the
  non-actor target detection at a point via the tilemap container/door/info-point
  lookups, mode 0 ForceSpellRES action + ImmediateEvent, mode 1 caster-level /
  mode 2 provided-level DirectlyCastSpell with the SpellResRef save/restore) and
  fx_cast_spell_point (op 0x94, the ForceSpellPointRES action + DirectlyCastSpellPoint
  modes) — 2 more test groups. FXOpcodes.cpp 87% → 88% (242/377).

## 2026-11-15 — round 621: save bonus / name / weather / overlay (Batch 245)

- Ported 10 opcodes: SaveBonus (0x145, all five saves), ChangeName (0x67,
  setName seam), ChangeWeather (0x12f, StartRainOrSnow with WB_TYPEMASK=3 seam),
  DisableOverlay (0x123), MovementRateModifier2/3/4 (aliases of the movement
  handler — slow/forced/IWD2), and the generics ChangeCritical/DamageVsCreature/
  EnchantmentVsCreatureType — 1 more test group. FXOpcodes.cpp 88% → 90%
  (252/377).

## 2026-11-15 — round 622: SummonCreature / UnsummonCreature (Batch 246)

- Ported fx_summon_creature (op 0x43, FXOpcodes.cpp:2876 — the EAM allegiance
  table by Parameter2 (IESDP-wrong-values note kept), the CreateUnsummonEffect
  companion, and the SummonCreature infrastructure seam) and fx_unsummon_creature
  (op 0x44 — doesn't work on PCs; non-party with an area plays the vanish VVC +
  DestroySelf, otherwise the effect is kept for later) — 2 more test groups.
  State:Nondetection was already ported (avoided a duplicate). FXOpcodes.cpp
  90% → 91% (254/377).

## 2026-11-15 — round 623: pause/state-set/berserk/petrification (Batch 247)

- Ported 5 opcodes: PauseTarget (0xa5, caster-hold stat, Parameter1 defaults 1),
  State:Set (0xe9, IWD2/EE spell state vs HoW extstate bits + the SS_KAI
  damage-luck maximization), State:Berserk (0x03, how/bg2 PC-only veto,
  EquipBestWeapon seam, always-berserk/blood-rage modes), State:Petrification
  (0x87, eye-of-the-stone abort, leave-party + SendDiedTrigger + the
  protagonist-mode party-wipe check), and registered DamageBonusModifier2
  (the per-type damage handler) — 2 more test groups. FXOpcodes.cpp 91% → 93%
  (259/377).

## 2026-11-15 — round 624: reveal/detect/portrait opcodes (Batch 248)

- Ported 8 opcodes: InvisibleDetection (0xc1, IE_SEEINVISIBLE), Reveal:Creatures
  (0x76, never works in any original engine), PortraitChange (0x6b, the gemrb
  2↔0 swap), Reveal:Area (0x75, FillExplored with the gemrb Parameter2
  extension), Reveal:Magic (0x78, glow on any dispellable effect), Reveal:Tracks
  (0x133, the tracks.2da entry), DetectAlignment (0x74, the GNE/LNC mask check
  with display/glow seams), and DisableRest (generic) — 2 more test groups.
  FXOpcodes.cpp 93% → 95% (267/377).

## 2026-11-15 — round 625: summon-disable/magical-rest/panic (Batch 249)

- Ported 8 opcodes: SummonDisable (0x10f, summon-disable + caster-hold, the
  Parameter2-1 avatar removal), MagicalRest (0x13c, instant Rest(8) + the fatigue
  effect/icon cure), State:Panic (0x18, bloodrage veto + eye-of-the-mind abort +
  the panic state with the flee-action/verbal seams), State:Hold3 (alias of the
  hold handler), State:HoldNoIcon2/3 (aliases of the no-icon hold), and the
  generics SaveVsSchoolModifier/ToHitVsCreature — 1 more test group.
  FXOpcodes.cpp 95% → 97% (275/377).

## 2026-11-15 — round 626: uncanny dodge / transparency / buttons (Batch 250)

- Ported EffectQueue.removeAllEffectsWithParamAndResource (EffectQueue.cpp:1587)
  and 4 opcodes: UncannyDodge (0x1cb, the low-byte value with the high "bitsy"
  part — IE_UNCANNY_DODGE is a byte stat so the high bits don't survive storage),
  TransparencyModifier (0x3f, fade in/out vs flat set, permanent base stat),
  DisableButton (0x90, the disabled-button bitfield with the iwd2 0-5 limit +
  EF_ACTION seam), RenableButton (0x117, removes by param+resource) — 1 more
  test group. FXOpcodes.cpp 97% → 98% (279/377).

## 2026-11-15 — round 627: bounce/store-var/spell-add/golem-stoneskin (Batch 251)

- Ported 5 opcodes: Bounce:Projectile (0xc5, IE_BOUNCE |= BNC_PROJECTILE),
  Variable:StoreLocalVariable (0x141, the variable name spreads across the
  resources; resaved not applied), Spell:Add (0xab, learn as innate memorized
  with the iwd2 shape/innate book-mask lookup), StoneSkin2Modifier (0x13a, golem
  stoneskin with the zero/dead vetoes + gradient seam), and Dither (0x72, never
  works in any original engine) — 1 more test group. FXOpcodes.cpp 98% → 99%
  (284/377).

## 2026-11-15 — round 628: movie/mapnote/mirror/floattext + honest recalibration (Batch 252)

- Ported 5 opcodes: PlayMovie (0x98, presentation seam), SetMapNote (0xfd) /
  RemoveMapNote (0xfe, delay if no map), MirrorImage (0x77, the 2-8 images by
  caster level / reflection=1, updates an existing MirrorImageModifier or
  translates to it), and FloatText (0x14a, the cynicism once-per-weapon / random
  list / verbal-constant / strref modes) — 1 more test group.
- **Honest recalibration:** FXOpcodes.cpp portPercent had drifted to 99 while the
  measurable opcode coverage was 284/377 (~75%). Tied it to the actual ratio
  (now 289/377 = 77%). The remaining 88 opcodes are the complex infrastructure-
  gated ones (apply-effect, item creation, sequencer, polymorph, monster
  summoning, teleport). Realistic coverage dips slightly but is now truthful —
  parity is design law, and an inflated ledger undermines the port tracking.

## 2026-11-15 — round 629: timestop/disintegrate/farsee (Batch 253)

- Ported 3 opcodes: Timestop (0xe7, halves the remaining duration then
  Game.TimeStop), Disintegrate (0x10c, the chunking-disabled veto + IDS match
  converting to a Death opcode with Parameter2 0x200), and Farsee (0xef, visual-
  range map-chunk reveal with the party EF_SHOWMAP=2 window branch and the
  unexplored-point guard) — 1 more test group. FXOpcodes.cpp 292/377 (77%).

## 2026-11-15 — round 630: turn-undead/protection-spell/remove-by-resource (Batch 254)

- Ported EffectQueue.removeAllEffectsByResource (the RemoveAllEffects(resource,
  timing) overload, EffectQueue.cpp:1473 — sane timing matches as-is, else
  timing-MAX is a mode: 1 equipping-only, 2 timed-only, 0 all) and exported
  MAX_TIMING_MODE; plus 4 opcodes: TurnUndead (0x6e, no-turnable/self veto +
  Parameter1 or owner turn-level), Protection:Spell2 (0xce, IWD targeting +
  first-apply ABORT), Protection:SpellDec (the fictional decrementing resource
  immunity), RemoveEffectsByResource (0x141) — 1 more test group. FXOpcodes.cpp
  296/377 (78%).

## 2026-11-15 — round 631: slow-poison/swap-hp/apply-effect-item (Batch 255)

- Ported 4 opcodes: SlowPoison (0xef, stretches poison/bleeding-wound effects —
  seconds→rounds, rounds→turns, and the points ×8 duration quirk kept:
  (duration-gametime)*8+gametime, Parameter1 ×7), SwapHP (0x157, caster/target HP
  swap with the mode-0 only-if-caster-has-more guard), ApplyEffectItem (0xb6,
  apply spell if the target has the item), ApplyEffectItemType (0xb7, by item
  type, immunities unchecked) — 1 more test group. Crossed 300 registered
  opcodes. FXOpcodes.cpp 300/377 (80%).

## 2026-11-15 — round 632: puppet-marker/sequencer-store (Batch 256)

- Ported 4 opcodes: PuppetMarker (0x108, links a puppet to its master via
  PUPPETMASTERTYPE/ID + the master's PUPPETID/TYPE, selfdestruct if the master is
  gone/dead), Sequencer:Store (0x100, the SEQUENCER portrait icon + deplete the
  four stored spells on first apply via the exists check), and the generics
  SetMeleeEffect/SetRangedEffect — 1 more test group. FXOpcodes.cpp 304/377 (81%).

## 2026-11-15 — round 633: apply-effect family (Batch 257)

- Ported the apply-effect family now that GameData.getEffect + EffectQueue.
  applyEffect are ready: ApplyEffect (0xb1, executes a file effect in place —
  inherits target/timing, re-rolls percents, the EE/bg2 bypass-once marker, the
  EE opcode Parameter3/4/IsVariable copy list, and the FirstApply+IsVariable
  queue-replacement hack), ApplyEffectCurse (0x11b, inherits RandomValue, never
  bypasses), ApplyEffectRepeat (0x110, the frequency modes 0-4 with the
  shorter-duration-duplicate suppression and the IsVariable portrait icon) —
  1 more test group. FXOpcodes.cpp 307/377 (81%).

## 2026-11-15 — round 634: effects-list/sequencer/projectile/monster-summoning (Batch 258)

- Ported 4 opcodes: ApplyEffectsList (0x146, IWD targeting then ApplySpell, or
  ApplySpellPoint for the SELF demon-summoning case), Sequencer:Activate (0x102,
  casts the 1-4 stored spells via DirectlyCastSpell then expires the store
  effect), RemoveProjectile (0x111, the clearair/2da/single-projectile modes with
  the cleanup + RemoveAllEffectsWithProjectile), MonsterSummoning (0x7f, the
  MONSUM/ANISUM 2da table by Parameter2 with the 5-9 hostile / else friendly
  allegiance and the unsummon companion) — 1 more test group. FXOpcodes.cpp
  311/377 (82%).

## 2026-11-15 — round 635: restore/iwdee-summoning/sequencer-create/replace (Batch 259)

- Ported 10 opcodes: RestoreSpells (0x105, RestoreSpellLevel seam),
  IWDEEMonsterSummoning (0x14b, the smtables 2da lookup + source-ally summon),
  Sequencer:Create (0x101, dupe guard + the EF_SEQUENCER=32 creation GUI event),
  Protection:Spell3 (0x144, IWD targeting + convert to Protection:Spell2 + the
  resisted-message seam + ABORT), ReplaceCreature (0x97, the exists guard + the
  silent/chunky/normal death modes with death vars + the no-unsummon replacement
  summon), RetreatFrom2 (alias of TurnUndead), and the generics CantUseItem/
  CantUseItemType/CastSpellOnCriticalHit/CastSpellOnCriticalMiss — 1 more test
  group. FXOpcodes.cpp 321/377 (85%).

## 2026-11-15 — round 636: teleport/seven-eyes opcodes (Batch 260)

- Ported 4 opcodes: RandomTeleport (0xde, random point within Parameter1 of the
  effect position), DimensionDoor (0x7c, the four modes: target-to-point,
  owner-to-target, target-to-saved-location with orientation, owner/target swap),
  SevenEyes (0x14f, the eye spell state + the EXTSTATE_EYE_MIND<<IsVariable bit +
  learn the eye spell on first apply), TeleportToTarget (0x112, jump to a random
  enemy farther than 20 with the white flash, enemy targeting rides a seam) —
  1 more test group. FXOpcodes.cpp 325/377 (86%).

## 2026-11-15 — round 637: drop-weapon/unlock/casting-glow/iwd-visual (Batch 261)

- Ported 5 opcodes: DropWeapon (0x108, drop by resource / equipped slot / given
  slot), Unlock (0x7d, unlock the door/container at the effect position when its
  lock difficulty is below 100), CastingGlow + CastingGlow2 (0x8c, the casting
  glow VVC with the animation/offset presentation riding a seam), and
  IWDVisualSpellHit (0xe9, the spell-hit projectile with the projectile server
  riding a seam) — 1 more test group. FXOpcodes.cpp 330/377 (88%).

## 2026-11-15 — round 638: drain/remove-creature/familiar-bond/dispel (Batch 262)

- Ported 5 opcodes: DrainItems (0xf3, bg2-only magic-item deplete), DrainSpells
  (0xf4, deplete Parameter1 priest/wizard spells until failure), RemoveCreature
  (0x96, destroy the target or the Resource-named actor), FamiliarBond (0xc3,
  on STATE_NOSAVE familiar death the protagonist loses 1 CON via a created
  ConstitutionModifier effect), DispelEffects (0x3a, the TobEx/EE magic-weapon
  dispel upper-word modes + the level-based RemoveLevelEffects/DispelEffects) —
  1 more test group. FXOpcodes.cpp 335/377 (89%).

## 2026-11-15 — round 639: proficiency/change-backstab/critical-hit (Batch 263)

- Ported Actor.isCriticalEffectEligible (Actor.cpp:7320 — the weapon/category/
  attack-type filters) + the ITEM_AT_PROJECTILE/MAGIC/BOW constants, and 4
  opcodes: Proficiency (0xe9, only raises the stat if the previous value was
  smaller, MAX_STATS guard), ChangeBackstab (0x154, sets BackstabResRef),
  CriticalHitModifier (0x12d, the eligibility filters then the critical-hit
  bonus), and HLA (generic) — 1 more test group. FXOpcodes.cpp 339/377 (90%).

## 2026-11-15 — round 640: bardsong/cast-from-list/cast-on-condition/wish (Batch 264)

- Ported 4 opcodes: ChangeBardSong (0xfb, removes the other permanent song
  effects except Parameter2 then sets BardSong), CastFromList (0xd6, the UAW
  all-mage vs 2da-spells ActionLevel with SetCustomSpellInfo), CastSpellOnCondition
  (0xe8, Fire Shield/contingency — deplete the stored spells, the CONTINGENCY
  icon, the Myself/LastHitter/NearestEnemyOf/Nearest target selection, the
  trigger-condition check rides a seam), GenerateWish (0x137, the wishcode WIS
  table roll rides a seam) — 1 more test group. FXOpcodes.cpp 343/377 (91%).

## 2026-11-15 — round 641: weapon-immunity/disable-casting/contingency (Batch 265)

- Ported 4 opcodes: Protection:Weapons (0x78, the enchantment/magical/silver/
  twohanded/cursed/cold-iron immunity mask/value/level switch, corrected value
  put back in Parameter1), VisualAnimationEffect (0x79, never works in any
  original engine), DisableCasting (0x91, the iwd2/bg2 casting-disable bitfields
  with the mage-spell warning), CreateContingency (0xea, cutscene veto + dupe
  guard + the EF_SEQUENCER creation GUI event + LastSpellOnMe) — 1 more test
  group. FXOpcodes.cpp 347/377 (92%).

## 2026-11-15 — round 642: spelltrap/animation-id/damage-animation (Batch 266)

- Ported 4 opcodes: Spelltrap (0x103, the spell-trap overlay + icon, the
  Parameter3 spell-level restore, gone-to-zero/dead removal), AnimationIDModifier
  (0x35, the non-permanent/remove/permanent animation-id modes with the
  zero-value avatar-removal crash guard), DamageAnimation (0x9a, the
  PlayDamageAnimation seam with the Parameter1 gemrb extension + PST critical
  high-byte), and AnimationOverrideData (generic) — 1 more test group.
  FXOpcodes.cpp 351/377 (93%).

## 2026-11-15 — round 643: familiar/set-trap/alter-animation/cutscene (Batch 267)

- Added the Game FamiliarOwner/familiarBlock fields (Game.h:276,283) and ported
  5 opcodes: FindFamiliar (0xc0, the familiar-block/protagonist guards + the
  alignment-based familiar lookup with the ToB "25" suffix quirk, GetFamiliar
  seam), FamiliarMarker (0xc4, the ToB upgrade + familiar block/owner
  bookkeeping), SetTrap (0xfc, the trap-limit/under-attack guards + placement
  seam), AlterAnimation (0x153, the area-animation alteration seam), CutScene2
  (0x152, the cutscene saved-locations seam) — 1 more test group. FXOpcodes.cpp
  356/377 (94%).

## 2026-11-15 — round 644: item-usability/modal-state/find-traps/crash (Batch 268)

- Added the Actor Modal enum + Modal.State field (Actor.h:50,293) and ported 8
  opcodes: Usability:ItemUsability (0x13f, the TobEx/EE actor-name/scripting-name/
  IDS check with the Power 0-blocks / Power 1-restricts marker), ModalStateCheck
  (0x16b, the modal-state eligibility query), FindTraps (0x96, the detection
  rides a seam), and the safe no-op crash slots (_Crash_, MakeUnselectable,
  Spell:ApplySpellOnMove, DisplayEyesOverlay, Unknown — unimplemented EE slots)
  — 1 more test group. FXOpcodes.cpp 364/377 (97%).

## 2026-11-15 — round 645: item-creation infrastructure + Item:* opcodes (Batch 269)

- Ported the item-creation infrastructure: GSUtils.createItemCore (GSUtils.cpp:
  1485, resref→CREItem with charge counts, a=-1 uses item defaults, random-item/
  sanitize seams) and Inventory.addSlotItemRes/setSlotItemRes (Inventory.cpp:
  1638,1659, remainder-to-ground / kill-slot on empty). Then 7 opcodes:
  Item:CreateDays (0xff, day expiry), Item:CreateMagic (0x6f, magic slot + the
  IWD two-handed/shield block + equip), Item:CreateInSlot (0x8f), Item:
  CreateInventory (0x7a, EE random 3-resource choice + familiar→protagonist),
  Item:Equip (0x71), Item:Remove (0x70), Item:RemoveInventory (0x7b, selective
  bitfield), with the MaybeTransformTo expiring-create→delayed-remove helper —
  1 more test group. FXOpcodes.cpp 371/377 (98%).

## 2026-11-15 — round 646: final FXOpcodes — ALL 375 active opcodes ported (Batch 270)

- Ported the last 4 opcodes: Polymorph (0x87, the exists-fail cleanup + the
  polymorph-cache stat copy with the animation-only mode), ProjectImage (0xec,
  the mislead/project-image/simulacrum CopySelf modes with the half-HP /
  illusion-sex / half-level-drain rules), StaticCharge (0x108/0x14d, the
  dead/petrified/frozen dissipate + charge decrement + delayed random-enemy
  strike), WingBuffet (0xeb, the 16-direction push with the large-creature
  immunity) — 1 more test group.
- **MILESTONE: all 375 active FXOpcodes.cpp opcodes are now ported.** The only
  unregistered name is Cure:ImprovedInvisible, which is commented out in the
  upstream effect table (FXOpcodes.cpp:496) and thus not an active opcode.
  FXOpcodes.cpp portPercent 98 → 99.

## 2026-11-15 — round 647: detect-illusion resolution (Batch 271, P2 leaf)

- Completed the P2 detect-illusion leaf: replaced the FindTraps seam with the
  faithful resolution (FXOpcodes.cpp:4840–4937) — the find-traps/secret-door/
  auto skill setup (3ED search×7 vs bg2 traps/detect-illusions stats), the
  door/container/trap detection seams, and the detect-illusion core: neighbours
  in half-visual-range (capped 15), SEX_ILLUSION copies destroyed, otherwise a
  LR_NEGATIVE lucky roll vs the detect-illusion skill, then CureInvisibility +
  RemoveLevelEffects over levels 0-8 for the illusion school (5). The earlier
  FindTraps seam test was updated to the new door seam — 1 new test group.

## 2026-11-15 — round 648: rest door-closing + tileset transition (Batch 272, P2 leaf)

- Completed the P2 party-rest-orchestration leaf: Door.cantAutoClose (Door.h:110),
  TileMap.autoLockDoors (TileMap.cpp:113, the bg1 RANDOM_BANTER_DIALOGS random
  closing), Map.autoLockDoors/changeMap (Map.cpp:3449, the extended-night tileset
  swap with the day-lightmap fallback, the reload rides a seam), and wired
  Game.advanceTime to close doors + play the day/night transition movie
  (restmov.2da cols 1/2 via getDayNightMovie), suppressed for scripted changes —
  1 new test group (batch272).
