# Decision log — rounds 2087–2216 (2026-12-07 to 2026-12-08)

Archived verbatim from [decisions.md](../decisions.md) at r2234 (rule 7: the living log is
append-only, older entries move here unchanged; only relative links were re-pointed one directory
up). Covers `SetVar`'s `UpdateActorConfig`, parity wave 19, the quality review, the docs link gate and the Setup* HP laws (r2216). The next entry in the living log is r2217.

## 2026-12-07 · r2087 — one law, two facades: `SetVar` gets its `UpdateActorConfig` back

The r2066 census listed `vars` (3 sites, all `GUIINV.js`) as a facade name the scripts read and the
facade never defines. Upstream's three sites are plain bindings —
`GemRB.SetVar ("TopIndex", 0)` (`bg2/GUIINV.py:100`), `GemRB.GetVar ("TopIndex")` (`:115`), `:195` —
so the slice looked mechanical. It was not: reading the binding showed the port had **two**
implementations of it in `boot.js`, and the GUI scripts were getting the wrong one.

- `guiScriptSvc()` — the object every GUI script receives — wrote the dictionary and stopped.
- `guiScript` (the object the GUIScript plugin helpers take as `self`) carried the faithful law.

`GemRB_SetVar` (`GUIScript.cpp:3971–3978`) is not just a dictionary write: it ends with
`UpdateActorConfig ()`, and upstream's comment says why — _"this is a hack to update the settings
deeper in the core"_. `UpdateActorConfig` (`Actor.cpp:1570–1633`) refreshes `CFGCache` from the
dictionary: the critical-hit shake strength, the feedback level (`core->SetFeedbackLevel`), the
selection/command sound frequencies, the footsteps/war-cries flags, and the difficulty trio
(`gameDifficulty`, `difficultyDamageMod`, `difficultyLuckMod`, plus the Story Mode immunities). The
port re-ran it at `LoadGame` (`Interface.cpp:2583`) and through GUIOPT's slider seam
(`setGameplayOption`), and nowhere else — so a control whose `OnMouseUp` calls `SetVar` (the
autopause toggles, the effect-text level, anything a later script writes) left the cached values
stale until the next load. `GetVar` had the same split: the faithful version round-trips
`Py_NoneAsInt` (`GUIScript.cpp:3924`), the script-facing one deleted the key instead.

Decision: the script-facing facade adopts the faithful law — `String(name)`, `Number(value) | 0`
coercion, `PY_NONE_AS_INT` for None, `getVar` mapping the magic and missing keys to `null`, and the
`UpdateActorConfig` call. `PY_NONE_AS_INT` moved above both objects so there is one declaration for
it. Because `refreshActorConfig`'s getter reads `Game::difficulty` for the `Difficulty Level` key
(the canonical store an earlier round established), `setVar` writes that too — the same two-write
law `setGameplayOption` already followed — otherwise a script-written difficulty would land in the
dictionary and never reach the cache.

Not done here, deliberately: the two facades still exist, and only the `getVar`/`setVar` pair was
reconciled. Whether `guiScript` and `guiScriptSvc()` should be one object is a structural question
(a rule 11/13 "one canonical home" sweep of `boot.js`), not a bug fix; it is recorded as the next
step of this family rather than guessed at now.

Pins: `r2087-svc-setvar-law.test.js` — SETVAR-1 the cached shake strength follows `SetVar`,
SETVAR-2 the difficulty trio (slider 2 → `CFGCache.gameDifficulty` 3, 0 → `Difficulty.Easy`),
SETVAR-3 the None round-trip and a missing key, SETVAR-4 no `vars` bag on a real facade.
`r1893-guiinv-refresh.test.js` keeps the three inventory sites honest: its fake svc now has a
throwing `vars` getter. Census 33 → 32 names, 55 → 52 sites.

## 2026-12-07 · r2088 — `getWindow`: the host mirrored the engine, so nobody noticed

The census listed `getWindow` as an unbound facade name with three sites. Upstream's three sites are
all `GemRB.GetView`:

- non-PST `UpdateSlot` — `Window = GemRB.GetView ("WIN_INV")` (`InventoryCommon.py:756`);
- PST map notes — `MapWindow = GemRB.GetView ("WIN_MAP")` (`pst/GUIMA.py:112`);
- PST auto-equip — `UpdateInventoryWindow (btn.Window)` (`pst/GUIINV.py:259`), the control's own
  window.

And `bg2/GUIINV.py:27` is where `WIN_INV` comes from: `Window.AddAlias("WIN_INV")` on the inventory
page itself. So the registry is the law, and every module that needs the page reads the alias.

The port's `apps/game` supplied `getWindow: () => getScriptingView("WIN_INV", 0)` — an exact mirror of
that law, which is precisely why nothing broke and why the name survived: the HUD path got the right
window through a substitute, the engine path was never exercised, and the PST variant
(`svc.getWindow?.() ?? null` after a real `WIN_MAP` read) was dead weight. Two of the three sites had
already been written "the right way, with a fallback to the wrong way", which is the signature of a
seam somebody meant to retire.

Decision: all three read the registry, no facade name. The PST auto-equip keeps `btn.Window` (as
upstream) and logs a control with no window instead of guessing a view (rule 12). The host member is
deleted.

Test consequence worth recording: three harnesses built plain-object "windows" and handed them to
`svc.getWindow`, so the alias path was never exercised. Each now gives its fake the two `View` methods
a real window has (`assignScriptingRef`, and a `removeScriptingRef` that really unregisters, since
`View.AddAlias`'s overwrite path evicts the incumbent), clears the process-global group first
(`ScriptEngine.GUIDict.delete("win_inv")` — the registry outlives a harness), registers it as
`WIN_INV`, and exposes `getWindow` as a **throwing** getter. That last part is the general
prevention now in `lessons-learned.md`: a fake that quietly authorises the name under test cannot
distinguish a fixed path from a broken one.

Pins: `r1883-inventory-slots.test.js`, `r1893-guiinv-refresh.test.js`, `r2028-pst-guiinv.test.js`
(aliased fake windows + throwing `getWindow`), plus the census test. Census 32 → 31 names,
52 → 49 sites; the PST family reads zero.

## 2026-12-07 · r2089 — a binding that spoke the engine's signature, and the names invented around it

The store family's smallest census name was `getActorById` (one site): the temple cure pane looked the
store owner up itself before passing it as the spell's caster. That lookup existed because the binding
table carried `ApplySpell: "applySpell"` — a bare alias to the port's _engine_ face, whose signature is
`(ref, target, caster, level)`. Upstream's binding is a different function:

```
GemRB.ApplySpell (globalID, resref[, casterID])
```

`PARSE_ARGS(args, "iO|i")` (`GUIScript.cpp:11305`), the target resolved by GET_ACTOR_GLOBAL (:11308),
and the caster by upstream's own chain — `casterID < 1000 → game->FindPC`, otherwise the **current
area's** `GetActorByGlobalID`, then the game's, and the target itself when nothing resolves
(:11310–11318) — then `core->ApplySpell(resref, actor, caster, 0)`. So in upstream's world the caller
passes _ids_, and the binding owns every lookup.

Five scripts in the port call it in upstream's order — `bg2/Game.py:40,46` (the Edwin and Anomen
epilogue spells), `GUICommon.py:197` (`AddClassAbility`'s `AP_*` arm), `LUHLASelection`'s `AP_*` list,
and `GUISTORE.py:1885–1892`'s temple cures — so each one handed an actor object to the _resref_
parameter. Through the bare alias that meant `core->ApplySpell("[object Object]", …)`: a lookup miss and
a silent no-cast, on paths that run in the real game (companion epilogues, class abilities, temple
healing). The one site that used the engine's order had to re-implement GET_ACTOR_GLOBAL in script
code, which is where `getActorById` came from.

Decision: fix the binding, not the five callers. It now takes upstream's signature, accepts a live
Actor or an id on each side through the port's `actorOf` (the established GET_ACTOR_GLOBAL equivalent),
follows the caster chain exactly, and answers `null` with a rule-12 log for an unresolvable target or a
missing resref instead of casting into the void. The five sites call it in upstream order; the temple
pane passes `StoreOwnerID` and lets the binding resolve it; the host's `applySpell` and `getActorById`
store-bag members are deleted.

Worth recording as a pattern: three of this sweep's findings (`svc.refresh`, `svc.getWindow`,
`svc.getActorById`) were _compensations_ — script-side code working around a binding or seam that did
not match upstream. The census name is the symptom; the defect is one layer underneath, in the binding
table, and only reading the `.cpp` signature shows it. The same table still carries a few aliases whose
upstream argument shapes have not been compared — that comparison is the next sweep of this family.

Pins: `r2089-applyspell-binding.test.js` (APPLY-1..5, including the whole caster chain and both logged
refusals), `r1918-store-heal.test.js` re-pinned on `casterID`, and `gui-inventory.test.js`'s four store
fakes moved to the binding's shape. Census 31 → 30 names, 49 → 48 sites.

## 2026-12-07 · r2090 — an argument the seam dropped, and a bag that was pure noise

Two smaller findings closed together because they are the same shape: an argument upstream passes that
the port's seam did not carry.

**`svc.classTables` (3 sites).** `DualClass.js` and `LUProfsSelection.js` handed a
`{Classes, ClassText, KitList, …}` bag to `GUICommon`'s `getClassRowName`/`getKitRowName`/
`getActorClassTitle`. Upstream keeps those tables in `CommonTables`' module globals
(`CommonTables.py:41–54`, loaded once by `CommonTables.Load()`), and the port mirrors that exactly
(`CommonTables.js` state + `getCommonTables()`), with `resolveTables(tables)` falling back to the
globals whenever no bag is passed. None of the three bags was ever supplied by a host, so the helper's
fallback limb was doing the work; had anyone filled one, it would have silently _overridden_ the
canonical cache with a second copy — the "two homes for one law" shape this sweep keeps meeting. The
arguments are deleted.

**`GemRB.GetString`'s flag word.** The binding is `PARSE_ARGS(args, "O|i")` with `flags = 0`, then
`core->GetString(strref, STRING_FLAGS(flags))`; `Interface::GetString` uses that word twice — `NONE`
lets it apply the dictionary's "Strref On", `STRREFOFF` suppresses it, and the ALL_STRINGS_TAGGED
feature or's in `RESOLVE_TAGS` (Interface.cpp:1353–1372). The facade's seam was
`getString: (ref) => getString(ref)`, which forwarded `undefined` as `options`: on any game without
ALL_STRINGS_TAGGED (classic BG2, IWD, PST) `flags | undefined` is NaN and "Strref On" is lost, and a
script that passed flags had them dropped on the floor. It is now
`getString: (ref, flags = STRING_FLAGS.NONE) => getString(ref, flags)` — the default belongs on the
seam, because the binding's own default is Python's `0`.

Both are pinned by `r2090-gui-seam-args.test.js`, including a source guard on the facade shape: the
regression is invisible to behaviour tests (a NaN flag word simply resolves fewer tags), so the guard
is what keeps it fixed.

Census 30 → 29 names, 48 → 45 sites. FA-52, FA-53.

## 2026-12-07 · r2091 — three module calls the facade was standing in for

The `svc.*` census (`audit-svc-names-r2066.md`) keeps finding names the port invented, but these three
are a different shape from the previous slices: they are not misspelled or missing **bindings**, they
are Python **module** calls (`GUICommonWindows.CloseTopWindow`, `Button.SetBAM`, `Button.SetSprites`)
that a script reaches through an `import`, so no `GemRB.*` binding was ever going to exist. The port
had flattened each into a facade member, and the flattening also moved the law:

- `MenuWindow.py:93,308` → `GUICommonWindows.CloseTopWindow` (`GUICommonWindows.py:130–136`). The port
  already exports `closeTopWindow(svc)`; `restPress` and the Esc button now call it. The new
  `MenuWindow → GUICommonWindows` edge is upstream's own `import GUICommonWindows`, and it closes the
  cycle that already ran the other way (`GUICommonWindows → MenuWindow` for
  `UpdateMenuWindowControls`); both sides are function declarations, so the ESM cycle is harmless at
  call time. The old `svc.closeTopWindow?.()` was additionally silent on a real boot (rule 12).
- `PortraitWindow.py:69` → `hpBar.SetBAM("GUIHITPT", band, 0)`. `Button.SetBAM` is
  `SetPicture(GetSprite(resref, pal, cycle, frame))` (`GUIClasses.py:343–344`), so the severity band is
  the **cycle**. The port's `getAnimationFactory(...).getFrame(band, 0)` passed the band as the _frame_
  — a wrong argument slot that only an IWD2 boot would have shown. It now calls `setBAM`. Rule 12's
  warning survives as `!hpBar.picture` after the call (upstream's `GetSprite` is silent).
- `LUProfsSelection.py:365` → `Star.SetSprites("GUIPFC", 0,0,0,0,0)`, i.e. `Button_SetSprites`
  (`GUIScript.cpp:2386–2419`). The pre-check on the BAM goes away because upstream calls
  unconditionally and the binding logs its own missing-resource error.

**The one that had to stay indirect.** `GUICommonWindows.py:288–291` is
`import GUIINV; GUIINV.OpenInventoryWindow ()` inside a **shared** module. Python's `sys.path` puts the
game's own GUIScripts directory first (`GUIScript.cpp:13245`), which the port mirrors in
`resolveGuiScriptModule` — so a static `./GUIINV.js` import would have been a BG2-ism leaking into
PST/IWD2 (rule 15), exactly the class of bug the old host seam was hiding: the host always filled
`hudServices.openInventoryWindow` with the BG2 window. The click now dispatches
`RunFunction("GUIINV", "OpenInventoryWindow")` (`Interface.cpp:1959–1967`) — the port's own resolution
of that same order, and an argument-less call passes the facade, which is the binding law upstream
relies on. The host member is deleted (rule 13).

Census 29 → 26 names, 45 → 39 sites. FA-54, FA-55, FA-56.

## 2026-12-07 · r2092 — the load list the host was opening for the engine

`GUIOPT.py:453–455` (`LoadGamePress`) and `GUIWORLD.py:149–152` (`LoadPress`, the death window's Load
button) are the shortest bodies in the GUI scripts: the first is `GemRB.SetNextScript ("GUILOAD")`, the
second `GemRB.QuitGame (); GemRB.SetNextScript ("GUILOAD")`. The port read an invented
`svc.openLoadWindow` first — a host member — and used the script hand-off only as the fallback. Two
consequences, both user-visible on the web host: the authored buttons opened the host's list without
raising QF_CHANGESCRIPT (so no GUILOAD script state existed), and the death window `return`ed before
`QuitGame`, i.e. the dead session kept running underneath the load list.

Both bodies are upstream's again; the host keeps its own HUD toolbar Load member, which is the host's
API rather than a script seam. Restoring the pair exposed three host assumptions the seam had masked,
and each was resolved toward the engine rather than around it:

- **The list arrives a frame later.** QF_CHANGESCRIPT is drained by `Interface::HandleFlags`
  (`Interface.cpp:889–893`), so `apps/game`'s HUD test pumps one Main frame instead of expecting a
  synchronous hand-off. That is the upstream ordering, not a host quirk: `SetNextScript` only sets the
  flag (`Interface.cpp:4238–4242`).
- **The game-over Load really quits.** With `QuitGame` first, HandleFlags closes the window stack
  (`:824`) and the list opens over it — the death window does not survive to return to. The test now
  asserts that end state instead of a host-era "Cancel returns to the game-over choices".
- **The page name is a projection.** `hud.getTopPage()` returned null for a page the engine opened
  itself; it now derives the page from the scripting group the top window was registered under
  (`RegisterScriptableWindow`, `GUIFactory.cpp:14–22`) and keeps the host's own tags only as a hint.
  Same rule as elsewhere: the engine owns the window stack, the host names what it sees.

Census 26 → 25 names, 39 → 35 sites. FA-57.

## 2026-12-07 · r2093 — the bag that could never open, and the resref the Function word read

`GUISTORE.isContainer` asked `svc.storeExists(item.Name)`. No facade defines that member, so on a real
boot `canOpenBag` was always false and the shop pane could not open a bag — a container item simply sat
there. Upstream's test is `Item['Function'] & ITM_F_CONTAINER` (`GUISTORE.py:1148`, `:1694`), and that
word is not a store-window concern at all: `GemRB.GetItem` computes it (`GUIScript.cpp:9164–9206`), with
CAN_DRINK/CAN_READ/CAN_SELECT/CAN_STUFF. The port already owns the computation once, as `itemFunction`
in `InventoryCommon.js` (built for the item-description window), so `isContainer` now asks it.

Wiring the canonical law exposed a second defect in it: the CAN_STUFF limb called `gamedata->Exists` with
`item.ItemResRef`, but an engine `Item` carries its own resref as `Name` (`Item.js:195`; `ItemResRef` is
the slot-side field, `CREItem`). So the STUFF bit had never been set for **any** real item — the
existing pin in `gui-item-description.test.js` passed only because its fake authored `ItemResRef`, the
same fixture-authors-the-name hazard as FA-22. `itemFunction` now takes upstream's resref explicitly
(`(gs, item, resref = item.Name)`), matching `GemRB.GetItem`'s argument, and the fake carries `Name` as
the engine does.

Same round, same family: the invented `svc.inventoryMode` override is gone. Upstream is
`Inventory = GemRB.GetView ("WIN_INV") is not None` (`:174`), which the port already had as the `??`
fallback; the two fixtures that had been _authoring_ the override (r1919, r1920) now answer the alias
lookup instead — close enough to a boot that the real BG2:EE store test opens BAG06 through the same
path.

Census 25 → 23 names, 35 → 30 sites. FA-58.

## 2026-12-07 · r2094 — the game control is a view, not a facade bag

Two `svc.gameControl` reads, both invented. Upstream's game control is not a `GemRB.*` binding at all:
`Interface::StartGameControl` aliases the control view into the scripting group `"GC"`
(`Interface.cpp:701–710`, `viewAddAlias(target, "GC", 0)`), and `GUICommon.py:770` pins it once as a
module global — `GameControl = GUIClasses.GView(ID=0, SCRIPT_GROUP="GC")`. The port had flattened that
global into a facade bag nobody defines, so each read fell through to its `??` fallback and both
fallbacks were the wrong law.

`Container.py:128` is `ContainerWindow.SetEventProxy (GUICommon.GameControl)`. A proxied view is how
GemRB forwards a window's keys and clicks to the control (`View.cpp:673–684`); with `null` the loot
window kept every event to itself, so the party could not be walked or acted with while looting.
`GUICommon.js` now exports `gameControlView()` = `getScriptingView("GC", 0)` — the module global,
resolved per call exactly as Python resolves the attribute — and the container assigns that.

`GUICommonWindows.py:319` is `GameControl.GetTargetMode()`, the binding at `GUIScript.cpp:3231–3241`.
The old read made an armed-target press on a portrait _select_ that PC instead of casting/using on
them, because `TARGET_MODE_NONE` was the only answer it could ever get. The press now asks the bound
`gameControlGetTargetMode`, logging an ERROR and falling back to `TARGET_MODE_NONE` when a host omits
it (rule 12) rather than inventing a second source.

The pin earned a strengthening pass: the container fixture aliases a real `View` through
`viewAddAlias(view, "GC", 0)` before opening, so `window.eventProxy === getScriptingView("GC", 0)`
no longer passes on two nulls.

Census 23 → 22 names, 30 → 28 sites. FA-59.

## 2026-12-07 · r2095 — two laws the ported scripts asked a member nobody defines

`InventoryCommon.OnDragItem` (`InventoryCommon.py:92`) refuses an armour swap with
`GemRB.EvaluateString ("ActuallyInCombat()", True)`. The port asked `svc.inCombat?.()`, which no facade
member answered. The web host carried a stand-in for it (`() => eng.evaluateString("ActuallyInCombat()")`),
which is exactly the rule-13 shape that hides a defect: on the browser the law worked, and on every other
boot — headless probes, the CLI, a harness — `inCombat?.()` was `undefined`, so **armour could be swapped
in the middle of a fight** and the AC changed under the player without the refusal message.

The site now asks the real binding, the facade's `EvaluateString` (`GUIScript.cpp:7930–7944`, which sends
the current area the way upstream does), logs an ERROR when a host has no such member, and the host's own
`inCombat` member is deleted rather than kept beside the law.

`GUICommonWindows.GetActorRaceTitle` (`GUICommonWindows.py:68`) is `GUICommon.GetRaceRowName (actor)` — a
Python _module_ call. The port had flattened that onto the facade too (`svc.getRaceRowName`), and again
nothing defined it: every IWD2 race title resolved through the empty-string row. It now calls the port's
canonical `getRaceRowName` (`GUICommon.js:156`), passing the IWD2 branch flag and the facade the IWD2
subrace lookup needs — the same function the chargen pages already use.

Both fixes came with the fixtures that had been _authoring_ the invented names. Each armour-law harness
(`r1884`, `gui-inventory`, `r1889`, `r1653`) now answers the exact trigger text and asserts it, so a
drifted call fails instead of passing on a name the test itself supplied; the race-title pin drives a real
`racetext` table with its `ID` column.

Census 22 → 20 names, 28 → 26 sites. FA-60.

## 2026-12-07 · r2096 — the journal edit whose binding landed on the other facade object

The personal-note editor is a documented port extension (2026-12-06): selecting a saved note reopens the
editor on it and Done rewrites the text, a flow upstream's own Python leaves as a TODO — "too annoying
to implement" (`GUIJRNL.py:220–222`). The engine half was ported and pinned
(`GUIScript.js`'s `updateJournalNote`, which writes the note's text through the TLK override table
exactly as `SetJournalEntry` allocates one), and `boot.js` did expose it — on `guiScript`, the
host-facing object, not on `guiScriptSvc()`, the bag the GUI scripts are bound with.

So `svc.updateJournalNote` was `undefined`, and the Done handler's `!svc.updateJournalNote?.(…)` took
its refusal branch: "Could not update journal note", the editor never closed, and the edit was lost.
A fixture that supplied the member hid it, the FA-22 shape again. The binding now sits on the facade
beside `createString`, with the same TLK seam.

The pin drives the whole flow instead of the add path only: the editor seeds the saved text, Done writes
the new text and the window closes with its alias cleared. Writing it also pinned the override-table
contract the fake had wrong — the engine passes `INVALID` to mean "allocate a fresh ref" and an existing
override ref to mean "update in place", so a note edit legitimately moves the journal entry's `strRef`.
Census 20 → 19 names, 26 → 25 sites. FA-61.

## 2026-12-07 · r2097 — an action handed to the trigger evaluator

Talking to an item is `GemRB.ExecuteString ("StartDialogOverride(\"…\",Myself,0,0,1)", pc)`
(`InventoryCommon.py:960–968`). The binding's second argument is the **sender**, so `Myself` is that PC
(`GUIScript.cpp:7878–7899`); the port's own binding accepts the Scriptable directly for exactly this kind
of in-tree caller. The script asked an invented `svc.executeStringForActor(pc, text)`.

The web host did provide it — and there the defect hid behind the wrong half of the script engine: both
`executeStringForActor` and the host's `executeString` called `eng.evaluateString(sender, text)`, the
_trigger_ evaluator (`GameScript.cpp:1994–2018`). An action text handed to `generateTrigger` does not
parse, so it silently executed nothing: the item dialog never started, `SetCursorState(0)` in the death
window's body never ran, and `AdvanceTime` from the area-info pane never advanced anything.

The site now calls the facade's `ExecuteString` in upstream's order, with a logged ERROR when a host lacks
it, and both host members are deleted so the engine's action law is the only path (rule 13). The pin
asserts the exact string _and_ that the PC arrives as the sender, so `Myself` provably resolves to that
actor. Census 19 → 18 names, 25 → 24 sites. FA-62.

## 2026-12-07 · r2098 — the Dual Class button that was never pressable

`GUIREC.py:101` asks `GUICommon.CanDualClass (pc)` — a module call, like the `GetRaceRowName` case one
round earlier. The port had flattened it onto the facade (`svc.canDualClass`), nothing bound it, and the
records page built its control 0 state from `undefined`: the Dual Class button was DISABLED on every
boot, so no player could begin a dual-class from the records screen.

`GUICommon.js` owns the module function again — `canDualClass(actor, gameData, tables)` — and the rule
itself stays in its one home, `core/DualClass.js` (the port already had it there for the host's
`eng.canDualClass` and for `DualClass.js`'s commit path). The only real question was the actor table set:
`initActorTables` builds `id2ClassName`, `dualSwap`, `classcount`… and is far too heavy to run per
repaint, while upstream's `CommonTables` globals are built once. So the port memoises it per game data in
a `WeakMap` (nothing retains a discarded GameData) and logs a WARNING when the game data has no
`classes.2da` rather than letting upstream's FATAL exit take a host down (rule 12).

The pin is a real BG2:EE boot. The harness PC is a blank sheet, so it could not dual-class for a reason
that had nothing to do with the wiring — the test now raises the six base stats to the `abdcscrq` /
`abdcdsrq` minimums, proves `eng.canDualClass(pc).can`, and asserts the button is UNPRESSED; the fake
`canDualClass` member it used to author is deleted, so the assertion can only pass through the real law.
Census 18 → 17 names, 24 → 23 sites. FA-63.

## 2026-12-07 · r2099 — `Gears` was an argument, so every window got the clock

`def SetupMenuWindowControls (Window, Gears = None, CloseWindowCallback = None)` (`MenuWindow.py:81`). The
port read `svc.gears ?? true`, i.e. it turned a _parameter_ into a facade global and then gave every call
site the same fallback. Upstream's callers disagree on purpose: `MessageWindow.py:60` and
`iwd2/MessageWindow.py:24` pass `1` (the pause/clock button, and the control id the rest button takes),
while `pst/MessageWindow.py:74` passes nothing. So PST's option pane grew a clock button upstream never
creates there, sitting where its rest button should be.

The function takes upstream's parameter again (`gears = false`, the two MessageWindow sites pass `true`,
PST passes nothing), which is the whole fix — one call site never had an opinion, it had a default it
should not have seen.

The pin is a **throwing** getter: the HUD fixture defines `get gears() { throw … }`, so re-introducing a
facade read fails loudly instead of quietly defaulting, and the existing clock-dial assertions keep
proving the BG2 sidebar really is built with `Gears = 1`. Census 17 → 16 names, 23 → 22 sites. FA-64.

## 2026-12-07 · r2100 — the IWD2 race lookup read a facade member nobody defined

`IDLUCommon.GetRace (pc)` (`iwd2/IDLUCommon.py:41–46`) is two `GetPlayerStat` calls and
`CommonTables.Races.FindValue ("ID", Race)` — the module global the port already loads through
`CommonTables.js`. The port had `tables ?? svc.tables ?? null`: a third optional argument is fine (several
in-tree callers pass their own set), but the _fallback_ pointed at a facade member nothing defines. So
every caller that passed no table set got `null` — the module's own `SetupSavingThrows` (`:58`) and the
IWD2 paperdoll path — and the subrace-packed race row never resolved.

The fallback is `getCommonTables()` again, which is what upstream reads. The pin proves both directions:
the globals answer when no argument is given (served through `loadCommonTables`), and an explicit
argument still beats a deliberately wrong `svc.tables` — so the test cannot pass by accident on either
side. Census 16 → 15 names, 22 → 21 sites. FA-65.

## 2026-12-07 · r2101 — the store module's state goes back where upstream keeps it

`GUISTORE.py` holds `Store`, `Bag`, `inventory_slots` and `ItemButtonCount` as **module globals**, and
`OpenStoreWindow ()` takes no arguments at all — its first act is `Store = GemRB.GetStore ()`
(`:166–260`). The port instead threaded a host-built `session` bag (the engine's `StoreSession`) into every
pane. Seven binders read it, three of them through `const { session, getString } = svc`, which is why the
facade census only ever saw four sites: the destructuring hid the rest from a `svc\.` scan. Alongside it
went `tab` (which service to open on, a host argument where upstream reads `store_buttons[0]`),
`storeRef`, and two host members standing in for real bindings — `leaveStore(ref)` and
`reopenInventory()`.

The consequences ranged from "nothing opens without the host bag" to a state leak the user could see:
`CloseStoreWindow` never called `GemRB.LeaveStore ()` (`GUISTORE.py:123`, `GUIScript.cpp:7062–7075`), so
the core kept the old store current and the next merchant visit traded the previous shop's stock. It also
skipped `SetSelectionChangeHandler (None)` and `CloseTopWindow ()` on the non-inventory branch
(`:135–142`), so the selection handler and the top window outlived the pane.

Now: the session is bound where the engine creates it (`openStoreSession` → `bindStoreSession`), every pane
reads the module global and logs an ERROR if a host opens one unbound (rule 12), the first service is
`store_buttons[0]` again, and `closeStoreWindow` runs upstream's body line for line — `LeaveStore`, then
`GUIINV.OpenInventoryWindow ()` or `GamePause(0, 3)` + `SetSelectionChangeHandler(None)` + `CloseTopWindow()`.
The fixture side had to move too: 8 test helpers used to put a `session` on their svc bag and now bind it,
and `r1666`'s CloseBag pins count `svc.LeaveStore` (the binding) instead of the invented member.

Census 15 → 10 names, 21 → 13 sites. FA-66.

## 2026-12-08 · r2102 — the quick-weapon law goes back into ActionsWindow

`ActionQWeaponPressed (which, reset = True)` (`ActionsWindow.py:549–567`) is a **module function** in the
GUI script, called by the quick-weapon button (`:232`) and by `SelectWeaponSet (setIdx)` with `reset =
False` (`:299–302`). The port had the law one layer down, in `plugins/GUIScript/GUIScript.js`
(`pressQuickWeapon(gs, actor, slot)`), reached from the bar through a boot host service and from the host
through its own member — the shape rule 13 warns about, and the copy had drifted from upstream in three
places while it sat there:

- the current set was recomputed as `inventory.getEquippedSlot()` + `QuickWeaponSlots.indexOf(...)`
  instead of `GemRB.GetEquippedQuickSlot (pc, 1)` (`:552`) — the binding's own translation law, including
  what it answers when the equipped slot is not one of the four quick-weapon slots;
- the IWD2 `reset` clamp was missing (`:554–556`, "on the main action bar we always present the same
  slot"), so an IWD2 bar press could ask for a set other than the one it draws;
- the magic slot was tested by comparing inventory slots, where upstream tests the slot-table row
  (`qs == 38`, `:558–559`).

The law is now `actionQWeaponPressed(svc, pc, which, reset = true)` in `ActionsWindow.js`, module level with
the binding surface passed in — the same shape as `quickSpellButton` in the same file, so the rule pins
without a CHU window (rule 8). The plugin function, the boot service member and the host member are
deleted. Upstream's literal 38 is the BG2 slot-table row for the magic slot; the port asks the game's own
slot table for that row so IWD2 and PST compare their own number (rule 15 — identical on BG2, where the
row is 38).

Two supporting divergences surfaced while wiring it and are fixed in the same round:

- `GameControlSetTargetMode` in the facade set `targetTypes` to the default filter only. Upstream
  (`GUIScript.cpp:3205–3221`) does `gc->SetTargetMode(TargetMode(Mode & GA_ACTION))` and
  `gc->targetTypes = (Mode & GA_ACTION) | Types`, with `Types` an optional second argument. The attack arm
  of the quick-weapon law passes `GA_NO_DEAD | GA_NO_SELF | GA_NO_HIDDEN` and relies on the mode bits being
  OR'd in, which is exactly what the old copy dropped.
- The facade carried no `displaymsg`. Every GUIScript.cpp entry point can print through
  `core->GetDisplayMessage()`, and `GemRB_SetEquippedQuickSlot` does — the curse refusal and the set
  feedback (`GUIScript.cpp:10939–10984`). A bag-bound `svc.SetEquippedQuickSlot (pc, …)` therefore threw on
  `gs.displaymsg.displayConstantString` before it could say anything; the facade carries it now, which also
  un-breaks the IWD2 chargen and PST float-menu callers of the same binding.

Census 10 → 9 names, 13 → 11 sites. FA-67. Pins: `quickslot.test.js` on real BG2 demo data (cursed set
refused with the HC string, the switch equips, the next press arms attack with the exact filter word, the
one after clears it) and `r1652-wave10-guisc.test.js` (the keymap's `ActionQWeapon2Pressed` still equips
set 2, now through the real binding rather than a recorded host member).

## 2026-12-08 · r2103 — world-map travel: the name, and the binding behind it

`GUIMACommon.MoveToNewArea` ends with `GemRB.CreateMovement (travel["Destination"], entrance,
travel["Direction"])` (`GUIMACommon.py:34`). The port read `svc.createMovement` — a camelCase spelling no
facade defines — and the defect stayed invisible because this module is bound with two different bags. The
host's authored map page (`apps/game` `windowServices`) carried its own `createMovement` member calling
`eng.createMovement`, so a click on the world map worked. Boot's `RunFunction("GUIMA",
"OpenTravelWindow", d)` path (`ScriptableRuntime`) hands the module `guiScriptSvc()`, which has no such
member, so that travel pane logged "no CreateMovement seam" and refused every destination.

Looking at the real binding to fix the spelling turned up a second, worse defect: `CreateMovement` read
`gs.game?.currentArea`, and `Game.currentArea` is the area-name **string** (`Game.js:216`, `:457`) — the Map
is `Game::GetCurrentArea()`. Every call therefore fell into `scriptError("CreateMovement", "no map")`. Both
halves were dead code that nothing exercised, which is exactly why the census matters.

Now there is one implementation, module level in `plugins/GUIScript` (`createMovement(gs, area, entrance,
direction)`), doing upstream's work: `TEAM_MOVEMENT` decides `CT_WHOLE` versus `CT_GO_CLOSER`
(`GUIScript.cpp:2779–2783`), `GetCurrentArea()` gives the Map, and `Map::MoveToNewArea` receives
`direction >>> 0` as upstream's `(unsigned int)` cast does. The port's one platform deviation stays where
it was and is now inside the binding rather than beside it: `Map.cpp:263` loads the destination
synchronously, while a web host must prepare it, so `game.services.prepareArea` (wired in `apps/game
main.js`) is awaited and the promise is handed back to `GUIMACommon.py:35–40`'s travel feedback. Every
refusal logs (no map, destination unprepared, source area changed, load error).

The boot API keeps `eng.createMovement` as a one-line delegate to that function (the host's keymap travel
still uses it), and `windowServices` no longer carries a `createMovement` member at all — the facade's
`CreateMovement` is what the script finds there now.

Census 9 → 8 names, 11 → 9 sites. FA-68. Pins: `gui-guima.test.js` (the harness bag speaks the binding
name; the no-seam path still logs and stops; the promise branch still defers the travel feedback) and its
real BG2:EE case, which travels on a destination click through the binding with the asynchronous ARE
preparation.

## 2026-12-08 · r2104 — the chargen overview step calls the function it imports

`CharGen6.py:97` ends with `return DisplayOverview ()`, the `CharGenCommon` module function. `CharGen6.js`
already imported that exact function — and still asked `svc.displayOverview (6)`, with `onLoad` manufacturing
the member (`{ ...svc, displayOverview: (step) => displayOverview(step, svc) }`). Nothing bound it on the
engine facade, so any caller that reached the chargen-6 step through the real bag got `undefined` back
instead of the overview, silently.

The host was leaning on the same seam in the opposite direction: `apps/game/random-hero.js` passed
`displayOverview: () => null` purely to keep the overview window from opening while it generated a
character. That is a host convenience standing where the engine seam belongs (rule 13), and it also made the
invented name look intentional.

Now the body calls the imported `displayOverview(6, svc)` and nothing else, and the first half of
`CharGen6.py`'s OnLoad — the skills/profs/spells reset and the arcane/divine slot rebuild (`:21–95`) — is
exported as `resetCharGenSkillPicks(pc, svc)`. The host's generator calls that, so it runs the engine's
picks law and simply does not ask for the GUI step it never wanted.

Census 8 → 7 names, 9 → 8 sites. FA-69. Pins: `gui-chargen-skills-overview.test.js` now observes the step
the honest way — through the window `DisplayOverview` loads (`loadWindow(0, "GUICG")`) and the `Step` var it
publishes — instead of a fake callback; `gui-chargen-overview.test.js` continues to drive the overview
against the real CHU, and `apps/game/random-hero.test.js` covers the generator path.

## 2026-12-08 · r2105 — two `core->` values that had been living on host bags

`GUIOPTExtra.PrepareINIKeyList` parses `GamePath + "/gem-" + iniFile` with Python's configparser
(`GUIOPTExtra.py:110–113`), and GemRB's Console control joins its history file onto
`core->config.GamePath` (`Console.cpp:142,152`). Both are `core->` state, and the port had both on host
bags rather than on the facade:

- `getIniText` was defined on the boot API and then re-exposed by `apps/game`'s `windowServices` so the
  "Hidden options" pane could list a `gem-<INIConfig>` file. Any bag without that hand-wiring — the engine
  facade included — read `undefined`, and the pane listed nothing.
- `gamePath` never existed anywhere: `consoleServices()` forwarded `svc.gamePath`, and no facade defines
  it, so the console's history path fell back to `"."` and the load/save of `gemrb_console.txt` pointed at
  the process's working directory instead of the game.

`boot.js` owns one `readIniText(name)` now: the engine's own `FileStream` first (the platform filesystem
the engine was given), then the mounted install through the resource scheduler, decoded as `windows-1252`
like upstream's byte read. It is bound on the facade as `getIniText` and the boot API delegates to it, so
there is a single implementation (rule 11) and the host member is gone (rule 13).

`gamePath` rides the facade as `config.GamePath`. In the port that is the empty mount root, because the
platform filesystem handed to the engine is already rooted at the install — which resolves
`pathJoin("", "gemrb_console.txt")` to the same place upstream's `<GamePath>/gemrb_console.txt` lands, next
to `dialog.tlk` and `chitin.key`.

Census 7 → 5 names, 8 → 6 sites. FA-70. Pin: `r2066-svc-names.test.js` gains a case that boots real
BG2:EE data and asserts `svc.gamePath` is the mount root and that `svc.getIniText` answers for a missing
`gem-…` file without throwing.

## 2026-12-08 · r2106 — the IWD2 spell list, and the load flag the host always set

Two more bag members that should never have existed, each with a screen behind it.

`iwd2/CharOverview.py:234–252` opens its spell-book section with `import Spellbook` and
`KnownSpells = Spellbook.GetKnownSpells (MyChar, bt)` (`:235`, `:240`). The port had long since ported that
function (`GUIScripts/Spellbook.js:getKnownSpells`, the `Spellbook.py:75–91` law) and even imported its
sibling `getKnownSpellsDescription` elsewhere — but the overview asked `svc.Spellbook_GetKnownSpells`, a name
with no upstream counterpart at all (no `METHOD` row in `GUIScript.cpp`), so every one of the eight books
(bard, cleric, druid, paladin, ranger, sorcerer, wizard, domain) came back empty and the IWD2 overview
printed no spells. It calls the module function now.

`LoadGamePress` decides whether loading must first ask permission with `if GemRB.GetView ("GC")`
(`GUILOAD.py:133–137`, complete with upstream's own "FIXME: is this the best way to know if we are ingame?").
The port already used that probe for `loadConfirmation`, and then took a separate host boolean,
`loadReplacesSession`, for the same question — which `apps/game` passed as `true` unconditionally, so the
pending-load UI state (cancel disabled, `update()` in flight) also ran when the load list was opened from
the main menu, where no `GC` exists. `openLoadWindow` computes `inGame` from `GetView ("GC")` once and uses
it for both answers; the host member is gone.

Census 5 → 3 names, 6 → 4 sites. FA-71, FA-72. Pins: `r1975-iwd2-charoverview.test.js` (the overview),
`r2003-iwd2-guiload.test.js` and `r2031-pst-guiload.test.js` (the load panes), `gui-options.test.js`.

## 2026-12-08 · r2107 — the store's own dispatch stops living on the bag

The store's service bar is four radio buttons whose presses are, upstream, plain module calls:
`OpenBuySellWindow ()`, `OpenIdentifyWindow ()`, `OpenStealWindow ()` and so on (`GUISTORE.py:68–104`), each
reading the module's `Store`/`Window` globals and ending in `ChangeStoreView` (`:172–180`). The port had the
dispatch correct — the tab table, the "not ported yet" warning, the pane switch — but wrote it as a closure
inside `openStoreWindow`, and then published it **onto the service bag** (`svc.openService = openService`) so
the footer binder, bound much later and from a different function, could call it.

That assignment is the whole defect. The bag the store is opened with is the host's shared `windowServices`
object, so one store visit left an `openService` closure on it for the rest of the session, closing over that
visit's `svc` and `storeWindow`; and the census could see the name only because the module had put it there.

Now `openStoreService(tab, svc)` and `changeStoreView(svc, fn)` are module-level functions over the module's
own `storeTab`/`storeWindow` globals, which is what upstream's globals are. `bindStoreFooter` calls
`openStoreService(tab, svc)` with the bag it was bound with, and `openStoreWindow` starts the store through
the same function. Nothing is written to the bag.

Census 3 → 2 names, 4 → 2 sites. FA-73. Pins: `gui-inventory.test.js` now drives the footer's steal tab and
asserts the pane the real dispatch loads (`GUISTORE:6`) instead of faking a member, and the store suites
(`gui-store-rent`, `r1666`, `r1653`, `r1918`, `r1690`) stay green.

## 2026-12-08 · r2108 — the last two names, and the census goes empty

The `svc.*` census ends here: `0 names / 0 sites`, with `UNBOUND = []` in `r2066-svc-names.test.js` so a
new name fails the suite instead of joining a list. Both of the last two were missing **seams** rather than
wrong spellings.

`Console.Exec` is `eval (cmd, globals(), locals0)` in Python (`Console.py:97`), with `sys.stdout` swapped
for a capture object that appends into the window's output area (`:85–96`). A JS engine has no Python `eval`
to borrow, so the port asked `svc.evalConsoleCommand` — and nothing ever supplied it, which is why the debug
console logged "no evalConsoleCommand seam" and dropped every line a player typed. `GUIScripts/Console.js`
now owns `evaluateConsoleCommand (cmd, scope, write)`: it builds one function from the line, hands it the
`consoleScope` shorthands as parameters (including a new `print`, which is what the captured stdout is),
evaluates it, and returns the value so `Exec` can hand it back to the console control. This is the port's
one place that evaluates source text, marked as such. A host whose policy refuses `new Function` (a browser
CSP) installs its own evaluator under `svc.evalConsoleCommand` with the same `(cmd, scope, write)` shape,
and `exec` prefers it; the facade binds the engine one so the console works with no host wiring at all.

The other was the BG2:EE portrait pane's magnifier. `bindRevealDetails` is a marked port addition — GemRB
wires no such control, since its highlight flag is ALT-driven (`GameControl.cpp:587–590`) — and the
behaviour it toggles lives on `GameControl.toggleRevealDetails`. The script called
`svc.toggleRevealDetails`, which the facade did not carry, so the button did nothing on the very UI
(BG2:EE's right pane) the port targets first. The facade exposes it now, delegating to the control and
logging an ERROR if the control has no toggle (rule 12).

Census 2 → 0. FA-74, FA-75. Pins: `gui-console-window.test.js` (the engine evaluator evaluates `1 + 1`,
captures `print`, and lands a syntax error in the window) and the census test's empty allowlist.

## 2026-12-08 · r2109 — the host bags stop shadowing the facade

Every GUI script in this port is bound with a service bag built as `{ ...eng.guiScriptSvc (), ...host }`
(`apps/game/gui-window.js` for the two production bags, `boot.js` ~5943 for the facade and ~6618 for the
module-seam `guiScript`). Spread order is the law here: the engine's bindings come first and the host's
own members are laid over them, so **a host member named like a binding replaces the engine's behaviour
for every script bound with that bag** — silently, because the member exists and calls something. That is
exactly the r2097 defect (`executeString` fed the trigger evaluator) one layer out, and nothing was
watching for it: the `svc.*` census that closed at r2108 asks _the script read a name nothing binds_, not
_the script read a host member instead of the binding_.

So r2109 turns it into a census rather than a hunt. `apps/game/host-facade-shadow.test.js` strips comments
from `boot.js`, `apps/game/gui-window.js` and `plugins/GUIScript/GUIScript.js` (a quote-aware scanner, so
`//` inside a string cannot truncate the file and a brace inside a string cannot end an object), extracts
the member names of `const svc = {`, of `PY_BINDINGS`, of `const hostWindowServices = {` and of
`const hudServices = hud && {`, and asserts that the intersection is exactly a **shrink-only** `SHADOWED`
list — the same discipline the `svc.*` allowlist had, and it fails on the first new overlap. The parsers
guard themselves (`facade.size > 80`, `pyBindings.size > 200`) so a matcher that stops matching cannot
make the test vacuous.

The census found 32 overlaps. Four were pure forwards to the very call the facade already makes —
`gamePreview: () => manager.getScreenshotPreview (eng.video)`, `updateVolume: (type) =>
eng.guiScriptSvc ().updateVolume (type)`, `getSaveGames: () => eng.getSaveGames ()`, `setGUIFlags: (value,
mode) => eng.game.setControlStatus (value, mode)` — and are deleted; the facade's own binding (or the
`guiHooks.windowServices?.gamePreview` lookup it already had as a fallback) is what scripts see now. The
remaining 28 stay listed with the reason each has to exist: the four injection points the facade itself
looks up (`loadWindow`, `gs`, `playSound`, `saveConfig`), and the members built on services the engine
cannot own (filesystem reload, screen mode, the journal editor's repaint, the EE-only magnifier).

The round's trap is worth keeping: the census first read the journal six (`GetJournalSize`,
`GetJournalEntry`, `SetJournalEntry`, `updateJournalNote`, with `GetGameVar`/`SetGlobal` beside them) as
more forwards and deleted them, and `hud-entergame.test.js:816` failed — the journal editor's stored entry
vanished (actual 2, expected 3). They are not forwards: they go through `eng.guiScript` (the module seam,
which is _not_ `guiScriptSvc ()`) and carry the window refresh that keeps the page in step with
`GemRB.SetJournalEntry` (`bg2/GUIJRNL.py:118–122`, `:179–260`). Restored, and recorded as FA-77
(`disproven`) with the failing assertion as its evidence — a name is not a forward until its body says so.
FA-76; pins `host-facade-shadow.test.js`, `hud-entergame.test.js`, `save-window.test.js`.

## 2026-12-08 · r2110 — the map is not the resref

r2109 left 24 host-bag members that shadow the engine facade. Working the journal/map end of that
queue turned up the defect the host members had been standing in for: `Game::CurrentArea` is the area
**resref** (`Game.h:266`), while upstream's `GET_MAP ()` is `GetCurrentArea ()` — the `Map`. Ten
bindings read `gs.game?.currentArea` as if it were the map: findInfoPoint's info-point scan, SetGlobal's
MYAREA sender, RevealArea, ExploreArea, StealFailed's owner lookup, SetMapDoor, SetMapnote,
SetMapAnimation, ApplySpell's caster and LoadRighthandStore. A resref string has no `tileMap`, no
`addMapNote`, no `getActorByGlobalID`, so all ten failed their `?.` guard and refused — silently, because
the browser path only looked fine thanks to `apps/game`'s own `RevealArea`/`SetMapnote` copies doing the
work, which is the host stand-in rule 13 says to delete rather than rely on. They call `getCurrentArea ()`
now, and the assertion that proved the family is real was already in the tree: `hud-entergame.test.js`'s
BG2:EE map-note editor (right-click the authored area map, type, save, read the ARE) went `0 !== 1` once
the host copy was gone, and green once the binding asked the accessor. The two unit suites that had
pinned the wrong shape (`r1720-python-bindings-gui.test.js`, `r2089-applyspell-binding.test.js`) keep
`currentArea` a string in their fakes and add `getCurrentArea ()`: a fake that models the defect cannot
catch it.

Two more defects fell out of the same read. `PY_BINDINGS.SetJournalEntry` spread its arguments into
`setJournalEntry`, whose text branch needs the `core->UpdateString` allocator (`GUIScript.cpp:5104–5108`);
without one it logged "no string table for new text" and returned, so a bag whose `SetJournalEntry` was
the binding dropped every note the journal editor stores (`bg2/GUIJRNL.py:118–122`) — again masked by a
host member. The binding threads `gs.createString (INVALID, text)` (the facade's `Interface::UpdateString`,
`:5525–5534`), pinned by `r2110-journal-binding.test.js` (allocated ref stored, the chapter-global and
delete paths, and the logged refusal when a facade genuinely has no allocator). `LoadRighthandStore`
ignored its own argument, reading a `TextScreen` off the resref string instead (`:6677–6692`); it loads
the store it is asked for and saves the replaced one through `gameData.saveStore`.

Hardening, not a reproduced bug: the facade's `game` member was the shorthand `game,` — a **snapshot**
of the boot-scope variable taken when the literal was built. A facade constructed before
`StartGame`/`LoadGame` therefore pinned `null` for all 55 `gs.game` reads, and even a live facade never
followed a later load. It is a getter over `gameRef` now, like the `getGame ()` beside it; the whole
suite stays green, which is the only claim made for it.

FA-78 … FA-80. Host bag: eight members deleted (RevealArea, SetMapnote, GetGameVar, SetGlobal,
GetJournalSize, GetJournalEntry, SetJournalEntry, updateJournalNote); shadow census 32 → 24. `gs`/`game`
stay on the host bag even though the facade carries both, because the same literal is
`guiHooks.windowServices` — the hook bag, which is _not_ spread over the facade, and a script handed it
directly (`gui-dualclass.test.js` does) reads them there and nowhere else.

## 2026-12-08 · r2111 — the shadow queue goes to five

r2109's census found 32 host members whose names the engine facade also carries, and the bag is
`{ ...eng.guiScriptSvc (), ...host }` — so each one replaced engine law for every script bound with it.
r2109 removed the four that were pure forwards, r2110 the eight journal/map ones; r2111 removes the
nineteen left: `canLevelUp`, `createString`, `displayString`, `gamePause`, `gameSwapPCs`, `getFont`,
`getGUIFlags`, `getOption`, `getScrollbarTemplate`, `getSpell`, `getSystemVariable`, `getVar`, `playSound`,
`setFullScreen`, `setOption`, `setTimedEvent`, `setToken`, `setVar`, `toggleRevealDetails`. Each was a
second copy of a binding — mostly `<eng.x>` or `eng.guiScript.<x>` forwards, three of them (`getGUIFlags`,
`getSpell`, `getOption`) byte-identical to the facade body — and the two host locals that existed only to
feed them (`gamePause`, `getSystemVariable`) go too. What is left on the bag is five names, each with a
reason: `loadWindow` and `saveConfig` (the facade's own `guiHooks.windowServices?.X` injection points),
`loadGame` (the browser reload boundary no engine can perform), and `gs`/`game` (the same literal is also
`guiHooks.windowServices`, the hook bag, which is _not_ spread over the facade — a script handed it
directly reads them there).

The point is not the line count. A GUI script that read `svc.getVar (...)`, `svc.setVar (...)`,
`svc.getOption (...)`, `svc.playSound (...)`, `svc.setFullScreen (...)` or `svc.canLevelUp (...)` was
reading the host's copy; it now reads the engine's binding, so the dictionary/None round-trip, the
`UpdateActorConfig` refresh, the `ScreenAction` preset and the level-up check are the ported law in one
place instead of two. Nothing else changes for the player — the host copies were equivalent or worse —
but the class of bug that hides behind "equivalent" (r2109's journal six, r2110's map accessor) has one
fewer place to hide.

`gui-dualclass.test.js` failed on the deletions and taught the round's lesson: it bound
`eng.guiHooks.windowServices` — the raw hook bag — as if it were the bag production hands the scripts,
which is `{ ...eng.guiScriptSvc (), ...hostWindowServices }` (`gui-window.js:594`, and the same shape at
`:602` for `hudServices`). It passed only because the host duplicated 24 bindings; with `getVar` gone the
chain's `svc.getVar` was `undefined` and its modal-focus assertion read window 5 instead of 7. The test
builds the production bag now (FA-81) — a harness that models a shape production never uses is pinning its
own gap, not the port's behaviour.

Census: 32 → 24 → **5**. Pins: `apps/game/host-facade-shadow.test.js`, `gui-dualclass.test.js`,
`hud-entergame.test.js`, `save-window.test.js`; full unit suite 8083 passed.

## 2026-12-08 · r2112 — a verification round, not a feature round

Three rounds of binding repair (r2109–r2111) deserve proof before the next feature, and rule 17 owed a
lessons refresh at the same time. Both are cheap and both produce evidence.

**The boot is quiet and the noise it makes is upstream's.** A probe over a real BG2:EE campaign load
(`grb-tmp/r2112-boot-warnings.mjs`) records 61 log lines and exactly four script-table setup diagnostics:
`Couldn't assign function to action: 37 followpath`, `… override action: 93 leaveareaname`, `… 399
applyspellpointres` (twice). None is a port gap — `Actions.cpp` has no handler for any of the three, so
GemRB's own `SetupActions`/`SetupOverrideActions` print the same lines (`GameScript.cpp:1443`, `:1610–1615`),
and all four already stand as accepted entries in `known-issues.md:31`/`:34`. What the probe adds is the
check that nothing _else_ was hiding among them: 57 non-matching lines, all of them ordinary boot messages.

**The classic gate is green.** `npm run test:data` (both the demo and the EE install): 8294 passed, 0
failed, 0 skipped. That matters because r2110's fix rewrote ten bindings that the classic game drives too —
`RevealArea`, `SetMapnote`, `SetMapDoor`, `ApplySpell`'s caster lookup, `SetGlobal`'s MYAREA sender — and the
EE-default suite structurally cannot see a classic regression. It is the same lesson r2059 taught about the
encoding law: a binding round that touches a shared path runs the classic gate in that round, not only at
the last commit.

**Lessons refresh (rule 17).** `lessons-learned.md` gained "Round refresh (r2102–r2111)" with the three
generic families these rounds produced, each phrased as prevention + detection + test rule:

1. _a container's accessor name is not its type_ — `game.currentArea` is the resref, `getCurrentArea ()`
   the Map; check the upstream field type, and keep a fake's field the real type or the fake pins the bug
   (r2103 fixed one site and left the comment that the other ten ignored);
2. _one object literal, two roles_ — `hostWindowServices` is both the scripts' spread source and the
   engine's raw hook bag, so a "duplicate" can be the only supplier in the other role (`gs`/`game`, FA-81);
3. _a census parser must know the syntax it parses_ — teach it `get/set`, and assert a floor on what it
   matched so "nothing found" can never read as "nothing wrong".

FA-82 records (a) and (b) as verified-clean rows. No code change this round; the pins remain the four test
files named in plan items 57–58.

## 2026-12-08 · r2113 — the audit was binding the hook bag, and the PLT noise is the data

`npm run chu:live` is the closest thing this repo has to "boot the game and click everything": it opens
each authored panel through the ported GUI scripts against the real install, renders it, and drives every
control. It had been exiting 0. After r2111 it exited 1 with one line — `inventory FAILED: svc.getFont is
not a function` — and that one line is the whole lesson, because the panel had been _outside_ the audit
without saying so: the tool bound `engine.guiHooks.windowServices`, the **hook** bag, as if it were the bag
the scripts get. Production builds `{ ...eng.guiScriptSvc (), ...hostWindowServices }` for the scripts and
publishes the host literal raw only as `guiHooks.windowServices`; the two are the same object in one role
and different objects in the other. While the host still duplicated 24 facade bindings the tool could not
tell the difference; the first deletion it noticed was `getFont`, which `GUIINV.js:109`/`:229` needs for the
encumbrance numbers.

So the fix is the same one r2111 made for `gui-dualclass.test.js`, in the tool this time: build the bag
production builds, and say which is which in the comment above it. The census test grew a second case that
scans `tools/*.mjs` for the direct `= engine.guiHooks.windowServices;` assignment and fails naming the tool
— mutation-checked by restoring the old line (it fails) and putting the fix back (it passes). With that, all
seven panels audit: inventory 75 controls/18 clicked, records 45/39, journal 13/13, mage 53/53, priest
51/51, map 6/6, options 12/6, exit 0. The inventory paperdoll and encumbrance labels are inside the sweep
for the first time.

The run then hands over 101 warning/error lines, and triaging them is the second half of the round. Ninety-five
were already accepted entries. Two families were not, and neither is a defect:

- four `PLT plt:<ref> could not be loaded: Invalid PLT header` lines (the `pdolls.2da` set). The EE install's
  `data/PaperDol.bif` stores those entries as **BAMCV1** streams — probed: 1076 bytes, signature `BAMCV1  `,
  while the real `BAM V1` paperdoll art sits in `data/GUIIcon.bif` under the same name and a different
  extension. `BAMCV1` is decompressed only by `BAMImporter` (`:24`); `PLTImporter::Import` accepts the
  literal `PLT V1  ` and nothing else (`:25–28`), so upstream refuses the same bytes. This install's own
  `GemRB.log` shows its VFS not even resolving the refs (`Cache file Cache/PaperDol.bif not found`), so the
  two engines reach the same place by different roads: no PLT, and `Button_SetPLT` takes its paperdoll-BAM
  branch with the palette colours (`GUIScript.cpp:3474–3479`). Our warning is the rule-12 face of the refusal;
  documented, not "fixed", because the pinned law is the oracle's.
- two alias lines (`Alias PORTWIN 0 refused: id already taken in that group`, `Window alias GUIINV 3
registered over an existing alias`). `View::AssignScriptingRef` (`View.cpp:937–946`) hands the ref to
  `ScriptEngine::RegisterScriptingRef`, which refuses a duplicate group+id; upstream then deletes the new ref
  **silently**. A panel re-initialised in one session (the audit opens the portrait and inventory windows more
  than once) re-adds the same alias and lands exactly there. The state after the refusal is upstream's; only
  the line is ours.

Both are now `known-issues.md` entries with their evidence, which is the point of that file: the next round
that sees them does not re-dig. FA-83, FA-84.

## 2026-12-08 · r2114 — rule 12 gets an instrument

Rule 12 has been the project's hardest rule since 2026-11-21 — every failure names itself in the dev
console — and it has been enforced by reading, one catch at a time. r2113's audit run printed 101 lines
and the triage worked; that is the same shape of work rule 12 wants, and it does not scale. So this round
turns the rule into a census.

`r2114-rule12-catches.test.js` walks every non-test `.js` under `packages/engine/src`, `apps/game`,
`packages/platform-node` and `packages/platform-web`; strips comments (a comment that _says_ "rule 12" must
not satisfy the check); matches each `catch` body's braces with a quote-aware, always-advancing scan; and
asks whether the body reports — `Log`, `logData`, `logTo`, an injected `log`/`logger` hook, `scriptError`,
`warnOnce`, `console.*`, a `throw`, or the documented forwarding helpers (`failed (...)`,
`reportBootFailure`, `fail`). The result: **145 catches, 140 report, 5 do not**, and the five are deliberate
and listed with their reasons — the formatter whose logger would recurse into it
(`Format.js`), the decoder-label fallback whose _caller_ reports the refusal once
(`StringConversion.js`, documented at length), `Interface`'s movie `failed (error)` forward (which logs the
ref and the message), and the host's own log-console storage pair (the thing that _is_ the logger). The list
is keyed `path#ordinal`, not line numbers: a line shift does not churn it, an inserted catch above one does,
which is exactly when a human should re-read it. A second assertion fails on a stale entry — a fixed block
still listed — so the list cannot rot upward.

The census found one real defect, FA-85: `NodeFilesystem.userProfilePath ()` caught _every_ `statSync`
failure and answered `false`. `VFS.cpp:523–560` walks four candidate profile folders and takes the first
that is a directory, so "does not exist" and "EACCES" were the same answer — the EE install's
`characters/`, `portraits/`, `sounds/` and `override/` folders could drop out of the save path with nothing
in the console. That is precisely the failure class rule 12 was written for. The catch names the folder and
the errno now, at debug level because the loader already logs the profile it settles on.

Mutation-checked both ways: silencing a `GameData` store-save log fails the test naming the message, and
restoring it passes; the non-vacuity floor (`> 100` catches seen) makes a broken scanner fail instead of
going quiet. Full unit suite 8085 passed.

## 2026-12-08 · r2115 — two hard rules get instruments

Rule 14 and rule 21 are the two of the owner's hard rules that no check could see. Both now can.

**Rule 14 — the engine never hears about the host.** `scripts/engine-purity.mjs` scans
`packages/engine/src/**` for host vocabulary in code _and prose_, and it had been reporting two warnings
since r2108: `boot.js`'s `PlaySound` comment ("the browser has no SDL mixer") and `Console.js`'s evaluator
doc ("a browser CSP that refuses `new Function`"). Both were written by this sweep, which is the useful part
of the finding — the checker works, and the prose drifts back the moment a round is busy with something else.
Both say "the host" now and the checker reports **0 errors, 0 host-vocabulary warnings across 505 engine
files**. That number is the round's evidence, not a claim: it is the same command the gate runs.

**Rule 21 — a loop needs a proof it ends.** The census looks for the shape that cannot have one: `while
(true)` / `for (;;)` with a block body, comment-stripped and brace-matched quote-aware, across the engine,
both platform packages and the host. The port has **19**, and all 19 leave through a condition the data
drives — `readLine` returning null at EOF (Interface, StatTriggerLinks, ParseBCS, 2DAImporter ×2, WorldMap's
BFS queue), an index past the end (Map's queue and animation cursors, TextContainer's line search,
FXOpcodes' table walk), the `MAX_ACTIONS_PER_TICK` budget (`Scriptable.ProcessActions`), a one-shot retry
after a PVRZ decompress (`PVRZImporter`), a VFS path walk that advances `from` past each delimiter. None is
bounded by a counter we invented, and none depends on a wrap-around. So the test's shrink-only allowlist is
**empty** — and it should stay that way: a new unconditional loop with no exit fails here.

The test is honest about its limit: a `break` in an unreachable branch satisfies the scan, so a flag is a
_question_ ("read the escape"), never a verdict. Non-vacuity floor: 15 loops. Mutation-checked by dropping a
scratch `while (true) { i++; }` into `packages/engine/src`, which fails the test with that path named, and
deleting it, which passes.

FA-86 records both as verified-clean rows; the full unit suite is 8086 passed.

## 2026-12-08 · r2116 — the doc's promise becomes a test

[`known-issues.md`](../known-issues.md) opens with a promise: "if a log line matches an entry here, it is accepted".
That makes the file the project's exemption list for rule 12, and nothing checked it — a new warning could ship
unlisted (it had: the headless video-driver line, twin of the accepted audio one) and a fixed one could linger
forever. r2114 gave rule 12 a catch census and r2115 gave rule 14 and rule 21 checkers; this round does the same
for the list itself.

The measured baseline on a real BG2:EE campaign-template boot: **61 log lines, 25 warning/error**, 24 matching an
accepted family — the 25th was `Core: No Video Driver Available (headless harness).`, which needed a row rather
than a fix (it is the documented r1625 headless pair, present upstream's way: `SDL_VideoInit` has no device and
the driver reports unsupported, `Logging.cpp:98–118`).

`r2116-known-log-lines.test.js` makes three assertions, because each guards a different failure. (1) Every
warning/error must match an accepted family: new noise fails the run instead of quietly joining the file. (2) Every
family must still appear: once a path is fixed the test fails, forcing the row out of the doc — the test is
shrink-only in spirit, same as the rule-12 allowlist. (3) Each family's text must still exist in
`known-issues.md`: the code and the doc cannot drift apart, so a reworded log line is a diff in both. The messages
are rebuilt through the logger's `(owner, "{}", message)` contract, since `logTo` passes a format placeholder.

Mutation check: a `Core r2116 mutation line` warning added to `boot.js` fails the test naming that line; removing
it restores the pass byte-for-byte. The suite runs only under `GRB_TEST_EE=1` (it needs the real install), so the
unit-only gate skips it — the EE gate is where it bites.

## 2026-12-08 · r2117 — license hygiene gets a checker

Rule 2 ("GPL-2.0-or-later everywhere") had no instrument, and the census showed why it needed one: **83 source
files carried no `SPDX-License-Identifier` at all** — the whole `_archive_/` tree, the vendored GemRB tables under
`packages/engine/src/data/`, `apps/cli/index.js`, and ~60 engine tests — and **21 more had the identifier glued to
the tail of a prose line**, so the last sentence of the port note ran straight into
`SPDX-License-Identifier: GPL-2.0-or-later`. No SPDX reader sees a header there.

The cause is a generator gap worth naming, because it will recur otherwise: `port-files.mjs` seeds the identifier
when it _creates_ a mirror (`:105`) and preserves one that already exists (`:190`), but it never repairs a file that
has none. A module authored by hand — or a vendored table, or archived code — therefore stayed headerless forever,
and the doc-level rule could not notice. The 21 glued lines are the trace of the opposite: something appended the
identifier without a leading newline.

All 104 files are fixed (identifier inserted where absent; glued lines split back into prose + header), and
`scripts/check-license-headers.mjs` enforces the rule inside `npm run check` — same shape as the r2114 catch census
and the r2115 loop census. It walks every `.js`/`.mjs` outside the data/vendor/throwaway trees (`_blobs_`,
`node_modules`, `grb-tmp`, build/test output), includes `_archive_/` because archived code is still committed GPL
code, and requires `GPL-2.0-or-later` within the first 120 lines. There is **no allowlist**: a headerless file is a
bug to fix, not an exception to record. A 1 900-file non-vacuity floor makes a broken walk fail loudly instead of
reporting a clean tree (rule 12's failure mode), and the walk throws when a directory cannot be listed.

Placement is deliberately free — first line, after a shebang, after the generated metadata block, or inside a port
note (52 files keep it there; the deepest is line 67). Reordering those description blocks to satisfy a checker
would churn far more than it proves, so the checker accepts all four shapes and the test pins each one.

`check-license-headers.test.js` covers eight cases (accepted placements, missing, truncated value, wrong license,
glued line, skip trees, scope, broken walk) and the guard is mutation-checked by dropping a headerless module into
`packages/engine/src`, which fails the gate naming that file.

One process note: the first repair probe "repaired" values it had misread from a 600-byte window and clobbered 121
files' prose. It was reverted with `git checkout HEAD --` before anything was staged, and the real census was redone
reading whole files — the numbers above come from the second pass.

## 2026-12-08 · r2118 — rule 8 gets a floor

Rule 8 says a port increment is not done until its law is exercised headlessly, and nothing checked that a ported
module was exercised at all. `scripts/check-test-pins.mjs` supplies the floor: it parses every relative specifier
out of the **1 213** `*.test.js` files (a `from` clause — including a wrapped specifier list, since the `from` sits
on its own line — a literal `import("x")`, and a bare side-effect `import "x"`), walks the resulting graph, and
reports any engine module whose code the suite never loads.

The census is clean and worth recording as such: **452 of 505** engine modules are reached, and the 53 that are not
are _exactly_ the 53 comment-only counterparts — the navigation modules `port-files.mjs` creates for an upstream
file whose implementation lives elsewhere (`replaced`/`seam`: `core/Callback.js` for `std::function`, or a moved
target like `plugins/FXOpcodes/FXOpcodes.js`, whose body is `handlers.js`). `reached + counterpart = modules`, so
there is no unclassified residue, and the exemption is _measured_: a module is exempt only when a
comment-and-blank stripper leaves its body empty. A module that is merely unimported is an error.

Three deliberate choices. First, the guard says in its header what it does **not** prove: loading is not asserting,
and a test that boots `Game.js` transitively loads 300 modules without pinning each. This is the floor rule 8 was
missing, not a substitute for the rule. Second, the blind spots are written down — a module reached only through a
computed `import(path)` is invisible to a static graph (none today; if one appears it fails loudly and the fix is a
literal specifier), and a specifier quoted in a trailing comment could add a phantom edge, so comment lines are
skipped. Third, the non-vacuity floors (500 modules, 1 100 tests, 440 reached) exist because the first version of
this guard resolved its specifiers against the wrong base and cheerfully reported **0 of 505** modules loaded —
every module untested. A guard that can fail in that direction needs a floor that fails before it does.

`check-test-pins.test.js` pins the shapes: direct, transitive, unloaded, exempt-counterpart, the counterpart that
gains one line of code and stops being exempt, literal vs computed dynamic import, the floors, and the specifier
parser. Mutation-checked by dropping a three-line `__mutation-unpinned.js` into `packages/engine/src/core`, which
fails the guard naming the file.

## 2026-12-08 · r2119 — the found-issues ledger gets a guard

Rule 18 says a fixed row moves verbatim to the archive in the same session. Nothing checked that, and the ledger had
drifted exactly as you would expect: **FA-23** still read `open` — "43 of 70 facade names remain" — eleven rounds
after the census closed at r2108, when `r2066-svc-names.test.js` emptied its `UNBOUND` allowlist; and **ST-10, ST-6
and ST-8** each carried an `open` row beside their own `fixed r1920` row, so one Id asserted two opposite things in
one file. A reader could not tell which store captions worked.

The verification came first: `r2066-svc-names.test.js` re-run under `GRB_TEST_EE=1` is 3/3 green (the facade read
against a live BG2:EE boot's `guiScriptSvc()`, `unbound.length === 0`), and it bites — a `svc.r2119MutationName()`
call inserted into `GUIScripts/GUIINV.js` fails it with `✖ every svc.<name> a GUI script reads exists on the boot
facade`, and reverting the file passes again. FA-23's status is now `fixed r2108`, and its section moved to the
archive with that record rather than being deleted.

`scripts/check-found-issues.mjs` then makes the discipline mechanical, in `npm run check`: one Id both open and
resolved in the live file; an Id still open while the archive records its fix; an Id resolved twice with different
dispositions. Two parsing decisions are load-bearing. The status is the **last** cell, not the sixth — findings quote
code containing a pipe (`!(Flags & SF_HOSTILE) || damage`), and the file has only three escaped pipes, so a
positional split reports the wrong column for ~100 rows and would have produced a guard that cried wolf. And the
vocabulary is _not_ enforced: statuses legitimately carry prose ("`open` (blocked: needs IWD2 data)", "**fixed
r1887** (`it…`"), so a strict enum would rewrite history instead of checking it; the counts print instead, which is
what makes a shrinking corpus visible.

Cleanup: the live file went from 315 rows to **306** (12 open, 245 fixed), the archive from 123 to **130**. The r1920
section (seven rows, all fixed or recorded) moved wholesale, and the superseded `open` copies of ST-6/ST-8/ST-10 were
removed — their Id and law live on in the archived `fixed` row, which is the record rule 18 asks for.

`check-found-issues.test.js` covers each fault (parallel open+fixed, open-after-archive, double disposition, the
pipe-in-a-cell regression, the floors, the real ledger, `disposition` spellings) and the guard is mutation-checked by
re-opening ST-10 in the real ledger — exit 1 naming the Id — then restoring the file byte-for-byte.

The 245 `fixed` rows still sitting in the live file are the next target: rule 18 wants them archived, and with the
guard in place the move can proceed section by section without risking a lost record.

## 2026-12-08 · r2120 — RS-6: `SetFlags` is SET, not OR

The last open row of the r1923 store sweep was a P4 with a sharp edge: `SetFlags` with no second argument. Upstream's
binding is `PARSE_ARGS(args, "OI|i", &self, &Flags, &Operation)` over `BitOp Operation = BitOp::SET`
(`GUIScript.cpp:2290–2297`), and the doc block says it plainly — "the bit operation to use, defaults to SET" (`:2280`).
The GUI scripts lean on that default: `Console.py:29`'s `consoleOut.SetFlags (IE_GUI_TEXTAREA_AUTOSCROLL)` replaces the
area's authored flag word rather than adding a bit. The port OR-ed it in two places — the console output area and
`MessageWindow.py:28–29`'s pane — so an authored `IE_GUI_TEXTAREA_EDITABLE` bit survived in the port and would not
have upstream. Both are `BitOp.SET` now, each with the cite and the reason in place.

The interesting part is the pin, because the law lives in a script that needs a window. For the message pane the test
drives the real `bindMessageWindow` with a view-shaped double (a Proxy: known members record, unknown ones answer a
no-op) and asserts the op and the mask the area receives — `BitOp.SET`, `AutoScroll | ClearHistory`, matching
`GUIDefines.py:58–59`. For the console the call sits behind the console window factory, which needs a Console view
replacing the history area and a live control tree; two attempts to fake it only moved the failure deeper
(`textArea.setAction`, `parent.addSubview`), which is the signal that the fake, not the law, was being tested. So the
test reads that one call from the source, says so in its header, and keeps the semantics pinned behaviourally on the
message pane. The third assertion records why all of this matters: `BitOp.SET` is `0` and not `BitOp.OR`, so an OR
default would have made every no-argument upstream call additive and both port sites harmless.

Mutation-checked both directions: flipping either site back to `BitOp.OR` fails the pin (2 of 3 tests red), restoring
passes 3/3. RS-6's section — r1923, RS-1..RS-5 fixed, RS-6 now too — moved to the archive, so the live ledger is down
to 11 open rows.

## 2026-12-08 · r2121 — ST-21: the identify charge is aggregate, not per item

The row said "upstream charges `IDPrice × len(toID)` before the per-item transfer, so a refused identify is paid for;
the port charges per success". Reading the oracle showed the split is cleaner than that: `ChangeStoreItem (pc, slot,
SHOP_ID)` reaches `StoreActionFlags::ID`, and that arm's whole body is `si->Flags |= IE_INV_ITEM_IDENTIFIED; res =
ASI_SUCCESS` (`GUIScript.cpp:7541–7552`) — the C++ never touches gold. The charge is `IdentifyPressed`'s
(`GUISTORE.py:1458–1483`): `EndGold = gold - IDPrice * len(toID)`, one negative-total gate, then
`GemRB.GameSetPartyGold (EndGold)` **inside** the loop. Absolute assignment, not a debit, which is why a failed
transfer still costs.

The port had the money in `StoreSession.identify` (per item, with its own `partyGold < cost` gate) and the GUI
`continue`d past a failed slot — two errors that cancelled into "a failing transfer is free". Both halves are now
where upstream puts them: the session marks the item and moves nothing; the script assigns the aggregate total at the
end of each iteration (with the log an ERROR when there is no game to charge, rule 12).

Pins: `r2121-identify-charge-law.test.js` builds a real `StoreSession` over a `storeFromRecord` fixture and asserts
gold is untouched for one item and for several, that the three refusal reasons (`identified`, `no-identify`,
`missing`) never debit, and reads the GUI's assignment from the source — the closure lives inside the identify
window's binder, and reaching it means building the CHU window tree, so the test states what it reads instead of
pinning a fake. Mutation-checked both ways: re-adding the session debit or dropping the assignment turns 3/3 red.

One pre-existing assertion had pinned the divergence: `store-session.test.js` asserted `.cost === 30` and the title
of its test claimed identify charges gold. Both now assert the upstream law — the test was pinning the bug, which is
the quiet way a divergence survives a suite.

## 2026-12-08 · r2122 — FM-1: the action bar's private spell list is gone

The row described three divergences between the action bar's private `getUsableMemorizedSpells` and the canonical one
in `GUIScripts/Spellbook.js`. Reading the oracle showed they are one bug with three symptoms: the private copy
computed its own index from a `(type, level, resref)` scan of `spellinfo`, hard-wired `NonHostile` to 0, and handed
`spellPressed` a raw per-type index that the GUI layer upstream never uses — `Spellbook.py:310` stores
`SpellIndex = index + 1000 * (1 << BookType)` and `ActionsWindow.py:1142–1144` decodes it back
(`Type = Spell // 1000; Spell = Spell % 1000`). Because the raw scan only differs when the vector has a gap, the
divergence was invisible in every test whose book happened to be dense.

The fix is the one the row asked for: the action bar now calls the canonical `getUsableMemorizedSpells(gs, pc, t)` and
maps the Python dict to its local shape in one place (`toActionBarSpell`), so the port has one spell-list law. The
click path passes `spell.encoded` and `spellPressed` performs upstream's decode; the spontaneous-casting path
re-encodes `PrepareSpontaneousCast`'s returned index (`spell.type * 1000 + index`), which is the same value upstream
writes into the `Spell` variable before `SpellPressed` reads it.

Two checks that it is fixed rather than moved. `r2122-actionbar-spellindex.test.js` builds the gap deliberately: a
real `Spellbook` whose `spellinfo` holds `SPWI101`, `SPPR101`, `SPWI303`, so the third mage row's raw slot is 2 and its
per-type index is 1; the canonical list must answer `SpellIndex = 1001`, and the decode must give type 1 / index 1 —
with the two-part `NonHostile` test beside it (hostile flag, damage opcode, harmless). Mutation-checked by dropping
`FindSpellInfo`'s offset or the `NonHostile` expression: 2 of 3 red. And `gui-spellbar.test.js` still drives the real
BG2:EE action bar — Cast opens the sub-row, a click casts, the quick-spell assignment still lands — 5/5, which is the
part that would have caught a refactor that merely relocated the bug.

`ActionsWindow.js` is ~30 lines shorter with the private copy deleted; the ledger's FM-1 row is closed and archived.

## 2026-12-08 · r2123 — GUI-15, and the refresh: a pin that passes against the bug pins nothing

GUI-15 was recorded as "equivalent, not fixed" — `View::ContainsView` refuses a null view first (`View.cpp:536–538`)
and matches a direct child before recursing (`:545–547`), and the port had neither, answering correctly only because
the recursion bottomed out. Both tests are in place now, and the pin makes the difference observable: the test's child
double throws if it is ever descended into, so "the identity test answered" is a real assertion instead of a claim.

Writing that pin taught this round's lesson the hard way. Its first version asserted `containsView(null) === false` —
which the pre-fix code also answered, so the test went green against the bug it was written for. Only reverting the
fix and watching two of three tests go red proved it. Hence the rule-17 refresh for r2112–r2122 records four families,
all meta rather than emulated law:

1. **A probe that "repairs" what it cannot parse destroys the thing it measures.** The license census read a 600-byte
   window, so fourteen headers straddling byte 600 looked truncated; the repair path rewrote those lines and clobbered
   the prose of 121 files before it was reverted. A census reads whole files; a repair tool may only insert where
   nothing exists, and a rewrite needs an exact full-line match.
2. **A test can pin the bug.** `store-session.test.js` asserted the per-item identify debit that ST-21 called a
   divergence, and its title claimed the law. When a row says "the port diverges at X", grep the tests for X's diverged
   value before writing the fix.
3. **An instrument needs three parts.** A non-vacuity floor, a stated limit, and a mutation check — and the mutation
   must be the revert, because a pin that passes against the pre-fix code pins nothing.
4. **A source assertion must match the statement, not the formatting.** Run `check:fix` before the run that certifies a
   source pin; biome merged an import and broke a literal regex in the gate (8 120 passed, 1 failed).

The ledger's GUI-15 row is closed and archived; the live file is down to 8 open rows.

## 2026-12-08 · r2124 — UAL-1: the census learns to follow a wrapper out of its file

`followForwarder` existed for one shape: a body that is exactly `return name(args)`, resolved against the same file's
definitions. `Interface.js`'s `SanitizeItem` is neither — it is a bare-call wrapper,
`sanitizeItem (item, svc) { inventorySanitizeItem (item, svc); }`, importing `sanitizeItem as inventorySanitizeItem`
from `Inventory.js`. So the census measured one line and reported the row as dropping the whole flag law that lives one
module away.

Two additions, both mechanical. The body form is now "one call, with or without `return`", which is the mutating-wrapper
shape and nothing else — anything with a second statement still stops the walk. And the callee resolution goes through
a real import map: `scanJsFunctions` records every `import … from "…"` binding (named, aliased as `x as y`, default,
namespace), and `resolveCallee` walks `local → imported name → that module's scan`. The alias half is what UAL-1 needed:
the _local_ name is `inventorySanitizeItem`, the module defines `sanitizeItem`, and a resolver keyed on the local name
finds nothing. Returning the target module's scan is not cosmetic — the depth read slices `scan.masked` by the
definition's offsets, so keeping the wrapper's scan would have measured Inventory's byte range inside Interface's text.

Two exclusions keep the walk honest. `core/Logging/` is refused by path: a single-call wrapper that logs is not
forwarding a law, and following it would score the logging library's depth as the row's. A bare package specifier is
refused because there is no scanned module behind it.

The measured effect is the evidence that this is a measurement fix and not a rescoring: `Interface::SanitizeItem`
goes from 1 to 36 LOC and `core/Interface.cpp` from 49.7% to 50.9%, and no other file in the census moved. Pinned by
four cases in `scripts/port-depth.test.js` — the import map (aliases and namespace included), the alias hop, both
refusals, and `followForwarder` binding the row to Inventory's body with a body-length floor so a silent fallback to
the wrapper fails the test. Mutation-checked by disabling the import hop and by restoring the `return`-only form: 2 red.

`port-manifest.json` still records 49.7; refreshing it is `npm run port:ledger`, and that file belongs to the
concurrent session this round. `port-depth --check` lists the drift as report-only, so the gate is green and the
handoff is written into the ledger row and this entry rather than silently skipping the refresh.

## 2026-12-08 · r2125 — the classic gate is green, and a tracker closes on measurement

Two verifications, no port changes.

**The classic gate.** Rule 8 asks for `npm run test:data` before a final commit once the EE data works, and the last
run was r2112 — before the spell bar moved onto the canonical list (r2122), before the identify charge moved to the GUI
(r2121), before `ContainsView`'s leading tests (r2123) and before the census learned to follow wrappers (r2124).
Re-run: **8 339 passed, 0 failed, 0 skipped** (r2112: 8 294 — the difference is the four rounds' new pins and their
classic-data variants), 137 s, tree peak **3.43 GiB** against the 4 GiB ceiling. The classic demo path is intact.

**LB-1 closed as superseded by measurement.** The row said the hand `portPercent` values "run 68–99 %" beside a method
census of 1259/1259, with nothing behind them. That is no longer the shape of the ledger: each partial file carries the
hand `portPercent` _and_ the measured `depthPercent` from `scripts/port-depth.mjs`, `port-depth --check` fails the build
when the recorded measurement drifts (one known exception, the r2124 Interface.cpp handoff), and the generated report
prints the measured table — the mitigation r1928 recorded. Measured across the 25 partial files that carry both
numbers: the row's own example, `core/Inventory.cpp`, now reads **99**, not 68; `Container.cpp` was the one genuine
hand correction (82 → 99 at r1944, after all thirteen bodies were re-read); and 24 of the 25 satisfy
`portPercent ≥ depthPercent`, which is the intended direction — completeness is a claim about the file, depth is what
the bodies reproduce, and a hand number ahead of the measurement is normal.

The single exception is a real defect and gets its own row rather than dying inside a tracker: **FA-90**,
`plugins/IWDOpcodes/IWDOpcodes.cpp` records 50.0 while measuring 50.8. The census backs the measurement — all 113 rows
resolve, no stubs, and the shallow bodies are IWD2's skill modifiers, whose upstream form is a one-line stat read. The
fix is one number (`portPercent: 50 → 51`) on the next `npm run port:ledger`, left open for the same reason as r2124's
refresh: this round does not own `port-manifest.json`.

That is what rule 18 is for — the tracker that cannot be finished honestly becomes a row that can, with the invariant
named and the exact edit recorded.

## 2026-12-08 · r2126 — GUI-5: the cite tracker gets an honest baseline, and 57 cites are settled by reading

The row's backlog number (1017 named cites "whose range never mentions the name") could not be worked: reading the
first file showed the count mixed two different things. Drift is a lie: the cited lines are a neighbouring function, so
the number says a law that is not there. A **sub-line pointer** — `Interface::HandleFlags`'s three branches at
`Interface.cpp:832–836, 845–851, 889–893`, `GetSprite`'s palette lines at `GUI/TextContainer.cpp:3555–3562` — is the
more precise citation, and the check was flagging it because the function's _name_ is not repeated inside its own body.
At the first measurement **127 of the 1005 were that shape** (131 by the end of the round, after the other files).

So the checker learned the shape instead of the cites being reworded around it: a named cite also passes when its range
lies inside the named symbol's own definition, found by brace-matching the definition line to the next `}` at column 0
(`check-oracle-cites.mjs`, `definitionSpans`). It reports those separately — **131 accepted, backlog 829, not 1017** —
because "inside the function" and "the name is on these lines" are different claims and a reader should see which one
holds. `--suggest` now prints, under every real drift, the line the cite actually points at and the nearest lines that
do mention the name; `--only <path>` narrows the scan to one file. Both are report-only by default, so `npm run check`
stays a gate, not a chore list.

Then 57 cites were settled, each read against its body:

- **`TextSystem/TextContainer.js` (12) + `GUI/TextArea.js` (1) + the r1611 pin (3)** — a whole stale header numbering:
  `ContentFrame` 41→48, `DrawContentsInRegions` 44→52, `ContentRemoved` 190→223, `Editable` 214→255,
  `TextColors` 220→279, `Font` 221→280, `TextFont` 222→281, `SetAlignment` 223→282, the class 197–287→**230–295**;
  in the `.cpp`, `DeleteContentsInRect` 588–610→**618–641**, `CursorHome/CursorEnd` 885–895→**928–941**,
  `AdvanceCursor` 897–906→**943–953**, `FindContentForChar` 909–924→**955–969**. Every body was read before its number
  moved; the getters are one-liners in `TextContainer.h:48–282`, so the numbers are the whole claim.
- **`plugins/GUIScript/GUIScript.js` (39)** — written against a much older `GUIScript.cpp`: `GetModalState` 11887→11078,
  `IsValidStoreItem` 7218→7206, `GetINIQuestsKey` 5230→5194, `Window_SetupEquipmentIcons` 10691→10633,
  `AddJournalEntry` (Game.cpp) 1042→**1029–1097**, `GET_ACTOR_GLOBAL` 1180→the macro itself **123–132**. Re-anchored
  by definition span, not by guesswork: four spans were re-read end to end (`GetModalState` 11078–11086,
  `IsValidStoreItem` 7206–7284, `GetINIQuestsKey` 5194–5205, `Window_SetupEquipmentIcons` 10633–10726) and every
  rewritten range now ends on its function's closing brace. `GetSlotItem`'s `:8837` was **already right** — the shared
  doc block named two functions and the check matched the second name against the first range — so that line was
  reworded, not renumbered.
- **`core/Interface.js` (21)** — `LoadEncoding` 3045–3093→**1607–1662** plus its three in-body sub-cites
  (`:3047–3051`→`:1609–1614`, `:1620–1622`→`:1617–1619`, `:3063`→`:1630`); `AskAndExit` 1090→**1988–2007**;
  `initAudio`'s statement map corrected by the +3 the function actually has (driver 1097–1105, music manager 1107–1111,
  music list 1113–1125, resdata 1127–1137, SFX table 1139–1143, `SetScreenSize` 1145, the four managers 1147–1151);
  `Main` 1029–1083→**the do-loop 1030–1079**, which is the frame the port actually implements.

Two lessons for `lessons-learned.md`'s next refresh, both seen here: a _tracker_ is code and drifts like code (the
enclosure test is the fourth instrument repaired this sweep after `port-depth`'s wrapper following, `isUnresolved` and
the `PrintAction` static), and a bulk re-anchor must be driven by a span that was read — the first pass through
`GUIScript.js` ended every range one line short of its `}` because the brace matcher returned a 0-based index as a
1-based line, which is exactly the class of error that a second, independent check (does the range end on `}`?)
catches in seconds.

## 2026-12-08 · r2127 — GUI-5 in `boot.js`: a cite names a statement as often as a definition

Continuing the row by file, `boot.js` was the largest block (43 rows → 9). Its seams are `core->`/`game->` wiring, so
the citation almost never points at a C++ function body: it points at the **statement** the seam supplies, or at the
**definition** whose value the seam exposes. Both shapes must be read before a number moves, and the difference decides
the edit:

- _statement pointers_ stay one line: `core->Time.GetHour` is the DAYTIME targeting row at `EffectQueue.cpp:2405`, cited
  as `2425` (twenty lines into the IWD2 stat rows); `game->GetGlobal("CHAPTER", 0)` is the CHAPTER_CHECK row at `:2451`,
  cited `2444`; `EventMgr::MouseDown` is `GameControl.cpp:1289`, cited `1288`; `EF_TEXTSCREEN` is `Interface.cpp:805–806`,
  cited `803` (the function's closing brace).
- _definition pointers_ take the whole span: `GlobalTimer::SetScreenShake` `:266–278` (cited 150–156 — a different
  function's tail), `Interface::IsAvailable` `:1287–1290` (cited 543–546), `DisplayMarkupString`
  `DisplayMessage.cpp:139–144` (cited 133–138), `GameControl::SetScreenFlags` `:2775–2781` (cited 315–320),
  `DrawSelf` `:577–623` (cited 576), `CheckItemType` `:3019–3022` (cited 3011–3014), `LoadEncoding` `:1607–1662`
  (cited 3045–3093), `LoadGemRBINI` `:1497–1604` (cited 1497–1591).
- _numbers right, shape wrong_ → reworded, never renumbered: `GameGetPartyGold`/`GameGetFormation`
  `GUIScript.cpp:4877–4887,:4931–4953` was already correct (the check matched the second name against the first range);
  the same for `Projectile.cpp:222` (`DisplayMessage` is the class of `displaymsg`) and `:1560,1491` (the `VVC`
  pointers). `GameData::ModifyColor (:573)` + `GetColorName (:575)` replaces one drifted range that contained neither.
- _wrong file, not drift_: `Interface::SetEventFlag` is a header inline (`Interface.h:715`, cited as
  `Interface.cpp:617–620` — a different member) and `HandleFlags (GUIScript.cpp:355–358)` names a file that never
  mentions it. Both stay **open** rather than being "fixed" to a plausible line: the next block has to find what the
  seam really mirrors.

One measurement kept a checker rule out. `GameScript.cpp:360` is `{ "objitemcounteq", GameScript::NumItems, 0 }` — the
registration row a `StatTriggerLinks.js` cite means, and a shape no rule can match against the JS's uppercase keyword.
Before teaching the checker a lowercase-quoted-string rule I counted the class: **25 of 806 rows**. Too few to justify
weakening the check; they are settled by reading, like the rest.

The tooling stayed throwaway (`grb-tmp/cite-fix.mjs`), and its second strategy was the round's first lesson: the
`--suggest` output alone cannot tell a definition from a call, so the tool now prefers a definition-shaped mention and
falls back to a call-shaped one, marking the latter with `*`. Every applied span was then verified against its body —
four `boot.js` definitions re-read end to end, and the remaining spans all end on their `}`.

## 2026-12-08 · r2128 — GUI-5 in `StatTriggerLinks.js`: three shapes, one file clean

The trigger table was the next block (25 rows → **0**, the first file in the sweep with no drift left). Every row was
one of three shapes, and the shape decided the edit rather than the number:

- **Registration rows** (`// ObjItemCountEQ (GameScript.cpp:360)`). All seventeen numbers were _right_: the line is
  `{ "objitemcounteq", GameScript::NumItems, 0 }`, the row upstream's keyword table uses. What could never pass is the
  name: the JS spells the trigger in its document/keyword form, the C++ table is lower-case. Rather than teaching the
  checker a lowercase-string rule (measured at 25 of 806 rows last round — too few), each became a plain cite that says
  what it is: `X = the registration row at GameScript.cpp:NNN, aliasing <handler>`. The range check still guards the
  number; the sentence now carries the fact the name was standing in for.
- **Grouped pointers** (`// Race / Gender / General / Specifics (Triggers.cpp:1898–1927,471–505)`) were split per name
  pair — `Race / Gender (Triggers.cpp:1898–1927), General / Specifics (Triggers.cpp:471–505)` — because the first range
  covers the first two definitions exactly and the second covers the other two. A grouped cite is only checkable per
  group.
- **Real drift**, four neighbours of the same family: `Acquired` 1217–1230 → **1201–1212** (1217 is `PartyHasItem`),
  `PartyHasItemIdentified` 1246–1260 → **1232–1244**, `InventoryFull` 1262–1276 → **1246–1258** (1262 is mid-body),
  `CalendarDay` 3231–3244 → **4237–4244** (3231 is `AnimationID`'s tail), `CheckItemType` 3011–3014 → **3019–3022**.
  Each new end line was read (`1212`, `1244`, `1258`, `4244` are the closing braces).

Two rows named something the oracle does not contain, and both were reworded against the evidence instead of being
renumbered to a plausible line: `Interface::Setup (Interface.cpp:322)` — there is no `Interface::Setup` in the checkout;
line 322 is the `EventMgr::TouchInputEnabled` latch inside the **constructor**, so the comment now says "the Interface
ctor". `Format truncates at the NUL (CString.h:160)` — `NUL` is the concept, and the cited line genuinely holds
`str[LEN] = '\0';`; the number was never wrong, only the name-shape.

The pattern worth carrying: in table-driven ports the cite names a **row**, not a symbol, and the checker can only ever
verify symbols. Converting those to a plain sentence (number + what the row registers) keeps the check's power where it
applies and stops it from producing a permanent false positive.

## 2026-12-08 · r2129 — GUI-5 in two test files: titles that name an effect, lines that are a handler

Both blocks this round were test _titles_, and both had the same root: a title names a player-facing **effect/trigger**,
the citation points at a **handler**, and the two never share a spelling. 42 rows, both files now at 0.

`test/fxopcodes.test.js` (29 → 0). The fix is uniform and makes the title truer than it was: name the handler the line
really is, after an em dash — `Protection:Projectile sets IMM_PROJECTILE — fx_protection_from_projectile
(FXOpcodes.cpp:3317)`. Handler names are `snake_case`, so these become plain cites: the file/range check still guards
every number, while the CamelCase check (which only ever matches UpperCamelCase symbols, by design) stops producing a
permanent false positive. Reading the numbers was not a formality:

- **a wrong name**: `// RemoveEffectsFromLevel (EffectQueue.cpp:843)` — nothing by that name exists in the checkout; the
  law it describes is `EffectQueue::RemoveLevelEffects` at **:1655**. The cite had been pointing at a `EffectRef`
  initialiser.
- three spans off by a few lines: `FistHitModifier`'s **label** (7679) instead of its handler (7680, `fx_fist_to_hit_modifier`);
  `TimelessState` cited at 7958, which is the opening brace (handler 7957); `FindTraps` cited at 4878, mid-body (handler
  4840, label 4831).
- `Alignment:Invert`/`Change` cited two label lines (2601 mid-comment, 2636); the handlers are 2606/2637.
- every other number (about 30 across the titles) was read against its `int fx_*` definition and left alone.

`test/stat-trigger-links.test.js` (13 → 0) had the mirror-image defect: each title listed N trigger names against M≤N
line numbers, so the checker paired the _last_ name with the _first_ number and could never pass. Rewriting them as
ordered per-name pairs (`IsTeamBitOn (Triggers.cpp:242) / InPartySlot (:336) / …`) is the only form that is checkable,
and doing it exposed three entries that were not merely unverifiable but **wrong**:

- `AnyPCOnMap` had no number at all — the list skipped it and shifted the rest (`InActiveArea` was cited at the
  `AnyPCOnMap` line). True lines: 2881, **2895**, 2909, 4017, 4324.
- `HasImmunity` had no number, and no such handler exists: the trigger runs `HasImmunityEffects` (`:4169`).
- `ActionListEmpty` cited **1493**, which is `ObjectActionListEmpty`; `ActionListEmpty` is `:1507`. Upstream registers
  both (`GameScript.cpp:359` comments "same function"), so the title had quietly converged two triggers.

The general lesson goes to `lessons-learned.md`'s next refresh: a _list-shaped_ citation (several names, several
numbers) cannot be verified positionally by a checker that matches one name to one range — and it hides omissions,
because a missing number just shifts the rest. Split the list; then every element is a claim someone can check.

## 2026-12-08 · r2130 — GUI-5: the tracker learns Python, and two more files close

Two things kept the backlog inflated, and only one of them was a cite.

**Python has no closing brace.** The enclosure test added at r2126 (a range that lies _inside_ the named function's
own definition is a sub-line pointer, not drift) only knew C++ — `}` at column 0. GUIScripts are indentation-scoped, so
every precise Python pointer in a GUIScript was still reported: `CloseStoreWindow (GUISTORE.py:117–121)` is inside
`def CloseStoreWindow` at 111, `StealPressed (1584)` was cited at 1593, and so on. `definitionSpans` now derives a
`def`/`class` span the way Python defines one — the header line, then every following line until the next **non-blank**
line indented no deeper than the header. That accepted **38** rows tree-wide and is the same claim the C++ branch makes;
nothing was reworded to dodge a check.

**`GUIScripts/GUISTORE.js` 18 → 0.** The remaining rows were real: `IncreaseReputation` cited
`GUIScript.cpp:7754–7769`, which is `GetDrink`'s body (the handler is `GemRB_IncreaseReputation` at **4845–4862**);
`QueryInteger` was cited into `GUIScript.cpp:10536–10542` but is `QueryInteger` in **`GUIClasses.py:266`**;
`ChangeStoreItem` cited 7471, a `Flags ^=` line (handler **7605**); `IsValidStoreItem` cited 7245–7285 where its span is
**7206–7284**; and the four `OpenStore*Window` globals (`Identify` 517→535, `Heal` 742–743→804, `Donate` 699–700→702,
`Rent` 965–966→967) each pointed at a body line instead of their `CreateTopWinLoader` assignment — the assignment _is_
the definition of those names, which is why the Python span test could not rescue them. `BuySum / SellSum` and
`SHOP_ID|SHOP_SELECT` are not symbols at all; they became plain cites with their true homes (`GUISTORE.py:1210–1230`,
`GUIDefines.py:305`).

**`core/Scriptable/Actor.js` 10 → 0.** Every row was a _prose_ name in the `Name (File:range)` shape — `Time`,
`EffectRefs`, `DamageInfoMap`, `Game::Ticks`, `HP`, `Mage`, `Image`, `Pos`, `PCFs`. One hid a real number drift: the
CON-bonus block was cited `2837–2840`, a blank line, while the `newHP` math starts at **2829**. The rest were reworded
so the prose word is not standing where the cited symbol should be (`core->Time — the game's TimeStruct
(Interface.h:100–117)`, `Eye of the Mage — EXTSTATE_EYE_MAGE (Actor.cpp:4341–4349)`), which also made two of them
more precise: the DamageInfoMap insertion is `:951`, the label `ReadDamageTypeTable` is `:937`.

Standing rule for the remaining rows, now that both languages are covered: if a cite names a symbol, its range must
either mention it or lie inside its definition; if the comment is naming a _concept_, the concept goes before an em
dash and the number keeps its plain cite. Anything else is drift and gets read.

## 2026-12-08 · r2131 — GUI-5: the whole-file anchor, and the end of the GUIScript tail

Two files closed (49 + 18) and the re-anchoring tool got its last significant correction.

**The tool now reads the whole oracle file.** Until this round it consulted only the three nearest mention lines that
`--suggest` prints, so a definition sitting further away was invisible and the fallback ("the nearest call") fired
instead — which is exactly how `GUIScript.js` drifted in the first place. `grb-tmp/cite-fix.mjs` indexes the oracle
tree by basename, finds the **nearest definition-shaped line in the file** (first call-shaped token on the line, no
`;`, no `(` before the name), and only falls back to a call line if there is none. It also had to learn that a
`PyDoc_STRVAR` continuation (`**Prototype:** GemRB.SetGlobal (...)\n\`) is documentation: without that, the tool
"fixed" `Roll` onto the doc example at 4568 instead of the handler at 4572.

**`plugins/GUIScript/GUIScript.js` 49 → 0.** Forty-six rows landed on their `static PyObject* GemRB_<Name>` definitions,
which closes the file's story from r2126: it was written against a much older `GUIScript.cpp`, and the fixes are large
(`GameControlLocateActor` 3211–3229 → 3249–3266, `AddGameTypeHint` 344–357 → 12672–12685, `GetJournalEntry` 4707 →
5043–5064, the whole `SaveGame_Get*` block 2072–2142 → 4410–4526, the `SetMap*` block 4780–4925 → 9842–9984). Three
rows could not be mechanical and were read: a **section header** whose two ranges are sections and not symbols
(`Table / Symbol — 695–896, 923–1005`), a **two-name doc block** (`GetJournalSize` 5004–5013 / `GetJournalEntry`
5043–5064), and an **enumerator** (`StoreActionType::Optional` is Store.h:**38**; :44 is `Donate`).

**`core/Interface.js` 18 → 0.** These were member/enum/define cites, and four of them named something that does not
exist in the checkout: `InitSlotTypes` (the law is `struct SlotType` at Interface.h:80–88 plus the ctor's slottype
block at Interface.cpp:2730–2800), `SetINIConfig` (the member is `INIConfig`, Interface.h:695), `Interface::Init` (the
cited lines are `LoadGemRBINI`'s `ASSIGN_RESREF` block) and `MainLoop` (`Interface::Main`). The rest were simply far off:
`symbols` 336→298, `GameFeatures` 698→306, `SlotTypes` 80→369, `EventFlag` 186→366, `gameToLoad` 268→367,
`GetCutSceneRunner` 451→453, `ControlStatus` (Interface.h:68 → **Game.h:262**, the CS_* bits are Game.h:73), `MOUSE_ALL`
(InterfaceConfig.h:78 → **WindowManager.h:39**), and `EventFlags` (Interface.h:154–167) — where the _range_ was exactly
right and only the name was wrong: those sixteen lines are the `EF_*` defines.

The remaining 604 are now a long tail distributed over `GUIScripts/pst/GUIJRNL.js` (13), `core/Map.js` (10),
`GUICommonWindows.js` (10) and singles; every one of them names either a concept (reword), a table row (plain cite) or
a symbol (fix the range), and the reader decides which.

## 2026-12-08 · r2132 — GUI-5: four files, and the ambiguity that was not drift

Forty-one rows in four files, and one of them was not a cite error at all.

**`GUIScripts/pst/GUIJRNL.js` 13 → 0: the cite was ambiguous, not wrong.** Five GUIScripts variants ship a file called
`GUIJRNL.py` (`bg1`, `bg2`, `iwd`, `iwd2`, `pst`). This module is the PST journal, so the oracle it mirrors is
`pst/GUIJRNL.py` — but the cites said `GUIJRNL.py:NNN`, and a bare name resolves to whichever variant the checker
indexed first. Every number was therefore being compared against _another game's_ journal, and every row looked drifted.
Qualifying the path (`pst/GUIJRNL.py:78–133`, `:222–262`, `:315–358`) made the numbers line up against the pst
functions, and the spans were re-derived from the pst file's own `def` dedents. The general lesson belongs in
`lessons-learned.md`: **a cite into a multi-variant tree must name the variant**; an unqualified name is not "shorter",
it is a different file's line numbers, and the checker cannot tell the two apart.

**`core/Map.js` 10 → 0.** The Map.h accessors are inline one-liners and had been cited 30–80 lines off
(`GetAllActors` 363→446, `GetAmbients` 392→561, `GetAnimationCount` 417→412, `GetFirstAnimation` 425→395), plus
`IsExplored` (720–725→2716–2719), `UpdateSpawns` (2210–2219→2915–2932) and `HasActor` (1773–1795→2578–2586) in the
`.cpp`. Three rows named a concept (`DebugFlags`, `Overloads`, `Dump`) and became plain cites — `MAP_DEBUG_FLAGS` is
Map.h:228–245 and `Map::Dump` does not exist in this checkout.

**`core/Strings/CString.js` 8 → 0.** `NoTransform` 11–14→33–36, `CopyFrom` 71–84→93–106, and six rows the tool cannot
reach by design: a cite may name a **type**, and `struct CstrHash {` has no call to match. Mapped by reading the header:
CstrHash 38–54, CstrHashCI 56, CstrLess 58–70, CstrLessCI 72, CstrEq 74–82, CstrEqCI 84.

**`GUIScripts/GUICommonWindows.js` 10 → 0.** Every function was about eighteen lines early (`SetTopWindow`
231–268→224–252, `OpenWindowOnce` 270–277→254–260, `ToggleWindow` 279–291→262–273, `SelectionChanged`
361–379→343–363); `DragButton` and `DiscWindow` are module globals, so they are pinned at their assignment
(`:19` for `DiscWindow = None`) with the opener noted.

The tool gained three corrections this round, all from cases it got wrong first: an inline member
(`... Foo() const { return x; };`) is a definition whose span is its own line; a member's body closes at **its own
indentation**, not at column 0 (without that, `CopyFrom` spanned to 311); and a single-line cite is written
`File.h:363`, not `File.h:363–363`, so the rewrite has to try both forms.

## 2026-12-07 · r2133 — GUI-5: thirteen files (83 rows), and four rows that were not drift

The cite tracker is a _naming_ check, not a range check (r2126): a `Name (File:range)` pair is right when the
name appears in those lines or the range lies inside that name's own definition. This round the failures were
mostly the boring kind — every function in a block cited a few lines early (`MVEPlayer.js`'s whole `FrameResult`
chain, `DPadSoftKeyboard.js`'s six members, `SaveGame.js`'s seven header getters) — but four rows had a wrong
_subject_, and those are the ones worth recording:

- **`GUIFactory::LoadWindowPack` does not exist.** `GUIFactory.h:37` declares it pure virtual; the implementation
  is `CHUImporter::LoadWindowPack` (`CHUImporter.cpp:479–497`), and it is the one that calls
  `gamedata->GetResourceStream(ref, IE_CHU_CLASS_ID)`. A pause in the base class is not where the read happens.
- **`Interface::RunFunction (Game.cpp:869–872)`** pointed at `core->LoadProgress(100)` — a `GEM_ERROR` return.
  The LoadScreen calls are `Game.cpp:856–859`, and `RunFunction` itself is `ScriptEngine::RunFunction`
  (`ScriptEngine.h:203`).
- **`SECONDS (GUIScript.cpp:4775–4782)`** put a _unit_ in the name slot. The lines were right; the name was the
  contract, not a symbol. It is now `GemRB_GetGameTime` — whose body is exactly the ticks ÷ `defaultTicksPerSec`
  division the host seam mirrors.
- **`GameControlLocateActor` is not a GameControl method.** It is a GUIScript binding
  (`GemRB_GameControlLocateActor`, `GUIScript.cpp:3249–3266`) that ends in `gc->SetLastActor(actor)`; the host's
  `locateActor` seam supplies that binding, so the binding is what it should cite.

Two classes recurred and were settled by shape, not by renumbering:

- **The camelCase-keyword class** (`DialogLinks.js`, 6 rows): a table row is `{ "numberoftimestalkedto",
GameScript::NumTimesTalkedTo, 0 }`, so a CamelCase name can never match it. Each row became
  `keyword → Symbol (GameScript.cpp:NNN)`, keeping the (correct) number and naming the handler.
- **The member-declaration class** (`BufferCache.js`): `AudioPlayback (Playback.h:54)` names the class but cites its
  `AudioBufferCache bufferCache { 40 };` member. Written as the member it is, with both capacity rows in one
  sentence.

`plugins/CREImporter/CREImporter.js` had the two spell holders **swapped** (`GetKnownSpell`/`GetMemorizedSpell`),
which is the kind of error a range check alone would never catch: both numbers were valid line numbers.

Both tool corrections from r2128–r2130 held; nothing new was needed. Every C++ span written this round was
re-read end-to-end against the oracle (signature, closing brace, blank line) before the cite was saved.

## 2026-12-07 · r2134 — GUI-5: five files (25 rows) and the rule-17 refresh (r2123–r2133)

`core/Video/Video.js`, `core/Region.js`, `core/Projectile.js`, `core/GUI/View.js` and
`GUIScripts/InventoryCommon.js` are clean; the backlog is 455. Two rows in `Region.js` were
_overload pairs_ — `Region.h` defines `IsZero`/`IsInvalid` twice (point at 43/44, region at
136/137), so which one a cite means has to be read from the port body, not from the name.

Three rows named the **port's own method** where the upstream site is a _block inside_ another
function: `missileSound` is the `ConfigPresetByChannel(SFXChannel::Missile) … Play(FiringSound)`
sequence inside `Projectile::Setup` (:327–332), and `explosionSound` spans two sites —
`InitExplodingPhase1` (:1490–1492) and `SpawnChildren`'s `AreaSound` branch (:1787). A port
method that merges two upstream sites cites both, it does not cite one and imply the other.
`TypeError (Projectile.cpp:1517–1518)` is a **concept in the name slot** (a JS error type): the
slot says "there is a symbol called TypeError in this file", which is false. Reworded as prose.

`InventoryCommon.js`'s `core->GetString` row pointed at `GemRB_GetString` — a real binding, but
not the one on this path: the tooltip strref is resolved by `SetViewTooltipFromRef`
(GUIScript.cpp:1399–1405), reached from `GemRB_View_SetTooltip`. Citing the generic binding when
the law is the specific helper is the same class as naming the base class for an override.

**Rule 17 refresh (r2123–r2133), appended to `lessons-learned.md`:** a reference is a claim about
a _subject_ and the numbers only locate it (the range-only checker let `GetKnownSpell` and
`GetMemorizedSpell` cite each other); a cite may name a type, an enumerator, a table row or a
concept, and each has its own truthful form; a multi-variant tree needs the variant in the path;
a grouped `A / B (File:x–y)` cite hides the first name entirely; the tracker is code and drifts
like code, so its count deserves a hand-checked sample before it is trusted; and a span's end is
read (signature, closing brace, blank line) before the cite is saved.

## 2026-12-07 · r2135 — GUI-5: five files (20 rows); a cite one line early is still wrong

`SDLVideo.js`, `MUSImporter.js`, `Strings/String.js`, `ScriptEngine.js` and `GUIOPTExtra.js` are
clean; the backlog is 435. Two of these files show a shape the earlier rounds had not isolated:

**A cite that sits on the line _above_ its symbol.** `String.h` wraps every helper in
`template<typename STR>` on its own line, and each port cite had been written against that header
line rather than the signature below it (`FindFirstOf` 30→41, `RTrimCopy` 93→101, `LTrim` 100→108,
`TrimString` 106→114). The same shape appears in `ScriptEngine.h`, where the three pure virtuals
follow a comment line (`Init` 196→199, `LoadScript` 197→201, `ExecString` 213→215) — and in
`MUSImporter.h`, where the `Initialized` member follows a blank/`private:` line (28→31). The
numbers are "close enough" only if the check is a range check; to a reader the line lands on a
declaration that does not contain the thing being cited.

**A cite that drifted to a sibling constant.** `TA_COLOR_NORMAL (GUIDefines.py:139)` pointed at
`IE_FONT_ALIGN_MIDDLE` — a real constant in the right file, in the wrong block. Both this and the
SDLVideo rows (`InCutSceneMode`, `DisableGameControl` cited on _neighbouring_ Interface methods)
share one cause: the cite was written from memory of the file's layout rather than read from it.

`GUIOPTExtra.js`'s `OnChange` row is the deliberate opposite: the law is a _lambda assignment_
(`secondCtrl.OnChange (lambda: GemRB.SetVar (key, int(secondCtrl.QueryText())))`), which has no
`def` to brace-match, so `:216` — the assignment line itself — is the correct span.

## 2026-12-07 · r2136 — GUI-5: five test files (20 rows); a fix that lowers coverage is not a fix

`batch62-actor.test.js`, `truthfulness-sweep.test.js` and the three `r18xx` FX-pin files are
clean; the backlog is 415. Every row was the r2129 shape — a title names an _effect or stat_
while the cite lands on the _handler_ signature, so the two can never match by name.

The first pass rewrote them as `… — fx_wild_surge_modifier (FXOpcodes.cpp:7595–7600)`, which
reads well and is range-correct — and it **removed the last checkable name from two of the
files**. `NAMED` accepts a symbol starting uppercase; every FX handler is a lowercase `fx_*`
free function, so the cite became unverifiable and `r1803`/`r1809` dropped to 0 named cites.
That is the same defect the row was about, moved one level up: a citation nobody checks is
how the drift started.

The form that holds both properties: **cite the constant on its own body line, and the handler
as a span** — `IE_SURGEMOD (FXOpcodes.cpp:7598), in fx_wild_surge_modifier (:7595–7600)`. The
body line is where the title's claim actually lives (`STAT_MOD(IE_SURGEMOD)`), it is uppercase
and therefore checked, and the handler span still tells a reader where the law begins. Coverage
returned to 3/4/3 named cites across the three files with the same row count.

This is lesson 3 of the r2123–r2133 refresh applied to its own remedy: an instrument that
reports "0 problems" over an emptier population is decoration, and a fix must be measured on
the instrument's coverage, not only on its backlog.

## 2026-12-07 · r2137 — GUI-5: six source files (18 rows); a port name is not an upstream name

`SDL20Video.js`, `GamepadControl.js`, `CHUImporter.js`, `TraversabilityCache.js`,
`OverHeadText.js` and `Highlightable.js` are clean; the backlog is 397.

`core/TraversabilityCache.js` is the clearest case yet of a cite whose numbers were **right**
and whose name was **wrong**: upstream's state holder declares lowercase members
(`void CachedActorsState::clear()`, `erase(const size_t)`, `emplace_back(...)` at 277/285/293)
while the port class exposes `clear`/`erase`/`emplaceBack` in the house camelCase. Three rows
wrote the port's spelling in the `Name (File:range)` slot, which the checker can never match and
a reader can never find. Written as `CachedActorsState::clear (TraversabilityCache.cpp:277–283)`
the citation is both checkable and searchable — the `Class::member` form is what a lowercase
upstream method needs.

Two `CHUImporter.js` rows were **concepts in the name slot**: `TEXTEDIT` (a CHU control-type
name, not a symbol) and `ResRefs` (a struct field mentioned in a neighbouring comment). Both are
prose now, with the branch's real lines cited (`new TextEdit` + `SetFont` at :248–252).

`SDL20Video.js`'s `SetWindowTitle (SDL20Video.h:228)` pointed at the **destructor** declared
three lines above the inline setter (:232) — the third time this sweep has found a cite on the
line _above_ the symbol (r2135's `template<typename STR>` rows, `ScriptEngine.h`'s comment line,
`OverHeadText.h`'s `Empty`/`IsDisplaying`). It is cheap to check and easy to get wrong when the
cite is written from a diff hunk rather than from the file.

## 2026-12-07 · r2138 — GUI-5: five test files (15 rows); the registration row is a name's home

`r1808-*`, `r1800-*`, `r1702-audit-fixes`, `r1666-wave10-guis2-1-bag` and
`r1608-effectqueue-queries` are clean; the backlog is 382.

The FX rows settled into a third form this round, for effects whose handler body contains no
all-caps constant to cite: **the `EffectDesc` registration row**. `EffectDesc("ExploreModifier",
fx_explore_modifier, 0, -1)` at `FXOpcodes.cpp:543` is the one line in the file where the effect's
own name appears, it is uppercase-initial (so `NAMED` checks it), and it names the handler — so
`ExploreModifier (FXOpcodes.cpp:543)` is checkable, searchable and honest, where
`fx_explore_modifier (:7339)` would have been none of the first two. The three forms now in use
for this file family: **constant on its body line** (r2136), **effect name on its registration
row**, **handler span for the block**.

`test/r1702-audit-fixes.js` had two more concept-in-slot rows worth naming: `Sender` is a
_parameter_ (every `GameScript::` handler takes one), and `SHADOW_MARK_2` is a **race-range
comment** — `race >= 53 && race <= 55` — not an identifier at all. A citation that names a
parameter or a comment is not locating a law; it is quoting the prose that described one.

`test/r1608-effectqueue-queries.js` was pure drift on a header comment: all three functions were
cited 30–2 000 lines away from their definitions (`ModifyAllEffectSources` 2324 → **349**).
Header comments age worst because nothing executes them — the same reason the GUI-5 tracker
exists at all.

## 2026-12-07 · r2139 — GUI-5: six test files (18 rows); a paired cpp/h cite checks only the first half

`batch58-iwdopcodes`, `batch4-image-mgr`, `batch299-map-cursor-notes`,
`batch294-gamedata-colors`, `actor-damage` and `ee-real-data` are clean; the backlog is 364.

`batch4-image-mgr.js`'s three titles were written as one cite covering both files —
`ID tag + abstract GetSprite2D (ImageMgr.cpp:11, .h:26)`. The checker pairs the name with the
_first_ range, so `GetSprite2D` was being looked for on the `const TypeID ImageMgr::ID` line: the
title was wrong in a way that reads as an off-by-file. Split, both halves land
(`ImageMgr.cpp:11` the ID tag, `ImageMgr.h:26` the pure virtual). **A paired-file cite is the
grouped-cite problem (r2133 §4) in another dress: one name, one file, one range.**

Two rows named the _port's_ seam instead of an upstream symbol: `NewStat`
(`batch58`) is the JS service the IWD skill modifiers call, and `GetColorName` (`batch294`) is a
DisplayMessage method named on the `ModifyColor` line. Both now anchor on the upstream constant or
function that really carries the claim (`STAT_MOD(IE_DIPLOMACY)` at :1980, `ModifyColor`
:573–576).

`actor-damage.js`'s `IF_ACTIVE (Actor.cpp:4455–4538)` is the narrowest miss of the sweep: the
flag write is on **4539**, one line past the range. A range that stops one line short of the
statement it is cited for is indistinguishable from drift.

## 2026-12-07 · r2140 — GUI-5: seven source files (21 rows); two names that were renamed upstream

`LRUCache.js`, `MusicLoop.js`, `AreaAnimation.js`, `Game.js`, `GSUtils.js` and both
`PortraitWindow.js` variants are clean; the backlog is 343.

Three of the rows were not drift at all but **name changes the port never followed**:

- `Control::SetVarAssoc` no longer exists. The port's `bindDictVariable` mirrors
  `Control::BindDictVariable` (`Control.cpp:179–200`), whose `GetDictOp() == BitOp::SET` branch
  calls `UpdateDictValue()`. A cite to a deleted function reads as plausible and is unfindable.
- `Interface::OpenStore` no longer exists either. `BARTER_PC` is written by
  `Interface::SetCurrentStore` (`:3534`) and cleared by `CloseCurrentStore` (`:3514`) — the port
  cited the 3514–3534 span, which is two functions' worth of lines either side of the write.
- `WF_BORDERLESS` / `IE_GUI_VIEW_IGNORE_EVENTS` are **GUIDefines.py** spellings. In C++ the same
  bits are the enumerators `Borderless` (`Window.h:59`) and `IgnoreEvents` (`View.h:64`). A Python
  constant in a C++ name slot is the same defect as a port-local name (r2137) in a different
  dialect.

`GSUtils.js` carried the third _swapped-pair_ this sweep has found (`DisplayStringCore` cited at
the VC function's lines and vice versa) — the pattern to watch is a two-name/two-number comment
written in one pass: the numbers are usually both right, only their order is not. And
`Game.js`'s grouped two-range form `A / B (x–y,z–w)` is the same class: split it and both halves
verify.

## 2026-12-07 · r2141 — GUI-5: twelve GUIScripts files (18 rows); section labels are not symbols

Twelve GUIScripts are clean (`CharGenEnd`, `DualClass`, `GUICG4/6/9/22`, `Container`,
`GUIINV`, `GUIMG`, `GUIOPT`, `GUIPR`, `GUIREC`); the backlog is 325.

`GUIREC.js`'s three rows were the clearest **section-label** family yet: `Stats`,
`Alignment` and `Gender` are the port's own comments on blocks of `UpdateRecordsWindow`, and
each had been written in the `Name (File:range)` slot against _neighbouring_ field lines (139
is hp-max, 184 is a `SetColor`). Written as "the stats block (`GUIREC.py:142–184`)" they are
plain range cites that read correctly; the label belongs in prose, not in the slot.

Two more rows cited a **variant's line in the other variant's file**: `OnLoad` is 26 in both
bg1 and bg2 `GUICG6.py` but 20 (bg2) vs 25 (bg1) in `GUICG9.py`, and both port files had line
18 — `def RedrawSkills`. Qualifying `bg2/` (r2132's rule) is what makes those numbers mean
something. `GUICG4.js` carried a **three-range group** (`239–244,256–260,264–269`) for three
handlers that share a head; split per name, all three land.

`GUIMG.js` and `GUIPR.js` had the same wrong binding: `View_SetText` does not exist —
`GemRB_Control_SetText` (`GUIScript.cpp:1332–1357`) is the one that resolves a StrRef, and the
cited 1391–1397 was `GemRB_TextArea_Append`. Two files, one wrong name: when a name is wrong,
grep the whole tree once and fix every file that copied it.

## 2026-12-07 · r2142 — GUI-5: fourteen small files (17 rows); the body is not the signature

Fourteen files are clean (`GUIRECCommon`, `GUIWORLD`, `LoadScreen`, `PaperDoll`, `Spellbook`,
`iwd2/Abilities`, `iwd2/Enemy`, `iwd2/GUIINV`, `iwd2/GUIREC`, `iwd2/IDLUCommon`,
`pst/QuitGame`, `core/Animation`, `core/AnimationFactory`, `core/Audio/Ambient`); the backlog
is 308.

`LoadScreen.js` repeated r2133's wrong address exactly — `SetLoadScreen (Game.cpp:869–872)`
points at the `core->LoadProgress(100)` **error return**, while the two `RunFunction("LoadScreen",
…)` calls are `:856–859`. Two files, two rounds, one address: the `LoadProgress` tail of
`Game::LoadMap` is where a cite lands when the author searched for the function's name and took
the first hit in its body.

`iwd2/GUIINV.js` named a function that **does not exist in any variant** (`UpdateQuickSlots`);
the iwd2 law is `GetEquippedQuickSlot` at `:148`. `iwd2/GUIREC.js`'s `PC` is a _parameter_
that every record painter takes. And `Spellbook.js` cited `GetSpelldataIndex` at 8446–8460 —
the **body** of the binding whose signature is at 8435; `core/AnimationFactory.js` did the same
in miniature (the `GetFrame`/`GetFrameWithoutCycle` declarations one line above).

`pst/QuitGame.js` wrote a three-number group `(QuitGame.py:19,21,27)` that matches neither the
bg2 nor the pst variant; a plain qualified range (`pst/QuitGame.py:19–28`) is what the claim
actually needs. Small files fail the same ways big ones do — they just fail one row at a time.

## 2026-12-07 · r2143 — GUI-5: fourteen core files (18 rows); four names that are not things

Fourteen core modules are clean (`AudioBackend`, `Avatars`, `BucketPriorityQueue`, `Calendar`,
`CharAnimations`, `CharGen`, `Core`, `DisplayMessage`, `Effect`, `EffectQueue`, `EnumIndex`,
`GUI/Button`, `GUI/GUIAnimation`, `GUI/GUIFactory`); the backlog is 290.

Four rows named something that is not a symbol at all:

- `FX_RESULT (EffectQueue.h:33–42)` — there is no such enum. The effect results are six
  `#define`s (`FX_ABORT 0` … `FX_INSERT 4`) at `EffectQueue.h:31–40`, which the port's object
  mirrors. Same for `FX_ABORT` itself, cited as "`ABORT`" at a `const EffectDesc&` line
  (`:1226` is the definition).
- `SetupSpellSlots` — not in any GUIScripts file. The port helper mirrors the _block_ inside
  `LevelUp` (`:565–591`), so the citation is a range, not a name.
- `WindowManager::SetGUIFactory` — no such method: the factory is a **constructor argument**
  (`WindowManager.h:106`), and the setter the port mirrors is `GUIFactory::SetWindowManager`
  (`:30`). A cite can name the relationship it _assumes_ instead of the code.
- `IDs` (`CharAnimations.js`) — the literal word "IDs" from "stance IDs" landed in the slot;
  `DELAY_LIMITED` was the middle of `FX_DURATION_DELAY_LIMITED`; `GUIScript` was the binding
  that reads a key.

One real _file_ error: `EnablePulsating` has no `.cpp` body — it is a header inline
(`Button.h:130`), so a cite into `Button.cpp:151–158` could never resolve.

## 2026-12-07 · r2144 — GUI-5: fourteen core files (19 rows); a header inline is not a .cpp body

Fourteen core modules are clean; the backlog is 271. The instruction for the batch was also
corrected: after two failed whole-line replacements, the edits were made on the **cite substring**
only, which is unique per file and immune to the line's prose.

Two rows were the same class the GUI-5 tracker exists to catch:

- `ClearDialogStart (TextArea.cpp:604–607)` — `MarkDialogStart` is at 604; `ClearDialogStart`
  **has no `.cpp` body at all**, it is `TextArea.h:167` (`{ dialogScrollTarget = -1; }`). A
  two-name/one-range pair hid the fact that the second name lives in another file.
- `HasFeature (Interface.cpp:1408)` — 1408 is inside the `GFFlags` **name table**
  (`"LowerLabelText"`), where the method's own name cannot appear; the body is `:1397–1400`.

`ScriptLinks.js` had the two trigger-table shapes again: `NextTriggerObjectID` cited the
`{ "nexttriggerobject", NULL, 0 }` **dispatch row** (the inline handling is `:1592,1604`), and
`EnemyOfType` cited a neighbouring row while the law is the `EighthNearestEnemyOfType`
copy-paste trio (`:1130,:1131,:1133`, one of them a `//bg2` alias). `ScriptTables.js` cited
`SetupSavedTriggers` at `LoadActionFlags`'s body (`1341–1370` → `1637–1664`).

Two-of-two on struct/class spans: `SpawnEntry` and `VariableSpec` were cited at the fields of
the _enclosing_ `SpawnHeader`-style struct rather than at their own declarations
(`IniSpawn.h:91–97`, `104–111`).

## 2026-12-07 · r2145 — GUI-5: fourteen core files (15 rows); a name can live in another file

Fourteen more core modules are clean and the backlog is 257. This batch was mostly
off-by-a-few-lines drift, but three rows were not drift at all and are worth naming.

**A name can be in the wrong file entirely.** `FileCache.js` cited `ResolveCase
(FileCache.cpp:24–25)`; `FileCache.cpp` never mentions it. The case-insensitive cache
lookup is upstream's `FileExists (FileCache.cpp:25)` plus `ResolveCase
(System/VFS.cpp:349)`, so the honest cite is two cites, one name each — the same
"one name, one file, one range" rule that `A / B (x–y)` broke in r2144, now applied
to a pairing that spans two files.

**An enum is a header declaration, not a .cpp function.** `BundleDirectory` is
`System/VFS.h:40–44`; `VFS.cpp:139–151` is only the Apple `switch` over it. Same
family as r2144's `ClearDialogStart` header inline: the port mirrored a _use_ of the
declaration and cited the use as if it were the definition. The sibling `BundlePath`
was two lines early (`133–165` for `135–165`).

**Case is part of the name.** `PathFinder.js` wrote `StepRadius (PathFinder.cpp:613)`
over its own `STEP_RADIUS`; upstream spells the constant in SCREAMING_SNAKE, so the
cite could never resolve in the name slot. The upstream spelling is the citation.

Two more shapes worth keeping:

- A name in the slot that belongs to an enclosing construct: `Searchmap.js` had
  `Region (Region.h:88–90)`, but that span is the `SEARCHMAP_TILE_*` block — the
  class is at `:147`. `Table.js` cited `TableMgr::npos` at `:30`, inside the class's
  own doc comment (the member is `:36`).
- A range whose tail runs into the next function: `MBStringFromString
(StringConversion.cpp:138–148)` stops inside `TLKStringFromString`. The "too wide"
  class from r1940 again, and this time the checker caught it because the name no
  longer appeared anywhere in the window.

`Sprite2D::GetPitch` was cited at 103 (`UnlockSprite`), `STODrink::Strength` at 103
(`DrinkName`'s neighbour), `PosixFile::Length`'s range started after its own
signature, and `VEFObject::CreateCell` cited the tail of the function above it
(`AddCell`'s `entries.push_back` at 68).

Method note: all fifteen replacements were applied by exact-substring assert-and-replace
under `grb-tmp/`, one occurrence required per edit, so a prose drift aborts instead of
silently mangling a line.

## 2026-12-07 · r2146 — GUI-5: twenty port files (23 rows); the name slot collects prose words

Twenty files are clean and the backlog is 234. This batch was the richest yet in _shapes_
rather than drift, and one word explains most of it: the cite's name slot collects whatever
word happens to precede the parenthesis.

**Three rows were prose, not identifiers.** `Inventory.js` cited `IDs (Inventory.h:33–34)`
out of "extra slot IDs"; `SClassID.js` cited `IDs (SClassID.h:80–91)` out of "Plugin IDs";
`Particles.js` cited `Phase (Particles.h:28–30)` out of upstream's own comment
("global phase for the while spark structure"). All three spans were _nearly_ right — the
constant block is where the prose promised — so the fix was to name what actually lives
there: `SLOT_AUTOEQUIP`/`SLOT_ONLYINVENTORY` (`Inventory.h:36–37`), `PLUGIN_OPCODES_CORE`
(`SClassID.h:79–89`), `P_GROW`/`P_FADE`/`P_EMPTY` (`Particles.h:29–31`). The r2143
`CharAnimations.js` "IDs" row was the same defect; it is now three-of-three, so the sweep
rule is: **a name slot must hold an identifier that the oracle file actually defines.**

**A name group over one range hides two more bodies.** `Movable.js` cited
`BumpAway + FindBumpSpot + IsOutOfTheWayOf (Movable.cpp:246–268)`, and 246–268 is exactly
`BumpAway`. The other two are `:203–244` and `:188–200`. Same for
`AREFormat.js`'s `PutEffects and PutTraps (AREImporter.cpp:1699–1713,2575–2586)`: 1699 and
2575 are _call-site locals_ inside `Save`, while the bodies are `:2413–2443` and
`:2445–2485`. Two names in one slot means at most one of them is checked — and here
neither range pointed at a definition at all.

**Two rows were names that do not exist.** `PutInfoPoint` is not an upstream function:
infopoints are written inside `PutRegions` (`:2111–2166`, the tail at `:2149–2163` is the
`INFOPOINT_DIALOGS` / `WriteFilling(36)` law the port names). And `Video/AreaView.js`
cited `GetLighting (AREImporter.cpp:192–268)` — the wrong _file_: lightmaps become
`TileProps` there, and `Map::GetLighting` is `Map.cpp:2288–2292`.

Off-by-a-line-or-two drift on the rest: `Stdio.cpp` `WriteLogMessage` (88–124 → **77–112**,
the cite started inside the function) and `Flush` (20–23 → **27–30**), `Palette.h`
`HasAlpha` 44 → **47**, `Palette.cpp` `TranslucentShadowColor` 81–86 → **78–84**,
`Element` 18–21 → **34–37**, `CRESpellMemorization` 69–76 → **85–94**, `SpellExtHeader`
77–92 → **95–112**, `SrcMgr::IsEmpty` 27 → **33**, the `SrcMgr` class 30–35 → **36**,
`DIV255` 149 → **152**, `CHARGE_COUNTERS` 134 → **135**, `IsStar` 188–192 → **193–196**,
`ReadSamplesIntoChannels` 102–132 → **99–125**, `GetCycleCount` 47 → **48–51**. In each
case the cited line was the _declaration above_ the body or a neighbouring member — the
line-above-the-symbol class from r2136, still the single most common shape in the backlog.

## 2026-12-07 · r2147 — GUI-5: eighteen plugin files (19 rows); the src tree is done

The plugin tree is clean and **every `packages/engine/src` row that remains is now inside
the two files the concurrent session owns** (`GameControl.js` 5, `Scriptable.js` 2) — 7 rows,
down from the 1 017 the tracker started with. What is left of the 215 is test files, whose
cites are pinned expectations rather than port-law comments; those come next.

Four rows were names that simply do not exist upstream, and each needed the _law_ found
before the cite could be written:

- `SyncVersion (GAMImporter.cpp:68–77)` — no such function. `resolveGamVersion` mirrors the
  GAMEV signature dispatch that is the front of `GAMImporter::Import` (`:29–65`, including
  the unknown-signature ERROR branch the port returns `null` for).
- `PutInfoPoint` (r2146) and `MOSImporter::Import`/`PVRZImporter::Import` cited against
  `Plugin.h`: the importer classes' `Import` is a _pure virtual declaration_ (`Plugin.h:43`),
  so a span `46–57` there is `DecompressStream`, not the importer's body. The sentence now
  cites what the span really holds and names the importer in prose.
- `RUN_BLOCK` is an enumerator in **`BIKPlayer.h:88`**, while the 16 scan patterns the JS
  table mirrors really are `binkdata.h:108` — the file was wrong, the range was right.

Three more two-name groups collapsed to their real owners: `GetActor and GetPCStats
(GAMImporter.cpp:352–356,423–452,509–532)` — the first two ranges are both inside `GetActor`,
only the third is `GetPCStats`; `STOImporter::Open + GetStore (…22–46, 48–151)` — the checker
only ever saw the first range, so the second name was unchecked (and its end was 152);
`Audio flags … read in InitializeAudio (MVEPlayer.cpp:148–155)` — 148 is inside the function
(the body is 114–145).

The rest was drift of the usual two shapes: cited the comment line above the `#define`
(`DC_START_BITS` 1009 → 1010), or cited a neighbouring function's lines by a few
(`PUT2x2` 1058 → 1072, `M_SQRT1_2` 201 → 196, `SetAttackMoveChances` 78 → 112,
`CreateArchive` 57 → 72, `CreateSprite` 340 → 351, `SetOccluded` 56 → 52 and `SetPitch`
57 → 53, both of which cited a blank line and `GetID`).

`Resurrect (FXOpcodes.cpp:1613)` was the right _line_ but half a law: 1613 is the
`Parameter2 & 0x10000` test, 1614 the call; the branch is `:1613–1615`, and the port's one
line mirrors all three.

## 2026-12-07 · r2148 — GUI-5 reaches the test pins (30 rows); a positional title lies to a name checker

`packages/engine/src` is clean of everything the sweep owns, so the backlog moved into
`packages/engine/test` — 215 → 185 across twenty-six files. Test cites live in `test("…")`
titles and section banners, and they fail in two shapes the src comments did not have.

**A positional title lies to a name-based checker.** `SetTeamBit/ChangeStat/ChangeStatGlobal
(Actions.cpp:517,371,394)` lists three names and three numbers _in order_; a reader who
checks only the name adjacent to the parenthesis pairs `ChangeStatGlobal` with 517, which is
`SetTeamBit`. Every such title became one name / one file / one range —
`SetTeamBit (Actions.cpp:517) / ChangeStat (Actions.cpp:371) / ChangeStatGlobal
(Actions.cpp:393)`. Same for `SetHPPercent/AddHP`, `VVCSort / AddVVCell`,
`HasPlayerClass / IsMultiClassed`, `ResetPartyCommentTimes + StartRainOrSnow`,
`GetNPCCount / GetLoadedMapCount`, `Set / Test`, `SetAt / Lookup`, and `SetCaster / GetCaster
/ SetIdentifiers`.

**A prose word in the slot is even easier to write in a title** than in a comment, because
titles read like sentences: `… vs stat DC (Actor.cpp:3287–3312)`, `… at/above SLOTS
(OccupancyBitmap.h:76)`, `… gates at 30 FPS (Particles.cpp:227–229)`, `… switches to NONE
(…)`, `… PCs + controllable NPCs (Game.cpp:2606)`, `… does not create CHAPTER
(Game.cpp:1381)`. Each was re-worded so the identifier sits against the parenthesis
(`IsTargeted (Game.cpp:2606–2619): PCs + controllable NPCs`) or replaced by the real
constant (`EFX_PROFILE_REVERB_INVALID`, `MapReverb.cpp:45`).

The spans themselves were mostly the _neighbouring function_, because these pins were
written from a test's assumptions rather than read out of the oracle: `GetSavingThrow` is
**3279–3399** (cited 3287–3312, the middle), `GetNextExplosionState` **1715–1806** (cited
1400–1430 — a light region in a different body), `LoadCRTable` **1190** (cited 1534),
`GetXPFromCR` **1209** (cited 1553), `SendHotKey` **526** (cited 1333), `IncrementChapter`
**1378** (cited 1381, one branch), `UpdatePhase` **435** (cited 475), `IsMultiClassed`
**10649** (cited at `HasPlayerClass`), `LRUCache` `SetAt` **71** / `Lookup` **102**.

One row was a wrong _resource_, not a wrong line: `are-writer.test.js` called `linkedInfo`
an "InfoPoint NAME" over `AREImporter.cpp:874–877`. It is a **door** field — read by
`GetDoor` (`:874–884`) as a 24-byte NUL-padded string under `AUTOMAP_INI`, written by
`PutDoors` (`:1962–1967`). The pin's payload was right; its comment named the wrong record
type, which is exactly the kind of thing the round-tripped fixture would hide.

## 2026-12-07 · r2149 — GUI-5: eighteen test files (16 rows); the lessons list takes the sweep's families

185 → 169. Two shapes recurred, both already recorded in the new Lesson 49 rather than
re-learned here.

**A header inline inside a .cpp title.** `GetTargetMode (GameControl.cpp:2652–2659)` and
`InDialog (GameControl.cpp:2783–2787)` put two _header_ inlines into the .cpp span of their
setter siblings — `GetTargetMode` is `GameControl.h:164`, `InDialog` is
`GameControl.h:169`. The title now splits them by file, which is the same rule as r2144's
`ClearDialogStart` and r2145's `BundleDirectory`, arriving from the test side.

**A wrong file, again two rows.** `FT_TOHIT` is `Interface.h:244` — `GUIOPT.py:360` is the
checkbox that _sets_ the flag, and the title had fused the two into one cite. And
`Mix_PlayChannel` is SDL_mixer called from `plugins/SDLAudio/ChannelManager.cpp:44`; the
port's own body is `SDLAudio.cpp:99–123`, which is `LoadSound`, so the chain now reads
`LoadSound (SDLAudio.cpp:99–123) → Mix_PlayChannel (ChannelManager.cpp:44)`.

**Neighbouring-function spans.** `ShareXP` was cited at 1573–1605 (it is **1228–1271**; 1573
is `RestParty`'s body), the journal trio at 1783–1864 (they are 1009–1130 — the cited range
is `RestParty`'s rest checks), `Map::HasActor` at 250–323 (it is **2578**),
`Map::GetActorCount`/`GetActorByGlobalID`/`GetActorByScriptName` at 488–522 (they are 1987 /
1859 / 2184), `CountSpells` at 281–301 (it is **187**; 281 is `HaveSpell`'s ResRef overload),
`TileOverlay`'s tint branch at 27–31 (it is 31–34), `SpriteSheet::operator[]` at 33–36 (it is
37–40), `GetExtHeader` at 218–223 (it is **171**). Each was read end-to-end before writing.

The lesson refresh (rule 17) is in this commit: **Lesson 49** folds the five families the
sweep has produced since r2143 — prose in the name slot, an identifier in another file, an
identifier nowhere upstream, a grouped name/range pair that checks only its neighbour, and a
span that starts above the symbol or ends in the next function.

## 2026-12-07 · r2150 — GUI-5: twenty-six test files (27 rows); two relapses and a job they do not exist in

169 → 142. Two of the fixes were relapses of r2149's own edits, and the checker caught them
because it was re-run immediately after the batch instead of at commit time:

- `CoreInitializationException is an Error (InterfaceConfig.h:28–31)` — the range moved but
  the _slot_ still held `Error`. Reordering it to
  `CoreInitializationException (InterfaceConfig.h:28–31) is an Error` fixed the citation.
- `SDLAudioBackend::LoadSound (SDLAudio.cpp:99–123)` — I had moved the neighbour
  (`Mix_PlayChannel`) correctly but left `LoadSound` naming 99–123, which is not its body:
  `LoadSound` is **371–402**. A name and a span must move together or the row just changes
  which lie it tells.

The lesson is procedural, and it is now how each batch runs: apply, re-run the checker, fix
what it still reports, and only then gate.

Two rows were names borrowed from a _display_ string rather than the law. `Container.py` has
no `INVALID_VALUE` anywhere — an empty ground slot is `LeftIndex is None`
(`Container.py:264–266`), and the native `SetVarAssoc("LeftIndex", None)` at `:67,:70` is
where it comes from. And `CS_HIDEGUI` is `Game.h:73`, not `Interface.h`: the control-status
bits live with `Game`, while `Interface.h` merely forward-declares the windows the toggle
hides.

Everything else was the neighbouring-line family again — `CursorMouseUp` 516 → **518**,
`Slider`'s `GetValue` 50 → **51**, `BlitFlags::NONE` 150 → **151**, `SetModState` 207 →
**146**, `StringSizeWidth` 136 → **539**, `AddSlotItem` 6940 → **6977**, `SEPIA` 113 → **175**
— plus three declaration-vs-body pairs (`ControllerButton` enum at **70**, `EnablePulsating`
in the header at **130**, `ReplaceSubview` in `GUIClasses.py:145`).

## 2026-12-07 · r2151 — GUI-5: forty-eight test files (46 rows); the concept in the slot

142 → 96, the biggest round of the sweep, and it settled the family the tracker keeps
meeting: a name slot holding a **concept** rather than a symbol.

- `Upstream (…)`, three files — the word "Upstream" labelled a span three times. The cite is
  now `DisplayMessage.cpp:374–388 — upstream:`: the range stands on its own and the prose
  moves out of the slot.
- `ERRORs (EffectQueue.cpp:1256–1280)`, `WARNING (SDLPixelIterator.h:18)`,
  `Tuning`-style variants: a log _level_ is not a function. They read "is logged" now, which
  is lowercase and therefore honestly unchecked.
- `SPWI101 (GSUtils.cpp:151–166)` named the _result_ of the code; the code is
  `ResolveSpellName` and the suffix table is `spell_suffices` at `:147`.
- `StoredObjects IDs (Objects.cpp:156–458)` and `PlayerN/PlayerNFill/PartySlotN` named port
  vocabulary. Upstream calls them `LastTrigger`, `LastMarked`, … `LastProtectee`, and
  `Player1`, `Player1Fill`, … so the titles say those.
- `ERROR (Inventory.cpp:45–49)` was a level again — and the cited 45 is `[[noreturn]]`, with
  `InvalidSlot` at `:46–49`.

Wrong _subsystem_ on four rows, all resolved by grepping the identifier: `FT_TOHIT` is
`Interface.h:244` (GUIOPT.py is the checkbox), `MOUSE_NONE` is `WindowManager.h:42`
(InterfaceConfig has no cursor enum), `GameControl::SetDisplayText` is
`GameControl.cpp:2876` (Game.cpp only calls it), and `GameSetScreenFlags`'s function is
`GUIScript.cpp:3136` (`:3989` is `GetGUIFlags`, whose name the title had already used).

Everything else was the neighbouring-body family, and the bodies were read end-to-end:
`Game::SetControlStatus` 1405–1412, `AskAndExit` 1988–2007, `Main` 995–1081, `LoadEncoding`
1607–1662, `Map::Shout` 1623–1642, `Map::InitActors`/`JumpActors`/`SelectActors`
1718/2001/2015, `PlayArmorSound` 11800, `Movable::Stop` 943–975, `TrimStaleLeadingSteps`
585–615, `LeftDialog` 577–580, `PartyMemberDied` 1339–1376, `AddProjectileImmunity` 10461,
`UpdatePosCounter` 11844, `ForceScriptCheck` 8390–8400, `TranslateStat` 659, `ClearAllActions`
4915, `TakePartyItem` 4151–4189 / `TakePartyItemAll` 4190.

## 2026-12-07 · r2152 — GUI-5: thirty-eight test files (38 rows); a dict key is not a symbol

96 → 58. The new family this round is **a name that exists but not as a symbol of the cited
kind**:

- `QuitAfterSave` is a _dictionary key_, set by `GemRB.SetVar("QuitAfterSave",1)` at
  `GUIOPT.py:462` — one line below the comment the cite had landed on.
- `QF_EXITGAME` is port vocabulary: upstream's `QuitGamePress` calls `GemRB.Quit()`
  (`GUIOPT.py:467–469`), and the QF flag is the engine-side consequence.
- `EXT_BY_TYPE` is the port's table object; upstream has one `TypeExt` table and a
  `extToType` lookup (`ResourceManager.cpp:29`).
- `CLERIC` is a _row name_ in clastext.2da, not a token in `GUICommon.py` — the keyed table
  is `CommonTables.ClassSkills` at `GUICommon.py:105–106`. The title had cited a line of
  unrelated save/kit translation at `:313`.
- `TranslucentBlt`/`StaticAnims` are option names inside `OptCheckbox(..., 'TranslucentBlt')`
  — the call is at `:167`, one below the cited line.

Two relapses also landed here, both from my own earlier fixes: `Upstream (…)` in `r1662`
(the third of the family), and `r1372`'s `AddEffect` — 1191 is inside **`ApplyEffect`**, and
`AddEffect` appears at 677 only as a commented-out call, so the name check could not accept
it. The lesson stands: re-run the checker after every batch, including the fixes.

The rest was the neighbouring-body family, read end-to-end: `TryToDefend` 1810–1814,
`TryToPick` 1819–1841, `ReadGameTimeTable` 896–916, `SetLastTrigger` 2575–2579,
`Control::OnKeyPress` 326–332, `IniSpawn::IniSpawn` 51–120, `IE_TRAPS` 274, `PLLoop` 112,
`SetStat` 2524, `GetHighestLevel` 10803, `DelMap` 747–826, `HandleBonus` 876–890,
`SetSubtitles` `MoviePlayer.cpp:21`, `Length` `PosixFile.cpp:33–40`, `AddLRSuffix` 2369,
`GetPartySize` 4754.

## 2026-12-07 · r2153 — GUI-5 closes: forty-eight test files (47 rows), backlog 58 → 8

The sweep's own scope is done. 1 017 named cites were off their definition when the tracker
started reporting properly; **8 remain, and all 8 are in the two files the concurrent session
owns** (`GameControl.js` 5, `Scriptable.js` 2) plus `r1464-cheat-keys.test.js`. 8 228 named
cites are checked, 0 are stale.

Three rows this round were **relapses of my own earlier edits**, and the immediate re-run is
what caught them: `TranslucentBlt`/`StaticAnims` — the `OptCheckbox` calls are at
`GUIOPT.py:168/:169`, one below where I had just moved them; `LeftTopIndex` — my split left
the old `104–109` range, but the `SetupScrollBar` call is at `:446`.

Two **port-only identifiers** were the last of that family: `TriggerClick` (a triggernames
row, not a C++ symbol — the cite is prose now) and `SetAndGetColor` (upstream is
`Palette::SetColor`, `:55–59`). Two **2da/alias names**: `CAN_STUFF` lives in
`ITMActions` at `GUIScript.cpp:9110` while `GUISTORE.py:1148` is the row that tests it, and
`FILLBAR` is the BAM name handed to `ButtonHP.SetBAM` at `PortraitWindow.py:63`.

The rest was the neighbouring-line family, read end-to-end: `FX_PERMANENT` 2794,
`Parameter2` 7713/7761, `RestoreSpellLevel` 7250, `IE_BOUNCE` 5820, `fx.Pos` 4033,
`FX_NOT_APPLIED` 5240, `ChangeName` 3585, `FX_DURATION_JUST_EXPIRED` 1327, `PASSABLE`
`PathFinder.h:204`, `CachedActorsState` 68, `GetPreview` 144, `CanMoveItem` 9407,
`DCMainSkillsPress` 443, `GemRB.Roll` 4572, `GetItem` 9212, `IE_GUI_BUTTON_PICTURE`
`Button.h:29`, `EnterGame` `Game.py:12–17`, `Resource` 4985, `CheckSynonym` 1438,
`GetGameVar` 4156, `PointInside` `Region.h:139`, `PurchasedAmount` 320, `Xor` 615,
`GEM_ERROR` 146, `CreateSprite` 351–366, `CreateStats`/`SetActionButtonRow`/`InitButtons`
6522/9081/9978, `ContainsDamageOpcode` 357, `ContainsTamingOpcode` 373, `ResetMC` 10570,
`SetupFist` 10098, `RemoveItem` 326, `RemoveItemByName` 337, `SEARCHMAP_TILE_DIAGONAL` 531,
`GetDistance` 483, `WorldMapArray` 542.

**What the sweep proved about the tracker.** A name-checked cite is a claim about _one
identifier in one file_: prose in the name slot, a grouped `A / B (x–y)` pair, a header
inline cited as a `.cpp` body, a renamed or port-invented name, and a range that starts on
the line above or ends in the next function were 95 % of the 1 009 rows. All five are now
Lesson 49 in `lessons-learned.md`, and each round's rule is: apply, re-run the checker, fix
what it still reports, then gate.

## 2026-12-07 · r2154 — ST-20 closes: the row's blocker did not exist

`found-issues.md` carried "‘Button’ has no ‘SetSprites’ port yet, so this waits for the IWD CHU
sprite pack" since the store panes were first read. Both halves of that claim were wrong:

- **`SetSprites` is not a `Button` method upstream.** It is the `Button_SetSprites` _binding_,
  and the port has had `setSprites` (`plugins/GUIScript/GUIScript.js:1442`) since the GUI-script
  work — with two live callers (`iwd2/GUIINV.js:245`, `GUIOPTControls.js:73`). A
  `Button.h`/`Button.cpp` grep finds nothing and makes the row look blocked; grepping the name
  the note itself used finds the port in one step.
- **The oracle span was the price label.** `GUISTORE.py:499–500` is `IDPRICE`/`SetText("0")`;
  the law is `:507–508`, inside `for i in range (ItemButtonCount)` at `:503`.

So `bindStoreIdentifyWindow` gains the two lines upstream has, in upstream's order —
`bindDictVariable("Index", i)` (`:505`) → `setSprites(svc.gs, button, "GUISTMSC", 0, 1, 2, 0, 3)`
(`:507–508`) → `setupBorders` (`:510`) — and nothing else. The sprite _data_ needs an IWD
install; the _law_ needs none, which is why the pin is a fixture `gameData` that hands back
distinguishable frames rather than a game-data dependency.

Pins live in the identify pane's one pin file (`r1921-store-identify.test.js`), both
directions: IWD/HOW/IWD2 must request `cycle 0` frames `1,2,0,3` for every row (6 rows on
IWD2, 4 elsewhere — `ItemButtonCount`'s own family arm), and BG2/bg2ee/bgee/PST/pstee must
request none. Mutation-checked: deleting the call turns 1 of 7 red, restoring it turns all 7
green. ST-20 moves verbatim to `found-issues-archive.md` with that status.

The rule is the one the plan now records as item 73: **a row that says "waits for <data>"
deserves one grep before it is believed** — and the grep must use the name the note used, not
the class the note guessed.

## 2026-12-08 — rule 12 gets a floor: every catch must say something (r2155)

The hard owner rules mostly have instruments now — purity, oracle cites, licence headers, test
pins, the found-issues ledger, the memory guard, the depth census. Rule 12 ("no silent failures —
every failure is logged to the dev console") did not, and the file that rule 12 itself cites as the
cost of silence (the browser-save outage that "did nothing for days") is exactly the shape a
`sweep-by-reading` misses.

The instrument is `scripts/check-catch-logs.mjs`, wired into `npm run check`. A catch body passes
when it (1) contains a reporting call — any callee whose _name_ carries a log/warn/error/fail/report
word, including the receiver of a method call, so `logger.once?.(…)`, `mainLogger.event(…)` and
`this.log?.("warning", …)` all count; (2) rethrows; or (3) carries a `rule 12: exempt` comment
naming why it cannot report. Everything else fails the check.

Two things are worth keeping from building it. First, **the marker had to be tightened against the
guard's own output**: with `rule 12:` as the marker, the comment written on the SF-1 fix exempted
the very body it was fixing, and the mutation check (delete the log line → expect red) came back
green. `rule 12: exempt` and a test case for "merely cites the rule" closed it. Second, **the
receiver rule is not a convenience**: without it, `logger.once?.(…)` and `this.log?.(…)` read as
silent, which would have produced 27 false positives and made the check something people turn off.

The sweep's census, for the record: **145 catch bodies in 561 files** across `packages/engine/src`,
the three platform packages and `apps/game`. Two were silent — `apps/game/main.js`'s game-copy path
(SF-1) and `apps/game/lab.js`'s action runner (SF-2) — both fixed with `mainLogger.error` beside the
status line, and both are the shape rule 12 names in its own words ("a `catch` that only updates UI
status"). Four are marked exempt, all four being the reporter itself: `core/Strings/Format.js`
(logging through the formatter would recurse into the formatter), `core/Strings/StringConversion.js`
(the caller reports the unknown encoding once), and `apps/game/log-console.js` twice (the log console
reading and writing its own persisted filter).

Scope is deliberate: the check reads **catch bodies only**. Rule 12 also covers guard early-returns
and `false`/`GEM_ERROR` results, and those have no cheap static signature — a `return false` is a
refusal in one function and an ordinary answer in the next. The check is a floor, and its header says
so, the same way `check-found-issues` checks bookkeeping rather than truth.

Gates: see the commit. SF-1/SF-2 are recorded in `found-issues.md` with the sweep's verified-clean
note; the plan records the round as item 74.

## 2026-12-08 — the refusal half: `GEM_ERROR` gets a branch-level guard (r2156)

`check-catch-logs` (r2155) closed the caught-exception half of rule 12. The other half —
"every error, refusal, guard early-return, `false`/`GEM_ERROR` result" — has no cheap static
signature in general: a `return false` is a refusal in one function and an ordinary answer in
the next. But `GEM_ERROR` is different. It is the engine's one unambiguous refusal value, the
population is **37 sites in 494 engine files**, and that is small enough to review by reading
once and then keep honest mechanically.

`scripts/check-refusal-logs.mjs` does that. Two versions were tried and the mutation check
picked between them: the first asked that the _function_ containing the `return GEM_ERROR` log
somewhere, and deleting `OpenArchive: cannot open '{}'` still passed, because a sibling branch
logged. The shipped rule is the **innermost `{…}` block** that holds the return, or a
`rule 12: exempt` marker on the function. On the tree: 37 sites, 1 exempt, 0 unlogged, and
deleting any single log fails at that exact line.

The read found **eleven** refusals GemRB reports with nothing on the console, on two paths that
matter:

- `SaveGameAREExtractor.copyRetainedAREs`/`extractByEntry` (3) — the path that puts an area back
  after a save is loaded. A missing SAV stream or a refused decompression left a blank area and
  no reason.
- `BIFImporter.openArchive`/`readBIF` (7) — an unopenable BIF, five different ways (no file, an
  unknown signature, a decompressor that produced no stream, a stream that is not a BIF, an
  empty index, a truncated entry table). Each one makes an archive's whole contents unreachable.

All eleven are marked port additions (`rule 12 port addition`, upstream silent, cite included),
following the rule's own instruction for exactly this case. Two of them are pinned behaviourally
rather than only by the guard, because a log nobody can observe is not a pin:
`batch31-savegamearextractor.test.js` captures the two extractor lines, `bif.test.js` the
`OpenArchive` one.

Scope, stated so the guard is not mistaken for more than it is: `false`/`-1` results stay out (no
reliable signature), and a log written _after_ the return does not count — it is unreachable. The
header says both.

## 2026-12-08 — rule 21's loop half gets the same treatment (r2157)

Rule 21 has two failure classes: unbounded loops and memory that never shrinks. The memory
half has had an instrument since `mem-guard`; the loop half has been kept by reading, and a
`while (true)` is precisely the construct whose escape a later edit can remove without breaking
a single test.

The population turned out to be small and finite: **20 `while (true)`/`for (;;)` loops** in the
engine, the SDL proxy and the browser host. All 20 were read in this round. **None is unsound.**
The arguments are ordinary, which is the point of writing them down: stream EOF (`DataStream::ReadLine`),
an index that advances, a rectangle that shrinks, a list that drains, an explicit
`MAX_ACTIONS_PER_TICK`, a level threshold that must rise, a two-pass inflate, Bresenham's step, and
upstream's own `goto retry` phase walk. Not one wanted a code change; each now carries a `bound:`
line above it saying which argument applies.

`scripts/check-loop-bounds.mjs` keeps it that way, inside `npm run check`: a `while (true)` or
`for (;;)` needs a `bound:` comment in the **two lines above it**. The window is deliberately
narrow — the first version allowed three, and a function's own doc comment could satisfy it, so the
guard was measuring the wrong comment. The implication for future work is stated in the header: if
a loop's bound is upstream's, cite upstream's; if the bound is a rule-21 cap this port added
(`Scriptable.ProcessActions`), say so in the line.

Same trade as `check-catch-logs` (r2155) and `check-refusal-logs` (r2156): the guard cannot prove
termination, and does not pretend to. It forces the review to happen once, in front of the loop, and
then makes the _next_ such loop arrive reviewed instead of discovered later by a hung test.

## 2026-12-08 — a report's "remaining" sentence is a claim too (r2158)

Three rounds of instruments (r2155–r2157) had just measured the tree clean, so the obvious next
question was: what is the _report_ still claiming, and is it true? The P0 row — "Complete the
authored BG2 opening and playable campaign" — ended with

> Remaining: VVC rotated/sequenced subset details (vvc-full, P3) and frame-timing polish.

Both halves are stale, and one of them had been stale for six hundred rounds. `vvc-full` was removed
from the queue at r1514 for exactly this reason (the module is a 1:1 port; the only unhandled flags
are the eight upstream marks `// TODO: implement`). The bodies the sentence gestures at were re-read
against the oracle in this round: `Draw` (`ScriptedAnimation.cpp:588–649`) matches line for line, and
so does the whole `UpdatePhase` timing machine (`:434–516`) — the delay arithmetic with its integer
truncations, LIGHTSPOT, the forever-`Duration` shift, the `goto retry` walk, FREEZE, the HOLD fade.
Six `Draw` and eleven `UpdatePhase` cases already pin them.

The finding is recorded as **DOC-4** with the exact replacement sentence, because the file that
carries it (`port-manifest.json`) is owned by the concurrent session this round — the same handoff
FA-90 has been waiting on. The general rule it adds: a status sentence is a claim about code, so it
decays exactly like a cite does, and the round that proves an area clean should check what the report
still says about it in the same pass.

The rule-17 refresh for r2149–r2157 landed as **Lesson 50**: a guard is only as good as the mutation
that proves it. Three of this session's four checkers were written, run green, and still wrong — the
marker that exempted its own fix, the function-level rule that cannot see a branch, the three-line
window that let a function's doc comment answer for its loop. Each was caught by writing the defect
back for one minute.

## 2026-12-08 — the specs are the law, so their cites get a guard (r2159)

Rule 10 makes `docs/engine/mechanics/` authoritative: "later work cites the docs and must not re-read
upstream C++ for questions the docs already answer". That only holds if the cite can be opened. But
`check-oracle-cites` deliberately skips `docs/`, for a good reason — the decision log and the audit
reports record history, and a dated entry quoting a range as it stood must not be rewritten. The
specs are the other case: they are read _now_, as instructions. Nothing was checking them.

`scripts/check-spec-cites.mjs` does, inside `npm run check`: **2 630 cites in 55 spec files**,
each resolved against the vendored oracle. Two deliberate policy choices:

- **Any same-named file may satisfy the span.** The oracle carries `GUIJRNL.py` in both
  `GUIScripts/` and `GUIScripts/pst/`, so a bare `GUIJRNL.py:200` is accepted when _some_ candidate
  has 200 lines. A cite that names a directory must match it as a path suffix, which is what catches
  `core/Game/Game.cpp` (the real file is `core/Game.cpp`).
- **The span must fit the file** — `1 ≤ start ≤ end ≤ lineCount` — because an overrun is exactly how
  the three clipped spans appeared (`GUIAnimation.cpp:14–95` in an 84-line file).

It found **21 unresolvable cites in 8 of the 55 files**, in two shapes. Seventeen were a path
_remembered_ rather than looked up: `core/Game/Game.cpp`, `core/Map/Map.cpp`, `core/View.cpp`,
`core/GUIScriptInterface.cpp` and `plugins/GUIFactory/…` (all of those live under `core/GUI/`),
`Scriptable/Actions.cpp` (`core/GameScript/Actions.cpp`), `Scriptable/PSTOpcodes.cpp`
(`plugins/PSTOpcodes/…`), `plugins/CreImporter/…` (the directory is `CREImporter`), and one file
that does not exist at all — `misc/Globals.h:158` for the `hour_sec`/`hour_size` constants, which are
`core/Interface.cpp:908–909` with the fields at `core/Interface.h:108–109`. Four were spans that
overran their file, and one pointed at a blank line (`core/Game/Game.cpp:676`; the `GetMap`
overloads start at 677).

Every replacement was read in the oracle before it was written — `Game::CheckPartyBanter` really does
close at 2543, `GUIAnimation.cpp` ends at 84, `SAVImporter::AddToSaveGame` starts at 83. That is the
point of the guard's placement: a spec fix is a _port_ claim, so it gets the same "look at the three
lines" discipline a code cite gets, not a search-and-replace.

Floors, as with the other guards: the tree test fails below 2 500 cites or 50 spec files, so a broken
regex cannot report clean; the mutation (re-breaking `SAVImporter.cpp:83–132`) fails at
`savegame.md:65`.

## 2026-12-08 — 78 sections leave the live ledger, and a three-way id collision falls out (r2160)

Rule 18 asks the live ledger to stay short; r2119 named the next step (archive the fixed rows) once
the guard existed to make the move safe. This round did it: **78 sections with no `open` row — 1 203
lines — moved verbatim** to `found-issues-archive.md`, taking the live file from 320 sections / 5 055
lines to 242 / 3 889. Nothing was rewritten; the sections are byte-identical, only relocated.

Moving them exposed a defect the live file could hide: **three findings shared the id `ST-2`** — the
Actor stat-index row (`fixed r1622`), the store heal-sound row (`fixed r1918`), and the `currentareais`
row (`disproven r1835`). While two of the three lived in different files the guard's "one Id cannot be
open and resolved" and "resolved twice" rules never saw them together; after the move, two of them sat
in the archive with different dispositions and the guard fired. Resolution respects the references:
`ST-2` stays with `currentareais`, because `remaining-parts-plan.md` and this log cite that id by name;
the other two become **ST-22** and **ST-23**, each row carrying its own "renumbered r2160" note, and the
archive preamble explains the collision for a reader who meets an old `ST-2` in an audit report.

Two follow-throughs so the next migration is mechanical rather than brave: the guard's floors moved
with the file (200/90 → 145/270, with the migration recorded in the comment that holds them), and its
test now reads the floors **from the guard** instead of hard-coding 200/90 — the previous test would
have passed a ledger that had lost a third of its rows.

## 2026-12-08 — the parked subsystem gets its law written down (r2161)

Spec coverage, measured: of the oracle's 60 largest must-port `.cpp` files, seven are cited by no
spec. Six are the movie codecs and the legacy SDL1 driver; the seventh is `InterfaceConfig.cpp`. The
movie block is the one that matters, because it is **fully ported** — `MousePlayer`'s seam,
`MVEPlayer` and its three decoders, `BIKPlayer` and its seven helpers, 3 000+ lines — and AGENTS.md
parks it ("Skipped for now: movies, sounds"). Parked is exactly how a subsystem becomes ported,
pinned and undocumented at once.

Reading it against the oracle found no divergence, which is worth recording as a result: the member
law (`MoviePlayer`'s protected buffer contract and public API), the blocking `Play` loop (video buffer
centred over the window, the 50-row `DISPLAY_ALPHA` subtitle buffer, `DecodeFrame` → `Stop()`, the
`SwapBuffers` gate, the controls subview added and removed), `Interface::PlayMovie` (the `mvesnd.2da`
override, the music/ambient/speech shutdown _before_ the picture, all **three** subtitle variable
spellings, the `IESubtitles` palette row, `sound_override`, the cutscene flag restored only when it
was not already set, the borderless modal window, `vars.Set` + `SaveConfig`) and both codec families.

Two rules for the spec itself. It **does not restate the codec bitstreams**: those files carry their
own line-level oracle headers and their laws are pinned case by case, so a decoder change reads the
decoder — the spec says so in its scope note, which keeps it from becoming a second, drifting home
(rule 5 of the porting conventions: one canonical home). And it **keeps the inherited hazard
visible**: upstream's `timer_wait` spins forever when `frameWait` is 0; the port refuses it and logs
once (a marked rule-21 addition), and the spec says a later change must keep that refusal rather than
"restore fidelity".

The spec went through r2159's cite guard, which caught two off-by-one spans before they landed — the
sound-override block starts at 2208, not 2207, and the header cite started a line late. That is the
guard doing the job it was built for, one round later.

## 2026-12-08 — a default is behaviour: the settings struct gets a guard and a spec (r2162)

`struct CoreSettings` (`core/InterfaceConfig.h:37–117`) is the aggregate every subsystem reads —
`MaxPartySize` is the party limit the player sees, `CheatFlag` gates the debug keys, `GUIEnhancements`
picks the UI variant, `PathfinderThreadsCount` sizes the worker pool — and its defaults are exactly
what holds when the user's `gemrb.cfg` says nothing. A drifted constant there is a behaviour change
with no symptom, and nothing was checking it.

**Decision: a default is behaviour, so the defaults are guarded like behaviour.** `scripts/check-config-defaults.mjs`
parses both sides — the oracle's `struct CoreSettings` and the port's constructor — and compares them
field by field rather than by count: 54 oracle fields, 66 in the port, 0 missing, 0 mismatched. It is
in `npm run check` (alias `check:config`), it logs a skip when the oracle checkout is absent instead of
scoring zero, and it was mutation-checked by setting the port's `MaxPartySize` to 5 (it fails naming
the field) and back.

Two boundaries are stated rather than silently tolerated:

- **`GemRBPath` is the one documented exception.** Upstream defaults it to `GemDataPath()` — the
  resources directory derived from the executable's own location. A port has no executable location to
  derive it from, so the host supplies it; the guard allowlists that single field by name and reason,
  not the whole file.
- **The twelve port-only fields are host wrappers, not extra settings.** The guard prints them so the
  next round can see the shape of the divergence instead of a bare pass.

`docs/engine/mechanics/interface-config.md` carries the law the guard cannot see (rule 10: dig once). The
CFG reader is line-oriented with its own quirks worth writing down — blank and `#` lines skipped, the
split on the **first** `=` only, both sides trimmed; the search order that ends in `./GemRB.cfg` and
treats "no config at all" as legal; the three consuming lambdas that **erase** every key they take, so
a typo lands in `vars` instead of being ignored; and every clamp, because a clamp is a rule the player
feels: `MaxPartySize` to `[1, 10]`, a negative `PathfinderThreadsCount` meaning "detect" through
`Clamp(hardwareThreads - 1, 2, 8)`, the `immediate`/`queued` whitelist for the main-thread mode, the
`CDn` candidates constructed from `GamePath` when the config is silent, and the `chitin.key` parent
probe that lets a config with no `GamePath` still boot.

Writing the spec produced the round's real finding, and it is the reason both halves are in one commit:
**nine bare `:NNNN` cites in `core/InterfaceConfig.js` pointed at the wrong lines** — the
`MaxPartySize` clamp cited `:175` for `:179`, the demo fallback `:270` for `:272`, `LoadFromStream` `41–70`
for `42–73`, and six more. `check-oracle-cites` never saw them because it requires a
`File.cpp:` prefix, so a bare span in a file whose header already names the source is a shape that
nothing checks. That gap is now recorded as DOC-8 with the corrected spans, and the spec half is
covered permanently by `check-spec-cites` — which is what caught the first draft's `InterfaceConfig.h:48–145`
in a 128-line file before it landed.

## 2026-12-08 — a bare `:NNNN` is half a citation, so the gate resolves the other half (r2163)

`check-oracle-cites` resolves `File.cpp:123`; a port comment usually names the file once and then
writes the rest of the spans bare — `the clamp (:179)`, `LoadEncoding's silent false (:1620–1622)`.
Measured: **6 726 bare spans in 505 engine files**, none of them checked, and r2162 had already found
nine of them pointing at the wrong lines in a single file.

**Decision: the gate resolves bare spans, and ships as a ratchet rather than a wall.** Attribution is
the whole difficulty — a span belongs to a file named somewhere a reader can see it, not necessarily
the nearest one — so the rule is deliberately generous: the files named in the same comment run, the
module header (a ported module names its primary source there, which is what makes `boot.js`'s
`(:2338)` mean `Interface.cpp`), and the last file named before it. Any candidate may satisfy the
span. Then two arithmetic laws: it must fit in one candidate, and a single-line span must not land on
a blank line in every candidate. What survives is a **suspect**, not a verdict — `boot.js`'s fifteen
rows are attribution noise, `iwd2/Enemy.js`'s ten are the same remembered-snapshot drift as the family
fixed here — and the report says so.

The ratchet, not a clean-tree assertion, because the backlog predates the gate: `--check` fails when
the count rises above `CEILING` (136) or when the scan finds fewer than `FLOOR` (6 000) spans, so a
new drifted cite cannot land quietly and a scanner that stops seeing comments cannot look clean.
Fixing a family lowers the ceiling in the same commit; the number is the file's own memory of how
much of the citation record is still unread.

The fix half is one family, re-read span by span: **all 76 spans in `GUIScripts/iwd2/Abilities.js`
were wrong**, and the drift was not a constant. `calcLimits` cited `+4` (its `GameGetSelectedPCSingle`
line at `:32` is 28), `rollPress` `+2…+3`, `openAbilitiesWindow` `0` then `−1…−4`, `rightPress`
`−13`, `leftPress` `+1`, and `RightPress (149–189)` named a body that runs `162–187`. Both directions
inside one file rules out an arithmetic correction, so every span was matched to the oracle line **by
its content** — `:32` was accepted as the PC line because the PC line is what it says — and that is
the procedure the audit report hands to the next round.

## 2026-12-08 — the second bare-cite family, and the limit of the instrument (r2164)

r2163 shipped the bare-cite ratchet at 136 suspects and corrected one family. This round takes the
next: `GUIScripts/iwd2/Enemy.js`, **74 spans, all of them wrong**, and the drift runs opposite to
`Abilities.js` — `DisplayRaces` **+2**, `OpenEnemyWindow` **−3**, the scrollbar trio **−1…−4**, and
three function headers starting late. Two spans were not offsets at all but wrong _references_:
"nine racial-enemy slots" cited `:25–26` (the `def DisplayRaces` header) for `22–23`, and "the last
one never generated" cited `:111` for `129`.

One span named the wrong **file**: `MODAL_SHADOW_GRAY` was cited `GUIDefines.py:120` and lives at
`218`. Line 120 of that file is not blank, so the gate sees nothing — which is the honest statement of
what this instrument is for. It catches arithmetic drift (past EOF, into a blank line, attributed to a
file that cannot hold it). It cannot catch a cite that lands on a real but unrelated line, or one that
names the wrong file at a plausible index. Those need a reader, which is why the audit report says so
in the same paragraph as the numbers and why the ratchet — 136 → **126** this round — is only ever
lowered by a family that was actually read.

Two families down, 51 files and 126 suspects to go, the biggest being `boot.js` (15, mostly
attribution noise because its bare spans belong to `Interface.cpp`, which that module never names) and
`plugins/SDLAudio/SDLAudio.js` (14, likely the same drift as the GUI scripts).

## 2026-12-08 — the audio plugin's cites drift in both directions (r2165)

Third family of the bare-cite sweep: `plugins/SDLAudio/SDLAudio.js`, **87 spans**. Its shape is new
and is the reason the sweep cannot be automated: the drift **changes sign at the class boundary**.
Everything inside `SDLSoundSourceHandle::Enqueue` and `Feed` cites one line early (`Mix_VolumeChunk`
`:107` where the oracle has it at `:108`, `ChannelManager::Request` `:113` for `114`,
`SDL_ConvertAudio` `:239` for `238`), while the whole `SDLAudioBackend` block cites one line late
(`audioRate` `:328` for `326`, `Housekeeping` `:350` for `348`, `Mix_QuickLoad_RAW` `:396` for `395`).
An "add one everywhere" pass would have doubled the error in half the file.

The header carries the same drift in its class-layout ranges — `SDLSoundBufferHandle` was `17–31` for
`19–33`, `SDLSoundStreamSourceHandle` `72–94` for `71–92`, `MixCallbackState` `96–104` for `94–101`,
`SDLAudioBackend` `106–131` for `103–129` — and two prose notes quoted the shifted numbers into the
file's own header (the `SDL_Delay(5)` ring-space window and the `resumeBlocked` loop condition), so
the wrong numbers were propagating through the documentation, not just sitting in it.

All 87 were re-read against `SDLAudio.cpp` (437 lines) and `SDLAudio.h` (132 lines); the nine named
spans still resolve (`check-oracle-cites`), the plugin reports clean under `check-bare-cites`, and the
ratchet drops 126 → **112**. Two families down and one plugin: what remains is `MVEPlayer.js` (9),
`core/Interface.js` (7), `AudioBackend.js` (7), `Actor.js` (6), and `boot.js`'s fifteen rows, which
are attribution noise rather than drift — the guard's own report says which is which, which is why
the count is a ceiling and not a to-do list.

## 2026-12-08 — the movie plugin: a whole-function offset, and a check the other way (r2166)

Fourth family: `plugins/MVEPlayer/MVEPlayer.js`, **32 spans**. `InitializeVideo` cited **+4** and
`ProcessChunk` **−2**, but the interesting half is `UpdateVideoMode`/`UpdatePalette`, which cited
numbers belonging to a **different function**: the six-byte read at `:322–325` is `298–301`, the
`UpdatePalette` header span `333–344` is `309–344`, and the four colour shifts `:359`–`:362` are
`335–338`. That is a copy of a neighbour's numbering, not an offset, and it is why every round ends
with a re-read instead of an arithmetic pass.

The round also checked the direction the guard _cannot_ check. The member-init block at the top of the
port cites `MVEPlayer.h:30–44`, and those spans are correct because they name the header's members —
the same line numbers in `MVEPlayer.cpp` are the constructor's `palette.SetColor` calls. A reader
following the guard's candidate list could "fix" them into the constructor and make the file worse,
so the audit report records that the block was verified as-is. Ratchet 112 → **103**.

## 2026-12-08 — the audio core, where a file was half right and one defect was invisible (r2167)

Fifth family of the bare-cite sweep: the audio core, 82 spans over four files. It settles the last
hope of an arithmetic fix.

`core/Audio/AudioBackend.js` counted each class from `class` where the oracle counts from
`class … public:`, so every member sits one line later than the cite (`STREAM_QUEUE_MIN_SIZE` is `:17`
for the cited `:15`, `AudioBufferFormat` `19–33` for `17–31`, `SoundSourceHandle` `42–59` for
`40–57`), with two- and three-line shifts further down. `core/Audio/Ambient.js` is worse than drift:
it is **structural**. The class is `Ambient.h:23–60`, the field block `48–59`, the flag macros
`16–21` — and its getters are off by four. But its `Ambient.cpp` half (`GetTotalGain`,
`GetTotalInterval`, `GetTotalPitch`) was already correct, so the file mixed right and wrong spans;
a rewrite driven by one offset would have broken the good half while "fixing" the rest.
`PlaybackConfig.h` needed only the class line (`30`, not `29`).

The round also found the defect class the gate **cannot** see, and fixed it anyway:
`core/Audio/SpatialMonitor.js` cited three call sites as `(:3080)`, `(:3113)`, `(:1791)`, which are
`Map.cpp:3080`, `Map.cpp:3113` and `GUI/GameControl.cpp:1791`. They are correct, they are not flagged
by any guard (no file name in the run, no oracle candidate), and they cannot be checked by anyone.
Naming them is the only fix, and it is the reason the total span count itself moved (6 726 → 6 723)
rather than only the suspect count (103 → **89**).

## 2026-12-08 — the tick loop's cites were one line early, and it mattered (r2168)

Sixth family of the bare-cite sweep: three core modules, 24 spans. The important one is
`core/Interface.js`, because its cites are not decoration — they are the argument.

`Interface::Main` keeps `time` across iterations and refreshes it _after_ the timer sweep. The port's
comment says exactly that, cites `:1024` for the seed and `:1052`/"`:1029–1039`" for the refresh and
the sweep (S1-18 in the parity audit, r1740) — and the refresh is at `:1053`, the sweep at
`1031–1038`. Every downstream number was one line early too (`oneTick` `:1055`, `GameLoop()` `:1058`,
`AdvanceTime` `:1061`, `lastGameUpdate = time` `:1062`). So the comment that justifies the tick gate
was pointing a reader at the wrong side of the line it argues about. The same file also had
`InitAudio`'s spatial-monitor store (`:1146` → `1149`), the resource-data log (`:1126` → `1129`) and
`worldmap = std::move(new_worldmap)` (`:2650` → `2648`).

`core/BucketPriorityQueue.js` was the mechanical case: the header's field block six lines early
(`bucketHead` `303`→`301`, `occupancy` `310`→`309`, the chunk vectors `286`/`287`/`291`/`292` →
`290`/`291`/`293`/`294`, `dirtyLo` `307`→`305`, `minBucket` `312`→`311`) and `Clear()` four lines early.
`GUIScripts/pst/GUIJRNL.js` was **half right**: the quest page's cites were correct and the beast page
drifted by sixteen lines (`desc0` `284`→`268`, `imageKnown` `286`→`271`, the whole
`PopulateBeastsList` block `302–309`→`288–294`, `beastcount` `317`→`300`), which is why each file was
re-read whole instead of patched where the guard pointed. Ratchet 89 → **76**.

## 2026-12-08 — the guard was wrong about four of its own rows (r2169)

`Scriptable/Actor.js` was the next family, and it produced two real findings — the `hitby` trigger is
`Actor.cpp:4501`, not `4502`, and `InternalFlags |= IF_ACTIVE` is `:4539`, not `4538` — plus four
false ones that were the gate's fault, which is the more important half.

`BARE` matched `\d{1,4}`. `Actor.cpp` is 11 904 lines, so `(:11494–11497)` was read as the span
`:1149` followed by a stray `4`: the range was **never checked**, and a cite into any file past 9 999
lines was silently verified against a four-digit truncation of itself. Two "blank `:1149`" rows were
that artefact. Separately, `fmt::format("0x{:4X}", …)` contains `:4X`, which matched as the cite `:4`
— so a comment quoting a printf/fmt string was scored as a citation into line 4 of whatever file the
module happened to name.

Both are fixed in the parser (five digits, plus a `(?![A-Za-z0-9])` boundary so a format spec cannot
pass) and pinned by two new cases. The consequences are visible in the numbers: seven of the 6 723
"spans" never were cites (6 716 now), and the suspect count drops with them.

The lesson is the one this sweep keeps re-learning: an instrument that mis-parses its population
produces work orders as confidently as it produces findings, and the only defence is to read the
parser when a row looks odd instead of patching the row. Four rows here pointed at the tool, not the
port.

## 2026-12-08 — `boot.js`'s "noise" was the defect (r2170)

Earlier rounds filed `boot.js`'s seventeen suspects under _attribution noise_ — the guard could not
tell which file their bare spans meant, so they were left alone while cleaner families were fixed.
That was the wrong call, and this round says why: a bare `:NNNN` whose file is **never named anywhere
in the module** cannot be resolved by a guard and cannot be followed by a reader. The noise _is_ the
defect.

Naming all seventeen turned up seven wrong cites — `LoadEncoding`'s EE branch (`1608–1612` →
`1609–1613`), `GetDictionary` (`2012–2015` → `2010–2013`), `GetAudioDrv` (`1316–1319` → `1319–1322`),
`GetResRefFrom2DA` (`:2628` → `Interface.cpp:4108`), `GetAudioPlayback().Play` (`:498` → `1329`),
`GameGetFirstSelectedPC` (`5603–5613` → `GUIScript.cpp:5940`) and the "GemRB.cfg has priority" note
(`:2338` → `2341–2345`). Two more were not oracle cites at all but **port-self references**
(`Actor.js:11309`, `Interface.js:4403`) — a bare span may point at the port, which is exactly why
nothing could resolve it, and the fix is to write the file name so the two kinds are distinguishable.
Two others repeated the `:1052` tick-sample error r2168 corrected in `Interface.js` (`Interface.cpp:1053`,
with `1060` → `1062` beside it), and `TooltipFontResRef` had a declaration and an assignment
(`Interface.h:317` / `Interface.cpp:1519`) written as one range.

Ratchet 68 → **52**; the span total also drops (6 716 → 6 699) because seventeen bare spans became
checkable named ones.

## 2026-12-08 — the iwd2 spell pages: right head, drifted tail (r2171)

The bare-cite sweep reached `GUIScripts/iwd2/Spells.js` (13 spans), `GUISPL.js` (3) and `Feats.js` (2).
`Spells.py` is the sharpest example of the family pattern the sweep keeps meeting: the port tracks the
oracle line for line down to `:34`, then slides two lines, inverting sign partway through one function
(`SetNextScript("CharGen7")` cited `61`, really `58`; the `GetPlayerStat` level read cited `70`, really
`68`) — both are drift against a revision whose comment block was shorter, so the head of each span is
right and a spot check cannot see the tail. All twenty spans were re-derived from the `def` bodies, the
two header ranges recomputed from the `def` lines, eight rows flagged (DOC-18), and the gate ratcheted
52 → 44. The backlog is now 28 files of one or two rows each; they stay in the sweep in that order after
`core/GUI/GameControl.js`, which belongs to the other session's branch work and is left untouched.

## 2026-12-08 — the pst GUI pages: one file rebuilt, one header, one survivor (r2172)

The bare-cite sweep reached the pst GUI scripts. `pst/Maze.js` was off on every one of its 161 spans,
by one to three lines, with the offset changing inside single functions — `LoadMazeFrom2da` starts one
line early and ends three early, `CreateMaze` starts right, ends two short and drifts by two in the
middle (`dims = 4` cited `200`, really `202`) — so instead of patching the two flagged rows the whole
cite set was re-derived from `Maze.py` (445 lines) in one pass: 158 spans corrected, and the
`maze_defs.py:37/:38` header kept as the one part that was already right. `pst/NewLife.js` is the
inverse case: its body matched the oracle line for line and only the header had gone stale
(`:354–412` past a 380-line file, an Accept range that stopped before `EnterGame`, and a
`str.format` note pointing at a comparison and a blank line instead of the six description formats).
`pst/FloatMenuWindow.js` gave the sweep its third face of the guard's blind spot: `16–21` resolves, is
not blank, and describes the control ids while actually landing on the import list (`28–41`). Ratchet
44 → 39 (DOC-19).

## 2026-12-08 — five iwd2 chargen pages, and a pointer file whose pointer was unreadable (r2173)

The sweep moved to IWD2's character generation. Two of the five files, `CharGen5.js` and `CharGen7.js`,
are nothing but a line saying the next page consumes their GUI variable — and that line cited the page
as a **bare** `CharGen9.NextPress :183` / `:201`, which the guard resolved against the 11-line
`CharGen5.py` itself, so the span overran and the reader was sent to the wrong file. Both now name
`CharGen9.py:181` and `CharGen9.py:197`. `CharGen3.py` (18 lines) had been given a phantom first line —
cited `9–19` with every body cite one late. `Name.py` matches to `:16` and then falls one behind for
the whole control-wiring block, and its globals are `9–11` for a cited `10–12` whose last line is blank.
`SPPartyFormation.py` carried four stale pointers. The pass also found `CharGen9.js` and
`CharOverview.js` drifting one to five lines across whole blocks; both are queued as their own rounds
rather than half-fixed (DOC-20), and the ratchet drops 39 → 34.

## 2026-12-08 — CharGen9: one flagged row, 65 wrong spans (r2174)

The guard flagged a single blank landing in `iwd2/CharGen9.js` (`:190`). Re-reading the file against
`CharGen9.py` (230 lines) found the drift throughout: the globals cited `15–19` for `16–20`, `OnLoad`
`21–28` for `22–27`, `SetRaceAbilities` `30–42` for `29–43`, the four bio functions one early each,
`BioPress`'s five control blocks three early and `NextPress`'s starting-gold block **five** early
(`dice` `:190` for `185`, `Roll` `:200` for `195`), with the reputation block three early and the tail
two. 65 spans were corrected and the file now resolves completely. The rule the sweep draws from this
(and writes into the audit report): a clean guard row means only "nothing landed on a blank line" —
it never means the numbers are right, and only a content re-read settles a file. Ratchet 34 → 33
(DOC-21).

## 2026-12-08 — CharOverview: the shared frame behind every chargen page (r2175)

`iwd2/CharOverview.js` had one guard suspect (a blank landing at `:134`) and 41 spans to correct. It
matters more than its row count because every other chargen page calls it, so its one-to-three-line
drift was inherited by all of them: the description half of `UpdateOverview` ran one line early
throughout, the class block three early (`:161–165` for `166–169`), the ability block three early
(`:174–182` for `177–186`) and the skills/feats block three early at both ends (`:185–248` for
`188–252`). Its globals were cited `18–28`, a range that starts inside the **import list** — the state
is `22–28` — and the three field comments at the file's tail pointed at `import IDLUCommon`, the
`GUIDefines` import and `from ie_stats` while describing the frame window, the text pane and the
persistent-button table. That is the resolves-but-wrong class first recorded for `FloatMenuWindow.js`,
and the second time it has hidden a whole block from the guard. The tail drifted the other way:
`StartOver`'s buttons two late, `CancelPress`'s `CreatePlayer` `:265` for `266`, `import CharGen9`
`:258` for `259`. Ratchet 33 → 32 (DOC-22).

## 2026-12-08 — wave 17 closes: the readiness figures now carry the audit's debt

Six auditors re-verified the tree against the oracle (report:
`audit-parity-wave17-2026-12-08.md`, six slice files, 52 rows in `found-issues.md`). The verdict is
the one wave 16 reached one layer out — the machinery is complete, the wiring and the record are not —
so this entry records what that does to the **status numbers**, not the findings themselves.

`port-status.md` had two overclaims, both now computed instead of asserted:

- **`verified` was read as "faithful".** It means "a named test exists", and 13 open P2 divergences
  live in code carrying the marker. The report now parses `found-issues.md` and prints the open rows
  in _At a glance_ (`59 rows — 0 P0 · 0 P1 · 13 P2 · 42 P3`), a new _Open verification findings_
  section right above _Where everything lives_, and a third gap in the verification paragraph that
  says the proven figure is an upper bound. The generator imports the ledger parser from
  `scripts/check-found-issues.mjs` rather than growing a second one.
- **A `removed` entry was reported as a broken target.** `port-status` checked every path token in
  every `entries` target, including the r1629 area-census row whose target cell is the prose that
  explains the deletion — so the single source of truth carried a permanent "missing target" warning.
  `removed` rows are now skipped (they exist to record a deletion).

The ledger's own claim was corrected where a P2 disproved it: `core/MoviePlayer.cpp` (the host never
runs the ported law, W17-S1-01), `core/Streams/FileCache.cpp` (W17-S1-03), `plugins/AREImporter/AREImporter.cpp`
(the IWD2 alt-point write-back, W17-S2-01) and `core/Spell.cpp` (the spellfocus/spldurat seams,
W17-S4-02) drop from `verified` back to `ported`, each with the row in its `notes`; `port:files`
regenerates their "Readiness:" headers from that status. `plugins/GUIScript/GUIScript.cpp` keeps
`done` on purpose — its kind is `replaced` (the Python GUI is replaced, not ported), so its status is
a disposition, not a verification claim; the P2 in its JS counterpart rides the queue instead. The
pending queue grows from 11 to **19** contracts: eight P2 items, one per fixable family
(`wave17-default-ticks`, `-efftext-feedback`, `-effectref-names`, `-python-bridge-bags`,
`-guiscript-stale-refusals`, `-spell-focus-duration`, `-iwd2-altpoint`, `-movie-host`). The structural
coverage figure does **not** move (93.7%): the audit found no missing file, method or registry entry,
so nothing became structurally unported — what changed is what may be called faithful.

Two instruments changed with it. The ledger guard (`scripts/check-found-issues.mjs`) only recognised
`^[A-Z]{2,4}-\d+$`, so all 45 wave-16 and 52 wave-17 rows were invisible to it — a row could carry
any status, including a contradiction, and the count never moved; wave ids are parsed now and pinned
by a test that builds a self-contradicting wave row. And `Actor.checkOnDeath`'s marker drops out of
the tier population entirely (968 verified / 1 reviewed): its r1553 pin never covered the
`${scriptName}_DEAD` limb upstream guards at `Actor.cpp:5867–5876` (W17-S3-01), and neither "verified"
nor "reviewed against upstream" is true of a body an audit has just disproved. The ratchet baseline
(`docs/engine/verification-baseline.json`) is lowered deliberately with it — the only sanctioned way
to move it down — and `check-test-pins`/`verify-status --strict` stay green on the new numbers.

## 2026-12-08 — wave 17's first fix round: a table nobody passed, a value nobody read, four names nobody defined

Six of the thirteen open P2 rows were silent — no log, no failing test, no stale cite, and every
generated percentage called the subsystem verified. They share one shape: a correct mechanism whose
supplier was missing in a way nothing checks.

`Globals::Init` (EffectQueue.cpp:65–123) loads `efftext` itself and stamps each bound opcode's Strref
from it. The port implemented that half exactly — `OpcodeRegistry.init` takes the table,
`lookupEffText` scans the rows — and boot called `init(effectsIds, { hasFeature })`. So every
EffectDesc kept `ieStrRef.INVALID` from `makeEffectDesc`, `applyEffect`'s feedback limb
(EffectQueue.js:1247) hit `DisplayMessage.cpp:345`'s INVALID early-return, and the "effect applied"
line never printed for any opcode on any game. boot now passes `gameData.loadTable("efftext", true)`
— the oracle's own `gamedata->LoadTable` — and logs a marked warning when the file is absent, where
upstream is silent. Against real BG2:EE the five live rows resolve: 13 → 14026 "Death", 25 → 14017
"Poison", 39 → 20438 "Unconscious", 68 → 14065 "Unsummoned", 134 → 14127 "Petrification".

The tick seam was a type mismatch rather than a missing link. boot supplies
`defaultTicksPerSec: timeStruct.defaultTicksPerSec` — the **number** 15, as `core->Time` holds it —
and ten handler sites in the two opcode plugins called it as a function. With the real builder ctx
`convertTiming`, `Overlay` and `AreaEffect` threw `TypeError`, and `EffectQueue.applyEffect` has no
try/catch, so a PST Overlay effect took the whole apply down. Upstream reads the field as a value
everywhere (PSTOpcodes.cpp:738, IWDOpcodes.cpp:2447), so the sites read it and the two plugin fallback
ctxs carry the number. **The pins were part of the bug**: `batch57-pstopcodes.test.js:342` and
`batch58-iwdopcodes.test.js:775,791` supplied `() => 15`, a fixture that agreed with the code instead
of with boot — the same lesson as effectqueue.test.js:372, which had already recorded that this seam
is a number. They now supply `15`.

Four effect-reference **strings** resolved to `-2`: PST's `fx_overlay` asked for
`"ArmorClassModifier"` where the oracle's ref is `"ACVsDamageTypeModifier"` (PSTOpcodes.cpp:688) at
five sites — four PST shield spells lost their AC limb and logged an ERROR per cast — IWD2
`LichTouch` asked for `"HoldCreature"` for `"State:Hold"` (:299), simulacrum for `"LevelDrain"` for
`"LevelDrainModifier"` (FXOpcodes.cpp:826) and the DisplayString guard for
`"Protection:DisplayString"` for `"Protection:String"` (:830). A name is not a cite: the registry's
375 rows are the only vocabulary, so `wave17-effectrefs.test.js` diffs every literal this tree hands
to `resolveEffect`/`createEffect`/`createEffectCopy`/`applyEffectCopy` against them (76 distinct
names, 0 unresolved) and that sweep is the gate the wave asked for.

Pins: `wave17-efftext-wiring.test.js` (6 cases — the row scan, the `#12` commented-row quirk that
`valid_signednumber` rejects, the no-table control, and the real-EE boot),
`wave17-default-ticks.test.js` (Overlay's pain-mirror/guardian-mantle arms bake exactly `25 × 15` and
`75 × 15` ticks, AreaEffect stops throwing, plus a static guard against `defaultTicksPerSec(`), and
`wave17-effectrefs.test.js` (the sweep, the four corrected spellings, and the shield arm's copied
names). The six rows move to `found-issues-archive.md` and the three `wave17-*` contracts are
retired — the queue is 16 items, the ledger 53 open rows.

## 2026-12-08 — wave 17, second fix round: five refusals of ported code, and the four pages that could not open

The wave-17 script-layer auditor's sharpest finding was not a missing port. Five functions logged
"not ported yet" and returned while the module they named sat in the same directory, ported: the
IWD2 racial-enemy picker (`iwd2/Enemy.py`, 289 lines), PST's record sheet (`pst/GUIREC.py`, 1 708
lines — its `openRecordsWindow` was even _imported_ by the refusing file and never called),
`IDLUCommon.Levels`, `CharOverview.PositionCharGenWin` and `GUISPL.OpenSpellBookSpellInfoWindow`.
A refusal is worse than a missing branch: "not ported yet" reads as a deliberate gap, so nothing
downstream treats the step as broken and no generated percentage notices. Every one is now wired,
and their old pins — which asserted the refusal — are re-pinned to assert the target
(`r1987-iwd2-kit.test.js`, `r2037-pst-floatmenu.test.js`).

`LUNextPress` (`iwd2/GUIREC.js`) and `DoSingleAction` (`pst/FloatMenuWindow.js`) call the ported
functions; `_SetupLevels` reads `IDLUCommon.LEVELS`, the eleven per-class level stats in classes.2da
order, instead of the BG2 triple (`LUCommon.py:160–162`); the IWD2 appearance arm calls the IWD2
frame positioner (`GUIPortraitCommon.py:80–82`); the IWD2 spell right-click builds upstream's faked
`ActionBar` button and opens `GUISPL:3` (`ActionsWindow.py:1192–1199`). One thing the auditor listed
turned out **not** to be needed: nothing dispatches `Enemy` through
`core->GetGUIScriptEngine()->RunFunction` — upstream reaches it with a Python `import` at
`GUIREC.py:1429`, which is a static import here — so the module table is not where this belonged.

Fixing the records press exposed the round's real bug, and the reason two "ported" PST pages were
unreachable in the first place. `GUICommonWindows.CreateTopWinLoader` returns a _closure_
(`GUICommonWindows.py:176–229`): every `Open*Window = CreateTopWinLoader(...)` binding upstream
creates **is** that closure, so calling `OpenRecordsWindow()` builds and shows the page. Forty-two of
the port's forty-five call sites end in `)(button)`; PST's four did not, so `OpenRecordsWindow()` and
`OpenOptionsWindow()` answered a function object, the caller discarded it, and the record sheet and
options page could never open — silently, because nothing threw. All four now invoke the loader with
upstream's optional button, and the census that reads the tree with a paren matcher is the guard
(`census: every CreateTopWinLoader call site invokes the closure it is handed`, mutation-checked by
reverting one `)(btn)`).

`profsColumnOf` (`LUProfsSelection.js`) had the same "right answer, wrong gate" shape: upstream loads
`clasweap.2da` for IWD1/BG1 only and then uses the class's **row ordinal** as the weapprof column
(`LUProfsSelection.py:167–173,231–232`). The port gated on the table _existing in the game data_, so
a BG2:EE install carrying one took the pre-IWD2 branch and a kitted PC lost its kit proficiency
column. The gate is now the game check, the column is the row, and `profsColumnOf` is exported so the
five-case pin can name both games and the no-table fallback.

Two censuses ride along in `wave17-stale-refusals.test.js`: the loader-invocation shape, and a
shrink-only allowlist of the eight `not ported` strings left in `GUIScripts/**` — every one names a
target that genuinely has no port (BG1/IWD1's chargen heritage and one service seam). A new refusal
fails the test; so does deleting one of the eight without removing its allowlist row.

Rows moved to `found-issues-archive.md`: S6-02, S6-11, S6-12, S6-13, S6-14, S6-15 and the new
S6-20 (the PST loaders). The `wave17-guiscript-stale-refusals` contract is retired — the queue is 15
items (1 P0 · 3 P1 · 6 P2 · 5 P3), the ledger 47 open rows.

## 2026-12-08 — wave 17, third fix round: the PST maze's Python table calls

`GW_Maze.py`'s authored path (`LoadMazeFrom2da`) is the only consumer of `easymaze.2da`, and the port
had written it against **Python's** table API: `GetValue`/`GetRowCount`/`GetRowName` on a
`core/Table.js` instance, whose methods carry the C++ spellings (`queryField*`, `getRowCount`,
`getRowName`). A `TypeError`, not a silent miss: `EF_CREATEMAZE` → `Maze.CreateMaze` takes that branch
whenever `EnginInMaze` is set (Interface.cpp:783–786), so a table-driven maze could never load. The
whole-tree sweep the auditor asked for found the file alone.

One cell needed the oracle to read right. `GetValue (-1, -1)` is not an error: `TableMgr::index_t` is
unsigned, so -1 fails `QueryField`'s bounds test and the call answers the 2DA's **DEFAULT** cell
(2DAImporter.cpp:102–108), which GUIScript's binding returns as a number when it parses
(GUIScript.cpp:639–677). `easymaze` keeps the maze dimension there, so `queryFieldSigned(-1, -1)` is
the size, and the row reads are `queryFieldSigned(rowName, col)` — the numeric arm of the same binding.
`wave17-maze-table-api.test.js` drives an easymaze-shaped table through the real `core/Table` and pins
the setup call, the twelve cell writes, the trap census (a `TRAPTYPE` of -1 does not count, 0 does) and
the special-room block; a source guard keeps the Python spellings out.

Ledger: 46 open rows, archive 350 (312 fixed). No contract retires — `wave17-maze`'s siblings (the
bridge bags, `spellfocus`/`spldurat`, IWD2's `altPoint`, the movie host) are still open.

## 2026-12-08 — wave 17, fourth fix round: the SpellTables statics

`Spell::GetEffectBlock` reads three things from `SpellTables::Get()` (Spell.cpp:28–68): the `splfocus`
matrix that turns a spell-school stat into a save bonus (:163–182), the PST state-flags latch that
enables `AdjustPSTDurations` (:140–160), and the `spldurat` row that override reads. The port had
modelled all three as **injected services** — the faithful shape for a platform-free engine — but no
call site supplied `spellfocus` or `spldurat`, and the per-actor bag the casting path spreads had no
`pstflags` either. So the PST duration/onset override and IWD2's spell-school save bonus were
unreachable, each silently behind a `?? false` / `[]` default, while the record called `Spell.cpp`
verified. That is the "DEAD seam" family again, one layer deeper than the efftext row: there the table
was never passed, here the _derived_ statics were never built.

`buildSpellTables` (core/Spell.js) is the C++ constructor: the `Damage` EffectRef, the
`PST_STATE_FLAGS` feature, and the `splfocus` matrix built once from `gamedata->LoadTable("splfocus",
true)`; `spldurat` stays a per-call row lookup, exactly where upstream loads it. Both loads are
upstream's _silent_ variant, so their misses log at debug level rather than warning on every BG2:EE
boot (which has no such tables) — rule 12 kept, without a new line in the known-log census.

boot builds it once right after `GameData` and spreads the three seams into `fxServices` (the bag the
projectile and opcode callers spread), `actorServices` (the cfb path's `this.services`) and the
opcode-plugin ctx key list (so the two IWD2 handlers' own default bag carries them too).

The pin found a second, smaller divergence in the same function: `addSpellFocusBonus` switched on
`caster.Modified[stat]`, and a sparse stand-in read `undefined`, which falls into upstream's `default`
arm (val2) instead of `case 0` (nothing). `Modified` is a stat-indexed array in C++, so the read is now
`?? 0`; `spell.test.js` had pinned the wrong reading and now pins all three arms. **The pins were part
of the bug** for the third round running.

Contract `wave17-spell-focus-duration` retired — queue 15 → 14 (1 P0 · 3 P1 · 5 P2 · 5 P3); ledger 45
open rows, archive 351 (313 fixed).

## 2026-12-08 — wave 17, fifth fix round: one bag for the scripts' `GemRB` and a binding's `gs`

GUIScript.cpp installs its method table on the very object it hands the scripts, so upstream's `gs`
and the scripts' `GemRB` are one dictionary: `GemRB.UseItem` reads `gs->gameControl`
(GUIScript.cpp:11194–11279) and calls straight through it. The port had split the `core`/`displaymsg`
seams across two objects — `guiScriptSvc()` for the scripts, `guiScript` for the plugin's module
services — and the facade was missing seven of them (`gameControl`, `itemTypes`, `generateAction`,
`setCurrentContainer`, `getPlt`, `getPalette256`, `getTranslucentShadows`). `svc.UseItem(...)` from
`InventoryCommon.js`'s quick-item press therefore threw `Cannot read properties of undefined` on a
default BG2 path. The 278-name surface census could not see it: the _names_ are all installed, and only
the bag they read from was incomplete — a census of names cannot prove a bag is whole.

boot now builds one `scriptCoreSeams` object and spreads it into both bags, and `guiScript`'s
duplicate copies are deleted, so there is one canonical home per seam. The pin is a real-BG2:EE boot
(`wave17-guiscript-bag.test.js`): the seven types on the facade, `gs.gameControl.setupItemUse` and
`tryToCast` — the exact dereference that threw — and the upstream (non-camel) binding names.

Contract `wave17-python-bridge-bags` retired — queue 14 → 13 (1 P0 · 3 P1 · 4 P2 · 5 P3); ledger 44
open rows, archive 352 (314 fixed). Remaining P2s: the movie host (rule-13 decision to delete the
`<video>` stand-in) and IWD2's `AlternatePoint` write-back.

## 2026-12-08 — wave 17, sixth fix round: the IWD2 `AlternatePoint` goes back out

`GetInfoPoint` reads the IWD2 info-point tail's two `AlternatePoint` dwords only for games that set
`IWD2_SCRIPTNAME` (AREImporter.cpp:592–600) and `PutInfoPoint` writes them under the same check
(:2150–2153: two dwords and 28 reserved bytes, where every other game writes a 36-byte fill). The
port had both halves of the _format_ — the reader decoded it into the record and `InfoPoint.fromARE`
stored it on the actor — and neither half of the _wire_: `exportArea`'s record dropped `ip.AltPoint`,
and nothing ever set the writer's `hasIwd2Scriptname`, so an IWD2 area change or save wrote `0,0` over
every info point's alternate target. That is the same shape as the efftext row: the mechanism is
faithful and the supplier is missing, so nothing fails loudly.

Both halves are wired now — the record carries `altPoint: point(ip.AltPoint)` and the area carries
`hasIwd2Scriptname: hasFeature(GFFlags.IWD2_SCRIPTNAME)`, the exact feature the reader already used to
decide where the two dwords sit. The pin drives the file format rather than the record shape: one info
point through `serializeAre` and `parseAre` round-trips `{x:7,y:9}` on the IWD2 layout, and the other
layout's 36-byte fill reads no alt point at all.

Contract `wave17-iwd2-altpoint` retired — queue 13 → 12 (1 P0 · 3 P1 · 3 P2 · 5 P3); ledger 43 open
rows, archive 353 (315 fixed). The last open wave-17 P2 is the host movie leak (S1-01), which is a
rule-13 decision plus host work rather than an engine seam.

## 2026-12-08 — wave 17, seventh fix round: `PlayingMovie()` answers with the playing movie

`Interface::PlayingMovie` is `moviePlayer->IsPlaying()` (Interface.cpp:4278–4282) over the
`Interface.h:358` member, and the SDL driver's cutscene gate reads it through
`core->GetMoviePlayer()` (SDLVideo.cpp:135) to let the skip key through while a movie runs.
The port had the whole law — `MoviePlayer`'s state machine, `MoviePlayerControls`,
`IESubtitles` — and **no member and no supplier**: the web host answered
`getMoviePlayer: () => null` while installing its own `<video>` element, so `PlayingMovie()` was
false for the entire movie and `blocksEvents` swallowed every key. Two implementations, the
engine's invisible (rule 13).

Three parts, all now on the engine's own path:

1. **The member.** `core/Interface.js` carries `currentMoviePlayer` again (:3889) with
   `getMoviePlayer()` / `isPlayingMovie()` (:3892/:3897), set before `play()` and cleared when
   the sync value, the promise or the error path settles (:4035–4046). `boot` re-exports both
   (:7797–7798) and the host answers with them (`apps/game/main.js:1242`) instead of `null`.
2. **The player is the ported class.** The browser's decoder is the `<video>` element — the
   codec seam, libVLC's counterpart, exactly as `VLCPlayer` models libvlc as a platform backend
   — so `BrowserMoviePlayer extends MoviePlayer` (`platform-web/src/video.js:95`) rather than a
   bare `{ play }`. Inherited: `isPlaying` across playback (MoviePlayer.cpp:68),
   `isPlayingNow()` (:36–39), `SetSubtitles`/`EnableSubtitles`; `Stop()` (:96–101, used by
   `Interface::StopMovie` :1994) aborts the element and still counts as a played movie (:2244).
3. **The controls law is on the element's events**: `'s'` toggles subtitles, any other key or a
   press on the picture stops the movie (MoviePlayer.cpp:128–141, MoviePlayer.h:116–120) — the
   host's old Escape-only listener was a stand-in for exactly this.

Recorded deviation, not claimed: subtitle **rasterisation** still has no web path (the base class
draws through the video seam's pushed buffers; the element paints its own pixels), so `'s'`
toggles state that no web painter reads yet. `decisions.md` records it here instead of the pin
pretending otherwise.

Contract `wave17-movie-host` retired — queue 12 → 11 (1 P0 · 3 P1 · 2 P2 · 5 P3); ledger 42 open
rows, archive 354 (316 fixed). No `wave17-*` contract remains, and the last open wave-17 P2 is
closed: 35 P3 rows are the tail.

## 2026-12-08 — the oracle's own suite is opt-in and narrow; its maintenance model is recorded, not inherited

The round's question was whether GemRB ships unit tests, and behind it whether upstream's
tests can carry any of our verification weight. They cannot — and the dig is written down so it
is not repeated (rule 10): [`gemrb-test-suite-audit.md`](audits/gemrb-test-suite-audit.md).

What the checkout actually says. `USE_TESTS` is `OFF` by default (`CMakeLists.txt:64`), so a
default build compiles none of it; `CMakeLists.txt:122–128` finds GoogleTest and enables CTest
only when a builder opts in, and CONTRIBUTING.md:152 states the consequence in their own words.
The suite is 20 files / 7,430 lines / 233 case declarations (164 `TEST`, 31 `TEST_F`,
38 `TEST_P`) against 172,471 lines of `core` + `plugins` — pathfinding, strings, the VFS, five
importers, the bucket queue, palettes and one audio ring buffer. `Actor`, combat,
`FXOpcodes`, `GameScript`, `WindowManager`, controls and fonts have nothing. Every test file
carries a 2023–2026 copyright year while 174 of 308 `core` files still carry 2003: the suite is
a late retrofit, not what carried the project. Two rough edges worth remembering before
trusting a green run: `Test_SaveGame.cpp:6` compiles itself out on Apple/Windows and OpenGL
builds under a `// FIXME`, and the genuinely valuable piece — `LiveGameFixture.h`, a headless
`Interface` on the demo — is used by one test file.

What carried it instead, recorded with the respect it deserves: the original games in the
hands of players who know them. CONTRIBUTING.md:37 makes "_try playing a game with GemRB and
make note of any bugs_" the first suggested task, and :78 names the method — "_power users
tested features in great detail, comparing the original with GemRB behaviour_". Around that:
47 plugin seams so a format change cannot break a sibling, `unhardcoded/` + 2DA tables so many
rule fixes are data edits, user-editable and hot-reloadable GUIScripts/BCS, warnings-as-errors
(`CMakeLists.txt:66`) with `SANITIZE` (`:56`) and valgrind helpers, a "each commit should
compile and run" ladder (:170), 382 open `FIXME`/`TODO`/`XXX` markers as the to-do list, and a
CI whose real end-to-end step boots `gemrb/tests/minimal` under `GameType=test` — whose
`GUIScripts/test/Start.py` `OnLoad()` is `GemRB.Quit()`.

The decision this round is documentation, not policy. Rule 8 already says the pin is ours;
what was missing was the _why_, in a form later rounds cannot re-litigate.

1. **`docs/engine/gemrb-test-suite-audit.md`** — the audit: coverage table, wiring, file dates,
   the maintenance mechanisms with cites, the costs stated without blame, and a reproduce block.
2. **`reference-sources.md`** gains the operative line: a green upstream test says nothing about
   the ported JavaScript; only a pin of our own does.
3. **README** gains the preservation argument the finding makes — _why not just keep the C++
   alive?_ — because the model depends on a pool of players that cannot be inherited by a new
   engine, and the safety net therefore has to be part of the artifact.

Recorded position, for the tone as much as the content: this is not a finding against GemRB's
maintainers, who built 172k lines of working engine on volunteer time and no budget, and whose
suite is a substantial late addition on top of it. Their model was _right_ for a project whose
oracle is a game the players already own and can compare frame by frame. It simply does not
transfer: we inherit the C++ and its bug surface, not the crowd that found those bugs, so the
net has to be constructed deliberately (2,321 test files, the memory guard, the mechanical
checkers). Recording this is how the next contributor understands why this repo is test-heavy
and why a green upstream run is not evidence of anything here.

The argument the README leads with is the owner's framing, and the reason the tone matters:
preservation here means the game must be maintainable by people who cannot be assumed to read
172k lines of C++ — the cohort that can is small, aging and shrinking, and it will not be the
cohort around in 2045. When the last developer who knows how the Infinity Engine is _supposed_
to feel has moved on, the pins are what remember the law on their behalf. That is the whole
case for "rewrite in modern tech": not speed, not elegance, but a successor who can change one
behaviour, run `npm test`, and learn in seconds whether anything else moved.

The owner sharpened the argument once more, and it belongs here because it changes the scheduling
of the whole port: **the oracle expires too.** Tier 1 — the original executables on the hardware
and OSes of 2000, in front of someone who remembers how the game felt — loses a leg at a time:
32-bit support, period GPUs and software renderers, then the people. GemRB is a derived reading of
it, and a re-release cannot settle a classic-vs-EE disagreement. So the questions only tier 1 can
answer are a **depleting budget**, and the capture duty is now written down operationally in
`reference-sources.md` ("The oracle is a depleting asset"): a settled question becomes a pin
literal plus a spec line in the same session, the observed value outranks the derived formula
where they differ, and the record says which tier it came from. The audit doc carries the
three-tier table, and the honest note that this checkout can consult tier 1 not at all: it holds a
real BG2:EE install (a re-release, which cannot settle a classic question) and the GPL demo, so
our real-data contact is EE files through our own engine plus the demo.

Also corrected while there: `reference-sources.md` still pointed at `packages/core/test/`,
deleted with `@grb/core` — now `packages/engine/test/`.

## 2026-12-08 — wave 17, eighth fix round: the save gate, the cache path, a bounded TLK memo

Three P3 rows with one shape: the upstream mechanism is ported, and the value that makes it run
never arrives.

1. **`WriteGame`'s size gate** (W17-S1-02). Upstream sizes the GAM through the importer
   (`GetStoredFileSize`, GAMImporter.cpp:568–677) _before_ creating the stream and refuses a
   non-positive answer (Interface.cpp:3821–3827, :3838–3841). The port asked
   `services.getStoredFileSize?.(game) ?? 1` — no caller supplied it, and the `1` made the gate
   unreachable — and it created the stream first, so a refusal left an empty `.gam` behind. The
   gate now runs first; `gamStoredFileSize` (GAMImporter.js) is the canonical importer answer
   (“the bytes `putGame` would write, or -1 for a layout the writer does not emit”), so the seam
   only exists for an injected importer.
2. **`CachePath`** (W17-S1-03). `path_t CachePath = "./Cache2"` (InterfaceConfig.h:48), read from
   the config (Interface.cpp:281); the port hard-coded `"Cache"` in `FileCache.js`, so neither
   upstream's default nor a host's value reached an entry. It is now an `export let` +
   `setCachePath()` fed from `config.CachePath` in boot; an empty value is refused and logged
   rather than writing entries under a bare separator.
3. **The `dialog.tlk` memo** (W17-S1-05, rule 21). Four unbounded `Map`s keyed by a
   caller-supplied strref, while the same file bounds its resource memos at 512. Upstream caches
   nothing (TLKImporter.cpp:381–447), so the memo is ours to bound: 4096 entries per map, oldest
   evicted and re-read on its next use, with `cacheSizes()` exposing the sizes so the bound is
   pin-able.

Tests: `gam-write.test.js` grew the two refusal shapes and the size-is-the-written-bytes pin;
`area-swapout.test.js` pins `CachePath`'s default/host value/empty refusal; the new
`wave17-tlk-memo-bound.test.js` pins the eviction and the re-read. The cache prefix change rippled
through every test that had hard-coded `"Cache/…"` — those now use the `CachePath` binding, which
is what a test should pin.

Ledger 39 open rows, archive 357 (319 fixed); 32 wave-17 rows are still open, all P3.

## 2026-12-08 — wave 17, ninth fix round: a drag that is not a drop, a detach upstream never had

- **W17-S5-03 (closeWindow).** `WindowManager::CloseWindow` nulls `trackingWin` and nothing else
  (WindowManager.cpp:281–283). The port routed that through its lost-capture helper
  (`cancelPointerTracking` → `Window.#endDrag` → `DragOp.dispose`), so `CompleteDragOperation` —
  a drop — ran when a window closed mid-drag. `closeWindow` now assigns `trackingWin = null`
  exactly like upstream; the helper stays as the host lost-capture addition it was written as.
- **W17-S5-04 (SetScrollbar).** Upstream dereferences the bar on its first line
  (TextArea.cpp:652–654) and models no detach. The port had an early return, a previous-area
  detach (`setScrollbar(null)` recursion over its own back-pointer) and a callback into the
  previous bar. All three are gone; a null bar is a logged refusal (rule 12) and the template
  restore is `SetVScroll(null)`'s sole property (ScrollView.cpp:111–146), which is where the pin
  now points. The `ScrollBar.textarea` back-pointer stays as a reference only — nothing acts on
  it — because the real-data pins read the area↔bar link through it.
- **W17-S6-05 (restParty cite).** The comment had regressed to a self-overlapping `5566–5570,
5565–5570` that named neither `RestParty` (:5520–5527) nor `RestPartyEx` (:5529–5537); it now
  cites all three functions it ports.

Ledger 36 open rows, archive 360 (322 fixed); 29 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, tenth fix round: the invented deadline, two cites, one window id

- **W17-S6-04 (`displaystringwait`).** Upstream's second tick compares `GameTime` against
  `int2Parameter`, where the first tick stored `gt + (target.GetWait() || round_size)`
  (Actions.cpp:1770–1774, 1777–1781). The port stored a start tick in `int1Parameter` and preferred
  `sender.GetWait()` on the second tick — a deadline upstream never reads, divergent whenever the
  target is not the sender. Both are gone; `int1Parameter` is untouched now.
- **W17-S6-06 / W17-S6-07 (cites).** The GUILOAD comment's bare `:355–359` (attributed to
  GUILOAD.py, 217 lines) is `Interface.cpp:852–854`, the `QF_ENTERGAME` → `CloseAllWindows` block;
  `SkillsHide` cites `LUSkillsSelection.py:435–445`, the file's last function. The bare-cite ratchet
  is lowered 32 → 30 in the same commit, per the script's own instruction.
- **W17-S6-08 (`OpenItemAmountWindow`).** GUISTORE.py:1302–1310 picks the amount window by game
  type — 20 for IWD1/IWD2, 16 for BG2/EE, nothing for the rest — where the port always loaded
  `GUISTORE:16`. Now the id follows the game type and the unsupported families are refused with a
  log (rule 12).

Ledger 32 open rows, archive 364 (325 fixed); 25 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, eleventh fix round: the S2 spine — one gate, one writer offset, five records

- **W17-S2-03 (`UseAsLibrary`).** `TileMap::CleanupContainer` keeps an emptied pile in library mode
  (TileMap.cpp:228). The port's method already read `services.useAsLibrary`, but `boot.js` built
  the tile map as `new TileMap({})`, so the parsed `config.UseAsLibrary` never arrived and a library
  area deleted the pile. boot passes it now (through the ctor's `services` bag — the first attempt
  put it at the top level, which the pin caught).
- **W17-S2-05 (WMP header offset).** `PutWorldMap` hard-coded `16` and derived the area-entry table
  from it. Upstream writes the `WorldMapsOffset1/2` words `Open()` memorised
  (WMPImporter.cpp:230–244) and computes `AreaEntriesOffset = WorldMapsOffset + count * 184`
  (:323). `parseWmp` keeps both words, `buildWorldMapArray` carries them (a port addition: the
  importer's members have no other home here) and `putMap` takes the offset; a map array built
  without a parsed file logs the fallback to 16.
- **Five records** (S2-02, S2-04, S2-06, S2-07, S2-08): the AREImporter round number is r1766
  (`git log -S`), `Map::UpdateScripts` emits the backoff-expiry `LogDebugPathfinder` line
  (Map.cpp:530–537), `readSpawnGroups`' guard is labelled as the deviation it is (Map.cpp:56–84),
  the AreaAnimation cites carry the file name on both sides (dropping the bare-cite ratchet 30 → 29),
  and the AreaView header describes the night/water code the same file contains.

The comment rows are pinned by reading the source — the comment is the artefact — and the two code
rows functionally: `batch66-tilemap.test.js` (pile kept in library mode) and
`wave17-s2-guards.test.js` (a synthetic WMP with offset 40 round-trips the header word and the
derived table offset).

Ledger 25 open rows, archive 371 (332 fixed); 18 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, twelfth fix round: the S3 stats, the item refcounts, and a parse that bound what GemRB skips

- **Death-variable guard (S3-01).** `checkOnDeath`'s `${scriptName}_DEAD` global was the third and
  last site that built an `ieVariable` key without the 32-character buffer (CString.h:156–165) and
  without upstream's `ERROR` (Actor.cpp:5871). All three now go through one `deathVariable(text,
name, suffix)` helper on `Actor` — `incrementDeathVariable`, the resurrect `deathVarOf`, and
  `checkOnDeath` — so the truncation and its log cannot drift apart again. Port shape, not
  behaviour: the C++ uses the `ieVariable` type at each site; JS has no fixed-size string, so the
  helper is where the type's contract lives.
- **Stat sources on the level-up path (S3-02, S3-03).** The racial saving-throw column reads
  `getBase(IE_CON)` (LUCommon.py:207 — the port's _other_ copy already did), and `setupHP` adds the
  new hit points to the **modified** current HP (`getStat(IE_HITPOINTS)`) while storing the sum as
  base; `MAXHITPOINTS` stays base, as upstream (LUCommon.py:455–456). Both were reachable on every
  BG2 level-up: an item-boosted CON moved the save column, and a wounded character gained hit
  points off the base value.
- **IDS split (S4-03) — the decision the row asked for: match upstream.** `IDSImporter::Open`
  splits with `Explode<std::string, std::string>(line, ' ', 1)` (IDSImporter.cpp:26–29), one
  literal space. GemRB's own vendored `unhardcoded/{iwd2,pst}/effects.ids` are tab-separated, so
  upstream binds **none** of their 370 / 215 rows. The port had been splitting on any whitespace
  and thereby binding them. Two ways to read that: a GemRB data bug to fix, or the oracle to copy.
  Rule 1/11 decides it — the reader mirrors the C++, so `parseIds` now uses `indexOf(" ")` and skips
  a tab row. The consequence (IWD2/PST effect symbols do not resolve through this reader) is
  upstream's own behaviour, and is recorded here rather than patched away; if GemRB changes the
  separator, the port follows then.
- **Item refcounts (S4-04).** Every `GetItemPointer`/`GetItem` read upstream is paired with
  `gamedata->FreeItem(itm, resref, false)`; without the pair the RCCache refcount only rises and
  `FreeItem(…, true)` — the sole eviction path — can never reach zero. Eight of nine
  `#getItemPointer` callers skipped it, and the in-code note had rationalised that as "the engine
  cache owns the lifetime". The note is gone; a private `#releaseItem(ptr)` now does the pair and
  every read site releases before it returns, `continue`s or falls out of its loop: `GetShieldItemType`,
  `GetArmorItemType`, `GetEquipExclusion`, `FindRangedProjectile`, `FindSlotRangedWeapon`,
  `FindTypedRangedWeapon`, `AddSlotEffects`, `CanEquipRanged`, `EquipBestWeapon`, `GetEquipmentInfo`,
  `UpdateWeaponAnimation`, plus `CountItems`/`HasItem`'s direct reads. Two are marked port additions
  because upstream itself returns early and leaks there (the cursed paths in `CanEquipRanged`
  :1774–1777 and `EquipBestWeapon` :1807, and the BOW `continue` at :1811). The seven remaining
  direct reads (`depleteItem`, `equipItem`, `getEquippedExtHeader`, `cacheWeaponInfo`,
  `chargeAllItems`, `providesCriticalAversion`, `enforceUsability`) are filed as **W17-S4-12**
  instead of being folded into this round.
- **Cites (S3-04).** `DLGImporter.cpp:26–30` (the v1.0/v1.0.4 quirk) and `:222–257`
  (`GetActionLength`) replace `:100–110` / `:222–264`; `DialogHandler.cpp:168` replaces `:167` — the
  comment line above the call.

Pins: `wave17-s3-stats.test.js` (truncation + log + call-site; the base-CON save fixture; the cite
assertions), `r1641-levelup-hp.test.js` (modified-HP sum, base max), `ids-decode.test.js` (tab row
bind nothing, space row binds), `r2190-inventory-item-refcounts.test.js` (GetItem/FreeItem counts
balance per public entry point, every release `free = false`). Also de-flaked a pre-existing
`batch79-casting-helpers.test.js` assertion that capped `Timers.nextComment` at 350 while the
constructor rolls `100 + RAND(0, 350)`.

Ledger 13 open rows, archive 377; 7 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, thirteenth fix round: two store indicators that could not answer, and a quirk put back

- **The backpack icon (S6-16).** `GetSlots(pc, SLOT_INVENTORY)` already returns only _filled_
  slots, so `slots.every(([, entry]) => entry)` was true whenever the list existed at all and the
  icon read PRESSED for an empty backpack. Upstream asks for the **empty** ones and shades the
  icon when there are none (`GUISTORE.py:1236–1243`); the port had the expression 30 lines up in
  the steal pane (`freeSlots()`), so the shopping pane now uses it too.
- **The steal row (S6-17) — a re-quirk, on purpose.** Each `SWLBTN` binds `LeftIndex` to its row
  (`:568–569`); `SelectSteal` computes the absolute `btn.Value + LeftTopIndex` for its own
  `SHOP_SELECT` call and never writes it back (`:1041–1042`); `StealPressed` then feeds the raw
  variable to `ChangeStoreItem` (`:1584–1592`). After scrolling, GemRB therefore steals whatever
  sits at the _row_ index — a bug. The port had been passing the absolute index (the obvious
  intent) and so deviated silently. Rules 11/13 settle which one to ship: the oracle's behaviour,
  with the deviation candidate recorded here. The pane now keeps `selectedRow` beside `selected`:
  the highlight (and the `SHOP_SELECT` marking) stays on the absolute entry, the theft uses the
  row.
- **The dead `*` guard (S6-03).** `Number(cell) || 0` ran first, so `"*"` became 0 and every
  non-caster class in the IWD2 record sheet read `IE_HITPOINTS` on every redraw. The guard now
  tests the raw cell (`GUIREC.py:146–148`), and the stat index is derived only after it.
- **S6-19 disproven.** The `nextPress` doc block no longer claims the spells window is unported;
  r2179 rewrote it to name `iwd2/Spells.py` and its dispatcher. The row was filed against a
  pre-r2179 snapshot.

Pins: `wave17-s6-store.test.js` (full/partial/empty backpack icon states; a scrolled page stealing
row 2 rather than store item 6, with the highlight still on the absolute row; a full backpack
disabling the button) and a new `W17-S6-03` arm in `r1979-iwd2-guirec-core.test.js` (a levelled
`*`-casting class is dropped before any `getPlayerStat`, the numeric cell is still read).

Ledger 9 open rows; 8 wave-17 rows remain, all P3.

## 2026-12-08 — wave 17, fourteenth fix round: the console's symbol format, and a seam no boot supplied

- **`printFunction` (S6-09) — the port had the fmt semantics backwards.** `AppendFormat("{} {:*^{}}",
value, str, len)` with `len = str.find_first_of('(')` centres a field _narrower_ than its text,
  and a narrow fmt field does not truncate — it only pads a shorter string, which cannot happen here
  because the `(` sits at `len`. So both branches print the symbol whole, and the port's
  `slice(0, paren)` was inventing a truncation upstream never performs. The three call sites also
  differ in which half they format: triggers print `poi->Name` (the registered link, :1404), actions
  and objects print the new IDS name (:1464, :1521). And the `else if (InDebugMode(…))` synonym
  limb — "{} is a synonym of {}" at DEBUG — was missing, so a second name resolving to an
  already-registered id was silent. All three are now mirrored; the process-wide
  `setDebugMode`/`inDebugMode` pair gates the debug line exactly as `DebugMode::ACTIONS`/`TRIGGERS`
  does. Real-data consequences are visible: stock BG2:EE's four unbindable rows now print
  `followpath()`, `leaveareaname(o:target*)`, `applyspellpointres(p:target*,s:spellname*)` — the
  expectations in `r2065-script-bindings-census.test.js` and `ee-real-data.test.js` were updated to
  that upstream text.
- **The `readTextFile` seam (S6-10) — provided, not just documented.** `GameCheck.HasMod` reads
  `weidu.log` through `svc.readTextFile`; nothing in a production boot supplied it, so mod
  detection always answered "no" and `GetWindowPack`'s widescreen branch was unreachable. Python's
  `open()` blocks, and the engine's JS shape of a blocking read is the platform filesystem's
  synchronous pair — `openSync`/`readSync`, the same pair `game-sources.js` reads the resource index
  with. Boot's GUI-script facade now wires `createLooseTextReader(filesystem)`: latin-1 decode
  (the decoder the module's own doc names), `null` + a DEBUG line on a missing file, never a throw
  into a GUI script. The helper avoids the substring `FileReader` because
  `scripts/engine-purity.mjs` flags that browser API by name (the first name chosen tripped it —
  a false positive worth knowing about, not worth loosening the gate for). `apps/game/main.js` now
  passes `hasWideScreenMod: hasWideScreenMod(eng.guiScriptSvc())`, so the host asks the engine
  instead of defaulting the answer to false (GUICommon.py:44).

Pins: `script-tables.test.js` (whole-symbol `printFunction`, the trigger-vs-action collision halves,
the debug synonym limb, with the two EE expectations updated) and `wave17-s6-gamecheck.test.js`
(latin-1 read, missing file, a filesystem without `openSync`, a throwing `openSync`, `HasMod` /
`HasWideScreenMod` / `HasTobEx` over a weidu.log with the `[Uninstalled]` marker, plus source
assertions for the boot wiring and the host call).

Ledger 14 open rows (7 of them wave-17), all P3.

## 2026-12-08 — wave 17, fifteenth fix round: the conditional asks the clock, not the parser

`COND_TIMEOFDAY` synthesised a `TimeOfDay(N)` string and pushed it back through
`evaluateString`, i.e. through the script parser and the install's `trigger.ids`. Upstream builds a
`Trigger`, sets `int0Parameter = fx->IsVariable` and calls `GameScript::TimeOfDay(nullptr,
parameters)` (FXOpcodes.cpp:6585–6590); the band law reads that word and nothing else
(Triggers.cpp:3965–3981). The round trip therefore added a dependency on the IDS prototype — a
different spelling or a missing row answered false — while computing what a two-line band check
computes. The opcode now calls a `timeOfDay(which)` seam on its services bag, wired in boot as
`timeOfDay(timeStruct.getHour(game.gameTime), which)`; the string path is gone, and the pin records
the word that reaches the law.

Ledger 13 open rows (6 of them wave-17), all P3.

## 2026-12-08 — wave 17, sixteenth fix round: the donation clamp is upstream's own

`W17-S6-18` was filed as a silent quirk fix in the donation pane. Reading the oracle end to end
shows the opposite: `SetItemAmount` (`GUISTORE.py:668–675`) clamps the +/− arithmetic to `[0, gold]`,
`UpdateStoreDonateWindow` (`:688–698`) clamps the field on every redraw and rewrites its text, and
`DonateGold` (`:1813`) reads `int("0"+Field.QueryText())` and subtracts it **unclamped**. The port
has all three, one for one (`setAmount`, `update`, `donateGold`), so the typed overdraft is honoured
exactly where upstream honours it. The row is disproven, and a pin now holds the quirk down: arm the
button, leave a larger number in the field, press — the full amount leaves the party (40 → −460) and
buys the reputation, while the redraw arm still rewrites the field to the gold.

Ledger 12 open rows (5 of them wave-17), all P3.

## 2026-12-08 — wave 17, seventeenth fix round: the PLT key comes back to the format

`PLTImporter::GetSprite2D` ends by marking the sprite's transparency as a colour key
(`fmt.HasColorKey = true; fmt.ColorKey = green_mask`, PLTImporter.cpp:63–66). The port had folded
that law into the decode loop — a green palette entry was skipped — and left the format bare, which
is the kind of "the mechanism lives nowhere" shape wave 17 keeps finding. The format now carries the
pair (green with alpha `0xff`, i.e. `0x00ff00ff`, because the port's `rgba32Bit` is r,g,b,a while
upstream's masks are b,g,r,a), and the decode loop stays the enforcement.

Keeping the loop is not a shortcut: `ReadRGBA` tests the key only in the branch _after_ the alpha
mask, and the 32-bit pixel word includes the alpha byte, so `pixel == ColorKey` is unreachable
whenever alpha is present — upstream has exactly the same arithmetic (Pixels.cpp:194–201). Both
sides therefore rely on the decoder; the format field is the declaration, the loop is the effect,
and the pin asserts both.

Ledger 11 open rows (4 of them wave-17), all P3.

## 2026-12-08 — wave 17, eighteenth fix round: the follow-up refcounts

The seven direct `svc().getItem` reads that `W17-S4-04` left behind (and filed as `W17-S4-12`) now
release like the rest: `depleteItem`'s weapon probe, `equipItem`'s final, `getEquippedExtHeader`,
both `cacheWeaponInfo` loads (launcher and weapon — the weapon one keeps upstream's own "make sure
we use 'false'" note because `wi.item` retains the pointer), `chargeAllItems`,
`providesCriticalAversion` and `enforceUsability`. Upstream's early-return paths that leak are kept
as they are: the point is to stop the refcount from only rising, not to add releases the oracle does
not perform.

Two traps worth remembering: `equipItem` and `setEquippedSlot` end with the same three lines
(`cacheAllWeaponInfo(); updateWeaponAnimation(); return …`), so a tail-anchored edit lands on the
wrong one — the EE boot caught it immediately with `itm is not defined`; and the launcher release
must sit inside the branch where a launcher exists, since the port's rule-12 path is exactly the
missing-launcher case.

Ledger 10 open rows (3 of them wave-17), all P3.

## 2026-12-08 — wave 17, nineteenth fix round: the effect sounds' argument slots

Seven `playSound` sites in the opcode handlers passed the **Actor** where the services seam takes a
`Point` (`ctx.playSound(ref, pos, preset, channel)`), so the audio layer received an object with no
`x`/`y`; the same sites also dropped the preset and channel upstream states at every call. They now
pass `target?.Pos` with `"spatial"` and the upstream channel word (`hits`, `actions`, `magic`,
`monster`). The three sites that already had the right shape (`:2882`, `:2921`, `:5295`) are untouched.

Ledger 9 open rows (2 of them wave-17), all P3.

## 2026-12-08 — wave 17, twentieth fix round: the GUI-script facade's three missing seams

The ported `GUIScript.js` reads three names off its `gs` facade that `boot.js`'s `scriptCoreSeams`
never supplied: `getCurrentContainer` (`core->GetCurrentContainer`, `GUIScript.cpp` container
bindings), `log` (`Log(INFO, "GUIScript", …)`, `GUIScript.cpp:11238–11245`) and `setEventFlag`
(`GemRB.SetEventFlag`). Eleven call sites had been written `gs.log?.(…)`, `gs.setEventFlag?.(…)` and
`gs.getCurrentContainer?.()`, so a missing name failed silently exactly per rule 13's "guarded read"
trap: the seven refusal traces never printed, the selection repaint never fired, and
`GetContainerItem`/`ChangeContainerItem` always answered "no container".

The seam now supplies all three (`interfaceGetCurrentContainer()` and the module-level
`setEventFlag`, both already imported in `boot.js`) and the guards are deleted — a missing name now
throws instead of hiding. The `guiscript-spellcast` fixture gained a `log: () => {}` for the same
reason.

Ledger 8 open rows (1 of them wave-17 — the 83-cite record sweep), all P3.

## 2026-12-08 — wave 17, last fix round: the named-cite gate can finally see 1–9 lines

`W17-S1-04` was not a cite bug but an **instrument** bug: `check-oracle-cites` accepted a named cite
whenever any line of its range mentioned the name, so a cite displaced 1–9 lines early — the range
still covering the right function or its doc comment — passed, and the gate printed "no stale cites"
over 21 337 cites while 83 named ones were approximate.

The gate now resolves a named cite's **start** against the definition line, with two corrections the
sweep itself proved necessary: a comment that names a function (`// Must precede
Map::UpdateScripts() below`) is not its definition, and a name may legitimately have several
definitions (`#if defined(__arm__)` branches in `BIKPlayer.h`, overloads), so a cite that starts on
any of them is correct. It fails by default (the `--strict-names` spelling is gone), and `--root`
now resolves `<root>/_blobs_/gemrb-master/gemrb` instead of the caller's, so the gate can be pinned
against a throwaway oracle (`scripts/check-oracle-cites.test.js`, three arms).

Then the record: 637 cite lines in 253 files moved onto their definitions. Two traps worth keeping:
a naive `Name(` matcher treats a _prose_ mention in the oracle's own comment as a definition (13
shifts had to be reverted by diffing against `HEAD` and testing the new start line for a comment
marker), and extending a span by the same delta can run past EOF (17 ranges were clamped). The 14
pre-existing name drifts `--strict-names` used to report were re-derived by hand: the GameControl
header getters (152/164/165/168/169), `Interface::AskAndExit` (1988–2007), `RestUntilHealed`
(5566–5570), `Scriptable::SetPos` (398–402), `Game::ReversePCs` (153–159), and `Interface.h:358`,
which is the `moviePlayer` member, not a `GetMoviePlayer` function.

Ledger 0 open rows; wave 17 is closed.

## 2026-12-08 — wave 18 fix round: two importers, two armed traps (W18-S5-05, W18-S5-07)

**W18-S5-05 — the MOS V1 colour key is the format's, not a decoder trick.** Upstream builds the V1
frame format with **amask 0** (`MOSImporter.cpp:167`) and publishes `HasColorKey`/`ColorKey` on it
(`:146–170`); `Pixels::ReadRGBA` then answers `pixel == ColorKey ? 0 : 255` for alpha
(`Video/Pixels.cpp:193–201`). The audit row suggested copying `Col[bp].a` verbatim into the pixels;
that would blank every V1 page on this host, whose renderer reads the RGBA buffer directly (retail
`ar0100.mos` carries 0 in that byte for every entry — measured). The port therefore keeps the
oracle's _arithmetic_ (the whole pixel word, `Col.a` included, against `green_mask`) and publishes the
missing format pair. A faithful follow-up, if the host ever gains a real `ReadRGBA` path, is amask 0
plus a key pass in the host's `textureFor` — recorded here so it is not re-dug.

**W18-S5-07 — the PVRZ dimension refusal is a deliberate, marked deviation.** Upstream logs ERROR on a
negative/overflown dimension and continues (`PVRZImporter.cpp:76–78`); the port throws
`BinaryFormatError`. Continuing here means `0xFFFFFFFF` reaches an allocation or a `RangeError` with
no name, which rule 21 (unbounded loop / OOM) forbids outright. The refusal is therefore kept, marked
with the cite and the row id in code, and pinned (`wave18-s4s5-pvrz-harden.test.js`). Deviation
reason: rule 21 beats a silent upstream continue on adversarial input.

## 2026-12-08 — the 75 GB / 120 GB night: a failing assert was the bomb, and the caps moved inside the process (r2202)

A stale pin (`assert.equal(fallback.textarea, area)`, the field W18-S5-08 removed from `ScrollBar`)
compared `undefined` with a `TextArea`. The assertion failed — correctly — and node then built the
failure report from the operand: `TextArea` → `ScrollView` → `ScrollBar` → `Control`/`View` is a
**cyclic** graph, and a full-depth `util.inspect` of one 20-line TextArea is **16 MB of text**
(measured: 170 ms, +210 MB RSS). Feeding that into the assertion/diff machinery grew the process past
**1.26 GiB in under 250 ms** — synchronously, so no timer can observe it, and
`--max-old-space-size` does not stop it (measured with a 512 MB cap). Two unguarded runs reached
**75 GB** and **120 GB**; the guard killed both instantly when it was used. `gui-scrollview.test.js`
now pins the real link (`fallback.superView === area.scrollview`) and cites
`core/GUI/ScrollBar.h` + `TextArea.cpp:652`.

Prevention, in the order it protects (all measured this round):

1. **`scripts/test-assert-bounds.mjs`** (new, `--import`ed by `npm test`): equality asserts decide
   equality cheaply (`Object.is`/`isDeepStrictEqual`) and, when a failure involves a class instance,
   throw a bounded `AssertionError` carrying short _strings_ — never the live operands. The same
   failing assert now reports 1,082 chars in 1 ms at 48 MB RSS. `scripts/test-assert-bounds.test.js`
   pins it.
2. **`scripts/test-env.mjs`** refuses to start (exit 70) unless `GRB_MEM_GUARDED=1`, which only
   `scripts/mem-guard.mjs` sets (also via `systemd-run --setenv`). A bare `node --test` — the exact
   bypass that produced the 120 GB — can no longer run.
3. **`scripts/test-memory-probe.mjs`** samples in-process RSS every 100 ms and exits 137 at
   `GRB_TEST_MEM_HARD_MB` (default 1280): the defence that travels with the process and covers
   external memory the heap flag ignores (verified: 225 MB ≥ 200 MB ceiling, heap only 5 MB).
4. **`scripts/mem-guard.mjs`** now samples the first time at 60 ms and switches to 40 ms above 60% of
   the ceiling (a synchronous external spin overshot a 400 MiB ceiling to 1.8 GiB at a flat 250 ms
   cadence; adaptive cadence brought that overshoot down, but see the limit below). `npm test` also
   carries `GRB_MEM_GUARD_MAX_MS=2700000` (45 min wall clock) and `--test-timeout=180000`.
5. **`npm test` wall-clock + timeout**: an async hang now fails at 180 s, not at the 6 h default.

The honest limit, recorded so nobody re-tests it: **V8 on Node 26 cannot cap external memory.**
`--max-external-memory` is rejected by node's option parser; `--external-memory-accounted-in-global-limit`
with `--max-old-space-size=256` and with `--max-heap-size=400` were both measured and a typed-array
spin still reached 1.5–1.8 GiB before the external guard killed it. A synchronous loop that allocates
only ArrayBuffers therefore has exactly one defence: the external supervisor (rule 22's wrapper) plus
rule 21's bounded loops. That is why the guard stays mandatory rather than optional.

## 2026-12-08 — wave 19 fix round (r2204): 43 of 46 rows, four kept deviations, one baseline lowered

Wave 19's audit (`audit-parity-wave19-2026-12-08.md`, r2203) filed 46 ledger rows. This round fixed
43 of them and moved them verbatim to `found-issues-archive.md`; `W19-S4-06`, `W19-S4-07` and `CO-3`
stay open (the store's `StoreSession` shopper-bag quartet, `IWDOpcodes`' TurnUndead token write, and
the 324/238-cite range backlog). Every fix carries the oracle cite it was re-derived from and a pin
under `packages/engine/test/wave19-*` (or `scripts/*.test.js` for the two instruments) that fails
when the patch is reverted.

**Order of construction, again (W19-S1-01 / W19-S4-01).** Wave 18's own FX-context fix was inert:
`boot.js` built the opcode plugin from a _copy_ of `fxctx` taken before the fill-in loop added
`getGameControl`/`getEffect`/`setDictionaryValue`/`useAsLibrary`. The plugin builder now runs after
the loop, and the pin asserts the object the handlers receive, not the source one — the lesson the
archive now states twice: **a facade filled after its consumer copied it is not filled.**

Four deviations are kept deliberately, all logged (rule 12) and all on a failure branch:

1. **`saveConfig` answers `false` where upstream answers `true`.** `Interface.cpp:2418–2421` truncates
   the target, writes zero bytes and still reports success. The port resolves the `defaults` whitelist
   (`:2399–2401`) _before_ opening the file and refuses, because two shipped callers read the answer
   (the movie tail, `Interface.cpp:2244–2246`; `pst/GUIOPT.js:90`). Two silent-failure rows
   (`W19-S1-02`, `W19-S1-10`) close on that ranking: a refusal that reports beats a success that lies.
2. **ACM `amplitude` refuses out-of-domain quantizer indices** instead of reading the table out of
   bounds; the row's sibling claim `W19-S1-07(a)` is **disproven** — `CSubbandDecoder::block_size` is
   `1 << lev_cnt`, not ACM's block size, so no arithmetic port is owed.
3. **`subtitleAtFrame`'s end-of-table branch logs and stops**; upstream dereferences past the table.
4. **`applyNamedEffect` (`GUIScript.js:328`) takes no timing parameter**, so `selectBardSong` uses
   timing 9 where `ActionsWindow.py:752` asks for 1. The facade's signature is the subject of a later
   row, not of this round.

**Instrument changes, and the one number that went down.** `check-oracle-cites.mjs` now enforces
"a named cite's START is its declaration line" (`inside` exempt) with ceilings **324 total / 238
early**, and `--range-ceiling` sets both; the backlog is `CO-3`, deliberately not a wave's blind
sweep (r2199 grew the class by 637 cites). `report-unsupplied-services.mjs` strips comments and reads
the widened supplier shapes (16 names, was silently short). `port-methods.mjs` prints its denominator
beside the figure (`CO-2`). And `verify-status`'s verified tier moved **969 → 968**: `dumpMaxValues`
sits inside an `#if 0` block upstream (`Actor.cpp:4990–5003`), so it cannot honestly claim a parity
pin; the pin now covers the port's own diagnostic, and `docs/engine/verification-baseline.json` was
lowered on purpose with this entry as the reason (S3-03/S3-05).

Two fixtures forced port additions rather than engine shortcuts: `Map.updateTraversabilityCache`
answers "not updated" for a map whose `tileProps` are still null (upstream's `Map` is only
constructed with its TileProps; `PathFinderScheduler.cpp:477–481` now walks every map), and
`cheatEnabled` answers "off" with a DEBUG line when no boot config is injected
(`Interface.h:710–713`). Both log, both are pinned, and neither adds a host stand-in.

## 2026-12-08 — r2205: wave 19's last two engine rows, and the range gate learns to read a name list (CO-3)

`W19-S4-06` and `W19-S4-07` close the wave-19 engine findings. TurnUndead's `<RESOURCE>` write now
targets the **token** dictionary (`IWDOpcodes.cpp:1584` — `core->GetTokenDictionary()["RESOURCE"]`),
the same law `W19-S4-03` applied to `EffectQueue`/`FXOpcodes`; its old pin asserted the GUI store the
opcode never touches, so the harness lost its `setDictionary` seam and reads the token store instead.
`Store::AddItem`'s bag became `StoreSession.storeServices` (`{ game, getItem, hasFeature }`), because
`AddItem` reaches `IdentifyItem` (:263–278), `ReChargeItem` (:246–261) and `FindItemExact` →
`IsItemAvailable` (:50–63 ⇒ :59) — the four session sites and `AddStoreItem` (`Actions.cpp:7833`,
which built no bag at all) now hand it in.

**CO-3 step 1 — what the range rule was actually measuring.** 47 of the 324 "cites whose start is off
their declaration" were correct cites of the shape `Init/Update/RedrawStoreStealWindow
(GUISTORE.py:537–630,1603–1641)`: a name _list_ for a range _block_, where the last name belongs to
the second range. The gate took the last name and measured it against the first range, so the model —
not the tree — was wrong. A name preceded by `/` is now counted as `multiNameCites` (91 today,
printed in the summary so the exemption cannot hide a family) instead of judged, and the ceilings
dropped **324 → 277** and **238 → 210**. The remaining 277 are single-name cites that really do start
off their declaration (210 in the symbol above, 67 on a later overload or row), plus three
`core/Interface.js` false positives the row names (`PC (Interface.cpp:3561)`,
`DeathVarFormat (Interface.cpp:168–169)`, `EventFlag (Interface.h:366)`) — those need the name
resolution to stop matching substrings, which is CO-3 step 2, not a ceiling change.

No sweep: r2199 grew this class by 637 by re-anchoring without reading. Every batch stays a reading
batch, and each one lowers the two constants by exactly what it fixed.

## 2026-12-08 — r2206: CO-3 closes, and it was mostly the instrument (the range-cite gate measures declarations)

`CO-3` filed 324 "named cites whose start is off their declaration" as a backlog for reading batches.
Working it showed that two thirds of the number was the gate's model, not the tree, so the row closed
at **0/0** after six rules and ~110 re-anchored cites:

1. **A name list is prose.** `A/B`, `A / B`, `A, B`, `A and B` and `A + B` all name several symbols
   for one range block (`Init/Update/RedrawStoreStealWindow (GUISTORE.py:537–630,1603–1641)`); the
   gate used to take the LAST name and measure it against the FIRST range. 343 such cites today,
   counted as `multiNameCites` in the summary.
2. **Several ranges for one block** (`ReleaseFamiliar (InventoryCommon.py:524–528, 865–870)`): which
   range the name belongs to is prose. 57 today, `multiRangeCites`.
3. **`GemRB.X (GUIScript.cpp:N)` names the binding `GemRB_X`**, not the same-named method — the cite
   of `GemRB.SetPlayerStat` pointed at `GemRB_SetPlayerStat:6171` and was measured against
   `GameScript::SetPlayerStat:5276`, a 900-line "drift" that never existed.
4. **A declaration is not only a call.** `int EventFlag = EF_CONTROL;` (`Interface.h:366`),
   `static const char* DeathVarFormat = …` (`Interface.cpp:169`) and `typedef struct AVFrame`
   (`BIKPlayer.h:97`) are the declarations their cites name; a `return GEM_OK;` is not (the first
   version of this rule matched 7 `return` lines and was caught by the new early-drift report).
5. **A name matches as a whole word.** `PC (Interface.cpp:3561)` resolved to every function whose name
   ends in `PC` (`GetFirstSelectedPC(`) and was reported 2 000 lines late.
6. **Judge against the nearest span, not the earliest.** A bare `PortraitWindow.py` matches BG2's and
   `GUIScripts/pst/`'s; taking the earliest measured a BG2 cite against the other game's file. The
   same applies to overloads.

Every rule is pinned in `scripts/check-oracle-cites.test.js` with a fixture that FAILS when the rule is
removed (checked by reverting two of them and watching the case fail) — a rule that only accepts more
is indistinguishable from turning the check off. The gates are also visible: both names of the
exemption counts (`multiNameCites`, `multiRangeCites`, sub-line pointers) print in the summary, so no
exemption can hide a family.

The other third is real: ~110 cites across `core/`, `plugins/` and the test pins were re-anchored onto
the declaration they name, each read against the oracle at both the old cited line and the declaration
line. A few subjects were prose and were reworded instead (`View (View.cpp:846–892)` became
`View::OnControllerButtonDown`, `InParty (Triggers.cpp:3726–3740)` became `IsPlayerNumber`,
`Spell::Name` now cites `Spell.h:95`, `StoreButtons` rows say `the temple row of StoreButtons`).

Result: `check-oracle-cites` reports 0 off-definition, 0/0 off-start, 0/0 early, 0 stale, and both
ceilings are **0**, so the strict rule is the default and any new drift fails the gate. New switches
(`--range-list-limit`, `--drift-json`) exist so the next batch can list and diff the whole backlog
instead of re-deriving it.

## 2026-12-08 — r2208: the full quality review, and the four seams a player could feel (R20-*)

The round the user asked for a project-wide quality and completeness review, with a specific
question — do all the game mechanics and all the UI windows work? — so the round was **behavioural**
rather than another reading pass: the gates, every permanent soak harness against a retail BG2:EE
install, the real host driven in headless Chromium, and seven auditors who had to produce executable
evidence. Report: [`audit-review-2026-12-08.md`](audits/audit-review-2026-12-08.md).

Breadth came out clean: 8 611 tests green; `npm run check` green across fifteen gates; every item
(2 867), spell (1 648), store (172), dialog (2 884) and creature (4 735) of the retail install ran
through the port with no exception; 476/476 authored windows render, 4 449/4 449 controls answer
input, and the stock menu → intro → campaign-select → single-player chain works in a browser.

What failed was **wiring**, in four places a player would feel, and every one of them was invisible
to the test that claimed the area. All four are fixed with pins that fail when the patch is reverted:

1. **Scroll scribing was impossible** (R20-MAGIC-01). `Spellbook.js:239/:241` called
   `pc.getAbilityBonus(IE_INT, column, intelligence)` — `Actor::GetAbilityBonus`, the AD&D `stat/2-5`
   modifier, which ignores the column and answered -5/-4 for every intelligence. `known >= -4` is
   always true, so every scroll reported "spellbook full". Upstream's three-argument form is the
   GUIScript binding `GemRB.GetAbilityBonus` → `GetIntelligenceBonus` (GUIScript.cpp:10373–10415),
   which the port already had. Pin: `r2208-scroll-scribing.test.js` (the fake actor throws if
   `getAbilityBonus` is touched at all).
2. **Five modal action-bar buttons did nothing** (R20-S5-01). The bar called `Actor::SetModal`
   directly instead of `GemRB.SetModalState` (ActionsWindow.py:791–879), so `Modal.Spell` stayed
   empty and the skill check never ran: Search, Turn Undead, Bard Song, Dance and Stealth were inert
   from the bar. Stop had the same shape (`clearActions` vs `GemRB.ClearActions`). Pins:
   `r2208-store-and-actionbar-seams.test.js` drives the authored GUIW row and asserts the binding.
   The same audit found `GUIScript.js` reading `actor.modal` where the field is `Modal`
   (Actor.h:488) — a real `TypeError` on `SetModalState`, hidden by a test whose fake fabricated
   the lowercase field (that fake is corrected too).
3. **Inn rooms charged and never rested; drinks and donations never produced a rumour**
   (R20-S3-01/-02/-03). `GUISTORE` asked for `svcInner.restParty` / `svcInner.getRumour`, camelCase
   names the GUIScript service object does not carry — the bindings are `RestParty` and `GetRumour`
   (GUIScript.js:4387/:4352). Behind `?.`, so nothing failed loudly: gold left the party, no rest
   happened, the error box was blank.
4. **Every outdoor area drew its night tiles from the day page** (R20-CO-01). `pvrzName` builds
   `{first char}{4 digits}{page}`, following TISImporter.cpp:112–121 — whose own comment says the
   suffix is "the four digits of the area code, **the optional 'N' from night tilesets**", while its
   `{:.4}` truncates that 'N' away. The install ships both families (`A030000…` and `A0300N00…`):
   measured on AR0300N, 5 229 of 5 324 tiles decoded from the wrong image and 95 asked for a region
   outside the page. **Deliberate deviation, recorded here per rule 1:** the port keeps the night
   marker, and falls back to the day page (upstream's literal result) only when an install has no
   night page, logging the fallback. 31/31 night tilesets in the retail key carry `…N` pages, so no
   game is served by the truncated name. Pin: `r2208-night-pvrz-pages.test.js`, including a real-data
   case that decodes all 5 324 tiles of AR0300N with 0 refusals.

Smaller fixes in the same round: the SBGLOB scrollbar template now picks the game's own BAM and
frame order (GUIClasses.py:15–39) instead of hardcoding BG2's pair — a caller with no game type keeps
the old default; `TextArea`'s touch spacing reads `EventMgr.TouchInputEnabled` (the class static,
EventMgr.cpp:49) instead of a property nothing assigns; `window.__grbBoot` is set when the engine
exists, so `scripts/shot.mjs` no longer reports "boot never happened" on the campaign menu; the
generated status page derives its round from the decision log instead of a hand-kept counter that had
drifted thirty rounds, and its open-findings severity buckets now sum to the row count (four ledger
rows carry severity prose the bucket loop dropped); `soak-creatures` unpauses per creature — a
creature script that pauses the game stops `Map::Update`, so nothing was cleaned up and the run OOM'd
at 1 GB with 302 actors left on the map (unpaused: 5).

The lasting quality finding is the **docs**: 90 evidence links across `mechanics/` and `specs/` still
point at `packages/sim/`, deleted rounds ago, and the pages' "grb-js" columns contradict the shipped
engine in both directions (they call implemented mechanics missing — dual-wield, monk APR, backstab,
the die-XP chain, weapon-style AC — and describe absent ones as present). Those are filed open, not
rewritten here: a page rewritten from a stale snapshot is how this happened.

Post-fix verification (same round): every fix above switched a script to a **binding name**, and a
green unit test only proves the name the test's fake carries — so the real facade was probed on the
retail install (`grb-tmp/probe-svc-bindings.mjs`). `SetModalState`, `ClearActions`, `RestParty`,
`GetRumour`, `GetAbilityBonus` all resolve on `guiScriptSvc()`; `GetAbilityBonus(IE_INT,1,18)` = 9 and
`(IE_INT,2,18)` = 18 off `intmod` (so `known >= 18` is the real full-book threshold, not the `-4` the
round found), `SetModalState(pc,4)` writes `Modal { State: 4, Spell: 'TURN' }`, `ClearActions` clears
it, and `RestParty(18,1,0)` answers the refusal dict. The probe also found `R20-MAGIC-06`:
`GemRB.GetAbilityBonus` threw `TypeError: selector.toLowerCase is not a function`, because
`Game.findPC` took only a party index or a scripting name while the binding calls the upstream shape
`game->FindPC(game->GetSelectedPCSingle())` (GUIScript.cpp:10373) and the port's getter answers the
Actor overload (Game.cpp:552–561). Fixed in `core/Game.js` (`findRosterActor` returns an
already-resolved roster member, a stranger answers null like upstream's `nullptr`), pinned by
`r2208-findpc-actor-selector.test.js`. Lesson for `lessons-learned.md`: a test that asserts a binding
**name** against a hand-built fake pins the fake; only the real facade answers whether the name
exists.

## 2026-12-08 — r2209: save-state breadth, and the two false positives a probe must survive

The P1 queue item `save-writing` ("verify native save-state parity") asks for _breadth_, not a new
pipeline: `r1347` already pinned the EE write → parse → reboot → load path for the party, the current
area, one area local and the actors. This round widened the round-trip matrix to the state a player
would notice going missing and pinned each item: party gold, XP, hit points, the character name, an
area local, the whole backpack (resref by resref), the known-spell book, the journal count and the
party formation. All nine survive save → reboot → load unchanged on the retail disc
(`packages/engine/test/r2209-save-state-matrix.test.js`, EE-gated).

Two things the probes flagged looked like defects and are not — recorded here so a later round does
not "fix" upstream behaviour:

- **Party gold can grow when a loaded map first refreshes.** `pcf_gold` (Actor.cpp:1277–1287) makes a
  party member donate `BaseStats[IE_GOLD]` to the pool once and zero the stat; a harness that adds an
  actor with `addActor` (rather than `setMap`) never runs that refresh before saving, so the donated
  stat is written and paid out on load. Upstream behaves identically. Gold is exact immediately after
  the load (GAM `partyGold` → `game.partyGold`), which is what the test asserts.
- **`addKnownSpell` answers `false` for a parsed `Spell`.** Its argument is a CRE known-spell record
  (`Spellbook::AddKnownSpell(Holder<CREKnownSpell>)`, Spellbook.cpp:503–550), not
  `gamedata->GetSpell()`. `CREKnownSpell` (or `{Type, Level, SpellResRef}`) is the shape.

One record fix in the same round: `port-manifest.json`'s `meta.round` — the _fallback_ the status
page uses when the decision log cannot be read — was still **2177** while the tree was at r2208. It is
refreshed to 2209 and now gated (`scripts/port-metadata.test.js`: the fallback may not be behind the
newest `rNNNN` in the log), because a hand-kept counter with no reader is how R20-CO-02's drift
happened one layer up.

## 2026-12-08 — r2210: the journal's User page was blank, and two instruments that could not see it

The three `R20-TEST-*` rows left open by the review round were test debt, but one of them carried a
player-visible defect:

1. **The journal's "User" page rendered empty** (R20-TEST-05). `GUIJRNL.js` saw `Section == 0`,
   installed a TextArea option list over the notes and returned — where upstream's
   `UpdateLogWindow` (`GUIScripts/bg2/GUIJRNL.py:229–244`) runs ONE loop and, inside it, prints a
   user note as the date in `[color=003d00]` followed by the note text. Upstream's "too annoying to
   implement" note (`:218–220`) is about click-to-edit, not about drawing the page; the port had
   turned the unimplemented affordance into a missing page. Restored to upstream's single loop
   (click-to-edit stays unimplemented, as upstream leaves it).
2. **The hit comparison had no pin** (R20-TEST-01). `r1340-combat-ee` and `boot-combat` assert only
   "the target lost HP", so `roll + rollMod > (ReverseToHit ? tohit : defense)`
   (Actor.cpp:7561–7575) could flip to `>=` with every test green. The non-critical half is now one
   exported function, `resolveNonCriticalAttack`, called from `attack()` with exactly upstream's
   order (critical → immobile/sleep autohit → natural 1 → comparison), so the tie, the natural 1 and
   the ReverseToHit branch are each pinned directly.
3. **The unbound-service census could not see its own class of defect** (R20-TEST-02). It matched the
   literal `svc.`, so `svcInner.restParty` / `svcInner.getRumour` — the two dead bindings of r2208 —
   never entered it, and it reported "0 unbound" on the tree that carried them. It now matches
   `svc`/`svcInner`/`svc2` (the same parameter under its local aliases) and passes over all 174 GUI
   script modules, which is the evidence that nothing else hides behind an alias.

Consequence recorded, not hidden: the option list was also the **only entry point** for the port's
note-editing extension (r2096). With upstream's text page restored, a saved note can no longer be
re-opened from the journal — which matches upstream exactly (it cannot edit a saved note at all),
but it does retire the extension's UI. The engine capability is untouched and still pinned
(`addUserEntry(svc, entry)` + `updateJournalNote`, `test/gui-journal.test.js`), so re-seating it
later is a seam-level override of the proven page (rule 13's order), not a rewrite. The host test
that exercised the list (`apps/game/hud-entergame.test.js`) now asserts what the page shows: the
authored date string, the note text, and no option list.

## 2026-12-08 — r2211: the docs' evidence trail — 313 broken links, then a gate

`R20-DOC-01` filed 90 dead links into `packages/sim/`. Fixing them measured the real number:
**313 broken relative links across 154 targets**, in three families —

- **250 mis-relatived** (a page linking `05-gui-render-animation.md` from `docs/engine/` while the
  file lives in the sibling `audit-parity-2026-12-05/`, or an archive page linking `specs/x` from
  `docs/engine/archive/`);
- **42 archived-package** (`packages/sim/**` → `_archive_/sim/**`, `apps/web/**` →
  `_archive_/web-ui/**`);
- **21 hand fixes** (`packages/core/**` deleted by the absorption — the links now point at the engine
  readers that took the code over: `plugins/STOImporter`, `plugins/WMPImporter`,
  `plugins/PROImporter`, `plugins/ACMReader`, `core/GameScript/ParseBCS`, `core/Map`).

Repair order was mechanical then surgical: unique-basename resolution rewrote 250 links, the
archival plus sibling-directory pass 51, and 12 were hand-done with the target chosen against the
tree. Every link now resolves: 1 956 relative links over 251 markdown files.

The gate (`scripts/check-doc-links.mjs`, in `npm run check`) is strict rather than a ratchet — the
tree is at zero — with one guard in the other direction: a run that finds fewer than `FLOOR` links
fails, so a broken scanner cannot report a clean tree. It strips code fences and inline code first
(a `post_change_functions[stat](...)` snippet is not a link, which is how a naive scan invented one
phantom), accepts anchors/titles/directory links, and treats an absolute or out-of-repo target as
broken — a doc must not point outside the checkout.

What this does **not** fix is the content: `R20-DOC-02/03/04` (the stale gameplay claims in
`mechanics/` and `specs/`) stay open. But their root cause is gone — a claim can no longer hide
behind a link that leads nowhere, and the next reader can follow every one of them.

## 2026-12-08 — r2212: the mechanics pages were describing a package that no longer exists

`R20-DOC-02/-03/-04` were all the same failure: pages written against `@grb/sim` (archived rounds
ago) still spoke as if that were the port, so they called engine mechanics missing and credited the
sim's `castSpellNow` as "the current casting code". Every claim was re-verified against
`packages/engine` and the retail disc **before** rewriting — a doc that merely sounds right is how
the first version happened:

- **`mechanics/combat.md`** claimed 60-tick rounds, no initiative delays, no dual-wield, no monk APR,
  a ranged "reach heuristic", and the death chain "outside the port". Measured this round:
  `attack_round_size` = **100** on BG2:EE; dual-wield is `weaponInfo[usedLeftHand]`; monk APR is
  `GetMonkBonus(0, level, actor)` = levels / `clswpbon` `UNARMED_DIVISOR`, cap 6; `Projectile` is the
  real class (`CheckTrigger`, AOE pass, cones); `Actor::Die` is implemented in full. The page now
  describes the engine with its own line cites, and its hit-roll section names
  `resolveNonCriticalAttack` (r2210's extracted, pinned comparison).
- **`mechanics/stat-mods.md` + `mechanics/equipment-effects.md`** called weapon-style AC "dead / unported".
  Both halves were false: the block is ported (`Actor.js:4749–4760`) and `stylbonu.2da` answers
  0/1/1 AC for 0/1/2 stars on the retail disc. The original mistake was reading "no shipped CRE
  carries the pips" (0 of 4 735) as "nothing writes them" — BG2 trains proficiency stats 111–114 at
  level-up. The same pass found _five more_ stale "unported" claims in `equipment-effects.md`
  (resistances, `WEAPON_BYPASS`, the invisibility/DEX strip, `Timers.checkHP`, portrait icons, the
  rest fast-forward): all ported. That file now contains zero "unported" assertions.
- **`mechanics/magic.md` + `mechanics/casting-time.md`** claimed no slot expenditure, no countdown,
  `HaveSpell` ignoring the usable flag, no area detonation, and `round_size = 60`. All false:
  `haveSpell(resref, flags)` honours the flag and spends under `HS_DEPLETE`;
  `Scriptable.spellCast` applies mental speed and `clamp(0,10) × round_size / 10`; `Projectile` has
  the explode/AOE/cone passes; `round_size` is **90** (so N → N × 9 ticks), `attack_round_size`
  **100**. `mechanics/casting-window.md` is a round-261 design record, so it is now annotated as
  historical — naming `castSpellNow`/`sim.game.worldTick` as belonging to the deleted package and
  pointing at `Scriptable.spellCast` instead.

The pattern worth carrying forward (`lessons-learned.md` material): a page that names a deleted
package's file or function is not a doc bug to patch cosmetically — it is a _claim_ that must be
re-measured, because the tree moved and the words did not.

## 2026-12-08 — r2213: the last two doc rows — six corrections and one disproven claim

`R20-DOC-05/-06` closed the review's documentation debt. Seven claims were checked against the
engine and the retail disc; six held, and **one was wrong in the ledger itself**:

- **`character-creation.md` / `progression.md`** (R20-DOC-05): the New Game handoff _is_ composed
  (`gui-start.test.js` clicks the authored menu through to a campaign for BG2 and EE), and the party
  reputation _does_ ride the GAM both ways (`GAMImporter.js:142,:351`) with `GetReaction` ported
  (`GSUtils.js:297`, `batch71-reaction.test.js`). Both pages corrected. **Disproven:** the page's
  "defaults to maximum HP" is right — `setupHP` rolls only at `Difficulty Level >= 3` with
  `Maximum HP` off, which is upstream's own condition (`LUCommon.py:435–436`). The audit that filed
  the row had measured at core difficulty and read the roll branch as the default. Recorded as
  `disproven` in the archive rather than "fixed", because the prose was never wrong.
- **`exploration.md` / `commerce.md`** (R20-DOC-06): five corrections — fog on by default with
  `?nofog` as the debug opt-out (it _adds_ the engine's `SHOW_FOG_*` flags rather than skipping the
  renderer); travel time is `WorldMap::GetDistance` feeding the `TravelTime` caption
  (`WorldMap.js:520`, `WorldMapControl.js:172`); visit state is written on arrival
  (`WorldMap.js:531`); ambush resolution runs the link's encounter chance/areas
  (`WorldMapControl.js:184–205`); the buy price applies the charisma term (`StorePricing.js:36`);
  tavern drinks set intoxication and roll the rumour (r2208); and donations use `repmod` row 8 plus
  `reputati` row 4 instead of "one point per 100 gp" (`GUISTORE.js:1661–1667`).

Method note for `lessons-learned.md`: a findings row is a claim like any other. Re-verifying the
prose _against the code_ is what caught the one bad row — the same discipline the rows demand of the
pages they describe.

## 2026-12-08 — r2214: the HP law twice — the divergence was dice, and the debt is real

`R20-TEST-04` says the `Setup*` stat laws exist twice. I took the measurable half — `setupHP` in
`GUIScripts/LUCommon.js` (authored chargen/level-up, LUCommon.py:331–457) versus `core/CharGen.js`
(what `core/LevelUp.js`, the host facade's `eng.levelUp`, calls) — and probed both on the retail disc.

The first probe "found" a divergence (26 vs 23, 21 vs 30, 14 vs 17). It was wrong: `setupHP` rolls
dice whenever `Difficulty Level >= 3` and `Maximum HP` is off, and my probe had left difficulty at
its default. With difficulty below 3 both laws take upstream's deterministic `rolls × sides + bonus`
branch and answer **50 / 49 / 28** for fighter 5, mage 9 and fighter/mage 5 — identical.

So the finding is narrower than the row and still worth fixing:

- `core/CharGen.js`'s copy is a **documented single-class-focus subset** (its header says the
  multi/dual-class limbs are simplified), while the GUI copy is the full port;
- it **throws** if a caller omits the `tables` argument (`Cannot read properties of null (reading
'id2ClassName')`), where the GUI law reads from `svc`;
- the roll branch cannot be compared value-for-value at all, because each copy draws its own dice —
  which is exactly the class of bug a duplicated random law produces and a test cannot see.

Filed `R21-HP-01` (P2, open) with a guard: `r2214-hp-laws-agree.test.js` pins the max-HP agreement
for three actor shapes, so the moment either copy drifts the suite fails. The fix is rule 11's:
delete the `core/` copy and inject `LUCommon.setupHP` through boot, moving the tests that pin the
core signature to the GUI law. That is a dedicated round, not a tail-end change to this one.

## 2026-12-08 — r2215: SetupHP's arithmetic gets one home — and IWD2's divisor was halving HP

r2214 filed `R21-HP-01` with the fix sketched as "delete the `core/` copy and inject
`LUCommon.setupHP` through boot". Reading upstream's `SetupHP` (LUCommon.py:331–457) again shows why
that specific fix is wrong: the function is two layers. **Resolution** (which class rows, which
levels, which level diffs) is built on `GUICommon.isMultiClassed` / `isDualClassedDetailed` /
`getAllClasses`, and `core/` may not import `GUIScripts/` (rule 14). **Arithmetic** (the
hpclass→hp-table hop, the level-range clamp, the dice, the CON minimum roll, the multiclass
division, at least 1 HP per level) needs nothing but tables.

So the arithmetic moved into one function, `core/CharGen.js hpTableGain` (LUCommon.py:408–452), and
both callers hand it their resolved rows: the LevelUp facade (`core/CharGen.js setupHP`, which keeps
its option-based signature and its five test files) and the authored pages (`GUIScripts/LUCommon.js
setupHP`, which keeps every `GUICommon` helper call and its dual-class early return). Resolution
stays duplicated where upstream itself has it in two places; the numbers — the part that could
diverge silently — exist once.

Merging the copies paid for itself immediately, with two defects the duplication had hidden:

- **`R21-HP-02`: IWD2's divisor is 1.** `LUCommon.py:390–394` sets `divisor = 1` and reuses the main
  loop with `NumClasses = len(levels)`, because IWD2 classes advance their own level stats. The
  `core/` copy divided by `classes.length` for every game, so a two-class IWD2 character gained
  **half** the HP the pages grant (10 vs 20 on the fixture). `setupHP` now takes `isIWD2` (the facade
  already threads it from boot) and passes `divisor: 1`.
- **The `tables: null` throw is gone.** `tables.className2ID[c.name]` was dereferenced unguarded
  whenever `isAnyEE` was on. The class id now falls back to `classes.2da`'s `CLASSID` column — the
  same number `GUICommon.GetClassRowName` reads — so the EE kit arm works without the precomputed map,
  and the new pin drives exactly that path (`tables: null`, isAnyEE, DWARVEN_DEFENDER → d12).

The guard was widened rather than replaced: `r2214-hp-laws-agree.test.js` now also checks a real
**DWARVEN_DEFENDER** kit on retail data (asserting the kit changes the die — HPBARB, not HPFIGHTER)
and the **roll branch** with both runs seeded identically. The last one is the property the two
copies could not give: with one arithmetic the dice sequence cannot drift. A probe note for the next
round: `createPartyMember` rolls starting gold, so an actor must be built **before** seeding the RNG
or the second run starts one gold roll late — that was the only failure the new roll pin produced.

Pins: `packages/engine/test/r2215-hp-law-single-arithmetic.test.js` (9) and the widened
`r2214-hp-laws-agree.test.js`. Ledger: `R21-HP-01` and new `R21-HP-02` → both `fixed r2215`, rows
moved to `found-issues-archive.md`.

## 2026-12-08 — r2216: the multiclass harness member was 5/1, and the three remaining Setup* laws agree

`R20-TEST-04`'s other half is saves/THAC0/lore existing twice. The probe for it compares the GUI copies
(`GUIScripts/LUCommon.js`) with `core/CharGen.js` on retail BG2:EE in both shapes the engine uses —
chargen (both read the actor) and level-up (explicit levels on the page side, resolved rows on the
facade side, as LevelUp.py:148–182 does).

It first reported a lore divergence (28 vs 40) on a fighter/thief. That was the fixture, not the law:
`createPartyMember` set `IE_LEVEL` from its `level` option and left `IE_LEVEL2`/`IE_LEVEL3` at the
CHARBASE template's 1, so a "level 5" multiclass member was **5/1** — and `_SetupLevels`, `SetupHP`,
saves, THAC0, lore and `CanLevelUp` all read those stats per class. Any host spawning a multiclass PC
had the same nonsense character. The factory now writes every class's level stat from
`classTables.levelStats` (CharGen.js:520–543), the table `_SetupLevels` itself reads.

Two facts worth keeping in the docs, since both tripped the probe:

- **`IE_CLASS` is 1-based on BG2:EE** (`id2ClassName`: 1 MAGE, 2 FIGHTER, 3 CLERIC, 7 FIGHTER_MAGE,
  9 FIGHTER_THIEF, 10 FIGHTER_MAGE_THIEF). The r2214 HP pin's comments said 8 = mage and 9 =
  fighter/mage; they are FIGHTER_CLERIC/FIGHTER_THIEF (its DWARVEN_DEFENDER case did use FIGHTER,
  so the kit measurement was sound). Labels corrected in place.
- **A multiclass test actor must be built with real levels**, or every per-class law measures the
  template. The new pin asserts the factory's levels _and_ the law agreement, so the two cannot drift
  apart again.

With that, the three laws agree across five class shapes and both engine shapes
(`r2216-setup-laws-agree.test.js`) — recorded as verified clean in the ledger rather than as debt.
`R21-MC-01` is the one row this round opened, and it is fixed.
