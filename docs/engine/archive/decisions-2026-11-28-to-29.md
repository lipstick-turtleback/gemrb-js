# Decision log 2026-11-28 to 2026-11-29

Archived verbatim from [`decisions.md`](../decisions.md) on 2026-12-04 (rule 7: the live log had grown to 14 291 lines). Entries, dates and headings are unchanged.

## MoveGlobalsTo destination preparation (2026-11-28)

`MoveGlobalsTo` moves matching party members before NPCs and synchronously loads
the destination for the party (`core/GameScript/Actions.cpp:698–731`,
`core/GameScript/GSUtils.cpp:1382–1395`). The resource-preparation seam now
defers the whole action before either roster changes when a matching party
member needs an uncached destination. NPC-only batches retain the upstream
loaded-map check. A headless action-queue test pins retry, roster integrity,
and execution of the next action after preparation. The NPC branch also tests
`findMap`'s index against zero: the JS lookup returns -1 for a missing map,
while upstream's `FindMap` returns a pointer. Tests cover a missing destination
and a loaded destination at index zero.

## Saved-location and party travel preparation (2026-11-28)

`RestorePartyLocation`, `ExitPocketPlane` and `TeleportParty` use synchronous
`MoveBetweenAreasCore` calls in GemRB (`core/GameScript/Actions.cpp:646–651,
663–696,1538–1558`, `core/Game.cpp:2590–2604`). The shared asynchronous resource
seam prepares every destination needed by these actions before any actor moves
or saved locations are cleared. The original roster order, last-location
fallback and familiar handling remain in the action bodies. Headless tests cover
multiple destinations, a later party joiner, retained versus cleared location
lists, and a familiar-only teleport.

## VAR record layout correction (2026-11-28)

`Interface::LoadInitialValues` reads a 40-byte text block followed by a dword
(`core/Interface.cpp:1869–1883`). The disconnected `VarFile.js` decoder used a
40-byte stride and read the dword over the end of the variable name. It now
decodes 44-byte records; its raw result retains the first record, while the
existing initial-value loader skips that record as upstream does. Synthetic
coverage uses a full 32-byte name, a nontrivial unsigned value and consecutive
records. Wiring default values into GAM import remains separate work.

## GAM initial global variables (2026-11-28)

GAM import invokes `Interface::LoadInitialValues("GLOBAL")` after item expiry
when the global table is empty, and otherwise restores the stored variables
(`plugins/GAMImporter/GAMImporter.cpp:198–216`). Boot injects the existing
loader through the `core->` service seam; the filesystem is rooted at the game
directory (`core/Resources/game-sources.js`), so the root path is an empty
string. A headless boot test reads a synthetic root `var.var`, checks expiry
ordering and scope filtering, and confirms stored globals do not load defaults.
PST KAPUTZ parsing and its initial-value branch remain unported.

## Script random values and global tint (2026-11-28)

`SetGlobalRandom` uses the script update's shared `RandomNumValue` in its
non-dice branch; it does not make a new random draw (`core/GameScript/Actions.cpp:113–125`,
`core/GameScript/GameScript.cpp:1874`). `SetGlobalRandomPlus` binds the same
handler (`GameScript.cpp:962`); its duplicate body was removed. The dice branch
uses the canonical roll when no runtime override is supplied. Tests pin both
IDS names, invalid ranges, the shared value and the dice arguments.

`SetGlobalTint` writes a `Color` with byte-sized channels and opaque alpha to
the current window manager (`Actions.cpp:5714–5718`, `includes/RGBAColor.h:14–25`).
Boot now supplies the dynamic `core->GetWindowManager` seam; the old runtime
property was never wired, so the action silently did nothing. A booted IDS
dispatch test pins the manager connection, and a headless test pins byte wrapping.

## Effect caster-level fallback verification (2026-11-28)

Reviewed `EffectQueue::AddEffect` against `core/EffectQueue.cpp:458–486` and
the `GetCasterObject` macro (`core/EffectQueue.h:83`). The existing port copies
the sender or owner ID before resolving a missing caster level through the game;
an explicit level bypasses the lookup and an absent caster leaves zero. Tests
exercise those cases and a booted creature queue's lookup through the live
game roster. The code body was already faithful; its verification marker is
now backed by these headless tests.

The same audit found that `CheckMagicResistance` never displayed its success
message: it called a nonexistent service with a string key, while boot supplied
no named-constant display delegate. It now sends `HCStrings.MagicResisted` to
`DisplayMessage::DisplayConstantStringName` in white and emits GemRB's resisted
effect log (`core/EffectQueue.cpp:981–989`). A booted queue test checks the
actual display-message arguments; the resistance test checks that non-resisted
effects do not emit the message.

## Fog geometry driver and dice-roll verification (2026-11-28)

`FogRenderer` selects geometry from `VideoDriver::CanDrawRawGeometry` and
submits both edge fans and smoothing to that driver's `DrawRawGeometry`
(`core/FogRenderer.cpp:37–44,191–278,334–341`). The port incorrectly looked
for a separate service, so a geometry-capable driver rendered nothing. It now
uses the video driver; a missing driver method or host implementation logs the
failure. A headless `Video` test checks vertices, alpha, blend flags, smoothing
and viewport borders through the actual driver contract.

Reviewed `Interface::Roll` (`core/Interface.cpp:2250–2265`) and pinned the
nonpositive guards, 100/101-dice boundary, generator consumption and inclusive
die draws. The existing implementation is faithful. Corrected the thieving spec:
pickpocket uses the shared script-update `RandomNumValue`, not `Roll(1,0,0)`
(`core/GameScript/GameScript.cpp:1874`, `core/GameScript/Actions.cpp:4694–4697`).

## Fog viewport extent (2026-11-28)

`Map::DrawMap` passes `GetSize()` to `FogMapData` (`core/Map.cpp:1162–1170`);
that delegates to the WED tile map's 64-pixel cell extent
(`Map.cpp:3007–3010`, `core/TileMap.cpp:357–359`). The port instead multiplied
search-map dimensions by 16×12. Search-map height is rounded in 12-pixel rows,
so a 64-pixel map could be treated as 72 pixels high and its southern fog
border started too late. The engine now passes the tile-map extent and logs
missing required render dimensions. A headless `DrawMap` test drives the real
fog renderer with a 64-pixel map and a 72-pixel search grid, asserting the
border begins at the map edge.

## Video primitive and fog border contracts (2026-11-28)

Verified `ApplyFlagsForColor` and `DrawRect` against `core/Video/Video.cpp:270–302`:
half transparency replaces alpha with 128, `COLOR_MOD` adds `MOD`, and handled
color flags are removed without changing the input color. A headless test pins
the full flag tuple at the driver. `FogRenderer::DrawVPBorders`
(`core/FogRenderer.cpp:334–387`) now has a full-path test for all four
overscan fills and clipped, mirrored BAM edges through `Video::BlitSprite`
(`core/Video/Video.cpp:178–202`). Both implementations matched the oracle.

The video driver service dispatcher now preserves the service object's receiver
for every driver method. This is a JS platform-seam requirement corresponding to
GemRB's virtual driver calls (`core/Video/Video.h:148–189`); previously
stateful method-style adapters lost `this`. Tests cover both rectangle and raw
geometry dispatch.

## Video display and clip contracts (2026-11-28)

`Video::CreateDisplay` assigns its `Size` by value and resets the clip only if
the driver succeeds (`core/Video/Video.cpp:39–52`). `SetScreenClip` copies an
unclamped `Region` when `toScreen` is false (`Video.cpp:148–158`). The port
aliased both inputs, allowing later caller mutations to change engine state.
It now copies them. Missing or invalid injected video initialization and display
creation methods log and fail rather than returning a fabricated success; this
preserves the required virtual-driver contract and `Interface::InitVideo`'s
failure path (`core/Video/Video.h:118–121`, `core/Interface.cpp:1083–1092`).
Headless tests cover input mutation, clipped and unclipped regions, missing and
failing driver calls, and the Interface initialization path.

The fullscreen flag also changes only after the driver accepts the transition,
as in `plugins/SDLVideo/SDL20Video.cpp:1078–1100`. The former fallback marked a
missing or failed driver as successful. That refusal now logs and leaves the
previous state intact; the current web driver has no fullscreen transition seam
and therefore reports failure until that platform implementation is supplied.

## VFS ResolveCase parity (2026-11-28, r1279)

- `ResolveCase` now follows `VFS.cpp:298–375` literally: an exact existing path
  wins; a multi-component path validates its first component before recursing;
  each later component uses an exact check and then `FindMatchInDir`; recursion
  continues only after a found component; and a missing component leaves the
  remaining suffix untouched. The first-component requirement is an upstream
  quirk, not a generalized all-component case fixer.
- `FindMatchInDir` keeps the ASCII `stricmp` and multibyte `UTF8_stricmp`
  branches (`CString.h:27–34`, `UTF8Comparison.cpp:18–104`). Exact existence is
  reconstructed from directory listings so a case-insensitive host `existsSync`
  cannot prematurely accept a differently cased path.
- Two host-boundary deviations remain explicit: GemRB's `"."` root listing is
  the portable filesystem's empty path, and a real absolute OS path uses the
  optional `resolveAbsolutePathSync` provider before the game-root walk. Missing
  hosts, provider failures and unresolved paths log instead of failing silently.
- `batch49-vfs.test.js` pins exact and single-component lookup, UTF-8 matching,
  recursive correction, missing/intermediate/first-component behavior, the
  case-sensitive bypass, mount-root absolute paths, and the absolute provider's
  receiver and result. The native `readonly_mmap`/`munmap` pair remains the only
  unchecked VFS slice.

## Video base-class verification (2026-11-28, r1280)

- Reviewed every remaining `Video` marker against `Video.cpp:17–346`,
  `Video.h:57–204` and `globals.h:160–165`. The constructor builds both 256-entry
  gamma tables and initializes every frame field; destruction tears buffers down
  exactly once; buffer creation keeps the driver's default format; and buffer
  destruction removes only the first matching drawing-stack occurrence.
- The display, input, refresh, drawing and raw-geometry wrappers now pin argument
  order, default tint/fill flags, geometry identity, service-provider receiver
  and return propagation. Native rasterization, display/input implementations
  and wait timing remain the documented video-driver host seam; absent optional
  services return their established defaults and log rather than silently
  throwing.
- Corrected two parity defects found by the review. `SpriteGetPixelSum` rejects
  a non-positive or fractional ratio with a contextual ERROR and `null` instead
  of silently producing black from an invalid upstream assertion
  (`Video.cpp:243–265`). `SwapBuffers` truncates host milliseconds before FPS-cap
  arithmetic, matching `GetMilliseconds`'s integer `tick_t`
  (`globals.h:160–165`), and still skips already-late waits, waits only the
  remaining interval, updates `lastTime` on every path, clears the clip and
  forwards the event-poll result (`Video.cpp:121–146`).
- `batch52-video.test.js`, together with the existing blit/raster/scale/window
  pins, covers all 32 previously unchecked Video members (53 focused cases).
  All Video markers are now verified; structural `partial` status remains only
  because native driver implementations are host-side, not because engine-side
  base-class behavior is missing.

## GameScript flag vocabularies verified (2026-11-28, r1281)

- Verified the five remaining `ScriptFlags` constants against
  `GameScript.h:69–84,252,292–313`: `ACF_FOLLOW_DONE = 0x10000000`,
  `TF_APPLIED = 2`, `TF_ADDED = 4`, `TF_NONE = 0`, and
  `AF_RESTRICTED = 16`. `game-script.test.js` pins all five values.
- Kept the upstream namespaces distinct: `ACF_*` are action-execution flags,
  the first `TF_*` block is stored trigger state, and the later `TF_*`/`AF_*`
  block is link metadata. Repeated numeric values across those namespaces are
  intentional and are not aliases.
- Upstream currently has no consumers of these five macros. In particular,
  `AF_RESTRICTED` documents a possible future player-script restriction, not a
  behavior to invent here; `ACF_FOLLOW_DONE` is a legacy Follow marker with no
  current use. This increment verifies the vocabulary only and changes no
  runtime dispatch. All ScriptFlags markers are now verified.

## EffectQueue save/removal verification (2026-11-28, r1282)

- Verified `RemoveAllEffects(const ResRef&)` (`EffectQueue.cpp:1421–1470`):
  only live effects with the matching source are tombstoned; a non-actor owner
  stops before spell lookup; the first extended header supplies the permanent
  undo features; only `INSTANT_PERMANENT` effects with `SPECIAL_UNDO` are
  copied and reversed via unsigned `0xffffffff - Parameter1`; the copy is
  applied with `(owner, effect, 1, 0)` without mutating the source spell, then
  the spell is released. `effectqueue.test.js` pins each branch and the exact
  reversed value.
- Verified `CheckSaves`' IWD2 evasion limb (`EffectQueue.cpp:1044–1059`): thief
  level > 1 or any monk level zeroes damage and returns `FX_NOT_APPLIED`.
  Empty/non-spell sources display `Evaded2`; spell sources resolve the spell,
  substitute its name into `RESOURCE`, and display `Evaded1`. A missing spell
  logs instead of failing silently. `actor-saves.test.js` pins both feedback
  paths, token substitution, and the level-1 thief's ordinary half-damage path.
- Updated the saving-throw, stat-mod and modal-state specs, whose older text
  still described the already-ported source undo as backlog. All EffectQueue
  markers are now verified; 47 focused tests pass.

## Display and script-table verification sweep (2026-11-28, r1283)

- Verified `DisplayMessage::ResolveStringRef` (`DisplayMessage.cpp:37–40`):
  the port forwards the exact StrRef to `GetString` with `STRING_FLAGS_RESOLVE_TAGS`
  and returns the resolved value. `batch35-displaymessage.test.js` pins the service
  receiver, arguments, and return value.
- Verified the `IDSSymbol`/`IDSDialogObject` layout laws (`GameScript.cpp:1666–1734`):
  object counts come from `OBJECT_IDS_COUNT`; object-field count subtracts
  `EXTRA_PARAMETERS_COUNT`; dialog counts and field names fall back to the object
  table when their dialog rows are absent; explicit `DIALOG_IDS_ORDER` entries are
  one-based in the data and zero-based in memory. `script-tables.test.js` pins both
  an explicit dialog layout and the complete object fallback.
- Fixed a real dispatch-identity divergence in `DialogLinks.js`: `NIDSpecial10`,
  `NIDSpecial11`, and `NIDSpecial12` now share the exported canonical `noAction`
  handler, matching GemRB's three identical `GameScript::NoAction` bindings
  (`GameScript.cpp:835–837`; `Actions.cpp:98–101`). `dialog-links.test.js` pins shared
  function identity, zero action flags, and successful no-op execution.
- Cleared three tracked unchecked markers. `DialogLinks` retains its unused
  `BD.NUMERIC` constant marker because upstream's only consumer is commented out;
  it is not falsely reported as fully cleared. 37 focused tests ran (36 passed,
  one real-data test skipped).

## Actor weapon-enchantment verification (2026-11-28, r1284)

- Verified `AdjustEnchantment` (`Actor.cpp:9552–9615`) and its
  `ModifyWeaponDamage` call (`Actor.cpp:9620–9621`). The first matching
  `EnchantmentVsCreatureType` effect overrides the base value after IDS, optional
  item-type and hand-slot gates; the first `EnchantmentBonus` then adds its bonus
  after its item-type and hand-slot gates. All twelve bonus selectors match
  upstream, including case 0's comparison against the original weapon enchantment.
- Fixed an unsigned-arithmetic divergence: the C++ result is `ieDword`
  (`includes/ie_types.h:30`), so the port now wraps the final addition with
  `>>> 0`. The damage-path test pins `0xffffffff + 1` reaching `WeaponImmunity` as
  zero rather than `4294967296`.
- `actor-verify.test.js` pins every selector and negation, IDS wildcard/mismatch,
  item and hand filters, override-then-bonus order, no-effect fallback,
  wraparound, and the exact immunity arguments. The weapon-immunity spec no
  longer describes the already-wired function as unported. All Actor tracked
  markers are now verified; 17 focused tests pass.

## Unknown FX opcode verification (2026-11-28, r1285)

- Verified `fx_unknown` against `FXOpcodes.cpp:8667–8671`. The explicit
  `Unknown` descriptor carries `EFFECT_NO_ACTOR`, logs one `ERROR` record with
  opcode, `Parameter1`, `Parameter2`, and resource, then returns
  `FX_NOT_APPLIED`; `EffectQueue` consequently expires the effect. This is
  distinct from an unbound opcode, which has no descriptor and returns `ABORT`.
- `fxopcodes.test.js` now dispatches a bound `Unknown` effect without an actor
  and pins the exact formatted message, log owner/level, result, and expiry.
  The handler needed no runtime change; its final tracked marker is verified.

## GSUtils.cpp canonical home consolidation (2026-11-28, r1286)

- Moved every GSUtils.cpp action core out of `ActionLinks.js` (the Actions.cpp
  counterpart) into `GSUtils.js`, ordered as upstream: ClickCore through
  MoveGlobalObjectCore, including both MoveNearerTo overloads, SpellCore,
  SpellPointCore, AttackCore and EscapeAreaCore. `ScriptVariables.js` (Set/Check
  variable family, `GSUtils.cpp:1753–1888`) merged into `GSUtils.js` and was
  deleted; `GetPolygon2DA` and `OverrideStatsIDS` moved from `StatTriggerLinks.js`.
  Reason: AGENTS.md's "one canonical home per GemRB module".
- Deleted duplicates: ActionLinks' local `SC`, `CC` and `FLEE` vocabularies now use
  `ScriptFlags.js` (`SC`, new `CC`, `RunAway`; `GameScript.h:61–67,265–274,315–319`),
  and its runtime `getSpellDistance` wrapper now calls the single GSUtils export
  with the runtime's gamedata.
- `RunAwayFromCore` (`GSUtils.cpp:2617–2679`) differed from upstream in three
  ways, now fixed: pst `int1Parameter` promotes `RunAwayFlags::NoInterrupt` for the
  whole call (`:2632`); the distance is gated on speed alone with
  `gamedata->GetStepTime()` (`:2662–2666`), resolved through `Map.getStepTime` when
  the actor has an area and gamedata otherwise, with a logged warning when neither
  exists (rule 12); morale uses `NewBase(…, MOD_ABSOLUTE)` (`:2676`). Pinned in
  `runaway-core.test.js`.
- Still scattered: `BeginDialog` stays in `DialogLinks.js` with its own
  `talkPosition`/`approachPoint`/`approachTarget` copies of
  GetTalkPositionFromScriptable/MoveNearerTo. Reconcile them with the GSUtils.js
  versions before moving it, because the dialog copies route through the
  `dialogMovement` seam.

## BeginDialog joins GSUtils.js; dialog movement stand-in removed (2026-11-28, r1287)

- `BeginDialog` (`GSUtils.cpp:1109–1361`) moved from `DialogLinks.js` into
  `GSUtils.js`. Its private `talkPosition`, `approachPoint` and `approachTarget`
  helpers duplicated `GetTalkPositionFromScriptable` (`:1044–1073`) and both
  `MoveNearerTo` overloads (`:1606–1682`); they were deleted and BeginDialog now
  calls the canonical functions with upstream's `MNT::FinalDistance` (`:1176`) and
  `MNT::NoRelease` (`:1193`).
- Removed the `dialogMovement` runtime option from `GameScript.js`. It was a
  home-grown walk/exit seam that only tests supplied; upstream calls
  `Actor::WalkTo`/`UseExit` directly. `dialog-links.test.js` now observes the
  actor's own methods and sets `runtime.gameControl` as `boot.js` does.
- `MoveNearerTo` had dropped upstream's ERROR (non-actor, `:1612`, `:1654`) and
  WARNING (no exit, `:1623`) logs; restored through the `runtime.log` seam used by
  the other GSUtils cores (rule 12). The scriptable overload now resolves its point
  with `GetPositionFromScriptable(target, p, false)` (`:1634`).
- One-home cleanups: `BD` moved to `ScriptFlags.js` (`GameScript.h:277–290`);
  `GAME_TOB` (`Game.h:198`) is exported once from `Game.js` instead of being
  redeclared in `DialogHandler.js` and `DialogLinks.js`.
- GSUtils.cpp and GSUtils.h are now `ported`: every function has its counterpart
  in `GSUtils.js`. The exception is ResolveSpellName/ResolveSpellNumber, which
  stay in `Spell.js` and are re-exported there to avoid a Movable import cycle.

## BG2-side unchecked marker sweep (2026-11-28, r1288)

- `GameControl::DebugPaint` (`GameControl.cpp:1501–1521`) passed the game-pixel
  point straight to `TileProps`; upstream builds `SearchmapPoint tile { p }`
  first (`:1505`). Fixed. `DumpActorInfo` (`:842–873`) now pads its animation
  labels to width 10 (`{1:<{0}}`) and prints `{:#x}` values as `0x…` hex.
  `Log` only expands bare `{}`, so fmt format specs must be rendered by the
  caller. A search found no other spec placeholders in engine log calls. Both are
  pinned in `gamecontrol-debug.test.js`.
- `Spellbook::dump` (`Spellbook.cpp:1126–1154`) matched upstream. Pinned in
  `spellbook-dump.test.js`. The pst `marked` object alias (`GameScript.cpp:1169`)
  is pinned in `object-alias.test.js`. `BD_NUMERIC` (`GameScript.h:288`) was
  reviewed; its only use is commented out (`Actions.cpp:2238`).
- `VFS` `readonly_mmap`/`munmap` (`VFS.cpp:595–635`) are recorded platform-boundary
  deviations, not unverified transcriptions. Native mmap ownership cannot cross the
  engine seam, and `MappedFileMemoryStream` reads whole bytes through the
  filesystem contract. Both keep their names and refuse with a logged WARNING.
- The AREImporter and CREImporter file headers no longer say "unverified" or
  "wired later", and no longer point at the deleted `@grb/core` package. Both
  files are verified in the ledger, and `importCreature` already loads effects,
  inventory and spellbooks.
- After this sweep, the only remaining unchecked markers are the 54 in
  `IWDOpcodes.js` (IWD-only, after BG2:EE per the sequencing rule).

## Duplicate header-constant sweep (2026-11-28, r1289)

- The `EffectQueue.h` stat macros (`:84–112`: STAT_GET/ADD/SUB/BIT_OR/SET/SET_PCF/
  BIT_OR_PCF/MUL/MOD, BASE_SET/ADD/SUB/MUL/MOD) are now exported once from
  `EffectQueue.js`. FXOpcodes, IWDOpcodes and PSTOpcodes import them instead of
  each defining its own identical copy.
- `MAX_TIMING_MODE` (`Effect.h:45`) lives only in `Effect.js`. `ITEM_AT_*` and
  `ITEM_LOC_WEAPON` (`Item.h:69–77`) use `Item.js`'s `ITEM_AT`/`ITEM_LOC` instead of
  flat copies in Actor.js and ITMImporter.js. `GEM_OK`/`GEM_ERROR`
  (`includes/errors.h:10–11`) come from `errors.js`. `IE_SPELL_TYPE_SONG` and
  `LS_MEMO` (`Spellbook.h:36,53`) come from `Spellbook.js`.
- `EF_PORTRAIT`/`EF_ACTION` (`Interface.h:156–157`) now use `Interface.js`
  `EventFlags` in Game, DialogHandler, Actor and GameControl. `Scriptable.js` keeps
  local values because importing `Interface.js` there closes
  Interface → Actor → Selectable → Scriptable before
  `class Selectable extends Scriptable` evaluates. The same cycle keeps its
  `SELECT_QUIET` and `CS_PARTY_AI` copies of Game.h values.
- Left alone on purpose: per-format names (`SIGNATURE`, `HEADER_SIZE`) are distinct
  per plugin. GUIScripts constants mirror the Python `GUIDefines`, which duplicate
  core values upstream too.
- The generic rule is recorded as lessons-learned Lesson 25.

## CreateEffect stand-in removed from Spell/Item (2026-11-28, r1290)

- `Spell.js` and `Item.js` each had a private `defaultCreateEffect` stand-in for
  `EffectQueue::CreateEffect` (`EffectQueue.cpp:307–322`). Both left `Target`,
  `ProbabilityRangeMax` and `Pos` at their `Effect` defaults. Production reached it:
  `Scriptable` calls `Spell.addCastingGlow` with its own services, which supply no
  `createEffect`, so casting glows had `ProbabilityRangeMax = 0` and no
  self-target.
- The static opcode overload is now one exported `createEffect` and the stand-ins
  are deleted (rule 13). Its upstream home is EffectQueue, but it lives in leaf
  `Effect.js`: importing `EffectQueue.js` from Spell/Item closes
  EffectQueue → Actor → Selectable → Scriptable before the class-extends chain
  evaluates. `EffectQueue.js` re-exports it, and its instance `createEffect` keeps
  the EffectRef overload (`:356–363`) and delegates. `spell.test.js` pins the glow's
  `Target`, `ProbabilityRangeMax` and invalid `Pos`.

## LoadGemRBINI scalar keys (2026-11-28, r1291)

- The port read only the GFFlags half of `Interface::LoadGemRBINI` plus
  MaximumAbility/INIConfig/TextCursorBAM. New `loadGemRBINIScalars`
  (`Interface.cpp:1529–1603`) applies the rest after the flags, in upstream order:
  `FistStat` (→ `CFGCache.fistStat`, `Actor::SetFistStat`), `StepTime` (default 566),
  `GroundCircleBAM1..3` with the `/N` scale-down suffix, `TextScreenSpeed` (default
  100), the PST `VOODOO_VISUAL_RANGE = 34`, `MaxFXOpcode` in the dictionary, and the
  `MinWidth`/`MinHeight` floor on `config`.
- Real bug fixed: `GameData.TextScreenSpeed` was never set, so it stayed 0 and
  `GUIScript`'s text-screen pacing (`ticksPerLine`, `GUIScript.cpp:433`) was 0. BG2's
  gemrb.ini says 175.
- `boot.js` no longer hard-codes BG2's `StepTime` 566. The `fistStat: IE_CLASS` actor
  service is removed: nothing read it, and `SetupFist` reads `CFGCache.fistStat`. Both
  values now come from the game type's ini (rule 15).
- Corrected a false comment: `GroundCircleBam` does have an upstream writer
  (`:1560–1574`), so the LoadSprites circle block is live for games that set those keys.
- The host's GameControl frame now starts at the ini floor (640×480 for BG2) instead of
  0×0. `apps/game` resizes it to the canvas, so its view is unchanged.
- Pinned in `interface-gemrbini.test.js`.

## Palette resrefs from gemrb.ini (2026-11-28, r1292)

- `boot.js` loaded the gradient palettes from the literal BG2 names `MPALETTE`/`MPAL256`.
  Upstream's `LoadPalette<16/32/256>` (`Interface.cpp:536–539`) reads the
  `Palette16/32/256` resrefs that LoadGemRBINI assigns from the game type's ini
  (`:1524–1526`). Boot now reads those keys (rule 15; PST/IWD2 use other names). A scan
  of BG2's `[resources]` values found no other literal copies in boot.js.

## QuickSave ToB check uses GameCheck.IsTOB (2026-11-28, r1293)

- `boot.js`'s quicksave keymap row guessed ToB from the worldmap, `currentCampaign` or
  GAM expansion because "this host has no start screen". `GUISAVE.QuickSavePressed`
  (`GUISAVE.py:153–161`) uses `GameCheck.IsTOB` (`GameCheck.py:64–65`): worldm25 exists
  **and** `oldgame == 0`. An unset var is `None` upstream (`GUIScript.cpp:4059–4063`),
  so a ToB slot needs the start screen's choice. That choice is ported (`Start.js` sets
  `oldgame`). Boot now calls the ported `GameCheck.isTOB`, and the host guess is deleted
  (rule 13).
- `save-filesystem.test.js` had pinned the guess. It now sets `oldgame = 0`, as
  `bg2/Start.py` does, before expecting the ToB quicksave slot.

## Actor ground circles read the canonical table (2026-11-28, r1294)

- `Actor.setCircleSize` read `services.groundCircles`. Boot set that to an empty array
  "for now", so actors never received circle sprites even after LoadSprites loaded them.
  Upstream reads `core->GroundCircles[csize][idx]` (`Actor.cpp:528`). The actor now
  reads Interface.js `getGroundCircle` and clamps with the exported `MAX_CIRCLE_SIZE`
  (`Interface.h:194`). The boot seam and the `maxCircleSize` service are deleted. BG2's
  ini has no GroundCircleBAM keys, so its circles still come from the video driver's
  circle drawing. PST's circle BAMs now reach actors. Pinned in
  `ground-circle-source.test.js`.

## DrawCircle uses the ported GlobalColorCycle (2026-11-28, r1295)

- `Selectable.drawCircle` blended a hovered circle at a fixed midpoint, with a comment
  saying the color cycle was not ported. `GlobalColorCycle` is ported
  (`GUIAnimation.js`), advanced each frame (`Interface.cpp:1058–1061`), and already
  used by GameControl and Button. DrawCircle now calls
  `globalColorCycle.blend(overColor, selectedColor)` (`Selectable.cpp:45`), so hover
  circles shimmer as upstream.
- The PC dimming check compared RGB triples. Upstream compares `Color` with alpha
  against `ColorGreen/Blue/Red` (`:48`), and so does the port now. Pinned in
  `selectable-circle-color.test.js`.

## SnapPortraitWindow ported; truthful GUI hook logs (2026-11-28, r1296)

- `PortraitWindow.SnapPortraitWindow` (`PortraitWindow.py:400–443`) is ported. It moves
  PORTWIN beside WIN_TOP (lifting it when there's room) or restores it to the right
  border, and the module-global `OriginalH` keeps unsnap-before-snap a no-op.
  `GUICommonWindows.snapPortraitWindow` calls it directly after its prerequisites
  (`GUICommonWindows.py:275–286`) instead of an unwired `svc` hook. With the default
  `GUIEnhancements = 63`, snapping stays off as upstream. Pinned in
  `snap-portrait.test.js`.
- `SelectionChanged` logged "UpdatePortraitWindow / CloseContainerWindow not ported"
  whenever its hook was missing. Both are ported, and `apps/game` wires them
  (`gui-window.js:598–599`). The messages now say no hook is bound.

## Inventory slot overlay borders (2026-11-28, r1297)

- `UpdateInventorySlot` (`InventoryCommon.py:1074–1152`) noted "Button borders are not
  ported yet", so inventory, container and ground slots showed no overlays. Ported in
  full: border 0 (blue) for unidentified items or items with no identified name, border
  1 (green) for scrolls the PC can still learn (GemRB's `GE_MARK_SCROLLS`, on under the
  default `GUIEnhancements`), and border 2 red when
  `CanUseItemType(SLOT_ALL, item, pc, Equipped)` refuses or yellow for its UMD bit. Also
  `SetButtonAnchor` (`GUICommon.py:813–817`) and EE scrolls' second icon cycle.
- The signature now carries upstream's `pc` and `Equipped`. `UpdateSlot` passes
  `SlotType & SLOT_INVENTORY == 0` (`:808`), and Container/GUIINV pass their PC. The
  scroll function lookup is lazy, as upstream only reads `item["Function"]` inside the
  enhancement branch.
- The container test stubs gained the real contract surface (`itemTypes.canUseItemType`,
  Button `setBorder`/`enableBorder`/`setAnchor`). Pinned in
  `inventory-slot-borders.test.js`. GUISTORE's own `SetupBorders` (`GUISTORE.py:267`)
  for store item buttons is still open.

## GUIScript game checks go through GameCheck (2026-11-28, r1298)

- `apps/game`'s `windowServices`, which the inventory, container and store windows
  receive, carries the GameCheck probes as **booleans** (`isPST: false`). InventoryCommon
  and GUISTORE called them as `svc.isPST?.()`. Optional chaining only skips
  null/undefined, so `false?.()` throws "is not a function" in the live host. The
  affected paths were right-clicking a scroll (`openItemInfoWindow`), auto-identify,
  container info text, scroll-failure strings, the new slot anchor, and a BG2 temple's
  cure list with raise-dead rows (`GUISTORE.py:764–775`). Unit stubs passed functions,
  so they never saw it.
- These scripts now call the GameCheck functions over `svc.gameType`
  (`GameCheck.py:13–63`), the law the host derives both shapes from
  (`gui-window.js:426–429`). The tests now pass `gameType: "bg2"` instead of
  function-style checks. Recorded as lessons-learned Lesson 26.

## Store shopping slot overlays (2026-11-28, r1299)

- `SetupBorders` (`GUISTORE.py:267–280`) is ported. It arms three filled overlays per
  item button: ID in BG2/EE navy, PST dark red or the IWD blue; unusable; disabled.
  `bindStoreShoppingWindow` applies it to `LBTN`/`RBTN` (controls 5+i / 13+i,
  `:312–313`, `:344–360`). Redraw follows `SetupItems` (`:1643–1734`): every overlay
  off, then border 1 when `CanUseItemType(SLOT_ANY, …, pc)` refuses, border 2 for
  PC-side items the store won't take, and border 0 for unidentified items (SHOP_ID,
  `Store.cpp:97–99`).
- The shopping window's structure is still a restructured port (row lists, selection
  maps), not a line-by-line transcription; only the border law was added. Steal and
  identify windows' `SetupBorders` calls (`:510`, `:568`, `:576`) remain open. Pinned in
  `gui-inventory.test.js` on classic and EE data. The real-data helper now carries the
  host's `gameType`.
- r1300 follow-up: steal and identify now call `SetupBorders` as well
  (`GUISTORE.py:510`, `:561–577`). The identify window previously toggled a border 0
  that was never created, so its unidentified overlay could not show. The steal redraw
  applies `SetupItems(…, steal=True)`: unusable and unidentified overlays, no
  not-sellable border.

## Store SellSum/BuySum laws (2026-11-28, r1301)

- `RedrawStoreShoppingWindow` (`GUISTORE.py:1182–1257`) prices a selected unidentified
  item (SHOP_ID, `Store.cpp:97–99`) at **1** in `SellSum` (`:1226–1227`), and
  `SellPressed` credits `SellSum` (`:1131`). The row label still shows the full
  `GetRealPrice` (`SetupItems :1688`). The port paid the full price. New
  `StoreSession.saleQuote` carries the upstream quote; `sellSelected` and the sell total
  use it.
- Buy now enables only when `BuySum` is positive **and** the selected entry count fits
  the free backpack slots (`:1244–1247`). Sell enables on a positive `SellSum`. From the
  inventory (bags), each item counts 1 and the price labels stay empty (the `Inventory`
  branch).
- Pinned in `store-session.test.js` (unidentified sale = 1 gold; the identified batch
  fixture now sets `IDENTIFIED`) and in the real-data `gui-inventory.test.js` (a full
  backpack disables Buy).

## Store refusals follow upstream (2026-11-28, r1302)

- The shopping and steal windows opened error windows with invented English text ("The
  container is full.", "The store will not buy that item.", "The item could not be
  stolen."). Upstream's only player-facing refusal there is
  `ErrorWindow(itemstoocostly)` (`GUISTORE.py:1067–1069`, strref 11047). A failed
  `ChangeStoreItem` only logs (`GUIScript.cpp:7493–7603`). Other refusals now log a
  WARNING (rule 12) and show nothing.
- `StealPressed` plays `DEF_STOLEN` whenever the skill check passes, even if the item
  then fails to fit (`:1593–1596`). The port does the same now.
- r1302 follow-up: the MessageWindow expand/contract buttons carried invented English
  tooltips. Upstream sets none (`MessageWindow.py:186–194`), so they are removed. A sweep
  of GUIScripts found no other invented player-facing English strings.

## MessageWindow SetMWSize follows upstream (2026-11-28, r1303)

- `SetMWSize` clamped the expand/contract buttons inside the window ("GUIW13 overhangs
  by four pixels") and resized the window to a host-supplied `maxWidth`. Upstream
  (`MessageWindow.py:154–174`) keeps the authored button frames, raises the expand
  button above the contract button unless the size is small, and changes only the
  window's `y`/`h`. Both home-grown changes are removed (rule 13). The `maxWidth` seam
  was a no-op anyway, since `apps/game` passed the window's own width. It is gone from
  the host. Checked in the browser on BG2:EE AR0601: expanding to the medium size lays
  out as upstream, with no errors.
- Kept for now: the scroll-position restore after a resize (`atEnd`). Whether upstream's
  TextArea autoscroll already covers it needs its own check.

## SnapPortraitWindow crash fix; HUD test re-pinned (2026-11-28, r1304)

- r1296's `snapPortraitWindow` called `win.getFrame()`, which engine views don't have:
  the frame is the `.frame` property (`View.Frame()`). Closing a top window
  (`TopWindowClosed` → `SnapPortraitWindow(False)`) threw in the browser. Its unit test
  passed only because the fake windows had `getFrame`. Fixed, and
  `snap-portrait.test.js` now runs on a real `Window`, `Button` and `View`
  (lessons-learned 21).
- r1303's MessageWindow change left the EE `gui-hud.test.js` case failing: it had pinned
  the removed `maxWidth` cap (847 instead of the authored 1206) and the button clamp. It
  now pins upstream's law: authored width and button x unchanged. That commit went in
  with the failure because the gate command's `grep` masked the exit status. The gate now
  fails on any `✖`.

## Message-window resize scroll law (2026-11-28, r1305)

- `SetMWSize` now follows `MessageWindow.py:161–174` in order: position the
  expand button, resize the window, set its background and screen flags. Removed
  the added window update and window/text-area scroll calls. TextArea autoscroll
  belongs to text append (`TextArea.cpp:501–511`), not this resize script.
- A headless test uses real controls to pin resize order and ensure the script
  does not force either scroll position.

## Area initial variables (2026-11-28, r1306)

- `AREImporter.cpp:1581–1593` loads initial variables for the area resref when
  its ARE variable count is zero, then imports stored variables. The area
  importer now calls the same injected `LoadInitialValues` service used by GAM;
  missing service is logged. Saved local records suppress the fallback.
- A headless boot test uses a synthetic root `var.var` to verify scope filtering,
  the fresh-area default and saved-area precedence through the real loader.

## GAM chapter initialization and variable width (2026-11-28, r1307)

- `GAMImporter.cpp:234–239` creates an absent `CHAPTER` with `-1` after
  loading globals, except with `NO_NEW_VARIABLES`; saved and initial values
  win. The importer now performs that step.
- `ieVarsMap` stores `ieDword` values (`ie_types.h:147–180`): creation,
  assignment and increment now wrap to unsigned 32 bits. The first
  `IncrementChapter` therefore changes `0xffffffff` to zero. Headless tests
  cover saved and default chapters, the feature gate and wraparound.

## GAM load order and familiar defaults (2026-11-28, r1308)

- `GAMImporter.cpp:198–301` restores actor item expiry, globals and chapter,
  then journal, familiars and saved locations. The importer now preserves
  that order. If the familiar section is absent, it loads the nine entries
  from column zero of `familiar.2da` (`:262–279`); an existing section wins.
- A synthetic GAM and real 2DA parser pin the section-presence branch, all
  nine lookups, load order and the silent table-lookup flag.

## GUI effect-count binding (2026-11-28, r1309)

- `GemRB.CountEffects` (`GUIScript.cpp:11857–11871`) now resolves party and
  global actor ids and delegates named or wildcard counts to the effect queue.
  Signed `-1` arguments become `ieDword` wildcards, and resource/source filters
  retain their case-insensitive ResRef semantics (`EffectQueue.cpp:326–335,
2211–2228`). Missing actors and unregistered names are logged as port additions.
- Boot exposes the binding to GUI scripts; a headless test exercises the real
  effect queue through that service. The GUIMG contingency/sequencer windows
  and their button remain unported; CountEffects is their prerequisite.

## Live EE scripted-travel revalidation (2026-11-28, r1310)

- Revalidated the existing asynchronous travel seam against the real BG2:EE
  install on the proven AR0602 ↔ AR0601 route. Direct `Map::UseExit` travel
  rendered and entered both destinations; `Actor::UseExit` alone only latches
  the exit and does not initiate travel (`core/Map.cpp:357–395`,
  `core/Actor.cpp:11545–11551`).
- A forced cache miss retained an area-local NPC's current travel action and
  its next script action, then resumed both after browser preparation. Live
  `MoveGlobalsTo`, `ExitPocketPlane` and `RestorePartyLocations` probes passed,
  including forced uncached return trips and clearing saved destinations after
  the restored party arrived. `TeleportParty` remains headless-only because
  BG2:EE's action table does not expose that symbol.
- The existing `area-transfer.test.js` and `escape-area.test.js` suite passes
  all 28 cases, pinning direct, batch, familiar, failed-preparation and
  entry-resolution behavior. No engine change was needed: the audited handlers
  already match the synchronous oracle plus the documented preparation seam.
- Gates: unit 3928 passed / 0 failed / 268 skipped; EE 4004 / 0 / 192; demo
  4120 / 0 / 76; lint and formatting pass with the existing 86 warnings; web
  bundle builds.
- Forced preparation probes to AR0603 and AR0604 stalled while the AR0601/AR0602
  route passed. The observation is recorded without assigning a cause; it is a
  separate destination-view/resource diagnostic, not evidence against the
  verified travel actions. Scratch probes remain under `grb-tmp/`.

## Proficiency commit lifecycle (2026-11-28, r1311)

- `ProfsSave` (`GUIScripts/LUProfsSelection.py:429–451`) now follows the full
  BG2/EE order: chargen dispels existing Proficiency effects for the stat,
  non-dual saves preserve the old `0x38` class bits, dual-class saves move the
  old low stars into the high bits, every branch commits through
  `SetPlayerStat`, and every nonzero non-dual BG2/EE save applies a new
  Proficiency effect. The previous direct `actor.setBase` write skipped both
  the effect lifecycle and derived-stat refresh.
- `DispelEffect` delegates to `RemoveAllEffectsWithParam(Parameter2)`
  (`GUIScript.cpp:8547–8558`, `EffectQueue.cpp:1572–1598`), while `ApplyEffect`
  creates an `INSTANT_PERMANENT_AFTER_BONUSES` effect with `Parameter3 = 1`
  (`GUIScript.cpp:11790–11825`). The Proficiency opcode only raises a stat when
  the current value is smaller (`FXOpcodes.cpp:6706–6717`), so replacing rather
  than stacking the committed effect is required. Expired effects remain in the
  queue with `JUST_EXPIRED` until cleanup; tests count live effects separately.
- `gui-chargen-profs.test.js` pins creation, zero-save removal and repeated-save
  replacement with the real timing constants, plus classic/EE effect counts.
  `gui-levelup.test.js` now asserts the same one-live-effect invariant after
  Done. Adjacent dual-class and proficiency suites pass unchanged.
- A live BG2:EE Chromium probe opened the authored `GUICG:9` window, spent the
  pool, saved, reopened and saved again: the old effect became `JUST_EXPIRED`
  and exactly one live effect remained. The screenshot and scratch probe stay
  under `grb-tmp/`.
- Gates: unit 3929 passed / 0 failed / 268 skipped; EE 4005 / 0 / 192; demo
  4121 / 0 / 76; lint and formatting pass with the existing 86 warnings; web
  bundle builds.

## Saved-area STARTARE fallback (2026-11-28, r1312)

- `GAMImporter::LoadGame` first resolves an empty `CurrentArea` from
  `STARTARE`, using row 0 except when the table has exactly nine rows; only
  then does `PlayMode * 3` select the normal/tutorial/extension group
  (`plugins/GAMImporter/GAMImporter.cpp:158–170`). A matching non-PST party
  record subsequently overrides the fallback and sets both `CurrentArea` and
  `AnotherArea` (`:176–182`). The boot loader previously always used row 0.
- `resolveSavedGameArea` now owns that importer law. Boot calls it before ARE
  loading, preserving the party override and logging/refusing a missing
  required table instead of attempting to load an undefined area.
- `gam.test.js` pins rows 0/3/6 for all three play modes, row 0 for a six-row
  table despite `PlayMode=2`, matching-party precedence without a table read,
  and the missing-table refusal. Existing real classic/EE save-load tests pass.
- Gates: unit 3930 passed / 0 failed / 268 skipped; EE 4006 / 0 / 192; demo
  4122 / 0 / 76; lint and formatting pass with the existing warnings; web
  bundle builds.

## AR0603 stall narrows to the frame loop (2026-11-28, r1313)

- A fresh-page forced-cache-miss probe reached `pending` then `ready`, loaded
  AR0603, and moved every party actor there. Selection and the first selected
  PC remained present, so the earlier empty-selection hypothesis is false.
- The session stopped at two game ticks while `game.currentArea` remained
  AR0602. The console also reported the unavailable loading-screen window and
  video seams. The next diagnostic is the loading-screen/frame-loop handoff,
  not destination preparation or party transfer. Scratch evidence stays under
  `grb-tmp/`; no travel behavior change was made in this round.

## AR0603 stall is headless frame-delivery loss (2026-11-28, r1314)

- The forced-cache-miss AR0603 probe completed destination preparation, loaded
  the map and moved all three party actors there. Selection `[10024, 10025,
10026]` and first selected PC `10024` remained intact. At the apparent stall,
  `pendingLoads` was empty, `swapping` and `manualSavePending` were false, the
  HUD had no top page, and the engine was not paused.
- The page remained visible and focused, but only six animation-frame callbacks
  had run: the last callback timestamp was about 1.75 seconds while
  `performance.now()` was about 62 seconds. A manually requested animation
  frame received a current timestamp; a manual `updateGameLoop` then completed
  the engine/host switch to AR0603 and evicted the old map. Background-tab
  throttling flags and `bringToFront()` did not change the result.
- No travel guard or engine pause held the loop. The AR0603 symptom was a
  headless Chromium frame-delivery artifact, not a destination-preparation or
  party-transfer failure. Forced AR0604 preparation remains a separate
  unresolved diagnostic. Scratch evidence remains under `grb-tmp/`.

## HUD loading-screen window services (2026-11-28, r1315)

- `Game::LoadMap` invokes `LoadScreen.StartLoadScreen` and `SetLoadScreen`
  before loading an uncached map, then `Interface::LoadProgress(100)`
  (`core/Game.cpp:847–902`, `core/Interface.cpp:3116–3133`). Boot correctly
  refused the load when the host supplied no `loadWindow`; the normal HUD had
  installed its `WindowManager` but not the matching `windowServices` facade.
- `apps/game/gui-window.js` now publishes the same CHUImporter-backed
  `windowServices` object used by its authored HUD scripts. This is the host
  boundary for `WindowManager::LoadWindow`, not a replacement loading screen.
  Chargen already supplied the facade, which exposed the inconsistent handoff.
- A composed headless boot test injects that facade, loads a synthetic uncached
  map and verifies `guils` window 0, the `LOADWIN`/`LOAD_PROG` aliases, progress
  100, disabled completion, one draw/swap and delayed close. The existing
  `gui-loadscreen` suite continues to pin hint selection and unpause-on-close.
- A live BG2:EE Chromium probe loaded uncached AR0603 after HUD mount and saw
  the modal loading window, progress 100 and its disappearance after the timer,
  with neither missing-window nor missing-video refusal. The install still logs
  a missing `COADBAR` knob animation; that asset diagnostic is unrelated to the
  service handoff. The initial New Game area is prepared before HUD mount, so
  composing that first loading screen remains pending rather than claimed here.
- Gates: unit 3931 passed / 0 failed / 268 skipped; EE 4007 / 0 / 192; demo
  4123 / 0 / 76; lint and formatting pass with the existing warnings; web
  bundle builds.

## First area load follows EnterGame's MessageWindow order (2026-11-28, r1316)

- `Interface::HandleFlags` QF_ENTERGAME runs `Game.EnterGame` before
  `GameControl::ChangeMap` loads the protagonist's area
  (`core/Interface.cpp:868–874`). bg2 `Game.py:20–24` calls
  `MessageWindow.OnLoad()`, so the HUD panes and the `MsgSys` log exist when
  `Game::LoadMap` (`core/Game.cpp:856–902`) opens `guils`. `EndLoadScreen`
  then appends the hint to `MsgSys` (`GUIScripts/bg2/LoadScreen.py:61–64`).
- The host loaded the first New Game or saved-game area before mounting the
  HUD panes. A live BG2:EE probe logged "EndLoadScreen: no MsgSys text area
  for the hint", so the first hint was lost.
- `apps/game/gui-window.js` splits the window half of `MessageWindow.OnLoad`
  out of `openHudCanvas` into `loadHudWindows`: it parses the CHU, creates
  panes 0/1/12/3 and binds MessageWindow. `main.js` picks the window pack
  and loads those panes after `prepareHudWindowManager` and before the first
  `getMap`/`ChangeMap`. `openHudCanvas` reuses them instead of loading the
  pack again. No engine code changed.
- Engine messages raised during that first load now reach `MsgSys` through
  `DisplayMarkupString` (`core/DisplayMessage.cpp:133–138`). Before, they
  went to the host's pre-HUD message buffer.
- `apps/game/hud-entergame.test.js` (data-gated, `GRB_TEST_EE=1`) loads the
  GUIW10 panes and verifies the `MsgSys` alias. It then runs an uncached
  `Game.loadMap` and pins `guils` on the HUD manager, the exact
  `[p][color=f1f28d]…[/color][/p]` append, one draw/swap, and the 500 ms close.
  The live BG2:EE random-hero boot shows the hint in the message log and no
  longer logs the missing-MsgSys warning. The black opening view is the
  authored cutscene fade (`HIDEGUI`) plus the r1314 headless frame cadence;
  it is unchanged by this round.

## Forced AR0604 preparation arrives (2026-11-28, r1317)

- The r1314 forced-cache-miss probe was rerun against AR0604. The probe
  compiles `MoveGlobalsTo("AR0602","AR0604",[700.700])` on a debug AR0602
  party and refuses the destination map until preparation reports `ready`.
  The action deferred, preparation went `pending` → `ready`, and the map
  loaded. All three party actors moved to AR0604, and selection
  `[10024, 10025, 10026]` stayed intact. The host view switched within the
  15 s wait.
- The earlier AR0604 stall is not reproduced; it matches the AR0603
  frame-delivery artifact (r1314). No travel code changed. The console showed
  only the known `COADBAR` knob and `RNDMAG03` table diagnostics, plus one
  unrelated 404. The probe stays in `grb-tmp/`.

## Script-table census; SCRPDESC loads where upstream loads it (2026-11-28, r1318)

- Census of `core/GameScript/GameScript.cpp` `actionnames[]` and
  `triggernames[]` against `packages/engine/src/core/GameScript/*.js`,
  counting the computed `${base}${suffix}` and mapped-label registrations.
  All 629 actions and 426 triggers have links. `WeaponEffectiveVs` and
  `WeaponCanDamage`, which BG2:EE exposes as TRIGGER.IDS 0x40EC/0x40F2, are
  upstream stubs (`Triggers.cpp:4740–4764`) and are ported verbatim. The same
  method census found counterparts for every method of `core/Interface.h` and
  `core/Inventory.cpp`, so the low line-count percentages in `port-status.md`
  do not show missing methods. The `Interface.h` gaps are PST/IWD2 INI
  accessors (`GetBeastsINI`, `GetQuestsINI`, IWD2 `SPParty.py`'s
  `GetPartyINI`); `QuerySlottip` exists as `querySlotTip`.
- The live "Invalid scripting action: 'equipweapon()'" after chargen is
  faithful. bg2 `CharGenEnd.py:136` calls `ExecuteString("EquipWeapon()")`,
  but BG2:EE's ACTION.IDS and GemRB's `unhardcoded/*/gemact.ids` lack that
  symbol, so `GenerateAction` (`ParseText.cpp:498–520`) logs the same error
  upstream.
- Bug fixed: `GUIRECCommon.openScriptWindow` loaded `"scrdesc"`, which no
  install ships (BG2:EE and the demo ship `SCRPDESC`). The Script page
  therefore listed bare names without SCRPDESC titles or descriptions. The
  port now matches upstream: the module `ScriptsTable` (`GUIRECCommon.py:20`)
  is loaded non-silently by `OpenCustomizeWindow` (`:63`) and read by
  `OpenScriptWindow` (`:229–254`). Each missing-table path logs. Stale
  comments and an unused "pending" logger for the r1096–r1099 sub-windows
  were removed. `gui-script-window.test.js` now opens Customize first and
  asserts the exact `SCRPDESC` request; its stub answers no other name
  (lessons-learned 27).
- Same sweep, across all 52 literal table names the GUI scripts load,
  checked against BG2:EE and the demo. `BIOS`, `ANIMS` (PST
  `UpdateAnimation`) and silent `stweapon` match upstream. The IWD2 helpers
  `GetActorRaceTitle`, `GetKitIndex` and `GetActorClassTitle`
  (`GUICommonWindows.py:68–110`) used their own guessed names: `races`,
  where upstream uses `CommonTables.Races` (`racetext`,
  `CommonTables.py:28`), and `clastext`, where upstream uses `ClassText`
  (`= Classes` on IWD2, `:50–53`). They now read the loaded `CommonTables`
  globals, log when CommonTables was not loaded, and map a `*` LOWER title
  to 0 through the raw field (`:107–109`). They have no BG2 callers yet;
  `gui-common-windows.test.js` pins them over an IWD2-shaped load.

## Verification ledger counts both marker phrasings; Door markers closed (2026-11-28, r1319)

- A census of every `Class::Method` in GemRB `core/**/*.cpp` against the
  engine source found no missing BG2 method. The remaining names are
  loop-registered script links, inlined helpers (`ArmorClass`/`ToHitStats`
  `SetBonus`, `SpanSelector::KeyEvent`), or threading and STL internals.
  Engine-wide literal table names and GUI art resrefs were also checked
  against BG2:EE and the demo. Every miss outside r1318 matches upstream's
  own optional, game-specific table (PST `crits`, IWD2 `dwmods`, …).
- The census exposed a reporting bug: `scripts/verify-status.mjs` counted
  only the "unverified, mechanically translated" marker. 242 bodies said
  "mechanical port, unverified" (54 IWD-only `IWDOpcodes`, plus Actor 71,
  GameControl 38, CharAnimations 33, Projectile 22, Map 11, FogRenderer 7,
  Inventory 2, Game 1, Door 3). The ledger therefore claimed only the IWD
  markers remained. The script now counts both phrasings, and the report
  shows unchecked 239 after this round closes the three Door markers.
- Door: `BlockedOpen` (`Door.cpp:201–229`), `OpenTriggerArea` (`:190–193`)
  and `ClosedTriggerArea` (`:195–198`) were reviewed line by line and pinned
  in `door-verify.test.js`. The pins cover the ACTOR-bit gate, the
  one-search-tile navmap rect with `GA_NO_DEAD|GA_NO_UNSCHEDULED`, the
  `DNJ_JUMP` flag that skips actors already marked, and flagging before the
  `DOOR_SLIDE`/ForceOpen early false. `mechanics/doors.md` dropped its stale
  round-73/74 backlog, because the click path, GetCursor, ST_PROXIMITY
  RemoveTraps, the InfoPoint proximity trap entry, UpdateDoors/SetNewOverlay
  and TryDisarm XP have all landed. Only audio remains a deliberate seam.

## Map/Game/Inventory verification batch; DrawPortal moves into the engine (2026-11-28, r1320)

- Reviewed line by line against upstream and pinned headlessly:
  `Map::GetNextActor` (`Map.cpp:790–809`), `WallsIntersectingRegion`
  (`:1238–1288`), `PlayAreaSong` (`:2222–2281`), `SetAmbients`/`SetupAmbients`
  (`:2747–2768`), `SetBackground` (`:3484–3490`), `SetTileMapProps`
  (`:239–242`), `Inventory::UpdateShieldAnimation` (`Inventory.cpp:1911–1934`)
  and `dump` (`:1734–1752`), and `Game::AllocateMazeData`
  (`Game.cpp:2422–2429`). Pins: `map-accessors.test.js`,
  `inventory-shield.test.js` and `batch60-game.test.js`.
- `GetNextActor`: upstream's `size_t` post-decrement wraps the exhausted
  index, while ours stays 0. This is unobservable, because `q = -1` always
  yields null. `WallsIntersectingRegion` now uses the `WF_DISABLED` constant
  and direct `intersectsRegion`/`pointBehind` calls. Before, a missing method
  silently sorted a wall as behind. A fully off-map negative region is empty
  either way, because upstream's unsigned span still fails
  `IntersectsRegion`.
- Fixes:
  - `PlayAreaSong`'s `silentAreas` is a function-static
    (`Map.cpp:2231`). It is now process-wide, not per map instance, so a
    reloaded area remembers it gave up.
  - `Inventory::dump` formats `Usages` as fmt's range `[a, b, c]`
    (`fmt/ranges.h`, `:24`).
  - Shield and weapon animation read `CheckItemType` through `svc()`, like
    their siblings.
  - `SetBackground` logs a missing image, which upstream would dereference.
  - `AllocateMazeData` allocates `MAZE_DATA_SIZE` = 64 × 28 + 56 = 1848
    (`Game.h:138–165`), not 1720. Upstream's GAM importer and the maze
    bindings index the buffer by the padded `MAZE_ENTRY_SIZE`. 1720
    (`MAZE_DATA_SIZE_HARDCODED`) is only the packed GAM record. Our
    GAMImporter does not yet read or write the PST maze block
    (`GAMImporter.cpp:251–258, 1149–1155`); that belongs with the PST save
    item.
  - `DrawPortal` (`Map.cpp:401–422`) was a `services.drawPortal` host hook
    that no host supplied, and the InfoPoint phase called the hook directly
    with a different argument shape. It is now the engine law:
    `HasVVCCell(EF03TPR3)`, a 15-tick refresh window, and a blended
    play-once VVC at the portal with `ZOffset` set to the remaining time.
    The phase calls it as `Map.cpp:591–593` does. It is PST-only
    (`IsPortal` needs `REVERSE_DOOR`).
- Still unchecked in `Map.js`: the debug rasters `DrawDebugOverlay` and
  `DrawWallPolygons` (debug-flag presentation) and the IWD/PST
  `LoadIniSpawn`.
- Two old pins encoded the replaced behavior and were re-pinned:
  `game-dream.test.js` (the 1720-byte maze buffer) and `map-update.test.js`.
  The latter now spies on the `Map.drawPortal` method that the InfoPoint
  phase calls, instead of the removed host hook.

## FogRenderer verified; fogowar loads with the real BAM class ID (2026-11-28, r1321)

- Reviewed against `FogRenderer.cpp` and pinned in `fog-vertices.test.js` and
  `fog-bam.test.js`: `SetFogVerticesByOrigin` (`:402–428`, the full
  24-value fan), `DrawFogCellVertices` (`:191–232`), `DrawFogSmoothing`
  (`:234–278`), `DrawFogCellByDirection` and `DrawFogCellByDirectionBAMs`
  (`:280–332`), `DrawVPBorder` (`:334–341`) and `LoadFogSprites`
  (`:17–35`).
  - `DrawFogCellVertices` pins cover the side fill bits, halved center
    vertices, the `0xDB6` rule and HALFTRANS base alpha 128.
  - `DrawFogSmoothing` pins show that a corner sharing any side with the
    adjacent pass is skipped, which is the upstream `!(adjacentDir & NW)`
    bit test.
  - The BAM dispatch pins show that corners compose from sides, so `N|W|S`
    is the `NW|SW` pair and only a fully surrounded cell falls to the fill.
  - `DrawVPBorder` takes the opaque geometry path or the clipped sprite
    blit.
- Bug fixed: `LoadFogSprites` asked the BAM factory for `fogowar` with type
  `0x400` instead of `IE_BAM_CLASS_ID = 0x3E8` (`includes/SClassID.h:23`).
  `GameData.getFactoryResource` only builds BAM factories for `0x3E8`, so the
  BAM fog path never had sprites and always fell back to fills. The geometry
  path the web host uses was unaffected. The old test stub ignored its
  arguments; it now answers only `("fogowar", 0x3E8, true)` (lessons 27).
  The fallbacks for a missing renderer, blit seam or factory are labelled
  as rule-12 port additions.

## Projectile payload copies and targeting verified (2026-11-28, r1322)

- Reviewed against `Projectile.cpp` and pinned in
  `projectile-cluster.test.js`: `GetTarget` (`:340–380`), `ProcessEffects`
  (`:495–516`), `SetEffectsCopy` (`:1011–1015`), `CreateIteration`
  (`:176–195`), `GetSmokeAnim` (`:197–213`), `GetPaletteCopy` (`:162–173`)
  and `SpawnFragment` (`:1463–1475`).
- Fixes:
  - `ProcessEffects` put the projectile's own `Effect` objects into the
    self queue and the child queue. Upstream copies each one
    (`std::make_unique<Effect>(*fx)`). Applying the self part could
    therefore mutate the payload that later children copy. Entries are now
    `fx.clone()`.
  - The boot `applyEffectQueue` projectile seam passed `target.Pos`.
    Upstream `ProcessEffects` calls the 3-argument
    `Interface::ApplyEffectQueue`, whose `(-1,-1)` sentinel keeps each
    effect's own coordinates (`Interface.cpp:3691–3695`). `SecondaryTarget`
    passes a null target, which threw on `target.Pos`. A missing seam now
    logs instead of dropping the self effects.
  - `GetTarget` used `!this.effects`, which is never true for a queue
    object. Upstream's `EffectQueue::operator bool` means non-empty
    (`EffectQueue.h:239–242`). The two upstream DEBUG logs are restored.
  - `GetSmokeAnim` had quietly corrected upstream's `travelData.flags &=
TravelData::PTF_SMOKE` (`:212`) to clear the bit. Per the 1:1 rule it
    now mirrors upstream: a missing smoke avatar keeps only `PTF_SMOKE`,
    although the comment says "turn off". The oddity is recorded here, not
    fixed.
  - `CreateIteration` logs a missing type-1 projectile, which upstream
    would dereference.
- Still unchecked in `Projectile.js`: the draw/animation limbs, `SecondaryTarget`,
  `SpawnChild`, `SetupWall` and `BendPosition`.

## Projectile AOE geometry: C integer and float_t semantics (2026-11-28, r1323)

- Reviewed and pinned in `projectile-cluster.test.js`: `SecondaryTarget`
  (`Projectile.cpp:1189–1300`), `SetupWall` (`:1152–1187`), `BendPosition`
  (`:1872–1900`) and `SpawnChild` (`:1560–1672`).
- GemRB's `float_t` here is `std::float_t`, a 32-bit `float`. `SetupWall`,
  `BendPosition` and `SpawnChild` computed in doubles, so a vertex or child
  point could differ by a pixel at a truncation boundary. Each float
  operation now rounds through `Math.fround` before the int cast.
  - At orientation 0 the float angle leaves `cos ≈ +1.19e-8`, so wall
    vertex B truncates −19.99999 to −19 (481). Doubles gave 480.
  - `BendPosition` assigns back into an integer `Point&`. It now truncates
    (and drops −0) instead of leaving fractional draw coordinates.
- `SpawnChild`'s cone offset `(Orientation*45 - ConeWidth)/2` is C integer
  division, which truncates toward zero. `Math.floor` gave −23 where C
  gives −22.
- `SpawnChild`'s `APF_BOTH` coin is the RNG global `RandomFlip()`
  (`RNG.h:96–99`), now called directly. The boot `randomFlip` projectile seam
  used `core->Roll(1,2,0)` and is gone. A missing default projectile and a
  missing explosion child now log.
- `SecondaryTarget` uses the named PAF/APF/PSF constants,
  `projectileGameTime`, and direct helper calls.
- Still unchecked in `Projectile.js`: the 11 draw/animation limbs
  (`AddTrail`, `CreateAnimations`, `CreateCompositeAnimation`,
  `CreateOrientedAnimations`, `Draw`, `DrawChildren`, `DrawExplosion`,
  `DrawLine`, `DrawPopping`, `DrawTravel`, `DrawingRegion`).

## Kill XP used the challenge-rating flag; Actor combat/death batch (2026-11-28, r1324)

- Bug fixed: `Actor::ProcessKillXP` shared kill XP as `1 | 2` and labelled it
  `SX_DIVIDE | SX_COMBAT`, with `4` labelled `SX_CR`. Upstream defines
  `SX_DIVIDE 1`, `SX_CR 2` and `SX_COMBAT 4` (`Game.h:38–40`), and our
  `Game.SX` agrees. So every kill in BG2 shared XP through `GetXPFromCR` and
  skipped the difficulty adjustment combat XP gets. It now passes
  `SX_DIVIDE | SX_COMBAT`, plus `SX_CR` only under CHALLENGERATING
  (`Actor.cpp:5604–5609`). The other `shareXP` literal sites were checked and
  are correct.
- `WeaponDamageBonus` (`:7675–7690`): the 3rd-edition halves of a negative
  strength bonus are C integer division, truncating toward zero (lesson 28).
  `IncrementDeathVariable` (`:5924–5934`) caps the `ieVariable` at 32
  characters and logs, as `FixedSizeString::Format` does
  (`CString.h:156–165`). `ReactToDeath` (`:3623–3659`) splits sound lists
  with the canonical `explode`, which keeps empty fields, so the roll range
  matches. `Untargetable` (`:11242–11253`) now releases its spell cache
  reference on both paths. Before, each AI evaluation leaked one.
- Also verified: `ShouldStopAttack`, `CalculateSpeed` and the merged
  `InvalidSpellTarget` overloads. Pins are in `actor-verify.test.js`.
- `state-cluster.test.js` had pinned the swapped bits (`flags & 3 === 3`) and
  labelled them `SX_DIVIDE | SX_COMBAT`. It is re-pinned to `1 | 4`.

## Annotated-literal audit: verbal flags, VVC height, death counters, class IDs (2026-11-28, r1325)

- The r1324 `SX_*` swap was a mislabelled literal (`1 | 2 // SX_DIVIDE |
SX_COMBAT`). A new audit, `scripts/check-annotated-literals.mjs`, now runs
  in `npm run check` and skips when the GemRB checkout is absent. It compares
  every `NUMBER /* NAME */` and `NUMBER // NAME` pair in the engine with
  GemRB's `#define`s and enum values. Its first run found 50 mismatches. The
  13 false positives (expression operands, or same-named stance constants)
  are allowlisted; the rest were real:
  - **Verbal constants** (`Actor::VerbalConstant`, `Actor.cpp:3577–3611`).
    Our port toggled `1|2|4`, which `DisplayStringCore` reads as
    WAIT|HEAD|CONSOLE, instead of `DS_CONSOLE|DS_SPEECH|DS_CIRCLE`
    (`4|64|512`, `GameScript.h:30–41`). Soundset lines added `16|32`
    (NONAME|SILENT) instead of `DS_CONST|DS_RESOLVED`, so they were flagged
    silent. Callers passed `4` for `DS_CIRCLE` and `8` for `DS_QUEUE`.
    Toggling WAIT also let `DisplayStringCore` put the speaker on a script
    wait. Selection, command, battle-cry, reaction and morale lines now
    use the `DSF` constants. So do `DisplayStringOrVerbalConstant`
    (`DS_CONSOLE|DS_CIRCLE`) and `SpellDisrupted` (`DS_CONSOLE`,
    `GSUtils.cpp:2203`). `pcf_hitpoint` gained the missing hurt cry
    (`Actor.cpp:1161–1166`): `Verbal::Hurt` with `DS_QUEUE` when HP crosses
    below a third of max.
  - **`IE_VVC_HEIGHT`** is `0x4` (`ScriptedAnimation.h:60`). Map and Actor
    VVC wall stencils tested `2`, which is `IE_VVC_LIGHTSPOT`
    (`Map.cpp:1425`, `Actor.cpp:8656`).
  - **PST death counters** (`CheckOnDeath`, `Actor.cpp:5844–5895`):
    `APP_ADDKILL 0x40`, `APP_DEATHTYPE 0x20`, `APP_FACTION 0x80`,
    `APP_TEAM 0x100` and `APP_GOOD 0x400` (`Actor.h:199–212`) were 8, 4, 1, 2
    and 32. Disintegration destroyed `0x40`, which is `IE_INV_ITEM_EQUIPPED`,
    instead of `IE_INV_ITEM_DESTRUCTIBLE 0x20` (`Inventory.h:80`).
  - **Class IDs**: `CharAnimations` (3), `Projectile` and `Game` passed
    `0x400`/`0x404` as `IE_BAM_CLASS_ID`/`IE_ARE_CLASS_ID` (`0x3E8`/`0x3F2`).
    Most BAM seams ignore the type, but `Game.randomEncounter`'s existence
    check (`bntychnc` bounty areas) always failed. All use `SClassID` now.
  - **`IE_GUI_BUTTON_NORMAL`** is `0x4`, the button SOUND flag
    (`GUIDefines.py:27`). The spellbook slots (`GUIMG.py:185`, GUIPR), the
    formation and quick-weapon action buttons (`ActionsWindow.py:63, 101,
249`) and the clock (`Clock.py:14–19`, `OP_SET` after the animation and
    state) had set `0` or dropped it.
  - **IWD2**: `WEAPON_FINESSE` is `256`, not `64` (USESTRENGTH_DMG). The BAB
    monk branch used `10`/`4`, which are ISSORCERER/ISBARD, instead of
    `ISMONK 7`/`ISTHIEF 2` (`Actor.h:180–193`).
  - **Reverb**: `EFX_PROFILE_REVERB_INVALID` is `0xFF` (`MapReverb.h:9`), not
    `-1`. The ARE reverb field and the `SetAmbients` call from AREImporter
    (`AREImporter.cpp:1520–1601`) are still not wired; that belongs with the
    skipped audio seam.
- Old pins re-pinned: the spellbook slot flags (`0` → `0x4`) and the r1324
  `ReactToDeath` queue flag (`8` → `256`). New pins: verbal flag toggling,
  the hurt cry, the APP counters and disintegration, and the VVC height
  stencil.

## Unsupplied service fields: soundset voices, swashbuckler backstab, drunk icon (2026-11-28, r1326)

- `scripts/report-unsupplied-services.mjs` (report-only) lists every
  `services.name` that engine modules read but no engine, host or platform
  file ever defines. Such a read is `undefined`, and `?.`/`??` hide it. The
  first run found 75 names. Fixed here, mostly by restoring the upstream
  constant:
  - `ieWavClassId`/`ieOggClassId` in `VerbalConstant` (`Actor.cpp:3597`):
    the soundset sound-file probe could never match, so PCs with a voice
    set never voiced verbal constants. It now uses `SClassID`.
  - `ieSplClassId` in `Turn` (`:5418`): the `panic` spell existence check
    always failed. It now uses `IE_SPL_CLASS_ID`. Turn also gained its
    upstream "Panic from turning!" DEBUG logs.
  - `kitSwashbuckler ?? 0x4009`: `KIT_SWASHBUCKLER` is `KIT_BASECLASS + 12 =
0x400C` (`:607–610`). So BG2 swashbucklers kept the thief backstab
    multiplier, and kit `0x4009` lost it (`CreateDerivedStatsBG`,
    `:10498–10503`). `KIT_WILDMAGE`/`KIT_BARBARIAN` are now constants too.
  - `piDrunk` (`RefreshPCStats`): `DisablePortraitIcon(undefined)` meant the
    drunk icon never cleared after sobering. It now uses `PI.DRUNK`.
  - `itScroll`/`itWand` (`IT_SCROLL 11`/`IT_WAND 35`, `:55–56`), `dsItemGone`
    (`DS_ITEM_GONE 9`) and `pefTouch` (`PEF_TOUCH 0x1000000`).
- The constant-table sweep found no mismatch among the 520 exported
  `Object.freeze` table entries that have an upstream `TABLE_KEY` define. The
  bugs sit in inline literals and unset service fields, not in the tables.
- Remaining unsupplied names (67; triage each against upstream, most are
  IWD2/PST data or skipped audio/movie seams):
  IE_ANI_PST_START SELECT_NORMAL applyNPCBump armorTypes audioDrv
  auxOptions booksiwd2 copyProjectile createActor createMapReverb csound
  damageBlendFlags damageGradients damageInfoMap damageMainResources
  damageOpcode damageSparks destroyVideoBuffer detectPathfinderThreadsCount
  dlAcid dlCold dlElectricity dlFire dmgTypes extstateDoesntAwakenOnDamage
  extstateNoWakeup favoredMap featMax featSpells featStats getIWD2BoonBonus
  getMicroseconds getResDataINI getSelectedPC getXLevel guiBTDefaults
  honourCoverAnims ieStrRefDamage ieStrRefHeal journalOptions listSoundFolder
  loadDefaultCFG loadSoundResource mcwasflags mdFail mdSuccess
  modalFeatPowerAttack musicLoop otherGUIButtons pathListSeparator
  playTooltipSound raceID2Name readFile saveAsOriginal savePath setLevelBAB
  skillstats sleep smallMap spatialMonitor stat2skill stopTooltipSound vcMap
  verbalX voodooExistenceDelayDefault voodooVisualRange walkToFromNewPath
- `derived-stats.test.js` injected `kitSwashbuckler: 0x4009` through the
  removed service. It is re-pinned to `0x400C`.

## SDL compatibility layer: GemRB's SDL 2 driver ported mechanically (2026-11-28, r1327)

- New package `@grb/sdl` implements the SDL2 API subset that `plugins/SDLVideo` calls
  (pixels, surfaces, blend modes, the 2D renderer) with `SDL_render.c` state rules, on
  two backends: WebGL2 (browser) and a CPU renderer (Node/tests). It is the platform
  side of the video boundary, like libSDL2 for GemRB.
- `plugins/SDLVideo/{SDLVideo,SDL20Video,SDLSurfaceSprite2D,SDLPixelIterator}.js` are now
  mechanical ports (were `replaced` stubs). They call the injected API as `SDL.SDL_*` in
  upstream order. Branch: `OPENGL_BACKEND=None` (upstream default, `CMakeLists.txt:53`).
- `SDLVideoDriver extends Video`; Video's service seams resolve to the driver's own
  methods through a proxy that never returns Video's own wrappers (no recursion).
- Engine fix: `Font.js` glyph sprites were duck-typed objects without a `format`; they are
  now `Sprite2D`s with `PixelFormat.rgba32Bit()` (`Font.cpp:128–133` gives glyph sheets
  a format). Found when the SDL driver refused them.
- Engine-made `Sprite2D`s are adopted by `SDLTextureSprite2D.forSprite` (deviation: upstream
  sprites always come from `CreateSprite`).
- Host: `@grb/platform-web/sdl-video` `createSDLVideo(canvas)`, `apps/game?video=sdl`.
  Canvas stays the default. Live AR0601 renders area, actors, HUD and text through it.
- Renderer backends: PixiJS v8 (`render/pixi.js`, the browser default — exact SDL blend
  modes registered in Pixi's `blendModesMap`, shader scissor), raw WebGL2
  (`render/webgl.js`, `&sdl=webgl`) and software (CPU reference). A browser probe found
  them byte-identical after two fixes: WebGL2 untextured draws now sample a white texture
  (a target bound to unit 0 made WebGL reject every draw into it), and the software
  triangle rasterizer uses the GPU top-left fill rule.
- The stale `pixi-video.test.js` colour test is re-pinned to its documented 0xRRGGBB law.
- Pending: `ProcessEvent` input translation, gamepad, and the GL branch (`BlitRGBA.glsl`).
- Spec: [`mechanics/sdl-compat.md`](../mechanics/sdl-compat.md). Tests: `sdl20-video.test.js` (11),
  `packages/sdl/test/sdl-render.test.js` (9 + the fill-rule case).

## SDL input: ProcessEvent ported, ?video=sdl input goes through SDL (2026-11-28, r1328)

- `SDLVideoDriver::ProcessEvent`/`TranslateKeycode`/`BlocksEvents` and
  `SDL20VideoDriver::ProcessEvent` are ported (`plugins/SDLVideo`). `@grb/sdl` gained the
  SDL event types, keycodes, scancodes, `KMOD_*`, `SDL_BUTTON` and `SDL_GetKeyFromScancode`.
- `@grb/platform-web/sdl-input` translates host input into `SDL_Event`s (the job of SDL's
  video backend). With `?video=sdl`, `apps/game` registers it, hands the HUD's `EventMgr`
  to the driver (`Video::SetEventMgr`) and its own mouse/key/wheel listeners stand down —
  supersedes the r1193 "host feeds EventMgr" deviation for that mode.
- `core->` access goes through a driver `core` seam (getGameControl, getMoviePlayer,
  askAndExit, setPause, music, config); Interface.js functions are called directly.
- Live AR0601: click-to-move (GameControl via gameWin), HUD buttons, `j` journal toggle.
- Pending: ProcessControllerEvent/ProcessAxisMotion (gamepad), touch, GL branch.
- Tests: `sdl20-input.test.js` (8).

## SDL video: Pixi backend memory leak fixed, raw WebGL2 is the default (2026-11-28, r1329)

- `?video=sdl` on the PixiJS backend grew the heap to 1.27 GB within 24 s on AR0601 (fps
  29 → 1). Cause: `render/pixi.js` built a new Geometry + Shader + UniformGroup + Mesh per
  SDL draw. Pixi's `Mesh.destroy` frees neither the geometry's GL buffers/VAO nor the
  shader, and the GL uniform cache keys every UniformGroup uid forever.
- Fix: a pool of mesh slots (growable vertex arrays, one shared identity index buffer,
  `Geometry.indexCount` as the draw size) reused flush after flush. Consecutive draws with
  the same texture/blend/clip append to one slot — exact, since triangles in one draw call
  blend in submission order (what SDL_render.c's command batching relies on). After the fix:
  ~290 MB flat, 60 fps, textures plateau (animation frames cached on first use).
- Owner direction: `?video=sdl` simulates SDL, so its default renderer is now @grb/sdl's own
  raw WebGL2 backend (`render/webgl.js`, SDL GLES2-renderer rules, no scene graph); Pixi is
  opt-in via `&sdl=pixi` for comparison. Both render AR0601 identically.
- Owner direction: the SDL driver on WebGL2 is now the `apps/game` default with no URL
  options; `?video=canvas` and `?video=pixi` select the older drivers.
- Hover-highlight fps drop (60 → 30 over an info-point): `SDL_RenderDrawLine` went through
  Bresenham as 1×1 rects, so `DrawPolygonImp`'s per-scanline fill became one quad per pixel.
  Ported SDL2's default `SDL_RENDERLINEMETHOD_POINTS` path (`SDL_RenderDrawLineF` →
  `SDL_RenderDrawLinesF` → `RenderDrawLinesWithRectsF`, SDL_render.c SDL2 branch):
  axis-aligned segments are one fill rect, diagonals Bresenham, `draw_last` joint rule kept.
  The engine side is faithful (rasterData built once, one DrawLine per span).
- Camera panning at 5–10 fps: `Map::RedrawScreenStencil` refills the wall stencil on every
  viewport change (~6.5k scanline DrawLines/frame on AR0601, same as upstream). The WebGL2
  backend did three `bufferData` + one draw per SDL call. It now keeps SDL's render-command
  queue (GLES2_RunCommandQueue): one vertex upload per flush, redundant state skipped,
  consecutive same texture/blend/clip commands merged; flushes where SDL flushes (target
  switch, texture update/destroy, readback, clear, present). Panning frame incl. `gl.finish`:
  18.1 → 1.5 ms median. `blendModeFactors` now returns one frozen object per mode so the
  queue batches by identity.
- Kept as upstream: a new `SDLTextureSprite2D` uploads twice (create, then the stale-flag
  `SDL_UpdateTexture` on its next draw — `SDLSurfaceSprite2D.cpp:310–326` does the same).
- AR0607 (reported 5 MB/s growth on the Pixi default): flat at ~755 MB, textures stable.
- Host debug hooks (apps/game, profiling only): `?stopAfter=<ms>` halts the frame loop after
  that long; `grbDebug.pause()/resume()/stop()/step(n)/stats()` from the dev console. Each
  state change logs a `Debug` line (rule 12).

## SDL input audit: wheel steps, bounded queue, Window wheel Delta() (2026-11-28, r1330)

- Bug (engine): `Window.dispatchEvent` read `event.delta` for `MouseScroll`; upstream reads
  `event.mouse.Delta()` = `Point(deltaX, deltaY)` (`Window.cpp:557–567`, `EventMgr.h:103`).
  `EventMgr.createMouseWheelEvent` (what SDL `ProcessEvent` dispatches) sets only
  `deltaX/deltaY`, so every SDL wheel event over a view threw in `onMouseWheelScroll`.
  Fixed to read `deltaX/deltaY`; the host-built events (`apps/game` engineEvent, CHU
  harness) and five tests now use the engine's shape. Test: `mouse-scroll-speed.test.js`.
- Wheel (platform): one browser wheel event was one full notch, so trackpads (many tiny
  deltas) panned ~30 px per event. Now SDL's web-backend scaling + `SDL_SendMouseWheel`
  accumulation (spec `sdl-compat.md` § Input). Live AR0601 (Zoom Lock on → wheel pans):
  a 100 px notch pans 30 px, ten 4 px trackpad deltas pan nothing and carry 0.4 step.
- Event queue (platform): unbounded before — with the loop paused or stopped, motion
  events piled up. Now `SDL_MAX_QUEUED_EVENTS`; live: 70k pushes stop at 65535, one error.
- Checked faithful, unchanged: mod state read at processing time, buttons 3/4 dropped
  (SDL's web backend does the same), key repeat passed through, `SDL_TEXTINPUT` after
  `SDL_KEYDOWN`, numpad digits only with NumLock.
- Live probe (synthetic host events into the SDL path): wheel pans, `j` toggles the
  journal, click-to-move walks the PC (cursor WALK).
- Remaining stand-in (rule 13): `GameControl.willDraw` gates `UpdateCursor()` on the host
  `pointerOverWorld` flag; upstream always calls it (`GameControl.cpp:417`) and handles
  leaving through `SDL_WINDOWEVENT_LEAVE` / WindowManager hover. Kept for now because the
  canvas-driver path still uses it.
- Not done: clipboard paste (see spec).

## SDL I/O adapter + ported-code polish sweep (2026-11-28, r1331)

- Bug (tests): `window-scale-buffer.test.js`'s video stub lacked `destroyBuffer`
  (Video.cpp:84–97), so `Window.releaseBuffer` threw — 2 failing tests. The stub now
  implements the Video contract (`destroyBuffer() {}`), like the other GUI stubs.
- Bug (host): the non-SDL wheel path in `apps/game/main.js` still dispatched
  `{ delta }`, but `Window.dispatchEvent` reads `MouseEvent::Delta()` =
  `(deltaX, deltaY)` since r1330 — CHU scrollbars under `?video=canvas` got the
  mouse-motion delta instead of the wheel step. Now dispatches `deltaX/deltaY`.
- Rule 12 (engine): `SDLVideoDriver.processEvent` returned GEM_ERROR silently when no
  EventMgr was installed (upstream is silent too) — now logs once (marked port
  addition) via the `missingCore` set.
- SDL input emulation (platform): a host `paste` event now becomes one `SDL_TEXTINPUT`
  while text input is active — what desktop SDL does via `SDL_SendKeyboardText`
  (clamped to SDL_TEXTINPUTEVENT_TEXT_SIZE-1 bytes) — in `platform-web/sdl-input.js`.
  `SDL_GetClipboardText` stays empty (browsers expose the clipboard only inside the
  paste event, after the Ctrl+V keydown GemRB reads it on); spec `sdl-compat.md`
  updated. Tests: `platform-web/test/sdl-input.test.js`.
- Stale comments fixed: `platform-web/sdl-video.js` header still said input bypasses
  SDL through input.js (r1193) — superseded by r1328; `boot.js` had a JSDoc detached
  from `resolveGUIScriptFunction` by the r1330 `MUSIC_SOUND_EXTS` insert.
- Gates: unit 4018/4018, EE 4096/4096, demo 4210/4210, `npm run check` clean (biome
  format fix in `platform-web/test/audio.test.js`), `npm run build:web` OK.

## Verify sweep: Projectile draw limbs, GameControl input/viewport, Map debug gates (2026-11-28, r1332)

Read-only audits of the "mechanical port, unverified" markers against the oracle, then fixes + pins.

- **Projectile — all 11 remaining draw/animation limbs VERIFIED** vs Projectile.cpp
  (AddTrail :650–680, CreateAnimations :45–70, CreateCompositeAnimation :75–95,
  CreateOrientedAnimations :99–146, Draw :2098–2106, DrawChildren :1455–1461,
  DrawExplosion :1808–1821, DrawLine :1850–1870, DrawPopping :1902–1928,
  DrawTravel :1930–2020, DrawingRegion :1363–1407); BlitFlags/PEF/PTF constants match
  Sprite2D.h/Projectile.h. Markers flipped; pinned in `projectile-draw.test.js`
  (oriented-animation mirror tables, PTF→BlitFlags map + timestop GREY, DrawingRegion
  ZPos/expansion). Projectile is now clear of unverified markers.
- **GameControl — 34 of 38 verified, 4 fixed:**
  - `MoveViewportTo` used `Math.floor` where C++ int division truncates toward zero on
    the (always negative) small-map centering numerators (GameControl.cpp:1762/:1774) —
    odd-sized maps centred one pixel off. `Math.trunc` now.
  - `MoveViewportUnlockedTo` kept a fractional `Point` half (`viewport.w/2` is int
    division in C++, GameControl.cpp:1718) — viewport origin/listener could go .5.
    `Math.trunc` now.
  - `SelectActor` compared `type === 0/1`, but C++ callers pass bool (converts to 1/0),
    so the '0'/'-'/'7'–'9' hotkeys fell into SELECT_REPLACE instead of add/deselect
    (GameControl.cpp:825/:829) and spuriously set CenterOnActor. Type normalized at entry.
  - `TryToPick` invalid target now logs ERROR (GameControl.cpp:1836–1838); `TryToCast`
    failed action compiles log (rule 12 port addition). Touch stubs reviewed: not ported,
    no touch devices are reported (host seam).
  - Pins: `r1332-verify.test.js`.
- **Map:** `DrawMap` was missing the `DrawDebugOverlay` call-site gate entirely
  (Map.cpp:1155–1157) — added between weather and fog; the overlay/wall-raster/
  spawn.ini host seams now report once when absent (rule 12) instead of silent `?.`.
  `LoadIniSpawn` reviewed: PST/IWD-only (`SPAWN_INI`, Game.cpp:893–897 mirrored at
  Game.js), unreachable in BG2 — recorded, not ported. Pins: `r1332-verify.test.js`.
- Lessons-learned refreshed (31).

## Verify sweep: Actor + CharAnimations markers; dmginfo/mdfeats/racetext wiring (2026-11-28, r1333)

Read-only audits of all 62 Actor.js and 33 CharAnimations.js "mechanical port,
unverified" markers against the oracle, then fixes + pins (`r1332-verify.test.js`,
`charanimations-lrsuffix.test.js`, `projectile-draw.test.js`).

- **Actor (62/62 resolved):**
  - `PerformAttack` ignored the `critical` out-param of `ModifyWeaponDamage`
    (Actor.cpp:7646; immunity/PST-crit-protection/helmet-aversion clear it at
    :9674–9691) — crits still fired on immune targets. Now `critical = md.critical`.
  - `Unusable` was missing its whole tail: MinLevel + `checkAbilities` + the six
    Min* ability checks with the 18/STREXTRA case (Actor.cpp:10290–10327) — items
    with requirements were reported usable. Ported.
  - `ShouldDrawCircle` tested `& 1` instead of `1 << ScreenFlags.Cutscene` (= 4,
    GameControlDefs.h:30) — circles were hidden whenever CenterOnActor was set.
  - `PlayDamageAnimation`: case 0 now falls through to the blood case
    (cpp:2453–2454; a stray `break` skipped it) and `default:` logs
    "Unknown damage animation type" (cpp:2493–2494).
  - `GetFavoredPenalties`: missing-race fallback is 0 (`std::map::operator[]`,
    cpp:8221), not -1; `favoredMap` is now loaded from racetext.2da in boot
    (cpp:2275–2285, skipped for PST).
  - `GetItemSlotInfo` logs invalid quick-slot items (cpp:5971–5973); `GetNextAnimation`
    reproduces the size_t wraparound on `AvatarsRowNum - 1` (cpp:6345);
    `SeeAnyOne` defaults to `VOODOO_VISUAL_RANGE` = 28 (Scriptable.cpp:34, was 0 →
    the seenby check always failed); qslot translation tables log "here be dragons"
    (cpp:9121–9123, :9159–9161); `DisplayCombatFeedback` passes RED overhead text for
    party members and `ieStrRef.DAMAGE` (cpp:4635–4641); `dumpMaxValues` logs via
    `Log` instead of console.
- **Boot wiring (unwired seams the audit exposed):** `mdfeats.2da` → `featSpells`
  (Actor.cpp:1867–1873; warning only on IWD2, where the table ships — BG2:EE lacks
  it and upstream loads it silently), `racetext.2da` → `favoredMap`, and
  `dmginfo.2da` → `damageInfo`/`damageInfoMap` (Interface.cpp:937–955, strref column
  resolved via strings.2da). **Behavior change:** damage-type resistances now apply —
  the demo-disc scorcher-vs-MEPFIR01 test (125% RESISTFIRE) is re-pinned to the
  faithful outcome: full resist → DR_IMMUNE, HP unchanged, scroll consumed
  (boot-items.test.js).
- **CharAnimations (33/33 resolved):** `GetShadowAnimation` stored shadow anims at
  `floor(orient/2)` instead of the `ReduceToHalf` pair (cpp:1235–1238,
  `orient & ~1` clamped) and set flag `1` (Active) instead of `AnimationFlags.Once`
  = 8 (cpp:1225, Animation.h:33); `MaybeUpdateMainPalette` stored the frame's live
  palette instead of a copy (cpp:289) — now `palette.copy()`; 17 suffix/`getAnimResRef`/
  `getEquipmentResRef` default arms silently `break` where upstream `error()`s — now
  `throw` with the upstream message (file convention, :896).
- After r1332+r1333 the verify-unchecked queue is clear for BG2 except IWDOpcodes (54,
  IWD2-only) and 3 recorded GameControl touch stubs (no devices reported).

## Unsupplied-service triage: Actor.cpp statics become module state; boot wires the 2DA passes (2026-11-28, r1334)

`scripts/report-unsupplied-services.mjs` listed 52 never-defined `services.X` reads; triage
against the oracle showed 33 of them are C++ statics/constants, not host seams — the report
now reads **19**, all confirmed legit injected seams (fs: savePath/readFile/loadDefaultCFG/
pathListSeparator; audio: audioDrv/spatialMonitor/getMicroseconds/play+stopTooltipSound/
listSoundFolder; video/host: createMapReverb/smallMap/honourCoverAnims/applyNPCBump/
walkToFromNewPath/createActor; game: getSelectedPC/saveAsOriginal).

- **Actor.js module statics (mirroring Actor.cpp file-scope statics), filled by boot's
  InitActorTables passes:** `featStats`/`featMax` ← featreq.2da cols 0–1 via TranslateStat,
  `if (stat && max<1) max=1` (cpp:78–79, 1874–1891; invalid stat logs, cpp:1883);
  `csound` ← csound.2da col 0, `'*'` skip / `'!'` second char, only when !SOUNDFOLDERS
  (cpp:90, 1817–1833); `vcMap` ← vcremap.2da with identity default (cpp:93, 2150–2166);
  `skillstats`/`stat2skill` ← skillsta.2da, cols 0–1 TranslateStat, `stat2skill[val]=i` at
  j==0 (cpp:72–73, 2168–2190); `raceID2Name` ← racetext.2da row names (cpp:88, 2279–2286,
  PST-skipped); damage animation statics `damageMainResources`/`damageSparks`/
  `damageBlendFlags`/`damageGradients` ← damage.2da MAIN/SPARKS/GRADIENT/BLEND with the
  cpp:175–207 defaults (`applyDamageTable`, cpp:1785–1803, `IsStar` clears); IWD2
  `babClassMap`/`iwd2HitTable` ← classes.2da TOHIT tables, LEVELSLOT_PER_CLASS only
  (cpp:80–81, 1905–1960); `booksiwd2` (cpp:160–162) and `levelslotsiwd2` (cpp:135–137)
  were already module consts — the remaining service reads now use them.
- **Module functions instead of services:** `GetIWD2BoonBonus` (cpp:5193–5207: `third` +
  cleric level + SPIN263–271 → +1) and `SetLevelBAB` (cpp:6717–6728) — the latter logs a
  rule-12 ERROR and returns 0 where upstream `assert`s (asserts are compiled out upstream,
  where the find() would read garbage).
- **Constants inlined at the read sites:** `ieStrRef.HEAL`/`MD_SUCCESS`/`MD_FAIL` (strrefs.h),
  `IE.EXTSTATE_NO_WAKEUP | IE.EXTSTATE_DOESNT_AWAKEN_ON_DAMAGE` (ie_stats.h:171–172,
  Actor.cpp:4129), `Scriptable.VOODOO_VISUAL_RANGE` (Scriptable.cpp:34),
  `VOODOO_EXISTENCE_DELAY_DEFAULT` = **300** (voodooconst.h:38, Actor.cpp:3897 — the old
  `?? 30` fallback was wrong), `ModalFeat.POWERATTACK` = 4 (PCStatStruct.h),
  `DAMAGE.DL_FIRE/DL_ELECTRICITY/DL_COLD/DL_ACID` (damages.h:36–39), `dmg_types`/`armor_types`
  (Actor.cpp:4785–4786), `IE_ANI_PST_START` = 18 (CharAnimations.h:50, IniSpawn.cpp:600).
- **boot.js:** wires all of the above plus `getResDataINI` ← resdata.ini (RESDATA_INI, PST)
  or sounds.ini (SOUNDS_INI) via parseIni (Interface.cpp:1127–1136, warning on failure);
  `translateStat` exported from GameData.js for the featreq/skillsta passes.
- Pins: `packages/engine/test/r1334-actor-statics.test.js` (14 tests: applyDamageTable,
  damage defaults, playDamageAnimation spark levels + default log, vcMap/csound sounds,
  IWD2 H_ hit-sound fragments, feat clamp, getSkill mapping, getRaceName, getBookMask,
  boon bonus, SetLevelBAB + missing-table log, EXTSTATE sleep mask, voodoo 300,
  ModalFeat.POWERATTACK). batch62's GetRaceName test now drives the module static.
- Totals: unit 4050/4050, EE 4128/4128, demo 4242/4242.

## Interface.h residue: inline-accessor census closed (2026-11-28, r1335)

Census of all 26 inline accessor bodies in `Interface.h` against the engine (case-insensitive,
camelCase homes count): 20 already had named homes (Core.js TimeStruct GetHour/Ticks2Ms,
GameData.js ItemList, boot/Interface.js for the rest, incl. resetEventFlag at Interface.js).
The 6 without any engine home are now canonical module accessors in `Interface.js`, wired by
boot:

- `GetPalette16/32/256` (Interface.h:400–402) — `setPaletteRows(size, rows)` +
  `getPalette16/32/256(idx)` with the upstream `idx >= size ? [0] : [idx]` fallback; boot's
  lazy LoadPalette closures register their decoded rows there and read back through the
  accessors. Deviation (marked in code): an unloaded table returns null — upstream indexes
  `[0]` of an empty vector (UB) when LoadPalette failed.
- `GetPartyINI`/`GetBeastsINI`/`GetQuestsINI` (h:461–472) — boot loads Party.ini
  (HAS_PARTY_INI, iwd2) and beast.ini/quests.ini (HAS_BEASTS_INI, pst) from GamePath with the
  exact upstream log lines (Interface.cpp:572–606, incl. the two ERROR lines for a missing
  iwd2 Party.ini). BG2 ships none → getters stay null, faithful.
- `SetGame`/`GetGame` (h:478–482) — boot calls `setGame(game)` right after `new Game(...)`.
- `GetResDataINI` store (h:473–476) — boot now also populates `setIniResdata` from the
  resdata.ini/sounds.ini load (Interface.cpp:1127–1136, wired r1334).

`portPercent` for `core/Interface.h` re-assessed 36 → 44 from the census (the inline-accessor
slice ≈ 8% of the 755 LOC). Pins: `r1335-interface-h.test.js` (5 tests: palette fallback,
game singleton, INI trio null defaults + round trip, INIresdata, event-flag bits).
New accessors re-exported from `src/index.js`. Gates: unit/EE/demo/check/build all green.

## GameScript.h residue: link-symbol census closed (2026-11-28, r1336)

Runtime census (not text grep — ordinal/Player names expand at module load): all **1189**
link symbols in GameScript.cpp's trigger/action/object/IDS tables resolve to an
engine-registered link (`triggerLinks`/`statTriggerLinks`/`variableTriggerLinks`/
`dialogTriggerLinks`/`actionLinks`/`actionLinksBatch`/`variableActionLinks`/
`dialogActionLinks`/`journalActionLinks`/`travelActionLinks`/`objectLinks`/`idsLinks` +
`actionAliases`, now exported from ScriptTables.js for the test). The single apparent gap,
`setglobalrandomplus`, is the EE synonym of `setglobalrandom` (ScriptTables.js:79). The
GameScript class methods live in GameScript.js (`ScriptRuntime`: update,
evaluateAllBlocks, executeString/s, executeAction, cacheScript, getName) and the
ReadResponseBlock/Set/Response trio in ParseBCS.js; the header's only inline bodies are
GetName and the canary debug checks (recorded TODO: no JS lifetime analogue). Static text
searches overcounted ~130 "missing" declarations that are template-generated
(`secondnearest`…`tenth…`, `player1..10`, `partyslot1..10`).

`core/GameScript/GameScript.h` portPercent re-assessed 40 → 92 from the census; residue is
canary/host-seam declarations. Pin: `r1336-gamescript-links-census.test.js` (3 tests:
full upstream⊆engine coverage, template families, class-method homes).

## SDL20 gamepad input ported: ProcessControllerEvent + GamepadControl + DPadSoftKeyboard (2026-11-28, r1337)

The SDL compatibility layer's recorded gamepad gap is closed. `GamepadControl.{h,cpp}`
and `DPadSoftKeyboard.{h,cpp}` were empty "replaced" stubs; both are now 1:1 ports
(GamepadControl.js: dead-zone axis handling, ConfigurePointer speed= p/500 accel=a/100;
DPadSoftKeyboard.js: 37-key a–z/space/digits cycle with uppercase shift and the
add/next/previous/remove state machine). `SDL20VideoDriver` gained the `gameController`
(SDL20Video.h:218) and `dPadSoftKeyboard` (:219) members plus `processControllerEvent`
(SDL20Video.cpp:777–860): device add opens the first controller, remove closes it via
`SDL_GameControllerFromInstanceID`, axis motion feeds `gamepadControl.handleAxisEvent`,
and buttons either drive the d-pad soft keyboard during text input (DPAD_LEFT/RIGHT/
DOWN/UP, shoulders toggle case; each dispatches GEM_BACKSP + the text event per
:805–838) or dispatch `EventMgr.createControllerButtonEvent`. `processEvent` calls it
first when `config.GamepadSupport` is on (:834–836); the main switch then ignores
controller events as upstream does (:866–872). `@grb/sdl` gained the SDL_GameControllerAxis/
Button constants (SDL_gamecontroller.h ABI values) and the `SDL_GameControllerFromInstanceID`
stub. Touch/gesture branches (GetTouchFingers) remain the recorded unported residue.

Pins: `r1337-sdl-gamepad.test.js` (6 tests: dead zones/configure, soft-keyboard cycle,
device open/close, axis+button dispatch, d-pad text-input flow, GamepadSupport routing).
Manifest: the four stub files flipped replaced→verified. Gates: unit/EE/demo/check/build green.

## SDL20 touch/gesture input ported: GetTouchFingers + FINGER*/MULTIGESTURE branches (2026-11-28, r1338)

The last recorded unported SDL20Video input residue is ported:
`getTouchFingers` (SDL20Video.cpp:758–776 — SDL_GetNumTouchFingers/GetTouchFinger per
finger, screen-scaled, deltas vs EventMgr::FingerState, zero-init when untracked) and the
ProcessEvent touch branches (:876–916): FINGERDOWN/UP build a one-finger touch event from
`event.tfinger`, FINGERMOTION and MULTIGESTURE go through GetTouchFingers +
CreateTouchEvent/CreateTouchGesture, with `e.mod = GetModState(SDL_GetModState())` (:831,
previously skipped as "touch-only") and MULTIGESTURE swallowed when there is no movement
(:912–914). SDL_DOLLARGESTURE stays a faithful no-op TODO (:902). `@grb/sdl` gained the
SDL_GetNumTouchFingers/SDL_GetTouchFinger stubs. The former "event type not ported"
rule-12 warnings for FINGER*/MULTIGESTURE are gone; controller events were already handled
in r1337.

Pins: `r1338-sdl-touch.test.js` (4 tests via a real EventMgr so the FingerState
bookkeeping at EventMgr.cpp:283–305 is exercised: scaled coords + mod, swipe gesture,
pinch dispatch/swallow, null-finger skip). decisions/manifest/report updated.

## Retail encounter areas load via the real ARE path; ClearEncounterArea size_t fix (2026-11-28, r1339)

P2 "authored encounter-area loading" closed by evidence, not synthesis: the demo
WORLDMAP's six encounter areas (AR0041–AR0046, AR2601) and BG2:EE's SoA WORLDMAP
(AR0041–AR0046, AR2601) all load through `Game::GetMap` → AREImporter; EE's AR0042
keeps its 4 placed encounter creatures. The travel side was already ported
(WorldMapControl::GetDestinationArea GUIScript.cpp:2849–2929 redirect +
WorldMap::SetEncounterArea midpoint, WorldMap.cpp:401–463) and is now pinned headless.

**Bug found by the pin:** `WorldMap::encounterArea` is `size_t` upstream (WorldMap.h:129),
so the `-1` "no encounter" sentinel wraps to SIZE_MAX and `ClearEncounterArea`'s guard
`encounterArea >= area_entries.size()` (WorldMap.cpp:466) returns early. The JS port used
a signed `-1`, so the guard missed and `area_entries[-1]` crashed. Fixed by comparing
unsigned (`>>> 0`) with a cite. This is exactly the class of C++-semantics bug the
truthfulness sweep exists to catch.

Pins: `r1339-encounter-areas.test.js` (demo + EE real-data tests + headless redirect
test). P2 queue item marked DONE; WorldMap.js manifest note added.

## Combat revalidated end-to-end on the retail BG2:EE disc (2026-11-28, r1340)

P0 "combat revalidation" closed against the EE game folder with the same harness shape
as the demo-disc `boot-combat.test.js`: boot → AR0602 → level-7 fighter party member
with an autoequipped SW1H01 (slot 35, `Equipped = 0`) → `NIDSpecial3()` command →
`game.updateScripts()` + `timer.update()` + `updateDrawingState()` frame loop.

Pinned headless (GRB_TEST_EE=1, `packages/engine/test/r1340-combat-ee.test.js`):

- full hit chain on an EE area actor (Rielev): attack-roll diagnostic, attack
  projectile spawned, `fx_damage` payload wrote `LastDamage`, HP dropped;
- killing blow on a spawned MEPFIR01 at 1 HP: `STATE_DEAD` through pcf_hitpoint
  (Actor.cpp:1145–1175) and `REALLYDIED` latched after the DIE stance;
- rule-12 sweep: the capturing logger asserted zero combat-path ERROR lines.

Harness notes recorded for future probes (not engine bugs): `Pos` must be a real
`Point` (`angleFromPoints` requires `instanceof Point`, Core geometry
Geometry.cpp:44–58 — a plain `{x,y}` yields NaN angle and silently fails every
range check); melee reach is feet-based (`getWeaponRange` 2 ft ≈ 32 px via
`feet2Pixels`, Core.cpp:148–173), so place the target ~20 px away; `performAttack`
needs `objects.LastTarget` set and `Timers.nextAttack` ≤ gameTime (the initiative
branch returns early otherwise); area actors carry derived `Modified` stats and a
min-HP clamp (Rielev has IE_MINHITPOINTS 1, which absorbs a killing blow — spawn a
creature with min-HP 0 for death pins).

Manifest P0 detail updated; report regenerated.

## Host-only libretro-style GLSL post-processing for apps/game (2026-11-28, r1341)

Rendering-fidelity polish landed on the host side only, per rule 13/14: the engine
never sees shaders — `apps/game/shader-post.js` stacks a WebGL overlay canvas exactly
over `#view` (pointer-events none, z-index 4, below the DOM UI layers), samples the
2D game canvas as a texture each frame and runs a chain of libretro-style GLSL shaders
(one fullscreen pass per shader, ping-pong FBOs). Requires the canvas 2D driver
(`?video=canvas`); under a GL driver the game canvas holds the GL context itself and
cannot be re-sampled, so the Shader picker stays hidden. `apps/game/shader-lib.js` is
pure (no DOM/WebGL): strips the desktop `#version` line (WebGL1 = GLSL ES 1.00, so
`__VERSION__ < 130` branches take the ES path), maps `texture()` → `texture2D`, and
parses `#pragma parameter` blocks into runtime-adjustable uniforms; the bundled
xBR-lv2 shader ships under `apps/game/shaders/` with a picker in the debug drawer
(`#shader` select, `?shader=` URL param) and a standalone harness page
(`harness/shader.html` + `harness/shader.js`, wired into `scripts/build-web.mjs`).
Pinned headless by `apps/game/shader-lib.test.js` (parse/prelude/parameter tests,
runs in the unit gate). No engine files touched; engine purity check stays at 0.

### r1341 follow-up (2026-11-28): fragment precision prelude fix

The first shader-lib version emitted fragment sources without a default float
precision declaration; GLSL ES 1.00 fragment shaders have none implicitly, so the
prelude's `float` helper failed to compile under WebGL1. `parseLibretroShader` now
prepends `#ifdef GL_FRAGMENT_PRECISION_HIGH / precision highp float / #else mediump
/#endif` ahead of `#define FRAGMENT` (a shader's own later `precision` still wins),
and the two over-strict test regexes were relaxed. 8/8 shader-lib tests pass.

## Dialogue choices revalidated on the retail BG2:EE disc (2026-11-28, r1343)

P0 "dialogue choice polish" closed against EE data with the boot-dialog harness shape
(boot → EE AR0602 → level-7 fighter PC → `tryToTalk` on the placed Imoen (dialog
`Imoen10`) → `updateDialogBehaviour` pump). Pinned in
`packages/engine/test/r1343-dialog-ee.test.js` (GRB_TEST_EE=1):

- the tree opens: state line 19752, DF_IN_DIALOG set, 3 trigger-passing options
  (strRefs 19753/19754/19756 — the rest fail their triggers, DialogHandler.cpp:195);
- walking the choices to the natural end has observable consequences: player reply
  lines, a journal entry via TR_JOURNAL (DialogHandler.cpp:35–48), Imoen's JoinParty
  (InParty 2, party size 2) from the transition actions (DialogHandler.cpp:259–367),
  and a clean teardown (`ended` event, DF_IN_DIALOG cleared, dlg null);
- rule-12 sweep: zero dialog-path ERROR logs except the data-dependent
  `ActionOverride failed: target Object: m05pcspy` (the spy actors are spawned by the
  area script, which the arena detaches — the log is rule 12 working, not a bug).

Probe notes: while player options are up, `NextDialogState` (GUIWORLD.py:74–79) hides
the continue button, so a driver must prefer `chooseDialogOption` over clicking
continue; the continue/end button's Click action is
`CloseContinueWindow` (GUIWORLD.py:69–72), which writes DialogChoose = DialogOption.

### r1344 (2026-11-28): shader post-processing extended to the default SDL WebGL2 driver

Follow-up to r1341: the WebGL overlay can now sample the game canvas under the
default SDL WebGL2 driver too, not just `?video=canvas` —
`packages/sdl/src/render/webgl.js` already creates its context with
`preserveDrawingBuffer: true` (committed in the SDL input audit round for
SDL_RenderReadPixels screenshots), so the presented frame stays readable by
`texImage2D` after SDL_RenderPresent. `apps/game/main.js` therefore only excludes
the Pixi backend (no preserved buffer), and the picker tooltip/comment were
updated. Host-only as before; engine untouched.

## SDL shim rule-12 sweep: failure paths now set the SDL error string (2026-11-28, r1345)

Audit of `packages/sdl/src` for silent failure returns (rule 12): SDL convention is
0 = success / -1 or NULL = failure, and SDL2 sets the thread error string on invalid
params — our shim routes every `SDL_SetError` to the injectable log hook
(`setErrorLogHook`, wired to `opts.log` in `createSDL`). The render/events modules
already did this; the gaps were in the surface/pixel layer, now fixed: unknown pixel
format in `SDL_CreateRGBSurfaceWithFormat`/`SDL_CreateRGBSurfaceFrom`, NULL surface in
`SDL_SetColorKey`/`SDL_GetColorKey`/`SDL_FillRect`/`SDL_BlitSurface`/`SDL_ConvertSurfaceFormat`,
no-color-key in `SDL_GetColorKey`, NULL palette + out-of-range ncolors in
`SDL_SetPaletteColors`, and unsupported/indexed pairs in `SDL_ConvertPixels` — each
now calls `SDL_SetError` (logged) before returning the failure value, matching SDL2's
SDL_InvalidParamError behavior. Pinned by `packages/sdl/test/r1345-sdl-error-paths.test.js`
(3 tests asserting both `SDL_GetError()` content and log-hook delivery).

## Shader registry expanded; post pass fixed-scale; zoom options trimmed (2026-11-29, r1342)

Host-side post-processing follow-up to r1341, all verified in headless Chrome against
the real BG2 demo (`?game=/game&debug=1&area=AR0601`, default SDL WebGL2 driver):

- The SDL WebGL2 backend already creates its canvas context with
  `preserveDrawingBuffer: true` (packages/sdl/src/render/webgl.js, for
  SDL_RenderReadPixels), so the overlay can sample the presented frame under the
  default driver too — the earlier "needs ?video=canvas" restriction is gone; only
  the Pixi backend (no preserved buffer) is still excluded, with a logged reason.
- Zoom fix: the engine's zoom magnifies the world inside the fixed 1024x768 frame,
  so a display-sized shader output left no headroom (xBR looked like a no-op at
  150/200%). The post passes now always render at a fixed 3x of the game frame
  (xBR's native XBR_SCALE) and the overlay element is CSS-scaled to the canvas rect,
  so the shader runs on the raw frame before any display scaling at every zoom.
- Registry (`apps/game/shaders/index.js`) now vendors six more libretro shaders,
  each compile-tested in a real browser via `harness/shader.html?shader=<raw url>`
  before vendoring: simple — sharp-bilinear-simple, pixellate, scanline; advanced —
  sabr-v3.0, 5xbrz, crt-geom. (xbr-lv3 and the bayer dithers were rejected: they need
  ES 3.00-only constructs — transpose(mat4x3(...)), fwidth, array initializers.)
  The toolbar Shader dropdown lists all seven; `?shader=<name|url>` still works and
  accepts any raw shader URL.
- Zoom dropdown trimmed to 100/150/200% (50%/75% were indistinguishable from 100%
  through GemRB's 25–160% scale clamp); toolbar selects polished (auto width).
- Gates: unit 4077/4077, biome/prettier/purity clean, build:web ok; screenshots in
  grb-tmp (not committed) show xbr-lv2 and crt-geom active at 100/150/200%.

## AMD FSR added as a 2-pass chain; dropdown ordered by GPU cost (2026-11-29, r1343)

- `apps/game/shaders/` now also vendors `fsr-easu` + `fsr-rcas` (libretro fsr passes 0/1);
  the registry entry `fsr` carries both in `sources` and runs them as chained passes
  over the ping-pong FBOs (EASU upscales the frame 3x, RCAS sharpens at output res).
  `resolveShader` now returns a pass list; `?shader=fsr` or the dropdown both work.
  Compat fixes in the pipeline: attribute alias `COLOR` (FSR's name) alongside
  `Color`, and `TextureSize`/`InputSize` now describe the _current pass input_
  (RCAS needs its own texel size), which is identical to before for single-pass.
- Registry entries carry a `cost` (1=cheap … 5=heavy) and the toolbar/harness dropdowns
  list them cheapest-first: Pixellate, Scanlines, Sharp-bilinear → 5xBRz, CRT-geom →
  xBR-lv2, SABR → AMD FSR (2-pass, heaviest).
- Verified in headless Chrome: harness `?shader=fsr` compiles+runs both passes; the
  real demo at 200% zoom with FSR selected reconstructs edges (grb-tmp/fsr-*.png).
  Caveat, noted for the record: at 150/200% the engine pre-magnifies the world inside
  the 1024x768 frame with NEAREST blits (the WebGL2 SDL renderer samples NEAREST,
  packages/sdl/src/render/webgl.js), so a post pass can smooth but not fully
  de-pixelate the zoomed world; a true "shader before zoom" would need the pass
  inside the driver's compose step (a platform video seam), not done here.
- Gates: unit 4077/4077 (shader-lib 8/8), biome clean on touched files, build:web ok.

## GameControl touch handlers ported (GameControl.cpp:1567–1652) (2026-11-28, r1346)

The 3 recorded GameControl touch stubs are now faithful ports, completing the r1338
SDL touch pipeline end to end (SDL FINGER*/MULTIGESTURE → EventMgr Touch events →
WindowManager/View dispatch → GameControl):

- `onTouchDown` (:1567–1588): two fingers down set DEBUG_SHOW_CONTAINERS|DOORS;
  one finger delegates to `View::onTouchDown` (left-mouse equivalent), then records
  `screenMousePos` and calls `DisplayHeadHPRatio` on the last actor. The upstream
  pressure TODO (:1575) is kept as a comment.
- `onTouchUp` (:1590–1597): clears the debug highlights unless ALT is held, then the
  View default.
- `onTouchGesture` (:1599–1652): 1 finger starts a selection rect (swallowed in target
  mode); 2 fingers with |dTheta| > 0.2 rotate the formation via InitFormation at
  finger[1] (single selected → just clears the rect), else pan the viewport by
  `-gesture.Delta()`; 3 fingers swipe up/down drive StartTextInput/StopTextInput and
  the WIN_CON console window. Deviation (rule-12 port addition): upstream `assert`s
  the console window exists; the port logs an ERROR and returns true instead.

`EventMgr` module statics (`numFingersDown`, `modState`, `MOUSE_DRAG_RADIUS`) are used
directly, exactly like the C++ `EventMgr::` statics. Pinned by
`packages/engine/test/r1346-gamecontrol-touch.test.js` (7 tests: debug-flag set/clear
incl. ALT, HP ratio + screenMousePos, selection rect vs target mode, pinch-turn
formation rotation both branches, viewport pan, keyboard/console swipe sequence,
missing-console rule-12 log). Manifest verify-unchecked-live detail updated.

## Native save round trip pinned on retail BG2:EE (2026-11-28, r1347)

P1 save-writing's "remaining edition-specific save state" audited against the EE disc:
`packages/engine/test/r1347-save-ee.test.js` (GRB_TEST_EE=1) symlink-mounts the EE folder
into a temp root (so `_blobs_` stays pristine), boots with BALDUR/WORLDMAP, and runs a
full round trip — `saveGame("EEFirst")` writes slot `000000007-EEFirst`
(BALDUR.gam/.sav/.bmp); the GAM parses natively with party gold 777, 1 party member in
AR0602; the SAV carries `ar0602.are` + `worldmap.wmp` (EE keeps the world map inside the
SAV, no loose .wmp). A rebooted engine lists the slot via SaveGameIterator, and
`loadSavedGame` restores gold, the PC (InParty), current area AR0602, the area local
EE_SAVE_MARK=4242 and the actor in the map. A second save from the loaded game
(`000000008-EESecond`) re-writes the visited area and the live gold. Rule-12 sweep: no
save-path ERRORs (the fresh-install "Unable to open save game directory" log on first
boot is upstream behavior and filtered). Note: party gold can change between load and a
second save (area scripts), so the second GAM is pinned against the live value at save
time, not the original.

## Post-processing polish: overlay lifecycle, persistence, toolbar redesign (2026-11-29, r1344)

Host-only polish of the r1341/r1343 shader chain; no engine files touched (the engine
stays a 1:1 GemRB port — the shader pass lives entirely in the host overlay):

- Bug fix: switching the Shader dropdown to Off previously left the WebGL overlay
  visible with a frozen last frame over the live canvas; the overlay is now hidden
  via `setEnabled(false)` (verified: canvas keeps animating, screenshots differ).
- The overlay rect now syncs through a ResizeObserver on the game canvas instead of
  per-frame getBoundingClientRect reads; switching shaders reuses one overlay/WebGL
  context (`setShader`) instead of recreating it.
- The shader choice persists in localStorage (`grb.shader`) and is restored on boot
  when no `?shader=` param is present; `?shader=` always wins.
- Top bar redesigned: grouped pill containers (View: Area/Zoom/Shader · Game actions),
  dividers, accent primary buttons, uppercase micro-labels; all element ids unchanged.
- Verified in headless Chrome against the real BG2 demo: enable → overlay visible at
  3072x2304 backing; reload → dropdown+shader restored; off → overlay display:none.
- Gates: unit 4087/4087, biome/prettier clean on touched files, build:web ok.

## int-division truthfulness sweep; BAB2APR trunc-toward-zero fix (2026-11-28, r1348)

Sweep for the C++-vs-JS division class (C++ int division truncates toward zero,
Math.floor rounds toward -inf) across engine core. One real bug found and fixed:
`Actor::BAB2APR` (Actor.cpp:6800) computes `(pBAB - 1) / pBABDecrement + 1` — the JS
port used `Math.floor`, so a zero-BAB actor with decrement > 1 got APR 0 where upstream
gets APR 1 (stored doubled: IE_NUMBEROFATTACKS 0 vs 2). Fixed to `Math.trunc` with a
cite; pinned by `packages/engine/test/r1348-bab2apr.test.js` (BAB 0/1/6/20 at dec 5,
BAB 0 at dec 1). All other `Math.floor`/`Math.round` division sites audited: operands
are non-negative or already clamped (e.g. GameControl::SetScalePercent clamps the scale
to [25,160] before dividing, so floor == trunc there; Container.js's `//` is Python
floor semantics upstream, kept as Math.floor). Existing `Math.trunc` uses (damage
resists, orientation deltas) already match C++.

## Lessons-learned refresh through r1348 (2026-11-28, rule 17)

Re-audited the 93 commits since the r1120 refresh and appended three generic rules to
`docs/engine/lessons-learned.md`: Lesson 32 (C++ numeric-type semantics recur —
size_t sentinels r1339, trunc-vs-floor division r1348 — sweep the class and pin the
boundary value), Lesson 33 (headless probes must drive real entry points with real
object shapes — Point instances, LastTarget/nextAttack guards, min-HP clamps, hidden
continue button, one TouchDown per finger, byte-stream save loads, decodeURIComponent
on URL paths), Lesson 34 (platform shims follow the platform's error law — every SDL
failure return sets the error string and reaches the rule-12 log hook, r1345).

## Store conditional stock now evaluates against the engine-selected PC (2026-11-28, r1350)

The unsupplied-services report flagged `getSelectedPC` at Store.js — upstream
`Store::IsItemAvailable` evaluates conditional stock triggers against
`game->GetSelectedPCSingle(false)` (Store.cpp:59), an engine Game method that was
already ported (Game.js:935); the JS port reached for an unsupplied service seam, so
every conditional trigger evaluated against null. Fixed: `isItemAvailable` resolves
the shopper via `services.game.getSelectedPCSingle(false)` first, with the GUIScript
`getPC`/`getSelectedPC` accessors as fallbacks for GUI callers. Pinned by
`packages/engine/test/r1350-store-shopper.test.js` (trigger receives the selected PC;
GetItem/FindItem/GetRealStockSize filter accordingly). Unsupplied-services count 19 → 18;
the rest are legit host seams (audio, filesystem, movie, save paths, tooltip sounds).

## Map::GetLightLevel unsigned-return fix (2026-11-28, r1351)

Same C++-numeric-semantics family as r1348/r1339: `Map::GetLightLevel` (Map.cpp:477–486)
returns `unsigned int` and computes the luma with C++ truncating division; the port
used `Math.floor` without the unsigned wrap, so a negative numerator (bright global
tint over dark lighting) wrapped one lower than upstream. Fixed to `Math.trunc(...) >>> 0`
on both the tinted and plain branches; pinned by
`packages/engine/test/r1351-lightlevel.test.js` (white=100, tinted 78, and the
(10,10,10)-vs-tint(200,200,200) boundary: trunc(−74.5)=−74 → 4294967222, where floor
would give 4294967221). The hide-in-shadows consumer (Actor.cpp:11143) already handled
the unsigned `lightness` wrap correctly.

## Render-fidelity + rule-12 audit sweep (2026-11-28, r1352)

Audited the remaining boot-plan §6 render slices against the oracle — all faithful, no changes:
PRO orientation cycles (`CreateOrientedAnimations`, Projectile.cpp:98–140, verified r1332), ARE
area-animation flags (`AreaAnimation` flags union + Sync/NoWall handling, Map.cpp:987–1019),
fog borders (r1321), wall occlusion (`DrawWallPolygons` + `BehindWall`, Map.cpp:1203–1235/2389–2393),
the zoom law (`SetScalePercent` clamps [25,160], `zoomLevel=(value−20)/5`, GameControl.cpp:2902–2908),
VVC layering in the painter queue (Map.cpp:1024–1143), and day/night lighting. One fix from the
same C++-numeric family landed as r1351 (`GetLightLevel` unsigned return). Additional sweeps this
round, all clean: Math.floor/Math.round division sites (TraversabilityCache's `Math.floor` matches
upstream's true-floor `FloorDiv`, TraversabilityCache.cpp:23–27; fatigue math operands are
non-negative; GUIScript files match Python `//`), Math.round on negative values (none), and
catch-blocks (upstream-silent PosixFile/ZLibManager paths are logged at the VFS layer). Frame pacing
is host-side rAF; game time advances on real time, so host fps does not affect game speed.

## Live-boot log audit (BG2:EE, AR0602 new-game) + grb CLI probes (2026-11-28, r1353)

Audited every warning/error from a real BG2:EE browser boot into AR0602 against the
oracle and the real game data (`_blobs_/Baldur's Gate II Enhanced Edition`, probed with
the new `grb` CLI commands — see below). Verdicts:

- `Invalid scripting action: 'equipweapon()'` — **upstream-identical**. BG2:EE's
  `action.ids` (453 lines, verified via key) and `gemact.ids` (6 override entries) contain
  no `EquipWeapon(`; `ParseText.cpp:507–518` resolves actions only via gemact + action.ids,
  and `bg2/CharGenEnd.py:136` calls `ExecuteString("EquipWeapon()")` regardless, so upstream
  logs the same error on EE data. Handler exists in `ActionLinks.js` for games whose IDS
  do define it. No change.
- `Failed to find CutSceneID target in cutscene "newgame"` — **upstream-identical**
  (`GameScript.cpp:1971`). NEWGAME.bcs's four blocks target `CSJon` by name (not yet
  spawned) and PLAYER2/PLAYER3/PLAYER4 filters (object.ids 22–24) with a 1-PC party;
  reproduced headlessly (`getScriptableFromObject` returns null for each; PLAYER1/Myself
  filters resolve correctly). No change.
- `SetCutSceneBreakable is not implemented yet!` — **upstream-identical stub**
  (`Actions.cpp:866–870` logs the same ERROR, TODO for EE). No change.
- `Nonexistent random item (bad table entry) detected: RNDMAG03` — **upstream-identical**
  (`Interface.cpp:3427`); an AR0602 CRE references random table RNDMAG03, which does not
  exist in EE data (only RNDMAGIC.2da/RNDMAG01.bcs). No change.
- `Bad signature (SONGLIST/CLASTEXT/...)! Complaining, but not ignoring...` —
  **upstream-identical** (`2DAImporter.cpp:27`); those files simply aren't `2DA Vx.y`.
  No change.
- `Couldn't find PRO 'SPCONEFI' / table 'ANIMFPS','MDFEATS','FEATREQ','VCREMAP',
'SKILLSTA','ITEMDATA','CLABMA01' / IDS 'DLGINST' / BCS 'KBARCH01'` — all absent from
  BG2:EE data (verified via key census); upstream logs the same "Couldn't find"
  (`ResourceManager.cpp:180`) and falls back. No change.
- `KeyMap: Ignoring key a` — upstream-identical (`KeyMap.cpp:70`). No change.
- `Window frame edge 'STONL'/'STON10L' unavailable` — BG2:EE ships no STON frame-edge
  MOS at all (classic demo has STON08L.mos…STON10R.mos); upstream silently skips the
  frame when the edge is null (`WindowManager.cpp:600–601`). Our warning is the
  deliberate rule-12 port addition, cached per ref. No change.
- `Couldn't create animationfactory for knob: COADBAR` — **upstream-identical**
  (`CHUImporter.cpp:160–162`): GUILS.chu references `COADBAR`, the classic demo ships
  COADBAR.bam, BG2:EE ships only `COADBAR_.bam`. No change.
- `SDL_GetColorKey: surface has no color key` per-frame spam — **fixed**. This is a
  routine query SDL answers with -1 (SDL_video.c) that the engine issues per sprite blit
  (`SDLPixelIterator.h:30` ignores the return). The rule-12 log hook fired on it every
  blit; now `SDL_GetColorKey`'s no-key branch sets the error string via the new silent
  `setLastError` (`packages/sdl/src/SDL_error.js`) without firing the hook — genuine
  failures (null surface etc.) still log. Pinned in
  `packages/sdl/test/r1345-sdl-error-paths.test.js`.
- `UpdateMasterScript: worldmap pair 'WORLDMAP' + ''` — benign one-time port-addition
  warning before the host selects WORLDM25/BALDUR25 for EE. No change.
- `AudioContext was not allowed to start` — browser autoplay policy; music starts after
  the first user gesture. Expected.

Tooling added this round (permanent, in `apps/cli`): `grb ids <game> <name...>
[--grep R]`, `grb res <game> <resref.ext...>`, `grb find <game> <regex> [--ext E]`,
`grb grep <game> <regex> [--ext LIST] [--max N]`, `grb 2da <game> <name> [--grep R]
[--row N] [--col NAME]` — read-only probes over a real install's chitin.key/BIFs;
`parseIds`/`IdsTable` now exported from `@grb/engine` for them.

## Full Actor::Damage port + difficulty-modifier fix + rest-cast wiring (2026-11-29, r1451)

Method: method-presence census across all 55 partial files (case-insensitive `name(`
match) came back clean — every upstream `Class::method` has a JS counterpart — so the
remaining gaps are _inside_ method bodies. A body-size diff (cpp braces vs JS method
lines per function) plus dead-code grep (defined-but-never-called methods) found the
biggest live gap: `Actor::Damage` (Actor.cpp:4296–4581) had the ported helpers
`getHit`/`playDamageFeedback`→`displayCombatFeedback`/`playDamageAnimation`/`checkCleave`
defined but **never called**, and skipped the Eye-of-the-Mage pop (:4341–4349), Mirror
Image absorb (:4352–4362), Tortoise Shell pool (:4375–4415), combat-feedback call
(:4422–4424), LastHitter marking (:4455–4458), stun-sleep-instead-of-death (:4461–4476),
cap/drain special flags (:4479–4525), innocent-reputation (:4492–4497), morale
thresholds (:4504–4515), TookDamage/HitBy triggers (:4500–4502), the `IF_ACTIVE` set
(:4538) and the damage-animation dispatch (:4540–4569). All are now ported verbatim into
`Actor.js damage()` and pinned by 7 new tests in `actor-damage.test.js` (mirror absorb +
poison/bypass semantics, LastHitter/triggers/stance/IF_ACTIVE, stun-sleep with the
stacked-duration arm, drain + cap-to-caster, eye-mage pop incl. `SevenEyes[EYE_MAGE]`
removal, animation dispatch incl. the PST-only `critical << 8`).

Bugs fixed in the same pass:

- **Difficulty damage modifier was dead and mis-keyed.** The port gated on
  `services.damageModActor?.()` (default `() => null` → branch never ran) and tested the
  _target's_ EA; upstream gates on the _hitter_ (`act`) plus
  `!(saveflags & SF_IGNORE_DIFFICULTY)` and tests `act->GetStat(IE_EA) > EA_GOODCUTOFF`
  (Actor.cpp:4364–4372). Now faithful; the old test that pinned the buggy law was
  rewritten to pin the upstream one (plus the saveflag and no-hitter arms).
- `LastDamageType` is `|=` upstream (:4319), not `=`.
- The IWD2 `MC_INVULNERABLE` early-return was removed from `damage()` — upstream keeps
  it in the attack path (Actor.cpp:7647) and fx_damage (FXOpcodes.cpp:1408), both of
  which the port already has.
- `Game::getDayNightMovie` had the restmov columns inverted: upstream plays
  `nightmovies` (col 2) when it _is_ day (Game.cpp:1508–1510) — fixed to the verbatim
  pick.
- `Game::castOnRest`'s delivery (`castRestSpell` service) was never wired, so rest-time
  healing spells silently never cast; boot now wires it to
  `Scriptable::DirectlyCastSpell` (Game.cpp:2057/2107/2122 → `castRestSpell` in boot.js).
- `Map::#newPath`/`doStepForActor` silently did nothing when the area had no searchmap
  and no host seam; both now fall back to `Actor::NewPath`/`DoStep` with a rule-12
  warning.

Recorded quirks (ported verbatim, parity over plausibility): the morale block computes
`newRatio = 100 * (chp + damage) / maxhp` (Actor.cpp:4505) — with positive damage that
can never fall below `currentRatio`, so the 50%/25% morale drops are dead code upstream;
pinned as-is in the morale test. Poison damage still rolls against Mirror Images upstream
(:4352 — only `SF_BYPASS_MIRROR_IMAGE` on non-poison skips the roll). `Modified[]` is
ieDword, so upstream's `MINHITPOINTS <= 0` / `!MINHITPOINTS` both mean `== 0`.

Unsupplied-services triage (19 names): all legit host seams (audio/movie/save-path/
tooltip/config) except the Map movement pair fixed above; `honourCoverAnims` stays as the
recorded owner deviation (2026-11-18).

## Rule-12 log sweep: EffectQueue resist/bounce gauntlet, Movable abandon reasons, misc (2026-11-29, r1452)

Ran a cpp↔js Log-message diff over all 138 mapped cpp files (grb-tmp scratch scanner).
Most hits were split-target false positives (OpcodeRegistry/Avatars/GameData/ScriptTables
carry the messages; Animation's "inactive" MESSAGE logs are a documented presentation
omission). Real gaps fixed:

- `EffectQueue::CheckType` (check_type, EffectQueue.cpp:774–949) — every resist/bounce
  branch now logs the verbatim upstream DEBUG line ("Resisted by level immunity",
  "Resisted by spell immunity2 ({})" with the "detect" exception, "Absorbed by
  spelltrap", "Bounced by …" incl. the decrementing variants). `CheckOpcodeImmunity`
  (:746–762) now logs the two MESSAGE-level "is immune (2) to effect" lines.
- `Movable::DoStep` abandon sites log "Abandoning because I'm exactly at the goal /
  close to the goal / in front of a wall" (Movable.cpp:410/:478/:520).
- `Map::WhichEdge` logs "Not a travel region {}?" (Map.cpp:2725).
- `Game::GetXPFromCR` logs "Challenge Rating: {}, party level: {}" (Game.cpp:1222).
- `Inventory::FindStealableItem` logs "Start Slot: {}, increment: {}" (Inventory.cpp:2101).

CRE/DLG bad-signature paths throw in the port, but boot's memoised loader catches and
logs "could not be loaded: …" with the file key (boot.js:777–792), so rule-12 visibility
is preserved; upstream's ERROR + null-return reaches the same console via the caller.

## Day/night movie pin (2026-11-29, r1454)

Pinned the r1451 `getDayNightMovie` fix in rest-completion.test.js: upstream's verbatim
pick is nightmovies (restmov col 2) when it IS day and daymovies (col 1) at night
(Game.cpp:1508–1510) — the test asserts both columns so the inversion can't regress.
Also confirmed via census that the remaining "partial" slices in Game.cpp/Map.cpp/
InfoPoint/Highlightable/ScriptedAnimation/GameControl are C++-verbosity artifacts or
already-faithful ports; store footer services (cures/donate/drinks/rooms) are all wired
through `openService` (stale "not ported" comment fixed in GUISTORE.js).

## Rule-12/error-path sweep + seam wiring: verbatim fatals, PathFinder timeout, IWD queue seams (2026-11-29, r1455)

Ran a fresh cpp↔js `Log(`/`error(` diff over all mapped files (grb-tmp `log-diff-all.mjs` / `error-diff.mjs` scratch scanners) plus the r863 "genuine gap" census notes. Split-target false positives (Avatars.js, ScriptTables.js, ParseBCS.js, boot.js, GUIScript.js carry those messages) were triaged by hand; the r863 IsInstant entry is dead upstream (commented out, `EffectQueue.cpp:243–251`), the DialogHandler GetLocalActorByGlobalID/SetVar entries are inlined (`DialogHandler.js:434,461,467`), and InvalidSlot is covered (`Inventory.js:282`). Real gaps fixed:

- `CharAnimations::GetAnimation` stance ≥ MAX_ANIMS was a **silent null**; upstream is `error("CharAnimation", "Illegal stance ID")` (`CharAnimations.cpp:815–817`) — now FATAL-log + throw. The stance-switch default logs `Invalid Stance: {}` (:882) and `AddPSTSuffix`'s default logs `Unhandled pst stance: {}` (:1484); `parseAvatarTables` errors `A critical animation file is missing!` on a missing avatars table (:58–60). The old batch48 test pinned the buggy silent null — rewritten to pin the upstream throw (r1451 precedent).
- `PathFinder::FindPath` timeout now logs the verbatim `Abandoning path of {}, it was executing for {}ms which exceeds the threshold.` at DEBUG/`FindPath` (:432–442) — was a paraphrased WARNING — with a single `getMilliseconds` read per 25-iteration check.
- `fx_hostile_image` logs `fx_hostile_image: not implemented! Source: {}` (`PSTOpcodes.cpp:1172`); TlkOverride's bad-TOH path logs `Not a valid TOH file.` (:37) before the `BinaryFormatError` throw (boot's loader still logs the throw, r1452 precedent).
- `TranslateStat` now logs `Cannot translate symbol: {}` and returns `~0` (0xffffffff) on an unknown name, exactly like `Interface.cpp:4167–4169` — the old `return 0` silently aliased unknown names to stat 0 and skipped callers' `>= MAX_STATS` invalid-stat reports (boot.js:2692, `getSafeStat`).
- Script-table fatals now `error()` verbatim: `A critical scripting file is missing!` (`GameScript.cpp:1754`), `The IDS Count shouldn't be more than 10!` (:1672), `The Object Nesting Count shouldn't be more than 5!` (:1689), `Couldn't find {} symbols!` (:1346) — live in ScriptTables.js. The `GetSymbol`-null "damaged!" (:1762) and :1353/:1646 limbs merge into the port's single-step `loadSymbol` (recorded).
- `Scriptable`'s global-ID wrap now `error()`s `GlobalID overflowed, quitting due to too many actors.` (`Scriptable.cpp:46–48`).
- `GameData::SaveStore` failure limbs `error()` verbatim (:382–399); the plugin-holder limb is dead in the port (putStore is a direct function).
- boot: `pumpLoadGame` logs FATAL `Unable to load game.` (`Interface.cpp:2620`) on missing GAM/SAV or a load throw — the hosted engine returns null instead of aborting the process (recorded deviation); a failed `initializeKeyMap` logs `Failed to initialize keymaps.` (:639).
- IWD seam wiring: boot's `fxctx` now supplies `makeQueue`/`applyEffectQueue` (`Spell.cpp:295–340`), so `fx_area_effect` / `fx_projectile_use_effect_list` / `fx_turn_undead3` no longer fall into their logged NOT_APPLIED guards (`IWDOpcodes.cpp:2466–2469,2686,1697`); all four marked-unverified IWD handlers were branch-diffed clean and re-marked reviewed. Stale "never wired" comments fixed (boot.js applySpell, ActionLinks itemCoreSvc, Actor thieving inline).

`fx_tint_screen` (0xc3) stays unported deliberately: it needs the timer fade (`SetFadeToColor/FromColor`) + audio host seams — remains on the P2 opcodes queue. GameControl `OnCheatKeyRelease` remains a host seam no host wires yet (debug-only, `CheatEnabled`-gated); noted here as the known stand-in.

Pinned headlessly in `packages/engine/test/r1455-parity-log-gaps.test.js` (7 tests). Gates: unit 4316, EE 4403, demo 4510, biome clean, web build ok.

## IWDOpcodes verification blitz + fxctx seam completion (2026-11-29, r1456)

Branch-diffed all 50 remaining "unverified, mechanically translated" markers in
`IWDOpcodes.js` against `IWDOpcodes.cpp` (feat modals 453–457, blink/disguise/
damage-reduction 433–443, prayer/curse f4/f5, storm shell/aegis/entropy shield/
gazes/summons/overlay/restoration/cleave/control undead …) — all faithful
branch-for-branch, including the kept quirks (cloak-of-fear applies to the target not
the victim; animal-rage's post-parameter state check; fx_restoration's CHA line).
Re-marked "reviewed against upstream r1455/r1456": **verify-status unchecked 54 → 0;
all 719 mechanical ports are now reviewed (187) or unit-verified (482) — 100% proven.**

The diff exposed 14 `ctx.*` seams the IWD handlers call but boot's `fxctx` never
supplied (direct calls would throw, `?.` calls silently no-oped — rule 12): wired
`makeQueue`/`applyEffectQueue` (Spell.cpp:295–340), `createUnsummonEffect`/`createEffect`/
`checkIWDTargeting` (EffectQueue.cpp:390–405,356–363,2380–2470), `getListFrom2DA`/
`getResRefFrom2DA` (Interface.cpp:4143–4150,2628), `loadTable`, `seeCore`/
`getSpellDistance` (GSUtils.cpp:490,347), `withinPersonalRange` (Core.cpp:184),
`roundSec`/`turnSec` (TimeStruct), dictionary `get/set` (Interface.cpp:2012–2019),
`displayRollStringName` (DisplayMessage), `getGame`, `useAsLibrary`. Handlers pinned in
`r1456-iwd-handler-pins.test.js` (entropy-shield list, summon ally/enemy EAM modes,
damage-reduction default, cleave re-swing).

Gates: unit 4321, EE 4403, biome clean, web build ok.

## Deferred-law sweep: map-note dynamic strrefs, ORDERED_KNOWN_SPELLS insert, GTV_STAT (2026-11-29, r1457)

Swept the remaining "not ported / later stage" comments for engine law (not host seams):

- `MapNote(txt, …)` held literal text inline with strref INVALID; upstream allocates a
  dynamic strref via `core->UpdateString` (`Map.cpp:149–153` → `Interface.cpp:1344–1351`
  → TLK override). boot's mapServices now wires `updateString`, and `AddMapNote`'s text
  form stores the returned strref (text kept inline for hosts without a writable TLK).
  Pinned: `r1457-map-note-strref.test.js`.
- `Spellbook::AddKnownSpell` always appended; upstream inserts in **descending spell-name
  order** when `ORDERED_KNOWN_SPELLS` is set (`Spellbook.cpp:527–541`) — a **bg2/ees**
  feature (GFFlags 90), so it changes BG2:EE behavior. Ported via the book's
  hasFeature/getSpell/getString services. Consequence: a chargen mage's first shown
  quick-spell changed — the EE `gui-spellbar` test had pinned the append-order accident;
  it now expects the first usable memorized spell in level order
  (`GetUsableMemorizedSpells`, Spellbook.py:32–73), matching upstream. Pinned:
  `r1457-spellbook-gtv-pins.test.js`.
- GUIScript `Table_GetValue` GTV_STAT was a logged −1 stub "TranslateStat not ported";
  `translateStat` is ported since r1455, so GTV_STAT now resolves the cell
  (`GUIScript.cpp:653`; unknown name → `~0` → −1 via the `| 0` long-cast mirror).

Skipped as genuinely host/PST-only: `Window.SetCursor` (GUI cursor seam), PST
autonote.ini conversion, ITM V2 equipping reader, EFF FixSaveFlags rewrite, GUIScript
SetItemIcon exotic types. Gates: unit 4327, EE 4413, demo 4520, biome clean, web build ok.

## RNG-law drift sweep: no Math.random in engine randomness (2026-11-29, r1458)

Grepped engine src for `Math.random` — three hits, all drift from the engine-RNG law
(upstream rolls via `RAND`/`core->Roll`, `RNG.h:70–78`):

- `Actor::GetVerbalConstant(start, count)` picked with `Math.random()`; upstream is
  `RAND(0, count-1)` (`Actor.cpp:3575`). Now `(services.roll ?? coreRoll)(1, n, -1)`.
- ARE area animations with `RandStart` were deferred to an unused
  `areaAnimStartFrame` helper doing `frame + Math.random()*range`. Upstream replaces the
  frame at import with `RAND(0, startFrameRange-1)` and clears the range
  (`AREImporter.cpp:1205–1209`). `importArea` now applies that law through a new `roll`
  dep (boot passes `interfaceRoll`); the helper mirrors the same law.
- boot's `getRumour` percent-gate fallback used `Math.random`; now defaults to
  `coreRoll` (`GUIScript.cpp:7815–7823`).

Pinned: `r1458-rng-law-pins.test.js` (deterministic roll seam: verbal-constant pick,
RandStart frame replacement + range clearing, no-roll-without-flag). Gates: unit 4330,
EE 4416, demo 4523, biome clean.

## Quick_Load had no consumer: GUILOAD.GetQuickLoadSlot/QuickLoadPressed ported (2026-11-29, r1459)

Census of the ported GUIScripts against `gemrb/GUIScripts/*.py` (a `def name` diff per
module) found the `Quick_Load` keymap row (`unhardcoded/shared/keymap.2da:30` →
GUILOAD/QuickLoadPressed) with **no counterpart anywhere in the engine**: pressing the
quick-load key fell through boot's generic "keymap function {} has no port consumer"
warning (rule 12's own log), so the hotkey was dead.

Ported verbatim (`GUILOAD.py:154–175`, identical in `iwd2/GUILOAD.py:118–145`):

- `GetQuickLoadSlot` — walk `GemRB.GetSaveGames()` and take the first slot whose
  SaveID is 1, else the **second** slot when its SaveID is above 1 ("quick save is 1 …
  but not necessarily in the expansions"). `GetSaveGames` hands slots in slotname
  order (`SaveGameIterator.cpp:283–297` builds a `std::set<std::string>`), so the
  fallback is positional, not recency-based. The `idx` increment sits after the test
  (`:166`), which is why `[3, 2, 1]` resolves to SaveID 2 — pinned as its own case.
- `QuickLoadPressed` — `LoadScreen.StartLoadScreen`, then `GemRB.LoadGame`
  (`Interface::SetupLoadGame`, `Interface.cpp:2500`) and `GemRB.EnterGame`
  (`QF_ENTERGAME`, `GUIScript.cpp:355–358`). All three are deferred-flag calls
  upstream ("the game won't be loaded before the current GUIScript function returns",
  `GUIScript.cpp:307`), so the seams queue rather than load. Port addition (rule 12):
  the empty-slot branch logs instead of returning silently.

Wiring: boot consumes the row **after** the host hook — the platform load boundary is
the host's (apps/game restarts its session bound to the slot, because the engine's own
load path replaces a fresh session, r1314), and the host calls the same `GUILOAD` law
with its own seams (`apps/game/gui-window.js` `keymapHandlers`). Headless/engine boots
fall back to boot's Interface seams. `StartLoadScreen` is now exported from
`@grb/engine`. Pinned by `r1459-quickload.test.js` (slot law incl. the positional
edge, seam order, rule-12 refusal, boot row consumption, host-hook precedence).
Gates: unit 4339, EE 4425, demo 4532, biome clean, web build ok.

Next pickup recorded in the ledger (`guioptextra`, P2): `GUIOPTExtra.py` is 9/9
absent, so the BG2:EE Options window has no GemRB-extras button and the implemented
`GUIEnhancements` bits (`GUIDefines.py:323–331`, honored by Map.js/InventoryCommon.js/
GUICommonWindows.js) have no UI to toggle them.

## GUIOPTExtra ported (GemRB extras + GUIEnhancements UI) and a 2DA row-name case fix (2026-11-29, r1460)

The r1459 census left `GUIOPTExtra.py` as the only whole GUIScript module ported
nowhere (9/9 functions absent). It is the GemRB-only options surface:
`GUIOPT.py:88–101` adds an extras button to the main options window and
`GUIOPTExtra.py` owns the three-way menu behind it. Meanwhile the engine already
honours every `GUIEnhancements` bit the window toggles (`GUIDefines.py:323–331`:
grey looted containers in `Map.cpp`'s highlight path, transfer auto-identify, bag
contents, unfocus scroll stop, learnable-scroll marks, persistent identification,
portrait snap), so the bits had no UI to flip them.

Ported whole, with the two window-primitive ports it needed
(`GUIClasses.py:118–122` `SetPos`, `:183–185` `CreateTextArea`, `:221–231`
`ReparentSubview`):

- `AddGemRBOptionsButton` — the per-game sprite/cycle/offset table from
  `GUIOPT.py:90–101`, and the BG2:EE special case: `GUIOSTCL` is **reparented**
  into GUIOPT control 12 ("can't do this in the caller", `:48–50`) and carries the
  wider `"GemRB   options"` caption with `IE_GUI_BUTTON_CAPS`.
- `OpenGemRBOptionsWindow` (window 5, PST 4), `PrepareBlankWindow` — the autopause
  window reused as a full-screen host (black 180-alpha background, `SUB_WIN:1`
  alias, title/help/done/cancel, then the 1..39 unused-control sweep that deletes
  both the plain and the `0x10000000`-prefixed id, keeping only the caller's list).
- `OpenINIConfigWindow` + `PrepareINIKeyList`/`GuessControlType`/`AddKeyControls` —
  the `gem-<INIConfig>` key editor: `inimeta.2da` rows first in table order, then
  every other key the file carries (section order, `Movies`/`Multiplayer`
  skipped), a description map, checkbox vs. fake-TextEdit rows and the two-column
  layout past half the list.
- `OpenGUIEnhancementsWindow` — the seven `GUIEnhancements` toggles, one bit each,
  with the authored label ids and the 26..39 sweep.

Deviation notes (all in the module header): Python's `configparser` becomes
`parseIniSections` (sections, `optionxform = str` case, `inline_comment_prefixes
= (';')`, keys before the first section ignored); `MakeDefault`/`MakeEscape` use
the established engine convention (`setFocused`, the ESCAPE hotkey) since the
engine has no counterpart yet; `print` on an unknown inimeta control type becomes
a rule-12 `Log`. The ini text and `SaveConfig` are host/platform seams
(`getIniText`, `saveConfig`); boot exposes `saveConfig`/`getIniText`/`getINIConfig`
(Interface.cpp:2384–2425, Interface.h:350) and the host reports
`SV_GAMEPATH`/`SV_INICONF`.

**Bug found while wiring it:** the 2DA importer stored row names **uppercased**, so
`Table::GetRowName` returned `MAXIMUM FRAME RATE` where upstream returns
`Maximum_Frame_Rate` (`2DAImporter.cpp:61,66` keep the authored token; only
`GetRowIndex` compares upper-cased, `:123–124` StringCompKey). Case-sensitive
consumers were therefore silently broken — GUIOPTExtra's inimeta-row ↔ ini-key
join never matched a mixed-case key, and any `GetRowName`-fed display or lookup
saw a different string than GemRB. The ordered row list now keeps the file's case
and `rowIndex` compares case-insensitively; the named map stays upper-keyed. The
full suite (unit, EE, demo) passes unchanged, which is the evidence that no caller
depended on the uppercased form.

Pinned by `r1460-guioptextra.test.js` (reparent frame shift, extras button per
game incl. BG2:EE's reparent + caption + anchor-relative frame, the three menu
buttons, per-row GUIEnhancements bit toggling, title labels and the 26..39 sweep,
`PrepareBlankWindow`'s used/id sweep, the ini row order/values/descriptions and the
`Spacer` gap, configparser mirror, `Table::GetRowName` case + case-insensitive
lookup). Gates: unit 4354, EE 4440, demo 4547, biome clean, web build ok.

## Round 1461 — the game-window cursor channel (`SetCursor`), and a case-blind census

**Why.** Rule 13 has two live cursor stand-ins listed by name: the host DOM
cursor and the "host-provided `getDraggedItem()`" that `Window::Cursor` consulted
in place of upstream's `GetGameWindow()->SetCursor`. The drag half was still real
this round: with an item on the cursor the world surface drew **no** item sprite
unless the host resolved it itself.

**Ported mechanism.**

- `WindowManager::GetGameWindow` (`WindowManager.h:145`) — the borderless root
  window.
- `Interface::DragItem` installs the item icon there
  (`Interface.cpp:3154–3155`) and `ReleaseDraggedItem` clears it (`:3138`).
  `WindowManager::DrawCursor` reads exactly that first (`WindowManager.cpp:503–510`),
  so the icon now reaches the pointer through upstream's channel alone.
- `Window::Cursor`'s `services.getDraggedItem()` branch **deleted**
  (`Window.cpp:231–242` has no such source: the window's own `View::cursor` is
  where the drag lands).
- `GameControl::UpdateViewport`'s scroll-cursor install
  (`GameControl.cpp:438–444`, "set these cursors on game window so they are
  universal" — `View::window` is the game window) replaces boot's private
  `scrollCursor` mirror; `getGameCursor` now reads `View::cursor` on the game
  window, and a scroll cursor with no window logs (rule 12) instead of vanishing.

**Wiring bug this exposed.** `Interface::winmgr` is one instance upstream, but boot
never published the host's WindowManager to `core/Interface.js`
(`setWindowManager` had no live caller), so _every_ ported `winmgr->…` call reached
`null` and did nothing. `guiHooks.windowManager` is now an accessor that publishes
the host's manager to that canonical store — the HUD, chargen and any later host
share one `winmgr`, as upstream does.

**Second finding — a case-blind census.** Re-running the dispatch census against
the oracle's own name tables (`triggernames`/`actionnames`/`objectnames`,
426/629/139 symbols) found one unregistered action:
`createvisualeffectobjectSticky` (`GameScript.cpp:599`), the mixed-case twin of
`stickysinisterpoof` (`:1065`), both binding `CreateVisualEffectObjectSticky`. It
was invisible because the r1336 census regex only matched `{"[a-z0-9_]+"` — any
mixed-case symbol in any upstream table was silently skipped. The census pattern is
now case-insensitive (matching `FindLink`'s comparison, `:1284–1298`) and the
symbol is registered through `actionAliases`. Triggers and objects were already
complete (426/426, 139/139).

Pinned by `r1461-drag-cursor.test.js` (GetGameWindow identity, the drag installing
and clearing the icon on the game window, a drag with no manager still tracking the
item, the deleted stand-in, `DrawCursor`'s game-win-before-hover priority and its
`View::cursor`-only read) and the widened r1336 census. Gates: unit 4360, EE 4446,
demo 4553, `npm run check` clean, web build ok.

## Round 1462 — HandleFlags' teardown was two unwired seams

**Why.** A sweep of every `core/**` `set*` seam plus a full `Interface.h` member census
(r1461's `setWindowManager` bug suggested more) turned up `handleFlags`
(`Interface.cpp:817–894`) taking `detachGameControl` and `resetTimer` as injected
seams that **boot never supplied** — so on every `QF_QUITGAME | QF_EXITGAME |
QF_LOADGAME | QF_ENTERGAME`:

- `delete winmgr->GetGameWindow()->RemoveSubview(gamectrl)` never ran: the GameControl
  stayed in the game window's view tree and `gamectrl` stayed set, so the _next_
  `StartGameControl` (`:703` `assert(gamectrl == nullptr)`, `:867`) hit the stale
  instance and refused to build the new game's control;
- the "GC" scripting alias survived (`~View` → `ClearScriptingRefs`, `View.cpp:37`);
- `gamewin->SetVisible(false)` never ran;
- `timer = GlobalTimer()` never ran, so a cutscene's fade, screen shake and viewport
  pan carried into the loaded game.

**Ported.** `detachGameControl()` is now canonical in `core/Interface.js` — the
GameControl store and the WindowManager are both Interface members, exactly as
upstream, so the host has no business supplying it. `GlobalTimer.reset()` reproduces
`GlobalTimer() noexcept = default` (`GlobalTimer.h:47`: the whole member-initialiser
list) so the script runtime and the host's `eng.timer` keep pointing at the reset
timer — a documented thin seam, because C++ can rebind the `timer` member while JS
holders share the instance. Both boot frame loops now pass `resetTimer`, and a missing
`resetTimer` logs (rule 12) instead of skipping the reset silently.

**Census result (two P1 pending items closed).** `Interface.h`: 180 declared member
functions, **0 genuinely absent** (the single name miss, `QuerySlottip`, is
`querySlotTip` — a census capitalisation artifact). `GameScript.h`: every declared
class method has a counterpart and the dispatch tables resolve completely —
triggernames 426/426, objectnames 139/139, actionnames 629/629 (the last only after
r1461's mixed-case alias fix). `interface-hub-slices` and `gsutils-gamescript-h` are
therefore removed from the pending queue with the evidence recorded in the ledger.

Pinned by `r1462-handleflags-teardown.test.js`: the canonical teardown (subview gone,
alias cleared, window hidden), a detached control letting `StartGameControl` build the
next one, `handleFlags` driving it for `QF_LOADGAME`/`QF_ENTERGAME` with the timer
reset, `GlobalTimer.reset`'s full field list, and a real-disc frame that proves the
boot loop supplies the seam (fade/shake zeroed, then the same frame's `GSUpdate`
advances the fresh timer to the clock, as upstream's `:837` → `:1901` order does).
Gates: unit 4365, EE 4451, demo 4559, `npm run check` clean, web build ok.

## Round 1463 — EF_TEXTSCREEN's cursor restore, and a stale-spec sweep

**Why.** The same unwired-seam hunt as r1461/r1462, this time in
`Interface::HandleEvents` (`Interface.cpp:716–805`). Its `EF_TEXTSCREEN` branch
does two things — `winmgr->SetCursorFeedback(config.MouseFeedback)` and
`RunFunction("TextScreen", "StartTextScreen")` — and boot's `handleEventsLoop`
supplied `runGUI` but **not** `cursorFeedback`. A text screen opened straight
after a cutscene therefore kept the `MOUSE_NO_CURSOR`/`MOUSE_NONE` state that
`WindowManager::DrawCursor` reads (`WindowManager.cpp:500–502`): no cursor at all
on the screen the player is looking at. Second defect on the same line: the
engine's fallback for an unset config was `3` (`MOUSE_NONE`) where
`InterfaceConfig.h:78` defaults `MouseFeedback` to `0` (`MOUSE_ALL`), so even a
wired seam would have hidden the cursor on any pre-config frame. Both fixed; the
seam now routes to the host `WindowManager` (`Interface::winmgr`) and logs when
no manager is attached (rule 12).

**Stale-spec sweep (no code change, but the docs were lying).**
`docs/engine/mechanics/avatar-animation.md` still declared `ONE_FILE`,
`FOUR_FILES_3` and "the rest of the type enum" unported, `bodyLayout` the
fallback for them, and weapon/ranged stances `null` because equipment was not
parsed. Verified false against the port: `getAnimResRef` covers **every** upstream
case including `addHLSuffix` (`CharAnimations.cpp:2662–2730`, the 22
`FOUR_FILES_3` civilian rows in BG2:EE's 341-row `avatars.2da`), the
`GetAnimations` merge switch keeps upstream's quirks (`FOUR_FILES_3` halves
orientations for WALK only, `TWO_FILES_4` writes one part into every
stance×orient cell, the PST family pairs all but WALK/RUN/PST_START), and
`Actor::SetUsedWeapon`/`SetUsedShield` (`Actor.cpp:10039–10082`) drive
`setWeaponType`/`setRangedType` from real equipment. Only `shadows.2da` and
`wingbuff.2da` remain unmerged — and all three extra tables (`walksnd` included,
which _is_ ported since r1399) are absent from BG2:EE and the demo
(`grb find "^(shadows|walksnd|wingbuff)\.2da$"` → 0 matches), so the residue is
moot for this target. The spec now says so, so the next round does not re-dig or
"re-port" finished laws.

Pinned by `r1463-textscreen-cursor.test.js` (config value honoured, non-default
`MouseFeedback`, the `MOUSE_ALL` fallback with no config, the text screen still
opening without the seam, and a real-disc frame proving boot passes the seam
through to the `WindowManager`) plus the corrected
`interface-handleevents.test.js` expectation. Gates: unit 4369, EE 4455, demo
4564, `npm run check` clean, web build ok.

## Round 1464 — the ctrl debug-key family (`GameControl::OnCheatKeyRelease`)

**How it surfaced.** A dead-law sweep — engine functions exported with no caller
anywhere except tests — flagged `Interface::cheatEnabled` (`Interface.h:710–713`) as
never called. Its only upstream users are `GameControl::OnCheatKeyRelease`
(`GameControl.cpp:888`) and `GemRB.CheatEnabled` in the GUIScript binding, and our
`GameControl.onCheatKeyRelease` was a one-line stub delegating to
`services.onCheatKeyRelease` — a host hook that **boot never supplied**. So the entire
ctrl debug-key family was dead: every key fell through to normal key handling and did
nothing.

**Ported.** `GameControl::OnCheatKeyRelease` (`GameControl.cpp:886–1151`) now lives in
`core/GUI/GameControl.js`, gated by `config.CheatFlag` (`EnableCheatKeys`,
`InterfaceConfig.cpp:169`) and **always consuming** the event (`:1148–1150`, so an
unmatched ctrl-key never leaks). Limb by limb: `a`/`z` animation cycling, `s` stance,
`c` force-cast `SPWI207` (`:78`) on the hover object, `d` trap/secret detection,
`e` `ReversePCs`, `g`/`m`/`M`/`n`/`o`/`u`/`U`/`V`/`x` debug dumps, `i` the original
game's interact trigger (with its `MC_EXPORTABLE` guards and the `Roll(1, size, 0)`
walk), `j` teleport via `MoveBetweenAreasCore`, `k`/`q` leave/join party actions,
`l` `S056ICBL` playback, `p` the two centering `ScreenFlags` flips, `r` resurrect
through a `CurrentHPModifier` effect with param `0x30001`, `t`
`AdvanceTime(Time.hour_size)`, `v` `ExploreMapChunk(mouse, RAND(0,29), 1)`,
`w` ground-pile consolidation, `Y` all-enemies damage with the documented
**fallthrough** to `y`, and `y`'s magic → acid → crushing finish-off while not
`IF_REALLYDIED`, then container/door unlock by `ScriptableType` (`Scriptable.h:106–111`).
The `4`/`5`/`6`/`7` overlay cyclers keep upstream's function-static index arrays
(`:897–913`) whose element 0 is _off_, including `6`'s "a map overlay forces the fog
display on, leaving it clears `DebugPropVal`" quirk (`:1132–1144`).

**Deviations.** Upstream's `fmt::println` dumps go through `Log` at MESSAGE (the
`dumpActorInfo` convention, `PrintCollection` → `printCollection`); `FlushLogs()` is
unnecessary because a log write is immediate. Boot now also hands the GameControl the
`core->Time` struct (`services.time`) so `t` has `hour_size`.

Pinned by `r1464-cheat-keys.test.js`: the `CheatFlag` gate, always-consume, `e`/`t`/`v`,
`j`'s same-area teleport tail, `k`/`q`, `r`'s effect params, `y`'s three damage passes
vs the corpse's single one, container/door unlock, `1`'s additive
`IE_ARMOR_TYPE`, the `4`/`5`/`6`/`7` cyclers (including the forced-fog clearing), `p`'s
two flips, and a real-disc frame proving the live `GameControl` runs the law with
boot's service bag. Gates: unit 4380, EE 4466, demo 4576, `npm run check` clean, web
build ok.

## Round 1465 — the Interface ctor clock block (`Maximum Frame Rate` + `ApplyTooltipDelay`)

**How it surfaced.** The same dead-law sweep as r1464: `applyTooltipDelay`
(`Interface.cpp:4259–4276`) was ported, cited and unit-tested, but **nothing called
it** — not boot, not a GUIScript. Two consequences followed from one missing ctor
block (`Interface.cpp:473–479`): `WindowManager::ToolTipDelay` stayed at its static
`500` (`WindowManager.cpp:25`) no matter what the player configured, and
`Time.ticksPerSec` was never assigned at all, so `GlobalTimer::UpdateViewport`'s
`1000 / time.ticksPerSec` always ran at `TimeStruct`'s constructor default 15 —
i.e. `Maximum Frame Rate` had no effect on the game clock. Both variables ship in
`defaults.ini` (`Maximum Frame Rate = 30`, `Tooltips = 50`), so the stock BG2:EE
configuration is 15 tps and a **1250 ms** tooltip delay, not 500.

**Ported.** `Interface.cpp:473–479` runs at the same point in boot (right after
`InitializeVarsWithINI`, `:2308–2377`, seeds `defaults.ini`): the new
`applyMaximumFrameRate` reads `Maximum Frame Rate` with `vars.Get`'s atoi/ieDword
semantics (`Math.trunc(x / 2)`) and `applyTooltipDelay` runs immediately after.
`applyTooltipDelay` lost its mandatory feature argument — upstream's
`ApplyTooltipDelay()` takes none, reading `HasFeature` and `vars` itself — and now
defaults to `Interface::GameFeatures` plus the GUI dictionary (`GetDictionary`), so
boot and the GUIScript path call it bare. The GUIOPT half is
`DisplayHelpTooltipDelay` (`GUIOPT.py:330–333`): it is the **Tooltips slider's
OnChange action**, refreshing the `OPTHELP` pane _and_ calling
`GemRB.UpdateTooltipDelay` (`GUIScript.cpp:11494–11499`), so the delay follows the
knob live. `optSlider` (`GUIOPTControls.py:31–49`) now takes that action — when one
is given it replaces the anonymous help-text lambda, exactly as upstream
(`:40–45`) — and only the Tooltips slider installs one; the mouse-scroll-speed
sibling is already served by boot's `setGameplayOption` →
`Interface::SetMouseScrollSpeed` (`:3541–3544`).

**Deviations.** (a) Upstream reads the two variables inline in the constructor; the
port needs them after the dictionary is seeded, so they are one named step with the
ctor cite — the same shape as the existing `mouseScrollSpeed` helper for `Main`'s
inline block (`:996–1013`). (b) `vars.Get` returning 0 for an empty/unparsable
`Maximum Frame Rate` gives `ticksPerSec = 0`, which `GlobalTimer::UpdateViewport`
divides by; the port keeps upstream's value and logs an ERROR naming the variable
and the resulting tick rate instead of freezing silently (rule 12).

Pinned by `r1465-ctor-clock-tooltip.test.js`: `ApplyMaximumFrameRate`'s default
(30 → 15), 61 → 30 truncation, string values, and the logged zero; the
`ApplyTooltipDelay` ladder through the canonical stores (BG2 ×25: 99 → 2475 ms, 100 =
never; PST ×21); the GUIOPT slider reapplying 60 × 25 = 1500 ms while the
help pane still shows 18017 and the other sliders leave the delay alone; and a real
BG2:EE + demo boot asserting `game.time.ticksPerSec` and a live
`WindowManager.ToolTipDelay` of 1250 from `defaults.ini`. Gates: unit 4383, EE 4470,
demo 4580, `npm run check` clean, web build ok.

## Round 1466 — `DisplayMessage::DisplayString`'s sink routing (`MsgSys` label/textareas)

**How it surfaced.** The dead-law sweep again: `Interface::GetMessageLabel`
(`Interface.cpp:3024–3027`) had **no caller anywhere**, and `DisplayMessage.displayString`
short-circuited to a host sink (`services.displayMessage`). Upstream's
`DisplayMessage::DisplayString(text, color, target)` (`DisplayMessage.cpp:207–231`) is a
four-branch router: a visible `Label` at `("MsgSys", 1)` (the inline console) takes the
raw text with `SetColors(color, ColorBlack)`; else a visible `TextArea` at
`("MsgSys", 1)` (the EEs' inventory feedback area, `GUICommonWindows.py:158`) takes
`[p][color=XXXXXXXX]text[/color][/p]`; else `TextArea("MsgSys", 0)` — with **no**
visibility test (`:224–228`) — appends that markup through `DisplayMarkupString`; only
then does the line become `target->overHead` text. Because the port skipped to the host
sink, plain lines (roll strings, rest/constant messages) bypassed MsgSys entirely while
the markup paths (`DisplayMarkupString`) already appended into it — two different
message paths for the same window.

**Ported.** The routing now is upstream's, and the two lookups are `GetControl<Label|TextArea>`
_casts_ (`GUIScriptInterface.h:134–137`), so boot resolves them through a new
`asControl(group, id, Class)` and a control of the other class resolves to `null` —
exactly why `GetMessageLabel` and `GetMessageTextArea(1)` can share id 1
(`MessageWindow.py:34` only aliases `MsgSys:0`, so on stock BG2:EE the third branch runs).

**Deviation (interim host, rule 13 order).** While no `MsgSys` window is loaded — early
boot, before the authored message window exists — the line still goes through the host
sink so narration stays visible. The sink is now the _last_ resort before the overhead
fallback, not the first branch; the moment the CHU message window is aliased, upstream's
routing takes over (pinned both ways).

Pinned by `r1466-displaystring-routing.test.js`: all four branches in order (label colors

- raw text, `TextArea(1)` visibility gate, the message textarea's missing visibility gate,
  the sink and the overhead tail), and on both real installs a booted engine whose
  `core->GetDisplayMessage()` seams resolve `null` before the alias, then route through an
  aliased `TextArea` at `MsgSys:0`, through the visible inventory textarea at `MsgSys:1`,
  and through a `Label` at `MsgSys:1` — with the cast refusing the wrong class each way.
  Gates: unit 4384, EE 4472, demo 4582, `npm run check` clean, web build ok.

## Round 1467 — `Window`'s frameless default (`Interface::HasCurrentArea`)

**How it surfaced.** The dead-law sweep listed `Interface::HasCurrentArea`
(`Interface.cpp:3604–3608`) with no caller. Its only upstream user is the `Window`
constructor (`Window.cpp:18–29`), which applies **two** defaults: `DestroyOnClose`
always, and `Borderless` — "default ingame windows to frameless" — whenever
`core->HasCurrentArea()`. The port only ever applied the first, so every authored
in-game window kept its frame, and the two `Borderless` consumers in
`WindowManager` (the frame draw test, and the modal close-sound test) took the
wrong branch.

**Ported.** The `Window` ctor now sets `Borderless` from `hasCurrentArea(getGame())`,
which reads `Game::GetCurrentArea()` — the `Scriptable::area` field that
`Game::GetMap(name, change)` sets through `setMap`. So the flag appears exactly when
an area is loaded: the HUD windows created by `Game::EnterGame` **before** `ChangeMap`
(`Interface.cpp:868–874`) stay framed, while inventory/records/journal windows opened
afterwards are frameless — the same split upstream has, since `core->HasCurrentArea()`
also reads false during `EnterGame`.

Pinned by `r1467-window-borderless.test.js`: no game / no area / area-loaded through
the ctor, with `DestroyOnClose` unaffected, plus a booted engine on both real installs
asserting the HUD window is framed and a window created after `Game::GetMap` is not.
Gates: unit 4385, EE 4474, demo 4584, `npm run check` clean, web build ok.

## Round 1468 — the area-extension projectile lifecycle was already ported (spec/ledger correction)

**How it surfaced.** Reading `docs/engine/mechanics/projectiles.md` §7 ("Area extension
unported … no explosion visuals/children exist") against the engine: the whole state
machine is there — `checkTrigger`/`getNextExplosionState` (`Projectile.cpp:1715–1805`),
`initExplodingPhase1` (`:1490–1557`), `spawnChildren`/`spawnFragments`,
`secondaryTarget` + `SetScreenShake`, `InCone` (`:1121`), the `IsFreezed`
(`:1315–1318`) and `PTF_TIMELESS` timestop (`:1320–1323`) gates, and even the "unported"
`PEF_LINE`/`PEF_BOUNCE`/`PEF_CURVE`/`PEF_FALLING`, `FailedIDS`/`touchAttack` and
`successSpell`/`failureSpell` limbs. §7 was written in round 20 against `packages/sim`,
which was archived; the census that landed the machine (r1219) updated the section below
it but never the deviation list.

**Evidence, not reading.** A live probe over the demo disc found 103 of 265
`projectl.ids` rows carrying an extension block (`FIREBALL`, `WEB`, `ARROWEX`, …), and
`SPWI304` casts `PSPEART` — a projection with no extension — which is why a spell-level
check can still look like the old direct-apply path. `FIREBALL.pro` driven through the
real game loop runs `NEW → TRAVELLING → EXPLODING → BURNING_DOWN → EXPIRED`.

**Landed.** `r1468-fireball-explosion-lifecycle.test.js` pins that lifecycle on real data
and both `Update` gates (frozen: nothing moves; timestop: `doStep` is not reached unless
`PTF_TIMELESS`). `mechanics/projectiles.md` §7 now describes the ported behaviour with cites
and keeps only the genuine remaining gaps — display-side (BAM/trail/VVC, `ProHeights`,
screen shake, sound emission are host raster/audio seams, rule 5) and the tick-stepped
`speed/2` motion. The ledger's projectile entry was re-pointed from the archived
`packages/sim/src/projectiles.js` to the engine files and its stale note replaced.

**Finding for later rounds.** 116 of the 260 ledger entries still name archived trees
(`packages/sim`, `packages/core`, `apps/web`, `_archive_/web-ui`) as their `target`; this
round re-pointed the projectile one and verified its claims, which is the method for the
rest — each needs its behaviour re-checked against the engine before the target is
rewritten, not a mechanical string replace.
Gates: unit 4385, EE 4474, demo 4587, `npm run check` clean, web build ok.

## Round 1469 — the engine owns window dragging (`Window::IsDraggable` / `OnMouseDrag`)

**How it surfaced.** `Window.isDraggable` was a host stand-in answering
`!(flags & Modal)` — and it had **no caller**. The comment beside the press path
admitted the rest: _"moving windows with OnMouseDrag is not ported, the host owns
window move"_ — a rule-13 stand-in for a mechanism upstream keeps in the engine.

**The upstream law** (`core/GUI/Window.cpp`):

- `IsDraggable` (`:316–325`): false unless `trackingView == this` — the press must have
  been tracked by the **window itself**, not a control — and then the CHU `Draggable`
  flag, or `ModState(GEM_MOD_CTRL) && MouseButtonState(GEM_MB_ACTION)`. There is no
  modal exception; the stand-in had both limbs wrong.
- `:551–553`: a draggable window retargets a subview-less point to itself, so
  `:571–577` can run `OnMouseDrag` _instead of_ `DispatchMouseMotion` — upstream's
  stated purpose is "so that we can move windows that otherwise ignore events". This
  happens **before** the `MOUSE_DRAG_RADIUS` gate, so a one-pixel move already drags.
- `OnMouseDrag` (`:658–669`): draggable → `frame.origin - me.Delta()`; otherwise
  `ScrollView::OnMouseDrag` (the scrollbar/scroll behaviour).

**Landed.** All three in `GUI/Window.js`; `EventMgr::ModState`/`MouseButtonState` were
already ported as module statics and feed the gate. Tests pin the flag limb, the
Ctrl+action limb, the frame move with `delta`, the skipped motion dispatch, and the two
negative cases (no flag ⇒ no move; a control's drag is not a window move).
Gates: unit 4390, EE 4479, demo 4592, `npm run check` clean, web build ok.

## Round 1470 — pinning `IniSpawn`, the least-tested large module

**How it surfaced.** Ranking core modules by lines against how many tests mention them
put `IniSpawn.js` first (701 LOC, two references). Rule 8 says a port increment is not
done until its law is exercised headlessly — the `spawn.ini` pipeline never was.

**What the audit found.** The JS matches upstream; no port change was needed. Two
behaviours are worth recording because they are easy to get wrong later:

- The hour mask (`Core.cpp:255–262` `Schedule`, `globals.h:158` `SCHEDULE_MASK`) is
  evaluated against **`event.lastSpawndate`**, not the current game time
  (`IniSpawn.cpp:802`) — it asks "did the previous spawn fall in an allowed hour?".
  My first test assumed game time and failed; the code was right.
- `lastSpawndate` is re-armed _inside_ the critter loop (`:807–814`), so each
  scheduled critter stamps its own spawn time within one group pass.

**Landed.** `r1470-inispawn-spawngroup.test.js` pins the interval gate (including the
`gameTime == 0` first-area escape), the SpawnCount loop with `CF_HOLD_POINT` keeping one
selected point, the per-critter re-arm, the hour mask (no bits / wrong hour / matching
hour), and `SelectSpawnPoint`'s modes (`e` returns before the point list, `s` takes the
first entry, `i` uses `point_select_var % count`) with the `Orientation2` →
`Roll(1, 16, -1)` facing fallbacks. `mechanics/area-spawns.md` gained a section documenting
the `spawn.ini` pipeline, which the spec previously omitted entirely.
Gates: unit 4395, EE 4484, demo 4597, `npm run check` clean, web build ok.

## Round 1471 — the ledger's test links were partly fictional (124 dead pointers, 17 unlinked entries)

**How it surfaced.** Re-pointing four archived `packages/sim` targets (r1468 follow-up), I
wrote the entries' `tests` arrays from memory and then checked them — two of the paths did
not exist. So I checked _all_ of them.

**What the check found.** Of the test references in the ledger, 124 could not serve as
evidence at all: `packages/sim/test/*` (archived with `@grb/sim`), `e2e/viewer.spec.js`
(e2e archived, and e2e is not part of the gate), `_archive_/web-ui/*` and
`_archive_/e2e/*` (archived suites), and the deleted host probes
`scripts/probe-boot-combat.mjs`, `scripts/probe-areas.mjs`,
`scripts/capture-warnings.mjs` (rule 16 moved probes to `grb-tmp/`). 97 entries were
affected and 82 of them were left with **no** evidence link at all — the generated report
had been printing `verified` entries whose "pinned by" pointers could not be opened, or
opened a suite that never runs.

**Landed.**

- Every one of those 124 references is gone from `port-manifest*.json`; each touched entry
  records what was dropped and why. 16 `verified` entries whose sole evidence was a deleted
  probe script are now re-linked to the real unit tests that pin their law
  (`boot-combat`, `boot-dialog`, `boot-spells`, `boot-equipping`, `map-drawables`,
  `boot-fog`, …) — the probe found the bug, the test now holds the line.
- 92 entries were re-linked: four by hand (Actor reset/newStat, the `PerformAttack` hit
  chain, Container locks/traps, the FX damage/haste/resistances handlers), the rest by
  symbol search over `packages/engine/test/*.test.js`. Every symbol-based link is marked as
  such in the notes — a pointer, not proof — and the catch-all
  `truthfulness-sweep.test.js` is excluded so a broad suite cannot stand in for a specific
  law.
- 17 entries still have no test link. They are the next rounds' queue, and the honest state
  now shows them instead of a dead path: `RNG.cpp`, the authored encounter-area loader,
  `GAMImporter`/`CREImporter` actor-block round-trip, the dev log labels, `DLGImporter`,
  `CREImporter` APR, `fx_protection_spelllevel`, `fx_lore_modifier`,
  `fx_magic_resistance_modifier`, `fx_identify`, the `attackedby` charm snap-out,
  `MoveFamiliars`/`AdvanceTime` day-night, `fx_maximum_hp_modifier`, `pcf_morale`,
  `pcf_xp` level-up feedback, `fx_change_weather` and `fx_casting_glow`.
- Also re-pointed this round: four entries now name their engine homes
  (`core/Scriptable/Actor.js`, `core/Scriptable/Container.js`,
  `plugins/FXOpcodes/handlers.js`, `core/EffectQueue.js`). Entries still naming
  `packages/sim`/`apps/web`: 116 → 109 (each needs its behaviour re-verified before its
  target is rewritten — never a mechanical string replace).

Verified after the sweep: 262 entries, **0** references to a missing path, **0** references
to an archived suite or a deleted probe, 17 entries honestly unlinked. No engine code
changed; the round makes the project's single source of truth true, which is what the branch
exists for. Gates: unit 4395, EE 4484, demo 4597, `npm run check` clean, web build ok.

## Round 1472 — the 17 unlinked ledger entries: behaviour re-verified, targets re-pointed, 2 dead entries removed

**Where this came from.** r1471 left 17 entries with no evidence link. All 17 named a
`packages/sim/*` (or `apps/web/*`) target — the archived behavioural port — so each one had
to be _re-verified against the engine_ before its target could be rewritten (a mechanical
string replace would just move a lie).

**Verified faithful, re-pointed to the engine home + the real test.**

| Law (upstream)                                                | Engine home                                     | Pinned by                           |
| ------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------- |
| `fx_protection_spelllevel` :3572 (+ globe states :5027/:5040) | `plugins/FXOpcodes/handlers.js`                 | `fxopcodes.test.js`                 |
| `fx_lore_modifier` :1804                                      | same                                            | same                                |
| `fx_magic_resistance_modifier` :5169                          | same                                            | same                                |
| `fx_identify` :4822                                           | same                                            | same                                |
| `fx_maximum_hp_modifier` :1645–1716                           | same + `Actor.js` `pcf_hitpoint`                | `fxopcodes` + `actor-pcf`           |
| `fx_change_weather` :8057                                     | same + `Game.js` `startRainOrSnow`              | `fxopcodes` + `game-weather`        |
| `fx_casting_glow` :4561–4605                                  | same + `GameData.js` `initCastingGraphics`      | `fxopcodes` + `spell`               |
| `Game::MoveFamiliars` :2597–2604                              | `core/Game.js` `moveFamiliars`                  | **new** `move-familiars.test.js`    |
| CRE APR `×2`/fold-11 :1301–1305                               | `plugins/CREImporter/CREImporter.js`            | **new** `cre-apr-roundtrip.test.js` |
| `pcf_morale`/`pcf_morale_break` :827–868                      | `core/Scriptable/Actor.js`                      | `batch215-morale`                   |
| `pcf_xp` :1258–1275                                           | same                                            | `actor-pcfs`                        |
| `attackedby` charm snap-out :2781–2799                        | same (`refreshEffects` trigger pass)            | `actor-refresh`                     |
| `core/RNG.cpp`                                                | `core/RNG.js`                                   | `rng` + `r1458-rng-law-pins`        |
| `DLGImporter`                                                 | `plugins/DLGImporter/DLGImporter.js`            | `dialog`                            |
| GAM actor block + CRE round-trip                              | `plugins/GAMImporter/` + `plugins/CREImporter/` | `gam` + `gam-write`                 |

**Two entries removed, not re-pointed** — they recorded sim-only helpers with no upstream
mechanism behind them: `describeActor` (a dev log label; gone from the tree, the engine names
actors upstream's way via `getScriptName` + `getGlobalID`) and the sim's synthetic ambush
monster AI (the engine loads authored encounter areas through the `IniSpawn` port, i.e. the
real mechanism). An entry describing a stand-in has no place in a 1:1 ledger.

**New pins this round.**

- `move-familiars.test.js` (3 cases): only the NPC store is walked, the gate reads the
  **base** `IE_EA` (a modified EA does not make a familiar), an unplaced familiar
  (`getCurrentArea()` null) is skipped, and the transfer goes through
  `MoveBetweenAreasCore` (position + READY stance + `face −1` keeps the facing). A missing
  target map leaves the familiar in place and reports `script-travel-failed` (rule 12).
- `cre-apr-roundtrip.test.js` (2 cases): the stored attacks byte is doubled and folded by
  −11 above 10 — 5 → 10 but 6 → 1 (the threshold is on the _doubled_ value), 10 → 9,
  11 → 11; built through `serializeCre` → `parseCre` → `importCreature`, so the whole
  read path is exercised.
- Engine change: `WB_TYPEMASK` is now a named constant beside `fxChangeWeather`
  (Game.h:82) instead of a bare `& 3`.

**Spec fixups (rule 10).** `mechanics/effects.md` § ChangeWeather and § CastingGlow still
described `spells.js`, sim seams (`onWeatherChange`, `onCastingGlow`) and test files that do
not exist (`weather.test.js`, `casting-glow.test.js`). Both sections now name the engine
implementations, the real code cites and the tests that actually run.

Ledger after this round: 260 entries, **0** without a test link, 0 references to a missing
path. Entries still naming `packages/sim`/`apps/web`: 109 → 93 (each remaining one is the
same re-verify-before-re-point job).

Gates: unit 4400 (+5: the two new test files), EE 4489, demo 4602, `npm run check` clean, web build ok.

## Round 1473 — boot ran a GUIScript-only step (and warned about it): Game arms its own master script

**How it surfaced.** A headless log sweep of the retail BG2:EE boot (`grb-tmp/logsweep.mjs`
on `_blobs_/Baldur's Gate II Enhanced Edition`) printed, at every boot:

    warn Core {} UpdateMasterScript: worldmap pair 'worldmap' + ''

**What was wrong.** `boot.js` armed the master script through
`Interface::UpdateMasterScript` and passed `getWorldMap` (the _current_ instance) as the
loader. Upstream has no such boot step: `Game::Game` arms the script itself —
`SetScript(core->GlobalScript, 0)` (Game.cpp:69–72, scratch 0 = SCR_OVERRIDE) — and
`Interface::UpdateMasterScript` (Interface.cpp:2653–2674) has exactly **one** caller,
`GemRB_SetMasterScript` (GUIScript.cpp:1506–1516), i.e. the Start.py campaign hand-off.
So the boot call reloaded nothing (it "loaded" the map it already had, or null), and when
null it logged a warning that read like a missing resource. The port therefore ran a
GUI-script step at boot and produced a misleading diagnostic — both rule 13 problems.

**Landed.**

- `boot.js` now mirrors the Game constructor: `game.setScript(getGlobalScript(),
SCR.OVERRIDE)`. The world-map reload stays where upstream has it — the `setMasterScript`
  seam, whose loader reads the WMP from the resource manager (`GUIScript.cpp:1513–1515`).
- The failure message in `Interface::updateMasterScript` now says what failed and that the
  old map survives: `UpdateMasterScript: could not load world map '<ref>' (companion
'<none>'); keeping the previous map` (rule 12 — the old text named no failure at all).
  `interface-masterscript.test.js` pins the new wording.
- Pin: the demo-disc boot test (`boot installs BALDUR as the global script …`) now captures
  warnings and asserts the GUIScript-only world-map reload does **not** run at boot, next to
  its existing `game.Scripts[0].name === "BALDUR"` check — the arming still happens, just
  through the faithful call.

**Sweep after the fix.** Retail EE boot: 16 → 15 unique log lines (the world-map warning is
gone), actors and `gameTime` unchanged, so the authored opening still runs. The remaining 15
lines were audited one by one against `known-issues.md`; the only one not yet recorded,
`DEACTIVATE(O:OBJECT*): target Object: Malaaq not found (sender AR0601)`, is now documented:
AR0601.bcs targets a **name** object, name resolution compares `GetScriptName()`
case-insensitively (`Map.cpp:1969–1985` + `ieVariable`), and all 9 AR0601 actors store
`None` in the CRE 0x280 script-name field, so upstream's `DEACTIVATE` is a silent no-op —
the line is our rule-12 report of a real no-op, not a bug.

Also made honest, not just green: `ee-real-data.test.js`'s "only the known startup
diagnostics" check asserted an exact ordered list, so it was already sensitive to how much a
previous test had loaded (WEAPPROF shows up in a full-suite run, not in isolation). It now
asserts the _set_: every line must be in the audited `known-issues.md` list and the
unconditional ones must be present, so a resurrected line (the world-map warning) still
fails while load-order noise does not.

Gates: unit 4400, EE 4489, demo 4602, `npm run check` clean, web build ok.

## Round 1474 — the opcode message seam was a name-keyed stand-in, and the IWD handlers were mis-read

**How it surfaced.** Auditing the FX context against upstream's call sites while re-reading
`fx_set_poisoned_state` (FXOpcodes.cpp:1921). Upstream prints through the message object:

```cpp
displaymsg->DisplayConstantStringName(HCStrings::StateHeld, GUIColors::WHITE, target);
```

The engine's opcode context instead exposed `displayConstantStringName(target, "Name")` — a
hand-written seam that looked the string up by **name** and emitted it directly. Two failures
followed from it:

- the IWD opcodes already call it the upstream way — `(HCStrings.UsingFeat, GUIColors.WHITE,
target)` — so every one of those messages was silently mis-read: a strref was used as the
  target and a colour as the "name" (IWDOpcodes.js:1109, 1120, 1155, 1189, 1226, 1263, …);
- the BG2 handlers looked "fine" only because they matched the stand-in: the text skipped
  `DisplayMessage` altogether, losing the speaker name/colour and the
  `SRefs.Get(stridx, speaker)` personalization that is the whole point of
  `DisplayConstantStringName` (DisplayMessage.cpp:302–316).

The EffectQueue seam had the same home-grown shape in the other direction —
`(actor, index)`, transposed from upstream — so its three call sites (EffectQueue.cpp:986,
1052, 1057) also spelled the arguments in a private order.

**Landed.**

- Both seams now mirror `displaymsg`'s own signature, `(ref, color, speaker)`, and delegate to
  the engine `DisplayMessage` (`boot.js` opcode context + queue services). No name lookup, no
  private argument order: a call site cannot silently drop or transpose an argument.
- All 22 BG2 handler call sites and the 3 `EffectQueue` ones now pass what their C++ lines
  pass (`HCStrings.X, GUIColors.WHITE, target`), including the alignment-glow table lookup
  (`HCStrings[glow[0]]`, FXOpcodes.cpp:3845) and the `(stridx, stridx2)` pair of
  `DisplayConstantStringNameString` (FXOpcodes.cpp:3713 "SpellFailed/OffhandUsed").
- New end-to-end pin `fx-message-seam.test.js` (demo disc): boot → real registry →
  `State:Poisoned` with `RPD_SNAKE` → the host `onDisplayString` sink receives exactly the text
  `displaymsg.getStringReference(HCStrings.StateHeld, pc)` resolves to. Checked against the old
  code: with the name-keyed seam the same path emits an unrelated string, so the pin is real
  evidence, not a tautology. The opcode and save/resist unit tests now assert the upstream
  argument shape `[HCStrings.X, GUIColors.WHITE, actor]`.

Rule 13 in one line: the seam was our invention where upstream's message object already
existed; the fix deletes the invention and calls it.

**Same family, next round (recorded here so it is not re-dug).** A sweep for seams called
with differing argument counts (`grb-tmp/argshape-audit.mjs`) found the script-runtime
message seams (`boot.js`, `const rt = script.runtime`) still hand-formatting what
`DisplayMessage` already owns: `rt.displayConstantString(idx)`,
`rt.displayConstantStringName(idx, actor)` (2 args where upstream passes
`(stridx, color, speaker)`), `rt.displayConstantStringAction`, `rt.displayConstantStringValue`
and `displayStringCore(target, strref, flags)` — the 18 `ActionLinks.js` call sites match
those private shapes, and the comment above them calls it deliberate ("markup/colour are the
host's concern, rule 5"). That is exactly the stand-in this round removed from the opcode
path: the fix is to delegate the runtime seams to `displaymsg` (the engine already builds one
and the host already receives its text through `onDisplayString`) and let the 18 call sites
pass upstream's arguments, then re-pin the affected action tests.

Gates: unit 4400, EE 4489, demo 4603 (+1 new test), `npm run check` clean, web build ok.

## Round 1475 — the script actions were printing through hand-formatting seams, not displaymsg

**Where this came from.** The r1474 sweep for seams called with inconsistent argument counts
(`grb-tmp/argshape-audit.mjs`) flagged the _script-runtime_ message seams: 18
`ActionLinks.js`/`GSUtils.js` call sites used private shapes (`displayConstantStringName(idx,
actor)`, `displayMsgCentered(idx)`, `displayConstantStringValue(idx, value)`,
`displayConstantStringAction(idx, attacker, target)`) that `boot.js` hand-implemented with
`emitString(hcString(…))`. The comment above them justified it as a plain-text projection
("markup/colour are the host's concern, rule 5") — but upstream's actions do not go through any
such helper:

```cpp
displaymsg->DisplayConstantStringName(HCStrings::GotQuestXP, GUIColors::XPCHANGE, actor);  // Actions.cpp:2955
displaymsg->DisplayMsgCentered(HCStrings::GotItem, FT_MISC, GUIColors::XPCHANGE);           // :4257
displaymsg->DisplayConstantStringName(HCStrings::NoSeeNoCast, GUIColors::RED, Sender);      // :6877
```

**What the stand-in cost.** Every converted call site was dropping information the engine
already implements: the colour (`XPCHANGE`, `RED`, `WHITE`, `LIGHTGREY`), the `FT_*` feedback
gate `DisplayMsgCentered` applies (`DisplayMessage.cpp:389`), and the
`SRefs.Get(stridx, speaker)` + speaker-name formatting of `DisplayConstantStringName` — the
messages were plain strings emitted straight to the host.

**Landed.**

- `boot.js`: the six transposed runtime seams are **deleted**; the runtime simply carries the
  message object (`rt.displaymsg`, which boot already set for `displayStringRef`) plus the seams
  that are not DisplayMessage's (`displayStringCore`/`displayStringCoreVC` for GSUtils, the
  `playDefaultSound` cue, `hasFeedback`).
- 12 call sites now mirror their upstream lines, including the colours/types above and the
  `hasStringReference` probe of `AddXPObject` (`Actions.cpp:2953`). `FT` joins `GUIColors` in
  the imports where the centered messages are used.
- Pins: `r1475-runtime-messages.test.js` — `AddXPObject` prints
  `(HCStrings.GotQuestXP, GUIColors.XPCHANGE, actor)` (and the `GotXP` value fallback),
  `RevealAreaOnMap` prints `WorldmapChange` with `XPCHANGE`, `PauseGame` prints `ScriptPaused`
  with `RED`; on the old seams those assertions cannot pass, because the second argument was a
  target or a value. The demo-gated case boots the real engine and asserts `rt.displaymsg` is
  reachable while all six transposed seams are `undefined`.
- `ee-real-data.test.js`'s "script runtime message seams are wired by boot" used to _require_
  the six stand-ins; it now requires `displaymsg` plus the non-DisplayMessage seams and asserts
  the stand-ins are gone.

Rule 13 again: the seam was ours, the mechanism was upstream's — delete ours.

Gates: unit 4403 (+3), EE 4492 (+3), demo 4607 (+4), `npm run check` clean, web build ok.

## Round 1476 — a DisplayString effect displayed nothing: the seams flattened GSUtils' DS_* flags

**How it surfaced.** Re-reading `fx_display_string` against FXOpcodes.cpp:4522–4556 for the
previous round's argument-shape list (`displayStringCore 3arg×3 vs 2arg×2`,
`displayStringName 2arg×10 vs 3arg×1`). Upstream picks the _limb_ with flags and resolves the
message through the message object:

```cpp
DisplayStringCore(target, str, DS_HEAD);                                   // :4539, :8415, :8423
displaymsg->DisplayStringName(ieStrRef(fx->Parameter1), GUIColors::WHITE,
                              target, STRING_FLAGS::SOUND | STRING_FLAGS::SPEECH);   // :4553
```

`GSUtils.cpp:468–520` routes on them: `DS_CONSOLE` → message window, `DS_HEAD`/`DS_AREA` →
`Sender->overHead`, and with _neither_ bit the string is shown **nowhere** (only its sound
plays). The engine had flattened that away:

- the FX context's `displayStringCore` seam hardcoded `DSF.HEAD` and ignored its third
  argument, so the flag belonged to the seam rather than to the call site;
- `fx_display_string`'s normal path called `displayStringName(strref, target)`, whose seam ran
  `displayScriptString(target, strref, 0)` — flags 0. For an actor string without subtitles that
  is neither limb (`GSUtils.cpp:481–520`), so **the effect displayed nothing at all**;
- the actor-services `displayStringCore` seam did the same `flags = 0` flattening, and two
  `Actor` call sites handed a _strref_ to the text-based `displayStringName` seam (upstream
  resolves with `core->GetString` first, Actor.cpp:9472), so the wild-mage surge feedback would
  have printed the number 24198.

**Landed.**

- Both `displayStringCore` seams forward the caller's `flags` again (no hardcoded `DSF.HEAD`);
  `displayStringName` is now `displaymsg.displayStringNameRef(ref, color, speaker, flags)`.
- `fx_display_string` / `fx_float_text` pass what their upstream lines pass: `DSF.HEAD`, and
  `SOUND | SPEECH` for the DisplayStringName path. `DSF` and `STRING_FLAGS` are imported.
- `Actor`'s MD_SUCCESS/MD_FAIL feedback goes through `displaymsg.displayStringNameRef`, which
  resolves the strref exactly like upstream's `GetString` + `DisplayStringName`.
- Pins (`r1476-display-limbs.test.js`): the two FloatText branches pass `DSF.HEAD` (flags 0
  would show nothing), DisplayString passes
  `(24198, GUIColors.WHITE, target, SOUND|SPEECH)` and stays silent under
  `Protection:DisplayString`, and two demo-disc boot cases apply the real effects through the
  registry — the FloatText text lands in `pc.overHead`, and the DisplayString text is displayed
  in _some_ limb. The latter bites: restoring the old flags-0 `displayStringName` seam makes it
  fail, so the "displayed nowhere" bug is provably pinned.

Gates: unit 4406 (+3), EE 4495 (+3), demo 4612 (+5), `npm run check` clean, web build ok.

## Round 1477 — DisplayMsgAtLocation was reached through transposed one-arg stand-ins

**How it surfaced.** The next family on the argument-shape list
(`argshape-audit.mjs`): `displayMsgAtLocation` was called with **three**
(`idx, ft, actor`) and **two** (`idx, container, actor`) arguments, while the engine's own
payload is five. Upstream (`DisplayMessage.cpp:374–388`):

```cpp
void DisplayMessage::DisplayMsgAtLocation(HCStrings strIdx, int type, Scriptable* owner,
                                          const Scriptable* trigger, GUIColors color) const
{
	if (!core->HasFeedback(type)) return;
	if (core->HasFeature(GFFlags::ONSCREEN_TEXT)) { owner->overHead.SetText(...); }
	else { if (owner == trigger) DisplayConstantStringName(strIdx, color, owner);
	       else DisplayConstantString(strIdx, color, owner); }
}
```

`core/DisplayMessage.js` implements exactly that — but no caller ever reached it. Both boot
seams were one-argument re-formatters: the actor-services seam turned `hcString(idx, actor)`
into a host string (dropping the FT gate and the colour), and the container seam additionally
invented a hardcoded `"Container locked"` fallback for `ContLocked` when the TLK string was
empty — text upstream never produces. The owner/trigger split could not even be expressed
through them, and `GameScript`'s runtime object carried a `displayMsgAtLocation` field that
nothing passed any more (dead seam).

**Landed.**

- Both boot stand-ins deleted; the container `ContLocked` fallback string with them.
- `ActionLinks.js`: `ToggleDoor` (`Actions.cpp:2634` → `FT.MISC, door, actor`), `UseContainer`
  (`:5846` → `FT.MISC, container, actor`) and the five `PickPocket` reports
  (`:4684/4729/4762/4778/4786` → `FT.ANY, sender, sender, GUIColors.WHITE`) call
  `runtime.displaymsg?.displayMsgAtLocation(...)`.
- `Actor.js`: critical miss / critical hit (`Actor.cpp:7615/7657` →
  `FT.COMBAT, this, this, GUIColors.WHITE`) call `services.displaymsg?.displayMsgAtLocation`.
- `GameScript`'s dead `displayMsgAtLocation` construction parameter removed.

**Pins** (`r1477-displayat.test.js`). The engine method's three branches: `owner == trigger`
chooses the named limb, a different owner the plain limb with the owner (not the trigger) as
display target; the FT type goes through `HasFeedback` and a refused type displays nothing;
`ONSCREEN_TEXT` routes to `owner.overHead` and nowhere else. Then the call sites' tuples:
`ToggleDoor`'s failure reports exactly `(DoorLocked, FT_MISC, door, actor, undefined)` and
`PerformAttack`'s crit exactly `(CriticalHit, FT_COMBAT, this, this, WHITE)`. Both site pins
bite — removing `FT.MISC` or reverting to the transposed `services.displayMsgAtLocation` seam
fails them. A demo-disc boot case asserts the old seams are `undefined`, the runtime reaches
the engine object, and a real `displayMsgAtLocation` call reaches the host sink.

Gates: unit 4411, EE 4500, demo 4618, `npm run check` clean, web build ok.

## Round 1478 — DisplayConstantStringName lost its colour and its speaker

**How it surfaced.** The next family off the same argument-shape sweep:
`displayConstantStringName` was called `3arg×22` (GameControl/script/fx sites) and
`2arg×12` (Actor), and `displayConstantString` `2arg×1` (GameControl) `1arg×1` (Interface).
Upstream has one signature for each — `DisplayConstantString(stridx, color, target)` and
`DisplayConstantStringName(stridx, color, speaker)` (`DisplayMessage.cpp:186–192, 302–316`) —
and both funnel into `DisplayStringName`, which is what attaches the speaker:
`<colour>Speaker - </colour>text` (`DisplayMessage.cpp:350–372`).

Two boot seams reshaped them, and both dropped the colour by construction:

```js
displayConstantStringName: (idx, actor) => emitString(hcString(idx, actor), actor); // actor services
displayConstantString: (idx, actor) => emitString(hcString(idx, actor), actor); // GameControl services
displayConstantStringName: (idx, _color, actor) => emitString(hcString(idx, actor), actor); // GameControl services
```

`emitString` writes the raw TLK text to the host sink, so every one of those messages displayed
**without a colour and without the "Name:" attribution** — and through a seam the engine's
`DisplayMessage` never saw, so no `HasFeedback`/colour/formatting law applied. The EE suite made
the difference visible the moment it was fixed: `Actor::Damage`'s counter line
(`Actor.cpp:4633`) had been swallowed by the 2-arg seam, so `gui-options` saw only the
`ApUnusable` notice and now sees `Damage1` too.

**Landed.**

- `Actor.js`: 12 feedback sites now call `services.displaymsg?.displayConstantStringName(idx,
GUIColors.WHITE, speaker)` with upstream's colour — encumbrance HalfSpeed/CantMove
  (`Actor.cpp:5323/5328`), death (`:5623`), the damage counter (`:4633`), Damage2 (`:4655`),
  two DamageImmunity sites (`:4663/4668`), CasterLvlInc/Dec (`:5268/5270`), BardSongSilenced
  (`:11015`), NoCritical (`:9690`), ConcealedMiss (`:7519`).
- `GameControl.js`: FamiliarNoHands (`GameControl.cpp:2026`, WHITE) and NoSeeNoCast (`:1927`,
  RED) reach `services.displaymsg`.
- All three arg-dropping boot stand-ins deleted; nothing in the engine references them.

**Pins** (`r1478-constname-speaker.test.js`). `GetEncumbranceFactor(true)` reports
`(HalfSpeed, WHITE, this)` at 1.5× the limit and `(CantMove, WHITE, this)` beyond 2×, and stays
silent without the `FT_STATES` channel; a familiar clicking a container reports
`(FamiliarNoHands, WHITE, actor)` and does not register the click; and a real `DisplayMessage`
produces the speaker-formatted line (`"Minsc - "` plus a colour tag) instead of bare text. The
site pins bite: restoring either transposed seam fails them. A demo-disc boot case asserts the
2-arg actor seam is `undefined` and that the engine method reaches the host sink.

Gates: unit 4416, EE 4505, demo 4624, `npm run check` clean, web build ok.

## Round 1479 — DisplayStringName: strrefs sent down the text overload

**How it surfaced.** Same argument-shape sweep, next seam:
`displayStringName` was called `2arg×7 (Projectile.js) 3arg×1 (Actor.js) 5arg×1 (handlers.js)`.
Upstream has **two** overloads and they differ by argument _kind_, not arity
(`DisplayMessage.cpp:343–348, 350–372`):

```cpp
void DisplayStringName(ieStrRef str, const Color& color, const Scriptable* speaker, STRING_FLAGS flags); // GetString first
void DisplayStringName(String text, const Color& color, const Scriptable* speaker);
```

`core/DisplayMessage.js` mirrors both (`displayStringNameRef` / `displayStringName`). But four
call sites fed a **strref** to the text form, behind boot seams that hid it:

```js
displayStringName: (strref, actor) => emitString(getString(strref), actor),                 // projectile services
displayStringName: (text, actor, presentation) => emitString(text, actor, presentation),   // actor services
```

- `Actor::SetModal`'s leaving / entering / failed notices — `leaving` comes from
  `PersonalizePSTString`, so it is a strref (`Actor.cpp:6597, 8046, 8051` with
  `SOUND|SPEECH`) — the actor seam emitted **the number** into the host sink;
- `Projectile::Setup`'s `PEF_TEXT` line (`Projectile.cpp:222`, LIGHTGREY) — the projectile seam
  resolved it itself, so the colour and the speaker formatting were simply absent;
- the damage line (`Actor.cpp:4648`) and the to-hit roll log (`Actor.cpp:7601`) — text, but
  through the colour-less seam;
- the IWD turning notices called the 3-arg seam with two arguments
  (`IWDOpcodes.cpp:1604/1611/1625`), shifting the target into the colour slot.

The last one also exposed a **regression guard**: deleting the actor seam made the to-hit roll
line vanish entirely (`services.displayStringName` became `undefined`), which the demo-disc
combat test caught immediately — exactly the "silent disappearance" the seam had been hiding.

**Landed.**

- Modal notices → `displaymsg?.displayStringNameRef(<strref>, GUIColors.WHITE, this,
STRING_FLAGS.SOUND | STRING_FLAGS.SPEECH)`; projectile `PEF_TEXT` →
  `displaymsg?.displayStringNameRef(this.StrRef, GUIColors.LIGHTGREY, act, STRING_FLAGS.NONE)`
  (`projectileServices.displaymsg` wired at boot).
- Damage line and roll log → `displaymsg?.displayStringName(text, GUIColors.WHITE, this)`; the
  the `{ kind: "attack-roll" }` seam hint and the host's early return that dropped the roll line
  are gone (upstream displays it, `Actor.cpp:7601`).
- IWD turning notices pass `GUIColors.WHITE` in upstream's argument order.
- Both arg-dropping boot seams deleted.

**Pins** (`r1479-strname-overload.test.js`). `SetModal`'s leaving notice carries
`(strref, WHITE, this, SOUND|SPEECH)` and still turns the state off; `Projectile::Setup` carries
`(StrRef, LIGHTGREY, act, NONE)`; and the two overloads are contrasted on the same number — the
ref form resolves it (and attributes it to the speaker), the text form drops it entirely
(`:352–353`). Both site pins bite (restoring either transposed seam fails them), and the
demo-disc combat test now pins that the roll line reaches the display.

Gates: unit 4419, EE 4508, demo 4627, `npm run check` clean, web build ok.

## Round 1480 — action sounds bypassed the ported AudioPlayback

**How it surfaced.** The argument-shape sweep's next family, `playSound 3arg×2 / 2arg×30 /
1arg×3`. The arities alone were not the problem: the **meaning** of the third argument changed
per call site (`action.int0Parameter` for the speech flag, `action.pointParameter` for a point,
`sender.Pos` for a position), which is the signature of one seam standing in for three upstream
functions. And the boot body ignored it entirely:

```js
playSound: (_sender, ref) => {
  // script runtime seam
  logger.message("Actions", "PlaySound({})", ref);
  playSoundRes(ref); // straight to the audio backend
};
```

Upstream never plays a script sound through the driver. `Actions.cpp:1933–1955` and `:7444` pick
an `AudioPreset`, an `SFXChannel` and, where relevant, a position, and go through
`AudioPlayback` (`Playback.cpp:61–92`):

```cpp
// PlaySound
if (parameters->int0Parameter) PlaySpeech(ref, core->GetAudioSettings().ConfigPresetByChannel(SFXChannel::Char0, Sender->Pos));
else Play(ref, AudioPreset::Spatial, SFXChannel::Char0, Sender->Pos);
// PlaySoundPoint      Play(ref, AudioPreset::Spatial, SFXChannel::Actions, parameters->pointParameter)
// PlaySoundNotRanged  Play(ref, AudioPreset::ScreenAction, SFXChannel::Actions)
// SpellCastEffect     Play(ref, AudioPreset::SpatialVoice, Dialog|Char0+InParty-1|Monster, Sender->Pos)
```

All of that was ported in `core/Audio/Playback.js` (and `AudioSettings`), but no script action
could reach it — so channel volumes, the spatial monitor, the persistent speech source and the
per-EA channel pick were all dead for script-driven sounds.

**Landed.**

- The script runtime carries `audioPlayback` / `audioSettings` (assigned next to the existing
  `rt.displaymsg`, i.e. `core->GetAudioPlayback()` / `core->GetAudioSettings()`); the transposed
  `playSound` seam and `GameScript`'s dead `playSound` parameter are gone.
- `ActionLinks.js`: the four call sites now express upstream's per-action law — speech limb with
  `ConfigPresetByChannel(Char0, Pos)` vs `Play(Spatial, Char0, Pos)`, the point overload on the
  Actions channel, the ScreenAction preset without a position, and the SpellCastEffect voice
  channel chosen by party slot or `EA_EVILCUTOFF`.
- `AudioPlayback::GetBuffer`'s resource seam now logs ResourceManager's `Couldn't find …Tried
.wav` warning: the old direct path emitted it, and routing through AudioPlayback had left a
  missing sound reported only at DEBUG (rule 12).

**Pins** (`r1480-script-audio.test.js`): the point overload's channel+point, the ScreenAction
preset without a position, the three SpellCastEffect channel cases (party slot 3 → `Char0+2`,
evil non-party → `Monster`, neutral non-party → `Dialog`), the speech limb's settings lookup at
the sender position, and a demo-disc boot case asserting the transposed seam is gone and
`ConfigPresetByChannel` resolves a spatial config off the real `sndchann.2da`. The point and
channel pins bite (restoring the seam or dropping the party offset fails them);
`action-links.test.js` and `boot-scripts.test.js` were re-pointed from the old seam shape.

Gates: unit 4423, EE 4512, demo 4632, `npm run check` clean, web build ok.

## Round 1481 — PlayDefaultSound lost its channel: every action sound played on channel 0

**How it surfaced.** Right behind r1480 in the same subsystem: with script sounds now on
`AudioPlayback`, the default-sound path was next (`playDefaultSound 2arg×3 / 1arg×6`). Upstream's
signature is `PlayDefaultSound(index, channel)` — the channel selects the ScreenAction preset and
channel volume (`Playback.cpp:124–127`) — and **every** call names one:

```cpp
Actions.cpp:2963,2985,2991,3004   PlayDefaultSound(DS_GOTXP, SFXChannel::Actions)
GSUtils.cpp:2548                  PlayDefaultSound(DS_GOTXP, SFXChannel::Actions)
Actor.cpp:9962                    PlayDefaultSound(DS_ITEM_GONE, SFXChannel::GUI)
Actions.cpp:2639–2641             PlayDefaultSound(fail, ConfigPresetByChannel(SFXChannel::Actions, *p))
```

The port passed only the index at eight sites, and its boot seam was
`playDefaultSoundIdx(index) => audioPlayback.playDefaultSound(index)` — so `channel` defaulted to
0, the Narrator channel: wrong preset, wrong volume, and for the door not even the door's
position. The engine's `playDefaultSoundConfig` overload (the one upstream's door call uses) was
never reachable.

**Landed.**

- The seam forwards the channel: `playDefaultSoundIdx(index, channel = 0)` →
  `AudioPlayback.playDefaultSound(index, channel)`; both boot assignments (`actorServices` and the
  script runtime) forward `(index, channel)`.
- `ActionLinks.js`: six `DS_GOTXP` sites pass `SFXChannel.ACTIONS`; the failed-door sound builds
  `configPresetByChannel(SFXChannel.ACTIONS, closestApproachPoint)` and calls
  `playDefaultSoundConfig`, falling back to the channel form when no AudioSettings seam exists.
- `GSUtils.js` `DS_GOTXP` and `Actor.js`'s `DS_ITEM_GONE` (`SFXChannel.GUI`) pass their channel.

**Pins** (`r1481-defaultsound-channel.test.js`): AddExperienceParty and AddExperiencePartyGlobal
report `(31, ACTIONS)`; a failed `ToggleDoor` reports the config overload with `DS_CLOSE_FAIL`,
the Actions channel and the door's closest-approach point (plus the channel fallback); and
`ChargeItem`'s breaking charge reports `(9, GUI)`. A demo-disc boot case proves the seam forwards
the channel into AudioPlayback (spying the object). All four unit pins bite — dropping the channel
anywhere fails them.

Gates: unit 4427, EE 4516, demo 4637, `npm run check` clean, web build ok.

## Round 1482 — SetModal's force default, and two call sites that reached a seam nothing set

**How it surfaced.** The sweep's next family: `setModal 3arg×1 (Game.js) 2arg×1 (Movable.js)`.
The arity question led to the signature, and upstream's is
`void SetModal(enum Modal newstate, bool force = true)` (`Actor.h:826`). The port declared
`setModal(newstate, force)` — **no default** — so every one-argument call behaved like
`force == false`:

```js
// with force undefined this branch is taken for *any* repeat call
if (!force && this.Modal.State === newstate) this.Modal.State = Modal.None; // Actor.cpp:6605–6610
```

Re-selecting the modal an actor is already in therefore _turned it off_ — a law upstream reserves
for the explicit `false`. And restoring the default immediately showed the inverse: the one site
that does mean the toggle is `GemRB.SetModalState`, which calls `SetModal((Modal)state, false)`
(`GUIScript.cpp:11122`); `ActionsWindow`'s modal helper passed no force, so the HUD stealth
button only toggled _because_ of the port's wrong default. The EE HUD test caught it.

The next question — who _are_ the two non-Actor call sites? — found a dead seam. Both went
through `services.setModal?.()`:

```js
actor.services.setModal?.(actor, 0, false); // Game.js — Game::RestParty (Game.cpp:1882)
this.services.setModal?.(this, 0); // Movable.js — Movable::DoStep (Movable.cpp:414–419)
```

`actorServices` has no `setModal` member — nothing ever assigned it, so both calls were silent
no-ops (a PC detecting traps kept detecting across a rest; moving never broke a `ModalStateCheck`
modal). Verified at runtime: `typeof pc.services.setModal === "undefined"` after a boot.

**Landed.**

- `Actor.setModal(newstate, force = true)` — upstream's default (`Actor.h:826`), with the toggle
  branch reachable only by an explicit `false`.
- `ActionsWindow`'s modal helper passes `force = false` (`GUIScript.cpp:11122`), keeping the HUD
  button's toggle.
- `Game.js`'s rest path calls `actor.setModal(Modal.None, false)` and `Movable.js`'s step calls
  `this.setModal(Modal.None)` guarded to actors (`Scriptable::As<Actor>`); both now go to the
  actor's own method like every other call site.

**Pins** (`r1482-setmodal.test.js`): a one-argument `SetModal` keeps the state for a selected
actor while `force == false` still toggles it off; `RestParty` clears a `DetectTraps` modal; and a
real walking actor's `doStep` clears the modal only while `ModalStateCheck` is active (the step
still advances). `gui-hud.test.js` pins the GUI half (click stealth twice → Stealth → None). All
four unit pins bite — dropping the default or restoring either dead seam fails them.

Gates: unit 4431, EE 4520, demo 4641, `npm run check` clean, web build ok.

## Round 1483 — StartSong was dead four ways over: music list, two seams, and a dropped option

**How it surfaced.** Round 1482 ended with "who _are_ the call sites that reach an unset seam?".
A scan of engine-core `<seam>.<name>?.(` call names against the objects boot actually builds
(`grb-tmp/seam-missing3.mjs`) flagged `switchPlayList`, `getMusicPlaylist` and
`disableMusicPlaylist`, i.e. exactly the three `core->` calls of `GameScript::StartSong`
(`Actions.cpp:1861–1878`):

```cpp
const ieVariable& poi = core->GetMusicPlaylist(parameters->int0Parameter);
if (IsStar(poi)) return;
bool force = parameters->int1Parameter == 1;
int ret = core->GetMusicMgr()->SwitchPlayList(poi, force);
if (ret) core->DisableMusicPlaylist(parameters->int0Parameter);
```

Probing a booted engine showed all three `undefined`, and `getMusicPlaylist(1) === "*"`. Four
independent causes:

1. **The music list was never read.** `readMusicTable` (`Interface.cpp:1110–1119`) sat inside
   boot's `if (audioBackend)` block. The list is pure table data — upstream reads it in `Init`
   before any playback — so a headless boot left `Interface::musiclist` empty and
   `GetMusicPlaylist` (`Interface.cpp:981–985`) answered `"*"` for every index.
2. `core->GetMusicPlaylist` / `DisableMusicPlaylist` were wired into `mapServices` (for
   `Map::PlayAreaSong`) but never into the script runtime.
3. `SwitchPlayList` _was_ passed in `runtimeOptions` — and **silently dropped**: the
   `ScriptRuntime` constructor copies only the parameters it destructures, so any other option
   vanishes. (That is the general form of r1482's `services.setModal`, one layer down.)
4. The guard compared `poi === "*"`, while `IsStar` is `poi[0] === '*'` (`ie_types.h`); the demo's
   `songlist.2da` row 0 is `"****"`, which the equality check happily used as a playlist name.

**Landed.**

- The music-list read moved out of the `if (audioBackend)` block (the `MusicLoop`/`MUSImporter`
  creation stays inside — playback needs the driver); the `Didn't find music list` warning stays.
- `runtimeOptions` now carries `getMusicPlaylist` / `disableMusicPlaylist`, next to
  `switchPlayList`.
- `ScriptRuntime` keeps every option it is given (`...rest` + `Object.assign`, marked as a port
  addition): the runtime is our stand-in for the whole `core->` surface, so an undeclared option
  must not disappear.
- `ActionLinks`' StartSong guard uses the engine's `isStar` instead of a string comparison.

**Pins** (`r1483-startsong.test.js`): StartSong's call order and force flag, the
`disable`-only-on-hit branch, both starred forms (`"*"` and `"****"`), the runtime keeping an
undeclared option, and a demo-disc boot case asserting `getMusicPlaylist(1) === "CDAY1.MUS"`,
row 0 being starred, and — as a structural guard — that **every** `runtimeOptions` key parsed out
of `boot.js` exists on the booted runtime. Reverting the ctor change, the `isStar` fix or the
hoisted read fails three of the five pins. `ee-real-data` gained the `Bad signature (SONGLIST)`
line that reading the table now produces (upstream-identical, already in `known-issues.md`).

Gates: unit 4435, EE 4524, demo 4646, `npm run check` clean, web build ok.

## Round 1484 — four call sites that reached names their object never carried

**How it surfaced.** The `seam-missing` scan from r1483 left a short engine-core list:
`openTravelWindow`, `setNextScript`, `setDebugMode`, `beastsINI`, `spawnCreature`,
`getDebugFlags`. Each was checked against its upstream line rather than fixed by name:

| call site                                         | upstream                                                               | what the port did                                                                                                                   |
| ------------------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `QuitGame` / `DemoEnd` (`Actions.cpp:4919, 4930`) | `core->SetNextScript("QuitGame")` (`Interface.cpp:4238–4242`)          | `runtime.setNextScript` was only on the **GUIScript** service, so the GUI quit path worked and the script action was a silent no-op |
| `Debug` (`Actions.cpp:3823`)                      | `SetDebugMode(DebugMode(int0))` (`Debug.cpp:18–22`)                    | ported in `core/Debug.js` but never handed to the runtime                                                                           |
| `NIDSpecial2` (`Actions.cpp:2305`)                | `GUIScriptEngine::RunFunction("GUIMA", "OpenTravelWindow", direction)` | `runtime.openTravelWindow` unset → the worldmap travel hack never opened the window                                                 |
| `IniSpawn::SpawnGroup` (`IniSpawn.cpp:810`)       | `SpawnCreature(critter)` — the object's own method                     | called `services.spawnCreature?.()`, which nothing sets → **every** initial/exit/event spawn group was a no-op                      |

The last one is the r1482/r1483 shape again, one level deeper: a _method_ called through a seam.
It is dormant on BG2 (upstream gates `LoadIniSpawn` on `SPAWN_INI`, which BG2 lacks) but it is the
exact path IWD2/PST spawning takes, so it was fixed with the same round.

**Landed.**

- `runtimeOptions` gains `setNextScript` (`Interface::SetNextScript`), `setDebugMode`
  (`Debug::SetDebugMode`, SET default) and `openTravelWindow` (a `runGUIScript("GUIMA",
"OpenTravelWindow", direction)` call, so it goes through the same module resolution as every
  other `RunFunction`).
- `IniSpawn.spawnGroup` calls `this.spawnCreature(critter)`.
- `batch24-inispawn` and `r1470-inispawn-spawngroup` were pinned to the transposed seam; they now
  stub the instance method.

**Pins** (`r1484-orphan-seams.test.js`): QuitGame's three dictionary writes plus the
`setNextScript("QuitGame")` hand-over, the Debug action reaching `setDebugMode`, NIDSpecial2
handing its computed edge direction to the travel seam, `SetDebugMode`'s SET/NAND behaviour on the
module word, `SetNextScript`'s canonical store, `SpawnGroup` going through the instance method (and
_not_ the service, even when one is supplied), and a demo-disc boot case asserting all three seams
exist on the booted runtime and that `rt.setNextScript` really reaches `getNextScript()`.

Gates: unit 4441, EE 4530, demo 4653, `npm run check` clean, web build ok.

## Round 1485 — `Class()` matched nothing, `InWeaponRange` measured nothing

The seam hunt that produced r1483/r1484 was re-run, this time restricted to the DI objects the
script runtime actually holds (`pc.services`, `map.services`, `game.services`, the live
`scriptRuntime`). Of the 47 `<seam>.<name>?.(` calls in `core/GameScript/*`, five names were absent
from every one of them. Three were real behaviour; the pattern is the same error family with a new
twist: **a method read through `.services` although the object itself has it**.

| call site                                     | upstream                                                                      | what the port did                                                                                                                                        |
| --------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `idclass` (`Objects.cpp:1251–1310`)           | `actor->GetActiveClass()`, `actor->Get<X>Level()`                             | `actor.services.getActiveClass?.(actor)` / `actor.services[name]?.(actor) ?? 0` → specific-class compare against **0**, every `*_ALL` group summed zeros |
| `InWeaponRange` (`Triggers.cpp:3625–3652`)    | `actor->GetWeapon(false)` / `GetWeaponRange(false)`, max with the left hand   | same phantom seams → range stuck at 0, so only a target the actor was standing on matched                                                                |
| `IncrementKillStat` (`Actions.cpp:7386–7402`) | `core->GetBeastsINI()->GetKeyAsString(key,"killvar")` (`Interface.h:465–468`) | Interface store + boot's `beast.ini` load existed, but the runtime option `beastsINI` was never set → silent no-op                                       |

**Why `Class()` mattered.** `idclass` is not only the `Class()`/`ClassEx()` trigger: the same
function is the CLASS target of the object-IDS table, so `DoObjectIDSCheck` (`Matching.cpp:34–51`)
rejected every object selector carrying a `CLASS` field. `[CLASS.MAGE]`, `[EVILCUTOFF.CLASS.CLERIC]`
and friends matched nothing on any game. The levels were doubly wrong: `Get<Priest>Level()` style
methods fold disabled dual-classes through `GetClassLevel`, so the port should never have looked
past them. `idClassMask` two functions below already called `actor.getActiveClass()` — the fix makes
`idclass` agree with it.

**Landed.**

- `idclass` calls `actor.getActiveClass()` and `actor[get<Priest>Level]()`; the `*_ALL` sums and the
  `> 0` return are unchanged, so dual-class and iwd2 group semantics stay exactly as ported.
- `InWeaponRange` uses `actor.getWeapon(false|true)` + `getWeaponRange(false|true)` and keeps the
  left-hand `max`, matching `Triggers.cpp:3639–3647`.
- `runtimeOptions` gains `beastsINI: () => getBeastsIni()` — a live getter onto `Interface.h:465`,
  not a boot-time snapshot, so a later `setBeastsIni` (a PST `beast.ini` load) is visible.

**Pins.** `stat-trigger-links.test.js` re-pointed: the three cases that stubbed
`getActiveClass`/`getWeapon`/`getWeaponRange` on the services object now set the actor's own class
stat and weapon info, plus negative cases asserting a services-supplied `getActiveClass`/
`getWeapon` is _ignored_ (both assertions fail on the old code). `r1485-beasts-ini.test.js` drives
`IncrementKillStat` twice through a fake GLOBAL store, and a demo-disc boot case asserts the booted
runtime carries `beastsINI` as a function returning `null` on BG2 (no `beast.ini`) and that it
follows the Interface store live.

Gates: unit 4442, EE 4531, demo 4655, `npm run check` clean, web build ok.

## Round 1486 — the tooltip never made a sound

The r1485 sweep left two items: the only action/trigger table entry that disagreed with the oracle, and
a GUI mechanism still expressed as a service seam nothing supplies.

**Tooltip sound.** `WindowManager::DrawTooltip` (`WindowManager.cpp:555–568`) stops the previous
`tooltip_sound` holder and plays
`core->GetAudioPlayback().PlayDefaultSound(DS_TOOLTIP, SFXChannel::GUI)` whenever the hovered text is
non-empty. The port had translated that into `services.stopTooltipSound?.()` /
`services.playTooltipSound?.()` — two names no boot object ever carried
(`scripts/report-unsupplied-services.mjs` listed both), so hovering was silent and the previous
handle was never stopped. It now runs upstream's mechanism: stop the stored `PlaybackHandle`, clear
it, then `getAudioPlayback().playDefaultSound(DS.DS_TOOLTIP, SFXChannel.GUI)`, keeping the returned
handle in `tooltip.tooltipSound`. A host without audio (movies/sounds skipped per the boot plan) gets
a rule-12 debug log instead of a silent skip. The unsupplied-service count drops 19 → 17.

This is the r1480/r1481 shape again: audio in engine code belongs on `AudioPlayback`, never on an
invented service.

**`storehasitem` flags.** Comparing every `actionnames[]` and `triggernames[]` entry against the
engine's link tables (name + numeric flags, `AF_*`/`TF_*` evaluated from the oracle headers) found
exactly one real difference: `storehasitem` (`GameScript.cpp:1064`) was the only triple in the trigger
table with two elements instead of three, so `createOpcodeTable` stored `undefined` flags. Behaviour
was already harmless (`undefined | flag` coerces), but the shape is part of the port's contract now
that the tables are audited; the audit also confirms 623 action names and 421 trigger names carry
oracle-identical flags.

**Pins** (`r1486-tooltip-sound.test.js`): `DrawTooltip` plays `DS_TOOLTIP` on `SFXChannel.GUI`, stops
and replaces the handle when the text changes, plays nothing and clears the handle for empty text, and
stays a quiet no-op without audio playback; plus the `storehasitem` triple shape.

Gates: unit 4445, EE 4534, demo 4658, `npm run check` clean, web build ok.

## Round 1487 — object matching threw on every protected creature

`DoObjectChecks` (`Matching.cpp:122–140`) ends with the creature-protection veto: for each of the seven
IDS stats it asks whether the target carries `Protection:Creature` with that pair, and the CLASS slot
reads the **sender itself**:

```cpp
ieDword idsStat[] = { IE_EA, IE_GENERAL, IE_RACE, IE_CLASS, IE_SPECIFIC, IE_SEX, IE_ALIGNMENT };
...
ieDword statValue = source->Modified[idsStat[i]];
if (idsStat[i] == IE_CLASS) {
    statValue = source->GetActiveClass();
}
```

The port had translated that into `this.getActiveClass(sender)` — a `Matching` constructor option.
Static reading said nothing supplied it (`matchingOptions` is empty and `ScriptTables` only passes
`getObjectFilterName`); a probe on a booted demo engine confirmed it: `typeof
eng.scriptRuntime.matching.getActiveClass === "undefined"`. So the loop reached the CLASS slot and
threw `TypeError: this.getActiveClass is not a function` whenever a candidate actor carried a
`Protection:Creature` effect, which is exactly the state every script selector walks into around
protected/immune creatures. It went unnoticed because the demo sweep never had such a candidate pass
the invisibility/range/LOS gates.

**Landed.** `#doObjectChecks` calls `sender.getActiveClass()`; the constructor option, its
assignment and the "Supply getActiveClass(actor)" note are gone (rule 13: no stand-in where upstream
has a mechanism). `getXPLevel` stays injected — its default already calls the actor's own method and
tests use it as a hook.

**The old pin had to be flipped.** `matching.test.js`'s "IDS targeting applies invisibility, range,
searchmap LOS and Protection:Creature in order" constructed `new Matching({ ..., getActiveClass: () =>
9 })` and set the sender's `IE_CLASS` to 3 — i.e. it asserted the _seam_, not the law. It now drives
the veto from the sender's own class in both directions (class 3 → the protected actor stays; class 9
→ it is vetoed) and adds a negative case proving a leftover `getActiveClass` option is ignored. Both
assertions fail on the old code (the first by throwing).

Gates: unit 4445, EE 4534, demo 4658, `npm run check` clean, web build ok.

## Round 1488 — the audio source ran on a second clock

`PlaybackHandle::IsPlaying` (`Playback.cpp:26–33`) is the law every speech wait consults. Host backends
here have no per-handle query, so the boot adapter (`boot.js`, the object installed by
`Interface.cpp:1150` `SetAudioDriver`) fabricates a deadline: `finishedAt = now + buffer.length`. It
computed `now` with `Date.now()` and compared with `Date.now()`, while everything else in the engine
runs on `bootEngine`'s injected `getMilliseconds`. That is the "one clock" lesson-learned family: the
source's `isPlaying()` drifted from the frame clock and could not be reproduced headlessly, so speech
waits, the speech limbs of `StopTrigger` and the audio spatial monitor all read a differently-clocked
answer than the loop that drives them.

**Landed.** Both the deadline and the finished check use `getMilliseconds()`. In the browser this is
identical (the default is `Date.now()`); under a host that injects a frame clock it is now the same
clock as the game loop.

**Pin** (`r1488-audio-clock.test.js`, demo-disc gated): boot with a manual clock and a stub audio host,
take the driver the boot installed, enqueue a 400 ms buffer, and assert the source reports playing at
399 ms and finished at 400 ms of the _injected_ clock (it fails when reverted to `Date.now()`), plus a
stopped source reporting finished.

Gates: unit 4445, EE 4534, demo 4659, `npm run check` clean, web build ok.

## Round 1489 — the spell picker's shared scroll variable

`GUIScripts/LUSpellSelection.js` was the only engine file above 200 lines with no test of its own
(a `basename`-in-tests scan over `packages/engine/src` found it alone), so this round read it against
`LUSpellSelection.py` end to end and pinned the BG2/EE path.

**What checks out.** The point budget (`SpellsSelectPointsLeft[i] = learn(level) − learn(level−diff)`,
`:173–180`, plus the chargen `+1` for a specialist), the `HasSpell` known-spell filter (`:186–193`),
`SpellsSelectPress`' rejection rule — engine `canPickSchool` is the exact negation of `:504–512`
together with `HasSpecialistSpell` (`:637–663`: generalist kit, a selected school spell, or no school
spell on the level) — `SpellsPickPress`' `splautop`/`splautos` recommendation fill (`:593–635`), and
`SpellsCancelPress`' `RemoveKnownSpells(pc, wizard, 1, 9, true)` + `SetNextScript("CharGen6")`
(`:567–591`). The unported `ShowKnownSpells`/`MemorizePress`/`SpellsSelectPress` triples are the
BG1/IWD2 chargen memorization phase, outside the BG2 target.

**The deviation.** The picker owns a GUI variable: `RowIndex()` (`:665–681`) computes the visible row
offset from `GemRB.GetVar("SpellTopIndex")`, and upstream resets it when the window opens (`:153`) and
again on every level change inside `SpellsDonePress` (`:278`). The port had translated the whole scroll
offset into a closure local and never wrote the variable, so the shared dictionary kept a stale value
from any earlier window. Both resets now go through `svc.setVar("SpellTopIndex", 0)`, keeping
upstream's state where upstream keeps it (the local offset stays for the drawing path, which is what
`RowIndex` feeds upstream anyway).

**Pins** (`r1489-luspellselection.test.js`, fake window + tables): the level-2-vs-level-1 point budget,
the specialist veto then acceptance, the generalist freedom, `done` learning the selection and closing,
the known-spell filter, and the `SpellTopIndex` reset on open — the last one fails without the fix.

Gates: unit 4451, EE 4540, demo 4665, `npm run check` clean, web build ok.

## Round 1490 — the load screen can delete a save again

`GUILOAD.js` carried the last surviving _host stand-in_ of its kind: the per-row delete button was bound
to `remove.setState(ButtonState.DISABLED)` with the comment "The current host mounts the game data
read-only". That is a rule-13 violation in its purest form — upstream's mechanism
(`DeleteGamePress` → `DeleteGameConfirm` → `GemRB.DeleteSaveGame`) was replaced by a host assumption, so
the entire delete flow, the `GUILOAD:1` prompt window and `ScrollBarUpdated`'s per-row `Button2` state
were unreachable from the engine. Ported 1:1:

- **OnLoad** (`GUILOAD.py:37–41`): each row's `Button2` (`30+row`) gets `SetText(13957)`,
  `SetValue(row)` and `OnPress(DeleteGamePress)` — the identical row-value contract the load button has
  (`:30–34`), which is what `DeleteGameConfirm` indexes `Games` with.
- **ScrollBarUpdated** (`:81–88`): `Button2` is `ENABLED` for a row that holds a slot and `DISABLED`
  otherwise, so an empty row cannot open a prompt (the port's `update()` never touched it before).
- **DeleteGamePress** (`:210–228`): load window `1` of the `GUILOAD` pack, OR in `WF_ALPHA_CHANNEL`,
  prompt text `15305`, confirm button `13957` carrying the row index in `Value`, cancel `13727` made the
  escape key, then `ShowModal(MODAL_SHADOW_GRAY)`.
- **DeleteGameConfirm** (`:184–201`): `GemRB.DeleteSaveGame(Games[TopIndex + Value])` — the new
  `svc.deleteSaveGame`, wired in `boot.js`'s `guiScriptSvc` to
  `SaveGameIterator::DeleteSaveGame` (`GUIScript.cpp:4389–4397` → `SaveGameIterator.cpp:704–714`) —
  then `del Games[Pos]`, `TopIndex − 1` when above zero, `SetVarAssoc("TopIndex", …, 0, max(0, len − 4))`,
  close the prompt and re-focus the load window.
- **DeleteGameCancel** (`:203–208`): close the prompt, re-focus. `SetVarAssoc` is the existing
  `Control.bindDictVariable` port (`GUIScript.cpp:1854–1882`, `Control.cpp:179–200`).

**Deviation kept, deliberately.** The re-bind refreshes the rows only when the slider value really
changes (`Control.cpp:119–141` fires `ValueChange` on a change; `UpdateDictValue` then redraws just the
bound control, `:171–174`), so a window whose whole list fits one page keeps its stale row text after a
delete. That is upstream's own behaviour, not a port shortcut, and the test pins it as such rather than
papering over it — a later refinement round may override it at the seam.

**Pins** (`gui-load.test.js`): the row state law (filled row deletable, empty row's press dies without
opening a prompt), the full prompt construction (texts, `Value`, escape key, alpha flag, modal focus),
cancel deleting nothing and re-focusing, and confirm deleting `Games[TopIndex + Value]`, splicing the
list and stepping `TopIndex` back — the multi-page case (`TopIndex` 2 → 1, clamped to the new
`len − 4`) is pinned separately. The one stale assertion in the older test (row 30 disabled) flipped to
`false`. All three delete pins fail against the previous file.

Gates: unit 4453, EE 4542, demo 4667, `npm run check` clean, web build ok.

## Round 1491 — GetSystemVariable belongs to the engine, not the host

`GemRB.GetSystemVariable` (GUIScript.cpp:9634–9697) had no engine home. The ported GUI scripts ask
for it through an optional service key (`svc.getSystemVariable?.(SV_WIDTH)`, Container.js,
GUICommonWindows.js, PortraitWindow.js, GUIOPTExtra.js, GameCheck.js) and the only thing that ever
answered was the browser host: `apps/game/gui-window.js` re-implemented _four_ of the eight indices from
the canvas size, answered `0` for the rest, and carried a stale `GUIScript.cpp:7481–7494` citation. That
is the rule-13 pattern again — a host stand-in for an engine binding — and it left `SV_BPP`, `SV_TOUCH`,
`SV_SAVEPATH` and `SV_UNHARDCODEDPATH` unanswerable.

The binding now lives where upstream's does, in the GUIScript plugin: `getSystemVariable(index, {
config, getINIConfig, touchInput })` in `plugins/GUIScript/GUIScript.js` reproduces the switch exactly —
`Bpp`/`Width`/`Height`/`GamePath`/`SavePath`/`GemRBUnhardcodedPath` read from `core->config`
(InterfaceConfig), `SV_TOUCH` from the `EventMgr::TouchInputEnabled` static (EventMgr.cpp:49, written by
the Interface setup probe), `SV_INICONF` from `Interface::INIConfig`, and `-1` for any index outside the
list (:9691). The plugin also owns the `SV_*` index table; the GUIScript-side copies
(GameCheck.js:16–17, GUIOPTExtra.js:57–58) stay because they mirror GUIDefines.py's own imports.

`boot.js`'s GUI-script service exposes it over the engine's single config store plus `getINIConfig` and
the static, so `svc.getSystemVariable(SV_WIDTH)` is `core->config.Width` — not a second source of truth
about the screen. The host's stand-in is deleted, and with it the four `SV_*` imports it needed.

**Pins** (`r1491-systemvariable.test.js`): all eight indices plus `-1` for an unknown one and the
empty-config fallbacks (0 / ""), then the boot wiring — the service answers from the very InterfaceConfig
boot created, `SV_INICONF` agrees with `eng.getINIConfig()`, and `SV_TOUCH` follows the EventMgr static.
The wiring pin fails when the service key is removed.

Gates: unit 4455, EE 4544, demo 4669, `npm run check` clean, web build ok.

## Round 1492 — GetGameString, and the authored loading picture

The same audit that found `GetSystemVariable` missing found its sibling: `GemRB.GetGameString`
(GUIScript.cpp:275–297) also had no engine home. `LoadScreen.js:61` asks for `STR_LOADMOS` through
`svc.getGameString?.(…)`, `GUIMACommon` for `STR_AREANAME`, `TextScreen.js` for `STR_TEXTSCREEN` — and
nothing in the engine or the host supplied the key, so every one of them read `""`. The visible effect is
on the classic-BG2 load screen: when a travelling script authored a loading picture
(`LeaveAreaLUA`'s second resref → `Game::LoadMos`, Actions.cpp:3204/3224/3245/3269), the port ignored it
and always showed the rolled `GTRSK00{1–5}` placeholder (LoadScreen.py:55).

Ported the binding into the GUIScript plugin with upstream's own masking: `index & 0xf0` must be 0 (only
the game-string family exists), `index & 15` selects `LoadMos` / `CurrentArea` / `TextScreen`, values are
resrefs (8 chars, lowercase — `PyString_FromResRef`), a missing Game answers `""` (:284) and an index
outside the list answers `None` (:296), which in JS is `null` and reads exactly like Python's falsy `None`
through the scripts' `?? ""`. `boot.js`'s GUI-script service exposes it over the live `Game`, so the
binding reads the very `loadMos`/`currentArea`/`textScreen` fields the travel actions, `Game::SetArea`
and `Game::StartDream` write — no second store.

**Pins**: `r1492-game-string.test.js` covers the three indices, the resref truncation, the no-game `""`,
the `null` for out-of-list and the boot wiring (moving `game.currentArea` moves the answer; the wiring pin
fails without the service key), plus a consumer pin in `gui-loadscreen.test.js` — an authored
`gtrsk004` from `STR_LOADMOS` reaches `getPicture` instead of the random fallback.

Gates: unit 4458, EE 4547, demo 4672, `npm run check` clean, web build ok.

## Round 1493 — the three bindings the chapter screen was calling into the void

Continuing the binding sweep (r1491/r1492), the chapter/end text screen
(`TextScreen.py`) turned out to call three `GemRB.*` functions that **nothing** supplied — not boot's
GUI-script service, not the browser host:

| Call                          | Upstream                                        | What silently did not happen                                                                               |
| ----------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `GameGetReputation()` (`:24`) | `game->Reputation` (`GUIScript.cpp:4797–4802`)  | `FindTextRow`'s reputation branch fell back to a hand-rolled `svc.game.reputation` read — a port invention |
| `HardEndPL()` (`:91`, `:174`) | `core->GetMusicMgr()->HardEnd()` (`:3862–3867`) | the previous playlist kept playing under the chapter text and after close                                  |
| `UpdateVolume(type)` (`:167`) | `MusicLoop`/`AmbientMgr` stores (`:7963–7975`)  | the ambient mute never reached the mixer                                                                   |

All three are optional (`?.()`) calls, so the degradation was silent — exactly the failure class rule 12
exists for. They now live on boot's GUI-script service with upstream's semantics: `gameGetReputation`
returns `game->Reputation` (the party value ×10, `null` without a Game, like `GET_GAME()`), `hardEndPL`
calls the installed music manager's `hardEnd()` and logs a DEBUG line when a headless boot has no music
plugin (rule 12), and `updateVolume` defaults to type 3 and splits bit 1 (music loop) from bit 2
(ambients). `TextScreen.findTextRow`'s invented fallback is deleted, so it reads the binding exactly like
upstream.

**Pins** (`r1493-textscreen-bindings.test.js`): the live reputation read (120 / 30 / 0), `hardEndPL`
reaching a stubbed manager and tolerating its absence, the full `UpdateVolume` type matrix (1 / 2 / 3 /
default / 0) plus missing stores, and `FindTextRow`'s GOOD/BAD branch driven by the boot binding. All four
fail when the three service keys are removed.

Gates: unit 4462, EE 4551, demo 4676, `npm run check` clean, web build ok.

## Round 1494 — GetGUIFlags / GameSetScreenFlags: the AI button that never lit

`GemRB.GetGUIFlags` (GUIScript.cpp:3989–3994, `game->ControlStatus`) and
`GemRB.GameSetScreenFlags` (:3136–3143 → `Game::SetControlStatus`, Game.cpp:1405–1412) were the next
unhomed pair. Nothing supplied either name, so `MenuWindow.aiPress` read `svc.getGUIFlags?.() ?? 0` and the
party-AI button always rendered "off" — toggling it wrote the XOR into a missing binding and the state
never stuck — and `PortraitWindow.minimizePortraits` OR'd `GS_PORTRAITPANE` into nothing, so the portrait
pane's own hide bit was never recorded for MessageWindow's minimise path.

Both are now on boot's GUI-script service over the `Game::ControlStatus` store: `getGUIFlags` returns
`game.controlStatus` (`null` without a Game, like `GET_GAME()`), `setGUIFlags` forwards to the existing
`Game.setControlStatus(bits, op)` port (:1405–1412 — set the bits, signal `EF_CONTROL`, report success).

**Pins** (`r1494-guiflags.test.js`): the flag matrix through OR/XOR/NAND with the `Game` field as the store,
`aiPress(0)` reading it and `aiPress(1)` toggling it (with the `AI` variable mirroring), and
`minimizePortraits` setting `GS_PORTRAITPANE` and a refresh-only press leaving the flags untouched. Both
pins fail when the two service keys are removed.

Gates: unit 4464, EE 4553, demo 4678, `npm run check` clean, web build ok.

## Round 1495 — the "41 missing methods" were a measurement bug

`node scripts/port-methods.mjs` reported **41 missing methods across 23 class-based partial files** and
it read like the concrete pending-work list (the kind of thing "what is left?" should be answered from).
Classifying all 41 by hand says otherwise — every one already has its behaviour in the engine:

| Class                      | Count | What it really is                                                                                                                                                                                                                                                                                      |
| -------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| constructors               | 12    | C++ `Class::Class` vs JS `constructor` — `jsMethods` filters the keyword out, so the check never matched                                                                                                                                                                                               |
| ported in a sibling module | 26    | `Interface::GetStrengthBonus`/`GetLoreBonus`/`ReadItemTable`/`ResolveRandomItem`/`TranslateStat`/`ResolveStatBonus` → `GameData.js`, `ReadGameTimeTable` → `Core.js`, `RegisterOpcodes` → `OpcodeRegistry.js`, `LoadGame` → `SaveGameMgr.js`, `LoadGemRBINI` → `boot.js`, `GetFont` → `FontManager.js` |
| folded ports               | 3 + 3 | `Interface::InitItemTypes` → boot's `ItemTypeTable`; `TTFFont::AliasBlank` → `TTFFont.getGlyph`'s char-32 alias; `TTFFontManager::{Import,GetFont,Close}` → `loadTtfFont` + the injected face (`Interface.cpp:2676–2700`, `TTFFont.cpp:23–27`, `TTFFontManager.cpp:46–151`)                            |
| rename                     | 1     | `QuerySlottip` → `querySlotTip` (upstream lowercases the "t" in "Slottip")                                                                                                                                                                                                                             |
| seam / boot sequence       | 2     | `GetGUIScriptEngine` (DI plugin, `Interface.cpp:1685`), `Main` (`bootEngine()`)                                                                                                                                                                                                                        |

The script now models those layers instead of guessing: constructor detection that accounts for the
keyword filter, a whole-tree relocation lookup, an `ALIASES` table for genuine renames, and a `FOLDED`
table whose every entry must name where the behaviour lives. `--audit` prints each relocated/folded name
with its file, so the classification stays reviewable, and `npm run port:methods` makes the census
discoverable. The report gained one line making the distinction explicit: the LOC estimate is a
`portPercent` judgement, **not** a list of unresolved upstream functions.

**Result:** 1054/1054 upstream method names resolve, 0 missing, 23 relocated and 8 folded documented.
The honest remaining work is behavioural (the 13-item `pending` queue plus the per-file `portPercent`
judgements), not missing functions.

Gates: `npm run check` clean (scripts included); report regenerated.

## Round 1496 — two bindings a sharper probe found: swap PCs and Always Run

The binding sweep needed a sharper question than "which optional key is unsupplied?" — many of those are
legitimate DI seams. The probe now also asks: **does `GUIScript.cpp` bind that name upstream?** (the
`METHOD(...)` table). Of the eleven unsupplied keys the ported GUI scripts still call, exactly two have a
real upstream binding, both in `GUICommonWindows`:

| Binding                        | Upstream                                                                           | Consumer                  | What silently did not happen                                        |
| ------------------------------ | ---------------------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------- |
| `GameSwapPCs(pc1, pc2)`        | `game->SwapPCs` (`GUIScript.cpp:5988–5998`, `Game.cpp:1634–1652`)                  | `GUICommonWindows.py:306` | dragging a portrait onto another portrait never reordered the party |
| `GameControlToggleAlwaysRun()` | `GET_GAMECONTROL()->ToggleAlwaysRun()` (`:3278–3285`, `GameControl.cpp:2887–2891`) | `GUICommonWindows.py:389` | the Always Run key did nothing                                      |

Both engine methods already existed (`Game.swapPCs`, `GameControl.toggleAlwaysRun`) — only the
`GemRB.*`-facing binding was missing, which is exactly the class of gap the sweep is for. Both now live on
boot's GUI-script service with `GET_GAME()`/`GET_GAMECONTROL()` semantics and a rule-12 ERROR line when
the store is absent (upstream would dereference null).

**Pins** (`r1496-guicommon-bindings.test.js`): the party-slot swap through `Game.swapPCs` including the
unknown-id no-op and the swap back; the authored portrait drag (source handler → dest handler) actually
reordering the party and a second drop with no drag source doing nothing; and
`GameControlToggleAlwaysRun` (both directly and through `GUICommonWindows.toggleAlwaysRun`) flipping the
live GameControl's `AlwaysRun`. All three fail when the two service keys are removed.

Remaining unsupplied keys with no upstream binding are internal DI seams or already-covered crossing
paths (`getFont`, `getSingleSelection`, `repaint`, `selectAll`, `setColor`, `cantUseSpellbook`,
`gamePreview`, `getRaceRowName`, `openRestError`) — each is a host/game-object read, not a `GemRB.*`
function, so the sweep is now empty for BG2.

Gates: unit 4467, EE 4556, demo 4681, `npm run check` clean, web build ok.

## Round 1497 — the area reverb profile that never reached the mixer

The engine-internal version of the binding probe asks a sharper question than "is this optional seam
supplied?" — _does anything in production supply it at all?_ That turned up
`Game::LoadMap`'s `this.services.audioDrv?.setReverbProperties(newMap.getReverbProperties())`: **no code
path ever set `services.audioDrv`**. Same failure class as r1485's phantom `idclass` seams, and here it
silenced a whole subsystem: the port already parses the ARE's EFX profile (`core/MapReverb.js` — profiles,
`REVERBS.2DA` names, the `ARENA` special case) and `Map.getReverbProperties()` returns it, but the value
went into a property nobody read, so every area kept the previous reverb (or none).

Upstream (`Game.cpp:899`) reads `core->GetAudioDrv()`, i.e. Interface's canonical AudioDriver store
(`Interface.cpp:1145`, getter `:1316–1319`). The port now does the same through a getter seam —
`services.getAudioDrv()` — wired in boot next to the other `core->` holders (`getMusicMgr`), so the store
stays the single source of truth when a driver is replaced. The OpenAL backend's
`SetReverbProperties` (`OpenALAudio.cpp:653`) is the platform half; a host that does not implement it now
gets one DEBUG line at boot naming the dropped capability (rule 12), instead of silence.

**Pins** (`r1497-area-reverb.test.js`): `LoadMap` handing the new area's profile to the installed driver
(`setAudioDriver` → recorded), the retired phantom seam proven dead (a `services.audioDrv` decoy receives
nothing while the Interface store does), and a headless boot with no driver staying quiet. The first two
fail when the call site is reverted.

Also this round: the seam probe's remaining unsupplied engine keys are triaged — `getSelectedPC` /
`getPC` in `Store.isItemAvailable` are documented fallbacks behind `services.game`, `listSoundFolder` is
the IWD `SOUNDFOLDERS` path, `openRestError` is PST's rest window, and `onEveryoneDead` is the known
`DeathWindowPlot` gap (upstream logs an error there too).

Gates: unit 4470, EE 4559, demo 4684, `npm run check` clean, web build ok.

## Round 1498 — the reverb parser was complete and never ran

r1497 wired `Game::LoadMap` to hand the area's reverb profile to the audio driver. Chasing that chain one
step further back found the real break: `Map::SetAmbients` builds the profile through
`services.createMapReverb?.(AreaType, idOrWEDRef)` (Map.cpp:2747–2761), and **no production code supplied
that seam** either. So `map.reverb` stayed `null`, `Map.getReverbProperties()` answered the GENERIC
default for every area, and [MapReverb.js](file:///Users/ruslan/_GitHub_/grb-js/packages/engine/src/core/MapReverb.js)'s
whole law — the five named presets, `REVERBS.2DA` mapping, the `ARENA` special case, the
OUTSIDE/DUNGEON/DEFAULT fallback chain — was dead code that no test touched.

boot now supplies the seam in `mapServices`: a numeric ARE reverb id goes straight to
`new MapReverb(env, id, {loadTable})`, a WED ref goes through `MapReverb.obtainProfile` (MapReverb.cpp:75–99),
and `reverb`/`reverbs` resolve through GameData exactly as upstream's `LoadTable` calls do. With r1497 the
chain is now complete: ARE header → `MapReverb` → `Map.getReverbProperties()` → `AudioDriver::SetReverbProperties`.

**Pins** (`r1498-map-reverb.test.js`, six cases): reverbID 0 leaves GENERIC disabled with its own preset
decay; the named presets (ROOM/ARENA) enable the profile and take the row's decay; an out-of-range decay
(25) is ignored; the area-type fallback follows the ARE v9.1 `AREA_TYPE` bits (OUTDOOR/FOREST/CITY →
OUTSIDE profile, DUNGEON → DUNGEON, no bit → DEFAULT); a _resolvable_ row short-circuits the fallback even
when its name matches no preset (upstream quirk, kept and named); `obtainProfile` respects the
`EFX_MAX_REVERB_PROFILE_INDEX` bound, returns 0 on a miss and `EFX_PROFILE_REVERB_INVALID` without the
table. The demo-gated case imports AR0601 and asserts `map.reverb` is a real `MapReverb` and that a
numeric 0 disables it — it fails when the seam is removed.

Gates: unit 4475, EE 4564, demo 4690, `npm run check` clean, web build ok.

## Round 1499 — three refusals that never reached the console

A rule-12 sweep of the engine's throw sites, plus the last unsupplied GUI seam, turned up three
places where a failure existed only as a silent branch:

- **`DropDraggedItem`** opened with `gs.clearMessageLabel?.()` — a seam _no_ code supplies, so the
  optional call swallowed the miss and the temporary message-label text stayed on screen through the
  drop. Upstream reads the `MsgSys` 1 `Label` through `core->GetMessageLabel()` and clears it
  (`GUIScript.cpp:9454–9458`), which is exactly `Interface.getMessageLabel()` (the
  `GetControl<Label>` cast, with its wrong-alias log). The drop path now calls it, keeping the
  `if (l)` guard for a game that has no message label yet.
- **`Matching#matchActor`** threw `new Error("Global ID object filter in MatchActor")` when
  `objectFilters[0]` was `-1`. Upstream has an _assertion_ there (`Matching.cpp:427–429`, "globalID
  hack should never get here"): NDEBUG builds compile it out, fall through and hand the object to
  `DoObjectFiltering`, whose filter loop skips negative slots (`Matching.cpp:76`). A port cannot
  abort the engine on bad script data, so the release behaviour is what is mirrored now — the
  assert became an ERROR log line and matching continues.
- **`SetBonusInternal`**'s default arm threw a bare `Error`. Upstream calls
  `error("CombatInfo", "Bad bonus mod type: {}", mod)` (`CombatInfo.cpp:56`), i.e. a FATAL `Log`
  followed by `exit(1)` (`Logging.h:39–43`); the port already models that pair as
  `Logging.error()` (FATAL log + throw), so a bad `STAT_*` modifier id now reaches the dev console
  before it aborts. The round also pinned the surrounding law that had no test at all: the 2ed
  cumulative fold, the 3ed largest-magnitude / opposite-sign-cancel fold, flat and percent mods
  (C++ truncating division), and `ArmorClass`/`ToHitStats` mirroring totals into `Owner.Modified`
  and bases into `Owner.BaseStats`, `ResetAll` keeping the natural/base value.

**Pins**: `r1499-drop-message-label.test.js` (a registered `MsgSys` 1 label loses its text on a drop
that then fails on the missing actor; the no-label case stays a non-error), `matching.test.js` (the
`-1` filter slot now logs and returns `false` instead of throwing) and `r1499-combatinfo-fatal.test.js`
(the FATAL line names the owner and the mod; the fold/mirror law). Each fails when its fix is
reverted.

## Round 1500 — the FATAL-log sweep: three `error()` sites that logged nothing

The engine had 170 `throw new Error(...)` sites. Cross-checking each message against the oracle
turned up four whose text is _verbatim upstream's_, and three of those are upstream `error()` calls —
`Log(FATAL, …)` followed by a `[[noreturn]] exit(1)` (`Logging.h:39–43`) — that the port had turned
into a bare throw. A bare throw still aborts, but it never reaches the dev console, so a bad quickslot
id or a broken non-interruptible action vanished from the log entirely (rule 12):

- `PCStatsStruct::GetSlotAndIndex` — `error("Core", "Unknown Quickslot accessed '{}'.", which)`
  (`PCStatStruct.cpp:164`). The default arm now calls `Logging.error()`.
- `Scriptable::ExecuteScript` — `error("Scriptable", "No current action and no next action.")`
  (`Scriptable.cpp:296`), the `CurrentActionInterruptible == false` guard. Same treatment.
- `Inventory`'s `InvalidSlot` (`Inventory.cpp:45–49`) had the pair but at `ERROR`; upstream's level is
  `FATAL`, so it now just calls `error("Inventory", "Invalid slot: {}!", slot)` instead of hand-rolled
  log+throw.

The fourth hit, `Interface::LoadFonts`' “Cannot find fonts.2da.”, is upstream `ThrowException`
(`Interface.cpp:69–72`: `FlushLogs(); throw CIE(msg);`) — deliberately log-silent, the exception carries
the message. Triaged, left alone, and recorded in the ledger note so it is not re-dug.

**Pins** (`r1500-error-sites.test.js`): each site produces a `FATAL` line naming the owner and the
offending id _before_ the throw — an unknown quickslot 9999, `getSlotItem(9999)`, and a
non-interruptible `executeScript` with no action. All three fail when the fix is reverted.

Also this round, two empirical probes over the demo data (both kept in `grb-tmp/`): **2721 DLGs
imported with 0 throws** (57 distinct `Can't compile` complaints, every one traced to IDS entries the
trimmed demo/EE tables do not ship — e.g. no `Random(`, `CheckState(`, `Sleep(` in `trigger.ids`/
`action.ids`), and **19 500+ indexed resources loaded with 0 throws** across cre/itm/spl/sto/eff/pro/
are/wed/tis/plt/vvc/2da/ids/mos/wmp/bam, the only complaints being the demo's absent BIF files. The
loaders and the text parser are sound on real data; the remaining gaps are behavioural nuance, not
missing paths.

## Round 1501 — gemtrig is a resource, not a line set

Booting both data trees to count handler coverage turned up no missing trigger or action: 2723 demo
scripts resolve 118 distinct trigger and 187 distinct action ids with **0 missing handlers**, and the
4358 retail BG2:EE scripts resolve 169/251 ids with exactly one gap — `0xe0`, which is
`NextTriggerObject(O:Object*)` in `trigger.ids` (16608 & 0x3fff). Chasing it exposed a real deviation in
boot's symbol loading rather than in the dispatch tables.

`NextTriggerObject` has no handler function upstream; it is a _parser_ redirect. `ReadCondition`
(`ParseBCS.cpp:150–170`) drops such a record and attaches its object to the next trigger, keyed by
`NextTriggerObjectID`, and `SetupOverrideTriggers` (`GameScript.cpp:1593–1606`) sets that id from the
**first** table entry named `NextTriggerObject(O:Object*)` — scanning only the _override_ table
(gemtrig.ids). GemRB mounts `unhardcoded/shared` as the last resource source
(`Interface.cpp:328–401`) and the ResourceManager resolves per **resource**
(`ResourceManager.cpp:166`): a game `gemtrig.ids` — even an empty one — shadows the shared copy whole.

Boot was instead merging the vendored `unhardcoded/shared/gemtrig.ids` with the game's table line by
line. For `gemact` that merge is a documented deviation kept on purpose (the demo's table is partial and
scroll/cast-spell effects need `ForceSpellRES` from shared, game entries winning). For `gemtrig` it is
wrong: the shared file declares `0x40e0 NextTriggerObject` _before_ the game's own line, so any game
declaring only `0x4100 …` (IWD2 does) would end up with `NextTriggerObjectID = 224` instead of `256`,
and the parser would redirect the wrong trigger. The rule is now the exported
`loadScriptSymbolTable`: gemact merges, gemtrig never does.

Shipped data is unaffected, and that is the triage worth recording: **BG2:EE ships a 0-byte
`gemtrig.ids`**, so the empty table shadows shared by the ordinary search path, `NextTriggerObjectID`
stays 0, and the 120 NextTriggerObject records in retail scripts land in `Trigger::Evaluate` as an
unhandled trigger — exactly what upstream does (`GameScript.cpp:2067–2093` logs the same warning and
returns 0). Recorded in [`known-issues.md`](../known-issues.md) so it is not re-dug.

**Pins** (`r1501-gemtrig-shadow.test.js`): a missing game table falls back to shared (`0x40e0`), an
empty one shadows it whole, a partial one is used verbatim (no shared `0x40e0` leak), gemact still
merges with the game's entry winning, and end-to-end `initializeIEScript` yields
`nextTriggerObjectID` 256 for a game that declares only `0x4100` and 224 only when there is no game
table at all. Reverting the gemact gate fails two of the five.

## Round 1502 — the partial list is a judge, not a work queue

Three coverage probes over real data came back clean this session, which changes what the remaining
"6,450 LOC across 54 partial files" means:

- **Scripting dispatch:** 2723 demo scripts resolve 118 trigger / 187 action ids with 0 missing
  handlers; 4358 retail BG2:EE scripts resolve 169 / 251 with one gap, `0xe0 NextTriggerObject`, which
  upstream has no handler for either (r1501).
- **Loaders:** 19 500+ indexed resources per tree load without a throw (cre/itm/spl/sto/eff/pro/are/
  wed/tis/plt/vvc/2da/ids/mos/wmp/bam); every complaint is a resource the data really lacks.
- **Effect opcodes:** 299 distinct opcodes appear in BG2:EE's own ITM/SPL/EFF records and all 299 are
  bound.

So the ledger's `portPercent` for a `partial` file is a _line-weight judgement from the round that
opened it_, not a list of unresolved upstream functions. Where the draw half of a module landed later,
the percentage never caught up. This round retires the first two modules by reading them whole against
the oracle:

- **`core/FogRenderer.{cpp,h}` — 75 %/50 % → verified.** Every member matches `FogRenderer.cpp`:
  `DrawFog`'s cell iteration and coalescing (:46–108), the `DrawExploredCell`/`DrawVisibleCell` direction
  masks (:118–184), `DrawVPBorders` — _including_ upstream's own `x < r.w` loop quirk (:343–387) —
  `FillFog` (:389–393), the BAM pair table (:291–332), the vertex/smoothing bit law (:190–278),
  `LoadFogSprites` (:17–35) and `SetFogVerticesByOrigin` (:402–428). Seven existing test files pin it.
- **`core/TileProps.{cpp,h}` — 70 % → verified.** Packed-channel masks and shifts (:20–25),
  `SetTileProp`/`QueryTileProp` with their out-of-bounds defaults (:42–95), the greyscale →
  −7…+7 `QueryElevation` (:102–111), `QueryLighting`'s palette resolve (:113–122), `QuerySearchMap`'s
  bounds-first load (h:106–120) and `PaintSearchMap`'s `Clamp(1, MAX_CIRCLESIZE)` circle walk with the
  `CanStoreActor` gate (:124–175) all match; the two deviations are the logged-refusal replacement for
  the Bpp/pitch asserts and the marked decoded-terrain seam.

One gap did turn up in the reading, and only because a probe cannot see it: `DrawFog`'s **mixed row** —
an unexplored run, then explored+visible and explored+shrouded cells, then a trailing unexplored run.
The existing pins only covered homogeneous rows. Three cases now pin the run-start arithmetic, including
the row-end flush that must start at the whole trailing run (`x - unexploredQueue`) rather than one
cell. Reverting that expression fails the new case.

Coverage moves 95.2 % → 95.5 % (129 203 / 135 360 LOC), partial files 54 → 50. The audit queue for the
next rounds is the 23 `partial` files whose upstream methods all resolve (`core/GameData.cpp` 70 %,
`core/Inventory.cpp` 68 %, `core/Game.cpp` 81 %, `core/Map.cpp` 90 %, …): each needs the same
read-it-whole treatment before its percentage can be trusted.

## Round 1503 — upstream's C++ test suite as an oracle (PathFinder)

Continuous with the truthfulness sweep: the open question was not "which upstream function is missing"
(the method census reports none) but "on what evidence do we claim a re-derivation matches". This round
found a source we had never used: **GemRB's own test suite**, `_blobs_/gemrb-master/gemrb/tests/`.

`tests/core/SearchMapBuilder.h` draws a whole area as ASCII art (`#` wall, `.` floor, `D`/`O` doors,
digits/lowercase actors) with a `SearchMapBuilder`→`TileProps` painter, so its assertions need **no
game data**: each case is a pure `TileProps`→`PathFinder` query we can replay verbatim on the port.
That makes it an independent oracle for the hardest-to-eyeball code in the engine — the Amanatides &
Woo segment walk — where "looks faithful" is worthless because the failure mode is one tile of
rounding.

Ported as pins: `packages/engine/test/upstream-pathfinder-pins.test.js`, 11 drawn-map cases / 31
assertions from `tests/core/Test_PathFinder.cpp` (:658 open corridor, :684 barrier detour, :710 sealed
room, :731 actor size through a one-tile slit, :860 `minDistance` in navmap pixels, :1230 shut door
seals the corridor, :1254/:1266 plain vs opaque door sight, :1435 segment-walk through a wall gap,
:1457 pixel-LOS uses the tile walk, :1486/:1511 shallow-line staircase, :1533 the three-tile corner
region). All 31 hold on the port with no engine change — the sweep's finding, again, is that these
modules are faithful.

The pins are proved to bite, not merely green: replacing `isVisibleLOS`'s `SIDEWALL` test with
`DOOR_OPAQUE` fails 4 of them; dropping `circleSize > 2 ? circleSize : -1` from `findPath`'s
`getBlockedTile` call fails the actor-size case. `minDistance` is documented in the spec as navmap
pixels with the tests' own `Tiles(n) = n * 20` conversion, so the units of every upstream caller now
have a citation.

Two stale things in `docs/engine/mechanics/movement-pathfinding.md` were corrected while there (rule 10):
§1's per-cell flag vocabulary described a pre-`PathMapFlags` GemRB (`WALKABLE`/`UNREACHABLE`,
`mask<<8 | cost`) that no longer exists upstream — it is now `PathMapFlags : uint8_t`
(`TileProps.h:25–42`) in the top byte of the packed prop (`:52–60`), with the two fixup tables at
`PathFinder.h:164–218`; and the newly appended §"upstream test suite as the oracle" records that
§7–§8's `packages/sim` paths are historical, with the live implementation named.

`core/PathFinder.cpp`'s ledger entry is re-pointed from the archived `packages/sim/src/pathfinder.js`
to `packages/engine/src/core/PathFinder.js` and promoted to `verified` with both test files.

Unmined on purpose: `Test_Movement.cpp` / `TestGameMap.h` need the live-game fixture (frame loop,
drawn actors, traversability tokens) and `Test_SaveGame.cpp`/`LiveGameFixture.h` need real data — the
next increment along this line is the cheap ones (`Test_Orient.cpp`, `Test_MurmurHash.cpp`,
`Test_Palette.cpp`, `Test_BucketPriorityQueue.cpp`, `Test_DataStream.cpp`).

## Round 1504 — value semantics: the Palette alias bug the upstream suite caught

The cheap half of GemRB's suite (`Test_MurmurHash`, `Test_Palette`, `Test_Orient`,
`Test_BucketPriorityQueue`) went in as pins, and this time the oracle bit. MurmurHash matches
upstream's literal values, Orientation and the eight bucket-queue invariants hold unchanged —
but `Test_Palette.cpp`'s `SetColorVersion` failed, and it was right to.

`Palette::SetColor` upstream is `colors[index] = c` (`Palette.cpp:58–62`) — a **struct
assignment**. The port stored the caller's `Color` object, so this compiles but is wrong:

```js
pal.setColor(1, c); // c is kept by reference
c.a = 123; // ... and the palette silently changed
```

The entry changed while `version` — a MurmurHash of the packed colours, the cache key every
palette consumer trusts (`Palette.cpp:93–104`) — did not. `setColor`/`copyColors` now copy the
values into the existing slot; the slot identity is preserved, which keeps upstream's
`const_reference` observation semantics (a `getColorAt` handle sees later writes, as it does in
C++).

Fixing the store exposed two call sites that had been _silently relying on the alias_. Both
snapshot a palette entry, overwrite it for the duration of a blit, and restore it:

- `Container::Draw` — `Color tmpc = p->GetColorAt(1)` (`Container.cpp:56–58`): index 1 is the
  ground-icon outline; a live reference means the transparent write destroys the saved value and
  the outline colour is gone.
- `SDLVideo::BlitSpriteClipped` — `Color ck = pal->GetColorAt(0)` (`SDLVideo.cpp:466–481`): the
  colorkey is forced black, then restored **only** `if (ck != ColorBlack)`. With a live reference
  `ck` _is_ the slot, the write makes it black, and the restore is skipped — the sprite's
  transparency colour stays black for every later blit of that palette.

Both now copy the entry, as the C++ does. This is one error family worth naming for
`lessons-learned.md` (rule 17): **a C++ value type ported as a JS reference silently changes the
meaning of every "save a copy, mutate, restore" sequence** — the alias usually works by accident
until the store is made faithful, and then the restore breaks. When porting a struct with
value semantics, audit its store _and_ every snapshot of it in the same round.

Pins: `packages/engine/test/upstream-core-pins.test.js` (10 tests, 31 assertions across the four
modules), plus new cases in `batch65-container.test.js` (probe snapshots the entry, as upstream's
blit sees it) and `sdl20-video.test.js` (the colorkey restore). Bite-proved: reverting
`setColor` to the alias store fails `SetColorVersion`; reverting either snapshot fails its case.
Ledger: a new `verified` entry records the four modules plus both copy-semantics call sites.

## Round 1505 — the same value-vs-reference class in EffectQueue: a cast rewrote the cached spell

Round 1504's lesson said to audit every store of a C++ value type the port keeps by reference, and
to do the snapshots in the same round. The next one on the list was the biggest: `EffectQueue`.

Upstream's `AddEffect(std::unique_ptr<Effect> fx, bool insert)` (`EffectQueue.cpp:407–415`) takes
ownership through a unique_ptr and then copies the pointee into the deque. The unique_ptr is the
contract: a caller physically cannot hand over an `Effect` it still holds, so the queue is the sole
owner — and the queue mutates what it owns, on every ApplyEffect branch (`TimingMode`), in the
absolute/secondary-delay arms (`Duration`), and in the modifier/decrease-key opcodes
(`Parameter1..3`).

The port's `addEffect` stored the caller's object. Harmless for `CreateEffect`-built effects, but
`Spell`/`Item` keep their decoded `effects` array on the _cached_ resource (GameData caches by
resref), so an effect queued from that array rewrote the spell or item for every later cast: the
second cast of the same SPL inherited the first cast's expired timing, decremented points and
rewritten parameters. That is a class of bug that only shows up on the _second_ use of a resource —
exactly what a single-cast test cannot see.

`addEffect` now copies (`Effect#clone`, the port of `Effect.cpp:26–88`) and, because a JS seam can
hand over a duck-typed stand-in, keeps a non-`Effect` by reference with a logged WARNING (rule 12)
rather than throwing mid-cast. Pinned by `r1505-addeffect-copies.test.js` (independence in both
directions plus insert order, a cached effect surviving `removeAllEffects` on two queues, and the
guard), bite-proved by reverting the store to the reference.

The cost was 19 existing pins that asserted on the object they had passed in after the queue
mutated it (`miFx.Parameter1`, `e1.TimingMode`, `q.effects[0] === b`, …). Those did pin the right
law through the wrong handle — the queue's own entry is the thing that changed — so each now reads
`queue.effects[i]`, with a `add()` helper where several entries are driven in sequence. That is the
kind of repair a faithful store always forces; the alias had merely made it unnecessary.

`core/EffectQueue`'s ledger entry is re-pointed from the archived `packages/sim` target to the
engine files and promoted to `verified`. `docs/engine/mechanics/effects.md` gains an "Effect ownership"
section so the next port of a container of C++ values starts from the rule instead of rediscovering
it.

## Round 1506 — INI keys are case-insensitive upstream; the port matched exactly

Continuing the upstream-suite mining with the text formats, where the fixture is small enough
to reproduce inline: `tests/INIImporter/Test_INIImporter.cpp` (8 cases, 32 assertions) is now
pinned in `upstream-ini-pins.test.js`.

Most of the parser was already faithful — the empty-section pop, the "consumed but stores
nothing" empty value, the last-duplicate-wins key, `atoi`/`atof`/`stricmp` conversions all
matched on first replay. One law did not: upstream's `KeyValueGroup::kvMap` is a
`StringMap<std::string>` (`core/DataFileMgr.h:33`), and **`StringMap` is case-insensitive**
(`core/Strings/StringMap.h:47–49`, `CstrHashCI`/`CstrEqCI`). The port used a plain JS `Map`,
which matches exactly, so:

- `getKeyAsString("SectionA", "Stringvalue")` returned the default where upstream returns
  `"abc"` — any config read that spells a key differently from the file silently fell back;
- two keys differing only in case (`FullScreen` / `fullscreen`) became two entries instead of
  one, so the later one did not override.

Fixed with an upper-cased index that remembers the stored spelling: lookups go through
`actualKey()`, writes through `set()`, and iteration still yields the original spelling —
which is required, because `Interface`'s SaveConfig writes `kvMap` keys back to disk and must
not rewrite the file's own casing (`StringMap::Set` keeps the first spelling on update).

Bite-proved: reverting the lookup to exact match fails 5 of the 8 cases. Ledger gains a
`verified` entry for the importer (round 1506) and `mechanics/gamedata-tables.md` a section on the
INI laws so the next reader does not have to rediscover them.

## Round 1507 — IDS symbols are lower-case upstream; name comparisons must be ResRef comparisons

The IDS importer was the last of the small text formats with a documented deviation: we stored
parsed symbols in their file spelling (upper-case on the IE discs) and compared them that way.
`IDSImporter::Open` does the opposite — `StringToLower(parts[1])` at `IDSImporter.cpp:32` before
`pairs.emplace_back`, so **every symbol a table hands back is lower-case**, and `GetStringIndex`
on `ACTION.ids` returns `joinparty(o:object*)`. `AddSymbol` (`:95–98`) is the one exception and
keeps the caller's spelling.

Replayed against the vendored upstream fixture (`test/fixtures/gemrb-oracle/`,
`tests/IDSImporter/Test_IDSImporter.cpp`), all 20 assertions now hold on the true upstream
values: lower-case storage, `GetValue(text)` via `stricmp` (`:41–48`), the backward
case-insensitive _prefix_ `FindString` (`:63–72`), and `AddSymbol`'s verbatim spelling. The
port lowers on parse, indexes `symbolToValue` by upper case (so any caller spelling resolves),
and compares `findString` prefixes on upper case.

The interesting damage was downstream, not in the importer. Six tests read a rendered symbol
(the debug-action name, the no-handler warning, projectile resnames) and had pinned the old
upper-case rendering; those became lower-case expectations — and two of them were real bugs
the change exposed:

- `ProjectileServer::GetProjectileByName` compared `resname === row.resname`. Upstream's
  `resname == projectiles[idx].resname` at `ProjectileServer.cpp:101` compares **ResRefs**
  (`FixedSizeString<8, strnicmp>`, `ie_types.h:104`), and `AddSymbols` fills that field from
  `projectl.ids` (`:220–223`) — so with upstream's lower-case rows, an upper-case caller still
  matches. The `===` only worked because our tables were upper-case. Now `resRefEquals`
  (case-insensitive, 8 chars), pinned in `batch41-projectileserver.test.js`.
- The opening-cutscene test's `event.name.startsWith("JOINPARTY(")` assertion was checking our
  debug seam against a symbol spelling the engine no longer produces; it now compares
  case-insensitively (`joinparty(o:object*)`).

Bite-proved twice: reverting `toLowerCase()` to store the file spelling fails both oracle IDS
tests, and reverting the projectile comparison to `===` fails the new pin. Gates: unit
4525/0/304, EE 4614/0/215, demo 4740/0/89. `mechanics/bcs-interpreter.md` § 24 records the five
importer laws and the "a table-sourced name is a ResRef, compare it as one" rule so the next
reader starts from the law.

## Round 1508 — the stream and PVRZ oracles are replayed: both already faithful

Two of the last unread upstream suites checked out clean, so this round records a verification
result rather than a fix.

`tests/core/Streams/Test_DataStream.cpp` (222 lines, the foundation every importer parses
through) is now replayed in `upstream-stream-pins.test.js` over the vendored stream fixtures
(`file_le.bin`, `file_encrypted.bin`, `write_check_le.bin`, copied from
`tests/resources/streams/`): CheckEncrypted + the Seek START/CURRENT/END laws, the scalar widths
(including `ReadScalar<uint32_t, uint16_t>` — a wider destination still consumes 2 bytes), the
uint16 enum, `ReadRTrimString`, `ReadPoint`/`ReadSize`/`ReadRegion(asPoints)` (the max-coord
rewrite at `DataStream.cpp:96–105`), the four-way `ReadLine` CRLF law (tab → space, a lone `\r`
breaks without eating the next byte, an unterminated last line still yields), and the
`0xFFFF`-marked stream XOR-decrypting to 0…63. All nine replay green on the first run: the read
laws were already faithful. The write half is pinned through `ByteWriter` (our actual save-path
sink) reproducing upstream's `write_check_le.bin` byte for byte, including the LC/UC field
spellings (`WriteStringLC`/`WriteStringUC`, `DataStream.h:163–175`). Bite-proved by deleting
`readLine`'s lone-`\r` seek-back: the CRLF case fails, the rest hold.

`tests/PVRZImporter/Test_PVRZImporter.cpp`'s five hand-computed `GetBlockPixelMask` masks are
now pinned in `pvrz.test.js` (the two "diagram" grids plus the three corner cases). All five
matched on the first run as well — the block-mask clip at `PVRZImporter.cpp:141–205` is exact.

That closes the upstream-suite vein: 2DA, IDS, INI, the core pins (Murmur/Palette/Orient/
BucketPriorityQueue) and now the streams and PVRZ all pass, and the remaining C++ suites
(`Test_Map`, `Test_Movement`, `Test_SaveGame`, `TestGameMap.h`) are about upstream's live-game
test scaffolding and per-edition retail saves rather than portable laws we have not yet ported —
the movement laws they do test (the four-pixel `DoStep` wall rule, `Movable.cpp:520`; the
traversability token cache, `TraversabilityCache.cpp`) are already ported and pinned
(`r1228`, `batch68-traversability.test.js`, `Movable.js`).

Gates: unit 4535/0/304, EE 4624/0/215, demo 4750/0/89.

## Round 1509 — the ledger's dead targets are gone: hygiene warnings now zero

`port-status.md` carried four "missing target/test" hygiene warnings, all of them stale paths from
the archived `@grb/sim` / `apps/web` era: the PRO decode still pointed at
`packages/core/src/formats/pro.js` (folded into the engine plugin), `EffectQueue` at
`packages/engine/src/EffectQueue.js` (its home is `core/`), and the Tile/WED-overlay entry at
`apps/web/main.js` + `apps/web/index.html` (archived; the behavior lives in
`core/Video/AreaView.js`). Sixteen entries were repointed in one pass, dropping archived host
paths from any target list; the generated report now has no hygiene warnings, so the remaining
work it lists is real porting work rather than bookkeeping noise.

## Round 1510 — retail EE tilesets were composing blank: PVRZ decompression is an engine plugin, not a caller service

Found by sweeping the boot log on the retail BG2:EE disc: entering `AR0600` produced nine
`PVRZ page A0600xx of AR0600 failed to decode: pvrz: unsupported file format` warnings, and the
composed floor was **0 non-black pixels of 7.86 M** — the area rendered empty.

The cause was a seam we invented. `parsePvrz` only inflated a compressed page when the caller
handed it a `compression` (or `inflate`) option; without one it threw "unsupported file format".
`composeAreaView`'s `compression` parameter is optional and the resource-cache prefetch path takes
it from `bootEngine`, so any caller that drives the engine directly (a second host, a probe, a
future native driver) silently lost the entire tileset — exactly the "engine must run without the
host telling it how" rule. Upstream has no such parameter: `PVRZImporter::Import` calls
`DecompressStream` (`PVRZImporter.cpp:18–28` → `Plugin.h:46–57`), which inflates the rest of the
stream through `CacheCompressedStream` → `ZLibManager` (`core/Streams/FileCache.cpp:20–43`). The
compressor is a **plugin**, always loaded.

The port now mirrors that: `inflatePayload` prefers a caller-supplied service (as before) and
otherwise goes through the installed zlib codec (`setZLibCodec`, wired at boot from
`game-sources.js:125`) via `ZLibManager.decompress` — the same fallback `parseBamSync` already
used for `BAMCV1`. The `opts.inflate` branch also stopped passing the 4-byte size prefix into the
inflater (it now gets `bytes.subarray(4)`, matching the dword the signature read consumes).

Evidence, all real-data: the sweep's nine warnings are gone, and `AR0600` composes
6,126,577 non-black pixels (23 distinct colours in the first 100 k). Bite-proved twice — removing
the fallback returns the floor to 0 non-black pixels and the nine warnings, and it fails the new
`pvrz.test.js` case. Pins: `pvrz.test.js` (a deflated, size-prefixed page decodes with no options
at all; an explicit service still wins; no codec and no service still refuses) and a
`GRB_TEST_EE=1` case in `ee-real-data.test.js` that composes `AR0600` with `compression` left out
and requires zero PVRZ warnings plus a painted floor. Laws recorded in
`mechanics/bitmap-resources.md`.

Gates: unit 4536/0/305, EE 4626/0/215, demo 4751/0/90.

## Round 1511 — one shipped window pack uses 36-byte panel records; derive the stride from the header

Sweeping all 35 `CHU` packs in the retail BG2:EE install (through the engine's own KEY → BIF
path) turned up two things at once: `WORLD.CHU` decoded into seven nonsense windows, and its
control table sent 18 `Invalid seek position` errors through the stream log. The other 34 packs
were fine.

The cause is a layout variant. IESDP documents a 28-byte panel record and GemRB hardcodes that
stride (`WEOffset + 0x1c * c`, `CHUImporter.cpp:392–412`). `WORLD` instead begins each record with
an 8-byte window name: its header says panels 20 → controls 272 over 7 panels, i.e. 36 bytes per
record. NearInfinity derives exactly that (`ChuResource.initData`: `|controlsOffset −
panelsOffset| / panelCount`, clamped ≥36 → 36 else 28) and skips the name when the size is 36
(`Window.read`).

`parseChu` now derives the stride the same way — the number comes from the file's own header, so
there is no game branch and a 28-byte pack is byte-identical to before — and reads the optional
name (`windowName`, NUL-terminated). `WORLD` now yields `Left`, `Right`, `Top`, `Mage`, `Priest`,
`Fighter`, `Default` with authored regions (`64×480`, `576,0`, …), their `GUILEFT`/`GUIRIGHT`/…
backgrounds, and exactly 54 buttons; the seek errors are gone, and across the whole install the
control count falls from 50,881 garbage records to 4,449 real ones with no unmodelled types.

Pins: `chu-parse.test.js` builds a synthetic 36-byte pack (names read, 28-byte tail intact) and
the same panels at 28 bytes (unchanged), bite-proved by fixing the stride back to 0x1c; the
`GRB_TEST_EE=1` suite pins the authored `WORLD` names/ids/regions and the 54-control table.
Law recorded in `mechanics/gui-draw-chain.md`. Note for PST:EE later: the 36-byte form is exactly the
PST/IWD2 window-pack layout, so this is that target's parser too.

Gates: unit 4537/0/306, EE 4628/0/215, demo 4752/0/91.

## Round 1512 — the other two "caller must pass a service" seams: MOS decompression and PVRZ pages

Continuing the corpus sweep from r1511 (this time over every BAM/MOS/DLG/SPL/ITM/CRE in the
retail install) surfaced the same invented seam in two more places, both with hard failures
rather than the blank-art symptom of r1510:

- `parseMosSync` threw `Compressed MOS (MOSCV1) needs a CompressionService` unless the caller
  threaded a `compression` option — **all 617** MOS files in the install are `MOSCV1` containers.
  Upstream's `MOSImporter::Import` (`MOSImporter.cpp:13–21`) simply calls `DecompressStream`
  (`Plugin.h:46–57` → `CacheCompressedStream` → `ZLibManager`), a plugin that is always loaded.
  The importer now falls back to the installed zlib codec, exactly like `parseBamSync`/`parsePvrz`
  since r1510; a caller's service stays the override and, with no codec at all, it still refuses.
- `PvrzBlockReader.decode` threw `Decoding PVRZ blocks needs a resource source` when a MOS V2 /
  BAM V2 record named a `mos%04d` page and no `scheduler` was passed. Upstream reaches those
  pages through the global gamedata (`MOSImporter.cpp:47–110`, `BAMImporter.cpp:177–231`). The
  resource source is now installed once at boot (`setPvrzPageSource`, wired from
  `createGameSources`, the same shape as `setZLibCodec`), with the per-call option winning.

Measured on the retail corpus: MOS 617/617 open and decode (455 self-contained V1 + 162 V2 via
the installed page source), and the sweep is now clean across the board — CRE 4,735 · BAM 17,188
· ITM 2,867 · MOS 617 · SPL 1,648 · DLG 2,884, zero parse failures and zero stream errors.

Pins: `mos.test.js` (a synthetic `MOSCV1` opens with no options once the codec is installed, an
explicit service still wins, no codec still refuses — bite-proved by disabling the inflate) and a
`GRB_TEST_EE=1` case that opens `BAR-FINL`, `GMPMAPWB`, `GMPNIPXE` (V1) and `CH01AJON` (V2)
through the engine with no options and requires painted pixels (bite-proved by removing the page
install). Laws recorded in `mechanics/bitmap-resources.md`.

Gates: unit 4538/0/307, EE 4630/0/215, demo 4753/0/92.

## Round 1513 — BAM frame-lookup holes are "no frame", not a parse error

Finished the corpus decode sweep by translating every frame of every BAM in the retail install:
17,188 files, 5.86 M frames. The first pass reported 112 failures, all of them
`No frame N in <resref>` on the `WPLA*`/`WPLB*` water/animation BAMs.

The cause is a data law we had not modelled. A BAM V1's frame-lookup table may hold `0xffff` in
slots nothing uses — `AnimationFactory.h:19` calls that value `index_t(-1)`, "this logical frame
has no physical frame". GemRB builds cycles with `frames[FLTable[i]]` and no bounds check
(`AnimationFactory.cpp:36,54`), i.e. it reads past the vector (undefined behavior that happens to
survive because those cycles are never played).

Our two views of the same table disagreed: `AnimationFactory.getFrameWithoutCycle` already
returned an empty slot (`frames[index] ?? null`, an existing documented deviation), while
`Bam.decodeFrame`/`decodeFrameIndices` threw, so any caller walking logical slots refused the
whole file. They now agree: a slot whose FLT entry is exactly `0xffff` decodes to `null`; any
other out-of-range mapping is still a `BinaryFormatError` (corrupt data is not a hole).

Result: the full sweep is 17,188 BAMs / 5,863,928 frames decoded with **0 failures** (was 112).
Pins: `bam.test.js` builds a two-frame BAM whose FLT is `[0xffff, 0, 0xffff, 1]` and asserts the
holes return null, the real slots decode their pixels, the factory's cycle keeps four logical
slots, and a non-hole out-of-range entry still throws (bite-proved by disabling the hole check);
`GRB_TEST_EE=1` pins the shipped `WPLBWSAE` (12 frames, 51 logical slots, leading holes, 8
cycles). Law recorded in `mechanics/bitmap-resources.md`.

Gates: unit 4539/0/308, EE 4632/0/215, demo 4754/0/93.

## Round 1514 — an opcode handler is dead code until the builder _names_ it

Before picking this round's gap I re-measured the whole effect subsystem from the retail disc
rather than from the ledger's residue lists, because several entries there had not been rechecked
in hundreds of rounds. Three measurements, all of them now settled:

1. **Reachability.** Every `SPL`/`ITM`/`CRE` in the BG2:EE install uses 297 distinct opcodes;
   `OpcodeRegistry.init` over the shipped `effects.ids` binds **all 297 to a handler** (0 unbound).
   Only 4 of the 317 `fx*` functions are inert, and all four match upstream's own stubs
   (`fxCrash`, `fxDither`, `fxRevealCreatures`, `fxGenericEffect`).
2. **Flags.** All 375 names the FX builder registers carry exactly upstream's `EFFECT_*` bitmask
   (0 mismatches). My first pass reported 73 "mismatches" — that was my audit guessing the enum
   values; `EffectQueue.h:146–156` gives `DICED=1, NO_LEVEL_CHECK=2, NO_ACTOR=4, REINIT_ON_LOAD=8,
PRESET_TARGET=16, SPECIAL_UNDO=32, TAMING=64`, and against those the port is exact.
3. **Names, both directions.** Diffing `EffectDesc` rows against the builders found the real defect:
   `TurnUndead2` (IWDOpcodes.cpp:206), `AreaEffect` (:241), `ProjectileUseEffectList` (:251) and
   `TurnUndead3` (:279) were **ported as functions but never named in `buildIwdOpcodes`**. Upstream
   resolves opcodes by name from `effects.ids` (`EffectQueue.cpp:65–123`), so an unnamed handler can
   never be bound: four faithful ports were unreachable dead code, and any future IWD2 run would
   have hit `init`'s "unregistered effect" abort the moment a script carried them. They are now
   registered with upstream's slots and flags (`AreaEffect` keeps `EFFECT_NO_ACTOR`). The reverse
   direction is clean too — the port's name set is a strict subset of upstream's for all three
   plugins, so nothing is invented. The only still-missing names are upstream's own _commented-out_
   rows (`Cure:ImprovedInvisible` FXOpcodes.cpp:496, `PreventAISlowDown` IWDOpcodes.cpp:260), which
   are correctly absent, plus PST `Overlay`/`TintScreen` (PSTOpcodes.cpp:745,447), which have no
   handler yet and stay recorded as the PST-only residue.

Pins: `test/r1514-iwdopcodes-registration.test.js` (5 tests) walks the real binding path —
`OpcodeRegistry.init` over an `effects.ids` map, which `error()`s on an unregistered name — so
removing a registration fails it; bite-proved by deleting the four rows (all 5 tests fail, restored).
The last test is a source-level guard that keeps the class closed: every `fx_` function in
`IWDOpcodes.js` must be reachable from its builder or be listed as a non-opcode helper.

Also fixed while here: `mechanics/effects.md` § 5 still mapped the subsystem onto the archived
`packages/sim` files (rule 7 drift); it now points at the live homes and carries the registration
law above.

Gates: unit 4544/0/308, EE 4637/0/215, demo 4759/0/93.

## Round 1514 (addendum) — the pending queue now says what is actually left

The queue carried two opcode entries that had not been re-measured since the r863 census, plus a
VVC entry that described work already finished. Re-measured and rewritten (`port-manifest.json`
`pending`):

- **`opcodes-bg2-residue` → `PST-only effect opcodes`, P2→P3.** Its "IWD/PST residue" framing
  over-counted: the retail corpus binds completely and the FX flag/name sets are exact (see the
  round entry above). What is genuinely left is two PST-only names —
  `Overlay` (`PSTOpcodes.cpp:745`, 0xc9) and `TintScreen` (`:447`, 0xc3) — neither of which BG2:EE
  resolves.
- **`opcodes-iwd2`: name coverage closed, residue is behavioral.** `buildIwdOpcodes` now names
  every `EffectDesc` row in `IWDOpcodes.cpp`; the earlier "~50 missing, 56 missing" figures were
  name-diff artifacts (C++ `snake_case` vs JS `camelCase`, and rows upstream comments out). What is
  left needs a live IWD2 run to exercise, not a registration.
- **`vvc-full` removed from the queue.** `ScriptedAnimation.js` is a 702-line 1:1 port of the
  746-line C++ module — every upstream method is present with its cited range (`PrepareAnimation`
  :43–66, `SetPhase` :314–326, `PlayOnce` :336–347, `GetSequenceDuration` :394–402, `UpdatePhase`
  :434–505, `IncrementPhase` :540–548, `UpdateDrawingState` :550–568, `AlterPalette` :720–731,
  `DetachTwin` :733–744), the orientation flags are applied in `updateDrawingState`
  (`ScriptedAnimation.js:572`), and the blit flags (`NO_SEPIA`/`TINT`/`NO_TIMESTOP`) are honoured.
  The only unhandled flags are the eight upstream itself marks `// TODO: implement`
  (`ScriptedAnimation.h:26–72`), so there is nothing left to port; "full ScriptedAnimation port is
  wave 6" was never true of this tree. Verification of the _drawn_ result is host raster, which is
  not the engine gate.

Queue: 13 → 12 items, and the two opcode entries now state their real scope instead of a stale
census.

## Round 1515 — replaying GemRB's own pathfinder-queue tests, and four audits that came up clean

The mechanical sweeps of rounds 1513–1514 (opcode names/flags, script names, retail corpora) had
reached the point where the next gap could no longer be read off a residue list. This round therefore
tried two new discovery routes and one upstream oracle.

**Oracle: `tests/core/Test_BucketPriorityQueue.cpp`.** GemRB tests its own open-set queue because a
queue defect does not crash — it shows up as a _detour_ in the path found. The suite had never been
replayed against `core/BucketPriorityQueue.js`; all eight cases now are, with upstream's counts
(`r1515-bucket-priority-queue-oracle.test.js`): 300 and 3000 same-cost pushes (a bucket holds four
entries per chunk, so both are multi-chunk chains), an overfull bucket beside a neighbour bucket,
20000 pushes over ~390 buckets in exact cost order, the same at 8000 pushes into four buckets,
a re-pushed cell moving instead of duplicating, 200k decrease-keys over 50 cells without storage
growth, and `Clear()` resetting across five searches. **All pass** — the queue is faithful.

One finding worth keeping: upstream's _own_ dedupe test cannot catch a missing `Detach`. Its pop loop
is gated by `count`, so a leaked entry is never reached — I verified this by deleting the detach and
watching all eight upstream cases still pass. The test now additionally reads the occupied-bucket set
_before_ draining (a moved cell must leave its old bucket empty), which does fail on that mutation.
Two mutations were used as bite proofs: removing the in-bucket minimum scan fails both ordering cases,
removing the detach fails the dedupe case; the file was restored after each.

**Audits that came up clean** (so the next round does not repeat them):

- _Function-level coverage._ Comparing every `Class::method` in `core/*.cpp` against the JS modules
  looks alarming — `Actions.cpp` 515, `Triggers.cpp` 377, `Objects.cpp` 147 — but those are the
  IDS-driven dispatch tables, already proven complete by name in r1514. Restricting to modules where
  the port is a real class, everything named as "missing" turned out to be relocated
  (`ReadDamageTypeTable` lives on `GameData`, `Interface.cpp:937`), renamed to a `#private`
  (`Movable::FindBumpSpot` → `#findBumpSpot`, `TextArea::KeyEvent` → `onKeyPress`,
  `DialogHandler::GetLocalActorByGlobalID` → `#getLocalActor`), or restructured (`Font`'s nested
  `GlyphAtlasPage` became `Font`'s own glyph index). `GUIScriptInterface.cpp` is the clearest case:
  all seven of its functions are ported, and the ledger's "GetScriptGroupFromObject /
  RegisterScriptableControl / ModifiedCtrlIdForWin still pending" note was simply stale —
  `GetScriptGroupFromObject` does not exist upstream at all, and `ScriptingClass()` is the Python
  proxy class id, i.e. the documented no-Python-GUI deviation itself.
- _Unregistered handlers_ (the r1514 bug class) was closed for IWD2; `PSTOpcodes` has no such case
  (its only unreferenced function, `setRGBMod`, is a helper), and after the r1514 registration the
  port's registered name set is a strict subset of upstream's in all three plugins.
- Two ERROR lines seen in corpus probes are **faithful upstream behavior**, now recorded in
  [`known-issues.md`](../known-issues.md) so they are not re-dug: the `Invalid seek position: 14724
(limit: 8000)` on retail `OHHGHST1–3.CRE` (an empty section carries a garbage offset that
  `CREImporter::ReadSpellbook` seeks unconditionally, `CREImporter.cpp:1155`; `MemoryStream.cpp:75–80`
  logs and returns `InvalidPos`, exactly as we do), and `No extension associated to class ID`
  for the EE-only GLSL/MENU/LUA classes (upstream's `TypeExt` map has no entry either,
  `ResourceManager.cpp:19–66`).

Net: one new oracle suite pinned (8 cases, 2 mutations shown to bite), two log lines accepted with
cites, and the stale-ledger claims above retired. No engine behavior changed — the audits did not
find a defect to fix, which is itself the result.

Gates: unit 4552/0/308, EE 4645/0/215, demo 4767/0/93.

## Round 1516 — PST's screen-fade opcode, and why its seams are all that is left

`TintScreen` (`PSTOpcodes.cpp:447–597`, opcode 0xc3, `EFFECT_NO_ACTOR`) was one of the two names
upstream declares that the port had no handler for. It is now ported as `fx_tint_screen` and
registered in `buildPstOpcodes` with upstream's flag; only `Overlay` (0xc9) remains, which is a
150-line table of PST spell-specific cases that needs live PST data to validate against.

What makes this opcode worth a note is that it touches **nothing on an actor**. Despite the name it
never tints creatures: it walks `WindowManager::FadeColor` toward `Parameter1` in constant steps,
holding the target once the fade-in counter runs out, and then drives `GlobalTimer`'s two fade
counters per `Parameter2` mode. So the port reaches it entirely through injected seams —
`getFadeColor`/`setFadeColor`/`addFadeColor` (the window manager's colour, mutated with
`operator+=` semantics so the uchar wrap and the g/b swap quirks stay), `setFadeToColor` /
`setFadeFromColor` (the timer), `playScreenAction` (`Play(ref, ScreenAction, Hits)`),
`defaultTicksPerSec`, and `hasFeature(HAS_EE_EFFECTS)`. A bare ctx logs rather than silently
no-op'ing (rule 12). This is the same shape `fx_flash_screen` already had, which is why the handler
needed no new engine plumbing — `buildPstOpcodes` is not boot-wired (PST is not the target game), so
the seams are supplied per build, exactly as its tests have always done.

Two upstream quirks are kept verbatim and called out in the code:

- without `GFFlags::HAS_EE_EFFECTS` the spell's colour is **discarded** and replaced by
  `ColorBlack` at alpha `0x80` (:454–460) — upstream says the game fades darker than the light grey
  most PST spells pass, and to remove the block when real tinting arrives;
- `ColorBoundInfringed` (:431–445) does not compute luminance but `r*77 + b*154 + g*25` — the blue
  and green terms are swapped, as in the original. The step is only applied while that function
  returns 0.

One deliberate deviation, logged in place: upstream divides the step by `fx->Parameter4` with no
guard; a zero divisor is treated as a zero step here, because JS would otherwise produce
`Infinity`/`NaN` where the original would have divided by zero.

Pins: `test/r1516-pst-tint-screen.test.js` (12 tests) covers registration, the To-before-From
ordering law of mode 1, modes 2/9/10/100/101/200/8, the unknown-mode log, `FirstApply`-only arming,
the EE/non-EE colour divergence, the bounds stop, and mode 5's hold branch. Three mutations were
used to prove the pins bite, and two of them initially did **not**: the To/From order was invisible
because the two seams have separate state (fixed by recording one ordered call log), and the bounds
check was never exercised (fixed by starting the tint at white, where `zip()` is already past
`tmax`). Removing the bound check, swapping the mode-1 order, and dropping the forced-black block
each now fail a test.

Gates: unit 4564/0/308, EE 4657/0/215, demo 4779/0/93.

## Round 1517 — PST's Overlay: opcode name parity is now complete

`Overlay` (`PSTOpcodes.cpp:745–1018`, opcode 0xc9) was the last upstream `EffectDesc` row with no
handler. With it ported, **all three opcode plugins register upstream's full active name set** — the
only omissions are the two rows upstream itself comments out (`Cure:ImprovedInvisible`
`FXOpcodes.cpp:496`, `PreventAISlowDown` `IWDOpcodes.cpp:260`). Reachability is no longer a gap
anywhere in the effect system; what is left there is behavioral depth per handler.

What `Overlay` actually is: PST's catch-all shield/buff opcode, where `Parameter2` selects the spell.
The first apply rewrites the timing (`ConvertTiming`, :735–743: seconds → ticks, plus GameTime for an
absolute mode) and copies a stack of component effects — the six save/AC pieces for Shield and
Protection from Evil, the antimagic shell's dispel/miscast/nine protection levels/magic-damage/status,
Flame Walk's pulse plus a delayed colour change, the strength-spell variant that clears its two
siblings by projectile. It then attaches the spell's own VVC cell, and on every tick rewrites the
per-mode bookkeeping: the stone-skin counter and its `IE_STONESKINS` flag, damage reflection to the
last hitter (with the `hitby` trigger gate and a charge per hit, or unlimited at `0xffffffff`), the
guardian-mantle `IMM_GUARDIAN` bit in `IE_IMMUNITY`, the duplication state, and the antimagic shell's
second `S061GLWB` cell.

Three upstream details that are easy to "fix" wrongly, kept verbatim with notes:

- mode 2's `RemoveAllEffectsWithProjectile` is called with `tmp` **after** `fx->Projectile` has been
  zeroed (:782–785) — the zeroing is for re-entrancy, not an argument change;
- mode 17 sets the pulse effect's `TimingMode` to ABSOLUTE and _then_ calls `ConvertTiming`, whose
  last line overwrites the mode back to INSTANT_LIMITED — so the ABSOLUTE exists only to make
  GameTime get baked into the duration (:920–923 with :735–743);
- the trailing mode switch runs on the first apply too, so a pending hit is already reflected on the
  tick the shield lands.

Two deviations, both marked in code: `IMM_GUARDIAN` is a module constant (`0x80000000`,
`EffectQueue.h:77`) rather than an actor service, and `fx->Parameter3` charge bookkeeping keeps the
port's "we keep these applied, PST did not" model that upstream also documents at the function's tail.

Pins: `test/r1517-pst-overlay.test.js` (13 tests) drives a recording fake actor: registration and
flags, the no-target / no-VVC-cell early returns, mode 1's exact six-copy stack, `ConvertTiming` with
and without ABSOLUTE, mode 0's counter and stat flag, mode 2's projectile de-stacking plus first-tick
reflection, mode 3's `LastDamage`/damage-type reflection and the charge that terminates the effect,
modes 4/6, mode 7's hand-fixed permanent AC effect (`Duration 0xffff`, `Resistance 3`,
`Parameter3 = 8 + CL`), mode 8's full stack, mode 17's clamp either side of the strength limit with
the pulse retime, and the cell being loaded once then merely reactivated. Three mutations prove the
pins bite: dropping the ABSOLUTE GameTime term, never spending a charge, and ignoring the missing
VVC cell each fail at least one test.

Gates: unit 4577/0/308, EE 4670/0/215, demo 4792/0/93.

## Round 1518 — the PST GAM header is a second layout, not a missing tail

The ledger's `pst-var-initial-values` residue was described as "the PST maze is also unported". Digging
it out of `GAMImporter.cpp` showed that the maze was the smaller half: the port read every PST save
with the **BG2 header layout**, so a PST `.gam` was not merely missing its maze — its reputation, its
areas, its kill-variable table and its actor stride were all shifted field-by-field.

Two mechanisms upstream has that the port lacked:

- **`GAMEV1.1` is not a version.** IWD, PST and ToTSC share the signature and upstream disambiguates
  with the feature table (`:53–64`): `HAS_KAPUTZ` → PST, `SOUNDFOLDERS` → IWD, otherwise BG. The port
  mapped the signature to nothing and read BG2 unconditionally. `resolveGamVersion` (`:28–64`) now
  does the dispatch, `parseGam` takes a `hasFeature` option and throws `BinaryFormatError` for a
  signature no branch claims, and `boot.js` passes the same `hf` gate it already used for the EE
  suffix.
- **The PST header is 184 bytes, the BG2 one 180.** After the shared 0x54 bytes (through
  `JournalOffset`) PST stores `MazeOffset`, `Reputation`, `AnotherArea`, `KillVarsOffset`,
  `KillVarsCount`, `FamiliarsOffset` (which points at the _bestiary_, not a familiar table),
  a second area resref and 64 bytes of padding (`:111–130`). The port now branches exactly there, so
  PST's `SavedLoc`/`PPLoc` are zeroed as upstream does, and `LastMasterArea`/`ControlStatus`/
  `Expansion`/`RealTime` are simply absent rather than garbage.

Three further upstream behaviours that came with the same block, all ported:

- `LoadGame`'s "hack for PST" (`:96–99`) — PST keeps the party formation in `Formations[0]` and
  leaves `WhichFormation` zeroed, so the importer swaps them;
- the `PCStats` record stride is version-dependent (`:28–64`): PST `0x168`, IWD `0x180`, IWD2 `0x340`,
  else `0x160`, which `readActors` now takes;
- the **KAPUTZ table** (`:218–231`): the same 84-byte variable record as the globals, read into
  `game.kaputz`, with the "defaults only when the table is empty" rule (`LoadInitialValues("KAPUTZ")`).
  This matters because PST's kill counters are the variables the death path _decrements_
  (`Actor.cpp`, `game.kaputz`), so without the table every kill counter started at zero.

The maze itself (`:249–262`) is 64 packed 26-byte `maze_entry` records plus a 56-byte header, while
the in-memory struct is 28 bytes — five `ieDword`s, an `ieWord`, two alignment bytes and the trailing
`ieDword` (`Game.h:138–146`). That is why the GAM writes `MAZE_DATA_SIZE_HARDCODED` (1720) rather than
`MAZE_DATA_SIZE` (1848). `readMaze` reads field by field; the new `installMazeData` copies into
`Game.allocateMazeData()`'s 1848-byte buffer, which already existed but was dead code. Nothing in the
engine consumed `game.mazedata` before this round.

The **writer** landed in the same round (`GetStoredFileSize` `:568–664`, `PutHeader`'s PST case
`:813–822`, `PutMaze`/`PutMazeEntry`/`PutMazeHeader` `:1120–1161`, `PutKillVars` `:760–773`,
`PutActor`'s PST quick-item variant `:931–940`). Three upstream laws are reproduced verbatim and were
each easy to "fix" wrongly:

- the header is `0xb8`, and the packed maze sits **between the actor tables and the globals** (1720
  bytes = `MAZE_DATA_SIZE_HARDCODED`, not the 1848-byte in-memory block);
- a PST save writes one formation only: `WriteWord(Formations[0]); WriteFilling(10)` (`:778–782`), so
  the five formation words are zeroed and this importer's read-side swap (`:96–99`) puts the preset
  back into `Formations[0]` — the round trip is exact, the bytes are not symmetric;
- PST writes `PPLocOffset = 0` while still appending `PPLocCount` entries (`:654–662`), i.e. upstream
  loses plane locations on PST saves. Reproduced rather than "fixed": a deviation here would make our
  files diverge from the game's. Note the read side never sees them (the PST header read zeroes
  `PPLoc*` inside its 64-byte pad), so the loss is symmetric.

`putGame` now accepts PST — it previously refused everything but BG2/ToB, so `Interface::writeGame`
could not save a PST game at all. `exportGame` gained `currentArea` (PST's double-stored area),
`kaputz` and `maze` (`mazeFromData` unpacks the 28-byte in-memory strides back into 26-byte records;
it is the exact inverse of `installMazeData`). One trap: `ieVarsMap` iterates `{key, value}` entries
rather than `[key, value]` pairs, so `new Map(game.kaputz)` throws — the KAPUTZ scope is read through
`keys()`.

Still open, and named in the ledger: the **bestiary** block (`BESTIARY_SIZE` 260, `Game.h:35,236`;
`GetBeastsINI` gating at `:256–277`/`:1163–1186`) is neither read nor written, and there is no PST
data in `_blobs_` to check byte fidelity against. `game.beasts` exists but stays untouched by the GAM
code, which matches an install without BEASTS.INI.

Not verified against real PST data: there is none in `_blobs_` (the retail install is BG2:EE), so the
law is pinned against a hand-built fixture to the documented layout instead, and the fixture asserts
its own total header size (184) so a mis-sized field cannot hide.

Pins: `test/r1518-gam-pst-maze.test.js` (6 tests) — feature-based resolution for all three `GAMEV1.1`
owners, refusal of an unknown signature, the PST header fields (including the formation swap and the
absent BG2 fields), the 64×26+56 maze block, `installMazeData`'s 28-byte stride and its padding at
+22–23, the KAPUTZ table, and a BG2 round trip proving the old layout still lands on its own fields.
Four mutations prove the pins bite: swapping the PST/else header branch, writing `visited` at the
packed +22 instead of +24, dropping the `MazeOffset` guard, and removing the formation swap each fail
at least one test; so does skipping the KAPUTZ table.

The same digs turned up a third layer, ported in this round: the actor record's **PCStats variant**
(`:335–455`). The 0x2a-byte header is shared, but PST carries five quick-item slots and five headers
where BG/ToB/IWD carry three and three (`MAX_QUICKITEMSLOT = 5`, `PCStatStruct.h:19`). Those extra 8
bytes are exactly PST's stride premium (0x168 vs 0x160) and they push the saved display name from
0xc0 to 0xc8 and the statistics block from 0xe4 to 0xec — so r1518's stride change alone would have
read a PST party member's name eight bytes early, swallowing the tail of its quick slots. `readActors`
now takes an `actorLayout(version)` record and `readPCStats` consumes `itemSlots` instead of a
constant three. IWD keeps the classic header offsets and only grows its statistics block by the
32-byte `SoundFolder` (`:56`), which stays opaque here. The **extended** IWD2/GemRB variant
(`:370–430`: 8 weapon slots, 9 spells, quick spell book types, `QSlots`) is _not_ ported, so that path
now emits a WARNING naming the unported layout instead of silently decoding a name out of the wrong
bytes (rule 12).

A follow-on defect fell out of the same change: `resolveSavedGameArea` re-derived the version from
`SIGNATURE_VERSION.get(gam.version)`, which has no `GAMEV1.1` row, so its PST guard (`:176–180`, PST
keeps taking its area from STARTARE instead of the `NPCAreaViewed` party override) was unreachable —
a PST save would have been forced into a party-travel area. It now uses the importer's resolved
`gamVersion`. Pinned in the same test file, and reverting the line fails that pin.

Pins now cover the write side as well (11 tests in the same file): the 0xb8 header and the exact
offset chain header → actor (0x168) → maze (1720) → globals → kill vars, the packed maze rather than
the 28-byte stride, the KAPUTZ table, the one-formation header, and the total file length including the
400-byte familiar block. Four write-side mutations each fail a test: header `0xb8`→`0xb4`, the classic
formation block, dropping the KAPUTZ loop, and writing the maze at the in-memory stride. A final case
runs the live path — `exportGame` → `serializeGam` → `parseGam` → `installMazeData` — so the save
entry point, not just the serializer, is exercised.

Gates: unit 4588/0/308, EE 4681/0/215, demo 4803/0/93.

## Round 1519 — the ARE info points' INFOPOINT_DIALOGS tail, on the primary target

Chasing the `GFFlags` audit of `AREImporter.cpp` (every `HasFeature` site vs the port) turned up a
missing branch that is _not_ PST-only: `INFOPOINT_DIALOGS` gates four fields in the info-point record
(`:607–612`) — the enter sound, the travel talk position, the dialog strref and the dialog resref —
and GemRB's own `gemrb.ini` sets `HasInfopointDialogs = 1` for **both** classic BG2 and BG2:EE. The
port read the record up to `UsePoint` and then skipped 36 bytes, so those fields were never decoded.

The stride is unaffected (they occupy the first 24 of the 36 reserved bytes, `0xC4` either way), which
is why this was invisible: nothing shifted, the data was simply blank. What consumes it is real
engine behaviour — `InfoPoint::Entered` falls back to `TalkPos` for travel regions because "fuzzie
can't escape pst's ar1405 without this one" (`InfoPoint.cpp:175–178`), and `:689–695` adopts the
dialog and enter sound when the resrefs are ASCII. Before this round every ARE info point reached the
engine with `TalkPos = (-1, -1)` (the `toPoint` default for an absent record field) instead of the
stored value, and with no dialog or enter sound at all.

Ported on both sides: `parseAreEntities` takes `{ hasFeature }`, reads the four fields, and exposes
them as `enterWav` / `talkPos` / `dialogName` / `dialog` — the names `InfoPoint.js` already consumed
(`record.dialog` → `setDialog`, `record.enterWav` → `setEnter`), which is why the fix needed no
Scriptable change. `serializeAre` writes the tail when `hasInfopointDialogs` is set, and `exportArea`
passes `hasFeature(GFFlags.INFOPOINT_DIALOGS)` plus the four fields, so a saved area keeps them.

Real BG2:EE data (`AR0602`, `AR0601`, `AR0700`) decodes with all of them zero/empty — the fields exist
in every record but retail BG2 leaves them blank, so this was a latent gap for BG2 and a live one for
PST. The probe is recorded in the decisions because it is the reason `TalkPos` still reads `(0,0)`
rather than something interesting.

One trap worth recording: plumbing the feature into `createResourceCache` first produced a _silent_
null area — the cache's `memo` helper catches loader errors and caches null, so a `hasFeature` name
that was out of scope in `loadArea` (it lives in `bootEngine`, not in `createResourceCache`) surfaced
only as "area could not be loaded" and then as a null record in a test. The cache now takes an
injectable `hasFeature` defaulting to the canonical Interface store, and `bootEngine` passes a lazy
`(flag) => (hostHasFeature ?? interfaceHasFeature)(flag)` because it fills that store _after_ building
the cache.

Pins: `test/r1519-are-infopoint-dialogs.test.js` (3 tests) — the four fields round-trip through
`serializeAre`/`parseAreEntities` when the feature is on, stay absent when it is off, and sit at byte
+136 of the record with the tail (not the next section) behind them. Three mutations each fail a pin:
never reading the tail, always reading it, and always writing it.

Gates: unit 4591/0/308, EE 4684/0/215, demo 4806/0/93.

## Round 1520 — spells were casting with sound 0 and pointing at a non-existent icon

The same `GFFlags` sweep, one importer over: `SPLImporter.cpp` reads two features at spell load, and
`gemrb.ini` sets both for BG2 and BG2:EE (`CastingSounds = 1`, `EnhancedCastingSounds = 1`,
`SpellBookIconHack = 1`). Neither was ported, so every spell in the game carried the wrong two fields.

- **`CastingSound` (`:43–62`)** was never assigned; the port noted "table, absent" even though
  `GameData.initCastingGraphics()` had since been ported. `GetCGSound(casting graphics)` reads
  `cgtable.2da`'s sound column and then lets the features pick the flavour: both on → `sound | 0x100`,
  `CASTING_SOUNDS` only → `sound`, `CASTING_SOUNDS2` only → `-1` (the enhanced sounds are the core's,
  the glow is silent), neither → `sound` (BG1's `CAS_` naming). An index past the table is `-1`.
  The `0x100` bit is not cosmetic: `Spell::AddCastingGlow` (`Spell.cpp:82–110`) tests it to choose
  between the "bg2 style" `CHA_{g}{t}{nn}` naming with a background-sound letter and the BG1 style,
  so with `CastingSound = 0` every cast fell into the wrong branch _and_ requested sound `00`.
- **`SPELLBOOKICONHACK` (`:109–114`)** — "this hack is needed in ToB at least": the last character of
  the spellbook icon resref becomes `c`. Retail BG2:EE stores the post-hack letter already
  (`SPWI101C`), so the rewrite is a no-op there, but the classic BG2 demo data stores `SPWI101B` —
  the pre-hack letter — so the GUI was loading an icon that does not exist. Both are now reproduced,
  including upstream's lowercase `'c'` and its `!IsEmpty()` guard.

Wiring: `importSpell(parsed, gameData, options)` takes an explicit `hasFeature`, falling back to
`gameData.hasFeature` (GameData already stores the gemrb.ini predicate), and `boot.js`'s
`cache.prefetchSpell` path needs no change because it passes the real GameData.

Verified against retail data as well as synthetically: cgtable row 14 → sound 3, row 15 → 6, so
`SPWI101` now has `CastingSound = 0x103` and `SPWI304` `0x106`, and a 5-tick female cast of `SPWI304`
plays `CHA_fm06` through the ported `addCastingGlow` instead of `CHA_fm00`. That end-to-end assertion
is the point: it pins the importer and its consumer together.

Pins: `test/r1520-spl-casting-sound.test.js` (4 tests — three synthetic covering all four feature
combinations, the out-of-range and no-table cases and the icon guard, plus one `GRB_TEST_EE` case on
retail `SPWI101`/`SPWI304`). Four mutations each fail at least one: dropping the `CastingSound`
assignment, dropping the `0x100` bit, dropping the range guard, dropping the icon rewrite.

Gates: unit 4594/0/309, EE 4688/0/215, demo 4809/0/94.

## Round 1521 — the flag sweep is exhausted for BG2:EE, so take the TIS rule it left behind

Before picking work I finished the audit the last two rounds used: a flag-level matrix of every
`HasFeature(GFFlags::X)` in upstream against `GFFlags.X` in the port. Of 91 flags, exactly five appear
nowhere in the port — `DIALOGUE_SCROLLS`, `IN_PARTY_ALLOWS_DEAD`, `BIOGRAPHY_RES`,
`FORCE_AREA_SCRIPT`, `MELEEHEADER_USESPROJECTILE` — and GemRB's `gemrb.ini` sets all five to `0` for
BG2 _and_ BG2:EE, so those are PST/IWD2 work, not primary-target gaps. Only `AUTOMAP_INI` is thin
(13 upstream sites, 2 in the port) and it too is `0` for BG2. `npm run port:methods --audit` agrees the
inventory is complete: 1029/1029 methods present. The flag seam is therefore done for the target, and
the matrix is the evidence for saying so.

The one place the sweep still had something real is TIS, and it was self-documented as a deviation.
`TISImporter::Open:44–50` handles a headerless tileset (a KEY archive stores tiles as a bare array)
by asking the game: with `HAS_EE_EFFECTS` it sets `hasPVRData = true` and `TilesSectionLen = 0xc`
("hack!"), so the array is 12-byte `{page,x,y}` references; without it the paletted 5120-byte stride
applies. The port had no flag and guessed from the length instead — its own comment admitted "we have
no GF flag here". `parseTis` now takes the feature predicate from its three callers (`boot`'s cache,
`AreaView`, `AreaCensus`) and follows upstream's rule; the length guess survives only for a standalone
decode with no predicate, marked as an inference.

The difference is not academic: 15360 bytes is simultaneously three palette tiles and 1280 PVR
references, so the two rules disagree exactly where a real tileset lands. The pin uses that case.

Pins: `test/r1521-tis-ee-headerless.test.js` (3 tests) — the flag decides both directions on ambiguous
bytes, the guess survives without a predicate, an explicit `pvr` override still wins, and a 4-byte
buffer still refuses with the file name. Two mutations fail: ignoring the flag (1 test) and forcing it
on (2).

Gates: unit 4597/0/309, EE 4691/0/215, demo 4812/0/94.

## Round 1522 — the Console GUI script was ported but never reachable; wiring it exposed the missing GemRB.LoadWindow binding

The audit that found the gap: `RunFunction: Console.OnLoad not available` was sitting in
`known-issues.md` as an "interim host gap", but it was not one — `Interface.cpp:858–860` runs
`Console.OnLoad` as part of QF_ENTERGAME ("Setting up the Console…"), and the `console.chu`
pack ships in GemRB's own `unhardcoded/shared/`, so the debug console is an engine feature for
every install. The port had `GUIScripts/Console.js` with a tested `onLoad`; only the
`GUI_SCRIPT_MODULES` whitelist in `boot.js` lacked the module. Adding it made
`resolveGUIScriptFunction("Console", "OnLoad")` return the real function and `loadScript` accept
it; the known-issues line is removed.

Wiring it immediately exposed the next gap one seam down: the live EE boot (random-hero probe)
died with `svc.loadWindow is not a function` inside `Console.onLoad` (`Console.py:12` calls
`GemRB.LoadWindow(0, "console")`). The host supplies `loadWindow` in its `windowServices`, but
the RunFunction facade (`guiScriptSvc()`) had no canonical binding of its own. Ported
`GemRB.LoadWindow` (`GUIScript.cpp:520–529` — `core->GetWindowManager()->LoadWindow(...)` plus
the `SetFlags(AlphaChannel)` at `:527–529`, already folded into `WindowManager.loadWindow`,
`WindowManager.cpp:87–100`): the host's seam wins when present, else the attached WindowManager
serves it, else a headless boot gets a logged refusal (rule 12) and `null` — upstream
`ABORT_IF_NULL`s there because a WindowManager always exists in the real runtime; the refusal
is recorded as the headless deviation.

That surfaced two harness-side contract bugs, both fixed at the stub (lesson 27, stubs check the
requested name): the EE diagnostic pin in `ee-real-data.test.js` now expects the binding's
`LoadWindow(0, guils): no window manager attached` plus LoadScreen's own "window 0 of pack
guils not found" instead of the old "GemRB.LoadWindow is not available"; and the four
stub GUI factories (`boot-scripts`, `boot-dialog`, `gui-dialog`, `r1343-dialog-ee`) answered
`loadWindowPack: () => true`, so `StartLoadScreen`'s `loadWindow(0, "guils")` returned their
dialog window and crashed at `middle.setPicture` (LoadScreen.js:67 — upstream would throw the
same way on a control-less window). The stubs now answer only their own pack
(`GUIW13`/`GUIW`), so a `guils` load refuses at `WindowManager.loadWindow` exactly like a real
CHUImporter without that pack. The scenario BENIGN filters gained the `no window manager
attached` line, same class as the existing LoadScreen/LoadProgress entries.

Pins: `test/r1522-console-gui-wired.test.js` (3 tests) — the registry resolves `Console.OnLoad`
/ `ToggleConsole` and still refuses unknown scripts; a real-data boot accepts `loadScript`
("Console" true, typo false); and the `loadWindow` seam law — binding present on the facade,
managerless boot logs + returns null, host seam wins with the exact `(id, pack, pos)` tuple.

Gates: unit 4599/0/310, EE 4694/0/215, demo 4814/0/95.

## Round 1523 — GemRB.ExecuteString resolved no sender: a party wipe crashed in GUIWORLD.DeathWindow

Found by an EE gameplay probe (grb-tmp/ee-probe.mjs): with an empty party,
`Game::UpdateScripts` runs `GUIWORLD.DeathWindow` (`Game.cpp:1661`), whose
`GemRB.ExecuteString("SetCursorState(0)")` (`GUIWORLD.py:109`) calls the binding with **no
slot** — and the port's `executeString(text, pc)` passed that `undefined` straight into
`GameScript::ExecuteString`, which died at `sender.addActionInFront(action)`
(`GameScript.cpp:1994–2018`) with a TypeError instead of a logged refusal. Upstream's binding
(`GUIScript.cpp:7878–7899`) always resolves a sender: `Slot > 1000` →
`game->GetActorByGlobalID`, `Slot > 0` → `game->FindPC` (with a RuntimeError "Actor not
found!" when missing), `Slot == 0` → `gc->GetHoverObject()`, else the current **map**.

The boot binding now mirrors that law exactly (object second arguments from port-internal
callers still pass through as the sender): slot 0 headlessly falls back to the current map,
so the DeathWindow's `SetCursorState(0)` lands in the map's action queue. The missing-slot
case logs `ExecuteString: Actor not found! (slot N)` — upstream's RuntimeError as a rule-12
log, since there is no Python runtime to raise into.

Pins: `test/r1523-executestring-sender.test.js` (2 tests, EE-booted) — slotless call queues on
the map, slot 1 queues on the PC via FindPC, globalID > 1000 via GetActorByGlobalID, unknown
slot logs the refusal without throwing, an actor argument passes through; and the party-wipe
regression: `leaveParty` → `updateScripts` → DeathWindow → slotless ExecuteString completes
without throwing. Both tests fail with the fix reverted (verified by stashing boot.js).

Gates: unit 4599/0/312, EE 4696/0/215, demo 4814/0/97.

## Round 1524 — verify the door/lock/activate action cluster (reviewed → verified)

Continuing the verify loop (pending `verify-unchecked-live`): the seven handlers
Lock/Unlock (`Actions.cpp:2351–2385`), OpenDoor/CloseDoor (`:2572–2609`),
Activate/Deactivate (`:2764–2815`) and MakeUnselectable (`:3802–3812`) were marked
"reviewed against upstream (body matches)" but had no headless pin. A line-level re-read
against upstream confirmed the bodies, so this round pins the laws instead of changing
them — including the quirks: OpenDoor on a non-door target returns **without**
`ReleaseCurrentAction` (`:2576–2578`), and on a locked door `TryUnlock` fails and it
likewise returns without releasing (`:2580–2582`); Deactivate only sets `CONT_DISABLED`
when `SPECIFIC_DMG_BONUS` is off (`:2801–2803`, the IWD ar9705 chest caveat); MakeUnselectable
always calls `SetCircleSize` and deselects via `SelectActor(actor, false, SELECT_QUIET)`
when int0 is set. Live soaks this round were clean (spells 1085/1085 cast, 172 stores
bought/sold 1477/1473, 4735 creatures) — the only ERRORs are accepted upstream-identical
lines (`WeaponEffectiveVs has not been implemented yet!` is upstream's own stub,
`Triggers.cpp:4747`).

Pins: `test/r1524-action-door-cluster.test.js` (6 tests) driving the real handlers with
real Door/Container/Actor objects and a mock runtime. A mutation dropping OpenDoor's
`releaseCurrentAction` fails the pin (verified 5/1 → 6/0 after restore).

Gates: unit 4605/0/312, EE 4702/0/215, demo 4820/0/97.

## Round 1525 — verify the cutscene/UI action cluster (fade, shake, jump, shout, GUI)

Next slice of the verify loop: nine more "reviewed" handlers in ActionLinks.js now have
headless pins. Line-level re-read against upstream confirmed the bodies; the pins lock the
laws and quirks: FadeToColor/FadeFromColor/FadeToAndFromColor drive
`timer.setFadeTo/FromColor(pointParameter.x)` and release the action, while ScreenShake
never releases and packs `int1/int2` into the shake Point for the IWD2 profile
(`Actions.cpp:2004–2012`); JumpToPoint moves the sender and calls `MoveFamiliars` only when
the sender is the protagonist (`GetPC(0, false)`, `:581–596`), JumpToPointInstant moves the
resolved target (`:598–606`); Shout/GlobalShout skip `STATE_DEAD` actors (the paladin-ogre
guard, `:5144–5147`) but **Help does not** — upstream's `Help` (:5164–5172) has no dead check
and the port keeps that quirk; UnhideGUI clears `CS_HIDEGUI` with `BitOp::NAND` (:2014–2018).

Pins: `test/r1525-action-fade-shout-cluster.test.js` (5 tests, real Actor objects + mock
runtime/timer). Mutation dropping Shout's dead guard fails the pin (4/1 → 5/0 restored).

Gates: unit 4610/0/312, EE 4707/0/215, demo 4825/0/97.

## Round 1526 — verify the movement/view action cluster

Next verify-loop slice: MoveToObject / MoveToObjectNoInterrupt / MoveToObjectUntilSee /
MoveToObjectFollow (`Actions.cpp:1484–1523` via `MoveToObjectCore`, GSUtils.cpp),
MoveViewPoint / MoveViewObject (`:1152–1168`) and MoveToOffset (`:1580–1595`) are now
unit-pinned. The pinned laws: the release paths (non-actor sender, null target, target in
another area, already within `maxOperatingDistance`); `walkTo` destination = target `Pos` +
the point offset; the anti-lockup no-re-walk when already heading there; `IF_NOINT` on the
walk plus `interrupt()` on the in-range exit; UntilSee sets `objects.LastSeen` and clears
the path before any distance check; Follow does `SetLeader(tar, 5)` then `MoveNearerTo`;
the viewport moves use `int0 << 1` with `CenterOnActor` cleared via `BitOp::NAND` first
(movie02a.bcs comment); MoveToOffset walks to `Pos + offset` and releases via
`ClearPath` when it cannot move.

Pins: `test/r1526-action-movement-cluster.test.js` (5 tests, stub actors with spied
walkTo/release). Mutation dropping the point offset from `MoveToObjectCore`'s dest fails
the pin (4/1 → 5/0 restored).

Gates: unit 4615/0/312, EE 4712/0/215, demo 4830/0/97.

## Round 1527 — verify the combat/equip action cluster

Next verify-loop slice: AttackOneRound / AttackReevaluate (`Actions.cpp:5197–5227`,
`:5340–5388`), ApplyDamage (`:4943–4958`), Kill (`:4023–4033`), SwingOnce (`:3359–3367`),
Hide (`:6033–6043`), EquipMostDamagingMelee / EquipRanged (`:6718–6734`) are now unit-pinned.
Pinned laws: the guard/release paths (non-actor sender, null or wrong-type target — doors
and containers count, `IF_STOPATTACK`); `CurrentActionState` init from `core->Time.round_size`
then decrement per tick with release at ≤1; AttackReevaluate's stored-target revalidation
(clearing `CurrentActionTarget`), int0 init, `IF_USEEXIT` early return, and the
`AC_NO_SOUND` war-cry suppression keyed on `LastTargetPersistent`; ApplyDamage's
`int1Parameter >> 16` is a **signed** shift (GameScript.h:191 declares plain `int`, so JS
`>>` matches C++ exactly — pinned with int1 = -1 → -1; the `>>>` mutation fails the pin)
plus the damager fallback to the damagee; Kill's Death effect as
`FX_DURATION_INSTANT_PERMANENT` with `AddEffect(fx, false)`; Hide's stealth modal only on a
successful `TryToHide`; the equip actions calling `EquipBestWeapon(EQUIP_MELEE / RANGED)`.

Pins: `test/r1527-action-combat-cluster.test.js` (6 tests, stub actors through the real
handlers). Mutation `>> 16` → `>>> 16` fails the signed-shift pin (5/1 → 6/0 restored).

Gates: unit 4621/0/312, EE 4718/0/215, demo 4836/0/97.

## Round 1528 — verify the item-transfer action cluster

Next verify-loop slice: TakePartyItem / TakePartyItemAll (`Actions.cpp:4151–4198`),
TakeItemReplace (`:4334–4355`), CreateItem (`:4209–4259`), DestroyItem (`:3921–3927`),
DropInventory (`:4543–4551`) and TransformItem (`:7286–7293`) are now unit-pinned. The
pinned laws include the easy-to-get-wrong details: the party scan runs in **reverse**
(`while (i--)` — `GetPC(PartySize-1)` first) and TakePartyItem stops at the first non-NoItem
result while TakePartyItemAll drains every copy per PC; TakeItemReplace reuses the removed
item's slot and drops at the **sender's** feet when `AddSlotItem` fails; CreateItem falls
back to Player1 when a Player1–6 object (ids 21–26) fails to match (nodecode.ids #2233),
gives containers `AddItem` and actors `AddSlotItem(SLOT_ONLYINVENTORY)`, dropping at the
actor's own Pos with the InventoryFull verbal+message on failure and GotItem on success;
DestroyItem passes `(resref, 0, 1)` — one, even indestructible; DropInventory is
`DropItem("", 0)`.

Pins: `test/r1528-action-item-transfer-cluster.test.js` (5 tests, stub PCs/container through
the real handlers and the real `MoveItemCore`/`CreateItemCore`). Mutation removing
TakePartyItem's early stop fails the reverse-order pin (4/1 → 5/0 restored).

Gates: unit 4626/0/312, EE 4723/0/215, demo 4841/0/97.

## Round 1529 — verify the XP/social cluster; fix AddXPObject's dropped FT_MISC gate

The XP/social handlers were "reviewed" but unpinned, and the line-level re-read found one
real gap: **AddXPObject dropped upstream's `HasFeedback(FT_MISC)` gate** on the XP message
(`Actions.cpp:2953`) — with misc feedback off, upstream shows no message, the port did.
Restored (`runtime.hasFeedback?.(FT_MISC) ?? true`, matching addXPCore's existing gate at
GSUtils.cpp:2527); the only other upstream `HasFeedback` call sites in Actions.cpp
(4088/4103 FT_STATES, 4674, 4778) were already ported. The rest of the cluster is now
unit-pinned: AddXPObject's EXPERIENCEAMOUNT token, GotQuestXP-vs-GotXP branches,
`AddExperience(xp, int1)` and the `DS_GOTXP` sound; AddExperienceParty's
`ShareXP(int0, SX_DIVIDE)`; Enemy/Ally's charm removal + EA set with Ally's familiar guard;
ChangeAIScript's `MAX_SCRIPTS` guard and `SetScript(resref, slot, false)`; LeaveParty's
delegation; PlayDead's arm-once/decrement/GET_UP+release law (check before decrement).

Pins: `test/r1529-action-xp-social-cluster.test.js` (6 tests). Mutation dropping the FT_MISC
gate fails the pin (5/1 → 6/0 restored).

Gates: unit 4632/0/312, EE 4729/0/215, demo 4847/0/97.

## Round 1530 — verify the ambient/cutscene/time action cluster

Next verify-loop slice, all bodies confirmed against upstream and now unit-pinned:
TriggerActivation (`Actions.cpp:535–559`) — sender-as-trigger when no object, the
No-Trigger warning + action dump, `TRAP_DEACTIVATED` set/clear, and the reset-trap re-arm
(`Trapped = 1` + `trigger_reset` TriggerEntry with the gid in param1); SetCursorState
(`:827–839`) — `CS_HIDEGUI` OR/NAND plus cursor feedback `MOUSE_NONE` / `config.MouseFeedback`;
SoundActivate (`:2056–2064`) — ambient activate/deactivate by object name; DayNight
(`:5505–5513`) — `delta = int0*hour_size - gameTime%day_size` with the `< 0` wrap by a full
day; SetPlayerSound (`:944–957`) — index ≥ 100 refused with a warning, else
`StrRefs[int1] = int0`; StartCutScene (`:851–855`) — fresh script evaluated with int0.

Pins: `test/r1530-action-ambient-cutscene-cluster.test.js` (6 tests; SetCursorState exercised
through the real `setWindowManager`/`setConfig` stores). Mutation dropping DayNight's
negative wrap fails the pin (5/1 → 6/0 restored).

Gates: unit 4638/0/312, EE 4735/0/215, demo 4853/0/97.

## Round 1531 — verify the spell-cast action cluster

Next verify-loop slice, pinned through the observable seam rather than by reading flags:
Spell/SpellPoint (`Actions.cpp:2687–2696`) and the whole ForceSpell/ReallyForceSpell family
(`:2719–2764`) funnel into `spellCore`/`spellPointCore`, whose `castSpell(tar, deplete,
instant, nointerrupt, level)` arguments map one-to-one from the `SC_*` bits — the test spies
those arguments, so the flag sets are pinned behaviorally: Spell =
`NO_DEAD|RANGE_CHECK|DEPLETE|AURA_CHECK` (and `GA.NO_DEAD` reaches target resolution only on
a finite spell range, `GSUtils.cpp:2259–2261`); ForceSpell = `NOINTERRUPT|SETLEVEL` with
level = int0 when a resref is given; ReallyForceSpell adds `INSTANT` (propagated to
`castSpellEnd`); the `Res` variants carry byte-identical handler bodies; only
ReallyForceSpellDead drops `AF_ALIVE` on the link entry (`:2760–2764`); `AURA_CHECK` aborts a
polluted-aura cast when int2 is set (`:2367`). Mutation dropping `SC.DEPLETE` from Spell
fails the pin (4/1 → 5/0 restored).

Pins: `test/r1531-action-spell-cluster.test.js` (5 tests, stub caster through the real
spellCore).

Gates: unit 4643/0/312, EE 4740/0/215, demo 4858/0/97.

## Round 1532 — verify the spellbook action cluster

RemoveSpell (`Actions.cpp:5455–5481`): the type law is 2 = remove from book AND
memorization (`spellbook.RemoveSpell`), 1 = memorization only, 0 = deplete only, via
`UnmemorizeSpell(res, !type, 2)`; when `resref0Parameter` is empty the spell NUMBER is in
int0 (`type*1000+id` against suffices SPIT/SPPR/SPWI/SPIN/SPCL, `GSUtils.cpp:151–166`) and
the type comes from int1 (`:5469–5473`) — so 2101+2 resolves SPWI101 and removes it fully.
Polymorph (`:6143–6150`) sets `IE_ANIMATION_ID` base to int0 on actors only. ApplySpell
(`:6485–6505`) branches on the resolved target: actor → `ApplySpell(spell, tar, sender,
int1)`, other scriptable → `ApplySpellPoint(spell, area, tar.Pos, sender, int1)` — the point
branch uses `Pos` because `GetPositionFromScriptable(tar, d, false)` returns Pos when
dest=false (`GSUtils.cpp:2080–2084`); unknown spell or null target is a no-op (null target
logs). Mutation flipping the `type === 2` branch fails the pin (2/1 → 3/0 restored).

Pins: `test/r1532-action-spellbook-cluster.test.js` (3 tests).

Gates: unit 4646/0/312, EE 4743/0/215, demo 4861/0/97.

## Round 1533 — verify UseItem; restore dropped Autopause (real fix)

UseItem (`Actions.cpp:6820–6921`) audited line-by-line and pinned behaviorally. The 4
signatures decode as upstream: resref present → `FindItem(res, IE_INV_ITEM_UNDROPPABLE)`
with a skip-loop until `Slot == int0` when int0 is set (UseItemAbility depletes the right
item), `header = int0`, `flags = int1`; no resref → `Slot = int0`, `header = int1`,
`flags = int2` (:6842–6864). The invisible-target branch (:6875–6881) releases, adds
`targetunreachable`, shows NoSeeNoCast in red — and calls
`core->Autopause(AUTOPAUSE::NOTARGET, Sender)` at `:6878` with NO InParty gate (unlike
`GSUtils.cpp:2227`, which gates). **The port had dropped that autopause call — restored**
in ActionLinks.js. TARGET_DEAD header law (:6891–6903) and the non-dead
removed/inactive gate (:6905–6910), the `PersonalDistance > GetItemDistance` →
MoveNearerTo gate (:6907–6911), and the aura-pollution early return WITHOUT release
unless `flags & UI_NOAURA` (:6916–6918) all pinned. Mutation deleting the autopause
line fails the pin (3/1 → 4/0 restored).

Pins: `test/r1533-action-useitem-cluster.test.js` (4 tests).

Gates: unit 4650/0/312, EE 4747/0/215, demo 4865/0/97.

## Round 1534 — verify SelectWeaponAbility; restore ieWord cast (real fix)

SelectWeaponAbility (`Actions.cpp:6786–6818`) pinned behaviorally. Weapon slots
(`SLOT_WEAPON` via `QuerySlotType`) map through `Inventory::GetWeaponQuickSlot` into
`[0, MAX_QUICKWEAPONSLOT=8)`; if the quick slot AND header already match
`GetEquipped()`/`GetEquippedHeader()` it returns without disrupting (:6800–6801),
otherwise `SetEquippedQuickSlot(slot, int1)` + `SetEventFlag(EF_ACTION)` (:6803–6804).
Quick-item slots (`SLOT_ITEM`) map `slot -= Inventory::GetQuickSlot()` into
`[0, MAX_QUICKITEMSLOT=5)` and store the header in `PCStats.QuickItemHeaders[slot]`.
**Real fix:** upstream stores `(ieWord) parameters->int1Parameter` (`:6814`) — the port
assigned the raw dword; restored the word cast (`& 0xffff`). Dropping the cast fails
the pin (1/1 → 2/0 restored).

Pins: `test/r1534-action-selectweaponability.test.js` (2 tests).

Gates: unit 4652/0/312, EE 4749/0/215, demo 4867/0/97.

## Round 1535 — verify EscapeAreaObject

EscapeAreaObject (`Actions.cpp:6302–6326`) pinned behaviorally: non-actor sender, missing
current area, and null target each `ReleaseCurrentAction` (:6303–6317). With
`resref0Parameter` set it calls `EscapeAreaCore(Sender, tar.Pos, resref, Point(int0,int1),
EscapeArea::None, int2)`; without, `EscapeAreaCore(Sender, tar.Pos, "", tar.Pos,
EscapeArea::Destroy, int0)` (:6319–6324) — observed through escapeAreaCore's
`Executing MoveBetweenAreas("AR1200",[10.20],0)` / `Executing DestroySelf()` log,
`setWait(wait)` + "But wait a bit...", release, and `addActionInFront(generateAction(...))`
(GSUtils.cpp:1030–1041). Mutation flipping the Destroy flag fails the pin (2/1 → 3/0).

Pins: `test/r1535-action-escapeareaobject.test.js` (3 tests).

Gates: unit 4655/0/312, EE 4752/0/215, demo 4870/0/97.

## Round 1536 — verify the small misc action cluster

Four small handlers pinned behaviorally. DestroySelf (`Actions.cpp:1991–2002`):
`actor->DestroySelf()`, plus — only with `PST_STATE_FLAGS` AND the actor being the cutscene
runner — `SetCutSceneMode(false)` (:2000–2001, the pst #532 fix). StartMovie
(`:3670–3674`): `core->PlayMovie(resref0)` then `ReleaseCurrentAction`. TextScreen
(`:3698–3709`): `SetPause(PauseState::On, PF_QUIET)`, `game->TextScreen = resref` ONLY when
the resref is non-empty (the IncrementChapter cancel-out guard, :3702), then
`SetEventFlag(EF_TEXTSCREEN)`. CutSceneID (`:857–861`): debug log "CutSceneID was called
by `<script>`!" — "shouldn't get called". Mutation dropping TextScreen's empty-resref
guard fails the pin (3/1 → 4/0 restored).

Pins: `test/r1536-action-misc-small-cluster.test.js` (4 tests).

Gates: unit 4659/0/312, EE 4756/0/215, demo 4874/0/97.

## Round 1537 — verify ClearActions/ClearAllActions

ClearActions (`Actions.cpp:3641–3659`): no `objects[1]` → target is the sender; present →
`GetScriptableFromObject`, null → WARNING "Couldn't find target for ClearActions!" +
`objects[1]->dump()` and return before any Stop (:3645–3649); then `tar->Stop(3)` (clears
the queue, keeps a non-interruptible current action) and `SetModal(Modal::None)` only for
ST_ACTOR targets (:3654–3658). ClearAllActions (`:3618–3639`): every actor on the sender's
map except the sender itself and targets failing `ValidTarget(GA_NO_DEAD)` gets
Stop(3)+SetModal(None); then, if the sender is not ST_GLOBAL and the area is a master area,
`core->GetGame()->Stop()` (:3634–3637 — the baldur.bcs clear; area scripts untouched).
Mutation dropping the game->Stop() tail fails the pin (1/1 → 2/0 restored).

Pins: `test/r1537-action-clear-actions-cluster.test.js` (2 tests).

Gates: unit 4661/0/312, EE 4758/0/215, demo 4876/0/97.

## Round 1538 — verify AddStoreItem

AddStoreItem (`Actions.cpp:7816–7838`) pinned: unknown store → ERROR "AddStoreItem: store
{} cannot be opened!" and return (:7819–7823); otherwise `CreateItemCore(itm, resref1, 1,
0, 0)` (failure returns, :7826–7829), `itm->Flags |= int1` (:7830 — OR, not set, per the
upstream "should we just set instead?" comment), `while (int0--) store->AddItem(itm)`
(:7834, AddItem handles stacking), then `SaveStore(store)` UNCONDITIONALLY (:7837) —
including the int0 == 0 case, which still saves. Mutation breaking the addItem loop count
fails the pin (1/1 → 2/0 restored).

Pins: `test/r1538-action-addstoreitem.test.js` (2 tests).

Gates: unit 4663/0/312, EE 4760/0/215, demo 4878/0/97.

## Round 1539 — verify CreateVisualEffect/CreateVisualEffectObject

CreateVisualEffect (`Actions.cpp:1986–1989`) forwards `pointParameter` and
CreateVisualEffectObject (`:1962–1969`) resolves the target and uses `tar->Pos` (null
target: logged warning — marked port addition over upstream's silent return, rule 12).
Both land in the `CreateVisualEffectCore` point overload (`GSUtils.cpp:960–979`): missing
area → WARNING "Skipping visual effect positioning…" and return (:965–968); effect
exists as `IE_VEF_CLASS_ID` → `GetVEFObject`, `vef->Pos = position`, `area->AddVVCell`
(:971–974 — the VEF branch is implemented and now pinned, the "deferred" marker comment was
stale); otherwise `GetVVCEffect(effect, iterations)` → `SetPos` + `AddVVCell` (:975–979).
Mutation offsetting the VEF position fails the pin (1/2 → 3/0 restored).

Pins: `test/r1539-action-createvisualeffect-cluster.test.js` (3 tests).

Gates: unit 4666/0/312, EE 4763/0/215, demo 4881/0/97.

## Round 1540 — verify DisplayStringHeadOwner; ActionLinks.js review pool exhausted

DisplayStringHeadOwner (`Actions.cpp:1683–1696`) pinned: reverse party scan
(`GetPartySize(true)`/`GetPC(i, true)` with `i--`), every PC whose inventory
`HasItem(resref0, 0)` gets `DisplayStringCore(actor, int0, DSF.CONSOLE | DSF.HEAD)`
(:1693); missing game is a no-op (port guard). Dropping DSF.HEAD fails the pin (0/1 →
1/0 restored). With this round **ActionLinks.js has zero "reviewed" markers left** — all
its action handlers are either verified/unit-tested or were already verified in earlier
sweeps. The remaining reviewed pool is Actor.js (~99) and other core files (~19).

Pins: `test/r1540-action-displaystringheadowner.test.js` (1 test).

Gates: unit 4667/0/312, EE 4764/0/215, demo 4882/0/97.

## Round 1541 — verify Actor.GetProficiencyBonus

`GetProficiencyBonus` (`Actor.cpp:6890–6983`) pinned on a real `Actor` with a stub
gameData: racial THAC0 via `GetRacialTHAC0Bonus(wi.prof, GetRaceName())` (:6893); weapon
style selection — dual wield → `WS.TwoWeapons` with `weaponInfo[leftOrRight && dual]` and
left/right THAC0+Damage columns by the `leftOrRight` arg (:6892,6936–6943), two-handed
melee → `WS.TwoHanded` (:6945), melee with a shield-slot weapon → `WS.SwordAndShield`
(:6957), bare melee → `WS.SingleWeapon` (:6952), ranged → `WS.None` with out-params
untouched; common tail adds DamageLeft/Speed and ASSIGNS CriticalRoll, plus
THAC0Right/DamageRight except for TwoWeapons (:6970–6978). Third-person branch:
dwmods.2da BASE/AMBIDEXTERITY/2WFIGHTING/SIMPLEWEAPONS rows keyed by LEFT/RIGHT hand
(`WEAPON_LEFTHAND`), SIMPLEWEAPONS only when `weaponInfo[1]` has `WEAPON_FINESSE`
(:6927–6932), and rangers in armor weight class ≤ 1 get ambidexterity + 2WF for free
(:6901–6908). Mutation dropping SIMPLEWEAPONS fails the pin (5/1 → 6/0 restored).

Pins: `test/r1541-actor-getproficiencybonus.test.js` (6 tests).

Gates: unit 4673/0/312, EE 4770/0/215, demo 4888/0/97.

## Round 1542 — verify the class/kit accessor cluster

Six Actor accessors pinned on a real `Actor` with stub services. `GetClassMask`
(`Actor.cpp:11281–11291`) and `GetBookMask` (`:11293–11303`) walk the 13 internal class
slots, setting bit `classesiwd2[i]-1` per nonzero `Modified[levelslotsiwd2[i]]` (book mask
additionally requires `booksiwd2[i] >= 0`). `GetClassLevel` (`:10743–10780`): V2_2 →
`BaseStats[levelslotsiwd2[isClass]]`; else requires `HasPlayerClass`, maps
`classID = IE_CLASS-1` through `levelStats`, with the barbarian-kit special case
(returns `IE_LEVEL`, :10757) and TNO's fake-multiclass remap; dual-swap returns 0 when
the inactive old class is the one searched (:10769–10773). `GetLevelInClass`
(`:10723–10741`): V2_2 scans `classesiwd2`, else `levelslotsbg[classid]` with out-of-range
wrapping to 0. `GetKitIndex` (`:656–677`): V2_2 delegates to `GetIWD2KitIndex`; baseclass
kit without baseclass → 0; npos → 0; baseclass defaults to `GetActiveClass()`.
`GetActiveClass` (`:11655–11682`): `Modified[IE_CLASS]` with the `BaseStats` load
fallback, else the dual-inactive mcwas walk to the lowest remaining multiclass bit.
Mutation dropping the dual-swap zero fails the pin (4/1 → 5/0 restored).

Pins: `test/r1542-actor-class-kit-cluster.test.js` (5 tests).

Gates: unit 4678/0/312, EE 4775/0/215, demo 4893/0/97.

## Round 1543 — verify the skill/feat cluster

`GetSkill` (`Actor.cpp:10391–10420`) pinned: `ids=false` remaps the stat through
`stat2skill`; out-of-range → -1; the value is `GetStat(skillstats[s][0])` plus
`GetAbilityBonus(modStat)` only when the skill is trained or flagged no-train AND
modStat ≠ IE_DEX (DEX rides GetSkillBonus instead); untrained trained-skills return 0;
negative results clamp to 0 (:10418). `GetSkillBonus` (`:11320–11352`): empty skilldex →
0; race row found by `GetSubRace()` in skillrac, DEX row by `Modified[IE_DEX]` in
skilldex, each bounded by `col < row.size()` — including the upstream quirk that col 0
reads the lookup key itself. `GetFeat`/`HasFeat` (`:10423–10450`): `IE_FEATS1 +
(idx>>5)` bitfield over BaseStats, numeric `Modified[featStats[idx]]` when set else 1,
-1/false beyond `Feat.count`. Mutation dropping the untrained-zero fails the pin
(2/1 → 3/0 restored).

Pins: `test/r1543-actor-skill-feat-cluster.test.js` (3 tests).

Gates: unit 4681/0/312, EE 4778/0/215, demo 4896/0/97.

## Round 1544 — verify the dual-wield cluster

`IsDualWielding` (`Actor.cpp:6363–6387`): shield-slot weapon check —
`GetUsedWeapon(true)` null or fist/magic slot → 0; missing item resource → WARNING + 0;
`CheckItemType(itm, SLOT_WEAPON) > 0` → 1. `GetWeapon` (`:6389–6394`): `weaponInfo[leftOrRight
&& IsDualWielding()].extHeader`. `GetNextStance` (`:6396–6402`): debug cycle from
IE_ANI_AWAKE=1 down, wrapping to MAX_ANIMS-1 = 18. `IsDualSwap` (`:10794–10801`):
`dualSwap[IE_CLASS-1] == Modified[IE_MC_FLAGS] & MC_WAS_ANY` (needs dual class + player
class). `IsDualInactive` (`:10782–10792`): old level = IE_LEVEL when swapped else
IE_LEVEL2, inactive when `oldlevel >= GetXPLevel(false)`. `CheckWeaponQuickSlot`
(`:6102–6135`): empty slot or header 0xffff → `SetupQuickSlot(ACT_WEAPON1+which, fist, 0)`;
missile slot with a bow found via `FindTypedRangedWeapon(ProjectileQualifier)` keeps the
slot; no bow or missing ext header → fist fallback. Mutation breaking the fist-slot
compare fails the pin (4/1 → 5/0 restored).

Pins: `test/r1544-actor-dualwield-cluster.test.js` (5 tests).

Gates: unit 4686/0/312, EE 4783/0/215, demo 4901/0/97.

## Round 1545 — verify Actor.GetCombatDetails

`GetCombatDetails` (`Actor.cpp:6985–7058`) audited line-by-line and pinned on a real `Actor`
with stub seams: `SetBaseAPRandAB(true)` first; `weaponInfo[leftOrRight && dual]`, no
extHeader → `ok:false` with out-params untouched (:6991); `THAC0Bonus = header +
launcherTHAC0Bonus`, negated when ReverseToHit, → `ToHit.SetWeaponBonus` (:6993–6997);
damage = header + launcher + dual-hand `IE_DAMAGEBONUSLEFT/RIGHT` + `IE_DAMAGEBONUS`;
stars from `GetProficiency(wi.prof) & 7`, forced to 1 by SS_TENSER or a magic-slot weapon
(:7020–7023); `wi.profdmgbon = GetWSpecialBonus(1, stars)`; speed = `-IE_PHYSICALSPEED +
GetWSpecialBonus(2, stars)`; ranger favored-enemy bonus; `prof =
GetNonProficiencyPenalty(stars) + GetProficiencyBonus(...)` with damage/speed/crit threaded
through as out-params (:7037–7041), negated on ReverseToHit, then clasthac.2da BONUS rows
for kit and class names (:7044–7050) → `ToHit.SetProficiencyBonus`; 3ed adds
`PCStats.ExtraSettings[POWERATTACK]` (:7051–7053); `toHit = GetToHit(wi.wflags, target)`
last (:7055); pst `STATE_CRIT_ENH` → crit++ (:7057–7059). Mutation dropping the pst crit
fails the pin (2/1 → 3/0 restored).

Pins: `test/r1545-actor-getcombatdetails.test.js` (3 tests).

Gates: unit 4689/0/312, EE 4786/0/215, demo 4904/0/97.

## Round 1546 — verify the combat-bonus cluster; restore DamageReduction logs (rule 12)

Five combat accessors pinned on a real `Actor`. `BAB2APR` (`Actor.cpp:6786–6808`): rapid
shot with a bow/projectile extHeader adds `BaseAttackBonusDecrement` to BAB first
(:6791–6796); `APR = trunc((pBAB-1)/decrement) + 1` — C++ truncation toward zero (BAB 0,
decrement 5 → APR 1, not floor's 0), capped at 4, doubled (:6800–6807).
`GetNonProficiencyPenalty` (`:6860–6886`): wspecial col 0 unless fists; at stars==0 and
non-3ed, PC classes get `noProfPenalty[clss]` (also skipped for fists), non-PC classes
get -4. `GetWeaponRange` (`:7670–7673`): `min(weaponInfo[leftOrRight].range, visualRange)`.
`GetDamageReduction` (`:7694–7722`): resistance stat + `SumDamageReduction` (missile ref
for IE_RESISTMISSILE); remaining -1 → resistance only, else resisted+remaining.
**Rule-12 fix:** upstream logs both breach branches (`Actor.cpp:7716–7720`) — restored the
two COMBAT log lines as a marked port addition. `GetCriticalType` (`:2409–2417`): crits.2da
row `IE_SPECIFIC`, col 1, 0 when the table is missing. Mutation switching trunc→floor
fails the pin (4/1 → 5/0 restored).

Pins: `test/r1546-actor-combat-bonus-cluster.test.js` (5 tests).

Gates: unit 4694/0/312, EE 4791/0/215, demo 4909/0/97.

## Round 1547 — verify the hit/disruption cluster

`GetHit` (`Actor.cpp:4116–4139`) pinned: DAMAGE stance + BEING_HIT-count VB (fallback
sound via GetSoundFromFile+Play) unless immobile/REALLYDIED/killingBlow (:4119–4126);
STATE_SLEEP wake guard `EXTSTATE & (NO_WAKEUP | DOESNT_AWAKEN_ON_DAMAGE) || SS_NOAWAKE`
→ return, else CureSleep INSTANT_PERMANENT fx (:4128–4134); `CheckSpellDisruption(damage)`
→ InterruptCasting (:4137–4138). `CheckSpellDisruption` (`:4144–4200`): not casting →
false; missing spell → false; SIMPLE_DISRUPTION → `roll < damage + level` (:4158); EE →
concentr.2da CHECK_MODE 0/1/3/4/default (:4160–4175, no table → true); non-3ed → true;
3ed → `roll + concentration(+10 SPECF_DRIVEN) + 4×CombatCasting <= 10 + damage + level`
(:4197). `GetHpAdjustment` (`:6137–6173`): player-class + dead-on-load
(`_DEAD_STATES && checkHP==2`) guards → 0; TNO (pstflags + SPECIFIC 2) → warrior CON
bonus × max(F/M/T levels); IsWarrior → warrior bonus else normal; anti-kill clamp returns
`multiplier - HP` (:6171–6172). `IsReverseToHit` (`:9973–9976`): the plain flag.
Mutation making the sleep guard unconditional fails the pin (3/1 → 4/0 restored).

Pins: `test/r1547-actor-gethit-cluster.test.js` (4 tests).

Gates: unit 4698/0/312, EE 4795/0/215, demo 4913/0/97.

## Round 1548 — verify AddExperience / AddEffects

`AddExperience` (`Actor.cpp:8172–8208`) pinned: bonus = `GetWisdomBonus(0, IE_WIS)` +
difficulty % (only when combat AND (!noExtraDifficultyDmg || adjustment < 0) — a negative
adjustment applies even when suppressed, :8186) + `GetFavoredPenalties()`; TNO protagonist
(class 4 → IE_XP_THIEF, class 1 → IE_XP_MAGE, else IE_XP, :8191–8199); `e = trunc((exp *
(100+bonus))/100) + BaseStats[xpStat]` — C++ truncation toward zero, observable on negative
XP (-7.35 → -7, not floor's -8), stored unsigned in the ieDword stat (:8201); per-class
`xpCap` clamp only when `classID < classcount && xpCap[classID] > 0 && e > cap`
(:8203–8205). `AddEffects` (`:2702–2718`): `first = !INITIALIZED`, `resetStats(first)` →
`fx.setOwner(this)` → `fx.addAllEffects(this, Pos)` → spellStates rebuilt to
spellStatesSize zeros → `book->clearBonus()` → `refreshEffects(first, prev)` (:2703–2717).
Mutation dropping the `adjustment < 0` arm fails the pin (1/1 → 2/0 restored).

Pins: `test/r1548-actor-xp-effects-cluster.test.js` (2 tests).

Gates: unit 4700/0/312, EE 4797/0/215, demo 4915/0/97.

## Round 1549 — verify ApplyKit/ApplyClab; restore empty-clab ERROR log (rule 12)

`ApplyClab` (`Actor.cpp:814–826`) pinned via the table-load cell pattern: empty/star clab
or max==0 → nothing (:815); remove=0 → both internal passes — remove=true with
`maxLevel = max - diff` and remove=false over full max with diff 0; remove=1 → only the
remove=true pass; remove=2 → only the apply pass (:817–821). `ApplyKit` (`:762–812`):
BG path row → `GetClab(row, kitclass)`; empty clab → **ERROR log "ApplyKit: could not
look up the requested kit…" + return false** (:789–791 — the log was dropped in the port,
restored as a marked rule-12 addition); diff < 0 → 0 (:794); multiclass → `ApplyClab2MC`
(:797); cls ≥ classcount → false (:804); kitclass == cls → kit clab else
`class2kits[cls].clab` (:809–812); V2_2 → `GetClabIWD2` (clabs[indices.indexOf(match)],
cls = baseclass, :772–774). Mutation swapping the remove-mode guards fails the pin
(1/1 → 2/0 restored).

Pins: `test/r1549-actor-kit-cluster.test.js` (2 tests).

Gates: unit 4702/0/312, EE 4799/0/215, demo 4917/0/97.

## Round 1550 — verify the VVC/overlay cluster

`HasVVCCell` (`Actor.cpp:9241–9244`) = `GetVVCCells(resource).first != end`;
`GetVVCCells` (`:9252–9256`) = the `vfxDict` equal_range (port: the matching array).
`RemoveVVCells` (`:9258–9268`) sets `SetPhase(P_RELEASE)` on EVERY cell of the
`OverrideVVC(this, vvcIdx)` range (:9262–9266). `FindOverlay` (`:9272–9278`): index ≥
OVERLAY_COUNT (32) → null; else the first cell of the override range (the multimap's
lower bound — the port's insertion-at-upper-bound keeps arr[0] the earliest). Mutation
P_RELEASE→P_HOLD fails the pin (2/1 → 3/0 restored).

Pins: `test/r1550-actor-vvc-cluster.test.js` (3 tests).

Gates: unit 4705/0/312, EE 4802/0/215, demo 4920/0/97.

## Round 1551 — verify CheckPuppet/HasBodyHeat/IsBehind/IsKitInactive

`CheckPuppet` (`Actor.cpp:2638–2668`) pinned: null or dead puppet → return (:2641–2642);
type 1 (simulacrum) → `STATE_ID |= stateInvisible` plus `STATE_INVIS2` when not pst
(:2646–2650); type 2 (projected image) with InterruptCasting → `puppet->DestroySelf()`
and early return (skips the tail), else `IE_HELD=1` + `AddPortraitIcon(PI::PROJIMAGE)` +
`STATE_HELPLESS` (:2653–2661); unknown type → ERROR log; tail sets `IE_PUPPETTYPE`/`IE_PUPPETID`
(:2666–2667). `HasBodyHeat` (`:8554–8560`): animation-override fx Parameter1 wins, then
dead/frozen/petrified → false, then `AV_NO_BODY_HEAT` anim flag → false, else true.
`IsBehind` (`:10970–10980`): true when the target's orientation is within ±2 orientations
of `GetOrient(myPos, targetPos)` (computed, not stored). `IsKitInactive` (`:11684–11695`):
third → false; not dual-inactive → false; else true when the kit matches none of the
active class's `class2kits[baseclass].ids`. Mutation dropping the dispel fails the pin
(3/1 → 4/0 restored).

Pins: `test/r1551-actor-misc-cluster.test.js` (4 tests).

Gates: unit 4709/0/312, EE 4806/0/215, demo 4924/0/97.

## Round 1552 — verify GetSneakAttackDamage / GetBackstabDamage

`GetSneakAttackDamage` (`Actor.cpp:9706–9768`) pinned with the literal upstream law: gate
fails (0) unless invisible / ALWAYSBACKSTAB / target immobile / behind (:9718–9721); the
fail gate at :9728 is `!DISABLEBACKSTAB && !weaponImmunity && !dodgy` (BackstabFail with
FT_COMBAT feedback); uncanny dodge `0x200` is CLEARED when attacker level ≥ target+4
(:9726–9727) — which then routes into the fail gate, pinned both directions; weapon
unsuitable → BackstabBad → 0; hamstring mult-2 / arterial mult-1 with the roll strings,
then BackstabResRef + cripstr applied with the reduced mult and BackstabResRef reset
(:9743–9756); tail `LuckyRoll(mult, 6, 0, 0, target)` (:9763). `GetBackstabDamage`
(`:9770–9818`): gate1 `!invisible && !(always & 3)` → unmodified; gate2
`(!PROPER_BACKSTAB || !IsBehind) && !(always & 5)` → unmodified; ToBEx bits pinned
individually (1 = ignore both, 2 = invis gate only, 4 = position gate, 6 = both gates);
target DISABLEBACKSTAB → BackstabFail, unmodified (:9785–9788); else
`multiplier * damage` when wi.backstabbing (:9790). Mutation narrowing `always & 3` to
`& 1` fails the pin (1/1 → 2/0 restored).

Pins: `test/r1552-actor-backstab-cluster.test.js` (2 tests).

Gates: unit 4711/0/312, EE 4808/0/215, demo 4926/0/97.

## Round 1553 — verify Actor.CheckOnDeath

`CheckOnDeath` (`Actor.cpp:5788–5922`) pinned end-to-end on a real `Actor` with stub
seams: `IF_CLEANUP` → true (:5789); JUSTDIED&&!DUMPED loot drop — disintegrate destroys
DESTRUCTIBLE items when difficulty > Core (:5795), TNO protagonist keeps his gear
(:5799–5803), DUMPED set + stance anims cleared (:5804–5805); dying guard
JUSTDIED/CurrentAction/next-action/stance-DIE → false (:5808–5812); !REALLYDIED → false;
already STATE_DEAD → true only for chunked corpses past removalTime (:5818–5823); in-dialog
→ false before ClearActions (:5825–5827). Full death: ClearActions, JUSTDIED cleared,
STATE_DEAD set, death vars — HAS_KAPUTZ uses game.kaputz with `KILL_{}`/`{}` format by
APP_ADDKILL and DEATHTYPE/FACTION/TEAM/DEATHVAR (:5836–5868), else locals with KillVar=1 +
GetDeathVarFormat (:5876–5878); IncKillVar `{}`, SetDeathVar → `<script>_DEAD`=1 +
`<script>_KILL_CNT`, IncKillCount → race `KILL_{}_CNT`, PST GOOD/LAW/LADY/MURDER counters
doubling from APP_GOOD=0x400 (:5880–5891); disintegrated → true (:5894); persistent →
deadArea + false; `!pstflags && MC_REMOVE_CORPSE` → removalTime=now + true (:5906–5908);
MC_KEEP_CORPSE → false; else removalTime = now + day_size, chunking overrides to
now + 2×ticksPerSec, both false (:5911–5919). Mutation dropping the pst gate on
MC_REMOVE_CORPSE fails the pin (2/1 → 3/0 restored).

Pins: `test/r1553-actor-checkondeath.test.js` (3 tests).

Gates: unit 4714/0/312, EE 4811/0/215, demo 4929/0/97.

## Round 1554 — verify ChargeItem + SetUsedWeapon/Shield/Helmet; restore invalid-item WARNING (rule 12)

`ChargeItem` (`Actor.cpp:9924–9971`) pinned: missing `itm` → slot lookup, and if the
resource still can't be loaded, **WARNING "Invalid quick slot item: {}!" + return**
(:9931–9933 — dropped in the port, restored as a marked rule-12 addition); selected →
`SetEventFlag(EF_ACTION)` (:9935); silent=false → stance from `GetItemAnimation(resref)`
else AttackStance, skipped at 0xff, one-cycle anim flags (`nextStanceID=READY`,
`autoSwitchOnEnd`) (:9940–9950); `UseCharge(Usages, header, expend)` switch: CHG_DAY →
nothing, CHG_BREAK → DS_ITEM_GONE on GUI unless silent then falls through, CHG_NOSOUND →
`BreakItemSlot` (:9957–9967). `SetUsedWeapon` (`:10039–10068`): WeaponRef + anims
SetWeaponRef/SetWeaponType + AdvanceAnimations + SetAttackMoveChances + EF_UPDATEANIM
when InParty; then the attack-stance law — unqualified projectile → ATTACK_SLASH ("throw
it"), ranged with ammo → SHOOT + SetRangedType(qualifier-1) + 1H, ranged without ammo →
return unchanged, else IE_ANI_ATTACK (:10056–10069). `SetUsedShield`/`SetUsedHelmet`
(`:10070–10095`): ref + anims + ClearCurrentStanceAnims + EF_UPDATEANIM when InParty.
Mutation dropping the CHG_BREAK break fails the pin (2/1 → 3/0 restored).

Pins: `test/r1554-actor-chargeitem-cluster.test.js` (3 tests).

Gates: unit 4717/0/312, EE 4814/0/215, demo 4932/0/97.

## Round 1555 — verify ApplyModal / SetModal / SetModalSpell

`ApplyModal` (`Actor.cpp:8062–8078`) pinned: `aoe_spell` 1 → `ApplySpellPoint(spell, area,
Pos, this, 0)`; 2 → all actors in radius `GetVisualRange()/2` with
`GA_NO_LOS|GA_NO_DEAD|GA_NO_UNSCHEDULED` each `ApplySpell(spell, n, this, 0)` (no area →
return); else `ApplySpell(spell, this, this, 0)`. `SetModal` (`:6557–6614`): state
whitelist (None/BattleSong/DetectTraps/Stealth/TurnUndead/ShamanDance, default → return);
state change → FirstApply + removal of the ModalStateCheck effect and its source spell when
switching to None (:6576–6583); leaving BattleSong with LingeringSong → capture spell +
count 2 (:6584–6587); when selected: leaving-message strref with SOUND|SPEECH (:6592–6598),
EF_ACTION on change (:6602–6604), and `!force && same state` toggles to None
(:6609–6611); not selected → straight assignment. `SetModalSpell` (`:6616–6632`): explicit
spell wins; empty → BattleSong falls back to BardSong, else `ModalStates[state].spell`;
state ≥ count → reset. Mutation dropping the toggle-off fails the pin (2/1 → 3/0 restored).

Pins: `test/r1555-actor-modal-cluster.test.js` (3 tests). (Also re-applied the r1552
backstab marker flips that a file restore had reverted.)

Gates: unit 4720/0/312, EE 4817/0/215, demo 4935/0/97.

## Round 1556 — verify AttackedBy/StopAttack/IsInvisibleTo; SEEINVISIBLE actor-only fix

`AttackedBy` (`Actor.cpp:6633–6642`) pinned: `attackedby` trigger with the attacker's
globalID; `LastAttacker` set only when NEITHER side is EA_PC (:6637–6639); InParty →
`Autopause(ATTACKED, this)` (:6640–6641). `StopAttack` (`:6651–6659`): READY stance,
`lastAttack = 0`, `secondround = false`, InParty → `Autopause(NOTARGET)`.
`IsInvisibleTo` (`:11482–11512`): 3ed short-circuits (MC_SEENPARTY, InDialog), the
underground-ankheg full invisibility (stance WALK + anim type TWO_PIECE), then the flag
bits 1/2/4 = stateInvisible / STATE_INVIS2 / SS_SANCTUARY (default flags 5).
**Real fix:** upstream reads SEEINVISIBLE only from an Actor checker
(`Scriptable::As<Actor>(checker)`, :11494–11497) — the port honored it from any scriptable
with `getSafeStat`; fixed to `checker.Type === ST_ACTOR`. Reverting the fix fails the pin
(2/1 → 3/0 restored).

Pins: `test/r1556-actor-visibility-cluster.test.js` (3 tests).

Gates: unit 4723/0/312, EE 4820/0/215, demo 4938/0/97.

## Round 1557 — Actor SetBaseAPRandAB + InitRound verified; InitRound round log restored

- Verified `SetBaseAPRandAB` (Actor.cpp:6731–6784) and `InitRound` (:6814–6850) in `Actor.js` against upstream; both were faithful except one dropped log.
- Rule 12 fix: `InitRound` now emits upstream's `Log(COMBAT, "InitRound", "Name: {} | Attacks: {} | Start: {}", ShortName, attacksperround, gameTime)` (Actor.cpp:6843).
- Pinned by `packages/engine/test/r1557-actor-round-cluster.test.js` (7 tests; mutation-verified: dropped log, removed min-1 APR rat rule, monk decrement 3→5 each kill a test).
- Markers flipped to `verified, unit-tested` for both methods.

Gates: unit 4730/0/312, EE 4827/0/215, demo 4945/0/97, biome + build:web clean.

## Round 1558 — Actor RefreshPCStats verified (Actor.cpp:3031–3174)

- Verified `RefreshPCStats` in `Actor.js` line-for-line against upstream — no drift found; pinned the whole law headlessly: intoxication recovery (intoxcon rate, DRUNK icon at inclusive >= 50), morale recovery toward 10 + intoxMorale (mrec 0 → forced 10), wspattack proficiency APR block (eligible keeps effect diff / launcher effect adds bonus / unproficient forced to default), INT/WIS lore, difficulty+intox luck, CON regen with the "Heal 1" overhead text, thieving GetSkillBonus columns + hardcoded tiefling +20 (only when !third, as are TRAPS/DETECTILLUSIONS/SETTRAPS), and 3ed lay-on-hands = paladin level × CHA mod when mod > 1.
- Pinned by `packages/engine/test/r1558-actor-refreshpcstats.test.js` (7 tests; mutation-verified: DRUNK threshold >= vs > at the exact 50 boundary, tiefling +20, launcher APR branch).

Gates: unit 4737/0/312, EE 4834/0/215, demo 4952/0/97, biome + build:web clean.

## Round 1559 — Actor UpdateActorState verified (Actor.cpp:7877–7973)

- Verified `UpdateActorState` in `Actor.js` line-for-line against upstream — no drift (the empty-anim fallback remains the documented port deviation). Pinned: InTrap → ClearTrap(this, InTrap−1); unselect when !CASTERHOLD && !ValidTarget; remainingTalkSoundTime ms-clock countdown + SetCircleSize; "HP Over Head" every round_size/2 ticks for persistent actors; attack projectile at frame 8 (frameCount>8) or frameCount/2, fired at LastTargetPersistent; empty-anim stance hand-off; endReached → HandleActorStance restarts first+shadow; walk sound gated on !dialog && footstepSnds && WALK; UpdateModalState(GameTime) on both paths.
- Pinned by `packages/engine/test/r1559-actor-updateactorstate.test.js` (6 tests; mutation-verified: InTrap−1, projectile frame 8, footstepSnds gate).

Gates: unit 4743/0/312, EE 4840/0/215, demo 4958/0/97, biome + build:web clean.

## Round 1560 — Actor UseItem + UseItemPoint verified; invalid-item WARNINGs restored

- Verified `UseItem` (Actor.cpp:9819–9922) and `UseItemPoint` (:9488–9537) against upstream — logic faithful except two dropped logs.
- Rule 12 fixes: both now emit upstream's `Log(WARNING, "Actor", "Invalid quick slot item: {}!", itemRef)` (:9842, :9507).
- Pinned by `packages/engine/test/r1560-actor-useitem-cluster.test.js` (9 tests; mutation-verified: dropped WARNING, damage-type `<<16` shift, monk-fists melee param2 4, UI_NOAURA aura bypass).
- Law pinned: UseItemPoint delegation, Immobile/AuraPolluted guards, UMD-fail charge + unconditional AuraCooldown, CHG_DAY, weapon-attack effect (FX_TARGET_PRESET, SourceRef/CasterID/VariableName, IsVariable = UI_CRITICAL / PST critical type), ranged vs melee weapon effects + PTF_TIMELESS, attackProjectile arming, Shake=10, UI_FAKE, immediate launch at target global id / point.

Gates: unit 4752/0/312, EE 4849/0/215, demo 4967/0/97, biome + build:web clean.

## Round 1561 — Actor CheckUsability verified (Actor.cpp:10167–10246)

- Verified `CheckUsability` in `Actor.js` line-for-line against upstream — no drift. Pinned: itemuse.2da rows (which 0 = UsabilityBitmask, 1 = KitUsability), `stat & itemvalue → CantUseItem`, IE_KIT handling (inactive kit skip, GetKitIndex + mcol 0xff non-IWD2; raw kit value masked by kitignore without resolve in IWD2), IE_CLASS handling (GetActiveClass for inactive duals; IWD2 GetClassMask with UMD wand/scroll skip, unclassed continue, full-coverage CantUseItem, and class2kits kitignore accumulation feeding the kit row).
- Pinned by `packages/engine/test/r1561-actor-checkusability.test.js` (5 tests; mutation-verified: final bitmask check, mcol 0xff, kitignore mask, UMD continue).

Gates: unit 4757/0/312, EE 4854/0/215, demo 4972/0/97, biome + build:web clean.

## Round 1562 — Actor RequiresUMD + TryUsingMagicDevice verified; DAMAGE.MAGIC bug fixed

- Verified `RequiresUMD` (Actor.cpp:9405–9439) and `TryUsingMagicDevice` (:9441–9486) against upstream — logic faithful, but one real bug found:
- **Fix:** the UMD failure path passed `DAMAGE.MAGIC` (no such key → `undefined`) as the damage type instead of upstream's `DAMAGE_MAGIC` (0x40) (Actor.cpp:9482). A failed UMD roll dealt damage with an undefined type. Now `DAMAGE.DAMAGE_MAGIC`.
- Pinned by `packages/engine/test/r1562-actor-umd-cluster.test.js` (5 tests; mutation-verified: the DAMAGE.MAGIC revert, `>=`→`>` threshold at the exact 23==23 boundary, the classBit & ~itemvalue gate).
- Law pinned: !third / non-wand-scroll / no thief-bard → no UMD; per-class bit coverage vs UsabilityBitmask; skill + d20 >= level + 20 (inclusive), fx.Power overrides Parameter1, ROLL14 roll string, MD_SUCCESS/MD_FAIL feedback, fail → Roll(level,6) DAMAGE_MAGIC.

Gates: unit 4762/0/312, EE 4859/0/215, demo 4977/0/97, biome + build:web clean.

## Round 1563 — Actor GetStyleExtraAPR + GetWildMod verified

- Verified `GetStyleExtraAPR` (Actor.cpp:3000–3029) and `GetWildMod` (:5249–5274) line-for-line against upstream — no drift. Pinned: 3ed/ranged → 0; stars & PROFS_MASK with SS_TENSER granting 1; prof 254 monk-fists exclusion; clswpbon GETS_PROF_APR eligibility (class OR kit, kit only when != KIT_BASECLASS); APR bonus at (stars, highestLevel−1) if eligible else (stars, 0). WildMod: KIT_WILDMAGE only, WMLevelMod cache short-circuit, level clamp 1..MAX_LEVEL, wmLevelMods[Roll(1,size,−1)][level−1], LEVELDIF token = |mod|, FT_STATES CasterLvlInc/Dec feedback.
- Pinned by `packages/engine/test/r1563-actor-style-wildmod.test.js` (5 tests; mutation-verified: prof-254 exclusion, eligible level index, LEVELDIF abs()).

Gates: unit 4767/0/312, EE 4864/0/215, demo 4982/0/97, biome + build:web clean.

## Round 1564 — Actor TryToHide verified (Actor.cpp:11099–11169)

- Verified `TryToHide` line-for-line against upstream — no drift (the unsigned lightness wrap at ref_lightness 43 is kept as upstream does it). Pinned: ACT_STEALTH disable → HideFailed; 3ed continuation → TryToHideIWD2; non-3ed d100 with roll==1 critical fail; seen && !shadowdancer (kit 0x21 mask) → HideFailed(1) but may still succeed; HAS_HIDE_IN_SHADOWS averages HIS+STEALTH; chance = (100−lightDiff)·skill/100 non-3ed; 3ed crelight LIGHTMOD chance = skill − trunc(light·mod·skill/10000) + 10 with roll+1 and strict `roll > chance`; success → VerbalConstant(Hide) unless continuing + ROLL9 (3ed), failure → ROLL10.
- Pinned by `packages/engine/test/r1564-actor-trytohide.test.js` (7 tests; mutation-verified: crit-1, shadowdancer mask, roll+1, strict > at the 64==64 boundary).

Gates: unit 4774/0/312, EE 4871/0/215, demo 4989/0/97, biome + build:web clean.

## Round 1565 — Actor ModifyWeaponDamage verified (Actor.cpp:9617–9704)

- Verified `ModifyWeaponDamage` line-for-line against upstream — no drift. Pinned: AdjustEnchantment → target WeaponImmunity → damage 0 + crit false + InParty WeaponIneffective & Autopause(UNUSABLE); damage += WeaponDamageBonus; PST STATE_CRIT_PROT clears crit; crit × wi.critmulti unless helmet aversion (NoCritical on target); DirtyFighting → ApplySpell("dirty", target, this, multiplier); non-3ed multiplier > 1: preferSneak → sneakatt.2da class-row dice (fallback (level/4)+1 d6) into extraDamage, else aDnD GetBackstabDamage; crippling strike via BackstabResRef (crippstr power + 1) or two malus effects (−(level−1)/4, turn_sec duration); 3ed sneak via GetSneakAttackDamage; extraDamage added after the crit multiplier.
- Pinned by `packages/engine/test/r1565-actor-modifyweapondamage.test.js` (8 tests; mutation-verified: crit multiplication, extraDamage addition, immunity zeroing, crippling malus).

Gates: unit 4782/0/312, EE 4879/0/215, demo 4997/0/97, biome + build:web clean.

## Round 1566 — Actor RefreshHP verified (Actor.cpp:2921–2998)

- Verified `RefreshHP` line-for-line against upstream — no drift. Pinned: single-class GetHpAdjustment(bonlevel) with maxLevelForHpRoll[class−1] clamp (!third only); dual-class oldbonus (warrior table for MC_WAS_FIGHTER/RANGER else normal) × clamped old level, plus new-class bonus only when the dual is reactivated (warrior→normal inverted lookup); negative bonus floored at 1−MAXHP; MAXHP always += bonus (even dead), current HP adjusted by bonus − lastConBonus only when !STATE_DEAD && checkHP != 2 && bonus changed.
- Pinned by `packages/engine/test/r1566-actor-refreshhp.test.js` (4 tests; mutation-verified: bonus floor, checkHP==2 guard, dual-inactive gate, bonlevel −= oldlevel).

Gates: unit 4786/0/312, EE 4883/0/215, demo 5001/0/97, biome + build:web clean.

## Round 1567 — Actor UpdateFatigue verified (Actor.cpp:3174–3229)

- Verified `UpdateFatigue` line-for-line against upstream — no drift. Pinned: party/dialog/cutscene guards; load-time lastRested approximation (uint32 wrap); 4-hour FatigueDiff via tick division narrowing; STAT_CON_FATIGUE subtraction floored at 0 (skipped under AREA_OVERRIDE); fatigmod.2da luck → negative adds PI::FATIGUE + staggered complaint Roll(3, round_size)·5 (same-call decrement), else icon cleared unless an fx holds it; countdown → VerbalConstant(Tired, SPECIAL_COUNT).
- Pinned by `packages/engine/test/r1567-actor-updatefatigue.test.js` (5 tests; mutation-verified: FatigueDiff add, complaint ×5, AREA_OVERRIDE gate, luckMod<0 icon gate).

Gates: unit 4791/0/312, EE 4888/0/215, demo 5006/0/97, biome + build:web clean.

## Round 1568 — Inventory CacheWeaponInfo verified (Inventory.cpp:1419–1548)

- Verified `CacheWeaponInfo` in `Inventory.js` line-for-line against upstream — no drift (the missing-item WARNING at :1439 was already restored). Pinned: ranged detection via SLOT_EFFECT_MISSILE on the equipped slot; melee GetUsedWeapon slot out-param; crit tables by ItemType; multi-header selection (PC quickslot GetHeaderForSlot with −1→0, NPC EquippedHeader with fallback); ITEM_AT_PROJECTILE flips ranged; launcher supplies range/prof/itemtype, launcher bonuses only when launcher≠ammo, enchantment = max(ammo, launcher); melee backstabbing = !usability 0x400000 || BACKSTAB flag (IWD2 always); recharge flags → USESTRENGTH/DMG/HIT/FINESSE/BREAKABLE/KEEN/BYPASS; KEEN → critrange−−; Location != WEAPON → extHeader null.
- Pinned by `packages/engine/test/r1568-inventory-cacheweaponinfo.test.js` (6 tests; mutation-verified: launcher range +1, enchantment max, KEEN critrange, backstabbing mask).

Gates: unit 4797/0/312, EE 4894/0/215, demo 5012/0/97, biome + build:web clean.

## Round 1569 — Game CheckBored/CheckPartyBanter/CheckAreaComment markers flipped to verified

- The three Game.cpp:2465–2576 methods were already pinned by `game-banter.test.js` (round 936) but still carried `reviewed` markers. Added `r1569-game-banter-branches.test.js` covering the isolated branches: BanterBlockTime > GameTime gate, prev-originator SPECIALPROBABILITY reroll, and the target loop's MC_EXPORTABLE / other-area / unorderable skips with wraparound. Mutation-verified all three branches (blockTime gate, special-probability condition, EXPORTABLE skip).
- All three markers flipped to `verified, unit-tested`.

Gates: unit 4800/0/312, EE 4897/0/215, demo 5015/0/97, biome + build:web clean.

## Round 1570 — GSUtils SpellCore verified (GSUtils.cpp:2236–2404)

- Verified `SpellCore` in `GSUtils.js` line-by-line against upstream — every branch matches (marked-spell for 3ed, SETLEVEL int0/int1 selection, Immobile, NO_DEAD seeflag, target visibility/LOS/range approach, AURA_CHECK, duration arming, interrupt checks, CastSpellEnd/PointEnd dispatch, lost-spell/lost-target logs). Pinned by `packages/engine/test/r1570-gsutils-spellcore.test.js` (8 tests; mutation-verified: int2 arming, SETLEVEL swap, AURA_CHECK guard, duration −1 path).

Gates: unit 4808/0/312, EE 4905/0/215, demo 5023/0/97, biome + build:web clean.

## Round 1571 — GSUtils SpellPointCore verified (GSUtils.cpp:2407–2517)

- Verified `SpellPointCore` line-by-line against upstream — every branch matches, including the freeSpell in BOTH arms of the LOS check (:2446–2458) and the −1 error path NOT resetting int2Parameter (unlike SpellCore :2374). Pinned by `packages/engine/test/r1571-gsutils-spellpointcore.test.js` (8 tests; mutation-verified: duration −1 path, NO_LOS arm, range threshold).

Gates: unit 4816/0/312, EE 4913/0/215, demo 5031/0/97, biome + build:web clean.

## Round 1572 — Actor AdvanceAnimations verified (Actor.cpp:8402–8473)

- Verified `AdvanceAnimations` line-for-line against upstream — no drift. Pinned: PulseRGBModifiers, ClearCurrentStanceAnims, stance/face animation lookup, zOrder part permutation with per-partnum palettes, shadow parts with the shadow palette, first-part NextFrame (LastFrame when Immobile) with all other parts syncing via GetSyncedNextFrame(first/firstShadow).
- Pinned by `packages/engine/test/r1572-actor-advanceanimations.test.js` (4 tests; mutation-verified: zOrder mapping, immobile LastFrame, sync argument).

Gates: unit 4820/0/312, EE 4917/0/215, demo 5035/0/97, biome + build:web clean.

## Round 1573 — Actor SetAnimationID verified + 3 real fixes (Actor.cpp:347–433)

- Verified `SetAnimationID` line-by-line; found and fixed three divergences:
  1. The PST 0xe000 "real colored" WARNING now only fires when IE_COLORCOUNT was nonzero, as upstream guards it (:367–371) — the port logged unconditionally.
  2. The moverate.2da lookup key now matches fmt `{:#04x}` exactly — total width 4 including the `0x`, so hex digits pad to 2 (`0x60`, not `0x0060`) (:410). All real moverate rows are ≥ 0x1000 so behavior on game data is unchanged, but the law now matches.
  3. Restored the dropped `Log(MESSAGE, "Actor", "No moverate.2da found, …")` (:413–415, rule 12).
- Also pinned: locked-palette recovery, missing-animation ERROR, ref wiring, DONOTJUMP bird rule, 7-color setColors, MOVEMENTRATE fallback 9 → moverate row → walk frame count, RESDATA_INI early return.
- Pinned by `packages/engine/test/r1573-actor-setanimationid.test.js` (6 tests; all 4 mutations killed: key pad, warning guard, MESSAGE log, DNJ_BIRD).

Gates: unit 4826/0/312, EE 4923/0/215, demo 5041/0/97, biome + build:web clean.

## Round 1574 — Actor SetCircleSize + SetColor verified (Actor.cpp:470–528, :8083–8118)

- Verified both line-for-line against upstream — no drift. Pinned: circle color priority (unselectable magenta 4 > panic/berserk-with-check yellow 5 > dialog/talk white 3 with the 2Hz oscillation formula > EA switch green/yellow/red/cyan), csize clamp + selectedIdx = (normalIdx==0 ? 3 : normalIdx); SetColor gradient packing (shift 15 → 4-byte replicate into all 7 colors; shift ≤ 3 → single byte preserved mask; index > 6 / shift > 3 → return; paletteLocked → return).
- Pinned by `packages/engine/test/r1574-actor-circle-color.test.js` (4 tests; mutation-verified: unselectable color, EA default, gradient shift-16, index>6 guard).

Gates: unit 4830/0/312, EE 4927/0/215, demo 5045/0/97, biome + build:web clean.

## Round 1575 — Actor UpdateAnimationID verified (Actor.cpp:11514–11543)

- Verified `UpdateAnimationID` line-for-line against upstream — no drift. Pinned: no-change guards (avBase 0 / curAnimID outside [avBase, avBase+0x1000] — only reachable when derived, since non-derived reads curAnimID = avBase; !InParty), avPrefix additive table modifiers (missing table → −3), derived reads GetSafeStat else GetBase, SetBase when changed, and !derived → SetAnimationID + SetStance(avStance) when avStance != −1.
- Pinned by `packages/engine/test/r1575-actor-updanimationid.test.js` (3 tests; mutation-verified: range guard, −3, derived/base stat selection, avStance).

Gates: unit 4833/0/312, EE 4930/0/215, demo 5048/0/97, biome + build:web clean.

## Round 1576 — Actor UpdateDrawingRegion verified (Actor.cpp:8606–8662)

- Verified `UpdateDrawingRegion` line-for-line against upstream — no drift. Pinned: part box expansion re-based to Pos (both anim and shadow parts, frameless parts skipped), y −= elevation, SetBBox before mirrors, mirror-image expansion at 3·Orientd[MirrorImageLocation[i]], blur at −3·trunc(Orientd·rate/20) (trunc toward zero), VVC overlays with HEIGHT → r.y −= BBox.h, drawingRegion stored.
- Pinned by `packages/engine/test/r1576-actor-drawingregion.test.js` (5 tests; mutation-verified: Pos re-base, elevation, mirror ×3, HEIGHT offset).

Gates: unit 4838/0/312, EE 4935/0/215, demo 5053/0/97, biome + build:web clean.

## Round 1577 — Actor sound cluster verified + 3 fixes (Actor.cpp:8883–9035, :9190–9216)

- Verified `GetSoundFromFile`/`GetSoundFrom2DA`/`GetSoundFromINI`/`SetSoundFolder`; found and fixed three divergences:
  1. `GetSoundFrom2DA`'s anisndex override is now gated only by `!IsStar(file)` — an empty File cell overrides the prefix to "" and fails the load, as upstream (:8910–8911). A missing anisndex table stays the safe "*" (upstream asserts there).
  2. Restored the dropped `Log(MESSAGE, "Actor", "Getting sound 2da {} entry: {}")` (:8955, rule 12).
  3. `SetSoundFolder` now applies upstream's `EndsWithFilter("01")` before the dot-scan (:9200–9201) — names not ending in "01" no longer derive the SoundSet prefix.
- Pinned by `packages/engine/test/r1577-actor-sound-cluster.test.js` (4 tests; mutation-verified all three fixes plus the CANTLISTEN/Die guard and row mapping).

Gates: unit 4842/0/312, EE 4939/0/215, demo 5057/0/97, biome + build:web clean.

## Round 1578 — Actor play-sound cluster: PlayWalkSound/PlayWarCry/PlayArmorSound

Verified `playWalkSound` (Actor.cpp:4682–4716), `playWarCry` (:3794–3804) and
`playArmorSound` (:11800–11818) in `core/Scriptable/Actor.js` against upstream and pinned
them in `packages/engine/test/r1578-actor-playsounds.test.js` (mutation-checked: 5 mutants —
drop `& 0xff`, drop suffix append, drop nextWalkSound gate, drop warCries gate, drop
combatCounter gate — all caught). One real fix: `Sound.length` is a C++ `uint8_t`
(:4696), so the port now masks with `& 0xff` (a 256-char name wraps to l=0 and still gets
the suffix appended). Also fixed 6 pre-existing biome errors on HEAD (dup keys / undeclared
`area` in r1570 tests, constant condition in r1559, assign-in-expression in r1577, string
concat in GUIScripts/ImportFile.js:71) so `npm run check` is green again.

Gates: unit 4845/0/312, EE 4942/0/215, demo 5060/0/97, biome+prettier+purity clean, build:web ok.

## Round 1579 — PlayHitSound / PlaySwingSound: suffix NUL-truncation fix + missing swing tail

Verified `playHitSound` (Actor.cpp:4790–4903) and `playSwingSound` (:4931–4987) in
`core/Scriptable/Actor.js` against upstream, pinned in
`packages/engine/test/r1579-actor-hitswing-sounds.test.js` (5 mutants caught: suffix "0",
swing tail removed, VB gate removed, FIRE sound renamed, NO_ARMOR remap 5→6). Two real fixes:
(1) the `HIT_0<type><armor>` suffix arg is C++ `suffix ? '1' : 0` formatted as `{:c}` — int 0
writes a NUL that truncates the FixedSizeString<8> (CString.h:156–165), so suffix=false means
NO trailing char, not "0" (real BG2 data has only HIT_01A / HIT_01A1 — confirmed in the demo
chitin.key); (2) `playSwingSound` was missing the item-swing tail (:4978–4986: GetSwingCount,
Roll+2 column, GetItemSound with empty AnimRef() temporary, final play — which also replays
the Attack0 2da sound when isCount == -2). Also canonicalized the stance/armor constants
(IE_ANI.ATTACK__, ArmorType._).

Gates: unit 4850/0/312, EE 4947/0/215, demo 5065/0/97, check clean, build:web ok.

## Round 1580 — PlaySelectionSound / PlayExistenceSounds verified (no gaps)

Verified `playSelectionSound` (Actor.cpp:3745–3792) and `playExistenceSounds`
(:3881–3928) in `core/Scriptable/Actor.js` against upstream — the port already matches
(frequency clamp `force || (!pstflags && freq>2) → 5`, RAND gates 2/3/4, rare-select via
RARE_SELECT_CHANCE, MC_SELECT_SOUNDS vs SELECT_SOUNDS by PCStats.SoundSet, 2da fallback;
existence: Persistent gate, uint first-run adjust, EXISTANCEDELAY sentinels
0xffffffff/0→VOODOO_EXISTENCE_DELAY_DEFAULT, audible+immobile gate,
GetVerbalConstant(Existence1,5) INVALID/empty reschedule, SetAnimatedTalking on length>0,
nextComment = time + RAND(delay/4, delay*7/4)). Pinned in
`packages/engine/test/r1580-actor-selection-existence-sounds.test.js` with seeded RNG
(`seedInstance`); 5 mutants all caught (playedCommandSound reset, frequency clamp,
DSF.CIRCLE arg, nextComment gate, delay -1 gate). No code changes needed.

Gates: unit 4854/0/312, EE 4951/0/215, demo 5069/0/97, check clean, build:web ok.

## Round 1581 — VerbalConstant / GetVerbalConstantSound verified (no gaps)

Verified `verbalConstant` (Actor.cpp:3577–3611) and `getVerbalConstantSound`
(:9037–9078) in `core/Scriptable/Actor.js` against upstream — the port already matches
(VCMap remap, Die bypasses STATE_CANTLISTEN, `flags ^= DS_CONSOLE|DS_SPEECH|DS_CIRCLE`,
SoundSet path walks count-1..0 with GetSoundFolder(1,ref) + wav/ogg Exists and displays
`Verbal(firstVB + RAND(0,n))` with `flags|DS_CONST|DS_RESOLVED`; non-PC strref path;
"main" soundset 13-entry VB2Suffix remap with `{:.5}{:.2}`, csound char override
(boot.js stores the char as a string), icewind `{}{:02d}` of `resolved?idx:VCMap[idx]`,
non-PC INI-vs-2DA by RESDATA_INI). Pinned in
`packages/engine/test/r1581-actor-verbalconstant-sound.test.js`; 6 mutants all caught.
No code changes needed.

Gates: unit 4857/0/312, EE 4954/0/215, demo 5072/0/97, check clean, build:web ok.

## Round 1582 — Interact / HandleInteractV1 / GetPartyComment verified (no gaps)

Verified `interact` (Actor.cpp:3514–3551), `handleInteractV1` (:3703–3708) and
`getPartyComment` (:3710–3741) in `core/Scriptable/Actor.js` against upstream — the port
already matches (type&0xff verbal-start switch with *_RESP → DS_QUEUE, PST fixed slot
`start += slot-1, choices=1` vs BG1 `choices=3`; V1 random-banter → HandleInteractV1;
V2 `*` cell → LastTalker + `Interact([-1])` via AddActionInFront; simplified interact
with target answering I_COMPL_RESP/I_INSULT_RESP). Canonicalized the switch to `I.*`
constants. Pinned in `packages/engine/test/r1582-actor-interact-cluster.test.js`;
5 mutants all caught (queue flag, slot offset, choices, addActionInFront, response).
No behavior gaps.

Gates: unit 4860/0/312, EE 4957/0/215, demo 5075/0/97, check clean, build:web ok.

## Round 1583 — CommandActor / IdleActions verified (no gaps)

Verified `commandActor` (Actor.cpp:3808–3840) and `idleActions` (:3842–3879) in
`core/Scriptable/Actor.js` against upstream — the port already matches, including the
intentional case-2→case-3 fallthrough for PST (playedCommandSound gate + RAND>50 gate),
freq = commandSndFreq + pstflags, first-selected-PC Command VB with COMMAND_COUNT and
DS_CIRCLE; idle: area/panic/combat/current-area/cutscene gates with ResetCommentTime,
non-PC → PlayExistenceSounds, PC fidget RAND(0,24)==0 && AWAKE → HEAD_TURN. Pinned in
`packages/engine/test/r1583-actor-command-idle.test.js` (seeded RNG); 5 mutants all
caught. No behavior gaps.

Gates: unit 4864/0/312, EE 4961/0/215, demo 5079/0/97, check clean, build:web ok.

## Round 1584 — CalculateSpeedFromRate / CalculateSpeedFromINI verified (no gaps)

Verified `calculateSpeedFromRate` (Actor.cpp:5343–5358) and `calculateSpeedFromINI`
(:5360–5385) in `core/Scriptable/Actor.js` against upstream — the port already matches:
EA > EA_GOODCUTOFF(30) && !third skips the encumbrance divide (drow cheat), C++ int
truncation on both `movementRate /= factor` and `1500 / movementRate` (Math.floor for
positive ints), rate 0 → 0; INI path: ONE_BYTE_ANIMID masks animid & 0xff,
RunScale when set && IF_RUNNING else WalkScale else 0, encumbranceFactor <= 2 multiplies
(pre-inverted speeds) else 0. Pinned in `packages/engine/test/r1584-actor-calculatespeed.test.js`;
4 mutants all caught (drow cheat, rounding vs truncation, encumbrance bound, RunScale gate).
No behavior gaps.

Gates: unit 4866/0/312, EE 4963/0/215, demo 5081/0/97, check clean, build:web ok.

## Round 1585 — CheckCleave / HandleActorStance verified (no gaps)

Verified `checkCleave` (Actor.cpp:4223–4238) and `handleActorStance` (:8853–8880) in
`core/Scriptable/Actor.js` against upstream — the port already matches: Feat::Cleave
level 1 is gated on no existing Cleave effect (one per round), then CreateEffect(
{"Cleave",-1}, attackcount+1, 0, INSTANT_LIMITED) with Duration = Time.round_sec and
ApplyEffect(fx, this, this); stance auto-switch (autoSwitchOnEnd → nextStanceID + clear),
AWAKE && RAND(0,24)==0 → HEAD_TURN, READY && !CurrentAction && !GetNextAction() → AWAKE,
attack stances → AttackStance. Pinned in `packages/engine/test/r1585-actor-cleave-stance.test.js`
(seeded RNG); 5 mutants all caught. No behavior gaps.

Gates: unit 4868/0/312, EE 4965/0/215, demo 5083/0/97, check clean, build:web ok.

## Round 1586 — HibernateIfAble / UpdateModalState: restored dropped COMBAT log

Verified `hibernateIfAble` (Actor.cpp:8360–8386) and `updateModalState` (:7975–8060) in
`core/Scriptable/Actor.js` against upstream. One real fix: the port had dropped upstream's
`else Log(COMBAT, "Attack", "(Leaving attack)")` in the leaving-attack hack (:8001–8003) —
restored (rule 12). Everything else matched: all ten hibernate excuses + IF_IDLE;
LastApplyTime gate, uint32 roundFraction % attack_round_size, AUTOSEARCH_HIDDEN "detect"
spell (third or fraction%defaultTicksPerSec==0), dead/gone target → StopAttack, modal
per-round apply with lingering decrement, immobile/bad-state gate, empty-spell WARNING →
"*", skill-check → ApplyModal + entering/failed feedback, ResetPartyCommentTimes. Pinned
in `packages/engine/test/r1586-actor-hibernate-modal.test.js` (log capture); 5 mutants all
caught (GetWait excuse, IF_IDLE, the restored else-log, LastApplyTime, LingeringCount--).

Gates: unit 4872/0/312, EE 4969/0/215, demo 5087/0/97, check clean, build:web ok.

## Round 1587 — Actor.cpp fully verified: last 3 markers (ClearCurrentStanceAnims / CopySelf / ModalSpellSkillCheck)

Verified the final three reviewed markers in `core/Scriptable/Actor.js`:
`clearCurrentStanceAnims` (:10033–10037), `copySelf` (:10664–10720 — names, ScriptName
"COPY", creVersion, BaseStats copy with XPVALUE/EXPLORE zeroed, MC_EXPORTABLE NAND, EA
remap ALLY/NEUTRAL/ENEMY at GOODCUTOFF/EA_EVILCUTOFF=200, Modified=BaseStats, mislead →
SetSlotCount only vs full inventory+PCStats+spellbook copy, AddActor/SetPosition/orientation/
READY stance/AddEffects), and `modalSpellSkillCheck` (:11009–11033 — BattleSong bard-level

- silence check with BardSongSilenced msg, DetectTraps IE_TRAPS>0, TurnUndead level>0,
  Stealth → TryToHide, ShamanDance → true, None → false). Canonicalized the EA_EVILCUTOFF
  literal. Pinned in `packages/engine/test/r1587-actor-copyself-modalcheck.test.js`;
  5 mutants all caught. **Actor.cpp now has 0 "reviewed" markers left — 100% verified.**

Gates: unit 4875/0/312, EE 4972/0/215, demo 5090/0/97, check clean, build:web ok.

## Round 1588 — Inventory EquipItem / SetEquippedSlot verified (no gaps)

Verified `equipItem` (Inventory.cpp:923–1064) and `setEquippedSlot` (:1311–1375) in
`core/Inventory.js` against upstream — the port already matches: owner/empty/missing-item
guards (with the ERROR log :940), FIST unequip-vs-false, LEFT shield animation, MELEE
bow→FindRangedProjectile quiver logic + SetupQuickSlot(ACT_WEAPON1+ws) + same-equip
short-circuit, MISSILE header/`FindTypedRangedWeapon`/IWD2 flag-only vs switch, HEAD
HelmetRef compare, ITEM armor-level SetBase + ClearCurrentStanceAnims with
ArmorType.NO_ARMOR..HEAVY_ARMOR bounds (canonicalized), trailing AddSlotEffects; the magic-
slot guard, illegal-code→fist, old-effect removal (+missile launcher), unequip fist
branch, equip flag + AddSlotEffects (+launcher for missiles, noFX skip). Pinned in
`packages/engine/test/r1588-inventory-equipitem.test.js`; 5 mutants all caught.

Gates: unit 4880/0/312, EE 4977/0/215, demo 5095/0/97, check clean, build:web ok.

## Round 1589 — Inventory.cpp fully verified: AddSlotEffects / CacheAllWeaponInfo / UpdateWeaponAnimation

Verified the last three reviewed markers in `core/Inventory.js`: `addSlotEffects`
(:173–200 — ERROR log on missing item, ItemExcl |=, ItemTypes bit when pos<8, wielded
gradient → SetBase(IE_COLORS) unless 0xffff, always AddEffects(GetEffectBlock(...)),
InParty → EF_UPDATEANIM), `cacheAllWeaponInfo` (:1406–1417 — main hand always, offhand
only when dual-wielding else cleared), and `updateWeaponAnimation` (:1936–1988 — missile
→ FindRangedWeapon launcher, TWOHANDED flag → 2H, shield-slot weapon → 2W else 1H,
melee animation from GetWeaponHeader(false) (what GetDamagePotential assigns), SetUsedWeapon).
Pinned in `packages/engine/test/r1589-inventory-sloteffects-weaponanim.test.js`;
5 mutants all caught. **Inventory.cpp now has 0 "reviewed" markers — 100% verified.**

Gates: unit 4883/0/312, EE 4980/0/215, demo 5098/0/97, check clean, build:web ok.

## Round 1590 — IWDOpcodes fx_turn_undead2 / fx_turn_undead3 verified (no gaps)

Verified `fx_turn_undead2` (IWDOpcodes.cpp:1566–1642) and `fx_turn_undead3` (:1646–1700)
in `plugins/IWDOpcodes/IWDOpcodes.js` against upstream — the port already matches: ACT_06
on FirstApply, SS_TURNED, the Parameter2==4 ward (LuckyRoll(1,20,1)+CHR, C++ truncating
levelMod via Math.trunc, Clamp(TURNUNDEADLEVEL+mod,0,50), ResResisted + NOT_APPLIED on
resist, evil→bool else bool+2 remap falling through to modes 0 command / 1 rebuke
(SS_REBUKED, HandleFxBonus(-2, INSTANT_PERMANENT)) / 2 destroy (DAMAGE_CHUNKING + Die) /
3 panic (Panic RunAway) / default Turn(owner, Parameter1 || owner level)); tu3 radius scan
with GA flags and visualRange/2, both level gates, undead + !SS_TURNED filter,
EffTU1-4 spell choice, ImprovedTurning +2, and the upstream bug kept (maxTurnedLevels
never decremented). Pinned in `packages/engine/test/r1590-iwdopcodes-turnundead.test.js`;
5 mutants all caught. No behavior gaps.

Gates: unit 4886/0/312, EE 4983/0/215, demo 5101/0/97, check clean, build:web ok.

## Round 1591 — IWDOpcodes fx_area_effect / fx_projectile_use_effect_list verified (no gaps)

Verified `fx_area_effect` (IWDOpcodes.cpp:2424–2476) and `fx_projectile_use_effect_list`
(:2666–2695) in `plugins/IWDOpcodes/IWDOpcodes.js` against upstream — the port already
matches: dead-target gate, map from target else game, no-map REPEAT semantics, FirstApply
Parameter3 scaling by defaultTicksPerSec + Parameter4=0, the Parameter4>=gameTime timing
gate, spell copy → GetEffectBlock(Owner, Pos, 0, CasterLevel) → SetOwner →
AffectAllInRange(map, Pos, 0, 0, P1/16, TARGETEXCL?target:null), REPEAT?APPLIED:NOT_APPLIED;
PUL: owner/map gates, projectile by index, SetEffects(GetEffectBlock(...,Parameter2)) +
SetCaster(CasterID, CasterLevel) + AddProjectile(pro, Pos, target?globalID:Pos, false),
always NOT_APPLIED. Pinned in
`packages/engine/test/r1591-iwdopcodes-areaeffect-projectile.test.js`; 5 mutants all caught.
No behavior gaps.

Gates: unit 4888/0/312, EE 4985/0/215, demo 5103/0/97, check clean, build:web ok.

## Round 1592 — Map::UpdateProjectiles / GSUtils::ClickCore verified (no gaps)

Verified `updateProjectiles` (Map.cpp:1610–1621 — Update each projectile, keep while
IsStillIntact, erase in place otherwise) and `clickCore` (GSUtils.cpp:263–292 — no map or
click outside the map region → ReleaseCurrentAction; else SetMoveViewPort(mp, speed, true)

- DoStep(0); viewport moving → AddActionInFront(current) + SetWait(1) + release; else
  GameControl MouseDown+MouseUp(me, 0) + release) in `core/Map.js` / `core/GameScript/GSUtils.js`.
  Pinned in `packages/engine/test/r1592-map-projectiles-clickcore.test.js`; 4 mutants all
  caught. No behavior gaps.

Gates: unit 4890/0/312, EE 4987/0/215, demo 5105/0/97, check clean, build:web ok.

## Round 1593 — PulseRGBModifiers verified; ALL "reviewed against upstream" markers now flipped (0 remain)

Verified `pulseRGBModifiers` (CharAnimations.cpp:2723–2772) in `core/CharAnimations.js`
against upstream — the port already matches: the 40ms gate, the >400 clamp
(lastModUpdate = time−40), inc = floor(diff/40), the global ColorMod pulse (all change[]
set, reset past 2×speed), the per-slot ColorMods[MAX*8] pulse with change[i>>3], the
SetupColors pass consuming change[], and lastModUpdate += inc*40. Pinned in
`packages/engine/test/r1593-charanimations-pulse-rgb.test.js`; 4 mutants all caught
(40ms gate, global reset, 400 clamp, change flag). Also confirmed the ScriptFlags
NUMERIC=256 comment against GameScript.h:288 / Actions.cpp:2238 and re-marked it verified.
**`grep "reviewed against upstream" packages/engine/src` now returns 0 — every reviewed
marker in the engine is flipped to verified with a pinning unit test.**

Gates: unit 4891/0/312, EE 4988/0/215, demo 5106/0/97, check clean, build:web ok.

## Round 1594 — Game rest cluster verified 1:1 (CanPartyRest/RestPartyInternal/RestParty)

- Audited the full rest cluster in `packages/engine/src/core/Game.js` against upstream
  `core/Game.cpp:1743–2010` (`CanPartyRest` :1744–1848, `RestPartyInternal` :1849–1911,
  `RestParty` :1920–2010, dream block :1969–1988). Port matches upstream branch-for-branch:
  NoCheck→true, DisableRest fx (Parameter2!=1 → err=Parameter1), InControl
  MINDLESS/CHECKFORBERSERK, Scattered, Enemies via `combatCounter` ≡ `AnyPCInCombat`
  (:1533) + `anyEnemyNearPoint`, AF_NOSAVE, PST `AREA_OVERRIDE` flag repurposing
  (PST_REST_PERM=38587 / PST_REST_NOT_HERE=34601), area-type gate with the
  OUTDOOR&&!AREA_VISITED_VAR escape, familiar-in-bad-area check; internal pass-time
  (hour 7..20 day gate, `Triggers.cpp:3965`), partial-rest hp scaling with the signed
  int32 wrap (`Math.imul(hp, slept)/8`, :1865), `ClearPath(true)`, `SetModal(None,false)`,
  Heal, `castOnRest()` exactly once at index==count-1, `Rest(slept)`, `PartyRested` only
  when not interrupted, familiars; outer loop bails when `slept !== 8`, repeat loop with
  the "Heal Party on Rest" dict + hp + !NoRepeats, 8-tick time replay, HealingRest/
  HealingRestFull messages, suppressHealedMessages, game+map PartyRested, EF_ACTION,
  HOUR/DURATION tokens, dream movie. **No gaps found — verification round, no code change.**
- Pinned with `packages/engine/test/r1594-game-rest-cluster.test.js` (5 tests, real `Game`
  with stubbed services/actors). Mutation-verified: 6/6 mutants caught (DisableRest check,
  enemies gate, outdoor escape, castOnRest-once, partyRested-on-interrupt, slept!==8 bail).
- Markers on the four docblocks flipped to `verified, unit-tested (r1594-game-rest-cluster.test.js)`.
- Gates: unit 4896/0/312, EE 4993/0/215, demo 5111/0/97, check 0, build 0.

## Round 1595 — Movable movement cluster verified 1:1 (WalkTo/OnPathCalculated/DoStep/RandomWalk)

- Audited `packages/engine/src/core/Scriptable/Movable.js` against upstream
  `core/Scriptable/Movable.cpp:319–546` (DoStep), `:699–779` (OnPathCalculated),
  `:783–845` (WalkTo), `:855–928` (RandomWalk), branch-for-branch. Port matches:
  DoStep scheduler pickup (`IsPathCalculated` → take path+request → OnPathCalculated;
  vanished request → resolve state by hand), sub-pixel fraction law
  (`stepFraction = exact - floor(exact)`), zero-delta abandon, ModalStateCheck modal
  break, collision lookahead with the final-leg clamp (`min(lookahead, legLeft/stepLength)`),
  near-goal abandon (`lastNode && withinRequestedRange && nearStep`, 1-foot cutoff via
  `Feet2Pixels(1, AngleFromPoints)`), bump (`GA_CAN_BUMP` + `GA_ONLY_BUMPABLE`, then
  fall through to the move — no return), wall abandon with `ReleaseCurrentAction`,
  search-map clear/repaint; WalkTo's in-flight guard, Moving rate-limit
  (`Ticks < prevTicks+2`), PathSearchFailed one-shot for the same destination,
  pathAbandoned and same-searchmap-cell (HEAD_TURN) early exits; OnPathCalculated's
  four request types (WalkTo/WalkToFromNewPath with `TrimStaleLeadingSteps` +
  `pathfindingDistance = max(circleSize, minDistance)` + try counting only for
  repaths, AddWaypoint waypoint-marking/append, RunAway replace+range-0);
  RandomWalk's offscreen wait (`defaultTicksPerSec * Roll(1,40,0)`), RandomTurn(3)
  spin requeue, int0/int1 move-count law, `MAX_RAND_WALK` counter → walk home.
  Step time resolves to `GameData::GetStepTime()` (`stepTime`, set from
  `resources/StepTime` default 566 at Interface.cpp:1558 → Interface.js:2450) —
  same value as upstream `gamedata->GetStepTime()`. **No gaps found — verification round.**
- Pinned with `packages/engine/test/r1595-movable-movement-cluster.test.js` (21 tests,
  real `Movable` with stubbed area/scheduler/services). Mutation-verified: 8/8 mutants
  caught (rate-limit, failed-search one-shot, WalkTo goal-range, waypoint mark,
  near-goal abandon, wall probe, random-walk counter, same-cell HEAD_TURN).
- Docblock markers on the four functions flipped to `verified, unit-tested (r1595-...)`.
- Gates: unit 4917/0/312, EE 5014/0/215, demo 5132/0/97, check 0, build 0.

## Round 1596 — FIX: CastOnRest applied the healing estimate only when the cast "succeeded"

- Found by the Game.cpp loc-diff sweep (CastOnRest 108 LOC upstream lived in
  `core/Rest.js`, never unit-pinned end-to-end; r1594 stubbed `castOnRest` entirely).
  The port gated both healing decrements on the injected cast's return value
  (`if (cast(...)) needed -= amount`, `if (!cast(...)) break`). Upstream
  `Scriptable::DirectlyCastSpell` is **void** (`Scriptable.cpp:1241–1262`) and
  `Game::CastOnRest` never checks a result — it decrements unconditionally
  (`Game.cpp:2057–2062` HealAll loop, `:2107–2109` single-target loop). Since the
  port's seam returns `undefined`, heal-on-rest never credited healing and the
  HealAll loop broke after one cast; `castOnRest()` always reported "still injured",
  which would make `RestParty` repeat forever.
- Fix: `packages/engine/src/core/Rest.js` now applies the estimate unconditionally,
  citing `Scriptable.cpp:1241` and `Game.cpp:2057–2062/2107–2109`. Everything else in
  CastOnRest audited 1:1: special-spell iteration from the end, injured-list build
  (FindPC 1-based), HealAll self-casts while anyone is injured, resource gathering
  with the CountSpells booktype guess, ascending sorts with `back()` = most potent /
  most injured, charge-count pop, non-healing round-robin `spelltarget++` wrapping at
  party size, `CastOnRestHealingAmount` bonus clamp (`min(casterLevel, bonus_limit)`,
  `:2014–2024`), and the final `return wholeparty.back().hpneeded > 0`.
- Pinned with `packages/engine/test/r1596-rest-castonrest.test.js` (7 tests).
  Mutation-verified: 7/7 mutants caught (both cast guards, sort direction, target
  pick, bonus clamp, round-robin wrap, empty-specials gate).
- The pre-existing `rest-completion.test.js` case "a failed group cast stops that
  stock loop" encoded the buggy guard; re-pinned to the upstream law (void cast
  ignored, loop repeats while injured → 2 casts, returns false).
- Gates: unit 4924/0/312, EE 5021/0/215, demo 5139/0/97, check 0, build 0.

## Round 1597 — Pin GetFormationPoint + EffectQueue timing tables (verified 1:1)

- Audited `GameControl::GetFormationPoint` (`GameControl.cpp:137–229`) against the port:
  formation-table rotation with the +π/2 orientation correction, the line-formation
  overflow branch (last table point, alternating ±direction stepVec), isometric
  `y *= 0.75f` truncation, the exclude-radius (`IsWithinRadius(radius=18)`) and
  blocked/unpassable (`IsExplored && !(GetBlocked & (PASSABLE|ACTOR))`, PASSABLE=1,
  ACTOR=192) arc sweep (`stepAngle += π/4/(step+1) * direction`, radius growth per
  sweep), and the `maxStep=4` fallback to origin. Port matches branch-for-branch.
- Audited the EffectQueue timing tables against `EffectQueue.cpp:246–296` and `:1299`:
  `fx_prepared`, `fx_removable`, `fx_live`, `fx_triggered`, `fx_relative`, `fx_equipped`
  all match entry-for-entry (12 modes), including the out-of-range law
  (≥MAX_TIMING_MODE → Invalid / removable=true / not-live / no-trigger / no-prepare /
  not-equipped) and the low-byte masking in `isLive`/`triggeredEffect` only.
  (`fx_instant` at :243 is commented out upstream — `fx_live` at :1299 is the live one.)
- Pinned with `packages/engine/test/r1597-formation-timing-tables.test.js` (5 tests:
  full 12-entry table equality + out-of-range, rotation/isometric, overflow line,
  blocked-sweep/maxStep-origin fallback, exclude-radius sweep). Mutation-verified:
  5/5 mutants caught (isometric factor, maxStep fallback, exclude check, fx_live[11],
  fx_removable[2]).
- Also this round's audits confirmed 1:1 with no changes: Inventory
  `WhyCantEquip`/`GetEquipmentInfo`/`EquipItem` (already pinned r1568/r1588/batch291),
  Store `AcceptableItemType`/`FindItem`/`FindItem(CREItem)` (pinned in store.test.js),
  `Game::DelMap`/`AdvanceTime`/`EveryoneNearPoint`, Spellbook learn/memorize cluster,
  DialogHandler choose-transition, and the full-engine method-name census (every
  upstream `Class::method` resolves to a port home).
- Gates: unit 4929/0/312, EE 5026/0/215, demo 5144/0/97, check 0, build 0.

## Round 1598 — Pin Highlightable::TriggerTrap + VisibleTrap (verified 1:1)

- Audited `Highlightable::TriggerTrap` (`Highlightable.cpp:53–79`) and `VisibleTrap`
  (`:248–252`) against the port — 1:1, no gaps. batch63 had pinned the
  Detect/Bash/Pick/Unlock/Disarm limbs but not TriggerTrap's gates or the bg2 "muck"
  hack, so this round pins them: `!Trapped → false`; `!Scripts[0] && EnterWav empty →
false`; `TrapResets()` → `reset` trigger (own global ID) and the trap stays armed;
  otherwise one-off disarm — except scriptName `muck` in non-RULES_3ED games
  (ar1401 lava floor, `:68–71`); triggers are added `entered` then `traptriggered`
  (actor ID) last so LastTrigger points at the trap triggerer; VisibleTrap =
  `Trapped && possibleToSeeTrap && Scripts[0] && (seeAll || TrapDetected)`.
- Pinned with `packages/engine/test/r1598-highlightable-triggertrap.test.js` (4 tests).
  Mutation-verified: 5/5 mutants caught (muck guard, trapResets branch, trigger order,
  script/wav gate, VisibleTrap detected clause).
- Also audited this round, 1:1, no changes: `Game::JoinParty` (Game.cpp:433–509,
  already pinned join-party.test.js), `PathFinder::FindPath` full branch compare
  (PathFinder.cpp:293–610 vs findPath/buildPath — early exits, Theta* fallback with
  the diagonal-corner rule, minDistance termination with LOS, timeout abandon at
  25 iterations/15 s, waypoint straightening + PF_BACKAWAY orientation; pinned in
  find-path.test.js/upstream-pathfinder-pins.test.js), CharAnimations method map
  (AvatarTableLoader lives in Avatars.js), `Map::MoveToNewArea`/`UseExit` (pinned),
  CHUImporter GetWindow decomposition, plus a Math.floor-vs-C++-trunc sweep (all
  remaining division sites are non-negative operands — no r1348-class bug left) and
  a zero-test-reference file sweep (only host-seam stubs remain unreferenced).
- Gates: unit 4933/0/312, EE 5030/0/215, demo 5148/0/97, check 0, build 0.

## Round 1599 — FIX: GUICG19 SoundSequence had 5 letters upstream omits (n,o,p,q,r)

- Found by auditing the zero-test-reference GUIScripts against the Python oracle
  (`gemrb/GUIScripts/bg2/GUICG19.py`). The port's `SoundSequence` was the spread
  `[..."abcdefghijklmstuv_xyz0123456789"]` — 36 chars. Upstream (GUICG19.py:16–21) is
  exactly 31: `a–l, m,s,t,u,v, _, x,y,z, 0–9` — the letters n,o,p,q,r,w are NOT valid
  voice-set suffixes. PlayPress probes `sound + SoundSequence[i]` in order, so the
  extra letters shifted every probe after `m` and could play the wrong wav.
  (GUIRECCommon.js's SOUND_SEQUENCE/SOUND_SEQUENCE2 were checked and are correct.)
- Fix: `packages/engine/src/GUIScripts/GUICG19.js` now builds the exact 31-entry list,
  cited to GUICG19.py:16–21.
- Rest of GUICG19 audited 1:1: OnLoad wiring (window 19 "GUICG", control 45 list +
  AddDefaultVoiceSet + SetValue(0) preselect, buttons 47/10/0 texts 17318/15416/11973,
  MakeEscape/MakeDefault, texts 11315, Focus; IE_GUI_BUTTON_ENABLED = 0 =
  ButtonState.UNPRESSED), PlayPress's 30-probe limit + play-anyway + NextSound-after-
  play, CHAN_CHAR1 speech channel, ChangeVoice reset, NextPress → SetPlayerSound +
  Close + SetNextScript("CharGen8"), BackPress → Close + "GUICG13".
- Pinned with `packages/engine/test/r1599-guicg19-voiceset.test.js` (4 tests, real
  WindowManager window + TextArea/Button controls, stub svc). Mutation-verified:
  4/4 mutants caught (sequence content, probe limit, post-play NextSound, ChangeVoice
  reset).
- Gates: unit 4937/0/312, EE 5034/0/215, demo 5152/0/97, check 0, build 0.

## Round 1600 — Game::LeaveParty deep branches pinned (Game.cpp:335–388)

Pinned the previously untested LeaveParty laws in `packages/engine/src/core/Game.js`
(`leaveParty`, docblock now marked verified): EF_PORTRAIT event flag + `CreateStats` +
`IE_EXPLORE=0` prologue; reselect of `PCs[0]` when the selection empties and the
`SelectPCSingle(1)` fallback; the HAS_DPLAYER script resets (SCR_DEFAULT/CLASS/RACE →
"" and SCR_GENERAL → "WTASIGHT") plus the MULTIJ dialog for MC_EXPORTABLE (0x800)
actors; the SELLABLE_CRITS_NO_CONV critical-item return loop (MoveItemCore to PCs[0]
until `findItem("", IE_INV_ITEM.CRITICAL)` is -1); and the `trigger_leaves` trigger
carrying the leaver's global ID. Pinned in
`packages/engine/test/r1600-game-leaveparty-deep.test.js` (4 tests); 5 mutants
(prologue, reselect, HAS_DPLAYER, criticals, trigger) each killed exactly their test,
source restored and re-run green. Harness notes: real `SCR` slots are
DEFAULT=7/CLASS=4/RACE=5/GENERAL=6, EF_PORTRAIT=4 (Interface.h:156), SELECT_NORMAL=0.

Gates: unit 4941/0/312, EE 5038/0/215, demo 5156/0/97, check 0, build 0.

## Round 1601 — AvatarTableLoader shadows.2da + wingbuff.2da merges ported (CharAnimations.cpp:181–216)

Closed the gap recorded as "NOT ported" in `packages/engine/src/core/Avatars.js`:
`parseAvatarTables` now merges the vendored `shadows.2da` (row name = animId →
`shadowAnimation`, :181–197) and `wingbuff.2da` (FLAGS column OR-ed into the row's
`flags`, :199–216), both walking the sorted avatar table with the `id < AnimID →
break` early-out, and `avatarTablesFromUnhardcoded` resolves both tables (bg2ee
first, then shared). `boot.js` now fetches SHADOWS/WINGBUFF through the scheduler
and `createCharAnimationsFactory` copies `shadowAnimation`/`flags` into
`AvatarStruct`, so `CharAnimations::getShadowAnimation` (r1332) finally sees real
data (e.g. 0x0100/0x0200 → SPSHADOW; 0x1100/0x1300/0x7300 → wingbuff 0x1000).
Pinned in `packages/engine/test/r1601-avatars-shadows-wingbuff.test.js` (5 tests:
synthetic merges incl. junk-row and no-exact-match laws, missing-table tolerance,
vendored-table values, factory mapping); 6 mutants each killed their tests,
sources restored and re-run green.

Gates: unit 4946/0/312, EE 5043/0/215, demo 5161/0/97, check 0, build 0.

## Round 1602 — Game death/game-over cluster pinned (Game.cpp:1543–1596, 1600–1637)

Audited 1:1 and pinned three previously unpinned `Game` methods in
`packages/engine/src/core/Game.js` (docblocks now marked verified):
`everyoneDead` — empty PCs → true; `ProtagonistMode::No` returns false with the
PST-only `RespawnNameless` side effect (STATE_NOSAVE + PST_STATE_FLAGS);
`::Yes` checks PCs[0] STATE_NOSAVE or IF_JUSTDIED; `::Team` requires every PC
STATE_NOSAVE. `partyMemberDied` — random-offset scan over PCs skipping
self/dead/exportable/other-area candidates, a death.2da special reaction winning
over the first fallback, and the ReactToDeath wait only raised when the new
counter exceeds the current wait. `shouldChangeSong` — combat → true, music
playing → false, else silent for `round_size` ticks then true with counter reset.
Pinned in `packages/engine/test/r1602-game-death-cluster.test.js` (4 tests,
seeded RNG for a deterministic scan order); 9 mutants each killed their test,
source restored and re-run green.

Gates: unit 4950/0/312, EE 5047/0/215, demo 5165/0/97, check 0, build 0.

## Round 1603 — Actor misc laws pinned (Actor.cpp:7320, 10263, 10537, 11745, 11986)

Audited 1:1 and pinned five ported-but-untested `Actor` methods in
`packages/engine/src/core/Scriptable/Actor.js` (docblocks now marked verified):
`immuneToProjectile`/`addProjectileImmunity` (out-of-range → false, bit set →
true); static `isCriticalEffectEligible` (Parameter2=1 restricts to the hitting
weapon resref, Parameter3 to its item type, IsVariable 1/2/3 gate on
melee / bow-or-projectile / magic attack type); `updatePosCounter`
(increment/reset of `Timers.lastPosTicks`); `getArmorCode` (mage-animation XOR
robes → '1', else the item's AnimationType[0], no armor → '1'); `wasClass`
(levelslotsbg[class] → mcwasflags vs MC_WAS_ANY, out-of-range → false).
Pinned in `packages/engine/test/r1603-actor-misc-laws.test.js` (5 tests);
8 of 9 mutants killed their test — the out-of-range class-id guard mutant is a
no-op under JS semantics (OOR index → undefined ≠ mcWas, same verdict).

Gates: unit 4955/0/312, EE 5052/0/215, demo 5170/0/97, check 0, build 0.

## Round 1604 — ForceScriptCheck + DisplayCombatFeedback pinned (Actor.cpp:10626–10636, 4583–4680)

Audited 1:1 and pinned two Actor methods that had only audit-level verification:
`forceScriptCheck` — seeds `lastScriptCheck = Ticks` on first use, fires true only
when the counter runs 3 ticks ahead of `Ticks` (unsigned diff), then resets;
`displayCombatFeedback` — zero damage+resist shortcircuit, in-dialog skip,
ONSCREEN_TEXT party-red "Damage N" overhead (cpp:4635–4641), detailed resisted<0 →
DamageDetail3 with TYPE/DAMAGER/AMOUNT/RESISTED tokens, DR_IMMUNE paths (log-only
without damager, DamageImmunity string when detailed), and the hit sound always
playing at the end. Pinned in
`packages/engine/test/r1604-actor-scriptcheck-feedback.test.js` (5 tests);
8 mutants each killed their test, source restored and re-run green.

Gates: unit 4960/0/312, EE 5057/0/215, demo 5175/0/97, check 0, build 0.

## Round 1605 — Map fog-of-war + radius query laws pinned (Map.cpp:3019–3030, 1935–1972)

Audited 1:1 and pinned three ported-but-untested `AreaMap` methods in
`packages/engine/src/core/Map.js` (docblocks now marked verified): `exploreTile`
(FogMapSize bounds check → false outside; ExploredBitmap always set, VisibleBitmap
only when !fogOnly); `getActorInRadius` (first actor with PersonalDistance ≤ radius
passing ValidTarget, checker passed through); `getAllActorsInRadius` (WithinRange
feet→pixels, ValidTarget, GA_NO_LOS line-of-sight gate). Pinned in
`packages/engine/test/r1605-map-fog-radius.test.js` (3 tests); 6 mutants each
killed their test, source restored and re-run green. Also fixed one lint error
(assignment-in-expression) in the new test.

Gates: unit 4963/0/312, EE 5060/0/215, demo 5178/0/97, check 0, build 0.

## Round 1606 — TrimStaleLeadingSteps pinned via OnPathCalculated (Movable.cpp:765–778)

Audited 1:1 and pinned the stale-path-trim law through the public
`onPathCalculated` entry in `packages/engine/src/core/Scriptable/Movable.js`
(docblock marker extended): when the request source differs from Pos, leading
nodes behind the actor (dot(towardFirst, onward) < 0) with a walkable successor
are dropped (loop guard `Size - dropped >= 2`), and the new first leg's
orientation is recomputed from Pos; source == Pos or no stale nodes → untouched.
Pinned in `packages/engine/test/r1606-movable-stale-trim.test.js` (3 tests);
5 mutants each killed their test, source restored and re-run green.

Gates: unit 4966/0/312, EE 5063/0/215, demo 5181/0/97, check 0, build 0.

## Round 1607 — LeftDialog + TryEquipAll pinned (Scriptable.cpp:1338–1341, Inventory.cpp:658–675)

Audited 1:1 and pinned two small ported-but-untested laws: `Scriptable::leftDialog`
adds the `trigger_wasindialog` (0xa5) TriggerEntry; `Inventory::tryEquipAll` walks
SLOT_INV..LAST_INV, clears each occupied slot, moves the first item that fits the
target slot (ASI_SUCCESS → early return), and re-stuffs failures into their own
slot. Pinned in `packages/engine/test/r1607-leftdialog-tryequipall.test.js`
(3 tests; the slot-range statics are seeded the way InitItemTypes does,
Interface.js:122); 5 mutants each killed their tests, sources restored and re-run
green.

Gates: unit 4969/0/312, EE 5066/0/215, demo 5184/0/97, check 0, build 0.

## Round 1608 — EffectQueue query laws pinned (EffectQueue.cpp:1936–1952, 2296–2307, 2324–2329)

Audited 1:1 and pinned three ported-but-untested `EffectQueue` methods in
`packages/engine/src/core/EffectQueue.js` (docblocks now marked verified):
`maxParam1` (live-effects-only, signed Parameter1, max for positive / min for
negative, unresolved ref → 0); `hasOpcodeWithResource` (first live effect matching
opcode AND resource, case-insensitive resref); `modifyAllEffectSources` (Source
copied by value onto every effect, no liveness filter). Pinned in
`packages/engine/test/r1608-effectqueue-queries.test.js` (3 tests); 6 mutants
each killed their test, source restored and re-run green.

Gates: unit 4972/0/312, EE 5069/0/215, demo 5187/0/97, check 0, build 0.

## Round 1609 — GameControl door/defend/pick command laws pinned (GameControl.cpp:2030–2067, 1844–1870)

Audited 1:1 and pinned three ported-but-untested `GameControl` methods in
`packages/engine/src/core/GUI/GameControl.js` (docblocks now marked verified):
`handleDoor` — SEX_ILLUSION early-out; Cast+spellCount → TryToCast at the door's
closest approach; otherwise EF_RESETTARGET then Attack → `BashDoor("<name>")`,
Pick → TryToPick, default → `trigger_clicked` with the actor's global ID plus the
NIDSpecial9() toggle carrying the door's global ID in int0Parameter;
`tryToDefend` — Modal::None + NIDSpecial4() at the target; `tryToPick` — actor →
PickPockets([-1]), door/container → RemoveTraps([-1]) when trapped+detected else
PickLock([-1]). Pinned in `packages/engine/test/r1609-gamecontrol-door-defend.test.js`
(4 tests); 8 mutants each killed their test, source restored and re-run green.

Gates: unit 4976/0/312, EE 5073/0/215, demo 5191/0/97, check 0, build 0.

## Round 1610 — Container::RefreshGroundIcons pinned (Container.cpp:117–134)

Audited 1:1 and pinned the ported-but-untested `refreshGroundIcons` in
`packages/engine/src/core/Scriptable/Container.js` (docblock now marked
verified): the icon array is trimmed to `min(slotCount, MAX_GROUND_ICON_DRAWN=3)`
by nulling the tail, then `groundicons[i]` is filled from slot i's item via
`GetBAMSprite(itm.GroundIcon, 0, 0)`; a failed GetItem `continue`s leaving the old
entry (upstream :128). Pinned in `packages/engine/test/r1610-container-groundicons.test.js`
(3 tests); 4 mutants each killed their test, source restored and re-run green.

Gates: unit 4979/0/312, EE 5076/0/215, demo 5194/0/97, check 0, build 0.

## Round 1611 — TextContainer cursor laws pinned (TextContainer.cpp:882–924)

Audited 1:1 and pinned the ported-but-untested text cursor methods in
`packages/engine/src/core/GUI/TextSystem/TextContainer.js` (docblocks now marked
verified): `cursorHome`/`cursorEnd` set cursorPos to 0/textLen + MarkDirty;
`advanceCursor` applies delta clamped via CursorHome/CursorEnd with MarkDirty only
in range; `findContentForChar` breaks on `charCount + len >= idx` (the boundary
char belongs to the earlier span). Pinned in
`packages/engine/test/r1611-textcontainer-cursor.test.js` (3 tests); 6 mutants
each killed their test, source restored and re-run green.

Gates: unit 4982/0/312, EE 5079/0/215, demo 5197/0/97, check 0, build 0.

## Round 1612 — BumpAway/FindBumpSpot/IsOutOfTheWayOf pinned via bumpAway (Movable.cpp:189–268)

Audited 1:1 and pinned the bump-aside machinery through the public `bumpAway` in
`packages/engine/src/core/Scriptable/Movable.js` (docblock now marked verified):
search-map clear + oldPos save on first bump; candidate scoring
`hypot(x,y) + max(ahead,0)` with the +0.25 opposite-side penalty over the reach-2
ring (skipping (0,0)); vetoes for non-passable cells, cells within
`clearance = max(1, circleSize-1)` of any bumper path leg or the Destination, and
unwalkable cells; zero-length heading → null → AdjustPosition(Size(1,1)) +
current-tile navmap-center fallback. Pinned in
`packages/engine/test/r1612-movable-bumpaway.test.js` (5 tests); 9 mutants each
killed their test (the zero-heading guard mutant is unobservable through the
identical fallback, noted), source restored and re-run green.

Gates: unit 4987/0/312, EE 5084/0/215, demo 5202/0/97, check 0, build 0.

## Round 1613 — ApplyKeyScrolling pinned (GameControl.cpp:2506–2523)

Audited 1:1 and pinned the ported-but-untested `applyKeyScrolling` in
`packages/engine/src/core/GUI/GameControl.js` (docblock now marked verified):
vpVector resets to (0,0) each call; SK.LEFT/SK.RIGHT set x as else-if (LEFT wins),
SK.UP/SK.DOWN set y (UP wins), scaled by the "Keyboard Scroll Speed" dictionary
value (default 64); diagonals combine axes. Pinned in
`packages/engine/test/r1613-gamecontrol-keyscroll.test.js` (3 tests); 5 mutants
each killed their test, source restored and re-run green.

Gates: unit 4990/0/312, EE 5087/0/215, demo 5205/0/97, check 0, build 0.

## Round 1614 — ScrollBar steps + Control::SetValue pinned (ScrollBar.cpp:86–102, Control.cpp:119–132)

Audited 1:1 and pinned two ported-but-untested laws: `ScrollBar::scrollBySteps`
(value += steps * stepIncrement, clamped to the value range via SetValue;
scrollUp/scrollDown are ±1) in `packages/engine/src/core/GUI/ScrollBar.js`, and
`Control::setValue` (clamps to [min,max], fires the ValueChange action only when
the clamped value actually changes) in `packages/engine/src/core/GUI/Control.js`
— both docblocks now marked verified. Pinned in
`packages/engine/test/r1614-scrollbar-steps.test.js` (3 tests); 5 mutants each
killed their test, sources restored and re-run green.

Gates: unit 4993/0/312, EE 5090/0/215, demo 5208/0/97, check 0, build 0.

## Round 1615 — TimeStruct ReadGameTimeTable + GetHour + Schedule pinned (Interface.cpp:895–914, Core.cpp:201–260)

Audited 1:1 and pinned the ported-but-untested time laws in
`packages/engine/src/core/Core.js` (docblocks now marked verified):
`TimeStruct::readGameTimeTable` maps the gametime.2da DURATION rows
(ROUND_SECONDS/TURN_SECONDS/ATTACK_ROUND/FADE_*) into the TimeStruct with
round_size = round_sec * defaultTicksPerSec, C++-truncating rounds_per_turn, and
hardcoded hour/day of 300s/24h; `bg2TimeStruct` carries the measured BG2 values
(6s round → 90 ticks, 10 rounds/turn, attack round 100, fades 150/20); `getHour`
wraps unsigned over the day; `schedule` offsets by half an hour (bit 0 =
00:30–01:29). Pinned in `packages/engine/test/r1615-timestruct-schedule.test.js`
(3 tests); 7 mutants each killed their test, source restored and re-run green.

Gates: unit 4996/0/312, EE 5093/0/215, demo 5211/0/97, check 0, build 0.

## Round 1616 — ScrollView laws pinned (ScrollView.cpp:126–202)

Audited 1:1 and pinned the ported-but-untested `ScrollView` methods in
`packages/engine/src/core/GUI/ScrollView.js` (docblocks now marked verified):
`canScroll` (both axes must exceed viewport+delta), `toggleScrollbar` (no-op when
already in state; hide saves the frame dimension in savedSBSize and zeroes it,
show restores it), `updateScrollbars` (vscroll shown when content is taller than
the viewport unless IgnoreEvents, range = overflow, value = -origin.y). Pinned
in `packages/engine/test/r1616-scrollview-laws.test.js` (3 tests); 7 mutants
each killed their test, source restored and re-run green.

Gates: unit 4999/0/312, EE 5096/0/215, demo 5214/0/97, check 0, build 0.

## Round 1617 — ARE song block was read from the wrong record: every area played G3Blank (silence)

Symptom: live boot logged `[MUSImporter] Playing Blank/BlankA...` and no music was
heard. Dug the chain on BG2:EE data: `Map.playAreaSong` (Map.cpp:2222–2281) reads
`SongList[idx]`; upstream `AREImporter::GetSongs` (AREImporter.cpp:483–520) reads the
10 song dwords + day/night main ambients at SongHeader **into the Map**
(`Map::SongList`, `dayAmbients`, `nightAmbients`, Map.h:361–362/:470). The port's
`AREFormat.parseAreEntities` decodes that block onto the **entities** record
(`entities.songs`), but both readers looked at the **header** record:
`importArea` called `getSongs(header.songs)` and `Map` read
`services.area?.songs?.songList` (Map.js:295/:315–322) — always undefined, so every
area fell back to `new Array(10).fill(0)` → songlist.2da row 0 = `G3Blank.MUS` →
`G3Blank.mus` (plName "Blank", single entry "A") → `Playing Blank/BlankA...` →
`music/blank/blanka.acm`, which decodes to 62 s of pure digital silence (peak 0,
verified with `decodeAcm`). So the engine was faithful end-to-end but fed index 0.

Fix (AREImporter.js `importArea`): expose the parsed block on the area header the Map
reads — `if (!header.songs && entities?.songs) header.songs = entities.songs;` — one
line, covers every record shape (boot's `loadArea`, tests). Verified on real EE data:
AR0602 SongList is now `[18,18,0,48,...]` → day/night `MX0602.MUS`, battle `BD1.MUS`
(was all zeros → G3Blank). Pinned in `packages/engine/test/map-music.test.js`
("importArea wires the ARE song block into Map.SongList", asserts `map.SongList` deep-
equals the ARE block and `playAreaSong(0xffff)` switches to `song<dayIdx>.mus`).

Note for live probing: in the browser the AudioContext still needs a user gesture
before any music sounds (known-issues.md, browser autoplay policy) — click once after
boot, then area music starts.

Gates: unit 5003/0/312, EE 5100/0/215, check 0.

## Round 1618 — Record window: EE's padded 2DA signatures warn (upstream-identical); paperdoll RES_BAM probe and NOPORT fallback fixed

Symptom report: opening the Record (GUIREC) window on BG2:EE logged
`Bad signature (DUALCLAS/ALIGNMNT/RACETHAC/STYLBONU/CLASTHAC/STATDESC/THIEFSCL)! Complaining, but not ignoring...`
and the ragdoll/paperdoll slot stayed blank.

- **Warnings are faithful, no code change.** Probed the real EE files: their first
  line is `2DA` + spaces + `V1.0` (e.g. `"2DA                 V1.0\r\n"`). Upstream
  `2DAImporter::Open` only LTrims and then does `line.compare(0, 8, "2DA V1.0")`
  (`2DAImporter.cpp:25–27`), so the exact 8-byte compare fails on the padded form and
  upstream warns and continues (the `return false` is commented out). Our
  `parse2da` mirrors this byte-for-byte and keeps parsing. Recorded the record-window
  resnames in `known-issues.md`'s accepted `Bad signature` row.
- **Ragdoll blank — real bug fixed:** `PaperDoll.js` probed
  `hasResource(doll, 0x1 /* RES_BAM */)`, but `RES_BAM = 0x3E8`
  (`ie_restype.py:12`, `SClassID.IE_BAM_CLASS_ID`); `0x1` is RES_BMP. Paperdoll
  resrefs (e.g. `CHMT2INV`, present as BAM 0x3E8 / PLT 6 in the EE key) therefore
  never matched, so `updatePaperDoll` returned early and the doll never rendered
  (and `getActorPaperDoll`'s fallback mis-logged). Fixed both call sites to
  `SClassID.IE_BAM_CLASS_ID`; pinned in `gui-paperdoll.test.js` (probes 0x3E8 and
  sets the animation). Verified on real EE data: `updatePaperDoll` now sets the
  BAM animation for animId 0x6402 → `CHMT2INV`.
- **Record portrait fallback ported:** upstream `GUIREC.py:125–127` calls
  `Button.SetPicture(pic, "NOPORTMD"|"NOPORTLG")` and `GemRB_Button_SetPicture`
  (`GUIScript.cpp:3371–3401`) substitutes the default sprite when the portrait is
  missing (a null holder still fails `SpriteFromPy`, so the default wins). The port
  passed only the sprite, leaving the slot blank whenever `CopyPortrait` returned
  null (e.g. a quick-start PC with portrait `None`). `updateRecordsWindow` now
  falls back to `NOPORTMD` (BG2/EE non-demo) / `NOPORTLG` via
  `gameData.getAnySprite`, and the EE records test pins the fallback
  (`gui-records.test.js`). Verified end-to-end on EE data with the real
  SDL20VideoDriver headless: the portrait blits into the record window both with a
  real portrait (`MAN2L`, scaled 210x330 → 105x165 by `Button::SetPicture`) and
  with the NOPORTMD fallback (169x261) when the portrait is missing.

## Round 1619 — wave-2 truthfulness sweep fixes (high/med rows; lows V5–V7 + ~20 CHU lows deferred)

All high/med wave-2 audit rows (A1–A8, I1–I9, L1–L5, B1–B10, V1–V4, CHU meds) were
re-verified against the oracle and fixed; pins live in `packages/engine/test/r1619-wave2-fixes.test.js` plus
updated pins (are-writer, itm-decode, r1519, r1364, r1547, gui-cursor, gui-control-window,
gui-windowmanager, time-input, gamecontrol-input). Highlights:

- **ARE layout**: song block is 144 B with the reverb dword at SongHeader+80 and is always
  written; rest header carries the 32-byte name label (228 B block); empty sections write
  offset 0; tile objects round-trip at the writer's 0x6c stride (upstream's own reader
  strides 104 — recorded quirk, the disc format is 108).
- **ITM ext-header**: arrow/xbow/bullet words read at 0x2c–0x30, ProjectileQualifier derived
  (+BOW→BOLT/PROJECTILE hacks), finesse XOR for dagger/shortsword, melee→78 projectile anim.
- **SPL effects** stamped SourceRef/SourceType=2/Primary/Secondary (SPLImporter.cpp:226–230).
- **Game feedback namespace**: `hasFeedback(FT.MISC)` (not GFFlags) gates shareXP and the
  restored LostRep/GotRep displays (Game.cpp:1250, 1394–1398).
- **Audio law**: playSound seam now carries (pos, preset, channel) per AudioPlayback::Play;
  Button ctor sets IE_GUI_BUTTON_SOUND and plays DS_BUTTON_PRESSED/GUI; WindowManager plays
  numeric DS_WINDOW_OPEN/CLOSE; MUS "end" wraps −1→0 via the unsigned cast; anisndex row
  key space-pads ("0x C8"); BufferCache Lookup is const, SetAt evicts once + duplicate no-op.
- **Input**: GameControl cursor +1 frame reads live EventMgr::MouseDown; Window mouse
  dispatch honors eventProxy and the Disabled|IgnoreEvents gate; outside-frame screen events
  are absorbed (Window.cpp:541–545); disabled target absorbs before the drop test (:585–588);
  TextContainer starts/stops native text input on focus/key/text (TextContainer.cpp:818/824/
  848/924); SDL ProcessAxisMotion ported and called from pollEvents; hosts wire
  captureMouse/stopTextInput and reuse the engine's one clock; DOM keycodes derive from the
  unshifted layout key (event.code).
- **GUI windows**: WindowManager empty-stack bail, no modal exception, isScreen routing via
  ScreenPosFromEvent; closeWindow dirties the window that shifted into the erased slot;
  destroyClosedWindows keeps InActionHandler windows; Window flagsChanged Invisible focus
  laws; View isVisible/setFlags laws; CHU label 0x04 center branch, signed Point reads,
  TextEdit Editing/Over backgrounds; Control drag timer keeps its handle; Slider any-button
  law; GUIClasses replace-then-append z-order; ANIMS/Pdolls lookups corrected; GUISTORE
  identify toggle + full close on steal failure; InventoryCommon numeric slot + ground
  double-click; ActionsWindow QSpell border law.
- **Logging (rule 12)**: worldmap/XEquip error()s, store-helper "Store cannot be opened!",
  CharGen table FATALs (logged FATAL without abort in synthetic harnesses — marked
  deviation), stats.ids FATAL, quicksave rename ERROR, GAM/WMP/SAV bad-signature ERRORs,
  PosixFile openRO marked log.
- **Misc**: dialog options reversed once for both sinks; DisplayConstant* SOUND/SPEECH/
  RESOLVE_TAGS flags; armor-level −49 edge; STO stock 0→1 + PST V1.1 tail; case-insensitive
  splspec resref; ieWord/ieByte narrowing casts; IniSpawn hold_selected_point_key.

Deferred (still open in the archive, low severity): V5 GAM PST-dictionary/version-coverage
misc, V6 SaveGameIterator BG1 branch + prune order + numberedSlot first-match, V7 SAV
strictness marking / UseAsLibrary / CRE portrait raw-byte compare / null-extractor GEM_OK,
and the ~20 CHU lows (ScrollBar clamp law, TextArea DIALOGUE_SCROLLS gates, TextContainer
begin/end placement, MessageWindow/MenuWindow/TextScreen/PortraitWindow/GUIOPT/
GUIRECCommon small laws, GUIPortraitCommon rstrip regex, GUICommon date tokens, GUIMG/
GUIPR codepoint sort, GUISTORE placement/steppers/bag teardown, ActionsWindow extras,
StoreSession price-0 floor, CHUImporter guards/case-insensitive winpack compare,
AreaCensus catch logs, Logging INTERNAL messages).

Pre-existing at HEAD (not from this round, verified via stash): two GRB_TEST_DATA=1 demo
failures (boot-scripts thieving self-click, save-pipeline-real INN2616 infiniteSupply
round-trip).

## Round 1620 — deferred wave-2 lows fixed (V5–V7 + CHU lows); residual deviations recorded

The r1619-deferred low-severity rows from the CHU/persistence audits were re-verified
against the oracle and fixed; pins live in `packages/engine/test/r1620-deferred-lows.test.js`
plus updated pins in `gui-control-window.test.js`, `gui-controls.test.js`, and
`save-writing.test.js`. Fixed laws include:

- **GUI core**: `Window.cpp:88/113–115` unconditional `TrySetFocus` (no visibility gate —
  the template scrollbar legitimately takes initial focus); `Window.h:158` dragOrigin is
  `Point(0,0)`; `Window.cpp:668–671` OnMouseLeave routes through the motion path (drag
  dispatch included); `Button` loses its host-only RETURN→DragDropDest override
  (`Control.cpp:326–332` PerformAction is the law); `Slider.cpp:45–47` SetPosition truncates;
  `View.cpp:626–627` negative frame sizes clamp to 0; `View.cpp:67–74` self-proxy allowed;
  `TextArea.cpp:253/:648` DIALOGUE_SCROLLS gates wired to the `dialogueScrolls` seam;
  `TextContainer.cpp:114–115` begin/end declared inside the wrap loop;
  `ScrollBar.cpp:37–40/61–69` raw (possibly negative) pxRange + unguarded Clamp divide;
  `ScrollView.cpp:129` savedSBSize only for template copies; `WindowManager.cpp:629–643`
  empty-stack bail + gameWin zoom scale buffer, `:407–417` dispatch-before-clear of
  trackingWin, `:204–214` orderRelativeTo single-window success, rule-12 logs on the
  closeWindow/focusWindow/presentModalWindow/orderRelativeTo refusals.
- **CHUImporter**: truncated header logs before throwing (rule 12, `CHUImporter.cpp:29–33`);
  progressbar MOS lookups guarded on non-empty (:143/:147) while the slider's MOS/BAM
  lookups are unconditional (:190/:193); only the GUICTRL+frame0 placeholder early-returns
  (:84–86) — an empty image now falls through to the logged "Cannot Load Button Images"
  refusal (:88–93); `LoadWindowPack` compares the pack ref case-insensitively (:481 strnicmp).
- **GUIScripts**: MessageWindow keeps CHU-authored button states (MessageWindow.py:75–78);
  MenuWindow uses GameGetFirstSelectedPC (:237) and SetState(IE_GUI_BUTTON_NORMAL=LOCKED)
  (:270); TextScreen "NONE" loadPic still enters the block and clears the art
  (TextScreen.py:110–112); PortraitWindow creates the IWD HP label (AddHPLabel :231–237),
  shares the module-level DragButton store with GUICommonWindows (:303–329), and floors
  the unsnap centering (Python `//`, :441); GUIPortraitCommon rstrip class excludes `]`
  (:144–147 — the audit's suggested `/[[]ms]+$/` was itself wrong in JS; the correct class
  is `/[[ms]+$/`); GUICommon SetCurrentDateTokens gains the `plural` param and GetRaceRowName
  reads the base IE_RACE (GUICommon.py:256); GUISTORE StoreWindowPlacement resolution law
  (:97–102), 200 ms amount steppers (:1345/:1350), DEF_SOLD on sell (:1132), and the
  Price>0 sell gate (:1693); StoreSession price floors at 1 only when base Price>0
  (GetRealPrice tail); ActionsWindow EnableBorder(0, usedSlot==slot) (:1631/:1637), no
  Pick-mode SELECTED on thieving (:1514–1517), spell-bar arrows at icon indices 0/buttonCount
  with GEM_LEFT/GEM_RIGHT hotkeys (Spellbook.py:255/:257/:351/:353); GUIMG/GUIPR codepoint
  sort; GUIREC base race stat; GUIOPT quit-msg Save gated on the GC view (:492–495) with
  AskAndExit reset on close (:517–525); GUIOPTControls MakeDefault/MakeEscape (:113/:127);
  GUIRECCommon BG1 str_None = -1 (:604).
- **Save/load**: GAMImporter PST `DICTIONARY_GITHZERAI_ HJACKNIR` anomaly
  (GAMImporter.cpp:748–756); SaveGameIterator BG1 BREAKABLE_WEAPONS date/CHAPTER0 branch
  (:56–73) and numberedSlot first-match-break (:592–604, pin updated in save-writing.test.js);
  CREImporter portrait hack compares the raw last byte to 'M' (CREImporter.cpp:2053);
  Interface null saveGameAREExtractor = GEM_OK (:3910–3912 + SaveGameAREExtractor.cpp:18–20)
  and a marked rule-12 log on the -1 ARE-importer path (:3754–3757); SAV stricter-than-
  upstream checks marked as deviations.

Recorded deliberate deviations (kept, not fixed):

- `Window.cpp:201–219` `Focus()` refire on an already-focused window is NOT applied at the
  two press sites (kept `manager.focusWindow`): the refire's GainedFocus side effects break
  the pinned container-interaction harness behavior; deviation recorded here.
- Prune-before-CanSave order (`SaveGameIterator.cpp:588–596`): the port keeps its atomic
  prune+write with rollback and checks CanSave first; observable difference is quicksave
  aging when a save is refused. Pinned in save-writing.test.js.
- `WindowManager::DrawWindows` empty-stack bail applies only to the engine-drawn path; the
  interim host (`gameWindowDrawnExternally`) still needs the HUD/cursor pass with zero windows.
- GAM IWD/BG/GemRB/IWD2 save layouts, the extended PCStats branch and the non-EE 52-B header
  fill remain unported (BG2:EE-first scope); `UseAsLibrary` remains an unsupported seam
  (equivalent under the default false).
- GUISTORE identify-row `SetVarAssoc("Index")` and the bag-window teardown have no port
  mechanism yet (no setVarAssoc, no Bag window); ActionsWindow `SpellRightPressed`
  (spell info window) unbound.
- TextArea ctor assert reads `autoResizeFlags & RESIZE_WIDTH`, which IS upstream's
  `Flags() & RESIZE_WIDTH` (View.h stores autoresize bits in the same word) — verified
  equivalent, no change.

## Round 1621 — wave-3 truthfulness sweep: all verified game-logic divergences fixed and pinned

Eight parallel audit subagents (combat, trading, thieving, scripts/party-AI, music/audio
leaks, inventory, magic, progression, world/exploration) compared the port against the
GemRB oracle function-by-function. Every confirmed divergence was fixed in this round and
pinned headlessly; the full ledger rows are in `found-issues-archive.md` (wave-3 section).
High-severity fixes: `fxEquipItem` now branches on `SLOT_EFFECT_MELEE` (4) not 1
(`FXOpcodes.cpp:3763`, `Interface.h:224`); the ITM ext-header reads arrow/xbow/bullet
qualifiers at 0x32/0x34/0x36 with melee-animation words at 0x2C–0x30
(`ITMImporter.cpp:314–325`); `ProjectileAnimation` is decremented exactly once (in
`importExtHeader`, `SPLImporter.cpp:218–223` — real-disc SPWI112 raw 68 → 67, pinned);
`clearSearchMapFor` uses `MAX_CIRCLE_SIZE` (3, `Interface.h:194`) not `MAX_CIRCLESIZE` (8)
(`PathFinder.cpp:660/686`); looping audio sources are now stopped on drop/re-enqueue
(`hasFinishedPlaying` = `stopped || (!cfg.loop && now >= finishedAt)`, `SDLAudio.cpp:138`;
`AmbientMgr` calls `hardStop()`, `AmbientMgr.cpp:138`). Medium/low fixes span stores
(STO V0.0/V1.1, crap items, buy clamp/floor, mercantile pc, bag refusals), doors/info
points, script actions/triggers (SPDIMNDR, TotalItemCnt actor-only, Range UsePoint/
getClosestApproach, unsigned state/bit compares), `Math.trunc` for negative skill halves,
`Math.imul` wrap in `pcf_hitpoint`, spell cloning on cast (`Interface.cpp:3651/3666`),
BufferCache eviction law (`LRUCache.h:143–158`), FileCache byte budget, and
`Interface.updateMasterScript`/`eventFlagValue` init laws. Gates after the round:
`npm test` 5067/0 · `GRB_TEST_DATA=1 npm test` 5282/0 · `GRB_TEST_EE=1 npm test` 5164/0.

Deliberate deviations / not-ported-by-design, recorded here per rules 1/13:

- **W-2 — self-click keeps Pick mode.** `GameControl.performSelectedAction` passes
  `getMainSelectedActor()` as the checker to `getActorAt` instead of upstream's null
  checker (`GameControl.cpp` travel-region click). Pinned by the boot-scripts real-data
  PickPockets test: clicking the selected PC must not fall through to a move order.
- **W-4 — `Map.addActor` keeps `actor.setSpeed(false)`.** Headless test actors have no
  animation to derive `walkScale` from, so removing it made `walkTo` early-return; kept
  as a stand-in for the animation-driven speed (`Map.cpp` AddActor).
- **L3 — FileCache in-memory budget.** Upstream spills inflated archives to real files
  under CachePath (`FileCache.cpp:20–43`) with no RAM limit; the port has no disk cache,
  so `cacheDirectory` is bounded by a 1 GiB byte budget (FIFO eviction, newest entry
  protected — `BIFImporter.cpp:49–61` does close→openCacheFile, so a single oversized
  BIF, e.g. the demo's ~304 MB data BIF, must survive its own write). Evicted entries
  are transparently re-inflated on next use.
- **L4/L5 — boot resource caches retained.** `createResourceCache` memoizes raw
  BCS/DLG/VVC/PRO bytes per resref and `MusicLoop` holds one fully decoded song
  (~63 MB/track) instead of upstream's chunked streaming; retained for the boot host's
  synchronous read seams, bounded by the session's resource set.
- **IniSpawn I-1..I-5, SPL V2.0 (M5), STORV9.0 (T-01), GUIScript store-export surface
  (T-14)** remain unported: dormant on BG2:EE or later-game milestones (IWD2/PST), where
  they will be ported with their game's data path.

## Round 1622 — wave-4 full-project audit: 140 verified findings, fixes + pins + live music fix (commit 053f76f8)

Ten parallel audit subagents (host/platform, video/sprites, importers A: ARE/WED/WMP/GAM/SAV,
importers B: DLG/EFF/PRO/tables/KEY/BIF/streams/codecs, FX opcodes 0x00–0x80 and 0x81–0x1FF,
dialog/journal, actor stats/classes, game core, GUI controls/windows/CHU) compared the port
against the GemRB oracle function-by-function. Consolidated ledger:
`grb-tmp/all-audit-findings.md` (gitignored); report: `docs/engine/archive/audits/audit-wave4-report.md`;
per-finding rows: `found-issues-archive.md` wave-4 section. New pins:
`packages/engine/test/r1622-wave4-lows.test.js` (12 pins: 2DA read-line/explode laws, IDS
base-0 + exact valueOf, Actor negative-stat guard, Game unsigned guards, PCStatStruct
ieWordSigned header, IniSpawn parsePointDef, KeyMap raw-val/LTrim, MapReverb
case-insensitive profile, WAV case-insensitive RIFF) plus 21 updated pin files.

High/medium fixes this round include: ARE info-point dialog fields read at 0xAC–0xC4 and the
BG2 V1.0 door record (32 B linkedInfo, nameStrRef@188/dialog@192) per `AREImporter.cpp:597–612,
874–890`; BMP 32-bit BI_RGB channel order per the default masks (`BMPImporter.cpp:87–93,145–152`),
16-bit accepted as transparent, V3/V5 alpha `||255` dropped; PVRZ big-endian u64 field;
WED polygon rect words unsigned; TIS AR1700 corner re-trigger; BAM FLT count / Animation
frameIdx / BAMFont chr `& 0xffff` wraps; 2DAImporter rewritten to the oracle ReadLine/Explode
laws (`DataStream.cpp:107–145`, `String.h:122–156`); IDS base-0 `strtosigned` values and exact
`GetValue` scan (`IDSImporter.cpp:36–43`); EFF/PRO/DLG readResRef = `ReadRTrimString` (no
case change); DLG OOB text-table entries read as null instead of throwing; TLK `count >=
OVERRIDE_START` fails Open; FileStream negative-seek guard; ZLibManager seeks back
unconsumed input at `Z_STREAM_END`; KEY `addCBF` replaces any last extension; WAV RIFF
strnicmp; BIF tileIndex key mask `0xFC000`; `Game.setReputation` default `min = 10` with
ieDword wrap (`Game.h:426`); unsigned guards in `isBeastKnown`/`setBeastKnown`/`getFormation`/
`getSymbol`/`delSymbol` (`Game.h:386–406`); case-insensitive symbol/map compares
(`MapReverb.cpp:85–90`); KeyMap raw-value empty check before LTrim with the `" \n\t\r"` trim
set (`KeyMap.cpp:52–54`); IniSpawn explode/sscanf/point laws; Actor negative StatIndex guards
(`Actor.cpp:451–460`); PCStatStruct header sign-extension (`PCStatStruct.cpp:167–178`);
FX handlers FA-2..FA-7 / FB-11..FB-16 (sparkle NOT_APPLIED, HandleBonus AC, `(P1-1)>>>0`,
message colors, force-surge stat, `getEffect(Resource,-1,Pos)` 3-arg seam, playsound preset,
petrified NOT_APPLIED, RED message sites, `resRefEquals` compares); GUI G-8..G-28 (EventMgr
trunc averaging, Button LOWERCASE-first, Control bindDictVariable range law, ScrollBar clamp,
TextArea frame/update law, Slider dict/step/clip, TextEdit size_t underflow, WindowManager
debug overlay + TooltipTime guard, Window key delivery/focus/mouse-leave/trackControls,
GameControl setScreenFlags return, GUIScriptInterface getViews order, CHU linked scrollbar
subview); DialogHandler speaker color + trailing "\n" (`DialogHandler.cpp:365–367,435`) and
the EF_PORTRAIT drop now logged in boot.js (rule 12).

Live bug fixed: the AR0601 BF1 combat-music race (tracks cycling every ~0.2 s) was
root-caused to `createMusicStream.hasProcessed()` in `platform-web/src/audio.js` returning
true while paused with zero processed frames, so `MusicLoop.tick` fired `playNext` before
any audio played. Now `!paused && processed > 0`; headless repro with the real bf1.mus +
real ACM decode shows 0 spurious playNext (old law stormed at 65/4 s).

Host fixes: boot teardown now also disposes the gamelog resize listener and the
grb-toggle-log listener is signal-bound (H-1/H-12); `eng.video` exposed on the boot result
(H-2); `playSound`/`playMusic` reserved-handle stop race closed with a `cancelled` set (H-3);
`audio.resume()` failure logged (H-4); platform-node write refusals log via an injected
`log` hook (H-5); OPFS cache/save background failures log via the hook (H-6, wired to
mainLogger as `FileCache`); the "TEMP probe" per-frame tree walk deleted from pixi-video
flush() (H-7); http-filesystem `exists()` uses HEAD and `fileCache` is byte-bounded with
oldest-first eviction (H-8); video.js setClip save/restore paired via a depth counter (H-9);
rule-14 prose leaks reworded to "the host" and `scripts/engine-purity.mjs` PROSE list extended
with WebAudio/ImageData (H-10, purity now 0/0 with the new terms); dead `liveBitmaps` set
removed (H-11); webglcontextlost listeners named + replaceable + preventDefault (H-14);
platform-interface.md audio/input contract updated (H-13).

Memory-hunt conclusion (owner: don't chase unless huge): base commit b1a9741d under the 1 GB
cap also OOMs on `boot-scripts.test.js` with `GRB_TEST_DATA=1` (needs >1536 MB, passes at
2048); heap snapshots show ~8.5 MB/boot engine-graph retention plus the module-global
FileCache holding the ~304 MB demo BIF (bounded 1 GiB budget, cleared per boot at
boot.js:1496 unless KeepCache). Not a wave-4 regression and not "really huge" — the WebAudio
seam items L1–L8/F2–F4 stay deferred; gate runs use `node --max-old-space-size=4096 --test
--test-concurrency=1` (single test process per the owner's 2026-11-30 directive) and the
rule-19 1 GB cap stays for ordinary invocations.

Recorded deviations kept deliberately: WindowManager empty-stack bail stays
`windows.length === 0 && !this.gameWin` (oracle bails on empty alone, but the headless host
dispatches to gameWin with an empty stack — G-19); `Window.focus` direct `focusWindow` call
kept (G-5a); ARE tile-object writer keeps the 0x6c stride vs the reader's 0x68 (upstream
writer/reader asymmetry, IA-3). Deferred (not BG2:EE-reachable or dormant): IA-5/7/8/9/10,
GC-10 IniSpawn INI ctor, ST-3 MAXIMUM_VALUES runtime mutation, ST-6 proficiency
FIRST_LEVEL/multiclass, ST-10 avatars 2DA edges, FA-6 iwd2 power-word stun (logged no-op),
FB-17 PST src-list, V-12 PNG decode, H-13 doc-only, L1–L8/F2–F4 host memory items.

Gates after the round: `npm test` (1 GB cap, concurrency 1) 5268/0 fail;
`GRB_TEST_EE=1` 5268/0 fail; `GRB_TEST_DATA=1` (4096 MB cap, concurrency 1) green.

## Round 1623 — test-process memory: three real leaks/blowups fixed, test concurrency capped at 4 (2026-11-30)

Owner report: the Node test run reached 6–15 GB. The r1622 "not huge" memory conclusion above
was wrong; heap snapshots (`grb-tmp/retainers.mjs`, shortest GC-root path) found:

1. **Static `ScriptEngine.GUIDict` kept every previous boot alive.** The registry is a process
   static (`ScriptEngine.cpp:9`); upstream empties it when the old Interface's views die
   (`~View` → `ClearScriptingRefs`, `View.cpp:920–932`). The port never tore views down, so the
   previous boot's `GameControl` stayed registered (`ViewScriptingRef → GameControl → services
closure → Game`), retaining the whole Game/Map/Actor graph (~120 MB heap per boot with an
   area loaded), and the new boot's GameControl registration was _refused_ (correctness bug
   too). `bootEngine` now clears `GUIDict` alongside `resetDictionaries()` — the same
   fresh-Interface harness seam. Repeated boots are now flat (~155 MB heap).
2. **`nodeCompression.inflateSyncInfo` binary search.** To learn the consumed input
   (ZLibManager seek-back at `Z_STREAM_END`) it re-inflated every chunk ~log2(n) times, each
   allocating a full output buffer — the dominant RSS/CPU cost of a boot (1 boot: 11.5 s /
   2 GB peak). Node's zlib reports consumed input directly (`inflateSync(buf, {info:true})
.engine.bytesWritten`, stops at stream end); one inflate per chunk now (3 boots: 3.2 s /
   1.1 GB peak).
3. **BIFC cache stream doubling + copy.** `CacheFileStream` grew by doubling and `close()`
   sliced a copy, so a ~300 MB decompressed BIF held up to ~2.5× its size transiently.
   `decompressBIFC` now `reserve()`s `unCompBifSize` (read at `BIFImporter.cpp:30`) and an
   exact-size buffer is committed without a copy. Port addition at the in-memory CachePath
   seam (upstream writes a real file).

Result: every real-data test file passes under the rule-19 1 GB heap cap (boot-scripts
previously needed >1.5 GB); heaviest files peak at 0.6–1.6 GB RSS (were 3–5 GB). The npm
`test`/`test:verbose` scripts now pass `--test-concurrency=4` (default was cores−1 = 9 heavy
children at once); `GRB_TEST_DATA=1 npm test` peaks at ~3.8 GB total tree RSS in ~76 s.
Pins: `packages/engine/test/r1623-test-memory.test.js`. Also fixed the stale
`platform-web/test/audio.test.js` pin that still expected r1622's removed
`hasProcessed() === true` before the first feed.

## Round 1622b — memory hunt result + deferred wave-4 fixes (ST-3, ST-6, GC-10, FA-1 rest)

Memory hunt (owner: "find out where the leak is", 2 GB cap directive): instrumented
`node --test` with `grb-tmp/test-memory-guard.mjs` (per-test heap/RSS diagnostics +
2 GiB RSS guard with heap snapshot) and scanned every test file in its own process
(`grb-tmp/scan-test-mem.sh`, report `docs/engine/test-memory-report.md`). 13 multi-boot
real-disc files peaked 2–5 GB in one process; heap-snapshot retainer analysis showed
~2.1 GB of ArrayBuffers retained across boots (decoded TIS/PVRZ pages + raw resource
bytes in the per-boot resource cache). Fix: `createResourceCache` gained `dispose()` and
`bootEngine` now disposes the previous boot's cache when a new boot starts in the same
process (`activeResourceCache` in boot.js — upstream's one-Interface-per-process law).
Result: full `GRB_TEST_DATA=1` gate passes with `--test-concurrency=1` at
`--max-old-space-size=2048` (5275 tests, 0 fail). All gate runs now use one test process
at a time per the owner's 2026-11-30 directive (parallel 4 GB children were the 14 GB
sighting). The remaining ~1 GB node-internal WritableState buffering is console-output
backpressure in the runner, not an engine leak; engine-side caches (FileCache 1 GiB
budget, RCCache, resource cache) are bounded and now also released on re-boot.

Deferred wave-4 rows fixed this round:

- ST-3: `applyMaximumValues({maximumAbility, reverseToHit})` in Actor.js applies the
  InitActorTables clamp mutation (Actor.cpp:1772–1781), called from boot.js with the
  `MaximumAbility` config and `GFFlags.REVERSE_TOHIT`.
- ST-6: `prepareLevelUpActor` profPoints now implements the full LUProfsSelection.py:184–218
  law — FIRST_LEVEL grant when sum(level1)==0 (chargen/dual), multiclass best-rate class,
  dual IsDualSwap ProfIndex=1.
- GC-10: IniSpawn constructor ports the INI load (IniSpawn.cpp:52–120): `openIni` seam,
  nameless destare/point/partyarea/partypoint/state (default 36), namelessvar/locals,
  spawn_main enter/exit/events via readSpawnEntry, `initialSpawn()` behind a service flag;
  `detail_level` from the dictionary default 0.
- FA-1 remaining sites: fxBriefRGB (0x32) and fxRevealMagic (0x78) now pass
  `Color.fromBGRA(fx.Parameter1)` like the oracle (FXOpcodes.cpp:2497,6369); the fxopcodes
  "default blue" pin updated to the Color law.

Gates: unit (1 GB, concurrency 1) 5275/0; GRB_TEST_EE=1 (2 GB) 5275/0; GRB_TEST_DATA=1
(2 GB) 5275/0; `npm run check` clean; `npm run build:web` ok.

## Round 1622c — FA-6 power-word stun ported inline; ST-10 avatar table laws

- FA-6: `power_word_stun_iwd2` is now ported inline in handlers.js
  (FXOpcodes.cpp:2377–2400 — HP-tiered stun duration, STATE_STUNNED, IE_HELD,
  STUN_IWD icon) and `fxSetStun` calls it directly for `Parameter2==2 && FirstApply`;
  the never-injected `ctx.powerWordStunIwd2` delegate is gone. Pinned in
  fxopcodes.test.js (APPLIED + state/icon/Parameter2=0/ABSOLUTE, and hp>150 →
  NOT_APPLIED).
- ST-10: `parseAvatarTables` now follows CharAnimations.cpp:57–115 — row-name junk →
  animId 0 (row kept, not skipped), missing cells read the table default (`*`),
  AnimationType/CircleSize clamped `& 0xff` (QueryFieldUnsigned<ieByte>), and bloodclr
  `rmax` defaults to 0xffff. Pinned in r1622-wave4-lows.test.js.

Gates: unit (1 GB) 5277/0; GRB_TEST_EE=1 (2 GB) 5277/0; GRB_TEST_DATA=1 (2 GB) 5277/0;
check clean; build:web ok.

## Round 1622d — IA-8 two-file world maps, IA-10 implicit area-anim background

- IA-8: `parseWmp` accepts an optional second WMAPV1.0 source (`bytes2`/`name2`);
  its maps merge after the first file's (WMPImporter.cpp:17–60,64–85).
- IA-10: area animations apply the IMPLICIT_AREAANIM_BACKGROUND load adjustment
  (`height += ANI_PRI_BACKGROUND`, `flags |= NoWall`, AREImporter.cpp:1197–1200).

Gates: unit (1 GB) 5277/0; GRB_TEST_EE=1 (2 GB) 5277/0; GRB_TEST_DATA=1 (2 GB) 5277/0;
check clean; build:web ok.

## Round 1623 — DOM removed from the game view (top debug bar only); wave-5 audit fixes (WorldMap D1/D2, Scriptable F1, GAM bestiary)

Owner directive 2026-11-30: no DOM/CSS in game rendering — the game view is the engine's
canvas (WindowManager/CHU), DOM stays only in the top debug bar. Removed the in-stage
overlays: `#combatlog` (gamelog.js), `#worldinfo`, `#gameui` (gameui.jsx Preact loot/action
bar) and gameui.css; deleted `apps/game/ui/gamelog.js` + `gameui.jsx` + `gameui.css`.
Game log lines and world-travel info now go to the dev-console logger (debug bar Log tab;
`grb-toggle-log` opens it). Loot/store/dialog are engine-drawn CHU windows as before.

Wave-5 audit fixes (reports in grb-tmp/audit-{worldmap,missing-scriptable,cre,saveload,audio2,missing-map,missing-vvc-links,missing-guiscripts}.md):

- WorldMap D1: getEncounterLink now starts from the flexible-aware (non-const) GetArea law
  (WorldMap.cpp:361–366); getAreaIndex keeps the const law for GetDistance. D2: DistanceScale*4
  sums wrap `>>> 0` (WorldMap.cpp:296–297, GUIScript.cpp:2905/2920).
- Scriptable F1: AuraPolluted emits the AuraCleansed feedback under FT_STATES
  (Scriptable.cpp:1634–1637).
- GAM bestiary block (SL-2): parseGam reads BESTIARY_SIZE bytes after the familiar table
  when GetBeastsINI (GAMImporter.cpp:281–288); serializeGam writes beasts inside the
  familiar block (PST: bestiary only, :1164–1182); game.beasts persisted both ways.

Gates: unit (1 GB, concurrency 1) 5277/0; GRB_TEST_EE=1 (2 GB) 5277/0; GRB_TEST_DATA=1
(2 GB) 5277/0; check clean; build:web ok.
