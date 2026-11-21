# Design decision log

[Archive through round 373](archive/decisions-through-round-373.md),
[rounds 374–573](archive/decisions-rounds-374-573.md),
[rounds 574–823](archive/decisions-rounds-574-823.md) and
[rounds 824–893](archive/decisions-rounds-824-893.md) and
[rounds 894–937 and early core absorption](archive/decisions-rounds-894-937-and-core-absorption.md), [early boot](archive/decisions-early-boot.md) and
[2026-11-17 to 2026-11-18](archive/decisions-2026-11-17-to-18.md) and
[2026-11-19](archive/decisions-2026-11-19.md) and
[2026-11-20 drawing and early parity sweeps](archive/decisions-2026-11-20-drawing-and-parity.md) and
[2026-11-20 action and level parity](archive/decisions-2026-11-20-action-and-level-parity.md) and
[2026-11-21 early parity](archive/decisions-2026-11-21-early-parity.md) and
[2026-11-21 party, actors and GUI](archive/decisions-2026-11-21-party-and-gui.md) and
[2026-11-21 inventory and actor rules](archive/decisions-2026-11-21-inventory-and-actor-rules.md) preserve the earlier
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

## 2026-11-21 — Fatigue, weapon-slot and portrait-icon constants

- UpdateFatigue passed an unset `statConFatigue` as the hpconbon column. GetConstitutionBonus then
  returned undefined, and the `>=` compare zeroed IE_FATIGUE on every check. It now uses
  STAT_CON_FATIGUE 4 (Interface.h:208; Actor.cpp:3194–3205).
- The weapon test passed `slotWeapon ?? 1` (SLOT_HELM) to CheckItemType. It now passes
  SLOT_WEAPON 256 (Inventory.h:48).
- The quiver check compared with an unset `slotEffectMissile`. It now uses SLOT_EFFECT_MISSILE 5
  (Interface.h:225).
- Portrait icons PI::DRUNK, PI::FATIGUE and PI::PROJIMAGE (opcode_params.h:210+) came from unset
  services and so were never shown.

## 2026-11-21 — Action bar rows, DefaultButtons and the static CFGCache fields

- InitButtons read unset `guibTDefaults`/`otherGUIButtons`, so every PC's QSlots stayed at the
  uninitialized 0xff marker.
- Now ported:
  - The qslots.2da/qslot2.2da pass of InitActorTables (Actor.cpp:1837–1864), as
    `loadActionButtonTables`.
  - The static `DefaultButtons` row (:166–168).
  - `GUIBT_COUNT = MAX_QSLOTS + 3`; the old code used `services.guibTCount ?? 32`.
- Demo check on AR0703, against qslots.2da: the fighter gets weapons 1–4 + Defend, the mage quick
  spells + Cast, and the cleric Turn + quick spells.
- `setFistStat` and `setDefaultActions` wrote into the memoised per-instance `svc()` object. They now
  write GemRB's static CFGCache (`fistStat` default IE_CLASS, `qSlotTranslation`, Actor.cpp:110–114)
  and the static DefaultButtons.
- SetupFist's `getBase(svc().fistStat)` used to read `BaseStats[undefined]`.
- Tests are rewritten for the static model and restore the shared state afterwards.

## 2026-11-21 — FX handler context: cutscene mode, spell-ability die, monk level

- `buildFxOpcodes` fills its `ctx` with fallbacks, and boot's `fxctx` never overrode three of them,
  so the live game ran on constants:
  - `inCutSceneMode: () => false`. The six upstream `core->InCutSceneMode()` checks (FXOpcodes.cpp:1499,
    2402, 4097, 5324, 6083, 6727) never fired. They include MovementRateModifier's cutscene no-op and
    the kill opcode's no-XP-in-cutscenes rule. Now `gameControl.inCutSceneMode()`.
  - `getSpellAbilityDie: () => 6`. Now `gamedata->GetSpellAbilityDie` (:1532, 2347, 2369).
  - `getMonkLevel: () => 0`. Diamond Soul now reads `target->GetMonkLevel()` (:5177).
- Checked live and fine: the Map/Game/Scriptable/Inventory constant service reads. They are
  test-only overrides with upstream fallbacks (RAND, MISC07, RandomFlip default, the documented
  cover-anims product call), or audio/video seams.

## 2026-11-21 — Op 17 special heals and resurrect bit; Seven Eyes spellbook removal

- `fx_current_hp_modifier`'s special heal types went through an unset `ctx.getSpecialHealAmount`,
  so they healed 0:
  - lay on hands (IE_LAYONHANDSAMOUNT);
  - wholeness of body (monk level ×2);
  - Lathander's renewal (cleric level ×2).
    GetSpecialHealAmount (FXOpcodes.cpp:1592–1607) is now ported.
- The 0x10000 resurrect bit went through an unset `ctx.resurrect`. It now calls the already-ported
  `resurrectCore` (Resurrect, :942–953, :1613).
- The Seven Eyes preludes went through an unset `ctx.spellbookRemoveSpell` and so never removed the
  eye spell. They now call `target.spellbook.removeSpell(SevenEyes[…])` (:1161, 1424, 1878, 1930).
- The unused fallbacks `resurrect`, `getSpecialHealAmount` and `spellbookRemoveSpell` are dropped
  from `buildFxOpcodes`.

## 2026-11-21 — Spellbook bonus spells and NoClone through gamedata; script runtime audit

- `Spellbook.bonusSpells` read an unset `services.getBonusSpells`, so priests never got
  Wisdom-based bonus slots. `copyFrom`'s NoClone check read an unset `getSpecialSpell`. Both now
  call `gameData` as upstream does: gamedata->GetBonusSpells (Spellbook.cpp:662) and
  GetSpecialSpell (:80).
- Demo check on AR0703: the level-7, WIS 17 cleric goes from 3/3/2/1 priest slots to 5/5/3/1
  (mxsplwis +2/+2/+1).
- Audited the script runtime live. Every optional `runtime.X?.()` hook used by
  ActionLinks/Triggers/GSUtils is provided except GUIScript, music, movie and debug seams
  (OpenTravelWindow, SetNextScript("QuitGame"), playlists, PlayMovie, the PST bestiary). Those
  belong to the GUI milestone.
- Not changed: `FindSpellType` is IWD2-only (CREImporter, Spellbook.cpp:476).
- GameData.modifyColor, used by the SetTextColor action (Actions.cpp:3757–3763), named the color
  through an unset `getColorName` hook. Every override was stored under "". Boot now gives it
  displaymsg.getColorName (GameData.cpp:573–576), and the demo check shows no "" key.
- GameData.getFactoryResource's hook has no callers (maps use the cache's BAM factory directly).
- Projectile.addTrail (Projectile.cpp:650–680) asked an unset `services.getVEFObject`, so no
  projectile trail ever spawned. Projectile services now forward to GameData.getVEFObject (:652).
  Demo check: a trail VVC spawns, with duration 12. The Projectile's own optional calls
  (setupWall, getSmokeAnim, setFrames, …) all resolve to existing methods.

## 2026-11-21 — WindowManager routes CHU preview input

- EventMgr forwards preview keys and mouse events to WindowManager. The
  manager picks the focused or hit window, honors modal and disabled
  barriers, and keeps the original press window through motion and final
  release. It converts screen points before dispatching to each window
  (`WindowManager.cpp:334–474`, `Window.cpp:326–339,388–399`).
- Relative ordering uses the requested neighbor. Closing or moving a
  tracked window out of the front position clears its capture
  (`WindowManager.cpp:196–239,260–298`). The world still uses its existing
  GameControl input path.

## 2026-11-21 — CHU Records Information action

- The Records Information button now opens the authored `GUIREC` window 4.
  Its labels read live PCStats, the party totals, the class tables, and TLK
  time and favorite names. Done and Escape return to Records
  (`GUIScripts/GUIREC.py:31–74,666–769`, `GUIScripts/GUICommon.py:263–431,682–722`).
- The CHU preview projects the modal captions and accessible buttons as
  DOM text over a canvas in the same layer, above the interim HUD and combat
  log. Mouse down changes the BAM state and a
  tracked primary release dispatches the default action. Lost capture
  clears the press. Biography is disabled pending its GUI script
  (`Button.cpp:315–335,460–505`, `Control.cpp:271–294`,
  `Window.cpp:403–419`, `WindowManager.cpp:691–707`).

## 2026-11-21 — CHU Biography and CRE verbal references

- Records Information now opens the BG2 Biography modal and displays the
  selected actor's TLK entry from CRE slot 74. The importer restores the
  whole verbal table, and new BG2 characters use the standard biography
  (`GUIScripts/GUIRECCommon.py:25–28,402–417`, `CREImporter.cpp:1339–1342`,
  `GUIScripts/bg2/CharGenEnd.py:103–110`). Saved custom biographies still
  need auxiliary TLK support.
- Window follows GemRB's default destroy-on-close and DisplayModal path
  (`Window.cpp:18–26,32–50,73–77`). The browser restores focus at each
  level of the modal stack and includes scrollable text and scrollbars
  in keyboard navigation.

## 2026-11-21 — Read save-local strings from SAV

- `TlkOverride` reads the classic TOH index and follows the TOT segment
  chain on demand (`TlkOverride.cpp:19–47,56–108,251–285`). A malformed
  replacement leaves the current string table installed. Invalid offsets
  or loops affect only the damaged entry.
- GemRB's source covers the classic pair. For EE's combined TOH use
  NearInfinity's UTF-8 decoder (`StringEntry2.java:31–42`) where IESDP
  describes ASCII. The engine reads the SAV entries in memory at the
  equivalent of `Interface.cpp:2595–2611`. Saved-world loading can call this
  stage when it replaces the world.

## 2026-11-21 — Boot a native BG2 saved campaign

- The GAM importer restores the party and NPC rosters, selection, PCStats
  and quick slots. The save's viewed party member picks the starting area.
  The clock and rosters are restored before item expiry
  (`GAMImporter.cpp:158–200,309–318,336–356,423–452,459–532`).
- Before publishing the save, boot checks the starting ARE, world map and
  auxiliary talk table. A lazy SAV source provides saved ARE, STO and WMP
  bytes through the resource search in place of GemRB's on-disk CachePath.
  Classic BG2 takes the slot's loose WMP. EE resolves the archive WMP
  (`Interface.cpp:2507–2611`, `SAVImporter.cpp:44–55`,
  `SaveGameAREExtractor.cpp:98–127`).
- The browser accepts a relative slot path in its startup URL and enters the
  saved area without moving or reselecting the party. The development file
  mount decodes URL escapes so native slot names containing spaces resolve.
  Full save-menu and save-writing support remain pending.

## 2026-11-21 — Saved-game viewport and Enhanced Edition GAM header

- Save startup follows EnterGame: consolidate the party, enter the first
  selected PC's map with the usual slot-1 fallback, center through
  ChangeMap, then restore the scale (`Interface.cpp:864–876,3573–3594`,
  `GameControl.cpp:2726–2764,2902–2913`). GemRB keeps the GAM per-PC view
  coordinates in its ignored fields for round trips (`GAMImporter.cpp:497,873`).
- With the EE feature flag, the GAM codec decodes and writes its 52-byte
  header suffix. The live game restores zoom, encounter area and entrance,
  world map and campaign identifiers, and familiar owner. Persisted zero
  becomes the live 100% scale (`GAMImporter.cpp:146–155,838–846`).

## 2026-11-21 — Authored BG2 Load menu

- `SaveGameIterator` lists `save/` slots read-only: names match
  `SaveGameIterator.h:16`; classic slots need the BMP preview and every world
  map, EE only the preview (`SaveGameIterator.cpp:213–305`). Game dates follow
  `ParseGameDate` (`SaveGameIterator.cpp:42–50,74–110`). The read-only mount
  cannot create a missing `save/` folder, so it lists nothing.
- `GUILOAD` binds the four authored rows, the scrollbar and the GUIOPT
  window 4 confirmation (`GUILOAD.py:22–150`). Delete stays disabled while the
  mount is read-only. The window's event proxy takes wheel events, one row
  per notch, because ScrollBar is not per-pixel scrollable
  (`View.cpp:749–770`, `ScrollBar.cpp:211–221`).
- `Button.SetPicture` scales oversized pictures down to the button width and
  draws them centered (`Button.cpp:154–181,598–614`).
- The browser reloads into the chosen slot with the same game source. Pending:
  the mouse-scroll-speed scaling for larger wheel deltas, deleting slots and
  saving.

## 2026-11-21 — Derived mouse scroll speed

- `GetMouseScrollSpeed` is not the raw "Mouse Scroll Speed" variable.
  `Interface::Main` sets `(speed + 1) * 2`, then replaces it with
  `max(1080 * speed / 36 / fps, 1) * 2` using the display refresh rate when
  `CapFPS` is 0, or the cap when it is at least 30 (`Interface.cpp:996–1013,
3541–3549`). Edge scrolling therefore moves the same distance per second at
  any refresh rate. The previous raw value scrolled twice as fast at 120 Hz.
- Browsers have no refresh-rate API. The web video reports the median of 31
  animation-frame intervals through `Video.getDisplayRefreshRate`
  (`Video.h:137`, `SDL20Video.cpp:252`). Since that measurement finishes after
  boot, the engine derives the step on each read instead of fixing it once
  in Main. Until it finishes, GemRB's unknown-refresh fallback applies.

## 2026-11-21 — Mouse-wheel speed scaling

- SDL multiplies each wheel click by `GetMouseScrollSpeed` unless the device
  reports pixels (`SDL20Video.cpp:919–938`). The browser hosts treat each DOM
  wheel event as one click and apply the same multiplier.
- `View::MouseWheelScroll` divides the delta by the speed, keeping at least one
  step, when the receiver (the event proxy, if set) is not per-pixel
  scrollable; only ScrollBar opts out (`View.cpp:749–770`, `View.h:123`,
  `ScrollBar.h:91`). Per HandleEvent, the scaled delta goes to the proxy or,
  when unhandled, bubbles to the parent (`View.cpp:673–684`). The speed
  reaches the GUI through a `WindowManager` service in place of `core`.

## 2026-11-21 — BG2EE boot log triage (AR0701)

- Boot no longer preloads every `class2kits` clab table. Reads are now
  synchronous, so the warm-up had become an eager copy of what
  `ApplyClab_internal` does lazily (`Actor.cpp:586–589`). It also logged EE
  multiclass cells such as `FI01,PR01`, which GemRB never loads because
  `ApplyClab2MC` applies each base class's clab (`Actor.cpp:760–784`).
- An empty IDS resource is an empty table, because `IDSImporter::Open` accepts
  an empty stream. GemRB's `unhardcoded/bg2ee/gemtrig.ids` is empty and
  shadows the shared copy, so BG2EE applies no gemtrig overrides and
  `NextTriggerObjectID` stays 0 (`GameScript.cpp:1590–1612`). The boot
  fallback to the shared table now applies only when the resource is missing.
- Messages left in place because GemRB prints them for the same data:
  missing KB* scripts, the `CLABMA0x` and `CHMB1` tables, the `SPCONEFI` PRO,
  and the `RNDMAG03` random item. `RANDITEM.2da` maps `RNDMAG` to
  `RNDMAGIC.2da`, which defines only two rows (`Interface.cpp:3158–3219,3427`).

## 2026-11-21 — Ledger refresh and next targets (round 976)

- The ledger round is now 976. TlkOverride is assessed at 55% (.cpp) and 50%
  (.h): the read side is ported and the mutation API is pending. No must-port
  partial file is left unassessed.
- The `core-mirror-gemrb` pending item is closed because `@grb/core` was
  absorbed and deleted (`core-absorption-audit.md`).
- Curated entries now point at the archived web-UI and e2e files, the retired
  BinaryReader's replacement (DataStream and `streams.test.js`) and the engine
  tests that replaced `apps/game/anim.test.js`. The hygiene checker keeps the
  `_archive_/` prefix when it extracts paths.
- New queue items: `save-writing` (P0), `verify-unchecked-live`,
  `interface-hub-slices` and `gsutils-gamescript-h` (P1). The rationale is in
  `boot-plan.md` § "Coverage quality" and "Next moves".

## 2026-11-21 — Save writing foundations (round 977)

- The filesystem contract gains an optional sync write seam (`makeDirectorySync`,
  `writeFileSync`, `unlinkSync`, `removeDirectorySync`). VFS ports `MakeDirectory`,
  `MakeDirectories`, `DelTree`, `UnlinkFile` and `RemoveDirectory` over it
  (`VFS.cpp:439–498,637–655`). A host without the seam stays read-only, as the
  original data folder is.
- `PosixFile` `OpenNew`/`OpenRW` buffer the file like stdio and `fclose` flushes
  the whole file through `writeFileSync`. `OpenNew` creates the empty file
  immediately, as `fopen "wb"` does. One whole-file write per close is the
  thinnest seam that works for both Node and a future OPFS host.
- `BMPWriter` is ported (`BMPWriter.cpp:16–51`) for save previews and portraits.
  Its output matches `BMPImporter` input byte for byte.
- `SaveGameIterator` gains `CreateSaveGame` for a named slot, `CreateSavePath`,
  `DeleteSaveGame` and `DoSaveGame` (`SaveGameIterator.cpp:385–446,547–714`). The
  live-state writers DoSaveGame calls (SwapoutArea, SaveAllStores, WriteWorldMap,
  CompressSave, WriteGame) are injected, and boot does not wire them yet. The ledger
  had marked `SaveGameIterator.cpp` as a 100% seam; it is now a 60% port.

## 2026-11-21 — Live GAM writing (round 978)

- `exportGame` is the live-state half of `GAMImporter::PutGame`. It reads the
  header fields, each actor's GAM record (selection, party order, position, the
  view position from `Pos` minus half the 640×480 screen, modal state, `PCStats`
  quick slots and statistics) and the locals, journal, familiars and saved/plane
  locations (`GAMImporter.cpp:568–1249`). `serializeGam` keeps the byte layout,
  so there is still one GAM writer. `putGame` writes BG2/ToB only and refuses
  the other layouts. `Interface.writeGame` creates `<GameName>.gam`
  (`Interface.cpp:3821–3845`).
- The GAM name is written only when the actor's long strref is invalid, as
  BG1/BG2 do (`GAMImporter.cpp:959–968`). GemRB keeps one `LongStrRef`; ours
  splits the CRE value into `creLongStrRef`, so the writer reads both.
- Import now sets `game.version` from the GAM signature, following `LoadGame`
  with the default `SaveAsOriginal = 1` (`GAMImporter.cpp:70–80`). Without it a
  loaded BG2 game would have saved in GemRB's extended layout.
- A loaded game writes back byte for byte. An empty first quick-weapon slot is
  refilled on load by `SetPersistent` (`Actor.cpp:5770–5774`), as in GemRB, so
  such slots do not round-trip unchanged.
- Embedded CREs still come from an injected actor manager. Next is
  `CREImporter::PutActor`, the live actor → CRE writer.

## 2026-11-21 — Live CRE writing and import fixes (round 979)

- `exportCreature` is the live-state half of `CREImporter::PutActor` for BG1 and
  BG2 (`CREImporter.cpp:1817–2312,2433–2588,2625–2786`), and `serializeCre`
  keeps the layout. It covers:
  - HP without the constitution bonus, and APR folded back to the stored byte;
  - every spell page the book holds, with BG1's priest wisdom bonus;
  - items in slottype `SAVEORDER`, so the cloak moves, with flags masked as
    BG1/BG2 store them;
  - saved effects as V2 records (`PutEffectV2`, `EFFImporter.cpp:197–284`), or
    48-byte V1 records for BG1;
  - locals as `FAKE_VARIABLE_OPCODE` effects (`:2541–2588`).
- Empty sections are written with a zero offset. `exportGame` now embeds
  actors through `putActor` unless the caller injects another writer.
- Import gaps found by the round trip, each now matching `GetActorBG`:
  - `creVersion` comes from TotSCEFF (`:861–868`), and the `ignoredFields`
    (gender byte, save global/local ids, original script name) are kept;
  - `IE_LEVEL2`, `IE_LEVEL3`, `IE_MORALEBREAK`, `IE_HATEDRACE` and
    `IE_MORALERECOVERYTIME` are now read;
  - the 21st proficiency byte goes to `IE_UNDEADLEVEL` (`ie_stats.h:360`). It
    was written to `IE_TURNUNDEADLEVEL`, which GemRB derives from class levels;
  - the hair colour (`IE_COLORS+6`, which shares a stat with `IE_COLORCOUNT`)
    is no longer reset to 0. The 2026-11-17 entry claimed upstream preserves
    the count, but `CREImporter.cpp:849–858` writes all seven colours. Every
    BG2 creature's hair colour changes as a result. This hasn't been checked
    in the browser.
- Without a script runtime, the writer uses the CRE's loaded script names. GemRB
  always holds them in its script slots.

## 2026-11-21 — PutActor checked against the BG2 demo (round 980)

- All 3154 demo CREs go through load + `putActor`. The output keeps identity,
  stats, items, known/memorized spells and spell pages, and every persistent
  effect. A second write is byte-identical, so the writer reaches a fixpoint
  after one save. `cre-real-disc.test.js` pins this under `GRB_TEST_DATA=1`.
- No writer bug turned up. No file comes back byte-identical, because GemRB
  writes differently from the original creature files:
  - sections in its own order, and zero offsets for empty sections;
  - `NONE` as the dialog of a V1_0 creature without one;
  - the effective AC as the natural AC;
  - BG2 (V1_1) pages without the stored priest wisdom bonus;
  - items in `SAVEORDER`, with only the low three flag bits (`:1997–2006`);
  - the equipped slot chosen on load by `EquipBestWeapon` (`:1139–1144`);
  - FirstApply blank;
  - while-equipped (timing 2) effects not saved, since `Persistent` refuses
    them (two in the demo).

## 2026-11-21 — Live ARE writing and SwapoutArea (round 981)

- `exportArea` is the live-state half of `AREImporter::PutArea` for BG2 V1.0
  (`AREImporter.cpp:1686–2614`), and `serializeAre` keeps the layout. It covers:
  - saved actors with their CREs embedded through `putActor`, and stubs written
    as GemRB writes them (the CRE's script name, a starred reference for V1_1,
    a blank dialog and blank non-specifics scripts);
  - regions, doors and containers in one vertex pool, in `PutVertices` order
    (containers, doors, regions);
  - container items after `ConsolidateContainers`;
  - spawns, entrances, locals, BG2 map notes (with the 11 + i id), animations
    and the explored bitmap.
- The port keeps weather, songs, the rest header and ambients only on the
  loaded record (`services.area` / `areaEntities`), so the writer reads them
  there. `GetSongs` and the `Ambient` objects are not ported, which means
  script changes to ambients are not saved yet. Player-set traps and tiled
  objects are not written yet.
- `Interface.swapoutArea` writes the area into the in-memory `CachePath`, where
  the resource search finds it first. AF_NOSAVE areas and failed writes are
  removed from the cache (`Interface.cpp:3739–3770`).
- Verified on all 8 BG2 demo areas: load, swap out, drop the live map, reload
  from the cache, write again. Everything matches except two things GemRB
  also changes: same-height animations reverse order on every load, because
  `Map::AddAnimation` inserts before equal heights, and morale recovery runs
  during load.
- Bugs found and fixed:
  - `GameScript.getName()` (`GameScript.h:364`) was missing. Any
    `Actor.getScript` on a live script slot threw.
  - `exportCreature` mapped CRE slot rows to inventory slots by identity. It
    now uses the actor's own `querySlot` and slottype seams, as the import did.
    The CRE unit test had passed only because both sides used identity.
  - Reading `IE_MORALERECOVERYTIME` (round 979) turns on morale recovery
    (`Actor.js:7360–7369`). It used to reset morale to 10.
- Area switching still parks live maps in `Game.swappedOutMaps`. Moving it onto
  `swapoutArea` also needs the saved-game source behind `CachePath`. GemRB
  extracts the SAV into the cache, so swapped-out areas overwrite it.

## 2026-11-21 — Stores, world map and SAV packing; saves work end to end (round 982)

- `GameData.saveStore` now does what GemRB does: it writes `Cache/<name>.sto`
  through `putStore` (`STOImporter.cpp:219–370`) and evicts the store, so the
  next `GetStore` rereads that file. The boot memo of the parsed STO is dropped
  (`forgetStore`). The STO reader keeps the 8 unknown header bytes and both
  rumour refs. Upstream writes `unknown3`, not `unknown2`, as the 36-byte tail;
  the port keeps that, so BG2 writes zeros there. All 107 demo stores keep
  their meaning. The only differences come from load behaviour: empty stock
  becomes 1, and `CopyCREItem` clears `PurchasedAmount`.
- `putWorldMap` (`WMPImporter.cpp:184–360`) writes one file, or two when the
  array is not single. The reader keeps the 124-byte `endGarbage`. The demo's
  `worldmap.wmp` writes back byte for byte. `Interface.writeWorldMap` targets
  the slot folder, or `CachePath` for the EEs, which keep the WMP in the SAV.
- `createArchive`/`addToSaveGame` are synchronous ports of `SAVImporter.cpp:57–112`
  over the platforms' `deflateSync`. `serializeSav` now uses them, so there is
  one SAV writer.
- `Interface.compressSave` (`Interface.cpp:3895–3950`) packs cached
  `.are/.sto/.wmp`, then `.tot/.toh`. GemRB extracts the running save into the
  cache and retains its AREs. The port reads the running SAV in place, so its
  entries not overridden by a cache file stand in for those extracted files,
  with the retained AREs first (`copyRetainedAREs`). The archive stays in
  memory, so overwriting its own slot needs no `ares.blb`.
- On loading a save, saved files leave the cache (`Interface.cpp:2530`), and
  the SAV source now sits right behind `CachePath` instead of in front of it.
  A swapped-out area or saved store therefore replaces the saved copy, as the
  extracted cache does in GemRB.
- Boot wires `DoSaveGame` with the real writers (`eng.saveGame`). On the demo a
  game saves, lists in `GetSaveGames`, loads in a fresh engine and saves again
  with the untouched area carried over from the running save.
- The save slot's date shows `<HOUR> hours` on the demo. That matches GemRB:
  BG2 has `AllStringsTagged = 0` and the demo TLK entries lack the token flag.
  The missing `Interface::GetString` layer (Strref On, ALL_STRINGS_TAGGED)
  matters for BG1/IWD/PST and is queued.

## 2026-11-21 — Browser named saves and save eligibility (round 983)

- The web host calls the native named-slot writer through a synchronous VFS
  overlay. The OPFS manifest publishes the complete set of new files in one
  commit, so a refused or failed save leaves the previous slot available.
  The installation is read-only. The SHA-256 of its `chitin.key` keeps saves
  available when switching from a mounted installation to its browser copy.
- The browser captures the viewport canvas for the save preview, matching
  `WindowManager::GetScreenshotPreview` (`WindowManager.cpp:734–762`).
  `Video::SpriteScaleDown` now forwards the RGBA pixel format and scales the
  origin as in `Video.cpp:217–265`. The Load menu reads the resulting BMP
  using the existing slot resource accessors.
- `CanSave` follows `SaveGameIterator.cpp:451–545`, including active
  area-of-effect projectiles, EE `DisableRest`, and pending dialogue actions.
  The port reads the action flags from the existing script runtime table.
  The browser reports success after the OPFS commit.
- Boot clears the in-memory CachePath unless KeepCache is enabled, matching
  `Interface.cpp:305–312`. Running the classic and EE saved-campaign tests
  in one process exposed a stale BIF from the first installation. The startup
  cache reset restores the EE map dimensions and camera centering.

## 2026-11-21 — Scripted and travel autosaves (round 984)

- `SaveGameIterator` resolves the name and feedback for numbered saves from
  `SAVEGAME.2DA` and replaces an existing slot by index
  (`SaveGameIterator.cpp:573–625`). The name lookup used by strref-based
  `SaveGame` uses the exact displayed name (`SaveGameIterator.cpp:308–318`,
  `Actions.cpp:6194–6212`).
- The script action and the whole-party travel path request a save before they
  continue (`Actions.cpp:6194–6212`, `Map.cpp:258–277`). The browser captures
  it synchronously and publishes the complete slot asynchronously under the
  OPFS lock. It rejects a draft if its base manifest has since changed. A
  headless host can opt in by supplying a callback backed by a writable root.
- The demo's authored opening writes slot 0 once after Imoen joins. The
  travel test reads the departure area from the saved GAM. Both classic BG2
  and BG2:EE reload a scripted autosave through the browser filesystem.

## 2026-11-21 — Authored Save window (round 985)

- The browser opens the mounted GUISAVE slot list and binds its empty row,
  name confirmation, overwrite and delete confirmation to the native
  iterator. The root uses the authored scrollbar, date and portrait rules
  (`GUISAVE.py:31–151,175–305`).
- The CHU edit control had skipped the sequence word in its layout, putting
  the length read two bytes early. Both BG2 editions specify 100 code units
  at `0x64`. The importer applies the normal MOS and ignores the default
  string (`CHUImporter.cpp:205–255`). The browser supplies the single-line
  input and composition, and the engine dispatches Change and Done
  (`TextEdit.cpp:52–66,90–124`).
- The browser pauses the visible campaign while a slot window is open and
  fits the CHU to the available viewport. It refreshes the OPFS manifest
  on open and applies a confirmed overwrite or deletion against the viewed
  revision. Tests drive both mounted GUISAVE packs through creation, rename
  and deletion in the browser storage adapter.

## 2026-11-21 — Quicksave shortcut and history (round 986)

- Boot uses the mounted game's `keymap.ini` before the bundled resource,
  following `KeyMap.cpp:11–27`, and dispatches the GUISAVE shortcut through
  GameControl. The demo's Q binding can be remapped. The browser releases
  the prior boot's keyboard handlers when switching installations.
- `QuickSavePressed` uses the numbered writer with SoA slot 1 and ToB slot 4
  (`GUISAVE.py:153–161`, `GameCheck.py:64–65`). The start screen's
  `oldgame` variable takes precedence when available. Otherwise the host
  derives the campaign from the active map reference and GAM state.
- `PruneQuickSave` retains the first-zero-bit rule and moves surviving ages
  from oldest to newest (`SaveGameIterator.cpp:181–209,342–382`). The port
  fixes the upstream out-of-bounds countdown and checks eligibility
  before aging. It can restore moved directories after a failed write and
  keeps other numbered slots whose IDs overlap a quicksave age.
- The browser enables history with `multipleQuickSaves=1`. It moves the
  slot paths inside the atomic OPFS draft and preserves existing payload
  IDs. Native slots inherited from the mounted installation are copied into
  the overlay on first move.

## 2026-11-21 — Save-local string writing (round 987)

- The live talk table updates biography and allocated custom references and
  snapshots them into SAV after the areas (`TlkOverride.cpp:111–248`,
  `Interface.cpp:1344–1352,3895–3950`). The port creates the table on first edit.
- GemRB edits its classic CachePath files and reuses segments through a free
  list. The port rebuilds the changed table for each save because the running
  archive is immutable. The classic snapshot retains row metadata and writes
  a terminating segment for a full final chunk. New EE tables use native TOH V2
  and loaded tables keep their format.
- The browser storage test saves and reloads a custom biography on both game
  editions and verifies a later revision leaves the original slot intact.
  The Records biography editor still needs its authored control bindings.

## 2026-11-21 — Authored Records biography editor (round 988)

- Records opens Customize and Biography in `GUIREC` windows 17 and 23
  (`GUIREC.py:59–61`, `GUIRECCommon.py:54–113,308–399`). New PCs get the
  exportable flag during creation, as the upstream name setter does
  (`bg2/CharGenEnd.py:95–97`, `GUIScript.cpp:5497–5509`).
- The engine replaces the CHU edit control with an editable TextArea. The
  browser projects its text, selection and focus through a native textarea
  (`TextArea.cpp:360–389`, `TextContainer.cpp:843–925`). Portrait, voice,
  color and script controls await their own ports.
- Clear starts the party-slot biography and Revert restores the default
  reference. Done commits the draft and uses the actual reference returned by
  CreateString if an imported reference requires allocation. Both mounted
  CHU packs now drive the authoring step in the save round-trip test.

## 2026-11-21 — Area eviction and retained save records (round 989)

- `Game::DelMap` and `DoSaveGame` share `Interface::SwapoutArea`. The engine
  frees evicted maps, invalidates parsed ARE data and re-imports the cached
  bytes on return (`Game.cpp:747–823,847–902`, `Interface.cpp:3739–3770`).
- `SAVImporter.cpp:42–49` registers the compressed ARE positions. The port's
  `SaveGameAREExtractor` reads them from immutable memory and moves each
  visited area to CachePath. Only the retained entries remain eligible for
  compressed copy (`SaveGameAREExtractor.cpp:19–60,88–127`). The host can
  preview saved ARE bytes before entry, and in-memory input obviates the
  overwrite-time `ares.blb` copy (`Interface.cpp:3904–3937`).
- Extraction checks the declared uncompressed length before publishing cache
  bytes. Tests cover travel over the authored exits, BG2:EE re-entry, and
  `AF_NOSAVE` removing the cached area without reviving the archived state.

## 2026-11-21 — Timed inventory save/load (round 990)

- The live Game object exists while boot stages the GAM actors. Suppress its
  clock only for those item reads so `Game::ResolveItemExpiry` resolves relative
  days after installing the saved clock and rosters (`Interface.cpp:3232–3237`,
  `GAMImporter.cpp:198–200`, `Game.cpp:292–300`). Area imports retain the live clock.
- Use the native unsigned word for expiry arithmetic and let hour transitions
  call `BreakItemSlot`, preserving replacement items and magic-slot removal
  (`Inventory.h:145–180`, `Inventory.cpp:1706–1732,2223–2236`).
- Classic and EE save round trips now exercise relative and absolute expiry,
  both GAM rosters, late-loaded ARE actors and containers, and removal on the
  deadline hour.

## 2026-11-21 — ARE projectile traps in saves (round 991)

- Live areas now write and restore dormant projectile traps
  (`AREImporter.cpp:1350–1403,2413–2483,2575–2586`). The writer walks
  `Map::GetNextTrap` and reverses it as GemRB does, because equal-height
  projectiles insert first. The record keeps the one-based missile ID,
  `TRAPBOOM`-only frequency, `EA_EVILCUTOFF` and the zero-based party owner.
- The decoder rejects a trap table outside the file and drops only a trap
  whose EFFv2 payload is out of range or misaligned. Missing projectiles are
  skipped, as upstream's null `GetProjectileByIndex` result is.
- The round-990 commit landed the code without its gate: the synthetic ARE
  round-trip expected no `traps` key and two importer files were unformatted.
  This round fixes both and adds a headless write/restore test.

## 2026-11-21 — Save refusals reach the message window (round 992)

- The boot `DisplayMessage` had no `hasFeedback` service, so
  `DisplayMsgCentered` returned early and every `CanSave` refusal
  (`SaveGameIterator.cpp:453–545`: cutscene, dialog, combat, monsters nearby…)
  was silent. The browser reported only "The game could not be saved". On
  BG2 (no `ONSCREEN_TEXT`) the reason now goes to the message window through
  `DisplayConstantString` (`DisplayMessage.cpp:391–400`).
- Deviation kept at the seam: all feedback types pass, matching the actor and
  script feedback seams, until `FeedbackLevel` is loaded from
  "Effect Text Level" (`Actor.cpp:1574–1575`, `Interface.cpp:3034–3043`).
- Browser check on BG2:EE: new-slot saves, an overwrite, saves after loading a
  slot, and three quicksaves in a row succeed on AR0601. Saving in AR0602 during
  the opening cutscene is refused, as in GemRB, and now says why.

## 2026-11-21 — Save, load and combat-counter logging (round 993)

- Port additions for debugging browser saves, each marked in code.
  - `CanSave` logs each refusal code with a reason, `CombatCounter`
    and the last party attack.
  - `CreateSaveGame`/`DeleteSaveGame` log the target slot and each failure.
  - `DoSaveGame` names the step that failed.
  - `CreateSavePath` restores GemRB's own "Unable to create save game
    directory" errors (`SaveGameIterator.cpp:557,567,677`).
- `Game` logs combat start and end. `Actor::PerformAttack` records who set
  `PartyAttack` (`Game.lastPartyAttack`, names only), so a refusal for combat
  that seems finished shows what is still holding `CombatCounter` at 150
  (`Game.cpp:1616–1623`, `Actor.cpp:7353–7420`).
- `SaveFilesystem` takes an optional `log` hook. It reports what each captured
  save changed (files, hidden paths, slots before and after), writes refused
  outside a draft, publication and revision conflicts. The host routes it to
  the `SaveStorage` log, plus save results, ignored requests, autosaves and
  loads. "N ms (compressing SAV file)" is GemRB's own warning
  (`Interface.cpp:3946`) and does not indicate a failure.

## 2026-11-21 — Kills no longer break saving; no silent failures (round 994)

- `Actor.h:471–476` declares `KillVar`, `IncKillVar`, `SetDeathVar` and
  `IncKillCount`. BG2 CREs leave them empty (`CREImporter.cpp:1382–1383`). The
  port never declared them. After any kill, `CheckOnDeath` stored a global keyed
  `undefined`, and `serializeGam` then threw on `toUpperCase`. From the first
  kill on, every save failed. The host caught the exception, set the status and
  logged nothing. The fields now default to `""`/`0`. GemRB still sets the
  empty-named `KillVar` global, and the port keeps that.
- Owner hard rule (AGENTS.md rule 12): every failure must reach the dev
  console. The round-993 save logging caught this bug on its first run.

## 2026-11-21 — Host UI viewport targets: 1440×900 design, 1280×720 minimum, 1920×1080 maximum

- Owner targets for the `apps/game` interim DOM harness: 1440×900 is the design size,
  1280×720 the minimum playable viewport, and 1920×1080 the maximum. Larger screens keep
  the HUD at fixed pixel sizes and give the world canvas the extra room as breathing space.
  Nothing scales up.
- Measured at 1280×720 in the dev preview: no page scroll, no element outside the
  viewport, and the toolbar's worst case (726px) leaves `#status` 435px. A party of 6
  portraits fits above the dock. The CHU Save/Load windows (`gui-window.js` `fit()`) scale
  to 0.88. `fit()` caps the scale at 1, so the authored 1024×768 CHU never scales up.
- CSS-only fixes. `#gameui .win` reserves `dock + 32px` instead of `dock + 48px`, since
  initial window tops are ≤24px, so Inventory and Record scroll less at 720 tall. The
  debug drawer now docks left of the party column (`--party-w: 84px`) instead of covering
  the portraits.
- Known overlap, left as is: the game log (`#combatlog`, z 9 in `#stage`) draws above the
  DOM windows, because `#gameui` (z 5) is a single stacking context. This is window
  stacking, not viewport fit. The real fix is the ported CHU UI.

## 2026-11-21 — Authored inventory during play

- The web HUD and **I**/**R** now open Inventory and Records. Their top windows
  follow single-PC portrait selection and restore the previous pause state
  on close (`GUIScripts/GUICommonWindows.py:120–243,315–326`). The host fits
  the authored art between the HUD rails and adds a visible Close button.
  The legacy **C** shortcut still exposes the interim character panel and its
  level-up action.
- The inventory uses one cursor item per engine. Pointer capture routes item
  drags across controls and onto the host's party portraits. Its item details,
  quantity, and ability dialogs are authored CHU windows. Bag contents
  open through the interim store window and use the engine's STO rules.
  Bag transfers keep timed, cursed and non-resellable items in the pack.
  Partial withdrawal keeps the remaining charges in the STO
  (`Interface.cpp:3135–3156`, `Window.cpp:361–419`,
  `GUIScript.cpp:7206–7289,7496–7594,9206–9632`).
- BG2:EE's built-in `itemtype.2da` contains `TAKESOUND`, `DROPSOUND`,
  and `SLOT`. GemRB's `InitItemTypes` expects one column per equipment
  mask bit (`Interface.cpp:2676–2701`). When the EE sound schema is
  present, boot reads the vendored BG2 slot matrix for shared IDs.
  EE-only IDs remain eligible for backpacks and a modded slot matrix
  follows the normal resource precedence.
- Dropped ground icons now blit with a real `Color` and restore the palette
  entry after each draw (`Container.cpp:45–62`). Inventory weight reaches the
  actor's encumbrance stat through the JS `setBase` method
  (`Inventory.cpp:137–171`).

## 2026-11-21 — Authored Gameplay and Autopause options

- The HUD and **O** open `GUIOPT` window 2. Its Gameplay and Autopause
  subwindows use the authored controls, help text, and modal order
  (`GUIOPT.py:32–105,286–338,379–412`; `GUIOPTControls.py:31–164`).
  The browser saves the supported dictionary settings when Gameplay closes.
  Done, Cancel, and Escape keep live changes. Video, Audio, Feedback, Quit,
  and gameplay controls without a live consumer stay disabled.
- Mouse scrolling starts with the refresh-adjusted step from
  `Interface.cpp:996–1013`. Moving the slider switches the live step to
  twice the configured value (`Interface.cpp:3541–3549`). The public
  scroll-speed accessor now shares the same getter as GameControl.
- Damage notices the hit and checks the wounded threshold against the
  pre-hit base HP (`Actor.cpp:4460,4571–4578`). Newly detected traps use
  the same autopause service (`Highlightable.cpp:258–269`).

## 2026-11-21 — Records font selection

- CHU labels honor the TrueType preference in `fonts.2da` through browser font
  rendering (`Interface.cpp:1246–1284`). The classic fallback uses the reversed
  grayscale BAM indices as glyph coverage, preserving its authored shapes.
