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
[2026-11-22 authored GUIW panel, options windows and proficiency flow](archive/decisions-2026-11-22-authored-guiw-and-windows.md) and
[2026-11-25 to 2026-11-27](archive/decisions-2026-11-25-to-27.md) and
[2026-11-28 to 2026-11-29](archive/decisions-2026-11-28-to-29.md) and
[2026-11-30 to 2026-12-03](archive/decisions-2026-11-30-to-12-03.md) preserve the earlier
entries, dates and headings.
[2026-12-03 to 2026-12-06 (r1748)](archive/decisions-2026-12-03-to-2026-12-06.md) holds the sweep and wave-13/early wave-14 entries, and
[2026-12-06 wave 14 and wave 15 (r1749–r1763)](archive/decisions-2026-12-06-wave-14-to-15.md) the batch entries of those waves. Append new decisions at the end of this file.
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

## 2026-12-06 · r1766 — parity wave 16 closed (45 rows)

Source: [`audit-parity-wave16-2026-12-06.md`](audit-parity-wave16-2026-12-06.md) §10, batches B1–B4.
Rows and their statuses are in `found-issues-archive.md` (r1766 section).

- **Live laws (B1).** The cache directory owns its byte count (`set`/`delete`/`clear`), so the
  `LoadGame`/`SwapoutArea` deletes no longer make the budget over-evict (`FileCache.cpp:20–43`).
  The second speech limb (`resolveSpeech`) is deleted; the voice plays once, inside
  `DisplayStringCore` (`Actions.cpp:1780`). The actor's `svc()` reads the five `CFGCache` options
  as live getters (`Actor.cpp:1572–1585`). Existence sounds get the audio listener and Core's
  `WithinAudibleRange` (`Actor.cpp:3901,3904`). The item ext header keeps its three
  `MeleeAnimation` words (`ITMImporter.cpp:314–316`), so armed actors stop always jabbing.
- **Interface-ctor wiring.** Boot now calls `setVFSConfig` (`Interface.cpp:281`), builds the
  `PathFinderScheduler` from the two pathfinder options (`:673,678`), and offers
  `registerInterfaceHotKeys`, which binds Ctrl+Space to the console (`:665–671`).
- **IWD2 and the Python facade (B2).** `GetActor`'s `RULES_3ED` block is ported
  (`AREImporter.cpp:1138–1161`). The facade gains `getGame`, `feats` (resolves `Feats.<name>`,
  `GUIScript.cpp:10216–10224`) and `resetActionBar` (`:10723`).
- **Records with behaviour (B3).** Song-list default 0 (`Map.h:470`). An odd TIS
  `TilesSectionLen` is warned about, not refused. `SetupHP` reads `hpconbon` row `CON-1` and
  takes `opts.isBG1` (`LUCommon.py:378,435–436`). `Resurrect` logs an over-long death variable.
  Each action name has one home. The nine `nullptr` script names are bound to `null`, so they
  warn once as upstream does. `DataStream.writePoint` and `Tooltip.TextSize` exist. The TTF
  non-scalable branch calls `setPixelSizes(height, width)` on the chosen strike.
- **Deviations recorded here (no code change):**
  - _StupidityDetector (S1-04)._ It vets a cache **directory** before deleting its files
    (`Interface.cpp:3084–3114`). Our cache is an in-memory map with no directory, so there is
    nothing to vet. It stays ported and tested for a future disk-backed cache.
  - _`gemrb_path.txt` (S1-07)._ Upstream writes it so WeiDU can find the game
    (`Interface.cpp:655–662`). The port mounts game folders read-only and WeiDU never runs
    against a browser mount, so the file is not written.
  - _ACM decoder naming (S1-12)._ `ACMReader.js` re-implements `decoder.cpp` and `unpacker.cpp`
    (23 functions) under its own names, with no entry until now. It decodes the same bit-stream.
    Re-porting it under upstream's names is a naming task and waits for
    the audio milestone (sounds are skipped by the boot plan).
  - _ZLib seek-back (S1-13)._ The web inflater has no `inflateSyncInfo`, so the
    `Seek(-avail_in)` tail is computed from the bytes `inflate` reports consumed. Every current
    caller passes exact block lengths, so the branch is latent.
  - _IWD2/PST unhardcoded tables (S4-02)._ Only bg2/bg2ee/shared are vendored. The IWD2 and PST
    sets land with their milestones, after BG2:EE (AGENTS.md "Default target and sequencing").
  - _`ACTION_DEFERRED` (S6-06)._ GemRB reads resources synchronously. On the web host a
    one-shot action can need a resource the async read path has not prepared yet. The action
    returns `ACTION_DEFERRED` and stays at the head of its queue until the resource is ready
    (`GameScript.js:648`; upstream's loop is `Actions.cpp:646–696`). This is the thinnest seam
    rule 11 allows; the bytes still come through `ResourceManager`'s read path.
- **Closed without a change.** S2-02 is unreachable: the GAM writer supports only BG2/TOB and
  PST, where the section cursor is upstream's value. S2-06 is a mislabel: `Readiness:` is a
  reviewed estimate (README.md:33); `port-methods.mjs` now calls its column `ledger=`. S4-08 is
  disproven: the auditor skipped the 8-byte replacement resref at 0x10, so the ITM offsets are right.
- **Tooling (B4).** `mem-guard.mjs` bounds each `ps` snapshot at 5 s. `check-oracle-cites.mjs`
  adds a report-only named-cite check: `Name (File:a–b)` whose window never mentions the name
  (`--list-names` lists them, `--strict-names` fails on them).
- **Pins:** `r1766-wave16-b1.test.js` (5), `r1766-wave16-b2b3.test.js` (11), `ttf-font.test.js`
  (amended), `stat-trigger-links-verify.test.js` (the reserved names are now `null`).

## 2026-12-06 · r1767 — the depth census: measuring the port instead of remembering it

Plan: [remaining-parts-plan.md](remaining-parts-plan.md) §3.1 and §15 round A. The ledger's
`portPercent` is a hand judgement, and §1.2 showed it had drifted (methods its notes call "not
ported yet" resolve in the tree). Before any later phase can be sized, the number has to be
measured. This round lands the measuring instrument and its first run; it changes no engine code.

- **`scripts/port-depth.mjs`** — a function-body depth census. Upstream side: every function
  definition in a `.cpp` with its line span, body LOC (comments and blank lines excluded), branch
  points (`if`, `case`, `?:`, `&&`, `||`) and game-type checks (`HasFeature(GFFlags::…)`,
  `GameType`, `IsIWD2`, `pstflags`). Port side: the same names through the shared resolver,
  counting the same metrics plus the `File.cpp:` cites that land inside the upstream span. Flags:
  `SHALLOW`, `FEATURE-DROP`, `UNCITED`, `STUB`, each at the threshold §3.1 states. `--out` writes
  the per-file tables and `summary.json` (round A: Actor/Inventory/FXOpcodes →
  `grb-tmp/port-depth/`); `--all` covers every must-port `.cpp` partial in ~4 s.
- **The resolver has one home now.** `toCamel`/`ALIASES`/`FOLDED`/`resolveElsewhere`/
  `classNameFor`/`hasConstructor` moved from `port-methods.mjs` into `scripts/port-resolve.mjs`, so
  the name census and the depth census cannot disagree about what "ported" means. `port-methods`
  output is byte-identical after the move (1,305/1,305 present, 0 missing).
- **Four resolution layers the first run needed** (each is "the port says where it lives", never a
  guess): a C++ constructor resolves to JS `constructor`; a name that only appears as a quoted
  string is a data-table entry (`Actor.cpp`'s `pcf_*` name table); a module-scope
  `const fx_x = factory(…)` resolves to the _factory's_ body (IWDOpcodes' eye spells), since the
  call line is not the behavior; and when several JS definitions share a name, the one whose own
  cite lands inside this upstream span wins — that is how `Inventory::RemoveItem(resref, …)`
  finds `removeItemByRef` instead of its overload's `removeItem`, and it is why `RemoveItem` no
  longer shows a false `FEATURE-DROP` for `NO_DROP_CAN_MOVE`.
- **Two shapes are not depth-measurable and now say so.** A C++ header is declarations, and the
  port has no separate header module, so `--all` skips `.h` files and an explicit header argument
  reports `depth n/a` (a 3 % "depth" for `Game.h` would be a number without a meaning). Opcode
  plugins resolve through the `EffectDesc` table (`Name → fx_fn → JS handler`) rather than by
  function name — `--all` now yields that matrix for FX (333/334 bound), IWD (112/113) and PST
  (22/23).
- **First measurements (grb-tmp/port-depth/, not ledger percentages yet):** Inventory 64.5 %,
  Actor 61.2 %, FXOpcodes 48.3 %, Game 51.7 %, Interface 45.5 %, Map 51.0 %, GameControl 65.1 %.
  These are _depth_, not parity: they count branches and LOC, and a flag is cleared by a read plus
  a pinning test, never by loosening the threshold (plan §14). Several early flags are already
  correct-as-designed deviations a read will clear — `InitActorTables` (522 upstream LOC vs 105:
  the tables are vendored 2DAs now), `PlayHitSound` (`STUB`: sounds are deferred by the boot plan),
  `pcf_stat_wis` (a data table). Others are real reading targets (`GetSavingThrow` FEATURE-DROP,
  `DetectAlignment`/`State:Stun` SHALLOW, `ChunkActor`'s `TODO`).
- **A snapshot correction the tool already earned:** `FXOpcodes.cpp` declares 666 `fx_*` lines, but
  333 of them are forward declarations; the file defines 333 handlers plus 14 helpers. Any count
  that greps `fx_*` in that file (including the plan's §5 snapshot) is doubled by the declaration
  block. The table has 377 `EffectDesc` rows deduped to 334 handlers.
- **Deviations.** None in engine behavior. The tool is a measuring instrument: `SHALLOW` never
  closes an item, and a threshold change is not a fix.
- **Pins:** `scripts/port-depth.test.js` (27) — masking (comments, string/char literals, C++ raw
  strings, JS template literals with nested `${}`), unterminated bodies clamping at EOF, macros
  that expand to braces, `#error don't` apostrophes, signature shapes (ctor init lists,
  qualifiers, trailing return types) and rejections (`if`/`for`/brace initializers/assignments),
  LOC and branch counting, feature extraction, every flag's threshold and ceiling, `depthPercent`
  weighting, the JS definition shapes (class/private/static/module/const arrow/factory const), the
  doc-block cite window, and both opcode tables plus `parseHandlerExpr`/`splitArgs`.

## 2026-12-06 · r1768 — the note re-audit, and the measured depth becomes ledger data

Plan: [remaining-parts-plan.md](remaining-parts-plan.md) §3.2, §3.3, §3.4 and §15 round B. Round A
landed the census; this round makes its figure part of the ledger and clears the notes that had
drifted (§1.2's evidence). No engine behavior changed.

- **The 50 partial notes: seven corrections, each verified before it was written.** Appended, never
  rewritten (§3.2 asks for the round that disproved a stale claim):
  `Actor.cpp`/`Actor.h` — the "not ported yet" list is empty work: CheckSilenced (Actor.js:2130),
  ConcentrationCheck (:2143), HandleCastingStance (:2000), CureInvisibility (:2017),
  ResetCommentTime (:2115), WMLevelMod (:1377 + the wild-magic roll :7347–7353 vs Actor.cpp:5257–5267),
  wildSurgeMods/WSTC (:490, :1394), and the "animation-loading stages" (:5006, :5088, :9159, :10256,
  :8324). `Interface.h`/`Interface.cpp` — the unported-helper list is stale and §3.3's canonical-home
  worry is **disproved**: boot.js only injects; canUseItemType (:1014), getRumour (:1217),
  getListFrom2DA (:1252, GameData.js:479 delegates), readItem (:3296), sanitizeItem (:2733 → law
  holder Inventory.js:143), resolveRandomItem (GameData.js:580 via :3321), the Get*Bonus family
  (GameData.js:737/:753/:805/:817/:831 vs Interface.cpp:3955–3999), resolveStatBonus (:776),
  AUTOPAUSE (:3329), setPause/Autopause (:2054, :3363), SLOT_EFFECT (Inventory.js:90), QF_ (:3609–3616).
  `Game.cpp` — "banter/weather later stages" is wrong: banter is CheckAreaComment (Game.js:1578) plus
  banterBlockFlag/Time (:170–171, :620, pinned by `game-banter.test.js`), weather is the
  Game.cpp:72–73 particle system (Game.js:133–140). `IWDOpcodes.cpp` — every handler the note names
  resolves (overlay_iwd :1703 registered as Overlay2 :2641, control_undead :2666, the seven eye spells
  as factory consts :587–599); the table's only unbound row is upstream's literal
  `EffectDesc(nullptr, nullptr, 0, 0)` (`IWDOpcodes.cpp:280`). `PSTOpcodes.cpp` — plan §1.2 said the
  ledger still listed Overlay as missing; it did not (r1517 closed it), so only the depth figure was
  added.
- **Claims that were checked and stand.** `GUIScriptInterface.h`'s `ControlScriptingRef.ScriptingClass()`
  with no JS proxy layer, and `TextArea.h`'s `SetSelectable` (declared at `TextArea.h:160`, defined
  nowhere upstream) — both stay open, and both are already Phase 5 items (plan §8.2).
- **`depthPercent` is ledger data now, with one producer.** `scripts/port-depth.mjs` owns the census;
  `port-ledger.mjs` calls it for every partial `.cpp` (headers are declarations and get no ratio), so
  `npm run port:report` can never print a figure the census did not measure. `depthPercent` joined the
  ledger's durable field set — otherwise `port:report` would silently drop it. `port-status.md` gained
  a generated **Measured depth** section, lowest first, with the hand `portPercent` beside it.
  `port-depth.mjs --check` runs at the end of `npm run check`, report-only per §3.4: it prints drift and
  never fails the gate.
- **What the first measured table says, and what it does not.** 28 partial `.cpp` files measured:
  TTFFontManager.cpp 0 %, VFS.cpp 18.4 %, GameScript.cpp 19.1 %, TTFFont.cpp 22.4 %, SDL20Video.cpp
  29.6 %, Video.cpp 43.7 %, Interface.cpp 45.5 %, PathFinder.cpp 46.2 % … Inventory.cpp 64.5 %,
  GameControl.cpp 65.1 % (full table in the report). Every figure is far below the hand `portPercent`,
  and that gap is **not** proof that the hand numbers lie: depth counts branch _shape_, so a port that
  delegates (`TTFFontManager` → the platform raster seam), reads a table (`InitActorTables`, 105 JS LOC
  vs 522 upstream), or factors many handlers into one factory (`makeMainStatModifier`) scores low while
  being faithful. Depth ranks reading — GameScript.cpp 19.1 % and the §7.2 "never read in full" list
  agree, which is the point — and a flag clears by a branch-level read plus a pin, never by a threshold
  change (§14). The hand `portPercent` stays the coverage estimate until the census is reviewed
  function by function; the two columns now sit side by side so no later round can confuse them.
- **Log hygiene.** The decision log crossed ~740 lines, so the wave-14/15 entries (r1749–r1763) moved
  verbatim to [archive/decisions-2026-12-06-wave-14-to-15.md](archive/decisions-2026-12-06-wave-14-to-15.md)
  and are linked from the header and the archive index (owner directive, round 864).
- **Deviations.** None. The only new behavior is tooling: the ledger's `depthPercent` field, the
  report section and the report-only check.

## 2026-12-06 · r1769 — §4 re-sorted on measured depth, and the Inventory slot slice read clean

Plan: [remaining-parts-plan.md](remaining-parts-plan.md) §3.4 exit criterion and §4 item 1.9 (the
slice the plan calls the equip/weapon cluster). Report first, per rule 20:
[audit-inventory-equip-2026-12-06.md](audit-inventory-equip-2026-12-06.md).

- **§4's order now follows the census.** The three impact tiers stay (every frame → common actions →
  rare paths) and inside each tier the rows are ordered by measured remaining depth (upstream LOC the
  JS does not mirror). Two moves the measurement forced, both recorded as _claims to test_, not
  conclusions: `GameScript.cpp` from the last tier to the first (the ledger says only debug dumps
  remain; the census sees a fraction of upstream's branch shape, and §7.2 already lists the module as
  never read in full), and `Interface.cpp` from sixth to second (largest remaining hub after
  `Actor.cpp`, and its old note had never been ranked on real work). The figures stay in
  [port status](port-status.md) — the plan carries order, not numbers.
- **The slice was scheduled as an exception, and it is written down as one.** §15's round C named the
  Inventory equip/slot slice before the re-sort; after the re-sort it is 1.9. It was still the right
  first slice because its fixtures and pins already exist and the census's flags there are exactly the
  equip/slot law, so the round read it and reported. Later rounds take §4 top down.
- **The slot cluster is faithful.** Read branch by branch against the oracle: `HasItemInSlot`,
  `IsSlotEmpty`, `GetShieldSlot` (IWD2 ladder), `FindCandidateSlot` (STACKED/stack-amount law),
  `GetEquipExclusion`, `GetWeaponQuickSlot` (C++ truncating division preserved with `Math.trunc`), and
  the `Set*Slot` first-set-wins setters. Two census flags were false positives and are explained in
  the report: `hasItemInSlot`'s `SHALLOW` is a LOC artifact (four branches on both sides), and
  `Init`'s `SHALLOW` cannot see that the slot statics became module constants (r1128).
- **Three findings, all closed** (rows in [found issues](found-issues-archive.md)): `GetRangedSlot` is
  declared at `Inventory.h:349` and defined nowhere upstream, so the port's accessor is a recorded
  addition; two stale cites plus ten uncited slot accessors got exact spans (that is what `UNCITED`
  was reporting, so the flag now reads 10 instead of 25); and the census's `STUB` on `getWeaponSlot`
  was an overload pairing artifact — an overload crossed with a different JS arity now reports
  `OVERLOAD` instead of the size flags, while a cite-linked match (which proves identity) is exempt.
  Pinned in `scripts/port-depth.test.js` (29 tests).
- **Deviations.** `GetEquipExclusion` does not call `gamedata->FreeItem`: the port holds plain objects
  and `freeItem` is the documented no-op seam — recorded in the report next to its upstream body.

## 2026-12-06 · r1770 — Actor's ten flags closed, and the pathfinder debug channel comes over

Plan: [remaining-parts-plan.md](remaining-parts-plan.md) §4 item 1.1 (the re-sorted first row, via the
census) and item 1.10 (`LogDebugPathfinder`). Report first (rule 20):
[audit-actor-flags-2026-12-06.md](audit-actor-flags-2026-12-06.md). One engine behavior gains a
missing trace; nothing else changes behavior.

- **Ten flags, ten verdicts** (the report's §1 table has each with its cite). Seven were the tool's
  over-reporting, now fixed and pinned: `GetSavingThrow`/`ShouldModifyMorale` do carry their PST
  branches (`Actor.js:3180–3186`, `:1706–1707`) — the match simply did not know the port spells the
  field `pst_flags`; `PlayHitSound`, `ChunkActor`, IWD's `OV_BOUNCE`/`OV_BOUNCE2` and
  `Interface::HandleEvents` all quote an **upstream** `TODO`/`FIXME`; `CalculateRandomWalkPoint`'s
  `TODO(unverified)` is the port's own deviation record (rule 21), not a missing body. Two were
  explained as structure: the `Actor` ctor's `GameType` guard is the once-per-game
  `InitActorTables` call, which the port does at boot (`boot.js:3545`), and `InitActorTables`'
  feature reads live where they are consumed (`boot.js:3657`, `Actor.js:1329`, `:7193`) while the
  tables themselves come from the vendored 2DAs (rule 2 exception).
- **The one real gap: `LogDebugPathfinder`.** Upstream's DEBUG channel (`PathFinder.h:31–38`), gated
  on `DebugMode::PATHFINDER`, was missing entirely, which is why `NewPath` and `FindPath` read
  `SHALLOW` — most of their bodies are these traces. Ported now at all five sites with upstream's
  argument order: `Actor::NewPath`'s PATH-TRIES ABANDON line (`:8299–8303`, script name, position,
  saved destination, tries, max, action id) and re-path line (`:8306–8309`), and `FindPath`'s entry
  tuple (`:299–302`), `"{} can't fit in destination"` (`:329–332`) and `"Pathing failed for {}"`
  (`:605–607`). `savedDest` is materialized because upstream's `WalkTo` takes its first argument by
  reference.
- **Corrected in the plan itself.** §3.1's "known live `STUB` example" was `IWDOpcodes.js`'s
  `OV_BOUNCE` note — upstream's own TODO, copied faithfully. The bullet now says what the rule
  actually needs (the port must _collapse_ upstream work), so a later round cannot cite a faithful
  copy as evidence of a stub.
- **Pins.** `r1770-pathfinder-debug-log.test.js` (5): the gate is silent without the bit and speaks
  with it, both `NewPath` branches carry the right fields in order, the no-op branch logs nothing,
  and `FindPath`'s can't-fit line appears once. Mutation-checked — dropping the `inDebugMode` guard
  fails 2 of 5. `scripts/port-depth.test.js` (33) adds the four rule pins: flag spelling, upstream
  TODO/FIXME, `TODO(unverified)`, and thin-body parity.

## 2026-12-06 · r1771 — two resolver defects the Interface read exposed

Continuing §4 item 1.2 (`Interface.cpp`, measured 45.5 %). Reading its flag table turned up two ways
the census could resolve a row to the wrong JS: both are tool defects, both are now pinned in
`scripts/port-depth.test.js` (35 tests). No engine change.

- **A call statement was read as a method definition.** `\ttoggleViewsVisible(!active, "HIDE_CUT");`
  at one-tab indent has exactly a class method's shape, so the scanner recorded it as a definition —
  `Interface::GSUpdate` and `Interface::ToggleViewsVisible` resolved to their own _call sites_
  (`Interface.js:1446`, `:1375`) and reported an empty body (`loc 0`), i.e. two false `STUB` rows.
  A definition always has a body: the brace-less form is now accepted only for the module-scope
  `const NAME = (…) => expr;` shape. Both rows resolve to their real bodies (`gsUpdate` `:2093`,
  `toggleViewsVisible` `:4081`) and the file's `STUB` count is 0.
- **An abstract base was accepted as the port of a body.** `Interface::LoadGame` fell through to the
  relocation layer, which found `SaveGameMgr.loadGame` — a one-line `throw new Error("abstract — a
concrete importer must override it")` — and counted the row as covered. An interface declaration is
  not the port of a 77-LOC body, so a relocated match whose body is only a throw is rejected and the
  row is reported unresolved with the reason (`LoadGame → only an abstract throw in
core/SaveGameMgr.js`). The real load path runs through boot's `pumpLoadGame` (`boot.js:5571`), so a
  later round must decide whether `Interface::LoadGame` gets a named function or a `FOLDED` entry;
  the census now says which question is open instead of hiding it.
- **What the rest of the Interface flags are.** `Interface`'s constructor, `LoadGemRBINI`,
  `InitAudio`, `LoadGame` and `SanitizeItem` are the _hub delegation_ shape: the law lives in the
  module that owns the data (r1769's canonical-home check), and the census cannot see through a
  delegation, so their `SHALLOW`/`FEATURE-DROP` rows are structural, not missing work. That is
  recorded here so a later round does not re-read them as gaps.

## 2026-12-06 · r1772 — the GUI seams measured: Phase 5 step 1 done, and a census defect (D-1)

Round B's last clause was "extend the census to every must-port partial **and the GUI seams**".
The partials landed in r1768; this round measures the seams, so plan §8's assessment step is
closed and Phase 5 has numbers.

- **`--seams` selector** (`scripts/port-depth.mjs`, `selectTargets`). `kind: "seam"` records are
  measured when the ledger still claims work on them (`partial`/`verified`/`ported`); `done` hub
  wiring (e.g. `Interface.cpp` → `boot.js`) and `not-started` records are skipped — there is no JS
  body to compare. `selectTargets` is exported so the rule is pinned in `port-depth.test.js` (37
  tests) rather than living inside `main`.
- **Seam depth stays informational, not ledger data.** `depthPercent` is written to
  `port-manifest*.json` only for `kind: "port"` partials, so `--seams` cannot churn the ledger or
  the generated report, and `port-depth --check` still reads `0 drifted, 0 unmeasured`.
- **The measurement** (19 GUI `.cpp` records, 12.9–64.9 %) is tabled in plan §8. Every one is
  engine-side behaviour — none is host wiring — so the plan's premise for Phase 5 holds, and the
  three thinnest (`GUIAnimation` 12.9 %, `GUIFactory` 26.9 %, `TextContainer` 35.3 %) are the
  entry queue. `verified` in the ledger is a verdict about behaviour pinned at the host boundary,
  not a claim about body depth; the two are now visibly different numbers.
- **Defect D-1** (found-issues, open): the JS index is name-keyed and first-wins, so a second
  class's same-named method is dropped from the scan. `Content::LayoutForPointInRegion`
  (`TextContainer.cpp:19–22`) shadows `ContentContainer::` (`:81–223`) and the 111-line body is
  paired with a 1-line JS body — a false `SHALLOW`. Two reading rules follow for every depth
  number until the class-aware fix: a GUI `SHALLOW` row is a question, not a verdict, and
  delegation wrappers (`appendText` → `appendTextStyled`) read as shallow by construction.
  Pinned with a test that states the current behaviour so the fix has a target.

## 2026-12-06 · r1773 — plan item 1.3 (`GameScript.cpp`): the fold named, and `printFunction` ported

The census put `GameScript.js` at 19.1 % with 14 unresolved functions, and plan §4's note said only
the debug dumps remained. The read ([audit](audit-gamescript-2026-12-06.md)) settles it: the setup
family is implemented, but as **one generic factory per shape** (`createOpcodeTable`,
`applyOverrides`, `applyFlags`, `readObjectLayouts` in `ScriptTables.js`) instead of upstream's three
near-identical per-kind loops. Nothing was missing.

- **`FOLDED` carries the consolidation.** 13 entries name the factory and the span each upstream
  function maps to (`GameScript.cpp:1383–1664,1666–1734`). Unresolved 14 → 2, and depth 19.1 → 17.9 %
  because a folded row stops counting as covered — the lower number is the honest one.
- **`printFunction` is a real port, not a debug nicety.** Upstream formats diagnostics with
  `fmt::format("{} {:*^{}}", value, str, len)` where `len` is the index of `(`, which _truncates_ the
  symbol at its parameter list. The port printed the whole IDS name. `printFunction(symbol, value)` now
  does the truncation and the five setup diagnostics format through it; the too-high errors keep the
  full name, as upstream does. Pinned with exact message strings, not `includes`.
- **Upstream's silent drop now logs.** `SetupOverrideTriggers` builds "Couldn't assign function to
  override trigger: …" and `continue`s without logging (:1610–1615). Rule 12 forbids the silent path,
  so the port logs it as a marked addition with upstream's own text.
- **`CleanupIEScript` is a documented fold, not a gap.** It frees five process-global tables that the
  port does not have (`initializeIEScript` returns them; the GC owns them). A no-op that logged would
  be noise; the `FOLDED` reason records why there is nothing to free, and says what would invalidate it
  (module-level caches).
- **Tool note.** A nested-closure scanner was prototyped to make these rows resolvable by name and
  measured **0 changed rows across all 56 censused files**: relocation still needs the name to appear,
  and the port renamed the work. Reverted rather than shipped as dead machinery; `FOLDED` is the
  mechanism that expresses a consolidation.

## 2026-12-06 · r1774 — item 1.4 (`Map.cpp`), and the resolver's greedy pass (D-3)

Plan §4 item 1.4's first slice, which turned into an instrument fix: the file read 51 % because
`Map::DrawMap` (189 LOC, 46 branches) was paired with `updateVVCells` (7 LOC) — a helper whose doc
comment cites `Map.cpp:1100`.

- **The defect (D-3).** `censusFile` resolved rows in one greedy pass: name first, then a cite match,
  claiming the JS definition as it went. A wide upstream row with no twin could therefore claim a big
  JS body by score, and the row that owns that body **by name** then fell through to whatever else
  cited one of its lines. Resolution is now two passes (`planResolutions`): pass 1 resolves every row
  by name/`FOLDED`/relocation and reserves those definitions; pass 2 gives the remainder a cite match,
  which may never take a reserved definition. Mutation-checked pin: removing the reserve fails the
  new test.
- **Re-baselined, verified against the code.** Map 51 → 56.3 %, SDL20Video 29.6 → 42.6 %,
  SDLVideo 46.4 → 58.7 %, Actor 61.2 → 60.7 %. The rises are the port's own name matches
  (`drawMap`, `processEvent`, `blitSpriteClipped`); the fall is rows that had borrowed an unrelated
  helper losing it — and those became honest renames/closures: `Actor::GetClab` → `getClabForKitRow`,
  `Actor::OfType` → a local helper, `Actor::GetClabIWD2` → deliberately unported until Phase 7, so it
  stays unresolved rather than folded.
- **Two rows folded with reasons** instead of staying "unresolved": `Map::Spawns` →
  `readSpawnGroups` (`core/Spawn.js:31`) and `MapNote::MapNote` → the `MapNote` class ctor. The spawn
  reader had no test; it has three now (`r1774-spawngrp.test.js`), pinning upstream's row-count-sized
  creature vector and the skipped all-default column.
- **The other 33 flags are read, not closed** ([audit](audit-map-2026-12-06.md) §2): `SelectObject`
  and `GetScriptableByDialog` are compact (`switch`/table forms with equal or higher branch counts),
  `GetColor` is a nine-entry table, the UNCITED cluster delegates to `TileProps` helpers whose own
  bodies cite upstream, the `AddProjectile`/`AddMapNote` OVERLOADs are C++ overloads behind one
  JS defaulted parameter, and `DrawDebugOverlay`/`DrawWallPolygons` are host raster seams.
  One false `FEATURE-DROP` remains for the record: `UpdateScripts` reads `RULES_3ED` through
  `#isThirdEdition` (`Map.js:860`), which a literal flag search cannot see — the same family as
  r1770's `pst_flags` over-report, so it is a reading rule, not a gap.

## 2026-12-06 · r1775 — item 1.5 (`Game.cpp`): the restmov arrays, and a disproven suspicion

`Game.cpp` is the second hub after `Interface.cpp`: 108 functions, almost all accessors, and its big
bodies live in modules that own the data. The read produced one structural fix and one retraction.

- **The restmov trio (G-1).** Upstream builds `restmovies`/`daymovies`/`nightmovies` once at
  construction (`Game.cpp:86–97`, eight slots each, `"********"` via `std::fill`); the port built only
  the first and re-queried the 2DA inside `getDayNightMovie`/`getRestMovie`. Now all three arrays are
  built once and the getters read them, `getRestMovie` delegates the area split to `getDream` exactly
  as upstream's `if (dream == 0 || dream > 7) movie = GetDream(area)`, and the day → nightmovies
  inversion stays verbatim. Marked port decision inside the loop: upstream writes all eight rows even
  when the table is short (storing the importer's `*`), the port keeps the inert `"********"`.
- **`GetPC`'s `onlyAlive` was _not_ a compaction (G-2).** The `SHALLOW` flag (13 LOC → 3) invited the
  reading "return the slot-th living member"; implementing that broke three party tests within a
  minute. Upstream's `--slot` runs on every pass, dead members included, so the answer is
  `pcs[slot]` when that member is alive. Reverted before landing, the trap is written into the method
  comment, and the law is pinned. This is the census's second over-report family after r1770's
  `pst_flags`: a compact JS body can be _more_ faithful than its LOC ratio suggests, and a flag is
  never self-evident.
- **Five delegations folded with reasons** (`CastOnRest`, `CastOnRestHealingAmount`, `HealingResource`,
  `Injured` → `core/Rest.js`; `AddJournalEntry` → `core/Journal.js`), so `Game.cpp` reports **0
  unresolved** and its 51.2 % is no longer inflated by work that exists elsewhere. The drop from
  51.7 % is exactly those folds: a folded row stops counting as covered.
- **`advanceTime` verified section by section** against `Game.cpp:1429–1512` (weather bit, clock
  update, inventory expiry, day/night song, constitution + regeneration heals, auto-lock doors,
  familiar teleport, fatigue timers, `ChangeMap` and the daylight movie) — no gap found, which is why
  this slice's engine change is small and its value is the two new pin files.

## 2026-12-06 · r1776 — item 1.6 (`EffectQueue.cpp`): the census was measuring shims

Plan §4 item 1.6's first slice. The file read 50.7 % with two implausible flags: `AddEffect`
(158 LOC, 40 branches) at 12 JS LOC and `match_ids` (53 LOC) at 1.

- **The shim defect (D-4a).** The port keeps upstream's name as a one-line twin next to the real
  implementation — `match_ids(t, s, v) { return matchIds(t, s, v); }` — so the by-name resolver
  measured the wrapper. `planResolutions` now follows a bare `return otherName(...)` body to the body
  it calls: bounded to 4 hops (rule 21), never onto a definition another row owns by name (a shared
  helper is not double-counted), and never for `return this.foo()` (a member call can mean a different
  law). Fourteen rows across the census move; EffectQueue 50.7 → 52.7, Projectile 62.5 → 64.6,
  Game 51.7 → 51.9. Two pins, mutation-checked by commenting the call out.
- **`DecreaseEffect` folded, not missing.** It is the inline `dec` closure inside `resolveEffect`'s
  immunity chain (`EffectQueue.js:1948`); the file now reports 0 unresolved.
- **The two big flags are ported (D-4c).** `addEffectToTarget` is upstream's whole `FX_TARGET_*`
  dispatch — every case, the OWN_SIDE/OTHER_SIDE → PARTY rewrite, the caster-level fallback, the
  reversed fan-out order and the unknown-target log — and `removeAllEffectsBySource` carries the
  `EFFECT_SPECIAL_UNDO` reverse-effect chain. The census pairs both to `addEffect` because the JS name
  matches the first overload.
- **Why the cite fallback could not rescue them (D-4b, open).** The port writes long spans as one full
  cite plus bare `:NNN` continuations (`(EffectQueue.cpp:522–529, 576–583)`); `extractCites` only
  reads `File.cpp:NNN`. Teaching it to continue the last named file is right in principle, but
  measured together with the cite-priority rule it moved eight files in both directions
  (`TTFFont` 22.4 → 36.2 and `EffectQueue` 52.7 → 58.3 against `Map` 56.3 → 55.7 and `Scriptable`
  60 → 59.1) — each decrease a cite coincidentally inside a span. Held back and recorded with those
  numbers rather than shipped unverified: the next round decides per row.

## 2026-12-06 · r1777 — item 1.7 (`GameControl.cpp`): `Formations` leaves the host seam

Plan §4 item 1.7's first slice. The census had one unresolved row, `Formations` — and it pointed at a
real placement error rather than a missing body.

- **GC-1: the law was in `boot.js`.** Upstream reads `formatio.2da` into rows of ten `Point` offsets,
  caches the singleton and clamps the index (`GameControl.cpp:43–77`). The port did that in the
  composition root (`boot.js:3822–3841`), which breaks the rule-5/13 split: boot may hand over the
  loaded table, but a table→law reader is engine work, and in boot it was neither testable nor
  reachable from a Node harness. It now lives in `GameControl.js` as `getFormation(table, formation)`
  plus `FORMATION_SIZE`, cached **per table identity** (`WeakMap`, with a separate slot for the null
  table because a `WeakMap` cannot hold `null`). Upstream's process-global singleton is safe only
  because one process runs one game; the port's cache key makes a second table — a test's, or another
  game's — independent. `getFormationOffset`/`getFormationPoint` keep the injected service as the
  loader seam and fall back to the engine reader through `gameData`, so the law works with no boot.
- **Four pins, one regression check.** `r1777-formations-home.test.js` covers the row shape, the
  clamping, the all-zero fallback and the per-table cache; `r1597-formation-timing-tables.test.js`
  still passes untouched, which is the evidence the move did not change behaviour.
- **`DrawSelf`'s flag is a cite mis-pairing (D-4b family).** The row reads 4 JS LOC against 35 with a
  dropped `ONSCREEN_TEXT`, yet the real `drawSelf` (`:735`) implements the whole frame including that
  branch at `:762`. The census resolved the row to `mapDebugFlags`, a marked port addition whose doc
  cites `GameControl.cpp:587–590` — inside DrawSelf's span — while `drawSelf`'s own doc cites the outer
  range. Recorded with the other D-4b instances instead of loosening the rule.
- **The other eleven flags** are compact or richer JS (`OutlineDoors` 23 LOC/16 branches against
  30/9, `DrawTrackingArrows` 24/18 against 14/4, the reticle overload merged by an arity default, the
  ctor reading as the member-initializer list).

## 2026-12-06 · r1778 — item 1.8 (`Projectile.cpp`): verified clean, and D-1 fixed in the census

Plan §4 item 1.8. The read found no missing body; the work of the round is a measurement defect the
file exposed.

- **The file itself is clean.** 71 upstream functions, 0 unresolved, 64.8 % depth. The eight census
  flags read: two are documented overload merges (`SetTarget`'s point/actor pair and `LineTarget`'s
  iterator form are one JS body each, and the census says `OVERLOAD` by design), one was the
  constructor mis-pairing below, and five were **cite-off-by-N** — a doc range that started one or two
  lines above the signature (`Projectile.cpp:835` for a body at `:841`, `:1345` for `:1443` — that one
  pointed into `Update`'s call site — `:1831` for `:1832`, `:1838` for `:1840`, `:2078` for `:2079`).
  `extractCites` reads only the first number of an `A–B` range, so a start line on the blank line above
  the definition counts as outside the span. The ranges are corrected, not the rule.
- **D-1 fixed.** `scanJsFunctions` dropped any definition whose name it had already seen, and that
  skip also kept the definition out of the `all` candidate map `resolveJsName` scores — so only the
  first `constructor` in a module was ever considered, and same-named methods in sibling classes could
  never be told apart. The map now keeps every candidate and tags each with its enclosing
  **`className`**; `resolveJsName` ranks by `class match` then cites and returns the **cite-only**
  count, so the pass-2 cite search still runs for a class-matched twin that cites nothing yet — which
  is how `Projectile::Draw(const Region&)` keeps finding its renamed body `drawView`. Nine rows
  re-paired across the ledger (all constructors of multi-class modules, plus two that were
  unresolved), every changed flag cleared, six depths up and none down: `Projectile` 64.6 → 64.8,
  `Scriptable` 60 → 61.1 (its ctor had been paired with a 4-line sibling and read
  `SHALLOW,FEATURE-DROP,UNCITED`), `Spellbook` 63.1 → 63.9, `Video` 43.7 → 44.5, `SDL20Video`
  42.6 → 44.1, `Interface` 45.8 → 46.0.
- **Pins.** Two `scripts/port-depth.test.js` tests replace the old test that _expected_ the D-1
  limitation: one asserts both sibling candidates and their `className` resolution, one the
  constructor-by-class-name case. Suite count 40 → 41.

## 2026-12-06 · r1779 — item 1.9 (`Inventory.cpp`) closed, and a template expression is code (D-5)

Plan §4 item 1.9, continuing from r1769's equip/slot read. The file closes with **91 rows, 0
unresolved, 64.8 % depth** and four flags, each a recorded artifact: `Init` (the slot statics are
module constants now and the resets are chained assignments), `HasItemInSlot` (equal branch count,
the C++ just spells the last step `if / return false`), `GetWeaponSlot` (the r1769 overload pair),
`GetEquipExclusion` (now states at the body why the port has no `FreeItem`).

- **D-5: `maskSource` treated `${ … }` as literal text.** The JS masker blanked the whole template
  literal, interpolations included, so every branch, call and nested literal inside `${ … }` was
  invisible to `bodyMetrics`. That is why `Inventory::dump` read 2 JS branches against upstream's 4
  and was flagged `SHALLOW` while being faithful. The masker now blanks only the literal chunks and
  keeps the expression as code — nested templates, strings and comments inside it handled — blanking
  the `${`/`}` delimiters so the brace count stays balanced. This is a measurement change only: no
  engine code moved, and every affected file moved **up** (`Inventory` 64.5 → 64.8, `Game`
  51.9 → 52.4, `GameScript` 17.9 → 18.2, `EffectQueue` 52.7 → 52.8).
- **Twelve cite rows.** Two ranges started on the blank line above the signature
  (`Inventory.cpp:45` for `:46`, `:203` for `:206` — the same off-by-N family r1778 found in
  `Projectile.js`), and ten accessors carried no cite at all (`setInventoryType`, the three static
  slot setters, `getWeaponQuickSlot`, `getEquipped`, `getEquippedHeader`, `setEquipped`,
  `getEquipExclusion`'s stale end line). Rule 1 wants the cite at the body; they now have it.
- **The laws the plan names read clean:** `WhyCantEquip` is line-for-line (IWD2's
  `LAST_MELEE + 1` shield adjacency and its parity-bit `NotInOffhand`, non-IWD2 `SLOT_LEFT`, the
  magic-weapon priority before the shield loop, `CanUseShieldSlot` → `IsSlotBlocked` →
  `OffhandUsed`), and the cursed-item guards exist at all three upstream sites (`:1081` unequip
  gate, `:1767` weapon switch, `:1807` drop) with the same `removecurse` / `QuerySlotEffects`
  conditions.
- **Pin.** `port-depth.test.js` "a template expression is code, not literal text (D-5)" — the
  interpolation's `&&`/`?:` survive, and a literal `}`, a string `"}"`, a comment and a nested
  template inside it do not end the literal early. Suite 41 → 42.

## 2026-12-06 · r1780 — item 1.10 (`GameData.cpp`) closed

Plan §4 item 1.10. 51 rows, 0 unresolved, **61.3 %** — four flags, two of them cite hygiene and
two documented folds.

- **Cite-off-by-N twice more** (`SaveAllStores` cited the `EraseStore` tail `:402–407` for a body at
  `:405–410`; `AddLOS` cited the blank line `:1099` for `:1100`). This is now the third file in a row
  where the flag was the doc range, not the body — the family is recorded in r1778/r1779 and the
  census's `UNCITED` should be read as "check the range" before "check the body".
- **Two seam folds, now stated at the body:** `GetEffect` (the stream + `EffectMgr` holder branches
  belong to the `loadEffect` service; the cache stores the original and every caller gets a clone,
  `:232–234`) and `GetSpecialSpell` (the `splspec` load — row name, three signed columns, the
  missing-table `ignore` latch — is `getSpecialSpells()`, and the branch count is unchanged at 4/4).
- **The plan's named items all exist and read clean:** `LoadCreature` is a composition at
  `GameData.js:1697` (39 LOC against 37 — `.chr` vs `GetCreature`, `creVersion` override, `AreaName`,
  dead→`TWITCH`/else→`AWAKE`, `SetOrientation(S)`, `AddNPC` vs `JoinParty(JP_JOIN | JP_INITPOS)`),
  `GetMonkBonus` 25→28, `ReadSpellProtTable`/`GetSpellProt` (the `IWDIDSEntry` table) and `GetItemUse`
  (the `ItemUseType` vector) present with their structures.

## 2026-12-06 · r1781 — item 1.11 (`Spellbook.cpp`): `RemoveSpell` sweeps by resref and clears the cache

Plan §4 item 1.11. 59 rows, 0 unresolved, 63.9 → **64.8 %**. Fourteen flags; the only real one was
behavioral.

- **S-1.** `RemoveSpell(int spellid, int type)` (`Spellbook.cpp:413–426`) does three things per hit:
  erase the known spell, `RemoveMemorization(spellMemo, resRef)` — keyed by the **matched resref**
  (`:420`) — and `ClearSpellInfo()` (`:421`). The port filtered `knownSpells` _and_
  `memorizedSpells` by `atoi(resref + 4)` and never cleared the cache. Two consequences: a
  memorized `SPPR304` on the same page died with `SPWI304` (both parse to 304), and
  `GetSpellInfoSize`/`FindSpellInfo` kept answering from a stale `spellinfo` vector (they only
  regenerate when it is empty, `:1006`, `:848`). The body now mirrors upstream, and the id parse
  follows C `atoi` (`parseInt(...) || 0`, so a resref shorter than five characters reads as 0).
  Pins: `r1781-spellbook-remove-by-id.test.js` (3 — resref-keyed sweep, cache invalidation, short
  resref), all three failing against the old body.
- **The rest is cite hygiene.** `GetTypes`/`IsIWDSpellBook` had no doc at all; the three
  `GetMemorizedSpellsCount` and the two `ChargeSpell`/`DepleteSpell` pairs are merged overloads whose
  spans were written as bare `:NNN` continuations the census cannot see (the D-4b family) — the
  spans are now spelled out (`Spellbook.cpp:931–936, Spellbook.cpp:938–948`, …), which is the
  convention later rounds should follow; `GetSpellInfo`/`GetSpellInfoSize` cited the comment line
  above the definition (the r1778/r1779/r1780 off-by-N family).

## 2026-12-06 · r1782 — item 1.12 (`PathFinder.cpp`) closed: folds instead of gaps, one mirrored branch

Plan §4 item 1.12. The census's three "unresolved" rows were **folds**, not gaps: the circle-offset
table is `TileProps.circleSpans` over a module-level `circles` array (`MakeCircleOffsetTable`), the
step cost is `PathFinder.fixedDistance` under a name its second caller earned (`StepCost`), and the
opaque-blocker walk is the loop inside `isVisibleLOS` (`IsNoOpaqueBlockerOnTheLine`). All three are
now `FOLDED` entries with their homes named, so the file reads **0 unresolved**.

- **PF-1: the radius-0 branch.** `GetBlockedInRadiusTile` has a dedicated `r == 0` path ("a
  radius-0 circle is the tile itself", `PathFinder.cpp:721–728`). The port leaned on the generic
  span scan, and `PlotCircle(…, 0)` emits the origin in all eight octants, so `circleSpans` produced
  four identical one-tile spans — four reads of the same tile on the hottest pathfinder query, one
  branch short of upstream. The branch is mirrored and the shared PASSABLE/`SIDEWALL` tail is
  `postProcessRadiusFlags` (`:753–759`). Behavior is unchanged by construction, and the oldest pins
  (`search-map-runtime.test.js:186–188`) pass without edits — the right evidence for a refactor of
  this kind.
- **Cite hygiene, five merged-overload families.** `GetBlockedInLine`, `GetBlockedInLineTile`,
  `IsVisibleLOS` and `IsWalkableTo` each cover two or three upstream overloads in one JS body, and
  the doc named only the first span; the census reads a range's **first** number, so every later
  overload row stayed `UNCITED`. Every span is now spelled out with its file name (the r1781
  convention), plus `CalculateLineEnd`'s off-by-one start and a missing `blocks` cite.

## 2026-12-06 · r1783 — item 1.13 (the small Scriptable family) closed: two debug gaps

Plan §4 item 1.13, six files (Container, Door, Highlightable, InfoPoint, Movable, Scriptable):
159 rows, **0 unresolved**, 35 flags → 5 (four merged-overload `OVERLOAD`s and two faithful
compactions with equal branch counts), and 45 doc lines/cites corrected. Most of the family's flags
were one class of debt: a doc that names `File.cpp` without a line, which the census cannot read.

Two findings were real, both on the DEBUG channel:

- **MV-1, `MoveTag` and its traces.** `Movable.cpp:21–24` defines the `[t=<ticks>] <script name>`
  prefix that all 19 of the file's `LogDebugPathfinder` lines carry. The port had neither the
  helper nor the lines. `moveTag(who)`, the "request ID completed" trace (`:342–344`) and the
  "vanished from the scheduler without a result" trace (`:348–350`) now exist — the second matters
  because that branch is where the port resolves a stranded `FindPathScheduled` state. The other
  **17 sites are recorded open** with their line numbers, to port in one pass.
- **S-2, `SetLastTrigger`.** Upstream resolves the target scriptable's name and emits a
  `ScriptDebugLog(DebugMode::TRIGGERS, …)` line before storing the id (`:649–655`), and asserts the
  id is below `MAX_TRIGGERS` (`:644`). The port stored the id and stopped. The trace is now emitted
  with upstream's text and the guard logs an ERROR instead of asserting — a caller bug must not
  crash a running game (rule 12). Porting it forced `ScriptDebugLog` out of `GameScript.js`:
  `Scriptable` importing that module closes a cycle (`GameScript.js:26` reaches `Scriptable` for
  `IF`) that left `Selectable` uninitialized at eval time. The helper is a leaf module
  (`core/GameScript/ScriptDebugLog.js`) that `GameScript.js` re-exports, so no caller changed.
- **Pins.** `r1783-movable-movetag-lasttrigger.test.js` (4): the tag format and the null-game zero,
  the saved-trigger store with its exact TRIGGERS text, the bit gate, and the out-of-range refusal.
  A test that started failing mid-round was the cycle; the leaf-module move is what fixed it.

## 2026-12-06 · r1784 — item 1.14 (`TileMap.cpp`, `Video.cpp`): both flipped to `ported`

Plan §4 item 1.14 wrote its own expected outcome down — "census will probably report complete
engine-side; remaining = host video seam. If so, flip the files to `ported` with a recorded reason"
— and that is what the numbers showed. Every row in both files scores **full branch credit**
(`TileMap.cpp` 26/26, `Video.cpp` 27/27), so `depthPercent`'s residual 53.7 % / 44.5 % is the files'
own comments, includes, declarations and the pure-virtual forwarding the SDL drivers own. Nothing
attributable is missing a body. The ledger records now carry that reason and read `ported`; the
depth-census set falls from 28 partial `.cpp` files to 26.

- **Fourteen flags, all artifacts.** `TileMap.cpp`: the three overload families (`GetDoor`,
  `GetContainer`, `GetInfoPoint`) were cited as one range each (`:67–104`, `:154–197`, `:270–323`),
  which the census reads only at its first number — every span is now spelled out, and the four
  remaining rows are the documented merged pairs. `Video.cpp`: `BlitSprite`'s one-branch gap is
  upstream's `assert(src.w == fClip.w && src.h == fClip.h)` (`:195`), compiled out of a release
  build; `ApplyFlagsForColor`'s two-branch gap is GREY and SEPIA branches whose bodies are **empty**
  (their pipelines are commented out, `:284–287`); `SetEventMgr` cited one line too early. The first
  two causes are now stated at the body, so no later round re-digs them.
- **A useful calibration for the plan.** This is the first item where the honest verdict was "the
  census ratio is not completeness". `depthPercent` weights _upstream_ LOC by _branch_ parity, so a
  file whose comments and declarations dominate caps well below 100 even at full parity — the
  verdict has to come from reading the rows' ratios, not from the percentage. Later flips should
  quote the ratio count (n/n at full credit), as this round does.

## 2026-12-06 · r1785 — Phase 2 opens with the FX opcode matrix (plan §5.1 step 1)

Phase 1 (§4 items 1.1–1.14) is closed, so Phase 2 starts where its plan says: build the opcode
matrix **before** fixing anything (rule 20). Two measurement facts came out of it and went into the
plan's snapshot:

- the file is **334 `EffectDesc` rows with 333 bound** (not "375 names"), at **48.3 %** depth — the
  old 56 % and 375 were stale;
- the work list is **81 flagged rows**: 76 `UNCITED`, 6 `SHALLOW`, 4 `FEATURE-DROP` (a row can
  carry two). Those four feature-drop rows are the behavioural ones and go first.

The matrix is `docs/engine/audit-fxopcodes-depth-2026-12-06.md`, generated by the census so it can
be regenerated instead of hand-edited, with the flagged rows sorted by severity and the full
334-row index after them.

Two of the plan's columns are deliberately not in it yet: the **opcode number** each name resolves
to in BG2:EE's `effects.ids`, and whether BG2:EE data uses it. BG2:EE ships its `.ids` tables
inside `chitin.key` (the app bundle has no loose ones), so both need a booted-VFS probe — the port's
`OpcodeRegistry.init(effectsIds)` already binds the numbers at boot (`boot.js:4572–4578`), which is
the seam the probe will use. Recorded in the matrix's §4, not silently skipped.

## 2026-12-06 · r1786 — Phase 2, first read: the ten behavioural FX flags are artifacts

Before touching the 76 `UNCITED` rows, the ten flags that could have been behaviour were read:
four `FEATURE-DROP` and six `SHALLOW`. **All ten are indirection artifacts**, and each verdict now
names the construct the census cannot follow:

- **factory + `pre` hook** — `CharismaModifier` / `StrengthModifier` are measured against
  `makeMainStatModifier`, while their PST non-stacking, diced-Friends and STR spellpower-die
  branches live in `chrPre`/`strPre`;
- **ctx seam** — `State:Panic`'s flight (including the `IWD_MAP_DIMENSIONS` action choice) is
  `boot.js`'s `panicFlee`;
- **helper fold** — `State:Diseased`'s `RULES_3ED` slow branch is `diseaseSlowArm`, shared by two
  `RPD_` arms;
- **table fold** — `DetectAlignment`'s six-case switch plus six black-colour arms is the
  `DETECT_GE`/`glow` table;
- **LOC-only `SHALLOW`** — `State:Silenced`, `State:Stun`, `RemoveCreature` have equal or greater
  branch counts.

So a `FEATURE-DROP` means "the measured body does not name the feature", not "the feature is
missing": follow the factory hook, the ctx seam and the helper first. That rule is in the matrix
(§2.1) and in `found-issues.md` (FX-1…FX-5) so no later round re-digs them.

## 2026-12-06 · r1787 — Phase 2: the 76 `UNCITED` FX rows closed (cite hygiene, not behaviour)

The FX matrix's only remaining work list was 76 rows the census could not tie to an upstream span.
Read row by row, all 76 were **cite defects in `handlers.js`**, never missing behaviour, and the
file now reports **no `UNCITED` and no `STUB`** (`8 flagged rows / 10 flag instances`, all the
artifacts r1786 explained). Three shapes, three fixes:

- **47 one-to-one handlers** — a stale range was replaced with the upstream body's own span, a bare
  `FXOpcodes.cpp` mention (no line number, so unreadable) was completed, or a missing doc block was
  written. The doc block is the only place the census looks, so the cite must sit there.
- **Six inline closures** — `makeEffectDesc(…, wrap((…) => …), …)` rows. `docBlockStart` walks back
  over comments only, and the `makeEffectDesc(`/name lines sit between the doc block and the body,
  so the block cannot reach them. Their cite lives **inside** the closure
  (`// FXOpcodes.cpp:3317–3322`). Upstream's own one-line bodies keep the same treatment.
- **Four shared factories (29 rows)** — `makeBaseOrStatModifier` (16), `makeMainStatModifier` (6),
  `makeSaveModifier` (5), `makeStatModApplied` (2) now list every upstream function they serve,
  with **one `FXOpcodes.cpp:` prefix per span**. A bare `A–B, C–D` continuation is invisible: the
  census reads only the number that follows the file name. This is the general rule for any
  factory that serves several `EffectDesc` rows — spell each span out with its own filename.

Trap for later rounds: a closure comment phrased "not implemented upstream" trips the census's
`STUB_WORDS` and turns a share row into a `STUB` flag. Phrase the same fact as "upstream's body is
this one line". Both lessons are in `found-issues-archive.md` (FX-6…FX-8); the matrix gained §2.2.
Depth is unchanged (48.3 %): cites are not branches, and the census's `--check` still reports 0
drifted rows — a cite pass never moves the percentage, only the work list.

## 2026-12-06 · r1788 — Phase 2 matrix complete: ids numbers, data usage and pins measured

Plan §5.1 step 1 is done. Two things assumed a booted-VFS probe; neither needed one:

- **Opcode numbers** come from GemRB's own vendored `unhardcoded/bg2ee/effects.ids` — the same
  table family we already ship under `packages/engine/src/data/unhardcoded/` — not from the disc's
  copy inside `chitin.key`. `320/334` rows resolve; the other 14 are other games' names and shared
  helpers, which §5.1 puts after §10/§11.
- **Data usage** came from a throwaway guarded probe that walks `chitin.key` exactly like
  `scripts/ee-census.mjs`, parses every ITM/SPL/EFF with the engine's own parsers and counts each
  record's raw `opcode`. 2,867 ITM + 1,648 SPL + 559 EFF, **0 parse failures, 0.2 s**. 299 distinct
  opcodes are used; `274/334` rows are reached by shipped data.

The port trap that cost a cycle: parsed SPL/ITM carry **both** the raw `effects` records
(lowercase `opcode`) and the imported `features` copies (`Opcode`, legacy-remapped) — counting both
doubles every feature block, and counting only `Opcode` counts the remap rather than the data. Count
the raw field once.

**Pins** are measured, not assumed: a row is pinned when some test applies its opcode
(`Opcode: N`) or looks its descriptor up by name (`d.name === "…"`). `157/320` qualify, so `139`
used rows have no direct pin — recorded as found-issues FX-9 and ordered most-used-first in matrix
§4 (`PlaySound` 3365, `Color:SetPalette` 2549, `Protection:String` 2334, `RemoveEffectsByResource`
2020, `State:Set` 1204). Pinning is by family batch: the text search is evidence of a direct pin,
never of full coverage, because a test can also reach a handler through an authored spell or item.

## 2026-12-06 · r1789 — Phase 2 pin batch 1: the protection family's top rows

The matrix's §4 work list starts at `Protection:String` (2,334 uses) and `RemoveEffectsByResource`
(2,020). Both bodies are faithful — the first is upstream's three lines, the second delegates to
`EffectQueue::RemoveAllEffects(ResRef, ieByte)` which the port already mirrors (sane timing
`< MAX_TIMING_MODE`, modes 1/2 from `Parameter2`) — so the round's main product is the pin, plus one
fidelity fix the pin exposed:

- `fxRemoveEffects` passed `MAX_TIMING_MODE + fx.Parameter2` unmasked. Upstream's parameter is
  `ieByte` = `unsigned char` (`includes/ie_types.h:26`), so the sum truncates to 8 bits before
  `EffectQueue.cpp:1477`'s sane-timing test: `Parameter2 = 245` means **timing 1**, not mode 245.
  Masked with `& 0xff`; `r1789-fx-pins-protections.test.js` pins the wrap and fails without it
  (verified by reverting the mask for one run). Shipped data only uses 0/2, so no retail change.
- `Protection:String` pins upstream's `Parameter2 = 0` marker plus `FX_APPLIED`, and the queue
  modes 0/1/2 are each pinned against `EffectQueue.cpp:1478–1490` so a later queue refactor cannot
  silently turn "equipping only" into "everything".

Matrix after the batch: **159/320 pinned, 137 used rows left**. Pinning proceeds family by family,
highest-use first (§4) — `Color:SetPalette` (2,549) and `State:Set` (1,204) are the next two.

## 2026-12-06 · r1790 — Phase 2 pin batch 2: the colour opcodes and State:Set

The next four rows of matrix §4 by BG2:EE usage: `Color:SetPalette` (2,549), `State:Set` (1,204),
`Color:PulseRGB` (506), `Color:SetRGB` (305). Bodies again faithful (`fxSetColorGradient` →
`Actor::SetColor`, `fx_set_state` → `SetSpellState`/`EXTSTATE_SET`); the batch is pins, one law per
guard:

- `Actor::SetColor`'s two silent guards (`index > 6` "would crash original IE", `shift > 3`) and its
  `shift == 15` "write all seven colours" branch are each pinned, so a future "cleanup" of that
  fiddly bit math fails loudly.
- `Color:SetRGB` / `Color:PulseRGB` pin the `Parameter2` packing (`& 0xff` location, `>> 16 & 0xff`
  speed) through a `setColorMod` spy — the presentation itself stays a seam.
- `State:Set` pins all three branches (`RULES_3ED`/`IsVariable` → `SetSpellState`, `< 11` → HoW
  extstate bit `0x40000 << n`, `>= 11` → no state) plus the `SS_KAI` damage-luck side effect that
  runs on both.

Matrix: **163/320 pinned**, 133 used rows left. Two expectation traps worth remembering: the
`value |= value << 16` chain yields `0x5A5A5A5A` (four bytes, not three), and `Color` instances do
not `deepEqual` a plain object literal under `assert/strict`.

## 2026-12-06 · r1791 — Phase 2 pin batch 3, and the immunity clamp is real

`Icon:Remove` (563), `Protection:SpellLevelDec` (413), `ScriptingState` (395) and
`Protection:SpellLevel` (303) are pinned. Two results worth keeping:

- **The `IE_IMMUNITY` 255 cap is upstream's own.** `Actor::maximum_values[IE_IMMUNITY]` is 255
  (`Actor.cpp:1504–1524`), so `STAT_BIT_OR(IE_IMMUNITY, IMM_LEVEL_DEC)` — 0x400 — is clamped by
  `SetStat` (`Actor.cpp:2516–2518`) in GemRB exactly as in the port. `Protection:SpellLevelDec`
  therefore protects nothing through that bit in either engine; the pin asserts the 255 result so a
  future "obvious fix" would fail instead of silently diverging. Both `maximum_values` tables were
  compared entry by entry (256/256 equal).
- **`fx_scripting_state` had a silent drop.** `Parameter2 = 100` is inside upstream's `> 100` guard
  but addresses index 256, one past `MAX_STATS`; upstream writes out of bounds, the port's `SetStat`
  guard refused — silently, which rule 12 forbids. Now logged as a marked port addition and still
  returning `FX_APPLIED`, because upstream's return value never depended on the write.

Matrix: **170/320 pinned**, 126 used rows left. Also fixed this round: the pin scanner now reads hex
`Opcode: 0xac` literals and `findEffect("Name")` lookups, so two long-standing pins
(`Spell:Remove`, r1688's W10 rows) finally count.

## 2026-12-06 · r1792 — Phase 2 pin batch 4: PlaySound, Stat:SetStat, the two Disable opcodes

`PlaySound` is the matrix's most-used row (3,365 records) and turned out to be a pure seam call:
`Spatial` + `Hits` at the target's own `Pos` when there is a target, `ScreenAction` when there is
none, and a silent return for `STATE_DEAD` (`FXOpcodes.cpp:5299–5316`). The pin asserts the
argument order the port's `playSound` seam actually uses (`resref, pos, preset, channel`) rather than
the order the C++ call happens to spell, and that the effect returns `FX_NOT_APPLIED` so a sound never
lingers in the queue.

`Stat:SetStat` pins the `ieWord` split (`type << 16 | stat`), the `256–386` rejection window, the
`400 → IE_ENCUMBRANCE` alias and the `387+ → DamageBonusModifier2` rewrite with
`damage_mod_map = {4,2,9,3,1,8,6,5,10,7,11,12,13}` (`FXOpcodes.cpp:8128–8155`). `DisableButton` and
`DisableCasting` pin both spellbook flavours — the BG2 six-entry `dsc_bits` table and the IWD2 one,
the IWD2 `< 6` button limit, `tmp >= 7` writing nothing, and the `FirstApply && EA < EA_CONTROLLABLE`
event-flag/warning branch.

Trap recorded: **EA is not ordered by friendliness for that test.** `EA_ENEMY` is 255 and
`EA_CONTROLLABLE` is 15, so the C++ `GetStat(IE_EA) < EA_CONTROLLABLE` is a numeric comparison that
a party member (EA 2) satisfies and an enemy does not. A pin written with `EA_ENEMY` "to be
uncontrollable" silently exercises nothing — that cost one cycle here and now has a comment.

Matrix: **174/320 pinned**, 122 used rows left.

## 2026-12-06 · r1793 — Phase 2 pin batch 5: item/spell creation and the first resistance row

`Item:CreateMagic` (242), `Spell:Add` (184), `Item:CreateInventory` (183) and
`ColdResistanceModifier` (160) are pinned. The item handlers touch `Inventory`, so the pins use a
recording stand-in and assert the **call sequence and arguments** upstream passes rather than
re-testing the inventory: `SetSlotItemRes` into `Inventory::GetMagicSlot` with Parameter3/4 defaulted
to the charge count, the two-handed veto when the shield slot is filled (`Parameter2` forces past it),
the `SetEquippedSlot(slot - weaponSlot, 0, EquippingFeatureCount == 0)` third flag, and
`addSlotItemRes` into `SLOT_ONLYINVENTORY` for the 1-of-3 dice pick with the familiar handing its item
to `FindPC(1)`.

`Spell:Add` pins the `Parameter2 | LS_MEMO` intake and the two book masks (BG2
`1 << IE_SPELL_TYPE_INNATE`, IWD2 `innate | shape`); `ColdResistanceModifier` pins that the return is
`FX_PERMANENT` — not `FX_APPLIED` — and that `TimingMode == INSTANT_PERMANENT` picks `BASE_MOD` over
`STAT_MOD`, which decides whether the bonus survives a script refresh.

Matrix: **178/320 pinned**, 118 used rows left.

## 2026-12-06 · r1794 — Phase 2 pin batch 6: the 16-row base-or-stat family, and a marker convention

The resistance family is one factory (`makeBaseOrStatModifier`) serving sixteen `EffectDesc` rows,
so it is pinned as a table: opcode → `EffectDesc` name → IE stat, then the shared law
(`INSTANT_PERMANENT` → `BASE_MOD`, else `STAT_MOD`, always `FX_PERMANENT`) exercised for every row.
Thirteen rows came off the work list in one test file.

**New convention — the `// fx-pin:` marker.** The matrix's pin column is text evidence, and a
table-driven pin has no per-row `Opcode: N` literal for the scanner to read (the numbers live in a
map). Such a file now declares its coverage next to the table it drives:

```js
// fx-pin: AcidResistanceModifier ColdResistanceModifier … TrackingModifier
```

The scanner attributes every declared name to that line, the matrix marks it `(fx-pin marker)`, and
the declaration sits in the same file as the proof — so a row cannot be claimed without a test that
names it. Deliberately narrower than "any quoted string": the loose match used before counted the
`BG2_EFFECTS_IDS` table in `fxopcodes.test.js` as 277 pins.

Pinned while writing it: `IE_INTOXICATION` carries a PCF, so the timed `IntoxicationModifier` path
also refreshes `BaseStats` (Actor.cpp:1525–1556) — upstream's own recompute, not a lost write, and
now commented in the test so a later round does not "fix" it.

## 2026-12-06 · r1795 — Phase 2 pin batch 7: Protection:Spell3 and the morale pair

`Protection:Spell3` (532 uses — the largest row left) is the most layered handler in the family, so
its four exits are pinned one by one: a failed `CheckIWDTargeting` returns `FX_NOT_APPLIED` without
touching the effect; a passing one rewrites `fx->Opcode` to `Protection:Spell2` so a lingering copy
protects silently, and stops there when `Resource != SourceRef`; an equal-Resource copy resolves the
source to an **item**, then a **spell**, then the EEs' **one-char-shorter resref** (the sunfire-child
case), sets the `RESOURCE` token and shows `ResResisted`; and the return is always `FX_ABORT` at the
end, message or not (`FXOpcodes.cpp:8216–8260`).

`Bounce:Projectile` pins that the bit goes in through `STAT_BIT_OR_PCF` (the PCF really runs, which is
what makes a bounce re-evaluate), and the morale pair pins `MoraleBreakModifier` as another
base-or-stat row (`FX_PERMANENT`, "permanent morale break doesn't stick") plus `MoraleModifier`'s two
vetoes — berserk first, then `FIXED_MORALE_OPCODE`'s `BASE_SET(IE_MORALE, 10)` — and that
`ShouldModifyMorale` is consulted even when it then refuses the write.

Matrix: **195/320 pinned**, 102 used rows left.

## 2026-12-06 · r1796 — Phase 2 pin batch 8: save throws, SaveBonus, the STAT_MOD pair

The save-throw family (`ops 33–37`, one `makeSaveModifier` body) was already touched by
`fxopcodes.test.js`, but only shallowly; this round pins the law it actually follows — `HandleBonus`
(`FXOpcodes.cpp:876–890`), which is _not_ a plain STAT_MOD: under `REVERSE_TOHIT` (BG2's
`gemrb.ini:146`) a positive, beneficial Parameter1 **subtracts** from the descending save, and
`INSTANT_PERMANENT` writes the base while every other timing writes the live stat. The return is
`FX_PERMANENT`.

`SaveBonus` (325) is pinned as the odd one out on purpose: upstream calls five plain `STAT_MOD`s with
**no** `HandleBonus`, so a positive Parameter1 _adds_ even under `REVERSE_TOHIT`, and the return is
`FX_APPLIED` rather than `FX_PERMANENT`. That asymmetry looks like a bug and is not ours to fix; the
pin fails if someone "harmonises" it. `HideInShadows`/`DetectIllusions` (275/276) complete the
`makeStatModApplied` body: plain STAT_MOD, `FX_APPLIED`, no saved-base variant.

Matrix: **196/320 pinned**, 101 used rows left.

## 2026-12-06 · r1797 — Phase 2 pin batch 9: a dead queue overload, and the GUI channel

Pinning `State:Blur` (86 uses) paid for the round. Its PST non-stacking branch calls
`RemoveAllEffects(ResRef)` upstream (`FXOpcodes.cpp:2818–2822`), which is the **source** overload —
`EffectQueue::RemoveAllEffects(const ResRef&)`, the one that also walks the spell's SPECIAL_UNDO
features. The port passed the ResRef to `removeAllEffects()`, which is the _opcode_ overload: it
resolved the resref as an effect name, got `-1` and returned. So the PST de-dup silently did nothing,
both here and at the identical site in `chrPre` (`State:Blur`'s twin for `CharismaModifier`,
`FXOpcodes.cpp:1272–1276`). Both now call `removeAllEffectsBySource`, and both are pinned with the
observable law (the previous copy goes `JUST_EXPIRED`, the blanked `SourceRef` is restored). Recorded
as found-issues FX-13.

The lesson generalises: the queue has **one removal per upstream overload**
(`removeAllEffects(opcode)`, `removeAllEffectsBySource(resref)`, `removeAllEffectsByResource(resref,
timing)`, `removeAllEffectsWithParam`, `removeAllEffectsWithProjectile`,
`removeAllEffectsWithResource`). A call site whose argument is a string must use a `…BySource`/`…Resource`
name; `removeAllEffects("SPWI216")` cannot work by construction.

Also fixed in passing: `Item:Remove` fed the seam `(sound, target)` and dropped the channel. Upstream's
three arms are `PlayDefaultSound(DS_ITEM_GONE, GUI)` and two `Play(…, ScreenAction, GUI)` calls, so the
call now passes `("gui")` and `ScreenAction` where upstream does — pinned by argument, including the
empty-`Resource2` case that stays silent.

Matrix: **199/320 pinned**, 98 used rows left.

## 2026-12-06 · r1798 — Phase 2 pin batch 10: the cure family (ten rows, one shape)

The `Cure:*` rows are the most mechanical group left — clear the base-state bit, expire the effect
that carries the state, drop its portrait icon, return `FX_NOT_APPLIED` because a cure is an instant
— so they are pinned as a table: opcode → cure name → state bit → effects expired → icons dropped,
each row going through a queue pre-loaded with exactly the effects it should remove. Two rows carry
a quirk the table records rather than smooths over:

- **`Cure:Disease` does not clear `STATE_DISEASED`.** That bit is `STATE_DEACTIVATED` upstream
  (`FXOpcodes.cpp:3261–3263` says so in as many words) and the handler clears `STATE_FEEBLE`
  instead, duplicating `Cure:Feeblemind`. Pinned with both bits set, so a "fix" that clears the
  named state fails.
- **`Cure:Deafness` has no base state to clear** — deafness lives in a spell state, so the row only
  expires the effect (`:3299–3303`). The table carries `null` for its state on purpose.

Trap recorded while writing it, worth remembering for every future opcode table: **fabricated
opcode numbers do not work in a test harness.** The registry validates against its own table and
logs `Invalid effect opcode '2429'`, returning `-2` — which quietly collapses several distinct
"effects" onto one sentinel, so the removals all miss. The cure table uses the real BG2:EE numbers
(`State:Berserk` 3, `State:Poisoned` 25, `State:Stun` 45, `State:Blind` 74, `State:Confused` 128,
`Icon:Display` 142, …) and passes.

Matrix: **204/320 pinned**, 94 used rows left.

## 2026-12-06 · r1799 — Phase 2 pin batch 11: the remaining plain stat rows

`StrengthBonusModifier` (70), `MiscastMagicModifier` (68), `DamageBonusModifier` (57),
`MinimumHPModifier` (34) and the three main-stat rows the earlier batch did not reach
(`DexterityModifier` 66, `ConstitutionModifier` 44, `IntelligenceModifier` 35) are pinned together,
because they share one law with one or two branches each:

- `StrengthBonusModifier` is the base-or-stat shape on `IE_STREXTRA` but returns **`FX_APPLIED`**,
  unlike the resistance rows' `FX_PERMANENT` (`FXOpcodes.cpp:3467–3475`) — the pin states both facts
  so a later "consistency" pass cannot quietly change the queue lifetime.
- `DamageBonusModifier` writes `IE_DAMAGEBONUS` on BG2 and **forwards to op 74** on IWD2
  (`:3012–3014`); "the basestat is not saved, so no FX_PERMANENT" is upstream's own comment.
- `MiscastMagicModifier` is a nine-arm switch: three `(3,4,5)` set dead-magic _and_ add, three
  `(0,1,2)` only add, three `(6,7,8)` SET the failure and leave dead-magic alone, everything else
  returns `FX_NOT_APPLIED` (`:2410–2455`). All nine are pinned in one table.
- `DexterityModifier`'s `Parameter2 == 3` quirk (roll the spell-ability die, reset Parameter2 to 0)
  is pinned separately, because it changes the effect's own fields before the modifier applies.

Matrix: **211/320 pinned**, 87 used rows left.

## 2026-12-06 · r1800 — Phase 2 pin batch 12: the dispel cluster + mirror image

The dispel family is one law with five entry points, so it is pinned together:

- `DispelEffects` (58) is **two mechanisms in one opcode** (`FXOpcodes.cpp:2645–2680`). The
  magic-weapon half is gated on `Parameter2 > 2` — the low word must therefore be read with the
  upper word as `(mode << 16) | low`, and any fixture written as a bare 0/1/2 never reaches the item
  branch at all. Upper word 0/`default` removes the weapon unless `IE_INV_ITEM.NO_DISPEL`, 1 never
  removes, and 2 rolls `rollDispelChance(fx.CasterLevel, max(1, getAnyActiveCasterLevel))` — the
  `max(1, …)` is only a floor for the _missing_ level, a real level is passed through unclamped.
  The low word then runs unconditionally: 0 → `removeLevelEffects(0xffffffff, RL.DISPELLABLE, 0)`,
  1 → `dispelEffects(fx, fx.CasterLevel)`, 2 → `dispelEffects(fx, fx.Parameter1)`.
- The four school/sectype rows (220, 221, 229, 230) are thin delegations whose whole content is the
  flag word: `RL.MATCHSCHOOL` 2, `RL.MATCHSECTYPE` 4, `| RL.REMOVEFIRST` 8 for the `One` variants
  (`:6306`, `:6312`, `:6424`, `:6432`, `EffectQueue.h:45–48`). All five return `FX_NOT_APPLIED`.

`MirrorImage` (119) and its modifier (159) are pinned as the pair they are:

- 119 computes `Parameter2 ? 1 : min(8, level/3 + 2)` from the **target's** wizard level with
  `getAnyActiveCasterLevel` as the zero fallback, and the count lands in `Parameter1`. If a live
  `MirrorImageModifier` already exists the incoming effect is only a raise: `Parameter1` is bumped
  when larger, `TimingMode` is promoted to `INSTANT_PERMANENT`, and it returns `NOT_APPLIED`
  (`:3896–3904`). Otherwise the handler rewrites its **own** `Opcode` to `MirrorImageModifier` and
  applies it itself — the rewritten effect is what the queue stores, so a pin must assert on the
  passed-in effect and on the stat, not on a queue insert.
- 159 is dead- and zero-vetoed, sets `STATE_PST_MIRROR` under `PST_STATE_FLAGS` (53, `globals.js`) or
  `STATE_MIRROR` elsewhere, `SS_REFLECTION` (63) when `Parameter2` else `SS_MIRRORIMAGE` (66), and
  `STAT_SET(IE_MIRRORIMAGES)` (254) (`:5079–5095`).

Matrix: **217/320 pinned**, 82 used rows left. Test harness note for later batches: `EffectQueue.createEffect`
only builds the effect (`EffectQueue.cpp:356–363`), it does not enqueue it — a stub row must be pushed.

## 2026-12-06 · r1801 — Phase 2 pin batch 13: the state/overlay rows

Nine rows that each write one state bit, one spell state or one stat, pinned with their vetoes:
`State:Blur` (65), `State:Confused` (128), `Overlay:Entangle` (154), `Overlay:MinorGlobe` (155),
`Overlay:ShieldGlobe` (156), `Overlay:Grease` (158), `FreeAction` (163), `DisableOverlay` (291),
`Protection:Backstab` (292).

Two behaviours the pins had to express exactly, because a naive fixture reads them as bugs:

- **`SetStat` clamps to `maximum_values[stat]` before writing** (`Actor.cpp:2524–2543`). `IE_ENTANGLE`
  (62), `IE_DISABLEOVERLAY` (174) and `IE_DISABLEBACKSTAB` (175) all carry a maximum of **1**, so
  `Overlay:Entangle` with `Parameter2 = 3` and `Protection:Backstab`/`DisableOverlay` with
  `Parameter2 = 2`/`3` land 1. The pins assert the table maximum first, then the clamped value, so
  the clamp is recorded as the law rather than as an unexplained 1.
- **`STAT_BIT_OR_PCF` is `NewStat(…, MOD_TYPE_BITOR)`, and BITOR or-ises against the _base_ stat,
  not the current modified value** (`Actor.cpp:3418–3450`). `Overlay:MinorGlobe` therefore has to be
  pinned on an actor whose _base_ `IE_MINORGLOBE` already carries the resisted-level bits (bits 2+):
  base `0b1100` → `0b1101`, which is exactly the split the comment at `FXOpcodes.cpp:5027` describes.
  Setting the modified stat instead would have hidden the base/modified split.

`FreeAction` (163) is `RemoveAllEffects(fx_movement_modifier_ref)` with the ref's own name
`MovementRateModifier2` = 0xb0 (`FXOpcodes.cpp:819`), and `RemoveAllEffects` **expires** rows
(`TimingMode = JUST_EXPIRED`) rather than splicing them out — the pin asserts the expired timing and
that an unrelated opcode row is untouched, which is what a later "why is this still in the array"
question needs.

Also pinned: the three-game flagging in `Protection:Backstab` (`IE_DISABLEBACKSTAB` + `EXTSTATE_NO_BACKSTAB`

- `SS_NOBACKSTAB`, `FXOpcodes.cpp:7720–7731`), the PST non-cumulative blur branch removing by **source**
  and only for `SourceType == 2` (`:2814–2822`), and the `ENHANCED_EFFECTS` portrait icons
  (`PI.BLUR` 109, `PI.CONFUSED` 3).

Matrix: **226/320 pinned**, 73 used rows left.

## 2026-12-06 · r1802 — Phase 2 pin batch 14: the variable rows and four small seams

Six rows: `ModifyGlobalVariable` (265), `ModifyLocalVariable` (309), `WisdomModifier` (49),
`AttackSpeedModifier` (190), `ForceVisible` (136), `ScreenShake` (269).

Pinning `ScreenShake` found a real defect, **FX-14** (`found-issues.md`): upstream builds a
`Point` — `int x, y` (`Region.h:28–60`) — from `ieDword` effect fields, so `Parameter1 = 0xffffffff`
reaches the timer as −1; the port handed over 4294967295. Mode 2 had the mirror image: on an
ieDword, `fx->Parameter1 >> 16` is a **logical** shift (0x8000_0000 → 32768), while JS `>>` is
arithmetic (→ −32768). `count` went through the same ieDword-subtract-then-int-assignment shape.
Fixed in place; all three conversions are pinned, including the mode-2 edge that only shows above
`0x8000_0000`.

The other five carry two laws worth remembering:

- **`ModifyGlobalVariable`'s IWD hack rewrites `VariableName`, not the key.** `if (fx->Resource.IsEmpty())`
  sets `VariableName = "RETURN_TO_LONELYWOOD"` _after_ the `IsVariable` conversion, but the write still
  uses `ieVariable key { fx->Resource }` — the empty string (`:7295–7322`). Pinned as the trap it is.
- **`IsVariable` is a one-shot memo**: the four 8-byte resource fields are folded into `VariableName`
  once, and a later change to `Resource2` is ignored because the flag short-circuits the rebuild.
- `ForceVisible` (`:4461–4493`) is three mechanisms in one row: the base-state cure (PST bit vs plain),
  `RemoveAllEffectsWithParam(State:Invisible, 0)` plus the `RULES_3ED` extra `2`, and the mislead-puppet
  fix that reaches into _another_ actor's `PuppetMarker`. All three are pinned with a game-shaped stub,
  including the non-puppet pass-through.

Harness note (cost me two red runs): FXOpcodes handlers receive their ctx through `wrap()`
(`handlers.js:5843`), which closes over the object `buildFxOpcodes` **created** — a copy of the passed
`ctx`. Mutating the object after the build has no effect, so each ctx variant needs its own registry.

Matrix: **232/320 pinned**, 67 used rows left.

## 2026-12-06 · r1803 — Phase 2 pin batch 15: the top of the remaining work list

Five rows, all faithful on first read: `ApplyEffectCurse` (283), `AnimationIDModifier` (53),
`Disintegrate` (238), `Item:RemoveInventory` (123), `WildSurgeModifier` (281).

- **`AnimationIDModifier` is a three-mode switch on `Parameter2`, not a modifier** (`:2525–2547`).
  Mode 0 (`default`) sets the _modified_ `IE_ANIMATION_ID` and returns `FX_APPLIED`; mode 1 and mode 2
  both `RemoveAllEffects` the opcode itself — which, because the current effect is appended _after_ the
  handler returns, expires only the _previous_ transient changes. Mode 2 additionally writes the
  **base** stat, and `Parameter1 == 0` writes `IE_AVATARREMOVAL = 1` instead ("avoid crashing").
  The pin asserts stat vs base separately, because that split is the whole point of the mode.
- **`ApplyEffectCurse` is the "apply a file effect in place of this one" row** (`:7618–7650`): on a
  `match_ids` hit it fetches the EFF by `(Resource, Power, Pos)`, copies `RandomValue`, `TimingMode`,
  `Duration`, `CasterID`, forces `FX_TARGET_PRESET` and applies it with the _incoming_ `FirstApply`;
  the **return value is the inner effect's**, so an inner `FX_ABORT` kills the curse too. Three
  negative paths are pinned (no target, ids miss, unresolvable resource) because each must skip the
  `GetEffect` lookup rather than apply something.
- **`Disintegrate` rewrites itself into `Death` with `Parameter2 = 0x200`** (`:6899–6914`) — the
  chunky-death bit — after `IE_DISABLECHUNKING` and `match_ids(target, Parameter2, Parameter1)`
  pass. `0x200` looks arbitrary but is the effect's own death type, so the pin states it.
- `Item:RemoveInventory` is `DestroyItem(Resource, Parameter2 ? Parameter1 : 0, 0)` — the third
  argument is a literal 0 (`:4015–4024`), and the Parameter1/Parameter2 pair is gemrb's selective
  destruction extension.

Test-harness detail worth keeping: `match_ids` treats `value == 0` as _always match_, so the
"matches" fixtures use `Parameter1 = 0` and the "miss" fixtures use a real value against a zero
faction.

Matrix: **237/320 pinned**, 62 used rows left.

## 2026-12-06 · r1804 — Phase 2 pin batch 16: spell drain/restore, map notes, bounce bit, alignment

Five rows, all faithful: `DrainSpells` (244), `RestoreSpells` (261), `RemoveMapNote` (254),
`Bounce:SpellLevel` (199), `DetectAlignment` (115).

- **`DrainSpells` is upstream's `ieDword i = Parameter1; while (i--)`** (`:6989–6997`) — an
  adversarial `Parameter1 = 0xffffffff` is only bounded by `DepleteSpell` running dry. The pin feeds
  exactly that (0xffffffff against a book that fails on the third call) and asserts three calls, so
  the rule-21 termination argument is _tested_, not just asserted in a comment. Spell types are
  `PRIEST = 0` / `WIZARD = 1` (`Spellbook.h:50–51`) and `Parameter2` selects, with 0 = wizard.
- **`DetectAlignment`'s alignment table is the interesting part** (`:3789–3850`): `Parameter2` 0–2
  masks the G/E nibble (`AL_GE_MASK` 3) and 3–5 the L/C nibble (`AL_LC_MASK` 0x30), against the
  static `ge[] = {AL_EVIL 3, AL_GE_NEUTRAL 2, AL_GOOD 1, AL_CHAOTIC 0x30, AL_LC_NEUTRAL 0x20,
AL_LAWFUL 0x10}`; `ColorBlack` is the "use the alignment's own colour" sentinel, `a` is forced to
  0xff, and the 30-frame glow is `RGBModifier::ADD` with the alignment colour. Out-of-range
  `Parameter2` indexes `ge[]` unchecked upstream; JS reads `undefined`, which no masked nibble
  equals, so it lands on `FX_NOT_APPLIED` — pinned so the difference stays visible as a no-op rather
  than a crash.
- `RemoveMapNote` returns **`FX_APPLIED` when there is no map** — that is the "delay effect" idiom
  (`:7129–7137`), so the pin asserts the delay rather than a silent drop; the marker is
  `target ? target : Owner`.
- `Bounce:SpellLevel` or-ises `BNC_LEVEL` (4) into `IE_BOUNCE` through `STAT_BIT_OR_PCF`, i.e. against
  the **base** stat, and adds `PI.BOUNCE2` every time; the pin checks both the bitfield and the icon
  being re-added (upstream does not guard it).

Harness note: `Scriptable.setMap` rejects a map whose `getCurrentArea()` is not itself
(`Scriptable.cpp:108–115`), so map-note pins pass a minimal `{ getCurrentArea }` marker instead of
building an Actor+Map.

Matrix: **242/320 pinned**, 57 used rows left.

## 2026-12-06 · r1805 — Phase 2 pin batch 17: the door, the mover rows and the last state bits

Seven rows: `DimensionDoor` (124), `RemoveCreature` (168), `AuraCleansingModifier` (188),
`Bounce:Spell` (207), `InvisibleDetection` (193), `Overlay:Web` (157), `SexModifier` (71).

**FX-15** came out of the `DimensionDoor` pin: the four-mode switch has no `default` upstream, and
`Point p;` default-constructs to **(0,0)** (`Region.h:28–60`), so an unhandled `Parameter2` teleports
the target to the origin — the port passed `undefined` to `setPosition` instead. Fixed to start at
`{x: 0, y: 0}` and pinned with `Parameter2 = 9`.

Two structural details the pins had to model rather than stub away:

- `DimensionDoor` mode 3 is a **swap with an order**: the target is moved to the owner's position
  _first_, then the owner to the old target position (`:4044–4047`) — the pin asserts both moves and
  their order, because reversing them would teleport both to the same spot.
- `RemoveCreature` picks its map from the _target_ when one is given and from the game's current area
  only when the target is null (`:5196–5221`); a non-empty `Resource` then replaces the actor
  entirely, so a matching resource destroys the named creature and **not** the passed target.

`SexModifier`'s toggle is one-shot through `IE_SEX_CHANGED` (`:2947–2969`): the direct
`Parameter2 != 0` path does _not_ set the flag, so a later toggle still works — pinned as the
asymmetry it is. `Bounce:Spell` is the odd one out among the bounce rows: `STAT_BIT_OR_PCF` without
`AddPortraitIcon` (`:5934–5938`).

Also confirmed again by pinning: `AuraCleansing` and `InvisibleDetection` both carry a
`maximum_values` cap of 1, so `Parameter2` 2/3 land on 1 — the clamp is asserted before the value.

Matrix: **249/320 pinned**, 50 used rows left.

## 2026-12-06 · r1806 — Phase 2 pin batch 18: the crash slots, bard songs and the crit filter

Six rows: the disabled `*Crash*` slots (260, 336, 365, 366), `ChangeBardSong` (251),
`CriticalHitModifier` (301), `DamageAnimation` (170), `ForceSurgeModifier` (280) and
`Protection:Turn` (297).

**FX-16** came out of the `ChangeBardSong` pin, and it is the round's real catch: `CountEffects`'s
C++ parameters are `ieDword`, so `CountEffects(ref, -1, -1)` means _any param1 / any param2_
(0xffffffff). JS kept `-1` negative and compared it strictly, so both engine call sites got **0** —
`fxChangeBardSong` never purged the previous song effects (old songs kept theirs) and `fxSetCharmed`
never suppressed the older charm rows (charms stacked). The GUI wrapper had always converted with
`param1 >>> 0`, which is exactly why the two engine sites looked fine at review. The conversion now
happens at the queue boundary, matching the C++ call, and both effects of the bug are pinned.

Row notes:

- The four `*Crash*`-family ids are the EE "unimplemented, upstream would crash" slots; they are
  registered no-ops (`FX_NOT_APPLIED`), and the pin asserts registration plus the no-op for 336/365/366,
  whose names (`DisplayEyesOverlay`, `MakeUnselectable`, `Spell:ApplySpellOnMove`) do not hint at it.
  Test-harness trap: an EFFECTS map entry with the wrong name makes `OpcodeRegistry.init` throw
  `A critical scripting file has an unregistered effect: …` for _every_ test in the file — the names
  must come from `effects.ids` (`0xfb ChangeBardSong`, not `BardSong`).
- `ForceSurgeModifier` is `STAT_MOD_VAR(IE_FORCESURGE, MOD_ABSOLUTE)`: the macro passes `MOD_ABSOLUTE`
  (**1**) as the _value_ and `fx->Parameter2` as the mode, so `Parameter1` is ignored entirely
  (`EffectQueue.h:102`, `FXOpcodes.cpp:7587`). Pinned in both modes, because the ADDITIVE reading is
  the natural mistake.
- `CriticalHitModifier` goes through `Actor::IsCriticalEffectEligible` before `STAT_MOD`; the pin
  covers the resref filter (`Parameter2 == 1`, case-insensitive per `Actor.cpp:7323`), the category
  filter (`Parameter3`) and the `IsVariable` attack-type selector.

Matrix: **255/320 pinned**, 44 used rows left.

## 2026-12-06 · r1807 — Phase 2 pin batch 19: nine small stat/state rows; FX-17

`State:Infravision` (63), `GoldModifier` (105), `ReputationModifier` (108), `SetMapNote` (253),
`SetTrapsModifier` (277), `NoCircleState` (287), `DisableChunk` (295), `OffhandHitModifier` (305),
`TimelessState` (310).

**FX-17** came out of the gold pin: `Game::PartyGold` and `Game::Reputation` are `ieDword`
(`Game.h:257,261`) and the mutators take `int` / `ieDword`, so the party branches are unsigned 32-bit
arithmetic — `PartyGold * Parameter1 / 100`, `Parameter1 * 10` and `Reputation * Parameter1` all wrap
mod 2^32 _before_ the division, and `Parameter1 - PartyGold` wraps before the int assignment. The port
used plain JS numbers. Fixed with `Math.imul(…) >>> 0` / `(… >>> 0) | 0` — the same idiom the rest of
the file already uses for `STAT_MUL`, `BASE_MUL` and `NewStat`'s PERCENT arm, which is exactly what
made this pair stand out as inconsistent. Pinned with `0x80000000` as the percentage.

Row notes:

- `GoldModifier`'s **non-party** half is a plain `STAT_MOD(IE_GOLD)` and never touches the purse; only
  party members reach the game object (`:3603–3632`). The pin asserts both halves, plus the
  `FIXED_MORALE_OPCODE` quirk where the ADDITIVE mode _subtracts_ (`:3612–3616`), and the
  `default:` branch that subtracts the absolute value.
- `ReputationModifier` splits at `Parameter2 < 3`: below is the individual `IE_REPUTATION` stat, 3/4/5
  are the EE party modes (cumulative `+Parameter1 * 10`, flat `Parameter1 * 10`, percentage) with a
  **lower limit of 100** — all three pass `100` as `SetReputation`'s second argument (`:3657–3679`).
- `NoCircleState` takes no parameter at all and always writes 1 (`:7672–7677`), unlike its
  neighbours, so the pin calls it with an empty effect.
- `SetMapNote`'s argument order is easy to get wrong: `AddMapNote(Pos, color, strref)` — `Parameter2`
  is the colour and `Parameter1` is the strref, wrapped as `ieStrRef` (`:7118–7127`).

Matrix: **264/320 pinned**, 35 used rows left.

## 2026-12-06 · r1808 — Phase 2 pin batch 20: colors, XP, teleport, sequencer, titles

`Color:GlowRGB` (52), `ExperienceModifier` (104), `RandomTeleport` (222), `SummonDisable` (271),
`DontJumpModifier` (184), `ExploreModifier` (268), `MissileHitModifier` (167), `Sequencer:Activate` (258)
and `TitleModifier` (290) — all faithful, no engine change.

Worth keeping:

- **`Color::FromBGRA` is not a channel permutation** (`includes/RGBAColor.h:73–76`):
  `Color(px >> 8, px >> 16, px >> 24, px)` through the 4-arg `(r,g,b,a)` constructor, so the byte that
  lands in `r` is the _third_ one. `0x00ff8040` therefore decodes to `r=0x80, g=0xff, b=0x00` — pinned
  explicitly so a later "fix" of the apparent channel mix-up has to argue with the oracle.
- `Sequencer:Activate` looks up **`HasEffect("Sequencer:Store")`** (`fx_spell_sequencer_active_ref` is
  aliased to that name at `:829`), casts `Resource…Resource4` through `DirectlyCastSpell` with the
  _effect's_ `CasterLevel`, and expires the store row (`:7197–7223`). A non-actor owner or a missing
  store returns `FX_NOT_APPLIED` without casting — both negative paths pinned.
- `RandomTeleport` rolls **two independent** `Roll(1, Parameter1*2, -signed(Parameter1))` values and adds
  the adjusted roll to `fx.Pos` (`:6319–6334`); the pin records the exact roll arguments, which is the
  part a refactor would silently change.
- `ExploreModifier`'s `Parameter2 == 0` branch writes 1 and ignores `Parameter1` (`:7339–7350`), and
  `IE_EXPLORE`'s `maximum_values` entry is 1, so the non-zero branch also lands on 1 — asserted as the
  clamp, not as a mystery.
- `SummonDisable` writes `IE_SUMMONDISABLE` + `IE_CASTERHOLD` unconditionally and only adds
  `IE_AVATARREMOVAL` for `Parameter2 == 1` exactly (`:7394–7404`).

Matrix: **273/320 pinned**, 26 used rows left.

## 2026-12-06 · r1809 — Phase 2 pin batch 21: the nine two-use rows

`BerserkStage2Modifier` (247), `Color:DarkenRGB` (51), `Cure:Defrost` (14), `DamageBonusModifier2` (332),
`FistDamageModifier` (289), `MagicalRest` (316), `OffscreenAIModifier` (293), `PortraitChange` (107),
`Reveal:Area` (117). All faithful, no engine change.

Two structural notes: `Color:DarkenRGB` is the same body as `GlowRGB` with `RGBModifier::TINT` instead of
`BRIGHTEN` (`:2505–2510`) — pinned as the pair, since the two rows differ only in that constant;
`DamageBonusModifier2` is a 14-arm switch where only `case 0` writes `IE_DAMAGEBONUS` — modes 1–13 are
the typed damages that GemRB resolves at damage time, so they return `FX_APPLIED` **without touching a
stat**, and anything ≥ 14 is `FX_NOT_APPLIED`. The pin walks both halves.

## 2026-12-06 · r1810 — Phase 2 pin batch 22: the last seventeen rows; **Phase 2 closed**

`AlwaysBackstab` (303), `CanUseAnyItem` (302), `ChangeName` (103), `ChantBadNonCumulative` (137),
`DropWeapon` (264), `ExistanceDelayModifier` (294), `FistHitModifier` (288), `Identify` (149),
`LevelModifier` (96), `LuckNonCumulative` (133), `MeleeDamageModifier` (285), `MeleeHitModifier` (284),
`MissileDamageModifier` (286), `Reveal:Tracks` (307), `Sparkle` (41), `StoneSkin2Modifier` (314),
`Unlock` (125). All faithful.

**Phase 2's exit criterion is met: 274/274 BG2:EE-used opcode rows name a test** (matrix §4
`used-unpinned 0`). The 21 remaining name gaps are ids the BG2:EE data never resolves — other games'
names, kept in the matrix for the IWD2/PST phases. Found-issues **FX-9 closes** here.

Row notes worth keeping:

- `Unlock` stops at the **first** hit: a door under the effect point ends the handler even when its
  `LockDifficulty >= 100` (nothing opens, and the container branch is never reached) — pinned, because
  the "return at once" reads like an early-exit bug but is upstream's shape (`:4060–4085`).
- `DropWeapon`'s `Resource` short-circuits the mode switch entirely (`:7269–7286`); mode 1 is the
  _equipped_ slot, not slot 1.
- `Reveal:Tracks` memoises `Parameter2 = 1` before trying `DisplayTrackString`, and the string taking
  precedence over the tracker is the part that decides which of the two seams runs (`:7899–7925`).
- `StoneSkin2Modifier` is the golem row: `Parameter1 == 0` plays `EFF_E02` and expires; a live target
  gets `IE_STONESKINSGOLEM` plus `setGradient(fullstone)`, whose seven colour slots use the
  **sequential** `g |= g << 16; g |= g << 8;` fold — pinned against that formula rather than a
  one-expression approximation (the first pin attempt got exactly that wrong).

Matrix: **274/274 used rows pinned**; Phase 2 `CLOSED` in [`remaining-parts-plan.md`](remaining-parts-plan.md) §5.

## 2026-12-06 · r1811 — Phase 1 item 1.1 opens: the Actor.cpp audit and its first verdict

Phase 2 is closed (r1810), so the plan's next item is Phase 1 #1.1 — `core/Scriptable/Actor.cpp` →
`Actor.js`, the largest remaining hub and the file the boot → play loop touches every frame. The audit
is [`audit-actor-2026-12-06.md`](audit-actor-2026-12-06.md), opened before any fix (rule 20).

Census (`scripts/port-depth.mjs core/Scriptable/Actor.cpp`): 11,905 upstream LOC, 376 functions,
**60.7 % depth**, 40 flagged (2 `FEATURE-DROP`, 6 `SHALLOW`, 32 `UNCITED`, 3 `OVERLOAD`) and **one
unresolved** row.

That unresolved row is settled by reading, not by code: `GetClabIWD2` (`:687–712`) **is** folded into
`applyKit` (`Actor.js:5231–5236`) and behaves identically — `GetIWD2KitIndex` already selects by bit
membership and returns the entry's row, and because `indices`/`ids`/`clabs` are pushed together from
one `kitlist` pass, reversing the row through `indices.indexOf` lands on the same kidx; the `!kit`
"pure class" case falls through `indexOf(-1) === -1` to `entry.clab`, which is upstream's
`class2kits[baseclass].clab`. Recorded as `FOLDED` so the next census run clears it.

The flagged rows are ranked in the audit: **A1 `InitActorTables`** (522 upstream LOC vs 105 JS LOC and
eight feature flags absent from the body) first, then `ChunkActor` (28/2, no cite), `OverrideVVC`,
`UpdateDrawingState`, `GetSoundFolder`, `pcf_reputation`, `CheckConfusionOverride`, the `Actor`
constructor's `GameType` drop, and `GetArmorSkillPenalty`'s overload. The 32 `UNCITED` rows are cite
hygiene, the same shape as the FXOpcodes wave r1787.

No code change in r1811 — the next round starts A1.

## 2026-12-07 — r1812: Phase-1 item 1.1 opens — `InitActorTables` section map, and AC-1 (the iwd2 class-name swap)

Round A's census flags `core/Scriptable/Actor.cpp` at 60.7 % depth: `InitActorTables` is 522 upstream lines against 105
JS lines, the second-largest gap in the file. Reading the whole span (`Actor.cpp:1654–2305`) settles the question the
census raises: the gap is a **structural split, not missing behaviour**. The port distributes the single upstream
function across the module that owns each table — `boot.js` for the `hf(GFFlags.…)`-gated tables (`UpdateActorConfig`
flags, ability maxima, `damage`, `csound`, `mdfeats`/`featreq`, the iwd2 TOHIT tables), `Actor.js` for the instance
tables (`stateInvisible`, `checkAbilities`, `IWDSound`, `overlay`, `qslots`/`qslot2`) and `CharGen.js` for the class
system (`classes`/`clastext`/`xpcap`/`numwslot`, `clskills`/`kitlist` → `class2kits`, the 13 `isclass` bits). Full
section-by-section map: [`audit-actor-2026-12-06.md`](audit-actor-2026-12-06.md) §4.

One real defect fell out of that verification (**AC-1**): `InitActorTables` rewrites two entries of the global
`isclassnames` for iwd2 — `ISTHIEF` → `"ROGUE"`, `ISMAGE` → `"WIZARD"` (`:1664–1668`) — and `IsClassFromName`
(`:1561–1568`) resolves names through that mutated table. The port kept `ISCLASS_NAMES` frozen at the BG2 values, so an
iwd2 `classes.2da` row named `ROGUE`/`WIZARD` resolved to `-1`: `levelStats` stayed empty for that class, `classesiwd2`
got no entry, and the IWD2 TOIT/BAB lookup silently missed. Fixed the faithful way — the swap is part of
`InitActorTables`, so it stays there: `CharGen.js` gained `classNamesFor(iwd2class)` (a copy of the frozen list with the
two iwd2 names applied) and `isClassFromNameIn(names, name)`, and `initActorTables` builds one resolver for its own
passes. Nothing global is mutated, which keeps BG2 behaviour bit-identical. Pinned both ways in
`r1812-actor-iwd2-classnames.test.js`: with `LEVELSLOT_PER_CLASS` the ROGUE/WIZARD rows fill their class slots, without
it they stay 0 — so the test fails if the swap is either lost or applied unconditionally.

Found-issues row: AC-1 (fixed r1812). Next rows in the Actor audit: A2 `ChunkActor` (28 upstream lines, 2 JS lines, no
cite), then A3–A9 in the order listed in the audit doc.

## 2026-12-07 — r1813/r1814: the census's cite accounting, and AC-2 (the ability-score PCF second halves)

Two rounds that belong together, because the first is what made the second visible.

**r1813 — a census flag is a question, and the question was wrong.** `ChunkActor` was reported `UNCITED` while
its doc block cites `Actor.cpp:4240–4280` for a span of `:4241–4280`: `scripts/port-depth.mjs` extracted only
the _first_ number of a range, so a block cite that starts one line above the signature (on the `// NOTE:`
comment) counted as outside the span. The tool now keeps `endLine` and `citeCoversSpan` is an overlap test
(the plan's own rule — a flag is cleared by reading, never by loosening a threshold — applies to the flag's
_accuracy_ first). On `Actor.cpp` this dropped 40 flags to 20, and every cleared row was a false `UNCITED`.
The changed cite counts also re-ranked the name resolver for one row, which exposed that r1812 had renamed
`isClassFromName` to `isClassFromNameIn`; the upstream name is back (`isClassFromName(name, names =
ISCLASS_NAMES)`, the second argument standing in for the global table upstream mutates). Closest-to-upstream
naming is not cosmetic: it is what keeps the census pairing honest.

**r1814 — AC-2.** With the noise gone, `pcf_stat_wis`/`dex`/`con` stood out on real evidence: 1 JS line against
5–11 upstream lines each. Their missing halves are game rules, not bookkeeping — on 3ed games a stat change
moves the save it governs (`IE_SAVEWILL`/`IE_SAVEREFLEX`/`IE_SAVEFORTITUDE` by the modifier delta), on the 2ed
games wisdom moves `IE_LUCK` through `luckbon.2da` (+1 at 15, 18 and 25), and a constitution change re-derives
hp through `pcf_hitpoint` unless the delayed-HP timer is running. Ported verbatim (`Actor.cpp:1216–1251`),
reading `actor.third` — the port's stand-in for the file-static `third` set by `InitActorTables`
(`Scriptable.js:285`) — and keeping upstream's own `Timers.checkHP` gate, including the subtlety that a fresh
actor sits at `checkHP = 2` where `pcf_hitpoint` returns at `:1147`, so a con change only moves hp once that
timer has settled. Pinned in `r1813-actor-pcf-stat-bonus.test.js` (five halves, the 2ed `luckbon` delta, a
missing table as a no-op, the hp re-derivation and its suppression).

Census after both: 8 flags, 0 `UNCITED`, depth 60.9 %. The remaining rows are the audit doc's A5–A9 plus two
`OVERLOAD` pairings; nothing is unresolved except the documented `GetClabIWD2` fold.

Found-issues rows: AC-2, AC-3.

## 2026-12-07 — r1815: the Actor audit closes — A5–A9 are folds, overloads and two fidelity edits

Reading the last rows of the `Actor.cpp` census produced no new defect, which is the expected end state of an
audit: the flags that remained after r1813/r1814 were either structural folds or the census pairing the wrong
twin of an overload.

- **A5 `GetSoundFolder`** was already faithful (its four branches are pinned in `batch62-actor.test.js`); the
  one edit is fidelity to the port's own path model — the join now uses `PathDelimiterW` (`System/VFS.js:22`,
  modelling `VFS.h:54`) instead of a hardcoded `"/"`.
- **A6 `pcf_reputation`** matches `:905–931`, including the `fallen.2da` kit exception and both hood removals.
  Upstream's function-static cut-off is recomputed per call here; that cannot differ after load.
- **A7 `CheckConfusionOverride`** matches the action table; the DEBUG line at `:3991` was missing and is now
  there (rule 12's spirit: upstream's own trace should not be lost in the port).
- **A8** the ctor's `GameType` block is a **structural fold**: upstream lazily calls `InitActorTables()` when the
  game type changes; the port initialises at boot and injects the tables (A1's map), so no actor body reads a
  game type. Everything else in the ctor is ported.
- **A9 `GetArmorSkillPenalty`** is an **OVERLOAD artifact**: the flag pairs the 1-arg wrapper with the ref
  overload; the body (`getArmorSkillPenaltyParts`) matches the C++ line for line. Same story for
  `GetVerbalConstant` and `InvalidSpellTarget` — one merged JS function each, verified against both upstream
  bodies. The verbal bound now reads `Verbal.count` instead of a literal `100`.

Census at close: 8 flags, 0 `UNCITED`, depth 60.9 %, one documented fold unresolved (`GetClabIWD2`). Phase-1
item 1.1 is done; the audit doc's §8 is the record.

## 2026-12-07 — r1816: Phase-1 item 1.2 opens — Interface.cpp is the boot sequence, and its bare cites were half-claims

The `Interface.cpp` census (4,292 LOC, 166 functions, depth 46 %) reads alarming at the top: `Interface::Interface`
is 296 lines against 58 in `Interface.js`. Reading it settles the question the same way `InitActorTables` did — the
ctor **is the boot sequence** (plugins, video, the fifteen `AddSource` mounts, `LoadGemRBINI`, the item-type and
game-time tables, audio, fonts, sprites, the GUI script engine, the pathfinder scheduler). The port runs that order
in `boot.js` and keeps the state plus the `init*` helpers in `Interface.js`; every section was checked by name
against its home (audit doc §2). `LoadGemRBINI` is the same story one level down: it is split by _what it sets_
into `loadGemRBFeatures` + `loadGemRBINIScalars`, both cited and both already pinned. `SanitizeItem` and `Roll` fold
into the modules that own their data (`Inventory.js`, `RNG.js`) and `Interface.js` re-exports them, which is the
canonical-home rule, not a deviation.

The real finding is AC-4, and it is about evidence rather than behaviour. `Interface.js` writes **402** cites as
bare `:NNN` — the D-4b family — so the census cannot attribute them and ten bodies scored `UNCITED` on nothing but
formatting. Triage split them in two: 251 pointed at the right lines and only lacked the file name, while a third
of the rest had **drifted** (`AskAndExit` cited `:1093` for a body at `:1988–2007`; the whole `QuerySlot*` family
was 1–2 lines stale) and eleven bodies had no cite at all.

The safe half is now mechanical: `scripts/port-depth.mjs` gained `bareCiteEdits` and a
`--fix-bare-cites [--dry-run]` mode that names a bare cite **only when the cited line falls inside the span of the
upstream function the JS definition is paired with** — the census's own proof of attribution, never a guess. It
refused 151 cites (merged bodies citing neighbouring functions), which stay bare on purpose. The unsafe half was
read against the oracle and corrected one by one. Two fold-registry entries (`Interface::LoadGame`,
`Interface::AbilityTables`) plus the Actor audit's `GetClabIWD2` close both files' unresolved rows.

Census after: Interface **12 flags / 0 unresolved / 6 folded / depth 46.1 %** (from 27 / 3 / 4 / 46 %);
Actor 8 flags / 0 unresolved / 14 folded. Item 1.2's remaining inch is `InitAudio`'s `SOUNDS_INI`/`RESDATA_INI`/
`HAS_SONGLIST` branches, which belong to Phase 3's SDL/audio work, not to this file.

Found-issues row: AC-4.

## 2026-12-07 — r1817: Phase-1 item 1.4 — Map's debug rasters become engine code (and the cite list learns to continue)

Item 1.4's remaining work was two rows the r1774 slice had labelled "debug rasters, low priority". Reading them
showed the label was wrong in kind: they were not missing rasters but **host seams** — `drawDebugOverlay` and
`drawWallPolygons` called `services.*` and logged once when the host supplied none. Rule 13's order is port the
mechanism, make it the visible path, delete the stand-in, so both are ported now: the overlay builds upstream's
three palettes once and tiles the viewport exactly as `Map.cpp:1464–1584` does (including the `SIDEWALL`-index
write, the 16-entry material palette and the ramp that stops at 254), and the wall raster draws
`WallsIntersectingRegion(viewport, true)` with the disabled/live/cover-anims colours and the `WF_BASELINE` line.
The r1332 pins followed: the gate test now asserts the overlay's own `drawRect`s land between the weather and the
fog pass, and only `loadIniSpawn` is left as a seam on this draw path.

A tooling finding rode along (M-3). `UpdateSpawns` carries `(Map.cpp:2210–2219,2915–2932)` — a list that names
its file once — and `extractCites` kept only the first range, so a correctly cited body scored `UNCITED`. Cite
lists now continue across comma ranges, with the continuation required to end at a paren or clause boundary
(`Map.cpp:5, 6 levels of x` stays one cite) and the scan resuming after the named cite so a second named cite on
the same line still matches.

Census: Map **27 flags / 0 unresolved / depth 56.3 %** → **10 flags / 0 unresolved / 4 folded / depth 59.2 %**.
The ten survivors are measurement artifacts (four overloading JS bodies sharing one definition each, five compact
but faithful bodies), so item 1.4 closes. Eleven other `UNCITED` rows were plain cite hygiene, and `Spawns::Get`
joined the fold registry with its reason (each Map owns its spawns; there is no singleton).

Found-issues rows: M-1, M-2, M-3.

## 2026-12-07 — r1818: Phase-1 item 1.5 first slice — Game.cpp's roster accessors, and a finding withdrawn

`Game.cpp` re-censused at **52.4 % · 21 flags · 0 unresolved**, and every flag is a roster accessor. Reading them
one by one against the oracle ends in the same place the Actor and Interface files did: the C++ spends 11–13
lines on bounds checks and loops that the port writes in 1–4 lines with the same law, and a handful of bodies were
`UNCITED` only because their `// Game.cpp:NNN` sat at the end of the line (outside the scanned body) or was
missing. Ten doc cites added, six bare cites named by `port-depth --fix-bare-cites`; census **10 flags / 0
unresolved / depth 52.4 %**.

The round's real content is a **withdrawal**, and it belongs in the log because the process is the point.
`getPC(slot, onlyAlive)` reads like a bug: the port returns null when the _indexed_ PC is dead, while upstream
appears to walk to the next living member. It does not — `--slot` sits **outside** the `IsAlive` test
(`Game.cpp:233`), so the slot is the array position and a dead occupant ends the walk (unsigned underflow
upstream, a negative counter here). A fix was written, the focused test immediately disagreed, and the existing
`r1694-truthfulness-highs.test.js` pin ("DISPROVEN: getPC(onlyAlive) indexes the array, the dead consume a slot")
was the oracle agreeing with the port. The change was reverted, the doc comment now records the reading, and the
ledger carries **GM-1 disproven** rather than a silent deletion.

That is the value of a pin per law: the round cost one test run instead of a shipped regression.

Found-issues rows: GM-1 (disproven).

## 2026-12-07 — r1819: Phase-1 item 1.5 closes — AdvanceTime pinned, and the two readings that look like bugs

`AdvanceTime` (`Game.cpp:1429–1513`) is the one time path every rest, wish and scripted wait goes through, and
r1818's section-by-section read found the port faithful. This round turns that read into the pin file the plan
asked for (`r1819-game-advancetime.test.js`, six tests: hour-bucket gating, the heal-only suppression,
regeneration vs the constitution rate, the fatigue timers, the tileset movie — real change only, never for a
scripted one — and the familiar move gated on `AT_DAYNIGHT`).

Two readings are recorded because both look wrong at first glance and are not. First, `healOnly` is upstream's
_dictionary_ value 99: `RestParty` writes it around its repeat loop (`:1942`, `:1947`) and `AdvanceTime` reads it
(`:1436`). The port's `getDictionary` seam is a getter with no writer, so `RestParty` keeps a private
`#restHealOnly` flag instead and `advanceTime` consults both; nothing else reads that key, so the forms are
equivalent, and the deviation is now stated at the flag rather than left to be re-derived. Second, the transition
movie table is named for the state being _left_: entering night plays `daymovies` (`:1507–1511`). The first
version of the test asserted the intuitive way round and failed — the oracle won, as it should.

Banter needed no new work: `game-banter.test.js` (round 936) already pins `CheckBored`, `CheckAreaComment` and
`CheckPartyBanter` across their block flags, timers and target filters, and the rest/dream chain has
`r1594-game-rest-cluster.test.js`. The PST maze stays deferred to §11 by the plan's own text.

**Item 1.5 closes**: census 10 flags / 0 unresolved / depth 52.4 %, all compact-body or overload artifacts.

## 2026-12-06 — r1820: Phase-1 item 1.6 closes — the census learns where relocated laws live

(The r1819 heading above reads 2026-12-07; that commit is `2f8a6a18`, 2026-12-06 18:12 EET. This log is
append-only, so the correction is recorded here instead of edited in.)

`core/EffectQueue.cpp` is the first audited file whose _ledger target_ holds only half of it: the opcode
registry (`Init`, `FindEffect`, `ResolveEffectRefImp`, `RegisterOpcodes`) lives in `OpcodeRegistry.js`, while
every queue law lives in `EffectQueue.js`, which the census reaches by **relocation**. r1776 had already seen
the symptom (`AddEffect 458–650` paired with the 12-LOC insert helper, D-4c) and attributed it to the bare-cite
defect D-4b. It was two defects: D-4b hid the spans, and pass 2 — the "pair a renamed overload by the port's
own cite" rescue — searched only the target modules, so no amount of correct citing in `EffectQueue.js` could
ever pair `removeAllEffectsBySource` with `RemoveAllEffects(const ResRef&)`.

The fix keeps the resolver's design and widens its search: `planResolutions` remembers the modules
`fallbackScans` discovered and hands them to `bestCiteMatch` (`citeScans`, defaulting to `scans` so existing
callers and tests are unchanged). Nothing is fetched beyond what pass 1 already read, so the rule-21 retention
is the same scans the census already held. `RemoveAllEffects` now splits onto its two twins and `AddEffect`'s
dispatch lands on `addEffectToTarget`; EffectQueue depth rose 52.8 → 58.3 % on that change alone.

The second change is a flag refinement. OVERLOAD means "the name match landed on the wrong overload", and it
existed because a name-only pairing cannot tell a stub from a mis-pair. When the port merges two overloads on
purpose (`weaponImmunity(a, b, c)` serves both `WeaponImmunity` forms) and its doc block names both spans, the
row's own cite is that same proof — so `flagsFor` now requires `citesInside === 0` for OVERLOAD, exactly as it
already required `!byCite`. A cite inside the span is a claim by the port about what it mirrors; the census
should hear it.

Two truths came out of the read that the numbers had hidden. First, **the depth percentage has a ceiling per
file**: `depthPercent` divides by the file's LOC, but only function _bodies_ can score, and `EffectQueue.cpp`
spends 999 of its 2521 lines on comments, includes, the `fx_*` tables and the `MATCH_*` macros. The best
possible score is 60.4 %, so 58.3 % is 96.6 % of the reachable depth. Later audits must report that ceiling next
to the percentage, or "58 %" reads as "42 % missing" when it is 3 % missing. Second, `CountEffects`' opcode
form ends at `:2227`, not `:2234` — the old cite silently spanned `GetEffectOrder`. Corrected, with the twin
spans filled in for the other nine bodies whose only cite sat in a doc block the span check could not read in
the form written (`:1963–1977 / :1979–1986` is not a list `extractCites` reads; `:1963–1977,1979–1986` is).

No engine behaviour changed this round: the flags that remained were presentation, every residual size gap was
read branch by branch (the audit §6.4 names each), and the laws the new doc cites describe — an unresolvable
EffectRef yields the neutral value — are now pinned by
`packages/engine/test/r1820-effectqueue-ref-overloads.test.js`, mutation-checked against four deleted guards.
The `FOLDED` entry for `DecreaseEffect` was re-pointed (`EffectQueue.js:1948` → `:1964`) because the doc cites
moved it; a stale line in a registry is a trap for the next reader.

**Item 1.6 closes**: 102 functions, 0 flags, 0 unresolved, 1 folded, depth 58.3 % (ceiling 60.4 %), 96.6 % of
reachable depth.

Re-baseline note (same round, from the tool fix): `npm run port:ledger` moved two other records, and both moves are
cite-backed rather than accidental. `core/Interface.cpp` went **46.1 → 49.8 %** — six rows that pass 2 could not place
because their bodies live in relocated modules now pair by their own cites (`ItemDragOp`, `GetWorldMap` ×2,
`QuerySlottip`, `ApplyEffectQueue`, `Interface` itself → `boot.js`), all at ratio 1.00. `plugins/SDLVideo/SDLVideo.cpp`
went **58.7 → 58.5 %**, a _decrease_, and it is the honest number: `SDLVideo::BlitSprite` (`:368–374`, the three-line
"subtract the frame origin, then `BlitSpriteClipped`") used to pair by name with the 15-line `Video::BlitSprite`
convenience (`Video.cpp:178–202`), inflating the file; it now measures `blitSpriteRegion` (`Video.js:415`), the body
whose doc names that span. This is the D-4b warning made concrete — cite pairing moves files in both directions — and
the direction that lowers a number can be the correction.

## 2026-12-06 — r1821: Phase-1 item 1.7 closes — the census learns to ask where a cite points

The r1820 lesson was that the census could not see relocated laws. This round's lesson is one level up:
a cite can point at a _different function_ and still pass every check we had. `check-oracle-cites`
proves the cited line exists; the depth census reads whether a cite overlaps the row it is measuring.
Neither notices that `DrawFormation` (`GameControl.cpp:241–247`) was documented as `:155–170` — a span
inside `GetFormationPoint`. Four rows in `GameControl.cpp` were like that (the draw path: formation,
reticle, reticles, tracking arrows), plus a span two lines past a closing brace, plus three functions
carrying **two** consecutive `/** */` blocks where an annotation pass had prepended its note instead of
merging it — and the prepended span was the wrong one every time. That is a documentation defect with a
real cost: the file's seven `UNCITED` flags were read for two rounds as "conversion artifacts" when they
were the instrument trying to say the citations were lying.

So the instrument grew a report-only mode instead of a habit: `port-depth --cite-outside` lists, for each
resolved row, the doc cites that overlap **none** of the spans the JS body is paired with. A merged
overload accepts either half (the `weaponImmunity` precedent), and a cite that is a sub-rule inside a
larger upstream body still shows — it is a question, not a verdict, and the mode never edits and never
fails a gate. On GameControl it went 11 → 4 (the four explained in audit §5.2), and repo-wide it reports
369 cites in 26 files, now ledger row CIT-1 so each file audit triages its own rather than a bulk sweep
doing damage the D-4b note already warned about.

The file also held one real gap, of the kind rule 13 exists for. `OnMouseOver`'s `PulsateBorder` lambda
(`:1308–1319`) toggles the hovered party member's portrait-button pulse and border; the port called a
`services.pulsateBorder` hook that boot wired to a `guiHooks.pulsateBorder` which was `null` — an unwired
stand-in, the twin of w9-EFFECTS-2's `displayDispelFeedback`, so twelve branches of engine law never ran.
The engine owns windows, controls and `Button.enablePulsating` (`Button.cpp:151–158`), so it is now engine
code: `pulsatePortraitBorder` (the lambda body, with upstream's `dynamic_cast<Button>` as a structural
test — `instanceof` would close the GameControl → Button → Control → Interface cycle)
plus `GameControl.pulsateBorder` doing the `GetWindow(0,"PORTWIN")` + `GetControl(InParty - 1)` lookup,
and the seam is deleted. Four tests pin it, mutation-checked against both guards.

**Item 1.7 closes**: 96 rows, 0 flags, 0 unresolved, 1 folded, depth 65.8 % against the file's own 66.5 %
ceiling — 98.9 % of reachable (`OnMouseOver` reads 12/15 because its lambda body now lives in
`pulsatePortraitBorder`: the census measures one function's shape, and the split is what made the law
pin-able). Two Phase-1 files are now measurably at their ceiling (EffectQueue 96.6 %,
GameControl 98.9 %), which is what "the file has no room left" looks like in this instrument; the
remaining flags elsewhere are documentation questions first, engine gaps second.

## 2026-12-06 — Phase 1 closes with r1821 (items 1.1–1.14)

Fourteen files, each closed the same way: a whole-file census, every residual row read branch by
branch, every cite checked against the oracle, and a pin for whatever moved. What the phase learned is
now in the tools, not in a habit: the census can reach a law the ledger places in another module
(r1820) and it can ask where a cite points (r1821). It also learned to distrust its own percentage —
each audit now reports the file's _body-LOC ceiling_ next to the depth, because a 58 % file with a
60.4 % ceiling is 96.6 % done, and saying "42 % missing" about it wastes a round.

Phase 1's last two files are the cleanest evidence: `EffectQueue.cpp` 58.3 % of 60.4 % (96.6 %) with 0
flags, 0 unresolved, 1 folded; `GameControl.cpp` 65.8 % of 66.5 % (98.9 %) the same. The remaining
phases start from §6 (the four must-port partials), then §7 (verification debt) and §8 (the engine owns
the GUI) — both of which the new instrument feeds directly.

## 2026-12-06 — the census reads one preprocessor arm, and Phase 3 opens with VFS (r1822)

`core/System/VFS.cpp` had read 18.4 % for two rounds on the strength of a 350-LOC `ResolveCase` row.
It was not a port gap. The function's public entry (`VFS.cpp:349–375`) tests `CaseSensitive` inside
both arms of `#ifdef WIN32` / `#else` (`:352–356`), and **both arms open a brace**, so a brace match
saw two opens and one close and swallowed the next ~350 lines — which also produced the four
unresolved `DirectoryIterator` rows. This port never builds Win32 (rule 14), so the honest
measurement is one arm.

`scripts/port-depth.mjs` therefore gained `selectBranches(source)`: a same-length text (offsets and
line numbers preserved) in which a `WIN32`/`_WIN32` conditional's own arm is blanked and its `#else`
kept, an `#ifndef WIN32` arm is kept and its `#else` blanked, every other conditional keeps its
**first** branch (what an `__APPLE__` block assumes on the dev host), and nested conditionals obey
their parent. `scanCppFunctions` masks that text. The whole `--all` blast radius is **4 of 26 files**
and each move is explainable, so the re-baseline is recorded rather than avoided: `VFS.cpp`
25.4 → 30.8 %, `Interface.cpp` 49.8 → 49.7, `SDL20Video.cpp` 44.1 → 41.6 (its Win32/SDL1
`BlitSpriteNativeClipped` body, 41 → 15 upstream LOC, stops counting — depth credits at most `up.loc`
per row, so a file cannot earn more credit than the built arm is worth) and `SDLVideo.cpp`
58.5 → 58.2. The two driver drops are the metric telling the truth about code we do not build; they
are not compensated.

Two pairing gaps fell out of the same read. A C++ constructor is `up.name === (up.qualifier ||
className)` — `DirectoryIterator::DirectoryIterator` belongs to the class, not to the file `VFS` — and
`FOLDED` keys accept `File.cpp:Name#index` so the move ctor (no JS counterpart) folds while the path
ctor keeps its body.

The file itself needed one real fix: `makeDirectories` matched a literal `/[^/]+/`, while
`MakeDirectories` (`VFS.cpp:463–478`) explodes on `PathDelimiter`, skips empty parts, creates each
prefix from the start of the string and stops at the first refusal (`:471–473`). Output is identical
on a POSIX host — which is exactly why it survived — but a hard-coded delimiter in shared engine code
is the kind of host assumption rule 15 forbids, so it now walks `PathDelimiter`. Seven `UNCITED`
flags were prose cites (`":318–347 static walk, 349–375 public entry"`) that `extractCites` cannot
read; the numbers are now in list form. `BundlePath` stays `SHALLOW` on purpose (CFBundle is a macOS
platform API behind the host seam), and the mmap pair stays the r1288 deviation.

**§6 row 1 closes**: 30 functions, 30.8 %, 0 unresolved, 1 folded, 1 flagged-by-design.
Pin: `r1822-vfs-round.test.js` (6, mutation-checked) + the four new `port-depth` tests.

## 2026-12-06 — TlkOverride: compaction is the deviation, and §6 row 2 closes (r1823)

Plan §6 row 2 asked a question: port the TOT segment free list (`ClaimFreeSegment`/`ReleaseSegment`,
`TlkOverride.cpp:163–189,191–203`) or record the port's compaction as the deviation. **Recorded.** The
reason is that compaction is not a shortcut around the law, it is another representation of it. Every
reader (`GetLength`/`GetString`, `:56–109`) follows a live entry's next-pointers and never visits a
free segment — `ReleaseSegment` unlinks a chain before pushing it onto the list — so a TOT without
holes reads identically, and the compact writer keeps the one datum other code knows about: the
free-list head in the TOT's first dword (`:186–187`), `INVALID_OFFSET` when there is nothing free.
What genuinely differs is storage: a GemRB cache TOT keeps holes and is flushed to `CachePath` as it
is edited, while an override here lives in memory until the save archive is written. That is stated at
the class, with the reason, per rule 1/13 — not left as a `TODO(unverified)`.

`GetAuxHdr`/`GetAuxTlk` (`:287–337`) are the same seam one level up: boot reads the save archive's
`default.toh`/`default.tot` through the platform filesystem and hands the bytes to `Init`, and `Init`
ports the size validation itself (W10-PLG-15). Both are folded in `port-resolve.mjs` with that reason,
so the census stops calling them unresolved.

The three remaining `SHALLOW` rows are answered rather than inflated: `LocateString`'s linear TOH scan
is a `Map` (first entry wins for a duplicated ref, enforced at load), `ResolveAuxString` returns the
empty string that upstream malloc's (`:269–284`), and `GetNewStrRef` defers its TOH row to the save
(`serializeAux` materialises every row). Depth therefore reads **47.2 %**, lower than the 49.9 % the
census showed while the folded rows were credited to the class doc — the number is smaller because it
is no longer counting another body's lines.

**§6 row 2 closes**: 13 functions, 0 unresolved, 4 folded, 3 `SHALLOW` with named reasons. Pins were
already in place (`tlk-override.test.js` 12 tests, `r1690-wave10-plugins.test.js` TOT validation,
`r1705-p2-bounds.test.js`, `r1405-tlk-rule12-logs.test.js`); this round changed no behaviour.

## 2026-12-06 — TTF: the face seam's contract, and a 0 % that was a stale fold (r1824)

The plan's row 3 asked for "FreeType hinting parity and missing-glyph coverage over the platform face
raster service". Hinting is FreeType's; what this side owns is telling a host **which** FreeType
behaviour to emulate. That contract was unwritten, so it is now at `TTFFont.getGlyph`:
`FT_LOAD_DEFAULT | FT_LOAD_TARGET_MONO` (`TTFFont.cpp:82`) then `FT_RENDER_MODE_NORMAL` (`:118`) —
the normal-render coverage of a mono-target load — with `FT_Get_Char_Index == 0` and an empty bitmap
both meaning "alias to the space" (`AliasBlank`, `:23–26`). The iconv step (`:31–47`) is deliberately
absent: JS strings are already decoded at the TLK boundary, so the code point reaching the glyph is
the post-iconv value and a second conversion would be wrong. `Paletted8Bit(palette, true, 0)`
(`:155`) is `applyPalette(..., 0)`.

One real defect: `GetKerningOffset` passed the seam's value through, while upstream returns
`(int) (-kerning.x / 64)` (`:174`) — truncated toward zero. The web adapter happens to round, so
nothing looked broken; a host returning fractional pixels would have fed a fraction into `Font`'s
`advance - kerning`. Now `Math.trunc`ed, with the unit (pixels, not 26.6) and the sign (positive =
tighter pair) written down.

The manager read **0 %** for a reason worth recording: `Import`, `Close` and `GetFont` were folded to
the free `loadTtfFont` helper — true when that helper _was_ the port, stale since the class landed in
r1743. The class methods are the port and pair by name, so the folds are deleted and the file reads
32.8 % with no code change: a fold outliving its scaffold hides a finished file. Two deviations are
now stated at the class instead: the face opens in `getFont` (the seam is one `loadFace(bytes,
pxSize)` call, so a bad font fails there rather than at `Import`), and each `getFont` opens its own
face — upstream keeps one `FT_Face` and `FT_Set_Pixel_Sizes` retargets it (`:114`, `:130–147`), so a
second size silently changes glyphs the first font has not rasterized yet. A font here keeps the size
it was asked for. `loadFT`/`destroyFT` fold to the host loader: there is no process-global library.

**§6 row 3 closes**: `TTFFont.cpp` 22.4 % of a 37.2 % body-LOC ceiling, `TTFFontManager.cpp` 32.8 % of
49.4 %, both 0 unresolved, 0 UNCITED; the remainder is FreeType and iconv. New pins:
`r1824-ttf-font-round.test.js` (4, mutation-checked).

## 2026-12-06 — the SDL drivers' first slice: wrong cites, and a law nobody exercised (r1825)

`--cite-outside` paid for itself on the SDL driver files: **16** cites pointed at bodies they do not
overlap, in two constant-shift families (`SDLVideo.cpp` +13/+14 lines, `SDL20Video.cpp` −5 for the
buffer accessors and +17 for the whole input/state family) plus one cite to the wrong function. They
were invisible to `check-oracle-cites`, because every cited line exists — it just belongs to a
neighbour. This is the CIT-1 ledger row's first plugin tranche, and the pattern to expect: a block of
numbers copied once and never re-anchored.

Two rows were genuinely absent. `CalculateCustomFullscreen` (`SDL20Video.cpp:259–277`) computes the
KMSDRM soft-fullscreen size and `SetFullscreenMode` (`:1078–1104`) uses it; the port carried a comment
saying "no custom fullscreen size" because the probe that calls it is unreachable — the SDL proxy's
`SDL_GetWindowWMInfo` never reports KMSDRM. Unreachable from _today's_ hosts is not a reason to drop
the law: the arithmetic and the branch are now ported and pinned over the software SDL, and a host
that does report KMSDRM (a Node/SDL build, say) gets upstream's behaviour without a new round. Rule 23
still holds — nothing here bends the driver to a host; the probe is what would change in `@grb/sdl` if
it ever mattered.

`SetSurfacePalette` needed no code: it is exported from `SDLSurfaceSprite2D.js` beside its only
caller. `SetWindowIcon` cannot be built: `BAKE_ICON` is on for upstream's default Linux build
(`cmake/Helpers.cmake:601`), but its bytes are generated at configure time from `gemrb.png`, an asset
this port does not carry. Both are folded with those reasons.

**Row 4 is not closed**: five `SHALLOW` rows remain (`CreateSDLDisplay`, `RenderCopyShaded`,
`SwapBuffers`, `DrawRawGeometry`, `CreateSprite`). They are the proxy-shaped ones, where the branch
count lives in `packages/sdl`; that is the next slice, and the audit lists each with its numbers.

## 2026-12-06 — Phase 3 closes: the last two census faults, and the proxy grows WM info (r1826)

The SDL driver row was five `SHALLOW` flags at the end of r1825 and none at the end of r1826, on
almost the same code. Two measurement faults were carrying the whole story:

- **A directive is not a branch.** `bodyMetrics` counts `if`/`case`/ternary/`&&`/`||` over the masked
  text, and `maskSource` blanks comments and literals but not `#if` lines — so every `#if` inside a
  body was counted as an `if`. `CreateSDLDisplay` has nine directives in its body, which is exactly
  the 19-branch-vs-11 gap that tripped the 60 % SHALLOW rule. `selectBranches` already chose an arm;
  it now blanks every directive line, so the count is of code.
- **A build option is not a platform fact.** "Keep the first branch" kept every `#if
USE_OPENGL_BACKEND` arm, inflating `CreateSDLDisplay` to 98 upstream LOC and `RenderCopyShaded` to
  92 against a port that builds neither — GemRB's default is `OPENGL_BACKEND "None"`
  (CMakeLists.txt:53). `BUILD_DEFINES` now states the build under measurement: `USE_OPENGL_BACKEND`,
  `USE_OPENGL_API`, `USE_GLES_API`, `USE_TRACY` false, `BAKE_ICON` true (upstream's default Linux
  build defines it, cmake/Helpers.cmake:601), beside the two Win32 entries.

The re-baseline is 5 files (`VFS.cpp` 30.8 → 26.7 and one more function recognised — `readonly_mmap`
becomes its own row; `Inventory.cpp` 64.8 → 65.5; `Interface.cpp` 49.7 → 49.4; `SDLVideo.cpp` 58.2 →
59.4; `SDL20Video.cpp` 44.3 → 47.9 mid-round, 43.5 → 47.9 across it). VFS's drop is the same honesty
in the other direction: directive lines were never body LOC, and its JS is larger than upstream's rows,
so the per-row cap had been flattering it.

With the measure honest, the last open law could be ported instead of excused. r1825 skipped the
KMSDRM probe because the proxy's `SDL_GetWindowWMInfo` always answered `SDL_FALSE`; rule 23 says the
proxy is what changes, so it now reports `info.subsystem` from a host `getWindowWMInfo()` hook and
answers `SDL_FALSE` when the host has none — the canvas path. `SDL_SYSWM_KMSDRM` is **13**, not the
fifth value: `SDL_syswm.h` keeps MIR for ABI compatibility, so the enum is not alphabetical (checked
against the SDL2 header on this machine). The probe block is ported verbatim: measure the display
through a temporary fullscreen attempt, `CalculateCustomFullscreen`, log, leave fullscreen. One
ordering deviation is now stated where it happens: upstream calls `SDL_RenderSetLogicalSize` and
`SDL_GetRendererInfo` before its null-renderer check and would dereference null on failure; the port
checks first.

**Phase 3 closes** with all four rows done: VFS 30.8 % (1 flagged by design), TlkOverride 0 unresolved
with compaction recorded, TTF 0 unresolved with the seam contract written down, SDL drivers 0 flags at
59.4 % and 47.9 % of their ceilings. Next: §7 (verification debt — the 491 markers, starting with the
21 that name a missing test) and §8 (the engine owns the GUI).

## 2026-12-06 — §7 opens: the marker grammar was wrong, and the ratchet exists now (r1827)

The verification report's first number of the phase was 491 unsupported `verified` markers. The plan
predicted the 21 that name a missing test were "false records, not missing work"; both halves of that
were true. 15 of them named a test **plus** something else — a second file
(`game-banter.test.js, r1569-game-banter-branches.test.js`) or a trailing note
(`r1549-actor-kit-cluster.test.js; empty-clab ERROR log restored per rule 12`) — and the checker took
the whole parentheses as one path, so a correct record read as a missing file. `namedTests` now
extracts every `*.test.js` from the marker and the record counts only when **all** named files exist
(the report names the missing half otherwise). Three markers genuinely named prose — `(multiclass clab
application)`, `(host blit)`, `(host polygon)` — and all three laws really are pinned
(`actor-verify.test.js`, `batch65-container.test.js`, `batch63-highlightable.test.js`), so those are
re-pointed rather than downgraded. One named a renamed suite (`gamecontrol-selection.test.js`).

The number moves 220 → **241** verified and 491 → **470** unsupported with no code change, which is
exactly why the second half of the round matters: a "verified" tier nobody compares is a tier that
drifts. `verify-status --strict` now ends `npm run check`, comparing `{verified, unsupported}` against
[`verification-baseline.json`](verification-baseline.json). Losing a pin or gaining a false marker
exits 1 and names the number that moved; improving prints `--update-baseline` so a round lowers the bar
deliberately, in the same commit as the work. Proven both ways (a baseline of 300 fails, the real
baseline passes).

What remains is the honest debt: 470 markers whose methods have bodies and no test. §7.1 step 2 is the
work — pin, downgrade to `reviewed against upstream`, or reopen with a found-issues row — biggest
groups first (`CharAnimations.js`, `CharGen.js`, `FogRenderer.js`, `Game.js`, `EffectQueue.js`,
`GUIScripts/*`).
