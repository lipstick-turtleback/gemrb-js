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
[2026-11-21 inventory and actor rules](archive/decisions-2026-11-21-inventory-and-actor-rules.md) and
[2026-11-21 action and effect rules](archive/decisions-2026-11-21-action-and-effect-rules.md) and
[2026-11-21 save, GUI and boot](archive/decisions-2026-11-21-save-gui-and-boot.md) and
[rounds 1101–1124 (export window, dialogue law, hotkeys, spellbook, options)](archive/decisions-rounds-1101-1124.md) and
[2026-11-22 authored GUIW panel, options windows and proficiency flow](archive/decisions-2026-11-22-authored-guiw-and-windows.md) preserve the earlier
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

## Round 1125 — spellbook descriptions, owning-Window callbacks, modal presses (2026-11-25)

- Live GUIMG/GUIPR verification found three contract breaks in the authored
  spellbook path. SPL V1 `SpellDesc` / `SpellDescIdentified` strrefs at bytes
  80 / 84 were neither decoded nor mapped (`plugins/SPLImporter/SPLImporter.cpp:119–120`;
  NearInfinity `src/org/infinity/resource/spl/SplResource.java:379–380`), so the
  information modal had a valid spell but no description. `SPLImporter.js` now
  carries both fields onto `Spell`; synthetic decode/import, real-disc and
  stock-EE tests resolve the strrefs and assert the visible modal text.
- Mage and priest memorize completion callbacks used `btn.superView`, but the
  Python `btn.Window` attribute is assigned from `View::GetWindow()`
  (`GUIScripts/GUIMG.py:318`, `GUIScripts/GUIPR.py:227`,
  `plugins/GUIScript/GUIScript.cpp:13502–13515`, `core/GUI/View.cpp:467–473`).
  Both callbacks now use `btn.getWindow()`; their tests deliberately nest the
  button under a non-Window immediate parent so the old shortcut fails.
- The host's capture-phase `pointerdown` modal guard cancelled every press on
  the engine canvas, suppressing compatibility mouse events before
  `WindowManager` could route them. Deleted the stand-in: upstream
  `NextEventWindow` already makes the modal the sole target, including presses
  outside its frame (`core/GUI/WindowManager.cpp:362–397,456–473`). Added a
  headless press/release pin proving a modal Button receives its Click and
  closes while the world receives nothing; extended lessons-learned class 9
  and the window-input spec with the generic prevention rule.
- Live Chromium / stock BG2:EE AR0602: mage and priest books open and pause,
  repage, memorize, show fully laid-out Magic Missile / Bless descriptions,
  close with Back, cancel and confirm unmemorization, then restore the HUD and
  unpause. No browser page errors. Specs updated in
  `specs/spellbook-learning.md` and `specs/bitmap-resources.md`.
- Gate hygiene: the three split manifests are generated by
  `scripts/manifest-io.mjs` with its canonical tabbed JSON layout. `biome.json`
  now disables only the formatter for those generated files (lint stays on),
  preventing `check:fix` from rewriting roughly 1,500 unrelated array-layout
  lines after every `port:report`.
- Report usability: `scripts/port-status.mjs` now leads with at-a-glance
  metrics, places verification beside completeness, renders pending work as
  scannable item summaries with collapsible detail/cites, limits the remaining
  LOC table to the top 20 files, and resolves source links. `verify-status.mjs`
  fills a placeholder in that layout and collapses the per-file marker table.
  The authored-GUI queue item carries a concise `summary`; its full history
  remains in the manifest, spec and decision log.

## Round 1126 — authored Gameplay Options controls (2026-11-25)

- Stock BG2:EE authors Tooltips, Gore, Infravision and Weather in `GUIOPT:8`,
  but the JS page left those controls disabled; its BG2/EE Assign Keys button
  also had no action. `GUIScripts/GUIOPT.py:292–338` and
  `GUIScripts/GUIOPTControls.py:31–107` are the authority for the control ids,
  buddy labels, strrefs, dictionary variables, factors and help callbacks.
- `GUIScripts/GUIOPT.js` now binds all four authored sliders and five
  checkboxes through the shared helpers. Slider values use the upstream
  `SetVarAssoc` multiplier and update on movement; checkbox presses XOR their
  dictionary bit and refresh SELECTED/UNPRESSED. Buddy labels inherit the
  control tooltip and show the authored help text. Nightmare Mode still locks
  Difficulty, and Done still saves the configuration.
- Added the missing defaults (`Tooltips=50`, `Gore=0`, `Infravision=1`,
  `Weather=1`, plus the other newly interactive gameplay values) to
  `gameplayOptionDefaults`, which is also the host persistence contract.
  Existing engine consumers already read these dictionary values dynamically.
- Button 51 now carries strref 816 and an enabled Click action. Its upstream
  target only prints a TODO (`GUIOPT.py:528–531`), so the port logs that warning
  and returns rather than fabricating a hotkey editor.
- `gui-options.test.js` pins the synthetic authored layout and both real-data
  paths. Live stock BG2:EE AR0601 verification dragged Tooltips from step 5 to
  6 (`Tooltips=60`), toggled Gore/Infravision/Weather with matching visible
  states, checked buddy tooltips/help, clicked Assign Keys, and saw no page
  errors. The behavior is documented in `specs/gui-controls-draw.md`.

## Round 1127 — authored Character Sounds controls (2026-11-25)

- Audio Options control 13 was visible but disabled even though
  `GUIScripts/GUIOPT.py:218` assigns it `OpenCharacterSoundsWindow`. The JS port
  now opens authored `GUIOPT:12` with help control 16, Done 24 and Cancel 25.
- Ported the three authored checkboxes (Subtitles, Attack Sounds, Footsteps)
  and both frequency radio groups (Command 8/9/10, Selection 58/59/60), including
  their buddy labels, strrefs, values 3/2/1, help actions and selected-state
  refresh (`GUIOPT.py:242–282`; `GUIOPTControls.py:51–99,143–164`). The radio
  buddy calls have no focused text, so their BG2 Click clears help exactly as
  `SetText(None)` does upstream (`GUIScript.cpp:1342–1347`).
- Added the five upstream defaults to `gameplayOptionDefaults`, preserving the
  host persistence contract. `setGameplayOption` now refreshes Actor config on
  every non-startup write, matching `GemRB_SetVar`
  (`GUIScript.cpp:3971–3974`); Attack Sounds and Footsteps therefore reach
  `CFGCache` immediately (`Actor.cpp:1577–1585`).
- Audio Done/Cancel now save after closing, while Character Sounds Done/Cancel
  only close the child (`GUIOPT.py:204–206,250–251`). Synthetic, classic BG2 and
  stock BG2:EE tests pin the full chain. Live AR0601 mouse verification opened
  the child, toggled all checkboxes and both radio groups, checked help/state,
  and closed both windows with no page errors. The law is recorded in
  `specs/gui-controls-draw.md`.

## Round 1128 — fog, SetMap self-reference and slot-static law (2026-11-26)

- Dug fog law: `FogRenderer.cpp:39` sets `videoCanRenderGeometry` from
  `VideoDriver->CanDrawRawGeometry()`; the header default is false
  (`FogRenderer.h:64`). The engine no longer defaults geometry on when no driver
  is injected — a headless host must inject a `videoDriver` to get polygon fog.
  `DrawFogCellByDirection` (`FogRenderer.cpp:280–289`) returns `true` after
  `DrawFogCellVertices`, independent of the vertex call's result.
- Dug `Scriptable::SetMap` (`Scriptable.cpp:108–115`): a real map points to
  itself, so passing anything else aborts via `error()`. The Map ctor assigns
  `area = this` directly (`Map.cpp:197`), bypassing the guard. Engine matches:
  `AreaMap` ctor self-assigns; `setMap` throws through `Logging.error()`. Stub
  areas in tests now carry the self-reference (GemRB would abort otherwise).
- Dug inventory slot statics (`Inventory.cpp:27–37, 70–79`): `Init()` resets
  magic/fist/melee/ranged/quick/left/armor but NOT `SLOT_HEAD`/`SLOT_INV`, and
  the setters are first-set-wins. The layout assertions moved to
  `inventory-slot-layout.test.js` so they run in a fresh process, exactly like a
  single GemRB boot. `Inventory::SetInventorySlot` fires only when the row type
  carries `SLOT_ITEM` AND `SLOT_INVENTORY`; `strtounsigned("-1")` wraps to
  `0xFFFFFFFF` (strtoul), so the PACK row (`TYPE -1`) sets it (`Interface.cpp:2764`).
- GemRB `Door::GetCursor` in Pick mode returns `IE_CURSOR_LOCK` for a locked
  door (`core/Scriptable/Door.cpp`), not the container cursor `LOCK2`; test re-pinned.
- `FX_DURATION_ABSOLUTE` (0x1000) is a timing-mode sentinel handled by equality
  checks (`EffectQueue.cpp:400, 1174–1184`), never through `fx_prepared`; a raw
  `DelayType(ABSOLUTE | ...)` is `Invalid` (`EffectQueue.cpp:280`). Test re-pinned.
- Boot wires the IWD opcode plugin into the shared opcode table
  (`registry.registerOpcodes(buildIwdOpcodes(fxctx))`) the way GemRB loads
  IWDOpcodes alongside FXOpcodes; opcode numbers still bind only via
  `effects.ids` in `Globals::Init` (`EffectQueue.cpp:65–123`).
- `createGameDataServices` now passes `scheduler` + `compression` so BAM PVRZ
  decoding has its resource source (`GameData.cpp:321–328`), fixing the browser
  boot warning "Decoding PVRZ blocks needs a resource source".
- GemRB `TileProps` searchmap is a packed buffer (`TileProps.cpp`): the engine's
  `get searchMap()` unpacks a copy per read, so live terrain rewrites in tests go
  through the setter. Fixed pathfinder-scheduler, pathfinder-worker and
  secondary-movement pins that mutated a temporary copy in place.
- Fog cell edge fills (`DrawVisibleCell`/`DrawExploredCell`,
  `FogRenderer.cpp:118–184`) emit per-cell fills next to unexplored/unvisible
  neighbours; `boot-fog.test.js` re-pinned to the full fill sequence.
- Unit suite green: 3434 tests / 3204 pass / 0 fail / 230 skipped; biome error-level
  diagnostics 0.

## Round 1129 — Map.h inline accessors and Actor.h dead declarations (2026-11-26)

- Dug `Map.h` inline law: `GetAllActors` returns the live actor vector with no
  filtering (`Map.h:363`); `GetAmbients` the live ambient list (`:392`);
  `GetAnimationCount` is `animations.size()` (`:417`); the iterator pair
  `GetFirstAnimation`/`GetNextAnimation(aniIterator&)` walks the height-sorted
  list and returns `NULL` past the end (`:425–436`); `SetWallGroups` moves the
  polygon groups into the map (`:438–441`); `ResetStencilViewport` assigns an
  empty `Region` (`:443–446`). All six are now ported in `core/Map.js` and
  pinned by `packages/engine/test/map-inline-accessors.test.js` (JS mirrors the
  C++ iterator with an index cursor object). `Map.h` percent 65 → 68.
- Dug `Actor.h`: `SetupColors` (`:562`), `Response` (`:749`) and
  `GetSpellSlotInfo` (`:781`) are **dead declarations** — `Actor.cpp` defines
  none of them; palette setup lives on `CharAnimations::SetupColors`
  (`CharAnimations.cpp:290, 465–467`). The engine deliberately has no
  `Actor.setupColors`/`response`/`getSpellSlotInfo` methods; recorded in the
  `Actor.h` ledger note so the census never re-flags them.
- Decision-log archive: rounds 1101–1124 relocated verbatim to
  `docs/engine/archive/decisions-rounds-1101-1124.md` (past the ~700-line cap,
  owner directive round 864); links added in the log header and archive README.
- Unit suite green: 3438 tests / 3208 pass / 0 fail; biome error-level
  diagnostics 0.

## Round 1130 — MoveNearerTo MNT result law and the EscapeArea gate (2026-11-26)

- Dug `MoveNearerTo` (point overload, `GSUtils.cpp:1648–1682`): the return value
  is an `MNT` result — the passed flags when the actor cannot move and
  `MNT::NoRelease` was requested (target unreachable), `MNT::None` otherwise; a
  non-actor sender logs ERROR `MoveNearerTo only works with actors`
  (`:1652–1656`), releases its action, and returns `MNT::None`. The engine
  returned nothing, so `EscapeAreaCore` had approximated the gate with
  `inMove()` instead of the returned value.
- Dug `EscapeAreaCore` (`GSUtils.cpp:1007–1042`): within 100 ticks a far escape
  point walks nearer first; the escape is **blocked** (action kept,
  `CurrentActionInterruptible = false` — Nalia Coronet #253) only when
  `MoveNearerTo` returned 0 **and** the sender is not near a travel edge; when
  the point is unreachable the flags result lets the escape proceed. It logs
  MESSAGE `Executing {} in EscapeAreaCore` (:1032) and WARNING
  `But wait a bit... ({})` (:1037) before `SetWait`. Engine now mirrors all of
  it, including the `At least it said so...` WARNING on the blocked non-moving
  path (:1016–1018); pinned by four new cases in `escape-area.test.js`.
- Unit suite green: 3442 tests / 3212 pass / 0 fail; biome error-level
  diagnostics 0. GSUtils.cpp ledger note updated.

## Round 1131 — PlaySequenceCore blocking-duration tail (2026-11-26)

- Dug `PlaySequenceCore` (`GSUtils.cpp:294–349`): after resolving the target
  (or an area animation by object name, resetting `sequence`/`frame`, clearing
  and re-initializing it, `:298–311`) and the iwd2 `AWAKE ↔ EMERGE` swap
  (`:332–335`), it sets the stance, then: `ONE_BYTE_ANIMID` (pst) returns early
  (`:338`) — the family is "blocking" in the action table but upstream does not
  block there; otherwise the actor waits one full cycle of the new stance
  animation: `GetAnims()->GetAnimation(value, face)->at(0)`,
  `frameCount * Time.defaultTicksPerSec / fps` (integer division), `SetWait`
  (`:342–349`). The engine had stopped at `setStance`; the tail is now ported
  (with a marked rule-12 warning instead of upstream's unguarded `at(0)`) and
  pinned by `packages/engine/test/play-sequence.test.js` (4 cases).
- Unit suite green: 3446 tests / 3216 pass / 0 fail; biome error-level
  diagnostics 0. GSUtils.cpp ledger note + test list updated.

## Round 1132 — CreateCreatureCore failure law (2026-11-26)

- Dug `CreateCreatureCore` (`GSUtils.cpp:849–931`) failure paths: the missing
  creature logs **ERROR** `Failed to create creature! (missing creature file {}?)`
  naming the script's **string0Parameter** (`:863–865`), not the resref — the
  engine had a WARNING naming the resref. Upstream derefs
  `Sender->GetCurrentArea()` unconditionally when adding the actor (`:903`);
  the engine's guard now logs ERROR `CreateCreature: sender has no area; …` as a
  marked rule-12 port addition instead of spawning silently into nothing.
- Branch recheck of `MoveToObjectCore` (:1425–1483) and `TransformItemCore`
  (:351–367) against the engine found them faithful (area guard, offset/use-point
  dest, untilsee `LastSeen` + `ClearPath(true)`, personal-distance release with
  `IF_NOINT`, walkTo, retry decrement; slot scan + `SetSlotItemRes` charges) —
  no changes.
- Two synthetic law tests added to `creature-core.test.js` (no game data needed).
- Unit suite green: 3448 tests / 3218 pass / 0 fail; biome error-level
  diagnostics 0. GSUtils.cpp ledger note updated.

## Round 1133 — SpellCore/SpellPointCore logs, FreeSpell arms, broken-step ERROR (2026-11-26)

- Dug `SpellCore` (`GSUtils.cpp:2236–2404`): a mid-cast action whose `SpellResRef`
  diverges logs WARNING `SpellCore: Action (id) lost spell somewhere!` (:2263);
  the end of the cast logs ERROR `SpellCore: Action (id) lost target somewhere!`
  when neither `LastSpellTarget` nor a valid `LastTargetPos` survived (:2398).
  `FreeSpell` is called on every early-out arm of the actor block: target
  unreachable (:2313), too-far approach (:2320), LOS failure (:2326), still
  moving (:2335) and after `SetModal(None)` (:2345). The engine had dropped all
  of these (marked deviations), violating rule 12; they are now ported with the
  upstream text. Only the red colour argument (host concern) and the
  missing-spell-resource tolerance remain as deviations.
- Dug `SpellPointCore` (:2407–2517): same lost-spell WARNING (:2413) and
  lost-target ERROR (:2512), and the LOS branch frees the spell in **both**
  arms — before `MoveNearerTo` when `SF_NO_LOS` is absent, and also when it is
  present (:2446–2453). The engine's combined-condition dropped the free; now
  mirrored exactly.
- Dug `InspectEdges` default case (:781): ERROR `Someone broke FindOffScreenPoint,
file a bug!` — ported as an optional-runtime log; `FindOffScreenPoint` itself
  rechecked branch-by-branch (640×480 centered viewport, inclusive RAND, edge
  walk, PASSABLE + `IsWalkableTo`, phase fallback to center / zero point) and
  found the engine faithful.
- New pins: `spell-core-branches.test.js` (3 cases) and a broken-step case in
  `offscreen-point.test.js`.
- Unit suite green: 3452 tests / 3222 pass / 0 fail; biome error-level
  diagnostics 0. GSUtils.cpp ledger note + test list updated.

## Round 1134 — Game::dump ported; Game.cpp census complete (2026-11-26)

- Ported `Game::dump` (`Game.cpp:2385–2408`): buffer starts
  `Currently loaded areas:\n`, one line per loaded map's script name, then
  `Current area: {}   Worldmap area: {}\n\n` (lowercase "Worldmap" label — the
  value is the `WorldMapArea` field), the global-script line only when
  `Scripts[0]` exists, `Game time: {ticks} ({days} days, {hours} hours)` with
  integer division `GameTime / Time.hour_size` (:2394), `CombatCounter`,
  `Party size:` plus per-PC `Name: {short} Order {InParty} x|-`, and
  `\nNPC count:` with `Name: {short}\tSelected: x |-`. Pinned by
  `packages/engine/test/game-dump.test.js`.
- Full method census over `Game.cpp` (78 upstream methods) vs `Game.js`: every
  method now has a counterpart except the host seams (rule 5); `dump` was the
  last missing one.
- Unit suite green: 3454 tests / 3224 pass / 0 fail; biome error-level
  diagnostics 0. Game.cpp ledger note + test list updated.

## Round 1135 — AbilityTables loader: upstream ERROR lines + Exists-probed wisxpbon (2026-11-26)

- Dug `AbilityTables` (`Interface.cpp:75–138`) and `ReadAbilityTable` (:140–163):
  every failed table read logs `ERROR "unable to read '<name>' ability table!"`
  (owner `Interface`); `strmodex` only errors when `MaximumAbility <= 25`
  (:94–97 — 3rd ed has no strmodex but caps at 40); `lorebon`/`dexmod` are read
  (and thus only error) outside `RULES_3ED` (:109–118); `chrmodst` is a single
  ROW read with `(columns=tableSize, rows=1)` (:127–130); `wisxpbon` is
  **Exists-probed** before the read (:132–136). The engine loader had swallowed
  all failures into zero fallbacks silently — a rule-12 violation; now each
  failure logs the upstream line while keeping the zero fallback (JS safety:
  upstream keeps its zero-filled vector and continues).
- The offset hack (`:145–152`) fills slot 0 of every column from row 0 when the
  first row name is not "0", then re-fills from row 0 at slot `fix` onward
  (upstream restarts the i-loop at 0 — duplicated row 0, pinned).
- 2DA law reconfirmed (`2DAImporter.cpp:13–45`): line 2 is the default-value
  line (typically blank), the header follows, blank/comment rows skipped.
- Re-pinned harness: `gamedata.test.js` bonusGD now stubs `exists` (upstream
  probes it); stale expectation adjusted to upstream law, not engine convenience.
- New pins: `packages/engine/test/ability-tables.test.js` (5 cases).
- Unit suite green: 3459 tests / 3229 pass / 0 fail; biome error-level 0.
  Interface.cpp ledger note + test list updated.

## Round 1136 — InitializeVarsWithINI + cheat-key accessors; boot dictionary seeded (2026-11-26)

- Ported `Interface::InitializeVarsWithINI` (`Interface.cpp:2308–2377`):
  the variable dictionary is seeded from GemRB's `defaults.ini`, with existing
  entries keeping priority ("GemRB.cfg has priority", :2338). A user INI whose
  file cannot be opened logs WARNING `Unable to read defaults from '{}'. Using
GemRB default values.` (:2321) and is NOT used as overrides; a missing
  `defaults.ini` resource logs WARNING `Unable to load GemRB default values.`
  (:2346) and falls back to the (possibly unopened) user-INI holder, which
  iterates empty — upstream's `MakePluginHolder` semantics reproduced by parsing
  each holder exactly once.
- Special cases, in upstream order: `Sound=0` → `config.AudioDriverName = "null"`
  (:2352); `Cheats=1` → `EnableCheatKeys(1)`; `GUIEnhancements` sentinel
  `vars.Get(key, 0xffff) == 0xffff` → populate from the deprecated config value
  (:2361); `Darkvision=0` → `vars.Set("Infravision", 0)` — this OVERWRITES the
  seeded value (:2365–2367, pinned); resolution fallback when `Width/Height` are
  0: `Config.ConfigHeight`, else `Program Options.Resolution` with
  `Height = trunc(0.75 * Width)` (C++ int assignment, :2369–2374), then
  MESSAGE `Using resolution {}x{}` (:2375).
- `EnableCheatKeys`/`CheatEnabled` inline accessors (`Interface.h:705–713`)
  ported as engine functions over `config.CheatFlag`.
- Boot wiring: `boot.js` now calls `initializeVarsWithINI` with the vendored
  `unhardcoded/shared defaults.ini` right after creating the GUI dictionary;
  host-set entries (Keyboard Scroll Speed) keep priority, matching cfg law.
  Port addition: a host config lacking Width/Height inherits the
  InterfaceConfig.h:78–79 defaults (640x480) so the fallback never yields NaN.
- New pins: `packages/engine/test/interface-vars.test.js` (6 cases).
- Unit suite green: 3465 tests / 3235 pass / 0 fail; biome error-level 0.
  Interface.cpp ledger percent 39 → 42, test list updated.

## Round 1137 — Interface symbol-table registry (LoadSymbol family) (2026-11-26)

- Ported the IDS symbol-table registry (`Interface.cpp:2037–2103`, vector
  `symbols` from `Interface.h:336`): `LoadSymbol` dedupes by name (:2039–2042),
  loads via `GetResourceStream(ref, IE_IDS_CLASS_ID, true)` (:2043–2046), then
  **reuses the first freed slot before appending** (:2056–2062);
  `GetSymbolIndex` skips freed slots (:2075–2078); `GetSymbol` returns null for
  out-of-range or freed indexes (:2085–2092); `DelSymbol` frees the holder and
  a second delete on the same index returns false (:2096–2102).
- Rule 12: upstream returns `-1` silently when the IDS resource is missing or
  fails to parse; the port logs ERROR naming the ref (marked port additions).
- Deviation noted: the engine's IDS decode returns a parsed `IdsTable` directly
  (`plugins/IDSImporter`), standing in for the `SymbolMgr` plugin holder;
  `SymbolMgr.js` mirrors the abstract header. Stream payload decoded
  windows-1252, matching boot's IDS reader.
- New pins: `packages/engine/test/interface-symbols.test.js` (4 cases, indexes
  dynamic — the registry is module state shared across tests in a file).
- Unit suite green: 3469 tests / 3239 pass / 0 fail; biome error-level 0.
  Interface.cpp ledger percent 42 → 44, test list updated.

## Round 1138 — EventFlag canonical store + ResetActionBar (2026-11-26)

- Ported the `Interface::EventFlag` inline accessors (`Interface.h:714–720`):
  `setEventFlag` ORs, `resetEventFlag` clears only that bit. The store is now a
  canonical module-level field in `core/Interface.js`; `boot.js`'s loop closure
  delegates through `getEventFlag/setEventFlag/setEventFlagValue` instead of
  owning a duplicate copy (rule: one canonical home per GemRB member — the old
  closure seam noted in earlier rounds is retired).
- `ResetActionBar` (`Interface.h:721–726`) ported: `vars.Set("ActionLevel", 0)`
  - `SetEventFlag(EF_ACTION)`. Boot's local reset keeps its port-added
    `FormationPreset` cleanup (host UI state, not upstream law) but calls the
    canonical action.
- New pins: `packages/engine/test/interface-eventflags.test.js` (2 cases).
- Unit suite green: 3471 tests / 3241 pass / 0 fail; biome error-level 0.
  Interface.cpp ledger percent 44 → 46, test list updated.

## Round 1139 — GetString/GetMBString/UpdateString canonical law (2026-11-26)

- Dug `Interface::GetString` (`Interface.cpp:1353–1372`): the dictionary key
  **"Strref On"** becomes the resolved flag set unless the caller passes
  `STRING_FLAGS::STRREFOFF` (:1356–1361, default NONE via UnderType);
  `ALL_STRINGS_TAGGED` ORs `RESOLVE_TAGS` into the options (:1363–1367); a
  strref with the `ALTREF` bit (and not INVALID) routes to `strings2` — the
  alternate TLK (:1369–1372). `flags | options` is passed downstream, so an
  opting-out caller still forwards its own options (:1371).
- `GetMBString` (:1381–1385) = `MBStringFromString(GetString(...))`;
  `UpdateString` (:1344–1351) compares the current resolved text and only calls
  `strings->UpdateString` when it differs — same text returns the original strref.
- Engine canonical functions in `core/Interface.js`; `boot.js`'s `getString` and
  `createString` now delegate instead of reimplementing the law inline.
  Deviation noted: the alternate TLK (`strings2`, dialogf.tlk) is an optional
  host seam — BG2:EE ships a single `dialog.tlk`.
- New pins: `packages/engine/test/interface-strings.test.js` (5 cases).
- Unit suite green: 3476 tests / 3246 pass / 0 fail; biome error-level 0
  (upstream's param mutation reproduced via a local to satisfy rule-1 hygiene).
  Interface.cpp ledger percent 46 → 48, test list updated.

## Round 1140 — Canonical pause cluster (SetPause/TogglePause/GSUpdate) (2026-11-26)

- Dug and ported the pause law into `core/Interface.js`:
  - `InCutSceneMode` (`Interface.cpp:2452–2462`): no GameControl → false; the
    `ScreenFlags::Cutscene` bit → true; `checkDialog && gc->InDialog()` → true.
  - `SetPause` (`:4051–4074`): soft pause refused in cutscenes unless
    `PF_FORCED`; a real state change flips `DF_FREEZE_SCRIPTS` (OR/NAND), shows
    the Paused/Unpaused constant in red, and on pause sets `SetDisplayText(ref,
0)` — time 0 means the text is removed instantly on unpause (for pst).
    `PF_QUIET` suppresses the feedback (`PauseFlags` = Interface.h:185–186).
  - `TogglePause` (`:4042–4049`): derived from the frozen bit; returns Off when
    there is no GameControl. Bug caught by the pin: `Boolean(x & bit) === 0` is
    always false — upstream compares the masked value to 0 numerically.
  - `update_scripts` (`GameLoop :1150–1155`) + `IsFreezed` (`:1887`) — canonical
    store; boot's loop sets it from the freeze flag each frame.
  - `GSUpdate` (`:2466–2473`): run `timer.Update()` only when unpaused, else
    `timer.Freeze()`.
  - `HasCurrentArea` (`:3604–3608`).
- boot.js: `setPauseImpl` delegates to canonical `setPause` (host projection of
  the red constant stays at the seam); loop uses `setUpdateScripts` + `gsUpdate`.
- New pins: `packages/engine/test/interface-pause.test.js` (8 cases).
- Unit suite green: 3484 tests / 3254 pass / 0 fail; biome error-level 0.
  Interface.cpp ledger percent 48 → 50, test list updated.

## Round 1141 — GetScrollCursorSprite canonical home (2026-11-26)

- Dug the scroll-cursor law (`Interface.cpp:3616–3623`): `ReduceToHalf` folds 16
  orientations to 8 (`orient & ~1`), the BAM **cycle** is
  `clamp(6 - orient/2, 0, 7)` — so north (0/1) gets cycle 6, south (14/15) cycle
  0 — and the third argument is the **sprite number**, the animation frame:
  `GameControl.cpp:439–441` sets `window->SetCursor(GetScrollCursorSprite(orient,
numScrollCursor))` while scrolling and advances `numScrollCursor % 15`, clearing
  the cursor when the viewport stops (`:443`).
- `ScrollCursorBam` (Interface.h:309) is now a canonical store in
  `core/Interface.js`, defaulting to `"ScrollCursorBAM"` (`ASSIGN_RESREF` :1517);
  boot injects the gemrb.ini `[resources]` override through
  `setScrollCursorBam`.
- boot's inline frame math (`cache.peekBamFactory(...).getFrame`) was replaced by
  the canonical `getScrollCursorSprite(orient, spriteNum, gameData)` — one law,
  one home (rule 13). Rule 12: a missing sprite logs a WARNING naming ref/cycle/
  frame (marked port addition).
- New pins: `packages/engine/test/interface-scroll-cursor.test.js` (4 cases).
- Unit suite green: 3488 tests / 3258 pass / 0 fail; biome error-level 0.
  Interface.cpp ledger percent 50 → 52, test list updated.

## Round 1142 — DrawArrowMarker + HUDLock, compass correction (2026-11-26)

- Ported `GameControl::DrawArrowMarker` (`GameControl.cpp:301–315`) as engine
  law: take the **HUD lock** (`WindowManager::DrawHUD`), skip when the point is
  inside the viewport, `dir = GetOrient(viewport.Center(), p)`,
  `GetScrollCursorSprite(dir, 0)`, blit `COLOR_MOD | BLENDED` at
  `viewport.Intercept(p) - viewport.origin`. The host's `drawArrowMarker`
  stand-in was deleted (rule 13); boot injects `video`, `windowManager` and
  `gameData` into the GameControl services bag instead.
- `WindowManager::DrawHUD` + `HUDLock` (`WindowManager.cpp:619–621`,
  `WindowManager.h:50–63`) ported as a JS disposable: push `HUDBuf`, pop on
  dispose (`using`); a missing HUD buffer logs ERROR (rule 12). Deviation noted:
  RAII → explicit-resource-management, video passed per call.
- Canonical WindowManager instance store in `core/Interface.js`
  (`setWindowManager/getWindowManager`) — the home of `core->GetWindowManager()`.
- **Compass correction** (re-dug `Orientation.h:18–47`): the compass is **S=0
  clockwise**, E=12, N=8 — so `6 - orient/2` gives south→cycle 6, north→2,
  east→0. Round 1141's entry mislabeled north as cycle 6; the law itself was
  unchanged, only the comments/pins are corrected here.
- New pins: `packages/engine/test/gamecontrol-arrow.test.js` (3 cases: blit
  geometry + flags, inside-skip with lock still taken/popped, rule-12 ERROR).
- Unit suite green: 3491 tests / 3261 pass / 0 fail; biome error-level 0.
  GameControl.cpp 92 → 94; WindowManager.cpp (done) note updated.

## Round 1143 — DrawTargetReticle geometry + reticle law (2026-11-26)

- Ported `GameControl::DrawTargetReticle` (`GameControl.cpp:317–380`): ellipse
  radii `size*4-5+radialOffset` / `size*3-5+radialOffset`; `PlotEllipse` returns
  points in **quadrant order** (I, II, III, IV per step); the diagonal bisector
  `left(b1, b2, q1)` splits side vs top/bottom segments; the shimmer offset is
  `GlobalColorCycle.Step() >> 1` applied as ±offsetH on side points, ±offsetV on
  top/bottom; 8 straight lines connect the segment tips to the center. Upstream's
  `assert(i < points.size()-4)` (:351) becomes a logged refusal (rule 12).
- Movable overload (`:382–388`) → `drawTargetReticleForActor`: `CircleSize2Radius`,
  `selectedColor`, and when `Over`, `GlobalColorCycle.Blend(overColor, green)`
  (step 4 → midpoint; step 0 → pure selected). JS cannot overload; the variant is
  named explicitly (`Actor.cpp:8731` call site switched to it).
- `DrawTargetReticles` (`:390–413`): formation rotation → `DrawFormation` instead;
  otherwise waypoint reticles (`step.waypoint`) and always the destination step,
  all minus `viewport.origin`. `DrawFormation` (`:155–170`) now calls the canonical
  actor reticle — the host `drawTargetReticleForActor`/`drawTargetReticles`
  stand-ins are deleted (rule 13; nothing wired them).
- Pins re-verified: `gamecontrol-draw.test.js` DrawFormation pin re-pointed to the
  canonical method; new `gamecontrol-reticle.test.js` (4 cases: quadrant points +
  exactly 8 center lines, over-blend midpoint, waypoint+destination reticles,
  opt-out skip). Note: GameControl's ctor ignores the viewport argument (set by
  the host's ResizeViewport), so tests set `gc.viewport` explicitly.
- Unit suite green: 3495 tests / 3265 pass / 0 fail; biome error-level 0.
  GameControl.cpp 94 → 96, test list updated.

## Round 1144 — DrawSelf + DrawTrackingArrows, canonical fog renderer (2026-11-26)

- Ported `GameControl::DrawSelf` (`GameControl.cpp:560–606`) as engine law: info
  outlines → `Map::DrawMap(viewport, fogRenderer, debugFlags)` (must run here so
  fog-of-war updates, :576) → `DrawTrackingArrows` → hover arrow for
  `lastActorID` only while scripts run (`DF_FREEZE_SCRIPTS` gate, :581–585) →
  selection rect drawn in viewport space (:587–593) → on-screen `DisplayText`
  print (center/middle, `FLOAT_TXT_INFO` fg, black bg) with the countdown
  (:595–605): `DisplayTextTime==0` clears via `SetDisplayText(u"",0)`, else it
  decrements — and only when unpaused ("replicating original engine behaviour").
- ALT mod adds `DEBUG_SHOW_CONTAINERS|DOORS` to the debug flags (:571–574,
  `Map.h:230–233`); the full DEBUG_SHOW_* constant set now mirrors Map.h.
- Ported `DrawTrackingArrows` (:424–440): radius scan
  `GA_NO_DEAD|GA_NO_LOS|GA_NO_UNSCHEDULED` around the tracked actor, party
  members and `IE_NOTRACKING` (195) monsters skipped, black edge arrows; a stale
  `trackerID` (actor gone) is cleared (:439). Missing-area guard logged (rule 12
  port addition — upstream dereferences `area` blindly).
- Canonical fog-renderer store in `core/Interface.js`
  (`setFogRenderer/getFogRenderer`) — the home of `core->GetFogRenderer()`;
  `apps/game` registers its `FogRenderer` there, boot exposes it as a GameControl
  service. WindowManager instance now also registered by the host
  (`gui-window.js` → `setWindowManager`).
- Host `drawSelf`/`drawTrackingArrows` stand-ins deleted (rule 13; nothing wired
  them). Note: the ctor starts `DialogueFlags = DF_FREEZE_SCRIPTS`
  (GameControl.cpp:2766), so unpaused draws must clear it explicitly.
- New pins: `packages/engine/test/gamecontrol-drawself.test.js` (7 cases).
- Unit suite green: 3502 tests / 3272 pass / 0 fail; biome error-level 0; web
  bundle builds. GameControl.cpp 96 → 98; Interface.cpp note extended.

## Round 1145 — FeedbackLevel + core->config stores, cursor-feedback law (2026-11-26)

- Canonical `Interface::FeedbackLevel` (`Interface.h:697`) with
  `setFeedbackLevel/hasFeedback` (`Interface.cpp:3034–3043`) in `core/Interface.js`.
  `Actor::UpdateActorConfig` now writes the store from the `"Effect Text Level"`
  dictionary (`Actor.cpp:1574–1575`) — the inert `services.setFeedbackLevel` seam
  was deleted (rule 13). Boot wires `actorServices/displaymsg/script.runtime`
  `hasFeedback` to the canonical function and seeds the store when the dictionary
  exists (unhardcoded `defaults.ini` ships 126; upstream default is 0).
- Canonical `core->config` store (`Interface.h:331`) — `setConfig/getConfig` in
  `Interface.js`; boot registers the host-provided settings at boot.
- `GameControl::SetCutSceneMode` (`GameControl.cpp:2695–2708`) and the
  `setcursorstate` action link (`Actions.cpp:827–839`, CS_HIDEGUI) now call
  `WindowManager::SetCursorFeedback(MOUSE_NONE)` / restore from
  `config.MouseFeedback` through the canonical WindowManager instance — the
  host `setCursorFeedback`/`mouseFeedback` seams are gone.
- Engine index exports added: `hasFeedback`, `setFeedbackLevel`, `setConfig`,
  `getConfig` (alongside the fog/WM stores from r1144).
- Note: `ScreenFlags` members are **enum indices**, so masks are
  `1 << ScreenFlags.Cutscene` (GameControl.js:80, Cutscene=2 → mask 4).
- New pins: `packages/engine/test/interface-feedback.test.js` (4 cases: bitfield
  gate, dictionary-driven store write, config store, cutscene feedback up/down).
- Unit suite green: 3506 tests / 3276 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 52 → 54; GameControl.cpp note extended.

## Round 1146 — LoadEncoding + canonical TLKEncoding struct (2026-11-26)

- Ported `Interface::LoadEncoding` (`Interface.cpp:3045–3093`; :1627–1647 in the
  modern tree) into `core/Interface.js` with the canonical `Interface::TLKEncoding`
  struct (`Interface.h:361`, `StringConversion.h:13–18`, default ISO-8859-1):
  EE game types (`GameType` ending in "ee") short-circuit to `UTF-8` +
  `multibyte`; classic games read `config.Encoding` as an INI — tag
  `"encoding"`, keys `TLKEncoding` (charset) and `NoSpaces` (`zerospace`); the
  wide list GBK/BIG5/EUCKR/SJIS sets `widechar`, `UTF-8` sets `multibyte`.
  Upstream's "lists are incomplete" TODO kept verbatim. Missing stream → ERROR
  log + false (rule 12).
- `DataFileMgr::GetKeyAsString/GetKeyAsBool` argument order is **(Tag, Key,
  Default)** (`DataFileMgr.h:162,165`) — the encoding INI files use tag
  `[encoding]`, keys `TLKEncoding`/`NoSpaces` (unhardcoded shared ships
  `TLKEncoding = GBK` etc.). First attempt had the tag/key swapped; fixed and
  pinned.
- Boot calls `loadEncoding` right after `GameData` exists (Interface init order,
  the ini/stream read) and injects the canonical struct into `GameScript`
  (`runtime.tlkEncoding`) — replacing the injected `windows-1252` default
  deviation (StringConversion.cpp:70–80 reads `core->TLKEncoding`).
- Exports: `getTLKEncoding`, `loadEncoding` (engine index).
- New pins: `packages/engine/test/interface-encoding.test.js` (4 cases: EE
  short-circuit, GBK widechar + NoSpaces, UTF-8 multibyte, logged refusal).
- Unit suite green: 3510 tests / 3280 pass / 0 fail; biome error-level 0.
  Interface.cpp 54 → 57.

## Round 1147 — UpdateMasterScript + GlobalScript/WorldMapName stores (2026-11-26)

- Ported `Interface::UpdateMasterScript` (`Interface.cpp:2653–2674`) into
  `core/Interface.js` with canonical stores for `Interface::GlobalScript`
  (`Interface.h:370`, default `BALDUR`) and `Interface::WorldMapName[2]`
  (`:371`, `{ "WORLDMAP", "" }`).
- **Dug law:** `game->SetScript(GlobalScript, 0)` — scratch index 0 is
  **SCR_OVERRIDE**, not SCR_DEFAULT (`Scriptable.h:33–40`, `Game.cpp:72`). Boot
  previously passed the raw `0`; it now goes through
  `updateMasterScript({ game, loadWorldMap })` with `SCR.OVERRIDE` explicit.
- `GemRB.SetMasterScript` (`GUIScript.cpp:1506–1516`) law captured as
  `setMasterScript(script, wmp1, wmp2, { game, loadWorldMap })`: writes both
  stores, then updates.
- Deviation (thin seam, rule 13): upstream opens a `WorldMapMgr` plugin over the
  two WMP streams; plugin instantiation belongs to the host scheduler, so the
  reload arrives as an injected `loadWorldMap(names)` returning the
  `WorldMapArray`, stored canonically (`getWorldMap()`). Failure paths logged
  (rule 12).
- Boot: `setGlobalScript(config.globalScript ?? "BALDUR")` +
  `updateMasterScript`; `WriteWorldMap` now reads `getWorldMapNames()`
  instead of a boot-local pair. Engine index exports added for all five names.
- New pins: `packages/engine/test/interface-masterscript.test.js` (4 cases).
- Unit suite green: 3514 tests / 3284 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 57 → 60.

## Round 1148 — SavedExtension/ProtectedExtension canonical home (2026-11-26)

- Moved `Interface::SavedExtension` (`Interface.cpp:3052–3067`) and
  `Interface::ProtectedExtension` (:3069–3081) from `GameData.js` to the canonical
  `core/Interface.js` home (rule 1: one canonical home per GemRB module). Tables
  verbatim: save `[".are",".sto",".wmp",".blb"]`, save-last `[".tot",".toh"]`,
  protected `[".exe",".dll",".so"]`; priority measured from the **first** '.'
  case-insensitively — `x.are.bak` → 0 (upstream quirk kept).
  `stupidityDetector` now defaults its guard to the canonical function.
- GameData's mirror methods deleted; boot (`CompressSave` seam + cache purge) and
  `VFS.delTree` docs/tests re-pointed to `Interface.js`; engine index exports
  `savedExtension/protectedExtension`.
- **Cycle lesson:** adding a `GameData.js → Interface.js` import broke ~52 test
  files (`Cannot access 'Scriptable' before initialization` — ESM TDZ at
  `Highlightable.js:27`): Interface.js pulls Scriptable class graphs, so a module
  edge from a class-heavy core file to Interface.js is unsafe even when it only
  uses functions. Canonical-home moves must go through **callers**, not new
  imports from class-init-sensitive files.
- Re-pinned `gamedata-cores.test.js` + `save-pipeline.test.js`; new pins in
  `packages/engine/test/interface-extension.test.js` (3 cases).
- Unit suite green: 3517 tests / 3287 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 60 → 62.

## Round 1149 — GetWorldMap pair, IsAvailable, SlotTypes store (2026-11-26)

- Ported `Interface::GetWorldMap()` (`Interface.cpp:1292–1299`) and
  `Interface::GetWorldMap(area)` (:1301–1306) onto the canonical `worldmap`
  store (`setWorldMap`/`getWorldMap`): both variants run
  `FindAndSetCurrentMap` **and mutate** the current-map index (WorldMap.cpp:548–557)
  before returning `GetWorldMap(index)`. Missing store → ERROR log + null
  (upstream would deref; rule 12 guard marked as port addition).
- `Interface::IsAvailable` (:1287–1290) = `PluginMgr::Get()->IsAvailable(filetype)`
  (PluginMgr.cpp:15–18).
- Canonical `Interface::slotTypes` store: `SlotTable`'s ctor assigns it exactly
  where upstream fills it (`InitSlotTypes` :2737–2740), and
  `getInventorySize()` = `SlotTypes - 1` (`Interface.h:513` — inventory excluded).
- Boot seams re-pointed: game-control `getWorldMap`, `script.runtime.worldmap`
  getter, travel + new-campaign loads now go through `setWorldMap` /
  `getWorldMapForArea` / `getCurrentWorldMap` instead of boot-local lookups.
  Engine index exports added (7 names).
- New pins: `packages/engine/test/interface-worldmap.test.js` (4 cases, incl.
  the current-map mutation).
- Unit suite green: 3521 tests / 3291 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 62 → 64.

## Round 1150 — SetupLoadGame + HandleFlags law (2026-11-26)

- Ported `Interface::SetupLoadGame` (`Interface.cpp:2500–2504`) with the
  canonical `gameToLoad` store (`Interface.h:268–271`: `save` holder +
  `versionOverride` default `GAMVersion::GemRB`) — queueing sets `QF_LOADGAME`.
- Ported `Interface::HandleFlags` (:817–894) verbatim on the canonical
  `quitFlag`/`eventFlagValue` stores:
  - `EventFlag = EF_CONTROL` context clear (:819);
  - `CloseAllWindows` **before** `QuitGame(exit)` (:824–828 — window close
    handlers need game/gamectrl valid);
  - any quit/exit/load/enter detaches the game control + fresh `GlobalTimer`
    (:832–838), clearing `QF_QUITGAME`;
  - `QF_EXITGAME → QF_KILL` and **returns** (:840–843) — no load even if queued;
  - `QF_LOADGAME` drain calls `LoadGame(gameToLoad.save, versionOverride)` and
    resets the holder (:845–849);
  - `QF_ENTERGAME` without a game: ERROR "No game to enter..." + fall back to
    `QF_QUITGAME` (:886–887);
  - `QF_CHANGESCRIPT` → `LoadScript(nextScript)` + `RunFunction(…, "OnLoad")`
    (:889–893).
- Deviations (thin seams, rule 13): window/game teardown, EnterGame's party
  half, and the GUIScript callbacks arrive as injected callbacks — plugin and
  window ownership lives above this store.
- Boot wires the queue: `api.queueLoadGame(saveGameHolder)` → `pumpFlags()` per
  frame; the QF_LOADGAME half unpacks the holder's GAM/SAV/WMP streams into the
  existing `loadSavedGame` path (streams read whole; rule 12 logs an empty
  queue/missing streams). Engine index exports `setupLoadGame/handleFlags/
consumeLoadGame`.
- New pins: `packages/engine/test/interface-handleflags.test.js` (5 cases).
- Unit suite green: 3526 tests / 3296 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 64 → 67.

## Round 1151 — Interface::GameLoop canonical (2026-11-26)

- Ported `Interface::GameLoop` (`Interface.cpp:1892–1911`) into `core/Interface.js`:
  `update_scripts` comes from `!(gc->GetDialogueFlags() & DF_FREEZE_SCRIPTS)`
  (:1895–1898), `GSUpdate` (:2466–2473) runs or freezes the host-owned
  `GlobalTimer`, then — only with a live game — `gc->ChangeMap(GetFirstSelectedPC(true),
false)` when something is selected (:1903–1905), and `game->UpdateScripts()`
  only when the clock advanced (:1906–1910; area scripts ride the game object).
- **Faithfulness fix:** upstream ignores `ChangeMap`'s result; boot's loop used to
  bail out (`return false`) when the retarget failed. Removed — the clock keeps
  advancing and scripts still run (pinned).
- Boot `updateGameLoop` delegates the core half to `gameLoop({game, gameControl,
timer})`; timer sweep + `handleEvents` stay before it (MainLoop order
  :1030–1039). `setUpdateScripts/isFreezed/gsUpdate` boot imports dropped (now only
  used via the canonical path).
- New pins: `packages/engine/test/interface-gameloop.test.js` (4 cases).
- Unit suite green: 3530 tests / 3300 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 67 → 69.

## Round 1152 — HandleGUIBehaviour canonical (2026-11-26)

- Ported `Interface::HandleGUIBehaviour` (`Interface.cpp:1916–1971`) into
  `core/Interface.js`: the dialog-choose ladder (`DialogChoose`: -3 noaction,
  -2 → `EndDialog` (upstream TODO: never called from here), -1 →
  `GUIWORLD.DialogStarted` before `DialogChoose(-1)`, then `NextDialogState`
  only while no continue/end window is queued (:1939–1941)), the last-node
  new-dialog rule (:1943–1948 — the **re-read defaults to 0**, so a fresh -1
  set mid-call survives), and the continue/end window queue (run + NAND-clear
  `DF_OPENCONTINUEWINDOW | DF_OPENENDWINDOW`, :1949–1954). Container half
  verbatim: `CurrentContainer && UseContainer` opens (OR `DF_IN_CONTAINER`),
  losing either closes (NAND) (:1953–1970).
- **Stand-in retired (rule 13):** boot's local `updateDialogBehaviour` body and
  the separate `updateContainerBehaviour` are deleted — the canonical call covers
  both halves; boot passes `vars`/`dialogHandler`/`runGUI` seams and keeps only
  its host-side dialog-event projection. Unused `DF_*` boot imports dropped.
- JS note: upstream local `var` is a reserved word in JS — renamed `chose`
  (behavior unchanged).
- New pins: `packages/engine/test/interface-gui-behaviour.test.js` (6 cases).
- Unit suite green: 3536 tests / 3306 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 69 → 72.

## Round 1153 — CreateTooltip + Tooltip stores canonical (2026-11-26)

- Ported `Interface::CreateTooltip` (`Interface.cpp:1973–1980`) into
  `core/Interface.js` with its canonical members: `TooltipFontResRef`
  (`Interface.h:317`; `ASSIGN_RESREF` default `"TooltipFont"`, `Interface.cpp:1519`,
  overridable from the game ini `resources.TooltipFont`) and `TooltipBG`
  (`Interface.h:319`). Colors come from `displaymsg->GetColor(TOOLTIP/TOOLTIPBG)`;
  empty text (`u""`).
- **Dug law:** `std::move(TooltipBG)` — `CreateTooltip` **consumes** the
  background store; the first tooltip owns the art, later calls get `null`
  (pinned). Store setters/getters added.
- Boot delegates: its inline tooltip construction is gone; boot still builds the
  TooltipBack art (`Interface.cpp:1535–1542` curl frames + rule 12 warnings) and
  hands it to `setTooltipBackground`.
- Fallback colors (`ColorWhite`/`ColorBlack`) stand in only when displaymsg is
  absent — marked port addition (rule 12).
- New pins: `packages/engine/test/interface-tooltip.test.js` (3 cases).
- Unit suite green: 3539 tests / 3309 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 72 → 74.

## Round 1154 — QuitGame + SaveGameIterator store (2026-11-26)

- Ported `Interface::QuitGame` (`Interface.cpp:2476–2496`) into
  `core/Interface.js`: `SetCutSceneMode(false)`; music `HardEnd` **before** the
  game is deleted (:2481–2484 — order matters, pinned); ambient deactivate +
  `musicLoop->Stop()` only when an AudioDriver exists (:2486–2490); game and
  worldmap resets (:2491–2492); `BackToMain` → `SetNextScript("Start")`
  (:2494–2496); `GSUpdate(true)` restarts the clock (:2497). Audio/game-reset
  are thin injected seams (rule 13); a missing game-reset seam is logged
  (rule 12).
- `Interface::sgIterator` store + `GetSaveGameIterator` (:1983–1987); boot
  registers its `SaveGameIterator` and the `pumpFlags` quit-half delegates to
  canonical `quitGame`.
- Lessons refresh (rule 17, audit of r1149–1153): two recurring families —
  reserved-word collisions in ported locals (`var` → `chose`, r1152) and port
  bodies referencing names another module owns (missing `ColorWhite`/`ColorBlack`
  import, r1153; `gamedata` shorthand typo, r1146). Generic prevention added.
- New pins: `packages/engine/test/interface-quitgame.test.js` (5 cases).
- Unit suite green: 3544 tests / 3314 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 74 → 76.

## Round 1155 — Interface::Main frame law canonical (2026-11-26)

- Ported one frame of `Interface::Main` (`Interface.cpp:1029–1083`) into
  `core/Interface.js` as `mainLoopFrame(opts)`: timer sweep (:1029–1039) →
  `HandleFlags` **drain loop** while `QuitFlag` is pending, never past `QF_KILL`
  (:1041–1043) → `HandleEvents` + `HandleGUIBehaviour` only when a game control
  exists, events only when `EventFlag` is set (:1045–1050) → tick gate
  `oneTick = 1000 / Time.ticksPerSec` (:1054–1055) gating `GameLoop` +
  `GlobalColorCycle.AdvanceTime` (:1056–1058), `lastGameUpdate = time` only when
  the tick fires (:1060) → `DrawWindows` (:1065) → DrawFPS counters and the
  `"N.NNN fps"` string math (:1066–1074). The **host owns the `do/while`
  `SwapBuffers` shell** (video is the platform boundary); engine-side seam for
  `HandleEvents` stays boot-injected (its EF slices live above).
- **Deviation removed:** boot's `updateGameLoop` ran `GameLoop` every frame
  (ungated); it now delegates to `mainLoopFrame`, so the game advances at
  `Time.ticksPerSec` exactly like upstream — the port's every-frame loop was a
  one-clock deviation, now gone. Boot keeps only its per-tick trace (port
  addition, specs/logging.md).
- Pump seams extracted (`pumpLoadGame`/`pumpQuitGame`/`pumpCloseWindows`,
  `dialogGuiBehaviourSeams`) shared by `pumpFlags` and the frame.
- New pins: `packages/engine/test/interface-mainframe.test.js` (4 cases: tick
  gate, drain-never-past-KILL, events need gamectrl, FPS counters).
- Unit suite green: 3548 tests / 3318 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 76 → 79.

## Round 1156 — vars/token dictionaries canonical + AskAndExit verified (2026-11-26)

- `Interface::vars` and `Interface::tokens` are now canonical stores in
  `core/Interface.js` (`getDictionary` `Interface.cpp:2012–2015`,
  `getTokenDictionary` `:2016–2019`). Boot's local Maps are gone (rule 13 —
  stand-ins deleted once the upstream home lands); `resetDictionaries()` is the
  thin harness seam for creating a fresh engine in the same JS realm (upstream
  constructs one Interface per process). The `Keyboard Scroll Speed = 64` seed
  lives in the store, matching the old boot default.
- **Duplicate port caught:** an older mechanically-translated `askAndExit`
  existed citing `Interface.cpp:1988–2007` — the real `AskAndExit` is
  `:1090–1104`. The verified canonical port replaces it: movies stop first
  (they eat events), first press → `SetPause(On)` + `AskAndExit=1` +
  `GUIOPT.OpenQuitMsgWindow` + the Info line (:1103), second press →
  `QF_EXITGAME` (:1105–1107). Boot exposes `askAndExit()` on its API.
- **Incident note:** the dictionary insertion accidentally clobbered
  `isAvailable` (edit-anchor overlap); caught by the suite's module-graph
  failure and restored — anchors must be re-read after every edit (lesson file).
- New pins: `packages/engine/test/interface-askexit.test.js` (5 cases).
- Unit suite green: 3553 tests / 3323 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 79 → 81.

## Round 1157 — HandleEvents dispatch canonical, boot stand-in retired (2026-11-26)

- Ported `Interface::HandleEvents` (`Interface.cpp:716–806`) into
  `core/Interface.js` over the canonical `EventFlag` store: SELECTION and
  UPDATEANIM run unconditionally (:718–726); PORTRAIT/ACTION are gated on
  `GetWindow(0,"PORTWIN")`/`GetWindow(0,"ACTWIN")` (:728–744); CONTROL toggles
  `HIDE_CUT` from `CS_HIDEGUI` **before** clearing the flag (:746–751), updates
  `MessageWindow`, and **returns** (:755); SHOWMAP/SEQUENCER/IDENTIFY (upstream
  FIXME body)/OPENSTORE/EXPANSION/CREATEMAZE each return after their script;
  RESETTARGET requires a game control and raises `EF_TARGETMODE` for the **next
  frame** (:788–793); TARGETMODE updates (:795–799); TEXTSCREEN sets cursor
  feedback then `TextScreen.StartTextScreen` (:802–805).
- **Rule 13:** boot's local `HandleEvents` deleted; the loop delegates. The
  interim host's SelectionChanged/UpdateActionsWindow projections ride the
  `runGUI`/`getWindow` seams (the seam reports the host projection as window
  presence) until the CHU windows and GUI scripts land. `consumeControlFlag`
  stays exported (its law is inside the canonical slice now); boot's `loopFlags`
  adapter and unused `EF_*`/`getEventFlag` imports removed.
- New pins: `packages/engine/test/interface-handleevents.test.js` (6 cases —
  slice order, window gates, CONTROL-before-clear + early return, RESETTARGET
  deferral, TEXTSCREEN feedback; the process-wide flag store is cleared per
  harness since upstream owns one Interface per process).
- Unit suite green: 3559 tests / 3329 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 81 → 84.

## Round 1158 — Container + store members canonical, boot stand-ins retired (2026-11-26)

- `Interface::CurrentContainer`/`UseContainer` are canonical members in
  `core/Interface.js`: `GetCurrentContainer` (`Interface.cpp:3477–3480`),
  `CloseCurrentContainer` (`:3482–3492` — `UseContainer=false` first, cleanup of
  empty ground piles via the area's TMap, `-1` when nothing was open),
  `SetCurrentContainer` (`:3494–3502` — abort clears the pointer when the first
  selected PC isn't the actor; `UseContainer` is untouched by the abort).
  `HandleGUIBehaviour` now reads the canonical pair.
- `Interface::CurrentStore` trio canonical: `GetCurrentStore` (`:3504–3507`),
  `CloseCurrentStore` (`:3510–3515` — saves the store through `gamedata`, then
  `BARTER_PC=0`), `SetCurrentStore` (`:3517–3539` — same resRef returns the live
  store; a different resRef **saves** the old one; a missing store clears
  `BARTER_PC`; opening arms `BARTER_PC` with the single selected PC and is NOT
  updated on PC change (upstream comment `:3533`); `owner` sets `SetOwnerID`).
- **Rule 13:** boot's `containerAccess` and `currentStore` locals deleted; boot
  delegates with cleanup/save seams. Boot keeps a documented host-side
  per-actor eligibility read (upstream `GetCurrentContainer` takes no actor) and
  its open/close projections.
- New pins: `packages/engine/test/interface-container-store.test.js` (4 cases).
- Unit suite green: 3563 tests / 3333 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 84 → 87.

## Round 1159 — CutSceneRunner + SetCutSceneMode canonical (2026-11-26)

- `Interface::CutSceneRunner` (`Interface.h:348`) is a canonical store
  (`getCutSceneRunner` `:451`, `SetCutSceneRunner` `Interface.cpp:2429–2432`).
- `SetCutSceneMode` (`:2435–2448`) ported: GameControl gets the mode when one
  exists (:2437–2440); `ToggleViewsVisible(!active, "HIDE_CUT")` is called
  **without** the game member (:2441 — unlike the EF_CONTROL slice, which
  mirrors `CS_HIDEGUI`); entering runs `GUICommonWindows.CloseTopWindow`
  (:2443–2445); **exiting clears the runner** (:2446–2447).
- All boot `core->SetCutSceneMode` seams now delegate to the canonical full law
  (fx_cutscene2 services, GUIScript svc, CHU svc, and `QuitGame`'s `:2478`
  call), and `setCutSceneRunner/getCutSceneRunner` moved off GameControl (the
  runner is an Interface member). Boot's runner local deleted (rule 13).
- New pins: `packages/engine/test/interface-cutscene-mode.test.js` (4 cases).
- Unit suite green: 3567 tests / 3337 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 87 → 89.

## Round 1160 — slotTypes query family canonical (2026-11-26)

- Ported the whole `Interface::slotTypes` query family (`Interface.cpp:2803–2868`)
  into `core/Interface.js` over the canonical store: `FindSlot` (:2803–2811 —
  first row whose slot matches, **0** when none), `QuerySlot`, `QuerySlotType`,
  `QuerySlotID`, `QuerySlotTip`, `QuerySlotEffects`, `QuerySlotFlags` (each
  guarded by the `SlotTypes` bound, returning 0), and `QuerySlotResRef`
  (:2855–2862 — blank resref out of range).
- **Dug correction:** the bound is `idx >= SlotTypes` where `SlotTypes` is the
  slottype.2da **row count**; `Interface.h:513`'s `SlotTypes - 1` is the
  inventory-size helper, not the query bound. The port's initial off-by-one
  guard (rows−1) dropped the last row; fixed and pinned.
- Boot's inventory/game-service `querySlot*` seams now delegate to the canonical
  functions (rule 13: the slot table is an Interface member, not game-local
  access).
- New pins: `packages/engine/test/interface-queryslot.test.js` (3 cases).
- Unit suite green: 3570 tests / 3340 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 89 → 92.

## Round 1161 — itemTypeTable canonical store + AC/crit queries (2026-11-26)

- `Interface::itemTypeTable` (`Interface.h`) is a canonical store
  (`setItemTypeTable`/`getItemTypeTable`); the itemtype queries now live as
  Interface-level exports mirroring `Interface.cpp:2869–2922`: armor/shield
  failure and skill penalty (0 when the type isn't equipped-slot or out of
  range), `GetCriticalMultiplier` default **2**, `GetCriticalRange` default
  **20**, plus `CanUseItemType` (:2924–3010) and `CheckItemType` (:3011–3014).
- Boot registers the table from `InitItemTypes` and its `actorServices`/api
  seams delegate to the canonical exports (rule 13: `core->` member access, not
  game-local object access). Actor spell-failure and Inventory
  `CacheWeaponInfo` read the same law.
- New pins: `packages/engine/test/interface-itemtype.test.js` (2 cases, incl.
  the before-`InitItemTypes` fallbacks).
- Unit suite green: 3572 tests / 3342 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 92 → 94.

## Round 1162 — UpdateWorldMap, GetToken, Roll canonical (2026-11-26)

- `Interface::UpdateWorldMap` (`Interface.cpp:2624–2652`) ported into
  `core/Interface.js`: open a fresh wmp stream through the plugin; a failed
  open logs `ERROR "Could not update world map {}"` and leaves the old map
  (:2629–2632); the new array **carries over the status of previously existing
  areas by resref** (`SetAreaStatus(..., BitOp::SET)`, :2639–2648); then the
  canonical `worldMapInstance` store is swapped and `WorldMapName[0]` re-armed
  (:2650–2651). Boot's local port deleted (rule 13) — boot now supplies only
  the WMPImporter seam (stream bytes, parse+build inside `open`, rule-12 log
  where upstream's `Open` is silent).
- `GetToken` (:2021–2029) canonical over the tokens store (fallback passthrough).
- `Roll` (:2250–2265) canonical export delegating to the `RNG.js` law holder
  (dice/size guards, `dice > 100 → add + dice*size/2` shortcut); all boot
  seams (`fxctx`, script dice services, pickpocket) now go through it.
- New pins: `packages/engine/test/interface-worldmap-update.test.js` (3 cases).
- Unit suite green: 3575 tests / 3345 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 94 → 96.

## Round 1163 — GameFeatures canonical store (2026-11-26)

- `Interface::GameFeatures` (`Interface.h:698`) is a canonical GFFlags store in
  `core/Interface.js`: `SetFeature` (`Interface.cpp:1387–1390`), `ClearFeature`
  (:1392–1395), `HasFeature` (:1397–1400), plus `setGameFeatures` for the bulk
  install parsed from `[resources]` by `LoadGemRBINI` (:1584–1591).
- Boot installs the parsed set and `hf` now reads the canonical store
  (a host-injected `hasFeature` remains allowed for tests only — rule 13: the
  engine owns the flag store; modules consult `core->HasFeature`).
- New pins: `packages/engine/test/interface-features.test.js` (2 cases).
- Unit suite green: 3577 tests / 3347 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 96 → 98.

## Round 1164 — SanitizeItem canonical entry (2026-11-26)

- `core->SanitizeItem` (`Interface.cpp:3298–3340`) now has its canonical export
  in `core/Interface.js`, delegating to the `Inventory.js` law holder (the same
  cites, including the static `SanitizeCharges` :3260–3286: `UseAsLibrary`
  early-out, magic/empty-header charge clearing, depleted rechargeable items
  kept, the bg2 0-charge-gem `max(1, Charges)` hack). The law stays single-homed;
  Interface owns the `core->` entry point like `Roll`/`QuerySlot*`.
- New pins: `packages/engine/test/interface-sanitize.test.js` (4 cases —
  stacked/equipped reset, MAGICBIT undroppable→magical, stackable arming, slot
  flag mirror + auto-identify).
- Unit suite green: 3581 tests / 3351 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp 98 → 99.

## Round 1165 — ApplySpell/ApplySpellPoint canonical entries (2026-11-26)

- `core->ApplySpell` (`Interface.cpp:3648–3659`) and `core->ApplySpellPoint`
  (:3661–3674) now have canonical exports in `core/Interface.js` over a
  spell-core store (`setSpellCore`). The spell law holders stay where they are
  (projectile/spell paths); an Interface→GameScript import edge is forbidden by
  lessons-learned r1148, so the delegates are lazy. A missing core returns
  `false` with an ERROR log (rule 12 — upstream only logs nothing when the
  _spell_ is missing).
- Boot registers the core (Actor-side `applySpell` via projectile services,
  point path via `fxctx`) and `script.runtime.applySpell/applySpellPoint` now
  reach the `core->` home.
- New pins: `packages/engine/test/interface-applyspell.test.js` (2 cases).
- Unit suite green: 3583 tests / 3353 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99 (`ApplyEffect`/`ApplyEffectQueue`, the
  `Load*` family and table readers remain unported).

## Round 1166 — ApplyEffect/ApplyEffectQueue law ported (2026-11-26)

- Ported the real effect-application law into `core/Interface.js`:
  `ApplyEffect` (`Interface.cpp:3679–3688` — null effect returns 0; a single
  effect travels through a **fresh** `EffectQueue`), `ApplyEffectQueue`
  (:3690–3694, the `Point(-1,-1)` sentinel overload) and the full overload
  (:3703–3717): immunity check first (:3710); a `-1` reflect redirects onto the
  caster **only when the caster is an actor** (:3712–3717) and the result
  **survives as -1** when the effects are applied; `SetOwner(caster)` (:3718);
  `AddAllEffects` returning `FX_NOT_APPLIED` drops the result to 0
  (:3720–3722). Upstream's FIXME (:3698 — AddAllEffects applies outside
  `Actor::RefreshEffects`, so pcf functions may not run on first application)
  is carried in the doc comment.
- **Rule 13:** boot's local `applyEffectQueueCore` duplicate deleted; boot
  delegates to the canonical `applyEffectQueueAt`, and `script.runtime.applyEffect`
  reaches the `core->` entry with a `createQueue` seam (`new EffectQueue(fxServices)`).
- New pins: `packages/engine/test/interface-applyeffect.test.js` (5 cases).
- Unit suite green: 3588 tests / 3358 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99 (Load*/table-reader family pending).

## Round 1167 — GetEffect canonical (:3721–3736) (2026-11-26)

- `Interface::GetEffect` ported into `core/Interface.js`: the effect resource is
  read through `gamedata` and **never freed here** (it is cached, :3723);
  `level` arms `Power` with upstream's rules — `-1` keeps it, `0` becomes `1`
  (:3728–3731) — and `Pos` is stamped (:3734). A missing resource returns
  `null` with an ERROR log (rule 12; upstream is silent there).
- Boot wires `script.runtime.getEffect` to the canonical entry through the
  gamedata seam.
- New pins: `packages/engine/test/interface-geteffect.test.js` (3 cases).
- Unit suite green: 3591 tests / 3361 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99 (save-swap and Load* family pending).

## Round 1168 — SwapoutArea law corrected (:3739–3776) (2026-11-26)

- Re-read `Interface::SwapoutArea` against the port and fixed three deviations:
  **cache removal only on refusal/failure/empty size**, not after a successful
  write (:3762–3772 — upstream leaves the freshly cached area readable; the old
  port deleted the cache entry on success too); a missing ARE importer returns
  **-1** (:3754–3757); the `GetStoredFileSize > 0` gate drives the stream write
  (:3758–3761, streams autofree on return). `AF_NOSAVE` keeps DEBUG log + cache
  removal (:3747–3752).
- Engine mechanics match: `CacheFileStream.close()` commits into the cache
  directory (`FileCache.js:46–54`), so the success path refreshes rather than
  forgets the entry.
- New pins: `packages/engine/test/interface-swapout.test.js` (2 cases).
- Unit suite green: 3593 tests / 3363 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1169 — LoadPlugins law, ThrowException, audio member stores (2026-11-26)

- `Interface::LoadPlugins` (`Interface.cpp:1153–1190`) ported: `SkipPlugin` /
  `DelayPlugin` arm the `plugin_flags_t` store (`PluginLoader.h:13–24`,
  SKIP/DELAY); MESSAGE logs "Starting Plugin Manager…" / "Plugin Loading
  Complete…"; **zero plugins throws** (:1182); `RunInitializers(config)` runs
  after the walk (:1184); a missing required plugin (2DA/INI/TLK/BAM) throws
  (:1186–1190). The directory walk is a seam — `PluginLoader.js` is ledger
  "replaced": ES-module imports stand in for dlopen (rule 11 preserves the
  upstream call order, the loader body is platform).
- `ThrowException` canonical: logs ERROR and throws the message to boot
  (upstream aborts the process; a library cannot exit — recorded deviation).
- Interface audio members are canonical stores with getters
  (:1312–1331): `AudioDriver` (`GetAudioDrv`), `AudioSettings`, `AmbientMgr`,
  `AudioPlayback`. Boot registers the injected audio proxy; `QuitGame`'s
  `:2486–2490` seam now reads `GetAudioDrv()`.
- New pins: `packages/engine/test/interface-loadplugins-audio.test.js` (4 cases).
- Unit suite green: 3597 tests / 3367 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1170 — InitVideo / InitAudio law (2026-11-26)

- `Interface::InitVideo` (`Interface.cpp:1083–1092`) ported: MESSAGE log, driver
  selected by `config.VideoDriverName` (PluginMgr.getDriver seam), throw on
  missing driver (:1087–1089) and on `Init() == GEM_ERROR` (:1090–1092).
- `Interface::InitAudio` (:1095–1149) ported behind platform seams: sound driver
  (`Failed to load/initialize sound driver` throws), MusicMgr holder (throw),
  music list dispatch — `songlist` col 1 when `HAS_SONGLIST`, else the
  `override/music` table col 0 for bg1/pst (:1114–1122), `resdata`/`sounds` INI
  load on `RESDATA_INI`/`SOUNDS_INI` (:1124–1133), SFX channel table (:1136–1140),
  `audioSettings.SetScreenSize({Width,Height})` (:1142), then
  AmbientMgr / AudioPlayback(defaultSounds) / SpatialMonitor / MusicLoop members
  (:1144–1148). Accessors: GetMusicMgr, GetIniResdata, GetMusicLoop,
  GetAudioSpatialMonitor.
- **Dug store conflict:** `VideoDriver` already had a canonical home as the
  `Video.js` ES live binding (`Video.h:206`, assigned at Interface.cpp:1086);
  my Interface-local store duplicated the export and broke every boot test.
  Single home kept (rule 4): Interface's `GetVideoDriver` reads the live binding;
  `initVideo` installs through `Video.js`'s `setVideoDriver`.
- **Boot deviation (recorded):** the headless harness has no video plugin yet, so
  boot logs WARNING "No Video Driver Available" instead of upstream's
  `ThrowException` — the throw law stays pinned by the unit test.
- New pins: `packages/engine/test/interface-initvideo-audio.test.js` (5 cases).
- Unit suite green: 3602 tests / 3372 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1171 — LoadSprites ground-circle block ported generically (2026-11-26)

- The PST ground-circle block (`Interface.cpp:1226–1243`) now runs in
  `loadSprites`: `MAX_CIRCLE_SIZE` = 3 (`Interface.h:194`); an empty
  `GroundCircleBam[size]` is inert (:1228); a factory missing or with
  `GetCycleCount() != 6` throws "Failed Loading Ground circle bitmaps..."
  (:1230–1234); the six frame-0 sprites land in `GroundCircles[size][i]`,
  scaled by `VideoDriver::SpriteScaleDown` when `GroundCircleScale[size]`
  (:1236–1240).
- **Dug finding:** upstream never writes `GroundCircleBam` (declared only at
  `Interface.h:310`); the block is dead code for every game today. The port keeps
  the law generic (rule 15) with `setGroundCircle(size, bamRef, scale)` as the
  host/PST-ini arm point, and `getGroundCircle(size, index)` exposes the table.
- New pins: `packages/engine/test/interface-groundcircle.test.js` (3 cases; the
  cursor stub must reach IE_CURSOR_WAY = 46 to survive the cursor law).
- Unit suite green: 3605 tests / 3375 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1172 — GetFirstSelectedPC canonical home + server stores (2026-11-26)

- `Interface::GetFirstSelectedPC` (`Interface.cpp:3573–3594`) moved from Game.js
  to its upstream home in `core/Interface.js`: lowest `InParty` slot among the
  selected PCs (:3583–3588), `forced` → `FindPC(1)` (:3589–3591), empty party →
  null (:3576–3578). Game.js now delegates with itself as the roster — the law
  holder is Interface, and no class-graph edge INTO Interface.js is created
  (lesson r1148).
- `GetFirstSelectedActor` (:3596–3603, `game->selected[0]`) ported as the
  canonical actor getter.
- Canonical holders added: `ProjectileServer` store + `GetProjectileServer`
  (:1304–1307) — boot registers the live server; `GuiScriptEngine` store with
  getter/setter (Interface.h member).
- Re-ran the full Interface.cpp unported census (case-insensitive method names):
  remaining real gaps are Autopause, GetAnimationFPS, GetDeathVarFormat,
  GetRumour, GetListFrom2DA, InitItemTypes, LoadGame, LoadGemRBINI, Main,
  ReadDamageTypeTable/ReadGameTimeTable/ReadItemTable/ReadRandomItems,
  RegisterOpcodes, ResolveRandomItem, ResolveStatBonus, ApplyTooltipDelay,
  CanMoveItem, DragItem, DisableGameControl, DisableMusicPlaylist, DelSymbol.
- New pins: `packages/engine/test/interface-selected.test.js` (4 cases).
- Unit suite green: 3609 tests / 3379 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1173 — GetAnimationFPS + GetRumour canonical homes (2026-11-26)

- `Interface::GetAnimationFPS` (`Interface.cpp:4244–4257`) now lives in
  `core/Interface.js`: `animfps.2da` row-name lookup (case-insensitive ResRef
  compare), first match's column 0, missing table/row →
  `ANI_DEFAULT_FRAMERATE` (Animation.h:19). GameData delegates through a
  boot-injected `getAnimationFPSImpl` — GameData must not import Interface.js
  (lesson r1148 TDZ); a missing delegate returns the default with an ERROR log
  (rule 12). Animation.js imports are cycle-free (Region/RNG/Sprite2D only).
- `Interface::GetRumour` (:3551–3570) canonicalized: DLG importer (:3552),
  `GetDialog` failure → ERROR "Cannot load dialog" + -1 (:3556–3560), selected
  PC (:3561), forced `RandomNumValue` rerandomize (:3562 — the script runtime
  owns the value, GameScript.cpp:1874), random eligible state's StrRef
  (:3564–3568). Boot's local duplicate deleted (rule 13); the GUIScript percent
  roll gate (:7815–7823) stays in its own home.
- Brace mishap caught during the GameData delegate edit (stray `}` broke the
  class, 421 test failures) and an accidental Region-import replacement were
  fixed in-round.
- New pins: `packages/engine/test/interface-rumour-fps.test.js` (4 cases).
- Unit suite green: 3613 tests / 3383 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1174 — GetListFrom2DA canonical home + lists cache (2026-11-26)

- `Interface::GetListFrom2DAInternal` (`Interface.cpp:4128–4141`) and
  `Interface::GetListFrom2DA` (:4143–4150) now live in `core/Interface.js`, with
  the `lists` cache as the Interface store (`Interface.h:295`): column 0 as
  unsigned dword rows, a missing table yields an empty list that is cached like
  any other (:4145–4148 — the cached call returns the same array instance).
- GameData's local `lists` map and its body were deleted (rule 13); GameData
  delegates through a boot-injected `getListFrom2DAImpl` (GameData must not
  import Interface.js — lesson r1148 TDZ); a missing delegate answers `[]` with
  an ERROR log (rule 12). `resetLists()` clears the cache on a game reload.
- New pins: `packages/engine/test/interface-lists.test.js` (3 cases); the
  existing `gamedata-cores` list test now exercises the delegate path.
- Unit suite green: 3616 tests / 3386 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1175 — DeathVarFormat canonical store (dedupe) (2026-11-26)

- `Interface::DeathVarFormat` (`Interface.cpp:168–169`) now lives in
  `core/Interface.js`: default `"SPRITE_IS_DEAD{}"`, IWD2's `"_DEAD{}"` armed at
  LoadGame when `IWD2_DEATHVARFORMAT` is set (:584–586), exposed by
  `GetDeathVarFormat` (:919–922). Boot arms it right after `setGameFeatures`.
- **Dedupe (rule 13):** Actor.js's feature-switch getter (:6386) and its
  KillBody format copy (:2931 ← `Actor.cpp:5495`), plus StatTriggerLinks' NumDead
  copy (:500 ← `Triggers.cpp:632–660`) now read the Interface store instead of
  re-deriving the format per call. The upstream format is chosen once at LoadGame,
  not per-trigger — the copies were a behavioral fork.
- Verified faithful this round (no changes needed): `DelSymbol` (:2095–2105),
  `DisableGameControl` (:3625–3629 — cutscene/null guard),
  `ApplyTooltipDelay` (:4259–4276 — PST [0,119]×21 vs [0,100]×25, INT_MAX = never),
  `DisableMusicPlaylist` (:987–992 star entry), `CanMoveItem` (:3632–3645).
- New pins: `packages/engine/test/interface-deathvar.test.js` (2 cases); the
  `stat-trigger-links` NumDead test now arms the canonical store.
- Unit suite green: 3618 tests / 3388 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1176 — PlayMovie law + engine-side overhead text (DOM stand-in deleted) (2026-11-26)

- **Interface::PlayMovie (`Interface.cpp:2107–2248`)** ported for real, replacing
  the TODO stub: star refusal (:2109), `mvesnd` movie/sound override (:2114–2127),
  music `hardEnd` + ambient `deactivate` + speech stop BEFORE opening the player
  (:2129–2140), subtitle dictionary switches (:2145–2149), the movie's `.mov`
  table + `MovieFontResRef` font into `IESubtitles` (:2151–2206 — digit-only frame
  rows, palette rows skipped :2164, `upper_bound` forward-only lookup :2180–2187,
  BGEE cream default :2159), borderless `NoSounds` modal window (:2222–2229),
  cutscene restore when already live (:2231–2234), `SaveConfig` of the played flag
  (:2244–2246). Deviations, both commented: the engine 2DA store uppercases headers
  so `GetColumnName(0) == "Frame"` (:2196) is compared case-folded
  (2DAImporter.js:97); `saveConfig` uses the canonical `{config, dictionary}` store.
- **Canonical stores added to `core/Interface.js`** for the globals the new law
  reads: `gamectrl` (`setGameControl`/`getGameControl` — `core->GetGameControl()`),
  global `displaymsg` (`setDisplayMessage`/`getDisplayMessage`, `Interface.cpp:554`),
  and the GetString string sources (`setGetStringSeams`) so engine-side callers
  without a seams argument (IESubtitles::SubtitleAtFrame :2187) resolve strings;
  boot wires all three. A missing string source logs ERROR and returns "" (rule 12).
- **Overhead text is engine-drawn (rule 13).** `OverHeadMsg::draw` now implements
  the whole `OverHeadText.cpp:131–197`: onscreen-scroll delay (:135–138),
  `displaymsg->GetColor(FLOAT_TXT_ACTOR/INFO/OTHER)` by owner type (:142–151),
  expiry (:158–161), fade alpha `255−(delay−elapsed)/10` (:162–167), anchor
  `Region(owner − Point(100, heightOffset) − viewport.origin, 200×400)` (:170–172),
  PST scroll `−2`/tick with `maxScrollOffset` lift (:173–176), the EE/IWD2
  translucent `0x9f` contrast background rect sized by `StringSize` +
  `ExpandAllSides(3)` + recenter (:179–193), then `TextFont->Print(CENTER|TOP)`
  (:194). `OverHeadText.draw()` (:104–127) drops expired slots keeping reserved
  slot 0; `Map::DrawOverheadText` (:1183–1201) walks info-points → containers →
  doors → actors in reverse, called from `Map::DrawMap` (:1173) like upstream.
  The host's DOM label stand-in (`apps/game/world-labels.js`, `#world-labels`
  layer, `.world-label*` CSS) is DELETED; the host syncs `GameControl.viewport`
  to the rastered world rect each frame (camera/zoom stays the platform seam), so
  head labels land where upstream puts them. Draw seams arrive as injected
  services (video, getTextFont, displaymsg, getGameControl) — NOT an Interface
  import in `OverHeadText.js`: the Scriptable→OverHeadText→Interface cycle hit the
  known TDZ class (lesson r1148, `Cannot access 'Scriptable' before initialization`).
- Pins: `overhead-text.test.js` rewritten for the paint law (anchor math, viewport
  shift, bg rect, fade, scroll, owner colors, expiry); `map-background.test.js`
  pins the owner walk incl. reversed actors; `interface-playmovie.test.js` (6)
  pins refusal order, subtitle switches, cutscene restore, `IESubtitles` frames.
- Unit suite green: 3629 tests / 3399 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1177 — Autopause canonical; PlayMovie cutscene-bit fix; save-slot deletes outside a draft (2026-11-26)

- **Interface::Autopause (`Interface.cpp:4076–4101`) moved from boot into
  `core/Interface.js`** (its upstream home): the "Auto Pause State" dictionary bit
  gate (:4078–4082), quiet pause via canonical `SetPause` with `PF_QUIET`
  (:4084), the red `ApUnusable + flag` constant through the canonical `displaymsg`
  store (:4088), and the tail: with "Auto Pause Center", `MoveViewportTo(target,
true)` and `SelectActor(..., SELECT_REPLACE)` only for actors whose EA is below
  `EA_GOODCUTOFF` (:4090–4098). Boot keeps a thin wrapper supplying the core-member
  seams (dictionary, displaymsg, gamectrl, game). Pins:
  `packages/engine/test/interface-autopause.test.js` (4 cases).
- **PlayMovie precedence bug fixed** (`Interface.js`): `… & (1 << 2 !== 0)` masked
  bit 0, not `ScreenFlags::Cutscene` (`1 << 2`, `GameControl.js:80`) — a live
  cutscene would have been reset on movie exit (:2231–2234).
- **Save-slot deletes outside a draft (platform-web `save-filesystem.js`):** the
  browser adapter refused `unlink`/`removeDirectory` whenever no save draft was
  open, so `SaveGameIterator::DeleteSaveGame` (`SaveGameIterator.cpp:706–714`) and
  the overwrite backup cleanup (`delTree` + `removeDirectory`) flooded
  "no save in progress" errors and leaked pruned backup dirs. Upstream VFS allows
  those deletes (`VFS.cpp:480–496, 637–655`); the adapter now performs them for
  paths under the save tree, mutates the overlay immediately, and the directory
  removal queues the manifest publish (re-applying the delete if a queued save
  published in the meantime). Writes outside a draft stay refused — that guard is
  the platform boundary, not engine law. Pin in
  `packages/platform-web/test/save-filesystem.test.js`.
- Unit suite green: 3634 tests / 3404 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1178 — WaitForDisc full law (Interface.cpp:4216–4230) (2026-11-26)

- The stub in `core/Interface.js` became the real port: run
  `GUICommonWindows.OpenWaitForDiscWindow(disc)` (:4218), then loop
  `windowManager.drawWindows()` (:4220), `PathJoin(config.CD[disc−1], path)` +
  `FileExists` (:4222–4223), and on a hit re-run the function with no argument
  to close the window (:4224–4225) while `swapBuffers() === GEM_OK` (:4229).
  Platform seams: `runGuiFunction`, `windowManager`, `config.CD`, `fileExists`,
  `swapBuffers`. A missing script engine logs ERROR and returns (rule 12 —
  upstream would crash on the null script engine).
- Pins: `packages/engine/test/interface-waitfordisc.test.js` (3 cases — hit
  closes immediately, poll repeats while swapping, stop on refused swap).
- Unit suite green: 3637 tests / 3407 pass / 0 fail; biome error-level 0; web
  bundle builds. Interface.cpp stays 99.

## Round 1179 — DisplayStringCore/VC canonical; SFXChannel enum; voice-length seam (2026-11-26)

- **`DisplayStringCore` (`GSUtils.cpp:468–557`) and `DisplayStringCoreVC`
  (:434–466) are now canonical in `core/GameScript/GSUtils.js`**; boot delegates.
  The law: invalid strref with no sound → nothing (:469); "Subtitles" adds
  `DS_CONSOLE` unless the head text is off-screen (:472–479); `ONSCREEN_TEXT`
  (PST) or an unsubtitled actor clears `DS_CONSOLE` (:481–487); the string
  block's own sound wins (:489–499); console limb → `displaymsg.displayString`
  (NONAME) or `displayStringNameRef` with `MSGPARTY` for party speakers
  (:497–510); head/area limbs → `overHead.setText(text, true, append)` and
  `overHead.fixPos(Pos)` (:512–517); audio limb picks `SFXChannel` — party
  slot, monster at `EA >= EA_EVILCUTOFF`, else dialog (:522–531), spatial
  config unless PC/cutscene/dialog (:535–538), `PlaySpeech` vs `Play` (:540–546),
  ticks = `defaultTicksPerSec * length / 1000`, `SetAnimatedTalking` (CIRCLE)
  and `SetWait` (:547–555). VC: Limbo guard (:436–439), CONST (:444), verbal
  constant wins, soundset WAV (PC folder prefixed, :453–464) otherwise;
  `DS_RESOLVED` is 1024 (`ScriptFlags.js`), the old boot delegate used 32
  (`DS_SILENT`) — fixed by the canonical port.
- **`SFXChannel` enum ported** into `core/Audio/AudioSettings.js`
  (`AudioSettings.h:14–35`). Found two wrong channel constants: Projectile's
  Missile was 20 → 19, ScriptedAnimation's Hits was 11 → 18.
- **Boot audio seam** computes the voice length synchronously from the WAV/ACM
  header (`soundDurationMs`) and returns a handle, so `DS_WAIT`/`DS_CIRCLE`
  land on the same tick like upstream; `resolveSpeech` stays as the async
  service other call sites use. Missing `AudioSettings` presets → plain sink
  (DEBUG log rule 12) until that class is ported.
- Pins: `packages/engine/test/gsutils-display-string.test.js` (9 cases).
- Unit suite green: 3646 tests / 3416 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1180 — WindowManager HotKey / CloseAllWindows canonical (2026-11-26)

- `WindowManager::HotKey` (`GUI/WindowManager.cpp:313–329`) and the hotkey
  registration (:49–51) are now engine-side: Ctrl-F toggles fullscreen via the
  video driver and mirrors the dictionary "Full Screen" (:317–321); the grab
  pseudo-key (`GEM_KEY.GRAB`) toggles input grab (:322–324); held-key repeats
  never fire (:314). Registration happens in `setEventMgr` — port deviation,
  upstream registers in the ctor because it owns the EventMgr; here the host
  constructs it and attaches it. The host wires the two toggles to the engine
  `VideoDriver` (`apps/game/gui-window.js`).
- `CloseAllWindows` (:304–310): force `DestroyOnClose` on every window and
  close it; the upstream `assert(windows.empty())` became a logged refusal
  (rule 12). Boot's `guiHooks.windowManager.closeAllWindows()` (:824/:854 law)
  now hits the real method instead of a missing host shim.
- Pins: `packages/engine/test/gui-windowmanager-hotkey.test.js` (4 cases).
- Unit suite green: 3650 tests / 3420 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1181 — STAT_CON_/STAT_INT_ vocabularies (Interface.h:204–217) (2026-11-26)

- `STAT_CON` (HP_NORMAL/WARRIOR/MIN/REGEN/FATIGUE/TNO_REGEN — FATIGUE and
  TNO_REGEN share value 4 upstream, kept) and `STAT_INT` (LEARN/MAXLEVEL/
  MAXNUMBER, pst's wisdom tables) ported into `core/Interface.js` and exported.
  Actor.js's constitution-bonus seams already pass the NORMAL/WARRIOR modes;
  the enums name the modes instead of bare magic numbers at future call sites.
- Pins: `packages/engine/test/interface-vocab.test.js` (3 cases).
- Unit suite green: 3653 tests / 3423 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1182 — Map::DeleteActor canonical (Map.cpp:1773–1795) (2026-11-26)

- The private `#deleteActor` duplicate became the public canonical
  `AreaMap.deleteActor(idx)`: `actor->Stop()` (:1777), `Game::LeaveParty`
  demoting a PC (:1778–1780, seam-injectable), `ClearSearchMapFor` (:1782),
  `SetMap(nullptr)` + `AreaName.Reset()` (:1784–1785), **objectStencils erase**
  (:1786 — the private copy missed it), and the list splice (:1793). Upstream's
  conditional `delete actor` (:1788–1790, store-held actors survive for the
  save) is a JS no-op: GC owns lifetime, so no dead-reference hazard exists;
  the store case is documented rather than emulated. Callers (queue cleanup
  :2453 law, summons removal :2050 law) now use the public method.
- Pins: `packages/engine/test/map-delete-actor.test.js` (2 cases).
- Unit suite green: 3655 tests / 3425 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1183 — Control::MaxValueRange / GetValueRange (2026-11-26)

- `Control.MaxValueRange` static (`Control.h:160`, `Control.cpp:24`) and the
  ctor's `SetValueRange(MaxValueRange)` (:29) are explicit now;
  `getValueRange()` (:163) added; `setValueRange`'s default max uses the same
  constant instead of a bare `0xffffffff`. `ScrollBar.copy` (:18–25) keeps
  relying on the range copy (:24).
- Pins: `packages/engine/test/gui-control-range.test.js` (3 cases).
- Unit suite green: 3658 tests / 3428 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1184 — TextArea deferred history trim via Interface::SetTimer (2026-11-26)

- Replaced the port's synchronous 100-line trim with upstream's deferred law:
  `AppendText` (:446–462) clears the pending `historyTimer` (:448), measures
  `ContentHeight` **before** appending (:452–453 — the timer therefore arms on
  the append that finds history already past `100 * LineHeight`), and arms a
  one-shot `Interface::SetTimer` at 500 ms (:455–459); `TrimHistory` ends with
  `ClearHistoryTimer` (:443); `clearHistoryTimer` (:419–424) invalidates. The
  old "no timer seam" deviation comment is gone — `Interface::SetTimer`
  (`Interface.cpp:4232–4236`, `core/Interface.js`) is the canonical seam, swept
  by the main-loop `updateTimers`. Net effect matches upstream: after the trim,
  height is limit + the newest row.
- `gui-hud.test.js` now sweeps timers before asserting the near-100-line bound;
  new pins in `gui-textarea-history.test.js` (2 cases). Lesson noted: the
  engine `Font::StringSize` contract mutates `metrics.numChars` — stub fonts in
  tests must honour it.
- Unit suite green: 3660 tests / 3430 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1185 — AudioSettings class + PlaybackConfig structs (2026-11-26)

- `core/Audio/AudioSettings.{h,cpp}` ported whole: the `sndchann` name map
  (:11–37), `GetChannelByName` returning `SFXChannel::count` for unknowns
  (:46), `UpdateChannel` clamp (:63–64, unknown rows logged DEBUG — rule 12),
  `GetChannelHeight` (only Actions is off the ground, :69–72),
  `GetVolumeByChannel` (:78–81), dictionary volumes default 100 (:87),
  EFX flag (:102), and all ten `ConfigPreset*` (:105–234). Integer divisions
  keep upstream truncation (:157, :175, :194); `ConfigPresetDirectional` maps
  orient_t onto the math-plane angle exactly (:140–144). `PlaybackConfig.h:19–47`
  structs (`AudioPoint`, `AudioPlaybackConfig`) ported with defaults.
- DI deviation (rule 14): the dictionary comes through the ctor seam instead of
  `core->GetDictionary()`. Boot now wires `setAudioSettings` (Interface.js
  canonical store) with the dictionary, runs the `ReadSoundChannelsTable` law
  (`Interface.cpp:957–980`) once GameData exists — boot's audio setup happens
  before GameData, so the read lands later than upstream's initAudio tick
  (deviation recorded here) — and `SetScreenSize` from the config resolution
  (:1142). `displayStringSvc.audio.settings` is no longer null, so
  `DisplayStringCore`'s env/spatial voice presets (`GSUtils.cpp:533–537`) are
  real now.
- Pins: `packages/engine/test/audio-settings.test.js` (5 cases).
- Unit suite green: 3665 tests / 3435 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1186 — AudioPlayback + PlaybackHandle (Playback.cpp) wired as the audio path (2026-11-26)

- `core/Audio/Playback.{h,cpp}` ported: `PlaybackHandle` (:12–55 — length,
  `IsPlaying`, `SetPosition` re-applies the channel height :38, `Stop` resets the
  holder), and `AudioPlayback` — the preset dispatch (:61–92, `AudioPreset` →
  `ConfigPresetDialog/EnvVoice/ScreenAction/SpatialVoice/ByChannel/Directional`),
  the core `Play(resource, config)` (:94–122, housekeeping first, buffer cache,
  driver source, `activeSources`, spatial-monitor registration :116–119),
  `PlayDefaultSound` (:124–152 over the `defsound` list), `PlaySpeech`
  (:154–178 — one persistent source, interrupt = stop, returns the buffer
  length), `StopSpeech` (:180–186), `GetBuffer` (:188–209, LRU capacity 40 from
  `Playback.h:54`; `BufferInUse` from `BufferCache.h:23–27` protects in-use
  entries), `Housekeeping` (:211–220).
- Boot wiring (rule 13 — the raw-byte playback stand-ins are now fallbacks only):
  the host audio proxy gains the AudioBackend contract (`loadSound`,
  `createPlaybackSource`) — volume mixing mirrors `SDLAudio.cpp:108`
  (chunk = channelVolume) × `:156` (channel = masterVolume) as one WebAudio
  gain; spatial mixing is a plugin detail, not ported. `defsound.2da` is read
  into `gameData.defaultSounds` (`Interface.cpp:543`; upstream throws — boot
  logs WARNING instead, headless tolerance). `AudioPlayback` is registered via
  `setAudioPlayback` (`Interface.cpp:1145`); `displayStringSvc.playback` and
  `playDefaultSoundIdx` delegate to it once it exists.
- Bug fixed while wiring: `displayStringSvc.inCutScene` evaluated
  `flags & (1 << 2 !== 0)` (precedence) — now `(flags & (1 << 2)) !== 0`,
  matching `ScreenFlags::Cutscene`.
- DI deviation (rule 14): `core->GetGame()` has no engine global; the spatial
  monitor receives `services.currentAreaName()`.
- Pins: `packages/engine/test/audio-playback.test.js` (5 cases) + the earlier
  `audio-settings.test.js` (5).
- Unit suite green: 3670 tests / 3440 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1187 — SpatialMonitor ported and wired (occlusion for spatial sound) (2026-11-26)

- `core/Audio/SpatialMonitor.{h,cpp}` ported: ctor reads
  `GetAudioDrv()->HasOcclusionFeature()` (:16), `AddHandleToMonitor` (:18–41 —
  skips inactive/non-spatial sources, evaluates immediately :40),
  `UpdateSoundEffects` (:43–54), `UpdateSoundForHandle` (:56–65 — source
  identity, single evaluation), `EvaluateOcclusion` (:67–92 — area mismatch,
  viewport `PointInside`, `Map::IsVisible` fog), `Housekeeping` (:94–103).
  Deviation: `std::weak_ptr` has no JS equivalent — a source counts as expired
  when it reports finished (documented in the file header).
- Callers wired to the canonical monitor (`Interface.cpp:1146` store, new
  `setAudioSpatialMonitor`): `Map.updateFogSoundEffects` (Map.cpp:3080/:3113)
  and `GameControl.moveViewportTo` (GameControl.cpp:1791) get
  `services.updateSoundEffects`.
- Platform boundary: WebAudio has no OpenAL occlusion pause; the host audio
  adapter gained `setVolume(handle, v)` (platform-web audio.js) and
  `setOccluded` mutes/reveals the source gain instead (deviation recorded here).
  Backend reports `hasOcclusionFeature` = true (AudioBackend.h:83 default false).
- Pins: `packages/engine/test/audio-spatial-monitor.test.js` (4 cases).
- Unit suite green: 3674 tests / 3444 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1188 — Ambient + AmbientMgr ported; ARE main-ambients live (2026-11-26)

- `core/Audio/Ambient.{h,cpp}` ported: flag vocabulary (:13–18), fields,
  `GetTotalGain`/`GetTotalInterval` variance capped at half the base
  (cpp:17/:27), `GetTotalPitch` base 100 uncapped (:35–38), `GetSound`,
  `SetActive/SetInactive`.
- `core/Audio/AmbientMgr.{h,cpp}` ported: `AmbientSource.Tick` law (:197–287 —
  enabled + `appearance × timeslice` gate, interval init/wait, random vs
  sequential selection (:228–232), out-of-range stop (:241–247),
  Main-vs-Point preset (:259), gain capture (:260), pitch (:276–278),
  continuous `nextdelay = length` (:283)), `GetBuffer` (:289–310) over the
  shared `AudioBufferCache` (capacity 60, AmbientMgr.h:87), `Enqueue`
  (:312–323), `IsHeard` (:327 — squared-free `Distance <= radius`), `HardStop`
  (:330–336), `SetVolume = ambient × gain / 100` (:341), manager
  reset/remove/set (:32–101), activate/deactivate (:103–139), `IsActive`
  (:141–150), `Tick` delay-min law (:171–193, minute fallback :173,
  `SCHEDULE_MASK` half-hour offset).
- `BufferCache.h` got its canonical home: `BufferCacheEntry` +
  `AudioBufferCache` moved from Playback.js into `Audio/BufferCache.js`
  (rule: one home per module).
- ARE law: `SetupMainAmbients` (AREImporter.cpp:458–481 — Ambient2 wins,
  ENABLED|LOOPING|MAIN|NOSAVE, appearance all 24 hour bits, radius 50
  REFERENCE_DISTANCE) and the day/night schedule (`GetSongs` :483–520, day
  bits 6–18, night XOR, same-ref merge) now build the map's ambient list at
  import time.
- Boot wiring: `AmbientMgr` registered in the canonical store
  (`Interface.cpp:1144`); map services carry it (`Map.cpp:230/:2749`
  RemoveAmbients); `GameControl.moveViewportUnlockedTo` drives
  `SetListenerPosition` (GameControl.cpp:1723, seam already ported); the
  threaded `Play` loop runs as `tick(getMilliseconds())` per frame
  (deviation — JS hosts have no engine threads). Backend gained
  `get/setListenerPosition`, `hasOcclusionFeature`, per-source
  `setVolume`/`setPlaybackRate` (platform-web audio.js; pitch mirrors OpenAL
  percent).
- Pins: `packages/engine/test/audio-ambient.test.js` (6 cases).
- Unit suite green: 3680 tests / 3450 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1189 — AudioBackend contract ported (2026-11-26)

- `core/Audio/AudioBackend.{h,cpp}` ported as the engine-side platform seam:
  `STREAM_QUEUE_MIN_SIZE` (:15), `AudioBufferFormat` with upstream integer
  byte math `GetNumBytesForMs` (:22–25) and field-wise `operator==` (:27–30),
  `SoundBufferHandle.Disposable` (:36), the full `SoundSourceHandle` method
  set (:40–57), `SoundStreamSourceHandle` incl. the SDLAudio `Reclaim`
  default no-op (:64), `AudioBackend` with `StreamMode` (:78–79), the
  upstream `HasOcclusionFeature` default `false` (:83), and the per-backend
  goodie `SetReverbProperties` default no-op (:93). JS has no pure-virtual:
  abstract members throw `…is abstract`, which keeps the contract honest at
  the seam (deviation recorded here).
- Boot adapter already honours the contract (`loadSound`,
  `createPlaybackSource`, `hasOcclusionFeature`, `get/setListenerPosition`,
  per-source `setVolume`/`setPitch` → WebAudio gain/playbackRate; the
  listener follows `GameControl.moveViewportUnlockedTo` →
  `SetListenerPosition`, GameControl.cpp:1723). platform-web audio.js gained
  `setPlaybackRate` (OpenAL pitch percent mirror).
- Pins: `packages/engine/test/audio-backend.test.js` (3 cases).
- Unit suite green: 3683 tests / 3453 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1190 — MusicLoop + MUSImporter ported; music is live engine-side (2026-11-26)

- `core/Audio/MusicLoop.{h,cpp}` ported: stream handle from
  `CreateStreamable(ConfigPresetMusic())` (:17–20), `StreamMode::POLLING`
  pacing (:22, :87 — 30 ms vs 1 ms), `Load` fixed 16-bit stereo format +
  even half-size chunk buffer (:40–49, "OGGReader does not like odd sizes"),
  drain-before-load (:36–38), ramp-up eight eighth-second buffers (:98–101),
  exhausted stream → `MusicMgr::PlayNext()` (:103–107), `FillBuffers`
  exhaust law (:113–137), `UpdateVolume/Pause/Resume/Stop` (:56–77).
  Thread → frame `tick(now)` (deviation: JS hosts have no engine threads);
  async-decode `ready` park added (platform boundary, documented).
- `plugins/MUSImporter/MUSImporter.{h,cpp}` ported: playlist parse exactly per
  the cpp token walk (:50–139 — `fillVar` advances by token length, MUSString
  caps at 9 chars, the `@`-alias branch leaves the pointer at `@`), Start loop
  target vs sequential wrap (:141–158), End/HardEnd (:159–180), SwitchPlayList
  PST-infinite-song guard (:182–202), PlayNext law (:204–235), PlayMusic name
  mangling — `mx9000`/`mx0000` subfolders, `SPC` passthrough, BG2
  `PLName/PLName+name` (:242–262), `IsCurrentPlayList` ignoring `.mus`
  (:265–269).
- Boot wiring: MusicLoop + MUSImporter in the canonical stores
  (`Interface.cpp:1109` holder, `:1147–1148` loop), `Map.enterAreaMusic` reads
  `services.musicMgr` (:2639–2676), StartMusic action drives
  `switchPlayList` (Actions.cpp:1884–1912), frame loop ticks the MusicLoop.
  Platform seams: playlist file via the host filesystem, sound decode via
  `audio.decodeMusic` (WebAudio), streaming sink via
  `audio.createMusicStream` (chunked AudioBuffers scheduled back-to-back —
  SDLAudio's queue law mirrored at the platform boundary).
- Pins: `packages/engine/test/audio-music.test.js` (11 cases).
- Unit suite green: 3694 tests / 3464 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1191 — PlayAreaSong wired to the music manager; Font clip crash fixed (2026-11-26)

- Boot now runs `Interface::ReadMusicTable` (Interface.cpp:1110–1119:
  `songlist` col 1 with HAS_SONGLIST, else the override `music` table col 0)
  into the engine `musiclist`, and map services carry
  `getMusicPlaylist`/`disableMusicPlaylist` (Interface.cpp:981–992 — out-of-range
  → `*`, disable writes `*`).
- `timeOfDay` seam ports `GameScript::TimeOfDay(0)` (Triggers.cpp:3965–3978):
  DAY = hours 7–21; dusk/dawn/night treated as night. (Not `Game::IsDay`,
  whose 6–20 law belongs to the day/night raster — a different upstream
  function.)
- Browser boot found `Font::RenderText` reading `video.screenClip` (undefined
  property) instead of `VideoDriver->GetScreenClip()` (Font.cpp:254) — fixed to
  the engine Video method; overhead text no longer throws per frame.
- `Map::PlayAreaSong` law pinned (Map.cpp:2222–2281): Invalid/-2 → day/night
  selection, star → end + silent-area memo, failed switch → disable entry,
  Battle → combatCounter 150, restart=false keeps the current playlist.
- Pins: `packages/engine/test/map-music.test.js` (5 cases).
- Unit suite green: 3699 tests / 3469 pass / 0 fail; biome error-level 0; web
  bundle builds.

## Round 1192 — host video stand-in deleted; the engine Video is the driver (2026-11-26)

- `apps/game` now builds **one** engine `Video` (`@grb/platform-web/canvas-video`,
  the SDLVideo.cpp:368–482 mirror) over the game canvas and passes it to
  `bootEngine`; the interim `createVideoService` adapter is retired from the host
  (rule 13: port → visible path → delete). Its `BlitSpriteRegion`
  (`Video.h:153`) was absent, so `Font::DrawGlyph` (Font.cpp:148–160) crashed the
  frame as soon as overhead text blitted a glyph.
- The module `platform-web/src/video.js` stays only as the legacy seam pinned by
  its own unit tests; nothing in the live host imports it.
- Gates: 3699 unit tests / 3469 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1193 — GUIScript callbacks wired; video event seams closed (2026-11-26)

- `GUI_SCRIPT_MODULES` gained **GUICommonWindows**; `runGUIScript` now supplies
  the GUI service object when a caller passes no args (the Python API's implicit
  `core->` context arrives as boot's `dialogGuiSvc`, with the fields
  `GUICommonWindows.UpdateAnimation` uses: `GameGetSelectedPCSingle`,
  `GetEquippedQuickSlot` (GUIScript.cpp:11004–1116 → `inventory.GetEquippedSlot`),
  `GetSlotItem`, `GetItem`, `LoadTable`, `GetPlayerStat/SetPlayerStat`,
  `HasResource`, `GetGameVar`). The EF_UPDATEANIM callback
  (Interface.cpp:723–726) no longer logs "not available".
- The canvas driver implements the remaining platform-boundary video seams:
  `PollEvents` (SDLVideo.cpp:502–528 — browser events arrive through the host's
  DOM listeners, nothing to pump) and `Wait` (Video.cpp:194–203 — frame pacing
  is the host's `requestAnimationFrame` cap; an engine-side sleep would block
  the UI thread). Both recorded as deviations per rule 13.
- Gates: 3699 unit tests / 3469 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1194 — Window scale buffers ported (2026-11-26)

- `Window::UseScaleBuffer/DropScaleBuffer` (Window.cpp:718–736 / :712–716) are
  engine logic now: `RecreateBuffer` forces a rebuild (:144), `WillDraw` pushes
  the scaled buffer on top of the back buffer (:175–178), `DidDraw` pops it and
  blits it fully onto the back buffer (:206–209), and a disabled window darkens
  the _scaled_ rect (:162–163). The percent law keeps upstream's guards: same
  percent is a no-op unless forced; 100 % drops the buffer.
- `Region::Scale` (Region.cpp:242–250) re-centres the origin with int division —
  verified against the oracle, not "origin preserved".
- Pins: `packages/engine/test/window-scale-buffer.test.js` (4 cases).
- Gates: 3703 unit tests / 3473 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1195 — Window debug outlines ported (2026-11-26)

- `Window::DidDraw` now carries the `DebugMode::WINDOWS` overlay
  (Window.cpp:192–205): screen clip cleared, `WindowManager::DrawHUD` HUDLock
  taken (JS disposable), focus view outlined white, hover blue expanded −5,
  tracking red expanded −10. Scale-buffer composition follows (:206–209),
  matching upstream order.
- Pins: 5 cases in `packages/engine/test/window-scale-buffer.test.js`.
- Gates: 3704 unit tests / 3474 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1196 — GUI callback dispatch and overhead text regression (2026-11-26)

- `Interface::HandleEvents` requests `GUICommonWindows.UpdateAnimation`
  (Interface.cpp:723–726). The JS export is lower camel case, so named GUI
  dispatch now resolves that spelling; the callback's resource extension is
  translated to an SClass_ID before ResourceManager lookup. Unknown types log
  and return false. Bound MessageWindow callbacks retain their default arguments.
- A headless canvas-driver test draws an actual overhead message through the
  real Font and Video contracts, pinning the clip and glyph-blit integration
  behind the reported rendering exceptions. The screenshot's font appearance
  still needs comparison with the game font and upstream rendering.
- Imported doors now receive `SetEventFlag` through their map services, so
  `Door::SetDoorOpen` requests the target-mode refresh (Door.cpp:138). A real
  AR0603 door pins the event. WED wall groups remain a separate gap.
- The boot wrapper for `DisplayStringCoreVC` now calls its GSUtils implementation
  (GSUtils.cpp:434–466) instead of recursively calling itself. The EE soundset
  integration test proceeds past recursion but still fails to emit audio.
- The file report's status/percentage validation applies to must-port files;
  host seams and replacements have their own statuses and are excluded.

## Round 1197 — container inventory item lookups (2026-11-26)

- `Map::AddContainer` supplies the live GameData item lookup and release to
  container inventories, including newly created ground piles. Previously the
  inventory default always returned null, marking valid ARE items weightless and
  logging `Invalid item` despite their ITMs being available.
- `Inventory::CalculateWeight` silently loads and releases each item reference
  after reading weight (Inventory.cpp:137–155). Actor inventories now receive
  the release seam too. Synthetic imported-container/pile and real EE area tests
  pin weight and reference-count balance. In the EE area diagnostic, the 19
  invalid-item errors disappeared; headless-video and door warnings remain.
- Follow-up to r1196: the EE `DisplayStringCoreVC` integration fixture now
  supplies a speaker position, the unsigned invalid strref `0xffffffff`, and
  enabled subtitles. Both the soundset fallback and subtitle path pass through
  the corrected dispatch; the previous no-audio result used `-1` in the fixture.

## Round 1198 — shared WED door walls (2026-11-26)

- WED's wall polygon table now includes the door polygon ranges, and spatial
  buckets and `DoorTrigger` reference the same polygon objects
  (WEDImporter.cpp:192–217,255–275,352–407; AREImporter.cpp:911–934).
  A door state change disables the inactive group and invalidates the stencil
  (Door.cpp:27–40). Synthetic fixtures and real EE doors pin both states.
- The current loader obtains WED terrain after ARE entities, so it attaches the
  groups to the existing `DoorTrigger` and applies the loaded state once after
  construction. This ordering bridge avoids repeating `SetDoorOpen` and its
  gameplay triggers. Day/night terrain changes keep the original wall groups,
  while initial PST door tile base state honours `REVERSE_DOOR`
  (AREImporter.cpp:410–430,911–916).
- WED hover baselines are promoted to runtime `WF_BASELINE`, and PST polygons
  acquire `WF_COVERANIMS`; authored polygon bounds are retained
  (WEDImporter.cpp:286–301,305–347). The EE area diagnostics
  no longer contain the 30 legacy door-trigger warnings; two other core warnings
  remain in the strict diagnostic test.

## Round 1199 — new-campaign saves and cache filename identity (2026-11-26)

- Boot installs the default-constructed `SaveGameAREExtractor` that Interface
  owns before any save is loaded (Interface.h:368, Interface.cpp:2533). An
  empty extractor's retained-area copy succeeds (SaveGameAREExtractor.cpp:16–20),
  allowing a fresh campaign to write its first SAV. The existing BG2:EE and
  classic timed-inventory round trips now reach and pass their restoration checks.
- Cache output, open and compressed-entry existence checks now identify paths
  case-insensitively (FileCache.cpp:20–36, FileStream.cpp:91–105). Extracting
  `ar0602.are` and later swapping out `AR0602.are` replaces one cache file;
  previously both names entered the next SAV and its parser rejected it.
  Synthetic cache and BG2:EE browser save/reload/resave tests cover this path.
- The browser save preview fixture now compares the restored BMP with the
  actual scaled sprite. `Video::SpriteScaleDown` uses quantized gamma lookup
  tables even for uniform colours (Video.cpp:17–23,243–265); a headless test
  pins the resulting 123/46/66 pixel from a 123/45/67 source.
- The running-save overwrite identity/blob seam remains to be audited: the
  save iterator is not yet given the live extractor and byte-based load calls
  do not carry a slot identity. The immutable input archive currently allows
  copying retained entries into a different slot.

## Round 1200 — one live BAM factory and action-bar frames (2026-11-26)

- Boot's resource-cache facade now delegates BAM factory reads to GameData's
  canonical `Factory` (`GameData.cpp:310–328`, `Factory.cpp:14–28`). Previously
  the facade and GameData independently decoded and cached the same BAM, so
  action-bar state images were distinct from the engine's corresponding frames.
  The standalone resource-cache fixture path keeps its own loader until a
  GameData resolver is installed; the live engine uses the canonical registry.
- `BAMImporter` forwards the animation-FPS delegate as well as the injected
  clock to `AnimationFactory` (`AnimationFactory.cpp:15–23`); a synthetic test
  pins object identity, one read, configured FPS and clock. Both stock EE and
  classic action-bar tests pass.
- The gameplay-options test now pins its initial Mouse Scroll Speed input at
  10 after checking the actual configured startup value. The shared default is
  15; at a 30 FPS cap `Interface::Main` produces a 30-pixel step, not the
  test's previous hard-coded 20 (Interface.cpp:996–1013,3541–3544). The
  slider still changes the explicitly pinned value to 15 and the step to 30.
- The EE boot/area diagnostic test now verifies the headless video warning,
  optional missing projectile, and pre-world-map `UpdateMasterScript` warning
  at boot, then requires no additional warnings from the sampled area loads.
  Previously it combined both phases while expecting only the projectile.

## Round 1201 — container GUI dispatch and cutscene pause (2026-11-26)

- The loop invokes the bound Container and MessageWindow GUI modules without
  injecting dialogue services, matching `Interface.cpp:1959–1967`. Container
  opening and closing now run through the bound window services; headless tests
  exercise the real classic and EE container paths.
- `Interface::InCutSceneMode` tests the cutscene bit using its flag index
  (`Interface.cpp:2452–2462`, `GameControlDefs.h:27–33`). The previous check
  used the index as a mask and could allow a soft pause during a cutscene.
  The pause fixture now uses the same bit representation as GameControl.
- Classic-data tests now model a current-area accessor and assert the actual
  configured heal-on-rest value, while separately testing a missing dictionary
  key; those fixtures had diverged from the engine contracts.

## Round 1196 — Responder stack ported onto View/Control (2026-11-26)

- `Responder::responderStack` (ViewInterfaces.h:57–64, :91) is modelled on the
  engine `View` base: every view reports `isExecutingResponseHandler()`, and
  `Control::PerformAction` keeps the handler on the stack for its whole
  duration (exception-safe pop), so reentrant `Focus` callbacks stay suppressed
  exactly as upstream.
- `Window::InActionHandler` (Window.cpp:618–627) checks every control's stack,
  then the window's own responder stack.
- Pins: `packages/engine/test/window-responder-stack.test.js` (3 cases).
- Gates: 3719 unit tests / 3486 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1197 — scheduler result ownership ported (2026-11-26)

- `PathFinderScheduler` gained the upstream trio: `IsPathCalculated`
  (PathFinderScheduler.cpp:137–141), `TakeCalculatedPath` (:151–160 — moves the
  path, the entry stays), `TakeCompletedRequest` (:162–170), `RemoveFoundPath`
  (:172–179). The old `takeCompletedPath` (delete-on-read) is deleted — its
  delete-on-take diverged from the law (a timeout-published empty result must
  remain "calculated" until consumed).
- `Movable::DoStep` now polls exactly upstream (:341–355): calculated → take
  path + request → `OnPathCalculated`; vanished → hand-resolve the movement
  state. `OnPathCalculated` drops the scheduler entry (:707).
- Pins updated in `pathfinder-scheduler.test.js` / `pathfinder-worker.test.js`.
- Gates: 3719 unit tests / 3486 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1198 — Interface::StartGameControl ported (2026-11-26)

- `startGameControl(factory, width, height)` (Interface.cpp:701–710) is engine
  logic: the screen region (:705), the `GC` alias (:707), the canonical
  `gamectrl` store; the upstream `assert(gamectrl == nullptr)` (:703) becomes a
  logged refusal that keeps the live instance (rule 12). The `GameControl`
  constructor needs injected services, so it arrives as a factory — the thin DI
  seam for `new GameControl(screen)`.
- Boot's inline `new GameControl` + `viewAddAlias` + `setGameControl` trio is
  deleted (rule 13); boot calls `startGameControl` with its services closure.
- Pins: `packages/engine/test/interface-start-game-control.test.js` (2 cases).
- Gates: 3721 unit tests / 3488 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1199 — Button::SetPushOffset ported (2026-11-26)

- `Button::SetPushOffset` (Button.cpp:685–688) — the pressed-state offset the
  GUI scripts tune (`GUIClasses.py:332`; `pst/FloatMenuWindow.py:190` zeroes
  it). The engine keeps `pushOffset` as a `Point`; DrawLabel-style nudges read
  it (:315–316 equiv).
- Pin: `packages/engine/test/button-push-offset.test.js`.
- Gates: 3722 unit tests / 3489 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1200 — PlaybackHandle::GetSourceHandle ported (2026-11-26)

- `PlaybackHandle::GetSourceHandle` (Playback.cpp:21–24) is the accessor the
  SpatialMonitor keys on (`SpatialMonitor.cpp:21`, identity compare at `:60`);
  the engine's direct `.source` reads are replaced with it, and the spatial
  tests now build real `PlaybackHandle`s instead of ad-hoc stubs.
- Gates: 3722 unit tests / 3489 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1201 — Button::TooltipText ported (2026-11-26)

- `Button::TooltipText` (Button.cpp:396–438): disabled/`IE_GUI_BUTTON_NO_TOOLTIP`
  buttons contribute nothing; the dictionary key _Hotkeys On Tooltips_ prefixes
  the hotkey name (`Esc`, `Enter`, `PgUp`, `PgDn`, `F1..F16`, else `towupper`)
  — the FIXME kept: names stay unlocalized like upstream. `tooltip || QueryText()`
  (:433), `name + ": " + text` (:434–435), View base fallback (:437).
- `Control::QueryText` base (Control.h:157) added; subclasses override later.
- Pins: `packages/engine/test/button-tooltip-text.test.js` (4 cases).
- Gates: 3726 unit tests / 3493 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1202 — music file-size bug fixed; audio classes exported (2026-11-26)

- Boot's `getSound` playlist reader read `filesystem.size` (the whole VFS mount
  length) instead of the opened music file's own size — any playlist track would
  over-read or fail. Now `openSync(p)` then `readSync(0, f.size)` (boot.js:2233–
  2234), matching the engine's per-file read contract.
- `packages/engine/src/index.js` exports `MusicLoop` and `MUSImporter` alongside
  `AmbientMgr`, so host code can construct the audio stack through the package
  API rather than deep paths.
- Gates: 3726 unit tests / 3493 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1203 — projectile audio path canonicalized (2026-11-26)

- Boot's `audioSvc` (AudioSettings presets + AudioPlayback::Play) is now shared
  by DisplayString AND `projectileServices` — Projectile::MissileSound /
  ExplosionSound take the upstream canonical path
  (`Projectile.cpp:327–332`, `:1492`, `:1787`) instead of the one-shot fallback.
- `StopSound` was a home-grown variant (nulled the handle, cleared SOUND2);
  upstream stops only (`:528–533`) — the pointer and `PSF_SOUND2` stay so
  `UpdateSound` respawns the arrival sound (`:540–548`). Fixed + pinned:
  `packages/engine/test/projectile-missile-sound.test.js` (4 cases), which also
  pins the uint32 law of `SOUND2` (`0x80000000` masks via `>>> 0` in JS).
- Gates: 3730 unit tests / 3497 pass / 0 fail; biome error-level 0; web bundle
  builds.

## Round 1204 — letterbox upscale keeps GemRB's pixel-for-pixel blit (2026-11-26)

- Browser screenshots showed the overhead text and tooltip glyphs smeared: the
  host letterboxed the fixed 1024×768 frame through the browser's **default
  bilinear CSS upscale**. GemRB never scales its GUI — `SwapBuffersImp` blits
  each pushed buffer pixel-for-pixel (`SDL20Video.cpp:293–313`), and BAM fonts
  are authored pixel art. The unavoidable platform boundary (CSS scale) is now
  nearest (`canvas.style.imageRendering = pixelated`) in `apps/game/main.js`,
  so engine glyphs, overhead text and CHU chrome stay crisp exactly as upstream.
- No engine change: the box/offset/fade law of `OverHeadMsg::Draw`
  (`OverHeadText.cpp:131–197`) is pinned by `overhead-text.test.js` (16 cases)
  and matches upstream, including the EE contrast layer (`:179–192`, BG2EE's
  `HasEEEffects=1` in the vendored gemrb.ini).
- Gates: biome error-level 0; unit suite green; `npm run build:web` OK.

## Round 1205 — save TLK empty-string law (2026-11-26)

- `ResolveAuxString` returned `null` for missing/damaged entries; upstream
  returns an **empty string** with `Length=0` (`TlkOverride.cpp:269–284`).
  Ported. `TLKImporter::GetString` now distinguishes the two routing rules:
  reserved classic refs take the aux answer verbatim (so a missing BIO/OVERRIDE
  ref is blank, `TLKImporter.cpp:363–372`), while an EE combined override of a
  normal ref only applies when the aux entry is PRESENT (`LocateString`,
  `TlkOverride.cpp:240–252`) — an entry storing `""` blanks the string, a
  missing entry leaves the base talk table.
- Pinned in `tlk-override.test.js` (classic segments, EE UTF-8 combined,
  damaged offsets now yielding `""`); TLK/string/display suites 92/88→92/92.

## Round 1206 — SpriteScaleDown pinned (2026-11-26)

- `Video::SpriteScaleDown` / `SpriteGetPixelSum` (`Video.cpp:217–241, 243–268`)
  verified against the oracle and pinned headlessly
  (`packages/engine/test/video-sprite-scale-down.test.js`, 3 cases): the
  `ratio×ratio` block is summed in gamma-10 and averaged back to gamma-22,
  pixels packed little-endian (`R` in the low byte, fmt `:234`), and the new
  sprite's frame origin is divided by the ratio (`:237–238`).
- Upstream's `assert(ratio > 0)` (`:246`) becomes a logged ERROR refusal in JS
  (rule 12); invalid input never reaches the division.
- Gates: biome error-level 0; suite green; web bundle builds.

## Round 1207 — BucketPriorityQueue rewritten as the upstream chunk pool (2026-11-26)

- The engine's open-set was a Map-of-chunks approximation. Replaced with the
  faithful `BucketPriorityQueue.h` port: `Reserve(cellCount)` sizes the slot
  pool by the invariants (`:46–77`), `Push(point, cell, cost)` moves an
  already-queued cell (`:83–106`), `Pop()` jumps buckets through the
  `OccupancyBitmap` and scans only the lowest bucket for the exact minimum
  (`:110–137`), `Clear()` bumps the search generation and memsets only the
  dirty bucket range (`:148–177`), and `TakeChunk/FreeChunk` implement the
  bump-pointer + free-list pool (`:215–234`).
- dug law: **`Pop` must copy the Entry before `Detach`** (`:132–138`) — Detach
  moves the bucket's last entry into the hole, which is that very slot; reading
  after Detach duplicates an entry (found headlessly: duplicate pops and wrong
  routes). The port copies `point`/`cell` first, marks the cell not-queued
  before Detach (`:134–135`).
- `PathFinder::FindPath` now uses the upstream queue contract (`push(point,
cell, cost)`, `pop()` returns the `SearchmapPoint`), pinned in
  `find-path.test.js` (dedupe + exact-cost order `[7,2,4,0,3,5,1]` — ties
  follow the chunk scan, hole-fill moves).
- Gates: biome error-level 0; suite 3733/3500/0; web bundle builds.

## Round 1208 — TextContainer content model ported; SpanSelector OptSpans (2026-11-26)

- `TextContainer.cpp/.h` replaced the lines/segments stand-in (rule 13) with the
  faithful content model: `Content`, `TextSpan` (+`TextLayoutRegion`),
  `ImageSpan`, `ContentContainer` (`contents`, `layout`, `layoutPoint`,
  `Margin`) and `TextContainer`. Ported laws with cites: the wrap loop
  (`:75–147`, incl. the `goto newline` jump), `String::npos` = whole remainder
  (`:161–164`), `LayoutInFrameAtPoint` `-1` flex frames incl. the `frame.h=-1`
  → `rgn.w - p.y` upstream quirk (`:56–73`), `LayoutContentsFrom` exclusion
  juggling + RESIZE grow without recursion (`:512–586`),
  `DeleteContentsInRect` (`:588–610`), `LayoutAtPoint` binary search
  (`:433–467`), cursor laws (`:689–907`), `InsertText/DeleteText` via
  `FindContentForChar` (`:909–967`).
- dug law: **`InsertContentAfter` relayouts from the _new_ content**
  (`:343–354`) — the engine had advanced past it, so appended spans never got
  a layout region (colored markup rendered invisible; TextArea options blank).
- dug law: **`UpdateTextFrame` sets the container to `h=0`** (`TextArea.cpp:294`)
  — the container auto-grows with wrapped content; without it `ContentHeight`
  stayed the pane height and AutoScroll/ScrollBar overflow never happened.
- Owner bug: "node process gets memory leak in infinite loop!!!" — the wrap
  loop spun when a segment fit 0 chars (dropped upstream assert `:167`) and
  `slice(numPrinted, -1)` treated `indexOf` `-1` as a count. Fixed: `npos`
  handling + logged refusal that stops the wrap (rule 12); `emptyPrints` cap
  (`:199–202`) bounds the upstream release path.
- `TextArea::SpanSelector` ported upstream: it is a `ContentContainer`, each
  option is an `OptSpan` (`TextArea.h:58–72`) with a right-aligned numbered
  `TextSpan` sized to `numFrame` plus a flex (`w=-1`) option `TextSpan`
  (`TextArea.cpp:26–57`); `SizeChanged` re-stacks rows from the margin origin
  (`:78–95`); touch-spacing preserved. The old concatenated-text option
  containers are gone.
- Marked port addition (rule 12): `DeleteContentsInRect` with contents but no
  layout (font metrics unavailable) erases all contents directly — upstream
  asserts a real font in `LayoutContentsFrom`; leaving stale text behind was
  the observed bug (GUISAVE slot overwrite appended instead of wiping).
- Consumers moved to the upstream API: `TextEdit::setText` (`:91–102`),
  `TextArea.trimHistory` (`:440`), `Font.stringSizeWidth(string, width, out)`
  (`Font.cpp:539–567`), `TextArea.queryText` via `selectedSpan->Text()`; tests
  re-pinned to layout regions (`gui-controls`, `gui-draw`, `gui-textedit`,
  `gui-text-paragraph`, `gui-spanselector`, `gui-markup`, `gui-console`,
  `gui-movie`, `gui-records`, `gui-songs`, `gui-script-window`).
- Gates: biome error-level 0; suite 3733/3500/0; web bundle builds.

## Round 1209 — TextArea::UpdateScrollview dialog-scroll law ported (2026-11-26)

- `TextArea.cpp:311–348` ported as `updateScrollview()`: with `AutoScroll` and a
  dialog node the options are seated below the text (`textFrame.y = h`,
  `h = options.frame.h`), the node is scrolled to `nodeBounds.y - LineHeight`,
  and on `GFFlags::DIALOGUE_SCROLLS` (`dialogueScrolls` game-feature seam —
  PST sets it; BG2:EE false) the remembered `dialogScrollTarget` animates with
  500ms instead of the blank-height absorb (`:331–336`). Plain path: just
  `scrollview.Update()`, then re-seat (:344–348). Call sites moved upstream:
  `AppendText:501`, `ClearText:749`, `ClearSelectOptions:648`,
  `SetSelectOptions:714`.
- dug law: **`dialogBeginNode` is a `Content*`, not a boolean**
  (`TextArea.h:181`, `:686` — the LAST text content before options are
  appended). The engine's boolean made `BoundingBoxForContent` impossible; the
  scroll law tracks that content's layout bounds.
- dug law: **`UpdateTextFrame` returns the container frame by value**
  (`:306–309`) — `UpdateScrollview` mutates the returned Region to seat the
  options, so the JS port must return a copy, not the live frame object.
- Tests pinned the law at the call site (`gui-textarea-scroll.test.js`:
  options below text, node scroll target, anim 500 vs blank-absorb branch,
  clear path) since `ScrollView::ScrollTo` clamps internally.
- Gates: biome error-level 0; suite 3736/3503/0; web bundle builds.

## Round 1210 — View::OnMouseDrag default law (2026-11-26)

- A case-insensitive census of `View.cpp/.h` showed every upstream method has
  an engine home except the inline virtual `View::OnMouseDrag` (`View.h:141`),
  which returns `TracksMouseDown()`. The engine dispatched drag via optional
  chaining (`this.onMouseDrag?.(me) ?? false`), so views without an override
  stopped tracking mid-drag — a stand-in behavior, replaced by the base law
  (rule 13). Dispatch sites `View.cpp:830` (touch gesture) and `:841`
  (buttonStates) now call the base method.
- Gates: biome error-level 0; suite 3736/3503/0; web bundle builds.

## Round 1211 — ARE door impediment cells retain their coordinate type (2026-11-26)

- `AREImporter::GetDoor` reads the impediment lists directly into
  `SearchmapPoint` (`AREImporter.cpp:935–947`). Ordinary points let door
  painting work through their numeric fields but left the collision
  rectangle without an origin. The importer now preserves the tile type
  and `Door::BlockedOpen` calls `ToNavmapOrigin` directly (`Door.cpp:201–229`).
- The GPL demo fixture tests collision against an actor inside an imported
  tile and checks its jump mark. The authored classic opening now progresses
  through the scripted door sequence, including subsequent dialogue.

## Round 1212 — save the current Interface world map (2026-11-26)

- Boot removes its second reference to the loaded WMP. `WriteWorldMap`
  uses the canonical store that `UpdateWorldMap` replaces
  (`Interface.cpp:2624–2652,3847–3884`). A new boot clears the store before
  campaign load so it cannot inherit a prior boot's WMP.
- The classic save regression swaps the world map, changes an area status,
  saves a slot, and reads the changed status from the slot's WMP.

## Round 1213 — fresh Interface owns its GameControl (2026-11-26)

- A new Interface starts with null `gamectrl` and an empty world map
  (`Interface.h:292,305`). Rebooting in the same JS realm resets those
  stores alongside the dictionaries before starting that Interface.
  `StartGameControl` still guards against duplicate construction within a
  single boot (`Interface.cpp:701–710`).
- The classic save/reload test verifies that a second boot gets a fresh
  control and that its configured quicksave key saves the loaded game.
  Previously the reused control captured the first boot's key dispatch.

## Round 1214 — authored background fonts reach the glyph renderer (2026-11-26)

- Boot passes the `BACKGRND` column to BAMFontManager
  (`Interface.cpp:1267–1273`, `BAMFontManager.cpp:34–100`). The cache keys
  its font variants by resource and background mode. The shared BAM factory
  still supplies both.
- Glyph sprites preserve the font's source palette, with index zero
  transparent on both passes. The foreground uses the RGB inverse for
  background fonts (`Font.cpp:124–160`). The previous preview-specific
  grayscale-to-coverage conversion conflicted with this compositing.
- EE's authored FLOATTXT uses dark ink and light outline in its raw glyphs.
  The black background pass and inverted white foreground pass restore
  the intended strokes. Tests pin both the palette law and the real EE
  boot-to-font path.
- Boot installs the configured `WorldMapName` before its first
  `UpdateMasterScript` call (`Interface.h:371`, `Interface.cpp:2653–2674`).
  The startup diagnostic had previously read the preceding boot's name.

## Round 1215 — isolate GUI previews and restore font and debug contracts (2026-11-26)

- GUI log levels leave TEXT, VIEWS and WINDOWS debug painting under explicit
  control (`Interface.cpp:288`, `TextContainer.cpp:241–256,321–332`,
  `Window.cpp:192–205`). The game drawer and standalone CHU preview expose
  the same geometry bits. Toggling them clears the old window pixels before
  redraw so translucent controls cannot retain colored bounds.
- `GetStringBlock` carries the base TLK sound and resolves text flags
  (`TLKImporter.cpp:432–447`). Scripted overhead speech checks the sender's
  area visibility, resolves tags, and sends unnamed text through the
  message area's simple markup path (`GSUtils.cpp:472–519`).
- The preferred font type is attempted first (`ResourceManager.cpp:194–213`).
  TrueType faces now produce engine glyphs under `TTFFont`; the web raster
  seam uses platform metrics and coverage in place of FreeType.
  `NORMAL.TTF` fixes the untinted Records stat names. The discarded host font
  registration path was never supplying glyphs to the engine.
- `OpenActionsWindowControls` initializes control 62 when authored
  (`ActionsWindow.py:122–127`, `Clock.py:10–51`). EE GUIW10 window 3 has
  control 63 in a wider left cell drawn by GUWBTP10 and has no control 62.
  The empty quick spell placeholders remain available for explicit
  assignment, and quick items show the items in the quick item slots
  (`ActionsWindow.py:1335–1403`).
- The new resource-only CHU preview renders arbitrary controls with fixture
  data without area scripts or campaign objects. The DLG inspector can follow
  state transitions without executing BCS.

## Round 1216a — TextArea initials and markup retain their authored geometry (2026-11-26)

- Plain drop caps now claim the actual glyph rectangle and the upstream
  three-pixel gutter for tall initials. The font's cached glyph dimensions
  stay intact (`TextArea.cpp:469–495`). Following text wraps around that
  rectangle until the glyph ends.
- The markup parser tracks both font/color pairs from TextArea and swaps
  them for `[cap]`. Color spans retain the authored background, and append
  calls preserve the active markup context (`GemMarkup.h:65–69`,
  `GemMarkup.cpp:100–113,145–226`, `TextArea.cpp:391–416,464–467`).
- Tests exercise the exclusion geometry, the full-height glyph draw,
  and nested color and cap spans.
- CHU TextAreas now install all three authored colors with opaque alpha
  (`CHUImporter.cpp:271–281`). Previously the importer ignored both the
  initials and background colors, and the normal color bypassed SetColor.
  The biography editor also uses SetColor for its authored Whitish
  (`GUIRECCommon.py:368`).

## Round 1216 — touch-input law lands; the 29 unchecked StatTriggerLinks verified (2026-11-26)

- `EventMgr` mirrors GemRB's class statics (`EventMgr.cpp:47–49`: DCDelay/DPDelay/
  TouchInputEnabled); instance reads delegate, so TextArea (`TextArea.cpp:52,92`)
  and `DispatchEvent`'s touch filter (`EventMgr.cpp:176–178`) consult one shared
  value, like C++ static member access. Law recorded in
  `docs/engine/specs/interaction.md` § 7.
- `Interface::Setup`'s latch is ported as `setupInputStatics` (`Interface.cpp:322–325`),
  called by boot right after the video driver is installed: `TouchInput < 0` probes the
  driver (`Video.h:144`), explicit config wins; double-click/repeat delays and GC debug
  flags land on the `Control`/`GameControl` statics. Headless-without-driver reads false
  (marked port addition — upstream Setup throws in InitVideo first).
- `Projectile::GetEllipseSize` multiplier now follows the static (1.4 touch / 1.1,
  `Projectile.cpp:2186`); the "host input seam → permanent 1.1" stand-in is deleted
  (rule 13). Exported for the headless pin.
- `IsTouchGUI` trigger reads `EventMgr::TouchInputEnabled` (`Triggers.cpp:4312–4315`)
  instead of the hard-wired false; `Reset` requires a Highlightable trap
  (`Scriptable::As<Highlightable>`, `Triggers.cpp:4901`).
- All 29 unchecked `StatTriggerLinks` handlers reviewed line-by-line against
  `Triggers.cpp` and pinned headlessly: AnimState, AreaFlag, Frame, OnScreen,
  CalendarDay/GT/LT (+ the `CalanderDay` typo trio, `GameScript.cpp:84–88`), Summoned,
  Reset, InMyGroup, Vacant, IsRotation, IsFacingObject, IsExtendedNight, IsWeather,
  IsCreatureHiddenInShadows, IsPathCriticalObject (`MC_PLOT_CRITICAL=0x2000`,
  `ie_stats.py:51`), InCutSceneMode, CheckAreaDiffLevel, NightmareModeOn (+ the
  `IsHeartOfFuryModeOn` alias, `GameScript.cpp:252`), Delay, RandomStatCheck
  (delta.ids DM_LOWER/RAISE/SET + the unknown-mode ERROR log), Unusable
  (`HCStrings::count` sentinel, `FreeItem(resref,true)`), SystemVariable_Trigger
  (SYSV__), UsedExit (area ResRef case-insensitive, exit `ieVariable`
  case-sensitive — `Actor.h:493–494`), INI (function-local static stream cache,
  `Triggers.cpp:4769`), IsForcedRandomEncounterActive, StuffGlobalRandom, the
  `reserved`/`reserved1–3` nullptr registrations as false no-ops, OnIsland
  (`GetPolygon2DA`, `GSUtils.cpp:2157–2188`), IsSpellTargetValid (MSO__ limbs,
  `GameScript.h:44–49`) and PCInStore. Pinned deviations: `Frame` null object → 0
  (upstream's "to avoid a crash" branch), `AreaFlag`/`IsExtendedNight` null map → 1.
- New pins: `stat-trigger-links-verify.test.js` (32 tests), `touch-static-parity.test.js`
  (5 tests); `gui-eventmgr`/`gui-touch-controller` re-pinned to write the static where
  Setup writes it.
- Gates: unit 3547 passed/235 skipped; GRB_TEST_EE 3607; GRB_TEST_DATA 3721;
  biome + prettier + engine-purity 0 errors; web bundle builds.

## Round 1217 — Actor verification batch; two real bugs fixed (2026-11-26)

- All 8 unchecked `Actor.js` markers reviewed against the oracle and pinned by
  `actor-verify.test.js` (9 tests): VVCSort/AddVVCell, RollSaves, ResetStats,
  IsRunning, IsWarrior, GetDefaultName, dump.
- **Bug: AddVVCell insert position.** The JS binary search computed the LOWER
  bound; `std::multiset::insert` lands at the UPPER bound — equal-YOffset VVCs
  must append after the existing equal run (call order preserved). Fixed
  (Actor.cpp:9287); `getVVCCells` multimap range matches call order too.
- **Bug: Actor ctor never pre-rolled saves.** `Scriptable.cpp:52` arms new
  `ST_ACTOR`s with `IF_VISIBLE | IF_USEDSAVE`, so `Actor::Actor()`'s
  `RollSaves` (Actor.cpp:287) rolls five real dice at construction. The port's
  ctor already mirrored this (`Scriptable.js:319`); `specs/saving-throws.md`
  said the ctor primed zeros — corrected.
- **RollSaves dice sides now read miscrules.2da** (`SAVING_THROW_DICE_SIDES`,
  Actor.cpp:3235 function-local static mirrored as a module static). Marked
  port addition: missing/zero row falls back to 20 instead of upstream's
  `RAND(1,0)` assert-abort, so synthetic headless actors stay constructible.
- **ResetStats was missing `anims->CheckColorMod()`** (Actor.cpp:2671–2673) —
  expired color mods survived effect refreshes. Added before `ClearBonus` in
  upstream order.
- `dump` deviation noted in code: debug-text format keeps every field but drops
  fmt width padding (no behavioral consumer beyond GameControl ActorDump.Stats).
- Clab trio reviewed + pinned too: `ApplyClab_internal` (diff-clamped remove
  pass), `ApplyClabEntry` (AP_/GA_/FA_/FS_/RA_ prefix dispatch; RA_ numeric
  remove mirrors upstream's atoi), `WeaponSlotMatchesHand` (exported for the
  pin), `ApplyCriticalEffect` (eligibility gates + crit spell cast).
- **Ledger blind spot fixed:** line-wrapped marker text ("Unverified,
  mechanically\n * translated.") escaped the tier regex in
  `scripts/verify-status.mjs` — counting is now wrap-tolerant and the wrapped
  comments were unwrapped (Actor, IWDOpcodes, ITMImporter). Engine-wide marker
  total rises 611 → 636; unchecked now counts ~20 previously-hidden ones.
- Gates: unit 3559/235/0; EE 3619; DATA 3733; biome+prettier+engine-purity 0
  errors; web build ok.

## Round 1218 — ActionLinks BitGlobal family verified; trigger-side family ported (2026-11-26)

- Reviewed the four unchecked ActionLinks entries against the oracle: `GlobalBAnd`
  (Actions.cpp:3511–3517), `BitGlobal` (:3765–3770), `GlobalBitGlobal` (:3772–3778),
  `ForceMarkedSpell` (:5678–5685). All faithful; markers flipped, pinned by
  `action-links-bit-verify.test.js` (9 tests). Law detail (BitOp enum values,
  SetBits unknown-op semantics, action-vs-trigger write-back difference) written
  into `docs/engine/specs/bcs-interpreter.md` §29.
- **Gap found:** upstream registers the same names as _triggers_ too
  (GameScript.cpp:80,151,161–163,256,424) and those were missing in
  `ScriptLinks.js`'s `triggerLinks`. Ported all seven faithful to the trigger
  law (Triggers.cpp:530–604, 2343–2370): triggers never SetVariable — they
  bit-mod a local copy and test the result against zero; invalid variable scope
  (`checkVariable → null`) fails the trigger; `setmarkedspell` trigger delegates
  to `GSUtils.setMarkedSpell` and always returns 1; `forcemarkedspell` trigger
  stamps unconditionally, `ismarkedspell` compares equality.
- `setBits(flag, value, mode)` (globals.h:227–249 port in `core/globals.js`)
  returns the new value or null (unknown mode → flag unchanged); actions
  SetVariable unconditionally even on unknown op — pinned.
- Gates: unit 3568/235/0; EE 3628/0; DATA 3742/0; biome+prettier+engine-purity 0
  errors; web build ok.

## Round 1219 — Projectile batch verified; arrival-sound bug fixed (2026-11-26)

- Reviewed all 12 unchecked Projectile.js markers against the oracle; 11 were
  faithful (LineTarget, SetTarget, GetStartOffset, GetCastingOffset,
  SpawnFragments, InitExplodingPhase1, GetNextExplosionState, Update,
  copyEffectQueue shape, GameTime seam, MissileSound channel law) and flipped;
  pinned by `projectile-verify.test.js` (10 tests) + corrected
  `projectile-missile-sound.test.js`.
- **Real bug — PSF.SOUND2 at firing.** JS `missileSound` marked SOUND2 on the
  firing play too (upstream :327–332 never does; SOUND2 belongs to the arrival
  respawn :547). Effect: at arrival UpdateSound skipped StopSound, so the
  firing sound kept playing and the arrival sound only fired after firing
  ended. Fixed: firing leaves SOUND2 unset; `UpdateSound` sets it after
  respawning (:547). The old unit pin had encoded the wrong law — corrected
  with the right cites (:537–538 stop, :540–548 respawn, :547 mark).
- **Copy semantics sharpened:** `copyEffectQueue` now clones each Effect
  (`Effect.clone()`), mirroring upstream's by-value `EffectQueue eff = effects`
  (:1087) — aliasing would let `SetEffectsCopy` (:1011–1015) mutate the
  original queue's SourceRefs. Added LineTarget's null-effects guard (:1041).
- SetTarget's missing-target log marked as a rule-12 port addition (upstream
  expires silently, :854–857).
- Laws written into `docs/engine/specs/projectiles.md` (sound law +
  explosion/state census).
- Gates: unit 3578/235/0; EE 3638/0; DATA 3752/0; biome+prettier+engine-purity 0
  errors; web build ok.

## Round 1220 — Inventory batch verified; KillSlot FreeItem leaks fixed (2026-11-26)

- Reviewed the 4 Inventory.js markers (queue note said 2; wrap-tolerant census
  found 4): SanitizeCharges, SanitizeItem, InvalidSlot all faithful — flipped.
  KillSlot faithful except two **missing `gamedata->FreeItem` calls**
  (Inventory.cpp:455 for the replacement arrow's Item, :473 tail) and two
  soft-mode `GetItem(resref)` calls where upstream uses hard `GetItem(resref,
true)` (:393, :439) — added; both are resource-refcount fidelity.
- Null-itm/null-header abort paths marked as rule-12 port additions (upstream
  `error()` is noreturn; JS logs + recaches/skips re-equip instead).
- Dug law notes (spec): SanitizeItem resets STACKED/EQUIPPED **before** the
  item lookup (:3305 vs :3317); the `<<8` slot mirror wraps `NO_DISPEL` out of
  ieDword — identical truncation in C++ (JS int32 bitwise ops match);
  `IE_INV_ITEM_STOLEN2 = 0x40000` vs `STOLEN = 4` (Inventory.h:74,98 — PST
  "steel" semantics); EF_ACTION = 8 (Interface.h:157).
- `inventory-verify.test.js` (7 tests): sanitize bit law incl. wrap window,
  charges sweep per header incl. CHG_NONE/CHG_DAY continue law, killSlot
  limbs (HEAP, empty, effectless, HEAD/ITEM/default, MISSILE quiver re-equip,
  MAGIC SLOT_MAGIC all-styles, fist fallback, no-header anim), slot-table
  statics (init/setFistSlot/setMagicSlot).
- Gates: unit 3585/235/0; EE 3645/0; DATA 3759/0; biome+prettier+engine-purity
  0 errors; web build ok.

## Round 1221 — CharAnimations palette batch verified (2026-11-26)

- All 3 unchecked CharAnimations markers reviewed faithful against the oracle
  and flipped: SetupRGBModification (:2855–2908 — band map incl. the overlap
  overwrite order and the two unchanged copy blocks), SetupPaperdollColours
  (:2930–2984 — Clamp(8*type,0,31) unsigned byte-shift, FIXME 0x04 gradient
  offset, memcpy chains, shadow reset), LockPalette (:439–452 — PST gate at
  IE_ANI_PST_ANIMATION_1=56, forced SetColors+GetAnimation(S) init, lock only
  with a materialized MAIN palette).
- `charanimations-palette-verify.test.js` (4 tests) pins band→tmod mapping
  across the full 256-entry palette, the 8-per-PaletteType group offset, the
  paperdoll copy chains + byte-shift clamp, and lockPalette's four limbs.
- Test-side ColorMods must be the full Actor storage size (8×PaletteType.MAX);
  a short array crashes applyMod on later groups — the oracle's group offset
  (:2859) indexes into ColorModStorage, not per-type slices.
- Laws appended to specs/avatar-animation.md. Only the IWD-only IWDOpcodes
  markers remain in the queue.
- Gates: unit 3589/235/0; EE 3649/0; DATA 3763/0; biome+prettier+engine-purity
  0 errors; web build ok.

## Round 1222 — Walking core verified (Movable + Scriptable); runAway call shape migrated (2026-11-26)

- Queue census corrected: verify-unchecked-live holds ~190 markers across many
  files (the earlier "IWDOpcodes last" note was wrong); ordering is now
  boot-critical first. This round: Scriptable.js (2) + Movable.js (7) markers,
  all reviewed faithful → flipped.
- **Map.runAway migrated to the upstream call shape** (Map.cpp:2693:
  `(RunAway, s, p, minDistance, this, extraFlags)`) — the legacy fifth-slot
  flags shim in scheduleFindPath deleted (rule 13: stand-ins die when the
  real shape lands).
- Verified laws (specs/movement-pathfinding.md): SetStance death gate
  (:51–57, TWITCH→TWITCH passes), invalid→AWAKE (:59–63), conjure casting-sound
  release (:65–70), AttackMovements ladder (:74–83), armor-sound tail (:88–92);
  SetOrientation slow-defer + per-call re-announce (:97–104); GetMostLikely-
  Position halfway node +Point(8,6) (:38) via Path::GetNextStep currentStep+x
  (PathFinder.h:109–117); cancel-before-file (:646–649); ScheduleFindPath flags
  (PF_SIGHT|extra, ACTORS_ARE_BLOCKING WalkTo-only), GA_CAN_BUMP repath,
  GA_ONLY_BUMPABLE self token; BumpBack passable/self-blocked un-bump, EA
  GOODCUTOFF=30 gate, MAX_BUMP_BACK_TRIES=16 + (circleSize*32)² abandon →
  ClearPath(true); SetScript dead-not-reset (:126–127), NONE inert unless
  library (:133–136), ai only at AI_SCRIPT_LEVEL=4 (GameScript.h:340).
- `movable-verify.test.js` (8 tests). Test law caught: SetOrientation re-announces
  while slow (upstream compares NewOrientation vs Orientation, not vs the
  previous request).
- Gates: unit 3597/235/0; EE 3657/0; DATA 3771/0; biome+prettier+engine-purity
  0 errors; web build ok.

## Round 1223 — Door batch verified; HCStrings strref bug fixed in Door+Container (2026-11-26)

- 10 Door markers reviewed against Door.cpp; all faithful → flipped. Laws in
  specs/doors.md (NOTDOOR keeps terrain bits, IMPASSABLE=0 paint quirk;
  SetDoorOpen auto-unlock Ticks/RULES_3ED gate; SetDoorLocked PST close;
  GetCursor secret-door concealment; TryDetectSecret strict > and EE trigger
  split; dump format).
- **Bug fixed (rule-12 class):** Door/Container passed _string names_
  ("DoorBashDone") where upstream passes HCStrings **indices** (strrefs.h:89–91;
  DisplayMessage.cpp:112–118 maps index→TLK via strings.2da). Real
  displayMsgAtLocation silently resolved nothing → bash/pick feedback never
  showed. Door.js/Container.js now pass HCStrings.DoorBashFail/Done/
  DoorNotPickable/ContNotpickable/ContBashFail/Done numerics; boot's legacy
  name-seam still accepts both (HCStrings[name] ?? name at boot.js:1625).
- Import-order law: Door/Highlightable as test entry hits the
  Highlightable→GSUtils→EffectQueue→Actor→StatTriggerLinks→Container→Highlightable
  cycle TDZ; tests must load Container (or TileMap, as boot does) FIRST.
  Pinned with a comment in door-verify.test.js.
- `door-verify.test.js` (10 tests).
- Gates: unit 3607/235/0; EE 3667/0; DATA 3781/0; biome+prettier+engine-purity
  0 errors; web build ok.

## Round 1224 — Map finished at 90%: accessors verified, Dump ported (2026-11-26)

- Directive (owner): finish the most-complete files (≥90% readiness) first.
  Method census (`scripts/port-methods.mjs`): the ≥90% files have no real
  missing methods except Map.cpp — constructor entries there are census
  false-positives (`class Map` exists). Interface.cpp's 137 "missing" resolve to
  distributed homes + host seams; only InitItemTypes (slot-type table, later)
  and Main (host entry) are genuinely absent.
- 6 Map markers reviewed: GetProjectileCount (:891–895), GetEntranceCount,
  GetSpawn, GetSpawnCount, RandomWalk (:2696–2699 + PathFinder.cpp:169–210 law)
  faithful; **GetEntrance bug fixed**: strict `===` vs case-insensitive
  ieVariable compare (Map.cpp:2568; variableEquals) — ARE entrance lookups by
  mixed-case refs silently missed.
- **Map::dump ported** (Map.cpp:2640–2669): scripts line, area flags, rest
  availability via RestChecks::Area, projectile count, opt-in live-actor list
  filtered by GA_NO_DEAD|GA_NO_UNSCHEDULED. Import of RestChecks from Game.js
  mirrors the established cycle-safe precedent (Interface.js:33).
- `map-verify.test.js` (5 tests): iterator reset, index overload, case-
  insensitive scans, random-walk pass/fail limbs (zero speed, corner give-up),
  dump format.
- Gates: unit 3612/235/0; EE 3672/0; DATA 3786/0; biome+prettier+engine-purity
  0 errors; web build ok.

## Round 1225 — Container + Highlightable thieving sweep verified (2026-11-26)

- Reviewed the remaining 11 exact unchecked markers in `Container.js` (5) and
  `Highlightable.js` (6), plus their draw methods; all are now unit-pinned.
  `batch63-highlightable.test.js` / `batch65-container.test.js` exercise the
  canonical `DisplayMessage` resolver, trigger/state ordering, party and bag
  key lookup, 3ED arithmetic, geometry, palettes and dump output.
- **HCStrings defect fixed:** five Highlightable calls passed symbolic names
  (`TrapFound`, `LockpickDone/Failed`, `DisarmDone/Fail`) to
  `DisplayMsgAtLocation`, whose first argument is a positional `strings.2da`
  index (`includes/strrefs.h`; `DisplayMessage.cpp:112–118`). They now pass
  numeric constants; the legacy fallback resolves those through `getHCString`,
  while genuine TLK refs still use `getString`.
- **3ED law corrected:** bash's C++ `unsigned int roll` (`Highlightable.cpp:138,
143,149`) is preserved with `>>> 0`, including negative-total wraparound;
  disarm's `ROLL6` feedback now runs inside each outcome branch after the
  outcome trigger (and after clearing `Trapped` on success), matching
  `Highlightable.cpp:292–315`.
- **Container defaults/dump corrected:** `toOpen` defaults to `(0,0)`
  (`Container.h:52`, `Region.h:31`), not `(-1,-1)`; `dump` formats `Pos` as
  `(x, y)` (`Container.cpp:153`, `Region.h:259–262`) instead of
  `[object Object]`.
- Laws recorded in `specs/containers.md` §8 and `specs/thieving.md` (3ED
  branches + verification corrections). Partial structural percentages stay
  unchanged: verification proves bodies, it does not invent missing LOC.
- Gates: unit 3627/235/0; EE 3687/175/0; DATA 3801/61/0;
  biome+prettier+engine-purity 0 errors; web build ok.

## Round 1226 — InfoPoint dump and Door trigger state verified (2026-11-26)

- Reviewed the four remaining Scriptable markers: `InfoPoint::TryBashLock`,
  `TryPickLock`, `dump`, and `DoorTrigger::SetState`. The lock overrides are
  intentional no-ops (`InfoPoint.h:32–33`); `SetState` already matched
  `Door.cpp:27–40`, including the mandatory stencil-viewport reset.
- **InfoPoint dump defect fixed:** C++ `Point` values rendered as
  `[object Object]`; `Pos`, `TalkPos`, `UsePoint` and `TrapLaunch` now use the
  upstream `(x, y)` formatter (`InfoPoint.cpp:231–234`, `Region.h:259–262`).
- `info-point.test.js` pins actor-free lock calls, exact Point output, all four
  headings, trap/travel/trigger payloads, use-point state and script/key/dialog
  output. Existing `door-verify.test.js` pins both `SetState` wall transitions,
  polygon selection and stencil refresh.
- Law recorded in `specs/are-entities.md` §3.2; `specs/doors.md` already
  documented the verified trigger law. Structural percentages are unchanged.
- Gates: unit 3629/235/0; EE 3689/175/0; DATA 3803/61/0;
  biome+prettier+engine-purity 0 errors; web build ok.

## Round 1227 — TileMap registry sweep and Door dump correction (2026-11-26)

- Verified the six remaining exact TileMap markers: `AddDoor`, `AddInfoPoint`,
  and the door/container/InfoPoint/tile count accessors. Their bodies matched
  `TileMap.cpp:54–65,242–269` and `TileMap.h:41,58,67,73`.
- Added raw-overload pins for every door constructor field, InfoPoint type
  mapping/default, polygon+BBox adoption and registry insertion; count tests
  observe the live vectors. The decoded-ARE importer seam remains separate.
- **Door dump defect fixed:** `Pos` still rendered as `[object Object]` despite
  the earlier Container/InfoPoint fixes. It now uses `(x, y)`
  (`Door.cpp:368`, `Region.h:259–262`), and the test also pins trapped removal
  difficulty.
- Registry law recorded in `specs/area-placement.md`; Door dump law refreshed
  in `specs/doors.md`. Structural percentages remain unchanged.
- Gates: unit 3632/235/0; EE 3692/175/0; DATA 3806/61/0;
  biome+prettier+engine-purity 0 errors; web build ok.

## Round 1228 — incremental TraversabilityCache port and verification (2026-11-26)

- Replaced the acknowledged full-grid rebuild with GemRB's incremental
  `CachedActorsState` algorithm (`TraversabilityCache.cpp:68–332`). The cache
  now tracks actor identity, copied position, size category and packed
  alive/bumpable flags; scans new/removed/changed actors; clears and stamps
  only affected footprints; erases removed entries in reverse order; and
  appends new entries.
- Preserved upstream edge law rather than simplifying it: the frame latch is
  set even on a no-change update, no-change returns before allocation,
  dead actors cache without tokens, combined alive/bumpable transitions stamp
  once, token arithmetic wraps as `uint8_t`, the dumpster cell survives
  incremental updates, and `ActorFootprint::covers` keeps unsigned-wrap range
  comparisons. The scheduler's fresh data+version snapshot remains its
  separate worker seam.
- `batch68-traversability.test.js` pins exact ellipse/far-edge/clamped bounds,
  every state transition, mixed add/remove/move ordering, overlapping actors,
  reverse erasure, roster reordering, token overflow/underflow, dumpster
  preservation, no-allocation behavior and the Map data/update delegates.
  `find-path.test.js` continues to exercise the live cache through area path
  requests.
- `Map::UpdateTraversabilityCache` and `GetTraversabilityCacheData` are now
  verified; stale full-rebuild commentary was removed. The incremental law is
  recorded in `specs/movement-pathfinding.md`. Both TraversabilityCache ledger
  files are verified at 100%; dynamic JS arrays replace C++ vector reserve,
  and scheduler snapshot entries represent `TraversabilityDataSnapshot`.
- Generated status: 243 verified, 18 done, 84 ported, 71 partial, 76
  not-started; 661 mechanical markers, 205 unchecked, 183 reviewed, 273
  verified (69.0% proven); LOC-weighted coverage 93.5%.
- Gates: unit 3640/235/0; EE 3700/175/0; DATA 3814/61/0;
  biome+prettier+engine-purity 0 errors; web build ok.

## Round 1229 — save-slot dates and filesystem metadata fidelity (2026-11-26)

- Dug the listed-save date path: `SaveGame` reads the modification time of
  `PathJoinExt(Path, Prefix, "bmp")`, the preview BMP, and formats it with
  `"{:%a %Od %b %T %EY}"`; missing metadata is `n/a`
  (`SaveGameIterator.cpp:113–129`). `BuildSaveGame` had omitted the date
  provider, so every listed slot silently used the fallback. The port now
  supplies the preview timestamp and reproduces fmt's classic-locale English
  names, zero padding and four-digit minimum year.
- Added the optional `GameFilesystem.modificationTimeSync` contract and wired
  Node stat times, picked-folder `File.lastModified`, HTTP long-listing
  `mtimeMs`, offline import manifests and the browser save overlay. Overlay
  writes stamp a fresh mtime, publication persists it, and slot renames retain
  it; imported files retain source mtimes instead of OPFS copy times.
  `VFS.fileModificationTime` converts `Date`/epoch/`null` to local `tm` fields
  and logs missing providers or invalid metadata (`VFS.cpp:231–283`). Its DST
  test now compares against the smaller January/July offset, which also handles
  southern-hemisphere zones.
- Corrected slot-folder parsing to the actual `sscanf` law rather than the
  nine-digit writer format: `"%d - %[^\n\\/]"` permits whitespace/signs, stops
  its name at newline/backslash/slash and ignores the suffix
  (`SaveGameIterator.h:16`). The displayed name keeps the 255-byte C buffer's
  254-byte UTF-8 limit, and case-insensitive comparisons use C-locale ASCII
  folding rather than Unicode case folding.
- `gui-load.test.js`, `save-writing.test.js` and `batch49-vfs.test.js` pin the
  preview-vs-portrait date, exact format, missing metadata, rescan/object
  rebuild, classic first/second world maps, EE acceptance, hidden/malformed
  slots, scanset/UTF-8 name limits, case-sensitive lookup, case-insensitive
  quicksave aging and local `tm` conversion. Node/web/HTTP/cache/save-overlay
  tests pin metadata delegation, offline persistence, rewrite refresh and
  rename preservation. The five remaining SaveGameIterator lifecycle markers
  and `FileModificationTime` are verified; SaveGameIterator is verified at
  100%, while VFS remains partial at 55% for its unrelated unported seams.
- Generated status: 244 verified, 18 done, 83 ported, 71 partial, 76
  not-started; 662 mechanical markers, 199 unchecked, 183 reviewed, 280
  verified (69.9% proven); LOC-weighted coverage 93.5%.
- Gates: unit 3647/235/0; EE 3707/175/0; DATA 3821/61/0;
  biome+prettier+engine-purity 0 errors; web build ok.

### Round 1229 addendum — final fidelity checks

- `RescanSaveGames` now tests `DirectoryIterator` validity, not merely
  directory existence, matching `if (!dir)` upstream for empty and hidden-only
  save folders (`SaveGameIterator.cpp:262–299`). Slot parsing uses the six
  ASCII whitespace characters recognized by C-locale `sscanf`, not JavaScript's
  wider Unicode whitespace set (`SaveGameIterator.h:16`).
- Offline imports preserve the distinction between a missing legacy `mtime`
  property and an explicit `null`: old manifests fall back to the stored file's
  `lastModified`, while known-missing source metadata stays `n/a`.
- Final gates after these corrections: unit 3649/235/0; EE 3709/175/0;
  DATA 3823/61/0; biome+prettier+engine-purity 0 errors; web build ok.

## Round 1230 — TileProps channels and footprint overloads verified (2026-11-26)

- Removed the JS-only `PaintSearchMap` argument-order guess. The port now
  exposes GemRB's exact `(point, value)` and `(point, uint16_t blocksize, value)`
  overloads, and every PathFinder, worker and Movable caller uses block size
  before actor mark (`TileProps.cpp:124–175`). This also removes the old
  ambiguity for block size zero.
- Pinned the packed 32-bit channel layout, tightly pitched sprite locking,
  query/write defaults, uint16 block-size clamping, walkable-only actor marks,
  terrain/door preservation and owning-buffer copies. Corrected the tests to
  GemRB's second-order Bresenham law: radius one fills the 3×3 square, not a
  plus (`Geometry.cpp:132–194`). `CopyFrom` intentionally drops the source
  palette; `MakeEmpty` zero-fills valid storage and leaves invalid sizes empty
  (`TileProps.cpp:177–185`).
- All ten previously unchecked TileProps markers are verified. The packed
  terrain and footprint law is recorded in `specs/movement-pathfinding.md`.
  Both ledger records retain their structural 70% status pending a real
  function-level census; verification alone does not inflate coverage.
- Generated status remains 244 verified, 18 done, 83 ported, 71 partial, 76
  not-started; 662 mechanical markers, 189 unchecked, 183 reviewed, 290
  verified (71.5% proven); LOC-weighted coverage 93.5%.
- Gates: unit 3654/235/0; EE 3714/175/0; DATA 3828/61/0;
  biome+prettier+engine-purity 0 errors; web build ok.

## Round 1231 — search-map restore overloads and worker snapshots verified (2026-11-26)

- Closed the snapshot-restore parity gap. The live `ClearSearchMapFor`
  overload filters actors by the nine-foot `WithinRange` and
  `GA_NO_DEAD|GA_NO_LOS|GA_NO_UNSCHEDULED`, clears the mover, then restores
  nearby blocking actors in area order. The `ActorSearchMapData` overload
  uses the 144-pixel squared-distance limit, captured `blocksSearchMap` and
  numeric instigator identity (`PathFinder.cpp:647–700`).
- Scheduler snapshots retain every actor, including nonblocking actors, and
  carry identity, pixel/search-map positions, circle size, PC state and
  `BlocksSearchMap()` (`PathFinderScheduler.cpp:658–670`). Worker repainting
  now delegates to the canonical snapshot overload rather than consulting
  live actors or duplicating the radius and mark logic.
- `search-map-runtime.test.js` pins both overloads, exact validation flags,
  terrain preservation, area order, distance, blocking and identity.
  `pathfinder-worker.test.js` pins nonblocking snapshot retention and the
  visible destination-adjustment difference when a captured actor blocks.
  `ActorSearchMapData`, `BlockSearchMapFor` and both restore overloads are
  verified; the spec and ledger now name the canonical worker path.
- Structural coverage is unchanged: PathFinder.cpp remains partial at 85%
  and PathFinder.h at 80% for unrelated residue; Scheduler stays verified
  at 100%. Generated status remains 244 verified, 18 done, 83 ported, 71
  partial, 76 not-started; 663 mechanical markers, 187 unchecked, 183
  reviewed, 293 verified (71.8% proven); LOC-weighted coverage 93.5%.
- Gates: unit 3659/235/0; EE 3719/175/0; DATA 3833/61/0;
  biome+prettier+engine-purity 0 errors; web build ok.

## GemMarkup numeric glyphs (2026-11-26)

- `GemMarkup.cpp:222–233` uses base-zero `wcstoul` and stores the value in
  the UTF-16 text token (`core/Strings/String.h:29`). The port shares the
  engine's C integer prefix parser and retains 64-bit precision through
  unsigned wrapping or saturation before narrowing to the glyph code unit.
- `gui-markup.test.js` pins decimal, hex, octal, signed, and overflowing
  inputs, plus the fractional attack and effect-icon runs produced by the
  Record formatter (`GUIREC.py:435–443`, `GUIRECCommon.py:643–647`).

## Complete Record description path (2026-11-26)

- The main `GUIREC:2` window now sets the authored initials color and sends
  `GetStatOverview` output to control 45 on open and selected-PC change
  (`GUIREC.py:68–86,210–212,256–282`). The shared formatter also serves
  Level Up's preview. This replaces the interim lore, saves and resistances
  subset and uses the original section ordering and markup.
- `GUICommon.py:673–680` resets `MAGESCHOOL` and looks up the kit row for
  a single-class mage. Record refresh and top-window selection use the
  same helper before text expansion. A missing table is logged.
- `GUIRECCommon.py:611–655,676–682` supplies base-stat save deltas,
  proficiency plus signs and the exact trailing state-icon paragraph.
  `GUIREC.py:398–411,506–512` passes effect strrefs through to localization
  and reads the AI script from the class slot (`GUIScript.cpp:6203–6215`).
  Headless tests pin the combined text and mage-school reset. The stock
  BG2:EE Record test also checks the authored controls and overview.

## Record class title and XP tokens (2026-11-26)

- `GUIREC.py:302–325` queries the multiclass title by the class's text row,
  switching to the kit title only for the kit's own numeric class.
  `GUICommon.py:471–480` excludes IWD2 from the old multiclass model.
- `GUIREC.py:328–380` reorders saved levels with `IsDualSwap`, sets the
  new title and XP threshold from the new class, and restores the original
  class's minimum XP and active/inactive label. `GUIScript.cpp:660–671`
  determines whether the authored XP field expands as a number or a string.
- `gui-records.test.js` pins both class orders, the old and new kit
  branches, split XP, level drain, preview levels and the tie before
  reactivation.

## Record thief skill eligibility (2026-11-26)

- `GUIRECCommon.py:23,481–500` reads `thiefscl` with skills as rows and
  classes and kits as columns. Record refresh resolves the table once
  through GameData and passes it to the skill checks (`GUIREC.py:475–502`).
- `scripts/vendor-unhardcoded.mjs` now includes the pinned GPL
  `unhardcoded/bg2/thiefscl.2da` and `thiefskl.2da`. They supply the
  existing classic fallback beneath game resources. BG2:EE continues to
  use its own keyed versions (`Interface.cpp:395–401,418–422`).
- The stock BG2:EE Record test switches from a fighter to a thief and
  observes the localized lockpicking row. The classic Level Up test now
  runs its skill allocation and save assertions with the fallback tables.

## Level Up skill filtering and point budgets (2026-11-26)

- `LUSkillsSelection.py:223–274` applies the class fallback to both skill
  eligibility and the starting/per-level point budget. Numeric zero disables
  a mapped row, using the Python binding's automatic table conversion
  (`GUIScript.cpp:660–671`).
- The picker binds the actual initial skill index and adds the scroll offset
  on press. Redraw also honours the enable value in `skills.2da`
  (`LUSkillsSelection.py:177–193,331–358,369–414`). The unit test covers a
  sparse list, an unlisted kit, a displayed but disabled row, and a saved
  allocation with its display modifier removed.

## Skill picker control bindings (2026-11-26)

- `LUSkillsSelection.py:74–150` selects the authored controls by mode and
  game. EE dual class uses controls 9/10 for the first pair. Character
  creation uses its own hint, labels, and classic or EE row count. Setup
  and row hiding share one resolved set of button pairs.
- Dual class and character creation attach their scrollbar as a window
  event proxy and reset its index. Classic PST resolves its reversed
  pair and creates the dummy hint using the scripting view factory
  (`LUSkillsSelection.py:84–97,108–150`, `GUIClasses.py:183–185`).
- Stock BG2:EE `GUIREC:7` exercises the remapped pair. Synthetic windows
  pin classic and EE character creation labels, hint actions, and hiding,
  along with PST's dummy hint and reversed pair.

## Dual Class modal order and spell cleanup (2026-11-26)

- Restored the default and escape button bindings. Proficiency Done closes
  its own window without raising the main window over the active child
  (`DualClass.py:64–95,321–333,474–485,534–543,578–625`).
- Ported the shared `Spellbook.py:778–856` removal helper with reverse
  iteration, optional page slot clearing and the former/new priest masks.
  Wizard rollback affects level one. Confirmation clears the former priest
  book before learning any new priest spells
  (`DualClass.py:168–185,274–287`).
- The stock BG2:EE wizard test now follows the thief path through the live
  skills modal and verifies keyboard Back/Cancel. The mage commit test checks
  priest book cleanup. The mage spell-picker window remains a separate port.

## Dual Class mage spell selection (2026-11-26)

- Ported the BG2 and BG2:EE non-character-generation branch of
  `LUSpellSelection.py:47–305,421–565,637–689`. It opens `GUIREC:8`,
  routes the authored grid and scrollbar, and learns spells page by page
  after the selection budget is filled. Classic adds the top-level
  scrollbar and extra grid button defined by the script.
- `Spellbook.py:515–552,906–922` supplies the learning-table mapping and
  the arcane walk. The port reads the alignment column through base-zero
  integer conversion, including authored hexadecimal alignment bytes.
- `DualClass.py:511–519` opens the picker before granting wizard slots.
  The stock BG2:EE test completes all pages required by its installed
  `SPLWIZKN` table and checks the resulting spellbook. The character
  generation and IWD2 branches and Level Up sorcerer invocation remain
  pending.

## Sorcerer Level Up spell selection (2026-11-26)

- `LevelUp.py:269–277` opens the shared `GUIREC:8` picker over the main
  window for a class with a spontaneous book and positive wizard slot
  growth. The picker receives the new level and the full level difference,
  so `SPLSRCKN` can suppress the modal for slots-only advances or request
  multiple spell pages for a multi-level advance.
- Wizard slot news and saving now read the kit's numeric class field
  (`LevelUp.py:629–645`). The stock BG2:EE test covers the sorcerer's
  slots-only gain and two-page gain, preserves prior spells, and verifies
  that a prepared specialist receives the extra slot without a picker.

## Divine multiclass Level Up and numeric 2DA lookup (2026-11-26)

- `LevelUp.py:646–701` gives the cleric table precedence for slot growth,
  then scans every divine class to learn its spells. The test covers both
  class orders, conflicting slot tables, and spells declared for only one
  of the two lists.
- `2DAImporter.cpp:158–168` uses the shared base-zero signed integer
  parser when finding numeric table values. The importer test checks
  hexadecimal and octal fields, prefix consumption and row offsets.
  The mage and priest learning paths now share the same alignment lookup
  (`Spellbook.py:515–518,590–621`).

## Round 1232 — LineActorBlockingData verification (2026-11-26)

- Verified the canonical line-actor context against `PathFinder.cpp:273–287,
324–340,397–409,493–501`: it owns cache, footprint, threshold, self token
  and map width, and ignores only the mover's own footprint — not a bumpable
  co-occupant. `FindPath` applies it to child traversability and both line
  reconstruction queries; actor-blocking searches pass no cache view to line
  accumulation. Sight-only public line APIs remain actor-unaware.
- Pinned constructor defaults, the threshold/self-token predicate and a
  solid-actor detour in `batch74-line-queries.test.js`. The real AR0601 route
  check requires the optional game-data gate. Structural PathFinder coverage
  remains 85%/80%; this is behavioral verification, not a coverage increase.

## Round 1233 — AR0607 canonical portrait frame (2026-11-26)

- `TextArea::UpdateTextFrame` now reads `Sprite2D.Frame.w`, matching
  `TextArea.cpp:292–302` and `Sprite2D.h:85`. The AR0607 crash came from
  consuming a valid canonical sprite through an invalid lowercase `frame`
  alias; no fallback sprite or zero-size portrait was introduced.
- `DialogHandler::DialogChoose` now calls `SetSpeakerPicture` for every actor
  target even when `CopyPortrait(1)` returns null (`DialogHandler.cpp:422–429`),
  clearing a previous portrait as upstream does.
- Replaced malformed portrait mocks with real `Sprite2D` instances. Added a
  synthetic BMP importer → `Actor::CopyPortrait` → `Sprite2D.Frame` → TextArea
  layout regression, plus ongoing-dialog null-portrait clearing. BMPImporter
  and `CopyPortrait` themselves were already correct.

## Round 1234 — GameScript record and cache verification (2026-11-26)

- Verified all ten unchecked `GameScript.js` ports against
  `GameScript.h:121–208` and `GameScript.cpp:1804–1849,2318–2402`: Object,
  Trigger and Action defaults; string-union aliases; `MakeAction`;
  `Object::isNull`; Object/Trigger/Action dumps; `CacheScript`,
  `createScript` and the GameScript lifecycle.
- Added exact constructor, alias, null-selector, dump-format and cache
  refcount/disposal tests. Cache keys remain case-folded and independent of
  BCS/BS type; missing resources stay uncached and retryable. No behavioral
  divergence was found, and structural GameScript coverage remains 91%/40%.

## Round 1235 — AR0609 actor lighting coordinate conversion (2026-11-26)

- Fixed `Map::GetLighting`, `Map::GetHeight` and `Map::WhichEdge` to construct
  `SearchmapPoint(p)` from world-pixel points, matching `Map.cpp:2282–2292,
2722–2744` and `Region.h:92–117`. The numeric constructor takes tile
  coordinates; passing `p.x, p.y` skipped the 16×12 conversion, queried outside
  the terrain map and selected default lightmap index 0. Its black palette entry
  became an opaque `COLOR_MOD` tint, producing AR0609's pure-black actors while
  terrain and selection rings remained visible.
- Pinned the conversion with real `TileProps`: world point `(39,41)` resolves to
  cell `(2,3)`, returns the cell's white light tint and elevation, and preserves
  light-level/global-tint behavior. `WhichEdge` tests now use world pixels.
- `loadAreaSearchmap` now logs missing and palette-less lightmaps instead of
  silently leaving actor lighting black. The upstream black `QueryLighting`
  fallback is unchanged; GemRB rejects a missing lightmap in
  `AREImporter.cpp:202–205`.

## Round 1236 — PathFinder movement primitive verification (2026-11-26)

- Verified `ScaleDeltas`, `NormalizeDeltas`, both child blocked-status helpers,
  and `AdjustPositionX/Y` against `PathFinder.cpp:612–637,869–936` and
  `PathFinder.h:194–218,245–256`. Fixed two divergences: zero deltas now retain
  C++ signed zero, and big-child sizes 0–2 use the composed `RadiusFixupTable`
  one-query fast path instead of a radius scan.
- Added focused tests for float32 anisotropy/clamping, normalization ceilings,
  fixup composition, radius dispatch, scan order, bounds, circle-size forwarding
  and exhausted-goal immutability. Promoted only these six markers to verified;
  structural PathFinder coverage remains 85%/80%.

## Round 1237 — keyless game-source boot diagnostic (2026-11-26)

- Fixed `bootEngine` dereferencing a null `chitin.key` index while reporting the
  opened resource sources. `createGameSources` intentionally supports loose
  data/override-only installs (`game-sources.js:155–169`), so the boot report now
  distinguishes that mode instead of crashing before required-resource checks.
- Added a headless regression that boots a minimal keyless `MemoryFilesystem`,
  verifies the null key and constructed `Game`, and pins the explicit keyless
  source message. A real browser request against an empty `/game` mount reached
  the same null dereference before the fix.

## Round 1238 — BG2-live item-action correctness (2026-11-26)

- Completed `MoveItemCore` against `GSUtils.cpp:646–730`: direct removal now
  uses canonical `Inventory::RemoveItem` reverse-slot semantics, and a miss
  falls back to `GetItemContainer` (`:411–433`) / `StoreGetItemCore` (`:234–261`)
  for carried bags. The fallback alone normalizes nonpositive counts to one and
  persists finite-stock depletion. Missing game data and failed bag extraction
  now emit contextual port-addition warnings instead of silent `MIC.NoItem`.
- Fixed `GetItemDistance` (`GSUtils.cpp:2050–2067`) to release every successful
  `GetItem` reference before returning, including the normalized
  `0x7fffffff` sentinel path. `CreateItemCore` (`:1485–1509`) now mirrors the
  upstream `ieWord` casts for all explicit charge parameters.
- The BG2:EE script census found 295 `MoveItemCore` records across 120 scripts,
  1,122 `GetItemDistance` consumers through `UseItemSlot` across 148 scripts,
  and bag-correlated authored requests such as `AR0334`/`HAMM07` and
  `OHBITEM`/`POTN52`. Headless tests pin reverse duplicate selection, bag stock
  decrement/removal/save, fallback count normalization, cache lifecycle and
  charge wrapping. Structural GSUtils coverage remains 53%/46%.

## Round 1239 — canonical store-item acquisition (2026-11-26)

- Routed `StoreSession` normal purchases and steals through
  `Inventory::AddStoreItem`, matching `ChangeStoreItem`
  (`GUIScript.cpp:7493–7539`). The caller now sets `PurchasedAmount`, passes
  `StoreActionType.BuySell`/`Steal`, treats any remainder as failure, and only
  then clears selection or removes depleted stock. Gold remains unchanged on
  failure (`GUISTORE.py:1066–1086`).
- Deleted the session's custom snapshot rollback. GemRB keeps copies inserted
  before a later insertion fails and retains their finite-stock decrements;
  the failed caller charges no gold. This upstream quirk is now pinned rather
  than hidden by a home-grown repair. Bag-to-bag `SellBetweenStores` remains a
  separate path.
- Promoted `Inventory::AddStoreItem` to verified and expanded its headless
  coverage for fresh copies, expiry reset, selection clearing, finite/infinite
  stock, partial insertion, caller action dispatch, and PST's unmarked theft
  behavior (`Inventory.cpp:677–710`). Structural Inventory coverage remains
  68%/57%.

## Round 1240 — quiet capability probe + readback-safe canvases (2026-11-26)

- Added `ParseText.hasAction`, a non-logging lookup over the same override-first
  action IDS tables used by `GenerateAction` (`ParseText.cpp:464–532`).
  `GameControl::CanRun` now uses it for the upstream cached `hasRun` probe
  (`GameControl.cpp:287–293`) instead of compiling `RunToPoint([0.0])`. BG2's
  intentional absence therefore no longer emits `Invalid scripting action`;
  actual action compilation still logs invalid or malformed requests. Run/walk
  selection, encumbrance and the `MoveToPoint` fallback are unchanged.
- Canvas video buffers, driver-created sprite textures and the host viewport now
  request `willReadFrequently` when their contexts are created. Shaded sprites,
  stencil masks and screenshots read those pixels back, so this is the browser
  platform's required context hint, not an engine behavior change. The tradeoff
  is potentially CPU-backed canvases; externally supplied canvases retain the
  attributes fixed at their original creation.
- Pinned the capability lookup, cached probe and readback context attributes in
  `parse-text`, `gamecontrol-movement`, `truthfulness-sweep` and `canvas-video`
  tests. Structural coverage is unchanged.
- Verification: unit 3700/3700, BG2:EE 3761/3761, demo 3875/3875; lint/format,
  engine purity, web build and `git diff --check` pass. A live mounted-demo boot
  confirmed the viewport context attribute; canvas input produced neither the
  readback warning nor the `runtopoint` error (other existing demo-data warnings
  remain).

## Round 1241 — canonical item-type equipment rules verified (2026-11-27)

- Reviewed `ItemTypeTable` against `Interface::InitItemTypes`' item-type half
  (`Interface.cpp:2676–2727`): the 32-column slot-bit matrix, forced inventory
  bit, weapon critical defaults, 16-bit `itemdata.2da` type narrowing and
  out-of-range row handling all match upstream.
- Verified the six armor/shield/critical queries (`Interface.cpp:2869–2922`),
  `CheckItemType` (`:3019–3022`) and `CanUseItemType` (`:2926–3017`). Tests now
  exercise the real table rather than only its forwarding exports: two-handed
  slot masking, invalid types, custom/constant actor restrictions, equipped
  bypass, UMD marking and every feedback/header branch.
- Boot already installs this canonical table for actor and inventory services,
  so no runtime wiring or behavior changed. Structural coverage remains 93.5%;
  the generated verification census is 677 mechanical ports, 324 verified
  (74.7% proven), with 171 still unchecked.
- Verification: focused item-type 7/7; unit 3705/3705, BG2:EE 3766/3766, demo
  3880/3880; lint/format, engine purity and web build pass.

## Round 1242 — transactional authored Save window (2026-11-27)

- Fixed the reported `Auto-Save` overwrite failure. `openHudCanvas` wired
  `GUISAVE` directly to `eng.saveGame`/`eng.deleteSaveGame`, bypassing the browser
  save overlay's draft. Overwriting a slot therefore deleted the old directory
  outside a transaction and the following `MakeDirectory("save")` was correctly
  refused with `no save in progress` (`VFS.cpp:439–461`).
- The host's Save window services now run both operations through the existing
  `saveOperation` → `SaveFilesystem.commitNow` path (`GUISAVE.py:31–305`). The
  whole delete/recreate/write sequence sees one draft; publication remains
  ordered and atomic, and the intentional no-draft write guard is unchanged.
  Missing browser save storage logs and refuses rather than using a direct,
  untransactional fallback.
- Added host-boundary tests proving engine save/delete calls happen only inside
  the transaction. The real-data web-save round trip now writes Auto-Save twice
  and reloads the second value on BG2:EE and the classic demo. The final r1241
  item-type fixture correction is also included: focused item-type 8/8.
- Verification: unit 3708/3708, BG2:EE 3769/3769, demo 3883/3883; lint/format,
  engine purity, web build and `git diff --check` pass. Structural and
  verification coverage are unchanged.

### Round 1242 addendum — real BG2:EE browser round trip

- Drove the authored canvas Save window against the live BG2:EE mount: created
  `TX Probe 20261127`, changed party gold, overwrote the same slot, and loaded it
  through the authored Load window. The reloaded campaign reflected the second
  write; the console showed both ordered publications and no `no save in progress`
  refusal. The probe slot was then deleted through the same transactional service.
- The in-app browser exposed no pointer surface, so control actions were invoked
  through page evaluation against the real engine window/control objects; this was
  not a visual pointer-click or screenshot validation.

### Round 1243 — canonical monster-summoning 2DA lookup

- Fixed a production-only receiver/result-shape defect in `MonsterSummoning` and
  `IWDEEMonsterSummoning`: both handlers called a nonexistent
  `GameData::getResRefFrom2DA` and consumed an object, while GemRB calls
  `core->GetResRefFrom2DA` with three output `ResRef`s
  (`core/Interface.cpp:4108–4126`; `plugins/FXOpcodes/FXOpcodes.cpp:4130–4185,
8431–8451`). The old object-shaped test mock concealed the missing lookup.
- The canonical JS seam now returns `[monster, hit, areahit]`; boot injects the
  `Interface.js` helper into `fxctx` before descriptor registration. BG2 retains
  the empty-hit `Resource2` fallback and table selection; IWDEE retains its
  `smtables` row lookup and `EAM_SOURCEALLY` argument. A missing boot delegate
  logs instead of silently producing an empty lookup.
- Deterministic helper and handler tests pin the random row, first three columns,
  short/missing tables, full summon argument tuples, and fallbacks. A real-demo
  boot test loads `MONSUM01`, observes the selected resref at
  `GameData::GetCreature`, and verifies the controlled actor is added to the map.
- Retired stale pending entries `core-scattered-gaps` and `ee-support-gaps` after
  a current-source census: every helper they called missing is implemented,
  including `CanUseItemType`, `GetShieldFailure`, `GetRumour`, `GetToken`,
  `MakeAction`, `CleanupIEScript`, `PermanentStatChangeFeedback`, and `pcf_xp`.
  EE-only script registrations/collision overrides are present; ARE semantic
  round-trip was already proven, and source-byte order/stride identity is not the
  runtime contract.
- Verification: unit 3710/3710, BG2:EE 3771/3771, demo 3886/3886; lint/format,
  engine purity, web build and `git diff --check` pass. `GetResRefFrom2DA` is now
  marked `verified, unit-tested`; no commit was created.

### Round 1244 — canonical inventory item-data contracts

- Closed the production inventory-service gap: `FindStealableItem` calls
  `core->Roll(1, slotcnt, -1)` before its parity-derived direction/wraparound
  scan (`Inventory.cpp:2095–2122`). Boot now injects canonical `Interface::Roll`;
  deterministic tests pin odd/even starts and the full slot walk.
- Restored ITM fields the mapper was dropping: `ReplacementItem`,
  `AnimationType`, `WeaProf`, `LoreToID` and `ItemExcl`
  (`ITMImporter.cpp:130–235`). `AnimationType` is an `AnimRef`, so the engine
  default is an empty string, not a number (`CharAnimations.h:148`). Zero
  `WeaProf` now performs the lazy `proftype.2da` fallback (`:63–73,158–163`) and
  narrows the integer result to `ieByte`; the cache is keyed by loader identity.
- Production boot now constructs `ItemMgr` over the canonical `Table` wrapper
  (`ItemMgr.cpp:14–19`) and passes the resref into `importItem`. This preserves
  `GameData::GetItem`'s ordering — `newItem->Name = resname` before
  `sm->GetItem(newItem)` (`GameData.cpp:166–168`) — so the `itemexcl.2da` lookup
  sees the name (`ITMImporter.cpp:217–222`). Missing tables/rows log with item
  context rather than silently returning incomplete data.
- Corrected fixed-width string decoding to `DataStream.h` law: stop at the first
  NUL (`FixedSizeString::length`), then right-trim newline/tab/carriage-return
  and spaces (`DataStream.h:36,142–146`). Synthetic tests cover embedded NULs,
  trailing whitespace and case preservation; real-disc tests derive expected
  values from the actual ITM bytes and tables through the production loader.
- The restored `LoreToID` exposed two stale action-bar assumptions: stock
  `AMUL01` remains unidentified, so its identify-required equipment ability is
  correctly hidden. Both real-data tests now assert that gate, identify the
  item, then verify Use; engine behavior was not weakened to satisfy the old
  fixture.
- Verification: focused inventory/ITM/boot and real-disc suites pass; unit
  3714/3714, BG2:EE 3775/3775, demo 3892/3892; lint/format, engine purity and web
  build pass. Four canonical methods now carry `verified, unit-tested` markers.
  No commit was created.

### Round 1245 — canonical character ability rolling

- Added `getAbilityLimits` and `rollAbilities` to the existing character-generation
  numeric module, mirroring `GUIScripts/GUICG4.py:34–69,96–147` rather than
  inventing a host-side roller. Bounds combine the race minima/maxima with the
  class or kit requirements; racial modifiers affect minimum, maximum and the
  dice total, while the optional class modifier affects maximum and the dice
  total. Minimums clamp to 1 and maximums to 25 as upstream does.
- Preserved `GUICommon.GetKitRowName`'s class-row fallback for unkitted
  characters (`GUIScripts/GUICommon.py:327–338`) when reading `ABCLASRQ` and
  `ABCLSMOD`. This matters during ordinary class selection: passing an empty kit
  row would silently lose the class requirements and modifiers. As in
  `GUICG4.py:170–172`, both class tables deliberately share the single `KitIndex`
  resolved from `ABCLASRQ`; this shared-row behavior is pinned even when a
  synthetic modifier table has a different row order.
- Ported the complete ordering: roll exceptional Strength once on d100, roll
  each ability with rejection-rolled 3d6 plus its modifier, then reroll the whole
  set while its total is below 75 and the legal maxima can reach 75. All-18 mode
  assigns 18/100 without consuming dice. A legal maximum no greater than the
  minimum terminates after one deterministic pass, matching the GUI's empty
  rejection loop.
- Required tables log and throw when unavailable; `ABCLSMOD` stays optional.
  Deterministic tests pin bounds, class fallback, illegal-roll rejection, dice
  call order, whole-set reroll, low-maximum termination, exceptional Strength,
  all-18 behavior and missing-table failures. The demo-disc test exercises the
  actual tables and asserts every score is within its canonical bounds.
- This is the numeric law only: character-creation screens, point redistribution
  and replacing the explicitly provisional host protagonist remain unfinished.
  Verification: focused synthetic and real-disc suites pass; unit 3720/3720,
  BG2:EE 3781/3781, demo 3899/3899; lint/format, engine purity, web build,
  manifest validation and `git diff --check` pass. No commit was created.

### Round 1246 — canonical ability redistribution and stat assignment

- Completed the remaining numeric `GUICG4` laws with `adjustAbilityPoints` and
  `applyAbilityRoll`. `PlusPress`/`MinusPress` (`GUIScripts/GUICG4.py:239–280`)
  start from `RollPress`'s zero available-point budget: a decrease releases one
  point only above the class/race minimum, while an increase consumes one only
  below the maximum. The six-score total is conserved; expected refusals log the
  ability and reason, and invalid indexes or step sizes log and throw.
- `NextPress` (`GUIScripts/GUICG4.py:315–340`) now reads each `ABILITY.2DA` row's
  stat id from column 3 and assigns the matching ability plus `IE_STREXTRA`.
  Assignment uses `Actor.setStat`, matching the engine's canonical
  `SetPlayerStat` seam (`boot.js:3607`, `Actor.cpp:2524–2543`) rather than writing
  base stats directly. A missing `ABILITY.2DA` logs and throws.
- Synthetic tests pin the exact plus/minus guard order, point and score
  conservation, minimum/maximum refusals, invalid inputs, stat-id table mapping,
  exceptional Strength and missing-table failures. The real-disc test applies a
  canonical roll to an engine actor and verifies all six effective stats and
  exceptional Strength.
- Character-creation screens, store/recall controls and replacing the explicitly
  provisional host protagonist remain unfinished; this round ports their numeric
  prerequisites without introducing a host-side substitute. Verification: focused
  synthetic and real-disc suites pass; unit 3723/3723, BG2:EE 3784/3784, demo
  3902/3902; lint/format, engine purity, web build, manifest validation and
  `git diff --check` pass. No commit was created.

### Round 1247 — canonical ability-roll store and recall

- Added `storeAbilityRoll` and `recallAbilityRoll` for `GUICG4.py:288–307`.
  Store snapshots the six ability values, the `Ability -1` available-point
  budget and `StrExtra`; recall restores all three and recomputes the displayed
  total as the six scores plus unspent points, matching `UpdatePointsLabel`.
- The snapshot copies the ability map so later plus/minus edits cannot mutate
  stored values. Recall replaces the live values rather than retaining aliases
  to the snapshot, and leaves the race/class-derived limits untouched.
- Synthetic tests pin snapshot isolation, exceptional-Strength restoration,
  point-budget restoration and total recomputation even when the live total is
  stale. Character-creation screens and the store/recall controls remain
  unfinished; this round ports only their numeric state law. Verification:
  focused synthetic and real-disc suites pass; unit 3724/3724, BG2:EE
  3785/3785, demo 3903/3903; lint/format, engine purity, web build, manifest
  validation and `git diff --check` pass. No commit was created.

### Round 1248 — canonical starting XP and class-level derivation

- Ported `GUICG2.SetClass`'s numeric handoff as `getStartingXP` and
  `setupStartingXP`. ToB reads `STARTXP2`; BGT's BG1 mode assigns zero;
  Classic Adventures assigns 100; normal SoA reads `STARTXP`. Barbarians use
  the fighter XP row, while level derivation still follows the selected class.
- Added `getLevelFromExp` for `LUCommon.GetNextLevelFromExp`: scan `XPLEVEL`
  from column 1, return the first threshold strictly above XP, and return the
  table width when XP reaches or exceeds the cap. Equality therefore advances
  to the next level. Multiclass XP is divided without truncation and the
  resulting levels are assigned to `IE_LEVEL`, `IE_LEVEL2` and `IE_LEVEL3` in
  class-row order.
- `finishChargen` now initializes XP and levels before HP, THAC0, saves, lore,
  class abilities and gold. The explicit-level `createPartyMember` harness
  passes `deriveLevels: false` and can receive campaign flags, preserving its
  requested debug level without bypassing campaign XP selection.
- Synthetic tests pin campaign precedence, barbarian substitution, threshold
  equality/cap behavior, three-class XP division and stat assignment,
  explicit-level preservation, and missing-table/class failures. Real-disc
  tests cover SoA, ToB and fighter/mage starts, and compare canonical
  derived-level HP against an explicitly created actor at the same level.
- Corrected four stale GUI fixtures that used invalid class ID 0 for fighters
  to BG2's fighter ID 2; the canonical class-row validation was not weakened.
  Missing save/THAC0/lore/HP/gold tables now log contextual errors instead of
  silently leaving baseline stats. Character-creation screens and replacement
  of the provisional protagonist remain unfinished. No commit was created.
- Verification: unit 3729/3729, BG2:EE 3790/3790, demo 3909/3909; lint/format,
  engine purity, web build, split-manifest JSON validation and `git diff --check`
  pass. Generated coverage remains 244 verified files, 75.3% of mechanical ports
  verified; the engine is not yet complete.

### Round 1249 — canonical BG2 chargen skills screen

- Ported the owning BG2 skills screen (`GUIScripts/bg2/GUICG6.py:18–76`) as
  `GUIScripts/GUICG6.js`. It loads `GUICG:6`, resolves `GUICG:0` through the
  canonical scripting registry, delegates allocation to `setupSkillsWindow`,
  and mirrors the remaining pool into `SkillPointsLeft`.
- Added `PositionCharGenWin` (`GUIScripts/bg2/CharGenCommon.py:19–24`) with the
  upstream bottom-alignment and x/y-offset formula. Only this helper is ported
  from `CharGenCommon`; the rest of that module remains partial.
- Preserved the screen contract: Done remains disabled until all points are
  spent, saves before advancing to `GUICG9`, Back discards unsaved picks before
  returning to `CharGen6`, and classes with no assignable points skip directly
  to `GUICG9`. Classic/EE control ids and Return/Escape hotkeys follow upstream
  (`GUIClasses.py:346–350`).
- The selected actor is an explicit argument instead of the Python `Slot`
  global; variable writes and script navigation are injected services. Missing
  actors, services, windows or controls log contextual refusals rather than
  failing silently.
- Synthetic tests pin positioning, both control layouts, point gating, save and
  discard ordering, skip navigation and refusal logs. Authored classic and EE
  `GUICG` packs exercise allocate → Done/save → reopen → unsaved pick →
  Back/discard. Broader class/kit selection, proficiency, memorization and host
  integration remain unfinished. No commit was created.
- Verification: unit 3735/3735, BG2:EE 3797/3797, demo 3916/3916; lint/format,
  engine purity, web build, split-manifest JSON validation and `git diff --check`
  pass. Generated coverage remains 244 verified files and 75.3% of mechanical
  ports proven; the engine is not yet complete.

### Round 1250 — canonical BG2 chargen proficiency screen

- Ported the owning BG2 proficiency screen (`GUIScripts/bg2/GUICG9.py:15–47`)
  as `GUIScripts/GUICG9.js`. It loads `GUICG:9`, reads all three class-level stats,
  delegates allocation to `setupProfsWindow`, and keeps Done disabled while
  `ProfsPointsLeft` is nonzero.
- Completed the chargen duties in the canonical allocator
  (`GUIScripts/LUProfsSelection.py:65–163,280–312,429–451`): resolve `GUICG:0`
  through the scripting registry, apply `PositionCharGenWin`, set the initial
  description (`9588`), publish the capped point pool, and republish it after
  every spend, refund or nullify. The service remains optional for existing
  level-up callers that consume selection state directly.
- Preserved the screen contract: Done closes before writing proficiency stats
  and advances to `CharGen7`; Back closes without saving and returns to
  `CharGen6`. Return/Escape hotkeys follow upstream. The selected actor and
  variable/navigation services remain explicit injection seams, and all new
  refusal paths log contextual diagnostics.
- Synthetic tests pin classic/EE geometry, initial text, disabled Done,
  allocation, refunds, point-variable updates, save/discard ordering,
  navigation, the public export and refusal logs. Authored classic and EE
  `GUICG` packs exercise allocate → Done/save → reopen → unsaved pick →
  Back/discard. The allocator's BG1/IWD1 layouts and its existing chargen
  proficiency effect-dispel seam remain unfinished; no commit was created.
- Verification: unit 3739/3739, BG2:EE 3802/3802, demo 3921/3921; lint/format
  (no errors), engine purity, report regeneration, web build, split-manifest
  JSON validation and `git diff --check` pass. Generated coverage remains 244
  verified files and 75.3% of mechanical ports proven; the engine is not yet
  complete.

## Level Up preparation and confirmation (2026-11-27)

- The authored Level Up window prepares HP, saving throws, THAC0 and lore
  when it opens. Done saves its skill and proficiency selections before
  writing class levels and applying spell slots. This also keeps the
  Record preview's level difference from being counted twice
  (`LevelUp.py:148–182,442–484`).
- The existing atomic engine entry point uses the same preparation and
  immediate commit. The authored window defers the level callbacks and uses
  its own spell-table save path. BG2:EE and classic tests check the early
  HP gain, the preview level, and Return committing the level. The BG2:EE
  sorcerer test checks that its new slot waits for the main Done action.

- The same verification run exposed a race-window regression from the
  current branch. `GUICG8.py:37–46` places Back two IDs after the last race
  button, at control 10 in the installed classic and EE packs. The port now
  uses that control and both real-data navigation tests exercise it.

## Level Up completion refresh (2026-11-27)

- `LevelUp.py:495–498` closes the picker, refreshes the portraits,
  then updates the Record description through the `WIN_TOP` alias.
  The stock BG2:EE and classic tests verify that ordering and confirm
  the new class header in the Record pane.

## Restore the former dual class on Level Up (2026-11-27)

- The authored Done path detects the crossing from at or below the former
  class level to above it. After saving spell slots it forces the class
  callback, restores the higher proficiency through the Proficiency effect,
  and compares the former THAC0 and saves
  (`LevelUp.py:488–493,515–563`, `GUIScript.cpp:223–232,11790–11825`).
- Former arcane and divine casters regain their slots. Former priests
  relearn the spells their original class can cast (`LevelUp.py:565–601`).
  The BG2:EE test exercises a tie and a crossing for former mages and
  clerics. The legacy atomic engine call retains its existing behavior.

## High-level abilities in Level Up (2026-11-27)

- Throne of Bhaal data enables the class and multiclass `lunumab` budget.
  Positive picks enable the High-Level Abilities button and gate Done
  (`LevelUp.py:201–241,294–317,501–513`).
- `bg2/LUHLASelection.py:29–425` opens `GUIREC:8`, reads the class/kit
  table via `luabbr`, and applies the eligibility, prerequisite and
  exclusion rules. On Done the picker applies or learns the spells and
  records each pick through the HLA effect. The Proficiency and HLA calls
  share `GUIScript.cpp:11790–11825` effect construction.
- The stock BG2:EE test crosses fighter level 20, learns a prerequisite
  pair, and verifies that the effect and learned spell survive the parent
  Level Up commit. A synthetic table case checks multiclass thresholds.

## Level Up news and picker budgets (2026-11-27)

- `LevelUp.py:86–91,244–264,319–454` reads base stat gains and the actual
  initial budgets from the skill and proficiency pickers. The summary
  shows the reactivation heading on a dual-class crossing.
- Spell-slot lines precede backstab, Lay on Hands, HP, lore and skill
  points. The latter ability gains use the authored table columns and
  the existing `SPCL211` spell check. The exact-output test pins the
  order and the stock tests verify the skill budget and reactivation
  heading through the authored windows.

## BG2 character creation spell selection (2026-11-27)

- `GUICG7.py:16–60` resolves the class spell table, kit and starting level,
  skips non-arcane classes to `GUICG6`, and opens the shared picker.
  An unset kit uses the generalist value. The EE sorcerer-kit override
  reads `MXSPLDD` (`Spellbook.py:923–930`).
- `LUSpellSelection.py:47–223,246–321,567–635` provides chargen positioning,
  six-column scrolling, recommendations, page saves and navigation.
  In the stock EE CHU, the authored Cancel and scrollbar are 42 and 40.
  The port binds those controls where the upstream script's classic
  Cancel lookup and generated scrollbar would miss them.
- Classic and EE tests exercise recommendations, Escape after a partial
  save, reopening, and advancing after the last page. This is the
  authored script entry point. The provisional hero flow remains separate.

## BG2 character creation racial enemy (2026-11-27)

- `GUICG15.py:21–108` selects the table from the class's `HATERACE`
  field and binds its race IDs to the eleven buttons in `GUICG:15`.
  The scrollbar and radios use the shared engine dictionary and native
  control bindings (`GUIClasses.py:320–322`, `Control.cpp:148–199`,
  `Button.cpp:564–595`). The scrollbar's binding sets the initial
  offset to its maximum, and rebinding a radio writes its ID.
- Both installed CHU packs exercise scrolling, the description and
  radio state, the Done gate, Return to confirm, and Escape to clear
  the stat and return to `CharGen6`. Classes without a table skip the
  window. The preceding `CharGen6` overview still needs wiring. It
  clears prior skills, proficiency choices, and wizard and priest
  spell picks and slots, then rebuilds slots at the appropriate casting
  class levels and learns eligible divine spells
  (`GUIScripts/bg2/CharGen6.py:18–105`).

## BG2 character creation skills overview preparation (2026-11-27)

- `CharGen6.py:16–97` resets thief skills and temporary choices, clears
  wizard and priest spells and slots, assigns slots using the first
  eligible class component's level, and learns the divine spells.
  The actor's racial enemy stat and innate book survive preparation.
  The port takes the actor and `DisplayOverview` callback from the
  caller. The shared authored overview and campaign dispatch still
  need wiring.
- The skill and proficiency reset functions stay with their respective
  allocators (`LUSkillsSelection.py:426–433`, `LUProfsSelection.py:44,73,453–459`).
  Spellbook owns the shared slot table interpreter and EE sorcerer-kit
  test (`Spellbook.py:624–662,923–930`). The real-data tests verify
  distinct multiclass levels, reset on revisiting the step, and
  Dragon Disciple slot bonuses. The synthetic test covers missing level
  rows, druid table fallback, and the IWD2 slot branches.

## Restore gameplay after saving (2026-11-27)

- `GUISAVE.py:172–197` closes the confirmation, save list, and focused
  top window in that order before writing. The port calls the shared
  `CloseTopWindow`, whose close handler restores the Options entry pause
  state and game input (`GUICommonWindows.py:130–167`). Cancel keeps the
  Options window and its pause.
- The browser also opens the same save list directly. It tracks the
  live `GUISAVE:0` window for input blocking and restores the prior
  input state on close or failed open. The old cached page name held the
  simulation clock after the save list was gone. The host now suspends the
  clock for the storage write and leaves the save list's pause to its
  caller. The stock BG2:EE headless test exercises direct save, cancel
  back to Options, and confirmation when gameplay was running or
  explicitly paused before Options opened.

## BG2 character creation overview hub (2026-11-27, r1251)

- `CharGenCommon.py:27–231` is ported whole: `DisplayOverview` loads
  `GUICG:0`, sets the step, locks the portrait button and draws the
  `LargePortrait` token only when it or `NOPORTMD` exists as a BMP
  (`:37–44`, `Button_SetPicture` fallback `GUIScript.cpp:3371–3401`), and
  enables exactly one step button (`SetButtonStateFromStep :233–271`; the
  BG2 demo locks Accept). The overview text appends one part per finished
  step, including exceptional strength, thief skills from
  `skills`/`thiefskl`/`thiefscl`, known arcane and divine spells, the racial
  enemy and the BG2 proficiencies after the first eight BG1 rows.
- Press handlers follow upstream exactly. BackPress closes the overview
  before `CharGen<step-1>`. Start over keeps the window open and clears the
  portrait tokens. Cancel at step 1 closes the window and frees the slot
  through `CreatePlayer("", slot|0x8000)`. NextPress maps steps 1/2/6/7/8/9 to
  `GUICG1/GUICG8/GUICG15/GUICG13/GUICG5/CharGenEnd` and steps 3–5 to
  `GUICG<step-1>`.
- `GetKnownSpellsDescription` (`Spellbook.py:93–103`) reverses the deduplicated
  known list and then stable-sorts it by level. Both Python and JS sorts are
  stable, so the order within a level is reversed page order.
- `GemRB.CreatePlayer` (`GUIScript.cpp:5305–5345`) and `SetCreatureStat`
  (`:223–256`) now live in the GUIScript plugin. The CharGen step scripts write
  stats through `SetPlayerStat`'s default `pcf = 1` path (`SetBase` +
  `CreateDerivedStats`), not raw base writes.
- Fix: `CREImporter::GetActor(is_in_party)` sets `InParty` before scripts bind
  (`CREImporter.cpp:813–816`). The JS importer ignored GameData's party slot,
  so `LoadCreature(ref, slot)` joined at `size + 1`. It now carries the slot.
- The slot actor lookup (`GetVar("Slot")` + `GetPlayerStat`) is a small port
  seam in `CharGenCommon.js` (`slotActor`), not a separate file. The host's
  `SetNextScript` dispatcher that runs these `OnLoad`s, and the remaining
  `GUICG1/2/3/4/5/10/13/19/22/23/24` and `CharGenEnd` windows, are still
  pending.

## BG2 character creation gender, class, alignment and name (2026-11-27, r1252)

- `GUICG1.py`, `GUICG3.py` and `GUICG5.py` are ported with their Back
  and Done flows. Gender and alignment radios bind to the shared GUI
  dictionary through `SetVarAssoc`. As upstream, binding a radio with the
  `SET` op writes its value immediately (`Control.cpp:189–192`). GUICG1 loads
  with `Gender = 2`, and GUICG2 opens on the last allowed class with Done
  enabled and that class's description shown. The port keeps both quirks.
  GUICG3 rewrites the selected index as the IDS value before Done stores it.
  GUICG5 is modal (`MODAL_SHADOW_GRAY`) and stores `CHARNAME`.
- `GUICG2.SetClass` (`:121–172`) uses `LUCommon.GetNextLevelFromExp`
  (`LUCommon.py:250–260`), now ported in its home module. It applies Python 3
  true division to the multiclass XP share. On EE, it shifts the stock class
  buttons up by 10 pixels or creates the missing shaman slot through
  `GView.CreateButton` (`GUIClasses.py:154–158,175–177`). It uses the
  `CreateView` button case (`GUIScript.cpp:2085–2086`).
- `core/CharGen.js` and `core/LevelUp.js` still have their own XP-to-level
  helpers for the provisional protagonist. Per rule 13, remove those
  stand-ins once the host runs the authored flow.
- Data fix: GemRB mounts the whole `unhardcoded/<GameType>` directory, then
  `unhardcoded/shared`, at the lowest priority (`Interface.cpp:393–402`).
  The classic `bg2` vendor allowlist omitted tables that the original data
  lacks: `clsrcreq`, `racethac`, `stylbonu`, `HPBARB`, `k_m_*` and others.
  GUICG2 could not filter classes by race. `scripts/vendor-unhardcoded.mjs`
  now vendors each game-type directory whole. The unit suites, EE suites and
  demo suites are unchanged.
- GUICG8 and GUICG15 now write race and racial-enemy stats through
  `SetPlayerStat` (`SetBase` + `CreateDerivedStats`) instead of raw base
  writes.

## Chargen script dispatch, multiclass and kit windows (2026-11-27, r1253)

- `Interface::HandleFlags` handles `QF_CHANGESCRIPT` by loading the next
  script and running its `OnLoad` (`Interface.cpp:889–893`). Boot's
  `pumpFlags` now passes a GUI ScriptEngine for that branch. `LoadScript`
  resolves a ported module by name and logs a refusal for an unported one,
  such as `GUICG24` or `GUIPortraitCommon` in chargen. `RunFunction` calls the
  module function with `guiScriptSvc()`, the GemRB module facade.
  `GetVar` returns `null` for an unset variable because scripts test `None`
  (`CharGenCommon.py:90–94`). The older GUIWORLD view still uses numeric
  values. Every chargen script now exposes `onLoad(svc)`; GUICG6/7/8/9/15
  wrap their existing entries.
- The host loop does not call `pumpFlags` yet, and no Start2 screen offers
  New Game (`Start2.py:124–131`: PlayMode, `Slot = 1`, `LoadGame(None)`,
  `SetNextScript("CharGen")`). Wiring the live browser path is the next step.
- `Table_GetValue` (`GUIScript.cpp:630–672`) is ported as `tableGetValue`.
  Scripts such as GUICG22 depend on Python's result typing: by default a
  numeric cell becomes a number and other cells stay strings (`"*"`). `GTV_INT`
  returns 0 for invalid values, and `GTV_REF` returns the TLK string. An
  unknown row or column name reads the table default.
- `CreateView` builds a scrollbar from six frames of a named BAM
  (`GUIScript.cpp:2021–2044`). `CreateScrollbarARGs` and `CreateScrollBar` use
  the per-game frame order and fallback BAM (`GUIClasses.py:15–39,179–181`).
- GUICG10 creates the extra multiclass button and scrollbar beyond 10 and
  11 rows. GUICG22 keeps its module-level `Init`/`KitSelected` redraw state.
  `RaceAllowsKit` looks up the displayed kit name as a `clsrcreq` row and
  falls back to the class row, as upstream does. Mages preselect the
  generalist. NextPress stores `KITIDS` on EE and `UNUSABLE` on classic, or
  the gnome's `magesch` value.

## Chargen abilities and the live script dispatch (2026-11-27, r1254)

- `GUICG4.py` is shared by BG1, BG2 and IWD1. The port runs the BG2
  branches and logs refusals for the BG1/IWD1 continuations, whose chargen
  modules are not ported (`:226–232,328–340`). CalcLimits reads the
  `ABRACERQ` min/max pair, the `ABCLASRQ` minimum by kit row, and the
  `ABRACEAD`/`ABCLSMOD` modifiers. It then clamps the result to `[1, 25]`.
  RollPress rerolls the six scores while their total stays below 75 and the
  maxima can reach 75. It also rolls the 1–100 exceptional strength for
  `STREXTRA` classes. Ctrl+8 is the hidden all-18s button. Its global hotkey
  is created through `CreateButton(2000, 0,0,0,0)`.
- `IsBG2()` is classic-only (`GameCheck.py`). EE keeps its ability labels
  and unlabeled buttons, while classic deletes labels `0x10000009+i` and
  relabels buttons 30–35 (`GUICG4.py:202–209`).
- `GWindow.DeleteControl` → `RemoveView(view, True)`
  (`GUIClasses.py:197–200`, `GUIScript.cpp:1926–1949`) now lives once in
  `GUIClasses.js`. GUIJRNL and GUIMG no longer keep private copies.
- The browser host already ran `mainLoopFrame`'s `while (QuitFlag &&
QuitFlag != QF_KILL) HandleFlags()` loop (`Interface.cpp:1040–1043`), but its
  flag seams had no GUI ScriptEngine. Every `SetNextScript` therefore
  disappeared silently in the live game. Now the loop runs ported scripts and
  logs a refusal for any unported one.

## Chargen finish: CharGenEnd and the LUCommon stat laws (2026-11-27, r1255)

- `CharGenEnd.py:18–150` is ported. It sets reputation (`BGCommon.SetReputation`,
  ×10 from `repstart`, and the party value for slot 1). Then it sets APR 2,
  zero HP, saves, THAC0, lore and HP, class/kit abilities, and SoA `abstart`
  Bhaal powers when `oldgame` is 1. It also sets `strtgold` gold, with
  MONK→FIGHTER and SORCERER→MAGE fallbacks, BGEE's `stweapon` and EA 2.
  CustomizeChar sets the name, `MC_EXPORTABLE` and portraits, and stores the
  biography in `StrRefs[74]`. RunGame raises `QF_ENTERGAME` through
  `GemRB.EnterGame` (`GUIScript.cpp:355–359`) and queues the
  EquipWeapon/ChargeSpells timed event.
- The LUCommon laws now live in `GUIScripts/LUCommon.js`, their upstream home:
  `_SetupLevels`, `SetupSavingThrows`, `SetupThaco`, `SetupLore` and
  `SetupHP`. `SetupSavingThrows` reads the base save at
  `IE_SAVEVSDEATH + i`, where `i` is the preceding class loop's leaked index
  (`LUCommon.py:232`). The port keeps that quirk. HP rolls follow the
  `hpconbon` minimum roll at difficulty 3 or higher without "Maximum HP",
  with Python `int(x + 0.5)` truncation.
- `core/CharGen.js` still duplicates these laws for the provisional
  protagonist. Remove it once the host enters the game through this path.
  Not yet ported: `GemRB.SaveCharacter` (the `gembak` export), `GiveEquipment`,
  and a host `EnterGame` seam. `HandleFlags` now logs when `QF_ENTERGAME`
  has no seam instead of skipping it silently.

## Live chargen host phase and GUI law fixes (2026-11-27, r1256)

- The host runs authored character generation before any area loads when
  `?chargen=1` is set (`apps/game/chargen-screen.js`). Boot's
  `updatePregameLoop` is `Interface::Main` with no GameControl
  (`Interface.cpp:1029–1083,1892–1912`). `newSingle` ports `Start2.NewSingle`,
  and `QF_ENTERGAME` runs `runEnterGame` (`:858–884`), which hands the
  protagonist to the host's map entry. The flow is checked live on BG2:EE from
  gender through voice selection. Text entry in the name field still does not
  receive text, so `CharGenEnd`'s game entry is checked headlessly only.
- `GUIPortraitCommon` is ported for both modes. The GUIREC custom window
  previously used the chargen control IDs (`:59–68`). `GUICG13`, `GUICG19`,
  `ColorStatsFromPortrait` and `ColorStatsFromEETables` are ported. The voice
  set helpers now live in `GUICommon`.
- GUI fixes:
  - `View.AddSubviewInFrontOfView` without a sibling now inserts at
    `subViews.begin()` (`View.cpp:398–404`). The JS version appended at the
    front, so authored scrollbar proxies swallowed clicks.
  - TextArea attaches its scroll view through the base method (`TextArea.cpp:227`).
  - `LoadWindow` defaults to `PosCentered` (`GUIScript.cpp:523`).
  - The canvas adapter's `BlitVideoBuffer` adds the buffer origin
    (`SDL20Video.cpp:446–447`). Modal windows had been drawn at (0,0).
  - `CreateView` buttons receive the button font (`Button.cpp:24`).
  - `PaperDoll.SaveStats` and boot `SetPlayerStat` write base stats with PCFs
    (`GUIScript.cpp:223–256`). The previous code changed only Modified stats.

## BG2 character creation biography (2026-11-27)

- Registered `GUICG23` with the chargen script dispatcher. The authored
  window reuses the engine's editable TextArea and subview replacement
  helper. Clear refocuses the editor, Done persists `BIO`, and Escape
  returns to step nine with the previous token (`GUICG23.py:11–68`).
- Installed classic and EE data exercise the final-review button through
  dispatch, text input, reopen, Cancel, and finalization to the character's
  biography string (`CharGenEnd.py:100–118`). The demo's missing default
  biography strref renders empty through the text area's markup parser.

## BG2 character import (2026-11-27)

- The dispatcher routes the `GUICG:24` source chooser to `ImportFile` or
  `ImportGame`. Both use the authored `GUICG:20` controls. File import
  lists exports with the shared resource directory reader, replaces the
  selected party slot and advances to `CharGen7`. The saved-game list
  is empty in GemRB and leaves Done disabled (`GUICG24.py:10–51`,
  `ImportFile.py:13–65`, `ImportGame.py:12–55`).
- `GameData::LoadCreature` resolves the profile before the installation
  (`GameData.cpp:60–105`). Boot supplies the mounted filesystem and
  character decoder. The importer uses the CHR offset, player name and
  quick slots with the existing CRE V1.0 decoder
  (`CREImporter.cpp:438–455,619–654,702–709,925–931`).
  Other embedded CRE formats and the matching CHR writer remain pending.
- Headless stock classic and EE tests run the complete dispatch, with
  in-memory exports exercising a profile override, installation fallback,
  quick spell restoration, portrait tokens and corrupt offsets.

## BG character export (2026-11-27)

- `CREImporter.cpp:503–579,2625–2643` writes a 100-byte BG header around
  the existing CRE writer. BG1 uses `CHR V1.0` and BG2 uses `CHR V2.0`.
  Names follow the game's TLK encoding. The header records the embedded
  CRE offset and size, four quick-weapon slots and headers, three spells
  and three quick-item slots and headers.
- Record export, scripted export, and the chargen `gembak` backup share
  `Interface::WriteCharacter` (`Interface.cpp:3780–3818`,
  `GUIScript.cpp:4272–4281`). The browser captures the character and
  biography together in one storage draft. The core retains upstream
  installation-first export on classic games and profile-only export
  for EE. Classic and EE headless tests verify the finalization backup
  and re-import of writer-generated exports.

## BG2 expansion event and starting equipment (2026-11-27)

- `Game.py:20–24,49–183` drives the BG2 campaign entry settings and
  responds to `EF_EXPANSION`. The host mounts the existing message window
  during game entry. ToB changes the master script, world map and party
  scripts, sets the globals, and applies the protagonist equipment and
  innate spell rules. SoA keeps its master script and adds the authored
  `xnewarea` data once.
- `AddNewArea` uses the serialized north, west, south, east direction order
  and retains the original outer-row lookup for encounter resrefs
  (`GUIScript.cpp:2642–2751`). `CreateItem` maps a GUI slot row to the
  inventory slot, equips it, and refreshes quick slots (:9713–9751).
- `GiveEquipment` reads the kit column in `25stweap`, maps the rows to
  slots, keeps the authored stack counts, corrects `LEATH14`, skips
  existing items and identifies the grants (`CharGenEnd.py:149–229`).
  The imported-character branch logs a full inventory and uses
  `CreateItem`'s ground fallback when the slot tuple is exhausted.
- Headless EE tests exercise the expansion flag, fresh and imported
  protagonist branches, and the 22 links added by the SoA map upgrade.

## Character generation export-only window (2026-11-27)

- `ExportFile.py:16–80` uses the authored `GUICG:21` modal, lists
  character exports, and focuses the filename field. Done initially
  stays disabled, then enables on an edit or list selection. Confirm
  uses the same `SaveCharacter` path as the campaign backup. Confirm
  and Cancel both queue the `NextScript` token for BG2. The start
  menus and BG1's distinct callback flow remain pending.
- The classic and EE dispatch test checks the export-only branch of
  `CharGenEnd.py:112–147`, the filename copy and edit paths, and the CHR
  produced on Return. Escape skips the write and queues the return script.

## BG2 campaign chooser and main menu (2026-11-27)

- `Start.py:11–76,115–165` binds the stock BG2 campaign chooser and
  updates the master script, world map, theme and intro-seen flags.
  Classic installs without ToB skip the chooser. The loose demo font
  check follows `bg2/Autodetect.py:18–29` and
  `AutodetectCommon.py:8–37`.
- `Start2.py:9–193` binds the authored main and single-player screens,
  tutorial and quit confirmation. Its New Game transition reuses the
  default GAM loader with the selected WMP before scheduling chargen
  (`Interface.cpp:2539–2545`). ExportFile now returns to a rendered
  start menu through the dispatcher. The browser chargen shortcut uses
  the same New Game script with its preloaded template. Start options
  and the pregame saved-game handoff still need wiring.
- The stock classic and EE tests cover campaign choice and script
  order, menu Back, quit cancellation, and the New Game button down to
  actor creation. The export test drives the return through `START:0`.

## BG2 pregame saved-game entry (2026-11-27)

- The BG2 browser entry starts at `Start` with a fresh engine. The
  `chargen=0` argument retains the provisional-party diagnostic path.
  `Start2.py:115–138` schedules `GUILOAD` for Load Game and expansion
  Import Game. `GUILOAD.py:31–34,107–151` uses Escape to cancel and checks
  `GC` before opening the in-game abandon confirmation.
- Pregame entry waits for the asynchronous filesystem adapter to
  restore the save before queuing EnterGame. Upstream consumes LoadGame
  synchronously before EnterGame in the same flag pass
  (`Interface.cpp:845–884`). A failed load keeps the list open for a
  retry. The in-game browser reload handoff retains the selected ToB WMP.
- Slot discovery and loading use the currently selected world-map name
  (`SaveGameIterator.cpp:234–259`, `Interface.cpp:2547–2570`), including
  `WORLDM25` inside EE SAVs. The restored party enters through the saved
  area path and retains saved selection and zoom. Headless tests use
  the stock menus to load classic and EE saves generated by the writer.
  `LoadScreen.StartLoadScreen` and pregame Options remain pending.
- Follow-up: the pre-game key handler skipped every key while a host toolbar
  button had focus. Only real host text fields (input, textarea, select,
  contenteditable) keep their keys now. The live run reached
  `Name: …`, Accept, `CharGenEnd` and `QF_ENTERGAME` into AR0602.

## One home for Explore and FogPoint; GameData verification (2026-11-27, r1257)

- `Explore` (`GameData.h:101–121`) and `FogPoint` (`FogRenderer.h:44–60`) each
  had two implementations. `core/Explore.js` held a ray-major copy of
  `Explore::Init/AddLOS` and a second `FogPoint`. `Map.ExploreMapChunk` read that
  copy instead of `gamedata->Visibility.Get()` (`Map.cpp:3036`). Now:
  - `GameData.js` ports `Init/AddLOS` verbatim with distance-major
    `VisibilityMasks[i][slot]`, lazy `Get()` and `MAX_VISIBILITY` 30.
  - `Map.exploreMapChunk` follows `Map.cpp:3032–3084` line for line. It reads
    `services.gameData.Visibility.get()`, which boot provides through the ARE
    importer, and logs an error when no GameData is available.
  - `FogPoint` is defined once in `FogRenderer.js` with both C++ constructors:
    `(x, y)`, and a Point or SearchmapPoint through its navmap origin. It uses
    C++ integer division, truncating toward zero. The old `Math.floor`
    disagreed for negative coordinates.
  - `core/Explore.js` is deleted.
- `GameData` markers checked against upstream and pinned:
  - `GetBAMSprite` now applies the `(unsigned short)` frame and
    `(unsigned char)` cycle casts.
  - `GetAnySprite` falls back to an image only for frame 0.
  - `GetMonkBonus` caches the column count like upstream's function-level
    `static` (`:853`) and has tests for the APR divisor and level cap.
  - `GetScriptedAnimation` prefers the VVC and otherwise uses the BAM; a
    doublehint selects part 2.
- The `interface-getstring-layer` queue item was stale, since
  `Interface::GetString` was already ported, wired and tested. It is removed.

## Game verification: start positions, party, NPC replacement (2026-11-27, r1258)

- `InitActorPos` (`Game.cpp:393–431`) reads `PlayMode` as an unsigned
  `ieDword`. A `-1` left by pregeneration therefore falls back to NORMAL; the
  port previously indexed `mode[-1]`. Missing `start`/`startpos` tables are
  a fatal `error()` upstream; the port now logs them instead of returning
  silently.
- `CheckForReplacementActor` (`:906–951`) calls `GameData::LoadCreature(newcre,
0, false, act->creVersion)` and `GetNPC(pos)` as upstream does. The port had
  carried its own inline copy of LoadCreature, which dropped the original's CRE
  version and also skipped the upstream error reports.
- `ConsolidateParty`, `InitActorPos`, `CheckForReplacementActor` and
  `PartyMemberDied` are verified against upstream and covered by new tests.
- Bug fix: `Game::RandomEncounter(ResRef& BaseArea)` (`Game.cpp:2442–2453`)
  rewrites its argument to the `XXXX10` bounty area before checking that the
  area exists, and `GetDestinationArea` travels there
  (`GUIScript.cpp:2899–2905`). The port returned only a boolean, so a bounty
  ambush targeted the link's base area. The JS port now passes a `{ value }`
  holder for the reference parameter, and the WorldMapControl uses the
  rewritten area. The guima test had pinned the buggy behaviour with a stub
  that never rewrote the area. `ChangeSong` was also verified: it starts one
  battle song per battle and lets the area choose day or night in peace.
- Rest dreams now have one implementation. `playRestDream` previously carried
  inline copies of `PlayerDream`/`TextDream` beside the separate
  `playerDream()`/`textDream()` methods, and it also accepted a
  `services.playRestDream` stand-in that existed only for tests. Following
  `Game.cpp:1969–1988`, it now calls `PlayerDream` and `TextDream`. The
  stand-in is gone, and the tests override the method instead.
  `TextDream` always sets the `TextScreen` member, keeps the
  `Exists(drmtxtN, 2DA)` gate, and uses `IE_2DA_CLASS_ID` (0x3f4). The old
  method used 0x402. `PlayerDream` releases its script holder and logs when no
  runtime is present.

## Inventory equip and drop laws (2026-11-27, r1259)

- `WhyCantEquip` (`Inventory.cpp:2017–2062`) was checked against upstream and
  covered by synthetic tests for the hand-slot gate, the magic-weapon lock,
  the shield-slot law, and the two-handed offhand rules for BG2 `SLOT_LEFT` and
  IWD2 paired weapon sets.
- `DropItemAtLocation` (`:794–891`) was checked for both overloads. The upstream
  mask `((flags ^ UNDROPPABLE) & Flags) != flags` rejects every item when the
  caller passes `UNDROPPABLE`; the port and its tests keep that literal law.
  The gold drop used a hard-coded BG2 `MISC07` fallback and now uses
  `GameData.GoldResRef` (`core->GoldResRef`, `Interface.cpp:3201`, rule 15). A
  missing GoldResRef is logged, and gold is still zeroed as upstream does.

## match_ids: one implementation, direct target calls (2026-11-27, r1260)

- Bug: `matchIds` took the EA matcher and the class and class-mask readers
  from an optional `ctx`. Projectile IDS targeting (`Projectile.js:518–526`),
  `EffectQueue` (`:575`) and `Actor` (`:850`) called it without one. As a
  result, EA filters such as "enemies only" never matched, and class and
  class-mask filters compared against 0.
- Upstream (`EffectQueue.cpp:180–240`) calls `GameScript::ID_Allegiance`,
  `GetActiveClass()` and `GetClassMask()` directly. The port now does the same
  through `StatTriggerLinks.idAllegiance` and the target's own methods. The
  duplicate `match_ids` method body is replaced by a delegate, and tests that
  pinned the seam-injection shape now use the actor's stats and methods.

## Weapon hit effects reach the projectile; bonus memorizations (2026-11-27, r1261)

- Bug: `Actor.useItem` calls `EffectQueue.addWeaponEffects`
  (`Actor.cpp:9903–9907`), but the effect-queue services had no `getEffect`.
  The optional call therefore added nothing, so `SetMeleeEffect` and
  `SetRangedEffect` (opcodes 248 and 249) never applied their EFF on hit.
  Boot now wires `core->GetEffect` (`Interface.cpp:3721–3736`) into the effect
  services. `AddWeaponEffects` logs an error if the seam is missing instead of
  skipping silently.
- `RemoveMemo` and `RemoveBonusMemorizations` (`EffectQueue.cpp:1331–1392`) are
  verified and pinned. The `0x200` branch lets `level == GetSpellLevelCount`
  through, which reads past the end upstream; the port logs that case instead of
  throwing.

## Dev tool: random hero; area switcher always enabled (2026-11-27)

- `?hero=random` and the toolbar **Random hero** button skip the creation
  windows (`apps/game/random-hero.js`, a host dev tool with no GemRB
  counterpart). They run the same ported laws the windows call: Start2.NewSingle
  variables, `CreatePlayer("charbase")`, the clsrcreq class filter with GUICG2
  `SetClass`, GUICG22 kit and school tables, GUICG3 `ALIGNMNT`, the GUICG4 roll
  law, CharGen6, and a GUICG15 racial enemy. Portrait and name tokens are
  set, and the real `CharGenEnd` → `EnterGame` path finishes the character.
  Wizard spell, thief skill and proficiency picks remain at their reset values.
  The chosen values are logged as `RandomHero`.
- Observed upstream quirk: EE's `clsrcreq` names the half-orc column `HALFORC`
  while `racetext` names the row `HALF_ORC`. GUICG2 therefore offers no class to
  a half-orc, in GemRB and in this port alike (`PaperDoll.py:51` special-cases
  the same mismatch). The random tool draws only races with an allowed class.
- Dev mode: the Area switcher is filled and enabled as soon as the engine boots,
  including on the campaign menu and during character creation.

## Interface.cpp verification batch; text-caret law split; cache blob write repaired (2026-11-27, r1262)

- All 20 unchecked markers in `core/Interface.js` were reviewed against the oracle
  and pinned headlessly; that file now reads **0 unchecked / 30 verified** in the
  report's verification table (repo-wide unchecked 164 → 144). Pins live in
  `test/interface-small-laws.test.js` (LoadInitialValues' 44-byte PST `var.var`
  records, SaveConfig's `gem-` prefix + SavePath retry + defaults dump, LoadProgress
  order with `MOUSE_NONE` and the 100 disable, DisableGameControl's OR/NAND and
  cutscene refusal, ApplyTooltipDelay's BG2 ×25 / PST ×21 ladders with the two
  "never" values, SetNextScript's atomic `QF_CHANGESCRIPT`, GetMaximumAbility from
  `[resources] MaximumAbility` default 25, StupidityDetector's five cases,
  `GetControl<T>` alias casts) plus `test/interface-music-sound.test.js`
  (music/sndchann tables, mouse-scroll speed, `IsConsoleWindowOpen`).
- **Two different upstream things had been merged into one.** `core->Cursors[index]`
  (`Interface.h:374`, filled by `LoadSprites` `Interface.cpp:1192–1224`) is the cursor
  table; `Interface::GetCursorSprite()` (`:3611–3614`) is the text caret — frame 0,
  palette 0 of the `TextCursorBAM` resref (`:1516`) read only by
  `TextContainer::DrawSelf/DrawContents` (`TextContainer.cpp:714,755`). The port now
  has `cursorAt(index)` for the table and an argument-less `getCursorSprite()` for the
  caret; the service key was renamed at every consumer (GameControl, MapControl,
  WorldMapControl, `Control::DragCursor` `Control.cpp:263–268`, GUI script facades).
- Stand-in deleted (rule 13): the CHU `SetCursor` sprite had been fed to `TextEdit` as
  the caret. Upstream `SetCursor` is `View::SetCursor`, the per-view hover cursor
  (`View.cpp:57–60`, `CHUImporter.cpp:243–253`), so `CHUImporter` now hands the sprite
  to the view and calls `GetFrame(carotCycle, carotFrame)` (the arguments had been
  swapped: `AnimationFactory::GetFrame(index_t index, index_t cycle = 0)`); the caret
  comes only from the `TextCursorBAM` seam. `TextEdit`'s `setCursor` override is gone.
  Deviation: upstream derefs the caret holder unconditionally; the port logs an ERROR
  naming `TextCursorBAM` when the sprite is unarmed (rule 12).
- **Dead path found while pinning saves:** `SaveGameAREExtractor::createCacheBlob()`
  (`SaveGameAREExtractor.cpp:74–91`) had no cache stream — `services.createCacheStream`
  was never injected anywhere, so saving over the slot you are currently running in
  failed with a silent `GEM_ERROR` and `ares.blb` never reached the cache. Upstream
  writes `PathJoin(config.CachePath, "ares.blb")` through a stack `FileStream` and logs
  `Cannot write to cache:` on failure. The extractor now owns that write via
  `FileCache.createCacheStream` (CachePath is this in-memory directory here),
  `CacheFileStream` extends `DataStream` so `WriteDword/WriteString` exist, the stream
  closes at scope end, and the refusal logs upstream's ERROR text. Pinned in
  `test/save-pipeline.test.js`: the blob lands in `CachePath`, is copied raw (never
  re-deflated), and `updateSaveGame` rebases the registry onto the rewritten archive.
- `StupidityDetector` (`Interface.cpp:3084–3114`) had two bugs: the injected
  `protectedExtension` guard was ignored (the module-level export was called instead),
  and an existing-but-empty directory was reported as unopenable. Upstream
  `DirectoryIterator::operator bool` is `Entry != nullptr` (`VFS.h:179`), false both for
  a failed `opendir` and past the last entry; POSIX readdir yields `.` and `..`, so an
  empty cache is a valid cache. The port now decides openability with `dirExists`,
  skips `.`/`..` before the directory test, and honours the guard.
- Recorded deviations: `ControlType` tag instead of `instanceof Label/TextArea` in the
  `GetControl<T>` casts (`GUIScriptInterface.h:134–144` use `dynamic_cast`; the class
  import would re-create the Interface ↔ GUI evaluation cycle), `dirExists` as the
  `opendir`-failure proxy, ERROR log instead of the null caret-holder deref.

### r1262 addendum — FileStream cache writes and caret service seam (2026-11-27)

- `CacheFileStream` was still an append-only chunk list. That diverged from
  `FileStream::Write` (`FileStream.cpp:130–146`) and `FileStream::Seek`
  (`:154–181`): a backward seek followed by a write appended instead of overwriting,
  an unknown seek origin was treated as current-position, seeks past EOF grew the
  file, and `close()` truncated to `Pos` instead of `size`. It now keeps contiguous
  bytes, overwrites at `Pos`, accepts only the three upstream origins, rejects
  out-of-range seeks with the upstream ERROR log, returns 0 on success, and commits
  `data.slice(0, size)`. `test/area-swapout.test.js` pins overwrite, close length,
  past-EOF refusal and unknown-origin refusal.
- `TextContainer` no longer imports `Interface.js` for the caret. That static edge
  recreated the Interface ↔ GUI evaluation cycle the hub avoids; the canonical
  argument-less `Interface::GetCursorSprite()` is now supplied through
  `WindowManager.services.getCursorSprite`, alongside the existing `core->` DI
  seams. `boot.js` registers it, and `test/gui-textedit.test.js` pins focused,
  unfocused, missing-art and supplied-art drawing through that service.

## BG2-live verification: multiclass CLAB dispatch and trigger residue (2026-11-27, r1263)

- `Actor::ApplyClab2MC` (`Actor.cpp:734–760`) was reviewed and pinned in
  `test/actor-verify.test.js`: the class-mask walk starts at class 1, skips absent
  bits, uses each class's own level, routes the active kit class through the
  supplied CLAB, and routes inactive-kit/other classes through `class2kits[i].clab`.
  Dual-class reactivation forces `ApplyClab(clab, max, 2, 0)` so old kit effects are
  not stripped twice; the test pins all three call tuples plus mask skipping.
- Three stale `StatTriggerLinks.js` unchecked markers were corrected to verified:
  the EE `WeaponEffectiveVs`/`WeaponCanDamage` TODO stubs (`Triggers.cpp:4740–4763`),
  the process-cached `INI` Lua probe (`:4765–4778`), and `GetPolygon2DA`
  (`GSUtils.cpp:2157–2188`) already had line-by-line pins in
  `test/stat-trigger-links-verify.test.js`. Their upstream behavior is deliberately
  failure/stub behavior, not missing implementation work.

## GetSpellDistance cache release and GSUtils verification (2026-11-27, r1264)

- `GetSpellDistance` (`GSUtils.cpp:2019–2046`) acquires its spell through
  `GameData::GetSpell` and must release it with
  `FreeSpell(spl, spellRes, false)` before either the special-distance or target
  return (:2029). The port omitted that release, so repeated range checks grew
  the spell cache reference count. `Spell.js` now makes the release on every
  successful acquisition, including zero-target and special-value returns.
- `RCCache` (`Cache.h:20–97`) starts a newly inserted value at reference count 1,
  increments on `GetResource` hits, and `DecRef(name, false)` decrements without
  evicting at zero. Accordingly, a first load followed by release leaves 0, and a
  cached value likewise goes 0 → 1 → 0. This is upstream lifetime behavior, not a
  cache leak; the real-`GameData` regression in `batch82-cast-end.test.js` pins
  repeated balanced lookups, both return branches, and missing spells.
- The GSUtils wrapper keeps the upstream `target = Point()` and
  `gameData = sender.services.gameData` defaults. Its unchecked marker and the
  `MIC`/`MNT` vocabulary markers are corrected to verified, with the enum values
  pinned (`GSUtils.h:54–67`).

## GameData resource-access verification (2026-11-27, r1265)

- `GetCreature` (`GameData.cpp:49–58`) was checked against its resource-stream →
  `ActorMgr` → `GetActor(PartySlot)` path. The injected `loadCreature` service is
  the importer seam and preserves the party slot; `gamedata.test.js` pins empty,
  successful, and missing-resource results plus the default slot 0.
- `GetFactoryResource` (`GameData.cpp:310–349`) matches the oracle's empty-name
  refusal, case-insensitive `(resRef, type)` cache hit, BAM/BMP load-and-cache
  branches, and unsupported-type message. `GetFactoryResourceAs` and
  `AddFactoryResource` (`GameData.h:168–182`) are the typed delegate and
  construct-then-register templates; the tests pin cache reuse, constructor
  argument forwarding, missing resources, malformed BAM refusal, and the
  rule-12 byte-stream guard. `bam.test.js` already pins the real BAM factory,
  FPS, and shared-cache path.
- All four stale GameData markers are corrected to verified. No runtime parity
  defect was found in this slice.

## DataStream write/endian verification (2026-11-27, r1266)

- `WriteFilling` (`DataStream.cpp:62–74`) matches the oracle's fixed 256-byte
  zero-buffer loop, including the unconditional final `Write` when the remaining
  length is zero and the sum of transport return values. `streams.test.js` pins
  0, 255, 256, 257, and 513 bytes, exact write-call lengths, zero-filled output,
  position advancement, and partial return-value summation.
- `NeedEndianSwap` (`DataStream.cpp:13–16`) remains the direct host/data byte-order
  comparison; the test derives both declared-order expectations from the ported
  `isBigEndian` probe instead of assuming a little-endian host.
- Both stale DataStream markers are corrected to verified. No runtime parity
  defect was found in this slice.

## VFS constants and host-path verification (2026-11-27, r1267)

- The non-Windows `PathDelimiterW` is `/` (`VFS.h:48–55`) and `BundleDirectory`
  retains the upstream ordinal values `BUNDLE=0`, `RESOURCES=1`, `PLUGINS=2`
  (`VFS.h:38–45`). `BinaryPath` is the direct `AbsoluteGemRBPath` configuration
  read (`VFS.cpp:590–593`).
- `HomePath` (`VFS.cpp:498–521`) owns `HOME`/Windows environment fallback;
  `UserProfilePath` (`:523–560`) owns Documents/XDG/App Store selection;
  `GemDataPath` (`:562–588`) owns environment/build/bundle/home fallback; and
  `BundlePath` (`:133–165`) owns Apple `CFBundle` lookup. These are genuinely
  host-owned environment and platform paths, so the engine keeps the thin
  `GameFilesystem` provider seam, preserves the provider receiver and arguments,
  and logs/returns the upstream empty-string fallback when the seam is absent or
  throws. `batch49-vfs.test.js` pins those contracts and the default bundle
  directory.
- Seven stale VFS markers are corrected to verified. `ResolveCase` and the native
  `readonly_mmap`/`munmap` pair remain explicitly unchecked; this slice does not
  claim those platform-sensitive paths are complete.

## TlkOverride lifecycle verification (2026-11-27, r1268)

- `Init` closes the previous TOH/TOT resources before opening the new pair
  (`TlkOverride.cpp:19–48`), and `CloseResources` releases both (`:50–54`). The
  snapshot implementation now performs the same reset before parsing, so a
  malformed reinitialization cannot leave a previously valid table readable.
- `GetLength` returns zero on a closed resource or seek failure (`:57–81`), and
  `GetString` returns `nullptr` when the resource is closed or the measured length
  is zero (`:84–109`). The port now preserves that distinction: direct empty reads
  return `null`, while `ResolveAuxString` still returns the upstream empty string
  with length zero for missing, empty, or damaged entries (`:269–284`).
- `LocateString` returns the first matching TOH row (`:251–266`).
  `GetNextStrRef` starts above the largest existing reference and never below
  `OVERRIDE_START` (`:205–225`); `GetNewStrRef` preserves biography references and
  allocates ordinary references (`:227–249`). The row/segment sizes remain 28 and
  512 bytes with a 20-byte TOH header (`TlkOverride.h:19–33`). Direct tests cover
  duplicate lookup, closed resources, empty reads, malformed reinitialization,
  biography preservation, and reference sequencing.
- The architectural deviation remains explicit: `ClaimFreeSegment`,
  `ReleaseSegment`, `GetAuxHdr`, and `GetAuxTlk` are compact-snapshot/boot seams,
  not mutable cache-file streams. `CloseResources` clears the in-memory entries;
  `GetNextStrRef` scans the live map with an `INVALID` guard instead of walking
  `AuxCount` backward; and `GetNewStrRef` creates compact entries whose real file
  offsets are assigned only during serialization. Malformed TOH/TOT input keeps
  the existing `BinaryFormatError` contract rather than upstream's `false`.
- All seven stale lifecycle/accessor markers are corrected to verified. The
  focused TlkOverride suite passes 11 tests with 3 real-data tests skipped in the
  default mode.

## Map actor setup and ground-pile verification (2026-11-27, r1269)

- `InitActors` walks the actor list back to front and skips library actors;
  `JumpActors` honours `IE_DONOTJUMP` via the `DNJ` bits (bird actors included);
  `SelectActors` selects quietly (`SELECT_QUIET`). Pinned in
  `map-actor-setup.test.js`.
- `ConsolidateContainers` (`Map.cpp:3141–3155`) and `MoveVisibleGroundPiles`
  (`:3195–3240`) now also drop a removed pile's object stencil. Upstream keeps
  stencils keyed by the container. Both match containers against
  `IE_CONTAINER_PILE`.
- `MergePiles` (`:3158–3193`) moves items with `Container::RemoveItem`/`AddItem`
  rather than editing the inventory directly. It tops up partial stacks through
  `Inventory::MergeItems` and compares against `ASI_SUCCESS`.
- The regroup pass re-adds duplicate items at the end. `AddContainer`
  (`:3262–3275`) matches upstream.
- Test note: a stack only merges when `IE_INV_ITEM_STACKED` is set. Real items get
  that flag from `SanitizeItem` (`Interface.cpp:3298–3356`), so synthetic
  fixtures must set it too.

## Map accessors and the Weather option seam (2026-11-27, r1270)

- `HasWeather` (`Map.cpp:3292–3298`) reads `core->GetDictionary().Get("Weather", true)`.
  The port asked its services for `getDictionary`, but the boot's map services
  only carry `getDictionaryValue` (the seam `Always Dither` already uses). As a
  result, the Weather setting in the options menu (GUIOPT) never turned weather
  off. The port now goes through `getDictionaryValue("Weather", 1)`. The old test
  pinned the unwired name and now uses the real seam.
- `AdjustPositionNavmap` (`:2673–2678`) now builds a real `SearchmapPoint`, which
  truncates like C++ division, and returns its `ToNavmapCenter`. It used to apply
  `Math.floor` with literal tile sizes, which differs for negative coordinates.
- Verified line-by-line and pinned in `map-accessors.test.js`:
  - `AddAnimation`, `AddSpawn`, `AddVVCell`, `GetAnimation`;
  - `FadeSparkle` (now uses the `P_FADE`/`P_EMPTY` constants), `FogTileUncovered`;
  - `GetNextPile` (uses `IE_CONTAINER_PILE`), `GetNextProjectile`,
    `GetNextScriptedAnimation`, `GetNextSpark`, `GetNextTrap`, `GetTrapCount`;
  - `GetReverbProperties`, `GetWeather`, `HasVVCCell`, `SpawnsAlive`, `Shout`.

## Dropped BitOp wiped actor internal flags (2026-11-27, r1271)

- `Map::HandleAutopauseForVisible` (`Map.cpp:1704–1716`) and the PST world-map
  branch of `GameControl` (`GameControl.cpp:2445`) call
  `SetInternalFlag(flag, BitOp::OR)`. The port dropped the mode argument, and the
  JS `setBits` returns `null` for an unknown mode. So the first enemy that became
  visible had its whole `InternalFlags` word replaced with `null`, losing
  `IF_ACTIVE`, `IF_VISIBLE` and the rest. Both calls now pass `BitOp.OR`.
- Upstream `SetBits` (`globals.h:228–250`) leaves the flag untouched and returns
  `false` on an unknown mode. `Scriptable.setInternalFlag` now does the same and
  logs the refusal (rule 12). This is the "dropped seam arguments" lesson class.
- `PurgeArea` (`Map.cpp:2025–2082`) now also erases each visited container's
  object stencil and uses the `IE_CONTAINER_PILE` and `IE_INV_ITEM_CRITICAL`
  constants.
- `ResolveTerrainSound` (`:648–676`) keys its groups case-insensitively, the way
  `ResRefMap` does. It queries the material at a real `SearchmapPoint`, and it
  logs a missing terrain.2da, where upstream asserts.
- `SetTrackString` was verified. All of the above are pinned in
  `map-accessors.test.js`.

## Map seams the boot never built (2026-11-27, r1272)

An audit of the optional `this.services.X?.()` calls in `Map.js` against the
boot's `mapServices` literal found these hooks that nothing supplies:

- `services.log`: "Invalid map", "Invalid entrance", the missing-entrance
  direction warning and "RemoveActor: actor not found?" were silent (rule 12).
  They now go through `Log` with upstream's texts (`Map.cpp:281,287,313–316,2602`).
- `gatherPartyFeedback`: now `displaymsg.DisplayMsgCentered(WholeParty, FT_ANY,
WHITE)` (`:364`). `UseExit` also logs an unknown EveryOne value (`:380`).
- `dialogNoAreaMove`: now `DisplayConstantString(DialogNoAreaMove, WHITE, actor)`
  (`:623–625`).
- `playEnterSound`: now the existing `playSound(EnterWav, TrapLaunch)` seam, which
  Door uses too (`:637–640`).
- `createParticles`: no sparkle ever spawned. `Sparkle` (`:3330–3380`) now
  constructs `Particles` itself and takes the `SPARKLE_*` constants from
  `Map.h:115–118`.
  - `Particles::SetBitmap` (`Particles.cpp:77–80`) now builds
    `CharAnimations(FragAnimID, 0)` through the boot's CharAnimations factory. It
    used to accept a ready-made object, so a fragment ID would have crashed the
    draw pass.
  - The `fx_sparkle` seam passed `Parameter3` as `Zpos`. Upstream passes it as
    `FragAnimID` and leaves `Zpos` at its default (`FXOpcodes.cpp:2286`).
- `getItemByDialog`: ported (`:2132–2171`), the PST dmhead/mertwyn surrogate
  talker.

The fallback-style seams (`adjustPosition`, `doStep`, `walkToFromNewPath`,
`isExplored`/`isVisible` and the like) only run when the map lacks its own
tile props or bitmaps, so they stay as they are. Still open and not wired:
`createMapReverb`, `getImageMgr` (SetBackground), `updateFog`, `getDebugFlags`
and `loadIniSpawn` (PST).

- Four existing tests pinned the unwired hooks: `area-transfer`
  `services.log`, `info-point` `playEnterSound`/`gatherPartyFeedback`, and
  `map-update` `playEnterSound`/`dialogNoAreaMove`. They now assert the real
  `Log`, `playSound` and `displaymsg` paths (lesson 21). The enter sound plays
  unconditionally, as upstream's `Play` does; an empty resref is a no-op.

## Game's core-> seams, audited against the boot (2026-11-27, r1273)

I applied the r1272 seam audit to `Game.js`. These are the optional
`this.services.X?.()` calls that the boot never supplied, and what replaces each.

- **Music.** `UpdateScripts` (`Game.cpp:1627–1629`) and `AdvanceTime` (`:1452–1454`)
  called `services.changeSong` instead of the ported `Game::ChangeSong`, so
  combat and day/night music never switched. Both now call `this.changeSong`.
  `ShouldChangeSong` reads `core->GetMusicMgr()->IsPlaying()` (`:1581`) through a
  boot `getMusicMgr` seam.
  - The real law includes the function-static `BattleSong` counter
    (`:2254–2273`): a second battle-song request during the same combat is
    swallowed. The old hook test had pinned a second call; it now pins the
    suppression.
- **GUI functions.** The death window (`RunFunction("GUIWORLD", "DeathWindow")`,
  `:1661`), party reform (`"PartyReform", "OpenReformPartyWindow"`, `:1668`) and
  the clock (`"Clock", "UpdateClock"`, `:1444`) go through
  `core->GetGUIScriptEngine()->RunFunction`. The boot now sets
  `game.services.guiScriptEngine`, so `LoadMap`'s load-screen calls run too.
  `GUIWORLD.DeathWindow` is not ported yet; `RunFunction` logs that refusal.
- **Views, movies, progress.** `toggleViewsEnabled`, `playMovie` and
  `loadProgress` (`:862–901`) are now on the game services. Movies stay a logged
  no-op per the boot plan.
- **INISpawn and comment timers.** `DelMap` calls `map->INISpawn->ExitSpawn()`
  (`:761–763`) and `EveryoneDead` calls `INISpawn->RespawnNameless()`
  (`:1553–1555`), both on the map's own `INISpawn`. `AdvanceTime` and
  `ResetPartyCommentTimes` (`:1462,2456`) call `Actor::ResetCommentTime` directly;
  banter timers never reset before.
- **Removed home-grown hooks (rule 13):** `canFreeMap`, `purgeArea`,
  `unselectAreaActors`, `positionFamiliar`. Upstream has only `Map::CanFree`,
  `Map::PurgeArea`, the selection loop and `SetPosition(PCs[0]->Pos, true)`.
- **Rest interrupts.** `Map::CheckRestInterruptsAndPassTime` (`Map.cpp:2971,2996`)
  announced the encounter through an unbuilt `displayRestEncounter` hook. It now
  calls `displaymsg.DisplayString(strref, GOLD, STRING_FLAGS::SOUND)`.
- **Still open.** `StartRainOrSnow` (`:2311–2358`) hands its particle and audio
  setup to an unbuilt `startWeather` hook, so weather particles never start. The
  next step is to port `Game::weather` as a real `Particles`.

## The area load screen (2026-11-27, r1274)

- Once r1273 wired `game.services.guiScriptEngine`, `Game::LoadMap`
  (`Game.cpp:869–872`) began running `LoadScreen.StartLoadScreen` and
  `SetLoadScreen` on every new area, and both refused as unported. I ported
  `bg2/LoadScreen.py` (`:25–87`) to `GUIScripts/LoadScreen.js` and registered it
  in `GUI_SCRIPT_MODULES`.
- `StartLoadScreen` loads window 0 of `guils` and aliases it as `LOADWIN`. Its
  bar is aliased `LOAD_PROG` (the alias `Interface::LoadProgress` fills) and
  bound to the `Progress` variable. The hint is `Roll(1, rows-1, 0)` of
  `loadh25` (ToB) or `loadhint`.
  - BGEE returns early with its simple screen.
  - Classic BG2 sets the `STR_LOADMOS` picture or `GTRSK00` + `Roll(1,5,1)`.
  - The BG2 demo shows `COADCNTR` frame 0 or 1 depending on progress.
- `EndLoadScreen` runs on the bar's `EndReached`. It appends the gold hint to
  `MsgSys`, sets an `OnClose` that calls `GamePause(0, 0)`, and closes the
  window after `SetTimer(500, 0)`.
- `Button_SetPicture` takes a resref; the port resolves the sprite through the
  same `svc.getPicture` seam CharGen uses (`GUIScript.cpp:3371–3401`).
- In a headless boot there is no window manager or video, so each load logs
  the `LoadWindow` and `LoadProgress` refusals (rule 12). The EE diagnostics
  test now pins exactly those two lines per area. In the browser, the in-game
  manager's `loadWindow` draws the screen. The first boot-time area load comes
  before that manager exists and logs the refusal.

## Weather particles and the death window (2026-11-27, r1275)

- **Weather was never drawn.** `Map::DrawMap` calls `Game::DrawWeather`
  (`Map.cpp:1153`), but the port never created `Game::weather`, so the call
  always returned early.
  - `Game` now builds `Particles(200)` with its region set to the configured
    screen size (`Game.cpp:72–73`).
  - `StartRainOrSnow` (`:2311–2358`) is fully ported, replacing an unbuilt
    `startWeather` hook:
    - lightning plays `DS_LIGHTNING3` (far), or `DS_LIGHTNING1`/`2` on
      odd/even `GameTime` once storming;
    - snow is white `SP_PATH_FLIT` points;
    - rain is `SP_TYPE_LINE`/`SP_PATH_RAIN` in grey that depends on the hour:
      110 by day, 90/90/100 at hours 6 and 21, 70/70/90 at night;
    - anything else fades.
  - Sounds go through `core->GetAudioPlayback().PlayDefaultSound(…, MainAmbient)`.
    With no playback attached, this logs at DEBUG (sounds are skipped per the
    boot plan).
  - `DrawWeather` (`:2278–2308`) is now verified.
- **Death window.** `GUIWORLD.DeathWindow`, `DeathWindowEnd`, `LoadPress` and
  `QuitPress` (`GUIWORLD.py:107–152`) are ported, which closes the r1273 refusal.
  To support them, `guiScriptSvc` gains engine-side bindings:
  - `GemRB.EndCutSceneMode` (`GUIScript.cpp:494–498`);
  - `QuitGame`, which assigns `QF_QUITGAME` (`:377–381`);
  - `GamePause`: toggle, or set, then report `DF_FREEZE_SCRIPTS` (`:10138–10160`);
  - `game`, which `SetGameGUIHidden` needs. `CharGenEnd`'s hide also relied on
    this and had been logging "no game".

  The host's own `gamePause` in `apps/game/gui-window.js` is now shadowed by the
  engine binding. It should be deleted once the in-game HUD stops calling it
  directly (rule 13's order).

- `Particles` reads `sprklclr` once at construction (`Particles.cpp:64`). One
  test's catch-all table stub lacked `getRowCount`, and its stub now covers it.

## Actor seams, audited against the boot (2026-11-27, r1276)

- **Feedback types were wrong.** `actorServices` carried `ftCombat: 2`,
  `ftToHit: 4` and `ftStates: 8`. But `FT_TOHIT` is 1 and 4 is `FT_ACTIONS`
  (`Interface.h:243–252`), and `ftMisc`/`ftCasting` were never set. So
  `hasFeedback(undefined)` was always false, and the modal enter/leave/fail and
  casting messages never showed. `Actor.js` now uses the canonical `FT` constants
  (DisplayMessage.js) and the boot no longer carries them.
- **AoE modal spells never applied.** `ApplyModal` called an unbuilt
  `applySpellPoint` hook. It now calls `core->ApplySpellPoint` (`Actor.cpp:8066`)
  through the Interface spell-core store. This covers bard song and other
  `aoe_spell = 1` modals.
- **PersonalizePSTString** (`:6543–6555`) was ported in place of an unbuilt hook.
  It applies the per-member strref offset for PST stealth strings.
- **Fatigue luck** (`:3209`) now goes through the ported
  `GameData.resolveStatBonus(this, "luck")`.
- **DialogInterrupt** (`:4109`) checks
  `GetVerbalConstant(Verbal::Dialog) != INVALID` (-1 in the port, as
  CREImporter maps it) instead of an unbuilt `hasDialogVerbal`.
- **Gore and ChunkActor.** `Die` reads Gore from `core->GetDictionary()`
  (`:5664`). With Gore on and chunking damage, it used to call an unbuilt
  `chunkActor` hook and skip `SetStance(IE_ANI_DIE)` entirely.
  - `ChunkActor` (`:4240–4280`) is now ported: animation 0x220, stunned, seven
    body-part copies (0x200…0x240) scattered by `OrientedOffset`. Each copy is
    script-less, marked `IF_REALLYDIED` and given a delayed `RemoveCreature`.
  - This corrects the r863 "dead" note: the gore path is live whenever the
    option is set.
- **Host gamePause retired.** The host's `gamePause` re-implementation
  (`apps/game/gui-window.js`) now forwards to the engine `GemRB.GamePause`
  binding (rule 13).
- Still unwired and left for later: `getListenerPosition`/`withinAudibleRange`
  for existence comments, `applyFeats`' GUI engine (IWD2), `setLevelBAB`,
  `getIWD2BoonBonus` (IWD2), and the PST `listSoundFolder`/`stringFromTLK`.
- With the real `FT_TOHIT` (1), to-hit roll text now follows the GUIOPT "To-Hit
  Rolls" option. The unhardcoded default `Effect Text Level` is 126, which has
  that bit off, the same as upstream. The classic-BG2 combat end-to-end test had
  only passed because of the wrong `ftToHit: 4`. It now turns the option on
  explicitly (`GUIOPT.py:360`).

## Repo-wide unwired-seam audit and the GUI script engine store (2026-11-27, r1277)

- A probe (`grb-tmp/seam-audit.mjs`, throwaway) lists every
  `services.X?.()` call in `core/` and `plugins/` that no provider in the
  engine or host defines. This round took it from 22 to 13 unwired seams.
- **`core->GetGUIScriptEngine()` store.** The canonical store
  (`Interface.js` `setGuiScriptEngine`) was never filled. The boot now sets it
  next to `game.services.guiScriptEngine`. It is used by:
  - GameControl's controller Y/X toggles (`GameControl.cpp:2495–2497`);
  - the PST float menu (`:2176`);
  - `Actor::ApplyFeats` (`Actor.cpp:6213–6223`).

  All three were unbuilt hooks before. A missing engine is logged.

- **GameControl:**
  - `TooltipText` falls back to `View::TooltipText` (`:1193–1203`) and appends
    the enemy injured string for the HP band, Uninjured/Injured1–4 (`:1229–1250`).
  - `IsDisabledCursor` is plain `View::IsDisabledCursor`.
  - `MoveViewportTo` takes `mwinh` from the `MsgSys` text area's window
    (`:1733–1737`).
  - Arrow keys in dialog scroll that text area by one line height (`:728–733`).
- **Sounds:**
  - The found-secret / trap-detected sound is
    `PlayDefaultSound(DS_FOUNDSECRET, SFXChannel::Hits)`
    (`Door.cpp:289`, `Highlightable.cpp:265`). It is a DEBUG-logged no-op
    without playback.
  - `InfoPoint::SetEnter` checks `gamedata->Exists(resref, IE_WAV_CLASS_ID)`
    (`InfoPoint.cpp:47–52`). Before, `EnterWav` was never set, so the PST enter
    sound could not play even once sound is wired.
- **Left unwired:**
  - IWD2/PST only: `setLevelBAB`, `getIWD2BoonBonus`, `listSoundFolder`,
    `getResDataINI`;
  - `createMapReverb`, the tooltip sounds;
  - `InterfaceConfig` `readFile`/`loadDefaultCFG`;
  - fallback-only seams: `walkToFromNewPath`, `createActor`;
  - movie and video driver seams.

## Actor EffectRefs, fatigue icon and the fog avatar gate (2026-11-27, r1278)

The seam probe gained a property-read mode (`services.X` that nothing defines).
It found 85 unread data seams, most of them `Actor.js` constants that rode on
the services object. Fixed this round:

- **Effect refs.** Nine static `EffectRef`s (`Actor.cpp:219–250, 6580, 7696–7697`)
  were read from services that were never set:
  - `CantUseItem`, `CantUseItemType`, `Usability:ItemUsability`;
  - `DamageReduction`, `MissileDamageReduction`;
  - `ToHitModifier`, `DamageBonusModifier`;
  - `ModalStateCheck`, `Icon:Display`.

  `OpcodeRegistry.resolveEffect(undefined)` returns -2, so every check silently
  missed. That covered item-use restrictions (`Actor::Disabled`, `:10245–10262`),
  physical damage reduction, the Crippling Strike malus, the modal movement check
  and the fatigue-icon test. They are now module constants with the upstream
  names, resolved lazily like the C++ statics.

- **Fatigue icon.** `UpdateFatigue` (`:3209–3226`) called
  `disablePortraitIcon(services.piFatigue)`, i.e. `undefined`, so the fatigue
  icon could never be cleared after resting. It now uses `PI.FATIGUE`.
- **Mirror image and blur boxes.** `UpdateDrawingRegion` (`:8628–8650`) read
  `services.mirrorImageLocation` and `services.orientdX`/`orientdY`, which gave
  `NaN` boxes. It now uses the module `MirrorImageLocation`/`OrientdX`/`OrientdY`
  tables (`:8355–8357`). The blur offset truncates as C++ integer division does.
- **Fog avatar gate.** `Map::UpdateFog` (`Map.cpp:3096–3104`) skips actors
  without animations and widens line of sight by `GetAnims()->GetCircleSize()`.
  This replaces a `getFogAvatarCircleSize` hook that was never built and an
  `actor.circleSize` fallback. Fog/spawn test actors now carry a real
  `CharAnimations` with a one-row avatar table.
- **Container outlines.** The empty-container outline reads
  `core->config.GUIEnhancements & 1` (`:744`) instead of an unbuilt hook.
- **Left as is:**
  - `honourCoverAnims` is the documented owner deviation (2026-11-18).
  - Kit ids keep their upstream-valued fallbacks.
  - The IWD2/HOW/PST-only constants (`damageInfoMap`, `itWand`/`itScroll`,
    `mdSuccess`/`mdFail`, `pefTouch`, `featStats`, …) and `Store.getSelectedPC`
    (PST store triggers) are still unwired.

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
  `DOOR_SLIDE`/ForceOpen early false. `specs/doors.md` dropped its stale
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
- Spec: [`specs/sdl-compat.md`](specs/sdl-compat.md). Tests: `sdl20-video.test.js` (11),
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
`docs/engine/specs/avatar-animation.md` still declared `ONE_FILE`,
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

**How it surfaced.** Reading `docs/engine/specs/projectiles.md` §7 ("Area extension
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
`PTF_TIMELESS`). `specs/projectiles.md` §7 now describes the ported behaviour with cites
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
`Roll(1, 16, -1)` facing fallbacks. `specs/area-spawns.md` gained a section documenting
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

**Spec fixups (rule 10).** `specs/effects.md` § ChangeWeather and § CastingGlow still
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
returns 0). Recorded in [`known-issues.md`](known-issues.md) so it is not re-dug.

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

Two stale things in `docs/engine/specs/movement-pathfinding.md` were corrected while there (rule 10):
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
engine files and promoted to `verified`. `docs/engine/specs/effects.md` gains an "Effect ownership"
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
`verified` entry for the importer (round 1506) and `specs/gamedata-tables.md` a section on the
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
4525/0/304, EE 4614/0/215, demo 4740/0/89. `specs/bcs-interpreter.md` § 24 records the five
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
`specs/bitmap-resources.md`.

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
Law recorded in `specs/gui-draw-chain.md`. Note for PST:EE later: the 36-byte form is exactly the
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
install). Laws recorded in `specs/bitmap-resources.md`.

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
cycles). Law recorded in `specs/bitmap-resources.md`.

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

Also fixed while here: `specs/effects.md` § 5 still mapped the subsystem onto the archived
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
  [`known-issues.md`](known-issues.md) so they are not re-dug: the `Invalid seek position: 14724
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
`grb-tmp/all-audit-findings.md` (gitignored); report: `docs/engine/audit-wave4-report.md`;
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

## 2026-11-30T20:05Z — r1624: wave-5 audit consolidation + G3 memo-mode completion

- Wave-5 reports consolidated to `docs/engine/audit-wave5-report.md` FIRST per new
  AGENTS.md rule 21 (always save the audit report as an md file before fixing).
- LUSpellSelection G3 completed: chargen memo mode (BG1, or IWD2 wizard book) now
  lists known spells (ShowKnownSpells law), toggles MemoBook storing HasSpell+1
  (MemorizePress, LUSpellSelection.py:386–420), and Done memorizes those picks via
  `memorizeSpell(known, true)` before learning (SpellsDonePress :253–258).
- `soundDurationMs` hoisted from bootEngine to module scope and exported so the
  truncating GetLengthMs law (SoundMgr.h:29–35) is pinned headlessly
  (`r1624-wave5-pins.test.js`, 7 pins: WorldMap D1/D2, Scriptable F1, GAM bestiary,
  ACM+WAV duration, LUSpellSelection memo).
- Gates: unit (1 GB, concurrency 1) 5284/0; EE/DATA (2 GB) green; check clean;
  build:web ok.

## 2026-11-30T20:40Z — r1625: wave-5 follow-ups (G2 action-bar rows, SL-1, A3, F2)

- ActionsWindow G2: UAW_WEAPONSETS row ported (SetupWeaponSets/SetOffHandButton/
  SelectWeaponSet/SelectWeaponSetAbility, ActionsWindow.py:300–362,1641–1669) with
  OffhandRightPressed opening it (:586–590); UAW_CONFIGUREBAR row ported
  (SetupButtonChoices + customizationBar :367–376) with the SettingButtons
  save-on-press wrap of the configurable handlers (:756–1000) via a new
  `GemRB.SetupQuickSlot` export (GUIScript.cpp:10850–10870) and ACT.CLEAR/RESTORE
  (ie_action.py:41–42) added to the port's ACT table.
- SL-1: exportGame writes 5 quick-item slots/headers for PST/GemRB saves,
  3 otherwise (GAMImporter.cpp:936–953).
- A3: stopLooping now does the Mix_FadeOutChannel 1000 ms fade (SDLAudio.cpp:172–179)
  via host `fadeOutSound` in platform-web/audio.js instead of a hard stop.
- Movable F2: null-area randomWalk/moveTo log an ERROR (rule 12) instead of
  returning silently; upstream dereferences unconditionally (UB).
- A5 recorded as a documented host-seam deviation: SDL's 24+1 reserved-speech
  channel pool (SDLAudio.cpp:340) has no WebAudio counterpart; no fake limiter.
- Gates: unit (1 GB) 5285/0; EE 5296/0; DATA 5296/0; check clean; build:web ok.
  (One EE diagnostic-test flake observed once, order-dependent; green on rerun and standalone.)

## 2026-12-01 — r1625: audio system polish (engine seam + web adapter)

Plan/spec written FIRST per rule 20: [`specs/audio-system.md`](specs/audio-system.md)
(GemRB two-layer audio law, port map, behavioral bounds, r1625 work list,
deliberate deviations). Work done against it:

- Engine: `core/Audio/Ambient.js` getTotalGain/getTotalPitch now apply the C++
  unsigned wraps (`& 0xffff` / `>>> 0`, Ambient.cpp:13–21, :33–40 — audit A9);
  `plugins/WAVReader/WAVReader.js` parseWavHeader zero-fills fmt fields beyond
  `fmtLen` like the oracle's memset+short read (WAVReader.cpp:139–143 — A8).
- Boot seam: the inline AudioBackend adapter is now the exported, headlessly
  testable `createHostAudioBackend({audio, getMilliseconds, log})` in boot.js.
  It mirrors the SDLAudio driver laws: 24+1 channel pool with steal-oldest and
  reserved-channel refusal (SDLAudio.cpp:17, :340, :347–359, ChannelManager.cpp:38–52 — A5),
  `stopLooping` = 1000 ms fade via host `fadeOut` then halt (:172–179 — A3),
  ring-capacity backpressure passed to the stream (`minQueueSize`, :363–365),
  listener moves re-pan live sources (:396–405), and the LRU `disposable()` law
  (A2, kept from r1623). Without a host audio service, boot logs the rule-12
  WARNING "No Audio Driver Available (headless harness)." (known-issues.md) and
  installs once-only-DEBUG no-op musicMgr/ambientMgr proxies (Map audit M5); the
  no-op `switchPlayList` returns 0 so `Map::PlayAreaSong` does not call
  `disableMusicPlaylist` and mutate save-bound state (caught by
  save-pipeline-real under GRB_TEST_DATA=1).
- Web adapter `platform-web/src/audio.js`: per-sound node graph is now
  source → panner → spatialGain → volumeGain → master, so `setPosition`
  (SDLAudio.cpp:24–37 angle/distance) is idempotent instead of compounding;
  new `fadeOut(handle, ms)` (linearRamp to 0, stop after ms); `createMusicStream`
  caps queued-ahead audio at `2*minQueueSize` bytes (feed returns false when full
  — the ring-buffer-full backpressure) plus a 64-node hard leak guard (rule 21);
  all ended/stopped nodes are disconnected and dropped; no-AudioContext and ACM
  fallback failures warn once/per-sound (rule 12). `contracts.js` AudioService
  typedef extended (fadeOut/setPosition/createMusicStream/decodeMusic/resume).
- Tests: `packages/engine/test/r1625-audio-polish.test.js` (11 pins: A9 wraps,
  A8 WAV, null-driver, A2 disposable, A5 pool/steal/reserved, A3 fade + fallback,
  stream pass-through + PCM→Float32, listener re-pan) and 5 new pins in
  `packages/platform-web/test/audio.test.js` (fadeOut ramp+halt, idempotent
  setPosition, stop-during-decode H-3, queue cap, warn-once).
- Oracle quirk recorded in found-issues.md (ad-hoc 2026-12-01): SDL
  `Disposable()` returns `playing` (true = busy) while OpenAL's returns
  delete-success (true = free) and `LRUCache::evict` needs true = free — the
  port follows the OpenAL law (pinned A7 r1619).
- Fixed a pre-existing biome `noParameterAssign` error in the pending r1624
  ActionsWindow.js change (local `effective` instead of reassigning `slot`).

Gates: unit 5111/0; GRB_TEST_EE=1 5208/0; GRB_TEST_DATA=1 5326/0; check clean
(biome+prettier+purity 0 errors); build:web ok.

## 2026-11-30T22:25Z — r1626: wave-6 fixes (module registry, gold sign, splprot bad entry, explodeStar, SL-3, store lows)

- boot.js GUI_SCRIPT_MODULES now registers GUIOPT, GUIMOVIE, GUISAVE, MenuWindow,
  GUICommon, GUIMG (w6-guiopt F1/F2/F5/F12, w6-guimg G1 step 1); GUIOPT exports
  openQuitMsgWindow so Interface::AskAndExit's RunFunction("GUIOPT","OpenQuitMsgWindow")
  (Interface.cpp:1102) resolves. bg2 StartOpt has no oracle module in this revision —
  the logged refusal is faithful, recorded as disproven.
- givepartygoldglobal: AddGold receives the signed int (gold | 0) per Game.cpp:1414 (W6-A1).
- GameData badSpellProtEntry.stat = 0xffff per GameData.h:43 (W6-1); old zeroed pin updated.
- explodeStar: trailing-'*' yields one element (String.h:121–157, W6-2); exported for pin.
- importSavedGame: AnotherArea only on NPCAreaViewed match, never PST (SL-3).
- StoreSession.price uses last ext-header Charges (sto F1); putItemInBag vanish rule
  (sto F2); gulpDrink base-stat intoxication (sto F3).
- Gates: unit (1 GB) 5302/0; EE 5302/0; DATA 5302/0; check clean; build:web ok.

## 2026-11-30T22:50Z — r1626b: guiopt F3/F6/F7 (quit-after-save, fullscreen seam, date tokens)

- GUIOPT quit dialog's Save now arms QuitAfterSave=1 (GUIOPT.py:459-464); GUISAVE's
  window-close handler consumes it and quits (CloseSaveWindow, GUISAVE.py:311-318).
- optCheckbox gained an onPress hook; the Full Screen checkbox calls
  svc.setFullScreen (boot guiScriptSvc -> Video.setFullscreenMode,
  GUIScript.cpp:11518-11524) per DisplayHelpFullScreen (GUIOPT.py:176-178).
- GUICommon.setGamedaysAndHourToken ported (GUICommon.py:115-131, all 7 tokens incl.
  DURATION/DURATIONNOAND via folded SetFullDateTokens :703-716); exported from the
  engine index; the host clock seam (apps/game/gui-window.js) calls it after
  setCurrentDateTokens so game-time tokens win (F7).
- Gates: unit (1 GB) 5305/0; EE 5305/0; DATA 5305/0; check clean; build:web ok.

## 2026-11-30T23:20Z — r1627: GUIMG sequencer/contingency half (G1) ported

- GUIMG.js now ports GUIMG.py:420-839 + the EE contingencies button (:61-78):
  the EF_SEQUENCER editor (openSequencerWindow, window 6), its pick/delete/ok
  flow (contingencyOk applies CastSpellOnCondition/Sequencer:Store with
  Resource1-3 + SourceRef and learns Source+"d", LS_MEMO), and the list window
  (openContingenciesWindow, window 7, :818 dispel quirk preserved verbatim).
- New GUIScript wrappers: applyNamedEffect gained resref2/resref3/source
  (cpp:11815-11818); added getEffects (:11932-11990), dispelEffect (:8547-8560),
  getSpellCastOn (:12334-12347), controlSetFont (:2537-2545).
- GUIScripts/Spellbook.js gained getMemorizedSpells (Spellbook.py:127-148).
- Pins: r1627-guimg-sequencer.test.js (6) with synthetic contcond/conttarg/contingx.
- Gates: unit (1 GB) 5311/0; EE 5311/0; DATA 5311/0; check clean; build:web ok.

## 2026-11-30T21:16Z — wave-7 full-engine code-quality + parity sanity audit (report only, nothing fixed)

- Six parallel read-only audit subagents over `packages/engine/src` (428 files,
  ~166k lines) vs the oracle, plus a lead verification pass; **118 findings**
  (4 high / 28 medium / 54 low / 32 info) + 67 disproven suspects, each audit
  keeping its own verified-clean list so later rounds skip that surface.
- Report: [`audit-wave7-report.md`](audit-wave7-report.md) (written to disk
  before any fix, rule 20); raw per-audit files in `grb-tmp/audit-w7-*.md`;
  open rows added to [`found-issues.md`](found-issues.md) § Wave 7.
- Highest-value finds (all lead-verified, all still open): `controlSetFont`
  stores the ResRef string where a `Font` object is required (r1627 regression,
  TypeError on the first sequencer spell-button draw); `orderRelativeTo`
  captures the front window before its own reorder, so the whole front-change
  block is dead; `refreshEffects` zeroes the AC DEX/WIS bonus because
  `getDexterityAC`/`getWisdomAC` are default seams nothing supplies; partial
  rest never recharges spells (a `typemask = ~0` comment inverted upstream's own
  "allow any, including innates").
- Cross-cutting results worth keeping: rule-14/browser+node purity holds
  tree-wide (0 hits, `console.*` only in the injected logging sinks) and the
  file-level GemRB mirror is complete (63/63 core modules, 0 missing files in
  every core/ subdir, 46/47 plugin dirs, only `Tracy` absent). The weak spot is
  the ledger, not the code: 76 header-only stub files claim `Readiness: 100%`.
- No engine code touched this round, so the gates were not re-run (docs-only
  change).

## 2026-11-30T23:40Z — r1628: EE is the default test target; DATA pre-final-commit only

- Owner directive: real-data tests target BG2:EE by default. `scripts/test-env.mjs`
  (wired via `--import` into `npm test` / `test:verbose`) sets `GRB_TEST_EE=1`
  unless already set (`GRB_TEST_EE=0` runs unit-only). Classic-BG2 demo checks are
  opt-in only: `npm run test:data` (GRB_TEST_DATA=1), run when EE data is confirmed
  working and before a final commit.
- The test scripts also dropped `--test-concurrency=4` to `--test-concurrency=1`:
  one node test process at a time (rule 19) — parallel 1 GB-capped children were the
  14 GB RSS spike.
- Gates: `npm test` (EE default) 5223/0, 215 DATA-skipped; `npm run test:data`
  5438/0; check clean; build:web ok.

## 2026-12-01 — r1626: post-r1625 audio parity re-audit fixes

Four read-only subagent audits of the whole audio path (engine core/Audio + SoundMgr/
MusicMgr, decoder plugins, MUSImporter/MusicLoop, boot seam + web adapter); raw
reports `grb-tmp/audit-r1625-{engine-core-audio,host-audio-seam,music-playlist,sound-decoders}.md`,
consolidated FIRST in [`audit-r1625-audio-report.md`](audit-r1625-audio-report.md) per
rule 20. 1 HIGH + ~10 medium/low divergences found and fixed; SD-6 disproven (RIFF
check is case-insensitive upstream — strnicmp at WAVReader.cpp:120). Highlights:

- MP-D1 (HIGH): boot music `readSamples` now follows the shorts law (SoundMgr.h:29) —
  music no longer plays 2× fast; `audio-music.test.js` stub fixed to match.
- Seam laws corrected to the oracle: stopLooping releases non-reserved channels
  immediately (SDLAudio.cpp:130–143, :168–179); re-enqueue halts the previous node;
  steal threshold 23 (reserved is within the 24, ChannelManager.cpp:25–33); setVolume
  composes channelVolume; host play refusals log; stream reclaim keeps the queue on
  the same handle (:264–279) while stop() hard-clears — no more hard cuts on track
  change; MusicLoop.load drain bounded (rule 21) and re-derives the real sample rate
  after async decode.
- Rule 12: once-per-kind DEBUG logs on the silent steady-state returns of
  AmbientMgr/MusicLoop/SpatialMonitor; MUSImporter refusal branch logs; host
  non-Uint8Array refusals warn once per kind; no-AudioContext warns once.
- Rule 21: `.mus` count capped at 4 chars + EOF break (DataStream.cpp:120); ACM
  sampleCount capped at 2^28; web `cancelled` set capped at 1024 (H-3 cancel law
  preserved and pinned).
- Engine: playSpeech regained `interrupt = true` default (Playback.h:50);
  Ambient operator== by value (Ambient.h:26); MusicLoop volume default 100;
  soundDurationMs WAV branch walks chunks via parseWavHeader with the single-
  division + zero guards (SoundMgr.h:31–35); resolveSpeech truncs (GSUtils.cpp:549).

Pins: `r1626-audio-parity.test.js` (11) + updated r1625/audio-music/platform-web
audio tests (49 audio tests green total). Gates: unit 5239/0; EE 5239/0; DATA
5453/0; check clean (purity 0 errors); build:web ok.

## 2026-11-30T22:21Z — wave-8 CHU-UI audit (report only, nothing fixed)

- Six parallel read-only audit subagents over the CHU UI surface: the CHU
  importer + control construction, the window/event runtime, and all 79
  `packages/engine/src/GUIScripts/*.js` (21 697 lines), plus a lead verification
  pass. **143 findings** (18 high / 42 medium / 61 low / 22 info) + 58 disproven;
  each audit keeps its verified-clean list so later rounds can skip that ground.
- Report: [`audit-wave8-report.md`](audit-wave8-report.md) (written before any
  fix, rule 20); raw files `grb-tmp/audit-w8-*.md`; open rows in
  [`found-issues.md`](found-issues.md) § Wave 8.
- Wave-8 headline: `GUI_SCRIPT_MODULES` (`boot.js:370-429`, 46 entries for 79
  modules) does not register modules the engine itself dispatches to by name, so
  `EF_PORTRAIT`, `EF_ACTION`, `EF_SHOWMAP`, `EF_OPENSTORE`, `EF_TEXTSCREEN`,
  PartyReform, `Clock.UpdateClock`, the gamepad window toggles, NIDSpecial2's
  travel window and the credits jukebox are logged no-ops. Two host bypasses
  (`apps/game/gui-window.js:769-819`, `boot.js:5145-5157`) carry the law instead
  — the rule-13 stand-ins to delete once registration lands.
- Correction to r1626 (wave 6): the recorded claim "bg2's SetNextScript
  ('StartOpt') has no oracle file in this revision" is **wrong** —
  `GUIScripts/bg2/StartOpt.py` exists (63 lines); that check looked only at the
  shared GUIScripts dir. StartOpt is unported, and it is the only unregistered
  `SetNextScript` target in the tree (30 targets, 29 registered), so the
  main-menu Options button dead-ends. Also unported: `bg2/QuitGame.py`,
  `bg2/DemoEnd.py`, `bg2/Autodetect.py`. The per-game GUIScripts flattening
  (bg2/ -> GUIScripts/) is a rule-15 hazard to revisit before IWD2:EE.
- Lead-disproven: "setGamedaysAndHourToken treats ticks as seconds" (the port
  divides by 7200/300/60 exactly as GUICommon.py:118-131). Lead-adjusted:
  "maximumHP keeps rolling unreachable" is only the boot seam; LUCommon.js
  reads GetVar("Maximum HP") correctly, so the two level-up paths disagree.
- No engine code touched this round, so the gates were not re-run (docs-only
  change).

## 2026-11-30T23:05Z — wave-7 high/medium fixes (r1629): V1–V6, V8, save-path logs

- **V1 controlSetFont** (`plugins/GUIScript/GUIScript.js`, `GUIScripts/GUIMG.js`,
  `core/GUI/Button.js`): resolves the ResRef through `gs.getFont` and dispatches on
  ControlType (Button/Label/TextArea `setFont`) instead of storing the raw string in
  `control.font` — `GUIScript.cpp:2552–2575`. New `Button.setFont`. Pin: r1627 test.
- **V2 orderRelativeTo** (`core/GUI/WindowManager.js`): `oldFront` is captured before
  the reorder and `frontWin` after it, so the front-change block (FocusLost/FocusGained,
  `trackingWin` reset, `hoverWin` recompute) is live — `WindowManager.cpp:193–243`.
  Pin: `r1628-wave7-pins.test.js`.
- **V3 refreshEffects** (`core/Scriptable/Actor.js`): calls the real
  `getWisdomAC()`/`getDexterityAC()` methods instead of dead `() => 0` seam defaults
  (removed) — `Actor.cpp:2794–2798`. Pin: `actor-refresh.test.js`.
- **V4 partial rest, premise corrected** (`core/Scriptable/Actor.js`): the oracle loop
  `while (remaining > 0 && level < 16) RestoreSpellLevel(level, -1)` is now ported
  verbatim (`Actor.cpp:9319–9333`). Re-reading the oracle shows the wave-7 report's
  "recharges" premise was wrong: `FindUnchargedSpell` treats SET bits as exclusions
  (`Spellbook.cpp:813` "bitfield disabling type"), so the default `typemask = ~0`
  excludes EVERY book and the recharge is a verbatim upstream no-op (the
  `//allow any` comment at `Actor.cpp:9301` is incorrect upstream). Ported as-is per
  rule 1; pinned in `r1628-wave7-pins.test.js` (loop present, `-1` passed, nothing
  charged, full rest still charges all).
- **V5 getMemorizedSpells** (`GUIScripts/Spellbook.js`): hands out a per-call shallow
  copy carrying KnownCount/MemoCount/SpellIndex instead of annotating the shared
  SpellCache entry — mirrors upstream's fresh PyDict per `GemRB.GetSpell`
  (`GUIScript.cpp:8349–8375`); rule 5. Pin: `r1627-guimg-sequencer.test.js`.
- **V6 engine purity (rules 11/14)**: deleted `core/Video/AreaCensus.js` + its 2 tests
  (dead host area-picker; the live host picker is `apps/game/area-list.js`) and the
  non-oracle `parseWfx`/`WFX_SIZE`/`WFX_FLAGS` from `core/ResourceManager.js` + barrel
  (oracle only maps `IE_WFX_CLASS_ID → "wfx"`, `ResourceManager.cpp:59`; no WFX reader
  exists upstream). `wfx-var.test.js` kept VAR-only (VarFile.js is oracle-backed:
  `Interface.cpp:1855–1885`). Manifest entries marked removed.
- **V8 MOS OOM cap (rule 21)**: `checkMosDimensions` refuses width*height*4 > 1 GiB on
  both V1 and V2 paths with a loud `BinaryFormatError` — the oracle's `malloc` is
  unguarded (`MOSImporter.cpp:29–34,88`), so this is marked JS-safety hardening, not a
  parity change. Pin: `r1628-wave7-pins.test.js`.
- **Rule 12**: the two silent `-1` returns in `writeWorldMap` now log (marked
  additions; upstream `Interface.cpp:3850–3853/:3878–3880` is silent). The ~120
  optional-chained `services.log?.()` calls stay open (host always supplies the hook).
- Gates: unit+EE 5239/0, DATA 5453/0 (re-run after these edits: pins 4/4, mos 6/6,
  save 16/16), check clean (purity 0/0), build:web ok.

## 2026-12-01T00:10Z — wave-8 fixes (r1629): V1 registry gaps, V4 GUIMG spell mutation, V7 ~WindowManager

- **V1 (high) — engine-dispatched GUIScript modules were unregistered.** Registered
  PortraitWindow, ActionsWindow, GUIMA, GUISTORE, TextScreen, PartyReform, Clock,
  GUIINV, GUIREC, GUIPR, GUIJRNL, GUISONGS, LUCommon, CommonWindow in
  `GUI_SCRIPT_MODULES` (boot.js) — every `RunFunction` call site in Interface
  (EF_PORTRAIT/ACTION/SHOWMAP/OPENSTORE/TEXTSCREEN), Game (PartyReform, Clock),
  GameControl (GUIINV/GUIMA), Actor (LUCommon.ApplyFeats) and boot's
  openTravelWindow now resolves instead of logging "not available". Added the two
  missing exports the dispatch needs: `PortraitWindow.updatePortraitWindow`
  (py:316–397, previously folded into bindPortraitWindow's refresh; now exported via
  a module-global bound handle) and `LUCommon.applyFeats` (py:459–466 — IWD2-only,
  faithful BG2:EE no-op). Fixed the `openTravelWindow` call site to pass the facade
  svc as second arg. `Maze` stays unregistered (no port file — logged refusal is
  correct). Host bypasses (gui-window.js:769–819, boot.js:5145–5157) deliberately
  kept until the CHU-GUI milestone (rule 13 order). Pins: r1629-wave8-pins.test.js.
- **V4 (medium) — GUIMG page build mutated the shared cached Spell** (`CurrentIndex`)
  and threw TypeError on a null known-spell entry. Now a per-call shallow copy
  (GemRB.GetSpell's fresh PyDict law, GUIScript.cpp:8349–8375) + `spell?.CurrentIndex`.
  Pin: r1629-wave8-pins.test.js (drives updateMageWindow).
- **V7 (high, rule 21) — no ~WindowManager equivalent.** Added
  `WindowManager.dispose()` (WindowManager.cpp:78–86): closeAllWindows +
  destroyClosedWindows (frees queued closed windows' video buffers) + gameWin=null,
  with a rule-12 log if any window is still in a callback. Wired into the host
  per-boot teardown in apps/game/main.js. Pin: r1629-wave8-pins.test.js.
- Gates: unit+EE 5246/0/214, check clean (purity 0/0), build:web ok. DATA gate not
  re-run this round (not a final commit); last full DATA run 5453/0 at r1629.

## 2026-12-01T00:40Z — wave-8 V3: action/spell/item icon hotkeys + dict bindings (r1629)

- `setActionIcon` (plugins/GUIScript/GUIScript.js) now mirrors
  `Button_SetActionIcon` fully: `BindDictVariable("QuickSlotButton", Function-1)`
  when SettingButtons is unset, `BindDictVariable("SecondLevelActionButton",
<current value>)` while customizing (GUIScript.cpp:10515–10521), and
  `SetHotKey(GEM_FUNCTIONX(Function), 0, true)` = 0x8F+Function global
  (EventMgr.h:48–49, :10563). `setSpellIcon`/`setItemIcon` set the hotkey only
  with a tooltip (:6439/:6579). Dropped the unconditional `btn.value =
functionKey-1` — BindDictVariable already SetValues (Control.cpp:188) and
  upstream preserves the original value in the customizing branch. Pins:
  r1629-wave8-pins.test.js (w8-V3, 2 tests). Gates: unit+EE 5248/0/214, check
  clean (purity 0/0), build:web ok.

## 2026-12-01T01:30Z — wave-9 full-coverage parity + quality audit (read-only, no fixes)

- **Scope decision (owner request):** re-verify _every_ project file containing code — 521 source
  files / 186 183 lines plus 826 test files — with **8 parallel verifier subagents** and one
  file-list per verifier (`grb-tmp/w9-files-*.txt`), so coverage is provable instead of sampled.
  Each verifier had to emit a one-row-per-file coverage table; the rubric (method, severity scale,
  output shape, read-only constraints) is `grb-tmp/audit-w9-rubric.md`.
- **Report:** [`audit-wave9-report.md`](audit-wave9-report.md) (written before any fix, rule 20).
  Raw per-area reports: `grb-tmp/audit-w9-w9-{world,scriptable,gamescript,effects,ui,services,
plugins,guisc}.md`. Findings ledger rows: [`found-issues.md`](found-issues.md) § "Wave 9".
- **Totals:** 13 HIGH rows (11 distinct defects), 45 MED, 87 LOW, ~89 disproven. Five of eight areas
  have **zero** HIGH; the HIGH set is concentrated in one seam — **the engine ↔ ported-GUI-script
  boundary** (registry/keymap/alias layer + three unpublished service seams).
- **Standing decision recorded here (rule 1/11, structural):** the ported GUIScripts use a folded
  `bindXWindow(win, svc)` architecture instead of upstream's per-function module surface —
  `ActionsWindow.js` has 3 exports against 93 upstream defs. This is why upstream's _string dispatch_
  (`GUIScript::RunFunction`, `KeyMap` rows, `SetNextScript`) cannot reach most of the ported UI. It is
  accepted **as an interim host** but is not a 1:1 port, so every engine-side string call must either
  (a) resolve through the registry with a real name alias layer, or (b) be converted to a direct call
  with a marked deviation comment. The wave-9 report's fix order makes (a) the first job.
- **Three "dead seam" findings share one root cause worth remembering:** `isInvisibleTo`,
  `playDirectional` and `journalOptions` were each _pinned by a test that injected the seam itself_,
  so the suite stayed green while boot supplied nothing. New pins for service seams must exercise the
  **boot-supplied** default (`svc()` / `services()` from `boot.js`), not an injected stub.
- **Ledger integrity is part of the gate from now on:** 25 dangling `target` paths (10 pointing at the
  deleted `packages/core/src/formats/*`), 101/407 `done` rows with no test, 38 `notes` still citing
  `@grb/core`/`@grb/sim`, 61 `done` rows with `portPercent < 100`, 161 rows with no `target`
  (ledger L-6). A "done" row is not evidence until it names a target and a pin.
- Note for the owner: this log is ~10.7 k lines; the rule-7 archiving threshold (~500–700) has been
  exceeded for many rounds — archiving is still pending.

## 2026-12-01 — Test runs are memory-guarded at the process-tree level (AGENTS.md rule 22)

**Owner directive:** every test run goes through a hard memory guard. A JS heap cap
alone is not an RSS cap — Buffers, WASM memory, native handles and child test workers
all live outside `--max-old-space-size`, so a leaky round could swap the machine to
death without any exception. The ceiling therefore moves to the process tree.

- **New script:** [`scripts/mem-guard.mjs`](../../scripts/mem-guard.mjs)
  (`npm run mem:guard -- --limit 4G --label <name> -- <command…>`).
  - **Linux:** re-execs the command through
    `systemd-run --user --scope -p MemoryMax=4G -p MemorySwapMax=0 -p OOMPolicy=kill`
    so the kernel kills the whole tree on breach (the owner's canonical command).
  - **macOS and other hosts with no user systemd manager** (this checkout: Darwin,
    no `systemd-run`, no cgroups): the command is spawned as a detached process
    group and the tree's RSS is summed from `ps -A -o pid=,pgid=,rss=` every 250 ms;
    on breach the guard logs tree RSS plus the top five pids and `SIGKILL`s the
    group, exiting **137**. Same ceiling, same loud failure, no swap death.
  - `GRB_MEM_GUARD=off` exists for a debugged single run and logs a violation
    warning naming the command (rule 12); it is never how a commit is verified.
- **Wiring:** `npm test` / `npm test:verbose` (and therefore `npm run test:data`)
  are guarded; calling `node --test` directly is now a rule violation.
- **Ceilings kept together:** 4 GB ceiling on the test tree (guard) _and_ the rule-19
  1 GB Node heap per process — neither replaces the other.
- **Concurrency:** `--test-concurrency=4` replaces `--test-concurrency=1` (owner
  directive, same session). The former serial rule existed to avoid memory pressure
  from parallel workers; with a tree-wide ceiling that kills loudly, the guard — not
  serialization — is the protection, so the suite runs parallel again.
- **Rule 21 note:** the guard's own watchdog is a single `setInterval` whose only
  exits are the child's `exit`/`error` events, a breach kill, or a 6 h
  `GRB_MEM_GUARD_MAX_MS` backstop, so it cannot spin forever if a child is
  reparented. Verified by probe: unbounded Buffer alloc under a 200 MB ceiling →
  exit 137; grandchild (worker-shaped) leak under a 300 MB ceiling → both processes
  killed, no survivors; child exit codes pass through unchanged.

## 2026-12-01 — r1630: sound format dispatch (EE Ogg inside `.wav`), OGGReader Import port

**Trigger:** live boot logged `[audio] ACM decode failed for AM0604, trying native decode:
Invalid ACM signature in ACM` (also `AM0604B`). Both are real BG2:EE resources — and both
are **Ogg Vorbis streams inside `.wav` resources**, which is what EE did to its whole sound
library. The warning was ours, not upstream's.

- **Oracle law (dug this session, written to
  [`specs/audio-system.md`](specs/audio-system.md) § 2b):** the resource class never decides
  the sound format. `gamedata->GetResourceHolder<SoundMgr>` walks every resource descriptor
  registered for the SoundMgr `TypeID` and takes the first plugin whose `Import` accepts the
  stream (`core/ResourceManager.cpp:207–220`); readers claim their own bytes
  (`ACMReader.cpp:18–27`, `OGGReader.cpp:63–67`, `WAVReader.cpp:120`). `OGGReader` is
  registered for `ogg` **and** `wav`/`acm` (`OGGReader.cpp:161–166`, “ees suck, eg.
  GAM_04.wav is actually an ogg file”). Data check: `AM0604.wav` = `OggS`, 2 ch/22050 Hz,
  402197 frames ⇒ 18240 ms; `AM0604B.wav` mono/22050, 173943 frames ⇒ 7888 ms;
  `GAM_04.wav` ⇒ 299 ms.
- **Real defect behind the noise (medium):** `soundDurationMs` (`boot.js`) read only ACM
  (`WAVC`/IP_ACM) and RIFF headers, so every EE sound's `GetLengthMs` was **0** — EE voice
  waits (`Playback.cpp:200`, `GSUtils.cpp:524–557`) and continuous-ambient chaining
  (`AmbientMgr.cpp:301`) lost their duration on the default real-data target.
- **Fix (1:1 first, seam second, no host stand-in):**
  - `plugins/OGGReader/OGGReader.js` — the Import stage is now ported
    (`OGGReader.cpp:61–110`): signature, identification-header `channels`/`sampleRate`,
    and `ov_pcm_total` as the granule position of the last _set_ page, `samples = frames *
channels`. The `ov_read` sample loop stays the host decode seam (rule 13/14), exactly
    like `WAVReader`'s PCM loop.
  - `soundDurationMs` dispatches through the readers in the registry's spirit — ACM, then
    Ogg, then RIFF — so `GetLengthMs` matches upstream for all three formats.
  - `platform-web/src/audio.js` now asks the engine (`isAcmSound`, extracted from
    `ACMReader::Import`'s signature test) before using `decodeAcm`; non-ACM bytes go
    straight to the host decoder as another reader's business. A genuine ACM decode
    failure still logs (rule 12) and falls back; a failed native decode logs
    `decode failed for <res>` and rethrows.
- **Rule 21 review:** the Ogg page walk advances by at least the 27-byte page header per
  iteration (bounded by the byte length) and throws on a page table/body that claims more
  bytes than the stream holds, so a corrupt stream cannot spin or over-read; the
  identification header is validated on the first page only.
- **`Window frame edge 'STON10L' unavailable`** in the same log is _not_ a bug: it is
  already an accepted entry in [`known-issues.md`](known-issues.md#gui-chrome) (BG2:EE
  ships no `STON*` frame-edge art; upstream silently skips the frame,
  `WindowManager.cpp:600–601`; our warning is the once-per-ref rule-12 addition).
- Pins: `packages/engine/test/r1630-sound-format.test.js` (signature tests, synthetic Ogg
  pages, unset-granule skip, truncation refusals, duration dispatch, and the
  AM0604/AM0604B real-data lengths under `GRB_TEST_EE=1`),
  `packages/platform-web/test/audio.test.js` (Ogg bytes reach the native decoder with no
  ACM warning; an undecodable resource still fails loudly).

## 2026-12-01 (later) — the guard also _reports_: per-test memory in the suite output

Follow-up to the rule-22 entry above, after a probe process reached 45 GB without any
wrapped run noticing:

- [`scripts/test-memory-probe.mjs`](../../scripts/test-memory-probe.mjs) is loaded with
  `--import` by `npm test`. It registers node:test's global `afterEach`, measures
  `process.memoryUsage()` around every test, and prints a line only when a test is
  worth looking at (`GRB_TEST_MEM_WARN_MB`, default 50 MB; `GRB_TEST_MEM_LEAK_MB`,
  default 250 MB → `[mem][leak]`), plus an always-on per-file summary:
  `[mem] summary <file> peak=…M net=… top: <growers>`. A suite that ends at 3 GB told
  us nothing; "this test grew the process by 1.8 GB" names the culprit.
- [`scripts/test-reporter.mjs`](../../scripts/test-reporter.mjs) forwards those `[mem]`
  lines as `test:diagnostic` events, so they appear in the normal (failure-only)
  suite output instead of being swallowed with the children's bulk stderr.
- The 45 GB was **not** an engine allocation at all: a test asserted
  `trackingWin === gameWin`, which upstream never guarantees (gameWin is `Invisible`,
  WindowManager.cpp:57–59 and :459–464), and Node's assertion path then walked two
  whole engine object graphs. `util.inspect.defaultOptions` caps were measured and do
  **not** defuse it. Findings ledger: MG-1/MG-2/MG-3/MG-4 in
  [`found-issues.md`](found-issues.md).
- Measured after the fix: full suite `npm test` peaks at **1.87 GiB** tree RSS
  (ceiling 4 GiB), 5278 passed / 214 skipped; the only failure is the unrelated
  pre-existing MG-4.

## Round 1632 — wave-9 HIGH sweep: GUI dispatch, invisibility, casting sound, journal feedback, ledger + hygiene

Owner directive: keep fixing every finding the recent audit reports raised
([`audit-wave9-report.md`](audit-wave9-report.md), ledger
[`found-issues.md`](found-issues.md) § r1632). Pins:
`packages/engine/test/r1632-wave9-highs.test.js` (10),
`r1632-untested-sources.test.js` (6), updated `journal.test.js` / `r1630-wave9-pins.test.js`
/ `gui-hud.test.js`.

- **GUIScript name aliasing (w9-GUISC-28).** Python names are authoritative and
  case-sensitive (`MenuWindow.py:277 \`def AIPress\``); the JS modules export lower
camelCase, so `RunFunction`needs a rename map.`resolveGUIScriptFunction` now
  tries exact → lowerFirst → a per-module **case-insensitive export index** kept in a
  WeakMap (no retention past the module's own lifetime, rule 21). An ambiguous
  case-pair (two exports differing only by case) resolves to nothing rather than
  guessing.
- **Keymap rows reach the registry (w9-UI-2).** `runKeymapFunction` lost its
  hard-coded five-row table: `KeyMap::ResolveName` (KeyMap.cpp:120–126) calls
  `RunFunction(module, function)` for _every_ row, so boot now does exactly that after
  its engine-owned rows (save/load boundary, `CommonWindow`, `MessageWindow`) and the
  interim host projection. A throwing handler is logged and the key still counts as
  consumed — `RunPyFunction` prints the exception and continues
  (GUIScript.cpp:13440+). `runGUIScript` also hands out `guiScriptSvc()` (the full
  `GemRB` facade) instead of `dialogGuiSvc()`, which is why rows such as
  `GUICommonWindows.ToggleAlwaysRun` now do their work. Documented deviation kept:
  the host hook still runs first for the twelve rows whose windows only the host has
  (rule 13's interim order); a hook must return `true` when it ran the row, otherwise
  the engine dispatch follows.
- **`StartOpt` / `QuitGame` / `DemoEnd` ported (w9-GUISC-2).** Straight ports of
  `GUIScripts/bg2/*.py`, registered in `GUI_SCRIPT_MODULES`; every `SetNextScript`
  target in the tree now resolves (34/34, probe kept in `grb-tmp/`). `bg2/Autodetect.py`
  is deliberately **not** ported: it is a config-time detector
  (`GemRB.AddGameTypeHint` over the GamePath listing, `AutodetectCommon.CheckFiles`),
  and this port has the host inject the game type/data instead — there is no engine
  hook to hint into (`LoadGemRBINI` reads the resolved type). Revisit only if the port
  ever grows a game-detection step.
- **`Maze`/`OpenIdentifyWindow` disproven as defects (w9-UI-1 residual).** Both are
  upstream no-ops on BG2:EE: `Maze.CreateMaze` exists only in `GUIScripts/pst/Maze.py`
  and `GUICommonWindows.OpenIdentifyWindow` is upstream's own
  `// FIXME: Implement this.` (Interface.cpp:768–772) with no Python definition. The
  port's logged refusal is the faithful behaviour; nothing to port before the PST
  target. Same for `GUICommon.LocationPressed`/`ResolveKey` and
  `GUICommonWindows.HardPausePressed`, which have engine-side counterparts only once
  their GUIScripts land.
- **Invisibility is real again (w9-SCRIPTABLE-1).** `Actor.svc()` defaulted
  `isInvisibleTo` to `() => false`, so `ValidTarget(GA_NO_HIDDEN)`, `GetDefense`'s two
  invisibility arms (Actor.cpp:7283, :7297) and `Matching::DoObjectChecks` (:108) were
  inert while the real `Actor::IsInvisibleTo` (:11482–11512) sat unused. The seam
  default is now the actor's own method (harnesses may still substitute it), and every
  call site keeps the upstream signature `(actor, checker, flags)`; a non-actor
  Scriptable reads as "not invisible", which is upstream's answer for doors/items.
- **Casting sound (w9-EFFECTS-1).** The seam now carries upstream's channel —
  `playDirectional(Resource, SFXChannel::Casting, Pos, Orientation)`
  (Spell.cpp:126–127) — and boot installs it over `AudioPlayback`, so
  `caster.castingSound` is set and the cast sound is actually played.
- **Journal feedback (w9-GAMESCRIPT-1).** `Game`'s `journalOptions` were spread from
  nothing, so four seams defaulted to silence and the feedback had no consumer. Boot
  now supplies them (`HasFeedback(FT_MISC)`, `core->GetString`,
  `DisplayMessage::GetStringReference`, `strings->GetStringBlock(...).Sound`) and
  `Journal.#notify` builds GemRB's own markup, routes it through
  `DisplayMarkupString`/`SetDisplayText` and plays the base string's sound
  (Game.cpp:1068–1098). The previous structured `{type:"message"}` event was a
  presentation stand-in (rule 13) and is gone; the host projects the markup.
- **EF_OPENSTORE (w9-UI-4, store half).** `runtime.setEventFlag` no longer diverted
  the flag to the host subscription before setting it: the flag is canonical,
  `HandleEvents` runs `GUISTORE.OpenStoreWindow`, and the host's barter pane now
  _observes_ that dispatch (`storeEvents.onOpen` from the runGUI seam). The
  `SelectionChanged`/`UpdateActionsWindow` HUD projections stay documented interim —
  they need the CHU windows the ported functions act on.
- **Ledger hygiene (L-5/L-6/L-7, MG-4).** `scratch-textarea.js` deleted; the
  missing-paperdoll WARNING has one owning site again (CharAnimations.cpp:2991–2993);
  engine + live-host silent catches log (the platform adapters' remaining silent
  catches are lookup-miss contract paths, now listed in
  [`known-issues.md`](known-issues.md)); the split ledger carries no dangling
  `packages/core/*` target (records point at their own mirror `.js` or at the plugin
  that absorbed the old decoder), no note citing `@grb/core`/`@grb/sim`, and the 159
  target-less records got the generated mirror target. Six previously untested
  gameplay-relevant modules gained pins (`ServiceCache`, `RgbaCanvas`, `VarFile`,
  `AudioPlaybackConfig`, `BGCommon`, `ImportGame`).

## Round 1633 — wave-9 MED sweep: CHU loop bounds + read context, layout termination, effect seams, BCS truncation, Actor latches

The MED tier of [`audit-wave9-report.md`](audit-wave9-report.md) minus the
in-flight world/scriptable rows. Every fix keeps upstream's law and adds the
rule-12 log or the rule-21 bound where the 1:1 port had neither; pins live in
`packages/engine/test/r1633-wave9-meds.test.js` (13).

- **CHUImporter reads are bounded and self-naming (w9-UI-7, w9-UI-8).** Upstream
  loops the header's raw window count and a panel's `controlCount` unchecked
  (CHUImporter.cpp:36–39,389–400), which is fine for hand-authored packs and fatal
  for a corrupt one: 2^32 iterations and an unbounded array. Both counts are now
  clamped to what the file can physically hold (windows by the panel span to EOF,
  controls by the 8-byte table slots to EOF) with an ERROR naming the declared and
  clamped values — a deviation from upstream only in the _diagnosis_, since upstream
  would simply crash. Six `ReadPoint` sites went through the same treatment:
  `DataStream.readPoint` answers `null` on a short stream (DataStream.cpp:78–84) and
  the port dereferenced it, so one `readPointRecord(s, what)` helper now logs the
  record + offset and yields a zero origin.
- **Layout exclusion has its progress guard back (w9-UI-9).** `TextContainer.cpp:592`
  asserts `exContent != content`; the port had dropped the assert, so a layout point
  that could not leave its own content (overlapping or zero-size exclusion regions,
  i.e. any data-dependent geometry) looped forever. It logs
  `layout exclusion could not make progress` and breaks — the content is placed at
  the point it could not escape, which is the most the layout can honestly do.
- **The dispel feedback uses the real seams (w9-EFFECTS-2).** `removeLevelEffects`
  had invented a `displayDispelFeedback` seam that nothing supplied, so the
  "Spell removed: (school)" line was always lost. It now does what
  EffectQueue.cpp:1679–1691 does — `LoadTable("mschool"/"msectype", true)`, then
  `QueryFieldAsStrRef(type, 0)` through `DisplayRollStringName(msg, WHITE, target)`.
  Both seams already existed in boot's fx services (`loadTable` loads silently, the
  signature matches), so this was a wiring bug, not a missing port. The default
  services log the missing seam instead of dropping the line.
- **Tint is a value (w9-EFFECTS-3).** `ScriptedAnimation::Draw(const Region&, Color
tint, …)` (ScriptedAnimation.cpp:588) takes the tint by value and ShaderTint
  (Video/Pixels.h:120–125) scales r/g/b in the copy; the port mutated the caller's
  object _and_ handed that same object to its twin, so a multi-entry VEF entry
  double-tinted every later entry. The twin call and the shader step now build local
  `Color`s (alpha untouched, as upstream).
- **PARTY fan-out forces FX_APPLIED (w9-EFFECTS-4) and the unported-opcode report is
  per queue (w9-EFFECTS-5).** EffectQueue.cpp:603 returns `FX_APPLIED` after the fan
  out, not the last member's result (which made a party-wide effect look refused
  whenever the final member failed, truncating stacks). The "opcode has no handler"
  set was module-level, so it survived engine rebuilds and swallowed a second boot's
  first hit; it lives on the queue now.
- **A truncated .BCS is diagnosable (w9-GAMESCRIPT-4).** `ReadResponseSet` returns
  nullptr when the `RS` header is missing (ParseBCS.cpp:191–206); the port then
  dereferenced it inside `GameScript.update`, throwing an unlogged `TypeError` far
  from the cause. `readResponseBlock` logs the truncation with the stream offset and
  returns an inert `{responses: []}` block, so the script loads and does nothing.
- **The 3ed/IWD2/PST latches are real (w9-SCRIPTABLE-6).** `Actor.svc()` pinned
  `third`, `iwd2fx` and `pstflags` to `false` while `this.third`/`this.pst_flags`
  already carried the answer (Scriptable.cpp:279–280, Interface.h:695–700), so every
  3ed save/resist branch ran the 2ed law — a rule-15 divergence that would only
  surface when IWD2 lands. `iwd2fx` is `HasFeature(GFFlags.ENHANCED_EFFECTS)`, the
  latch EffectQueue.cpp:68 keys off.
- **Cure effects ride core->ApplyEffect (w9-SCRIPTABLE-7).** `CureInvisibility` and
  `CureSanctuary` applied ForceVisible / Cure:Sanctuary straight into the actor's
  queue, bypassing the Interface immunity/bounce gauntlet
  (Interface.cpp:3679–3718) that `Actor.cpp:10924–10926,10955` uses. Both now go
  through `svc().applyEffect(fx, this, this)`; a harness without the seam keeps the
  in-queue application and says so at DEBUG.

## Round 1634 — the world tile properties get their extent and their elevation

The wave-9 audit's world tier found `Map::GetHeight` structurally dead (elevation
never populated) and the TileProps grid sized from the bitmap instead of the tilemap.
Both are the same function upstream: `AREImporter::MakeTileProps`.

- **Extent first.** `MakeTileProps` (AREImporter.cpp:222–227) derives the grid from
  `tm->GetMapSize()` — `(w / SEARCHMAP_TILE_WIDTH, ceil(h / SEARCHMAP_TILE_HEIGHT))`,
  i.e. `(cells*4, ceil(cells*64/12))` — and only then samples `<wedref>SR`, `<wedref>HT`
  and `<wed:.6>LM/LN` into it. `parseSearchmap` now takes that `size` and applies
  upstream's iterator law (`smit`/`hmit`/`lmit` advance only while the cell is inside
  the image, AREImporter.cpp:245–268): a cropped bitmap loses cells to the channel
  defaults instead of shrinking the grid, and the cells the SR does not cover stay
  `IMPASSABLE` (upstream's `defaultSearchMap`), never `terrainTable[0]`. The commented
  example upstream gives is BG2 AR0325. Probed BG2:EE AR0600/AR0601/AR0602/AR0400/AR0700:
  SR/HT/LM match the extent exactly, so the stock data is unchanged — the fix is for
  the cropped ones.
- **Elevation is a palette channel.** The HT bitmap is 8-bit and upstream writes
  `hmpal->GetColorAt(*hmit).r` into the ELEVATION channel (:235–238), _not_ the raw
  index; `TileProps::QueryElevation` then maps that 0–255 value to −7…+7
  (TileProps.cpp:104–112). Decoding it this way is what makes `Map::GetHeight`
  (Map.cpp:2282–2286) and therefore the actor/projectile/area-animation draw order
  real. A missing or unpalettised HT logs (rule 12) and keeps `defaultElevation`
  (128 ⇒ height 0), which is the old behaviour made visible; upstream throws.
- **Where the WED comes from.** `loadAreaSearchmap` takes the already-parsed `wed` when
  the caller has one (the host's `composeAreaView`) and otherwise reads `wedName`
  through the scheduler — the engine's lazy area load path — mirroring upstream's
  GetTileMap-before-MakeTileProps order rather than threading a new dependency through
  boot.

## Round 1635 — portrait status icons are PCStats state, and the refresh reports them

Wave-9's scriptable tier found the portrait-icon mechanism replaced by a stand-in
(rule 13), twice:

- **The store.** Icons lived in an off-engine `Set` (`actor.portraitStates`) behind an
  invented `hasPCStats` service latch that nothing in boot ever set, so `addPortraitIcon`
  returned immediately for every actor in the game. Upstream keeps them in
  `PCStats->States` — `AddPortraitIcon(PI icon)` is `PCStats->EnableState(UnderType(icon))`
  (Actor.cpp:2604–2613) and `DisablePortraitIcon` its mirror (:2615–2623), gated only on
  the struct existing. `PCStatsStruct::EnableState/DisableState` were already ported
  faithfully (PCStatStruct.cpp:250–272), and `CreateStats` (:6521–6528) already runs for
  PCs, party members and controlled creatures — so the port now calls them and the
  `hasPCStats`/`portraitStates`/`portraitKey` trio is gone.
- **The report.** The refresh tail compares `PCStats->States` against the actor's
  `previousStates` snapshot and raises `EF_PORTRAIT` when they differ (Actor.cpp:2883–2887).
  The port had swapped that for an `onPortraitRefresh` host seam that nothing supplied
  (so no icon change was ever announced) and a string key comparison. `previousStates` is
  now a `PCState[]` snapshot compared elementwise through the already-ported
  `State::operator==`, and the change rides the existing `setEventFlag` service — the
  flag `Interface::HandleEvents` consumes (Interface.h:156).

The visible payoff rides an already-ported consumer: `PortraitWindow`'s
`PCStats.getStateString()` (PortraitWindow.py:325–351) always answered "" before, and
`UpdatePortraitWindow` now has real state to draw once the CHU GUI milestone lands.
Nothing in the interim DOM host needed changing — it has no portrait-icon projection,
and inventing one would be the stand-in this round removes.

## Round 1636 — the refresh seams, the iwd2 save sub-laws, and one avatar law

Three wave-9 scriptable MED rows, all the same shape: upstream's law had been
replaced by an optional seam or a second implementation.

- **Refresh seams are the actor's own methods (w9-SCRIPTABLE-3).** `Actor::RefreshEffects`
  calls `UpdateAnimationID(true)` on a sex change (Actor.cpp:2816–2820) and
  `CheckPuppet(puppet, prevType)` for a queued puppet (:2820–2825). The port routed both
  through `svc()` defaults of `null`, and only `refreshPCStats` had a boot provider — so
  the avatar bump and the puppet re-link never happened. The defaults now call the
  actor's own methods (the w9-SCRIPTABLE-1 pattern), so the seam still exists for
  substitution but its default _is_ the law.
- **The iwd2 save sub-laws are code again (w9-SCRIPTABLE-4).** `getTrapReflexBonus`,
  `getAuraOfCourageBonus` and `getAnimalTamingDC` were optional services that boot never
  provided, so every one silently evaluated to 0: an iwd2 reflex save against a trap, the
  aura of courage bonus and the animal-taming Will save all used DC/bonus 0. They are now
  upstream again — the per-class `GetTrapSaveBonus(level, classesiwd2[cls])` loop
  (Actor.cpp:3335–3341, over the `ISCLASSES` constant that used to be an inline `13`),
  the ally-paladin-within-10ft scan for +4 (:3344–3357, the same `getAllActorsInRadius`
  call ConcentrationCheck makes), and the taming DC's `caster->GetSkill(IE_ANIMALS)`
  (:3386–3392). Only the feats/race bonuses stay on seams, and those already exist.
- **One stance→resfile law (w9-SCRIPTABLE-9).** `core/Avatars.js` shipped a full second
  copy of GemRB's per-stance suffix dispatch (`stanceAnimRef` + VHR/VHR2/LR/LR3/MHR
  tables + its own `SIXTEEN_TO_NINE`) that no engine path called, while
  `CharAnimations.getAnimResRef` (CharAnimations.cpp:1490–2503) held the real one. A test
  file pinned the fork and the host imported the symbol without using it, which is how it
  survived. The fork is deleted; Avatars.js keeps only the table law
  (`parseAvatarTables`/`findAvatarRow`/`avatarStance`/`avatarTablesFromUnhardcoded`), and
  boot's `createCharAnimationsFactory` now calls `findAvatarRow` instead of repeating the
  floor lookup inline — one home for the lookup and the PST ONE_BYTE_ANIMID quirk
  (CharAnimations.cpp:615–641,628–633).

## Round 1637 — the script failure reports are never dropped

GemRB's action/trigger modules report through the global `Log(WARNING, "GameScript", …)`
(`Actions.cpp:545,868,952`; `Triggers.cpp:1828`). The port routes those lines through a
`runtime.log(level, message, owner?)` seam so a host can attribute them to the running
script — a deliberate deviation, but an incomplete one: 83 call sites used
`runtime.log?.(…)` and `ScriptRuntime` defaulted `log` to `() => {}`, so any caller that
did not supply a logger lost the line entirely. That is the rule-12 failure mode the
wave-9 audit recorded as w9-GAMESCRIPT-3.

`defaultRuntimeLog(level, message, owner = "GameScript")` (a port addition in
`core/Logging/Logging.js`, the one module every caller can import without a cycle) maps
the level word (`error`/`warning`/`message`/`debug`) to `LogLevel` and writes through the
engine `Log`. It is the `ScriptRuntime` constructor's default _and_ the fallback at each
call site — `(runtime.log ?? defaultRuntimeLog)(…)` — so the seam still lets a host take
the line (a supplied logger wins, pinned) while a logger-less harness or a bare runtime
object no longer swallows it.

## Round 1638 — the right-click float menu, the travel facade, and what a `false` argument meant

`GUICommon.OpenFloatMenuWindow` was the last missing function inside an otherwise
registered module (wave-9 w9-UI-6). It is a two-arm function — PST opens the radial
`FloatMenuWindow`, every other game only runs `GemRB.GameControlSetTargetMode
(TARGET_MODE_NONE)` (`GUICommon.py:85–89`) — and porting it exposed two call-site
mistranslations in `GameControl::OnMouseDown`:

- `GameControl.cpp:2176` reads `RunFunction("GUICommon", "OpenFloatMenuWindow", p,
false)`. The trailing `false` is **`report_error`**, the non-template overload's last
  parameter (`ScriptEngine.h:207–213`), not a Python argument; the port had copied it
  into the parameter array as a second argument. The point is the only argument.
- The port's `GemRB` facade is appended by the dispatcher only when a call passes **no**
  arguments (`boot.js` `runFunction`), so an argument-carrying call reached the function
  body with no facade and the target mode was never cleared. `GameControl` now receives
  the facade through a `guiScriptFacade` service seam that boot fills with
  `guiScriptSvc()` — the same pattern the other engine-side dispatchers use, and the
  reason `GameControl.js` still imports nothing from `boot.js`.

boot also supplies `GemRB.GameControlSetTargetMode` now (`GUIScript.cpp:3205–3221`): set
the mode and install the binding's default object filter
(`GA_SELECT|NO_DEAD|NO_HIDDEN|NO_UNSCHEDULED`), since the port keeps the filter on the
control rather than in a mode table. Without a game control it logs the refusal instead
of throwing (rule 12).

The travel hook (`Actions.cpp:2305`) had the narrower mismatch (w9-UI-5): it passed
`dialogGuiSvc()`, a slice that carries the dialog/display seams but no `loadWindow`, so
`GUIMA.openTravelWindow → openTravelMapWindow → openWindowOnce` found no loader and
returned `null` **silently** — GUIMAP could never open on the NIDSpecial2 path. It passes
the full `guiScriptSvc()` facade now. A headless boot cannot build GUIWMAP, so the pin
asserts the port's own `LoadWindow(0, GUIWMAP): no window manager attached` refusal: its
presence proves a real `loadWindow` was reached, and the absence of the dispatcher's
"not available" line proves the module resolved.

`w9-UI-10` needed no code (WindowManager's `dispose()` landed in r1629); it is re-pinned
here so the teardown cannot regress unnoticed.

## Round 1639 — the search path tells the truth about what it skipped

Three wave-9 services rows turned out to share one cause: the port's `ResourceManager`
had "helpfully" merged two upstream overloads and silenced its own diagnostics.

`Exists` has two C++ overloads with different reporting — the `SClass_ID` one names the
single extension it looked for (`'x.bcs' not found...`, ResourceManager.cpp:138–142) and
the `TypeID*` one lists every candidate through `PrintPossibleFiles`
(`Couldn't find 'x'... Tried x.bcs x.bs `, :112–118 + :157–162). The port kept one method
and logged the array arm as `'x.'` — a line that names nothing. Both arms are separate
again; JS distinguishes them by the argument's shape (`Array.isArray`), which is exactly
the C++ overload divisor.

The empty-directory guard read `new DirectoryIterator(path).valid()` — "has a first
entry". Upstream's `if (!++it)` (ResourceManager.cpp:86–92) asks for a **second** entry,
because `DirectoryIterator`'s constructor already advanced onto the first one via
`Rewind()` (VFS.cpp:764–775). The port therefore accepted one-entry folders (an `override`
holding a single file) that upstream refuses, and the in-code comment justified the wrong
law by blaming readdir's `.` entry — the comment is gone and the law is upstream's.

`AddGameOverrides` passed `RM_SILENT` to **every** source, so `Invalid path given:` and
`Empty directory given:` could never be printed: a folder the engine had skipped was
invisible in the console. Interface.cpp:221–278 uses `flags = 0` for the game folders and
`RM_SILENT` only for the `home`/profile arm, and no flags at all for the two i18n sources
(:255, :269). The port now matches; the `home` arm is still unported and named as a
deviation in the code. A stock BG2:EE install has no `lang/en_US/movies`, `sounds/`,
`portraits/` or `override/` at the root, so four audited WARNING lines appear at every
boot (recorded in `known-issues.md`, added to `ee-real-data.test.js`'s accepted set).

`PROImporter.open`'s bare `catch {` (wave-7 F-11) now binds the error and appends it to
upstream's "not a valid PRO File" sentence, so a corrupt `.pro` names the reason
("truncated header, 4 bytes (base record is 512)") and not just the resref.

## Round 1640 — one clock for animations, and three headers that lied

The wave-7/9 audits kept re-finding the same three kinds of truthfulness defect, none of
them a behavior bug in the happy path:

`Animation` defaulted its time source to a fresh `() => Date.now()` closure. Upstream's
`GetMilliseconds()` is a single platform service (`Animation.cpp:64,89`), the same one the
timer deque uses, so the port had two clocks that could disagree — and did, whenever a
host installed its own clock through `Interface::SetTimerClock`. `Animation.js` now owns
`animationClock`/`setAnimationClock`, `SetTimerClock` installs the host clock there as
well, and an explicit per-instance `getMilliseconds` still wins. One seam, one clock.

The two "degenerate fps" cases (F14) turned out not to be defects: upstream divides
`1000 / fps` with no guard either, and JS's arithmetic is well defined where C++ would be
UB — `fps > 1000` rounds `delta` to 0, `ToInt32(Infinity)` is 0, the index advances by
zero and a real frame comes back; `fps = 0` freezes the animation rather than looping it.
Adding a guard would have been a rule-11 invention, so the row is marked disproven and a
termination pin covers the adversarial inputs rule 21 asks about.

The remaining two are comment defects with real consequences: `AreaAnimation.js` claimed
its two upstream ERROR logs were "presentation (omitted)" while both are present and cited
— exactly the kind of note that invites a later deletion of rule-12 diagnostics — and
`boot.js`'s header still described a prefetch cache, which the resource path deliberately
does not have (`ResourceManager.cpp:166`, rule 11).

## Round 1641 — one HP law, and a fallback that stopped being silent

The host's level-up path (`boot.js` → `core/LevelUp.js` → `core/CharGen.js setupHP`) took
`{difficulty, maximumHP}` options and boot hard-coded `maximumHP: true`, while the
GUIScripts path (`GUIScripts/LUCommon.js setupHP`, what the real chargen and level-up
windows call) reads the two gates off the GUI dictionary
(`GetVar("Difficulty Level") >= 3 and not GetVar("Maximum HP")`, LUCommon.py:434–436).
Two copies of one upstream law, disagreeing: the host could never roll even with the
option off, and the shared defaults (`Maximum HP = 0`) mean rolling is allowed. `setupHP`
now takes a `getVar` seam and resolves both gates itself (explicit `difficulty`/
`maximumHP` options still win, for callers that already decided), and boot passes the
dictionary. The pin proves the gate from both directions with a seeded RNG, so it cannot
pass by accident of a lucky roll.

`GetArmorSkillPenalty` is two C++ functions: `(profcheck)` returns the summed penalty
(:11371–11379) and `(profcheck, armor, shield)` hands out the parts (:11382). The port
merged them into one method returning an object, which meant `getArmorSkillPenalty(0)` in
a subtraction produced `NaN`/0 depending on the caller. The names now match the two
signatures — `getArmorSkillPenalty` for the int, `getArmorSkillPenaltyParts` for the ref
form — and every call site was updated to the one it actually wanted.

The movement-rate fallback is the last of these: a walk animation whose first part could
not report a frame count fell through to the literal `9`. Upstream derefs
`anim->at(0)->GetFrameCount()` and, when there is no animation at all, logs "Unable to
determine movement rate" (Actor.cpp:424–429). The port now takes that branch for an
unreadable first part too, and leaves the earlier `SetBase(IE_MOVEMENTRATE, 9)`
(Actor.cpp:390) as the value — the number stays the same, but the reason is no longer
silent.

## Round 1642 — the ledger's headers stop claiming what the files do not hold

The wave-7 audit recorded "76 files are nothing but the generated header yet claim
`Readiness: 100%`". Re-measuring changed the shape of the finding: of the 75 body-less
modules, 68 are honestly `replaced` or `seam` — a `shared_ptr` alias (`Holder.h`), a JS
idiom (`Callback.h`, `EnumFlags.h`), or a host boundary — and a body would be wrong there.
The defect is the other **seven**: `core/ItemMgr.js`, `core/GameScript/{Actions,Objects,
Triggers}.js`, `plugins/ACMReader/{decoder,unpacker}.js` and `plugins/FXOpcodes/FXOpcodes.js`
carried the upstream file's percentage while their implementation lives in another module
(`core/ResourceMgr.js`, `core/GameScript/ScriptLinks.js`, `ACMReader.js`,
`FXOpcodes/handlers.js`).

`scripts/port-files.mjs` now reads the body it is writing a header for. A module with no
code prints `Readiness: moved to <module>` when the entry names a resolvable home, and
`no body (ledger claims …)` when it does not — a header can no longer repeat an upstream
percentage for a file that holds nothing. `replaced`/`seam` keep their label, because that
is exactly what they are.

Repairing the rows was part of it: `ACMReader/decoder.cpp` and `unpacker.cpp` pointed at
their own empty placeholders (the decode lives in `ACMReader.js`), and four entries
(`core/EffectQueue.{cpp,h}`, `AREImporter.cpp`, `PROImporter.h`) carried prose —
`"<file> + <other>.js"` — which the report's target column cannot resolve and rendered as
"—". Targets are paths again; the sibling modules they mentioned are already `splitTargets`
rows.

Ten `core/GameScript/**` modules had no ledger row at all (wave-7 #19). Three of them
(`ActionParams.js`, `ScriptFlags.js`, `ScriptLinks.js`) were genuinely absent and now ride
`splitTargets` with their upstream sources, so their headers and file-index entries are
generated like everyone else's.

The pin (`scripts/port-metadata.test.js`) asserts the three things the report depends on:
every in-repo target resolves, every split counterpart exists and names a ledgered source,
and no body-less module claims a percentage. It also enforces the `core/GameScript` case
directly. Measuring the whole tree the same way turned up a further 118 ledger-less
modules (112 `GUIScripts/*.js`, whose upstreams are `.py` files this C++-shaped ledger has
never carried); that number is recorded as an open row in `found-issues.md` rather than
left to be re-discovered.

## Round 1643 — the "where am I" key gets an owner

`GUICommon.LocationPressed` is nine lines of Python, and its absence was invisible: the
`Location` keymap row resolved to the engine's own "not available" warning, so the `X` key
did nothing and nobody noticed. It is ported now, together with the `GemRB.GetAreaInfo`
builtin it calls (GUIScript.cpp:12699–12711) — that too was missing, which is why the port
had no source of a mouse position for a GUI script at all.

The two branches are upstream's: a bound MsgSys TextArea receives the
`[color=ff0000]Mouse:[/color] x=…, y=…` / `Area:` markup (GUICommon.py:77–79), and with no
message window yet the same three values are logged, standing in for Python's `print`
(:81). A facade that cannot answer `GetAreaInfo` logs the miss rather than silently doing
nothing, per rule 12.

## Round 1644 — the message pane gets an engine-side OnLoad, and three rows dissolve

`Game.enterGame` is three lines upstream (`Game.py:20–24`) and one of them is
`MessageWindow.OnLoad()`. The port did the first two and left the third to the host, so the
message pane existed only because `apps/game` mounted it — the rule-13 shape the wave-9
audit recorded as w9-GUISC-10.

`MessageWindow.onLoad(svc)` is now the ported entry. Upstream's first statement loads GUIW
window 12 from the pack and flags it borderless + event-ignoring (MessageWindow.py:26–29);
the port does the same through the facade, and when the host has already mounted a pane it
binds that one and says so, rather than loading a duplicate. With neither a pane nor a
loader it logs the miss (rule 12). Window _construction_ still belongs to the CHU-GUI
milestone — the host's importer knows the pack and the draw order — but the engine now runs
the step that upstream runs, and the hand-off is stated in the code instead of implied by
absence.

Three neighbouring rows did not survive contact with the oracle. `Clock.UpdateClock` is
dispatched from `core/Game.js:902` and its dial refresher was moved into `GUIScripts/Clock.js`
(`makeDialRefresher`), so the host poll the audit saw no longer exists. `Game.CheckKarachUpgrade`
exists only in `GUIScripts/pst/Game.py` — Actions.cpp:3043–3079 dispatches it for every game,
so on BG2 upstream's own `RunFunction` fails exactly where the port's logged refusal does.
`GUISPL` is likewise `iwd2/GUISPL.py`, imported by ActionsWindow.py:1198 only under
`GameCheck.IsIWD2()`; the BG2 branch imports `GUIMG`, which the port has. Both belong to
their future targets (IWD2:EE, PST:EE), not to BG2:EE.

## Round 1645 — the quick-spell slot stops answering two questions with one number

`SetQSpellBtn` (`ActionsWindow.py:1336–1380`) draws one action-bar slot, and upstream asks the
spellbook two different things about it. First `Spellbook.HasSpellinfoSpell(pc, poi)`
(`Spellbook.py:150–152`) — "does the book know this spell at all" — which decides the border:
known but fully depleted stays borderless with count 0, unknown turns border 1 on, shows 0 and
returns `LOCKED` so right-click can rebind. Then `GetUsableMemorizedSpells(pc, bookType)`
(`Spellbook.py:32–54`) — "how many charged copies in _this_ book" — which is the number in the
corner and decides `UNPRESSED` vs `LOCKED`.

The port had collapsed both into one count of non-depleted memorized entries, which reads the
same for a healthy slot and diverges exactly where the two answers differ: a depleted slot got a
border it should not have, and a slot whose stat names a different book than the one holding the
charges read `LOCKED` while the game read `UNPRESSED`. Two branches were missing outright: an
active battlesong slot returns `SELECTED` before any counting (`:1353–1357` — the six `spin14x`
refs, because `1 << IE_IWD2_SPELL_SONG` does not fit `QuickSpellBookType`), and under IWD2 a
`bookType == 0` stat remaps to `IE_IWD2_SPELL_INNATE` before the count (`:1366–1368`).

The law now lives in an exported `quickSpellButton(gs, btn, pc, tmp, i)` — glyph and text updates
included, in upstream's order — and the window closure delegates to it, so the same code path
serves the real bar and the headless pin (`packages/engine/test/r1645-qspell-slots.test.js`, 7).
One deliberate deviation, stated in the code: upstream's list-builder skips a memorized entry
whose SPL resource fails to resolve, so the corner would read 0; the port counts it, because the
action bar is drawn from the stat plus the spellbook and a missing SPL must not blank a slot that
the game will happily cast — `setSpellIcon` already logs the unresolvable ref (rule 12).

## Round 1646 — a module's provenance is what the ledger can actually enforce

The ledger is keyed by GemRB's **C++** files (`scripts/port-files.mjs` mirrors `X.cpp`/`X.h` onto
`packages/engine/src/X.js`), so a `GUIScripts/*.js` module can never be a `files` key: its upstream
is `GUIScripts/*.py`, a family the C++-shaped ledger has never carried, and `splitTargets` rows
legally cite only sources that already exist in `files`. A r1642 measurement that required a module's
own JS path to appear as a key therefore reported 118 row-less modules where the honest count was
23 — the rest were covered by rows keyed on their upstream path.

Rather than inventing a parallel `.py` ledger section, the invariant that matters gets pinned
directly: every engine module has to say where it comes from, in one of three machine-checkable
forms — the generated metadata block, `// GemRB port: <upstream>`, `// Upstream: <dir>` (the
vendored `unhardcoded/` tables), or `// Port addition: no upstream counterpart — <why>` for a module
that is genuinely ours. Fourteen modules had cites in prose but none in that form; they now do,
and `scripts/port-metadata.test.js` › "every engine module states its upstream provenance" fails
when a new module says nothing, so the gap cannot reopen silently (rule 12: the ledger and the
files agree, or a test says they do not).

## Round 1647 — the wave-7 Actor residuals close, and two of them were order and rounding

Three rows were still live. `svc()` had already stopped freezing `RealTime`/`Ticks` (the delayed-HP
refresh re-reads them every call, which is why the CON bonus stops re-applying), so that one only
needed the pin that proves the second call sees the mutated game instead of the cached first value.

The other two were small and real. The plot-critical death hook (`GUIWORLD:DeathWindowPlot`) had been
placed where the flag is first known — right after `IF_JUSTDIED` — but upstream runs it at the _end_
of `Die()`, after the kill bookkeeping and immediately before `ImmediateEvent()` (Actor.cpp:5746–5754):
the window must already be looking at a corpse whose XP, reputation and EXTRACOUNT have settled.
And the EE concentration check divided CON with `Math.floor` where C++ `int(CON) / 2` truncates
toward zero; identical for every positive CON, different the moment CON is drained below zero — a
one-character fix in two arms, pinned with a seeded RNG draw and a threshold that makes floor and
trunc disagree, so a regression cannot pass silently.

The ordering pin is structural on purpose: reproducing `Die()`'s tail needs a live actor, area, game
and GUI engine, and the property under test _is_ the sequence of three statements. Reading the slice
and asserting EXTRACOUNT → DeathWindowPlot → ImmediateEvent keeps the law pinned without a harness
that would dwarf it.

## Round 1649 — wave-10's seven HIGHs: four user-visible bugs, three dead seams

The audit record landed first (r1648, rule 20), and this round closes its HIGH tier with one
pinning test per law (`packages/engine/test/r1648-wave10-highs.test.js`, 13 cases).

Two were flat transcription slips with big blast radius. `MUSImporter` stored the `{value,
consumed}` token record into `pls.PLLoop` where upstream copies the string (`MUSImporter.cpp:108–110`
is `pls.PLLoop = pls.PLTag;`), so the MUS_SIZE cap two lines later called `.slice` on an object —
every playlist using the `@` alias threw. And `Button.MakeEscape/MakeDefault` are real Python
wrapper methods (`GUIClasses.py:346–350`, 297 call sites upstream) that had no JS counterpart, so
`StartOpt.py:61`'s port threw a TypeError on every visit to the main menu's Options page; they are
now on the control, next to `setHotKey`, and `DemoEnd.js:66`'s `makeDefault()` stops being a
landmine.

`InventoryCommon`'s occupied-slot tooltip passed an integer StrRef straight into
`View.setTooltip` (which stringifies) while the resolving `setViewTooltip` wrapper — the port of
the Python binding's `PyObject_TypeCheck` branch, `GUIScript.cpp:1431–1447` — sat two lines above,
already used for the empty slots. One call site moved; the item name now shows instead of a number.

The three seam bugs were all "the engine asked and nobody supplied": the TLK loader probed
`dialog.tlk` then a hardcoded `lang/en_US/dialog.tlk` although `config.GameLanguagePath` exists
(`Interface.cpp:504–507`), which silently empties every string on a non-English install — it now
takes the configured path and logs an ERROR when neither path yields a TLK (upstream throws,
`:510–512`; the port degrades loudly instead of aborting the boot, rule 12). `TLKImporter.getString`
was missing upstream's whole `type & 2` sound branch (`:401–415`): the entry's sound now plays on
`SOUND`, `SPEECH` rides the persistent speech channel with `interrupt = !ALLOW_ZERO`, and
`Interface::strrefHandle` (`Interface.h:372`) exists again as a module-level holder in
`core/Interface.js` so `PlayMovie` can stop the one-shot before the movie audio starts
(`Interface.cpp:2133–2138`) — the seam that seam was already reading had no supplier. And
`GameData`'s `ScriptedAnimation` options never defined `audio`, `getPalette16` or `getDictionary`,
in either factory (`boot.js`'s GameData services and the actor-side VVC builder), so
`ScriptedAnimation.updateSound`'s `if (!this.audio) return` swallowed every VVC sound and
`setPalette` recoloured from an empty palette — which is why `Projectile::AddTrail`'s seven-gradient
trail (`Projectile.cpp:667`) drew uncoloured.

`SetupHP`'s kit rule closed the last HIGH. Upstream swaps the hpclass row name for the kit row when
`IsAnyEE && Kit && kitlist.2da CLASS == class` (`LUCommon.py:389–404`), plus the un-gated case where
the kit row is itself a `classes.2da` row (`:366–371`). The core `SetupHP` (the chargen-tail and
level-up path; the GUI path in `GUIScripts/LUCommon.js` already had it) had neither, so
`DWARVEN_DEFENDER` gained the fighter's d10 instead of `HPBARB`'s d12 forever. The kit lookup is an
engine-side twin of `GUICommon.GetKitIndex`/`GetKitRowName` (`core/CharGen.js getKitRow`) because
`core/` never imports `GUIScripts/`, and `IsAnyEE` — a game-type check upstream — is injected by
boot as `isAnyEE: gameType === "bg2ee"` (marked deviation: same law, one seam).

## Round 1650 — wave-10 MED batch 1: three GUI mechanisms that never ran, three silent losses

Six rows, all of the "the code is there but nothing reaches it" family — the shape that a
def-function census cannot catch.

`Slider` never painted its knob: the port kept the base class's old `drawImage` hook while
`View::Draw` calls `drawSelf` (`View.js:826–838` → `Slider.cpp:22–35`), so every CHU slider drew
its background and nothing else. `TextEdit::SetBackground(type)` was worse — it read
`this.services`, a bag no View or Control ever carries, so the background always resolved to
`null`; it now goes through the window manager's `getImageMgr` seam, the same one
`WindowManager::WinFrameEdge` uses for `gamedata->GetResourceHolder<ImageMgr>(ref)->GetSprite2D()`
(`TextEdit.cpp:131–138`), and says so at WARNING when the image is missing (rule 12 — upstream's
`if (mos)` guard is silent). The third was an invented host sink sitting _in front of_
`DisplayMessage::DisplayString`'s tail: `services.displayMessage` returned early, so
`target.overHead.SetText` (`DisplayMessage.cpp:229–231`) never ran on a host that supplied it. The
sink survives as an observation of the state upstream just wrote — hosts project, they never stand
in for the mechanism (rules 13/14) — and four older pins that had encoded the wrong order were
corrected, including `r1466-displaystring-routing.test.js`.

The three silent losses: `SaveGameAREExtractor` took a fresh stream per entry point and never
released it (`delete saveGameStream`, `SaveGameAREExtractor.cpp:69,127`), one handle per save;
`PosixFile`'s `openRW`/`openNew`/`close` returned `false` or dropped the whole buffered file with
no log when the host had no write seam — the exact shape of the incident that made browser saves
vanish — and now names the path at ERROR; and `SrcMgr`'s string list trusted the stream's count
(`strings.resize(size)`, `SrcMgr.cpp:33–43`), which in JS means a garbage dword allocates and walks
a multi-gigabyte array. The port clamps the count to what the stream can physically hold (8 bytes
per entry), stops at a `StreamError` read and logs the truncation — rule 21's provable-progress
argument, with the pin driving a `0x7fffffff` count through a 20-byte stream.

## Round 1651 — wave-10 MED batch 2: the dice, the dword, and two seams nobody filled

`RNG`'s no-argument constructor was a documented deviation (deterministic 5489 stream) and nothing
in the live boot ever called `seedInstance`, so every session played the same dice. The constructor
now hashes `time(NULL)` exactly like `RNG.cpp:19–35` (`seed = seed * 257 + byte` over the little-
endian `time_t`, in uint32 arithmetic — `Math.imul` is C's wrap), and determinism moved to where it
belongs: `scripts/test-env.mjs` pins seed 5489 once for the whole suite, so no test silently
depends on a global default again.

`EFFImporter` read `Parameter1` and `SavingThrowBonus` signed. Upstream they are `ieDword`
(`Effect.h:91,113`) and every consumer converts where it needs an int — `MaxParam1` does
`signed(fx.Parameter1)` (`EffectQueue.cpp:1971`), which this port already mirrors with `| 0`. A
signed reader made `if (fx->Parameter1 < 1)` (an _unsigned_ comparison, so "== 0") misbehave for
any value ≥ 0x80000000 and fed negative numbers into effect math that treats p1 as a raw dword. The
reader keeps the raw dword; the SPL/ITM/EFF pins moved with it.

The two dead seams: `buildPstOpcodes` was exported and never registered, so every PST-only handler
was unreachable — GemRB runs _every_ effect plugin's initializer for _every_ game, and the names
bind to opcode numbers only when the game's `effects.ids` carries them (`EffectQueue.cpp:34–48`,
`Globals::Init :108–118`), so registering all three unconditionally is the faithful shape. And
`ctx.onEveryoneDead` — the party-wipe hook `fxDeath` and `fx_stone_to_flesh` call — had no supplier
at all; boot now installs `GUIWORLD:DeathWindowPlot` (`FXOpcodes.cpp:1507–1509,4346–4349`).

`svc().circleSize` was the literal `1` with the comment "anims->GetCircleSize()", which made
`ValidTarget`'s TALK guard ("can't talk to bats and birds", `Actor.cpp:6245`) unreachable code. It
now reads the animation's row (`CharAnimations.cpp:235–239`), with `self` captured outside the
service literal so the getter sees the Actor rather than the literal.

## Round 1652 — wave-10 MED batch 3: the hotkeys that named functions nothing exported

`ActionsWindow.py` is written as a module of `Action*Pressed` defs (`:549–1250`) that reach the
`GemRB` globals, and `keymap.2da` binds them by that exact name — 35 rows in
`unhardcoded/shared/keymap.2da:16–54` (26 distinct functions) plus the two weapon-pickers
`ActionMeleePressed`/`ActionRangePressed`. The port had folded every one of them into the
`bindActionsWindow` closure, so `resolveGUIScriptFunction("ActionsWindow", "ActionStealthPressed")`
returned `undefined` and `runKeymapFunction` logged "no keymap consumer": every action-bar hotkey
(Guard, Turn Undead, Battle Song, Cast, Use Item, Dialog, Thieving, Stealth, Trap Detection,
Group Stop/Attack, Special Abilities, Equip Melee/Range, and the whole Spell/Weapon/Item slot
block) was dead. The closure's handler table is now published as `boundBar` and each def is a
one-line wrapper over it — the same split upstream has between module state and the window's
handlers — with an unbound-bar press logged (rule 12). The two weapon-pickers were not merely
unexported but unimplemented: they now issue upstream's own `ExecuteString` text
(`EquipMostDamagingMelee()` / `EquipRanged()`, `ActionsWindow.py:726–740` → `Actions.cpp:6718–6725`)
rather than re-deriving the equip law in the GUI.

The same round closed the console. `GUIScripts/Console.py`'s shorthands (`gps`, `sps`, `mta`,
`debug`, `cast`, `cc`, `ci`, `cv`, `ex`, `ev`) each resolve one `GemRB.*` binding, and the facade
`runGUIScript` hands an unbound module (`guiScriptSvc()`) carried only three of them — so every
ported BG2:EE console command hit `callSeam`'s "seam missing; command dropped" and the console was
inert. The facade now carries the bindings themselves: `getPlayerStat` (with the plugin gaining the
read half of the stat pair, `GetCreatureStat`/`StatIsASkill`, `GUIScript.cpp:186–221`),
`gameGetFirstSelectedPC`, `consoleWindowLog` → `setConsoleWindowLogLevel` (`Logging.cpp:58–69`),
`moveToArea`, `createCreature`, `checkVar`, `evaluateString` and `spellCast`. One deviation is
recorded at the seam: `Map::SpawnCreature` returns the new ScriptID upstream while the port's
`Map.spawnCreature` returns the spawn count, and the only consumer of that value in the tree is
PST's `Maze.py` (outside the BG2:EE target).

Third, the host lost its AI. `apps/game/main.js` ran a per-tick pass that commanded an attack
action through `generateActionDirect` for any hostile, non-party, script-less actor with a live
`LastAttacker`. GemRB has no idle-retaliation pass at all — creature decisions are the BCS scripts'
(`core/GameScript/*`) — so that was both an engine decision made in the host (rules 13/14) and a
per-tick `map.actors` scan with a string compile per triggered actor (rule 21). It is deleted, with
a pin that keeps `NIDSpecial3`/`LastAttacker` out of the host.

Finally a test-only correction: the equipment sub-row's page clamp is the _spell_-paging law
(`ActionsWindow.py:696–724` → `GetMemorizedSpellsCount(pc, Type, -1, 1)` →
`Spellbook::GetSpellInfoSize`), so a spell-less fighter's `Max` is 0 and the arrows cannot page.
`gui-spellbar` had pinned the port's earlier `TopIndex += 10` simplification; it now supplies the
count the clamp reads, which is what a caster's row would see.

## Round 1653 — wave-10 MED batch 4: the inventory window's three missing bindings

BG2:EE's inventory window was ported but three of its wirings were not, and all three are the
kind that only shows up when a player drags something. `bg2/GUIINV.py:41–52` binds the two
clothing-colour buttons (controls 62/63) to `PaperDoll.SelectPickerColor` and `:182–188` paints
their `COLGRAD` swatch from the _base_ colour stat; the port logged "clothing colour pickers are
unavailable" and left the buttons dead — while `selectPickerColor` itself had been ported and had
no caller anywhere. Both are bound now, the swatch included.

`InventoryCommon.py:214–245`'s four hover handlers existed only in Python, so dragging an item
over a slot never told the player whether it would fit. They are ported as
`mouseEnterSlot`/`mouseLeaveSlot`/`mouseEnterGround`/`mouseLeaveGround` and bound on the equipment
slots and the ground pile (`bg2/GUIINV.py:33–34,95–96`) through the engine's existing
`ControlAction.HoverBegin/HoverEnd` pair — the same seam `PortraitWindow` already uses.

The third is the one with teeth: `bg2/GUIINV.py:106` registers
`InventoryCommon.InventoryClosed` as the window's close hook, and the port registered nothing, so
closing the inventory with an item on the cursor left the item glued to the cursor forever. The
hook now runs the full upstream body (`InventoryCommon.py:32–43`): `LeaveContainer`
(`Interface::CloseCurrentContainer`, Interface.cpp:3482–3492 — the port already had the function,
just no caller), then the cursor item back into the inventory and on the ground if it does not
fit, then `TopWindowClosed`. Note the upstream ordering subtlety, preserved as written:
`CreateTopWinLoader` sets its own `TopWindowClosed` handler _after_ the selection handler, so
`InventoryClosed` becomes effective only after a focus pass re-registers it
(`GUICommonWindows.py:190–195`); `InventoryClosed` therefore calls `TopWindowClosed` itself, and
both orders close the window exactly once.

A tooling note, since it changed a line I had just written: `biome check --write --unsafe`
rewrites `x == 1` to `x === 1`, which silently inverted the new hover guards because
`isDraggingItem` returns a boolean in this port. The guards are plain truthiness now; the repo's
`check:fix` script only applies safe fixes, so this was a one-off from an explicit `--unsafe` run.

## Round 1654 — wave-10 MED batch 5: the spell row's three presses, and two dialogs that lied

Three of this batch's rows (GUISA-2/-3/-4) were already closed by r1652's ActionsWindow
work — the audit was written against the r1648 tree — so the round's job there was to _pin_
them: a spell button's right-click opens the memorised description
(`GUIMG.OpenMageSpellInfoWindow`, `ActionsWindow.py:1177–1207`), its shift-click runs the
spontaneous-cast arm (`:1074–1127`, still falling back to `SpellPressed` because
`PrepareSpontaneousCast` is not ported — upstream's own no-table arm), the arrows page by 10
clamped to `Max-10` and publish `TopIndex` (`:681–724`), and the four extra action levels
(`UAW_ALLMAGE`, `UAW_2DASPELLS`, `UAW_BOOK`, `UAW_SPELLS_DIRECT`) build a spell row and
publish its book mask as `Type` (`:503–536`). `actionLeftPressed`/`actionRightPressed` joined
the module-level exports for the same reason the rest of the `Action*Pressed` family did: that
is the name `SetActionIcon` resolves for an overflowing row.

GUISA-5: `openLevelUpWindow` never ran the pre-hide that `LevelUp.py:253–255` performs before
`SetupSkillsWindow` ("we autohide the skills and let SetupSkillsWindow show them if needbe").
`LUSkillsSelection`'s own redraw only hides rows it knows about, so a fighter levelling up on
BG2:EE saw four authored thief-skill rows whose +/- buttons had no actions bound. `HideSkills`
(`:279–292`) is now a small helper run for all four rows first — blank label, blank value, and
a disabled, imageless button pair.

GUISA-6: the "Abilities" dialog's Done rewrote `Inventory::EquippedHeader` on top of the
quick-slot binding. `DoneAbilitiesItemWindow` (`InventoryCommon.py:1032–1035`) does exactly one
thing — `SetupQuickItemSlot(pc, 0, slot, Ability)` — and the dialog is reachable from any item
with two or more extended headers, so the extra write silently switched an _equipped_ weapon's
active header from a UI window. Removed.

One piece of test infrastructure moved with this round: `mem-watchdog.test.js`'s "hog" no
longer produced a visible footprint on this machine. Its own `process.memoryUsage()` reported
330 MB while `ps rss` (the number the rule-22 enforcer scans) reported ~30 MB — macOS was
compressing the untouched, single-byte-filled pages, so the pin failed intermittently. The hog
now fills with `allocUnsafe` and re-touches one byte per 4 KiB page every 100 ms, which keeps
the footprint visible; the test is green again and it is still testing the real enforcer.

## Round 1655 — wave-10 MED batch 6: the engine clock is not the game clock

`GemRB.GetGameTime` returns **seconds**: `game->GameTime / core->Time.defaultTicksPerSec`
(GUIScript.cpp:4775–4782). The port's facade seam returned `game.gameTime` raw — the tick
counter — and two shared-script laws read it: `Clock.UpdateClock`'s hour face
(`(GetGameTime() % 7200) // 300`, Clock.py:46–49) and `GUICommon.SetGamedaysAndHourToken`'s
seven date tokens (GUICommon.py:115–131). Both were therefore 15× too large: the pause dial
pointed at the wrong hour of the day and a three-day game reported "45 days". The conversion
now lives where upstream puts it, at the binding: the GUIScript facade divides by
`defaultTicksPerSec`, the host's two `getGameTime` seams divide, and
`setGamedaysAndHourToken` takes the same seconds. The _internal_ fx/effect services keep
serving the raw tick count on purpose — their consumers (`EffectQueue` durations,
`Actor.Timers.checkHPTime`, the `GameTime` script variable) compare ticks, and that is what
`Game::GameTime` is. r1626's F7 pin had encoded the bug (its fixture called tick values
"seconds"), so it moved with the law.

The second half of the round is a seam that nothing supplied: `GUICommon.SelectAllOnPress`
is `GemRB.GameSelectPC(0, 1)` (GUICommon.py:92–94), and both call sites
(PortraitWindow.py:301's control 7, MenuWindow.py:106's IWD2 row) called an invented
`svc.selectAll?.()` that was absent from every services table — an optional-chained no-op, so
the BG2:EE portrait pane's Select All button did nothing at all. The engine capability was
already there (`Game.selectActor(null, true)` is `GameSelectPC(0, 1)`), so the port is now a
two-line function in GUICommon, and `gui-hud`'s pin asserts the real call instead of counting
a seam nothing calls.

## Round 1656 — wave-10 MED batch 7: the engine facade owns the shared-script seams

The wave-10 row W10-GUISC3-5 named a class of bug that no single grep finds: the shared
window scripts (`GUICommonWindows`, `Clock`, `MenuWindow`, `MessageWindow`) read the
GemRB module through `svc` with optional calls (`svc.gameSelectPC?.(…)`), so a missing
seam is not an error — it is silence. With a host table attached (`apps/game/gui-window.js`)
everything worked; a headless boot, a harness, or any test that runs a script through
`runGUIScript` did nothing at the same call sites and read `undefined` where the oracle
reads a boolean. `boot.js`'s own `dialogGuiSvc()` supplied four of those seams and no
game-family flags.

The fix is at the same altitude upstream puts it: the GUIScript bindings
(`plugins/GUIScript/GUIScript.cpp`) are what the Python scripts call, so the port's facade
literal is the place those functions live. It now carries `gameSelectPC`
(:5833–5849), `gameSelectPCSingle` (:5897–5904), `gameIsPCSelected` (:5867–5878),
`actOnPC` (:6013–6027), `gameControlSetScreenFlags` (:3164–3171), `getPartySize`
(:4837–4848), the module-level `UpdatePortraitWindow` / `Container.CloseContainerWindow`
that `SelectionChanged` calls (GUICommonWindows.py:350–359), `InventoryCommon.OnDropItemToPC`
(:161–171) and `getWindowPack` (GUICommon.py:21–71, resolved by whoever owns the CHU pack
and published through `guiHooks.windowPack`).

The GameCheck flags are the interesting half. Upstream there is one shape — the
`GameCheck.IsIWD2()`/`IsBG2OrEE()` functions over `GemRB.GameType` (GameCheck.py:13–78) —
but the port's scripts read the same answers two ways: through the ported functions in
some modules and as plain `svc.isIWD2`/`svc.isBG2OrEE` fields in others
(`Clock.js:30`, `MenuWindow.js:199`). Both now come from the ported GameCheck functions
over one probe, so they cannot drift. Two details were law, not taste:
`GameCheck.IsTOB` (:65–66) is `HasResource("worldm25") and GetVar("oldgame") == 0`, and
`GemRB.GetVar` returns `None` for an unset variable — so the probe must use the raw
dictionary getter, because the facade's numeric `getVar` maps unset to 0 and every boot
would then claim Throne of Bhaal. And it is evaluated per call rather than frozen with the
install-level flags, since `oldgame` is set by `Start.py` during boot.

`MessageWindow.mwBG` moved with it: the oracle's `MWinBG(size, pack=None)` falls back to
`GUICommon.GetWindowPack()` (MessageWindow.py:88–90) while the port read only `svc.pack`,
so a pane bound without a pack logged "unexpected window pack" and drew no background.
The pack now resolves the same way the oracle does.

Pinned by `packages/engine/test/r1656-wave10-guisc3-5.test.js`: the seam list on a
headless boot, the flag values against the GameCheck law, a real select/toggle/select-single
against two fake party members, `ActOnPC`'s dispatch into `GameControl.performActionOn`,
`GameControlSetScreenFlags` flipping the live screen bit, and both module-level refreshes
being safe before any window binds.

## Round 1657 — wave-10 MED batch 8: a terminal promise chain, the farsight map, and two pins that could not fail

Three findings, three different failure classes.

**A rejected chain is terminal.** `displayScriptString` serialises the asynchronous TLK
prefetch through `scriptTextQueue = scriptTextQueue.then(async () => …)`, because the string
text arrives through a platform seam while upstream's `DisplayStringCore`
(Interface.cpp:1353–1372) is a plain synchronous call. The prefetch already caught its own
rejection, but the display limb did not: anything thrown inside `displayStringCore` — a sender
without a `Type`, a decode failure, a bad area — rejected the queue, and a rejected promise
stays rejected. Every later script string and overhead float was dropped for the rest of the
session, silently (an unhandled rejection is not a console-visible engine log). The chain now
carries a `.catch` that logs the strref (rule 12) and, crucially, returns a _resolved_ promise,
so the queue re-arms. That is the JS-only shape of a bug the C++ engine could not have: there
is no "the interpreter is still fine" fallback when the continuation itself dies.

**The farsight map was the journal map.** `GUIMA.showMap` (the `Farsight`/`ShowMap` window)
bound the map control's `ShowMapNotes` dictionary variable to `VIEW_NOTES` (1), but
`GUIMA.py:51` binds `IE_GUI_MAP_REVEAL_MAP` (3); only `InitMapWindow` (:87–89) uses
`VIEW_NOTES`. `MapControl` branches on that value: reveal mode is the one that casts
(`IE_CURSOR_CAST`, MapControl.cpp:279–291) and whose press reveals the clicked cell
(:311–317), while view-notes mode fills the linked label with note text and recenters. So the
farsee window looked right and behaved like the journal map. That is the wave's recurring
shape: the control _renders_, the mode decides the law.

**Two pins that could not fail.** W10-GUISB-2/-3 named a real missing method
(`GButton.MakeDefault/MakeEscape`) that r1649 already ported onto `Button`
(GUIClasses.py:346–350), but the wave-9 pins for `StartOpt.onLoad` and `DemoEnd.onLoad` drove
_mocks that defined `makeEscape`/`makeDefault` themselves_ and asserted the mock's own flag.
A pin that supplies the very method it is checking passes forever, including after the real
method is deleted. Both mocks now attach `Button.prototype.makeEscape/makeDefault` and record
only `SetHotKey`, so the pins exercise the ported code path
(`StartOpt.py:61`, `DemoEnd.py:24`).

**W10-GUISB-6 is disproven.** The row read the missing `DisplayHelpMouseScrollingSpeed`
callback as "`SetMouseScrollSpeed` never runs and the engine keeps its boot value". But the
callback is not where the effect lives: `optSlider` always installs a `ValueChange` action that
calls `svc.setOption` (GUIOPTControls.js:47–50), and the options write lands in
`setGameplayOption`, which stores `speed * 2` — exactly `Interface::SetMouseScrollSpeed`
(Interface.cpp:3541–3547). Upstream's handler only adds the OPTHELP label, and that strref
(18018) is the slider's own help text, already shown by `bindHelp`. Pinned end-to-end: moving
slider 2 writes the option and `getMouseScrollSpeed()` follows, so the ported UI already has
the behaviour the row claimed was missing.

## Round 1658 — wave-10 MED batch 9: "Save and Quit" reads the right dictionary

`QuitAfterSave` is a GUI variable. GUIOPT's quit dialog arms it with `GemRB.SetVar`
(GUIOPT.py:461) and `CloseSaveWindow` reads it back with `GemRB.GetVar` (GUISAVE.py:315) —
one store, the GUI dictionary that the facade keeps. The port armed the right one and read the
wrong one: `svc.getGameVar("QuitAfterSave")` is `Game::GetGlobal` (the GAM/script variable
space), which never sees a GUI write, so the flag was always false and the session never quit.
The close handler now reads `gs.getVar` and, when armed, does what upstream does at
`GUISAVE.py:316–317`: `QuitGame()` then `SetNextScript("Start")` — previously it called a host
hook instead.

The second half of the same path was worse than the ledger said. `SaveGamePress`
(GUIOPT.py:459–464) is `CloseQuitMsgWindow(); SetVar("QuitAfterSave", 1); GUISAVE.OpenSaveWindow()`,
and the port replaced the third call with `svc.onSave?.()` — a seam only the web host's table
supplies, absent from the engine facade. Headless, that made the whole "save then quit" flow a
no-op: the flag was never armed because the code that arms it was never reached. The dialog now
opens GUISAVE itself, which is also what makes the close half reachable at all.

The pin walks the chain rather than the pieces: quit dialog (real window, control 0 enabled
because a game exists — GUIOPT.py:492–495) → Save → flag armed → the GUISAVE window's `Closed`
event → `QuitGame` + `SetNextScript("Start")`, plus a plain save (flag zeroed by
`OpenSaveMsgWindow`, GUIOPT.py:450–452) that must not quit. Two of the three assertions fail on
the pre-round code for two different reasons, which is the shape this wave keeps finding: a
correct write paired with a read from the wrong store, and a host callback standing where the
engine module belongs (rule 13).

## Round 1659 — wave-10 MED batch 10: the options page's buttons are engine code

The options page is the ported `GUIOPT` window, mounted by the host and painted through the
engine's own window manager — but its Load Game / Save Game / Quit Game buttons called
`svc.onLoad` / `svc.onSave` / `svc.onQuit`, three seams only `apps/game` supplied, which opened
browser DOM dialogs and, for quit, reloaded the page. The engine modules those buttons are
supposed to drive (`GUILOAD`, `GUISAVE`, `QuitGame`) were already ported and registered.

All three bindings are upstream code, not host conveniences:

- `LoadGamePress` is `GemRB.SetNextScript("GUILOAD")` (GUIOPT.py:454–456). `SetNextScript`
  raises `QF_CHANGESCRIPT` (Interface.cpp:4238–4242) and the flag pump loads the script and runs
  its `OnLoad` (:889–893) — the port already had that machinery, so the button is one call.
- `OpenSaveMsgWindow` clears `QuitAfterSave` and opens GUISAVE itself (:450–453).
- `QuitGamePress` (:466–476) has two arms the port never had: with `AskAndExit` armed — set by
  `Interface::AskAndExit` on the _second_ quit request (:1988–2007) — it is `GemRB.Quit`;
  otherwise it closes the dialog and the top window, quits the session and hands over to Start.

With the engine path in place, the host's three seams and their `main.js` entries are gone
(rule 13: port the mechanism → make it the visible path → delete the stand-in). What stays on
the host side is what is genuinely platform-specific: the slot-level `onLoadGame` (it reads
browser storage) and `saveConfig`.

The pins cover each handler's dispatch, including both `QuitGamePress` arms and the enabled/
disabled state the quit dialog applies to its Save button while no game exists. The real-data
GUIOPT test that used to assert "pressing 5 and 6 called the host hooks" now asserts that Load
sets the next script and that Save reaches GUISAVE (which its GUIOPT-only loader refuses, with a
log line — rule 12 — rather than a throw).

## Round 1660 — wave-10 MED batch 11: the options pages keep their per-game branches

`GUIOPT`'s three pages had all been flattened onto the BG2/EE arm, which is invisible on the
project's current target and wrong everywhere else. Upstream dispatches on `GameCheck`:

- Gameplay (GUIOPT.py:319–327): `Heal Party on Rest` is the BG2/EE rest behaviour; IWD1/IWD2
  bind `Maximum HP` on the same control 50 with its own buddy (49) and strrefs
  (17378/15136). The Hotkey page button (51) is bound only for BG2/EE.
- Autopause (:399–409): seven rows are shared; IWD1/IWD2 add enemy (30/31), trap (26/28),
  spell (36/37) and a _different_ centre checkbox (33/34), and the non-IWD windows that still
  carry control 26 bind the enemy row at 26/27. The BG2/EE spell (31/33), trap (34/30) and
  centre (37/36) rows were being bound unconditionally — so on IWD two controls carried two
  different meanings and the IWD rows did not exist at all.
- Video (:165–168): IWD1/IWD2 additionally carry `TranslucentBlt` (56/52) and `StaticAnims`
  (57/54).

The pins drive each page with a synthetic window per game family and assert the rows that only
one family binds (`26` is the trap button on IWD and the enemy button elsewhere, which makes it
the cleanest discriminator; `28` is never bound outside the IWD arm). BG2:EE — the current
completeness target — binds exactly what it bound before, and the real-data GUIOPT test now
passes `gameType` so it reaches that same arm through the `GameCheck` functions instead of
falling through to a default.

## Round 1661 — wave-10 MED batch 12: the save window's control table is per-game state

`GUISAVE.py` does not have one save-window layout; it has three, chosen at open time
(`:26–29` declares `num_rows`/`ctrl_offset`/`strs`, `:41–48` sets them for IWD2 and PST). The
port had collapsed that into module constants — `ROWS = 4`, the BG2 offsets, the BG2 strrefs —
so every non-BG2 game bound controls its CHU does not carry: IWD2's save list is five rows at
55/60 with its cancel at 22 and 21×21 portraits, PST's is 14/18 with the delete dialog at 3 and
its own six strrefs. Nothing failed loudly, because `getControl(id)` returning a control that
exists but means something else is not an error.

The table is data now (`saveLayout(svc)`), threaded through `bindSaveWindow`, the confirm dialog
and the delete dialog, and the row count drives the row loop, the scrollbar's `top()` and the
`ScrollBarPress` refresh. `GetSaveTime` came with it, because the same module owns it and it
dispatches on the same GameCheck: BG2/EE prefix the `str_chapter` name for the CHAPTER variable,
BG1 builds `GetString(16202 + GetToken("CHAPTER0")) + ". " + date`, everything else shows the
plain date.

Deliberately not claimed: the row also mentions `sav_version` 22 for IWD2. The layout carries it
now, but the GAM writer only serializes BG2/TOB/PST (`GAMImporter.putGame` refuses the rest), and
IWD2 GAM writing is scheduled after BG2:EE completeness. The archive entry says so instead of
implying the whole chain works.

## Round 1662 — wave-10 MED batch 13: the female talk table exists, so it must be opened

`Interface::GetString` sends any strref with the ALTREF bit to `strings2` (Interface.cpp:1366–1371)
and GemRB opens that second table during `Setup` (:518–538) whenever
`strings->HasAltTLK()` — which is not a data-table probe but one line of the TLK header:
`return Language;` (TLKImporter.cpp:426–430), i.e. "the language id is not 0". Every localised
install therefore has a `dialogf.tlk`, and English has none. The port had wired only
`getStringFrom` into every GetString seam, so `strings2` was null and an ALTREF strref went to
the main table _unmasked_ (`TLKImporter::GetString` seeks `18 + strref*26`) — not "male text
instead of female text" but a missing entry, i.e. empty text. The comment that justified it
("BG2:EE ships a single dialog.tlk") was simply wrong about the shipped SKUs.

The string cache now probes `dialogf.tlk` at the same two paths the main table uses, under the
same language-id predicate, and on a miss logs upstream's two ERRORs and keeps the main table
(Interface.cpp:524–529). boot wires that as `strings2` into the facade's `getString`, the
canonical `setGetStringSeams` store and `CreateString`, so the ALTREF branch is live everywhere.

The pin needed one fixture change: `buildTlk` now takes a `language` argument, because the
header's language id _is_ the HasAltTLK predicate and a fixture that always wrote 0 could only
ever test the English path. It asserts the three cases — localised opens and routes, English
never probes, a missing file logs both ERRORs — plus a booted engine whose filesystem proves
`dialogf.tlk` is opened during Setup.

## Round 1663 — wave-10 MED batch 14: the difficulty level has to cross the service seam

`CFGCache.gameDifficulty` is the one difficulty fact upstream reads at four places — the PC
chunk gate in `Actor::CanGetChunked` (Actor.cpp:4291), the disintegrate loot wipe in
`Actor::CheckOnDeath` (:5803), the `LS_STATS` learning gate in `Actor::LearnSpell` (:6425) and
the XP bonus in `Actor::AddExperience` (:8175) — and all of them are fed by
`UpdateActorConfig` (:1623), which re-clamps the level and caches the `difflvls.2da` mod trio.
The port's `Actor.svc()` literal carried the trio but not the level, so three of those four
sites read `undefined` and fell through their own `?? 3 /* Core */` default: PCs chunked at
every difficulty, disintegration wiped DESTRUCTIBLE gear even on Core, and `AddExperience`
asked `GetDifficultyMod(1, undefined)` — `difflvls.2da` row 1 never applied. (The fourth site,
`LearnSpell`, reads `game.difficulty` directly and was already correct; that split is what hid
the bug.)

The fix follows the existing seam law rather than inventing one: `svc()` gains the key. It is
published as a **getter** over the module static, not as a spread snapshot like the trio,
because `UpdateActorConfig` runs after the memoised `svc()` layer has been built (boot's
`refreshActorConfig` calls it on `LoadGame`, Interface.cpp:2583) and the memo cache keys on the
injected `services` object, which a difficulty change does not touch. Upstream's own reads are
live static reads, so a live getter is the faithful shape. Both `?? 3` fallbacks are deleted:
they turned a missing seam into a plausible value, which is exactly how this survived a
wave-10 file-by-file audit.

The pin (`packages/engine/test/r1663-wave10-scr1-difficulty.test.js`, 5 tests) deliberately
does **not** stub `svc()` — the pre-existing r1553 `CheckOnDeath` test does, and that stub is
why the dead key was invisible. It asserts the live key against `CFGCache`, the
slider/Nightmare/Story-Mode mapping through `UpdateActorConfig`, `CanGetChunked` for all five
levels, the disintegration arm at Core/Hard/Insane, and `AddExperience` passing the real level
to `GetDifficultyMod` (Hard +50 % ⇒ 1500 XP). All five fail with the getter removed.

## Round 1664 — wave-10 MED batch 15: GemRB's own override dir is why BG2:EE has a slot matrix

`Interface::InitItemTypes` (Interface.cpp:2676–2701) turns `itemtype.2da` into the per-item-type
slot bitmask, and on BG2:EE the table it reads is GemRB's own: `Interface::InitializeSearchPath`
mounts `GemRBOverridePath/override/<GameType>` and `override/shared` **above** the game files
(Interface.cpp:347–360, i.e. before `Data`, the CD paths and `chitin.key`), and GemRB ships
`gemrb/override/bg2ee/itemtype.2da` — 39 named rows × HELMET…POTION. BG2:EE's own file under that
name is a different table entirely (TAKESOUND/DROPSOUND/SLOT, 74 numeric rows), which is why
`ItemTypes` is 39 upstream, not 74. The port had no override mount, noticed the mismatch and
invented a row-index merge of the vendored classic matrix, forcing every EE-only row to mask
`0`. That is a table the engine never builds: it kept `ItemTypes` at 74 and bestowed invented
values on rows upstream never reads.

The fix is the missing mount, not a better merge: `scripts/vendor-override.mjs` vendors
`gemrb/override/{bg2ee,bg2,shared}` as `packages/engine/src/data/override/`, `createGameSources`
passes them to `initializeSearchPath` by the **detected** game type (rule 15 — `override/bg2`
must not shadow BG2:EE files), and boot's fix-up is deleted. The pre-existing deviation that
mounts all three unhardcoded sets whatever the type stays exactly as it was (it is now mounted
explicitly after the search path, same order, same lowest priority) — this round did not touch
that seam; an earlier attempt to make it type-dependent broke the classic demo's combat feedback
and was backed out.

Real BG2:EE data proves the shadowing end to end: the resolved `ITEMTYPE` is HELMET…POTION × 39.
Type-relevant behaviour for real items is unchanged (rows 0–38 are the same matrix; five EE items
use types 45/51/72, which are past the matrix on both the old and the new code), so the only
observable difference is the one the audit reported: `ItemTypes` now matches the oracle. The
real-data test skips without `GRB_TEST_EE=1`, and the classic-demo gate still reports its two
pre-existing failures (verified by re-running those two files at HEAD).

## Round 1665 — wave-10 MED batch 16: an ingame load is a quit plus a deferred load

GUILOAD's `LoadGamePress` (GUILOAD.py:135–151) reads like one straight-line load, which is how
the port implemented it: the confirmation's Load button called the load seam, which loaded and
entered the game. Upstream has two halves. When a game is running (`GemRB.GetView("GC")`), the
button is `AbandonGame` (:112–114): `GemRB.QuitGame()` — literally `core->QuitFlag = QF_QUITGAME`,
GUIScript.cpp:377–381, so the actual teardown happens in `HandleFlags` (Interface.cpp:819–838) —
followed by `GemRB.SetTimer(lambda: LoadGamePress(btn), 0, 0)`, the deferral the engine documents
as "the game won't be loaded before the current GUIScript function returns" (GUIScript.cpp:307).
Loading inline meant the old campaign's area, actors and windows were still alive while the
restored one was published on top of them.

The second half is what `LoadGamePress` does _after_ `GemRB.LoadGame`: `LoadScreen.StartLoadScreen()`,
`GemRB.EnterGame()` (HandleFlags closes the load screen's windows, :355–359) and
`GemRB.HardEndPL()`; IWD1 instead only sets the `PartyFormation` script. The port had the enter
but neither the load screen nor the music hard-end on this path — and its own `quickLoadPressed`
did start the load screen, so the module contradicted itself. Those three calls are now in place;
`startLoadScreen` joins `hardEndPL` on the runtime facade as the GUIScript module call it is
upstream (dispatch through `runGUIScript`, the same seam `Game::LoadMap` uses, Game.cpp:869–872).

The deferred callback cannot await, so a rejected load is logged where it would otherwise become
an unhandled rejection (rule 12). Pins: a new `r1665-wave10-guisb8-loadpress.test.js` (5) asserts
the ordered call list `quit → load → startLoadScreen → enterGame → hardEndPL`, that the return key
takes the same path, that a non-ingame load has no confirmation and no quit, that a missing
`quitGame` seam is reported, and that the row binding still works; the pre-existing `gui-load.test.js`
confirmation case was updated from "loads inline" to "quits, then loads on the next timer sweep",
and the real BG2:EE save-pipeline test now drives a frame (its load starts on the timer sweep, as
`Interface::Main` orders `updateTimers` before `HandleFlags`).

## Round 1666 — wave-10 MED batch 17: the store's container button and OpenBag

GUISTORE's container support was half-wired: `InitStoreShoppingWindow` set control 50 to
`NO_IMAGE|LOCKED` once (GUISTORE.py:401–405 wants DISABLED + text 24892 + a `CloseBag` press) and
the redraw that follows every change never touched it again — upstream makes the button live
exactly while a container is open, with text 37452, ENABLED and NO_IMAGE _cleared_ (:1264–1272).
So the one control that tells the player "you are inside a bag" and closes it was invisible and
dead, and `OpenBag` (:1136–1170) had no port at all: the right column's double press was
`setAction(DoubleClick, null)`, leaving a container in the PC's pack unopenable from the store and
a container row's take amount unsettable.

The port now carries the whole law. `openBag` keeps upstream's three cases in upstream order: a
container already open → `OpenItemAmountWindow(…, STORE_BAG)` for that row (nested containers are
not openable in BG2, so the double press means "how many"); an open inventory pane → nothing; else
the double-pressed pack item becomes the righthand store after the four shopping indices are
reset. `closeBag` resets the same four indices, unselects the container rows and closes the
righthand store; `unselectBag` clears the container column's selection (upstream flips store flags
through `ChangeStoreItem`, the port keeps selection in its own map — same law, different store).

Two details were deliberately not simplified. `ITM_F_CONTAINER` is not a bit of the ITM flags
word: `GemRB.GetItem` computes `Function` as `CheckItemType(SLOT_BAG)` **and** the existence of the
item's `.sto` (GUIScript.cpp:9199–9204), and the comment there says the existence check is what
keeps PST's eye items — same item type as bags — from being treated as containers. And the
temples carve-out is real: `StoreType == 3` binds neither `SelectSell` nor `OpenBag`
(GUISTORE.py:360–363), so the test pins that a temple's right column opens nothing.

The three seams the law needs are host-supplied (`storeExists`, `loadRighthandStore`,
`closeRighthandStore`) because in this port the righthand store IS the bag pane: the host opens a
container through its existing `onOpenBag` path and closes it with `onStoreClose`. Both new
missing-seam paths log (rule 12) instead of quietly doing nothing.

## Round 1667 — wave-10 MED batch 18: FindPath allocates nothing per search

`findPath` is the engine's hottest allocation site: every request built a fresh
`BucketPriorityQueue` (which itself reserves a chunk pool for `cells + 3*min(cells,208000)`
slots) plus three typed arrays the size of the map, filled the distance array with `0xffffffff`
and threw all of it away — ~1.6 MB discarded per request on a 160×160 map. Upstream allocates
none of that: FindPath's scratch storage is a per-thread `SearchState` kept across calls
(PathFinder.cpp:101–131), resized only when the map changes (:350–366), with the open set merely
`Clear()`ed, and — the part that makes it cheap — a `genOf[]` generation stamp per cell plus a
per-call `searchGen`, so a cell whose stamp is stale reads as its default instead of being
cleared. That replaced three memsets with one integer bump, and the oracle documents the wrap
case explicitly: when the counter wraps to 0 the stamps must be zeroed, or stale stamps
masquerade as current (:370–376).

The port now mirrors that shape. One module-scope `searchState` holds the queue, the three
per-cell arrays and a fourth for the stamps; `findPath` resizes only on a map-size change, calls
the queue's own generation-stamped `Clear()`, bumps the generation (zeroing the stamps on wrap),
and reads every cell through the stamp — closed/open, distance and the A*-fallback's visited
test all follow :437–439, :488–500 and :544–548. JS has no worker threads inside the engine, so
one object rather than a thread-local one is the faithful translation; the property that matters
is preserved: no allocation and no clear on the hot path.

`getSearchState()` is exported deliberately. Upstream has that accessor for compiler reasons (a
thread-local reached through an out-of-line function resolves its address once per search); the
port keeps it as the seam that lets the pin observe what the audit complained about — that two
searches on the same map reuse the very same arrays. The four pins also cover the generation
wrap, the map-size resize, and the property that makes the stamp safe: poison every array under
a stale stamp and the search must return the identical route, because nothing stale is readable.

## Round 1668 — wave-10 MED batches 19: the scheduler's snapshot rules, and one traversability builder

`PathFinderScheduler::Sync`'s step 4 is three different rules, and the port had collapsed all three
into "clear every snapshot and rebuild everything": (4.1) the traversability data is re-taken only
for maps whose cache changed — upstream bumps a snapshot version instead of copying, so the next
claimant re-takes it once for everyone and every other claim costs a refcount; (4.2) tileprops and
actors are rebuilt for _every_ map on any request-bearing frame, which the oracle calls "the
expensive half of this step" and is deliberate, because a worker must see the world as it is at
dispatch time; (4.3) maps that no longer exist lose their snapshot. Step 0 also matters: the
scheduler drives each map's `UpdateTraversabilityCache()` itself (:470–482). The port did not call
it at all — it re-walked the actors instead.

That walker is the second half of this round. `buildTraversabilitySnapshot` re-implemented the
token law that `TraversabilityCache::Update` already maintains, and had drifted in three places the
audit named: it omitted the spare "dumpster" cell `ValidateTraversabilityCacheSize` appends for OOB
indexing (:322–332), it fell back to `circleSize` when `getSizeCategory()` was missing where the
cache calls it unconditionally, and it asked the actors for alive/bumpable itself instead of
reading the cache's flags. Two hand-written copies of one law always drift; the fix is not to
reconcile them but to delete one. The scheduler now publishes a **copy** of
`TraversabilityCache::Data_t` (a copy because the cache keeps mutating its own buffer in place),
and takes it only when step 0 said that map's cache changed.

The old `batch68` test compared the cache against the walker — a check that passes by construction
once the walker is deleted. It now spells the token law out itself (live actor → +1 bumpable token,
+15 solid, dead → nothing, over `computeActorFootprint`), so the cache is checked against the law
rather than against another copy of itself, plus the `+1` cell. The new pin covers the four
observable halves: step 0 runs once per request-bearing frame and not on quiet ones; terrain and
actors are fresh objects every frame while an unchanged grid keeps its identity; a changed cache
re-takes it; and a grid is byte-identical to the cache's data yet cannot be aliased to it.

## Round 1669 — wave-10 MED batch 20: TileProps has one representation, and the packer lives in the importer

`core/TileProps.h:42–127` is a small class: `propPtr` (a packed 32-bit buffer), `size`, and the
`propImage` it came from. Terrain is _one_ image whose channels are the four quarry maps — R =
searchmap/passability, G = material (the raw SR index), B = elevation, A = lighting
(`TileProps.cpp:20–25`) — written through `SetTileProp`/`PaintSearchMap` and read through
`QueryTileProp`/`QuerySearchMap`/`Query{Material,Elevation,Lighting}`. The port had grown a
second representation on top of that: `#initDecoded` took four plane arrays, a
`searchMap`/`material`/`elevation`/`lighting` getter+setter pair unpacked and repacked the buffer
on every read and write, and a `_palette` field let a decoded object smuggle in a lightmap
palette that upstream reads only from `propImage->GetPalette()` (`TileProps.cpp:113–122`). The
constructor duck-typed between a sprite and that object.

The reason this mattered beyond tidiness: every consumer could pick a different view of the same
bytes, and two did — `Map` packed a decoded grid inside its own constructor, and the pathfinder
scheduler unpacked the searchmap channel into a fresh `Uint8Array` for every snapshot it took.
Neither is what upstream does, and the redundant unpack was on the per-request path.

So the layer is deleted rather than reconciled. `TileProps` keeps upstream's only ctor
(`TileProps.h:76`) and refuses a plain object with a logged warning; `QueryLighting` resolves
through `propImage` alone; `OwningTileProps::CopyFrom` no longer resets a palette field that does
not exist. The packing moved to the function upstream packs in: `AREImporter::MakeTileProps`
(`AREImporter.cpp:192–269`) is now `makeTileProps()` in
`packages/engine/src/plugins/AREImporter/AREImporter.js`, sizing the buffer from the WED's tile
extent and leaving `TileProps::default*` in the cells a cropped SR/HT/LM does not cover
(`:236–247`). `importArea` hands the built props to `Map` (`Map.cpp:187–191`), so `Map` no longer
assembles terrain at all.

One recorded deviation, at the thinnest seam: upstream packs the pixels while it reads the three
bitmaps through `VideoDriver->CreateSprite` + the sprite iterator's `WriteRGBA` (`:222–267`); the
port has no packed-format sprite writer, so the channels are decoded first (`parseSearchmap`,
Searchmap.js) and packed through the upstream buffer API (`OwningTileProps::MakeEmpty` +
`TileProps::SetTileProp`). Only the _source_ of the channel values differs — the product is the
packed buffer, and the pin checks the packed bytes against the four maps cell by cell.

Pathfinder side: `PathFinderScheduler.cpp:657` publishes
`make_shared<const OwningTileProps>(CopyFrom(map->tileProps))`, so the snapshot's terrain half is
now exactly that copy, flattened to `{width, height, props}` only because a worker message has to
carry bytes, and rebuilt worker-side with `OwningTileProps::MakeEmpty` (`TileProps.cpp:182–185`).
Both sides of the worker boundary hold the same representation — previously the worker
constructed a `TileProps` from a decoded grid, i.e. the very layer being deleted.

Tests changed shape rather than intent: `test/helpers/tileprops.js` packs channels with
`makeTileProps` and rewrites cells with `fillSearchMap`/`readSearchMap`, so no test can hand a map
a decoded grid either. Pin: `r1669-wave10-world6-tileprops.test.js` (5 cases — no accessors, no
decoded ctor, the R/G/B/A packing + defaults, a map reading only packed props, and the snapshot
copy staying independent of the live map).

## Round 1670 — wave-10 MED batch 21: BG1/IWD2 mage chargen is two passes, not two modes

`GUIScripts/LUSpellSelection.py` runs a spell picker whose mode depends on _where_ it is, not on
`(game, chargen)`: `OpenSpellsWindow` always builds the learnable list per level (:186–192, "dump
all the spells we already know"), and `SpellsDonePress` (:246–305) learns the current page, walks
to the next level that still has picks (`for i in range (SpellLevel+1, 9)`, :270–286) and only
after every pick is spent — and only for BG1 or an IWD2 wizard in chargen — flips
`Memorization = 1`, sets `SpellsSelectPointsLeft[0] = 1 + BonusPoints[0]` and calls
`ShowKnownSpells()` (:288–305). That last call re-lists the _whole_ level-1 set (:331–336), and
`MemorizePress` stores `HasSpell(...) + 1` (:412) so a spell the actor never learned simply
memorises nothing when Done skips the 0 (:253–256).

The port had turned that sequence into a single choice made when the window opened: a `memoMode`
flag that, for BG1/IWD2 chargen, listed the spells _already known_ for the entire session. A
chargen mage therefore never learned anything and never reached the memorisation pass — the whole
point of the sequence. BG2:EE was unaffected, which is why this was a MED row rather than a HIGH.

Porting the sequence rather than the flag is a small amount of code and a large amount of law: the
pages are learn pages again, `startMemorization()` builds the memorisation page from the full
level-1 list with `points = 1 + bonus` (the same `BonusPoints` the extra specialist pick fills,
:181–185 — including the `not IWD2 or SpellBookType == IE_IWD2_SPELL_WIZARD` clause the port had
dropped), and `ShowSpells` leaves the title to `ShowKnownSpells` on that page (:336–338).

Two details worth recording because they look like bugs and are not. `ShowKnownSpells` disables
the buttons whose spell was not picked to learn (:343–348), but the `ShowSelectedSpells` call at
its end (:549–565) immediately re-marks every button by school, so the disable has no lasting
effect and an unknown spell can be picked for memorisation — it then memorises nothing. The port
keeps that behaviour (marking by school, no extra gate) and the pin asserts the skip instead of
inventing a gate. Second, the memorisation page is level 1 (`SpellLevel = 0`) even for a higher
level character that just learned level-2 spells; the port follows that too.

Pins: `r1670-wave10-guisa18-spellmemo.test.js` (learn-then-memorise, BG2:EE closes after the learn
pass, `1 + BonusPoints` for a specialist, no memorisation while a pick is outstanding) and the
re-written `r1624` G3, which had been pinning the masked behaviour.

## Round 1671 — wave-10 MED batch 22: the PNG importer is an ImageMgr again

`plugins/PNGImporter/PNGImporter.cpp` has always been an `ImageMgr`: `Import` (:66–123) checks the
eight-byte signature and the IHDR, asks libpng for the three transforms the importer depends on
(tRNS→alpha for non-palette images, strip 16 → 8, filler alpha for RGB) and records the size and
`hasPalette`; `GetSprite2D` (:125–175) inflates the IDAT stream, unfilters the scanlines and
returns an 8-bit index buffer for a palette image or a 32-bit buffer with the red channel in the
low byte; `GetPalette` (:177–202) builds a Palette from PLTE + tRNS, cycles it to the requested
count and returns 0 when a single tRNS entry is present (the palette colorkey, which
`Sky`-style callers use for colorkeyed blits). The port had grown only an encoder — enough for the
character-export path, but with no decoder the class could not be registered for
`IE_PNG_CLASS_ID` 0x040b (:198–202), so `IsAvailable(IE_PNG_CLASS_ID)` was permanently false and
the character-portrait directory never offered `.png` (`Interface.cpp:2276–2281`).

The decoder is now ported method for method. zlib stays injected: `decodePng` takes
`compression.inflateSync` from the same `CompressionService` contract PVRZImporter and the BIF
readers already use, so the engine implements no decompressor and a native host can pass its own.
What libpng did for free is explicit here and each piece is pinned: the five scanline filters
(spec 9), Adam7 interlace (all seven passes with their strides), bit depths 1/2/4/8/16, colour
types 0/2/3/4/6, `png_set_strip_16` (take the high byte), `png_set_filler` (RGB gains alpha 0xff),
`png_set_tRNS_to_alpha` (the keyed colour becomes alpha 0) and palette indices that are unpacked
from sub-byte depths but _not_ scaled — libpng gives 8-bit indices for a paletted image, and the
sprite keeps them as palette positions.

Two upstream details are preserved rather than tidied. `GetPalette` reports a colorkey of **0**
whenever tRNS has exactly one entry (`:195–200`), not the value of that entry: PNG semantics say
one tRNS entry means only index 0 is non-opaque, and GemRB's paletted format takes index 0 as the
key. And `Import` is a bool-returning method that logs its reason; `decodePng` throws instead,
because a raw decode with no caller to hand a `false` to is a programming error — `PngImporter`
wraps it and returns false, exactly like upstream.

Wiring: `boot.js` registers the plugin at boot (`registerPngPlugin({ compression })`, the
`PLUGIN_IE_RESOURCE` line) and the projectile server's `isAvailable` now asks
`PluginMgr.Get().isAvailable(classId)` with the PRO class ORed in as the port's one directly-wired
exception. Registering twice is a no-op: PluginMgr is a process singleton (`PluginMgr.cpp:9–13`)
while this realm boots more than once per process, and the alternative — `PluginLoader.cpp:128–129`
logging a duplicate-registration failure on every second boot — was how the real-data suite caught
the first version of this change.

Pin: `r1671-wave10-guisc3-png.test.js` (6 cases — encoder round-trip through Node's zlib, all five
filters, palette indices + `GetPalette` colorkey/cycling, 16-bit strip + tRNS→alpha, 1-bit grey
scaling + Adam7, and the refusal/registration pair that makes `.png` portraits appear).

## Round 1672 — wave-10 MED batch 23: the ACM reader streams, so nothing sizes an allocation but the sound

`plugins/ACMReader/ACMReader.cpp` is a `SoundMgr` in the strict sense: `Import` (:13–60) keeps the
stream and the header geometry, `make_new_samples` (:63–76) unpacks exactly one block into `block`
and publishes it through `values`/`samples_ready`/`samples_left`, `read_samples` (:78–100) copies
at most what the caller asks for, and `ReadSamplesIntoChannels` (:102–132) planarises 2048 frames
at a time (`CHANNEL_SPLIT_SAMPLE_SIZE`, :104). `core/SoundMgr.h:27` is the contract, and
`GetLengthMs` (:29–35) is `samples / channels`.

The port had a free `decodeAcm()` that allocated `new Int16Array(sampleCount)` before touching a
single block, guarded by a 2^28-sample (512 MB) rule-21 cap — and the web adapter then copied the
whole thing into a `Float32Array`, so a played sound briefly held both, past the rule-19 1 GB
heap ceiling. Two independent problems, one shape: an allocation sized by a header field rather
than by the data the reader actually needs.

The reader is now the class it is upstream. `AcmReader` allocates one decoded block whose size
comes from the header _geometry_ (`(1 << levels) * subblocks`), plus the subband history ring the
decoder already needed; samples come out through `readSamples(buffer, count)`, which returns how
many it produced (0 at end of stream, short at the tail). `decodeAcm()` survives as the
convenience the fixtures and the unhappy paths use, but it is now a thin drain of `readSamples`
into the caller's array, capped at `ACM_WHOLE_DECODE_SAMPLES = 2^24` samples (32 MiB of int16)
with the refusal naming `AcmReader` — a corrupt `samples` field can no longer ask the process for
half a gigabyte, and nothing but the result buffer itself scales with the sound.

The web audio adapter stopped decoding a whole sound it then had to convert: it creates the
`AudioBuffer` from the header (`getSampleCount`/`getChannels`/`getSampleRate`) and fills it from
`readSamples` in 2048-frame chunks, de-interleaving on the fly. Peak allocation is the
`AudioContext`-mandated buffer plus one 8 KB scratch block.

Proof that streaming did not change a sample: the BG2 demo `EFF_M08`/`EFF_M09` PCM SHA-256 pins in
`acm.test.js` (taken from GemRB's own `CValueUnpacker`/`CSubbandDecoder` output) still match under
`GRB_TEST_DATA=1`, and the new pin checks that a hand-built stream read in 3-sample chunks equals
the same stream decoded whole.

Pin: `r1672-wave10-plg3-acm-streaming.test.js` (4 cases — bounded reads and end-of-stream, helper
vs. streaming equality plus the cap, one decoded block regardless of length, and the 2048-frame
channel split).

## Round 1673 — wave-10 LOW batch 1: the world area rows

The first LOW batch takes the five `w10-world` behaviour rows plus the two "the comment lies" ones.
None of them is deep; each is the port having quietly grown its own rule where upstream has one.

**Warn, don't throw.** `WorldMap::SetAreaEntry` (:99–112) and `SetAreaLink` (:134–147) test the
index, log `Trying to set invalid entry|link (x/size)` on an out-of-range one, and then _keep
going_ — the comment says "if index is too large, we break" but the code falls through to
`push_back`. The port had converted both to `throw new Error(...)`, which turns a malformed-but-
loadable world map into a dead boot. Both log and append now. `GetEncounterLink` (:355–390) is the
same shape one level up: an inconsistent `GotHereFrom` chain logs
`Something has been screwed up here (incorrect path)!` and the C++ then indexes
`area_links[GotHereFrom[-1]]` — undefined behaviour that happens not to fault. JS has no such read,
so the port logs the same line and stops walking; the pin asserts the log and that the call
returns rather than throwing. That stop-instead-of-UB is the deviation, recorded here.

**One time-of-day law.** `Triggers.cpp:3965–3979` is the only place the day/dusk/night/morning
bands are spelled out, and it is a _trigger static_ that `Game::RestPartyInternal` also calls
(Game.cpp:1857–1859: `parameters.int0Parameter = 0; GameScript::TimeOfDay(nullptr, &parameters)`).
The port had the bands in three places — the trigger, an inline `hour >= 7 && hour < 21` in the
rest path, and the same comparison again in the host's `timeOfDay` seam — with the numbers only in
comments. `globals.js` now carries `TIMEOFDAY` and `timeOfDay(hour, band)`; the trigger, the rest
path and the seam all call it, and the rest path passes `TIMEOFDAY.DAY` the way upstream does.

**Named bits.** `Game.h:78–97` defines the whole `WB_` family, and `Map::GetWeather`
(:3300–3313) returns those bits. The port returned `0x40 | 1`, `1`, `2`, `0`, with the names in
trailing comments — the exact "literals naming a constant only in comments" class. `WB` lives next
to `TIMEOFDAY` in `globals.js` and both `Game` and `Map` import it, so `WB.RARELIGHTNING |
WB.RAIN` is now what the code says.

**One resolver.** `gamedata->GetStepTime()` (`GameData.h:225`) is a single inline getter on the
game data; nothing else in the engine carries a step time. The port walked
`services.stepTime ?? services.gameData ?? game.services.gameData ?? actor.services.gameData ?? 0`
— four fallbacks, the last hop asking an _actor_ for a global constant, and a silent `0` when none
of them answered. `Map.getStepTime` now asks the game's `gameData` (falling back to the map's own
`services.gameData`), treats `services.stepTime` as the documented harness override headless maps
need, and logs the missing-data case instead of silently returning 0.

**Log parity.** `CalculateDistances` logs every area it solves (:263) and `UpdateAreaVisibility`
logs the two visibility transitions (:498, :507); `GetEncounterLink` logs the gathering/adding/
walkpath-size trio. The port had none of them, so a boot-time world-map problem was invisible.
All six lines are back with the oracle's wording.

**The comment that lied.** `IniSpawn.js` still announced "stage 1 — the class methods are stage 2 /
stage 4 (needs the DataFileMgr/Actor services)" while `readCreature`, `spawnCreature`,
`spawnGroup`, `initialSpawn`, `exitSpawn` and `checkSpawn` were all ported and running. The header
now describes the finished class and names the methods with their lines.

Pins: `r1673-wave10-worldlow.test.js` (the two warn-and-continue paths, `GetWeather`'s WB bits, the
band table, `getStepTime`'s resolver and its log, and the four world-map log lines) plus one added
case in `r1594` proving the rest path hands the interrupts the DAY band at 3 AM vs noon.

## Round 1674 — wave-10 LOW batch 2: the svc layer stops shadowing the actor, and law tables get one home

Eleven rows: six `w10-scriptable` and five `w10-gamescript`. The theme that connects them is the
same one wave 9 kept hitting — a port that grew a second home for a law, and a seam that answered a
question upstream asks of the object itself.

**The svc() layer must not answer for the actor.** `RefreshEffects` asks the actor for its class
levels (`Actor.cpp:2762–2768`, `:2880–2882`) and `GetSavingThrow`'s 3ed half asks for
`HasFeat`/`GetSubRace`/`GetMonkLevel` (`:3326–3329`, `:3348`, `:3378`). The port's `svc()` cache
answered `getPaladinLevel: () => 0` and `getBarbarianLevel: () => 0` and had no entry at all for
the other three, so an IWD2 paladin's CHA save modifier, a barbarian's +1 movement, the drow/
dwarf/halfling racial save bonuses, the monk Clear Mind +2 and both poison feats were silently
dead. All five keys now forward to the actor's own methods. This is the same defect family as
w9-SCRIPTABLE-1/3 (`isInvisibleTo`, `updateAnimationID`, `checkPuppet`) — the lesson is that a
seam added for harness substitution must return the actor's real answer, never a placeholder.

**One home per law table.** `CharAnimations.cpp:456` writes `StancePrefix` once and
`NINE_FRAMES_PALETTE` (:460) is a macro over it. The port had the table three times — a 19-char
string for the palette macro, one array inside `AddNFSuffix`, another inside `GetPartPalette` —
plus an exported copy nothing in the engine used. The three tables now live at module scope,
`ninePalette(stance)` derives from `StancePrefix[stance] - '1'` exactly as the macro does, and the
suffix builder and palette selector read the same array. A pin counts the declarations in the
source file, because the failure mode is drift, not a wrong value today.

**The header that under-claimed twice.** `CharAnimations.js` said `Readiness: 97% (partial)` and
announced that "the full CharAnimations class (creature animation selection) is a later wave" —
while carrying the full 2 600-line class. `DialogFlags.js` said 60% (partial), cited
`GameControl.h` instead of `GameControlDefs.h`, and its body comment gave `:10–17` for a block
that is `:9–17`; the nine bits were already complete and bit-exact. Both headers now describe what
the files are. This is wave 9's "the comment lies" class again, so the pins assert the metadata
the rows are about (`Readiness: 100% (verified)`, the owning header, the exact block range).

**A WARNING must name its own cause.** `GetPaperdollImage` (CharAnimations.cpp:2989–3029) logs
`BAM/PLT not found for ref:` only when `GetAnimationFactory` fails, returns nullptr when
`GetFrameCount() < 2`, and then `assert(first && second)`. The port logged the not-found line for a
missing _frame_, so a BAM that loaded fine but had a one-frame cycle reported a resource-not-found
line naming the wrong cause, and the frame-count early-out was missing. Now: factory miss → the
upstream WARNING; short cycle → the silent early-out (the caller's `GUIScript.cpp:3477` null-picture
ERROR already covers it, so this stays silent like upstream); failed invariant → an ERROR naming
the assert it replaces (upstream aborts here; marked port addition per rule 12). The w9 pin
`r1630-A11` was rewritten to assert one WARNING instead of two — the old expectation was pinning
the defect.

**A ported class with no consumer is dead code, not a port.** `PolymorphCache` was a faithful
record with no user: the polymorph opcode built a bare `{ Resource: "", stats: [] }` literal, and
`Actor.h:523` says the field is a `std::unique_ptr<PolymorphCache>`. `fx_polymorph` now allocates
the class, so the record type and the opcode share one shape (bound unchanged: one slot per actor).

**One literal home per constant.** `StoreActionFlags::NoRepAdj = 0x2000` (`Store.h:62`) had a
second home in the price chain as `SHOP_NOREPADJ = 0x2000`. It is now
`StoreActionFlags.NoRepAdj` imported from `core/Store.js`, so a flag change cannot silently desync
barter prices from store saving.

**A cache belongs to its owner, not to the process.** `GetPolygon2DA` (GSUtils.cpp:2154–2188)
keeps its vertex lists in a function-local `static` `polygons` array, which in C++ lives as long as
the process — the port had mirrored that into a module-level array, so a second game booted in the
same process read the first game's `ISLANDxx` polygons. The port keeps the oracle's shape (one
bounded 10-slot array, one slot per index) but hangs it off the owning `GameData` in a `WeakMap`,
so it is collected with its game (rule 21). That is the smallest deviation that removes the
cross-boot leak of wrong data without inventing a reset protocol upstream does not have.

**No silent guards, no optional-chained diagnostics.** Two rule-12 residues: `inspectEdges`'
unreachable default was the last `runtime?.log?.(…)` in the 27-file GameScript set (a runtime
object without `log` lost the `Someone broke FindOffScreenPoint` line), now
`(runtime?.log ?? defaultRuntimeLog)(…)` like every other site since r1637; and
`ChangeStoreMarkup`'s `if (!store) return;` skipped three markup writes and `closeCurrentStore()`
silently, where `Actions.cpp:6425` simply dereferences the store (a crash). The guard stays — a
crash is not a better port — but it now logs `ChangeStoreMarkup: store <ref> could not be opened`
as a marked port addition.

Pins: `r1674-wave10-lowbatch2.test.js` (13 cases — the five restored seams and the DROW
fail→success save, the single-declaration source count and the suffix values the shared table
produces, both headers, the paperdoll cause split, `instanceof PolymorphCache`,
`SHOP_NOREPADJ === StoreActionFlags.NoRepAdj` and the absence of a second `0x2000`, the per-
GameData polygon cache plus its 10-index bound, the `inspectEdges` fallback log, and the
`ChangeStoreMarkup` refusal log) plus the rewritten `r1630-A11` paperdoll case.

## Round 1675 — wave-10 LOW batch 3: the FATAL paths speak, and the action loop has a floor

The last two `w10-scriptable` rows. Neither changes a game rule; both are about a failure that had
no voice.

**Rule 12 for the 18 aborts.** `CharAnimations.cpp` uses `error(...)` — `Log(FATAL)` then abort — at
every "unhandled stance"/"unknown animation type" site (:882, :1145, :1365, :1385, :1882, …). The
port had converted all eighteen to a bare `throw new Error("CharAnimations: …")`, which reaches only
whatever `catch` sits above it: no FATAL line, no module context, no level. They now call the ported
`error("CharAnimations", …)` helper (the same file already used it once at `:641`), which logs at
FATAL and then throws — behaviour for callers is unchanged (`assert.throws` still sees
`/unhandled stance/`), but the console now records what died and where.

**Rule 21 for `ProcessActions`.** `Scriptable.cpp:514–549` loops `while (true)` and exits when the
action it just ran sets `WaitCounter`, leaves a blocking `CurrentAction`, starts a fade or begins a
move. In C++ that terminates because the action list only shrinks; in the port the action list is
data-driven BCS content, and one action that re-queues itself (or a `Continue()` chain that never
waits) spins the area update forever — the frozen-tab shape rule 21 exists for. The loop now stops
after `MAX_ACTIONS_PER_TICK` (1000) executed actions and logs
`ProcessActions ran N actions in one tick — action at X re-queues forever?` at ERROR. 1000 is orders
of magnitude above any authored tick (real scripts run a handful), so no shipped content can reach
it; the pin proves both the bound and that a normal `Wait()` still exits after one action.

Pins: `r1675-wave10-lowbatch3.test.js` — an unhandled stance logging `FATAL [CharAnimations] HL
Animation: unhandled stance: d 99` and still throwing, a source check that no `throw new Error(`
remains in `CharAnimations.js`, the self-requeueing action stopping at exactly 1000 executed actions
with one log line, and the ordinary wait path still returning after one action.

## Round 1676 — wave-10 LOW batch 4: a negative wait is blocked, not fatal; DialogChoose reads the real message area

Three `w10-gamescript` rows, all about a guard that reported the wrong thing.

**Wait(-1).** `Wait`/`WaitSync`/`SmallWait` (`Actions.cpp:1076–1122`) store the tick count in
`CurrentActionState`; a negative count is non-zero, so the action stays pending, the counter keeps
decrementing away from zero, and the `assert(CurrentActionState >= 0)` after the release branch is
inert in release builds — upstream simply blocks that action. The port had converted the assert into
`throw new RangeError("Negative script wait")`, which kills the whole script tick with no log line:
a worse failure mode than the oracle's, for the same input. The helper now keeps upstream's shape
(release on zero, stay pending on non-zero), and logs `Negative wait (N ticks) — the action never
completes` once, when the wait starts, so a modded `Wait(-1)` shows up in the console without
spamming a line per tick.

**The message-area stand-in.** `DialogChoose` begins with
`TextArea* ta = core->GetMessageTextArea(); if (!ta) { Log(ERROR, "Dialog aborted???"); EndDialog(); }`
(`DialogHandler.cpp:371–376`). The port tested `hasMessageArea`, a seam the boot wiring hard-wired to
`true`, so upstream's first bail-out and its distinctive error were dead code (w9-GAMESCRIPT-10).
The seam is gone: engine default, constructor pass-through and boot wiring all deleted, and the
branch now resolves the real control. Upstream never runs without MsgSys because the message window
is always loaded, but a headless boot (tests, `grb` CLI) has no CHU window at all, so the resolution
needed one honest interim rule: a text area that was _seen and then disappears_ is upstream's abort
(the case the error was written for — GUI reload, dialog swap), while a boot that never had one logs
`DialogChoose without a message text area (headless)` and keeps running, the same deviation
`DisplayMessage.cpp:133–138` already documents for boot narration. The audit's actual complaint —
that a constant seam hid the branch — is what got fixed; the interim rule is stated in the code, in
this entry and pinned in `r1396`.

**EndDialog's two silent returns.** `EndDialog` (`DialogHandler.cpp:131–140`) returns early when
there is no dialog, and again when `try_to_break` meets `DF_UNBREAKABLE` — the latter carrying
upstream's own FIXME: "is this useful for anything concrete? Currently never true, since nothing
sets DF_UNBREAKABLE". Both returns were silent in the port and the FIXME had been dropped. Both now
log at debug (port addition, rule 12) and the FIXME is back verbatim, so the next reader learns the
flag is unused without re-digging the oracle.

Pins: `r1676-wave10-lowbatch4.test.js` — `Wait(-1)` blocking with exactly one warning and `Wait(2)`
still releasing on the third tick; the gone-message-area abort and the deleted seam; both EndDialog
refusals. `r1396-dialogchoose-logs.test.js` keeps the abort case and adds the headless warning case;
`dialog-handler.test.js`'s harness now supplies a MsgSys text area, as the real GUI does.

## Round 1677 — the terrain's lightmap palette travels with the packed props (actors stop drawing black)

The live BG2:EE host drew every character as a featureless black silhouette over a
correctly lit floor. The floor is innocent: terrain blits take only the area's global
tint, while actors, ground piles, projectiles and area animations take
`Map::GetLighting` (`Map.cpp:2288–2292`) and hand it to `BlitFlags::COLOR_MOD` as the
per-actor tint. That tint was (0,0,0) everywhere, because `TileProps::QueryLighting`
(`TileProps.cpp:113–122`) resolves the LIGHTING byte through the **props image's
palette** — `fmt.palette = lightmap->GetPalette()` in `MakeTileProps`
(`AREImporter.cpp:224`) — and the port's importer built the packed props through
`OwningTileProps::MakeEmpty` instead of a sprite writer, so `propImage` stayed `null`
and every lookup took upstream's own no-palette branch: `return Color()`.

The palette now rides on the props (`TileProps.propPalette`, resolved after `propImage`
in `QueryLighting`), which is the thinnest seam that keeps upstream's data flow — one
palette per area, resolved at the same single call site, with the owning-copy rule
(`copyFrom` carries pixels but no image, so no palette) untouched. `makeTileProps`
logs a WARNING when it is handed LIGHTING indices without a palette, so this class of
silent black shading cannot come back unnoticed (rule 12); upstream instead throws on a
missing lightmap (`AREImporter.cpp:198–201`), a path the port's loader deliberately
keeps going through, logged in `AreaView.loadAreaSearchmap`.

Verified on real BG2:EE data: AR0602 at (3000,1500) `GetLighting` = (156,107,66),
`GetLightLevel` = 39 (was 0,0,0 / 0), and the running host draws the party in colour at
200 % zoom. Pins: `packages/engine/test/r1677-tileprops-lightmap-palette.test.js` — the
palette-carrying props, the no-palette branch, `Map::GetLighting` through a real
`AreaMap`, and the same chain on EE data through the engine's own `getMap`.

## Round 1677 — wave-10 LOW batch 5: the store flag chain becomes one law, and GetCondition finally exists

The last five `w10-gamescript` rows. Four are "two homes for one law"; one is a missing
implementation.

**One IsValidStoreItem.** `GemRB_IsValidStoreItem` (GUIScript.cpp:7245–7285) is a chain:
`store->AcceptableItemType(type, flags, type == 0 || type == 2)` and then five refinements — the
`GetBase(IE_PICKPOCKET) <= 0` gate (`:7250–7252`), the bag-into-itself `~Sell` (`:7256–7258`), the
`SELECTED` report hack (`:7260–7262`), the capacity limit (`:7264–7267`) and the `rhstore`
cross-check (`:7269–7284`). The port had a method _called_ `actionsFor` that answered only the first
step — and passed the pc _actor_ where upstream passes a boolean, so stock-side queries were gated
as if they were pc items — while `canSteal`, `GUISTORE.eligible` and `getBagDepositRefusal` each
re-implemented one of the refinements. There is now one `isValidStoreItem(pc, item, type, rhstore)`
with `ITEM_PC`/`ITEM_STORE`/`ITEM_BAG` (`GUISTORE.py:31–33`), `canSteal` is a three-line caller and
`eligible` lost its SELECTED copy. Behaviour is the behaviour upstream has: a shop's purchased
categories gate what the party may sell, not what the shop already stocks.

One port seam survives inside the gate chain: `actor->GetBase(IE_PICKPOCKET)` reads the actor, but
headless actors answer through the documented `pickpocketBase` service (r1618), and an actor with no
`GetBase` at all keeps the old "allowed" answer so a synthetic harness is not silently refused.

**GetCondition.** `DialogMgr` declares two pure virtuals (DialogMgr.h:16–17); the DLG importer
implements both upstream, but the port only ever implemented `GetDialog`. So `STOImporter`'s
conditional stock — `InfiniteSupply > 0` means the value is a strref whose string holds trigger text
(STOImporter.cpp:125–134) — had nothing to call, and the store answered "always available" behind a
warning. `DLGImporter.getCondition(text, runtime)` now does what DLGImporter.cpp:131–145 does: split
the string into statements, compile each with `GenerateTrigger`, log `Can't compile trigger: X` for
the ones that fail, and return the Condition. `storeFromRecord` uses it when the caller supplies
`getString`/`getCondition`/`evaluateCondition`, and `openStoreSession` supplies all three from the
script runtime, so `Store::IsItemAvailable` really evaluates the shopper's condition.

**The duplicate that hid a divergence.** Twelve registrations were shadowed by an earlier row of the
same name (GameScript.cpp is first-wins). The four actions had already been canonicalised; the eight
triggers had not, and comparing them found a genuine difference: the losing
`globalbandglobalexact` compared `(v1 & v2) >>> 0 === v2 >>> 0` (ieDword, correct for bit 31) while
the winning `ScriptLinks` copy compared signed. Deleting the duplicates without reading them would
have kept the bug, so the canonical row now carries the unsigned comparison and the deleted copies
are recorded here. A pin walks the four trigger tables and fails on any repeated name.

Pins: `r1677-wave10-lowbatch5.test.js` — the average computation with its call order, the three
compared modes still returning 1 (upstream's bug) and an unhandled mode returning 0,
`getCondition` compiling/​skipping, and conditional stock compiled through it and evaluated against
two shoppers; `r1677-wave10-lowbatch5b.test.js` — the pc-gate split across `ITEM_PC`/`ITEM_STORE`/
`ITEM_BAG`, the five refinements, `actionsFor` gone, no duplicate trigger names and the unsigned
`globalbandglobalexact`. `parse-text.test.js` was corrected to the faithful object fields for the
nested `[` shape (the old expectation pinned the defect), and `script-variables` /
`stat-trigger-links` now read the merged registration order.

## Round 1679 — wave-10 LOW batch 6: the save order is upstream's, one ray-cast point, and a path cancel that says so

The last five `w10-world` rows.

**CreateSaveGame's order.** `SaveGameIterator.cpp:573–625` reads the savegame.2da row first — with no
index guard, because `QueryField` simply returns `""` — then, for a multiple-quicksave save, runs
`PruneQuickSave(slotname)` _before_ `CanSave()` and only then writes. The port had a hand-written
integer guard, validated the slot name before anything else and pruned after a successful save, so a
refused quicksave (no room, in combat, …) left the aging untouched where upstream has already aged
it. The order is upstream's now, which meant splitting `#pruneQuickSave` (rename/shift only) from
the write, and the numeric guard is gone — the `validSlotName` refusal stays, logged, because a save
in a nameless directory can never be loaded again (marked port addition).

**PruneQuickSave's two deviations, now recorded.** Upstream deletes the pruned slot with
`DelTree`+`rmdir` and then bare-`rename`s the survivors, calling `error()` (FATAL, abort) on a rename
failure; its shift loop also reads `myslots[size]`, one past the vector. The port moves the pruned
slot to a hidden `.<slot>.pruned` backup, reverses every rename on failure and never reads past the
end. Both differences are now stated where they live, with the reason (a half-pruned history is
unrecoverable data loss, and JS cannot reproduce an out-of-bounds read without inventing one).

**One point per ray cast.** `GridRayCast::Current()` returns `const SearchmapPoint&` to a single
`current` member (`PathFinder.h:406`), so a walk allocates nothing per tile — and a walk runs on
every line-of-sight and walkability query (14+ per path expansion). The port allocated a
`SearchmapPoint` per tile. The generator now accepts an `out` point that the hot paths pass
(`isVisibleLOS`, `getBlockedInLine`, and the expansion's `walkableTo`/`walkableFromPixel`), giving
one allocation per walk; callers that collect the sequence still get distinct points, which the pin
asserts both ways.

**A vanished map is a cancel, not a silence.** When a scheduled request's map has no snapshot,
`PathFinderScheduler.cpp:975–981` pushes the id onto `workerCancelledQueue` — an explicit cancel.
The port deleted the entry without a word, on the worker path _and_ on the zero-worker pass that
stands in for the worker threads in a headless boot, so a requester waited for a path that would
never arrive and nothing reached the console. Both paths log
`Path request N dropped: map X went away before dispatch` (rule 12).

Pins: `r1679-wave10-worldpins.test.js` — the reused-versus-fresh ray-cast contract, and a
three-instigator scenario where the second request is orphaned by the map's disappearance (one
request per instigator, because a repeated request cancels the previous one); `save-writing.test.js`
gains a refused-quicksave-still-ages case and the logged nameless-slot refusal. The existing
multiple-quicksave expectations were corrected for the new order — a refused save now ages the
history too.

## Round 1680 — wave-10 LOW batch 7 (uicore): the debug overlays draw, `tick_t` is 64-bit, and two clamps follow upstream's order

Nine `w10-uicore` LOW rows land (plus two r1650 rows whose report entries only now say so).
The theme is _ported mechanisms whose body was missing or written in the wrong arithmetic_ —
none of these were guessable from the comments alone.

**The two debug overlays exist again.** `WindowManager.cpp:712–725` expands the tracking and
hover window frames with `Region::ExpandAllSides(5)` / `(10)` — the rect is drawn **around**
the window — while the port inset it (`x+5, w-10`), painting inside the chrome it meant to
outline. And `View::Draw`'s whole `DebugMode::VIEWS` block (`View.cpp:271–305`) was missing:
the blue/red/green per-view outline plus, under the hover / SHIFT / CTRL flags, a filled black
rect with `id: … grp: …` and `flags`/`typeid` text. That omission also left `debuginfo`
(the flag `MouseEnter`/`MouseLeave` keep setting, `View.cpp:712–724`) as dead state. Both are
ported now; the text font comes from the window manager's `getTextFont` seam
(`core->GetTextFont`, `Interface.cpp:1674–1677`) and a missing seam logs the skip instead of
silently drawing nothing (rule 12).

**`tick_t` is 64-bit, not 32.** `GUIAnimation::ColorCycle::AdvanceTime` shifts a `tick_t`
(`GUIAnimation.cpp:16–19`), and `tick_t` is `unsigned long` (`globals.h:160`) — 64 bits on
LP64. The port used `time >>> this.speed` on the strength of a comment claiming the host clock
was "already 32-bit", so every millisecond past 2^32 wrapped and the selected-button shimmer
jumped phase. The shift is now `Math.floor(time / 2**speed)`; `timeOffset`'s
`(GetMilliseconds() >> 7) & 7` (`GUIAnimation.h:109`) likewise. A negative operand
(`time - timeOffset`) still lands on the same low three bits as the unsigned wrap, so nothing
else changes.

**Two clamps in upstream's order.** `Clamp<T>(n, lo, hi)` is `max(lo, min(n, hi))`
(`globals.h:263`). `DrawTooltip` applies it per axis (`WindowManager.cpp:578–580`) — with the
quirk that y's _lower_ bound is `halfW`, not `halfH` — and the port wrote
`min(max(n, lo), hi)`, which returns `hi` where upstream returns `lo` whenever `hi < lo`
(a tooltip wider than the screen). Separately, `MapControl::MapNoteAtPoint`
(`MapControl.cpp:247`) reads `mapFlags ? Frame.w/2 : 5`: the 5 belongs to a _missing_ sprite,
so a present-but-zero-width frame must give 0, while the port's `flagW > 0` test turned it
into 5.

**A zero pixel range is a logged reset, not a NaN.** `ScrollBar::ScrollTo`
(`ScrollBar.cpp:61–69`) clamps then divides by `SliderPxRange()`. With a negative range that
is still well defined (`0 / -n` → the range start); with exactly zero it is upstream 0/0 —
NaN cast to `value_t`, i.e. undefined behaviour. The port faithfully produced the NaN and
stored it through `setValue`, which nothing downstream could interpret. It now logs the frame/
button/thumb heights and commits to the range start (rule 12 port addition, reason recorded
inline).

**Two missing mechanisms and one stale claim.** `Window::OnControllerButtonDown`
(`Window.cpp:697–705`) closes the window on controller BACK before falling through to `View`;
the port had no override, so BACK was inert. `Button::QueryText` (`Button.h:132`) returns the
raw `Text`, which `TooltipText` prefixes to the hotkey (`Button.cpp:433–435`) — the entire
"Hotkeys On Tooltips" feature; without the override a hotkey tooltip showed only the key, and
`Control::QueryText()`'s `""` was the fallback. And `InterfaceConfig.js`'s header still called
its loaders "stage 2" years after `loadFromDictionary/loadFromStream/loadFromCFG/loadFromArgs/
sanityCheck` landed at `:121–333` — a port-metadata under-claim that makes the file look
unported to any reader (rule 1).

Pins: `r1680-wave10-uicore.test.js` — the outset debug rects and the VIEWS outline + identity
text (green for a clean view, nothing printed without hover/CTRL), the 64-bit shimmer phase
past 2^32 ms, the flag-radius 0-vs-5 split, a degenerate `ScrollBar` that stays finite, the
`Clamp` order at a screen narrower than the tooltip, the controller-BACK close, and the
`F1: Attack` hotkey tooltip.

## Round 1681 — wave-10 MED batch 24: the effect queue's missing services, the fan-out order, and one law per item rule

Eleven MED rows land. Ten of them had already been _fixed_ during r1648–r1652 but were never
committed, so the ledger still called them open while the working tree carried the fix and its
pin — the same gap r1677's lightmap port had. They are committed here unchanged; the eleventh
(`W10-FXA-2`) was only half-addressed (the queue logged the missing seam) and is now fixed at
the source.

**The service literal now supplies what the queue reads.** `Globals::Init` latches the two
feature flags the whole save/resist pipeline branches on — `pstflags = HasFeature(PST_STATE_FLAGS)`
and `iwd2fx = HasFeature(ENHANCED_EFFECTS)` (`EffectQueue.cpp:67–68`) — and the queue additionally
reads `gamedata->GetSpellProt` (`:2382`, the IWD/EE splprot target matcher), `core->Time.GetHour`
(`:2425`, the DAYTIME row) and `game->GetGlobal` (`:2444`, `CHAPTER_CHECK`). The single shared
`fxServices` literal supplied **none** of them, so `checkIWDTargeting` returned `false` from its
first line — the entire splprot matcher was dead — and every `svc().pstflags`/`svc().iwd2fx`
branch read `undefined` → false, quietly running the 2ed law under IWD2/PST. Latent on BG2:EE
(`iwd2fx` is IWD2-only, `includes/globals.h:70`), which is exactly why it survived: nothing on the
current target exercised it. All five are wired from the objects the boot already has (the game
data, the one injected clock, the live Game), the queue keeps its once-per-instance refusal log,
and `bootEngine` exposes the literal as a debug seam so a test can assert the shape.

**Area effects fan out backwards.** Every enumeration upstream is `i = map->GetActorCount(true);
while (i--)` (`EffectQueue.cpp:522–529, 576–583, 600–611, 616–623, 638–645`) and
`i = game->GetPartySize(false); while (i--)` for the PARTY target (`:591–598`). The order is
observable, not cosmetic: each per-target `ApplyEffect` draws from the shared RNG (the save d20,
the IWD2 magic-resistance d20, evasion), so walking forward consumes the same stream in the
opposite order and every area effect's per-target outcome shifts. The port now reverses the list it
is about to walk (bounded by its length — rule 21).

**One law per rule.** Three item rules had a second, divergent copy: `SetupHP` lived both in
`LUCommon.py:209` and in `LevelUp` (now one core `CharGen.setupHP`); `CanDualClass`'s ability
minimums read the modified stat while `GemRB.GetPlayerStat(actor, stat, 1)` inverts its Base
argument at the binding (`GUIScript.cpp:6132`) and therefore reads the BASE stat; and dual-classing
granted no level-1 abilities at all, because the PCF that fires on the class write applies the
multiclass combo row's CLAB rather than the new class's (`DualClass.py:180–185`). The same-class
refusal also keeps `KitIndex == 0` (`GUICommon.py:589–591`): a kit's dual may legitimately target
its own base class. `CanLevelUp` gained the two game arms it dropped (IWD2's class-level sum, TNO's
PST XP pools) and the multiclass divisor taken from the mask count.

**Two opcode gaps in `fx_display_string`.** `Parameter2` is the only writer of
`target->overColor` (`FXOpcodes.cpp:4540`) and was never read; and the SRC string-list half was a
permanently-false `const str = null; if (str != null)` guard with no log, hiding that the SrcManager
lookup (`:4529–4538`, including the `IsVariable` sound-only branch) had no implementation at all.
The eight PST handler seams (`convertTiming`, `timeStop`, `affectAllInRange`, `randWord`, `hourSec`,
…) were in the same shape — read but supplied nowhere — and now read the live Game/map the handler
context already carries, with a log for anything still missing.

Pins: `r1652-wave10-effects.test.js` (63 cases: the fan-out order, `FindSpellInfo`, the dual-class
trio, `CanLevelUp`, both opcode halves), `r1681-wave10-fxservices.test.js` (the service literal on
real BG2:EE data), plus the adjustments the new laws needed in `batch57-pstopcodes.test.js`,
`effectqueue-resist.test.js` and `r1633-wave9-meds.test.js`. `W10-WORLD-5` (`grb area`'s parallel
compositor) is the last open wave-10 MED row.

## Round 1682 — the RLE pixel path seeks its sprite instead of expanding it

`W10-UIC-13`, the last open `w10-uicore` LOW row, closes. `PixelFormatIterator::InitImp`
(`Pixels.cpp:13–27`) has two branches, and only the uncompressed one was ported: for an RLE
sprite it seeks the compressed stream with `FindRLEPos` (`RLE.h:39–50`) and wraps it in an
`RLEIterator` (`RLE.h:56–135`) that decodes one pixel per advance through a `transQueue` run
counter. The port instead expanded the whole sprite with `decodeRLEData` and indexed the
expanded buffer — the seek never ran, and the expansion itself read past the end of a short
stream, where a JS `Uint8Array` returns `undefined` and poisons the arithmetic with NaN
(upstream just over-reads the buffer it owns).

The iterator is now ported, with `seekRLEState` doing the seek _pixel_ by pixel: `FindRLEPos`
is a byte seek that consumes a whole run on a colorkey (`skipcount -= *rledata++ + 1`), so it
overshoots a clip that starts inside a transparent run — the exact case the old full decode
worked around, and the case `batch43-sprite2d.test.js` pins. `decodeRLEData` now stops at the
end of its source, fills the tail with the colorKey and logs once (rule 12/21).

Two upstream defects are deliberately not copied, and the reason is recorded in the code:
`RLEIterator::Advance` never moves `dataPos` past a literal pixel (so a literal-only sprite
would re-read its first byte forever) and decrements `--pixelsToAdvance` for a negative step
too (so a leftward step over a literal never leaves the loop) — `RLE.h:95–124`. The port keeps
the same model with provable progress (a literal advances `dataPos`; a leftward step re-seeks
from the stream head) and passes the sprite pitch as the row stride, because upstream's `s.w`
cannot be right for a clip narrower than the sprite; both are what the already-pinned clip
law needs.

Pins: `r1682-wave10-rle.test.js` — the byte seek, the clip-inside-a-run seek, the reverse-y
seek, the run walk forward and back, and a truncated stream that decodes as transparent
instead of NaN.

## Round 1683 — wave-10 LOW batch 8 (services): one extension table, an injected movie clock, and a gate that can see host globals

Twelve `w10-services` LOW rows. The batch has three themes: a duplicate table of record, an
engine-side host leak plus the gate that should have caught it, and stale metadata that made the
port's own status unreadable.

**One extension table.** `TypeExt` (`ResourceManager.cpp:17–70`) is a single class-id→extension
map and it carries `chr` (`:29`). The port had that table _and_ a hand-written reverse copy in
`Resources/resource-types.js`, and the copy had no `chr` — so `extToType("chr")` was `undefined`
and every CHR lookup (`Interface.js:372`'s file filter) logged "unknown type" for a resource that
exists. The map is now module-level (`EXTENSIONS_BY_TYPE` in `ResourceSource.js`) and the reverse
maps are derived from it, with the `res`/`bio` spelling kept where upstream keeps it: in
`typeExt`'s BIOGRAPHY_RES branch (`:61`).

**The movie clock and the gate.** `MoviePlayer::get_current_time` is `steady_clock::now()`
(`MoviePlayer.cpp:102–105`) — a host clock, which in this port is the injected `getMicroseconds`
seam. Its fallback read `performance.now()`, a host global that `packages/engine` must never
touch (rule 14) — and `scripts/engine-purity.mjs`, the gate written to catch exactly that, had no
`performance`/`process` entry, so the leak passed its own check. Both are fixed, and the scanner
is now an importable `scanEngine` so the gate's coverage is pinned by a test instead of assumed: a
gate that is never exercised is a hope, not a guarantee.

**Metadata that lied.** Three headers still pointed at the deleted `@grb/core` package; the boot
header still said movies were skipped and audio was a no-op proxy; two comments cited
`resources/scheduler.js` and `resources/unhardcoded-source.js`; `OrPredicate` was attributed to
`FileFilters.h` instead of `includes/Predicates.h`; and `scripts/shot.mjs` called itself a
throwaway under `scripts/`, which rule 16 reserves for permanent tooling. A stale map in a port of
this size is not cosmetic: it is what makes a reader re-derive what already exists.

**Small laws restored.** `SetConsoleWindowLogLevel` (`Logging.cpp:58–69`) asserts the range and
announces "MessageWindow logging active/disabled." through the console sink _before_ assigning —
the port only assigned, so the toggle was invisible. `CountBits` (`globals.h:253–260`) joined the
ported globals and CharGen's private copy is gone. `GameData`'s importer errors no longer depend on
an optional `log` service: a `#log` helper falls back to the engine log (rule 12). And an encoding
with no encoder seam is now named once (upstream logs its iconv failure,
`StringConversion.cpp:94–124`) instead of being silently projected as latin-1.

Pins: `r1683-wave10-services.test.js` (7 cases: the table round-trip, the encoding report, the
movie clock refusal, the gate on a temp tree including a comment-only mention, the console-window
toggle + refusal, the GameData fallback, `CountBits`) and an updated `batch8-logging.test.js` case
whose old expectation pinned the assignment-only behaviour.

## r1684 (2026-12-03) — wave-10 LOW batch 9 (plugins): the 2DA query surface, BIF bounds, ITM/STO decode, and the ambient logs

Ten `w10-plugins` LOW rows closed, one of them split. The common thread is a port that
_looked_ faithful — a guard, a query helper, a version switch — while a single wrong
identifier or a single missing byte silently disabled it.

**A guard that compared a property no stream has.** `BifArchive`'s entry-count bound read
`reader.length`; `DataStream` tracks `size`, so `fileEntryCount > undefined/16` was `false`
forever and a corrupt BIFFV1 count drove an unbounded entry loop (rule 21's exact nightmare:
C++'s `uint32` loop was bounded by the file, the JS port's was bounded by nothing). It reads
`reader.size` and names both counts and the file size. The same audit's second BIF row — the
inflate loops — is the same failure class one level up: `while (finalsize < unCompBifSize)` and
`while (done < totalSize)` inherited upstream's _shape_ but not a stated progress argument, and
in JS `StreamError` is `-1` (an integer!) and a zero-length chunk satisfies a `declen ===
chunk.length` check while `done` never moves. Both shapes are refused now, and the BIFC-body
helper is exported so the pin can drive it directly rather than hope a fixture is corrupt.

**The convenience query that invented a law.** The 2DA importer kept two parallel query
layers: the faithful `TableMgr` surface (`queryField`/`rowIndex`/`columnIndex`/`findTableValue`)
and a convenience layer (`getField`/`getFieldInt`/`findRowByColumn`/`queryRow`) written earlier.
The convenience layer had drifted into three separate divergences: it folded an _empty_ cell
into the table default (upstream maps only a lone `"*"` or an out-of-range index,
`2DAImporter.cpp:102–115`), it treated a cell that merely _equalled_ the default token as
missing (so a table with default `"0"` lost every literal `"0"` through `getFieldInt`), and
`findRowByColumn` re-implemented `FindTableValue`'s scan with different resolution. The layer
stays — tests and `queryRow` use it — but it is now the named overloads of the upstream query
and nothing else: `getField` is `queryField(rowIndex, columnIndex)`, `findRowByColumn` is
`findTableValue(column, value, 0)`. Two neighbours were the same disease: header names were
upper-cased at parse time although upstream stores the authored spelling and folds case only on
lookup (`StringCompKey`, `:44–46` vs `:131–140`), and the named row map was last-wins while
`GetRowIndex` scans forward (`:120–129`) — a duplicated row name resolved to two different rows
depending on which accessor you asked.

**A byte nobody read.** `ITMImporter.cpp:164–166` reads 0x32 into `MinCharisma`; the port
skipped `0x32–0x33` wholesale, so `Item.MinCharisma` stayed 0 and `Actor`'s
`item.MinCharisma > IE_CHR → CantUseItem` gate (`:10321–10323`) could never fire — a whole
usability rule dead because of a `read(2)`. Both bytes are read now and `importItem` copies the
value onto the Item. Its sibling gap was diagnostic: an extended-header feature block running
past EOF `continue`d in silence (rule 12), so a truncated ITM produced an item with no effects
and no explanation. It now names the block count, record size, offset and file length. The third
arm of that row — IWD1's `AddZZFeatures` `ZZ*` weapon injection (`:97–130`) — needs the `race`
IDS symbol and the vendored `zzweaps.2da` wired into the importer; it is IWD1-only and lands
later, so it is tracked as its own open row `W10-PLG-13b` rather than left as a sub-clause of a
"fixed" row.

**Version-gated words and silent rejections.** `PutHeader` writes the STO capacity word only for
versions 10/0 and a literal 0 otherwise (`STOImporter.cpp:281–288`); the port wrote
`store.Capacity` always, so a PST V1.1 save gained a field its format never carried. The CRE
side had the mirror problem in diagnostics: the TLK warm-up's `?.catch?.(() => {})` swallowed
both rejections, so a creature whose display name failed to warm resolved to its script name
with nothing in the console — the warm-up stays fire-and-forget, the rejection is logged.

**Unbounded "log once".** `AmbientMgr`'s module-level dedupe `Set` is keyed by message _text_,
and four of those texts interpolate ambient names and sound indices — so the "once" cache grew
with the area for the lifetime of the process. It is capped at 64 messages and flushes with an
announced reset: a few repeated DEBUG lines are the price, unbounded retention is not. And when
the `game.time.getHour` DI seam is absent the schedule mask stays 0, at which point
`appearance & 0` disables every ambient at `:204`; upstream never sees that state (it always has
a GameTime), so the port now names the missing seam instead of leaving an all-hours mute to be
diagnosed from a generic per-ambient line.

Pins: `packages/engine/test/r1684-wave10-plugins.test.js` (8 cases — the authored header
spelling, first-wins row lookup, the named `QueryField` equivalence across every cell plus the
literal-default-token case, the BIF count guard on a synthetic `BIFFV1  ` header, both inflate
progress refusals, `MinCharisma` reaching the Item, the EOF feature-block log, the logged TLK
rejection) and two cases in `audio-ambient.test.js` (missing-seam line, bounded dedupe cache).

## Round 1678 — BG2:EE "Reveal Details": the sidebar magnifier and Tab actually highlight

Dug the highlight entry points because the authored HUD's magnifier button did nothing and
Tab only printed names. Findings first, then the port:

- **GemRB has no persistent highlight toggle.** The container/door outline is a debug-flag
  bit pair: `DEBUG_SHOW_CONTAINERS | DEBUG_SHOW_DOORS` (`GameControl.h`), set while ALT is
  held (`GameControl.cpp:587–590`), set by a two-finger touch (`:1569–1572`) and cleared on
  touch-up unless ALT is still down (`:1591–1595`). `Map::DrawHighlightables`
  (`Map.cpp:728–771`) paints whatever carries the bits; ground piles take the same pair in
  the painter queue (`Map.cpp:1089–1093`), which the port already mirrors
  (`Map.js:2222–2234`).
- **Traps/hidden doors are a separate cheat key**: Ctrl+4 toggles `DEBUG_SHOW_INFOPOINTS`
  (`GameControl.cpp:1116–1118`), and Ctrl+5 cycles secret/disabled doors and wall flags
  (`:1119–1125`). Both are already ported (`onCheatKeyRelease`).
- **Tab is not a highlight key upstream**: `GameControl::DispatchEvent` gives it only
  `DisplayHeadHPNames` (`GameControl.cpp:687–701`). Nothing in GemRB mentions strref 74260.
- **BG2:EE itself does have both**: strref 74260 is literally "Highlight" in the shipped
  `dialog.tlk`, and the authored `GUIW10` right pane (`GUIWRSP`) carries the magnifier as
  window 1 **control 9** (71×48 at 6,619, `GUILS10` cycle 11). GemRB never binds it, which
  is why it was a dead button in our HUD.

Port additions, all on top of GemRB's own flags so the drawing law is unchanged:

- `GameControl.toggleRevealDetails()` flips the container/door pair and logs
  `Reveal details ON|OFF` (the wording of the Ctrl+4 line); `revealDetails` reads it back.
- `GameControl.mapDebugFlags()` is DrawSelf's `tmpflags` expression (`:587–590`) as one
  method, so the host asks the engine for the frame's flags instead of recomputing ALT.
  (`apps/game/main.js` also keeps its `#highlight` toolbar checkbox, now purely a mirror of
  that state.)
- Tab takes the pair while held and gives it back on release (`onKeyRelease`), and never
  clears a state the button switched on — `tabReveal` tracks only what the press added.
- `PortraitWindow.bindRevealDetails` binds window 1 control 9 on EE packs to that toggle
  with the authored tooltip strref 74260 (classic BG2 ships no such control, so it stays
  untouched).

Verified live (BG2:EE, `?debug=1`): clicking the authored magnifier at canvas (980,643)
flips `revealDetails` off→on→off with `DebugFlags` 0→6→0; AR0602 then draws its 21 doors and
42 containers every frame (instrumented `drawOutline` counts: 1764 door and 3528 container
outlines over ~1.5 s) instead of none. AR0601 has no doors and one container outside the
viewport, so it shows the state change only — the outline geometry lives in AR0602/AR0603.

Pins: `packages/engine/test/r1678-reveal-details.test.js` — the toggle, the DrawSelf
expression (ALT vs the toggle), Tab press/release, Tab never clearing a permanent state, and
the EE-only magnifier binding with its tooltip strref.

Owner directive in the same round: **AR0706 is the zone for dialogue, trading and
interactive-object highlighting** (measured: shop interior, 5 stocked chests, 2 merchant CREs
with dialog resrefs, 1 info point, no doors, not a cutscene — so hover and reveal both work
there). The live-probe zone list is now a catalogue, [`test-zones.md`](test-zones.md), with
the door/chest/trap/actor census behind every row, generated by
[`scripts/area-census.mjs`](../scripts/area-census.mjs) (`npm run areas:census`, pinned by
`scripts/area-census.test.js`) and referenced from `AGENTS.md`; `testing-areas.md` is a
pointer to it.

## r1685 (2026-12-03) — `grb area` renders through the ported terrain chain (wave-10's last MED)

`grb area` used to render through `composeAreaView` — a `core/Video/AreaView.js` module that
carried its own ARE→WED→TIS→`RgbaCanvas` implementation of the floor/overlay algorithm (with a
header admitting "day tilesets only, frame 0 of every animation, wall occlusion/stencils
deferred"). That made the CLI a second opinion about the one thing a developer tool is for: a
defect in the ported draw chain — z-order, the `tileIndex`/`om` mask selection, HALFTRANS on
layered water, the door alternate animation — could not be seen from the CLI at all. Rule 13's
order applies to developer surfaces too: port the mechanism, make it the visible path, delete the
stand-in.

**The mechanism was already there.** `WEDImporter::GetTileMap` (`WEDImporter.cpp:151–190`) builds
the overlays from the WED's tilesets, `TileMap::DrawOverlays` (`TileMap.cpp:143–146`) picks the
base overlay and `TileOverlay::Draw` (`TileOverlay.cpp:18–95`) blits the visible tile range and
its `om` mask layers. Everything they need is injectable: `makeOverlay(size)` and the engine-wide
video driver. And the video side already existed in the port — `SDL20VideoDriver`
(`plugins/SDLVideo/SDL20Video.cpp`) running on `@grb/sdl`'s software renderer, which is the same
driver the web host uses and the renderer the SDL pins check against. So the fix is wiring, not a
new rasterizer: `runArea` now parses the ARE and WED, pre-resolves the tilesets the WED names
(`getTileMap`'s `getTis`/`existsTis` callbacks are synchronous, as upstream's `gamedata` lookup
is), builds the `TileMap`, calls `drawOverlays` with the whole area as the viewport, reads the
frame back through `getScreenshot` (`SDL20Video.cpp:1035–1060`) and writes the PNG.

**One tileset path, not two.** The TIS parse plus EE PVRZ page resolution existed twice (boot's
synchronous cache and `AreaView`'s async one). It is now `createTilesetLoader`
(`core/Resources/tilesets.js`): parses a tileset once per resref, resolves each PVRZ page once
across the whole area (upstream's `GetResourceHolder` cache has the same effect), and names a
missing tileset/page instead of dropping it silently. `AreaView` reads through it too, so the
compositor and the CLI cannot drift on how a tileset is opened, only (for now) on how it is
composited.

**Verified as a change of law, not of look.** Rendering AR0601 (2560×1920) and AR0700
(5120×3840, water layers) through both paths on real BG2:EE data gives **0 differing pixels** out
of 4.9M and 19.7M. That is the useful direction of the check: the old compositor was right about
the day floor, so the new visible path could be swapped in without a visual change — and from now
on any regression in `TileOverlay::Draw`, the palette/colour-key handling or the SDL driver shows
up in `grb area` instead of hiding behind a hand-written loop.

Pins: `packages/engine/test/r1685-wave10-world5.test.js` — the shared loader parses a tileset
once (one scheduler fetch, same object) and names a missing one; and the engine chain, driven
exactly as the CLI drives it, paints a two-cell WED's palette colours at their cells (read back
out of the software renderer).

## r1686 (2026-12-03) — wave-10 effects batch A: the spell/spellbook/RNG laws and the invented stand-ins

Thirteen `w10-effects` LOW rows, four of them the same disease in different clothes: a _stand-in_
where upstream has a mechanism, and a stand-in is invisible by construction — it answers every
question plausibly.

**A result nobody read.** `Particles::Draw`'s BITMAP branch calls
`game->ApplyGlobalTint(clr, flags)`; both arguments are C++ out-params
(`Particles.cpp:167–172`). The JS `applyGlobalTint` _returns_ `{tint, flags}` — so
`this.game.applyGlobalTint(clr, flags);` computed the day/night tint and dropped it on the floor.
Every explosion spark fragment kept its raw colour. The call site now reads the result back, the
same pattern `Projectile.js` and `Map.js` already used.

**A queue that was not a queue.** `Spell::GetEffectBlock` returns `EffectQueue` **by value**
(`Spell.cpp:189`). The port's fallback was a plain object with `addEffect`/`hasEffect`/
`getEffectsCount` — enough to keep the code running, but with no `setOwner`, no
`checkImmunity`, no `addAllEffects`, so the self-target block and `Scriptable.spellCast`'s own
inline copy of the same object silently degraded (boot.js even records that this once crashed
every `ApplySpell`). Both now build a real `EffectQueue`. Doing that needed a seam of its own:
`Spell.js` cannot import `EffectQueue.js`, because `EffectQueue.js` imports
`Scriptable/Actor.js` and `Scriptable.js` imports `Spell.js` — the static edge closes a cycle
that leaves `class Selectable extends Scriptable` evaluating in TDZ (the whole suite failed with
`ReferenceError: Cannot access 'Scriptable' before initialization` until the import was removed).
`core/EffectQueueFactory.js` is the leaf module both sides import: `EffectQueue.js` registers its
constructor at load, `Spell.js` asks for one and, if the module graph somehow never loaded it,
logs at ERROR and throws rather than returning a stand-in.

**A throw where upstream asserts.** `RNG::rand(min>max)` is `assert(false)` followed by a
release build that still constructs the distribution over inverted bounds (`RNG.h:48–52`). The
port threw a `RangeError` _out of `RAND`_, so a script or bonus path with inverted bounds aborted
its caller's whole update — and logged nothing (rule 12). It now reports the inversion and rolls
the bounds in order: one draw, like upstream, with a defined result instead of undefined
behaviour. Two pins had encoded the old readings (`rng.test.js`'s "throws", `effect.test.js`'s
"resources irrelevant when IsVariable") and both were corrected against the oracle.

**BG2 numbers in shared code.** The damage and CastingGlow opcodes are `EffectRef`s upstream,
resolved off the running game's `effects.ids` (`Spell.cpp:129`, `:239`, `:307–312`). The port
hard-coded 12 and 140 with no seam — correct for BG2:EE, silently wrong for any other game
(rule 15) — and never said so. They now resolve through `services.effectRef(name)`; the BG2 values
remain documented defaults, and asking without the seam reports it once.

**Small laws.** `SlotCount`/`SlotCountWithBonus` are `ieWord` and upstream casts every store
(`Spellbook.cpp:726,731–732`); the port stored the un-narrowed sum. `Spellbook`'s constructor runs
`InitializeSpellbook()` itself (`:29–31`); the port depended on `boot.js` having called it, so a
book built before boot kept the wrong book count. `GetCastingDistance` now logs the
"Cannot retrieve spell header!!!" ERROR its `getProjectile` sibling already logged
(`:344–348`). `VEFObject`'s single-object schedule no longer dereferences a null game
(`VEFObject.cpp:29–32`). `Projectile`'s `Ticks2Ms(1)` derives 1000/`defaultTicksPerSec` from the
time seam and names a missing one, instead of a bare 66. The iwd2 magic-resistance branch
displays the `ROLL16` roll line (`EffectQueue.cpp:974–977`). And `Effect::equals` follows the
`else`-binds-to-the-inner-`if` reading (`Effect.cpp:128–131`): a matching variable name still
compares the resource fields, which is what `removeEffect` relies on.

**Docs.** `specs/casting-time.md` still mapped the casting-time block to
`spells.js spellCastingTicks(...)`/`continueCast` and claimed spellbook casts had no casting
window; the live path is `Scriptable.spellCast` driven from `castSpell`. The spec cites that now,
and the VVC/tint services FXA-1 restored are pinned (`createGameDataServices` must define
`audio`/`getPalette16`/`getDictionary`) so they cannot quietly disappear again.

Pins: `packages/engine/test/r1686-wave10-effects.test.js` (12 cases) and the corrected
`rng.test.js` / `effect.test.js` cases. `w10-effects` reads 13 fixed / 24 open.

## r1687 (2026-12-03) — wave-10 items batch: one XP→level law, no invented level, and the failure paths report

Ten `w10-items` LOW rows (`W10-ITEM-9`–`-14`, `-16`–`-19`; `-7`, `-8`, `-15` stay open). The batch
had two shapes: a law written twice, and a guard that cannot be seen to be wrong.

**One law, one home.** `GetNextLevelFromExp` is a single function upstream (LUCommon.py:250–260).
The port had it twice — `CharGen.getLevelFromExp` and a copy in `LevelUp.js` — and only the CharGen
copy reported an unknown class row, so a level-up from the core silently fell back to the table cap.
`LevelUp.getNextLevelFromExp` delegates now.

**An invented floor.** All three call sites wrapped the table's answer in
`Math.max(level + 1, getNextLevelFromExp(…))` — a floor upstream does not have. On a consistent
`xplevel` the floor and the table always agree, which is why it looked harmless; on an edited or
level-drained save the table can name a _lower_ level, and `GetLevelDiff`'s `max(0, Level - current)`
(LUCommon.py:80–145) is the only clamp upstream applies. The pin therefore builds a deliberately
inconsistent table (`[0,100,50,400]`, base level 2, XP 60 → the table says 1) so the old floor fails
the run instead of the assertion restating the implementation.

**Base vs modified.** The dual-class "at least level 2" gate is
`GemRB.GetPlayerStat(actor, IE_LEVEL)` with no base flag — the MODIFIED stat
(`GUIScript.cpp:6127–6132`, GUICommon.py:638–641). Reading `getBase` let a drained level-1
character dual-class, exactly the case the gate exists for.

**Silence in the failure paths.** `GetCombatDetails`' missing hitting header logs
`"…could not find the hitting header!"` before returning the empty dict (GUIScript.cpp:12112–12115)
and a missing weapon `Item` logs `"…missing or invalid weapon item equipped!"` and returns the dict
_without_ `DamageOpcodes` (:12173–12178); the port did neither, so a stat window could show an empty
page with nothing in the console (rule 12). `Item.getProjectile` likewise reported nothing when the
projectile server had no entry for an index, turning a bad `ProjectileAnimation` into a ranged attack
that simply did nothing.

**Fatal means fatal.** `SetSlotCount`'s second call is upstream's `error("Core", "Inventory size
changed???")` (Inventory.cpp:222–231, Logging.h:39–43). The port logged and then overwrote `Slots`,
throwing away every item the inventory held; it throws, and the caller is the one that has to be
wrong.

**Pins that masked their subject.** `r1641-levelup-hp.test.js` stubbed `hpclass.queryField` to the
constant `"hp_fighter"`, so the EE kit row `W10-ITEM-1` restored (LUCommon.py:389–404) could regress
with the suite green; `boot.test.js` pinned `damageRange` as `max >= min`, which any function
satisfies. The `hpclass` stub is name-keyed now, a new case drives `SetupHP` through
`DWARVEN_DEFENDER`→`HPBARB` (12 HP where the fighter die gives 10), and the `damageRange` pin states
the exact formula. `damageRange`'s own comment no longer claims a GUIREC.py counterpart it never had.

Pins: `packages/engine/test/r1687-wave10-items.test.js` (8 cases), the strengthened
`r1641-levelup-hp.test.js` and `boot.test.js` assertions. `w10-effects` reads 23 fixed / 14 open.

## r1688 (2026-12-03) — wave-10 opcodes: the EFF versions, the UseAsLibrary branches, and two invented invocations

Seven `w10-effects` LOW rows (`W10-OPC-3`, `-7`, `-8`, `-9`, `-10`, `-13`, `-14`). Every one was a
place where the port had replaced an upstream mechanism with something that _looked_ equivalent.

**A version sniff replaced by a refusal.** `EFFImporter::Open` reads the 8-byte prefix and treats
anything that is not `"EFF V2.0"` as version 1, rewinding so `GetEffectV1` decodes the 48-byte
BG1-era record from offset 0 (`EFFImporter.cpp:28–33`, `:75–84`). The port threw
"unsupported signature (V2.0 only)", so no legacy `.EFF` could load at all — and a pin enforced the
throw. The sniff is back and the pin now asserts the two paths.

**Branches behind a feature and a config flag.** `PutEffectV2` writes the real signature under
`HasFeature(GFFlags::RULES_3ED)` (:198–202) and, in `core->config.UseAsLibrary` mode, un-expires a
`JUST_EXPIRED` effect (:211–222), forces `Parameter5` to 0 (:241) and writes the FirstApply marker
as `Parameter5 ? 1 : 0` (:262–266). The port had neither flag: IWD2-written records lost their
signature, and a library round-trip silently expired effects. `putEffectV2` now takes
`{ hasFeature, useAsLibrary }` exactly as `importEffect` already did.

**Loops whose shape is the behaviour.** `fx_remove_spell`'s case 1 is a `do {} while
(HaveSpell(…, HS_DEPLETE))` — the body runs at least once — and case 2 is `while
(fx->Parameter1--)`, where the _persisted_ effect field is the counter, so the terminating test
leaves 0xffffffff behind (`FXOpcodes.cpp:5274–5280`). The port used a `while` for one and a local
counter for the other, so the field was never mutated. Both shapes are back; the do-while is bounded
by `countSpells + 1` (`Spellbook.cpp:187–215`) and both are clamped by `MAX_DEPLETE_ATTEMPTS` with a
report, because rule 21 forbids trusting a book (or a save) to make the loop terminate.

**An invocation that invented its own receiver.** The casting-glow opcode called
`Projectile.prototype.getStartOffset.call({ services: { hasFeature } }, target)` — a fabricated
`this` that answers exactly one question today and would silently pass `undefined` for any field the
law grows tomorrow. The law is the only thing needed, so it is now the exported
`getStartOffsetFor(services, actor)` (the single service it reads is `PST_STATE_FLAGS`,
`Projectile.cpp:2193–2252`) and `Projectile.getStartOffset` delegates to it.

**Two idioms for one ref.** `target->ApplyEffectCopy(fx, fx_sparkle_ref, …)`
(`FXOpcodes.cpp:4597`) has one representation; the port passed an inline
`{ name: "Sparkle", opcode: -1 }` at that one call site, and an opcode −1 copy is dropped by the
fallback `resolveEffect` (`ref.opcode`). It resolves through `ctx.resolveEffect("Sparkle")` like
every sibling. `fxDisplayString`'s missing `SrcManager` seam also reports once per resource now
(rule 12) instead of silently skipping the whole SRC path.

Pins: `packages/engine/test/r1688-wave10-opcodes.test.js` (7 cases), plus the re-pinned
`eff-decode.test.js` "foreign signature" and `fxopcodes.test.js` casting-glow cases that had
encoded the port's own reading. `w10-effects` reads 30 fixed / 7 open.

## r1690 (2026-12-03) — trading in BG2:EE: the store pane's focus handler, the async store open, and a moneyed debug party

Reported live: "trading seems broken". It was — and the cause was a port invention, not a missing
feature. Walking the real path in `AR0706` (`?debug=1`): clicking Perter runs `shop05.dlg` →
reply spans work → "Let me see what you have in stock" → the End button takes the state-3
transition `StartStore("shop05", LastTalkedToBy())` → the `SHOP05.STO` pane opens with 23 rows,
the party column, prices and encumbrance. Marking the Composite Longbow even fills COST (1400),
but BUY and SELL did nothing: no gold, no item, and not one log line.

**The press unmarks the row.** `CreateTopWinLoader` registers the pane's selection handler as the
window's _focus_ handler (GUICommonWindows.py:190–192 `window.OnFocus(selectionHandler)`), and
`Window::DispatchEvent` focuses a window on every press, before the release (Window.cpp:395–398)
— so `UpdateStoreShoppingWindow` (GUISTORE.py:435–465) runs in the middle of every BUY/SELL click.
Upstream only re-ranges the two bars and calls `RedrawStoreShoppingWindow`; what is _marked_ lives
in the engine's SHOP_SELECT bits (`IsValidStoreItem(pc, i, ITEM_STORE) & SHOP_SELECT`,
GUISTORE.py:1193–1195) and a focus cannot touch it. The port had modelled that state in two
`selected` Maps and its `selectPC()` wiped them (and rewound the bars) on every call, so the focus
inside the click unmade the mark, `redraw` disabled the button again, and the release over a
disabled target is absorbed (Window.cpp:585–588) — `transact()` was never reached, silently. Both
`bindStoreShoppingWindow` and `bindStoreStealWindow` now mirror their `UpdateStore*Window`
counterpart: refresh only, keep the marks and the scroll positions; `refresh()` still prunes rows
that left stock or eligibility, which is the SHOP_SELECT recomputation upstream does in
`RedrawStoreShoppingWindow`. Pin: `packages/engine/test/r1690-store-focus-keeps-selection.test.js`
(4 cases; the old handler fails three of them).

**The second open that wasn't needed.** Every store open also logged
`error [GUISTORE] OpenStoreWindow: no store session on svc`: the EF_OPENSTORE dispatch calls the
module in the same tick, while the host's pane open waits for the async store-session prefetch, so
the canonical call ran against a session-less `svc` and the host opened the same pane a moment
later. This is the one place the port genuinely cannot copy upstream's sync `GemRB.GetStore()`
(GUISTORE.py:195): the store's item records come through the host's asynchronous filesystem, and a
sync dispatch cannot wait for them. Deviation, thinnest seam (boot.js handleEventsLoop `runGUI`):
the seam logs the deferral at DEBUG and lets `storeEvents.onOpen` — the async continuation, which
calls the same ported `openStoreWindow` — be the only open. Nothing else about the store path
changes; a headless boot without a host still opens no pane, as before.

**Money for the demo party.** `?debug=1` creates the preview party from scratch (no GAM), so it had
0 gold and no shop could be exercised beyond looking at it. The host now starts that party with
**9000 gold** (`apps/game/main.js`, `DEBUG_PARTY_GOLD`) by setting `Game::PartyGold`, the same field
`GAMImporter` fills from a saved GAM (GAMImporter.js:137) — plain state, no new mechanism, and it is
applied to the debug party only (a real campaign, chargen hero or loaded save keeps its own gold).
The line is logged (rule 12) so the harness state is visible in the console.

Verified live after the fix: BUY Composite Longbow → gold 9000 → 7600, `BOW01` in the backpack,
stock 5 → 4; SELL Potion of Healing → 7600 → 7622, slot emptied; DONE closes the pane, clears
`Interface::CurrentStore` and unpauses; talking again reopens the shop. Ledger:
`found-issues-archive.md` W10-UI-41 (the focus handler) and W10-UI-42 (the duplicate open).

## r1689 (2026-12-03) — wave-10 effects tail: the dual-class casting, the reactivation, the item caster level and two file-shape rows

Five `w10-effects` rows (`ITEM-7`, `ITEM-8`, `ITEM-15`, `OPC-4`, `OPC-17`), and four of them were the
same lesson: a law that lives in the GUI is not a law the engine has.

**Laws stranded in the window flow.** `DCMainDonePress` strips the old class's casting
(DualClass.py:167–172) and `ReactivateBaseClass` gives the base class back once the new one
overtakes it (LevelUp.py:506–601). Both existed only in `GUIScripts/` in the port — and the core's
own entries (`eng.dualClass`, `eng.levelUp`) are the documented path for anything that is not the
authored window, so they produced characters that still cast their old class's spells, or that
never got their proficiencies/THAC0/saves/slots back. `ReactivateBaseClass` was the worse of the
two: `prepareLevelUpActor` _computed_ `reactivatedClass` and `levelUpActor` destructured it away
(`reactivatedClass: _reactivatedClass`), so the value and the work that produced it were both
thrown out. Both laws live in the core now; the GUI reports only what the core cannot know
(`NewMageSpells`) and supplies the GUIScripts-only helpers as injected seams — each one reports
itself when missing, so a seam regression is visible rather than silent.

**A constant where upstream reads game data.** `Item::GetEffectBlock` takes its caster level from
`gamedata->GetMiscRule("ITEM_CASTERLEVEL")` (Item.cpp:66), and the item damage scan resolves
`Damage` through `effects.ids` (Item.cpp:255). The port had a bare `10` and a `() => 12`. That is not
only a cross-game hazard (rule 15): it was _live_ on BG2:EE too, because
`Inventory.addSlotEffects` passes the actor services (which carry no `casterLevel`) while
`Actor.useItemPoint` reads the misc rule — the same item could produce effects at two different
caster levels depending on which path equipped it. The misc rule is read from the services'
`gameData`, a caller-resolved value still wins, and both defaults name themselves once.

**Two file-shape rows, no behaviour.** `IWDOpcodes.js` and `PSTOpcodes.js` were double-spaced
line-by-line — every code line followed by a blank, inside comment runs too — so the files were
~2× their real length and every `file:line` cite in the docs pointed at twice its upstream relative
position. They are single-spaced again (4246→2676, 1560→957) with a blank line before each
declaration/comment block; the transform was verified byte-identical modulo whitespace before it was
written. And the DisplayString over-colour (`Color(fx->Parameter2)`, FXOpcodes.cpp:4540) plus the V1
`Parameter1` width had no pin at all — both are pinned now.

Pins: `packages/engine/test/r1689-wave10-effects-tail.test.js` (7 cases). The `gui-dualclass.test.js`
seam stub gained the third `dualClass` argument it had dropped. `w10-effects` reads 35 fixed / 2 open
(`OPC-15` handler renames, `OPC-16` optional-seam calls).

## r1691 (2026-12-01) — the suite reports memory problems, not memory narration

The per-test memory accounting (r1631) was right about _what_ to measure and wrong about
_how much to say_: the probe emitted a `[mem] summary …` line for every test-file process,
so a clean 895-file run was buried under ~900 lines of "peak=18M net=+4M (nothing grew)",
and the per-test floor of 50 MB named ordinary engine tests. The gate is only useful if a
green run is quiet and a red line is a real problem.

Owner threshold: **report a single test only when it adds more than 200 MB** in one
instance, and call it a leak at 500 MB. Per-file summaries are no longer unconditional —
a file earns one only if it hid a leak-tagged test, peaked near the 1 GB heap cap (rule
19, default 1000 MB), or grew overall by more than the warning threshold. The 4 GB-ceiling
line (rule 22) is unchanged and always prints. Thresholds moved into
`scripts/test-memory-policy.mjs` as pure functions (`thresholdsFromEnv`, `jumpVerdict`,
`summaryWorthReporting`) so they are pinned by
`scripts/test-memory-policy.test.js` (9 cases: defaults, env overrides, a junk value
falling back rather than silencing the probe, 60 MB silent, 210 MB reported-not-leak,
600 MB ArrayBuffer-only leak, healthy file silent, problem file summarised) instead of
being eyeballed in a full run. `GRB_TEST_MEM_WARN_MB` / `_LEAK_MB` / `_PEAK_MB` still
override. The probe also no longer retains every jump: only jumps past the threshold, at
most 32 (rule 21 — the accounting must not become the leak).

The reporter keeps its problems-only contract and prints one `Memory: clean (no test added
over 200 MB, no file near the ceiling)` line at the end of a clean run, so a _quiet_ run
still proves the check ran instead of being indistinguishable from a disabled probe.

Measured on the full suite: 1 memory line in the whole run (`ee-real-data.test.js`
peak=286M net=+237M — a genuine >200 MB file growth), down from ~900. Note that run's 134
failures are **not** from this change: the tree carries an in-flight `boot.js` edit whose
`gameData?.services?.setEffectRefResolver?.(…)` (boot.js:2393) runs before `gameData` is
declared later in `bootEngine`, so every real-data boot throws `ReferenceError: Cannot
access 'gameData' before initialization`.

## r1690 (2026-12-03) — wave-10 plugins: the WAV sample path, the ieWord variance, HasAltTLK, the invented KEY signature and the ZZ weapons

Eight `w10-plugins` rows, seven fixed and one disproven. The batch is mostly about _readers that
refused to read_ and one invented format version.

**A format version that does not exist.** `KEYImporter` compared `strncmp(Signature, "KEY V1  ", 8)`
once (`KEYImporter.cpp:102`). The port had invented an "Enhanced Edition `KEY V1.1`" signature with
its own `UnsupportedFormatError`, and a test pinned the invention — so the port could report a
version that neither GemRB nor NearInfinity (`KeyFile.java:97,600`) knows, while a genuinely odd
file got that answer instead of the real one (a bad signature). The invented branch is gone.

**The sample path declared a host seam.** `RawPCMReader::read_samples` and
`ReadSamplesIntoChannels` (`WAVReader.cpp:57–110`) are the reader: a bounded read, a sample count,
and the 8-bit unsigned→signed conversion that only exists because the file format is unsigned. The
port said the host decodes WAVs natively and stopped there — which made an engine law (the 8-bit
conversion) depend on which host was running. Both methods are ported, `is16bit` comes from the
container's own `wBitsPerSample` (:158–159), and the pin covers 16-bit, truncation, 8-bit and the
planar split.

**A missing instance of the same `ieWord` lesson.** r1625 fixed `Ambient::GetTotalGain`'s 16-bit
truncation and left `GetTotalInterval` alone, although upstream writes the same `ieWord var` before
the spread (`Ambient.cpp:27`). Only intervals past 132 s diverged, which is why it survived.

**An abstract method with no concrete answer.** `HasAltTLK` is `return Language`
(`TLKImporter.cpp:426–431`) — the alternate `dialogf.tlk` exists exactly when the install is not
English. The port's Interface comment already described that law, but the concrete importer never
implemented it, so `StringMgr`'s abstract throw was the only code path. It answers now.

**Two loaders that trusted their input.** A `default.tot` that is not a whole number of segment
records is defective (`TlkOverride.cpp:310–337`): upstream logs, forgets `AuxCount` and starts a
fresh file. The port served whatever the half-read segments contained. And IWD1's `ZZ*` weapons
carry their bonuses in their _name_ — 3rd character the target, 4th the bonus
(`ITMImporter.cpp:97–130`) — which the port never read, although the `zzweaps.2da` it needs is
already vendored. Both are ported; boot hands the Item loader a late-bound EffectRef resolver
because the opcode registry is built after GameData (the same lazy idiom as the `audio` seam).

**The 13 silent catches.** Rule 12 does not have an exception for cleanup or probe misses: the
platform adapters now report at debug through an injected `log` hook, and the static cache census
takes a hook of its own (a static has no instance logger). `PLG-19`'s 25 % master volume stays as it
is, marked `disproven`: GemRB has no global output scale and the value is an owner decision
recorded in-code.

Pins: `packages/engine/test/r1690-wave10-plugins.test.js` (6 cases), plus `key.test.js`'s
foreign-signature case re-pinned. `w10-plugins` reads 0 open.

## r1692 (2026-12-03) — the quiet test reporter gains a liveness line every 100 tests

Owner directive: the problems-only reporter (r1691) made a healthy run indistinguishable from a
hung one — a full suite takes ~75 s on four workers and prints nothing until the totals line. The
reporter now counts finished test **cases** and emits one `[progress] N tests done: a passed,
b failed, c skipped` line at every multiple of 100.

- Counting is on `test:pass`/`test:fail` events whose `data.details.type` is `"test"` (leaf
  cases); file/suite wrappers close after their cases and must not advance the count, or the mark
  would drift by one per file. Skipped/todo cases keep their own count instead of counting as
  passes, so an all-skip run does not report progress as success.
- The line travels as a `test:diagnostic` event through the same `spec()` pipe the memory lines
  use: a raw reporter event yielded without that pipe reaches the output stream as an object and
  throws `ERR_INVALID_ARG_TYPE`, so house lines must be diagnostics rendered by `spec()`.
- The problems-only contract is intact: nothing prints between the marks, and a run under 100
  cases prints nothing at all, which the pin asserts explicitly.
- The formatter (`progressLine`) and the mark (`PROGRESS_EVERY = 100`) are exported pure values so
  the behaviour is pinned headlessly (`scripts/test-reporter.test.js`, 5 cases) rather than
  eyeballed in a full run. Measured on the real reporter: a 168-case run prints exactly one line.

## r1693 (2026-12-03) — wave-10 `w10-services`: one home per rule (formatter, KEY key, search path) and the "verified" tier stops counting phrases

Eleven `w10-services` LOW rows: ten fixed, one `disproven` (`SVC-7` was stale — the override mount
landed in r1664 and the row still described the pre-r1664 caller). The area reads 0 open; the wave
now stands at 130 fixed/disproven of 166 LOW, with `w10-guisc` (33), `w10-effects` (2) and one
plugin row left. Pins: `packages/engine/test/r1693-wave10-services.test.js` (9 cases) and the new
`scripts/verify-status-core.mjs`.

**Three findings were the same mistake: two homes for one rule.**

- The fmt-lite existed twice (`MainLogger.logFormat` and a private copy in `Logging.js`). `{fmt}` is
  what upstream formats through everywhere — `FixedSizeString::Format` (`CString.h:156–165`) and
  `Log(level, owner, fmt, ...)` (`Logging.h:31–36`) — so it now lives once in
  `core/Strings/Format.js` (`fmtFormat`, `fmtArity`, `formatToN`) and `logFormat` is a thin wrapper
  that keeps its additive contract (extra arguments are appended, not dropped).
  `FixedSizeString` gains the members it was missing: `npos` (:115), `format` via `formatToN`,
  `isEmpty` (:236), `toBool` for `explicit operator bool` (:242), `toStdString` (:247) and the
  `begin`/`end`/`bufend` iterator protocol (:252–263).
- The chitin.key index had two key formats (`RESREF:type` in the tool-facing view, `RESREF\0type` in
  `KEYImporter`), so a `has()` built from the wrong pair answered false for every query. `keyMapKey`
  is exported and the view indexes with it; `keyOf` exposes the format instead of callers rebuilding
  one.
- The unhardcoded mount lived outside `initializeSearchPath`, the function upstream owns
  (`Interface.cpp:388–399`), so its `unhardcoded`/`sharedUnhardcoded` parameters were dead code and
  the mount ran for every install: a non-BG2 game silently received BG2's `clastext.2da`, `k_m_*.2da`,
  `lightb.pro` through the lowest-priority source (rule 15). The mount moved into the search path as
  `mountUnhardcoded`, gated by the detected GameType like the override sets. One deviation surfaced
  and is now handled explicitly: upstream _throws_ on a missing `chitin.key` (`:381–386`), so its
  unhardcoded mounts always ran; the port keeps going on a bare filesystem (harness boots) and
  `initializeSearchPath` returns before them — `createGameSources` re-mounts the same type-gated sets
  on a keyless boot, otherwise every engine table (starting with `itemtype.2da` → `ItemTypeTable`)
  vanished.

**Numbers in engine code.** `bg2TimeStruct()` carried a literal copy of the BG2 `gametime.2da` rows,
i.e. game data inside `core/` (rule 15), which only bit consumers that boot had not wired. It now
parses the vendored `unhardcoded/bg2/gametime.2da` through `timeStructFrom2da` (bg2 and bg2ee ship
identical rows) and throws by name if the vendored entry is missing instead of returning zeros.

**`float_t`.** `GetOrient` computed its angle/`M_PI_8`/segment in double where upstream's locals are
single-precision (`Orientation.h:106–111`, and `float_t` from C `<math.h>` is `float` at
FLT_EVAL_METHOD 0). Rounding through `Math.fround` is not cosmetic: (283, 1410) is S upstream and SSE
in double, (2587, −1719) is ENE not NE, (2891, 1921) is ESE not SE — all three are pinned.

**Dead tooling (rule 16 / rule 4).** `scripts/capture-warnings.mjs` was a `@grb/sim`-era probe
importing the deleted `packages/core` — deleted. `port-ledger.mjs` still carried a 25-entry
`PARSER_TARGETS` map into `packages/core/src/formats/`; the `existsSync` guard behind it could never
fire, so it is gone (an importer's decode path is tracked by its own plugin entry). `tools/iesdp-mirror.mjs`
wrote third-party bytes into `docs/refs/iesdp/`, a tree the policy removed on purpose: it now writes
`_blobs_/iesdp-master` and refuses any other target with a thrown error.

**The truthfulness defect under the audit itself.** `verify-status.mjs` counted a `verified,
unit-tested` marker by regexing the phrase, so the report advertised "720 verified / 100 %" while
nothing tied a marker to a test. A marker must now name its pin — `verified, unit-tested
(<file>.test.js)` with that file present under `packages/engine/test` — and unpinned markers are
reported instead of counted. The counting law moved to `scripts/verify-status-core.mjs` so it is
unit-pinned. Result on the current tree: **225 pinned, 494 unsupported (473 naming no test at all,
21 naming a missing file)**. The report states both figures; the debt is now visible rather than
rounded up. Closing those 494 is its own sweep (each needs a real test or the marker dropped), and
the r1690 plugin header's "0 open" claim was corrected in the same pass — `PLG-3` (the ACM
whole-sample `Int16Array`) is still open, so the wave's open count is 36, not 35.

Full suite green: 5657 passed / 0 failed / 214 skipped (peak 1.73 GiB under the 4 GiB guard).

## 2026-12-02 · Fail closed when the RSS ceiling cannot be enforced

On macOS, the RSS guard now requires process visibility before launching a job and exits on a failed sample. It uses both parentage and the job's process group for accounting and cleanup. The watchdog fixtures use bounded retention and duration so they remain safe even if the guard cannot signal them. See the [memory guard review](audit-memory-guards-2026-12-02.md).

The portrait buttons still wrap and skip rows of the other gender as in `GUIScripts/GUIPortraitCommon.py:213–233`. The JS port limits the search to one table traversal and logs when it finds no match. The real BG2:EE chargen test pins both directions.

## 2026-12-02 · CHU audit fixes and bounded diagnostics

The authored pregame options now reuse GUI dictionary bindings (GUIOPTControls.py:31–125), and the HUD follows the factory load order (MessageWindow.py:26–61). CHU table and record bounds are checked before reads, with the exact 36-byte named-window stride retained for installed BG2:EE data. Manager-scoped alias collisions preserve GemRB's per-window lookup through overlapping JS window managers. See the [CHU audit follow-up](audit-chu-bg2ee-2026-12-02.md).

The browser plays original BG2:EE WebM files through a platform adapter. Interface.cpp:2107–2248 supplies the modal and lifecycle rules. Promise completion replaces GemRB's blocking playback on web. HTTP streams and file-backed object URLs avoid copying a whole movie into the diagnostic or resource cache.

GemRB's LogMessage is formatted data. This port adds structured diagnostics, so it now snapshots them with fixed budgets before any consumer sees them. The host also removed its unused listener queue and releases pregame window buffers and reboot-owned caches. See the [memory guard review](audit-memory-guards-2026-12-02.md).

## 2026-12-02 · CHU drawing targets and session lifetime

View.cpp:237–254 can skip drawing before a window's WillDraw pushes the target. For the port's lazy buffers, a failed allocation can also skip the push. Window.js now pops only after a completed draw. The offscreen pass may remove its final target so a screenshot cannot leak into presentation. Ordinary pops retain the final presentation target as in Video.cpp:106–114.

The web host presents the scaled scene once. The world raster is temporary workspace during rendering and both buffers are destroyed on reboot. CSS viewport changes fit the existing fixed game mode without touching its drawing surface or CHU geometry. Boot cancellation removes session listeners. The CHU importer already reads label strings synchronously, so the HUD can initialize without a separate prefetch pass. See the [CHU performance follow-up](audit-chu-performance-follow-up-2026-12-02.md).

## 2026-12-02 · SDL_CaptureMouse on the web host

GemRB captures the mouse on every press and releases it when the last button goes up (EventMgr.cpp:259–274, SDL20Video.cpp:1112–1115). The SDL shim had no host hook, so each click logged `SDL: SDL_CaptureMouse is not supported`. The browser's equivalent is Pointer Events capture, so `canvasMouseCapture` (platform-web/video.js) now backs `SDL_CaptureMouse` in the SDL driver and `Video::CaptureMouse` in the canvas and Pixi drivers. It is a platform-boundary seam (mouse input), not an engine change. The engine handles a press one frame after the host saw it, so the capture targets the pointer of the latest canvas press. If that pointer is already up, the call is a no-op, because SDL's capture would have ended at the same release. A real browser refusal is logged, and the SDL shim now sets an SDL error when the host refuses the change.

## 2026-12-02 · SDL proxy audit: the driver runs on @grb/sdl unchanged

The [SDL proxy audit](audit-sdl-proxy-2026-12-02.md) moved the remaining web differences out of the engine's SDL driver and into `@grb/sdl` and the web adapters. For browser rules, SDL2's own Emscripten backend is the reference. `SDL20VideoDriver::Init` now runs the upstream gamepad block, and `CreateSDLDisplay` reads `core->config.ScaleQuality` (SDL20Video.cpp:88–111). `createSDLVideo` installs `CoreSettings` defaults as `core->config` before `Init`, because the web host has no GemRB.cfg. The textures follow the scale-quality hint as in SDL_render.c, so the default `best` samples linearly. This only shows on scaled copies, because the video mode equals the logical size.

Ctrl+V uses GemRB's own clipboard branch (SDL20Video.cpp:1015–1027). The host holds the keydown until the browser's paste event fills the shim's clipboard mirror, and the paste→TEXTINPUT stand-in is deleted (rule 13). Like GemRB, only Ctrl paste works; Cmd+V on macOS no longer pastes. The refresh rate is measured before `CreateSDLDisplay`, so the scroll speed scales to the display (Interface.cpp:1006–1010). The display is created at the host's video mode, so the host `resize` that rewrote driver internals is deleted. The only SDL-side omission left in the driver is the KMSDRM soft-fullscreen probe, which is dead code on this platform.

## 2026-12-02 · macOS Cmd+V reaches GemRB's Ctrl+V paste

Owner decision, revising the entry above. GemRB pastes only on `KMOD_CTRL`+V (SDL20Video.cpp:1015–1027). A Mac browser fires its paste event for Cmd+V and never for Ctrl+V, so the strict 1:1 path left Mac players with no way to paste. On macOS, `sdl-input.js` now holds Cmd+V the same way as Ctrl+V and delivers it as the Ctrl+V keydown: the GUI modifier bits are replaced by `KMOD_LCTRL` in the event and in `SDL_GetModState`. The seam is input-only and limited to the paste chord. Other Cmd shortcuts are untouched, and nothing in the engine changes. Detection uses the host platform, and `createSDLInput`'s `macPaste` option can override it.

## 2026-12-02 · SDL proxy round 2: the union, touch and gamepads (AGENTS.md rule 23)

Owner directive, now rule 23: `@grb/sdl` supplies every input and output capability the literal driver needs, quirks included, and the driver is not edited for the web. Round 2 of the [SDL proxy audit](audit-sdl-proxy-2026-12-02.md) added three things:

- `SDL_Event` became a byte-exact C union. The driver reuses one event (`SDLVideo.cpp:50`), and upstream reads `event.jdevice.which`, `event.tfinger.pressure` on gestures and `event.key.keysym.sym` on every event.
- Touch now goes through SDL_touch.c and SDL_gesture.c in the proxy.
- Gamepads now come from the browser Gamepad API, read during `SDL_PumpEvents`.

The three JS workarounds for union reads in the driver went back to upstream's literal reads. The C float values surfaced a real port bug: finger coordinates are `int` in `ScreenEvent` and are truncated from the float product (S14). The driver's DOLLARGESTURE branch stays the upstream TODO, and the proxy never sends one (no dollar templates are recorded).

## 2026-12-02 · Tooltip right curl gap: the paper reaches the curl

`TooltipBackground::Draw` clips the unrolled paper to `animationPos + 1 − leftW − rightW` (Tooltip.cpp:57–58) and draws the right curl at `animationPos − 1` minus its xpos (:64–66). The paper only meets the curl when the curl's xpos is `w − 1`, which holds for classic TOOLSCRL (w 10, xpos 9; the curls overlap the paper by 1 px). BG2:EE's TOOLSCRL curl is w 15, xpos 7 (its 3 rightmost columns are transparent), so upstream leaves a 6 px hole between the paper and the right curl. GemRB shows the same hole on EE data. `Tooltip.js` now sets the clip width to `animationPos − rightbg.Frame.x − leftW`, which ends the paper 1 px inside the curl's drawn left edge. For classic art this is the same number as upstream, and a test pins that. This is a marked port deviation for a data-dependent upstream bug. It uses only sprite geometry, with no game-specific branch (rule 15). Remaining limit: a maximum-width EE tooltip (text near `MaxTextSize`) unrolls past the 182 px paper raster itself, which upstream also does. This fix does not cover that case.

## 2026-12-02 · Spell EffectRefs resolve through EffectQueue::ResolveEffect

A live AR0601 boot logged `effects.ids ref damageOpcode not supplied`. Upstream's `Spell.cpp` resolves `{ "Damage", -1 }` (:41, :310) and `{ "CastingGlow", -1 }` (:128) through `EffectQueue::ResolveEffect`. The port's `effectRef` seam (r1686 W10-FXA-9) only took a `services.effectRef(name)` that no caller ever supplied. Every caller (actor services, fx services, IWD opcodes) already carries `resolveEffect`, so `Spell` now looks the opcode up by the upstream ref name. An explicit `effectRef` still wins, and the BG2 constant stays only as a logged last resort when neither seam resolves. Other lines in the same boot log were all accepted or upstream-identical; the new ones (SAVEWIZ/NPCLEVEL/CLABPR01 padded 2DA signatures, the `CHMB2` sound table) are added to `known-issues.md`.

## 2026-12-02 · StringSize kerning matches RenderLine (TTF tooltip wrap)

`Font::StringSize` subtracts kerning only once `lineW > 0` (Font.cpp:589), that is, only after the line's first word is committed. `RenderLine` measures each word alone for its fit check (:426) and then kerns every pair inside the word while drawing (:454). So a word's measured width misses its inner kerning, while the same word inside a longer string gets it. BAM fonts have no kerning (base `GetKerningOffset` returns 0, Font.h:180), so classic data never shows this. BG2:EE's TTF TOOLFONT kerns "Wo" by 1 px: `Tooltip::SetText` sized "Circus Worker" at 89 px, RenderLine judged "Worker" at 47 px after 43 px of "Circus " (90 > 89) and wrapped it, and the centering offset used the 89 px single-line width, so both lines drifted. GemRB shows the same wrap on EE data. `Font.js` now kerns a pair exactly when RenderLine does: the previous char is not whitespace. Every measured width then equals the drawn width. This is a marked port deviation with no game branch (rule 15), and it is a no-op for kerning-free fonts. It is pinned in `font-render.test.js` and was checked live on the EE boot (AR0601, TTFFont tooltip: one line, centered).

## 2026-12-02 · r1698: GemRB's SDLAudio driver runs literally on an SDL_mixer proxy

Owner request: check the remaining shims (audio, filesystem, …) so that GemRB's own code runs on them. Report first (rule 20): [audit-platform-shims-2026-12-02.md](audit-platform-shims-2026-12-02.md).

Audio was a home-grown simulation. `boot.js createHostAudioBackend` imitated SDLAudio over Web Audio nodes: it guessed "finished" from the header length, stole the oldest channel when all were busy (SDL_mixer never does), had the browser decode every sound asynchronously, and parked `MusicLoop` until a host decode landed. Following rule 23, the fix ports `plugins/SDLAudio/{SDLAudio,ChannelManager,RingBuffer}` literally and makes `@grb/sdl` supply SDL2's audio device, `SDL_AudioCVT`, `SDL_MixAudioFormat` and the SDL_mixer subset GemRB calls (`SDL_audio.js`, `SDL_mixer.js`), with SDL_mixer 2.x semantics:

- `mix_channels` with fades, expiry and looping.
- `Mix_PlayChannel(-1)` never steals a channel.
- A finished channel loses its effects.
- `Mix_SetPosition`'s stereo law, including the L/R swap past 180° that explains GemRB's "+180°" comment.
- A `Mix_HookMusic` hook runs whatever `Mix_PauseMusic` says.

`platform-web/sdl-audio.js` is the audio hardware. As in SDL2's Emscripten backend, a `ScriptProcessorNode` pulls the device on the page thread. The context runs at 22050 Hz, SDLAudio's own rate. At other device rates SDLAudio's `len * cvt.len_ratio` resize (SDLAudio.cpp:240) can add a fractional frame and misalign the music ring. The owner's 25% default volume is the host output gain.

Sounds and music now go through GemRB's readers, synchronously. `createSoundMgr` dispatches ACM, Ogg or RIFF the way `GetResourceHolder<SoundMgr>` does, and `OGGReader` gets `read_samples` over a libvorbisfile shim (`vorbisfile.js`). That shim wraps `@modplayjs/stb-vorbis`, a synchronous pure-JS stb_vorbis port: BSD-3 (GPL-compatible), no platform APIs, and it is the engine's first npm dependency. It is a decoder library in the place of libvorbis, like fflate for zlib. BG2:EE's `.acm` music is Ogg too, so the old host decode seam, the `ready` park and the MP-D9 rate re-derive are deleted (rule 13). The remaining raw-byte `audio.playSound` paths (script sounds, speech, early boot) now go through `AudioPlayback` (Playback.cpp, GSUtils.cpp:524–545). The host no-op override of `GemRB.PlaySound` is gone, and SDL20Video's music pause/resume reaches the MusicLoop.

Two recorded deviations:

1. **Feed cannot block.** Upstream waits in `SDL_Delay(5)` for the mixer thread. The port parks the rest of the converted chunk, and `MusicLoop.tick` resumes it before reading more samples. This is where upstream's loop thread would still be waiting.
2. **No destructors.** `Stop` and `Mix_FreeChunk` on the last `Holder` are not modelled. A JS process that boots twice tears the old driver down first, which `~Interface` would do. Without that, `ChannelManager`'s process-wide statics sent the second boot's sounds to the first SDL instance.

The resampler in `SDL_ConvertAudio` is linear, not SDL 2.30's windowed sinc. SDL's sources are not in `_blobs_`.

Filesystem fixes from the same audit:

- `block-cache` refuses short range reads. A short block made a multi-block read spin forever (rule 21).
- A failed HTTP directory listing is no longer cached as an empty directory.
- `PosixFile` follows stdio: a negative `fseek` fails, `Length` rewinds to 0, and `"wb"` streams are write-only.
- `FileModificationTime`'s `tm_isdst` was inverted.

## 2026-12-02 · r1699: the engine's screen size comes from the display, not from a missing config key

Owner report after r1698: music and character voice lines played, spell effects and fight
sounds did not. The data was innocent — a census of the install's 17 877 `.wav` resources
found Ogg mono/22050 for the whole spell/combat family (plus 3 RIFF and 40 ACM), and
`createSoundMgr` decoded every one of them to audible samples except 11 genuinely silent
files. The bug was the mute distance.

`Interface::InitAudio` seeds `AudioSettings::SetScreenSize({config.Width, config.Height})`
(Interface.cpp:1145) and `StartGameControl` builds its region from the same pair (:705).
Upstream's `config` is a populated `CoreSettings`, whose defaults are 640×480
(InterfaceConfig.h:81–82) — the pair is the resolution the video display is created at, so
it is never 0. Our hosts hand `bootEngine` a **partial** config object (`apps/game` passes
`worldMap`/`globalScript` only), and boot read the pair as `config.Width ?? 0`. A 0×0 screen
makes `ConfigPresetByChannel`/`ConfigPresetSpatialVoice` set `muteDistance = 0`
(AudioSettings.cpp:183,188,:223,228); `SetChannelPosition` then computes
`min(255*Distance/0, 255) = 255` and calls `Mix_SetPosition(angle, 255)`, whose
`distance_f = 0` scales every sample to silence. That is exactly the reported split:
streamed music (`Mix_HookMusic`) and the non-spatial presets (dialog speech, GUI/actions)
played; every `AudioPreset::Spatial` sound — spells (Scriptable.cpp:989,1065), swings, hits
and armor (Actor.cpp:4904,4937,11816), missiles (Projectile.cpp:1492,1787), monsters
(:3803,5628) and spatial voices (:3917) — was mute.

Resolution order in boot's `engineScreenSize()` (one helper, both call sites): a real
`config.Width`/`Height` (a GemRB.cfg-equivalent supplied by the host) wins, else the display
the host actually created (the video seam's `screenSize` — the number the resolution would
have), else `CoreSettings`' own defaults. The engine still needs no browser knowledge (rule
14): the video seam is one of its closed platform boundaries. A 0 mute distance is now
impossible, so this class of silence cannot come back unnoticed; `@grb/sdl`'s
`Mix_SetPosition` keeps SDL_mixer's law untouched (rule 23), and the fix is on the engine
side that fed it the wrong number. Pinned by `r1699-audio-spatial-screen-size.test.js` (the
three resolution sources + the audible/silent law through the whole
AudioSettings → AudioPlayback → SDLAudioBackend → SDL_mixer → device chain).

Deliberately left open: `StartGameControl`'s region still reads the same partial pair and
comes out 0×0 (`Interface.cpp:705`). Enlarging it changes `View::hitTest` reachability of
the GameControl inside the game window — an input-path change that needs its own audit, so
it is recorded in `found-issues.md` instead of being edited quietly next to an audio fix.

## 2026-12-02 · CHU window audit harness promoted to permanent tooling

Verifying "does this CHU window look and behave like BG2:EE" was being done by
throwaway probes each time: parse the pack, build the window, hope the eyeball
matches. The owner asked for the tooling to be reusable, so it now lives in
`tools/` with a shared bootstrap and a docs page
([`chu-window-audit-harness.md`](chu-window-audit-harness.md)):

- `tools/chu-harness.mjs` — boots the port against the real install, creates the
  SDL display and loads the game fonts (`Interface::InitVideo`'s job), then
  instantiates an authored window record through the port's own
  `createWindowFromChu` → `WindowManager`, draws it with `DrawWindows` over
  `@grb/sdl`'s CPU backend, and reads back RGBA. It also captures the engine's
  own `Log()` output per record, which is the machine-visible evidence of missing
  art (rule 12 forbids discarding it).
- `tools/chu-gallery.mjs` (`npm run chu:gallery`) — one PNG per window record, a
  contact sheet per pack, and `manifest.json` with the imported geometry.
- `tools/chu-interact.mjs` (`npm run chu:interact`) — drives `MouseMove`/`Down`/
  `Up`/`Scroll` at every control and reports created/actions/consumed/exceptions.

They are hosts, not engine code (rule 13): they decide nothing and draw nothing
of their own, they only supply the closed platform boundaries and let the ported
`WindowManager` compose. Outputs stay throwaway in `grb-tmp/` (rule 16). A full
476-record pass peaks near 2 GiB of tree RSS under the rule-22 guard.

The first pass over the whole install already earns it: 476/476 records
instantiate and all 4 449 controls exist with zero exceptions, and the captured
diagnostics pinned 55 records whose authored backdrop MOS and ~120 controls whose
BAM the BG2:EE install simply does not ship (verified absent from `chitin.key`,
while the art the EE-era packs author resolves) — a data fact, not a lookup bug.

## 2026-12-02 · Stock CHU windows use campaign data and real input

- GUIMG.py:212–226 and GUIPR.py:141–163 clear every unused spell button on a page change. Button.cpp:549–562 stores the cased caption so drawing and hotkey tooltips use the same text. GUIScript.cpp:6578 resolves item tooltip strrefs and ActionsWindow.py:58–69, 1259–1321 supplies the action captions and formation behavior.
- GUISTORE.py:1136–1183 and GUIScript.cpp:6677–6710, 7388–7411, 7493–7584 keep a merchant and an open bag on the same shopping page. The bag uses the existing store-to-store copy routine, applies the owning script's gold law, and is saved when closed. The web host preserves the inventory-origin flag and leaves the first service to StoreButtons. Room selection uses the STO availability bits from GUIScript.cpp:7134–7145 before display and again before charging. Store dialogs load GUISTORE explicitly as in GUISTORE.py:1300–1385, 1521–1582, 1996–2010.
- GUIREC.py:669–710 and GUIRECCommon.py:339,403 load from the records pack. Information reads the currently selected actor and the loaded game's clock. The previous call loaded HUD window 4 and then threw while formatting the date. Record alignment translates its table strref (GUIREC.py:197–201).
- AREA and world map views formerly drew with missing image state. AREImporter.cpp:404–410,1456–1465 supplies the WED-named small map during area load and time-of-day changes. WMPImporter.cpp:106–123 binds the original map image and location icon factory when a campaign WMP is constructed, including save loads and world-map replacement.
- BG2:EE authors the two top journal captions at identical bounds. Both get text in bg2/GUIJRNL.py:188–224. The port displays the chapter in that rectangle and shows the sort status on the sort button's tooltip. Clicking the empty part of the editor now restores the text container's focus after the mouse press suspends text input (TextContainer.cpp:789–826, EventMgr.cpp:245–255). Debug area jumps use chapter zero when the campaign template leaves the chapter unset, so the journal's chapter-zero page shows newly saved notes. The Canvas and Pixi adapters dispatch text separately from key events as SDL20Video.cpp:948–952 does.
- The verification gallery captures the full authored frame with cursor feedback suppressed. The interaction audit routes events through EventMgr and WindowManager using each imported control's screen position. The startup and HUD tests also open the scripted pages and assert the resulting game state.
- The HUD and startup window managers supply the configured caret through GetCursorSprite (Interface.cpp:3611–3614). The journal and biography editors share ReplaceSubview and CreateView (GUIClasses.py:145–158, GUIJRNL.py:144–154, GUIRECCommon.py:366–368, GUIScript.cpp:2005). The new text area copies the default SBGLOB scrollbar (ScrollView.cpp:99,114–118). The Records page receives CreateString (GUIScript.cpp:5525–5534), which the Customize dialog requires before enabling Biography. The stock HUD test scrolls an overflowing journal entry and saves edited biography text through the authored buttons.
- The scripted window audit activates a real area and attaches GameControl before opening pages. MapControl.cpp:29–42,70–82 consumes the current area's image and dimensions. Previously the audit clicked the map with no current area and recorded the exception without failing.

## 2026-12-02 · BG2:EE portrait pane: authored AI art and the EE hp label

Owner report from a live session: the portrait pane shows no hit-point number, and the
AI button looks garbled. Both were verified on the real host against the owner's stock
BG2:EE capture.

- **AI button.** Upstream repoints control 6 at `GUIBTACT` cycle 0 frames 46–49
  (`PortraitWindow.py:271–277`, "fixing a gui bug") because the _classic_ CHU authors no
  usable AI icon; those frames are a 35×54 sprite. BG2:EE's HUD packs author the icon
  themselves — `GUIW10` window 1 control 6 is `GUILS10` cycle 10, frames 0/1/2/3
  (un/pressed/selected/disabled, 72×55 in a 71×48 frame, the padlock icon of the stock
  EE pane) — so the override drew a small classic sprite inside the EE button. The
  override now runs only off the EE family; on EE the authored art stays.
- **hp label.** `AddHPLabel` (`PortraitWindow.py:231–237`) and its per-refresh update
  (`:77–81`) are IWD1/IWD2-only upstream, so the port showed no number — but every
  BG2:EE portrait prints `hp/maxhp` in the same health-band colour at the same
  top-left inset (`GetInsetFrame(3, 2, 2, 1)`). The label is now created for the EE
  family as well, through the same law: colour from the severity band
  (`:44–58`), text `hp/maxhp`, control `99 + pcID`. Two consequences of EE's data rather
  than of taste: `fonts.2da` in BG2:EE carries no `NUMFONT` row (that font is IWD's),
  so the label uses the standard UI font, and its frame is one font line tall instead of
  the authored 10 px, which a 14 px TTF would clip. No background colour on this path —
  the EE numbers sit straight on the portrait, unlike IWD's `ColorBlackish` box.

Both laws are pinned in `packages/engine/test/gui-hud.test.js` for the EE and the
classic install (authored `GUILS10` art + hp text on EE, `GUIBTACT` override + no label
on classic). Rows 1–2 of the [found-issues ledger](found-issues.md) record the findings.

## 2026-12-02 · The portrait selection frame follows GameIsPCSelected

Owner report: three selected party members, one green portrait frame.
`EnablePortrait` (`PortraitWindow.py:386–391`) has two branches and the port used only
one input for both: `GemRB.GameIsPCSelected(pcID)` frames every selected PC, and only
while `GUICommonWindows.SelectionChangeHandler` is installed (a top window owns the
selection) does `pc == pcID` narrow it to `GameGetSelectedPCSingle()`. The port keyed
the frame on the single selection unconditionally, and that value is non-null whenever a
PC is selected, so a multi-selection lit one portrait.

The refresh now asks `getSelectionChangeHandler()` (the ported
`GUICommonWindows.py:112–128` global, set by `setTopWindow` when a top window opens and
cleared when it closes) and falls back to the `gameIsPCSelected` seam, exactly as
upstream. `GameGetSelectedPCSingle()` keeps its other job — the "opened a bag" and
"dead in a store" visibility rules — where upstream uses it unconditionally.
`gui-hud.test.js` pins both branches, and the found-issues ledger carries the row.

## 2026-12-02 · CHU audit follow-through: the release law, the fixture class, the store rent pin

Owner directive after the [CHU window audit](audit-chu-windows-look-2026-12-02.md):
"keep testing fixing real CHU UI window behaviour". Three things came out of acting on
its live pass.

**1. `Window::DispatchMouseUp` carries no visibility test — the port had one.**
The release branch was guarded by `tracking.isReceivingEvents()` /
`tracking.isDisabled()` before dispatching. `Window.cpp:410–412` asks only
`trackingView == target || trackingView->TracksMouseDown()`, and
`View::IsReceivingEvents` (`View.cpp:153–160`) walks the whole superView chain, so a
single `Disabled` ancestor (a disabled group, the greyed book window) silently ate the
release: the control stayed `PRESSED` and its `Click` never ran. The guard is deleted;
the port keeps one marked addition — with nothing dispatched it unwinds the press, so no
control is left visually pressed until the next hover. Pinned by `gui-control-window.test.js`.

**2. The audit's LIVE-1 was a harness fixture, not an engine bug.**
`tools/chu-live.mjs` built its "cleric" with `classId: 5`; on BG2:EE that is a BARD
(`CLASS.IDS`: 1 MAGE, 2 FIGHTER, 3 CLERIC, 4 THIEF, 5 BARD, …), and the shipped
`clsskill.2da` gives a bard no _priest_ book (`DRUIDSPELL` and `CLERICSPELL` are both
`*`; it does grant the arcane book through `MAGESPELL = MXSPLBRD`).
`AdjustWindowVisibility` (`GUICommon.py:734–739`) therefore disabled the priest window
on purpose, and
`WindowManager::DispatchEvent` delivers nothing to a disabled window
(`WindowManager.cpp:458–467`) — so the level tabs could never repage, and the ledger row
that blamed the dispatch path was wrong. With `classId: 3` the tabs work on the old code
too (`PriestSpellLevel` 0→2). Lesson (rule 17): a fixture that has to pass a _class
skill_ gate must be built from the real `CLASS.IDS` value, and a "0 controls changed"
result on a scripted panel is a fixture smell before it is an engine finding. The trap
is now pinned on the real tables: `chu-classskill-gate.test.js` asserts the CLASS.IDS
row names and that the priest gate is closed for a bard and open for a cleric.

**3. The priest `Memorized` label is parity, not a bug** — `GUIPR.py:52–68` relocates
only the twelve slot buttons, so GemRB leaves the label mid-page on this data as well.

Also in this round: the loot toggle's invented "Quick loot" tooltip is gone
(`ActionsWindow.py:1322–1325` sets `OnPress` only), pinned in `gui-hud.test.js`, and the
store rent window's unavailable-room gating (`getRoomPrice`/`StoreSession.rentRoom`) now
has its own pin, `gui-store-rent.test.js`. Ledger rows 1–6 and 10 moved to the archive,
13/14 re-worded to what verification showed.

## 2026-12-03 · Stock area-map notes accept text and update the area

BG2:EE authors `GUIMAP:5` control 1 as a TextArea. GUIMA.py:201–213 sets the
editable flag only when it creates a replacement on IWD2, then clears the
background of the original field on the other games. The port now applies
that editable flag to any TextArea serving as the note field. This is a
data-driven addition for the stock EE layout. The authored field keeps
its font, bounds and attached scrollbar. The original sprite-clearing
call uses View's existing background API (View.h:193).

The stock HUD regression drives right-click, color selection and SDL text
input, then checks the exact stored area coordinates and note color. It also
covers updating the note with Enter, discarding changes with Escape and
removing the note through the authored Remove button. The web save test
verifies that the ARE record and saved string override restore the note's text,
color and coordinates after a fresh boot on BG2:EE and the classic demo
(AREImporter.cpp:2398–2407).

## 2026-12-03 · HUD Highlight and held Tab can overlap

The Reveal Details port additions previously shared the GemRB debug bits.
Holding Tab made the HUD toggle read as on, and changing the toggle or
releasing Tab could clear highlights another input still owned. Tab's
release could also go to a newly opened top window instead of GameControl.

The HUD toggle and held Tab now contribute independent state to the draw
flags, alongside GemRB's touch and Alt paths (GameControl.cpp:587–590,
1569–1595). The HUD's event monitor observes the matching Tab release after
the window manager handles it (EventMgr.cpp:317–330). The release also clears
overhead names and HP (GameControl.cpp:1153–1164). The alternate input path
uses the same release handler on focus loss, matching the SDL adapter's
held-key release.

The stock HUD regression presses the authored magnifier during Tab, tests
both toggle directions, then opens Records and releases Tab there. The engine
test exercises an active debug flag and a modifier change during the hold.

## 2026-12-03 · Campaign entry preserves one CHU window stack

The browser previously constructed a new WindowManager after character
generation. The normal menu disposed its manager on entry, and the random
hero path ran the entry scripts before a manager existed. The host now
publishes one manager and the resolved HUD pack before either path.
Character generation releases its input loop and hands that same manager to
gameplay. The message pane opened by Game.EnterGame is reused when the
remaining HUD panes load (Game.py:20–24, MessageWindow.py:22–63,
WindowManager.cpp:87–100).

The engine restores the retained GameControl and its GC scripting alias
before Game.EnterGame, at StartGameControl's place in the transition
(Interface.cpp:701–710,853–884). The stock regression opens START, enters
with a generated protagonist, and verifies that START closes, Console
remains hidden and the four gameplay panes each exist once on the same
manager. The browser check reached character creation through the normal
menu and confirmed that random entry reached the first area without the
reported missing-manager, message-pane or GameControl diagnostics.

## 2026-12-03 · Action-bar redraws retire spell and paging bindings

The combat bar reuses twelve controls for its standard row and sub-rows
(ActionsWindow.py:419–436,458–486). The port binds callbacks that capture the
displayed spell (Spellbook.py:326–328). A redraw cleared left and right
clicks but kept the Shift-click callback, so Escape followed by Shift-click
on Talk could invoke an earlier spell. Clear the captured callback during
the same reset.

Spellbook.py:255–257,351–353 binds the arrow keys to paging buttons.
Returning to a single page after spells were depleted could reuse one of
those buttons for a spell while keeping the old arrow shortcut. Clear
those shortcuts with Button.cpp:690–696 before redrawing. The active
pagers rebind their shortcuts and the normal row still receives function keys
through SetActionIcon (GUIScript.cpp:10563).

The real-data GUIW regression sends Shift-click, F1 and paging keys through
EventMgr. It verifies that the surviving spell's button keeps its art while
Left Arrow stops invoking it as soon as the pager disappears.

## 2026-12-03 · Inventory quantities and equipped item abilities

The inventory stack and store quantity windows were setting a property that
TextEdit never reads. Their authored fields now clear the Alpha flag
(InventoryCommon.py:724–725, GUISTORE.py:1330–1333). The inventory steppers
use the original 200 ms repeat interval, and Done and Cancel carry the
script's modal hotkeys (InventoryCommon.py:728–746,1049–1070).
Ground items stay display-only for ability selection (InventoryCommon.py:427–436).

The earlier GUISA-6 decision missed what the SetupQuickItemSlot binding does.
DoneAbilitiesItemWindow calls it once (InventoryCommon.py:1032–1035), and the
binding sets the equipped header, updates the quick slot and rebuilds the
weapon cache in that order (GUIScript.cpp:10899–10917). The inventory now uses
the same binding as the action bar and passes its already translated slot.
The stock HUD regression splits and reunites an arrow stack, selects the
Boomerang Dagger's melee ability, and verifies that Escape discards a later
change. The merchant test confirms typed letters leave its quantity alone.

## 2026-12-03 · Enter advances the authored dialogue buttons

GUIWORLD.py:81–105 gives Continue and End Dialogue global Enter shortcuts.
The port had omitted them because MakeDefault is absent from the C++ API.
GUIClasses.py:346–347 defines that Python helper as SetHotKey, which the
engine already exposes as Button.makeDefault. Both buttons now bind it.
Numbered choices hide and disable the button, and DialogEnded removes the
shortcut (GUIWORLD.py:57–64,74–79).

The dialogue test now loads the stock GUIW10 button and advances Imoen10 with
Enter. Its existing assertions verify the journal update, Imoen joining the
party and dialogue teardown. The focused window test also checks that Enter
has no dialogue-button action while numbered options are shown or after
the dialogue has ended.

## 2026-12-03 · Compose the inventory paper doll

BG2 Inventory calls SetPLT for the body, then layers the equipped weapon,
off hand and helmet from the paper doll model's size (bg2/GUIINV.py:140–158,
PaperDoll.py:338–368). The port used SetAnimation for the body, which
displayed one BAM half at a time. Inventory now uses the existing SetPLT
binding for the body and each eligible overlay, retaining GemRB's sprite
alignment, palette and PLT-to-BAM fallback.

The stock BG2:EE CHU test checks the composite on the real Inventory control.
The live audit capture shows Jaheira's complete doll and equipped sword.

## 2026-12-03 · Inventory feedback and armor class

Inventory registers the authored feedback control as MsgSys:1
(bg2/GUIINV.py:30–36). DisplayMessage already writes to that TextArea or
Label when it is visible (DisplayMessage.cpp:209–228), so the host's
feedback mirror was removed. Item moves clear the same alias
(InventoryCommon.py:51,105,167). The stock CHU test clicks the armor slot
in and out of combat to verify the rejection text, normal pickup and
feedback cleanup.

The shared DisplayAC path supplies the Inventory value and its armor
class tooltip (bg2/GUIINV.py:164–165, GUICommon.py:772–777).
The EE equipment comparison panel is a separate gap. GemRB's CHU
script explicitly leaves the INVSTATS overlay and drag-time comparison
to the EE menu (bg2/GUIINV.py:83–86). The stock BG2:EE KEY indexes the
overlay as INVSTATS.MOS (0x03ec) and the menu as UI.MENU (0x0408).

## 2026-12-03 · Inventory scroll and ground actions

The ground scrollbar binds TopIndex with the current value and pile
bounds (bg2/GUIINV.py:38–40,107–116, Control.cpp:179–199). Previously
only the range was set, leaving the scrollbar at its unset value.
The first down-arrow click jumped to the bottom. The scrollbar now
publishes each step before the partial redraw and clamps when a pickup
shrinks the pile.

The partial refresh preserves the offset and applies the actor visibility
rule. Occupied ground buttons get the index and item actions. Empty buttons
retain the drop destination (bg2/GUIINV.py:190–224). A stock CHU test
drives the scrollbar, pickup, drop and split controls through screen input.

## 2026-12-03 · Level Up and chargen list controls

The proficiency plus and minus buttons now set the 200 ms repeat interval
from LUProfsSelection.py:296–304. They use the existing Control action timer
(Control.cpp:215–232,270–294). Holding a button spends or refunds points
on the displayed row and releasing it stops the repeats.

Both pickers bind their authored scrollbar to the script variable
(LUProfsSelection.py:305–312, LUSkillsSelection.py:149–175). Stock
GUICG9 input verifies the scroll step, repeated adjustments and the
saved proficiency stats. Stock GUIREC:3 input verifies that plus and
minus edit the skill displayed after the first scroll step.

## 2026-12-03 · Ability and spell picker empty slots

The script View_SetFlags binding preserves Disabled when replacing a
button's image flags (GUIScript.cpp:2290–2308). The translated HLA and
spell pickers called the lower-level method, so clearing an icon also
made the empty button interactive. Both use the script binding and
clear the old click callback and tooltip when recycling an empty slot
(bg2/LUHLASelection.py:142–152, LUSpellSelection.py:345–354).

The HLA scrollbar publishes HLATopIndex (bg2/LUHLASelection.py:75–84).
The port resets the offset per opening so a shorter list cannot inherit
another character's scroll position. Stock GUIREC:8 tests scroll a
multiclass list and use Enter to learn and record the selected ability.

## 2026-12-03 · Disabled combat action-bar controls

The spell row now uses the script flag binding when it replaces the
image flags on empty slots, restricted spells and the last page's
Forward control (Spellbook.py:294–298,320–336,349–359,
GUIScript.cpp:2290–2308). A disabled control routes a right press
through the existing Window reset path (Window.cpp:580–592).

The port also retains Disabled when it hides a blank item ability or
equipment slot. The native equipment path sets Disabled before replacing
its flags (GUIScript.cpp:10688–10691). The JS path preserves that state
through the replacement so blank slots use the same right-press reset.
The stock action-bar test verifies the flag, the restored Talk row,
casting restrictions and the unavailable Forward button.

## 2026-12-03 · Merchant bag sale quote

GUISTORE.py:1215–1228 multiplies the regular right-hand bag price by
the selected quantity before replacing the subtotal with one gold for
an unidentified row. The UI had multiplied the one-gold fallback by
quantity. Its total and the gold credited by Sell now use the same
subtotal rule (GUISTORE.py:1113–1133). The stock BG2:EE Roger test also
verifies that scrolling retains the correct stock selection and price.

## 2026-12-03 · Tavern list and rumour display

The BG2:EE GUISTORE:8 record authors seven drink buttons (0–6) and
the list scrollbar at 7. Classic BG2 authors five buttons (0–4)
and the scrollbar at 5. The port uses those layouts where the
classic lookup and fixed visible count in GUISTORE.py:833–844
do not fit the EE record. The scrollbar keeps its TopIndex binding.

Control 11 keeps the heading and control 13 receives rumours and
refusals (GUISTORE.py:820–831,1906–1929). A successful drink requests
the indexed default sound through the same route as the other store
sounds. Stock EE and classic screen-input checks exercise Gorch's list.

## 2026-12-03 · Inn room selection and healing

The room pane refreshes its bound radio controls after script writes
to RentIndex, so the highlight and price agree. The confirmation
restores Enter and Escape (GUISTORE.py:1975–1994). The healing lookup
uses the room and column indices in restheal.2da (GUISTORE.py:1940–1944).
Querying names yielded the default zero, which means full healing.

The inn charges before attempting rest, as GUISTORE.py:1935–1951 does.
A refusal refreshes the displayed balance before opening its message.
Stock Bernard input verifies cancellation, the merchant room's healing
argument, a refusal without a party area, and an eight-hour peasant
stay with one HP of healing in the Copper Coronet.

## 2026-12-03 · Temple cure selection and purchase

The temple binds its cure buttons to Index and the column scrollbar
to TopIndex (GUISTORE.py:721–743, CommonWindow.py:19–30).
Button.cpp:501–505 only toggles a radio button on a primary click.
The right-click handler sets Index from the clicked row before the
details modal reads the selection (GUISTORE.py:1838–1869).

The purchase button and handler use the same recipient check as the
shaded rows (GUISTORE.py:768–780). This corrects the unconditional
enable in GUISTORE.py:787–793, which can leave Heal armed when a scroll
puts Raise Dead under the selected row for a living character. The
stock Temple of Helm check exercises the details modal, scrolling,
and HP restoration and gold deduction from a successful purchase.

The donation pane registers Donate as the default button
(GUISTORE.py:655–666). The stock temple check types an amount beyond
the current balance, verifies the clamp, and submits with Enter. It
checks the gold deduction, the reputation increase from the game
table, and the donor feedback (GUISTORE.py:688–698,1802–1835).

## 2026-12-03 · Travel from the world-map picker

The world-map destination is chosen from the installed WMP and reaches
CreateMovement once (GUIMACommon.py:12–35, GUIScript.cpp:2773–2789).
GemRB loads the map synchronously inside MoveToNewArea (Map.cpp:260–282).
If the web host needs to prepare the destination, the binding resumes
the original movement after the shared loader completes. The party
stays on the source while loading. Explicit preparation retries the
missing ARE read (ResourceManager.cpp:166). The journey advances time and prints
feedback only after the movement dispatch succeeds (GUIMACommon.py:37–57).
The BG2:EE check opens the travel picker, clicks a real route from the
Waukeen's Promenade district to the Slums, and verifies actor arrival.

## 2026-12-03 · Journal draft discard

The new-note editor presents the authored GUIJRNL:8 confirmation over
the draft. GUIJRNL.py:124–142 closes the draft before showing the
confirmation and leaves saved-entry deletion unfinished. The port
keeps the draft until Done on the confirmation. Cancel restores the
editor and its text input through the window focus callback
(WindowManager.cpp:286–296, TextContainer.cpp:814–824).

## 2026-12-03 · Journal sections and chapter navigation

The journal restores its Section value after radio binding, because each
binding writes its value (GUIJRNL.py:46–74, Control.cpp:179–199). The chapter
arrows register on the journal window (Button.cpp:689–710) so the modal
editor can receive Left and Right for its caret. GUIJRNL.py:34–41 registers
both globally.

GUIJRNL.py:118–122 passes the viewed chapter when writing a note.
GUIScript.cpp:5118–5121 passes it as the entry group and Game.cpp:1054–1063
uses the campaign chapter for filing. The port gives custom text the
explicit chapter. Numeric quest updates keep the original group and
campaign chapter rules. A stock BG2:EE CHU test browses both chapters,
types in the editor, saves a note while viewing the earlier chapter,
and reopens the journal on the selected section.

## 2026-12-03 · Saved journal notes

GUIJRNL.py:220–222 describes note selection for editing. The User tab
uses the native TextArea selector (TextArea.cpp:687–714) to open the
authored editor. Rows use the CHU's text color and show the entry date
and body. The editor resets the draft to its saved text on Revert.
Done updates the string through the TLK override used by
GUIScript.cpp:5104–5108 and preserves the journal entry's date, chapter,
and group. Delete supplies the selected StrRef to the confirmation
described in GUIJRNL.py:124–142.
The editor guards the invalid StrRef because SetJournalEntry uses it
to clear the complete journal (GUIScript.cpp:5098–5102).

## 2026-12-03 · Live volume in Audio Options

The authored Ambient and Music sliders update the active sources when their
position changes (GUIOPT.py:220–238). The web HUD forwards the callback to
UpdateVolume (GUIScript.cpp:7963–7975) and the existing AmbientMgr and MusicLoop
consumers. The headless audio stub accepts the same callback. The BG2:EE CHU
input test measures the gain delivered to each of those two handles and the
values used by the SFX, voices, and movie playback presets.

## 2026-12-03 · Numbered dialogue reply input

The numbered message options register a key-down monitor and translate
the EventMgr character code before selecting the displayed row
(TextArea.cpp:61–68,102–115). A key release leaves the next dialogue
state intact. The original Imoen10 check mounts the authored message
pane and follows the tree using digit presses, mouse releases, and
Enter on the Continue or End button.

## 2026-12-03 · Load Game confirmation and slot redraw

The Load Game confirmation captures its slot before showing the prompt
(GUILOAD.py:200–216) and refreshes all rows when deletion succeeds.
GUILOAD.py:185–187 rebinds the scrollbar. The port explicitly redraws
because a single-page list keeps its scrollbar value at zero
(Control.cpp:119–132) and would otherwise display the deleted slot
while its Load button targets the next one.

The running HUD uses its transactional delete service for both
entry points into the load screen. The list changes after the
transaction succeeds. A failed operation leaves the prompt and the
slot available for retry. The stock CHU check simulates a failed
transaction followed by a successful retry and verifies the next
Load button selects the slot shown in its row.

## 2026-12-03 · In-game Load confirmation and navigation

GUIOPT:4 uses Enter for Load and Escape for Cancel
(GUILOAD.py:116–132). The browser toolbar and Options Load
(GUIOPT.py:454–456) share GUILOAD and pass the selected slot to the
host navigation. That navigation replaces the old session, whose
timer is suspended while GUILOAD is open. The in-process entry still
quits and defers the load on the engine timer (GUILOAD.py:112–114).
The HUD reads the actual GUILOAD alias to decide when the list is
open, and a declined navigation restores the confirmation buttons.

## 2026-12-03 · Save and Quit waits for the write

The authored Quit dialog uses Enter for Quit and Escape for Cancel
(GUIOPT.py:486–516). Save and Quit opens the same GUISAVE flow as a
normal save, including its world preview (GUISAVE.py:35–39).
GUISAVE.py:311–318 consumes QuitAfterSave when the window closes.
The port clears the flag there and moves the campaign exit to successful
write completion. This keeps the running campaign when the player
cancels or the browser storage transaction fails. The web session
returns through the same navigation as its campaign-selection button.

## 2026-12-03 · Game-over Load and Quit

The stock death window opens from the timed event (GUIWORLD.py:107–142).
Its Load action enters GUILOAD after quitting in GemRB
(GUIWORLD.py:149–152). The browser keeps game over beneath the authored
load list until navigation replaces the session, so closing the list
returns to game over. It skips the abandon confirmation and prevents
a second load while navigation is pending. Quit uses the same
return-to-start path as the Options dialog (GUIWORLD.py:144–147).

## 2026-12-03 · Spellbook erase follows the book index

The Mage book sorts the display by name and keeps the storage index
on each button (GUIMG.py:200–215). GUIMG.py:218 passes the display
position into Erase, which can remove a different spell. The port
uses the storage index and validates the character, level, and spell
before the confirmation calls RemoveSpell (GUIMG.py:335–364,410–418;
GUIScript.cpp:8613–8635). The spell descriptions use Spell::Name
when the resource comes from the engine's Spell cache
(GUIScript.cpp:8380). The stock BG2:EE check verifies removal,
cancellation, changed party selection, and Mage and Priest icons.

## 2026-12-03 · Inventory item art and nested dialogs

The ITM importer now retains the description icon at offset 0x58
(`ITMImporter.cpp:179–182`). The stock item details window draws it
through the existing SetItemIcon mode 2 (`InventoryCommon.py:444–452`,
`GUIScript.cpp:6538–6544`). Identify and Abilities keep the details
window beneath them (`InventoryCommon.py:430–437`). Identify refreshes
the same details window after consuming a memorized spell, removing the
old Identify action. The details and scroll result dialogs bind Enter
to Done, and Identify binds Escape to Cancel
(`InventoryCommon.py:410–414,883–894,970–1029`). The stock BG2:EE
pin opens a real longsword by right-click, verifies its art and text,
and runs both Identify cancellation and spell consumption. The HUD
test confirms an ability change, then reopens Abilities from the same
details window. The port reads the current slot header each time to
preserve the selection (`InventoryCommon.py:1032–1048`).

## 2026-12-03 · Merchant Identify follows the visible row

The Identify list uses filled backpack slots, as `GetSlots` does by
default (`GUISTORE.py:520–531`, `GUIScript.cpp:8993–9050`). Upstream
selection adds `TopIndex` (`GUISTORE.py:1027–1032`), while its
details action reads the unscrolled row (`GUISTORE.py:1488–1496`).
The port uses the scrolled row for both actions. Roger's stock window
verifies right-click on both the row and Identify button, an
insufficient-gold refusal, and payment for the correct item.

## 2026-12-03 · Quality/sanity/compatibility sweep — findings first, fixes next

A six-slice, read-only sweep re-read the engine against the oracle (2 P0 · 26 P1 · 46 P2;
report [`audit-engine-quality-2026-12-03.md`](audit-engine-quality-2026-12-03.md), rows in
[`found-issues.md`](found-issues.md)). It made no code change; it settles two documentation
questions and lays out the fix order.

`getPC(onlyAlive)` is **disproven as a bug** (the 2026-12-02 P0#2): `Game.cpp:229–236` runs
`--slot;` for every element, so a dead PC consumes its slot and the call answers `nullptr`
rather than shifting to the next living PC. `Game.js:298–302` is faithful and its comment now
records the contest. The `fx strPre` STREXTRA tail, BMP `normShift` and TIS `pvrzName` items
are likewise disproven by tracing the oracle's own data flow, not by reading the port more
carefully.

Two structural gaps outrank their severity labels. The `damageInfoMap` seam is injected as a
plain object and consumed as a `Map` (`boot.js:3302` vs `Item.js:483`), which throws for any
weapon with an `fx_damage` feature — the two ends of one seam must share one shape and one
test. And the purity gate cannot see `globalThis.process` (substring match defeated by `?.`)
nor any `node:` import, so three sweeps have reported "0 violations" about a check that does
not cover the rules it names; the gate is fixed before its verdict is quoted again.

Fix order chosen: the `damageInfoMap` seam, the PST overlay `*Global` refs, the host's
`GameControl::DrawSelf` stand-in (port the mechanism, make it the visible path, delete the
host copy), then the purity gate, the duplicate TIS/PVRZ decoder, and the backfilled
unported branches (PST `ITM V1.1`/`SPL V2.0`, `AREImporter` corpse rule, `GUISTORE` PC change,
`GUIOPTExtra` Cancel). A mechanical `File.cpp:NNNN` cite check is proposed so the stale-cite
class stops recurring in every sweep.

## 2026-12-03 · r1702 — the sweep's fixes land (2 P0, 26 P1 closed)

Every P0/P1 row of [`audit-engine-quality-2026-12-03.md`](audit-engine-quality-2026-12-03.md)
is fixed except row 16 (a mechanical stale-cite pass) and row 17 (a documented deviation);
each fixed row names its pinning test in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-03--full-engine-quality--sanity--compatibility-sweep-6-slices).
New pins live in `packages/engine/test/r1702-audit-fixes.test.js` (16 tests) plus additions to
`gui-options.test.js`, `spl-decode.test.js`, `pro-decode.test.js`, `item.test.js` and
`platform-web/test/time-input.test.js`. Suite: 5 762 passed / 0 failed / 212 skipped (was
5 745/0/212).

Three of the fixes are structural rather than local, and set the pattern for later rounds:

- **One seam, one shape.** `damageInfo()` was injected as a plain object and consumed as a
  `Map` (`boot.js` vs `Item.js`), so any weapon carrying `fx_damage` threw on the record-sheet
  path. The seam now hands out the `Map` the consumer reads (`Interface.cpp:937–955`) and one
  test walks both ends.
- **Port the mechanism, then delete the stand-in.** `apps/game` re-implemented
  `GameControl::DrawSelf` and never called the ported one, so `drawTrackingArrows`, the
  `lastActor` arrow and the `ONSCREEN_TEXT` print were absent from the product. The host now
  calls `GameControl.drawSelf(gameVideo, worldScreen, worldScreen)` and its own outline,
  draw-map and selection-rect copies are deleted (rule 13's order, completed in one round).
  The `?nofog` debug switch rides `gc.mapDebugFlags` instead of a host branch.
- **A gate that cannot see is worse than no gate.** `scripts/engine-purity.mjs` matched raw
  substrings, so `globalThis?.process` and every `node:` import slipped past it while three
  sweeps quoted "0 violations". The gate now normalizes `?.`, checks `node:` imports and host
  timers, and has its own pin.

Two fixes were reverted on evidence, and the docs say so instead of the code pretending:

- **`GUIJRNL` section order is a deviation, not a bug (row 17).** Upstream writes `Section = 1`
  before the radio binds, so the journal always reopens on Quests; writing that order here
  regresses the chapter breadcrumb that `apps/game/hud-entergame.test.js` pins (CHAPTER 0 vs 2
  on the enter-game path). The port keeps restoring the remembered section and the comment's
  false parity claim is deleted — a documented deviation beats a comment that lies (rule 1).
- **`Tileset` dedup had to keep raw bytes at the seam.** Delegating `boot.js` to the engine's
  single `decodeTileset`/`resolveTilesetPages` broke ZLib inflate until the shared `getPage`
  was made raw-byte and decoded once into a `decodedPages` cache; passing pre-decoded pages
  through the seam is what failed. Both caches now share one decoder.

Also this round: PST gained its real header tails (`ITM V1.1` with `pstDialogName`/`pstWieldColor`,
`SPL V2.0` with the V2 flags move, PST corpse banishment on area load), the PST opcode handlers
stopped substituting slot-local colour refs for the `*Global` ones, `PROImporter` parses ABGR
(low byte = red) instead of ARGB, `Button::OnMouseEnter` takes upstream's `(event, drag)`, the
invented `Slider.onKeyPress` is gone (upstream scrolls via `ScrollView`), `GUISTORE`'s PC-change
law (`GetPC` resets index/righthand/marks) is on the focus handlers, `showOptionsDialog` gives
Done and Cancel distinct actions, and the web input queue is capped at 512 with a logged drop
(rule 12/21).

**Open after r1702:** row 16's mechanical cite check — the `EffectQueue.js` bodies are verified
correct, only their `File.cpp:NNNN` references are stale. A script that re-resolves every cite
against the oracle is the proposed fix so the class stops recurring in each sweep.

## 2026-12-03 · r1703 — the sweep's bug-shaped P2s, and a gate for the stale-cite class

Continuation of r1702 (the same sweep's P0/P1 rows). Five findings landed and two were
disproven on evidence; the ledger rows are archive rows 29–34.

- **`bonusAgainstCreature` was stricter than the oracle.** A bonus aimed at an ids table
  outside the nine `ids_stats` entries hit a `continue` in the port; upstream's `default:
break;` (`EffectQueue.cpp:1913–1927`) falls out of the switch and still adds the bonus. The
  port now falls through, so an unsupported ids table counts as an unconditional bonus.
- **`Item.buildGlowEffect` resolved its opcode by value.** `Item.cpp:230–241` declares
  `static EffectRef glowRef = { "Color:PulseRGB", -1 }` and lets `CreateEffect` resolve it;
  the port inlined `9`. Identical in every shipped `effects.ids`, but a rule-15 shape break, so
  it now asks the same `resolveEffect` seam its sibling reads use. Without a resolver the
  shipped value is the fallback (named in one table, warned once); a resolver that answers -1
  is a reported refusal, not a silent 9.
- **DelMap now releases the map's terrain.** `MAX_MAPS_LOADED 1` and `delete map`
  (`Game.cpp:67`, `:817`) mean upstream holds one Map and its TileMap at a time, but the port's
  resource cache lives for the whole boot, so every visited area's WED and decoded TIS stayed
  resident — growth with the number of areas travelled. `Game.delMap` calls a new
  `forgetMapResources` seam after `swapOutArea`, and the cache's `forgetMapTerrain` drops that
  map's WED (day and `{wed:.7}N`) plus every TIS its overlays name; the item/spell/BAM memos
  stay, because upstream's GameData caches persist too.
- **PathFinder's bail-out was ported for shape, and the hang claim disproven.** The sweep
  called `PathFinder.js` a latent unbounded loop because it dropped `PathFinder.cpp:145`'s
  `|dx|<=0.333 && |dy|<=0.333` guard. Tracing the port's own `normalizeDeltas` (:632–637) shows
  the deltas are whole numbers after rounding away from zero, so a non-zero delta is ≥ 1 and
  every probe moves ≥ 3 px — the loop already terminated; `!dx && !dy` was equivalent to
  upstream's test. The guard is ported anyway (rule 11: upstream's own progress argument, not
  an accident of rounding) and termination is now pinned on fully blocked terrain.
- **`MapControl`'s per-repaint buffer is faithful, not a leak.** Upstream's `DrawFog`
  allocates `std::vector<BasePoint> points; points.reserve(rgn.w * rgn.h)` on every call
  (`MapControl.cpp:51–52`); the port's `Int32Array` holds the same 2-int entries and nothing
  survives the frame, so rule 21 has nothing to bound. Left alone deliberately.

**The stale-cite class gets a gate.** Seven sweeps in a row found `File.cpp:NNNN` citations
that no longer point at the code they name, and each was fixed by reading the oracle again.
[`scripts/check-oracle-cites.mjs`](../scripts/check-oracle-cites.mjs) (`npm run check:cites`,
now part of `npm run check`) checks the machine-decidable half for every cite in
`packages/engine/src`, `packages/engine/test` and `apps`: the named file must exist in the
pinned checkout and the cited range must fit inside it. It cannot say the lines _mean_ what the
comment claims — that still needs a reader — but it catches drift, and it caught 30 out-of-range
cites plus one wrong-file cite (`Highlightable.cpp:638`, a call that lives at `Map.cpp:638`).
`docs/` is excluded on purpose: audit reports and dated entries quote ranges as they stood, and
rewriting history is worse than a stale quote in a log. A checkout without the local oracle
prints SKIPPED and exits 0 (the GemRB sources are never shipped, rule 2).

Correction recorded rather than deleted: the test comment claiming a `Door.cpp:2634` door
feedback call cited a line that does not exist (the file is 389 lines); the owner/trigger split
it describes is `DisplayMessage.cpp:379–388`, and `Spell.clone` is a port addition (upstream
uses the compiler-generated `Spell` copy ctor, `Spell.h:89`), now said so in both places.

## 2026-12-03 · r1705 — the defensive P2 batch: bounds, boolean contracts, one stray update

Same sweep, the rows the report grouped as "bounds/typing" and "wrong-branch drillings". Two
of them were behaviour the port had _pinned wrong_, so their tests were rewritten to the
oracle's contract and the ledger records that.

- **`CTlkOverride::Init` is a boolean.** A malformed `default.toh`/`.tot` logs and leaves the
  save without an override table; `TLKImporter::OpenAux` (`TLKImporter.cpp:62–70`) closes the
  override and carries on. The port threw `BinaryFormatError` out of the constructor, which
  aborted the whole `LoadSavedGame` — three throws became logged `false` answers, `initialized`
  reports the outcome, and boot keeps loading. The four old pins that asserted the throw (and
  one real-data test that expected the load to reject) were rewritten to the faithful contract,
  with a throwaway boot for the broken-TOH case so the fresh-game rule stays intact.
- **`Game`'s two fixed arrays.** `getXPFromCR` indexed `crtable[level - 1][c - 1]` raw (UB
  upstream) and threw on a party level past the table; it now clamps into the table
  `MatchCRTable` built and logs the clamp. `getFamiliar`/`setFamiliar` now refuse slots outside
  `ResRef Familiars[9]` instead of letting a JS array grow.
- **`PersonalLineDistance` is float math.** `t` is `float_t` and only the (int) numerator and
  the division narrow; the port computed in double. Both `t` and the projected point now round
  to float32 at each C++ step, like `feet2Pixels` already did.
- **A lost pointer is not a click.** `Window.cancelPointerTracking` dispatched `onMouseUp(point)`
  with no event, which still toggles a Button and can run a `DragDropDest` action. It now
  unwinds via `onMouseCancel` only, and `ScrollBar` gained the twin of Button/Slider's
  `onMouseCancel` so a tracked scroll thumb still releases.
- **`OrderFront`/`OrderBack` assert a non-empty list.** The port passed `undefined` to
  `orderRelativeTo` and reported "not an open window"; it now names the real cause and returns
  false.
- **`parseChitinKey` keeps the first duplicate.** Upstream's `resources.emplace` is first-wins,
  the port's `set` was last-wins, and `open()` on the same cache already kept the first — one
  cache disagreed with itself.
- **`updateTextFrame` updates the scrollview once, after `setFrame`** (`TextArea.cpp:288–305`).
  The extra pre-update re-derived the scroll deltas from the old container height.
- **A mislabeled TIS is refused.** A stream starting `TIS` whose 8-byte signature is not
  `TIS V1  ` now logs "Not a Valid TIS file!" and refuses, instead of being decoded as a
  headerless tile slice; only a stream with no TIS marker takes the BIF slice path.

Two findings end as **documented deviations rather than code changes**, because the fix
belongs at the platform seam:

- A TIS tile section length other than `0x1400`/`0xc` throws. Upstream uses whatever the header
  says as the per-tile stride and silently reads garbage; refusing is the rule-12 behaviour.
- `PLTImporter` forces pure-green pixels transparent. Upstream writes the palette RGB and marks
  the surface `HasColorKey` (green mask), leaving keying to the SDL blit; the video seam only
  keys paletted sprites (`paletteToRGBA`), so the import-time skip yields exactly the pixels
  that blit would. Porting SDL's RGB `SetColorKey` for `rgba32` surfaces is the real fix.

## Round 1707 — behavioural-gap sweep: Inventory, GameData/Game, Map/Scriptable/Movable

`npm run port:methods` settles the framing first: **1073/1073** upstream method names in the 22
class-based "partial" files already exist in the port (`core/Inventory.cpp` 87/87, `Game.cpp`
97/97, `Map.cpp` 139/139, `GameData.cpp` 49/49), and per-file body line counts are comparable.
The manifest's `portPercent` values and the report's "42.8% partial" line are therefore **stale**;
what remains is behavioural depth. Three read-only slices therefore re-read the oracle
function-by-function for the three largest subsystems, tracing every `svc()`/`this.services` seam
into `boot.js` — a stub nothing overrides is a silently skipped law. Report:
[`audit-gaps-2026-12-03.md`](audit-gaps-2026-12-03.md) (18 findings: 0 P0, 8 P1, 10 P2); ledger
rows 52–69; pins: `packages/engine/test/r1707-gap-audit-pins.test.js` (20 tests).

What the sweep found, by class:

- **Unwired seams that answered nothing** (the dominant class, 6 of 18): `storeCountItems`
  (`Inventory.cpp:286`) defaulted to `() => 0`, so `CountItems(…, true)` counted zero inside bags
  and `PartyHasItem` was false for bagged loot; `displayMsg` (Inventory.cpp:523) defaulted to a
  no-op, so "Item Lost" and the Container/Door bash messages never appeared; `overrideTarget`
  (`Item.cpp:76`, `Spell.cpp:269`) defaulted to `() => false`, so `EFFECT_PRESET_TARGET` opcodes
  kept their file target. Each is now wired to the real implementation at boot, and each default
  names itself once (rule 12) instead of answering quietly. `opcodeFlags` is now part of both
  `actorServices` and `fxctx` so every `getEffectBlock` caller can reach the opcode table.
- **Host stand-ins with no provider, deleted** (rule 13's order: port the mechanism, make it
  visible, delete the stand-in): `Map.clearSearchMapFor`/`blockSearchMapFor` forwarded to
  `services.*` keys that no host defines, making both total silent no-ops whenever an area's
  `tileProps` were not decoded — `Map.cpp:701–709` has one unconditional limb each. The limbs are
  gone and the tolerance logs once per map. `Map.updateFog` likewise returned early into
  `services.updateFog`, which also skipped the actor/exploration/`TriggerSpawn` half (spawns never
  fired); now only the `VisibleBitmap.fill(0)` is guarded.
- **Constants and branch shapes**: `FX_DURATION.INSTANT_LIMITED_TICKS` (10) instead of
  `INSTANT_LIMITED` (0) in the cutscene NPCBump fallback (`Map.cpp:554`) made a 90-tick nudge last
  6; `weaponInfo[usedLeftHand]` indexed a 2-element array with a boolean (`Inventory.cpp:1716`),
  so thrown weapons resurrected their `ReplacementItem`; `ResolveRandomItem` compared `ResRef`s
  case-sensitively (`Interface.cpp:3437,3464`), so a lowercase `up` cell spawned a literal item.
- **Missing limbs**: `Game::SetExpansion`'s `case 0` (`PlayMode = 2` + `InitActorPos` per PC,
  `Game.cpp:2372–2382`), `GetMap`'s `AREA_OVERRIDE` `Maze.CustomizeArea` (`Game.cpp:706–714`),
  and the constructor's `restmovies` fill from `restmov.2da` (`Game.cpp:87–97`) — the last made
  `GetDream`'s area-type fallback dead.
- **Retention the oracle does not have** (rule 21): `ItemCache`/`SpellCache` were plain `Map`s
  keyed exactly where upstream's are `ResRefRCCache` (`CstrHashCI`), so the same resource under a
  second spelling made a second entry whose refCount no `DecRef` could ever release — `RCCache` now
  takes the template's HASH parameter and GameData builds both caches with the ResRef fold.
  `consolidateParty` also fetched a bardsong `Spell` with no paired `FreeSpell` (`Game.cpp:328`).

Two deliberate decisions:

- **A dead script's slot is still released — deviation kept, now documented.** `executeScript`
  copies the `Holder` upstream, so `script.reset()` on a dead script drops only the local
  reference and the slot keeps it; `GameScript::Update` has no `dead` test
  (`GameScript.cpp:1859–1875`), so a script that cleared itself keeps re-evaluating its response
  blocks for the rest of the area. `GameScript.h:361` says the opposite ("should be deleted when
  done running"), the port has done the header's intent since r926, and the behaviour is pinned
  (`script-tick.test.js`). Rather than trade a fixed behaviour for a literal reading of the code,
  the port keeps disposing and releasing the slot, and the branch now carries the deviation and
  its cites in the source (rule 1/13).
- **`Map.addActor`'s `setSpeed(false)` (W-4) becomes unconditional.** The recorded headless
  deviation stays — headless actors have no animation to derive `walkScale` from and `walkTo`
  early-returns without it — but it no longer depends on `this.tileProps`, so the same `AddActor`
  cannot behave differently on a decoded area and a synthetic one.

Verification: `npm test` **5798 passed / 0 failed / 212 skipped** (peak tree RSS 2.24 GiB under
the 4 GiB guard), `npm run check` exit 0 (purity 0/0 in 438 engine files, 16 212 cites, 0 stale —
the two `Spell.cpp:396` cites became `Spell.cpp:269`, the oracle's real OverrideTarget line), and
`npm run build:web` exit 0.

## 2026-12-04 · Records resolves old kit values and refreshes the race label

Kit Info uses the shared `GetKitIndex` lookup to resolve older usability
flags and indexed kit values (`GUIScripts/GUIREC.py:792–811`,
`GUIScripts/GUICommon.py:304–323`). The stock button test checks the
Fighter and Berserker descriptions from the local game tables and TLK.
The Records page also uses the shared base-race lookup on selection
changes. When a race row is unavailable, the port clears the label
(`GUIScripts/GUIREC.py:191–195`, `GUIScripts/GUICommon.py:249–261`).

## 2026-12-04 · Level Up opens during the Records press

The Records button now completes Level Up preparation and opens the
modal in the same input dispatch. The engine preparation already runs
synchronously, so deferring display left an interval for another
Records input after gains were prepared (`LevelUp.py:52–90,148–182,269–277`).
The header uses GetPlayerName's default short display name
(`LevelUp.py:80–84`, `GUIScript.cpp:5452–5467`). The stock CHU test
clicks through Records, verifies the name, toggles the forecast, and
exercises Escape before and after the proficiency pick.

## 2026-12-04 · Party Reform uses the live roster and party-slot IDs

The Records path now supplies the roster count, and the automatic
overflow path supplies the configured cap
(`GUIScripts/PartyReform.py:17–29`, `GUIScripts/GameCheck.py:13`).
LeaveParty resolves the party-slot argument through the same ID split
as the upstream binding (`GUIScript.cpp:123–132,10417–10455`).
The port clears the Remove action on a protected selection, hides every
empty portrait, and rejects a stale confirmation if its slot now holds a
different actor (`GUIScripts/PartyReform.py:31–58,78–87`). Real-data
HUD input covers Records, overflow, the portrait, cancellation, and
removal with the companion's post-dismissal dialogue.

## 2026-12-04 · Dual Class preserves the new wizard book

The browser forwards the new-mage flag to the class switch, preserving
wizard slots assigned by the authored picker
(`GUIScripts/DualClass.py:158–172,515–519`). When Back discards the
pending picks, the port disables Done until the player completes them
again (`GUIScripts/DualClass.py:274–287,537–538`). The header uses the
short name and requests the authored portrait fallback when needed
(`GUIScripts/DualClass.py:97–109`, `GUIScript.cpp:3385–3397`).
The stock test enters through Records on the live HUD and verifies
wizard spells and slots after confirmation and the thief Back gate.

## 2026-12-04 · PNG portraits reach CHU controls

The shared ImageMgr lookup tries PNG after BMP, using the existing
registered PNG format and decoder
(`ResourceManager.cpp:185–226`, `PNGImporter.cpp:198–202`).
The PNG importer now produces the same Sprite2D contract as other
decoded game art and fills a supplied palette for indexed images
(`PNGImporter.cpp:125–196`). With the video driver active, the stock
Records window resolves its original fallback. Selecting another
character through the HUD replaces the fallback with the PNG and
preserves its alpha (`Actor.cpp:6478–6485`).

## 2026-12-04 · Action-bar weapon and quiver picks follow the selected slot

The ability picker receives a native quick-slot ID from the character,
so SetupQuickItemSlot uses it without translation. The quiver picker
retains the slot-table row for DragItem and DropDraggedItem
(`ActionsWindow.py:130–204`, `GUIScript.cpp:8993–9050,9220–9615`).
The stock action-bar tests use the returning dagger and two real
ammunition stacks with remapped rows. They check the saved header, the
equipped stack, and the unchanged counts.

## 2026-12-04 · Quick-spell buttons cast the stored spell

The SpellCast binding handles mode -2 using the resource and book mask
saved in the quick slot. It finds the matching ready memorization and
routes it through the same targeting code as an ordinary cast
(`GUIScript.cpp:11217–11228,11252–11271`,
`Spellbook.cpp:1006–1023,1109–1124`). The stock bar test assigns
Magic Missile with Armor ahead of it, confirms the resulting cast
action, and confirms that a depleted assignment cannot cast.

## 2026-12-04 · Equipment paging uses equipment entries

The stock action bar pages through the actor's equipment headers.
The port uses GetEquipmentInfo to validate Next on this row because
the upstream shared right-arrow handler clamps using a spell count
(`ActionsWindow.py:696–724`, `GUIScript.cpp:10646–10723`).
The regression uses a noncaster and confirms the last page dispatches
the equipment index shown. The same test checks that a real quick-slot
potion shows the stack count, queues use from its native slot, and
refuses use at zero charges (`GUIScript.cpp:11369–11375`).

## 2026-12-04 · Rest runs companion pre-rest scripts

The browser's Rest control now calls the RunRestScripts binding before
arming the ordinary timer (`MenuWindow.py:307–319`). The binding uses
the original `PDIALOG` column for the campaign expansion and releases
each temporary GameScript after evaluating it
(`GUIScript.cpp:11536–11574`, `GameScript.cpp:1804–1814`).
The port visits all roster positions and skips dead actors so a dead
slot cannot hide a later living companion (`Game.cpp:222–239`).
The stock HUD test covers a companion response and an ordinary,
delayed refusal shown in the message pane.

## 2026-12-04 · Quick Loot window load recovery

The scripted container window verifies the current container and loads the CHU
before hiding the action and message panes. If the window load fails, the port
logs the pack and window id and releases the current container through the same
binding as Done, so the GUI loop can exit container mode
(`Container.py:112–143,244–247`, `Interface.cpp:1959–1967,3482–3492`).
The BG2:EE HUD integration test clicks Quick Loot, draws the original arrow
icon and count, transfers the stack between the pile and backpack, and closes
the window with both Done and Escape.

## 2026-12-04 · Sequencer choices retain their spell resource references

The spell-choice helper restores the dictionary's `SpellResRef` field
when gathering memorized spells (`Spellbook.py:127–148`,
`GUIScript.cpp:8365–8382`). The port normalizes each choice for the
exclusions table and skips unreadable entries before adding them to the
list of aggregated spells. Stock BG2:EE casts now exercise the original
Minor Sequencer and Contingency editors, including icons, descriptions,
selection, cancellation, confirmation, the stored effects list and
dispelling a contingency from that list.

## 2026-12-04 · Records export preserves the provisional character's display name

Set both display names when creating the named provisional party member,
as `SetPlayerName` does (`GUIScript.cpp:5497–5509`). The CHR header takes
the short name (`CREImporter.cpp:545–547`), so leaving it on the creature
template wrote a placeholder even when the Records page showed the
character's name. The stock BG2:EE Records test uses screen input to name,
cancel and save an export, re-imports the character, verifies the edited
BIO, and checks that reopening the window lists the new CHR.

## 2026-12-04 · Records lists and previews localized BG2:EE voices

The Records voice picker includes the localized directory already mounted for
audio lookup (`Interface.cpp:265–272`). The port folds duplicate voice names
and connects the Play control to the existing speech binding
(`GUIScript.cpp:3738–3751`). It advances the selection after identifying a
playable sample because the advance-before-play order in
`GUIRECCommon.py:194–201` can produce a missing WAV. The stock BG2:EE HUD
test uses the installed list and verifies Play, Done, Cancel and Escape.

## 2026-12-04 · Records custom PNG picker and portrait refresh

Profile portraits now have the resource mount that corresponds to their
directory listing (`Interface.cpp:262–263,352–354`). PNG availability
uses the plugin registry (`Interface.cpp:1287–1290,2276–2281`). The frame
loop resolves `PORTWIN` through the scripting alias table
(`GUIScriptInterface.cpp:39–43`, `Interface.cpp:728–735`).
The stock BG2:EE test checks built-in browsing and confirmation, custom
preview and cancellation, and the sidebar pixel after applying separate
medium and small profile PNGs through the original controls.
