# `svc.*` census — GUI scripts call names the facade does not define (r2066)

**Status:** report only; fixes are follow-up rounds (rule 20 — the report lands before the fix).
**Scope:** every `svc.<name>` read in `packages/engine/src/GUIScripts/**/*.js` (the BG2:EE family and the `iwd2/` + `pst/` families), checked against the live facade a boot hands to a GUI script (`eng.guiScriptSvc()` after `installPythonBindings`, `plugins/GUIScript/GUIScript.js:4529`).
**Measurement:** boot BG2:EE, take the facade object, scan the sources for `svc\.[A-Za-z_]\w*` with comments stripped first, and look each name up on the facade (`svc[name] === undefined` ⇒ unbound). Script under `grb-tmp/r2066-report2.mjs`; the durable pin is `packages/engine/test/r2066-svc-names.test.js`.

> **Measurement note (the round's own first defect).** The first pass scanned raw text and reported 74 names; four of them (`selectAll`, `readTextFile`, `openBag`, `cantUseSpellbook`) occur only in _doc comments_ quoting the Python source, never in code. Stripping comments gives the census below (70). A text scan that does not strip comments over-counts, and a pin built on it fails the day a comment is reworded.

## The two layers of the facade

`guiScriptSvc()` (`boot.js:5908`) builds the camelCase seams (`getVar`, `setVar`, `loadWindow`, …) and then `installPythonBindings(svc)` (`GUIScript.js:4529`) adds **the upstream Python binding names** from `GemRBMethods[]` (`GUIScript.cpp:12810–13136`) — `GetVar`, `SetVar`, `GetString`, `LoadTable`, `Control_SetText`, `GameGetSelectedPCSingle`, … Each upstream name is either a wrapper or an alias of a camel seam (`PY_BINDINGS`; an unresolved alias logs `"{}: the facade has no '{}' seam; the call does nothing"`, `GUIScript.js` `callAlias`).

So the public surface is the **upstream** name set; the camel names are internal seams. A GUI script therefore calls the capitalised upstream name — the upstream `.py` sources do exactly that.

## What the census found

| metric                                                         | value                      |
| -------------------------------------------------------------- | -------------------------- |
| distinct `svc.*` names read by the GUI scripts                 | 255                        |
| names absent from the facade                                   | **60**                     |
| call sites behind those names                                  | **217**                    |
| of the 60, names whose upstream counterpart _is_ on the facade | **20**                     |
| of the 60, names with no upstream counterpart at all           | **50**                     |
| sites by family                                                | bg2 188 · pst 18 · iwd2 11 |
| **remaining at r2070 (4 slices landed)**                       | **52 names / 205 sites**   |
| of the 52, names whose upstream counterpart _is_ on the facade | **12**                     |
| of the 52, names with no upstream counterpart at all           | **50**                     |
| **remaining at r2085 (17 slices landed)**                      | **34 names / 57 sites**    |
| **remaining at r2086 (18 slices landed)**                      | **33 names / 55 sites**    |
| **remaining at r2087 (19 slices landed)**                      | **32 names / 52 sites**    |
| **remaining at r2088 (20 slices landed)**                      | **31 names / 49 sites**    |
| **remaining at r2089 (21 slices landed)**                      | **30 names / 48 sites**    |
| **remaining at r2090 (22 slices landed)**                      | **29 names / 45 sites**    |
| **remaining at r2091 (23 slices landed)**                      | **26 names / 39 sites**    |
| **remaining at r2092 (24 slices landed)**                      | **25 names / 35 sites**    |
| **remaining at r2093 (25 slices landed)**                      | **23 names / 30 sites**    |
| **remaining at r2094 (26 slices landed)**                      | **22 names / 28 sites**    |
| **remaining at r2095 (27 slices landed)**                      | **20 names / 26 sites**    |
| **remaining at r2096 (28 slices landed)**                      | **19 names / 25 sites**    |
| **remaining at r2097 (29 slices landed)**                      | **18 names / 24 sites**    |
| **remaining at r2098 (30 slices landed)**                      | **17 names / 23 sites**    |
| **remaining at r2099 (31 slices landed)**                      | **16 names / 22 sites**    |
| **remaining at r2100 (32 slices landed)**                      | **15 names / 21 sites**    |
| **remaining at r2101 (33 slices landed)**                      | **10 names / 13 sites**    |
| **remaining at r2102 (34 slices landed)**                      | **9 names / 11 sites**     |
| **remaining at r2103 (35 slices landed)**                      | **8 names / 9 sites**      |
| **remaining at r2104 (36 slices landed)**                      | **7 names / 8 sites**      |
| **remaining at r2105 (37 slices landed)**                      | **5 names / 6 sites**      |
| **remaining at r2106 (38 slices landed)**                      | **3 names / 4 sites**      |
| **remaining at r2107 (39 slices landed)**                      | **2 names / 2 sites**      |
| **remaining at r2108 (40 slices landed — SWEEP COMPLETE)**     | **0 names / 0 sites**      |

> **The census is empty (r2108).** The `r2066-svc-names` test's `UNBOUND` allowlist is `[]`, and the
> assertion is `assert.equal(unbound.length, 0)`: a name a GUI script reads without a binding is now a
> failing test by construction, not a row in this table. The last two rows were the console's evaluator
> (a language seam the engine now supplies itself) and the BG2:EE portrait magnifier (a documented port
> addition the facade carries).

> **Site-total recalibration (r2075).** The name totals above are exact; the site totals were carried
> forward as successive decrements. A full recount at r2075 — the same script run against `HEAD`'s
> sources (`grb-tmp/r2075-head-count.mjs`) and then against the working tree — reads **123** sites at
> `HEAD` (48 names) against the **121** recorded at r2074, i.e. the site column was 2 low; the r2075
> slice then removed the 3 remaining `combatDetails` sites, giving the measured **120**. Every later
> row quotes a measured number, not a subtraction.

Both halves are real defects, but they are **not** what `FA-22` describes. `FA-22` claimed the `iwd2/` family's capitalised calls (`svc.GetVar`, `svc.GetString`, …) have no facade behind them; the facade carries the whole upstream name set, so those calls resolve (measured: `typeof svc.GetVar === "function"`, likewise `GetString`, `SetVar`, `LoadTable`, `Control_SetText`, `GameGetSelectedPCSingle`, `GetPCStats`, `GetMultiClassPenalty`, `GetCombatDetails`). The one real capitalised gap is `Spellbook_GetKnownSpells` (`iwd2/CharOverview.js:245`), which has no upstream `METHOD` row at all (`GUIScript.cpp:12810–13136`) — a port-invented name.

The real family is the **other direction**: 60 camelCase names that a GUI script reads and the facade never defines. Two shapes:

1. **20 names that are simply the wrong spelling** — the upstream name exists, the script uses a camelCase form nobody defines. These are mechanical: call the upstream name. Examples: `setGlobal` → `SetGlobal`, `getGameVar` → `GetGameVar`, `useItem` → `UseItem`, `restParty` → `RestParty`, `loadSymbol` → `LoadSymbol`.
2. **50 names with no upstream counterpart** — these are **Python module helpers the port flattened onto `svc` and never wrote**. Example: `getPC` (40 sites) is `def GetPC()` in `GUISTORE.py:990`, a module-local helper, not a `GemRB` binding; `getFont` (34 sites) is the same shape. Every one of these is a `TypeError` (or, where the value is passed rather than called, `undefined`) the moment its window path runs — e.g. `GUIINV.js:93` calls `svc.getPC()` inside a colour-picker click, and `Container.js:109` hands `svc.getFont` (undefined) to `setEncumbranceLabels`.

Neither shape is caught by the unit suite because GUI-script tests build their own `svc` fake, and the fake authors the names the module reads — the exact hiding mechanism `FA-22` named, one layer over.

### Slices landed

- **r2079 — `getBackpack` (4 sites): a name with a TypeError behind it.** The store, identify and
  steal windows asked `svc.getBackpack()` — defined nowhere — so `GUISTORE.js` threw the moment a
  store refreshed on a real boot. Its callers also disagreed about what they wanted: two wanted the
  _filled_ backpack, one the _empty_ rows, and one needed both counts. The law is
  `GemRB.GetSlots(pc, SLOT_INVENTORY[, flag])` (`GUIScript.cpp:8993–9050`), upstream's five calls
  being `GUISTORE.py:451` (filled, for the column), `:1239` (`-1`, the bag button's room), `:524`
  (identify) and `:616` (steal). Restored verbatim, with GET_ACTOR_GLOBAL's id law on the binding
  (id or live actor). Pin: `r2079-svc-getslots.test.js`. Census **44 → 43 names / 113 → 109 sites**.

- **r2080 — `getSlotItem` (3 sites): census-neutral, behaviour not.** The name was already bound, so
  the census could not see it; the finding (`FA-35`) was that the seam's index argument went straight
  into the inventory. `GemRB.GetSlotItem` takes the slot-table ROW and translates it through
  `core->QuerySlot` unless the optional third argument says it is already an id (`GUIScript.cpp:8851`),
  and on real BG2:EE data the two spaces differ for almost every row (row 0 → id 10, row 22 → id 18).
  The seam now routes through the engine's `GUIScript.js` `getSlotItem`, so the translation, the
  GET_ACTOR_GLOBAL id law and the `translated` flag all live in their GemRB home. The round also
  completed the dictionary it returns (`FA-36`: `Usages0–2`, `Header`, `LauncherSlot`,
  `GUIScript.cpp:8862–8872`), which the iwd2 weapon pane reads. Census unchanged **43 names / 109
  sites** — a _bound_ name with the wrong law is invisible to a name census, which is the limit
  `FA-22` already named. Pin: `r2080-svc-getslotitem.test.js`.

- **r2081 — `getBackgroundSprite` (4 sites): the name that asked the wrong question.** `MWinBG`
  (`MessageWindow.py:108,117–118`) asks the engine `HasResource(bg, RES_MOS)` and
  `GetSprite(bg, -1, 0, 0, 1)["h"]`; the port read `svc.getBackgroundSprite(name)`, a name nothing
  defines, so `setMWSize` threw a `TypeError` on a real boot and the pane never resized. The
  `TextScreen` pair (`TextScreen.py:116,119`) is the picture half of the same law —
  `SetBackground`/`SetPicture` resolve their argument through `SpriteFromPy`
  (`GUIScript.cpp:2252–2263,3380–3395`) — and now uses the ported `spriteFromPy`/`viewSetBackground`.
  Three more defects fell out of the binding chain (`FA-38`–`FA-41`): `GetSprite` itself knew only
  BAMs and had no size argument, the facade had no camel `getSprite` seam for `PY_BINDINGS.GetSprite`
  to resolve, no `getPalette16` seam for either gradient path, and `Sprite2D.copy` shared its
  `PixelFormat` so a recoloured copy rewrote the cached sprite. Census **43 → 42 names / 109 → 105
  sites**. Pin: `r2081-messagewindow-background.test.js`.

- **r2082 — the window-global family (33 sites, 6 names): `GetView` was the answer all along.**
  `optionsWin`/`portraitWin`/`actionsWin` are not facade properties upstream at all:
  `MessageWindow.py` _creates_ the panes (`:44–63`) and then reads them back as
  `GemRB.GetView("OPTWIN"/"ACTWIN"/"PORTWIN")` (`:81–82`, `:144–152`, `:222–225`), comparing window
  ids rather than objects. The same shape hides `helpControl`: `GUIOPTControls.py` resolves the
  help textarea through `GetView("OPTHELP")` (`:36`, `:88`, `:159`), which its own `OptHelpText`
  aliases (`:139`) — the port passed the raw control id around instead, so a page opened through
  `GUIOPT.js` never registered the alias. `pack` is `GUICommon.GetWindowPack()` (`:88–90`) and
  `onPaneChange` is the host's repaint hook, now carried by the same bind argument as the panes
  instead of as a facade read. Census **42 → 36 names / 105 → 72 sites**. Pins:
  `r2082-window-alias-globals.test.js` (WIN-1..3).

- **r2084 — `version` (8 sites): a name neither side defines.** `GemRB.Version` is read by every
  script that shows the engine version (`bg2/Start.py:46,82,148`, `Start2.py:43`, `GUIOPT.py:75`,
  `pst/Start.py:33`, `iwd2/Start.py:56`, `iwd2/Options.py:26`) but the module registers only
  `GEMRB_VERSION` (`GUIScript.cpp:13204`, `InterfaceConfig.h:18–20`), so upstream's labels stay
  empty on an `AttributeError`. The port publishes the constant that exists
  (`InterfaceConfig.js`: `VERSION_GEMRB` + `GEMRB_VERSION`) and the eight sites read it — the
  deviation (`FA-45`) is recorded in decisions.md. Census **36 → 35 names / 72 → 64 sites**. Pin:
  `r2084-gemrb-version.test.js`.

- **r2085 — `refresh` (7 sites): a host seam that leaked onto the facade.** Upstream's drop handlers
  end in `return` (`InventoryCommon.py:45–62,64–78,161–171`); the HUD refreshes through `EF_*` flags
  (`Interface::HandleEvents`, `Interface.cpp:716–805`) and the frame loop's `DrawWindows`. The interim
  CHU layer has no frame, so it read `svc.refresh` — undefined on a real boot, hence a silent no-op.
  It is a module-level `setInventoryRefreshHandler` now (the `setSelectionChangeHandler` shape), so
  the name is gone from the scripts. Census **35 → 34 names / 64 → 57 sites**. Pin:
  `r2085-inventory-refresh-handler.test.js`.

- **r2086 — `returnToStart` (2 sites): the exit pair stood behind a host seam.** Upstream inlines
  `GemRB.QuitGame ()` then `GemRB.SetNextScript ("Start")` at all three campaign exits
  (`GUIOPT.py:475–476`, `GUISAVE.py:315–317`, `GUIWORLD.py:144–147`); the port's helper consulted an
  invented `svc.returnToStart` first, and `apps/game` filled it with a page reload, so the upstream
  pair never ran. The helper is the pair, unconditionally (FA-47). Census **34 → 33 names /
  57 → 55 sites**. Pins: `r2086-exit-pair.test.js` (EXIT-1..4), `r1881-guicommonwindows-tail.test.js`.

- **r2087 — `vars` (3 sites): a dictionary bag the facade never had, and the law it hid.** The
  inventory window read `svc.vars.get`/`set` for `TopIndex`; upstream's three sites are
  `GemRB.SetVar ("TopIndex", 0)` (`bg2/GUIINV.py:100`), `GemRB.GetVar ("TopIndex")` (`:115`) and
  `:195`. The name existed only because the host passed `vars: eng.dictionary`, so the binding the
  scripts should have used was never exercised — and it was wrong: `guiScriptSvc().setVar` wrote the
  dictionary and stopped, while `GemRB_SetVar` ends with `UpdateActorConfig ()`
  (`GUIScript.cpp:3974`, upstream's own "hack to update the settings deeper in the core"), so a
  slider that wrote **Effect Text Level** or **Difficulty Level** changed nothing until the next load.
  A second facade object (`boot.js` `guiScript`) carried the faithful version — one law, two homes;
  the script-facing one now matches it (`Py_NoneAsInt` round-trip, numeric coercion, the
  `UpdateActorConfig` call, the `Difficulty Level` write into `Game::difficulty`).
  Census **33 → 32 names / 55 → 52 sites**. FA-48/FA-49. Pins: `r2087-svc-setvar-law.test.js`
  (SETVAR-1..4), `r1893-guiinv-refresh.test.js` (its fake now has a throwing `vars` getter).

- **r2088 — `getWindow` (3 sites): the view registry, not a bag on the script facade.** The three
  sites are `GemRB.GetView` calls upstream: `Window = GemRB.GetView ("WIN_INV")`
  (`InventoryCommon.py:756`, the non-PST `UpdateSlot`), `MapWindow = GemRB.GetView ("WIN_MAP")`
  (`pst/GUIMA.py:112`) and `UpdateInventoryWindow (btn.Window)` (`pst/GUIINV.py:259`). The port read
  `svc.getWindow` — a name the host happened to supply (`apps/game` mapped it to `WIN_INV`), so it
  worked on the HUD path and would `TypeError` anywhere boot's own facade ran the same code. Two of
  the three already preferred `getScriptingView` and fell back to the invented name; the third used
  it directly. All three read the alias now, and the PST auto-equip repaint takes the control's own
  window as upstream does (a control without one is a logged wiring error, rule 12). The PST family
  now has **zero** census sites. Census **32 → 31 names / 52 → 49 sites**. FA-50. Pins: the three
  harnesses (`r1883-inventory-slots`, `r1893-guiinv-refresh`, `r2028-pst-guiinv`) alias their fake
  window the way `GUIINV.py:27` does and read `getWindow` through a **throwing** getter.

- **r2089 — `getActorById` (1 site), and the `ApplySpell` binding it was compensating for.** The
  temple cure pane looked the store owner up itself (`svc.getActorById(StoreOwnerID)`) because the
  binding table carried `ApplySpell: "applySpell"` — a bare alias to the _engine_ face, whose order is
  `(ref, target, caster, level)`. Upstream's binding is `GemRB.ApplySpell (globalID, resref[,
casterID])` (`GUIScript.cpp:11282–11320`) and resolves both actors through GET_ACTOR_GLOBAL, with
  the caster chain `FindPC` → current area → game → the target itself (`:11310–11318`). Every script
  that called the alias in upstream's order therefore passed an actor object as the _resref_:
  `bg2/Game.py:40,46` (the Edwin/Anomen epilogues), `GUICommon.py:197` (class abilities),
  `LUHLASelection`, and the temple cures — five sites, all silently casting nothing or the wrong
  thing. The binding now speaks upstream's signature and resolves ids or live actors; the five sites
  call it in upstream order; the host's own `applySpell`/`getActorById` store-bag members are deleted.
  Census **31 → 30 names / 49 → 48 sites**. FA-51. Pin: `r2089-applyspell-binding.test.js`
  (APPLY-1..5), plus `r1918-store-heal.test.js` re-pinned on `casterID`.

- **r2108 — the last two: `evalConsoleCommand` (1 site) and `toggleRevealDetails` (1 site).**
  Both were seams rather than mistakes. `Console.Exec` is upstream `eval (cmd, globals(), locals0)`
  (`Console.py:97`) with `sys.stdout` redirected into the window (`:85–96`); a JS engine has no Python
  `eval`, so the port read an evaluator off the bag that nothing supplied and every console line was
  dropped. `GUIScripts/Console.js` owns `evaluateConsoleCommand (cmd, scope, write)` now: it builds one
  function from the line, passes the `consoleScope` shorthands as its parameters (so `gps`, `sps`, `mta`,
  … and a new `print` are in scope), and returns the expression's value; `exec` prefers a host-installed
  evaluator of the same shape (the escape hatch for a browser CSP that refuses `new Function`). And the
  BG2:EE portrait pane's magnifier — `bindRevealDetails`, a marked port addition, since GemRB wires no such
  control — called `svc.toggleRevealDetails`, which the engine implements on `GameControl`; the facade now
  exposes it with a logged ERROR when the control has none. Census **2 → 0 names / 2 → 0 sites**; FA-74,
  FA-75. Pins: `gui-console-window.test.js` (the engine evaluator runs `1 + 1`, `print` captures, a syntax
  error lands in the window) and `r2066-svc-names.test.js` (the empty allowlist).

- **r2107 — `openService` (2 sites): the store's own dispatch, published on the bag.**
  GUISTORE's footer tabs are module functions upstream — `OpenBuySellWindow`, `OpenIdentifyWindow`,
  `OpenStealWindow`, … (`GUISTORE.py:68–104`) — and the port had them right, but as a **closure local to
  `openStoreWindow`** that it then _assigned onto the service bag_ (`svc.openService = openService`) so the
  footer binder could find it later. That mutation is why the census saw the name at all, and it leaked the
  closure onto the host's shared `windowServices` for the rest of the session. The dispatch and
  `ChangeStoreView` are module level now (`openStoreService(tab, svc)`, `changeStoreView`), reading the
  module's own `storeTab`/`storeWindow` globals exactly as upstream reads `Store`/`Window`; the footer calls
  the module function with the bag it was bound with, `openStoreWindow` starts through it, and the bag is
  never written to. Census **3 → 2 names / 4 → 2 sites**. FA-73. Pins: `gui-inventory.test.js` records the
  pane a footer tab opens (steal → `GUISTORE:6`) instead of faking the member, and the store suites
  (`gui-store-rent`, `r1666`, `r1653`, `r1918`, `r1690`) keep the panes green.

- **r2106 — `openService`'s two neighbours: `Spellbook_GetKnownSpells` (1 site) and
  `loadReplacesSession` (1 site).** Two more names that should never have been bag members.
  `iwd2/CharOverview.py:235–240` does `import Spellbook` and calls `Spellbook.GetKnownSpells (MyChar, bt)`;
  the port asked an invented `svc.Spellbook_GetKnownSpells`, so every IWD2 overview's spell-book block
  (bard/cleric/druid/paladin/ranger/sorcerer/wizard/domain) rendered nothing. It calls the engine's own
  `getKnownSpells` (`GUIScripts/Spellbook.js`, the `Spellbook.py:75–91` port) now. And GUILOAD's
  "does a load replace the session?" is upstream's `GemRB.GetView ("GC")` probe (`GUILOAD.py:133–137`, the
  same one `LoadGamePress` uses for its abandon confirmation); the port took a host boolean, so
  `apps/game` passed `loadReplacesSession: true` unconditionally — including from the main menu, where no
  `GC` exists. `openLoadWindow` derives it from `GetView("GC")` itself and the host member is gone.
  Census **5 → 3 names / 6 → 4 sites**; FA-71, FA-72. Pins: `r1975-iwd2-charoverview.test.js`,
  `r2003-iwd2-guiload.test.js`, `r2031-pst-guiload.test.js`, `gui-options.test.js`.

- **r2105 — `getIniText` and `gamePath` (2 sites): two `core->` stands the facade never carried.**
  `GUIOPTExtra.PrepareINIKeyList` parses `GamePath + "/gem-" + iniFile` through Python's configparser
  (`GUIOPTExtra.py:110–113`), and the engine Console control joins its history file onto
  `core->config.GamePath` (`Console.cpp:142,152`). The port had both as host-bag members: `getIniText`
  lived on the boot API and was re-exposed by `apps/game`'s `windowServices`, so any bag without that
  hand-wiring (the engine facade among them) found nothing to read; `gamePath` was forwarded by
  `consoleServices()` from a `svc` member no facade defined. Both are `core->` values, so they belong on the
  facade: `readIniText` is one module-level function in `boot.js` (engine stream first, then the mounted
  install, `windows-1252` decoded as upstream's byte read) bound as `getIniText` and shared with the boot
  API, and `gamePath` is `config.GamePath` — the empty mount root, because the port's filesystem is already
  rooted at the install, which puts the history file exactly where upstream's `<GamePath>/gemrb_console.txt`
  resolves. The host's `getIniText` member is deleted (rule 13). Census **7 → 5 names / 8 → 6 sites**.
  FA-70. Pin: `r2066-svc-names.test.js`'s new "console and ini stands" case boots real BG2:EE data and
  asserts both values.

- **r2104 — `displayOverview` (1 site): a module function reached through the service bag.**
  `CharGen6.py:97` ends in `return DisplayOverview ()` from `CharGenCommon`, and the ported
  `CharGen6.js` already imported that function — yet its body asked `svc.displayOverview(6)` and its
  `onLoad` invented the member by spreading `{ ...svc, displayOverview: () => null }`. The result: with any
  bag that did not author the name (the engine facade among them) the chargen step silently returned
  `undefined`; the host's random-hero path relied on the stub to _suppress_ the overview, i.e. a host
  convenience standing in for the engine seam (rule 13). The body now calls the imported
  `displayOverview(6, svc)`, and the picks/rebuild half is its own export,
  `resetCharGenSkillPicks(pc, svc)`, which `apps/game/random-hero.js` calls instead of faking the overview.
  Census **8 → 7 names / 9 → 8 sites**. FA-69. Pin: `gui-chargen-skills-overview.test.js` observes the
  step through the window `DisplayOverview` loads and the `Step` var it publishes, with the real CHU
  behaviour still pinned by `gui-chargen-overview.test.js`.

- **r2103 — `createMovement` (2 sites): the binding existed, the script asked for a name nobody had.**
  `GUIMACommon.MoveToNewArea` (`GUIMACommon.py:12–57`) calls `GemRB.CreateMovement (Destination,
Entrance, Direction)` (`:34`); the port read `svc.createMovement` — a camelCase name no facade carries.
  The two bags that reach this module differ, which is why the defect hid: the host's map page is bound
  with `windowServices`, whose own `createMovement` stand-in called `eng.createMovement`, so the authored
  GUIWMAP click worked; but boot's `RunFunction("GUIMA", "OpenTravelWindow", d)` hands the module the
  **facade** (`boot.js` `runGUIScript(…, guiScriptSvc())`), which has no such member, so that travel pane
  logged "no CreateMovement seam" and refused every destination. And the binding behind the real name was
  itself dead: it read `gs.game?.currentArea`, which is the area-name **string** (`Game.js:216`, `:457`),
  not the Map (`Game::GetCurrentArea` is the accessor), so it answered `scriptError("CreateMovement", "no
map")` on every call. The law now lives once, module level in `plugins/GUIScript` (`createMovement`), does
  the `TEAM_MOVEMENT`/`CT_GO_CLOSER` choice, uses `GetCurrentArea()`, keeps the port's asynchronous
  platform seam (`game.services.prepareArea`, which the web host wires in `main.js`) with every refusal
  logged, and is bound as `CreateMovement`; boot's `createMovement` and the host's `windowServices` member
  are now thin delegates/nothing (rule 11 + 13), and `GUIMACommon` reads the upstream name. Census
  **9 → 8 names / 11 → 9 sites**. FA-68. Pins: `gui-guima.test.js` (the harness bag carries the binding
  name; the no-seam case still logs and stops; the promise branch still defers the travel feedback) and its
  real BG2:EE case "GUIW10 opens the authored GUIWMAP and travels on a destination click", which now rides
  the real binding through the asynchronous ARE preparation.

- **r2102 — `pressQuickWeapon` (2 sites): a Python module function ported into the plugin layer.**
  Upstream `ActionQWeaponPressed (which, reset = True)` is module level in `ActionsWindow.py:549–567`;
  the quick-weapon button calls it with the default (`:232`) and `SelectWeaponSet` passes `False`
  (`:299–302`). The port had the law in `plugins/GUIScript/GUIScript.js` as `pressQuickWeapon(gs, actor,
slot)`, reached through a boot host service plus the host's own member — and the copy had drifted three
  ways: it recomputed the current set from `inventory.getEquippedSlot()` + `QuickWeaponSlots.indexOf`
  instead of `GemRB.GetEquippedQuickSlot (pc, 1)` (`:552`), it dropped the IWD2 `reset` clamp
  (`:554–556`, "on the main action bar we always present the same slot"), and its magic-slot test was an
  inventory-slot comparison rather than upstream's `qs == 38` slot-table row (`:558–559`). The law is back
  in `ActionsWindow.js` as `actionQWeaponPressed(svc, pc, which, reset = true)` — module level with the
  binding surface passed in, the same shape as `quickSpellButton`, so it pins without a CHU window
  (rule 8) — and the plugin function, the boot service and the host member are gone (rule 13). The magic
  slot's row comes from the game's own slot table instead of the literal 38, so IWD2/PST compare their own
  number (rule 15; identical on BG2). Two supporting parity fixes rode along: boot's
  `GameControlSetTargetMode` now implements `GUIScript.cpp:3205–3221` exactly (`mode & GA_ACTION` in both
  the target mode and `targetTypes`, plus the optional filter argument — the old copy dropped the mode
  bits), and the facade carries `displaymsg` (`core->GetDisplayMessage()`), without which a bag-bound
  `svc.SetEquippedQuickSlot (pc, …)` threw on `gs.displaymsg` before it could print the curse refusal
  (`GUIScript.cpp:10952–10984`). Census **10 → 9 names / 13 → 11 sites**. FA-67. Pins:
  `quickslot.test.js` (real BG2 demo data: the cursed set is refused and prints the HC string, the switch
  equips, a second press arms attack with the exact filter word, the next clears it) and
  `r1652-wave10-guisc.test.js` (the keymap's `ActionQWeapon2Pressed` still equips set 2, now through the
  real binding).

- **r2101 — the store family (`session` 4 sites, `tab`, `storeRef`, `leaveStore`, `reopenInventory`):
  the host's transaction bag replaced GUISTORE's module globals.** Upstream's store module keeps `Store`,
  `Bag`, `inventory_slots`, `ItemButtonCount` as **module globals** and `OpenStoreWindow()` takes no
  arguments at all — it reads `Store = GemRB.GetStore()` (`GUISTORE.py:166–260`). The port threaded a
  host-built `session` bag (the engine's `StoreSession`) through every pane instead, plus `tab` (which
  pane to open), `storeRef`, and two host members standing in for real bindings. Seven pane binders read
  `svc.session` (the census could only see four of them: three destructured it first). The session is a
  module global now — `bindStoreSession(session, ref)` — bound where the engine creates it
  (`openStoreSession`), with a logged ERROR when a pane opens unbound; the pane's first service is
  `store_buttons[0]` again; and `CloseStoreWindow` runs upstream's body: `GemRB.LeaveStore ()`
  (`GUIScript.cpp:7062–7075`), `GUIINV.OpenInventoryWindow ()` when the inventory was up, else
  `GamePause(0, 3)` + `SetSelectionChangeHandler(None)` + `CloseTopWindow()` (`GUISTORE.py:111–142`) —
  the last three had been missing entirely. Census **15 → 10 names / 21 → 13 sites**. FA-66. Pins:
  `r1666-wave10-guis2-1-bag.test.js` (CloseBag through `svc.LeaveStore`, the panes reading the bound
  session), `r1920`, `r1919`, `r1690`, `r1694`, `gui-store-rent`, `gui-inventory` (real BG2:EE: a
  merchant opens, a bag opens from the shop pane, `eng.leaveStore` still closes the core store).

- **r2100 — `tables` (1 site): a module global that had been replaced by a facade member.**
  `IDLUCommon.GetRace` (`iwd2/IDLUCommon.py:41–46`) reads `CommonTables.Races`, the module global the port
  already loads through `CommonTables.js`. `getRace` fell back to `tables ?? svc.tables ?? null`, and no
  facade carries `tables`, so every caller that did not pass its own table set — which is the module's own
  call at `IDLUCommon.py:58` and the IWD2 paperdoll path — found nothing and the race lookup answered
  `null` (the doll fell back to the default). The default is the globals again. Census **16 → 15 names /
  22 → 21 sites**. FA-65. Pin: `r1976-idlu-saves-resists.test.js` loads the globals through
  `loadCommonTables`, asserts `getRace(svc, 1)` answers without any table argument, and that an explicit
  argument still wins over a (deliberately wrong) `svc.tables`.

- **r2099 — `gears` (1 site): a function _parameter_ flattened onto the facade.** `MenuWindow.py:81` is
  `def SetupMenuWindowControls (Window, Gears = None, CloseWindowCallback = None)`; the port read
  `svc.gears ?? true`, so every call site got the same fallback instead of its own argument. Two of them
  pass `1` (`MessageWindow.py:60`, `iwd2/MessageWindow.py:24` — the pause/clock block and the rest
  button's id) and PST passes nothing (`pst/MessageWindow.py:74`), so PST's option pane grew a clock
  button upstream never creates and its rest button took the gears id. `setupMenuWindowControls` takes
  upstream's parameter again (`gears = false`), the two MessageWindow sites pass `true`, and the HUD
  fixture carries a **throwing** `gears` getter so a re-added facade read fails loudly instead of
  silently defaulting. Census **17 → 16 names / 23 → 22 sites**. FA-64. Pins: `gui-hud.test.js` (the
  getter, plus the existing clock-dial assertions that prove `Gears = 1` on the BG2 sidebar).

- **r2098 — `canDualClass` (1 site): a third facade flattening of a module call, and the button it kept
  shut.** `GUIREC.py:101` is `GUICommon.CanDualClass (pc)`. The port asked `svc.canDualClass`, nothing
  bound it, and the records page's Dual Class button was built from that `undefined` — **always
  DISABLED on every boot**, so a player could not start a dual-class from the records screen at all.
  `GUICommon.js` now owns the module function again (new
  `canDualClass(actor, gameData, tables)`), delegating to the one copy of the rule in
  `core/DualClass.js` and supplying the actor table set it needs through a per-game-data `WeakMap`
  memo (`initActorTables` is the expensive half; upstream's `CommonTables` globals are built once too),
  with a logged WARNING when the game data has no `classes.2da` instead of upstream's FATAL exit.
  Census **18 → 17 names / 24 → 23 sites**. FA-63. Pins: `gui-records.test.js`'s real BG2:EE boot
  (stats raised to the `abdcscrq`/`abdcdsrq` minimums, `eng.canDualClass` true, button UNPRESSED; the
  fixture's fake member is deleted), plus the existing `r1652-wave10-effects.test.js` core pins and
  `boot.test.js`'s `eng.canDualClass` checks.

- **r2097 — `executeStringForActor` (1 site), and the host members that fed actions to the trigger
  evaluator.** `InventoryCommon.py:960–968` converses with an item through
  `GemRB.ExecuteString ("StartDialogOverride(\"…\",Myself,0,0,1)", pc)` — the binding's second argument
  is the _sender_, so `Myself` is that PC (`GUIScript.cpp:7878–7899`, whose port accepts the Scriptable
  itself). The port asked an invented `svc.executeStringForActor(pc, text)`. On the web host a
  stand-in existed, but it (and its sibling `executeString`) called `eng.evaluateString(sender, text)` —
  the **trigger** evaluator (`GameScript.cpp:1994–2018`), so a script _action_ was parsed as a condition
  and executed nothing: the item-dialog press and every other `svc.executeString` through the host's
  window services were silent no-ops. The site now calls the facade's `ExecuteString` in upstream order
  (logged ERROR when a host has none) and both host members are deleted, so the engine's action law is
  the only path (rule 13). Census **19 → 18 names / 25 → 24 sites**. FA-62. Pins:
  `gui-item-description.test.js` (the press passes the exact string and the PC as the sender — so
  `Myself` resolves to that actor), `r1887-item-info-window.test.js`.

- **r2096 — `updateJournalNote` (1 site): a port extension whose binding landed on the other object.**
  The journal editor's Done handler edits an existing personal note through a port-only law — the flow
  upstream's own Python leaves open with a comment ("too annoying to implement", `GUIJRNL.py:220–222`),
  recorded as a documented extension in `decisions.md` (2026-12-06). The engine half exists
  (`GUIScript.js:2275`, writes the note's text through the TLK override table like `SetJournalEntry`)
  and `boot.js` even exposed it — but on the host-facing `guiScript` object, **not** on the facade the
  scripts read. So `svc.updateJournalNote` was `undefined`, the Done handler took its
  `!undefined === true` refusal branch and returned: editing a note printed "Could not update journal
  note", left the editor open forever, and lost the text. The binding is now on `guiScriptSvc()`
  itself (same TLK seam), so Done writes and closes. Census **20 → 19 names / 26 → 25 sites**. FA-61.
  Pin:
  `gui-journal.test.js` drives the edit flow — the editor seeds the saved text, Done writes the new
  text through the engine law (which allocates a fresh override ref, as `SetJournalEntry` does) and
  closes; the same file's fakes keep the override-table contract (`strRef === INVALID` allocates,
  an existing override ref updates in place).

- **r2095 — `inCombat` (1 site) and `getRaceRowName` (1 site): two laws the port answered with a
  member no facade had.** `InventoryCommon.py:92` refuses an armour swap with
  `GemRB.EvaluateString ("ActuallyInCombat()", True)`; the port asked an invented `svc.inCombat`. The
  web host happened to carry a stand-in for it, so the bug hid on the browser and showed everywhere
  else: on any boot without that member (headless, CLI, a test harness) `inCombat?.()` was `undefined`,
  so **armour could be swapped in the middle of a fight** and the party silently lost its AC. The site
  now asks the real binding — the facade's `EvaluateString` (`GUIScript.cpp:7930–7944`, which sends the
  current area like upstream) — with a logged ERROR when a host has none, and the host's `inCombat`
  stand-in is deleted rather than kept beside the law (rule 13).
  `GUICommonWindows.py:68` is `GUICommon.GetRaceRowName (actor)` — a Python _module_ call, which the
  port had again flattened onto the facade, so every IWD2 race title resolved through an empty-string
  row. The title helper now calls the port's canonical `getRaceRowName` (`GUICommon.js:156`, the same
  function the chargen pages use), passing the IWD2 branch flag and the facade the subrace lookup
  needs. Census **22 → 20 names / 28 → 26 sites**. FA-60. Pins: `gui-common-windows.test.js` (the race
  title resolves through a real `racetext` table with its ID column), `r1884-dragitem-laws.test.js`,
  `gui-inventory.test.js` and `r1889-amount-window.test.js` (the armour law asserts the exact trigger
  text, so a drifted call fails instead of passing on a fake).

- **r2094 — `gameControl` (2 sites): the container's event proxy and the portrait's target-mode read,
  both written as a facade bag that no facade ever carried.** Upstream's game control is not a
  `GemRB.*` binding at all — it is a _view_ the interface aliases as `"GC"`
  (`Interface::StartGameControl`, `Interface.cpp:701–710`, `viewAddAlias(target, "GC", 0)`), and
  `GUICommon.py:770` pins it once as `GameControl = GUIClasses.GView(ID=0, SCRIPT_GROUP="GC")`.
  `Container.py:128` then does `ContainerWindow.SetEventProxy (GUICommon.GameControl)`, and
  `GUICommonWindows.py:319` asks `GameControl.GetTargetMode()`. The port had invented
  `svc.gameControl.getTargetMode()` and `svc.gameControl` as an event-proxy object, so both reads
  fell through to their `??` fallbacks: the loot window's proxy stayed `null` (`View.cpp:673–684`
  then keeps every key/click inside the window instead of forwarding it to the game control, so the
  party could not be walked or acted with while looting), and the portrait press read
  `TARGET_MODE_NONE` unconditionally — with a spell or item armed, pressing a portrait _selected_
  that PC instead of casting/using on them.
  `GUICommon.js` now exports `gameControlView()` = `getScriptingView("GC", 0)` — the port's stand-in
  for the module global, resolved at call time like Python resolves the module attribute — and each
  upstream site asks one facade method that exists: `gameControlGetTargetMode` (`GUIScript.cpp:3231–3241`)
  with a logged ERROR and `TARGET_MODE_NONE` when a host omits it (rule 12). Census **23 → 22 names /
  30 → 28 sites**. FA-59. Pins: `gui-common-windows.test.js` (each portrait button under each target
  mode), `gui-container.test.js` (the loot window's proxy _is_ the aliased `"GC"` view — a real `View`
  aliased through `viewAddAlias`, so the assertion cannot pass on two nulls).

- **r2093 — `inventoryMode` (3 sites) and `storeExists` (2 sites): two store-mode questions with an
  upstream answer already in the tree.** `inventoryMode` was a pure override: upstream is
  `Inventory = GemRB.GetView ("WIN_INV") is not None` (`GUISTORE.py:174`), which the port already had
  as the `??` fallback, so the name is deleted and the view is the mode — the two fixtures that had
  been _authoring_ `svc.inventoryMode` (r1919, r1920) now answer the alias lookup instead, which is
  what a boot does. `storeExists` is the more interesting one: upstream's container test is
  `Item['Function'] & ITM_F_CONTAINER` (`:1148`, `:1694`), and that word is computed **inside**
  `GemRB.GetItem` — a SLOT_BAG item type whose `.sto` exists (`GUIScript.cpp:9197–9206`). The port
  already owns the law once as `itemFunction` (`InventoryCommon.js`, with the scroll/select/drink
  bits); `isContainer` now asks it, so the bag's openability is the same computation every other
  Function-bit consumer sees. Census **25 → 23 names / 35 → 30 sites**. FA-58. Pins:
  `r1920-store-mode-flags.test.js` (a refused bag row is DISABLED without a `.sto` and UNPRESSED with
  one — the `canOpenBag` limb of `:1694–1696`), `r1919-store-redraw.test.js` (the family captions
  driven by a real `WIN_INV` view).

- **r2092 — `openLoadWindow` (4 sites): a host dialog standing in for `SetNextScript`.** Both callers
  are two-line upstream bodies that only hand the next script over: `GUIOPT.py:453–455`
  (`LoadGamePress`) is `GemRB.SetNextScript("GUILOAD")` and `GUIWORLD.py:149–152` (`LoadPress`, the
  death window's Load button) is `GemRB.QuitGame(); GemRB.SetNextScript("GUILOAD")`. The port read an
  invented `svc.openLoadWindow` first and fell back to the script hand-off — so on the web host the
  authored options page and the death window opened the host's own list _without_ raising
  QF_CHANGESCRIPT, and the death window never quit the dead session at all (the GUIWORLD branch
  `return`ed before `QuitGame`). Both bodies are upstream's again; the host's own HUD toolbar member
  of the same name stays where it belongs (the host API, not a script seam). Census **26 → 25 names /
  39 → 35 sites**. FA-57. Pins: `gui-deathwindow.test.js` (the pair in order, with a throwing getter
  on `openLoadWindow`), `gui-options.test.js` (Load Game sets GUILOAD).

- **r2091 — `closeTopWindow`, `getAnimationFactory`, `openInventoryWindow` (3 names, 5 sites): three
  upstream module functions the port had flattened onto the facade.** All three are Python
  _module_ calls, not `GemRB.*` bindings, so no facade ever defined them:
  `MenuWindow.py:93,308` calls `GUICommonWindows.CloseTopWindow` (`GUICommonWindows.py:130–136`) —
  `CloseTopWindow` is exported by `GUICommonWindows.js`, so `restPress` and the Esc button now call
  the module function (the MenuWindow↔GUICommonWindows cycle is upstream's own `import
GUICommonWindows`); `PortraitWindow.py:69` is `hpBar.SetBAM("GUIHITPT", band, 0)`, i.e.
  `SetPicture(GetSprite(resref, pal, cycle, frame))` (`GUIClasses.py:343–344`), so the IWD2 hp bar now
  goes through the port's `setBAM` helper — the band is the _cycle_, not a frame index;
  `LUProfsSelection.py:365` is `Star.SetSprites("GUIPFC", 0,0,0,0,0)`, so each of the five star
  buttons per row goes through `Button_SetSprites` (`GUIScript.cpp:2386–2419`), which also replaces
  the invented `getAnimationFactory(...).getFrame(0, 0)` and its pre-check with upstream's
  unconditional call (the binding logs its own missing-BAM error, rule 12).
  `GUICommonWindows.py:288–291`'s `import GUIINV; GUIINV.OpenInventoryWindow ()` cannot be a static
  import in a _shared_ module — that would pin PST/IWD2 to BG2's window — so the click resolves the
  game's own module through `RunFunction` (`Interface.cpp:1959–1967`, the `sys.path` order of
  `GUIScript.cpp:13245`); the host's `hudServices.openInventoryWindow` seam is deleted with it
  (rule 13). Census **29 → 26 names / 45 → 39 sites**. FA-54/FA-55/FA-56. Pins:
  `r1881-guicommonwindows-tail.test.js` (a throwing getter proves the facade name is unread),
  `r1876-portrait-branches.test.js` (GUIHITPT through `getAnySprite` as cycle = band),
  `r1908-profs-offset.test.js` (four state frames from one GUIPFC frame).

- **r2090 — `classTables` (3 sites), and a flag word the `GetString` seam dropped.** The three sites
  handed a `{Classes, ClassText, KitList, …}` bag to `GUICommon`'s lookup helpers; upstream keeps those
  tables in `CommonTables`' module globals (`CommonTables.py:41–54`, loaded once by
  `CommonTables.Load()`), and the port's `resolveTables` already falls back to them when the bag is
  omitted — so the fix is deleting the arguments, and the helpers are the law. Same round, same shape:
  `GemRB.GetString (Strref[, Flags])` parses `"O|i"` with `flags = 0` and calls
  `core->GetString(strref, STRING_FLAGS(flags))`, where the flag word is what lets `Interface::GetString`
  apply the dictionary's "Strref On" and the ALL_STRINGS_TAGGED feature (Interface.cpp:1353–1372). The
  facade's seam took only the strref and passed `undefined` on, so on a game without
  ALL_STRINGS_TAGGED the core computed `flags | undefined` — a NaN flag word that lost "Strref On".
  It now takes upstream's optional flags with `NONE` as the default. Census **30 → 29 names /
  48 → 45 sites**. FA-52/FA-53. Pin: `r2090-gui-seam-args.test.js` (GETSTRING-1..2, CLASSTABLES-1..2).

### Camel spellings that resolve (r2078)

The census's "unbound" metric cannot see a name the facade _does_ define, which is why the token
pair hid in plain sight: `setToken`/`getToken` are the port's own camelCase seams, so
`svc.setToken(...)` never counted as a defect even though upstream scripts only ever call
`GemRB.SetToken`/`GemRB.GetToken`.

r2078 swept all **79 token readings** in the GUI scripts onto the binding:

| receiver                        | sites before | sites after |
| ------------------------------- | ------------ | ----------- |
| `svc.setToken`                  | 48           | 0           |
| `services.setToken`             | 11           | 0           |
| `svc.gs.setToken`               | 3            | 0           |
| `svcInner.setToken`             | 1            | 0           |
| `svc.getToken`                  | 16           | 0           |
| `svc.SetToken` / `svc.GetToken` | 0            | 79          |

Plus one string-keyed dispatch (`call(svc, "setToken", …)` in `iwd2/SPPartyFormation.js:204`). The
unbound census is unchanged by it (**44 names / 113 sites**) and there was **no behavioural bug**:
the probe run in the same round proved the three `svc.gs.setToken` sites wrote the same
`Interface` dictionary (`gs.setToken` shares `core->GetTokenDictionary`), so the store rows' ITEMNAME
/ITEMCOST substitute either way. The round is a rule-11 consistency sweep, not an FA-23 fix — but it
removes the trap that let FA-32 hide (a writer that _looked_ camel-local was actually shared).

### Slices landed

- **r2077 — `setGamedaysAndHourToken` + `time` (2 names, 3 sites): the clock's law lived in the host.**
  `Clock.py:48–51` calls `GUICommon.SetGamedaysAndHourToken()` — a module import — before refetching
  its tokenised tooltip, and that function writes seven tokens with `GemRB.SetToken`
  (`GUICommon.py:117–131`). The port's `Clock.js` instead called `svc.setGamedaysAndHourToken?.()`, so
  the law lived in `apps/game/gui-window.js`, and a headless boot never refreshed the tokens at all;
  the host's version also ran an unrelated `setCurrentDateTokens(pc.PCStats, …)` party-date write as a
  side effect of refreshing a clock. Both helpers now take the facade (`GemRB`) — `GetGameTime()` in
  SECONDS (`GUIScript.cpp:4775–4782`), `GetString`, `SetToken` (`:3909–3922`) — and log a refusal when
  the seam is missing (rule 12). `Clock.js` imports the ported function; the host seam and its bag
  entry are deleted (rule 13: the stand-in goes once the mechanism lands). `svc.time` (the fake
  `Time` object two call sites read off the facade) disappears with it. Pin:
  `r2077-clock-date-tokens.test.js` — the seven tokens from game seconds, `UpdateClock` refreshing
  them on a real `Button`, the logged refusal, `Clock.js` importing the module law and `apps/game`
  declaring no seam, and a source scan proving `svc.time` is gone. Census **46 → 44 names /
  116 → 113 sites**.
- **r2076 — `getTokenDictionary` (4 sites, 19 writes): the dictionary no binding provides.** GUI
  scripts write TLK tokens with `GemRB.SetToken(name, value)` (`GUIScript.cpp:3909–3922`): a `None`
  value ERASES the entry (`:3915–3917`), anything else is stored stringified (`:3918`). There is no
  `GetTokenDictionary` in `GemRBMethods[]` — `Interface::GetTokenDictionary`
  (`Interface.cpp:2016–2019`) is C++-internal — yet four scripts reached for
  `svc.getTokenDictionary?.()`, which is `undefined` on a real boot, so all 19 writes were silent
  no-ops behind the optional call: the records sheet's `CLASS`/`LEVEL`/`EXPERIENCE`/`NEXTLEVEL`
  header (`GUIREC.py:291,316–323,346–354,364–390` → `GUIREC.js`), the priest bonus-slot `SPELLLEVEL`
  (`GUIRECCommon.py:577`), the HLA points counter (`bg2/LUHLASelection.py:181`) and the spell
  picker's `number`/`SPELLLEVEL` (`LUSpellSelection.py:372,476`). Every `<CLASS>`/`<LEVEL>`/`<number>`
  string therefore painted its raw token. Fixed by calling `svc.SetToken` at the four sites (the
  binding `installPythonBindings` already installs) and by giving the seam upstream's None arm on
  **both** facade bags — one `setTokenSeam` over the one shared dictionary, since upstream has exactly
  one. Pin: `r2076-svc-settoken.test.js` (SetToken → GetToken → `eng.getTokenDictionary()`;
  `null` erases, `"null"` never appears; a number stores its printed form; a source scan proves no GUI
  script reads a dictionary accessor). Census **47 → 46 names / 120 → 116 sites**.
- **r2075 — `combatDetails` (3 sites): the third name for one binding.** `GemRB.GetCombatDetails`
  (`GUIScript.cpp:12089–12179`) is installed on the facade, and the port called it three different
  ways: `svc.GetCombatDetails` (the binding, correct), `svc.getCombatDetails` (removed at r2070) and
  `svc.combatDetails` — a camelCase spelling that appears nowhere upstream. The three surviving sites
  are upstream's three uses: the records sheet's proficiency/stat block (`GUIREC.py:257` →
  `GUIREC.js:758`), the dual-wield offhand "to hit" row (`GUIREC.py:429` → `GUIREC.js:555`), and
  `GetACStyleBonus` (`GUICommon.py:783` → `GUICommon.js:208`), which reads `cdet["Style"] % 1000` /
  `// 1000` against `stylbonu.2da`. On a real boot those three read `undefined`, so the offhand line
  fell back to the main-hand total (`?? { Total: tohit.Total }`) and the weapon-style AC bonus was
  always `0` — the `if not cdet: return 0` arm upstream reserves for a dead actor. Fixed by calling
  `svc.GetCombatDetails` at all three (the style-bonus helper now takes the lookup as its parameter,
  so the port keeps `GUICommon.py`'s "hand the law in, not a back channel" shape). Pin:
  `r2075-svc-getcombatdetails.test.js` — the report is an object with `ToHitStats`; an actor and a
  global id answer the same report through GET_ACTOR_GLOBAL's `> 1000` rule (`GUIScript.cpp:123–130`);
  the hand flag changes it; and a source scan proves the camel spelling is gone from all three script
  families. Census **48 → 47 names / 123 → 120 sites**.
- **r2074 — `canLevelUp` (3 sites): one bool law, three invented shapes.** Upstream has no
  `GemRB.CanLevelUp`; the check is the script-layer `LUCommon.CanLevelUp(actor)` (LUCommon.py:80–128)
  and it returns a **bool**. Three GUI scripts read it (`GUIREC.py:108`, `PortraitWindow.py:338`,
  `pst/GUIREC.py:125–129`) and the port had three different shapes for it: `svc.canLevelUp(pc)`,
  `svc.canLevelUp(pc).can` and a `capability()` probe that tolerated both — while the name itself was
  `undefined` on a real boot, so the portrait's level-up icon never lit. Fixed by exposing
  `canLevelUp(actor) → bool` on the facade over the existing `core/LevelUp.js` law (the LUCommon port,
  incl. the demo/IWD2/PST arms and the boot-injected GameCheck opts) and normalising the three call
  sites. Pin: `r2074-svc-canlevelup.test.js` (a bool, not an object; the XP threshold decides; a missing
  actor is `false`, never a throw). Census **49 → 48 names / 124 → 121 sites**.
- **r2073 — `playDefaultSound` (5 sites): the arm of `PlaySound` the port never had.** `GemRB.PlaySound`
  is ONE binding with two arms (GUIScript.cpp:3715–3790): an **int** first argument is a defsound.2da row
  → `PlayDefaultSound(index, channel)` (:3746–3750, channel defaulting to GUI at :3743, a channel _name_
  resolved through `AudioSettings::GetChannelByName` at :3747–3749), anything else a sound ResRef through
  the ScreenAction preset (:3754–3773). The port's `playSound` seam implemented only the ResRef arm and
  grew an invented `svc.playDefaultSound` for the index one — read at five sites and defined nowhere, so
  `GemRB.PlaySound(DEF_IDENTIFY)` (`InventoryCommon.py:979,992`), `DEF_STOLEN` (`GUISTORE.py:1595`),
  `DEF_SOLD` (`:1132`) and `DEF_DRUNK` (`:1929`) were all silent. Fixed by giving the facade the whole
  law (int → `playDefaultSoundIdx` with the GUI default; string → the host audio seam) and pointing the
  five call sites at `svc.PlaySound`. Pin: `r2073-svc-playsound.test.js` — the int arm reaches
  `PlayDefaultSound(30, SFXChannel.GUI)`, a channel _name_ resolves, the ResRef arm reaches the host
  seam, and a source scan proves the invented name is gone. Census **50 → 49 names / 129 → 124 sites**.
- **r2072 — `getFont` (34 sites): the resolver that did not exist, and a declared port addition.** Every
  label, icon and stat count in the port's container/store/spellbook windows is built with
  `createButtonLabel(button, id, font, text, flags)` (the port of `GUIClasses.py:352–355`,
  `Button.CreateLabel`) and passed a Font from `svc.getFont(...)` — a name the facade never defined, so
  34 sites handed `undefined` to the text painter. There is **no `GemRB.GetFont` upstream**:
  `core->GetFont` is C++-internal and each binding that takes a font ResRef resolves it itself
  (`Control_SetFont`, GUIScript.cpp:2552–2572; the TextArea/Label constructors, :2005–2015;
  `SetButtonFont`, :2563), because upstream's scripts hand over the _name_ (`Button.SetFont("NUMBER")`,
  `Window.CreateLabel(…, "NUMBER", …)` → `CreateView`, GUIClasses.py:154–158). The port cannot always
  keep the name (its label helper needs the object and there is no Python-side `CreateLabel` layer to
  resolve it in), so `getFont` is now a **declared port addition** on the GUI-script facade
  (`boot.js`, wrapping `Interface::GetFont`, Interface.cpp:1665–1672, over the fonts.2da map) — and the
  five sites that _do_ match an upstream `Button.SetFont(...)` call were moved to the real binding
  (`svc.Control_SetFont`): `Container.py:156,165,183` and `PortraitWindow.py:185`,
  `InventoryCommon.py:1075`. Pin: `r2072-svc-font.test.js` (FONT-1/2 resolve a real fonts.2da name and
  log an unknown one; FONT-3 asserts `GetFont` is **not** in `GemRBMethods[]`, so the deviation stays
  marked). Census **51 → 50 names / 163 → 129 sites**.
- **r2071 — `getPC` (42 sites): the store's own shopper.** Upstream has exactly one `def GetPC()`
  (`GUISTORE.py:990–1008`) and every other module calls `GemRB.GameGetSelectedPCSingle()`
  (`GUIRECCommon.py:57,123`+`:165,171,187,265,301,314`, `InventoryCommon.py:35,48,70,88,198…`,
  `bg2/GUIINV.py:108,130`, `PaperDoll.py:331`, `GUIPortraitCommon.py`, `pst/GUIINV.py`). The port had
  flattened all 42 onto a facade-level `svc.getPC` that exists nowhere, so **everything** that needs the
  selected PC got `undefined`: the store panes had no shopper (see **FA-27** in
  [found-issues](../../found-issues.md)), `InventoryClosed`/drag handlers threw on `getSlotItem`, and the
  records/portrait pages fell back to their constructor actor. Fixed by routing the 17 store reads
  through the module's own `storePC()` (the r1702 port of `GetPC`'s change law) and the other 25 to
  `svc.GameGetSelectedPCSingle()`. Two port laws had to be re-seated while doing it:
  `openStoreWindow` now seeds `PreviousPC` (a stale shopper fired a mid-`GulpDrink` index reset — the
  tavern test caught it charging the wrong drink), and `Store::IsItemAvailable` accepts the facade
  binding before its camel fallbacks (`Store.cpp:59` uses `game->GetSelectedPCSingle`; GUI callers hand
  the facade in). Pin: `r2071-svc-getpc.test.js` (a source-shape scan that no GUI script reads a
  facade-level `getPC`, plus the `storePC`/`resetStorePC` laws), mutation-checked by re-introducing one
  call site. Census **52 → 51 names / 205 → 163 sites**.
- **r2070 — the actor/global-id trio, five mechanical names, and the two-facade defect they exposed (8 names, 12 sites).**
  `getCombatDetails`, `getPlayerPortrait`, `setEquippedQuickSlot`, `useItem`, `loadSymbol`,
  `prepareSpontaneousCast`, `runRestScripts` and `restParty` moved to their upstream spellings; `RestParty`
  is now called positionally (`MenuWindow.py:319`: `GemRB.RestParty(15, dream, 1)`) instead of with an
  options object the binding never parsed. Three defects fell out of running the HUD path afterwards:
  (a) **the host had a second facade.** `apps/game` bound the GUI scripts to a hand-written camelCase bag,
  so every renamed call site became `undefined?.()` on the host path while the census (which reads
  `eng.guiScriptSvc()`) stayed green — the same hiding mechanism FA-22 named, now between _two_ providers.
  Fixed by building the module-facing bag as `{ ...eng.guiScriptSvc(), ...hostSeams }`; the hooks bag
  (`guiHooks.windowServices`) stays host-only, because the engine facade carries `playMovie`/`runGUIScript`
  which route back into those hooks (`playGameMovie` → hook → `playMovie` → …; rule 21).
  (b) **`RestParty.ErrorMsg` was a row name, not a StrRef.** `Game.canPartyRest` reports the
  `strings.2da` row it refused on (port deviation); the binding returned it raw, so MenuWindow's
  `DisplayString(info["ErrorMsg"])` resolved nothing. The row → StrRef step now lives in the binding
  (`plugins/GUIScript/GUIScript.js`, `restParty`), with the generic MayNotRest fallback of
  `GUIScript.cpp:11611–11617`; boot's duplicate `restErrorRef` is deleted and boot delegates.
  (c) `getPlayerPortrait` accepts the Actor object as well as a party id, mirroring the `actorOf` bridge
  every other global-id binding uses (`GUIScript.cpp:6029–6075` takes an int).
  Pin: `packages/engine/test/r2070-svc-actor-bindings.test.js` (REST-1…5, PORTRAIT-1/2). Census 60 → 52.
- **r2069 — the journal trio, map notes and three direct bindings (7 names, 14 sites).** `getJournalSize`,
  `getJournalEntry`, `setJournalEntry`, `setMapnote`, `revealArea`, `setMouseScrollSpeed` and
  `updateTooltipDelay` moved to `GetJournalSize`, `GetJournalEntry`, `SetJournalEntry`, `SetMapnote`,
  `RevealArea`, `SetMouseScrollSpeed`, `UpdateTooltipDelay`. The journal trio is the same three helpers
  on both sides (`plugins/GUIScript/GUIScript.js:2064/2079/2106`), so the signatures line up 1:1;
  `SetMapnote`, `RevealArea`, `SetMouseScrollSpeed` and `UpdateTooltipDelay` had **no** camel seam at
  all, so their old call sites were `undefined` (`?.`) no-ops.
  Deferred, with the reason recorded: **`createMovement`** (2 sites). It does have a facade-visible
  name, but the host drives travel through its own `windowServices` bag, and switching the module to
  `svc.CreateMovement` made the engine facade's binding run instead of the host's seam — the
  GUIW10 travel test lost its `prepareArea` request (`gui-guima.test.js:1383`). That is a host-seam
  design question (which bag the GUI scripts receive), not a rename, so it stays in the allowlist
  until its own round.
- **r2068 — `setGlobal` + `getGameVar` (24 sites).** Renamed to `SetGlobal` / `GetGameVar`
  (`GUIScript.cpp:4111–4147`, `:4156–4192`). Both are safe renames on real installs: `ieVarsMap`
  folds keys to upper case, exactly like upstream's `unordered_map<ieVariable, …, CstrHashCI>`
  (`ie_types.h:108`), so the port's `getGameVar` upper-casing was redundant, and `SetGlobal`'s
  `Number(value) | 0` is what the binding stores anyway. Two things it exposed:
  (a) `GUISAVE` and `bindSaveWindow` pass their own **internal** option bags that keep the camel
  `getGameVar` key (`GUISAVE.js:113,136,272`) — those are module contracts, not facade names, so
  only the sites reading the facade were renamed; and (b) the host's own facade bag
  (`apps/game/gui-window.js`) answered `getGameVar` but not the upstream name, so the HUD's journal
  broke the moment a GUI script used the real name — the host bag now supplies `GetGameVar` and
  (previously missing) `SetGlobal`.
- **r2067 — `getGameTime` (4 sites).** Renamed to the upstream `GetGameTime` binding (`GUIScript.cpp:4775–4782`) in `Clock.js` (both dial updates), `GUIJRNL.js` and `pst/Clock.js`; the six test fakes that supply it now author the upstream key too (they stand in for the facade, so they have to speak the facade's name). Deliberate side effect: the binding divides by `game.time.defaultTicksPerSec` with `??` where the port's camel seam used `|| 15` — upstream has no guard there, so the binding is the faithful one. Three fx-context fakes (`r1456`, `r1516`, `r1517`) keep the camel `getGameTime`: those are the **effect** seam, a different object from the GUI facade.
  The user-visible half: the camel `getGameTime` was never on the GUI facade at all (`svc.getGameTime === undefined`, now pinned by `r2067-svc-getgametime.test.js`), so every `svc.getGameTime?.() ?? 0` read silently produced **0** — the BG2 and PST dials' hour was stuck at 0 and the journal title's time was 0. This is what the `?.`-with-`?? fallback shape hides: a misspelled seam does not throw, it answers a plausible default.

## The 60 names (the r2066 measurement; 48 remain at r2074)

`class` column: `upstream name is X` = the counterpart exists on the facade, so the fix is to call it; `no upstream counterpart` = a Python helper the port never wrote (needs its `.py` read and a home in the module or the shared `*Common.js`).

| name                       | sites | class                                     | first sites                                                                           |
| -------------------------- | ----- | ----------------------------------------- | ------------------------------------------------------------------------------------- |
| `getPC`                    | 40    | no upstream counterpart                   | bg2/GUIINV.js:87, bg2/GUIINV.js:142, bg2/GUIINV.js:194, …                             |
| `getFont`                  | 33    | no upstream counterpart                   | bg2/Container.js:107, bg2/Container.js:108, bg2/Container.js:258, …                   |
| `optionsWin`               | 11    | no upstream counterpart                   | bg2/MessageWindow.js:174, bg2/MessageWindow.js:231, bg2/MessageWindow.js:266, …       |
| `portraitWin`              | 8     | no upstream counterpart                   | bg2/MessageWindow.js:233, bg2/MessageWindow.js:271, bg2/MessageWindow.js:272, …       |
| `version`                  | 8     | no upstream counterpart                   | bg2/Start2.js:31, iwd2/Options.js:76, iwd2/Start.js:127, …                            |
| `refresh`                  | 7     | no upstream counterpart                   | bg2/InventoryCommon.js:295, bg2/InventoryCommon.js:326, bg2/InventoryCommon.js:336, … |
| `actionsWin`               | 6     | no upstream counterpart                   | bg2/MessageWindow.js:180, bg2/MessageWindow.js:262, bg2/MessageWindow.js:263, …       |
| `playDefaultSound`         | 5     | no upstream counterpart                   | bg2/GUISTORE.js:312, bg2/GUISTORE.js:597, bg2/GUISTORE.js:610, …                      |
| `useItem`                  | 5     | upstream name is `UseItem`                | bg2/ActionsWindow.js:227, bg2/ActionsWindow.js:1191, bg2/InventoryCommon.js:861, …    |
| `canLevelUp`               | 4     | no upstream counterpart                   | bg2/GUIREC.js:273, bg2/PortraitWindow.js:256, bg2/PortraitWindow.js:256, …            |
| `getBackgroundSprite`      | 4     | no upstream counterpart                   | bg2/MessageWindow.js:85, bg2/MessageWindow.js:98, bg2/TextScreen.js:221, …            |
| `getBackpack`              | 4     | no upstream counterpart                   | bg2/GUISTORE.js:376, bg2/GUISTORE.js:550, bg2/GUISTORE.js:737, …                      |
| `getTokenDictionary`       | 4     | no upstream counterpart                   | bg2/GUIREC.js:410, bg2/GUIRECCommon.js:553, bg2/LUHLASelection.js:157, …              |
| `helpControl`              | 4     | no upstream counterpart                   | bg2/GUIOPTControls.js:28, bg2/GUIOPTControls.js:120, bg2/GUIOPTControls.js:127, …     |
| `openLoadWindow`           | 4     | no upstream counterpart                   | bg2/GUIOPT.js:89, bg2/GUIOPT.js:89, bg2/GUIWORLD.js:202, …                            |
| `session`                  | 4     | no upstream counterpart                   | bg2/GUISTORE.js:218, bg2/GUISTORE.js:933, bg2/GUISTORE.js:997, …                      |
| `classTables`              | 3     | no upstream counterpart                   | bg2/DualClass.js:163, bg2/DualClass.js:220, bg2/LUProfsSelection.js:194               |
| `combatDetails`            | 3     | no upstream counterpart                   | bg2/GUICommon.js:171, bg2/GUIREC.js:543, bg2/GUIREC.js:741                            |
| `getWindow`                | 3     | no upstream counterpart                   | bg2/InventoryCommon.js:1304, pst/GUIINV.js:349, pst/GUIMA.js:221                      |
| `inventoryMode`            | 3     | no upstream counterpart                   | bg2/GUISTORE.js:453, bg2/GUISTORE.js:1925, bg2/GUISTORE.js:2002                       |
| `pack`                     | 3     | no upstream counterpart                   | bg2/MessageWindow.js:82, bg2/MessageWindow.js:91, bg2/MessageWindow.js:194            |
| `vars`                     | 3     | no upstream counterpart                   | bg2/GUIINV.js:133, bg2/GUIINV.js:154, bg2/GUIINV.js:222                               |
| `closeTopWindow`           | 2     | no upstream counterpart                   | bg2/MenuWindow.js:180, bg2/MenuWindow.js:294                                          |
| `createMovement`           | 2     | upstream name is `CreateMovement`         | bg2/GUIMACommon.js:63, bg2/GUIMACommon.js:72                                          |
| `gameControl`              | 2     | no upstream counterpart                   | bg2/Container.js:231, bg2/GUICommonWindows.js:456                                     |
| `getAnimationFactory`      | 2     | no upstream counterpart                   | bg2/LUProfsSelection.js:254, bg2/PortraitWindow.js:303                                |
| `openInventoryWindow`      | 2     | no upstream counterpart                   | bg2/GUICommonWindows.js:430, bg2/GUICommonWindows.js:430                              |
| `openService`              | 2     | no upstream counterpart                   | bg2/GUISTORE.js:256, bg2/GUISTORE.js:1976                                             |
| `pressQuickWeapon`         | 2     | no upstream counterpart                   | bg2/ActionsWindow.js:232, bg2/ActionsWindow.js:597                                    |
| `returnToStart`            | 2     | no upstream counterpart                   | bg2/GUICommonWindows.js:253, bg2/GUICommonWindows.js:254                              |
| `storeExists`              | 2     | no upstream counterpart                   | bg2/GUISTORE.js:490, bg2/GUISTORE.js:490                                              |
| `time`                     | 2     | no upstream counterpart                   | iwd2/GUIREC.js:1732, pst/GUIREC.js:467                                                |
| `canDualClass`             | 1     | no upstream counterpart                   | bg2/GUIREC.js:272                                                                     |
| `displayOverview`          | 1     | no upstream counterpart                   | bg2/CharGen6.js:78                                                                    |
| `evalConsoleCommand`       | 1     | no upstream counterpart                   | bg2/Console.js:207                                                                    |
| `executeStringForActor`    | 1     | no upstream counterpart                   | bg2/InventoryCommon.js:1089                                                           |
| `gamePath`                 | 1     | no upstream counterpart                   | bg2/Console.js:193                                                                    |
| `gears`                    | 1     | no upstream counterpart                   | bg2/MenuWindow.js:290                                                                 |
| `getActorById`             | 1     | no upstream counterpart                   | bg2/GUISTORE.js:1297                                                                  |
| `getCombatDetails`         | 1     | upstream name is `GetCombatDetails`       | pst/GUIREC.js:1133                                                                    |
| `getIniText`               | 1     | no upstream counterpart                   | bg2/GUIOPTExtra.js:386                                                                |
| `getPlayerPortrait`        | 1     | upstream name is `GetPlayerPortrait`      | iwd2/MessageWindow.js:246                                                             |
| `getRaceRowName`           | 1     | no upstream counterpart                   | bg2/GUICommonWindows.js:185                                                           |
| `inCombat`                 | 1     | no upstream counterpart                   | bg2/InventoryCommon.js:366                                                            |
| `leaveStore`               | 1     | upstream name is `LeaveStore`             | bg2/GUISTORE.js:2009                                                                  |
| `loadReplacesSession`      | 1     | no upstream counterpart                   | bg2/GUILOAD.js:266                                                                    |
| `loadSymbol`               | 1     | upstream name is `LoadSymbol`             | pst/GUIREC.js:340                                                                     |
| `onPaneChange`             | 1     | no upstream counterpart                   | bg2/MessageWindow.js:175                                                              |
| `prepareSpontaneousCast`   | 1     | upstream name is `PrepareSpontaneousCast` | bg2/ActionsWindow.js:1080                                                             |
| `reopenInventory`          | 1     | no upstream counterpart                   | bg2/GUISTORE.js:2012                                                                  |
| `restParty`                | 1     | upstream name is `RestParty`              | bg2/MenuWindow.js:191                                                                 |
| `runRestScripts`           | 1     | upstream name is `RunRestScripts`         | bg2/MenuWindow.js:181                                                                 |
| `setEquippedQuickSlot`     | 1     | upstream name is `SetEquippedQuickSlot`   | pst/FloatMenuWindow.js:157                                                            |
| `setGamedaysAndHourToken`  | 1     | no upstream counterpart                   | bg2/Clock.js:64                                                                       |
| `Spellbook_GetKnownSpells` | 1     | no upstream counterpart                   | iwd2/CharOverview.js:235                                                              |
| `storeRef`                 | 1     | no upstream counterpart                   | bg2/GUISTORE.js:2009                                                                  |
| `tab`                      | 1     | no upstream counterpart                   | bg2/GUISTORE.js:1924                                                                  |
| `tables`                   | 1     | no upstream counterpart                   | iwd2/IDLUCommon.js:253                                                                |
| `toggleRevealDetails`      | 1     | no upstream counterpart                   | bg2/PortraitWindow.js:398                                                             |
| `updateJournalNote`        | 1     | no upstream counterpart                   | bg2/GUIJRNL.js:352                                                                    |

## Fix order

1. **The 2 remaining mechanical spellings** first (`createMovement`, `leaveStore` — both blocked on which bag the GUI scripts receive, see r2069/r2070): rename each call site to the upstream name. They need no new behaviour, and each rename removes a guaranteed `TypeError`. The other 8 landed in r2067–r2070.
2. **The 50 helpers**, highest site count first (`getPC` 40, `getFont` 34, then `optionsWin`, `portraitWin`, `actionsWin`, `refresh`, …), each with its Python source read: a module-local helper stays module-local; a helper several modules share belongs in the family's `*Common.js`, never on the facade (the facade is the upstream `GemRB` module, not a bag of script helpers).
3. Re-run the census after each slice; the allowlist in `r2066-svc-names.test.js` only ever shrinks.

4. **Done (r2108).** Every name is bound; the allowlist in `r2066-svc-names.test.js` is empty and the test
   fails on the first new unbound name. The shapes the sweep found are the useful part: a Python module
   helper flattened onto `svc` (the 50 helpers), a misspelt binding, a function parameter or module global
   published on the bag, and a `core->` value nobody bound. New GUI work should look for the same four.
