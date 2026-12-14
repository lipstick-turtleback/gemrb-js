# Universal-engine review — 2026-12-14

Six parallel subsystem reviews of the whole engine, read against the GemRB oracle
(`_blobs_/gemrb-master`), plus a cross-cutting architecture pass. The question was not
"is the port progressing" but **"is this a perfectly working, valid, _universal_
Infinity Engine implementation today, and if not, exactly what is missing"**.

Scope: 520 engine JavaScript files (242,065 LOC), 1,315 test files, the three packages around
the engine (`@grb/sdl`, `platform-node`, `platform-web`) and both hosts
(`apps/game`, `apps/cli`). 42 findings: **0 P0 · 1 P1 · 10 P2 · 11 P3 · 20 P4**.

The per-subsystem reports with the full evidence (oracle spans, port lines, probes)
live in [the bundle](audit-universal-engine-2026-12-14/):

| Part | Report                                                                                          | Findings              |
| ---- | ----------------------------------------------------------------------------------------------- | --------------------- |
| 1    | [World runtime](audit-universal-engine-2026-12-14/world-runtime.md)                             | 5 (1 P3, 4 P4)        |
| 2    | [Combat and magic](audit-universal-engine-2026-12-14/combat-magic.md)                           | 4 (4 P4)              |
| 3    | [Scripting, dialog, journal](audit-universal-engine-2026-12-14/scripting-dialog.md)             | 5 (1 P3, 4 P4)        |
| 4    | [Presentation and UI](audit-universal-engine-2026-12-14/presentation-ui.md)                     | 7 (2 P2, 2 P3, 3 P4)  |
| 5    | [Resources and persistence](audit-universal-engine-2026-12-14/resources-persistence.md)         | 8 (1 P1, 2 P2, 5 P3)  |
| 6    | [Universality and architecture](audit-universal-engine-2026-12-14/universality-architecture.md) | 10 (4 P2, 2 P3, 4 P4) |
| —    | This report: cross-cutting architecture (UE-ARCH-1, UE-HOST-1, UE-LOOP-1)                       | 3 (2 P2, 1 P4)        |

## Verdict

The **BG2:EE engine is in very good shape**. Three of the six reviews found nothing
above P3 in their own subsystem, and the three that did found it at the seams (host,
input, per-game identity, save format) rather than in the ported law. The
mechanics that carry the game — the tick loop, combat resolution, effect pipeline,
script interpreter and registrations, dialog, draw order, resource formats — were read
line-by-line against the oracle and hold up (see [What is verified](#what-is-verified-clean)).

What stands between this tree and _"perfectly working and valid universal"_ is not a
hundred small bugs. It is five structural things:

1. **Two of the three named parity targets have no identity.** `iwd2ee` and `pstee`
   are absent from the per-game dispatch tables, so both silently run BG2's engine
   profile and BG2's windows (UE-UA-1, UE-RES-3).
2. **Game detection cannot do its job.** `GameType=auto` runs before the search path
   exists and without `HasResource`, and 4 of GemRB's 7 Autodetect modules are
   unported (UE-UA-2). A BIF-only install therefore depends on an `engine.lua`
   heuristic that knows three EE modes and maps everything else to `bg2ee`.
3. **The save writer refuses three layouts upstream writes** — IWD, IWD2 and GemRB
   (UE-RES-1). IWD2:EE cannot save at all; the refusal is pinned by a test whose
   comment misreads the oracle's switch.
4. **The composition root is a 6,100-line function with no service contract**
   (UE-ARCH-1), which is why "a seam was never wired" is a recurring bug family in
   this tree (10 `hasFeature ?? (() => false)` defaults alone, UE-UA-5).
5. **Universality is structural, not verified.** Every full-engine boot test runs the
   BG2:EE profile except one data-gated IWD:EE case; there is no IWD2:EE or PST:EE
   data in `_blobs_` at all (UE-UA-4). "IWD2/PST-compatible" is currently a
   code-path claim, not a measurement.

None of these is a P0: the tree can boot, play and save a BG2:EE campaign. All of
them block the word "universal".

## Method and evidence rules

- **Oracle first.** Every behavioral finding cites the GemRB source it diverges from
  (`File.cpp:NNNN`); a finding with no upstream counterpart says so and is judged
  against the port's own rules (1, 11, 12, 13, 15, 21).
- **Docs first, then code.** Each reviewer started from the subsystem's mechanics
  pages, because they claim what the code does; a page that claims the opposite of the
  code is itself a finding (UE-WR-1, UE-PI-5, UE-RES-6, UE-UA-8).
- **Every claim re-checked against the tree.** The P1 and all ten P2 findings, plus a
  sample of P3/P4, were independently re-verified during consolidation; three
  subagent claims were narrowed or corrected in the process (recorded inline below).
- **Read-only.** No source, test or docs file was modified by the review; the reports
  were written to `grb-tmp/` first (rule 16) and promoted here (rule 20). The static
  gates were run and are green: purity 0/0 in 520 files, loops 21 sites / 0 unproven,
  refusals 37/37 logged, cites 22,806 with no stale span, found-issues 0 problems.

Severity: **P0** cannot boot or play / data corruption · **P1** a supported game cannot
perform a core operation · **P2** wrong in common situations or a real
universal-engine gap · **P3** edge case or rarely reached · **P4** docs, ledger,
naming, hygiene.

## Findings index

| id        | sev    | area         | finding                                                                                                                                                                                                                 |
| --------- | ------ | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| UE-RES-1  | **P1** | save         | The GAM writer refuses the IWD, IWD2 and GemRB layouts that upstream writes; IWD2:EE cannot save, and the pinning test misreads the oracle switch.                                                                      |
| UE-PI-1   | P2     | input        | `VideoDriver->ConfigurePointer` is never called, so the gamepad pointer speed stays `0` and the left stick moves the cursor 0 px; the `GamepadPointer*` config keys are inert.                                          |
| UE-PI-2   | P2     | presentation | The web host paints its own `#0008` world dim on top of the engine's modal shadow — modals are dimmed twice (≈77 %) and non-modal windows dim a world upstream leaves bright.                                           |
| UE-RES-2  | P2     | export       | Character biographies are always written as `.bio`; upstream selects `.res` under `BIOGRAPHY_RES` (PST), so an exported PST:EE character's biography is unreadable by the game.                                         |
| UE-RES-3  | P2     | boot         | Every `engine.lua` mode other than 0/1/2 maps to `bg2ee`, and neither vendored table has a `pstee`/`iwd2ee` key: those installs boot on BG2:EE's override and unhardcoded sets.                                         |
| UE-UA-1   | P2     | dispatch     | `iwd2ee` and `pstee` have no entry in any of the four type-indexed tables or the GUI-script alias table; both resolve to BG2's engine rules _and_ BG2's windows.                                                        |
| UE-UA-2   | P2     | detection    | `GameType=auto` is structurally inert: detection runs before `initializeSearchPath` and the injected facade has no `HasResource`, so `CheckFiles`' BIF fallback can never fire; 4 of 7 Autodetect modules are unported. |
| UE-UA-3   | P2     | boot         | `loadGemRBINI` reads a static JS map instead of `gamedata->GetResourceStream("gemrb")`, so a `gemrb.ini` installed in `override/` (the mod mechanism) is ignored.                                                       |
| UE-UA-4   | P2     | tests        | The full-engine boot path is pinned for BG2:EE only; the single IWD:EE boot test is skipped without local data and no IWD2:EE/PST:EE boot exists.                                                                       |
| UE-ARCH-1 | P2     | architecture | `boot.js` is 8,849 lines and `bootEngine` alone ~6,100 lines with 94 nested closures and 442 optional-chained calls; no declared service contract, so a missing seam degrades silently.                                 |
| UE-HOST-1 | P2     | host         | `apps/game`'s frame calls `eng.updateGameLoop()` and `drawWorld()` unguarded; `requestAnimationFrame` is pre-scheduled, so an engine throw repeats at 60 Hz and never reaches `mainLogger`.                             |
| UE-WR-2   | P3     | areas        | `Game.getMap(area, change=true)` re-runs `placePersistents` on a resident area and initializes PCs, where `Game.cpp:847–851` returns at the `FindMap` cache hit.                                                        |
| UE-WR-3   | P4     | areas        | Missing DI seams silently change tick semantics: no `gameControl` drops the `DF_FREEZE_SCRIPTS` gate and the NPCBump limb; no scheduler downgrades queued pathing to immediate.                                         |
| UE-WR-4   | P4     | banter       | `checkPartyBanter` returns `false` with no log when `banttimg.2da` cannot be loaded; upstream asserts the table.                                                                                                        |
| UE-WR-5   | P4     | docs code    | Duplicated and dangling JSDoc blocks (three stacked `GetPC` blocks, a `DeleteActor` doc with no member, a class doc stolen by a constant).                                                                              |
| UE-WR-1   | P4     | docs         | `mechanics/world/movement-and-pathfinding.md:127` states the `DoStep` collision lookahead wrongly; the code matches `Movable.cpp:424`.                                                                                  |
| UE-CB-1   | P4     | docs         | `magic/effects.md` and `decisions.md` report 350/345/298 fixture coverage and a four-id gap; the pinning test asserts 351/346/302 and three ids.                                                                        |
| UE-CB-2   | P4     | ledger       | Two `in-progress` manifest rows describe code that no longer exists and omit work that has landed.                                                                                                                      |
| UE-CB-3   | P4     | opcodes      | `handlers.js` documents four `ctx` members that nothing supplies and nothing reads; a future handler copying the contract reads `0`/`false` silently.                                                                   |
| UE-CB-4   | P4     | saves        | The 3ed save path substitutes a DC-10 save for a missing effect where `Actor.cpp:3319` asserts; the deviation is unmarked.                                                                                              |
| UE-SCR-1  | P3     | scripting    | Every `GameScript::Update` exception is caught and logged where upstream aborts; marked in code, absent from `decisions.md`, and unbounded at one ERROR per script per tick.                                            |
| UE-SCR-2  | P4     | actions      | `continuegame`, `disableai` and `waitforvoicechannel` are bound to `() => {}`; upstream leaves them unbound and logs "Couldn't assign function".                                                                        |
| UE-SCR-3  | P4     | cutscenes    | Default-routing cutscenes mutate the shared cached response's action array, so each replay grows it by two actions forever.                                                                                             |
| UE-SCR-4  | P4     | actions      | Two port-only dispatch keys (`playsoundthroughvoice`, `playdeadinterruptible`) drift an otherwise exact action table.                                                                                                   |
| UE-SCR-5  | P4     | ledger       | The 150-file, 47.8k-LOC JS GUI-script layer has zero rows in any manifest, so `port-status.md` cannot state whether a GUI module is ported or verified.                                                                 |
| UE-PI-3   | P3     | input        | `pollEvents` re-stamps `lastAxisMovementTime` on every event, so pad cursor/scroll speed collapses toward 0 while any mouse or key traffic flows.                                                                       |
| UE-PI-4   | P3     | movies       | The only host replaces `MoviePlayer::Play` with an `HTMLVideoElement` player and only ever requests `.wbm`; the ported VLC/MVE/BIK path is unreachable and classic cutscenes cannot play.                               |
| UE-PI-5   | P4     | docs         | `sdl-compatibility.md` says `ProcessControllerEvent`, `ProcessAxisMotion` and the touch/gesture branches are "not ported"; all three are ported and two are pinned.                                                     |
| UE-PI-6   | P4     | SDL proxy    | Two SDL laws are not emulated: a NULL `dstrect` must centre the unscaled texture (the proxy stretches), and a zero-area clip rect must disable clipping.                                                                |
| UE-PI-7   | P4     | GUI          | A CHU slider with a zero `KnobStep` is a dead knob with no log; the guard is a port addition, so rule 12 applies.                                                                                                       |
| UE-RES-4  | P3     | caches       | `GameData.tables` and `EffectCache` are case-sensitive `Map`s where upstream uses case-insensitive `ResRefMap`, so one resource under two spellings becomes two entries.                                                |
| UE-RES-5  | P3     | caches       | The in-memory `CachePath` budget is 1 GiB — the same figure as the rule-19 heap cap — and an entry larger than the budget is deliberately kept.                                                                         |
| UE-RES-6  | P3     | docs         | `TLKImporter`'s header says tag resolution is "deliberately not implemented yet"; it is implemented and called from `getString`.                                                                                        |
| UE-RES-7  | P3     | ledger       | Generated `Readiness: 100% (verified)` headers and `filesystem-audit.md` claim blanket coverage for plugins that read 1 of 5 CRE versions and write 4 of 6 GAM versions.                                                |
| UE-RES-8  | P3     | save         | A PST area's map notes are dropped on save (532-byte `AUTOMAP_INI` record unported), a data-loss arm in the live save path.                                                                                             |
| UE-UA-5   | P3     | features     | Ten `hasFeature ?? (() => false)` seams degrade the whole game-flags mechanism to classic base rules silently; upstream's `HasFeature` can never be unset.                                                              |
| UE-UA-6   | P3     | dispatch     | Per-game identity is spread over six literals in `boot.js`, two in `core/` and `GameCheck.js`, with no gate asserting they agree (`pstee` appears in 1 of 6, `iwdee` in 4 of 6).                                        |
| UE-UA-7   | P4     | ledger       | Five `verified` rows carry no test, and two more admit an unfinished limb in their own note.                                                                                                                            |
| UE-UA-8   | P4     | docs         | Two dispatch comments state the opposite of the code, and one is the recorded reason for a real deviation.                                                                                                              |
| UE-UA-9   | P4     | reporting    | The "92.1 % structural coverage" headline excludes `GUIScripts/` (208 upstream files, 42.5k LOC), the layer that holds every per-game branch.                                                                           |
| UE-UA-10  | P4     | gate         | The purity gate's prose list omits `performance.`/`process.env`, which appear in engine comments; it reports 0 warnings while rule 14's letter is violated in four places.                                              |
| UE-LOOP-1 | P4     | architecture | `Interface::Main`'s flag-drain `while` has no iteration bound and no log; a handler that fails to clear a flag freezes the tab invisibly.                                                                               |

## The P1 and the P2s in detail

### UE-RES-1 — IWD2:EE cannot save, and the test that pins the refusal misreads the oracle

`plugins/GAMImporter/GAMImporter.js:405–416` (`putGame`) and `:1262–1270`
(`gamStoredFileSize`) accept only `BG`, `BG2`, `TOB` and `PST`. Upstream's size
switch has explicit arms for **IWD** (PC size `0x180`), **IWD2** (`0x340`) and
**GemRB** (`0x160`, the layout GemRB itself writes) — `GAMImporter.cpp:579–600` — and
`PutGame` writes IWD2's `HOFMode`/trailing dword (`:655–658`, `:702–708`,
`:1186–1250`). The port's guard is not an accident: it is pinned by
`wave19-s2-gam-bg-write.test.js:156–162` with the comment "the families upstream's
size switch answers `default: return -1` for", which is the opposite of what the
switch does.

Verified consequences:

- An **IWD2:EE** save carries `GAMEV2.2`, which the port's own reader maps to
  `GAMVersion.IWD2` (`:43`); every save attempt then fails with "game cannot be
  saved".
- A save loaded from **`GAMEV0.0`** (the GemRB layout, and the default in
  `SaveGameMgr.loadGame`) cannot be re-saved with `SaveAsOriginal=1`.
- An **IWD-family** save (`GAMEV1.1` + `SOUNDFOLDERS`) maps to `IWD` and is refused.
  Scope note: the port's invented `iwdee` profile composes `bg2ee`'s `gemrb.ini`,
  which reports `SoundFolders = 0`, so IWD:EE currently resolves to `BG` and writes
  BG's `0x160` layout instead — a divergence from upstream's IWD layout rather than a
  refusal. Both halves need the same fix: the writer must implement all six arms.

### UE-UA-1 + UE-RES-3 — the two named targets have no identity

The per-game tables are `GUI_SCRIPT_GAME_DIR` (`boot.js:700`), `GEMRB_INI_BY_TYPE`
(`:2418`), `GUI_ART_SCALE_BY_TYPE` (`:2414`), `OVERRIDE_BY_TYPE` and
`UNHARDCODED_BY_TYPE` (`game-sources.js:225,262`), plus `GameCheck.js`. Measured
keys: `GUI_SCRIPT_GAME_DIR` has `how,bg2ee,bgee,iwdee,iwd2`; `GEMRB_INI_BY_TYPE` has
`bg1,bg2,iwd,how,bg2ee,iwd2,bgee,iwdee,pst`; the override/unhardcoded tables stop at
classic `pst`/`iwd2`. `iwd2ee` and `pstee` appear in **none** of them.

A probe of the two type sets shows why it matters: `pstee` resolves to **31 features
— exactly `bg2ee`'s set** — and `iwd2ee` to 29, exactly `bg2`'s. `resolveGuiScriptModule`
answers identically to `bg2` for both. That is the whole point of a universal engine
inverted: the games that differ most get the profile of the game that differs most
from them.

`detectGameType` cannot save the situation: its `engine.lua` fallback knows three
modes and returns `bg2ee` for everything else, **without a log** (`game-sources.js:186`).
Two fixes are needed and they are not the same fix: give the two types real rows
(they are EE games on the BG2:EE engine, so `bg2ee`'s profile plus an explicit,
documented delta), and make the fallback fail loudly.

### UE-UA-2 — `GameType=auto` is structurally inert

Upstream runs `Autodetect()` **after** `Interface` has built the search path
(`Interface.cpp:328–401`, then `GUIScript.cpp:13217`), and `AutodetectCommon.CheckFiles`
falls back to `HasResource` for resources that only exist inside a BIF
(`AutodetectCommon.py:9–34`). The port sets `settings.GameType` at
`game-sources.js:322` and builds the search path at `:340`; the runner injected at
`boot.js:929` exposes only `AddGameTypeHint`, so `checkFiles`' BIF branch
(`AutodetectCommon.js:79`) can never succeed. On a normal install, where
`START.CHU` and the `STARTPOS` tables live in the BIF, **no hint is ever produced**.
The `engine.lua` heuristic then decides, and 4 of upstream's 7 modules — `bg1`,
`iwd`, `demo` and `test` — are unported, so classic BG1/IWD/HoW fall through to
`"bg2"`.

### UE-UA-3 — the mod path for `gemrb.ini` is bypassed

`Interface.cpp:1497–1503` loads the `gemrb` resref through `gamedata`, so
`<GamePath>/override/gemrb.ini` wins — that is how GemRB mods change engine
tables. The port's `loadGemRBINI` (`boot.js:2444–2468`) reads a static JS map and
only _warns_ when the type is absent. Narrowing a subagent claim: it is not silent
there (the warning exists), but the override is unreachable, and the comment that
justifies the static map describes a search-path behaviour the same codebase says was
removed in r1693.

### UE-PI-1 — the gamepad pointer was never configured

`Interface.cpp:322–326` is five statements; the port's `setupInputStatics`
(`Interface.js:866–875`) carries four and drops `VideoDriver->ConfigurePointer`. No
call site of `configurePointer` exists anywhere in `packages/engine/src` — only the
definitions (`Video.js:351`, `SDLVideo.js:444`, `GamepadControl.js:38`). The default
`joyPointerSpeed` is `0` (`GamepadControl.js:22`) while the config default is
`GamepadPointerSpeed = 10` (`InterfaceConfig.js:96`), so a controller's left stick
produces `0` movement. This is a one-line fix with a three-line test.

### UE-PI-2 — the host dims the world twice

The engine already implements the law (`WindowManager.js:413–425` ≡
`WindowManager.cpp:694–705`): only a window whose CHU sets `ModalShadow` darkens the
world, once. The host also draws a full-screen `rgba(0,0,0,136)` rect whenever
_any_ top window is open (`apps/game/main.js:1372`, `:1777–1785`), so a modal is
darkened to ≈77 % instead of 50 %, and the inventory/records/journal dim a world that
upstream leaves at full brightness. Rule 13's shape exactly: the engine mechanism is
present, and a host stand-in paints over it.

### UE-RES-2 — biographies always `.bio`

`Interface.js:4882` calls `typeExt(IE_BIO_CLASS_ID, false)`; upstream's
`str.Create(path, name, IE_BIO_CLASS_ID)` goes through `TypeExt`, which answers `res`
when `BIOGRAPHY_RES` is set (`ResourceManager.cpp:61`). An exported PST:EE character
gets a `.bio` sidecar the game never reads.

### UE-UA-4 — universality is unmeasured

Of 288 `bootEngine(...)` invocations across 187 test files (recomputed during
consolidation; the review's own estimate was 320), the explicit game types are
overwhelmingly `bg2ee`/`bg2`; the only IWD:EE boot is
`r2306-iwdee-movement.test.js` — good, but gated on local data — and there is **no**
full-engine boot for `iwd2`, `iwd2ee`, `pst` or `pstee`. The `iwd2` book-mask test
boots BG2:EE and then hand-pokes `Spellbook.releaseMemory()`/`initializeSpellbook()`
to fake the profile. This is the single most consequential test gap in the tree: the
dispatch bugs above (UE-UA-1/2/3) are exactly what a per-type boot matrix would have
caught.

### UE-ARCH-1 / UE-HOST-1 — the two architectural risks

`boot.js` is a **port addition** (there is no upstream `boot.cpp`), and it has grown
into the largest file in the project: 8,849 lines, one `bootEngine` function of
~6,100 lines, 94 nested function declarations, 442 `?.` calls. Its dependency
injection is an object literal with no declared contract, which is why the file's own
comments read like a bug ledger ("was an unset hook", "was never wired"). Every one
of those was a real, shipped, silently-disabled feature. Fix: split the root into
`boot/resources.js`, `boot/gui.js`, `boot/audio.js`, `boot/game.js`, `boot/loop.js`
with JSDoc service contracts, and a `requiredService(name)` that logs once at boot
when a _required_ seam is missing. No behaviour change, pure structure.

The host loop (`apps/game/main.js:1937–2005`) calls `eng.updateGameLoop()` and
`drawWorld()` with no `try`. Because `requestAnimationFrame(frame)` is scheduled
_before_ the work, a throw does not kill the loop — it repeats every frame, at 60 Hz,
forever, and never reaches `mainLogger` (only the browser console). A single bad
resource therefore becomes an unplayable, unlogged tab. Fix: guard the frame, log the
first occurrence with `gameTime`/area context, count repeats, and stop with a visible
fatal state after a threshold.

## Universal-engine gap list

In the order a "perfectly working, valid, universal" claim should be earned. Each row
names the module or data that must exist.

1. **A game-type registry.** One table that defines every supported type and drives
   `GEMRB_INI_BY_TYPE`, `GUI_SCRIPT_GAME_DIR`, `GUI_ART_SCALE_BY_TYPE`,
   `OVERRIDE_BY_TYPE`, `UNHARDCODED_BY_TYPE` and `GameCheck.js`, with a gate that
   fails when a type is missing from any of them (UE-UA-1, UE-UA-6).
2. **A working autodetect.** Detection after `initializeSearchPath`, a facade with
   `HasResource`, and the four missing `Autodetect` modules (UE-UA-2).
3. **A complete GAM writer.** Six layouts, with the size switch and the IWD2 tail
   ported from `GAMImporter.cpp:579–600,655–658,702–708,1186–1250`, and the pinning
   test corrected (UE-RES-1).
4. **`gemrb.ini` through the resource manager**, so `override/` works (UE-UA-3).
5. **A boot matrix as a test.** One full `bootEngine` per supported type — synthetic
   fixtures for the layouts we have no data for — asserting features, GUI module
   resolution, initial area and save roundtrip (UE-UA-4).
6. **A save matrix as a test.** Write + reload per GAM layout, byte-identical where
   `SaveAsOriginal` preserves it; PST notes roundtrip (UE-RES-8).
7. **Real IWD2:EE and PST:EE data.** `_blobs_` holds BG:EE, BG2:EE, IWD:EE and the
   demo, but **no IWD2:EE or PST:EE install**, so their code paths cannot be
   measured. Until that changes, every IWD2/PST claim must be labelled structural.
8. **Ledger rows for `GUIScripts/`**, the 150-file/47.8k-LOC layer that carries the
   per-game window logic (UE-SCR-5, UE-UA-9).
9. **Host stand-ins retired, in rule 13 order**: the movie player (UE-PI-4) and the
   world dim (UE-PI-2) are the two that currently override proven engine mechanisms.
10. **Input parity completed**: `ConfigurePointer` and the axis timestamp
    (UE-PI-1, UE-PI-3).

## What is verified clean

This is the half of the review that justifies the verdict. All items were read
line-by-line against the oracle, not inferred from tests.

- **World runtime.** Tick-loop order and pause gates; `Game::UpdateScripts` including
  the clear-before-loop `partyAttack` subtlety; `GlobalTimer`, `ScaleDeltas`, A* and
  scheduler expiry; `DelMap`/`PurgeArea`/`InitActors`/`CanFree`; entrances and
  `MoveToNewArea`/`UseExit`; worldmap lookups and travel; doors, containers,
  highlightables, traps; the whole rest chain including both interruption arms;
  spawns and rest encounters; `Calendar`/`Timer`; no BG2 hard-coding (feature flags
  carry PST/IWD2 differences).
- **Combat and magic.** `CombatInfo` line-for-line; `GetToHit`,
  `GetCombatDetails`, `GetProficiencyBonus`, `GetDefense`, `TouchAttack`; both saving
  throw arms and `CheckSaves`; the six timing tables and their three masking rules;
  `applyEffect`'s twelve gates; `check_type`'s eighteen gates; `Spell::GetEffectBlock`;
  the wild-surge chain; real projectile travel wired to the frame timer. Opcode
  reachability re-derived independently: **FX 375/375, IWD 113/113, PST 25/25** by
  name and flags, with zero rows binding the generic no-op against a real oracle
  handler.
- **Scripting and dialog.** Trigger and action registration tables are **exact**:
  426/426 triggers, 0 of 628 actions missing, and **0 flag-word mismatches across all
  1,058 entries** (blocking, instant, continue, mergestrings, saved); the BCS
  interpreter; object selectors (`PartySlotN`, `Nearest`, `LastSeen`, `Myself`, area/
  door/container scoping); variables and scopes; script timers; action queue and
  `ProcessActions`; `DialogHandler`/`Dialog`/journal and DLG v1.0/v1.04. Note also
  that GemRB has **no** `core/AI` layer: actors' AI _is_ the BCS tick plus
  `OverrideActions`/`IdleActions`, all ported.
- **Presentation.** The whole `DrawWindows`/`DrawMouse`/`DrawCursor`/`DrawTooltip`/
  `DrawWindowFrame` chain; `View::Draw`'s eleven-step order; the coordinate law
  (earlier WPC-1/VIN-1 bugs are fixed and the event points are screen-space as
  upstream); `Font::StringSize` law by law; `TextArea.appendText`; button, `EventMgr`,
  progressbar, slider, console; `TileOverlay`/`FogRenderer`; tint and infravision;
  `MoviePlayer` timing; SDL union/renderer/surface shapes.
- **Resources and persistence.** `ResourceManager` and the ten-row search path;
  KEY/BIF including locator masks and first-wins dedupe; directory sources; 2DA, IDS,
  INI, TLK; ARE header and strides; TIS/PVRZ; SAV read/write and save orchestration;
  the GAM body layout; VAR; the Node filesystem seams.
- **Cross-cutting.** Rule 4/14 purity (no node or DOM import or call site in 520
  engine files); rule 15 (no hard-coded XP/kit/level tables in `core/**`; the
  BG2-looking constants are upstream's own); rule 21 caches and loops (21 lookups,
  all bounded); rule 12 `catch` blocks (6, all sound); 16 spot-checked `verified`
  ledger rows held up.

## Unverified / needs data

- **IWD2:EE and PST:EE end to end** — no data in `_blobs_`. Every statement about
  them above is code-path analysis.
- **Byte fidelity of a BG2:EE save roundtrip** — the pipeline is tested, the byte
  comparison against the retail game is not.
- **The retail-BG2:EE modal dimming question** behind UE-PI-2 — the engine's law is
  certain; which windows ship with `ModalShadow` in the retail CHUs was not measured.
- **Touch and gamepad end-to-end** — no devices; the proxy is tested headlessly.
- **Cache pressure** under a full-data run with the 1 GiB budget (UE-RES-5).
- **IWD2 ARE v1 flag-bit mapping** and the `Actor.getVisualRange` verification left
  open by the world review.

## Recommended fix order

1. UE-RES-1 (P1) — write all six GAM layouts; correct the pinning test's oracle cite.
2. UE-UA-1 / UE-RES-3 — give `iwd2ee` and `pstee` real identities; log the
   `engine_mode` fallback.
3. UE-UA-2 — move detection after the search path, expose `HasResource`, port the
   missing modules.
4. UE-ARCH-1 — split `bootEngine` and declare the service contracts (this is what
   prevents the next UE-UA-5-class bug).
5. UE-HOST-1 — guard the host frame.
6. UE-UA-4 — add the per-type boot matrix; it will re-test 1–3.
7. UE-PI-1, UE-PI-2, UE-RES-2 — three small, well-scoped fixes with visible effects.
8. UE-RES-6, UE-PI-5, UE-CB-1, UE-WR-1, UE-UA-8 — retire the false
   "not ported"/"not implemented" claims; the review found five, and each one hides
   its code path from the next reader.
9. UE-UA-5, UE-UA-6, UE-SCR-5 — feature defaults, the type registry gate, and ledger
   rows for `GUIScripts/`.
10. The remaining P3/P4 rows in the bundle, each already carrying its oracle cite and
    a pinning-test idea.

## Definition of done for "perfectly working universal"

- Every supported type (bg1, bg2, bg2ee, bgee, iwd, how, iwd2, iwd2ee, pst, pstee,
  demo) boots from original data in a headless test, with features, GUI module
  resolution and initial area asserted.
- Every GAM layout round-trips, and `SaveAsOriginal` is byte-identical.
- `GameType=auto` resolves every type from files alone, on a BIF-only install.
- No required service can be missing without a boot-time log.
- No host stand-in overrides a proven engine mechanism, or it is recorded in
  [`decisions.md`](../../decisions.md) with the retirement plan.
- No docs page says "not ported" about code that is ported, and every count is pinned
  by the test that derives it.
- IWD2:EE and PST:EE data exist in `_blobs_` and run in the matrix; until then
  `port-status.md` labels those paths structural.

Reread with [`lessons-learned.md`](../../verification/lessons-learned.md) in hand, the
pattern behind the P2s is the one already named there: _a claim outlives the code it
describes_. The fix is mechanical — pin the claim to a test, or delete it — and it is
the same discipline that keeps the 22,806 oracle cites honest.
