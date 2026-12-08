# Found issues — game-logic verification ledger

Every discrepancy found while verifying the ported game logic against the GemRB
oracle (`_blobs_/gemrb-master/gemrb/`) is recorded here in the same session, with a
UTC timestamp and a fix status. Fixed/disproven rows move to
[`found-issues-archive.md`](found-issues-archive.md). See AGENTS.md rule 18.

Status vocabulary: `open` (verified divergence, not yet fixed) · `disproven` ·
`fixed <round/commit>` (moved to the archive on fix). Wave 1 (combat/trading/
thieving/scripts/party, 2026-11-30 morning) is fully fixed — see the archive.

## 2026-12-08T05:40Z · r2125 — the classic gate is green, and LB-1 closes on measurement (FA-90)

| Id    | Severity | Port location                                              | Oracle                                                                                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status |
| ----- | -------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| FA-90 | P4       | `port-manifest.json` → `plugins/IWDOpcodes/IWDOpcodes.cpp` | n/a — `scripts/port-depth.mjs` (the measured `depthPercent`) vs the ledger's hand `portPercent` | **One partial file claims less than it measurably has.** The invariant is `portPercent ≥ depthPercent`: the hand number is a completeness claim, the measured one is how much of upstream's body depth the port reproduces, so measured-beyond-claimed means the hand number is stale. Across the 25 partial files that carry both numbers, `IWDOpcodes.cpp` is the only violation — **50.0 vs a measured 50.8** — and its census backs the measurement up: all **113** rows resolve, no stubs, and the shallow bodies are the IWD2 skill modifiers, whose upstream form is a one-line stat read. **Fix:** `portPercent: 50 → 51` on the next `npm run port:ledger` run; left open because this round did not own `port-manifest.json` (the same handoff as UAL-1's refresh, r2124). | `open` |

## 2026-12-08T03:12Z · r2118 — rule 8 gets a floor (FA-89)

| Id    | Severity | Port location                                                                                         | Oracle                                                                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status                 |
| ----- | -------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| FA-89 | —        | verified clean: every `packages/engine/src/**` module with a code body; `scripts/check-test-pins.mjs` | n/a — AGENTS.md rule 8 ("every ported piece gets a unit test", owner principle round 275) | **The rule-8 floor holds: no engine module with a code body is unloaded by the suite.** A static import graph built from all **1 213** `*.test.js` files reaches **452 of the 505** engine modules. The 53 not reached are exactly the **53 comment-only counterparts** — ledger `replaced`/`seam` navigation modules (`core/Callback.js` for `std::function`, `core/GameScript/Actions.js`, `plugins/FXOpcodes/FXOpcodes.js` whose body moved to `handlers.js`) — so `reached + counterpart = modules` with no third bucket, and no code is hiding in the exempt set (emptiness is measured with a comment-and-blank stripper, not assumed). New guard `scripts/check-test-pins.mjs` (in `npm run check`) pins it: it walks the graph from every test, exempts a module only when its body is empty, and reports an unloaded code-bearing module with its line count. Non-vacuity floors 500 modules / 1 100 tests / 440 reached; a missing engine tree throws instead of scoring zero. Loading is _not_ asserting — this is the floor rule 8 was missing, stated as such in the header. Mutation-checked by dropping a 3-line `__mutation-unpinned.js` into `packages/engine/src/core`, which fails it naming the file. | `verified clean r2118` |

## 2026-12-08T02:58Z · r2117 — license hygiene gets a checker (FA-88)

| Id    | Severity | Port location                                         | Oracle                                                                         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ----- | -------- | ----------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-88 | low      | `scripts/check-license-headers.mjs`; 104 source files | n/a — AGENTS.md rule 2 ("GPL-2.0-or-later everywhere"); SPDX identifier syntax | **83 source files carried no license line and 21 more had it glued to the tail of a prose line.** The gap is structural, not a typo: `port-files.mjs:105` seeds the identifier when it _creates_ a mirror and `:190` preserves one that already exists, but nothing repaired a file that had none — so a module created by hand (or a vendored table, or anything in `_archive_/`) stayed headerless permanently, and 83 had. The other 21 are the visible trace of a tool that appended the identifier without a leading newline: their last prose sentence runs straight into `SPDX-License-Identifier: GPL-2.0-or-later`, which no SPDX parser reads as a header. Both are fixed (identifier inserted, glued lines split back into prose + header) and now enforced: `scripts/check-license-headers.mjs` walks every `.js`/`.mjs` outside the data/vendor/throwaway trees (`_archive_/` included — committed GPL code) and requires `GPL-2.0-or-later` within the first 120 lines, with a 1 900-file non-vacuity floor and no allowlist. Pinned by `check-license-headers.test.js` (8 cases: accepted placements, missing, truncated, wrong, glued, skip trees, broken walk) and wired into `npm run check`. | `fixed r2117` |

## 2026-12-08T02:34Z · r2116 — the known-issues contract becomes a test

| Id    | Severity | Port location                                                      | Oracle                                                                                                     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Status                 |
| ----- | -------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| FA-87 | —        | verified clean (one doc gap): `known-issues.md`; `boot.js` logging | `Logging.cpp:98–118`; the `known-issues.md` contract "if a log line matches an entry here, it is accepted" | **The doc's promise now has a check.** A real BG2:EE campaign-template boot prints **61 log lines, 25 of them warning/error**, and 24 matched an accepted family. The 25th — `Core: No Video Driver Available (headless harness).` — was the accepted _audio_ line's unlisted twin (the r1625 pair) and is now a row in the Platform/host section. Pinned by `r2116-known-log-lines.test.js`: it boots the real install, rebuilds each message from the logger's `(owner, "{}", message)` contract, requires every warning/error to match an accepted family, requires **every family to still appear** (a fixed code path must drop its row), and requires each family's text to still be present in `known-issues.md`. Mutation-checked by adding a `Core r2116 mutation line` warning to boot, which fails it naming the line. | `verified clean r2116` |

## 2026-12-08T02:29Z · r2115 — rule 14 goes to zero warnings, rule 21 gets a census

| Id    | Severity | Port location                                                                | Oracle                                                                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status                 |
| ----- | -------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| FA-86 | —        | verified clean (no port change): `packages/engine/src/**` prose; loop census | rule 14 (engine knows nothing about the host); rule 21 (bounded loops) | **Verified clean, twice over.** (a) `scripts/engine-purity.mjs` had carried two rule-14 warnings since r2108 — `boot.js`'s PlaySound comment said "the browser has no SDL mixer" and `Console.js`'s evaluator doc said "a browser CSP that refuses `new Function`". Both now say "the host", and the checker reports **0 errors, 0 host-vocabulary warnings in 505 engine files** — the engine tree's prose is host-free for the first time since the console landed. (b) A rule-21 census found **19 unconditional loops** (`while (true)` / `for (;;)` with a block body) across the engine, the platform packages and the host, and every one leaves through a data-driven `break`/`return`/`throw` — a `readLine` at EOF, an index past the end, the `MAX_ACTIONS_PER_TICK` budget in `Scriptable.ProcessActions`, the one-shot PVRZ decompress retry. No loop is bounded by an invented counter and none relies on wrap-around; pinned by `r2115-bounded-loops.test.js` (non-vacuity floor 15, empty shrink-only allowlist, stale-entry check; mutation-checked with a scratch `while (true) { i++; }` file, which fails it). | `verified clean r2115` |

## 2026-12-08T02:25Z · r2114 — the rule-12 census: 145 catches, one silent EACCES

| Id    | Severity | Port location                                                   | Oracle                                                     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status        |
| ----- | -------- | --------------------------------------------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-85 | P3       | `packages/platform-node/src/filesystem.js` `userProfilePath ()` | `VFS.cpp:523–560` (UserProfilePath probes four candidates) | The per-OS documents-folder probe caught _every_ `statSync` failure and returned `false`, so an `EACCES`/`EIO` on the profile path was indistinguishable from "this folder does not exist" — the VFS then silently fell back to the next candidate and the EE `characters/`, `portraits/`, `sounds/`, `override/` folders never appeared in the save path. Rule 12: the catch names the folder and the errno now (debug level — the loader already logs which profile it settled on). Found by the r2114 rule-12 census, which is pinned: `r2114-rule12-catches.test.js` scans every non-test `.js` under `packages/engine/src`, `apps/game`, `packages/platform-node` and `packages/platform-web`, and fails on a `catch` that neither logs, refuses nor rethrows (145 blocks, 5 deliberate silences in a shrink-only allowlist; mutation-checked by silencing a `GameData` log). | `fixed r2114` |

## 2026-12-08T02:17Z · r2113 — the live CHU audit was binding the hook bag; the PLT/alias noise is upstream's

| Id    | Severity | Port location                                                           | Oracle                                                                                                                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status                 |
| ----- | -------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| FA-83 | P2       | `tools/chu-live.mjs:164` (`const svc = engine.guiHooks.windowServices`) | port harness (no upstream cite); `apps/game/gui-window.js:594`, `:602`                                                 | The live CHU panel audit bound the **raw hook bag** as the script bag — the same FA-81 shape, in the tool this time. It stayed green while the host duplicated 24 facade bindings and broke as soon as r2111 deleted the camelCase `getFont` forward: `inventory FAILED: svc.getFont is not a function` (GUIINV.js:109, :229), so the one panel that renders the paperdoll and the encumbrance numbers was silently outside the audit. The tool now builds `{ ...engine.guiScriptSvc (), ...engine.guiHooks.windowServices }`, the bag production hands the scripts, and all seven panels audit: inventory 75 controls/18 clicked, records 45/39, journal 13/13, mage 53/53, priest 51/51, map 6/6, options 12/6, `EXIT=0`.                                                                                                                                                                                                                                                                                                                          | `fixed r2113`          |
| FA-84 | P3       | `plugins/PLTImporter/PLTImporter.js:39`; `core/GUI/View.js:1001`        | `PLTImporter.cpp:25–28`; `BAMImporter.cpp:24`; `GUIScript.cpp:3432–3499`; `View.cpp:937–946`; `ScriptEngine.cpp:13–27` | **Verified clean (data shape + rule-12 additions).** A BG2:EE campaign load prints four `PLT plt:<ref> could not be loaded: Invalid PLT header` lines (`CEFF1INV`, `CEFF2INV`, `CEMF3INV`, `CEFF3INV` — the `pdolls.2da` set). Probed: `data/PaperDol.bif` stores those entries as `BAMCV1  ` streams (1076 bytes) while `data/GUIIcon.bif` holds the real `BAM V1` elsewhere, and `BAMCV1` is decompressed **only** by `BAMImporter` — `PLTImporter` has no compressed branch, so a GemRB that resolves the stream refuses it too (this install's own `GemRB.log` shows its VFS not resolving the ref at all). Nothing is lost: `Button_SetPLT` falls through to the paperdoll BAM with the palette colours (`:3474–3479`), the branch both engines take. The two alias lines (`Alias PORTWIN 0 refused…`, `Window alias GUIINV 3 registered over an existing alias`) are the rule-12 face of `ScriptEngine`'s duplicate-ref refusal, which upstream performs silently. Both families are now recorded in `known-issues.md` so they are not re-dug. | `verified clean r2113` |

## 2026-12-08T02:20Z · r2112 — verification round: a clean boot, a green classic gate, and the lessons refresh

| Id    | Severity | Port location                   | Oracle                                                                                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Status                 |
| ----- | -------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| FA-82 | —        | verified clean (no port change) | `GameScript.cpp:1610–1615` (`SetupOverrideActions`), `:1443` (action assign), `Actions.cpp` (no `followpath`) | **Verified clean, twice over.** (a) A BG2:EE boot prints exactly four script-table setup diagnostics — `Couldn't assign function to action: 37 followpath`, `… override action: 93 leaveareaname`, `… 399 applyspellpointres` (twice) — and all four are upstream's own behaviour: `Actions.cpp` binds none of the three, so GemRB's `SetupOverrideActions` produces the same line (`:1610–1615`) and `SetupActions` the same `followpath` miss; each is already an accepted entry in `known-issues.md:31` and `:34`. Probe: `grb-tmp/r2112-boot-warnings.mjs` (61 log lines at campaign load, 4 matches, 0 unexpected). (b) The classic-data gate is green after the r2109–r2111 binding work — `npm run test:data`: **8294 passed, 0 failed, 0 skipped** — so the `getCurrentArea ()` accessor fix, the journal allocator and the five-name host bag hold on classic BG2 data as well as on EE. | `verified clean r2112` |

## 2026-12-08T02:05Z · r2111 — the last nineteen duplicates go; a harness that bound the hook bag

| Id    | Severity | Port location                                                                            | Oracle                                                                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status        |
| ----- | -------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-81 | P3       | `packages/engine/test/gui-dualclass.test.js` (`const svc = eng.guiHooks.windowServices`) | port harness (no upstream cite): `apps/game/gui-window.js:594`, `:602` | The dual-class chain bound the **raw** `guiHooks.windowServices` bag as if it were a script bag. Production scripts get `{ ...eng.guiScriptSvc (), ...hostWindowServices }` (and the same for `hudServices`); the hook bag carries only what the host injects. It worked while the host duplicated 24 facade bindings (r2109 census) and failed the moment r2111 deleted the camelCase `getVar`/`setVar`/`canLevelUp` forwards: "skills owns the modal focus after proficiencies close" got window 5 instead of 7, because a script read `svc.getVar` off a bag with no facade under it. The test builds the production bag now. Lesson (rule 17): a harness must model the shape production hands the scripts, or it pins its own gap. | `fixed r2111` |

## 2026-12-08T01:40Z · r2110 — ten bindings read the area resref as the map

| Id    | Severity | Port location                                                                                                                                                              | Oracle                                                                                                                                              | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Status        |
| ----- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-78 | P2       | `GUIScript.js` (10 binding sites: findInfoPoint, SetGlobal, RevealArea, ExploreArea, StealFailed, SetMapDoor, SetMapnote, SetMapAnimation, ApplySpell, LoadRighthandStore) | `Game.h:266` (`ResRef CurrentArea`) vs `Game::GetCurrentArea ()`; port cites `GUIScript.cpp:9842–9864` (`GET_MAP ()`), `:10042–10054`, `:4870–4895` | `Game::CurrentArea` is the area **resref**; upstream's `GET_MAP ()` is `GetCurrentArea ()` — the `Map`. Ten bindings read `gs.game?.currentArea` as if it were the map, so under a real game each failed its `?.` guard and refused ("no map", "no sender for MYAREA", an empty info-point scan, a missed store owner). They only appeared to work because `apps/game`'s bag carried inline copies of `RevealArea`/`SetMapnote` (deleted in r2109/r2110), which is the host stand-in rule 13 forbids. They call `getCurrentArea ()` now. Discovered when the host copies were removed: `hud-entergame.test.js`'s BG2:EE map-note editor went `0 !== 1` and green only after the fix. Pins: `hud-entergame.test.js`, `r1720-python-bindings-gui.test.js` (its fakes had pinned the wrong accessor — `currentArea` stays a string and `getCurrentArea ()` is added), `r2089-applyspell-binding.test.js` APPLY-3. | `fixed r2110` |
| FA-79 | P2       | `GUIScript.js` `PY_BINDINGS.SetJournalEntry`                                                                                                                               | `GUIScript.cpp:5066–5121` (`:5104–5108` `core->UpdateString`), `:5525–5534`                                                                         | Upstream allocates new journal text (`GetNextStrRef ()` + `UpdateString`); the port's binding spread its arguments straight into `setJournalEntry`, whose text branch needs the allocator callback and otherwise logs "no string table for new text" and returns. Any bag whose `SetJournalEntry` was the binding — the engine facade, every headless run — therefore dropped the note the journal editor stores (`bg2/GUIJRNL.py:118–122`); the browser only worked because the host bag carried a member that called the module seam (r2109 removed it and the failure appeared). The binding threads `gs.createString (INVALID, text)` (the facade's `Interface::UpdateString`) as the allocator. Pin: `r2110-journal-binding.test.js` (allocated ref stored, chapter-global/delete paths, and the logged refusal when a facade has no allocator).                                                          | `fixed r2110` |
| FA-80 | P3       | `GUIScript.js` `PY_BINDINGS.LoadRighthandStore`                                                                                                                            | `GUIScript.cpp:6677–6692`                                                                                                                           | Upstream loads the store named by the **argument** and saves the replaced one to cache. The port ignored its argument and read `TextScreen` off `gs.game.currentArea` — a string — so the lookup always missed and the right-hand store never changed. It takes the resref now and saves the replaced store through `gameData.saveStore`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `fixed r2110` |

## 2026-12-08T01:23Z · r2109 — the host bags shadowed the facade; the journal six do not

| Id    | Severity | Port location                                                                   | Oracle                                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status        |
| ----- | -------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-76 | P3       | `apps/game/gui-window.js` `hostWindowServices` / `hudServices`; `boot.js` `svc` | `GUIScript.cpp:12992` (`METHOD(SetJournalEntry…)`), `:4985–5105` | The GUI-script bags are `{ ...eng.guiScriptSvc(), ...host }`, so any host member whose name the facade or `PY_BINDINGS` also carries **replaces** the engine's law for every script bound with that bag — the defect shape r2097 fixed for `executeString`. A static census (`apps/game/host-facade-shadow.test.js` parses the three sources) found 32 such names; four were pure forwards to the very call the facade already makes (`gamePreview` → `manager.getScreenshotPreview (eng.video)`, `updateVolume` → `eng.guiScriptSvc().updateVolume`, `getSaveGames` → `eng.getSaveGames ()`, `setGUIFlags` → `eng.game.setControlStatus`), so the host member is deleted and the facade's own binding is the one scripts see. The remaining 28 are the queue, pinned in the test's shrink-only `SHADOWED` list. | `fixed r2109` |
| FA-77 | P3       | `apps/game/gui-window.js` `hudServices` journal members                         | `bg2/GUIJRNL.py:118–122`, `:179–260`; `GUIScript.cpp:12992`      | **Disproven** — the same census briefly treated the six journal names (`GetJournalSize`, `GetJournalEntry`, `SetJournalEntry`, `updateJournalNote`, and `GetGameVar`/`SetGlobal` beside them) as redundant forwards and deleted them, which broke `hud-entergame.test.js:816`: the journal editor's stored entry disappeared (actual 2, expected 3). They are **not** plain forwards — they read through `eng.guiScript` (the module façade, not `guiScriptSvc ()`) and carry the window-refresh behaviour that keeps the journal page in step with `SetJournalEntry`. They stay on the host bag and in `SHADOWED`; anyone re-running this census must read a candidate's body before removing it, not just its name.                                                                                            | `disproven`   |

## 2026-12-08 · r2108 — the console could not evaluate, and the magnifier had no binding

| Id    | Severity | Port location                                                        | Oracle                                            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Status        |
| ----- | -------- | -------------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-74 | P2       | `GUIScripts/Console.js` `exec`; `boot.js` facade                     | `Console.py:77–117` (`:85–96`, `:97`)             | `Exec` is upstream `eval (cmd, globals(), locals0)` with `sys.stdout` captured into the window; the port read `svc.evalConsoleCommand`, which no bag supplies, so every typed line was logged and dropped — the debug console did nothing. `GUIScripts/Console.js` owns `evaluateConsoleCommand (cmd, scope, write)` now (one function built from the line, `consoleScope` shorthands plus `print` as its parameters, the value returned), the facade binds it, and `exec` prefers a host-installed evaluator of the same shape for hosts that refuse `new Function`. Pin: `gui-console-window.test.js` (`1 + 1` evaluates, `print` captures, a syntax error reaches the window). | `fixed r2108` |
| FA-75 | P3       | `GUIScripts/PortraitWindow.js` `bindRevealDetails`; `boot.js` facade | (port addition — GemRB wires no BG2:EE magnifier) | The BG2:EE portrait pane's magnifier is a marked port addition whose behaviour lives on `GameControl.toggleRevealDetails`; the script asked `svc.toggleRevealDetails`, which the facade did not carry, so the control did nothing. The facade exposes it with a logged ERROR when the game control has no toggle. Pin: the census test's empty allowlist plus the facade-binding case.                                                                                                                                                                                                                                                                                            | `fixed r2108` |

## 2026-12-08 · r2107 — the store's tab dispatch written onto the host's service bag

| Id    | Severity | Port location                                                   | Oracle                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status        |
| ----- | -------- | --------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-73 | P3       | `GUIScripts/GUISTORE.js` (`openStoreWindow`, `bindStoreFooter`) | `GUISTORE.py:68–104`, `:172–180` | Upstream's footer tabs are module functions (`OpenBuySellWindow`, `OpenIdentifyWindow`, …). The port had the dispatch right but as a **closure inside `openStoreWindow`**, assigned onto the service bag (`svc.openService = openService`) so the footer binder could reach it — which also wrote the closure onto the host's shared `windowServices` for the rest of the session. `openStoreService(tab, svc)` and `changeStoreView` are module level now over the module's `storeTab`/`storeWindow` globals, the footer calls the module function with its own bag, and the bag is never mutated. Pin: `gui-inventory.test.js` drives the footer's steal tab and asserts the pane it loads (`GUISTORE:6`), plus the store suites. | `fixed r2107` |

## 2026-12-08 · r2106 — the IWD2 spell-book blocks, and a load flag the host always set

| Id    | Severity | Port location                                                                      | Oracle                                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status        |
| ----- | -------- | ---------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-71 | P2       | `GUIScripts/iwd2/CharOverview.js` `updateOverview`                                 | `iwd2/CharOverview.py:234–252` (`:235`, `:240`) | Upstream imports the `Spellbook` module and calls `Spellbook.GetKnownSpells (MyChar, bt)`; the port read an invented `svc.Spellbook_GetKnownSpells`, which nothing binds, so all eight IWD2 spell-book blocks (bard, cleric, druid, paladin, ranger, sorcerer, wizard, domain) rendered nothing on the character overview. It calls the engine's `getKnownSpells` (the `Spellbook.py:75–91` port) now. Pin: `r1975-iwd2-charoverview.test.js`.                                                                                            | `fixed r2106` |
| FA-72 | P3       | `GUIScripts/GUILOAD.js` `openLoadWindow`; `apps/game/gui-window.js` `openLoadList` | `GUILOAD.py:133–137`                            | "Does loading replace the session?" is upstream's `GemRB.GetView ("GC")` probe — the same one `LoadGamePress` uses to decide whether to show the abandon confirmation. The port took a host `loadReplacesSession` boolean and `apps/game` passed `true` unconditionally, so the pending-load UI state ran even from the main menu, where no `GC` view exists. `openLoadWindow` derives the flag from the view itself; the host member is deleted. Pins: `r2003-iwd2-guiload.test.js`, `r2031-pst-guiload.test.js`, `gui-options.test.js`. | `fixed r2106` |

## 2026-12-08 · r2105 — the console history path and the ini text lived on host bags

| Id    | Severity | Port location                                                                                                | Oracle                                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status        |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-70 | P3       | `GUIScripts/GUIOPTExtra.js`, `GUIScripts/Console.js` `consoleServices`; `boot.js`; `apps/game/gui-window.js` | `GUIOPTExtra.py:110–113`; `Console.cpp:142,152`; `Interface.h:350` | Both values are `core->` state, but the port carried them on host bags: `getIniText` was defined on the boot API and re-exposed by `apps/game`'s `windowServices`, and `gamePath` was forwarded by `consoleServices()` from an `svc` member no facade defined. A bag without the hand-wiring (the engine facade included) therefore read nothing: the console's history path fell back to `"."` and the "Hidden options" pane had no ini text at all. `boot.js` now owns one `readIniText` (engine stream, then the mounted install, `windows-1252`) bound on the facade and shared with the boot API, and the facade carries `gamePath = config.GamePath` (the empty mount root — the platform filesystem is already rooted at the install, which resolves the history file where upstream's `<GamePath>/gemrb_console.txt` lands). The host member is deleted. Pin: `r2066-svc-names.test.js`'s console/ini case on real BG2:EE data. | `fixed r2105` |

## 2026-12-08 · r2104 — CharGen6's overview step asked the bag for a function it had already imported

| Id    | Severity | Port location                                                                              | Oracle                                                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ----- | -------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-69 | P3       | `GUIScripts/CharGen6.js` `openCharGenSkillsOverview`, `onLoad`; `apps/game/random-hero.js` | `CharGen6.py:16–97` (`:97`); `CharGenCommon.py:27–231` | `CharGen6.py:97` ends in `return DisplayOverview ()`, the `CharGenCommon` module function, which `CharGen6.js` already imports — but its body read `svc.displayOverview(6)` and `onLoad` authored that member (`{ ...svc, displayOverview: () => null }` in the host's random-hero flow). Any bag that did not invent the name, the engine facade included, got `undefined` back from the chargen step, and the host stub stood in for the engine seam to suppress the overview (rule 13). The body calls the imported function now; the picks/rebuild half is exported as `resetCharGenSkillPicks(pc, svc)` and the host generator calls that. Pin: `gui-chargen-skills-overview.test.js` observes the step through the window `DisplayOverview` loads and the `Step` var it publishes; `gui-chargen-overview.test.js` keeps driving the overview itself against the real CHU. | `fixed r2104` |

## 2026-12-08 · r2103 — world-map travel asked for a name nobody defines, behind a dead binding

| Id    | Severity | Port location                                                                                                                        | Oracle                                                                                                     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Status        |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-68 | P1       | `GUIScripts/GUIMACommon.js` `moveToNewArea`; `plugins/GUIScript/GUIScript.js` `CreateMovement`; `boot.js`; `apps/game/gui-window.js` | `GUIMACommon.py:12–57` (`:34`); `GUIScript.cpp:2773–2789`; `Map.cpp:258–354`, `:263`; `Game.js:216`/`:457` | The script read `svc.createMovement`; no facade defines that camelCase name. It went unnoticed because the two bags that reach the module differ: the host's map page binds `windowServices`, which carried a stand-in member calling `eng.createMovement` (so the authored GUIWMAP click worked), while boot's `RunFunction("GUIMA", "OpenTravelWindow", d)` passes the plain facade — that travel pane logged "no CreateMovement seam" and refused every destination. The real binding was dead too: it read `gs.game?.currentArea`, the area-name **string** (`Game.js:216`), where `Game::GetCurrentArea()` is the Map accessor, so every call answered `scriptError("CreateMovement", "no map")`. The law is one module-level function now (feature-selected `CT_WHOLE`/`CT_GO_CLOSER`, `GetCurrentArea()`, the asynchronous `game.services.prepareArea` platform seam with each refusal logged), bound as `CreateMovement`; boot's helper delegates to it and the host's stand-in is deleted. Pin: `gui-guima.test.js` — the harness bag carries the binding name, the no-seam path still logs and stops, the promise branch still defers travel feedback, and the real BG2:EE case travels through the binding with asynchronous ARE preparation. | `fixed r2103` |

## 2026-12-07 · r2102 — the quick-weapon law in the wrong layer, and the two rules it lost

| Id    | Severity | Port location                                                                                 | Oracle                                                                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status        |
| ----- | -------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| FA-67 | P2       | `plugins/GUIScript/GUIScript.js` `pressQuickWeapon`; `GUIScripts/ActionsWindow.js`; `boot.js` | `ActionsWindow.py:232`, `:299–302`, `:549–567`; `GUIScript.cpp:3205–3221`, `:10939–10984` | `ActionQWeaponPressed (which, reset = True)` is a **module function** in `ActionsWindow.py`, but the port kept the law in the plugin layer and reached it through a boot host service plus a host member. The copy had drifted from upstream in three ways: it recomputed the current set from `inventory.getEquippedSlot()` + `QuickWeaponSlots.indexOf` instead of `GemRB.GetEquippedQuickSlot (pc, 1)` (`:552`); it ignored the IWD2 `reset` clamp (`:554–556`), so IWD2's main bar could request a set other than the one it presents; and the magic-slot test compared inventory slots instead of upstream's `qs == 38` slot-table row (`:558–559`). The law is back in `ActionsWindow.js` as `actionQWeaponPressed(svc, pc, which, reset = true)` (module level, binding surface passed in — pins without a CHU window), the plugin function and both host seams are deleted, and the magic row now comes from the game's slot table (rule 15; identical on BG2). Two supporting divergences fixed: boot's `GameControlSetTargetMode` dropped the `mode & GA_ACTION` bits from `targetTypes` and ignored the optional filter argument (`GUIScript.cpp:3205–3221`), and the facade carried no `displaymsg`, so a bag-bound `svc.SetEquippedQuickSlot (pc, …)` threw before printing the curse refusal. Pins: `quickslot.test.js` (real BG2 demo data: cursed refusal with the HC string, equip, attack arm with the exact filter word, next press clears), `r1652-wave10-guisc.test.js` (the keymap press still equips set 2 through the real binding). | `fixed r2102` |

## 2026-12-07 · r2101 — the store's transaction bag, and the three lines CloseStoreWindow never ran

| Id    | Severity | Port location                                                                                                                      | Oracle                                                                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status        |
| ----- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-66 | P2       | `GUISTORE.js` (seven pane binders, `openStoreWindow`, `closeStoreWindow`); `boot.js` `openStoreSession`; `apps/game/gui-window.js` | `GUISTORE.py:166–260`, `:111–142`, `:195`; `GUIScript.cpp:7062–7075`; `Interface.cpp:773–776` | The store module's state is **module globals** upstream (`Store`, `Bag`, `inventory_slots`) and `OpenStoreWindow()` takes no arguments; the port threaded a host `session` bag through every pane instead (seven binders read it — three destructured it first, which is why the census saw only four), plus `tab`/`storeRef`, and stood in for two bindings with `leaveStore(ref)`/`reopenInventory()`. Consequences: with no host bag nothing opened at all, the pane was chosen by a host argument instead of `store_buttons[0]`, and `CloseStoreWindow` skipped upstream's `GemRB.LeaveStore ()` (the core store stayed current, so the _next_ store's stock was the previous one's) plus `SetSelectionChangeHandler(None)` and `CloseTopWindow()`. The session is now bound where the engine creates it (`bindStoreSession`), the panes read it (logged ERROR when unbound), and the close path is upstream's body. Pins: the store suites listed in the audit report, including real BG2:EE open/bag/leave flows. | `fixed r2101` |

## 2026-12-07 · r2100 — the IWD2 race lookup that read a facade member nobody defined

| Id    | Severity | Port location                  | Oracle                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status        |
| ----- | -------- | ------------------------------ | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-65 | P3       | `iwd2/IDLUCommon.js` `getRace` | `iwd2/IDLUCommon.py:41–46`, `:58`; `CommonTables.py:28` | Upstream reads the `CommonTables.Races` module global; the port fell back to `tables ?? svc.tables ?? null`, and no facade member of that name exists. Every caller that passed no table set — including the module's own `SetupSavingThrows` path (`:58`) — got `null`, so the subrace-packed race row never resolved. The fallback is the port's own `getCommonTables()` again; an explicit argument still wins. Pin: `r1976-idlu-saves-resists.test.js` (globals loaded through `loadCommonTables`, `getRace(svc, 1)` answering with no argument, and a deliberately wrong `svc.tables` losing to the explicit argument). | `fixed r2100` |

## 2026-12-07 · r2099 — the `Gears` argument that every window received

| Id    | Severity | Port location                             | Oracle                                                                                                       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ----- | -------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-64 | P3       | `MenuWindow.js` `setupMenuWindowControls` | `MenuWindow.py:81`, `:191–202`; `MessageWindow.py:60`; `iwd2/MessageWindow.py:24`; `pst/MessageWindow.py:74` | `Gears` is a **parameter** of `SetupMenuWindowControls`, not a module global. The port asked `svc.gears ?? true`, so all three call sites behaved like `Gears = 1`: PST's option pane built the pause/clock button upstream never creates there and its rest button took the gears control id. The parameter is back (`gears = false`), the two MessageWindow sites pass `true`, and PST passes nothing — upstream's own values. Pin: `gui-hud.test.js` carries a throwing `gears` getter (a re-added facade read fails) and keeps asserting the BG2 sidebar's clock dial, which only exists under `Gears = 1`. | `fixed r2099` |

## 2026-12-07 · r2098 — the Dual Class button that was never pressable

| Id    | Severity | Port location                                     | Oracle                                                                                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status        |
| ----- | -------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-63 | P2       | `GUIREC.js` `updateRecordsWindow`; `GUICommon.js` | `GUIREC.py:101`; `GUICommon.py:545–642`; `racedata`/`dualclas`/`abdcscrq`/`abdcdsrq`; `core/DualClass.js` | `GUIREC.py:101` is `GUICommon.CanDualClass (pc)` — a module call. The port asked an invented `svc.canDualClass`, which nothing bound, so the records page's control 0 was built from `undefined` and was **DISABLED on every boot**: no player could begin a dual-class from the records screen. `GUICommon.js` now carries the module function again, delegating to the single copy of the rule in `core/DualClass.js` and feeding it the actor table set through a per-game-data `WeakMap` memo, with a logged WARNING (not upstream's FATAL) when the game data has no `classes.2da`. Pin: `gui-records.test.js`'s real BG2:EE boot raises the PC's stats to the `abdcscrq`/`abdcdsrq` minimums, proves `eng.canDualClass(pc).can === true` and the button UNPRESSED, and no longer supplies a fake member; `r1652-wave10-effects.test.js` keeps the core rule pinned. | `fixed r2098` |

## 2026-12-07 · r2097 — an action handed to the trigger evaluator, and the dialog item that never spoke

| Id    | Severity | Port location                                                                      | Oracle                                                                              | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status        |
| ----- | -------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-62 | P2       | `InventoryCommon.js` `dialogItemWindow`; `apps/game/gui-window.js` window services | `InventoryCommon.py:960–968`; `GUIScript.cpp:7878–7899`; `GameScript.cpp:1994–2018` | Talking to an item is `GemRB.ExecuteString ("StartDialogOverride(\"…\",Myself,0,0,1)", pc)` — the binding's second argument is the _sender_. The port asked an invented `svc.executeStringForActor(pc, text)`, and the host's stand-ins for it and for `executeString` both called `eng.evaluateString(sender, text)`, the **trigger** evaluator: every action routed through the host's window services was parsed as a condition and executed nothing — the item-dialog press above all, so a talking item stayed silent. The site now calls the facade's `ExecuteString(text, pc)` (logged ERROR when a host has none), and both host members are deleted so the engine's action law is the only path. Pin: `gui-item-description.test.js` (the exact string plus the PC as sender, so `Myself` resolves to that actor), `r1887-item-info-window.test.js`. | `fixed r2097` |

## 2026-12-07 · r2096 — the journal edit that never closed the editor

| Id    | Severity | Port location                                           | Oracle                                                                                                       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status        |
| ----- | -------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-61 | P3       | `boot.js` `guiScriptSvc()`; `GUIJRNL.js` `addUserEntry` | `GUIJRNL.py:144–177`, `:220–222`; `GUIScript.cpp:5104–5108`; decisions 2026-12-06 (the documented extension) | The personal-note editor's Done handler edits an existing note through the port-only `updateJournalNote` law (upstream leaves that flow as a TODO: "too annoying to implement"). The engine half was ported and pinned, and `boot.js` exposed it — on the host-facing `guiScript` object. The GUI scripts read `guiScriptSvc()`, which did **not** carry it, so `svc.updateJournalNote` was `undefined`; the handler's `!svc.updateJournalNote?.(…)` then took its refusal branch: "Could not update journal note", the editor stayed open, and the edit was lost. Any host that did not fake the member behaved the same. The binding now sits on the facade with the same TLK override seam, so Done writes the note and closes. Pin: `gui-journal.test.js` drives the whole flow (seed, edit, Done), and its fakes keep the override-table contract `strRef === INVALID` → allocate, an existing override ref → update in place. | `fixed r2096` |

## 2026-12-07 · r2095 — armour swapped mid-fight, and the race title that resolved to nothing

| Id    | Severity | Port location                                                                | Oracle                                                                                               | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status        |
| ----- | -------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-60 | P2       | `InventoryCommon.js` `onDragItem`; `GUICommonWindows.js` `getActorRaceTitle` | `InventoryCommon.py:92`; `GUICommonWindows.py:68`; `GUICommon.py:249–261`; `GUIScript.cpp:7930–7944` | (1) The armour-switch refusal asked `svc.inCombat?.()` — no facade member. The web host carried a stand-in (`() => eng.evaluateString("ActuallyInCombat()")`), so the bug was invisible in the browser and real everywhere else: on a headless/CLI/harness boot the check was `undefined`, so **armour could be swapped mid-fight** and the AC silently changed under the player. Upstream asks `GemRB.EvaluateString ("ActuallyInCombat()", True)`; the site now asks the facade's `EvaluateString` (logged ERROR when a host has none) and the host stand-in is deleted. (2) `getActorRaceTitle` asked `svc.getRaceRowName` — again nothing: upstream is `GUICommon.GetRaceRowName (actor)`, a module call, so every IWD2 race title resolved through the empty-string row. It now calls the port's canonical `getRaceRowName` with the IWD2 flag and facade the subrace branch needs. Pins: `r1884-dragitem-laws.test.js` / `gui-inventory.test.js` / `r1889-amount-window.test.js` assert the exact trigger text (a drifted call fails), `gui-common-windows.test.js` resolves the title through a real `racetext` table with its `ID` column. | `fixed r2095` |

## 2026-12-07 · r2094 — the game control that was a facade bag, not a view

| Id    | Severity | Port location                                                                                       | Oracle                                                                                                                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status        |
| ----- | -------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| FA-59 | P2       | `GUICommonWindows.js` `portraitButtonOnPress`; `Container.js` `openContainerWindow`; `GUICommon.js` | `GUICommonWindows.py:319`; `Container.py:128`; `GUICommon.py:770`; `Interface.cpp:701–710`; `GUIScript.cpp:3231–3241`; `View.cpp:673–684` | Upstream's game control is a **view** the interface aliases into the scripting group `"GC"` (`Interface::StartGameControl`: `viewAddAlias(target, "GC", 0)`), pinned once as `GameControl = GUIClasses.GView(ID=0, SCRIPT_GROUP="GC")` — not a `GemRB.*` binding. The port had invented `svc.gameControl` as a facade bag and read it at two sites, so both fell through to their `??` fallbacks: (1) the loot window's event proxy stayed `null`, and a proxied view is what forwards keys/clicks to the control (`View.cpp:673–684`), so the party could not be walked or acted with while looting; (2) `portraitButtonOnPress` read `TARGET_MODE_NONE` unconditionally, so with a spell/item armed a portrait press **selected** the PC instead of casting/using on them. `GUICommon.js` now exports `gameControlView()` = `getScriptingView("GC", 0)` (the port's stand-in for the module global, resolved per call like Python's module attribute), the container assigns that proxy, and the portrait press asks the real bound `gameControlGetTargetMode` (`GUIScript.cpp:3231–3241`) with a logged ERROR when a host omits it. Pins: `gui-container.test.js` (the proxy _is_ a real `View` aliased as `"GC"`, so the assertion cannot pass on two nulls), `gui-common-windows.test.js` (each portrait button under each target mode), `r2066-svc-names.test.js` (census 22 names). | `fixed r2094` |

## 2026-12-07 · r2093 — the bag that could never open, and the resref the Function word read

| Id    | Severity | Port location                                                    | Oracle                                                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Status        |
| ----- | -------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-58 | P2       | `GUISTORE.js` `isContainer`; `InventoryCommon.js` `itemFunction` | `GUISTORE.py:174`, `:1148`, `:1694`; `GUIScript.cpp:9197–9206`; `Item.js:195` | Two defects behind one invented name. (1) `isContainer` asked `svc.storeExists(item.Name)` — a facade member no boot defines, so `canOpenBag` was always false and **no bag could be opened from the shop pane on a real boot**; upstream's test is `Item['Function'] & ITM_F_CONTAINER`, and that word is computed inside `GemRB.GetItem`. (2) Wiring the canonical `itemFunction` exposed the second: it asked `gamedata->Exists` with `item.ItemResRef`, but an engine Item carries its own resref as `Name` (`ItemResRef` is the slot field), so **CAN_STUFF had never been set for any real item** — the existing pin only passed because its fake authored `ItemResRef`. `itemFunction` now takes upstream's resref (defaulting to the Item's own `Name`) and `isContainer` asks it. Also removed: the invented `svc.inventoryMode` override, deleted in favour of upstream's `Inventory = GemRB.GetView("WIN_INV") is not None` at all three sites (the two fixtures that authored it now answer the alias lookup). Pins: `r1920-store-mode-flags.test.js` (a refused bag row is DISABLED without a `.sto`, UNPRESSED with one), `r1666-wave10-guis2-1-bag.test.js` (real CAN_STUFF wiring), `gui-item-description.test.js` (the fake now carries `Name`, as the engine does), `gui-inventory.test.js` (real BG2:EE BAG06 opens). | `fixed r2093` |

## 2026-12-07 · r2092 — the death window's Load button never quit the session

| Id    | Severity | Port location                                          | Oracle                                                                                         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status        |
| ----- | -------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-57 | P2       | `GUIWORLD.js` `LoadPress`; `GUIOPT.js` `LoadGamePress` | `GUIWORLD.py:149–152`; `GUIOPT.py:453–455`; `Interface.cpp:4238–4242`; `Interface.cpp:821–838` | Both upstream bodies are bare hand-offs — `GemRB.QuitGame(); GemRB.SetNextScript("GUILOAD")` for the death window, `GemRB.SetNextScript("GUILOAD")` for the options page. The port read an invented `svc.openLoadWindow` first and only fell back to the pair, so the authored buttons opened the host's list _without_ QF_CHANGESCRIPT and the death window never quit the dead session (its branch `return`ed before `QuitGame`). Both bodies are upstream's again; the host's own HUD toolbar Load member stays as host API. Pin: `gui-deathwindow.test.js` (order + a throwing getter), `gui-options.test.js`. Host consequences, both faithful: the authored load list now arrives through QF_CHANGESCRIPT, so `apps/game`'s HUD test pumps one Main frame (`Interface.cpp:889–893`) instead of expecting a synchronous hand-off; the death window's Load closes the window stack (QuitGame runs first) and the list opens over it; and `getTopPage()` now projects the page from the window's scripting group when the engine — not a host action — opened the page. The fixture's save list is fed through `SaveGameIterator` (the source `GemRB.GetSaveGames` reads), not a host override. | `fixed r2092` |

## 2026-12-07 · r2091 — three upstream module calls the port had flattened onto the facade

The `svc.*` census (`docs/engine/audit-svc-names-r2066.md`) names read off the facade that no
binding defines. These three are Python **module** calls (`GUICommonWindows.CloseTopWindow`,
`Button.SetBAM`, `Button.SetSprites`), so no `GemRB.*` binding exists for them either — the port
invented a facade member instead, and each invention also changed the law behind it.

| Id    | Severity | Port location                                                 | Oracle                                                                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Status        |
| ----- | -------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| FA-54 | P2       | `MenuWindow.js` (2 sites)                                     | `MenuWindow.py:93,308`; `GUICommonWindows.py:130–136`; `Interface.cpp:1959–1967`                      | `RestPress` and the Esc button read `svc.closeTopWindow?.()` — a facade name nothing defines, so on a real boot Rest never closed the open top window and the optional call made the miss silent (rule 12). Upstream calls the module function `GUICommonWindows.CloseTopWindow`, which the port already owns and exports (`closeTopWindow(svc)`, closing only a `WIN_TOP` that `HasFocus`, then `UpdateClock`). The two sites now call it; the MenuWindow↔GUICommonWindows import cycle is upstream's own `import GUICommonWindows`. Pin: `r1876-portrait-branches.test.js` (the Rest action closes an aliased, focused `WIN_TOP`), `r1879-topwindow-lifecycle.test.js`.                                                                                                                                                                                                                                                                              | `fixed r2091` |
| FA-55 | P3       | `PortraitWindow.js` (1 site), `LUProfsSelection.js` (2 sites) | `PortraitWindow.py:69`; `LUProfsSelection.py:365`; `GUIClasses.py:343–344`; `GUIScript.cpp:2386–2419` | Two art seams read a facade `getAnimationFactory` and then hand-picked a frame: the IWD2 hp bar did `barAnim.getFrame(band, 0)` where upstream is `hpBar.SetBAM("GUIHITPT", band, 0)` — the severity band is the **cycle**, and `Button.SetBAM` is `SetPicture(GetSprite(resref, pal, cycle, frame))`; and every proficiency star did `getFrame(0, 0)` into four `setImage` calls where upstream is `Star.SetSprites("GUIPFC", 0,0,0,0,0)`, i.e. `GemRB.Button_SetSprites` (`:2386–2419`), which resolves the BAM per button and logs its own missing-resource error. Both now go through the ported bindings (`setBAM`/`setSprites`), the star's pre-check goes away (upstream calls unconditionally), and the missing-art warning survives on the `!hpBar.picture` result (rule 12). Pins: `r1876-portrait-branches.test.js` (GUIHITPT resolved as cycle = band, frame 0), `r1908-profs-offset.test.js` (one GUIPFC frame into all four states).     | `fixed r2091` |
| FA-56 | P2       | `GUICommonWindows.js` (1 site), `apps/game/gui-window.js`     | `GUICommonWindows.py:288–291`; `GUIScript.cpp:13245`; `Interface.cpp:1959–1967`                       | `OpenInventoryWindowClick` read `svc.openInventoryWindow()` — a host-bag member, so a headless boot's portrait right-click did nothing, and on the web host it always opened BG2's inventory even under PST (whose `GUIINV` is `pst/GUIINV.py`). Upstream is `import GUIINV; GUIINV.OpenInventoryWindow ()`, resolved by `sys.path` order: the game's own directory before the shared one, which the port mirrors in `resolveGuiScriptModule`. A static `./GUIINV.js` import is wrong in a _shared_ module (it would pin every game to BG2), so the click now dispatches through `RunFunction` — the same resolution, the same argument-less facade binding. The host `hudServices.openInventoryWindow` seam is deleted (rule 13). Pins: `r1881-guicommonwindows-tail.test.js` (a throwing getter proves no facade read; the dispatch is `("GUIINV","OpenInventoryWindow")`), `gui-hud.test.js` (the right-click dispatches it on a real BG2:EE boot). | `fixed r2091` |

## 2026-12-07 · r2083 — a live-play report: the camera flies off and the world goes black after a fight crit

Found in live play (owner report: "in fight when enemy dies camera is moved to some random
position — all is black until you click on a hero portrait"). Reproduced in the real host
(`?game=/game&debug=1&area=AR0300`, three real mephits with their BCS scripts): at ~13 s the
camera jittered ±10 px for four frames and then became exactly `(-1,-1)`, and the world
raster stayed black until a portrait click re-centred it.

| Id    | Severity | Port location                                                     | Oracle                                                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status        |
| ----- | -------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-44 | P0       | `core/GlobalTimer.js` `setMoveViewPort`/`doStep`/`setScreenShake` | `GlobalTimer.cpp:43–60,62–104,258–270`; `Region.h:49–52`; `Projectile.cpp:413–416` | GemRB keeps **copies** of the camera while it pans and shakes it: `currentVP = gc->Viewport()` (:46, :104, :266 — a `Region` copy), `goal = gc->Viewport().origin` (:88 — a `Point` copy), `Point shakeP = gc->Viewport().origin` (:99 — a copy). The port assigned the live `gc.viewport` Region and its live `origin` Point, so `goal` aliased the camera itself. `DoStep`'s own `MoveViewportTo(currentVP.origin, false)` therefore always looked "already there" and returned false (`GameControl.cpp:1733`, the "we have moved as close to the goal as possible" limb), which runs `goal = gc->Viewport().origin` — and the next `DoStep` early-return then did `goal.Invalidate()`, writing the invalid sentinel `(-1,-1)` **into the viewport**. The reachable trigger in real play is the critical-hit screen shake (`Actor.cpp:11762` sets `attackProjectile.Shake = 10`; `Projectile::Payload` calls `SetScreenShake(Point(Shake, Shake), Shake)`), so the first crit of a fight blanked the map. The shake path also mutated the live origin in place (`shakeP.x += rnd.x`), bypassing `MoveViewportUnlockedTo` (no listener-position update) and corrupting the panorama snapshot. All four sites now copy exactly like the C++ value types; the shake goes through `MoveViewportUnlockedTo` again and the camera returns to its pre-shake spot. Pin: `globaltimer-viewport-aliasing.test.js` (5, red on the old code with `actual {x:-1,y:-1}`). | `fixed r2083` |

## 2026-12-07 · r2085 — the inventory repaint is a host seam, not a facade member (`fixed`)

| Id    | Severity | Port location                                             | Oracle                                                            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Status        |
| ----- | -------- | --------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-46 | P2       | `InventoryCommon.js` (7 sites), `apps/game/gui-window.js` | `InventoryCommon.py:45–62,64–78,161–171`; `Interface.cpp:676–805` | Upstream has no `GemRB.Refresh`: `Interface::HandleEvents` refreshes the HUD through `EF_*` flags (`PortraitWindow.UpdatePortraitWindow`, `ActionsWindow.UpdateActionsWindow`) and `DrawWindows` repaints every window each frame, so the drop handlers simply `return`. The port's interim CHU layer cannot see a frame and needs telling when a drop changed the page, so it read `svc.refresh` — a facade name no script owner defines, therefore `undefined` on a real boot and a silent no-op. It is now the module-level `setInventoryRefreshHandler` (the same shape as `GUICommonWindows`' `setSelectionChangeHandler`), registered once by the host, with a one-time log when nobody installed one (rule 12). Pin: `r2085-inventory-refresh-handler.test.js`. | `fixed r2085` |

## 2026-12-07 · r2084 — the version label reads a name upstream never defines (`deviation`)

| Id    | Severity | Port location                                                                                               | Oracle                                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status        |
| ----- | -------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-45 | P3       | `Start2.js`, `iwd2/Start.js`, `iwd2/Options.js`, `pst/Start.js`, `pst/GUIOPT.js`, `core/InterfaceConfig.js` | `GUIScript.cpp:13204`; `InterfaceConfig.h:18–20`; `GUIOPT.py:75` | The GUIScript module registers exactly one version constant, `GEMRB_VERSION` (`PyModule_AddStringConstant(pGemRB, "GEMRB_VERSION", GEMRB_STRING)`), whose value is `"GemRB v" VERSION_GEMRB`. Every script that shows the engine version reads `GemRB.Version` instead (`bg2/Start.py:46,82,148`, `Start2.py:43`, `StartOpt.py:26`, `GUIOPT.py:75`, `pst/Start.py:33`, `iwd2/Start.py:56`, `iwd2/Options.py:26`) — a name the module does not define, so upstream raises `AttributeError` at that line and its version labels stay empty (and, on PST's `OnLoad`, the rest of the function never runs). The port had invented `svc.version`; r2083 publishes the constant that exists (`VERSION_GEMRB = "0.9.5-git"` from the pinned checkout, `GEMRB_VERSION = "GemRB v0.9.5-git"`) and the eight sites read it. **Deviation, recorded in decisions.md:** the label fills instead of staying empty. | `fixed r2084` |

## 2026-12-07 · r2082 — the HUD panes are view aliases, not facade properties (`fixed`)

The window-global family: six names (`optionsWin`, `portraitWin`, `actionsWin`, `helpControl`,
`pack`, `onPaneChange`, 33 sites) that the port invented where upstream reads `GemRB.GetView`.

| Id    | Severity | Port location                                          | Oracle                                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status        |
| ----- | -------- | ------------------------------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| FA-42 | P2       | `MessageWindow.js` (25 sites), `GUIOPTControls.js` (4) | `MessageWindow.py:81–82,144–152,222–225`; `GUIOPTControls.py:36,88,159` | Upstream never holds the side panes in a facade property: `OnLoad` creates them (`:44–63`) and every later read is `GemRB.GetView("OPTWIN"/"ACTWIN"/"PORTWIN")`, with the minimize toggle comparing **window ids** (`:144`) and the clock living at `GetView("ACTWIN").GetControl(62)`. The port read `svc.optionsWin`/`portraitWin`/`actionsWin`, none of which any facade defines, so the side panes never minimized, the action-bar clock never toggled, and the options help never wrote a word. The panes now arrive as `bindMessageWindow`'s third argument — the port's stand-in for the windows upstream _creates_ — while every runtime read goes through `svc.GetView(...)`; `svc.pack` became `getWindowPack()` (`GUICommon.GetWindowPack()`, `:88–90`) and the host's repaint hook moved into the same argument (`onPaneChange`). Pin: `r2082-window-alias-globals.test.js` WIN-1/2. | `fixed r2082` |
| FA-43 | P2       | `GUIOPT.js` (6 pages)                                  | `GUIOPT.py:138,214,248,300,349,386`; `GUIOPTControls.py:133–141`        | Each options page's first statement after `LoadWindow` is `OptHelpText(<textarea>, <default strref>)`, which writes the default **and aliases the textarea `OPTHELP`** (`:139`) — that alias is how the sub-pages find it again (`:36`, `:88`, `:159`). The port instead smuggled the bare control id into its helper bag (`{...svc, helpControl: 40}`), so the alias was never registered on a page opened through `GUIOPT.js` and the helpers had to be told the id. The six pages now call `optHelpText` at upstream's own line numbers and the helpers read the alias. Pin: `r2082-window-alias-globals.test.js` WIN-3.                                                                                                                                                                                                                                                                      | `fixed r2082` |

## 2026-12-07 · r2081 — the message pane's background law, and three seams that answered nothing (`fixed`)

`getBackgroundSprite`'s round. Five defects, all on the same binding chain: the port's invented
lookup answered the wrong question, the ported `GetSprite` only knew BAMs, the binding had no seam to
call, the gradient table was missing, and a sprite copy shared its format object.

| Id    | Severity | Port location                                                                  | Oracle                                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Status        |
| ----- | -------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-37 | P2       | `MessageWindow.js` `mwBG`, `setMWSize` (2 sites), `TextScreen.js` (2 sites)    | `MessageWindow.py:108,117–118,174`; `GUIScript.cpp:2252–2263,3380–3395` | `MWinBG` asks `GemRB.HasResource(bg, RES_MOS)` and `GemRB.GetSprite(bg, -1, 0, 0, 1)["h"]`; the port read an invented `svc.getBackgroundSprite(name)` instead. On a real boot that name is undefined, so `setMWSize` threw a `TypeError` the moment the pane changed size, and the pane never resized. The picture half has its own law: `SetBackground(resref)` / `SetPicture(resref)` resolve through `SpriteFromPy` (`PythonConversions.cpp:94–107`). Fixed by reading the binding names — `hasResource(name, RES.RES_MOS)`, `getSprite(name, -1, 0, 0, 1)?.h` — and by routing the two picture paths through the ported `spriteFromPy`/`viewSetBackground`. Pin: `r2081-messagewindow-background.test.js` MWBG-1/2/4/6. | `fixed r2081` |
| FA-38 | P2       | `GUIScript.js` `getSprite`                                                     | `GUIScript.cpp:3519–3563`                                               | The ported `GetSprite` answered `gameData.getBAMSprite(...)` only. Upstream tries the BAM factory and then `SpriteFromPy` (`:3533`), which is what makes a MOS/BMP a picture at all, and the fifth argument (`size`, `:3534–3541`) makes it answer the _image's_ dimensions — the only way `MessageWindow.py:118` can size the pane. Neither existed, and the `palidx >= 0` branch was a logged no-op. Fixed: BAM → `SpriteFromPy` (with the `Size*` out-parameter `spriteFromPy` now fills) → `{w,h}` for the size flag → `applyGradient` for palette entries 4..15 (`:3555–3562`), aborting like `ABORT_IF_NULL(pal)` when the frame has no palette. Pin: MWBG-1/5.                                                       | `fixed r2081` |
| FA-39 | P1       | `boot.js` GUI-script facade                                                    | `GUIScript.js:4597–4605,4619–4631`; `GUIScript.cpp:3501–3563`           | `PY_BINDINGS.GetSprite: "getSprite"` had no camel seam on the facade, so `installPythonBindings`' wrapper took the `callAlias` branch and resolved `svc.getSprite === undefined` — every `GemRB.GetSprite` call from a script hit the "the facade has no 'getSprite' seam; the call does nothing" log and returned undefined. (`pst/PortraitWindow.js` dodged it only because it imports the helper directly.) Fixed with a `getSprite` **method** seam — `callAlias` does `fn.apply(svc, args)`, so an arrow reading `gs` first would take the resref as the facade. Pin: MWBG-3.                                                                                                                                          | `fixed r2081` |
| FA-40 | P2       | `boot.js` GUI-script facade `getPalette16`                                     | `Interface.h:400`; `GUIScript.cpp:3558–3561`                            | `setBAM`'s Forma palette reads `gs.getPalette16?.(pal)` and `GetSprite`'s gradient needs the same table, but the GUI-script facade never defined the seam (it existed on the fx bag only). Both paths read `undefined` and skipped the recolour with no log at all. Fixed with the `getPalette16` seam over `palettes16At` (the interface's out-of-range → palette 0 rule). Pin: MWBG-5.                                                                                                                                                                                                                                                                                                                                    | `fixed r2081` |
| FA-41 | P1       | `Sprite2D.copy()` (`core/Sprite2D.js`), `PixelFormat` (`core/Video/Pixels.js`) | `Sprite2D.cpp:45–49,100–112`; `Sprite2D.h:94`                           | The copy constructor takes `obj.format` **by value**, so a copy owns its own `PixelFormat` and `SetPalette` on it cannot touch the source. The port passed `this.format` by reference, so `sprite.copy(); copy.setPalette(...)` — exactly what the Forma gradient and the new `GetSprite` gradient do — rewrote the **cached** sprite's palette in place. Every later draw of that BAM then used the recoloured palette. Fixed by `PixelFormat.copy()` and `Sprite2D.copy()` cloning the format (and carrying upstream's `freePixels = false`). Pin: MWBG-5's source-palette snapshot.                                                                                                                                      | `fixed r2081` |

## 2026-12-07 · r2080 — `GetSlotItem`'s two index spaces, and the dict shape it never had (`fixed`)

FA-35's round. `GetSlots` answers slot-table ROWS, the inventory is keyed by slot ID, and the binding
between them is `core->QuerySlot`; the port's facade seam skipped it and returned the wrong type.

| Id    | Severity | Port location                                | Oracle                                                         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status        |
| ----- | -------- | -------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-35 | P2       | `boot.js` `getSlotItem` seam; 3 script sites | `GUIScript.cpp:8837–8880` (`:8851`), `Interface.cpp:2813–2819` | `GemRB.GetSlotItem(globalID, idx[, translated])` translates `idx` through `core->QuerySlot` unless `translated` is set (`:8851`), because `GemRB.GetSlots` answers slot-table ROWS (`:9029`) while the inventory is keyed by slot ID. The port's facade seam passed its argument straight to `inventory.getSlotItem`, i.e. it always behaved as `translated=1`, and real BG2:EE data separates the spaces for essentially every row (39 rows; row 0 → id 10, row 22 → id 18). Fixed by routing the seam through the already-ported `GUIScript.js` `getSlotItem` (row→id translation, GET_ACTOR_GLOBAL id law, `translated` flag) — the round also had to make the seam a _method_: `installPythonBindings`' `callAlias` does `fn.apply(svc, args)`, so a `(gs, …)`-shaped arrow read the global id as the facade. Pin: `r2080-svc-getslotitem.test.js`. | `fixed r2080` |
| FA-36 | P2       | `GUIScript.js` `getSlotItem`, `itemDict`     | `GUIScript.cpp:8862–8872`                                      | The same binding answered the raw `CREItem` instead of upstream's dictionary, and the dict it built in the engine helper omitted `LauncherSlot` (`:8855–8858`, the ranged weapon's ammo slot via `Inventory::FindSlotRangedWeapon`, reset to 0 when it is the fist slot). `iwd2/GUIREC.js`'s `weaponOfHand` reads `slotItem.ItemResRef`/`.Flags` and `GUICommonWindows` reads `.ItemResRef`, so the shape happened to be tolerable — but a script reading `Usages0`/`Header`/`LauncherSlot` (the iwd2 weapon pane's ammo line) got nothing. Fixed by completing the dict: `ItemResRef`, `Usages0–2`, `Flags`, `Slot` (the index as passed), `Header` (`PCStats->GetHeaderForSlot`), `LauncherSlot`. Pin: `r2080-svc-getslotitem.test.js` SLOTITEM-3.                                                                                                    | `fixed r2080` |

## 2026-12-07 · r2079 — the store's backpack accessor did not exist, and rows are not ids (`fixed` / one `open`)

FA-23 slice 12 took the last store-side unbound name. It also surfaced a second, larger law the port
had never written down.

| Id    | Severity | Port location                                                | Oracle                                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ----- | -------- | ------------------------------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-34 | P1       | `GUIScripts/GUISTORE.js:417,606,793,1178`                    | `GUIScript.cpp:8993–9050`; `GUISTORE.py:451,524,616,1239` | The shopping, identify and steal windows all read `svc.getBackpack()` — a name no facade defines — so a real boot threw a `TypeError` on every store refresh. Upstream calls `GemRB.GetSlots(pc, SLOT_INVENTORY[, flag])`: `:451` filled (the party column), `:1239` `-1` (the empty rows behind the bag button), `:524` identify and `:616` steal. The port's callers had drifted apart (two wanted filled, one empty, one both). Restored verbatim; the binding also gained GET_ACTOR_GLOBAL's id law, so a party slot, a global id and a live actor all resolve. Fixed by `GetSlots` + a row→id translation at the store boundary. Pin: `r2079-svc-getslots.test.js`.                                                                                                        | `fixed r2079` |
| FA-35 | P2       | `boot.js` `getSlotItem` seam; every `svc.GetSlotItem` caller | `GUIScript.cpp:8837–8858`                                 | `GemRB.GetSlotItem(globalID, idx[, translated])` **translates** `idx` through `core->QuerySlot` unless `translated` is set (`:8851`), because `GemRB.GetSlots` answers slot-table ROWS (`:9029` pushes the loop index) while the inventory is keyed by slot ID. The port's seam passes its argument straight to `inventory.getSlotItem`, i.e. it always behaves as `translated=1`. With real BG2:EE data the two spaces differ for every row (39 rows, e.g. row 0 → id 10, row 22 → id 18), so any ported script that hands a GetSlots row to `GetSlotItem` reads the wrong slot. r2079 worked around it at the four store sites with an explicit `querySlot` translation; the seam itself and the rest of the call sites need their own round (which worlds each site speaks). | `fixed r2080` |

## 2026-12-07 · r2078 — verified clean: the 79 camel token readings

**No finding.** The GUI scripts' token reads were spelled five ways on five receivers (`svc.setToken`
48, `services.setToken` 11, `svc.gs.setToken` 3, `svcInner.setToken` 1, `svc.getToken` 16) while
upstream only has `GemRB.SetToken`/`GemRB.GetToken`. A live probe (`gs.setToken` → the same
`Interface` dictionary) shows the three `svc.gs.*` sites were _not_ writing somewhere else, so the
sweep is rule-11 consistency, not a behaviour fix. Recorded here so the area is not re-audited as a
suspected defect. Pin: `r2078-svc-token-spellings.test.js`.

## 2026-12-07 · r2077 — the clock's date law lived in the host (`fixed`)

FA-23 slice 11. `Clock.py` imports `GUICommon`; the port asked the host instead, so a headless boot
never refreshed the date tokens and the host's version did extra work on the side.

| Id    | Severity | Port location                                                                                                           | Oracle                                                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status        |
| ----- | -------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-33 | P2       | `GUIScripts/Clock.js:66`; `GUICommon.js` (`setCurrentDateTokens`, `setGamedaysAndHourToken`); `apps/game/gui-window.js` | `Clock.py:48–51`; `GUICommon.py:117–131,682–716`; `GUIScript.cpp:4775–4782,3909–3922` | `Clock.py:48–51` refreshes the dial's tooltip tokens by calling the **module** function `GUICommon.SetGamedaysAndHourToken()`. The port's `Clock.js` called `svc.setGamedaysAndHourToken?.()` instead — a host-bag name no facade defines — so the law sat in `apps/game/gui-window.js` and every headless boot left the clock tooltip's `<GAMEDAYS>`/`<HOUR>` unsubstituted; the host version also ran a party-date `setCurrentDateTokens(pc.PCStats, …)` write as a side effect of a clock refresh, which upstream never does. The two helpers themselves took a `(game, time, getString)` back channel instead of the facade, and two GUI scripts read a fabricated `svc.time`. Fixed by making both helpers facade-shaped (`GetGameTime()` in seconds, `SetToken`, `getString`) with a logged refusal when a seam is missing, importing the ported function in `Clock.js`, and deleting the host seam and its bag entry. Pin: `r2077-clock-date-tokens.test.js`. | `fixed r2077` |

## 2026-12-07 · r2076 — nineteen token writes behind an `?.` (`fixed`)

FA-23 slice 10. The GUI scripts wrote TLK tokens through a dictionary accessor that no binding
provides, so every write vanished on a real boot.

| Id    | Severity | Port location                                                                                                           | Oracle                                                                                                                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status        |
| ----- | -------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-32 | P2       | `GUIScripts/GUIREC.js` (15 writes), `GUIRECCommon.js`, `LUHLASelection.js`, `LUSpellSelection.js`; `boot.js` `setToken` | `GUIScript.cpp:3909–3922`; `GUIREC.py:291,316–323,346–354,364–390`; `GUIRECCommon.py:577`; `bg2/LUHLASelection.py:181`; `LUSpellSelection.py:372,476` | Upstream writes tokens with `GemRB.SetToken(name, value)` and reads them back through `GetToken`; there is **no** `GetTokenDictionary` binding (`Interface::GetTokenDictionary`, `Interface.cpp:2016–2019`, is C++-internal). Four scripts nevertheless read `svc.getTokenDictionary?.()` — `undefined` on a real boot — and `?.()` swallowed the failure, so all 19 token writes were no-ops: the records sheet's `CLASS`/`LEVEL`/`EXPERIENCE`/`NEXTLEVEL` header, the priest bonus-slot `SPELLLEVEL`, the HLA points counter and the spell picker's `number`/`SPELLLEVEL`. Every string carrying `<CLASS>`/`<LEVEL>`/`<number>` painted the raw token. A second defect sat in the seam itself: the port's `setToken` stringified `null` into `"null"`, while upstream's `Py_None` arm **erases** the entry (`:3915–3917`). Fixed by calling `svc.SetToken` at the four sites and routing both facade bags through one `setTokenSeam` that honours the None arm. Pin: `r2076-svc-settoken.test.js`. | `fixed r2076` |

## 2026-12-07 · r2075 — one binding, three spellings: the offhand line and the style AC (`fixed`)

FA-23 slice 9. `GetCombatDetails` was reachable under three names, and the two callers that read the
camel one lost their whole report.

| Id    | Severity | Port location                                                                     | Oracle                                                                   | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Status        |
| ----- | -------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-31 | P2       | `GUIScripts/GUIREC.js:555,758`; `GUIScripts/GUICommon.js:208` (`getACStyleBonus`) | `GUIScript.cpp:12089–12179`; `GUIREC.py:257,429`; `GUICommon.py:778–791` | `GemRB.GetCombatDetails(globalID, leftOrRight)` (`GUIScript.cpp:12089–12179`) is one binding returning the AC/`ToHitStats`/`DamageStats`/`Style` report, and the port read it under **three** names: `svc.GetCombatDetails` (the installed binding), `svc.getCombatDetails` (removed at r2070) and `svc.combatDetails` — a spelling that exists nowhere upstream. The three surviving sites are upstream's three uses: the records sheet (`GUIREC.py:257`), the dual-wield offhand "to hit" row (`GUIREC.py:429`) and `GetACStyleBonus` (`GUICommon.py:783`, reading `Style % 1000` / `// 1000` against `stylbonu.2da`). On a real boot each read `undefined`: the offhand row silently fell back to the main-hand total (`?? { Total: tohit.Total }`) and the weapon-style AC bonus was always `0` — upstream's `if not cdet: return 0` arm, meant for a dead actor. Fixed by calling `svc.GetCombatDetails` at all three; `getACStyleBonus` takes the lookup as a parameter so the port mirror's `GUICommon.py` shape (the law is handed in, not reached for). Pin: `r2075-svc-getcombatdetails.test.js`. | `fixed r2075` |

## 2026-12-07 · r2074 — the level-up icon had three shapes and no law (`fixed`)

FA-23 slice 8. The level-up check is script-layer upstream, which is how it ended up invented three
different ways in the port.

| Id    | Severity | Port location                                                | Oracle                                                         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status |
| ----- | -------- | ------------------------------------------------------------ | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| FA-30 | P2       | `GUIScripts/PortraitWindow.js`, `GUIREC.js`, `pst/GUIREC.js` | `LUCommon.py:80–128`; `GUIREC.py:108`; `PortraitWindow.py:338` | Upstream's level-up check is `LUCommon.CanLevelUp(actor)` — a script-layer function returning a **bool**. The port read it as `svc.canLevelUp`, a facade name defined nowhere, and in three different shapes (`Boolean(fn(pc))` in the portrait, a `capability()` probe in GUIREC that tolerates `{can}`, and `fn(pc)?.can` in PST). On a real boot all three were `undefined`, so the level-up icon never appeared and the PST records page never enabled Level Up. Fixed by exposing `canLevelUp(actor) → bool` on the facade over the existing `core/LevelUp.js` port and normalising the three call sites to the bool. |

## 2026-12-07 · r2073 — half of `PlaySound` was missing, so every UI sound index was silent (`fixed`)

FA-23 slice 7. `GemRB.PlaySound` is one binding with two arms; the port had only the ResRef one.

| Id    | Severity | Port location                                     | Oracle                                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status |
| ----- | -------- | ------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| FA-29 | P2       | `boot.js` `guiScriptSvc` `playSound`; 5 GUI sites | `GUIScript.cpp:3715–3790`; `Audio.cpp` `PlayDefaultSound` | `GemRB.PlaySound` parses an **int** first argument as a defsound.2da row and calls `PlayDefaultSound(index, channel)` (`GUIScript.cpp:3746–3750`), the channel defaulting to GUI (:3743) and resolvable by name (:3747–3749); only a non-int is a sound ResRef. The port's `playSound` seam implemented the ResRef arm alone, and the int arm existed under the invented name `svc.playDefaultSound`, read at five sites and defined nowhere — so the identify sound (`InventoryCommon.py:979,992`), stolen/sold (`GUISTORE.py:1595,1132`) and `DEF_DRUNK` (`:1929`) were all silent. Fixed by implementing both arms on the facade and pointing the five sites at `svc.PlaySound`. |

## 2026-12-07 · r2072 — `svc.getFont` was read 34 times and existed nowhere (`fixed`)

FA-23 slice 6 took the fourth-largest census name. Unlike the others, this one has **no upstream
binding at all**, so the fix is a declared port addition rather than a rename.

| Id    | Severity | Port location                                       | Oracle                                                                         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status |
| ----- | -------- | --------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| FA-28 | P2       | `GUIScripts/*` (34 sites); `boot.js` `guiScriptSvc` | `GUIScript.cpp:2005,2015,2069,2552–2572,2563`; `GUIClasses.py:154–158,352–355` | Every container/store/spellbook/portrait label is built by the port's `createButtonLabel(button, id, font, text, flags)` (the `GUIClasses.py:352–355` `Button.CreateLabel` port) and handed `svc.getFont("NUMBER")` — a facade name that does not exist, so 34 sites passed `undefined` to the text painter: the labels drew nothing and the PST icon fonts were unset. Upstream never asks for a Font: `core->GetFont` is C++-internal and every binding that takes a font ResRef resolves it itself, because the scripts hand over the _name_ (`Button.SetFont("NUMBER")` → `Control_SetFont`, `Window.CreateLabel(…,"NUMBER",…)` → `CreateView`). Fixed by (a) declaring `getFont` a **port addition** on the facade — `Interface::GetFont` over the fonts.2da map, logged on a miss — for the label helper that needs the object, and (b) moving the five sites that match an upstream `Button.SetFont(...)` call to the real binding: `Container.py:156,165,183`, `PortraitWindow.py:185`, `InventoryCommon.py:1075`. |

## 2026-12-07 · r2071 — the store's shopper law existed, and 17 call sites walked around it (`fixed`)

FA-23 slice 5 removed the last 42 `svc.getPC` reads. Upstream has _one_ definition of
`GetPC()` (`GUISTORE.py:990–1008`) and every other module calls
`GemRB.GameGetSelectedPCSingle()` directly.

| Id    | Severity | Port location                                       | Oracle                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status |
| ----- | -------- | --------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| FA-27 | P2       | `GUIScripts/GUISTORE.js` (17 sites), `GUIScripts/*` | `GUISTORE.py:990–1008`; `GUIRECCommon.py:57,123` | The port had already ported `GetPC`'s PC-change law as `storePC()` (r1702 H3) — and then bypassed it: all 17 store-pane reads called `svc.getPC()`, a facade name that does not exist, so the store had **no shopper at all** (`undefined` reached `getSlotItem`, the buy/sell/steal handlers and `GulpDrink`), while the reset law only ran on the two `storePC()`-calling paths. Fixed by routing every store read through `storePC(svc).pc` and the other 25 sites to `svc.GameGetSelectedPCSingle()` (`GUIRECCommon.py:57` etc.). The slice also exposed the reset's _seed_: `openStoreWindow` never cleared `PreviousPC`, so a stale shopper from an earlier store fired a spurious index reset inside `GulpDrink`'s own `GetPC` call and the drink row resolved to `TopIndex + row` on a zeroed `TopIndex` — the tavern's GulpDrink charged the wrong drink. `openStoreWindow` now seeds the shopper (`GUISTORE.py:993–1007`). |

## 2026-12-07 · r2070 — the GUI scripts had two facades, and `RestParty` returned a row name (`fixed`)

Renaming eight more `svc.*` call sites to the upstream spelling (FA-23 slice 4) exposed two defects that
the headless census could not see, because they only appear on the host's own binding path.

| Id    | Severity | Port location                                                    | Oracle                                                              | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ----- | -------- | ---------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-25 | P1       | `apps/game/gui-window.js` (the bag the GUI scripts are bound to) | `installPythonBindings` (`GUIScript.cpp:12810–13136, :13419–13423`) | The host bound the ported GUI scripts to a hand-written camelCase bag, **not** to the engine facade: `svc.RunRestScripts`, `svc.RestParty`, `svc.GetGameTime` and every other upstream name were `undefined` there while the census — which measures `eng.guiScriptSvc()` — stayed green. So each FA-23 rename was a silent `undefined?.()` no-op on the only path a player uses: after r2070's rename the Rest button never ran `RunRestScripts`, so a companion's pre-rest dream script was scheduled away and the ordinary rest ran instead. Fixed by binding the modules to `{ ...eng.guiScriptSvc(), ...hostSeams }`; the hooks bag stays host-only because the facade's own `playMovie`/`runGUIScript` route back into those hooks (`playGameMovie` → hook → `playMovie` → … — rule 21 recursion, caught by the HUD pin). | `fixed r2070` |
| FA-26 | P2       | `plugins/GUIScript/GUIScript.js` `RestParty`                     | `GUIScript.cpp:11603–11635`; `Game.cpp:1744–1836`                   | `RestParty`'s `ErrorMsg` was `error.reason` — the `strings.2da` **row name** `Game.canPartyRest` reports internally — instead of a StrRef, so `MenuWindow.py:331`'s `GemRB.DisplayString(info["ErrorMsg"], ColorRed)` and PST's error window (`:321–329`) resolved nothing: a refused rest showed no text at all. Upstream's `*err` is a StrRef (`DisplayMessage::GetStringReference(HCStrings::…)`, or `ieStrRef(fx->Parameter1)` at `:1758`). Fixed by moving boot's `restErrorRef` law into the binding (`restParty` in the GUIScript plugin, with the MayNotRest fallback of `:11611–11617`) and deleting the boot duplicate.                                                                                                                                                                                               |

## 2026-12-07 · r2068 — `SetGlobal` had no variable store (`fixed`)

The `FA-23` slice that renamed `setGlobal`/`getGameVar` to their upstream spellings found the binding behind the name was
not connected: `SetGlobal`'s store lookup found nothing on any boot.

| Id    | Severity | Port location                                | Oracle                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ----- | -------- | -------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-24 | P2       | `plugins/GUIScript/GUIScript.js` `SetGlobal` | `GSUtils.cpp:1753–1795`; `GUIScript.cpp:4111–4152` | `SetGlobal` looked the variable store up as `gs.getGame?.()?.variables ?? gs.variables` and neither exists — the port keeps it on the script runtime (`ScriptVariables`, `GSUtils.js:2147`). So every `GemRB.SetGlobal` from a GUI script answered the logged refusal "SetGlobal: no variable store" and wrote nothing: the APPEARANCE disguise pair (`InventoryCommon.py:111,148`), PST's Specialist (`GUIREC.py:810`) and the tutorial flag all silently did nothing once a script used the upstream name. Fixed r2068 by exposing `variables` on the facade (`boot.js` `guiScriptSvc`) — the same instance the script engine writes through. | `fixed r2068` |

## 2026-12-07 · r2065 — the shipped IDS binding census (`verified clean`)

r1336 pinned the link _registry_; nothing pinned what stock BG2:EE's own `Action.IDS` / `Trigger.IDS`
/ override table actually binds to through `FindLink` (`GameScript.cpp:1285–1297`). The census had to
be read out of a real boot, because the prefix rule can leave a registered link unbound.

| Id   | Scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status           |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| GS-3 | Stock BG2:EE binds **395 / 472** action slots and **244 / 269** trigger slots, and the only unbindable rows are `37 followpath`, `93 leaveareaname` and `399 applyspellpointres` (the last logged twice — it sits in `Action.IDS` _and_ the override table). All four are upstream parity: the oracle registers `leavearea` (`GameScript.cpp:779`) but no `leaveareaname`, and has no `followpath` / `applyspellpointres` link at all, so its own `strnicmp` prefix compare fails and it prints the same `Couldn't assign function to {}` (`:1443,1498,1550`). No collision (`:1402,1463,1518`), synonym (`:1441,1495,1547`) or "too high, ignoring" (`:1395,1456,1511`) line appears on stock data. The one `message`-level supersede is the port's recorded override and it _is_ live: `Action.IDS` carries `RestParty()` then `RestPartyEx(I:Gold*,I:HPBonus*,I:DisableMovie*)` at id 230, and the bound handler object is the Ex one. | `r2065-script-bindings-census.test.js` (3 tests, real EE boot whose logger keeps `warning`/`error`/**`message`**): exact four-row unbound multiset, ratchet floors 395/244, zero wrong-bind diagnostics, and the sole supersede line plus `rt.actions[230] === actionLinksBatch`'s `restpartyex` handler. Mutation-checked twice — a bogus expected row fails test 1, pointing the identity check at `restparty` fails test 3, and the other tests stay green. | `verified clean` |

## 2026-12-07 · r2064 — the flag-name case bridge pinned, and the verification ratchet turned (`verified clean`)

The GFFlag loader's names and the vendored inis' spellings differ in case for two flags, and only the INI
tag's own case-insensitive map keeps them working — that bridge had no pin. The verification baseline also
still sat at 965 while `--strict` reported 969.

| Id    | Scope                                                                                                                                                                                                                                                          | Evidence                                                                                                                                                                 | Status           |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| GFF-5 | The `[resources]` → GFFlags loop (`Interface.cpp:1584–1591`) resolves `HasBeastsINI` / `HasPartyINI` (the vendored spelling) to `GFFlags.HAS_BEASTS_INI` / `HAS_PARTY_INI` (the table's `…Ini` spelling), in either direction, and leaves unnamed flags clear. | `r2064-flag-name-case.test.js` tests 1–2: synthetic INIs in three spellings, plus the real vendored `bg2ee/gemrb.ini` (HAS_EE_EFFECTS on, EnhancedEffects/3EdRules off). | `verified clean` |
| VER-1 | The verification ratchet: `docs/engine/verification-baseline.json` moves 965 → **969 verified / 0 unsupported**, so `npm run check`'s `verify-status --strict` now fails if a pin is lost instead of only hinting.                                             | `node scripts/verify-status.mjs --update-baseline`; `npm run check` green with the new floor (the "improved to 969 … ratchet" hint is gone).                             | `verified clean` |

## 2026-12-07 · r2063 — the debug-flag law read a seam nothing supplied (`fixed`)

The same family as r2062, one bag further out: a **process static** was turned into a service seam, and
no bag carried it.

| Id    | Severity | Port location                                                                | Oracle                                                               | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status        |
| ----- | -------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| DBG-1 | P3       | `boot.js` mapServices; `core/Map.js:1488,1496`, `core/GUI/MapControl.js:192` | `Map.cpp:2711–2719` (`IsVisible`/`IsExplored`), `MapControl.cpp:151` | Upstream reads the process static `GameControl::DebugFlags` in three places. The port reads `this.services.getDebugFlags?.()` and **nothing supplied it** — not boot, not a host — so `DEBUG_SHOW_FOG_INVISIBLE`/`_UNEXPLORED` never short-circuited `IsVisible`/`IsExplored` and `MapControl::DrawSelf` always drew fog. The static itself is ported and seeded from the INI's `GCDebug` (`Interface.cpp:325`), so the seam was the only gap. Fixed r2063 (`getDebugFlags: () => GameControl.DebugFlags` on `mapServices`, read live, not snapshotted). Pinned on real demo data by `r2063-debug-flags.test.js` (both directions: without the supplier both tests fail). | `fixed r2063` |

## 2026-12-07 · r2062 — three effect seams nothing supplied (`fixed`)

r2060 fixed one seam family (a flag with two shapes). This round asked the same question systematically:
does every `ctx.<name>` the three opcode plugins read exist on the boot's effect context? Three did not —
each one an optional call, so each one a law that silently did nothing (lessons-learned r1708, rule 12).

| Id    | Severity | Port location                                            | Oracle                                                      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                               | Status        |
| ----- | -------- | -------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FXS-1 | P2       | `boot.js` fxctx / `plugins/FXOpcodes/handlers.js:3545`   | `FXOpcodes.cpp:4983` (`fx_play_movie`)                      | `fxPlayMovie` calls `ctx.playMovie?.(fx.Resource)`; the seam was supplied to the GUIScript façade and to `Game`, never to the effect context — so opcode 0x98 played nothing in **every** game, not just IWD. Fixed r2062 (`fxctx.playMovie = playMovie`), pinned in `r2062-fxctx-seams.test.js`.                                                                                                                                                     | `fixed r2062` |
| FXS-2 | P3       | `boot.js` fxctx / `plugins/PSTOpcodes/PSTOpcodes.js:116` | `PSTOpcodes.cpp:1108–1116` (`fx_move_view`)                 | PST's `MoveView` effect reads `ctx.setMoveViewPort`; the `GameControl` services had it (`timer.setMoveViewPort`), the effect context did not, so the viewport never scrolled (the handler's own rule-12 log was the only trace). Fixed r2062 (`fxctx.setMoveViewPort`), pinned.                                                                                                                                                                       | `fixed r2062` |
| FXS-3 | P3       | `boot.js` fxctx / `plugins/FXOpcodes/handlers.js:2920`   | `FXOpcodes.cpp:4525–4536` (`fx_display_string`, IsVariable) | The variable branch of `fx_display_string` ("you hear a voice", e.g. `mrttaunt.src`) reads the string block's `Sound` through `ctx.getStringBlock`; `displayStringSvc()` supplied that method only to `displayStringCore`'s own callers, never to the effect context — so the branch logged "no GetStringBlock service" and stayed silent instead of playing the taunt audio. Fixed r2062 (`fxctx.getStringBlock` via the TLK's `getStringBlock`).    | `fixed r2062` |
| FXS-4 | P3       | `test/r2062-fxctx-seams.test.js`                         | lessons-learned r1708; rule 12                              | The class needed a guard, not three patches: the test now parses every `ctx.<name>` of the three plugin modules (comments stripped) against what boot supplies (`fxctx.NAME =` assignments, the `const fxctx = {…}` and `const fxServices = {…}` literals, the copied-key list) plus each builder's own default context, and fails with the offending `file: ctx.name`. Verified both ways: it fails when a supplied seam is removed, passes at HEAD. | `fixed r2062` |

## 2026-12-07 · r2061 — the opcode surface measured: 354/354 real EE symbols resolve (`verified clean`)

The ledger's `opcodes-iwd2` note already claimed registration parity (r1514) and said what remained was
behavioural depth, not coverage. That claim had no pin on the _real install_ side, so this round measured
it end to end and turned it into one.

| Id    | Scope                                                                                                                                                                                                                                                | Evidence                                                                                                                                                                                                  | Status           |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| OPS-1 | The three effect plugins against their oracles' `effectnames[]` tables: FXOpcodes 375/375, IWDOpcodes 113/113, PSTOpcodes 25/25 — no missing name, no extra name, and no name claimed by two plugins (513 distinct descriptors in the one registry). | `r2061-opcode-surface.test.js` test 1; diff of `makeEffectDesc(...)` names against `EffectDesc(...)` lines (comments excluded: `PreventAISlowDown`, `IWDOpcodes.cpp:260`, is upstream's own comment-out). | `verified clean` |
| OPS-2 | No ported handler body is orphaned from the registry — the r1650 W10-OPC-5 class (a body ported and pinned, never wrapped into a descriptor). IWDOpcodes 105 `fx_*` bodies, PSTOpcodes 22: all wrapped.                                              | `r2061-opcode-surface.test.js` test 2 (scan: every `function fx_*(` has a `wrap(fx_*)`).                                                                                                                  | `verified clean` |
| OPS-3 | On the real BG2:EE install, **every one of the 354 `effects.ids` symbols resolves to a registered handler** (0 unresolved), and the registry the game dispatches through answers a real descriptor (`State:Panic`).                                  | `r2061-opcode-surface.test.js` test 3 (boots `_blobs_/Baldur's Gate II Enhanced Edition`; skipped when the data is absent).                                                                               | `verified clean` |

## 2026-12-07 · r2060 — `UseAsLibrary`: one flag, two shapes, five homes (`fixed`, one `open`)

Read out of the census's `SanitizeItem` row (which turned out to be an instrument artefact, UAL-1).
The interface thread under it found a live seam-shape bug: `core->config.UseAsLibrary` is a `bool`
upstream, and the port delivered it as a **function** on one bag, as **nothing** on three, and as a
`bool` `false` default on the last. Slice report: [`audit-usalibrary-2026-12-07.md`](audit-usalibrary-2026-12-07.md).

| Id    | Severity | Port location                                                                        | Oracle                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status        |
| ----- | -------- | ------------------------------------------------------------------------------------ | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| UAL-2 | P1       | `boot.js` `fxServices` / `plugins/FXOpcodes/handlers.js:3682, 5707–5708`             | `FXOpcodes.cpp:5901–5911`, `:5319–5341`   | `fxServices.useAsLibrary` is `() => Boolean(config.UseAsLibrary)`, and the two handlers test it as a **value** — truthy for every setting. So `Protection:Spell2` (op `0xce`) could never return `FX_ABORT`: a protection whose `Resource` equals its `SourceRef` extended its lifetime on every hit instead of stopping the re-apply. `State:HoldNoIcon`/`HoldNoIcon2/3` returned `FX_APPLIED` for a non-matching IDS without holding, where upstream returns `FX_NOT_APPLIED`. Fixed r2060: the seam is a `bool`; pinned by `r2060-use-as-library.test.js` (both handlers, both modes). | `fixed r2060` |
| UAL-3 | P2       | `boot.js` `actorServices` (absent) → `core/Inventory.js:144,192–193`                 | `Interface.cpp:3262`                      | Library mode is the resave tool's guarantee that a save survives a round trip unchanged: `SanitizeCharges` returns early under it. The flag never reached `actorServices`, so the injected default `false` won and a resave would rewrite charge counters (`max(1, Charges)`, the 0-charged-gem hack). Fixed r2060 (`useAsLibrary: Boolean(config.UseAsLibrary)` on the bag; `pc.inventory.svc()` pin on real demo data).                                                                                                                                                                 | `fixed r2060` |
| UAL-4 | P2       | `boot.js` `mapServices` / game-data services (absent), `core/TileMap.js:237`         | `Interface.cpp:3409`; `Map.cpp:1718–1728` | `Map`/`TileMap`/`AREImporter`/`GameData::ResolveRandomItem` read the flag from their own bags and never got it, so every library-mode skip was dead. `TileMap.js:237` compounded it with `?? this.services.config?.UseAsLibrary`, a second home that hid the gap; the fallback is deleted. Fixed r2060.                                                                                                                                                                                                                                                                                   | `fixed r2060` |
| UAL-5 | P3       | `plugins/IWDOpcodes/IWDOpcodes.js:567, :2582`; `test/batch58-iwdopcodes.test.js:522` | `IWDOpcodes.cpp:1074`                     | The one consumer that _called_ the seam (`ctx.useAsLibrary()`) and the one fixture that supplied the callable shape. Both now read/pass the `bool`, and a scan pin keeps the call form out of `packages/engine/src`.                                                                                                                                                                                                                                                                                                                                                                      | `fixed r2060` |

## 2026-12-07 · r2059 — the classic data gate: one real regression and two stale pins (`fixed`)

Ran the never-run-this-streak classic gate (`npm run test:data`) — 3 failures. One was a real
regression from r2055's one-encoding law; two were pins that had stopped describing the port.

| Id    | Severity | Port location                                                     | Oracle                                                                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status        |
| ----- | -------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| ENC-1 | P1       | `core/Strings/StringConversion.js` `recodedStringFromString`      | `StringConversion.cpp:94–124` (`RecodedStringFromWideStringBytes` hands every encoding to iconv) | r2055 made a classic install's TLK label `ISO-8859-1` (the `EncodingStruct` default, `StringConversion.h:13–18`), but the writer only recognised the literal spelling `"windows-1252"` and otherwise fell into the mod-256 latin-1 projection — so a saved biography's `œ` (U+0153) became `0x53` `S` and its `—` (U+2014) became `0x14`, and the reload compared `'CSur \x14 from Athkatla…'` with the original. The read side decodes through `TextDecoder`, whose WHATWG canonical name for `ISO-8859-1`/`latin1` IS `windows-1252`, so writer and reader disagreed. Fixed with `canonicalDecoderLabel()` (the decoder's canonical name is the single law, an unknown label is reported once by the caller's existing refusal line); pinned by `r2055-text-encoding-law.test.js` ("the write side decodes by the same canonical label as the read side"). | `fixed r2059` |
| TPK-2 | P3       | `packages/engine/test/bam-font.test.js`                           | `BAMFontManager`/`FontImporter` — `loadBamFont` returns the unified `Font`                       | The pin still asserted the pre-unification `fnt.glyphs.size`; `loadBamFont` now returns a `Font` with an `Atlas`, so the assertion could only ever fail once the classic demo font was actually loaded. Re-pinned to `fnt.Atlas.length > 0` + `fnt.getGlyph(65)`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `fixed r2059` |
| TPK-3 | P3       | `packages/engine/test/boot-scripts.test.js` (thieving self-click) | `GameControl.cpp:2353–2355`, `:2585`, `:1819–1841`                                               | The pin claimed "a self-click does not spend Thieving mode". Upstream's `TryToPick` has no self-checker (`:2353–2355`), and `:2585` calls `ResetTargetMode()` before the switch that queues `PickPockets([-1])` — so a self-click IS a target and does spend the mode. Re-pinned to that law (mode → `None`, one queued action), then the test clears the action and re-enters the mode before the victim click.                                                                                                                                                                                                                                                                                                                                                                                                                                             | `fixed r2059` |
| MG-1  | P3       | `scripts/mem-guard.test.js` (`HOG` fixture)                       | rule 22 (the guard kills the tree within one 250 ms sample)                                      | The guard's own pin generated its 320 MiB on a 10 ms `setInterval`; under the full data gate (two suites, four workers) the timers stretched so far that the nested test's 30 s `spawnSync` bound fired first and reported `143` (SIGTERM) instead of the guard's `137`. The fixture now allocates all 320 MiB in one tick (308 ms for the test instead of 30 s), so the breach is visible on the guard's next snapshot on any machine.                                                                                                                                                                                                                                                                                                                                                                                                                      | `fixed r2059` |

## 2026-12-07 · r2037 — the action bar keeps a second `GetUsableMemorizedSpells` (`open`)

Ported PST's `FloatMenuWindow` (the right-click wheel) needs `Spellbook.GetUsableMemorizedSpells`, so the
canonical home `GUIScripts/Spellbook.js` now carries it (`Spellbook.py:32–73`, Python dict shape with
`BookType`/`SpellResRef`/`SpellIndex`+`1000·(1<<BookType)`/`MemoCount`/`NonHostile`). `ActionsWindow.js`
already had a private copy with its own keys and its own index walk; that copy is still what paints the BG2
action bar.

| Id  | Severity | Port location | Oracle | Finding | Status |
| --- | -------- | ------------- | ------ | ------- | ------ |

## 2026-12-07 · r2041 — TNO can never gain proficiency points (`disproven` as a port bug, mirrored)

Found while porting `GainedWeapProfs` (`GUIREC.py:1295–1311`). The helper's first arm tests
`avatar_header['PrimClass'] != "FIGHTER"`, but `GetCharacterHeader` lowercases `PrimClass` before it is
stored (`:420–421`), so the comparison is true for TNO in every class.

| Id   | Severity | Port location                                | Oracle                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Status                         |
| ---- | -------- | -------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| GR-2 | P3       | `GUIScripts/pst/GUIREC.js` `gainedWeapProfs` | `pst/GUIREC.py:1282–1283` with `:420–421` | `GainedWeapProfs` returns 0 for the Nameless One whenever `AvatarName == "NAMELESS"`, because `PrimClass` is stored lowercased ("fighter") and the arm compares it with "FIGHTER" — so the `(currProf - 3) <= nextLevel // 3` after-level-20 rate and the `charprof` row are both unreachable for him. That is upstream's own behaviour, not a port defect, so the port mirrors it and the arm is marked at the call site; pinned by `r2041-pst-guirec-level-helpers.test.js` ("TNO gains no points because upstream compares the lowercased class"). A future fix must change GemRB first. | `disproven` (mirrored; pinned) |

## 2026-12-07 · r2040 — the facade had no `GetPCStats`, and IWD2 calls a facade that does not exist

Found while porting PST's information page, which reads `GetPCStats` for the kills, the favourites
and the two party shares. The ported binding existed but was not reachable from a GUI script.

| Id    | Severity | Port location                                          | Oracle                                                                       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Status            |
| ----- | -------- | ------------------------------------------------------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| FA-21 | P2       | `boot.js` facade; `GUIScript.js` `GetPCStats`          | `GUIScript.cpp:5721–5772`; `iwd2/GUIREC.py:861–907`; `pst/GUIREC.py:626–634` | The GemRB facade exposed `getPartySize` but no `getPCStats`, while PST's information page (`pst/GUIREC.py:626–634`) and IWD2's miscellaneous page both read that dict. Any script written against the facade therefore had no way to reach `GUIScript.cpp:5721–5772` at all; the port's own PST call would have been a silent no-op. Fixed r2040: the facade carries `getPCStats`, and the binding accepts either a party slot (upstream's Python) **or** the actor handle the port's scripts hold. Pinned by `r2040-pst-guirec-info.test.js` and the actor-handle assertion in `r1720-python-bindings-gui.test.js`. (IWD2's own call is capitalised — see FA-22.)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `fixed r2040`     |
| FA-22 | P2       | `GUIScripts/iwd2/*.js` (67 sites in `GUIREC.js` alone) | `GUIScript.cpp` binding names vs the port's facade                           | The whole `iwd2/` GUI-script family calls the facade with Python's capitalised binding names — `svc.GetVar`, `svc.GetString`, `svc.SetVar`, `svc.GetPartySize`, `svc.GetPCStats`, `svc.GetCombatDetails`, `svc.GetMultiClassPenalty` — while every facade in `boot.js` uses lowercase camel (`getVar`, `getString`, …); no facade object in the engine defines a capitalised key. Under a live IWD2 boot those calls throw, so the records/chargen pages cannot paint. The IWD2 unit tests hide it because each fake `svc` authors the capitalised names. Not fixed in r2040: it is the IWD2 milestone's (plan §10) own round, and every call site needs a facade-name audit plus a live-boot pin rather than a blind rename. **Disproven r2066:** the facade does carry the upstream binding names — `installPythonBindings` (`GUIScript.js:4529`) installs every `GemRBMethods[]` row on the facade, and a live boot answers `svc.GetVar` / `GetString` / `SetVar` / `LoadTable` / `Control_SetText` / `GameGetSelectedPCSingle` / `GetPCStats` / `GetMultiClassPenalty` / `GetCombatDetails` as functions, so the `iwd2/` calls resolve. The real gap is the opposite direction, recorded as `FA-23`. | `disproven r2066` |

## 2026-12-07 · r2039 — the record sheet’s state row printed a bare strref (`fixed`)

Found while porting PST’s record sheet (`pst/GUIREC`). The row that shows “current state” read the
`states` table’s `NAME_REF` with `GTV_REF` (a raw strref) and pushed it into a `'d'` row, which
`TypeSetStats` appends verbatim.

| Id   | Severity | Port location                                          | Oracle                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ---- | -------- | ------------------------------------------------------ | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GR-1 | P3       | `GUIScripts/pst/GUIREC.js` `getStatOverview` state row | `pst/GUIREC.py:467–471` | `State = StatesTable.GetValue(str(StateID), "NAME_REF", GTV_REF)` then `stats.append((State, "", 'd'))` puts the raw strref _number_ in a row `TypeSetStats` emits verbatim (its `'d'` arm is “already-resolved string”), so the sheet would print the digits instead of the state name. The port resolves the cell through `GetString` first, marked as a port addition at the call site; pinned by `r2039-pst-guirec.test.js` (“the help area shows the overview”, “GetStatOverview prints the class block”). | `fixed r2039` |

## 2026-12-07 · r2030 — a PST travel click read the BG2 world-map global (`fixed`)

`GUIMACommon.MoveToNewArea` reads `WorldMapControl` from the game's own `GUIMA` module upstream (`import
GUIMA` resolves through `sys.path` per GameType). The port imported the flat bg2 module statically.

| Id   | Severity | Port location                                                      | Oracle                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status                |
| ---- | -------- | ------------------------------------------------------------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| MA-1 | P2       | `GUIScripts/GUIMACommon.js` `moveToNewArea`; `GUIScripts/GUIMA.js` | `GUIMACommon.py:12–57`; `pst/GUIMA.py:70–91,102` | `GUIMACommon.js` did `import { getWorldMapControl } from "./GUIMA.js"`, i.e. the BG2/IWD module's global. PST's page installs its control in `pst/GUIMA.js`'s own global, so `WorldMapControl` stayed `null` for a PST travel click and `MoveToNewArea` logged "no world map control" and returned — the travel pane's destination press never moved the party. The slot now lives in `GUIMACommon.js` (`setWorldMapControl`/`getWorldMapControl`), which both GUIMA variants write and `moveToNewArea` reads; the old `GUIMACommon → GUIMA` import (a cycle back) is gone. Pinned by `r2030-pst-guima.test.js` ("MA-1: PST's travel control is the one GUIMACommon reads"). | `fixed r2030` (r2030) |

## 2026-12-07 · r2029 — IWD2's load-screen background was a resref where the draw wants a sprite (`fixed`)

Found while porting PST's load screen, which needs the same `SetBackground` call. No existing test covered
IWD2's background beyond asserting the string it stored.

| Id   | Severity | Port location                                     | Oracle                                                                                                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status                |
| ---- | -------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| LS-1 | P2       | `GUIScripts/iwd2/LoadScreen.js` `StartLoadScreen` | `iwd2/LoadScreen.py:26–28`; `GUIScript.cpp:2242–2266` (`View_SetBackground` → `SpriteFromPy`), `View.cpp:49–55` | Upstream's `LoadScreen.SetBackground(loadPic)` is the C binding: it resolves the resref through `SpriteFromPy` and calls `View::SetBackground` with a _sprite_. The port called the JS `setBackground(resrefString)` directly, storing a string in `view.background`; `drawBackground` blits that member, so the load screen would hand a string to the video driver (blank screen or a throw, depending on the driver). Now routed through `viewSetBackground(loadScreen, loadPic, svc.gs)`, the seam GUIOPTExtra already uses; `r1973-iwd2-loadscreen.test.js` asserts the resolved sprite (`background.ref === "LOADMOS1"`) instead of the string it previously pinned. | `fixed r2029` (r2029) |

## 2026-12-07 · r2028 — PST's `SlotMap` page: three upstream raises became logged refusals (`port addition`)

`pst/GUIINV.py` dereferences three things without a guard — the module-level `SlotMap` (`:762`, `len(None)`),
the `avslots` cell (`:147`, `list(map(int, …))`) and `GetActorPortrait`'s answer (`:168`). Each one is a
`TypeError`/`ValueError`/cleared control upstream; the port names the miss and keeps the page consistent.
Everything else in the file is a literal port, including the 0-based `ItemButton` var that the shared hover
handlers then read one lower (see `decisions.md`).

| Id    | Severity | Port location                                                                                                    | Oracle                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status                                |
| ----- | -------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| PST-1 | P3       | `GUIScripts/InventoryCommon.js` `updateSlot`; `GUIScripts/pst/GUIINV.js` `parseSlotMap`/`refreshInventoryWindow` | `InventoryCommon.py:762`, `pst/GUIINV.py:147`, `:168` | (a) `slot >= len(SlotMap)` on an uninstalled map raises; the port logs `UpdateSlot: PST SlotMap is not installed yet (slot N)` and answers `GetSlotType(slot+1)` — the same shape as the out-of-range arm, so a page drawn before its first update stays empty instead of throwing. (b) A blank/`*`/non-numeric cell raises inside `list(map(int, …))`; the port logs the row and installs an empty map. (c) An empty portrait resref clears the control the way `SetPicture("")` does, after a named log. | `port addition, pinned r2028` (r2028) |

## 2026-12-07 · r2027 — the maze generator's three unbounded loops are now bounded (`port addition`)

`pst/Maze.py` has three `while` loops with no termination argument of their own, so porting it as-is would
have been the first place a headless run could spin (rule 21). Every other behaviour is a literal port.

| Id   | Severity | Port location                                         | Oracle                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status                                |
| ---- | -------- | ----------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| MB-1 | P2       | `GUIScripts/pst/Maze.js` `createMaze`/`placeMainRoom` | `pst/Maze.py:229–235`, `:248–256`, `:288–290` | (a) The trap probe walks forward from a random cell and **wraps to 0** at the end of the 64-entry table; if every cell were taken it would loop for ever. The port bounds it at one full sweep (64 probes) and logs `no free cell for trap N`. (b) `while not MainRoomFits(...)` re-rolls a random 2×1 slot until it lands — with a crowded maze that is unbounded. The port gives it one roll per cell (`dims²`) and, if none fits, keeps the last slot and logs. (c) The foyer `while x != nordomx and dims-1 != nordomy` has a conjunct condition (note the `and`), so it exits when `x == nordomx`; the port reproduces the condition exactly and only supplies a sweep bound. Note the maze itself is _not_ otherwise modified: `GetPossible` still prepends so the candidate order stays reversed, and `ME_WALLS` still records the side of the room the walk leaves through. | `port addition, pinned r2027` (r2027) |

## 2026-12-07 · r2026 — every version label in every pack was created font-less (`fixed`)

PST's `Start.py` creates its version label with a fonts.2da **resref** (`"FONTDLG"`), which is what every
GemRB pack does — and the port's `createWindowLabel` only accepted a resolved `Font`. That turned out to
affect bg2 too.

| Id   | Severity | Port location                                                                            | Oracle                                                                                                                                            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Status                |
| ---- | -------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| PC-2 | P3       | `GUIScripts/GUIClasses.js` `createWindowLabel`; `GUIScripts/Start2.js` `addVersionLabel` | `GUIScript.cpp:2008–2019` (`CreateView`'s `IE_GUI_LABEL` branch: `new Label(rgn, core->GetFont(ResRefFromPy(font)), …)`), `GUIClasses.py:171–173` | `CreateLabel(..., "REALMS"/"FONTDLG", …)` passes a resref and the C binding resolves it through `core->GetFont`. The port's `createWindowLabel` passed the argument straight into `new Label(...)`, so a string became `label.font` and every caller had to pre-resolve. `addVersionLabel` (a port addition used by `Start.js`, `Start2.js` and `StartOpt.js`) did `svc.getFont?.("REALMS") ?? null` — and no facade publishes `getFont`, so **every version label in every pack was created with a null font and drew nothing**. `createWindowLabel` now resolves a string through `Interface::GetFont` (logging a miss) and still accepts a Font; `addVersionLabel` passes `"REALMS"` the way upstream does. Also recorded: `GemRB.Version` (`pst/Start.py:33`, `bg2/Start.py:46,82,148`, `GUIOPT.py:75`, `iwd2/*`) is a **dead attribute** — the module registers only `GEMRB_VERSION` (`GUIScript.cpp:13204`) — so upstream raises `AttributeError` on that line and never reaches `LoadMusicPL`; the port keeps going with an empty label and logs the miss. | `fixed r2026` (r2026) |

## 2026-12-07 · r2025 — the `Game` dispatch dropped every argument, so PST's blade upgrade never fired (`fixed`)

`boot.js`'s `runGUIScript` special-cased the `Game` module as `fn(guiScriptSvc())` — the facade and
nothing else. That is right for `EnterGame`, and wrong for the only other entry point the module has.

| Id   | Severity | Port location                            | Oracle                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Status                |
| ---- | -------- | ---------------------------------------- | ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| PC-1 | P2       | `boot.js` `runGUIScript` (`Game` branch) | `Actions.cpp:3034–3081`; `pst/Game.py:19` | `Actions.cpp` runs `RunFunction("Game", "CheckKarachUpgrade", {globalID, moraleDelta, 0})`, so the function receives three arguments. The port's `Game` branch threw them away, which meant `CheckKarachUpgrade(pc, moraleDiff, levelDiff)` always saw `undefined`: `IE_SPECIFIC` never matched 7 and the whole Dak'kon blade-upgrade chain was dead code for every PST session. The rule now lives in one exported `dispatchGuiScriptFunction(moduleName, fnName, gameType, svc, ...args)` — `Game` gets the facade **and** the arguments, `Container`/`MessageWindow` still get neither, everything else gets the facade — pinned by `r2025-pst-game.test.js` from both sides (the three arguments reach the function and create `nkarach3`; an unbound module with no arguments receives the facade). | `fixed r2025` (r2025) |

## 2026-12-07 · r2024 — PST's bottom HUD found two more table-only bindings (`fixed`)

`pst/MessageWindow.py` and `pst/GUIWORLD.py` are a genuine module cycle upstream (each imports the
other), so they landed together. Between them they read two more `GemRB.*` values that existed only as
inline arrows in the `GemRB` table — the same FA-19 shape, one round later.

| Id    | Severity | Port location                                                                                    | Oracle                                                                            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status                |
| ----- | -------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| FA-20 | P3       | `plugins/GUIScript/GUIScript.js` `GameGetFormation`/`GameGetPartyGold`; `boot.js` `guiScriptSvc` | `GUIScript.cpp:4931–4953` (`GameGetFormation`), `:4877–4887` (`GameGetPartyGold`) | `pst/GUIWORLD.py:89` seeds the formation picker with `GameGetFormation(0)` and `pst/MessageWindow.py:109` prints `GameGetPartyGold()` into the dialog pane's label 0x10000003, but neither binding was importable, so no GUIScript module could reach them and the facade published neither. Both are named exports now, the `GemRB` table delegates to them, and `guiScriptSvc` carries `gameGetFormation`/`gameGetPartyGold` for the facade path the HUD's no-argument `UpdateControlStatus` needs. `r2024-pst-guiworld-messagewindow.test.js` pins the gold under every observable dialog flag and the formation seed/index law. | `fixed r2024` (r2024) |

## 2026-12-07 · r2023 — PST's portrait pane needed three bindings the port never exported (`fixed`)

Porting `pst/PortraitWindow.py` found binding gaps rather than logic errors: three `GemRB.*` functions
exist only inside `GUIScript.js`'s `GemRB` table, so a GUIScript module cannot call them the way every
other ported script calls its bindings (direct import). The pane needed all three, plus one real law the
table lacked.

| Id    | Severity | Port location                                                                                                       | Oracle                                                                                                                                               | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status                |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| FA-19 | P2       | `plugins/GUIScript/GUIScript.js` `setAnimation`/`getSprite`/`gameControlLocateActor`; `boot.js` `guiScriptSvc.roll` | `GUIScript.cpp:3583–3650` (list form `:3610–3619`), `:5650–5700` (`GetSprite`), `:3211–3229` (`GameControlLocateActor`), `:4572–4585` (`GemRB_Roll`) | (1) `GemRB_Button_SetAnimation`'s **sprite-list** form was missing: upstream, when the first argument is a list, builds an `Animation` whose `fps = frames.size() / (cycle / 1000.0)` — the second argument is then a **duration in ms**, not a cycle number — and masks `Animation::Flags::Unused` back out; the port's `setAnimation` accepted a string only, so `pst/PortraitWindow.py:125`'s `Button.SetAnimation([GemRB.GetSprite(pic, -1, cycle, 0)], duration, A_ANI_PLAYONCE)` had no path at all. Only PST calls it. (2) `GetSprite` and `GameControlLocateActor` were table arrows with no exported function, so no GUIScript module could import them; both are now named exports with the table delegating to them (the port's own convention for GUIScript-to-GUIScript seams). (3) the facade had no `roll`, and `PortraitWindow.py:118,124` roll on `random.randint`; `GemRB.Roll` (`Interface.cpp:2250–2265`) is the engine-owned RNG, so `guiScriptSvc` now publishes `roll` (`randint(a, b)` being inclusive is why every call site subtracts one). `r2023-pst-portrait-window.test.js` pins the list form's `fps = frames / (duration/1000)` at both ends of the 500–10000 ms range, the 1-in-30 partner switch, the `Health Bar Settings` bit, the ratio colour/clip, and the empty slot. | `fixed r2023` (r2023) |

## 2026-12-07 · r2021 — Phase 8's BESTIARY and maze items were already done (`verified clean`)

Before porting anything under Phase 8, the three items the plan still listed as open were measured against the
oracle. All three are present and already pinned, so the round's finding is that the _plan_ was stale, not the
code — recorded here so no later round re-audits them blind (rule 18).

- **The GAM BESTIARY block.** `BESTIARY_SIZE` 260 (`Game.h:35,236`) lives at `Game.js:75`; the
  `GetBeastsINI` gate is `Interface.js`'s `getBeastsIni` (Interface.h:465–468); the read is
  `GAMImporter.js:986–993` (GAMImporter.cpp:281–288) and the write carries upstream's PST early return
  (`GAMImporter.js:1332–1339`, PutFamiliars :1163–1186). `gam.test.js:341–367` pins the round trip _and_
  upstream's own four-byte-early read, so the quirk cannot be "fixed" by a future round.
- **The PST maze.** Layouts `Game.js:117–120` (Game.h:138–193), the GAM packer's 26-byte file records vs the
  28-byte in-memory stride (`GAMImporter.js:84–120`, pinned by `r1518-gam-pst-maze.test.js`), and all five
  bindings (`GUIScript.js:3598–3712`) with `r1720-python-bindings-gui.test.js`'s pin for the ME_* law, the
  trap clearing at `-1` and the wall mirroring.
- **`REVERSE_DOOR`, INI spawns, `AUTOMAP_INI`.** `boot.js:4546` inverts the WED's `baseClosed` under the
  feature (AREImporter.cpp:911–915); `Map.js:2998` is `LoadIniSpawn` behind `GFFlags::SPAWN_INI`
  (Map.cpp:2809–2817); `boot.js:1578`/`AreaView.js:99` read the `AUTOMAP_INI` header dword
  (AREImporter.cpp:355–357).

What this round _did_ port is the first PST GUI file (see the r2021 entry in `decisions.md`); the plan's
Phase 8 items 2 and 3 are now marked verified with these cites, leaving only `CRE V2.2` and the PST
milestone's remaining scripts.

## 2026-12-07 · r2020 — the table vendorer assumed every entry is a file (`fixed`)

Vendoring PST's `unhardcoded/pst` set aborted on `EISDIR`: the directory holds a `source/` subdirectory
(upstream's own `baldur.baf` script source) beside its 304 table files, and the generator fed every
`readdirSync` name straight to `readFileSync`.

| Id   | Severity | Port location                                     | Oracle                              | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Status                                |
| ---- | -------- | ------------------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| LB-3 | P3       | `scripts/vendor-unhardcoded.mjs` entry collection | `unhardcoded/pst/source/baldur.baf` | The script listed a game directory's entries and read each as a file. Every set vendored so far (`bg2`, `bg2ee`, `iwd2`, `shared`) is flat, so the assumption held until PST — whose set carries one directory. A directory is not a mountable resource (`ResourceManager` opens resrefs, `Interface.cpp:388–402`), so the fix is to collect `Dirent`s, keep only files and log the skip (`vendor-unhardcoded: skipping non-file pst/source`, rule 12), leaving 304 vendored files. A separate defect the same run exposed: the generator's output is not Prettier-shaped, so regenerating reformatted `bg2.js`/`bg2ee.js`/`iwd2.js` wholesale (~1.3 k changed lines); running the repo formatter on `src/data/unhardcoded/` afterwards returns them byte-identical, which is the check that the regeneration is content-neutral. | `fixed r2020` (`unhardcoded.test.js`) |

## 2026-12-07 · r2019 — an IWD2 boot built bg2's bottom HUD, not its own (`fixed`)

Wiring the last IWD2 script exposed a `sys.path` law the port had not applied to imports: GemRB inserts the
game's own `GUIScripts` dir _before_ the generic one, so `import MessageWindow` inside `iwd2/Game.py` is
IWD2's file. The port's `iwd2/Game.js` imported the shared module by a relative path, which silently chose
bg2's binder for an IWD2 mount.

| Id    | Severity | Port location                                                   | Oracle                                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status                |
| ----- | -------- | --------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| FA-18 | P2       | `GUIScripts/iwd2/Game.js`; `boot.js` `GAME_SCRIPT_MODULES.iwd2` | `iwd2/Game.py:9,18`; `GUIScript.cpp:13232–13245`; `Interface.cpp:752` | `iwd2/Game.py` does `import MessageWindow` and then `MessageWindow.OnLoad()`. With the game dir first on `sys.path`, that name is **`iwd2/MessageWindow.py`** — the file that loads the whole bottom HUD itself (windows 0, 1 and 7 and their aliases) and swaps the two text areas on dialogue. The port's `iwd2/Game.js` imported `../MessageWindow.js` (the shared bg2 binder), and `GAME_SCRIPT_MODULES.iwd2` had no `MessageWindow` entry, so an IWD2 boot loaded GUIW window 12 — the pane the _host_ had already mounted for bg2 — and IWD2's own HUD never existed. `Interface.cpp:752`'s name-resolved `UpdateControlStatus` would likewise have run the shared body. Both now resolve the IWD2 module; `r2019-iwd2-message-window-wiring.test.js` pins the registry (iwd2 → IWD2 module, bg2/bg2ee/bgee → shared), the `EnterGame` call order (party size, mode 2, `mpsave`, then window 0) and the shared module's contrasting window 12, and `r1966`'s pin moved off bg2's window onto IWD2's options pane. | `fixed r2019` (r2019) |

## 2026-12-07 · r2018 — a signed range end collapsed every short known-spell page (`fixed`)

Pinning `UpdateSpellBookWindow`'s last statement against the binding found the port passing a _signed_ range
end where the C binding takes an unsigned one, which changes what `Control::SetValue`'s `Clamp` does with it.

| Id    | Severity | Port location                                         | Oracle                                                    | Finding                                                                 | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----- | -------- | ----------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FA-17 | P2       | `plugins/GUIScript/GUIScript.js` `controlSetVarAssoc` | `GUIScript.cpp:1854–1880`; `Control.cpp:119–146, 179–200` | The binding parses `min`/`max` as unsigned ints (`PARSE_ARGS(args, "OOO | II", …)`), and `iwd2/GUISPL.py:241`passes`known_cnt - 8`, i.e. a negative number on any page shorter than eight spells. Upstream wraps it to `0xfffffffb`, so `Control::SetValue`'s `Clamp(value, 0, 0xfffffffb)`keeps the current scroll position. The port handed`-5`to`bindDictVariable`, whose `setValue`clamps with`Math.max(min, Math.min(max, v))`—`Clamp(1, 0, -5)`answers 0, so the known-spell column jumped back to the top whenever the page was short, and the`SpellTopIndex`association then mirrored that 0 into the dictionary (losing the player's scroll). Both bounds are now wrapped with`>>> 0`in the binding, as the C parse does;`r2018-guispl-window.test.js`pins`[0, 0xfffffffb]` and the surviving scroll value for a three-spell page. | `fixed r2018` (r2018) |

## 2026-12-07 · r2016 — two seams the IWD2 inventory window needs read names nobody publishes (`fixed`)

Porting `iwd2/GUIINV.py`'s window pair meant porting the three laws it reads, and two of them were broken in
a way only a real boot would show — both are the same error family: a _name-based_ seam that the port's
camelCase facade never answers, hidden by has-optional-call syntax (`?.()`) that turned the miss into a
silent zero.

| Id    | Severity | Port location                                                                    | Oracle                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status                |
| ----- | -------- | -------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------- |
| FA-15 | P2       | `GUIScripts/iwd2/GUIINV.js` `updateQuickSlots`; `boot.js` `getEquippedQuickSlot` | `GUIINV.py:150–160`; `GUIScript.cpp:11004–11028` | The `Equipped` variable was read as `pc.getEquippedQuickSlot()`. No such method exists on `Actor` (only `setEquippedQuickSlot`), so the optional call answered `0` and IWD2's quick-weapon radios always painted slot 0 as selected. The underlying binding was wrong too: `GemRB.GetEquippedQuickSlot(pc, NoTrans)` returns the equipped _inventory_ slot by default and the **quick index 0–3** when `NoTrans = 1` — the map through `PCStats.QuickWeaponSlots` and the `core->FindSlot(ret)` tail were both missing, and the port ignored the second argument. Both are now faithful (the binding maps quick slot → index → `i + Inventory::GetWeaponSlot()`, `FindSlot` when there is no PCStats), `updateQuickSlots` calls it with `noTrans = 1`, and `r2010`'s pin moved onto the binding. | `fixed r2016` (r2016) |
| FA-16 | P2       | `GUIScripts/iwd2/IDLUCommon.js` `getRace`                                        | `GUICommon.py:256`, `GUIScript.cpp:6118–6147`    | `getRace` read `svc.GetPlayerStat`, the _Python-side_ spelling. The facade `boot.js` publishes is `getPlayerStat`, so on a real boot both stats answered 0: the race id became 0, `findTableValue("ID", 0)` missed, and `GetRaceRowName` returned `null` — which the new IWD2 paperdoll arm then fed to `avprefr`, i.e. every IWD2 character would have fallen back to the elven `CEMB1` doll. It now reads `svc.GetPlayerStat ?? svc.getPlayerStat`, exactly like the other ported seams that accept either spelling. Found while porting `GetActorPaperDollIWD2` (`PaperDoll.py:85–115`), which was itself a `"pending"` stub returning `""`.                                                                                                                                                  | `fixed r2016` (r2016) |

## 2026-12-07 · r2015 — the container button called a host hook upstream does not have (`fixed`)

Finishing FA-13's coverage read (the three IWD2 branches) found all three present — and one branch that
was not faithful: the container arm's press went through **`svc.openBag(resref, pc)`**, a hook that only
`apps/game` supplied (`gui-window.js`), while upstream's `OpenItemWindow` (`InventoryCommon.py:953–958`)
is exactly `GemRB.EnterStore(ResRef)`. A host hook for a mechanism the engine already owns is the rule-13
stand-in shape, and outside the browser host (a headless boot, another host, a future native surface) the
press was a `TypeError` with nothing logged. Nothing about the visible caption or the `ItemPress` order
was wrong; the _seam_ was. It is gone: both sites call a ported `openItemWindow(svc, entry)` that runs
`PY_BINDINGS.EnterStore` → `Interface::SetCurrentStore` + `EF_OPENSTORE` (`GUIScript.cpp:7047–7060`), the
flag `Interface::HandleEvents` turns into GUISTORE's `OpenStoreWindow` (`Interface.cpp:773–776`), and the
host's `openBag`/`onOpenBag` pair is deleted. `GUISTORE.py` reads "was this opened from the inventory"
off the `WIN_INV` view itself (`GUISTORE.js:498`, `:2030`, `:2107`: `svc.inventoryMode ?? Boolean(view("WIN_INV", svc))`),
so the host flag the seam carried was redundant and no behaviour depended on it. `Interface::SetCurrentStore`
also gained the rule-12 log upstream is missing (`Interface.cpp:3527` is silent when the store is absent).

| Id    | Severity | Port location                                                            | Oracle                                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status                 |
| ----- | -------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| FA-14 | P2       | `GUIScripts/InventoryCommon.js` container arm; `apps/game/gui-window.js` | `InventoryCommon.py:504–514, 953–958`; `GUIScript.cpp:7047–7060` | The container branch's two call sites (`:505` GE_ALWAYS_OPEN_CONTAINER_ITEMS, `:1001` the caption's press) called `svc.openBag(entry.ItemResRef, pc)`. `openBag` exists nowhere in the engine: it was a host-only hook (`apps/game/gui-window.js` → `services.onOpenBag` → a direct store-pane open), and its `win().closed` ordering hid that the engine's own chain never ran. Upstream has no hook — `OpenItemWindow` is `GemRB.EnterStore(ResRef)`, which is `SetCurrentStore` + `EF_OPENSTORE` and lets `HandleEvents` call GUISTORE. Fixed by the ported `openItemWindow` helper (both sites), the deletion of the host stand-in pair, and INV-15 (`r1887-item-info-window.test.js`) pinning current-store + `EF_OPENSTORE` + the `ItemPress` close, with `gui-item-description.test.js` moved onto the same law. | `fixed r2015` (INV-15) |

## 2026-12-07 · r2014 — `DisplayItem`/`UpdateItemDisplay` are inlined, not missing (`disproven`)

r2013 closed by saying `DisplayItem` (`InventoryCommon.py:369–381`) and `UpdateItemDisplay`
(`:383–520`) were "genuinely absent". Looking for the flag constant instead found the behaviour: the
port implements that whole window as **`openItemInfoWindow(svc, button, ground)`**
(`InventoryCommon.js:891`), whose header says so in the port's own words — "OpenItemInfoWindow /
UpdateItemDisplay (InventoryCommon.py:376–553, 571–603), BG2". Upstream splits the window into a
caller (`DisplayItem` computes the itemtype) and a body; the port folded both into one exported
function and named it after the _other_ upstream entry point. Nothing is missing; the naming is.

| Id    | Severity | Port location                                        | Oracle                       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status      |
| ----- | -------- | ---------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| FA-13 | P2       | `GUIScripts/InventoryCommon.js` `openItemInfoWindow` | `InventoryCommon.py:369–553` | The window exists once, as `openItemInfoWindow` (`:891`), and it is the BG2 shape: it reads the slot itself (`readSlot`), resolves the item, and paints name/icon/description/Identify/Abilities/Use/Talk in one body. What must be checked against the oracle is not existence but **coverage**, because upstream's body has three game branches the port's single body may not have carried: the description icon is skipped for IWD1/IWD2 (`:439–446`), the container button text is 24891 on IWD2/HOW and 44002 on BG2/EE (`:512–517`), and spell learning is gated by `IE_LEVELMAGE` on IWD2 instead of by class name (`:502–508`). Until that read is done, IWD2's right-press info window is _assumed_ correct, not proven. Census rule (FA-12) held: the call site found the behaviour; the export-name search had hidden it behind a different name. | `disproven` |

## 2026-12-07 · r2013 — the "five missing item helpers" were a grep artefact (`disproven`)

r2012 measured the item-description window's dependencies by searching `packages/engine/src` for
`export function <Name>` and concluded that `ItemPress`, `ConsumeItem`, `OpenItemWindow`,
`DialogItemWindow` and `AbilitiesItemWindow` were missing. Re-checking before porting them (`r2013`)
shows all five exist — the search key was wrong, not the port. The shared `InventoryCommon.js` keeps
them as **private helpers** behind its exported windows, which is why an "exported functions" probe
could not see them.

| Id    | Severity | Port location                                  | Oracle                                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status      |
| ----- | -------- | ---------------------------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| FA-12 | P3       | `GUIScripts/InventoryCommon.js` (five helpers) | `InventoryCommon.py:363–368, 872–878, 953–958, 960–968, 1036–1071` | Every helper r2012 listed as missing is present, and three of them under different names than the oracle's: `itemPress` (`:882` — "run the action, then close the window"), the `ConsumeItem` body inline at `:963` inside the quick-item use path (`UseItem(pc, slot, 0, 5)` with header 0 and force 5), `dialogItemWindow` (`:1222`, through `svc.executeStringForActor`), `openAbilitiesWindow` (`:1232`, `AbilitiesItemWindow`) and `openErrorWindow` (`:1211`). `OpenItemWindow` needs no wrapper at all: the port calls `PY_BINDINGS.EnterStore(gs, bagItem.ItemResRef)` where upstream calls `GemRB.EnterStore` (`:498`). What is genuinely absent is the pair r2012 was _aiming_ at: `DisplayItem` and `UpdateItemDisplay` — the description window's own body. The lesson is the probe, not the file: a dependency census must search the file for the _behaviour_ (the call, the comment, the binding), never for the export keyword, because the port hides internal helpers behind its public windows on purpose. | `disproven` |

## 2026-12-07 · r1995 — the picker's learn call passed a book _type_ where the actor wants a _mask_

Porting `LUSpellSelection.py`'s IWD2 layout made the picker's Done path reachable, and two of its calls
turned out to misread the boundary between GemRB's Python API and the actor methods behind it.

| Id    | Severity | Port location                                      | Oracle                                               | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status        |
| ----- | -------- | -------------------------------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-10 | P2       | `GUIScripts/LUSpellSelection.js` `SpellsDonePress` | `LUSpellSelection.py:264`, `GUIScript.cpp:6005–6030` | Upstream calls `GemRB.LearnSpell(pc, ref, 0, sbt)` with `sbt = SpellBookType if IWD2 else -1`, i.e. a **book type**; the binding turns that into the actor's book _mask_ (`bookmask = 1 << booktype`). The port handed `sbt` straight to `pc.learnSpell(ref, 0, sbt)`, so an IWD2 pick was learned with mask 1 (book 0, bard) instead of the class' own book — the spell landed in the wrong book and the known-spell filter kept offering it. Fixed by shifting at the call (`1 << spellBookType`); the `-1` classic limb already means "every book". Pinned by `r1995-iwd2-picker.test.js`.                                                        | `fixed r1995` |
| FA-11 | P2       | `GUIScripts/LUSpellSelection.js` `ShowKnownSpells` | `LUSpellSelection.py:331–336`                        | The memorisation pass refetches the spell list through `GetMageSpells(KitMask, Alignment, SpellLevel+1, Class)`, and the port's `startMemorization` omitted the fourth argument. On IWD2 that argument is what names the `listspll` column (`GetIWD2Spells` → `Classes[baseClass-1]` → `SPLTYPE`), so the walk logged "no base class given" and the memorisation page came up empty — no spell could be picked, so a wizard's chargen memorisation step could never be spent. Fixed by passing the same `classId` the learn page uses. Pinned by `r1995-iwd2-picker.test.js` (an IWD2 wizard chargen learns, memorises and continues to `CharGen7`). | `fixed r1995` |

## 2026-12-07 · r1993 — the IWD2 priest walk learned into the classic book

Porting `iwd2/Spells.py` made `Spellbook.LearnPriestSpells` reachable on IWD2 for the first time, and the
port's IWD2 branch was still the placeholder written when only the classic games had a caller: it kept
`booktype = IE_SPELL_TYPE_PRIEST` and learned with the plain `LearnSpell(pc, spell)` form.

| Id   | Severity | Port location                                 | Oracle                                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status        |
| ---- | -------- | --------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-9 | P2       | `GUIScripts/Spellbook.js` `learnPriestSpells` | `Spellbook.py:749–773`, `LearnPriestSpell` `:738–748` | Upstream's third argument is **overloaded**: a classic game passes the cleric/druid class flag and the book is `IE_SPELL_TYPE_PRIEST`, while IWD2 passes the **book type** (`booktype = mask`, `:756–760`) and drops the class mask to 0. The port treated it as a class flag on both games, so every IWD2 priest spell would have been looked up (`HasSpell`) and learned into the _classic priest_ book instead of the cleric/druid/domain book the character actually casts from — `hasSpell(pc, 0, level, ref)` answers -1 forever, so the walk would re-learn the whole list on every level-up, into a book nothing reads. It also learned with `LearnSpell(pc, spell)` (no book type) where `LearnPriestSpell` names the book on IWD2, and it had no domain limb. Fixed: `booktype = mask` on IWD2 with `classFlag = 0`, `IE_IWD2_SPELL_DOMAIN` books read `listdomn` through `GetLearnableDomainSpells`, and the three `LearnPriestSpell` forms (`:738–748`) are their own function. Pinned by `r1993-iwd2-spells.test.js`. | `fixed r1993` |

## 2026-12-07 · r1992 — the Feats callback seam could never reach the IWD2 module

Porting `iwd2/Feats.py` (whose seven `Check_*` functions are upstream's custom requirement callbacks)
exercised `GemRB.CheckFeatCondition`'s callback path for the first time. Two port-side seams were wrong,
and both failed quietly because the binding degrades to "Callback failed" instead of throwing.

| Id   | Severity | Port location                          | Oracle                                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Status        |
| ---- | -------- | -------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-8 | P2       | `boot.js` `guiScriptSvc().feats` proxy | `GUIScript.cpp:10216–10224` (`RunPyFunction("Feats", …)`) | The proxy resolved the callback with the two-argument `resolveGUIScriptFunction("Feats", name)`, which consults only the **flat** table — the one holding bg2's shared scripts. IWD2's `Feats` lives in its own directory (`GUI_SCRIPT_GAME_DIR` overlay), so every `Check_*` requirement would have resolved to `undefined` and `CheckFeatCondition` would have answered "Callback failed" for every feat that uses a callback (`Check_AnyOfThree`, `Check_IsCaster`, `Check_Cleave`, …), silently disabling those feats' gating. It also passed the actor without the facade, which the ported modules need where the Python reached the `GemRB` module global. Fixed: the lookup is game-aware (`resolveGUIScriptFunction("Feats", name, gameType)`) and the resolved function is called with the facade first. Pinned by `r1992-iwd2-feats.test.js`. | `fixed r1992` |

## 2026-12-07 · r1988 — a 2DA cell added to a stat as text

`FinishLevelUp` (iwd2/GUIREC.py:1456–1465) is the first caller that exercises
`IDLUCommon.AddResistances`, and its writes came out as strings: `"05"`, `"0"`, `"0NaN"`-shaped values
instead of numbers. The 2DA plugin's `queryField` answers the cell _text_; GemRB's `Table.GetValue`
with no type converts a numeric cell to a number. Two arithmetic sites read the text.

| Id   | Severity | Port location                                                                            | Oracle                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status        |
| ---- | -------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-4 | P2       | `iwd2/IDLUCommon.addResistances` (`:36–37`), `iwd2/IDLUCommon.setupSavingThrows` (`:62`) | `GUIScript.cpp:630–672` (`Table_GetValue` default type) | `AddResistances` computed `base + extra` with `extra` read through `queryField`, i.e. a **string**: `10 + "5"` is `"105"`, `0 + "5"` is `"05"`. Every class/race resistance an IWD2 actor gained was therefore stored as text, and `SetupSavingThrows`'s racial bonus wrote the cell text straight into the save stat. Both now read through `queryFieldSigned` (falling back to `Number(queryField)` on a stub without it), the number `Table.GetValue` answers upstream. Pinned by `r1988-iwd2-finish-levelup.test.js` (the clssrsmd row lands as `[IE_RESISTFIRE, 5]`). | `fixed r1988` |

## 2026-12-07 · r1983 — the damage-opcode dict published the C++ field name

Found while porting `iwd2/GUIREC.DisplayWeapons`, whose damage block reads `dos["NumDice"]`. The port
builds the `DamageOpcodes` tuple inside `Item.getDamageOpcodesDetails` — the C++ struct's field is
`DiceThrown` (`Item.cpp:284`) — and hands it straight to the report, skipping the dict translation that
`GetCombatDetails` performs. No consumer existed yet, so nothing failed loudly: the first reader would
have printed `undefined+1d6` and a damage potential of `NaN-NaN`.

| Id   | Severity | Port location                           | Oracle                                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ---- | -------- | --------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-3 | P2       | `core/CombatDetails.js` `DamageOpcodes` | `GUIScript.cpp:12170–12178`, `Item.cpp:279–289` | The C++ builds `DMGOpcodeInfo` (field `DiceThrown`) and _then_ copies it into a Python dict under the key `NumDice` (`:12176`). The port skipped the second step, so `report.DamageOpcodes[i].NumDice` was `undefined` — every consumer of the record's damage rows (`iwd2/GUIREC.py:607–633`) would have printed `undefined+NdM`. Fixed by translating the tuple in `getCombatDetailsReport` (where `GetCombatDetails` lives), leaving `Item.getDamageOpcodesDetails` on the struct's own field names; pinned by `r1983-iwd2-weapons.test.js`. | `fixed r1983` |

## 2026-12-07 · r1977 — two silent-null families in the IWD2 chargen path

Porting `iwd2/CharGen9.py` exercised the two helpers the chargen family had just gained, and both were
returning nothing: the table lookups called a method no table has, and the GemRB stat bindings handed a
party slot to seams that take an actor. Neither path could fail loudly — the first was hidden behind
`?.`, the second behind the player object's own default zeros — which is why both survived their own
tests (the stubs modelled the same wrong shape).

| Id   | Severity | Port location                                                                                                                                                      | Oracle                                                                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ---- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-1 | P2       | `iwd2/IDLUCommon.getRace`, `iwd2/CharOverview.appendOverviewDetails` (`:117`, `:135`, `:108`)                                                                      | `TableMgr.h` `FindValue` (row index), `GUICommon.py:256`, `IDLUCommon.py:41–46`               | `getRace` and two overview lines called `table.findValue(...)`. The port's table is `findTableValue` — `findValue` exists on `IDSImporter` and `SymbolMgr` only, never on a 2DA — so the optional call returned `undefined` and **every IWD2 race lookup came back null**: no race row in the overview, no `racersmd` resistances, and `strtxp` xp looked up under an empty row. One more line passed `GTV.INT` to a two-argument `queryField` and rendered the raw strref number as text. Fixed: `findTableValue` (index or -1), the alignment/class rows guarded on `>= 0`, and the UPPERCASE cell coerced to a strref. The r1976 test stub had modelled `findValue` itself, so it is now `findTableValue` returning an index — the same shape as the engine. | `fixed r1977` |
| FA-2 | P2       | `GUIScript.js` PY_BINDINGS: `GetPlayerStat`, `SetPlayerStat`, `CreateItem`, `FillPlayerInfo`, `SetEquippedQuickSlot`, `ChargeSpells`, `RemoveSpell`, and `actorOf` | `GUIScript.cpp:1180–1200` (`GET_ACTOR_GLOBAL`), `:5600`, `:6294`, `:8613`, `:10930`, `:11645` | Upstream's bindings take a **global id**; the port aliased them straight onto camelCase seams that take an actor. So `GemRB.GetPlayerStat(GetVar("Slot"), IE_SEX)` read `undefined.stat` and answered 0 (a phantom stat: `CharOverview`'s sex/kit/alignment reads, `IDLUCommon`'s base saves and resistances), and `SetPlayerStat`/`CreateItem`/`RemoveSpell` threw `TypeError` on the first write. Fixed by resolving through `actorOf` in each binding, and `actorOf` now passes a live actor through unchanged (the port's own modules hold actors and call the same seams). Pinned by `r1977-iwd2-chargen9.test.js` (the "resolve a slot before reading" case goes through the real bindings).                                                              | `fixed r1977` |

## 2026-12-07 · r1963 (b) — DISPROVEN: the IWD opcode table has no missing rows

A one-line regex over upstream's `effectnames[]` (`IWDOpcodes.cpp:307–322`) reported four rows absent
from the port's `buildIwdOpcodes` list — `IWDMonsterSummoning`, `SummonShadowMonster`,
`SummonCreature2` and `PreventAISlowDown`. It looked like three ported-but-unregistered handlers (dead
code) plus one gap. It was wrong, and the round says so instead of quietly dropping the claim.

| Id    | Severity         | Port location                     | Oracle                   | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Status            |
| ----- | ---------------- | --------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| IWD-1 | P4 (measurement) | `IWDOpcodes.js` `buildIwdOpcodes` | `IWDOpcodes.cpp:307–322` | **Disproven.** Three of the four "missing" rows were formatting artefacts: those `makeEffectDesc` calls are written across several lines, so the single-line regex could not see them — the registry already carried all three, with the same flag words. The fourth, `PreventAISlowDown`, is commented out upstream ("same as bg2"), so it is not a row at all. Re-measured with a line-aware parse and a duplicate count: **113 registered = 113 active upstream rows, no duplicates, and all 370 names in IWD2's `effects.ids` resolve**. The regression guard is now in the tests (`r1963-iwd-summon-opcodes.test.js`: no duplicate names, exact count, ids coverage), so the same mistake cannot recur silently. | `disproven r1963` |

## 2026-12-07 · r1963 — the V2.2 CRE tail: GemRB and NearInfinity disagree by two bytes

Recorded while writing [`specs/cre-v22.md`](specs/cre-v22.md), before any V2.2 reader exists. It is a
**source contest**, not a port bug yet: the two references describe the IWD2 creature record's tail at
different offsets, and the third reference is silent.

| Id   | Severity       | Port location                     | Oracle                                                                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Status                            |
| ---- | -------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| CR-1 | P3 (blocks 2b) | `docs/engine/specs/cre-v22.md` §4 | `CREImporter.cpp:1599–1602` vs `NearInfinity: src/org/infinity/resource/cre/CreResource.java:1370–1382` | Counting from byte 60, GemRB's sequential reads put the EA/general/race/class/specific/sex block at **894**; NearInfinity's offset table puts the same six bytes at **892**. The difference is one extra `u16` read after the 746-based 15-byte unknown block: NI has unknown(15) + 4 one-byte fields + `u16` + skill points + 124 unknown; GemRB has the same plus a second `u16` (`str->ReadScalar(tmpWord)` twice). IESDP's `cre_v2.2.htm` documents only the first ~0x62 bytes, so it cannot arbitrate. A two-byte drift would misread EA/class/alignment/scriptname for every IWD2 creature, which an engine that ships IWD2 cannot have — so one reading of the preceding bytes is wrong. Settling it needs one real IWD2 CRE (read the NUL-padded scripting name at 908 vs 910; the IDS bytes before it identify the true offset). No IWD2 data exists in `_blobs_` (rule 2), so the question is recorded rather than guessed. | `open (blocked: needs IWD2 data)` |

## 2026-12-07 · r1962 — a nameless creature had no script name (and the ARE branch crashed on it)

While pinning the `RULES_3ED` actor branch the port threw
`Cannot read properties of undefined (reading 'toLowerCase')` on a synthetic CRE that carries no
scripting name — most monsters. `Actor::scriptName` is an `ieVariable` upstream, a char buffer that
always exists, so `GetScriptName()` can be compared without a guard.

| Id   | Severity | Port location        | Oracle                                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status        |
| ---- | -------- | -------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| SC-1 | P2       | `CREImporter.js:328` | `Scriptable.cpp:86–88`, `Strings/CString.h:236` | `importCreature` assigned `parsed.scriptName` verbatim, which is `undefined` when the CRE's 32-byte scripting-name block is all NULs, clobbering the empty string `Scriptable`'s ctor sets. Every later `.toLowerCase()`/`.startsWith()` on the name then threw: `AREImporter.cpp:1159`'s Troll_11 comparison, `Game::FindNPC`, `Matching.cpp`'s name checks. Fixed at the source with `?? ""` (faithful: upstream's buffer is never absent); pinned by `r1962-iwd2-are-branches.test.js`. | `fixed r1962` |

## 2026-12-07 · r1960 — Phase 4 closes: the CRE write path, closed by counting

The last open slice of Phase 4's item 8 was "the `CREImporter` write path for each version". Rather
than port versions speculatively, the round measured which versions BG2:EE actually ships: a probe over
the real `data/Creature.bif` (local-only, `grb-tmp/`) found **3205 CRE entries, 3205 with the `CRE V1.0`
signature**. So the writer's V1.0/V1.1 support _is_ the BG2:EE write path, and `ee-real-data.test.js`
already re-checks it byte-for-byte against that corpus.

V1.2 (PST) and V2.2 (IWD2) stay unported — and they fail loudly rather than silently:
`exportCreature` throws `UnsupportedFormatError(`Cannot write CRE version ${version}`)`
(`CREImporter.js:483–484`), which is the rule-12 shape a later phase wants when it reaches those games.

With that, §7.2 item 8's three slices are all dispositioned (the other two: `LevelUp`/`DualClass` read
and pinned across r1894–r1917; the `Map.js` debug rasters confirmed present at r1894), and **Phase 4
closes**. `verify-status` reports 966 ports, **0 unchecked**, 0 unsupported markers — the exit
criterion §7.3 asked for.

## 2026-12-07 · r1959 — LB-1 file 19, the last one: `Actor.cpp` and the pairing bias

`core/Scriptable/Actor.cpp` is the largest file in the port (376 census rows, 15 documented folds).
Re-baselined **95 → 99**. Its five flags are all explained and neither is a missing branch.

| Id   | Severity         | Port location                     | Oracle                                    | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Status             |
| ---- | ---------------- | --------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| AC-2 | P4               | `Actor.getArmorSkillPenaltyParts` | `Actor.cpp:11382–11427`, `Inventory.h:94` | The armour/shield magical-item test compared `item.Flags & 0x4000` in two places, with `IE_INV_ITEM_MAGICAL` only in a trailing comment. The port already had the named flag (`IE_INV_ITEM.MAGICAL`, exported from `Inventory.js`) and Actor.js already imported the enum for other flags. Now both sites read `IE_INV_ITEM.MAGICAL` with the `Inventory.h:94` cite — fourth magic-number fix of the sweep, after `TargetMode.Pick`, `DNJ.JUMP` and `HEURISTIC_WEIGHT`/`STEP_RADIUS`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `fixed r1959`      |
| MS-3 | P4 (measurement) | `scripts/port-depth.mjs`          | —                                         | The census pairs each upstream row to **one** JS definition by name. A body ported as a thin public entry plus a named helper therefore reads `SHALLOW` even when every upstream branch is carried by the helper: `OverrideVVC`'s six static `EffectRef`s became the module `OVERLAY_REFS` table; `UpdateDrawingState`'s whole `vvcQueue` walk (the disable-overlay skip, the `STATIC` pos, the erase-one-from-`vfxDict`, `P_RELEASE`) lives in `updateVvcCells`; `GetArmorSkillPenalty`'s 39 upstream LOC live in `getArmorSkillPenaltyParts`, the r1641 split of the ref and value overloads (wave-7 F19). This is the _pairing_ sibling of MS-1 (scan-shaped bodies) and MS-2 (folded rows) — with one difference worth stating: it is also the class FD-1 fixed on the feature side, so if the flags ever need to be zero for a gate, extending the one-level helper walk to the branch metrics is the change to make, and the reason it was _not_ made here is that it would score helpers twice when a helper serves two rows. | `documented r1959` |

With this file, **LB-1 is complete**: all 20 class-based partial files have been re-read (or their
existing audit re-verified) and carry `portPercent: 99`, the schema ceiling while `status` is
`partial`. Depth 59.1 % of a 64.9 % ceiling = 91.1 % of reachable, the residue being MS-1/MS-2/MS-3
rather than missing law.

## 2026-12-07 · r1958 — LB-1 files 15–18: four files whose flags were already closed

A batch re-baseline: each of these four was audited in Phase 1, each now censuses **0 flags / 0
unresolved**, and each carries one documented fold or none. Nothing to fix, so the round is the ledger
catching up — with the numbers written down so the next reader does not need to re-measure.

| File                             | Rows | Folded | Depth  | Ceiling | Reachable  | Was  |
| -------------------------------- | ---- | ------ | ------ | ------- | ---------- | ---- |
| `core/EffectQueue.cpp`           | 102  | 1      | 58.3 % | 60.4 %  | **96.6 %** | 95 % |
| `core/Scriptable/Scriptable.cpp` | 65   | 0      | 61.6 % | 63.0 %  | **97.8 %** | 97 % |
| `core/GUI/GameControl.cpp`       | 96   | 1      | 65.8 % | 66.5 %  | **98.9 %** | 98 % |
| `core/Scriptable/Movable.cpp`    | 30   | 0      | 60.9 % | 62.5 %  | **97.5 %** | 95 % |

The one thing this round _did_ change is `Movable`'s last flag, which was documentation: upstream has
two `SetOrientation`s — `(value, slow)` (`Movable.cpp:95–105`) and the one-line geometry form
`(from, to, slow)` that delegates through `GetOrient` (`:107–110`). The port cannot overload, so the
geometry form carries its own name; both spans are now cited at both bodies, and the merge is stated
where a reader meets it (the same treatment as `StatePolygon` and `GetWeaponSlot`).

Worth recording from the audits rather than re-derived here: `EffectQueue` is at 96.6 % because only
1522 of its 2521 lines are body LOC, and its remaining rows (`AddEffect`'s dispatch and the factored
`applyAndKeep`, `Cleanup`, `CheckProbability`, the one-line ref wrappers) were each read branch by
branch; `GameControl`'s seven flags were _documentation_ (four draw-path spans cited a different body,
`HandleDoor` ran past its brace, three functions carried two `/** */` blocks) and its one real gap —
`OnMouseOver`'s portrait-button pulse behind a host hook boot wired to `null` — became engine code at
r1821; `Scriptable`'s audit found a missing TRIGGERS trace in `SetLastTrigger` (`:642–657`).

## 2026-12-07 · r1956–r1957 — LB-1 files 13–14: `Spellbook.cpp` and `Projectile.cpp`, verified clean

Two re-baselines with no defect between them, so they share one section. Both were audited in Phase 1
(r1781 and r1778) and the census now finds a single flag in each; every flag was re-read this round.

**`core/Spellbook.cpp` — 92 → 99.** 59 rows, 0 unresolved, 0 folded, depth 64.8 % of a 66.0 % ceiling =
**98.2 % of reachable**. The one flag is `GetSpellInfoSize` (`:986–1003`): upstream's lazy
`if (!i) GenerateSpellInfo()` then `if (!type)` size-or-mask is the port's `if (spellinfo.length === 0)`
then `if (!type) return length`, with the same `1 << type & mask` count — branch counts are equal (3/3),
the LOC ratio is only lower because the reverse `while (i--)` becomes a `for…of`. The audit's one real
defect there (S-1, `RemoveSpell` sweeping memorization by the parsed id instead of the matched resref,
and never clearing `spellinfo`) was fixed at r1781 with three pins.

**`core/Projectile.cpp` — 94 → 99.** 71 rows, 0 unresolved, 0 folded, total missing depth **11 points**,
depth 64.8 % of a 65.3 % ceiling = **99.2 % of reachable** — the closest to complete of any LB-1 file.
Its one flag is the documented `SetTarget` overload merge (`:835–839`, the two-line free function the
class method replaces). The two rows that carry any gap are faithful in a way worth naming:
`UpdateChildren` (`:1443–1453`) is `children.filter(c => { c.update(); return c.isStillIntact(); })`,
exactly upstream's update-then-erase loop — and it is a textbook MS-1 case, scoring 0 branches against
upstream's 2; `GetEllipseOffset` (`:2171–2177`) keeps the integer arithmetic, `2 * trunc(sqrt(trunc(a*b/c)))`
being C++'s int division plus the `static_cast<int>` of the sqrt.

## 2026-12-07 · r1955 — LB-1 file 12: `GameScript.cpp`, where 43 % of the file lives elsewhere

`core/GameScript/GameScript.cpp` has the lowest depth in the whole census (18.2 %) and the plan's §4
order singled it out: "the ledger says only the debug dumps remain, but the census finds the JS
carrying a fraction of upstream's branch shape". The truth is neither: **14 of its 36 rows are
documented folds**, carrying 340 of the file's 788 upstream LOC (43 %), and the whole file's missing
depth is **11 points**. The port does not carry that fraction — `ScriptTables.js` and
`GameScript.js` do, as the fold reasons say (`SetupTriggers`/`SetupActions`/`SetupObjects` →
`createOpcodeTable`, four `Setup*` rows → `applyOverrides`/`applyFlags`, the two `InitializeObjectIDS`
rows → `readObjectLayouts`, `FindIdentifier`/`CheckSynonym` → the identifier and function-identity
lookups).

| Id   | Severity         | Port location            | Oracle | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status             |
| ---- | ---------------- | ------------------------ | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| MS-2 | P4 (measurement) | `scripts/port-depth.mjs` | —      | A **folded** row contributes its upstream LOC to the denominator and nothing to the numerator, so a file whose laws live in a shared table module reads low no matter how faithful it is. This is the mirror of MS-1 (r1952, the scan-body bias): one depresses bodies that are written idiomatically, the other depresses files that are structured to share. A fold-heavy file's depth must be read next to the fold census — `GameScript` is 18.2 % of a 32.8 % ceiling _with_ 43 % of its LOC folded; its 22 carried rows are at 100 % of their branch shape (total gap 11 points). | `documented r1955` |

The three rows that do carry a gap were read: `CacheScript` (`:1816–1849`, 5 points) hands the
byte-level read to the BCS parser and adds a rule-12 log where GemRB is silent (`:1828–1830`);
`Response::Execute` (`:2142–2173`, 3 points) keeps all three action-flow limbs — `AF_IMMEDIATE`-or-
`AF_SCR_INSTANT`, `AF_NONE`, `AF_MASK` — and turns upstream's `static bool startActive` latch (`:2144`)
into a per-call question, documented at the body for the AC-1 reason; `CheckSleepException`
(`:2209–2220`, 2 points).

Re-baselined **91 → 99** (LB-4's schema ceiling).

## 2026-12-07 · r1954 — LB-1 file 11: `Map.cpp`, a false FEATURE-DROP, and a dead gate

`core/Map.cpp` (156 rows, 2188 body LOC) had five flags. Four are artifacts; the fifth was a bug in
the instrument, and chasing the two other FEATURE-DROPs it left repo-wide turned up a true (if narrow)
deviation in `Actor`.

| Id   | Severity         | Port location              | Oracle              | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status             |
| ---- | ---------------- | -------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| FD-1 | P4 (measurement) | `scripts/port-depth.mjs`   | `Map.cpp:509`       | `Map::UpdateScripts` asks `core->HasFeature(GFFlags::RULES_3ED)` inline; the port asks `this.#isThirdEdition(game)`, whose body names the flag. The census scanned only the paired body, so a correctly ported feature branch read as `FEATURE-DROP` — and rule 15 makes that flag the one nobody may wave away. The scan now follows **one level** of called helpers (`helperBodiesFor`, bounded, no recursion) and `Map`'s row is clean. Two FEATURE-DROPs remain repo-wide and both are explained: `Interface`'s is the class-vs-constructor pairing (the flag is ported at `Interface.js:1279`), `Actor`'s is AC-1 below.                    | `fixed r1954`      |
| AC-1 | P4               | `CFGCache.currentGameType` | `Actor.cpp:271–277` | Upstream's `Actor::Actor` calls `InitActorTables()` only when `CFGCache.currentGameType != core->config.GameType` — once per process per game type, with a static `maxProjectileCount` beside it. The port declares `currentGameType` and **never reads or writes it**: `initActorTables(gameData)` is a pure function the boot assembly calls per boot (`boot.js:3549`), so a second game type in one process re-derives the tables rather than reusing the first game's. That is the safer behaviour, but the field's comment claimed a gate that does not exist. Comment rewritten to state the deviation; the field stays for struct parity. | `documented r1954` |

The four SHALLOW flags, each read against its span: `SelectObject` (`:86–142`) has **equal branch
counts** (13/13) — C++ spreads the height extraction over if/else blocks, the port uses ternaries and
one `Math.min` chain with the same comparison precedence; `GetColor` (`:159–174`) returns a module
table verified colour by colour against `includes/RGBAColor.h:95–107`; `GetActorCount` (`:1987–1999`)
and `GetScriptableByDialog` (`:2098–2126`) are scans whose **order** is preserved — actors, then the
`INFOPOINT_DIALOGS` gate, then infopoints, then doors.

Re-baselined **90 → 99**. Depth 59.2 % of a 62.2 % ceiling = 95.2 % of reachable.

## 2026-12-07 · r1953 — LB-1 file 10: `PathFinder.cpp`, the row the audit only named

`core/PathFinder.cpp` was audited at r1782 (33 rows, 12 flags → 1) and its ledger said 85 %. The census
now reports 0 flags and the file needs no doc work — but the audit's closing line, "the remaining and
largest rows (`FindPath` 193→157, `AdjustPosition*`) … r1231–r1236 already read and pinned", was the
one claim that had not itself been re-read, and `FindPath` carries **43.7 of the file's 57.7 missing
depth points** on its own. So this round read it statement by statement. No defect.

What the read _did_ verify, rather than assume:

- **The loop is bounded by upstream's own limit** (rule 21): one timeout check every
  `ITERATION_FREQUENCY_OF_CHECKING_TIMEOUT = 25` iterations against
  `FindPathTimeThresholdMs = 15 * 1000` (`:429–442`). The port's `++iterations % 25` matches, and the
  arithmetic is `elapsed > 15000` — a port-invented smaller bound would have looked identical in a
  passing test.
- **The heuristic is float32-faithful**: `floor(HEURISTIC_WEIGHT * sqrt(dx²+dy²) * COST_SCALE + 0.5)`
  with the float wraps in that order. `Math.round` would be wrong at half-values and
  `Math.hypot` would be a different (slower, differently-rounded) call — upstream's `:414–417` comment
  is explicit about not using it here.
- **Two square roots, two laws.** `ScaleDeltas` measures in tile space with `std::hypotf`
  (`:623–624`) because the navmap is anisotropic (16 px wide, 12 tall); the cost path uses `sqrtf`.
  The port already had both right, but nothing said why, so a future "unification" was one tidy-up
  away. It is now written at the body.

Two inline numbers became named constants with their cites: `HEURISTIC_WEIGHT = 1.5` (`:390`) — the
one number in the search that is a _choice_, since weight 1 makes A* optimal and 1.5 makes it cheaper
and slightly suboptimal — and `STEP_RADIUS = 2.0` (`:613`). Fourth and fifth magic-number fixes of the
sweep, after `TargetMode.Pick`, `DNJ.JUMP` and `MAX_OPERATING_DISTANCE`.

Re-baselined **85 → 99** (LB-4's schema ceiling). Depth 46.7 % of a 53.7 % ceiling = 86.9 % of
reachable, and MS-1 (r1952) explains most of that residual: this file is dense with tight scans.
Five pin files already cover it (`r1828-pathfinder-helpers`, `upstream-pathfinder-pins`,
`pathfinder-scheduler`, `pathfinder-worker`, `r1770-pathfinder-debug-log`), 29 tests green here.

## 2026-12-07 · r1952 — LB-1 file 9: `Game.cpp`, and a measurement that was biased against JS

`core/Game.cpp` is the largest file in the census (108 rows, 1641 body LOC) and was audited at r1819
([`audit-game-2026-12-06.md`](audit-game-2026-12-06.md)). Every one of its six flags was re-read this
round and all six are artifacts; the round's finding is not in the game logic but in the instrument.

| Id   | Severity         | Port location            | Oracle | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status             |
| ---- | ---------------- | ------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------ |
| MS-1 | P4 (measurement) | `scripts/port-depth.mjs` | —      | The branch count is unfair to idiomatic JS in one specific shape: an upstream `for` loop with an `if` inside costs two branch points, while the faithful port of the same scan — `arr.find(cb)`, `indexOf`, `some` — puts the comparison in a callback and scores **0**. In `core/Game.cpp` five such rows (`FindPlayer`, `InStore`, `InParty`, `FindMap`, `EveryoneStopped`) carry **30 of the file's 117 missing depth points** — a quarter of the deficit, from bodies that are exactly right. Counting the callback's branches was rejected: it would also score every `.map(x => cond ? a : b)` and inflate one-expression bodies. The bias is now written into the instrument's header and plan §3.1 so no later round reads a low depth as a verdict. | `documented r1952` |

The five remaining SHALLOW flags are the compact accessors the audit already explained, re-read here
against `Game.cpp:207–220` (`GetGlobalActorByGlobalID`), `:222–237` (`GetPC` — the `onlyAlive` quirk
still holds: `--slot` runs outside the `IsAlive` test, so a dead occupant yields null, GM-1 stays
disproven), `:259–274` (`DelPC`, keeps the selection pass), `:276–290` (`DelNPC`, no selection pass;
its `autoFree` only ever chose whether to `delete`) and `:510–523` (`GetPartySize`). The sixth, the
`GetSelectedPCSingle` OVERLOAD, is an honest merge of the `int` form (`:547–550`, which is the
`selectedSingle` field) with the `Actor*` form (`:552–561`); documenting both spans cleared it, as with
`Door::StatePolygon` in r1951.

These are not unprotected laws: `game-area.test.js` already pins `findPlayer`/`inStore`/`inParty`/
`getPC`/`getPartySize` slot semantics and `findMap`'s **last-wins** rule (upstream walks `Maps`
backwards, so the newest copy of a resref wins).

Re-baselined **81 → 99** (LB-4's schema ceiling); depth 52.4 % of a 62.6 % ceiling = 83.7 % of
reachable, which MS-1 now explains rather than leaving as an unexplained gap.

## 2026-12-07 · r1951 — LB-1 file 8: `Door.cpp`, crushed actors with no trace

`core/Scriptable/Door.cpp` is the first LB-1 file to reach **0 flags, 0 unresolved and 100.0 % of its
own ceiling** (depth 54.2 % of 54.2 %, 211 body LOC of 389) — every upstream body is branch-complete.
Teaching the census that a resolved overload is not a defect took two doc fixes; the read also found
one real defect.

| Id   | Severity | Port location      | Oracle             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status        |
| ---- | -------- | ------------------ | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| DR-1 | P4       | `Door.blockedOpen` | `Door.cpp:201–229` | Upstream calls `area->GetActorsInRect(rgn, GA_NO_DEAD \| GA_NO_UNSCHEDULED)` unconditionally (`:215`) and flags each found actor `DNJ_JUMP` so the pathfinder jumps them out of the closing door. The port asked for it as `area.getActorsInRect?.(…) ?? []`, so an area without the method found **nobody** — the actors in the door are crushed, silently. That is the GUI-16/GD-1 class a third time. Now the skip logs once per area (the `missingStencilReset` WeakSet beside it), and `r1951-door-blocked-open.test.js` pins both the log and the still-works path. | `fixed r1951` |

Two census flags were documentation, not defects: `DoorTrigger`'s constructor gained its
`Door.cpp:22–25` cite (upstream's member-init list becomes field assignment; the four parameters keep
upstream's order, which is _not_ the field-declaration order — worth stating because it looks like a
mistake), and `StatePolygon`'s OVERLOAD is an honest merge: upstream has `StatePolygon()` =
`StatePolygon(isOpen)` (`:42–45`) and `StatePolygon(bool)` (`:47–50`), which the default parameter
reproduces.

Third magic-number fix of the sweep: `setBase(IE_DONOTJUMP, 4 /* DNJ_JUMP */)` is now `DNJ.JUMP`
(`Actor.h:77`), after `TargetMode.Pick` (IP-1) and the `MaxOperatingDistance` re-verification (r1947).

Re-baselined **80 → 99** (LB-4's schema ceiling) with the new pin added to the record's test list;
`port:report` shows `Door.cpp 23/23 (100%) | 99% | 0` in the method census (27 rows in the depth
census), with `54.2%` in the measured-depth table.

## 2026-12-07 · r1950 — LB-1 files 6–7: the TTF pair, where a low depth is a seam

`plugins/TTFImporter/TTFFont.cpp` and `TTFFontManager.cpp` were the two lowest depths left in the
census (22.4 % and 32.8 %) and their records read 75 %. Both were audited at r1824
([`audit-ttf-2026-12-06.md`](audit-ttf-2026-12-06.md)); this round re-read all nine bodies and found
**no new finding** — but it settled the one question the numbers raise, which is why they are recorded
here.

**A low depth can mean "the body lives on the other side of a seam", not "half the behaviour is
missing".** `GetGlyph` is 55 upstream LOC against 11 JS LOC because `FT_Get_Char_Index` →
`FT_Load_Glyph` → `FT_Render_Glyph` → the pitch-to-width row copy → `CreateSprite` are one
`face.getGlyph(chr)` host call. What stays engine-side is exactly the law: the `FindGlyph` cache hit,
the three `AliasBlank` fallbacks (missing index, failed load, empty raster) and
`Paletted8Bit(palette, true, 0)` → `applyPalette(…, 0)`. Those are pinned in
`r1824-ttf-font-round.test.js` (4 tests) and `ttf-font.test.js`.

**The one detail worth checking, and it checks out.** Upstream builds the glyph sprite from
`Region(glyph->bitmap_left, glyph->bitmap_top, w, h)` but `Font::CreateGlyphForCharSprite` reads only
`Frame.w/h/y`, hard-codes `Point pos(0, Baseline - spr->Frame.y)` and carries an explicit FIXME —
"should we adjust for spr->Frame.x too?" (`Font.cpp:198–200`). So dropping `bitmap_left`, as the seam
contract does, is upstream's own shape rather than a lost offset.

`TTFFontManager` keeps every branch of `GetFont` across the boundary: the `ieWord` truncation of the
requested size, the non-scalable strike clamp (`:132–133`), `FT_Set_Pixel_Sizes(height, width)`
(`:135–137`), the error log (`:139–141`) and the `lineHeight` override from the strike (`:148`). Its
two r1824 deviations stand (the face opens in `getFont`; one face per font, because upstream's shared
`FT_Face` silently retargets a font's not-yet-rasterized glyphs).

Both re-baselined **75 → 99** (LB-4's schema ceiling). Depth stays 22.4 % of a 37.2 % ceiling and
32.8 % of a 49.4 % ceiling — those two numbers now record _where the seam is_, and the ledger notes say
so instead of leaving a reader to guess.

## 2026-12-07 · r1949 — LB-1 file 5: `GameData.cpp`, and a save that forgot to forget

`core/GameData.cpp` is the second file whose rows were already read end to end
([`audit-gamedata-2026-12-06.md`](audit-gamedata-2026-12-06.md): 51 rows, 0 unresolved, 4 flags → 2
documented folds + 2 fixed cite ranges). The two flags the census still reports are those folds, and
the file's most load-bearing write path produced one rule-12 defect.

| Id   | Severity | Port location        | Oracle                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status        |
| ---- | -------- | -------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GD-1 | P4       | `GameData.saveStore` | `GameData.cpp:378–403` | Upstream ends by erasing the cached `Store` and deleting it (`:400–402`), so the next `GetStore` re-reads the STO that was just written. In the port the parsed-STO cache is host-side, so that eviction is the `forgetStore` seam — and the call was `this.svc().forgetStore?.(name)`: a host without the seam kept serving the **pre-save** store, silently. Now the skip is logged (`SaveStore: no forgetStore seam — a later GetStore may serve the pre-save …`), and the boot seam's inner `cache.forgetParsed?.()` became a direct call, since both live in one closure object and the `?.` could only ever hide a rename. | `fixed r1949` |

Read clean in this round, beyond the audit's rows: `SaveStore`'s four remaining limbs are faithful —
the null early return, the "Saving a store that wasn't cached." `error()`, the dead plugin-holder limb
(`putStore` is a direct function in the port; documented at the body), and `FileStream::Create`'s
implicit `CachePath` join, which is why the port writes `pathJoinExt(CachePath, name, "sto")`:
`Streams/FileStream.cpp:86–95` resolves `Create(fname, ClassID)` to
`Create(core->config.CachePath, fname, ClassID)`. Also confirmed: `GetSpecialSpell` keeps upstream's
asymmetry between `-1` (the `ignore` latch is set) and `0` (the first failing call), and its quirk of
re-reading `splspec` on every call when the loaded table has zero rows.

No new decision entry: GD-1 is the same class as GUI-16 (r1946), whose rule — `?.` on an engine service
must log — already covers it.

Census: 51 rows, 0 unresolved, depth **61.3 %** of a **65.0 %** ceiling (725 body LOC of 1115),
**94.3 % of reachable**. Re-baselined **70 → 99**; `port:report` shows `GameData.cpp 49/49 (100%) | 99% | 0` in the method
census, with `61.3%` in the measured-depth table.

## 2026-12-07 · r1948 — LB-1 file 4: `Inventory.cpp`, the lag LB-1 was named for

No new findings: this is LB-1's own case, closed from an existing audit rather than a new read.
[`audit-inventory-2026-12-06.md`](audit-inventory-2026-12-06.md) had already taken `core/Inventory.cpp`
through all 91 then-current rows against the oracle — 0 unresolved, 16 flags resolved to 4 recorded
artifacts, twelve cite rows fixed, and census defect **D-5** (a template expression masked as literal
text) fixed in the instrument. The four flags the census reports today are exactly those four, and the
two cheap ones were re-read in this round rather than assumed:

- `Init` (`Inventory.cpp:74–87`) — SHALLOW by LOC only. Ten statics reset to −1 plus `IWD2 = …`; the
  port keeps the same ten variables as module constants and resets them with chained assignments, so
  the set is identical and the LOC ratio is a spelling difference.
- `HasItemInSlot` (`:233–246`) — SHALLOW by LOC only, with an _equal_ four-way branch count (bounds,
  null slot, empty resref, equal resref); the C++ spells the last step `if (…) return false`.
- `GetEquipExclusion` (`:1896–1909`) — the r1769 deviation, stated at the body: there is no `FreeItem`
  because the port's `#getItemPointer` reads the slot's struct and caches nothing.
- `GetWeaponSlot` (`:1257–1261`) — the documented overload merge; the one-argument law is
  `getWeaponSlotFromQuick`.

Census: 92 rows, 0 unresolved, depth **65.5 %** of the file's **66.1 %** body-LOC ceiling (1478 body
LOC of 2237), i.e. **99.1 % of reachable**. Re-baselined **68 → 99** (LB-4's schema ceiling).
`port:report` now shows `Inventory.cpp 87/87 (100%) | 99% | 0` (method census) with `65.5%` in the
measured-depth table.

## 2026-12-07 · r1947 — LB-1 file 3: `InfoPoint.cpp` read, one magic target mode

Twelve upstream bodies read against the oracle; all twelve faithful in behaviour. Two shape defects
fell out of the read, neither changing what the engine does.

| Id   | Severity | Port location           | Oracle                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ---- | -------- | ----------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| IP-1 | P4       | `InfoPoint.getCursor`   | `InfoPoint.cpp:113–127` | The port tested `targetMode === 5` where upstream branches on `TargetMode::Pick` (`GameControlDefs.h:58`). The value is right and both spellings agree today, but a bare `5` silently breaks if the enum ever moves and hides which of upstream's three `TargetMode` branches is being ported. Now `TargetMode.Pick`, with the non-Pick branch kept as upstream's `ST_PROXIMITY → Walk`.                        | `fixed r1947` |
| IP-2 | P4       | `InfoPoint.triggerTrap` | `InfoPoint.cpp:130–149` | The port inverted upstream's `if (!Trapped) {…} else if (Highlightable::TriggerTrap(…))` tail into an early `if (this.Trapped) return super.triggerTrap(…)`. Same result, but the early return hides that the untrapped branch is upstream's _fall-through default_, and it read as SHALLOW in the depth census (5 JS LOC / 3 branches vs 13 / 4). Rewritten to upstream's literal shape; census now 0 flagged. | `fixed r1947` |

| IP-3 | P4 | `InfoPoint.possibleToSeeTrap` | `InfoPoint.cpp:90–94` | The body carried no cite of its own — it was covered only by a module-level `:90–127` comment above a _different_ function, which is exactly the "a cite wider than its body hides drift" class from r1940. It also tested the type before the call, while upstream calls `CanDetectTrap()` first. Both corrected; the body now owns a `:90–94` cite and censuses 1/1 branches. | `fixed r1947` |

Read clean, cited in place: the ctor (`:24–40`, incl. the `USEPOINT_400`/`USEPOINT_800` feature
choice), `Reset` (`:42–45`), `SetEnter` (`:47–52`, the `IE_WAV_CLASS_ID` existence gate that decides
whether the enter sound is emitted at all), `GetUsePoint` (`:54–57`), `CheckTravel` (`:62–87`, the
`TEAM_MOVEMENT` and `ENP` gates and the `HasFeature` cursor rewrite), `PossibleToSeeTrap`
(`:90–94`), `CanDetectTrap` (`:96–101`), `IsPortal` (`:105–110`), `GetCursor` (`:113–127`),
`TriggerTrap` (`:130–149`), `Entered` (`:151–211`) and `dump` (`:213–256`).

`Entered` is the load-bearing one: upstream's two `goto check` jumps are reproduced as a single
predicate chain (bbox/outline containment, `TrapLaunch`/`TalkPos` within `MAX_OPERATING_DISTANCE`
for travel regions, `UsePoint` within it for use-point regions), the `INTRAP` latch and the
`actor.getDisarmingTrap() === getGlobalID()` bail-out are in upstream order, and the trap gate uses
the bitwise `(Flags & TRAP_NPC) ^ isInExtendedParty()` where a logical XOR would allow one extra
allegiance. `MAX_OPERATING_DISTANCE` was re-verified in the oracle: `GameScript.cpp:53` defines 40
and `:1744` multiplies by 3 under `AREA_OVERRIDE`, so 40 / 120 are both cited, not invented.

Re-baselined **90 → 99** (LB-4's schema ceiling) with all twelve spans enumerated in the ledger note;
`port:report` now shows `InfoPoint.cpp 12/12 (100%) | 99% | 0`. `TriggerTrap`'s four branches gained
a pinning case in `info-point.test.js` (the file had no direct `triggerTrap` coverage before).

Depth after the three fixes: **52.9 %** with **0 flagged** rows (was 51.2 % / 1 SHALLOW), i.e. 98 %
of the 54.0 % ceiling that a fully-carried file can reach — the denominator is the whole 261-line
file while the numerator weighs function bodies (141 body LOC). The one remaining gap is the
constructor's 2-of-3 branches, where the port collapses upstream's three `HasFeature` probes.

## 2026-12-07 · r1946 — LB-1 file 2: `Highlightable.cpp` read, one silent seek

Twelve upstream bodies read against the oracle; all twelve faithful, so the record's 87 % was the
LB-1 lag again. One rule-12 defect fell out of the read.

| Id     | Severity | Port location                   | Oracle                      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                          | Status        |
| ------ | -------- | ------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GUI-16 | P4       | `Highlightable.setTrapDetected` | `Highlightable.cpp:259–268` | Upstream always reaches `core->Autopause(AUTOPAUSE::TRAP, this)` when a trap becomes detected. The port called `this.services.autopauseTrap?.(this)` — and the seam _is_ wired (`boot.js` `autopauseTrap` → `autopauseImpl`), but a host without it skipped the pause **silently**, which is the rule-12 class (a `?.` hiding a missing capability). Now logs the skip; pinned by `r1946-highlightable-traps.test.js` (5 tests). | `fixed r1946` |

Read clean, cited in place: `IsOver` (`:18–24`), `DrawOutline` (`:26–45`, both game-feature branches
of the polygon flags), `SetCursor` (`:47–50`), `TriggerTrap` (`:53–79`, including the "muck"
exception and the trigger order that makes `LastTrigger` the trap triggerer), `TryUnlock`
(`:81–132`: party-wide key search, `HasItemCore`, and the bag sweep when `RemoveItem` returns −1 —
`removeItemByRef` returns `{slot: -1}` for that case), `TryBashLock` (`:134–169`, the RULES_3ED
`lockDifficulty / 6 + 9` DC and the `lockDifficulty == 100` refusal), `TryPickLock` (`:171–210`, the
trained-skill zero and ×7 conversion), `DetectTrap` (`:215–238`, `skill >= 100 && skill != 256`
clamp, the 2e roll), `PossibleToSeeTrap` (`:240–243`), `VisibleTrap` (`:248–256`), `SetTrapDetected`
(`:259–268`), `TryDisarm` (`:270–317`, the `TrapRemovalDiff / 7 + 10` oddity and `trapDC = 100` for an
untrained 3e skill).

Re-baselined **87 → 99** (LB-4's schema ceiling) with all twelve spans enumerated in the ledger
note; `port:report` now shows `Highlightable.cpp 12/12 (100%) | 99% | 0`.

## 2026-12-07 · r1945 — the census population is now explicit, not status-derived (LB-4 fixed)

`port-methods.mjs` selected its twenty files by `status === "partial"`, so finishing a file removed
it from the census — and, because `port-status.mjs` only renders the method table when the census is
non-empty, it also took the report's whole "Method presence (measured)" section with it.

- `methodsCensus: true` on the twenty class-based files, added to `port-ledger.mjs`'s **durable**
  field set. The first attempt lost every flag on the next `port:ledger` run, because a record is
  rebuilt from that set and anything outside it is dropped; the symptom was an empty census, not an
  error.
- `censusMethods()` filters on the flag, never on status. Widening the status filter to `ported` was
  rejected in the same round: it drags in thirty records whose methods were never complete (161
  missing names).
- `core/Scriptable/Container.cpp` is now **`ported` / 100 %** and still measures 13/13, 0 missing.
- `scripts/port-methods.test.js` pins the membership: measured set == flagged set (twenty), every
  flagged record is a `port` with a target, and the ported `Container.cpp` stays measured.

The report's table is back at 20 rows (`Container.cpp | 13/13 (100%) | 100% | 0`).

Verified: `npm test` 7129/0/211, `npm run check` clean, `verify-status` 966 ports / 965 verified,
`port:report` regenerated.

## 2026-12-07 · r1944 — LB-1's first file, and the schema that blocks "done" (LB-4)

Started the per-file `portPercent` re-baseline with the smallest clean file,
`core/Scriptable/Container.cpp` (13 upstream bodies, 0 census flags). All thirteen were re-read
against the oracle and are faithful — including `RefreshGroundIcons`' `GetBAMSprite(icon, 0, 0)`,
`Draw`'s palette-index-1 hide/restore, `TryUnlock`'s non-consuming borrow and `CanDetectTrap`'s
`RULES_3ED` branch — so the record's 82 % was the LB-1 lag in its purest form.

| Id   | Severity | Port location                                           | Oracle | Finding                                                                                                                                                                                                                                                                                                                                     | Status        |
| ---- | -------- | ------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| LB-4 | P3       | `port-files.mjs`, `port-methods.mjs`, `port-ledger.mjs` | —      | The ledger schema refuses `portPercent: 100` on a `partial` record (`port-files.mjs:96` throws), while moving the record to `ported` **removed it from the measured population**: `port-methods` selected `partial` only (19 files, 1246 methods instead of 20/1259), so a file that genuinely finishes shrank the evidence as it improved. | `fixed r1945` |

A marker-count side effect worth recording: merging the duplicated `RefreshGroundIcons` doc block
removed one of its two `verified, unit-tested` phrases, which is honest (one law, one marker) but
trips `verify-status --strict`, so `docs/engine/verification-baseline.json` was lowered 966 → 965
**deliberately**, as the tool's own message invites. The TryUnlock marker was restored rather than
dropped.

## 2026-12-07 · r1943 — the SHALLOW tail read: `ScrollBar::AxisPosFromValue` returned a number, not an axis

Read of all 19 remaining SHALLOW/OVERLOAD/STUB rows in the GUI seam set, report first
([`audit-gui-shallow-2026-12-07.md`](audit-gui-shallow-2026-12-07.md)). Eighteen are delegations,
overload pairs or documented deviations; one is a real defect.

| Id     | Severity | Port location                | Oracle                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Status        |
| ------ | -------- | ---------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GUI-14 | P3       | `ScrollBar.axisPosFromValue` | `ScrollBar.cpp:71–84` | Upstream returns a **Point** with the selected axis set (`State & SLIDER_HORIZONTAL ? p.x : p.y`); the port returned a bare number and every caller applied it to `.y`. Worse, `scrollDelta`'s early-out read the Control **flags** (`this.flags & SLIDER_HORIZONTAL`) rather than `State`, so a bar whose flags happened to carry `0x1000` took the x branch, found x == 0 and returned — a horizontal bar could never scroll at all, and a vertical one could be silently pinned. Now the Point contract is back, the axis test reads `state`, and the two `.y` readers (`:144`, `:162`) keep upstream's own FIXME shape. Pinned by `gui-controls.test.js` (selected-axis test) and `gui-control-window.test.js` (thumb coordinate). | `fixed r1943` |

The fix cost one extra full-suite cycle: the `axisPosFromValue` change made a test compute
`10 + 4 + Point(...) + 2` — a string, hence NaN — which sent a synthetic wheel event into
nonsense coordinates and blew the stack inside the scrollbar/value-change loop. The loop itself
(`ScrollView.scrollTo` → `updateScrollbars` → `ValueChange` → `scrollbarValueChange`) is bounded by
`Control::SetValue`'s change test and is upstream's own shape; the NaN came from the test, which now
reads `.y`. Worth remembering as a rule-21 case: a numeric/Point contract change can turn a test's
arithmetic into NaN and a NaN into an unbounded loop.

Verified-clean or explained: `Button::IsAnimated`/`SetPicture`, `Console` ctor, `EventMgr`'s
controller map, `Slider::DrawSelf`, `TextArea::OnMouseUp`, `TextContainer::DeleteContentsInRect`, the
four TextContainer OVERLOAD pairs, `View`'s `MarkDirty`/`DrawBackground`/`Draw`/`SetFrameSize`, and
`Window`'s `TrySetFocus`/`RegisterHotKeyCallback`.

## 2026-12-07 · r1942 — the GUI UNCITED tail: six files, one real repaint bug in `Slider::OnMouseUp`

Tenth per-file GUI read (plan §8 item 4), and the last UNCITED rows in the GUI set: eight rows
across `Button.cpp`, `Console.cpp`, `Progressbar.cpp`, `ScrollBar.cpp`, `Slider.cpp` and
`Font.cpp`. Six were constructors (the r1936 class-comment trap); one was a drifted span; one was
real.

| Id     | Severity | Port location             | Oracle                | Finding                                                                                                                                                                                                                                                                                                                                                                                                   | Status        |
| ------ | -------- | ------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GUI-13 | P3       | `Slider.onMouseUp`        | `Slider.cpp:134–141`  | Upstream repaints **only when the knob leaves another state** (`if (State != IE_GUI_SLIDER_KNOB) MarkDirty();`) then assigns `State = KNOB`. The port forwarded to `onMouseCancel()` (a port addition), which marks dirty unconditionally — every stray mouse-up over a released slider queued a repaint that upstream never asks for. Now the conditional is explicit; pinned by `gui-controls.test.js`. | `fixed r1942` |
| GUI-13 | P4       | `Console.historyBack` doc | `Console.cpp:107–114` | The doc cited `97–103`, which is `HistorySetPos`'s neighbourhood after the last upstream rewrite; the six constructor docs (`Progressbar.cpp:15–21`, `ScrollBar.cpp:12–16`, `Slider.cpp:11–19`, `Font.cpp:178–180`) and `Button::SetAnchor` (`:680–683`) / `ScrollBar::ScrollDown` (`:99–102`) were missing or underspecified and are now cited per body.                                                 | `fixed r1942` |

With this the **GUI seam set has 0 UNCITED rows** (it was 128 when the per-file pass began at
r1933). What remains in those files is the documented SHALLOW/OVERLOAD tail: inline forms, folded
methods registered in `FOLDED`, and `switch`→`Map` shapes — each carrying its reason in the source.

Verified-clean area (do not re-audit blindly): `core/GUI/{Button,Console,Progressbar,ScrollBar,
Slider}.cpp` and `core/GUI/TextSystem/Font.cpp` — 0 UNCITED.

## 2026-12-07 · r1941 — `Window.cpp` read: two upstream methods fold into the responder-stack runner

Ninth per-file GUI read (plan §8 item 4). Four UNCITED plus three SHALLOW; the read found no
missing behavior, but it did find two upstream methods the port had never named.

| Id     | Severity | Port location                     | Oracle               | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Status        |
| ------ | -------- | --------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GUI-12 | P3       | `Window.js` (`setEventHandler`)   | `Window.cpp:341–359` | `Window::SetAction` / `PerformAction` / `SupportsAction` had no same-named JS body: the port keys `eventHandlers` itself and runs handlers through `#runEventHandler` (the responder-stack entry). `SetAction` now carries the full cite; `PerformAction`/`SupportsAction` are registered in the `FOLDED` table with the line where their behavior lives — without that, the census relocated them onto `Control.js`'s same-named methods and reported them UNCITED forever (the D-1 sibling-collision class). | `fixed r1941` |
| GUI-12 | P4       | `Window.js` (`setFocused`)        | `Window.cpp:221–224` | `Window::SetFocused` is a one-line forward to `TrySetFocus`; the port collapses both into `setFocused`, which is why its doc only named `293–314`. Cite now names both spans.                                                                                                                                                                                                                                                                                                                                  | `fixed r1941` |
| GUI-12 | P4       | `Window.js` (`dispatchEvent` arm) | `Window.cpp:403–419` | `DispatchMouseUp` is inline in the `MouseUp` arm (accepted drop first, then the tracked view, else the target, then `#endDrag` + `trackingView = null`), which reads as SHALLOW. Registered as a fold instead of being duplicated.                                                                                                                                                                                                                                                                             | `fixed r1941` |

The two SHALLOW rows that remain are explained in the source and are not gaps: `TrySetFocus`
(`:293–314`) is the inline form of the same law (three exits: same target, cannot lock, cannot
unlock), and `RegisterHotKeyCallback` (`:629–644`) does `find`+`erase`+insert where a `Map.set`
overwrites — the `key < ' '` refusal is ported, and that is the entire body.

Verified-clean area (do not re-audit blindly): `core/GUI/Window.cpp` — 0 UNCITED, 2 documented
SHALLOW.

## 2026-12-07 · r1940 — `GUIAnimation.cpp` read: faithful, and a cite that is too _wide_ hides its own drift

Eighth per-file GUI read (plan §8 item 4). Ten rows; four UNCITED. All ten bodies are faithful, and
the round turned up an instrument lesson that matters beyond this file.

| Id     | Severity | Port location                | Oracle                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                            | Status        |
| ------ | -------- | ---------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GUI-11 | P4       | `GUIAnimation.js` cites (14) | `GUIAnimation.cpp:34–48` etc. | Fourteen upstream spans pointed at an older revision: every method after `ColorCycle` was off by 4–8 lines (`PointAnimation::GenerateNext` cited `34–53`, real `34–48`; `ColorAnimation`'s pair `55–58`/`60–63`, real `50–54`/`56–59`; `SpriteAnimation`'s ctor markers `70`/`72`/`73`, real `62`/`64`/`65`; its `GenerateNext` `76–80`, real `68–72`; `ColorCycleSteps` `14`, real `10`). Re-read and rewritten; no body changed. | `fixed r1940` |

The lesson: `PointAnimation::GenerateNext` cited `34–53`, which **contains** upstream's `34–48`, so
`citeCoversSpan` accepted it and the row stayed clean while the range was wrong — the census only
ever asks "does a cite contain the upstream span", never "is the cite tight". A too-wide cite is
therefore invisible to every mechanical check (`check-oracle-cites` only validates
`1 ≤ start ≤ end ≤ lines`), and the drift is only found by reading the body against the oracle, which
is why this round-by-round pass exists. `docs/engine/lessons-learned.md` gets that as a generic rule
at the next refresh.

What the read confirms, for the record: `ColorAnimation::GenerateNext` blends in reverse
(`cycle.Blend(end, begin)`, `GUIAnimation.cpp:53`) — the shimmer starts at the _end_ color — and
`HasEnded` is `repeat ? false : current == end` (`:56–59`), so a repeating tint never ends;
`SpriteAnimation::GenerateNext` keeps the current frame when `NextFrame()` returns null (`:68–72`),
and `HasEnded` reads `anim->endReached` (`:74–77`). All already pinned by `gui-button-draw.test.js`
and the r1680 wave tests.

Verified-clean area (do not re-audit blindly): `core/GUI/GUIAnimation.cpp` — 0 flagged rows.

## 2026-12-07 · r1939 — `WindowManager.cpp` read: the stack bookkeeping is right, and the list points the other way

Seventh per-file GUI read (plan §8 item 4). Five UNCITED rows, all faithful; the round pins the
three that carry a rule and names the one port addition they contain.

| Id     | Severity | Port location               | Oracle                         | Finding                                                                                                                                                                                                                                                                                         | Status        |
| ------ | -------- | --------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GUI-10 | P4       | `WindowManager.js` (5 rows) | `WindowManager.cpp:70–75` etc. | No behavioral divergence: `MarkAllDirty`, `IsOpenWindow`, `ModalWindow`, `SetCursorFeedback` and `MakeWindow` match upstream. `ModalWindow` carries one **marked port addition** — upstream dereferences `windows.front()` unconditionally (undefined on an empty list), the port returns null. | `fixed r1939` |

The direction fact this round had to settle: `MakeWindow` `push_back`s (`WindowManager.cpp:249`), so
the newest window sits at the _end_ of the list, and `OrderFront` inserts before `windows.front()`
(`:183–188`, `:214`) — which makes `windows[0]` the topmost window, not the newest. `ModalWindow`
then correctly reads `windows.front()`, and my first test draft (which assumed the newest was front)
failed against the port: the port was right. That direction is now written down in
`r1939-windowmanager-core.test.js` next to the assertion it explains.

Verified-clean area (do not re-audit blindly): `core/GUI/WindowManager.cpp` — 0 flagged rows.
Pinned by `r1939-windowmanager-core.test.js` (5 tests: mark-all, open/closed identity + lazy queue,
modal front rule + empty guard, the cursor-feedback swap, and the push_back order).

## 2026-12-07 · r1938 — `TextArea.cpp` read: the option index counts backwards, and does so here too

Sixth per-file GUI read (plan §8 item 4). Five UNCITED rows and the `OnMouseUp` SHALLOW row were
read against the oracle; all faithful. The round's real content is one index-order law and the doc
drift around it.

| Id    | Severity | Port location                     | Oracle                      | Finding                                                                                                                                                                                                                                                                                                                              | Status        |
| ----- | -------- | --------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| GUI-9 | P3       | `TextArea.js` doc blocks (5 rows) | `TextArea.cpp:171–185` etc. | `onMouseOver` cited `165–178` (the pre-r1932 span; upstream's is `171–185`), the `LineHeight/TextHeight/OptionsHeight/ContentHeight` group shared one `520–530,614–621` block that fires for no body but the first, and the `ScrollDelta / ScrollTo / ScrollToY` group had the same shape. Split into per-body cites; no code moved. | `fixed r1938` |

The index law (`TextArea.cpp:160–169`): the option spans go into the selector with
`AddSubviewInFrontOfView` (`:50`), which inserts each new one at the _start_ of `subViews`, so the
list ends up back-to-front and `TextAtIndex` — which walks `subViews.rbegin()` — reads it as option
order. The port keeps `spans` in option order and indexes it forwards, which is the same answer by
construction; `onMouseUp` derives the index as `spans.indexOf(span)` where upstream walks `rbegin`
until it meets the span (`:193–197`), and that is also why its row is SHALLOW (16 upstream lines vs
4 — the loop is what is missing, not the behaviour). A miss would run past the end upstream; the
port just skips the selection, and now says so.

`gui-spanselector.test.js` gained the missing assertion that pins the order itself
(`spans[0] === subViews.at(-1)`), so a future refactor of either list cannot silently reverse the
option numbering.

Verified-clean area (do not re-audit blindly): `core/GUI/TextArea.cpp` — 0 UNCITED, the one SHALLOW
explained above.

## 2026-12-07 · r1937 — `ScrollView.cpp` read: the content-view box, one upstream quirk pinned

Fifth per-file GUI read (plan §8 item 4). Five UNCITED rows, the `Update` row and two OVERLOAD
artefacts were read; the port is faithful, and the round's product is a pin for a law that reads
wrong at first sight.

| Id    | Severity | Port location                       | Oracle                      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status        |
| ----- | -------- | ----------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| GUI-8 | P4       | `ScrollView.js` doc blocks (4 rows) | `ScrollView.cpp:70–84` etc. | Three doc spans were drifted by one rewrite of upstream (`ContentView` class `15–91` → `15–89`, `WillDraw` `72–86` → `70–84`, `DidDraw` `88–91` → `86–89`), and `canScroll` carried **two** doc comments — the earlier one (`CanScroll 294–299`) was dead because a later block masks it. Fixed, and `r1616-scrollview-laws.test.js` carries the same drift in its header and two test titles (`126–131`/`126–217` → `294–299`/`294–402`). | `fixed r1937` |
| GUI-8 | P4       | `ScrollView.js` bodies (11 rows)    | `ScrollView.cpp:39–68`      | No behavioral divergence: `ContentView::SizeChanged`, `SubviewAdded`/`Removed`, `ResizeToSubviews`, `RemoveSubview`, `SubviewAt`, `Update`, `ScrollOffset`, `SetScrollIncrement`, `ScrollDelta` and `ScrollTo` all match, including the clamped `[viewport - content, 0]` origin range.                                                                                                                                                    | `fixed r1937` |

Read clean and cited in place: `SizeChanged` (`ScrollView.cpp:15–27`), `SubviewAdded` (`:29–32`),
`SubviewRemoved` (`:34–37`), `ResizeToSubviews` (`:39–68`), `CanScroll` (`:294–299`),
`ScrollOffset` (`:301–304`), `SetScrollIncrement` (`:306–314`), `ScrollDelta` (`:316–319`,
`:321–324`), `ScrollTo` (`:326–329`, `:331–352`), `RemoveSubview` (`:278–281`), `SubviewAt`
(`:283–287`), `Update` (`:289–292`).

The law worth naming is `ResizeToSubviews` (`:39–68`): the content view takes the **hull's width and
height**, not its far edge — `newSize.w = std::max(newSize.w, bounds.w)` where `bounds` starts as the
first subview's frame. A lone child at `(150,150,50,30)` therefore grows a 100×100 content view
**not at all** (hull 50×30 is smaller than the viewport); two children spanning `(0,0)–(200,180)` do.
My first draft of the test asserted the intuitive "grows to enclose the far child" and failed — the
port was right and upstream is quirky, so the test now states the quirk with its cite. Pinned by
`r1937-scrollview-content.test.js` (5 tests: the hull law, the resize-scrolls-content law, the
content-view mask in `SubviewAt`, the scroll clamp, and the shared step increment).

Verified-clean area (do not re-audit blindly): `core/GUI/ScrollView.cpp` — 0 flagged rows of any kind.

## 2026-12-07 · r1936 — `TextContainer.cpp` read: fifteen bodies clean, no behavior change

Fourth per-file GUI read (plan §8 item 4). The file's 15 UNCITED rows and its `DeleteContentsInRect`
SHALLOW row were read against the oracle. **No divergence**: every body matches upstream, so the
round is citations only — and the citations were wrong in a way worth recording, because three of
them pointed at the wrong revision of upstream entirely.

| Id    | Severity | Port location                          | Oracle                       | Finding                                                                                                                                                                                                                                                                                                                                        | Status        |
| ----- | -------- | -------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GUI-7 | P4       | `TextContainer.js` doc blocks (7 rows) | `TextContainer.cpp:971–990`  | Seven doc blocks cited the pre-r1932 revision's line numbers (e.g. `InsertText` said `926–946` while upstream's is `971–990`); each was re-read against the oracle and rewritten to the body's own span. Bookkeeping only — no ported line moved.                                                                                              | `fixed r1936` |
| GUI-7 | P4       | `TextContainer.js` class comments (4)  | `TextContainer.cpp:269` etc. | The class-level comments carried the ctor span but the census attaches a doc block only to the definition it directly precedes, so `ContentContainer`, `TextContainer`, `TextSpan` and `Content::LayoutForPointInRegion` read UNCITED. Each body now has its own one-line cite (r1933 joint-doc rule, applied per body rather than per class). | `fixed r1936` |

Read clean and cited in place: `InsertText` (`TextContainer.cpp:971–990`), `FindContentForChar`
(`:955–969`), `DeleteText` (`:992–1008`), `BoundingBoxForLayout` (`:487–499`),
`ContentRegionForRect` (`:511–522`), `LayoutForContent` (`:501–509`), `ContentAtPoint`
(`:443–452`), `ContentContainer::SizeChanged` (`:373–382`), `TextContainer::SizeChanged`
(`:762–769`), `TextFrom` (`:692–706`), `SetMargin` (`:282–286`), the numeric `SetMargin`
(`:288–291`), `DeleteContentsInRect` (`:618–641`, read r1932), and the three ctors
(`:24–27`/`:29–32`, `:269–273`, `:644–647`).

The edit model is the part that earned the read: `SetCursor` clamps to `[0, textLen]`,
`InsertText` re-`SetCursor`s after the insert exactly as upstream, and `DeleteText` deletes the
_selection_ before the character behind the cursor — the two-argument forms in the port match
their upstream overloads one for one, including the `textLen` bookkeeping.

Verified-clean area (do not re-audit blindly): `core/GUI/TextSystem/TextContainer.cpp` — 58 rows,
0 UNCITED, 0 real SHALLOW (the remaining five flags are OVERLOAD pairing artefacts plus the
delegation row above).

## 2026-12-07 · r1935 — `View.cpp` read: one real repaint gap in `ResizeSubviews` (**GUI-6 fixed**)

Third per-file GUI read, and the largest flagged set in the set (24 UNCITED + 3 SHALLOW + 1 STUB).
Twenty-three rows were citation-only; one was a real missing call.

| Id    | Severity | Port location         | Oracle         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status                                      |
| ----- | -------- | --------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| GUI-6 | P3       | `View.resizeSubviews` | `View.cpp:601` | Upstream `ResizeSubviews` ends with `MarkDirty()`; the port's did not, relying on `setFrame`'s own mark. But `ContentContainer::SizeChanged` assigns the frame **directly** (it cannot call `SetFrame`, which would recurse through `SizeChanged`) and then calls `ResizeSubviews` (`TextContainer.cpp:580–585`) — on that path upstream's mark is the only repaint request, so a re-laid-out text container's option/span children could keep their old pixels until something else dirtied the view. Fixed; the law is now pinned by 8 tests. | `fixed r1935` (`r1935-view-resize.test.js`) |

Read clean and cited in place (each row now names its own body): `ResizeSubviews` (`:567–602`),
`SubviewAt` (`:517–532`), `ContainsView` (`:534–553`), `ConvertPointToSuper`/`FromSuper`
(`:310–313`, `:315–318`), `ConvertPointToWindow`/`FromWindow` (`:320–327`, `:329–336`),
`ConvertPointFromScreen` (`:348–356`), `ConvertRegion*` (`:358–392`), `RemoveFromSuperview`
(`:458–465`), `SetFrame` (`:604–608`), `SetFrameOrigin` (`:610–619`), `SetAutoResizeFlags`
(`:653–656`), the `Mouse*`/`Touch*`/`Controller*` forwarders (`:730–801`), `OnControllerButtonUp`
(`:875–892`) and the constructor (`:31–33`).

The autoresize law is worth naming because its flag names mislead: `if (ResizeRight) { if
(ResizeLeft) w += d; else x += d; } else if (ResizeLeft) x += d;` (`View.cpp:575–583`) — a
**single** side only moves the child, and only both sides stretch it. The r1935 test pins every
combination, both directions, and the clamping, so a later "cleanup" cannot quietly re-anchor it.

`core/GUI/View.cpp`: UNCITED 24 → 0. GUI seam set: 71 → 47.

## 2026-12-07 · r1934 — `EventMgr.cpp`'s eleven UNCITED bodies read clean

Second per-file GUI read (plan §8 item 4). The eleven UNCITED factory/monitor rows were read
against the oracle; all eleven are faithful, so the round's product is the citation they were
missing plus one documented shape conversion:

| area                                                         | verdict                                                                                                                                                            |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CreateMouseMotionEvent` (`:387–404`)                        | faithful — live `mouseButtonFlags`, `delta = MousePos() − pos`; its inline note cited `:413`, which is inside `CreateMouseWheelEvent` (drift, fixed to `:398–399`) |
| `CreateMouseWheelEvent` (`:406–413`)                         | faithful — a motion event retagged with the wheel vector as its delta                                                                                              |
| `CreateKeyEvent` (`:415–434`)                                | faithful — printable window `' ' … GEM_LEFT`, SHIFT case; its note cited `:437–444` (drift → `:429–431`)                                                           |
| `CreateTouchGesture` (`:471–482`)                            | faithful — a copy of the touch with `mod` cleared and `dTheta`/`dDist` added                                                                                       |
| `CreateTextEvent` (`:484–496`) ×2                            | faithful — the `const char*` overload only converts, both land one payload                                                                                         |
| `CreateControllerAxisEvent` (`:498–507`)                     | faithful — `{axis, axisPct, axisDelta}` + `isScreen`                                                                                                               |
| `CreateControllerButtonEvent` (`:509–525`)                   | faithful — the static mask is stamped before the pressed bit is applied, so A (bit 0) never records; already pinned in `gui-eventmgr.test.js`                      |
| `CreateRedrawRequestEvent` (`:527–533`)                      | faithful                                                                                                                                                           |
| `RegisterEventMonitor`/`UnRegisterEventMonitor` (`:356–367`) | faithful — upstream's function-static `id` is the instance counter                                                                                                 |
| `KeyEventFromController` (`:115–139`)                        | faithful — DPad only, `keycode = 0` otherwise; SHALLOW is the switch-vs-map artifact                                                                               |

**Documented deviation (new in this round):** C++'s `Event` is a tagged union and every helper
zeroes it first (`Event e = {}`). A JS object has no union, so payload fields live at the top level
(`event.deltaX`, `event.button`, `event.numFingers`, `event.dTheta`) and unset fields read as their
zero default — including `isScreen: false` on non-screen events. That convention was implied by
every helper and written nowhere; it is now a header note in `EventMgr.js`.

GUI seam set: UNCITED rows 82 → 71 (128 at r1933's start). `core/GUI/EventMgr.cpp` is down to its
single SHALLOW artifact.

## 2026-12-07 · r1933 — the UNCITED flag could not see joint doc blocks (**LB-3 fixed**)

Reading `core/GUI/Control.cpp`'s ten UNCITED rows showed the flag was wrong about eight of them:
the port writes one doc comment per _related pair_ ("OnMouseEnter / OnMouseLeave
(Control.cpp:296–304)"), it sits above the first method, and the census only attributed a doc block
to the definition it precedes — so every second body read as "no cite at all". The bodies were
faithful; the instrument was counting citations by adjacency.

| Id   | Severity | Port location                    | Oracle / tool            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status                             |
| ---- | -------- | -------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| LB-3 | P3       | `scripts/port-depth.mjs` UNCITED | the census, GUI seam set | A joint doc block cites several upstream methods but counted for one, inflating UNCITED: 128 GUI rows before, 82 after. Fixed with `sharedDocsFor()`: each definition is handed the preceding definition's doc block, and `jsFunctionMetrics` counts those cites **only when that block names this upstream method**, so the rule cannot hand a body a citation it never made. Pinned by one test in `scripts/port-depth.test.js` (61 tests). | `fixed r1933` (instrument + 1 pin) |

Verified clean in the same pass: all ten `Control.cpp` UNCITED bodies read faithful against the
oracle (`SetActionInterval`, `SupportsAction`, `PerformAction`, `IsFocused`, `IsDictBound`,
`ClearActionTimer`, `StartActionTimer`, `OnMouseLeave`, `OnTouchUp`, `HandleTouchActionTimer`).
Six cites were added or corrected so each body names its own source (`Control.cpp:57–63`,
`:65–68`, `:70–92`, `:202–205`, the Clear/Start pair, `:335–345` — the old `52–55` pointed at
`RemoveAction`'s tail, i.e. the r1932 drift class again). `core/GUI/Control.cpp` is now the first
GUI file with **0 flagged rows**.

## 2026-12-07 · r1932 — the GUI cites point at an older upstream (**GUI-5: 41 fixed, remainder open**)

The two drifted cites found in r1930 were the visible edge of a class: the GUI ports were written
against an older revision of their `.cpp`, so their doc-block spans drift further the deeper into
the file they point (`TextContainer.cpp` gained the `ContentContainer` block, so its offset grows
+12 → +52). Report: [`audit-gui-cites-2026-12-07.md`](audit-gui-cites-2026-12-07.md).

| Id    | Severity | Port location                                                          | Oracle / tool                                                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status                                                                |
| ----- | -------- | ---------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| GUI-5 | P3       | the 18 GUI port files with cites (`TextSystem/TextContainer.js` worst) | the census's C++ scanner; `check-oracle-cites --strict-names` | 182 cite/comment pairs disagree with the current oracle. **41 were provable** (the name has exactly one candidate whose body length equals the cited length, within 80 lines) and are rewritten: `TextContainer.js` 21, `TextArea.js` 5, `Console.js` 3, `View.js` 3, `Window.js` 2, `Control.js` 2, and one each in `EventMgr.js`, `GUIAnimation.js`, `GUIScriptInterface.js`, `Font.js`, `WindowManager.js`. `--strict-names` drops 1018 → 994. The other 141 are mostly _not_ drift (intentional sub-line pointers, overload pairs the probe mis-attributes, bodies that genuinely changed); they are settled per body during the §2.1 re-reads, never by mass-shifting a cite nobody read. **r2126 settled 57 more, each read against its body**: `TextContainer.js` 12 + `TextArea.js` 1 + the r1611 pin 3 (a stale header numbering — every getter's true line read out of `TextContainer.h`, e.g. `ContentFrame` 41→48, `Editable` 214→255, `TextColors` 220→279; the pin's `CursorEnd` 885→936, `FindContentForChar` 909→955), `GUIScript.js` 39 re-anchored to the true definition spans (`GetModalState` 11887→11078, `IsValidStoreItem` 7218→7206, `GetINIQuestsKey` 5230→5194, `Main`-class drifts of thousands of lines; four spans re-read line by line and verified), `Interface.js` 21 (`LoadEncoding` 3045–3093→**1607–1662** and its three in-body sub-cites, `AskAndExit` 1090→1988, `initAudio`'s whole statement map +3, `Main` 1029–1083→the do-loop 1030–1079). The tracker itself was corrected: it counted a **range inside the named function's own definition** as drift, so precise sub-line pointers (three `HandleFlags` branches, `GetSprite`'s palette lines) were reported as errors. `check-oracle-cites` now accepts that shape (definition span by brace match) and reports it separately — **131 accepted, so the honest backlog is 829, not 1017**; `--suggest` prints, under each drift, the cited line and the nearest lines that do mention the name, and `--only <path>` narrows the scan. **r2127 settled 36 more in `boot.js`** (43 rows → 9): the seams cite the _statement_ or the _definition_ they supply, so each row needed the shape read first — `core->Time.GetHour` is the DAYTIME row at `EffectQueue.cpp:2405` (cited 2425), `game->GetGlobal("CHAPTER", 0)` is the CHAPTER_CHECK row at `:2451` (cited 2444), `GlobalTimer::SetScreenShake` is `:266–278` (cited 150–156), `Interface::IsAvailable` `:1287–1290` (cited 543–546), `DisplayMarkupString` `DisplayMessage.cpp:139–144` (cited 133–138), `GameControl::SetScreenFlags` `:2775–2781` (cited 315–320), `Interface::LoadEncoding` `:1607–1662` (cited 3045–3093). Rows whose numbers were _right_ but whose shape was wrong were reworded, not renumbered (`GameGetPartyGold`/`GameGetFormation` `:4877–4887,:4931–4953`; `Projectile.cpp:222`, `:1560,1491`). Two rows are **wrong-file**, not drift and are left open for the next block: `Interface::SetEventFlag` is a header inline (`Interface.h:715`, was cited as `Interface.cpp:617–620`) and `HandleFlags (GUIScript.cpp:355–358)` names a file that never mentions it. The keyword-table class was measured before deciding anything: 25 of the 806 rows are `{ "objitemcounteq", GameScript::NumItems }` registrations whose JS name is the uppercase trigger keyword, too few to justify teaching the checker a lowercase-string rule. **r2128 took `GameScript/StatTriggerLinks.js` 25 → 0 — the first file with no drift left.** Its rows were three documented shapes, and the shape decided the edit: **registration rows** (`// ObjItemCountEQ (GameScript.cpp:360)`) cite `{ "objitemcounteq", GameScript::NumItems, 0 }` — the number was right in all 17, only the uppercase JS keyword could never match the lowercase table string, so each became `X = the registration row at GameScript.cpp:NNN, aliasing <handler>` (plain cite, range-checked); **grouped pointers** were split per name (`Race / Gender (Triggers.cpp:1898–1927), General / Specifics (:471–505)`); **real drift** was four neighbouring handlers — `Acquired` 1217–1230 → **1201–1212**, `PartyHasItemIdentified` 1246–1260 → **1232–1244**, `InventoryFull` 1262–1276 → **1246–1258**, `CalendarDay` 3231–3244 → **4237–4244**, plus `CheckItemType` 3011–3014 → **3019–3022**. Two rows named something the oracle does not have and were reworded against the evidence rather than renumbered: `Interface::Setup (Interface.cpp:322)` — there is no `Interface::Setup` (the latch is in the constructor) — and `Format truncates at the NUL (CString.h:160)`, where `NUL` is the concept on a line that does hold `str[LEN] = '\0';`. **r2129 cleared two test files (42 rows).** `test/fxopcodes.test.js` 29 → 0: its titles name an _effect_ and cite the handler line, so the two never match by name — each title now names the handler the line really is (`Protection:Projectile sets IMM_PROJECTILE — fx_protection_from_projectile (FXOpcodes.cpp:3317)`); the pass also caught a **wrong name**: `// RemoveEffectsFromLevel (EffectQueue.cpp:843)` — no such function exists, the real one is `EffectQueue::RemoveLevelEffects` at **:1655** — and three off-by-a-few spans (`FistHitModifier` 7679 is its label, the handler is 7680; `TimelessState` 7958 is `{`, the handler is 7957; `FindTraps` cited mid-body 4878, the handler starts 4840). `test/stat-trigger-links.test.js` 13 → 0: every title listed N trigger names against M≤N numbers, so the checker paired the last name with the first number; rewritten as ordered per-name pairs, which exposed three **missing/incorrect** entries — `AnyPCOnMap` had no number (2895), `HasImmunity` had none (the handler is `HasImmunityEffects`, 4169) and `ActionListEmpty` cited `ObjectActionListEmpty` (1493, correct is 1507). Every one of the ~40 numbers in those titles was then re-read against its definition. **r2130 taught the tracker Python and cleared two files.** GUIScripts are indentation-scoped, so the enclosure test (a range inside the named function's own definition) only knew C++ brace blocks — the checker now derives a `def`/`class` span from the next non-blank line indented no deeper than its header, which accepted **38** Python sub-line pointers across the tree (`CloseStoreWindow (GUISTORE.py:117–121)` really is inside `def CloseStoreWindow` at 111). `GUIScripts/GUISTORE.js` 18 → **0**: real drift was six of them — `IncreaseReputation` cited `GUIScript.cpp:7754–7769` (a `GetDrink` line; the handler is **4845–4862**), `QueryInteger` cited `GUIScript.cpp` but lives in `GUIClasses.py:266`, `ChangeStoreItem` cited 7471 (a `Flags ^=` line; handler **7605**), `IsValidStoreItem` cited 7245–7285 (true span 7206–7284), and the four `OpenStore*Window` names cited body lines instead of their `CreateTopWinLoader` assignments (535/702/804/967). `Scriptable/Actor.js` 10 → **0**: every row named _prose_ (`Time`, `EffectRefs`, `HP`, `Mage`, `Image`, `Pos`, `PCFs`) in the `Name (File:range)` shape — one real number was short (the CON-bonus block cited 2837–2840, the `newHP` math starts 2829) and the rest were reworded so the name is not pretending to be the cited symbol. **r2131 cleared `plugins/GUIScript/GUIScript.js` (49 → 0) and `core/Interface.js` (18 → 0).** The GUIScript rows were the tail of the r2126 finding — the file was written against a much older `GUIScript.cpp` — and 46 of them re-anchor cleanly onto their `static PyObject* GemRB_<Name>` definitions (`GameControlLocateActor` 3211–3229 → **3249–3266**, `AddGameTypeHint` 344–357 → **12672–12685**, `GetJournalEntry` 4707 → **5043–5064**, `ClearActions` 3136–3175 → **10740–10760**, `SaveGame_Get*` 2072–2142 → 4410–4526, `SetMap*` 4780–4925 → 9842–9984). Three needed a read: a section header whose numbers are _sections_ (`Table / Symbol`), a two-name doc block (`GetJournalSize` 5004 / `GetJournalEntry` 5043), and the `StoreActionType::Optional` enumerator (Store.h:44 is `Donate`, Optional is **38**). `core/Interface.js` had eighteen member/define cites and **four named things that do not exist** upstream: `InitSlotTypes` (the law is `struct SlotType` + the ctor's slottype block), `SetINIConfig` (the member is `INIConfig`, Interface.h:695), `Interface::Init` (the cited lines are LoadGemRBINI's `ASSIGN_RESREF` block) and `MainLoop` (`Interface::Main`). Real homes were off by hundreds of lines: `symbols` 336→**298**, `GameFeatures` 698→**306**, `SlotTypes` 80→**369**, `EventFlag` 186→**366**, `ControlStatus` Interface.h:68→**Game.h:262**, `MOUSE_ALL` InterfaceConfig.h:78→**WindowManager.h:39**, `GetCutSceneRunner` 451→**453**. **r2132 cleared four more files (41 rows).** `core/Map.js` 10 → 0 (the Map.h inline getters were cited up to 80 lines off: `GetAllActors` 363→**446**, `GetAmbients` 392→**561**, `GetAnimationCount` 417→**412**, `GetFirstAnimation` 425→**395**; `IsExplored` 720–725→**2716–2719**, `UpdateSpawns` 2210–2219→**2915–2932**, `HasActor` 1773–1795→**2578–2586**). `core/Strings/CString.js` 8 → 0 (`NoTransform` 11–14→**33–36**, `CopyFrom` 71–84→**93–106**, and the six `struct`/`using` comparators mapped by hand because a cite can name a _type_: CstrHash **38–54**, CstrHashCI **56**, CstrLess **58–70**, CstrLessCI **72**, CstrEq **74–82**, CstrEqCI **84**). `GUIScripts/GUICommonWindows.js` 10 → 0 (every function ~18 lines early: `SetTopWindow` 231–268→**224–252**, `OpenWindowOnce` 270–277→**254–260**, `ToggleWindow` 279–291→**262–273**, the four drag/portrait handlers, `SelectionChanged` 361–379→**343–363**). `GUIScripts/pst/GUIJRNL.js` 13 → 0 — and the cause was **ambiguity, not drift**: five GUIScripts ship a `GUIJRNL.py` (bg1/bg2/iwd/iwd2/pst), the port is the pst variant, and an unqualified cite resolves to whichever the checker indexed first, so every number was being read against another game's journal. The cites now say `pst/GUIJRNL.py`, and with that the ranges line up against the pst functions (`OpenQuestsWindow` **78–133**, `OpenBeastsWindow` **222–262**, `OpenLogWindow` **315–358**). **r2133 cleared thirteen files (83 rows) — 563 → 480.** The shapes were mostly positional, but four rows were not drift at all. `apps/game/gui-window.js` 9 → 0: `GUIFactory::LoadWindowPack` does not exist (the implementation is `CHUImporter::LoadWindowPack`, **CHUImporter.cpp:479–497**); `Interface::RunFunction (Game.cpp:869–872)` pointed at a `LoadProgress(100)` error return, the LoadScreen calls are **Game.cpp:856–859**; `GetSpell / PlaySound (GUIScript.cpp:8349–8377)` was a two-name block and is split per name (`GetSpell` **8349–8385**, `PlaySound` **3738–3780**); `GetRumour` 7815–7831→**10104–10115**; `SECONDS (GUIScript.cpp:4775–4782)` put a **unit** in the name slot and is now `GemRB_GetGameTime` **4775–4781** (its body is the ticks÷`defaultTicksPerSec` division); `GameControlLocateActor` is a **GUIScript binding, not a GameControl method** — `GemRB_GameControlLocateActor` **GUIScript.cpp:3249–3266** (it calls `gc->SetLastActor`); `Region (WindowManager.h:141)` is the `Region screen` **member at :71**. `GUIScripts/ActionsWindow.js` 8 → 0: seven definition re-anchors (`HasAnyActiveCasterLevel` 497–509→**1429–1439**, `CanUseActionButton` 478–495→**1405–1427**, `SetQSlotBtn` 301–322→**1382–1403**, `SetupActionButton` 324–547→**1327–1567**, `SetupItemAbilities` 201–290→**152–263**, `EquipmentPressed` 1190–1200→**1205–1214**, `SortUsableSpells` Spellbook.py 76–95→**169–185**) plus the `SELECTED` constant, whose branch sits inside `SetupActionButton` (**1356–1357**, accepted sub-line). `plugins/MVEPlayer/MVEPlayer.js` 5 → 0 — the whole `FrameResult` chain was cited one function early (`CopyFrame` 199–212→**179–190**, `ProcessChunksForFrame` 214–222→**192–201**, `ProcessSegment` 246–301→**237–278**, `UpdateFrameDuration` 303–318→**280–294**, `UpdateVideoMode` 320–331→**296–307**). `plugins/CREImporter/CREImporter.js` 5 → 0 (`ReadSpellbook` 711–758 had been pointed at `GetMemorizedSpell` → **1147–1207**; `ReadChrHeader` 438–455→**619–700**; `SetScriptName` 86–88→**83–87**; the two spell holders were **swapped** — `GetKnownSpell` 738→**721–730**, `GetMemorizedSpell` 729→**711–719**). `core/SaveGame.js` 7 → 0 — every header getter sat one neighbour up (`GetPortraitCount` 22→**26–29** through `GetSlotName` 50→**51–54**; the inline bodies make the block 26/30/34/38/42/46/51). `core/GameScript/ActionLinks.js` 7 → 0 (`RestUntilHealed` 5520–5537 is the **RestParty** line → **5566–5570**; `SetHP` 438 is `SetFaction` → **452–464**; `CreateCreatureObjectOffset` 811–814→**815–818**, `…OffScreen` 816–819→**820–823**, `ChangeAIType` 1010–1053→**7072–7115**). Two named things that do not exist upstream were reworded against the action table instead of renumbered: `Backstab` is the **`backstab` row aliasing `GameScript::Attack`** (GameScript.cpp:530) and `AllowAreaResting` is the row for `SetAreaRestFlag` (:55–64). `plugins/SDLVideo/DPadSoftKeyboard.js` 6 → 0 (all six 3–4 lines early, `StartInput` 12–19→**9–16** … `RemoveCharacter` 54–66→**51–64**). `core/OccupancyBitmap.js` 6 → 0 (`Bit` 118→**121**, `Clear` 27–32→**41–46**, `ClearRange` 34–42→**58–66**, `Set` 44–51→**68–75**, `Reset` 53–66→**77–89**, `Test` 68–73→**91–95**; the cites had been read off the template header rather than the members). `core/GameScript/DialogLinks.js` 6 → 0 — the **camelCase-keyword** shape again: `NumberOfTimesTalkedTo` can never match `{ "numberoftimestalkedto", GameScript::NumTimesTalkedTo, 0 }`, so each became `keyword → Symbol (GameScript.cpp:NNN)` with the (correct) numbers kept. `core/GUI/EventMgr.js` 6 → 0 (three `enum` cites started past their own header — `InputAxis` 65–71→**62–68**, `ControllerButton` 73–89→**70–87**, `EventTypeMask` 181–200→**177–210** — and the three controller→mouse adapters were 6–14 lines early). `core/Audio/BufferCache.js` 6 → 0 (`AudioBufferCache` alias 29→**32**; the LRUCache cites named the _eviction_ half — `Lookup` 84–90→**102–108**, `Touch` 92–103→**110–121**, `Remove` 105–118→**123–137**; the two capacity rows are **member declarations**, so `AudioPlayback`/`AmbientMgr` in the name slot had nothing to match and are now written as the members they are). `GUIScripts/GUICommon.js` 6 → 0 (`GetClassRowName` 316–331→**342–357**, `HasMultiClassBits` 333–341→**359–367**, `GetKitRowName` 305–314→**327–339**, `IsDualClassed` 343–344→**368–370**; `GUISystemVariable` is not a symbol — `SV_TOUCH` is the **enumerator at GUIScript.h:22**; `GetIniText` does not exist, the ini read is `PrepareINIKeyList` GUIOPTExtra.py:107–167). `boot.js` 6 → 0 (`EffectQueue::ResolveEffect` 141–150→**2265–2269**; `HandleFlags (GUIScript.cpp:355–358)` → **Interface.cpp:816–894**, the r2127 leftover; `GetRumour` →10104–10115; `GameData (Interface.cpp:1145)` → the ctor's audio block **1147–1150**, with `gamedata` at **302**; and a second **variant-ambiguous** cite, `LoadScreen.py:53` → `bg2/LoadScreen.py:41`). Thirty of the eighty-three were re-verified span-end-to-span-end against the oracle before writing (signature line, closing brace, blank line). **r2134 cleared five more files (25 rows) — 480 → 455.** `core/Video/Video.js` 5 → 0 and `core/Region.js` 5 → 0 were pure one-line shifts in header getters (`Size` 35→**36**, `Origin` 36→**37**, `Rect` 37→**38**, `SetOrigin` 39→**40**, `RenderOnDisplay` 46→**47**; `IsZero`/`IsInvalid` `Region.h` 41/42→**43/44** for the point and 133→**137** for the region — `Region.h` carries both overloads, so the pairing had to be read; `PointInside` 135→**139**, `Maximum` 176→**177**). `core/Projectile.js` 5 → 0: `GetName`/`GetType` off by one (319/320→**320/321**), and three rows that named the **port's own method** rather than the upstream site — `MissileSound` is the sound block inside `Projectile::Setup` (**327–332**), `ExplosionSound` is `InitExplodingPhase1`'s play plus `SpawnChildren`'s `AreaSound` branch (**1490–1492**, **1787**), and `TypeError` was a **JS error type in the name slot** (a concept cite — rewritten as prose). `core/GUI/View.js` 5 → 0 (`ViewFlags` enum 56–60→**61–65**; `SetCursor` 216–217→**254**; `BlitFlags::NONE` 150→**151**, the default-argument line; `DidDraw` 97–98→**121**; `GetScriptingRef` 962–967→**958–964**). `GUIScripts/InventoryCommon.js` 5 → 0 (`MouseEnterGround` 237–240→**234–237**, `MouseLeaveGround` 242–245→**239–242**, `GetIWD2RestrictedClassesAndKits` 332–368→**327–361**, `GetPSTPersonalizedRef` 918–926→**944–951** — it had been pointed at a _call_ of itself, and the `core->GetString` row is now `SetViewTooltipFromRef` **1399–1405**, the function that actually resolves the tooltip strref). Rule 17's refresh also landed (r2123–r2133 → `lessons-learned.md`: a reference is a claim about a _subject_, the four truthful cite forms, variant-qualified paths, grouped cites hiding omissions, the tracker itself as code, and span ends verified). **r2135 cleared five more (20 rows) — 455 → 435.** `plugins/SDLVideo/SDLVideo.js` 4 → 0 (`InCutSceneMode` 1817–1824→**2452–2463**, `DisableGameControl` 3786–3792→**3625–3629** — both cited a _neighbouring_ Interface method, not a shifted copy — and the two refresh-rate getters off by one, 58/59→**59/60**). `plugins/MUSImporter/MUSImporter.js` 4 → 0 (`Initialized` member 28→**31**, `OpenPlaylist` 50–139→**46–134**, `IsPlaying` 53→**65**, `IsCurrentPlayList` 265–269→**276–280**). `core/Strings/String.js` 4 → 0 — every helper was cited at the `template<typename STR>` line above it, so the numbers were right and the _name_ was one line early (`FindFirstOf` 30–39→**41–48**, `RTrimCopy` 93–98→**101–105**, `LTrim` 100–104→**108–111**, `TrimString` 106–111→**114–118**). `core/ScriptEngine.js` 4 → 0 (`UnregisterScriptingRef` 29–37→**26–35**; the three pure virtuals are declared one line after the cite, `Init` 196→**199**, `LoadScript` 197→**201**, `ExecString` 213→**215**). `GUIScripts/GUIOPTExtra.js` 4 → 0 (`TA_COLOR_NORMAL` GUIDefines.py 139→**63** — the cite had drifted to an unrelated `IE_FONT_ALIGN` constant; `CloseConfigWindow` 69–72→**74–76**, `GuessControlType` 148–161→**169–181**, and `OnChange` 193–195→**216**, the lambda-assignment line that _is_ the law). **r2136 cleared five test files (20 rows) — 435 → 415.** These were the r2129 shape again: a title names an _effect or stat_ while the cite lands on the _handler_ line, so the two can never match. `test/batch62-actor.test.js` 5 → 0 — the grouped `GetKitName/GetClassName/GetRaceName (Actor.cpp:2666–2693)` and `GetArmorFailure / GetTotalArmorFailure` rows were split per name and re-anchored onto the real definitions (`GetKitName` **11722–11734**, `GetClassName` **11716–11719**, `GetRaceName` **11835–11842**; `GetTotalArmorFailure` **11452–11457**, `GetArmorFailure` **11459–11475**; `CastingLevelBonus` **5276–5294** + `GetCasterLevel` **5296–5300**; `GetRacialEnemyBonus` **10984–11007**; `GetMaxEncumbrance` **10368–10379**). `test/truthfulness-sweep.test.js` 4 → 0 (`GetVEFObject` **259–280** with the VVC prose moved out of the name slot, `GetAvatarsCount` **219–222**, `TryToHide` **11099–11168** + `HideFailed` **11036–11064**, `CountItems` **224–233**). The three FX pin files (12 rows) now cite the **constant's own body line plus the handler span** — `IE_SURGEMOD` **7598** in `fx_wild_surge_modifier` **7595–7600**, `IE_DISABLECHUNKING` **6902**, `ApplyEffect` **7640** in `fx_apply_effect_curse` **7618–7645**, `FX_PERMANENT` **2487**, `HandleMainStatBonus` **895–932**, `IE_PHYSICALSPEED` **5572**, `Parameter2` **7363**, `STATE_BERSERK` **7020**, `IE_DAMAGEBONUS` **3030**, `IE_FISTDAMAGE` **7691** — because the first attempt (`— fx_handler (File:x–y)`) left those files with **zero** name-checkable cites: `NAMED` requires an uppercase start, so a lowercase `fx_*` handler is never verified. Coverage is back to 3/4/3 named cites in the three files. **r2137 cleared six source files (18 rows) — 415 → 397.** `plugins/SDLVideo/SDL20Video.js` 3 → 0 (`GetTexture` 195–198→**201–204**, `SetWindowTitle` 228→**232** — it pointed at the destructor declaration — `UpdateRenderTarget` 349–382→**344–378**). `plugins/SDLVideo/GamepadControl.js` 3 → 0 (all three ~8 lines early: `ConfigurePointer` 15–21→**7–13**, `GetPointerSpeed` 23–26→**15–18**, `SetGamepadPosition` 28–32→**20–24**). `plugins/CHUImporter/CHUImporter.js` 3 → 0 (`GetWindowsCount` 477→**473–476**; `TEXTEDIT` and `ResRefs` were **control-type and field concepts in the name slot** — the TEXTEDIT row now cites the branch lines (**248–252**, `new TextEdit` + `SetFont`) and the ResRef row is prose). `core/TraversabilityCache.js` 3 → 0 — the numbers were right and the **name was wrong**: upstream declares lowercase `CachedActorsState::clear/erase/emplace_back` (**277–283**, **285–291**, **293–300**), so the camelCase port names could never match. `core/Scriptable/OverHeadText.js` 3 → 0 (`OverHeadMsg` struct 18–26→**15–26**; `Empty` 36→**39**, `IsDisplaying` 37→**40**). `core/Scriptable/Highlightable.js` 3 → 0 (`SetCursor` 18–25→**47–50**, `GetOriginalName` 30→**58**, `CheckItemType` 118→**121**, the `core->CheckItemType` call line). **r2138 cleared five test files (15 rows) — 397 → 382.** All five are the effect-name-vs-handler-line shape, now settled with the r2136 form: `test/r1808-*` 3 → 0 (`DontJumpModifier`/`ExploreModifier` cite their **`EffectDesc` registration rows** — **534** and **543** — with the handlers noted at 5483/7339–7349; `IE_MISSILEHITBONUS` **5189** in `fx_missile_to_hit_modifier` 5185–5192; `IE_TITLE2` **7700** in `fx_title_modifier` 7697–7702). `test/r1800-*` 3 → 0 (`RL_MATCHSCHOOL` **6308**, `RL_MATCHSECTYPE` **6314**, `RL_REMOVEFIRST` **6426**, each with its handler span; the 229/230 row names both one-shot handlers, 6424–6428 and 6432–6436). `test/r1702-audit-fixes.js` 3 → 0 (`PartyHasItem` **7311** replaces the `Sender` _parameter_ in the name slot; `SHADOW_MARK_2` was a **race-range comment**, not a symbol — now prose against **7308**; `GetSequenceDuration` 181–183→**186**). `test/r1666-wave10-guis2-1-bag.js` 3 → 0 (`IE_GUI_BUTTON_DISABLED` GUISTORE.py **1703**; the `PC` concept became `SetEncumbranceLabels` **1154–1194**; `SetItemIcon` 8247–8290→**6513–6590**, the static helper, not the `Button_SetItemIcon` binding). `test/r1608-effectqueue-queries.js` 3 → 0 — its header comment cited **neighbouring** EffectQueue functions: `MaxParam1` 1936–1952→**1963–1977**, `HasOpcodeWithResource` 2296–2307→**2069–2079**, `ModifyAllEffectSources` 2324–2329→**349–354**. **r2139 cleared six more test files (18 rows) — 382 → 364.** `batch58-iwdopcodes.js` 3 → 0 (`NewStat` is the _port's_ seam, not an upstream symbol — the row now anchors on `STAT_MOD(IE_DIPLOMACY)` **1980** inside the skill-modifier block 1943–2006; `GEM_ACTIVE` 1735–1741→**1805** in `fx_cutscene` **1801–1807**; `AC` → `SetDeflectionBonus` **2036**). `batch4-image-mgr.js` 3 → 0 — the `.cpp`/`.h` pair had been written as one cite (`(ImageMgr.cpp:11, .h:26)`), so the name was checked against the **ID tag** line; split, each half lands (`ImageMgr.h:26`, `PalettedImageMgr.h:30`, `FontManager.h:23`, each the pure-virtual `GetSprite2D`/`GetFont`). `batch299-map-cursor-notes.js` 3 → 0 and `batch294-gamedata-colors.js` 3 → 0 were pure header-comment drift (`GetCursor` 1090–1102→**3277–3290**, `AddMapNote` 277–282→**2770–2773**, `RemoveMapNote` 284–292→**2787–2795**; `PreloadColors` 999–1008→**554–562**, `GetColor` 1010–1017→**564–571**, `ModifyColor` 1019–1022→**573–576** — and the `GetColorName` row, which named a _DisplayMessage_ call on the ModifyColor line, to **575**). `actor-damage.js` 3 → 0 (`HandleDamageTypeMods` 7815 was the comment above the definition → **7816–7875**; the `EA` row 4364–4372→**4360–4372**; `IF_ACTIVE` 4455–4538→**4455–4539**, one line short of the flag write). `ee-real-data.js` 3 → 0 (`SECONDS` → `GemRB_GetGameTime` **4775–4781**; two concept-in-slot rows — `WAV` and `ZLibManager` — reworded as prose). **r2140 cleared seven source files (21 rows) — 364 → 343.** `core/LRUCache.js` 3 → 0 and `core/Audio/MusicLoop.js` 3 → 0 were whole-file shifts (`Lookup` 84–90→**102–108**, `Touch` 92–103→**110–121**, `Remove` 105–118→**123–137**; `UpdateVolume` 56–59→**61–64**, `Pause` 61–64→**66–69**, `Resume` 66–69→**71–74**). `core/AreaAnimation.js` 3 → 0 (`SetPalette` 97–102→**107–112**, `Schedule` 104–112→**114–122**, `GetHeight` 114–117→**124–127**). `core/Game.js` 3 → 0 — two **grouped two-range** cites (`AddNPC / DelNPC (955–978,276–288)`, `GetGlobalActorByGlobalID / GetActorByGlobalID (207–220,2413–2420)`) where the numbers were right and only the pairing was not; split per name. `core/GameScript/GSUtils.js` 3 → 0 (`DisplayStringCore`/`DisplayStringCoreVC` 468–557/434–466 were **swapped** against their names; `TrapLaunch` is an `InfoPoint` **field** — the law is the branch at **901–902**; `CheckPointVariable` 1798–1801 was `SetPointVariable` → **1856–1860**). `GUIScripts/PortraitWindow.js` 3 → 0 (`MinimizePortraits` 239–240→**252–253** — the 239–240 range was `SetupButtonBorders`; `SetupButtonBorders` 222–237→**239–250**; `Interface::OpenStore` does not exist — `BARTER_PC` is written by **`SetCurrentStore` 3517–3539** at :3534 and cleared by `CloseCurrentStore` :3514). `GUIScripts/pst/PortraitWindow.js` 3 → 0 — `Control::SetVarAssoc` **was renamed**: the port's `bindDictVariable` mirrors **`Control::BindDictVariable` 179–200**; and `WF_BORDERLESS`/`IE_GUI_VIEW_IGNORE_EVENTS` are **GUIDefines.py** spellings of the C++ enumerators `Borderless` (Window.h:59) and `IgnoreEvents` (View.h:64). **r2141 cleared twelve GUIScripts files (18 rows) — 343 → 325.** `CharGenEnd.js` 2 → 0 (`CustomizeChar` 100–118→**95–111**, `RunGame` 120–150→**112–148**). `DualClass.js` 3 → 0 (`DCClassSelect` 351–383→**344–378**, `DCClassBackPress` 439–444→**435–442**, `DCMainSkillsPress` 446–456→**443–456**). `GUICG22.js` 1 → 0 (`KitPress` 183–216→`bg2/GUICG22.py` **175–206**). `GUICG4.js` 1 → 0 — a **three-range group** (`239–244,256–260,264–269` for Minus/Just/PlusPress) split per name (**239–243**, **256–260**, **264–282**). `GUICG6.js` and `GUICG9.js` 1 each → 0 — both cited line 18 (`RedrawSkills`) for `OnLoad`, which is **26** in bg1/bg2 GUICG6 and **20** (bg2) / 25 (bg1) in GUICG9 — now variant-qualified `bg2/…`. `Container.js` 1 → 0 (`ControlAction.RightClick` is a **port-local enum**, so the cite now names the upstream `OnPress` handler, **269–273**). `GUIMG.js` + `GUIPR.js` 1 each → 0: `View_SetText` does not exist — the binding that resolves a StrRef is **`GemRB_Control_SetText` 1332–1357** (1391–1397 was `GemRB_TextArea_Append`). `GUIOPT.js` 2 → 0 (`OpenSaveMsgWindow` 450–453→**446–451**; `OpenQuitMsgWindow` 241–273→**480–516**, bg2's own definition, not the pst one at 299). `GUIREC.js` 3 → 0 — three **section labels** (`Stats`, `Alignment`, `Gender`) in the name slot against neighbouring field lines; each is prose now with the real block (**142–184**, **197–200**, **203–208**). `GUIINV.js` 1 → 0 (`EEs` → "the enhanced editions"). **r2142 cleared fourteen small files (17 rows) — 325 → 308.** `GUIRECCommon.js` 1 → 0 (`NextSound` 214–218→**204–210**). `GUIWORLD.js` 1 → 0 (`DialogStarted` 49–56→**44–56**). `LoadScreen.js` 1 → 0 — `SetLoadScreen (Game.cpp:869–872)` was the **`LoadProgress(100)` error return**, the same wrong-address as r2133's `RunFunction` row; the calls are **856–859**. `PaperDoll.js` 1 → 0 (`ColorTable` 10→**16**). `Spellbook.js` 1 → 0 (`GetSpelldataIndex` 8446–8460→**8435–8448** — it cited the _body_ of the binding, not its signature). `iwd2/Abilities.js` 2 → 0 (`GetModColor` 66–72→**63–70**, `RollPress` 74–93→**71–93**). `iwd2/Enemy.js` 1 → 0 (`BackPress` 143–148→**140–146**). `iwd2/IDLUCommon.js` 2 → 0 (`MakeSpellCount` 170–176→**157–164**, `SetSpellFocus` 178–188→**165–188**). `iwd2/GUIINV.js` 1 → 0 — `UpdateQuickSlots` **does not exist** in any GUIINV.py; the law is `GetEquippedQuickSlot (iwd2/GUIINV.py:148)`. `iwd2/GUIREC.js` 1 → 0 (`PC` parameter concept → plain range **909–913**). `pst/QuitGame.js` 1 → 0 (a three-number `19,21,27` group that matches neither variant → `pst/QuitGame.py:19–28`). `core/Animation.js` 1 → 0 (`GetFrameCount` 64→**66**), `core/AnimationFactory.js` 2 → 0 (`GetCycleCount` 33→**35**, `GetFrameCount` 34→**36** — both cited the `GetFrame`/`GetFrameWithoutCycle` declaration above them), `core/Audio/Ambient.js` 1 → 0 (`GetSound` 28–32→**33–37**). | `open` — 41 fixed r1932, 541 settled r2126–r2142 (backlog 1017 → 308) |

`check-oracle-cites` cannot see this class: it checks that the file exists and that `1 ≤ start ≤
end ≤ lines`, so a cite pointing at the neighbouring function passes. `--strict-names` (which
searches the slice for the method name) stays report-only because its population is large — it
is now the number that tracks this finding down.

## 2026-12-07 · r1931 — first per-file GUI read: `View.cpp`'s flagged rows (**GUI-3, GUI-4 fixed**)

Plan §8 item 4's per-file §2.1 reads begin at the census's top-ranked file. The six STUB/SHALLOW
rows of `core/GUI/View.cpp` were read against the oracle ([audit §7](audit-gui-seams-2026-12-07.md)):
four are artefacts or a documented deviation, two are real gaps.

| Id    | Severity | Port location           | Oracle             | Finding                                                                                                                                                                                                                                                                                                                                                                        | Status                                        |
| ----- | -------- | ----------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| GUI-3 | P3       | `View.isDisabledCursor` | `View.cpp:145–151` | Returned `false` unconditionally, with a comment claiming "the port has no DebugMode switch" — stale: `Debug.js` has the `DebugModes` word and `inDebugMode`. Under `DebugMode::VIEWS` upstream answers `IsDisabled()`, and the cursor lookup (`WindowManager.js:516` via `Window.cpp:495–497`) consumes exactly that. Fixed: the VIEWS arm, the window-forwarded hint pinned. | `fixed r1931` (`r1931-view-gui-rows.test.js`) |
| GUI-4 | P3       | `View.removeSubview`    | `View.cpp:431–456` | Upstream refuses a view whose `superView` is not this view _before_ scanning `subViews`; the port scanned `indexOf` first, so an inconsistent `superView` could unlink a child of another parent. Fixed: the guard, plus rule-12 logs for the refusal and for the upstream-`assert`-only list mismatch.                                                                        | `fixed r1931` (same file)                     |

Read clean in the same pass (artefacts, pinned so no later round re-digs them): `SetFrameSize`
delegates to `setFrame`, which carries the whole law (`max(0, …)`, the `oldSize == s` early
return, `ResizeSubviews` then `SizeChanged`); `Draw` carries the steps plus the VIEWS overlay;
`ContainsView` is recursive both ways. `DrawBackground`'s missing `rgn` overload is the port's
documented clip deviation.

## 2026-12-07 · r1930 — the GUI seam set's seven "unresolved" rows were all folds (**GUI-2 fixed**)

The `--seams` census (19 GUI `.cpp` records, plan §8 item 1) reported 1–2 unresolved upstream
functions on five files. A fresh run named them; every one is a body the port keeps inside
another function, and all are now registered in `scripts/port-resolve.mjs` `FOLDED` — see
[`audit-gui-seams-2026-12-07.md`](audit-gui-seams-2026-12-07.md) §6 for the row-by-row table:

| Id    | Severity | Port location                                                                                     | Oracle                                                                                                                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status                                   |
| ----- | -------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| GUI-2 | P3       | `core/GUI/Window.js`, `WindowManager.js`, `View.js`, `TextArea.js`, `TextSystem/TextContainer.js` | `WindowManager.cpp:351–358`, `Window.cpp:361–386,388–401`, `View.cpp:20–28`, `TextArea.cpp:102–105`, `TextContainer.cpp:421–441` | Seven upstream functions looked absent: `ScreenPosFromEvent`, `DispatchMouseMotion`, `DispatchMouseDown`, `View::DragOp::DragOp`, `SpanSelector::KeyEvent` and the two `EraseContent` overloads. All seven are the port's inline single-pass dispatch / class constructor / erase helpers, each with the upstream span cited at the JS site. Also fixed: `TextContainer.js:490,501` cited `:401–412`/`:414–421`, which is `RemoveContent`'s span — 20 lines off the `EraseContent` bodies. | `fixed r1930` (7 folds; cites corrected) |

Because the seam set is now clean, `port-depth --check` also measures seam records and fails
on an unresolved row there (drift and "unmeasured" stay limited to the must-port records, since
seam depth is deliberately informational). Verified stays **966** (no ledger status changed).

## 2026-12-07 · r1929 — the depth census stops calling documented answers "unresolved" (**LB-2 fixed**)

The Phase 0 instrument (`scripts/port-depth.mjs`) was re-run before trusting its
"unresolved" column for the LB-1 re-baseline. Four rows came back unresolved, and none of
them was a missing port:

| Id   | Severity | Port location                            | Oracle / tool                                                                         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status                                                 |
| ---- | -------- | ---------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| LB-2 | P3       | `scripts/port-depth.mjs` `--all` row set | `GameScript.cpp:2175`, `PSTOpcodes.cpp:79`, `IWDOpcodes.cpp:280`, `FXOpcodes.cpp:780` | The unresolved bucket mixed three different things. (a) `PrintAction` is a `static` formatter — invisible to the method census and never a JS function, because the port hands its own format string to `logData` (`GameScript.js:605–614`; upstream calls at `:2278`, `:2287`). (b) The three opcode plugins keep a **null-handler placeholder row** for opcode numbers the plugin itself leaves unhandled (`EffectDesc(nullptr, nullptr, 0, 0)`; FXOpcodes spells it `NULL`), so having no JS handler is correct. Nothing was missing; the tool was asking the wrong question. | `fixed r1929` (`scripts/port-depth.test.js`, 60 tests) |

What changed: `PrintAction` is registered in `scripts/port-resolve.mjs` `FOLDED`; a null
handler is now an `upstream placeholder` row (counted in the report header and in
`summary.json`, never as a gap); `isUnresolved()` is the single definition of a real gap;
and `port-depth --check` — which runs inside `npm run check` — now **fails** on a gap
instead of printing it, which the ledger's own risk table (§14, "Stale ledger again") asked
for once the report was clean. It is: **0 unresolved across the 26 must-port partials**,
0 drifted, 0 unmeasured.

Two adjacent readings from the same pass (both clean, recorded so a later round does not
re-dig them):

- `core/Inventory.cpp`'s three SHALLOW rows are LOC-formatting artifacts, not thin bodies:
  `hasItemInSlot` (`Inventory.cpp:233–246`, 11 up LOC vs 4 JS LOC, branches 4/4),
  `getEquipExclusion` (`:1896–1909`, branches 2/2) and `Init` (`:74–87`) — the last is the
  module-level slot statics (a JS class has no per-instance `Init()`), and `getEquipExclusion`'s
  upstream `gamedata->FreeItem` is RCCache reference bookkeeping the port documents at
  `Inventory.js:1179` (the cache owns the lifetime). `GetWeaponSlot` stays OVERLOAD: the
  documented overload-pairing artifact.
- A stale `grb-tmp/port-depth/` set from ~r1767 claimed 14 unresolved `GameScript.cpp`
  names; the current census finds none, because those bodies were folded into
  `ScriptTables.js` and registered. Regenerate before trusting a stored report.

LB-1 stays open: the instrument is now honest, the per-file percentage re-baseline (a
note-trail reading, `core/Inventory.cpp` first) is the next ledger unit.

## 2026-12-07 · r1927 — Phase 6 §9.2 verified; the ledger's hand percentages lag it (**LB-1 open**)

Report: [`audit-ledger-baseline-2026-12-07.md`](audit-ledger-baseline-2026-12-07.md).

| Id  | Severity | Port location | Oracle / tool | Finding | Status |
| --- | -------- | ------------- | ------------- | ------- | ------ |

Verified clean in the same pass (§9.2 items 1 and 3): `Actor::CheckOnDeath` / `DestroySelf`
(`Actor.cpp:5783–5920`) are ported (`Actor.js:5474`, `:6005`) and pinned by
`r1553-actor-checkondeath.test.js`; `Map::UpdateScripts` (`Map.cpp:424–646`) is
`Map.js:815` and drives `checkOnDeath` at `:918`. The "VVC rotated/sequenced subset" has no
upstream counterpart by that name — the VEF/VVC phase machine (`P_ONSET`/`P_HOLD`/`P_RELEASE`,
`SetPhase`, `UpdatePhase`) is ported in `ScriptedAnimation.js:53,301,506`.

Verified stays **966** (no ledger status changed this round).

## 2026-12-07 · r1926 — Phase 6 §9.1's SDL driver surface (**SD-1 fixed**)

Report: [`audit-sdl-driver-2026-12-07.md`](audit-sdl-driver-2026-12-07.md). Every name in
§9.1 checked against `plugins/SDLVideo/`:

| Id   | Severity | Port location                | Oracle                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                          | Status                                          |
| ---- | -------- | ---------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| SD-1 | P2       | `SDLVideo.processAxisMotion` | `SDLVideo.cpp:273–341`, `GamepadControl.cpp:36–43` | The axis law was ported but had **no pin** — `r1337` covered the controller events, `r1338` the touch path, nothing covered held-stick cursor motion, the screen clamp or the scroll-key transitions. Six tests added; they also pin upstream's dead-zone asymmetry (`(0 > dz) - (0 < dz)` is -1, so a resting stick dispatches a zero-delta motion event every tick) so a "fix" cannot change the event stream. | `fixed r1926` (`r1926-sdl-axis-motion.test.js`) |

Verified clean in the same pass: `ProcessControllerEvent` (`SDL20Video.cpp:780–860`),
`GetTouchFingers` (`:758–776`) and the touch/gesture branches (`:862–930`) are ported and
pinned by `r1337`/`r1338`; gamepad init (`:100–107`) and the KMSDRM probe (`:150–166`) are
ported. `GLSLProgram.cpp` and `SDL12Video.cpp` belong to builds this port does not mirror
(`CMakeLists.txt:9–53`: `OPENGL_BACKEND=None` by default; `SDL12Video` is the non-SDL2
backend), and five headers have no `.cpp` at all — their `Readiness: replaced` records are
correct.

Verified stays **966** (no ledger marker changes).

## 2026-12-07 · r1925 — Phase 5 §8's named GUI-seam gaps (verified clean)

Verification pass, no engine change. Report:
[`audit-gui-seams-2026-12-07.md`](audit-gui-seams-2026-12-07.md). The §8 item-2 gap list was
carried from the r1772 notes; checked one by one against `_blobs_/gemrb-master/gemrb/` it is
now closed — and four of its thirteen names were never gaps at all:

| Name                                                                | Verdict                                                                                  |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `TextArea.h` `InsertText`                                           | **stale** — commented out upstream (`TextArea.h:144`), no definition                     |
| `TextArea.h` `SetSelectable`                                        | **stale** — declared (`:160`) but never defined or called anywhere in the oracle         |
| `GUIScriptInterface` `GetScriptGroupFromObject`                     | **stale** — does not exist in the oracle                                                 |
| `GUIFactory` `DestroyWindow`                                        | **stale** — does not exist in the oracle (only `SDL_DestroyWindow`, `SDL20Video.cpp:85`) |
| `ScriptingClass()`                                                  | already-documented Python-proxy deviation (`GUIScriptInterface.js:19,35,46`)             |
| `SetFont`/`ClearText`/`MarkDialogStart`/`TextHeight`/`SelectOption` | ported (`TextArea.js:388,340,378,517,640–681`)                                           |
| `EventMgr` view-side controller consumption                         | ported (`View.js:293–300`; `EventMgr.js:48–100,142–190,345–352`)                         |
| `Control.h:157` `QueryText` default                                 | ported (`Control.js:293–295`)                                                            |
| `Font.h` declarations                                               | ported, atlas drawing through the video seam (`Font.js:227–255,308–662`)                 |

Item 3 verified done too: no `title=` on any engine-drawn control (the remaining `.title`
writes are host chrome: `apps/game/main.js:348,335,1565,2493`, `log-console.js:224`), and the
cursor is engine-drawn (`main.js:1762–1767`, `style.css:589`). Item 4's exit criterion was
re-worded accordingly — the literal `grep -r "title=" apps/game` could never pass.

Verified stays **966** (no engine file touched).

## 2026-12-07 · r1924 — GUISTORE's rent pane + store placement (**RT-1..RT-4, ST-5 fixed**)

Sixth store slice, and the one that closes §7.2 item 8 for BG2:EE. Slice report:
[`audit-store-rent-2026-12-07.md`](audit-store-rent-2026-12-07.md). It also closes the
**ST-5** placement row from r1918 — the IWD2 `WF_ALPHA_CHANNEL` half and the zero-size
Escape button (`CreateButton(99,0,0,0,0)` + `MakeEscape`, `GUISTORE.py:151–157`), pinned
by `r1924-store-placement.test.js`; the row is archived.

| Id   | Severity | Port location                 | Oracle                                                         | Finding                                                                                                                                                                                                                                                                                                             | Status                                     |
| ---- | -------- | ----------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| RT-1 | P2       | `bindStoreRentWindow` seeding | `GUISTORE.py:906–913`, `GUIScript.cpp:7129–7141`, `:1871–1882` | The store dictionary spells an unavailable room `None`, `None or 0` is 0, so the seed always picks tier 0 — and the `SetVarAssoc` loop (SET mirroring) then leaves `RentIndex` on the **last** truthy-price tier. The port seeded the first available tier _after_ the loop, opening the pane on the cheapest room. | `fixed r1924` (`r1924-store-rent.test.js`) |
| RT-2 | P3       | room enable law               | `GUISTORE.py:919–921`, `:932–934`                              | `if not ok` disables a **zero**-priced room too; the port only refused `null`/negative prices.                                                                                                                                                                                                                      | `fixed r1924`                              |
| RT-3 | P3       | PST ids + room texts          | `GUISTORE.py:893–901`, `:72–73`, `:85–86`                      | PST remaps RENTBTN 8 / RENTTA 9 / STOTITLE 0x1000000a / STOGOLD 0x1000000b / RENTLBL 0x1000000c and has its own room name/description tuples; the port used the BG2 ids and texts everywhere.                                                                                                                       | `fixed r1924`                              |
| RT-4 | P3       | BG1 room-label sprites        | `GUISTORE.py:928–931`                                          | BG1's `SetSprites("GUISTROC", 0,1,2,0,3)` on each room radio was missing entirely.                                                                                                                                                                                                                                  | `fixed r1924`                              |

Registered as deviations (not defects), each with the oracle cite in the code:
RT-2's unavailable-tier guard in `RentRoom` (upstream would rent a `None`-priced room for
0 gold), RT-3's double-click guard (upstream's `RestParty` is synchronous), RT-4's redraw
before the rest error (upstream shows it over a stale gold label).

Verified stays **966** (GUISTORE.js carries no `verified` markers).

## 2026-12-07 · r1922 — GUISTORE's donate pane (**DT-1 fixed**)

Fourth store slice: `InitStoreDonateWindow` / `UpdateStoreDonateWindow` / `DonateGold`
(`GUISTORE.py:634–698`, `:1802–1835`) and the `IncreaseReputation` law they call
(`GUIScript.cpp:4845–4860`). The pane is otherwise faithful — the clamp, the reputation rows, the
`donarumr` chance with its 100 cap, the good/bad feedback pair and the store's own rumour table all
match — with one real defect:

| Id   | Severity | Port location                  | Oracle                                       | Finding                                                                                                                                                                                                                                                                                                                                    | Status                                       |
| ---- | -------- | ------------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| DT-1 | P2       | the donate pane's +/− handlers | `GUIScript.cpp:10536–10542` (`QueryInteger`) | The handlers read the field with `Number(text)`, so an empty or non-numeric entry gave `NaN` and "+" wrote the literal string `NaN` into the donation field (with Donate left in a state the player could not recover from). `QueryInteger` reads 0; one tolerant parse now feeds the field, the clamp, the enable state and `DonateGold`. | `fixed r1922` (`r1922-store-donate.test.js`) |

Also noted while reading (no change): `UpdateStoreDonateWindow` reads the field through raw
control 5 rather than the `STOTEDIT` alias (`:690`), so on PST it reads the wrong control — an
upstream quirk the port sidesteps by using its own alias-bound handle.

Verified stays **966**.

## 2026-12-07 · r1921 — GUISTORE's identify pane + the shared title law (**ST-15..ST-19 fixed**)

Third store slice. Slice report:
[`audit-store-identify-2026-12-07.md`](audit-store-identify-2026-12-07.md).

| Id    | Severity | Port location                 | Oracle                  | Finding                                                                                                                                                                                                   | Status                                         |
| ----- | -------- | ----------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| ST-15 | P2       | `storeTitleText` (was inline) | `GUISTORE.py:969–988`   | The title is upper-cased except on **IWD2**, which passes the raw StrRef (`:973–977`); the port upper-cased everywhere and two panes (shopping, steal) not at all. One helper now serves all seven sites. | `fixed r1921` (`r1921-store-identify.test.js`) |
| ST-16 | P2       | identify row labels           | `GUISTORE.py:1405–1412` | The caption ids move with the family (0x1000000c / 0x1000000d on IWD2 / 0x10000009 on PST); the port always used 0x1000000c, so IWD2/PST wrote to a control that does not exist.                          | `fixed r1921`                                  |
| ST-17 | P2       | cure row labels               | `GUISTORE.py:753–755`   | The cure pane's own triple: +1 on IWD2 and **0x10000008** on PST (not the identify pane's 0x10000009). Found because both binders shared one expression.                                                  | `fixed r1921`                                  |
| ST-18 | P2       | `updateStoreIdentifyLabels`   | `GUISTORE.py:978–985`   | A container's identify pane must show the **bag's** name; the port always passed `null` and showed the PC's.                                                                                              | `fixed r1921`                                  |
| ST-19 | P2       | `updateStoreIdentifyLabels`   | `GUISTORE.py:983–984`   | The name label read `pc.Name`, which the actor record does not carry — an empty label. `GetPlayerName (pc, 0)` is `pc.getName()`.                                                                         | `fixed r1921`                                  |
| ST-20 | P3       | identify row sprites          | `GUISTORE.py:499–500`   | IWD1/IWD2 rows get `SetSprites ("GUISTMSC", 0,1,2,0,3)`; `Button` has no `SetSprites` port yet, so this waits for the IWD CHU sprite pack.                                                                | `open`                                         |

Verified stays **966**.

## 2026-12-07 · r1919 — GUISTORE's shopping/steal redraw (**ST-7, ST-9 fixed**; ST-6, ST-8, ST-10 open)

Second store slice: `SetupItems`' label and price laws, the two action captions, and the pane's
`Inventory` flag. Slice report: [`audit-store-redraw-2026-12-07.md`](audit-store-redraw-2026-12-07.md).

| Id   | Severity | Port location                              | Oracle                              | Finding                                                                                                                                                                  | Status                                       |
| ---- | -------- | ------------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| ST-7 | P2       | `setupItemsLabel` (was inline 28337/10162) | `GUISTORE.py:1711–1727`, `:76`      | No family dispatch: IWD1/IWD2 never got 24890, the `steal → item name` arm never ran, PST was not excluded. Now one helper feeds both the shopping and the steal redraw. | `fixed r1919` (`r1919-store-redraw.test.js`) |
| ST-9 | P2       | `redraw`'s close-container block           | `GUISTORE.py:1264–1276`, `:400–403` | The redraw ran on every game; upstream keeps it inside `GameCheck.IsBG2OrEE ()` (the Init half is unconditional, so only the redraw moves).                              | `fixed r1919`                                |

The three open rows are one job, measured: turning ST-6 on alone broke `gui-inventory.test.js:527`
(bag deposit went disabled — the port's `saleQuote` is 0 for containers) and ST-8 alone broke
`:983` (`'150' !== '10500'`), because `Inventory` drives the two sums, the price labels, the quote
and the captions together. Verified stays **966**.

## 2026-12-07 · r1918 — GUISTORE's heal pane (**ST-1..ST-4 fixed r1918**; ST-5 fixed r1924, archived)

First read of the temple cure pane plus the shared `ItemButtonCount` law; the slice report is
[`audit-store-heal-2026-12-07.md`](audit-store-heal-2026-12-07.md). Four divergences:

| Id   | Severity | Port location                          | Oracle                                                     | Finding                                                                                                                                                                           | Status                                     |
| ---- | -------- | -------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| ST-1 | P2       | `spellDescRef` (was `spell.SpellDesc`) | `GUISTORE.py:783–785`, `GUIScript.cpp:7800–7807,7839–7840` | The cure list showed the SPL's own description; upstream's `GetStoreCure` fills `Description` from `speldesc.2da`'s DESCRIPTION (the cure modal keeps the SPL desc — on purpose). | `fixed r1918` (`r1918-store-heal.test.js`) |
| ST-2 | P3       | `buyHeal`'s sound chain                | `GUISTORE.py:1894–1901`, `:206–209`                        | The middle arm was missing and `storespl` was loaded even on IWD2: upstream is storespl.SOUND (not IWD2) → PST speldesc.SOUND_EFFECT → the spell's `Completion`.                  | `fixed r1918`                              |
| ST-3 | P2       | `itemButtonCount` (five call sites)    | `GUISTORE.py:44–48`                                        | `ItemButtonCount` is `IsIWD2 () or IsAnyEE ()` → 6 else 4; the port tested `isEE` only, so IWD2 lost two rows in all five store panes.                                            | `fixed r1918`                              |
| ST-4 | P2       | `realCurePrice`                        | `GUISTORE.py:1734–1741`                                    | A missing `raisdead.2da` fell back to the STO price with no log (rule 12). Now a WARNING names the price and the cure.                                                            | `fixed r1918`                              |
| ST-5 | P3       | `positionStoreWinRelativeTo`           | `GUISTORE.py:146–162`                                      | The IWD2 branch's `SetFlags (WF_ALPHA_CHANNEL, OP_OR)` half is missing; left for the store-placement round (the module-level `storeWindow` makes it unpinnable here).             | `fixed r1924` — archived                   |

Two deliberate port corrections are **kept** and now recorded (decisions r1918): Heal is gated on
the same dead/non-living test that shades the row (upstream enables it and `BuyHeal` never
re-checks), and the scrollbar range is `CuresCount - ItemButtonCount` (upstream hardcodes `- 4`).
Verified stays **966** — GUISTORE.js carries no marker, so nothing enters the population.

## 2026-12-07 · r1917 — `ReactivateBaseClass`'s proficiency block (verified clean, no rows)

`LevelUp.py:529–550` restores the stored proficiency ranks in six lines with three family
branches: the `weapprof` offset is 8 on `IsBG2OrEE` and 0 otherwise (`:531–534`), BG1 shifts each
stat id by `IE_PROFICIENCYBASTARDSWORD` (`:537–538`), and only `IsBG2OrEE` applies a
`"Proficiency"` effect while everyone else writes the base stat (`:545–548`). The port's
`core/LevelUp.js` had all three right, but r1895's harness used an **empty** `weapprof`, so none of
them was exercised. Now pinned by `r1917-levelup-reactivate-profs.test.js` (4 tests): the two
offsets over a ten-row table (2 rows vs 10, first id 108 vs 100), the BG1 shift on every visited
row, the effect-vs-base-write split with the `(former << 3) | former` value, and the
"rank already restored ⇒ nothing happens" guard. **No divergence.** Verified 966 (no new markers).

## 2026-12-07 · r1916 — `OpenLevelUpWindow`'s game-family branches (**fixed r1916**)

| Field         | Value                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P2 (non-BG2 games get the wrong level-up window)                                                                                                                                                                                                                                                                                                                              |
| Subsystem     | GUI scripts — level up (`GUIScripts/LevelUp.js`)                                                                                                                                                                                                                                                                                                                              |
| Port location | `openLevelUpWindow`                                                                                                                                                                                                                                                                                                                                                           |
| Oracle        | `LevelUp.py:65–70` (info 125 + `DeleteControl (0x1000007e)` inside `IsBG2 () or IsAnyEE ()`), `:185–199` (BG1/IWD1 AC/HP labels on 0x10000057/58/59 with tooltips 17183/17184/17378), `:262–267` (news area 110 on BG2/EE, **42** elsewhere with the stat overview)                                                                                                           |
| Finding       | Three branches were wrong in the same direction: the info button and the title delete ran **unconditionally** (so a non-BG2 CHU that happens to own control 125 would get an EE handler), the news was always written to 110 while 42 never got anything, and the BG1/IWD1 label block was missing entirely.                                                                  |
| Fix           | One `levelUpChrome(svc)` selector (`ee`, `info`, `hideCharGenTitle`, `textArea`, `statLabels`) now drives all four decisions, the non-EE branch writes `getStatOverview(pc, levelDiff, services)` into 42, and the three BG1/IWD1 labels are wired with their tooltips. Pinned by `r1916-levelup-chrome.test.js` (4 tests over `bg2`/`bg2ee`/`bg1`/`iwd`/`how`/`iwd2`/`pst`). |
| Status        | `fixed r1916`                                                                                                                                                                                                                                                                                                                                                                 |

The `ee` flag is pinned as _exactly_ `IsBG2 () or IsAnyEE ()` — so classic BG2 belongs to the "ee"
side, the same trap r1908 recorded for `IsBG2OrEE`. Verified 965 → 966.

## 2026-12-07 · r1915 — `RedrawSkills` re-enabled the HLA button (**fixed r1915**)

| Field         | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P1 (repeated HLA picks)                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Subsystem     | GUI scripts — level up (`GUIScripts/LevelUp.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Port location | `redrawSkillsWindow`, control 126                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Oracle        | `LevelUp.py:302–307` — `if (IsBG2 or IsAnyEE) and HLACount == 0: HLAButton.SetState (DISABLED)`. Nothing else ever touches that button's state; `LevelUpHLAPress` (`:501–513`) zeroes `HLACount`, calls `RedrawSkills ()` and only then restores the count                                                                                                                                                                                                                                    |
| Finding       | The port "helpfully" re-enabled the button whenever the budget came back (`hlaCount > 0 ? UNPRESSED : DISABLED`), with a comment claiming upstream left it stuck after a cancelled HLA window. The rationale misreads the flow: `LevelUpHLAPress` zeroes the count _on purpose_ so this redraw retires the button (the HLA window has no cancel, and upstream's comment says the count "is guaranteed to come back as 0"). Re-enabling it would let a player press HLA again and stack picks. |
| Fix           | The redraw only disables now (`if (hlaCount === 0) …setState(DISABLED)`), the deviation comment is replaced by the law and its reason, and the pin that asserted the re-enable now asserts the button stays disabled when a budget "comes back" (`gui-levelup-skills.test.js`, r1898 suite).                                                                                                                                                                                                  |
| Status        | `fixed r1915`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |

Shape note: upstream's build-time else uses `SetFlags (IE_GUI_BUTTON_DISABLED, OP_OR)` while the port
relies on the `RedrawSkills ()` call at `:269` to set the state; both leave the control disabled
before the window is shown, and the flag/state distinction only matters for a button that is never
re-enabled (see the fix above).

## 2026-12-07 · r1914 — the last two dual-class flow closures (verified clean, no rows)

`DCProfsDonePress` (`DualClass.py:507–541`) and `OpenSkillsWindow` (`:556–596`) were the last
closures over the module's `flow`; they are now `dcProfsDonePressIn` / `openSkillsWindowIn`, and
the whole chain is reachable from tests. Pinned by `r1914-dualclass-skillswindow.test.js`
(6 tests): the skill window's two-shape setup call (`classid` always, `scroll` only for BG2/EE,
`:566–572`), the "nothing to assign ⇒ close and return before any wiring" gate (`:574–577`, which
is what makes r1909's dictionary write load-bearing), Back 24 / Done 25 / text 22 / gray modal /
one redraw, the redraw callback reading `SkillPointsLeft` rather than the selection object, and
the profs Done's order — limb → open skills → main Done `ENABLED` → profs close **unassigned**
(`:548`). The two cites also moved (`553–585` → `556–596`, `507–541` kept).
**No divergence.** Verified 963 → 965.

## 2026-12-07 · r1913 — the record sheet was never refreshed after a class switch (**fixed r1913**)

| Field         | Value                                                                                                                                                                                                                                                                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P2 (stale character sheet after every dual class)                                                                                                                                                                                                                                            |
| Subsystem     | GUI scripts — dual class (`GUIScripts/DualClass.js`)                                                                                                                                                                                                                                         |
| Port location | `dcMainDonePress`, the window tail                                                                                                                                                                                                                                                           |
| Oracle        | `DualClass.py:240` — `GUIREC.UpdateActorDescription (GemRB.GetView ("WIN_TOP"))`, immediately before the window closes                                                                                                                                                                       |
| Finding       | The tail jumped from `DumpUnusableItems` (`:238`) straight to `Close ()`, so the record sheet kept showing the old class description, THAC0 and saves until something else happened to redraw it.                                                                                            |
| Fix           | `dcMainDonePressIn` calls `updateActorDescription(topWindow(), pc, svc)` after the dump, resolving `WIN_TOP` through the scripting views (`svc.getView` fallback) and logging when the view is unavailable instead of skipping silently. Pinned by `r1913-dualclass-done.test.js` (6 tests). |
| Status        | `fixed r1913`                                                                                                                                                                                                                                                                                |

The round also hoisted the tail to `dcMainDonePressIn(state, deps)` with every effect injected, so
the **order** is pinned: profs save → skills save → switch → priest grant → dump → record refresh →
close, and a refused switch stops before all of the later steps and reports `false` so the flow is
not reset (the window stays open for another pick). Verified 962 → 963.

## 2026-12-07 · r1912 — `DualClassWindow` skipped the Back button outside BG2 (**fixed r1912**)

| Field         | Value                                                                                                                                                                                                                                                                                                      |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P2 (non-BG2 games cannot leave the main window)                                                                                                                                                                                                                                                            |
| Subsystem     | GUI scripts — dual class (`GUIScripts/DualClass.js`)                                                                                                                                                                                                                                                       |
| Port location | `openDualClassWindow`, control 5                                                                                                                                                                                                                                                                           |
| Oracle        | `DualClass.py:85–91` — `if GameCheck.IsBG2OrEE (): DCMainBackButton.SetText (15416)`; then `OnPress (DCMainBackPress)` and `SetState (IE_GUI_BUTTON_ENABLED)` **outside** the `if`                                                                                                                         |
| Finding       | The port had `if (isBG2OrEE(svc)) button(5, 15416, …, true)`, i.e. the whole button — text, handler and state — was skipped for BG1/IWD/PST. Upstream only makes the _label_ conditional: the authored CHU label stays, but the button is enabled and wired in every game.                                 |
| Fix           | `button(5, isBG2OrEE(svc) ? 15416 : null, () => dcMainBackPress(), true)` — `null` skips `SetText` and nothing else. Pinned by `r1912-dualclass-mainwindow.test.js` (5 tests), whose Back case loops `bg2ee`/`bg2` (label + enabled + wired) and then `bg1` (label untouched, still enabled, still wired). |
| Status        | `fixed r1912`                                                                                                                                                                                                                                                                                              |

The same round marked the rest of the entry window verified: Done 2/11973/disabled, Cancel
1/13727/Escape, Class 3/11959/Return, Skills 4/17372/disabled, the portrait as `LOCKED` with
`NO_IMAGE|PICTURE` and the `NOPORTMD` fallback, text 7/10811, labels `0x10000008`/`0x10000009`,
the class list from `dualclas`'s column order, `DCMainStep = 1` and the gray modal. Verified
961 → 962.

## 2026-12-07 · r1911 — the three small sub-window handlers (verified clean; cites corrected)

`DCProfsCancelPress` (`DualClass.py:545–554`), `DCSkillsBackPress` (`:610–618`) and
`DCSkillsDonePress` (`:620–625`) were faithful but unmarked, and their doc cites had drifted
(543–551, 598–605, 607–612 — the first two pointed at the wrong statements). Both are fixed: the
handlers are hoisted to `dcProfsCancelPressIn` / `dcSkillsBackPressIn` / `dcSkillsDonePressIn` and
pinned by `r1911-dualclass-subs.test.js` (5 tests). The laws are **order** and **omission**:
cancel closes → re-modals → steps back and nullifies nothing (nothing was assigned); Back closes →
re-modals → `SkillsNullify` → steps back (`:616` before `:617`); Done closes and does literally
nothing else — no modal hand-back, no step change. **No divergence.** Verified 958 → 961.

## 2026-12-07 · r1910 — `DCMainCancelPress`'s loop (verified clean; one rule-21 bound added)

`DualClass.py:247–255` cancels by "simulating the back button until we get back to
`DCMainStep = 1`", then closing. The port's `while (flow.step > 1) dcMainBackPress()` had the same
progress argument as upstream (the step only holds 1–3 and each back strictly lowers it) but no
_explicit_ bound, and the round made `back` injectable — an injected back that fails to advance the
step would have spun forever where Python would have raised. `dcMainCancelPressIn` therefore keeps
the two-iteration bound (`3 → 2 → 1`) and logs (rule 12) when the bound is what stopped it. That is
a JS-only guard on a path that cannot occur with the real `dcMainBackPressIn`; it changes no
reachable behaviour. Pinned by `r1910-dualclass-cancel.test.js` (4 tests: 3→2→1 with two backs,
step-1 immediate close, the stuck-back case stopping at two with the warning, missing flow).
**No divergence.** Verified 957 → 958.

## 2026-12-07 · r1909 — `SkillPointsLeft` was never published (**fixed r1909**)

| Field     | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity  | P2 (any reader outside the caller would see 0)                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Subsystem | GUI scripts — skill selection (`GUIScripts/LUSkillsSelection.js`, `GUICG6.js`, `DualClass.js`)                                                                                                                                                                                                                                                                                                                                                                            |
| Oracle    | `LUSkillsSelection.py:48` ("To see the return, call `GemRB.GetVar ("SkillPointsLeft")`"), `:66` (reset to 0), `:296` (after the cap), `:389` / `:409–411` (the two press handlers)                                                                                                                                                                                                                                                                                        |
| Finding   | The port never wrote the dictionary copy. `setupSkillsWindow` returned `pointsLeft` on the handle, so `GUICG6` compensated with **three** manual `setVar("SkillPointsLeft", …)` writes of its own, and `DualClass` read `flow.skillsSel?.pointsLeft` at both `:569` (the "nothing to assign, close" gate) and `:604` (`DCSkillsRedraw`). Any other `GetVar` reader — and upstream has three — would have seen nothing.                                                    |
| Fix       | The reset, post-cap and both press handlers publish `SkillPointsLeft` exactly where upstream does; `GUICG6` now _reads_ the var (its writes are deleted, rule 13 stand-in removal); `DualClass`'s two readers use `svc.getVar`. Pinned by `gui-chargen-skills.test.js` "SkillPointsLeft is published by the skills module itself (r1909)" — a callback that writes nothing, so only the module can supply the value — plus the existing press assertions (2 → 1 → 0 → 1). |
| Status    | `fixed r1909`                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

The order matters: the reader swap and the writer had to land together, or the dual-class skill
window would have closed every time (`!GetVar(...)` is true when the var is unset). Verified
956 → 957.

## 2026-12-07 · r1908 — `SetupProfsWindow`'s missing `scroll`/`profTableOffset` (**fixed r1908**)

The gap recorded in r1907 is closed. `setupProfsWindow` now takes upstream's `scroll` and
`profTableOffset` after `classid` (`LUProfsSelection.py:51`), stores the offset at `:73` (so
`buildRows` and `ProfNullify`'s row range both honour it), and only looks up the scrollbar when
`scroll` is true (`:86–160`). The three callers branch as upstream does: `DualClass.py:462–471`
on `IsBG2OrEE`, `LevelUp.py:247–250` on `IsBG2() or IsAnyEE()`, and bg2/GUICG9 keeps the
defaults. Row moved to [`found-issues-archive.md`](found-issues-archive.md).

One naming trap worth recording: `IsBG2OrEE` (`GameCheck.py:39–40`) is literally
`GameType in ["bg2", "bg2ee"]` — _not_ "BG2 or any EE". So classic BG2 keeps the scrollbar and
offset 8, and only BG1/IWD/PST take the `False, 0` branch. The port's `isBG2OrEE` already matched
the oracle; the new pin makes that explicit so a future "fix" of the name cannot flip BG2 onto the
wrong branch. Pinned by `r1908-profs-offset.test.js` (4 tests: offset 8 default, offset 0, the
scrollbar gate, and the DualClass caller's three game families). Verified 955 (no new markers).

## 2026-12-07 · r1906 — `DCMainClassPress`/`DCClassBackPress` (verified clean, no rows)

The class window's build (`DualClass.py:292–349`) is where the six-way `CanDualInto` gate becomes
visible: controls 1–6 get their class's `LOWER` string and are enabled only for an approved
target, Done (8) starts off on 11973 with the Return default, Back (7) is on with 15416/Escape,
the text area (9) carries 10949 and `DCClass` resets to -1 on every open. `DCClassBackPress`
(`:439–444`) closes the window and hands the modal back, resetting nothing — the reset belongs to
the next open. Both now hoisted (`dcMainClassPressIn`, `dcClassBackPressIn`) and pinned by
`r1906-dualclass-classwindow.test.js` (6 tests: the gate asked for all six in order with a mixed
verdict, click-to-index wiring, the Done/Back/text-area wiring, Back's close+modal-only, an
unavailable window logged with the flow untouched, and missing-flow no-ops). **No divergence.**
Verified 951 → 953.

## 2026-12-07 · r1905 — `DCClassSelect`/`DCClassDonePress` (one documented deviation)

| Field         | Value                                                                                                                                                                                                                                                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P3 (unreachable through the UI)                                                                                                                                                                                                                                                                                                                     |
| Subsystem     | GUI scripts — dual class (`GUIScripts/DualClass.js`)                                                                                                                                                                                                                                                                                                |
| Port location | `dcClassDonePressIn`                                                                                                                                                                                                                                                                                                                                |
| Oracle        | `DualClass.py:385–399` — no selection guard; `DCClasses[DCClass]` with `DCClass == -1` is a Python negative index (the _last_ class)                                                                                                                                                                                                                |
| Finding       | The port refuses a Done press with no pick. That is a divergence, but it is deliberate: upstream's only behaviour on that path is the Python negative-index accident, and the UI cannot reach it (Done starts `DISABLED` and `DCClassSelect`'s toggle branch turns it off again). Kept as a logged deviation (rule 12) instead of emulating `[-1]`. |
| Fix           | None needed; the guard was **moved ahead of** the window changes so a refusal cannot leave the main window with class off, skills on and `DCMainStep` still 1. Pinned by `r1905-dualclass-class.test.js` (6 tests).                                                                                                                                 |
| Status        | `documented deviation r1905` (recorded in `decisions.md` the same session)                                                                                                                                                                                                                                                                          |

The two reachable laws — select/toggle and Done's store-and-advance — were verified line by
line and are pinned: `:369–383` (new pick selects, Done on, DESCSTR written), `:354–357`
(previous button back on), `:359–367` (same pick toggles off, text area untouched),
`:387–399` (close, modal back, class off/skills on, `ClassName`/`NewClassId`, step 2).
Verified 949 → 951.

## 2026-12-07 · r1904 — `DCMainBackPress` disabled the main Done button (**fixed r1904**)

| Field         | Value                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Severity      | P2 (player flow)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Subsystem     | GUI scripts — dual class (`GUIScripts/DualClass.js`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Port location | `dcMainBackPress`, step 3 → 2 branch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Oracle        | `DualClass.py:261–287`; Done is enabled at `:537–538` and never disabled again                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Finding       | The port's step-3 branch did `flow.window.getControl(2).setState (DISABLED)` with the comment "Also clear Done, which DCProfsDonePress enabled for the discarded picks". Upstream's `DCMainBackPress` touches only the skills button in that branch — Done keeps whatever state `DCProfsDonePress` gave it, so a player who backs out of the skill window can still finish the dual class. The line was a port-only guard, recorded in the archive's row 78 as if it were the fix; the archive row was the wrong law. |
| Fix           | Line removed; `dcMainBackPress` hoisted to `dcMainBackPressIn(state, { removeSpells })`; pinned by `r1904-dualclass-back.test.js` (5 tests: 2→1, 3→2, priest-only 3→2, step-1 no-op, missing flow) — each case seeds Done ENABLED and asserts it survives. The EE-path `gui-dualclass.test.js` assertion that pinned the old behaviour is re-pinned to `false`.                                                                                                                                                       |
| Status        | `fixed r1904` (row kept here one round, moves to the archive with the next round's ledger pass)                                                                                                                                                                                                                                                                                                                                                                                                                       |

Verified 948 → 949.

## 2026-12-07 · r1903 — `DCProfsDonePress`'s spell limb (verified clean, no rows)

`DualClass.py:511–534` decides what a dual-classed caster learns. Read against the
oracle line by line, the port was already faithful, but the limb was inline inside
`dcProfsDonePress` and therefore untestable. It is now `dualClassSpellPicks({className,
clskills, pc, svc, openSpells})`, returning the two writes (`NewMageSpells`,
`NewPriestMask`) the flow wrapper applies, pinned by
`r1903-dualclass-spells.test.js` (6 tests). Two laws, both pinned:
a mage table ≠ `"*"` opens the picker at level 1 / diff 1 / kit 0 and writes the row-0
wizard slot count; and the priest limb takes the **first** of (cleric, druid) that is not
`"*"` — when that table's row 0 is not the string `"1"`, the mask stays 0 and the second
table is never loaded (the paladin/ranger "casts later" law). The druid table alone is
resolved through `GetPriestSpellTable`, so a missing `MXSPLDRU` reads `MXSPLPRS` while the
mask still says druid (`0x8000`). **No divergence.** Verified 947 → 948.

## 2026-12-07 · r1902 — the dual-class sub-windows' Done gates (verified clean, no rows)

`DCProfsRedraw`/`DCSkillsRedraw` (`DualClass.py:491–503`, `:598–608`) were closures over the
module's `flow` globals; they are now `dcProfsRedrawWindow(window, pointsLeft)` and
`dcSkillsRedrawWindow(window, pointsLeft)` with the flow wrappers kept, pinned by
`r1902-dualclass-redraw.test.js` (4 tests). The law worth the round is the **asymmetry** between
them: proficiencies unlock Done only on an **exactly** zero budget (`== 0`, so an over-spend
keeps it locked) while skills unlock at zero **or below** (`<= 0`, so an over-spend still lets
the player leave). Both branches are pinned on both sides of the boundary, plus the two
distinct Done controls (76 proficiency, 25 skill) and the missing-window/control no-op.
**No divergence.** Verified 945 → 947.

## 2026-12-07 · r1901 — `CanDualInto`'s three gates (verified clean, no rows)

`CanDualInto` (`DualClass.py:402–434`) was a closure over the module's `flow` globals, so
nothing could reach it. It is now `canDualIntoClass(index, {classes, kitName, pc, gameData})`
with the old `canDualInto(index, pc, svc)` kept as the flow wrapper, pinned by
`r1901-dualclass-caninto.test.js` (8 tests). The three gates in upstream order: the `dualclas`
matrix (old kit row × target class), the `alignmnt` matrix reached through the `aligns`
conversion (column 3 = the extended alignment the CRE stores, column 4 = the alignmnt column
name, `"-1"` meaning "no such alignment"), and the six `abdcdsrq` minimums. Details pinned: the
range check runs before any table is read (`:407–409`); a minimum refuses only when the stat is
**below** it (`<`, not `≤`); `MIN_WIS` resolves to `IE_WIS` and only that stat may refuse for
that column; and a missing `abdcdsrq` row skips the minimums instead of refusing (`:426`).
**No divergence.**

## 2026-12-07 · r1899 — `DumpUnusableItems` was missing from the dual-class Done press (DI-1)

`DualClass.py:126–147` dumps every equipped item the **new** class cannot use, and the Done
press calls it (`:238`) after the new THAC0/saves land. `DualClass.js` had no counterpart at
all — neither in the GUI file nor in `core/DualClass.js` — so after a dual-class switch the
old class's gear stayed equipped and kept granting its bonuses.

| id   | Sev | Port                                            | Oracle             | Finding                                                                                                                | Status                                                                                                                                                 |
| ---- | --- | ----------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| DI-1 | P2  | `DualClass.js` (no function; `dcMainDonePress`) | `:126–147`, `:238` | `DumpUnusableItems` was never ported and the Done press never called it, so unusable equipped gear survived the switch | **fixed r1900** (`dumpUnusableItems` ported, called from `dcMainDonePress`, all six arms pinned — incl. the `-3` deposit and the `-2` ground fallback) |

**r1900 closes the pins.** The blocker was the fixture, and the diagnosis is worth keeping:
`dumpUnusableItems` asks the slot-type law **twice**, for two different questions — once as
`CanUseItemType(slottype, resref, pc)` (may the new class use this equipment?) and once inside
`DropDraggedItem(-3)` (may the item go into the _inventory_?). A fake that answered 0 to both,
to express "unusable", refused the drop before `addSlotItem` was ever reached — so two tests
failed against a **correct** implementation. The fake now answers 0 for the equipment slot and
`SLOT.INVENTORY` for `-3`; all six arms pass, the full-inventory `-2` ground fallback included.
`dumpUnusableItems` carries a `verified` marker; verified 943 → 944.

## 2026-12-07 · r1898 — the level-up window's two redraw laws (LV-1 deviation recorded)

`HideSkills`/`RedrawSkills` (`LevelUp.py:279–316`) were closures inside `openLevelUpWindow`,
so nothing could reach them; they are now module functions (`hideSkills`, `redrawSkillsWindow`)
like upstream's, pinned by `r1898-levelup-skills.test.js` (6 tests).

| id   | Sev | Port                 | Oracle     | Finding                                                                                                                                                                                                                                                       | Status                                                                                                   |
| ---- | --- | -------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| LV-1 | P3  | `redrawSkillsWindow` | `:298–303` | Upstream only ever **disables** the HLA button (`if (IsBG2() or IsAnyEE()) and HLACount == 0`), so closing the HLA window without picking leaves control 126 stuck disabled and the player cannot reopen it. The port re-enables it when the count comes back | **deviation recorded r1898** (kept on purpose; the flow `LevelUpHLAPress` implies it — see decisions.md) |

Read as written (no change): `HideSkills` dereferences every `GetControl` upstream, so a pack
missing one of the row's controls raises there; the port skips what is absent and never throws
mid-allocation (rule 12 guard). `RedrawSkills` reads its three budgets back out of the GUI
dictionary (`GetVar("HLACount")` / `"ProfsPointsLeft"` / `"SkillPointsLeft"`) because the
pickers write them there and that is the only channel back; the port's pickers return their
remaining points, so `redrawSkillsWindow` takes them as arguments — same law, one hidden
channel fewer, and the seam was the reason the old closures were untestable.

## 2026-12-07 · r1897 — the Done press's spell commit (verified clean, no rows)

`SaveNewSpells` (`LevelUp.py:667–701`) read against `saveNewSpells` and pinned by
`r1897-levelup-savespells.test.js` (7 tests): the wizard slots are committed first and only
when `deltaW > 0`; a positive wizard delta with no divine delta stops before the priest half
(`if DeltaDSpells <= 0: return`, `:675`); the priest slots are written per positive level and
the re-learn pass runs only for levels the book can actually memorize
(`GetMemorizableSpellsCount(…, 0)`) — so **bonus spells never unlock a level** (`:684–687`);
each divine class flag gets its own pass, per level; and an actor with no spellbook is a
WARNING instead of the type error a naive `pc.spellbook` chain would raise. **No divergence.**
Port shape recorded: upstream re-walks `Classes` to recompute the flags here, the port reuses
the `casterFlags` `getNewSpells` collected for exactly those classes, so the two cannot drift.
`saveNewSpells` exported and marked; verified 940 → 941.

## 2026-12-07 · r1896 — the level-up spell scan (verified clean, no rows)

`GetNewSpells` (`LevelUp.py:603–665`) read against `getNewSpells` and pinned by
`r1896-levelup-newspells.test.js` (7 tests). The branch **order** is the law: mage first
(its own arm, even when the class also casts priest spells), then cleric, then druid only
while no cleric has been seen (`HaveCleric`, `:646–649`) — so a ranger/cleric multi keeps
the cleric profile and a ranger-first multi still reads its druid table. Also pinned: the
specialist +1 applies only on levels that already grant a slot (`if NewWSpells[j] > 0`,
`:641`), so a specialist never gains a spell level it should not have; every divine class
contributes its class flag for the later re-learn pass even when the mage arm decided the
slots; the first class without a name ends the scan (`if Classes[i] == 0`, `:620`); and a
missing table is a WARNING with the next class still processed. **No divergence.**
`getNewSpells` is now exported and carries the marker; verified 939 → 940.

## 2026-12-07 · r1895 — the base-class reactivation's priest half (verified clean, no rows)

`ReactivateBaseClass` (`LevelUp.py:515–602`) re-read after r1689's first pins, which covered
the hi-bit proficiencies, the better THAC0 and the better saves plus the mage slot arm. The
priest half is now pinned too (`r1895-levelup-reactivate.test.js`, 5 tests): the 7-level loop
indexes the priest table by **names** (`GetValue(str(Level[1]), str(i + 1), GTV_INT)`, i.e.
`queryFieldSigned(String(level), String(i + 1))`), CLERICSPELL wins over DRUIDSPELL for both
the table and the class flag, the class flag is asked **once per level that has slots** (not
once per class), a mage base class never touches the priest seams at all, and a missing
`LearnPriestSpells`/`GetClassFlag` pair still restores the slots while logging the gap per
rule 12. **No divergence.** `reactivateBaseClass` now carries the marker naming both suites;
verified 938 → 939.

## 2026-12-07 · r1894 — the level-up news (verified clean, no rows)

`GetLevelUpNews` (`LevelUp.py:319–440`) read against `getLevelUpNews` and pinned by
`r1894-levelup-news.test.js` (10 tests): the 5259/5261 header pair, the proficiency and
skill-point lines, the five saving throws including the **non-contiguous** refs (5277/5278/
5279, then **5282** for breath and **5292** for spell) with only improvements shown and one
blank line after the block, 5305 THAC0, the two spell blocks with one 61269 line per level
that gained a slot and the LEVEL token set before each, 5375 backstab (thief only, and only
when the current multiplier is above 1), 5376 lay on hands (gated on the CLAB innate
SPCL211), 5293 hp — reported on any change, upward or down — and 5377 lore. **No
divergence.** One structure note recorded in the code: upstream compares the class **id**
(`Classes[i] == 4`), while the port round-trips through `clastext.CLASSID` because it
carries row names; equivalent while CLASSID is unique, but handing the id in the entry is
the better shape.

## 2026-12-07 · r1893 — the inventory window's refresh and the paperdoll stance (INV-28, INV-29)

Item 7's last handler set. Read: `bg2/GUIINV.py` in full against `GUIINV.js`, plus
`PaperDoll.py`'s `GetActorPaperDoll`/`GetActorPaperDoll0` (`:76–141`) against
`PaperDoll.js`.

| id     | Sev | Port                     | Oracle                  | Finding                                                                                                                                                                                                                                                                                                                                              | Status                                                                                                                |
| ------ | --- | ------------------------ | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| INV-28 | P2  | `getActorPaperDoll`      | `PaperDoll.py:76–84`    | `StanceAnim` did not exist in the port at all, so `GetActorPaperDoll`'s **demo** arm (`elif GameCheck.IsGemRBDemo(): … GetAvatarsValue(pc, level) + StanceAnim`) was missing and the demo pack could never name a doll. The `PaperDoll.StanceAnim = "G11"` assignment every game pack makes on import (`bg2/GUIINV.py:22`) had no counterpart either | **fixed r1893** (`StanceAnim` + `setStanceAnim` in PaperDoll.js, GUIINV installs `"G11"` on import; both arms pinned) |
| INV-29 | P3  | `refreshInventoryWindow` | `bg2/GUIINV.py:170,176` | The refresh re-sets the two hp tooltips (17184/17378); the port set them in `InitInventoryWindow` only (`:77`,`:81`), so a refresh path that runs before the init hook left the labels bare                                                                                                                                                          | **fixed r1893** (both tooltips set in both handlers, pinned)                                                          |

Read as written (no change): `GetActorPaperDoll0` (`:117–141`) never appends `StanceAnim`
— only the demo (`:82`) and IWD2 (`:113`) arms do, so the `"G11"` the BG2 pack installs is
**inert** for the BG2 path. A future "fix" that appends it in `GetActorPaperDoll0` would
break every BG2 paperdoll; the trap is commented at the return site and pinned by
`r1893-guiinv-refresh.test.js`. `GetContainerItem` also stays as written: it dereferences
the CREItem it just read (`GUIScript.cpp:6815–6848`), so a container hole must be modelled
as out-of-range, which the new fixture does.

## 2026-12-07 · r1890 — the inventory tail: PST scroll refs, the abilities radio group (INV-22…INV-27)

Item 7, inventory slice nine. Read: `ReadItemWindow`/`GetPSTPersonalizedRef`
(`InventoryCommon.py:897–926`), `AbilitiesItemWindow` (`:1032–1071`) and
`SetEncumbranceLabels` (`:1154–1194`) against the port's three handlers in
`InventoryCommon.js`.

| id     | Sev | Port                   | Oracle            | Finding                                                                                                                                                                                                                                                                                                           | Status                                                                                                                                                                  |
| ------ | --- | ---------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INV-22 | P2  | `readItemWindow`       | `:901–945`        | Every PST branch was missing: LSR_KNOWN → 50394, LSR_FULL → 50395, any other PST soft failure → 4250, and the success/failure strings are `GetPSTPersonalizedRef(pc, 35645/35629)` fetched with `GetString(ref, 2)` (the attached sound). `GetPSTPersonalizedRef` itself (the SPECIFIC offset table) was unported | **fixed r1890** (table exported and pinned, including Python's negative indexing and a logged hold for an out-of-range SPECIFIC; the sound flag is the documented seam) |
| INV-23 | P2  | `scrollFailureRef`     | `:903–911`        | The three 72xxx/48806 refs are gated on `HasTOB()`, not on the BG2 family: the port tested `isBG2OrEE`, so classic BG2 without Throne of Bhaal showed TOB strings                                                                                                                                                 | **fixed r1890** (`hasTOB(svc)`; the `LSR_FULL` arm keeps `IsBG2OrEE`, as upstream)                                                                                      |
| INV-24 | P3  | `openAbilitiesWindow`  | `:1041–1042`      | `SetSprites("GUIBTBUT", …)` is BG2-family only upstream; the port painted the frame for every game                                                                                                                                                                                                                | **fixed r1890**                                                                                                                                                         |
| INV-25 | P2  | `openAbilitiesWindow`  | `:1039,1043–1044` | The three buttons are one radio group: `SetFlags(RADIOBUTTON, OP_OR)` + `SetVarAssoc("Ability", i)`, and opening sets `SetVar("Ability", slot_item["Header"])`. The port had an internal `selected` only, so nothing bound the group to the dictionary                                                            | **fixed r1890** (`controlSetVarAssoc` + the initial `SetVar`, both directions pinned)                                                                                   |
| INV-26 | P3  | `openAbilitiesWindow`  | `:1052–1055`      | An empty header must clear the ICON (`SetItemIcon("", 3)`) as well as the text and state; the port left the previous icon                                                                                                                                                                                         | **fixed r1890**                                                                                                                                                         |
| INV-27 | P3  | `setEncumbranceLabels` | `:1190–1194`      | `ratio = encumbrance / maxEncumb` has no guard upstream (a zero maximum raises); in JS it yields `NaN`, which then falls through the colour/font branches silently                                                                                                                                                | **fixed r1890** (held at the lowest state, logged once per rule 12)                                                                                                     |

Read as written (no change): `Tips = item["Tooltips"]` (`:1036`) is the ITM's per-header
tooltip array, which the port's `GetItem` surfaces as `header.Tooltip` — the port has no
`Tooltips` key yet, noted here for the GetItem slice; and the PST arm of
`SetEncumbranceLabels` sets the text on the FIRST label only, colouring both.

## 2026-12-07 · r1889 — the split dialog's module state (INV-20, INV-21)

Item 7, inventory slice eight. Read: `OpenItemAmountWindow` / `DragItemAmount` /
`DecreaseStackAmount` / `IncreaseStackAmount` / `ItemAmountWindowClosed`
(`InventoryCommon.py:171–214,664–748`) and `OnDragItem`'s entry (`:83–85`) against
`openItemAmountWindow` / `dragItemAmount` / `onDragItem` (`InventoryCommon.js`).

| id     | Sev | Port                                    | Oracle                     | Finding                                                                                                                                                                                                                                                                                                                                                                               | Status                                                                                                |
| ------ | --- | --------------------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| INV-20 | P2  | `onDragItem` (`InventoryCommon.js:373`) | `InventoryCommon.py:83–85` | Upstream returns from `OnDragItem` while `ItemAmountWindow != None` ("don't call when splitting items"), because the split dialog's own controls are bound to the same slot buttons. The port had no module global at all, so dragging a slot underneath an open split dialog ran the whole drag/drop law                                                                             | **fixed r1889** (`itemAmountWindow`/`usedSlot`/`stackAmount` globals + the guard, logged per rule 12) |
| INV-21 | P3  | `openItemAmountWindow` (`:500`)         | `:671–748`                 | Four arms of the split window were missing or approximated: `SetFlags(WF_ALPHA_CHANNEL, OP_OR)` (`:706`), `OnClose(ItemAmountWindowClosed)` (`:707`), the emergency drop's `UpdateSlot(pc, UsedSlot-1)` redraw instead of a whole-page `refresh()` (`:681`, `:201`), and `DragItemAmount` as its own function (drop → redraw → drag → close, `:195–214`) rather than an inline `done` | **fixed r1889**                                                                                       |

Read as written (no change): `OnDragItem`'s monk refusal (`:105–110`, class 20 onto a
`TYPE_OFFHAND` slot — 61355, `ResRef` cleared so the drop is skipped), the container
deposit (pinned by r1885) and the PST disguise block (r1884) were already faithful. The
cursed-berserk trailing drop (`:155–158`) was read and matched but left unpinned here.

**Pinned r1892** (`r1892-berserk-drop.test.js`): the whole `onDragItem` →
`DropDraggedItem` chain now runs headlessly — a taken slot makes the deposit fail, the
binding's swap arm unequips the old item onto the cursor, the retry succeeds and the
equip state turns `STATE_BERSERK` on, so the law's third deposit is observed at `-3`.
Two negatives ride along (no berserk state ⇒ the swapped item stays dragged; berserk
state with no live drag ⇒ nothing extra dropped), and the read order is pinned: a state
read that returns BERSERK _before_ the deposit does not fire the law. `onDragItem` now
carries a `verified` marker naming its four pinning tests.

## 2026-12-07 · r1887 — the item-info window: family texts and family arms (INV-10…INV-19)

Item 7, inventory slice six. Audit: [audit-inventory-iteminfo-2026-12-07.md](audit-inventory-iteminfo-2026-12-07.md)
— `DisplayItem` (`InventoryCommon.py:369–384`), `UpdateItemDisplay` (`:386–553`),
`OpenItemInfoWindow` (`:571–583`) and `CycleDisplayItem` (`:555–569`) against
`openItemInfoWindow` (`InventoryCommon.js:586`). Structure was faithful; every finding was a
family-only text or arm, i.e. invisible on BG2:EE.

| id     | Sev | Port                                      | Oracle                       | Finding                                                                                                                                                                                                                                                                                                                        | Status                                                                                                                                                                          |
| ------ | --- | ----------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| INV-10 | P2  | `InventoryCommon.js` `openItemInfoWindow` | `InventoryCommon.py:386–395` | The seven caption strrefs are per family (PST `[1403,4256,4255,4251,4252,DialogName,4279]`, demo `[84,105,106,104,107,DialogName,108]`, else BG2's) but the port hardcoded BG2's for Done/Identify/Abilities/Use-Read and the "not identified" banner — PST and the demo showed BG2 text (the r1702 H8 class, one window over) | **fixed r1887** (`itemInfoStrRefs`, pinned in `r1887-item-info-window.test.js`)                                                                                                 |
| INV-11 | P3  | `:600–603`                                | `:410–413`                   | `Text.SetColor(ColorWhitish, TA_COLOR_INITIALS)` for `IsBG2OrEE()` was absent, so the description's initials never took the whitish colour                                                                                                                                                                                     | **fixed r1887**                                                                                                                                                                 |
| INV-12 | P3  | —                                         | `:544–569`                   | PST's description-window cycling was unported: buttons 13/14, `GEM_LEFT`/`GEM_RIGHT` hotkeys and `CycleDisplayItem`'s 54-slot wrap                                                                                                                                                                                             | **fixed r1887** (`cycleDisplayItem`, bounded per rule 21, logged exhaustion per rule 12)                                                                                        |
| INV-13 | P3  | `:604–610`                                | `:460–462,487–495,516–523`   | `drink` is computed once before the branch chain and PST's `CONVERSABLE` promotes it; the port tested `checkItemType(POTION) && getExtHeader(0)` inside the chain, so a PST conversable non-potion never reached "use item" and a drinkable item _with_ a dialog took the consumable arm                                       | **fixed r1887**                                                                                                                                                                 |
| INV-14 | P3  | `:641–643`                                | `:508–514`                   | The container caption tests `IsIWD2() or IsHOW()`; the port tested IWD2 only, so IWD1+HoW showed the invented `"Open container"` fallback instead of 24891                                                                                                                                                                     | **fixed r1887**                                                                                                                                                                 |
| INV-18 | P2  | `:607–622`                                | `:872–878`                   | `ConsumeItem` is `GemRB.UseItem(pc, slot, 0, 5)`; the port called `svc.useItem(pc, nativeSlot)` and dropped both the header and `force = 5` (the PST clot-charm path and every "use from the details window" press)                                                                                                            | **fixed r1887**                                                                                                                                                                 |
| INV-19 | P3  | `:607–660`                                | `:363–368`                   | `ItemPress` runs the action and closes the window **after**; the port closed first (and the container arm never closed at all)                                                                                                                                                                                                 | **fixed r1887** (`itemPress`)                                                                                                                                                   |
| INV-15 | P3  | `:95–107`                                 | `:581,594–671`               | `TryAutoIdentification(…, True, True)` passes `feedback = True` and IWD2's three rolls print 39259–39264; the port's signature has no feedback and its IWD2 arm is a logged "pending" stub                                                                                                                                     | **fixed r1891** (arcana → alchemy (type 9) → bardic lore, each with its two refs gated on `EnableRollFeedback`; `formatRollFeedback` handles the `%d`/`{}` placeholder contest) |
| INV-16 | P2  | —                                         | `:245–265`                   | `GetItemDescription`'s IWD2 usability listing (31530 header + alignment/stance, race, class/kit tables) is unported; the port calls `item.getItemDesc(identified)` directly                                                                                                                                                    | **fixed r1888** (`getItemDescription` + the three table walks; the item mask is read `>>> 0` so 0x80000000 still passes `> 0`)                                                  |
| INV-17 | P3  | —                                         | `:267–274`                   | `GetItemDescription`'s PST "NOTE:" recolouring (`[color=ffffff]` around the prefixed line) is unported                                                                                                                                                                                                                         | **fixed r1888** (the four-capital prefix law, `re.sub` semantics — a global replace; `$` ends the match at the line end)                                                        |

Read as written (no change): the PST empty-slot default-weapon arm (`:574–577`) is dead
upstream because `:572` dereferences `slotItem["Slot"]` first; and the enabled arms do not
reset a button's state upstream, which the port's explicit `UNPRESSED` only makes idempotent
(both sides load a fresh window 5 per open).

## 2026-12-07 · r1886 — InventoryCommon's tail handlers close (INV-8, INV-9 fixed)

Item 7 of the [remaining-parts plan](remaining-parts-plan.md) — the Inventory.Common /
InventoryClosed / drag handlers. Three handlers were read against the Python and closed;
`openItemInfoWindow`, `onDragItem`'s monk/offhand + berserk arms and `readItemWindow` stay open.

**INV-8 · Severity P2 (rule 13 host stand-in for an engine law) · `GUIScripts/InventoryCommon.js`
`onDropItemToPC` + `boot.js:5288` hook · fixed r1886.**
`InventoryCommon.OnDropItemToPC` (`InventoryCommon.py:161–171`) opens with
`if pc > GemRB.GetPartySize (): return` — the **only** gate that stops a drop onto a
non-member. The ported engine function went straight to `clearMsgSys()` + `dropDraggedItem`,
and the gate lived solely in the host hook `boot.js:5288–5308`, which re-implemented the
whole handler (party test, MsgSys clear, `-3` drop). Consequences: a headless caller of the
engine function could hand an item to a non-member, and the law had two homes (rule 1/13).
Fixed both ways round: the engine function now owns the gate (`:164–165`, comparing the
actor's `InParty` because the port is handed the actor where Python is handed the PartyID),
the MsgSys clear (`:167`) and the `-3` drop (`:170`); the `boot.js` hook is reduced to the
svc seam and delegates to it (the local alias `guiDropDraggedItem` is gone with the copy).

**INV-9 · Severity P3 (missing arm + rule 12 silent path) · `InventoryCommon.js`
`onDragItemGround` / `mouseLeaveSlot` · fixed r1886.**
Two defects in the same 20-line neighbourhood:

- the PST pickup sound was **absent**: `InventoryCommon.py:57–58` plays
  `GemRB.GetItem(slot_item["ItemResRef"])["DescIcon"]` when `GameCheck.IsPST()`; the port
  lifted the item and jumped to the return. Sounds are the documented no-op seam, so the
  arm lands as a DEBUG line naming the resolved `DescIcon` (the seam's argument), not as a
  fabricated host sound.
- both `onDragItemGround`'s empty-slot `if (!slotItem) return;` and `mouseLeaveSlot`'s
  `if (!pc) return;` refused silently (rule 12). Each now logs what it refused.
  Read-as-written findings in the same pass, no code change: `GemRB_GetContainerItem`
  (`GUIScript.cpp:6815–6848`) dereferences `ci` **without** a null check and only guards
  `index >= GetSlotCount()`, so the port's identical unguarded read (`GUIScript.js:1196`) is
  faithful — an empty container slot is modelled as _out of range_, which is what the
  r1886 fixture had to learn. `GemRB.DragItem`'s third argument
  (`GUIScript.cpp:9351–9355`, `PARSE_ARGS "iiO|ii"`) is the pickup **sound** resref that the
  Python passes as `item["ItemIcon"]`; `dragItem` omitting it is the same documented sound
  seam, not a dropped parameter.

Pinned by 8 tests in `r1886-inventory-closed.test.js`: the gate refusing a non-member with
the item still on the cursor, a member receiving it at slot `-3`, the empty pile slot's log,
a pile lift for both a non-PST family (no sound line at all) and PST (`GAM_47`), a drop onto
the ground reaching `pile.addItem`, `InventoryClosed`'s container → inventory → ground
order, and `mouseLeaveSlot` without a selection.

## 2026-12-06 · r1885 — the bag deposit now drives the store session (INV-5 fixed)

**INV-5 · Severity P2 (home-grown mechanism) · `InventoryCommon.js` `onDragItem` bag deposit · fixed r1885.**
The container branch (`InventoryCommon.py:124–139`) is a store session upstream; the port called
`putItemInBag`, a helper from the pre-port "Authored BG2 inventory" commit (`1c79ab80`) that replayed the
outcome by hand (`bag.getBagDepositRefusal`, a manual `removeItem`, the RESELLABLE/Expired vanish rule,
`bag.addItem`, `saveStore`). Replaced with upstream's five steps driven through the **ported GUIScript
bindings**: `dropDraggedItem` → `PY_BINDINGS.EnterStore` (GUIScript.cpp:7047–7060 →
`Interface::SetCurrentStore`) → `PY_BINDINGS.IsValidStoreItem` (:7218–7300) →
`PY_BINDINGS.ChangeStoreItem(…, StoreActionFlags.Sell)` (:7444–7609 → `StoreSession.changeStoreItem`, which
owns the capacity check, the removal and the vanish rule) or the refusal message →
`PY_BINDINGS.LeaveStore` (:7062–7075 → `CloseCurrentStore` + `SaveStore`). The caller passes GemRB's PartyID
(`pc.InParty`), the id `Game::FindPC` matches.

Two facts the oracle settled while porting:

- **A bag refusal collapses to `None`.** `StoreSession.isValidStoreItem` answers
  `getBagDepositRefusal(...) ? 0 : Sell` for a container (`StoreSession.js:224–231`), so the `SHOP_FULL` bit
  the family switch reads is never set for a bag: a full bag always shows **9375**, never IWD's 24893 or
  ToB's 54692. The port keeps upstream's switch as written and pins that it stays unreachable.
- **The deposit aborts the rest of the handler upstream.** After the deposit the cursor is empty, and the
  next line dereferences `GetSlotItem (0,0)` (`:141–143`), which answers `None` once nothing is dragged
  (GUIScript.cpp:8861–8863) — so upstream raises and the trailing drop and the disguise block never run.
  The port reproduces that abort with the DEBUG log rule 12 requires (the old early `return` was the same
  _effect_ with no record).

Pinned by 5 tests in `r1885-bag-deposit.test.js`, driving the real bindings over a real `Store`: an accepted
deposit (store opened, item removed from the pc slot and added to the bag, `SaveStore` called, the current
store cleared), the unsellable refusal (9375, nothing moved, store still closed), the full-bag refusal
through the same path, the family switch's unreachability, and the consumed-cursor abort inside
`onDragItem` (no disguise write, the log line, the store closed).

## 2026-12-06 · r1884 — the armour-in-combat block leaked to every game; the dustman robe arm was gone (INV-6, INV-7; INV-5 open)

**INV-6 · Severity P2 (dead PST feature) · `InventoryCommon.js` `onDragItem` · fixed r1884.** After a drop,
upstream keeps a two-arm disguise branch (`InventoryCommon.py:140–148`): `if slot == 2 and
item['ItemResRef'] == 'DUSTROBE'` writes `SetGlobal ("APPEARANCE", "GLOBAL", 2)` **and** calls
`GUICommonWindows.SelectionChangeHandler ()` so the paperdoll repaints at once; `elif slot < 21 and
itemData['AnimationType'] != ''` clears it. The port kept only the `elif`. Combined with **GA-1** (r1880,
the reader was on the wrong dictionary), the PST dustman/zombie disguise had no working half at all.

**INV-7 · Severity P2 (generic-engine violation) · `onDragItem` · fixed r1884.** The "no armor switching
during combat" refusal (`:91–104`) is per family: BG2/BG2EE display **62024**, BGEE **24169**, PSTEE
**68554**, and `if errorRef != -1:` guards both the message _and_ the return — a family with no ref (IWD1,
IWD2) may swap armour in combat. The port displayed 62024 and returned for every game, so IWD players could
not change armour in a fight, with a Baldur's Gate string.

**INV-5 · Severity P2 (home-grown mechanism) · `onDragItem` bag deposit · OPEN.** Upstream's container branch
is a **store session**: `DropDraggedItem(pc, slot)` → `EnterStore(slot_item["ItemResRef"])` →
`IsValidStoreItem(pc, slot, 0)` → `ChangeStoreItem(pc, slot, SHOP_SELL)` or the 9375/24893/54692 refusal →
`LeaveStore()` (`:124–139`). The port instead calls a private `putItemInBag` (from the pre-port "Authored BG2
inventory" commit 1c79ab80) that reproduces the _outcome_ by hand: `bag.getBagDepositRefusal(...)`,
`dropDraggedItem`, `pc.inventory.removeItem`, the RESELLABLE/Expired vanish rule, `bag.addItem`,
`gameData.saveStore`. The engine does have the real machinery (`Interface.setCurrentStore`/
`closeCurrentStore`, `StoreSession.isValidStoreItem`/`changeStoreItem`), so this is rule 11 (port the upstream
mechanism, not a substitute) rather than a missing capability — it needs the GUIScript `EnterStore`/
`IsValidStoreItem`/`ChangeStoreItem`/`LeaveStore` seams wired and the branch replaced, then pinned against
`StoreSession`. Recorded here and queued as the next inventory slice; not fixed in this round because it
touches the store session and deserves its own pins.

Pinned by 7 tests in `r1884-dragitem-laws.test.js`: the three family refs and the IWD1/IWD2 pass-through (a
real drag op is installed), the out-of-combat lift, and the four disguise arms (robe in slot 2 with a
repaint, another animation item clearing it, slot 21+ untouched, the robe outside slot 2).

## 2026-12-06 · r1883 — the slot backgrounds and the empty slot's double press were dropped (INV-3, INV-4)

**INV-3 · Severity P3 (missing art, PST/IWD2) · `InventoryCommon.js` `updateSlot` · fixed r1883.** For an
occupied slot upstream paints a sprite background before the state law (`InventoryCommon.py:821–826`): PST
always draws `SetSprites ("IVSLOT", 0, 0, 0, 0, 0)` behind the bag icon, and IWD2 draws
`SetSprites ("STONSLOT", 3 + (ControlID - 15), 0, 1, 2, 3)` for the three quiver slots (control ids 15, 16,
17 — "only the quiver was identified as problematic"). The port had neither branch, so PST items sat on a
bare slot and the IWD2 quiver had no backdrop.

**INV-4 · Severity P3 (missing interaction) · `updateSlot` · fixed r1883.** The empty-slot arm ends with
`Button.OnDoublePress (OpenItemAmountWindow)` (`:849–851`) after clearing the three press handlers; the
port's `bindItemSlotActions` only bound a double press for **ground** slots, so an empty inventory slot had
no double-press action at all.

Both ported. Pinned by 9 tests in `r1883-inventory-slots.test.js`: the IVSLOT sheet for PST (cycle 0, four
frames) and never for BG2, the STONSLOT cycle `3 + (id - 15)` for control ids 15/16/17 and for no other id,
the empty slot's `LOCKED` state with a double press and without press/right/shift handlers, the authored
background and tip, the `""` slot's cleared hint, and the four states (occupied inventory, equipment with no
drag, the equipped quick slot's `FAKEDISABLED`, and a neighbouring slot left alone).

## 2026-12-06 · r1882 — the inventory slot dropped the demo hints and the IWD2 magical icon (INV-1, INV-2)

**INV-1 · Severity P3 (wrong text, GemRB demo only) · `InventoryCommon.js` `updateInventorySlot` · fixed
r1882.** Upstream picks the empty-slot hints per game family (`InventoryCommon.py:1092–1097`): the stock
12013/12011, but **82/83** for the GemRB demo. The port hard-coded the stock pair, so the demo showed
BG2's strings (or nothing) on every empty inventory and ground slot.

**INV-2 · Severity P3 (wrong icon, IWD2) · `updateInventorySlot` tail + `GUIScript.setItemIcon` · fixed
r1882.** Upstream's icon block (`:1145–1152`) is a branch, not one call: a **magical** item on IWD2 gets
`IE_GUI_BUTTON_HORIZONTAL` **set** and `SetItemIcon(resref, 0, 0, 0, "", "STORTIN3")` — the shimmer stacked
over the icon — while every other game **clears** that flag and uses `1 if IsAnyEE() and scroll else 0`.
The port had only the plain call: no `magical` read, no flag either way, no shimmer. The shimmer was also
impossible to express: `setItemIcon` (`GUIScript.cpp:6513–6590`) takes a **`bam3ResRef`** seventh argument
and stacks that BAM after the picture and tooltip (`:6585–6588`); the port had dropped the parameter, so the
capability was missing at the binding, not just at the caller. Both ported.

Pinned by 7 tests in `r1882-inventory-icons.test.js`: the stock and demo hint pairs per slot type, the
container's empty hint in both families, the IWD2 shimmer + flag on a magical item, the flag cleared and no
shimmer on a plain one (a stale OP_SET flag is reset), BG2 never stacking it at any enchantment, the
`bam3ResRef` stack order at the binding, and the unknown-item refusal.

## 2026-12-06 · r1880 — the PST disguise read the GUI dictionary, not the game globals (GA-1)

**GA-1 · Severity P2 (dead feature, PST-only) · `GUICommonWindows.js` `updateAnimation` · fixed r1880.**
Upstream `UpdateAnimation` reads `disguise = GemRB.GetGameVar ("APPEARANCE")` (`GUICommonWindows.py:40`).
`GemRB_GetGameVar` answers from the **game global** store (`game->GetGlobal`, GUIScript.cpp:4175–4182),
while the port read `svc.getVar("APPEARANCE")` — `GemRB.GetVar`, the **GUI dictionary**
(GUIScript.cpp:4053–4065). The writers are `GemRB.SetGlobal ("APPEARANCE", "GLOBAL", …)`
(InventoryCommon.py:111 for the reset, :148 for the dustman robe, :153 for a normal animation), which the
port itself already mirrors as `svc.setGlobal(...)` (`InventoryCommon.js:264`, `:289`). So the reader and
the writers sat in different stores and the disguise branch could never fire: equipping `DUSTROBE` left
the dustman/zombie animation id unapplied, and the code silently fell back to the quick-slot item.

Fixed by reading `svc.getGameVar?.("APPEARANCE")`, with the two store citations in the comment. The
sibling `GetGameVar` call sites were already right (`GUIJRNL.js:155`, `GUISAVE.js:77`,
`TextScreen.js:115`, `:178`), and those three names — `CHAPTER`, `completed`, `APPEARANCE` — are the whole
`GetGameVar` surface the GUIScripts use, so the family is now closed. Two rule-12 logs were added for the
silent early returns upstream takes when the BIOS/ANIMS tables answer nothing. Pinned by 7 tests in
`r1880-updateanim.test.js`, including the converse case (a `getVar` value must **not** count as a
disguise, a global one must).

## 2026-12-06 · r1879 — verified clean: the GUICommonWindows top-window lifecycle

`closeTopWindow`, `topWindowClosed`, `defaultWinPos`, `createTopWinLoader`, `setTopWindow` and
`snapPortraitWindow` read against `GUICommonWindows.py:130–286` — **no divergence**. Both mechanics the
reading had to establish are upstream facts, not port choices: `HasFocus` is a per-`GetView` snapshot
(`GUIScript.cpp:13529`) that the port's live `hasFocus()` answers identically, and a `Window` is a
`ScrollView`, so child membership is `contentView` (`ScrollView.cpp:273–280`); the port's
`ScrollView.removeSubview` already forwards (`ScrollView.js:283–285`), so `TopWindowClosed`'s IWD2
`RemoveSubview(InvFeedback)` (`:160`) works. Pinned by 11 tests in `r1879-topwindow-lifecycle.test.js`
(the order laws, the pause hand-off between nested pausing top windows, the IWD2 and
`IsGameGUIHidden` branches, the focus gate, and the snap prerequisites).

## 2026-12-06 · r1878 — a crash report: non-actor casts never saw the gamedata (SC-1, SC-2)

Reported from a live session, not from an audit: `Uncaught TypeError: Cannot read properties of null
(reading 'getExtHeader')` at `Scriptable.js` `spellCast`, reached from an **InfoPoint**'s `ForceSpellPoint`
(`ActionLinks.js` forcespellpoint → `spellPointCore` → `castSpellPoint` → `spellCast`).

**SC-1 · Severity P1 (crash + dead feature) · `Scriptable.js` `svc().getSpell` · fixed r1877/r1878.** The
seam's default was `getSpell: () => null`. Upstream reaches the **global** `gamedata` for every scriptable
type (`Scriptable.cpp:1348` `gamedata->GetSpell(SpellResRef)`), but in the port only actors are handed an
explicit `getSpell` (boot's `actorServices`), and the object every InfoPoint/door/container gets carries
`gameData` and no `getSpell`. So `svc().getSpell` answered null for every non-actor: `CanCast`
(`Scriptable.cpp:1289`) therefore refused **every** interruptible non-actor cast — a silent dead feature —
and `ForceSpellPoint`, which sets `NOINTERRUPT` and skips `CanCast`, walked into `SpellCast` with a null.
Measured on the real install: `map.services.getSpell` undefined, `info.svc().getSpell("SPWI304")` null while
`gamedata.getSpell("SPWI304")` returned the spell. Default is now the injected global, exactly like the
sibling `getSpecialSpell` (`:362`); a caller-supplied seam still wins over the spread.

**SC-2 · Severity P2 (rule 12) · `Scriptable.js` `spellCast` · fixed r1877/r1878.** Even with a spell that
resolves, `SpellCast` copied `*splBase` and dereferenced `GetExtHeader(SpellHeader)` unconditionally
(`Scriptable.cpp:1348–1356`) — upstream UB, a thrown tick loop here. A script can still name a spell the
install lacks (`ForceSpellPoint` never passes `CanCast`), so both limbs now log and report an illegal cast
(`-1`), which every caller already treats as "release the action" (`Scriptable.cpp:1282–1284`), instead of
dereferencing null. `CastSpell` had exactly this guard already (`r...`); `CastSpellPoint` did not.

**Verified on the real BG2:EE data.** An AR0602 InfoPoint casting `SPWI304`/`SPPR103` returns a real casting
duration (27/45 ticks) through the full `spellPointCore` → `CastSpellPointEnd` chain (completion sound
`CAS_M06` resolved); a bogus ref returns `-1`, clears `SpellResRef`, and logs
`Spell ZZNOPE01 not found, aborting cast!`. Pinned by 4 tests in `r1767-nonactor-cast-getspell.test.js`
(the gamedata fallback, the seam still winning, the successful non-actor cast with `EF_ACTION`, and both
failure limbs with their log lines).

**Lesson.** A seam default that answers "nothing" is a silent stand-in for a global upstream reaches
directly: it hides a missing wiring behind a plausible value. When a `svc()` default cannot do the real
thing, it must be derived from the injected global (or log), never a null constant.

## 2026-12-06 · r1877 — portrait pane: an invented target border, and the refresh laws pinned

§7.2 item 7, portrait family, fourth slice — the family is now read end to end.

**PW-4 · Severity P3 (invented behaviour) · `PortraitWindow.js` refresh loop · fixed r1877.** The port
lighted `FRAME_PC_TARGET` (border 1, yellow) on the portrait of the current target. Nothing in GemRB does:
`PortraitWindow.py` only ever `SetBorder`s that frame (disabled) in `SetupButtonBorders`, `EnableBorder`
is called with index 0 only, and the C++ enables border **0** for the hover pulse
(`GameControl.cpp:1317` — `if (!selected) btn->EnableBorder(0, enable)`). So the yellow frame was ours, not
upstream's — exactly the "host convenience standing in for an engine mechanism" AGENTS.md rule 13 forbids.
Removed, with the evidence in place; `FRAME_PC_TARGET`'s `setBorder` stays (that part is upstream's).

Note for whoever adds a target indicator later: do it as a _deliberate_ deviation with a recorded reason and
a seam, not by turning on a border the oracle never turns on.

**Pinned while reading (5 tests, `r1877-portrait-visibility.test.js`).** The four visibility rules —
`pcID > partySize` hides, an open bag hides everyone but the single selection, the dead hide in a store
**unless `WINHEAL` is open** (the temple escape, which was never tested), and the border law itself: with a
top window's `SelectionChangeHandler` installed only `pc == pcID` gets the green frame, without it every
`GameIsPCSelected` PC does. Also pinned that _no_ indexed border other than 0 is ever enabled, which is the
assertion that would have caught PW-4.

**Fixture traps recorded.** The selection handler is a **module global** in `GUICommonWindows`
(`setSelectionChangeHandler`), not an `svc` field — a stub that provides `getSelectionChangeHandler` on svc
tests nothing. `STATE_DEAD` is `0x800` and `IE_STATE_ID` is `206` (ie_stats.js:102, :517) — my first stub
used `0x1000`/`0x20` and the "dead in a shop" case silently passed as _visible_.

## 2026-12-06 · r1876 — portrait pane: the window flags were never applied

§7.2 item 7, portrait family, third slice. `OpenPortraitWindow` (`PortraitWindow.py:255–304`) read against
the oracle; the control-8/6/7 branches match (IWD's rest vs BG2's hide strip, HOW's two created buttons at
`h-37`/`h-74`, the framed view's control 6, the AI and Select All bindings), but one line was missing.

**PW-3 · Severity P3 (presentation) · `PortraitWindow.js` · fixed r1876.** `:263` sets
`Window.SetFlags(WF_BORDERLESS|IE_GUI_VIEW_IGNORE_EVENTS, OP_OR)` on the pane: no ornate frame, and the
window itself never takes events (its portrait buttons still do). The port applied neither. In practice the
frame was mostly masked by `Window`'s constructor rule (a window created while an area exists is borderless
by default, Window.cpp:24–27), which is exactly why nobody noticed — but the flag was absent for the
construction orders that skip that rule, and `IgnoreEvents` was absent entirely, so the pane could take
focus/events it should have let fall through. Now applied with the cite, and the pattern matches
`Console.js:72`'s faithful `ViewFlags.Invisible | WindowFlags.Borderless | …`.

Six tests (`r1876-portrait-branches.test.js`) pin the flags plus the four control branches, which until now
were only ever exercised by the booted `gui-hud` path (BG2 main game) — IWD's rest binding, HOW's created
buttons at `CreateButton(8, 6, h-37, 55, 37)` / `(6, 6, h-74, 27, 36)`, the framed view's Reject branch for
IWD2, and `AIPress(0)` storing `GS_PARTYAI` (1) into the `AI` var.

**Two constants worth remembering.** `BitOp` is `SET 0, AND 1, OR 2, XOR 3, NAND 4` (globals.js:175–181) —
not the usual bit-op numbering, so a stub that maps `OR → 1` reads the wrong branch. And `GS_PARTYAI` is
**1**, not 4 (MenuWindow.js:20), though `GS_PORTRAITPANE` is 64. Both caught by failing pins rather than by
reading.

## 2026-12-06 · r1875 — portrait pane: the effect-glyph label lost its leading row

§7.2 item 7, portrait family, second slice. `SetIcons`' effect grouping (`PortraitWindow.py:344–362`) and
`SnapPortraitWindow` (`:400–443`) read against the oracle; the snap law is clean, the grouping was not.

**PW-2 · Severity P3 (layout) · `PortraitWindow.js` refresh loop · fixed r1875.** Upstream builds the label
by appending `'\n'` on the _first_ iteration of its second loop (`:355`), which runs even when the effect
count divides evenly into the column count. So a member with exactly 4 (BG2:EE/IWD2) or 3 (classic) effect
icons gets a **leading blank row** and their glyphs sit one row lower than a member with a partial first
row. The port joined its row array without that empty first row, so every "exact-multiple" portrait drew
its icons one row too high — and it could never have been noticed without both a full row of states and a
reference capture.

Extracted as `portraitStateText(states, columns)` (a module function, exported for the pin the way
`getPortraitButtons` is) and fixed; 11 tests in `r1875-portrait-states.test.js` pin the four shapes (empty,
partial row, exact multiple, multi-row) at both column counts.

**Clean while reading.** `SnapPortraitWindow`'s `max(6, partySize)` space reservation, the
`space > portWinFrame.y - topWinFrame.y` lift, `SetFrame` then `SetPos` on the unsnap and the Python `//`
floor (a 701-tall window at 600 centres on -51, not -50) all match. `SetupPortraitButton` matches too
(`:183–219`), including the `pcID == 10 → '0'` hotkey override; the one deviation is the port's existing
BG2:EE HP label.

**A pin that passed for the wrong reason (recorded).** My first "unsnap before any snap is a no-op" test
used a window at x=600 that a _wrong_ restore would also have placed at `800 - 200 = 600`. Rebuilt with
distinctive geometry (x=50, w=300 → a restore would answer 500) and moved to run before any successful
snap sets the module's `OriginalH`. A pin whose expected value coincides with the buggy value is not a pin.

## 2026-12-06 · r1874 — §7.2 item 7 opens: GetPortraitButtons' generation path was missing

**PW-1 · Severity P2 (missing feature) · `GUIScripts/PortraitWindow.js` · fixed r1874.** The port
returned the six authored portrait slots for _any_ party and declared upstream's generation path
(`PortraitWindow.py:104–181`) dead code, on the premise that `MAX_PARTY_SIZE` is a compile-time 6. It is
not: `GUIScripts/GameCheck.py:13` defines `MAX_PARTY_SIZE = GemRB.GetVar("MaxPartySize")`, a runtime
configuration value. So the `PartySize > MAX_PARTY_SIZE` guard never made the loop dead — with
`MaxPartySize` raised above 6 the loop runs and upstream creates slots 1000+i, sets up each portrait
button, gives it `GUIRSPOR` sprites and reclaims the freed vertical space. The port silently returned a
short list, which is the shape of bug that hides for months ("why do I only see six portraits?").

Ported faithfully in r1874: the geometry taken from the first authored slot, the horizontal (party-reform)
and vertical branches, the downscale/reclaim pass with `portraitGap`, control reuse for an already-present
`1000+i`, `SetupPortraitButton` + `SetSprites("GUIRSPOR", 0, 0, 1, 0, 0)`, and `mode` passed down from
`PartyReform.js` (which upstream calls with `"horizontal"`, PartyReform.py:109). One deviation, stated in
place: upstream's "not enough window space" branch raises `SystemExit` (killing the GUI script); the port
logs the same numbers and returns the buttons it already has.

Nine tests (`r1874-portrait-buttons.test.js`) pin the branch, including the detail my first draft got wrong:
the reclaim pass runs over `partySize - 1` entries, so it moves a **generated** slot too, not only the
authored ones.

**Lesson for item 7.** Before calling a Python GUIScript path unreachable, read where its "constants" come
from: `GameCheck.py` is configuration (`GetVar`), not compile-time state, and several of its values change
what is reachable.

## 2026-12-06 · r1873 — Projectile's AOE target pass: four bodies read, all clean

§7.2 item 6, third slice. `GetTarget` (`Projectile.cpp:340–380`), `ProcessEffects` (`:495–516`),
`SecondaryTarget` (`:1189–1300`) and `SpawnChild` (`:1560–1672`) read against the oracle. **No
divergence.** They carried markers pointing at `projectile-cluster.test.js`, and that file's pins are
genuine — they assert the immunity gate, the preset/original routing, the cone geometry and the
AFFECT_ONE/COUNT_HD budget. Nine tests in `r1873-projectile-targets.test.js` close the branches those
pins left alone, so the claims are now checkable from both directions:

- `SecondaryTarget`'s **wall pass** — `extensionExplosionCount++` runs for _every_ candidate that clears
  the IDS/cone gates (before the polygon test), `wall.PointIn` decides who spawns, and only a real hit is
  stamped into `lineTargets`, which is what `HasBeenHitRecently` then reads back;
- the wall radius is `max(ExplosionRadius, TriggerRadius) / 8`, not the `/16` every other projectile uses;
- `SpawnChild`'s **SPCCOLDL fan** — four recursive followers spawn _before_ the parent's own child, and all
  five get `Aim = 5`; a later explosion replays the `APF_FILL` spot from `childLocations` instead of rolling
  a new one, and only the first explosion records;
- `GetTarget`'s empty-payload check against a **real** `EffectQueue` (the cluster pin used a stub with an
  `effects` array, i.e. the port's internal shape rather than the queue's own API).

No fix was needed and none was invented. Recorded so a later round does not re-audit these four blindly.

## 2026-12-06 · r1872 — Projectile Payload/FailedIDS: clean, one byte-truncation slip

§7.2 item 6, second slice. `Payload` (`Projectile.cpp:411–493`) had no marker and no pin — the single
most consequential unread body in `Projectile.js`, since a wrong branch there is a spell landing on the
caster instead of the target, or effects applied twice on a repeating projectile. Read and pinned with
`FailedIDS` (`:388–410`) and the four small accessors by 22 tests
(`r1872-projectile-payload.test.js`). Verified 881 → 887.

**PR-2 · Severity P3 (type) · `setGradient` (`Projectile.cpp:2071`) · fixed r1872.**
`memset(Gradients, gradient, 7)` writes a **byte**; the port did `Gradients.fill(gradient)`, so a gradient
index above 255 stored a number C++ would have truncated (300 → 44). Same family as SA-3: the value is fine
today because callers pass small indices, and wrong the moment one does not. Now `gradient & 0xff` and
pinned.

**Laws worth naming.** Payload's early return is `!(effects || successSpell || (!Target && failureSpell))` —
note that a **failure spell alone** does nothing when a Target is set, because the failure leg needs the
point overload. The failure leg also requires `FailedIDS(target) && !target->TouchAttack(this)`: a touch
attack that succeeds sends the projectile down the **success** leg. `FailedIDS`'s second table arms only
when `IDSType2` is non-zero (`else if (fail && IDSType2)`), and `PEF_BOTH` inverts the _first_ match into a
second-table question rather than an extra test. Every exit path empties `effects`.

## 2026-12-06 · r1871 — Projectile Setup/DoStep read and pinned: clean, one silent assert

§7.2 item 6, first slice. `Setup` (`Projectile.cpp:215–338`) and `DoStep` (`:681–792`) were the two
biggest bodies in `Projectile.js` and the only two with **no direct pin at all** — every existing test
reached them through `Update`, so a wrong branch hid behind the state machine. Both now read against the
oracle and pinned by 26 tests (`r1871-projectile-travel.test.js`). Verified 879 → 881.

**Clean, and worth naming as laws.** `Setup`'s FALLING/INCOMING geometry (+200/-200, `y - 200`), the wall
limb's three side effects in order (face the caster, `Pos = Destination`, `duration = GameTime + Delay *
ExplosionCount`) and its `InitExplodingPhase1` → `SetupWall` order; the CONE `Destination = Pos` +
`NO_TRAVEL`; `PAF_DELAY` → `extensionDelay`; the PAL32 `PALSIZE/2` tint with the black → index 6 fallback;
the NO_TRAVEL linger (`frameCount`, or `2× + shadow` for a POP) with `Flags::Once` on both. `DoStep`'s
`timePerStep = 2 * max(1, Ticks2Ms(1)/Speed)` (upstream's empirical `slowDownFactor = 2`, kept verbatim),
the `timeStartStep += timePerStep` per consumed step, and the interpolation truncation.

**PR-1 · Severity P3 (rule 12) · `doStep` (`Projectile.cpp:748`) · fixed r1871.** Upstream `assert(Speed)`
before dividing. In a release build that is a division by zero, and the port inherited exactly that shape:
`ticks2Ms / 0` → `Infinity` → `timePerStep = Infinity` → `count = 0` → the projectile never moves and never
says why. Now a zero-speed `DoStep` returns the current state and logs once, naming the projectile.

**Order trap recorded for later reads.** `DoStep` sets `Pos = step->point`, repositions the travel sound
(`:771`) and **then** interpolates toward the next node (`:783–790`). The sound therefore sits on the step
node while the sprite is already part-way to the next one. A test that asserts `soundPos == Pos` after a
`DoStep` is wrong about the oracle, not about the port.

## 2026-12-06 · r1870 — ScriptedAnimation closed: one real type slip, two silent guards

[`audit-scriptedanimation-2026-12-06.md`](audit-scriptedanimation-2026-12-06.md) § fourth slice. `loadVVC`
(`:191–307`), `updateSound`/`stopSound` (`:518–551`) and the four palette helpers (`:349–383`, `:704–731`)
now read against the oracle end to end and pinned by 23 tests
(`r1870-scriptedanimation-vvc.test.js`). Verified 871 → 879.

**SA-3 · Severity P3 (type) · `updateSound` (`ScriptedAnimation.cpp:539`) · fixed r1870.** Upstream declares
`bool loop = SoundPhase == P_HOLD && (SequenceFlags & IE_VVC_LOOP)`; the port wrote the raw mask into
`config.loop`, so a looping VEF handed the audio seam `1` where a `bool` belongs. Coerced with `!== 0` and
pinned.

**SA-4 · Severity P3 (rule 12) · two silent guards in `ScriptedAnimation.js` · fixed r1870.** `updateSound`'s
"no audio seam" return and `getPaletteCopy`'s "frame has no palette" `continue` were both silent. Both now
emit one line per animation (mirroring `Projectile.#noAudioSeam`), pinned in the same file. Upstream never
takes either path — `core->GetAudioPlayback()` always exists, and `*spr->GetPalette()` would deref null —
so the guards stay, stated as port additions.

**Stale oracle cites corrected in place (r1870).** Eight doc-blocks in `ScriptedAnimation.js` carried line
numbers from an older oracle revision: `UpdateDrawingState` `:550–568` → `:562–586`, `Draw` `:586–649` →
`:588–649`, `StopSound` `:507–513` → `:518–524`, `UpdateSound` `:515–538` → `:526–551`, `AlterPalette`
`:720–731` → `:722–731`, `GetPaletteCopy` `:704–718` → `:704–719`, `UpdatePhase` `:434–505` → `:435–516`,
and the `TranslucentShadows` static `:41` → `:52`. A wrong cite is an unverifiable claim, so the drift is a
finding, not cosmetics.

**Disproven while reading (no fix needed).** `loadVVC`'s `while (seq1 < 0 || seq2 < 0)` fix-up (`:267–274`)
is bounded: the two are shifted together and `seq3 >= 0` guarantees termination in at most
`-min(seq1, seq2)` passes. Pinned with a two-pass case (`seq1 -2`, `seq2 0`, `seq3 2` → slots 0/2/4) so a
future "cleanup" of that loop cannot silently break SPBLDTOP-style 0-indexed VVCs.

## 2026-12-06 · r1869 — LoadAnimationFactory read and pinned: clean, cycle-type laws recorded

[`audit-scriptedanimation-2026-12-06.md`](audit-scriptedanimation-2026-12-06.md) § third slice.
`LoadAnimationFactory` (`ScriptedAnimation.cpp:80–180`) matches the oracle. Pinned by 11 tests
(`r1869-scriptedanimation-factory.test.js`): the first-empty-cycle stop, the `gettwin` rewrites, the
five/nine orientation folds with their mirror thresholds, the Double phase stride and twin spawn, and the
post-pass order that lets a moved HOLD entry escape `S_ANI_PLAYONCE`. One port addition (`getMilliseconds`
binding) documented in place. Verified 870 → 871.

## 2026-12-06 · r1868 — ScriptedAnimation's three bodies: all clean, now pinned

[`audit-scriptedanimation-2026-12-06.md`](audit-scriptedanimation-2026-12-06.md) § second slice. `UpdatePhase`
(`:434–505`), `UpdateDrawingState` (`:550–568`) and `Draw` (`:586–649`) read against the oracle and pinned by
`r1868-scriptedanimation-bodies.test.js` (20 tests) — **no divergence**. Two subtleties the pins now hold:
`Delay` is measured in **frames** (subtracted with the frame count `inc`, `:456`), and `Draw`'s `ShaderTint`
step runs on a copy because C++ takes `Color tint` by value (`Pixels.h:120–125` leaves alpha untouched).
Verified 867 → 870.

## 2026-12-06 · r1867 — a wrapped `verified` marker never counted (report grammar)

**SA-1 · Severity P2 (reporting) · `scripts/verify-status-core.mjs` · fixed r1867.** The marker grammar
allowed a line wrap between the marker's words (`verified,   \n * unit-tested (…)`, pinned in r1827) but
**not** between `unit-tested` and the open paren. Writing two fresh pins that way made the report print
"2 unsupported verified markers" — the pins were real, the grammar was blind. Fixed by allowing a
`*`-prefixed continuation before the paren and pinned in `verify-status-core.test.js`.

Also recorded while reading `ScriptedAnimation.js` (§7.2 item 5, first slice): **a file with no marker at
all is outside every population** — it contributes 0 to the 868 marked ports, so "unchecked 0, verified
867" says nothing about the 711 lines there. The report counts _marked doc-blocks_, not methods.

`PrepareAnimation` and `IncrementPhase` were read against `ScriptedAnimation.cpp:54–76` / `:553–560` and
pinned (`r1867-scriptedanimation-unmentioned.test.js`, 8 tests) — no divergence; one port addition
(`anim.getMilliseconds = this.getMilliseconds`) now carries its `// port addition:` note.

## 2026-12-06 · r1866 — CreateDerivedStats and ReinitQuickSlots pinned; the prose sweep is closed

[`audit-prose-markers-2026-12-06.md`](audit-prose-markers-2026-12-06.md) § r1866 slice. The last two
prose claims read against `Actor.cpp:10586–10647` and `:5993–6099` and pinned by
`r1866-actor-derived-quickslots.test.js` (13 tests) — **no divergence**. Noted on the way: `IE_CR` and
`IE_XPVALUE` are the same stat id (43), which silently falsified the first draft of the HoF xp assertion.

**Sweep result (r1858–r1866):** 130 invisible `verified rNNNN` claims found, 130 converted after reading
each oracle body, **18 methods that had no test at all** now pinned, **1 real divergence fixed** (A-2).
`verify-status` now reports 866 mechanical ports / 0 unchecked / 1 reviewed / **865 verified** /
0 unsupported / **0 prose claims**.

## 2026-12-06 · r1865 — TouchAttack and TryToHideIWD2: both clean, both now pinned

[`audit-prose-markers-2026-12-06.md`](audit-prose-markers-2026-12-06.md) § r1865 slice. The last two
stealth/attack rolls were read against `Actor.cpp:11853–11897` and `:11171–11243` and pinned by
`r1865-actor-stealth-touch.test.js` (12 tests) — **no divergence**. `hideFailed` is module-private, so the
two failure arms are observed through the messages it prints (`ROLL8`/`ROLL7`) with `third` set; the
success path asserts `ROLL2`/`ROLL0` in `LIGHTGREY`. Verified 861 → 863 of 864.

## 2026-12-06 · r1864 — `Actor.getItemSlotInfo` never released the Item upstream frees on both exits

**A-2 · Severity P2 (resource retention) · `core/Scriptable/Actor.js` `getItemSlotInfo` · fixed r1864.**
`Actor.cpp:5955–5991` calls `gamedata->FreeItem(itm, slot->ItemResRef, false)` twice — once on the
"no such extended header" early return (`:5981`) and once after the header has been copied (`:5987`).
The port called neither, so every quick-slot/toolbar item query left one `Item` in the resource cache
that upstream would have released: a slow unbounded growth keyed by every distinct item resref the
player hovers or hotbars (rule 21 class), and a load-bearing difference from the oracle on a hot path
(the PC quick slots are re-read on every action-bar build).

Fix: both `freeItem` calls added with the oracle line cites, order preserved (release _after_ the
`CopyITMExtHeader`/`Charges` writes on the success path). Pinned by
`r1864-actor-tail-2.test.js` — the test asserts one release per call on **both** exits and none when
`GetItem` itself failed.

Two more of Actor's prose claims were pinned in the same round (`AddAnimation`'s flag/palette arms,
`GetActionButtonRow`'s create→init→translate sequence). Verified 858 → 861 of 862.

## 2026-12-06 · r1863 — seven of Actor's last fourteen prose claims: all clean, now pinned

[`audit-prose-markers-2026-12-06.md`](audit-prose-markers-2026-12-06.md) § r1863 slice.
`DisplayStringOrVerbalConstant`, `Gemrb2IWD2Qslot`, `GetArmorSound`, `PlayCritDamageAnimation`,
`SetMCFlag`, `DropItem` and `UnlockPalette` read against the oracle and pinned
(`r1863-actor-tail.test.js`, 12 tests) — **no divergence**. `GetArmorSound`'s documented quirk (the
`RAND(0, maxChar)` draw can land on `maxChar`, which "emulates an empty string") is now pinned by
seeding until both arms appear. Verified 851 → 858; 7 claims left.

## 2026-12-06 · r1862 — Actor's 55 prose claims: 41 re-pinned, 14 held for a pin

[`audit-prose-markers-2026-12-06.md`](audit-prose-markers-2026-12-06.md) § r1862 slice. 41 of the 55
`verified rNNNN` doc-blocks in `Actor.js` re-pinned after a scan that requires Actor to be imported, an
actor-shaped receiver (so `map.addAnimation(` cannot be mistaken for `Actor.addAnimation`) and a `test()`
title naming the method. The other 14 have no such call site and stay in the prose bucket until pinned
(r1863). Verified 810 → 851, backlog 55 → 14.

## 2026-12-06 · r1861 — Projectile's 11 prose claims: five had no pin (all clean vs the oracle)

[`audit-prose-markers-2026-12-06.md`](audit-prose-markers-2026-12-06.md) § r1861 slice. All 11
`verified rNNNN` doc-blocks in `Projectile.js` re-pinned; no divergence. Five had no test naming them:
`AddTrail` (`:650–680`), `DrawChildren` (`:1455–1461`), `DrawExplosion` (`:1808–1821`), `DrawLine`
(`:1850–1870`), `DrawPopping` (`:1902–1928`) — all pinned by `r1861-projectile-prose.test.js` (13
tests). Verified 799 → 810, backlog 66 → 55, all of it now in `Actor.js`.

## 2026-12-06 · r1860 — GameControl's 31 prose claims: five methods had no pin behind the claim

[`audit-prose-markers-2026-12-06.md`](audit-prose-markers-2026-12-06.md) § r1860 slice. All 31
`verified rNNNN` doc-blocks in `GameControl.js` re-pinned; **no divergence from the oracle**, but five
claimed methods had no test naming them (`TryToTalk`, `UpdateTargetMode`, `GetFormationPoints`,
`InitFormation`, `PerformActionOn` — the last three are reached only through `onMouseUp`/`updateCursor`),
and two more were named only in a header comment (`CreateMovement`) or by an unrelated `Button` method
(`TooltipText`). All seven pinned by `r1860-gamecontrol-prose.test.js` (11 tests). Verified 768 → 799,
backlog 97 → 66.

## 2026-12-06 · r1859 — CharAnimations' 29 prose claims: all clean, all re-pinned

[`audit-prose-markers-2026-12-06.md`](audit-prose-markers-2026-12-06.md) § r1859 slice. All 29 remaining
`verified rNNNN` doc-blocks in `CharAnimations.js` read against the oracle and re-pinned to the suite that
exercises them; **no divergence**. Three had no test at all (`SetHelmetRef`, `SetWeaponRef`,
`SetOffhandRef` — `CharAnimations.cpp:407–437`, pinned by `r1859-charanimations-refs-and-lr2.test.js`), and
`AddLR2Suffix` had a single ready-orient arm, now covering all five cycle blocks and the `g1e` gate. The
file has zero prose claims left; verified 737 → 768, backlog 128 → 97.

## 2026-12-06 · r1858 — 130 `verified rNNNN` claims were invisible to the progress report

**Severity P2 (reporting) · `scripts/verify-status-core.mjs` · fixed r1858.** The marker grammar knew
three spellings; a fourth — `— verified r1332.` (a round tag where a test file belongs) — matched none,
so `port-status.md` reported 738 mechanical ports / 737 verified / **unchecked 0** while 130 doc-blocks
carried an unverifiable verification claim. The population, not the number, was wrong.

Fixed: the tracker counts the fourth spelling as a separate `prose` bucket (never as verified — r1693's
rule is that only a named, existing test counts — and never as reviewed, a weaker tier), reports it as a
table row, a paragraph and a console field, and `scripts/verify-status-core.test.js` pins the grammar.
Two of the 130 (`addLRSuffix2`, `addMMR2Suffix`) were also the only ones no test named; they were read
against `CharAnimations.cpp:2246–2309` / `:2512–2583` and pinned by
`r1858-charanimations-suffix2.test.js`. Report: [`audit-prose-markers-2026-12-06.md`](audit-prose-markers-2026-12-06.md).

## 2026-12-06 · r1857 — GameControl's six unmentioned methods: all clean (735 verified)

[`audit-gamecontrol-unmentioned-2026-12-06.md`](audit-gamecontrol-unmentioned-2026-12-06.md) — §7.2 item 4,
first slice. 105 methods, 99 named by a suite, six not: `getMainSelectedActor`, `getTalkInitiator`,
`commandSelectedMovement`, `flagsChanged`, `getTargetActionCursor`, `scaleViewport`. **No divergence** —
every branch matches the oracle, including `CommandSelectedMovement`'s party-then-summons order, its
`Stop()`-only-without-append rule, the `IF_PST_WMAPPING` write and the `NIDSpecial2()` travel tail.

`r1857-gamecontrol-unmentioned.test.js` (7 tests) pins them. Verified **729 → 735**, unsupported **0**.

## 2026-12-06 · r1856 — Actor.js: the nine methods no test named (one silent guard fixed)

[`audit-actor-unmentioned-2026-12-06.md`](audit-actor-unmentioned-2026-12-06.md) — §7.2 item 3, first slice.
340 methods, 331 named by a suite, 9 not.

| id  | Sev | Port                             | Finding                                                                                                                                          | Status                                                                                                  |
| --- | --- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| A-1 | P4  | `Actor.js` `forceOverrideAction` | The null-action guard returned with no log; upstream asserts (Actor.cpp:3932) and a release build would dereference null. A rule-12 silent guard | fixed r1856 — WARNING naming the action string; `r1856-actor-unmentioned.test.js` asserts both outcomes |

Clean rows, each now pinned: `setFeat` (the `IE_FEATS1 + (feat>>5)` word split, `1 << (feat&31)`, the
`Feat.count` refusal), `createDerivedStatsIWD2` (the PC guard, `(thief+1)/2`, the summed turn-undead
offsets), `initStatsOnLoad` (all four stance branches and the hp composition), `changeSorcererType` (the
bookTypes matrix with the 3E substitution — `IE_SPELL_TYPE_WIZARD` is 1, `PRIEST` is 0,
`IE_IWD2_SPELL_SHAPE` is 10), `getShamanLevel` (`ISSHAMAN = 11`), the disarm-id pair (unsigned), the
projectile reset, and the `#if 0` `dumpMaxValues`.

Result: **verified 720 → 729**, unsupported **0**.

## 2026-12-06 · r1855 — DisplayMessage's speaker color wrote through the palette cache

| id   | Sev | Port                     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status                                                                                                                                                                                                                           |
| ---- | --- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DM-1 | P2  | `core/DisplayMessage.js` | `getSpeakerColor`'s too-dark workaround mutated the entry it was given: `const c = pal16[4]; if (c.r+c.g+c.b < 75) { c.r = 75; … }`. Upstream's `auto pal16 = core->GetPalette16(...)` **copies** the palette, because `GetPalette16` returns `const ColorPal<16>&` (Interface.h:400) — so upstream brightened a copy and the palette cache stayed intact. The port wrote through the shared `Color`, permanently brightening entry 4 of that major color for every later user in the session (other speakers, paperdolls, tints) and making the result depend on call order | fixed r1855 — a `new Color(...)` copy before the fix-up; `r1855-displaymessage-speaker-color.test.js` (5 tests) asserts the returned colour, that the service's palette is untouched, and that each call answers its own `Color` |

Also pinned in the same file: the trigger/proximity/travel branch (`DialogName` through the string
service, `0xc0c0c0ff`), the other-scriptable branch (empty name, the `0x80,0,0` default) and the null
speaker (`{name: "", 0,0,0,0}`). Verified **719 → 720**.

## 2026-12-06 · r1854 — the four deferred GSUtils exports are pinned (719 verified)

| id   | Sev | Port                                                                                              | Finding                                                                                                                                                                                                                                                                                                                                                                                        | Status                                                                                                                                                    |
| ---- | --- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GS-3 | P3  | `GSUtils.js` `findOffScreenPoint`/`scriptTravelPending`/`moveActorWithTravelEffect`/`beginDialog` | The r1853 sweep deferred four exports; none had a test naming it, and `findOffScreenPoint` still carried a `— verified:` claim. Read against GSUtils.cpp:790–847 (the 640×480 centred box, the inclusive restart offset, `PASSABLE`, the `CC.OBJECT` walkable goal, the two fallbacks), :1382–1417 (the pending-prepare seam and `MoveBetweenAreasCore`) and :1109–1361 (the six refusal arms) | fixed r1854 — new `r1854-gsutils-travel-dialog.test.js` (5 tests); all four markers now name it. §7.2 item 2's first sweep is closed (8/8 exports pinned) |

Result: **verified 715 → 719**, unsupported **0** (twice in a row — the ledger was already clean; these
are claims the counter could not see, found by the symbol scan of r1853).

## 2026-12-06 · r1853 — GSUtils tail: a missing FreeSpell, a false doc claim (2 fixed)

[`audit-gsutils-tail-2026-12-06.md`](audit-gsutils-tail-2026-12-06.md) — §7.2 item 2, first sweep.
`GSUtils.js` has 66 exports; 58 were named by a suite, 8 were not. Four get pinned here, four are
deferred one round.

| id   | Sev | Port                                 | Finding                                                                                                                                                                                                                                                                                                                                                         | Status                                                                                                                                                                                         |
| ---- | --- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GS-1 | P3  | `GSUtils.js` `interruptSpellcasting` | The aborted-cast path never released the spell cache reference: upstream calls `gamedata->FreeSpell(spl, Sender->SpellResRef, false)` (GSUtils.cpp:2226) before the `invalidTarget` early return, the port returned without it. Every interrupted cast therefore raised the `SpellCache` refcount and blocked eviction — a rule-21 retention, invisible in play | fixed r1853 — the release restored on both branches; the new pin asserts it (and catches the polarity of upstream's `invalidTarget`, which is the _non_-dead-targeting cast that gets aborted) |
| GS-2 | P3  | `GSUtils.js` `moveNearerToPoint`     | The doc block claimed "Pinned by attack-approach.test.js", but no suite named the export — that file pins `moveNearerTo` with an object target. A false record of the §7.1 class, and **invisible to `verify-status`** because the line used the `— verified:` spelling instead of `verified, unit-tested`, so `countMarkers` never saw it                      | fixed r1853 — `r1853-gsutils-tail.test.js` pins the three outcomes (non-actor, NoRelease, release) and the marker names it                                                                     |

Recorded, not a divergence: `verify-status` counts **exact phrases**. Doc lines that say `— verified:` or
`— verified (2026-11-20 sweep)` are prose to the counter, so the "unsupported 0" of r1851 is a statement
about the `verified, unit-tested` grammar only. The eight exports found this round were found by a
symbol-name scan, not by the counter. `findOffScreenPoint`'s claim is now `— unverified:` with the read
scheduled for r1854.

## 2026-12-06 · r1852 — Matching.js full read: one silent guard (report-before-fix per rule 20)

[`audit-matching-2026-12-06.md`](audit-matching-2026-12-06.md) — §7.2 item 1. 528 port lines vs 772 oracle
lines, 15 rows (`V-1…V-15`), 1 divergence, 0 open.

| id   | Sev | Port                          | Finding                                                                                                                                                                                                                                                                                                   | Status                                                                                                                              |
| ---- | --- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| MA-1 | P4  | `core/GameScript/Matching.js` | `#evaluateObject`'s global-ID cross-map branch used `sameArea?.getScriptableByGlobalID(id)`, so an unloaded script-ref area answered null **without a log** — a rule-12 silent guard. Upstream dereferences `map2` unguarded (Matching.cpp:180), so the guard is a port addition and must say what failed | fixed r1852 — WARNING "global ID {} not found; area {} has no loaded map"; `matching.test.js` pins both the null answer and the log |

The other fourteen rows are clean, including the two laws most likely to be mis-ported: the two
**opposite** strict cutoffs (a summon keeps `EA > GOODCUTOFF` / `< EVILCUTOFF`, an enemy-of-type keeps
`EA > EVILCUTOFF` / `< GOODCUTOFF`), and the farthest negation wrapped with `>>> 0` exactly as
`AddTarget(unsigned)` sees it. Dependencies read in the same pass: `Targets.AddTarget`/`FilterObjectRect`,
`GSUtils.isInObjectRect`/`getGroup`, `Actor::SetMCFlag` (the `NAND` write the port does through `SetBase`).

## 2026-12-06 · r1851 — §7.1 CLOSED: the last 22 markers, SetGlobalRandom pinned (689 → 711, 0 left)

| id    | Sev | Port                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Status                                                                                                                                                                                                                                 |
| ----- | --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-37 | P3  | thirteen files (tail markers) | Twenty-two markers left across `GUIScripts/InventoryCommon.js`, `CharAnimations.js` (3), `DisplayMessage.js`, `Game.js`, `GameScript/ScriptTables.js`, `GameScript/VariableLinks.js` (2), `Interface.js`, `RNG.js`, `Scriptable/InfoPoint.js` (3), `Scriptable/Scriptable.js` (2), `Streams/DataStream.js` (2), `FXOpcodes/handlers.js`, `ITMImporter/ITMImporter.js` (3). Twenty-one already had a naming suite; `SetGlobalRandom` (Actions.cpp:113–125) did not — its dice limb and its `randomNumValue`-residue limb were never asserted | fixed r1851 — the twenty-one re-pointed; `SetGlobalRandom` pinned in `r1336-gamescript-links-census.test.js` (both limbs plus the `max <= 0 → 0` case, and the 4th `resref1` argument). **The unsupported-marker ledger is now empty** |

**§7.1 is CLOSED.** verified 689 → **711**, unsupported **22 → 0** (from 241/470 at r1828).
Next: §7's remaining verification-debt items (the audit-ledger hooks, then the plan's §4–§6 re-sort if
still open), before Phase 1 continues.

## 2026-12-06 · r1850 — ActionLinks, ScriptFlags and CharGen closed (675 → 689)

| id    | Sev | Port                             | Finding                                                                                                                                                                                                                                                                                                                                                                                         | Status                                               |
| ----- | --- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| MK-34 | P3  | `core/GameScript/ActionLinks.js` | Five bare markers on the variable-bit action table — `globalband`, `bitglobal`, `globalbitglobal`, `forcemarkedspell`, `setmarkedspell` — every one already asserted by `action-links-bit-verify.test.js` (the `&=` with int0, the `SetBits` op dispatch with the unknown-op no-write, the str1 operand/`int1` op, the unconditional `LastMarkedSpell` stamp vs the `HaveSpell`-guarded setter) | fixed r1850 — markers name the suite; no code change |
| MK-35 | P3  | `core/GameScript/ScriptFlags.js` | Five bare constant markers (`ACF_FOLLOW_DONE`, `TF_APPLIED`, `TF_ADDED`, `TF_NONE`, `AF_RESTRICTED`). `game-script.test.js:90–94` asserts every value against `GameScript.h`, which is the receipt a constant needs (r1842's rule)                                                                                                                                                              | fixed r1850 — markers name the suite; no code change |
| MK-36 | P3  | `core/CharGen.js`                | Four bare markers — `getAbilityLimits`, `rollAbilities`, `adjustAbilityPoints`, `applyAbilityRoll` — all asserted by `boot-chargen.test.js` (the range clamp at 1/25, the total-75 reroll, the ±1 budget move, the ABILITY.2DA stat-id assignment plus `IE_STREXTRA`)                                                                                                                           | fixed r1850 — markers name the suite; no code change |

Result: **verified 675 → 689**, unsupported **36 → 22**.
Remaining: `CharAnimations`/`InfoPoint`/`ITMImporter` (3 each), `VariableLinks`/`Scriptable`/`DataStream`
(2 each), and seven single-marker tails (`InventoryCommon`, `DisplayMessage`, `Game`, `ScriptTables`,
`Interface`, `RNG`, `FXOpcodes/handlers`).

## 2026-12-06 · r1849 — Highlightable, TileMap and SaveGameIterator closed (657 → 675)

| id    | Sev | Port                               | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status                                                                                                                                                                                                                          |
| ----- | --- | ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-31 | P3  | `core/Scriptable/Highlightable.js` | Six bare markers, all already asserted by `batch63-highlightable.test.js` — `getOriginalName`, `detectTrap` (the `sk >= 100 && sk !== 256` clamp, the 3E `sk*7` vs classic `trunc(sk/2)+roll`, the `detected` trigger), `tryBashLock`, `tryPickLock`, `tryUnlock`, `tryDisarm`                                                                                                                                                                                                               | fixed r1849 — markers name the suite; no code change                                                                                                                                                                            |
| MK-32 | P3  | `core/TileMap.js`                  | Six bare markers, all already asserted by `batch288-tilemap-finish.test.js` (`getDoorCount`, `getContainerCount`, `getInfoPointCount`, `addInfoPoint`, `addDoor`, `getTileCount` — the count moves with each push)                                                                                                                                                                                                                                                                           | fixed r1849 — markers name the suite; no code change                                                                                                                                                                            |
| MK-33 | P3  | `core/SaveGameIterator.js`         | Six bare markers. Three were reachable through `save-writing.test.js` (`#rescanSaveGames`/`getSaveGames`/`#buildSaveGame` — the create/renumber suites read back `getSaveID`/`getName`). Three were not: `formatSaveDate`, `isSaveGameSlot` and `isQuickSaveSlot` are module-private helpers, so no suite could name them, and `isSaveGameSlot`'s four rejection branches (dot name, unparseable name, missing preview, the two non-EE world-map gates) never fire on a clean save directory | fixed r1849 — the two slot helpers exported as test seams (rule 8); new `r1849-savegame-slot-date.test.js` (5 tests) pins the date format, every rejection branch with its log level, and the case-insensitive quick-save match |

Result: **verified 657 → 675**, unsupported **54 → 36**.
Remaining groups: `ActionLinks`/`ScriptFlags` (5 each), `CharGen` (4), `CharAnimations`/`InfoPoint`/`ITMImporter` (3 each), then twelve ≤2 tails.

## 2026-12-06 · r1848 — GameData.js is CLOSED: GetCreature and UpgradeRandomItem had no pin (647 → 657)

| id    | Sev | Port               | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Status                                                                                                                                                                                                                                                                                                                             |
| ----- | --- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-30 | P3  | `core/GameData.js` | Ten bare markers. Eight were already asserted — `gamedata-cores.test.js` (`isBlobSaveItem`, `readItemTable`, `readRandomItems`, `resolveRandomItem`, `resolveStatBonus`) and `gamedata.test.js` (`getFactoryResource`/`As`/`addFactoryResource`). Two had never been executed by a test: **`GetCreature`** (GameData.cpp:49–58) — every hit in the suites was a _stub_ of the seam, so the real method's two WARNING refusals (empty resref, failed load) were unverified — and **`UpgradeRandomItem`** (Interface.cpp:3359–3400), the IWD-only "UP" tier walk over `lmrvvvvv`, which is unreachable from a BG2:EE fixture because no BG2 table feeds it | fixed r1848 — new `r1848-gamedata-creature-upgrade.test.js` (4 tests) pins the slot forwarding, both refusal logs, and the full tier arithmetic (1/2/3 → +1/+2/+3, bare `UP` → +1, a longer `…p` cell invalid, lowercase output, unknown/invalid inputs unchanged). `upgradeRandomItem` is exported as a test seam, noted in place |

GameData.js has **0 bare markers**. Result: **verified 647 → 657**, unsupported **64 → 54**.
Next groups: `SaveGameIterator`/`Highlightable`/`TileMap` (6 each), `ActionLinks`/`ScriptFlags` (5 each), `CharGen` (4), then the ≤3 tails.

## 2026-12-06 · r1847 — DialogLinks is CLOSED: 12 markers, one real gap (635 → 647)

| id    | Sev | Port                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status                                                                                                                                                                |
| ----- | --- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-29 | P3  | `core/GameScript/DialogLinks.js` | Twelve bare markers on the trigger table. Eleven were already asserted by `dialog-links.test.js`, which reaches the handlers through the script engine by BCS name (`NullDialog("pc")`, the four `*ValidForPartyDialog*` aliases, `NearbyDialog`/`NearbyDialogue`, `InteractingWith`, `LastPersonTalkedTo`, `NumTimesTalkedTo(1,"npc")` and the `NumberOfTimesTalkedTo` spelling). The twelfth, `CharName` (Triggers.cpp:3225–3234), had **no pin at all**: the only hits for it were the IDS table dump, not a call. Its law is a byte round-trip — the BCS `string0Parameter` keeps original code units, is decoded through `stringFromTLK(tlkEncoding)` and compared **case-sensitively, untrimmed** with `getShortName()` | fixed r1847 — `dialog-links.test.js` gains a `CharName` test (exact match, case flip, trailing space, empty, non-actor target); the eleven re-point to the same suite |

DialogLinks.js has **0 bare markers**. Result: **verified 635 → 647**, unsupported **76 → 64**.
Next groups: `GameData.js` (10), `SaveGameIterator`/`Highlightable`/`TileMap` (6 each), `ActionLinks`/`ScriptFlags` (5 each).

## 2026-12-06 · r1846 — Door.js is CLOSED: 15 markers, two suites (620 → 635)

| id    | Sev | Port                      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status                                                                                                                                                             |
| ----- | --- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MK-28 | P3  | `core/Scriptable/Door.js` | Fifteen bare markers, all already pinned: `door-verify.test.js` carries fourteen (`DoorTrigger`/`setState`/`statePolygon`, the `Door` ctor, `setDoorOpen`/`setDoorLocked`, `getCursor`, `tryDetectSecret`, `updateDoor`, `blockedOpen`, `closedTriggerArea`/`openTriggerArea`, `impedeBlocks`, `dump`) and `batch67-door.test.js:118–129` carries `tryBashLock` — the Door-specific half beyond `Highlightable.tryBashLock`: bashing at difficulty 5 unlocks **and** sets `DOOR_BROKEN`, which the `batch63-highlightable` pins of the base method cannot see | fixed r1846 — markers name their suites; no code change. `tryBashLock` went to `batch67` because a base-class pin does not witness the subclass's extra flag write |

Door.js has **0 bare markers**. Result: **verified 620 → 635**, unsupported **91 → 76**.
Next groups: `GameScript/DialogLinks.js` (12), `GameData.js` (10), `SaveGameIterator`/`Highlightable`/`TileMap` (6 each).

## 2026-12-06 · r1845 — StatTriggerLinks' last 16: the table-comment markers r1837 never saw (604 → 620)

| id    | Sev | Port                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status                                                                                                                                                                                                                                              |
| ----- | --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-27 | P3  | `core/GameScript/StatTriggerLinks.js` | Sixteen markers still had no suite — and they are exactly the ones the r1837 closing sweep could not see: its probe read **doc-block** markers, while these live as `//` comments on the handler table's entries (AnimState, AreaFlag, Frame, OnScreen, CalendarDay/GT/LT, Summoned, InMyGroup, Vacant, IsRotation, IsFacingObject, IsExtendedNight, IsWeather, IsCreatureHiddenInShadows, IsPathCriticalObject, HasDLC, Delay). The r1837 claim "StatTriggerLinks.js has no bare `verified` marker left" therefore overstated the close: fifteen were already asserted by `stat-trigger-links-verify.test.js` (all but HasDLC), but the records were still false. `HasDLC` had no pin at all — its law is a constant 1 (Triggers.cpp:4319–4322) | fixed r1845 — the fifteen name `stat-trigger-links-verify.test.js`; `HasDLC` got a two-line pin (with and without a runtime) in the same suite. **Corrects r1837's closing claim** — the probe now walks the raw file text, comment styles included |

StatTriggerLinks.js has **0 unpinned markers** for real this time. Result: **verified 604 → 620**, unsupported **107 → 91**.
Next groups: `Scriptable/Door.js` (15), `GameScript/DialogLinks.js` (12), `GameData.js` (10), `SaveGameIterator`/`Highlightable`/`TileMap` (6 each).

## 2026-12-06 · r1844 — TraversabilityCache CLOSED: 9 helpers had no pin of their own (588 → 604)

| id    | Sev | Port                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status                                                                                                                                                                                                                                                    |
| ----- | --- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-26 | P3  | `core/TraversabilityCache.js` | Sixteen bare markers. Seven were already pinned by `batch68-traversability.test.js` (`computeActorFootprint` and its empty-range case, `validateTraversabilityCacheSize`'s +1 dumpster cell, `update`, `size`, `hasUpdatedTraversabilityThisFrame`, `markNewFrame`, `getData`, plus the `cachedActorsState` arrays the suite deep-equals). Nine were only _observed through_ `update()` — `addCachedActorState` (the two `validTarget` questions, the copied `Point`, the null-actor log), `clearOldPosition`, `markNewPosition` (incl. `updateSelf`), `updateNewState`, `clear`, `erase`, `emplaceBack`, `getCellStateFromFlags`, `setIsBumpable`/`setIsAlive` — so no suite named the branch that could break. Also re-derived the cell law from the oracle: `CELL_STATES[alive * (bumpable + 1)]`, i.e. a **dead actor is token 0 whatever its bumpability**; only a live solid actor is 15, a live bumpable one 1 (TraversabilityCache.h:54–56, cpp:302–320) | fixed r1844 — new `r1844-traversability-state.test.js` (9 tests) pins the parallel-vector state machine, the two flag bits' independence, the null-actor ERROR log (rule 12) and the footprint stamp/clear round-trip; the seven grid laws keep `batch68` |

TraversabilityCache.js has **0 bare markers**. Result: **verified 588 → 604**, unsupported **123 → 107**.
Next groups: `Door.js` (15), `DialogLinks.js` (12), `GameData.js` (10), `SaveGameIterator`/`Highlightable`/`TileMap` (≤6).

## 2026-12-06 · r1843 — Map.js is CLOSED: 18 markers, five suites (570 → 588)

| id    | Sev | Port          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Status                                                                                                                                                    |
| ----- | --- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-25 | P3  | `core/Map.js` | Eighteen bare markers, all already pinned by the subsystem suites: `map-verify.test.js` (entrance/spawn counts and their case-insensitive `ieVariable` lookups, `randomWalk`, `dump`), `map-accessors.test.js` (`drawPortal`, `getNextActor`, `setAmbients`'s invalid-reverb WED fallback, `setupAmbients`, `setBackground`'s missing-image log, `setTileMapProps`, `wallsIntersectingRegion`'s negative-origin clip and behind-the-wall ordering), `map-reverb.test.js` (`getTraversabilityCacheData`), `map-music.test.js` (`playAreaSong`), `fx-play-vvc.test.js` (`updateVVCells`). The one that needed care: `updateTraversabilityCache` looked pinned by `r1668-wave10-world34-scheduler.test.js`, which **stubs the method before calling it** — the real receipt is `batch68-traversability.test.js:275` (`AreaMap.prototype.…call(map)`) | fixed r1843 — markers name their suites; no code change. New probe rule: a test that overrides the method under test witnesses the caller, not the method |

Map.js has **0 bare markers**. Result: **verified 570 → 588**, unsupported **141 → 123**.
Next groups: `TraversabilityCache.js` (16), `Door.js` (15), `DialogLinks.js` (12), `GameData.js` (10).

## 2026-12-06 · r1842 — GSUtils.js is CLOSED: 21 markers, all already pinned (549 → 570)

| id    | Sev | Port                         | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Status                                                                                                                                            |
| ----- | --- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-24 | P3  | `core/GameScript/GSUtils.js` | Twenty-one bare markers. `gsutils-cores.test.js` is the dedicated suite and asserts fourteen of them by name (the `MIC`/`MNT` constants live elsewhere: `batch82-cast-end.test.js` for the `deepEqual` of the four return codes, `move-nearer.test.js` for `MNT.FinalDistance`). Three are value-returning helpers with their own suites — `GetSpellDistance` in `spell-distance.test.js` (real-disc magic-missile range), `GetItemDistance` in `move-item.test.js` (both the normal distance and the missing-item log path that must not release a cache ref), `CreateItemCore` in `r1538-action-addstoreitem.test.js` — and `getPolygon2DA`/`islandPolygonCache` in `r1674-wave10-lowbatch2.test.js`, which pins the per-GameData cache identity and the `MAX_ISLAND_POLYGONS=10` refusal (`getPolygon2DA(10, gd)` → `null`) | fixed r1842 — markers name their suites; no code change. `MoveItemCore` → `move-item.test.js` although its doc-block head is what the probe reads |

GSUtils.js has **0 bare markers**. Result: **verified 549 → 570**, unsupported **162 → 141**.
Next groups: `Map.js` (18), `TraversabilityCache.js` (16), `Door.js` (15), `DialogLinks.js` (12).

## 2026-12-06 · r1841 — Projectile.js is CLOSED: 22 markers, three suites (527 → 549)

| id    | Sev | Port                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                 | Status                                                                                                                                          |
| ----- | --- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-23 | P3  | `core/Projectile.js` | Twenty-two bare markers, all already pinned: `projectile-verify.test.js` is the kernel suite (`update`, `setTarget`/`getTarget`, the in-radius test, the trail/impact split, the `Effect.clone()` copy), `projectile-cluster.test.js` the cast/spread family (the missing child projectile, the `float→int` truncation), and `batch18-projectile.test.js` the re-plan on target or LINE-caster movement | fixed r1841 — markers name their suites; no code change. The probe asked "does a test call `.method(`", exactly the rule the class markers need |

Projectile.js has **0 bare markers**. Result: **verified 527 → 549**, unsupported **184 → 162**.
Next groups: `GameScript/GSUtils.js` (21), `Map.js` (18), `TraversabilityCache.js` (16).

## 2026-12-06 · r1840 — Actor.js is CLOSED: 24 markers, all already pinned (503 → 527)

| id    | Sev | Port                       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status                                                                                                                                                                                         |
| ----- | --- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-22 | P3  | `core/Scriptable/Actor.js` | Twenty-four bare markers. `actor-verify.test.js` carries most (vvcSort, the weapon-slot matching, adjustEnchantment, applyCriticalEffect, isRunning/isWarrior, getDefaultName, dump, addVVCell, incrementDeathVariable, reactToDeath, shouldStopAttack, untargetable, weaponDamageBonus, and the `applyClab` test at `:428` that walks real clab tables through `applyClabEntry`/`applyClabInternal`); the rest are `actor-saves.test.js` (rollSaves), `actor-pcf.test.js` (resetStats), `r1584-actor-calculatespeed.test.js`, `gui-partyreform.test.js` (copyPortrait), `invalid-spell-target.test.js`, `actor-constants.test.js` (processKillXP, turn) and `fx-play-vvc.test.js` (updateVvcCells) | fixed r1840 — markers name their suites; no code change. Three markers needed the doc-block head (`WeaponSlotMatchesHand` etc. are `export function`s whose markers the per-line probe missed) |

Actor.js has **0 bare markers**. Result: **verified 503 → 527**, unsupported **184**. Next groups:
`Projectile.js` (22), `GameScript/GSUtils.js` (21), `Map.js` (18), `TraversabilityCache.js` (16).

## 2026-12-06 · r1839 — Interface.js is CLOSED: 30 markers, no code change (473 → 503)

| id    | Sev | Port                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status                                                                                                                                                                                                                                                       |
| ----- | --- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MK-21 | P3  | `core/Interface.js` | Thirty bare markers, every one already pinned by a focused suite: `interface-itemtype.test.js` (the item-type matrix and its eight accessors), `interface-small-laws.test.js` (saveConfig, maximum-ability, tooltip delay, movies, console window, initial values, message label/textarea, load progress, game-control disable, stupidity detector), `interface-music-sound.test.js` (mouse scroll, music table/playlist, sound channels), `interface-lists.test.js` (`getResRefFrom2DA`), `gui-cursor.test.js` (`getCursorSprite`), `interface-handleflags.test.js` (`setNextScript`) and `save-pipeline.test.js` (`compressSave`) | fixed r1839 — markers name their suites; no code change. Two needed a format fix: the `InitItemTypes` ctor marker lost its parentheses in the port and `GetMessageTextArea`'s suite had to move onto the `unit-tested` line (the r1835 lessons-learned rule) |

Interface.js has **0 bare markers**. Result: **verified 473 → 503**, unsupported **208**. Next groups:
`Scriptable/Actor.js` (24), `Projectile.js` (22), `GameScript/GSUtils.js` (21), `Map.js` (18).

## 2026-12-06 · r1838 — Video.js is CLOSED: 37 forwarding markers re-pointed (436 → 473)

| id    | Sev | Port                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Status                                                                                                                                                               |
| ----- | --- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-20 | P3  | `core/Video/Video.js` | All 37 markers named no suite, though `batch52-video.test.js` (24 tests) exercises nearly every one: the drawing wrappers group calls all seven `draw*` methods, the input/refresh group calls the window-title/grab/text/gamma/refresh forwards, and buffer/clip/fullscreen have their own tests. Three methods live in other suites (`setFullscreenMode` in `r1825-sdl20-fullscreen.test.js`, `blitGameSpriteWithPalette` in `video-blit.test.js`, `drawRect` in `video-raster.test.js`) | fixed r1838 — every marker names the suite that calls and asserts it; no code change. The probe asked "does a test call `.method(`", not "is the C++ name mentioned" |

Video.js is now at **0 bare markers**. Result: **verified 436 → 473**, unsupported **238**. Next groups:
`Interface.js` (31), `Scriptable/Actor.js` (24), `Projectile.js` (22), `GameScript/GSUtils.js` (21).

## 2026-12-06 · r1837 — StatTriggerLinks is CLOSED: the last five markers (431 → 436)

| id    | Sev | Port                                  | Finding                                                                                                                                                                                                                                                                                                                                                             | Status                                                                                                                                                                                                                                                                             |
| ----- | --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-19 | P3  | `core/GameScript/StatTriggerLinks.js` | The last five markers needed item/inventory seams rather than stat stubs: `hasitemcategory`, `canturn`, `canequipranged`, `currentammo`, `ini`. `HasItemCategory` is the one with a hidden contract — it walks slots honouring the `EQUIPPED` filter, frees every inspected header, and refuses before the walk when the inventory mask does not claim the category | fixed r1837 — new `r1837-item-turn-triggers.test.js` (5) pins the slot walk with its filter and free ordering, `CanTurn`'s undead-or-fallen-paladin gate before the level difference, `CanEquipRanged`'s ok flag, `CurrentAmmo`'s missile-slot chain and `INI`'s streamless answer |

**StatTriggerLinks.js has no bare `verified` marker left** — it entered the phase with 108 and closed
across seven rounds (r1830 counts, r1831 aliases, r1832 stat compares, r1833 state flags, r1834 events,
r1835 areas/counters, r1836 help/events, r1837 the item remainder), with 7 new pin files and two findings
(ST-1 the P1 secret-door law, ST-2 disproven).

Result: **verified 431 → 436**, unsupported **275**. The next concentrated groups are `Video.js` (37),
`Interface.js` (31), `Scriptable/Actor.js` (24), `Projectile.js` (22).

## 2026-12-06 · r1836 — StatTriggerLinks family 7: the help/event remainder, 6 markers (425 → 431)

| id    | Sev | Port                                  | Finding                                                                                                                                                                                                                                                                                                                                                          | Status                                                                                                                                                                                                                                                                                                                                                                       |
| ----- | --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-18 | P3  | `core/GameScript/StatTriggerLinks.js` | Six markers with no handler call: `help`, `helpex`, `assaltedby`, `anypcseesenemy`, `isanimationid`, `buttondisabled`. `HelpEX` is the subtle one — the compared pair is the **resolved object** and _that object's_ `objects.LastHelp` actor, not the sender and the target, and helptype 4 (`IE_CLASS`) compares `GetActiveClass()` rather than the stat table | fixed r1836 — new `r1836-help-misc-triggers.test.js` (6) pins both help laws (helptype 1/3/4, the out-of-range helptypes, the vanishing `LastHelp`), `AttackedBy`'s forwarded `int0` and its no-self-mark rule plus the `AssaltedBy` identity, the descending map scan, the 16-bit `IsAnimationID` mask and `ButtonDisabled`'s BARDSONG remap (10 → bit 20) with the 14 hole |

Recorded, not fixed: `anypcseesenemy` guards the _game_ (`game?.getLoadedMapCount()`) but not the method,
so a matching stub shaped like a partial game throws instead of answering 0. Real games always expose the
method, and the test now uses a real shape rather than redefining the deviation — but the guard's intent
("no game → 0") is not what the code does for a partial object.

Result: **verified 425 → 431**, unsupported **286 → 280**. Five StatTriggerLinks markers remain:
`hasitemcategory`, `canturn`, `canequipranged`, `currentammo`, `ini`.

## 2026-12-06 · r1835 — StatTriggerLinks family 6: area/counter laws, twelve markers (413 → 425)

| id    | Sev | Port                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Status                                                                                                                                                                                                                                                                         |
| ----- | --- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ST-2  | P3  | `core/GameScript/StatTriggerLinks.js` (currentareais) | **Disproven in the same round.** I first read `ResRef::Format("AR{:04d}", parameters->int0Parameter)` as formatting an **ieDword**, and "fixed" the port's sign-aware format to an unsigned one (`-1` → `ar429496`). `Trigger::int0Parameter` is a plain **`int`** (`GameScript.h:148`, `:189`), so upstream formats `AR-001` — exactly what the port already did, and what `area-xp-triggers.test.js` already pinned (`new AreaMap("AR-001")`). My change broke that test, which is how the error surfaced | `disproven` r1835 — code reverted to the sign-aware format with the header cite, and the existing pin reinstated as the authority. The batch's other eleven markers remain fixed                                                                                               |
| MK-17 | P3  | `core/GameScript/StatTriggerLinks.js`                 | Twelve markers with no handler call: `areacheckobject`, `currentareais`, `areacheckallegiance`, the two EE weapon TODOs (`weaponeffectivevs`/`weaponcandamage`), `numkilledbyparty`/GT/LT, `numtimesinteractedobject`/GT/LT, `ownsfloatermessage` and `checkdoorflags`                                                                                                                                                                                                                                      | fixed r1835 — new `r1835-area-counter-triggers.test.js` (7) pins each law, including `NumKilledByParty`'s `GetPC(0, false)->PCStats` source, the LOCALS variable named by the _target's_ script name, the door-type gate and the weapon TODOs' "both actors, then log" refusal |

Result: **verified 413 → 425**, unsupported **298 → 286**.

## 2026-12-06 · r1834 — SecretDoorDetected could never fire: a boolean compared to a number (403 → 413)

| id    | Sev    | Port                                       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status                                                                                                                                                                                                                                                                                   |
| ----- | ------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ST-1  | **P1** | `core/GameScript/StatTriggerLinks.js:1042` | `SecretDoorDetected` compared `door.isOpen() === trigger.int0Parameter`. `isOpen()` returns a **boolean**; upstream compares `door->IsOpen() == parameters->int0Parameter` (Triggers.cpp:4847), where C++ promotes `bool` to `int`. Under `===` the comparison is always false — `true === 1` and `false === 0` both fail — so the trigger could **never** match, in either state. Secret doors are scripted through this trigger, so every secret-door script was dead in the port | fixed r1834 — compare numerically: `Number(door.isOpen()) === (trigger.int0Parameter >>> 0)`; pinned by `r1834-event-triggers.test.js` (the open/closed × int0 matrix, and the non-door gate). A sweep of every `isOpen()` comparison in `core/` found this as the only unnormalised one |
| MK-16 | P3     | `core/GameScript/StatTriggerLinks.js`      | Nine event-trigger markers with no suite: `targetunreachable`, `triggerclick`, `failedtoopen`, `traptriggered`, `turnedby`, the four `spellcast*` spellings and `secretdoordetected`. Their law is the dispatch — which `MatchTrigger`/`MatchTriggerWithObject` id is asked, whether `objectParameter`/`int0` is forwarded — and the emission-side tests that mention them do not pin it (MK-10)                                                                                    | fixed r1834 — new `r1834-event-triggers.test.js` (5) records the event queries and asserts each id and argument, including the `int0` filter the `spellcast*` family forwards and the door-type gate                                                                                     |

Result: **verified 403 → 413**, unsupported **308 → 298**.

## 2026-12-06 · r1833 — StatTriggerLinks family 4: actor/area state flags, 13 markers (390 → 403)

| id    | Sev | Port                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Status                                                                                                                                                |
| ----- | --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-14 | P3  | `core/GameScript/StatTriggerLinks.js` | Ten actor/area state markers with no handler call: `isfacingsavedrotation`, `originalclass`, `storymodeon`, `isinguardianmantle`, `arearestdisabled`, `fallenpaladin`/`fallenranger`, `isplayernumber`, `pccanseepoint`, `iscreatureareaflag`. Three of them are easy to get subtly wrong: `FallenPaladin`/`FallenRanger` read the **sender**, not the resolved target; `AreaRestDisabled` answers **1** when the sender has no map; `IsPlayerNumber` resolves a 1-based slot with `GetPC(int0-1, false)` and then compares `InParty` | fixed r1833 — new `r1833-actorstate-triggers.test.js` (9) pins each, including the sender-vs-target control for the fallen pair and the no-map answer |
| MK-15 | P3  | `core/GameScript/StatTriggerLinks.js` | Three spell-presence spellings (`havespellres`, `haveknownspell`, `haveknownspellres`) name no suite, though the shared handlers `haveSpell`/`knowSpell` are exercised by `stat-trigger-links.test.js` (resref, int0 id, the id-0 "any spell" case)                                                                                                                                                                                                                                                                                   | fixed r1833 — markers name that suite; no code change                                                                                                 |

Verified clean against the oracle: each law matches its Triggers.cpp arm line for line, including
`StoryModeOn`'s zero default when the dictionary has no entry and `IsInGuardianMantle`'s `0x80000000`
bit (`IMM_GUARDIAN`).

Result: **verified 390 → 403**, unsupported **321 → 308**. StatTriggerLinks keeps ~33 markers, all
event/cast/item-in-inventory laws that need richer stubs.

## 2026-12-06 · r1832 — StatTriggerLinks family 3: the stat comparisons, and 14 markers that had a pin all along (359 → 390)

| id    | Sev | Port                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                  | Status                                                                                                                                                                                                                                                                                                                          |
| ----- | --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-12 | P3  | `core/GameScript/StatTriggerLinks.js` | Seventeen stat-comparison markers with no suite: `internal`/GT/LT, the six `classlevel`/`levelinclass` spellings, the `unselectablevariable` trio, the `movementrate` trio and `combatcountergt`/`lt`. The six class spellings are the risk — `ClassLevel` takes class in `int0`/value in `int1` while `LevelInClass` swaps them (Triggers.cpp:2698–2787), so one shared compare with the wrong operand order would invert both silently | fixed r1832 — new `r1832-statcompare-triggers.test.js` (5) pins both operand orders per comparator, Internal's `int0 > 15` bound and signed stat read (:3145–3188), UnselectableVariable's non-actor acceptance (:2789–2814), MovementRate's immobile→0 collapse (:4341–4384) and CombatCounter's unsigned compare (:3292–3305) |
| MK-13 | P3  | `core/GameScript/StatTriggerLinks.js` | Fourteen markers had a real handler pin in `stat-trigger-links-verify.test.js` (and `istouchgui` in `touch-static-parity.test.js`) that the marker simply did not name — the same record gap as MK-4, found only after switching the probe from "the key is mentioned somewhere" to "a test calls `handlers.<key>(`"                                                                                                                     | fixed r1832 — markers name the suites; no code change                                                                                                                                                                                                                                                                           |

The probe change matters for the rest of the slice: searching for the trigger _name_ in test text found
16 markers; requiring an actual `handlers.<key>(` call found 14 that the name search had missed (the
verify suite spells several of them only inside test titles and local helpers). The remaining ~46 have
no handler call anywhere and are the genuine debt.

Verified clean: every stat comparator matches its oracle arm, including `LevelInClassGT/LT`'s swapped
operands and `Internal`'s `int0 >>> 0` read that turns `-1` into an out-of-range index.

Result: **verified 359 → 390**, unsupported **352 → 321**.

## 2026-12-06 · r1831 — StatTriggerLinks slice, family 2: alias rows and three small laws (339 → 359)

Plan §7.1 step 2. The alias rows have a law of their own — the row must hand the canonical handler to
the link table — so identity assertions are the exact claim their markers make, not a shortcut around it.

| id    | Sev | Port                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status                                                                                                                                                                                                                                                                                                                         |
| ----- | --- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| MK-11 | P3  | `core/GameScript/StatTriggerLinks.js` | Twenty markers, no suite named. Eleven are item-count/slot spellings (`objitemcount*`, `partyitemcount*`, `hasitemtype`, `checkitemslot`, `hasiteminslot`, `hasitemequiped`/`…real`) whose canonical handlers _are_ tested (`stat-trigger-links.test.js`); six are area/sight/modal/name aliases (`creatureinarea`, `inview`, `modalstateobject`, `isscriptname`, `name`, the long Watcher's Keep spelling); and three canonical laws had nothing at all — `modalstate`, `calledbyname`, `inwatcherskeep` | fixed r1831 — new `r1831-alias-triggers.test.js` (5) asserts every alias identity and pins ModalState's `ieWord` mask + sender-vs-target choice (Triggers.cpp:3910–3928), CalledByName's case fold and `variable0Parameter` priority (:3210–3222), and AreaStartsWith's whole-ref compare with the `ar30` default (:2862–2879) |

Verified clean, and worth the note because the name invites the opposite reading: `AreaStartsWith`
compares the **whole** area ref for equality (`arearesref == tar->GetCurrentArea()->GetScriptRef()`,
Triggers.cpp:2877) — "AR3000" does not match "ar30" — and the port reproduces that quirk rather than
softening it into a prefix test. The new pin asserts the non-match, so a future "fix" of the name's
promise fails loudly.

Result: **verified 339 → 359**, unsupported **372 → 352**. StatTriggerLinks still holds ~88 bare
markers; the remaining families are items-with-inventories, events, dialogs, and the state/time block.

## 2026-12-06 · r1830 — the StatTriggerLinks slice opens: the count family (328 → 339)

Plan §7.1 step 2, now on the largest remaining file. `StatTriggerLinks.js` carries 108 bare markers,
but they are not one batch: each sits on an _individual trigger body_, and many bodies are thin rows over
shared helpers. That shape decides the method — read the bodies against Triggers.cpp family by family,
pin what holds, and treat "the helper is tested somewhere" as no evidence at all.

| id    | Sev | Port                                  | Finding                                                                                                                                                                                                                                                                                                                                                            | Status                                                                                                                                                                                                                                                                                                                                          |
| ----- | --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-10 | P3  | `core/GameScript/StatTriggerLinks.js` | Eleven count/morale markers (`numcreaturelt`, `numcreaturegt`, the three `*mylevel`, the three `numcreaturevsparty*`, the three `partylevelvs*` aliases) named no suite. The three `*mylevel` triggers were the risky ones: they read `GetXPLevel(true)` and switch the count source on `int0Parameter` (Triggers.cpp:2416–2479), and nothing asserted either half | fixed r1830 — new `r1830-count-triggers.test.js` (5) pins the LT/GT compares, both count sources of the `*mylevel` trio with the non-actor gate, the party-size subtraction (Triggers.cpp:2481–2500), the alias identities (GameScript.cpp:384–386) and the morale trio's `IE_MORALEBREAK` compare + LastTrigger mark; all eleven markers named |

Verified clean: the port's count arithmetic matches Trigger.cpp line for line — `NumCreaturesVsParty`
subtracts `GetPartySize(true)` _before_ comparing, `NumCreaturesAtMyLevel` uses `int0Parameter` only as
the count-source switch (never as the compared value), and `NumCreatureLT/GT` ignore LastTrigger exactly
as upstream's NOTE says they can.

Also recorded, because it cost a false lead: a test that _emits_ a trigger (`matchTrigger(TRIGGER.spellcast)`)
does not pin the trigger's handler — the handler reads `trigger.objectParameter`/`int0Parameter` and is a
different law. Ten of the file's remaining markers looked "mentioned" for that reason; only `areacheck`
turned out to be a real handler pin (it has no marker of its own — its row is a fold).

Result: **verified 328 → 339**, unsupported **383 → 372**. The family slices continue: items
(`objitemcount*`/`partyitemcount*`/`hasitem*`/`checkitemslot`), events, state/time, then the remainder.

## 2026-12-06 · r1829 — §7.1 step 2, second batch: 38 markers, and a name collision that faked a pin (290 → 328)

Plan §7.1 step 2 ([plan](remaining-parts-plan.md)). Same evidence rule as r1828: a test must name the
symbol **and** assert its branch.

| id   | Sev | Port                                                         | Finding                                                                                                                                                                                                                                                                                                                                                                            | Status                                                                                                                                                                                                                                                                                                                                |
| ---- | --- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-6 | P3  | `core/FogRenderer.js`                                        | Eight markers, no suite named. Seven laws are pinned by `fog-vertices.test.js` / `fog-bam.test.js`; `DrawVPBorders` (FogRenderer.cpp:343–387) — the viewport-overscan borders — had no test at all, so nothing checked the four overhang regions or the fuzz strips                                                                                                                | fixed r1829 — new `r1829-fog-borders.test.js` (6) pins no-overscan, the four sides (fill region, fuzz strip, BAM flags), and the missing-video rule-12 skip; all eight markers named                                                                                                                                                  |
| MK-7 | P3  | `core/GameScript/ScriptLinks.js`                             | Eight trigger markers, no suite named. Three looked pinned (`bitglobal`, `globalbitglobal`, `forcemarkedspell` appear in `action-links-bit-verify.test.js`) but that file builds its handler map from **`actionLinks`**, not `triggerLinks` — `handlers.bitglobal` there is the _action_. Same names in two tables made the trigger rows read as verified with nothing behind them | fixed r1829 — new `r1829-scriptlinks-triggers.test.js` (8) pins all eight triggers: `said` ≡ `false` (GameScript.cpp:418), the AND pair (Triggers.cpp:567–589, incl. the unsigned bit-31 case), `globalbitglobal`'s no-write-back fallback, `bitglobal`'s BitOp modes, and the marked-spell trio with its actor gate and `id 0` clear |
| MK-8 | P3  | `core/Inventory.js`                                          | Eight markers named no suite; every law is exercised, but under seven different files (`inventory-verify.test.js` sanitize/killSlot, `r1500-error-sites.test.js` InvalidSlot's FATAL level, `r1538-action-addstoreitem.test.js`, `inventory.test.js` FindStealableItem, `inventory-shield.test.js` UpdateShieldAnimation + dump)                                                   | fixed r1829 — markers name the suites; no code change                                                                                                                                                                                                                                                                                 |
| MK-9 | P3  | `core/Scriptable/Container.js`, `core/Scriptable/Movable.js` | Fourteen markers, no suite named; the laws are pinned by `batch65-container.test.js` / `r1610-container-groundicons.test.js` / `batch63-highlightable.test.js` (containers) and `movable.test.js` / `movable-verify.test.js` (moving)                                                                                                                                              | fixed r1829 — markers name the suites; no code change                                                                                                                                                                                                                                                                                 |

Verified clean this round, worth recording so nobody re-audits it: `DrawVPBorders`'s loop bounds
(`x < r.w`, `y < r.h`) look wrong for a fuzz strip but are **upstream's own** (FogRenderer.cpp:351,361,
369,383) — the loop scans the whole map side and the strip is what the border BAM pass clips to; the
port is a literal copy and the new test pins that shape. Same for `AdjustPositionX`'s probe guards
(checked in r1828) and `setMarkedSpell`'s "already marked or unknown spell refuses a new mark"
(Triggers.cpp:2343–2350, now pinned with the `id 0` clear control).

Result: **verified 290 → 328**, unsupported **421 → 383**. Remaining concentrated groups:
`StatTriggerLinks.js` (124 — a dedicated slice, not a re-point batch), `Video.js` (37), `Interface.js`
(31), `Actor.js` (24), `Projectile.js` (22).

## 2026-12-06 · r1828 — §7.1 step 2, first batch: 49 markers pinned or re-pointed (241 → 290)

Plan §7.1 step 2 ([plan](remaining-parts-plan.md)). The evidence rule for this pass: a marker is
cleared only when a test **names the symbol and asserts its branch**; where no such test existed, the
pin was written in this round (`r1828-*`), never inferred.

| id   | Sev | Port                                                       | Finding                                                                                                                                                                                                                                                                                                                                                       | Status                                                                                                                                                                                                                                                              |
| ---- | --- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MK-1 | P3  | `core/EffectQueue.js`                                      | Three `verified, unit-tested` markers named no suite. Two laws were pinned under other names (`removeAllEffectsBySource` → `effectqueue.test.js`; the AddEffect caster-level fallback → `effectqueue-resist.test.js`), but the evasion **feedback** block (EffectQueue.cpp:1044–1059) had no pin at all — neither the Evaded2 nor the RESOURCE+Evaded1 branch | fixed r1828 — new `r1828-effectqueue-evasion-feedback.test.js` (4) pins both branches, the `SourceType != 2` control, and the missing-spell rule-12 log; all three markers now name a suite                                                                         |
| MK-2 | P3  | `core/PathFinder.js`                                       | Ten markers, none naming a suite. Four laws were already pinned (`LineActorBlockingData` → `batch74-line-queries.test.js`, `ActorSearchMapData`/`BlockSearchMapFor`/`ClearSearchMapFor` → `search-map-runtime.test.js`); the geometry helpers had no test that asserts them — `NormalizeDeltas` appeared only in a comment                                    | fixed r1828 — new `r1828-pathfinder-helpers.test.js` (7) pins `ScaleDeltas`/`NormalizeDeltas` (tile-space length, `min(q,1)`, ceil-away-from-zero, sign), both child-blocked entry points and `AdjustPositionX/Y`'s probe order + edge clamp; all ten markers named |
| MK-3 | P3  | `core/TileProps.js`                                        | Ten markers, none naming a suite. Eight laws had real pins (`batch64-tileprops.test.js` for the ctor/pixel format/PaintSearchMap/OwningTileProps, `r1669-wave10-world6-tileprops.test.js` for `GetPropPtr`); `QueryMaterial` (TileProps.cpp:97–100) and the private `RebindPropPtr` (TileProps.h:153–155) had none                                            | fixed r1828 — new `r1828-tileprops-helpers.test.js` (2) pins the MATERIAL channel + defaults and the "propPtr follows the owned storage, null when empty" invariant (`copyFrom` independence included); all ten markers named                                       |
| MK-4 | P3  | `core/System/VFS.js`, `plugins/TLKImporter/TlkOverride.js` | Sixteen markers claimed a pin without naming it. Every law is exercised by `batch49-vfs.test.js` (10 hits) and `tlk-override.test.js` (12 tests) respectively — the records were incomplete, not false                                                                                                                                                        | fixed r1828 — markers name the suites; no code change                                                                                                                                                                                                               |
| MK-5 | P3  | `core/GameScript/GameScript.js`                            | Ten markers, none naming a suite. The make/dump/isNull block and the class are pinned by `game-script.test.js`, and `cacheScript`/`createScript` by `script-tick.test.js` (case-folded cache key, BCS/BS type excluded from the key, the missing-script null branch)                                                                                          | fixed r1828 — markers name the suites; no code change. Verified-clean: the port's `cacheScript` key fold and not-found log match GameScript.cpp:1816–1849                                                                                                           |

Also verified clean this round (one line each, so later rounds do not re-audit): the PathFinder helpers
match `PathFinder.h:245–256` exactly (the `size <= 2` radius-fixup split and the small-size
`GetBlockedTile` delegation); `QueryMaterial` still defaults to 0 outside the prop image; the evasion
feedback returns `FX_RESULT.NOT_APPLIED` on every branch, as upstream's `return FX_NOT_APPLIED` (`:1058`).

Result: **verified 241 → 290**, unsupported **470 → 421**. The 421 that remain are step 2's real debt;
the next concentrated groups are `CharAnimations.js`, `FogRenderer.js`, `ScriptLinks.js`,
`Inventory.js`, `Container.js`, `Movable.js` (8–10 each).

## 2026-12-06 · r1827 — §7 opens: the 21 false `verified` records cleared, and a ratchet (220 → 241)

Plan §7.1 steps 3–4 ([plan](remaining-parts-plan.md)). The verification report read 491 unsupported
`verified` markers; 21 of them named something the checker could not resolve, but only 3 were actually
wrong in the code.

| id   | Sev          | Port                                           | Finding                                                                                                                                                                                                                                                                                                             | Status                                                                                                                                                                                                                                                                                                   |
| ---- | ------------ | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| VF-5 | P2           | `scripts/verify-status-core.mjs`               | The marker parser took the whole parentheses as a path, so `(game-banter.test.js, r1569-game-banter-branches.test.js)` and `(r1549-actor-kit-cluster.test.js; empty-clab ERROR log restored per rule 12)` were joined onto the test directory and reported as missing files — 15 correct records read as false ones | fixed r1827 — `namedTests` extracts every `*.test.js`; a marker counts only when **all** named files exist and the report names the missing half; `scripts/verify-status-core.test.js` (2, mutation-checked)                                                                                             |
| VF-6 | P3           | `Actor.js`, `Container.js`, `Highlightable.js` | Three markers named prose instead of a test — `(multiclass clab application)`, `(host blit)`, `(host polygon)` — i.e. "verified" with nothing behind it. All three laws _are_ pinned (`actor-verify.test.js`, `batch65-container.test.js:148`, `batch63-highlightable.test.js:396`)                                 | fixed r1827 — markers re-pointed at the real pins                                                                                                                                                                                                                                                        |
| VF-7 | P3           | `GameControl.js`                               | `SelectActor`'s marker named `gamecontrol-select.test.js`, which does not exist; the suite is `gamecontrol-selection.test.js`                                                                                                                                                                                       | fixed r1827 — re-pointed                                                                                                                                                                                                                                                                                 |
| VF-8 | P2 (process) | `scripts/verify-status.mjs`                    | Nothing stopped the proven tier from shrinking: a new false `verified` marker, or a renamed test under an old marker, only showed up as a bigger unsupported count nobody compared                                                                                                                                  | fixed r1827 — `--strict` compares `{verified, unsupported}` against `docs/engine/verification-baseline.json`, wired as the last step of `npm run check`; a regression exits 1 naming the number that moved, an improvement prints `--update-baseline` (proven: baseline 300 → exit 1, restored → exit 0) |

Result: **verified 220 → 241**, unsupported **491 → 470**. The remaining 470 are the real debt (§7.1
step 2): bulk-translated methods whose bodies exist and which no test pins yet.

## 2026-12-06 · r1826 — SDL row closes (two census faults fixed; the KMSDRM probe ported)

Plan §6 row 4 second slice ([audit](audit-sdl-drivers-2026-12-06.md) §6–§8). `SDLVideo.cpp` 59.4 % of a
63.9 % body-LOC ceiling, `SDL20Video.cpp` 47.9 % of 50.2 %, both **0 flags**. **Phase 3 is CLOSED.**

| id   | Sev | Port                        | Finding                                                                                                                                                                                                                                                                                                                 | Status                                                                                                                                                                                                                                                                                                                                             |
| ---- | --- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SD-5 | P2  | `scripts/port-depth.mjs`    | A preprocessor directive counted as a **branch**: `maskSource` blanks comments and literals but not `#if` lines, so every `#if` inside a body read as an `if`. `CreateSDLDisplay`'s nine directives were the whole 19-vs-11 gap that flagged five faithful rows `SHALLOW`                                               | fixed r1826 — `selectBranches` blanks every directive line (the arm is already chosen); pinned by `port-depth.test.js` "a preprocessor directive is not a branch" (mutation: restoring the old blanking fails it)                                                                                                                                  |
| SD-6 | P2  | `scripts/port-depth.mjs`    | A **build option** counted as a platform fact: the "keep the first branch" convention kept every `#if USE_OPENGL_BACKEND` arm, so `CreateSDLDisplay` measured 98 upstream LOC and `RenderCopyShaded` 92 against a port that deliberately builds neither (GemRB's default is `OPENGL_BACKEND "None"`, CMakeLists.txt:53) | fixed r1826 — `BUILD_DEFINES` decides `USE_OPENGL_BACKEND`/`USE_OPENGL_API`/`USE_GLES_API`/`USE_TRACY` false and `BAKE_ICON` true (cmake/Helpers.cmake:601) beside the Win32 entries; pinned by the `BUILD_DEFINES` test (mutation: dropping the entry fails). Blast radius 5 files, re-baselined                                                  |
| SD-7 | P3  | `SDL20Video.js`, `@grb/sdl` | The KMSDRM soft-fullscreen probe was skipped because the proxy's `SDL_GetWindowWMInfo` always answered `SDL_FALSE`. r1825 ported the arithmetic and left the probe; the proxy's limitation is what should change (rule 23)                                                                                              | fixed r1826 — the proxy fills `info.subsystem` from a host `getWindowWMInfo()` hook, `SDL_SYSWM_KMSDRM = 13` per `SDL_syswm.h:136–152` (MIR is kept, so the enum is not alphabetical); the probe block is ported verbatim. Pins: `r1825-sdl20-fullscreen.test.js` (6) and `packages/sdl/test/r1826-sdl-wm-info.test.js` (2), both mutation-checked |

## 2026-12-06 · r1825 — SDL drivers, first slice (16 stale cites; the soft-fullscreen law ported)

Plan §6 row 4, first slice ([audit](audit-sdl-drivers-2026-12-06.md)). Both files now read **0 unresolved, 0 UNCITED, 0 cite-outside strays**: `SDLVideo.cpp` 58.2 % of a 67.3 % ceiling, `SDL20Video.cpp` 43.5 % of 61.9 %.

| id   | Sev                | Port                           | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Status                                                                                                                                                                           |
| ---- | ------------------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SD-1 | P2                 | `SDLVideo.js`, `SDL20Video.js` | **16** doc cites named a body they do not overlap: `ConfigurePointer`/`CurrentRenderClip`/`DrawEllipse(DrawCircle)Imp` were +13/+14 lines off, `BlitSpriteClipped` cited `:392–480` (real `:406–483`) with an inner `:395–404` that pointed at a different function, the three buffer accessors were −5, and the input/state family (`StopTextInput`…`CaptureMouse`) was +17. `check-oracle-cites` cannot see this — every line exists, it just belongs to a neighbour | fixed r1825 — all 16 re-pointed; `--cite-outside` on both files is now 0                                                                                                         |
| SD-2 | P3                 | `SDL20Video.js`                | `CalculateCustomFullscreen` (`SDL20Video.cpp:259–277`) and the `SetFullscreenMode` branch it feeds (`:1078–1104`) were missing ("no custom fullscreen size"): the KMSDRM probe is unreachable through the proxy, so the law was never exercised. Ported anyway — keep the screen height, derive the width from the display aspect, bump an odd width to even, and resize the window to it while a custom size is valid                                                 | fixed r1825 — pinned by `r1825-sdl20-fullscreen.test.js` (5: both arithmetic cases, the `>=` and ratio guards, both resize sequences, host refusal), mutation-checked three ways |
| SD-3 | — (verified clean) | `SDLVideo.js`                  | `SetSurfacePalette` (`SDLVideo.cpp:486–498`) is ported — exported from `SDLSurfaceSprite2D.js` beside its only caller (`SDLSurfaceSprite2D.cpp:246`), SDL2 `SDL_SetPaletteColors` branch; the resolution only ever saw it as unresolved                                                                                                                                                                                                                                | folded r1825 in `port-resolve.mjs`                                                                                                                                               |
| SD-4 | — (recorded)       | `SDL20Video.js`                | `SetWindowIcon` (`:20–36`) is inside `#ifdef BAKE_ICON`, which upstream's default Linux build **does** define (`cmake/Helpers.cmake:601`) — so the block is real, but the icon array comes from `gemrb-icon.h`, generated at configure time from `gemrb.png`, an asset this port does not carry. Folded: the host owns the window/page icon                                                                                                                            | folded r1825; the driver header states the deviation                                                                                                                             |

**Still open on this row**: five `SHALLOW` rows (`CreateSDLDisplay` 98→47, `RenderCopyShaded` 92→18,
`SwapBuffers` 24→7, `DrawRawGeometry` 25→17, `CreateSprite` 11→7) — rule 23 territory, the next slice.
No driver behaviour was changed to fit a host.

## 2026-12-06 · r1824 — TTF row closes (kerning cast fixed; the 0 % was a stale fold)

Phase-3 row 3 ([audit](audit-ttf-2026-12-06.md)). `TTFFont.cpp` 22.4 % of a 37.2 % body-LOC ceiling,
`TTFFontManager.cpp` 32.8 % of 49.4 %, both 0 unresolved and 0 UNCITED.

| id   | Sev                  | Port                            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status                                                                                                                                                                                   |
| ---- | -------------------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TF-1 | P3                   | `TTFFont.js` `getKerningOffset` | Upstream returns `(int) (-kerning.x / 64)` (`TTFFont.cpp:174`) — FreeType's 26.6 value divided by 64 and **truncated toward zero**. The port passed the seam's value through raw (fine for the web adapter, which rounds) and cached it, so any host returning fractional pixels fed `Font`'s `advance - kerning` a fraction, and the unit/sign contract was unwritten                                                                                                  | fixed r1824 — `Math.trunc` plus a doc stating pixels-not-26.6 and positive = tighter; pinned in `r1824-ttf-font-round.test.js` (truncation table; mutation: dropping `Math.trunc` fails) |
| TF-2 | — (census staleness) | `scripts/port-resolve.mjs`      | `Import`/`Close`/`GetFont` were folded to the free `loadTtfFont` helper, a scaffold from before the manager class landed (r1743). The class methods are the port and pair by name, so the folds made the whole file fold-shaped: **0 %** depth with its law fully ported                                                                                                                                                                                                | fixed r1824 — folds deleted, 0 → 32.8 % with no code change                                                                                                                              |
| TF-3 | — (verified clean)   | `TTFFont.js`                    | `GetGlyph` (`:29–160`) re-read: cache → `FindGlyph` → `FT_Get_Char_Index == 0` → load/render error → `sprSize.IsInvalid()` all fall back to `AliasBlank` (`:23–26`), and upstream's row-by-row `memcpy` honouring `bitmap->pitch` is the seam's coverage buffer. The iconv step (`:31–47`) is not missing: JS strings are decoded at the TLK boundary, so the code point here is already post-iconv. `Paletted8Bit(palette, true, 0)` (`:155`) ↔ `applyPalette(..., 0)` | verified r1824 — `r1824-ttf-font-round.test.js` (missing glyph aliases once, empty raster falls back) + `ttf-font.test.js` (caching, whitespace widths, palette, strike clamp)           |
| TF-4 | — (recorded)         | `TTFFontManager.js`             | Two deviations stated at the class: the face opens in `getFont` (`loadFace(bytes, pxSize)` is one host call, so a bad font fails there instead of at `Import`), and every `getFont` opens its **own** face — upstream's shared `FT_Face` retargets lazily-rasterized glyphs when a second size is asked (`:114`, `:130–147`). `loadFT`/`destroyFT` fold to the host loader (no global `FT_Library`)                                                                     | recorded r1824 — pinned the import/getFont split in `r1824-ttf-font-round.test.js` (nothing opened by `Import`; the size reaches the seam; null on refusal; `Close` drops both)          |

## 2026-12-06 · r1823 — TlkOverride.cpp closes (compaction recorded; verified clean)

Phase-3 row 2, whole-file revisit ([audit](audit-tlkoverride-2026-12-06.md)). 13 functions, **0 unresolved**
(was 2), 4 folded, 3 `SHALLOW` rows answered. No behaviour changed; the deliverable is the recorded
deviation and the two seam folds.

| id   | Sev                | Port                                 | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Status                                                                                                                                                                                                                                           |
| ---- | ------------------ | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| TO-1 | — (recorded)       | `plugins/TLKImporter/TlkOverride.js` | The plan asked whether to port `ClaimFreeSegment`/`ReleaseSegment` (`TlkOverride.cpp:163–189,191–203`) or record compaction. **Recorded**: the port keeps live strings in memory and `serializeAux` rewrites the TOT compact, `INVALID_OFFSET` as the free-list head (`:186–187`). The law holds because readers follow live chains only and a released chain is unlinked before release, so a compact file is legal input and a GemRB file reads identically; storage shape (holes) and the cache-directory flush are the differences | recorded r1823 — class doc states the deviation; the compact-file law (empty free list, chain links, re-open round trip, shorter-text release) is already pinned in `tlk-override.test.js`                                                       |
| TO-2 | — (verified clean) | `plugins/TLKImporter/TlkOverride.js` | `UpdateString`'s release limb (`:141–148`): upstream writes `InvalidPos` over the live tail, then releases the detached chain. The port drops the entry's bytes — the previous chain is unreachable from the re-set, so a save cannot resurrect it; `uint16_t::max()` clamp (`:123`) ported. `LocateString`'s linear scan becomes a Map with the same first-entry-wins law; `ResolveAuxString` returns the empty string for missing _and_ damaged entries (`:269–284`)                                                                 | verified r1823 — `tlk-override.test.js` (12: duplicate refs, malformed chains, the shorter-text release, the round trip), `r1690-wave10-plugins.test.js` (W10-PLG-15 TOT validation), `r1705-p2-bounds.test.js`, `r1405-tlk-rule12-logs.test.js` |

`GetAuxHdr`/`GetAuxTlk` are folded to boot's save-archive read in `port-resolve.mjs` (the platform
filesystem seam); `GetAuxTlk`'s size validation itself is ported in `Init`.

## 2026-12-06 · r1822 — VFS.cpp closes (one fix; the census artifact disproven)

Phase-3 row 1, whole-file revisit ([audit](audit-vfs-2026-12-06.md)). 30 functions, **0 unresolved, 1 folded,
1 flagged**; depth 30.8 % (was 18.4 %). The old 350-LOC `ResolveCase` row and 4 unresolved
`DirectoryIterator` rows were **instrument** defects, not port gaps.

| id   | Sev                | Port                                   | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status                                                                                                                                                                                                                                           |
| ---- | ------------------ | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| VF-1 | P3                 | `core/System/VFS.js` `makeDirectories` | `MakeDirectories` (`VFS.cpp:463–478`) explodes on `PathDelimiter`; the port matched a literal `/[^/]+/`. Same output on a POSIX host, but a hard-coded host layout inside shared engine code (rule 15). Rewritten as the upstream delimiter walk: skip empty parts, create each prefix from the start of the string, stop at the first refusal (`:471–473`)                                                                                                                                         | fixed r1822 — `r1822-vfs-round.test.js` (prefix order, empty-part skips for absolute/trailing/bare/empty, stop-on-refusal; mutation: dropping the empty-part guard fails)                                                                        |
| VF-2 | — (disproven)      | `scripts/port-depth.mjs`               | The 18.4 % baseline read `ResolveCase` as swallowing ~350 lines. Not a port defect: `#ifdef WIN32` / `#else` (`VFS.cpp:352–356`) **both** open a brace, so a raw brace match saw two opens and one close. This port never builds Win32 (rule 14)                                                                                                                                                                                                                                                    | **disproven** — fixed in the instrument instead: `selectBranches` keeps one arm (Win32 arm dropped, its `#else` kept; `#ifndef WIN32` keeps its own; every other conditional keeps its first), pinned in `port-depth.test.js` (+3)               |
| VF-3 | — (instrument)     | `scripts/port-depth.mjs`               | Two pairing gaps the same read exposed: `DirectoryIterator::DirectoryIterator` never matched `constructor` because the file's class is `VFS` (now `up.name === (up.qualifier \|\| className)`), and the move ctor needs a per-overload fold key (`File.cpp:Name#index`) or it steals the path ctor's credit                                                                                                                                                                                         | fixed r1822 — `port-depth.test.js` ctor-by-qualifier test (mutation: `isConstructor = false` fails it)                                                                                                                                           |
| VF-4 | — (verified clean) | `core/System/VFS.js`                   | `DirExists` (POSIX `stat`+`S_ISDIR` ↔ seam `isDirectorySync`), `FindMatchInDir` (`c < 0` ↔ `charCodeAt ≥ 128` for the multibyte comparison, `UTF8_stricmp`/`stricmp`), the `ResolveCase` recursive walk + exact-first test, `FixPath` (collapse, truncate on an all-delimiter tail, trailing drop), `DelTree` (Files-only sweep, `SavedExtension` filter), `FileExists`, `UnlinkFile`, `RemoveDirectory`, `HomePath`/`UserProfilePath`/`GemDataPath`/`BinaryPath`: re-read branch by branch, no gap | verified r1822 — `r1822-vfs-round.test.js` (6 tests: makeDirectories, dirExists, DirectoryIterator flags/predicate/GetFullPath) plus the existing `batch49-vfs.test.js`; the rows' 7 `UNCITED` flags were prose cites, re-pointed at their spans |

`MakeDirectories`' rewrite and the cite repairs are in the same commit. `BundlePath` stays
`SHALLOW` by design (CFBundle is a macOS platform API served by the host seam), and the
`readonly_mmap`/`munmap` pair remains the recorded r1288 deviation.

## 2026-12-06 · r1820 — EffectQueue.cpp closes (verified clean; D-4b fixed)

Phase-1 item 1.6, whole-file revisit ([audit](audit-effectqueue-2026-12-06.md) §6). 102 functions, **0 flags,
0 unresolved, 1 folded**; depth 58.3 % against the file's own **60.4 % ceiling** (only 1522 of its 2521 lines
are body LOC), i.e. 96.6 % of the reachable depth.

| id   | Sev                | Port                  | Finding                                                                                                                                                                                                                                                                                                                                                                                         | Status                                                                                                                                                                                                                                |
| ---- | ------------------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| EQ-1 | — (verified clean) | `core/EffectQueue.js` | the EffectRef& convenience family (`CountEffects`, `CreateEffect`, `CreateEffectCopy`, `HasEffect`, `HasEffectWithParam`, `BonusAgainstCreature`, `BonusForParam2`, `MaxParam1`, `removeAllEffects*`): each resolves the reference and returns the neutral value when it cannot — verified branch by branch, no gap. `TriggeredEffect`/`IsLive` mask to `ieByte` as the C++ parameter type does | verified r1820 — pinned by `r1820-effectqueue-ref-overloads.test.js` (4 tests, each with a positive control; mutation-checked by deleting the `op < 0` guards in `hasEffect`, `countEffects`, `removeAllEffects`, `createEffectCopy`) |

D-4b and EQ-2 (the two census defects this round fixed) moved to the archive; the file reports no unpaired row.

## 2026-12-07 · r1818 — Game.getPC's onlyAlive walk (disproven)

Phase-1 item 1.5 (Game.cpp audit). A proposed fix, re-checked against the oracle and withdrawn.

| id   | Sev | Port                   | Finding                                                                                                                                                                                                                                                                                                           | Status                                                                                                                       |
| ---- | --- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| GM-1 | —   | `core/Game.js` `getPC` | Reading `Game.cpp:222–237` suggests `onlyAlive` walks past a dead member; it does not — `--slot` sits outside the `IsAlive` test (`:233`), so the slot is the array position and a dead occupant yields null. The port was already faithful; the r1694 pin failed the moment the "fix" landed and it was reverted | **disproven** — reason recorded in the `getPC` doc comment and audit-game §6.1; pinned by `r1694-truthfulness-highs.test.js` |

## 2026-12-07 · r1817 — Map's two debug rasters were host seams, not engine code (fixed)

Phase-1 item 1.4 (Map.cpp audit). Found by reading the rows r1774 had deferred as "debug rasters are low
priority": both were delegations, not ports.

| id  | Sev | Port                             | Finding                                                                                                                                                                                                                                               | Status                                                                                                                                                        |
| --- | --- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M-1 | P3  | `core/Map.js` `drawDebugOverlay` | `DrawDebugOverlay` (`Map.cpp:1464–1584`) — the searchmap/material/height/light tile raster and the pathfinder waypoints — was a `services.drawDebugOverlay` host seam that logged once when absent, so the engine had no `DEBUG_SHOW_MAPS_ALL` at all | fixed r1817 — ported with the three palettes (SIDEWALL-index, 16-entry material and 254-stop height quirks kept); pinned in `r1817-map-debug-rasters.test.js` |
| M-2 | P3  | `core/Map.js` `drawWallPolygons` | `DrawWallPolygons` (`Map.cpp:1203–1236`) — disabled/live wall colours, the cover-anims darkening and the magenta baseline — was a host seam for the same reason                                                                                       | fixed r1817 — ported over `wallsIntersectingRegion`; the same test file pins the four colour cases                                                            |
| M-3 | P4  | `scripts/port-depth.mjs` cites   | A cite list that names its file once (`Map.cpp:2210–2219,2915–2932`) kept only its first range, so `UpdateSpawns` scored `UNCITED` while carrying the exact citation                                                                                  | fixed r1817 — `extractCites` continues the list across comma ranges (guarded against prose); pinned in `scripts/port-depth.test.js`                           |

## 2026-12-07 · r1816 — Interface.js's bare cites: half a claim with no witness (fixed)

Phase-1 item 1.2 (Interface.cpp audit). 402 cites in `Interface.js` name no file (`// :2813–2818`), which is
why 10 of the file's 27 census flags were `UNCITED`.

| id   | Sev | Port                      | Finding                                                                                                                                                                                                                                                                                                     | Status                                                                                                                                                                                   |
| ---- | --- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-4 | P4  | `core/Interface.js` cites | Bare `:NNN` cites cannot be attributed, and a third of them had also **drifted**: `AskAndExit` cited `:1093`/`:1095–1098` for a body that is `:1988–2007`, and the `QuerySlot*` family was 1–2 lines stale (`:2827–2832` for `:2829–2835`, `:2848–2853` for `:2853–2859`). Eleven bodies had no cite at all | fixed r1816 — 251 cites auto-named by span (`port-depth --fix-bare-cites`), 11 stale ones corrected against the oracle, 11 added; `bareCiteEdits` pinned in `scripts/port-depth.test.js` |

## 2026-12-07 · r1814 — the ability-score PCFs never moved the save / luck / hp they govern (fixed)

Phase-1 item 1.1 (Actor.cpp audit). Found after r1813 removed 20 false `UNCITED` flags from the census.

| id   | Sev | Port                                              | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status                                                                                                               |
| ---- | --- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| AC-2 | P2  | `core/Scriptable/Actor.js` `pcf_stat_wis/dex/con` | `pcf_stat_wis` (`Actor.cpp:1216–1230`) additionally moves `IE_SAVEWILL` by the wisdom-modifier delta on 3ed games, or `IE_LUCK` by the `luckbon.2da` delta (+1 at 15, 18, 25) otherwise; `pcf_stat_dex` (`:1232–1239`) moves `IE_SAVEREFLEX` on 3ed; `pcf_stat_con` (`:1241–1251`) re-derives hp via `pcf_hitpoint` when `Timers.checkHP` is clear and moves `IE_SAVEFORTITUDE` on 3ed. The port only ran the base-stat clamp, so a stat change never moved its save and the BG2 wisdom luck bonus never applied | fixed r1814 — all five halves ported; pinned in `r1813-actor-pcf-stat-bonus.test.js`                                 |
| AC-3 | P4  | `scripts/port-depth.mjs` cite accounting          | A cite range (`Actor.cpp:4240–4280`) registered only its start line, so a body whose block cite begins one line above the signature scored `UNCITED` — 20 of Actor.cpp's 32 `UNCITED` flags were false, inflating the work list                                                                                                                                                                                                                                                                                  | fixed r1813 — `extractCites` keeps `endLine`, `citeCoversSpan` tests overlap; pinned in `scripts/port-depth.test.js` |

## 2026-12-07 · r1812 — the iwd2 class-name swap never reached IsClassFromName (fixed)

Phase-1 item 1.1 (Actor.cpp audit, row A1).

| id   | Sev | Port                                | Finding                                                                                                                                                                                                                                                                                                                                                                    | Status                                                                                              |
| ---- | --- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| AC-1 | P3  | `core/CharGen.js` `isClassFromName` | `InitActorTables` rewrites `isclassnames[ISTHIEF] = "ROGUE"` and `[ISMAGE] = "WIZARD"` for iwd2 (`Actor.cpp:1664–1668`), and `IsClassFromName` reads that mutated table. The port always indexed the frozen BG2 list, so an iwd2 `classes.2da` row named ROGUE/WIZARD resolved to -1: its level slot and `classesiwd2` entry stayed empty and the IWD2 TOHIT lookup missed | fixed r1812 — `classNamesFor(iwd2class)`; pinned both ways in `r1812-actor-iwd2-classnames.test.js` |

## 2026-12-06 · r1807 — the gold/reputation party arithmetic skipped the ieDword wrap (fixed)

Pin batch 19 (`State:Infravision` 63 · `GoldModifier` 105 · `ReputationModifier` 108 · `SetMapNote` 253 ·
`SetTrapsModifier` 277 · `NoCircleState` 287 · `DisableChunk` 295 · `OffhandHitModifier` 305 ·
`TimelessState` 310).

| id    | Sev | Port                                                     | Finding                                                                                                                                                                                                                                                                                                                                                                                          | Status                                                          |
| ----- | --- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| FX-17 | P4  | `plugins/FXOpcodes/handlers.js` `fxGold`, `fxReputation` | `Game::PartyGold` and `Game::Reputation` are `ieDword` (`Game.h:257,261`) and `AddGold`/`SetReputation` take `int`/`ieDword`, so the party branches compute in unsigned 32-bit: `PartyGold * Parameter1 / 100`, `Parameter1 * 10`, `Reputation * Parameter1` all wrap mod 2^32 before the division, and `Parameter1 - PartyGold` wraps before the int assignment. The port used plain JS numbers | fixed r1807 — `Math.imul(…) >>> 0` for the products, `(… >>> 0) | 0`for the gold difference; pinned with`0x80000000`in`r1807-fx-pins-small-stat-rows.test.js` |

Same family as the percent sites verified earlier (`STAT_MUL`, `BASE_MUL`, `NewStat`'s PERCENT arm);
those already used the `Math.imul` idiom, which is what made these two stand out.

## 2026-12-06 · r1806 — `CountEffects(ref, -1, -1)` always counted zero (fixed)

Pin batch 18 (the disabled `*Crash*` slots 260/336/365/366 · `ChangeBardSong` 251 ·
`CriticalHitModifier` 301 · `DamageAnimation` 170 · `ForceSurgeModifier` 280 · `Protection:Turn` 297).

| id    | Sev | Port                                                                              | Finding                                                                                                                                                                                                                                                                                                                                                    | Status                                                                                                                                                 |
| ----- | --- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FX-16 | P2  | `core/EffectQueue.js` `countEffects`, callers `fxChangeBardSong` / `fxSetCharmed` | the C++ parameters are `ieDword`, so `CountEffects(ref, -1, -1)` means "any param1, any param2" (= 0xffffffff). JS kept `-1` negative and compared it strictly, so both call sites always got **0**: the bard-song purge loop never ran (old songs kept their effects) and the "suppress all but the newest charm" guard never suppressed (charms stacked) | fixed r1806 — `param1`/`param2` go through `>>> 0` at the queue boundary, exactly like the C++ call; pinned in `r1806-fx-pins-crash-bard-crit.test.js` |

The GUI wrapper `GUIScript.js countEffects` already converted with `param1 >>> 0`, which is what
made the two engine call sites look correct at review time — the mismatch only shows when the
engine passes `-1` directly, as upstream does.

## 2026-12-06 · r1805 — DimensionDoor's fall-through point was `undefined` (fixed)

Pin batch 17 (`DimensionDoor` 124 · `RemoveCreature` 168 · `AuraCleansingModifier` 188 ·
`Bounce:Spell` 207 · `InvisibleDetection` 193 · `Overlay:Web` 157 · `SexModifier` 71).

| id    | Sev | Port                                              | Finding                                                                                                                                                                                                                                    | Status                                                                   |
| ----- | --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| FX-15 | P4  | `plugins/FXOpcodes/handlers.js` `fxDimensionDoor` | the switch has no `default`; upstream's `Point p;` default-constructs to **(0,0)** (`Region.h:28–60`), so an unhandled `Parameter2` teleports the target to the origin. The port declared `let p;` and passed `undefined` to `setPosition` | fixed r1805 — `p` starts as `{x: 0, y: 0}`; pinned with `Parameter2 = 9` |

Only reachable through an invalid mode byte, but the difference is `undefined` versus a real
position inside a hot path (`SetPosition`), so the crash-shaped case is worth keeping faithful.

## 2026-12-06 · r1802 — ScreenShake built its vector unsigned (fixed)

Pin batch 14 (`ModifyGlobalVariable` 265 · `ModifyLocalVariable` 309 · `WisdomModifier` 49 ·
`AttackSpeedModifier` 190 · `ForceVisible` 136 · `ScreenShake` 269).

| id    | Sev | Port                                            | Finding                                                                                                                                                                                                                                                                                                                                                                                             | Status                          |
| ----- | --- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| FX-14 | P3  | `plugins/FXOpcodes/handlers.js` `fxScreenShake` | the shake vector was passed as raw `ieDword`s; upstream stores into a `Point` (`int x, y`, `Region.h:28–60`), so `Parameter1 = 0xffffffff` reaches the timer as **-1**, not 4294967295. Mode 2 had the mirrored bug: `fx->Parameter1 >> 16` is the _unsigned_ shift on an ieDword (0x80000000 → 32768), the port used JS `>>` (→ -32768). `count` also needed the ieDword subtract → int assignment | fixed r1802 — axes go through ` | 0`, mode 2 through `>>> 16`, count through `(… >>> 0) | 0`; pinned in `r1802-fx-pins-vars-and-seams.test.js` |

The mode-0/1 axis values are the visible half; the mode-2 shift direction is the one a
16-bit-high Parameter1 exposes only at `0x8000_0000`. Both are pinned.

## 2026-12-06 · r1797 — two PST de-dup call sites called the wrong queue overload (fixed)

Pin batch 9 (`Usability:ItemUsability` 123 · `PauseTarget` 90 · `State:Blur` 86 ·
`Item:Remove` 82). Writing the `State:Blur` pin exposed a real defect that had been invisible because
the branch only runs on PST flags:

| id    | Sev | Port                                                  | Finding                                                                                                                                                                                                                               | Status                                                                                  |
| ----- | --- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| FX-13 | P2  | `plugins/FXOpcodes/handlers.js` `fxSetBlur`, `chrPre` | `target.fxqueue.removeAllEffects(tmp)` — `tmp` is a **ResRef**, but `removeAllEffects` is the _opcode_ overload; it resolved the resref as an effect name, got `-1` and returned, so PST's non-stacking de-dup never removed anything | fixed r1797 — both sites call `removeAllEffectsBySource` (EffectQueue.cpp:1421), pinned |

Upstream calls `RemoveAllEffects(ResRef)` at both sites (`FXOpcodes.cpp:1272–1276` for
`fx_charisma_modifier`, `:2818–2822` for `fx_set_blur_state`), which is the source-removal overload
with the SPECIAL_UNDO walk — not the opcode one. The pins assert the previously applied spell's
effect goes `JUST_EXPIRED` and that the temporarily blanked `SourceRef` is restored.

## 2026-12-06 · r1794 — pin batch 6: the resistance family (16 rows, one law) verified clean

Plan §5.2 batch 6. All sixteen `makeBaseOrStatModifier` rows — the ten elemental/physical
resistances (`FXOpcodes.cpp:2066–2102`, `:3325–3388`) and the six skill modifiers (`:3391–3454`) —
were read against the one shared body and pinned table-wise: `TimingMode == INSTANT_PERMANENT` →
`BASE_MOD(stat)`, else `STAT_MOD(stat)`, `FX_PERMANENT` either way, and `Parameter2` as the modifier
type on both paths. **No divergence.** One behaviour worth recording as verified:

| #     | Sev | Port                                | Verified                                                                                                                                | Status         |
| ----- | --- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| FX-12 | —   | `Actor.newStat` / `IE_INTOXICATION` | the timed `IntoxicationModifier` path rewrites _BaseStats_ too, because `IE_INTOXICATION` owns `pcf_intoxication` (Actor.cpp:1525–1556) | verified clean |

## 2026-12-06 · r1791 — pin batch 3: one rule-12 gap, one verified-clean table

Plan §5.2 batch 3 (`Icon:Remove` 563 · `Protection:SpellLevelDec` 413 · `ScriptingState` 395 ·
`Protection:SpellLevel` 303). Reading `fx_scripting_state` against `FXOpcodes.cpp:7603–7615`:

| id    | Sev | Port                                               | Finding                                                                                                                                                                 | Status                                                                                |
| ----- | --- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| FX-11 | P4  | `plugins/FXOpcodes/handlers.js` `fxScriptingState` | `Parameter2 = 100` addresses index 256 — one past `MAX_STATS` (Actor.h:41). Upstream writes out of bounds; the port's `SetStat` guard dropped it **silently** (rule 12) | fixed r1791 — logged (marked port addition), still `FX_APPLIED` like upstream, pinned |

**Verified clean, same round:** `Actor.MAXIMUM_VALUES` against `Actor.cpp:1504–1524`
`maximum_values` — all 256 entries match (the only textual differences are the `MAX_LEVEL` symbol,
which the port spells as its value). That matters because it makes `IE_IMMUNITY`'s 255 cap
**faithful**: `STAT_BIT_OR(IE_IMMUNITY, IMM_LEVEL_DEC = 0x400)` is clamped away by `SetStat`
(Actor.cpp:2516–2518) in GemRB too, so `Protection:SpellLevelDec` cannot store the level-decrement
bit in either engine. Pinned so a later round does not "fix" it into a divergence.

## 2026-12-06 · r1789 — op 321 dropped upstream's `ieByte` truncation (fixed; pin added)

Plan §5.2 pin batch 1 (protection family). Reading `fx_remove_effects` against
`FXOpcodes.cpp:8197–8201` while writing its pin turned up a fidelity gap: upstream passes
`MAX_TIMING_MODE + fx->Parameter2` to `RemoveAllEffects(const ResRef&, ieByte timing)`, and
`ieByte` is `unsigned char` (`includes/ie_types.h:26`), so the sum is **truncated to 8 bits**
before the sane-timing test (`EffectQueue.cpp:1477–1480`). The port kept the full integer, so a
`Parameter2 >= 244` landed in the mode branch instead of wrapping into a sane timing mode.

| id    | Sev | Port                                              | Finding                                                                          | Status                                                                          |
| ----- | --- | ------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| FX-10 | P4  | `plugins/FXOpcodes/handlers.js` `fxRemoveEffects` | mode sum not masked to `ieByte`; `Parameter2` 245 read as mode 245, not timing 1 | fixed r1789 — `& 0xff` + `r1789-fx-pins-protections.test.js` (fails without it) |

Shipped BG2:EE data only uses `Parameter2` 0 and 2 for op 321 (2,020 records measured), so no
retail behaviour changes — the fix keeps GemRB's intake law exact for crafted/other-game data.

## 2026-12-06 · r1788 — FX matrix: 139 used rows carry no direct test pin (open, verification debt)

Report: [`audit-fxopcodes-depth-2026-12-06.md`](audit-fxopcodes-depth-2026-12-06.md) §1/§4 (plan §5
Phase 2). The matrix now carries the two columns §5.1 step 1 asked for, measured against real data:
**320/334** rows resolve to a BG2:EE `effects.ids` number and **274** are used by shipped BG2:EE
data (2,867 ITM + 1,648 SPL + 559 EFF walked through `chitin.key`, 0 parse failures). Only **157**
rows name an existing test, so **139 used rows have no direct pin** — the §5.2 exit criterion is not
met yet.

| id   | Sev | Port                            | Finding                                                                                                       | Status                                                                 |
| ---- | --- | ------------------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| FX-9 | P3  | `plugins/FXOpcodes/handlers.js` | 139 opcodes used by BG2:EE data had no test applying or looking up the descriptor; closed by pin batches 1–22 | fixed r1810 — **274/274 used rows pinned** (matrix §4 used-unpinned 0) |

The ordered work list lives in the matrix §4 (most-used first: `PlaySound` 3365, `Color:SetPalette`
2549, `Protection:String` 2334, `RemoveEffectsByResource` 2020, `State:Set` 1204 …). Note the pin
column is _text_ evidence (`Opcode: N` or `d.name === "…"`), so a `—` means "no direct pin", never
"unexercised"; the rows are pinned as family batches land, not one round each.

## 2026-12-06 · r1786 — FX matrix, first read: ten behavioural flags are artifacts

Report: [`audit-fxopcodes-depth-2026-12-06.md`](audit-fxopcodes-depth-2026-12-06.md) §2.1 (plan §5
Phase 2, after r1785's matrix). The four `FEATURE-DROP` and six `SHALLOW` rows — the only ones that
looked behavioural out of 81 — were read against their upstream bodies. **All ten are artifacts of
indirection:**

| id   | row(s)                                           | where the fork actually lives                                                                                                                                                                                          |
| ---- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FX-1 | `CharismaModifier`, `StrengthModifier`           | the shared `makeMainStatModifier` factory plus its `chrPre`/`strPre` hooks (`handlers.js:226`, `:259`) — the PST non-stacking and diced-Friends branches, and the STR `Parameter2 == 3` die roll, are all in the hooks |
| FX-2 | `State:Panic`                                    | `boot.js`'s `panicFlee` ctx seam (`:2636–2660`) carries the `IWD_MAP_DIMENSIONS` → `RunAwayFrom`/`RunAwayFromNoInterrupt` fork                                                                                         |
| FX-3 | `State:Diseased`                                 | `diseaseSlowArm` (`handlers.js:800–813`) carries the `RULES_3ED` branch shared by `RPD_SLOW`/`RPD_CONTAGION`                                                                                                           |
| FX-4 | `DetectAlignment`                                | the `DETECT_GE`/`glow` table replaces upstream's six-case switch and its six black-colour fallbacks                                                                                                                    |
| FX-5 | `State:Silenced`, `State:Stun`, `RemoveCreature` | equal or greater branch counts; `SHALLOW` fired on LOC alone                                                                                                                                                           |

No behaviour is missing. The lesson is recorded in the matrix: a `FEATURE-DROP` means "the measured
body does not name the feature", so follow the factory/`pre` hook, the ctx seam and the helper before
treating it as a gap. The remaining work list was the 76 `UNCITED` rows — cite hygiene, closed the
next round (r1787, matrix §2.2); the FX matrix now reports **no `UNCITED` and no `STUB`**, leaving
only the eight artifacts above.

## 2026-12-06 · r1784 — TileMap + Video slices (1.14): both flipped to `ported`

Report: [`audit-tilemap-video-2026-12-06.md`](audit-tilemap-video-2026-12-06.md). Plan §4 item
1.14 predicted "complete engine-side; remaining = host video seam" — the census confirms it:
**every** row in both files scores full branch credit (`TileMap.cpp` 26/26, `Video.cpp` 27/27), so
the residual 53.7 % / 44.5 % is comments, declarations and the pure-virtual forwarding the SDL
drivers own. Both ledger records are `partial` → **`ported`** with that reason recorded.

Fourteen flags read, all artifacts: `TileMap.cpp`'s eleven were **overload spans** (three overloads
each for `GetDoor`/`GetContainer`/`GetInfoPoint` cited as one range) and are now spelled out;
`Video.cpp`'s three were the release-only `assert(…) &&` in `BlitSprite`, the **empty**
GREY/SEPIA stubs in `ApplyFlagsForColor`, and an off-by-N `SetEventMgr` cite. Both artifact causes
are now stated at the body, so a later round does not re-dig them.

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/TileMap.cpp` and `core/Video/Video.cpp` in full — every upstream function has a JS body
scoring equal-or-more branches, and the door/container/infopoint overload semantics plus the
blit/clip/flag pipeline were read against their spans.

## 2026-12-06 · r1783 — Scriptable family slice (1.13): MoveTag + the TRIGGERS line

Report: [`audit-scriptable-family-2026-12-06.md`](audit-scriptable-family-2026-12-06.md).
Plan §4 item 1.13 (Container, Door, Highlightable, InfoPoint, Movable, Scriptable): 159 rows,
0 unresolved, flags 35 → 5 (four `OVERLOAD` merges and two faithful compactions), 45 cite
lines corrected.

| id   | severity | subsystem        | port location                                    | oracle cite                                                   | finding                                                                                                                                                                                                                                                                                                                                                                                                               | status                                                                                                                                                                                                                                                                                                                  |
| ---- | -------- | ---------------- | ------------------------------------------------ | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| MV-1 | low      | scriptable/debug | `core/Scriptable/Movable.js`                     | `core/Scriptable/Movable.cpp:21–24` + 17 sites                | `MoveTag(who)` — the `[t=<ticks>] <script name>` prefix — was not ported, and neither were the `LogDebugPathfinder` lines it prefixes, so the census lost the name entirely. The helper and the two scheduler traces (`:342–344`, `:348–350`) are ported; **17 sites remain**: `:265`, `:301`, `:370`, `:404`, `:460`, `:466`, `:483`, `:489`, `:511`, `:609`, `:694`, `:701`, `:796`, `:817`, `:829`, `:839`, `:952` | open — the helper + two traces land in r1783 (pin `r1783-movable-movetag-lasttrigger.test.js`); the remaining traces are DEBUG-only, so play is unaffected. Next round ports them in one pass with upstream's format strings                                                                                            |
| S-2  | low      | scriptable/debug | `core/Scriptable/Scriptable.js` `setLastTrigger` | `core/Scriptable/Scriptable.cpp:642–657` (`:649–655`, `:644`) | the port stored `objects.LastTrigger` and dropped the rest: upstream resolves the target scriptable's name and emits `ScriptDebugLog(DebugMode::TRIGGERS, …)`, and asserts the id is below `MAX_TRIGGERS`                                                                                                                                                                                                             | fixed r1783 — the TRIGGERS line is emitted with upstream's text, the out-of-range id logs an ERROR and refuses instead of asserting (rule 12). `ScriptDebugLog` moved to the leaf `GameScript/ScriptDebugLog.js` (re-exported) to break the import cycle. Pin: `r1783-movable-movetag-lasttrigger.test.js` (3 of its 4) |

The other 29 flags read: `Container`, `Highlightable` and most of `Door`/`Scriptable`/`Movable`
were **cite hygiene** (bare `File.cpp` mentions the census cannot read, plus exact spans);
`InfoPoint::GetCursor`/`TriggerTrap` are faithful compactions with equal branch counts;
`Door::StatePolygon`, `Movable::SetOrientation` and `Scriptable::AddAction` are merged overloads.

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
the six files' accessor/flag clusters (Container's lock/trap/locked-reset trio, Door's
open/visible/hit-test/unlock set, Highlightable's cursor and trap visibility, InfoPoint's
use-point/portal/trap pair, Movable's `SetMovementState`/`MoveLine`/`TrimStaleLeadingSteps`/
`FindBumpSpot`/`BumpAway`/`WalkTo`/`MoveTo`, Scriptable's trigger trio and timer pair).

## 2026-12-06 · r1782 — PathFinder slice (1.12): three folds + a missing radius-0 branch

Report: [`audit-pathfinder-2026-12-06.md`](audit-pathfinder-2026-12-06.md). Plan §4 item 1.12.
33 rows, **0 unresolved**, 46.2 → 46.7 %, 12 flags → 1 (a documented overload merge).

| id   | severity | subsystem   | port location                                 | oracle cite                            | finding                                                                                                                                                                                                                                                 | status                                                                                                                                                                                        |
| ---- | -------- | ----------- | --------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PF-1 | low      | pathfinder  | `core/PathFinder.js` `getBlockedInRadiusTile` | `core/PathFinder.cpp:721–728`          | the `r == 0` short path ("a radius-0 circle is the tile itself") had no branch in the port: `circleSpans(…, 0)` yields four identical one-tile spans, so the hottest query read the same tile four times and the branch count was one short of upstream | fixed r1782 — the branch is mirrored and the PASSABLE/`SIDEWALL` tail shared as `postProcessRadiusFlags` (`:753–759`); behavior unchanged, old pins `search-map-runtime.test.js:186–188` pass |
| PF-2 | none     | measurement | `scripts/port-resolve.mjs` `FOLDED`           | `PathFinder.cpp:71–78, 90–96, 816–824` | `MakeCircleOffsetTable`, `StepCost` and `IsNoOpaqueBlockerOnTheLine` read as "unresolved" although their bodies live on: `TileProps.circleSpans`/`circles`, `PathFinder.fixedDistance` (a rename) and the inlined loop in `isVisibleLOS`                | fixed r1782 — all three recorded in `FOLDED` with their homes named, so the census reports 0 unresolved                                                                                       |

Seven further flags were cite hygiene: `CalculateLineEnd` cited the blank line above its
signature, `blocks` had no doc at all, and the five merged-overload pairs
(`GetBlockedInLine`, `GetBlockedInLineTile`, `IsVisibleLOS`, `IsWalkableTo`, and the
`ClearSearchMapFor` merge that stays `OVERLOAD`) now cite every span with the file name.

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/PathFinder.cpp` — 33 rows, 0 unresolved; `getBlockedInRadiusTile`, `isVisibleLOS`,
`getBlockedInLine*`, `isWalkableTo`, `calculateLineEnd` and the `ActorSearchMapData::blocks`
predicate read against their spans; `FindPath`/`AdjustPosition*` were read and pinned in
r1231–r1236.

## 2026-12-06 · r1781 — Spellbook slice (1.11): one real gap (S-1), file done

Report: [`audit-spellbook-2026-12-06.md`](audit-spellbook-2026-12-06.md). Plan §4 item 1.11.

| id  | severity | subsystem | port location                           | oracle cite                                   | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | status                                                                                                                                                                                                                                                                |
| --- | -------- | --------- | --------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S-1 | medium   | spellbook | `core/Spellbook.js` `removeSpellIdType` | `core/Spellbook.cpp:413–426` (`:420`, `:421`) | `RemoveSpell(int spellid, int type)` erases the known spell, then removes memorized copies **of the matched resref** (`RemoveMemorization`, `:420`) and clears the spellinfo cache (`:421`). The port filtered `memorizedSpells` by the parsed id instead — so `SPPR304` on the same page died with `SPWI304` (both parse to 304) — and never cleared `spellinfo`, leaving `GetSpellInfoSize`/`FindSpellInfo` answering from a stale vector (they regenerate only when it is empty, `:1006`, `:848`) | fixed r1781 — per-hit `removeMemorization(sm, ks.SpellResRef)` + `clearSpellInfo()`, and `atoi` semantics (`parseInt(...) \|\| 0`, so a resref shorter than 5 chars reads as 0). Pin: `r1781-spellbook-remove-by-id.test.js` (3, all three fail against the old body) |

Ten further flags read: `GetTypes`/`IsIWDSpellBook` were **cite-less**, the three
`GetMemorizedSpellsCount` and two `ChargeSpell`/`DepleteSpell` rows are the merged overloads (their
spans are now all cited), `GetSpellInfo`/`GetSpellInfoSize` were cite-off-by-N, and the
`DepleteSpell(int,page,slot)` deferral (r656) is unchanged and still unused upstream.

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/Spellbook.cpp` — 59 rows, 0 unresolved; the four-overload `RemoveSpell` family, the
`GetMemorizedSpellsCount` arity dispatch, `GenerateSpellInfo`/`AddSpellInfo`/`FindSpellInfo` and
the `DepleteLevel` sorcerer path read against their spans.

## 2026-12-06 · r1780 — GameData slice (1.10): two cite rows, file done

Report: [`audit-gamedata-2026-12-06.md`](audit-gamedata-2026-12-06.md). Plan §4 item 1.10.
Four census flags → 2: `SaveAllStores` and `AddLOS` were **cite-off-by-N** again (the ranges began
on the `EraseStore` tail and on the blank line above the signature), fixed here; `GetEffect` and
`GetSpecialSpell` are documented seam folds (`loadEffect`, `getSpecialSpells`) whose branch counts
are now explained at the body. The plan's named items all exist (`LoadCreature` 37→39 LOC,
`GetMonkBonus` 25→28, `ReadSpellProtTable`/`GetSpellProt` and `GetItemUse`). Rows:
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1780--gamedata-slice-110-two-cite-rows-fixed-two-folds-documented).

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/GameData.cpp` — 51 rows, 0 unresolved, 61.3 %; the store save/load pair, the `splspec`
latch, `LoadCreature`'s full path (`.chr` vs `GetCreature`, `creVersion`, stance, orientation,
`AddNPC` vs `JoinParty(JP_JOIN | JP_INITPOS)`) read against their spans.

## 2026-12-06 · r1779 — Inventory slice (1.9): 13 cite rows + D-5, file done

Report: [`audit-inventory-2026-12-06.md`](audit-inventory-2026-12-06.md). Plan §4 item 1.9.
16 census flags → 4, all recorded artifacts (`Init` and `HasItemInSlot` are faithful
compactions, `GetWeaponSlot` is the r1769 overload pair, `GetEquipExclusion` now states its
`FreeItem` deviation at the body). Twelve rows were cite hygiene — two ranges started on the
blank line above the signature (`InvalidSlot` 45→46, `RemoveSlotEffects` 203→206) and ten
accessors had no cite at all — and **D-5** was a masking defect that hid every `${ … }`
expression from the census. All fourteen rows are in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1779--inventory-slice-19-thirteen-cite-rows--d-5-14-rows-all-closed).

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/Inventory.cpp` — 91 rows, 0 unresolved, 4 artifact flags; `WhyCantEquip` (two-handed /
shield exclusion, IWD2 parity-bit offhand), the three cursed-item sites (`:1081`, `:1767`,
`:1807`), the `SLOT_EFFECT_*` pair and the magic-weapon slot priority were read against their
spans.

## 2026-12-06 · r1778 — Projectile slice (1.8): six rows closed, file verified clean

Report: [`audit-projectile-2026-12-06.md`](audit-projectile-2026-12-06.md). Plan §4 item 1.8.
The eight census flags on `Projectile.cpp` all read: two are documented overload merges
(`SetTarget`'s point/actor pair and `LineTarget`'s iterator form are one JS body each), one was
the census's own constructor mis-pairing (**D-1**, fixed in this round — the JS index dropped
every sibling class), and five were cite-off-by-N (the doc range began one or two lines above
the signature). All six rows are in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1778--projectile-slice-18-five-cite-off-by-n-rows-5-rows-all-closed)
and the D-1 row moves with them. The tool fix re-paired nine constructors across the ledger and
moved six depths upward (report §1).

**Verified clean this round (census + branch granularity — do not re-audit blindly):**
`core/Projectile.cpp` — 71 upstream functions, 0 unresolved, 2 flags (both overload merges);
`SpawnChild`, `SecondaryTarget`, `SetFrames`, `UpdateChildren`, `GetShadowPos`, `StaticTint`,
the constructor, `Draw`/`drawView`, `Payload` and `GetNextExplosionState` were read line-for-line
against their spans, and the largest rows sit at 85–115 % of upstream LOC with at least upstream's
branch count.

## 2026-12-06 · r1777 — `Formations` was engine law in the host seam (GC-1)

Report: [`audit-gamecontrol-2026-12-06.md`](audit-gamecontrol-2026-12-06.md). Plan §4 item 1.7.

| id   | severity | subsystem                 | port location                                                      | oracle cite                      | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                               | status                                                                                                                                                                                                                                                                                                                                                                                 |
| ---- | -------- | ------------------------- | ------------------------------------------------------------------ | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GC-1 | medium   | GUI seam / canonical home | `boot.js:3822–3841` → now `core/GUI/GameControl.js` `getFormation` | `core/GUI/GameControl.cpp:43–77` | Upstream's `Formations` reader (the `formatio.2da` → ten `Point` offsets per row, clamped index, all-zero fallback) lived in `boot.js` as a `formationsCache` closure inside the composition root — a rule-5/13 inversion: boot may inject the loaded table, but the table→law reader is engine work, untestable and unreusable outside boot. Its process-global singleton upstream is safe because a process runs one game; the port's copy had no cache key at all. | fixed r1777 — the reader moved to `GameControl.js` (`getFormation(table, formation)`, `FORMATION_SIZE`), cached per table identity with a separate slot for the null table; boot now injects only the table; `getFormationOffset`/`getFormationPoint` fall back to the engine reader when no service is supplied. Pins `r1777-formations-home.test.js` (4) + the existing `r1597` (5). |

## 2026-12-06 · r1776 — one-line shims were measured as bodies (D-4)

Report: [`audit-effectqueue-2026-12-06.md`](audit-effectqueue-2026-12-06.md). Plan §4 item 1.6.

| id   | severity             | subsystem                        | port location                                                         | oracle cite                              | finding                                                                                                                                                                                                                                                                                                                                                                                               | status                                                                                                                                                                                                                                                                                                       |
| ---- | -------------------- | -------------------------------- | --------------------------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D-4a | medium (measurement) | measurement — every depth number | `scripts/port-depth.mjs` `planResolutions`                            | `core/EffectQueue.cpp:180–240,458–650`   | The port keeps upstream's name as a one-line shim next to the real implementation (`match_ids(t, s, v) { return matchIds(t, s, v); }`, `EffectQueue.js:2222` vs `:276`). The resolver measured the shim, so `match_ids` (53 upstream LOC) read as 1 LOC and carried `SHALLOW`. Fourteen rows across the census had this shape (`EffectQueue`, `Interface` ×6, `PathFinder` ×2, `Game`, `Projectile`). | fixed r1776 — `followForwarder` follows a bare `return otherName(...)` body, bounded to 4 hops, never onto a definition another row owns by name, member calls not followed. EffectQueue 50.7 → 52.7, Projectile 62.5 → 64.6, Game 51.7 → 51.9. Pinned by two `port-depth.test.js` tests (mutation-checked). |
| D-4c | — (verified)         | effect queue                     | `core/EffectQueue.js` `addEffectToTarget`, `removeAllEffectsBySource` | `core/EffectQueue.cpp:458–650,1421–1470` | The two biggest flags on the file (`AddEffect` 158 LOC, `RemoveAllEffects` 26 LOC) are **ported**, split across differently named JS methods; the census pairs both to the first overload's twin. Verified branch by branch, including the reversed fan-out order and the `EFFECT_SPECIAL_UNDO` reverse-effect chain.                                                                                 | verified r1776 — recorded in the audit §3; the mis-pairing is D-4b's fault, not the port's.                                                                                                                                                                                                                  |

## 2026-12-06 · r1775 — Game's restmov tables were queried, not built (G-1)

Report: [`audit-game-2026-12-06.md`](audit-game-2026-12-06.md). Plan §4 item 1.5.

| id  | severity      | subsystem           | port location                                                  | oracle cite                               | finding                                                                                                                                                                                                                                                                                                                                                                                                                        | status                                                                                                                                         |
| --- | ------------- | ------------------- | -------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| G-1 | low           | rest / dream movies | `core/Game.js` constructor + `getRestMovie`/`getDayNightMovie` | `core/Game.cpp:86–97,1504–1511,1980–1986` | Upstream builds three eight-slot arrays at construction (`restmovies`, `daymovies`, `nightmovies`, each pre-filled `"********"`); the port built only `restmovies` (defaulting a missing table to `""`) and re-queried the `restmov` 2DA inside both getters, with `getRestMovie` re-deriving the area row instead of calling `GetDream`. Selected movies match on real data; a missing/short table and the structure did not. | fixed r1775 — three arrays at construction, getters read them, `getRestMovie` delegates to `getDream`; pins `r1775-restmov-arrays.test.js` (4) |
| G-2 | — (disproven) | party access        | `core/Game.js` `getPC`                                         | `core/Game.cpp:222–237`                   | The census's `SHALLOW` on `GetPC` (13 LOC → 3) suggested `onlyAlive` compacts the roster ("the slot-th living member"). Re-reading shows upstream's `--slot` runs on **every** pass, so a dead member still consumes its slot: the port's array-index form was already faithful.                                                                                                                                               | disproven r1775 — reverted before landing, trap documented in the method comment, law pinned by `r1775-getpc-alive-slot.test.js` (3)           |

## 2026-12-06 · r1774 — `DrawMap` was measured against a helper (D-3)

Report: [`audit-map-2026-12-06.md`](audit-map-2026-12-06.md). Plan §4 item 1.4.

| id  | severity             | subsystem                        | port location                                           | oracle cite             | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | status                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | -------------------- | -------------------------------- | ------------------------------------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-3 | medium (measurement) | measurement — every depth number | `scripts/port-depth.mjs` `censusFile`/`planResolutions` | `core/Map.cpp:920–1181` | Resolution was one greedy pass: each row tried name matching, then a cite match, and _claimed_ the JS definition immediately. A wide upstream row with no twin (e.g. one whose body spans many lines) could therefore claim a large JS body by score, and the row that owns that body **by name** would then fall back to a helper. Concretely `Map::DrawMap` (189 LOC) was reported against `updateVVCells` (7 LOC) — a helper whose doc cites `Map.cpp:1100` — so `DrawMap` carried a false `SHALLOW`+`FEATURE-DROP` and the file read 51 % instead of 56.3 %. | fixed r1774 — resolution is two passes (`planResolutions`): name/fold/relocation for every row first, then cite matching for the rest, which may never take a definition another row owns by name. Pinned by `port-depth.test.js` "planResolutions keeps a definition for the row that owns it by name" (mutation-checked: removing the reserve fails it). Ledger re-baselined: Map 51 → 56.3, SDL20Video 29.6 → 42.6, SDLVideo 46.4 → 58.7, Actor 61.2 → 60.7. |

## 2026-12-06 · r1773 — GameScript's 14 "unresolved" rows were the fold, not a gap (D-2)

Report: [`audit-gamescript-2026-12-06.md`](audit-gamescript-2026-12-06.md). Plan §4 item 1.3.

| id  | severity          | subsystem                | port location                                                              | oracle cite                                          | finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | status                                                                                                                                                      |
| --- | ----------------- | ------------------------ | -------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-2 | low (measurement) | measurement / GameScript | `scripts/port-resolve.mjs` `FOLDED`, `scripts/port-depth.mjs` `censusFile` | `core/GameScript/GameScript.cpp:1383–1664,1666–1734` | The census reported 14 `GameScript.cpp` functions as "unresolved (no JS body)": `SetupTriggers/Actions/Objects/OverrideTriggers/OverrideActions/SavedTriggers`, `LoadActionFlags`, `InitializeObjectIDS`/`InitializeDialogObjectIDS`, `FindIdentifier`, `CheckSynonym`, `CheckDeadException`, `CleanupIEScript`, `printFunction`×2. Reading each span against `ScriptTables.js` shows every one is implemented — most as one generic factory (`createOpcodeTable`/`applyOverrides`/`applyFlags`/`readObjectLayouts`), some inline with cites — except `printFunction` (formatting helper) and `CleanupIEScript` (no process-global table to free). The rows were unresolved because the port's consolidation has no per-name function for the relocation layer to find. Recorded as `FOLDED` entries naming each factory (r1773); unresolved drops 14 → 2, then → 0 once `printFunction` landed in the same round. | fixed r1773 — diagnostics pinned in `script-tables.test.js` (`printFunction` truncation, collision/synonym/couldn't-assign text, override-with-no-link log) |

## 2026-12-06 · r1770 — Actor flag slice (1 row, closed)

Report: [`audit-actor-flags-2026-12-06.md`](audit-actor-flags-2026-12-06.md). Ten census flags on
`Actor.cpp` read and closed: nine were explained (PST branches present, the ctor's GameType guard is
boot wiring, `InitActorTables`' feature reads live where they are consumed, two upstream TODOs, one
split function) and one was a real gap — the pathfinder debug traces — now ported and pinned. The row
is in [`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1770--actor-flag-slice--the-pathfinder-traces-1-row).

## 2026-12-06 · r1769 — Inventory equip/slot slice (3 rows, all closed)

Report: [`audit-inventory-equip-2026-12-06.md`](audit-inventory-equip-2026-12-06.md). Three rows: one
recorded port addition (the upstream-declared, never-defined `Inventory::GetRangedSlot`), one
cite-hygiene fix, and one **disproven** engine finding (the census's `STUB` on `getWeaponSlot` was an
overload pairing artifact; the tool now reports `OVERLOAD`). All three are in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1769--inventory-equipslot-slice-3-rows-all-closed).
The slot cluster's laws themselves were verified clean — see the report's §1 table.

## 2026-12-06 · parity wave 16 — six-auditor 1:1 re-verification (48 rows, all closed)

Report: [`audit-parity-wave16-2026-12-06.md`](audit-parity-wave16-2026-12-06.md). Three rows closed in r1764
(archived as `LB-01`/`LB-02`); the other 45 closed in r1766 and moved verbatim, with their status, to
[`found-issues-archive.md`](found-issues-archive.md).

## 2026-12-06 · r1762 — live report: runs of letters missing from the web host's text

Two rows (AT-01, AT-02) found by reproducing an owner screenshot in Chromium and bisecting the
glyph-atlas upload path; **both fixed in r1762** and moved to
[`found-issues-archive.md`](found-issues-archive.md#2026-12-06--r1762--live-report-runs-of-letters-missing-from-the-web-hosts-text).
Font _selection_ on the web (TTF for `FLAGS=0` rows, BAM elsewhere) was checked against
`ResourceManager.cpp:194–213` and is upstream's own order — recorded there as verified-clean.

## 2026-12-06 · code review wave 15 — 39 rows (verification-only)

Report: [`audit-code-review-wave15-2026-12-06.md`](audit-code-review-wave15-2026-12-06.md) with six
per-slice reports in [`audit-code-review-wave15-2026-12-06/`](audit-code-review-wave15-2026-12-06/).
**All 39 rows closed** — r1759b (W15-04, W15-39), r1760 (W15-01–03, W15-38), r1761 (W15-05, W15-06)
and r1763 (the other 31: 30 fixed, W15-17 closed as a PST:EE known issue in
[`known-issues.md`](known-issues.md)). Every row is in
[`found-issues-archive.md`](found-issues-archive.md) with its pin.

## 2026-12-05 · parity wave 14 — six-auditor 1:1 re-verification (61 rows, verification-only)

Report: [`audit-parity-wave14-2026-12-05.md`](audit-parity-wave14-2026-12-05.md) with six per-slice
reports in [`audit-parity-wave14-2026-12-05/`](audit-parity-wave14-2026-12-05/). Six parallel
auditors on disjoint scopes, scoped against wave 13's own blind spots (Actor deep read, spine,
map/persistence, effects/rules, GUI/render, script layer + GUIScripts), oracle
`_blobs_/gemrb-master/gemrb/` @ `cf82209`. Batches landed: **B1 (dead DI wiring) and B2 (the Python surface) in r1749, B3 (the two
gameplay P2s) in r1750, B4 (the rule-21/12 debt) in r1751, B5 (the ARE writer) in r1752 and the V9.1/PST half in r1753, B6 (the stale-cite/deviation drain) in r1754 and the font/GameControl/GUI half in r1755**; **no rows remain open** — the wave-14 ledger is drained, batch order in the report's §10.

Headline: **61 findings — 0 P0 · 0 P1 · 9 P2 · 52 P3**; **61 closed** (batches B1+B2 in r1749, B3 in r1750, B4 in r1751, B5 in r1752–r1753, B6 in r1754–r1755, B8 in r1756–r1757, the closure pin pass in r1758); 59 fixed, 2 disproven; kinds `BUG` 20 · `STALE` 18 · `TEST-GAP` 6
· `DEVIATION-UNDOCUMENTED` 6 · `MISSING-FEATURE` 5 · `SILENT-FAILURE` 3 · `LOOP-OOM` 3 · `GAP` 1 ·
`HOST-LEAK` 1. The machinery is complete (132/132 `core/*.cpp` homed, 46/47 plugin dirs, 98.2 %
method names outside the link tables, 426/629/139/14 script names exact, 375/113/25 opcodes bound);
the dominant class this wave is **wiring** — a correct law handed to a provider that does not exist.
Wave-13 fix audit: **91 rows re-checked, 84 correct, 5 present-but-wrong/overstated, 9 pins too
weak**. Gate: `npm test` 5991 passed / 0 failed / 211 skipped, 17 309 cites clean, purity 0/0.

| #   | Sev | Port | What (oracle) | Status |
| --- | --- | ---- | ------------- | ------ |

**Verified clean this pass (do not re-audit blindly):** `Actor`'s whole stat/get/set/clamp family,
`NewStat`/`NewBase`, `Damage`, `ModifyDamage`/`HandleDamageTypeMods`, `GetDefense`, `GetToHit`,
`GetSavingThrow`, `LuckyRoll`, `InitRound`, `BAB2APR`, `AddExperience`, `Die`, `GetHit`,
`UpdateActorState`, the 256-entry `maximum_values` table and all 51 live `post_change_functions`
(S1); the `Main`→`GSUpdate`→`GlobalTimer`→`Game::UpdateScripts` loop, `Timer`, `GFFlags`, `RNG`,
`Cache`/`LRUCache`, `NullSound`, `addGameOverrides`, `ResourceManager` (S2); the whole pathfinder
stack + `Map::Update*` order + the ARE V1.0 writer + WED/TIS/WMP/GAM readers (S3); 375/113/25
opcode registrations with no ignored argument over 462 pairs, 35 handler bodies, `Projectile`'s
travel/explosion machine, `StorePricing`/`StoreSession`, `Inventory.addSlotItem` (S4);
`GameControl`'s input law, `CharAnimations`' animation/z-order/paperdoll laws, `Font`'s atlas and
render, `WindowManager`'s draw order, `Orientation`/`Geometry`/`KeyMap` (S5); 426/629/139/14 script
names with zero missing and zero flag mismatches, `Dialog`/`Journal`/`DisplayMessage`,
`GUISTORE`'s store-button table and price chain (S6).

## 2026-12-05 · r1710 — live-log triage (AR0602): verified-clean lines

Three console lines from a live AR0602 session. The `TryUnlock` ERROR was a real defect and its
two related fixes are rows R1–R3 in the [archive](found-issues-archive.md). The other two lines
are **not** defects and are recorded here so a later round does not re-dig them:

- `warning [resource:ResourceManager] Couldn't find 'ERROR02'... Tried ERROR02.wav` — data-true.
  `dialog.tlk` strref 16485 ("This door is locked.") carries sound `ERROR02`; BG2:EE ships audio
  for only `ERROR01` and `ERROR10` (`strings chitin.key | grep ^ERROR`, 2026-12-05).
  `TLKImporter.cpp:401–415` plays an entry's sound when the caller asks for `SOUND`, so upstream's
  `ResourceManager` logs the same line and plays nothing. Details in
  [`known-issues.md`](known-issues.md).
- `message [script:GameScript] nidspecial9() Sender: None` (now `Action: 78 nidspecial9()` /
  `Sender: None`) — data-true trace: `action.ids` row 78 is literally lower-case `nidspecial9()`
  in BG2:EE, `NIDSpecial9` is the ported `ToggleDoor` override (`Actions.cpp`), and "None" is the
  sender's CRE script name. The trace fires because `DebugMode.ACTIONS` is on (host debug mode).

## 2026-12-05 · parity wave 13 — six-auditor 1:1 verification sweep (97 rows, verification-only)

Report: [`audit-parity-2026-12-05.md`](audit-parity-2026-12-05.md) with six per-slice reports in
[`audit-parity-2026-12-05/`](audit-parity-2026-12-05/). Six parallel auditors on disjoint
directory scopes (spine/platform, game/map/persistence, scriptable entities, effects/rules/items,
GUI/render, script layer + GUIScripts), oracle `_blobs_/gemrb-master/gemrb/` @ `cf82209`.
**No fix landed in the audit wave** — the rows were written `open`; batch order is in the report's
§8. **All 97 are now fixed and archived** (the P0 and the three P1s first, then the P2/P3 batches
through r1746); each row sits verbatim in
[`found-issues-archive.md`](found-issues-archive.md) with its fix, pinning test and commit. Nothing
of this wave stays open here.
Gate at the time of audit: `npm test` 5828 passed / 0 failed / 211 skipped, cites clean,
purity clean.

Headline: the machinery is essentially complete (132/132 `core/*.cpp` have a JS home, 98.0 %
method-name coverage outside the three link-table files, 629/426/139/14 script names exact); the
largest defect family is truthfulness (`STALE` 32 + `DEVIATION-UNDOCUMENTED` 14 = 47 % of rows).
One P0: S3-01.

| #   | Sev | Port | What (oracle) | Status |
| --- | --- | ---- | ------------- | ------ |

**Verified clean this pass (do not re-audit blindly):** `Interface` construction/source ordering and
the whole stream/string/KEY/BIF surface (S1); `Game::UpdateScripts`/`AdvanceTime`/`DelMap`,
`Map::UpdateScripts`, travel/entrance, the spawn + rest-interrupt law, and the GAM/SAV/WMP/WED/TIS/
PVRZ/ARE byte layouts (S2); `Scriptable.h`'s `SF/TRAP/IF/CT/SCR` blocks bit-for-bit, `Movable`,
`Door`, `Container`, `InfoPoint`, `Highlightable`, `CombatInfo`, `PCStatStruct`, `DialogHandler`,
`Journal`, `DLGImporter`, and `Actor`'s stat/damage core (S3); 513/513 opcode names + flags,
247/247 `opcode_params`, 301/301 vendored unhardcoded + 16/16 override files byte-identical (S4);
`WindowManager`/`EventMgr`/`View`/`Window`/`Font` metrics/`CHUImporter`/`BAMImporter` (S5); the
629-action / 426-trigger / 139-selector / 14-IDS name tables with zero missing names and zero flag
mismatches, plus `GSUtils`, `Matching`, `Targets`, `ParseBCS`, `ParseText`, `ScriptEngine` (S6).

## 2026-12-04 · r1708 — whole-engine validation pass (wave 12)

Report: [`audit-engine-validation-2026-12-04.md`](audit-engine-validation-2026-12-04.md).
Never-audited files read function-by-function (Targets, DialogLinks, BucketPriorityQueue,
opcode_params, ScriptEngine, GUICG2/4/22, SDLAudio; Matching re-read) plus whole-engine
censuses (stub seams vs `boot.js`, silent `catch`, unbounded loops, RNG/clock bypass,
purity, stale cites, method names). Rows 91–95 are
archived with their pins (`r1708-validation-pins.test.js`, `hud-entergame.test.js`), and
open rows 7, 8, 12 and 13 of the 2026-12-02 CHU audit were closed alongside. Owner decision D-1 (the StringSize
kerning deviation) was resolved toward 1:1 in the second pass.

Second pass (same round): rows 11 and 96 are closed, D-1 is resolved toward 1:1 (the kerning
deviation retired), and rows 97–106 record the new findings, all fixed and archived. Row 15
is narrowed (the 640×480 window is the authored loading screen).

Verified clean this pass (do not re-audit blindly): `GameScript/Targets.js`,
`GameScript/Matching.js`, `GameScript/DialogLinks.js`, `BucketPriorityQueue.js`,
`includes/opcode_params.js` (174/174 constants by script), the `ScriptEngine.js` registry,
`GUICG2.js`, `GUICG22.js`, `GUICG4.js` (BG2 path), `plugins/SDLAudio/SDLAudio.js`; the
15 stub keys `boot.js` never names are wired elsewhere, redundant, or PST/IWD-only.

## 2026-12-03 · r1707 — behavioural-gap sweep: Inventory / GameData+Game / Map+Scriptable

Three read-only slices compared the oracle function-by-function (every branch, constant and DI
seam) for the three largest "partial" subsystems. The method census had already proved the
manifest percentages stale (1073/1073 upstream method names present), so the findings are all
behavioural depth — twelve of them seams that silently answered nothing. Report:
[`audit-gaps-2026-12-03.md`](audit-gaps-2026-12-03.md); all 18 rows are archived with their fix
status and pins at
[`found-issues-archive.md`](found-issues-archive.md#2026-12-03--r1707--behavioural-gap-sweep-inventory-gamedatagame-mapscriptablemovable).

**Nothing from this sweep is open**: 15 fixed with pins in
`r1707-gap-audit-pins.test.js`, one deviation re-affirmed and documented (MAP-3, the dead-script
slot), one recorded deviation made unconditional (MAP-4 / W-4), and one doc-vs-constant
truthfulness fix (GD-5).

## 2026-12-03 · r1704–r1705 — the last prose claim and the audio chunk geometry

Both rows from this tail are closed; see [`found-issues-archive.md`](found-issues-archive.md)
rows 35 and 36. With them, every P2 finding of the 2026-12-03 sweep is fixed, disproven on
evidence, or a recorded deviation at a platform seam.

| #   | Sev | Port                                         | Oracle                    | What                                                                                                                                                             | Status      |
| --- | --- | -------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- |
| 35  | P2  | `plugins/TISImporter/TISImporter.js:106–108` | `TISImporter.cpp:112–121` | `pvrzName`'s doc claimed the night marker is kept; upstream's `{:.4}` truncates it away. Comment corrected.                                                      | fixed r1704 |
| 36  | P2  | `plugins/WAVReader/WAVReader.js:169–186`     | `WAVReader.cpp:79–110`    | The channel split reads 4096 **bytes** per chunk (`channelSplitFrames(is16bit)`), matching upstream at both bit depths instead of sizing the scratch in samples. | fixed r1705 |

## 2026-12-03 · Full engine quality / sanity / compatibility sweep — **closed in r1702**

Full report: [`audit-engine-quality-2026-12-03.md`](audit-engine-quality-2026-12-03.md).
All 28 P0/P1 rows are archived in
[`found-issues-archive.md`](found-issues-archive.md#2026-12-03--full-engine-quality--sanity--compatibility-sweep-6-slices-all-open)
with their fix status and the test that pins each one. **Nothing from this sweep is open**
(r1702 fixed rows 1–15 and 18–28; r1703 closed row 16 and the bug-shaped P2s; r1705 closed the
bounds/wrong-branch P2s down to row 51):

| #   | Sev | Where                   | What                                                                                                    | Status                |
| --- | --- | ----------------------- | ------------------------------------------------------------------------------------------------------- | --------------------- |
| 16  | P1  | every source comment    | stale `File.cpp:NNNN` cites — closed by the `npm run check:cites` gate (16 166 cites verified, 0 stale) | fixed r1703           |
| 17  | P1  | `GUIScripts/GUIJRNL.js` | the port restores the remembered journal section where upstream always reopens on Quests                | deviation, documented |
| —   | P2  | report's P2 section     | all 46 notes are archive rows 29–51: fixed, disproven on evidence, or a recorded deviation at a seam    | closed (rows 29–51)   |

## 2026-12-02 · CHU window audit (all 476 BG2:EE window records: logic, parity, look)

Full report: [`audit-chu-windows-look-2026-12-02.md`](audit-chu-windows-look-2026-12-02.md).
Method: every authored CHU window record of the ship install rendered through the
port's own import+draw path and swept with input (`npm run chu:gallery` /
`npm run chu:interact`, see [`chu-window-audit-harness.md`](chu-window-audit-harness.md)).
Baseline: 476/476 records, 4 449/4 449 controls, 0 exceptions.
Round 1700 fixed rows 1–6 and 10. The scripted follow-up also fixed the
records dialogs, missing map resources, the overlapping journal captions and
wrong-pack store dialogs. See the [decision and test references](archive/decisions-2026-11-30-to-12-03.md#2026-12-02--stock-chu-windows-use-campaign-data-and-real-input).

**Re-verification (same day, after the live pass).** Rows 1–6 and 10 are re-checked
against the code and archived; row 2 gained a pin (`gui-store-rent.test.js`) and row
10's last invented literal — the loot button's "Quick loot" tooltip, which upstream
never sets (`ActionsWindow.py:1322–1325`) — is deleted and pinned by
`gui-hud.test.js`. Row 13's symptom is **disproven**: `tools/chu-live.mjs` built its
caster with `classId 5`, a BARD on BG2:EE (`CLASS.IDS`: 1 MAGE, 2 FIGHTER, 3 CLERIC,
…), and the shipped `clsskill.2da` gives a bard no priest book (`DRUIDSPELL` and
`CLERICSPELL` are both `*`), so the priest window was legitimately `Disabled`; with
`classId 3` the level tabs work. The fixture is fixed (the priest panel now reports 7
changed clicks, not 0) and the trap itself is pinned by `chu-classskill-gate.test.js`.
Row 14 is disproven as parity. Rows 7, 8, 11, 12, 13 and 15 were closed by the 2026-12-04 validation pass and moved to the archive under its r1708 heading.

| #   | Sev | Port | Oracle | Finding | Status |
| --- | --- | ---- | ------ | ------- | ------ |

| 14 | P3 | `GUIScripts/GUIPR.js` memorised-slot block | `GUIPR.py:52–68` | **Disproven (parity).** The twelve memorised slots move to `y = 644` on BG2:EE and the `Memorized` label keeps its authored mid-page position in `GUIPR.CHU`; upstream relocates only the buttons and never touches the label, so GemRB draws the same stray label on this data. Data authoring, not a port divergence. | disproven |
Verified clean, or data facts rather than bugs (do not re-audit blindly):

- **Composition and control draw are 1:1** — op-traced `DrawWindows` order (game
  window → back-to-front list with the occlusion cull → HUD push → modal
  shadow/frame → cursor → tooltip), frame-edge margins, 4 241/4 241 controls at
  their authored rects in authored z-order, button state→frame and the `(2,2)`
  pushOffset, TextArea/ScrollView reveal and exact content clipping, and
  1 181/1 181 text controls resolving their authored `fonts.2da` row.
- **`ScrollView: Unable to add scrollbars: missing default scrollbar template`**
  fires once per record for `WindowManager`'s borderless game window
  (`WindowManager.js:107` / `WindowManager.cpp:57–59`) — benign; all 350 authored
  TextAreas have a live vscroll.
- **`STON08*`/`STON10*` frame art does not exist in BG2:EE** (only the `STONE*`
  item-icon BAMs), so the ornate frame never draws in GemRB either; `WindowManager`'s
  rule-12 warning is the correct behaviour, not a bug.
- **55 records name an absent backdrop MOS and ~120 controls an absent BAM**
  (verified against `chitin.key`; the EE-era art resolves fine), and 6 TLK strrefs
  (1212–1217) are absent from the shipped `dialog.tlk` — missing game data.
- **Packs/records no script opens, in GemRB either**: `GUIBASE`, `GUICONN`,
  `GUIDLC`, `GUIHELP`, `WORLD`, `GUIPARTY`, `GUIW16`, `GUIW20`, `GUIMP` (BG1-only),
  `GUIMAP` 0/1/3/4, `GUISTORE` 0/1/15, `GUISAVE:3`, `GUIW10/12/13` win 32/33/34,
  `GUIMOVIE:2` (absent in BG2:EE — upstream's Options "Movies" button targets it
  too).
- **CHU-01 (previous audit: pregame options had no `getOption`/`setOption`/
  `saveConfig`) does not reproduce on HEAD** — `boot.js:5002–5004` supplies all
  three with a real fallback, pinned by `gui-options.test.js:484`. Not re-verified
  through live pregame clicks.

## 2026-12-02 · BG2:EE portrait pane (hp text, AI button art)

Live check: the authored pane (`GUIW10` window 1, the pack the EE ladder picks at
1024×768) rendered by the real host, compared against the owner's BG2:EE capture.

| #   | Sev | Port                                          | Oracle                                               | Finding                                                                                                                                                                                                                                                                                                                  | Status                                    |
| --- | --- | --------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- |
| 1   | P2  | `GUIScripts/PortraitWindow.js` (AI bind)      | `PortraitWindow.py:271–277`                          | The AI button drew a 35×54 classic `GUIBTACT` cycle 0 frame 46 inside the EE 71×48 authored frame — visibly garbled — because GemRB's `SetSprites('GUIBTACT', …)` is its fix for the _classic_ CHU's unusable AI control, while `GUIW10` control 6 already authors `GUILS10` cycle 10 (frames 0–3, the EE padlock icon). | fixed r1700 — pinned by `gui-hud.test.js` |
| 2   | P2  | `GUIScripts/PortraitWindow.js` (`addHPLabel`) | `PortraitWindow.py:210–215,231–237,77–81` (IWD only) | Every BG2:EE portrait shows `hp/maxhp` in the health-band colour at the top-left inset; the port showed no number at all because upstream creates `AddHPLabel` for IWD1/IWD2 only, and EE's `fonts.2da` has no `NUMFONT` row (the port's EE label uses the standard UI font and a one-line-tall frame).                  | fixed r1700 — pinned by `gui-hud.test.js` |

## 2026-12-02 · Portrait pane: the green selection frame lit only the first PC

Owner report: with three party members selected (three ground circles on the map) only
the first portrait carried the green frame.

| #   | Sev | Port                                        | Oracle                      | Finding                                                                                                                                                                                                                                                                                                                                                    | Status                                                                                      |
| --- | --- | ------------------------------------------- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| 1   | P2  | `GUIScripts/PortraitWindow.js` (border law) | `PortraitWindow.py:386–391` | `EnablePortrait` asks `GemRB.GameIsPCSelected(pcID)` — every selected PC — unless a top window's `SelectionChangeHandler` owns the selection, in which case only `GameGetSelectedPCSingle()` is framed. The port keyed the frame on the single selection alone, and that value is non-null whenever one PC is selected, so only the first portrait lit up. | fixed r1701 — `gui-hud.test.js` pins both branches (multi-select frames, handler narrowing) |

## 2026-12-02 · Post-r1698 owner report: spell and fight sounds silent

Owner report: after the SDL_mixer switch, music and character voice lines play but
spell effects and combat sounds are missing. Investigated and fixed in r1699 — the
sound data was never the problem (a census of the install's 17 877 `.wav` resources
found Ogg 1ch/22050, RIFF PCM and ACM, all decodable; only 11 files are genuinely
silent). The engine's screen size was read from the host's partial config as 0×0,
which zeroed `ConfigPresetByChannel`'s mute distance and made every SPATIAL sound
fully attenuated, while streamed music and the non-spatial dialog/GUI presets played.
Row A14 is in [the archive](found-issues-archive.md); the law is pinned by
`r1699-audio-spatial-screen-size.test.js`.

Opened from the same pass, not fixed: the GameControl's region is built from the same
config pair (`Interface.cpp:705`, `boot.js` `startGameControl(..., config.Width ?? 0,
config.Height ?? 0)`), so a boot without `Width`/`Height` still gets a 0×0 frame. Input
does not depend on it today (the host calls `onMouseDown`/`onMouseUp` directly, bypassing
`View::hitTest`), so enlarging it to the screen is an input-path change that needs its own
audit, not a silent edit alongside an audio fix.

## 2026-12-02 · Platform shim audit (audio, filesystem, time)

The [platform shim audit](audit-platform-shims-2026-12-02.md) found 16 issues (A1–A10, F1–F6), all fixed in r1698. The rows are in the archive. Open from the same pass: none. Verified clean: the time seams (one clock), the node filesystem adapter, VFS path resolution, `FileStream.seek` bounds, and the save-overlay write seams.

## 2026-12-02 · SDL proxy audit

The [SDL proxy audit](audit-sdl-proxy-2026-12-02.md) found 14 issues over two rounds (S1–S14), all fixed the same day. The rows are in the archive. Verified clean: event queue, wheel accumulation, render state rules, window grab, and window events.

## 2026-12-02 · CHU verification

All 35 installed BG2:EE packs parsed under the stricter record validation. The [CHU audit](audit-chu-bg2ee-2026-12-02.md) contains the detailed census and fix status. Closed findings moved to the archive.

## r1694e (2026-12-03, the enter-game attach: root cause of the GameControl event gates)

| #   | Sev | Port                                                                          | Oracle                                                      | Finding                                                                                                                                         | Status |
| --- | --- | ----------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | P1  | `core/Interface.js` (no attach), `core/GUI/GameControl.js:653,1640,1701,2818` | `Interface.cpp:878–882`, `GameControl.cpp:436,689,735,1672` | The port created the GameControl (`StartGameControl`) but never ran the enter-game attach, so `gc.window` stayed null forever. Because `!window |        | window->IsDisabled() |     | (Flags() & IgnoreEvents)`therefore always refused every event, the port had substituted a host-invented`services.ignoreEvents = () => inDialog() |     | cutscene`— the same answer the control's own`IgnoreEvents` flag already gives (`SetDialogueFlags`:2786,`SetCutSceneMode`:2706), but not upstream's expression and blind to the *window's* disabled state (a top window open). Now`attachGameControl()`ports`AddSubviewInFrontOfView(gc) / SetDisabled(false) / SetVisible(true) / Focus()`and`runEnterGame` calls it after the host's map entry; all four gates read the upstream expression and the seam is deleted. | fixed r1694e, pinned by `r1694-truthfulness-highs.test.js` (attach + gate), `r1678-reveal-details.test.js` (refusals: detached / disabled window), `gamecontrol-input.test.js`, `gui-spellbar.test.js` (real EE: ESC reset now needs a live game window) |

## r1693c (2026-12-03, wave-11 P2 drain — 6 fixed, 2 disproven, 4 still open)

Continuing down the wave-11 report's `P2 / still open` list, each row re-read
against the oracle before touching it:

| #   | Sev | Port                                                             | Oracle                       | Finding                                                                                                                                                                                                                                                                         | Status                                     |
| --- | --- | ---------------------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 1   | P2  | `core/Item.js:352`                                               | `Item.cpp:42–101`            | the default `makeQueue` was an add-only plain object (no `setOwner`/`checkImmunity`/`addAllEffects`), the twin of the `Spell.defaultQueue` defect fixed in r1686; now a real `EffectQueue` via `EffectQueueFactory.js`                                                          | fixed, `item.test.js`                      |
| 2   | P2  | `plugins/GAMImporter/GAMImporter.js:884–905`                     | `GAMImporter.cpp:262–288`    | the bestiary was read from the cursor the previous section left (familiars+400 for BG2, the maze end for PST) instead of `FamiliarsOffset` (PST) / `+72` (others) — a BeastsINI game lost it entirely. Upstream's own 4-byte read/write disagreement is reproduced with a FIXME | fixed, `gam.test.js`                       |
| 3   | P2  | `plugins/AREImporter/AREFormat.js:204–214`                       | `AREImporter.cpp:355–357`    | PST's extra `AUTOMAP_INI` header dword was never skipped, so every offset after the rest header shifted by four                                                                                                                                                                 | fixed, `are-writer.test.js`                |
| 4   | P2  | `plugins/AREImporter/AREFormat.js:157–164`, `AREImporter.js:208` | `AREImporter.cpp:301–320`    | V9.1 `OrigAreaDifficulty` was discarded ("phase C"), so `AreaDifficulty` was always 0 and neither `AreaCheck` nor `IniSpawn.2da`'s difficulty switch saw the area's tiers                                                                                                       | fixed, `are-writer.test.js`                |
| 5   | P2  | `core/DualClass.js:196`                                          | `DualClass.py:229`           | new THAC0 read by class _name_ column `"1"` instead of `GetValue(NewClassId-1, 0)`                                                                                                                                                                                              | fixed, `r1689-wave10-effects-tail.test.js` |
| 6   | P2  | `plugins/TLKImporter/TLKImporter.js:229`                         | `TLKImporter.cpp:83,426–431` | `hasAltTLK` read a `tlk` object the importer never holds; now its own `language`, fed from `parseTlk`'s header word through boot (`stringCache.getLanguage()`)                                                                                                                  | fixed, `r1690-wave10-plugins.test.js`      |
| 7   | P2  | `packages/platform-node/src/filesystem.js:203`                   | `VFS.cpp:439–456`            | `EEXIST` returned `statSync().isDirectory()`; upstream returns true on EEXIST unconditionally. Now faithful, with a rule-12 warning for the odd shape                                                                                                                           | fixed                                      |
| 8   | P2  | `scripts/mem-watchdog.mjs:107`                                   | —                            | the kill predicate matched the checkout by substring; now a per-argv path-prefix test, exported and pinned                                                                                                                                                                      | fixed, `mem-watchdog.test.js`              |
| 9   | P2  | `core/GUI/GameControl.js:635`                                    | `GameControl.cpp:1288`       | cursor index used `& IE_CURSOR_MASK` where upstream uses `& ~IE_CURSOR_GRAY`                                                                                                                                                                                                    | fixed                                      |
| 10  | —   | `plugins/WAVReader/WAVReader.js`                                 | `WAVReader.cpp:57–110`       | **disproven**: the 8-bit conversion and bytes-vs-samples accounting match the oracle after r1690 W10-PLG-4                                                                                                                                                                      | disproven                                  |
| 11  | —   | `core/DualClass.js:126`                                          | `DualClass.py:429`           | **disproven**: the base-stat gate mirrors `GUICommon.CanDual`; the modified-stat gate is `GUIScripts/DualClass.js canDualInto`, which already reads `pc.getStat`                                                                                                                | disproven                                  |

## r1694b (2026-12-03, wave-11 follow-up: the suite ran and four rows fell out)

The wave-11 fixes were checked with the full gate; four pins/rows surfaced:

| #   | Sev | Port                             | Oracle                                                          | Finding                                                                                                                                                                                                                                                                                                                                       | Status                                                                                                                                                                              |
| --- | --- | -------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | P1  | `GUIScripts/LevelUp.js:242`      | `LevelUp.py:79–80`, `Button.cpp:690–711`, `Control.cpp:326–333` | `DoneButton.MakeEscape()` was missing, so ESC hit `Window::OnKeyPress`'s `Close()` (`Window.cpp:681–683`) and could close Level Up mid-upgrade — the exact "we don't stack upgrades" case. Added; ESC now runs Done (one hotkey slot replaces MakeDefault's RETURN, which still activates the focused control through `Control::OnKeyPress`). | fixed r1694, pinned by `gui-levelup.test.js` (real EE) and `r1694-truthfulness-highs.test.js` (synthetic)                                                                           |
| 2   | P1  | `GUIScripts/GUISTORE.js:565–575` | `GUISTORE.py:1658,1687–1689`                                    | An ineligible stock/inventory row used `IE_GUI_BUTTON_LOCKED`, which `Button::OnPress` does **not** block, so a greyed row was still clickable; upstream starts `state = IE_GUI_BUTTON_DISABLED` and only SHOP_SELECT/STEAL/BUY promote it. Now `ButtonState.DISABLED`.                                                                       | fixed r1694, pinned by `r1666-wave10-guis2-1-bag.test.js` (its `isValidStoreItem: () => 1` fixture had been relying on `1 & F.Sell == 0`, i.e. on the disabled row being pressable) |
| 3   | P1  | `core/Game.js:1245–1262`         | `Game.cpp:2197–2224`                                            | `GetGlobalTint` read a `getHour` off the services bag that never carried one, so `?? 0` pinned every outdoor/daynight area to the NIGHT tint; now `this.time.getHour(this.gameTime)`. Pin re-derived (hour 12 → null, 23 → `[0x80,0x80,0xe0,0x40]`, 21/3 → `[0xe0,0x80,0x80,0x40]`, indoor → null).                                           | fixed r1694, pinned by `game-tint.test.js`                                                                                                                                          |
| 4   | P2  | test harness                     | —                                                               | `assert.equal(manager.modalWindow(), null)` on a live `Window` makes node:test `util.inspect` the whole window/interface graph: **>2 GiB and ~60 s** inside `gui-levelup.test.js` before it could even report the failure (the mem guard killed the run). Compare scalars (`assert.ok(x === null, …)`) in engine-tree assertions.             | recorded in `lessons-learned.md`; the Level Up assertions converted                                                                                                                 |

## r1694 (2026-12-03, wave-11 six-verifier sweep — 7 P0 rows: 6 real + 1 disproven, 25 P1/MED fixed, ~24 P2 open)

Six verifier subagents (world, scriptable, effects, uicore, guisc, services) audited
their slices read-only against the oracle; the consolidated record is
[`audit-wave11-report.md`](audit-wave11-report.md) (raw per-slice reports in `grb-tmp/`,
gitignored). The six real P0 rows and 25 P1/P2 rows were fixed in this round and are
listed with their pinning tests in that report; the P2 rows that stay open are listed
there too (item `P2 / still open`).

**Disproven:** the truthfulness sweep's `Game.js:291` `getPC(onlyAlive)` row — upstream's
`--slot` sits outside the `IsAlive` test (`Game.cpp:229–236`), so the slot IS the array
index and the port already matched; the sweep misread it. Pinned by
`r1694-truthfulness-highs.test.js` so it is not "fixed" into a divergence later.

**Pins:** `packages/engine/test/r1694-truthfulness-highs.test.js` (10 tests: the six P0
laws + the disproven `getPC` row). Four existing pins encoded the _old_ (wrong) law and
were re-derived: `gamecontrol-core-seams.test.js` (string → `ControllerButton`),
`r1604-actor-scriptcheck-feedback.test.js` (`{type: 0}` → `{Type: ST_ACTOR}`),
`r1618-game-logic-fixes.test.js` (the defender spoke `WeaponIneffective`; upstream the
attacker), `interface-scroll-cursor.test.js` and `gui-windowmanager.test.js`
(`uint8_t` wrap → cycle 7; a window without `AlphaChannel` is opaque).

## r1648 (2026-12-02, wave-10 full-project audit — 7 HIGH · 60 MED · 166 LOW · 16 INFO, all `open`)

First audit with **100 % file coverage as a deliverable** (527 source files / 188,737 lines,
every file carrying a coverage row) and the first to separate _what is wrong_ from _what was
read_. Full detail, per-area coverage tables, LOW/INFO rows and the disproven record live in
[`audit-wave10-report.md`](audit-wave10-report.md); raw verifier reports in `grb-tmp/`
(gitignored). Nothing was fixed in this wave (rule 20: the record first).

### HIGH (7) — all `fixed r1649` (see [`found-issues-archive.md`](found-issues-archive.md))

Every HIGH of this wave was closed in r1649 with a pinning test in
`packages/engine/test/r1648-wave10-highs.test.js` (13). The rows themselves moved
verbatim to the archive with their fix status.

### MED (60) — 60 fixed/disproven (r1649–r1685), none open

All sixty are fixed and moved to the archive: the r1649 seam batch, the r1650 uicore/services/world
batch, the r1651 effects/scriptable batch, r1652's guisc + gamescript batch, r1653's inventory batch, r1654's spell-row/level-up batch, r1655's clock/selection batch, r1656's shared-script seam/flags batch r1657's script-queue/map-notes batch r1658's save-and-quit batch r1659's options Load/Save/Quit batch r1660's per-game options branches r1661's save-window layout table r1662's dialogf.tlk seam r1663's difficulty-level svc seam and r1664's GemRB override mount (itemtype) r1665's from-ingame load path r1666's store container (bag) law r1667's reused FindPath search state and r1668's scheduler snapshot rules (one traversability builder), and r1685's `grb area` terrain chain (W10-WORLD-5).

LOW (166) and INFO (16) rows are listed per area in the wave-10 report
(§ "The 166 LOW findings, by area"); each row carries its fix status inline. **Counted r1693 (the
numbers now agree with the rows):** 130 fixed/disproven, **36 open** — `w10-guisc` 33, `w10-effects`
2 (`OPC-15` the `fx_*` handler names, `OPC-16` the optional-seam calls), and `w10-plugins` 1
(`PLG-3`, the ACM whole-sample `Int16Array`); the r1690 header claiming plugins was closed was
wrong and is corrected. `w10-world`, `w10-scriptable`, `w10-gamescript`, `w10-uicore`, `w10-items`
and `w10-services` read 0 open. INFO (16) untouched. Cross-cutting themes and the proposed fix
order are in the report's last two sections.

## r1632 (2026-12-01, wave-9 HIGH/MED sweep + ledger & hygiene rows) — pins in `packages/engine/test/r1632-wave9-highs.test.js` (10) and `r1632-untested-sources.test.js` (6)

Everything below was fixed or disproven in this round; the wave-9 section keeps the
rows with their updated status.

- **w9-GUISC-28 (HIGH) fixed r1632** — `resolveGUIScriptFunction` now falls back to a
  per-module case-insensitive export index (WeakMap, so nothing is retained past the
  module's own lifetime), so `MenuWindow.AIPress` → `aiPress` and
  `GUICommon.GetGUISpellButtonCount` → `getGUISpellButtonCount` resolve; exact and
  lowerFirst still win, an ambiguous case-pair resolves to nothing.
- **w9-UI-2 (HIGH) fixed r1632** — `runKeymapFunction`'s hard-coded 5-row list is gone:
  after the engine-owned rows (save/load boundary, `CommonWindow`, `MessageWindow`)
  and the interim host projection, every row goes through the script registry
  (`KeyMap.cpp:125–126`), a throwing handler is logged and the key still counts as
  consumed (RunPyFunction prints and continues), and `runGUIScript` now hands the
  full `GemRB` facade (`guiScriptSvc()`), not the narrower dialog slice — that is why
  `GUICommonWindows.ToggleAlwaysRun` (a previously dead keymap row) now actually
  flips `GameControl.AlwaysRun`.
- **w9-UI-1 / w9-GUISC-5 residual (HIGH) disproven for the BG2:EE target** — the last
  two unresolved `runGUI` pairs are upstream no-ops: `Maze.CreateMaze` exists only in
  `GUIScripts/pst/Maze.py` (BG2/EE have no `Maze` module, so upstream's
  `PyImport_ImportModule("Maze")` also fails), and `GUICommonWindows.OpenIdentifyWindow`
  is upstream's own `// FIXME: Implement this.` with no Python definition
  (Interface.cpp:768–772). Both keep the logged refusal.
- **w9-GUISC-2 (HIGH→MED) fixed r1632** — `GUIScripts/StartOpt.js`, `QuitGame.js` and
  `DemoEnd.js` ported from `GUIScripts/bg2/*.py` and registered; a probe confirms every
  `SetNextScript` target in the tree (34) now resolves. Main-menu Options reaches the
  GUIOPT 13 page (which needs the authored GUIOPT.CHU tree, see `known-issues.md`), and
  the credits/finale path can quit again. `Autodetect.py` is **not** ported on purpose:
  it is a config-time game-type detector (`GemRB.AddGameTypeHint` over the GamePath
  listing), which the host injects in this port; recorded in `decisions.md`.
- **w9-SCRIPTABLE-1 (HIGH) fixed r1632** — `Actor.svc().isInvisibleTo` defaulted to
  `() => false`; it is now the actor's own `isInvisibleTo(checker, flags)`
  (Actor.cpp:11482–11512), so `validTarget(GA_NO_HIDDEN)`, `getDefense`'s
  attacker-invisible DEX strip and self-invisible +4 AC, and
  `Matching::DoObjectChecks` all see invisibility/sanctuary/stealth. A non-actor
  Scriptable (no such method) reads as "not invisible", upstream's own answer.
- **w9-EFFECTS-1 (HIGH) fixed r1632** — `Spell.addCastingGlow` calls the seam with
  upstream's signature `PlayDirectional(Resource, SFXChannel::Casting, Pos,
Orientation)` (Spell.cpp:126–127) and boot installs it over `AudioPlayback`, so the
  cast sound plays and `caster.castingSound` is set.
- **w9-GAMESCRIPT-1 (HIGH) fixed r1632** — boot supplies `services.journalOptions`
  (`HasFeedback(FT_MISC)`, `core->GetString`, `DisplayMessage::GetStringReference`,
  `strings->GetStringBlock(...).Sound`) and `Journal.#notify` builds GemRB's own HTML
  markup ("\n[color=bcefbc]…[/color][p][color=ffd4a9]…[/color][/p]"), routes it through
  `DisplayMarkupString` (or `SetDisplayText` under ONSCREEN_TEXT) and plays the base
  string's sound (Game.cpp:1068–1098). The old `{type:"message", header, detail}`
  shape was a presentation stand-in and is gone.
- **w9-UI-4 (HIGH→MED) fixed for the store half r1632** — `runtime.setEventFlag` no
  longer diverts `EF_OPENSTORE` to the host subscription before setting the flag: the
  flag path is canonical and `HandleEvents` runs `GUISTORE.OpenStoreWindow`; the host's
  barter pane now observes that dispatch (`storeEvents.onOpen` fired from the runGUI
  seam). The `SelectionChanged`/`UpdateActionsWindow` `guiHooks` projections remain
  documented interim (they need the CHU windows the ported functions act on).
- **w9-SCRIPTABLE-8 (MED) fixed r1632** — `Highlightable.tryPickLock`/`tryDisarm` handed
  the **defsound macro names** (`DS_PICKLOCK`/`DS_PICKFAIL`/`DS_DISARMED`) to the
  resref-shaped `playSound` seam, so lock-pick, lock-pick-failure and disarm were
  silent plus a misleading missing-resource WARNING (Highlightable.cpp:198,202,306 are
  `PlayDefaultSound(id, SFXChannel::Hits)`). They now go through the shared `playDefSound`
  limb (ids 11/12/13 from `includes/defsounds.js`) and the pins assert the numeric id
  and the Hits channel.
- **w9-GAMESCRIPT-2 (MED, rule 21) fixed r1632** — `AddStoreItem`'s
  `while (int0Parameter--)` (Actions.cpp:7832) never terminates on a negative count and
  grew `store.items` until the process died; the port keeps the positive law and
  refuses a negative/non-integer count with a rule-12 ERROR (marked port addition —
  upstream has no bound here).
- **w9-SCRIPTABLE-5 (MED) fixed r1632** — `svc().realTime`/`svc().ticks` were frozen
  at 0, so the "fresh out of chargen" guard (Actor.cpp:2837–2840) was permanently true
  and a PC's HP re-gained its CON bonus on every delayed-HP refresh, while the
  immobile step reset (:2886) always read tick 0. Both now read `Game::RealTime` and
  `Game::Ticks` (Game derives from Scriptable, Scriptable.h:278) and are re-read per
  `svc()` call like `gameTime`.
- **MG-4 (MED) fixed r1632** — the missing-paperdoll WARNING now has a single owning
  site: `getPaperdollImages` logs `Log(WARNING,"GetPaperdollImage","BAM/PLT not found
for ref: {}", resref)` (CharAnimations.cpp:2991–2993) and `Button_SetPLT` no longer
  duplicates it.
- **L-7 (LOW) fixed r1632** — `scratch-textarea.js` removed from the repo root.
- **L-4 (MED) fixed for the engine + host r1632** — `GameData.statsSymbol`'s bare
  `catch` now names the failure once, boot's three `prefetchString(...).catch(()=>{})`
  log their rejection, `MainLogger.safeStringify` documents why it must stay silent
  (recursive logger), and `apps/game/main.js` + the web fs adapters log their swallowed
  rejections (localStorage probes, debug drawer state, shader choice, saved-folder
  reopen, cache directory unavailable, unreadable cache entry, HTTP directory listing
  failure, range-request fallback). Remaining platform catch blocks are lookup-miss
  paths whose `null` return IS the contract (a miss is not a failure) — recorded as
  accepted in `known-issues.md`.
- **L-5 (MED) fixed for the gameplay-relevant sources r1632** — new pins for
  `core/ServiceCache.js`, `core/Video/RgbaCanvas.js`, `core/VarFile.js`,
  `core/Audio/PlaybackConfig.js`, `GUIScripts/BGCommon.js`, `GUIScripts/ImportGame.js`.
  The rest of the untested list is comment-only placeholder headers
  (`includes/Predicates.js`, `RingBuffer.js`, `PythonConversions.js`, …) or media
  decoders with no ported body — recorded, not silently dropped.
- **L-6 (HIGH, ledger integrity) fixed r1632** — all 35 dangling `packages/core/*`
  targets/tests resolved (a record now points at its own mirror `.js`, or at the plugin
  that absorbed the old decoder; the stale `@grb/core` test paths are dropped with a
  note), 42 notes no longer cite the deleted packages, and the 159 target-less records
  carry the generated mirror target. Re-probe: 492 files, 0 dangling targets, 0
  notes citing `@grb/core`/`@grb/sim`. The "61 done entries at portPercent<100" and
  "101 done entries without a test" sub-claims do **not** reproduce on the current
  split ledger (verified entries: 4 without a test, 0 with portPercent<100) — recorded
  as a stale measurement from an older ledger revision, not a live defect.

## r1647 (2026-12-01, wave-7 residual sweep — the Actor rows finish closing) — pins in `packages/engine/test/r1647-wave7-residuals.test.js` (4)

The wave-7 Actor audit's twenty rows are now all resolved against the current code; this round
closed the three that were still live and re-verified the rest one by one.

- **wave-7 F8 (MEDIUM) fixed earlier, pinned r1647** — `svc()` froze `realTime`/`ticks` at 0, so
  the "fresh out of chargen" guard (`s.realTime < 1000`, Actor.cpp:2837–2840) stayed true forever
  and every delayed-HP refresh re-added the CON bonus. The cached layer now re-reads
  `game.realTime` / `game.Ticks` on each call (`Actor.js:2931–2932`, refreshed at `:2970–2971`) and
  injected services still win; pin asserts the second call sees the mutated game.
- **wave-7 F9 (LOW) fixed r1647** — the plot-critical `GUIWORLD:DeathWindowPlot` call sat right
  after `IF_JUSTDIED`, i.e. _before_ `~IF_IDLE`, gore, `GEN_DEAD`, the die trigger, kill XP,
  reputation and the EXTRACOUNT bookkeeping. Upstream has it at the tail, after EXTRACOUNT and
  immediately before `ImmediateEvent()` (Actor.cpp:5746–5754); the port now matches. Pinned
  structurally (the ordering needs a live actor + area + GUI engine, so the pin reads `die()`'s
  slice and asserts EXTRACOUNT → DeathWindowPlot → ImmediateEvent).
- **wave-7 F17 (INFO) fixed r1647** — the two EE concentration arms used `Math.floor(CON / 2)`
  where upstream's `int(Modified[IE_CON]) / 2` truncates toward zero (Actor.cpp:4172,4178); they
  differ on a drained (negative) CON. Pinned through `checkSpellDisruption` with a seeded RNG draw
  and a threshold built so floor and trunc answer differently.
- **wave-7 F15 / F16 (INFO) — accepted, not defects for BG2:EE** — `setMap` skipping
  `ApplyFeats`/`ApplyExtraSettings` (IWD2) and `modifyDamage` skipping the PST `spwi102` soak are
  both documented in place and belong to their future targets (IWD2:EE, PST:EE; AGENTS rule 15),
  not to a BG2:EE behaviour gap.
- **wave-7 F18 (INFO) — resolved by construction** — the hot-path `Actor.svc()` rebuild now goes
  through the memoised service cache (`core/ServiceCache.js`, one layer per instance, rebuilt only
  when the injected `services` object or a value inside it changes), which is exactly what the row
  asked for.

Re-verified clean this round (no code change needed): **F1** (`RefreshEffects` calls the actor's own
`getWisdomAC`/`getDexterityAC`, Actor.js:3665–3666), **F2** (`isInvisibleTo` seam is the real law,
consumed by `getDefense`/`validTarget`/matching), **F3** (Globals latches `third`/`pstflags`/`iwd2fx`
read the actor's own state), **F4** (`PCStats?.enableState`), **F5** (`updateAnimationID` /
`checkPuppet` seams default to the actor's law), **F6** (per-class `getTrapSaveBonus` loop instead
of a service stub), **F7** (`applyEffectCopy` goes through the one-effect queue), **F12**
(`ScriptableType.ST_ACTOR` constant, not `0`). Already fixed in their own rounds: F10/F19 **r1641**,
F11 **r1639**, F13 **r1640**, F14 and F20 **disproven r1640/r1641**. Wave-8 is likewise closed: V1/V3/
V4/V7 **r1629**, V2 **r1632**, V5 **disproven**, V6 **r1641**.

## r1646 (2026-12-01, ledger coverage — provenance is the enforceable row) — pin in `scripts/port-metadata.test.js` (5)

**L-8 (LOW) remeasured and fixed r1646** — the r1642 note claimed 118 engine modules had no
ledger row; remeasuring the way the ledger actually resolves a module (generated metadata block,
or a `splitTargets`/ledger `target`, or a hand-written provenance line) gave **23**, of which 14
named no upstream source in a machine-checkable form. Every engine module now opens with
`// GemRB port: <upstream>`, `// Upstream: <dir>` for the vendored tables, or
`// Port addition: no upstream counterpart — <why>` for the five JS-only seams (`boot.js`,
`ServiceCache.js`, `Resources/{contracts,memory-fs}.js`, `Video/RgbaCanvas.js`), and the new pin
fails on any module that states nothing. Detail in the r1642 section's L-8 row.

## r1645 (2026-12-01, wave-9 guisc — the quick-spell slot law) — pins in `packages/engine/test/r1645-qspell-slots.test.js` (7)

**w9-GUISC-9 (MED) fixed r1645** — `setQSpellBtn` (`ActionsWindow.py:1336–1380`) was reimplemented
from its own reading instead of the ported spellbook law. The closure asked one question — "how
many non-depleted memorized copies?" — for two different upstream questions, and dropped two
branches entirely:

- **"is it memorized" is `Spellbook.HasSpellinfoSpell`** (`Spellbook.py:150–152` =
  `resRef.upper() in GemRB.GetSpelldata(pc)`), the spellinfo membership test, _not_ the usable
  count. A depleted slot (borderless, `Flags 0`) is memorized and keeps `EnableBorder(1, False)`
  while showing count 0; the old code turned the border **on** and took the "never knew it" arm.
- **the usable count is `GetUsableMemorizedSpells`** (`Spellbook.py:32–54`,
  `ActionsWindow.py:282–293`): non-depleted entries only, matched against the _book the stat
  names_ — not against whatever book happened to be loaded.
- **the battlesong branch was missing** (`:1353–1357`): `bookType == 0 and modalState ==
MS_BATTLESONG and poi in [spin151, spin144–spin148]` returns `IE_GUI_BUTTON_SELECTED` — an
  active bard song shows pressed, which is why `1 << IE_IWD2_SPELL_SONG` not fitting the stat is
  harmless. `BATTLESONG_QSPELLS` carries the six refs verbatim.
- **the IWD2 innate remap was missing** (`:1366–1368`): under `GameCheck.IsIWD2()` a
  `bookType == 0` stat (both innate _and_ song are unrepresentable) reads the innate book
  (`IE_IWD2_SPELL_INNATE` = 8) before counting.
- order now matches upstream: `SetSpellIcon` first, then the memorized test, then the battlesong
  return, then border + `SetItemText(0, -1)` + `LOCKED` for the unmemorized arm, then the count
  and `UNPRESSED`/`LOCKED`.

The law lives in an exported `quickSpellButton(gs, btn, pc, tmp, i)` with the closure delegating,
so it is pinned headlessly without a CHU pack. Marked deviation (rule 11 note in the code):
upstream's list-builder drops a memorized entry whose SPL resource does not resolve, so it counts
0; the port counts it, because a missing SPL must not blank a valid quick-spell slot and
`setSpellIcon` already logs the unresolvable spell.

Verified clean while auditing the same function: `UnshiftBookType` (`:1669–1670`), `SetItemText`
(`:1568–1578`), the `PCStats`-less `DISABLED` arm, and the empty-slot `LOCKED` arm.

## r1644 (2026-12-01, wave-9 guisc sweep — the message pane, the clock, and two PST/IWD2-only modules) — pins in `packages/engine/test/r1644-guisc-rows.test.js` (4)

- **w9-GUISC-10 (MED) fixed r1644** — `Game.enterGame` (Game.py:20–24) stopped after
  `SetPartySize`/`SetProtagonistMode` and left `MessageWindow.OnLoad()` to the host, so the
  message pane's construction was the host's alone. `MessageWindow.onLoad` is now the ported
  entry: it binds the pane a host has already mounted (reporting which side owns it) or
  loads `GUIW` window 12 through the facade (`loadWindow` + `getWindowPack`,
  MessageWindow.py:26–29) and binds it, and with neither it logs the miss (rule 12).
  `enterGame` calls it; the CHU-GUI milestone still owns window construction on the live
  host, which is now stated in the code instead of implied.
- **w9-GUISC-8 (MED) disproven / already fixed** — `Clock.UpdateClock` is dispatched from
  the engine (`core/Game.js:902`, § Game.cpp:1444) and its dial refresher lives in
  `GUIScripts/Clock.js` (`makeDialRefresher`), consumed by `MenuWindow`; the host poll the
  audit saw is gone.
- **w9-GUISC-11 (LOW) disproven for the BG2:EE target** — `Game.CheckKarachUpgrade` exists
  only in `GUIScripts/pst/Game.py`; upstream dispatches it from Actions.cpp:3043–3079
  regardless, so on BG2 its own `RunFunction` fails exactly as the port's logged refusal
  does. Nothing to port for this target (it lands with PST:EE).
- **w9-GUISC-16 (LOW, `GUISPL`) disproven for the BG2:EE target** — `GUISPL` is
  `GUIScripts/iwd2/GUISPL.py`, imported by ActionsWindow.py:1198 only under
  `GameCheck.IsIWD2()`; the BG2 branch imports `GUIMG` (which is ported), so the port's
  existing split is upstream's.

## r1643 (2026-12-01, wave-9 guisc residual — the `X` "where am I" key) — pins in `packages/engine/test/r1643-guisc-residuals.test.js` (4)

- **w9-GUISC-14 (MED) fixed r1643** — `GUICommon.LocationPressed` had no port, so the
  `Location` keymap row (`X`, `unhardcoded/shared` keymap) resolved to the dispatcher's
  "not available" warning and printed nothing. Ported (GUICommon.py:73–83): the click
  position + area go into the MsgSys TextArea as upstream's
  `[color=ff0000]Mouse:[/color] …` markup, and with no message area yet the three values are
  logged (upstream's `print`, :81). `GemRB.GetAreaInfo` (GUIScript.cpp:12699–12711) was
  missing from the facade as well — it now returns `CurrentArea` + `GameControl::GameMousePos`
  (GameControl.cpp:1662–1665), and a facade without it names the miss (rule 12).

## r1642 (2026-12-01, ledger truthfulness — the headers and the rows) — pins in `scripts/port-metadata.test.js` (4)

- **wave-7 "port-status truthfulness" (LOW) fixed r1642** — the audit counted "76 files that
  are nothing but the generated header yet claim `Readiness: 100%`". Re-measured: 75 modules
  are header-only, but 68 of them are legitimately `replaced`/`seam` (a `shared_ptr` alias, a
  JS idiom, a host boundary needs no body). The real defects were the **seven** that claimed
  a percentage — `core/ItemMgr.js`, `core/GameScript/{Actions,Objects,Triggers}.js`,
  `plugins/ACMReader/{decoder,unpacker}.js`, `plugins/FXOpcodes/FXOpcodes.js` — whose code
  lives under another name (`core/ResourceMgr.js`, `core/GameScript/ScriptLinks.js`,
  `ACMReader.js`, `FXOpcodes/handlers.js`). `scripts/port-files.mjs` now reads the module's
  actual body: a body-less module prints `Readiness: moved to <module>` (or `no body (…)`
  when the ledger has no home), while `replaced`/`seam` keep their honest label. The stale
  targets that made the report print "—" were repaired at the same time: the ACM
  `decoder.cpp`/`unpacker.cpp` entries pointed at their own empty placeholders, and four
  entries carried prose (`"<file> + <other>.js"`) instead of a path.
- **wave-7 #19 (INFO) fixed r1642** — ten `core/GameScript/**` modules had no ledger row of
  any kind. Three of them (`ActionParams.js`, `ScriptFlags.js`, `ScriptLinks.js`) now ride
  `splitTargets` (with their upstream sources and a purpose), so `npm run port:files` writes
  their headers and the file index links them; the other seven were already split targets
  whose row the audit could not see. Pinned: every `core/GameScript` module is a ledger
  target, a split target or a mirror counterpart.
- **L-8 (LOW, ledger coverage) — remeasured r1646, then fixed r1646.** The r1642 figure of
  "118 engine modules with no ledger row" was a measurement error: it only counted a module as
  ledger-covered when its **JS path** matched a file, so every module whose row is keyed by its
  upstream path (the whole generated-header population) looked unrowed. Measured the way the
  ledger actually works — generated metadata block, or `splitTargets`/ledger `target`, or a
  hand-written provenance line — the real number was **23** modules, and **14** of them named no
  upstream source in a machine-checkable form at all (`boot.js`, `core/CharGen.js`,
  `core/Resources/{base64,game-sources,resource-types}.js`, `core/Streams/ByteWriter.js`,
  `core/Video/AreaView.js`, `data/unhardcoded/bg2.js`, `GUIScripts/{GUILOAD,GUIOPT,GUIOPTControls,
GUIREC,GUIRECCommon,GUISAVE}.js`, plus nine already-carried headers). Fixed: every engine module
  now opens with `// GemRB port: <upstream>`, `// Upstream: <dir>` (vendored tables) or
  `// Port addition: no upstream counterpart — <why>` (the five genuine JS-only seams:
  `boot.js`, `ServiceCache.js`, `Resources/{contracts,memory-fs}.js`, `Video/RgbaCanvas.js`), and
  the new pin `scripts/port-metadata.test.js` › "every engine module states its upstream
  provenance" fails on any module that states nothing. The `GUIScripts/**/*.py` rows themselves
  stay out of the C++-shaped `files` ledger on purpose (`scripts/port-files.mjs` only mirrors
  `.cpp`/`.h`): provenance + the pin is the enforceable form, not a 112-row `.py` fiction.

## r1641 (2026-12-01, wave-7/8 Actor + level-up residuals) — pins in `packages/engine/test/r1641-levelup-hp.test.js` (3) + updated `r1573`/`batch62`/`r1564`

- **wave-8 #15 / w9-ui residual (MED) fixed r1641** — boot hard-coded `maximumHP: true`
  on the host's level-up path (`boot.js` prepareLevelUp/levelUp → `core/CharGen.js
setupHP`) while `GUIScripts/LUCommon.js setupHP` — the chargen/level-up path — reads
  `GetVar("Difficulty Level") >= 3 and not GetVar("Maximum HP")` (LUCommon.py:434–436).
  So the two level-up paths disagreed, and the host's could never roll even with the
  option off (the shared defaults have `Maximum HP = 0`, i.e. rolling allowed).
  `setupHP` now resolves both gates from a `getVar` seam (explicit options still win) and
  boot passes the GUI dictionary; pinned: on → the maximum, off at core difficulty → a
  real (seeded, `< max`) roll, off below core → still the maximum.
- **wave-7 F10 (LOW, rule 12) fixed r1641** — a walk animation that exists but whose first
  part reports no frame count silently produced `MOVEMENTRATE = 9`; upstream reads
  `anim->at(0)->GetFrameCount()` (Actor.cpp:424) and logs "Unable to determine movement
  rate" when it has no animation at all (:427). The port now warns in that case and keeps
  upstream's earlier `:390` fallback instead of writing the invented 9 (pinned in the
  r1573 movement-rate test, which owns the CharAnimations fixture).
- **wave-7 F19 (INFO) fixed r1641** — one method served both `GetArmorSkillPenalty`
  signatures, so a caller wanting the int got an object (or `NaN`). The 1-arg form returns
  the sum (Actor.cpp:11371–11379) and `getArmorSkillPenaltyParts` is the `armor`/`shield`
  ref form (:11382); every call site and the `batch62`/`r1564` pins were updated.
- **wave-7 F20 (MED) disproven** — the partial-rest branch already carries upstream's
  `while (remaining > 0 && level < 16)` recharge loop (Actor.cpp:9330–9340) and walks
  levels 1..15; `RestoreSpellLevel(level, -1)` passes `~0`, which `FindUnchargedSpell`
  treats as "skip every book type" (Spellbook.cpp:815–836), so the loop is a verbatim
  upstream no-op — exactly what the audit thought was missing. Pinned with a termination
  test (15 restore attempts, `ChargeAllItems(hours*10)` once).

## r1640 (2026-12-01, wave-7 animation/header residuals) — pins in `packages/engine/test/r1640-animation-clock.test.js` (3)

- **wave-7 F13 (LOW, one-clock) fixed r1640** (re-confirmed by the wave-9 audit) — every
  `Animation` defaulted its time source to a fresh `() => Date.now()` closure, so an
  animation built without an explicit seam read a second clock instead of
  `core->GetMilliseconds()` (Animation.cpp:64,89). `Animation.js` now owns
  `setAnimationClock`, and `Interface::SetTimerClock` installs the host clock there too, so
  there is one clock for timers and animations; a per-instance `getMilliseconds` still wins
  (pinned), and the `Date.now` fallback is documented as the harness default.
- **wave-7 F14 (LOW) disproven — behaviour pinned instead** — the audit feared two
  degenerate fps cases could hang or blow up: `fps > 1000` gives `delta = 0` and `fps = 0`
  gives `delta = Infinity` (Animation.cpp:84 divides the same way and has no guard either,
  so adding one would be a rule-11 deviation). In JS the arithmetic is well defined:
  `fps > 1000` → `ToInt32(Infinity) === 0` → the index advances by 0 and a valid frame is
  returned; `fps = 0` → the frame never advances (frozen, not looping); a zero-frame
  animation resets to index 0 with `endReached`, and `getSyncedNextFrame` on it does not
  hang. All four terminate; pinned.
- **wave-7 W7-13 (INFO) fixed r1640** — the `AreaAnimation.js` header claimed "The ERROR Log
  calls are presentation (omitted)" while both upstream diagnostics are present and cited
  (`initAnimation`: AreaAnimation.cpp:55 → :114, :61 → :119). The header invited deleting
  rule-12 lines; it now names them as required.
- **boot header (wave-7 residual) fixed r1640** — `boot.js`'s module header still described
  a prefetch cache ("The host await-prefetches resources into a cache; the engine's sync
  loaders peek it"), which upstream does not have and the port no longer does
  (ResourceManager.cpp:166, rule 11); it now describes the on-demand read.

## r1639 (2026-12-01, wave-9 MED services tier + the plugin log row) — pins in `packages/engine/test/r1639-services-rows.test.js` (5)

- **w9-SERVICES-1 (MED, rule 12) fixed r1639** (wave-7 #10) — `ResourceManager.exists`
  merged upstream's two overloads and logged the `TypeID*` arm as `'x.'` with no candidate
  list, so a failed `exists()` probe named neither an extension nor what it had looked for.
  The arms are now separate, as upstream: `'{}.{}' not found...` for an `SClass_ID`
  (ResourceManager.cpp:138–142) and `Couldn't find '{}'... Tried ` + one
  `<resref>.<ext> ` per descriptor via `PrintPossibleFiles` (:112–118, :157–162).
- **w9-SERVICES-2 (MED) fixed r1639** — the "empty directory" guard asked whether the
  `DirectoryIterator` had _a first_ entry; upstream's `if (!++it)` asks for a **second** one,
  because the constructor's `Rewind()` already advanced onto the first
  (ResourceManager.cpp:86–92, VFS.cpp:764–775, :721–749). A one-entry plain directory is
  therefore refused by upstream and was accepted by the port. The in-code comment that
  "listSync has no dot entries" justified the wrong law and is gone.
- **w9-SERVICES-6 (MED) fixed r1639** (wave-6 W6-5) — every `AddGameOverrides` source and
  the `Data` source passed `RM_SILENT`, so upstream's `Invalid path given: …` /
  `Empty directory given: …` warnings could never appear: a game folder the engine had
  skipped was invisible. Upstream passes `flags = 0` for the game folders and `RM_SILENT`
  only for the home/profile arm (`Interface.cpp:221–278`; the `home` arm itself is still
  unported — deviation recorded in `decisions.md` r1639), and no flags at all for the two
  i18n sources. The four lines a stock BG2:EE install now produces are audited in
  [`known-issues.md`](known-issues.md#search-path--folders-a-stock-bg2ee-install-does-not-have)
  and pinned in `ee-real-data.test.js`'s accepted set.
- **wave-7 F-11 (LOW, rule 12) fixed r1639** — `PROImporter.open`'s bare `catch {` threw the
  decoder's own message away, so a bad `.pro` logged only the file name. It now binds the
  error and appends it (PROImporter.cpp:29–32 keeps the upstream sentence).
- **Ledger hygiene (this round)** — three stale `open` statuses were corrected against the
  code: the wave-8 `StartOpt/QuitGame/DemoEnd` row and wave-9 `W9-UI-2` became **fixed
  r1632**, and `W9-GUISC-5`'s `Maze` residual became **disproven** for the BG2:EE target
  (PST-only module, upstream's import fails there too).

## r1638 (2026-12-01, wave-9 MED ui tier — the right-click float menu and the travel facade) — pins in `packages/engine/test/r1638-gui-travel-floatmenu.test.js` (8)

- **w9-UI-6 (MED) fixed r1638** — `GUICommon.OpenFloatMenuWindow` was missing from a
  **registered** module, so `GameControl`'s right click (`GameControl.cpp:2176`) fell into
  `runGUIFunction`'s "not available" warning and nothing cleared the armed target mode.
  Ported as `openFloatMenuWindow(point, svc)` (GUICommon.py:85–89): the PST arm names the
  unported `FloatMenuWindow` module (rule 12) instead of pretending, every other game calls
  `GemRB.GameControlSetTargetMode(TARGET_MODE_NONE)` (GUIScript.cpp:3205–3221, which boot now
  provides and which also re-installs the binding's default object filter). Two call-site
  defects died with it: the old dispatch passed `[p, false]` — upstream's `false` is
  `report_error` (ScriptEngine.h:207–213), not a Python argument — and the port's `GemRB`
  facade never reached the function body, so the mode was never set. `GameControl` now takes
  the facade through a `guiScriptFacade` service seam (boot supplies `guiScriptSvc()`). BG2's
  `HasFloatMenu = 0` keeps the path a planned one upstream, so this is a latent-path fix.
- **w9-UI-5 (MED) fixed r1638** — `boot.js`'s NIDSpecial2 travel hook
  (`Actions.cpp:2305`) called `openTravelWindow(direction, dialogGuiSvc())`, but the dialog
  slice has no `loadWindow`, so `GUIMA.openTravelWindow` → `openTravelMapWindow` →
  `openWindowOnce` returned `null` silently and GUIMAP's map window could never open. It now
  passes the full `guiScriptSvc()` facade, and the boot pin asserts the port's own
  `LoadWindow(0, GUIWMAP)` refusal appears (proving a real `loadWindow` was reached) while
  no "not available" line does.
- **w9-UI-10 (MED) fixed r1629** — re-checked against the untouched tree: `WindowManager`
  has `dispose()` (`core/GUI/WindowManager.js`, `CloseAllWindows + DestroyClosedWindows +
Video.dispose`, WindowManager.cpp:77–85) and `apps/game/main.js` calls it on teardown, so
  a re-boot does not leak window buffers. Re-pinned here so the teardown entry cannot
  disappear unnoticed.

## r1637 (2026-12-01, wave-9 MED gamescript tier — the script failure reports) — pins in `packages/engine/test/r1637-gamescript-logs.test.js` (4)

- **w9-GAMESCRIPT-3 (MED, rule 12) fixed r1637** — 83 failure reports in the action/trigger
  link modules (`ActionLinks` 48, `GSUtils` 21, `StatTriggerLinks` 8, `TravelLinks` 6) went
  through `runtime.log?.(…)`, and `ScriptRuntime` itself defaulted `log` to `() => {}` —
  so a caller that supplied no logger silently lost every diagnostic ("target object not
  found", "not implemented yet", the too-long-scriptname error, …). Upstream calls the
  global `Log(WARNING, "GameScript", …)` directly, so the new `defaultRuntimeLog`
  (Logging.js, port addition) maps the level word and writes through the engine `Log`; it
  is both the `ScriptRuntime` default and the fallback at every call site
  (`(runtime.log ?? defaultRuntimeLog)(…)`), and a caller-supplied logger still wins.

## r1636 (2026-12-01, wave-9 MED scriptable tier, second half — refresh seams, iwd2 save sub-laws, one avatar law) — pins in `packages/engine/test/r1636-scriptable-laws.test.js` (8)

- **w9-SCRIPTABLE-3 (MED) fixed r1636** — `svc().updateAnimationID`, `checkPuppet` and
  `refreshPCStats` defaulted to `null`, and nothing but boot supplied
  `refreshPCStats`, so the refresh tail's sex-change avatar bump (Actor.cpp:2816–2820)
  and the puppet re-link (:2820–2825) were both inert: a sex-change effect kept the old
  avatar and Mislead/Project Image puppets lost their link. All three defaults are now
  the actor's own law (the w9-SCRIPTABLE-1 pattern), so a harness without an override
  runs upstream's behaviour.
- **w9-SCRIPTABLE-4 (MED) fixed r1636** — three iwd2 saving-throw sub-laws had been
  replaced by optional services boot never provided (silent 0): the trap-reflex bonus is
  upstream's per-class `GetTrapSaveBonus(level, classesiwd2[cls])` loop
  (Actor.cpp:3335–3341, `gamedata.getTrapSaveBonus` already existed), aura of courage is
  the ally-paladin-within-10ft area scan that gives +4 (:3344–3357, using the same
  `getAllActorsInRadius` the concentration check uses), and the animal-taming DC adds the
  **caster's** `IE_ANIMALS` (:3386–3392). `ISCLASSES` gained its Actor.h:195 constant
  instead of an inline `13`.
- **w9-SCRIPTABLE-9 (MED, rules 4/13) fixed r1636** — `core/Avatars.js` carried a second,
  home-grown stance→BAM-resfile law (`stanceAnimRef` plus its VHR/VHR2/LR/LR3/MHR suffix
  tables and a duplicate `SIXTEEN_TO_NINE`) that nothing in the engine called while
  `CharAnimations.getAnimResRef` (CharAnimations.cpp:1490–2503) held the real one —
  `avatars.test.js` pinned the fork and the host imported it without using it. The fork
  is deleted (with its 8 pins); the table law (`parseAvatarTables`, `findAvatarRow`,
  `avatarStance`, `avatarTablesFromUnhardcoded`) stays, and boot's inline floor lookup
  now calls `findAvatarRow` so the lookup has one home too.

## r1635 (2026-12-01, wave-9 MED scriptable tier — portrait status icons) — pins in `packages/engine/test/r1635-portrait-icons.test.js` (3)

- **w9-SCRIPTABLE-2 (MED) fixed r1635** — portrait icons were dead twice over. The port
  kept them in an off-engine `Set` (`actor.portraitStates`) behind an invented
  `hasPCStats` service latch that boot never set, while upstream stores them in
  `PCStats->States` (`AddPortraitIcon` → `PCStats->EnableState(UnderType(icon))`,
  Actor.cpp:2604–2623) and gates on the struct, which `CreateStats`
  (Actor.cpp:6521–6528) allocates for PCs/party members/controlled creatures. Second,
  the refresh tail's `PCStats->States != previousStates` → `SetEventFlag(EF_PORTRAIT)`
  (Actor.cpp:2883–2887) had been replaced by an `onPortraitRefresh` host seam nothing
  supplied, so no portrait refresh was ever requested. Both are now upstream's law:
  `addPortraitIcon`/`disablePortraitIcon` call the PCStats struct, `previousStates` is a
  `PCState[]` snapshot compared elementwise, and a change raises `EF_PORTRAIT` through
  the existing `setEventFlag` service. DRUNK (intox ≥ 50), FATIGUE, HELD/STUN and
  PROJIMAGE all reach the set, and the already-ported `PortraitWindow`'s
  `PCStats.getStateString()` (PortraitWindow.py:325–351) finally has something to draw.
  The `hasPCStats` latch and `portraitStates`/`portraitKey` stand-ins are deleted
  (rule 13); the five pins that asserted the invented Set now assert PCStats state.

## r1634 (2026-12-01, wave-9 MED world tier — TileProps from the WED extent + the HT elevation channel) — pins in `packages/engine/test/searchmap.test.js` (10 + the gated real-data check)

- **w9-WORLD-1 (MED) fixed r1634** — `<wedref>HT` was never read, so every cell kept
  `TileProps::defaultElevation` and `Map::GetHeight` (Map.cpp:2282–2286) answered 0 for
  the whole area: actors, projectiles and area animations all drew at ground level.
  `loadAreaSearchmap` now decodes `HT` and feeds the ELEVATION channel through the
  image's palette red channel exactly as upstream does
  (`hmpal->GetColorAt(*hmit).r`, AREImporter.cpp:235–238); a missing heightmap is a
  rule-12 ERROR naming the resource instead of a silent flat map. Real BG2:EE AR0601
  now carries 11 distinct elevation values (63–239 ⇒ −4…+6), grid 160×160.
- **w9-WORLD-3 (MED) fixed r1634** — the TileProps grid was sized from the SR bitmap.
  Upstream sizes it from the tilemap (`tm->GetMapSize()` ÷ (16, 12),
  AREImporter.cpp:222–227) and then iterates the _propsize_ grid, advancing each source
  iterator only while it is inside its image, so a cropped SR/HT/LM leaves the
  uncovered cells at their channel defaults (the comment at AREImporter.cpp:216–220
  names BG2 AR0325 as a shipped example). `parseSearchmap` therefore takes the WED
  extent (`size`) and applies that iterator law for all three channels; cells the SR
  does not cover are `IMPASSABLE` (upstream's `defaultSearchMap`), not
  `terrainTable[0]`. On BG2:EE the bitmaps match the extent exactly (probed AR0600/01/
  02/04/07), so this is a no-op for the stock data and correct for the cropped ones.

## r1633 (2026-12-01, wave-9 MED sweep — CHU bounds/read context, layout termination, effect tint/party/seams, BCS truncation, Actor latches) — pins in `packages/engine/test/r1633-wave9-meds.test.js` (13)

- **w9-UI-7 (MED, rule 21) fixed r1633** — `parseChu` looped the raw header dword
  for both tables: a corrupt pack (window count or a panel's `controlCount`) spun
  for up to 2^32 iterations and grew the arrays until the process died
  (`CHUImporter.cpp:36–39,389–400` are unchecked upstream). Both counts are now
  clamped to what the file can hold — windows by `bytes.length - windowsOffset`,
  controls by `(bytes.length - controlsOffset) / 8` — with a rule-12 ERROR naming
  the declared and clamped counts.
- **w9-UI-8 (MED, rule 12) fixed r1633** — six `ReadPoint` sites in CHUImporter
  dereferenced `DataStream.readPoint`'s `null` on a short stream (DataStream.cpp:78–84),
  producing a contextless `TypeError` that named neither the file nor the record.
  One `readPointRecord(s, what)` helper now logs `ReadPoint past end of stream:
<record> at offset N` and yields a zero origin, so the import still reports what
  it could not read.
- **w9-UI-9 (MED, rule 21) fixed r1633** — `TextContainer.layoutContentsFrom` had
  dropped upstream's `assert(exContent != content)` (TextContainer.cpp:592); on
  data-dependent geometry (overlapping/zero-size exclusion regions) a layout point
  that cannot leave its own content looped forever. It now logs
  `layout exclusion could not make progress` at WARNING and breaks, placing the
  content at the point it could not escape.
- **w9-EFFECTS-2 (MED) fixed r1633** — `EffectQueue.removeLevelEffects` called an
  invented `displayDispelFeedback` seam that nothing supplied, so the mschool/
  msectype removal line was silently lost; it now loads the table and shows the
  row's `QueryFieldAsStrRef(type, 0)` through `DisplayRollStringName(msg, WHITE,
target)` exactly as EffectQueue.cpp:1679–1691 does (the real `loadTable`/
  `displayRollStringName` seams already existed in boot's fx services). A harness
  without them logs the missing service instead of dropping the line.
- **w9-EFFECTS-3 (MED, rule 5) fixed r1633** — `ScriptedAnimation.draw` mutated the
  caller's `Color tint` in its COLOR_MOD step and handed the same object to its
  twin, so a multi-entry VEF entry double-tinted every later entry. Upstream takes
  `Color tint` **by value** (ScriptedAnimation.cpp:588; ShaderTint at
  Video/Pixels.h:120–125 scales r/g/b, alpha untouched), so both the twin call and
  the shader step now copy.
- **w9-EFFECTS-4 (MED) fixed r1633** — `FX_TARGET_PARTY` returned the last member's
  apply result, so a party-wide effect looked refused whenever the final member
  failed; EffectQueue.cpp:603 forces `FX_APPLIED` after the fan-out.
- **w9-EFFECTS-5 (MED, rule 21) fixed r1633** — the unported-opcode report set was a
  module-level `Set`, so it survived engine rebuilds and swallowed a second boot's
  first hit. It is per queue instance now.
- **w9-GAMESCRIPT-4 (MED, rule 12) fixed r1633** — a truncated .BCS loses its `RS`
  header, `readResponseSet` returns null (ParseBCS.cpp:191–206) and the port then
  dereferenced it inside `GameScript.update` — an unlogged `TypeError` instead of a
  diagnosable import. `readResponseBlock` now logs the truncation (with the offset)
  and returns an inert `{responses: []}` block.
- **w9-SCRIPTABLE-6 (MED, rule 15) fixed r1633** — `Actor.svc()` hard-coded
  `third: false, iwd2fx: false, pstflags: false` while `this.third`/`this.pst_flags`
  already held the truth, so every 3ed/IWD2/PST branch in the save/resist pipeline
  ran the 2ed law (Interface.h:695–700 globals; EffectQueue.cpp:68 keys `iwd2fx` off
  `HasFeature(GFFlags.ENHANCED_EFFECTS)`). All three now latch the real values.
- **w9-SCRIPTABLE-7 (MED) fixed r1633** — `cureInvisibility`/`cureSanctuary` applied
  their cure effect straight into the actor's queue, bypassing the Interface
  immunity/bounce gauntlet; both now go through `svc().applyEffect(fx, this, this)`
  (Actor.cpp:10924–10926,10955 → Interface.cpp:3679–3718), falling back to the queue
  with a DEBUG note for a harness without the seam.
- **Verified clean this round:** `batch14/15/16-scriptedanimation`, the effectqueue
  suites, the CHU parse/decode/createwindow suites and the actor casting-helper pins
  all still pass unchanged (5310 unit tests, 0 failures).

## r1631 (2026-12-01, memory-guard sweep — rule 22 hardening)

- **MG-1 (HIGH, tooling — root cause of the 45 GB run):** a test run reached
  **45 GB RSS / 45 GB `arrayBuffers`** without any error. `--max-old-space-size=1024`
  does not cap RSS (ArrayBuffers/Buffers/WASM/native handles live outside the JS heap),
  and nothing enforced a process-level ceiling, so a leak silently swapped the machine
  instead of failing. Fixed r1631: `scripts/mem-guard.mjs` wraps every test run
  (systemd `MemoryMax`/`MemorySwapMax=0`/`OOMPolicy=kill` on Linux; descendant-tree RSS
  watchdog + SIGKILL on hosts without cgroups), `scripts/mem-watchdog.mjs` is the
  standing machine-wide backstop, **4 GiB is a hard ceiling the tools refuse to
  exceed**, and AGENTS.md rule 22 makes it mandatory. Pins:
  `scripts/mem-guard.test.js` (10), `scripts/mem-watchdog.test.js` (4).
- **MG-2 (HIGH, harness bug + memory bomb):**
  `packages/engine/test/gui-container-interaction.test.js` asserted
  `manager.trackingWin === manager.gameWin` after a press fell back to the game
  window. Upstream sets `trackingWin` only for a **visible** screen-event target
  (`WindowManager.cpp:459–464`) and `gameWin` is created **Invisible**
  (`WindowManager.cpp:57–59`), so the faithful value is `null` — the harness was
  wrong. Worse, when it failed, Node's assertion path compared the two whole engine
  object graphs and allocated **gigabytes** (the 45 GB sawtooth). Fixed r1631: the
  test now asserts `trackingWin === null` (pinned by the file's 9 tests, peak 53 MB).
- **MG-4 (MED, open — found while verifying the guarded suite):**
  `r1444 setPlt BAM fallback logs BAM/PLT not found + Paperdoll picture is null`
  fails because `setPlt("NOPE")` now logs the missing paperdoll **twice**: once from
  `GUIScript.js:1341` (`WARNING [GetPaperdollImage] BAM/PLT not found for ref: NOPE`,
  the CharAnimations.cpp:2993 line) and again from `CharAnimations.js:42`
  (`WARNING [CharAnimations] GetPaperdollImage: BAM/PLT not found for ref: 0` — note
  the ref is `0`, not the requested one). Upstream logs one line per failed lookup,
  so one of the two is a duplicate a rule-12 log added on the wrong layer. Not touched
  here: it belongs to the wave-9 CharAnimations change committed in `92731e25`.
  Fix = decide the single owning site (CharAnimations.cpp:2993 lives in the plugin
  helper, not in the core animation path) and update the pin.
- **MG-3 (MED, general hazard — rule 21 class):** `assert.equal`/`deepEqual` over
  engine objects (Window/WindowManager/manager graphs) allocates hugely when the
  assertion fails; `util.inspect.defaultOptions` caps do **not** defuse it (measured).
  Law from now on: assert on primitives, ids or `===` with a message — never hand the
  assertion two engine graphs. The rule-22 ceiling is the backstop if one slips in.

## r1626 (2026-12-01, post-r1625 audio parity re-audit — report [`audit-r1625-audio-report.md`](audit-r1625-audio-report.md); raw subagent reports in grb-tmp/audit-r1625-*.md)

All fixed r1626, pinned in `packages/engine/test/r1626-audio-parity.test.js` (11 pins), updated `r1625-audio-polish.test.js` / `audio-music.test.js` / `packages/platform-web/test/audio.test.js`:

- MP-D1 (HIGH): boot `getSound` `readSamples` counted frames, oracle counts flat interleaved shorts (SoundMgr.h:29, MusicLoop.cpp:115) → music played 2× fast with half the track dropped. Fixed to the shorts law.
- MP-D2 (rule 21): `.mus` count line now capped at 4 chars like `ReadLine(line,5)` (DataStream.cpp:120 → max 9999) + EOF break with rule-12 log (MUSImporter.js).
- MP-D3 (rule 12): the silent `MusicLoop.stop()` refusal branch now logs a WARNING (MUSImporter.cpp:258–263 is silent upstream; marked port addition).
- MP-D4: headless no-op musicMgr proxy completed with `hardEnd`/`start`/`init` (MusicMgr.h:14–33) — `hardEndPL` no longer throws TypeError.
- MP-D5/D2 (rule 21+parity): `MusicLoop.load` drain bounded (stops at first ring-full feed + hard 100000-chunk cap with WARNING); web `reclaim()` keeps the queue on the same handle (SDLAudio.cpp:264–279), `stop()` hard-clears (Mix_HaltMusic) — the "enqueue remaining music" no-hard-cut law is restored.
- D1: `stopLooping` on non-reserved sources releases the channel immediately → `hasFinishedPlaying` true at once (SDLAudio.cpp:130–143, :168–179); reserved (speech) keeps it through the 1 s fade.
- D3: re-`enqueue` on a live source halts the previous host node and frees its buffer (SDLAudio.cpp:101–128). D9: host play refusal (handle 0) logs ERROR naming the buffer (:113–116).
- D4: steal threshold is 23 non-reserved (the reserved channel is within the 24 allocated — ChannelManager.cpp:25–33). D5: `setVolume`/stream volume compose the enqueue-time channelVolume (SDLAudio.cpp:108, :193–196; OpenALAudio.cpp:329–336, :415–419).
- EA-D1: `playSpeech` regained the upstream `interrupt = true` default (Playback.h:50; Actions.cpp:1939). EA-D2: rule-12 once-per-kind DEBUG logs added to the silent steady-state returns in AmbientMgr/MusicLoop/SpatialMonitor (false header claim fixed). EA-D3: `Ambient.isEqualTo` compares origin by value (Ambient.h:26). EA-D4: MusicLoop volume fallback `?? 100` (AudioSettings.cpp:87). EA-D5: `SpatialMonitor.addHandleToSource` housekeeps locally (port-side hardening).
- SD-1/SD-2/SD-3: `soundDurationMs` WAV branch now walks chunks via `parseWavHeader`, divides by channels exactly once, guards channels/rate == 0 (SoundMgr.h:31–35, WAVReader.cpp:170–172) — 8-bit stereo wait was 2× short, bits=0 gave Infinity into setWait. SD-5: `resolveSpeech` truncs ticks (GSUtils.cpp:549). SD-7: ACM `sampleCount` capped at 2^28 (rule-21 guard beyond upstream's unchecked malloc). SD-8: stub headers no longer overclaim. SD-9/D7: non-Uint8Array playSound/playMusic warn once per kind. D8: `cancelled` set capped at 1024 (rule 21); H-3 pending-decode cancel law preserved (pinned).
- MP-D6: `#fillVar` advances the parse index by the raw token length, value still capped at 9 (MUSImporter.cpp:55–63). MP-D7: `openPlaylist` splits `\r\n`/`\r`/`\n` (DataStream.cpp:120–139). MP-D8: music decode failure marks the sound failed+ready so the playlist advances. MP-D9: MusicLoop re-derives the chunk buffer from the real sample rate once the async decode lands.
- SD-6 DISPROVEN: the RIFF check is case-insensitive upstream too (`strnicmp`, WAVReader.cpp:120 — the `:134` memcmp re-reads identical bytes); the original port behavior is correct and restored.

## Ad-hoc (2026-12-01, audio-seam Q&A session)

- 2026-12-01T00:00Z · low · audio buffer cache · oracle-internal inconsistency, not a
  port divergence: `BufferInUse` predicate = `handle->Disposable()` (BufferCache.h:23–27)
  and `LRUCache::evict` evicts the first entry where the predicate is true
  (LRUCache.h:143–158), so predicate-true must mean "free". OpenAL agrees:
  `OpenALBufferHandle::Disposable()` deletes the AL buffers and returns true on success
  (OpenALAudio.cpp:144–154). But `SDLSoundBufferHandle::Disposable()` returns `playing`
  (true while a channel still plays the chunk, SDLAudio.cpp:44–57) — the literal SDL
  polarity would evict in-use buffers first. **disproven** as a port bug: our adapter
  follows the OpenAL/intended law (`disposable() = !buffersInUse.has(...)`, boot.js;
  pinned as A7 in `packages/engine/test/r1619-wave2-fixes.test.js`, fixed r1623).

## r1630 (2026-12-01T00:15Z live-boot log triage: `ACM decode failed … Invalid ACM signature` for AM0604/AM0604B, `Window frame edge 'STON10L' unavailable`)

- 2026-12-01T00:15Z · **medium** · sound length / voice wait · `soundDurationMs` (`boot.js`) read only ACM (`WAVC`/IP_ACM) and RIFF headers, so every BG2:EE sound — its whole library is **Ogg bytes inside `.wav`/`.acm` resources** (`OGGReader.cpp:161–166`, “ees suck, eg. GAM_04.wav is actually an ogg file”) — returned **0 ms**: `Playback.cpp:200` wait ticks, `GSUtils.cpp:524–557` voiced-line waits and `AmbientMgr.cpp:301` continuous-ambient chaining all got 0 for EE voices/ambience (the default real-data target). Verified against the data: `AM0604.wav` = 176857 B `OggS`, 2 ch/22050 Hz, 402197 PCM frames → 18240 ms; `AM0604B.wav` mono/22050, 173943 frames → 7888 ms · **fixed r1630** — `plugins/OGGReader/OGGReader.js` now ports the Import stage (`OGGReader.cpp:61–110`: signature, identification-header channels/rate, `ov_pcm_total` = last set page granule, `samples = frames*channels`) and `soundDurationMs` dispatches through the readers the way `ResourceManager.cpp:207–220` tries them (ACM → Ogg → RIFF). Pins: `packages/engine/test/r1630-sound-format.test.js` (incl. the AM0604/AM0604B real-data lengths)
- 2026-12-01T00:15Z · **low** · audio seam / log truth · `platform-web/src/audio.js` ran `decodeAcm` first and, on _any_ throw, warned “ACM decode failed for …” before the native decoder — so every legitimately-Ogg EE sound produced a scary (and wrong) ACM failure line at boot. Upstream has no such step: each SoundMgr reader claims its own signature (`ACMReader.cpp:18–27`, `OGGReader.cpp:63–67`, `WAVReader.cpp:120`) and `ResourceManager::GetResource` takes the first that accepts the stream · **fixed r1630** — the adapter now calls the engine's `isAcmSound` and only ACM bytes take the `decodeAcm` path; an ACM failure (real corruption) still logs rule 12 and falls back, and a failed native decode logs `decode failed for <name>` and rethrows. Pins: `packages/platform-web/test/audio.test.js` (r1630 ×3)
- 2026-12-01T00:15Z · info · GUI window frame · `Window frame edge 'STON10L' unavailable` is **already an accepted entry** in [`known-issues.md`](known-issues.md#gui-chrome): `WinFrameEdge` builds `STON` + `10` + edge letter (`WindowManager.cpp:765–789`) and BG2:EE ships no `STON10L`/`STONL` art at all (`grb find <game> ^ston` → STONSL10/STONSML only), upstream silently draws no frame (`:600–601`), our line is the deliberate once-per-ref rule-12 addition · **no port bug (verified clean)**

## Wave 8 (2026-11-30T22:21Z CHU-UI audit: CHU construction, window/event runtime, all 79 GUIScripts, binding census) — **V1 registry + V3 + V4 + V7 fixed r1629**; report [`audit-wave8-report.md`](audit-wave8-report.md)

Six parallel read-only audit subagents over the CHU UI surface (143 findings: 18 high / 42 medium / 61 low / 22 info; 58 disproven), plus a lead verification pass. Raw reports `grb-tmp/audit-w8-{chu-build,chu-runtime,hud,panels,screens,progression}.md`. Nothing fixed yet.

- 2026-11-30T22:21Z · **high** · GUI script dispatch · `GUI_SCRIPT_MODULES` (`boot.js:370–429`, 46 entries for 79 modules) lacks modules the **engine itself** dispatches to by name, and `runGUIScript` only warns on a miss (`boot.js:3406`): `EF_PORTRAIT`→`PortraitWindow.UpdatePortraitWindow` (Interface.js:4079), `EF_ACTION`→`ActionsWindow` (:4083), `EF_SHOWMAP`→`GUIMA.ShowMap` (:4094), `EF_OPENSTORE`→`GUISTORE.OpenStoreWindow` (:4109), `EF_TEXTSCREEN`→`TextScreen.StartTextScreen` (:4139), `partyOverflow`→`PartyReform` (Game.js:613), weather→`Clock.UpdateClock` (Game.js:902), gamepad Y/X→`GUIINV`/`GUIMA` (GameControl.js:1564–1566), NIDSpecial2→`GUIMA.OpenTravelWindow` (boot.js:4058), credits→`GUISONGS` (GUIMOVIE.js:121), feats→`LUCommon.ApplyFeats` (Actor.js:4912). Two host bypasses (`apps/game/gui-window.js:769–819`, `boot.js:5145–5157`) hide it — rule 13 stand-ins to delete once registration lands · **fixed r1629 (registry half)** — PortraitWindow, ActionsWindow, GUIMA, GUISTORE, TextScreen, PartyReform, Clock, GUIINV, GUIREC, GUIPR, GUIJRNL, GUISONGS, LUCommon, CommonWindow registered in `GUI_SCRIPT_MODULES` (boot.js); `PortraitWindow.updatePortraitWindow` and `LUCommon.applyFeats` exports added (they were folded/missing); `openTravelWindow` call site now passes the facade svc; pinned in `r1629-wave8-pins.test.js`. Host bypasses (`gui-window.js:769–819`, `boot.js:5145–5157`) remain until the CHU-GUI milestone · partly fixed
- 2026-11-30T22:21Z · **high** · missing GUIScripts · `GUIScripts/bg2/StartOpt.py` (63 lines) is unported **and** the only unregistered `SetNextScript` target in the tree (30 distinct targets, 29 registered) → main-menu Options dead-ends (`Start.js:72`, `Start2.js:74`); also unported: `bg2/QuitGame.py` (so `TextScreen.py:185`'s `25ecred → SetNextScript("QuitGame")` was dropped from `TextScreen.js`), `bg2/DemoEnd.py`, `bg2/Autodetect.py` · **fixed r1632** — StartOpt/QuitGame/DemoEnd ported and registered (w9-GUISC-2 section above); `Autodetect` stays unported by design (a config-time game-type detector the host injects — `decisions.md` r1632)
- 2026-11-30T22:21Z · **medium** · action bar · `setActionIcon` installs no quickslot hotkey: the oracle calls `SetHotKey(GEM_FUNCTIONX(Function), 0, true)` + `BindDictVariable("QuickSlotButton", Function-1)` (`GUIScript.cpp:10515,10563`), the port only set `btn.value`, so F1–F12 never reached the bar · **fixed r1629** — `setActionIcon` now does `BindDictVariable("QuickSlotButton", Function-1)` / `SecondLevelActionButton` per the SettingButtons state (GUIScript.cpp:10515–10521) and `SetHotKey(GEM_FUNCTIONX(Function),0,true)` (:10563); `setSpellIcon`/`setItemIcon` set the hotkey with a tooltip (:6439/:6579); the unconditional `btn.value = Function-1` was dropped (BindDictVariable already SetValues, Control.cpp:188 — upstream keeps the original value while customizing). Pins: `r1629-wave8-pins.test.js` (w8-V3)
- 2026-11-30T22:21Z · **medium** · GUIMG · `selectMageSpells` writes `CurrentIndex` onto the shared cached `Spell` (`GUIMG.js:315–316`, `GameData.getSpell` → `SpellCache` entry) — the same rule-5 defect fixed in wave 7 V5, not applied here — and dereferences `getSpell("")`'s `null` when a book entry is missing → `TypeError` during page build · **fixed r1629** — per-call shallow copy for `CurrentIndex` (rule 5, same class as w7 V5) + null-safe `spell?.CurrentIndex` in the remove handler; pinned in `r1629-wave8-pins.test.js`
- 2026-11-30T22:21Z · **medium** · window lifetime · no `~WindowManager` equivalent: `closeAllWindows()` only queues into `closedWindows` and `destroyClosedWindows()` is reachable only from `makeWindow()`, so teardown/restart never frees queued windows or their video buffers (`core/GUI/WindowManager.js`, report #2) · **fixed r1629** — `WindowManager.dispose()` mirrors `~WindowManager` (WindowManager.cpp:78–86: closeAllWindows + destroyClosedWindows + gameWin=null), wired into the host per-boot teardown (`apps/game/main.js`); pinned in `r1629-wave8-pins.test.js`
- 2026-11-30T22:21Z · disproven · GUICommon · "`setGamedaysAndHourToken` treats gameTime ticks as seconds (15× too large)": the port divides by 7200/300/60 exactly as `GUICommon.py:118–131`; inputs are ticks on both sides (`GUICommon.js:401–418`) · **disproven**
- 2026-11-30T22:21Z · adjusted · level-up · "`maximumHP: true` makes the HP-roll branch unreachable": `LUCommon.js:294–300` does read `GetVar("Maximum HP")` + difficulty, so rolling is reachable; only the boot seam hardcodes `maximumHP: true` (`boot.js:6247,6252`) → the two level-up paths disagree (high→medium) · **fixed r1641** (boot now passes `getVar` to `CharGen.setupHP`; pin `packages/engine/test/r1641-levelup-hp.test.js`)

## Wave 7 (2026-11-30T21:16Z full-engine code-quality + parity sanity audit: quality/purity, core/GUI, Scriptable+animation, core game/map/interface, effects/audio-video, plugins) — **V1–V6, V8 + save-path logs fixed r1629**; report [`audit-wave7-report.md`](audit-wave7-report.md)

Six parallel read-only audit subagents (118 findings: 4 high / 28 medium / 54 low / 32 info) + an independent lead verification pass (V-rows below are the ones I re-read against the oracle myself). Raw reports `grb-tmp/audit-w7-{quality,gui,scriptable,coregame,effects,plugins}.md`. Nothing fixed yet: the report is the record.

- 2026-11-30T21:16Z · **high** · GUIScript · `controlSetFont` stores the ResRef **string** in `control.font` while `Button.drawLabel` calls `this.font.stringSize/print` → `TypeError` on the first draw of a sequencer spell button; upstream resolves `core->GetFont` and dispatches on control type. `plugins/GUIScript/GUIScript.js:294–300` + `GUIScripts/GUIMG.js:766` vs `GUIScript.cpp:2552–2575` (r1627 regression) · **fixed r1629** — `controlSetFont` resolves via `gs.getFont` and dispatches on ControlType (Button/Label/TextArea `setFont`, new `Button.setFont`); pinned in `r1627-guimg-sequencer.test.js`
- 2026-11-30T21:16Z · **high** · window management · `orderRelativeTo` captures `frontWin` **before** the reorder and re-reads `oldFront` before the splice, so `oldFront !== frontWin` is always false and the whole front-change block is dead (FocusLost/FocusGained, `trackingWin` reset, `hoverWin` recompute). `core/GUI/WindowManager.js:841–885` vs `WindowManager.cpp:193–243` · **fixed r1629** — `oldFront` captured before the reorder, `frontWin` after; FocusLost/FocusGained block live; pinned in `r1628-wave7-pins.test.js`
- 2026-11-30T21:16Z · **high** · actor refresh · `refreshEffects` zeroes AC's DEX/WIS bonus — `getDexterityAC`/`getWisdomAC` default to `() => 0` (`Actor.js:2883–2884`) and are never supplied by boot/game, while the real `Actor.getDexterityAC`/`getWisdomAC` (`:2156`/`:2180`, oracle-faithful) have **no engine caller**; `Actor.cpp:2794–2798`. Dropped-seam class; `actor-refresh.test.js:248` injects the seam itself, which hides it · **fixed r1629** — `refreshEffects` now calls the real `getWisdomAC`/`getDexterityAC`; dead `() => 0` seam defaults removed; `actor-refresh.test.js` updated
- 2026-11-30T21:16Z · **high** · rest · partial rest (`hours < 8`) never recharges memorized spells: the oracle `while (remaining > 0 && level < 16) RestoreSpellLevel(level, -1)` loop was dropped on a comment that misreads `typemask = ~0` ("excluding every book") — upstream's own comment is `//allow any (including innates)`. `core/Scriptable/Actor.js:1495–1517` vs `Actor.cpp:9315–9349` + `:9290–9313`; `restoreSpellLevel` left orphaned (`:8776`) · **fixed r1629, premise corrected** — the oracle loop IS now ported verbatim (`Actor.cpp:9319–9333`), but re-reading `FindUnchargedSpell` (Spellbook.cpp:813–837, "bitfield disabling type") shows `typemask = ~0` sets every EXCLUSION bit, so `RestoreSpellLevel(level, -1)` skips ALL books and the recharge is a verbatim upstream no-op (the `//allow any` comment is wrong upstream). Ported as-is per rule 1; pinned in `r1628-wave7-pins.test.js`
- 2026-11-30T21:16Z · medium · spellbook/GUIMG · `getMemorizedSpells` writes `KnownCount/MemoCount/SpellIndex` onto the **shared cached** `Spell` (`GameData.getSpell` returns the `SpellCache` entry) and `GUIMG.buildSpellList` decrements them; upstream `GemRB.GetSpell` returns a fresh `PyDict` and frees it. `GUIScripts/Spellbook.js:389–415`, `core/GameData.js:810–820`, `GUIScripts/GUIMG.js:813–830` vs `GUIScript.cpp:8349–8375`, `Spellbook.py:127–146` (r1627) · **fixed r1629** — `getMemorizedSpells` now hands out a per-call shallow copy (like upstream's fresh PyDict) instead of annotating the shared SpellCache entry; pinned in `r1627-guimg-sequencer.test.js` (cached object gains no KnownCount/MemoCount/SpellIndex)
- 2026-11-30T21:16Z · low · engine purity · `core/Video/AreaCensus.js` is a host area-picker (self-declared "web host; audit P10", residue of the archived `packages/core/src/world/areas.js`) with no engine consumer; `core/ResourceManager.js:26–70` carries a WFX decoder with no oracle counterpart (oracle only maps `IE_WFX_CLASS_ID → "wfx"`, `ResourceManager.cpp:59`) and `parseWfx` has no engine consumer · **fixed r1629** — `AreaCensus.js` + its 2 tests deleted (dead host residue; live host picker is `apps/game/area-list.js`), `parseWfx`/`WFX_*` removed from `ResourceManager.js` + barrel (oracle has no WFX reader), manifest entries marked removed; `wfx-var.test.js` kept VAR-only
- 2026-11-30T21:16Z · medium (rule 21 hardening) · MOS importer · V1 `width/height` reach `new Uint8Array(w*h*4)` with only the block-table bound checked (V2 has a dimension guard) — a 20-byte corrupt MOS can request ~17 GB. `plugins/MOSImporter/MOSImporter.js:203–216` vs `:225`; oracle has the same unguarded `malloc` (`MOSImporter.cpp:29–34,88`), so this is JS-safety hardening, not a parity divergence · **fixed r1629** — 1 GiB RGBA cap (`checkMosDimensions`) on both V1 and V2 paths, loud `BinaryFormatError`; pinned in `r1628-wave7-pins.test.js`
- 2026-11-30T21:16Z · medium · logging (rule 12) · ~120 `services.log?.(…)` optional-chained log calls silently drop their message when a host omits the hook, plus two silent `-1` returns in the save path (`Interface.js:1368,1384`) — the exact case rule 12 exists for · **partly fixed r1629** — the two `writeWorldMap` silent `-1` returns now log (marked rule-12 additions; upstream Interface.cpp:3850–3853/:3878–3880 is silent); the ~120 optional-chained `services.log?.()` calls remain open (host always supplies the hook today)
- 2026-11-30T21:16Z · ledger · `port-status.md` truthfulness · 76 files are nothing but the 8-line generated header yet claim `Readiness: 100%`, and 188 files carry the line overall; the report reads 100% for modules whose code lives under another name (`core/ItemMgr.js` → `core/ResourceMgr.js`) · **fixed r1642** (`scripts/port-files.mjs` reads the body; pin `scripts/port-metadata.test.js`); the residual 118 row-less modules are tracked at r1642 (L-8)
- 2026-11-30T21:16Z · low · cross-cutting · structural mirroring was checked mechanically and is **complete**: every oracle `core/*.cpp` (63) has a same-named port file, every `core/` subdirectory has zero missing mirrors, all 47 oracle `plugins/*/` dirs exist except `Tracy` (profiler, intentionally unported). File-level parity is not the risk surface · verified clean
- 2026-11-30T21:16Z · low · rule 14 · whole-tree grep (`packages/engine/src`): 0 hits for `document.`/`navigator`/`elementFromPoint`/`localStorage`/`requestAnimationFrame`/`innerHTML`/`getContext`/`HTMLElement`/`aria-`/`title=`/`from "node:"`; `console.*` only inside `core/Logging/*` sinks. Engine purity holds · verified clean
- 2026-11-30T21:16Z · disproven · effect queue · `countEffects` "returns 0 where upstream uses −1/`0xffffffff` as a wildcard": there is no ref overload in `EffectQueue`; the `GUIScript.js:311–326` wrapper already maps an empty name to `0xffffffff` and an unresolved named ref to `op < 0 → 0`, exactly `EffectQueue.cpp:326–334` then `:2211–2232` · **disproven** (audit-w7-effects #1)

## Wave 6 (2026-11-30T22:20Z audit: stores, GUIOPT/Start menus, GUIMG sequencer plan, fonts, core-2, GameScript 61-action/75-trigger sample) — fixed r1626; report [`audit-wave6-report.md`](audit-wave6-report.md)

Six parallel read-only audit subagents; raw reports `grb-tmp/audit-w6-{sto,guiopt,guimg,fonts,core2,gamescript2}.md`. 77 findings + verified-clean/disproven lists. Fixed this round (pinned in `packages/engine/test/r1626-wave6-pins.test.js`, 6 pins):

- guiopt F1/F2/F5/F12 + guimg G1 step 1: GUIOPT/GUIMOVIE/GUISAVE/MenuWindow/GUICommon/GUIMG registered in `GUI_SCRIPT_MODULES` (boot.js); `GUIOPT.openQuitMsgWindow` exported (Interface.cpp:1102 RunFunction target). Note: bg2's `SetNextScript("StartOpt")` has no oracle file in this revision — the port's logged refusal is faithful, recorded disproven. **CORRECTED 2026-11-30 by wave 8: this was wrong** — `_blobs_/gemrb-master/gemrb/GUIScripts/bg2/StartOpt.py` exists (63 lines); the check had looked only at the shared `GUIScripts/` dir. Now open, see § Wave 8.
- core2 W6-1: `badSpellProtEntry.stat` = 0xffff (USHRT_MAX, GameData.h:43); stale pin in batch283 updated.
- core2 W6-2: `explodeStar` drops the trailing empty token (String.h:121–157); exported for the pin.
- gamescript2 W6-A1: `givepartygoldglobal` passes gold to `AddGold` as signed (`gold | 0`, Game.cpp:1414), same as `givepartygold`.
- saveload SL-3: `importSavedGame` sets `anotherArea` only when the NPCAreaViewed PC overrides and never for PST (GAMImporter.cpp:179–182).
- sto F1: StoreSession price uses the LAST ext-header's Charges (GUIScript.cpp:9143–9150 last-write-wins). F2: `putItemInBag` applies the vanish rule (expired/non-resellable never enter the bag, GUIScript.cpp:7580–7594). F3: `gulpDrink` reads/writes the BASE IE_INTOXICATION (GUISTORE.py:1910,1923).

Fixed r1626b (pins in r1626-wave6-pins.test.js, now 9): guiopt F3 quit-dialog Save arms `QuitAfterSave=1` (GUIOPT.py:459–464) consumed on GUISAVE close (GUISAVE.py:311–318); F6 Full Screen checkbox → `setFullScreen` seam → `Video.setFullscreenMode` (GUIScript.cpp:11518–11524, GUIOPT.py:176–178) via new `optCheckbox.onPress`; F7 engine `setGamedaysAndHourToken` sets all 7 date tokens (GUICommon.py:115–131 + SetFullDateTokens :703–716), host clock seam calls it after setCurrentDateTokens.

Fixed r1627 (G1 complete, pinned in r1627-guimg-sequencer.test.js, 6 pins): GUIMG sequencer/contingency half ported — loadCondition/loadExclusions, openSequencerWindow (window 6 editor, P0/P1/P2), updateSpellList/buildSpellList/contTypePressed/levelIncrease/Decrease/contingencyHelpSpell/DeleteSpell1-3/HelpCondition/Target, contingencyOk (CastSpellOnCondition/Sequencer:Store with Resource1-3+SourceRef, learns Source+"d") /contingencyCancel, openContingenciesWindow (window 7 list + dispel, :818 quirk preserved), EE contingencies button in initMageWindow (:61–78). New plugin wrappers: applyNamedEffect extended with resref2/3/source (GUIScript.cpp:11815–11818), getEffects (:11932–11990), dispelEffect (:8547–8560), getSpellCastOn (:12334–12347), controlSetFont (:2537–2545); Spellbook.getMemorizedSpells (Spellbook.py:127–148).

Open (deferred): guiopt lows; fonts F1 PNG decode (PST/IWD2 scope), F2 TTF iconv, F3 rule-12 logs; core2 W6-3..W6-6 lows; sto F4-F6 lows; CRE-06 non-BG2 layouts. gamescript2 verified 627/629 actions + 426/426 triggers covered, sample deep-clean.

## Wave 5 (2026-11-30T20:00Z audit: CRE importer, save/load round-trip, world map, audio fidelity, missing-parts sweeps of Map/Scriptable/VVC+script links/GUIScripts) — fixed r1624 (commit pending); report [`audit-wave5-report.md`](audit-wave5-report.md)

Eight parallel audit subagents; raw reports in `grb-tmp/audit-{cre,saveload,worldmap,audio2,missing-map,missing-scriptable,missing-vvc-links,missing-guiscripts}.md`. 52 verified findings + verified-clean/disproven lists. Fixed this round (pinned in `packages/engine/test/r1624-wave5-pins.test.js`):

- WorldMap D1: `getEncounterLink` now uses the non-const flexible GetArea pass (WorldMap.cpp:361–366). Fixed in r1623 (f0ca8cd7).
- WorldMap D2: `DistanceScale*4` BFS accumulation and WorldMapControl trunc wrap mod 2^32 (WorldMap.cpp:296–297, GUIScript.cpp:2905/2920). Fixed r1623.
- Scriptable F1: `auraPolluted` emits the AuraCleansed feedback under FT_STATES (Scriptable.cpp:1634–1637). Fixed r1623.
- GAM SL-2 bestiary: parse/serialize + `importSavedGame` persist `game.beasts` (GAMImporter.cpp:281–288, 1164–1182). Fixed r1623.
- Audio A1: `soundDurationMs` trunc law incl. ACM /channels (SoundMgr.h:29–35, WAVReader.cpp:172–176); hoisted to module scope and exported for the pin. Fixed r1624.
- Audio A2: buffer-cache `disposable()` now reflects `buffersInUse` (SDLAudio.cpp:44–58). Fixed r1623.
- Audio A4: SDLAudio SetChannelPosition pan/distance ported engine-side (boot.js) + host `platform-web/audio.js` panners + `setPosition`. Fixed r1623/1624.
- GUIScripts G3: LUSpellSelection chargen memo mode (BG1/IWD2 wizard) — MemoBook toggle via MemorizePress (LUSpellSelection.py:386–420), known-spell listing (ShowKnownSpells :330–336), Done memorizes picks first (:253–258). Completed r1624.

Fixed r1625 (this round, pin in r1624-wave5-pins.test.js): GUIScripts G2 — ActionsWindow weapon-set row (SetupWeaponSets/SetOffHandButton/SelectWeaponSet(Ability), UAW_WEAPONSETS=15, OffhandRightPressed) + configure-bar row (SetupButtonChoices/customizationBar, UAW_CONFIGUREBAR=16, SettingButtons→SaveActionButton wrap) + new `GemRB.SetupQuickSlot` export (GUIScript.cpp:10850–10870) + ACT.CLEAR/RESTORE (ie_action.py:41–42); SL-1 PST/GemRB 5 quick-item slots in exportGame (GAMImporter.cpp:936–953); audio A3 stopLooping 1000 ms fade (SDLAudio.cpp:172–179, host `fadeOutSound`); Movable F2 rule-12 logs on null-area randomWalk/moveTo.

Open (deferred, owner-approved scope): GUIScripts G1 GUIMG sequencer/contingency half (GUIMG.py:420–839), G4–G14 mediums/lows; CRE-06 non-BG2 CRE versions (PST/IWD2/IWD/GemRB readers+writers); SL-3..SL-10 lows; audio A6–A7 (intentional loud ACM failures, rule 12) and A10 (OpenAL-beyond-SDL occlusion/pitch, recorded r1187); Map M1 (PST-gated). Missing-parts sweeps (Map 0 high/med, Scriptable 0 high/med, VVC/VEF/Projectile/GameScript-links 0 missing) recorded as verified clean in the raw reports.

Fixed r1625 (audio polish round, plan [`specs/audio-system.md`](specs/audio-system.md), pins `packages/engine/test/r1625-audio-polish.test.js` + `packages/platform-web/test/audio.test.js`): **A3** stopLooping = 1000 ms fade (`SDLAudio.cpp:172–179`, host `fadeOut`), **A5** 24+1 channel allocator with steal-oldest + reserved refusal (`SDLAudio.cpp:17,340,347–359`, `ChannelManager.cpp:38–52`), **A8** WAVReader zero-filled short-fmt fields (`WAVReader.cpp:139–143`), **A9** Ambient ieWord/ieDword wraps (`Ambient.cpp:13–21,33–40`), **M5** rule-12 boot WARNING + once-only DEBUG no-op audio proxies when no driver (no-op `switchPlayList` returns 0 so saves don't diverge — save-pipeline-real pin). A2/A4 were already fixed r1623/r1624.

## Wave 4 (2026-11-30T17:05Z full-project audit: host/platform, video/sprites, importers A/B, FX opcodes 0x00–0x1FF, dialog/journal, stats/classes, game core, GUI) — fixed r1622 (commit 053f76f8)

Ten parallel audit subagents verified the port against the GemRB oracle
(consolidated ledger `grb-tmp/all-audit-findings.md`; report
[`audit-wave4-report.md`](audit-wave4-report.md)). 140 verified findings; all but
the deferred set were fixed and pinned in r1622 (`r1622-wave4-lows.test.js` + 21
updated pin files). The live AR0601 BF1 combat-music race was root-caused to
`createMusicStream.hasProcessed()` ignoring pause state (music-audit F1) and fixed
in `platform-web/src/audio.js`. Full per-finding rows moved to
[`found-issues-archive.md`](found-issues-archive.md) (wave-4 section, newest
first). Deferred per owner decision: PST/IWD2-only rows (IA-5/7/8/9/10), dormant
IniSpawn INI ctor (GC-10), latent-on-BG2:EE rows (ST-3/ST-6/ST-10), iwd2 stun
(FA-6, logged), PST src-list (FB-17), PNG decode (V-12), H-13 doc-only, and the
host-side WebAudio-seam memory items L1–L8/F2–F4 — engine-side caches verified
bounded. Follow-up (same round): per-test-file RSS scan
([`test-memory-report.md`](test-memory-report.md), runner `grb-tmp/scan-test-mem.sh`)
showed 13 multi-boot real-disc files peaking 2–5 GB in one process; root cause was
each in-process `bootEngine` retaining the previous boot's memoized resource bytes —
fixed centrally: `createResourceCache` gained `dispose()` and `bootEngine` disposes the
previous boot's cache on re-boot (boot.js, `activeResourceCache`). With
`--test-concurrency=1` the full `GRB_TEST_DATA=1` gate now passes at the 2 GB heap cap
(5275/0). Further wave-4 deferrals fixed: ST-3 (InitActorTables clamp mutation via
`applyMaximumValues`), ST-6 (full LUProfsSelection prof-points law), GC-10 (IniSpawn INI
constructor), FA-1 remaining raw-dword color sites. Pins: `r1622-wave4-lows.test.js`
(16) + fxopcodes color pin.

## Wave 3 (2026-11-30 game-logic truthfulness sweep: combat, trading, thieving, scripts/party-AI, music/audio leaks, inventory, magic, progression, world/exploration) — fixed r1621

Eight parallel audit subagents verified the port function-by-function against the
GemRB oracle; every confirmed divergence was fixed and pinned in r1621 (high: INV-01
fxEquipItem slot-effect, INV-02 ITM qualifier offsets, M1 double ProjectileAnimation
decrement, PF-1 ClearSearchMapFor circle size, L1/L2 looping-audio leaks). All rows
moved to [`found-issues-archive.md`](found-issues-archive.md) (wave-3 section).
Residual deliberate deviations (W-2 self-click checker, W-4 addActor setSpeed,
FileCache 1 GiB budget vs disk spill, L4/L5 boot raw-cache retention, IniSpawn
I-1..I-5 dormant on BG2, SPL V2.0, STORV9.0, GUIScript store exports) are recorded
in `decisions.md` round 1621. Gates: `npm test` 5067/0, `GRB_TEST_DATA=1` 5282/0,
`GRB_TEST_EE=1` 5164/0.

## Wave 2 (2026-11-30T06:33:48Z sweep: CHU UI, audio, save/load, input/cursors, logging, broad) — fixed r1619 (high/med) + r1620 (deferred lows)

All high/med rows from the wave-2 sweep were fixed and pinned in
`r1619-wave2-fixes.test.js` (plus updated pins in are-writer / itm-decode / r1519 / r1364 /
r1547 / gui-cursor / gui-control-window / gui-windowmanager / time-input /
gamecontrol-input). The full rows moved to
[`found-issues-archive.md`](found-issues-archive.md). The deferred lows (V5–V7 and the
~20 CHU lows) were fixed in r1620 and pinned in `r1620-deferred-lows.test.js` plus updated
pins in gui-control-window / gui-controls / save-writing; residual deliberate deviations
are listed in `decisions.md` round 1620. Not-ported-by-design deviations are also recorded
in the archive: FATAL-without-abort logs in synthetic harnesses (CharGen/GameData),
upstream's own ARE tile-reader stride quirk.

## Verified clean in this sweep (no divergence found)

- 2026-12-06 (FX pin batches 12–16, r1800–r1804): dispel cluster + mirror image, the nine
  state/overlay rows, the two variable rows + `ForceVisible`/`ScreenShake`/`AttackSpeedModifier`/`WisdomModifier`,
  and `ApplyEffectCurse`/`AnimationIDModifier`/`Disintegrate`/`Item:RemoveInventory`/`WildSurgeModifier` —
  all faithful except FX-14 (ScreenShake vector signedness, fixed r1802).
- 2026-11-30 (wave 1): Store/StorePricing/StoreSession/Highlightable/Container/Door/InfoPoint vs oracle (line-level); GameScript census — all 629 actions + 426 triggers resolve; interpreter core, action queue, variable links, matching/targets, parser; combat attack chain, to-hit/AC, damage chain, CombatInfo, projectile hit path; party selection/join/XP/rest/orders/formation/Map lookup (see archive + audit reports).
- 2026-11-30 (wave 2, per audit reports): SoundMgr/MusicMgr/Audio Playback+Settings+Ambient(Mgr)+SpatialMonitor/MusicLoop/Interface audio init/Map playAreaSong+resolveTerrainSound/Game changeSong+weather; EventMgr dispatch law, NextEventWindow/DispatchEvent, DrawCursor/DrawTooltip chains, Window dispatch, Control action keys, GameControl keys/mouse/cursor, SDL translation + sdl-input adapter, Button hotkeys, TextEdit/TextContainer editing; Logging plumbing (levels, gates, formatting, error()→throw); SaveGameIterator CanSave/slot lifecycle, SaveGameAREExtractor, SAV archive, WMP, GAM parse/write, CRE round-trip, effect serialization V1/V2, versions/CHR; journal, dialog handler/DLG parse, worldmap, spawns, spellbook/Spell/SPL/EFF/PRO importers, inventory equip/loot, chargen/levelup/dual, 2DA/IDS/TLK/WED, timers, fog, VVC/VEF. Detail in each audit's "verified clean" section (session transcripts).

## Wave 9 full-coverage audit (2026-12-01 UTC — report [`audit-wave9-report.md`](audit-wave9-report.md); 8 verifier subagents, 521 files / 186 183 lines, raw reports in `grb-tmp/audit-w9-w9-*.md`)

Statuses are as of `d24630be`; the concurrent r1629 commits closed five of the thirteen HIGH rows
mid-wave. MED/LOW rows (45 + 87) are enumerated in the report; only the HIGHs and the ledger/hygiene
findings are repeated here.

- 2026-12-01T01:10Z · **HIGH** · GUI dispatch · `boot.js:370–429`, `:440–443` · `Interface.cpp:733,742,758,776,788,808`; `Game.cpp:1444,1668`; `Actions.cpp:2305` · **W9-UI-1 / W9-GUISC-1** GUI-script dispatch registry incomplete: 46/79 modules registered, alias layer only `exact ‖ lowerFirst`, so 17/38 engine `runGUI` pairs and 54/64 `keymap.2da` rows resolved to `null` + WARNING. **fixed r1632** (acronym alias index; the last two dead pairs are upstream no-ops — `Maze` is PST-only and `OpenIdentifyWindow` is upstream's own FIXME). Was **partly fixed r1629 (`5b620086`)** — 60 keys now, 181/799 upstream defs resolve (was 131/799); 14 probed pairs still dead.
- 2026-12-01T01:10Z · **HIGH** · keymap · `boot.js:5599–5660` · `KeyMap.cpp:125–126` · **W9-UI-2** `runKeymapFunction` hard-codes 5 rows and delegates the rest to a host hook: no path from a `keymap.2da` row to `resolveGUIScriptFunction`, so 25 `ActionsWindow.*Pressed` rows + `GUICommon.LocationPressed/ResolveKey`, `GUICommonWindows.HardPausePressed`, `MenuWindow.AIPress` cannot dispatch engine-side. · **fixed r1632** (every keymap row resolves through `resolveGUIScriptFunction`, the acronym alias index included)
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `GUIScripts/PortraitWindow.js` · `Interface.cpp:733` · **W9-GUISC-3** EF_PORTRAIT never repainted the HUD portraits (host supplied the pane). · **fixed r1629 (`5b620086`)**; `OpenPortraitWindow` still absent (MED).
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `ActionsWindow.js` (3 exports vs 93 upstream defs), `GUIScript.js:1360–1420` · `GUIScript.cpp:10509–10530,10563` · **W9-GUISC-4 / W9-UI-3** `setActionIcon` dropped `BindDictVariable("QuickSlotButton")` + `SetHotKey`, so customisation always targeted slot 0, the quickspell slot computed `undefined - 3`, F1–F12 never fired. · **fixed r1629 (`d24630be`)**, verified (`GUIScript.js:1390,1432,1463,1752`); the folded 3-export architecture stays a documented structural deviation.
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `boot.js` EF_* dispatch · `Interface.cpp:758,776,808`; `Actions.cpp:5434,5896`; `Game.cpp:711` · **W9-GUISC-5** forced store / chapter text screen / ShowMap / GenerateMaze did nothing. · **3 of 4 fixed r1629** (GUISTORE, TextScreen, GUIMA registered); **`Maze` disproven for the BG2:EE target** — `Maze` exists only in `GUIScripts/pst/Maze.py`, so upstream's `PyImport_ImportModule("Maze")` fails on BG2/EE exactly as the port's logged refusal does (r1632).
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `Game.cpp:1668` path · `Game.cpp:1668` · **W9-GUISC-6** party-overflow "party is full" prompt never appeared (`PartyReform.OpenReformPartyWindow` unresolved). · **fixed r1629**
- 2026-12-01T01:10Z · **HIGH** · GUIScripts · `Start2.js:80`, `TextScreen.js:297` · `bg2/StartOpt.py:56–71`; `TextScreen.py QuitGame` · **W9-GUISC-2** main-menu **Options** dead-ends and the credits screen never quits — `StartOpt` and `QuitGame` have no port at all. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · GUIScripts alias · `boot.js:440–443` · `KeyMap.cpp:126` (`Toggle_AI → MenuWindow.AIPress`) · **W9-GUISC-28** the single-character lowercase alias cannot bridge an acronym (`AIPress`→`aIPress` vs export `aiPress`) → the BG2:EE `A` key is dead even with the module registered; same class latent for `GetGUISpellButtonCount`/`GetACBonuses`. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · Scriptable actor · `Scriptable/Actor.js:2902`, consumers `:4225`, `:4427`, `:4437`; `GameScript/Matching.js:215` · `Actor.cpp:11482–11505,7283,7297,6261` · **W9-SCRIPTABLE-1** invisibility/sanctuary/stealth mechanically inert: the real `isInvisibleTo` (port `:7466`) is never consulted by `getDefense` (attacker-invisible DEX strip, self-invisible +4 AC), `validTarget(GA_NO_HIDDEN)` or script matching — a `() => false` stub default is used. Still open from wave 7 F2. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · effects/spell · `core/Spell.js:407,447` · `Spell.cpp:126–127` · **W9-EFFECTS-1** `playDirectional` is never installed by boot (and drops `SFXChannel::Casting`): no spell casting sound ever plays and `caster.castingSound` is never set. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH** · journal · `core/Journal.js:33–47,97–112`; supplier `core/Game.js:200–203` · `Game.cpp:1068–1097`; `Interface.cpp:3040–3042`; `Actor.cpp:1570–1575` · **W9-GAMESCRIPT-1** journal feedback dead end-to-end: `hasMiscFeedback`/`getString`/`getStringSound`/`emit` are silent-default constructor seams, `services.journalOptions` is spread but set nowhere, `emit` has no consumer → "Journal updated" text + sound never appear; the pinning test injects the seams, hiding it. · **fixed r1632**
- 2026-12-01T01:10Z · **HIGH→MED (per-path analysis, kept for traceability)** · GUI events · `boot.js:4131–4135, 5137–5160` · `Interface.cpp:737–744,774–778`; `GameControl.cpp:2176` · **W9-UI-4** host stand-ins for two engine dispatch mechanisms (`EF_OPENSTORE`→`storeEvents.onOpen` before `setEventFlag`; `ActionsWindow.UpdateActionsWindow`/`SelectionChanged`→`guiHooks`) plus a faked `getWindow("ACTWIN")`. · **fixed for the EF_OPENSTORE half r1632** (the two HUD projections stay documented interim)
- 2026-12-01T01:20Z · **HIGH (ledger integrity)** · ledgers · `port-manifest{,.unverified,.done}.json` · — · **L-6** 492 entries / 215 targets: 25 dangling targets (10 point at the deleted `packages/core/src/formats/*`), 101/407 `done` entries list **no test**, 38 `notes` still cite the deleted `@grb/core`/`@grb/sim`, 61 `done` entries are `portPercent < 100` (three at 0: `GameControlDefs.h`, `GUIFactory.h`, `Slider.h`), 161 entries have no `target`. · **fixed r1632** (0 dangling, 0 stale notes, 159 mirror targets backfilled; the portPercent/test sub-claims do not reproduce on the current split ledger)
- 2026-12-01T01:20Z · **LOW (repo hygiene, rule 16)** · repo root · `scratch-textarea.js` · — · **L-7** a scratch probe is committed at the repo root although its own header says "not committed"; it is the only root-level `.js`. · **fixed r1632** (removed)
- 2026-12-01T01:20Z · **MED (rule 12, measured)** · whole tree · 148 `catch` blocks scanned · rule 12 · **L-4** 55 `catch` blocks log nothing (41 in hosts/platform adapters that must log via `mainLogger.event`/the injected hook; engine hits `GameData.js:233`, `MainLogger.js:103`, 7 `.catch(()=>{})` in `boot.js`). · **fixed for the engine + live host r1632**; the remaining platform-adapter catches are lookup-miss contract paths (see `known-issues.md`)
- 2026-12-01T01:20Z · **MED (rule 8, measured)** · tests · 826 test files vs 521 source files · rule 8 · **L-5** 89 source files are mentioned by no test; ~14 are gameplay-relevant (`GUIScripts/BGCommon.js`, `ImportGame.js`, `core/VarFile.js`, `EnumFlags.js`, `ResourceMgr.js`, `ServiceCache.js`, `Video/RgbaCanvas.js`, `plugins/GUIScript/Python*.js`, …). · **fixed for the gameplay-relevant sources r1632** (6 new pins); the rest are comment-only placeholders or bodyless media decoders

## 2026-12-06 · r1821 — GameControl.cpp closes: one unwired seam, four stale spans (fixed)

Phase-1 item 1.7 ([audit](audit-gamecontrol-2026-12-06.md) §5). 96 rows, **0 flags, 0 unresolved, 1
folded**; depth 65.8 % of the file's 66.5 % ceiling (1950 body LOC of 2931), i.e. 98.9 % of reachable.
GC-1/GC-2 moved to the archive; CIT-1 is the new open class.

| id    | Sev              | Port                 | Finding                                                                                                                                                                                                                                                                                                                                                                                  | Status                                                                                     |
| ----- | ---------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| CIT-1 | P4 (measurement) | every audited `.cpp` | `port-depth --cite-outside` reports 369 doc cites that overlap none of the upstream spans their JS body is paired with, in 26 files (Interface 157, FXOpcodes 52, Actor 47, IWDOpcodes 30, EffectQueue 23, Map 12, SDL20Video 11, …). Each is a question, not a verdict: a sub-rule cite or a seam borrowing a law is legitimate, but GameControl's four wrong spans were found this way | open — triage per file in the plan's §4 order; the mode never edits and never fails a gate |

## 2026-12-07 · r2043 — PST's level-up page: one disproven suspicion, two areas verified clean

| id  | Sev           | Port                      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Status    |
| --- | ------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| P-1 | — (disproven) | `core/LevelUp.js:240–305` | Reading `prepareLevelUpActor`'s local `classes` map (`{name, level: newLevel, diff}`) suggested the object handed to `GUIScripts/LevelUp.js` dropped `newLevel`, which would have made `getNewSpells` read a `"undefined"` row and every level diff `NaN`. **Wrong**: the function _returns_ `check.classes` (`:305`), which carries `newLevel` (`canLevelUp` builds `{name, level, newLevel, idx}`, `:233`); the local map only feeds the core HP/save/THAC0/lore helpers. No change made. | disproven |

Verified clean (one line each, so later rounds do not re-audit blindly): `GUIScripts/LUCommon.js`'s
`getNextLevelExp`/`getNextLevelFromExp` against `LUCommon.py:15–25,250–260` (PST's own
`GetNextLevelExp` is a _different_ law — `pst/GUIREC.py:425–436`, and the port keeps them apart);
`GUICommon.getClassRowName` against `GUICommon.py:342–356` (clastext row name, not the Classes row).

## 2026-12-07 · r2044 — `TextContainer.cpp`'s five flagged rows read: one wrong doc claim, no code gap

| id    | Sev             | Port                                      | Oracle                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                     | Status                                      |
| ----- | --------------- | ----------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| GUI-7 | LOW (doc truth) | `core/GUI/TextSystem/TextContainer.js:83` | `TextContainer.cpp:50–79` (`LayoutInFrameAtPoint`) | The port's font guard was commented "upstream asserts a font (TextContainer.cpp:46)". Upstream asserts no font: it dereferences the holder `LayoutFont()` answers and asserts only the region sizes it computes (`:60, :64, :71, :75`); `:46` is inside `LayoutFont`. A reader following that comment would look for an assert that does not exist — the guard is a rule-12 seam addition, and now says so. | fixed r2044 (comment only; the guard stays) |

The same read settled 26 drifted cite ranges in the file (the plan's GUI-5 class: the port was written
against an older revision of the oracle). `port-depth --cite-outside` now reports **0** cites outside
their row's span for `TextContainer.cpp`, down from 7. Two doc blocks legitimately cite two spans at
once (`TextSpan`'s two ctors `:24–27`/`:29–32`, `DidFocus`/`DidUnFocus` `:816–826`) and are left as
they are; the census pairs each with one overload, so its own mismatch report will keep listing them.

## 2026-12-07 · r2045 — `TextArea.cpp`'s single flag read: the selection index is convention-free

Verified clean, so no row: `TextArea::SpanSelector`'s option index. Upstream derives it by walking
`subViews.rbegin()` in `OnMouseUp` (`:193–197`) **and** resolves it through the same reverse iterator
in `TextAtIndex` (`:160–169`), so the two cancel — a click selects the span it landed on whichever
way the array is ordered. The port indexes `spans` forward in all four places (`textAtIndex`,
`makeSelection`, `onMouseUp`, `onKeyPress`), which is the same behaviour and one invariant fewer;
`r2045-textarea-gui-rows.test.js` pins it, including the last-span case that a one-sided reversal
would break. The census's SHALLOW flag on `OnMouseUp` is the compression, not a dropped branch.
The 17 drifted cite ranges the read settled are the already-recorded GUI-5 class, not a new finding.

## 2026-12-07 · r2046 — `Window.cpp`'s two flags read: both documented folds, 15 more cites settled

Verified clean, so no row: `Window::TrySetFocus` (`:293–314`) — the port's `setFocused` implements
upstream's three exits in the same order (same target; the target cannot lock; the current focus
cannot unlock) and folds the transition into `#changeFocus`, which calls the old view's `DidUnFocus`
before the new one's `DidFocus`; and `Window::RegisterHotKeyCallback` (`:629–644`) — upstream's
find-then-erase before `HotKeys[key] = std::move(cb)` is dead against a `std::map`, so the port's
`hotKeys.set` is the same law, with the `key < ' '` refusal (`:631–633`) preserved and now pinned.
`r2046-window-gui-rows.test.js` holds both. The 15 cite ranges the read re-derived are the recorded
GUI-5 class (`Close` `27–46` → `31–52`, `DidDraw` `191–213` → `181–210`, `DispatchEvent` `489–611` →
`485–616`, …): the file's doc-block mismatch count is now 0, while `--cite-outside` keeps listing 16
cites that are deliberate cross-references inside `DispatchEvent`'s and `onMouseLeave`'s blocks.

## 2026-12-07 · r2047 — `IWDOpcodes`'s 63 uncited handlers: stale spans and one wrong factory cite (`fixed r2047`)

The plan's §10 item 3 had depth (not coverage) left, so the round began with the census:
`node scripts/port-depth.mjs plugins/IWDOpcodes/IWDOpcodes.cpp` → **113 rows, 50.8 %, bound=112/113,
SHALLOW=1, UNCITED=63**. The 63 were not missing documentation — every handler had a doc comment — but
**55 carried a stale `File.cpp:a–b` range** (the plan's GUI-5 drift class: written against an older oracle
revision) and **8 carried none at all** (the eight IWD2 skill modifiers, which shared one factory). `fx_chill_touch` read `:480–487` where the function is `:485–492`;
`fx_umberhulk_gaze` read `:907–950` where it is `:920–972`; `fx_zombielord_aura` read `:952–1000` where it
is `:976–1030`.

| Id    | Severity | Port location                                               | Oracle                                                          | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status        |
| ----- | -------- | ----------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| IWD-2 | P4       | `plugins/IWDOpcodes/IWDOpcodes.js` `skillHandler` (removed) | `IWDOpcodes.cpp:1943–2006` (eight `STAT_MOD` handlers)          | The eight IWD2 skill modifiers were one shared `skillHandler` factory whose comment cited `IWDOpcodes.cpp:1149–1247`; the real spans are `1943–1948`, `1953–1958`, `1961–1966`, `1969–1974`, `1977–1982`, `1985–1990`, `1993–1998`, `2001–2006` — the cite was wrong by ~800 lines and, being shared, could not be right for any of them. Replaced by the eight handlers written out 1:1 in upstream order, each with its own cite; behaviour is unchanged and `batch58-iwdopcodes.test.js` (whose title carried the same stale range) pins all eight `NewStat` calls.                                                                                    | `fixed r2047` |
| IWD-3 | P4       | `plugins/IWDOpcodes/IWDOpcodes.js` (83 handler doc blocks)  | the per-function spans the census derives from `IWDOpcodes.cpp` | 83 handler doc comments cited a range that was not their function's true span; in 55 of them (exactly the UNCITED rows that were not the skill modifiers) the cited range did not even contain the body (GUI-5 drift). Re-derived from the census `name → span` map, not by hand: every doc cite replaced with the function's true span. `port-depth … --cite-outside` for the plugin is down to **2** cites, both deliberate: `fx_barbarian_rage`'s body cites `:2903` (`static const ResRef FatigueRef`, declared above the handler) and `fx_shroud_of_flame2`'s cites `:1463` (`resref_sof1`/`resref_sof2`, `:1460–1464`); both doc blocks now say so. | `fixed r2047` |

Verified clean, so no row: the plugin's single SHALLOW flag, `ChillTouchPanic`
(`IWDOpcodes.cpp:496–515`), is a compression, not a dropped branch — upstream's `if (fx->Parameter2)`
/`else` becomes one `const state = fx.Parameter2 ? … : …`, its `TimingMode` and `HasFeature` arms are
both present, and the JS body carries **more** branch points than upstream (4 vs 3). It trips the flag on
the LOC ratio alone (5 vs 15 lines, because upstream spreads one statement per line), which is the
instrument's documented bias, not a port gap. The census's `bound=112/113` is also expected: the 113th row
is the `nullptr` terminator of the `EffectDesc` table (`IWDOpcodes.cpp` table row 280), not a handler.

## 2026-12-07 · r2048 — `View::SetFrame`'s fold was not faithful (`fixed r2048`)

The plan's §8 items are read file by file, and `core/GUI/View.cpp` was read twice already: r1931 read six
flagged rows (`IsDisabledCursor` and `RemoveSubview` were real gaps) and r1935 swept the file's 24 UNCITED
bodies, fixing `ResizeSubviews`' missing trailing `MarkDirty` (GUI-6). One row of those reads was accepted
too quickly, though — `SetFrameSize` (:621–632) was called "a delegation to `setFrame`, which does the
clamp/ResizeSubviews/SizeChanged order" — and `setFrame` is not upstream's shape.

| Id     | Severity | Port location                                                     | Oracle             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status        |
| ------ | -------- | ----------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| VIEW-1 | P4       | `core/GUI/View.js` `setFrame` / `setFrameOrigin` / `setFrameSize` | `View.cpp:604–632` | The port folded `SetFrame` (`:604–608`) into one method, which lost three upstream details: (1) `OriginChanged(oldP)` (`:618`) was never called — a virtual with **no overrides anywhere in GemRB** (`View.h:116`), so nothing was drawn wrong, but the hook was simply absent; (2) the fold had **no early returns**, so a `setFrame` with an unchanged frame still ran `markDirty()` — upstream returns from `SetFrameOrigin` (`:612`) and from `SetFrameSize` (`:623`) before touching `dirty`, so a no-op move repainted an unchanged view here; (3) the size comparison used the **clamped** size, while upstream compares the raw request (`:623`) and clamps afterwards (`:626–627`), so a permanently-negative request re-runs the body — and fires `SizeChanged` — on every call upstream (kept, and now pinned). The three methods are now upstream's two steps with their own early returns and dirty rules; `ResizeSubviews` still supplies the `MarkDirty` (`:601`) that makes any real size change dirty. | `fixed r2048` |

Verified clean, so no row: the file's four remaining census flags are all read — `MarkDirty` (`:79–90`) is
upstream's two overloads behind one optional-argument method (the region is unused upstream too: "this
method takes the dirty region so the framework exists"), `DrawBackground` (`:204–235`) keeps its whole law
(the `rgn` branches are dead — `Draw` is the only caller and passes `nullptr`, `:258`; the port always clips
with the drawing frame, a documented deviation), `Draw` (`:237–308`) is a compression plus the extracted
`#drawViewDebugOverlay`, and `ContainsView` (`:534–553`) drops upstream's direct-child test because the
recursion answers it (`subView->ContainsView(view)` checks `this == view` first). `--cite-outside` reports
six cites in the file, all deliberate: four are paired doc blocks that name two upstream functions at once
(`ConvertPointToWindow`/`FromWindow`, `ConvertRegionToWindow`/`FromWindow`, `ConvertRegionToScreen`/
`FromScreen`, `ConvertRegionToSuper`/`FromSuper`) and two are `DirtySuperViewRegions` (`:162`) named inside
`markDirty`'s comment. The census's STUB flag on `SetFrameSize` disappeared with the fix (43.0 → 44.2 %).

## 2026-12-07 · r2049 — `Interface.cpp`'s ten census flags, and the census's forwarding blind spot

The plan's §4/§7 core set is closed, so this round's file came from the census rather than the plan's order:
`core/Interface.cpp` carried the largest flag count left in the engine (12 flags over 10 of its 166 rows,
49.4 % depth). Nine of the ten rows are the port's **structure**, not gaps — the file's law is split across
named functions that each carry their own cites, and the census pairs a row with one function:

| Row (span)                          | Flag                  | What the read found                                                                                                                                                                                                                                                        |
| ----------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Interface` (`:281–674`)            | FEATURE-DROP ×3       | `HAS_PARTY_INI` / `HAS_BEASTS_INI` are read in `boot.js:7009,7023` (the `INIparty`/`INIbeasts`/`INIquests` block, `Interface.cpp:572–606`) and `IWD2_DEATHVARFORMAT` in `Interface.js:1279` — the constructor's feature block was factored into named functions.           |
| `ReadGameTimeTable` (`:896–916`)    | SHALLOW               | law holder is `TimeStruct.readGameTimeTable` (boot calls it at `boot.js:2655–2666`), which reads all six keys; the Interface row resolves the thin wrapper.                                                                                                                |
| `InitAudio` (`:1095–1151`)          | SHALLOW               | split into six cited steps (`initAudioDriver` `:1097–1106`, `initAudioMusicManager` `:1108–1112`, `initAudioMusicList` `:1114–1122`, `initAudioResdata` `:1124–1133`, `initAudioSoundChannels` `:1136–1140`) plus the tail; every log, feature and throw is present.       |
| `GetString` (`:1376–1379`)          | OVERLOAD              | the port implements the `ieStrRef` overload (`Interface.js:1780`); the `HCStrings` form is upstream's one-line `GetString(DisplayMessage::GetStringReference(idx), flags)`, and the port composes the two steps at its call sites (`getStringReference` then `getString`). |
| `LoadGemRBINI` (`:1497–1604`)       | SHALLOW, FEATURE-DROP | three homes: `loadGemRBFeatures` (`:1584–1591` + `MaximumAbility`/`INIConfig`/`TextCursorBAM`), `loadGemRBINIScalars` (`:1529–1603`, which is where `PST_STATE_FLAGS` lives), and boot's resref/tooltip/palette consumers. See **IF-1** for the one key with no consumer.  |
| `Roll` (`:2250–2265`)               | SHALLOW               | the law is `RNG.roll` (`RNG.js:216–227`) with the cites; the Interface wrapper is a delegation.                                                                                                                                                                            |
| `GetMessageLabel` (`:3024–3027`)    | UNCITED               | the cite is there; the census followed the one-line forwarder into `getScriptingControl` and searched that body. Instrument bug — **LB-4**.                                                                                                                                |
| `GetMessageTextArea` (`:3029–3032`) | UNCITED               | same, plus the two getters carried duplicated doc blocks (an earlier dedupe left two lines); the duplicate is gone.                                                                                                                                                        |
| `ReadItem` (`:3221–3227`)           | OVERLOAD              | the port resolves the _fill_ overload (the 4-line allocator/free wrapper is the fold), `Interface.js:3311–3325`, with the expiry, gold-charge roll and resolve/sanitize order.                                                                                             |
| `SanitizeItem` (`:3298–3354`)       | SHALLOW, FEATURE-DROP | delegation: the law holder is `Inventory.sanitizeItem` (`Inventory.js:143–187`), which carries all three features and the `SanitizeCharges` tail (`:3260–3292`).                                                                                                           |

| Id   | Severity | Port location                              | Oracle                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Status        |
| ---- | -------- | ------------------------------------------ | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| LB-4 | P4       | `scripts/port-depth.mjs` `followForwarder` | the census instrument | When a row's JS is a one-line shim (`function roll(d, s, a) { return rollRNG(d, s, a); }`), `followForwarder` measures the **callee** — correct for depth — but the cite check then searched only the callee's body, while the cite that names the upstream function sits in the shim's own doc block. Every faithful delegation therefore read as UNCITED (`GetMessageLabel`/`GetMessageTextArea` here; `Roll` survived only because the callee's body carries its own cite). The shim's doc block now counts when it names this row's span, and the hop count stays bounded by `FORWARD_LIMIT`. Pinned in `scripts/port-depth.test.js`. | `fixed r2049` |

## 2026-12-07 · r2050 — `FXOpcodes`'s eight census flags: all instrument, and the opcode path's missing helper text

After `Interface.cpp` (r2049), `plugins/FXOpcodes/FXOpcodes.cpp` carried the next-largest flag set: **8 flags
over 334 rows** at 48.3 % depth. Every one of them read as an artefact of how the census pairs a row with a
body — there is no missing opcode behaviour in the file. The rows:

| Row (span)                        | Flag                  | What the read found                                                                                                                                                                                                                                                            |
| --------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CharismaModifier` (`:1264–1291`) | SHALLOW, FEATURE-DROP | registered as `wrap(makeMainStatModifier(IE_CHR, chrPre))`; the PST de-dup/`Friends` dice law is in `chrPre` (`handlers.js:274–290`), which checks `PST_STATE_FLAGS`. Factory row — the census measured only the factory body.                                                 |
| `StrengthModifier` (`:2340–2373`) | SHALLOW, FEATURE-DROP | `wrap(makeMainStatModifier(IE_STR, strPre))`; the IWD 18/00 clamp and the STREXTRA tail are in `strPre` (`:253–265`, `IWD_MAP_DIMENSIONS`) and `handleMainStatBonus`. Same factory artefact.                                                                                   |
| `State:Diseased` (`:3151–3259`)   | FEATURE-DROP          | the `RULES_3ED` arm is real and ported — in `diseaseSlowArm` (`:838–855`), called from the handler. The **opcode** census path never filled `helperText`, so a flag moved into a named helper was reported as dropped (the r1954 fix covered only the regular path). **LB-5**. |
| `State:Panic` (`:1868–1918`)      | FEATURE-DROP          | the `IWD_MAP_DIMENSIONS` choice between `RunAwayFrom` and `RunAwayFromNoInterrupt` lives in boot's `panicFlee` seam (`boot.js:2988–3013`), which the handler calls through `ctx`; a service seam the census cannot follow.                                                     |
| `DetectAlignment` (`:3789–3846`)  | SHALLOW               | body is 22 JS loc / 5 branches against 45/14, all fourteen upstream branches present (the `GFFlags::ENHANCED_EFFECTS` icon arms are the two `addPortraitIcon` cases); the difference is one statement per line upstream.                                                       |
| `RemoveCreature` (`:5196–5223`)   | SHALLOW               | JS carries **more** branches (10 vs 4) because the port spells out the level/`IsPartyMember`/`GetCurrentArea` guards upstream folds into `RemoveActor`.                                                                                                                        |
| `State:Silenced` (`:2184–2201`)   | SHALLOW               | the eye-of-fortitude prelude is the shared `eyeOfFortitude` helper (`:552–558`), so the handler is three lines; upstream's twelve are the same three plus the inlined prelude.                                                                                                 |
| `State:Stun` (`:2397–2434`)       | SHALLOW               | all eight branches present (dead, cutscene, bloodrage, eye-of-fortitude abort, the `Parameter2 == 2` power-word delegate, the `IWD2_SCRIPTNAME` icon choice, `SS_AWAKE`); the LOC gap is `eyeOfFortitude` + `powerWordStunIwd2` being named calls.                             |

| Id   | Severity | Port location                            | Oracle                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Status        |
| ---- | -------- | ---------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| LB-5 | P4       | `scripts/port-depth.mjs` `censusOpcodes` | the census instrument | The opcode path built its `js` records with `jsFunctionMetrics` and went straight to `flagsFor`, never running `helperBodiesFor` — so every flag a handler moves into a named helper (the port's normal factoring: `diseaseSlowArm`, `eyeOfFortitude`, `powerWordStunIwd2`) counted as FEATURE-DROP, exactly the false positive r1954 fixed on the regular path. The opcode path now fills `helperText` too, and a **factory** row also reads the identifiers its factory call receives (`parseHandlerExpr` gained `args`), because the law of `makeMainStatModifier(stat, pre)` lives in `pre`. `FORWARD_LIMIT`-style bounds kept (8 helper bodies, same as the regular path). | `fixed r2050` |

The same census pass over the other two opcode plugins found `plugins/PSTOpcodes/PSTOpcodes.cpp` carrying the
GUI-5 drift class in miniature: the file was written against an older oracle revision, so **19 handler doc
spans were stale** (`fx_prayer` cited `:573–600` where the function is `:1073–1105`, `fx_jumble_curse`
`:660–686` → `:1206–1232`, `fx_speak_with_dead` `:688–700` → `:1237–1250`), which is what put three rows in
UNCITED while their bodies were faithful. All 19 were re-derived from the census `name → span` map, so the
plugin now reads **`clean`** — 0 flags over 23 rows — with `--cite-outside` at 0 as well. `IWDOpcodes` was
already clean from r2047 and is unchanged by LB-5 (its one SHALLOW row is the recorded compression).

## 2026-12-07 · r2051 (read only) — `core/Game.cpp`'s five SHALLOW rows are compressions, and one near-miss

`core/Game.cpp` (108 rows, 52.4 % depth) carried five SHALLOW rows and all five are faithful one-liners in
JS against a spelled-out loop upstream: `GetGlobalActorByGlobalID` (`:207–220`) is two `.find`s,
`GetPartySize` (`:510–523`) is `.filter(isAlive).length`, and `DelPC`/`DelNPC` (`:259–290`) are the splice
plus the same `-1` guards. No row here is work.

**The near-miss is worth recording.** `GetPC(slot, onlyAlive)` (`:222–237`) looks like "the slot-th alive
PC" — `for (pc : PCs) { if (IsAlive(pc) && !slot) return pc; --slot; }` — and that reading would have made
the port's `getPC(slot, true) = pcs[slot] if alive` wrong for every party with a dead member. It is not:
`slot` is `size_t`, so the `--slot` on a dead member **wraps to SIZE_MAX** and the `!slot` test can never
pass again — the dead member consumes the slot and the call answers null, which is exactly what the port
does. r1694 had already pinned this ("DISPROVEN: getPC(onlyAlive) indexes the array, the dead consume a
slot", `r1694-truthfulness-highs.test.js:114–129`), and the re-read agrees with it; the trap is that a
C++ unsigned decrement carries a law that the JavaScript spelling cannot show, so the pin stays as the
guard against a later "fix" that reads the loop without the type.

## 2026-12-07 · r2051 — the party/actor/map corpus's 19 remaining core flags: all factoring

Continuing the census order after `Interface.cpp` (r2049) and the opcode plugins (r2050), the next three
core files carried 14 flags between them — `core/Map.cpp` (5), `core/Scriptable/Actor.cpp` (5, one of them
the constructor's FEATURE-DROP) and `core/Inventory.cpp` (4). Every one is the port's **factoring**, and the
read is recorded so the next census pass can skip them:

| Row (span)                                     | Flag         | Where the law actually lives                                                                                                                                                                                                                                    |
| ---------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Map::SelectObject` (`:86–142`)                | SHALLOW      | same branch count as upstream (13); the JS is one statement per branch instead of upstream's block-per-case.                                                                                                                                                    |
| `Map::GetColor` (`:159–174`)                   | SHALLOW      | a getter over `this.Background` — one line, the same law.                                                                                                                                                                                                       |
| `Map::UpdateScripts` (`:424–646`)              | SHALLOW      | the body is complete but its two long limbs are extracted: `#updateMovement` (the `DoStep`/speed/dialogue walk) and `#updateInfoPoints` (`Map.cpp:610–646`), both cited at the call.                                                                            |
| `Map::GetActorCount` (`:1987–1999`)            | SHALLOW      | `actors.filter(...).length`.                                                                                                                                                                                                                                    |
| `Map::GetScriptableByDialog` (`:2098–2126`)    | SHALLOW      | JS has **more** branches (10 vs 4) because the port spells out the dialog-resref/`IsPartyMember` guards.                                                                                                                                                        |
| `Actor::Actor` (`:261–290`)                    | FEATURE-DROP | the one "dropped" token is `GameType`, i.e. `CFGCache.currentGameType != core->config.GameType` — the documented **AC-1** deviation (r1954): the tables are re-derived per boot instead of gated, and the field is kept for struct parity (`Actor.js:172–178`). |
| `Actor::OverrideVVC` (`:1289–1322`)            | SHALLOW      | JS has more branches (11 vs 6): the py-generated `ov_*` table is replaced by the `OV` map plus explicit arms.                                                                                                                                                   |
| `Actor::UpdateDrawingState` (`:8568–8604`)     | SHALLOW      | the vfx loop is `updateVvcCells` (the full body: disable-overlay skip, `SequenceFlags`/`STATIC` reposition, end-reached dict erase, `P_RELEASE`), and this method is upstream's three-step order around it.                                                     |
| `Actor::GetSoundFolder` (`:9217–9239`)         | SHALLOW      | JS has more branches (12 vs 3) for the same `soundfolders.2da` walk.                                                                                                                                                                                            |
| `Actor::GetArmorSkillPenalty` (`:11380–11427`) | SHALLOW      | one-line delegation to `getArmorSkillPenaltyParts`, which carries the whole out-param body (third-edition gate, proficiency zeroing, magical `-1` clamp, shield proficiency); pinned by `batch62-actor.test.js:294–313`.                                        |
| `Inventory::Init` (`:74–87`)                   | SHALLOW      | field initialisation, one statement per member.                                                                                                                                                                                                                 |
| `Inventory::HasItemInSlot` (`:233–246`)        | SHALLOW      | same four branches, `?.` spelling.                                                                                                                                                                                                                              |
| `Inventory::GetWeaponSlot` (`:1257–1261`)      | OVERLOAD     | the overload pair; the port keeps `getWeaponSlot()` and the renamed `getWeaponSlotFromQuick` the census already lists as the sibling row.                                                                                                                       |
| `Inventory::GetEquipExclusion` (`:1896–1909`)  | SHALLOW      | same two branches.                                                                                                                                                                                                                                              |

No row here is work, so the round's only change is this record (plus the `Game.cpp` near-miss above).

**Where the census stands after r2044–r2051** (`port-depth --all --seams`, 23 files, **66 flags**): every
file with three or more flags has now been read — `core/Interface.cpp` 10, `FXOpcodes` 7, `Game` 5, `Map` 5,
`Actor` 5, `View` 4, `Window` 4, `Inventory` 4, `TextContainer` 3 — and none of those reads found a real gap
except `Interface`'s **IF-1** (then open, blocked on display creation moving into the engine — closed in r2053, below). What is left is
nine files with one or two flags each: `GameData` (2), `GameScript` (2), `Button` (2), `TextArea` (2),
`VFS` (2, read at r1822), `Console` (1), `EventMgr` (1, read r1934), `ScrollBar` (1), `Slider` (1),
`Projectile` (1), `Spellbook` (1), `TTFFont` (1), `TTFFontManager` (1) — the next census-sized round.

## 2026-12-07 · r2052 — the last thirteen files' flags read: the census is now fully accounted for

The sweep's tail: eighteen flags over thirteen files, one or two each. Sixteen are the same shapes the
bigger files showed (compressions, extracted limbs, documented deviations, overload pairs), one is a small
real doc defect, and one is a census parsing limit worth writing down.

| Row (span)                                      | Flag     | Where the law lives / what it is                                                                                                                                                                                                                                  |
| ----------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GameData::GetEffect` (`:211–235`)              | SHALLOW  | a lookup over `effectNames`/`effectIds`; same branches.                                                                                                                                                                                                           |
| `GameData::GetSpecialSpell` (`:717–747`)        | SHALLOW  | two lines, three cites — a `??` chain over the special-spell map.                                                                                                                                                                                                 |
| `GameScript::FindLink` (`:1285–1298`)           | SHALLOW  | three branches vs two, `.find` spelling.                                                                                                                                                                                                                          |
| `GameScript::printFunction` (`:1333–1339`)      | OVERLOAD | the 3-arg form; the port implements the 2-arg form in `ScriptTables.js:54–62` (cited `:1323–1331`) and the 3-arg one composes it.                                                                                                                                 |
| `Button::IsAnimated` (`:338–353`)               | SHALLOW  | same four branches.                                                                                                                                                                                                                                               |
| `Button::SetPicture` (`:598–614`)               | SHALLOW  | JS has **more** branches (7 vs 2): the port spells out the `PICS`/`Unpressed`/`Pressed` arms upstream writes as a table.                                                                                                                                          |
| `Console::Console` (`:13–40`)                   | SHALLOW  | constructor initialisation, one statement per member (`:18–22` are the five `enabled` bits set inline).                                                                                                                                                           |
| `EventMgr::KeyEventFromController` (`:115–139`) | SHALLOW  | read clean at r1934; the mapping table is the JS `controllerKeyMap`.                                                                                                                                                                                              |
| `ScrollBar::AxisPosFromValue` (`:71–84`)        | SHALLOW  | the GUI-14 fix (r1943) — the Point-returning axis law, pinned by the horizontal-bar test.                                                                                                                                                                         |
| `Slider::DrawSelf` (`:22–36`)                   | SHALLOW  | the knob/slider two-arm draw, the same two branches.                                                                                                                                                                                                              |
| `TextArea::OnMouseUp` (`:187–202`)              | SHALLOW  | the r2045 read: the forward/reverse iterator pair cancels.                                                                                                                                                                                                        |
| `TextArea::DidUnFocus` (`:589–594`)             | UNCITED  | **real doc defect, fixed**: the joint `DidFocus / DidUnFocus` block wrote its second range as a bare `+ 589–594`, which the cite parser does not read, so the row looked uncited. Both ranges now carry the file name (and the parser limit is noted in the doc). |
| `Projectile::SetTarget` (`:835–839`)            | OVERLOAD | the recorded overload merge from §4 row 1.8 (r1778).                                                                                                                                                                                                              |
| `Spellbook::GetSpellInfoSize` (`:986–1003`)     | SHALLOW  | five lines vs fifteen, same three branches.                                                                                                                                                                                                                       |
| `VFS::BundlePath` (`:135–164`)                  | SHALLOW  | the CFBundle path walk; §6 row 1 (r1822) recorded the OS surface as the injected filesystem seam.                                                                                                                                                                 |
| `VFS::readonly_mmap` (`:625–633`)               | STUB     | the memory-map accessor has no JS counterpart by design — the seam hands out bytes, not mappings (§6 row 1).                                                                                                                                                      |
| `IWDOpcodes::ChillTouchPanic` (`:496–515`)      | SHALLOW  | the r2047 false flag (more JS branches than upstream).                                                                                                                                                                                                            |
| `TTFFont::GetGlyph` (`:29–160`)                 | SHALLOW  | the glyph cache path is the port's `createGlyphForCharSprite` + `createAliasForChar` helpers (`TTFFont.js:63–76`).                                                                                                                                                |
| `TTFFontManager::Import` (`:37–77`)             | SHALLOW  | the documented r1824 deviation: the bytes are stored and the face opened in `getFont`, because the platform seam creates a face at one size (`FT_Open_Face` + `FT_Set_Pixel_Sizes` collapse).                                                                     |

With this read, **every one of the census's 66 engine-wide flags has been read** and has a verdict: 60 are
the port's structure or a recorded deviation, four are instrument artefacts (**D-1**, **LB-2**, **LB-4**,
**LB-5**), one was then the open `IF-1` (closed in r2053, below), and one was a genuine doc defect (the `DidUnFocus` cite above, fixed).
`PSTOpcodes` is flag-free; `TextArea` is down to its one read compression.

## 2026-12-07 · r2053 — IF-1 closed: the engine owns display creation, so `WindowTitle` is the window title

The sweep's last open census row had a path after all. Upstream builds the title inside
`LoadGemRBINI` — while `config.GameName` is still `GEMRB_STRING`, `[resources] WindowTitle`
decides it (`Interface.cpp:1545–1553`; the read's own default is `GEMRB_STRING`, and an empty
answer appends "unknown game"). The constructor then hands the result to
`VideoDriver->CreateDisplay(Size(config.Width, config.Height), config.Bpp,
vars.Get("Full Screen", 0), config.GameName.c_str(), config.CapFPS == 0)`
(`Interface.cpp:451`, `:457–465`), whose `GEM_ERROR` is `ThrowException("Cannot initialize
shaders.")` (`:465–467`). The SDL driver turns the argument into the OS window title
(`SDL20Video.cpp:140` `SDL_CreateWindow(title, …)`).

What the port lacked was not the read but the **caller**: the engine's own
`Video.createDisplay` (`core/Video/Video.js:248–262`, `Video.cpp:39–52`) existed and was
unit-tested, but no production path called it — every host built its own canvas at
construction, with `""` as the title. r2053 makes `boot.js` the caller, in upstream's place
and order:

- `loadGemRBFeatures(ini, config)` fills `config.GameName` (`GEMRB_STRING` = `"GemRB"`,
  `InterfaceConfig.h:20`; the port keeps the bare name and lets a host append its version),
  with the missing-key and empty-value branches kept as upstream wrote them;
- boot calls `getVideoDriver().createDisplay(...)` right after `initVideo`
  (`Interface.cpp:457–465`) with the "Full Screen" var, `config.GameName`, `config.Bpp` and
  `config.CapFPS == 0`, and throws `Cannot initialize shaders.` on `GEM_ERROR`;
- deviation, the size: this host's canvas _is_ the window, so the pixel size is the driver's
  own `screenSize`, not `config.Width/Height` (a partial host config leaves those at 0 — the
  same rule `engineScreenSize` already documents);
- the title reaches the browser window: `createDriverDisplay(title)` in
  `platform-web/src/canvas-video.js` and `pixi-video.js` applies it through `SetWindowTitle`
  (`Video.h:121`), the adapter side of `SDL_SetWindowTitle`; an empty title — the host's
  construction-time surface, created before boot knows the name — leaves the stage alone.

`loadGemRBINI` still picks its vendored table with the two-way bg2ee/bg2 ternary, so IWD2's
and PST's own `WindowTitle` values wait for those games' rounds (both are data-blocked
milestones).

Pinned by `packages/engine/test/r2053-interface-display-title.test.js` (six tests): the four
`GameName` branches, a boot whose driver receives `"GemRB running Baldur's Gate 2"` (the
keyless harness detects bg2) and `"GemRB running Baldur's Gate 2 EE"` under
`gameType: "bg2ee"` — the title follows the game type's own table, rule 15 — plus the
`Cannot initialize shaders.` refusal. The verbatim row moved to
[`found-issues-archive.md`](found-issues-archive.md).

## 2026-12-07 · r2054 — an IWD2/PST boot read BG2's `gemrb.ini`

The r2053 close noted that `loadGemRBINI` still picked its vendored table with a two-way
`gameType === "bg2ee" ? BG2EE : BG2` ternary. That is not a cosmetic shortcut: the table it
reads _is_ `LoadGemRBINI`'s whole input — every `[resources]` feature flag, the fist stat, the
step time, the cursor/font resrefs, the palettes — so an IWD2 or PST boot was running on BG2's
engine setup and could never take its own branches (`RULES_3ED`, `PST_STATE_FLAGS`, …), even
though both sets have been vendored since r1961/r2020. Upstream picks no table by name:
`LoadGemRBINI` asks for the `gemrb` resref (`Interface.cpp:1499`) and the mounted
`unhardcoded/<GameType>` set answers (`:388–402`).

| Id    | Severity | Port location            | Oracle                       | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Status        |
| ----- | -------- | ------------------------ | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GFF-1 | P2       | `boot.js` `loadGemRBINI` | `Interface.cpp:1499,388–402` | The vendored `unhardcoded/<gameType>/gemrb.ini` lookup was a bg2ee/bg2 pair, so a non-BG2 boot read the wrong engine setup and every per-game `GFFlags` branch stayed off. Fixed r2054: `GEMRB_INI_BY_TYPE` covers `bg2`/`bg2ee`/`iwd2`/`pst`, a type with no vendored set falls back to bg2 **with a logged warning** (rule 12), and the pin proves each boot reads its own table (titles "Icewind Dale 2" / "Planescape: Torment" / "Baldur's Gate 2 (EE)") plus `RULES_3ED` on iwd2 only and `PST_STATE_FLAGS` on pst only. Pinned by `r2054-gemrb-ini-per-gametype.test.js`. | `fixed r2054` |

Nothing was re-ported for BG2:EE itself — its table was already the one being read, and the
round's bg2ee regression case keeps it that way (rule 15: an IWD2/PST branch must not become
every game's behaviour).

## 2026-12-07 · r2055 — text decoding had two laws, and GemRB's Korean charset did not decode at all

`Interface::LoadEncoding` (`Interface.cpp:1606–1629`) has one job: fill `TLKEncoding`. The port had
the ported function but two other rules doing its work. Boot froze a local
`const gameEncoding = gameType === "bg2ee" ? "utf-8" : "windows-1252"` and handed that string to the
CRE/GAM/TLK seams, so **every EE game that is not BG2:EE** read its text as windows-1252 —
"Grüße" came out "GrÃ¼ÃŸe". The TLK cache decided the charset from the _path_ it found
`dialog.tlk` at (`dialog.tlk` → windows-1252, `lang/xx_YY/dialog.tlk` → UTF-8), which happens to
match BG2:EE by accident and nothing else. Neither asked the struct LoadEncoding fills.

Two smaller defects fell out of the read:

- `korean.ini` says `TLKEncoding = EUCKR`. `EUCKR` is an iconv name, not a WHATWG/TextDecoder
  label, and nothing mapped it: `Tlk.getStringSync` built `new TextDecoder("EUCKR")` directly
  and threw `ERR_ENCODING_NOT_SUPPORTED` on the first Korean string (the console showed
  `RangeError` from `probeEndingNewline` at boot).
- `stringFromEncodedData` caught such a throw and returned `""` silently at DEBUG level, so a
  mislabelled charset looked like an empty talk table.

| Id    | Severity | Port location                                                                                    | Oracle                                | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Status        |
| ----- | -------- | ------------------------------------------------------------------------------------------------ | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GFF-2 | P2       | `boot.js` (`gameEncoding`, TLK cache), `plugins/TLKImporter`, `core/Strings/StringConversion.js` | `Interface.cpp:1606–1629`, `:492–494` | Two parallel encoding rules (a bg2ee-only guess and a TLK-path heuristic) stood in for `Interface::TLKEncoding`, so bgee/iwdee/pstee text decoded as windows-1252, and GemRB's `EUCKR` table name had no decoder label at all. Fixed r2055: one exported `textEncodingLabelFor(gameType, config.Encoding)` implements LoadEncoding's law (EE by suffix, else the vendored `unhardcoded/shared/{chinese,japanese,korean}.ini` table, else `EncodingStruct`'s ISO-8859-1), the TLK cache and every importer ask it, `StringConversion` maps `EUCKR` → `euc-kr` and logs an unreadable charset, and `Tlk.getStringSync` decodes through that one home. | `fixed r2055` |

Pinned by `r2055-text-encoding-law.test.js`: the label per game type and per `Encoding` table, the
EUCKR/GBK/SJIS decodes, a BG2:EE boot over a UTF-8 `dialog.tlk`, a classic boot over the same text in
windows-1252, and a `korean` boot decoding EUCKR bytes. `buildTlk` (test helper) gained an `encode`
hook so a fixture can carry any charset.

## 2026-12-07 · r2056 — the game-family flags were re-derived inline, and one of them was not `IsAnyEE`

`GUIScripts/GameCheck.js` is the port of `GameCheck.py` — the whole of GemRB's game-type
dispatch, every function cited. Boot nevertheless answered six family questions itself, with
`gameType === "bg2ee"` / `=== "bg1"` / `=== "iwd2"` / `=== "bg2" || === "bg2ee"` comparisons:
the `isAnyEE`/`isBG1` pair injected into `finishChargen` (SetupHP's kit hpclass row and chargen
roll gate), the same pair injected into `prepareLevelUp` and `levelUp` (LUCommon's gates), the
`isEE` the GUIScripts' façade carries, the chargen BIO strref gate and one IWD2 special case.

`IsAnyEE()` is `IsBG2EE() or IsBGEE() or IsPSTEE()` (`GameCheck.py:51–52`) — **not** "bg2ee" —
so every one of those sites answered `false` for bgee and pstee, and (the upstream quirk worth
keeping) `true` for neither IWD:EE, which `IsAnyEE` deliberately excludes. `IsBG2OrEE` (`:39–40`)
and `IsIWD2` (`:27–28`) had the same treatment.

| Id    | Severity | Port location                      | Oracle                                                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status        |
| ----- | -------- | ---------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GFF-3 | P3       | `boot.js` (six family comparisons) | `GameCheck.py:15–34,36–52`; consumers `CharGenEnd.py`/`LUCommon.py`/`GUICommon.py` | Boot re-derived `GameCheck`'s answers inline instead of asking the ported module: `isAnyEE: gameType === "bg2ee"` (three sites plus the GUIScripts `isEE`), `isBG1: gameType === "bg1"` (three), the BIO strref gate `bg2/bg2ee` and `gameType === "iwd2"`. Fixed r2056: every site reads `guiGameFamilyFlags()`, which is `GameCheck.isAnyEE/isBG1/isBG2OrEE/isIWD2` evaluated over one resource probe; the explicit-bg2 autodetect gate reads `isBG2({ gameType })` (it runs before GameData exists). Pinned by `r2056-gamecheck-single-home.test.js` (module law per game type, the façade's `isEE`, and the `bgee`/`iwdee` membership quirks). | `fixed r2056` |

**Still unverified, recorded for the next round:** `auxOptions.combined` is
`gameType === "bg2ee"` (`boot.js:5409`). Upstream's `CTlkOverride` has no such flag — the
"combined" aux-table behaviour is a port-only option on `TlkOverride` — so the faithful condition
is probably `HasFeature(GFFlags.ALL_STRINGS_TAGGED)` or an EE test. It needs an oracle read of
`TlkOverride.cpp`'s `LocateString`/`GetAuxTlk` path (not a grep) before it changes, because a
feature test would also switch IWD2.

## 2026-12-07 · r2057 — the "combined" aux talk table is a port-side EE save format, and now says so

r2056 left one literal type test in boot: `auxOptions.combined = gameType === "bg2ee"`. The
follow-up read of the oracle settles what that flag is:

- `CTlkOverride::Init` opens a **pair** — `default.toh` and `default.tot`
  (`TlkOverride.cpp:23–31, 287–330`) — and `ResolveAuxString` locates one entry by strref in the
  TOH records (`:251–284`). There is no combined table anywhere in the class.
- `TLKImporter::GetString` consults the override **only** for reserved refs: `empty`,
  `strref >= OVERRIDE_START` and the `BIO_START..BIO_END` window (`TLKImporter.cpp:359–372`).
  Every other ref is the base `dialog.tlk` entry.
- A tree-wide search for "combined" finds only unrelated words (a text-area region, a colour note).

So "combined" is not GemRB behaviour at all: it is the port's reading of how an **EE save** stores
its talk-table strings, which is also why `TlkOverride.js`'s combined branch has
`COMBINED_ENTRY_SIZE` and a `TLK V2`-style version. What was wrong was only the _condition_: the
EE save layout is a property of the game's feature set, and the same function already decided it
that way two lines later (`gamOptions.enhancedEdition = hf(GFFlags.HAS_EE_EFFECTS)`).

| Id    | Severity | Port location                                                | Oracle                                                     | Finding                                                                                                                                                                                                                                                                                                                                                                                        | Status        |
| ----- | -------- | ------------------------------------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| GFF-4 | P4       | `boot.js` `auxOptions`; `plugins/TLKImporter/TlkOverride.js` | `TlkOverride.cpp:23–31,251–330`; `TLKImporter.cpp:359–372` | `combined` is a port-side adaptation of EE saves, not an upstream flag, and it was keyed off the game-type name while the GAM/SAV writer keyed the identical EE question off `GFFlags.HAS_EE_EFFECTS`. Fixed r2057: one `const enhancedEdition = hf(GFFlags.HAS_EE_EFFECTS)` feeds both, so the aux format and the save layout can never disagree, and the last literal family test left boot. | `fixed r2057` |

Pinned by `r2057-boot-no-literal-gametype.test.js` (a `gameType === "…"` scan of `boot.js` returns
nothing, `HAS_EE_EFFECTS` is evaluated once, and the aux `combined` reads that value); the two
mechanisms themselves stay pinned by `tlk-override.test.js` (combined and TOH/TOT formats) and
`gam-write.test.js` (`hasEEEffects`).

## 2026-12-07 · r2058 — three surviving UNCITED rows: joint doc blocks and an unreadable range

The read-out said the GUI census was at 0 UNCITED. Re-measuring the whole engine
(`port-depth --all --seams --json`: 44 files, 65 flags) found **three** UNCITED rows left, all of the
same shape — a faithful body whose documentation does not name its span:

| Id    | Severity | Port location                                      | Oracle                                  | Finding                                                                                                                                                          | Status        |
| ----- | -------- | -------------------------------------------------- | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| DOC-1 | P4       | `core/GUI/Window.js` `focusLost`/`focusGained`     | `Window.cpp:54–59`, `:61–66`            | One joint block (`FocusLost / FocusGained (…54–59 + 61–66)`) sat above the first body, so `focusGained` had no doc of its own. Split into one block per body.    | `fixed r2058` |
| DOC-2 | P4       | `core/GUI/Window.js` hotkey register/unregister    | `Window.cpp:629–644`, `:646–654`        | Same joint-block shape: `unRegisterHotKeyCallback` was documented only by the pair's block. Split; its `FunctionTargetsEqual` refusal now carries its own cite.  | `fixed r2058` |
| DOC-3 | P4       | `core/GUI/TextSystem/TextContainer.js` `setMargin` | `TextContainer.cpp:282–286`, `:288–291` | The second range was written `/ :288–291` after a file cite — the same unreadable-continuation defect r2052 fixed in `TextArea`. The file name is written again. | `fixed r2058` |

All three bodies were already faithful and already pinned (`gui-control-window.test.js:128,358–366`,
`gui-console-window.test.js:129`, `gui-controls.test.js:138`, `gui-draw.test.js:275`), so this round
changed documentation only. After it the census reads **62 flags, UNCITED 0**, and
`port-depth --check` stays at 0 drifted / 0 unresolved. The generic prevention rule is in
[`lessons-learned.md`](lessons-learned.md) ("a law with two homes, and the joint doc block").

## 2026-12-07 · r2086 — the campaign exit ran a page reload, and upstream's pair never did

Found by the r2066 facade census: `GUICommonWindows.returnToStart` read an invented
`svc.returnToStart` before falling back to the upstream pair, and `apps/game` always filled that
member (`returnToCampaign`, a `location.assign`). So on the real host every campaign exit — Options
Quit, Save-and-Quit, game over Quit — reloaded the page instead of running the engine's own exit.
The engine half was already there and unpumped: `QuitGame` sets `QF_QUITGAME`, `HandleFlags` closes
the windows, runs `Interface::QuitGame(exit=false)` and detaches the game control, and the same
pass consumes `QF_CHANGESCRIPT` to load and run `Start` — the campaign chooser.

| Id    | Severity | Port location                                                                                    | Oracle                                                                                                                     | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status        |
| ----- | -------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-47 | P2       | `GUIScripts/GUICommonWindows.js` `returnToStart`; `apps/game/gui-window.js`, `apps/game/main.js` | `GUIOPT.py:475–476`; `GUISAVE.py:315–317`; `GUIWORLD.py:144–147`; `Interface.cpp:821–838,889–893`; `GUIScript.cpp:377–381` | Upstream inlines the same two calls at all three exits: `GemRB.QuitGame ()` then `GemRB.SetNextScript ("Start")`, in that order. The port's helper consulted an invented `svc.returnToStart` first, which the browser host filled with a page reload — a host stand-in in front of an engine mechanism (rule 13), so the pair never ran and the process-level `Start` script path was never exercised from a quit. Fixed: the helper is the pair, unconditionally (the rule-12 refusal stays for a facade lacking either call), `svc.returnToStart`/`services.onQuitGame` are deleted from both host files, and the host's `openLoadWindow` stand-in stays on the census for the next slice. | `fixed r2086` |

Pinned by `r2086-exit-pair.test.js`: EXIT-1 the order (`quitGame` then `setNextScript:Start`), EXIT-2
`QuitPress` (`GUIWORLD.py:144–147`), EXIT-3 the logged refusal when a facade lacks the pair, EXIT-4 a
source guard that neither host file re-adds `returnToStart:`/`onQuitGame:`. `r1881-guicommonwindows-tail.test.js`
was rewritten to the new law: a **throwing** `returnToStart` getter proves the seam is never read.
`apps/game/hud-entergame.test.js` now reads the engine's own `nextScript` field (`Interface.h:344`)
instead of counting a host callback, so the four exit assertions check upstream's law rather than the
stand-in.

## 2026-12-07 · r2087 — the inventory's variable bag, and the `SetVar` law hiding behind it

Two findings from one census slice. `GUIINV.js` read `svc.vars.get`/`set` for `TopIndex`; upstream's
three sites are the `GemRB.SetVar`/`GetVar` bindings. The bag was only ever supplied by the host
(`vars: eng.dictionary`), so the binding the scripts _should_ have used was never exercised — and
when it was read, it turned out to be the unfaithful of two implementations.

| Id    | Severity | Port location                                                        | Oracle                                                                  | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Status        |
| ----- | -------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-48 | P2       | `GUIScripts/GUIINV.js` (3 sites), `apps/game/gui-window.js` (2 bags) | `bg2/GUIINV.py:100,115,195`; `GUIScript.cpp:4053–4074,3971–3978`        | The inventory window kept `TopIndex` in an invented `svc.vars` bag (`{get,set}`) the facade never defines. It worked only while the host passed `vars: eng.dictionary`, which is the r2066 census's exact failure shape: a name no script owner defines, invisible to the unit suite because the GUIINV harness authored it. Fixed: the three sites call `svc.SetVar`/`svc.GetVar` with their own `.py` cites, the two dead host bags are deleted, and the harness's fake now throws on `vars`.                                                                                                                                                                                                                                                                                         | `fixed r2087` |
| FA-49 | P1       | `boot.js` `guiScriptSvc().setVar`/`getVar`                           | `GUIScript.cpp:3971–3978`, `:4053–4074`, `:3924`; `Actor.cpp:1570–1633` | `GemRB.SetVar` does not just write `core->GetDictionary()`: it ends with `UpdateActorConfig ()` (`:3974`, upstream's own comment "this is a hack to update the settings deeper in the core"), and `GetVar` answers None for a missing key or the `Py_NoneAsInt` magic (`:3924`). The script-facing facade wrote the dictionary and stopped, so a control writing **Effect Text Level** or **Difficulty Level** left `CFGCache.feedbackLevel`/`gameDifficulty`/`difficultyDamageMod` stale until the next `LoadGame` (`Interface.cpp:2583`); a _second_ facade object in the same file (`guiScript`) already had the faithful version. The script-facing facade now matches it, including the `Difficulty Level` write into `Game::difficulty` that `refreshActorConfig`'s getter reads. | `fixed r2087` |

Pinned by `r2087-svc-setvar-law.test.js`: SETVAR-1 (`SetVar("Critical Hit Screen Shake", 7)` moves
`CFGCache.critHitShake` at once), SETVAR-2 (the difficulty trio: `Game::difficulty` 2 →
`CFGCache.gameDifficulty` 3, back to `Difficulty.Easy` at 0), SETVAR-3 (the None round-trip and a
missing key), SETVAR-4 (no `vars` bag on a real facade). `r1893-guiinv-refresh.test.js` keeps the
three inventory sites: its fake svc now has a **throwing** `vars` getter, so a regression fails
loudly instead of silently reading a bag the host happens to pass.

## 2026-12-07 · r2088 — `getWindow` resolved by luck, because the host supplied it

| Id    | Severity | Port location                                                                               | Oracle                                                                            | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Status        |
| ----- | -------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-50 | P2       | `GUIScripts/InventoryCommon.js`, `pst/GUIMA.js`, `pst/GUIINV.js`; `apps/game/gui-window.js` | `InventoryCommon.py:756`; `pst/GUIMA.py:112`; `pst/GUIINV.py:259`; `GUIINV.py:27` | Three repaint paths read `svc.getWindow` — a facade name upstream does not have. Upstream reaches the page through `GemRB.GetView`: `Window = GemRB.GetView ("WIN_INV")` for the non-PST `UpdateSlot`, `MapWindow = GemRB.GetView ("WIN_MAP")` for PST's map notes, and the control's own `btn.Window` for PST's auto-equip repaint. The port worked only because `apps/game` mapped `getWindow` to `getScriptingView("WIN_INV", 0)` — the same value by luck, so the HUD path looked right and any path running boot's own facade (or a second window group) would have thrown. Two sites already preferred `getScriptingView` and fell back to the invented name; the third used it directly. All three read the registry now; the PST repaint takes the control's window and logs a control without one (rule 12). | `fixed r2088` |

Pinned by the three harnesses that used to author the name: `r1883-inventory-slots`,
`r1893-guiinv-refresh` and `r2028-pst-guiinv` now give their fake window the two `View` methods the
alias needs, register it as `WIN_INV` the way `bg2/GUIINV.py:27` does, and expose `getWindow` as a
**throwing** getter — so a regression fails loudly. The registry is process-global, so each harness
clears the group first (`ScriptEngine.GUIDict.delete("win_inv")`); a no-op `removeScriptingRef` is
not enough, because `View.AddAlias`'s overwrite path expects the incumbent to really unregister.
Census 32 → 31 names, 52 → 49 sites, and the PST family now has **zero** sites.

## 2026-12-07 · r2089 — `ApplySpell` spoke the engine's signature, so every caller was wrong

| Id    | Severity | Port location                                                                                                                         | Oracle                                                                                        | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Status        |
| ----- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| FA-51 | P1       | `plugins/GUIScript/GUIScript.js` (binding table); `GUIScripts/{Game,GUICommon,LUHLASelection,GUISTORE}.js`; `apps/game/gui-window.js` | `GUIScript.cpp:11282–11320`; `bg2/Game.py:40,46`; `GUICommon.py:197`; `GUISTORE.py:1885–1892` | The table mapped `ApplySpell: "applySpell"` — a bare alias to the engine face, `(ref, target, caster, level)` — while upstream's binding is `GemRB.ApplySpell (globalID, resref[, casterID])` and resolves both actors itself through GET_ACTOR_GLOBAL; the caster chain is `casterID < 1000 → FindPC`, else the current area's actor, then the game's, then the target (`:11310–11318`). Five scripts call it in upstream's order, so each passed an actor object as the _resref_: `bg2/Game.py:40,46` (Edwin/Anomen epilogue spells), `GUICommon.py:197` (`AddClassAbility`'s `AP_*` arm), `LUHLASelection`'s `AP_*` list, and the temple cure pane — the latter compensated with an invented `svc.getActorById`. Fixed in the binding (upstream signature, GET_ACTOR_GLOBAL on both ids, the caster chain, logged refusals); the five sites call it in upstream order; the host's `applySpell`/`getActorById` store-bag members are gone. | `fixed r2089` |

Pinned by `r2089-applyspell-binding.test.js`: APPLY-1 the argument order with the caster defaulting to
the target (`:11318`), APPLY-2 `casterID < 1000` goes to `game->FindPC` (`:11312–11313`), APPLY-3 the
global chain — current area first, then the game, then the target, APPLY-4 the two logged refusals
(`actor not found`, `no spell resref`), APPLY-5 that the engine-face order is no longer what the
binding speaks. `r1918-store-heal.test.js` re-pins the temple arm on `casterID` (77) instead of an
actor object, and `gui-inventory.test.js`'s four store fakes now expose the binding's shape.

## 2026-12-07 · r2090 — `classTables` was noise, and `GetString` was dropping a flag word

| Id    | Severity | Port location                                    | Oracle                                                             | Finding                                                                                                                                                                                                                                                                                                                                                                                                                                       | Status                                                                                                                                                                                                                                                                                                                                                                                        |
| ----- | -------- | ------------------------------------------------ | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FA-52 | P4       | `GUIScripts/DualClass.js`, `LUProfsSelection.js` | `CommonTables.py:41–54`; `GUICommon.py:305–341`; `CommonTables.js` | Three sites passed `svc.classTables` — an invented bag no host ever supplied — into `GUICommon`'s class/kit lookups. Upstream keeps those tables in `CommonTables`' module globals, loaded once by `CommonTables.Load()`, and the port's `resolveTables` already falls back to them, so the read was noise that would have _overridden_ the canonical cache had anyone filled it. The arguments are deleted; the helpers resolve the globals. | `fixed r2090`                                                                                                                                                                                                                                                                                                                                                                                 |
| FA-53 | P2       | `boot.js` `guiScriptSvc().getString`             | `GUIScript.cpp` `GemRB_GetString` (`"O                             | i"`, `flags = 0`); `Interface.cpp:1353–1372`                                                                                                                                                                                                                                                                                                                                                                                                  | `GemRB.GetString (Strref[, Flags])` passes the flag word into `Interface::GetString`, where `NONE` is what lets the core apply the dictionary's "Strref On" and the ALL_STRINGS_TAGGED feature, and `STRREFOFF` suppresses the first. The facade took only the strref and forwarded `undefined`, so on a game **without** ALL_STRINGS_TAGGED (classic BG2, IWD, PST) the core computed `flags | undefined`— NaN, losing "Strref On" entirely, and any script passing flags had them dropped. The seam now takes upstream's optional flags with`STRING_FLAGS.NONE` as the default. | `fixed r2090` |

Pinned by `r2090-gui-seam-args.test.js`: GETSTRING-1 (the binding forwards the flag word, defaulting on
the façade seam rather than in the binding), GETSTRING-2 (a source guard that the façade never hands the
core an `undefined` flag word again), CLASSTABLES-1/2 (`getClassRowName`/`getKitRowName` resolving
`CommonTables`' own globals with no bag passed).
