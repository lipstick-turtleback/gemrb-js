# Design decision log

The living log holds the most recent entries; every older entry is preserved
verbatim in the [decision-log archive](archive/README.md#decision-logs), oldest
first. The latest archive, [rounds 2087–2216](archive/decisions-rounds-2087-2216.md),
ends just before the first entry below.

Append new decisions at the end of this file. Record the reason and authority
for each decision. Put behavioral detail in [engine specs](specs/) and use
[port status](port-status.md) for progress. When this log grows past ~500–700
lines, move the older entries verbatim into `archive/` and list them in the
archive index (AGENTS.md rule 7, owner directive round 864) — never edit past
entries.

## Decisions carried forward

- **Preserve original data and follow GemRB behavior.** The project loads
  original game resources and ports GemRB's engine structure and behavior.
  Cite GemRB for runtime rules and use Near Infinity, WeiDU and IESDP to
  cross-check file layouts. Record disagreements, such as GemRB's signed CRE
  saves and resistances. [Reference sources](reference-sources.md)
- **Keep the engine portable and self-contained.** Plain JavaScript ES
  modules; `@grb/engine` mirrors GemRB's `core/` and `plugins/` and reaches
  the outside world only through injected platform services and the
  `@grb/sdl` proxy. The legacy sim and `@grb/core` are retired.
  [Platform interface](platform-interface.md) ·
  [SDL compatibility](specs/sdl-compat.md)
- **The engine draws its own GUI.** World raster, CHU windows, BAM fonts,
  the cursor and tooltips come from the ported `WindowManager` through the
  video seam. Host chrome only projects engine state and is retired piece by
  piece as upstream mechanisms land. [Rendering order](specs/rendering-order.md)
- **Keep game data local.** GPL-2.0-or-later applies to the port. The committed
  GemRB oracle backup and vendored GemRB engine tables are the sanctioned
  free-software exceptions under the repo's data rule. Vendored tables are
  a fallback below original resources and overrides.
  [Upstream GemRB and licenses](../../README.md#upstream-gemrb--our-oracle-and-our-thanks)
- **Verify each behavior headlessly.** Every ported behavior gets a unit
  test; the guarded `npm test` (BG2:EE data by default), the `check` gates and
  the web build pass before every commit. Playwright is deferred until full
  code parity. [Repository rules](../../AGENTS.md)

## 2026-12-09 — r2217: the level-up facade and the page functions, compared end to end

`R20-TEST-04`'s coverage half: run the level-up the way the engine does and compare every stat the two
paths write. `prepareLevelUpActor` (core, from LevelUp.py:148–182) against the authored
`GUIScripts/LUCommon.js` calls with explicit levels and level diffs.

Result: **agreement** — HP, the five saves, THAC0 and lore — for a single class, two multiclasses, and
the case where the split XP advances only one class. Pinned as `r2217-levelup-facade-parity.test.js`.

Two probe lessons, both about reading the API rather than the law:

- `canLevelUp` answers `{name, level, newLevel}`; the page functions take the NEW level and the diff.
  Passing `level` applied the old levels and manufactured an off-by-one (saves 16 vs 15, lore 25 vs 21)
  that a careful reader of the shapes would have caught immediately.
- A multiclass XP number is the total, split evenly: 40 000 for a 5→6 fighter/thief, not 20 000. The
  total that advances one class is the more interesting fixture and the one the pin keeps.

Nothing to fix this round; the ledger gets a verified-clean section instead of a row.

## 2026-12-09 — r2218: the Setup* refusals get a voice

The four `Setup*` laws were read branch by branch to pin the level-up parity (r2217), and every early
return in them was a bare `return;`. Upstream is silent; the port kept the silence, which is the exact
failure rule 12 forbids — "level-up did nothing" with nothing in the console.

Ten branches now log (WARNING for the shape mismatches and the dual hold, ERROR for a missing table),
each naming the numbers it decided on, marked a port addition. The returns stay in the same order and
the same conditions, so behaviour is bit-identical; `r2218-setup-refusals-logged.test.js` asserts both
halves on fakes: the line exists, and no stat was written.

Worth a general note for the family: a silent refusal is invisible to every gate we have, because
`check-refusal-logs` only sees `return GEM_ERROR` and `check-catch-logs` only sees `catch` bodies. A
bare `return;` in a `Setup*`-style law is a third shape, and reading the function is still the only
way to find it.

## 2026-12-09 — r2219: rule 18 gets an instrument (a ceiling, not a big-bang archive)

Rule 18 (a fixed row moves to the archive in the round that fixes it) had no checker, and the ledger
showed why it needs one: 22 unbackticked `fixed` rows sat in fourteen all-fixed sections and 136
backticked ones stayed in the open file, so its own summary read `136 fixed` beside `9 open`.

Two moves, on purpose different:

- The 22 rows' sections moved **verbatim** into the archive (headings demoted), leaving a pointer for
  `S-2`, the only one whose section still carries an open row.
- The 136 legacy rows are a **ratchet**: `FIXED_CEILING = 136`, a 137th refused, the count printed in
  the summary. Archiving 136 rows in one commit would be an unreviewable diff and would bury the
  section narratives that give them meaning; a ceiling forbids new strays and each later round lowers
  it as it drains. This is the same instrument `check-bare-cites` uses, and for the same reason.

The instrument is pinned by `scripts/check-found-issues.test.js`: 136 fixture rows are clean, 137 are
one problem naming the ceiling. Worth remembering when adding a rule: a convention without a count is
a convention nobody keeps.

## 2026-12-09 — r2220: the CHU audits re-run on the post-r2219 tree (verified clean)

r2215–r2219 touched the level-up laws, the party-member factory and two gates. The authored CHU pack is
the surface that would notice a window regression first, so both permanent audits were re-run on this
tree: **476/476 windows rendered** (`chu:gallery`, 35 packs, 2.40 GiB peak) and **4 449/4 449 controls
dispatching with 0 exceptions and 0 missing controls** (`chu:interact`, 1.98 GiB peak). The suite is
8 664/0/211 on the same tree.

The only log lines are the two already accepted in `known-issues.md`. No fix this round; the ledger gets
a verified-clean section so the next round can trust this baseline instead of re-running the sweeps.

## 2026-12-09 — r2221: the dual-class level-up branch is pinned (verified clean)

`SetupHP`'s dual arm was the last unpinned branch: it holds HP until the new class passes the old level
(`LUCommon.py:355–358`), then uses the **new** class's die, and upstream passes a dual's levels
new-class-first (`LevelUp.py:139–142`) so that the hold reads `Levels[0] <= Levels[1]`.

Built the fixture on the retail disc — `IE_CLASS 7` (FIGHTER_MAGE) + `MC_WAS` bits `0x0008` (FIGHTER) +
levels 5/3 — and compared the facade against the page functions at three XP totals: mage 5 (equal to the
old level: both hold, max HP stays 20), 6 and 8 (both take the mage die). Saves, THAC0, lore and HP agree
in all three; the pin asserts the hold as well, so deleting it fails the suite.

Two fixture lessons, both recorded in the ledger: `IE_CLASS` is 1-based over `clastext` CLASSID (7 is
FIGHTER_MAGE, 10 is FIGHTER_MAGE_THIEF — a three-class row, which `canLevelUp` refuses as
`unsupported-class`), and the HP/lore argument is the number of gained levels, not `1`.

## 2026-12-09 — r2222: the two spell-slot laws are measured, and the specialist term is upstream's asymmetry

The page's `getNewSpells` and the facade's `setupSpellSlots` both read MXSPL by different addressing (row
and column _labels_ versus _indices_), so they were compared on retail data: mage 9→10, cleric 7→8 and a
conjurer 9→10 all answer the same delta on the page as the actor's `SlotCount` gains. Pinned by
`r2222-spell-slot-laws.test.js`.

The specialist case is not a divergence and must not be "fixed" as one: `GetNewSpells` adds +1 to every
non-zero level for a specialist (`LevelUp.py:632–645`) and `SaveNewSpells` commits it, while the
slot-commit block at `LevelUp.py:565–591` — the one `setupSpellSlots` ports — writes the plain table
value. Two upstream functions, two behaviours; our copies mirror each. Recorded in the ledger so the next
round touches it deliberately.

Constants worth remembering (both cost a probe iteration): priest book type is 0 and wizard 1, and kits
are keyed by `kitlist`'s `ROWNAME` column, not by the row label.

## 2026-12-09 — r2223: the facade's level-up state machine is pinned (verified clean)

The level-up numbers were pinned in r2217/r2221; this round pinned the machine around them. On retail
BG2:EE a fighter 5 at 32 000 xp levels once (level 6, +10 max HP on the max-HP branch, THAC0 and lore one
step up), a second call with the same XP answers `not-enough-xp` and writes nothing, and 64 000 xp levels
again. Pinned by `r2223-levelup-e2e.test.js`.

The repeat-call assertion is the one that matters: `levelUpActor` runs `prepareLevelUpActor` and then its
`commit`, so a `commit` that did not write the level stat would let any caller re-grant the same level
forever — a silent double-level that no stat comparison would notice until HP looked wrong.

## 2026-12-09 — r2224: the bare-cite ceiling goes to zero, because every suspect was a wrong cite

`check-bare-cites` had a ceiling of 29 and 21 suspects. The tempting reading was "some of those are the
scanner's own noise". Re-deriving each said otherwise: 4 pointed past the end of the named file, 17 landed
on a blank line. Two named the wrong file outright (`Movable`'s `:2693` is `Map.cpp`; `Tooltip`'s `:1979`
is `Interface.cpp`), six in `OGGReader` were one family off by eighteen lines, and six in `IniSpawn.js`'s
header were the port's own JS line numbers — written bare inside a paragraph that named oracle files, so
the scanner read them as oracle spans and so would a later human.

All 21 corrected from the oracle text, the ceiling set to **0**, and the number pinned in
`check-bare-cites.test.js`. The general lesson: a ratchet held above zero invites the belief that the
remainder is noise; when a family is small enough to read, read it and take it to zero.

## 2026-12-09 — r2225: the report stops claiming finished work is remaining (DOC-4), and DOC-10 closes with the ratchet

The P0 row's `detail` in `port-manifest.json` ended with `Remaining: VVC rotated/sequenced subset details
(vvc-full, P3) and frame-timing polish`. `vvc-full` was removed from the queue at r1514 because it
described finished work, and both bodies the sentence pointed at were re-read and pinned then. The row was
only held open because the round that wrote it did not own the manifest — this round does, so the sentence
now reads `Remaining: none identified in the VVC/phase law (vvc-full closed r1514, pinned by r1868/r1870)`
and the regenerated report says the same.

`DOC-10` documented the bare-cite ratchet at 44 suspects. r2224 took the count to zero and pinned
`CEILING = 0`, so the row closed with it: a suspect now fails the gate instead of being judged one by one.

A status sentence is a claim, and the report is the one place a reader checks it. Leaving a finished item
listed as remaining costs the reader exactly the trust the report exists to earn — worth remembering when
a row's fix looks like "someone else's file".

## 2026-12-09 — r2226: R20-TEST-04 was three rounds of stale claims in one row, and only its host half is real

`R20-TEST-04` had been narrowed by r2215–r2223 one claim at a time without anyone re-reading the whole
row, so this round re-checked each claim against the files rather than against the previous round's text.
Every engine-side part was wrong:

- The chain **is** pinned end to end by a single test. `test/gui-chargen-dispatch.test.js` is one
  `test()` per edition (`:48`) whose body runs `setNextScript("CharGen")` — the call `Start2.py:124–131`
  NewSingle makes — through every GUICG chooser window, then `CharGenEnd`, and asserts
  `getQuitFlag() & QuitFlags.ENTERGAME` (`:414`) before the export-only branch reaches `ExportFile` (`:425`).
  The row had said "no single test spans chooser → `CharGenEnd` → `QF_ENTERGAME`"; nobody had grepped
  `ENTERGAME`. The file header now names the span so the next reader cannot conclude otherwise.
- The two `Setup*` families are pinned **against each other** on retail BG2:EE by
  `r2217-levelup-facade-parity.test.js` — HP, the five saves, THAC0 and lore, for a single class, two
  multiclasses, the XP-split case and a fighter→mage dual. The "differ in the dual-class class list"
  caveat is measured and dead, and HP has had one home (`hpTableGain`) since r2215.
- `runCharGenScreen` genuinely has no test — but it is `apps/game` code (canvas, `requestAnimationFrame`,
  window listeners), i.e. the e2e class rule 8 keeps out of the per-commit gate, so it was never an
  engine gap the unit suite could close.

The row is now the host-only gap it actually is, with its engine scope recorded as verified. The lesson is
about the ledger itself: a row narrowed incrementally, round after round, can end up describing work that
no longer exists anywhere, and a future round will trust it. Re-read the whole row, then the files.

## 2026-12-09 — r2227: the kit arm of the two `Setup*` families is measured, not argued

`r2217` pinned facade-vs-pages agreement for unkitted classes and one dual. The kit arm stayed unmeasured
even though it is the one that actually broke before: r1648 fixed a kit that gained its base class's die
because the EE `kitlist.2DA CLASS` branch of `LUCommon.py:389–404` was missing.

The two implementations reach the kit's class through different numbers by design —
`core/CharGen.js setupHP` compares `getKitRow().classId` (kitlist `CLASS`) with `classIdOf(className)`
(the class row's `CLASSID` column, the GUICommon.GetClassRowName source), while
`GUIScripts/LUCommon.js setupHP` compares `kitlist.CLASS` with the raw `IE_CLASS` the level loop carries.
Whether `CLASSID` and `IE_CLASS` are the same number space for kits is a property of the retail tables, so
`r2227-kit-parity.test.js` measures it: fighter 5→6 at 32 000 XP, difficulty 1 (the deterministic
`rolls × sides + bonus` branch), for BERSERKER, DWARVEN_DEFENDER and KENSAI.

They agree in all three cases, and the die each kit gains is the level's hpclass value — 10, **12**, 10 — so
the Dwarven Defender's HPBARB row is being taken and a regression to the d10 base die now fails the pin,
not just the format of the code. HP, saves, THAC0 and lore included.

The general point: "two copies agree" is only a law inside the population you built. A fixture family that
never sets a kit cannot see a kit bug, however many classes it loops over.

## 2026-12-09 — r2228: the pathfinder's diagnostics are complete where the port has the branches, and gated

`Movable.cpp` carries nineteen `LogDebugPathfinder` calls; the port had two (r1783). Thirteen more are
transcribed with upstream's own format strings and the `MoveTag` prefix, which turns a pathfinder hunt from
"the actor stopped moving" into "request 42 came back with 1 node, first=(96,72), I'm at (88,66)".

Two decisions inside that:

- **`WalkTo`'s merged refusals became two branches.** The port read `if (pathAbandoned || SMPos == Des)`
  and tracked a local `abandoned` flag; upstream has two blocks with different traces and different tails.
  Splitting them keeps behaviour identical (the old `if (!abandoned) SetStance(HEAD_TURN)` was exactly the
  same-cell case) and lets each refusal say what it is.
- **The four `doStep` traces of the near-goal/wall family stayed out** (`:460`, `:466`, `:489`, `:511`).
  Their arguments live in branches the port collapses; filling a DEBUG line with values reconstructed
  for the occasion would be an invented mechanism (rule 11), so they wait for the round that ports those
  branches' shape.

The pin (`r2228-movable-pathfinder-traces`) asserts both directions of the gate: the lines appear with
`DebugMode.PATHFINDER` set and **nothing** appears with it clear. That is the property `PathFinder.h:33–39`
exists for — a plain debug build must not drown in per-request output — and it is the one a careless port
loses first, because a bare `Log(DEBUG, …)` still reads correctly in review.

Also fixed: `r1612`'s fake area had `getBlockedInRadius` but not `getBlocked` — a fake shaped by the
production code's call list rather than the real `Area` (`R20-TEST-03`'s family). It showed up as a
`TypeError` the moment a trace asked for the other read, which is the good outcome; a fake that answers
whatever is asked would have hidden it.

## 2026-12-09 — r2229: the CHU windows' logic, reviewed one window at a time

The review ran every ported GUI script against its `GUIScripts/*.py` with the real-data harness
(`chu:live`, `chu:gallery`) as evidence: each `Log()` line a window raised was a lead. The record is
[`audit-chu-windows-logic-2026-12-08.md`](audit-chu-windows-logic-2026-12-08.md): 27 rows, 25 fixed,
2 disproven, none open. Decisions made along the way:

- **`LoadWindow` owns the pack alias.** `WindowManager::LoadWindow` already registers it, so a script
  that registers it again (the colour picker, CHU-2) or aliases another script's window (MSGWIN aliasing
  `PORTWIN`/`ACTWIN`, CHU-4) is refused every time. The fix deletes the extra registration rather than
  making the registry forgiving. Test fixtures follow the same law: a mock `loadWindow` that hands back a
  bare window never fires `Closed`, because `Window::Close` gates the handler on the scripting ref
  (`Window.cpp:31–39`, CHU-13).
- **`MakeDefault` is a window hotkey, not an edit action.** `Window::DispatchKey` runs hotkeys before
  the focused view (`Window.cpp:463–469`), so Return in GUISAVE's name field reaches the Save button.
  The port's own `CustomAction` on the field is gone, and so is its extra `\` sanitizing; upstream
  replaces only `/` (CHU-12).
- **Game branches stay branches.** The IWD biography editor (window 51, CHU-16), the spell picker's
  per-game Cancel (CHU-10) and the BG2 demo's Start captions (CHU-11) had each been collapsed to the
  BG2 arm. All are now ported as upstream writes them (rule 15). The BG1 arm of the spell Cancel joins
  the allowlisted `not ported` refusals (`wave17-stale-refusals`), alongside the rest of BG1's chargen.
- **Two suspected deviations were upstream's own.** The journal clears its sort label for section 0
  (`bg2/GUIJRNL.py:215–216`), and the BG2:EE spell picker's Done is control 42
  (`LUSpellSelection.py:135–138`). Both are recorded as disproven so nobody re-audits them.
- **Upstream's sound preview order is ported literally, quirk included (CHU-17).** `PlaySoundPressed`'s
  `while … else: NextSound()` plays the sample _after_ the first present one, so a sparse voice set
  previews a missing file. The port had "fixed" that on its own. Rule 11 says the quirk is upstream's
  to fix, not ours. The one place Python raises (`IndexError`, "default" past index 12) becomes a
  logged abort.
- **The engine owns the fog renderer (CHU-21).** `Interface.cpp:404–405` builds it in the constructor,
  so boot does now, and the web host's copy is deleted. A host that never thought about fog (the CHU
  harness) no longer draws maps without it.
- **Hosts state the video mode; boot opens the display (CHU-6).** The CHU-1 fix applied to the web
  host's `createSDLVideo`. There is one `CreateDisplay` per boot, as upstream does.
- **The in-process memory caps ride with `test-env.mjs` (CHU-18).** The 3.07 GiB failure was a guarded
  single-file run that imported only `test-env.mjs`, so it had neither the assert bounds nor the RSS
  probe. Every test process must import that file, so it now loads both. The bounded failure costs
  171 ms and 111 MB.
- **The click sweep closes sub-windows and keeps going (CHU-20).** Stopping at the first one hid half
  the options panel from the audit.
- **Full coverage needed the sweep to survive its own Done buttons (CHU-23).** Walking control
  positions and reopening a panel that its close button shut took records to 45/45 and map to 6/6.
  The last map control found a real bug (CHU-22): the GUI script bag had no
  `core->timer.SetMoveViewPort`, so clicking the area map never recentred the game view.
- **BG1/IWD1 helper modules stay out of this round.** The reviewed BG2:EE scripts keep upstream's
  branch to `bg1/CharGenCommon` and log a refusal there; porting that module is the BG1/IWD1
  chargen milestone (AGENTS.md sequencing), recorded in the audit's scope section.
- **Every CHU-loading script is now on the record.** The audit ends with an inventory of all 93
  engine scripts that load a CHU window: 56 walked line by line in this round, 21 covered by earlier
  audits (named per row), and 16 PST scripts out of scope until IWD2:EE is complete. None is left
  unwalked. The IWD2 overlay walk produced CHU-24 to CHU-27.
- **A `?.()` on a method the object lacks is a silent failure (CHU-26, CHU-27).** `largeMTA.scrollTo?.(0, -9999)`
  passed the wrong shape, and `bioWindow.Close?.()` named a method Window does not have (it has
  `close()`). Both did nothing and logged nothing, and the second left the player stuck in IWD2's
  biography modal. A sweep of PascalCase `?.()` calls over all GUIScripts found only svc aliases,
  which resolve through `PY_BINDINGS`. Rule 12 applies: optional chaining is for objects upstream
  may lack, not for hiding a misspelt method.
- **Python module globals persist across revisits (CHU-24).** `GUIScript::LoadScript` imports through
  the module cache (`GUIScript.cpp:13299`), so module-scope state such as CSound's `SoundIndex` survives
  a reopen. Only what the `.py` resets in `OnLoad` is reset in `onLoad`. The converse also holds: a
  Python function local (CharGen9's `SaveBio` `BioData`) stays local in the port.

## 2026-12-09 — r2230: CHU window logic review, pass 3

Eleven scripts that had only earlier audits were walked against their `.py` sources: Start, StartOpt,
DemoEnd, LoadScreen, GUISONGS, GUIMOVIE, GUIWORLD, LUHLASelection, Console, TextScreen and BG2 GUILOAD.
The inventory now stands at 67 walked, 10 prior-only and 16 PST out of scope. Four rows were fixed
(CHU-28 to CHU-31) and one stays open (CHU-32). Decisions:

- **A mock may not define an engine API the engine lacks (CHU-28).** DemoEnd read `table.getValue`,
  which `core/Table` never had, and its test passed because the mock table defined it. Every slide
  was blank on real data. The test now builds a real `core/Table`, and mock buttons borrow
  `Button.prototype.makeEscape`/`makeDefault`. Rule: a mock records calls, but the methods it stands
  in for come from the real class.
- **`Button_SetPicture` has one home (CHU-29).** The binding's body is exported as `buttonSetPicture`
  from `plugins/GUIScript/GUIScript.js`, and GUI scripts pass the **script svc** as `gs`, the same
  object `installPythonBindings` hands every binding. `svc.gs` is a different facade without the
  picture accessors (`getImage`/`getMosaic` live on the script svc, boot.js `guiScriptSvc`). The three
  older copies in CharGenCommon, GUIPortraitCommon and PartyReform fall back to `getAnySprite`, so
  folding them in is left open (CHU-32) until each site is checked against real data.
- **`SetStatus(ENABLED)` is `SetState(UNPRESSED)`, not `setDisabled(false)` (CHU-30).** The binding
  maps a button's status to its state (`GUIScript.cpp:1772–1795`). Clearing only the disabled bit
  leaves a stale state behind.
- **`MakeDefault`/`MakeEscape` are called, not inlined (CHU-31).** `Button.makeDefault`/`makeEscape`
  port `GUIClasses.py:346–350`. An inlined `setHotKey` drifts: two sites had dropped the `0, false`
  arguments.
- **LUHLASelection's merged structure is accepted.** It folds five upstream handlers into
  `openHLAWindow` but matches upstream's behaviour step by step. Splitting it back into upstream's
  function names is a refactor with no behaviour change, so it is left for a structural pass.
- **BG2 GUILOAD's async load handling is the filesystem boundary.** A save loads through the async
  filesystem seam, so the window disables its rows while the load is pending and restores them if
  the load fails. Upstream's steps and their order are unchanged.

## 2026-12-09 — r2231: CHU-32, the last `Button_SetPicture` copies fold onto `buttonSetPicture`

CharGenCommon, GUIPortraitCommon and PartyReform each carried their own `Button_SetPicture`. They now
call the shared `buttonSetPicture` (`GUIScript.cpp:3371–3399`) with the script svc. Decisions:

- **`SpriteFromPy` reads only `ImageMgr` plugins (`PythonConversions.cpp:94–107`).** The portrait and
  party-reform copies fell back to `GameData.getAnySprite`, which tries a BAM first. A BAM is an
  `AnimationMgr`, never an `ImageMgr`, so that fallback was not upstream's lookup; it is gone.
- **Checked against real data before the fold.** In the BG2:EE `chitin.key` every `NOPORT*` default
  is a BMP with no BAM of the same name, and the old BAM fallback only ran after the BMP lookup
  missed, so no portrait changes resolution. The probe stays in `grb-tmp/key-lookup.mjs`.
- **PartyReform hands the binding both arguments.** `Button.SetPicture (portrait["Sprite"],
"NOPORTSM")` (`PartyReform.py:56–58`) is now passed through as-is: a sprite passes through
  `SpriteFromPy`, and a missing one falls to the resref.
- **Test fakes supply the real seam.** The portrait-window test fed pictures through
  `gameData.getAnySprite`; it now supplies `svc.getImage`, the seam `spriteFromPy` reads.

## 2026-12-09 — r2232: CHU window logic review, pass 4

The last ten prior-only scripts were reviewed. iwd2/Enemy, iwd2/Abilities, iwd2/CharOverview and
Container were read line by line against their `.py` sources. CharGenCommon, DualClass,
GUICommonWindows, GUIPortraitCommon, LevelUp and MenuWindow went through a function inventory and six
bug-class sweeps (method record in the audit's "Pass 4" section), not a line-by-line read. Twelve rows
were fixed (CHU-33 to CHU-40, CHU-42 to CHU-45) and one PST row stays open (CHU-41). Decisions:

- **Scripts call the binding, not a guessed control method.** The engine TextArea has `appendText`
  and `clearText`, not `append`/`clear`; a View has `Frame()`, `setFrame()` and `setFrameSize()`, not
  `getFrame`/`setPos`/`setSize`. Each GUIClasses wrapper is a binding (`TextArea_Append`,
  `View_GetFrame`, `Control_SetText`) or a frame change (`SetPos`/`SetSize` are `SetFrame` with one
  half kept, GUIClasses.py:112–122). Optional chaining had turned the missing methods into silent
  no-ops: the IWD2 overview and record sheet were empty, and BG2's identify feedback never reached
  `MsgSys` (CHU-34).
- **`Table.GetValue` is `tableGetValue`, never `queryField`.** `queryField(row, col)` returns the raw
  cell and ignores a third argument; `GetValue`'s number/strref/stat conversion lives in
  `tableGetValue` (GUIScript.cpp:632–660). Passing a GTV type to `queryField` silently did nothing
  (CHU-42, CHU-43).
- **`GetPlayerStat` (the binding) for ids; `getPlayerStat` (the seam) only for actors.** The binding
  resolves a party id or an actor; the camelCase seam takes an actor and throws on an id (CHU-33).
- **Upstream quirks stay.** `if AlignName:` hides a row-0 alignment, and `'%+d' % (abl / 2 - 5)`
  truncates a float, so 9 reads `+0` and 7 reads `-1`. Both are kept and pinned (r1935 precedent).
- **Test fakes carry the real API.** Every recurring finding of this review traced back to a fake
  that defined a method the real class lacks. Fakes touched here use the real method names, borrow
  `Button.prototype` helpers, or route through the real `PY_BINDINGS` entry. The Enemy fake's
  camelCase `getPlayerStat` now throws on a party id, as the real seam does, and fails three tests
  without the fix. The sweep probes are in `grb-tmp/` (`svc-name-sweep.mjs`, `gui-method-sweep2.mjs`).

## 2026-12-09 — r2233: CHU window logic review, pass 5

The six scripts pass 4 had only swept (MenuWindow, GUICommonWindows, LevelUp, DualClass,
CharGenCommon, GUIPortraitCommon) were read line by line; six rows were fixed (CHU-46 to CHU-51).
Every non-PST CHU script has now been walked line by line. Decisions:

- **`Button_SetPicture(None, default)` clears and never tries the default** (GUIScript.cpp:3380–3382).
  An empty portrait holder reaches Python as `None` (PythonConversions.h:53–60, :88), so a
  portraitless PC's portrait button is blank upstream; only a picture that fails to load (a missing
  resref, `""`) falls back. `buttonSetPicture` now treats `null`/`undefined` as `None`. This
  reverses the r2231 PartyReform pin, the r1720 binding pin and the HUD records pin, which had encoded "null takes the
  default"; both are rewritten with the reason. Callers that upstream feeds `""` (GUIREC with no PC,
  `GUIREC.py:122`) now pass `""`.
- **`buttonSetPicture` takes the script `svc`, not `svc.gs`.** `getImage` (SpriteFromPy's ImageMgr
  lookup, boot.js:6256) lives on `guiScriptSvc`; the module facade `svc.gs` lacks it, so a resref
  default handed through `svc.gs` could never resolve. Every caller now passes `svc`, as r2231's did.
- **A deleting `RemoveSubview` also drops the scripting aliases.** `RemoveSubview(view, True)` is
  `RemoveView` with delete (GUIClasses.py:160–161, GUIScript.cpp:1944–1949); the port mirrors it
  with `removeFromSuperview()` plus `clearScriptingRefs()` (~View, View.cpp:35–47). Detaching alone
  left IWD2's `MsgSys` 1 alias pointing at a dead view (CHU-47).
- **LevelUp's HLA flags quirk is kept.** `SetFlags(IE_GUI_BUTTON_DISABLED, OP_OR)` ORs the state
  constant 3 into the flags (NO_IMAGE|PICTURE), blanking the HLA button when there are no picks;
  pinned on real BG2:EE data (r1935 precedent, CHU-48).
- **Python `str.rstrip(chars)` takes a set.** `rstrip("[ms]")` strips `[`, `m`, `s` and `]`; the
  r1620 pin that said `]` survives was wrong and is corrected (CHU-50).
- **CHU-41 closed early.** The PST portrait window read party ids through the actor-only
  `getPlayerStat` (the CHU-33 class). PST is not the active target, but the fix is the same
  one-name change, so it landed with pass 5 rather than waiting; no CHU row remains open.
- **The PST scripts got the same sweeps** (CHU-52 to CHU-54): strrefs handed to a control's own
  `setText`, Dak'kon's blade upgrade reading the global ID that Actions.cpp passes through actor-only
  seams, and a portrait read through `getAnySprite`. Rule kept from pass 4: a script calls the
  `GemRB.*` binding upstream calls (`Control_SetText`, `GetPlayerStat`, `CreateItem`,
  `Button_SetPicture`), never a camelCase seam that only accepts the port's own object shapes.

## 2026-12-09 — r2234: CHU window logic review, pass 6 (PST walk begins)

Every PST script was walked (GUIREC last, pass 7), then the 2DA-read class was swept over every script (pass 8); then the facade census (pass 9) and the host-shadow census (pass 10); fifteen rows fixed (CHU-55 to CHU-69), then the LoadWindow diff (pass 12, CHU-70/71). Decisions:

- **A seam the real svc lacks is a bug even when the fake has it.** pst/LoadScreen called
  `svc.getPicture`, which guiScriptSvc does not define, so the skull never lit on a real boot.
  Pictures go through `buttonSetPicture(svc, …)`; test fakes answer `getImage`, the name the
  real svc carries.
- **A number handed to `SetText`/`SetTooltip` is a strref** (Control_SetText, View_SetTooltip).
  A control's own `setText`/`setTooltip` stores whatever it gets, so script ports resolve the
  strref first (`svc.Control_SetText`, `setViewTooltip`, `getString`).
- **`GameGetSelectedPCSingle` is a slot upstream; the seam returns the actor.** pst/PortraitWindow
  compares `pc.InParty` to the button's slot. The fake returned a number and hid the NaN compare.
- **No hand-rolled SpriteFromPy copies remain in `pst/`.** The three left (journal beast picture,
  NewLife photo, records portrait) fold onto `buttonSetPicture`, completing CHU-32's fold.
- **`SetOptions(list, varname, val)` is two calls.** GUIClasses.py:300–303 runs
  `TextArea_SetOptions` and then `SetVarAssoc(varname, val)`; port callers do both
  (`textAreaSetOptions` + `controlSetVarAssoc`). A `-1` value is stored as the ieDword
  0xFFFFFFFF (CHU-62).
- **`""` is not `None` for SetPicture.** A script value that upstream passes as an empty string
  stays `""`, so the load failure is logged as upstream does (CHU-60).
- **Read a 2DA cell the way the script reads it.** `Table.GetValue` answers an int for a numeric
  cell and the resolved string for GTV_REF; `queryField` is raw text. Script ports call
  `tableGetValue(table, row, col[, type, getString])` wherever upstream calls GetValue, so a
  strref cell never reaches a label as digits (CHU-62, CHU-63). GTV_STR stays text, even when
  the cell is a strref (pst/GUIREC.py:198 prints the digits upstream; kept).
- **Script fakes must not grow methods the real objects lack.** `setSprites` on a control and
  `LoadSymbol` on the svc existed only in the r2039 fakes; Button_SetSprites and LoadSymbol are
  bindings. The facade's IDS adapter now carries `getValue` (CHU-64).
- **Test tables answer text.** A fake 2DA whose `queryField` returns numbers hides the CHU-65
  class (`1 + "4"`); new pins use the real `Table` and load CommonTables through
  `loadCommonTables`, never an unread global.
- **Work a GUI script does upstream belongs on the script facade, not the host bag.** The
  level-up preparation and the dual-class switch are LevelUp.py/DualClass.py logic; the port
  runs them in core/, and `guiScriptSvc()` now carries the seams (one definition with the
  engine object). The host's copies, its `canDualClass`, its `locateActor` hover and its
  `getSingleSelection` stand-ins were deleted; the r2066 census (empty allowlist) forbids a
  script reading a host-only name, even as a fallback (CHU-66, CHU-67, rule 13).
- **A host bag may not shadow a facade binding with its own copy.** `{...facade, ...host}` lets a
  host member silently replace a ported law; the HUD bag's item-drop copy added gates upstream
  lacks (CHU-68). `apps/game/r2234-hud-shadow.test.js` keeps the shadows to an allowlist of
  identical reads.
- **The selection setters take what the getters give.** The port's GameGetSelectedPCSingle and
  GameGetFirstSelectedPC answer actors (a standing deviation), so GameSelectPCSingle accepts an
  actor or a slot, and slot arithmetic reads `InParty` (CHU-69).
- **A shared script's per-game tables are ported as tables.** GUISTORE.py swaps whole
  `windowIDs`/`strrefs`/`storebams` tuples per game; the port keeps them as
  `storeWindowIDs`/`storeStrrefs` and the footer's per-family branches. Literals copied from one
  column are a rule-15 bug (CHU-71). A same-named upstream body is not assumed to be a
  duplicate: GUIOPT.OpenMovieWindow differs from GUIMOVIE.OnLoad in window, alias and modality
  (CHU-70).
- **Game-branch numbers are a mechanical check.** A number inside an upstream `GameCheck.Is*()`
  branch that the port module never mentions is almost always a dropped branch (5 of 7 in pass
  13, CHU-72). Tests that only exercise one family's strrefs under another family's game type
  pin the bug instead of the law; four such pins were corrected in passes 12–13.
- **BG:EE runs the bg2 script pack, so bg2 modules must not refuse it.** A guard like
  `isBG2OrEE` at a bg2 module's entry is a rule-15 bug when upstream branches on IsBGEE inside
  (CHU-73). BG1 and IWD1 stay out of target. Their unported folders and four shared-module
  branches are listed in the CHU audit rather than ported now.
- **A ported helper that nothing calls is a missing dispatch arm.** SetOffHandButton existed
  while SetupActionButton had no ACT_OFFHAND branch (CHU-77). When a body is ported, its
  upstream call site is ported in the same change.
- **r2235: a flat bg2 module's entry guard must admit every game routed to it.**
  `GUI_SCRIPT_GAME_DIR` sends BG:EE to the bg2 modules, so an `isBG2OrEE` refusal there drops
  BG:EE (CHU-73 Start, CHU-78 Game). Refusals that remain (bg1/iwd/demo, whose scripts are
  unported) log per rule 12. Generated handler families (GenerateButtonActions,
  GenerateSpellButtonActions) are ported for every name guibtact.2da can name, not only the
  BG2 subset (CHU-79).
- **r2236: `svc.isEE` is not a GameCheck predicate.** It covers every EE (BG:EE, BG2:EE,
  IWD:EE, PST:EE), so it may stand only where upstream tests IsAnyEE. Where upstream tests
  IsBG2EE or IsBG2OrEE, the port calls that predicate over `svc.gameType` (CHU-80). Fakes
  that drive these modules carry `gameType` as the live host does (gui-window.js:488, :701).
