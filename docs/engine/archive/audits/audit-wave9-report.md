# Audit wave 9 report — full-coverage gameplay-parity + code-quality sweep (2026-12-01)

**What this is.** Every project file containing code was re-verified against the GemRB
oracle, read-only, by eight parallel verifier subagents plus an independent lead pass.
This is the first wave with **100 % file coverage as an explicit deliverable**: each
verifier had to produce a one-row-per-file coverage table, so no file is silently skipped.

- **Coverage:** **521 source files / 186 183 lines** (every `.js`/`.jsx`/`.mjs` under
  `packages/**`, `apps/**`, `scripts/**`, `tools/**`, excluding `dist/` and `*.test.js`)
  **plus 826 test files** audited for pins/masking by the area that owns them.
- **Baseline:** branch `truthfulness-sweep`. Audits started at **`ed45edf4`** (clean tree).
  A concurrent session landed two r1629 commits during the wave
  (**`5b620086`** wave-8 V1/V4/V7 fixes, **`d24630be`** wave-8 V3 `setActionIcon`) and kept
  editing `apps/game/main.js`; every verifier records which HEAD it read and the lead
  re-probed the affected paths at `d24630be` (§ "Post-audit re-check").
- **Nothing was fixed in this wave** (rule 20: the record first). Findings are `open`
  unless marked `fixed r1629`.
- **Raw per-area reports** (gitignored, reproduced by their scripts): `grb-tmp/audit-w9-w9-{world,
scriptable,gamescript,effects,ui,services,plugins,guisc}.md`; rubric `grb-tmp/audit-w9-rubric.md`;
  scope lists `grb-tmp/w9-files-*.txt`; lead-side probes `grb-tmp/w9-*.mjs` (+ their `.txt` dumps).
- **Prior waves:** [`audit-wave8-report.md`](audit-wave8-report.md) (CHU UI + GUIScripts),
  [`audit-wave7-report.md`](audit-wave7-report.md) (whole-engine), 6, 5, 4. Every verifier read them
  and the open ledger first, and re-flags a prior finding **only** where the code is still wrong today
  (those are labelled "still open from wave N").

## Totals

| area            | scope (files / lines)                                                                                                                                      |   HIGH |    MED |    LOW |   INFO | disproven | still-open prior items |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -----: | -----: | -----: | -----: | --------: | ---------------------: |
| `w9-world`      | 41 / 23 828 — Game, Map/Mgr, Tiles, Searchmap, PathFinder×4, IniSpawn, Spawn, WorldMap, SaveGame*, Region/Geometry/Polygon, unhardcoded tables, `apps/cli` |      0 |      2 |     10 |      8 |        13 |                      1 |
| `w9-scriptable` | 18 / 19 891 — `core/Scriptable/**`, CharAnimations, Animation(Factory), Avatars, Paperdoll, PolymorphCache                                                 |  **1** |      8 |      8 |      3 |        11 |                 **11** |
| `w9-gamescript` | 27 / 18 940 — `core/GameScript/**`, Store*, Journal, Dialog*                                                                                               |  **1** |      3 |     11 |      0 |        13 |                      2 |
| `w9-effects`    | 18 / 19 338 — Effect(Queue), OpcodeRegistry, Projectile*, Spell, VEFObject, ScriptedAnimation, Particles, RNG, FX/IWD/PST opcodes                          |  **1** |      4 |      9 |      2 |        13 |                      2 |
| `w9-ui`         | 61 / 25 539 — `core/GUI/**`, Interface, FontManager, Video/**, image/bitmap/sprite, GUIScript, CHUImporter, SDLVideo                                       |  **4** |      7 |      9 |      6 |        12 |                      6 |
| `w9-services`   | 141 / 27 003 — `boot.js`, resource layer, streams, strings, logging, VFS/system, timers, helpers, `includes/**`, `scripts/*.mjs`                           |      0 |      6 |     21 |      0 |        12 |                      3 |
| `w9-plugins`    | 107 / 23 629 — all format/media plugins, `core/Audio/**`, Sound/MusicMgr, `packages/sdl`, `platform-node`, `platform-web`                                  |      0 |      1 |     11 |      3 |         3 |                      1 |
| `w9-guisc`      | 108 / 28 015 — 79 `GUIScripts/*.js` + `apps/game/**`                                                                                                       |  **6** |     14 |      8 |      0 |        12 |                      8 |
| **total**       | **521 / 186 183**                                                                                                                                          | **13** | **45** | **87** | **22** |   **~89** |                 **34** |

Per-area HIGH counts are as the verifiers reported them; lead adjudication moved one row to MED
(see the note under the HIGH table), so the adjudicated HIGH set is **11 distinct defects**.

Reading the totals: the engine's _mechanical_ core is in good shape — 13 HIGH rows (11 distinct after adjudication, § below) in 186 k lines, and five
of eight areas have **zero** HIGH. The HIGHs cluster in one place: **the seam between the engine and
the ported GUI scripts** (`w9-ui` 4 + `w9-guisc` 6), which is the same defect family the wave-8 report
opened. The single largest "still open" block is `w9-scriptable` (11 wave-7 findings re-confirmed as
still wrong in today's code).

## The HIGH findings (11 distinct after lead adjudication; 13 rows reported, `W9-UI-1` ≡ `W9-GUISC-1`)

Ordered by gameplay reachability. "Status" is as of `d24630be`.

| #   | id                                                   | area       | location                                                                                                          | oracle                                                                            | finding                                                                                                                                                                                                                                                                                                                                                     | status                                                                                                                                                                                                                                                                                                                                                            |
| --- | ---------------------------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **W9-UI-1** ≡ **W9-GUISC-1**                         | ui+guisc   | `boot.js:370–429` (registry), `:440–443` (resolver), `:3407`, `:4793`                                             | `Interface.cpp:733,742,758,776,788,808`; `Game.cpp:1444,1668`; `Actions.cpp:2305` | **GUI-script dispatch registry still incomplete** (wave-8 V1, still open): 46 of 79 modules registered; 33 unregistered, of which 16 are named targets of the engine's own dispatch; the alias layer is only `exact ‖ lowerFirst`, so 17 of 38 engine `runGUI` pairs and 54 of 64 `keymap.2da` rows resolved to `null` + WARNING                            | **partly fixed r1629** (`5b620086`: 46→60 keys, 14 modules added). Re-probed: 11/25 upstream pairs resolve; `PortraitWindow.UpdatePortraitWindow`, `ActionsWindow.UpdateActionsWindow`, `GUISTORE.OpenStoreWindow`, `TextScreen.StartTextScreen`, `GUIMA.*`, `PartyReform`, `Clock`, `GUIPR`, `GUISONGS`, `LUCommon.ApplyFeats` are live; **14 pairs still dead** |
| 2   | **W9-UI-2**                                          | ui         | `boot.js:5599–5660` (`runKeymapFunction`), `:5663`                                                                | `KeyMap.cpp:125–126`; `unhardcoded/shared/keymap.2da`                             | **Keymap rows never reach the script registry:** `runKeymapFunction` hard-codes 5 rows and hands the rest to a host hook; no path from a keymap row to `resolveGUIScriptFunction`, so 25 `ActionsWindow.*Pressed` rows plus `GUICommon.LocationPressed`/`ResolveKey`, `GUICommonWindows.HardPausePressed`, `MenuWindow.AIPress` cannot dispatch engine-side | open (host stand-in; rules 13/5)                                                                                                                                                                                                                                                                                                                                  |
| 3   | **W9-GUISC-3**                                       | guisc      | `GUIScripts/PortraitWindow.js` (no `updatePortraitWindow` at audit time)                                          | `Interface.cpp:733`; `PortraitWindow.py`                                          | EF_PORTRAIT (raised from 10+ sites) never repainted the HUD portraits; the pane was the host's                                                                                                                                                                                                                                                              | **fixed r1629** — `updatePortraitWindow` exists and resolves; `OpenPortraitWindow` still absent (MED)                                                                                                                                                                                                                                                             |
| 4   | **W9-GUISC-4** ≡ **W9-UI-3**                         | guisc+ui   | `ActionsWindow.js` (3 exports vs 93 upstream defs / 59 `Action*Pressed`); `GUIScript.js:1360–1420`                | `GUIScript.cpp:10509–10530,10563`; `ActionsWindow.py:378,1148`                    | `setActionIcon` installed neither `BindDictVariable("QuickSlotButton")`/`SecondLevelActionButton` nor `SetHotKey`, so bar customisation always hit slot 0, the quickspell slot computed `undefined - 3`, F1–F12 never fired                                                                                                                                 | **fixed r1629** (`d24630be`; verified `GUIScript.js:1302,1390,1432,1463,1752`). Residual: the folded 3-export `bindActionsWindow` architecture cannot be dispatched by upstream names — structural deviation (MED)                                                                                                                                                |
| 5   | **W9-GUISC-5**                                       | guisc      | `boot.js` dispatch of `EF_OPENSTORE`/`EF_TEXTSCREEN`/`EF_SHOWMAP`/`EF_CREATEMAZE`                                 | `Interface.cpp:758,776,808`; `Actions.cpp:5434,5896`; `Game.cpp:711`              | Forced store, chapter/dream text screens, ShowMap and GenerateMaze dispatched into unregistered/absent modules and did nothing                                                                                                                                                                                                                              | **3 of 4 fixed r1629** (GUISTORE, TextScreen, GUIMA now resolve); **`Maze` still has no port** → open                                                                                                                                                                                                                                                             |
| 6   | **W9-GUISC-6**                                       | guisc      | `Game.cpp:1668` party-overflow path                                                                               | `Game.cpp:1668`; `PartyReform.py`                                                 | The "party is full" reform prompt never appeared (`PartyReform.OpenReformPartyWindow` unresolved)                                                                                                                                                                                                                                                           | **fixed r1629** — resolves now                                                                                                                                                                                                                                                                                                                                    |
| 7   | **W9-GUISC-28** (alias class)                        | guisc      | `boot.js:440–443`                                                                                                 | `KeyMap.cpp:126` (`Toggle_AI → MenuWindow.AIPress`)                               | The single-character lowercase alias cannot bridge an acronym (`AIPress`→`aIPress` vs export `aiPress`) → the BG2:EE `A` key is dead even with the module registered; same class latent for `GetGUISpellButtonCount`/`GetACBonuses`                                                                                                                         | open                                                                                                                                                                                                                                                                                                                                                              |
| 8   | **W9-SCRIPTABLE-1**                                  | scriptable | `Actor.js:2902` (`isInvisibleTo: () => false`), consumers `:4225`, `:4427`, `:4437`; `GameScript/Matching.js:215` | `Actor.cpp:11482–11505,7283,7297,6261`                                            | **Invisibility/sanctuary/stealth are mechanically inert:** the real `isInvisibleTo` (port `:7466`) is never consulted by `getDefense` (attacker-invisible DEX strip, self-invisible **+4 AC**), `validTarget(GA_NO_HIDDEN)` or script matching — a stub default is used. Still open from wave 7 F2                                                          | open (verified at `d24630be`: no `isInvisibleTo:` supplier in `boot.js`)                                                                                                                                                                                                                                                                                          |
| 9   | **W9-EFFECTS-1**                                     | effects    | `Spell.js:407,447`                                                                                                | `Spell.cpp:126–127`                                                               | **No spell casting sound ever plays:** `playDirectional` is never installed by boot and its arg shape drops `SFXChannel::Casting`; `caster.castingSound` never set, `Movable.js:227` stop-path dead                                                                                                                                                         | open (verified at `d24630be`: no `playDirectional` in `boot.js`)                                                                                                                                                                                                                                                                                                  |
| 10  | **W9-GAMESCRIPT-1**                                  | gamescript | `Journal.js:33–47,97–112`; supplier `Game.js:200–203`                                                             | `Game.cpp:1068–1097`; `Interface.cpp:3040–3042`; `Actor.cpp:1570–1575`            | **Journal feedback is dead end-to-end:** `hasMiscFeedback`/`getString`/`getStringSound`/`emit` are constructor seams with silent defaults, `services.journalOptions` is spread but set nowhere, `emit` has no consumer → "Journal updated" text + sound never appear. The pinning test injects the seams itself, hiding it                                  | open (verified at `d24630be`: `journalOptions` only at `Game.js:201`, `GameScript.js:208,260`)                                                                                                                                                                                                                                                                    |
| 11  | **W9-UI-4** (reported HIGH→MED; kept for the record) | ui         | `boot.js:4131–4135`, `:5137–5160`                                                                                 | `Interface.cpp:737–744,774–778`; `GameControl.cpp:2176`                           | Host stand-ins for two engine dispatch mechanisms (`EF_OPENSTORE`→`storeEvents.onOpen` before `setEventFlag`; `ActionsWindow.UpdateActionsWindow`/`SelectionChanged`→`guiHooks`) plus a faked `getWindow("ACTWIN")` so the slice runs at all. The ported `GUISTORE` window chain stays unreachable while the diversion stands                               | open                                                                                                                                                                                                                                                                                                                                                              |

**Downgraded on lead review (kept for traceability):** _W9-GUISC-2_ — the "main-menu **Options**
dead-ends" half is an **accepted known issue** ([`known-issues.md:69`](../../verification/known-issues.md), StartOpt needs the
GUIOPT tree = future real-CHU-GUI milestone, and the refusal is the rule-12 log). The residual is real and
new: `GUIScripts/bg2/QuitGame.py` exists upstream and has no port, so `TextScreen.js:297`'s
`SetNextScript("QuitGame")` cannot resolve and the credits screen never quits → **MED**. This also corrects
`known-issues.md:69`, which states StartOpt is the only unregistered `SetNextScript` target in the tree.

**Net at `d24630be`: 8 of the 11 adjudicated HIGHs remain open** (`W9-UI-1` partly, `W9-UI-2`,
`W9-GUISC-5` residual `Maze`, `W9-GUISC-28`, `W9-SCRIPTABLE-1`, `W9-EFFECTS-1`, `W9-GAMESCRIPT-1` plus the
`GUISTORE`-reachability caveat of `W9-UI-4`); three were closed by the concurrent r1629 commits and
`W9-UI-1` is half-closed.

## The 45 MED findings (one line each)

**world (2)** — `W9-WORLD-1` elevation channel never populated (`<wedref>HT` heightmap unread,
`AREImporter.cpp:215–220,222–268`), so `getHeight` returns 0 everywhere and actors never draw at their
tile height (`Map.cpp:2282–2286`); `W9-WORLD-3` searchmap grid sized from `SR.bmp` instead of the WED
extent and missing the crop defaults (`AREImporter.cpp:222–227,241–268`) → wrong pathing extent +
traversability-cache size on areas with short bitmaps.

**scriptable (8)** — `-2` `hasPCStats`/`onPortraitRefresh` unwired → every portrait status icon
(DRUNK/FATIGUE/PROJIMAGE) dead, twice over, silently (`Actor.cpp:2607–2622,2884–2887`); `-3`
`updateAnimationID`/`checkPuppet` seams `null` → sex-change effects keep the wrong avatar, Mislead/Project
Image puppets lose their link (`Actor.cpp:2816–2825`); `-4` three 3ed bonus seams unprovided (IWD2-only,
silent); `-5` `realTime`/`ticks` frozen at 0 → the "fresh out of chargen" guard is permanently true and
**a PC's HP gains its CON bonus again each time the delayed-HP hack fires** (`Actor.cpp:2837–2840,2860`);
`-6` `third`/`pstflags` hard-coded `false` in `svc()` while `this.third` is correct → IWD2/PST branches
diverge (rule 15); `-7` `cureInvisibility`/`cureSanctuary` bypass `CheckImmunity` by using the in-queue
applier (`Interface.cpp:3679–3720`, `Actor.cpp:10922–10958`); `-8` `Highlightable.js:285,290,393` call the
_resref_ sound seam with defsound macro names → lock-pick/lock-pick-fail/disarm are **silent** plus a
misleading missing-resource WARNING (`Highlightable.cpp:198,202,306`); `-9` `Avatars.js` ships a second,
home-grown stance→resref law that is dead in the engine while `CharAnimations` has the real one
(`CharAnimations.cpp:1490–2503`) and `avatars.test.js` pins the fork.

**gamescript (3)** — `-2` `AddStoreItem`'s `while (n--)` with a negative `int0Parameter` never terminates
and grows `store.items` unboundedly (`Actions.cpp:7832`, rule 21); `-3` **87 optional-chained
`runtime.log?.()` failure logs** drop silently when a `ScriptRuntime` has no `log` (wave-7 #6, still open);
`-4` a truncated `.BCS` yields `responseSet: null` → unlogged `TypeError` out of `GameScript.update`
(`ParseBCS.cpp:191–206`, rule 12).

**effects (4)** — `-2` invented-and-unwired `displayDispelFeedback` seam loses the "Spell removed:
(school)" line (`EffectQueue.cpp:1673–1685`); `-3` `ScriptedAnimation.draw` mutates the caller's tint
where upstream takes `Color` **by value** → double-tinted multi-entry VEFs (`ScriptedAnimation.h:132`);
`-4` PARTY fan-out returns the last member's result where `EffectQueue.cpp:603` forces `FX_APPLIED` →
party-wide stacks truncate early; `-5` `unportedOpcodes` Set never cleared (wave-7 #8).

**ui (7)** — `-4` host stand-ins listed in HIGH #13; `-5` `GUIMA.openTravelWindow` unreachable _by
signature_ too (`boot.js:3417` only passes `direction`) so a registry-only fix still calls
`openTravelMapWindow(undefined)`; `-6` `GUICommon.OpenFloatMenuWindow` missing in a **registered** module
(`GameControl.cpp:2176`); `-7` `CHUImporter.js:232,252` unbounded `windowCount` loop (rule 21, corrupt
CHU → 2³² spins); `-8` `readResRef()`/`readPoint()` return `null` on stream error → contextless
`TypeError` with no file/offset (`CHUImporter.cpp:134–135`, rule 12); `-9` `TextContainer` dropped
upstream's `assert(exContent != content)` progress guard → data-dependent text-layout hang
(`TextContainer.cpp:576–592`); `-10` no `~WindowManager` equivalent — nothing runs
`CloseAllWindows+DestroyClosedWindows+Video.dispose` at teardown (`WindowManager.cpp:77–85`) → re-boot
leaks window buffers.

**services (6)** — `-1` `exists()` TypeID/array overload logs `'x.'` with no tried-extension list
(`ResourceManager.cpp:145–150`, wave-7 #10); `-2` the "empty directory" guard tests ≥1 entry while
upstream's `if (!++it)` refuses **0-or-1-entry** dirs, and the in-code justification is provably wrong
(`ResourceManager.cpp:86–92`, `VFS.cpp:684–689`); `-3` `PosixFile.openRW/openNew/close` fail (or drop a
whole buffered file) **without a log** when the host write hook is absent (rule 12 — the "saves did
nothing" class); `-4` `boot.js:2098–2104` `scriptTextQueue` is an unbounded promise chain with no
rejection handler — one throw permanently silences all later script/overhead text, plus 7 `.catch(()=>{})`
swallows; `-5` `SrcMgr.js:33–43` unvalidated `.src` count → `new Array(size)` + `while (size--)` with no EOF
bound (PST-only, rule 21); `-6` every game-override `addSource` passes `RM_SILENT` so upstream's
"Invalid path"/"Empty directory" warnings never appear (`Interface.cpp:211–224`, wave-6 W6-5, still open).

**plugins (1)** — `W9-PLUGINS-2` the ACM path abandons `SoundMgr::read_samples`' streaming contract
(`SoundMgr.h:27`, `ACMReader.cpp:81–103`) for a whole-file `decodeAcm` whose rule-21 cap still allows a
512 MB `Int16Array` + ~1 GB host `Float32Array` — past the rule-19 cap, with no deviation note.

**guisc (14)** — `-7` `GUIMA.OpenTravelWindow` dead (and a comment claiming "w8 V1: GUIMA is registered
now" is false at audit time); `-8` `Clock.UpdateClock` dead → a host-polled `makeDialRefresher` re-implements
the hour-changed law (rule 11); `-9` action-bar quickspell/`setQSpellBtn` deviations (missing battlesong
SELECTED branch, invented `usableMemoCount` instead of `Spellbook.HasSpellinfoSpell`/`GetUsableMemorizedSpells`);
`-10` `Game.enterGame` drops `MessageWindow.OnLoad` and hands it to the host (rule 13); `-11`
`Game.CheckKarachUpgrade` is PST-only upstream (port-added WARNING); `-12` boot hardcodes `maximumHP: true`
while the ported level-up law reads the `Maximum HP` var → two level-up paths disagree on HP (w8 V6);
`-13` `LUCommon.ApplyFeats` unported while `Actor.applyFeats` dispatches to it by name (IWD2 law missing);
`-14` `GUICommon.LocationPressed` unported → the `X` "where am I" key is dead; `-15`
`GUICommon.OpenFloatMenuWindow` unported (BG2 `HasFloatMenu = 0`, so planned-path); `-16` `Maze.js` and
`GUISPL.js` have no port at all; `-17` the host's 13-row `keymapHandlers` table + 5 inline boot cases
re-implement upstream's name dispatch (rule 13); `-18` `Interface::HandleEvents` EF_SELECTION/EF_ACTION
slices intercepted for the host and `getWindow("ACTWIN")` faked; `-19` gamepad Y/X toggles dispatch to
unregistered modules and have no host hook; `-28` acronym-alias class (see HIGH #8).

## LOW findings — 87, by theme

Full rows with cites are in the raw reports; the recurring families:

1. **Stale/overclaiming generated headers** (~20): 8-line modules carrying `Readiness: 100% (ported)` with
   no code (`GameScript/{Actions,Objects,Triggers}.js`, `plugins/ACMReader/{decoder,unpacker}.js`,
   `core/ResourceMgr.js`) — the ledger's own `notes` repeat the claim (§ ledger integrity L-3).
2. **Optional-chained service logs** (~90 call sites in GameScript alone): `log?.()`/`svc().x?.()` patterns
   that silently drop when a runtime is built without the hook (rule 12 family).
3. **Home-grown substitute mechanisms** (rule 11): `Avatars` stance law, `Clock` dial refresher, host
   keymap table, `setActionIcon`'s "preserve the button's place" comment, `Actor.die` service override,
   `Maze`-less areas, `Interface` selection interception.
4. **Missing pins** for gameplay-affecting modules: `appearance`/`polymorph`/`avatars` fork pins,
   `FontManager` **no-pin**, `OverHeadText`/`TileObject` indirect-only, `points`/`ResolveKey` unpinned,
   plus two `doesNotThrow`-only pins (`setLockedPalette([])`, `door.bumpBack()`).
5. **Rule-21 hardening on upstream-shared UB**: `SrcMgr` count, `CHUImporter` counts, `Animation`
   `fps>1000`/0-frame, `Scriptable.processActions`' `while (true)` without an iteration bound,
   `AddStoreItem`'s negative count, `ACMReader` 2²⁸ cap.
6. **Doc/dead-code debt**: `BucketPriorityQueue` per-call allocation (1–1.6 MB per path request, unrecorded
   in decisions), duplicate link registrations (10 names, first-wins), `PolymorphCache` dead type,
   `DialogMgr` with no consumer, six GameScript files with no manifest row, `smoverri.2da` override missing,
   `AreaAnimation` shared `Point`s where C++ copies by value, save-date format pushed into the host,
   `Map.getStepTime` four-level silent seam chain.

## Lead-side mechanical checks (independent of the verifiers)

| #   | check                                                                                                                                                                                     | result                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L-1 | **Engine purity** (rules 4/13/14): `document.`/`navigator.`/`innerHTML`/`getElementById`/`createElement`/`elementFromPoint`/`aria-` and `"node:…"` imports under `packages/engine/src/**` | **0 hits each — clean**                                                                                                                                                                                                                                                                                                                                                                                   |
| L-2 | **GUI dispatch census**: `resolveGUIScriptFunction` probed against all 799 upstream `GUIScripts/**/*.py` defs                                                                             | at `ed45edf4`: **131/799 = 16.4 %** resolve, 37 modules resolve zero; at `d24630be` after r1629: **181/799 = 22.7 %**, 26 modules zero. Scripts: `grb-tmp/w9-gui-name-census.mjs`                                                                                                                                                                                                                         |
| L-3 | **Literal engine dispatch sites** (`runGUI(Script)(...)` strings)                                                                                                                         | 8 distinct pairs, of which `GUIMA.OpenTravelWindow` (dead at audit time, **fixed r1629**) and `Maze.CustomizeArea` (**still dead**, module absent). `grb-tmp/w9-gui-dispatch-census.mjs`                                                                                                                                                                                                                  |
| L-4 | **Silent `catch` census** across all 521 files (block-body scan): 148 `catch` blocks, **55 with no log/throw**                                                                            | 41 of the 55 are host/platform-adapter paths (`apps/game/**`, `platform-web/**`, `scripts/**`) that rule 12 says must log through `mainLogger.event`/the injected `log` hook; engine hits are `GameData.js:233`, `MainLogger.js:103`, `boot.js` (7 `.catch(()=>{})`). `grb-tmp/w9-catchscan.mjs`                                                                                                          |
| L-5 | **Test-pin census**: every source file's basename searched across all 826 test files                                                                                                      | **89/521 source files are mentioned by no test** — of these, ~14 are gameplay-relevant (`GUIScripts/BGCommon.js`, `ImportGame.js`, `core/VarFile.js`, `core/EnumFlags.js`, `core/ResourceMgr.js`, `core/ServiceCache.js`, `core/Video/RgbaCanvas.js`, `plugins/GUIScript/Python*.js`, …); the rest are shaders/GLSL/worker entries/tooling. `grb-tmp/w9-nopin.txt`                                        |
| L-6 | **Ledger integrity** (`port-manifest{,.unverified,.done}.json`)                                                                                                                           | 492 entries / 215 distinct targets: **25 dangling targets** (incl. 10 pointing at the deleted `packages/core/src/formats/*`), **101 of 407 `done` entries list no test**, **38 entries' `notes` still cite the deleted `@grb/core`/`@grb/sim`**, **61 `done` entries carry `portPercent < 100`** (three at `0`: `GameControlDefs.h`, `GUIFactory.h`, `Slider.h`), **161 entries have no `target` at all** |
| L-7 | **Repo hygiene** (rule 16)                                                                                                                                                                | `scratch-textarea.js` is **committed at the repo root** (30 lines, header literally says "not committed") — the only root-level `.js`                                                                                                                                                                                                                                                                     |
| L-8 | **Test suite** (`npm test`, 1 GB cap, single process)                                                                                                                                     | at `ed45edf4`: **5240 passed, 0 failed, 214 skipped, 0 todo** (187 s); re-run at `d24630be` after the r1629 fixes: **5248 passed, 0 failed, 214 skipped** (218 s) — i.e. the concurrent fixes are green and added 8 pins. The 214 skips are data/platform-gated (the `GRB_TEST_DATA` demo-disc suites, rule 8's `npm run test:data` gate is not part of this audit).                                      |
| L-9 | **E2E**                                                                                                                                                                                   | not run — skipped by owner decision until full code parity (rule 8)                                                                                                                                                                                                                                                                                                                                       |

## Verified clean (stop re-auditing these)

- **Opcodes:** 354/354 BG2:EE-registered opcodes implemented (census built independently of
  `mechanics/magic/effects.md`, by joining `unhardcoded/bg2ee/effects.ids` to the three builders); 513 descriptors'
  `EFFECT_*` flag words bit-identical to upstream (0 diffs).
- **Script language:** 629/629 oracle action names and 426/426 trigger names resolve; **0/1045 flag
  mismatches** on `AF_BLOCKING`/`AF_INSTANT`/`AF_ALIVE`/`AF_CONTINUE`.
- **Data tables:** all **301** vendored unhardcoded tables byte-identical (0 missing/extra/mismatch);
  `ie_stats.js` 318/318 and `strrefs.js` 201/201 constants diff-clean.
- **Combat/actor core:** `luckyRoll`, `getToHit`, `getTHAbilityBonus`, `getDefense`, `damage`,
  `getHit`, `modifyWeaponDamage`, `performAttack` (incl. the upstream `& 0x64` concealment quirk),
  feats, morale, `refreshEffects` step order — branch-for-branch (see `W9-SCRIPTABLE-18`).
- **Spell casting:** casting-time law, casting glow, completion sound, broadcast channels,
  `LastTrigger` save/restore, `tickScripting`, `executeScript`, `clearActions` (`W9-SCRIPTABLE-19`).
- **World/travel/spawn:** `SpawnCreature`/`TriggerSpawn`/`UpdateSpawns`/rest-interrupt interplay,
  `MoveToNewArea` entrance resolution, `CalculateDistances` + first-seen-link, A*/Theta* core with
  upstream's bucket queue and fixup tables.
- **Format version gates vs real BG2:EE data** (62 575 resources read out of `chitin.key`): SPL 1648/1648
  `V1  `, ITM 2867/2867 V1, CRE 4735/4735 V1.0, EFF 559/559 V2.0, ARE `AREAV1.0`, WED `V1.3`, DLG `V1.0`,
  WMP `WMAPV1.0`, BAM `BAMCV1`/`V1`/`V2`, MOS `V1`/`V2`/`MOSCV1` — every gate the port enforces matches what ships.
- **Plumbing:** `RGBAColor`, `Cache`, `LRUCache` (1 GiB bound + eviction), `Timer`, `Calendar`,
  `PluginMgr`, `StringMgr`, `swab`, `EventMgr` dispatch law, `WindowManager` draw/cursor/tooltip chains,
  the rule-11 prefetch cache really is gone from the resource path.

## Prior-wave items re-confirmed still open (34)

`w9-scriptable` (11): wave-7 F2 (invisibility stub), F3 (`third` latch), F4 (`hasPCStats`/portraits),
F5 (`updateAnimationID`/`checkPuppet`), F6 (3ed bonuses), F7 (`CheckImmunity` bypass), F8
(`realTime`/`ticks`), F10 (walk-anim `?? 9`), F13 (`Date.now()` clock default), F14 (fps/0-frame guards),
plus wave-7's "no pin" note for `OverHeadText`.
`w9-ui` (6) / `w9-guisc` (8): the dispatch registry, the keymap channel, `MessageWindow.OnLoad`,
`maximumHP`, `EF_OPENSTORE` interception, CHU unbounded loops + null-resref TypeErrors, `TextContainer`
assert, `~WindowManager`, host selection/action-bar interception.
`w9-services` (3): wave-7 #10 (`exists()` log), wave-6 W6-5 (`RM_SILENT` overrides), wave-7's
"boot header still claims a prefetch cache".
`w9-effects` (2) / `w9-gamescript` (2) / `w9-plugins` (1) / `w9-world` (1): wave-7 #8 (`unportedOpcodes`
Set), wave-7 #19 (six GameScript files with no manifest row), wave-7 #6 (optional-chained logs),
wave-7 F-11 (`PROImporter.js:274` `catch {` discards the message), wave-7 W7-13 (AreaAnimation header).

## Limits of this wave (what is NOT verified)

- **No runtime evidence.** Nothing here was observed in a booted BG2:EE game; several findings are static
  inferences a live probe would settle in minutes (e.g. the HP-inflation path of `W9-SCRIPTABLE-5`, the
  silent lock-pick sounds of `W9-SCRIPTABLE-8`).
- **Deep-but-sampled files** (each verifier states its own depth): `Actor.js` (11 036 lines) — combat/stat
  core diffed branch-by-branch, but drawing/`tryToHide`/modal/resurrect/`useItem` tails sampled;
  `CharAnimations` — `getAnimation` diffed, the 18 `add*Suffix` builders not; `boot.js` (6 415 lines) —
  the plumbing path read closely, the ~3 500 opcode/actor/GUI wiring lines between 2100 and 4950 not;
  `Interface.js` (4 316), `Map.js` (3 276), `Game.js` (2 057), `Inventory.js` (2 020) — named laws diffed.
- **Platform-only surfaces with no headless pin** are recorded as unverifiable rather than cleared:
  BIK/MVE/VLC playback, WebGL/Pixi/Worker paths, `SDLAudio`/`OpenALAudio` (8-line stubs whose laws now
  live in `boot.js:1560–1680`, outside the plugin scope).
- **IWD2/PST branches** were checked only for "is the latch wired", never for numeric correctness (the
  target is BG2:EE).

## Proposed fix order (next rounds)

1. **Close the GUI dispatch seam properly** (not module-by-module patchwork): make `runKeymapFunction`
   resolve through the registry, keep a startup test that string-walks every `runGUI(…)` literal _and_
   every `keymap.2da` row against the resolver, and register the remaining 26 modules — this single change
   closes HIGH #1, #2, #8 and MED `-7`, `-14`, `-17`, `-18`, `-19`.
2. **Wire the three dead seams** that each cost a whole mechanic: `isInvisibleTo` (HIGH #9),
   `playDirectional` (HIGH #10), `journalOptions` (HIGH #11) — each is a one-line default plus a pin that
   does **not** inject the seam (the reason all three survived: the tests inject what boot never supplies).
3. **Port `Maze`, `StartOpt`, `QuitGame`, `GUICommon.{LocationPressed,OpenFloatMenuWindow}`** and
   `LUCommon.ApplyFeats` (HIGH #5 residual, #7, MEDs).
4. **Rule-12 sweep**: the 55 unlogged `catch` blocks, the 87 optional-chained logs, `PosixFile` write
   failures, `ResourceManager.exists()` message (all `open` ledger rows).
5. **Rule-21 sweep**: `SrcMgr`, `CHUImporter`, `AddStoreItem`, `processActions`, `Animation`, ACM whole-file.
6. **Ledger repair** (§ L-6) — dangling `packages/core/*` targets, 101 test-less `done` rows, 38 stale
   `@grb/core` notes, 61 `done` rows under 100 %, 161 targetless rows; plus delete the committed
   `scratch-textarea.js` (L-7).
7. **Structural deviations to document or reverse** (rule 1/11): the folded `bindX` GUI-script
   architecture (3 exports for a 93-definition module), the `Avatars` duplicated stance law, the host
   keymap/selection/action-bar stand-ins.
